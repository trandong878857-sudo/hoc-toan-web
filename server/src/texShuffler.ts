// Bộ tiền xử lý, xem trước và trộn đề LaTeX (.tex) đa định dạng cho giáo viên Toán THPT.
// Hỗ trợ đồng thời:
//   1. Gói ex_test.sty phổ biến tại Việt Nam: \begin{ex}...\end{ex}, \choice/\motcot/\haicot/\boncot + \True,
//      \choiceTF/\choiceTFt + \True, \shortans{...}, \immini{...}{...}, \heva{...}, \hoac{...}, \loigiai{...}
//   2. LaTeX tự do / Overleaf: PHẦN I/II/III/IV, Câu 1. / \textbf{Câu 1.}, \begin{tasks}...\task,
//      \begin{enumerate}[label=\alph*)]...\item, A. B. C. D., \dapAn{...}, Đáp số:, BẢNG ĐÁP ÁN cuối file.
// Xuất trọn bộ: các mã đề .tex (giữ nguyên preamble gốc), .docx (OMML Equation qua ExamWordBuilder),
// bảng đáp án (.tex + .docx) và file đối chiếu .csv đóng gói sẵn trong 1 file .zip.

import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import {
  ExamWordBuilder,
  tikzPlaceholderParagraph,
  type ProvidedTikzImage,
  type WordDocumentMeta,
  type WordSection,
} from "./docx";
import { compileTikzBlocksToPngMap } from "./tikzCompile";

export type TexQuestionKind = "mcq" | "truefalse" | "short" | "essay";

export interface TexAnalyzeQuestion {
  index: number;
  kind: TexQuestionKind;
  /** Chuỗi TeX đã chuẩn hóa macro (\immini, \heva, \hoac) để <MathText> & <TikzFigure> render trực tiếp trên Web */
  stem: string;
  /** Mã TeX gốc của phần dẫn câu hỏi để tái xuất file .tex giữ nguyên định dạng giáo viên */
  rawStemTex: string;
  options: string[];
  rawOptionsTex: string[];
  statements: string[];
  rawStatementsTex: string[];
  solutionTex: string;
  formula_count: number;
  image_count: number;
  table_count: number;
  answer: string | null;
  answer_source?: "detected" | "ai_suggested" | null;
  ai_hint?: string | null;
}

export interface TexAnalyzePart {
  part: string;
  kind: TexQuestionKind;
  title: string;
  count: number;
  detected_answers: number;
  questions: TexAnalyzeQuestion[];
}

export interface TexAnalyzeResponse {
  source: string;
  size: number;
  source_format: "tex";
  detected_exam_code: string | null;
  has_ex_test: boolean;
  needs_ai_normalize: boolean;
  total_questions: number;
  total_formulas: number;
  total_images: number;
  answer_summary: Record<string, { detected: number; total: number }>;
  warnings: string[];
  parts: TexAnalyzePart[];
}

export interface TexShuffleOptions {
  texSource: string;
  fileName: string;
  numVersions: number;
  seed?: number;
  examCodePrefix?: string;
  customTitle?: string;
  shuffleQuestions?: boolean;
  shuffleOptions?: boolean;
  shuffleStatements?: boolean;
  pairStatements?: boolean;
  shuffleParts?: number[] | null;
  answerKey?: Record<string, string[]> | null;
  stripMarks?: boolean;
  province?: string;
  school?: string;
  examPeriodLabel?: string;
  schoolYear?: string;
  grade?: string;
  durationMinutes?: number;
}

export interface TexShuffleQuestionReport {
  index: number;
  orig_index: number;
  stem: string;
  formula_count: number;
  image_count: number;
  table_count: number;
  answer: string;
  answer_original: string;
  perm: number[];
  options: string[];
  statements: string[];
  solutionTex?: string;
}

export interface TexShufflePartReport {
  part: string;
  kind: TexQuestionKind;
  title: string;
  count: number;
  questions: TexShuffleQuestionReport[];
}

export interface TexShuffleVersionResult {
  exam_code: string;
  seed: number;
  total_questions: number;
  files: {
    exam_tex: string;
    exam_docx: string;
    answer_key_tex: string;
    answer_key_docx: string;
    mapping_csv: string;
  };
  parts: TexShufflePartReport[];
}

export interface TexShuffleResponse {
  job_id: string;
  source_format: "tex";
  status: "done";
  seed: number;
  count: number;
  zip: string;
  results: TexShuffleVersionResult[];
}

const MCQ_LETTERS = ["A", "B", "C", "D"] as const;
const SUB_LETTERS = ["a", "b", "c", "d"] as const;
const PART_KEYS = ["I", "II", "III", "IV"] as const;
const TEX_JOBS_DIR = join(tmpdir(), "hoc-toan-tex-shuffle-jobs");
const TEX_JOB_TTL_MS = 24 * 3600 * 1000;

const PART_DEFAULT_TITLES: Record<TexQuestionKind, string> = {
  mcq: "PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn.",
  truefalse: "PHẦN II. Câu trắc nghiệm đúng sai.",
  short: "PHẦN III. Câu trắc nghiệm trả lời ngắn.",
  essay: "PHẦN IV. Tự luận.",
};

// ===== Bộ đóng gói ZIP thuần bộ nhớ (dùng cho cả .docx lẫn gói kết quả .zip) =====
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i] ?? 0;
    crc = (CRC32_TABLE[(crc ^ b) & 0xff] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function buildZipBuffer(entries: { name: string; data: Uint8Array }[]): Uint8Array {
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;
  const encoder = new TextEncoder();

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const raw = entry.data;
    const compressed = new Uint8Array(deflateRawSync(raw));
    const crc = crc32(raw);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 8, true); // Deflate
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x21, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, compressed.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localChunks.push(localHeader, compressed);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 8, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x21, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, compressed.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);
    centralChunks.push(centralHeader);

    offset += localHeader.length + compressed.length;
  }

  const centralSize = centralChunks.reduce((s, c) => s + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const total = offset + centralSize + 22;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const ch of localChunks) {
    out.set(ch, pos);
    pos += ch.length;
  }
  for (const ch of centralChunks) {
    out.set(ch, pos);
    pos += ch.length;
  }
  out.set(eocd, pos);
  return out;
}

// ===== Tiện ích đọc nhóm ngoặc nhọn { ... } trong LaTeX =====
function readBraceGroup(src: string, startPos: number): { content: string; end: number } | null {
  let i = startPos;
  while (i < src.length && /\s/.test(src[i] ?? "")) i += 1;
  if (src[i] !== "{") return null;
  let depth = 0;
  const contentStart = i + 1;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (ch === "\\") {
      i += 1;
      continue;
    }
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        return { content: src.slice(contentStart, i), end: i + 1 };
      }
    }
  }
  return null;
}

function skipOptionalBracket(src: string, startPos: number): number {
  let i = startPos;
  while (i < src.length && /\s/.test(src[i] ?? "")) i += 1;
  if (src[i] !== "[") return startPos;
  let depth = 0;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (ch === "\\") {
      i += 1;
      continue;
    }
    if (ch === "[") depth += 1;
    else if (ch === "]") {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return startPos;
}

/** Chuẩn hóa macro ex_test Việt Nam (\immini, \heva, \hoac, \True) để hiển thị sạch trên Web & Word */
export function normalizeVietnameseTexForPreview(input: string): string {
  let s = input;

  // Bóc \immini[...]{lời dẫn}{hình vẽ} -> lời dẫn \n\n hình vẽ
  let guard = 0;
  while (guard < 25) {
    const m = /\\immini(?:thm)?\b/.exec(s);
    if (!m || m.index === undefined) break;
    guard += 1;
    const afterCmd = skipOptionalBracket(s, m.index + m[0].length);
    const g1 = readBraceGroup(s, afterCmd);
    if (!g1) break;
    const g2 = readBraceGroup(s, g1.end);
    if (!g2) break;
    s = `${s.slice(0, m.index)}${g1.content.trim()}\n\n${g2.content.trim()}${s.slice(g2.end)}`;
  }

  // Đổi \heva{...} -> \begin{cases}...\end{cases} và \hoac{...} -> \left[\begin{aligned}...\end{aligned}\right.
  for (const [cmd, openTex, closeTex] of [
    ["heva", "\\begin{cases}", "\\end{cases}"],
    ["hoac", "\\left[\\begin{aligned}", "\\end{aligned}\\right."],
  ] as const) {
    let loop = 0;
    const re = new RegExp(`\\\\${cmd}\\b`);
    while (loop < 40) {
      const m = re.exec(s);
      if (!m || m.index === undefined) break;
      loop += 1;
      const g = readBraceGroup(s, m.index + m[0].length);
      if (!g) break;
      s = `${s.slice(0, m.index)}${openTex}${g.content}${closeTex}${s.slice(g.end)}`;
    }
  }

  s = s
    .replace(/\\lq\\lq/g, "“")
    .replace(/\\rq\\rq/g, "”")
    .replace(/\\lq\b/g, "‘")
    .replace(/\\rq\b/g, "’")
    .replace(/\\allowdisplaybreaks/g, "")
    .replace(/\\noindent\b/g, "");
  return s.trim();
}

function stripTexComments(src: string): string {
  return src
    .split(/\r?\n/)
    .map((line) => {
      for (let i = 0; i < line.length; i++) {
        if (line[i] === "%" && (i === 0 || line[i - 1] !== "\\")) {
          return line.slice(0, i);
        }
      }
      return line;
    })
    .join("\n");
}

function extractLoigiai(src: string): { withoutSolution: string; solutionTex: string; inlineAnswerHint: string | null } {
  let working = src;
  let solutionTex = "";
  let inlineAnswerHint: string | null = null;

  const lgToken = "loigiai";
  const cmdPos = working.indexOf(lgToken);
  if (cmdPos > 0) {
    const afterPos = cmdPos + lgToken.length;
    const nextCh = working[afterPos] ?? "";
    if (!/[A-Za-z]/.test(nextCh)) {
      const g = readBraceGroup(working, afterPos);
      if (g) {
        solutionTex = g.content.trim();
        working = `${working.slice(0, cmdPos - 1)}${working.slice(g.end)}`.trim();
      }
    }
  }

  const boldLg = "textbf{Lời giải:}";
  const lgPos = working.lastIndexOf(boldLg);
  if (lgPos > 0) {
    if (!solutionTex) solutionTex = working.slice(lgPos + boldLg.length).trim();
    working = working.slice(0, lgPos - 1).trim();
  }

  const boldDa = "textbf{Đáp án:}";
  const daPos = working.lastIndexOf(boldDa);
  if (daPos > 0) {
    const rawAns = working.slice(daPos + boldDa.length).trim();
    inlineAnswerHint = rawAns.replace(/[^0-9A-Za-zÀ-ỹ,.;:+() -]+$/g, "").trim();
    working = working.slice(0, daPos - 1).trim();
  }

  return { withoutSolution: working, solutionTex, inlineAnswerHint };
}

function normalizeInlineTfAnswer(hint: string | null): string | null {
  if (!hint) return null;
  const letters: string[] = [];
  const cleaned = hint.replace(/[abcd][.):-]/gi, " ");
  for (const tok of cleaned.split(/[ ,;|]+/)) {
    const up = tok.trim().toUpperCase();
    if (up === "Đ" || up === "D" || up === "ĐÚNG" || up === "DUNG" || up === "TRUE") letters.push("Đ");
    else if (up === "S" || up === "SAI" || up === "FALSE") letters.push("S");
  }
  return letters.length === 4 ? letters.join("") : null;
}

