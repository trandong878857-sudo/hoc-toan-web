export type TierBadgePart = {
  key: "grade" | "mode" | "goal" | "difficulty" | "coreGroup";
  title: string;
  raw: string;
  label: string;
};

export type DecodedTierBadge = {
  code: string | null;
  /** Compact 1-line label rendered on table/card chips (e.g. "K11 · Bậc 5 (9.5+) · KT2"). */
  shortLabel: string;
  /** Full readable summary label (compatible with legacy call sites). */
  label: string;
  /** Structured 5-part explanation for the click/hover detail popover. */
  parts: TierBadgePart[];
  /** Human-readable audit status line inside the popover. */
  auditSummary: string;
  auditTone: "pass" | "hold" | "unaudited";
  auditCount: number | null;
  /** Whether the code followed the 5-segment pipe schema. */
  isStructured: boolean;
};

const MODE_LABELS: Record<string, string> = {
  ALL_MODES: "Mọi chế độ luyện (Học bài + Luyện đề)",
  EXAM_ONLY: "Chuyên luyện đề thi",
  PRACTICE_ONLY: "Luyện tập theo bài",
  PRACTICE: "Luyện tập theo bài",
  DIAGNOSTIC: "Kiểm tra chẩn đoán",
  SPRINT: "Ôn tập cấp tốc",
  DAILY: "Lộ trình hằng ngày",
  HOMEWORK: "Bài tập về nhà",
};

const GOAL_LABELS: Record<string, string> = {
  THPT_95PLUS: "Mục tiêu TN THPT 9.5+",
  THPT_90PLUS: "Mục tiêu TN THPT 9.0+",
  THPT_85PLUS: "Mục tiêu TN THPT 8.5+",
  THPT_80PLUS: "Mục tiêu TN THPT 8.0+",
  THPT_7PLUS: "Mục tiêu TN THPT 7.0+",
  THPT_6PLUS: "Mục tiêu TN THPT cơ bản (6+)",
  THPT_CORE: "Trọng tâm TN THPT",
  VACT: "ĐGNL ĐHQG TP.HCM (V-ACT)",
  VACT_TOP: "ĐGNL V-ACT mục tiêu cao",
  HSCA: "ĐGNL ĐHSP TP.HCM (H-SCA)",
  SAT: "Digital SAT Math",
  SGK_CORE: "Bám sát SGK trên lớp",
  SCHOOL_EXAM: "Kiểm tra GK/HK trên trường",
  ALL_GOALS: "Mọi mục tiêu kỳ thi",
};

const CORE_GROUP_LABELS: Record<string, string> = {
  CORE_A: "Nhóm cốt lõi A (Trọng tâm chuẩn)",
  CORE_B: "Nhóm cốt lõi B (Củng cố & mở rộng)",
  CORE_C: "Nhóm cốt lõi C (Phân hóa nâng cao)",
  CORE: "Nhóm kiến thức cốt lõi",
  EXT: "Nhóm mở rộng",
  BONUS: "Nhóm nâng cao bổ trợ",
  SPECIAL: "Nhóm chuyên đề SGK",
};

function decodeGradeToken(raw: string): { short: string; full: string } {
  const token = raw.trim().toUpperCase();
  const m = token.match(/^G(10|11|12)$/);
  if (m) return { short: `K${m[1]}`, full: `Lớp ${m[1]}` };
  if (token === "ALL" || token === "THPT") return { short: "THPT", full: "Tổng hợp THPT (10–11–12)" };
  return { short: raw.trim(), full: raw.trim() };
}

function decodeModeToken(raw: string): string {
  const token = raw.trim().toUpperCase();
  return MODE_LABELS[token] ?? raw.trim().replace(/_/g, " ");
}

