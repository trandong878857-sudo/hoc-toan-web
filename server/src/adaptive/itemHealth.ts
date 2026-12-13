// Sức khỏe câu hỏi (item health): câu tốt phải phân biệt được học
// sinh giỏi/yếu — học sinh điểm tổng cao làm đúng nhiều hơn. Đo bằng
// tương quan point-biserial giữa đúng/sai câu này và điểm tổng của
// học sinh. Đủ >= 30 lượt mà tương quan <= 0 thì gắn cờ: câu có thể
// sai đáp án, mơ hồ, hoặc quá dễ/quá khó tới mức không phân biệt.

export const ITEM_HEALTH_MIN_ATTEMPTS = 30;

export interface ItemAttemptSample {
  correct: boolean;
  /** Điểm tổng / tỉ lệ đúng chung của học sinh đó (thang tùy ý). */
  totalScore: number;
}

/**
 * Tương quan Pearson giữa biến nhị phân đúng/sai và điểm tổng
 * (point-biserial). Trả null khi không tính được (ít mẫu, một phía
 * không có biến thiên — vd mọi người đều đúng).
 */
export function pointBiserial(samples: ItemAttemptSample[]): number | null {
  const usable = samples.filter((sample) => Number.isFinite(sample.totalScore));
  if (usable.length < 2) return null;
  const n = usable.length;
  const meanX = usable.reduce((sum, s) => sum + (s.correct ? 1 : 0), 0) / n;
  const meanY = usable.reduce((sum, s) => sum + s.totalScore, 0) / n;
  let cov = 0;
  let varX = 0;
  let varY = 0;
  for (const sample of usable) {
    const dx = (sample.correct ? 1 : 0) - meanX;
    const dy = sample.totalScore - meanY;
    cov += dx * dy;
    varX += dx * dx;
    varY += dy * dy;
  }
  if (varX <= 0 || varY <= 0) return null;
  return cov / Math.sqrt(varX * varY);
}

export interface ItemHealthAssessment {
  attempts: number;
  /** Tỉ lệ đúng (độ dễ thực nghiệm), null khi chưa có lượt. */
  pValue: number | null;
  correlation: number | null;
  status: "ok" | "flagged";
  reason: string;
}

/** Đánh giá một câu: gắn cờ khi >= 30 lượt và tương quan <= 0. */
export function assessItemHealth(samples: ItemAttemptSample[]): ItemHealthAssessment {
  const attempts = samples.length;
  const pValue = attempts
    ? samples.filter((sample) => sample.correct).length / attempts
    : null;
  const correlation = pointBiserial(samples);
  if (attempts >= ITEM_HEALTH_MIN_ATTEMPTS && correlation !== null && correlation <= 0) {
    return {
      attempts,
      pValue,
      correlation,
      status: "flagged",
      reason: `Tương quan point-biserial ${correlation.toFixed(3)} <= 0 sau ${attempts} lượt: học sinh điểm cao không làm đúng câu này nhiều hơn — kiểm tra đáp án/đề bài.`,
    };
  }
  return {
    attempts,
    pValue,
    correlation,
    status: "ok",
    reason: attempts < ITEM_HEALTH_MIN_ATTEMPTS
      ? `Chưa đủ ${ITEM_HEALTH_MIN_ATTEMPTS} lượt để kết luận (${attempts} lượt).`
      : correlation === null
        ? "Không tính được tương quan (thiếu biến thiên) — giữ nguyên trạng thái."
        : `Tương quan ${correlation.toFixed(3)} > 0 sau ${attempts} lượt.`,
  };
}