export const TEX_EXAM_CODE_RE =
  /((?:mã\s*đề(?:\s+(?:thi|gốc|goc|chính\s*thức|chinh\s*thuc|minh\s*họa|minh\s*hoa|tham\s*khảo|tham\s*khao|mẫu|mau|số|so))*|mđ)\s*\}?\s*[:：.#=\-]?\s*\}?\s*\{?\s*)\b([0-9][A-Za-z0-9]{0,7})\b(?![\p{L}\p{M}\p{N}])/iu;
const TEX_EXAM_CODE_REPLACE_RE = new RegExp(TEX_EXAM_CODE_RE.source, "giu");

export function extractTexExamCode(texSource: string): string | null {
  const cleaned = stripTexComments(texSource);
  const mClean = TEX_EXAM_CODE_RE.exec(cleaned);
  if (mClean?.[2]) return mClean[2];
  const mMacro = /\\(?:def|newcommand)\s*\{?\\made\}?\s*\{\s*([A-Za-z0-9]{1,10})\s*\}/i.exec(cleaned);
  if (mMacro?.[1]) return mMacro[1];
  const mRaw = TEX_EXAM_CODE_RE.exec(texSource);
  if (mRaw?.[2]) return mRaw[2];
  return null;
}

function countFormulasImagesTables(tex: string): { formulas: number; images: number; tables: number } {
  const tikzMatches = tex.match(/\\begin\{(?:tikz|tkz)picture\}/g);
  const includeGfx = tex.match(/\\includegraphics\b/g);
  const images = (tikzMatches?.length ?? 0) + (includeGfx?.length ?? 0);
  const tables = tex.match(/\\begin\{(?:tabular|tabularx|array)\}/g)?.length ?? 0;
  const inlineMath = tex.match(/\$[^$]+\$/g)?.length ?? 0;
  const displayMath = tex.match(/\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$/g)?.length ?? 0;
  return { formulas: inlineMath + displayMath, images, tables };
}

function stripTrueMacro(opt: string): { cleaned: string; hasTrue: boolean } {
  const hasTrue = /\\True\b/.test(opt);
  const cleaned = opt.replace(/\\True\b\s*/g, "").trim();
  return { cleaned, hasTrue };
}

function inspectFreeMarkedOption(
  prefix: string,
  rawBody: string,
): { cleaned: string; hasTrue: boolean; hasStar: boolean; hasUnderline: boolean; hasBold: boolean } {
  let body = rawBody.trim();
  const hasStar = /\*/.test(prefix) || /^\*/.test(body);
  body = body.replace(/^\*+\s*/, "").trim();

  const openBraces = (prefix.match(/\{/g)?.length ?? 0) - (prefix.match(/\}/g)?.length ?? 0);
  if (openBraces > 0) {
    for (let k = 0; k < openBraces; k++) {
      if (body.endsWith("}")) {
        body = body.slice(0, -1).trim();
      }
    }
  }

  const hasUnderline = /\\underline\b/.test(prefix) || /\\underline\{/.test(body);
  const hasBold = /\\textbf\b/.test(prefix) || /^\\textbf\{[\s\S]*\}$/.test(body);

  if (/^\\underline\b/.test(body)) {
    const g = readBraceGroup(body, "\\underline".length);
    if (g && g.end === body.length) {
      body = g.content.trim();
    }
  }

  const t = stripTrueMacro(body);
  const cleaned = t.cleaned.replace(/^\*+\s*/, "").trim();
  return { cleaned, hasTrue: t.hasTrue, hasStar, hasUnderline, hasBold };
}

function cleanShortAnswerValue(raw: string): string {
  let s = raw.trim();
  if (s.startsWith("$") && s.endsWith("$") && s.length >= 2) {
    s = s.slice(1, -1).trim();
  }
  s = s.replace(/\{,\}/g, ",").replace(/\{\.\}/g, ".").replace(/[.;\s]+$/, "").trim();
  return s;
}

function parseFourBraceCommand(
  src: string,
  cmdRe: RegExp,
): { before: string; after: string; groups: string[] } | null {
  const m = cmdRe.exec(src);
  if (!m || m.index === undefined) return null;
  let cursor = skipOptionalBracket(src, m.index + m[0].length);
  const groups: string[] = [];
  while (groups.length < 4) {
    while (cursor < src.length && /\s/.test(src[cursor] ?? "")) cursor += 1;
    if (src.startsWith("\\par", cursor)) {
      cursor += 4;
      continue;
    }
    const g = readBraceGroup(src, cursor);
    if (!g) return null;
    groups.push(g.content.trim());
    cursor = g.end;
  }
  return {
    before: src.slice(0, m.index).trim(),
    after: src.slice(cursor).trim(),
    groups,
  };
}

function parseSingleTexBlock(rawBlock: string, fallbackKind: TexQuestionKind | null): Omit<TexAnalyzeQuestion, "index"> {
  const { withoutSolution, solutionTex, inlineAnswerHint } = extractLoigiai(rawBlock.trim());
  let working = withoutSolution
    .replace(/^\s*(?:\\textbf\{\s*)?(?:Câu(?:\s+hỏi)?|Bài|Mục|Question)\s+\d+\s*[.:/)]?\s*\}?\s*/i, "")
    .trim();

  // 1. Kiểm tra Đúng / Sai kiểu ex_test: \choiceTF, \choiceTFt, \choiceTF[t]
  const tfCmd = parseFourBraceCommand(working, /\\choiceTF(?:t|\[[^\]]*\])?\b/);
  if (tfCmd) {
    const rawStem = [tfCmd.before, tfCmd.after].filter(Boolean).join("\n").trim();
    const parsedSubs = tfCmd.groups.map(stripTrueMacro);
    const anyTrue = parsedSubs.some((x) => x.hasTrue);
    const answer = anyTrue ? parsedSubs.map((x) => (x.hasTrue ? "Đ" : "S")).join("") : null;
    const counts = countFormulasImagesTables(withoutSolution);
    return {
      kind: "truefalse",
      stem: normalizeVietnameseTexForPreview(rawStem),
      rawStemTex: rawStem,
      options: [],
      rawOptionsTex: [],
      statements: parsedSubs.map((x) => normalizeVietnameseTexForPreview(x.cleaned)),
      rawStatementsTex: parsedSubs.map((x) => x.cleaned),
      solutionTex,
      formula_count: counts.formulas,
      image_count: counts.images,
      table_count: counts.tables,
      answer,
    };
  }

  // 2. Kiểm tra Trắc nghiệm 4 phương án kiểu ex_test: \choice, \motcot, \haicot, \boncot, \choiceOne/Two/Four
  const mcqCmd = parseFourBraceCommand(
    working,
    /\\(?:choice(?:One|Two|Four)?|motcot|haicot|boncot)\b/,
  );
  if (mcqCmd) {
    const rawStem = [mcqCmd.before, mcqCmd.after].filter(Boolean).join("\n").trim();
    const parsedOpts = mcqCmd.groups.map(stripTrueMacro);
    const trueIdx = parsedOpts.findIndex((x) => x.hasTrue);
    let answer: string | null = trueIdx >= 0 ? (MCQ_LETTERS[trueIdx] ?? null) : null;
    if (!answer && solutionTex) {
      const mSol = /Chọn\s+(?:đáp\s+án\s+)?([A-D])\b/i.exec(solutionTex);
      if (mSol?.[1]) answer = mSol[1].toUpperCase();
    }
    const counts = countFormulasImagesTables(withoutSolution);
    return {
      kind: "mcq",
      stem: normalizeVietnameseTexForPreview(rawStem),
      rawStemTex: rawStem,
      options: parsedOpts.map((x) => normalizeVietnameseTexForPreview(x.cleaned)),
      rawOptionsTex: parsedOpts.map((x) => x.cleaned),
      statements: [],
      rawStatementsTex: [],
      solutionTex,
      formula_count: counts.formulas,
      image_count: counts.images,
      table_count: counts.tables,
      answer,
    };
  }

  // 3. Kiểm tra Trả lời ngắn kiểu ex_test: \shortans[...]{...} hoặc \dapAn{...} hoặc dòng Đáp số:
  const shortCmdMatch = /\\(?:shortans|dapAn)\b/.exec(working);
  if (shortCmdMatch && shortCmdMatch.index !== undefined) {
    const afterOpt = skipOptionalBracket(working, shortCmdMatch.index + shortCmdMatch[0].length);
    const g = readBraceGroup(working, afterOpt);
    if (g) {
      const rawStem = `${working.slice(0, shortCmdMatch.index)}${working.slice(g.end)}`.trim();
      const ans = cleanShortAnswerValue(g.content);
      const counts = countFormulasImagesTables(withoutSolution);
      return {
        kind: "short",
        stem: normalizeVietnameseTexForPreview(rawStem),
        rawStemTex: rawStem,
        options: [],
        rawOptionsTex: [],
        statements: [],
        rawStatementsTex: [],
        solutionTex,
        formula_count: counts.formulas,
        image_count: counts.images,
        table_count: counts.tables,
        answer: ans || null,
      };
    }
  }

  // 4. Kiểm tra môi trường tasks (\begin{tasks}...\task...\end{tasks})
  const tasksMatch = /\\begin\{tasks\}(?:\s*\[[^\]]*\])?(?:\s*\([^)]*\))?(?:\s*\[[^\]]*\])?([\s\S]*?)\\end\{tasks\}/.exec(working);
  if (tasksMatch && tasksMatch.index !== undefined) {
    const rawStem = `${working.slice(0, tasksMatch.index)}${working.slice(tasksMatch.index + tasksMatch[0].length)}`.trim();
    const rawItems = (tasksMatch[1] ?? "")
      .split(/\\task\b\*?/)
      .map((x) => x.trim())
      .filter((x) => x.length > 0);
    if (rawItems.length >= 2) {
      const parsedOpts = rawItems.slice(0, 4).map((item) => {
        const cleanedPrefix = item.replace(/^(?:\\textbf\{)?[A-D][.)]\}?\s*/, "");
        const t = stripTrueMacro(cleanedPrefix);
        const ul = /\\underline\{\s*[A-D]\s*[.)]?\s*\}/.test(item);
        return { cleaned: t.cleaned, hasTrue: t.hasTrue || ul };
      });
      const trueIdx = parsedOpts.findIndex((x) => x.hasTrue);
      const counts = countFormulasImagesTables(withoutSolution);
      return {
        kind: "mcq",
        stem: normalizeVietnameseTexForPreview(rawStem),
        rawStemTex: rawStem,
        options: parsedOpts.map((x) => normalizeVietnameseTexForPreview(x.cleaned)),
        rawOptionsTex: parsedOpts.map((x) => x.cleaned),
        statements: [],
        rawStatementsTex: [],
        solutionTex,
        formula_count: counts.formulas,
        image_count: counts.images,
        table_count: counts.tables,
        answer: trueIdx >= 0 ? (MCQ_LETTERS[trueIdx] ?? null) : (inlineAnswerHint && /^[A-D]$/i.test(inlineAnswerHint.trim()) ? inlineAnswerHint.trim().toUpperCase() : null),
      };
    }
  }

  // 5. Kiểm tra enumerate a) b) c) d) cho Đúng/Sai
  const enumMatch = /\\begin\{enumerate\}(?:\s*\[([^\]]*)\])?([\s\S]*?)\\end\{enumerate\}/.exec(working);
  if (enumMatch && enumMatch.index !== undefined) {
    const labelSpec = enumMatch[1] ?? "";
    const items = (enumMatch[2] ?? "")
      .split(/\\item\b/)
      .map((x) => x.trim())
      .filter((x) => x.length > 0);
    if (items.length === 4 && (fallbackKind === "truefalse" || /alph|a\)/i.test(labelSpec) || items.some((x) => /\\True\b/.test(x)))) {
      const rawStem = `${working.slice(0, enumMatch.index)}${working.slice(enumMatch.index + enumMatch[0].length)}`.trim();
      const parsedSubs = items.map(stripTrueMacro);
      const anyTrue = parsedSubs.some((x) => x.hasTrue);
      const counts = countFormulasImagesTables(withoutSolution);
      return {
        kind: "truefalse",
        stem: normalizeVietnameseTexForPreview(rawStem),
        rawStemTex: rawStem,
        options: [],
        rawOptionsTex: [],
        statements: parsedSubs.map((x) => normalizeVietnameseTexForPreview(x.cleaned)),
        rawStatementsTex: parsedSubs.map((x) => x.cleaned),
        solutionTex,
        formula_count: counts.formulas,
        image_count: counts.images,
        table_count: counts.tables,
        answer: anyTrue ? parsedSubs.map((x) => (x.hasTrue ? "Đ" : "S")).join("") : normalizeInlineTfAnswer(inlineAnswerHint),
      };
    }
  }

  // 6. Kiểm tra phương án gõ tự do A. ... B. ... C. ... D. ... (hỗ trợ *A. / A*. / \underline / \textbf tương phản 1/4)
  const freeMcqRe =
    /(?:^|\n)\s*((?:\\(?:textbf|underline)\{\s*){0,2}\*?\s*A\s*\*?\s*[.)]\s*\*?\}?(?:\})?)\s+([\s\S]+?)\s+((?:\\(?:textbf|underline)\{\s*){0,2}\*?\s*B\s*\*?\s*[.)]\s*\*?\}?(?:\})?)\s+([\s\S]+?)\s+((?:\\(?:textbf|underline)\{\s*){0,2}\*?\s*C\s*\*?\s*[.)]\s*\*?\}?(?:\})?)\s+([\s\S]+?)\s+((?:\\(?:textbf|underline)\{\s*){0,2}\*?\s*D\s*\*?\s*[.)]\s*\*?\}?(?:\})?)\s+([\s\S]+)$/;
  const freeMcq = freeMcqRe.exec(working);
  if (freeMcq && freeMcq.index !== undefined && fallbackKind !== "truefalse") {
    const rawStem = working.slice(0, freeMcq.index).trim();
    const parsedOpts = [
      inspectFreeMarkedOption(freeMcq[1] ?? "", freeMcq[2] ?? ""),
      inspectFreeMarkedOption(freeMcq[3] ?? "", freeMcq[4] ?? ""),
      inspectFreeMarkedOption(freeMcq[5] ?? "", freeMcq[6] ?? ""),
      inspectFreeMarkedOption(freeMcq[7] ?? "", freeMcq[8] ?? ""),
    ];
    const trueIdx = parsedOpts.findIndex((x) => x.hasTrue);
    const starIdxs = parsedOpts.map((x, i) => (x.hasStar ? i : -1)).filter((i) => i >= 0);
    const ulIdxs = parsedOpts.map((x, i) => (x.hasUnderline ? i : -1)).filter((i) => i >= 0);
    const boldIdxs = parsedOpts.map((x, i) => (x.hasBold ? i : -1)).filter((i) => i >= 0);
    let answer: string | null =
      trueIdx >= 0
        ? (MCQ_LETTERS[trueIdx] ?? null)
        : starIdxs.length === 1
          ? (MCQ_LETTERS[starIdxs[0]!] ?? null)
          : ulIdxs.length === 1
            ? (MCQ_LETTERS[ulIdxs[0]!] ?? null)
            : boldIdxs.length === 1
              ? (MCQ_LETTERS[boldIdxs[0]!] ?? null)
              : inlineAnswerHint && /^[A-D]$/i.test(inlineAnswerHint.trim())
                ? inlineAnswerHint.trim().toUpperCase()
                : null;
    if (!answer && solutionTex) {
      const mSol = Array.from(solutionTex.matchAll(/Chọn\s+(?:đáp\s+án\s+)?([A-D])\b/gi)).pop();
      if (mSol?.[1]) answer = mSol[1].toUpperCase();
    }
    const counts = countFormulasImagesTables(withoutSolution);
    return {
      kind: "mcq",
      stem: normalizeVietnameseTexForPreview(rawStem),
      rawStemTex: rawStem,
      options: parsedOpts.map((x) => normalizeVietnameseTexForPreview(x.cleaned)),
      rawOptionsTex: parsedOpts.map((x) => x.cleaned),
      statements: [],
      rawStatementsTex: [],
      solutionTex,
      formula_count: counts.formulas,
      image_count: counts.images,
      table_count: counts.tables,
      answer,
    };
  }

  // 7. Kiểm tra ý gõ tự do a) ... b) ... c) ... d) ... (hỗ trợ *a) / a*) / \underline / \textbf)
  const freeTfRe =
    /(?:^|\n)\s*((?:\\(?:textbf|underline)\{\s*){0,2}\*?\s*a\s*\*?\s*[.)]\s*\*?\}?(?:\})?)\s+([\s\S]+?)\n\s*((?:\\(?:textbf|underline)\{\s*){0,2}\*?\s*b\s*\*?\s*[.)]\s*\*?\}?(?:\})?)\s+([\s\S]+?)\n\s*((?:\\(?:textbf|underline)\{\s*){0,2}\*?\s*c\s*\*?\s*[.)]\s*\*?\}?(?:\})?)\s+([\s\S]+?)\n\s*((?:\\(?:textbf|underline)\{\s*){0,2}\*?\s*d\s*\*?\s*[.)]\s*\*?\}?(?:\})?)\s+([\s\S]+)$/;
  const freeTf = freeTfRe.exec(working);
  if (freeTf && freeTf.index !== undefined) {
    const rawStem = working.slice(0, freeTf.index).trim();
    const parsedSubs = [
      inspectFreeMarkedOption(freeTf[1] ?? "", freeTf[2] ?? ""),
      inspectFreeMarkedOption(freeTf[3] ?? "", freeTf[4] ?? ""),
      inspectFreeMarkedOption(freeTf[5] ?? "", freeTf[6] ?? ""),
      inspectFreeMarkedOption(freeTf[7] ?? "", freeTf[8] ?? ""),
    ];
    const anyTrue = parsedSubs.some((x) => x.hasTrue);
    const anyStar = parsedSubs.some((x) => x.hasStar);
    const anyUl = parsedSubs.some((x) => x.hasUnderline);
    const boldCount = parsedSubs.filter((x) => x.hasBold).length;
    const answer = anyTrue
      ? parsedSubs.map((x) => (x.hasTrue ? "Đ" : "S")).join("")
      : anyStar
        ? parsedSubs.map((x) => (x.hasStar ? "Đ" : "S")).join("")
        : anyUl
          ? parsedSubs.map((x) => (x.hasUnderline ? "Đ" : "S")).join("")
          : boldCount > 0 && boldCount < 4
            ? parsedSubs.map((x) => (x.hasBold ? "Đ" : "S")).join("")
            : normalizeInlineTfAnswer(inlineAnswerHint);
    const counts = countFormulasImagesTables(withoutSolution);
    return {
      kind: "truefalse",
      stem: normalizeVietnameseTexForPreview(rawStem),
      rawStemTex: rawStem,
      options: [],
      rawOptionsTex: [],
      statements: parsedSubs.map((x) => normalizeVietnameseTexForPreview(x.cleaned)),
      rawStatementsTex: parsedSubs.map((x) => x.cleaned),
      solutionTex,
      formula_count: counts.formulas,
      image_count: counts.images,
      table_count: counts.tables,
      answer,
    };
  }

  // 8. Kiểm tra dòng "Đáp số: ..." hoặc "Đáp án: ..." ở cuối câu trả lời ngắn
  const dapSoMatch = /(?:^|\n)\s*(?:\\textbf\{)?(?:Đáp\s*số|Đáp\s*án|Trả\s*lời)\s*[:：]\}?\s*([^\n]+)$/i.exec(working);
  if (dapSoMatch && dapSoMatch.index !== undefined) {
    const rawStem = working.slice(0, dapSoMatch.index).trim();
    const ans = cleanShortAnswerValue(dapSoMatch[1] ?? "");
    const counts = countFormulasImagesTables(withoutSolution);
    return {
      kind: fallbackKind === "essay" ? "essay" : "short",
      stem: normalizeVietnameseTexForPreview(rawStem),
      rawStemTex: rawStem,
      options: [],
      rawOptionsTex: [],
      statements: [],
      rawStatementsTex: [],
      solutionTex,
      formula_count: counts.formulas,
      image_count: counts.images,
      table_count: counts.tables,
      answer: ans || null,
    };
  }

  const finalKind: TexQuestionKind = fallbackKind ?? "short";
  const counts = countFormulasImagesTables(withoutSolution);
  return {
    kind: finalKind,
    stem: normalizeVietnameseTexForPreview(working),
    rawStemTex: working,
    options: [],
    rawOptionsTex: [],
    statements: [],
    rawStatementsTex: [],
    solutionTex,
    formula_count: counts.formulas,
    image_count: counts.images,
    table_count: counts.tables,
    answer: finalKind === "short" && inlineAnswerHint ? cleanShortAnswerValue(inlineAnswerHint) || null : null,
  };
}