function decodeGoalToken(raw: string): string {
  const token = raw.trim().toUpperCase();
  if (GOAL_LABELS[token]) return GOAL_LABELS[token];
  const thptMatch = token.match(/^THPT_(\d+)PLUS$/);
  if (thptMatch) {
    const score = Number(thptMatch[1]);
    const formatted = score >= 10 ? (score / 10).toFixed(1).replace(/\.0$/, "") : String(score);
    return `Mục tiêu TN THPT ${formatted}+`;
  }
  return raw.trim().replace(/_/g, " ");
}

function decodeDifficultyToken(raw: string): { short: string; full: string } {
  const token = raw.trim().toUpperCase();
  const m = token.match(/^L([1-5])(?:_(.+))?$/);
  if (m) {
    const lvl = Number(m[1]);
    const suffix = m[2] ?? "";
    const scoreMatch = suffix.match(/(\d{2})$/);
    const scoreHint = scoreMatch
      ? `${(Number(scoreMatch[1]) / 10).toFixed(1).replace(/\.0$/, "")}+`
      : null;
    if (lvl === 1) return { short: "Bậc 1 (NB)", full: "Bậc 1 — Nhận biết nền tảng" };
    if (lvl === 2) return { short: "Bậc 2 (TH)", full: "Bậc 2 — Thông hiểu cơ bản" };
    if (lvl === 3) return { short: scoreHint ? `Bậc 3 (${scoreHint})` : "Bậc 3 (VD)", full: scoreHint ? `Bậc 3 — Vận dụng (${scoreHint})` : "Bậc 3 — Vận dụng chuẩn" };
    if (lvl === 4) return { short: scoreHint ? `Bậc 4 (${scoreHint})` : "Bậc 4 (VDC)", full: scoreHint ? `Bậc 4 — Vận dụng cao (${scoreHint})` : "Bậc 4 — Vận dụng cao (8.5+)" };
    if (lvl === 5) {
      const s = scoreHint ?? "9.5+";
      return { short: `Bậc 5 (${s})`, full: `Bậc 5 — Đỉnh cao phân hóa (${s})` };
    }
  }
  return { short: raw.trim(), full: raw.trim().replace(/_/g, " ") };
}

function decodeCoreGroupToken(raw: string): string {
  const token = raw.trim().toUpperCase();
  return CORE_GROUP_LABELS[token] ?? raw.trim().replace(/_/g, " ");
}

function describeAudit(auditCount: number | null | undefined): {
  short: string | null;
  summary: string;
  tone: "pass" | "hold" | "unaudited";
  normalized: number | null;
} {
  if (typeof auditCount === "number" && auditCount >= 2) {
    return {
      short: `KT${auditCount}`,
      summary: `${auditCount} vòng kiểm toán (KT2 · PASS — đạt chuẩn)`,
      tone: "pass",
      normalized: auditCount,
    };
  }
  if (auditCount === 1) {
    return {
      short: "KT1",
      summary: "1 vòng kiểm toán (KT1 · HOLD — chờ kiểm định vòng 2)",
      tone: "hold",
      normalized: 1,
    };
  }
  if (auditCount === 0) {
    return {
      short: "Chưa KT",
      summary: "0 vòng kiểm toán (Chưa kiểm)",
      tone: "unaudited",
      normalized: 0,
    };
  }
  return {
    short: null,
    summary: "Chưa ghi nhận vòng kiểm toán (Chưa kiểm)",
    tone: "unaudited",
    normalized: null,
  };
}

/**
 * K5-2: Giải mã gọn nhãn `tier_code` thành chip 1 dòng (vd `K11 · Bậc 5 (9.5+) · KT2`)
 * kèm 5 thành phần giải nghĩa chi tiết cho hộp chú thích khi bấm/di chuột.
 */
