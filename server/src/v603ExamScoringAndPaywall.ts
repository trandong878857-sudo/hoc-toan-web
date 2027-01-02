import { safeParseJsonV605, recordHandledCatchV605 } from "./runtimeSafetyV605";
import { createHash } from "node:crypto";
import { reconcileAndCollectEnrolledCourseIdsV432 } from "./classroomV4Service";
import { ensureVsat20ExamsAndPackSeededDb } from "./vsat20ExamsSeedV604";
import { ensureVact20ExamsAndPackSeededDb } from "./vact20ExamsSeedV605";

const LEADING_OPT_LETTER_V605_RE = /^\s*(?:\*\*\s*[A-Da-d]\s*[.)]\s*\*\*|\$\s*[A-Da-d]\s*[.)]\s*\$|\\textbf\{\s*[A-Da-d]\s*[.)]?\s*\}\s*[.)]?|[A-Da-d]\s*[.)])\s*/;
export function normalizeLatexExplanationAndTikzV605(rawTex: string): string {
  if (!rawTex || (!rawTex.includes("\\begin{tikzpicture}") && !rawTex.includes("\\begin{itemize}") && !rawTex.includes("\\begin{enumerate}") && !rawTex.includes("\\begin{center}"))) {
    return rawTex;
  }
  let out = rawTex
    .replace(/\\begin\{center\}\s*(\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\})\s*\\end\{center\}/g, "$1")
    .replace(/(?:@@TIKZ@@\s*)?(\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\})(?:\s*@@(?:\/TIKZ|END_TIKZ)@@)?/g, "@@TIKZ@@\n$1\n@@/TIKZ@@")
    .replace(/\\begin\{center\}/g, "\n")
    .replace(/\\end\{center\}/g, "\n")
    .replace(/\\begin\{(?:itemize|enumerate)\}(?:\[[^\]]*\])?/g, "\n")
    .replace(/\\end\{(?:itemize|enumerate)\}/g, "\n")
    .replace(/\\item\b\s*/g, "\n• ");
  out = out.replace(/\\textbf\{([^{}]+)\}/g, "**$1**");
  return out.replace(/\n{3,}/g, "\n\n").trim();
}

export function scrubOptionLetterPrefixesJsonV605(optionsJson: string): { changed: boolean; json: string } {
  if (!optionsJson || optionsJson === "[]") return { changed: false, json: optionsJson };
  try {
    const arr = safeParseJsonV605(optionsJson);
    if (!Array.isArray(arr) || arr.length === 0) return { changed: false, json: optionsJson };
    let changed = false;
    const cleaned = arr.map((item) => {
      if (typeof item !== "string") return item;
      const next = item.replace(LEADING_OPT_LETTER_V605_RE, "").trim();
      if (next && next !== item) {
        changed = true;
        return next;
      }
      return item;
    });
    return changed ? { changed: true, json: JSON.stringify(cleaned) } : { changed: false, json: optionsJson };
  } catch {
    return { changed: false, json: optionsJson };
  }
}

export type SpecializedExamFlavorV603 = "hsca" | "dsat" | "vact" | "vsat" | "moet";

export interface RawSqliteLikeV603 {
  exec?: (sqlText: string) => void;
  prepare?: (sqlText: string) => {
    get: (...params: unknown[]) => any;
    all: (...params: unknown[]) => any[];
    run: (...params: unknown[]) => any;
  };
  query?: (sqlText: string) => {
    get: (...params: unknown[]) => any;
    all: (...params: unknown[]) => any[];
    run: (...params: unknown[]) => any;
  };
}

function sqlPrepare(db: RawSqliteLikeV603, sqlText: string) {
  if (typeof db.prepare === "function") return db.prepare(sqlText);
  if (typeof db.query === "function") return db.query(sqlText);
  throw new Error("Unsupported SQLite handle in v603ExamScoringAndPaywall");
}

function hasTableV603(db: RawSqliteLikeV603 | null | undefined, name: string): boolean {
  if (!db) return false;
  try {
    const r = sqlPrepare(db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1").get(name);
    return Boolean(r?.name);
  } catch {
    return false;
  }
}

function getTableColsV603(db: RawSqliteLikeV603 | null | undefined, table: string): Set<string> {
  if (!db || !hasTableV603(db, table)) return new Set();
  try {
    const rows = sqlPrepare(db, `PRAGMA table_info(${table})`).all() as Array<{ name?: string }>;
    return new Set(rows.map((r) => String(r.name ?? "")));
  } catch {
    return new Set();
  }
}

export function extractRawSqliteV603(dbOrRaw: unknown): RawSqliteLikeV603 | null {
  if (!dbOrRaw || typeof dbOrRaw !== "object") return null;
  const anyDb = dbOrRaw as Record<string, any>;
  if (typeof anyDb.prepare === "function" || typeof anyDb.query === "function") {
    return anyDb as RawSqliteLikeV603;
  }
  if (anyDb.$client && (typeof anyDb.$client.prepare === "function" || typeof anyDb.$client.query === "function")) {
    return anyDb.$client as RawSqliteLikeV603;
  }
  if (
    anyDb.session?.client &&
    (typeof anyDb.session.client.prepare === "function" || typeof anyDb.session.client.query === "function")
  ) {
    return anyDb.session.client as RawSqliteLikeV603;
  }
  return null;
}

/**
 * Nhận diện kỳ thi chuyên biệt từ metadata đề thi & cấu trúc câu hỏi (0 ALTER TABLE).
 */
export function detectSpecializedExamFlavorV603(opts: {
  examType?: string | null;
  title?: string | null;
  courseFlavor?: string | null;
  rows?: Array<{ questionType?: string; promptTex?: string; section?: string; optionsCount?: number }>;
}): SpecializedExamFlavorV603 {
  const cf = String(opts.courseFlavor ?? "").trim().toLowerCase();
  if (cf === "sat_math" || cf === "dsat" || cf === "sat") return "dsat";
  if (cf === "vsat" || cf === "v-sat") return "vsat";
  if (cf === "hsca" || cf === "h-sca") return "hsca";
  if (cf === "vact" || cf === "v-act" || cf === "dgnl") {
    const rawCheck = `${opts.examType ?? ""} ${opts.title ?? ""}`.toLowerCase();
    if (/h-?sca|chuyên\s*biệt|đhsp|sư\s*phạm/.test(rawCheck)) return "hsca";
    return "vact";
  }

  const hay = `${opts.examType ?? ""} ${opts.title ?? ""}`.toLowerCase();
  if (/digital\s*sat|\bdsat\b|\bsat\s*math\b|\bbluebook\b/.test(hay)) return "dsat";
  if (/\bv-?sat\b/.test(hay)) return "vsat";
  if (/h-?sca|đgnl\s*chuyên\s*biệt|đánh\s*giá\s*năng\s*lực\s*chuyên\s*biệt|đhsp\s*tp\.?\s*hcm/.test(hay)) {
    return "hsca";
  }
  if (/\bv-?act\b|đhqg\s*tp\.?\s*hcm|đgnl\s*đhqg/.test(hay)) {
    return "vact";
  }

  const rows = opts.rows ?? [];
  if (
    rows.length === 40 &&
    rows.some((r) => /ghép\s*mệnh\s*đề\s*đúng/i.test(String(r.section ?? "")))
  ) {
    return "hsca";
  }
  return "moet";
}

/**
 * Nhận diện câu Phần II H-SCA (Câu 21–25: ghép mệnh đề đúng 1..4 hoặc 1..5).
 */
export function extractHscaStatementNumbersV603(promptTex: string, section?: string | null): number[] {
  const sec = String(section ?? "");
  const text = String(promptTex ?? "");
  const found = new Set<number>();
  const patterns = [
    /\[\*\*([1-6])\.\*\*\]/g,
    /(?:^|\n)\s*[-•*]\s*\*\*([1-6])\.\*\*/g,
    /(?:^|\n)\s*\(([1-6])\)\s+/g,
    /\\textbf\{\s*\(?([1-6])[\.\)]\s*\}/g,
  ];
  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const n = Number(m[1]);
      if (Number.isInteger(n) && n >= 1 && n <= 6) found.add(n);
    }
  }
  const sorted = [...found].sort((a, b) => a - b);
  if (sorted.length >= 3 && sorted[0] === 1) return sorted;
  if (/ghép\s*mệnh\s*đề\s*đúng/i.test(sec)) {
    return [1, 2, 3, 4];
  }
  return [];
}

