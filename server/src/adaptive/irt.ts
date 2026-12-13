// IRT 3PL (Item Response Theory, mô hình 3 tham số):
// P(đúng | theta) = c + (1 - c) / (1 + exp(-a(theta - b)))
// a = độ phân biệt, b = độ khó, c = xác suất đoán trúng.
// Chỉ hiệu chuẩn/dùng IRT khi một câu có >= 200 lượt làm thật;
// trước đó hệ thống chạy BKT + mức độ 1-4 như thường.

export const IRT_MIN_RESPONSES = 200;

export interface IrtItemParams {
  a: number;
  b: number;
  c: number;
}

export interface IrtItem extends IrtItemParams {
  id: number;
}

function saneParams(params: IrtItemParams): IrtItemParams {
  return {
    a: Number.isFinite(params.a) && params.a > 0 ? Math.min(3, params.a) : 1,
    b: Number.isFinite(params.b) ? Math.max(-4, Math.min(4, params.b)) : 0,
    c: Number.isFinite(params.c) ? Math.max(0, Math.min(0.5, params.c)) : 0.2,
  };
}

/** Câu đã đủ dữ liệu để dùng tham số IRT chưa. */
export function isIrtReady(responseCount: number): boolean {
  return Number.isFinite(responseCount) && responseCount >= IRT_MIN_RESPONSES;
}

/** Xác suất làm đúng theo 3PL tại năng lực theta. */
export function irtProbability(theta: number, params: IrtItemParams): number {
  const { a, b, c } = saneParams(params);
  const t = Number.isFinite(theta) ? Math.max(-6, Math.min(6, theta)) : 0;
  const logistic = 1 / (1 + Math.exp(-a * (t - b)));
  return c + (1 - c) * logistic;
}

/**
 * Thông tin Fisher của câu tại theta — câu cho nhiều thông tin nhất
 * là câu có độ khó gần năng lực hiện tại và độ phân biệt cao.
 * I(theta) = a^2 * ((P - c)/(1 - c))^2 * (1 - P)/P
 */
export function fisherInformation(theta: number, params: IrtItemParams): number {
  const { a, c } = saneParams(params);
  const p = irtProbability(theta, params);
  if (p <= 0 || p >= 1) return 0;
  const ratio = (p - c) / (1 - c);
  return a * a * ratio * ratio * ((1 - p) / p);
}

/**
 * Chọn câu tiếp theo tối ưu thông tin tại theta, bỏ qua câu đã dùng.
 * Trả null khi không còn câu ứng viên.
 */
export function selectNextItem(
  theta: number,
  items: IrtItem[],
  usedIds: ReadonlySet<number> = new Set(),
): IrtItem | null {
  let best: IrtItem | null = null;
  let bestInfo = -1;
  for (const item of items) {
    if (usedIds.has(item.id)) continue;
    const info = fisherInformation(theta, item);
    if (info > bestInfo) {
      bestInfo = info;
      best = item;
    }
  }
  return best;
}

/**
 * Ước lượng theta bằng lưới MLE thô (-4..4, bước 0.05) từ lịch sử
 * đúng/sai kèm tham số câu. Không có dữ liệu thì 0 (trung bình).
 */
export function estimateTheta(
  responses: Array<{ correct: boolean; params: IrtItemParams }>,
): number {
  if (!responses.length) return 0;
  let bestTheta = 0;
  let bestLogLikelihood = Number.NEGATIVE_INFINITY;
  for (let theta = -4; theta <= 4.0001; theta += 0.05) {
    let logLikelihood = 0;
    for (const response of responses) {
      const p = Math.min(0.999, Math.max(0.001, irtProbability(theta, response.params)));
      logLikelihood += response.correct ? Math.log(p) : Math.log(1 - p);
    }
    if (logLikelihood > bestLogLikelihood) {
      bestLogLikelihood = logLikelihood;
      bestTheta = theta;
    }
  }
  return Math.round(bestTheta * 100) / 100;
}