export function formatTierBadge(
  tierCode: string | null | undefined,
  auditCount?: number | null,
  tierMetaJson?: string | null,
): DecodedTierBadge {
  const code = (tierCode ?? "").trim();
  const audit = describeAudit(auditCount);

  if (!code) {
    return {
      code: null,
      shortLabel: "Chưa phân tầng",
      label: "Chưa phân tầng",
      parts: [],
      auditSummary: audit.summary,
      auditTone: audit.tone,
      auditCount: audit.normalized,
      isStructured: false,
    };
  }

  let metaName = "";
  if (tierMetaJson) {
    try {
      const parsed = JSON.parse(tierMetaJson) as { name?: string; label?: string; title?: string };
      metaName = String(parsed?.name ?? parsed?.label ?? parsed?.title ?? "").trim();
    } catch {
      // ignore invalid JSON
    }
  }

  const segments = code.split("|").map((s) => s.trim()).filter(Boolean);
  if (segments.length >= 4) {
    const [rawGrade = "", rawMode = "", rawGoal = "", rawDiff = "", rawCore = ""] = segments;
    const grade = decodeGradeToken(rawGrade);
    const modeLabel = decodeModeToken(rawMode);
    const goalLabel = decodeGoalToken(rawGoal);
    const diff = decodeDifficultyToken(rawDiff);
    const coreLabel = rawCore ? decodeCoreGroupToken(rawCore) : "Chưa gắn nhóm";

    const parts: TierBadgePart[] = [
      { key: "grade", title: "Khối lớp", raw: rawGrade, label: grade.full },
      { key: "mode", title: "Chế độ luyện", raw: rawMode, label: modeLabel },
      { key: "goal", title: "Nhánh mục tiêu", raw: rawGoal, label: goalLabel },
      { key: "difficulty", title: "Bậc độ khó", raw: rawDiff, label: diff.full },
      { key: "coreGroup", title: "Nhóm cốt lõi", raw: rawCore || "—", label: coreLabel },
    ];

    const shortTokens = [grade.short, diff.short];
    if (audit.short) shortTokens.push(audit.short);
    const shortLabel = shortTokens.join(" · ");
    return {
      code,
      shortLabel,
      label: shortLabel,
      parts,
      auditSummary: audit.summary,
      auditTone: audit.tone,
      auditCount: audit.normalized,
      isStructured: true,
    };
  }

  // Legacy short tier codes (e.g. T1, T2, T3, VDC-9+)
  const legacyShort = metaName && metaName !== code ? `${code} · ${metaName}` : code;
  const legacyDisplay = audit.short ? `${legacyShort} · ${audit.short}` : legacyShort;
  return {
    code,
    shortLabel: legacyShort,
    label: legacyDisplay,
    parts: [
      {
        key: "difficulty",
        title: "Mã phân tầng",
        raw: code,
        label: metaName || `Tầng phân loại ${code}`,
      },
    ],
    auditSummary: audit.summary,
    auditTone: audit.tone,
    auditCount: audit.normalized,
    isStructured: false,
  };
}

export type KnttChapterPreset = {
  chapter: string;
  isChuyenDe?: boolean;
  sampleLessons: string[];
};

/**
 * K5-3: Danh mục chuẩn SGK Toán Kết nối tri thức (Chương chính khóa + 3 Chuyên đề học tập)
 * để Combobox Chương/Chuyên đề trong Danh mục bài học & bộ lọc /ngan-hang không bao giờ bị kẹt.
 */
