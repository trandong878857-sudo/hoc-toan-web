// Quên lãng theo đường cong Ebbinghaus dạng nửa đời (half-life):
// pEffective = pBase + (p - pBase) * 0.5^(số ngày / halfLifeDays).
// pBase là sàn quên (mặc định pInit của BKT): quên lâu đến đâu cũng
// không tụt dưới mức ban đầu. halfLife tự giãn khi nhớ tốt (đúng sau
// khoảng nghỉ dài) và co lại khi sai — kiểu FSRS rút gọn.

import { clamp01 } from "./bkt";

export const DEFAULT_HALF_LIFE_DAYS = 7;
export const MIN_HALF_LIFE_DAYS = 0.5;
export const MAX_HALF_LIFE_DAYS = 90;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Số ngày (thập phân, không âm) giữa hai mốc epoch ms. */
export function daysBetween(fromMs: number, toMs: number): number {
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return 0;
  return Math.max(0, (toMs - fromMs) / MS_PER_DAY);
}

/**
 * Xác suất vững hiệu dụng sau `daysSincePractice` ngày không luyện.
 * halfLife <= 0 hoặc hỏng thì coi như không quên (trả nguyên p) để
 * dữ liệu xấu không xóa sạch tiến độ của học sinh.
 */
export function effectiveMastery(
  pMastery: number,
  opts: { pBase: number; daysSincePractice: number; halfLifeDays: number },
): number {
  const p = clamp01(pMastery);
  const pBase = clamp01(opts.pBase);
  const days = Math.max(0, Number.isFinite(opts.daysSincePractice) ? opts.daysSincePractice : 0);
  const halfLife = opts.halfLifeDays;
  if (!Number.isFinite(halfLife) || halfLife <= 0 || days === 0) return p;
  const decay = Math.pow(0.5, days / halfLife);
  return clamp01(pBase + (p - pBase) * decay);
}

/**
 * Cập nhật nửa đời sau một lượt luyện: đúng thì nhân 1.6 (nhớ bền
 * hơn), sai thì nhân 0.6 (cần ôn sớm hơn), luôn kẹp trong
 * [MIN, MAX] ngày.
 */
export function updateHalfLife(halfLifeDays: number, correct: boolean): number {
  const current = Number.isFinite(halfLifeDays) && halfLifeDays > 0
    ? halfLifeDays
    : DEFAULT_HALF_LIFE_DAYS;
  const next = correct ? current * 1.6 : current * 0.6;
  return Math.min(MAX_HALF_LIFE_DAYS, Math.max(MIN_HALF_LIFE_DAYS, next));
}