function splitPreambleAndBody(rawTex: string): { preamble: string; body: string; postamble: string } {
  const beginDoc = rawTex.indexOf("\\begin{document}");
  if (beginDoc < 0) {
    return { preamble: "", body: rawTex, postamble: "" };
  }
  const bodyStart = beginDoc + "\\begin{document}".length;
  const endDoc = rawTex.lastIndexOf("\\end{document}");
  if (endDoc < 0 || endDoc < bodyStart) {
    return { preamble: rawTex.slice(0, bodyStart), body: rawTex.slice(bodyStart), postamble: "\\end{document}" };
  }
  return {
    preamble: rawTex.slice(0, bodyStart),
    body: rawTex.slice(bodyStart, endDoc),
    postamble: rawTex.slice(endDoc),
  };
}

function detectKindFromPartTitle(title: string): TexQuestionKind | null {
  const norm = title
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
  if (norm.includes("TU LUAN")) return "essay";
  if (norm.includes("DUNG SAI")) return "truefalse";
  if (norm.includes("TRA LOI NGAN") || norm.includes("DIEN KHUYET") || norm.includes("DIEN DAP AN")) return "short";
  if (norm.includes("NHIEU PHUONG AN") || norm.includes("TRAC NGHIEM")) return "mcq";
  return null;
}