export function isHscaStatementComboQuestionV603(row: {
  questionType: string;
  promptTex: string;
  answerTex?: string;
  section?: string | null;
  options?: string[];
}): boolean {
  if (row.questionType !== "short_answer") return false;
  if (row.options && row.options.length > 0) return false;
  if (/ghép\s*mệnh\s*đề\s*đúng/i.test(String(row.section ?? ""))) return true;
  const nums = extractHscaStatementNumbersV603(row.promptTex, row.section);
  if (nums.length < 3) return false;
  if (row.answerTex !== undefined && row.answerTex.trim() !== "") {
    const cleanAns = row.answerTex.replace(/[\s,;]/g, "");
    if (!/^[1-6]{1,6}$/.test(cleanAns)) return false;
  }
  return true;
}

export function normalizeHscaComboDigitsV603(raw: string): string[] {
  const digits = new Set<string>();
  for (const ch of String(raw ?? "")) {
    if (ch >= "1" && ch <= "6") digits.add(ch);
  }
  return [...digits].sort();
}

/**
 * Quy tắc chấm Phần II H-SCA ĐHSP TP.HCM chính thức (thang 10,0; mỗi câu tối đa 0,25đ = 250 phần nghìn):
 * - Chọn đúng và đủ toàn bộ mệnh đề đúng: 100% = 0,25đ (250 phần nghìn)
 * - Chọn ĐÚNG 1 mệnh đề duy nhất và mệnh đề đó nằm trong tập đáp án đúng: 50% = 0,125đ (125 phần nghìn)
 * - Chọn >= 2 mệnh đề nhưng thiếu, hoặc chọn dính bất kỳ mệnh đề sai nào: 0đ (0 phần nghìn)
 * Tuyệt đối KHÔNG cộng điểm Học bạ (ĐHSP TP.HCM từ 2027 bỏ hoàn toàn xét tuyển Học bạ).
 */
export function gradeHscaStatementComboThousandthsV603(
  studentRaw: string,
  answerRaw: string,
): {
  earnedThousandths: number;
  maxThousandths: 250;
  allCorrect: boolean;
  partialCredit: boolean;
  normalizedStudent: string;
  normalizedAnswer: string;
} {
  const sDigits = normalizeHscaComboDigitsV603(studentRaw);
  const aDigits = normalizeHscaComboDigitsV603(answerRaw);
  const normalizedStudent = sDigits.join("");
  const normalizedAnswer = aDigits.join("");
  if (aDigits.length === 0 || sDigits.length === 0) {
    return {
      earnedThousandths: 0,
      maxThousandths: 250,
      allCorrect: false,
      partialCredit: false,
      normalizedStudent,
      normalizedAnswer,
    };
  }
  if (normalizedStudent === normalizedAnswer) {
    return {
      earnedThousandths: 250,
      maxThousandths: 250,
      allCorrect: true,
      partialCredit: false,
      normalizedStudent,
      normalizedAnswer,
    };
  }
  if (sDigits.length === 1 && aDigits.length >= 2 && aDigits.includes(sDigits[0]!)) {
    return {
      earnedThousandths: 125,
      maxThousandths: 250,
      allCorrect: false,
      partialCredit: true,
      normalizedStudent,
      normalizedAnswer,
    };
  }
  return {
    earnedThousandths: 0,
    maxThousandths: 250,
    allCorrect: false,
    partialCredit: false,
    normalizedStudent,
    normalizedAnswer,
  };
}

export interface HscaBreakdown2027 {
  scaleMax: 10;
  usesTranscriptHocBa: false;
  admissionNoteVi: string;
  earnedThousandths: number;
  maxThousandths: number;
  exactScore10: number;
  certificateScore10: number;
  part1Correct: number;
  part2Full: number;
  part2Half: number;
  part3Correct: number;
  part4Correct: number;
}

export function summarizeHscaScore2027V603(items: Array<{
  earnedThousandths: number;
  maxThousandths: number;
  partIndex: 1 | 2 | 3 | 4;
  partialCredit?: boolean;
}>): HscaBreakdown2027 {
  let earnedThousandths = 0;
  let maxThousandths = 0;
  let part1Correct = 0;
  let part2Full = 0;
  let part2Half = 0;
  let part3Correct = 0;
  let part4Correct = 0;
  for (const it of items) {
    earnedThousandths += it.earnedThousandths;
    maxThousandths += it.maxThousandths;
    if (it.partIndex === 1 && it.earnedThousandths === 250) part1Correct += 1;
    if (it.partIndex === 2) {
      if (it.earnedThousandths === 250) part2Full += 1;
      else if (it.earnedThousandths === 125 || it.partialCredit) part2Half += 1;
    }
    if (it.partIndex === 3 && it.earnedThousandths === 250) part3Correct += 1;
    if (it.partIndex === 4 && it.earnedThousandths === 250) part4Correct += 1;
  }
  const exactScore10 = maxThousandths > 0 ? Math.round((earnedThousandths / maxThousandths) * 10 * 1000) / 1000 : 0;
  const certificateScore10 = Math.round(exactScore10 * 10) / 10;
  return {
    scaleMax: 10,
    usesTranscriptHocBa: false,
    admissionNoteVi:
      "Thang điểm chuẩn H-SCA ĐHSP TP.HCM 2027: 10,0 điểm (40 câu × 0,25đ; Phần II ghép mệnh đề chọn đúng 1 ý hưởng 0,125đ). Từ năm 2027 ĐHSP TP.HCM bỏ hoàn toàn xét tuyển Học bạ.",
    earnedThousandths,
    maxThousandths,
    exactScore10,
    certificateScore10,
    part1Correct,
    part2Full,
    part2Half,
    part3Correct,
    part4Correct,
  };
}

/**
 * Chấm điểm V-ACT (ĐHQG TP.HCM) theo trọng số độ khó IRT chuẩn thang 300 (Toán 30 câu) hoặc 1.200 (Đề tổng hợp 120 câu).
 * - 0 câu đúng -> 0 điểm; đúng 100% -> tròn 300 (hoặc 1.200) điểm.
 * - Câu khó hơn (level cao / irtDifficulty cao) có trọng số điểm IRT cao hơn câu nhận biết.
 */
