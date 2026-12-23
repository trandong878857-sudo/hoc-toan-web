// Bộ dữ liệu Thẻ Công Thức Thông Minh 3 Tầng (Khảo công thức 90 giây trước giờ làm đề)
// Biên soạn & chuẩn hóa từ:
// 1. "LD": Sổ tay Tổng hợp Công thức THPT môn Toán 2027 (Trần Vương Lập Đông, 48 trang)
//    — gồm công thức cốt lõi, mẹo nhận dạng đồ thị, sơ đồ cây Bayes, Dijkstra và Chủ đề 11 giải nhanh thực tế (Elip, Paraboloid, Chỏm cầu, Phao, Nêm).
// 2. "TTY": Tổng hợp Lý thuyết THPT môn Toán 10–11–12 (ThS. Trần Thanh Yên, 151 trang)
//    — bổ sung chuyên đề điều kiện tham số m (Đơn điệu trên K, Cực trị bậc 3 & trùng phương, Vi-ét, Lãi kép, Simson, Cực trị Oxyz) & tư duy V-ACT.
//
// Mỗi thẻ gắn khớp 100% với mã kiến thức (knowledgeCode) trong server/src/adaptive/seedKnowledge.ts
// và kết nối trực tiếp với đường cong quên Ebbinghaus trong server/src/adaptive/forgetting.ts.

import { daysBetween, DEFAULT_HALF_LIFE_DAYS, effectiveMastery } from "./forgetting";
export {
  FORMULA_ROWS_BY_SLUG,
  getFormulaRowsForCard,
  splitFormulaTexSmart,
  type FormulaRow,
} from "./formulaRows";

export type FormulaTier = "core" | "fast_trick" | "param_m";
export type FormulaSourceBook = "LD" | "TTY" | "BOTH";
export type ExamFormulaMode = "lesson_periodic" | "thpt_graduation" | "vact_dgnl";

export interface FormulaSeedCard {
  /** Mã định danh ổn định để seed idempotent vào bảng formula_cards */
  slug: string;
  /** Mã kiến thức khớp server/src/adaptive/seedKnowledge.ts (vd: "12.1", "12.13", "10.17", "VACT.DATA.RATIO") */
  knowledgeCode: string;
  /** Khối lớp hiển thị trong Sổ tay công thức */
  grade: "10" | "11" | "12" | "V-ACT";
  /** Phân tầng công thức theo mục tiêu đề thi:
   * - "core": Công thức chuẩn SGK (bài học, 15p, GK, HK, nền tảng TN THPT)
   * - "fast_trick": Công thức giải nhanh thực tế & mẹo đồ thị/CASIO (TN THPT 8.5+ & V-ACT)
   * - "param_m": Điều kiện chứa tham số m & bẫy suy luận (chuyên V-ACT / ĐGNL & câu vận dụng cao)
   */
  tier: FormulaTier;
  /** Nguồn gốc sổ tay công thức */
  sourceBook: FormulaSourceBook;
  /** Tiêu đề ngắn gọn trên thẻ */
  title: string;
  /** Biểu thức công thức LaTeX chuẩn */
  formulaTex: string;
  /** Mẹo nhớ nhanh / cảnh báo bẫy hay sai (1 câu súc tích) */
  tipTex: string;
  /** Câu hỏi trắc nghiệm khảo nhanh 10–15 giây trước giờ làm đề */
  quizPromptTex: string;
  /** 4 phương án trả lời (máy chủ tự xáo trộn thứ tự khi phát đề khảo) */
  quizOptions: [string, string, string, string];
  /** Chỉ số phương án đúng trong mảng gốc (0..3) */
  correctIndex: 0 | 1 | 2 | 3;
}

