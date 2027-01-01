import { clamp01 } from "./bkt"; export const DEFAULT_HALF_LIFE_DAYS = 7; export const MIN_HALF_LIFE_DAYS = 0.5; export const MAX_HALF_LIFE_DAYS = 90;
const MS_PER_DAY = 24 * 60 * 60 * 1000; export function daysBetween(fromMs: number, toMs: number): number {
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return 0; return Math.max(0, (toMs - fromMs) / MS_PER_DAY); }
export function effectiveMastery(pMastery: number, opts: { pBase: number; daysSincePractice: number; halfLifeDays: number },): number {
  const p = clamp01(pMastery); const pBase = clamp01(opts.pBase);
  const days = Math.max(0, Number.isFinite(opts.daysSincePractice) ? opts.daysSincePractice : 0); const halfLife = opts.halfLifeDays;
  if (!Number.isFinite(halfLife) || halfLife <= 0 || days === 0) return p; const decay = Math.pow(0.5, days / halfLife);
  return clamp01(pBase + (p - pBase) * decay); }
export function updateHalfLife(halfLifeDays: number, correct: boolean): number { const current = Number.isFinite(halfLifeDays) && halfLifeDays > 0
    ? halfLifeDays
    : DEFAULT_HALF_LIFE_DAYS; const next = correct ? current * 1.6 : current * 0.6; return Math.min(MAX_HALF_LIFE_DAYS, Math.max(MIN_HALF_LIFE_DAYS, next)); }