export function computeVactIrtScaledScoresV603(
  items: Array<{ correct: boolean; level?: number | null; irtDifficulty?: number | null }>,
): {
  scaleMaxPoints: number;
  totalScaledPoints: number;
  perItemPointsHundredths: number[];
  perItemMaxHundredths: number[];
} {
  const n = items.length;
  if (n === 0) {
    return { scaleMaxPoints: 300, totalScaledPoints: 0, perItemPointsHundredths: [], perItemMaxHundredths: [] };
  }
  const scaleMaxPoints = n <= 45 ? 300 : n >= 90 ? 1200 : n * 10;
  const rawWeights = items.map((it) => {
    if (typeof it.irtDifficulty === "number" && Number.isFinite(it.irtDifficulty)) {
      const clampedB = Math.max(-1.5, Math.min(2.0, it.irtDifficulty));
      return 1.0 + 0.16 * clampedB;
    }
    const lv = Math.max(1, Math.min(4, Math.round(Number(it.level ?? 2))));
    return lv === 1 ? 0.82 : lv === 2 ? 0.98 : lv === 3 ? 1.14 : 1.3;
  });
  const sumWeights = rawWeights.reduce((acc, w) => acc + w, 0) || n;
  const scaleTotalHundredths = scaleMaxPoints * 100;

  // Phân bổ maxHundredths theo Largest Remainder để tổng đúng bằng scaleMaxPoints * 100
  const exactMax = rawWeights.map((w) => (w / sumWeights) * scaleTotalHundredths);
  const floorMax = exactMax.map((x) => Math.floor(x));
  let rem = scaleTotalHundredths - floorMax.reduce((a, b) => a + b, 0);
  const orderIdx = exactMax
    .map((x, idx) => ({ idx, frac: x - floorMax[idx]! }))
    .sort((a, b) => b.frac - a.frac);
  for (let k = 0; k < rem; k++) {
    const target = orderIdx[k % orderIdx.length];
    if (target) floorMax[target.idx] = (floorMax[target.idx] ?? 0) + 1;
  }

  const earnedWeight = items.reduce((acc, it, idx) => acc + (it.correct ? rawWeights[idx]! : 0), 0);
  const allCorrect = items.every((it) => it.correct);
  const noneCorrect = items.every((it) => !it.correct);
  const totalScaledPoints = noneCorrect
    ? 0
    : allCorrect
      ? scaleMaxPoints
      : Math.max(0, Math.min(scaleMaxPoints, Math.round((earnedWeight / sumWeights) * scaleMaxPoints)));

  // Khớp tổng điểm từng câu (hundredths) đúng với totalScaledPoints * 100
  const perItemPointsHundredths = items.map((it, idx) => (it.correct ? floorMax[idx]! : 0));
  const targetEarnedHundredths = totalScaledPoints * 100;
  let diff = targetEarnedHundredths - perItemPointsHundredths.reduce((a, b) => a + b, 0);
  if (diff !== 0) {
    for (let idx = items.length - 1; idx >= 0 && diff !== 0; idx--) {
      if (items[idx]?.correct) {
        perItemPointsHundredths[idx] = Math.max(0, (perItemPointsHundredths[idx] ?? 0) + diff);
        diff = 0;
      }
    }
  }

  return {
    scaleMaxPoints,
    totalScaledPoints,
    perItemPointsHundredths,
    perItemMaxHundredths: floorMax,
  };
}

/**
 * Chấm điểm V-SAT (25 câu / 90 phút / 150 điểm; mỗi câu tối đa 6,0 điểm = 600 hundredths):
 * - Dạng Đúng/Sai 4 ý a,b,c,d: đúng 1 ý = 1đ (100), 2 ý = 2đ (200), 3 ý = 3đ (300), 4 ý = 6đ (600)
 * - Dạng Trắc nghiệm 4 lựa chọn A,B,C,D: đúng = 6đ (600), sai = 0
 * - Dạng Ghép cột 4 cặp (ví dụ "1-B,2-D,3-A,4-C"): mỗi cặp đúng = 1,5đ (150), tối đa 4 cặp = 6đ (600)
 * - Dạng Trả lời ngắn: đúng = 6đ (600), sai = 0
 */
export function gradeVsatTrueFalseHundredthsV603(correctStatementsCount: number): {
  pointsHundredths: number;
  maxPointsHundredths: 600;
  allCorrect: boolean;
} {
  const c = Math.max(0, Math.min(4, Math.trunc(correctStatementsCount)));
  const pts = c === 4 ? 600 : c === 3 ? 300 : c === 2 ? 200 : c === 1 ? 100 : 0;
  return { pointsHundredths: pts, maxPointsHundredths: 600, allCorrect: c === 4 };
}

export function isVsatMatchingAnswerV603(answerTex: string): boolean {
  const clean = String(answerTex ?? "").trim();
  return /^[1-4]\s*[-:=]\s*[A-Fa-f](?:\s*[,;|]\s*[1-4]\s*[-:=]\s*[A-Fa-f]){1,3}$/.test(clean);
}

export function isVsatMatchingQuestionV603(row: {
  questionType: string;
  promptTex: string;
  answerTex?: string;
  section?: string | null;
  options?: string[];
}): boolean {
  if (row.questionType !== "short_answer") return false;
  if (row.options && row.options.length > 0) return false;
  if (row.answerTex && isVsatMatchingAnswerV603(row.answerTex)) return true;
  if (/ghép\s*(?:hợp|nối)/i.test(String(row.section ?? ""))) return true;
  if (/Phương án lựa chọn\s*\(A\s*[–-]\s*F\)/i.test(String(row.promptTex ?? ""))) return true;
  return false;
}

/**
 * So sánh đáp án trả lời ngắn trên máy tính (hỗ trợ cả số nguyên, số thập phân dấu phẩy/chấm và phân số tối giản p/q như 500/3).
 */
export function vsatRationalOrNumericEqualV604(studentRaw: string, expectedRaw: string): boolean {
  const norm = (s: string) =>
    String(s ?? "")
      .replace(/\$/g, "")
      .replace(/\s+/g, "")
      .replace(/,/g, ".")
      .replace(/^\+/, "")
      .trim();
  const a = norm(studentRaw);
  const b = norm(expectedRaw);
  if (!a || !b) return false;
  if (a === b) return true;
  const parseFrac = (x: string): [bigint, bigint] | null => {
    const fm = /^(-?\d+)\/([1-9]\d*)$/.exec(x);
    if (fm) {
      return [BigInt(fm[1]!), BigInt(fm[2]!)];
    }
    const dm = /^(-?\d+)(?:\.(\d+))?$/.exec(x);
    if (dm) {
      const sign = dm[1]!.startsWith("-") ? -1n : 1n;
      const intAbs = BigInt(dm[1]!.replace(/^-/, ""));
      const decStr = dm[2] ?? "";
      if (!decStr) return [sign * intAbs, 1n];
      const scale = 10n ** BigInt(decStr.length);
      return [sign * (intAbs * scale + BigInt(decStr)), scale];
    }
    return null;
  };
  const fa = parseFrac(a);
  const fb = parseFrac(b);
  if (fa && fb) {
    return fa[0] * fb[1] === fb[0] * fa[1];
  }
  return false;
}

