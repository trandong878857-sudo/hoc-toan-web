import { z } from "./standalone/shim";
import { normalizeCasioSkillCode } from "./casioSkillsService";

/**
 * Whitelist mã phím hợp lệ duy nhất của bridge.js (khớp 100% với VALID_BITEX_KEYS
 * trong client/src/CasioDrawer.tsx). Mọi mảng keys580 / keys880 do AI sinh ra BẮT BUỘC
 * đi qua sanitizeBridgeKeys() để đèn dẫn sáng trên máy ảo luôn hoạt động 100%, không bịa nút.
 */
export const VALID_BRIDGE_KEY_LIST = [
  "on", "menu", "shift", "optn",
  "cursor-up", "cursor-down", "cursor-left", "cursor-right",
  "clear", "delete", "equals",
  "add", "subtract", "multiply", "divide",
  "dot", "times10", "open-paren", "close-paren",
  "fraction", "sqrt", "square", "power", "logn",
  "sin", "cos", "tan", "ans", "input-x", "toggle-exact",
  "negative", "ln", "log", "reciprocal",
  "asin", "acos", "atan", "abs",
  "mixed-number", "nthroot", "pi", "exp",
  "percent", "comma", "toggle-insertion", "approx",
  "0", "1", "2", "3", "4", "5", "6", "7", "8", "9",
] as const;

export const VALID_BRIDGE_KEYS: ReadonlySet<string> = new Set(VALID_BRIDGE_KEY_LIST);

const KEY_ALIAS_MAP: Record<string, string> = {
  // Ánh xạ tên phím thật trên thân máy fx-580VN X & fx-880BTG sang mã bridge.js
  home: "menu",
  setup: "menu",
  tools: "optn",
  catalog: "optn",
  option: "optn",
  exe: "equals",
  enter: "equals",
  "=": "equals",
  format: "toggle-exact",
  "s<=>d": "toggle-exact",
  "s-d": "toggle-exact",
  sd: "toggle-exact",
  ac: "clear",
  del: "delete",
  backspace: "delete",
  "+": "add",
  plus: "add",
  "-": "subtract",
  minus: "subtract",
  "−": "subtract",
  "*": "multiply",
  "×": "multiply",
  mul: "multiply",
  "/": "divide",
  "÷": "divide",
  div: "divide",
  ".": "dot",
  decimal: "dot",
  ",": "comma",
  "(": "open-paren",
  ")": "close-paren",
  up: "cursor-up",
  "▲": "cursor-up",
  "↑": "cursor-up",
  down: "cursor-down",
  "▼": "cursor-down",
  "↓": "cursor-down",
  left: "cursor-left",
  "◀": "cursor-left",
  "←": "cursor-left",
  right: "cursor-right",
  "▶": "cursor-right",
  "→": "cursor-right",
  "x^2": "square",
  "x²": "square",
  x2: "square",
  "^": "power",
  "x^": "power",
  "a/b": "fraction",
  frac: "fraction",
  "√": "sqrt",
  "(-)": "negative",
  neg: "negative",
  "x-var": "input-x",
  "var-x": "input-x",
  "alpha-x": "input-x",
  "x10": "times10",
  "x10^x": "times10",
  "×10^x": "times10",
  "log_a": "logn",
  "logn": "logn",
  "1/x": "reciprocal",
  "x^-1": "reciprocal",
  "π": "pi",
  "%": "percent",
  "≈": "approx",
};

/**
 * Chuẩn hóa và lọc chặt danh sách mã phím qua whitelist bridge.js.
 * Mọi mã phím AI bịa đặt (vd "calc", "solve", "sto", "alpha", "a", "b", "mode"...) đều bị loại sạch.
 */
export function sanitizeBridgeKeys(raw: unknown, maxLen = 40): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string" && typeof item !== "number") continue;
    const token = String(item).trim().toLowerCase();
    if (!token) continue;
    const mapped = KEY_ALIAS_MAP[token] ?? token;
    if (VALID_BRIDGE_KEYS.has(mapped)) {
      out.push(mapped);
      if (out.length >= maxLen) break;
    }
  }
  return out;
}

