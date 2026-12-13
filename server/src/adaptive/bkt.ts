// Bayesian Knowledge Tracing (BKT) — code thuần, không chạm DB.
// Mỗi mã kiến thức giữ xác suất học sinh đã vững pMastery. Sau mỗi
// lượt làm câu: tính hậu nghiệm (đúng/sai có tính slip = vững mà vẫn
// sai ẩu, guess = chưa vững mà đoán trúng) rồi cộng cơ hội học được
// trong chính lượt đó (transit).

export interface BktParams {
  /** Xác suất vững ban đầu khi chưa có dữ liệu. */
  pInit: number;
  /** Xác suất chuyển từ chưa vững -> vững sau một lượt luyện. */
  pTransit: number;
  /** Xác suất sai dù đã vững (sai ẩu). */
  pSlip: number;
  /** Xác suất đúng dù chưa vững (đoán trúng). */
  pGuess: number;
}

export const DEFAULT_BKT_PARAMS: BktParams = {
  pInit: 0.1,
  pTransit: 0.15,
  pSlip: 0.1,
  pGuess: 0.2,
};

/** Kẹp xác suất vào [0, 1]; NaN coi như 0 để không lan lỗi số học. */
export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function saneParams(params: BktParams): BktParams {
  // slip/guess phải < 0.5 thì đáp án mới còn mang thông tin; kẹp để
  // tham số hỏng trong DB không làm hậu nghiệm đảo ngược.
  return {
    pInit: clamp01(params.pInit),
    pTransit: clamp01(params.pTransit),
    pSlip: Math.min(0.49, clamp01(params.pSlip)),
    pGuess: Math.min(0.49, clamp01(params.pGuess)),
  };
}

/**
 * Hậu nghiệm P(vững | kết quả) trước khi cộng transit.
 * Đúng: p(1-slip) / [p(1-slip) + (1-p)guess]
 * Sai:  p·slip     / [p·slip     + (1-p)(1-guess)]
 */
export function bktPosterior(pMastery: number, correct: boolean, params: BktParams): number {
  const p = clamp01(pMastery);
  const { pSlip, pGuess } = saneParams(params);
  const numerator = correct ? p * (1 - pSlip) : p * pSlip;
  const denominator = correct
    ? numerator + (1 - p) * pGuess
    : numerator + (1 - p) * (1 - pGuess);
  if (denominator <= 0) return p;
  return clamp01(numerator / denominator);
}

/** Cập nhật đầy đủ một lượt: hậu nghiệm rồi cộng transit. */
export function bktUpdate(pMastery: number, correct: boolean, params: BktParams): number {
  const { pTransit } = saneParams(params);
  const posterior = bktPosterior(pMastery, correct, params);
  return clamp01(posterior + (1 - posterior) * pTransit);
}