export function gradeVsatMatchingHundredthsV603(
  studentRaw: string,
  answerRaw: string,
): { pointsHundredths: number; maxPointsHundredths: 600; allCorrect: boolean } {
  const parsePairs = (s: string): Map<string, string> => {
    const map = new Map<string, string>();
    const re = /([1-4])\s*[-:=]\s*([A-Fa-f])/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(String(s ?? ""))) !== null) {
      map.set(m[1]!, m[2]!.toUpperCase());
    }
    return map;
  };
  const expected = parsePairs(answerRaw);
  const actual = parsePairs(studentRaw);
  if (expected.size === 0) return { pointsHundredths: 0, maxPointsHundredths: 600, allCorrect: false };
  let matched = 0;
  for (const [k, v] of expected.entries()) {
    if (actual.get(k) === v) matched += 1;
  }
  const perPair = Math.round(600 / expected.size);
  const pts = matched === expected.size ? 600 : matched * perPair;
  return { pointsHundredths: pts, maxPointsHundredths: 600, allCorrect: matched === expected.size };
}

/**
 * Tạo user_id âm biệt lập theo thiết bị/phiên khách cho đề thi thử Digital SAT miễn phí (DSAT-01),
 * đảm bảo khách không cần đăng nhập vẫn thi thử được trọn 2 Module mà KHÔNG BAO GIỜ đụng dữ liệu của khách khác.
 */
export function deriveGuestSatUserIdV603(guestTokenOrSeed?: string | null): number {
  const seed = String(guestTokenOrSeed ?? "").trim() || `ephemeral_${Date.now()}_${Math.random()}`;
  const hex = createHash("sha256").update(`dsat_guest_v603:${seed}`, "utf8").digest("hex").slice(0, 12);
  const intVal = (parseInt(hex, 16) % 900_000_000) + 10_000_000;
  return -intVal;
}

export interface ExamPackPaywallCheckV603 {
  isCommercialPackExam: boolean;
  isFreePreview: boolean;
  locked: boolean;
  examFlavor: SpecializedExamFlavorV603;
  requiredCourseId: number | null;
  requiredCourseTitle: string;
  priceVnd: number;
  freeSampleExamId?: number | null;
}

export function findFreeSampleExamIdForFlavorV604(
  db: RawSqliteLikeV603 | null | undefined,
  flavor: SpecializedExamFlavorV603,
): number | null {
  if (flavor === "dsat") return 825;
  if (flavor === "hsca") return 826;
  if (!db || !hasTableV603(db, "library_exams")) return null;
  try {
    if (flavor === "vsat") {
      const r = sqlPrepare(
        db,
        "SELECT id FROM library_exams WHERE status = 'published' AND (title LIKE 'VSAT-01%' OR title LIKE '%V-SAT%01%') ORDER BY id ASC LIMIT 1",
      ).get();
      return r?.id ? Number(r.id) : null;
    }
    if (flavor === "vact") {
      const r = sqlPrepare(
        db,
        "SELECT id FROM library_exams WHERE status = 'published' AND (title LIKE 'VACT-01%' OR title LIKE '%V-ACT%01%') AND title NOT LIKE '%TWIN%' ORDER BY id ASC LIMIT 1",
      ).get();
      return r?.id ? Number(r.id) : null;
    }
  } catch (_errV605) { recordHandledCatchV605(_errV605); }
  return null;
}

function isFreeSampleTitleOrIdV603(examId: number, title: string, examType: string): boolean {
  // HSCA-01 (id=826), DSAT-01 (id=825), VACT-01 (đề số 01 gốc) luôn mở miễn phí 100%
  if (examId === 826 || examId === 825) return true;
  const t = String(title ?? "").trim();
  const hay = `${examType ?? ""} ${t}`;
  if (/\bTWIN\b|song\s*sinh|đổi\s*số/i.test(hay)) return false;
  if (/\bHSCA[-_\s]*0?1\b/i.test(t) && !/HSCA[-_\s]*0?1[-_\s]*TWIN/i.test(t)) return true;
  if (/(?:\bDSAT(?:[-_\s]*MATH)?[-_\s]*0?1\b|^Đề\s*số\s*0?1\b)/i.test(t) && /sat/i.test(hay)) return true;
  if (/\bV-?ACT[-_\s]*0?1\b/i.test(t)) return true;
  if (/\bV-?SAT[-_\s]*0?1\b/i.test(t)) return true;
  return false;
}

function inferPaidPackFromTitleV603(
  title: string,
  examType: string,
): { matched: boolean; flavor: SpecializedExamFlavorV603; fallbackTitle: string; fallbackPrice: number } {
  const t = String(title ?? "").trim();
  const hay = `${examType ?? ""} ${t}`;
  if (/\bHSCA[-_\s]*(?:0?[2-9]|1\d|20)\b|\bHSCA[-_\s]*\d+[-_\s]*TWIN\b/i.test(t) || (/h-?sca|chuyên\s*biệt/i.test(hay) && /\bTWIN\b/i.test(t))) {
    return {
      matched: true,
      flavor: "hsca",
      fallbackTitle: "Gói Luyện Đề ĐGNL Chuyên Biệt H-SCA ĐHSP TP.HCM",
      fallbackPrice: 249000,
    };
  }
  if (/\bDSAT(?:[-_\s]*MATH)?[-_\s]*(?:0?[2-9]|1\d|20)\b/i.test(t) || (/digital\s*sat/i.test(hay) && /\bĐề\s*số\s*(?:0?[2-9]|1\d|20)\b/i.test(t))) {
    return {
      matched: true,
      flavor: "dsat",
      fallbackTitle: "Gói 20 Đề Digital SAT Math Adaptive Bluebook",
      fallbackPrice: 399000,
    };
  }
  if (/\bV-?ACT[-_\s]*(?:0?[2-9]|1\d|20)\b/i.test(t) || (/\bv-?act\b/i.test(hay) && /\b(?:Đề\s*(?:số\s*)?(?:0?[2-9]|1\d|20)|TWIN)\b/i.test(t))) {
    return {
      matched: true,
      flavor: "vact",
      fallbackTitle: "Trọn Bộ 20 Đề ĐGNL V-ACT ĐHQG TP.HCM",
      fallbackPrice: 299000,
    };
  }
  if (/\bV-?SAT[-_\s]*(?:0?[2-9]|1\d|20)\b/i.test(t) || (/\bv-?sat\b/i.test(hay) && /\b(?:Đề\s*(?:số\s*)?(?:0?[2-9]|1\d|20)|TWIN)\b/i.test(t))) {
    return {
      matched: true,
      flavor: "vsat",
      fallbackTitle: "Gói 20 Đề Thực Chiến V-SAT Môn Toán 2027",
      fallbackPrice: 249000,
    };
  }
  return { matched: false, flavor: "moet", fallbackTitle: "", fallbackPrice: 0 };
}