/**
 * Bộ từ điển sơ đồ MENU & phím thật khóa chặt cho AI (chống AI bịa nút bấm
 * giữa fx-580VN X, fx-880BTG và chuẩn SGK Kết nối tri thức GDPT 2018).
 */
export const CASIO_EMULATOR_SCHEMA_PROMPT = `BỘ TỪ ĐIỂN SƠ ĐỒ MENU & PHÍM THẬT CỦA 2 MÁY TÍNH CASIO ẢO (BẮT BUỘC TUÂN THỦ TUYỆT ĐỐI — KHÔNG ĐƯỢC BỊA NÚT):

1. MÁY CASIO fx-580VN X:
   - Cài đặt SETUP (bấm SHIFT -> MENU):
     * Trang 1: [1: Nhập/Xuất, 2: Đơn vị góc (1: Độ/Deg, 2: Radian/Rad), 3: Định dạng số, 4: Ký hiệu kỹ thuật].
     * Bấm mũi tên xuống ▼ (cursor-down) sang Trang 2: [1: Kết quả phân số, 2: Số phức, 3: Thống kê (hỏi Bật tần số Frequency? -> 1: Mở/On, 2: Tắt/Off), 4: PT/Hệ PT].
   - Các chế độ chính từ phím MENU:
     * MENU 1: Tính toán thường (Calculate) — bấm biểu thức, căn thức, phân số, đạo hàm tại điểm (SHIFT + ∫), tích phân xác định, tổ hợp nCr / chỉnh hợp nPr, CALC thử đáp án, SHIFT+CALC (SOLVE).
     * MENU 2: Số phức (Complex).
     * MENU 4: Ma trận (Matrix).
     * MENU 5: Vectơ (Vector) -> 1..4 để tạo VctA..D (chọn 2 hoặc 3 chiều) -> phím OPTN gọi Tích vô hướng (Dot Product) hoặc nhân có hướng (×).
     * MENU 6: Thống kê (Statistics) -> 1 (1-Variable) -> nhập dữ liệu -> AC -> OPTN -> 2 (1-Variable Calc) để xem kết quả.
       LƯU Ý CHUẨN SGK KẾT NỐI TRI THỨC:
       - Độ lệch chuẩn mẫu KHÔNG hiệu chỉnh theo SGK GDPT 2018 là dòng $\\sigma_x$ (phương sai là $\\sigma_x^2$) trên Casio, TUYỆT ĐỐI KHÔNG đọc nhầm sang $s_x$ (chia $n-1$).
       - Với mẫu số liệu GHÉP NHÓM Lớp 11–12: nhập giá trị đại diện $c_i = \\dfrac{a_i+b_i}{2}$ ở cột $x$ và tần số $n_i$ ở cột Freq để tính $\\bar{x}, \\sigma_x^2, \\sigma_x$; TUYỆT ĐỐI KHÔNG chép $Q_1, \\text{Med}, Q_3$ từ màn hình MENU 6 (vì máy coi là dữ liệu rời rạc) mà phải xác định nhóm chứa tứ phân vị bằng tần số tích lũy rồi dùng MENU 1 / CALC bấm công thức nội suy SGK: $Q_k = u_m + \\dfrac{\\frac{kn}{4} - C}{n_m}(u_{m+1} - u_m)$.
     * MENU 8: Bảng giá trị (Table) — nhập $f(x)$, chọn Start, End, Step (mẹo $\\text{Step} = \\dfrac{\\text{End} - \\text{Start}}{20}$) để tìm GTLN–GTNN, cực trị, nghiệm, tiệm cận.
     * MENU 9: Phương trình / Hệ PT — [1: Hệ PT (2..4 ẩn), 2: Phương trình đa thức (bậc 2..4)].
     * MENU A (phím (-)): Bất phương trình bậc 2, 3, 4 (Inequality).
   - Phím chuyển phân số/thập phân: $S\\Leftrightarrow D$ (mã bridge "toggle-exact"). Phím kết quả: "=" (mã "equals").

2. MÁY CASIO fx-880BTG:
   - Dùng phím HOME (mã bridge "menu") chọn ứng dụng: Calculate, Statistics, Table, Equation, Inequality, Vector...
   - Phím TOOLS (mã bridge "optn") để bật/tắt Tần số (Tần số bật -> Mở) trong Statistics, hoặc gọi Dot Product / Cross Product trong Vector, hoặc cài đặt miền Table.
   - Phím FORMAT (mã bridge "toggle-exact") đổi phân số / số thập phân / căn thức.
   - Phím EXE (mã bridge "equals") để thực thi và xem kết quả.

3. DANH SÁCH DUY NHẤT CÁC MÃ PHÍM HỢP LỆ CHO keys580 VÀ keys880 (CHỈ ĐƯỢC DÙNG CÁC CHUỖI TRONG DANH SÁCH NÀY):
   ${VALID_BRIDGE_KEY_LIST.join(", ")}

4. QUY TẮC TRÌNH BÀY CÔNG THỨC TOÁN:
   - Mọi công thức, ký hiệu toán học (kể cả trong steps580Tex, steps880Tex, expectedTex, tipTex) PHẢI bọc chuẩn LaTeX bằng $...$ (ví dụ $\\bar{x}$, $\\sigma_x$, $Q_3$, $x^2 - 3x + 2 = 0$, $\\dfrac{a+b}{2}$). KHÔNG viết ký tự LaTeX trần ngoài dấu $.
   - Viết tiếng Việt tự nhiên, ngắn gọn, dễ hiểu cho học sinh THPT; không nói lời mở đầu thừa.`;