export const FORMULA_SEED_CARDS: FormulaSeedCard[] = [
  {
    "slug": "10-1-phu-dinh-menh-de-luong-tu",
    "knowledgeCode": "10.1",
    "grade": "10",
    "tier": "core",
    "sourceBook": "TTY",
    "title": "Phủ định mệnh đề chứa ∀, ∃",
    "formulaTex": "$\\overline{\\forall x \\in X,\\ P(x)} \\equiv \\exists x \\in X,\\ \\overline{P(x)}$; $\\quad \\overline{\\exists x \\in X,\\ P(x)} \\equiv \\forall x \\in X,\\ \\overline{P(x)}$",
    "tipTex": "Đổi $\\forall \\leftrightarrow \\exists$ VÀ phủ định cả tính chất $P(x)$ phía sau (chú ý $>$ đổi thành $\\le$).",
    "quizPromptTex": "Mệnh đề phủ định của $P: \\text{``}\\forall x \\in \\mathbb{R},\\ x^2 - 2x + 3 > 0\\text{''}$ là:",
    "quizOptions": [
      "$\\exists x \\in \\mathbb{R},\\ x^2 - 2x + 3 \\le 0$",
      "$\\exists x \\in \\mathbb{R},\\ x^2 - 2x + 3 < 0$",
      "$\\forall x \\in \\mathbb{R},\\ x^2 - 2x + 3 \\le 0$",
      "$\\exists x \\in \\mathbb{R},\\ x^2 - 2x + 3 = 0$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "10-2-so-phan-tu-hop-hai-tap-hop",
    "knowledgeCode": "10.2",
    "grade": "10",
    "tier": "core",
    "sourceBook": "TTY",
    "title": "Công thức đếm hợp hai tập hợp",
    "formulaTex": "$n(A \\cup B) = n(A) + n(B) - n(A \\cap B)$",
    "tipTex": "Bài toán thực tế lớp học giỏi Toán/Lý: lấy tổng hai môn trừ phần giao (giỏi cả hai).",
    "quizPromptTex": "Cho hai tập hữu hạn $A, B$. Số phần tử của tập hợp $A \\cup B$ bằng:",
    "quizOptions": [
      "$n(A) + n(B) - n(A \\cap B)$",
      "$n(A) + n(B) + n(A \\cap B)$",
      "$n(A) \\cdot n(B) - n(A \\cap B)$",
      "$n(A) + n(B) - 2n(A \\cap B)$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "10-4-cuc-tri-bieu-thuc-bac-nhat-mien-da-giac",
    "knowledgeCode": "10.4",
    "grade": "10",
    "tier": "core",
    "sourceBook": "TTY",
    "title": "Cực trị F(x;y) = ax + by trên miền nghiệm hệ BPT",
    "formulaTex": "$F(x;y) = ax + by$ đạt GTLN và GTNN tại một trong các đỉnh của miền đa giác nghiệm.",
    "tipTex": "Tìm tọa độ tất cả đỉnh giao điểm biên của miền nghiệm, thay thẳng vào $F(x;y)$ để so sánh.",
    "quizPromptTex": "Trên miền đa giác lồi xác định bởi hệ BPT bậc nhất hai ẩn, biểu thức $F(x;y)=ax+by$ đạt GTLN tại:",
    "quizOptions": [
      "Một trong các đỉnh của miền đa giác nghiệm",
      "Chỉ tại trọng tâm của miền đa giác nghiệm",
      "Chỉ tại giao điểm của miền nghiệm với trục hoành",
      "Gốc tọa độ $O(0;0)$ trong mọi trường hợp"
    ],
    "correctIndex": 0
  },
  {
    "slug": "10-6-dinh-ly-cosin-va-sin-tam-giac",
    "knowledgeCode": "10.6",
    "grade": "10",
    "tier": "core",
    "sourceBook": "TTY",
    "title": "Định lý Cosin và Định lý Sin trong tam giác",
    "formulaTex": "$a^2 = b^2 + c^2 - 2bc\\cos A$; $\\quad \\dfrac{a}{\\sin A} = \\dfrac{b}{\\sin B} = \\dfrac{c}{\\sin C} = 2R$",
    "tipTex": "Biết 2 cạnh + góc xen giữa dùng Cosin; biết cạnh và góc đối diện hoặc tìm $R$ dùng Sin (nhớ là $2R$, không phải $R$).",
    "quizPromptTex": "Trong $\\triangle ABC$ có bán kính đường tròn ngoại tiếp $R$, khẳng định nào đúng?",
    "quizOptions": [
      "$a^2 = b^2 + c^2 - 2bc\\cos A$ và $\\dfrac{a}{\\sin A} = 2R$",
      "$a^2 = b^2 + c^2 + 2bc\\cos A$ và $\\dfrac{a}{\\sin A} = 2R$",
      "$a^2 = b^2 + c^2 - 2bc\\cos A$ và $\\dfrac{a}{\\sin A} = R$",
      "$a^2 = b^2 + c^2 - bc\\cos A$ và $\\dfrac{a}{\\cos A} = 2R$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "10-6-dien-tich-tam-giac-heron-va-tam-giac-deu",
    "knowledgeCode": "10.6",
    "grade": "10",
    "tier": "fast_trick",
    "sourceBook": "BOTH",
    "title": "5 công thức diện tích tam giác & Tam giác đều",
    "formulaTex": "$S = \\dfrac{1}{2}bc\\sin A = \\dfrac{abc}{4R} = pr = \\sqrt{p(p-a)(p-b)(p-c)}$; $\\quad \\triangle\\text{ đều cạnh } a:\\ S = \\dfrac{a^2\\sqrt{3}}{4},\\ h = \\dfrac{a\\sqrt{3}}{2}$",
    "tipTex": "Tam giác đều cạnh $a$ xuất hiện liên tục ở đáy hình chóp/lăng trụ lớp 11–12: nhớ thuộc lòng $S = \\frac{a^2\\sqrt{3}}{4}$.",
    "quizPromptTex": "Tam giác đều cạnh $a$ có chiều cao $h$ và diện tích $S$ lần lượt là:",
    "quizOptions": [
      "$h = \\dfrac{a\\sqrt{3}}{2}$ và $S = \\dfrac{a^2\\sqrt{3}}{4}$",
      "$h = \\dfrac{a\\sqrt{3}}{4}$ và $S = \\dfrac{a^2\\sqrt{3}}{2}$",
      "$h = \\dfrac{a\\sqrt{2}}{2}$ và $S = \\dfrac{a^2\\sqrt{3}}{4}$",
      "$h = \\dfrac{a\\sqrt{3}}{2}$ và $S = \\dfrac{a^2\\sqrt{3}}{2}$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "10-11-tich-vo-huong-va-goc-hai-vecto",
    "knowledgeCode": "10.11",
    "grade": "10",
    "tier": "core",
    "sourceBook": "TTY",
    "title": "Tích vô hướng và góc giữa hai vectơ trong Oxy",
    "formulaTex": "$\\vec{a}\\cdot\\vec{b} = x_1x_2 + y_1y_2$; $\\quad \\cos(\\vec{a},\\vec{b}) = \\dfrac{x_1x_2 + y_1y_2}{\\sqrt{x_1^2+y_1^2}\\cdot\\sqrt{x_2^2+y_2^2}}$",
    "tipTex": "Góc giữa 2 vectơ KHÔNG có trị tuyệt đối trên tử (có thể tù); góc giữa 2 đường thẳng mới lấy trị tuyệt đối!",
    "quizPromptTex": "Cho hai vectơ khác $\\vec{0}$ là $\\vec{a}=(x_1;y_1)$ và $\\vec{b}=(x_2;y_2)$. Khi đó $\\vec{a} \\perp \\vec{b}$ khi và chỉ khi:",
    "quizOptions": [
      "$x_1x_2 + y_1y_2 = 0$",
      "$x_1y_2 - x_2y_1 = 0$",
      "$x_1x_2 - y_1y_2 = 0$",
      "$\\dfrac{x_1}{x_2} = \\dfrac{y_1}{y_2}$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "10-14-khoang-tu-phan-vi-va-gia-tri-ngoai-le",
    "knowledgeCode": "10.14",
    "grade": "10",
    "tier": "core",
    "sourceBook": "TTY",
    "title": "Khoảng tứ phân vị và ngưỡng giá trị ngoại lệ",
    "formulaTex": "$\\Delta_Q = Q_3 - Q_1$; $\\quad x \\text{ là ngoại lệ khi } x > Q_3 + 1{,}5\\Delta_Q \\text{ hoặc } x < Q_1 - 1{,}5\\Delta_Q$",
    "tipTex": "Hệ số chuẩn kiểm định giá trị bất thường (outlier) luôn là $1{,}5\\Delta_Q$ tính từ $Q_1$ và $Q_3$.",
    "quizPromptTex": "Giá trị $x$ trong mẫu số liệu được coi là giá trị ngoại lệ (bất thường) nếu:",
    "quizOptions": [
      "$x < Q_1 - 1{,}5\\Delta_Q$ hoặc $x > Q_3 + 1{,}5\\Delta_Q$",
      "$x < Q_2 - 1{,}5\\Delta_Q$ hoặc $x > Q_2 + 1{,}5\\Delta_Q$",
      "$x < Q_1 - 0{,}5\\Delta_Q$ hoặc $x > Q_3 + 0{,}5\\Delta_Q$",
      "$x < \\overline{x} - \\Delta_Q$ hoặc $x > \\overline{x} + \\Delta_Q$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "10-16-dinh-parabol-ham-bac-hai",
    "knowledgeCode": "10.16",
    "grade": "10",
    "tier": "core",
    "sourceBook": "TTY",
    "title": "Đỉnh và trục đối xứng của Parabol bậc hai",
    "formulaTex": "$y = ax^2 + bx + c\\ (a \\neq 0)$: đỉnh $I\\left(-\\dfrac{b}{2a}; -\\dfrac{\\Delta}{4a}\\right)$, trục đối xứng $x = -\\dfrac{b}{2a}$",
    "tipTex": "$a > 0$: bề lõm quay lên ($y_{\\min}$ tại đỉnh); $a < 0$: bề lõm úp xuống ($y_{\\max}$ tại đỉnh — bài toán quỹ đạo ném bóng).",
    "quizPromptTex": "Parabol $y = ax^2 + bx + c\\ (a \\neq 0)$ có trục đối xứng là đường thẳng:",
    "quizOptions": [
      "$x = -\\dfrac{b}{2a}$",
      "$x = -\\dfrac{b}{a}$",
      "$y = -\\dfrac{b}{2a}$",
      "$x = \\dfrac{b}{2a}$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "10-17-tam-thuc-bac-hai-khong-doi-dau-tham-so-m",
    "knowledgeCode": "10.17",
    "grade": "10",
    "tier": "param_m",
    "sourceBook": "TTY",
    "title": "Điều kiện tham số m để tam thức bậc hai luôn dương/âm trên ℝ",
    "formulaTex": "$ax^2+bx+c > 0,\\ \\forall x\\in\\mathbb{R} \\Leftrightarrow \\begin{cases}a > 0\\\\ \\Delta < 0\\end{cases}$; $\\quad ax^2+bx+c \\ge 0,\\ \\forall x\\in\\mathbb{R} \\Leftrightarrow \\begin{cases}a > 0\\\\ \\Delta \\le 0\\end{cases}$",
    "tipTex": "Bẫy tham số $m$: Nếu hệ số $a$ chứa $m$ thì BẮT BUỘC xét riêng trường hợp $a = 0$ trước! Có dấu $=$ ở BPT thì $\\Delta$ có dấu $=$.",
    "quizPromptTex": "Với $a \\neq 0$, điều kiện để $ax^2 + bx + c \\le 0,\\ \\forall x \\in \\mathbb{R}$ là:",
    "quizOptions": [
      "$a < 0$ và $\\Delta \\le 0$",
      "$a < 0$ và $\\Delta < 0$",
      "$a < 0$ và $\\Delta \\ge 0$",
      "$a \\le 0$ và $\\Delta \\le 0$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "10-17-viet-va-so-sanh-nghiem-bac-hai-voi-alpha",
    "knowledgeCode": "10.17",
    "grade": "10",
    "tier": "param_m",
    "sourceBook": "TTY",
    "title": "Định lý Vi-ét & So sánh nghiệm bậc hai với số α",
    "formulaTex": "$x_1 + x_2 = -\\dfrac{b}{a},\\ x_1x_2 = \\dfrac{c}{a}$; $\\quad x_1 < \\alpha < x_2 \\Leftrightarrow a\\cdot f(\\alpha) < 0$",
    "tipTex": "Khi $x_1 < \u0007lpha < x_2$, chỉ cần duy nhất 1 điều kiện $a \\cdot f(\\alpha) < 0$ (không cần tính $\\Delta$ vì $a\\cdot f(\\alpha)<0$ đã kéo theo $\\Delta > 0$!).",
    "quizPromptTex": "Phương trình $f(x) = ax^2 + bx + c = 0\\ (a \\neq 0)$ có hai nghiệm $x_1, x_2$ thỏa $x_1 < \\alpha < x_2$ khi và chỉ khi:",
    "quizOptions": [
      "$a \\cdot f(\\alpha) < 0$",
      "$a \\cdot f(\\alpha) > 0$ và $\\Delta > 0$",
      "$f(\\alpha) < 0$ và $\\Delta > 0$",
      "$\\Delta > 0$ và $x_1 + x_2 > 2\\alpha$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "10-18-phuong-trinh-chua-can-thuc",
    "knowledgeCode": "10.18",
    "grade": "10",
    "tier": "core",
    "sourceBook": "TTY",
    "title": "Biến đổi tương đương phương trình căn bậc hai",
    "formulaTex": "$\\sqrt{A} = B \\Leftrightarrow \\begin{cases}B \\ge 0\\\\ A = B^2\\end{cases}$; $\\quad \\sqrt{A} = \\sqrt{B} \\Leftrightarrow \\begin{cases}B \\ge 0\\ (\\text{hoặc } A \\ge 0)\\\\ A = B\\end{cases}$",
    "tipTex": "Với $\\sqrt{A}=B$, đặt điều kiện cho $B \\ge 0$ (vế không căn), KHÔNG cần đặt $A \\ge 0$ vì $A = B^2 \\ge 0$ tự thỏa!",
    "quizPromptTex": "Phương trình $\\sqrt{f(x)} = g(x)$ tương đương với hệ nào sau đây?",
    "quizOptions": [
      "$g(x) \\ge 0$ và $f(x) = [g(x)]^2$",
      "$f(x) \\ge 0$ và $f(x) = [g(x)]^2$",
      "$g(x) > 0$ và $f(x) = [g(x)]^2$",
      "$f(x) \\ge 0,\\ g(x) \\ge 0$ và $f(x) = g(x)$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "10-20-khoang-cach-va-goc-duong-thang-oxy",
    "knowledgeCode": "10.20",
    "grade": "10",
    "tier": "core",
    "sourceBook": "BOTH",
    "title": "Khoảng cách từ điểm đến đường thẳng & góc hai đường Oxy",
    "formulaTex": "$d(M_0,\\Delta) = \\dfrac{|ax_0 + by_0 + c|}{\\sqrt{a^2+b^2}}$; $\\quad \\cos(\\Delta_1,\\Delta_2) = \\dfrac{|a_1a_2 + b_1b_2|}{\\sqrt{a_1^2+b_1^2}\\sqrt{a_2^2+b_2^2}}$",
    "tipTex": "Đưa PT đường thẳng về dạng tổng quát $ax+by+c=0$ trước khi thay tọa độ $M_0$; góc giữa hai đường thẳng luôn $\\le 90^\\circ$ nên tử có $|\\cdot|$.",
    "quizPromptTex": "Khoảng cách từ điểm $M(x_0;y_0)$ đến đường thẳng $\\Delta: ax + by + c = 0$ là:",
    "quizOptions": [
      "$\\dfrac{|ax_0 + by_0 + c|}{\\sqrt{a^2 + b^2}}$",
      "$\\dfrac{|ax_0 + by_0 + c|}{a^2 + b^2}$",
      "$\\dfrac{ax_0 + by_0 + c}{\\sqrt{a^2 + b^2}}$",
      "$\\dfrac{|ax_0 + by_0 + c|}{\\sqrt{x_0^2 + y_0^2}}$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "10-21-phuong-trinh-duong-tron-oxy",
    "knowledgeCode": "10.21",
    "grade": "10",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Hai dạng phương trình đường tròn trong Oxy",
    "formulaTex": "$(x-a)^2 + (y-b)^2 = R^2$ hoặc $x^2 + y^2 - 2ax - 2by + c = 0$ với ĐK $a^2 + b^2 - c > 0,\\ R = \\sqrt{a^2+b^2-c}$",
    "tipTex": "Muốn tìm tâm $I(a;b)$ từ dạng khai triển: lấy hệ số của $x$ và $y$ chia cho $-2$ (nhớ kiểm tra hệ số $x^2, y^2$ phải bằng $1$ và $a^2+b^2-c > 0$).",
    "quizPromptTex": "Phương trình $x^2 + y^2 - 2ax - 2by + c = 0$ là phương trình đường tròn khi và chỉ khi:",
    "quizOptions": [
      "$a^2 + b^2 - c > 0$",
      "$a^2 + b^2 - c \\ge 0$",
      "$a^2 + b^2 + c > 0$",
      "$a^2 + b^2 - 4c > 0$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "10-22-ba-duong-conic-elip-hypebol-parabol",
    "knowledgeCode": "10.22",
    "grade": "10",
    "tier": "core",
    "sourceBook": "BOTH",
    "title": "Tiêu cự 2c và phương trình chính tắc Elip, Hypebol, Parabol",
    "formulaTex": "Elip: $\\dfrac{x^2}{a^2}+\\dfrac{y^2}{b^2}=1\\ (c^2=a^2-b^2)$; Hypebol: $\\dfrac{x^2}{a^2}-\\dfrac{y^2}{b^2}=1\\ (c^2=a^2+b^2)$; Parabol: $y^2=2px,\\ F\\left(\\dfrac{p}{2};0\\right)$",
    "tipTex": "Mẹo nhớ dấu $c^2$: PT Elip dấu $+$ thì $c^2 = a^2 - b^2$; PT Hypebol dấu $-$ thì $c^2 = a^2 + b^2$ (ngược dấu phương trình!). Parabol chuẩn là $x = -p/2$.",
    "quizPromptTex": "Cho Elip $(E): \\dfrac{x^2}{a^2} + \\dfrac{y^2}{b^2} = 1\\ (a > b > 0)$ và Parabol $(P): y^2 = 2px\\ (p > 0)$. Khẳng định đúng là:",
    "quizOptions": [
      "Tiêu cự Elip là $2c = 2\\sqrt{a^2-b^2}$ và đường chuẩn của $(P)$ là $x = -\\dfrac{p}{2}$",
      "Tiêu cự Elip là $2c = 2\\sqrt{a^2+b^2}$ và đường chuẩn của $(P)$ là $x = -\\dfrac{p}{2}$",
      "Tiêu cự Elip là $c = \\sqrt{a^2-b^2}$ và tiêu điểm của $(P)$ là $F(p; 0)$",
      "Tiêu cự Elip là $2c = 2\\sqrt{a^2-b^2}$ và đường chuẩn của $(P)$ là $x = -\\dfrac{p}{4}$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "10-24-hoan-vi-chinh-hop-to-hop",
    "knowledgeCode": "10.24",
    "grade": "10",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Phân biệt Hoán vị Pn, Chỉnh hợp Ank và Tổ hợp Cnk",
    "formulaTex": "$P_n = n!$; $\\quad A_n^k = \\dfrac{n!}{(n-k)!}$ (có thứ tự); $\\quad C_n^k = \\dfrac{n!}{k!(n-k)!}$ (không thứ tự)",
    "tipTex": "Chọn $k$ phần tử rồi xếp chức vụ/vị trí khác nhau $\\to$ Chỉnh hợp $A_n^k$; chỉ chọn thành một nhóm/tập con không phân biệt thứ tự $\\to$ Tổ hợp $C_n^k$.",
    "quizPromptTex": "Với $0 \\le k \\le n$, công thức tính số tổ hợp chập $k$ của $n$ phần tử là:",
    "quizOptions": [
      "$C_n^k = \\dfrac{n!}{k!(n-k)!}$",
      "$C_n^k = \\dfrac{n!}{(n-k)!}$",
      "$C_n^k = \\dfrac{k!}{n!(n-k)!}$",
      "$C_n^k = \\dfrac{n!}{k!}$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "10-25-nhi-thuc-newton-so-hang-tong-quat",
    "knowledgeCode": "10.25",
    "grade": "10",
    "tier": "core",
    "sourceBook": "TTY",
    "title": "Số hạng tổng quát khai triển Nhị thức Newton",
    "formulaTex": "$(a+b)^n = C_n^0 a^n + C_n^1 a^{n-1} b + \\cdots + C_n^n b^n$; $\\quad T_{k+1} = C_n^k a^{n-k} b^k$; $\\quad C_n^0 + C_n^1 + \\cdots + C_n^n = 2^n$",
    "tipTex": "Số hạng thứ $k+1$ ứng với chỉ số tổ hợp $k$ (bắt đầu từ $k=0$). Khi có dấu trừ $(a-b)^n$, nhớ gộp cả $(-b)^k = (-1)^k b^k$.",
    "quizPromptTex": "Số hạng tổng quát thứ $k+1$ trong khai triển $(a + b)^n$ theo số mũ giảm dần của $a$ là:",
    "quizOptions": [
      "$T_{k+1} = C_n^k a^{n-k} b^k$",
      "$T_{k+1} = C_n^{k+1} a^{n-k} b^k$",
      "$T_{k+1} = A_n^k a^{n-k} b^k$",
      "$T_{k+1} = C_n^k a^k b^{n-k}$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "10-26-xac-suat-co-dien-va-bien-co-doi",
    "knowledgeCode": "10.26",
    "grade": "10",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Xác suất cổ điển và quy tắc biến cố đối",
    "formulaTex": "$P(A) = \\dfrac{n(A)}{n(\\Omega)}$; $\\quad P(\\overline{A}) = 1 - P(A)$",
    "tipTex": "Gặp cụm chữ ``ít nhất một...'' hoặc ``không quá...'', hãy tính qua biến cố đối $\\overline{A}$ (``không có cái nào'') để tránh chia thiếu trường hợp.",
    "quizPromptTex": "Với biến cố $A$ và biến cố đối $\\overline{A}$ trong không gian mẫu đồng khả năng $\\Omega$, hệ thức đúng là:",
    "quizOptions": [
      "$P(A) = 1 - P(\\overline{A}) = \\dfrac{n(A)}{n(\\Omega)}$",
      "$P(A) = P(\\overline{A}) = \\dfrac{n(A)}{n(\\Omega)}$",
      "$P(A) = 1 + P(\\overline{A})$",
      "$P(A) = \\dfrac{n(\\Omega)}{n(A)}$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-2-cong-thuc-nhan-doi-va-ha-bac-luong-giac",
    "knowledgeCode": "11.2",
    "grade": "11",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Công thức nhân đôi và hạ bậc Lượng giác",
    "formulaTex": "$\\sin 2x = 2\\sin x\\cos x$; $\\quad \\cos 2x = 2\\cos^2 x - 1 = 1 - 2\\sin^2 x$; $\\quad \\cos^2 x = \\dfrac{1+\\cos 2x}{2},\\ \\sin^2 x = \\dfrac{1-\\cos 2x}{2}$",
    "tipTex": "Hạ bậc dùng cực nhiều khi tính nguyên hàm $\\int \\sin^2 x\\,dx$ và $\\int \\cos^2 x\\,dx$: nhớ $\\cos^2$ mang dấu $+$, $\\sin^2$ mang dấu $-$.",
    "quizPromptTex": "Công thức hạ bậc nào sau đây ĐÚNG với mọi $x \\in \\mathbb{R}$?",
    "quizOptions": [
      "$\\sin^2 x = \\dfrac{1 - \\cos 2x}{2}$ và $\\cos^2 x = \\dfrac{1 + \\cos 2x}{2}$",
      "$\\sin^2 x = \\dfrac{1 + \\cos 2x}{2}$ và $\\cos^2 x = \\dfrac{1 - \\cos 2x}{2}$",
      "$\\sin^2 x = 1 - \\cos 2x$ và $\\cos^2 x = 1 + \\cos 2x$",
      "$\\sin^2 x = \\dfrac{1 - \\sin 2x}{2}$ và $\\cos^2 x = \\dfrac{1 + \\sin 2x}{2}$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-4-nghiem-pt-luong-giac-co-ban",
    "knowledgeCode": "11.4",
    "grade": "11",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Họ nghiệm phương trình lượng giác cơ bản",
    "formulaTex": "$\\sin x = \\sin\\alpha \\Leftrightarrow \\left[\\begin{array}{l}x = \\alpha + k2\\pi\\\\ x = \\pi - \\alpha + k2\\pi\\end{array}\\right.$; $\\quad \\cos x = \\cos\\alpha \\Leftrightarrow x = \\pm\\alpha + k2\\pi$; $\\quad \\tan x = \\tan\\alpha \\Leftrightarrow x = \\alpha + k\\pi$",
    "tipTex": "Sin bù ($\\alpha$ và $\\pi-\\alpha$, đuôi $k2\\pi$), Cos đối ($\\pm\\alpha$, đuôi $k2\\pi$), riêng Tan và Cot chỉ có 1 họ nghiệm đuôi $k\\pi$ (và đặc biệt $\\sin x=0 \\Leftrightarrow x=k\\pi, \\cos x=0 \\Leftrightarrow x=\\frac{\\pi}{2}+k\\pi$).",
    "quizPromptTex": "Nghiệm của phương trình $\\cos x = \\cos\\alpha$ ($k \\in \\mathbb{Z}$) là:",
    "quizOptions": [
      "$x = \\alpha + k2\\pi$ hoặc $x = -\\alpha + k2\\pi$",
      "$x = \\alpha + k2\\pi$ hoặc $x = \\pi - \\alpha + k2\\pi$",
      "$x = \\alpha + k\\pi$ hoặc $x = -\\alpha + k\\pi$",
      "$x = \\alpha + k\\pi$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-4-dieu-kien-co-nghiem-asin-bcos-tham-so-m",
    "knowledgeCode": "11.4",
    "grade": "11",
    "tier": "param_m",
    "sourceBook": "TTY",
    "title": "Điều kiện có nghiệm & GTLN-GTNN của a sin x + b cos x = c",
    "formulaTex": "$a\\sin x + b\\cos x = c \\text{ có nghiệm } \\Leftrightarrow a^2 + b^2 \\ge c^2$; $\\quad -\\sqrt{a^2+b^2} \\le a\\sin x + b\\cos x \\le \\sqrt{a^2+b^2}$",
    "tipTex": "Bài tìm $m$ cho PT bậc nhất $\\sin 2x, \\cos 2x$ hoặc đưa từ $\\sin^2 x, \\sin x\\cos x, \\cos^2 x$: hạ bậc về $A\\sin 2x + B\\cos 2x = C$ rồi áp $A^2+B^2 \\ge C^2$.",
    "quizPromptTex": "Phương trình $a\\sin x + b\\cos x = c$ ($a^2 + b^2 > 0$) có nghiệm khi và chỉ khi:",
    "quizOptions": [
      "$a^2 + b^2 \\ge c^2$",
      "$a^2 + b^2 > c^2$",
      "$a^2 + b^2 \\le c^2$",
      "$|a| + |b| \\ge |c|$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-6-cap-so-cong",
    "knowledgeCode": "11.6",
    "grade": "11",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Số hạng tổng quát và tổng n số hạng đầu Cấp số cộng",
    "formulaTex": "$u_n = u_1 + (n-1)d$; $\\quad u_k = \\dfrac{u_{k-1}+u_{k+1}}{2}$; $\\quad S_n = \\dfrac{n(u_1 + u_n)}{2} = \\dfrac{n[2u_1 + (n-1)d]}{2}$",
    "tipTex": "Bài toán xếp ghế rạp hát / xếp gạch chồng tầng chênh đều một hằng số $d$ chính là Cấp số cộng!",
    "quizPromptTex": "Cho cấp số cộng $(u_n)$ có số hạng đầu $u_1$ và công sai $d$. Tổng $n$ số hạng đầu $S_n$ bằng:",
    "quizOptions": [
      "$S_n = \\dfrac{n[2u_1 + (n-1)d]}{2}$",
      "$S_n = \\dfrac{n[u_1 + (n-1)d]}{2}$",
      "$S_n = n[2u_1 + (n-1)d]$",
      "$S_n = \\dfrac{n(2u_1 + nd)}{2}$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-7-cap-so-nhan-va-lui-vo-han",
    "knowledgeCode": "11.7",
    "grade": "11",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Cấp số nhân & Tổng CSN lùi vô hạn",
    "formulaTex": "$u_n = u_1 \\cdot q^{n-1}$; $\\quad S_n = u_1 \\cdot \\dfrac{1 - q^n}{1 - q}\\ (q \\neq 1)$; $\\quad |q| < 1 \\Rightarrow S = u_1 + u_2 + \\cdots = \\dfrac{u_1}{1 - q}$",
    "tipTex": "Bài toán quả bóng nảy lên cao bằng tỉ lệ $q < 1$ hoặc hình vuông lồng nhau vô hạn: dùng tổng CSN lùi vô hạn $S = \\frac{u_1}{1-q}$.",
    "quizPromptTex": "Tổng của cấp số nhân lùi vô hạn $(u_n)$ với công bội $q$ ($|q| < 1$) là:",
    "quizOptions": [
      "$S = \\dfrac{u_1}{1 - q}$",
      "$S = \\dfrac{u_1}{q - 1}$",
      "$S = \\dfrac{1}{1 - q}$",
      "$S = \\dfrac{u_1(1 - q^n)}{1 - q}$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-9-tu-phan-vi-va-mot-mau-ghep-nhom",
    "knowledgeCode": "11.9",
    "grade": "11",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Công thức Tứ phân vị Qk và Mốt Mo mẫu số liệu ghép nhóm",
    "formulaTex": "$Q_k = u_m + \\dfrac{\\frac{kn}{4} - C}{n_m}\\cdot(u_{m+1}-u_m)\\ (k=1,2,3)$; $\\quad M_o = u_m + \\dfrac{n_m - n_{m-1}}{(n_m - n_{m-1}) + (n_m - n_{m+1})}\\cdot(u_{m+1}-u_m)$",
    "tipTex": "Trong công thức $Q_k$: $C$ là tần số tích lũy của các nhóm ĐỨNG TRƯỚC nhóm chứa $Q_k$, còn $n_m$ là tần số của riêng nhóm chứa $Q_k$.",
    "quizPromptTex": "Trong công thức tứ phân vị ghép nhóm $Q_1 = u_m + \\dfrac{\\frac{n}{4} - C}{n_m}\\cdot(u_{m+1}-u_m)$, đại lượng $C$ là:",
    "quizOptions": [
      "Tần số tích lũy của nhóm đứng ngay trước nhóm chứa $Q_1$",
      "Tần số tích lũy của chính nhóm chứa $Q_1$",
      "Giá trị đại diện của nhóm chứa $Q_1$",
      "Độ dài của nhóm chứa $Q_1$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-17-dieu-kien-ham-so-lien-tuc-tham-so-m",
    "knowledgeCode": "11.17",
    "grade": "11",
    "tier": "param_m",
    "sourceBook": "TTY",
    "title": "Tìm tham số m để hàm số liên tục tại điểm x0",
    "formulaTex": "$f(x) \\text{ liên tục tại } x_0 \\Leftrightarrow \\lim_{x \\to x_0^+} f(x) = \\lim_{x \\to x_0^-} f(x) = f(x_0)$",
    "tipTex": "Dạng $\\frac{\\sqrt{ax+b}-c}{x-x_0}$: nhân liên hợp khử nhân tử $(x-x_0)$ rồi thay $x=x_0$ cho bằng vế chứa $m$.",
    "quizPromptTex": "Hàm số $y = f(x)$ xác định tại $x_0$ liên tục tại điểm $x_0$ khi và chỉ khi:",
    "quizOptions": [
      "$\\lim_{x \\to x_0^+} f(x) = \\lim_{x \\to x_0^-} f(x) = f(x_0)$",
      "$\\lim_{x \\to x_0^+} f(x) = \\lim_{x \\to x_0^-} f(x)$ (không cần bằng $f(x_0)$)",
      "$\\lim_{x \\to x_0^+} f(x) = f(x_0)$",
      "$f(x_0) = 0$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-19-quy-tac-logarit-va-doi-co-so",
    "knowledgeCode": "11.19",
    "grade": "11",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Quy tắc Lôgarit và đổi cơ số",
    "formulaTex": "$\\log_a(xy)=\\log_a x+\\log_a y$; $\\quad \\log_{a^\\alpha} b^\\beta = \\dfrac{\\beta}{\\alpha}\\log_a b$; $\\quad \\log_a b = \\dfrac{\\log_c b}{\\log_c a} = \\dfrac{1}{\\log_b a}$; $\\quad a^{\\log_b c} = c^{\\log_b a}$",
    "tipTex": "Mũ ở trên ($b^\\beta$) bay ra giữ nguyên trên tử $\\beta$; mũ ở cơ số ($a^\\alpha$) bay ra nằm dưới mẫu $\\alpha$!",
    "quizPromptTex": "Với $0 < a \\neq 1,\\ b > 0$ và $\\alpha \\neq 0$, khẳng định nào sau đây ĐÚNG?",
    "quizOptions": [
      "$\\log_{a^\\alpha} b^\\beta = \\dfrac{\\beta}{\\alpha}\\log_a b$",
      "$\\log_{a^\\alpha} b^\\beta = \\dfrac{\\alpha}{\\beta}\\log_a b$",
      "$\\log_{a^\\alpha} b^\\beta = \\alpha\\beta\\log_a b$",
      "$\\log_a(b + c) = \\log_a b \\cdot \\log_a c$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-20-meo-nhan-dang-do-thi-mu-logarit",
    "knowledgeCode": "11.20",
    "grade": "11",
    "tier": "fast_trick",
    "sourceBook": "LD",
    "title": "Mẹo nhận dạng đồ thị & so sánh cơ số hàm Mũ – Lôgarit",
    "formulaTex": "Nằm hẳn phía TRÊN $Ox \\Rightarrow y = a^x$ (đi qua $(0;1)$); nằm hẳn bên PHẢI $Oy \\Rightarrow y = \\log_a x$ (đi qua $(1;0)$)",
    "tipTex": "Mẹo sổ tay LĐ: ``Trên $\\to$ Mũ, Phải $\\to$ Log''. Muốn so sánh nhiều cơ số: kẻ đường $x=1$ cắt các đồ thị mũ (cao hơn $\\to$ cơ số lớn hơn) và kẻ $y=1$ cắt các đồ thị log (xa $Oy$ hơn $\\to$ cơ số lớn hơn).",
    "quizPromptTex": "Trên cùng hệ trục tọa độ, kẻ đường thẳng $x = 1$ cắt hai đồ thị $y = a^x$ và $y = b^x$ lần lượt tại tung độ $y_1 > y_2 > 1$. Khi đó:",
    "quizOptions": [
      "$a > b > 1$",
      "$b > a > 1$",
      "$0 < a < b < 1$",
      "$a > 1 > b > 0$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-20-cong-thuc-lai-kep-va-vay-tra-gop",
    "knowledgeCode": "11.20",
    "grade": "11",
    "tier": "fast_trick",
    "sourceBook": "TTY",
    "title": "Công thức Lãi kép, Gửi tiết kiệm định kỳ & Vay trả góp",
    "formulaTex": "Lãi kép: $T = A(1+r)^n$; $\\quad$ Gửi đều $A$ đầu mỗi kỳ: $T = \\dfrac{A}{r}(1+r)\\left[(1+r)^n - 1\\right]$; $\\quad$ Trả góp đều $m = \\dfrac{A\\cdot r(1+r)^n}{(1+r)^n - 1}$",
    "tipTex": "Chú ý đơn vị kỳ hạn $n$ và lãi suất $r$ phải khớp nhau (gửi theo tháng thì lãi suất năm $R\\%$ phải chia $12$: $r = R\\% / 12$).",
    "quizPromptTex": "Gửi $A$ đồng vào ngân hàng theo thể thức lãi kép với lãi suất $r$/kỳ (không rút gốc và lãi). Sau $n$ kỳ, tổng số tiền cả vốn lẫn lãi là:",
    "quizOptions": [
      "$T = A(1 + r)^n$",
      "$T = A(1 + nr)$",
      "$T = A \\cdot r^n$",
      "$T = A\\left[(1 + r)^n - 1\\right]$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-21-bpt-mu-logarit-dao-chieu-co-so",
    "knowledgeCode": "11.21",
    "grade": "11",
    "tier": "core",
    "sourceBook": "BOTH",
    "title": "Bất phương trình Mũ & Lôgarit (bẫy cơ số 0 < a < 1)",
    "formulaTex": "$a^{f(x)} > a^{g(x)} \\Leftrightarrow (a-1)[f(x)-g(x)] > 0$; $\\quad \\log_a f(x) > \\log_a g(x) \\Leftrightarrow \\begin{cases}f(x)>0,\\ g(x)>0\\\\ (a-1)[f(x)-g(x)] > 0\\end{cases}$",
    "tipTex": "Hai lỗi mất điểm nhiều nhất: (1) cơ số $0 < a < 1$ quên ĐẢO CHIỀU bất đẳng thức; (2) giải $\\log_a f(x) < b$ quên điều kiện xác định $f(x) > 0$!",
    "quizPromptTex": "Với $0 < a < 1$, bất phương trình $\\log_a f(x) < b$ tương đương với:",
    "quizOptions": [
      "$f(x) > a^b$",
      "$0 < f(x) < a^b$",
      "$f(x) < a^b$",
      "$0 < f(x) < b^a$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-24-25-goc-nhi-dien-va-dien-tich-hinh-chieu",
    "knowledgeCode": "11.25",
    "grade": "11",
    "tier": "core",
    "sourceBook": "BOTH",
    "title": "Góc đường–mặt, Góc nhị diện [P, d, Q] và Diện tích hình chiếu",
    "formulaTex": "$\\sin\\widehat{(d,(P))} = \\dfrac{d(M,(P))}{IM}$; $\\quad [P,d,Q] = \\widehat{(Ox,Oy)} \\in [0^\\circ;180^\\circ]$ ($Ox\\subset P, Oy\\subset Q, Ox\\perp d, Oy\\perp d$); $\\quad S' = S\\cdot\\cos\\varphi$",
    "tipTex": "Phân biệt: Góc giữa hai mặt phẳng luôn $\\le 90^\\circ$, còn số đo góc nhị diện $[P,d,Q]$ có thể TÙ (từ $0^\\circ$ đến $180^\\circ$)! Diện tích đa giác chiếu vuông góc giúp tính cực nhanh $\\cos\\varphi = S'/S$.",
    "quizPromptTex": "Số đo của một góc nhị diện $[P, d, Q]$ nhận giá trị trong đoạn nào?",
    "quizOptions": [
      "$[0^\\circ; 180^\\circ]$",
      "$[0^\\circ; 90^\\circ]$",
      "$(0^\\circ; 90^\\circ)$",
      "$[0^\\circ; 360^\\circ]$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-26-doi-diem-tinh-khoang-cach-khong-gian",
    "knowledgeCode": "11.26",
    "grade": "11",
    "tier": "fast_trick",
    "sourceBook": "LD",
    "title": "Công thức dời điểm tính khoảng cách từ điểm bất kỳ về chân đường cao",
    "formulaTex": "$AB \\parallel (P) \\Rightarrow d(A,(P)) = d(B,(P))$; $\\quad AB \\cap (P) = I \\Rightarrow \\dfrac{d(A,(P))}{d(B,(P))} = \\dfrac{IA}{IB}$",
    "tipTex": "Không bao giờ dựng trực tiếp khoảng cách từ một điểm lơ lửng: luôn dời về chân đường cao $H$ của hình chóp thông qua giao điểm $I$ với mặt phẳng $(P)$.",
    "quizPromptTex": "Đường thẳng $AB$ cắt mặt phẳng $(P)$ tại điểm $I$ sao cho $IA = 2IB$. Tỉ số khoảng cách $\\dfrac{d(A,(P))}{d(B,(P))}$ bằng:",
    "quizOptions": [
      "$2$",
      "$\\dfrac{1}{2}$",
      "$4$",
      "$\\dfrac{2}{3}$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-27-the-tich-chop-lang-tru-chop-cut-tu-dien-vuong",
    "knowledgeCode": "11.27",
    "grade": "11",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Thể tích Khối chóp, Lăng trụ, Chóp cụt & Tứ diện vuông",
    "formulaTex": "$V_{\\text{chóp}} = \\dfrac{1}{3}Bh$; $\\quad V_{\\text{lăng trụ}} = Bh$; $\\quad V_{\\text{chóp cụt}} = \\dfrac{h}{3}(B + \\sqrt{BB'} + B')$; $\\quad V_{\\text{tứ diện vuông}} = \\dfrac{1}{6}abc,\\ \\dfrac{1}{h^2}=\\dfrac{1}{a^2}+\\dfrac{1}{b^2}+\\dfrac{1}{c^2}$",
    "tipTex": "Chóp có $\\frac{1}{3}$, lăng trụ KHÔNG có $\\frac{1}{3}$; chóp cụt có $\\sqrt{BB'}$ ở giữa (rất hay gặp ở bài cái xô, chân đèn, bệ bê tông thực tế).",
    "quizPromptTex": "Khối chóp cụt đều có chiều cao $h$ và diện tích hai đáy là $B, B'$ có thể tích bằng:",
    "quizOptions": [
      "$V = \\dfrac{h}{3}\\left(B + \\sqrt{BB'} + B'\\right)$",
      "$V = \\dfrac{h}{2}(B + B')$",
      "$V = \\dfrac{h}{3}(B + B')$",
      "$V = h\\left(B + \\sqrt{BB'} + B'\\right)$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-27-non-tru-cau",
    "knowledgeCode": "11.27",
    "grade": "11",
    "tier": "core",
    "sourceBook": "TTY",
    "title": "Diện tích và Thể tích Hình Nón – Hình Trụ – Mặt Cầu",
    "formulaTex": "Nón: $S_{xq}=\\pi rl,\\ V=\\dfrac{1}{3}\\pi r^2h\\ (l^2=r^2+h^2)$; $\\quad$ Trụ: $S_{xq}=2\\pi rh,\\ V=\\pi r^2h$; $\\quad$ Cầu: $S=4\\pi R^2,\\ V=\\dfrac{4}{3}\\pi R^3$",
    "tipTex": "Diện tích xung quanh hình nón dùng đường sinh $l$ ($S_{xq}=\\pi rl$), còn thể tích dùng chiều cao $h$ ($V=\\frac{1}{3}\\pi r^2 h$)!",
    "quizPromptTex": "Hình nón có bán kính đáy $r$, chiều cao $h$ và đường sinh $l = \\sqrt{r^2+h^2}$ có diện tích xung quanh và thể tích là:",
    "quizOptions": [
      "$S_{xq} = \\pi rl$ và $V = \\dfrac{1}{3}\\pi r^2 h$",
      "$S_{xq} = 2\\pi rl$ và $V = \\dfrac{1}{3}\\pi r^2 h$",
      "$S_{xq} = \\pi rh$ và $V = \\dfrac{1}{3}\\pi r^2 l$",
      "$S_{xq} = \\pi rl$ và $V = \\pi r^2 h$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-27-ti-so-the-tich-simson-chop-lang-tru-hop",
    "knowledgeCode": "11.27",
    "grade": "11",
    "tier": "fast_trick",
    "sourceBook": "TTY",
    "title": "Tỉ số thể tích Simson (Chóp tam giác, Chóp đáy HBH, Lăng trụ & Hộp)",
    "formulaTex": "Chóp $\\triangle$: $\\dfrac{V_{S.A'B'C'}}{V_{S.ABC}} = \\dfrac{SA'}{SA}\\dfrac{SB'}{SB}\\dfrac{SC'}{SC}$; $\\ $ Chóp HBH ($x=\\dfrac{SM}{SA},\\dots$): $\\dfrac{1}{x}+\\dfrac{1}{z}=\\dfrac{1}{y}+\\dfrac{1}{t},\\ \\dfrac{V'}{V}=\\dfrac{xyzt}{4}\\left(\\dfrac{1}{x}+\\dfrac{1}{y}+\\dfrac{1}{z}+\\dfrac{1}{t}\\right)$; $\\ $ Lăng trụ $\\triangle$: $\\dfrac{V'}{V}=\\dfrac{x+y+z}{3}$",
    "tipTex": "Simson nhân trực tiếp 3 tỉ số CHỈ ĐÚNG cho chóp tam giác! Với khối hộp cắt 4 cạnh bên theo tỉ số $x,y,z,t$: $x + z = y + t$ và $\\frac{V'}{V} = \\frac{x+y+z+t}{4}$.",
    "quizPromptTex": "Cho chóp $S.ABCD$ có đáy $ABCD$ là hình bình hành. Mặt phẳng cắt các cạnh $SA, SB, SC, SD$ tại $M, N, P, Q$ với $SM=xSA, SN=ySB, SP=zSC, SQ=tSD$. Hệ thức đồng phẳng đúng là:",
    "quizOptions": [
      "$\\dfrac{1}{x} + \\dfrac{1}{z} = \\dfrac{1}{y} + \\dfrac{1}{t}$",
      "$x + z = y + t$",
      "$\\dfrac{1}{x} + \\dfrac{1}{y} = \\dfrac{1}{z} + \\dfrac{1}{t}$",
      "$xz = yt$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-30-quy-tac-cong-va-nhan-xac-suat",
    "knowledgeCode": "11.30",
    "grade": "11",
    "tier": "core",
    "sourceBook": "TTY",
    "title": "Công thức cộng xác suất & nhân hai biến cố độc lập",
    "formulaTex": "$P(A \\cup B) = P(A) + P(B) - P(A \\cap B)$; $\\quad A, B \\text{ độc lập } \\Rightarrow P(A \\cap B) = P(A)\\cdot P(B)$",
    "tipTex": "Xung khắc ($A\\cap B = \\varnothing \\Rightarrow P(AB)=0$) khác hoàn toàn với Độc lập ($P(AB) = P(A)P(B)$) — đừng nhầm hai khái niệm này trong câu Đúng/Sai!",
    "quizPromptTex": "Cho hai biến cố ĐỘC LẬP $A$ và $B$ có $P(A) = 0{,}6$ và $P(B) = 0{,}5$. Khi đó $P(A \\cup B)$ bằng:",
    "quizOptions": [
      "$0{,}8$",
      "$1{,}1$",
      "$0{,}3$",
      "$0{,}7$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-31-y-nghia-vat-ly-dao-ham-va-tiep-tuyen",
    "knowledgeCode": "11.31",
    "grade": "11",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Ý nghĩa vật lý của Đạo hàm (Vận tốc, Gia tốc) & Tiếp tuyến",
    "formulaTex": "$v(t) = s'(t),\\quad a(t) = v'(t) = s''(t)$; $\\quad$ Tiếp tuyến tại $M(x_0;f(x_0))$: $y = f'(x_0)(x - x_0) + f(x_0)$",
    "tipTex": "Vật dừng lại khi $v(t) = s'(t) = 0$; vận tốc đạt cực đại/cực tiểu khi gia tốc $a(t) = v'(t) = 0$ (hoặc tại hai đầu đoạn thời gian).",
    "quizPromptTex": "Chất điểm chuyển động theo phương trình quãng đường $s = s(t)$. Vận tốc tức thời $v(t)$ và gia tốc tức thời $a(t)$ là:",
    "quizOptions": [
      "$v(t) = s'(t)$ và $a(t) = v'(t) = s''(t)$",
      "$v(t) = \\int s(t)\\,dt$ và $a(t) = s'(t)$",
      "$v(t) = \\dfrac{s(t)}{t}$ và $a(t) = s'(t)$",
      "$v(t) = s''(t)$ và $a(t) = s'(t)$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-32-bang-dao-ham-ham-hop-va-phan-thuc-nhanh",
    "knowledgeCode": "11.32",
    "grade": "11",
    "tier": "fast_trick",
    "sourceBook": "LD",
    "title": "Đạo hàm hàm hợp & Đạo hàm nhanh phân thức",
    "formulaTex": "$(\\sqrt{u})' = \\dfrac{u'}{2\\sqrt{u}}$; $\\ (a^u)' = u'a^u\\ln a$; $\\ (\\log_a u)' = \\dfrac{u'}{u\\ln a}$; $\\ \\left(\\dfrac{ax+b}{cx+d}\\right)' = \\dfrac{ad-bc}{(cx+d)^2}$",
    "tipTex": "Đạo hàm hàm hợp luôn phải nhân thêm $u'$. Với phân thức bậc 2 trên bậc 1: $\\left(\\frac{ax^2+bx+c}{mx+n}\\right)' = \\frac{amx^2 + 2anx + bn - cm}{(mx+n)^2}$.",
    "quizPromptTex": "Đạo hàm của hàm số $y = \\log_a u(x)$ (với $u(x) > 0,\\ 0 < a \\neq 1$) và $y = \\dfrac{ax+b}{cx+d}$ lần lượt là:",
    "quizOptions": [
      "$\\dfrac{u'}{u\\ln a}$ và $\\dfrac{ad - bc}{(cx+d)^2}$",
      "$\\dfrac{u'\\ln a}{u}$ và $\\dfrac{ad - bc}{(cx+d)^2}$",
      "$\\dfrac{1}{u\\ln a}$ và $\\dfrac{ac - bd}{(cx+d)^2}$",
      "$\\dfrac{u'}{u\\ln a}$ và $\\dfrac{ad + bc}{(cx+d)^2}$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-1-don-dieu-va-cuc-tri-co-ban",
    "knowledgeCode": "12.1",
    "grade": "12",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Điều kiện Đơn điệu & Cực trị của hàm số",
    "formulaTex": "$f'(x) \\ge 0,\\ \\forall x\\in K$ ($f'=0$ hữu hạn điểm) $\\Rightarrow f \\nearrow$ trên $K$; $\\quad f'(x)$ đổi dấu $+\\to-$ qua $x_0 \\Rightarrow x_0$ là điểm CĐ",
    "tipTex": "Phân biệt từ ngữ đề thi: ``Điểm cực trị của HÀM SỐ'' là $x_0$; ``Giá trị cực trị (cực đại/cực tiểu) của hàm số'' là $y_0 = f(x_0)$; ``Điểm cực trị của ĐỒ THỊ'' là $M(x_0; y_0)$!",
    "quizPromptTex": "Nếu $f'(x)$ đổi dấu từ âm sang dương khi $x$ đi qua $x_0$ (và $f$ liên tục tại $x_0$) thì:",
    "quizOptions": [
      "Hàm số đạt cực tiểu tại điểm $x = x_0$, giá trị cực tiểu là $f(x_0)$",
      "Hàm số đạt cực đại tại điểm $x = x_0$, giá trị cực đại là $f(x_0)$",
      "Điểm cực tiểu của hàm số là $f(x_0)$",
      "Hàm số đồng biến trên toàn trục số"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-1-don-dieu-bac-ba-tham-so-m",
    "knowledgeCode": "12.1",
    "grade": "12",
    "tier": "param_m",
    "sourceBook": "TTY",
    "title": "Tìm m để hàm bậc ba đơn điệu trên ℝ và trên khoảng K",
    "formulaTex": "$y=ax^3+bx^2+cx+d$: ĐB trên $\\mathbb{R} \\Leftrightarrow \\begin{cases}a>0\\\\ b^2-3ac \\le 0\\end{cases}$ (xét riêng $a=0$); $\\quad$ ĐB trên $K \\Leftrightarrow y' \\ge 0,\\ \\forall x\\in K$ (cô lập $m$)",
    "tipTex": "Hàm bậc ba đồng biến/nghịch biến thì $\\Delta'_{y'} = b^2 - 3ac \\le 0$ CÓ DẤU BẰNG (trừ khi $a=b=c=0$ làm hàm hằng). Trên khoảng $K$: cô lập $m \\le g(x) \\Leftrightarrow m \\le \\min_K g(x)$.",
    "quizPromptTex": "Với $a \\neq 0$, hàm số $y = ax^3 + bx^2 + cx + d$ nghịch biến trên $\\mathbb{R}$ khi và chỉ khi:",
    "quizOptions": [
      "$a < 0$ và $b^2 - 3ac \\le 0$",
      "$a < 0$ và $b^2 - 3ac < 0$",
      "$a \\le 0$ và $b^2 - 3ac \\le 0$",
      "$a < 0$ và $b^2 - 4ac \\le 0$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-1-don-dieu-phan-thuc-bac-1-1-tren-khoang-k-tham-so-m",
    "knowledgeCode": "12.1",
    "grade": "12",
    "tier": "param_m",
    "sourceBook": "TTY",
    "title": "Bẫy tham số m: Hàm phân thức bậc 1/1 đơn điệu trên khoảng K",
    "formulaTex": "$y = \\dfrac{ax+b}{cx+d}\\ (c\\neq 0)$ đồng biến trên khoảng $K \\Leftrightarrow \\begin{cases}ad - bc > 0\\\\ -\\dfrac{d}{c} \\notin K\\end{cases}$",
    "tipTex": "Hai bẫy chết người ở hàm bậc 1/1: (1) $ad - bc > 0$ TUYỆT ĐỐI KHÔNG CÓ DẤU BẰNG (vì $ad-bc=0$ thành hàm hằng); (2) nghiệm mẫu $-d/c$ phải KHÔNG THUỘC khoảng $K$!",
    "quizPromptTex": "Điều kiện cần và đủ để hàm số $y = \\dfrac{x + m}{x - 2m}$ đồng biến trên khoảng $(1; +\\infty)$ là:",
    "quizOptions": [
      "$-3m > 0$ và $2m \\le 1$ (tức $m < 0$)",
      "$-3m \\ge 0$ và $2m \\le 1$ (tức $m \\le 0$)",
      "$-3m > 0$ và $2m < 1$",
      "Chỉ cần $-3m > 0$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-1-cuc-tri-bac-ba-va-duong-thang-qua-2-cuc-tri-phan-thuc",
    "knowledgeCode": "12.1",
    "grade": "12",
    "tier": "param_m",
    "sourceBook": "BOTH",
    "title": "Điều kiện m có cực trị & Đường thẳng đi qua 2 điểm cực trị",
    "formulaTex": "Bậc 3 có 2 cực trị $\\Leftrightarrow a\\neq 0,\\ b^2-3ac > 0$; $\\quad$ Phân thức $y=\\dfrac{ax^2+bx+c}{mx+n}$ có 2 cực trị thì đường qua 2 cực trị là $y = \\dfrac{(ax^2+bx+c)'}{(mx+n)'} = \\dfrac{2ax+b}{m}$",
    "tipTex": "Muốn viết đường thẳng qua 2 cực trị của hàm bậc 3: lấy $y$ chia cho $y'$ lấy phần dư bậc nhất; còn với phân thức bậc 2/1 chỉ cần đạo hàm tử chia đạo hàm mẫu: $y = \\frac{2ax+b}{m}$ trong 3 giây!",
    "quizPromptTex": "Giả sử đồ thị hàm số $y = \\dfrac{x^2 + 2x + 5}{x + 1}$ có hai điểm cực trị $A, B$. Phương trình đường thẳng $AB$ là:",
    "quizOptions": [
      "$y = 2x + 2$",
      "$y = x + 1$",
      "$y = 2x + 5$",
      "$y = 2x - 2$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-1-tam-giac-3-cuc-tri-ham-trung-phuong-tham-so-m",
    "knowledgeCode": "12.1",
    "grade": "12",
    "tier": "param_m",
    "sourceBook": "TTY",
    "title": "Giải nhanh tam giác 3 cực trị hàm trùng phương y = ax⁴ + bx² + c",
    "formulaTex": "3 cực trị $\\Leftrightarrow ab < 0$; $\\quad \\triangle ABC$ vuông cân $\\Leftrightarrow 8a + b^3 = 0$; $\\quad \\triangle ABC$ đều $\\Leftrightarrow 24a + b^3 = 0$; $\\quad S_{ABC} = \\sqrt{-\\dfrac{b^5}{32a^3}}$",
    "tipTex": "Công thức tổng quát góc ở đỉnh $\\widehat{BAC}=\\alpha$: $8a + b^3\\tan^2\\frac{\\alpha}{2} = 0$ (thay $\\alpha=90^\\circ \\Rightarrow \\tan 45^\\circ=1 \\Rightarrow 8a+b^3=0$; thay $\\alpha=60^\\circ \\Rightarrow \\tan^2 30^\\circ=1/3 \\Rightarrow 24a+b^3=0$).",
    "quizPromptTex": "Đồ thị hàm số $y = ax^4 + bx^2 + c\\ (a \\neq 0)$ có 3 điểm cực trị tạo thành tam giác vuông cân khi và chỉ khi:",
    "quizOptions": [
      "$8a + b^3 = 0$",
      "$24a + b^3 = 0$",
      "$ab < 0$ và $a + 8b^3 = 0$",
      "$16a + b^3 = 0$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-2-gtln-gtnn-tren-doan-va-ham-tri-tuyet-doi-tham-so-m",
    "knowledgeCode": "12.2",
    "grade": "12",
    "tier": "param_m",
    "sourceBook": "TTY",
    "title": "GTLN – GTNN trên đoạn [a;b] & Hàm trị tuyệt đối chứa tham số m",
    "formulaTex": "Đặt $M = \\max_{[a;b]} f(x),\\ N = \\min_{[a;b]} f(x) \\Rightarrow \\max_{[a;b]} |f(x) + m| = \\max\\{|M+m|, |N+m|\\} \\ge \\dfrac{M - N}{2}$",
    "tipTex": "Bài toán tìm $m$ để $\\max_{[a;b]}|f(x)+m|$ đạt nhỏ nhất: dấu bằng $\\frac{M-N}{2}$ xảy ra ngay khi $|M+m| = |N+m|$ với $M+m = -(N+m) \\Leftrightarrow m = -\\frac{M+N}{2}$!",
    "quizPromptTex": "Cho hàm liên tục $f(x)$ trên $[a;b]$ có $\\max_{[a;b]} f(x) = M$ và $\\min_{[a;b]} f(x) = N$. Giá trị lớn nhất của $y = |f(x) + m|$ trên $[a;b]$ luôn bằng:",
    "quizOptions": [
      "$\\max\\{|M + m|,\\ |N + m|\\}$",
      "$|M + m| + |N + m|$",
      "$\\min\\{|M + m|,\\ |N + m|\\}$",
      "$|M - N + m|$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-3-tiem-can-dung-ngang-xien",
    "knowledgeCode": "12.3",
    "grade": "12",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Đường tiệm cận Đứng – Ngang – Xiên",
    "formulaTex": "TCĐ $x=x_0$ ($\\lim_{x\\to x_0^\\pm} y = \\pm\\infty$); $\\quad$ TCN $y=y_0$ ($\\lim_{x\\to\\pm\\infty} y = y_0$); $\\quad$ TCX $y=ax+b$ với $a=\\lim_{x\\to\\pm\\infty}\\dfrac{f(x)}{x}\\neq 0,\\ b=\\lim_{x\\to\\pm\\infty}[f(x)-ax]$",
    "tipTex": "Với phân thức bậc 2 trên bậc 1 $y = \\frac{ax^2+bx+c}{mx+n} = px + q + \\frac{r}{mx+n}$ (khi $r \\neq 0$): lấy tử chia đa thức cho mẫu, phần thương $y = px + q$ chính là Tiệm cận xiên! Lưu ý nghiệm mẫu trùng nghiệm tử có thể triệt tiêu mất TCĐ.",
    "quizPromptTex": "Đồ thị hàm phân thức $y = 2x - 3 + \\dfrac{5}{x + 1}$ có tiệm cận đứng và tiệm cận xiên lần lượt là:",
    "quizOptions": [
      "$x = -1$ và $y = 2x - 3$",
      "$x = 1$ và $y = 2x - 3$",
      "$x = -1$ và $y = 2x + 5$",
      "$y = -1$ và $x = 2y - 3$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-4-xet-dau-he-so-do-thi-bac-ba-va-phan-thuc",
    "knowledgeCode": "12.4",
    "grade": "12",
    "tier": "fast_trick",
    "sourceBook": "LD",
    "title": "Mẹo đọc dấu nhanh a, b, c, d từ đồ thị hàm bậc 3 và bậc 1/1",
    "formulaTex": "Bậc 3 ($y=ax^3+bx^2+cx+d$): nhánh phải đi lên $\\Rightarrow a>0$; cắt $Oy \\Rightarrow d$; $x_1+x_2=-\\dfrac{2b}{3a},\\ x_1x_2=\\dfrac{c}{3a}$. Bậc 1/1 ($y=\\dfrac{ax+b}{cx+d}$): TCĐ $x=-\\dfrac{d}{c}$, TCN $y=\\dfrac{a}{c}$, giao $Oy$ là $\\dfrac{b}{d}$",
    "tipTex": "Nhìn đồ thị bậc 3 theo đúng thứ tự 4 bước: (1) Nhánh cuối cùng bên phải $\\to$ dấu $a$; (2) Giao trục tung $Oy$ $\\to$ dấu $d$; (3) Tích 2 hoành độ cực trị $x_1 x_2 = \\frac{c}{3a}$ $\\to$ dấu $c$; (4) Tổng $x_1+x_2 = -\\frac{2b}{3a}$ (tâm đối xứng) $\\to$ dấu $b$.",
    "quizPromptTex": "Cho đồ thị hàm số $y = ax^3 + bx^2 + cx + d$ có nhánh ngoài cùng bên phải đi lên, cắt trục $Oy$ tại điểm nằm dưới $O$, và có hai điểm cực trị nằm về hai phía trục $Oy$. Dấu của $a, c, d$ là:",
    "quizOptions": [
      "$a > 0,\\ c < 0,\\ d < 0$",
      "$a > 0,\\ c > 0,\\ d < 0$",
      "$a < 0,\\ c < 0,\\ d < 0$",
      "$a > 0,\\ c < 0,\\ d > 0$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-4-phep-bien-doi-do-thi-tri-tuyet-doi",
    "knowledgeCode": "12.4",
    "grade": "12",
    "tier": "fast_trick",
    "sourceBook": "TTY",
    "title": "Quy tắc suy đồ thị |f(x)| và f(|x|) & Số điểm cực trị",
    "formulaTex": "$y=|f(x)|$: giữ phần trên $Ox$, lật phần dưới $Ox$ lên trên $\\Rightarrow$ số cực trị $= m + n$ ($m$: cực trị của $f$, $n$: nghiệm đơn/bội lẻ của $f(x)=0$). $y=f(|x|)$: giữ bên phải $Oy$, đối xứng qua $Oy$ $\\Rightarrow$ số cực trị $= 2k + 1$ ($k$: cực trị dương của $f$)",
    "tipTex": "Công thức đếm cực trị không cần vẽ hình: $y=|f(x)+m|$ có số cực trị = (số cực trị của $f$) + (số giao điểm cắt xuyên qua đường $y=-m$).",
    "quizPromptTex": "Cho hàm đa thức $y = f(x)$ có $3$ điểm cực trị (trong đó có $2$ điểm cực trị dương) và phương trình $f(x) = 0$ có $4$ nghiệm đơn phân biệt. Số điểm cực trị của $g(x) = |f(x)|$ và $h(x) = f(|x|)$ lần lượt là:",
    "quizOptions": [
      "$7$ và $5$",
      "$7$ và $7$",
      "$4$ và $5$",
      "$7$ và $4$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-5-chu-trinh-euler-hamilton-va-dijkstra",
    "knowledgeCode": "12.5",
    "grade": "12",
    "tier": "fast_trick",
    "sourceBook": "LD",
    "title": "Đồ thị Euler – Hamilton & Thuật toán Dijkstra tìm đường ngắn nhất",
    "formulaTex": "Đồ thị liên thông $G$: Chu trình Euler (qua mọi CẠNH đúng 1 lần) $\\Leftrightarrow$ mọi đỉnh bậc chẵn; Đường đi Euler $\\Leftrightarrow$ có $0$ hoặc $2$ đỉnh bậc lẻ. Chu trình Hamilton: qua mọi ĐỈNH đúng 1 lần.",
    "tipTex": "Phân biệt trong 2 giây: **E**uler đi hết **Cạnh** (đếm bậc chẵn/lẻ của đỉnh); **H**amilton đi hết **Đỉnh**. Bài toán tìm lộ trình giao hàng ngắn nhất từ đỉnh $A$ đến $Z$ trên đồ thị có trọng số dương dùng bảng nhãn **Dijkstra**.",
    "quizPromptTex": "Một đồ thị liên thông vô hướng có đường đi Euler (nhưng không có chu trình Euler) khi và chỉ khi số đỉnh bậc lẻ của đồ thị bằng:",
    "quizOptions": [
      "$2$",
      "$0$",
      "$1$",
      "$4$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-7-hinh-chieu-doi-xung-he-truc-oxyz",
    "knowledgeCode": "12.7",
    "grade": "12",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Mẹo tìm nhanh Hình chiếu & Điểm đối xứng lên trục/mặt tọa độ Oxyz",
    "formulaTex": "Chiếu $M(x_0;y_0;z_0)$ lên $Ox \\to (x_0;0;0)$, lên $(Oxy) \\to (x_0;y_0;0)$; $\\quad$ Đối xứng qua $I$: $M' = 2I - M$",
    "tipTex": "Khẩu quyết sổ tay LĐ: ``Chiếu lên đâu giữ nguyên chữ đó, thiếu chữ nào cho bằng $0$; Đối xứng lên đâu giữ nguyên chữ đó, thiếu chữ nào ĐỔI DẤU!''.",
    "quizPromptTex": "Trong không gian $Oxyz$, điểm đối xứng của $M(2; -3; 5)$ qua trục $Oy$ có tọa độ là:",
    "quizOptions": [
      "$(-2; -3; -5)$",
      "$(0; -3; 0)$",
      "$(2; 3; 5)$",
      "$(-2; 3; -5)$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-8-tich-co-huong-va-the-tich-tu-dien-oxyz",
    "knowledgeCode": "12.8",
    "grade": "12",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Tích có hướng hai vectơ, Diện tích tam giác & Thể tích tứ diện Oxyz",
    "formulaTex": "$[\\vec{a},\\vec{b}] = (a_2b_3-a_3b_2;\\ a_3b_1-a_1b_3;\\ a_1b_2-a_2b_1)$; $\\quad S_{\\triangle ABC}=\\dfrac{1}{2}\\left|[\\overrightarrow{AB},\\overrightarrow{AC}]\\right|$; $\\quad V_{ABCD}=\\dfrac{1}{6}\\left|[\\overrightarrow{AB},\\overrightarrow{AC}]\\cdot\\overrightarrow{AD}\\right|$",
    "tipTex": "Khẩu quyết tính nhẩm tích có hướng: ``Che cột 1: huyền trừ sắc; Che cột 2: SẮC TRỪ HUYỀN (hoặc đổi dấu); Che cột 3: huyền trừ sắc''. Bốn điểm đồng phẳng $\\Leftrightarrow [\\overrightarrow{AB},\\overrightarrow{AC}]\\cdot\\overrightarrow{AD} = 0$.",
    "quizPromptTex": "Thể tích khối tứ diện $ABCD$ và thể tích khối hộp dựng trên ba cạnh $AB, AC, AD$ lần lượt là:",
    "quizOptions": [
      "$V_{ABCD} = \\dfrac{1}{6}\\left|[\\overrightarrow{AB},\\overrightarrow{AC}]\\cdot\\overrightarrow{AD}\\right|$ và $V_{\\text{hộp}} = \\left|[\\overrightarrow{AB},\\overrightarrow{AC}]\\cdot\\overrightarrow{AD}\\right|$",
      "$V_{ABCD} = \\dfrac{1}{3}\\left|[\\overrightarrow{AB},\\overrightarrow{AC}]\\cdot\\overrightarrow{AD}\\right|$ và $V_{\\text{hộp}} = \\left|[\\overrightarrow{AB},\\overrightarrow{AC}]\\cdot\\overrightarrow{AD}\\right|$",
      "$V_{ABCD} = \\dfrac{1}{2}\\left|[\\overrightarrow{AB},\\overrightarrow{AC}]\\cdot\\overrightarrow{AD}\\right|$ và $V_{\\text{hộp}} = \\dfrac{1}{3}\\left|[\\overrightarrow{AB},\\overrightarrow{AC}]\\cdot\\overrightarrow{AD}\\right|$",
      "$V_{ABCD} = \\dfrac{1}{6}\\left|[\\overrightarrow{AB},\\overrightarrow{AC}]\\right|$ và $V_{\\text{hộp}} = \\left|[\\overrightarrow{AB},\\overrightarrow{AC}]\\right|$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-10-phuong-sai-do-lech-chuan-mau-ghep-nhom",
    "knowledgeCode": "12.10",
    "grade": "12",
    "tier": "core",
    "sourceBook": "BOTH",
    "title": "Phương sai S², Độ lệch chuẩn S & Hệ số biến thiên mẫu ghép nhóm",
    "formulaTex": "$c_i = \\dfrac{u_i+u_{i+1}}{2}$; $\\quad \\overline{x}=\\dfrac{1}{n}(n_1 c_1 + \\cdots + n_k c_k)$; $\\quad S^2 = \\dfrac{1}{n}\\left[n_1(c_1-\\overline{x})^2+\\cdots+n_k(c_k-\\overline{x})^2\\right] = \\dfrac{1}{n}(n_1 c_1^2 + \\cdots + n_k c_k^2) - \\overline{x}^2$; $\\quad S = \\sqrt{S^2}$",
    "tipTex": "Phương sai mẫu số liệu ghép nhóm SGK mới chia cho $n$ (tổng cỡ mẫu, KHÔNG chia $n-1$)! Mẫu nào có $S$ (hoặc $S^2$) nhỏ hơn thì số liệu đồng đều, ổn định hơn.",
    "quizPromptTex": "Với mẫu số liệu ghép nhóm cỡ $n$, tần số $n_i$, giá trị đại diện $c_i$ và số trung bình $\\overline{x}$, công thức tính nhanh phương sai $S^2$ là:",
    "quizOptions": [
      "$S^2 = \\dfrac{1}{n}(n_1 c_1^2 + \\cdots + n_k c_k^2) - \\overline{x}^2$",
      "$S^2 = \\dfrac{1}{n - 1}(n_1 c_1^2 + \\cdots + n_k c_k^2) - \\overline{x}^2$",
      "$S^2 = \\dfrac{1}{n}(n_1 c_1^2 + \\cdots + n_k c_k^2) + \\overline{x}^2$",
      "$S^2 = \\sqrt{\\dfrac{1}{n}\\left[n_1(c_1 - \\overline{x})^2+\\cdots+n_k(c_k - \\overline{x})^2\\right]}$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-11-nguyen-ham-so-cap-va-ham-hop-ax-b",
    "knowledgeCode": "12.11",
    "grade": "12",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Nguyên hàm sơ cấp & quy tắc hệ số 1/a cho hàm (ax + b)",
    "formulaTex": "$\\int (ax+b)^\\alpha dx = \\dfrac{1}{a}\\dfrac{(ax+b)^{\\alpha+1}}{\\alpha+1}+C$; $\\ \\int \\dfrac{dx}{ax+b} = \\dfrac{1}{a}\\ln|ax+b|+C$; $\\ \\int e^{ax+b}dx = \\dfrac{1}{a}e^{ax+b}+C$; $\\ \\int \\cos(ax+b)dx = \\dfrac{1}{a}\\sin(ax+b)+C$",
    "tipTex": "Ba chỗ học sinh quên nhiều nhất: (1) quên chia cho $a$ ở $(ax+b)$; (2) quên trị tuyệt đối $\\ln|ax+b|$; (3) nhầm dấu $\\int\\sin x\\,dx = -\\cos x + C$ (đạo hàm sin ra +cos, nguyên hàm sin ra -cos!).",
    "quizPromptTex": "Với $a \\neq 0$, họ nguyên hàm của hàm số $f(x) = \\sin(ax + b) + \\dfrac{1}{ax + b}$ là:",
    "quizOptions": [
      "$-\\dfrac{1}{a}\\cos(ax + b) + \\dfrac{1}{a}\\ln|ax + b| + C$",
      "$\\dfrac{1}{a}\\cos(ax + b) + \\dfrac{1}{a}\\ln|ax + b| + C$",
      "$-\\cos(ax + b) + \\ln|ax + b| + C$",
      "$-\\dfrac{1}{a}\\cos(ax + b) - \\dfrac{1}{(ax + b)^2} + C$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-12-tich-phan-ham-chan-le-can-doi-xung",
    "knowledgeCode": "12.12",
    "grade": "12",
    "tier": "fast_trick",
    "sourceBook": "TTY",
    "title": "Tích phân cận đối xứng [-a; a] cho hàm chẵn, hàm lẻ & dạng mũ b^x + 1",
    "formulaTex": "$f \\text{ lẻ} \\Rightarrow \\int_{-a}^a f(x)dx = 0$; $\\quad f \\text{ chẵn} \\Rightarrow \\int_{-a}^a f(x)dx = 2\\int_0^a f(x)dx$ và $\\int_{-a}^a \\dfrac{f(x)}{b^x + 1}dx = \\int_0^a f(x)dx$",
    "tipTex": "Gặp cận đối xứng $[-a; a]$ mà mẫu có $e^x + 1$ hoặc $2027^x + 1$ nhân với hàm chẵn $f(x)$ (như $x^2, \\cos x, |x|$): bỏ luôn mẫu $b^x+1$ và đổi cận thành $\\int_0^a f(x)\\,dx$!",
    "quizPromptTex": "Cho hàm số chẵn $f(x)$ liên tục trên $[-a; a]$ và số thực $b > 0$. Giá trị của $I = \\int_{-a}^a \\dfrac{f(x)}{b^x + 1}\\,dx$ bằng:",
    "quizOptions": [
      "$\\int_0^a f(x)\\,dx$",
      "$2\\int_0^a f(x)\\,dx$",
      "$0$",
      "$\\dfrac{1}{2}\\int_0^a f(x)\\,dx$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-13-dien-tich-hinh-phang-va-the-tich-tron-xoay-chuan",
    "knowledgeCode": "12.13",
    "grade": "12",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Diện tích hình phẳng & Thể tích vật thể / khối tròn xoay",
    "formulaTex": "$S = \\int_a^b |f(x)-g(x)|\\,dx$; $\\quad V_{\\text{thiết diện}} = \\int_a^b S(x)\\,dx$ (KHÔNG có $\\pi$); $\\quad V_{\\text{tròn xoay } Ox} = \\pi\\int_a^b f^2(x)\\,dx$ (CÓ $\\pi$)",
    "tipTex": "Phân biệt tuyệt đối 2 công thức thể tích: Cắt bởi mặt phẳng thiết diện $S(x)$ (tam giác đều, hình vuông...) thì KHÔNG nhân $\\pi$; Quay hình phẳng quanh trục $Ox$ tạo khối tròn xoay thì BẮT BUỘC nhân $\\pi$!",
    "quizPromptTex": "Cho vật thể giới hạn bởi hai mặt phẳng $x=a, x=b\\ (a<b)$, thiết diện vuông góc trục $Ox$ tại $x$ là một hình vuông cạnh $f(x)$. Thể tích vật thể là:",
    "quizOptions": [
      "$V = \\int_a^b [f(x)]^2\\,dx$",
      "$V = \\pi\\int_a^b [f(x)]^2\\,dx$",
      "$V = \\int_a^b |f(x)|\\,dx$",
      "$V = \\pi^2\\int_a^b [f(x)]^2\\,dx$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-13-giai-nhanh-dien-tich-the-tich-elip-va-phao-torus",
    "knowledgeCode": "12.13",
    "grade": "12",
    "tier": "fast_trick",
    "sourceBook": "LD",
    "title": "Giải nhanh thực tế: Diện tích – Thể tích Elip tròn xoay & Cái phao (Torus)",
    "formulaTex": "Elip $\\dfrac{x^2}{a^2}+\\dfrac{y^2}{b^2}=1$: $S = \\pi ab$; $\\ V_{Ox} = \\dfrac{4}{3}\\pi ab^2$; $\\ V_{Oy} = \\dfrac{4}{3}\\pi a^2b$; $\\quad$ Cái phao $(x)^2+(y-R)^2=r^2$ quay quanh $Ox$: $V = 2\\pi^2 r^2 R$",
    "tipTex": "Mẹo nhớ Elip quay (quả dưa hấu / bóng bầu dục): quay quanh trục nào thì bán trục VUÔNG GÓC với trục đó bình phương ($Ox$ giữ $a$, bình phương $b^2 \\to \\frac{4}{3}\\pi ab^2$)! Khi $a=b=R$ về đúng khối cầu $\\frac{4}{3}\\pi R^3$.",
    "quizPromptTex": "Quay hình Elip $\\dfrac{x^2}{a^2} + \\dfrac{y^2}{b^2} \\le 1$ quanh trục $Ox$ tạo thành khối tròn xoay (quả bầu dục) có thể tích là:",
    "quizOptions": [
      "$V = \\dfrac{4}{3}\\pi a b^2$",
      "$V = \\dfrac{4}{3}\\pi a^2 b$",
      "$V = \\pi a b^2$",
      "$V = 2\\pi^2 a b^2$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-13-giai-nhanh-cong-parabol-va-chao-paraboloid",
    "knowledgeCode": "12.13",
    "grade": "12",
    "tier": "fast_trick",
    "sourceBook": "LD",
    "title": "Giải nhanh thực tế: Diện tích Cổng Parabol & Thể tích Chảo Paraboloid",
    "formulaTex": "Cổng Parabol rộng $2R$, cao $h$: $S = \\dfrac{4}{3}Rh = \\dfrac{2}{3}S_{\\text{HCN}}$; $\\quad$ Parabol cắt đường thẳng tại $x_1,x_2$: $S = \\dfrac{|a(x_1-x_2)^3|}{6}$; $\\quad$ Chảo Paraboloid: $V = \\dfrac{1}{2}\\pi R^2 h$",
    "tipTex": "Cổng Parabol luôn chiếm đúng $\\frac{2}{3}$ diện tích hình chữ nhật bao ngoài ($2R \\times h$); còn ly/chảo Paraboloid luôn bằng đúng $\\frac{1}{2}$ thể tích hình trụ ngoại tiếp ($\\pi R^2 h$)! Tỉ số mực nước sâu $d$: $\\frac{V_d}{V} = \\left(\\frac{d}{h}\\right)^2 = \\left(\\frac{r}{R}\\right)^4$.",
    "quizPromptTex": "Một cổng chào hình Parabol có chiều rộng chân cổng là $2R = 6\\text{ m}$ và chiều cao đỉnh cổng là $h = 4\\text{ m}$. Diện tích của cổng Parabol bằng:",
    "quizOptions": [
      "$16\\text{ m}^2$",
      "$24\\text{ m}^2$",
      "$12\\text{ m}^2$",
      "$8\\pi\\text{ m}^2$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-13-giai-nhanh-chom-cau-va-hinh-nem",
    "knowledgeCode": "12.13",
    "grade": "12",
    "tier": "fast_trick",
    "sourceBook": "LD",
    "title": "Giải nhanh thực tế: Chỏm cầu & Hình nêm (khối gỗ bị vát góc α)",
    "formulaTex": "Chỏm cầu bán kính $R$, cao $h$: $V = \\pi h^2\\left(R - \\dfrac{h}{3}\\right),\\ S_{xq} = 2\\pi Rh$; $\\quad$ Hình nêm qua tâm trụ bán kính $R$, góc $\\alpha$: $V_1 = \\dfrac{2}{3}R^3\\tan\\alpha$, nêm còn lại $V_2 = \\left(\\dfrac{\\pi}{2}-\\dfrac{2}{3}\\right)R^3\\tan\\alpha$",
    "tipTex": "Kiểm tra nhanh công thức chỏm cầu: thay nửa mặt cầu $h = R$ được $V = \\pi R^2(R - R/3) = \\frac{2}{3}\\pi R^3$ và $S_{xq} = 2\\pi R^2$ — khớp 100% nửa khối cầu, không bao giờ sợ nhớ nhầm hệ số!",
    "quizPromptTex": "Chỏm cầu có chiều cao $h$ cắt từ khối cầu bán kính $R$ ($0 < h \\le 2R$) có thể tích là:",
    "quizOptions": [
      "$V = \\pi h^2\\left(R - \\dfrac{h}{3}\\right)$",
      "$V = \\dfrac{1}{3}\\pi h^2(3R - 2h)$",
      "$V = \\pi R^2\\left(h - \\dfrac{R}{3}\\right)$",
      "$V = \\dfrac{2}{3}\\pi R^2 h$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-14-pt-mat-phang-doan-chan-va-khoang-cach-oxyz",
    "knowledgeCode": "12.14",
    "grade": "12",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Phương trình mặt phẳng, Mặt phẳng đoạn chắn & Khoảng cách Oxyz",
    "formulaTex": "$a(x-x_0)+b(y-y_0)+c(z-z_0)=0$; $\\quad$ Đoạn chắn qua $A(a;0;0),B(0;b;0),C(0;0;c)$: $\\dfrac{x}{a}+\\dfrac{y}{b}+\\dfrac{z}{c}=1$; $\\quad d(M_0,(P))=\\dfrac{|ax_0+by_0+cz_0+d|}{\\sqrt{a^2+b^2+c^2}}$",
    "tipTex": "Mặt phẳng song song trục nào thì KHUYẾT ẩn đó (vd song song $Oz$ thì $cz=0 \\Rightarrow ax+by+d=0$). Khoảng cách giữa 2 mặt song song $ax+by+cz+d_1=0$ và $ax+by+cz+d_2=0$ (phải đưa về CÙNG hệ số $a,b,c$): $\\frac{|d_1-d_2|}{\\sqrt{a^2+b^2+c^2}}$.",
    "quizPromptTex": "Mặt phẳng đi qua ba điểm $A(2; 0; 0),\\ B(0; -3; 0),\\ C(0; 0; 4)$ có phương trình là:",
    "quizOptions": [
      "$\\dfrac{x}{2} - \\dfrac{y}{3} + \\dfrac{z}{4} = 1$",
      "$\\dfrac{x}{2} - \\dfrac{y}{3} + \\dfrac{z}{4} = 0$",
      "$2x - 3y + 4z = 1$",
      "$\\dfrac{x}{2} + \\dfrac{y}{3} + \\dfrac{z}{4} = 1$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-15-pt-duong-thang-va-khoang-cach-cheo-nhau-oxyz",
    "knowledgeCode": "12.15",
    "grade": "12",
    "tier": "core",
    "sourceBook": "LD",
    "title": "PT đường thẳng & Khoảng cách điểm–đường, hai đường chéo nhau Oxyz",
    "formulaTex": "$d(M,\\Delta) = \\dfrac{\\left|[\\overrightarrow{M_0M},\\vec{u}]\\right|}{|\\vec{u}|}$; $\\quad d(\\Delta_1,\\Delta_2) = \\dfrac{\\left|[\\vec{u}_1,\\vec{u}_2]\\cdot\\overrightarrow{M_1M_2}\\right|}{\\left|[\\vec{u}_1,\\vec{u}_2]\\right|}$",
    "tipTex": "Sơ đồ cây xét vị trí tương đối $\\Delta_1, \\Delta_2$: Tính $[\\vec{u}_1,\\vec{u}_2]$. Nếu $=\\vec{0} \\to$ song song hoặc trùng; nếu $\\neq \\vec{0}$ thì tính tiếp tích hỗn tạp $[\\vec{u}_1,\\vec{u}_2]\\cdot\\overrightarrow{M_1M_2}$ (bằng $0 \\to$ cắt nhau, khác $0 \\to$ chéo nhau).",
    "quizPromptTex": "Khoảng cách giữa hai đường thẳng chéo nhau $\\Delta_1$ (qua $M_1$, VTCP $\\vec{u}_1$) và $\\Delta_2$ (qua $M_2$, VTCP $\\vec{u}_2$) là:",
    "quizOptions": [
      "$\\dfrac{\\left|[\\vec{u}_1,\\vec{u}_2]\\cdot\\overrightarrow{M_1M_2}\\right|}{\\left|[\\vec{u}_1,\\vec{u}_2]\\right|}$",
      "$\\dfrac{\\left|[\\vec{u}_1,\\vec{u}_2]\\cdot\\overrightarrow{M_1M_2}\\right|}{|\\vec{u}_1|\\cdot|\\vec{u}_2|}$",
      "$\\dfrac{\\left|[\\overrightarrow{M_1M_2},\\vec{u}_1]\\right|}{|\\vec{u}_1|}$",
      "$\\left|[\\vec{u}_1,\\vec{u}_2]\\cdot\\overrightarrow{M_1M_2}\\right|$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-16-cong-thuc-goc-trong-khong-gian-oxyz-bay-sin-cos",
    "knowledgeCode": "12.16",
    "grade": "12",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Bẫy Sin vs Cos khi tính Góc trong không gian Oxyz",
    "formulaTex": "Cùng loại dùng $\\cos$: $\\cos((P),(Q))=|\\cos(\\vec{n}_1,\\vec{n}_2)|,\\ \\cos(\\Delta_1,\\Delta_2)=|\\cos(\\vec{u}_1,\\vec{u}_2)|$; $\\quad$ Khác loại (đường & mặt) dùng $\\sin$: $\\sin(\\Delta,(P)) = |\\cos(\\vec{u},\\vec{n})| = \\dfrac{|\\vec{u}\\cdot\\vec{n}|}{|\\vec{u}||\\vec{n}|}$",
    "tipTex": "Mẹo chống nhầm 100%: **Cùng loại** (mặt–mặt hoặc đường–đường) $\\to$ **COS**; **Khác loại** (đường–mặt: 1 VTCP $\\vec{u}$ đi với 1 VTPT $\\vec{n}$) $\\to$ **SIN**! Mọi góc hình học đều có trị tuyệt đối trên tử.",
    "quizPromptTex": "Trong không gian $Oxyz$, góc $\\varphi$ giữa đường thẳng $\\Delta$ (có VTCP $\\vec{u}$) và mặt phẳng $(P)$ (có VTPT $\\vec{n}$) được tính theo công thức:",
    "quizOptions": [
      "$\\sin\\varphi = \\dfrac{|\\vec{u}\\cdot\\vec{n}|}{|\\vec{u}|\\cdot|\\vec{n}|}$",
      "$\\cos\\varphi = \\dfrac{|\\vec{u}\\cdot\\vec{n}|}{|\\vec{u}|\\cdot|\\vec{n}|}$",
      "$\\sin\\varphi = \\dfrac{\\vec{u}\\cdot\\vec{n}}{|\\vec{u}|\\cdot|\\vec{n}|}$",
      "$\\tan\\varphi = \\dfrac{|\\vec{u}\\cdot\\vec{n}|}{|\\vec{u}|\\cdot|\\vec{n}|}$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-17-pt-mat-cau-va-tiep-xuc-giao-tuyen",
    "knowledgeCode": "12.17",
    "grade": "12",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Phương trình Mặt cầu & Hệ thức Pitago mặt phẳng cắt mặt cầu",
    "formulaTex": "$x^2+y^2+z^2-2ax-2by-2cz+d=0$ ($a^2+b^2+c^2-d>0,\\ R=\\sqrt{a^2+b^2+c^2-d}$); $\\quad (P)\\cap(S)=\\text{đường tròn }(H,r) \\Rightarrow R^2 = d^2(I,(P)) + r^2$",
    "tipTex": "Muốn tìm tâm $I(a;b;c)$ lấy hệ số $x,y,z$ chia cho $-2$. Mặt phẳng $(P)$ tiếp xúc mặt cầu $(S)$ khi $d(I,(P)) = R$; cắt theo giao tuyến lớn nhất (đường tròn lớn) khi $(P)$ đi qua tâm $I$ ($d=0, r=R$).",
    "quizPromptTex": "Mặt phẳng $(P)$ cắt mặt cầu $(S)$ tâm $I$, bán kính $R$ theo giao tuyến là đường tròn bán kính $r$. Khoảng cách $d = d(I, (P))$ thỏa mãn:",
    "quizOptions": [
      "$R^2 = d^2 + r^2$",
      "$r^2 = R^2 + d^2$",
      "$d^2 = R^2 + r^2$",
      "$R = d + r$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-17-mat-cau-ngoai-tiep-chop-va-cuc-tri-tam-ti-cu-oxyz",
    "knowledgeCode": "12.17",
    "grade": "12",
    "tier": "param_m",
    "sourceBook": "TTY",
    "title": "Giải nhanh Bán kính mặt cầu ngoại tiếp chóp & Tâm tỉ cự cực trị Oxyz",
    "formulaTex": "Chóp có cạnh bên $SA=h \\perp \\text{đáy}$: $R = \\sqrt{R_{\\text{đáy}}^2 + \\dfrac{h^2}{4}}$; $\\quad$ Mặt bên $(SAB)\\perp\\text{đáy}$ theo giao tuyến $AB$: $R = \\sqrt{R_1^2 + R_2^2 - \\dfrac{AB^2}{4}}$; $\\quad k_1\\overrightarrow{MA_1}+\\cdots+k_m\\overrightarrow{MA_m} = (k_1+\\cdots+k_m)\\overrightarrow{MI}$ với $k_1\\overrightarrow{IA_1}+\\cdots+k_m\\overrightarrow{IA_m}=\\vec{0}$",
    "tipTex": "Cực trị vectơ Oxyz: tìm tâm tỉ cự $I = \\frac{\\alpha A + \\beta B + \\gamma C}{\\alpha + \\beta + \\gamma}$, biểu thức $\\alpha MA^2 + \\beta MB^2 + \\gamma MC^2 = (\\alpha+\\beta+\\gamma)MI^2 + \\text{const}$, quy ngay về hình chiếu của $I$ lên mặt phẳng/mặt cầu!",
    "quizPromptTex": "Hình chóp $S.ABC$ có $SA = h$ vuông góc với mặt phẳng đáy $(ABC)$, và $\\triangle ABC$ có bán kính đường tròn ngoại tiếp là $R_{\\text{đáy}}$. Bán kính mặt cầu ngoại tiếp hình chóp là:",
    "quizOptions": [
      "$R = \\sqrt{R_{\\text{đáy}}^2 + \\dfrac{h^2}{4}}$",
      "$R = \\sqrt{R_{\\text{đáy}}^2 + h^2}$",
      "$R = \\dfrac{1}{2}\\sqrt{R_{\\text{đáy}}^2 + h^2}$",
      "$R = R_{\\text{đáy}} + \\dfrac{h}{2}$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-18-xac-suat-co-dieu-kien-va-cong-thuc-nhan",
    "knowledgeCode": "12.18",
    "grade": "12",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Xác suất có điều kiện & Công thức nhân tổng quát",
    "formulaTex": "$P(A \\mid B) = \\dfrac{P(AB)}{P(B)}\\ (P(B)>0)$; $\\quad P(AB) = P(B)\\cdot P(A \\mid B) = P(A)\\cdot P(B \\mid A)$; $\\quad P(\\overline{A}\\mid B) = 1 - P(A\\mid B)$",
    "tipTex": "Chữ nào đứng SAU dấu gạch đứng ``$\\mid B$'' (biến cố đã biết xảy ra) thì xác suất của chính nó nằm DƯỚI MẪU $P(B)$! Chú ý $P(\\overline{A}\\mid B) = 1 - P(A\\mid B)$, nhưng $P(A\\mid \\overline{B}) \\neq 1 - P(A\\mid B)$!",
    "quizPromptTex": "Với hai biến cố $A, B$ có $P(B) > 0$, khẳng định nào sau đây LUÔN ĐÚNG?",
    "quizOptions": [
      "$P(A \\mid B) = \\dfrac{P(AB)}{P(B)}$ và $P(\\overline{A} \\mid B) = 1 - P(A \\mid B)$",
      "$P(A \\mid B) = \\dfrac{P(AB)}{P(A)}$ và $P(A \\mid \\overline{B}) = 1 - P(A \\mid B)$",
      "$P(A \\mid B) = P(A) \\cdot P(B)$",
      "$P(A \\mid B) + P(B \\mid A) = 1$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-19-xac-suat-toan-phan-va-cong-thuc-bayes-so-do-cay",
    "knowledgeCode": "12.19",
    "grade": "12",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Công thức Xác suất toàn phần & Công thức Bayes (Sơ đồ cây)",
    "formulaTex": "Toàn phần: $P(A) = P(B)P(A\\mid B) + P(\\overline{B})P(A\\mid\\overline{B})$; $\\quad$ Bayes: $P(B \\mid A) = \\dfrac{P(B)P(A\\mid B)}{P(A)} = \\dfrac{P(B)P(A\\mid B)}{P(B)P(A\\mid B) + P(\\overline{B})P(A\\mid\\overline{B})}$",
    "tipTex": "Mẹo sơ đồ cây 2 tầng (sổ tay LĐ trang 41–42): Hỏi xuôi sang tầng 2 (tỉ lệ sản phẩm lỗi / xét nghiệm dương tính chung) $\\to$ **Toàn phần** (tổng các nhánh dẫn tới $A$); Biết kết quả tầng 2 hỏi ngược về nguồn tầng 1 (biết dương tính, tính xác suất mắc bệnh thật) $\\to$ **Bayes** (nhánh cần tìm chia tổng các nhánh tới $A$).",
    "quizPromptTex": "Một xét nghiệm y tế cho kết quả dương tính (biến cố $A$). Biết tỉ lệ mắc bệnh trong cộng đồng là $P(B)$, độ nhạy $P(A\\mid B)$ và tỉ lệ dương tính giả $P(A\\mid\\overline{B})$. Xác suất một người có kết quả dương tính thực sự mắc bệnh $P(B\\mid A)$ được tính bằng:",
    "quizOptions": [
      "$\\dfrac{P(B)P(A\\mid B)}{P(B)P(A\\mid B) + P(\\overline{B})P(A\\mid\\overline{B})}$",
      "$P(B)P(A\\mid B) + P(\\overline{B})P(A\\mid\\overline{B})$",
      "$\\dfrac{P(\\overline{B})P(A\\mid\\overline{B})}{P(B)P(A\\mid B) + P(\\overline{B})P(A\\mid\\overline{B})}$",
      "$1 - P(A\\mid\\overline{B})$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "vact-logic-suy-luan-menh-de-phan-dao",
    "knowledgeCode": "VACT.LOGIC.PROP",
    "grade": "V-ACT",
    "tier": "param_m",
    "sourceBook": "TTY",
    "title": "Quy tắc suy luận Logic V-ACT: Mệnh đề phản đảo & Điều kiện cần/đủ",
    "formulaTex": "$(P \\Rightarrow Q) \\equiv (\\overline{Q} \\Rightarrow \\overline{P}) \\equiv (\\overline{P} \\lor Q)$; $\\quad$ ``Chỉ khi $Q$ mới có $P$'' $\\equiv (P \\Rightarrow Q)$; $\\quad \\overline{P \\Rightarrow Q} \\equiv (P \\land \\overline{Q})$",
    "tipTex": "Bẫy tư duy logic ĐGNL V-ACT: Biết $P \\Rightarrow Q$ đúng thì CHỈ suy chắc chắn được phản đảo $\\overline{Q} \\Rightarrow \\overline{P}$ đúng; KHÔNG ĐƯỢC suy ngược $Q \\Rightarrow P$ hay $\\overline{P} \\Rightarrow \\overline{Q}$!",
    "quizPromptTex": "Cho quy tắc đúng: ``Chỉ khi đeo thẻ học sinh thì An mới được vào thư viện''. Nếu hôm nay An KHÔNG đeo thẻ học sinh thì kết luận nào chắc chắn đúng?",
    "quizOptions": [
      "An không được vào thư viện",
      "An vẫn có thể vào thư viện nếu đi cùng bạn",
      "Nếu An đeo thẻ học sinh thì chắc chắn An đang ở trong thư viện",
      "Không thể rút ra kết luận chắc chắn nào"
    ],
    "correctIndex": 0
  },
  {
    "slug": "vact-logic-hoan-vi-vong-va-chia-keo-euler",
    "knowledgeCode": "VACT.LOGIC.COUNT",
    "grade": "V-ACT",
    "tier": "fast_trick",
    "sourceBook": "TTY",
    "title": "Đếm nâng cao V-ACT: Xếp bàn tròn & Bài toán chia kẹo Euler",
    "formulaTex": "Xếp $n$ người quanh bàn tròn: $(n-1)!$ cách; $\\quad$ Chia $n$ vật giống nhau cho $k$ người ($x_1+\\cdots+x_k=n,\\ x_i\\ge 0$): $C_{n+k-1}^{k-1}$ cách (nếu mỗi người $\\ge 1$: $C_{n-1}^{k-1}$ cách)",
    "tipTex": "Bàn tròn cố định 1 người làm mốc nên còn $(n-1)!$. Nếu yêu cầu hai người $A, B$ ngồi cạnh nhau trên bàn tròn: buộc $(AB)$ thành 1 khối ($n-1$ phần tử trên bàn tròn $\\to (n-2)!$) rồi nhân $2!$ đảo chỗ $A, B$.",
    "quizPromptTex": "Số cách xếp $6$ người ngồi quanh một bàn tròn (chỉ phân biệt vị trí tương đối) là:",
    "quizOptions": [
      "$5! = 120$",
      "$6! = 720$",
      "$C_6^2 = 15$",
      "$2 \\cdot 5! = 240$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "vact-data-phan-tram-tang-truong-va-diem-phan-tram",
    "knowledgeCode": "VACT.DATA.RATIO",
    "grade": "V-ACT",
    "tier": "core",
    "sourceBook": "TTY",
    "title": "Phân tích số liệu V-ACT: Tốc độ tăng trưởng (%) vs Điểm phần trăm",
    "formulaTex": "Tăng/giảm tương đối: $\\%\\Delta = \\dfrac{V_{\\text{sau}} - V_{\\text{trước}}}{V_{\\text{trước}}} \\times 100\\%$; $\\quad$ Chênh lệch hai tỉ trọng $p_2\\% - p_1\\%$ gọi là **điểm phần trăm**; $\\quad \\text{CAGR} = \\left(\\dfrac{V_n}{V_0}\\right)^{1/n} - 1$",
    "tipTex": "Bẫy số 1 phần Phân tích số liệu V-ACT: Mẫu số của ``tăng bao nhiêu % so với năm $X$'' LUÔN LÀ giá trị của năm gốc $X$ ($V_{\\text{trước}}$). Và tỉ trọng tăng từ $20\\%$ lên $25\\%$ là tăng $5$ **điểm phần trăm**, nhưng tăng tương đối tới $\\frac{25-20}{20}=25\\%$!",
    "quizPromptTex": "Tỉ trọng xuất khẩu của mặt hàng A trong tổng kim ngạch tăng từ $20\\%$ (năm 2025) lên $25\\%$ (năm 2026). Phát biểu nào sau đây ĐÚNG?",
    "quizOptions": [
      "Tỉ trọng tăng $5$ điểm phần trăm (tương ứng mức tăng tương đối $25\\%$ so với năm 2025)",
      "Tỉ trọng tăng tương đối $5\\%$ so với năm 2025",
      "Tỉ trọng tăng $20\\%$ so với năm 2025",
      "Kim ngạch xuất khẩu tuyệt đối của mặt hàng A chắc chắn tăng đúng $25\\%$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "10-5-gia-tri-luong-giac-hai-goc-bu-nhau",
    "knowledgeCode": "10.5",
    "grade": "10",
    "tier": "core",
    "sourceBook": "BOTH",
    "title": "Giá trị lượng giác của hai góc bù nhau (0° đến 180°)",
    "formulaTex": "$\\sin(180^\\circ - \\alpha) = \\sin\\alpha$; $\\quad \\cos(180^\\circ - \\alpha) = -\\cos\\alpha$; $\\quad \\tan(180^\\circ - \\alpha) = -\\tan\\alpha$; $\\quad \\cot(180^\\circ - \\alpha) = -\\cot\\alpha$",
    "tipTex": "Khẩu quyết ``Sin bù'': hai góc bù nhau (tổng $180^\\circ$) chỉ có **sin** bằng nhau, còn cos, tan, cot đều ĐỔI DẤU!",
    "quizPromptTex": "Với $0^\\circ < \\alpha < 180^\\circ\\ (\\alpha \\neq 90^\\circ)$, khẳng định nào sau đây ĐÚNG?",
    "quizOptions": [
      "$\\sin(180^\\circ - \\alpha) = \\sin\\alpha$ và $\\cos(180^\\circ - \\alpha) = -\\cos\\alpha$",
      "$\\cos(180^\\circ - \\alpha) = \\cos\\alpha$ và $\\sin(180^\\circ - \\alpha) = -\\sin\\alpha$",
      "$\\tan(180^\\circ - \\alpha) = \\tan\\alpha$",
      "$\\sin(180^\\circ - \\alpha) = -\\sin\\alpha$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "10-10-trung-diem-trong-tam-vecto-oxy",
    "knowledgeCode": "10.10",
    "grade": "10",
    "tier": "core",
    "sourceBook": "TTY",
    "title": "Tọa độ vectơ, Trung điểm I & Trọng tâm G trong Oxy",
    "formulaTex": "$\\overrightarrow{AB} = (x_B - x_A;\\ y_B - y_A)$; $\\quad I = \\left(\\dfrac{x_A+x_B}{2};\\dfrac{y_A+y_B}{2}\\right)$; $\\quad G = \\left(\\dfrac{x_A+x_B+x_C}{3};\\dfrac{y_A+y_B+y_C}{3}\\right)$",
    "tipTex": "Tọa độ vectơ $\\overrightarrow{AB}$ luôn lấy **Điểm cuối trừ Điểm đầu** ($B - A$); còn độ dài đoạn thẳng $AB = \\sqrt{(x_B-x_A)^2 + (y_B-y_A)^2}$.",
    "quizPromptTex": "Trong mặt phẳng $Oxy$, trọng tâm $G$ của $\\triangle ABC$ có tọa độ được tính bằng:",
    "quizOptions": [
      "$G\\left(\\dfrac{x_A + x_B + x_C}{3};\\ \\dfrac{y_A + y_B + y_C}{3}\\right)$",
      "$G\\left(\\dfrac{x_A + x_B + x_C}{2};\\ \\dfrac{y_A + y_B + y_C}{2}\\right)$",
      "$G(x_A + x_B + x_C;\\ y_A + y_B + y_C)$",
      "$G\\left(\\dfrac{x_B - x_A}{3};\\ \\dfrac{y_B - y_A}{3}\\right)$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "10-13-so-trung-binh-trung-vi-mot-khong-ghep-nhom",
    "knowledgeCode": "10.13",
    "grade": "10",
    "tier": "core",
    "sourceBook": "TTY",
    "title": "Số trung bình, Trung vị Me và Tứ phân vị mẫu không ghép nhóm",
    "formulaTex": "$\\overline{x} = \\dfrac{x_1 + x_2 + \\cdots + x_n}{n}$; $\\quad$ Sắp không giảm: $M_e = Q_2$ là số chính giữa ($n$ lẻ) hoặc trung bình cộng 2 số giữa ($n$ chẵn)",
    "tipTex": "Khi mẫu có giá trị ngoại lệ (quá lớn hoặc quá nhỏ bất thường), phải dùng **Trung vị $M_e$** để đại diện xu thế trung tâm thay vì số trung bình $\\overline{x}$!",
    "quizPromptTex": "Khi mẫu số liệu xuất hiện một vài giá trị ngoại lệ (chênh lệch rất lớn so với phần còn lại), số đặc trưng nào phản ánh tốt nhất xu thế trung tâm?",
    "quizOptions": [
      "Trung vị $M_e$",
      "Số trung bình cộng $\\overline{x}$",
      "Khoảng biến thiên $R$",
      "Phương sai $s^2$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "10-19-doi-vtcp-vtpt-phuong-trinh-duong-thang-oxy",
    "knowledgeCode": "10.19",
    "grade": "10",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Đổi nhanh VTCP ↔ VTPT và Phương trình đường thẳng Oxy",
    "formulaTex": "VTPT $\\vec{n}=(a;b) \\leftrightarrow$ VTCP $\\vec{u}=(-b;a)$ hoặc $(b;-a)$; $\\quad$ Tổng quát: $a(x-x_0)+b(y-y_0)=0$; $\\quad$ Tham số: $\\begin{cases}x=x_0+u_1 t\\\\ y=y_0+u_2 t\\end{cases}$",
    "tipTex": "Đổi giữa $\\vec{n}$ và $\\vec{u}$ trong mặt phẳng $Oxy$: **Đảo chỗ 2 tọa độ và thêm dấu trừ vào 1 chỗ** (kiểm tra $\\vec{n}\\cdot\\vec{u} = 0$).",
    "quizPromptTex": "Đường thẳng $d: 3x - 4y + 7 = 0$ nhận vectơ nào dưới đây làm một vectơ chỉ phương?",
    "quizOptions": [
      "$\\vec{u} = (4; 3)$",
      "$\\vec{u} = (3; -4)$",
      "$\\vec{u} = (3; 4)$",
      "$\\vec{u} = (-4; 3)$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "10-23-quy-tac-cong-va-quy-tac-nhan",
    "knowledgeCode": "10.23",
    "grade": "10",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Phân biệt Quy tắc Cộng và Quy tắc Nhân trong bài toán đếm",
    "formulaTex": "Chia **Trường hợp** độc lập (xong ngay việc): $m + n$ cách; $\\quad$ Chia **Công đoạn** liên tiếp (phải làm đủ các bước): $m \\times n$ cách",
    "tipTex": "Tự hỏi: ``Làm xong bước 1 đã hoàn thành công việc chưa?'' — Đã xong rồi $\\to$ Cộng; Chưa xong, phải làm tiếp bước 2 $\\to$ Nhân!",
    "quizPromptTex": "Một công việc phải thực hiện liên tiếp qua $2$ công đoạn: công đoạn 1 có $m$ cách thực hiện, ứng với mỗi cách đó công đoạn 2 có $n$ cách thực hiện. Số cách hoàn thành công việc là:",
    "quizOptions": [
      "$m \\cdot n$",
      "$m + n$",
      "$m^n$",
      "$C_{m+n}^m$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-1-do-dai-cung-tron-va-cung-lien-ket-luong-giac",
    "knowledgeCode": "11.1",
    "grade": "11",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Đổi Độ ↔ Radian, Độ dài cung tròn & Khẩu quyết Cung liên kết",
    "formulaTex": "$\\alpha\\text{ (rad)} = \\dfrac{a^\\circ \\cdot \\pi}{180^\\circ}$; $\\quad l = R\\alpha$ ($\\alpha$ tính bằng rad); $\\quad \\sin^2 x + \\cos^2 x = 1,\\ 1 + \\tan^2 x = \\dfrac{1}{\\cos^2 x}$",
    "tipTex": "Khẩu quyết 4 cặp góc liên kết: **``Cos đối – Sin bù – Phụ chéo – Khác $\\pi$ tan và cot''** (ví dụ $\\cos(-x)=\\cos x$, $\\sin(\\frac{\\pi}{2}-x)=\\cos x$, $\\tan(x+\\pi)=\\tan x$).",
    "quizPromptTex": "Trên đường tròn bán kính $R = 10\\text{ cm}$, cung tròn có số đo $\\alpha = \\dfrac{\\pi}{5}\\text{ rad}$ có độ dài $l$ bằng:",
    "quizOptions": [
      "$2\\pi\\text{ cm}$",
      "$50\\pi\\text{ cm}$",
      "$\\pi\\text{ cm}$",
      "$20\\pi\\text{ cm}$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-3-chu-ky-va-tap-gia-tri-ham-so-luong-giac",
    "knowledgeCode": "11.3",
    "grade": "11",
    "tier": "core",
    "sourceBook": "TTY",
    "title": "Tập giá trị và Chu kỳ tuần hoàn của Hàm số lượng giác",
    "formulaTex": "$-1 \\le \\sin u, \\cos u \\le 1$; $\\quad T_{\\sin(\\omega x+\\varphi)} = T_{\\cos(\\omega x+\\varphi)} = \\dfrac{2\\pi}{|\\omega|}$; $\\quad T_{\\tan(\\omega x+\\varphi)} = T_{\\cot(\\omega x+\\varphi)} = \\dfrac{\\pi}{|\\omega|}$",
    "tipTex": "Chỉ có hàm $\\cos x$ là hàm **chẵn** (đồ thị đối xứng qua $Oy$), còn $\\sin x, \\tan x, \\cot x$ đều là hàm **lẻ** (đối xứng qua gốc $O$).",
    "quizPromptTex": "Chu kỳ tuần hoàn của hai hàm số $y = \\sin(3x - \\frac{\\pi}{4})$ và $y = \\tan(2x)$ lần lượt là:",
    "quizOptions": [
      "$\\dfrac{2\\pi}{3}$ và $\\dfrac{\\pi}{2}$",
      "$\\dfrac{2\\pi}{3}$ và $\\pi$",
      "$\\dfrac{\\pi}{3}$ và $\\dfrac{\\pi}{2}$",
      "$6\\pi$ và $2\\pi$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-13-dinh-ly-talet-va-thiet-dien-song-song",
    "knowledgeCode": "11.13",
    "grade": "11",
    "tier": "core",
    "sourceBook": "TTY",
    "title": "Giao tuyến của ba mặt phẳng & Định lý Talet trong không gian",
    "formulaTex": "$\\begin{cases}d \\parallel (P),\\ d \\subset (Q)\\\\ (P) \\cap (Q) = \\Delta\\end{cases} \\Rightarrow \\Delta \\parallel d$; $\\quad (P) \\parallel (Q),\\ (R)\\cap(P)=a,\\ (R)\\cap(Q)=b \\Rightarrow a \\parallel b$",
    "tipTex": "Muốn dựng thiết diện qua điểm $M$ và song song với đường thẳng $d$: từ $M$ kẻ đường thẳng song song với $d$ trên mặt phẳng đồng phẳng chứa cả $M$ và $d$.",
    "quizPromptTex": "Nếu đường thẳng $d$ song song với mặt phẳng $(P)$, và mặt phẳng $(Q)$ chứa $d$ cắt $(P)$ theo giao tuyến $\\Delta$ thì:",
    "quizOptions": [
      "$\\Delta$ song song với $d$",
      "$\\Delta$ cắt $d$",
      "$\\Delta$ chéo nhau với $d$",
      "$\\Delta$ vuông góc với $d$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-15-16-gioi-han-day-so-ham-so-nhan-lien-hop",
    "knowledgeCode": "11.16",
    "grade": "11",
    "tier": "core",
    "sourceBook": "TTY",
    "title": "Giới hạn cơ bản của dãy số, hàm số & Nhân lượng liên hợp",
    "formulaTex": "$|q|<1 \\Rightarrow \\lim q^n = 0$; $\\quad \\lim_{x\\to 0}\\dfrac{\\sin x}{x} = 1$; $\\quad \\sqrt{A}-\\sqrt{B} = \\dfrac{A-B}{\\sqrt{A}+\\sqrt{B}}$; $\\quad \\sqrt[3]{A}-\\sqrt[3]{B} = \\dfrac{A-B}{\\sqrt[3]{A^2}+\\sqrt[3]{AB}+\\sqrt[3]{B^2}}$",
    "tipTex": "Khi $x \\to -\\infty$, đưa $x^2$ ra khỏi căn bậc hai nhớ mang dấu trừ: $\\sqrt{ax^2 + bx + c} = |x|\\sqrt{a + \\frac{b}{x} + \\frac{c}{x^2}} = -x\\sqrt{a + \\dots}$ (bẫy cực hay sai dấu!).",
    "quizPromptTex": "Khi $x \\to -\\infty$, biểu thức $\\sqrt{4x^2 + 3x + 1}$ được đưa $x$ ra ngoài dấu căn đúng nhất là:",
    "quizOptions": [
      "$-x\\sqrt{4 + \\dfrac{3}{x} + \\dfrac{1}{x^2}}$",
      "$x\\sqrt{4 + \\dfrac{3}{x} + \\dfrac{1}{x^2}}$",
      "$-2x + 3$",
      "$2x\\sqrt{1 + \\dfrac{3}{x}}$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-18-quy-tac-luy-thua-so-mu-thuc-va-dkxd",
    "knowledgeCode": "11.18",
    "grade": "11",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Phép toán Lũy thừa & Tập xác định của hàm lũy thừa y = [u(x)]^α",
    "formulaTex": "$a^m\\cdot a^n = a^{m+n}$; $\\ \\dfrac{a^m}{a^n}=a^{m-n}$; $\\ \\sqrt[n]{a^m} = a^{m/n}$; $\\quad$ ĐKXĐ $y=[u(x)]^\\alpha$: $\\alpha\\in\\mathbb{Z}^+ \\to u$ tùy ý; $\\alpha\\in\\mathbb{Z}^- \\cup\\{0\\} \\to u\\neq 0$; $\\alpha\\notin\\mathbb{Z} \\to u > 0$",
    "tipTex": "Bẫy tập xác định: Số mũ KHÔNG NGUYÊN (như $1/3, \\sqrt{2}, -0{,}5$) bắt buộc cơ số $u(x) > 0$ (khác với $\\sqrt[3]{u(x)}$ xác định với mọi $u(x) \\in \\mathbb{R}$!).",
    "quizPromptTex": "Điều kiện xác định của hàm số lũy thừa $y = (x - 2)^{\\frac{1}{3}}$ là:",
    "quizOptions": [
      "$x > 2$",
      "$x \\in \\mathbb{R}$",
      "$x \\ge 2$",
      "$x \\neq 2$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-24-goc-duong-thang-va-mat-phang-khong-gian",
    "knowledgeCode": "11.24",
    "grade": "11",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Xác định Góc giữa đường thẳng d và mặt phẳng (P) trong hình không gian",
    "formulaTex": "Góc $(d,(P)) = (d, d') \\in [0^\\circ; 90^\\circ]$ với $d'$ là hình chiếu vuông góc của $d$ lên $(P)$; $\\quad \\sin(d,(P)) = \\dfrac{MH}{MI}$ ($I = d\\cap(P),\\ MH \\perp (P)$)",
    "tipTex": "Quy trình 3 bước tìm góc giữa cạnh bên $SM$ và mặt phẳng $(P)$: (1) Tìm giao điểm $I = SM \\cap (P)$; (2) Từ $S$ hạ $SH \\perp (P)$; (3) Góc cần tìm chính là $\\widehat{SIH}$!",
    "quizPromptTex": "Cho hình chóp $S.ABC$ có $SA \\perp (ABC)$. Góc giữa cạnh bên $SC$ và mặt phẳng đáy $(ABC)$ là góc nào?",
    "quizOptions": [
      "$\\widehat{SCA}$",
      "$\\widehat{SAC}$",
      "$\\widehat{SCB}$",
      "$\\widehat{ASC}$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "11-33-dao-ham-cap-hai",
    "knowledgeCode": "11.33",
    "grade": "11",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Đạo hàm cấp hai & Liên hệ dao động điều hòa / gia tốc",
    "formulaTex": "$f''(x) = [f'(x)]'$; $\\quad x(t) = A\\cos(\\omega t + \\varphi) \\Rightarrow a(t) = x''(t) = -\\omega^2 A\\cos(\\omega t + \\varphi) = -\\omega^2 x(t)$",
    "tipTex": "Đạo hàm cấp hai của $\\sin(\\omega x+\\varphi)$ và $\\cos(\\omega x+\\varphi)$ luôn quay lại chính nó nhân với $-\\omega^2$!",
    "quizPromptTex": "Cho hàm số $f(x) = \\cos(2x + 1)$. Đạo hàm cấp hai $f''(x)$ bằng:",
    "quizOptions": [
      "$-4\\cos(2x + 1)$",
      "$-2\\cos(2x + 1)$",
      "$4\\cos(2x + 1)$",
      "$-4\\sin(2x + 1)$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-6-quy-tac-hinh-hop-va-trong-tam-tu-dien",
    "knowledgeCode": "12.6",
    "grade": "12",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Quy tắc Hình hộp & Trọng tâm tứ diện trong không gian",
    "formulaTex": "Hình hộp $ABCD.A'B'C'D'$: $\\overrightarrow{AB} + \\overrightarrow{AD} + \\overrightarrow{AA'} = \\overrightarrow{AC'}$; $\\quad$ Trọng tâm $G$ tứ diện $ABCD$: $\\overrightarrow{GA}+\\overrightarrow{GB}+\\overrightarrow{GC}+\\overrightarrow{GD} = \\vec{0}$, $G = \\dfrac{A+B+C+D}{4}$",
    "tipTex": "Ba vectơ xuất phát từ cùng một đỉnh của hình hộp cộng lại ra đúng vectơ **đường chéo lớn** xuất phát từ đỉnh đó! Trọng tâm tứ diện chia $4$ (khác trọng tâm tam giác chia $3$).",
    "quizPromptTex": "Cho hình hộp $ABCD.A'B'C'D'$. Tổng ba vectơ $\\overrightarrow{AB} + \\overrightarrow{AD} + \\overrightarrow{AA'}$ bằng:",
    "quizOptions": [
      "$\\overrightarrow{AC'}$",
      "$\\overrightarrow{AC}$",
      "$\\overrightarrow{BD'}$",
      "$3\\overrightarrow{AC'}$"
    ],
    "correctIndex": 0
  },
  {
    "slug": "12-9-khoang-bien-thien-va-khoang-tu-phan-vi-mau-ghep-nhom",
    "knowledgeCode": "12.9",
    "grade": "12",
    "tier": "core",
    "sourceBook": "LD",
    "title": "Khoảng biến thiên R & Khoảng tứ phân vị ΔQ của mẫu số liệu ghép nhóm",
    "formulaTex": "Nhóm đầu $[u_1; u_2)$ đến nhóm cuối $[u_k; u_{k+1})$ (tần số $>0$): $R = u_{k+1} - u_1$; $\\quad \\Delta_Q = Q_3 - Q_1$",
    "tipTex": "Chú ý bẫy: Nếu bảng ghép nhóm có nhóm đầu hoặc nhóm cuối có tần số bằng $0$, phải bỏ qua nhóm tần số $0$ đó trước khi lấy đầu mút phải cuối trừ đầu mút trái đầu! $\\Delta_Q$ không bị ảnh hưởng bởi giá trị ngoại lệ ở hai đầu.",
    "quizPromptTex": "Một mẫu số liệu ghép nhóm gồm các nhóm liên tiếp có tần số dương từ nhóm đầu $[10; 20)$ đến nhóm cuối $[50; 60)$, biết $Q_1 = 22{,}5$ và $Q_3 = 46{,}5$. Khoảng biến thiên $R$ và khoảng tứ phân vị $\\Delta_Q$ lần lượt là:",
    "quizOptions": [
      "$R = 50$ và $\\Delta_Q = 24$",
      "$R = 40$ và $\\Delta_Q = 24$",
      "$R = 50$ và $\\Delta_Q = 34$",
      "$R = 60$ và $\\Delta_Q = 24$"
    ],
    "correctIndex": 0
  }
];

export interface FormulaMasterySnapshot {
  pMastery: number;
  pInit?: number;
  halfLifeDays: number;
  lastPracticedAtMs: number | null;
}

/**
 * Tự động nhận diện chế độ khảo công thức dựa trên loại kỳ thi (examType), tiêu đề đề
 * và tập mã bài (knowledgeCodes) thực tế có trong đề.
 */
export function inferExamFormulaMode(opts: {
  examType?: string | null;
  title?: string | null;
  knowledgeCodes?: string[];
  hasParamMQuestions?: boolean;
}): { mode: ExamFormulaMode; allowedTiers: FormulaTier[] } {
  const raw = `${opts.examType ?? ""} ${opts.title ?? ""}`.toLowerCase();
  const codes = opts.knowledgeCodes ?? [];
  const hasVactCode = codes.some((c) => c === "VACT" || c.startsWith("VACT."));

  if (
    hasVactCode
    || /v-?act|đgnl|dgnl|đánh giá năng lực|danh gia nang luc|hsa|tsa/.test(raw)
  ) {
    return {
      mode: "vact_dgnl",
      allowedTiers: ["core", "fast_trick", "param_m"],
    };
  }

  if (
    /tốt nghiệp|tot nghiep|thpt|minh họa|minh hoa|thi thử|thi thu|tổng ôn|tong on/.test(raw)
  ) {
    return {
      mode: "thpt_graduation",
      allowedTiers: opts.hasParamMQuestions
        ? ["core", "fast_trick", "param_m"]
        : ["core", "fast_trick"],
    };
  }

  // Mặc định: Đề ôn bài học, 15 phút, Giữa kỳ (GK1/GK2), Học kỳ (HK1/HK2)
  // -> Chỉ khảo đúng công thức chuẩn SGK (core), mở thêm param_m nếu đề thực sự có câu chứa tham số m.
  return {
    mode: "lesson_periodic",
    allowedTiers: opts.hasParamMQuestions ? ["core", "param_m"] : ["core"],
  };
}

/**
 * Chọn ra 5–8 thẻ công thức sát nhất cho bài khảo 90 giây trước khi bắt đầu làm đề:
 * 1. Lọc đúng tầng công thức (allowedTiers) của loại kỳ thi.
 * 2. Ưu tiên tuyệt đối các thẻ trùng mã bài (knowledgeCode) có mặt trong đề thi.
 * 3. Xếp hạng theo mức nhớ hiệu dụng Ebbinghaus (pEffective thấp nhất lên trước — tức công thức
 *    chưa thuộc hoặc đã lâu chưa ôn đang bị rơi trên đường cong quên).
 */
export function selectPreExamFormulaCards<T extends Pick<FormulaSeedCard, "slug" | "knowledgeCode" | "grade" | "tier">>(
  allCards: T[],
  opts: {
    examType?: string | null;
    title?: string | null;
    examGrade?: string | null;
    knowledgeCodes: string[];
    hasParamMQuestions?: boolean;
    masteryBySlug?: ReadonlyMap<string, FormulaMasterySnapshot>;
    nowMs?: number;
    limit?: number;
  },
): { mode: ExamFormulaMode; cards: T[] } {
  const nowMs = opts.nowMs ?? Date.now();
  const limit = Math.max(3, Math.min(10, opts.limit ?? 6));
  const { mode, allowedTiers } = inferExamFormulaMode(opts);
  const tierSet = new Set<FormulaTier>(allowedTiers);
  const examCodeSet = new Set(opts.knowledgeCodes.filter(Boolean));
  const gradeMatch = /(10|11|12)/.exec(opts.examGrade ?? "")?.[1] ?? null;

  const eligible = allCards.filter((card) => tierSet.has(card.tier));

  // Ánh xạ mã bài sang mã chương (khớp seedKnowledge.ts) để bài lý thuyết mở đầu vẫn lấy đúng công thức cùng chương
  const chapterOf = (code: string): string => {
    const m = /^(10|11|12)\.(\d+)$/.exec(code);
    if (!m) return code.split(".")[0] ?? code;
    const g = m[1], n = Number(m[2]);
    if (g === "10") return n<=2?"10.C1":n<=4?"10.C2":n<=6?"10.C3":n<=11?"10.C4":n<=14?"10.C5":n<=18?"10.C6":n<=22?"10.C7":n<=25?"10.C8":"10.C9";
    if (g === "11") return n<=4?"11.C1":n<=7?"11.C2":n<=9?"11.C3":n<=14?"11.C4":n<=17?"11.C5":n<=21?"11.C6":n<=27?"11.C7":n<=30?"11.C8":"11.C9";
    return n<=5?"12.C1":n<=8?"12.C2":n<=10?"12.C3":n<=13?"12.C4":n<=17?"12.C5":"12.C6";
  };
  const examChapterSet = new Set([...examCodeSet].map(chapterOf));

  // Tập ứng viên chính: khớp trực tiếp mã bài hoặc cùng chương với câu hỏi trong đề
  let pool = eligible.filter(
    (card) => examCodeSet.has(card.knowledgeCode) || examChapterSet.has(chapterOf(card.knowledgeCode)),
  );

  // Nếu đề chưa gán đủ mã bài (vd đề thư viện mới nhập), mở rộng thông minh theo loại đề
  if (pool.length < limit) {
    const fallback = eligible.filter((card) => {
      if (pool.includes(card)) return false;
      if (mode === "vact_dgnl") return true;
      if (mode === "thpt_graduation") {
        return card.grade === "12" || ["11.2", "11.6", "11.7", "11.19", "11.20", "11.21", "11.26", "11.27", "11.32"].includes(card.knowledgeCode);
      }
      return gradeMatch ? card.grade === gradeMatch : true;
    });
    pool = [...pool, ...fallback];
  }

  const scoreCard = (card: T): { directHit: number; pEff: number; tierBoost: number } => {
    const directHit = examCodeSet.has(card.knowledgeCode) ? 0 : examChapterSet.has(chapterOf(card.knowledgeCode)) ? 1 : 2;
    const snap = opts.masteryBySlug?.get(card.slug);
    const pEff = snap
      ? effectiveMastery(snap.pMastery, {
          pBase: snap.pInit ?? 0.15,
          daysSincePractice: snap.lastPracticedAtMs ? daysBetween(snap.lastPracticedAtMs, nowMs) : 30,
          halfLifeDays: snap.halfLifeDays || DEFAULT_HALF_LIFE_DAYS,
        })
      : 0.15;
    // Với đề TN THPT ưu tiên xen kẽ cả core + fast_trick; với V-ACT ưu tiên param_m + fast_trick
    const tierBoost =
      mode === "vact_dgnl" && card.tier === "param_m"
        ? -0.05
        : mode === "thpt_graduation" && card.tier === "fast_trick"
          ? -0.03
          : 0;
    return { directHit, pEff: pEff + tierBoost, tierBoost };
  };

  const ranked = [...pool].sort((a, b) => {
    const sa = scoreCard(a);
    const sb = scoreCard(b);
    if (sa.directHit !== sb.directHit) return sa.directHit - sb.directHit;
    return sa.pEff - sb.pEff;
  });

  // Tránh dồn quá 2 thẻ trùng cùng 1 bài học trong một lượt khảo 6 câu nếu còn nhiều bài khác trong đề
  const picked: T[] = [];
  const countByCode = new Map<string, number>();
  for (const card of ranked) {
    if (picked.length >= limit) break;
    const used = countByCode.get(card.knowledgeCode) ?? 0;
    if (used >= 2) continue;
    picked.push(card);
    countByCode.set(card.knowledgeCode, used + 1);
  }
  if (picked.length < limit) {
    for (const card of ranked) {
      if (picked.length >= limit) break;
      if (!picked.includes(card)) picked.push(card);
    }
  }

  return { mode, cards: picked };
}