function hasStudentActiveCourseAccessV603(
  db: RawSqliteLikeV603,
  studentId: number | null | undefined,
  courseIds: number[],
  flavor: SpecializedExamFlavorV603,
): boolean {
  if (!studentId || studentId <= 0) return false;
  const targetSet = new Set(courseIds.filter((id) => id > 0));

  if (targetSet.size > 0 && hasTableV603(db, "course_enrollments")) {
    for (const cid of targetSet) {
      const r = sqlPrepare(db, "SELECT 1 AS ok FROM course_enrollments WHERE student_id = ? AND course_id = ? LIMIT 1").get(studentId, cid);
      if (r) return true;
    }
  }
  if (targetSet.size > 0 && hasTableV603(db, "class_memberships")) {
    for (const cid of targetSet) {
      const r = sqlPrepare(
        db,
        "SELECT 1 AS ok FROM class_memberships WHERE student_id = ? AND course_id = ? AND status = 'approved' LIMIT 1",
      ).get(studentId, cid);
      if (r) return true;
    }
  }
  try {
    const reconciled = reconcileAndCollectEnrolledCourseIdsV432(db as any, studentId);
    for (const cid of reconciled) {
      if (targetSet.has(Number(cid))) return true;
    }
    // Check course target_segment if courseIds came from title inference without course_exam_items row
    if (targetSet.size === 0 && reconciled.length > 0 && hasTableV603(db, "courses")) {
      const segMap: Record<SpecializedExamFlavorV603, string[]> = {
        hsca: ["hsca", "hsca_10_10", "dgnl_vact_hsca"],
        dsat: ["sat", "sat_math", "sat_math_20"],
        vact: ["vact", "vact_20", "dgnl_vact_hsca"],
        vsat: ["vsat", "vsat_20"],
        moet: ["tn_7plus", "tot_nghiep", "tn_85plus"],
      };
      const wantedSegs = segMap[flavor] ?? [];
      const cCols = getTableColsV603(db, "courses");
      if (cCols.has("target_segment")) {
        for (const cid of reconciled) {
          const cr = sqlPrepare(db, "SELECT target_segment, product_kind FROM courses WHERE id = ? LIMIT 1").get(cid);
          const seg = String(cr?.target_segment ?? "").toLowerCase();
          if (cr?.product_kind === "tripwire_pack" || wantedSegs.some((w) => seg.includes(w))) return true;
        }
      }
    }
  } catch (_errV605) { recordHandledCatchV605(_errV605); }

  if (hasTableV603(db, "student_entitlements")) {
    const nowMs = Date.now();
    const scopeCandidates =
      flavor === "hsca"
        ? ["hsca_10_10", "hsca_pack", "tripwire_pack"]
        : flavor === "dsat"
          ? ["sat_math_20", "sat_math", "tripwire_pack"]
          : flavor === "vact"
            ? ["vact_20", "dgnl_vact", "tripwire_pack"]
            : flavor === "vsat"
              ? ["vsat_20", "vsat_pack", "tripwire_pack"]
              : ["tripwire_pack"];
    for (const sc of scopeCandidates) {
      try {
        const ent = sqlPrepare(
          db,
          "SELECT 1 AS ok FROM student_entitlements WHERE student_id = ? AND status = 'active' AND expires_at_ms > ? AND scope_id = ? LIMIT 1",
        ).get(studentId, nowMs, sc);
        if (ent) return true;
      } catch (_errV605) { recordHandledCatchV605(_errV605); }
    }
  }

  // Vé học & thi thử 7 ngày (tripwire_pack)
  if (hasTableV603(db, "course_enrollments") && hasTableV603(db, "courses")) {
    const cCols = getTableColsV603(db, "courses");
    const eCols = getTableColsV603(db, "course_enrollments");
    if (cCols.has("product_kind") && eCols.has("created_at")) {
      try {
        const tw = sqlPrepare(
          db,
          `SELECT ce.created_at FROM course_enrollments ce
           INNER JOIN courses c ON c.id = ce.course_id
           WHERE ce.student_id = ? AND c.product_kind = 'tripwire_pack'
           ORDER BY ce.created_at DESC LIMIT 1`,
        ).get(studentId);
        if (tw) {
          const rawTs = Number(tw.created_at ?? 0);
          const tsMs = rawTs > 0 && rawTs < 1e12 ? rawTs * 1000 : rawTs;
          if (!tsMs || Date.now() - tsMs <= 7 * 86_400_000) return true;
        }
      } catch (_errV605) { recordHandledCatchV605(_errV605); }
    }
  }
  return false;
}

/**
 * Kiểm tra Paywall 4 lớp cho đề thi Thư viện thuộc các gói đề Thương mại (H-SCA, Digital SAT, V-ACT).
 * Đề mở thử số 01 (HSCA-01 id=826, DSAT-01 id=825, VACT-01) luôn mở miễn phí 100%.
 */
