// Response Time Effort (RTE): phát hiện đoán nhanh (rapid guessing).
// Trả lời nhanh hơn ngưỡng max(3 giây, 25% thời gian kỳ vọng của câu)
// thì gần như chắc chắn chưa đọc đề — lượt đó không được cộng mastery
// và lời giải bị khóa (học sinh phải làm lại tử tế mới xem được).

export const RAPID_GUESS_FLOOR_MS = 3000;
export const RAPID_GUESS_RATIO = 0.25;
export const DEFAULT_EXPECTED_TIME_MS = 60000;

/** Ngưỡng đoán nhanh cho một câu có thời gian kỳ vọng cho trước. */
export function rapidGuessThresholdMs(expectedTimeMs: number): number {
  const expected = Number.isFinite(expectedTimeMs) && expectedTimeMs > 0
    ? expectedTimeMs
    : DEFAULT_EXPECTED_TIME_MS;
  return Math.max(RAPID_GUESS_FLOOR_MS, expected * RAPID_GUESS_RATIO);
}

/**
 * Lượt làm có phải đoán nhanh không. timeSpentMs <= 0 nghĩa là không
 * đo được thời gian (vd bài giấy quét) — không kết tội đoán nhanh.
 */
export function isRapidGuess(timeSpentMs: number, expectedTimeMs: number): boolean {
  if (!Number.isFinite(timeSpentMs) || timeSpentMs <= 0) return false;
  return timeSpentMs < rapidGuessThresholdMs(expectedTimeMs);
}