function splitQuestionsInSectionChunk(
  chunk: string,
  hintKind: TexQuestionKind | null,
): { questions: Omit<TexAnalyzeQuestion, "index">[]; leadChunk: string } {
  // Ưu tiên 1: môi trường \begin{ex}...\end{ex} hoặc \begin{bt}...\end{bt}
  const exRegex = /\\begin\{(?:ex|bt)\}(?:\s*\[[^\]]*\])?([\s\S]*?)\\end\{(?:ex|bt)\}/g;
  const exMatches = Array.from(chunk.matchAll(exRegex));
  if (exMatches.length > 0) {
    return {
      leadChunk: chunk.slice(0, exMatches[0]?.index ?? 0),
      questions: exMatches.map((m) => parseSingleTexBlock(m[1] ?? "", hintKind)),
    };
  }

  // Ưu tiên 2: mốc Câu 1. / Câu hỏi 1. / Bài 1) / Mục 2/ / Question 1.
  const cauRegex =
    /(?:^|\n)\s*(?:\\noindent\s*)?(?:\\textbf\{\s*(?:Câu(?:\s+hỏi)?|Bài|Mục|Question)\s+\d+\s*[.:/)]?\s*\}|(?:Câu(?:\s+hỏi)?|Bài|Mục|Question)\s+\d+\s*[.:/)])/gi;
  const cauMatches = Array.from(chunk.matchAll(cauRegex));
  if (cauMatches.length > 0) {
    return {
      leadChunk: chunk.slice(0, cauMatches[0]?.index ?? 0),
      questions: cauMatches.map((m, idx) => {
        const start = (m.index ?? 0) + m[0].length;
        const end = cauMatches[idx + 1]?.index ?? chunk.length;
        return parseSingleTexBlock(chunk.slice(start, end), hintKind);
      }),
    };
  }

  // Ưu tiên 3: \begin{enumerate} cấp ngoài chứa các \item câu hỏi
  const outerEnum = /\\begin\{enumerate\}(?:\s*\[[^\]]*\])?([\s\S]*)\\end\{enumerate\}/.exec(chunk);
  if (outerEnum?.[1]) {
    // Tách các \item cấp ngoài (không tách \item nằm trong enumerate con)
    const inner = outerEnum[1];
    const items: string[] = [];
    let depth = 0;
    let lastCut = -1;
    const tokenRe = /\\begin\{enumerate\}|\\end\{enumerate\}|\\item\b/g;
    for (const tk of inner.matchAll(tokenRe)) {
      const token = tk[0];
      const pos = tk.index ?? 0;
      if (token === "\\begin{enumerate}") depth += 1;
      else if (token === "\\end{enumerate}") depth = Math.max(0, depth - 1);
      else if (depth === 0) {
        if (lastCut >= 0) items.push(inner.slice(lastCut, pos).trim());
        lastCut = pos + token.length;
      }
    }
    if (lastCut >= 0) items.push(inner.slice(lastCut).trim());
    if (items.length > 0) {
      return {
        leadChunk: chunk.slice(0, outerEnum.index ?? 0),
        questions: items.filter(Boolean).map((it) => parseSingleTexBlock(it, hintKind)),
      };
    }
  }

  return { leadChunk: chunk, questions: [] };
}

const FORBIDDEN_PREAMBLE_DEF_RE =
  /\\(input|include|includeonly|openin|openout|read|write|immediate|catcode|csname|endinput|usepackage|documentclass|InputIfFileExists|lstinputlisting|verbatiminput)(?![A-Za-z])/i;

function readBalancedGroup(src: string, openPos: number, openCh: string, closeCh: string): { text: string; end: number } | null {
  if (src[openPos] !== openCh) return null;
  let depth = 0;
  for (let i = openPos; i < src.length; i += 1) {
    const ch = src[i];
    if (ch === "\\") {
      i += 1;
      continue;
    }
    if (ch === openCh) depth += 1;
    else if (ch === closeCh) {
      depth -= 1;
      if (depth === 0) return { text: src.slice(openPos, i + 1), end: i + 1 };
    }
  }
  return null;
}

/**
 * Trích các định nghĩa màu & style TikZ an toàn từ preamble của đề gốc
 * (\definecolor, \colorlet, \tikzset, \tikzstyle) để chèn kèm vào từng khối
 * \begin{tikzpicture}...\end{tikzpicture}, giúp biên dịch độc lập không bị lỗi "Undefined color".
 */