export function checkLibraryExamPackEntitlementV603(
  dbOrRaw: unknown,
  params: {
    libraryExamId: number;
    studentId?: number | null;
    isStaff?: boolean;
  },
): ExamPackPaywallCheckV603 {
  const db = extractRawSqliteV603(dbOrRaw);
  if (!db || !hasTableV603(db, "library_exams")) {
    return {
      isCommercialPackExam: false,
      isFreePreview: true,
      locked: false,
      examFlavor: "moet",
      requiredCourseId: null,
      requiredCourseTitle: "",
      priceVnd: 0,
    };
  }
  const examRow = sqlPrepare(db, "SELECT id, title, exam_type, owner_id FROM library_exams WHERE id = ? LIMIT 1").get(
    params.libraryExamId,
  );
  if (!examRow) {
    return {
      isCommercialPackExam: false,
      isFreePreview: true,
      locked: false,
      examFlavor: "moet",
      requiredCourseId: null,
      requiredCourseTitle: "",
      priceVnd: 0,
    };
  }
  const title = String(examRow.title ?? "");
  const examType = String(examRow.exam_type ?? "");
  const baseFlavor = detectSpecializedExamFlavorV603({ examType, title });

  let linkedRows: Array<{
    course_id: number;
    course_title: string;
    price_vnd: number;
    is_free_preview: number;
    slot_number: number;
    variant_role: string;
    exam_flavor: string;
  }> = [];

  if (hasTableV603(db, "course_exam_items") && hasTableV603(db, "courses")) {
    const ceiCols = getTableColsV603(db, "course_exam_items");
    const freeExpr = ceiCols.has("is_free_preview") ? "COALESCE(cei.is_free_preview, 0)" : "0";
    const slotExpr = ceiCols.has("slot_number") ? "COALESCE(cei.slot_number, 99)" : "99";
    const roleExpr = ceiCols.has("variant_role") ? "COALESCE(cei.variant_role, 'original')" : "'original'";
    const flavorExpr = ceiCols.has("exam_flavor") ? "COALESCE(cei.exam_flavor, '')" : "''";
    linkedRows = sqlPrepare(
      db,
      `SELECT cei.course_id, COALESCE(c.title, '') AS course_title, COALESCE(c.price_vnd, 0) AS price_vnd,
              ${freeExpr} AS is_free_preview, ${slotExpr} AS slot_number, ${roleExpr} AS variant_role,
              ${flavorExpr} AS exam_flavor
       FROM course_exam_items cei
       INNER JOIN courses c ON c.id = cei.course_id
       WHERE cei.library_exam_id = ?`,
    ).all(params.libraryExamId) as typeof linkedRows;
  }

  const explicitFreeSample = isFreeSampleTitleOrIdV603(params.libraryExamId, title, examType);

  if (linkedRows.length > 0) {
    const first = linkedRows[0]!;
    const flavor = detectSpecializedExamFlavorV603({
      examType,
      title,
      courseFlavor: first.exam_flavor,
    });
    const isFree =
      explicitFreeSample ||
      linkedRows.some(
        (r) =>
          Number(r.price_vnd) <= 0 ||
          Number(r.is_free_preview) === 1 ||
          (Number(r.slot_number) === 1 && String(r.variant_role) === "original" && !/\bTWIN\b/i.test(title)),
      );
    if (isFree) {
      return {
        isCommercialPackExam: true,
        isFreePreview: true,
        locked: false,
        examFlavor: flavor,
        requiredCourseId: Number(first.course_id),
        requiredCourseTitle: String(first.course_title),
        priceVnd: Number(first.price_vnd),
      };
    }
    if (params.isStaff) {
      return {
        isCommercialPackExam: true,
        isFreePreview: false,
        locked: false,
        examFlavor: flavor,
        requiredCourseId: Number(first.course_id),
        requiredCourseTitle: String(first.course_title),
        priceVnd: Number(first.price_vnd),
      };
    }
    const unlocked = hasStudentActiveCourseAccessV603(
      db,
      params.studentId,
      linkedRows.map((r) => Number(r.course_id)),
      flavor,
    );
    return {
      isCommercialPackExam: true,
      isFreePreview: false,
      locked: !unlocked,
      examFlavor: flavor,
      requiredCourseId: Number(first.course_id),
      requiredCourseTitle: String(first.course_title),
      priceVnd: Number(first.price_vnd),
      freeSampleExamId: findFreeSampleExamIdForFlavorV604(db, flavor),
    };
  }

  if (explicitFreeSample) {
    return {
      isCommercialPackExam: baseFlavor !== "moet",
      isFreePreview: true,
      locked: false,
      examFlavor: baseFlavor,
      requiredCourseId: null,
      requiredCourseTitle: "",
      priceVnd: 0,
    };
  }

  const inferredPaid = inferPaidPackFromTitleV603(title, examType);
  if (inferredPaid.matched && Number(examRow.owner_id ?? 0) === 0) {
    let matchedCourseId: number | null = null;
    let matchedCourseTitle = inferredPaid.fallbackTitle;
    let matchedPrice = inferredPaid.fallbackPrice;
    if (hasTableV603(db, "courses")) {
      const cCols = getTableColsV603(db, "courses");
      if (cCols.has("target_segment")) {
        const segLike =
          inferredPaid.flavor === "hsca"
            ? "%hsca%"
            : inferredPaid.flavor === "dsat"
              ? "%sat_math%"
              : inferredPaid.flavor === "vsat"
                ? "%vsat%"
                : "%vact%";
        const cRow = sqlPrepare(
          db,
          "SELECT id, title, price_vnd FROM courses WHERE status = 'published' AND LOWER(COALESCE(target_segment, '')) LIKE ? AND COALESCE(price_vnd, 0) > 0 ORDER BY id ASC LIMIT 1",
        ).get(segLike);
        if (cRow) {
          matchedCourseId = Number(cRow.id);
          matchedCourseTitle = String(cRow.title ?? matchedCourseTitle);
          matchedPrice = Number(cRow.price_vnd ?? matchedPrice);
        }
      }
    }
    if (params.isStaff) {
      return {
        isCommercialPackExam: true,
        isFreePreview: false,
        locked: false,
        examFlavor: inferredPaid.flavor,
        requiredCourseId: matchedCourseId,
        requiredCourseTitle: matchedCourseTitle,
        priceVnd: matchedPrice,
      };
    }
    const unlocked = hasStudentActiveCourseAccessV603(
      db,
      params.studentId,
      matchedCourseId ? [matchedCourseId] : [],
      inferredPaid.flavor,
    );
    return {
      isCommercialPackExam: true,
      isFreePreview: false,
      locked: !unlocked,
      examFlavor: inferredPaid.flavor,
      requiredCourseId: matchedCourseId,
      requiredCourseTitle: matchedCourseTitle,
      priceVnd: matchedPrice,
      freeSampleExamId: findFreeSampleExamIdForFlavorV604(db, inferredPaid.flavor),
    };
  }

  return {
    isCommercialPackExam: false,
    isFreePreview: true,
    locked: false,
    examFlavor: baseFlavor,
    requiredCourseId: null,
    requiredCourseTitle: "",
    priceVnd: 0,
  };
}

/**
 * Kiểm tra quyền xem Video bài giải thuộc các gói đề Thương mại (H-SCA, V-ACT, Digital SAT).
 * Video gắn với câu hỏi nằm trong đề miễn phí số 01 (HSCA-01, DSAT-01, VACT-01) được xem thử miễn phí;
 * các video H-SCA / V-ACT / Digital SAT thuộc đề trả phí (02..20 / TWIN) hoặc kho gói trả phí sẽ khóa URL phát khi chưa mua gói.
 */
