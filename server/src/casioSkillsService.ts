// Dịch vụ "Bài tập nền bấm máy Casio SGK" (migration 0072) + seed 7 bài nền chuẩn SGK GDPT 2018.
// Đảm bảo migration SQLite hoàn toàn idempotent (PRAGMA table_info + CREATE TABLE IF NOT EXISTS).
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import type { SqliteLike } from "./libraryVisibilityMigration";

export const MIGRATION_0072_TAG = "0072_casio_skills";
export const MIGRATION_0073_TAG = "0073_casio_skills_kntt";
export const MIGRATION_0074_TAG = "0074_casio_access_tiers";
export const CASIO_MIGRATION_TAG = MIGRATION_0074_TAG;
export const CASIO_MIGRATION_WHEN = 1797577000000;

export type CasioAccessTier = "storefront" | "free_member" | "plus";

export const DEFAULT_CASIO_STOREFRONT_CODES: ReadonlyArray<string> = [
  "BM_KNTT_10_01",
  "BM_KNTT_10_04",
  "BM_KNTT_11_01",
  "BM_KNTT_11_04",
  "BM_KNTT_12_01",
  "BM_KNTT_12_03",
];

export const DEFAULT_CASIO_FREE_MEMBER_CODES: ReadonlyArray<string> = [
  "BM_KNTT_10_02",
  "BM_KNTT_10_03",
  "BM_KNTT_10_05",
  "BM_KNTT_11_02",
  "BM_KNTT_11_03",
  "BM_KNTT_11_05",
  "BM_KNTT_11_06",
  "BM_KNTT_12_02",
  "BM_KNTT_12_04",
  "BM_KNTT_12_05",
  "BM_KNTT_12_06",
];

export const DEFAULT_CASIO_PLUS_CODES: ReadonlyArray<string> = [
  "BM_SHORT_12_18",
  "BM_SHORT_12_19",
  "BM_SHORT_12_20",
  "BM_SHORT_12_21",
  "BM_SHORT_10_22",
  "BM_SHORT_12_23",
];

const STOREFRONT_CODE_SET = new Set(DEFAULT_CASIO_STOREFRONT_CODES.map((c) => c.toUpperCase()));
const FREE_MEMBER_CODE_SET = new Set(DEFAULT_CASIO_FREE_MEMBER_CODES.map((c) => c.toUpperCase()));
const PLUS_CODE_SET = new Set(DEFAULT_CASIO_PLUS_CODES.map((c) => c.toUpperCase()));

/** Suy luận khối lớp (10 | 11 | 12 | 0) từ mã bài, tiêu đề hoặc chủ đề nếu cột grade đang trống. */
export function inferCasioGradeFromMeta(input: {
  grade?: number | null;
  code?: string | null;
  topic?: string | null;
  chapterTitle?: string | null;
  title?: string | null;
}): number {
  const g = Number(input.grade ?? 0);
  if (g === 10 || g === 11 || g === 12) return g;
  const code = String(input.code ?? "").toUpperCase();
  const codeMatch = /(?:^|[_-])(10|11|12)(?:[_-]|$)/.exec(code);
  if (codeMatch?.[1]) return Number(codeMatch[1]);
  const text = `${input.topic ?? ""} ${input.chapterTitle ?? ""} ${input.title ?? ""}`;
  const textMatch = /(?:lớp|toán|khối|k)\s*(10|11|12)\b/i.exec(text);
  if (textMatch?.[1]) return Number(textMatch[1]);
  return 0;
}

/** Suy luận số thứ tự chương SGK (1..10) từ chapterTitle/topic nếu chưa điền chapterNumber. */
export function inferCasioChapterNumber(input: {
  chapterNumber?: number | null;
  chapterTitle?: string | null;
  topic?: string | null;
}): number | null {
  if (typeof input.chapterNumber === "number" && Number.isInteger(input.chapterNumber) && input.chapterNumber > 0) {
    return input.chapterNumber;
  }
  const text = `${input.chapterTitle ?? ""} ${input.topic ?? ""}`;
  const m = /(?:chương|c)\s*(\d{1,2})\b/i.exec(text);
  if (m?.[1]) {
    const n = Number(m[1]);
    if (n >= 1 && n <= 12) return n;
  }
  const romanMatch = /chương\s+(I|II|III|IV|V|VI|VII|VIII|IX|X)\b/i.exec(text);
  if (romanMatch?.[1]) {
    const map: Record<string, number> = {
      I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10,
    };
    return map[romanMatch[1].toUpperCase()] ?? null;
  }
  return null;
}

