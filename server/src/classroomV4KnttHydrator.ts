// Bộ nạp tự động 130/130 Bài giảng SGK & Chuyên đề Học tập Toán 10–11–12 Kết nối tri thức
// từ manifest chuẩn + Rút câu hỏi thực chiến 4 định dạng từ Ngân hàng KT2·PASS + Dọn vệ sinh phân loại H-SCA
// + Bộ thao tác Quản trị Đối xứng 1–1 (Chương, Bài, Phân cảnh, Công thức, Rút câu Ngân hàng, Cấp quyền Học sinh).

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type {
  ChapterSeedV4,
  DynamicEssayTemplateSeedV4,
  LessonSeedV4,
  MandatoryQuestionSeedV4,
} from "./classroomV4CurriculumSeed";
import type { SqliteDbLike } from "./lessonStudyPlayerService";

interface ManifestSceneItem {
  scene: number;
  label: string;
  startSec: number;
  endSec: number;
  durationSec: number;
}

interface ManifestLessonItem {
  lessonCode: string;
  canonicalKnowledgeNodeCode: string;
  slug: string;
  gradeNumber: 10 | 11 | 12;
  gradeLabel: string;
  chapterNumber: number;
  chapterTitle: string;
  bankLessonTitle: string;
  displayTitle: string;
  existingBankLessonId: number | null;
  sgkPages: string;
  category: "core" | "ontap" | "cdht";
  isElectiveChuyenDe: boolean;
  summary: string;
  videoUrl: string;
  videoDriveViewUrl?: string;
  durationSec?: number;
  sceneTimeline?: ManifestSceneItem[];
  pdfLocalUrl?: string;
  pdfDriveUrl?: string;
  keyFormulasTex?: string[];
  relatedCasioSkillCodes?: string[];
}

let cachedManifestLessons: ManifestLessonItem[] | null = null;

function scrubLegacyCf(text: string): string {
  return String(text ?? "")
    .replace(/tần\s*số\s*tích\s*lũy/gi, "tổng tần số các nhóm trước")
    .replace(/\bcf_i\b/gi, "m_i")
    .replace(/(?:cột|dòng|bảng)\s*(?:cf|c_f)\b/gi, "dòng tần số");
}

export function loadKntt130ManifestLessons(): ManifestLessonItem[] {
  if (cachedManifestLessons) return cachedManifestLessons;
  const candidates = [
    resolve(import.meta.dir, "../../data/kntt_130_lesson_study_manifest.json"),
    resolve(process.cwd(), "data/kntt_130_lesson_study_manifest.json"),
    "/srv/hoc-toan/data/kntt_130_lesson_study_manifest.json",
    "/app/data/kntt_130_lesson_study_manifest.json",
  ];
  for (const p of candidates) {
    try {
      if (existsSync(p)) {
        const parsed = JSON.parse(readFileSync(p, "utf-8"));
        const list = Array.isArray(parsed?.lessons) ? parsed.lessons : Array.isArray(parsed) ? parsed : [];
        if (list.length > 0) {
          cachedManifestLessons = list as ManifestLessonItem[];
          return cachedManifestLessons;
        }
      }
    } catch {
      // try next path
    }
  }
  cachedManifestLessons = [];
  return cachedManifestLessons;
}

