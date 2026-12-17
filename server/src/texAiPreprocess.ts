import { z } from "zod";
import { aiComplete } from "./actions";
import type { Ctx } from "./standalone/shim";
import {
  analyzeTexExam,
  extractSafePreambleDefs,
  extractTexExamCode,
  injectPreambleDefsIntoTikzBlocks,
  type TexAnalyzeResponse,
  type TexQuestionKind,
} from "./texShuffler";

export type TexAiPreprocessMode = "auto" | "solve_missing" | "full_normalize";

export interface TexAiPreprocessResult {
  analysis: TexAnalyzeResponse & {
    normalized_tex?: string;
    ai_solved_count: number;
    ai_solved_keys: Record<string, number[]>;
    ai_mode_used: "solve_missing" | "full_normalize";
    ai_remaining_quota: number | null;
  };
}

export type AiRunnerFn = <T>(opts: {
  prompt: string;
  schema: z.ZodType<T>;
  deadlineMs?: number;
  attemptTimeoutMs?: number;
}) => Promise<T>;

const SolveMissingSchema = z.object({
  items: z.array(z.object({ key: z.string(), answer: z.string(), hint: z.string().optional() })),
});

const FullNormalizeSchema = z.object({
  examCode: z.string().nullable().optional(),
  notes: z.array(z.string()).optional(),
  questions: z.array(
    z.object({
      kind: z.enum(["mcq", "truefalse", "short", "essay"]),
      stemTex: z.string(),
      optionsTex: z.array(z.string()).optional(),
      statementsTex: z.array(z.string()).optional(),
      answer: z.string().nullable().optional(),
      answerOrigin: z.enum(["from_source", "ai_solved", "none"]),
      aiHint: z.string().nullable().optional(),
    }),
  ),
});

const normMcq = (r?: string | null) =>
  (/^([A-D])\b/.exec((r ?? "").trim().toUpperCase()) ?? /\b([A-D])$/.exec((r ?? "").trim().toUpperCase()))?.[1] ?? null;

const normTf = (r?: string | null) => {
  const c: string[] = [];
  for (const ch of (r ?? "").toUpperCase()) {
    if ("ĐDT1".includes(ch)) c.push("Đ");
    else if ("SF0".includes(ch)) c.push("S");
  }
  return c.length === 4 ? c.join("") : null;
};

const normShort = (r?: string | null) => (r ?? "").trim().replace(/^\$+|\$+$/g, "").trim() || null;

function cleanOptPrefix(opt: string, isTf = false): string {
  const s = opt.trim().replace(/^\\True\b\s*/i, "").trim();
  return isTf
    ? s.replace(/^(?:\\textbf\{)?\s*\*?\s*[a-dA-D]\s*\*?\s*[.)]\s*\}?\s*/, "").trim()
    : s.replace(/^(?:\\textbf\{|\\underline\{)?\s*\*?\s*[A-D]\s*\*?\s*[.)]\s*\}?\s*/, "").trim();
}

function extractTikzNodeLabels(tikzBlock: string): string[] {
  const labels: string[] = [];
  const seen = new Set<string>();
  const push = (raw: string) => {
    const clean = raw.replace(/\s+/g, " ").trim();
    if (!clean || clean.length > 60 || seen.has(clean)) return;
    seen.add(clean);
    labels.push(clean);
  };
  // \node[...]{label} hoặc node[...]{label}
  for (const m of tikzBlock.matchAll(/(?:\\node|\bnode)\b(?:\s*\[[^\]]*\])?(?:\s*\([^)]*\))?(?:\s*at\s*\([^)]*\))?\s*\{([^{}]{1,80})\}/g)) {
    if (m[1]) push(m[1]);
  }
  // label=pos:{text} hoặc label=pos:text
  for (const m of tikzBlock.matchAll(/label\s*=\s*(?:[^:,}\]]*:)?\s*(?:\{([^{}]{1,60})\}|([^,}\]]{1,40}))/g)) {
    const v = m[1] ?? m[2];
    if (v) push(v);
  }
  // xlabel/ylabel/title trong pgfplots
  for (const m of tikzBlock.matchAll(/(?:xlabel|ylabel|title)\s*=\s*(?:\{([^{}]{1,60})\}|([^,}\]]{1,40}))/g)) {
    const v = m[1] ?? m[2];
    if (v) push(v);
  }
  return labels.slice(0, 16);
}