export function checkCommercialSolutionVideoLockedV603(
  dbOrRaw: unknown,
  params: {
    videoId: number;
    kind: string;
    track?: string | null;
    title?: string | null;
    bankQuestionId?: number | null;
    studentId?: number | null;
    isStaff?: boolean;
    enrolledCourseIds?: ReadonlySet<number>;
  },
): { locked: boolean; requiredFlavor: SpecializedExamFlavorV603 | null; badgeLabel: string } {
  if (params.isStaff) return { locked: false, requiredFlavor: null, badgeLabel: "" };
  const normKind = String(params.kind ?? "").trim().toLowerCase();
  const hay = `${normKind} ${params.track ?? ""} ${params.title ?? ""}`.toLowerCase();

  let flavor: SpecializedExamFlavorV603 | null = null;
  if (normKind === "hsca" || /\[h-?sca\]|\bh-?sca\b/.test(hay)) flavor = "hsca";
  else if (normKind === "vsat" || /\[v-?sat\]|\bv-?sat\b/.test(hay)) flavor = "vsat";
  else if (normKind === "sat" || /\[digital\s*sat\]|\bdsat\b/.test(hay)) flavor = "dsat";
  else if (normKind === "vact" || /\[v-?act\]|\bv-?act\b/.test(hay)) flavor = "vact";

  if (!flavor) return { locked: false, requiredFlavor: null, badgeLabel: "" };

  const db = extractRawSqliteV603(dbOrRaw);
  if (!db) return { locked: false, requiredFlavor: null, badgeLabel: "" };

  // Nếu câu hỏi gắn với một đề miễn phí (ví dụ HSCA-01 id=826, DSAT-01 id=825, VACT-01) -> cho xem thử công khai!
  const bqId = params.bankQuestionId ? Number(params.bankQuestionId) : 0;
  if (bqId > 0 && hasTableV603(db, "library_exam_questions") && hasTableV603(db, "library_exams")) {
    try {
      const examRows = sqlPrepare(
        db,
        `SELECT DISTINCT le.id, le.title, le.exam_type
         FROM library_exam_questions leq
         INNER JOIN library_exams le ON le.id = leq.exam_id
         WHERE leq.bank_question_id = ?`,
      ).all(bqId) as Array<{ id: number; title: string; exam_type: string }>;
      for (const ex of examRows) {
        const check = checkLibraryExamPackEntitlementV603(db, {
          libraryExamId: Number(ex.id),
          studentId: null,
          isStaff: false,
        });
        if (check.isFreePreview && !check.locked) {
          return { locked: false, requiredFlavor: flavor, badgeLabel: "🎁 Xem thử Đề 01" };
        }
      }
    } catch (_errV605) { recordHandledCatchV605(_errV605); }
  }

  // Tìm các khóa gói đề tương ứng
  const courseIds: number[] = [];
  if (hasTableV603(db, "courses")) {
    const cCols = getTableColsV603(db, "courses");
    if (cCols.has("target_segment")) {
      const segLike = flavor === "hsca" ? "%hsca%" : flavor === "vsat" ? "%vsat%" : flavor === "dsat" ? "%sat_math%" : "%vact%";
      try {
        const rows = sqlPrepare(
          db,
          "SELECT id FROM courses WHERE status = 'published' AND LOWER(COALESCE(target_segment, '')) LIKE ? AND COALESCE(price_vnd, 0) > 0",
        ).all(segLike) as Array<{ id: number }>;
        for (const r of rows) {
          const cid = Number(r.id);
          courseIds.push(cid);
          if (params.enrolledCourseIds?.has(cid)) {
            return { locked: false, requiredFlavor: flavor, badgeLabel: "🎓 Đã mở gói đề" };
          }
        }
      } catch (_errV605) { recordHandledCatchV605(_errV605); }
    }
  }

  // Nếu môi trường DB test không gắn khóa học trả phí nào cho flavor này thì chỉ khóa khi thực sự có gói thương mại trên kệ hoặc là H-SCA/SAT/V-ACT thương mại
  if (courseIds.length === 0 && !hasTableV603(db, "courses")) {
    return { locked: false, requiredFlavor: null, badgeLabel: "" };
  }
  if (courseIds.length > 0 && hasStudentActiveCourseAccessV603(db, params.studentId, courseIds, flavor)) {
    return { locked: false, requiredFlavor: flavor, badgeLabel: "🎓 Đã mở gói đề" };
  }

  // Nếu có gói thương mại tương ứng trên kệ (ví dụ course 30 H-SCA, course 25 SAT, course 24 V-ACT) mà học viên chưa mua -> KHÓA!
  if (courseIds.length > 0) {
    const label =
      flavor === "hsca"
        ? "🔒 Gói H-SCA ĐHSP"
        : flavor === "vsat"
          ? "🔒 Gói V-SAT 150đ"
          : flavor === "dsat"
            ? "🔒 Gói Digital SAT"
            : "🔒 Gói V-ACT ĐHQG";
    return { locked: true, requiredFlavor: flavor, badgeLabel: label };
  }

  return { locked: false, requiredFlavor: null, badgeLabel: "" };
}

/**
 * Làm sạch jargon biên tập nội bộ rò rỉ ra giao diện học sinh (DRIVE-03).
 */
export function scrubInternalCurriculumJargonV603(text: string): string {
  if (!text) return text;
  return text
    .replace(/chưng\s*cất\s*từ\s*\d+\s*trang\s*LĐ\s*:/gi, "tổng hợp trọng tâm nâng cao:")
    .replace(/\b\d+\s*trang\s*LĐ(?![A-Za-z0-9À-ỹ])/gi, "tài liệu chuyên sâu")
    .replace(/\(\s*0\s*cf\s*\)/gi, "(bảng 2 dòng chuẩn SGK)")
    .replace(/\bChuẩn\s+KNTT\s+0\s*cf\b/gi, "Chuẩn SGK Kết Nối Tri Thức")
    .replace(/\b0\s*cf\b/gi, "bảng 2 dòng chuẩn SGK")
    .replace(/\s*0đ\s*API(?![A-Za-z0-9À-ỹ])/gi, " chấm tức thì")
    .replace(/\(0đ\s*API[^)]*\)/gi, "(trực tuyến miễn phí)")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Dọn dẹp dữ liệu tồn đọng trên SQLite khi khởi động máy chủ V6.0.3 (0 ALTER TABLE trên bảng câu hỏi/công thức!):
 * 1) Khóa cứng các link self-service mở lậu trước đó trỏ vào đề trả phí HSCA-02..20, DSAT-02..20, VACT-02..20 hoặc mọi đề Digital SAT (bắt buộc qua Bluebook).
 * 2) Đồng bộ cờ is_free_preview = 1 cho đúng đề số 01 (HSCA-01 id=826, DSAT-01 id=825, VACT-01 slot 1) và is_free_preview = 0 cho đề 02..20 & TWIN.
 * 3) Xóa sạch bản ghi tiến độ dùng chung 'guest:preview' trong student_lesson_step_progress gây lỗi tự chọn sẵn đáp án C sai ở Bước 2 Khảo Lý thuyết.
 * 4) Quét sạch jargon biên tập ('433 trang LĐ', '486 trang LĐ', '0 cf', '0đ API') trong các bảng mô tả khóa học trên DB.
 */
