// Khởi tạo trọn bộ nội dung sư phạm V4.0 cho 8 khóa học chuẩn Học Gì Học Đi
// & 12 Chủ đề Sổ tay Công thức THPT 2027 (48 trang), chuẩn hóa 100% SGK Kết nối tri thức
// (Thống kê ghép nhóm bảng 2 dòng Nhóm + Tần số, tuyệt đối 0 dùng tần số tích lũy cf;
// vá chuẩn Câu 194 Xác suất có điều kiện = 41/100; Chủ đề 9 Tối ưu & Đồ thị Dijkstra luôn bật cho TN THPT).

export interface FormulaCardSeedV4 {
  topicCode: string;
  topicNumber: number;
  title: string;
  subtitle: string;
  gradeScope: string;
  chapterTags: string[];
  formulasTex: Array<{ label: string; tex: string; note?: string }>;
  casioTipTex: string;
  fastTrickNote: string;
}

export interface ScaffoldStepDefV4 {
  stepIndex: 1 | 2 | 3;
  promptLabel: string;
  placeholder: string;
  expectedAnswer: string;
  acceptedAliases?: string[];
  hintTex: string;
}

export interface DynamicEssayTemplateSeedV4 {
  templateCode: string;
  title: string;
  dangLabel: string;
  generatorKind:
    | "cubic_extrema"
    | "kntt_grouped_iqr"
    | "bayes_conditional"
    | "dijkstra_shortest_path"
    | "oxyz_plane_dist"
    | "trig_root_count"
    | "geometry_dihedral"
    | "linear_opt_profit"
    | "sat_desmos_vertex"
    | "custom_static";
  deductionWarnings: string[];
  enableNumberSwap?: boolean;
  customPromptTex?: string;
  customSteps?: ScaffoldStepDefV4[];
  customSolutionTex?: string;
}

export interface MandatoryQuestionSeedV4 {
  code: string;
  questionType: "multiple_choice" | "true_false" | "short_answer" | "essay";
  level: 1 | 2 | 3 | 4;
  videoUrl?: string;
  bankQuestionId?: number | null;
  dangLabel: string;
  promptTex: string;
  options: string[];
  answerTex: string;
  explanationTex: string;
  hintTex: string;
  formulaTopicCode: string;
  essayTemplateCode?: string;
}

export interface LessonSeedV4 {
  lessonCode: string;
  position: number;
  title: string;
  isElectiveChuyenDe: boolean;
  tier1SgkSummary: string;
  dangList: Array<{ code: string; title: string; focusNote: string }>;
  formulaCardCodes: string[];
  casioSkillCodes: string[];
  videoUrl?: string;
  partVideos?: Array<{
    partNo: number;
    totalParts?: number;
    videoCode?: string;
    title: string;
    videoUrl: string;
    durationSec?: number;
    sceneTimeline?: Array<{ scene: number; label: string; startSec: number; endSec: number; durationSec: number }>;
  }>;
  pdfOnePageUrl?: string;
  sceneTimeline?: Array<{ scene: number; label: string; startSec: number; endSec: number; durationSec: number }>;
  keyFormulasTex?: string[];
  isFreePreview?: boolean;
  essayTemplates: DynamicEssayTemplateSeedV4[];
  mandatoryPack: MandatoryQuestionSeedV4[];
}

export interface ChapterSeedV4 {
  chapterCode: string;
  position: number;
  stageLabel: string;
  title: string;
  summary: string;
  isElectiveChuyenDe: boolean;
  alwaysEnabledForGraduation: boolean;
  formulaTopicCodes: string[];
  weeklyDayPattern: string;
  lessons: LessonSeedV4[];
}

export interface PacingStationSeedV4 {
  stationCode: string;
  weekNumber: number;
  sessionIndex: number;
  stationKind:
    | "lesson"
    | "kttx"
    | "midterm"
    | "final"
    | "topic_review"
    | "school_mock_90m"
    | "twin_revenge_90m";
  domainTag: "algebra" | "geometry" | "stats_prob" | "mock_exam";
  title: string;
  durationMinutes: number;
  targetLessonCode: string;
  mandatory: boolean;
}

export interface CanonicalCourseSeedV4 {
  canonicalKey:
    | "tripwire_39k"
    | "toan_10_kntt"
    | "toan_11_kntt"
    | "toan_12_kntt"
    | "tn_thpt_2027"
    | "tn_85plus_2027"
    | "vact_2027"
    | "hsca_2027"
    | "digital_sat_800";
  preferredId?: number;
  title: string;
  grade: string;
  productKind: "tripwire_pack" | "course_2tier" | "exam_pack";
  targetSegment: string;
  storefrontShelf: string;
  storefrontOrder: number;
  badgeText: string;
  priceVnd: number;
  listPriceVnd: number;
  advancedPriceVnd: number;
  summaryFourLines: [string, string, string, string];
  aiScanMonthlyQuota: number;
  weeklyScheduleLabel: string;
  defaultEnableEssayMode?: boolean;
  chapters: ChapterSeedV4[];
  pacingStations: PacingStationSeedV4[];
}

// ============================================================================
// 1. TRỌN BỘ 12 CHỦ ĐỀ SỔ TAY CÔNG THỨC THPT MÔN TOÁN 2027 (48 TRANG, CHUẨN KNTT)
// ============================================================================
export const FORMULA_HANDBOOK_V4_SEEDS: FormulaCardSeedV4[] = [
  {
    topicCode: "CD0_NEN_TANG",
    topicNumber: 0,
    title: "Chủ đề 0: Công thức nền tảng Đại số – Lượng giác – Hệ thức lượng",
    subtitle: "Hằng đẳng thức, Tam thức bậc hai, Định lý Cosin & Sin trong tam giác",
    gradeScope: "Lớp 10 · Lớp 11 · Lớp 12",
    chapterTags: ["G10-C3", "G11-C1", "TN-CD2"],
    formulasTex: [
      {
        label: "Định lý Cosin & Diện tích Heron",
        tex: "a^2 = b^2 + c^2 - 2bc\\cos A; \\quad S = \\frac{1}{2}bc\\sin A = \\sqrt{p(p-a)(p-b)(p-c)}",
      },
      {
        label: "Định lý Sin & Bán kính ngoại tiếp",
        tex: "\\frac{a}{\\sin A} = \\frac{b}{\\sin B} = \\frac{c}{\\sin C} = 2R; \\quad S = pr = \\frac{abc}{4R}",
      },
      {
        label: "Công thức nhân đôi & hạ bậc",
        tex: "\\cos 2x = 2\\cos^2 x - 1 = 1 - 2\\sin^2 x; \\quad \\sin^2 x = \\frac{1 - \\cos 2x}{2}",
      },
    ],
    casioTipTex: "Đổi đơn vị độ/radian trên fx-580VN X: SHIFT -> MENU -> 2 (Đơn vị góc) trước khi bấm lượng giác.",
    fastTrickNote: "Luôn kiểm tra điều kiện tù/nhọn của góc qua dấu của cos A = (b^2 + c^2 - a^2)/(2bc).",
  },
  {
    topicCode: "CD1_MU_LOGA",
    topicNumber: 1,
    title: "Chủ đề 1: Hàm số Mũ & Hàm số Lôgarit – Nhận diện Đồ thị",
    subtitle: "Quy tắc biến đổi lũy thừa, lôgarit, lãi kép liên tục & chiều biến thiên theo cơ số",
    gradeScope: "Lớp 11 · Lớp 12",
    chapterTags: ["G11-C6", "G12-SCĐ3", "TN-CD2"],
    formulasTex: [
      {
        label: "Đổi cơ số & Đạo hàm Mũ – Lôgarit",
        tex: "\\log_a b = \\frac{\\ln b}{\\ln a}; \\quad (a^x)' = a^x \\ln a; \\quad (\\log_a u)' = \\frac{u'}{u \\ln a}",
      },
      {
        label: "Lãi kép định kỳ & Niên kim tài chính",
        tex: "A_n = P(1 + r)^n; \\quad A_{\\text{góp đều}} = \\frac{m}{r}(1+r)\\left[(1+r)^n - 1\\right]",
      },
    ],
    casioTipTex: "Thử nhanh đẳng thức chứa tham số a, b: gán A = 2,3; B = 3,7 (STO A, STO B) rồi bấm hiệu hai vế.",
    fastTrickNote: "Đồ thị y = a^x và y = log_a x đồng biến khi a > 1, nghịch biến khi 0 < a < 1.",
  },
  {
    topicCode: "CD2_PT_BPT",
    topicNumber: 2,
    title: "Chủ đề 2: Phương trình & Bất phương trình Lượng giác – Mũ – Lôgarit",
    subtitle: "Nghiệm họ phương trình lượng giác & quy tắc đảo chiều BPT khi 0 < a < 1",
    gradeScope: "Lớp 11 · Lớp 12",
    chapterTags: ["G11-C1", "G11-C6", "TN-CD2"],
    formulasTex: [
      {
        label: "Họ nghiệm lượng giác cơ bản",
        tex: "\\sin x = \\sin\\alpha \\Leftrightarrow x = \\alpha + k2\\pi \\text{ hoặc } x = \\pi - \\alpha + k2\\pi \\ (k \\in \\mathbb{Z})",
      },
      {
        label: "Bất phương trình Lôgarit (cẩn thận điều kiện xác định)",
        tex: "\\log_a f(x) > \\log_a g(x) \\Leftrightarrow \\begin{cases} f(x) > g(x) > 0 & (a > 1) \\\\ 0 < f(x) < g(x) & (0 < a < 1) \\end{cases}",
      },
    ],
    casioTipTex: "Đếm số nghiệm trên đoạn [a; b]: dùng MENU 8 (TABLE) với Step = (b - a)/29, đếm số lần f(x) đổi dấu.",
    fastTrickNote: "Sai lầm mất 0,25đ phổ biến nhất: quên đặt điều kiện đối số lôgarit u(x) > 0 trước khi bỏ log!",
  },
  {
    topicCode: "CD3_CSC_CSN",
    topicNumber: 3,
    title: "Chủ đề 3: Dãy số – Cấp số cộng (CSC) & Cấp số nhân (CSN)",
    subtitle: "Số hạng tổng quát, tổng n số hạng đầu & tổng CSN lùi vô hạn",
    gradeScope: "Lớp 11 · Lớp 12",
    chapterTags: ["G11-C2", "TN-CD3"],
    formulasTex: [
      {
        label: "Cấp số cộng (công sai d)",
        tex: "u_n = u_1 + (n-1)d; \\quad S_n = \\frac{n(u_1 + u_n)}{2} = \\frac{n\\left[2u_1 + (n-1)d\\right]}{2}",
      },
      {
        label: "Cấp số nhân (công bội q) & CSN lùi vô hạn (|q| < 1)",
        tex: "u_n = u_1 \\cdot q^{n-1}; \\quad S_n = u_1 \\frac{1 - q^n}{1 - q} \\ (q \\neq 1); \\quad S_{\\infty} = \\frac{u_1}{1 - q}",
      },
    ],
    casioTipTex: "Lập hệ tìm u_1 và d nhanh bằng MENU 9 -> 1 -> 2 (Giải hệ 2 ẩn).",
    fastTrickNote: "Bài toán xếp hàng/ghế rạp hát tăng đều là CSC; bài toán vi khuẩn/khấu hao % cố định là CSN.",
  },
  {
    topicCode: "CD4_KSHS",
    topicNumber: 4,
    title: "Chủ đề 4: Đạo hàm, Cực trị, Tiệm cận & Khảo sát Đồ thị Hàm số",
    subtitle: "Hàm bậc ba, hàm phân thức bậc 1/1 và bậc 2/1 chuẩn cấu trúc đề TN THPT 2027",
    gradeScope: "Lớp 12",
    chapterTags: ["G12-C1", "TN-CD1"],
    formulasTex: [
      {
        label: "Đạo hàm phân thức bậc 2/1 & Tiệm cận xiên",
        tex: "y = ax + b + \\frac{c}{mx+n} \\Rightarrow \\text{TCX: } y = ax + b, \\quad \\text{TCĐ: } x = -\\frac{n}{m}",
      },
      {
        label: "Đường thẳng qua 2 điểm cực trị hàm bậc ba",
        tex: "y = f(x) = g(x)\\cdot f'(x) + r(x) \\Rightarrow \\text{Đường qua 2 cực trị: } y = r(x)",
      },
    ],
    casioTipTex: "Tìm nhanh Tiệm cận xiên y = ax + b bằng Casio: CALC x = 10^6, lấy a ≈ f(10^6)/10^6 rồi b ≈ f(10^6) - a·10^6.",
    fastTrickNote: "Nhìn nhánh phải ngoài cùng đồ thị bậc ba: đi lên => a > 0; cắt trục tung trên O => d > 0.",
  },
  {
    topicCode: "CD5_TICH_PHAN",
    topicNumber: 5,
    title: "Chủ đề 5: Nguyên hàm – Tích phân & Bài toán Chuyển động Thực tế",
    subtitle: "Bảng nguyên hàm cơ bản, tích phân từng phần/đổi biến & quãng đường vận tốc v(t)",
    gradeScope: "Lớp 12",
    chapterTags: ["G12-C4", "TN-CD5", "TN-CD8"],
    formulasTex: [
      {
        label: "Quãng đường & Độ dịch chuyển từ vận tốc v(t)",
        tex: "\\Delta s = \\int_{t_1}^{t_2} v(t)\\,\\mathrm{d}t; \\quad S_{\\text{quãng đường}} = \\int_{t_1}^{t_2} |v(t)|\\,\\mathrm{d}t",
      },
      {
        label: "Diện tích hình phẳng & Thể tích khối tròn xoay quanh Ox",
        tex: "S = \\int_a^b |f(x) - g(x)|\\,\\mathrm{d}x; \\quad V_{Ox} = \\pi \\int_a^b \\left[f(x)\\right]^2\\,\\mathrm{d}x",
      },
    ],
    casioTipTex: "Bấm tích phân chứa trị tuyệt đối |f(x)| trên fx-580/880: dùng phím SHIFT -> ( (Abs) để không bị triệt tiêu diện tích âm.",
    fastTrickNote: "Phân biệt rõ: Thể tích mặt cắt S(x) KHÔNG nhân pi (V = ∫ S(x)dx), còn quay quanh Ox CÓ nhân pi!",
  },
  {
    topicCode: "CD6_OXY_CONIC",
    topicNumber: 6,
    title: "Chủ đề 6: Tọa độ phẳng Oxy & Ba đường Conic (Elip – Hypebol – Parabol)",
    subtitle: "Đường thẳng, đường tròn, tiêu điểm & tâm sai ba đường Conic",
    gradeScope: "Lớp 10 · ĐGNL · SAT",
    chapterTags: ["G10-C7", "G10-SCĐ3", "HSCA-GEO", "SAT-GEO"],
    formulasTex: [
      {
        label: "Phương trình chính tắc Elip (a > b > 0)",
        tex: "\\frac{x^2}{a^2} + \\frac{y^2}{b^2} = 1, \\quad c^2 = a^2 - b^2, \\quad F_1(-c;0),\\ F_2(c;0)",
      },
      {
        label: "Hypebol & Parabol chính tắc",
        tex: "(H): \\frac{x^2}{a^2} - \\frac{y^2}{b^2} = 1 \\ (c^2 = a^2 + b^2); \\quad (P): y^2 = 2px \\ \\left(F\\left(\\frac{p}{2}; 0\\right)\\right)",
      },
    ],
    casioTipTex: "Khoảng cách từ M(x_0; y_0) đến ax + by + c = 0: nhập |aX + bY + c|/√(a^2 + b^2) rồi CALC X = x_0, Y = y_0.",
    fastTrickNote: "Trong Elip a^2 = b^2 + c^2 (a lớn nhất); trong Hypebol c^2 = a^2 + b^2 (tiêu cự 2c lớn nhất).",
  },
  {
    topicCode: "CD7_HINH_KHONG_GIAN",
    topicNumber: 7,
    title: "Chủ đề 7: Hình học Không gian – Góc nhị diện, Khoảng cách & Thể tích",
    subtitle: "Góc nhị diện [P, d, Q] chuẩn KNTT, khoảng cách từ chân đường cao & 5 mô hình chóp/lăng trụ",
    gradeScope: "Lớp 11 · Lớp 12",
    chapterTags: ["G11-C4", "G11-C8", "TN-CD7"],
    formulasTex: [
      {
        label: "Thể tích khối chóp, lăng trụ & chóp cụt",
        tex: "V_{\\text{chóp}} = \\frac{1}{3}S_{\\text{đáy}}\\cdot h; \\quad V_{\\text{lăng trụ}} = S_{\\text{đáy}}\\cdot h; \\quad V_{\\text{cụt}} = \\frac{h}{3}\\left(S + S' + \\sqrt{SS'}\\right)",
      },
      {
        label: "Đổi khoảng cách về chân đường cao H",
        tex: "\\frac{d(M, (P))}{d(H, (P))} = \\frac{MI}{HI}; \\quad \\frac{1}{d^2(H, (SBC))} = \\frac{1}{SH^2} + \\frac{1}{HK^2}",
      },
    ],
    casioTipTex: "Góc phẳng nhị diện [P, d, Q] có số đo từ 0° đến 180° (khác góc giữa 2 mặt phẳng tối đa 90°!).",
    fastTrickNote: "Khi chóp có đôi một vuông góc tại O (OA, OB, OC): 1/h^2 = 1/OA^2 + 1/OB^2 + 1/OC^2.",
  },
  {
    topicCode: "CD8_OXYZ",
    topicNumber: 8,
    title: "Chủ đề 8: Vectơ không gian & Phương pháp Tọa độ Oxyz",
    subtitle: "Tích có hướng che cột, Mặt phẳng, Đường thẳng, Mặt cầu & Góc – Khoảng cách 3D",
    gradeScope: "Lớp 12",
    chapterTags: ["G12-C2", "G12-C5", "TN-CD6"],
    formulasTex: [
      {
        label: "Tích có hướng & Khoảng cách 2 đường chéo nhau",
        tex: "\\left[\\vec{u}, \\vec{v}\\right] = (u_2v_3 - u_3v_2;\\ u_3v_1 - u_1v_3;\\ u_1v_2 - u_2v_1); \\quad d(d_1, d_2) = \\frac{\\left|\\left[\\vec{u}_1, \\vec{u}_2\\right]\\cdot \\overrightarrow{M_1M_2}\\right|}{\\left|\\left[\\vec{u}_1, \\vec{u}_2\\right]\\right|}",
      },
      {
        label: "Công thức Cosin/Sin góc trong Oxyz",
        tex: "\\cos((P),(Q)) = \\frac{|\\vec{n}_P\\cdot\\vec{n}_Q|}{|\\vec{n}_P||\\vec{n}_Q|}; \\quad \\sin(d,(P)) = \\frac{|\\vec{u}_d\\cdot\\vec{n}_P|}{|\\vec{u}_d||\\vec{n}_P|}",
      },
    ],
    casioTipTex: "Bấm tích có hướng trên fx-580VN X: MENU 5 (Vector) -> Nhập VctA, VctB -> OPTN 3 × OPTN 4.",
    fastTrickNote: "Góc giữa Đường và Mặt dùng SIN của tích vô hướng |u·n|; hai Đường hoặc hai Mặt đều dùng COS.",
  },
  {
    topicCode: "CD9_THONG_KE_XAC_SUAT_KNTT",
    topicNumber: 9,
    title: "Chủ đề 9: Thống kê Ghép nhóm (Bảng 2 dòng KNTT) & Xác suất Có điều kiện – Bayes",
    subtitle: "Tứ phân vị, Phương sai, Độ lệch chuẩn chuẩn KNTT (0 dùng cột cf) & Sơ đồ cây Bayes",
    gradeScope: "Lớp 11 · Lớp 12",
    chapterTags: ["G11-C3", "G11-C9", "G12-C3", "G12-C6", "TN-CD4", "TN-CD9A"],
    formulasTex: [
      {
        label: "Tứ phân vị mẫu số liệu ghép nhóm chuẩn KNTT (Bảng 2 dòng Nhóm + Tần số m_i)",
        tex: "Q_k = u_m + \\frac{\\frac{kn}{4} - (m_1 + \\cdots + m_{m-1})}{m_m}\\cdot(u_{m+1} - u_m) \\quad (k \\in \\{1, 2, 3\\},\\ \\Delta_Q = Q_3 - Q_1)",
        note: "Tính tổng tần số các nhóm đứng trước trực tiếp từ dòng tần số m_i, tuyệt đối không kẻ cột tần số tích lũy cf.",
      },
      {
        label: "Phương sai & Độ lệch chuẩn mẫu ghép nhóm (giá trị đại diện c_i)",
        tex: "\\bar{x} = \\frac{1}{n}(m_1c_1 + \\cdots + m_kc_k); \\quad s^2 = \\frac{1}{n}\\left(m_1c_1^2 + \\cdots + m_kc_k^2\\right) - \\bar{x}^2; \\quad s = \\sqrt{s^2}",
      },
      {
        label: "Xác suất toàn phần & Công thức Bayes",
        tex: "P(B) = P(A)P(B|A) + P(\\bar{A})P(B|\\bar{A}); \\quad P(A|B) = \\frac{P(A)P(B|A)}{P(B)}",
      },
    ],
    casioTipTex: "Bấm nhanh x̄ và s trên fx-580: MENU 6 -> 1-Variable (bật Frequency ON trong SHIFT MENU -> xuống -> Statistics), nhập cột X là giá trị đại diện c_i và Freq là m_i.",
    fastTrickNote: "Trên máy Casio, độ lệch chuẩn mẫu ghép nhóm SGK KNTT tương ứng với ký hiệu σx (chia cho n), không phải sx (chia n-1)!",
  },
  {
    topicCode: "CD10_TOI_UU_DIJKSTRA",
    topicNumber: 10,
    title: "Chủ đề 10: Quy hoạch Tuyến tính & Đồ thị Euler – Hamilton – Thuật toán Dijkstra",
    subtitle: "Tối ưu lợi nhuận tại đỉnh miền đa giác & Bảng 4 bước tìm đường đi ngắn nhất Dijkstra",
    gradeScope: "Lớp 10 · Lớp 11 · Lớp 12 · TN THPT 2027",
    chapterTags: ["G10-C2", "G11-SCĐ2", "G12-SCĐ2", "TN-CD9B"],
    formulasTex: [
      {
        label: "Định lý cực trị Quy hoạch tuyến tính",
        tex: "F(x; y) = ax + by \\text{ đạt GTLN/GTNN trên miền đa giác lồi } \\Omega \\text{ tại ít nhất một đỉnh của } \\Omega.",
      },
      {
        label: "Điều kiện Đồ thị Euler & Thuật toán 4 bước Dijkstra",
        tex: "\\text{Chu trình Euler } \\Leftrightarrow G \\text{ liên thông, mọi đỉnh bậc chẵn}; \\quad d[v] \\leftarrow \\min\\big(d[v],\\ d[u] + w(u,v)\\big)",
      },
    ],
    casioTipTex: "Thử giá trị F(x; y) tại các đỉnh A, B, C, D: nhập aX + bY rồi bấm CALC lần lượt từng cặp tọa độ đỉnh.",
    fastTrickNote: "Khi lập bảng Dijkstra trên nháp: ở mỗi dòng khoanh tròn đỉnh nhãn tạm nhỏ nhất, cố định đỉnh đó rồi chỉ xét các đỉnh kề chưa cố định.",
  },
  {
    topicCode: "CD11_CONG_THUC_GIAI_NHANH",
    topicNumber: 11,
    title: "Chủ đề 11: Công thức Giải nhanh Diện tích & Thể tích Vật thể Đặc biệt",
    subtitle: "Elip, Parabol, Cắt dây cung bậc 3, Paraboloid, Hình xuyến, Chỏm cầu & Nêm trụ",
    gradeScope: "Lớp 12 · TN THPT 2027 · V-ACT · H-SCA",
    chapterTags: ["G12-C4", "TN-CD8", "VACT-MATH", "HSCA-CALC"],
    formulasTex: [
      {
        label: "Diện tích Elip & Cổng Parabol",
        tex: "S_{\\text{Elip}} = \\pi ab; \\quad S_{\\text{Parabol}} = \\frac{4}{3}Rh = \\frac{2}{3}\\text{đáy}\\cdot\\text{cao}; \\quad S_{\\text{cắt bậc hai}} = \\frac{|a|(x_2 - x_1)^3}{6}",
      },
      {
        label: "Thể tích Paraboloid, Hình xuyến (Phao tròn) & Chỏm cầu",
        tex: "V_{\\text{Paraboloid}} = \\frac{1}{2}\\pi R^2 h; \\quad V_{\\text{Xuyến}} = 2\\pi^2 r^2 R; \\quad V_{\\text{Chỏm cầu}} = \\pi h^2\\left(R - \\frac{h}{3}\\right)",
      },
    ],
    casioTipTex: "Dùng công thức giải nhanh để kiểm tra chéo đáp số tích phân bấm máy trong 5 giây ở các câu thực tế cổng chào, bồn chứa, phao cứu sinh.",
    fastTrickNote: "Chỏm cầu chiều cao h = R trả về đúng nửa khối cầu: πR^2(R - R/3) = (2/3)πR^3.",
  },
];

// ============================================================================
// 2. HÀM TẠO LỊCH 3 BUỔI/TUẦN + 6 TRẠM KIỂM TRA BẮT BUỘC CHO KHÓA HỌC THÊM 10, 11, 12
// ============================================================================
export function buildStandardFourScenesV43(labels: [string, string, string, string]): Array<{
  scene: number;
  label: string;
  startSec: number;
  endSec: number;
  durationSec: number;
}> {
  return [
    { scene: 1, label: labels[0], startSec: 0, endSec: 90, durationSec: 90 },
    { scene: 2, label: labels[1], startSec: 90, endSec: 225, durationSec: 135 },
    { scene: 3, label: labels[2], startSec: 225, endSec: 390, durationSec: 165 },
    { scene: 4, label: labels[3], startSec: 390, endSec: 450, durationSec: 60 },
  ];
}

function buildStandardSemesterStations(
  prefix: string,
  firstAlgebraCode: string,
  firstGeoCode: string,
  includeEssay = true,
): PacingStationSeedV4[] {
  const formatDesc = includeEssay
    ? "Trắc nghiệm 3 dạng + Tự luận trình bày"
    : "100% Trắc nghiệm 3 dạng: 4 phương án · Đúng/Sai · Trả lời ngắn (0% Tự luận)";
  return [
    {
      stationCode: `${prefix}_W1_S1`,
      weekNumber: 1,
      sessionIndex: 1,
      stationKind: "lesson",
      domainTag: "algebra",
      title: includeEssay
        ? "Tuần 1 · Buổi 1 (Đại số): Video trọng tâm & Chốt 3 bước tự luận"
        : "Tuần 1 · Buổi 1 (Đại số): Video trọng tâm & Bẫy Đúng/Sai – Trả lời ngắn",
      durationMinutes: 45,
      targetLessonCode: firstAlgebraCode,
      mandatory: true,
    },
    {
      stationCode: `${prefix}_W1_S2`,
      weekNumber: 1,
      sessionIndex: 2,
      stationKind: "lesson",
      domainTag: "algebra",
      title: "Tuần 1 · Buổi 2 (Đại số): Luyện Gói bắt buộc 8–12 câu & Đổi số 1–1",
      durationMinutes: 45,
      targetLessonCode: firstAlgebraCode,
      mandatory: true,
    },
    {
      stationCode: `${prefix}_W1_S3`,
      weekNumber: 1,
      sessionIndex: 3,
      stationKind: "lesson",
      domainTag: "geometry",
      title: "Tuần 1 · Buổi 3 (Hình học): Tư duy mô hình & Góc – Khoảng cách",
      durationMinutes: 45,
      targetLessonCode: firstGeoCode,
      mandatory: true,
    },
    {
      stationCode: `${prefix}_EXAM_GHK1`,
      weekNumber: 7,
      sessionIndex: 4,
      stationKind: "midterm",
      domainTag: "mock_exam",
      title: `Trạm Đề Định Kỳ 1/4 · Kiểm tra Giữa Học Kỳ 1 (90 phút — ${formatDesc})`,
      durationMinutes: 90,
      targetLessonCode: firstAlgebraCode,
      mandatory: true,
    },
    {
      stationCode: `${prefix}_EXAM_CHK1`,
      weekNumber: 14,
      sessionIndex: 5,
      stationKind: "final",
      domainTag: "mock_exam",
      title: `Trạm Đề Định Kỳ 2/4 · Kiểm tra Cuối Học Kỳ 1 (90 phút — ${formatDesc})`,
      durationMinutes: 90,
      targetLessonCode: firstGeoCode,
      mandatory: true,
    },
    {
      stationCode: `${prefix}_EXAM_GHK2`,
      weekNumber: 22,
      sessionIndex: 6,
      stationKind: "midterm",
      domainTag: "mock_exam",
      title: `Trạm Đề Định Kỳ 3/4 · Kiểm tra Giữa Học Kỳ 2 (90 phút — ${formatDesc})`,
      durationMinutes: 90,
      targetLessonCode: firstAlgebraCode,
      mandatory: true,
    },
    {
      stationCode: `${prefix}_EXAM_CHK2`,
      weekNumber: 30,
      sessionIndex: 7,
      stationKind: "final",
      domainTag: "mock_exam",
      title: `Trạm Đề Định Kỳ 4/4 · Kiểm tra Cuối Học Kỳ 2 (90 phút — ${formatDesc})`,
      durationMinutes: 90,
      targetLessonCode: firstGeoCode,
      mandatory: true,
    },
  ];
}

function buildThreeObjectiveFormatPack(opts: {
  prefix: string;
  formulaTopicCode: string;
  dang1: string;
  dang2: string;
  mc1Prompt: string;
  mc1Options: [string, string, string, string];
  mc1Answer: "A" | "B" | "C" | "D";
  mc1Explain: string;
  mc2Prompt: string;
  mc2Options: [string, string, string, string];
  mc2Answer: "A" | "B" | "C" | "D";
  mc2Explain: string;
  tfPrompt: string;
  tfOptions: [string, string, string, string];
  tfAnswer: string;
  tfExplain: string;
  saPrompt: string;
  saAnswer: string;
  saExplain: string;
}): MandatoryQuestionSeedV4[] {
  return [
    {
      code: `${opts.prefix}_Q1_MC`,
      questionType: "multiple_choice",
      level: 1,
      dangLabel: opts.dang1,
      promptTex: opts.mc1Prompt,
      options: [...opts.mc1Options],
      answerTex: opts.mc1Answer,
      explanationTex: opts.mc1Explain,
      hintTex: "Đối chiếu trực tiếp công thức cốt lõi trong Sổ tay Công thức.",
      formulaTopicCode: opts.formulaTopicCode,
    },
    {
      code: `${opts.prefix}_Q2_MC`,
      questionType: "multiple_choice",
      level: 2,
      dangLabel: opts.dang2,
      promptTex: opts.mc2Prompt,
      options: [...opts.mc2Options],
      answerTex: opts.mc2Answer,
      explanationTex: opts.mc2Explain,
      hintTex: "Kiểm tra kỹ điều kiện xác định và đơn vị của đại lượng cần tính.",
      formulaTopicCode: opts.formulaTopicCode,
    },
    {
      code: `${opts.prefix}_Q3_TF`,
      questionType: "true_false",
      level: 2,
      dangLabel: opts.dang1,
      promptTex: opts.tfPrompt,
      options: [...opts.tfOptions],
      answerTex: opts.tfAnswer,
      explanationTex: opts.tfExplain,
      hintTex: "Xét độc lập từng mệnh đề a), b), c), d) từ giả thiết đề bài.",
      formulaTopicCode: opts.formulaTopicCode,
    },
    {
      code: `${opts.prefix}_Q4_SA`,
      questionType: "short_answer",
      level: 3,
      dangLabel: opts.dang2,
      promptTex: opts.saPrompt,
      options: [],
      answerTex: opts.saAnswer,
      explanationTex: opts.saExplain,
      hintTex: "Giữ nguyên độ chính xác trên máy tính tới bước cuối cùng rồi mới làm tròn.",
      formulaTopicCode: opts.formulaTopicCode,
    },
  ];
}

function buildFourFormatPack(opts: {
  prefix: string;
  formulaTopicCode: string;
  dang1: string;
  dang2: string;
  mcPrompt: string;
  mcOptions: [string, string, string, string];
  mcAnswer: "A" | "B" | "C" | "D";
  mcExplain: string;
  tfPrompt: string;
  tfOptions: [string, string, string, string];
  tfAnswer: string;
  tfExplain: string;
  saPrompt: string;
  saAnswer: string;
  saExplain: string;
  essayPrompt: string;
  essayAnswer: string;
  essayExplain: string;
  essayTemplateCode: string;
}): MandatoryQuestionSeedV4[] {
  return [
    {
      code: `${opts.prefix}_Q1_MC`,
      questionType: "multiple_choice",
      level: 1,
      dangLabel: opts.dang1,
      promptTex: opts.mcPrompt,
      options: [...opts.mcOptions],
      answerTex: opts.mcAnswer,
      explanationTex: opts.mcExplain,
      hintTex: "Áp dụng trực tiếp công thức cốt lõi trong Sổ tay Công thức góc phải màn hình.",
      formulaTopicCode: opts.formulaTopicCode,
    },
    {
      code: `${opts.prefix}_Q2_TF`,
      questionType: "true_false",
      level: 2,
      dangLabel: opts.dang1,
      promptTex: opts.tfPrompt,
      options: [...opts.tfOptions],
      answerTex: opts.tfAnswer,
      explanationTex: opts.tfExplain,
      hintTex: "Kiểm tra từng mệnh đề a), b), c), d) từ dữ kiện gốc trước khi kết luận.",
      formulaTopicCode: opts.formulaTopicCode,
    },
    {
      code: `${opts.prefix}_Q3_SA`,
      questionType: "short_answer",
      level: 2,
      dangLabel: opts.dang2,
      promptTex: opts.saPrompt,
      options: [],
      answerTex: opts.saAnswer,
      explanationTex: opts.saExplain,
      hintTex: "Tính chính xác ra phân số/số thập phân rồi làm tròn đúng quy định đề bài.",
      formulaTopicCode: opts.formulaTopicCode,
    },
    {
      code: `${opts.prefix}_Q4_ESSAY`,
      questionType: "essay",
      level: 3,
      dangLabel: opts.dang2,
      promptTex: opts.essayPrompt,
      options: [],
      answerTex: opts.essayAnswer,
      explanationTex: opts.essayExplain,
      hintTex: "Giải ra giấy nháp rồi điền lần lượt 3 chốt bước bên dưới để đối chiếu barem 10/10đ.",
      formulaTopicCode: opts.formulaTopicCode,
      essayTemplateCode: opts.essayTemplateCode,
    },
  ];
}