/** Rút dòng đầu tiên (Bước 1 định hướng) của stepsTex để hiển thị xem trước cho chuyên đề tầng plus khi bị khóa. */
export function extractCasioPreviewStepTex(stepsTex: string | null | undefined): string {
  const raw = String(stepsTex ?? "").replace(/\r\n/g, "\n").trim();
  if (!raw) return "";
  const firstLine = raw.split("\n").map((s) => s.trim()).find(Boolean) ?? "";
  if (!firstLine) return "";
  // Cắt gọn tại mốc "Bước 2" nếu cùng trên 1 dòng
  const step2Idx = firstLine.search(/(?:[.;]\s*|\s+)Bước\s*2\b/i);
  const clipped = step2Idx > 0 ? firstLine.slice(0, step2Idx).trim() : firstLine;
  // Giữ phần định hướng ban đầu gọn dưới 220 ký tự, không cắt ngang giữa $...$ hoặc \command{...}
  if (clipped.length <= 220) return clipped;
  let cut = 219;
  // Nếu cắt rơi vào giữa chuỗi lệnh TeX hoặc nhóm ngoặc/công thức $...$, lùi về trước công thức đang mở
  let inDollar = false;
  let lastDollarStart = -1;
  let braceDepth = 0;
  let lastBraceStart = -1;
  for (let i = 0; i < cut; i++) {
    const ch = clipped[i];
    const escaped = i > 0 && clipped[i - 1] === "\\";
    if (ch === "$" && !escaped) {
      if (!inDollar) {
        inDollar = true;
        lastDollarStart = i;
      } else {
        inDollar = false;
      }
    } else if (ch === "{" && !escaped) {
      if (braceDepth === 0) lastBraceStart = i;
      braceDepth += 1;
    } else if (ch === "}" && !escaped && braceDepth > 0) {
      braceDepth -= 1;
    }
  }
  if (inDollar && lastDollarStart > 40) {
    cut = lastDollarStart;
  } else if (braceDepth > 0 && lastBraceStart > 40) {
    // Lùi về trước dấu \ mở lệnh TeX chứa ngoặc đang mở (vd \overrightarrow{...})
    let back = lastBraceStart - 1;
    while (back > 0 && /[A-Za-z]/.test(clipped[back]!)) back -= 1;
    cut = clipped[back] === "\\" && back > 30 ? back : lastBraceStart;
  }
  // Không cắt dở tên lệnh \cmd ở cuối
  const danglingCmd = /\\[A-Za-z]*$/.exec(clipped.slice(0, cut));
  if (danglingCmd && cut - danglingCmd[0].length > 30) {
    cut -= danglingCmd[0].length;
  }
  return `${clipped.slice(0, cut).trimEnd()}…`;
}

export function normalizeCasioAccessTier(
  raw: unknown,
  fallbackShowOnStorefront = false,
): CasioAccessTier {
  if (raw === "storefront" || raw === "free_member" || raw === "plus") return raw;
  return fallbackShowOnStorefront ? "storefront" : "free_member";
}

export function resolveDefaultCasioAccessTier(
  code: string,
  showOnStorefront: boolean,
): CasioAccessTier {
  const upper = String(code ?? "").trim().toUpperCase();
  if (STOREFRONT_CODE_SET.has(upper)) return "storefront";
  if (FREE_MEMBER_CODE_SET.has(upper)) return "free_member";
  if (PLUS_CODE_SET.has(upper)) return "plus";
  return showOnStorefront ? "storefront" : "free_member";
}

export type CasioViewerRole = "guest" | "student_free" | "student_plus" | "teacher" | "owner";
export type CasioLockReason = "login_required" | "plus_required" | null;

/**
 * Ma trận phân quyền 3 tầng lũy tiến cho Kho Casio (Khách ⊂ HS Free ⊂ HS Plus/Lớp GV ⊂ GV/Admin).
 */
export function evaluateCasioSkillAccess(opts: {
  code: string;
  accessTier: CasioAccessTier;
  viewerRole: CasioViewerRole;
  enforcePlusLock: boolean;
  unlockedCodesToday?: ReadonlySet<string>;
}): { locked: boolean; lockReason: CasioLockReason; unlockedToday: boolean } {
  const { code, accessTier, viewerRole, enforcePlusLock, unlockedCodesToday } = opts;
  if (accessTier === "storefront") {
    return { locked: false, lockReason: null, unlockedToday: false };
  }
  if (accessTier === "free_member") {
    if (viewerRole === "guest") {
      return { locked: true, lockReason: "login_required", unlockedToday: false };
    }
    return { locked: false, lockReason: null, unlockedToday: false };
  }
  // accessTier === "plus"
  if (!enforcePlusLock || viewerRole === "student_plus" || viewerRole === "teacher" || viewerRole === "owner") {
    return { locked: false, lockReason: null, unlockedToday: false };
  }
  const upper = String(code ?? "").trim().toUpperCase();
  if (viewerRole === "student_free" && unlockedCodesToday?.has(upper)) {
    return { locked: false, lockReason: null, unlockedToday: true };
  }
  return { locked: true, lockReason: "plus_required", unlockedToday: false };
}

