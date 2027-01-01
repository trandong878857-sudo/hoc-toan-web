export const MOET_TRUE_FALSE_POINTS_HUNDREDTHS = [0, 10, 25, 50, 100] as const; export const MOET_MAX_POINTS_HUNDREDTHS = { multiple_choice: 25,
  true_false: 100, short_answer: 50, essay: 0, } as const; export type MoetQuestionType = keyof typeof MOET_MAX_POINTS_HUNDREDTHS;
export function scoreTrueFalseMoet(correctItems: number): { correctItems: number; pointsHundredths: number; points: number; maxPointsHundredths: number;
  ratio: number; } { const clamped = Number.isFinite(correctItems) ? Math.max(0, Math.min(4, Math.floor(correctItems)))
    : 0; const pointsHundredths = MOET_TRUE_FALSE_POINTS_HUNDREDTHS[clamped] ?? 0; return { correctItems: clamped, pointsHundredths,
    points: pointsHundredths / 100, maxPointsHundredths: 100, ratio: pointsHundredths / 100, }; }
export function gradeTrueFalseStatementsMoet(opts: { pattern: string; studentValue?: string; studentBooleans?: Array<boolean | null | undefined>;
  optionOrder?: number[]; }): { correctItems: number; totalItems: 4; allCorrect: boolean; pointsHundredths: number; points: number; maxPointsHundredths: 100;
  originalPicks: string[]; } { const order = opts.optionOrder && opts.optionOrder.length === 4 ? opts.optionOrder : []; let picks: string[];
  if (Array.isArray(opts.studentBooleans)) { picks = [0, 1, 2, 3].map((i) => { const b = opts.studentBooleans?.[i]; if (b === true) return "Đ";
      if (b === false) return "S"; return ""; }); } else { const raw = String(opts.studentValue ?? ""); const parts = raw.includes(",") ? raw.split(",")
      : raw.trim().length === 4 && /^[ĐSDTFđsdtf]+$/i.test(raw.trim()) ? raw.trim().split("")
        : raw.split(","); picks = parts.map((item) => { const up = item.trim().toLocaleUpperCase("vi");
      if (up === "Đ" || up === "D" || up === "T" || up === "TRUE" || up === "ĐÚNG" || up === "DUNG") return "Đ";
      if (up === "S" || up === "F" || up === "FALSE" || up === "SAI") return "S"; return ""; }); }
  const originalPicks = [0, 1, 2, 3].map((originalIndex) => { const displayIndex = order.length ? order.indexOf(originalIndex) : originalIndex;
    return picks[displayIndex] ?? ""; }); const correctItems = originalPicks.filter((pick, index) => pick !== "" && pick === opts.pattern[index]).length;
  const scored = scoreTrueFalseMoet(correctItems); const allCorrect = originalPicks.every((pick, index) => pick !== "" && pick === opts.pattern[index]) &&
    correctItems === 4; return { correctItems, totalItems: 4, allCorrect, pointsHundredths: scored.pointsHundredths, points: scored.points,
    maxPointsHundredths: 100, originalPicks, }; }
export function countMoetCommands(questionType: string, questionCount: number): number { const n = Math.max(0, Math.floor(Number(questionCount) || 0));
  return questionType === "true_false" ? n * 4 : n; }