function freezeGraphics(bodyTex: string) {
  const vault: string[] = [];
  const hints: string[] = [];
  const positions: number[] = [];
  const re = /\\begin\{(tikzpicture|tkzpicture)\}[\s\S]*?\\end\{\1\}|\\includegraphics(?:\[[^\]]*\])?\{[^}]+\}/g;
  const frozenTex = bodyTex.replace(re, (m, _env, offset: number) => {
    const i = vault.length;
    vault.push(m);
    positions.push(offset);
    const nodeLabels = extractTikzNodeLabels(m);
    const labelSummary = nodeLabels.length ? ` [Nhãn trong hình: ${nodeLabels.join(", ")}]` : "";
    hints.push(`%%HTGRAPH_${i}%%:${labelSummary} ${m.replace(/\s+/g, " ").slice(0, 260)}`);
    return `%%HTGRAPH_${i}%%`;
  });
  return { frozenTex, vault, hints, positions };
}

const restoreGraphics = (tex: string, vault: string[]) =>
  tex.replace(/%%\s*HTGRAPH_(\d+)\s*%%/g, (full, n) => vault[Number(n)] ?? full);

const VIETNAMESE_PROSE_WORD_RE =
  /(?:^|\s)(?:và|hoặc|với\s+mọi|với|của|trên|trong|tại|khi|nên|thì|là|cắt|chéo\s+nhau|song\s+song|vuông\s+góc|khoảng|đoạn|hàm\s+số|đồ\s+thị|phương\s+trình|bất\s+phương\s+trình|giá\s+trị|điểm|đường\s+thẳng|mặt\s+phẳng|thuộc|bằng|lớn\s+hơn|nhỏ\s+hơn|nhất|cho|có|không|để|sao\s+cho|biết|tìm|tính)(?=\s|$|[.,;:?!])/iu;

const NAKED_MATH_CMD_PATTERN =
  /\\(?:displaystyle|lim|d?frac|tfrac|sqrt|parallel|equiv|perp|in|notin|subset|subseteq|supset|cup|cap|leq|geq|neq|approx|infty|sum|prod|int|vec|overline|widehat|widetilde|mathbb|mathcal|mathrm|mathbf|operatorname|to|rightarrow|leftarrow|Rightarrow|Leftrightarrow|cdot|times|pm|mp|alpha|beta|gamma|delta|Delta|theta|lambda|mu|pi|rho|sigma|Sigma|phi|varphi|omega|Omega|sin|cos|tan|cot|log|ln|left|right|big|Big|bigg|Bigg|angle|triangle|forall|exists|varnothing|emptyset)\b/;

function balanceSingleDollarLine(line: string): string {
  // Đếm các dấu $ đơn (không bị escape \$ và không phải $$)
  const positions: number[] = [];
  for (let i = 0; i < line.length; i += 1) {
    if (line[i] !== "$") continue;
    let slashes = 0;
    for (let k = i - 1; k >= 0 && line[k] === "\\"; k -= 1) slashes += 1;
    if (slashes % 2 === 1) continue;
    if (line[i + 1] === "$") {
      i += 1;
      continue;
    }
    positions.push(i);
  }
  if (positions.length % 2 === 0) return line;

  // Khi số dấu $ lẻ: tìm đoạn mở chưa đóng (kết thúc ở câu chữ tiếng Việt hoặc dấu câu cuối)
  for (let idx = 0; idx < positions.length; idx += 2) {
    const openPos = positions[idx]!;
    const nextPos = positions[idx + 1];
    const segEnd = nextPos ?? line.length;
    const inner = line.slice(openPos + 1, segEnd);

    // Trường hợp 1: chưa đóng và đụng từ tiếng Việt (ngoài \text{...})
    const strippedTextCmd = inner.replace(/\\(?:text|mbox|textrm)\s*\{[^{}]*\}/g, (m) => " ".repeat(m.length));
    const vnMatch = VIETNAMESE_PROSE_WORD_RE.exec(strippedTextCmd);
    if (vnMatch && vnMatch.index !== undefined) {
      let cut = openPos + 1 + vnMatch.index;
      // Lùi qua khoảng trắng và dấu câu kết thúc ngay trước từ tiếng Việt
      while (cut > openPos + 1 && /[\s.,;:?!]/.test(line[cut - 1] ?? "")) cut -= 1;
      if (cut > openPos + 1) {
        return line.slice(0, cut) + "$" + line.slice(cut);
      }
    }

    // Trường hợp 2: dấu $ mở cuối cùng của dòng không có dấu $ đóng (vd: "khoảng $(-2; 2).")
    if (nextPos === undefined) {
      let cut = line.length;
      while (cut > openPos + 1 && /\s/.test(line[cut - 1] ?? "")) cut -= 1;
      // Giữ dấu câu tiếng Việt cuối câu ra ngoài dấu $ (nhưng giữ ngoặc tròn đóng nếu bên trong có mở ngoặc)
      while (cut > openPos + 1 && /[.,;:?!]/.test(line[cut - 1] ?? "")) cut -= 1;
      if (cut > openPos + 1) {
        return line.slice(0, cut) + "$" + line.slice(cut);
      }
    }
  }
  return line;
}