function inferFormulaAndTemplateForLesson(item: ManifestLessonItem): {
  formulaCodes: string[];
  template: DynamicEssayTemplateSeedV4;
} {
  const t = `${item.chapterTitle} ${item.bankLessonTitle}`.toLowerCase();
  if (/thống kê|mẫu số liệu|phương sai|tứ phân vị|trung vị|phân tán/.test(t)) {
    return {
      formulaCodes: ["CD9_THONG_KE_XAC_SUAT_KNTT"],
      template: {
        templateCode: "TPL_G11_KNTT_IQR",
        title: "Tính cỡ mẫu & Khoảng tứ phân vị ΔQ trên bảng 2 dòng chuẩn SGK Kết nối tri thức",
        dangLabel: "Thống kê mẫu số liệu ghép nhóm 2 dòng KNTT",
        generatorKind: "kntt_grouped_iqr",
        deductionWarnings: ["Cộng trực tiếp tần số trên bảng 2 dòng chuẩn KNTT (Nhóm + Tần số), không kẻ cột tích lũy."],
      },
    };
  }
  if (/xác suất|biến cố|bayes|nhị thức|tổ hợp|hoán vị|chỉnh hợp|quy tắc đếm|biến ngẫu nhiên/.test(t)) {
    return {
      formulaCodes: ["CD9_THONG_KE_XAC_SUAT_KNTT"],
      template: {
        templateCode: "TPL_G12_BAYES_TREE",
        title: "Giải bài toán Xác suất có điều kiện & Công thức Bayes 3 bước",
        dangLabel: "Tổ hợp & Xác suất thực chiến",
        generatorKind: "bayes_conditional",
        deductionWarnings: ["Định nghĩa rõ biến cố và không gian mẫu trước khi áp dụng công thức xác suất."],
      },
    };
  }
  if (/đồ thị.*dijkstra|đường đi ngắn nhất|quy hoạch tuyến tính|bất phương trình bậc nhất hai ẩn|tài chính|lãi suất/.test(t)) {
    const isGraph = /đồ thị|ngắn nhất|euler|hamilton/.test(t);
    return {
      formulaCodes: ["CD10_TOI_UU_DIJKSTRA"],
      template: isGraph
        ? {
            templateCode: "TPL_TN27_DIJKSTRA",
            title: "Tìm đường đi ngắn nhất trên đồ thị trọng số dương bằng Thuật toán Dijkstra",
            dangLabel: "Lý thuyết đồ thị & Tối ưu",
            generatorKind: "dijkstra_shortest_path",
            deductionWarnings: ["Cập nhật nhãn ngắn nhất qua từng đỉnh cố định, không chọn cảm tính theo số cạnh."],
          }
        : {
            templateCode: "TPL_G10_LINEAR_OPT",
            title: "Tìm lợi nhuận lớn nhất trên miền đa giác nghiệm quy hoạch tuyến tính",
            dangLabel: "Quy hoạch tuyến tính & Toán thực tế",
            generatorKind: "linear_opt_profit",
            deductionWarnings: ["Kiểm tra giá trị hàm mục tiêu tại tất cả các đỉnh của miền nghiệm đa giác lồi."],
          },
    };
  }
  if (/trong không gian|oxyz|vectơ trong không gian|mặt phẳng|mặt cầu/.test(t) && item.gradeNumber === 12) {
    return {
      formulaCodes: ["CD8_OXYZ", "CD11_CONG_THUC_GIAI_NHANH"],
      template: {
        templateCode: "TPL_G12_OXYZ_DIST",
        title: "Tính khoảng cách & Bán kính mặt cầu tiếp xúc mặt phẳng trong không gian Oxyz",
        dangLabel: "Phương pháp tọa độ trong không gian Oxyz",
        generatorKind: "oxyz_plane_dist",
        deductionWarnings: ["Kiểm tra kỹ dấu của hằng số tự do d trong phương trình tổng quát mặt phẳng."],
      },
    };
  }
  if (/vuông góc|nhị diện|khoảng cách|chóp|lăng trụ|song song|hình học không gian/.test(t)) {
    return {
      formulaCodes: ["CD7_HINH_KHONG_GIAN"],
      template: {
        templateCode: "TPL_G11_DIHEDRAL",
        title: "Tính khoảng cách và góc phẳng nhị diện trong hình chóp",
        dangLabel: "Hình học không gian cổ điển",
        generatorKind: "geometry_dihedral",
        deductionWarnings: ["Chỉ rõ giao tuyến và hai đường thẳng vuông góc với giao tuyến khi xác định góc nhị diện."],
      },
    };
  }
  if (/lượng giác|sin|cos/.test(t)) {
    return {
      formulaCodes: ["CD2_PT_BPT"],
      template: {
        templateCode: "TPL_G11_TRIG_ROOTS",
        title: "Giải và đếm số nghiệm phương trình lượng giác trên đoạn",
        dangLabel: "Hàm số & Phương trình lượng giác",
        generatorKind: "trig_root_count",
        deductionWarnings: ["Ghi đúng họ nghiệm theo đơn vị radian hoặc độ thống nhất trong toàn bài."],
      },
    };
  }
  if (/tọa độ|đường thẳng|đường tròn|elip|hypebol|parabol|conic|vectơ/.test(t)) {
    return {
      formulaCodes: ["CD6_OXY_CONIC"],
      template: {
        templateCode: "TPL_G12_OXYZ_DIST",
        title: "Bài toán khoảng cách & Tọa độ vectơ chuẩn 3 bước",
        dangLabel: "Phương pháp tọa độ & Vectơ",
        generatorKind: "oxyz_plane_dist",
        deductionWarnings: ["Trình bày rõ tọa độ vectơ pháp tuyến / chỉ phương trước khi lập phương trình."],
      },
    };
  }
  if (/mũ|lôgarit/.test(t)) {
    return {
      formulaCodes: ["CD1_MU_LOGA", "CD2_PT_BPT"],
      template: {
        templateCode: "TPL_G10_LINEAR_OPT",
        title: "Bài toán thực tế tăng trưởng & Tối ưu nguồn lực 3 bước",
        dangLabel: "Hàm số Mũ – Lôgarit & Ứng dụng",
        generatorKind: "linear_opt_profit",
        deductionWarnings: ["Luôn đặt điều kiện biểu thức dưới dấu lôgarit dương trước khi biến đổi."],
      },
    };
  }
  if (/nguyên hàm|tích phân/.test(t)) {
    return {
      formulaCodes: ["CD5_TICH_PHAN", "CD11_CONG_THUC_GIAI_NHANH"],
      template: {
        templateCode: "TPL_G12_CUBIC_EXTREMA",
        title: "Khảo sát cực trị & Ứng dụng giải tích trên đoạn",
        dangLabel: "Giải tích & Ứng dụng thực tiễn",
        generatorKind: "cubic_extrema",
        deductionWarnings: ["Xét dấu biểu thức dưới dấu giá trị tuyệt đối trước khi tách cận tích phân."],
      },
    };
  }
  if (/dãy số|cấp số/.test(t)) {
    return {
      formulaCodes: ["CD3_CSC_CSN"],
      template: {
        templateCode: "TPL_G10_LINEAR_OPT",
        title: "Bài toán thực tế tích lũy & Quy hoạch sản xuất 3 bước",
        dangLabel: "Dãy số – Cấp số cộng – Cấp số nhân",
        generatorKind: "linear_opt_profit",
        deductionWarnings: ["Xác định rõ số số hạng n và số hạng đầu u_1 của dãy số thực tế."],
      },
    };
  }
  return {
    formulaCodes: [item.gradeNumber === 12 ? "CD4_KSHS" : "CD0_NEN_TANG"],
    template: {
      templateCode: item.gradeNumber === 10 ? "TPL_G10_LINEAR_OPT" : "TPL_G12_CUBIC_EXTREMA",
      title:
        item.gradeNumber === 10
          ? "Bài toán Tối ưu Đại số & Hệ bất phương trình 3 bước"
          : "Khảo sát sự biến thiên & Cực trị hàm số 3 bước chốt",
      dangLabel: "Trọng tâm Đại số & Giải tích",
      generatorKind: item.gradeNumber === 10 ? "linear_opt_profit" : "cubic_extrema",
      deductionWarnings: ["Ghi rõ tập xác định D trước khi lập bảng xét dấu hoặc đạo hàm."],
    },
  };
}