export const casioAiDraftSchema = z.object({
  code: z.string().trim().min(2).max(64),
  topic: z.string().trim().min(2).max(120),
  badge: z.string().trim().max(60),
  title: z.string().trim().min(2).max(200),
  steps580Tex: z.string().trim().min(4).max(8000),
  steps880Tex: z.string().trim().min(4).max(8000),
  keys580: z.array(z.string()).max(50),
  keys880: z.array(z.string()).max(50),
  expectedTex: z.string().trim().max(2000),
  tipTex: z.string().trim().max(4000),
});

export type CasioAiDraft = z.infer<typeof casioAiDraftSchema>;

export function buildCasioAiAuthorPrompt(input: {
  promptTex: string;
  answerTex?: string;
  explanationTex?: string;
  grade?: string;
  lesson?: string;
  blueprintHint?: string;
}): string {
  const gradeLine = input.grade ? `- Khối lớp: ${input.grade}` : "";
  const lessonLine = input.lesson ? `- Bài học SGK Kết nối tri thức: ${input.lesson}` : "";
  const hintLine = input.blueprintHint ? `- Gợi ý kỹ thuật bấm trọng tâm: ${input.blueprintHint}` : "";
  const answerLine = input.answerTex?.trim() ? `- Đáp án gốc: ${input.answerTex.trim()}` : "";
  const expLine = input.explanationTex?.trim()
    ? `- Lời giải tham khảo (rút gọn): ${input.explanationTex.trim().slice(0, 1200)}`
    : "";

  return `${CASIO_EMULATOR_SCHEMA_PROMPT}

NHIỆM VỤ:
Hãy soạn 01 Bài tập nền bấm máy Casio chuẩn xác cho CẢ HAI dòng máy fx-580VN X và fx-880BTG dựa trên câu hỏi Toán THPT sau:
${[gradeLine, lessonLine, hintLine].filter(Boolean).join("\n")}
- Đề bài (TeX):
${input.promptTex.trim()}
${[answerLine, expLine].filter(Boolean).join("\n")}

YÊU CẦU ĐẦU RA JSON:
- code: mã slug không dấu ngắn gọn (chữ thường, gạch ngang, tối đa 48 ký tự, vd "bpt-bac-hai-menu-a").
- topic: tên chuyên đề gọn gàng theo SGK Kết nối tri thức (vd "Toán 10 · Bất phương trình bậc hai").
- badge: nhãn thao tác ngắn trên máy (vd "MENU A · Inequality" hoặc "MENU 6 · Statistics").
- title: tiêu đề hành động ngắn gọn, rõ mục tiêu bấm máy (vd "Giải nhanh bất phương trình bậc hai một ẩn").
- steps580Tex: hướng dẫn từng bước bấm trên Casio fx-580VN X khớp số liệu của chính đề bài trên.
- steps880Tex: hướng dẫn từng bước bấm trên Casio fx-880BTG khớp số liệu của chính đề bài trên.
- keys580: mảng 4–18 mã phím đầu tiên quan trọng nhất để đèn dẫn phím trên fx-580VN X nhấp nháy đúng trình tự (CHỈ lấy từ danh sách mã phím hợp lệ).
- keys880: mảng 4–18 mã phím đầu tiên quan trọng nhất cho fx-880BTG (CHỈ lấy từ danh sách mã phím hợp lệ; dùng "menu" cho HOME, "optn" cho TOOLS, "toggle-exact" cho FORMAT, "equals" cho EXE).
- expectedTex: kết quả / đáp số đối chiếu ngắn gọn có bọc LaTeX $...$.
- tipTex: 1–2 câu mẹo tránh bẫy SGK Kết nối tri thức khi bấm máy dạng này (mọi công thức toán phải bọc $...$).`;
}

