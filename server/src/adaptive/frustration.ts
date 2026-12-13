// Phát hiện nản chí (frustration) để can thiệp kịp lúc thay vì để học
// sinh sai chuỗi dài rồi bỏ cuộc:
// - Sai liên tiếp >= 3 câu cùng mã kiến thức -> chèn câu dễ hơn một
//   bậc (confidence boost) lấy lại đà.
// - Vật lộn quá lâu (> 2.5 lần thời gian kỳ vọng) và đổi đáp án nhiều
//   (>= 3 lần) -> gợi ý (hint) thay vì để tự bơi tiếp.

export type FrustrationIntervention = "none" | "easier_question" | "confidence_boost" | "hint";

export interface FrustrationAssessment {
  frustrated: boolean;
  reasons: string[];
  intervention: FrustrationIntervention;
}

export const FRUSTRATION_STREAK_WRONG = 3;
export const FRUSTRATION_TIME_RATIO = 2.5;
export const FRUSTRATION_ANSWER_CHANGES = 3;

export function assessFrustration(input: {
  streakWrong: number;
  timeSpentMs: number;
  expectedTimeMs: number;
  answerChanges: number;
}): FrustrationAssessment {
  const reasons: string[] = [];
  const streakWrong = Math.max(0, Math.floor(input.streakWrong) || 0);
  const answerChanges = Math.max(0, Math.floor(input.answerChanges) || 0);
  const expected = Number.isFinite(input.expectedTimeMs) && input.expectedTimeMs > 0
    ? input.expectedTimeMs
    : 0;
  const struggledLong = expected > 0
    && Number.isFinite(input.timeSpentMs)
    && input.timeSpentMs > expected * FRUSTRATION_TIME_RATIO
    && answerChanges >= FRUSTRATION_ANSWER_CHANGES;

  if (streakWrong >= FRUSTRATION_STREAK_WRONG) {
    reasons.push(`Sai liên tiếp ${streakWrong} câu cùng một mã kiến thức.`);
  }
  if (struggledLong) {
    reasons.push("Làm lâu hơn 2,5 lần thời gian kỳ vọng và đổi đáp án nhiều lần.");
  }

  if (!reasons.length) return { frustrated: false, reasons, intervention: "none" };
  // Sai chuỗi dài là tín hiệu mạnh nhất: hạ độ khó ngay. Chỉ vật lộn
  // lâu thì gợi ý một nấc, vẫn để học sinh tự đi tiếp.
  const intervention: FrustrationIntervention = streakWrong >= FRUSTRATION_STREAK_WRONG
    ? "confidence_boost"
    : "hint";
  return { frustrated: true, reasons, intervention };
}