function buildFallbackFourFormatPackForLesson(
  item: ManifestLessonItem,
  formulaTopicCode: string,
  essayTemplateCode: string,
): MandatoryQuestionSeedV4[] {
  const cleanTitle = scrubLegacyCf(item.bankLessonTitle || item.displayTitle);
  const g = item.gradeNumber;
  const pfx = item.lessonCode;

  if (formulaTopicCode === "CD9_THONG_KE_XAC_SUAT_KNTT") {
    return [
      {
        code: `${pfx}_Q1_MC`,
        questionType: "multiple_choice",
        level: 1,
        dangLabel: `Dạng 1: Trọng tâm ${cleanTitle}`,
        promptTex: `[${cleanTitle}] Cho mẫu số liệu ghép nhóm gồm 3 nhóm $[10; 20),\\ [20; 30),\\ [30; 40)$ với tần số lần lượt là $5;\\ 10;\\ 5$. Cỡ mẫu $n$ của mẫu số liệu bằng:`,
        options: ["$20$", "$30$", "$15$", "$10$"],
        answerTex: "A",
        explanationTex: "Cộng trực tiếp dòng tần số trên bảng 2 dòng KNTT: $n = 5 + 10 + 5 = 20$.",
        hintTex: "Cỡ mẫu bằng tổng các tần số $m_i$.",
        formulaTopicCode,
      },
      {
        code: `${pfx}_Q2_TF`,
        questionType: "true_false",
        level: 2,
        dangLabel: `Dạng 2: Đọc bảng & Kiểm chứng ${cleanTitle}`,
        promptTex: `[${cleanTitle}] Xét mẫu số liệu ghép nhóm bảng 2 dòng chuẩn KNTT gồm các nhóm $[0; 10),\\ [10; 20),\\ [20; 30)$ có tần số lần lượt là $4;\\ 8;\\ 4$.`,
        options: [
          "Cỡ mẫu của mẫu số liệu là $n = 16$.",
          "Giá trị đại diện của nhóm $[10; 20)$ là $15$.",
          "Số trung bình của mẫu số liệu ghép nhóm bằng $15$.",
          "Khoảng biến thiên của mẫu số liệu ghép nhóm bằng $20$.",
        ],
        answerTex: "Đ,Đ,Đ,S",
        explanationTex: "Khoảng biến thiên $R = 30 - 0 = 30 \\neq 20$; $\\overline{x} = \\frac{4\\cdot 5 + 8\\cdot 15 + 4\\cdot 25}{16} = 15$.",
        hintTex: "Khoảng biến thiên bằng đầu mút phải nhóm cuối trừ đầu mút trái nhóm đầu.",
        formulaTopicCode,
      },
      {
        code: `${pfx}_Q3_SA`,
        questionType: "short_answer",
        level: 2,
        dangLabel: `Dạng 2: Tính nhanh thông số ${cleanTitle}`,
        promptTex: `[${cleanTitle}] Với mẫu số liệu ghép nhóm $[0; 10),\\ [10; 20),\\ [20; 30)$ có tần số $4;\\ 8;\\ 4$ ($n = 16$), tính khoảng tứ phân vị $\\Delta_Q = Q_3 - Q_1$.`,
        options: [],
        answerTex: "10",
        explanationTex: "Ta có $\\frac{n}{4} = 4 \\Rightarrow Q_1 = 10$; $\\frac{3n}{4} = 12 = 4 + 8 \\Rightarrow Q_3 = 20 \\Rightarrow \\Delta_Q = 20 - 10 = 10$.",
        hintTex: "Xác định vị trí $n/4$ và $3n/4$ trực tiếp từ dòng tần số.",
        formulaTopicCode,
      },
      {
        code: `${pfx}_Q4_ESSAY`,
        questionType: "essay",
        level: 3,
        dangLabel: `Dạng 3: Vận dụng thực tiễn ${cleanTitle}`,
        promptTex: `[${cleanTitle}] Một hộp có $6$ thẻ đánh số từ $1$ đến $6$. Lấy ngẫu nhiên đồng thời $2$ thẻ, tính số phần tử của không gian mẫu $n(\\Omega)$.`,
        options: [],
        answerTex: "15",
        explanationTex: "Số cách chọn đồng thời $2$ thẻ từ $6$ thẻ là $C_6^2 = \\frac{6 \\cdot 5}{2} = 15$.",
        hintTex: "Dùng tổ hợp chập $2$ của $6$ phần tử.",
        formulaTopicCode,
        essayTemplateCode,
      },
    ];
  }

  if (g === 10) {
    return [
      {
        code: `${pfx}_Q1_MC`,
        questionType: "multiple_choice",
        level: 1,
        dangLabel: `Dạng 1: Nhận diện cốt lõi ${cleanTitle}`,
        promptTex: `[${cleanTitle}] Tập nghiệm của bất phương trình $2x - 6 \\le 0$ là:`,
        options: ["$(-\\infty; 3]$", "$[3; +\\infty)$", "$(-\\infty; 3)$", "$(3; +\\infty)$"],
        answerTex: "A",
        explanationTex: "$2x - 6 \\le 0 \\Leftrightarrow x \\le 3 \\Rightarrow S = (-\\infty; 3]$.",
        hintTex: "Chuyển vế $-6$ sang phải rồi chia hai vế cho $2 > 0$.",
        formulaTopicCode,
      },
      {
        code: `${pfx}_Q2_TF`,
        questionType: "true_false",
        level: 2,
        dangLabel: `Dạng 2: Phân tích mệnh đề ${cleanTitle}`,
        promptTex: `[${cleanTitle}] Trong mặt phẳng tọa độ $Oxy$, cho hai điểm $A(1; 2)$ và $B(5; 4)$.`,
        options: [
          "Tọa độ vectơ $\\overrightarrow{AB}$ là $(4; 2)$.",
          "Trung điểm $I$ của đoạn thẳng $AB$ có tọa độ $(3; 3)$.",
          "Độ dài đoạn thẳng $AB$ bằng $2\\sqrt{5}$.",
          "Vectơ $\\vec{n} = (1; 2)$ vuông góc với vectơ $\\overrightarrow{AB}$.",
        ],
        answerTex: "Đ,Đ,Đ,S",
        explanationTex: "$\\overrightarrow{AB} = (4; 2)$, tích vô hướng $\\vec{n} \\cdot \\overrightarrow{AB} = 1\\cdot 4 + 2\\cdot 2 = 8 \\neq 0$ nên không vuông góc.",
        hintTex: "Hai vectơ vuông góc khi và chỉ khi tích vô hướng bằng $0$.",
        formulaTopicCode,
      },
      {
        code: `${pfx}_Q3_SA`,
        questionType: "short_answer",
        level: 2,
        dangLabel: `Dạng 2: Tính toán chuẩn & Casio`,
        promptTex: `[${cleanTitle}] Hàm số bậc hai $y = x^2 - 6x + 13$ đạt giá trị nhỏ nhất trên $\\mathbb{R}$ bằng bao nhiêu?`,
        options: [],
        answerTex: "4",
        explanationTex: "$y = (x - 3)^2 + 4 \\ge 4, \\forall x \\in \\mathbb{R} \\Rightarrow y_{\\min} = 4$ tại $x = 3$.",
        hintTex: "Đưa về bình phương đúng $(x - 3)^2 + 4$ hoặc tính tung độ đỉnh $-\\Delta / (4a)$.",
        formulaTopicCode,
      },
      {
        code: `${pfx}_Q4_ESSAY`,
        questionType: "essay",
        level: 3,
        dangLabel: `Dạng 3: Vận dụng thực tiễn ${cleanTitle}`,
        promptTex: `[${cleanTitle}] Tìm giá trị lớn nhất của biểu thức $F(x; y) = 4x + 3y$ với $x \\ge 0,\\ y \\ge 0,\\ x + y \\le 6$ và $2x + y \\le 10$.`,
        options: [],
        answerTex: "22",
        explanationTex: "Các đỉnh miền nghiệm là $(0;0), (5;0), (4;2), (0;6)$. Thế vào $F$ được $F(4; 2) = 16 + 6 = 22$ lớn nhất.",
        hintTex: "Tìm giao điểm hai đường biên $x + y = 6$ và $2x + y = 10$.",
        formulaTopicCode,
        essayTemplateCode,
      },
    ];
  }

  if (g === 11) {
    return [
      {
        code: `${pfx}_Q1_MC`,
        questionType: "multiple_choice",
        level: 1,
        dangLabel: `Dạng 1: Nhận diện cốt lõi ${cleanTitle}`,
        promptTex: `[${cleanTitle}] Tập xác định của hàm số $y = \\log_3 (x - 2)$ là:`,
        options: ["$(2; +\\infty)$", "$[2; +\\infty)$", "$\\mathbb{R} \\setminus \\{2\\}$", "$(0; +\\infty)$"],
        answerTex: "A",
        explanationTex: "Biểu thức trong lôgarit dương khi $x - 2 > 0 \\Leftrightarrow x > 2$.",
        hintTex: "Điều kiện xác định của $\\log_a u(x)$ là $u(x) > 0$.",
        formulaTopicCode,
      },
      {
        code: `${pfx}_Q2_TF`,
        questionType: "true_false",
        level: 2,
        dangLabel: `Dạng 2: Phân tích tính chất ${cleanTitle}`,
        promptTex: `[${cleanTitle}] Cho cấp số cộng $(u_n)$ có số hạng đầu $u_1 = 4$ và công sai $d = 3$.`,
        options: [
          "Số hạng thứ hai của cấp số cộng là $u_2 = 7$.",
          "Công thức số hạng tổng quát là $u_n = 3n + 1$ với mọi $n \\ge 1$.",
          "Số $34$ là số hạng thứ $11$ của cấp số cộng.",
          "Tổng $10$ số hạng đầu tiên của cấp số cộng bằng $185$.",
        ],
        answerTex: "Đ,Đ,Đ,S",
        explanationTex: "$u_{10} = 4 + 9\\cdot 3 = 31 \\Rightarrow S_{10} = \\frac{10(4 + 31)}{2} = 175 \\neq 185$.",
        hintTex: "Dùng $S_n = \\frac{n(u_1 + u_n)}{2}$.",
        formulaTopicCode,
      },
      {
        code: `${pfx}_Q3_SA`,
        questionType: "short_answer",
        level: 2,
        dangLabel: `Dạng 2: Tính toán & Bấm máy kiểm chứng`,
        promptTex: `[${cleanTitle}] Tính hệ số góc của tiếp tuyến đồ thị hàm số $y = x^3 - 2x + 1$ tại điểm có hoành độ $x_0 = 2$.`,
        options: [],
        answerTex: "10",
        explanationTex: "$y' = 3x^2 - 2 \\Rightarrow y'(2) = 3\\cdot 4 - 2 = 10$.",
        hintTex: "Hệ số góc tiếp tuyến tại $x_0$ là $k = f'(x_0)$.",
        formulaTopicCode,
      },
      {
        code: `${pfx}_Q4_ESSAY`,
        questionType: "essay",
        level: 3,
        dangLabel: `Dạng 3: Vận dụng thực chiến ${cleanTitle}`,
        promptTex: `[${cleanTitle}] Cho hình chóp $S.ABC$ có $SA \\perp (ABC)$, $SA = 6$ và diện tích đáy $S_{\\triangle ABC} = 10$. Tính thể tích khối chóp $S.ABC$.`,
        options: [],
        answerTex: "20",
        explanationTex: "$V = \\frac{1}{3} \\cdot SA \\cdot S_{\\triangle ABC} = \\frac{1}{3} \\cdot 6 \\cdot 10 = 20$.",
        hintTex: "Áp dụng $V = \\frac{1}{3} h \\cdot S_{\\text{đáy}}$.",
        formulaTopicCode,
        essayTemplateCode,
      },
    ];
  }

  return [
    {
      code: `${pfx}_Q1_MC`,
      questionType: "multiple_choice",
      level: 1,
      dangLabel: `Dạng 1: Nhận diện cốt lõi ${cleanTitle}`,
      promptTex: `[${cleanTitle}] Trong không gian $Oxyz$, cho hai vectơ $\\vec{a} = (1; 2; -1)$ và $\\vec{b} = (3; -1; 2)$. Tích vô hướng $\\vec{a} \\cdot \\vec{b}$ bằng:`,
      options: ["$-1$", "$1$", "$3$", "$-3$"],
      answerTex: "A",
      explanationTex: "$\\vec{a} \\cdot \\vec{b} = 1\\cdot 3 + 2\\cdot(-1) + (-1)\\cdot 2 = 3 - 2 - 2 = -1$.",
      hintTex: "Nhân tương ứng hoành – tung – cao rồi cộng lại.",
      formulaTopicCode,
    },
    {
      code: `${pfx}_Q2_TF`,
      questionType: "true_false",
      level: 2,
      dangLabel: `Dạng 2: Phân tích mệnh đề ${cleanTitle}`,
      promptTex: `[${cleanTitle}] Cho hàm số $f(x) = x^3 - 3x^2 + 4$ xác định trên $\\mathbb{R}$.`,
      options: [
        "Đạo hàm của hàm số là $f'(x) = 3x^2 - 6x$.",
        "Hàm số đạt cực đại tại $x = 0$ và $y_{\\text{CĐ}} = 4$.",
        "Hàm số đạt cực tiểu tại $x = 2$ và $y_{\\text{CT}} = 0$.",
        "Hàm số đồng biến trên khoảng $(0; 2)$.",
      ],
      answerTex: "Đ,Đ,Đ,S",
      explanationTex: "Trên khoảng $(0; 2)$ ta có $f'(x) = 3x(x - 2) < 0$ nên hàm số nghịch biến trên $(0; 2)$.",
      hintTex: "Xét dấu tam thức bậc hai $f'(x) = 3x^2 - 6x$.",
      formulaTopicCode,
    },
    {
      code: `${pfx}_Q3_SA`,
      questionType: "short_answer",
      level: 2,
      dangLabel: `Dạng 2: Giải nhanh & Kiểm chứng Casio`,
      promptTex: `[${cleanTitle}] Tính tích phân $I = \\int_0^2 (3x^2 + 2x)\\,\\mathrm{d}x$.`,
      options: [],
      answerTex: "12",
      explanationTex: "$I = \\left[x^3 + x^2\\right]_0^2 = (8 + 4) - 0 = 12$.",
      hintTex: "Nguyên hàm của $3x^2 + 2x$ là $x^3 + x^2$.",
      formulaTopicCode,
    },
    {
      code: `${pfx}_Q4_ESSAY`,
      questionType: "essay",
      level: 3,
      dangLabel: `Dạng 3: Vận dụng thực tiễn ${cleanTitle}`,
      promptTex: `[${cleanTitle}] Trong không gian $Oxyz$, tính khoảng cách từ điểm $I(1; -2; 2)$ đến mặt phẳng $(P): 2x - 2y + z + 1 = 0$.`,
      options: [],
      answerTex: "3",
      explanationTex: "$d(I,(P)) = \\frac{|2(1) - 2(-2) + 2 + 1|}{\\sqrt{2^2 + (-2)^2 + 1^2}} = \\frac{9}{3} = 3$.",
      hintTex: "Chia trị tuyệt đối thế tọa độ $I$ cho độ dài vectơ pháp tuyến $|\\vec{n}| = 3$.",
      formulaTopicCode,
      essayTemplateCode,
    },
  ];
}