export function runV603BootDataHygieneDb(dbOrRaw: unknown): {
  disabledLeakedShareLinks: number;
  clearedSharedGuestPreviewRows: number;
  scrubbedJargonRows: number;
  seededVsatExams?: number;
  seededVactExams?: number;
  normalizedExamQuestionRows?: number;
} {
  const db = extractRawSqliteV603(dbOrRaw);
  let disabledLeakedShareLinks = 0;
  let clearedSharedGuestPreviewRows = 0;
  let scrubbedJargonRows = 0;
  let seededVsatExams = 0;
  let seededVactExams = 0;
  let normalizedExamQuestionRows = 0;
  if (!db) {
    return { disabledLeakedShareLinks, clearedSharedGuestPreviewRows, scrubbedJargonRows, seededVsatExams, seededVactExams, normalizedExamQuestionRows };
  }
  try {
    const vsatRes = ensureVsat20ExamsAndPackSeededDb(db);
    seededVsatExams = vsatRes.seededExams;
  } catch (err) {
    console.warn("[v605-boot] seed VSAT warning:", err);
  }
  try {
    const vactRes = ensureVact20ExamsAndPackSeededDb(db);
    seededVactExams = vactRes.seededExams;
  } catch (err) {
    console.warn("[v605-boot] seed VACT warning:", err);
  }

  // 1) Xóa bản ghi tiến độ dùng chung guest:preview (DRIVE-08)
  if (hasTableV603(db, "student_lesson_step_progress")) {
    try {
      const info = sqlPrepare(
        db,
        "DELETE FROM student_lesson_step_progress WHERE student_key = 'guest:preview'",
      ).run();
      clearedSharedGuestPreviewRows = Number(info?.changes ?? 0);
    } catch (_errV605) { recordHandledCatchV605(_errV605); }
  }

  // 2) Chuẩn hóa is_free_preview trên course_exam_items & thu hồi self-service share links rò rỉ (EXAM-04, EXAM-09, DRIVE-16)
  if (hasTableV603(db, "course_exam_items") && hasTableV603(db, "library_exams")) {
    const ceiCols = getTableColsV603(db, "course_exam_items");
    if (ceiCols.has("is_free_preview")) {
      try {
        sqlPrepare(
          db,
          `UPDATE course_exam_items
           SET is_free_preview = CASE
             WHEN library_exam_id IN (825, 826) THEN 1
             WHEN COALESCE(slot_number, 99) = 1 AND COALESCE(variant_role, 'original') = 'original' THEN 1
             ELSE 0
           END
           WHERE library_exam_id IS NOT NULL`,
        ).run();
      } catch (_errV605) { recordHandledCatchV605(_errV605); }
    }
  }

  if (hasTableV603(db, "exam_share_links") && hasTableV603(db, "library_exams")) {
    const eslCols = getTableColsV603(db, "exam_share_links");
    if (eslCols.has("enabled") && eslCols.has("library_exam_id")) {
      try {
        const openLinks = sqlPrepare(
          db,
          `SELECT esl.id, esl.library_exam_id, le.title, le.exam_type
           FROM exam_share_links esl
           INNER JOIN library_exams le ON le.id = esl.library_exam_id
           WHERE esl.enabled = 1
             AND (${eslCols.has("is_self_service") ? "COALESCE(esl.is_self_service, 0) = 1 OR " : ""}COALESCE(esl.owner_id, 0) = 0)`,
        ).all() as Array<{ id: number; library_exam_id: number; title: string; exam_type: string }>;
        for (const lnk of openLinks) {
          const check = checkLibraryExamPackEntitlementV603(db, {
            libraryExamId: Number(lnk.library_exam_id),
            studentId: null,
            isStaff: false,
          });
          // Khóa link /thi/<token> nếu là đề Digital SAT (phải thi qua Bluebook 2 module) hoặc đề gói trả phí
          if (check.examFlavor === "dsat" || check.locked) {
            sqlPrepare(db, "UPDATE exam_share_links SET enabled = 0 WHERE id = ?").run(Number(lnk.id));
            disabledLeakedShareLinks += 1;
          }
        }
      } catch (_errV605) { recordHandledCatchV605(_errV605); }
    }
  }

  // 3) Quét sạch jargon nội bộ trong courses, course_v4_meta, chapters_v4 (DRIVE-03)
  if (hasTableV603(db, "courses")) {
    const cCols = getTableColsV603(db, "courses");
    try {
      const selCols = ["id", "title", "description", ...(cCols.has("badge_text") ? ["badge_text"] : [])];
      const rows = sqlPrepare(db, `SELECT ${selCols.join(", ")} FROM courses`).all() as Array<any>;
      for (const r of rows) {
        const nextDesc = scrubInternalCurriculumJargonV603(String(r.description ?? ""));
        const nextBadge = cCols.has("badge_text") ? scrubInternalCurriculumJargonV603(String(r.badge_text ?? "")) : "";
        if (nextDesc !== String(r.description ?? "") || (cCols.has("badge_text") && nextBadge !== String(r.badge_text ?? ""))) {
          if (cCols.has("badge_text")) {
            sqlPrepare(db, "UPDATE courses SET description = ?, badge_text = ? WHERE id = ?").run(nextDesc, nextBadge, r.id);
          } else {
            sqlPrepare(db, "UPDATE courses SET description = ? WHERE id = ?").run(nextDesc, r.id);
          }
          scrubbedJargonRows += 1;
        }
      }
    } catch (_errV605) { recordHandledCatchV605(_errV605); }
  }

  if (hasTableV603(db, "course_v4_meta")) {
    const mCols = getTableColsV603(db, "course_v4_meta");
    if (mCols.has("summary_lines_json")) {
      try {
        const rows = sqlPrepare(db, "SELECT course_id, summary_lines_json FROM course_v4_meta").all() as Array<any>;
        for (const r of rows) {
          const raw = String(r.summary_lines_json ?? "");
          const cleaned = scrubInternalCurriculumJargonV603(raw);
          if (cleaned !== raw) {
            sqlPrepare(db, "UPDATE course_v4_meta SET summary_lines_json = ? WHERE course_id = ?").run(cleaned, r.course_id);
            scrubbedJargonRows += 1;
          }
        }
      } catch (_errV605) { recordHandledCatchV605(_errV605); }
    }
  }

  if (hasTableV603(db, "chapters_v4")) {
    try {
      const rows = sqlPrepare(db, "SELECT id, title, summary FROM chapters_v4").all() as Array<any>;
      for (const r of rows) {
        const nextTitle = scrubInternalCurriculumJargonV603(String(r.title ?? ""));
        const nextSummary = scrubInternalCurriculumJargonV603(String(r.summary ?? ""));
        if (nextTitle !== String(r.title ?? "") || nextSummary !== String(r.summary ?? "")) {
          sqlPrepare(db, "UPDATE chapters_v4 SET title = ?, summary = ? WHERE id = ?").run(nextTitle, nextSummary, r.id);
          scrubbedJargonRows += 1;
        }
      }
    } catch (_errV605) { recordHandledCatchV605(_errV605); }
  }

  // 4) Chuẩn hóa @@TIKZ@@, \begin{itemize} trong HSCA/Library questions & gỡ tiền tố 'A. ' trong options_json (UNF-004, UNF-011)
  const lqColsV605 = hasTableV603(db, "library_exam_questions") ? getTableColsV603(db, "library_exam_questions") : new Set<string>();
  if (lqColsV605.has("prompt_tex") && lqColsV605.has("explanation_tex") && lqColsV605.has("options_json")) {
    try {
      const qRows = sqlPrepare(
        db,
        `SELECT id, prompt_tex, explanation_tex, shared_stem_tex, options_json
         FROM library_exam_questions
         WHERE prompt_tex LIKE '%tikzpicture%' OR prompt_tex LIKE '%itemize%' OR prompt_tex LIKE '%enumerate%'
            OR explanation_tex LIKE '%tikzpicture%' OR explanation_tex LIKE '%itemize%' OR explanation_tex LIKE '%enumerate%'
            OR shared_stem_tex LIKE '%tikzpicture%' OR shared_stem_tex LIKE '%itemize%'
            OR options_json LIKE '%"A.%' OR options_json LIKE '%"B.%' OR options_json LIKE '%textbf{A%'`,
      ).all() as Array<{ id: number; prompt_tex: string; explanation_tex: string; shared_stem_tex: string; options_json: string }>;
      const updStmt = sqlPrepare(
        db,
        `UPDATE library_exam_questions
         SET prompt_tex = ?, explanation_tex = ?, shared_stem_tex = ?, options_json = ?
         WHERE id = ?`,
      );
      for (const qr of qRows) {
        const nextPrompt = normalizeLatexExplanationAndTikzV605(String(qr.prompt_tex ?? ""));
        const nextExpl = normalizeLatexExplanationAndTikzV605(String(qr.explanation_tex ?? ""));
        const nextStem = normalizeLatexExplanationAndTikzV605(String(qr.shared_stem_tex ?? ""));
        const optClean = scrubOptionLetterPrefixesJsonV605(String(qr.options_json ?? "[]"));
        if (
          nextPrompt !== String(qr.prompt_tex ?? "") ||
          nextExpl !== String(qr.explanation_tex ?? "") ||
          nextStem !== String(qr.shared_stem_tex ?? "") ||
          optClean.changed
        ) {
          updStmt.run(nextPrompt, nextExpl, nextStem, optClean.json, Number(qr.id));
          normalizedExamQuestionRows += 1;
        }
      }
    } catch (err) {
      console.warn("[v605-boot] normalize library_exam_questions warning:", err);
    }
  }

  return { disabledLeakedShareLinks, clearedSharedGuestPreviewRows, scrubbedJargonRows, seededVsatExams, seededVactExams, normalizedExamQuestionRows };
}
