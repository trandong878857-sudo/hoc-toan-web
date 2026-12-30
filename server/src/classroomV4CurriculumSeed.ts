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
function buildStandardSemesterStations(prefix: string, firstAlgebraCode: string, firstGeoCode: string): PacingStationSeedV4[] {
  return [
    {
      stationCode: `${prefix}_W1_S1`,
      weekNumber: 1,
      sessionIndex: 1,
      stationKind: "lesson",
      domainTag: "algebra",
      title: "Tuần 1 · Buổi 1 (Đại số): Mở đầu trọng tâm & Chốt 3 bước tự luận",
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
      stationCode: `${prefix}_EXAM_KTTX1`,
      weekNumber: 3,
      sessionIndex: 4,
      stationKind: "kttx",
      domainTag: "mock_exam",
      title: "Trạm Đề 1/6 · Kiểm tra thường xuyên lần 1 (15 phút — Vượt trước trường 2 tuần)",
      durationMinutes: 15,
      targetLessonCode: firstAlgebraCode,
      mandatory: true,
    },
    {
      stationCode: `${prefix}_EXAM_KTTX2`,
      weekNumber: 5,
      sessionIndex: 5,
      stationKind: "kttx",
      domainTag: "mock_exam",
      title: "Trạm Đề 2/6 · Kiểm tra thường xuyên lần 2 (20 phút)",
      durationMinutes: 20,
      targetLessonCode: firstGeoCode,
      mandatory: true,
    },
    {
      stationCode: `${prefix}_EXAM_MIDTERM`,
      weekNumber: 7,
      sessionIndex: 6,
      stationKind: "midterm",
      domainTag: "mock_exam",
      title: "Trạm Đề 3/6 · Thi thử Giữa Học Kỳ (90 phút chuẩn cấu trúc 4 phần Bộ GD)",
      durationMinutes: 90,
      targetLessonCode: firstAlgebraCode,
      mandatory: true,
    },
    {
      stationCode: `${prefix}_EXAM_KTTX3`,
      weekNumber: 9,
      sessionIndex: 7,
      stationKind: "kttx",
      domainTag: "mock_exam",
      title: "Trạm Đề 4/6 · Kiểm tra thường xuyên lần 3 (15 phút)",
      durationMinutes: 15,
      targetLessonCode: firstAlgebraCode,
      mandatory: true,
    },
    {
      stationCode: `${prefix}_EXAM_KTTX4`,
      weekNumber: 11,
      sessionIndex: 8,
      stationKind: "kttx",
      domainTag: "mock_exam",
      title: "Trạm Đề 5/6 · Kiểm tra thường xuyên lần 4 (20 phút)",
      durationMinutes: 20,
      targetLessonCode: firstGeoCode,
      mandatory: true,
    },
    {
      stationCode: `${prefix}_EXAM_FINAL`,
      weekNumber: 13,
      sessionIndex: 9,
      stationKind: "final",
      domainTag: "mock_exam",
      title: "Trạm Đề 6/6 · Thi thử Cuối Học Kỳ (90 phút + Đề Song sinh 1–1 khóa lỗi)",
      durationMinutes: 90,
      targetLessonCode: firstGeoCode,
      mandatory: true,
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
            lessonCode: "VACT27_B02_DAI_SO_TOI_UU",
            position: 2,
            title: "Chuyên đề V-ACT 02: Hàm số, Mô hình Tăng trưởng Mũ – Lôgarit & Tối ưu Kinh tế",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Xử lý cụm câu hỏi mô hình doanh thu – chi phí, điểm hòa vốn và tốc độ biến thiên tức thời $f'(t)$ trong Phần Toán học V-ACT.",
            dangList: [
              { code: "VACT_B2_D1", title: "Dạng 1: Điểm hòa vốn & Lợi nhuận biên cực đại", focusNote: "Lập L(x) = R(x) - C(x) và giải L'(x) = 0 trên miền nguyên dương." },
              { code: "VACT_B2_D2", title: "Dạng 2: Quy hoạch tuyến tính 2 biến trong phân bổ nguồn lực V-ACT", focusNote: "Thử nhanh tọa độ các đỉnh miền nghiệm đa giác lồi." },
            ],
            formulaCardCodes: ["CD1_MU_LOGA", "CD4_KSHS", "CD10_TOI_UU_DIJKSTRA"],
            casioSkillCodes: [],
            essayTemplates: [
              {
                templateCode: "TPL_G10_LINEAR_OPT",
                title: "Bài toán tối ưu lợi nhuận V-ACT 3 bước",
                dangLabel: "Tối ưu ứng dụng V-ACT",
                generatorKind: "linear_opt_profit",
                deductionWarnings: ["Kiểm tra điều kiện nguyên của số sản phẩm khi đề yêu cầu."],
              },
            ],
            mandatoryPack: buildFourFormatPack({
              prefix: "VACT27_B02",
              formulaTopicCode: "CD4_KSHS",
              dang1: "Mô hình hàm số kinh tế V-ACT",
              dang2: "Quy hoạch tối ưu V-ACT",
              mcPrompt: "Hàm lợi nhuận theo sản lượng $x$ là $L(x) = -x^2 + 40x - 100$ (triệu đồng). Lợi nhuận lớn nhất đạt được khi $x$ bằng:",
              mcOptions: ["$20$", "$40$", "$300$", "$10$"],
              mcAnswer: "A",
              mcExplain: "$L'(x) = -2x + 40 = 0 \\Leftrightarrow x = 20$.",
              tfPrompt: "Một hộ kinh doanh bán sản phẩm với giá $p(x) = 100 - x$ (nghìn đồng/SP) khi bán $x$ sản phẩm ($0 < x < 100$), chi phí nhập là $40$ nghìn đồng/SP.",
              tfOptions: [
                "Hàm doanh thu là $R(x) = 100x - x^2$ (nghìn đồng).",
                "Hàm lợi nhuận là $L(x) = -x^2 + 60x$ (nghìn đồng).",
                "Lợi nhuận đạt cực đại khi bán đúng $30$ sản phẩm.",
                "Lợi nhuận cực đại đạt được là $1200$ nghìn đồng.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "$L(30) = -900 + 1800 = 900$ nghìn đồng $\\neq 1200$ nghìn đồng.",
              saPrompt: "Với hàm lợi nhuận $L(x) = -x^2 + 60x$ (nghìn đồng), tính lợi nhuận cực đại (nghìn đồng).",
              saAnswer: "900",
              saExplain: "$L_{\\max} = L(30) = 900$.",
              essayPrompt: "Tìm giá trị lớn nhất của biểu thức $F(x; y) = 3x + 2y$ với $x \\ge 0, y \\ge 0, x + y \\le 10$ và $x \\le 6$.",
              essayAnswer: "26",
              essayExplain: "Các đỉnh miền nghiệm là $(0;0), (6;0), (6;4), (0;10) \\Rightarrow F_{\\max} = F(6;4) = 18 + 8 = 26$.",
              essayTemplateCode: "TPL_G10_LINEAR_OPT",
            }),
          },
          {
            lessonCode: "VACT27_B03_XAC_SUAT_HINH_HOC",
            position: 3,
            title: "Chuyên đề V-ACT 03: Tổ hợp – Xác suất Bayes, Thống kê 2 dòng KNTT & Hình học Tọa độ Oxyz",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Xác suất có điều kiện trong kiểm định chất lượng, thống kê ghép nhóm 2 dòng KNTT và khoảng cách – góc trong không gian $Oxyz$.",
            dangList: [
              { code: "VACT_B3_D1", title: "Dạng 1: Cụm 3 câu Xác suất có điều kiện & Công thức Bayes V-ACT", focusNote: "Kẻ bảng tần số chéo 2×2 giúp giải cả 3 câu chùm trong 60 giây." },
              { code: "VACT_B3_D2", title: "Dạng 2: Hình tọa độ Oxy/Oxyz & Tích phân diện tích ứng dụng", focusNote: " Tận dụng tích vô hướng và công thức Parabol (4/3)Rh." },
            ],
            formulaCardCodes: ["CD8_OXYZ", "CD9_THONG_KE_XAC_SUAT_KNTT"],
            casioSkillCodes: [],
            essayTemplates: [
              {
                templateCode: "TPL_G12_BAYES_TREE",
                title: "Sơ đồ cây Xác suất toàn phần & Bayes trong cụm câu hỏi V-ACT",
                dangLabel: "Xác suất Bayes V-ACT",
                generatorKind: "bayes_conditional",
                deductionWarnings: ["Phân biệt P(A ∩ B) với xác suất có điều kiện P(A | B)."],
              },
            ],
            mandatoryPack: buildFourFormatPack({
              prefix: "VACT27_B03",
              formulaTopicCode: "CD8_OXYZ",
              dang1: "Tổ hợp – Xác suất V-ACT",
              dang2: "Hình học tọa độ Oxyz V-ACT",
              mcPrompt: "Trong không gian $Oxyz$, khoảng cách từ điểm $M(1; -2; 2)$ đến gốc tọa độ $O$ bằng:",
              mcOptions: ["$3$", "$5$", "$9$", "$\\sqrt{5}$"],
              mcAnswer: "A",
              mcExplain: "$OM = \\sqrt{1^2 + (-2)^2 + 2^2} = \\sqrt{9} = 3$.",
              tfPrompt: "Một lớp có $40$ học sinh gồm $24$ nữ và $16$ nam; trong đó có $18$ nữ giỏi Tiếng Anh và $8$ nam giỏi Tiếng Anh.",
              tfOptions: [
                "Tổng số học sinh giỏi Tiếng Anh của lớp là $26$ em.",
                "Chọn ngẫu nhiên $1$ học sinh, xác suất chọn được học sinh giỏi Tiếng Anh là $0,65$.",
                "Biết học sinh được chọn là nam, xác suất em đó giỏi Tiếng Anh là $0,5$.",
                "Biết học sinh được chọn giỏi Tiếng Anh, xác suất em đó là nữ bằng $\\frac{9}{20}$.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "Biết giỏi Tiếng Anh ($26$ em), xác suất là nữ bằng $\\frac{18}{26} = \\frac{9}{13} \\neq \\frac{9}{20}$.",
              saPrompt: "Có bao nhiêu cách chọn $3$ học sinh từ nhóm $8$ học sinh đi dự trại hè?",
              saAnswer: "56",
              saExplain: "$C_8^3 = \\frac{8 \\cdot 7 \\cdot 6}{6} = 56$.",
              essayPrompt: "Trong không gian $Oxyz$, tính bán kính mặt cầu tâm $I(1; 2; 2)$ tiếp xúc với mặt phẳng $(Oxy)$.",
              essayAnswer: "2",
              essayExplain: "Khoảng cách từ $I(1; 2; 2)$ đến $(Oxy): z = 0$ bằng $|z_I| = 2$.",
              essayTemplateCode: "TPL_G12_BAYES_TREE",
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
    pacingStations: buildStandardSemesterStations("G12", "G12_B01_DON_DIEU_CUC_TRI_TIEM_CAN", "G12_B03_OXYZ_VA_BAYES"),
  },

  // --------------------------------------------------------------------------
  // KHÓA 5: TỔNG ÔN & LUYỆN ĐỀ TN THPT 2027 (9 CHỦ ĐỀ DỄ -> KHÓ + 25 ĐỀ TRƯỜNG/SỞ)
  // --------------------------------------------------------------------------
  {
    canonicalKey: "tn_thpt_2027",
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
              saPrompt: "Với mẫu số liệu ghép nhóm ở trên ($5; 10; 5$ trên các nhóm $[0; 20), [20; 40), [40; 60)$), phương sai $s^2 = \\frac{1}{n}\\sum m_i(c_i - \\overline{x})^2$ bằng bao nhiêu?",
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
            title: "Chủ đề 5: Nguyên hàm, Tích phân Chuyển động & Ứng dụng Diện tích Cơ bản",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Tổ hợp 4 chủ đề ăn điểm nhanh: giải PT mũ/lôgarit, tổng CSC/CSN, độ lệch chuẩn bảng 2 dòng KNTT và tích phân vận tốc $v(t)$.",
            dangList: [
              { code: "TN_CD4_D1", title: "Dạng Thống kê KNTT: Bảng 2 dòng Nhóm + Tần số tính ΔQ và độ lệch chuẩn s", focusNote: "Đã chuẩn hóa sạch 100% bảng VD1, VD7 về 2 dòng KNTT (0 cf)." },
              { code: "TN_CD5_D2", title: "Dạng Tích phân cơ bản: Quãng đường chuyển động & tốc độ thay đổi", focusNote: "Kiểm tra thời điểm đổi chiều vận tốc v(t) = 0." },
            ],
            formulaCardCodes: ["CD2_PT_BPT", "CD3_CSC_CSN", "CD9_THONG_KE_XAC_SUAT_KNTT", "CD5_TICH_PHAN"],
            casioSkillCodes: [],
            essayTemplates: [
              {
                templateCode: "TPL_G11_KNTT_IQR",
                title: "Tính Khoảng tứ phân vị ΔQ trên bảng 2 dòng chuẩn SGK Kết nối tri thức",
                dangLabel: "Chốt bước Thống kê ghép nhóm đề TN THPT",
                generatorKind: "kntt_grouped_iqr",
                deductionWarnings: ["Cộng tần số các nhóm đứng trước trực tiếp từ dòng 2."],
              },
            ],
            mandatoryPack: buildFourFormatPack({
              prefix: "TN27_CD25",
              formulaTopicCode: "CD9_THONG_KE_XAC_SUAT_KNTT",
              dang1: "PT Lôgarit & CSC/CSN",
              dang2: "Thống kê ghép nhóm 2 dòng KNTT & Tích phân",
              mcPrompt: "Nghiệm của phương trình $\\log_2 (x - 1) = 3$ là:",
              mcOptions: ["$x = 9$", "$x = 7$", "$x = 8$", "$x = 10$"],
              mcAnswer: "A",
              mcExplain: "$x - 1 = 2^3 = 8 \\Leftrightarrow x = 9$ (thỏa $x > 1$).",
              tfPrompt: "Một vật chuyển động thẳng với vận tốc $v(t) = 6t - 3t^2\\text{ (m/s)}$ từ $t = 0$ đến $t = 3$ giây.",
              tfOptions: [
                "Vật dừng lại tạm thời tại thời điểm $t = 2$ giây.",
                "Độ dịch chuyển của vật sau $2$ giây đầu là $4\\text{ m}$.",
                "Độ dịch chuyển của vật từ $t = 0$ đến $t = 3$ giây bằng $0\\text{ m}$.",
                "Tổng quãng đường thực tế vật đi được từ $t = 0$ đến $t = 3$ giây bằng $8\\text{ m}$.",
              ],
              tfAnswer: "Đ,Đ,Đ,Đ",
              tfExplain: "$\\int_0^2 (6t-3t^2)\\mathrm{d}t = [3t^2 - t^3]_0^2 = 4$; $\\int_0^3 (6t-3t^2)\\mathrm{d}t = 27 - 27 = 0$; quãng đường $S = \\int_0^2 |v| + \\int_2^3 |v| = 4 + 4 = 8\\text{ m}$.",
              saPrompt: "Cấp số nhân $(u_n)$ có $u_1 = 2$ và công bội $q = 3$. Tính số hạng thứ tư $u_4$.",
              saAnswer: "54",
              saExplain: "$u_4 = u_1 \\cdot q^3 = 2 \\cdot 27 = 54$.",
              essayPrompt: "Cho bảng 2 dòng KNTT gồm 3 nhóm $[0; 10), [10; 20), [20; 30)$ có tần số lần lượt $6;\\ 12;\\ 6$ ($n = 24$). Tính khoảng tứ phân vị $\\Delta_Q = Q_3 - Q_1$.",
              essayAnswer: "10",
              essayExplain: "$\\frac{n}{4} = 6 \\Rightarrow Q_1 = 10$; $\\frac{3n}{4} = 18 = 6 + 12 \\Rightarrow Q_3 = 20 \\Rightarrow \\Delta_Q = 10$.",
              essayTemplateCode: "TPL_G11_KNTT_IQR",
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
  // KHÓA 6: LUYỆN THI ĐGNL ĐHQG TP.HCM V-ACT 2027 (ID 24 TRÊN PROD)
  // --------------------------------------------------------------------------
  {
    canonicalKey: "vact_2027",
    preferredId: 24,
    title: "Luyện Thi ĐGNL ĐHQG TP.HCM V-ACT 2027 (Tư Duy Toán – Số Liệu & 20 Đề 10+10)",
    grade: "Lớp 12",
    productKind: "exam_pack",
    targetSegment: "dgnl_vact",
    storefrontShelf: "exam_10_10",
    storefrontOrder: 3,
    badgeText: "30 câu Toán V-ACT · 10+10 Đề & Video chữa",
    priceVnd: 590000,
    listPriceVnd: 890000,
    advancedPriceVnd: 750000,
    summaryFourLines: [
      "Làm chủ trọn vẹn 30 câu Toán học – Tư duy Logic – Phân tích Số liệu cấu trúc V-ACT 2027 mới.",
      "Bộ 10 Đề chuẩn gốc + 10 Đề Song sinh 1–1 đổi số khóa lỗi kèm hơn 416 video chữa chi tiết từng câu.",
      "Tích hợp kỹ thuật đọc nhanh cụm bảng biểu 3–4 câu dùng chung giả thiết không mất thời gian.",
      "Sổ tay công thức giải nhanh & bấm máy Casio tăng tốc độ xử lý dưới 90 giây/câu.",
    ],
    aiScanMonthlyQuota: 15,
    weeklyScheduleLabel: "3 buổi/tuần: Chuyên đề Logic/Số liệu + Đề V-ACT gốc + Đề V-ACT 1–1",
    chapters: [
      {
        chapterCode: "VACT27_CORE_MODULES",
        position: 1,
        stageLabel: "3 Trụ cột V-ACT 2027",
        title: "Tư duy Logic Mệnh đề · Phân tích Bảng biểu Số liệu · Toán Ứng dụng V-ACT",
        summary: "Chiến thuật xử lý cụm câu hỏi chùm (Shared Stem) và tính nhanh phần trăm tăng trưởng, xác suất, tối ưu trong đề ĐGNL ĐHQG TP.HCM.",
        isElectiveChuyenDe: false,
        alwaysEnabledForGraduation: true,
        formulaTopicCodes: ["CD9_THONG_KE_XAC_SUAT_KNTT", "CD10_TOI_UU_DIJKSTRA", "CD11_CONG_THUC_GIAI_NHANH"],
        weeklyDayPattern: "Thứ 3 · Thứ 5 · Chủ nhật",
        lessons: [
          {
            lessonCode: "VACT27_B01_LOGIC_SO_LIEU",
            position: 1,
            title: "Chuyên đề V-ACT: Suy luận Logic Sắp xếp & Phân tích Cụm Bảng biểu Số liệu Kinh tế",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Kỹ thuật kẻ bảng loại trừ nhanh cho nhóm câu Logic vị trí/thứ tự và công thức tốc độ tăng trưởng, tỷ trọng % cho cụm Phân tích số liệu.",
            dangList: [
              { code: "VACT_D1", title: "Dạng 1: Xếp chỗ / Chia nhóm có điều kiện ràng buộc (Logic V-ACT)", focusNote: " Bắt đầu từ giả thiết cố định vị trí hoặc mệnh đề kéo theo phản đảo." },
              { code: "VACT_D2", title: "Dạng 2: Tốc độ tăng trưởng & Tỷ trọng cơ cấu trên bảng số liệu", focusNote: "% tăng = (Mới - Cũ)/Cũ × 100%, khác với số điểm phần trăm chênh lệch!" },
            ],
            formulaCardCodes: ["CD9_THONG_KE_XAC_SUAT_KNTT", "CD10_TOI_UU_DIJKSTRA"],
            casioSkillCodes: [],
            essayTemplates: [],
            mandatoryPack: buildFourFormatPack({
              prefix: "VACT27_B01",
              formulaTopicCode: "CD9_THONG_KE_XAC_SUAT_KNTT",
              dang1: "Phân tích bảng biểu số liệu V-ACT",
              dang2: "Tư duy Logic & Tối ưu V-ACT",
              mcPrompt: "Doanh thu xuất khẩu của công ty X tăng từ $250$ tỷ đồng năm 2025 lên $310$ tỷ đồng năm 2026. Tốc độ tăng trưởng doanh thu năm 2026 so với năm 2025 là:",
              mcOptions: ["$24\\%$", "$60\\%$", "$19,35\\%$", "$25\\%$"],
              mcAnswer: "A",
              mcExplain: "$\\frac{310 - 250}{250} \\times 100\\% = \\frac{60}{250} \\times 100\\% = 24\\%$.",
              tfPrompt: "Bốn bạn An, Bình, Chi, Dũng ngồi vào một bàn dài $4$ ghế đánh số $1, 2, 3, 4$ từ trái sang phải. Biết: An ngồi đầu bàn bên trái; Chi không ngồi cạnh An; Dũng ngồi bên trái Chi.",
              tfOptions: [
                "An ngồi ở ghế số $1$.",
                "Chi có thể ngồi ở ghế số $2$.",
                "Thứ tự duy nhất từ trái sang phải là An – Bình – Dũng – Chi hoặc An – Dũng – Bình – Chi.",
                "Nếu Bình ngồi cạnh An thì Dũng ngồi ghế số $3$ và Chi ngồi ghế số $4$.",
              ],
              tfAnswer: "Đ,S,S,Đ",
              tfExplain: "An ghế 1; Chi không cạnh An nên Chi ở ghế 3 hoặc 4. Nếu Chi ghế 3 thì Dũng bên trái Chi phải ở ghế 2 (thứ tự An–Dũng–Chi–Bình); nếu Chi ghế 4 thì Bình/Dũng ở 2, 3. Khi Bình cạnh An (ghế 2) thì Dũng ghế 3, Chi ghế 4.",
              saPrompt: "Một cửa hàng giảm giá $20\\%$ trên giá niêm yết, sau đó khách có thẻ thành viên được giảm tiếp $10\\%$ trên giá đã giảm. Hỏi tổng mức giảm thực tế so với giá niêm yết ban đầu là bao nhiêu phần trăm?",
              saAnswer: "28",
              saExplain: "Giá còn lại bằng $0,8 \\times 0,9 = 0,72$ (tức $72\\%$) $\\Rightarrow$ giảm thực tế $100\\% - 72\\% = 28\\%$.",
              essayPrompt: "Tổng sản lượng hai phân xưởng A và B là $500$ tấn, trong đó A chiếm $60\\%$. Năm sau A tăng $10\\%$ và B tăng $25\\%$. Tính tổng sản lượng năm sau (tấn).",
              essayAnswer: "580",
              essayExplain: "$A = 300 \\to 330$ tấn; $B = 200 \\to 250$ tấn $\\Rightarrow$ tổng năm sau là $330 + 250 = 580$ tấn.",
              essayTemplateCode: "TPL_G10_LINEAR_OPT",
            }),
          },
        ],
      },
    ],
    pacingStations: [
      {
        stationCode: "VACT_W1_TOPIC",
        weekNumber: 1,
        sessionIndex: 1,
        stationKind: "topic_review",
        domainTag: "stats_prob",
        title: "Buổi 1: Chiến thuật xử lý 30 câu Tư duy Toán & Phân tích Số liệu V-ACT",
        durationMinutes: 60,
        targetLessonCode: "VACT27_B01_LOGIC_SO_LIEU",
        mandatory: true,
      },
      {
        stationCode: "VACT_W1_MOCK",
        weekNumber: 1,
        sessionIndex: 2,
        stationKind: "school_mock_90m",
        domainTag: "mock_exam",
        title: "Buổi 2: Đề Thi Thử V-ACT Chuẩn Cấu Trúc 2027 #01",
        durationMinutes: 90,
        targetLessonCode: "VACT27_B01_LOGIC_SO_LIEU",
        mandatory: true,
      },
    ],
  },

  // --------------------------------------------------------------------------
  // KHÓA 7: LUYỆN THI ĐGNL ĐHSP TP.HCM H-SCA 2027
  // --------------------------------------------------------------------------
  {
    canonicalKey: "hsca_2027",
    title: "Luyện Thi ĐGNL Chuyên Biệt ĐHSP TP.HCM H-SCA 2027 (Môn Toán)",
    grade: "Lớp 12",
    productKind: "exam_pack",
    targetSegment: "dgnl_hsca",
    storefrontShelf: "exam_10_10",
    storefrontOrder: 4,
    badgeText: "Chuyên sâu Trả lời ngắn & Tự luận ĐHSP",
    priceVnd: 590000,
    listPriceVnd: 890000,
    advancedPriceVnd: 750000,
    summaryFourLines: [
      "Thiết kế chuyên biệt cho bài thi Toán ĐGNL ĐHSP TP.HCM (H-SCA) nặng về biến đổi sâu và trình bày.",
      "Rèn kỹ năng lập luận Tự luận 3 chốt bước 0 lỗi trình bày + 20 lượt AI chấm ảnh bài giấy/tháng.",
      "Phủ kín Giải tích nâng cao, Hình tọa độ Oxy/Oxyz, Tổ hợp – Xác suất & Quy hoạch tối ưu.",
      "Bộ đề chuẩn H-SCA kèm câu Song sinh 1–1 để khóa chặt từng dạng bài phân loại sư phạm.",
    ],
    aiScanMonthlyQuota: 20,
    weeklyScheduleLabel: "3 buổi/tuần: Chuyên đề H-SCA + Luyện Tự luận chuẩn barem + Đề 90 phút",
    chapters: [
      {
        chapterCode: "HSCA27_DEEP_MATH",
        position: 1,
        stageLabel: "Trọng tâm H-SCA ĐHSP TP.HCM",
        title: "Giải tích Chuyên sâu · Hình học Oxy/Oxyz · Tổ hợp Xác suất & Tự luận Chuẩn Barem ĐHSP",
        summary: "Tập trung các bài toán trả lời ngắn chính xác và câu tự luận trình bày chặt chẽ từng bước biến đổi tương đương.",
        isElectiveChuyenDe: false,
        alwaysEnabledForGraduation: true,
        formulaTopicCodes: ["CD4_KSHS", "CD6_OXY_CONIC", "CD8_OXYZ", "CD11_CONG_THUC_GIAI_NHANH"],
        weeklyDayPattern: "Thứ 2 · Thứ 5 · Thứ 7",
        lessons: [
          {
            lessonCode: "HSCA27_B01_GIAI_TICH_TU_LUAN",
            position: 1,
            title: "Chuyên đề H-SCA: Tham số Cực trị – Tích phân Hàm ẩn & Trình bày Tự luận 10/10đ",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Kỹ thuật cô lập tham số $m$, đổi biến tích phân hàm ẩn và chuẩn trình bày 3 bước không mất $0,25\\text{đ}$ điều kiện tương đương.",
            dangList: [
              { code: "HSCA_D1", title: "Dạng 1: Cô lập tham số m & Tương giao đồ thị có điều kiện nghiệm", focusNote: "Chú ý giá trị biên của f(x) tại hai đầu khoảng mở hay đoạn đóng." },
              { code: "HSCA_D2", title: "Dạng 2: Tích phân hàm ẩn f'(x)·g(f(x)) và bất đẳng thức tích phân", focusNote: "Đưa về đạo hàm của hàm hợp [G(f(x))]'." },
            ],
            formulaCardCodes: ["CD4_KSHS", "CD5_TICH_PHAN", "CD11_CONG_THUC_GIAI_NHANH"],
            casioSkillCodes: [],
            essayTemplates: [
              {
                templateCode: "TPL_G12_CUBIC_EXTREMA",
                title: "Trình bày tự luận chuẩn barem ĐHSP cho bài toán cực trị hàm bậc ba",
                dangLabel: "Tự luận H-SCA chuẩn barem",
                generatorKind: "cubic_extrema",
                deductionWarnings: [
                  "Trong đề ĐHSP H-SCA, thiếu kiểm tra điều kiện đủ đổi dấu y' (hoặc y'' ≠ 0) khi tìm tham số cực trị bị trừ 0,25đ.",
                ],
              },
            ],
            mandatoryPack: buildFourFormatPack({
              prefix: "HSCA27_B01",
              formulaTopicCode: "CD5_TICH_PHAN",
              dang1: "Tích phân hàm ẩn H-SCA",
              dang2: "Tham số cực trị & Tự luận ĐHSP",
              mcPrompt: "Cho hàm số $f(x)$ có đạo hàm liên tục trên $[0; 1]$ thỏa $f(0) = 1,\\ f(1) = 4$. Giá trị của $\\int_0^1 2f(x)f'(x)\\,\\mathrm{d}x$ bằng:",
              mcOptions: ["$15$", "$16$", "$3$", "$9$"],
              mcAnswer: "A",
              mcExplain: "$\\int_0^1 2f(x)f'(x)\\,\\mathrm{d}x = \\left[f^2(x)\\right]_0^1 = 4^2 - 1^2 = 15$.",
              tfPrompt: "Cho hàm số $f(x) = x^3 - 3mx^2 + 3(m^2 - 1)x + 1$ với $m$ là tham số thực.",
              tfOptions: [
                "Đạo hàm của hàm số là $f'(x) = 3x^2 - 6mx + 3(m^2 - 1)$.",
                "Phương trình $f'(x) = 0$ luôn có hai nghiệm phân biệt $x = m - 1$ và $x = m + 1$ với mọi $m$.",
                "Khoảng cách giữa hai hoành độ cực trị luôn bằng $2$ không phụ thuộc vào $m$.",
                "Hàm số đạt cực đại tại $x = m + 1$ với mọi $m$.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "Vì hệ số $a = 1 > 0$ nên nghiệm nhỏ hơn $x = m - 1$ là điểm cực đại, còn $x = m + 1$ là điểm cực tiểu.",
              saPrompt: "Cho hàm số liên tục $f(x) > 0$ thỏa $\\frac{f'(x)}{f(x)} = 2x$ và $f(0) = 1$. Tính $\\ln f(3)$.",
              saAnswer: "9",
              saExplain: "$(\\ln f(x))' = 2x \\Rightarrow \\ln f(3) - \\ln f(0) = [x^2]_0^3 = 9 \\Rightarrow \\ln f(3) = 9$.",
              essayPrompt: "Tìm tham số $m$ để hàm số $y = x^3 - 3mx^2 + 3(m^2 - 1)x + 2$ đạt cực đại tại $x = 2$.",
              essayAnswer: "3",
              essayExplain: "Các nghiệm của $y' = 0$ là $x_{\\text{CĐ}} = m - 1$ và $x_{\\text{CT}} = m + 1$ (do $a = 1 > 0$). Để đạt cực đại tại $x = 2 \\Leftrightarrow m - 1 = 2 \\Leftrightarrow m = 3$.",
              essayTemplateCode: "TPL_G12_CUBIC_EXTREMA",
                      }),
          },
          {
            lessonCode: "HSCA27_B02_HINH_OXY_OXYZ",
            position: 2,
            title: "Chuyên đề H-SCA 02: Hình học Phẳng Oxy (Đường Conic) & Hình Tọa độ Không gian Oxyz Chuyên biệt",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Phương trình tiếp tuyến – tiêu điểm Elip/Hypebol/Parabol trong $Oxy$ và bài toán cực trị khoảng cách – góc trong không gian $Oxyz$ theo cấu trúc đề ĐHSP TP.HCM.",
            dangList: [
              { code: "HSCA_B2_D1", title: "Dạng 1: Tiêu cự, Tâm sai & Bán kính qua tiêu của Elip – Hypebol – Parabol", focusNote: "Nhớ chuẩn Elip c^2 = a^2 - b^2 còn Hypebol c^2 = a^2 + b^2." },
              { code: "HSCA_B2_D2", title: "Dạng 2: Đường thẳng đi qua điểm & Cực trị tổng khoảng cách trong Oxyz", focusNote: "Lấy đối xứng điểm qua mặt phẳng hoặc chiếu vuông góc vectơ chỉ phương." },
            ],
            formulaCardCodes: ["CD6_OXY_CONIC", "CD8_OXYZ"],
            casioSkillCodes: [],
            essayTemplates: [
              {
                templateCode: "TPL_G12_OXYZ_DIST",
                title: "Trình bày tự luận mặt cầu tiếp xúc mặt phẳng trong Oxyz chuẩn ĐHSP",
                dangLabel: "Hình tọa độ H-SCA",
                generatorKind: "oxyz_plane_dist",
                deductionWarnings: ["Ghi rõ vectơ pháp tuyến của mặt phẳng trước khi áp dụng công thức khoảng cách."],
              },
            ],
            mandatoryPack: buildFourFormatPack({
              prefix: "HSCA27_B02",
              formulaTopicCode: "CD6_OXY_CONIC",
              dang1: " Ba đường Conic Oxy trong đề H-SCA",
              dang2: "Cực trị tọa độ không gian Oxyz H-SCA",
              mcPrompt: "Trong mặt phẳng $Oxy$, tiêu cự $2c$ của elip $(E): \\frac{x^2}{25} + \\frac{y^2}{9} = 1$ bằng:",
              mcOptions: ["$8$", "$4$", "$16$", "$\\sqrt{34}$"],
              mcAnswer: "A",
              mcExplain: "$a^2 = 25, b^2 = 9 \\Rightarrow c = \\sqrt{25 - 9} = 4 \\Rightarrow$ tiêu cự $2c = 8$.",
              tfPrompt: "Trong không gian $Oxyz$, cho mặt cầu $(S): (x - 1)^2 + (y + 2)^2 + (z - 2)^2 = 25$ và mặt phẳng $(P): 2x - 2y + z + 3 = 0$.",
              tfOptions: [
                "Mặt cầu $(S)$ có tâm $I(1; -2; 2)$ và bán kính $R = 5$.",
                "Khoảng cách từ tâm $I$ đến mặt phẳng $(P)$ bằng $3$.",
                "Mặt phẳng $(P)$ cắt mặt cầu $(S)$ theo giao tuyến là một đường tròn.",
                "Bán kính đường tròn giao tuyến giữa $(P)$ và $(S)$ bằng $4$.",
              ],
              tfAnswer: "Đ,S,Đ,S",
              tfExplain: "$d(I,(P)) = \\frac{|2 + 4 + 2 + 3|}{3} = \\frac{11}{3} < 5$ (không bằng $3$), nên $(P)$ cắt $(S)$ theo đường tròn bán kính $r = \\sqrt{25 - \\frac{121}{9}} = \\frac{\\sqrt{104}}{3} \\neq 4$.",
              saPrompt: "Trong mặt phẳng $Oxy$, cho parabol $(P): y^2 = 12x$. Khoảng cách từ tiêu điểm $F$ đến đường chuẩn $\\Delta$ của $(P)$ bằng bao nhiêu?",
              saAnswer: "6",
              saExplain: "$y^2 = 2px = 12x \\Rightarrow p = 6$, khoảng cách từ tiêu điểm đến đường chuẩn chính bằng tham số tiêu $p = 6$.",
              essayPrompt: "Trong không gian $Oxyz$, tính khoảng cách từ điểm $I(2; -1; 3)$ đến mặt phẳng $(P): 2x - 2y + z + 3 = 0$.",
              essayAnswer: "4",
              essayExplain: "$d(I,(P)) = \\frac{|2\\cdot 2 - 2(-1) + 3 + 3|}{\\sqrt{4 + 4 + 1}} = \\frac{12}{3} = 4$.",
              essayTemplateCode: "TPL_G12_OXYZ_DIST",
            }),
          },
          {
            lessonCode: "HSCA27_B03_TO_HOP_XAC_SUAT_DO_THI",
            position: 3,
            title: "Chuyên đề H-SCA 03: Tổ hợp Đếm Nâng cao, Xác suất Bayes, Quy hoạch & Lý thuyết Đồ thị ĐHSP",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Nguyên lý bù trừ, chia kẹo Euler, xác suất toàn phần – Bayes, thống kê 2 dòng KNTT và thuật toán đồ thị rời rạc đặc trưng của đề H-SCA ĐHSP TP.HCM.",
            dangList: [
              { code: "HSCA_B3_D1", title: "Dạng 1: Bài toán đếm có ràng buộc & Hệ số Nhị thức Newton", focusNote: "Chia trường hợp rời nhau hoặc lấy phần bù để tránh đếm trùng." },
              { code: "HSCA_B3_D2", title: "Dạng 2: Xác suất Bayes, Biến ngẫu nhiên rời rạc & Đường đi ngắn nhất Dijkstra", focusNote: "Viết rõ không gian mẫu và định nghĩa biến cố trước khi lập công thức." },
            ],
            formulaCardCodes: ["CD9_THONG_KE_XAC_SUAT_KNTT", "CD10_TOI_UU_DIJKSTRA"],
            casioSkillCodes: [],
            essayTemplates: [
              {
                templateCode: "TPL_TN27_DIJKSTRA",
                title: "Bài toán tối ưu mạng lưới đồ thị Dijkstra trong đề H-SCA",
                dangLabel: "Toán rời rạc & Đồ thị H-SCA",
                generatorKind: "dijkstra_shortest_path",
                deductionWarnings: ["Ghi rõ thứ tự đỉnh cố định qua từng bước lặp Dijkstra."],
              },
            ],
            mandatoryPack: buildFourFormatPack({
              prefix: "HSCA27_B03",
              formulaTopicCode: "CD9_THONG_KE_XAC_SUAT_KNTT",
              dang1: "Tổ hợp – Nhị thức & Xác suất H-SCA",
              dang2: "Toán rời rạc & Đồ thị tối ưu H-SCA",
              mcPrompt: "Hệ số của $x^3$ trong khai triển nhị thức $(2x + 1)^5$ bằng:",
              mcOptions: ["$80$", "$40$", "$10$", "$16$"],
              mcAnswer: "A",
              mcExplain: "Số hạng chứa $x^3$ là $C_5^3 (2x)^3 \\cdot 1^2 = 10 \\cdot 8 x^3 = 80x^3$.",
              tfPrompt: "Gieo đồng thời hai con xúc xắc cân đối và đồng chất.",
              tfOptions: [
                "Số phần tử của không gian mẫu là $n(\\Omega) = 36$.",
                "Xác suất để tổng số chấm xuất hiện bằng $7$ là $\\frac{1}{6}$.",
                "Xác suất để cả hai con xúc xắc cùng ra mặt chẵn là $\\frac{1}{4}$.",
                "Biết tổng số chấm bằng $7$, xác suất để có ít nhất một con xuất hiện mặt $1$ chấm là $\\frac{1}{6}$.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "Tổng bằng $7$ gồm $6$ cặp $(1,6),(6,1),(2,5),(5,2),(3,4),(4,3)$, trong đó có $2$ cặp chứa mặt $1$ chấm nên xác suất có điều kiện là $\\frac{2}{6} = \\frac{1}{3} \\neq \\frac{1}{6}$.",
              saPrompt: "Có bao nhiêu số tự nhiên gồm $4$ chữ số đôi một khác nhau được lập từ các chữ số $1, 2, 3, 4, 5$?",
              saAnswer: "120",
              saExplain: "$A_5^4 = 5 \\cdot 4 \\cdot 3 \\cdot 2 = 120$.",
              essayPrompt: "Tìm độ dài đường đi ngắn nhất từ $A$ đến $D$ trên đồ thị có trọng số dương: $AC = 3, CB = 2, AB = 7, BD = 4, CD = 8$.",
              essayAnswer: "9",
              essayExplain: "Đường đi ngắn nhất là $A \\to C \\to B \\to D$ với tổng trọng số $3 + 2 + 4 = 9$.",
              essayTemplateCode: "TPL_TN27_DIJKSTRA",
            }),
          },
        ],
      },
    ],
    pacingStations: [
      {
        stationCode: "HSCA_W1_ESSAY",
        weekNumber: 1,
        sessionIndex: 1,
        stationKind: "topic_review",
        domainTag: "algebra",
        title: "Buổi 1: Giải tích Hàm ẩn & Chuẩn trình bày Tự luận Barem ĐHSP",
        durationMinutes: 60,
        targetLessonCode: "HSCA27_B01_GIAI_TICH_TU_LUAN",
        mandatory: true,
      },
      {
        stationCode: "HSCA_W1_MOCK",
        weekNumber: 1,
        sessionIndex: 2,
        stationKind: "school_mock_90m",
        domainTag: "mock_exam",
        title: "Buổi 2: Thi thử Đề Toán H-SCA ĐHSP TP.HCM #01 (90 phút)",
        durationMinutes: 90,
        targetLessonCode: "HSCA27_B01_GIAI_TICH_TU_LUAN",
        mandatory: true,
      },
    ],
  },

  // --------------------------------------------------------------------------
  // KHÓA 8: LUYỆN THI DIGITAL SAT MATH 800 (BLUEBOOK ADAPTIVE & DESMOS MASTERY)
  // --------------------------------------------------------------------------
  {
    canonicalKey: "digital_sat_800",
    title: "Luyện Thi Digital SAT Math 800 (Bluebook Adaptive 2 Modules & Desmos)",
    grade: "Lớp 12",
    productKind: "exam_pack",
    targetSegment: "sat_math",
    storefrontShelf: "exam_10_10",
    storefrontOrder: 5,
    badgeText: "4 Domains College Board · Desmos 15s",
    priceVnd: 690000,
    listPriceVnd: 990000,
    advancedPriceVnd: 850000,
    summaryFourLines: [
      "Bao trọn 4 mảng College Board: Algebra, Advanced Math, Data Analysis & Geometry/Trigonometry.",
      "Thực hành trực tiếp trên giao diện phòng thi Bluebook 2 Module thích ứng (Adaptive Module 1 -> 2).",
      "Bí kíp Desmos Graphing Regression giải 65% câu hàm số, hệ tham số & thống kê dưới 20 giây.",
      "Song ngữ thuật ngữ Toán Anh – Việt giúp đọc đề SAT 0 vấp từ vựng, bứt phá mốc 750–800 Math.",
    ],
    aiScanMonthlyQuota: 15,
    weeklyScheduleLabel: "3 buổi/tuần: Domain Concept & Desmos + Bluebook Module 1-2 + Error Log",
    chapters: [
      {
        chapterCode: "SAT800_FOUR_DOMAINS",
        position: 1,
        stageLabel: "4 Domains Digital SAT Math & Desmos",
        title: "Algebra · Advanced Math · Problem-Solving & Data Analysis · Geometry & Trig",
        summary: "Từ hệ phương trình vô nghiệm/vô số nghiệm, hàm mũ – bậc hai chứa hằng số k tới hồi quy Desmos `y_1 ~ a x_1^2 + b x_1 + c`.",
        isElectiveChuyenDe: false,
        alwaysEnabledForGraduation: true,
        formulaTopicCodes: ["CD0_NEN_TANG", "CD1_MU_LOGA", "CD6_OXY_CONIC"],
        weeklyDayPattern: "Tue · Thu · Sun (Bluebook Adaptive)",
        lessons: [
          {
            lessonCode: "SAT800_B01_ALGEBRA_ADVANCED_DESMOS",
            position: 1,
            title: "SAT Domain 1–2: Linear Systems, Quadratics, Exponentials & Desmos Slider/Regression Hacks",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "No-solution condition $\\frac{a_1}{a_2} = \\frac{b_1}{b_2} \\neq \\frac{c_1}{c_2}$, Vieta's sum/product of roots $-\\frac{b}{a}, \\frac{c}{a}$, and Desmos `~` regression.",
            dangList: [
              { code: "SAT_D1", title: "Type 1: Constant k for No Solution / Infinitely Many Solutions", focusNote: "Match slope ratio a1/a2 = b1/b2 first." },
              { code: "SAT_D2", title: "Type 2: Vertex Form & Number of Real Intersections via Discriminant / Desmos", focusNote: "Tangent line <=> Δ = b^2 - 4ac = 0." },
            ],
            formulaCardCodes: ["CD0_NEN_TANG", "CD6_OXY_CONIC"],
            casioSkillCodes: [],
            essayTemplates: [
              {
                templateCode: "TPL_SAT_QUAD_VERTEX",
                title: "Student-Produced Response (SPR): Quadratic Vertex & Constant k Tangency",
                dangLabel: "SAT Module 2 Hard SPR (780–800 Level)",
                generatorKind: "sat_desmos_vertex",
                deductionWarnings: [
                  "In SAT SPR grid-in, double-check whether the question asks for k, h + k, or the minimum value itself!",
                ],
              },
            ],
            mandatoryPack: buildFourFormatPack({
              prefix: "SAT800_B01",
              formulaTopicCode: "CD0_NEN_TANG",
              dang1: "Linear Systems & Constant k (SAT Algebra)",
              dang2: "Quadratics & Circle Equations (SAT Advanced Math)",
              mcPrompt: "In the system of linear equations $3x + 6y = 15$ and $kx + 10y = 20$, $k$ is a constant. If the system has no solution, what is the value of $k$?",
              mcOptions: ["$5$", "$3$", "$6$", "$10$"],
              mcAnswer: "A",
              mcExplain: "For no solution, $\\frac{3}{k} = \\frac{6}{10} \\neq \\frac{15}{20} \\Rightarrow 6k = 30 \\Rightarrow k = 5$.",
              tfPrompt: "Consider the quadratic function $f(x) = 2(x - 3)^2 + 7$ in the $xy$-plane.",
              tfOptions: [
                "The vertex of the parabola $y = f(x)$ is $(3, 7)$.",
                "The minimum value of $f(x)$ for all real $x$ is $7$.",
                "The $y$-intercept of the graph is $(0, 25)$.",
                "The equation $f(x) = 5$ has two distinct real solutions.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "Since $2(x-3)^2 \\ge 0$, $f(x) \\ge 7$ for all real $x$, so $f(x) = 5$ has $0$ real solutions; $f(0) = 2(9) + 7 = 25$.",
              saPrompt: "In the $xy$-plane, the circle $x^2 + y^2 - 6x + 8y = 11$ has radius $r$. What is the value of $r$?",
              saAnswer: "6",
              saExplain: "Completing the square: $(x - 3)^2 + (y + 4)^2 = 11 + 9 + 16 = 36 \\Rightarrow r = \\sqrt{36} = 6$.",
              essayPrompt: "For the quadratic function $g(x) = x^2 - 8x + 21$, the minimum value is $m$ achieved at $x = h$. Find the value of $h + m$.",
              essayAnswer: "9",
              essayExplain: "$g(x) = (x - 4)^2 + 5$, so minimum $m = 5$ occurs at $h = 4 \\Rightarrow h + m = 4 + 5 = 9$.",
              essayTemplateCode: "TPL_SAT_QUAD_VERTEX",
                      }),
          },
          {
            lessonCode: "SAT800_B02_DATA_GEOMETRY_TRIG",
            position: 2,
            title: "SAT Domain 3–4: Data Analysis, Conditional Probability, Circle Theorems & Right-Triangle Trig",
            isElectiveChuyenDe: false,
            tier1SgkSummary: "Two-way frequency tables, margin of error, complementary trig identity $\\sin x^\\circ = \\cos(90^\\circ - x^\\circ)$, and arc/sector proportions.",
            dangList: [
              { code: "SAT_B2_D1", title: "Type 3: Two-Way Tables, Median/IQR & Margin of Error Traps", focusNote: "Larger sample size => smaller margin of error; outliers shift mean much more than median." },
              { code: "SAT_B2_D2", title: "Type 4: Complementary Angles sin(A) = cos(90° - A) & Circle Tangent-Radius", focusNote: "In any right triangle ABC with C = 90°, sin A = cos B immediately." },
            ],
            formulaCardCodes: ["CD6_OXY_CONIC", "CD9_THONG_KE_XAC_SUAT_KNTT"],
            casioSkillCodes: [],
            essayTemplates: [
              {
                templateCode: "TPL_SAT_QUAD_VERTEX",
                title: "SAT Hard Module 2 Grid-In: Circle & Parabola Vertex Parameters",
                dangLabel: "SAT Geometry & Advanced Math SPR",
                generatorKind: "sat_desmos_vertex",
                deductionWarnings: ["Convert diameter to radius r = d/2 before squaring in circle area or equation!"],
              },
            ],
            mandatoryPack: buildFourFormatPack({
              prefix: "SAT800_B02",
              formulaTopicCode: "CD6_OXY_CONIC",
              dang1: "SAT Data Analysis & Probability",
              dang2: "SAT Geometry & Trigonometry",
              mcPrompt: "In right triangle $ABC$ with right angle at $C$, if $\\sin A = \\frac{4}{5}$, what is the value of $\\cos B$?",
              mcOptions: ["$\\frac{4}{5}$", "$\\frac{3}{5}$", "$\\frac{4}{3}$", "$\\frac{5}{4}$"],
              mcAnswer: "A",
              mcExplain: "Since $A + B = 90^\\circ$, $\\cos B = \\sin(90^\\circ - B) = \\sin A = \\frac{4}{5}$.",
              tfPrompt: "A data set consists of the $5$ integers $10, 12, 14, 16, 48$.",
              tfOptions: [
                "The median of the data set is $14$.",
                "The mean of the data set is $20$.",
                "If the outlier $48$ is removed, the mean decreases more than the median decreases.",
                "If $5$ is added to every value in the data set, the standard deviation increases by $5$.",
              ],
              tfAnswer: "Đ,Đ,Đ,S",
              tfExplain: "Adding a constant shifts every value equally so the standard deviation remains unchanged (does not increase by $5$).",
              saPrompt: "A circle has circumference $16\\pi$. What is the radius of the circle?",
              saAnswer: "8",
              saExplain: "$2\\pi r = 16\\pi \\Rightarrow r = 8$.",
              essayPrompt: "In the $xy$-plane, a parabola has vertex $(2, 6)$ and passes through $(0, 14)$. What is the $y$-coordinate when $x = 3$?",
              essayAnswer: "8",
              essayExplain: "$y = a(x - 2)^2 + 6$; $14 = 4a + 6 \\Rightarrow a = 2 \\Rightarrow y(3) = 2(1)^2 + 6 = 8$.",
              essayTemplateCode: "TPL_SAT_QUAD_VERTEX",
            }),
          },
        ],
      },
    ],
    pacingStations: [
      {
        stationCode: "SAT_W1_CONCEPT",
        weekNumber: 1,
        sessionIndex: 1,
        stationKind: "topic_review",
        domainTag: "algebra",
        title: "Session 1: SAT Algebra, Quadratics & Desmos Speed Workflows",
        durationMinutes: 60,
        targetLessonCode: "SAT800_B01_ALGEBRA_ADVANCED_DESMOS",
        mandatory: true,
      },
      {
        stationCode: "SAT_W1_BLUEBOOK",
        weekNumber: 1,
        sessionIndex: 2,
        stationKind: "school_mock_90m",
        domainTag: "mock_exam",
        title: "Session 2: Full Digital SAT Math Bluebook Adaptive Test #01 (Module 1 + Hard Module 2)",
        durationMinutes: 70,
        targetLessonCode: "SAT800_B01_ALGEBRA_ADVANCED_DESMOS",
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