export function buildKnttChaptersFrom130Manifest(
  gradeNumber: 10 | 11 | 12,
  staticSeedChapters: ChapterSeedV4[],
): ChapterSeedV4[] {
  const all = loadKntt130ManifestLessons().filter((it) => Number(it.gradeNumber) === gradeNumber);
  if (all.length === 0) return staticSeedChapters;

  // Lưu các bài đã soạn tay trong staticSeedChapters theo từ khóa để tận dụng dangList/mandatoryPack đặc sắc
  const handLessons: LessonSeedV4[] = [];
  for (const ch of staticSeedChapters) {
    for (const ls of ch.lessons) handLessons.push(ls);
  }

  const chapterBuckets = new Map<string, { meta: ManifestLessonItem; items: ManifestLessonItem[] }>();
  for (const it of all) {
    const isCd = it.category === "cdht" || Boolean(it.isElectiveChuyenDe);
    const key = isCd ? `G${gradeNumber}_CDHT_${it.chapterNumber}` : `G${gradeNumber}_CH_${String(it.chapterNumber).padStart(2, "0")}`;
    const existing = chapterBuckets.get(key);
    if (existing) {
      existing.items.push(it);
    } else {
      chapterBuckets.set(key, { meta: it, items: [it] });
    }
  }

  const sortedEntries = Array.from(chapterBuckets.entries()).sort((a, b) => {
    const aCd = a[1].meta.category === "cdht" ? 1 : 0;
    const bCd = b[1].meta.category === "cdht" ? 1 : 0;
    if (aCd !== bCd) return aCd - bCd;
    return Number(a[1].meta.chapterNumber) - Number(b[1].meta.chapterNumber);
  });

  let lessonPos = 1;
  const chapters: ChapterSeedV4[] = [];

  sortedEntries.forEach(([chapterCode, bucket], chIdx) => {
    const first = bucket.meta;
    const isCd = first.category === "cdht" || Boolean(first.isElectiveChuyenDe);
    const inferred = inferFormulaAndTemplateForLesson(first);
    const cleanChTitle = scrubLegacyCf(first.chapterTitle);

    const lessons: LessonSeedV4[] = bucket.items.map((item) => {
      const pos = lessonPos++;
      const fMeta = inferFormulaAndTemplateForLesson(item);
      const cleanBankTitle = scrubLegacyCf(item.bankLessonTitle || item.displayTitle);
      const cleanDisplayTitle = scrubLegacyCf(item.displayTitle || item.bankLessonTitle);

      const matchedHand = handLessons.find((hl) => {
        const ht = hl.title.toLowerCase();
        const bt = cleanBankTitle.toLowerCase().replace(/^bài\s*\d+\s*[:.]\s*/i, "").trim();
        return bt.length >= 6 && ht.includes(bt.slice(0, Math.min(18, bt.length)));
      });

      const dangList =
        matchedHand && matchedHand.dangList.length >= 2
          ? matchedHand.dangList
          : [
              {
                code: `${item.lessonCode}_D1`,
                title: `Dạng 1: Khái niệm cốt lõi & Nhận diện công thức (${cleanBankTitle})`,
                focusNote: item.sgkPages
                  ? `Bám sát SGK Toán ${gradeNumber} KNTT (tr. ${item.sgkPages}), nắm chắc định nghĩa và điều kiện áp dụng.`
                  : `Nắm chắc định nghĩa và điều kiện áp dụng chuẩn SGK Toán ${gradeNumber} KNTT.`,
              },
              {
                code: `${item.lessonCode}_D2`,
                title: `Dạng 2: Phương pháp giải nhanh, Biến đổi chuẩn & Bấm máy Casio 580/880`,
                focusNote: "Kết hợp biến đổi tự luận gọn trên nháp với kiểm chứng nghiệm/đáp số bằng Casio.",
              },
              {
                code: `${item.lessonCode}_D3`,
                title: `Dạng 3: Bài toán vận dụng thực tiễn & Khóa bẫy sai dấu thường gặp`,
                focusNote: "Chú ý đơn vị thực tế, điều kiện biên và làm tròn đúng hàng chữ số đề yêu cầu.",
              },
            ];

      const fallbackPack =
        matchedHand && matchedHand.mandatoryPack.length >= 4
          ? matchedHand.mandatoryPack
          : buildFallbackFourFormatPackForLesson(
              item,
              fMeta.formulaCodes[0] ?? "CD0_NEN_TANG",
              fMeta.template.templateCode,
            );

      return {
        lessonCode: item.lessonCode,
        position: pos,
        title: cleanDisplayTitle,
        isElectiveChuyenDe: isCd,
        isFreePreview: pos === 1,
        tier1SgkSummary: scrubLegacyCf(item.summary || cleanDisplayTitle),
        dangList,
        formulaCardCodes: fMeta.formulaCodes,
        casioSkillCodes: item.relatedCasioSkillCodes ?? [],
        videoUrl: item.videoUrl || item.videoDriveViewUrl || "",
        pdfOnePageUrl: item.pdfLocalUrl || item.pdfDriveUrl || "",
        sceneTimeline: (item.sceneTimeline ?? []).map((sc, sIdx) => ({
          scene: Number(sc.scene ?? sIdx + 1),
          label: scrubLegacyCf(sc.label ?? `Phân cảnh ${sIdx + 1}`),
          startSec: Number(sc.startSec ?? 0),
          endSec: Number(sc.endSec ?? 0),
          durationSec: Number(sc.durationSec ?? 0),
        })),
        keyFormulasTex: (item.keyFormulasTex ?? []).map((f) => scrubLegacyCf(f)),
        essayTemplates: matchedHand?.essayTemplates?.length ? matchedHand.essayTemplates : [fMeta.template],
        mandatoryPack: fallbackPack,
      };
    });

    chapters.push({
      chapterCode,
      position: chIdx + 1,
      stageLabel: isCd
        ? `Chuyên đề học tập ${first.chapterNumber} · Có công tắc bật/tắt %`
        : `Chương ${first.chapterNumber} · SGK Toán ${gradeNumber} KNTT`,
      title: isCd ? cleanChTitle : `Chương ${first.chapterNumber}. ${cleanChTitle.replace(/^chương\s*[ivxlcdm0-9]+[.:]\s*/i, "")}`,
      summary: isCd
        ? `Cụm Chuyên đề học tập Toán ${gradeNumber} KNTT (${lessons.length} bài) — học sinh không học chuyên đề này ở trường có thể tắt khỏi mẫu số % tiến độ.`
        : `Trọn bộ ${lessons.length} bài giảng, phiếu tóm tắt A4, các dạng toán thực chiến và bài tập 4 định dạng chuẩn SGK Toán ${gradeNumber} KNTT.`,
      isElectiveChuyenDe: isCd,
      alwaysEnabledForGraduation: false,
      formulaTopicCodes: inferred.formulaCodes,
      weeklyDayPattern: "Thứ 2 · Thứ 4 · Thứ 6 (3 buổi/tuần)",
      lessons,
    });
  });

  return chapters;
}