export function normalizeCasioAiDraft(
  raw: CasioAiDraft,
  fallback: { grade?: string; lesson?: string; suggestedCode?: string; suggestedBadge?: string },
): CasioAiDraft {
  const code =
    normalizeCasioSkillCode(raw.code) ||
    normalizeCasioSkillCode(fallback.suggestedCode ?? "") ||
    normalizeCasioSkillCode(raw.title) ||
    `casio-${Date.now()}`;
  const keys580 = sanitizeBridgeKeys(raw.keys580);
  const keys880 = sanitizeBridgeKeys(raw.keys880);
  return {
    code,
    topic: raw.topic.trim() || [fallback.grade, fallback.lesson].filter(Boolean).join(" · ") || "Kỹ thuật bấm máy Casio",
    badge: raw.badge.trim() || fallback.suggestedBadge || "Casio 580 / 880",
    title: raw.title.trim() || `Cách bấm máy: ${fallback.lesson || "Toán THPT"}`,
    steps580Tex: raw.steps580Tex.trim(),
    steps880Tex: raw.steps880Tex.trim() || raw.steps580Tex.trim(),
    keys580: keys580.length > 0 ? keys580 : (keys880.length > 0 ? keys880 : ["menu", "1"]),
    keys880: keys880.length > 0 ? keys880 : (keys580.length > 0 ? keys580 : ["menu", "1"]),
    expectedTex: raw.expectedTex.trim(),
    tipTex: raw.tipTex.trim(),
  };
}

// ===== KHUNG 17 NHÓM BÀI HỌC SGK KẾT NỐI TRI THỨC (LỚP 10–11–12) CÓ KỸ THUẬT CASIO THIẾT THỰC =====

export interface KnttCasioBlueprint {
  key: string;
  gradeNum: 10 | 11 | 12;
  suggestedCode: string;
  suggestedBadge: string;
  label: string;
  casioHint: string;
  /** Các cụm từ khóa (đã bỏ dấu) chỉ cần khớp 1 cụm trong tên bài học đúng khối */
  keywords: string[];
  /** Cụm từ loại trừ riêng cho blueprint này */
  excludeKeywords?: string[];
}