export function extractSafePreambleDefs(preamble: string): string {
  if (!preamble.trim()) return "";
  const cleaned = stripTexComments(preamble);
  const defs: string[] = [];
  const seen = new Set<string>();
  const addDef = (snippet: string) => {
    const trimmed = snippet.trim();
    if (!trimmed || FORBIDDEN_PREAMBLE_DEF_RE.test(trimmed)) return;
    if (seen.has(trimmed)) return;
    seen.add(trimmed);
    defs.push(trimmed);
  };

  // 1) \definecolor{name}{model}{spec} (hoặc \definecolor[type]{name}{model}{spec})
  const defColorRe = /\\definecolor(?:\[[^\]]*\])?\{[^{}]+\}\{[^{}]+\}\{[^{}]+\}/g;
  for (const m of cleaned.matchAll(defColorRe)) {
    if (m[0]) addDef(m[0]);
  }

  // 2) \colorlet{name}{spec}
  const colorletRe = /\\colorlet\{[^{}]+\}\{[^{}]+\}/g;
  for (const m of cleaned.matchAll(colorletRe)) {
    if (m[0]) addDef(m[0]);
  }

  // 3) \tikzset{...} (hỗ trợ ngoặc nhọn lồng nhau)
  const tikzsetRe = /\\tikzset\s*\{/g;
  for (const m of cleaned.matchAll(tikzsetRe)) {
    const start = m.index ?? 0;
    const openBrace = start + m[0].length - 1;
    const grp = readBalancedGroup(cleaned, openBrace, "{", "}");
    if (grp) addDef(cleaned.slice(start, grp.end));
  }

  // 4) \tikzstyle{name}=[...];
  const tikzstyleRe = /\\tikzstyle\{[^{}]+\}\s*=\s*\[/g;
  for (const m of cleaned.matchAll(tikzstyleRe)) {
    const start = m.index ?? 0;
    const openBracket = start + m[0].length - 1;
    const grp = readBalancedGroup(cleaned, openBracket, "[", "]");
    if (grp) {
      let end = grp.end;
      if (cleaned[end] === ";") end += 1;
      addDef(cleaned.slice(start, end));
    }
  }

  return defs.join("\n");
}

/**
 * Chèn các định nghĩa màu/style an toàn vào ngay sau \begin{tikzpicture}[...]
 * của mỗi khối TikZ (chỉ chèn những dòng mà khối hình chưa có sẵn).
 */
export function injectPreambleDefsIntoTikzBlocks(tex: string, preambleDefs: string): string {
  const defLines = preambleDefs
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!defLines.length || !tex.includes("\\begin{tikzpicture}")) return tex;

  return tex.replace(/\\begin\{tikzpicture\}(?:\s*\[[^\]]*\])?[\s\S]*?\\end\{tikzpicture\}/g, (block) => {
    const openMatch = /^\\begin\{tikzpicture\}(?:\s*\[[^\]]*\])?/.exec(block);
    if (!openMatch) return block;
    const missing = defLines.filter((line) => !block.includes(line));
    if (!missing.length) return block;
    const head = openMatch[0];
    const rest = block.slice(head.length);
    return `${head}\n${missing.join("\n")}${rest.startsWith("\n") ? rest : `\n${rest}`}`;
  });
}

/** Phân tích file .tex bất kỳ để hiển thị Tiền xử lý & Bảng xác nhận đáp án trên Web */
export function analyzeTexExam(texSource: string, fileName = "de-goc.tex"): TexAnalyzeResponse {
  const cleaned = stripTexComments(texSource);
  const { preamble, body: rawBody } = splitPreambleAndBody(cleaned);
  const safePreambleDefs = extractSafePreambleDefs(preamble);
  const body = safePreambleDefs ? injectPreambleDefsIntoTikzBlocks(rawBody, safePreambleDefs) : rawBody;
  const hasExTest = /ex_test|\\begin\{ex\}|\\choiceTF|\\shortans/.test(cleaned);

  const detectedCode = extractTexExamCode(texSource);

  // Cắt bỏ khối BẢNG ĐÁP ÁN ở cuối nếu có (nhưng cố đọc đáp án dự phòng nếu câu chưa có \True)
  const trailingKeyMap: Record<number, string> = {};
  let mainBody = body;
  const keyHeaderMatch = /(?:\\section\*?\{[^}]*BẢNG\s+ĐÁP\s+ÁN[^}]*\}|(?:^|\n)\s*(?:\\textbf\{)?BẢNG\s+ĐÁP\s+ÁN\b)/i.exec(body);
  if (keyHeaderMatch && keyHeaderMatch.index !== undefined) {
    const keyTail = body.slice(keyHeaderMatch.index);
    mainBody = body.slice(0, keyHeaderMatch.index);
    for (const pair of keyTail.matchAll(/\b(\d{1,2})\s*[.:|-]\s*([A-D])\b/g)) {
      const qn = Number(pair[1]);
      const ans = pair[2];
      if (qn >= 1 && ans) trailingKeyMap[qn] = ans.toUpperCase();
    }
  }

  // Tìm tiêu đề PHẦN I / II / III / IV (dạng \section*{PHẦN I...} hoặc dòng chữ PHẦN I...)
  const partHeaderRe = /(?:^|\n)\s*(?:\\(?:part|section|subsection)\*?\{\s*(PHẦN\s+(?:IV|III|II|I|[1-4])[^}\n]*)\}|(?:\\noindent\s*)?(?:\\textbf\{\s*)?(PHẦN\s+(?:IV|III|II|I|[1-4])[^\n}]*\}?))/gi;
  const partHeaders = Array.from(mainBody.matchAll(partHeaderRe));

  const rawParts: { key: string; title: string; kind: TexQuestionKind; questions: Omit<TexAnalyzeQuestion, "index">[] }[] = [];
  const leadChunks: string[] = [];

  if (partHeaders.length > 0) {
    leadChunks.push(mainBody.slice(0, partHeaders[0]?.index ?? 0));
    partHeaders.forEach((ph, idx) => {
      const rawTitle = (ph[1] ?? ph[2] ?? "").replace(/\}$/, "").trim();
      const romanMatch = /PHẦN\s+(IV|III|II|I|[1-4])\b/i.exec(rawTitle);
      const token = (romanMatch?.[1] ?? String(idx + 1)).toUpperCase();
      const keyMap: Record<string, string> = { "1": "I", "2": "II", "3": "III", "4": "IV" };
      const partKey = keyMap[token] ?? token;
      const hintKind = detectKindFromPartTitle(rawTitle);
      const start = (ph.index ?? 0) + ph[0].length;
      const end = partHeaders[idx + 1]?.index ?? mainBody.length;
      const splitRes = splitQuestionsInSectionChunk(mainBody.slice(start, end), hintKind);
      if (splitRes.leadChunk.trim()) leadChunks.push(splitRes.leadChunk);
      const qs = splitRes.questions;
      if (qs.length > 0) {
        const resolvedKind: TexQuestionKind = hintKind ?? qs[0]?.kind ?? "mcq";
        rawParts.push({
          key: partKey,
          title: rawTitle || PART_DEFAULT_TITLES[resolvedKind],
          kind: resolvedKind,
          questions: qs,
        });
      }
    });
  } else {
    // File không chia tiêu đề PHẦN -> tự động tách toàn bộ câu rồi gom nhóm chuẩn theo loại câu (mcq -> truefalse -> short -> essay)
    const splitRes = splitQuestionsInSectionChunk(mainBody, null);
    if (splitRes.leadChunk.trim()) leadChunks.push(splitRes.leadChunk);
    const allQs = splitRes.questions;
    const buckets: Record<TexQuestionKind, Omit<TexAnalyzeQuestion, "index">[]> = {
      mcq: [],
      truefalse: [],
      short: [],
      essay: [],
    };
    for (const q of allQs) {
      buckets[q.kind].push(q);
    }
    let partCounter = 0;
    for (const k of ["mcq", "truefalse", "short", "essay"] as const) {
      if (buckets[k].length === 0) continue;
      const pKey = PART_KEYS[partCounter] ?? String(partCounter + 1);
      partCounter += 1;
      rawParts.push({
        key: pKey,
        title: PART_DEFAULT_TITLES[k],
        kind: k,
        questions: buckets[k],
      });
    }
  }

  if (rawParts.length === 0) {
    throw new Error(
      "Không tìm thấy câu hỏi LaTeX hợp lệ. File .tex cần chứa môi trường \\begin{ex}...\\end{ex} hoặc các mốc 'Câu 1.', '\\item' kèm phương án.",
    );
  }

  const parts: TexAnalyzePart[] = [];
  const answerSummary: Record<string, { detected: number; total: number }> = {};
  const warnings: string[] = [];
  let totalFormulas = 0;
  let totalImages = 0;
  let needsAiNormalize = false;
  let hasLeadSharedContext = false;
  let hasMissingAnswers = false;

  for (const lc of leadChunks) {
    const trimmedLead = lc.trim();
    if (!trimmedLead) continue;
    const leadCounts = countFormulasImagesTables(trimmedLead);
    totalImages += leadCounts.images;
    if (leadCounts.images > 0 || leadCounts.formulas > 0) {
      hasLeadSharedContext = true;
      needsAiNormalize = true;
    }
  }

  for (const rp of rawParts) {
    const missingIdx: number[] = [];
    const badOptIdx: number[] = [];
    const questions: TexAnalyzeQuestion[] = rp.questions.map((q, idx) => {
      const qIndex = idx + 1;
      let ans = q.answer;
      if (!ans && rp.kind === "mcq" && trailingKeyMap[qIndex]) {
        ans = trailingKeyMap[qIndex] ?? null;
      }
      totalFormulas += q.formula_count;
      totalImages += q.image_count;
      if (rp.kind !== "essay" && !ans) missingIdx.push(qIndex);
      if (rp.kind === "mcq" && q.options.length !== 4) badOptIdx.push(qIndex);
      if (rp.kind === "truefalse" && q.statements.length !== 4) badOptIdx.push(qIndex);
      return { ...q, index: qIndex, answer: ans };
    });

    const detected = questions.filter((q) => Boolean(q.answer)).length;
    answerSummary[rp.key] = { detected, total: questions.length };

    if (missingIdx.length > 0 && rp.kind !== "essay") {
      hasMissingAnswers = true;
      const sample = missingIdx.slice(0, 6).map((n) => `Câu ${n}`).join(", ");
      const more = missingIdx.length > 6 ? ` (+${missingIdx.length - 6} câu)` : "";
      warnings.push(`Phần ${rp.key}: còn ${missingIdx.length} câu chưa gắn đáp án \\True / \\shortans (${sample}${more}) — hãy xác nhận ở bảng dưới.`);
    }
    if (badOptIdx.length > 0) {
      needsAiNormalize = true;
      warnings.push(`Phần ${rp.key}: phát hiện câu chưa đủ 4 phương án/mệnh đề (${badOptIdx.map((n) => `Câu ${n}`).join(", ")}).`);
    }

    parts.push({
      part: rp.key,
      kind: rp.kind,
      title: rp.title,
      count: questions.length,
      detected_answers: detected,
      questions,
    });
  }

  let hasMixedStructure = false;
  const nestedTfRe = /\n\s*(?:\\(?:textbf|underline)\{\s*)?\*?\s*a[.)]\s+[\s\S]+?\n\s*(?:\\(?:textbf|underline)\{\s*)?\*?\s*b[.)]\s+/;
  const nestedMcqRe = /(?:^|\n)\s*(?:\\(?:textbf|underline)\{\s*)?\*?\s*A[.)]\s+[\s\S]+?\s+(?:\\(?:textbf|underline)\{\s*)?\*?\s*B[.)]\s+/;
  const nestedHeaderRe = /\n\s*(?:\\textbf\{\s*)?(?:\d+\s*[.)/]|(?:Câu|Bài|Mục|Question)\s+)/i;

  for (const p of parts) {
    for (const q of p.questions) {
      const segsToCheck: string[] = [q.rawStemTex];
      if (p.kind === "mcq" && q.rawOptionsTex.length > 0) {
        segsToCheck.push(q.rawOptionsTex[q.rawOptionsTex.length - 1] ?? "");
      } else if (p.kind === "truefalse" && q.rawStatementsTex.length > 0) {
        segsToCheck.push(q.rawStatementsTex[q.rawStatementsTex.length - 1] ?? "");
      }
      for (const seg of segsToCheck) {
        if (!seg) continue;
        if (nestedTfRe.test(seg) || nestedMcqRe.test(seg) || nestedHeaderRe.test(seg)) {
          hasMixedStructure = true;
          needsAiNormalize = true;
          break;
        }
      }
      if (hasMixedStructure) break;
    }
    if (hasMixedStructure) break;
  }

  const totalQuestions = parts.reduce((s, p) => s + p.count, 0);
  if (totalQuestions === 0 && cleaned.trim().length > 80) {
    needsAiNormalize = true;
  }
  if (totalQuestions === 1 && cleaned.trim().length > 350 && totalFormulas >= 6) {
    hasMixedStructure = true;
    needsAiNormalize = true;
  }
  if (hasMissingAnswers) {
    needsAiNormalize = true;
  }

  if (hasMixedStructure) {
    warnings.unshift(
      "⚠️ Phát hiện câu hỏi có dấu hiệu gộp nhiều câu hoặc cấu trúc gõ tự do — hãy bấm '✨ Chuẩn hóa & Giải bằng AI' để tách chuẩn từng câu trước khi trộn.",
    );
  }
  if (hasLeadSharedContext) {
    warnings.unshift(
      "⚠️ Phát hiện giả thiết toán học hoặc hình vẽ TikZ nằm ngoài phạm vi từng câu (ngữ liệu dùng chung) — hãy bấm '✨ Chuẩn hóa & Giải bằng AI' để ghép dữ kiện vào đúng các câu liên quan trước khi trộn.",
    );
  }

  // Giữ biến preamble đã kiểm tra để báo cảnh báo nếu file chỉ là đoạn cắt không có \documentclass
  if (!preamble) {
    warnings.push("File .tex chưa có phần khai báo \\documentclass ở đầu — hệ thống sẽ tự bọc khung LaTeX chuẩn tiếng Việt khi xuất đề .tex.");
  }

  return {
    source: fileName,
    size: new TextEncoder().encode(texSource).length,
    source_format: "tex",
    detected_exam_code: detectedCode,
    has_ex_test: hasExTest,
    needs_ai_normalize: needsAiNormalize,
    total_questions: totalQuestions,
    total_formulas: totalFormulas,
    total_images: totalImages,
    answer_summary: answerSummary,
    warnings,
    parts,
  };
}

