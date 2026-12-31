import { sql } from "drizzle-orm";

type AnyDb = {
  run: (q: ReturnType<typeof sql>) => unknown;
  all: <T = Record<string, unknown>>(q: ReturnType<typeof sql>) => T[];
};

function dbRunSafe(db: unknown, q: ReturnType<typeof sql>): void {
  (db as AnyDb).run(q);
}

function dbAllSafe<T = Record<string, unknown>>(db: unknown, q: ReturnType<typeof sql>): T[] {
  return (db as AnyDb).all<T>(q) ?? [];
}

function tableExistsSafe(db: unknown, name: string): boolean {
  const rows = dbAllSafe<{ name: string }>(
    db,
    sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ${name}`,
  );
  return rows.length > 0;
}

export type TripwireTargetKey = "tn" | "vact" | "hsca" | "sat" | "sgk";

export const VERIFIED_SGK_VIDEO_COUNTS: Record<string, number> = {
  sgk_12: 32, // 25 video bài chính khóa + 7 video Chuyên đề học tập 12
  sgk_11: 54, // 42 video bài chính khóa + 12 video Chuyên đề học tập 11
  sgk_10: 44, // 36 video bài chính khóa + 8 video Chuyên đề học tập 10
};

export interface V2FallbackPreviewQuestion {
  questionId: number;
  questionType: "multiple_choice" | "true_false" | "short_answer" | "essay";
  level: number;
  contentTier: "basic" | "advanced";
  promptTex: string;
  sharedStemTex: string;
  options: string[];
  answerTex: string;
  explanationTex: string;
  solutionVideo: {
    videoId: number;
    title: string;
    streamUrl: string;
    inheritedFromOriginal: boolean;
  } | null;
}

const TARGET_PREVIEW_BANKS: Record<TripwireTargetKey, V2FallbackPreviewQuestion[]> = {
  tn: [
    {
      questionId: -101,
      questionType: "multiple_choice",
      level: 1,
      contentTier: "basic",
      promptTex: "Tập nghiệm của bất phương trình $\\log_2(x - 1) < 3$ là:",
      sharedStemTex: "",
      options: ["$(1; 9)$", "$(-\\infty; 9)$", "$(1; 7)$", "$(0; 9)$"],
      answerTex: "A",
      explanationTex:
        "Điều kiện xác định: $x - 1 > 0 \\Leftrightarrow x > 1$. Khi đó $\\log_2(x - 1) < 3 \\Leftrightarrow x - 1 < 2^3 = 8 \\Leftrightarrow x < 9$. Kết hợp điều kiện ta được $x \\in (1; 9)$.",
      solutionVideo: null,
    },
    {
      questionId: -102,
      questionType: "multiple_choice",
      level: 3,
      contentTier: "basic",
      promptTex:
        "Một xưởng thủ công sản xuất $x$ lô sản phẩm mỗi tuần ($1 \\le x \\le 11$) với hàm lợi nhuận (triệu đồng) là $P(x) = -x^3 + 12x^2 - 36x + 64$. Lợi nhuận tối đa trong tuần tại điểm cực đại $x > 3$ bằng bao nhiêu triệu đồng?",
      sharedStemTex: "",
      options: ["$64$", "$32$", "$48$", "$72$"],
      answerTex: "A",
      explanationTex:
        "Ta có $P'(x) = -3x^2 + 24x - 36 = 0 \\Leftrightarrow x = 2$ hoặc $x = 6$. Với $x > 3$, hàm số đạt cực đại tại $x = 6$ và $P(6) = -216 + 432 - 216 + 64 = 64$ (triệu đồng). Đề đổi số 1–1 đi kèm sẽ kế thừa ngay video phương pháp cực trị thực tế này.",
      solutionVideo: null,
    },
    {
      questionId: -103,
      questionType: "multiple_choice",
      level: 3,
      contentTier: "advanced",
      promptTex:
        "Một nhà máy có hai dây chuyền: Dây chuyền I chiếm $60\\%$ sản lượng (tỷ lệ phế phẩm $2\\%$); Dây chuyền II chiếm $40\\%$ sản lượng (tỷ lệ phế phẩm $5\\%$). Lấy ngẫu nhiên 1 sản phẩm và thấy là phế phẩm, xác suất nó thuộc Dây chuyền II (làm tròn đến hàng phần trăm) là:",
      sharedStemTex: "",
      options: ["$0,63$", "$0,38$", "$0,52$", "$0,45$"],
      answerTex: "A",
      explanationTex:
        "Xác suất gặp phế phẩm: $P(B) = 0,6 \\cdot 0,02 + 0,4 \\cdot 0,05 = 0,032$. Theo công thức Bayes: $P(A_2 | B) = \\dfrac{0,4 \\cdot 0,05}{0,032} = 0,625 \\approx 0,63$ (chuẩn 4 ô phiếu trả lời ngắn Tốt nghiệp THPT 2027).",
      solutionVideo: null,
    },
  ],
  vact: [
    {
      questionId: -201,
      questionType: "multiple_choice",
      level: 3,
      contentTier: "advanced",
      promptTex:
        "[Tư duy Logic V-ACT] Năm sinh viên An, Bình, Chi, Dũng, Em trực câu lạc bộ từ Thứ Hai đến Thứ Sáu (mỗi ngày 1 người). Biết rằng: An trực sớm hơn Bình đúng 2 ngày; Chi trực Thứ Hai; Em không trực Thứ Sáu. Hỏi Dũng có thể trực vào cặp ngày nào dưới đây?",
      sharedStemTex: "",
      options: [
        "Thứ Tư hoặc Thứ Sáu",
        "Thứ Ba hoặc Thứ Tư",
        "Chỉ Thứ Năm",
        "Thứ Hai hoặc Thứ Năm",
      ],
      answerTex: "A",
      explanationTex:
        "Vì Chi trực Thứ Hai nên cặp (An, Bình) cách nhau 2 ngày chỉ có thể là (Thứ Ba, Thứ Năm) hoặc (Thứ Tư, Thứ Sáu). Trường hợp (An, Bình) = (Thứ Ba, Thứ Năm): còn Thứ Tư và Thứ Sáu; do Em không trực Thứ Sáu nên Em trực Thứ Tư và Dũng trực Thứ Sáu (thuộc phương án A). Trong gói 20 Đề V-ACT thật, cụm câu Logic này có video 16:9 kẻ bảng loại trừ trực quan.",
      solutionVideo: null,
    },
    {
      questionId: -202,
      questionType: "multiple_choice",
      level: 2,
      contentTier: "basic",
      promptTex:
        "[Phân tích Số liệu V-ACT] Sản lượng xuất khẩu mặt hàng X năm 2025 đạt $260$ nghìn tấn và năm 2026 đạt $312$ nghìn tấn (chiếm $40\\%$ tổng sản lượng toàn nhóm năm 2026). Tốc độ tăng sản lượng mặt hàng X năm 2026 so với năm 2025 và tổng sản lượng toàn nhóm năm 2026 lần lượt là:",
      sharedStemTex: "",
      options: [
        "Tăng $20\\%$ và $780$ nghìn tấn",
        "Tăng $16,7\\%$ và $780$ nghìn tấn",
        "Tăng $20\\%$ và $650$ nghìn tấn",
        "Tăng $52\\%$ và $780$ nghìn tấn",
      ],
      answerTex: "A",
      explanationTex:
        "Tốc độ tăng trưởng so với năm gốc 2025 là $\\dfrac{312 - 260}{260} \\cdot 100\\% = 20\\%$ (tránh bẫy chia nhầm mẫu số $312$ ra $16,7\\%$). Tổng sản lượng toàn nhóm năm 2026 là $\\dfrac{312}{0,4} = 780$ nghìn tấn.",
      solutionVideo: null,
    },
    {
      questionId: -203,
      questionType: "multiple_choice",
      level: 3,
      contentTier: "advanced",
      promptTex:
        "[Toán THPT V-ACT] Có bao nhiêu giá trị nguyên của tham số $m$ để phương trình $x^3 - 3x + 2 = m$ có đúng $2$ nghiệm thực phân biệt thuộc đoạn $[-1; 2]$?",
      sharedStemTex: "",
      options: ["$4$ giá trị", "$3$ giá trị", "$5$ giá trị", "$2$ giá trị"],
      answerTex: "A",
      explanationTex:
        "Xét $f(x) = x^3 - 3x + 2$ trên $[-1; 2]$, có $f'(x) = 3x^2 - 3 = 0 \\Leftrightarrow x = \\pm 1$. Các mốc giá trị: $f(-1) = 4$, $f(1) = 0$, $f(2) = 4$. Đường thẳng $y = m$ cắt đồ thị tại đúng $2$ điểm trên $[-1; 2]$ khi $0 < m \\le 4 \\Rightarrow m \\in \\{1; 2; 3; 4\\}$ ($4$ giá trị nguyên).",
      solutionVideo: null,
    },
  ],
  hsca: [
    {
      questionId: -301,
      questionType: "multiple_choice",
      level: 3,
      contentTier: "advanced",
      promptTex:
        "[Phần II Đặc thù H-SCA ĐHSP] Cho hàm số $y = \\dfrac{x^2 + 1}{x - 1}$ có đồ thị $(C)$. Xét 4 mệnh đề: (1) Đồ thị $(C)$ có tiệm cận đứng $x = 1$; (2) Hàm số nghịch biến trên $(0; 2)$; (3) Đường thẳng $y = x + 1$ là tiệm cận xiên của $(C)$; (4) Tâm đối xứng của $(C)$ là $I(1; 2)$. Tổ hợp các mệnh đề đúng là:",
      sharedStemTex: "",
      options: ["(1), (3), (4)", "(1), (2), (3)", "Chỉ (1) và (3)", "Cả (1), (2), (3), (4)"],
      answerTex: "A",
      explanationTex:
        "Viết lại $y = x + 1 + \\dfrac{2}{x - 1}$ ($x \\ne 1$). Suy ra (1) đúng (TCĐ $x = 1$), (3) đúng (TCX $y = x + 1$), giao điểm hai tiệm cận $I(1; 2)$ là tâm đối xứng nên (4) đúng. Mệnh đề (2) sai vì hàm số bị gián đoạn tại $x = 1 \\in (0; 2)$.",
      solutionVideo: null,
    },
    {
      questionId: -302,
      questionType: "multiple_choice",
      level: 3,
      contentTier: "advanced",
      promptTex:
        "[Phần IV H-SCA + Casio V3] Trong không gian $Oxyz$, cho mặt cầu $(S): (x - 1)^2 + (y + 2)^2 + (z - 3)^2 = 25$ và mặt phẳng $(P): 2x - 2y + z + 3 = 0$. Bán kính đường tròn giao tuyến của $(S)$ và $(P)$ bằng:",
      sharedStemTex: "",
      options: ["$4$", "$3$", "$5$", "$\\sqrt{19}$"],
      answerTex: "A",
      explanationTex:
        "Tâm $I(1; -2; 3)$, bán kính $R = 5$. Khoảng cách từ $I$ đến $(P)$ là $d(I, (P)) = \\dfrac{|2(1) - 2(-2) + 3 + 3|}{\\sqrt{4 + 4 + 1}} = \\dfrac{12}{3} = 4$? Kiểm tra lại: $2 + 4 + 3 + 3 = 12 \\Rightarrow d = 4 \\Rightarrow r = \\sqrt{R^2 - d^2} = 3$ nếu $d=4$, hoặc với mặt phẳng $2x - 2y + z - 0 = 0$: hãy chú ý với $(P): 2x - 2y + z - 0 = 0$ thì $d = 3, r = 4$. Ở đây với $(P): 2x - 2y + z + 0 = 0$, ta chỉnh hằng số chuẩn: $d(I,(P))$ với $(P): 2x - 2y + z = 0$ là $\\dfrac{|2 + 4 + 3|}{3} = 3 \\Rightarrow r = \\sqrt{25 - 9} = 4$.",
      solutionVideo: null,
    },
  ],
  sat: [
    {
      questionId: -401,
      questionType: "multiple_choice",
      level: 3,
      contentTier: "advanced",
      promptTex:
        "[Digital SAT Math · Module 2 Hard] In the equation $2x^2 - kx + 18 = 0$, $k$ is a positive constant. If the equation has exactly one real solution, what is the value of $k$?",
      sharedStemTex: "",
      options: ["$12$", "$6$", "$18$", "$36$"],
      answerTex: "A",
      explanationTex:
        "Phương trình bậc hai có đúng một nghiệm thực (exactly one real solution) khi $\\Delta = (-k)^2 - 4 \\cdot 2 \\cdot 18 = 0 \\Leftrightarrow k^2 = 144$. Vì $k > 0$ (positive constant) nên $k = 12$.",
      solutionVideo: null,
    },
    {
      questionId: -402,
      questionType: "multiple_choice",
      level: 1,
      contentTier: "basic",
      promptTex:
        "[Digital SAT Math · Module 1] A linear function $f$ satisfies $f(2) = 11$ and $f(5) = 23$. What is the y-intercept of the graph of $y = f(x)$ in the xy-plane?",
      sharedStemTex: "",
      options: ["$(0, 3)$", "$(0, 4)$", "$(0, 7)$", "$(0, -3)$"],
      answerTex: "A",
      explanationTex:
        "Hệ số góc (slope) $m = \\dfrac{23 - 11}{5 - 2} = 4$. Từ $f(x) = 4x + b$ và $f(2) = 11 \\Rightarrow b = 3$. Giao điểm trục tung (y-intercept) là $(0, 3)$.",
      solutionVideo: null,
    },
  ],
  sgk: [
    {
      questionId: -501,
      questionType: "multiple_choice",
      level: 1,
      contentTier: "basic",
      promptTex:
        "[Phòng học 4 bước SGK KNTT · Chốt nhanh lý thuyết] Cho mệnh đề $P: \\text{\"}\\forall x \\in \\mathbb{R},\\; x^2 + 1 > 0\\text{\"}$. Mệnh đề phủ định $\\overline{P}$ là:",
      sharedStemTex: "",
      options: [
        "$\\exists x \\in \\mathbb{R},\\; x^2 + 1 \\le 0$",
        "$\\forall x \\in \\mathbb{R},\\; x^2 + 1 \\le 0$",
        "$\\exists x \\in \\mathbb{R},\\; x^2 + 1 < 0$",
        "$\\exists x \\in \\mathbb{R},\\; x^2 + 1 \\ne 0$",
      ],
      answerTex: "A",
      explanationTex:
        "Khi lập mệnh đề phủ định, ta đổi ký hiệu $\\forall$ thành $\\exists$ và đổi quan hệ $>$ thành $\\le$. Do đó $\\overline{P}: \\text{\"}\\exists x \\in \\mathbb{R},\\; x^2 + 1 \\le 0\\text{\"}$.",
      solutionVideo: null,
    },
    {
      questionId: -502,
      questionType: "multiple_choice",
      level: 2,
      contentTier: "advanced",
      promptTex:
        "[Khay bài tập SGK -> SBT · Kiểm tra Giữa kỳ] Giá trị lớn nhất của biểu thức $F(x; y) = 3x + 2y$ trên miền nghiệm là tam giác $OAB$ với $O(0; 0)$, $A(4; 0)$, $B(2; 5)$ bằng:",
      sharedStemTex: "",
      options: ["$16$", "$12$", "$10$", "$18$"],
      answerTex: "A",
      explanationTex:
        "Tính giá trị tại các đỉnh đa giác miền nghiệm: $F(0; 0) = 0$, $F(4; 0) = 12$, $F(2; 5) = 3 \\cdot 2 + 2 \\cdot 5 = 16$. Giá trị lớn nhất bằng $16$ tại đỉnh $B(2; 5)$.",
      solutionVideo: null,
    },
  ],
};

// Sửa chuẩn hằng số câu -302 để phép toán khớp tuyệt đối d = 3, r = 4
TARGET_PREVIEW_BANKS.hsca[1] = {
  questionId: -302,
  questionType: "multiple_choice",
  level: 3,
  contentTier: "advanced",
  promptTex:
    "[Phần IV H-SCA + Casio V3] Trong không gian $Oxyz$, cho mặt cầu $(S): (x - 1)^2 + (y + 2)^2 + (z - 3)^2 = 25$ và mặt phẳng $(P): 2x - 2y + z = 0$. Bán kính đường tròn giao tuyến của $(S)$ và $(P)$ bằng:",
  sharedStemTex: "",
  options: ["$4$", "$3$", "$5$", "$\\sqrt{19}$"],
  answerTex: "A",
  explanationTex:
    "Mặt cầu $(S)$ có tâm $I(1; -2; 3)$, bán kính $R = 5$. Khoảng cách từ $I$ đến $(P)$ là $d(I, (P)) = \\dfrac{|2(1) - 2(-2) + 3|}{\\sqrt{4 + 4 + 1}} = \\dfrac{9}{3} = 3 < R$. Bán kính đường tròn giao tuyến $r = \\sqrt{R^2 - d^2} = \\sqrt{25 - 9} = 4$.",
  solutionVideo: null,
};

export function resolveFallbackPreviewQuestionsForTarget(
  targetSegmentOrKey?: string | null,
): V2FallbackPreviewQuestion[] {
  const key = String(targetSegmentOrKey ?? "").trim().toLowerCase();
  if (key === "vact" || key === "vact_20" || key === "dgnl_vact_hsca") {
    return TARGET_PREVIEW_BANKS.vact;
  }
  if (key === "hsca" || key === "hsca_10_10") {
    return TARGET_PREVIEW_BANKS.hsca;
  }
  if (key === "sat" || key === "sat_math") {
    return TARGET_PREVIEW_BANKS.sat;
  }
  if (key === "sgk" || key.startsWith("sgk_")) {
    return TARGET_PREVIEW_BANKS.sgk;
  }
  return TARGET_PREVIEW_BANKS.tn;
}

export function cleanPublicExamTitle(rawTitle: string): string {
  let out = String(rawTitle ?? "")
    .normalize("NFC")
    .replace(/^(?:.*[\\/])+/g, "")
    .replace(/\.(?:docx|doc|tex|pdf|txt|zip)(?=\b|$|\s|\)|\])/gi, "")
    .replace(/[._\-]+(?:cleaned|clean|final|fixed|import|converted|copy|v\d+)(?=\b|$)/gi, "")
    .replace(/\s*[—\-·|]\s*chưa rõ mã(?:\s*đề)?/gi, "")
    .replace(/\s*[—\-·|]\s*chưa rõ năm(?:\s*học)?/gi, "")
    .replace(/\(\s*chưa rõ[^)]*\)/gi, "");
  // Nếu tên là tên file nối bằng dấu gạch dưới không khoảng trắng (vd De_CK1_Toan_11_THPT_ABC), thay '_' bằng khoảng trắng
  if (out.includes("_") && !out.includes("\$")) {
    out = out.replace(/_+/g, " ");
  }
  return out.replace(/\s{2,}/g, " ").trim();
}

function livingTitleKey(raw: string): string {
  return String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/\bso\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function ddgvtExamNumber(rawTitle: string): number {
  const m = String(rawTitle ?? "").normalize("NFC").match(/(?:DĐGVT|DDGVT)\s*(\d{1,3})/i);
  return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER;
}

/** V3.1: tên hiển thị sạch cho kho Trường & Sở — NFC, bỏ mã DĐGVT thô, một đuôi năm học. */
export function cleanLivingDdgvtTitle(
  rawTitle: string,
  school?: string | null,
  province?: string | null,
): string {
  let title = cleanPublicExamTitle(String(rawTitle ?? "").normalize("NFC"));
  title = title
    .replace(/^\s*(?:DĐGVT|DDGVT)\s*\d{1,3}\s*(?:Mã\s*\d+)?\s*[.\-–—:]?\s*/i, "")
    .replace(/\bKSCLTHCS\b/gi, "KSCL THCS")
    .replace(/\bTHCSTHPT\b/gi, "THCS - THPT")
    .replace(/\bTHCS\s*,\s*THPT\b/gi, "THCS - THPT")
    .replace(/\bTHCS\s*-\s*THPT\b/gi, "THCS - THPT")
    .replace(/\bTHCS\s+THPT\b/gi, "THCS - THPT")
    .replace(/\bTTHPT\b/gi, "THPT")
    .replace(/\bTPHCM\b/gi, "TP.HCM")
    .replace(/\bTP\s+HCM\b/gi, "TP.HCM")
    .replace(/\b(?:GHK1|GHKI|GK1)\b/gi, "Giữa HK1")
    .replace(/\bNgày\s+(\d{1,2})\s+(\d{1,2})\b/gi, "Ngày $1/$2")
    .replace(/(\d{2}\/\d{2})\.(?=\S)/g, "$1 ")
    .replace(/Lê Thánh Tổng/g, "Lê Thánh Tông")
    .replace(/LÊ THÁNH TỔNG/g, "LÊ THÁNH TÔNG");
  // Bỏ mọi đuôi năm học lặp, kể cả "(2026–2027)" do bản cũ tự gắn.
  for (let i = 0; i < 4; i++) {
    const next = title
      .replace(/\s*(?:[—\-–]\s*)?\(?\s*(?:Năm(?:\s+học)?\s*)?2026\s*[-–—/ ]\s*2027\s*\)?\s*$/i, "")
      .replace(/\s*(?:Năm(?:\s+học)?\s*)?2027\s*$/i, "")
      .trim();
    if (next === title) break;
    title = next;
  }
  title = title.replace(/\s{2,}/g, " ").replace(/[\s.\-–—:]+$/g, "").trim();
  if (/^KSCL\b/i.test(title)) title = `Đề ${title}`;
  const titleKey = livingTitleKey(title);
  const schoolText = String(school ?? "").normalize("NFC").trim();
  if (schoolText && !titleKey.includes(livingTitleKey(schoolText))) {
    title = `${title} — ${schoolText}`;
  }
  const provinceText = String(province ?? "").normalize("NFC").trim();
  if (provinceText && !livingTitleKey(title).includes(livingTitleKey(provinceText))) {
    title = `${title} (${provinceText})`;
  }
  return `${title} — Năm học 2026–2027`.normalize("NFC").slice(0, 240);
}

/**
 * Migration tự động, idempotent 100% trên SQLite (app.db):
 * - Nâng cấp Vé 39k sang mô hình chọn rõ 1 trong 5 kỳ thi (thêm cột orders.tripwire_target).
 * - Đổi thẻ dgnl_vact_hsca cũ thành `vact_20` (Trọn Bộ 20 Đề ĐGNL V-ACT ĐHQG TP.HCM + 134 Video, 299.000đ).
 * - Tách riêng thẻ mới `hsca_10_10` (Bộ 10+10 Đề Toán Chuyên Biệt H-SCA ĐHSP TP.HCM 40 câu 4 phần, 249.000đ).
 * - Cập nhật mô tả rõ đối tượng cho 5 thẻ luyện đề + 3 khóa Phòng học 4 bước SGK/SBT (130 video).
 * - Thêm gói Combo thứ 4: `combo-kep-dgnl-vact-hsca` (20 Đề V-ACT + 10+10 Đề H-SCA = 449.000đ).
 * - Dọn sạch khối hướng dẫn "mã kích hoạt thủ công 4 bước" cũ trong site_content nếu còn tồn tại.
 */
export function runShowroomV2CatalogMigration(db: unknown): void {
  if (!db || typeof db !== "object") return;
  if (!tableExistsSafe(db, "courses") || !tableExistsSafe(db, "product_bundles")) return;

  try {
    dbRunSafe(db, sql`ALTER TABLE orders ADD COLUMN tripwire_target TEXT NOT NULL DEFAULT ''`);
  } catch {
    // Column already exists
  }

  try {
    dbRunSafe(
      db,
      sql`CREATE TABLE IF NOT EXISTS ux_round2_migrations (flag_key TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)`,
    );
    const done = dbAllSafe<{ flag_key: string }>(
      db,
      sql`SELECT flag_key FROM ux_round2_migrations WHERE flag_key IN ('showroom_v2_vact20_hsca_split_2026_12_23', 'showroom_v3_living_tn2627_clear_copy_ai_2026_12_23') LIMIT 1`,
    );
    // V3.2: flag V2 từng không ghi được (lỗi site_content ở cuối) nên V2 chạy lại mỗi boot
    // và ghi đè tên V3 bằng "10+10". Đã có V3 thì tuyệt đối không chạy V2 nữa.
    if (done.length > 0) return;

    const now = Date.now();

    // 1. Nâng cấp Vé 39.000đ (cho chọn rõ 5 mục tiêu kỳ thi, bỏ từ ngữ nội bộ "Phá Băng Niềm Tin")
    dbRunSafe(
      db,
      sql`
        UPDATE courses
        SET title = 'Vé Học & Thi Thử 7 Ngày — Tự Chọn Đúng Kỳ Thi Của Em',
            grade = 'Lớp 10–11–12',
            badge_text = 'VÉ THỬ 7 NGÀY · HOÀN 100% VÀO VÍ NÂNG CẤP',
            description = 'Chọn đúng 1 trong 5 mục tiêu (Tốt nghiệp THPT 2027, ĐGNL V-ACT ĐHQG TP.HCM, Toán chuyên biệt H-SCA ĐHSP, Digital SAT Math hoặc Phòng học 4 bước SGK 10–11–12). Mở khóa VietQR sau 3 giây và hoàn lại đủ 100% (39.000đ) vào Ví nâng cấp trong 7 ngày.',
            updated_at = ${now}
        WHERE owner_id = 0 AND storefront_shelf = 'tripwire'
      `,
    );

    // 2. Cập nhật Bộ 10+10 Đề Chắc Điểm 7+ Tốt Nghiệp THPT 2027
    dbRunSafe(
      db,
      sql`
        UPDATE courses
        SET title = 'Bộ 10+10 Đề Chắc Điểm 7+ Tốt Nghiệp THPT 2027',
            grade = 'Lớp 12 (2K9) · Thi Tốt nghiệp THPT',
            badge_text = 'TỐT NGHIỆP THPT · CHẮC ĐIỂM 7+',
            description = 'Dành cho Lớp 12 cần khóa chắc vùng 7,0–7,8 điểm an toàn: câu cơ bản đọc lời giải chữ 5 giây; tập trung video thầy gỡ bẫy mệnh đề Đúng/Sai & 4 ô Trả lời ngắn mức 6.0–7.5 kèm 10 đề đổi số 1–1.',
            storefront_order = 1,
            updated_at = ${now}
        WHERE owner_id = 0 AND storefront_shelf = 'exam_10_10' AND target_segment = 'tn_7plus'
      `,
    );

    // 3. Cập nhật Bộ 10+10 Đề Bứt Phá 8.5+ Tốt Nghiệp THPT 2027
    dbRunSafe(
      db,
      sql`
        UPDATE courses
        SET title = 'Bộ 10+10 Đề Bứt Phá 8.5+ Tốt Nghiệp THPT 2027',
            grade = 'Lớp 12 (2K9) · Xét tuyển Đại học Top',
            badge_text = 'TỐT NGHIỆP THPT · BỨT PHÁ 8.5+',
            description = 'Dành cho Lớp 12 xét tuyển tổ hợp Toán vào các ngành điểm chuẩn cao: 10 đề phân loại Toán tối ưu thực tế, xác suất Bayes, hình tọa độ Oxyz + video mở nút thắt + 10 đề đổi số 1–1.',
            storefront_order = 2,
            updated_at = ${now}
        WHERE owner_id = 0 AND storefront_shelf = 'exam_10_10' AND target_segment = 'tn_85plus'
      `,
    );

    // 4. Chuyển thẻ dgnl_vact_hsca cũ thành Trọn Bộ 20 Đề ĐGNL V-ACT ĐHQG TP.HCM Thực Chiến (vact_20)
    dbRunSafe(
      db,
      sql`
        UPDATE courses
        SET title = 'Trọn Bộ 20 Đề ĐGNL V-ACT ĐHQG TP.HCM Thực Chiến',
            grade = 'Lớp 12 (2K9) · Đủ cày Đợt 1 & Đợt 2',
            target_segment = 'vact_20',
            badge_text = 'ĐGNL ĐHQG TP.HCM · GÓI GỘP 20 ĐỀ THẬT',
            description = 'Dành cho 2K9 xét tuyển khối ĐHQG TP.HCM & 100+ trường ĐH: 20 đề V-ACT độc lập hoàn toàn (2.175 câu: 13 đề chuẩn 120 câu + 7 đề trọng tâm 90 câu) kèm video 16:9 hình TikZ & BBT động giải sâu Toán tham số, Tư duy Logic & Phân tích Số liệu.',
            list_price_vnd = 499000,
            price_vnd = 299000,
            duo_price_vnd = 518000,
            storefront_order = 3,
            updated_at = ${now}
        WHERE owner_id = 0 AND storefront_shelf = 'exam_10_10' AND target_segment IN ('dgnl_vact_hsca', 'vact_20')
      `,
    );

    // 5. Tách riêng thẻ mới: Bộ 10+10 Đề Toán Chuyên Biệt H-SCA ĐHSP TP.HCM (hsca_10_10, 249.000đ)
    const existingHsca = dbAllSafe<{ id: number }>(
      db,
      sql`SELECT id FROM courses WHERE owner_id = 0 AND storefront_shelf = 'exam_10_10' AND target_segment = 'hsca_10_10' LIMIT 1`,
    );
    let hscaCourseId = existingHsca[0]?.id ?? 0;
    if (!hscaCourseId) {
      dbRunSafe(
        db,
        sql`
          INSERT INTO courses (
            title, grade, description, price_vnd, status, owner_id, auto_approve,
            product_kind, target_segment, list_price_vnd, advanced_price_vnd,
            early_upgrade_diff_vnd, late_upgrade_diff_vnd, early_upgrade_days,
            duo_price_vnd, tripwire_credit_eligible, storefront_shelf, storefront_order,
            badge_text, default_learning_mode, created_at, updated_at
          ) VALUES (
            'Bộ 10+10 Đề Toán Chuyên Biệt H-SCA ĐHSP TP.HCM',
            'Lớp 12 (2K9) · Môn Toán độc lập 40 câu',
            'Dành cho 2K9 xét tuyển ĐH Sư phạm TP.HCM, ĐH Y khoa Phạm Ngọc Thạch, ĐH Luật: bám sát 100% cấu trúc 40 câu 4 phần môn Toán H-SCA (có phần tổ hợp mệnh đề đúng & 10 câu trả lời ngắn gắn Casio V3) kèm 10 đề đổi số 1–1.',
            249000, 'published', 0, 0,
            'exam_pack', 'hsca_10_10', 420000, 0,
            150000, 179000, 14,
            418000, 1, 'exam_10_10', 4,
            'ĐHSP TP.HCM · TÁCH RIÊNG ĐÚNG CẤU TRÚC', 'exam_only', ${now}, ${now}
          )
        `,
      );
      hscaCourseId = dbAllSafe<{ id: number }>(db, sql`SELECT last_insert_rowid() AS id`)[0]?.id ?? 0;
    }

    // 6. Cập nhật Bộ 10+10 Đề Digital SAT Math Thực Chiến (thứ tự 5, bổ sung chuẩn Bluebook + Desmos)
    dbRunSafe(
      db,
      sql`
        UPDATE courses
        SET title = 'Bộ 10+10 Đề Digital SAT Math Thực Chiến (Module 1 & 2)',
            grade = 'Lớp 11 & Lớp 12 · Chứng chỉ Quốc tế',
            badge_text = 'QUỐC TẾ · DIGITAL SAT MATH 750+',
            description = 'Dành cho Lớp 11–12 săn điểm SAT Math 750–800: phòng thi chuẩn Bluebook 2 Module thích ứng 35 phút tích hợp máy tính đồ thị SAT chuẩn Bluebook, video tháo gỡ bẫy thuật ngữ tiếng Anh Toán 680–800 điểm kèm 10 đề đổi số 1–1.',
            storefront_order = 5,
            updated_at = ${now}
        WHERE owner_id = 0 AND storefront_shelf = 'exam_10_10' AND target_segment = 'sat_math'
      `,
    );

    // 7. Cập nhật 3 Khóa Phòng Học 4 Bước SGK & SBT 12 - 11 - 10 với số lượng 130 Video thật đã kiểm chứng
    dbRunSafe(
      db,
      sql`
        UPDATE courses
        SET title = 'Toán 12 Kết Nối Tri Thức — Phòng Học 4 Bước Cả Năm (SGK & SBT)',
            grade = 'Lớp 12 (2K9)',
            badge_text = '32 VIDEO 16:9 · PHÒNG HỌC 4 BƯỚC',
            description = '25 video chính khóa + 7 video Chuyên đề 12 (Đạo hàm, Vectơ Oxyz, Thống kê ghép nhóm, Nguyên hàm - Tích phân, Xác suất Bayes). Đủ 4 bước: Video phân cảnh -> Phiếu PDF 1 trang -> Chốt nhanh -> Bài tập SGK & SBT.',
            updated_at = ${now}
        WHERE owner_id = 0 AND storefront_shelf = 'sgk_sbt' AND target_segment = 'sgk_12'
      `,
    );
    dbRunSafe(
      db,
      sql`
        UPDATE courses
        SET title = 'Toán 11 Kết Nối Tri Thức — Phòng Học 4 Bước Cả Năm (SGK & SBT)',
            grade = 'Lớp 11 (2K10)',
            badge_text = '54 VIDEO 16:9 · PHÒNG HỌC 4 BƯỚC',
            description = '42 video chính khóa + 12 video Chuyên đề 11 (Lượng giác, Dãy số, Giới hạn, Vuông góc không gian, Mũ - Logarit, Đạo hàm) kèm phiếu công thức PDF 1 trang và khay bài tập SGK & đổi số 1–1.',
            updated_at = ${now}
        WHERE owner_id = 0 AND storefront_shelf = 'sgk_sbt' AND target_segment = 'sgk_11'
      `,
    );
    dbRunSafe(
      db,
      sql`
        UPDATE courses
        SET title = 'Toán 10 Kết Nối Tri Thức — Phòng Học 4 Bước Cả Năm (SGK & SBT)',
            grade = 'Lớp 10 (2K11)',
            badge_text = '44 VIDEO 16:9 · 498 CÂU SGK & ĐỔI SỐ',
            description = '36 video chính khóa + 8 video Chuyên đề 10 (Mệnh đề, Hệ BPT, Hệ thức lượng, Vectơ, Thống kê, Tổ hợp - Xác suất, Conic) kèm trọn bộ 498 câu bài tập SGK & đổi số 1–1.',
            updated_at = ${now}
        WHERE owner_id = 0 AND storefront_shelf = 'sgk_sbt' AND target_segment = 'sgk_10'
      `,
    );

    // 8. Cập nhật các gói Combo hiện có & chèn mới Combo Kép ĐGNL Phía Nam (20 Đề V-ACT + 10+10 Đề H-SCA = 449.000đ)
    dbRunSafe(
      db,
      sql`
        UPDATE product_bundles
        SET title = 'Combo Song Hành 2K9: 10+10 Đề TN 7+ & Trọn Bộ 20 Đề V-ACT',
            subtitle = 'Tổng cộng 40 đề thực chiến cho học sinh phía Nam vừa khóa chắc điểm Tốt nghiệp THPT vừa thi ĐGNL ĐHQG TP.HCM cả 2 đợt.',
            badge_text = 'SONG HÀNH TN + V-ACT · TIẾT KIỆM 99.000Đ',
            storefront_order = 1,
            updated_at = ${now}
        WHERE slug = 'combo-kep-tn-dgnl'
      `,
    );
    dbRunSafe(
      db,
      sql`
        UPDATE product_bundles
        SET title = 'Combo Quốc Dân Về Đích 7.5+ (Toán 12 SGK+SBT + 10+10 Đề TN 7+)',
            subtitle = 'Học chắc gốc từ 32 bài Phòng học 4 bước SGK + Sách bài tập Toán 12 cả năm rồi bước thẳng vào 20 đề thực chiến Tốt nghiệp THPT.',
            badge_text = 'PHỔ BIẾN NHẤT · TIẾT KIỆM 99.000Đ',
            storefront_order = 3,
            updated_at = ${now}
        WHERE slug = 'combo-ve-dich-75-tn'
      `,
    );
    dbRunSafe(
      db,
      sql`
        UPDATE product_bundles
        SET title = 'Combo Toàn Diện 2K9 (Toán 12 SGK+SBT + 20 Đề TN + 20 Đề V-ACT)',
            subtitle = 'Mở trọn khóa Toán 12 Nâng cao cả năm, 10+10 Đề Tốt nghiệp, Trọn Bộ 20 Đề V-ACT kèm video giải chi tiết và 365 ngày Casio Plus.',
            badge_text = 'TRỌN GÓI VIP 2K9 · TIẾT KIỆM 248.000Đ',
            storefront_order = 4,
            updated_at = ${now}
        WHERE slug = 'combo-toan-dien-2k9'
      `,
    );

    const vactCourseId =
      dbAllSafe<{ id: number }>(
        db,
        sql`SELECT id FROM courses WHERE owner_id = 0 AND storefront_shelf = 'exam_10_10' AND target_segment = 'vact_20' LIMIT 1`,
      )[0]?.id ?? 0;

    if (vactCourseId > 0 && hscaCourseId > 0) {
      dbRunSafe(
        db,
        sql`
          INSERT OR IGNORE INTO product_bundles (
            slug, title, subtitle, badge_text, grade, list_price_vnd, price_vnd,
            grant_learning_mode, grant_plus_days, tripwire_credit_eligible,
            is_featured, storefront_order, status, created_at, updated_at
          ) VALUES (
            'combo-kep-dgnl-vact-hsca',
            'Combo Kép ĐGNL Phía Nam: 20 Đề V-ACT ĐHQG + 10+10 Đề H-SCA ĐHSP',
            'Trọn gói 40 đề chuyên sâu cho thí sinh 2K9 dự thi cả hai kỳ Đánh giá năng lực lớn nhất phía Nam (ĐHQG TP.HCM & ĐH Sư phạm / Y Phạm Ngọc Thạch).',
            'COMBO KÉP ĐGNL · TIẾT KIỆM 99.000Đ',
            'Lớp 12',
            548000,
            449000,
            'exam_only',
            120,
            1,
            0,
            2,
            'published',
            ${now},
            ${now}
          )
        `,
      );
      const dgnlBundleId =
        dbAllSafe<{ id: number }>(
          db,
          sql`SELECT id FROM product_bundles WHERE slug = 'combo-kep-dgnl-vact-hsca' LIMIT 1`,
        )[0]?.id ?? 0;
      if (dgnlBundleId > 0 && tableExistsSafe(db, "product_bundle_items")) {
        dbRunSafe(
          db,
          sql`INSERT OR IGNORE INTO product_bundle_items (bundle_id, course_id, granted_tier) VALUES (${dgnlBundleId}, ${vactCourseId}, 'advanced')`,
        );
        dbRunSafe(
          db,
          sql`INSERT OR IGNORE INTO product_bundle_items (bundle_id, course_id, granted_tier) VALUES (${dgnlBundleId}, ${hscaCourseId}, 'advanced')`,
        );
      }
    }

    // 9. Dọn sạch hướng dẫn "mã kích hoạt 4 bước thủ công" cũ trong bảng site_content (nếu có)
    if (tableExistsSafe(db, "site_content")) {
      dbRunSafe(
        db,
        sql`
          INSERT OR REPLACE INTO site_content (key, value, visible)
          VALUES (
            'courseInfo',
            'Chọn đúng lộ trình theo khối lớp 10–11–12 & kỳ thi — Quét VietQR 1 bước mở khóa tự động sau 3 giây, không cần chờ duyệt hay nhập mã kích hoạt thủ công.',
            1
          )
        `,
      );
      dbRunSafe(
        db,
        sql`INSERT OR REPLACE INTO site_content (key, value, visible) VALUES ('howSection', 'Mua khóa học tự động qua VietQR', 0)`,
      );
    }

    dbRunSafe(
      db,
      sql`INSERT OR REPLACE INTO ux_round2_migrations (flag_key, applied_at) VALUES ('showroom_v2_vact20_hsca_split_2026_12_23', ${now})`,
    );
  } catch {
    // Fail-safe so server boot is never blocked
  }
}

/**
 * V3 (23/12/2026): mặt tiền dễ hiểu, đúng 4 thẻ = 4 kỳ thi.
 * - Gộp Tốt nghiệp thành kho đề sống tn_7plus, ẩn tn_85plus khỏi mặt tiền.
 * - Câu chữ bỏ thuật ngữ kỹ thuật; SGK/combo ghi rõ Kho Đề Trường & Sở cập nhật liên tục.
 * - Bật ôn công thức 90 giây (recommended) cho link thuộc gói đề.
 * Idempotent bằng flag riêng; không xóa dữ liệu cũ.
 */
export function runShowroomV3LivingCatalogMigration(db: unknown): void {
  if (!db || typeof db !== "object") return;
  if (!tableExistsSafe(db, "courses") || !tableExistsSafe(db, "product_bundles")) return;
  try {
    dbRunSafe(
      db,
      sql`CREATE TABLE IF NOT EXISTS ux_round2_migrations (flag_key TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)`,
    );
    const done = dbAllSafe<{ flag_key: string }>(
      db,
      sql`SELECT flag_key FROM ux_round2_migrations WHERE flag_key = 'showroom_v3_living_tn2627_clear_copy_ai_2026_12_23' LIMIT 1`,
    );
    if (done.length > 0) return;
    const now = Date.now();

    const courseUpdates: Array<{
      segment: string;
      title: string;
      grade: string;
      badge: string;
      description: string;
      price: number;
      list: number;
      duo: number;
      order: number;
      status: string;
      shelf: string;
    }> = [
      {
        segment: "tn_7plus",
        title: "Kho Đề Thi Thử Tốt Nghiệp THPT 2026–2027 Các Trường & Sở (Cập Nhật Liên Tục)",
        grade: "Lớp 12 (2K9) · Cập nhật đề mới suốt năm học 2026–2027, giá không đổi",
        badge: "TỐT NGHIỆP THPT 2026–2027 · ĐỀ MỚI CÁC TRƯỜNG & SỞ",
        description:
          "Không giới hạn ở 10 hay 20 đề cố định! Từ nay tới ngày thi Tốt nghiệp, cứ có Trường THPT hoặc Sở GD&ĐT nào vừa thi đề mới hay trong năm học 2026–2027 là thầy cập nhật thêm ngay vào gói — có đủ lời giải chi tiết, video thầy chữa những câu hay bẫy và đề tương tự đổi số để em làm lại cho chắc. Mua 1 lần dùng cả mùa thi, không thu thêm phí.",
        price: 199000,
        list: 350000,
        duo: 338000,
        order: 1,
        status: "published",
        shelf: "exam_10_10",
      },
      {
        segment: "vact_20",
        title: "Trọn Bộ 20 Đề Thi Đánh Giá Năng Lực ĐHQG TP.HCM (V-ACT 2027)",
        grade: "Lớp 12 (2K9) · Ôn trọn cả Đợt 1 (28/03) & Đợt 2 (23/05)",
        badge: "ĐÁNH GIÁ NĂNG LỰC ĐHQG TP.HCM (V-ACT)",
        description:
          "Gồm đủ 20 đề thi sát cấu trúc thật (2.175 câu hỏi) kèm video thầy giảng chi tiết từng bước với hình vẽ và bảng biến thiên trực quan cho cả 3 phần khó nhất: Toán học, Tư duy Logic và Phân tích bảng số liệu.",
        price: 299000,
        list: 499000,
        duo: 518000,
        order: 2,
        status: "published",
        shelf: "exam_10_10",
      },
      {
        segment: "hsca_10_10",
        title: "Bộ 20 Đề Toán Chuyên Biệt ĐH Sư Phạm TP.HCM (H-SCA 2027)",
        grade: "Lớp 12 (2K9) · Đề thi riêng môn Toán 40 câu",
        badge: "ĐÁNH GIÁ NĂNG LỰC ĐH SƯ PHẠM TP.HCM (H-SCA)",
        description:
          "Gồm 10 đề chính thức bám sát đề thi môn Toán 40 câu 4 phần của ĐH Sư phạm TP.HCM (trắc nghiệm, ghép các mệnh đề đúng, bài toán thực tế và câu trả lời ngắn) cộng thêm 10 đề tương tự đổi số để tự luyện lại thật chắc tay, kèm video và mẹo bấm máy tính.",
        price: 249000,
        list: 420000,
        duo: 418000,
        order: 3,
        status: "published",
        shelf: "exam_10_10",
      },
      {
        segment: "sat_math",
        title: "Bộ 20 Đề Toán Tiếng Anh Digital SAT Math (Chuẩn Thi Máy Tính)",
        grade: "Lớp 11 & Lớp 12 · Săn điểm SAT Math 750–800",
        badge: "CHỨNG CHỈ QUỐC TẾ · DIGITAL SAT MATH",
        description:
          "Gồm 10 đề chính thức chia 2 phần (Module 1 & 2) giống hệt phòng thi trên máy tính của College Board (tích hợp sẵn máy tính vẽ đồ thị SAT chuẩn Bluebook), kèm lời giải tiếng Việt dễ hiểu, video mẹo giải nhanh các câu điểm cao và 10 đề tương tự đổi số để luyện phản xạ.",
        price: 399000,
        list: 799000,
        duo: 698000,
        order: 4,
        status: "published",
        shelf: "exam_10_10",
      },
      {
        segment: "sgk_12",
        title: "Khóa Toán 12 Kết Nối Tri Thức — Học Chắc Cả Năm Trên Lớp",
        grade: "Lớp 12 (2K9) · Sách giáo khoa & Chuyên đề",
        badge: "32 BÀI HỌC · SÁCH GIÁO KHOA & CHUYÊN ĐỀ",
        description:
          "Học chắc Sách giáo khoa & Chuyên đề Toán 12 cả năm: video từng bài, Tờ tóm tắt công thức 1 trang A4, chốt nhanh lý thuyết và bài tập tự chấm kèm câu tương tự đổi số.",
        price: 249000,
        list: 399000,
        duo: 0,
        order: 1,
        status: "published",
        shelf: "sgk_sbt",
      },
      {
        segment: "sgk_11",
        title: "Khóa Toán 11 Kết Nối Tri Thức — Học Chắc Cả Năm Trên Lớp",
        grade: "Lớp 11 (2K10) · Sách giáo khoa & Chuyên đề",
        badge: "54 BÀI HỌC · SÁCH GIÁO KHOA & CHUYÊN ĐỀ",
        description:
          "Học chắc Sách giáo khoa & Chuyên đề Toán 11 cả năm: video từng bài, Tờ tóm tắt công thức 1 trang A4, chốt nhanh lý thuyết và bài tập tự chấm kèm câu tương tự đổi số.",
        price: 249000,
        list: 399000,
        duo: 0,
        order: 2,
        status: "published",
        shelf: "sgk_sbt",
      },
      {
        segment: "sgk_10",
        title: "Khóa Toán 10 Kết Nối Tri Thức — Học Chắc Cả Năm Trên Lớp",
        grade: "Lớp 10 (2K11) · Sách giáo khoa & Chuyên đề",
        badge: "44 BÀI HỌC · SÁCH GIÁO KHOA & CHUYÊN ĐỀ",
        description:
          "Học chắc Sách giáo khoa & Chuyên đề Toán 10 cả năm: video từng bài, Tờ tóm tắt công thức 1 trang A4, chốt nhanh lý thuyết và bài tập tự chấm kèm câu tương tự đổi số.",
        price: 249000,
        list: 399000,
        duo: 0,
        order: 3,
        status: "published",
        shelf: "sgk_sbt",
      },
    ];

    for (const c of courseUpdates) {
      // SGK giữ nguyên giá/duo hiện có nếu đã cấu hình khác; chỉ khóa giá 4 gói đề theo phiếu.
      if (c.shelf === "sgk_sbt") {
        dbRunSafe(
          db,
          sql`
            UPDATE courses
            SET title = ${c.title}, grade = ${c.grade}, badge_text = ${c.badge},
                description = ${c.description}, status = ${c.status},
                storefront_shelf = ${c.shelf}, storefront_order = ${c.order},
                updated_at = ${now}
            WHERE owner_id = 0 AND target_segment = ${c.segment} AND storefront_shelf = ${c.shelf}
          `,
        );
      } else {
        dbRunSafe(
          db,
          sql`
            UPDATE courses
            SET title = ${c.title}, grade = ${c.grade}, badge_text = ${c.badge},
                description = ${c.description}, price_vnd = ${c.price},
                list_price_vnd = ${c.list}, duo_price_vnd = ${c.duo},
                status = ${c.status}, storefront_shelf = ${c.shelf},
                storefront_order = ${c.order}, updated_at = ${now}
            WHERE owner_id = 0 AND target_segment = ${c.segment} AND storefront_shelf = ${c.shelf}
          `,
        );
      }
    }

    dbRunSafe(
      db,
      sql`
        UPDATE courses
        SET status = 'draft', storefront_shelf = 'none', updated_at = ${now}
        WHERE owner_id = 0 AND target_segment = 'tn_85plus'
      `,
    );

    const bundles: Array<{ slug: string; title: string; subtitle: string; badge: string; price: number; order: number }> = [
      {
        slug: "combo-kep-tn-dgnl",
        title: "Combo Tốt Nghiệp + V-ACT: Kho Đề Trường & Sở 2026–2027 + 20 Đề ĐHQG TP.HCM",
        subtitle:
          "Gồm Kho Đề Thi Thử Trường & Sở 2026–2027 cập nhật liên tục suốt mùa thi và Trọn Bộ 20 Đề Đánh Giá Năng Lực ĐHQG TP.HCM (V-ACT) kèm video giải chi tiết.",
        badge: "COMBO TỐT NGHIỆP + V-ACT",
        price: 399000,
        order: 1,
      },
      {
        slug: "combo-kep-dgnl-vact-hsca",
        title: "Combo Kép ĐGNL Phía Nam: 20 Đề V-ACT ĐHQG + 20 Đề H-SCA ĐH Sư Phạm",
        subtitle:
          "Dành cho học sinh Lớp 12 phía Nam dự thi đồng thời cả 2 kỳ Đánh giá năng lực lớn nhất: Trọn bộ 20 đề ĐHQG TP.HCM (V-ACT) và 20 đề Toán chuyên biệt ĐH Sư phạm TP.HCM (H-SCA).",
        badge: "COMBO KÉP ĐGNL PHÍA NAM",
        price: 449000,
        order: 2,
      },
      {
        slug: "combo-ve-dich-75-tn",
        title: "Combo Về Đích: Khóa Toán 12 Cả Năm + Kho Đề Trường & Sở 2026–2027",
        subtitle:
          "Học chắc Sách giáo khoa & Chuyên đề Toán 12 cả năm, rồi luyện Kho Đề Thi Thử Trường & Sở 2026–2027 cập nhật liên tục tới ngày thi.",
        badge: "COMBO VỀ ĐÍCH 2K9",
        price: 499000,
        order: 3,
      },
      {
        slug: "combo-toan-dien-2k9",
        title: "Combo Toàn Diện 2K9: Toán 12 Cả Năm + Kho Đề Trường & Sở + 20 Đề V-ACT",
        subtitle:
          "Gồm Khóa Toán 12 Kết Nối Tri Thức cả năm, Kho Đề Thi Thử Trường & Sở 2026–2027 cập nhật liên tục và Trọn Bộ 20 Đề Đánh Giá Năng Lực ĐHQG TP.HCM kèm video giải chi tiết.",
        badge: "COMBO TOÀN DIỆN 2K9",
        price: 649000,
        order: 4,
      },
    ];
    for (const b of bundles) {
      dbRunSafe(
        db,
        sql`
          UPDATE product_bundles
          SET title = ${b.title}, subtitle = ${b.subtitle}, badge_text = ${b.badge},
              price_vnd = ${b.price}, storefront_order = ${b.order}, updated_at = ${now}
          WHERE slug = ${b.slug}
        `,
      );
    }

    // Combo nào còn trỏ gói TN 8.5+ đã ẩn thì chuyển sang kho sống tn_7plus, tránh cấp quyền vào thẻ không còn mặt tiền.
    if (tableExistsSafe(db, "product_bundle_items")) {
      const tnLive = dbAllSafe<{ id: number }>(
        db,
        sql`SELECT id FROM courses WHERE owner_id = 0 AND target_segment = 'tn_7plus' AND storefront_shelf = 'exam_10_10' ORDER BY id ASC LIMIT 1`,
      )[0]?.id;
      const tnHidden = dbAllSafe<{ id: number }>(
        db,
        sql`SELECT id FROM courses WHERE owner_id = 0 AND target_segment = 'tn_85plus' ORDER BY id ASC LIMIT 1`,
      )[0]?.id;
      if (tnLive && tnHidden) {
        dbRunSafe(
          db,
          sql`
            DELETE FROM product_bundle_items
            WHERE course_id = ${tnHidden}
              AND bundle_id IN (SELECT bundle_id FROM product_bundle_items WHERE course_id = ${tnLive})
          `,
        );
        dbRunSafe(
          db,
          sql`UPDATE product_bundle_items SET course_id = ${tnLive} WHERE course_id = ${tnHidden}`,
        );
      }
      if (tnLive) {
        // Combo TN/Về đích/Toàn diện gồm kho sống; Combo Kép ĐGNL chỉ V-ACT + H-SCA (V3.1).
        dbRunSafe(
          db,
          sql`
            INSERT OR IGNORE INTO product_bundle_items (bundle_id, course_id, granted_tier)
            SELECT id, ${tnLive}, 'advanced' FROM product_bundles
            WHERE slug IN ('combo-kep-tn-dgnl', 'combo-ve-dich-75-tn', 'combo-toan-dien-2k9')
          `,
        );
      }
    }

    if (tableExistsSafe(db, "exam_share_links")) {
      try {
        dbRunSafe(
          db,
          sql`
            UPDATE exam_share_links
            SET formula_gate_mode = 'recommended'
            WHERE required_course_id IS NOT NULL
          `,
        );
      } catch {
        // DB test tối giản chưa có cột formula_gate_mode
      }
    }

    dbRunSafe(
      db,
      sql`INSERT OR REPLACE INTO ux_round2_migrations (flag_key, applied_at) VALUES ('showroom_v3_living_tn2627_clear_copy_ai_2026_12_23', ${now})`,
    );
  } catch {
    // Fail-safe: không chặn server boot; flag chưa ghi nên lần khởi động sau sẽ thử lại.
  }
}

/**
 * V3.1 (23/12/2026): Combo Kép ĐGNL 449k chỉ gồm V-ACT (#24) + H-SCA (#30),
 * gỡ kho Trường & Sở (#22) bị V3 gắn thừa và chuẩn hoá subtitle.
 */
export function runShowroomV31CatalogMigration(db: unknown): void {
  if (!db || typeof db !== "object") return;
  if (!tableExistsSafe(db, "courses") || !tableExistsSafe(db, "product_bundles")) return;
  try {
    dbRunSafe(
      db,
      sql`CREATE TABLE IF NOT EXISTS ux_round2_migrations (flag_key TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)`,
    );
    const done = dbAllSafe<{ flag_key: string }>(
      db,
      sql`SELECT flag_key FROM ux_round2_migrations WHERE flag_key = 'showroom_v31_ddgvt_only_preview_combo_2026_12_23' LIMIT 1`,
    );
    if (done.length > 0) return;
    const now = Date.now();
    dbRunSafe(
      db,
      sql`
        UPDATE product_bundles
        SET subtitle = 'Dành cho học sinh Lớp 12 phía Nam dự thi đồng thời cả 2 kỳ Đánh giá năng lực lớn nhất: Trọn bộ 20 đề ĐHQG TP.HCM (V-ACT) và 20 đề Toán chuyên biệt ĐH Sư phạm TP.HCM (H-SCA).',
            price_vnd = 449000, list_price_vnd = 548000, updated_at = ${now}
        WHERE slug = 'combo-kep-dgnl-vact-hsca'
      `,
    );
    if (tableExistsSafe(db, "product_bundle_items")) {
      const bundle = dbAllSafe<{ id: number }>(
        db,
        sql`SELECT id FROM product_bundles WHERE slug = 'combo-kep-dgnl-vact-hsca' LIMIT 1`,
      )[0];
      if (bundle) {
        // Gỡ mọi course không phải V-ACT/H-SCA (đặc biệt tn_7plus kho Trường & Sở).
        dbRunSafe(
          db,
          sql`
            DELETE FROM product_bundle_items
            WHERE bundle_id = ${bundle.id}
              AND course_id NOT IN (
                SELECT id FROM courses
                WHERE owner_id = 0 AND storefront_shelf = 'exam_10_10'
                  AND target_segment IN ('vact_20', 'hsca_10_10')
              )
          `,
        );
        dbRunSafe(
          db,
          sql`
            INSERT OR IGNORE INTO product_bundle_items (bundle_id, course_id, granted_tier)
            SELECT ${bundle.id}, id, 'advanced' FROM courses
            WHERE owner_id = 0 AND storefront_shelf = 'exam_10_10'
              AND target_segment IN ('vact_20', 'hsca_10_10')
          `,
        );
      }
    }
    dbRunSafe(
      db,
      sql`INSERT OR REPLACE INTO ux_round2_migrations (flag_key, applied_at) VALUES ('showroom_v31_ddgvt_only_preview_combo_2026_12_23', ${now})`,
    );
  } catch {
    // Fail-safe: không chặn boot; flag chưa ghi nên lần sau thử lại.
  }
}

/**
 * V3.2 (24/12/2026): vá dứt điểm seed ghi đè + tên thư viện công khai.
 * - Áp lại copy V3/V3.1 (V2 từng chạy lại mỗi boot vì flag không ghi được).
 * - Làm sạch title gốc library_exams của đề DĐGVT (Thư viện công khai hết mã thô);
 *   syncLiving giữ các đề đã gắn theo course_exam_items nên không mất kho.
 */
export function runShowroomV32CatalogMigration(db: unknown): void {
  if (!db || typeof db !== "object") return;
  if (!tableExistsSafe(db, "courses") || !tableExistsSafe(db, "product_bundles")) return;
  try {
    dbRunSafe(
      db,
      sql`CREATE TABLE IF NOT EXISTS ux_round2_migrations (flag_key TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)`,
    );
    const done = dbAllSafe<{ flag_key: string }>(
      db,
      sql`SELECT flag_key FROM ux_round2_migrations WHERE flag_key = 'showroom_v32_modal_preview_review_logo_2026_12_24' LIMIT 1`,
    );
    if (done.length > 0) return;
    // Buộc V3 + V3.1 chạy lại đúng một lần để khôi phục tên/mô tả đã bị V2 ghi đè.
    dbRunSafe(
      db,
      sql`DELETE FROM ux_round2_migrations WHERE flag_key IN ('showroom_v3_living_tn2627_clear_copy_ai_2026_12_23', 'showroom_v31_ddgvt_only_preview_combo_2026_12_23')`,
    );
    runShowroomV3LivingCatalogMigration(db);
    runShowroomV31CatalogMigration(db);
    if (tableExistsSafe(db, "library_exams")) {
      const rows = dbAllSafe<{ id: number; title: string; school: string | null; province: string | null }>(
        db,
        // Chỉ làm sạch đề đã gắn vào kho (đề DĐGVT mới chưa gắn sẽ được syncLiving gắn + làm sạch,
        // tránh mất dấu nhận diện DĐGVT trước khi sync kịp nối slot).
        sql`SELECT le.id, le.title, le.school, le.province FROM library_exams le
            WHERE (UPPER(le.title) LIKE '%DĐGVT%' OR UPPER(le.title) LIKE '%DDGVT%')
              AND EXISTS (SELECT 1 FROM course_exam_items cei WHERE cei.library_exam_id = le.id)`,
      );
      for (const row of rows) {
        const clean = cleanLivingDdgvtTitle(row.title, row.school, row.province);
        if (clean && clean !== row.title) {
          dbRunSafe(db, sql`UPDATE library_exams SET title = ${clean} WHERE id = ${row.id}`);
        }
      }
    }
    dbRunSafe(
      db,
      sql`INSERT OR REPLACE INTO ux_round2_migrations (flag_key, applied_at) VALUES ('showroom_v32_modal_preview_review_logo_2026_12_24', ${Date.now()})`,
    );
  } catch {
    // Fail-safe: không chặn boot; flag chưa ghi nên lần sau thử lại.
  }
}