/** Parse chuỗi phím Casio JSON (tương thích bản KNTT 05df50a). */
export function parseCasioKeys(json: string): string[] {
  try {
    const parsed: unknown = JSON.parse(json || "[]");
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch { return []; }
}

export type DefaultCasioSkillSeed = {
  code: string;
  topic: string;
  badge: string;
  title: string;
  promptTex: string;
  steps580Tex: string;
  steps880Tex: string;
  keys580: string[];
  keys880: string[];
  expectedTex: string;
  tipTex: string;
  sortOrder: number;
};

/** 7 Bài tập nền bấm máy cốt lõi chuẩn SGK GDPT 2018 (tách rõ 2 chuyên đề Thống kê mẫu ghép nhóm). */
export const DEFAULT_CASIO_SKILL_SEEDS: ReadonlyArray<DefaultCasioSkillSeed> = [
  {
    code: "tk-trung-binh-phuong-sai",
    topic: "Thống kê 1 · Mẫu số liệu ghép nhóm",
    badge: "MENU 6 · 1-Variable",
    title: "Tính Số trung bình cộng, Phương sai & Độ lệch chuẩn",
    promptTex:
      "Cho bảng tần số ghép nhóm chiều cao (cm) gồm 3 nhóm $[150; 160)$ ($n_1=4$), $[160; 170)$ ($n_2=10$), $[170; 180)$ ($n_3=6$). Tính số trung bình $\\bar{x}$, phương sai $s^2$ và độ lệch chuẩn $s$.",
    steps580Tex:
      "Bước 1 (Bật cột tần số): SHIFT → MENU → ▼ → 3 (Thống kê) → 1 (Mở/On). Bước 2: MENU → 6 → 1 (1-Variable) → nhập giá trị đại diện $c_i = \\dfrac{a_i+b_i}{2}$ ($155, 165, 175$) vào cột $x$ và tần số $n_i$ ($4, 10, 6$) vào cột Freq → AC → OPTN → 2 (1-Variable Calc).",
    steps880Tex:
      "HOME → Statistics → 1-Variable → bấm TOOLS → Tần số bật (Frequency) → Mở (On) → nhập giá trị đại diện $c_i$ vào cột $x$ và tần số $n_i$ vào cột Freq → nhấn EXE xem các số đặc trưng.",
    keys580: ["shift", "menu", "cursor-down", "3", "1", "menu", "6", "1"],
    keys880: ["menu", "6", "1"],
    expectedTex:
      "$\\bar{x} = 166\\text{ cm}$, phương sai $s^2 = \\sigma_x^2 = 49$, độ lệch chuẩn $s = \\sigma_x = 7\\text{ cm}$.",
    tipTex:
      "Nhớ bật cột tần số trước khi nhập! Khi đọc kết quả theo SGK GDPT 2018, chọn dòng $\\sigma_x^2$ và $\\sigma_x$ (chia $n$ — không hiệu chỉnh), tránh nhầm với $s_x$ (chia $n-1$). Giá trị đại diện là $c_i = \\dfrac{a_i + b_i}{2}$.",
    sortOrder: 1,
  },
  {
    code: "tk-tu-phan-vi-mot-ghep-nhom",
    topic: "Thống kê 2 · Mẫu số liệu ghép nhóm",
    badge: "CALC · Công thức nội suy",
    title: "Tính Tứ phân vị $Q_1, Q_2, Q_3$, Khoảng $\\Delta_Q$ & Mốt $M_o$",
    promptTex:
      "Từ bảng ghép nhóm $[150; 160)$ ($n_1=4$), $[160; 170)$ ($n_2=10$), $[170; 180)$ ($n_3=6$) với cỡ mẫu $n=20$. Xác định nhóm chứa $Q_1, Q_2, Q_3$, tính $Q_1, Q_3$, khoảng tứ phân vị $\\Delta_Q = Q_3 - Q_1$ và mốt $M_o$.",
    steps580Tex:
      "Bước 1: Cộng nhanh tần số tích lũy ($4;\\; 14;\\; 20$) để tìm nhóm chứa $Q_k$ thỏa $C < \\dfrac{kn}{4} \\le C + n_m$. Bước 2: Ở chế độ tính thường (MENU → 1), nhập biểu thức $A + \\dfrac{B - C}{D}(E - A)$ rồi bấm CALC nhập $A = u_m$, $B = \\dfrac{kn}{4}$, $C = \\text{tần số tích lũy trước}$, $D = n_m$, $E = u_{m+1}$ để ra kết quả trong 10 giây.",
    steps880Tex:
      "HOME → Calculate → cộng nhanh tần số tích lũy xác định nhóm chứa $Q_k$ → nhập biểu thức $Q_k = u_m + \\dfrac{\\frac{kn}{4} - C}{n_m}(u_{m+1} - u_m)$ (hoặc dùng biến A, B, C, D và CALC) → nhấn EXE nhận ngay $Q_1, Q_2, Q_3$ và lấy $\\Delta_Q = Q_3 - Q_1$.",
    keys580: ["menu", "1", "fraction"],
    keys880: ["menu", "1", "fraction"],
    expectedTex:
      "Nhóm $[160; 170)$ chứa cả $Q_1, Q_2$: $Q_1 = 160 + \\dfrac{5 - 4}{10}\\cdot 10 = 161$; $Q_3 = 170 + \\dfrac{15 - 14}{6}\\cdot 10 = \\dfrac{515}{3} \\approx 171{,}67$; $\\Delta_Q \\approx 10{,}67$; $M_o = 160 + \\dfrac{10 - 4}{(10 - 4) + (10 - 6)}\\cdot 10 = 166$.",
    tipTex:
      "CẢNH BÁO QUAN TRỌNG: Tuyệt đối KHÔNG chép dòng Q1, Med, Q3 trong MENU 6 của máy cho bảng ghép nhóm vì máy tính theo mẫu rời rạc sẽ SAI! Luôn dùng công thức nội suy $Q_k = u_m + \\dfrac{\\frac{kn}{4} - C}{n_m}(u_{m+1} - u_m)$ kết hợp phím CALC.",
    sortOrder: 2,
  },
  {
    code: "he-phuong-trinh-menu-9",
    topic: "Đại số · Phương trình & Hệ PT",
    badge: "MENU 9 · Equation",
    title: "Giải nhanh hệ phương trình bậc nhất 2–3 ẩn",
    promptTex:
      "Giải hệ phương trình $\\begin{cases} 2x + 3y = 7 \\\\ x - y = 1 \\end{cases}$ và kiểm tra nghiệm $(x; y)$.",
    steps580Tex: "MENU → 9 → 1 → 2 → nhập lần lượt $2, 3, 7, 1, -1, 1$ → nhấn =",
    steps880Tex: "HOME → Equation → Hệ PT 2 ẩn → nhập hệ số $2, 3, 7, 1, -1, 1$ → nhấn EXE",
    keys580: ["menu", "9", "1", "2"],
    keys880: ["menu", "9", "1", "2"],
    expectedTex: "$x = 2,\\; y = 1$",
    tipTex: "Trong phòng thi trắc nghiệm, dùng MENU 9 giúp tránh nhầm dấu khi cộng đại số hoặc tìm hệ số đa thức.",
    sortOrder: 3,
  },
  {
    code: "table-gtln-gtnn-menu-8",
    topic: "Giải tích · Bảng giá trị Table",
    badge: "MENU 8 · Table",
    title: "Quét bảng Table tìm GTLN – GTNN của hàm số trên đoạn",
    promptTex:
      "Tìm giá trị lớn nhất và nhỏ nhất của hàm số $f(x) = x^3 - 3x + 1$ trên đoạn $[-2; 2]$ bằng bảng giá trị Table.",
    steps580Tex: "MENU → 8 → nhập $x^3 - 3x + 1$ → = → Start $= -2$, End $= 2$, Step $= 0{,}5$ → =",
    steps880Tex: "HOME → Table → nhập $f(x) = x^3 - 3x + 1$ → đặt miền $[-2; 2]$, bước $0{,}5$ → EXE",
    keys580: ["menu", "8", "input-x", "power", "3", "subtract", "3", "input-x", "add", "1", "equals"],
    keys880: ["menu", "8", "input-x", "power", "3", "subtract", "3", "input-x", "add", "1", "equals"],
    expectedTex:
      "$\\max_{[-2;2]} f(x) = 3$ (tại $x=-1$ hoặc $x=2$), $\\min_{[-2;2]} f(x) = -1$ (tại $x=1$ hoặc $x=-2$).",
    tipTex:
      "Mẹo chia bước nhảy: đặt $\\text{Step} = \\dfrac{\\text{End} - \\text{Start}}{20}$ để quét mượt toàn đoạn mà không tràn bộ nhớ bảng.",
    sortOrder: 4,
  },
  {
    code: "can-dao-ham-tich-phan",
    topic: "Giải tích · Căn thức, Đạo hàm & Tích phân",
    badge: "Tính biểu thức & Kiểm chứng",
    title: "Tính & kiểm chứng biểu thức Căn thức, Đạo hàm và Tích phân",
    promptTex:
      "Tính chính xác giá trị biểu thức $A = \\sqrt{3^2 + 4^2} + \\dfrac{15}{3}$ và đổi dạng phân số/thập phân bằng phím $S\\Leftrightarrow D$.",
    steps580Tex: "Bấm √ → 3 → x² → + → 4 → x² → → → + → a/b → 15 → ↓ → 3 → =",
    steps880Tex: "Bấm √ → 3 → x² → + → 4 → x² → → → + → phân số → 15 / 3 → EXE",
    keys580: ["sqrt", "3", "square", "add", "4", "square", "cursor-right", "add", "fraction", "1", "5", "cursor-down", "3", "equals"],
    keys880: ["sqrt", "3", "square", "add", "4", "square", "cursor-right", "add", "fraction", "1", "5", "cursor-down", "3", "equals"],
    expectedTex: "$A = 5 + 5 = 10$",
    tipTex:
      "Dùng phím $S\\Leftrightarrow D$ (580) hoặc FORMAT (880) để chuyển nhanh dạng căn thức/phân số sang thập phân; kiểm tra nguyên hàm bằng cách lấy đạo hàm tại $x = 2{,}1$ trừ hàm ban đầu.",
    sortOrder: 5,
  },
  {
    code: "vecto-oxyz-tich-co-huong",
    topic: "Hình học Oxyz · Vectơ",
    badge: "MENU 5 · Vector",
    title: "Tính tích có hướng Vectơ Oxyz tìm vectơ pháp tuyến",
    promptTex:
      "Cho hai vectơ $\\vec{a} = (1; 2; -1)$ và $\\vec{b} = (2; -1; 3)$. Dùng chế độ Vectơ (MENU 5) tính tích có hướng $[\\vec{a}, \\vec{b}]$.",
    steps580Tex:
      "MENU → 5 → 1 (Tạo VctA) → 3 (không gian 3 chiều) → nhập $(1; 2; -1)$ → OPTN → 1 → 2 (Tạo VctB) → nhập $(2; -1; 3)$ → AC → OPTN → 3 (VctA) → × → OPTN → 4 (VctB) → =",
    steps880Tex:
      "HOME → Vector → Define VctA (3D) & VctB (3D) → bấm TOOLS → Cross Product để tính tích có hướng → EXE.",
    keys580: ["menu", "5", "1", "3"],
    keys880: ["menu", "5", "1", "3"],
    expectedTex: "$[\\vec{a}, \\vec{b}] = (5; -5; -5)$",
    tipTex:
      "Kiểm tra nhanh vectơ pháp tuyến mặt phẳng $(ABC)$ bằng tích có hướng $[\\overrightarrow{AB}, \\overrightarrow{AC}]$ và tính khoảng cách/thể tích khối chóp bằng tích hỗn tạp.",
    sortOrder: 6,
  },
  {
    code: "mu-logarit-calc",
    topic: "Đại số · Mũ – Logarit",
    badge: "log□ · ln · CALC",
    title: "Rút gọn & tính giá trị biểu thức Mũ – Logarit bằng phím CALC",
    promptTex: "Tính nhanh giá trị $P = \\log_2 8 + \\log_3 81$ và rút gọn dạng chuẩn.",
    steps580Tex: "Bấm $\\log_\\square\\square$ → 2 → → → 8 → → → + → $\\log_\\square\\square$ → 3 → → → 81 → =",
    steps880Tex: "Bấm $\\log_\\square\\square$ → 2 → → → 8 → → → + → $\\log_\\square\\square$ → 3 → → → 81 → EXE",
    keys580: ["logn", "2", "cursor-right", "8", "cursor-right", "add", "logn", "3", "cursor-right", "8", "1", "equals"],
    keys880: ["logn", "2", "cursor-right", "8", "cursor-right", "add", "logn", "3", "cursor-right", "8", "1", "equals"],
    expectedTex: "$P = 3 + 4 = 7$",
    tipTex:
      "Với câu rút gọn biểu thức chứa ẩn $a, b > 0$, bấm CALC gán số thử (vd $a = 2{,}3,\\; b = 3{,}7$) cho đề bài rồi trừ từng đáp án A, B, C, D — đáp án cho kết quả $0$ là đúng.",
    sortOrder: 7,
  },
];

export function normalizeCasioSkillCode(raw: string): string {
  return String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function parseCasioSkillCodes(raw: string | ReadonlyArray<string> | null | undefined): string[] {
  if (!raw) return [];
  let list: unknown[];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (!Array.isArray(parsed)) return [];
      list = parsed;
    } catch {
      return [];
    }
  } else {
    return [];
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    if (typeof item !== "string") continue;
    const clean = normalizeCasioSkillCode(item);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export function serializeCasioSkillCodes(codes: ReadonlyArray<string>): string {
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of codes) {
    const norm = normalizeCasioSkillCode(item);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      clean.push(norm);
    }
  }
  return JSON.stringify(clean.slice(0, 20));
}