function wrapNakedMathInProse(prose: string): string {
  if (!prose.trim()) return prose;
  // Bảo vệ thẻ %%HTGRAPH_k%% và các lệnh định dạng văn bản (\textbf{...}...)
  const placeholders: string[] = [];
  let work = prose.replace(
    /%%\s*HTGRAPH_\d+\s*%%|\\(?:textbf|textit|emph|underline|texttt|url|href)\s*\{[^{}]*\}/g,
    (m) => {
      const idx = placeholders.length;
      placeholders.push(m);
      return `\uE000PH${idx}\uE001`;
    },
  );

  // 1) Quét tuyến tính bọc từng cụm biểu thức trần chứa lệnh toán LaTeX (tránh nuốt chữ tiếng Việt như "và", "với mọi", "cắt"...)
  if (NAKED_MATH_CMD_PATTERN.test(work)) {
    const cmdRe = new RegExp(NAKED_MATH_CMD_PATTERN.source, "g");
    const isMathContinuation = (rest: string): boolean => {
      if (!rest) return false;
      // Không tiếp nối nếu gặp từ tiếng Việt có dấu hoặc từ tiếng Việt nhiều chữ (không phải lệnh \)
      if (/^[A-Za-z]*[À-ỹ]/u.test(rest)) return false;
      if (/^(?:va|hoac|voi|cua|tren|trong|tai|khi|nen|thi|la|cat|cheo|nhau|khoang|doan|ham|do|phuong|trinh|gia|tri|diem|duong|thang|mat|phang|thuoc|bang|lon|nho|hon|nhat|cho|co|khong|de|sao|biet|tim|tinh)(?=$|[\s.,;:?!])/i.test(rest)) {
        return false;
      }
      // Tiếp nối nếu gặp lệnh LaTeX, toán tử/dấu ngoặc, số, hoặc 1 chữ cái biến đơn (vd "c" trong "d \parallel c")
      return /^(?:\\[A-Za-z]+|[=+\-*/<>|()[\]]|[0-9]+(?:[.,][0-9]+)?|[A-Za-z](?:[_^](?:\{[^{}]+\}|[A-Za-z0-9]))*(?=$|[\s.,;:?!)=+\-*/<>]))/.test(rest);
    };

    let out = "";
    let cursor = 0;
    cmdRe.lastIndex = 0;
    let m = cmdRe.exec(work);
    while (m) {
      let start = m.index;
      // Gộp ký hiệu biến đứng ngay trước lệnh quan hệ (vd "d " trong "d \parallel c", "x " trong "x \in \mathbb{R}")
      if (/^\\(?:parallel|equiv|perp|in|notin|subset|subseteq|supset|cup|cap|leq|geq|neq|approx|to|rightarrow|leftarrow|Rightarrow|Leftrightarrow|cdot|times|pm|mp)\b/.test(m[0])) {
        const before = work.slice(cursor, start);
        const lead = /(?:^|[\s(])([A-Za-z](?:_(?:\{[^{}]+\}|[A-Za-z0-9])|\^(?:\{[^{}]+\}|[A-Za-z0-9]))*\s*)$/.exec(before);
        if (lead?.[1]) start -= lead[1].length;
      }
      if (start > cursor) out += work.slice(cursor, start);

      let end = cmdRe.lastIndex;
      let depth = 0;
      let parenDepth = 0;
      while (end < work.length) {
        const ch = work[end]!;
        if (ch === "\uE000") break;
        if (ch === "{") { depth += 1; end += 1; continue; }
        if (ch === "}") { depth = Math.max(0, depth - 1); end += 1; continue; }
        if (depth > 0) { end += 1; continue; }
        if (ch === "_" || ch === "^") {
          end += 1;
          if (work[end] === "{") continue;
          if (end < work.length) end += 1;
          continue;
        }
        if (ch === "\\") {
          const nextCmd = /^\\[A-Za-z]+|^\\[,;:! ]/.exec(work.slice(end));
          if (nextCmd) { end += nextCmd[0].length; continue; }
        }
        if (ch === "(") { parenDepth += 1; end += 1; continue; }
        if (ch === ")" && parenDepth > 0) { parenDepth -= 1; end += 1; continue; }
        if (ch === " ") {
          if (isMathContinuation(work.slice(end + 1))) { end += 1; continue; }
          break;
        }
        if (/[=+\-*/<>|[\]]/.test(ch)) { end += 1; continue; }
        if (/[0-9]/.test(ch)) { end += 1; continue; }
        if (/[A-Za-z]/.test(ch)) {
          // Chỉ nhận biến đơn (1 chữ cái), dừng nếu là từ nhiều chữ tiếng Việt không dấu
          const wordMatch = /^[A-Za-zÀ-ỹ]+/u.exec(work.slice(end));
          if (wordMatch && wordMatch[0].length === 1) { end += 1; continue; }
          break;
        }
        if ((ch === "." || ch === ",") && /[0-9]/.test(work[end - 1] ?? "") && /[0-9]/.test(work[end + 1] ?? "")) {
          end += 1;
          continue;
        }
        break;
      }
      while (end > start && /[\s.,;:?!]/.test(work[end - 1] ?? "")) end -= 1;
      const expr = work.slice(start, end).trim();
      out += expr ? `$${expr}$` : work.slice(start, end);
      cursor = end;
      cmdRe.lastIndex = end;
      m = cmdRe.exec(work);
    }
    if (cursor < work.length) out += work.slice(cursor);
    work = out;
  }

  // 2) Bọc các ký hiệu biến có chỉ số dưới/trên còn trần (vd: c_i, a_{i+1}, x_0, x^2) ngoài dấu $
  const parts = work.split(/(\$[^$]+\$)/g);
  work = parts
    .map((seg, i) => {
      if (i % 2 === 1) return seg;
      return seg.replace(
        /(?<![A-Za-zÀ-ỹ0-9_\\$])([A-Za-z](?:_(?:\{[^{}]+\}|[A-Za-z0-9])|\^(?:\{[^{}]+\}|[0-9n]))+)(?![A-Za-zÀ-ỹ0-9_$])/gu,
        "$$$1$$",
      );
    })
    .join("");

  return work.replace(/\uE000PH(\d+)\uE001/g, (_m, n) => placeholders[Number(n)] ?? "");
}