// ===== PRNG tất định Mulberry32 =====
function makeRng(seed: number): () => number {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function permuteIndices(n: number, rng: () => number): number[] {
  const arr = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i] ?? 0;
    arr[i] = arr[j] ?? 0;
    arr[j] = tmp;
  }
  return arr;
}

function normalizeTruth4(ans: string): string[] {
  const out: string[] = [];
  for (const ch of (ans || "").toUpperCase()) {
    if (ch === "Đ" || ch === "D" || ch === "T" || ch === "1") out.push("Đ");
    else if (ch === "S" || ch === "F" || ch === "0") out.push("S");
  }
  while (out.length < 4) out.push("");
  return out.slice(0, 4);
}

function computeExamCode(prefix: string, index: number): string {
  const clean = prefix.trim() || "101";
  const m = /^(.*?)(\d+)$/.exec(clean);
  if (m) {
    const head = m[1] ?? "";
    const num = m[2] ?? "101";
    return `${head}${String(Number(num) + index).padStart(num.length, "0")}`;
  }
  return `${clean}${String(index + 1).padStart(2, "0")}`;
}

function buildStudentTexFile(
  rawSource: string,
  hasExTest: boolean,
  examCode: string,
  customTitle: string,
  parts: {
    part: string;
    kind: TexQuestionKind;
    title: string;
    questions: {
      index: number;
      rawStemTex: string;
      rawOptionsTex: string[];
      rawStatementsTex: string[];
      answer: string;
    }[];
  }[],
  stripMarks: boolean,
): string {
  const { preamble, postamble } = splitPreambleAndBody(rawSource);
  const defaultPreamble = [
    "\\documentclass[12pt,a4paper]{article}",
    "\\usepackage[utf8]{vietnam}",
    "\\usepackage{amsmath,amssymb,amsfonts,tikz}",
    "\\usepackage[left=1.8cm,right=1.8cm,top=1.8cm,bottom=1.8cm]{geometry}",
    "\\begin{document}",
  ].join("\n");

  const syncedPreamble = preamble
    ? preamble.replace(TEX_EXAM_CODE_REPLACE_RE, `$1${examCode}`)
    : defaultPreamble;

  const lines: string[] = [syncedPreamble, ""];
  if (customTitle.trim()) {
    lines.push(`\\begin{center}{\\Large\\bfseries ${customTitle.trim()}}\\\\[4pt]{\\bfseries MÃ ĐỀ: ${examCode}}\\end{center}`);
  } else {
    lines.push(`\\begin{center}{\\large\\bfseries MÃ ĐỀ: ${examCode}}\\end{center}`);
  }
  lines.push("");

  for (const p of parts) {
    lines.push(`\\noindent\\textbf{${p.title}}`, "");
    for (const q of p.questions) {
      if (hasExTest && preamble.includes("ex_test")) {
        lines.push("\\begin{ex}");
        lines.push(q.rawStemTex);
        if (p.kind === "mcq" && q.rawOptionsTex.length === 4) {
          const opts = q.rawOptionsTex.map((opt, idx) => {
            const mark = !stripMarks && q.answer === MCQ_LETTERS[idx] ? "\\True " : "";
            return `{${mark}${opt}}`;
          });
          lines.push(`\\choice\n  ${opts.join("\n  ")}`);
        } else if (p.kind === "truefalse" && q.rawStatementsTex.length === 4) {
          const truth = normalizeTruth4(q.answer);
          const subs = q.rawStatementsTex.map((st, idx) => {
            const mark = !stripMarks && truth[idx] === "Đ" ? "\\True " : "";
            return `{${mark}${st}}`;
          });
          lines.push(`\\choiceTF\n  ${subs.join("\n  ")}`);
        } else if (p.kind === "short" && !stripMarks && q.answer) {
          lines.push(`\\shortans{${q.answer}}`);
        }
        lines.push("\\end{ex}", "");
      } else {
        lines.push(`\\noindent\\textbf{Câu ${q.index}.} ${q.rawStemTex}`);
        if (p.kind === "mcq" && q.rawOptionsTex.length > 0) {
          lines.push("");
          q.rawOptionsTex.forEach((opt, idx) => {
            const lbl = MCQ_LETTERS[idx] ?? "?";
            const formattedLbl = !stripMarks && q.answer === lbl ? `\\underline{\\textbf{${lbl}.}}` : `\\textbf{${lbl}.}`;
            lines.push(`\\noindent ${formattedLbl} ${opt}\\par`);
          });
        } else if (p.kind === "truefalse" && q.rawStatementsTex.length > 0) {
          const truth = normalizeTruth4(q.answer);
          lines.push("\\begin{itemize}");
          q.rawStatementsTex.forEach((st, idx) => {
            const lbl = `${SUB_LETTERS[idx] ?? "a"})`;
            const formattedLbl = !stripMarks && truth[idx] === "Đ" ? `\\underline{\\textbf{${lbl}}}` : `\\textbf{${lbl}}`;
            lines.push(`  \\item[${formattedLbl}] ${st}`);
          });
          lines.push("\\end{itemize}");
        } else if (p.kind === "short" && !stripMarks && q.answer) {
          lines.push(`\\par\\noindent\\textit{Đáp số:} ${q.answer}`);
        }
        lines.push("");
      }
    }
  }

  lines.push("\\begin{center}\\textbf{------ HẾT ------}\\end{center}");
  lines.push(postamble || "\\end{document}");
  return lines.join("\n");
}