export const KNTT_CHAPTER_PRESETS_BY_GRADE: Record<string, KnttChapterPreset[]> = {
  "Lớp 10": [
    { chapter: "Chương I: Mệnh đề và tập hợp", sampleLessons: ["Bài 1: Mệnh đề", "Bài 2: Tập hợp và các phép toán trên tập hợp"] },
    { chapter: "Chương II: Bất phương trình và hệ bất phương trình bậc nhất hai ẩn", sampleLessons: ["Bài 3: Bất phương trình bậc nhất hai ẩn", "Bài 4: Hệ bất phương trình bậc nhất hai ẩn"] },
    { chapter: "Chương III: Hệ thức lượng trong tam giác", sampleLessons: ["Bài 5: Giá trị lượng giác của một góc từ 0° đến 180°", "Bài 6: Hệ thức lượng trong tam giác"] },
    { chapter: "Chương IV: Vectơ", sampleLessons: ["Bài 7: Các khái niệm mở đầu", "Bài 8: Tổng và hiệu của hai vectơ", "Bài 9: Tích của một vectơ với một số", "Bài 10: Vectơ trong mặt phẳng tọa độ", "Bài 11: Tích vô hướng của hai vectơ"] },
    { chapter: "Chương V: Các số đặc trưng của mẫu số liệu không ghép nhóm", sampleLessons: ["Bài 12: Số gần đúng và sai số", "Bài 13: Các số đặc trưng đo xu thế trung tâm", "Bài 14: Các số đặc trưng đo độ phân tán"] },
    { chapter: "Chương VI: Hàm số, đồ thị và ứng dụng", sampleLessons: ["Bài 15: Hàm số", "Bài 16: Hàm số bậc hai", "Bài 17: Dấu của tam thức bậc hai", "Bài 18: Phương trình quy về phương trình bậc hai"] },
    { chapter: "Chương VII: Phương pháp tọa độ trong mặt phẳng", sampleLessons: ["Bài 19: Phương trình đường thẳng", "Bài 20: Vị trí tương đối giữa hai đường thẳng. Góc và khoảng cách", "Bài 21: Đường tròn trong mặt phẳng tọa độ", "Bài 22: Ba đường conic"] },
    { chapter: "Chương VIII: Đại số tổ hợp", sampleLessons: ["Bài 23: Quy tắc đếm", "Bài 24: Hoán vị, chỉnh hợp và tổ hợp", "Bài 25: Nhị thức Newton"] },
    { chapter: "Chương IX: Tính xác suất theo định nghĩa cổ điển", sampleLessons: ["Bài 26: Biến cố và định nghĩa cổ điển của xác suất", "Bài 27: Thực hành tính xác suất theo định nghĩa cổ điển"] },
    { chapter: "Chuyên đề 1: Hệ phương trình bậc nhất ba ẩn", isChuyenDe: true, sampleLessons: ["Chuyên đề 1 - Bài 1: Hệ phương trình bậc nhất ba ẩn", "Chuyên đề 1 - Bài 2: Ứng dụng của hệ phương trình bậc nhất ba ẩn"] },
    { chapter: "Chuyên đề 2: Phương pháp quy nạp toán học. Nhị thức Newton", isChuyenDe: true, sampleLessons: ["Chuyên đề 2 - Bài 3: Phương pháp quy nạp toán học", "Chuyên đề 2 - Bài 4: Nhị thức Newton"] },
    { chapter: "Chuyên đề 3: Ba đường conic và ứng dụng", isChuyenDe: true, sampleLessons: ["Chuyên đề 3 - Bài 5: Elip", "Chuyên đề 3 - Bài 6: Hypebol", "Chuyên đề 3 - Bài 7: Parabol", "Chuyên đề 3 - Bài 8: Sự thống nhất giữa ba đường conic"] },
  ],
  "Lớp 11": [
    { chapter: "Chương I: Hàm số lượng giác và phương trình lượng giác", sampleLessons: ["Bài 1: Giá trị lượng giác của góc lượng giác", "Bài 2: Công thức lượng giác", "Bài 3: Hàm số lượng giác", "Bài 4: Phương trình lượng giác cơ bản"] },
    { chapter: "Chương II: Dãy số. Cấp số cộng và cấp số nhân", sampleLessons: ["Bài 5: Dãy số", "Bài 6: Cấp số cộng", "Bài 7: Cấp số nhân"] },
    { chapter: "Chương III: Các số đặc trưng đo xu thế trung tâm của mẫu số liệu ghép nhóm", sampleLessons: ["Bài 8: Mẫu số liệu ghép nhóm", "Bài 9: Các số đặc trưng đo xu thế trung tâm"] },
    { chapter: "Chương IV: Quan hệ song song trong không gian", sampleLessons: ["Bài 10: Đường thẳng và mặt phẳng trong không gian", "Bài 11: Hai đường thẳng song song", "Bài 12: Đường thẳng và mặt phẳng song song", "Bài 13: Hai mặt phẳng song song", "Bài 14: Phép chiếu song song"] },
    { chapter: "Chương V: Giới hạn. Hàm số liên tục", sampleLessons: ["Bài 15: Giới hạn của dãy số", "Bài 16: Giới hạn của hàm số", "Bài 17: Hàm số liên tục"] },
    { chapter: "Chương VI: Hàm số mũ và hàm số lôgarit", sampleLessons: ["Bài 18: Lũy thừa với số mũ thực", "Bài 19: Lôgarit", "Bài 20: Hàm số mũ và hàm số lôgarit", "Bài 21: Phương trình, bất phương trình mũ và lôgarit"] },
    { chapter: "Chương VII: Quan hệ vuông góc trong không gian", sampleLessons: ["Bài 22: Hai đường thẳng vuông góc", "Bài 23: Đường thẳng vuông góc với mặt phẳng", "Bài 24: Phép chiếu vuông góc. Góc giữa đường thẳng và mặt phẳng", "Bài 25: Hai mặt phẳng vuông góc", "Bài 26: Khoảng cách", "Bài 27: Thể tích"] },
    { chapter: "Chương VIII: Các quy tắc tính xác suất", sampleLessons: ["Bài 28: Biến cố hợp, biến cố giao, biến cố độc lập", "Bài 29: Công thức cộng xác suất", "Bài 30: Công thức nhân xác suất cho hai biến cố độc lập"] },
    { chapter: "Chương IX: Đạo hàm", sampleLessons: ["Bài 31: Định nghĩa và ý nghĩa của đạo hàm", "Bài 32: Các quy tắc tính đạo hàm", "Bài 33: Đạo hàm cấp hai"] },
    { chapter: "Chuyên đề 1: Phép biến hình trong mặt phẳng", isChuyenDe: true, sampleLessons: ["Chuyên đề 1 - Bài 1: Phép biến hình và phép dời hình", "Chuyên đề 1 - Bài 2: Phép tịnh tiến", "Chuyên đề 1 - Bài 3: Phép đối xứng trục", "Chuyên đề 1 - Bài 4: Phép đối xứng tâm", "Chuyên đề 1 - Bài 5: Phép quay", "Chuyên đề 1 - Bài 6: Phép vị tự", "Chuyên đề 1 - Bài 7: Phép đồng dạng"] },
    { chapter: "Chuyên đề 2: Làm quen với một vài khái niệm của lí thuyết đồ thị", isChuyenDe: true, sampleLessons: ["Chuyên đề 2 - Bài 8: Một vài khái niệm cơ bản", "Chuyên đề 2 - Bài 9: Đường đi Euler và đường đi Hamilton", "Chuyên đề 2 - Bài 10: Bài toán tìm đường đi tối ưu trong một vài trường hợp đơn giản"] },
    { chapter: "Chuyên đề 3: Một số yếu tố vẽ kĩ thuật", isChuyenDe: true, sampleLessons: ["Chuyên đề 3 - Bài 11: Hình biểu diễn của một hình, khối", "Chuyên đề 3 - Bài 12: Bản vẽ kĩ thuật"] },
  ],
  "Lớp 12": [
    { chapter: "Chương I: Ứng dụng đạo hàm để khảo sát và vẽ đồ thị hàm số", sampleLessons: ["Bài 1: Tính đơn điệu và cực trị của hàm số", "Bài 2: Giá trị lớn nhất và giá trị nhỏ nhất của hàm số", "Bài 3: Đường tiệm cận của đồ thị hàm số", "Bài 4: Khảo sát sự biến thiên và vẽ đồ thị của hàm số", "Bài 5: Ứng dụng đạo hàm để giải quyết một số vấn đề liên quan đến thực tiễn"] },
    { chapter: "Chương II: Vectơ và hệ trục tọa độ trong không gian", sampleLessons: ["Bài 6: Vectơ trong không gian", "Bài 7: Hệ trục tọa độ trong không gian", "Bài 8: Biểu thức tọa độ của các phép toán vectơ"] },
    { chapter: "Chương III: Các số đặc trưng đo mức độ phân tán của mẫu số liệu ghép nhóm", sampleLessons: ["Bài 9: Khoảng biến thiên và khoảng tứ phân vị", "Bài 10: Phương sai và độ lệch chuẩn"] },
    { chapter: "Chương IV: Nguyên hàm và tích phân", sampleLessons: ["Bài 11: Nguyên hàm", "Bài 12: Tích phân", "Bài 13: Ứng dụng hình học của tích phân"] },
    { chapter: "Chương V: Phương pháp tọa độ trong không gian", sampleLessons: ["Bài 14: Phương trình mặt phẳng", "Bài 15: Phương trình đường thẳng trong không gian", "Bài 16: Công thức tính góc trong không gian", "Bài 17: Phương trình mặt cầu"] },
    { chapter: "Chương VI: Xác suất có điều kiện", sampleLessons: ["Bài 18: Xác suất có điều kiện", "Bài 19: Công thức xác suất toàn phần và công thức Bayes"] },
    { chapter: "Chuyên đề 1: Biến ngẫu nhiên rời rạc. Các số đặc trưng của biến ngẫu nhiên rời rạc", isChuyenDe: true, sampleLessons: ["Chuyên đề 1 - Bài 1: Biến ngẫu nhiên rời rạc và các số đặc trưng", "Chuyên đề 1 - Bài 2: Biến ngẫu nhiên có phân bố nhị thức và áp dụng"] },
    { chapter: "Chuyên đề 2: Ứng dụng toán học để giải quyết một số bài toán tối ưu", isChuyenDe: true, sampleLessons: ["Chuyên đề 2 - Bài 3: Vận dụng hệ bất phương trình bậc nhất để giải quyết một số bài toán quy hoạch tuyến tính", "Chuyên đề 2 - Bài 4: Vận dụng đạo hàm để giải quyết một số bài toán tối ưu"] },
    { chapter: "Chuyên đề 3: Ứng dụng toán học trong một số vấn đề liên quan đến tài chính", isChuyenDe: true, sampleLessons: ["Chuyên đề 3 - Bài 5: Tiền tệ. Lãi suất", "Chuyên đề 3 - Bài 6: Tín dụng. Vay nợ", "Chuyên đề 3 - Bài 7: Đầu tư tài chính. Lập kế hoạch tài chính cá nhân"] },
  ],
};

export function getChapterPresetsForGrade(grade: string, existingChapters: string[] = []): KnttChapterPreset[] {
  const g = grade.trim();
  const base: KnttChapterPreset[] = g
    ? (KNTT_CHAPTER_PRESETS_BY_GRADE[g] ?? [])
    : Object.values(KNTT_CHAPTER_PRESETS_BY_GRADE).flat();
  const seen = new Set(base.map((p) => p.chapter.toLocaleLowerCase("vi")));
  const extras: KnttChapterPreset[] = [];
  for (const ch of existingChapters) {
    const clean = ch.trim();
    if (!clean) continue;
    const key = clean.toLocaleLowerCase("vi");
    if (seen.has(key)) continue;
    seen.add(key);
    extras.push({
      chapter: clean,
      isChuyenDe: /^chuyên đề/i.test(clean),
      sampleLessons: [],
    });
  }
  return [...base, ...extras];
}