export const KNTT_CASIO_BLUEPRINTS: KnttCasioBlueprint[] = [
  // --- LỚP 10 (5 nhóm) ---
  {
    key: "k10-he-bpt-hai-an",
    gradeNum: 10,
    suggestedCode: "he-bpt-bac-nhat-hai-an-10",
    suggestedBadge: "MENU 9 · CALC thử điểm",
    label: "Hệ bất phương trình bậc nhất hai ẩn",
    casioHint: "Dùng MENU 9 giải giao điểm các đường biên miền nghiệm và CALC kiểm tra điểm thuộc miền nghiệm.",
    keywords: ["bat phuong trinh bac nhat hai an", "he bat phuong trinh bac nhat hai an"],
  },
  {
    key: "k10-he-thuc-luong-tam-giac",
    gradeNum: 10,
    suggestedCode: "he-thuc-luong-tam-giac-10",
    suggestedBadge: "MENU 1 · Độ/Deg · cos/sin",
    label: "Hệ thức lượng trong tam giác",
    casioHint: "Kiểm tra đơn vị góc Độ (SHIFT → MENU → 2 → 1), bấm định lí cosin, định lí sin và công thức Heron.",
    keywords: ["he thuc luong trong tam giac", "gia tri luong giac cua mot goc tu 0"],
  },
  {
    key: "k10-bpt-bac-hai",
    gradeNum: 10,
    suggestedCode: "bpt-bac-hai-menu-a-10",
    suggestedBadge: "MENU A · Inequality",
    label: "Dấu tam thức bậc hai & Bất phương trình bậc hai",
    casioHint: "Dùng MENU A (580) hoặc HOME → Inequality (880) để giải nhanh BPT bậc hai, hoặc MENU 9 → 2 → 2 tìm nghiệm xét dấu.",
    keywords: ["dau cua tam thuc bac hai", "tam thuc bac hai", "bat phuong trinh bac hai", "phuong trinh quy ve phuong trinh bac hai"],
  },
  {
    key: "k10-to-hop-xac-suat",
    gradeNum: 10,
    suggestedCode: "to-hop-chinh-hop-ncr-npr-10",
    suggestedBadge: "nCr · nPr · x!",
    label: "Hoán vị, Chỉnh hợp, Tổ hợp & Nhị thức Newton",
    casioHint: "Dùng phím tổ hợp nCr (SHIFT + ÷), chỉnh hợp nPr (SHIFT + ×) và giai thừa x! để tính nhanh bài toán đếm & xác suất cổ điển.",
    keywords: ["hoan vi", "chinh hop", "to hop", "nhi thuc newton", "tinh xac suat theo dinh nghia co dien"],
  },
  {
    key: "k10-thong-ke-khong-ghep-nhom",
    gradeNum: 10,
    suggestedCode: "thong-ke-khong-ghep-nhom-10",
    suggestedBadge: "MENU 6 · Statistics",
    label: "Số đặc trưng mẫu số liệu không ghép nhóm",
    casioHint: "Dùng MENU 6 → 1 (1-Variable) đọc số trung bình, trung vị, tứ phân vị và độ lệch chuẩn $\\sigma_x$ (không hiệu chỉnh theo SGK).",
    keywords: ["so dac trung do xu the trung tam", "so dac trung do do phan tan", "mau so lieu khong ghep nhom"],
    excludeKeywords: ["ghep nhom"],
  },

  // --- LỚP 11 (6 nhóm) ---
  {
    key: "k11-luong-giac",
    gradeNum: 11,
    suggestedCode: "luong-giac-rad-calc-11",
    suggestedBadge: "SHIFT MENU 2 · Rad · CALC",
    label: "Giá trị lượng giác & Phương trình lượng giác",
    casioHint: "Đổi đơn vị Radian (SHIFT → MENU → 2 → 2), tính giá trị lượng giác, bấm arcsin/arccos/arctan và CALC thử nghiệm PT lượng giác.",
    keywords: ["gia tri luong giac cua goc luong giac", "cong thuc luong giac", "phuong trinh luong giac co ban", "ham so luong giac"],
  },
  {
    key: "k11-csc-csn",
    gradeNum: 11,
    suggestedCode: "cap-so-cong-cap-so-nhan-11",
    suggestedBadge: "Ans · Tổng Σ · Table",
    label: "Cấp số cộng & Cấp số nhân",
    casioHint: "Dùng phím Ans truy hồi số hạng, phím tổng $\\sum$ hoặc MENU 8 (Table) để kiểm tra nhanh $u_n$ và tổng $S_n$.",
    keywords: ["cap so cong", "cap so nhan", "day so"],
  },
  {
    key: "k11-thong-ke-ghep-nhom",
    gradeNum: 11,
    suggestedCode: "tk-tu-phan-vi-mot-ghep-nhom",
    suggestedBadge: "CALC · Công thức nội suy SGK",
    label: "Số trung bình, Trung vị, Tứ phân vị & Mốt ghép nhóm",
    casioHint: "Tính số trung bình bằng MENU 6 (bật Freq), riêng $Q_1, M_e, Q_3, M_o$ của bảng ghép nhóm KHÔNG chép MENU 6 mà bấm công thức nội suy SGK bằng MENU 1 / CALC.",
    keywords: ["mau so lieu ghep nhom", "cac so dac trung do xu the trung tam cua mau so lieu ghep nhom"],
  },
  {
    key: "k11-gioi-han",
    gradeNum: 11,
    suggestedCode: "gioi-han-calc-11",
    suggestedBadge: "CALC · 10^9 / x0 ± 10^-6",
    label: "Giới hạn dãy số & Giới hạn hàm số",
    casioHint: "Nhập biểu thức và dùng CALC với $x = 10^9$ (khi $x \\to +\\infty$) hoặc $x_0 \\pm 10^{-6}$ (giới hạn một bên / tại điểm).",
    keywords: ["gioi han cua day so", "gioi han cua ham so", "ham so lien tuc"],
  },
  {
    key: "k11-mu-logarit",
    gradeNum: 11,
    suggestedCode: "mu-logarit-calc",
    suggestedBadge: "log□ · ln · CALC",
    label: "Lũy thừa, Lôgarit & PT – BPT mũ, lôgarit",
    casioHint: "Dùng phím $\\log_\\square\\square$, $\\ln$, lũy thừa $x^\\square$ và CALC thử nhanh nghiệm phương trình, bất phương trình mũ – lôgarit.",
    keywords: ["phep tinh luy thua", "phep tinh logarit", "ham so mu", "ham so logarit", "phuong trinh, bat phuong trinh mu"],
  },
  {
    key: "k11-dao-ham",
    gradeNum: 11,
    suggestedCode: "dao-ham-tai-diem-11",
    suggestedBadge: "SHIFT ∫ · d/dx",
    label: "Đạo hàm & Quy tắc tính đạo hàm",
    casioHint: "Dùng phím đạo hàm tại điểm $\\left.\\dfrac{d}{dx}\\right|_{x=x_0}$ để kiểm tra nhanh kết quả đạo hàm và hệ số góc tiếp tuyến.",
    keywords: ["dinh nghia va y nghia cua dao ham", "cac quy tac tinh dao ham", "dao ham cap hai"],
  },

  // --- LỚP 12 (6 nhóm) ---
  {
    key: "k12-cuc-tri-table-gtln-gtnn",
    gradeNum: 12,
    suggestedCode: "table-gtln-gtnn-menu-8",
    suggestedBadge: "MENU 8 · Table",
    label: "Tính đơn điệu, Cực trị & GTLN – GTNN của hàm số",
    casioHint: "Dùng MENU 8 (Table) quét GTLN–GTNN trên đoạn $[a;b]$ với $\\text{Step} = \\dfrac{b-a}{20}$, kết hợp MENU 9 giải $f'(x)=0$.",
    keywords: ["tinh don dieu va cuc tri", "gia tri lon nhat va gia tri nho nhat"],
  },
  {
    key: "k12-tiem-can",
    gradeNum: 12,
    suggestedCode: "tiem-can-calc-12",
    suggestedBadge: "CALC · ±10^9",
    label: "Đường tiệm cận của đồ thị hàm số",
    casioHint: "Dùng CALC tính giới hạn khi $x = \\pm 10^9$ (tiệm cận ngang / xiên) và $x = x_0 \\pm 10^{-6}$ tại nghiệm mẫu (tiệm cận đứng).",
    keywords: ["duong tiem can"],
  },
  {
    key: "k12-vecto-oxyz",
    gradeNum: 12,
    suggestedCode: "vecto-oxyz-tich-co-huong",
    suggestedBadge: "MENU 5 · Vector",
    label: "Vectơ & Hệ tọa độ trong không gian Oxyz",
    casioHint: "Dùng MENU 5 (580) hoặc HOME → Vector (880) nhập tọa độ 3 chiều, gọi OPTN / TOOLS tính tích vô hướng, tích có hướng và góc giữa 2 vectơ.",
    keywords: ["bieu thuc toa do cua cac phep toan vecto", "he truc toa do trong khong gian", "phuong trinh mat phang", "phuong trinh duong thang trong khong gian", "phuong trinh mat cau"],
  },
  {
    key: "k12-phuong-sai-ghep-nhom",
    gradeNum: 12,
    suggestedCode: "tk-trung-binh-phuong-sai",
    suggestedBadge: "MENU 6 · Freq On · σx",
    label: "Phương sai & Độ lệch chuẩn mẫu số liệu ghép nhóm",
    casioHint: "Bật cột tần số Freq (SHIFT → MENU → ▼ → 3 → 1 trên 580; TOOLS → Tần số bật → Mở trên 880), nhập $c_i$ và $n_i$, đọc $\\sigma_x^2$ và $\\sigma_x$.",
    keywords: ["phuong sai va do lech chuan", "khoang bien thien va khoang tu phan vi"],
  },
  {
    key: "k12-nguyen-ham-tich-phan",
    gradeNum: 12,
    suggestedCode: "tich-phan-nguyen-ham-12",
    suggestedBadge: "∫dx · d/dx kiểm tra",
    label: "Nguyên hàm, Tích phân & Ứng dụng hình học",
    casioHint: "Dùng phím tích phân xác định $\\int_a^b$ để tính trực tiếp hoặc so sánh hiệu hai vế; kiểm tra nguyên hàm bằng phím $d/dx$ tại một điểm $x_0$.",
    keywords: ["nguyen ham", "tich phan", "ung dung hinh hoc cua tich phan"],
  },
  {
    key: "k12-xac-suat-co-dieu-kien",
    gradeNum: 12,
    suggestedCode: "xac-suat-co-dieu-kien-12",
    suggestedBadge: "MENU 1 · Phân số · STO",
    label: "Xác suất có điều kiện, Công thức xác suất toàn phần & Bayes",
    casioHint: "Lưu các xác suất nhánh và tính nhanh công thức xác suất toàn phần, công thức Bayes bằng phím phân số và phím $S\\Leftrightarrow D$ / FORMAT.",
    keywords: ["xac suat co dieu kien", "cong thuc xac suat toan phan", "cong thuc bayes"],
  },
];