export function remapSolutionChoice(solutionTex: string, kind: TexQuestionKind, perm: number[]): string {
  if (!solutionTex.trim() || perm.length === 0) return solutionTex;
  if (kind === "mcq") {
    const mapLetter = (orig: string): string => {
      const origIdx = MCQ_LETTERS.indexOf(orig.toUpperCase() as (typeof MCQ_LETTERS)[number]);
      if (origIdx < 0) return orig;
      const newIdx = perm.indexOf(origIdx);
      return newIdx >= 0 ? (MCQ_LETTERS[newIdx] ?? orig) : orig;
    };
    return solutionTex
      .replace(
        /((?:Chọn|chọn)\s+(?:đáp\s+án\s+)?(?:\\textbf\{\s*)?)([A-D])(\s*\}?)(?![0-9A-Za-zÀ-ỹ])/g,
        (_m, p1: string, ltr: string, p3: string) => `${p1}${mapLetter(ltr)}${p3}`,
      )
      .replace(
        /((?:Đáp\s+án|đáp\s+án)\s*[:：]?\s*(?:\\textbf\{\s*)?)([A-D])(\s*\}?)(?![0-9A-Za-zÀ-ỹ])/g,
        (_m, p1: string, ltr: string, p3: string) => `${p1}${mapLetter(ltr)}${p3}`,
      );
  }
  if (kind === "truefalse") {
    const mapSub = (orig: string): string => {
      const origIdx = SUB_LETTERS.indexOf(orig.toLowerCase() as (typeof SUB_LETTERS)[number]);
      if (origIdx < 0) return orig;
      const newIdx = perm.indexOf(origIdx);
      return newIdx >= 0 ? (SUB_LETTERS[newIdx] ?? orig) : orig;
    };
    return solutionTex
      .replace(
        /(^|[\s(,;])([a-d])(\))/gm,
        (_m, p1: string, ch: string, p3: string) => `${p1}${mapSub(ch)}${p3}`,
      )
      .replace(
        /((?:ý|mệnh\s+đề)\s+)([a-d])(?![0-9A-Za-zÀ-ỹ])/gi,
        (_m, p1: string, ch: string) => `${p1}${mapSub(ch)}`,
      );
  }
  return solutionTex;
}

function buildAnswerKeyTexFile(examCode: string, parts: TexShufflePartReport[]): string {
  const lines: string[] = [
    "\\documentclass[12pt,a4paper]{article}",
    "\\usepackage[utf8]{vietnam}",
    "\\usepackage{amsmath,amssymb,amsfonts,tikz}",
    "\\usepackage[left=1.8cm,right=1.8cm,top=1.8cm,bottom=1.8cm]{geometry}",
    "\\usepackage{array}",
    "\\begin{document}",
    `\\begin{center}{\\Large\\bfseries ĐÁP ÁN VÀ HƯỚNG DẪN GIẢI CHI TIẾT — MÃ ĐỀ ${examCode}}\\end{center}`,
    "",
  ];

  for (const p of parts) {
    if (p.kind === "essay") continue;
    lines.push(`\\subsection*{PHẦN ${p.part}}`);
    if (p.kind === "mcq") {
      lines.push("\\begin{tabular}{|c|c|c|}\\hline");
      lines.push("\\textbf{Câu mới} & \\textbf{Đáp án} & \\textbf{Câu gốc} \\\\ \\hline");
      for (const q of p.questions) {
        lines.push(`${q.index} & \\textbf{${q.answer || "-"}} & ${q.orig_index} \\\\ \\hline`);
      }
      lines.push("\\end{tabular}", "");
    } else if (p.kind === "truefalse") {
      lines.push("\\begin{tabular}{|c|c|c|c|c|c|}\\hline");
      lines.push("\\textbf{Câu} & \\textbf{a)} & \\textbf{b)} & \\textbf{c)} & \\textbf{d)} & \\textbf{Câu gốc} \\\\ \\hline");
      for (const q of p.questions) {
        const ch = normalizeTruth4(q.answer);
        lines.push(
          `${q.index} & ${ch[0] || "-"} & ${ch[1] || "-"} & ${ch[2] || "-"} & ${ch[3] || "-"} & ${q.orig_index} \\\\ \\hline`,
        );
      }
      lines.push("\\end{tabular}", "");
    } else {
      lines.push("\\begin{tabular}{|c|c|c|}\\hline");
      lines.push("\\textbf{Câu} & \\textbf{Đáp số} & \\textbf{Câu gốc} \\\\ \\hline");
      for (const q of p.questions) {
        lines.push(`${q.index} & \\textbf{${q.answer || "-"}} & ${q.orig_index} \\\\ \\hline`);
      }
      lines.push("\\end{tabular}", "");
    }
  }

  const hasSolutions = parts.some((p) => p.questions.some((q) => Boolean(q.solutionTex?.trim())));
  if (hasSolutions) {
    lines.push("", "\\section*{HƯỚNG DẪN GIẢI CHI TIẾT}");
    for (const p of parts) {
      const solved = p.questions.filter((q) => Boolean(q.solutionTex?.trim()));
      if (!solved.length) continue;
      lines.push(`\\subsection*{PHẦN ${p.part}}`);
      for (const q of solved) {
        lines.push(
          `\\noindent\\textbf{Câu ${q.index}.}${q.answer ? ` \\textbf{Đáp án: ${q.answer}.}` : ""} ${q.solutionTex?.trim() ?? ""}\\par\\smallskip`,
        );
      }
    }
  }

  lines.push("\\end{document}");
  return lines.join("\n");
}

function buildDocxFromShuffledTex(
  meta: WordDocumentMeta,
  parts: TexShufflePartReport[],
  includeAnswers: boolean,
  providedTikz: Map<string, ProvidedTikzImage>,
): Uint8Array {
  const kindToWordType: Record<TexQuestionKind, string> = {
    mcq: "multiple_choice",
    truefalse: "true_false",
    short: "short_answer",
    essay: "essay",
  };

  const wordSections: WordSection[] = parts.map((p) => ({
    title: p.title,
    rows: p.questions.map((q) => ({
      questionType: kindToWordType[p.kind],
      promptTex: q.stem,
      shownOptions: p.kind === "mcq" ? q.options : p.kind === "truefalse" ? q.statements : [],
      answerText: q.answer || "",
      explanationTex: q.solutionTex ?? "",
    })),
  }));

  const builder = new ExamWordBuilder(providedTikz, "mathtype");
  const built = builder.buildDocument(meta, wordSections, includeAnswers);

  let docXml = built.documentXml;
  for (const tk of built.tikzImages) {
    docXml = docXml.split(tk.paragraphXml).join(tikzPlaceholderParagraph());
  }
  const imageTargets = new Map<string, string>();
  const encoder = new TextEncoder();
  const entries: { name: string; data: Uint8Array }[] = [
    { name: "[Content_Types].xml", data: encoder.encode(built.contentTypesXml) },
    { name: "_rels/.rels", data: encoder.encode(built.rootRelsXml) },
    { name: "word/document.xml", data: encoder.encode(docXml) },
    { name: "word/_rels/document.xml.rels", data: encoder.encode(built.relsXmlFor(imageTargets)) },
    { name: "word/styles.xml", data: encoder.encode(built.stylesXml) },
    ...built.embeddings.map((emb) => ({
      name: emb.name,
      data: new Uint8Array(Buffer.from(emb.dataBase64, "base64")),
    })),
    ...built.mediaParts.map((med) => ({
      name: med.name,
      data: new Uint8Array(Buffer.from(med.dataBase64, "base64")),
    })),
  ];
  return buildZipBuffer(entries);
}

function buildMappingCsv(parts: TexShufflePartReport[]): string {
  const lines = ["phan,cau_moi,cau_goc,dap_an,dap_an_goc,thu_tu_phuong_an"];
  for (const p of parts) {
    for (const q of p.questions) {
      const perm = q.perm.length > 0 ? q.perm.map((x) => x + 1).join("-") : "";
      lines.push(`${p.part},${q.index},${q.orig_index},${q.answer},${q.answer_original},${perm}`);
    }
  }
  return `\uFEFF${lines.join("\n")}\n`;
}

function cleanupExpiredTexJobs(): void {
  try {
    if (!existsSync(TEX_JOBS_DIR)) return;
    const cutoff = Date.now() - TEX_JOB_TTL_MS;
    for (const name of readdirSync(TEX_JOBS_DIR)) {
      const dir = join(TEX_JOBS_DIR, name);
      try {
        const st = statSync(dir);
        if (st.isDirectory() && st.mtimeMs < cutoff) {
          rmSync(dir, { recursive: true, force: true });
        }
      } catch {
        // bỏ qua lỗi lẻ
      }
    }
  } catch {
    // bỏ qua lỗi dọn rác
  }
}

export function resolveTexJobFile(jobId: string, fileName: string): { path: string; data: Uint8Array } | null {
  if (!/^[0-9a-f]{16}$/.test(jobId)) return null;
  const safe = fileName.replace(/[^A-Za-z0-9._-]/g, "");
  if (!safe || safe === "." || safe === "..") return null;
  const full = join(TEX_JOBS_DIR, jobId, safe);
  if (!existsSync(full)) return null;
  return { path: full, data: new Uint8Array(readFileSync(full)) };
}