/**
 * Rút tự động tối đa 8–12 câu hỏi thật đã kiểm định KT2·PASS từ bảng `bank_questions`
 * cho đúng bài học (phủ đủ 4 định dạng Trắc nghiệm, Đúng/Sai, Trả lời ngắn, Tự luận nếu kho có sẵn),
 * giữ lại các câu fallback chuẩn KNTT cho những định dạng chưa có trong kho để luôn đủ >= 4 câu 4 định dạng.
 */
export function enrichMandatoryPackFromVerifiedBank(
  db: SqliteDbLike,
  opts: {
    gradeLabel: string;
    lessonCode: string;
    lessonTitle: string;
    formulaTopicCode: string;
    essayTemplateCode?: string;
    fallbackPack: MandatoryQuestionSeedV4[];
    validateFn: (q: any) => { ok: boolean };
  },
): MandatoryQuestionSeedV4[] {
  const hasBank = Boolean(
    db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='bank_questions' LIMIT 1").get(),
  );
  if (!hasBank) return opts.fallbackPack;

  const bqColsRows = db.prepare('PRAGMA table_info("bank_questions")').all() as Array<{ name: string }>;
  const bqCols = new Set(bqColsRows.map((c) => String(c.name)));
  const hasVideos = Boolean(
    db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='solution_videos' LIMIT 1").get(),
  );

  // Tìm tên bài trong bank_lessons từ manifest (ví dụ "Bài 1: Mệnh đề")
  const manifestHit = loadKntt130ManifestLessons().find((m) => m.lessonCode === opts.lessonCode);
  const candidateLessonNames = Array.from(
    new Set(
      [
        manifestHit?.bankLessonTitle,
        opts.lessonTitle,
        opts.lessonTitle.split("—")[0]?.trim(),
      ].filter((s): s is string => Boolean(s && s.trim())),
    ),
  );

  if (candidateLessonNames.length === 0) return opts.fallbackPack;

  const auditFilter = bqCols.has("audit_count") ? "AND COALESCE(audit_count, 2) >= 2" : "";
  const statusFilter = bqCols.has("status") ? "AND COALESCE(status, 'approved') = 'approved'" : "";
  const placeholders = candidateLessonNames.map(() => "?").join(", ");

  let rows: any[] = [];
  try {
    rows = db
      .prepare(
        `SELECT id, question_type, level, prompt_tex, options_json, answer_tex, explanation_tex
         FROM bank_questions
         WHERE grade = ? AND lesson IN (${placeholders}) ${statusFilter} ${auditFilter}
         ORDER BY level ASC, id ASC
         LIMIT 48`,
      )
      .all(opts.gradeLabel, ...candidateLessonNames);
  } catch {
    return opts.fallbackPack;
  }

  if (rows.length === 0) return opts.fallbackPack;

  const pickedByType = new Map<string, MandatoryQuestionSeedV4[]>();
  const quotas: Record<string, number> = {
    multiple_choice: 4,
    true_false: 2,
    short_answer: 2,
    essay: 2,
  };

  for (const r of rows) {
    const qt = String(r.question_type ?? "multiple_choice") as MandatoryQuestionSeedV4["questionType"];
    if (!quotas[qt]) continue;
    const bucket = pickedByType.get(qt) ?? [];
    if (bucket.length >= quotas[qt]) continue;

    let parsedOpts: string[] = [];
    try {
      const raw = JSON.parse(String(r.options_json || "[]"));
      if (Array.isArray(raw)) parsedOpts = raw.map((x) => String(x ?? ""));
    } catch {
      parsedOpts = [];
    }

    let rawAns = String(r.answer_tex ?? "").trim();
    if (qt === "true_false" && /^[ĐS]{4}$/i.test(rawAns)) {
      rawAns = rawAns.toUpperCase().split("").join(",");
    }

    const candidate: MandatoryQuestionSeedV4 = {
      code: `${opts.lessonCode}_BQ_${r.id}`,
      bankQuestionId: Number(r.id),
      questionType: qt,
      level: (Math.min(4, Math.max(1, Number(r.level) || 2)) as 1 | 2 | 3 | 4),
      dangLabel:
        Number(r.level) >= 3
          ? "Dạng 3: Vận dụng thực chiến"
          : Number(r.level) === 2
            ? "Dạng 2: Thông hiểu & Giải nhanh"
            : "Dạng 1: Nhận diện cốt lõi SGK",
      promptTex: String(r.prompt_tex ?? "").trim(),
      options: parsedOpts,
      answerTex: qt === "essay" && !rawAns ? "Đối chiếu 3 bước chuẩn" : rawAns,
      explanationTex: String(r.explanation_tex ?? "").trim() || "Xem lời giải chi tiết & đối chiếu từng bước.",
      hintTex: "Áp dụng đúng công thức trọng tâm Ngăn 1 và kiểm tra điều kiện xác định.",
      formulaTopicCode: opts.formulaTopicCode,
      essayTemplateCode: qt === "essay" ? opts.essayTemplateCode : undefined,
    };

    if (hasVideos) {
      try {
        const vRow: any = db
          .prepare("SELECT video_url FROM solution_videos WHERE bank_question_id = ? LIMIT 1")
          .get(Number(r.id));
        if (vRow?.video_url) candidate.videoUrl = String(vRow.video_url);
      } catch {
        // ignore
      }
    }

    const check = opts.validateFn({
      questionType: candidate.questionType,
      promptTex: candidate.promptTex,
      options: candidate.options,
      answerTex: candidate.answerTex,
      explanationTex: candidate.explanationTex,
      hasEssayScaffold: Boolean(candidate.essayTemplateCode),
    });
    if (!check.ok) continue;

    bucket.push(candidate);
    pickedByType.set(qt, bucket);
  }

  const finalPack: MandatoryQuestionSeedV4[] = [];
  for (const qt of ["multiple_choice", "true_false", "short_answer", "essay"] as const) {
    const fromBank = pickedByType.get(qt) ?? [];
    if (fromBank.length > 0) {
      finalPack.push(...fromBank);
    } else {
      const fb = opts.fallbackPack.find((q) => q.questionType === qt);
      if (fb) finalPack.push(fb);
    }
  }

  return finalPack.length >= 4 ? finalPack : opts.fallbackPack;
}

