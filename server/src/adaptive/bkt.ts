export interface BktParams { pInit: number; pTransit: number; pSlip: number; pGuess: number; }
export const DEFAULT_BKT_PARAMS: BktParams = { pInit: 0.1, pTransit: 0.15, pSlip: 0.1, pGuess: 0.2, }; export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0; return Math.min(1, Math.max(0, value)); }
function saneParams(params: BktParams): BktParams { return { pInit: clamp01(params.pInit), pTransit: clamp01(params.pTransit),
    pSlip: Math.min(0.49, clamp01(params.pSlip)), pGuess: Math.min(0.49, clamp01(params.pGuess)), }; }
export function bktPosterior(pMastery: number, correct: boolean, params: BktParams): number { const p = clamp01(pMastery);
  const { pSlip, pGuess } = saneParams(params); const numerator = correct ? p * (1 - pSlip) : p * pSlip; const denominator = correct
    ? numerator + (1 - p) * pGuess
    : numerator + (1 - p) * (1 - pGuess); if (denominator <= 0) return p; return clamp01(numerator / denominator); }
export function bktUpdate(pMastery: number, correct: boolean, params: BktParams): number { const { pTransit } = saneParams(params);
  const posterior = bktPosterior(pMastery, correct, params); return clamp01(posterior + (1 - posterior) * pTransit); }