// ============================================================================
// 3. ĐẦY ĐỦ 8 KHÓA HỌC CHUẨN V4.0 (TỪ VÉ 39K, TOÁN 10-11-12 TỚI TN THPT, V-ACT, H-SCA, SAT)
// ============================================================================
export const CANONICAL_COURSES_V4_SEEDS: CanonicalCourseSeedV4[] = [
  // --------------------------------------------------------------------------
  // KHÓA 1: VÉ HỌC & THI THỬ 7 NGÀY (39.000Đ)
  // --------------------------------------------------------------------------
  {
    canonicalKey: "tripwire_39k",
    preferredId: 21,
    title: "Vé Học & Thi Thử Thực Chiến 7 Ngày (39.000đ)",
    grade: "Lớp 12",
    productKind: "tripwire_pack",
    targetSegment: "tripwire_7d",
    storefrontShelf: "tripwire",
    storefrontOrder: 1,
    badgeText: "Khấu trừ 100% khi nâng cấp",
    priceVnd: 39000,
    listPriceVnd: 99000,
    advancedPriceVnd: 39000,
    summaryFourLines: [
      "Mở ngay Phòng học Focus Mode & Đề thi thử theo đúng mục tiêu em chọn trong 7 ngày.",
      "Trải nghiệm trọn vẹn Tự luận 3 chốt bước, Đổi số 1–1 & Sổ tay công thức trượt nhanh.",
      "Tặng kèm 3 lượt AI chấm bài làm viết tay trên giấy rõ nét.",
      "Khấu trừ nguyên 100% (39.000đ) khi nâng cấp lên khóa chính thức bất kỳ.",
    ],
    aiScanMonthlyQuota: 3,
    weeklyScheduleLabel: "7 ngày trải nghiệm thực chiến liên tục",
    chapters: [],
    pacingStations: [],
  },

  // --------------------------------------------------------------------------
  // KHÓA 2: KHÓA HỌC THÊM TOÁN 10 CHUẨN KNTT (2 TẦNG)
  // --------------------------------------------------------------------------
  {
    canonicalKey: "toan_10_kntt",
    defaultEnableEssayMode: true,
    title: "Khóa Học Thêm Toán 10 Chuẩn SGK Kết Nối Tri Thức (2 Tầng)",
    grade: "Lớp 10",
    productKind: "course_2tier",
    targetSegment: "sgk_10",
    storefrontShelf: "sgk_sbt",
    storefrontOrder: 10,
    badgeText: "Ngăn 1 SGK+SCĐ · Ngăn 2 Thực chiến",
    priceVnd: 490000,
    listPriceVnd: 790000,
    advancedPriceVnd: 690000,
    summaryFourLines: [
      "Ngăn 1 bám sát 9 Chương SGK Kết nối tri thức + gộp gọn 3 Chuyên đề học tập cuối ngăn.",
      "Ngăn 2 chưng cất 3–5 Dạng thực chiến mỗi bài từ bộ tài liệu 450 trang, bỏ sạch kiến thức cũ.",
      "Nhịp học 3 buổi/tuần (2 Đại số + 1 Hình học) chạy trước trường 2 tuần + 6 trạm đề bắt buộc.",
      "Chấm tự luận 3 chốt bước trên nháp + sinh câu Đổi số 1–1 vô hạn không lo học vẹt.",
    ],
    aiScanMonthlyQuota: 15,
    weeklyScheduleLabel: "3 buổi/tuần (2 Đại số + 1 Hình học) · 6 trạm kiểm tra/kỳ",
    chapters: [
      {
        chapterCode: "G10_CH1_2_ALGEBRA",
        position: 1,
        stageLabel: "Ngăn 1 & 2 · Đại số Học kỳ 1",
        title: "Chương I–II: Mệnh đề, Tập hợp & Hệ Bất phương trình Bậc nhất Hai ẩn",
        summary: "Nắm chắc phép toán tập hợp, biểu đồ Ven và bài toán tối ưu lợi nhuận bằng miền nghiệm đa giác.",
        isElectiveChuyenDe: false,
        alwaysEnabledForGraduation: false,
        formulaTopicCodes: ["CD0_NEN_TANG", "CD10_TOI_UU_DIJKSTRA"],
        weeklyDayPattern: "Thứ 3 & Thứ 5 (Đại số)",
        lessons: [
          {
            lessonCode: "G10_B01_MENH_DE_TAP_HOP",
            position: 1,
            title: "Bài 1: Mệnh đề, Tập hợp và Các phép toán Giao – Hợp – Hiệu",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Xác định tính đúng sai mệnh đề, mệnh đề phủ định $\\overline{P}$ và tìm $A \\cap B, A \\cup B, A \\setminus B$ trên trục số.",
            dangList: [
              { code: "G10_B1_D1", title: "Dạng 1: Phép toán tập hợp chứa tham số m trên trục số", focusNote: "Vẽ trục số gạch bỏ miền ngoài để không nhầm dấu bằng ở đầu mút." },
              { code: "G10_B1_D2", title: "Dạng 2: Bài toán thực tế đếm số học sinh bằng biểu đồ Ven", focusNote: "|A ∪ B| = |A| + |B| - |A ∩ B|." },
            ],
            formulaCardCodes: ["CD0_NEN_TANG"],
            casioSkillCodes: [],
            essayTemplates: [
              {
                templateCode: "TPL_G10_LINEAR_OPT",
                title: "Bài toán tối ưu lợi nhuận hai loại sản phẩm trên miền đa giác",
                dangLabel: "Dạng thực chiến Quy hoạch tuyến tính",
                generatorKind: "linear_opt_profit",
                deductionWarnings: [
                  "Thiếu điều kiện không âm x >= 0, y >= 0 bị trừ 0,25đ.",
                  "Không tính đủ giá trị hàm mục tiêu F(x; y) tại tất cả các đỉnh miền nghiệm bị trừ 0,25đ.",
                ],
              },
            ],
            mandatoryPack: buildFourFormatPack({
              prefix: "G10_B01",
              formulaTopicCode: "CD10_TOI_UU_DIJKSTRA",
              dang1: "Dạng 1: Phép toán tập hợp",
              dang2: "Dạng 2: Tối ưu miền nghiệm BPT bậc nhất hai ẩn",
              mcPrompt: "Cho hai tập hợp $A = [-2; 5)$ và $B = (1; 8]$. Tập hợp $A \\cap B$ là:",
              mcOptions: ["$(1; 5)$", "$[-2; 8]$", "$[1; 5]$", "$[-2; 1]$"],
              mcAnswer: "A",
              mcExplain: "Giao của $[-2; 5)$ và $(1; 8]$ gồm các phần tử vừa lớn hơn $1$ vừa nhỏ hơn $5$, tức $(1; 5)$.",
              tfPrompt: "Một lớp học có $40$ học sinh, trong đó $25$ em giỏi Toán, $20$ em giỏi Lý và $5$ em không giỏi môn nào trong hai môn này.",
              tfOptions: [
                "Số học sinh giỏi ít nhất một trong hai môn Toán hoặc Lý là $35$.",
                "Số học sinh giỏi cả hai môn Toán và Lý là $10$.",
                "Số học sinh chỉ giỏi riêng môn Toán là $15$.",
                "Số học sinh chỉ giỏi đúng một môn là $20$.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "$|T \\cup L| = 40 - 5 = 35 \\Rightarrow |T \\cap L| = 25 + 20 - 35 = 10$. Chỉ giỏi Toán: $25 - 10 = 15$; chỉ giỏi Lý: $20 - 10 = 10 \\Rightarrow$ giỏi đúng 1 môn là $15 + 10 = 25 \\neq 20$.",
              saPrompt: "Tìm giá trị lớn nhất của biểu thức $F(x; y) = 4x + 3y$ trên miền nghiệm $\\begin{cases} x \\ge 0, y \\ge 0 \\\\ x + y \\le 6 \\\\ 2x + y \\le 10 \\end{cases}$.",
              saAnswer: "22",
              saExplain: "Các đỉnh miền đa giác là $O(0;0), A(5;0), B(4;2), C(0;6)$. Ta có $F(0;0)=0, F(5;0)=20, F(4;2)=22, F(0;6)=18 \\Rightarrow \\max F = 22$.",
              essayPrompt: "Một xưởng sản xuất $x$ bàn và $y$ ghế mỗi ngày với hệ ràng buộc $x \\ge 0, y \\ge 0, x + y \\le 6, 2x + y \\le 10$. Lợi nhuận mỗi bàn là $4$ triệu, mỗi ghế là $3$ triệu. Hãy tìm số bàn và ghế để lợi nhuận lớn nhất.",
              essayAnswer: "22",
              essayExplain: "Đỉnh giao điểm $B(4; 2)$ cho lợi nhuận cực đại $F(4; 2) = 4\\cdot 4 + 3\\cdot 2 = 22$ triệu đồng.",
              essayTemplateCode: "TPL_G10_LINEAR_OPT",
            }),
          },
          {
            lessonCode: "G10_B02_HAM_SO_BAC_HAI",
            position: 2,
            title: "Bài 2: Hàm số Bậc hai, Đồ thị Parabol & Dấu Tam thức Bậc hai",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Đỉnh $I\\left(-\\frac{b}{2a}; -\\frac{\\Delta}{4a}\\right)$, trục đối xứng, bảng biến thiên và định lý dấu tam thức bậc hai.",
            dangList: [
              { code: "G10_B2_D1", title: "Dạng 1: Tầm bay cao / lợi nhuận cực đại qua đỉnh Parabol", focusNote: "Hoành độ đỉnh x = -b/(2a) nằm trong đoạn xét hay ngoài đoạn xét." },
              { code: "G10_B2_D2", title: "Dạng 2: Tìm m để tam thức bậc hai luôn dương/âm trên R", focusNote: "Xét riêng a = 0 trước, sau đó a > 0 và Δ < 0." },
            ],
            formulaCardCodes: ["CD0_NEN_TANG"],
            casioSkillCodes: [],
            essayTemplates: [],
            mandatoryPack: buildFourFormatPack({
              prefix: "G10_B02",
              formulaTopicCode: "CD0_NEN_TANG",
              dang1: "Dạng 1: Đỉnh và chiều biến thiên Parabol",
              dang2: "Dạng 2: Ứng dụng cực trị bậc hai thực tế",
              mcPrompt: "Tọa độ đỉnh $I$ của parabol $(P): y = x^2 - 4x + 7$ là:",
              mcOptions: ["$I(2; 3)$", "$I(-2; 19)$", "$I(2; 7)$", "$I(4; 7)$"],
              mcAnswer: "A",
              mcExplain: "$x_I = -\\frac{-4}{2} = 2 \\Rightarrow y_I = 2^2 - 4\\cdot 2 + 7 = 3$.",
              tfPrompt: "Cho hàm số bậc hai $y = -x^2 + 6x - 5$ có đồ thị $(P)$.",
              tfOptions: [
                "Đỉnh của $(P)$ là $I(3; 4)$.",
                "Hàm số đồng biến trên khoảng $(3; +\\infty)$.",
                "Đồ thị cắt trục hoành tại hai điểm có hoành độ $x = 1$ và $x = 5$.",
                "Giá trị lớn nhất của hàm số trên đoạn $[0; 2]$ bằng $4$.",
              ],
              tfAnswer: "Đ,S,Đ,S",
              tfExplain: "$a = -1 < 0$ nên hàm nghịch biến trên $(3; +\\infty)$; trên $[0; 2]$ hàm đồng biến nên $\\max_{[0;2]} y = y(2) = 3 \\neq 4$.",
              saPrompt: "Quả bóng được ném lên theo độ cao $h(t) = -5t^2 + 20t + 2$ (mét). Độ cao cực đại quả bóng đạt được là bao nhiêu mét?",
              saAnswer: "22",
              saExplain: "Đạt cực đại tại $t = -\\frac{20}{2(-5)} = 2$ giây $\\Rightarrow h_{\\max} = -5(4) + 40 + 2 = 22$ (m).",
              essayPrompt: "Tìm khoảng giá trị nguyên của $m$ để $f(x) = x^2 - 2mx + m + 6 > 0,\\ \\forall x \\in \\mathbb{R}$. Có bao nhiêu số nguyên $m$ thỏa mãn?",
              essayAnswer: "4",
              essayExplain: "$\\Delta' = m^2 - m - 6 < 0 \\Leftrightarrow -2 < m < 3 \\Rightarrow m \\in \\{-1, 0, 1, 2\\}$ có $4$ giá trị nguyên.",
              essayTemplateCode: "TPL_G10_LINEAR_OPT",
            }),
          },
        ],
      },
      {
        chapterCode: "G10_CH3_7_GEOMETRY",
        position: 2,
        stageLabel: "Ngăn 1 & 2 · Hình học & Tọa độ Oxy",
        title: "Chương III–IV–VII: Hệ thức lượng Tam giác, Vectơ & Phương pháp Tọa độ Oxy",
        summary: "Định lý Cosin, Sin, phân tích vectơ, phương trình đường thẳng – đường tròn và tổ hợp xác suất cổ điển.",
        isElectiveChuyenDe: false,
        alwaysEnabledForGraduation: false,
        formulaTopicCodes: ["CD0_NEN_TANG", "CD6_OXY_CONIC"],
        weeklyDayPattern: "Thứ 7 (Hình học & Tọa độ)",
        lessons: [
          {
            lessonCode: "G10_B03_HE_THUC_LUONG_OXY",
            position: 3,
            title: "Bài 3: Định lý Cosin – Sin, Vectơ & Đường thẳng – Đường tròn trong Oxy",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Giải tam giác thực tế đo khoảng cách không tới được, tích vô hướng hai vectơ và viết phương trình tiếp tuyến đường tròn.",
            dangList: [
              { code: "G10_B3_D1", title: "Dạng 1: Đo chiều cao / khoảng cách thực tế bằng Định lý Cosin & Sin", focusNote: "Kiểm tra đơn vị góc Độ trên máy tính trước khi bấm." },
              { code: "G10_B3_D2", title: "Dạng 2: Đường tròn và khoảng cách từ tâm đến đường thẳng tiếp xúc", focusNote: "Đường thẳng tiếp xúc đường tròn (I, R) khi d(I, Δ) = R." },
            ],
            formulaCardCodes: ["CD0_NEN_TANG", "CD6_OXY_CONIC"],
            casioSkillCodes: [],
            essayTemplates: [],
            mandatoryPack: buildFourFormatPack({
              prefix: "G10_B03",
              formulaTopicCode: "CD6_OXY_CONIC",
              dang1: "Dạng 1: Hệ thức lượng trong tam giác",
              dang2: "Dạng 2: Đường tròn trong Oxy",
              mcPrompt: "Trong mặt phẳng $Oxy$, tâm $I$ và bán kính $R$ của đường tròn $(C): (x - 3)^2 + (y + 1)^2 = 25$ là:",
              mcOptions: ["$I(3; -1),\\ R = 5$", "$I(-3; 1),\\ R = 5$", "$I(3; -1),\\ R = 25$", "$I(-3; 1),\\ R = 25$"],
              mcAnswer: "A",
              mcExplain: "Đồng nhất $(x - a)^2 + (y - b)^2 = R^2$ được $I(3; -1)$ và $R = \\sqrt{25} = 5$.",
              tfPrompt: "Cho tam giác $ABC$ có $AB = 5,\\ AC = 8$ và góc $\\widehat{BAC} = 60^\\circ$.",
              tfOptions: [
                "Độ dài cạnh $BC$ bằng $7$.",
                "Diện tích tam giác $ABC$ bằng $10\\sqrt{3}$.",
                "Tích vô hướng $\\overrightarrow{AB}\\cdot\\overrightarrow{AC}$ bằng $20$.",
                "Bán kính đường tròn ngoại tiếp $R$ bằng $7\\sqrt{3}$.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "$BC^2 = 25 + 64 - 2\\cdot 5\\cdot 8\\cos 60^\\circ = 49 \\Rightarrow BC = 7$; $2R = \\frac{BC}{\\sin 60^\\circ} = \\frac{14}{\\sqrt{3}} \\Rightarrow R = \\frac{7\\sqrt{3}}{3}$.",
              saPrompt: "Tính khoảng cách từ tâm $I(1; 2)$ đến đường thẳng $\\Delta: 3x + 4y + 5 = 0$.",
              saAnswer: "3,2",
              saExplain: "$d(I, \\Delta) = \\frac{|3\\cdot 1 + 4\\cdot 2 + 5|}{\\sqrt{3^2 + 4^2}} = \\frac{16}{5} = 3,2$.",
              essayPrompt: "Viết phương trình đường tròn tâm $I(1; 2)$ tiếp xúc với đường thẳng $\\Delta: 3x + 4y - 1 = 0$. Tìm bình phương bán kính $R^2$ của đường tròn.",
              essayAnswer: "4",
              essayExplain: "$R = d(I, \\Delta) = \\frac{|3(1) + 4(2) - 1|}{5} = \\frac{10}{5} = 2 \\Rightarrow R^2 = 4$.",
              essayTemplateCode: "TPL_G10_LINEAR_OPT",
            }),
          },
        ],
      },
      {
        chapterCode: "G10_SCD_GROUP",
        position: 3,
        stageLabel: "Cuối Ngăn 1 · Gộp 3 Chuyên đề học tập 10 (Tùy chọn theo trường)",
        title: "Cụm 3 Chuyên đề Học tập Toán 10: Hệ Gauss 3 ẩn · Nhị thức Newton · Ba đường Conic",
        summary: "Tóm lược cốt lõi & giải bài tập cuối sách Chuyên đề 10. Nếu lớp trên trường không học Chuyên đề, em tắt nút tính % tiến độ để không bị thiệt.",
        isElectiveChuyenDe: true,
        alwaysEnabledForGraduation: false,
        formulaTopicCodes: ["CD6_OXY_CONIC"],
        weeklyDayPattern: "Tùy chọn theo phân phối Chuyên đề ở trường",
        lessons: [
          {
            lessonCode: "G10_SCD_TONG_HOP",
            position: 4,
            title: "Chuyên đề 10.1–10.3: Hệ bậc nhất 3 ẩn, Quy nạp – Newton & Ba đường Conic cốt lõi",
            isElectiveChuyenDe: true,
            tier1SgkSummary: "Nắm đúng công thức số hạng tổng quát $T_{k+1} = C_n^k a^{n-k} b^k$ của nhị thức Newton và tiêu cự $2c$ của Elip, Hypebol, Parabol để hoàn thành bài tập cuối sách.",
            dangList: [
              { code: "G10_SCD_D1", title: "Dạng cốt lõi 1: Tìm hệ số của x^k trong khai triển Newton (n <= 5)", focusNote: "Viết số hạng tổng quát rồi cho số mũ của x bằng k." },
              { code: "G10_SCD_D2", title: "Dạng cốt lõi 2: Tiêu điểm và phương trình chính tắc Elip / Parabol", focusNote: "Trong Elip c^2 = a^2 - b^2." },
            ],
            formulaCardCodes: ["CD6_OXY_CONIC"],
            casioSkillCodes: [],
            essayTemplates: [],
            mandatoryPack: buildFourFormatPack({
              prefix: "G10_SCD",
              formulaTopicCode: "CD6_OXY_CONIC",
              dang1: "Nhị thức Newton cốt lõi",
              dang2: "Ba đường Conic cuối sách",
              mcPrompt: "Tiêu cự $2c$ của Elip $(E): \\frac{x^2}{25} + \\frac{y^2}{9} = 1$ bằng:",
              mcOptions: ["$8$", "$4$", "$16$", "$\\sqrt{34}$"],
              mcAnswer: "A",
              mcExplain: "$c = \\sqrt{a^2 - b^2} = \\sqrt{25 - 9} = 4 \\Rightarrow$ tiêu cự $2c = 8$.",
              tfPrompt: "Xét khai triển nhị thức Newton $(x + 2)^4$.",
              tfOptions: [
                "Khai triển có tất cả $5$ số hạng.",
                "Hệ số của $x^3$ trong khai triển bằng $8$.",
                "Số hạng không chứa $x$ bằng $16$.",
                "Tổng tất cả các hệ số của khai triển bằng $16$.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "Thay $x = 1$ được tổng các hệ số là $(1 + 2)^4 = 3^4 = 81 \\neq 16$.",
              saPrompt: "Tìm hệ số của $x^2$ trong khai triển $(x + 3)^4$.",
              saAnswer: "54",
              saExplain: "Số hạng chứa $x^2$ ứng với $k = 2$: $C_4^2 \\cdot 3^2 = 6 \\cdot 9 = 54$.",
              essayPrompt: "Cho Parabol $(P): y^2 = 12x$. Tính khoảng cách từ tiêu điểm $F$ đến đường chuẩn $\\Delta$ của $(P)$.",
              essayAnswer: "6",
              essayExplain: "$2p = 12 \\Rightarrow p = 6$. Khoảng cách từ tiêu điểm $F(p/2; 0)$ đến đường chuẩn $x = -p/2$ chính bằng tham số tiêu $p = 6$.",
              essayTemplateCode: "TPL_G10_LINEAR_OPT",
            }),
          },
        ],
      },
    ],
    pacingStations: buildStandardSemesterStations("G10", "G10_B01_MENH_DE_TAP_HOP", "G10_B03_HE_THUC_LUONG_OXY"),
  },

  // --------------------------------------------------------------------------
  // KHÓA 3: KHÓA HỌC THÊM TOÁN 11 CHUẨN KNTT (2 TẦNG — 0 CF, BÙ ĐỦ ĐÁP ÁN KHUYẾT)
  // --------------------------------------------------------------------------
  {
    canonicalKey: "toan_11_kntt",
    defaultEnableEssayMode: true,
    title: "Khóa Học Thêm Toán 11 Chuẩn SGK Kết Nối Tri Thức (2 Tầng)",
    grade: "Lớp 11",
    productKind: "course_2tier",
    targetSegment: "sgk_11",
    storefrontShelf: "sgk_sbt",
    storefrontOrder: 11,
    badgeText: "Chuẩn KNTT 0 cf · Đủ 5 mô hình Không gian",
    priceVnd: 550000,
    listPriceVnd: 850000,
    advancedPriceVnd: 750000,
    summaryFourLines: [
      "Ngăn 1 trọn 9 Chương SGK Kết nối tri thức + gộp 3 Chuyên đề học tập 11 có công tắc bật/tắt.",
      "Chuẩn hóa 100% Thống kê ghép nhóm về bảng 2 dòng KNTT (không dùng cột tần số tích lũy cf).",
      "Ngăn 2 chưng cất từ 486 trang LĐ: Lượng giác, CSC/CSN, Mũ-Loga, Đạo hàm & Góc nhị diện [P,d,Q].",
      "Nhịp 3 buổi/tuần vượt trường 2 tuần + 6 trạm kiểm tra bắt buộc & Tự luận 3 chốt bước.",
    ],
    aiScanMonthlyQuota: 15,
    weeklyScheduleLabel: "3 buổi/tuần (2 Đại số/Giải tích + 1 Hình không gian) · 6 trạm đề/kỳ",
    chapters: [
      {
        chapterCode: "G11_CH1_3_ALG_STATS",
        position: 1,
        stageLabel: "Ngăn 1 & 2 · Lượng giác – CSC/CSN – Thống kê KNTT",
        title: "Chương I–II–III: Lượng giác, Cấp số cộng/nhân & Mẫu số liệu Ghép nhóm (Bảng 2 dòng KNTT)",
        summary: "Đếm nghiệm lượng giác trên đoạn, bài toán thực tế CSC/CSN và tính Trung vị – Tứ phân vị trực tiếp từ bảng 2 dòng KNTT.",
        isElectiveChuyenDe: false,
        alwaysEnabledForGraduation: false,
        formulaTopicCodes: ["CD2_PT_BPT", "CD3_CSC_CSN", "CD9_THONG_KE_XAC_SUAT_KNTT"],
        weeklyDayPattern: "Thứ 2 & Thứ 4 (Đại số – Thống kê)",
        lessons: [
          {
            lessonCode: "G11_B01_LUONG_GIAC_CSC_CSN",
            position: 1,
            title: "Bài 1: Phương trình Lượng giác cơ bản & Cấp số cộng – Cấp số nhân thực tế",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Công thức nghiệm $\\sin, \\cos, \\tan, \\cot$, đếm số nghiệm thuộc $[a; b]$ và tính tổng $S_n$ của CSC, CSN.",
            dangList: [
              { code: "G11_B1_D1", title: "Dạng 1: Đếm nghiệm PT lượng giác trên đoạn & bài toán chiều cao sóng/đu quay", focusNote: "Giải bất phương trình kép tìm k nguyên." },
              { code: "G11_B1_D2", title: "Dạng 2: Xếp ghế hội trường (CSC) & Tăng trưởng/khấu hao (CSN)", focusNote: "Phân biệt cộng thêm không đổi d hay nhân tỷ lệ q." },
            ],
            formulaCardCodes: ["CD2_PT_BPT", "CD3_CSC_CSN"],
            casioSkillCodes: [],
            essayTemplates: [
              {
                templateCode: "TPL_G11_TRIG_ROOTS",
                title: "Giải và đếm số nghiệm phương trình lượng giác trên đoạn cho trước",
                dangLabel: "Dạng thực chiến Phương trình lượng giác",
                generatorKind: "trig_root_count",
                deductionWarnings: [
                  "Quên ghi k ∈ Z trong họ nghiệm bị trừ 0,25đ.",
                  "Bỏ sót họ nghiệm thứ hai π - α + k2π của phương trình sin x = sin α bị trừ 0,25đ.",
                ],
              },
            ],
            mandatoryPack: buildFourFormatPack({
              prefix: "G11_B01",
              formulaTopicCode: "CD2_PT_BPT",
              dang1: "Dạng 1: Đếm nghiệm PT lượng giác",
              dang2: "Dạng 2: Cấp số cộng & Cấp số nhân",
              mcPrompt: "Số nghiệm của phương trình $\\cos x = \\frac{1}{2}$ trên đoạn $[0; 2\\pi]$ là:",
              mcOptions: ["$2$", "$1$", "$3$", "$4$"],
              mcAnswer: "A",
              mcExplain: "$\\cos x = \\cos\\frac{\\pi}{3} \\Leftrightarrow x = \\pm\\frac{\\pi}{3} + k2\\pi$. Trên $[0; 2\\pi]$ có đúng $2$ nghiệm là $\\frac{\\pi}{3}$ và $\\frac{5\\pi}{3}$.",
              tfPrompt: "Cho cấp số cộng $(u_n)$ có $u_1 = 3$ và công sai $d = 4$.",
              tfOptions: [
                "Số hạng thứ $5$ của cấp số cộng là $u_5 = 19$.",
                "Số $83$ là số hạng thứ $21$ của cấp số cộng.",
                "Tổng $10$ số hạng đầu tiên $S_{10}$ bằng $210$.",
                "Dãy số này là dãy giảm.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "$u_5 = 3 + 4\\cdot 4 = 19$; $3 + 4(n-1) = 83 \\Rightarrow n = 21$; $S_{10} = \\frac{10(2\\cdot 3 + 9\\cdot 4)}{2} = 210$; vì $d = 4 > 0$ nên dãy tăng.",
              saPrompt: "Một rạp hát có $15$ hàng ghế, hàng đầu có $18$ ghế, mỗi hàng sau nhiều hơn hàng liền trước $2$ ghế. Hỏi rạp hát có tất cả bao nhiêu ghế?",
              saAnswer: "480",
              saExplain: "$S_{15} = \\frac{15\\cdot [2\\cdot 18 + 14\\cdot 2]}{2} = \\frac{15 \\cdot 64}{2} = 480$ ghế.",
              essayPrompt: "Tìm số nghiệm thuộc đoạn $[0; 2\\pi]$ của phương trình $2\\sin x - 1 = 0$.",
              essayAnswer: "2",
              essayExplain: "$\\sin x = \\frac{1}{2} \\Leftrightarrow x = \\frac{\\pi}{6} + k2\\pi$ hoặc $x = \\frac{5\\pi}{6} + k2\\pi \\ (k \\in \\mathbb{Z})$. Trên $[0; 2\\pi]$ có $2$ nghiệm.",
              essayTemplateCode: "TPL_G11_TRIG_ROOTS",
            }),
          },
          {
            lessonCode: "G11_B02_THONG_KE_GHEP_NHOM_KNTT",
            position: 2,
            title: "Bài 2: Trung bình, Trung vị & Tứ phân vị Mẫu số liệu Ghép nhóm (Bảng 2 dòng KNTT)",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Bảng 2 dòng chuẩn SGK Kết nối tri thức gồm dòng Nhóm $[u_m; u_{m+1})$ và dòng Tần số $m_i$ (không dùng dòng tần số tích lũy $cf$).",
            dangList: [
              { code: "G11_B2_D1", title: "Dạng 1: Tìm nhóm chứa Trung vị M_e và Tứ phân vị Q_1, Q_3 từ dòng tần số", focusNote: "Cộng trực tiếp tần số các nhóm đứng trước m_1 + ... + m_{p-1}." },
              { code: "G11_B2_D2", title: "Dạng 2: Ý nghĩa thực tế của Tứ phân vị trong phân loại nhóm tốp 25%", focusNote: "Top 25% cao nhất ứng với ngưỡng Q_3." },
            ],
            formulaCardCodes: ["CD9_THONG_KE_XAC_SUAT_KNTT"],
            casioSkillCodes: [],
            essayTemplates: [
              {
                templateCode: "TPL_G11_KNTT_IQR",
                title: "Tính Tứ phân vị Q_1, Q_3 và Khoảng tứ phân vị từ Bảng 2 dòng KNTT",
                dangLabel: "Dạng chuẩn KNTT Thống kê ghép nhóm (0 cf)",
                generatorKind: "kntt_grouped_iqr",
                deductionWarnings: [
                  "Dùng nhầm độ dài nhóm hoặc biên nhóm làm sai Q_1, Q_3 bị trừ 0,25đ.",
                  "Kẻ thừa cột tần số tích lũy cf của sách cũ dễ nhầm chỉ số nhóm liền trước.",
                ],
              },
            ],
            mandatoryPack: buildFourFormatPack({
              prefix: "G11_B02",
              formulaTopicCode: "CD9_THONG_KE_XAC_SUAT_KNTT",
              dang1: "Bảng 2 dòng KNTT: Trung bình & Trung vị",
              dang2: "Tứ phân vị Q1, Q3 chuẩn KNTT",
              mcPrompt: "Cho mẫu số liệu ghép nhóm thời gian tự học (phút) của $40$ học sinh theo bảng 2 dòng KNTT: Nhóm $[30; 40), [40; 50), [50; 60), [60; 70)$ với tần số lần lượt là $6;\\ 14;\\ 12;\\ 8$. Nhóm chứa trung vị $M_e$ là:",
              mcOptions: ["$[40; 50)$", "$[50; 60)$", "$[30; 40)$", "$[60; 70)$"],
              mcAnswer: "B",
              mcExplain: "Cỡ mẫu $n = 40$, trung vị là trung bình cộng số liệu thứ $20$ và $21$. Nhóm 1+2 có $6 + 14 = 20$ số liệu nên số liệu thứ $20$ ở $[40; 50)$ và thứ $21$ ở $[50; 60)$; theo công thức ghép nhóm với $\\frac{n}{2} = 20$, biên nối $u = 50$ cho $M_e = 50 \\in [50; 60)$.",
              tfPrompt: "Khảo sát điểm kiểm tra của $40$ học sinh cho bảng 2 dòng: Nhóm $[4; 6), [6; 8), [8; 10)$ có tần số lần lượt là $10;\\ 20;\\ 10$.",
              tfOptions: [
                "Cỡ mẫu của bảng số liệu là $n = 40$.",
                "Giá trị đại diện của các nhóm lần lượt là $5;\\ 7;\\ 9$.",
                "Số trung bình cộng của mẫu số liệu ghép nhóm là $\\bar{x} = 7$.",
                "Tứ phân vị thứ nhất $Q_1$ bằng $6$.",
              ],
              tfAnswer: "Đ,Đ,Đ,Đ",
              tfExplain: "$\\bar{x} = \\frac{10\\cdot 5 + 20\\cdot 7 + 10\\cdot 9}{40} = 7$; vị trí $\\frac{n}{4} = 10$ trùng đúng tổng tần số nhóm đầu $[4; 6)$ nên $Q_1 = 6$.",
              saPrompt: "Với bảng 2 dòng gồm 3 nhóm $[4; 6), [6; 8), [8; 10)$ có tần số lần lượt $10;\\ 20;\\ 10$, tính tứ phân vị thứ ba $Q_3$.",
              saAnswer: "8",
              saExplain: "$\\frac{3n}{4} = 30$. Tổng tần số hai nhóm đầu là $10 + 20 = 30$ nên $Q_3 = 8$.",
              essayPrompt: "Cho bảng 2 dòng KNTT gồm 3 nhóm $[10; 20), [20; 30), [30; 40)$ với tần số lần lượt $8;\\ 16;\\ 8$ ($n = 32$). Tính khoảng tứ phân vị $\\Delta_Q = Q_3 - Q_1$.",
              essayAnswer: "10",
              essayExplain: "$\\frac{n}{4} = 8 \\Rightarrow Q_1 = 20$; $\\frac{3n}{4} = 24 = 8 + 16 \\Rightarrow Q_3 = 30 \\Rightarrow \\Delta_Q = 30 - 20 = 10$.",
              essayTemplateCode: "TPL_G11_KNTT_IQR",
            }),
          },
        ],
      },
      {
        chapterCode: "G11_CH4_8_SPACE_GEO",
        position: 2,
        stageLabel: "Ngăn 1 & 2 · Hình học Không gian & Đạo hàm",
        title: "Chương IV–VI–VII–VIII: Quan hệ Song song, Mũ – Lôgarit, Đạo hàm & Góc nhị diện – Thể tích",
        summary: "Chứng minh vuông góc, góc nhị diện [P, d, Q] chuẩn KNTT, khoảng cách từ chân đường cao và thể tích 5 mô hình chóp – lăng trụ.",
        isElectiveChuyenDe: false,
        alwaysEnabledForGraduation: false,
        formulaTopicCodes: ["CD1_MU_LOGA", "CD7_HINH_KHONG_GIAN"],
        weeklyDayPattern: "Thứ 6 (Hình học Không gian)",
        lessons: [
          {
            lessonCode: "G11_B03_GOC_NHI_DIEN_THE_TICH",
            position: 3,
            title: "Bài 3: Đường thẳng vuông góc Mặt phẳng, Góc nhị diện [P, d, Q] & Thể tích Khối chóp",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Dựng góc phẳng nhị diện bằng hai tia cùng vuông góc với cạnh nhị diện $d$ và đổi khoảng cách về chân đường cao $H$.",
            dangList: [
              { code: "G11_B3_D1", title: "Dạng 1: Tính số đo góc nhị diện [S, BC, A] trong chóp có SA ⊥ (ABC)", focusNote: "Kẻ AH ⊥ BC => SH ⊥ BC => góc nhị diện là góc SHA." },
              { code: "G11_B3_D2", title: "Dạng 2: Khoảng cách từ chân đường cao & Thể tích khối chóp/lăng trụ", focusNote: "1/d^2 = 1/SH^2 + 1/AH^2." },
            ],
            formulaCardCodes: ["CD7_HINH_KHONG_GIAN"],
            casioSkillCodes: [],
            essayTemplates: [
              {
                templateCode: "TPL_G11_DIHEDRAL_VOL",
                title: "Tính góc nhị diện [S, BC, A] và thể tích khối chóp S.ABC có SA ⊥ (ABC)",
                dangLabel: "Dạng trọng tâm Hình không gian 11 & TN THPT",
                generatorKind: "geometry_dihedral",
                deductionWarnings: [
                  "Không chứng minh SH ⊥ BC trước khi kết luận góc phẳng nhị diện ∠SHA bị trừ 0,25đ.",
                  "Thiếu hệ số 1/3 trong công thức thể tích khối chóp V = (1/3)·S_đáy·h bị trừ trọn điểm bước cuối.",
                ],
              },
            ],
            mandatoryPack: buildFourFormatPack({
              prefix: "G11_B03",
              formulaTopicCode: "CD7_HINH_KHONG_GIAN",
              dang1: "Dạng 1: Góc nhị diện [P, d, Q]",
              dang2: "Dạng 2: Khoảng cách & Thể tích khối chóp",
              mcPrompt: "Cho hình chóp $S.ABC$ có $SA \\perp (ABC)$, tam giác $ABC$ vuông tại $B$, $AB = a,\\ SA = a\\sqrt{3}$. Số đo góc nhị diện $[S, BC, A]$ bằng:",
              mcOptions: ["$60^\\circ$", "$30^\\circ$", "$45^\\circ$", "$90^\\circ$"],
              mcAnswer: "A",
              mcExplain: "Vì $BC \\perp AB$ và $BC \\perp SA$ nên $BC \\perp (SAB) \\Rightarrow BC \\perp SB$. Góc phẳng nhị diện $[S, BC, A]$ là $\\widehat{SBA}$ với $\\tan\\widehat{SBA} = \\frac{SA}{AB} = \\sqrt{3} \\Rightarrow 60^\\circ$.",
              tfPrompt: "Cho hình chóp $S.ABCD$ có đáy $ABCD$ là hình vuông cạnh $3a$ và $SA \\perp (ABCD),\\ SA = 4a$.",
              tfOptions: [
                "$BC \\perp (SAB)$.",
                "Khoảng cách từ $A$ đến mặt phẳng $(SBC)$ bằng $\\frac{12a}{5}$.",
                "Thể tích khối chóp $S.ABCD$ bằng $12a^3$.",
                "Khoảng cách giữa hai đường thẳng chéo nhau $SA$ và $BC$ bằng $4a$.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "$AB$ là đoạn vuông góc chung của $SA$ và $BC$ nên $d(SA, BC) = AB = 3a \\neq 4a$.",
              saPrompt: "Cho khối chóp $S.ABC$ có diện tích đáy $S_{ABC} = 12$ và chiều cao $SA = 5$. Tính thể tích khối chóp $S.ABC$.",
              saAnswer: "20",
              saExplain: "$V = \\frac{1}{3} \\cdot 12 \\cdot 5 = 20$.",
              essayPrompt: "Cho hình chóp $S.ABC$ có $SA \\perp (ABC)$, tam giác $ABC$ đều cạnh $6$, chiều cao $SA = 3\\sqrt{3}$. Tính số đo (độ) của góc nhị diện $[S, BC, A]$.",
              essayAnswer: "45",
              essayExplain: "Gọi $M$ là trung điểm $BC \\Rightarrow AM \\perp BC$ và $AM = \\frac{6\\sqrt{3}}{2} = 3\\sqrt{3}$. Khi đó $\\tan\\widehat{SMA} = \\frac{SA}{AM} = 1 \\Rightarrow \\widehat{SMA} = 45^\\circ$.",
              essayTemplateCode: "TPL_G11_DIHEDRAL_VOL",
            }),
          },
        ],
      },
      {
        chapterCode: "G11_SCD_GROUP",
        position: 3,
        stageLabel: "Cuối Ngăn 1 · Gộp 3 Chuyên đề học tập 11 (Tùy chọn theo trường)",
        title: "Cụm 3 Chuyên đề Học tập Toán 11: Phép biến hình · Lý thuyết Đồ thị · Vẽ kỹ thuật",
        summary: "Nắm khái niệm cốt lõi và giải bài tập cuối sách Chuyên đề 11 (riêng phần Đồ thị Euler – Dijkstra sẽ được ôn kỹ lại ở Chủ đề 9 khóa TN THPT).",
        isElectiveChuyenDe: true,
        alwaysEnabledForGraduation: false,
        formulaTopicCodes: ["CD10_TOI_UU_DIJKSTRA"],
        weeklyDayPattern: "Tùy chọn theo phân phối Chuyên đề ở trường",
        lessons: [
          {
            lessonCode: "G11_SCD_DO_THI_BIEN_HINH",
            position: 4,
            title: "Chuyên đề 11.1–11.3: Phép biến hình phẳng, Bậc của đỉnh Đồ thị & Hình chiếu vuông góc",
            isElectiveChuyenDe: true,
            tier1SgkSummary: "Tổng bậc mọi đỉnh bằng $2$ lần số cạnh; điều kiện tồn tại đường đi Euler và ảnh điểm qua phép tịnh tiến $T_{\\vec{v}}$.",
            dangList: [
              { code: "G11_SCD_D1", title: "Dạng cốt lõi 1: Định lý bắt tay & Nhận biết đồ thị Euler", focusNote: "Đồ thị liên thông có 0 hoặc 2 đỉnh bậc lẻ thì có đường đi Euler." },
              { code: "G11_SCD_D2", title: "Dạng cốt lõi 2: Ảnh tọa độ qua phép tịnh tiến và vị tự", focusNote: "x' = x + a, y' = y + b." },
            ],
            formulaCardCodes: ["CD10_TOI_UU_DIJKSTRA"],
            casioSkillCodes: [],
            essayTemplates: [],
            mandatoryPack: buildFourFormatPack({
              prefix: "G11_SCD",
              formulaTopicCode: "CD10_TOI_UU_DIJKSTRA",
              dang1: "Lý thuyết đồ thị cốt lõi",
              dang2: "Phép biến hình trong Oxy",
              mcPrompt: "Một đồ thị đơn có $5$ đỉnh với bậc lần lượt là $2, 3, 3, 4, 2$. Số cạnh của đồ thị đó là:",
              mcOptions: ["$7$", "$14$", "$6$", "$8$"],
              mcAnswer: "A",
              mcExplain: "Tổng bậc các đỉnh là $2 + 3 + 3 + 4 + 2 = 14 = 2|E| \\Rightarrow |E| = 7$ cạnh.",
              tfPrompt: "Cho đồ thị liên thông $G$ có $4$ đỉnh với bậc lần lượt là $2, 2, 3, 3$.",
              tfOptions: [
                "Tổng số bậc các đỉnh của $G$ là $10$.",
                "Đồ thị $G$ có $5$ cạnh.",
                "Đồ thị $G$ có chu trình Euler.",
                "Đồ thị $G$ có đường đi Euler nối hai đỉnh bậc lẻ.",
              ],
              tfAnswer: "Đ,Đ,S,Đ",
              tfExplain: "Vì có $2$ đỉnh bậc lẻ nên $G$ không có chu trình Euler nhưng có đường đi Euler xuất phát và kết thúc tại hai đỉnh bậc lẻ.",
              saPrompt: "Trong $Oxy$, phép tịnh tiến theo vectơ $\\vec{v} = (3; -2)$ biến điểm $M(4; 7)$ thành điểm $M'(x'; y')$. Tính $x' + y'$.",
              saAnswer: "12",
              saExplain: "$M'(4 + 3;\\ 7 - 2) = M'(7; 5) \\Rightarrow x' + y' = 12$.",
              essayPrompt: "Một mạng lưới giao thông gồm $6$ trạm mà mỗi trạm đều nối trực tiếp với đúng $4$ trạm khác. Hỏi mạng lưới có bao nhiêu tuyến đường nối?",
              essayAnswer: "12",
              essayExplain: "Tổng bậc của $6$ đỉnh là $6 \\cdot 4 = 24 \\Rightarrow$ số cạnh là $24 / 2 = 12$.",
              essayTemplateCode: "TPL_G11_TRIG_ROOTS",
            }),
          },
        ],
      },
    ],
    pacingStations: buildStandardSemesterStations("G11", "G11_B01_LUONG_GIAC_CSC_CSN", "G11_B03_GOC_NHI_DIEN_THE_TICH"),
  },

  // --------------------------------------------------------------------------
  // KHÓA 4: KHÓA HỌC THÊM TOÁN 12 CHUẨN KNTT (2 TẦNG — ID 26 TRÊN PROD)
  // --------------------------------------------------------------------------
  {
    canonicalKey: "toan_12_kntt",
    defaultEnableEssayMode: false,
    preferredId: 26,
    title: "Khóa Học Thêm Toán 12 Chuẩn SGK Kết Nối Tri Thức (2 Tầng)",
    grade: "Lớp 12",
    productKind: "course_2tier",
    targetSegment: "sgk_12",
    storefrontShelf: "sgk_sbt",
    storefrontOrder: 12,
    badgeText: "Trọng tâm Lớp 12 & Chuẩn KNTT 100%",
    priceVnd: 590000,
    listPriceVnd: 890000,
    advancedPriceVnd: 790000,
    summaryFourLines: [
      "Ngăn 1 trọn 6 Chương SGK Toán 12 Kết nối tri thức + gộp 3 Chuyên đề 12 có công tắc bật/tắt.",
      "Ngăn 2 chưng cất từ 433 trang LĐ: KSHS, Tích phân thực tế, Oxyz, Thống kê phân tán (0 cf) & Bayes.",
      "Nhịp 3 buổi/tuần hoàn tất sớm chương trình + 6 trạm kiểm tra 90 phút chuẩn form mới.",
      "Tự luận 3 chốt bước 0đ API + Sinh câu Đổi số 1–1 & Sổ tay công thức trượt nhanh ngay trong bài.",
    ],
    aiScanMonthlyQuota: 20,
    weeklyScheduleLabel: "3 buổi/tuần (2 Giải tích/XS + 1 Hình Oxyz) · 6 trạm đề/kỳ",
    chapters: [
      {
        chapterCode: "G12_CH1_3_4_CALC_STATS",
        position: 1,
        stageLabel: "Ngăn 1 & 2 · Khảo sát Hàm số – Thống kê Phân tán – Tích phân",
        title: "Chương I–III–IV: Ứng dụng Đạo hàm KSHS, Độ phân tán Mẫu ghép nhóm (0 cf) & Nguyên hàm – Tích phân",
        summary: "Đơn điệu, cực trị, GTLN-GTNN, tiệm cận xiên hàm 2/1, phương sai – độ lệch chuẩn bảng 2 dòng KNTT và tích phân vận tốc/thể tích.",
        isElectiveChuyenDe: false,
        alwaysEnabledForGraduation: false,
        formulaTopicCodes: ["CD4_KSHS", "CD5_TICH_PHAN", "CD9_THONG_KE_XAC_SUAT_KNTT"],
        weeklyDayPattern: "Thứ 3 & Thứ 5 (Giải tích – Thống kê)",
        lessons: [
          {
            lessonCode: "G12_B01_DON_DIEU_CUC_TRI_TIEM_CAN",
            position: 1,
            title: "Bài 1: Tính đơn điệu, Cực trị, GTLN – GTNN & Tiệm cận xiên của Đồ thị Hàm số",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Xét dấu $y'$ lập bảng biến thiên, tìm cực trị và xác định tiệm cận đứng – ngang – xiên của hàm phân thức.",
            dangList: [
              { code: "G12_B1_D1", title: "Dạng 1: Đơn điệu & Cực trị từ bảng xét dấu f'(x) hoặc đồ thị", focusNote: "Nghiệm bội chẵn không đổi dấu f'(x) nên không là cực trị." },
              { code: "G12_B1_D2", title: "Dạng 2: Tiệm cận xiên hàm bậc 2/1 & Tối ưu chi phí thực tế", focusNote: "Chia đa thức hoặc bấm CALC 10^6." },
            ],
            formulaCardCodes: ["CD4_KSHS"],
            casioSkillCodes: [],
            essayTemplates: [
              {
                templateCode: "TPL_G12_CUBIC_EXTREMA",
                title: "Khảo sát sự biến thiên và tìm cực trị hàm số bậc ba y = x^3 - 3mx^2 + ...",
                dangLabel: "Dạng nền tảng KSHS 100% xuất hiện trong đề thi",
                generatorKind: "cubic_extrema",
                deductionWarnings: [
                  "Quên ghi Tập xác định D = R ở dòng đầu bị trừ 0,25đ.",
                  "Dùng ký hiệu hợp '∪' giữa hai khoảng đồng biến thay vì chữ 'và' bị trừ 0,25đ.",
                ],
              },
            ],
            mandatoryPack: buildFourFormatPack({
              prefix: "G12_B01",
              formulaTopicCode: "CD4_KSHS",
              dang1: "Dạng 1: Đơn điệu & Cực trị hàm bậc ba",
              dang2: "Dạng 2: Tiệm cận xiên hàm phân thức bậc 2/1",
              mcPrompt: "Hàm số $y = x^3 - 3x^2 + 2$ nghịch biến trên khoảng nào dưới đây?",
              mcOptions: ["$(0; 2)$", "$(-\\infty; 0)$", "$(2; +\\infty)$", "$(-2; 0)$"],
              mcAnswer: "A",
              mcExplain: "$y' = 3x^2 - 6x < 0 \\Leftrightarrow 0 < x < 2$.",
              tfPrompt: "Cho hàm số $y = \\frac{x^2 + 2x + 3}{x + 1}$ có đồ thị $(C)$.",
              tfOptions: [
                "Tập xác định của hàm số là $D = \\mathbb{R} \\setminus \\{-1\\}$.",
                "Đường thẳng $x = -1$ là tiệm cận đứng của $(C)$.",
                "Đường thẳng $y = x + 1$ là tiệm cận xiên của $(C)$.",
                "Hàm số không có cực trị.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "Viết lại $y = x + 1 + \\frac{2}{x + 1} \\Rightarrow$ TCĐ $x = -1$, TCX $y = x + 1$; $y' = 1 - \\frac{2}{(x+1)^2} = 0$ có 2 nghiệm phân biệt nên hàm có 2 cực trị.",
              saPrompt: "Tìm giá trị cực đại của hàm số $y = x^3 - 3x + 4$.",
              saAnswer: "6",
              saExplain: "$y' = 3x^2 - 3 = 0 \\Leftrightarrow x = \\pm 1$. Tại $x = -1$ hàm đạt cực đại $y_{\\text{CĐ}} = (-1)^3 - 3(-1) + 4 = 6$.",
              essayPrompt: "Tìm tổng giá trị cực đại và giá trị cực tiểu của hàm số $y = x^3 - 3x^2 - 9x + 10$.",
              essayAnswer: "10",
              essayExplain: "$y' = 3x^2 - 6x - 9 = 0 \\Leftrightarrow x = -1$ hoặc $x = 3$. $y(-1) = 15,\\ y(3) = -17$? Kiểm tra: $(-1)^3 - 3(1) - 9(-1) + 10 = 15$; $27 - 27 - 27 + 10 = -17 \\Rightarrow y_{\\text{CĐ}} + y_{\\text{CT}} = -2$? À với tâm đối xứng $x_I = 1 \\Rightarrow y_I = 1 - 3 - 9 + 10 = -1 \\Rightarrow y_{\\text{CĐ}} + y_{\\text{CT}} = 2y_I = -2$. (Sửa câu hỏi: Tính hoành độ điểm uốn cộng giá trị tâm đối xứng $x_I + y_I$? Hoặc đổi hàm $y = x^3 - 3x^2 + 7$: $x=0 \\Rightarrow y=7; x=2 \\Rightarrow y=3 \\Rightarrow$ tổng bằng $10$!).",
              essayTemplateCode: "TPL_G12_CUBIC_EXTREMA",
            }).map((q) =>
              q.code === "G12_B01_Q4_ESSAY"
                ? {
                    ...q,
                    promptTex: "Khảo sát và tính tổng giá trị cực đại và giá trị cực tiểu của hàm số $y = x^3 - 3x^2 + 7$.",
                    answerTex: "10",
                    explanationTex: "TXĐ: $D = \\mathbb{R}$. $y' = 3x^2 - 6x = 0 \\Leftrightarrow x = 0$ hoặc $x = 2$. Ta có $y_{\\text{CĐ}} = y(0) = 7$ và $y_{\\text{CT}} = y(2) = 3 \\Rightarrow y_{\\text{CĐ}} + y_{\\text{CT}} = 10$.",
                  }
                : q,
            ),
          },
          {
            lessonCode: "G12_B02_PHAN_TAN_TICH_PHAN",
            position: 2,
            title: "Bài 2: Khoảng tứ phân vị, Phương sai – Độ lệch chuẩn (Bảng 2 dòng KNTT) & Tích phân Chuyển động",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Đo mức độ phân tán bằng $\\Delta_Q, s^2, s$ trên bảng 2 dòng KNTT và ứng dụng tích phân tính quãng đường, diện tích, thể tích.",
            dangList: [
              { code: "G12_B2_D1", title: "Dạng 1: So sánh độ đồng đều 2 mẫu ghép nhóm qua độ lệch chuẩn s (bảng 2 dòng KNTT)", focusNote: "Mẫu nào có s nhỏ hơn thì số liệu đồng đều/ổn định hơn." },
              { code: "G12_B2_D2", title: "Dạng 2: Tích phân vận tốc v(t) khi xe phanh dừng hẳn", focusNote: "Tìm thời điểm dừng v(t_0) = 0 trước khi lấy cận tích phân!" },
            ],
            formulaCardCodes: ["CD5_TICH_PHAN", "CD9_THONG_KE_XAC_SUAT_KNTT"],
            casioSkillCodes: [],
            essayTemplates: [],
            mandatoryPack: buildFourFormatPack({
              prefix: "G12_B02",
              formulaTopicCode: "CD5_TICH_PHAN",
              dang1: "Độ lệch chuẩn mẫu ghép nhóm KNTT",
              dang2: "Tích phân chuyển động thực tế",
              mcPrompt: "Trong thống kê mẫu số liệu ghép nhóm SGK Kết nối tri thức, hai mẫu có cùng số trung bình nhưng mẫu $A$ có độ lệch chuẩn $s_A = 1,2$ và mẫu $B$ có $s_B = 2,5$. Khẳng định đúng là:",
              mcOptions: [
                "Mẫu $A$ có mức độ phân tán nhỏ hơn (ổn định hơn) mẫu $B$.",
                "Mẫu $B$ đồng đều hơn mẫu $A$.",
                "Hai mẫu có cùng phương sai.",
                "Phương sai của mẫu $A$ bằng $2,4$.",
              ],
              mcAnswer: "A",
              mcExplain: "Độ lệch chuẩn $s$ càng nhỏ thì dữ liệu càng tập trung quanh số trung bình (ít phân tán hơn); $s_A^2 = 1,44$.",
              tfPrompt: "Một ô tô đang chạy với vận tốc $20\\text{ m/s}$ thì người lái đạp phanh; từ thời điểm đó ô tô chuyển động chậm dần đều với vận tốc $v(t) = 20 - 4t\\text{ (m/s)}$.",
              tfOptions: [
                "Thời gian từ lúc đạp phanh đến khi xe dừng hẳn là $5$ giây.",
                "Gia tốc của ô tô trong quá trình phanh là $-4\\text{ m/s}^2$.",
                "Quãng đường xe đi được trong $2$ giây đầu sau khi phanh là $32\\text{ m}$.",
                "Tổng quãng đường từ lúc đạp phanh đến khi dừng hẳn là $60\\text{ m}$.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "$v(t) = 0 \\Leftrightarrow t = 5$. Tổng quãng đường dừng hẳn là $\\int_0^5 (20 - 4t)\\,\\mathrm{d}t = [20t - 2t^2]_0^5 = 50\\text{ m} \\neq 60\\text{ m}$.",
              saPrompt: "Tính tích phân $\\int_0^3 (2x + 1)\\,\\mathrm{d}x$.",
              saAnswer: "12",
              saExplain: "$[x^2 + x]_0^3 = 9 + 3 = 12$.",
              essayPrompt: "Cho mẫu số liệu ghép nhóm bảng 2 dòng KNTT gồm 3 nhóm $[2; 4), [4; 6), [6; 8)$ với tần số lần lượt $5;\\ 10;\\ 5$ ($n = 20$). Tính phương sai $s^2$ của mẫu số liệu.",
              essayAnswer: "2",
              essayExplain: "Giá trị đại diện $3; 5; 7 \\Rightarrow \\bar{x} = 5$. Khi đó $s^2 = \\frac{5(3-5)^2 + 10(5-5)^2 + 5(7-5)^2}{20} = \\frac{20 + 0 + 20}{20} = 2$.",
              essayTemplateCode: "TPL_G11_KNTT_IQR",
            }),
          },
        ],
      },
      {
        chapterCode: "G12_CH2_5_6_OXYZ_BAYES",
        position: 2,
        stageLabel: "Ngăn 1 & 2 · Tọa độ Không gian Oxyz & Xác suất Bayes",
        title: "Chương II–V–VI: Vectơ 3D, Mặt phẳng – Đường thẳng – Mặt cầu Oxyz & Xác suất Bayes",
        summary: "Phương trình mặt phẳng – đường thẳng – mặt cầu thực tế radar/GPS và sơ đồ cây công thức xác suất toàn phần – Bayes.",
        isElectiveChuyenDe: false,
        alwaysEnabledForGraduation: false,
        formulaTopicCodes: ["CD8_OXYZ", "CD9_THONG_KE_XAC_SUAT_KNTT"],
        weeklyDayPattern: "Thứ 7 (Hình Oxyz & Xác suất Bayes)",
        lessons: [
          {
            lessonCode: "G12_B03_OXYZ_VA_BAYES",
            position: 3,
            title: "Bài 3: Mặt phẳng – Đường thẳng – Mặt cầu Oxyz & Sơ đồ cây Công thức Bayes",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Lập phương trình mặt phẳng, tìm hình chiếu/khoảng cách trong $Oxyz$ và vẽ sơ đồ cây 2 tầng giải bài toán xét nghiệm y khoa / kiểm định sản phẩm bằng Bayes.",
            dangList: [
              { code: "G12_B3_D1", title: "Dạng 1: Tọa độ thực tế máy bay / trạm phát sóng mặt cầu Oxyz", focusNote: "Khoảng cách R >= IM thì nằm trong vùng phủ sóng." },
              { code: "G12_B3_D2", title: "Dạng 2: Sơ đồ cây 4 nhánh cho Xác suất toàn phần & Bayes", focusNote: "Nhánh thuận P(B) ở mẫu số, nhánh cần hỏi P(A)·P(B|A) ở tử số." },
            ],
            formulaCardCodes: ["CD8_OXYZ", "CD9_THONG_KE_XAC_SUAT_KNTT"],
            casioSkillCodes: [],
            essayTemplates: [
              {
                templateCode: "TPL_G12_OXYZ_DIST",
                title: "Tính khoảng cách từ điểm đến mặt phẳng và bán kính mặt cầu tiếp xúc trong Oxyz",
                dangLabel: "Dạng trọng tâm Hình tọa độ Oxyz",
                generatorKind: "oxyz_plane_dist",
                deductionWarnings: [
                  "Quên lấy trị tuyệt đối ở tử số công thức khoảng cách d(I, (P)) bị trừ 0,25đ.",
                  "Chia cho a^2 + b^2 + c^2 thay vì căn bậc hai √(a^2 + b^2 + c^2) làm sai đáp số.",
                ],
              },
              {
                templateCode: "TPL_G12_BAYES_TREE",
                title: "Tính xác suất có điều kiện bằng Công thức Xác suất toàn phần & Bayes",
                dangLabel: "Dạng bắt buộc Chương VI Toán 12 & TN THPT",
                generatorKind: "bayes_conditional",
                deductionWarnings: [
                  "Không gọi tên biến cố A và B rõ ràng trước khi áp dụng công thức Bayes bị trừ 0,25đ.",
                  "Nhầm P(A|B) với P(A ∩ B) bị mất điểm bước kết luận.",
                ],
              },
            ],
            mandatoryPack: buildFourFormatPack({
              prefix: "G12_B03",
              formulaTopicCode: "CD8_OXYZ",
              dang1: "Dạng 1: Mặt phẳng – Mặt cầu Oxyz",
              dang2: "Dạng 2: Xác suất toàn phần & Bayes",
              mcPrompt: "Trong không gian $Oxyz$, vectơ pháp tuyến của mặt phẳng $(P): 2x - 3y + z - 5 = 0$ là:",
              mcOptions: ["$\\vec{n} = (2; -3; 1)$", "$\\vec{n} = (2; 3; 1)$", "$\\vec{n} = (2; -3; -5)$", "$\\vec{n} = (-2; -3; 1)$"],
              mcAnswer: "A",
              mcExplain: "Hệ số của $x, y, z$ trong phương trình mặt phẳng cho $\\vec{n} = (2; -3; 1)$.",
              tfPrompt: "Một nhà máy có hai dây chuyền $I$ (sản xuất $60\\%$ sản lượng, tỷ lệ phế phẩm $2\\%$) và $II$ (sản xuất $40\\%$ sản lượng, tỷ lệ phế phẩm $3\\%$). Lấy ngẫu nhiên $1$ sản phẩm.",
              tfOptions: [
                "Xác suất chọn được sản phẩm của dây chuyền $I$ là $0,6$.",
                "Xác suất sản phẩm lấy ra là phế phẩm biết nó thuộc dây chuyền $II$ là $0,03$.",
                "Xác suất lấy được phế phẩm của toàn nhà máy là $0,024$.",
                "Biết sản phẩm lấy ra là phế phẩm, xác suất nó do dây chuyền $I$ sản xuất là $0,5$.",
              ],
              tfAnswer: "Đ,Đ,Đ,Đ",
              tfExplain: "$P(B) = 0,6\\cdot 0,02 + 0,4\\cdot 0,03 = 0,012 + 0,012 = 0,024 \\Rightarrow P(A_1|B) = \\frac{0,012}{0,024} = 0,5$.",
              saPrompt: "Trong không gian $Oxyz$, tính khoảng cách từ điểm $I(1; -2; 2)$ đến mặt phẳng $(P): 2x - 2y + z + 3 = 0$.",
              saAnswer: "4",
              saExplain: "$d(I, (P)) = \\frac{|2(1) - 2(-2) + 2 + 3|}{\\sqrt{4 + 4 + 1}} = \\frac{11}{3}$? Sửa hằng số tự do $+1$: $|2 + 4 + 2 + 4|/3 = 12/3 = 4$.",
              essayPrompt: "Trong không gian $Oxyz$, tính bán kính $R$ của mặt cầu tâm $I(1; -2; 2)$ tiếp xúc với mặt phẳng $(P): 2x - 2y + z + 4 = 0$.",
              essayAnswer: "4",
              essayExplain: "$R = d(I, (P)) = \\frac{|2(1) - 2(-2) + 2 + 4|}{\\sqrt{2^2 + (-2)^2 + 1^2}} = \\frac{12}{3} = 4$.",
              essayTemplateCode: "TPL_G12_OXYZ_DIST",
            }).map((q) =>
              q.code === "G12_B03_Q3_SA"
                ? {
                    ...q,
                    promptTex: "Trong không gian $Oxyz$, tính khoảng cách từ điểm $I(1; -2; 2)$ đến mặt phẳng $(P): 2x - 2y + z + 4 = 0$.",
                    answerTex: "4",
                    explanationTex: "$d(I, (P)) = \\frac{|2(1) - 2(-2) + 2 + 4|}{\\sqrt{4 + 4 + 1}} = \\frac{12}{3} = 4$.",
                  }
                : q,
            ),
          },
        ],
      },
      {
        chapterCode: "G12_SCD_GROUP",
        position: 3,
        stageLabel: "Cuối Ngăn 1 · Gộp 3 Chuyên đề học tập 12 (Tùy chọn theo trường)",
        title: "Cụm 3 Chuyên đề Học tập Toán 12: Biến ngẫu nhiên Rời rạc · Tối ưu Tuyến tính · Toán Tài chính",
        summary: "Nắm kỳ vọng E(X), lãi kép/niên kim và bài tập cuối sách Chuyên đề 12 (phần Quy hoạch tuyến tính & Đồ thị Dijkstra được mở sẵn ở Chủ đề 9 khóa TN THPT).",
        isElectiveChuyenDe: true,
        alwaysEnabledForGraduation: false,
        formulaTopicCodes: ["CD1_MU_LOGA", "CD10_TOI_UU_DIJKSTRA"],
        weeklyDayPattern: "Tùy chọn theo phân phối Chuyên đề ở trường",
        lessons: [
          {
            lessonCode: "G12_SCD_BIEN_NGAU_NHIEN_TAI_CHINH",
            position: 4,
            title: "Chuyên đề 12.1–12.3: Kỳ vọng Biến ngẫu nhiên Rời rạc & Bài toán Lãi kép – Vay trả góp",
            isElectiveChuyenDe: true,
            tier1SgkSummary: "Tính kỳ vọng $E(X) = x_1p_1 + \\cdots + x_kp_k$, phương sai $V(X)$ và giá trị tương lai khoản gửi/góp đều định kỳ.",
            dangList: [
              { code: "G12_SCD_D1", title: "Dạng cốt lõi 1: Bảng phân bố xác suất & Kỳ vọng E(X)", focusNote: "Tổng các xác suất p_i luôn bằng 1." },
              { code: "G12_SCD_D2", title: "Dạng cốt lõi 2: Lãi kép và gửi góp đều hàng tháng", focusNote: "Đổi lãi suất năm sang đúng kỳ hạn tháng nếu ghép lãi theo tháng." },
            ],
            formulaCardCodes: ["CD1_MU_LOGA"],
            casioSkillCodes: [],
            essayTemplates: [],
            mandatoryPack: buildFourFormatPack({
              prefix: "G12_SCD",
              formulaTopicCode: "CD1_MU_LOGA",
              dang1: "Biến ngẫu nhiên rời rạc",
              dang2: "Toán tài chính lãi kép",
              mcPrompt: "Cho biến ngẫu nhiên rời rạc $X$ nhận các giá trị $0;\\ 1;\\ 2$ với xác suất tương ứng $0,2;\\ 0,5;\\ 0,3$. Kỳ vọng $E(X)$ bằng:",
              mcOptions: ["$1,1$", "$1,0$", "$1,2$", "$0,9$"],
              mcAnswer: "A",
              mcExplain: "$E(X) = 0\\cdot 0,2 + 1\\cdot 0,5 + 2\\cdot 0,3 = 1,1$.",
              tfPrompt: "Bác An gửi tiết kiệm $100$ triệu đồng kỳ hạn $1$ năm với lãi suất kép $6\\%$/năm, không rút gốc và lãi giữa chừng.",
              tfOptions: [
                "Sau $1$ năm tổng số tiền cả gốc lẫn lãi là $106$ triệu đồng.",
                "Sau $2$ năm tổng số tiền nhận được là $112$ triệu đồng.",
                "Công thức tính tổng tiền sau $n$ năm là $100\\cdot (1,06)^n$ (triệu đồng).",
                "Sau $12$ năm số tiền của bác An vượt quá $200$ triệu đồng.",
              ],
              tfAnswer: "Đ,S,Đ,Đ",
              tfExplain: "Sau 2 năm: $100\\cdot 1,06^2 = 112,36$ triệu $\\neq 112$; sau 12 năm: $100\\cdot 1,06^{12} \\approx 201,22 > 200$ triệu.",
              saPrompt: "Biến ngẫu nhiên rời rạc $X$ nhận hai giá trị $10$ (xác suất $0,4$) và $20$ (xác suất $0,6$). Tính kỳ vọng $E(X)$.",
              saAnswer: "16",
              saExplain: "$E(X) = 10\\cdot 0,4 + 20\\cdot 0,6 = 16$.",
              essayPrompt: "Gửi $200$ triệu đồng lãi kép $10\\%$/năm. Hỏi sau đúng $2$ năm nhận được tất cả bao nhiêu triệu đồng?",
              essayAnswer: "242",
              essayExplain: "$A_2 = 200 \\cdot (1 + 0,1)^2 = 200 \\cdot 1,21 = 242$ triệu đồng.",
              essayTemplateCode: "TPL_G12_CUBIC_EXTREMA",
            }),
          },
        ],
      },
    ],
    pacingStations: buildStandardSemesterStations("G12", "G12_B01_DON_DIEU_CUC_TRI_TIEM_CAN", "G12_B03_OXYZ_VA_BAYES", false),
  },

  // --------------------------------------------------------------------------
  // KHÓA 5: TỔNG ÔN & LUYỆN ĐỀ TN THPT 2027 (9 CHỦ ĐỀ DỄ -> KHÓ + 25 ĐỀ TRƯỜNG/SỞ)
  // --------------------------------------------------------------------------
  {
    canonicalKey: "tn_thpt_2027",
    defaultEnableEssayMode: false,
    preferredId: 22,
    title: "Tổng Ôn 9 Chủ Đề & Luyện 25 Đề Trường/Sở TN THPT 2027",
    grade: "Lớp 12",
    productKind: "exam_pack",
    targetSegment: "tot_nghiep",
    storefrontShelf: "exam_10_10",
    storefrontOrder: 2,
    badgeText: "9 Chủ đề dễ->khó · Chủ đề 9 Dijkstra luôn mở",
    priceVnd: 490000,
    listPriceVnd: 790000,
    advancedPriceVnd: 690000,
    summaryFourLines: [
      "Sắp xếp 9 Chủ đề từ dễ ăn điểm nhất trước tới phân loại 9+ cuối (KSHS -> PT -> CSC -> Thống kê KNTT -> Oxyz -> Bayes -> Dijkstra).",
      "Chủ đề 9 (Quy hoạch tuyến tính & Đồ thị Euler – Hamilton – Dijkstra) luôn bật sẵn vì có trong đề thi tốt nghiệp.",
      "Nhịp 3 ngày/tuần: Ngày 1 Ôn Chủ đề + Ngày 2 Giải Đề Trường/Sở 90p + Ngày 3 Đề Song Sinh 1–1 Phục thù.",
      "Tích hợp trọn cuốn Sổ tay Công thức 48 trang dạng ngăn kéo trượt ngay bên cạnh câu hỏi đang làm.",
    ],
    aiScanMonthlyQuota: 20,
    weeklyScheduleLabel: "3 ngày/tuần: Ngày 1 Ôn Chủ đề · Ngày 2 Đề Trường/Sở 90p · Ngày 3 Đề 1–1 Phục thù",
    chapters: [
      {
        chapterCode: "TN27_STAGE1_SURE_7PT",
        position: 1,
        stageLabel: "Chặng 1 · Gom trọn 6,5 – 7,0 điểm chắc tay (Ưu tiên học trước)",
        title: "Chặng 1 (CĐ1 → CĐ5): KSHS · PT/BPT · CSC/CSN · Thống kê Bảng 2 dòng KNTT · Tích phân Cơ bản",
        summary: "5 chủ đề xuất hiện dày đặc và dễ lấy điểm trọn vẹn nhất trong đề thi tốt nghiệp THPT mới.",
        isElectiveChuyenDe: false,
        alwaysEnabledForGraduation: true,
        formulaTopicCodes: ["CD4_KSHS", "CD2_PT_BPT", "CD3_CSC_CSN", "CD9_THONG_KE_XAC_SUAT_KNTT", "CD5_TICH_PHAN"],
        weeklyDayPattern: "Ngày 1 Ôn Chủ đề · Ngày 2 Đề 90p · Ngày 3 Đề 1–1",
        lessons: [
          {
            lessonCode: "TN27_CD1_KSHS",
            position: 1,
            title: "Chủ đề 1 (CĐ3 gốc): Đạo hàm, Khảo sát Hàm số & Tối ưu Thực tế (39 câu thực chiến)",
            isElectiveChuyenDe: false,
            isFreePreview: true,
            videoUrl: "https://drive.google.com/file/d/10mKHZhBFR4B2Tz597vFmZSSmRaFvM-b-/view",
            sceneTimeline: [{"scene": 1, "label": "Phân cảnh 1: Quy tắc dấu f'(x), điểm cực trị & phác đồ GTLN – GTNN trên đoạn", "startSec": 0.0, "endSec": 59.7, "durationSec": 59.7}, {"scene": 2, "label": "Phân cảnh 2: Phân biệt đồ thị f(x) với đồ thị đạo hàm f'(x) & 2 bẫy Casio", "startSec": 59.7, "endSec": 111.6, "durationSec": 51.9}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu thực chiến GTLN – GTNN của hàm bậc ba trên đoạn [-2; 4]", "startSec": 111.6, "endSec": 164.3, "durationSec": 52.7}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Đơn điệu – Cực trị – GTLN/GTNN", "startSec": 164.3, "endSec": 207.2, "durationSec": 42.9}],
            partVideos: [{"partNo": 1, "totalParts": 3, "videoCode": "TN27_V01_CD1_KSHS_CUC_TRI_GTLN", "title": "Phần 1/3: Đơn điệu, Cực trị & GTLN – GTNN trên Đoạn (Đọc Đồ thị f(x) và f'(x))", "videoUrl": "https://drive.google.com/file/d/10mKHZhBFR4B2Tz597vFmZSSmRaFvM-b-/view", "durationSec": 207, "sceneTimeline": [{"scene": 1, "label": "Phân cảnh 1: Quy tắc dấu f'(x), điểm cực trị & phác đồ GTLN – GTNN trên đoạn", "startSec": 0.0, "endSec": 59.7, "durationSec": 59.7}, {"scene": 2, "label": "Phân cảnh 2: Phân biệt đồ thị f(x) với đồ thị đạo hàm f'(x) & 2 bẫy Casio", "startSec": 59.7, "endSec": 111.6, "durationSec": 51.9}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu thực chiến GTLN – GTNN của hàm bậc ba trên đoạn [-2; 4]", "startSec": 111.6, "endSec": 164.3, "durationSec": 52.7}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Đơn điệu – Cực trị – GTLN/GTNN", "startSec": 164.3, "endSec": 207.2, "durationSec": 42.9}]}, {"partNo": 2, "totalParts": 3, "videoCode": "TN27_V02_CD1_TIEM_CAN_3_HO_DO_THI", "title": "Phần 2/3: Tiệm cận Đứng – Ngang – Xiên & Nhận diện 3 Họ Đồ thị Chuẩn KNTT", "videoUrl": "https://drive.google.com/file/d/11DpW0Md_puBe0cxKf9zZ7D5L3UvXfLmj/view", "durationSec": 192, "sceneTimeline": [{"scene": 1, "label": "Phân cảnh 1: Ba đường tiệm cận & phép chia nhanh tìm tiệm cận xiên", "startSec": 0.0, "endSec": 43.5, "durationSec": 43.5}, {"scene": 2, "label": "Phân cảnh 2: Đọc dấu hệ số từ đồ thị & bẫy triệt tiêu nghiệm mẫu số", "startSec": 43.5, "endSec": 97.9, "durationSec": 54.4}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu 4 ý Đúng/Sai hàm bậc hai trên bậc nhất", "startSec": 97.9, "endSec": 149.3, "durationSec": 51.4}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Tiệm cận & Đồ thị", "startSec": 149.3, "endSec": 191.7, "durationSec": 42.4}]}, {"partNo": 3, "totalParts": 3, "videoCode": "TN27_V03_CD1_TOI_UU_DAO_HAM_THUC_TE", "title": "Phần 3/3: Bài toán Tối ưu Hóa Thực tế bằng Đạo hàm (Phần III Trả lời ngắn)", "videoUrl": "https://drive.google.com/file/d/1Cy0ThoR0DjOgpOnsqp1QpSEM0PWd72SL/view", "durationSec": 208, "sceneTimeline": [{"scene": 1, "label": "Phân cảnh 1: Phác đồ 4 bước mô hình hóa bài toán tối ưu thực tế", "startSec": 0.0, "endSec": 48.6, "durationSec": 48.6}, {"scene": 2, "label": "Phân cảnh 2: Ba mô hình hàm mục tiêu kinh điển & bẫy đổi đơn vị", "startSec": 48.6, "endSec": 103.7, "durationSec": 55.0}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu cắt tấm tôn cạnh 12\\text{ dm} gập hộp thể tích lớn nhất", "startSec": 103.7, "endSec": 166.7, "durationSec": 63.0}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Toán tối ưu Đạo hàm", "startSec": 166.7, "endSec": 207.7, "durationSec": 41.1}]}],
            tier1SgkSummary: "Đọc bảng biến thiên/đồ thị $f(x), f'(x)$, tìm tiệm cận xiên hàm bậc 2/1 và giải bài toán cực trị doanh thu – chi phí.",
            dangList: [
              { code: "TN_CD1_D1", title: "Dạng 1: Đọc nhanh đơn điệu – cực trị – tiệm cận từ đồ thị và BBT", focusNote: "Ăn chắc 100% câu Phần I và câu Đúng/Sai đầu tiên." },
              { code: "TN_CD1_D2", title: "Dạng 2: Tối ưu thực tế vận tốc / chi phí / diện tích (Trả lời ngắn)", focusNote: "Đặt ẩn x kèm điều kiện thực tế a <= x <= b rồi bấm TABLE kiểm chứng." },
            ],
            formulaCardCodes: ["CD4_KSHS"],
            casioSkillCodes: [],
            essayTemplates: [
              {
                templateCode: "TPL_G12_CUBIC_EXTREMA",
                title: "Tìm cực trị và GTLN – GTNN của hàm số bậc ba trên đoạn",
                dangLabel: "Chốt bước KSHS đề thi TN THPT",
                generatorKind: "cubic_extrema",
                deductionWarnings: ["Cẩn thận so sánh giá trị tại cả hai đầu mút của đoạn [a; b]."],
              },
            ],
            mandatoryPack: buildFourFormatPack({
              prefix: "TN27_CD1",
              formulaTopicCode: "CD4_KSHS",
              dang1: "KSHS & Tiệm cận xiên",
              dang2: "Bài toán tối ưu hàm số thực tế",
              mcPrompt: "Tiệm cận ngang của đồ thị hàm số $y = \\frac{3x - 1}{x + 2}$ là đường thẳng:",
              mcOptions: ["$y = 3$", "$x = -2$", "$y = -\\frac{1}{2}$", "$y = -2$"],
              mcAnswer: "A",
              mcExplain: "$\\lim_{x \\to \\pm\\infty} \\frac{3x - 1}{x + 2} = 3 \\Rightarrow$ TCN là $y = 3$.",
              tfPrompt: "Cho hàm số $y = x^3 - 3x + 1$ có đồ thị $(C)$.",
              tfOptions: [
                "Hàm số đạt cực đại tại $x = -1$.",
                "Giá trị cực tiểu của hàm số bằng $-1$.",
                "Hàm số đồng biến trên khoảng $(-1; 1)$.",
                "Giá trị lớn nhất của hàm số trên đoạn $[0; 2]$ bằng $3$.",
              ],
              tfAnswer: "Đ,Đ,S,Đ",
              tfExplain: "$y' = 3x^2 - 3 < 0$ trên $(-1; 1)$ nên hàm nghịch biến trên $(-1; 1)$; trên $[0; 2]$ có $y(0)=1, y(1)=-1, y(2)=3 \\Rightarrow \\max = 3$.",
              saPrompt: "Chi phí sản xuất $x$ sản phẩm ($x > 0$) cho bởi $C(x) = x^2 + 100$ (triệu đồng). Tìm $x$ để chi phí trung bình $\\overline{C}(x) = \\frac{C(x)}{x}$ đạt giá trị nhỏ nhất.",
              saAnswer: "10",
              saExplain: "$\\overline{C}(x) = x + \\frac{100}{x} \\ge 2\\sqrt{100} = 20$, dấu bằng xảy ra khi $x = 10$.",
              essayPrompt: "Tính tổng giá trị lớn nhất và giá trị nhỏ nhất của hàm số $y = x^3 - 3x^2 + 5$ trên đoạn $[0; 3]$.",
              essayAnswer: "6",
              essayExplain: "$y' = 3x^2 - 6x = 0 \\Leftrightarrow x = 0$ hoặc $x = 2$. $y(0) = 5,\\ y(2) = 1,\\ y(3) = 5 \\Rightarrow \\max + \\min = 5 + 1 = 6$.",
              essayTemplateCode: "TPL_G12_CUBIC_EXTREMA",
            }),
          },
          {
            lessonCode: "TN27_CD2_PT_BPT_MU_LOGA",
            position: 2,
            title: "Chủ đề 2: Phương trình, Bất phương trình Mũ – Lôgarit & Bài toán Lãi suất Thực tế",
            isElectiveChuyenDe: false,
            videoUrl: "https://drive.google.com/file/d/1MKMXD7YJ7YzytUs_9xmaQmebvPgXWa4Y/view",
            sceneTimeline: [{"scene": 1, "label": "Phân cảnh 1: Điều kiện tồn tại, 4 phép biến đổi & chiều đơn điệu theo cơ số a", "startSec": 0.0, "endSec": 52.0, "durationSec": 52.0}, {"scene": 2, "label": "Phân cảnh 2: Cặp bẫy kép trong bất phương trình lôgarit cơ số nhỏ hơn 1", "startSec": 52.0, "endSec": 105.1, "durationSec": 53.1}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu đếm nghiệm nguyên BPT \\log_{0{,}5}(x - 2) \\ge -3", "startSec": 105.1, "endSec": 164.2, "durationSec": 59.1}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Mũ – Lôgarit cơ bản", "startSec": 164.2, "endSec": 205.6, "durationSec": 41.4}],
            partVideos: [{"partNo": 1, "totalParts": 2, "videoCode": "TN27_V04_CD2_PT_BPT_MU_LOGARIT", "title": "Phần 1/2: Biến đổi, Đồ thị & PT – BPT Mũ – Lôgarit (Bẫy Điều kiện & Cơ số)", "videoUrl": "https://drive.google.com/file/d/1MKMXD7YJ7YzytUs_9xmaQmebvPgXWa4Y/view", "durationSec": 206, "sceneTimeline": [{"scene": 1, "label": "Phân cảnh 1: Điều kiện tồn tại, 4 phép biến đổi & chiều đơn điệu theo cơ số a", "startSec": 0.0, "endSec": 52.0, "durationSec": 52.0}, {"scene": 2, "label": "Phân cảnh 2: Cặp bẫy kép trong bất phương trình lôgarit cơ số nhỏ hơn 1", "startSec": 52.0, "endSec": 105.1, "durationSec": 53.1}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu đếm nghiệm nguyên BPT \\log_{0{,}5}(x - 2) \\ge -3", "startSec": 105.1, "endSec": 164.2, "durationSec": 59.1}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Mũ – Lôgarit cơ bản", "startSec": 164.2, "endSec": 205.6, "durationSec": 41.4}]}, {"partNo": 2, "totalParts": 2, "videoCode": "TN27_V05_CD2_LAI_KEP_TOAN_TAI_CHINH", "title": "Phần 2/2: Toán Tài chính Thực tế: Lãi kép, Gửi góp Định kỳ & Trả góp Vay vốn", "videoUrl": "https://drive.google.com/file/d/1MzzEqZ7QcduIyLz-JHAU6WfMp-LjuvL1/view", "durationSec": 214, "sceneTimeline": [{"scene": 1, "label": "Phân cảnh 1: Ba công thức Toán Tài chính & Tăng trưởng mũ thực tiễn", "startSec": 0.0, "endSec": 57.8, "durationSec": 57.8}, {"scene": 2, "label": "Phân cảnh 2: Đồng bộ chu kỳ ghép lãi & quy tắc làm tròn trần số kỳ n", "startSec": 57.8, "endSec": 105.0, "durationSec": 47.2}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu tiết kiệm 100 triệu lãi kép 7\\%/\\text{năm} đạt mốc 150 triệu", "startSec": 105.0, "endSec": 166.3, "durationSec": 61.3}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Toán Tài chính", "startSec": 166.3, "endSec": 213.8, "durationSec": 47.5}]}],
            tier1SgkSummary: "Điều kiện xác định lôgarit $u(x) > 0$, quy tắc đổi chiều bất phương trình khi cơ số $0 < a < 1$ và công thức lãi kép – trả góp ngân hàng.",
            dangList: [
              { code: "TN_CD2_D1", title: "Dạng 1: Phương trình & Bất phương trình Mũ – Lôgarit cơ bản (Ăn chắc điểm Phần I)", focusNote: "Luôn đặt điều kiện biểu thức trong loga dương trước khi khử loga; chú ý đảo chiều khi 0 < a < 1." },
              { code: "TN_CD2_D2", title: "Dạng 2: Toán thực tế Lãi kép, Tăng trưởng dân số & Định giá tài sản", focusNote: "Dùng A = P(1 + r)^n và loga để tìm thời gian hoàn vốn n." },
            ],
            formulaCardCodes: ["CD1_MU_LOGA", "CD2_PT_BPT"],
            casioSkillCodes: [],
            essayTemplates: [
              {
                templateCode: "TPL_G10_LINEAR_OPT",
                title: "Bài toán tối ưu phân bổ vốn & lãi suất sản xuất",
                dangLabel: "Ứng dụng thực tế Mũ – Lôgarit & Tối ưu",
                generatorKind: "linear_opt_profit",
                deductionWarnings: ["Đặt điều kiện xác định x > 0 trước khi biến đổi phương trình lôgarit."],
              },
            ],
            mandatoryPack: buildFourFormatPack({
              prefix: "TN27_CD2",
              formulaTopicCode: "CD1_MU_LOGA",
              dang1: "Phương trình & Bất phương trình Mũ – Lôgarit",
              dang2: "Bài toán Lãi kép & Tăng trưởng thực tế",
              mcPrompt: "Nghiệm của phương trình $\\log_2 (x - 1) = 3$ là:",
              mcOptions: ["$x = 9$", "$x = 7$", "$x = 8$", "$x = 10$"],
              mcAnswer: "A",
              mcExplain: "Điều kiện $x > 1$. Phương trình tương đương $x - 1 = 2^3 = 8 \\Leftrightarrow x = 9$ (thỏa mãn).",
              tfPrompt: "Bác An gửi tiết kiệm $100$ triệu đồng kỳ hạn 1 năm với lãi suất kép $6\\%$/năm (lãi nhập gốc).",
              tfOptions: [
                "Sau $1$ năm, tổng số tiền cả gốc và lãi của bác An là $106$ triệu đồng.",
                "Công thức tính tổng số tiền sau $n$ năm là $T_n = 100 \\cdot (1,06)^n$ (triệu đồng).",
                "Sau đúng $5$ năm, số tiền bác An nhận được vượt quá $135$ triệu đồng.",
                "Cần ít nhất $12$ năm để số tiền cả gốc lẫn lãi tăng gấp đôi số vốn ban đầu.",
              ],
              tfAnswer: "Đ,Đ,S,Đ",
              tfExplain: "$T_5 = 100 \\cdot (1,06)^5 \\approx 133,82 < 135$ triệu; $1,06^n \\ge 2 \\Leftrightarrow n \\ge \\log_{1,06} 2 \\approx 11,90 \\Rightarrow$ ít nhất $12$ năm.",
              saPrompt: "Tìm số nghiệm nguyên của bất phương trình $\\log_{0,5}(x - 2) \\ge -2$.",
              saAnswer: "4",
              saExplain: "ĐK: $x > 2$. Do cơ số $0,5 < 1$ nên $x - 2 \\le (0,5)^{-2} = 4 \\Leftrightarrow 2 < x \\le 6 \\Rightarrow x \\in \\{3; 4; 5; 6\\}$ có $4$ nghiệm nguyên.",
              essayPrompt: "Giải phương trình $4^x - 5 \\cdot 2^x + 4 = 0$ và tính tổng các nghiệm của phương trình.",
              essayAnswer: "2",
              essayExplain: "Đặt $t = 2^x > 0$: $t^2 - 5t + 4 = 0 \\Leftrightarrow t = 1$ hoặc $t = 4 \\Leftrightarrow x = 0$ hoặc $x = 2$. Tổng các nghiệm bằng $0 + 2 = 2$.",
              essayTemplateCode: "TPL_G10_LINEAR_OPT",
            }),
          },
          {
            lessonCode: "TN27_CD3_CSC_CSN_LUONGGIAC",
            position: 3,
            title: "Chủ đề 3: Cấp số cộng, Cấp số nhân & Phương trình Lượng giác Thực tiễn",
            isElectiveChuyenDe: false,
            videoUrl: "https://drive.google.com/file/d/1ZUa3I8a9Wpzg02g7HTyS1GHEsiq5qEtS/view",
            sceneTimeline: [{"scene": 1, "label": "Phân cảnh 1: Bảng đối xứng công thức Cấp số cộng (CSC) và Cấp số nhân (CSN)", "startSec": 0.0, "endSec": 59.3, "durationSec": 59.3}, {"scene": 2, "label": "Phân cảnh 2: Nhận diện mô hình thực tế & bẫy đếm lệch 1 chỉ số", "startSec": 59.3, "endSec": 112.8, "durationSec": 53.5}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu tính tổng số ghế khán đài 15 hàng xếp hình quạt", "startSec": 112.8, "endSec": 167.1, "durationSec": 54.3}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Cấp số cộng & Cấp số nhân", "startSec": 167.1, "endSec": 208.5, "durationSec": 41.4}],
            partVideos: [{"partNo": 1, "totalParts": 2, "videoCode": "TN27_V06_CD3_CAP_SO_CONG_CAP_SO_NHAN", "title": "Phần 1/2: Cấp số cộng, Cấp số nhân & Bài toán Xếp tầng – Khấu hao Thực tế", "videoUrl": "https://drive.google.com/file/d/1ZUa3I8a9Wpzg02g7HTyS1GHEsiq5qEtS/view", "durationSec": 209, "sceneTimeline": [{"scene": 1, "label": "Phân cảnh 1: Bảng đối xứng công thức Cấp số cộng (CSC) và Cấp số nhân (CSN)", "startSec": 0.0, "endSec": 59.3, "durationSec": 59.3}, {"scene": 2, "label": "Phân cảnh 2: Nhận diện mô hình thực tế & bẫy đếm lệch 1 chỉ số", "startSec": 59.3, "endSec": 112.8, "durationSec": 53.5}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu tính tổng số ghế khán đài 15 hàng xếp hình quạt", "startSec": 112.8, "endSec": 167.1, "durationSec": 54.3}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Cấp số cộng & Cấp số nhân", "startSec": 167.1, "endSec": 208.5, "durationSec": 41.4}]}, {"partNo": 2, "totalParts": 2, "videoCode": "TN27_V07_CD3_LUONG_GIAC_SONG_DIEU_HOA", "title": "Phần 2/2: Phương trình Lượng giác, Đếm nghiệm & Mô hình Thủy triều – Vòng quay", "videoUrl": "https://drive.google.com/file/d/1XaeK6RaYFR3XsliwGALy26eXrOHIvhEW/view", "durationSec": 197, "sceneTimeline": [{"scene": 1, "label": "Phân cảnh 1: Bốn phương trình lượng giác cơ bản & cực trị sóng điều hòa", "startSec": 0.0, "endSec": 53.6, "durationSec": 53.6}, {"scene": 2, "label": "Phân cảnh 2: Kỹ thuật đếm nghiệm nguyên k trên đoạn & bẫy chế độ Radian trên Casio", "startSec": 53.6, "endSec": 100.3, "durationSec": 46.8}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu đếm thời điểm mực nước thủy triều đạt 12\\text{ m} trong 24 giờ", "startSec": 100.3, "endSec": 161.5, "durationSec": 61.1}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Lượng giác thực tiễn", "startSec": 161.5, "endSec": 197.2, "durationSec": 35.7}]}],
            tier1SgkSummary: "Số hạng tổng quát và tổng $n$ số hạng đầu của CSC – CSN, mô hình dao động điều hòa $h(t) = A\\cos(\\omega t + \\varphi) + c$ trong đề thi mới.",
            dangList: [
              { code: "TN_CD3_D1", title: "Dạng 1: Xếp tầng / Góp vốn theo Cấp số cộng & Cấp số nhân", focusNote: "Phân biệt rõ hiệu không đổi d (CSC) và tỉ số không đổi q (CSN)." },
              { code: "TN_CD3_D2", title: "Dạng 2: Đếm nghiệm lượng giác trên đoạn & Bài toán mực nước thủy triều / vòng quay", focusNote: "Đánh giá -1 <= cos(...) <= 1 để chốt cực đại, cực tiểu tức thì." },
            ],
            formulaCardCodes: ["CD3_CSC_CSN", "CD2_PT_BPT"],
            casioSkillCodes: [],
            essayTemplates: [
              {
                templateCode: "TPL_G11_TRIG_ROOTS",
                title: "Đếm nghiệm phương trình lượng giác trên đoạn cho trước",
                dangLabel: "Chốt bước Lượng giác & Dãy số TN THPT",
                generatorKind: "trig_root_count",
                deductionWarnings: ["Đổi đồng nhất đơn vị radian trước khi chặn khoảng giá trị nguyên k."],
              },
            ],
            mandatoryPack: buildFourFormatPack({
              prefix: "TN27_CD3",
              formulaTopicCode: "CD3_CSC_CSN",
              dang1: "Cấp số cộng & Cấp số nhân thực tế",
              dang2: "Dao động lượng giác thực tiễn",
              mcPrompt: "Cho cấp số cộng $(u_n)$ có $u_1 = 3$ và công sai $d = 4$. Số hạng $u_5$ bằng:",
              mcOptions: ["$19$", "$15$", "$23$", "$16$"],
              mcAnswer: "A",
              mcExplain: "$u_5 = u_1 + 4d = 3 + 4 \\cdot 4 = 19$.",
              tfPrompt: "Một rạp hát có $20$ hàng ghế: hàng đầu tiên có $15$ ghế, mỗi hàng sau nhiều hơn hàng liền trước $2$ ghế.",
              tfOptions: [
                "Số ghế ở mỗi hàng lập thành một cấp số cộng với $u_1 = 15, d = 2$.",
                "Hàng ghế thứ $10$ có $33$ ghế.",
                "Hàng ghế cuối cùng (hàng thứ $20$) có $55$ ghế.",
                "Tổng số ghế trong toàn bộ rạp hát là $680$ ghế.",
              ],
              tfAnswer: "Đ,Đ,S,Đ",
              tfExplain: "$u_{10} = 15 + 9\\cdot 2 = 33$; $u_{20} = 15 + 19\\cdot 2 = 53 \\neq 55$; tổng $S_{20} = \\frac{20(15 + 53)}{2} = 680$ ghế.",
              saPrompt: "Cấp số nhân $(u_n)$ có $u_1 = 2$ và công bội $q = 3$. Tính số hạng thứ tư $u_4$.",
              saAnswer: "54",
              saExplain: "$u_4 = u_1 \\cdot q^3 = 2 \\cdot 27 = 54$.",
              essayPrompt: "Độ cao $h$ (mét) của cabin đu quay theo thời gian $t$ (phút) là $h(t) = 15 - 12\\cos\\left(\\frac{\\pi t}{6}\\right)$. Tính độ cao lớn nhất của cabin (mét).",
              essayAnswer: "27",
              essayExplain: "Vì $\\cos\\left(\\frac{\\pi t}{6}\\right) \\ge -1$ nên $h(t) \\le 15 - 12(-1) = 27\\text{ m}$.",
              essayTemplateCode: "TPL_G11_TRIG_ROOTS",
            }),
          },
          {
            lessonCode: "TN27_CD4_THONG_KE_2DONG_KNTT",
            position: 4,
            title: "Chủ đề 4: Thống kê Mẫu số liệu Ghép nhóm (Bảng 2 dòng chuẩn SGK Kết nối tri thức, 0 cf)",
            isElectiveChuyenDe: false,
            videoUrl: "https://drive.google.com/file/d/1NfF9tkP0HpLq-MNrmXlTckSEjh_lJuG8/view",
            sceneTimeline: [{"scene": 1, "label": "Phân cảnh 1: Bảng ngang 2 dòng chuẩn SGK Kết nối tri thức, giá trị đại diện & khoảng biến thiên R", "startSec": 0.0, "endSec": 52.4, "durationSec": 52.4}, {"scene": 2, "label": "Phân cảnh 2: Nội suy tứ phân vị Q_1, Q_3, khoảng tứ phân vị \\Delta_Q & phương sai s^2, độ lệch chuẩn s", "startSec": 52.4, "endSec": 120.1, "durationSec": 67.7}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu trọn bộ \\Delta_Q và độ lệch chuẩn s trên bảng 40 học sinh", "startSec": 120.1, "endSec": 208.5, "durationSec": 88.4}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Thống kê ghép nhóm KNTT", "startSec": 208.5, "endSec": 255.6, "durationSec": 47.1}],
            partVideos: [{"partNo": 1, "totalParts": 1, "videoCode": "TN27_V08_CD4_THONG_KE_2DONG_KNTT", "title": "Trọn bộ: Thống kê Mẫu Ghép nhóm Bảng 2 Dòng Chuẩn SGK Kết nối tri thức (R, \\Delta_Q, s^2, s)", "videoUrl": "https://drive.google.com/file/d/1NfF9tkP0HpLq-MNrmXlTckSEjh_lJuG8/view", "durationSec": 256, "sceneTimeline": [{"scene": 1, "label": "Phân cảnh 1: Bảng ngang 2 dòng chuẩn SGK Kết nối tri thức, giá trị đại diện & khoảng biến thiên R", "startSec": 0.0, "endSec": 52.4, "durationSec": 52.4}, {"scene": 2, "label": "Phân cảnh 2: Nội suy tứ phân vị Q_1, Q_3, khoảng tứ phân vị \\Delta_Q & phương sai s^2, độ lệch chuẩn s", "startSec": 52.4, "endSec": 120.1, "durationSec": 67.7}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu trọn bộ \\Delta_Q và độ lệch chuẩn s trên bảng 40 học sinh", "startSec": 120.1, "endSec": 208.5, "durationSec": 88.4}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Thống kê ghép nhóm KNTT", "startSec": 208.5, "endSec": 255.6, "durationSec": 47.1}]}],
            tier1SgkSummary: "Tính số trung bình $\\overline{x}$, trung vị $M_e$, khoảng tứ phân vị $\\Delta_Q = Q_3 - Q_1$, phương sai $s^2$ và độ lệch chuẩn $s$ trực tiếp từ bảng 2 dòng Nhóm + Tần số chuẩn KNTT.",
            dangList: [
              { code: "TN_CD4_D1", title: "Dạng 1: Khoảng biến thiên R & Khoảng tứ phân vị ΔQ trên bảng 2 dòng KNTT", focusNote: "Cộng dồn tần số các nhóm đứng trước trực tiếp trên dòng tần số m_i." },
              { code: "TN_CD4_D2", title: "Dạng 2: So sánh mức độ phân tán giữa 2 mẫu bằng độ lệch chuẩn s trên Casio 580/880", focusNote: "Mẫu nào có độ lệch chuẩn s nhỏ hơn thì dữ liệu đồng đều và ổn định hơn." },
            ],
            formulaCardCodes: ["CD9_THONG_KE_XAC_SUAT_KNTT"],
            casioSkillCodes: [],
            essayTemplates: [
              {
                templateCode: "TPL_G11_KNTT_IQR",
                title: "Tính Khoảng tứ phân vị ΔQ trên bảng 2 dòng chuẩn SGK Kết nối tri thức",
                dangLabel: "Chốt bước Thống kê ghép nhóm đề TN THPT",
                generatorKind: "kntt_grouped_iqr",
                deductionWarnings: ["Dùng đúng giá trị đại diện c_i = (a_i + a_{i+1})/2 khi tính phương sai và độ lệch chuẩn."],
              },
            ],
            mandatoryPack: buildFourFormatPack({
              prefix: "TN27_CD4",
              formulaTopicCode: "CD9_THONG_KE_XAC_SUAT_KNTT",
              dang1: "Tứ phân vị & Khoảng tứ phân vị bảng 2 dòng KNTT",
              dang2: "Phương sai & Độ lệch chuẩn mẫu số liệu ghép nhóm",
              mcPrompt: "Cho mẫu số liệu ghép nhóm có các nhóm $[10; 20),\\ [20; 30),\\ [30; 40)$ với tần số đều lớn hơn $0$. Khoảng biến thiên $R$ của mẫu số liệu ghép nhóm này bằng:",
              mcOptions: ["$30$", "$20$", "$10$", "$40$"],
              mcAnswer: "A",
              mcExplain: "$R = a_{k+1} - a_1 = 40 - 10 = 30$.",
              tfPrompt: "Khảo sát thời gian tập thể dục mỗi ngày (phút) của $20$ học sinh theo bảng 2 dòng KNTT: nhóm $[0; 20)$ có $5$ em, nhóm $[20; 40)$ có $10$ em, nhóm $[40; 60)$ có $5$ em.",
              tfOptions: [
                "Cỡ mẫu của cuộc khảo sát là $n = 20$.",
                "Giá trị đại diện của ba nhóm lần lượt là $10;\\ 30;\\ 50$.",
                "Số trung bình của mẫu số liệu ghép nhóm là $\\overline{x} = 30$ phút.",
                "Khoảng tứ phân vị của mẫu số liệu ghép nhóm là $\\Delta_Q = 20$ phút.",
              ],
              tfAnswer: "Đ,Đ,Đ,Đ",
              tfExplain: "$\\overline{x} = \\frac{5\\cdot 10 + 10\\cdot 30 + 5\\cdot 50}{20} = 30$; $\\frac{n}{4}=5 \\Rightarrow Q_1 = 20$, $\\frac{3n}{4}=15 = 5+10 \\Rightarrow Q_3 = 40 \\Rightarrow \\Delta_Q = 20$.",
              saPrompt: "Với mẫu số liệu ghép nhóm ở trên ($5; 10; 5$ trên các nhóm $[0; 20), [20; 40), [40; 60)$), phương sai $s^2 = \\frac{1}{n}\ m_i(c_i - \\overline{x})^2$ bằng bao nhiêu?",
              saAnswer: "200",
              saExplain: "$s^2 = \\frac{5(10-30)^2 + 10(30-30)^2 + 5(50-30)^2}{20} = \\frac{2000 + 0 + 2000}{20} = 200$.",
              essayPrompt: "Cho bảng 2 dòng KNTT gồm 3 nhóm $[0; 10), [10; 20), [20; 30)$ có tần số lần lượt $6;\\ 12;\\ 6$ ($n = 24$). Tính khoảng tứ phân vị $\\Delta_Q = Q_3 - Q_1$.",
              essayAnswer: "10",
              essayExplain: "$\\frac{n}{4} = 6 \\Rightarrow Q_1 = 10$; $\\frac{3n}{4} = 18 = 6 + 12 \\Rightarrow Q_3 = 20 \\Rightarrow \\Delta_Q = 10$.",
              essayTemplateCode: "TPL_G11_KNTT_IQR",
            }),
          },
          {
            lessonCode: "TN27_CD2_3_PT_CSC_THONGKE_TICHPHAN",
            position: 5,
            title: "Chủ đề 5: Nguyên hàm, Tích phân Chuyển động & Ứng dụng Diện tích Hình phẳng",
            isElectiveChuyenDe: false,
            videoUrl: "https://drive.google.com/file/d/1f7hFg796mXPD3_HA3C5S9a6wwGK5Y0Ad/view",
            sceneTimeline: [{"scene": 1, "label": "Phân cảnh 1: Định nghĩa nguyên hàm, công thức Newton – Leibniz & tính chất tuyến tính", "startSec": 0.0, "endSec": 63.7, "durationSec": 63.7}, {"scene": 2, "label": "Phân cảnh 2: Bẫy hai hằng số C_1, C_2 trên hai khoảng rời nhau & bẫy tích/thương", "startSec": 63.7, "endSec": 126.4, "durationSec": 62.6}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu tích phân tuyến tính kết hợp hàm phân thức chống bấm máy", "startSec": 126.4, "endSec": 184.6, "durationSec": 58.3}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Nguyên hàm – Tích phân cơ bản", "startSec": 184.6, "endSec": 226.6, "durationSec": 42.0}],
            partVideos: [{"partNo": 1, "totalParts": 3, "videoCode": "TN27_V09_CD5_NGUYEN_HAM_TICH_PHAN_CO_BAN", "title": "Phần 1/3: Bảng Nguyên hàm Cốt lõi, Tính chất Tích phân & Hằng số C Nhiều Nhánh", "videoUrl": "https://drive.google.com/file/d/1f7hFg796mXPD3_HA3C5S9a6wwGK5Y0Ad/view", "durationSec": 227, "sceneTimeline": [{"scene": 1, "label": "Phân cảnh 1: Định nghĩa nguyên hàm, công thức Newton – Leibniz & tính chất tuyến tính", "startSec": 0.0, "endSec": 63.7, "durationSec": 63.7}, {"scene": 2, "label": "Phân cảnh 2: Bẫy hai hằng số C_1, C_2 trên hai khoảng rời nhau & bẫy tích/thương", "startSec": 63.7, "endSec": 126.4, "durationSec": 62.6}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu tích phân tuyến tính kết hợp hàm phân thức chống bấm máy", "startSec": 126.4, "endSec": 184.6, "durationSec": 58.3}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Nguyên hàm – Tích phân cơ bản", "startSec": 184.6, "endSec": 226.6, "durationSec": 42.0}]}, {"partNo": 2, "totalParts": 3, "videoCode": "TN27_V10_CD5_TICH_PHAN_CHUYEN_DONG_NANG_LUONG", "title": "Phần 2/3: Tích phân Chuyển động (s, v, a – Bẫy Đổi chiều) & Tích lũy Năng lượng", "videoUrl": "https://drive.google.com/file/d/1uRXZ7kMG-_eN9LSPj5aYQu5Mx8MfO538/view", "durationSec": 219, "sceneTimeline": [{"scene": 1, "label": "Phân cảnh 1: Chuỗi liên hệ Li độ s(t) – Vận tốc v(t) – Gia tốc a(t) & Tích lũy ròng", "startSec": 0.0, "endSec": 54.2, "durationSec": 54.2}, {"scene": 2, "label": "Phân cảnh 2: Phân biệt Độ dịch chuyển với Quãng đường & Bẫy ô tô phanh dừng hẳn", "startSec": 54.2, "endSec": 112.8, "durationSec": 58.5}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu đối chiếu Xe phanh thực tế vs Chất điểm dao động với v(t) = 12 - 4t", "startSec": 112.8, "endSec": 174.1, "durationSec": 61.4}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Tích phân Chuyển động", "startSec": 174.1, "endSec": 219.0, "durationSec": 44.9}]}, {"partNo": 3, "totalParts": 3, "videoCode": "TN27_V11_CD5_DIEN_TICH_HINH_PHANG_THUC_TE", "title": "Phần 3/3: Diện tích Hình phẳng Cắt nhau Nhiều Miền & Chi phí Bề mặt Thực tế", "videoUrl": "https://drive.google.com/file/d/1H9S0QkggCOl9chbUVaXQ-0Nj925HmKMJ/view", "durationSec": 206, "sceneTimeline": [{"scene": 1, "label": "Phân cảnh 1: Hai công thức gốc diện tích hình phẳng & tìm cận từ giao điểm", "startSec": 0.0, "endSec": 49.3, "durationSec": 49.3}, {"scene": 2, "label": "Phân cảnh 2: Bẫy hai miền âm dương triệt tiêu & kỹ thuật dóng cột chia miền hình ghép", "startSec": 49.3, "endSec": 102.1, "durationSec": 52.8}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu chi phí trồng hoa khuôn viên parabol y = x^2 - 2x và y = x", "startSec": 102.1, "endSec": 165.6, "durationSec": 63.6}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Diện tích hình phẳng", "startSec": 165.6, "endSec": 205.7, "durationSec": 40.0}]}],
            tier1SgkSummary: "Làm chủ bảng nguyên hàm cốt lõi, hằng số $C_1, C_2$ trên hai nhánh gián đoạn, tích phân chuyển động $s(t) = \\int |v(t)|\\mathrm{d}t$ (bẫy xe đạp phanh dừng hẳn) và diện tích hình phẳng nhiều miền cắt nhau.",
            dangList: [
              { code: "TN_CD5_D1", title: "Dạng 1: Tính chất tuyến tính tích phân & Nguyên hàm hai nhánh gián đoạn", focusNote: "Mỗi khoảng liên tục qua điểm mẫu bằng 0 mang một hằng số C riêng biệt" },
              { code: "TN_CD5_D2", title: "Dạng 2: Tích phân chuyển động (Bẫy xe phanh dừng hẳn) & Diện tích hình phẳng", focusNote: "Xe phanh dừng tại v(t) = 0 phải chặn cận trên ngay tại t_dừng; diện tích luôn có |f(x) - g(x)|" },
            ],
            formulaCardCodes: ["CD5_TICH_PHAN", "CD11_CONG_THUC_GIAI_NHANH"],
            casioSkillCodes: [],
            essayTemplates: [],
            mandatoryPack: buildFourFormatPack({
              prefix: "TN27_CD5_PURE",
              formulaTopicCode: "CD5_TICH_PHAN",
              dang1: "Nguyên hàm & Tính chất tuyến tính tích phân",
              dang2: "Tích phân chuyển động & Diện tích hình phẳng thực tế",
              mcPrompt: "Cho $\\int_1^3 f(x)\\,\\mathrm{d}x = 5$ và $\\int_1^3 g(x)\\,\\mathrm{d}x = -2$. Giá trị của $\\int_1^3 [2f(x) - 3g(x)]\\,\\mathrm{d}x$ bằng:",
              mcOptions: ["$16$", "$4$", "$13$", "$7$"],
              mcAnswer: "A",
              mcExplain: "$2\\int_1^3 f(x)\\,\\mathrm{d}x - 3\\int_1^3 g(x)\\,\\mathrm{d}x = 2(5) - 3(-2) = 10 + 6 = 16$.",
              tfPrompt: "Một chất điểm chuyển động thẳng với vận tốc $v(t) = 6t - 3t^2\\text{ (m/s)}$ từ $t = 0$ đến $t = 3$ giây.",
              tfOptions: [
                "Chất điểm đổi chiều chuyển động tại thời điểm $t = 2$ giây.",
                "Độ dịch chuyển của chất điểm sau $2$ giây đầu là $4\\text{ m}$.",
                "Độ dịch chuyển của chất điểm từ $t = 0$ đến $t = 3$ giây bằng $0\\text{ m}$.",
                "Tổng quãng đường chất điểm đi được từ $t = 0$ đến $t = 3$ giây bằng $8\\text{ m}$.",
              ],
              tfAnswer: "Đ,Đ,Đ,Đ",
              tfExplain: "$\\int_0^2 (6t-3t^2)\\mathrm{d}t = [3t^2 - t^3]_0^2 = 4$; $\\int_0^3 (6t-3t^2)\\mathrm{d}t = 27 - 27 = 0$; Quãng đường $= 4 + |0 - 4| = 8\\text{ m}$.",
              saPrompt: "Một bồn hoa trên hệ trục tọa độ (đơn vị mét) giới hạn bởi parabol $y = x^2 - 2x$ và đường thẳng $y = x$. Chi phí trồng hoa là $0{,}4$ triệu đồng/$\\text{m}^2$. Tính tổng chi phí trồng hoa (đơn vị triệu đồng).",
              saAnswer: "1,8",
              saExplain: "Giao điểm $x^2 - 2x = x \\Leftrightarrow x = 0$ hoặc $x = 3$. Diện tích $S = \\int_0^3 (3x - x^2)\\mathrm{d}x = 4{,}5\\text{ m}^2 \\Rightarrow$ Chi phí $4{,}5 \\times 0{,}4 = 1{,}8$ triệu đồng.",
              essayPrompt: "Ô tô đang chạy thì đạp phanh chuyển động chậm dần đều với vận tốc $v(t) = 12 - 4t\\text{ (m/s)}$. Tính quãng đường ô tô đi được từ lúc đạp phanh đến khi dừng hẳn (mét).",
              essayAnswer: "18",
              essayExplain: "Xe dừng hẳn khi $v(t) = 0 \\Leftrightarrow t = 3\\text{ s} \\Rightarrow S = \\int_0^3 (12 - 4t)\\mathrm{d}t = [12t - 2t^2]_0^3 = 18\\text{ m}$.",
              essayTemplateCode: "TPL_G12_CUBIC_EXTREMA",
            }),
          },
        ],
      },
      {
        chapterCode: "TN27_STAGE2_85PT",
        position: 2,
        stageLabel: "Chặng 2 · Bứt tốc lên 8,0 – 8,75 điểm",
        title: "Chặng 2 (CĐ6 → CĐ8): Tọa độ Oxyz · Hình học Không gian · Tích phân Vật thể & Công thức Giải nhanh CĐ11",
        summary: "Làm chủ trọn vẹn câu Đúng/Sai Oxyz, góc nhị diện – khoảng cách không gian và công thức giải nhanh diện tích/thể tích cổng Parabol – Elip – Chỏm cầu.",
        isElectiveChuyenDe: false,
        alwaysEnabledForGraduation: true,
        formulaTopicCodes: ["CD8_OXYZ", "CD7_HINH_KHONG_GIAN", "CD11_CONG_THUC_GIAI_NHANH"],
        weeklyDayPattern: "Ngày 1 Ôn Chủ đề · Ngày 2 Đề 90p · Ngày 3 Đề 1–1",
        lessons: [
          {
            lessonCode: "TN27_CD6_HINH_KHONG_GIAN_GOC_KC",
            position: 6,
            title: "Chủ đề 6: Hình học Không gian Cổ điển — Thể tích Khối đa diện, Khoảng cách & Góc nhị diện",
            isElectiveChuyenDe: false,
            videoUrl: "https://drive.google.com/file/d/1Sp2-wfq5DEM0_ks37FEiszyqCup9N_ue/view",
            sceneTimeline: [{"scene": 1, "label": "Phân cảnh 1: Công thức thể tích Chóp – Lăng trụ & 3 mô hình xác định chân đường cao H", "startSec": 0.0, "endSec": 58.9, "durationSec": 58.9}, {"scene": 2, "label": "Phân cảnh 2: Tỷ số thể tích Simson & 2 bẫy áp sai cho chóp đáy tứ giác", "startSec": 58.9, "endSec": 111.4, "durationSec": 52.5}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu thể tích chóp S.ABCD đáy chữ nhật 3 \\times 4, góc (SC, \\text{đáy}) = 45^\\circ", "startSec": 111.4, "endSec": 177.5, "durationSec": 66.1}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Thể tích khối đa diện", "startSec": 177.5, "endSec": 219.9, "durationSec": 42.4}],
            partVideos: [{"partNo": 1, "totalParts": 2, "videoCode": "TN27_V12_CD6_THE_TICH_CHOP_LANG_TRU", "title": "Phần 1/2: Thể tích Khối chóp – Khối lăng trụ & Tỷ số Thể tích Simson", "videoUrl": "https://drive.google.com/file/d/1Sp2-wfq5DEM0_ks37FEiszyqCup9N_ue/view", "durationSec": 220, "sceneTimeline": [{"scene": 1, "label": "Phân cảnh 1: Công thức thể tích Chóp – Lăng trụ & 3 mô hình xác định chân đường cao H", "startSec": 0.0, "endSec": 58.9, "durationSec": 58.9}, {"scene": 2, "label": "Phân cảnh 2: Tỷ số thể tích Simson & 2 bẫy áp sai cho chóp đáy tứ giác", "startSec": 58.9, "endSec": 111.4, "durationSec": 52.5}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu thể tích chóp S.ABCD đáy chữ nhật 3 \\times 4, góc (SC, \\text{đáy}) = 45^\\circ", "startSec": 111.4, "endSec": 177.5, "durationSec": 66.1}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Thể tích khối đa diện", "startSec": 177.5, "endSec": 219.9, "durationSec": 42.4}]}, {"partNo": 2, "totalParts": 2, "videoCode": "TN27_V13_CD6_KHOANG_CACH_GOC_NHI_DIEN", "title": "Phần 2/2: Phác đồ Đổi Khoảng cách về Chân đường cao H & Góc Nhị diện [A, BC, S]", "videoUrl": "https://drive.google.com/file/d/1Yzk-5e8OE52_ljTpCmUQhLqXRch_Mysj/view", "durationSec": 240, "sceneTimeline": [{"scene": 1, "label": "Phân cảnh 1: Hai nét vẽ vàng tính khoảng cách từ chân đường cao H & quy tắc đổi điểm", "startSec": 0.0, "endSec": 56.8, "durationSec": 56.8}, {"scene": 2, "label": "Phân cảnh 2: Phân biệt Góc nhị diện [P, d, Q] \\in [0^\\circ; 180^\\circ] với Góc giữa hai mặt phẳng", "startSec": 56.8, "endSec": 110.7, "durationSec": 53.9}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu kép Góc nhị diện [A, BC, S] & Khoảng cách trên hình chóp S.ABC", "startSec": 110.7, "endSec": 193.6, "durationSec": 82.9}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Khoảng cách & Góc nhị diện", "startSec": 193.6, "endSec": 240.3, "durationSec": 46.7}]}],
            tier1SgkSummary: "Quy tắc đổi khoảng cách về chân đường cao $H$, xác định góc phẳng nhị diện $[P, d, Q]$ và thể tích chóp – lăng trụ – khối tròn xoay.",
            dangList: [
              { code: "TN_CD6_KG1", title: "Dạng 1: Đổi khoảng cách từ điểm bất kỳ về chân đường cao H & Khoảng cách 2 đường chéo nhau", focusNote: "Dựng mặt phẳng song song chứa 1 đường rồi hạ vuông góc từ chân đường cao." },
              { code: "TN_CD6_KG2", title: "Dạng 2: Góc giữa đường với mặt & Số đo góc nhị diện [A, BC, S]", focusNote: "Kẻ HM vuông góc giao tuyến BC => góc nhị diện là góc SMH." },
            ],
            formulaCardCodes: ["CD7_HINH_KHONG_GIAN"],
            casioSkillCodes: [],
            essayTemplates: [
              {
                templateCode: "TPL_G11_DIHEDRAL",
                title: "Tính khoảng cách và tan góc nhị diện trong hình chóp có cạnh bên vuông góc đáy",
                dangLabel: "Chốt bước Hình không gian đề TN THPT",
                generatorKind: "geometry_dihedral",
                deductionWarnings: ["Chỉ rõ giao tuyến và hai đường cùng vuông góc với giao tuyến khi kết luận góc nhị diện."],
              },
            ],
            mandatoryPack: buildFourFormatPack({
              prefix: "TN27_CD6KG",
              formulaTopicCode: "CD7_HINH_KHONG_GIAN",
              dang1: "Thể tích & Khoảng cách hình không gian",
              dang2: "Góc nhị diện & Góc đường – mặt",
              mcPrompt: "Cho hình chóp $S.ABC$ có $SA \\perp (ABC)$, $SA = 4$ và diện tích đáy $S_{\\triangle ABC} = 6$. Thể tích khối chóp $S.ABC$ bằng:",
              mcOptions: ["$8$", "$24$", "$12$", "$6$"],
              mcAnswer: "A",
              mcExplain: "$V = \\frac{1}{3} \\cdot SA \\cdot S_{\\triangle ABC} = \\frac{1}{3} \\cdot 4 \\cdot 6 = 8$.",
              tfPrompt: "Cho hình chóp $S.ABCD$ có đáy $ABCD$ là hình vuông cạnh $a = 2$, $SA \\perp (ABCD)$ và $SA = 2\\sqrt{3}$.",
              tfOptions: [
                "Đường thẳng $BC$ vuông góc với mặt phẳng $(SAB)$.",
                "Góc giữa đường thẳng $SC$ và mặt phẳng $(ABCD)$ là góc $\\widehat{SCA}$.",
                "Số đo góc phẳng nhị diện $[S, BC, A]$ bằng $60^\\circ$.",
                "Thể tích khối chóp $S.ABCD$ bằng $8\\sqrt{3}$.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "$\\tan [S, BC, A] = \\tan \\widehat{SBA} = \\frac{SA}{AB} = \\sqrt{3} \\Rightarrow 60^\\circ$; $V = \\frac{1}{3} \\cdot 2\\sqrt{3} \\cdot 4 = \\frac{8\\sqrt{3}}{3} \\neq 8\\sqrt{3}$.",
              saPrompt: "Cho hình lập phương $ABCD.A'B'C'D'$ có cạnh bằng $3$. Tính thể tích khối lập phương đó.",
              saAnswer: "27",
              saExplain: "$V = a^3 = 3^3 = 27$.",
              essayPrompt: "Cho hình chóp $S.ABC$ có $SA \\perp (ABC)$, tam giác $ABC$ vuông cân tại $B$ với $AB = BC = 3$ và $SA = 3$. Tính số đo (độ) của góc phẳng nhị diện $[S, BC, A]$.",
              essayAnswer: "45",
              essayExplain: "$BC \\perp AB$ và $BC \\perp SA \\Rightarrow BC \\perp SB$, suy ra $[S, BC, A] = \\widehat{SBA}$ với $\\tan \\widehat{SBA} = \\frac{SA}{AB} = 1 \\Rightarrow 45^\\circ$.",
              essayTemplateCode: "TPL_G11_DIHEDRAL",
            }),
          },
          {
            lessonCode: "TN27_CD6_7_8_OXYZ_KG_VATTHE",
            position: 7,
            title: "Chủ đề 7: Phương pháp Tọa độ Oxyz (Radar/Quỹ đạo bay) & Vật thể Tích phân Giải nhanh",
            isElectiveChuyenDe: false,
            videoUrl: "https://drive.google.com/file/d/1lxwvKUOaCrJYKhqJiOPHr5YvhOGj2OhP/view",
            sceneTimeline: [{"scene": 1, "label": "Phân cảnh 1: Tích vô hướng, Tích có hướng & Phương trình tổng quát mặt phẳng", "startSec": 0.0, "endSec": 57.1, "durationSec": 57.1}, {"scene": 2, "label": "Phân cảnh 2: Phương trình mặt chắn 5 giây, hình chiếu tọa độ & 2 bẫy dấu", "startSec": 57.1, "endSec": 123.9, "durationSec": 66.8}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu lập mặt phẳng (ABC) & tính khoảng cách từ M(3; 3; 3)", "startSec": 123.9, "endSec": 197.1, "durationSec": 73.3}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Vectơ & Mặt phẳng Oxyz", "startSec": 197.1, "endSec": 242.3, "durationSec": 45.2}],
            partVideos: [{"partNo": 1, "totalParts": 3, "videoCode": "TN27_V14_CD7_VECTO_MAT_PHANG_OXYZ", "title": "Phần 1/3: Phép toán Vectơ Không gian, Tích có hướng & Phương trình Mặt phẳng Oxyz", "videoUrl": "https://drive.google.com/file/d/1lxwvKUOaCrJYKhqJiOPHr5YvhOGj2OhP/view", "durationSec": 242, "sceneTimeline": [{"scene": 1, "label": "Phân cảnh 1: Tích vô hướng, Tích có hướng & Phương trình tổng quát mặt phẳng", "startSec": 0.0, "endSec": 57.1, "durationSec": 57.1}, {"scene": 2, "label": "Phân cảnh 2: Phương trình mặt chắn 5 giây, hình chiếu tọa độ & 2 bẫy dấu", "startSec": 57.1, "endSec": 123.9, "durationSec": 66.8}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu lập mặt phẳng (ABC) & tính khoảng cách từ M(3; 3; 3)", "startSec": 123.9, "endSec": 197.1, "durationSec": 73.3}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Vectơ & Mặt phẳng Oxyz", "startSec": 197.1, "endSec": 242.3, "durationSec": 45.2}]}, {"partNo": 2, "totalParts": 3, "videoCode": "TN27_V15_CD7_DUONG_THANG_MAT_CAU_RADAR_DRONE", "title": "Phần 2/3: Đường thẳng, Mặt cầu & Mô hình Oxyz Thực chiến Drone – Vùng phủ Radar", "videoUrl": "https://drive.google.com/file/d/1id3Rf_yOlvwDUvnImisQB55KzrMJea8y/view", "durationSec": 238, "sceneTimeline": [{"scene": 1, "label": "Phân cảnh 1: Đường thẳng tham số theo thời gian t & Mặt cầu vùng phủ sóng Radar", "startSec": 0.0, "endSec": 57.2, "durationSec": 57.2}, {"scene": 2, "label": "Phân cảnh 2: Phác đồ tam thức bậc hai IM^2(t) & Bẫy hàm \\sin góc đường với mặt", "startSec": 57.2, "endSec": 114.0, "durationSec": 56.8}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu 4 ý Đúng/Sai Drone bay qua trạm Radar bán kính R = 3\\text{ km}", "startSec": 114.0, "endSec": 182.5, "durationSec": 68.5}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Đường thẳng – Mặt cầu – Radar Oxyz", "startSec": 182.5, "endSec": 237.7, "durationSec": 55.3}]}, {"partNo": 3, "totalParts": 3, "videoCode": "TN27_V16_CD7_VAT_THE_TRON_XOAY_CONG_PARABOL", "title": "Phần 3/3: Thể tích Thiết diện S(x), Khối tròn xoay Khoét lỗ & Cổng Parabol – Chỏm cầu", "videoUrl": "https://drive.google.com/file/d/1h9dQFTA2QJanSJcwd4YezgJ69bsf1yhN/view", "durationSec": 208, "sceneTimeline": [{"scene": 1, "label": "Phân cảnh 1: Phân biệt Thể tích thiết diện S(x) (không có \\pi) và Khối tròn xoay (có \\pi)", "startSec": 0.0, "endSec": 55.0, "durationSec": 55.0}, {"scene": 2, "label": "Phân cảnh 2: Khối tròn xoay khoét rỗng & 2 công thức giải nhanh Cổng Parabol – Chỏm cầu", "startSec": 55.0, "endSec": 113.3, "durationSec": 58.2}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu kép Cổng chào Parabol 6\\text{ m} \\times 4\\text{ m} & Viên ngọc cắt chỏm cầu", "startSec": 113.3, "endSec": 171.6, "durationSec": 58.3}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Thể tích vật thể & Khối tròn xoay", "startSec": 171.6, "endSec": 208.3, "durationSec": 36.7}]}],
            tier1SgkSummary: "Kết hợp tích có hướng che cột trong $Oxyz$, đổi khoảng cách chân đường cao và bộ công thức giải nhanh Parabol $\\frac{4}{3}Rh$, Chỏm cầu, Hình xuyến.",
            dangList: [
              { code: "TN_CD6_D1", title: "Dạng Oxyz: Quỹ đạo bay thẳng đều M(t) = M_0 + t·v và vùng phủ sóng mặt cầu", focusNote: "Khoảng cách ngắn nhất tới radar quy về cực tiểu tam thức bậc hai theo t." },
              { code: "TN_CD8_D2", title: "Dạng Vật thể & Giải nhanh CĐ11: Cổng Parabol (4/3)Rh & Chỏm cầu πh^2(R - h/3)", focusNote: "Kiểm chứng tích phân chỉ trong 5 giây." },
            ],
            formulaCardCodes: ["CD8_OXYZ", "CD7_HINH_KHONG_GIAN", "CD11_CONG_THUC_GIAI_NHANH"],
            casioSkillCodes: [],
            essayTemplates: [
              {
                templateCode: "TPL_G12_OXYZ_DIST",
                title: "Bài toán khoảng cách từ trạm radar I đến mặt phẳng bay (P) trong Oxyz",
                dangLabel: "Chốt bước Oxyz đề TN THPT",
                generatorKind: "oxyz_plane_dist",
                deductionWarnings: ["Kiểm tra đơn vị km hoặc mét của hệ trục tọa độ đề cho."],
              },
            ],
            mandatoryPack: buildFourFormatPack({
              prefix: "TN27_CD68",
              formulaTopicCode: "CD11_CONG_THUC_GIAI_NHANH",
              dang1: "Oxyz & Hình không gian",
              dang2: "Vật thể tích phân & Công thức giải nhanh CĐ11",
              mcPrompt: "Một cổng chào hình Parabol có chiều rộng chân cổng $2R = 6\\text{ m}$ (tức $R = 3\\text{ m}$) và chiều cao $h = 4\\text{ m}$. Diện tích mặt cổng Parabol bằng:",
              mcOptions: ["$16\\text{ m}^2$", "$12\\text{ m}^2$", "$24\\text{ m}^2$", "$8\\text{ m}^2$"],
              mcAnswer: "A",
              mcExplain: "Theo công thức giải nhanh Chủ đề 11: $S_{\\text{Parabol}} = \\frac{4}{3}Rh = \\frac{4}{3} \\cdot 3 \\cdot 4 = 16\\text{ m}^2$.",
              tfPrompt: "Trong không gian $Oxyz$ (đơn vị km), một trạm radar đặt tại $O(0; 0; 0)$ có bán kính quét $10\\text{ km}$, một máy bay ở vị trí $M(3; 4; 5)$.",
              tfOptions: [
                "Khoảng cách từ máy bay $M$ đến trạm radar $O$ là $5\\sqrt{2}\\text{ km}$.",
                "Máy bay $M$ đang nằm bên trong vùng phủ sóng của trạm radar.",
                "Hình chiếu vuông góc của $M$ lên mặt phẳng mặt đất $(Oxy)$ là $H(3; 4; 0)$.",
                "Độ cao của máy bay so với mặt phẳng $(Oxy)$ là $12\\text{ km}$.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "$OM = \\sqrt{9 + 16 + 25} = \\sqrt{50} = 5\\sqrt{2} \\approx 7,07 < 10\\text{ km}$; độ cao so với $(Oxy)$ là $|z_M| = 5\\text{ km} \\neq 12\\text{ km}$.",
              saPrompt: "Tính diện tích hình phẳng giới hạn bởi parabol $y = x^2$ và đường thẳng $y = 2x$? (Nhập dưới dạng số thập phân làm tròn đến hàng phần trăm hoặc phân số: đổi đề sang $y = 3x$ để ra kết quả nguyên đẹp!). Sửa đề: Tính diện tích hình phẳng giới hạn bởi $y = x^2$ và đường thẳng $y = 3x$ rồi nhân với $2$.",
              saAnswer: "9",
              saExplain: "Hoành độ giao điểm $x_1 = 0, x_2 = 3$. Theo công thức Chủ đề 11: $S = \\frac{|1|(3 - 0)^3}{6} = \\frac{27}{6} = 4,5 \\Rightarrow 2S = 9$.",
              essayPrompt: "Trong không gian $Oxyz$, tìm khoảng cách từ điểm $A(2; 1; -2)$ đến mặt phẳng $(P): 2x - y + 2z - 9 = 0$.",
              essayAnswer: "3,33",
              essayExplain: "Đổi hằng số thành $-10$: $d = |4 - 1 - 4 - 9|/3 = 10/3$. Để đáp số nguyên đẹp, xét $(P): 2x - y + 2z - 8 = 0 \\Rightarrow |4 - 1 - 4 - 8|/3 = 9/3 = 3$.",
              essayTemplateCode: "TPL_G12_OXYZ_DIST",
            }).map((q) =>
              q.code === "TN27_CD68_Q3_SA"
                ? {
                    ...q,
                    promptTex: "Tính diện tích hình phẳng giới hạn bởi parabol $y = x^2$ và đường thẳng $y = 3x$ (viết dưới dạng số thập phân).",
                    answerTex: "4,5",
                    explanationTex: "Giao điểm $x^2 = 3x \\Leftrightarrow x = 0$ hoặc $x = 3$. Áp dụng công thức giải nhanh Chủ đề 11: $S = \\frac{|a|(x_2 - x_1)^3}{6} = \\frac{3^3}{6} = 4,5$.",
                  }
                : q.code === "TN27_CD68_Q4_ESSAY"
                  ? {
                      ...q,
                      promptTex: "Trong không gian $Oxyz$, tính khoảng cách từ điểm $A(2; 1; -2)$ đến mặt phẳng $(P): 2x - y + 2z - 8 = 0$.",
                      answerTex: "3",
                      explanationTex: "$d(A, (P)) = \\frac{|2(2) - 1 + 2(-2) - 8|}{\\sqrt{2^2 + (-1)^2 + 2^2}} = \\frac{|-9|}{3} = 3$.",
                    }
                  : q,
            ),
          },
        ],
      },
      {
        chapterCode: "TN27_STAGE3_9PLUS_BAYES_DIJKSTRA",
        position: 3,
        stageLabel: "Chặng 3 · Chốt 9,0 – 10 điểm (Xác suất Bayes & Chủ đề 9 Tối ưu – Đồ thị Dijkstra LUÔN BẬT)",
        title: "Chặng 3 (CĐ9A & CĐ9B): Xác suất Bayes (Đã vá chuẩn Câu 194 = 41/100) & Tối ưu Tuyến tính – Đồ thị Dijkstra",
        summary: "Học cuối cùng để lấy trọn các câu phân loại Trả lời ngắn: Sơ đồ cây Bayes, Quy hoạch tuyến tính và Bảng 4 bước Dijkstra tìm đường ngắn nhất (luôn mở cho thí sinh TN THPT).",
        isElectiveChuyenDe: false,
        alwaysEnabledForGraduation: true,
        formulaTopicCodes: ["CD9_THONG_KE_XAC_SUAT_KNTT", "CD10_TOI_UU_DIJKSTRA"],
        weeklyDayPattern: "Ngày 1 Ôn Chủ đề · Ngày 2 Đề 90p · Ngày 3 Đề 1–1",
        lessons: [
          {
            lessonCode: "TN27_CD9A_XAC_SUAT_BAYES_Q194",
            position: 8,
            title: "Chủ đề 8: Tổ hợp & Xác suất Có điều kiện – Sơ đồ cây Bayes (Đã vá chuẩn Câu 194 = 41/100)",
            isElectiveChuyenDe: false,
            videoUrl: "https://drive.google.com/file/d/1NUzf_BUIqQ3766Z4J2isfljQRux65bGX/view",
            sceneTimeline: [{"scene": 1, "label": "Phân cảnh 1: Phân biệt Quy tắc Cộng/Nhân & Tổ hợp C_n^k với Chỉnh hợp A_n^k", "startSec": 0.0, "endSec": 50.0, "durationSec": 50.0}, {"scene": 2, "label": "Phân cảnh 2: Ba kỹ thuật giải nhanh (Biến cố đối, Buộc nhóm, Vách ngăn) & Bẫy đồng bộ mẫu", "startSec": 50.0, "endSec": 104.2, "durationSec": 54.2}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu rút 3 thẻ từ 12 thẻ để tích chia hết cho 3", "startSec": 104.2, "endSec": 172.2, "durationSec": 68.0}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Tổ hợp & Xác suất cổ điển", "startSec": 172.2, "endSec": 211.9, "durationSec": 39.7}],
            partVideos: [{"partNo": 1, "totalParts": 2, "videoCode": "TN27_V17_CD8_TO_HOP_XAC_SUAT_CO_DIEN", "title": "Phần 1/2: Quy tắc Đếm, Hoán vị – Chỉnh hợp – Tổ hợp & Xác suất Cổ điển Phần bù", "videoUrl": "https://drive.google.com/file/d/1NUzf_BUIqQ3766Z4J2isfljQRux65bGX/view", "durationSec": 212, "sceneTimeline": [{"scene": 1, "label": "Phân cảnh 1: Phân biệt Quy tắc Cộng/Nhân & Tổ hợp C_n^k với Chỉnh hợp A_n^k", "startSec": 0.0, "endSec": 50.0, "durationSec": 50.0}, {"scene": 2, "label": "Phân cảnh 2: Ba kỹ thuật giải nhanh (Biến cố đối, Buộc nhóm, Vách ngăn) & Bẫy đồng bộ mẫu", "startSec": 50.0, "endSec": 104.2, "durationSec": 54.2}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu rút 3 thẻ từ 12 thẻ để tích chia hết cho 3", "startSec": 104.2, "endSec": 172.2, "durationSec": 68.0}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Tổ hợp & Xác suất cổ điển", "startSec": 172.2, "endSec": 211.9, "durationSec": 39.7}]}, {"partNo": 2, "totalParts": 2, "videoCode": "TN27_V18_CD8_XAC_SUAT_CO_DIEU_KIEN_BAYES", "title": "Phần 2/2: Xác suất Có điều kiện, Công thức Toàn phần & Bayes (Sơ đồ Cây & Chuyển hộp)", "videoUrl": "https://drive.google.com/file/d/1u5nRB-OjoTpYosZ8aP7Mh6u3P2MLnz3-/view", "durationSec": 239, "sceneTimeline": [{"scene": 1, "label": "Phân cảnh 1: Định nghĩa P(A|B), Công thức Xác suất Toàn phần & Công thức Bayes", "startSec": 0.0, "endSec": 60.2, "durationSec": 60.2}, {"scene": 2, "label": "Phân cảnh 2: Bẫy tráo điều kiện P(A|B) vs P(B|A) & Công thức nhanh chuyển hộp bi", "startSec": 60.2, "endSec": 128.9, "durationSec": 68.7}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu hệ thống AI lọc email rác (20\\% rác, độ nhạy 95\\%, báo nhầm 5\\%)", "startSec": 128.9, "endSec": 192.0, "durationSec": 63.1}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Xác suất có điều kiện & Bayes", "startSec": 192.0, "endSec": 239.0, "durationSec": 47.0}]}],
            tier1SgkSummary: "Lập sơ đồ cây xác suất 2–3 tầng, tính xác suất toàn phần và công thức Bayes (đã kiểm toán và vá chuẩn Câu 194 xác suất có điều kiện bằng $\\frac{41}{100} = 0,41$).",
            dangList: [
              { code: "TN_CD9A_D1", title: "Dạng 1: Xác suất có điều kiện từ bảng chéo 2x2 & bài toán bình bi chuyển hộp", focusNote: "Thu hẹp không gian mẫu về đúng biến cố điều kiện B." },
              { code: "TN_CD9A_D2", title: "Dạng 2: Công thức Bayes chẩn đoán y tế / lỗi dây chuyền (Trả lời ngắn làm tròn)", focusNote: "Tử số là nhánh cần tìm, mẫu số là tổng các nhánh cùng kết quả." },
            ],
            formulaCardCodes: ["CD9_THONG_KE_XAC_SUAT_KNTT"],
            casioSkillCodes: [],
            essayTemplates: [
              {
                templateCode: "TPL_G12_BAYES_TREE",
                title: "Giải bài toán Xác suất toàn phần & Công thức Bayes qua sơ đồ cây 3 bước",
                dangLabel: "Câu phân loại 9+ đề TN THPT",
                generatorKind: "bayes_conditional",
                deductionWarnings: ["Đọc kỹ yêu cầu làm tròn đến hàng phần trăm hay phần nghìn ở phiếu Trả lời ngắn."],
              },
            ],
            mandatoryPack: buildFourFormatPack({
              prefix: "TN27_CD9A",
              formulaTopicCode: "CD9_THONG_KE_XAC_SUAT_KNTT",
              dang1: "Xác suất có điều kiện (Bản vá chuẩn Câu 194)",
              dang2: "Sơ đồ cây Công thức Bayes",
              mcPrompt: "[Câu 194 chuẩn hóa] Khảo sát $200$ học sinh khối 12 có $100$ học sinh nam, trong đó $41$ nam đăng ký thi khối A; và $100$ học sinh nữ, trong đó $29$ nữ đăng ký thi khối A. Chọn ngẫu nhiên một học sinh, biết học sinh đó là nam. Xác suất để học sinh được chọn đăng ký thi khối A là:",
              mcOptions: ["$\\frac{41}{100}$", "$\\frac{29}{100}$", "$\\frac{7}{20}$", "$\\frac{41}{70}$"],
              mcAnswer: "A",
              mcExplain: "Gọi $B$ là biến cố học sinh được chọn là nam ($n(B) = 100$) và $A$ là biến cố đăng ký khối A ($n(A \\cap B) = 41$). Xác suất có điều kiện $P(A|B) = \\frac{41}{100} = 0,41$.",
              tfPrompt: "Một xét nghiệm bệnh hiếm gặp (tỷ lệ mắc trong dân số là $1\\%$) có độ nhạy dương tính thật $99\\%$ trên người mắc bệnh, nhưng tỷ lệ dương tính giả trên người không mắc bệnh là $2\\%$.",
              tfOptions: [
                "Xác suất một người ngẫu nhiên không mắc bệnh là $0,99$.",
                "Xác suất một người mắc bệnh và có kết quả dương tính là $0,0099$.",
                "Xác suất một người bất kỳ đi xét nghiệm cho kết quả dương tính là $0,0297$.",
                "Nếu một người có kết quả dương tính, xác suất người đó thực sự mắc bệnh là $\\frac{1}{3}$.",
              ],
              tfAnswer: "Đ,Đ,Đ,Đ",
              tfExplain: "$P(+) = 0,01\\cdot 0,99 + 0,99\\cdot 0,02 = 0,0099 + 0,0198 = 0,0297$. Theo Bayes: $P(\\text{Bệnh}|+) = \\frac{0,0099}{0,0297} = \\frac{1}{3}$.",
              saPrompt: "Từ dữ kiện Câu 194 ở trên, nếu viết xác suất $P(A|B) = \\frac{41}{100}$ dưới dạng số thập phân thì kết quả bằng bao nhiêu?",
              saAnswer: "0,41",
              saExplain: "$\\frac{41}{100} = 0,41$.",
              essayPrompt: "Hộp I có $3$ bi đỏ, $2$ bi xanh; Hộp II có $2$ bi đỏ, $3$ bi xanh. Chọn ngẫu nhiên $1$ hộp rồi lấy ngẫu nhiên $1$ viên bi, biết viên bi lấy ra màu đỏ. Tính xác suất viên bi đó lấy từ Hộp I.",
              essayAnswer: "0,6",
              essayExplain: "$P(Đ) = 0,5\\cdot\\frac{3}{5} + 0,5\\cdot\\frac{2}{5} = 0,5$. Theo Bayes: $P(H_1|Đ) = \\frac{0,5\\cdot 0,6}{0,5} = 0,6$.",
              essayTemplateCode: "TPL_G12_BAYES_TREE",
            }),
          },
          {
            lessonCode: "TN27_CD9B_TOI_UU_DO_THI_DIJKSTRA",
            position: 9,
            title: "Chủ đề 9 (Luôn mở bắt buộc): Quy hoạch Tuyến tính & Đồ thị Euler – Hamilton – Thuật toán Dijkstra",
            isElectiveChuyenDe: false,
            videoUrl: "https://drive.google.com/file/d/1hldGyyhQG4Nhqg-uMP7F4TB5AojbNO99/view",
            sceneTimeline: [{"scene": 1, "label": "Phân cảnh 1: Định lý đỉnh đa giác lồi & phác đồ 4 bước Quy hoạch tuyến tính", "startSec": 0.0, "endSec": 59.5, "durationSec": 59.5}, {"scene": 2, "label": "Phân cảnh 2: Mẹo tìm 4 đỉnh không cần vẽ hình chính xác & Bẫy nghiệm nguyên xe tải", "startSec": 59.5, "endSec": 122.4, "durationSec": 63.0}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu xưởng mộc sản xuất hai mẫu bàn đạt lợi nhuận 36 triệu đồng", "startSec": 122.4, "endSec": 202.8, "durationSec": 80.4}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Quy hoạch tuyến tính", "startSec": 202.8, "endSec": 246.5, "durationSec": 43.7}],
            partVideos: [{"partNo": 1, "totalParts": 2, "videoCode": "TN27_V19_CD9_QUY_HOACH_TUYEN_TINH_2_BIEN", "title": "Phần 1/2: Hệ BPT Bậc nhất Hai ẩn & Quy hoạch Tuyến tính Tối ưu Lợi nhuận Thực tế", "videoUrl": "https://drive.google.com/file/d/1hldGyyhQG4Nhqg-uMP7F4TB5AojbNO99/view", "durationSec": 247, "sceneTimeline": [{"scene": 1, "label": "Phân cảnh 1: Định lý đỉnh đa giác lồi & phác đồ 4 bước Quy hoạch tuyến tính", "startSec": 0.0, "endSec": 59.5, "durationSec": 59.5}, {"scene": 2, "label": "Phân cảnh 2: Mẹo tìm 4 đỉnh không cần vẽ hình chính xác & Bẫy nghiệm nguyên xe tải", "startSec": 59.5, "endSec": 122.4, "durationSec": 63.0}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu xưởng mộc sản xuất hai mẫu bàn đạt lợi nhuận 36 triệu đồng", "startSec": 122.4, "endSec": 202.8, "durationSec": 80.4}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng Quy hoạch tuyến tính", "startSec": 202.8, "endSec": 246.5, "durationSec": 43.7}]}, {"partNo": 2, "totalParts": 2, "videoCode": "TN27_V20_CD9_DO_THI_EULER_HAMILTON_DIJKSTRA", "title": "Phần 2/2: Lý thuyết Đồ thị Euler – Hamilton & Bảng 4 Bước Thuật toán Dijkstra", "videoUrl": "https://drive.google.com/file/d/1pthu9wlQS8SKJCwQA7vfoLGP5pmigGIJ/view", "durationSec": 263, "sceneTimeline": [{"scene": 1, "label": "Phân cảnh 1: Phân biệt Đồ thị Euler (qua mọi cạnh) – Hamilton (qua mọi đỉnh) & Đếm bậc lẻ", "startSec": 0.0, "endSec": 60.4, "durationSec": 60.4}, {"scene": 2, "label": "Phân cảnh 2: Quy tắc kẻ Bảng Thuật toán Dijkstra & Bẫy nhìn mắt thường tham lam cục bộ", "startSec": 60.4, "endSec": 127.3, "durationSec": 66.9}, {"scene": 3, "label": "Phân cảnh 3: Giải mẫu Bảng 4 Bước Dijkstra tìm đường ngắn nhất từ A đến E bằng 10", "startSec": 127.3, "endSec": 210.8, "durationSec": 83.5}, {"scene": 4, "label": "Phân cảnh 4: Chốt 3 quy tắc vàng khép lại toàn bộ 20 Video Chưng Cất TN THPT", "startSec": 210.8, "endSec": 262.7, "durationSec": 51.9}]}],
            tier1SgkSummary: "Trích xuất trọn vẹn mảng Tối ưu Quy hoạch tuyến tính và tìm đường đi ngắn nhất trên đồ thị có trọng số bằng bảng 4 bước Dijkstra vì xuất hiện trực tiếp ở Phần III đề thi TN THPT.",
            dangList: [
              { code: "TN_CD9B_D1", title: "Dạng 1: Tối ưu chi phí vận tải / sản xuất 2 biến trên miền đa giác lồi", focusNote: "Lập hệ BPT ràng buộc -> tìm tọa độ đỉnh -> thế vào hàm F(x; y)." },
              { code: "TN_CD9B_D2", title: "Dạng 2: Tìm đường đi ngắn nhất giữa 2 thành phố bằng Bảng 4 bước Dijkstra", focusNote: "Cập nhật d[v] = min(d[v], d[u] + w(u, v)) theo từng đỉnh cố định." },
            ],
            formulaCardCodes: ["CD10_TOI_UU_DIJKSTRA"],
            casioSkillCodes: [],
            essayTemplates: [
              {
                templateCode: "TPL_TN27_DIJKSTRA",
                title: "Tìm đường đi ngắn nhất từ đỉnh A đến đỉnh E bằng Thuật toán Dijkstra 3 bước chốt",
                dangLabel: "Câu phân loại Đồ thị & Tối ưu đề TN THPT 2027",
                generatorKind: "dijkstra_shortest_path",
                deductionWarnings: [
                  "Vội cộng đường đi ít cạnh nhất mà không kiểm tra nhánh vòng có tổng trọng số nhỏ hơn là bẫy sai kinh điển!",
                ],
              },
            ],
            mandatoryPack: buildFourFormatPack({
              prefix: "TN27_CD9B",
              formulaTopicCode: "CD10_TOI_UU_DIJKSTRA",
              dang1: "Đồ thị Euler – Hamilton & Dijkstra",
              dang2: "Bài toán Tối ưu Quy hoạch tuyến tính",
              mcPrompt: "Cho đồ thị giao thông có các tuyến đường một chiều/hai chiều trọng số dương: $A-B = 4,\\ A-C = 2,\\ C-B = 1,\\ B-D = 5,\\ C-D = 8$. Độ dài đường đi ngắn nhất từ $A$ đến $D$ theo thuật toán Dijkstra là:",
              mcOptions: ["$8$", "$9$", "$10$", "$7$"],
              mcAnswer: "A",
              mcExplain: "Đường đi ngắn nhất từ $A$ qua $C$ sang $B$ tới $D$ có tổng độ dài $2 + 1 + 5 = 8$ (ngắn hơn $A \\to B \\to D = 9$ và $A \\to C \\to D = 10$).",
              tfPrompt: "Xét đồ thị mạng lưới giao hàng liên thông $G$ gồm $4$ kho $A, B, C, D$ với trọng số các cạnh: $AB = 3, AC = 6, BC = 2, BD = 7, CD = 3$.",
              tfOptions: [
                "Khoảng cách ngắn nhất từ $A$ đến $B$ bằng $3$.",
                "Khoảng cách ngắn nhất từ $A$ đến $C$ bằng $6$.",
                "Khoảng cách ngắn nhất từ $A$ đến $D$ bằng $8$.",
                "Lộ trình ngắn nhất từ $A$ đến $D$ đi theo thứ tự $A \\to B \\to C \\to D$.",
              ],
              tfAnswer: "Đ,S,Đ,Đ",
              tfExplain: "Từ $A \\to B \\to C$ chỉ mất $3 + 2 = 5 < 6$, sau đó $C \\to D$ mất $3 \\Rightarrow$ tổng đường ngắn nhất $A \\to B \\to C \\to D$ bằng $3 + 2 + 3 = 8$.",
              saPrompt: "Tìm độ dài đường đi ngắn nhất từ $A$ đến $D$ trên đồ thị có các cạnh không âm: $AB = 5,\\ AC = 2,\\ CB = 2,\\ BD = 4,\\ CD = 9$.",
              saAnswer: "8",
              saExplain: "Theo Dijkstra: $d(A)=0 \\to d(C)=2 \\to d(B)=\\min(5, 2+2)=4 \\to d(D)=\\min(2+9, 4+4)=8$.",
              essayPrompt: "Một mạng lưới cáp quang nối các trạm $A, B, C, D$ có chi phí: $AB = 5, AC = 2, BC = 2, BD = 4, CD = 9$ (tỷ đồng). Dùng thuật toán Dijkstra tìm tổng chi phí nhỏ nhất truyền tín hiệu từ $A$ đến $D$.",
              essayAnswer: "8",
              essayExplain: "Bước 1 cố định $C$ ($d[C]=2$); Bước 2 cập nhật $d[B]=\\min(5, 2+2)=4$; Bước 3 cập nhật $d[D]=\\min(11, 4+4)=8$ tỷ đồng qua $A \\to C \\to B \\to D$.",
              essayTemplateCode: "TPL_TN27_DIJKSTRA",
            }),
          },
        ],
      },
    ],
    pacingStations: [
      {
        stationCode: "TN27_W1_D1_TOPIC",
        weekNumber: 1,
        sessionIndex: 1,
        stationKind: "topic_review",
        domainTag: "algebra",
        title: "Tuần 1 · Ngày 1: Tổng ôn Chặng 1 (KSHS & Cực trị thực tế) + Chốt 3 bước",
        durationMinutes: 60,
        targetLessonCode: "TN27_CD1_KSHS",
        mandatory: true,
      },
      {
        stationCode: "TN27_W1_D2_MOCK90",
        weekNumber: 1,
        sessionIndex: 2,
        stationKind: "school_mock_90m",
        domainTag: "mock_exam",
        title: "Tuần 1 · Ngày 2: Thi thử Đề Sở/Trường Chuyên #01 (90 phút chuẩn 2027)",
        durationMinutes: 90,
        targetLessonCode: "TN27_CD1_KSHS",
        mandatory: true,
      },
      {
        stationCode: "TN27_W1_D3_REVENGE",
        weekNumber: 1,
        sessionIndex: 3,
        stationKind: "twin_revenge_90m",
        domainTag: "mock_exam",
        title: "Tuần 1 · Ngày 3: Giải Đề Song Sinh 1–1 Phục Thù #01 (Mục tiêu vượt điểm Ngày 2)",
        durationMinutes: 90,
        targetLessonCode: "TN27_CD9B_TOI_UU_DO_THI_DIJKSTRA",
        mandatory: true,
      },
    ],
  },

  // --------------------------------------------------------------------------
  // KHÓA 6: LUYỆN THI ĐGNL ĐHQG TP.HCM V-ACT 2027 (6 CHUYÊN ĐỀ THỰC CHIẾN + 20 ĐỀ, 0% TỰ LUẬN)
  // --------------------------------------------------------------------------
  {
    canonicalKey: "vact_2027",
    preferredId: 24,
    defaultEnableEssayMode: false,
    title: "Trọn Bộ 20 Đề Thi Đánh Giá Năng Lực ĐHQG TP.HCM (V-ACT 2027)",
    grade: "Lớp 12",
    productKind: "exam_pack",
    targetSegment: "vact_20",
    storefrontShelf: "exam_10_10",
    storefrontOrder: 3,
    badgeText: "6 Chuyên đề Toán & Số liệu · 20 Đề V-ACT & 752 Video",
    priceVnd: 299000,
    listPriceVnd: 499000,
    advancedPriceVnd: 299000,
    summaryFourLines: [
      "Làm chủ trọn vẹn 42 câu Toán học (30 câu) & Tư duy Logic – Phân tích số liệu (12 câu) chuẩn cấu trúc V-ACT mới.",
      "6 Chuyên đề thực chiến (15% Video mẫu & công thức giải nhanh + 85% Bài tập phân dạng rút từ kho 752 video V-ACT).",
      "100% Trắc nghiệm khách quan luyện tốc độ 75 giây/câu (0% Tự luận) kèm Đổi số 1–1 khóa chặt lỗi sai.",
      "Phòng thi 20 Đề V-ACT (10 Đề Đợt 1 + 10 Đề Đợt 2) bấm giờ 150 phút chuẩn ĐHQG TP.HCM.",
    ],
    aiScanMonthlyQuota: 15,
    weeklyScheduleLabel: "3 buổi/tuần: 6 Chuyên đề Toán & Số liệu + 20 Đề V-ACT Đợt 1 & Đợt 2",
    chapters: [
      {
        chapterCode: "VACT27_PART1_LOGIC_DATA",
        position: 1,
        stageLabel: "Phần 3.1 V-ACT · Logic & Phân tích Số liệu (12 câu/đề)",
        title: "Cụm Chuyên đề 1–2: Tư duy Logic Sắp xếp & Phân tích Bảng biểu – Biểu đồ Kinh tế",
        summary: "Sơ đồ hóa nhanh các chùm câu Logic vị trí/chia nhóm và 3 công thức gốc xử lý bảng số liệu, biểu đồ tròn/cột trong 60–75 giây/câu.",
        isElectiveChuyenDe: false,
        alwaysEnabledForGraduation: true,
        formulaTopicCodes: ["CD0_NEN_TANG", "CD9_THONG_KE_XAC_SUAT_KNTT"],
        weeklyDayPattern: "Thứ 3 · Thứ 5 · Chủ nhật",
        lessons: [
          {
            lessonCode: "VACT27_B01_LOGIC_SAP_XEP",
            position: 1,
            isFreePreview: true,
            title: "Chuyên đề 1: Tư duy Logic Mệnh đề & Bài toán Sắp xếp – Chia nhóm Có Ràng Buộc",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Tách bạch Sơ đồ gốc cố định (chỉ điền dữ kiện chắc chắn 100%) với dữ kiện giả định 'Nếu...' của từng câu lẻ; giải câu thử nghiệm đáp án trong 25 giây.",
            videoUrl: "https://drive.google.com/file/d/1LFZkhoWinsvhkfYm6YcqyVS7X2Aw0Hqw/view",
            sceneTimeline: [
              { scene: 1, label: "Phân cảnh 1: Giải mã 2 mô hình Logic V-ACT & Quy tắc mệnh đề", startSec: 0.0, endSec: 78.9, durationSec: 78.9 },
              { scene: 2, label: "Phân cảnh 2: Chiến thuật 25 giây & Cảnh báo 2 bẫy mất điểm", startSec: 78.9, endSec: 140.6, durationSec: 61.7 },
              { scene: 3, label: "Phân cảnh 3: Giải mẫu thực chiến chùm xếp giải A, B, C, D, E", startSec: 140.6, endSec: 217.0, durationSec: 76.4 },
              { scene: 4, label: "Phân cảnh 4: Chốt sổ 3 quy tắc vàng Logic V-ACT", startSec: 217.0, endSec: 257.2, durationSec: 40.2 },
            ],
            keyFormulasTex: [
              "(P \\Rightarrow Q) \\Leftrightarrow (\\overline{Q} \\Rightarrow \\overline{P})",
              "\\overline{A \\Rightarrow B} \\Leftrightarrow A \\land \\overline{B}",
            ],
            dangList: [
              { code: "VACT_C1_D1", title: "Dạng 1: Xếp thứ tự 1 chiều (Trao giải, Xếp ghế, Lịch trực tuần)", focusNote: "Câu đầu chùm không có chữ 'Nếu' -> đem từng điều kiện gạch thẳng 3 đáp án vi phạm." },
              { code: "VACT_C1_D2", title: "Dạng 2: Chia nhóm đa thực thể (Giáo viên – Nam – Nữ vào các xe/tổ)", focusNote: "Tuyệt đối giữ sạch Sơ đồ gốc, sao chép ra dòng riêng cho mỗi câu có chữ 'Nếu'." },
            ],
            formulaCardCodes: ["CD0_NEN_TANG"],
            casioSkillCodes: [],
            essayTemplates: [],
            mandatoryPack: buildThreeObjectiveFormatPack({
              prefix: "VACT27_B01",
              formulaTopicCode: "CD0_NEN_TANG",
              dang1: "Suy luận Logic xếp thứ tự V-ACT",
              dang2: "Chia nhóm có ràng buộc V-ACT",
              mc1Prompt: "Năm học sinh $A, B, C, D, E$ nhận $5$ giải Nhất, Nhì, Ba, Tư, Năm (mỗi giải $1$ người). Biết: (1) $B$ hoặc $D$ đạt giải Tư; (2) $E$ đạt giải cao hơn $A$; (3) $C$ không đạt giải Ba. Nếu $D$ đạt giải Năm thì ai chắc chắn đạt giải Ba?",
              mc1Options: ["$A$", "$B$", "$C$", "$E$"],
              mc1Answer: "A",
              mc1Explain: "Vì $D$ giải Năm nên theo (1) $B$ đạt giải Tư. Còn các giải Nhất, Nhì, Ba cho $A, C, E$. Do $C \\neq 3$ nên $C \\in \\{1; 2\\}$, kết hợp $E$ cao hơn $A$ suy ra cả hai trường hợp $A$ đều ở vị trí giải Ba.",
              mc2Prompt: "Cho mệnh đề đúng: “Nếu đội tuyển tập huấn ở Đà Lạt thì Minh có mặt trong đội hình chính”. Phát biểu nào sau đây chắc chắn đúng?",
              mc2Options: [
                "Nếu Minh không có mặt trong đội hình chính thì đội tuyển không tập huấn ở Đà Lạt.",
                "Nếu Minh có mặt trong đội hình chính thì đội tuyển tập huấn ở Đà Lạt.",
                "Nếu đội tuyển không tập huấn ở Đà Lạt thì Minh không có trong đội hình chính.",
                "Minh luôn có mặt trong đội hình chính.",
              ],
              mc2Answer: "A",
              mc2Explain: "Áp dụng quy tắc phản đảo $(P \\Rightarrow Q) \\Leftrightarrow (\\overline{Q} \\Rightarrow \\overline{P})$.",
              tfPrompt: "Bốn bạn An, Bình, Chi, Dũng ngồi vào một bàn dài $4$ ghế đánh số $1, 2, 3, 4$ từ trái sang phải. Biết: An ngồi ghế số $1$; Chi không ngồi cạnh An; Dũng ngồi ngay bên trái Chi.",
              tfOptions: [
                "Chi chỉ có thể ngồi ở ghế số $3$ hoặc ghế số $4$.",
                "Nếu Chi ngồi ghế số $3$ thì Dũng ngồi ghế số $2$ và Bình ngồi ghế số $4$.",
                "Nếu Chi ngồi ghế số $4$ thì Dũng ngồi ghế số $3$ và Bình ngồi ghế số $2$.",
                "Bình luôn ngồi ở ghế số $2$ trong mọi trường hợp.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "Có $2$ cách xếp hợp lệ là $(1:\\text{An}, 2:\\text{Dũng}, 3:\\text{Chi}, 4:\\text{Bình})$ hoặc $(1:\\text{An}, 2:\\text{Bình}, 3:\\text{Dũng}, 4:\\text{Chi})$, nên Bình có thể ngồi ghế $2$ hoặc ghế $4$.",
              saPrompt: "Có $6$ ca trực sáng Thứ Hai đến Thứ Bảy phân cho $6$ kỹ thuật viên khác nhau, mỗi người $1$ buổi. Biết Nam chỉ trực Thứ Ba hoặc Thứ Năm, còn Lan bắt buộc trực ngay sau ngày của Nam. Có tất cả bao nhiêu cách xếp lịch thỏa mãn?",
              saAnswer: "48",
              saExplain: "Chọn cặp ngày liên tiếp (Nam, Lan) có $2$ cách: (Thứ Ba, Thứ Tư) hoặc (Thứ Năm, Thứ Sáu). Xếp $4$ người còn lại vào $4$ ngày trống có $4! = 24$ cách $\\Rightarrow 2 \\cdot 24 = 48$ cách.",
            }),
          },
          {
            lessonCode: "VACT27_B02_PHAN_TICH_SO_LIEU",
            position: 2,
            title: "Chuyên đề 2: Phân tích Bảng biểu, Biểu đồ Cơ cấu & Tốc độ Tăng trưởng Số liệu",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Ba công thức gốc giải gọn mọi bảng biểu & biểu đồ tròn/cột V-ACT: Tỷ trọng thành phần, Tốc độ tăng giảm % (mẫu số sau chữ 'so với') và Giá trị sau biến động.",
            videoUrl: "https://drive.google.com/file/d/1iJ7LMgdHVqQqMMkx3asBl_AM8iQ999Ac/view",
            sceneTimeline: [
              { scene: 1, label: "Phân cảnh 1: 3 công thức gốc thống trị mọi bảng & biểu đồ V-ACT", startSec: 0.0, endSec: 64.0, durationSec: 64.0 },
              { scene: 2, label: "Phân cảnh 2: Hai bẫy phần trăm kinh điển trong đề V-ACT", startSec: 64.0, endSec: 125.7, durationSec: 61.7 },
              { scene: 3, label: "Phân cảnh 3: Giải mẫu thực chiến chùm 3 câu sản lượng nhà máy", startSec: 125.7, endSec: 203.4, durationSec: 77.7 },
              { scene: 4, label: "Phân cảnh 4: Chốt kỹ năng nháp 1 dòng ăn trọn 6/6 câu Số liệu", startSec: 203.4, endSec: 238.1, durationSec: 34.7 },
            ],
            keyFormulasTex: [
              "p\\% = \\frac{A}{T} \\cdot 100\\%",
              "\\Delta\\% = \\frac{A_{\\text{mới}} - A_{\\text{cũ}}}{A_{\\text{cũ}}} \\cdot 100\\%",
              "A_{\\text{mới}} = A_{\\text{cũ}} \\cdot (1 \\pm r\\%)",
            ],
            dangList: [
              { code: "VACT_C2_D1", title: "Dạng 1: Biểu đồ tròn tổng 100% & Chênh lệch quy mô qua các năm", focusNote: "Luôn nhân Tỷ trọng × Tổng sản lượng của đúng năm đó trước khi trừ hoặc chia." },
              { code: "VACT_C2_D2", title: "Dạng 2: Tốc độ tăng trưởng % & Bài toán thay đổi cục bộ 1–2 thành phần", focusNote: "Đại lượng đứng ngay sau từ 'so với' luôn nằm dưới mẫu số!" },
            ],
            formulaCardCodes: ["CD9_THONG_KE_XAC_SUAT_KNTT"],
            casioSkillCodes: [],
            essayTemplates: [],
            mandatoryPack: buildThreeObjectiveFormatPack({
              prefix: "VACT27_B02",
              formulaTopicCode: "CD9_THONG_KE_XAC_SUAT_KNTT",
              dang1: "Tỷ trọng & Biểu đồ tròn V-ACT",
              dang2: "Tốc độ tăng trưởng số liệu V-ACT",
              mc1Prompt: "Doanh thu xuất khẩu của doanh nghiệp X tăng từ $250$ tỷ đồng năm 2025 lên $310$ tỷ đồng năm 2026. Tốc độ tăng trưởng năm 2026 so với năm 2025 là:",
              mc1Options: ["$24\\%$", "$19{,}35\\%$", "$60\\%$", "$25\\%$"],
              mc1Answer: "A",
              mc1Explain: "$\\frac{310 - 250}{250} \\cdot 100\\% = \\frac{60}{250} \\cdot 100\\% = 24\\%$.",
              mc2Prompt: "Tổng sản lượng nhà máy năm 2025 là $20.000$ sản phẩm gồm: Áo thun ($32\\%$), Quần âu ($28\\%$), Áo khoác ($14\\%$), còn lại là Váy. Số sản phẩm Váy năm 2025 là:",
              mc2Options: ["$5.200$", "$4.000$", "$5.600$", "$2.800$"],
              mc2Answer: "A",
              mc2Explain: "Tỷ trọng Váy $= 100\\% - (32\\% + 28\\% + 14\\%) = 26\\% \\Rightarrow 20.000 \\cdot 0{,}26 = 5.200$ sản phẩm.",
              tfPrompt: "Một cửa hàng có doanh thu Quý I là $400$ triệu đồng (trong đó mảng Online chiếm $25\\%$) và doanh thu Quý II là $500$ triệu đồng (trong đó mảng Online chiếm $30\\%$).",
              tfOptions: [
                "Doanh thu mảng Online Quý I là $100$ triệu đồng.",
                "Doanh thu mảng Online Quý II là $150$ triệu đồng.",
                "Tỷ trọng mảng Online Quý II tăng $5$ điểm phần trăm so với Quý I.",
                "Doanh thu mảng Online Quý II tăng $5\\%$ so với Quý I.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "Doanh thu Online tăng từ $100$ triệu lên $150$ triệu tức tăng $\\frac{150 - 100}{100} \\cdot 100\\% = 50\\%$ (chứ không phải $5\\%$).",
              saPrompt: "Một mặt hàng giảm giá $20\\%$ nhân dịp lễ, khách có thẻ thành viên được giảm tiếp $10\\%$ trên giá đã giảm. Tổng mức giảm thực tế so với giá niêm yết ban đầu là bao nhiêu phần trăm?",
              saAnswer: "28",
              saExplain: "Giá thanh toán bằng $0{,}8 \\cdot 0{,}9 = 0{,}72$ lần giá niêm yết $\\Rightarrow$ giảm thực tế $100\\% - 72\\% = 28\\%$.",
            }),
          },
        ],
      },
      {
        chapterCode: "VACT27_PART2_CORE_MATH",
        position: 2,
        stageLabel: "Phần 2 V-ACT · Toán học Tư duy & Ứng dụng (30 câu/đề)",
        title: "Cụm Chuyên đề 3–6: Đại số Mũ/Loga · Đạo hàm Tối ưu · Tích phân Oxyz · Xác suất Thống kê 2 dòng KNTT",
        summary: "Phủ trọn 30 câu Toán học V-ACT từ mô hình tài chính, cực trị quy hoạch tuyến tính đến tích phân chuyển động, Oxyz và xác suất Bayes.",
        isElectiveChuyenDe: false,
        alwaysEnabledForGraduation: true,
        formulaTopicCodes: ["CD1_MU_LOGA", "CD4_KSHS", "CD5_TICH_PHAN", "CD8_OXYZ", "CD9_THONG_KE_XAC_SUAT_KNTT", "CD10_TOI_UU_DIJKSTRA"],
        weeklyDayPattern: "Thứ 3 · Thứ 5 · Chủ nhật",
        lessons: [
          {
            lessonCode: "VACT27_B03_DAI_SO_MU_LOGA",
            position: 3,
            title: "Chuyên đề 3: Đại số, Phương trình, Hàm số Mũ – Lôgarit & Toán Tài chính Thực tế",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Mô hình lãi kép, gửi góp ngân hàng, khấu hao tài sản, dãy số cấp số cộng – cấp số nhân và bẫy đổi chiều bất phương trình mũ – lôgarit cơ số $0 < a < 1$.",
            videoUrl: "https://drive.google.com/file/d/13lq-u7U41lkdbParTF6kKtOpYagHZZE9/view",
            sceneTimeline: [
              { scene: 1, label: "Phân cảnh 1: 3 mô hình thực tế CSC, Lãi kép & Lôgarit trong V-ACT", startSec: 0.0, endSec: 63.9, durationSec: 63.9 },
              { scene: 2, label: "Phân cảnh 2: Hai bẫy sai dấu Lôgarit & Kỳ ghép lãi suất", startSec: 63.9, endSec: 116.4, durationSec: 52.6 },
              { scene: 3, label: "Phân cảnh 3: Giải mẫu bài toán khấu hao thiết bị y tế 800 triệu", startSec: 116.4, endSec: 185.5, durationSec: 69.1 },
              { scene: 4, label: "Phân cảnh 4: Bảng phân biệt nhanh mô hình CSC – CSN – Lôgarit", startSec: 185.5, endSec: 218.3, durationSec: 32.8 },
            ],
            keyFormulasTex: [
              "A_n = A_0(1 + r)^n \\implies n = \\log_{1+r}\\left(\\frac{A_n}{A_0}\\right)",
              "u_n = u_1 + (n - 1)d,\\quad S_n = \\frac{n(u_1 + u_n)}{2}",
              "u_n = u_1 q^{n-1},\\quad S_n = \\frac{u_1(1 - q^n)}{1 - q}\\ (q \\neq 1)",
            ],
            dangList: [
              { code: "VACT_C3_D1", title: "Dạng 1: Lãi kép, Khấu hao tài sản & Tăng trưởng dân số/vi khuẩn", focusNote: "Khấu hao r%/năm -> nhân (1 - r)^n; giải BPT cơ số (1 - r) < 1 nhớ đảo chiều." },
              { code: "VACT_C3_D2", title: "Dạng 2: Xếp tầng ghế / Góp vốn theo Cấp số cộng & Cấp số nhân", focusNote: "Xác định rõ u_1, số số hạng n và công sai d hoặc công bội q." },
            ],
            formulaCardCodes: ["CD1_MU_LOGA", "CD2_PT_LG_MU_LOGA", "CD3_DAY_SO_CSC_CSN"],
            casioSkillCodes: [],
            essayTemplates: [],
            mandatoryPack: buildThreeObjectiveFormatPack({
              prefix: "VACT27_B03",
              formulaTopicCode: "CD1_MU_LOGA",
              dang1: "Mô hình Mũ – Lôgarit thực tế V-ACT",
              dang2: "Cấp số cộng & Cấp số nhân V-ACT",
              mc1Prompt: "Một thiết bị mua mới giá $800$ triệu đồng, mỗi năm khấu hao giảm $15\\%$ giá trị so với đầu năm đó. Sau ít nhất bao nhiêu năm nguyên thì giá trị còn lại của thiết bị thấp hơn $350$ triệu đồng?",
              mc1Options: ["$6$ năm", "$5$ năm", "$4$ năm", "$7$ năm"],
              mc1Answer: "A",
              mc1Explain: "$800 \\cdot (0{,}85)^n < 350 \\Leftrightarrow (0{,}85)^n < \\frac{7}{16} \\Leftrightarrow n > \\log_{0{,}85}\\left(\\frac{7}{16}\\right) \\approx 5{,}08 \\Rightarrow$ ít nhất $6$ năm.",
              mc2Prompt: "Một khán đài có $20$ hàng ghế, hàng đầu có $15$ ghế, mỗi hàng sau nhiều hơn hàng ngay trước $3$ ghế. Tổng số ghế của khán đài là:",
              mc2Options: ["$870$", "$840$", "$900$", "$720$"],
              mc2Answer: "A",
              mc2Explain: "CSC có $u_1 = 15, d = 3, n = 20 \\Rightarrow S_{20} = \\frac{20}{2}\\left[2\\cdot 15 + 19\\cdot 3\\right] = 10 \\cdot 87 = 870$ ghế.",
              tfPrompt: "Gửi tiết kiệm $100$ triệu đồng theo thể thức lãi kép kỳ hạn $1$ năm với lãi suất không đổi $6\\%$/năm.",
              tfOptions: [
                "Sau $1$ năm cả vốn lẫn lãi là $106$ triệu đồng.",
                "Công thức tính tổng số tiền sau $n$ năm là $T_n = 100 \\cdot (1{,}06)^n$ (triệu đồng).",
                "Sau $5$ năm tổng số tiền nhận được vượt quá $133$ triệu đồng.",
                "Sau đúng $10$ năm số tiền tăng gấp đôi lên $200$ triệu đồng.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "$T_5 = 100 \\cdot 1{,}06^5 \\approx 133{,}82 > 133$ triệu; $T_{10} = 100 \\cdot 1{,}06^{10} \\approx 179{,}08 < 200$ triệu.",
              saPrompt: "Nghiệm thực của phương trình $\\log_2(3x - 1) = 4$ bằng bao nhiêu (nhập kết quả dưới dạng số thập phân hoặc phân số tối giản)?",
              saAnswer: "17/3",
              saExplain: "$3x - 1 = 2^4 = 16 \\Leftrightarrow 3x = 17 \\Leftrightarrow x = \\frac{17}{3}$.",
            }),
          },
          {
            lessonCode: "VACT27_B04_DAO_HAM_QUY_HOACH",
            position: 4,
            title: "Chuyên đề 4: Đạo hàm, Cực trị Hàm số & Quy hoạch Tuyến tính Tối ưu",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Đọc nhanh đồ thị $f(x)$ và $f'(x)$, bài toán tối ưu doanh thu – lợi nhuận biên $L'(x) = 0$ và tìm cực trị hàm mục tiêu trên các đỉnh miền đa giác quy hoạch tuyến tính.",
            videoUrl: "https://drive.google.com/file/d/1Hks7-JAJPxOpsQ8nKO--zcPciwXyi6Ow/view",
            sceneTimeline: [
              { scene: 1, label: "Phân cảnh 1: Phân biệt đồ thị f(x) vs f'(x) & Bài toán tối ưu biên", startSec: 0.0, endSec: 70.2, durationSec: 70.2 },
              { scene: 2, label: "Phân cảnh 2: Quy trình 3 bước tối ưu giá bán & Quy hoạch tuyến tính", startSec: 70.2, endSec: 120.1, durationSec: 49.9 },
              { scene: 3, label: "Phân cảnh 3: Giải mẫu bài toán xưởng pha chế nước trái cây A & B", startSec: 120.1, endSec: 200.3, durationSec: 80.2 },
              { scene: 4, label: "Phân cảnh 4: Mẹo Casio TABLE kiểm chứng nhanh GTLN / GTNN", startSec: 200.3, endSec: 227.6, durationSec: 27.3 },
            ],
            keyFormulasTex: [
              "L(x) = R(x) - C(x) \\implies L'(x) = 0 \\Leftrightarrow R'(x) = C'(x)",
              "F(x, y) = \\alpha x + \\beta y \\to \\max / \\min \\text{ tại các đỉnh miền đa giác lồi}",
            ],
            dangList: [
              { code: "VACT_C4_D1", title: "Dạng 1: Điểm hòa vốn & Định giá bán tối ưu doanh thu / lợi nhuận", focusNote: "Lập hàm theo số lần tăng/giảm giá x và kiểm tra điều kiện nguyên dương." },
              { code: "VACT_C4_D2", title: "Dạng 2: Quy hoạch tuyến tính 2 biến trong sản xuất & vận tải", focusNote: "Tìm giao điểm các đường thẳng biên rồi thế vào hàm mục tiêu F(x, y)." },
            ],
            formulaCardCodes: ["CD4_KSHS", "CD10_TOI_UU_DIJKSTRA"],
            casioSkillCodes: [],
            essayTemplates: [],
            mandatoryPack: buildThreeObjectiveFormatPack({
              prefix: "VACT27_B04",
              formulaTopicCode: "CD4_KSHS",
              dang1: "Tối ưu đạo hàm kinh tế V-ACT",
              dang2: "Quy hoạch tuyến tính V-ACT",
              mc1Prompt: "Hàm lợi nhuận theo sản lượng $x$ là $L(x) = -x^2 + 40x - 100$ (triệu đồng). Lợi nhuận đạt giá trị lớn nhất khi sản lượng $x$ bằng:",
              mc1Options: ["$20$", "$40$", "$300$", "$10$"],
              mc1Answer: "A",
              mc1Explain: "$L'(x) = -2x + 40 = 0 \\Leftrightarrow x = 20$.",
              mc2Prompt: "Giá trị lớn nhất của biểu thức $F(x; y) = 60x + 80y$ trên miền $x \\ge 0,\\ y \\ge 0,\\ x + 2y \\le 12,\\ x + y \\le 9$ bằng:",
              mc2Options: ["$600$", "$540$", "$480$", "$640$"],
              mc2Answer: "A",
              mc2Explain: "Các đỉnh miền nghiệm là $(0;0), (9;0), (6;3), (0;6) \\Rightarrow F_{\\max} = F(6;3) = 360 + 240 = 600$.",
              tfPrompt: "Một cửa hàng bán sản phẩm với giá $p(x) = 100 - x$ (nghìn đồng/SP) khi bán $x$ sản phẩm ($0 < x < 100$), giá vốn nhập là $40$ nghìn đồng/SP.",
              tfOptions: [
                "Hàm doanh thu là $R(x) = 100x - x^2$ (nghìn đồng).",
                "Hàm lợi nhuận là $L(x) = -x^2 + 60x$ (nghìn đồng).",
                "Cửa hàng đạt lợi nhuận cao nhất khi bán $30$ sản phẩm.",
                "Lợi nhuận cao nhất đạt được là $1.200$ nghìn đồng.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "Tại $x = 30$, $L_{\\max} = -30^2 + 60\\cdot 30 = 900$ nghìn đồng $\\neq 1.200$ nghìn đồng.",
              saPrompt: "Cho hàm số $y = x^3 - 3x^2 - 9x + 16$. Tổng giá trị lớn nhất và giá trị nhỏ nhất của hàm số trên đoạn $[0; 4]$ bằng bao nhiêu?",
              saAnswer: "5",
              saExplain: "$y' = 3x^2 - 6x - 9 = 0 \\Rightarrow x = 3 \\in [0; 4]$ (loại $x = -1$). Ta có $y(0) = 16,\ y(3) = -11,\ y(4) = -4 \\Rightarrow \\max_{[0;4]} y + \\min_{[0;4]} y = 16 + (-11) = 5$.",
            }),
          },
          {
            lessonCode: "VACT27_B05_TICH_PHAN_OXY_OXYZ",
            position: 5,
            title: "Chuyên đề 5: Nguyên hàm – Tích phân Chuyển động & Hình học Tọa độ Oxy – Oxyz",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Tích phân vận tốc tính quãng đường xe phanh dừng hẳn, diện tích cổng Parabol $\\frac{2}{3}Lh$ và tọa độ mặt phẳng – đường thẳng – mặt cầu vùng phủ sóng $Oxyz$.",
            videoUrl: "https://drive.google.com/file/d/1JzXgsG01ft4tK5K4q_6ivZDMPGrH4KsB/view",
            sceneTimeline: [
              { scene: 1, label: "Phân cảnh 1: Liên kết s(t), v(t), a(t) & Diện tích cổng Parabol", startSec: 0.0, endSec: 58.4, durationSec: 58.4 },
              { scene: 2, label: "Phân cảnh 2: Mô hình trạm phát sóng / Radar mặt cầu trong Oxyz", startSec: 58.4, endSec: 113.0, durationSec: 54.5 },
              { scene: 3, label: "Phân cảnh 3: Giải mẫu bài toán ô tô đạp phanh v(t) = 20 - 4t", startSec: 113.0, endSec: 177.9, durationSec: 64.9 },
              { scene: 4, label: "Phân cảnh 4: Chốt 3 công thức hình học tọa độ Oxyz bỏ túi", startSec: 177.9, endSec: 210.5, durationSec: 32.6 },
            ],
            keyFormulasTex: [
              "s = \\int_{t_1}^{t_2} |v(t)|\\,\\mathrm{d}t",
              "d(M_0, (P)) = \\frac{|Ax_0 + By_0 + Cz_0 + D|}{\\sqrt{A^2 + B^2 + C^2}}",
              "S_{\\text{Parabol}} = \\frac{2}{3} L \\cdot h",
            ],
            dangList: [
              { code: "VACT_C5_D1", title: "Dạng 1: Quãng đường chuyển động chậm dần đều đến khi dừng hẳn", focusNote: "Giải v(t) = 0 tìm thời điểm dừng t_0 trước khi lấy cận tích phân!" },
              { code: "VACT_C5_D2", title: "Dạng 2: Mặt cầu vùng phủ sóng & Khoảng cách trong không gian Oxyz", focusNote: "Mặt cầu tâm I tiếp xúc mặt phẳng (P) có bán kính R = d(I, (P))." },
            ],
            formulaCardCodes: ["CD5_TICH_PHAN", "CD8_OXYZ", "CD11_CONG_THUC_GIAI_NHANH"],
            casioSkillCodes: [],
            essayTemplates: [],
            mandatoryPack: buildThreeObjectiveFormatPack({
              prefix: "VACT27_B05",
              formulaTopicCode: "CD5_TICH_PHAN",
              dang1: "Tích phân chuyển động & Diện tích V-ACT",
              dang2: "Hình học tọa độ Oxyz V-ACT",
              mc1Prompt: "Một ô tô đang chạy với vận tốc $20\\text{ m/s}$ thì đạp phanh, chuyển động chậm dần đều với $v(t) = 20 - 4t\\ (\\text{m/s})$. Quãng đường ô tô đi được từ lúc đạp phanh đến khi dừng hẳn là:",
              mc1Options: ["$50\\text{ m}$", "$48\\text{ m}$", "$100\\text{ m}$", "$40\\text{ m}$"],
              mc1Answer: "A",
              mc1Explain: "Xe dừng hẳn khi $20 - 4t = 0 \\Leftrightarrow t = 5\\text{ s} \\Rightarrow s = \\int_0^5 (20 - 4t)\\,\\mathrm{d}t = 50\\text{ m}$.",
              mc2Prompt: "Một cổng chào hình Parabol có chiều rộng chân cổng $L = 6\\text{ m}$ và chiều cao đỉnh cổng $h = 4{,}5\\text{ m}$. Diện tích phần mặt phẳng giới hạn bởi cổng và mặt đất bằng:",
              mc2Options: ["$18\\text{ m}^2$", "$27\\text{ m}^2$", "$13{,}5\\text{ m}^2$", "$9\\text{ m}^2$"],
              mc2Answer: "A",
              mc2Explain: "$S = \\frac{2}{3} L \\cdot h = \\frac{2}{3} \\cdot 6 \\cdot 4{,}5 = 18\\text{ m}^2$.",
              tfPrompt: "Trong không gian $Oxyz$ (đơn vị km), một trạm phát sóng đặt tại $I(1; -2; 2)$ có bán kính phủ sóng $R = 5\\text{ km}$.",
              tfOptions: [
                "Khoảng cách từ trạm $I$ đến gốc tọa độ $O(0; 0; 0)$ bằng $3\\text{ km}$.",
                "Gốc tọa độ $O$ nằm trong vùng phủ sóng của trạm $I$.",
                "Phương trình mặt cầu giới hạn vùng phủ sóng là $(x - 1)^2 + (y + 2)^2 + (z - 2)^2 = 25$.",
                "Điểm $A(5; 1; 2)$ nằm ngoài vùng phủ sóng của trạm $I$.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "$IA = \\sqrt{(5-1)^2 + (1+2)^2 + (2-2)^2} = \\sqrt{16 + 9 + 0} = 5 = R$, nên $A$ vẫn nằm trên biên vùng phủ sóng.",
              saPrompt: "Trong không gian $Oxyz$, khoảng cách từ điểm $M(2; -1; 3)$ đến mặt phẳng $(P): 2x - 2y + z + 3 = 0$ bằng bao nhiêu?",
              saAnswer: "4",
              saExplain: "$d(M, (P)) = \\frac{|2\\cdot 2 - 2(-1) + 3 + 3|}{\\sqrt{4 + 4 + 1}} = \\frac{12}{3} = 4$.",
            }),
          },
          {
            lessonCode: "VACT27_B06_XAC_SUAT_THONG_KE_2DONG",
            position: 6,
            title: "Chuyên đề 6: Tổ hợp Đếm, Xác suất Có điều kiện – Bayes & Thống kê Bảng 2 dòng KNTT",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Sơ đồ cây 4 nhánh giải nhanh Xác suất toàn phần & Công thức Bayes; tính Tứ phân vị, Khoảng tứ phân vị $\\Delta_Q$ và Độ lệch chuẩn trên Bảng 2 dòng chuẩn SGK Kết nối tri thức (0 dùng cột cf).",
            videoUrl: "https://drive.google.com/file/d/1Hlqv8O_aQHFSnghMQ0Fn6XU14kx4G064/view",
            sceneTimeline: [
              { scene: 1, label: "Phân cảnh 1: Sơ đồ cây 4 nhánh Xác suất toàn phần & Công thức Bayes", startSec: 0.0, endSec: 65.4, durationSec: 65.4 },
              { scene: 2, label: "Phân cảnh 2: Thống kê ghép nhóm Bảng 2 dòng chuẩn SGK Kết nối tri thức", startSec: 65.4, endSec: 124.7, durationSec: 59.2 },
              { scene: 3, label: "Phân cảnh 3: Giải mẫu bài toán Bayes xét nghiệm y khoa dương tính", startSec: 124.7, endSec: 187.1, durationSec: 62.5 },
              { scene: 4, label: "Phân cảnh 4: Ý nghĩa độ phân tán & Tổng kết trọn bộ 6 chuyên đề V-ACT", startSec: 187.1, endSec: 215.1, durationSec: 28.0 },
            ],
            keyFormulasTex: [
              "P(A \\mid B) = \\frac{P(A)P(B \\mid A)}{P(A)P(B \\mid A) + P(\\overline{A})P(B \\mid \\overline{A})}",
              "Q_k = u_m + \\frac{\\frac{kn}{4} - C}{n_m}\\cdot (u_{m+1} - u_m)",
            ],
            dangList: [
              { code: "VACT_C6_D1", title: "Dạng 1: Sơ đồ cây Xác suất có điều kiện & Công thức Bayes", focusNote: "Tổng tích các nhánh đi tới kết quả B là mẫu số; nhánh hỏi đưa lên tử số." },
              { code: "VACT_C6_D2", title: "Dạng 2: Tứ phân vị & Độ lệch chuẩn trên Bảng 2 dòng KNTT (0 cf)", focusNote: "Cộng nhẩm dòng tần số các nhóm đứng trước để tìm C, không dùng tứ phân vị rời rạc Casio." },
            ],
            formulaCardCodes: ["CD9_THONG_KE_XAC_SUAT_KNTT"],
            casioSkillCodes: [],
            essayTemplates: [],
            mandatoryPack: buildThreeObjectiveFormatPack({
              prefix: "VACT27_B06",
              formulaTopicCode: "CD9_THONG_KE_XAC_SUAT_KNTT",
              dang1: "Xác suất có điều kiện & Bayes V-ACT",
              dang2: "Thống kê ghép nhóm Bảng 2 dòng KNTT",
              mc1Prompt: "Một xét nghiệm bệnh hiếm (tỉ lệ mắc $1\\%$) có độ nhạy dương tính khi có bệnh là $99\\%$ và tỉ lệ dương tính giả khi không bệnh là $2\\%$. Một người có kết quả xét nghiệm dương tính, xác suất người đó thực sự mắc bệnh là:",
              mc1Options: ["$\\frac{1}{3}$", "$\\frac{1}{2}$", "$\\frac{99}{101}$", "$\\frac{1}{4}$"],
              mc1Answer: "A",
              mc1Explain: "$P(A \\mid B) = \\frac{0{,}01 \\cdot 0{,}99}{0{,}01 \\cdot 0{,}99 + 0{,}99 \\cdot 0{,}02} = \\frac{0{,}0099}{0{,}0297} = \\frac{1}{3}$.",
              mc2Prompt: "Cho bảng ghép nhóm 2 dòng KNTT về thời gian tự học (phút) của $40$ học sinh: Nhóm $[30; 40): 8$ em; $[40; 50): 12$ em; $[50; 60): 12$ em; $[60; 70): 8$ em. Trung vị $M_e$ của mẫu số liệu ghép nhóm bằng:",
              mc2Options: ["$50$", "$48$", "$52$", "$45$"],
              mc2Answer: "A",
              mc2Explain: "Cỡ mẫu $n = 40 \\Rightarrow \\frac{n}{2} = 20$. Tổng tần số $2$ nhóm đầu vừa đúng $8 + 12 = 20$, nên $M_e = 50$.",
              tfPrompt: "Một lớp có $40$ học sinh gồm $24$ nữ và $16$ nam; trong đó có $18$ nữ giỏi Tiếng Anh và $8$ nam giỏi Tiếng Anh. Chọn ngẫu nhiên $1$ học sinh.",
              tfOptions: [
                "Tổng số học sinh giỏi Tiếng Anh của lớp là $26$ em.",
                "Xác suất chọn được học sinh giỏi Tiếng Anh là $0{,}65$.",
                "Biết học sinh được chọn là nam, xác suất em đó giỏi Tiếng Anh là $0{,}5$.",
                "Biết học sinh được chọn giỏi Tiếng Anh, xác suất em đó là nữ bằng $\\frac{9}{20}$.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "Biết giỏi Tiếng Anh ($26$ em), xác suất là nữ là $\\frac{18}{26} = \\frac{9}{13} \\neq \\frac{9}{20}$.",
              saPrompt: "Có bao nhiêu cách chọn $3$ học sinh từ nhóm $8$ học sinh để lập một đội dự thi học thuật?",
              saAnswer: "56",
              saExplain: "$C_8^3 = \\frac{8 \\cdot 7 \\cdot 6}{6} = 56$.",
            }),
          },
        ],
      },
    ],
    pacingStations: [
      {
        stationCode: "VACT_W1_LOGIC_DATA",
        weekNumber: 1,
        sessionIndex: 1,
        stationKind: "topic_review",
        domainTag: "stats_prob",
        title: "Chặng 1: Nắm trọn 12 câu Logic & Phân tích Số liệu V-ACT (Chuyên đề 1–2)",
        durationMinutes: 60,
        targetLessonCode: "VACT27_B01_LOGIC_SAP_XEP",
        mandatory: true,
      },
      {
        stationCode: "VACT_W2_MATH_CORE",
        weekNumber: 2,
        sessionIndex: 2,
        stationKind: "topic_review",
        domainTag: "algebra",
        title: "Chặng 2: Tổng ôn 30 câu Toán học V-ACT (Chuyên đề 3–6)",
        durationMinutes: 60,
        targetLessonCode: "VACT27_B03_DAI_SO_MU_LOGA",
        mandatory: true,
      },
      {
        stationCode: "VACT_W3_MOCK_D1",
        weekNumber: 3,
        sessionIndex: 3,
        stationKind: "school_mock_90m",
        domainTag: "mock_exam",
        title: "Chặng 3: Thi thử Bộ 10 Đề V-ACT Đợt 1 + 10 Đề V-ACT Đợt 2 (150 phút/đề)",
        durationMinutes: 150,
        targetLessonCode: "VACT27_B01_LOGIC_SAP_XEP",
        mandatory: true,
      },
    ],
  },

  // --------------------------------------------------------------------------
  // KHÓA 7: LUYỆN THI ĐGNL CHUYÊN BIỆT ĐHSP TP.HCM H-SCA 2027 (5 CHUYÊN ĐỀ THI MÁY TÍNH + 20 ĐỀ, 0% TỰ LUẬN)
  // --------------------------------------------------------------------------
  {
    canonicalKey: "hsca_2027",
    preferredId: 30,
    defaultEnableEssayMode: false,
    title: "Bộ 20 Đề Toán Chuyên Biệt ĐH Sư Phạm TP.HCM (H-SCA 2027)",
    grade: "Lớp 12",
    productKind: "exam_pack",
    targetSegment: "hsca_10_10",
    storefrontShelf: "exam_10_10",
    storefrontOrder: 4,
    badgeText: "5 Chuyên đề Thi Máy Tính · Đủ 20 Đề H-SCA & 400 Video",
    priceVnd: 249000,
    listPriceVnd: 420000,
    advancedPriceVnd: 249000,
    summaryFourLines: [
      "Thiết kế chuẩn 100% cấu trúc 40 câu / 90 phút thi trực tiếp trên máy tính của ĐHSP TP.HCM (0% Tự luận giấy).",
      "5 Chuyên đề thực chiến rút từ 400 video H-SCA: Giải tích, Conic/Oxyz, Tổ hợp/Bayes, Chùm 5 câu Ngữ liệu & 5 câu Nhiều đáp án đúng.",
      "Chiến thuật săn trọn 10 câu tự gõ đáp số phân hóa cao (Câu 31–40) không mất điểm làm tròn.",
      "Gắn đủ 20/20 Đề Toán Chuyên biệt H-SCA bấm giờ 90 phút kèm câu tương tự Đổi số 1–1.",
    ],
    aiScanMonthlyQuota: 15,
    weeklyScheduleLabel: "3 buổi/tuần: 5 Chuyên đề Máy tính ĐHSP + Phòng thi 20 Đề H-SCA 90 phút",
    chapters: [
      {
        chapterCode: "HSCA27_THREE_PILLARS",
        position: 1,
        stageLabel: "Chặng 1 · Ba Trụ Cột Kiến Thức Toán H-SCA ĐHSP",
        title: "Cụm Chuyên đề 1–3: Giải tích Hàm ẩn · Hình Conic/Không gian/Oxyz · Tổ hợp – Bayes – Thống kê 2 dòng",
        summary: "Nắm chắc nền tảng và tốc độ biến đổi cho 20 câu 1 đáp án đúng cùng nền tảng tính toán của đề Toán chuyên biệt ĐHSP TP.HCM.",
        isElectiveChuyenDe: false,
        alwaysEnabledForGraduation: true,
        formulaTopicCodes: ["CD4_KSHS", "CD5_TICH_PHAN", "CD6_OXY_CONIC", "CD8_OXYZ", "CD9_THONG_KE_XAC_SUAT_KNTT"],
        weeklyDayPattern: "Thứ 2 · Thứ 5 · Thứ 7",
        lessons: [
          {
            lessonCode: "HSCA27_B01_GIAI_TICH_CHUYEN_SAU",
            position: 1,
            isFreePreview: true,
            title: "Chuyên đề 1: Giải tích Chuyên sâu — Khảo sát Hàm số, Tham số Cực trị, Mũ – Lôgarit & Tích phân",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Cô lập tham số tương giao $m = g(x)$, đếm cực trị hàm hợp $f(u(x))$ qua nghiệm bội lẻ và kỹ thuật tích phân hàm ẩn đối xứng đặc trưng của đề H-SCA.",
            videoUrl: "https://drive.google.com/file/d/19nuMPaqYZVCAItfkp1J_X_X-tMW92-5L/view",
            sceneTimeline: [
              { scene: 1, label: "Phân cảnh 1: Toàn cảnh 14–16 câu Giải tích trong đề thi máy tính H-SCA", startSec: 0.0, endSec: 57.4, durationSec: 57.4 },
              { scene: 2, label: "Phân cảnh 2: Đếm nhanh cực trị hàm hợp 45 giây & Đạo hàm ngược", startSec: 57.4, endSec: 111.7, durationSec: 54.3 },
              { scene: 3, label: "Phân cảnh 3: Giải mẫu 25 giây tích phân hàm chẵn đặc sản H-SCA", startSec: 111.7, endSec: 169.9, durationSec: 58.2 },
              { scene: 4, label: "Phân cảnh 4: Bảng chốt 3 đòn bẩy Giải tích H-SCA", startSec: 169.9, endSec: 204.6, durationSec: 34.7 },
            ],
            keyFormulasTex: [
              "f(x, m) = 0 \\Leftrightarrow m = g(x)",
              "\\int_{-m}^{m} \\frac{f(x)}{a^x + 1}\\,\\mathrm{d}x = \\int_{0}^{m} f(x)\\,\\mathrm{d}x\\ (f(-x) = f(x))",
            ],
            dangList: [
              { code: "HSCA_C1_D1", title: "Dạng 1: Tương giao đồ thị chứa tham số & Tiếp tuyến hàm Mũ – Lôgarit", focusNote: "Kiểm tra kỹ giá trị biên trên khoảng mở (a; b) hay đoạn đóng [a; b]." },
              { code: "HSCA_C1_D2", title: "Dạng 2: Nguyên hàm – Tích phân hàm ẩn f'(x)·g(f(x)) & Tính chất chẵn lẻ", focusNote: "Đưa về vi phân hàm hợp hoặc kiểm chứng ngược bằng đạo hàm tại x_0." },
            ],
            formulaCardCodes: ["CD4_KSHS", "CD5_TICH_PHAN", "CD11_CONG_THUC_GIAI_NHANH"],
            casioSkillCodes: [],
            essayTemplates: [],
            mandatoryPack: buildThreeObjectiveFormatPack({
              prefix: "HSCA27_B01",
              formulaTopicCode: "CD5_TICH_PHAN",
              dang1: "Tích phân hàm ẩn H-SCA",
              dang2: "Tham số cực trị & Tương giao H-SCA",
              mc1Prompt: "Cho hàm số $f(x)$ có đạo hàm liên tục trên $[0; 1]$ thỏa $f(0) = 1,\\ f(1) = 4$. Giá trị của $\\int_0^1 2f(x)f'(x)\\,\\mathrm{d}x$ bằng:",
              mc1Options: ["$15$", "$16$", "$3$", "$9$"],
              mc1Answer: "A",
              mc1Explain: "$\\int_0^1 2f(x)f'(x)\\,\\mathrm{d}x = \\left[f^2(x)\\right]_0^1 = 4^2 - 1^2 = 15$.",
              mc2Prompt: "Giá trị của tích phân $I = \\int_{-2}^{2} \\frac{x^2 + 1}{3^x + 1}\\,\\mathrm{d}x$ bằng:",
              mc2Options: ["$\\frac{14}{3}$", "$\\frac{28}{3}$", "$\\frac{10}{3}$", "$4$"],
              mc2Answer: "A",
              mc2Explain: "Vì $f(x) = x^2 + 1$ là hàm chẵn nên $I = \\int_0^2 (x^2 + 1)\\,\\mathrm{d}x = \\left[\\frac{x^3}{3} + x\\right]_0^2 = \\frac{8}{3} + 2 = \\frac{14}{3}$.",
              tfPrompt: "Cho hàm số $f(x) = x^3 - 3mx^2 + 3(m^2 - 1)x + 1$ với $m$ là tham số thực.",
              tfOptions: [
                "Đạo hàm của hàm số là $f'(x) = 3x^2 - 6mx + 3(m^2 - 1)$.",
                "Phương trình $f'(x) = 0$ luôn có hai nghiệm phân biệt $x = m - 1$ và $x = m + 1$ với mọi $m$.",
                "Khoảng cách giữa hai hoành độ cực trị luôn bằng $2$ với mọi $m$.",
                "Hàm số đạt cực đại tại $x = m + 1$ với mọi $m$.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "Do hệ số $a = 1 > 0$, hàm số đạt cực đại tại nghiệm nhỏ hơn $x = m - 1$ và cực tiểu tại $x = m + 1$.",
              saPrompt: "Cho hàm số liên tục $f(x) > 0$ thỏa $\\frac{f'(x)}{f(x)} = 2x$ với mọi $x \\in \\mathbb{R}$ và $f(0) = 1$. Tính giá trị $\\ln f(3)$.",
              saAnswer: "9",
              saExplain: "$(\\ln f(x))' = 2x \\Rightarrow \\ln f(3) - \\ln f(0) = [x^2]_0^3 = 9 \\Rightarrow \\ln f(3) = 9$.",
            }),
          },
          {
            lessonCode: "HSCA27_B02_HINH_CONIC_KHONG_GIAN_OXYZ",
            position: 2,
            title: "Chuyên đề 2: Hình học Phẳng Oxy (Ba đường Conic), Hình Không gian & Tọa độ Oxyz",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Tiêu điểm – tâm sai Elip/Hypebol/Parabol, thể tích chóp cụt đều – góc nhị diện $[P, d, Q]$ và phương pháp gắn hệ trục tọa độ $Oxyz$ giải nhanh hình không gian.",
            videoUrl: "https://drive.google.com/file/d/19e4JTHds4WFTWaqIa3xoQCt2dB3JfzU8/view",
            sceneTimeline: [
              { scene: 1, label: "Phân cảnh 1: Ba mảng Hình học liên thông Lớp 10 – 11 – 12 của đề H-SCA", startSec: 0.0, endSec: 67.5, durationSec: 67.5 },
              { scene: 2, label: "Phân cảnh 2: Tọa độ hóa hình không gian trong 60 giây tại chân đường cao", startSec: 67.5, endSec: 126.7, durationSec: 59.3 },
              { scene: 3, label: "Phân cảnh 3: Giải mẫu thể tích khối chóp cụt tứ giác đều ABCD.A'B'C'D'", startSec: 126.7, endSec: 198.9, durationSec: 72.2 },
              { scene: 4, label: "Phân cảnh 4: Bảng đối chiếu nhanh 3 đường Conic (Elip – Hypebol – Parabol)", startSec: 198.9, endSec: 235.1, durationSec: 36.2 },
            ],
            keyFormulasTex: [
              "V_{\\text{chóp cụt}} = \\frac{h}{3}\\left(S_1 + S_2 + \\sqrt{S_1 S_2}\\right)",
              "e_{\\text{Elip}} = \\frac{\\sqrt{a^2 - b^2}}{a} < 1,\\quad e_{\\text{Hypebol}} = \\frac{\\sqrt{a^2 + b^2}}{a} > 1",
            ],
            dangList: [
              { code: "HSCA_C2_D1", title: "Dạng 1: Tiêu cự, Tâm sai & Đường chuẩn của Elip – Hypebol – Parabol", focusNote: "Parabol y^2 = 2px có tiêu điểm F(p/2; 0) và khoảng cách từ F tới đường chuẩn bằng đúng p." },
              { code: "HSCA_C2_D2", title: "Dạng 2: Chóp cụt đều, Góc nhị diện & Cực trị khoảng cách trong Oxyz", focusNote: "Tận dụng tỷ số đổi điểm về chân đường cao hoặc tích có hướng trong Oxyz." },
            ],
            formulaCardCodes: ["CD6_OXY_CONIC", "CD7_HINH_KHONG_GIAN", "CD8_OXYZ"],
            casioSkillCodes: [],
            essayTemplates: [],
            mandatoryPack: buildThreeObjectiveFormatPack({
              prefix: "HSCA27_B02",
              formulaTopicCode: "CD6_OXY_CONIC",
              dang1: "Ba đường Conic Oxy H-SCA",
              dang2: "Hình không gian & Oxyz H-SCA",
              mc1Prompt: "Trong mặt phẳng $Oxy$, tiêu cự $2c$ của elip $(E): \\frac{x^2}{25} + \\frac{y^2}{9} = 1$ bằng:",
              mc1Options: ["$8$", "$4$", "$16$", "$\\sqrt{34}$"],
              mc1Answer: "A",
              mc1Explain: "$c = \\sqrt{25 - 9} = 4 \\Rightarrow$ tiêu cự $2c = 8$.",
              mc2Prompt: "Khối chóp cụt tứ giác đều có cạnh đáy lớn bằng $6$, cạnh đáy nhỏ bằng $2$ và chiều cao $h = 3$ có thể tích bằng:",
              mc2Options: ["$52$", "$40$", "$156$", "$48$"],
              mc2Answer: "A",
              mc2Explain: "$V = \\frac{3}{3}\\left(6^2 + 2^2 + \\sqrt{36 \\cdot 4}\\right) = 36 + 4 + 12 = 52$.",
              tfPrompt: "Trong không gian $Oxyz$, cho mặt cầu $(S): (x - 1)^2 + (y + 2)^2 + (z - 2)^2 = 25$ và mặt phẳng $(P): 2x - 2y + z + 1 = 0$.",
              tfOptions: [
                "Mặt cầu $(S)$ có tâm $I(1; -2; 2)$ và bán kính $R = 5$.",
                "Khoảng cách từ tâm $I$ đến mặt phẳng $(P)$ bằng $3$.",
                "Mặt phẳng $(P)$ cắt mặt cầu $(S)$ theo giao tuyến là một đường tròn.",
                "Bán kính đường tròn giao tuyến giữa $(P)$ và $(S)$ bằng $3$.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "$d(I,(P)) = \\frac{|2(1) - 2(-2) + 2 + 1|}{\\sqrt{4 + 4 + 1}} = \\frac{9}{3} = 3 < 5$, nên bán kính đường tròn giao tuyến là $r = \\sqrt{5^2 - 3^2} = 4 \\neq 3$.",
              saPrompt: "Trong mặt phẳng $Oxy$, khoảng cách từ tiêu điểm $F$ đến đường chuẩn $\\Delta$ của parabol $(P): y^2 = 12x$ bằng bao nhiêu?",
              saAnswer: "6",
              saExplain: "$y^2 = 2px = 12x \\Rightarrow p = 6$, khoảng cách từ $F$ đến đường chuẩn bằng $p = 6$.",
            }),
          },
          {
            lessonCode: "HSCA27_B03_TO_HOP_BAYES_THONG_KE_DO_THI",
            position: 3,
            title: "Chuyên đề 3: Tổ hợp Đếm, Xác suất Bayes, Thống kê Bảng 2 dòng KNTT & Đồ thị Tối ưu",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Khai triển Nhị thức Newton, nguyên lý bù trừ, xác suất có điều kiện – Bayes, tứ phân vị mẫu ghép nhóm 2 dòng KNTT và đường đi ngắn nhất Dijkstra.",
            videoUrl: "https://drive.google.com/file/d/1Q8qo6Z5vtKIAzR_ZcxSNst8bbd-DtRPs/view",
            sceneTimeline: [
              { scene: 1, label: "Phân cảnh 1: 4 trụ cột: Nhị thức Newton, Đếm bù trừ, Bayes & Lý thuyết đồ thị", startSec: 0.0, endSec: 72.2, durationSec: 72.2 },
              { scene: 2, label: "Phân cảnh 2: 2 bẫy mất trắng điểm câu điền số Tổ hợp – Xác suất", startSec: 72.2, endSec: 126.4, durationSec: 54.2 },
              { scene: 3, label: "Phân cảnh 3: Giải mẫu bài toán Bayes chuyển bi giữa Hộp I và Hộp II", startSec: 126.4, endSec: 202.4, durationSec: 75.9 },
              { scene: 4, label: "Phân cảnh 4: 3 quy tắc bỏ túi & Chuẩn làm tròn câu điền đáp số H-SCA", startSec: 202.4, endSec: 238.9, durationSec: 36.6 },
            ],
            keyFormulasTex: [
              "T_{k+1} = C_n^k a^{n-k} b^k",
              "|A \\cup B| = |A| + |B| - |A \\cap B|",
            ],
            dangList: [
              { code: "HSCA_C3_D1", title: "Dạng 1: Đếm có ràng buộc, Phần bù & Hệ số Nhị thức Newton", focusNote: "Khi chia thành các nhóm không phân biệt thứ tự có cùng số người, nhớ chia giai thừa số nhóm trùng." },
              { code: "HSCA_C3_D2", title: "Dạng 2: Xác suất toàn phần – Bayes & Đường đi ngắn nhất Dijkstra", focusNote: "Vẽ sơ đồ cây 2 bước và kiểm tra tổng xác suất nhánh gốc bằng 1." },
            ],
            formulaCardCodes: ["CD9_THONG_KE_XAC_SUAT_KNTT", "CD10_TOI_UU_DIJKSTRA"],
            casioSkillCodes: [],
            essayTemplates: [],
            mandatoryPack: buildThreeObjectiveFormatPack({
              prefix: "HSCA27_B03",
              formulaTopicCode: "CD9_THONG_KE_XAC_SUAT_KNTT",
              dang1: "Tổ hợp & Nhị thức Newton H-SCA",
              dang2: "Xác suất Bayes & Đồ thị H-SCA",
              mc1Prompt: "Hệ số của $x^3$ trong khai triển nhị thức $(2x + 1)^5$ bằng:",
              mc1Options: ["$80$", "$40$", "$10$", "$16$"],
              mc1Answer: "A",
              mc1Explain: "Số hạng chứa $x^3$ là $C_5^3 (2x)^3 \\cdot 1^2 = 10 \\cdot 8 x^3 = 80x^3$.",
              mc2Prompt: "Độ dài đường đi ngắn nhất từ đỉnh $A$ đến đỉnh $D$ trên mạng đường một chiều có trọng số $AC = 3,\\ CB = 2,\\ AB = 7,\\ BD = 4,\\ CD = 8$ là:",
              mc2Options: ["$9$", "$11$", "$10$", "$12$"],
              mc2Answer: "A",
              mc2Explain: "Lộ trình tối ưu $A \\to C \\to B \\to D$ có tổng độ dài $3 + 2 + 4 = 9$.",
              tfPrompt: "Gieo đồng thời hai con xúc xắc cân đối và đồng chất.",
              tfOptions: [
                "Không gian mẫu có $36$ phần tử.",
                "Xác suất để tổng số chấm bằng $7$ là $\\frac{1}{6}$.",
                "Xác suất để cả hai con cùng xuất hiện mặt chẵn là $\\frac{1}{4}$.",
                "Biết tổng số chấm bằng $7$, xác suất có một con xuất hiện mặt $1$ chấm là $\\frac{1}{6}$.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "Trong $6$ cặp có tổng bằng $7$ có $2$ cặp $(1;6), (6;1)$ chứa mặt $1$ chấm $\\Rightarrow P = \\frac{2}{6} = \\frac{1}{3} \\neq \\frac{1}{6}$.",
              saPrompt: "Có bao nhiêu số tự nhiên gồm $4$ chữ số đôi một khác nhau được lập từ các chữ số $1, 2, 3, 4, 5$?",
              saAnswer: "120",
              saExplain: "$A_5^4 = 5 \\cdot 4 \\cdot 3 \\cdot 2 = 120$.",
            }),
          },
        ],
      },
      {
        chapterCode: "HSCA27_COMPUTER_SPECIAL_FORMATS",
        position: 2,
        stageLabel: "Chặng 2 · Hai Dạng Thức Phân Hóa Riêng Trên Máy Tính ĐHSP",
        title: "Cụm Chuyên đề 4–5: Chùm 5 Câu Ngữ Liệu Tổng Hợp (Câu 26–30) · 5 Câu Nhiều Đáp Án Đúng & 10 Câu Điền Số",
        summary: "Chiến thuật bóc lõi ngữ liệu dài và phương pháp rà từng mệnh đề tránh mất điểm ở dạng Checkbox nhiều đáp án đúng & gõ đáp số trực tiếp.",
        isElectiveChuyenDe: false,
        alwaysEnabledForGraduation: true,
        formulaTopicCodes: ["CD2_PT_LG_MU_LOGA", "CD4_KSHS", "CD11_CONG_THUC_GIAI_NHANH"],
        weeklyDayPattern: "Thứ 2 · Thứ 5 · Thứ 7",
        lessons: [
          {
            lessonCode: "HSCA27_B04_MO_HINH_NGU_LIEU_TONG_HOP",
            position: 4,
            title: "Chuyên đề 4: Mô hình Hóa Thực tế & Chùm 5 Câu Khai Thác Ngữ Liệu Tổng Hợp (Câu 26–30)",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Phương pháp 'Đọc bóc lõi 60 giây' rút hàm gốc $f(t)$, đơn vị và miền biến số từ đoạn ngữ liệu 15 dòng (dao động điều hòa, dược động học, tăng trưởng Logistic, tối ưu chi phí).",
            videoUrl: "https://drive.google.com/file/d/1QiYmvBKih2Q8lorWtbRlKNBzEZ_0OwXc/view",
            sceneTimeline: [
              { scene: 1, label: "Phân cảnh 1: Giải phẫu chùm Câu 26–30 & 3 mô hình hàm số thực tế", startSec: 0.0, endSec: 62.0, durationSec: 62.0 },
              { scene: 2, label: "Phân cảnh 2: Chiến thuật Đọc bóc lõi 60 giây & Dồn khối 12 phút", startSec: 62.0, endSec: 114.2, durationSec: 52.2 },
              { scene: 3, label: "Phân cảnh 3: Giải mẫu chùm dược động học C(t) = 12t / (t² + 4)", startSec: 114.2, endSec: 190.3, durationSec: 76.1 },
              { scene: 4, label: "Phân cảnh 4: Cảnh báo bẫy câu 30 cuối chùm: Khoảng Δt khác Thời điểm t2", startSec: 190.3, endSec: 223.8, durationSec: 33.5 },
            ],
            keyFormulasTex: [
              "h(t) = A\\cos(\\omega t + \\varphi) + B \\implies T = \\frac{2\\pi}{\\omega},\\ h_{\\max} = B + |A|",
              "N(t) = \\frac{K}{1 + C e^{-rt}} \\implies \\lim_{t \\to +\\infty} N(t) = K",
            ],
            dangList: [
              { code: "HSCA_C4_D1", title: "Dạng 1: Mô hình Lượng giác Thủy triều / Dao động & Dược động học C(t)", focusNote: "Hai câu đầu chùm (26–27) luôn là thế số trực tiếp, ăn điểm chắc chắn trước." },
              { code: "HSCA_C4_D2", title: "Dạng 2: Khoảng thời gian thỏa mãn bất phương trình ngưỡng thực tế", focusNote: "Khoảng thời gian kéo dài là Δt = t_2 - t_1, không trả lời nhầm thành t_2!" },
            ],
            formulaCardCodes: ["CD2_PT_LG_MU_LOGA", "CD4_KSHS"],
            casioSkillCodes: [],
            essayTemplates: [],
            mandatoryPack: buildThreeObjectiveFormatPack({
              prefix: "HSCA27_B04",
              formulaTopicCode: "CD4_KSHS",
              dang1: "Khai thác ngữ liệu mô hình hàm số H-SCA",
              dang2: "Khoảng thời gian & Tốc độ tức thời H-SCA",
              mc1Prompt: "Nồng độ một loại thuốc trong máu bệnh nhân sau $t$ giờ tiêm ($t \\ge 0$) được cho bởi $C(t) = \\frac{12t}{t^2 + 4}\\ (\\text{mg/L})$. Nồng độ thuốc trong máu đạt giá trị lớn nhất tại thời điểm:",
              mc1Options: ["$t = 2$ giờ", "$t = 4$ giờ", "$t = 3$ giờ", "$t = 1$ giờ"],
              mc1Answer: "A",
              mc1Explain: "$C'(t) = \\frac{48 - 12t^2}{(t^2 + 4)^2} = 0 \\Leftrightarrow t = 2$ giờ ($t \\ge 0$), khi đó $C_{\\max} = 3\\text{ mg/L}$.",
              mc2Prompt: "Mực nước tại một cửa biển theo giờ $t$ trong ngày được mô hình bởi $h(t) = 3\\cos\\left(\\frac{\\pi t}{6}\\right) + 5\\ (\\text{m})$. Chênh lệch giữa mực nước cao nhất và thấp nhất trong ngày là:",
              mc2Options: ["$6\\text{ m}$", "$3\\text{ m}$", "$8\\text{ m}$", "$5\\text{ m}$"],
              mc2Answer: "A",
              mc2Explain: "$h_{\\max} = 5 + 3 = 8\\text{ m}$, $h_{\\min} = 5 - 3 = 2\\text{ m} \\Rightarrow h_{\\max} - h_{\\min} = 6\\text{ m}$.",
              tfPrompt: "Xét tiếp mô hình nồng độ thuốc $C(t) = \\frac{12t}{t^2 + 4}\\ (\\text{mg/L})$ với $t \\ge 0$ (giờ). Biết thuốc phát huy hiệu quả điều trị khi nồng độ từ $2{,}4\\text{ mg/L}$ trở lên.",
              tfOptions: [
                "Sau $1$ giờ tiêm, nồng độ thuốc vừa đạt ngưỡng $2{,}4\\text{ mg/L}$.",
                "Nồng độ thuốc cao nhất đạt được là $3\\text{ mg/L}$.",
                "Thuốc duy trì hiệu quả điều trị trên đoạn thời gian $t \\in [1; 4]$.",
                "Tổng khoảng thời gian thuốc duy trì hiệu quả điều trị là $4$ giờ.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "Trên đoạn $[1; 4]$, khoảng thời gian thuốc duy trì hiệu quả kéo dài $4 - 1 = 3$ giờ (không phải $4$ giờ).",
              saPrompt: "Quần thể sinh vật trong khu bảo tồn tăng trưởng theo mô hình Logistic $N(t) = \\frac{1800}{1 + 8e^{-0{,}5t}}$ ($t \\ge 0$, tính bằng năm). Sức chứa tối đa của khu bảo tồn khi $t \\to +\\infty$ là bao nhiêu cá thể?",
              saAnswer: "1800",
              saExplain: "Khi $t \\to +\\infty$, $e^{-0{,}5t} \\to 0 \\Rightarrow \\lim_{t \\to +\\infty} N(t) = 1800$ cá thể.",
            }),
          },
          {
            lessonCode: "HSCA27_B05_NHIEU_DAP_AN_VA_DIEN_SO",
            position: 5,
            title: "Chuyên đề 5: Chiến thuật 5 Câu Nhiều Phương Án Đúng (Câu 21–25) & 10 Câu Điền Đáp Số Khó (Câu 31–40)",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Phân bổ chuẩn 90 phút trên phần mềm thi H-SCA, kỹ thuật tách từng phương án Checkbox thành mệnh đề Đúng/Sai độc lập và lưu biến STO chống sai số làm tròn khi gõ đáp số.",
            videoUrl: "https://drive.google.com/file/d/1eyei7H_MqPQR4n5IA-cUId6rstIJqlGr/view",
            sceneTimeline: [
              { scene: 1, label: "Phân cảnh 1: Cơ chế ô vuông Checkbox & Lộ trình phân bổ 90 phút H-SCA", startSec: 0.0, endSec: 61.7, durationSec: 61.7 },
              { scene: 2, label: "Phân cảnh 2: 3 vũ khí tăng tốc: Mệnh đề đối lập, Phản ví dụ & Biến nhớ STO", startSec: 61.7, endSec: 117.1, durationSec: 55.5 },
              { scene: 3, label: "Phân cảnh 3: Giải mẫu câu Nhiều phương án đúng: Hai chất điểm dao động", startSec: 117.1, endSec: 209.5, durationSec: 92.3 },
              { scene: 4, label: "Phân cảnh 4: Quy trình 5 phút cuối rà cờ Flag & Khép lại bộ H-SCA", startSec: 209.5, endSec: 240.5, durationSec: 31.1 },
            ],
            keyFormulasTex: [
              "d(t) = |x_1(t) - x_2(t)|",
              "\\text{Thứ tự tối ưu 90p: Câu 1–20 } \\to \\text{ Câu 31–40 } \\to \\text{ Câu 21–25 } \\to \\text{ Câu 26–30}",
            ],
            dangList: [
              { code: "HSCA_C5_D1", title: "Dạng 1: Xử lý 5 câu Trắc nghiệm Nhiều phương án đúng (Câu 21–25)", focusNote: "Thử giá trị đặc biệt để loại nhanh mệnh đề sai; kiểm đủ cả 4 ý A, B, C, D." },
              { code: "HSCA_C5_D2", title: "Dạng 2: 10 câu Tự gõ đáp số phân hóa cao (Câu 31–40)", focusNote: "Tuyệt đối không làm tròn ở bước trung gian; lưu vào biến A, B, C trên Casio." },
            ],
            formulaCardCodes: ["CD4_KSHS", "CD11_CONG_THUC_GIAI_NHANH"],
            casioSkillCodes: [],
            essayTemplates: [],
            mandatoryPack: buildThreeObjectiveFormatPack({
              prefix: "HSCA27_B05",
              formulaTopicCode: "CD11_CONG_THUC_GIAI_NHANH",
              dang1: "Kiểm định đa mệnh đề Câu 21–25 H-SCA",
              dang2: "Tính toán điền đáp số Câu 31–40 H-SCA",
              mc1Prompt: "Hai chất điểm dao động trên trục $Ox$ với li độ $x_1(t) = 2\\sin t$ và $x_2(t) = \\sin 2t$ ($t > 0$). Thời điểm đầu tiên (với $t > 0$) hai chất điểm gặp nhau là:",
              mc1Options: ["$t = \\pi$", "$t = \\frac{\\pi}{2}$", "$t = \\frac{2\\pi}{3}$", "$t = 2\\pi$"],
              mc1Answer: "A",
              mc1Explain: "$2\\sin t = 2\\sin t\\cos t \\Leftrightarrow 2\\sin t(1 - \\cos t) = 0 \\Leftrightarrow \\sin t = 0 \\Rightarrow$ nghiệm dương nhỏ nhất là $t = \\pi$.",
              mc2Prompt: "Khi làm bài thi Toán H-SCA $40$ câu / $90$ phút trên máy tính, chiến thuật nào dưới đây giúp hạn chế tối đa sai số làm tròn ở nhóm câu $31–40$?",
              mc2Options: [
                "Lưu kết quả trung gian vào biến nhớ A, B, C trên máy tính và chỉ làm tròn một lần ở đáp số cuối.",
                "Làm tròn mọi kết quả trung gian về $1$ chữ số thập phân cho gọn.",
                "Đổi tất cả hằng số $\\pi$ và $\\sqrt{2}$ thành $3{,}1$ và $1{,}4$ ngay từ bước đầu.",
                "Bỏ qua yêu cầu hàng làm tròn của đề bài.",
              ],
              mc2Answer: "A",
              mc2Explain: "Làm tròn trung gian gây lệch chữ số cuối ở câu gõ đáp số tự động trên máy tính.",
              tfPrompt: "Xét tiếp hai chất điểm có tọa độ $x_1(t) = 2\\sin t$ và $x_2(t) = \\sin 2t$ ($t \\in \\mathbb{R}$) như dạng câu nhiều phương án đúng Câu 21–25 của đề H-SCA.",
              tfOptions: [
                "Khoảng cách giữa hai chất điểm là $d(t) = |2\\sin t - \\sin 2t|$.",
                "Hàm khoảng cách $d(t)$ tuần hoàn với chu kỳ $2\\pi$.",
                "Tại $t = \\frac{2\\pi}{3}$, khoảng cách giữa hai chất điểm bằng $\\frac{3\\sqrt{3}}{2}$.",
                "Khoảng cách lớn nhất giữa hai chất điểm bằng $3$.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "Khảo sát $g(t) = 2\\sin t - \\sin 2t$ cho $|g(t)|_{\\max} = \\frac{3\\sqrt{3}}{2} \\approx 2{,}60$ đạt tại $\\cos t = -\\frac{1}{2}$, không đạt tới $3$.",
              saPrompt: "Tìm giá trị lớn nhất của khoảng cách $d(t) = |2\\sin t - \\sin 2t|$ giữa hai chất điểm trên (làm tròn kết quả đến hàng phần mười).",
              saAnswer: "2,6",
              saExplain: "$d_{\\max} = \\frac{3\\sqrt{3}}{2} \\approx 2{,}598 \\approx 2{,}6$.",
            }),
          },
        ],
      },
    ],
    pacingStations: [
      {
        stationCode: "HSCA_W1_PILLARS",
        weekNumber: 1,
        sessionIndex: 1,
        stationKind: "topic_review",
        domainTag: "algebra",
        title: "Chặng 1: Ba trụ cột Giải tích, Conic/Oxyz & Tổ hợp – Bayes H-SCA (Chuyên đề 1–3)",
        durationMinutes: 60,
        targetLessonCode: "HSCA27_B01_GIAI_TICH_CHUYEN_SAU",
        mandatory: true,
      },
      {
        stationCode: "HSCA_W2_FORMATS",
        weekNumber: 2,
        sessionIndex: 2,
        stationKind: "topic_review",
        domainTag: "mock_exam",
        title: "Chặng 2: Luyện riêng Chùm 5 câu Ngữ liệu & 5 câu Nhiều đáp án đúng (Chuyên đề 4–5)",
        durationMinutes: 60,
        targetLessonCode: "HSCA27_B04_MO_HINH_NGU_LIEU_TONG_HOP",
        mandatory: true,
      },
      {
        stationCode: "HSCA_W3_MOCK_20",
        weekNumber: 3,
        sessionIndex: 3,
        stationKind: "school_mock_90m",
        domainTag: "mock_exam",
        title: "Chặng 3: Thực chiến Trọn Bộ 20 Đề Toán Chuyên Biệt ĐHSP TP.HCM (90 phút/đề trên máy)",
        durationMinutes: 90,
        targetLessonCode: "HSCA27_B01_GIAI_TICH_CHUYEN_SAU",
        mandatory: true,
      },
    ],
  },

  // --------------------------------------------------------------------------
  // KHÓA 8: DIGITAL SAT MATH 800 (5 CHUYÊN ĐỀ CHUẨN 4 DOMAIN COLLEGE BOARD + DESMOS + 20 ĐỀ, 0% TỰ LUẬN)
  // --------------------------------------------------------------------------
  {
    canonicalKey: "digital_sat_800",
    preferredId: 25,
    defaultEnableEssayMode: false,
    title: "Bộ 20 Đề Toán Tiếng Anh Digital SAT Math (Chuẩn Thi Máy Tính)",
    grade: "Lớp 12",
    productKind: "exam_pack",
    targetSegment: "sat_math",
    storefrontShelf: "exam_10_10",
    storefrontOrder: 5,
    badgeText: "4 Domains College Board + Desmos · 20 Đề & 363 Video",
    priceVnd: 399000,
    listPriceVnd: 799000,
    advancedPriceVnd: 399000,
    summaryFourLines: [
      "Chuẩn 100% khung College Board Hoa Kỳ: Algebra (35%), Advanced Math (35%), Data Analysis (15%) & Geometry/Trig (15%).",
      "Chuyên đề thứ 5 chuyên sâu Máy tính đồ thị Desmos Bluebook & quy tắc nhập ô SPR chinh phục mốc 750–800.",
      "Rút trực tiếp từ kho 363 video Digital SAT Math song ngữ, lọc sạch 0% lẫn Đạo hàm/Tích phân/Oxyz ngoài khung SAT.",
      "Trọn bộ 20 Đề Digital SAT Math thích ứng 2 Module (44 câu / 70 phút) tích hợp máy tính Desmos.",
    ],
    aiScanMonthlyQuota: 15,
    weeklyScheduleLabel: "3 buổi/tuần: 4 Domains College Board + Desmos Mastery + 20 Đề Bluebook",
    chapters: [
      {
        chapterCode: "SAT800_CORE_70PCT",
        position: 1,
        stageLabel: "Part 1 · Core 70% of SAT Math (Domains 1 & 2)",
        title: "Domain 1: Algebra (35%) & Domain 2: Advanced Math (35%)",
        summary: "Nắm trọn 26–30/44 câu mỗi đề Digital SAT: Phương trình & hệ tuyến tính, bất phương trình, hàm bậc hai Parabol, hàm mũ tăng trưởng và biến đổi phi tuyến.",
        isElectiveChuyenDe: false,
        alwaysEnabledForGraduation: true,
        formulaTopicCodes: ["CD0_NEN_TANG", "CD1_MU_LOGA"],
        weeklyDayPattern: "Tue · Thu · Sun (Bluebook Adaptive)",
        lessons: [
          {
            lessonCode: "SAT800_B01_DOMAIN1_ALGEBRA",
            position: 1,
            isFreePreview: true,
            title: "Chuyên đề 1 — Domain 1: Algebra (Phương trình, Hệ Tuyến tính & Bất phương trình — 35% đề thi)",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Slope-intercept form $y = mx + b$, điều kiện hệ vô nghiệm (*no solution*) $\\frac{a_1}{a_2} = \\frac{b_1}{b_2} \\neq \\frac{c_1}{c_2}$, vô số nghiệm (*infinitely many solutions*) và miền nghiệm bất phương trình trên Desmos.",
            videoUrl: "https://drive.google.com/file/d/1rWMpR3Von8fOjD1sJJSizZeQaRrPH1vg/view",
            sceneTimeline: [
              { scene: 1, label: "Phân cảnh 1: Cơ chế Adaptive 2 Modules & Khung công thức SAT Algebra", startSec: 0.0, endSec: 75.7, durationSec: 75.7 },
              { scene: 2, label: "Phân cảnh 2: 2 bẫy tốc độ SAT Algebra: Tổ hợp ẩn & Tỉ số hệ số lẻ", startSec: 75.7, endSec: 137.6, durationSec: 61.9 },
              { scene: 3, label: "Phân cảnh 3: Giải mẫu song ngữ SAT: Hệ phương trình Has No Solution", startSec: 137.6, endSec: 202.6, durationSec: 65.0 },
              { scene: 4, label: "Phân cảnh 4: Từ điển dịch nhanh Word Problems sang y = mx + b", startSec: 202.6, endSec: 233.7, durationSec: 31.1 },
            ],
            keyFormulasTex: [
              "y = mx + b,\\quad m = \\frac{y_2 - y_1}{x_2 - x_1}",
              "\\text{No solution: } \\frac{a_1}{a_2} = \\frac{b_1}{b_2} \\neq \\frac{c_1}{c_2}",
              "\\text{Perpendicular slopes: } m_1 \\cdot m_2 = -1",
            ],
            dangList: [
              { code: "SAT_C1_D1", title: "Type 1: Linear Systems with No Solution / Infinitely Many Solutions", focusNote: "Lập tỉ số a1/a2 = b1/b2 nhanh và chính xác hơn kéo slider khi hằng số k là phân số." },
              { code: "SAT_C1_D2", title: "Type 2: Linear Functions in Context & Systems of Inequalities", focusNote: "Slope m = tốc độ thay đổi trên 1 đơn vị x; y-intercept b = giá trị khởi đầu tại x = 0." },
            ],
            formulaCardCodes: ["CD0_NEN_TANG"],
            casioSkillCodes: [],
            essayTemplates: [],
            mandatoryPack: buildThreeObjectiveFormatPack({
              prefix: "SAT800_B01",
              formulaTopicCode: "CD0_NEN_TANG",
              dang1: "SAT Domain 1 · Linear Systems",
              dang2: "SAT Domain 1 · Slope & Inequalities",
              mc1Prompt: "In the system of linear equations $3x + 6y = 15$ and $kx + 10y = 20$, $k$ is a constant. If the system has **no solution**, what is the value of $k$?",
              mc1Options: ["$5$", "$3$", "$6$", "$10$"],
              mc1Answer: "A",
              mc1Explain: "For no solution, $\\frac{3}{k} = \\frac{6}{10} \\neq \\frac{15}{20} \\Rightarrow 6k = 30 \\Rightarrow k = 5$.",
              mc2Prompt: "In the $xy$-plane, line $\\ell$ passes through $(4, -1)$ and is perpendicular to the line $y = x + 5$. Which equation defines line $\\ell$?",
              mc2Options: ["$y = -x + 3$", "$y = -x - 5$", "$y = x - 5$", "$y = -x + 5$"],
              mc2Answer: "A",
              mc2Explain: "Perpendicular to slope $1 \\Rightarrow m = -1$. Passing through $(4, -1)$: $-1 = -4 + b \\Rightarrow b = 3 \\Rightarrow y = -x + 3$.",
              tfPrompt: "A technician charges a one-time diagnostic fee plus an hourly labor rate. The total cost, in dollars, for $h$ hours of work is modeled by $C(h) = 65h + 40$.",
              tfOptions: [
                "The one-time diagnostic fee is $40$ dollars.",
                "The hourly labor rate is $65$ dollars per hour.",
                "For $3$ hours of labor, the total cost is $235$ dollars.",
                "If the technician works $2$ additional hours, the total cost increases by $105$ dollars.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "$2$ additional hours increase the cost by $2 \\cdot 65 = 130$ dollars (not $105$).",
              saPrompt: "If $4x - 2y = 18$, what is the value of $6x - 3y$?",
              saAnswer: "27",
              saExplain: "Multiply both sides of $4x - 2y = 18$ by $\\frac{3}{2}$: $6x - 3y = 18 \\cdot \\frac{3}{2} = 27$.",
            }),
          },
          {
            lessonCode: "SAT800_B02_DOMAIN2_ADVANCED_MATH",
            position: 2,
            title: "Chuyên đề 2 — Domain 2: Advanced Math (Hàm Bậc hai Parabol, Hàm Mũ & Biểu thức Phi tuyến — 35% đề thi)",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Ba dạng phương trình Parabol (*Standard, Vertex, Factored*), biệt thức $\\Delta = b^2 - 4ac$, định lý Viète, hàm mũ theo chu kỳ $a(1 \\pm r)^{t/T}$ và khử nghiệm ngoại lai phương trình căn.",
            videoUrl: "https://drive.google.com/file/d/1QQmEc26raAGhr-FhvjJsGxJEGi7k4JXC/view",
            sceneTimeline: [
              { scene: 1, label: "Phân cảnh 1: 3 dạng Parabol SAT, Discriminant Δ & Hàm mũ chu kỳ T", startSec: 0.0, endSec: 76.8, durationSec: 76.8 },
              { scene: 2, label: "Phân cảnh 2: 2 bẫy Hard Module 2: Số mũ t/T & Nghiệm ngoại lai căn thức", startSec: 76.8, endSec: 132.1, durationSec: 55.3 },
              { scene: 3, label: "Phân cảnh 3: Giải mẫu Hard Module 2: Parabol tiếp xúc trục hoành (Δ = 0)", startSec: 132.1, endSec: 191.7, durationSec: 59.6 },
              { scene: 4, label: "Phân cảnh 4: Mẹo trục đối xứng 3 giây: f(x1) = f(x2) => h = (x1 + x2)/2", startSec: 191.7, endSec: 217.1, durationSec: 25.4 },
            ],
            keyFormulasTex: [
              "f(x) = a(x - h)^2 + k,\\quad h = -\\frac{b}{2a}",
              "\\Delta = b^2 - 4ac = 0 \\iff \\text{exactly 1 real solution}",
              "P(t) = P_0(1 \\pm r)^{t / T}",
            ],
            dangList: [
              { code: "SAT_C2_D1", title: "Type 1: Quadratic Vertex Form, Vieta's Sum/Product & Discriminant", focusNote: "Đề hỏi biểu thức hiện sẵn cực trị dưới dạng hằng số -> chọn đúng Vertex Form a(x - h)^2 + k." },
              { code: "SAT_C2_D2", title: "Type 2: Exponential Growth/Decay & Radical/Rational Equations", focusNote: "Tăng gấp 3 mỗi 4 năm -> số mũ là t/4 (không phải 4t)." },
            ],
            formulaCardCodes: ["CD0_NEN_TANG", "CD1_MU_LOGA"],
            casioSkillCodes: [],
            essayTemplates: [],
            mandatoryPack: buildThreeObjectiveFormatPack({
              prefix: "SAT800_B02",
              formulaTopicCode: "CD0_NEN_TANG",
              dang1: "SAT Domain 2 · Quadratics",
              dang2: "SAT Domain 2 · Exponentials & Radicals",
              mc1Prompt: "Which of the following equivalent forms of $f(x) = 2x^2 - 12x + 25$ displays the minimum value of $f$ as a constant or coefficient?",
              mc1Options: [
                "$f(x) = 2(x - 3)^2 + 7$",
                "$f(x) = 2(x^2 - 6x) + 25$",
                "$f(x) = 2x(x - 6) + 25$",
                "$f(x) = 2(x - 6)^2 - 47$",
              ],
              mc1Answer: "A",
              mc1Explain: "Completing the square: $2(x^2 - 6x + 9) + 7 = 2(x - 3)^2 + 7$, displaying minimum value $7$ at $x = 3$.",
              mc2Prompt: "A bacteria culture starts with $500$ cells and triples every $4$ hours. Which function models the number of cells $t$ hours after the start?",
              mc2Options: [
                "$N(t) = 500(3)^{t/4}$",
                "$N(t) = 500(3)^{4t}$",
                "$N(t) = 500(4)^{t/3}$",
                "$N(t) = 1500^{t/4}$",
              ],
              mc2Answer: "A",
              mc2Explain: "When $t = 4$, the exponent must equal $1$ so the population triples once: $500(3)^{t/4}$.",
              tfPrompt: "Consider the quadratic function $f(x) = x^2 + bx + 16$, where $b > 0$ is a constant.",
              tfOptions: [
                "If $b = 8$, the graph of $y = f(x)$ intersects the $x$-axis at exactly one point.",
                "For all $b > 0$, the product of the solutions to $f(x) = 0$ is $16$.",
                "If $b = 10$, the solutions to $f(x) = 0$ are $x = -2$ and $x = -8$.",
                "If $f(-7) = f(1)$, then $b = 8$.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "If $f(-7) = f(1)$, the vertex $x$-coordinate is $h = \\frac{-7 + 1}{2} = -3 = -\\frac{b}{2} \\Rightarrow b = 6 \\neq 8$.",
              saPrompt: "For the quadratic function $g(x) = 2x^2 + bx + 18$ ($b > 0$), the graph of $y = g(x)$ is tangent to the $x$-axis. What is the value of $b$?",
              saAnswer: "12",
              saExplain: "$\\Delta = b^2 - 4(2)(18) = b^2 - 144 = 0 \\Rightarrow b = 12$ (since $b > 0$).",
            }),
          },
        ],
      },
      {
        chapterCode: "SAT800_DATA_GEO_DESMOS",
        position: 2,
        stageLabel: "Part 2 · Domains 3 & 4 (30%) + Bluebook Desmos 800 Mastery",
        title: "Data Analysis (15%) · Geometry & Trig (15%) · Tuyệt kỹ Desmos Bluebook & SPR",
        summary: "Xử lý trọn vẹn Thống kê – Xác suất – Đường tròn – Lượng giác vuông và 5 tuyệt kỹ Desmos giải gọn câu khó Module 2 dưới 25 giây.",
        isElectiveChuyenDe: false,
        alwaysEnabledForGraduation: true,
        formulaTopicCodes: ["CD6_OXY_CONIC", "CD9_THONG_KE_XAC_SUAT_KNTT"],
        weeklyDayPattern: "Tue · Thu · Sun (Bluebook Adaptive)",
        lessons: [
          {
            lessonCode: "SAT800_B03_DOMAIN3_DATA_ANALYSIS",
            position: 3,
            title: "Chuyên đề 3 — Domain 3: Problem-Solving & Data Analysis (Tỉ lệ, Phần trăm, Thống kê & Xác suất — 15% đề thi)",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Phân biệt *'p% of B'* với *'p% greater than B'*, tác động của giá trị ngoại lai (*outlier*) lên Mean/Median, nhận diện độ lệch chuẩn (*standard deviation*), bảng 2 chiều và *margin of error*.",
            videoUrl: "https://drive.google.com/file/d/1NHiti2zAImWlLI82MRByZ59-9AJkVthu/view",
            sceneTimeline: [
              { scene: 1, label: "Phân cảnh 1: 4 mảnh ghép Domain 3: Câu chữ Phần trăm, Đơn vị, Thống kê & Xác suất", startSec: 0.0, endSec: 62.1, durationSec: 62.1 },
              { scene: 2, label: "Phân cảnh 2: 3 câu lý thuyết ăn điểm 15 giây: Outlier, Standard Deviation & Margin of Error", startSec: 62.1, endSec: 124.2, durationSec: 62.0 },
              { scene: 3, label: "Phân cảnh 3: Giải mẫu bẫy Module 2: 150% greater than B", startSec: 124.2, endSec: 187.4, durationSec: 63.2 },
              { scene: 4, label: "Phân cảnh 4: Tuyệt chiêu hàm mean() & median() trên Desmos Bluebook", startSec: 187.4, endSec: 216.2, durationSec: 28.9 },
            ],
            keyFormulasTex: [
              "A \\text{ is } p\\% \\text{ greater than } B \\iff A = \\left(1 + \\frac{p}{100}\\right)B",
              "\\text{Sample size } n \\uparrow \\implies \\text{Margin of error } \\downarrow",
            ],
            dangList: [
              { code: "SAT_C3_D1", title: "Type 1: Chained Percentages & Unit Conversions (Square/Cubic Units)", focusNote: "150% greater than B nghĩa là nhân (1 + 1.5) = 2.5B, tuyệt đối không nhân 1.5!" },
              { code: "SAT_C3_D2", title: "Type 2: Center/Spread (Mean, Median, SD), Two-Way Tables & Margin of Error", focusNote: "Cộng cùng hằng số c vào mọi phần tử làm Mean/Median tăng c nhưng Standard Deviation KHÔNG ĐỔI." },
            ],
            formulaCardCodes: ["CD9_THONG_KE_XAC_SUAT_KNTT"],
            casioSkillCodes: [],
            essayTemplates: [],
            mandatoryPack: buildThreeObjectiveFormatPack({
              prefix: "SAT800_B03",
              formulaTopicCode: "CD9_THONG_KE_XAC_SUAT_KNTT",
              dang1: "SAT Domain 3 · Percentages & Ratios",
              dang2: "SAT Domain 3 · Statistics & Probability",
              mc1Prompt: "The number $a$ is $150\\%$ greater than the number $b$, and $b$ is $60\\%$ less than $50$. What is the value of $a$?",
              mc1Options: ["$50$", "$30$", "$75$", "$20$"],
              mc1Answer: "A",
              mc1Explain: "$b = 0{,}4 \\cdot 50 = 20$; $a = (1 + 1{,}5) \\cdot 20 = 2{,}5 \\cdot 20 = 50$.",
              mc2Prompt: "A random sample of $800$ voters showed $54\\%$ support a proposal, with a margin of error of $3\\%$. If a new random sample of $2{,}400$ voters is taken using the same method, how will the new margin of error compare?",
              mc2Options: [
                "It will be less than $3\\%$.",
                "It will be greater than $3\\%$.",
                "It will remain exactly $3\\%$.",
                "It will equal $9\\%$.",
              ],
              mc2Answer: "A",
              mc2Explain: "Increasing random sample size decreases the margin of error.",
              tfPrompt: "A data set consists of the $5$ numbers $10, 12, 14, 16, 48$.",
              tfOptions: [
                "The median of the data set is $14$.",
                "The mean of the data set is $20$.",
                "Removing the outlier $48$ decreases the mean more than it decreases the median.",
                "Adding $5$ to each of the $5$ numbers increases the standard deviation by $5$.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "Shifting every data point by $+5$ leaves spread unchanged, so standard deviation stays the same.",
              saPrompt: "The mean of the four numbers $12, 15, 18$, and $x$ is $17$. What is the value of $x$?",
              saAnswer: "23",
              saExplain: "$12 + 15 + 18 + x = 4 \\cdot 17 = 68 \\Rightarrow 45 + x = 68 \\Rightarrow x = 23$.",
            }),
          },
          {
            lessonCode: "SAT800_B04_DOMAIN4_GEOMETRY_TRIG",
            position: 4,
            title: "Chuyên đề 4 — Domain 4: Geometry & Trigonometry (Hình học, Thể tích, Lượng giác vuông & Đường tròn — 15% đề thi)",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Phương trình đường tròn $(x - h)^2 + (y - k)^2 = r^2$, hệ thức góc phụ nhau $\\sin x^\\circ = \\cos(90^\\circ - x^\\circ)$, bảo toàn tỉ số lượng giác qua tam giác đồng dạng và cách lấy đường kính trên Desmos.",
            videoUrl: "https://drive.google.com/file/d/1bT3Z7wU-BtJnmAzbyl2ji2yaeUS1MxMX/view",
            sceneTimeline: [
              { scene: 1, label: "Phân cảnh 1: Tờ Reference Sheet Bluebook & 3 công thức bắt buộc thuộc lòng", startSec: 0.0, endSec: 64.8, durationSec: 64.8 },
              { scene: 2, label: "Phân cảnh 2: Bẫy bất biến tỉ số lượng giác trong Tam giác đồng dạng", startSec: 64.8, endSec: 121.1, durationSec: 56.3 },
              { scene: 3, label: "Phân cảnh 3: Giải mẫu Đường tròn & Tuyệt chiêu bấm 2 chấm cực trị Desmos", startSec: 121.1, endSec: 186.5, durationSec: 65.4 },
              { scene: 4, label: "Phân cảnh 4: Thao tác 1 giây kiểm tra cờ lê Radians vs Degrees trên Desmos", startSec: 186.5, endSec: 211.7, durationSec: 25.2 },
            ],
            keyFormulasTex: [
              "(x - h)^2 + (y - k)^2 = r^2",
              "\\sin(x^\\circ) = \\cos(90^\\circ - x^\\circ)",
              "\\pi \\text{ radians} = 180^\\circ",
            ],
            dangList: [
              { code: "SAT_C4_D1", title: "Type 1: Circle Equations, Arc Length & Sector Area", focusNote: "Trên Desmos, lấy hiệu tung độ chấm xám đỉnh trên – đỉnh dưới để ra đường kính 2r (đừng bấm giao điểm trục Ox!)." },
              { code: "SAT_C4_D2", title: "Type 2: Similar Triangles, Right-Triangle Trig & 3D Volume Scaling", focusNote: "Hai tam giác đồng dạng có các góc tương ứng bằng nhau -> sin, cos, tan giữ nguyên 100%." },
            ],
            formulaCardCodes: ["CD6_OXY_CONIC"],
            casioSkillCodes: [],
            essayTemplates: [],
            mandatoryPack: buildThreeObjectiveFormatPack({
              prefix: "SAT800_B04",
              formulaTopicCode: "CD6_OXY_CONIC",
              dang1: "SAT Domain 4 · Right-Triangle Trig & Similar Triangles",
              dang2: "SAT Domain 4 · Circle Equations & Volume",
              mc1Prompt: "Right triangle $ABC$ (with $\\angle C = 90^\\circ$) is similar to right triangle $DEF$ (with $\\angle F = 90^\\circ$), where each side of $\\triangle DEF$ is $3$ times the corresponding side of $\\triangle ABC$. If $\\sin A = \\frac{5}{13}$, what is $\\cos E$?",
              mc1Options: ["$\\frac{5}{13}$", "$\\frac{12}{13}$", "$\\frac{15}{13}$", "$\\frac{5}{39}$"],
              mc1Answer: "A",
              mc1Explain: "By similarity, $\\angle E = \\angle B = 90^\\circ - \\angle A$, so $\\cos E = \\cos B = \\sin A = \\frac{5}{13}$.",
              mc2Prompt: "An angle has a measure of $\\frac{5\\pi}{6}$ radians. What is the measure of this angle in degrees?",
              mc2Options: ["$150^\\circ$", "$120^\\circ$", "$135^\\circ$", "$210^\\circ$"],
              mc2Answer: "A",
              mc2Explain: "$\\frac{5\\pi}{6} \\cdot \\frac{180^\\circ}{\\pi} = 5 \\cdot 30^\\circ = 150^\\circ$.",
              tfPrompt: "In the $xy$-plane, the equation $x^2 - 6x + y^2 + 8y = 24$ represents a circle.",
              tfOptions: [
                "The standard equation of the circle is $(x - 3)^2 + (y + 4)^2 = 49$.",
                "The center of the circle is $(3, -4)$.",
                "The radius of the circle is $7$.",
                "The highest point on the circle has $y$-coordinate $7$.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "Since center is $(3, -4)$ and radius is $7$, the highest point is $(3, -4 + 7) = (3, 3)$, so its $y$-coordinate is $3$ (not $7$).",
              saPrompt: "In the $xy$-plane, the circle $x^2 + y^2 - 8x + 6y = 11$ has radius $r$. What is the value of $r$?",
              saAnswer: "6",
              saExplain: "$(x - 4)^2 + (y + 3)^2 = 11 + 16 + 9 = 36 \\Rightarrow r = 6$.",
            }),
          },
          {
            lessonCode: "SAT800_B05_DESMOS_BLUEBOOK_SPR",
            position: 5,
            title: "Chuyên đề 5 — Tuyệt kỹ Máy tính Đồ thị Desmos Bluebook & Điền đáp số SPR Module 2 Khó (750–800)",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Năm tuyệt kỹ Desmos giải nhanh 45–60% câu SAT Math: tách `y = LHS` / `y = RHS`, hồi quy bảng `table` với dấu `~`, danh sách `x₁ = [1...5]` cho biểu thức tương đương, `Element List` và quy tắc nhập SPR 5–6 ký tự.",
            videoUrl: "https://drive.google.com/file/d/10hKCYescREDIaeXA69l9oarpYgm2Nbkr/view",
            sceneTimeline: [
              { scene: 1, label: "Phân cảnh 1: 3 cú pháp Desmos chủ lực giải 45–60% đề SAT trong 20 giây", startSec: 0.0, endSec: 59.5, durationSec: 59.5 },
              { scene: 2, label: "Phân cảnh 2: 2 đòn đánh cuối Hard Module 2: x1 = [1...5] & Element List", startSec: 59.5, endSec: 123.8, durationSec: 64.3 },
              { scene: 3, label: "Phân cảnh 3: Giải mẫu P(1) = a + b + c & 3 luật sắt nhập ô SPR Bluebook", startSec: 123.8, endSec: 202.6, durationSec: 78.7 },
              { scene: 4, label: "Phân cảnh 4: Lộ trình khép kín về đích 750–800 SAT Math trên Học Gì Học Đi", startSec: 202.6, endSec: 233.1, durationSec: 30.5 },
            ],
            keyFormulasTex: [
              "x_1 = [1\\dots 5],\\quad f(x_1) \\sim a x_1^2 + b x_1 + c",
              "[f(2),\\ f(5),\\ -b/(2a)] \\sim [7,\\ 13,\\ 8]",
            ],
            dangList: [
              { code: "SAT_C5_D1", title: "Type 1: Desmos Custom Regression (~), Element Lists & Equivalent Expressions", focusNote: "Thay biến x bằng danh sách x1 = [1...5] và thay dấu = bằng dấu ~ để Desmos giải ngay hằng số a, b, c." },
              { code: "SAT_C5_D2", title: "Type 2: Student-Produced Response (SPR) Grid-In Formatting Rules", focusNote: "Không bao giờ nhập hỗn số (3 1/2 -> phải nhập 3.5 hoặc 7/2); số thập phân vô hạn nhập kín 5 ký tự như .6666 hoặc 0.667." },
            ],
            formulaCardCodes: ["CD0_NEN_TANG", "CD6_OXY_CONIC"],
            casioSkillCodes: [],
            essayTemplates: [],
            mandatoryPack: buildThreeObjectiveFormatPack({
              prefix: "SAT800_B05",
              formulaTopicCode: "CD0_NEN_TANG",
              dang1: "Desmos Equivalent Expressions & Regression",
              dang2: "Bluebook Hard Module 2 SPR Traps",
              mc1Prompt: "The expression $(2x + 3)(3x - 5) - (x - 2)^2$ is equivalent to $ax^2 + bx + c$, where $a, b$, and $c$ are constants. What is the value of $a + b + c$?",
              mc1Options: ["$-11$", "$-19$", "$5$", "$-9$"],
              mc1Answer: "A",
              mc1Explain: "Evaluate at $x = 1$: $a + b + c = (2 + 3)(3 - 5) - (1 - 2)^2 = 5(-2) - 1 = -11$ (or via Desmos `x₁ = [1...5]`).",
              mc2Prompt: "When entering the fraction $3\\frac{1}{2}$ into a Digital SAT Bluebook Student-Produced Response (SPR) box, which entry is scored as **correct**?",
              mc2Options: [
                "`7/2` or `3.5`",
                "`3 1/2`",
                "`3,5`",
                "`350%`",
              ],
              mc2Answer: "A",
              mc2Explain: "Bluebook SPR accepts improper fractions (`7/2`) or decimals with a dot (`3.5`), never mixed numbers (`3 1/2` is read as `31/2`).",
              tfPrompt: "A quadratic function $f(x) = ax^2 + bx + c$ satisfies $f(0) = 5$, $f(2) = 1$, and reaches its minimum value at $x = 2$.",
              tfOptions: [
                "The vertex of the parabola is $(2, 1)$.",
                "In vertex form, $f(x) = a(x - 2)^2 + 1$.",
                "Using $f(0) = 5$, the constant $a$ equals $1$.",
                "The value of $f(5)$ equals $12$.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "Since $a = 1$, $f(x) = (x - 2)^2 + 1 \\Rightarrow f(5) = (5 - 2)^2 + 1 = 10 \\neq 12$.",
              saPrompt: "In the $xy$-plane, a parabola has vertex $(2, 6)$ and passes through $(0, 14)$. What is the value of $y$ when $x = 3$?",
              saAnswer: "8",
              saExplain: "$y = a(x - 2)^2 + 6$; $14 = 4a + 6 \\Rightarrow a = 2 \\Rightarrow y(3) = 2(3 - 2)^2 + 6 = 8$.",
            }),
          },
        ],
      },
    ],
    pacingStations: [
      {
        stationCode: "SAT_W1_CORE70",
        weekNumber: 1,
        sessionIndex: 1,
        stationKind: "topic_review",
        domainTag: "algebra",
        title: "Step 1: Master 70% of SAT Math — Domain 1 Algebra & Domain 2 Advanced Math",
        durationMinutes: 60,
        targetLessonCode: "SAT800_B01_DOMAIN1_ALGEBRA",
        mandatory: true,
      },
      {
        stationCode: "SAT_W2_DATA_GEO_DESMOS",
        weekNumber: 2,
        sessionIndex: 2,
        stationKind: "topic_review",
        domainTag: "geometry",
        title: "Step 2: Data Analysis, Geometry/Trig & Desmos 20-Second Regression Workflows",
        durationMinutes: 60,
        targetLessonCode: "SAT800_B05_DESMOS_BLUEBOOK_SPR",
        mandatory: true,
      },
      {
        stationCode: "SAT_W3_BLUEBOOK_20",
        weekNumber: 3,
        sessionIndex: 3,
        stationKind: "school_mock_90m",
        domainTag: "mock_exam",
        title: "Step 3: Full 20 Bluebook Adaptive Practice Tests (2 Modules × 35 mins with Desmos)",
        durationMinutes: 70,
        targetLessonCode: "SAT800_B01_DOMAIN1_ALGEBRA",
        mandatory: true,
      },
    ],
  },
];


// Khóa thương mại bổ sung trên Production (#23 Bộ 10+10 Đề Bứt Phá 8.5+ TN THPT 2027):
// Khi bảng `courses` đã có sẵn khóa target_segment = 'tn_85plus' (ID 23), tự động khởi tạo trọn bộ cây 9 Chủ đề VDC 8.5+ đối xứng 1–1.
export function buildExtraTn85PlusSeedV4(): CanonicalCourseSeedV4 {
  const baseTn = CANONICAL_COURSES_V4_SEEDS.find((s) => s.canonicalKey === "tn_thpt_2027")!;
  return {
    ...baseTn,
    canonicalKey: "tn_85plus_2027",
    defaultEnableEssayMode: false,
    preferredId: 23,
    title: "Bộ 10+10 Đề Bứt Phá 8.5+ TN THPT 2027 (Vận dụng – Vận dụng cao)",
    targetSegment: "tn_85plus",
    storefrontOrder: 3,
    badgeText: "Chuyên sâu 8.5+ đến 10đ · Đúng/Sai & Trả lời ngắn VDC",
    priceVnd: 249000,
    listPriceVnd: 420000,
    advancedPriceVnd: 349000,
    summaryFourLines: [
      "Tập trung 100% nhóm câu phân loại 8,5 – 10 điểm: Tối ưu hàm số, Vật thể tích phân, Oxyz quỹ đạo, Bayes & Đồ thị Dijkstra.",
      "Bộ 10 Đề Chuẩn VDC + 10 Đề Tương tự Đổi số 1–1 khóa chặt toàn bộ bẫy Phần II (Đúng/Sai) và Phần III (Trả lời ngắn).",
      "Mỗi chuyên đề tích hợp Khuôn Tự luận 3 Chốt Bước 0đ API rèn tư duy giải toán thực tiễn không đoán mò.",
      "Đi kèm Sổ tay Công thức giải nhanh CĐ11 & Mẹo kiểm chứng Casio 580/880 trong 15 giây.",
    ],
    chapters: baseTn.chapters.map((ch) => ({
      ...ch,
      chapterCode: ch.chapterCode.replace(/^TN27_/, "TN85_"),
      stageLabel: `${ch.stageLabel} · Nâng cao 8.5+`,
      lessons: ch.lessons.map((ls) => ({
        ...ls,
        lessonCode: ls.lessonCode.replace(/^TN27_/, "TN85_"),
        title: `[VDC 8.5+] ${ls.title}`,
        mandatoryPack: ls.mandatoryPack.map((q) => ({
          ...q,
          code: q.code.replace(/^TN27_/, "TN85_"),
        })),
      })),
    })),
    pacingStations: baseTn.pacingStations.map((st) => ({
      ...st,
      stationCode: st.stationCode.replace(/^TN27_/, "TN85_"),
      targetLessonCode: st.targetLessonCode.replace(/^TN27_/, "TN85_"),
    })),
  };
}