/**
 * Chuẩn hóa tự động dữ liệu DB để toàn bộ đề, slot gói đề và video H-SCA tách bạch 100% khỏi Tốt nghiệp THPT.
 */
export function remediateHscaExamTaxonomyV41(db: SqliteDbLike): void {
  const hasTable = (name: string) =>
    Boolean(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=? LIMIT 1").get(name));

  // 1. Bảng library_exams: đề có tiêu đề H-SCA / HSCA / ĐHSP / ĐGNL chuyên biệt đang bị gắn nhầm 'Thi thử tốt nghiệp THPT'
  if (hasTable("library_exams")) {
    try {
      const cols = new Set(
        (db.prepare('PRAGMA table_info("library_exams")').all() as Array<{ name: string }>).map((c) => c.name),
      );
      const rows = db.prepare("SELECT id, title, exam_type FROM library_exams").all() as Array<{
        id: number;
        title: string;
        exam_type: string;
      }>;
      for (const r of rows) {
        const title = String(r.title ?? "");
        const et = String(r.exam_type ?? "").trim();
        const isHscaTitle = /\bh[\s\-_]*sca\b|đhsp|dhsp|chuyên\s*biệt\s*đhsp|dgnl\s*chuyen\s*biet/i.test(title);
        if (isHscaTitle && (!et || /tốt\s*nghiệp|thpt/i.test(et)) && !/h[\s\-_]*sca|chuyên\s*biệt/i.test(et)) {
          if (cols.has("inferred_term")) {
            db.prepare(
              "UPDATE library_exams SET exam_type = 'ĐGNL chuyên biệt (H-SCA)', inferred_term = 'HSCA' WHERE id = ?",
            ).run(Number(r.id));
          } else {
            db.prepare("UPDATE library_exams SET exam_type = 'ĐGNL chuyên biệt (H-SCA)' WHERE id = ?").run(
              Number(r.id),
            );
          }
        }
      }
    } catch {
      // ignore on minimal test schema
    }
  }

  // 2. Bảng course_exam_pack_slots: gói H-SCA (#30 / target_segment = 'hsca_10_10' / 'dgnl_hsca') bị lưu nhầm exam_flavor = 'tn_thpt'
  if (hasTable("course_exam_pack_slots") && hasTable("courses")) {
    try {
      const slotCols = new Set(
        (db.prepare('PRAGMA table_info("course_exam_pack_slots")').all() as Array<{ name: string }>).map((c) => c.name),
      );
      if (slotCols.has("exam_flavor")) {
        db.prepare(`
          UPDATE course_exam_pack_slots
          SET exam_flavor = 'hsca'
          WHERE exam_flavor = 'tn_thpt'
            AND course_id IN (
              SELECT id FROM courses
              WHERE COALESCE(target_segment, '') IN ('hsca_10_10', 'dgnl_hsca')
                 OR title LIKE '%H-SCA%' OR title LIKE '%HSCA%' OR title LIKE '%ĐHSP%'
            )
        `).run();
      }
    } catch {
      // ignore
    }
  }

  // 3. Bảng solution_videos: video có track/title thuộc H-SCA đang bị gán kind = 'exam_prep' -> cập nhật sang kind = 'hsca'
  if (hasTable("solution_videos")) {
    try {
      const vCols = new Set(
        (db.prepare('PRAGMA table_info("solution_videos")').all() as Array<{ name: string }>).map((c) => c.name),
      );
      if (vCols.has("kind")) {
        const trackExpr = vCols.has("track") ? "LOWER(COALESCE(track, ''))" : "''";
        const topicExpr = vCols.has("topic") ? "LOWER(COALESCE(topic, ''))" : "''";
        db.prepare(`
          UPDATE solution_videos
          SET kind = 'hsca'
          WHERE (${trackExpr} LIKE 'hsca%' OR ${trackExpr} LIKE '%h-sca%' OR ${topicExpr} LIKE '%h-sca%' OR ${topicExpr} LIKE '%hsca%' OR title LIKE '%H-SCA%' OR title LIKE '%[HSCA%' OR title LIKE '%HSCA%')
            AND COALESCE(kind, '') IN ('exam_prep', 'luyen_de', 'thpt', '')
        `).run();
        db.prepare(`
          UPDATE solution_videos
          SET kind = 'sat'
          WHERE (${trackExpr} LIKE 'sat%' OR ${trackExpr} LIKE '%digital sat%' OR ${topicExpr} LIKE '%digital sat%' OR title LIKE '%Digital SAT%' OR title LIKE '%[SAT%')
            AND COALESCE(kind, '') IN ('exam_prep', 'luyen_de', 'thpt', '')
        `).run();
      }
    } catch {
      // ignore
    }
  }
}