/**
 * Hậu xử lý chuỗi TeX sau AI để:
 * 1) Khép các dấu `$` bị thiếu ở đầu/cuối biểu thức (vd: "khoảng $(-2; 2)." -> "khoảng $(-2; 2)$.").
 * 2) Tự bọc `$...$` cho các biểu thức toán trần chứa \displaystyle, \lim, \dfrac, \frac, \sqrt,
 *    \parallel, \equiv, \perp, \in, hoặc chỉ số dưới/trên (c_i, a_{i+1}, x_0) mà AI quên bọc `$`.
 */
export function sanitizeTexMathDelimiters(text: string): string {
  if (!text || !text.trim()) return text;

  // Bảo vệ các khối không được động tới (TikZ, tabular, display math $$...$$, \[...\])
  const frozen: string[] = [];
  let work = text.replace(
    /\\begin\{(tikzpicture|tkzpicture|tabular|array|aligned|align\*?|cases)\}[\s\S]*?\\end\{\1\}|\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]/g,
    (m) => {
      const idx = frozen.length;
      frozen.push(m);
      return `\uE002BLK${idx}\uE003`;
    },
  );

  // Bước 1: Cân bằng dấu $ đơn trên từng dòng
  work = work
    .split("\n")
    .map((line) => balanceSingleDollarLine(line))
    .join("\n");

  // Bước 2: Tách phần trong $...$ (giữ nguyên) và phần văn bản ngoài $...$ (bọc công thức trần)
  let out = "";
  let i = 0;
  let proseStart = 0;
  while (i < work.length) {
    if (work[i] === "$") {
      let slashes = 0;
      for (let k = i - 1; k >= 0 && work[k] === "\\"; k -= 1) slashes += 1;
      if (slashes % 2 === 0) {
        // Tìm dấu $ đóng tương ứng
        let close = -1;
        for (let j = i + 1; j < work.length; j += 1) {
          if (work[j] === "$") {
            let s2 = 0;
            for (let k = j - 1; k >= 0 && work[k] === "\\"; k -= 1) s2 += 1;
            if (s2 % 2 === 0) {
              close = j;
              break;
            }
          }
        }
        if (close > i) {
          if (i > proseStart) out += wrapNakedMathInProse(work.slice(proseStart, i));
          out += work.slice(i, close + 1);
          i = close + 1;
          proseStart = i;
          continue;
        }
      }
    }
    i += 1;
  }
  if (proseStart < work.length) {
    out += wrapNakedMathInProse(work.slice(proseStart));
  }

  return out.replace(/\uE002BLK(\d+)\uE003/g, (_m, n) => frozen[Number(n)] ?? "");
}