function tableExists(sqlite: SqliteLike, tableName: string): boolean {
  const row = sqlite
    .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1")
    .get(tableName) as { name?: string } | null;
  return Boolean(row?.name);
}

function recordMigrationIfNeeded(sqlite: SqliteLike, drizzleDir: string, tag: string = MIGRATION_0072_TAG): boolean {
  if (!tableExists(sqlite, "__drizzle_migrations")) return false;
  const sqlPath = join(drizzleDir, `${tag}.sql`);
  const journalPath = join(drizzleDir, "meta", "_journal.json");
  if (!existsSync(sqlPath) || !existsSync(journalPath)) return false;
  const sqlText = readFileSync(sqlPath, "utf8");
  const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
    entries?: Array<{ tag?: string; when?: number }>;
  };
  const entry = journal.entries?.find((e) => e.tag === tag);
  if (!entry || typeof entry.when !== "number") return false;
  const hash = createHash("sha256").update(sqlText).digest("hex");
  const existing = sqlite
    .query("SELECT hash FROM `__drizzle_migrations` WHERE hash = ? LIMIT 1")
    .get(hash) as { hash?: string } | null;
  if (existing?.hash) return false;
  sqlite
    .prepare("INSERT INTO `__drizzle_migrations` (hash, created_at) VALUES (?, ?)")
    .run(hash, entry.when);
  return true;
}

