// K5-4: Luật chấm điểm chuẩn Bộ GD&ĐT (Thang THPT 2025+) dùng đơn nguồn duy nhất
// cho cả nộp đề qua link (gradeShareRow), nộp đề trong app (submitGeneratedExam),
// báo cáo thống kê (computeExamReport) và Phòng học 4 bước (lessonStudyPlayerService).

export const MOET_TRUE_FALSE_POINTS_HUNDREDTHS = [0, 10, 25, 50, 100] as const;

export const MOET_MAX_POINTS_HUNDREDTHS = {
  multiple_choice: 25,
  true_false: 100,
  short_answer: 50,
  essay: 0,
} as const;

export type MoetQuestionType = keyof typeof MOET_MAX_POINTS_HUNDREDTHS;

/**
 * Tính điểm lũy tiến cho 1 câu Phần II Trắc nghiệm Đúng/Sai (4 ý/câu) theo thang Bộ GD:
 * - 0 ý đúng -> 0,00đ (0 hundredths)
 * - 1 ý đúng -> 0,10đ (10 hundredths)
 * - 2 ý đúng -> 0,25đ (25 hundredths)
 * - 3 ý đúng -> 0,50đ (50 hundredths)
 * - 4 ý đúng -> 1,00đ (100 hundredths)
 */
export function scoreTrueFalseMoet(correctItems: number): {
  correctItems: number;
  pointsHundredths: number;
  points: number;
  maxPointsHundredths: number;
  ratio: number;
} {
  const clamped = Number.isFinite(correctItems)
    ? Math.max(0, Math.min(4, Math.floor(correctItems)))
    : 0;
  const pointsHundredths = MOET_TRUE_FALSE_POINTS_HUNDREDTHS[clamped] ?? 0;
  return {
    correctItems: clamped,
    pointsHundredths,
    points: pointsHundredths / 100,
    maxPointsHundredths: 100,
    ratio: pointsHundredths / 100,
  };
}

/**
 * Chấm 1 câu Đúng/Sai 4 ý từ chuỗi lựa chọn của học sinh (`"Đ,S,Đ,S"` hoặc mảng boolean/string)
 * đối chiếu với mẫu đáp án chuẩn 4 ký tự (`"ĐSĐS"`), có hỗ trợ ánh xạ thứ tự xáo `order`.
 * Ý bỏ trống tính 0 điểm (không làm mất trắng các ý đúng còn lại).
 */
export function gradeTrueFalseStatementsMoet(opts: {
  pattern: string; // chuẩn 4 ký tự "Đ"/"S"
  studentValue?: string;
  studentBooleans?: Array<boolean | null | undefined>;
  optionOrder?: number[];
}): {
  correctItems: number;
  totalItems: 4;
  allCorrect: boolean;
  pointsHundredths: number;
  points: number;
  maxPointsHundredths: 100;
  originalPicks: string[];
} {
  const order = opts.optionOrder && opts.optionOrder.length === 4 ? opts.optionOrder : [];
  let picks: string[];
  if (Array.isArray(opts.studentBooleans)) {
    picks = [0, 1, 2, 3].map((i) => {
      const b = opts.studentBooleans?.[i];
      if (b === true) return "Đ";
      if (b === false) return "S";
      return "";
    });
  } else {
    const raw = String(opts.studentValue ?? "");
    const parts = raw.includes(",")
      ? raw.split(",")
      : raw.trim().length === 4 && /^[ĐSDTFđsdtf]+$/i.test(raw.trim())
        ? raw.trim().split("")
        : raw.split(",");
    picks = parts.map((item) => {
      const up = item.trim().toLocaleUpperCase("vi");
      if (up === "Đ" || up === "D" || up === "T" || up === "TRUE" || up === "ĐÚNG" || up === "DUNG") return "Đ";
      if (up === "S" || up === "F" || up === "FALSE" || up === "SAI") return "S";
      return "";
    });
  }

  const originalPicks = [0, 1, 2, 3].map((originalIndex) => {
    const displayIndex = order.length ? order.indexOf(originalIndex) : originalIndex;
    return picks[displayIndex] ?? "";
  });

  const correctItems = originalPicks.filter((pick, index) => pick !== "" && pick === opts.pattern[index]).length;
  const scored = scoreTrueFalseMoet(correctItems);
  const allCorrect =
    originalPicks.every((pick, index) => pick !== "" && pick === opts.pattern[index]) &&
    correctItems === 4;

  return {
    correctItems,
    totalItems: 4,
    allCorrect,
    pointsHundredths: scored.pointsHundredths,
    points: scored.points,
    maxPointsHundredths: 100,
    originalPicks,
  };
}

/** Số lệnh hỏi (ý) của từng dạng câu theo bảng đặc tả Bộ GD (Phần II: 1 câu = 4 ý). */
export function countMoetCommands(questionType: string, questionCount: number): number {
  const n = Math.max(0, Math.floor(Number(questionCount) || 0));
  return questionType === "true_false" ? n * 4 : n;
}