function cleanUserFacingNote(note: string): string {
  return note
    .replace(/%%\s*HTGRAPH_\d+\s*%%/g, "hình vẽ")
    .replace(/\bstemTex\b|\boptionsTex\b|\bstatementsTex\b/g, "nội dung câu hỏi")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function splitPreamble(src: string) {
  const b = /\\begin\{document\}/i.exec(src);
  if (!b || b.index === undefined) return { preamble: null, body: src };
  let body = src.slice(b.index + b[0].length);
  const e = /\\end\{document\}/i.exec(body);
  if (e && e.index !== undefined) body = body.slice(0, e.index);
  return { preamble: src.slice(0, b.index).trim(), body: body.trim() };
}

async function runSolveMissingOnly(
  base: TexAnalyzeResponse,
  runAi: AiRunnerFn,
  remainingQuota: number | null,
): Promise<TexAiPreprocessResult> {
  const missing: { key: string; block: string }[] = [];
  for (const p of base.parts) {
    if (p.kind === "essay") continue;
    for (const q of p.questions) {
      const ok = p.kind === "mcq" ? normMcq(q.answer) : p.kind === "truefalse" ? normTf(q.answer) : normShort(q.answer);
      if (ok) {
        q.answer_source = q.answer_source ?? "detected";
        continue;
      }
      const key = `${p.part}:${q.index}`;
      const stem = (q.rawStemTex || q.stem).slice(0, 2800);
      const opts =
        p.kind === "mcq"
          ? (q.rawOptionsTex?.length ? q.rawOptionsTex : q.options).map((o, i) => `  ${"ABCD"[i]}. ${o}`).join("\n")
          : p.kind === "truefalse"
            ? (q.rawStatementsTex?.length ? q.rawStatementsTex : q.statements).map((s, i) => `  ${"abcd"[i]}) ${s}`).join("\n")
            : "";
      missing.push({
        key,
        block: `[KEY=${key} | LOAI=${p.kind}]\nĐề dẫn:\n${stem}${opts ? `\nPhương án:\n${opts}` : ""}`,
      });
    }
  }
  if (!missing.length) {
    return {
      analysis: {
        ...base,
        ai_solved_count: 0,
        ai_solved_keys: {},
        ai_mode_used: "solve_missing",
        ai_remaining_quota: remainingQuota,
      },
    };
  }
  const solved = new Map<string, { answer: string; hint: string }>();
  for (let i = 0; i < missing.length; i += 12) {
    const chunk = missing.slice(i, i + 12);
    const res = await runAi({
      schema: SolveMissingSchema,
      deadlineMs: 75_000,
      attemptTimeoutMs: 32_000,
      prompt: [
        "Bạn là chuyên gia giải đề Toán THPT Việt Nam. Giải các câu LaTeX đang thiếu đáp án dưới đây và trả về JSON.",
        '- LOAI=mcq: `answer` là 1 chữ in hoa "A", "B", "C" hoặc "D".',
        '- LOAI=truefalse: `answer` là đúng 4 ký tự "Đ" hoặc "S" ứng với a,b,c,d (ví dụ "ĐSĐS").',
        '- LOAI=short: `answer` là đáp số ngắn chuẩn phiếu tô (ví dụ "-0,25", "12"), không bọc dấu $.',
        "- `hint`: tóm tắt phép tính cốt lõi 1 dòng ngắn (<=140 ký tự) để giáo viên kiểm tra.",
        "",
        chunk.map((c) => c.block).join("\n\n===\n\n"),
      ].join("\n"),
    });
    for (const it of res.items ?? []) solved.set(it.key.trim(), { answer: it.answer.trim(), hint: (it.hint ?? "").trim() });
  }
  let aiSolvedCount = 0;
  const aiSolvedKeys: Record<string, number[]> = {};
  const warn: string[] = [];
  for (const p of base.parts) {
    let det = 0;
    const rem: number[] = [];
    for (const q of p.questions) {
      const hit = solved.get(`${p.part}:${q.index}`);
      if (hit) {
        const v = p.kind === "mcq" ? normMcq(hit.answer) : p.kind === "truefalse" ? normTf(hit.answer) : normShort(hit.answer);
        if (v) {
          q.answer = v;
          q.answer_source = "ai_suggested";
          q.ai_hint = hit.hint || "AI tự giải gợi ý — vui lòng kiểm tra lại.";
          aiSolvedCount += 1;
          (aiSolvedKeys[p.part] ??= []).push(q.index);
        }
      }
      if (q.answer) det += 1;
      else if (p.kind !== "essay") rem.push(q.index);
    }
    p.detected_answers = det;
    base.answer_summary[p.part] = { detected: det, total: p.count };
    if (rem.length) warn.push(`Phần ${p.part}: còn ${rem.length} câu chưa có đáp án (${rem.map((n) => `Câu ${n}`).join(", ")}).`);
  }
  if (aiSolvedCount > 0) {
    warn.unshift(
      `🤖 AI đã giải gợi ý ${aiSolvedCount} câu khuyết đáp án (viền cam). Giáo viên vui lòng kiểm tra và tích xác nhận trước khi trộn.`,
    );
  }
  return {
    analysis: {
      ...base,
      warnings: [...warn, ...(base.warnings ?? []).filter((w) => !w.includes("chưa nhận diện được đáp án"))],
      ai_solved_count: aiSolvedCount,
      ai_solved_keys: aiSolvedKeys,
      ai_mode_used: "solve_missing",
      ai_remaining_quota: remainingQuota,
    },
  };
}

export async function aiPreprocessTexExam(opts: {
  ctx: Ctx;
  texSource: string;
  fileName?: string;
  mode?: TexAiPreprocessMode;
  remainingQuota?: number | null;
  aiRunner?: AiRunnerFn;
}): Promise<TexAiPreprocessResult> {
  const fileName = opts.fileName?.trim() || "de-goc.tex";
  const mode = opts.mode ?? "auto";
  const remainingQuota = opts.remainingQuota ?? null;
  const runAi: AiRunnerFn =
    opts.aiRunner ??
    ((o) =>
      aiComplete(opts.ctx, {
        prompt: o.prompt,
        schema: o.schema,
        deadlineMs: o.deadlineMs ?? 90_000,
        attemptTimeoutMs: o.attemptTimeoutMs ?? 35_000,
      }));

  if (mode !== "full_normalize") {
    try {
      const parsed = analyzeTexExam(opts.texSource, fileName);
      const hasStructuralIssue = (parsed.warnings ?? []).some(
        (w) =>
          w.includes("không đủ 4 phương án") ||
          w.includes("không đủ 4 mệnh đề") ||
          w.includes("chưa đủ 4 phương án") ||
          w.includes("ngữ liệu dùng chung") ||
          w.includes("gộp nhiều câu"),
      );
      const mustFullNormalize =
        hasStructuralIssue ||
        parsed.total_questions === 0 ||
        (parsed.total_questions <= 1 && opts.texSource.length > 350);
      if (parsed.total_questions > 0 && !mustFullNormalize) {
        return await runSolveMissingOnly(parsed, runAi, remainingQuota);
      }
    } catch {
      // nâng lên full_normalize khi đề lệch mẫu và code không tách được cấu trúc
    }
  }

  const { preamble, body: rawBody } = splitPreamble(opts.texSource);
  const safePreambleDefs = extractSafePreambleDefs(preamble ?? "");
  const body = safePreambleDefs ? injectPreambleDefsIntoTikzBlocks(rawBody, safePreambleDefs) : rawBody;
  const { frozenTex, vault, hints, positions: graphPositions } = freezeGraphics(body);
  if (frozenTex.length > 180_000) {
    throw new Error("Nội dung văn bản LaTeX vượt quá giới hạn 180KB cho 1 lượt chuẩn hóa AI.");
  }

  const norm = await runAi({
    schema: FullNormalizeSchema,
    deadlineMs: 110_000,
    attemptTimeoutMs: 45_000,
    prompt: [
      "Bạn là chuyên gia chuẩn hóa đề Toán THPT Việt Nam lệch mẫu sang cấu trúc LaTeX chuẩn để trộn đề.",
      "Đọc mã nguồn đề lệch mẫu bên dưới (có thể chứa lời dẫn ngoài câu hỏi, ngữ liệu chung, đánh số lạ, đáp án đánh dấu bất quy tắc hoặc khuyết đáp án) và xuất JSON theo schema:",
      "1. Lọc bỏ tiêu đề hành chính/nội quy ngoài câu hỏi. Mã đề gốc (nếu có) ghi vào `examCode`.",
      "2. Nếu có đoạn văn/giả thiết dùng chung cho cụm câu, hãy chép giả thiết chung đó ghép vào đầu đề dẫn của từng câu phụ thuộc để khi trộn đảo vị trí câu nào cũng đủ dữ kiện, và báo 1 dòng ngắn gọn bằng tiếng Việt vào `notes`.",
      "3. QUY TẮC CÔNG THỨC TOÁN NGHIÊM NGẶT: Mọi biểu thức, ký hiệu, biến toán, phân số, giới hạn, chỉ số dưới/trên (\\displaystyle, \\lim, \\dfrac, \\frac, \\sqrt, \\parallel, \\equiv, \\perp, \\in, c_i, a_{i+1}, x_0, (-2; 2)...) BẮT BUỘC phải bọc đủ cặp $...$ chẵn và cân bằng (ví dụ `khoảng $(-2; 2)$.`, `đường thẳng $d \\parallel c$`). Mọi từ tiếng Việt (\"và\", \"với mọi\", \"cắt\", \"chéo nhau\", \"khoảng\"...) PHẢI đặt NGOÀI dấu $...$ (hoặc bọc đúng \\text{ ... }), không để chữ dính liền vào công thức.",
      "4. GIỮ NGUYÊN CHÍNH XÁC từng thẻ `%%HTGRAPH_0%%`, `%%HTGRAPH_1%%` ở đúng câu/phương án chứa nó (dựa vào nhãn trong hình để không gắn nhầm hình giữa các câu). TUYỆT ĐỐI KHÔNG đưa `%%HTGRAPH_k%%` hay tên trường kỹ thuật (`stemTex`) vào mảng `notes`.",
      '5. `kind`: "mcq" (tách 4 phương án vào `optionsTex` KHÔNG kèm nhãn A./B./C./D.), "truefalse" (4 mệnh đề vào `statementsTex` KHÔNG kèm nhãn a)/b)/c)/d)), "short" (trả lời ngắn), "essay" (tự luận).',
      '6. Đáp án: nếu nguồn gốc ĐÃ CÓ dấu đáp án thì đặt `answerOrigin="from_source"`. Nếu câu KHÔNG CÓ đáp án (và khác essay) thì TỰ GIẢI cẩn thận, điền `answer` ("A".."D", "ĐSĐS", hoặc số "-0,25"), đặt `answerOrigin="ai_solved"` và ghi tóm tắt phép tính 1 dòng vào `aiHint`.',
      hints.length
        ? `\nTHÔNG TIN HÌNH ĐÓNG BĂNG (tham khảo nhãn & nội dung khi ghép hình và giải toán, giữ nguyên thẻ %%HTGRAPH_k%% trong câu hỏi):\n${hints.join("\n")}`
        : "",
      "\nMÃ NGUỒN ĐỀ GỐC CẦN CHUẨN HÓA:\n" + frozenTex,
    ]
      .filter(Boolean)
      .join("\n"),
  });

  if (!norm.questions?.length) throw new Error("AI không tìm thấy câu hỏi Toán nào trong nội dung đã nhập.");

  // Kiểm tra đối chiếu: nếu AI bỏ sót bất kỳ thẻ %%HTGRAPH_k%% nào trong vault,
  // tự động khôi phục về đúng câu gốc theo thứ tự xuất hiện để không bao giờ mất hình.
  if (vault.length > 0) {
    const usedIndices = new Set<number>();
    const scanTokens = (txt?: string) => {
      if (!txt) return;
      for (const m of txt.matchAll(/%%\s*HTGRAPH_(\d+)\s*%%/g)) {
        usedIndices.add(Number(m[1]));
      }
    };
    for (const q of norm.questions) {
      scanTokens(q.stemTex);
      for (const o of q.optionsTex ?? []) scanTokens(o);
      for (const s of q.statementsTex ?? []) scanTokens(s);
    }
    const bodyLen = Math.max(1, body.length);
    for (let k = 0; k < vault.length; k += 1) {
      if (usedIndices.has(k)) continue;
      const ratio = Math.max(0, Math.min(0.9999, (graphPositions[k] ?? 0) / bodyLen));
      const targetIdx = Math.min(norm.questions.length - 1, Math.floor(ratio * norm.questions.length));
      const targetQ = norm.questions[targetIdx];
      if (targetQ) {
        targetQ.stemTex = `${targetQ.stemTex.trim()}\n%%HTGRAPH_${k}%%`;
      }
    }
  }

  const pre =
    preamble ||
    "\\documentclass[12pt,a4paper]{article}\n\\usepackage[utf8]{vietnam}\n\\usepackage{amsmath,amssymb,tikz,ex_test}";
  const buckets: Record<TexQuestionKind, typeof norm.questions> = { mcq: [], truefalse: [], short: [], essay: [] };
  for (const q of norm.questions) if (q.stemTex?.trim()) buckets[q.kind].push(q);

  const TITLES: Record<TexQuestionKind, string> = {
    mcq: "Câu trắc nghiệm nhiều phương án lựa chọn.",
    truefalse: "Câu trắc nghiệm đúng sai.",
    short: "Câu trắc nghiệm trả lời ngắn.",
    essay: "Tự luận.",
  };
  const ROMANS = ["I", "II", "III", "IV"];
  const lines: string[] = [pre];
  const resolvedExamCode = norm.examCode?.trim() || extractTexExamCode(opts.texSource);
  if (resolvedExamCode) lines.push(`% Mã đề: ${resolvedExamCode}`);
  lines.push("\\begin{document}");

  const meta: Record<string, { origin: "detected" | "ai_suggested" | null; hint: string | null }> = {};
  let pIdx = 0;
  for (const kind of ["mcq", "truefalse", "short", "essay"] as const) {
    const list = buckets[kind];
    if (!list.length) continue;
    const rom = ROMANS[pIdx] ?? String(pIdx + 1);
    pIdx += 1;
    lines.push("", `\\section*{PHẦN ${rom}. ${TITLES[kind]}}`);
    list.forEach((q, qi) => {
      const ans =
        kind === "mcq"
          ? normMcq(q.answer)
          : kind === "truefalse"
            ? normTf(q.answer)
            : kind === "short"
              ? normShort(q.answer)
              : null;
      const origin =
        !ans ? null : q.answerOrigin === "ai_solved" ? "ai_suggested" : q.answerOrigin === "from_source" ? "detected" : null;
      meta[`${rom}:${qi + 1}`] = { origin, hint: q.aiHint?.trim() || null };
      const cleanStem = restoreGraphics(sanitizeTexMathDelimiters(q.stemTex.trim()), vault);
      lines.push("\\begin{ex}", cleanStem);
      if (kind === "mcq") {
        const arr = (q.optionsTex ?? []).slice(0, 4);
        while (arr.length < 4) arr.push("");
        const ai = ans ? "ABCD".indexOf(ans) : -1;
        lines.push("\\choice");
        arr.forEach((o, oi) =>
          lines.push(`  {${oi === ai ? "\\True " : ""}${restoreGraphics(sanitizeTexMathDelimiters(cleanOptPrefix(o, false)), vault)}}`),
        );
      } else if (kind === "truefalse") {
        const arr = (q.statementsTex ?? []).slice(0, 4);
        while (arr.length < 4) arr.push("");
        lines.push("\\choiceTF");
        arr.forEach((s, si) =>
          lines.push(`  {${ans && ans[si] === "Đ" ? "\\True " : ""}${restoreGraphics(sanitizeTexMathDelimiters(cleanOptPrefix(s, true)), vault)}}`),
        );
      } else if (kind === "short") {
        lines.push(`\\shortans{${ans ?? ""}}`);
      }
      lines.push("\\end{ex}");
    });
  }
  lines.push("\\end{document}");
  const assembledTex = lines.join("\n");
  const parsed = analyzeTexExam(assembledTex, fileName);
  let aiSolvedCount = 0;
  const aiSolvedKeys: Record<string, number[]> = {};
  for (const p of parsed.parts) {
    for (const q of p.questions) {
      const m = meta[`${p.part}:${q.index}`];
      if (m) {
        q.answer_source = m.origin;
        q.ai_hint = m.hint;
        if (m.origin === "ai_suggested") {
          aiSolvedCount += 1;
          (aiSolvedKeys[p.part] ??= []).push(q.index);
        }
      }
    }
  }
  const extra = [
    `✨ AI đã chuẩn hóa đề lệch mẫu sang cấu trúc ex_test (${parsed.total_questions} câu, bảo toàn ${vault.length}/${vault.length} khối hình TikZ/ảnh).`,
  ];
  if (aiSolvedCount > 0) {
    extra.push(
      `🤖 AI đã tự giải gợi ý ${aiSolvedCount} câu khuyết đáp án (viền cam) — giáo viên bắt buộc kiểm tra và tích xác nhận trước khi trộn.`,
    );
  }
  for (const n of norm.notes ?? []) {
    const cleanedNote = cleanUserFacingNote(n ?? "");
    if (cleanedNote) extra.push(`📌 ${cleanedNote}`);
  }
  return {
    analysis: {
      ...parsed,
      warnings: [...extra, ...(parsed.warnings ?? [])],
      normalized_tex: assembledTex,
      ai_solved_count: aiSolvedCount,
      ai_solved_keys: aiSolvedKeys,
      ai_mode_used: "full_normalize",
      ai_remaining_quota: remainingQuota,
    },
  };
}