/**
 * Migration idempotent lúc khởi động server cho bảng `casio_skills` và cột `bank_questions.casio_skill_codes`.
 * An toàn 100% với production SQLite: kiểm tra PRAGMA table_info trước khi ALTER TABLE, chỉ seed khi bảng trống.
 */
export function ensureCasioSkillsMigration(sqlite: SqliteLike, drizzleDir?: string): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS \`casio_skills\` (
      \`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
      \`code\` text NOT NULL UNIQUE,
      \`topic\` text DEFAULT '' NOT NULL,
      \`badge\` text DEFAULT '' NOT NULL,
      \`title\` text NOT NULL,
      \`anchor_question_id\` integer,
      \`prompt_tex\` text DEFAULT '' NOT NULL,
      \`steps_580_tex\` text DEFAULT '' NOT NULL,
      \`steps_880_tex\` text DEFAULT '' NOT NULL,
      \`keys_580_json\` text DEFAULT '[]' NOT NULL,
      \`keys_880_json\` text DEFAULT '[]' NOT NULL,
      \`expected_tex\` text DEFAULT '' NOT NULL,
      \`tip_tex\` text DEFAULT '' NOT NULL,
      \`video_id\` integer,
      \`show_on_storefront\` integer DEFAULT 0 NOT NULL,
      \`sort_order\` integer DEFAULT 0 NOT NULL,
      \`created_by_teacher_id\` integer,
      \`updated_at\` integer NOT NULL
    )
  `);

  if (tableExists(sqlite, "bank_questions")) {
    const cols = sqlite.query("PRAGMA table_info(`bank_questions`)").all() as Array<{ name?: string }>;
    if (!cols.some((c) => c.name === "casio_skill_codes")) {
      try {
        sqlite.exec("ALTER TABLE `bank_questions` ADD COLUMN `casio_skill_codes` text DEFAULT '[]' NOT NULL");
      } catch (err) {
        if (!(err instanceof Error && /duplicate column name/i.test(err.message))) {
          throw err;
        }
      }
    }
  }


  // ===== Hợp nhất 0073 KNTT: bổ sung mọi cột còn thiếu (PRAGMA trước ALTER) =====
  const addCol = (table: string, col: string, ddl: string) => {
    if (!tableExists(sqlite, table)) return;
    const cols = sqlite.query(`PRAGMA table_info(\`${table}\`)`).all() as Array<{ name?: string }>;
    if (cols.some((c) => c.name === col)) return;
    try { sqlite.exec(`ALTER TABLE \`${table}\` ADD COLUMN ${ddl}`); }
    catch (err) { if (!(err instanceof Error && /duplicate column name/i.test(err.message))) throw err; }
  };
  for (const [col, ddl] of [
    ["has_casio_guide", "`has_casio_guide` integer DEFAULT 0 NOT NULL"],
    ["casio_skill_code", "`casio_skill_code` text"],
    ["storefront_featured", "`storefront_featured` integer DEFAULT 0 NOT NULL"],
    ["certainty_level", "`certainty_level` text"],
    ["disclaimer_short", "`disclaimer_short` text DEFAULT '' NOT NULL"],
    ["disclaimer_tex", "`disclaimer_tex` text DEFAULT '' NOT NULL"],
    ["external_code", "`external_code` text"],
  ] as const) addCol("bank_questions", col, ddl);
  for (const [col, ddl] of [
    ["code", "`code` text DEFAULT '' NOT NULL"],
    ["skill_code", "`skill_code` text DEFAULT '' NOT NULL"],
    ["slug", "`slug` text DEFAULT '' NOT NULL"],
    ["topic", "`topic` text DEFAULT '' NOT NULL"],
    ["badge", "`badge` text DEFAULT '' NOT NULL"],
    ["grade", "`grade` integer DEFAULT 0 NOT NULL"],
    ["chapter_title", "`chapter_title` text DEFAULT '' NOT NULL"],
    ["lesson_title", "`lesson_title` text DEFAULT '' NOT NULL"],
    ["showcase_model", "`showcase_model` text DEFAULT '580' NOT NULL"],
    ["certainty_level", "`certainty_level` text DEFAULT 'exact' NOT NULL"],
    ["disclaimer_short", "`disclaimer_short` text DEFAULT '' NOT NULL"],
    ["disclaimer_tex", "`disclaimer_tex` text DEFAULT '' NOT NULL"],
    ["anchor_question_id", "`anchor_question_id` integer"],
    ["prompt_tex", "`prompt_tex` text DEFAULT '' NOT NULL"],
    ["steps_580_tex", "`steps_580_tex` text DEFAULT '' NOT NULL"],
    ["steps_880_tex", "`steps_880_tex` text DEFAULT '' NOT NULL"],
    ["steps580_tex", "`steps580_tex` text DEFAULT '' NOT NULL"],
    ["steps880_tex", "`steps880_tex` text DEFAULT '' NOT NULL"],
    ["keys_580_json", "`keys_580_json` text DEFAULT '[]' NOT NULL"],
    ["keys_880_json", "`keys_880_json` text DEFAULT '[]' NOT NULL"],
    ["keys580_json", "`keys580_json` text DEFAULT '[]' NOT NULL"],
    ["keys880_json", "`keys880_json` text DEFAULT '[]' NOT NULL"],
    ["expected_tex", "`expected_tex` text DEFAULT '' NOT NULL"],
    ["tip_tex", "`tip_tex` text DEFAULT '' NOT NULL"],
    ["video_id", "`video_id` integer"],
    ["video_url", "`video_url` text DEFAULT '' NOT NULL"],
    ["drive_file_id", "`drive_file_id` text DEFAULT '' NOT NULL"],
    ["drive_view_url", "`drive_view_url` text DEFAULT '' NOT NULL"],
    ["duration_sec", "`duration_sec` real DEFAULT 0 NOT NULL"],
    ["sample_question_external_code", "`sample_question_external_code` text DEFAULT '' NOT NULL"],
    ["sample_bank_question_id", "`sample_bank_question_id` integer"],
    ["is_active", "`is_active` integer DEFAULT 1 NOT NULL"],
    ["show_on_storefront", "`show_on_storefront` integer DEFAULT 0 NOT NULL"],
    ["storefront_featured", "`storefront_featured` integer DEFAULT 0 NOT NULL"],
    ["calculators_json", "`calculators_json` text DEFAULT '{}' NOT NULL"],
    ["created_by_teacher_id", "`created_by_teacher_id` integer"],
    ["created_at", "`created_at` integer DEFAULT 0 NOT NULL"],
  ] as const) addCol("casio_skills", col, ddl);

  const preCols = sqlite.query("PRAGMA table_info(`casio_skills`)").all() as Array<{ name?: string }>;
  const hadAccessTierCol = preCols.some((c) => c.name === "access_tier");
  addCol("casio_skills", "access_tier", "`access_tier` text DEFAULT 'free_member' NOT NULL");
  addCol("casio_skills", "chapter_number", "`chapter_number` integer");

  // Đồng bộ cột gương hai chiều, chỉ điền chỗ trống, không ghi đè dữ liệu thật.
  sqlite.exec("UPDATE `casio_skills` SET `code` = `skill_code` WHERE (`code` IS NULL OR `code` = '') AND `skill_code` <> ''");
  sqlite.exec("UPDATE `casio_skills` SET `skill_code` = `code` WHERE (`skill_code` IS NULL OR `skill_code` = '') AND `code` <> ''");
  sqlite.exec("UPDATE `casio_skills` SET `show_on_storefront` = 1 WHERE `storefront_featured` = 1 AND `show_on_storefront` = 0");
  sqlite.exec("UPDATE `casio_skills` SET `storefront_featured` = 1 WHERE `show_on_storefront` = 1 AND `storefront_featured` = 0");
  sqlite.exec("UPDATE `casio_skills` SET `steps_580_tex` = `steps580_tex` WHERE `steps_580_tex` = '' AND `steps580_tex` <> ''");
  sqlite.exec("UPDATE `casio_skills` SET `steps_880_tex` = `steps880_tex` WHERE `steps_880_tex` = '' AND `steps880_tex` <> ''");
  sqlite.exec("UPDATE `casio_skills` SET `steps580_tex` = `steps_580_tex` WHERE `steps580_tex` = '' AND `steps_580_tex` <> ''");
  sqlite.exec("UPDATE `casio_skills` SET `steps880_tex` = `steps_880_tex` WHERE `steps880_tex` = '' AND `steps_880_tex` <> ''");
  sqlite.exec("UPDATE `casio_skills` SET `keys_580_json` = `keys580_json` WHERE `keys_580_json` IN ('', '[]') AND `keys580_json` NOT IN ('', '[]')");
  sqlite.exec("UPDATE `casio_skills` SET `keys_880_json` = `keys880_json` WHERE `keys_880_json` IN ('', '[]') AND `keys880_json` NOT IN ('', '[]')");
  sqlite.exec("UPDATE `casio_skills` SET `keys580_json` = `keys_580_json` WHERE `keys580_json` IN ('', '[]') AND `keys_580_json` NOT IN ('', '[]')");
  sqlite.exec("UPDATE `casio_skills` SET `keys880_json` = `keys_880_json` WHERE `keys880_json` IN ('', '[]') AND `keys_880_json` NOT IN ('', '[]')");

  // Phân bổ tầng 3 mức mặc định cho 23 chuyên đề song ánh V3 khi cột access_tier vừa được khởi tạo
  // (không ghi đè lại nếu Admin đã tự tay thay đổi sau này).
  if (!hadAccessTierCol) {
    const qList = (arr: ReadonlyArray<string>) => arr.map((c) => `'${c}'`).join(", ");
    sqlite.exec(
      `UPDATE \`casio_skills\` SET \`access_tier\` = 'storefront', \`show_on_storefront\` = 1, \`storefront_featured\` = 1 WHERE UPPER(\`code\`) IN (${qList(DEFAULT_CASIO_STOREFRONT_CODES)}) OR UPPER(\`skill_code\`) IN (${qList(DEFAULT_CASIO_STOREFRONT_CODES)})`,
    );
    sqlite.exec(
      `UPDATE \`casio_skills\` SET \`access_tier\` = 'free_member', \`show_on_storefront\` = 0, \`storefront_featured\` = 0 WHERE UPPER(\`code\`) IN (${qList(DEFAULT_CASIO_FREE_MEMBER_CODES)}) OR UPPER(\`skill_code\`) IN (${qList(DEFAULT_CASIO_FREE_MEMBER_CODES)})`,
    );
    sqlite.exec(
      `UPDATE \`casio_skills\` SET \`access_tier\` = 'plus', \`show_on_storefront\` = 0, \`storefront_featured\` = 0 WHERE UPPER(\`code\`) IN (${qList(DEFAULT_CASIO_PLUS_CODES)}) OR UPPER(\`skill_code\`) IN (${qList(DEFAULT_CASIO_PLUS_CODES)})`,
    );
    sqlite.exec(
      `UPDATE \`casio_skills\` SET \`access_tier\` = 'storefront' WHERE \`access_tier\` = 'free_member' AND (\`show_on_storefront\` = 1 OR \`storefront_featured\` = 1) AND UPPER(\`code\`) NOT IN (${qList([...DEFAULT_CASIO_FREE_MEMBER_CODES, ...DEFAULT_CASIO_PLUS_CODES])})`,
    );
  }

  // Bổ sung grade / chapter_number còn thiếu theo mã bài & tiêu đề chương
  try {
    const metaRows = sqlite
      .query("SELECT id, code, skill_code, grade, chapter_number, chapter_title, topic, title FROM `casio_skills`")
      .all() as Array<{
      id: number;
      code: string;
      skill_code: string;
      grade: number | null;
      chapter_number: number | null;
      chapter_title: string;
      topic: string;
      title: string;
    }>;
    const updGrade = sqlite.prepare("UPDATE `casio_skills` SET `grade` = ? WHERE `id` = ?");
    const updChap = sqlite.prepare("UPDATE `casio_skills` SET `chapter_number` = ? WHERE `id` = ?");
    for (const r of metaRows) {
      if (!r.grade || r.grade === 0) {
        const inferredG = inferCasioGradeFromMeta({
          grade: r.grade,
          code: r.code || r.skill_code,
          topic: r.topic,
          chapterTitle: r.chapter_title,
          title: r.title,
        });
        if (inferredG > 0) updGrade.run(inferredG, r.id);
      }
      if (r.chapter_number === null || r.chapter_number === undefined) {
        const inferredC = inferCasioChapterNumber({
          chapterNumber: r.chapter_number,
          chapterTitle: r.chapter_title,
          topic: r.topic,
        });
        if (inferredC !== null) updChap.run(inferredC, r.id);
      }
    }
  } catch {
    // An toàn với mọi schema test cô lập
  }

  sqlite.exec("CREATE UNIQUE INDEX IF NOT EXISTS `casio_skills_skill_code_unique` ON `casio_skills` (`skill_code`)");
  sqlite.exec("CREATE UNIQUE INDEX IF NOT EXISTS `bank_questions_external_code_unique` ON `bank_questions` (`external_code`)");
  sqlite.exec("CREATE INDEX IF NOT EXISTS `bank_questions_casio_skill_code_idx` ON `bank_questions` (`casio_skill_code`)");
  sqlite.exec("CREATE INDEX IF NOT EXISTS `casio_skills_storefront_idx` ON `casio_skills` (`show_on_storefront`, `sort_order`)");
  sqlite.exec("CREATE INDEX IF NOT EXISTS `casio_skills_tier_grade_idx` ON `casio_skills` (`access_tier`, `grade`, `sort_order`)");

  // Chỉ seed 7 Bài tập nền SGK cốt lõi khi bảng casio_skills đang hoàn toàn trống
  const rowCount = sqlite.query("SELECT COUNT(*) AS c FROM `casio_skills`").get() as { c?: number } | null;
  if ((rowCount?.c ?? 0) === 0) {
    const now = Date.now();
    const stmt = sqlite.prepare(`
      INSERT OR IGNORE INTO \`casio_skills\` (
        code, skill_code, topic, badge, title, anchor_question_id, prompt_tex,
        steps_580_tex, steps_880_tex, keys_580_json, keys_880_json,
        expected_tex, tip_tex, video_id, show_on_storefront, sort_order,
        created_by_teacher_id, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const s of DEFAULT_CASIO_SKILL_SEEDS) {
      stmt.run(
        s.code,
        s.code,
        s.topic,
        s.badge,
        s.title,
        null,
        s.promptTex,
        s.steps580Tex,
        s.steps880Tex,
        JSON.stringify(s.keys580),
        JSON.stringify(s.keys880),
        s.expectedTex,
        s.tipTex,
        null,
        1,
        s.sortOrder,
        0,
        now,
      );
    }
  }

  if (drizzleDir) {
    recordMigrationIfNeeded(sqlite, drizzleDir, MIGRATION_0072_TAG);
    recordMigrationIfNeeded(sqlite, drizzleDir, MIGRATION_0073_TAG);
    recordMigrationIfNeeded(sqlite, drizzleDir, MIGRATION_0074_TAG);
  }
}

const initializedCasioSkillDbs = new WeakSet<object>();

/**
 * Đảm bảo bảng casio_skills, cột bank_questions.casio_skill_codes và 7 seed SGK tồn tại
 * trên mọi instance Drizzle DB (kể cả unit test in-memory).
 */
export function ensureCasioSkillsSchema(db: unknown, drizzleDir?: string): void {
  if (!db || typeof db !== "object") return;
  if (initializedCasioSkillDbs.has(db)) return;
  initializedCasioSkillDbs.add(db);
  const d = db as {
    run?: (q: ReturnType<typeof sql>) => unknown;
    all?: <T = Record<string, unknown>>(q: ReturnType<typeof sql>) => T[];
    $client?: SqliteLike;
  };
  if (d.$client && typeof d.$client.exec === "function" && typeof d.$client.query === "function") {
    try {
      ensureCasioSkillsMigration(d.$client, drizzleDir);
      return;
    } catch {
      // Fallback sang drizzle run bên dưới
    }
  }
  if (typeof d.run !== "function" || typeof d.all !== "function") return;
  try {
    d.run(sql`
      CREATE TABLE IF NOT EXISTS casio_skills (
        id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
        code TEXT NOT NULL UNIQUE,
        topic TEXT NOT NULL DEFAULT '',
        badge TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL,
        anchor_question_id INTEGER,
        prompt_tex TEXT NOT NULL DEFAULT '',
        steps_580_tex TEXT NOT NULL DEFAULT '',
        steps_880_tex TEXT NOT NULL DEFAULT '',
        keys_580_json TEXT NOT NULL DEFAULT '[]',
        keys_880_json TEXT NOT NULL DEFAULT '[]',
        expected_tex TEXT NOT NULL DEFAULT '',
        tip_tex TEXT NOT NULL DEFAULT '',
        video_id INTEGER,
        show_on_storefront INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_by_teacher_id INTEGER,
        updated_at INTEGER NOT NULL
      )
    `);
    const cols = d.all<{ name?: string }>(sql`PRAGMA table_info(bank_questions)`) ?? [];
    if (cols.length > 0 && !cols.some((c) => c.name === "casio_skill_codes")) {
      try {
        d.run(sql`ALTER TABLE bank_questions ADD COLUMN casio_skill_codes TEXT NOT NULL DEFAULT '[]'`);
      } catch {
        // ignore duplicate column
      }
    }
    const cntRows = d.all<{ c?: number }>(sql`SELECT COUNT(*) AS c FROM casio_skills`) ?? [];
    if ((cntRows[0]?.c ?? 0) === 0) {
      const now = Date.now();
      for (const s of DEFAULT_CASIO_SKILL_SEEDS) {
        d.run(sql`
          INSERT OR IGNORE INTO casio_skills (
            code, skill_code, topic, badge, title, anchor_question_id, prompt_tex,
            steps_580_tex, steps_880_tex, keys_580_json, keys_880_json,
            expected_tex, tip_tex, video_id, show_on_storefront, sort_order,
            created_by_teacher_id, updated_at
          ) VALUES (
            ${s.code}, ${s.topic}, ${s.badge}, ${s.title}, ${null}, ${s.promptTex},
            ${s.steps580Tex}, ${s.steps880Tex}, ${JSON.stringify(s.keys580)}, ${JSON.stringify(s.keys880)},
            ${s.expectedTex}, ${s.tipTex}, ${null}, ${1}, ${s.sortOrder}, ${0}, ${now}
          )
        `);
      }
    }
  } catch {
    // Migration additive an toàn
  }
}