function executeTexShuffleCore(
  opts: TexShuffleOptions,
  analyzed: TexAnalyzeResponse,
  providedTikz: Map<string, ProvidedTikzImage>,
): TexShuffleResponse {
  cleanupExpiredTexJobs();
  const numVersions = Math.min(Math.max(1, opts.numVersions), 50);
  const baseSeed =
    typeof opts.seed === "number" && Number.isFinite(opts.seed)
      ? Math.floor(opts.seed)
      : Math.floor(100000 + Math.random() * 899999);

  const jobId = randomBytes(8).toString("hex");
  const jobDir = join(TEX_JOBS_DIR, jobId);
  mkdirSync(jobDir, { recursive: true });

  const onlySet = Array.isArray(opts.shuffleParts) ? new Set(opts.shuffleParts) : null;
  const partNumByKey: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4 };
  const stripMarks = opts.stripMarks !== false;
  const encoder = new TextEncoder();

  const bundleEntries: { name: string; data: Uint8Array }[] = [];
  const results: TexShuffleVersionResult[] = [];

  for (let vIdx = 0; vIdx < numVersions; vIdx++) {
    const code = computeExamCode(opts.examCodePrefix ?? "101", vIdx);
    const vSeed = baseSeed + vIdx;
    const rng = makeRng(vSeed);

    const versionReportParts: TexShufflePartReport[] = [];
    const versionRawParts: {
      part: string;
      kind: TexQuestionKind;
      title: string;
      questions: {
        index: number;
        rawStemTex: string;
        rawOptionsTex: string[];
        rawStatementsTex: string[];
        answer: string;
      }[];
    }[] = [];

    for (const part of analyzed.parts) {
      const pNum = partNumByKey[part.part] ?? 1;
      // Quy tắc khóa cứng: Phần Tự luận (essay) luôn giữ nguyên thứ tự gốc, không bao giờ trộn
      const doPart = part.kind === "essay" ? false : onlySet === null || onlySet.has(pNum);
      const overrideKeys = opts.answerKey?.[part.part] ?? opts.answerKey?.[String(pNum)] ?? [];

      const working = part.questions.map((q, qi) => {
        const origAns = (overrideKeys[qi] ?? q.answer ?? "").trim();
        // Không trộn (gồm phần Tự luận khóa cứng): perm đồng nhất, không để rỗng.
        let perm: number[] = (part.kind === "truefalse" ? q.statements : q.options).map((_, i) => i);
        let newOpts = [...q.options];
        let newRawOpts = [...q.rawOptionsTex];
        let newStmts = [...q.statements];
        let newRawStmts = [...q.rawStatementsTex];
        let newAns = origAns;

        if (part.kind === "mcq" && q.options.length > 1 && opts.shuffleOptions !== false && doPart) {
          perm = permuteIndices(q.options.length, rng);
          newOpts = perm.map((k) => q.options[k] ?? "");
          newRawOpts = perm.map((k) => q.rawOptionsTex[k] ?? "");
          const origLetterIdx = MCQ_LETTERS.indexOf(origAns.toUpperCase() as (typeof MCQ_LETTERS)[number]);
          if (origLetterIdx >= 0) {
            const mappedIdx = perm.indexOf(origLetterIdx);
            if (mappedIdx >= 0) newAns = MCQ_LETTERS[mappedIdx] ?? origAns;
          }
        } else if (part.kind === "truefalse" && q.statements.length > 1 && opts.shuffleStatements !== false && doPart) {
          if (opts.pairStatements && q.statements.length === 4) {
            const p1 = permuteIndices(2, rng);
            const p2 = permuteIndices(2, rng).map((x) => x + 2);
            perm = [...p1, ...p2];
          } else {
            perm = permuteIndices(q.statements.length, rng);
          }
          newStmts = perm.map((k) => q.statements[k] ?? "");
          newRawStmts = perm.map((k) => q.rawStatementsTex[k] ?? "");
          const truth = normalizeTruth4(origAns);
          if (truth.every((c) => c === "Đ" || c === "S")) {
            newAns = perm.map((k) => truth[k] ?? "S").join("");
          }
        }

        const mappedSolution = q.solutionTex
          ? normalizeVietnameseTexForPreview(remapSolutionChoice(q.solutionTex, part.kind, perm))
          : "";

        return {
          orig_index: q.index,
          stem: q.stem,
          rawStemTex: q.rawStemTex,
          options: newOpts,
          rawOptionsTex: newRawOpts,
          statements: newStmts,
          rawStatementsTex: newRawStmts,
          solutionTex: mappedSolution,
          formula_count: q.formula_count,
          image_count: q.image_count,
          table_count: q.table_count,
          answer: newAns,
          answer_original: origAns,
          perm,
        };
      });

      const qOrder =
        opts.shuffleQuestions !== false && doPart && working.length > 1
          ? permuteIndices(working.length, rng)
          : working.map((_, idx) => idx);

      const ordered = qOrder.flatMap((idx, newPos) => {
        const item = working[idx];
        return item ? [{ ...item, index: newPos + 1 }] : [];
      });

      versionReportParts.push({
        part: part.part,
        kind: part.kind,
        title: part.title,
        count: ordered.length,
        questions: ordered.map((item) => ({
          index: item.index,
          orig_index: item.orig_index,
          stem: item.stem,
          formula_count: item.formula_count,
          image_count: item.image_count,
          table_count: item.table_count,
          answer: item.answer,
          answer_original: item.answer_original,
          perm: item.perm,
          options: item.options,
          statements: item.statements,
          solutionTex: item.solutionTex,
        })),
      });

      versionRawParts.push({
        part: part.part,
        kind: part.kind,
        title: part.title,
        questions: ordered.map((item) => ({
          index: item.index,
          rawStemTex: item.rawStemTex,
          rawOptionsTex: item.rawOptionsTex,
          rawStatementsTex: item.rawStatementsTex,
          answer: item.answer,
        })),
      });
    }

    const examTexName = `de-${code}.tex`;
    const keyTexName = `dapan-${code}.tex`;
    const examDocxName = `de-${code}.docx`;
    const keyDocxName = `dapan-${code}.docx`;
    const csvName = `doichieu-${code}.csv`;

    const baseDocMeta: WordDocumentMeta = {
      title: opts.customTitle?.trim() || "ĐỀ KIỂM TRA MÔN TOÁN",
      grade: opts.grade?.trim() || "12",
      durationMinutes: opts.durationMinutes ?? 90,
      versionCode: code,
      province: opts.province,
      school: opts.school,
      examPeriodLabel: opts.examPeriodLabel,
      schoolYear: opts.schoolYear,
    };

    const examTexBytes = encoder.encode(
      buildStudentTexFile(opts.texSource, analyzed.has_ex_test, code, opts.customTitle ?? "", versionRawParts, stripMarks),
    );
    const keyTexBytes = encoder.encode(buildAnswerKeyTexFile(code, versionReportParts));
    const examDocxBytes = buildDocxFromShuffledTex(
      { ...baseDocMeta, headerOnlyAnswerSheet: false },
      versionReportParts,
      !stripMarks,
      providedTikz,
    );
    const keyDocxBytes = buildDocxFromShuffledTex(
      { ...baseDocMeta, headerOnlyAnswerSheet: true },
      versionReportParts,
      true,
      providedTikz,
    );
    const csvBytes = encoder.encode(buildMappingCsv(versionReportParts));

    for (const [fName, fData] of [
      [examTexName, examTexBytes],
      [keyTexName, keyTexBytes],
      [examDocxName, examDocxBytes],
      [keyDocxName, keyDocxBytes],
      [csvName, csvBytes],
    ] as const) {
      writeFileSync(join(jobDir, fName), fData);
      bundleEntries.push({ name: fName, data: fData });
    }

    results.push({
      exam_code: code,
      seed: vSeed,
      total_questions: versionReportParts.reduce((s, p) => s + p.count, 0),
      files: {
        exam_tex: `/api/docx-shuffle/tex-jobs/${jobId}/files/${examTexName}`,
        exam_docx: `/api/docx-shuffle/tex-jobs/${jobId}/files/${examDocxName}`,
        answer_key_tex: `/api/docx-shuffle/tex-jobs/${jobId}/files/${keyTexName}`,
        answer_key_docx: `/api/docx-shuffle/tex-jobs/${jobId}/files/${keyDocxName}`,
        mapping_csv: `/api/docx-shuffle/tex-jobs/${jobId}/files/${csvName}`,
      },
      parts: versionReportParts,
    });
  }

  const zipName = `tron-de-tex-${jobId}.zip`;
  const reportBytes = encoder.encode(JSON.stringify({ job_id: jobId, seed: baseSeed, results }, null, 2));
  bundleEntries.push({ name: "report.json", data: reportBytes });
  const zipBytes = buildZipBuffer(bundleEntries);
  writeFileSync(join(jobDir, zipName), zipBytes);

  return {
    job_id: jobId,
    source_format: "tex",
    status: "done",
    seed: baseSeed,
    count: numVersions,
    zip: `/api/docx-shuffle/tex-jobs/${jobId}/files/${zipName}`,
    results,
  };
}

/** Trộn đề .tex đồng bộ (giữ tương thích cho unit test đồng bộ) */
export function shuffleTexExam(opts: TexShuffleOptions): TexShuffleResponse {
  const analyzed = analyzeTexExam(opts.texSource, opts.fileName);
  return executeTexShuffleCore(opts, analyzed, new Map());
}

/** Trộn đề .tex bất đồng bộ — biên dịch mọi khối TikZ trong đề & lời giải thành PNG 300 DPI nhúng vào Word */
export async function shuffleTexExamAsync(opts: TexShuffleOptions): Promise<TexShuffleResponse> {
  const analyzed = analyzeTexExam(opts.texSource, opts.fileName);
  const tikzCandidates: string[] = [];
  for (const part of analyzed.parts) {
    for (const q of part.questions) {
      tikzCandidates.push(q.stem, ...q.options, ...q.statements);
      if (q.solutionTex) tikzCandidates.push(normalizeVietnameseTexForPreview(q.solutionTex));
    }
  }
  const providedTikz = await compileTikzBlocksToPngMap(tikzCandidates);
  return executeTexShuffleCore(opts, analyzed, providedTikz);
}