/** Các cụm từ nhận diện bài lý thuyết thuần / hình không gian tổng hợp (KHÔNG dùng Casio) */
const NON_CASIO_LESSON_PATTERNS = [
  "menh de",
  "tap hop",
  "cac phep toan tren tap hop",
  "duong thang va mat phang trong khong gian",
  "hai duong thang song song",
  "duong thang va mat phang song song",
  "hai mat phang song song",
  "phep chieu song song",
  "hai duong thang vuong goc",
  "duong thang vuong goc voi mat phang",
  "phep chieu vuong goc",
  "hai mat phang vuong goc",
  "khoang cach trong khong gian",
  "the tich khoi",
  "hinh lang tru",
  "hinh chop",
  "hoat dong thuc hanh",
  "trai nghiem",
  "on tap chuong",
  "on tap cuoi",
  "khaosat",
  "khao sat su bien thien va ve do thi",
];

export function stripViAccents(input: string): string {
  return String(input ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function extractGradeNumber(grade: string): 10 | 11 | 12 | null {
  const m = String(grade ?? "").match(/\b(10|11|12)\b/);
  if (!m) return null;
  const n = Number(m[1]);
  return n === 10 || n === 11 || n === 12 ? n : null;
}

/**
 * Kiểm tra một bài học trong danh mục SGK Kết nối tri thức có thuộc nhóm ~17 bài
 * nên tạo Bài tập nền bấm máy Casio hay không. Bài lý thuyết / hình không gian thuần trả về null.
 */
export function matchLessonToKnttCasioBlueprint(
  grade: string,
  lessonTitle: string,
): KnttCasioBlueprint | null {
  const gradeNum = extractGradeNumber(grade);
  if (!gradeNum) return null;
  const norm = stripViAccents(lessonTitle);
  if (!norm) return null;
  if (NON_CASIO_LESSON_PATTERNS.some((pat) => norm.includes(pat))) return null;

  for (const bp of KNTT_CASIO_BLUEPRINTS) {
    if (bp.gradeNum !== gradeNum) continue;
    if (bp.excludeKeywords?.some((ex) => norm.includes(ex))) continue;
    if (bp.keywords.some((kw) => norm.includes(kw))) {
      return bp;
    }
  }
  return null;
}

export interface AnchorQuestionCandidateInput {
  id: number;
  grade: string;
  lesson: string;
  questionType: string;
  level: number;
  status: string;
  promptTex: string;
  optionsJson: string;
  answerTex: string;
  explanationTex: string;
  casioSkillCodes: string;
}

export interface ScoredAnchorCandidate {
  id: number;
  level: number;
  questionType: string;
  promptTex: string;
  answerTex: string;
  explanationTex: string;
  score: number;
  reason: string;
}

function hasEmbeddedImageOrTikz(text: string): boolean {
  return /!\[[^\]]*\]\(|\\includegraphics|@@TIKZ@@|\\begin\{tikzpicture\}|<img\b/i.test(text);
}

/**
 * Chấm điểm và chọn ra tối đa `limit` câu hỏi Mức 1 (Nhận biết) tốt nhất trong 1 bài học
 * để làm câu gốc Bài tập nền bấm máy (ưu tiên đề ngắn gọn, số liệu cụ thể tường minh, không dính hình vẽ rời).
 */
export function pickBestAnchorCandidates(
  questions: AnchorQuestionCandidateInput[],
  limit = 3,
): ScoredAnchorCandidate[] {
  if (!questions.length) return [];
  const level1 = questions.filter((q) => q.level === 1);
  const pool = level1.length > 0 ? level1 : questions.filter((q) => q.level === 2);
  const effectivePool = pool.length > 0 ? pool : questions;

  const scored = effectivePool.map((q) => {
    let score = 0;
    const reasons: string[] = [];
    const prompt = q.promptTex.trim();
    const len = prompt.length;

    if (q.level === 1) {
      score += 40;
      reasons.push("Mức 1 (Nhận biết)");
    } else if (q.level === 2) {
      score += 20;
      reasons.push("Mức 2");
    }

    if (q.status === "approved") score += 15;
    if (q.questionType === "short_answer" || q.questionType === "multiple_choice") score += 12;
    if (q.answerTex.trim().length > 0) score += 10;
    if (q.explanationTex.trim().length >= 15) score += 8;

    // Ưu tiên đề bài ngắn gọn 30..360 ký tự
    if (len >= 30 && len <= 320) {
      score += 22;
      reasons.push("Đề ngắn gọn");
    } else if (len > 320 && len <= 550) {
      score += 10;
    } else if (len > 700) {
      score -= 18;
    }

    // Ưu tiên có số liệu tường minh (chữ số cụ thể để bấm máy ra kết quả số)
    const digitMatches = prompt.match(/\d+/g) ?? [];
    if (digitMatches.length >= 2) {
      score += 18;
      reasons.push("Số liệu tường minh");
    } else if (digitMatches.length === 1) {
      score += 8;
    } else {
      score -= 20;
    }

    // Tránh câu hỏi dính hình ảnh / TikZ rời hoặc quá nặng tham số m khi chọn bài nền cơ bản
    if (hasEmbeddedImageOrTikz(prompt)) score -= 35;
    if (/\btham so\b/i.test(stripViAccents(prompt))) score -= 12;

    return {
      id: q.id,
      level: q.level,
      questionType: q.questionType,
      promptTex: prompt,
      answerTex: q.answerTex.trim(),
      explanationTex: q.explanationTex.trim(),
      score,
      reason: reasons.slice(0, 3).join(" · ") || "Câu mẫu phù hợp",
    };
  });

  scored.sort((a, b) => b.score - a.score || a.promptTex.length - b.promptTex.length || a.id - b.id);
  return scored.slice(0, limit);
}
