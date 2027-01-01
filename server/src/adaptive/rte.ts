export const RAPID_GUESS_FLOOR_MS = 3000; export const RAPID_GUESS_RATIO = 0.25; export const DEFAULT_EXPECTED_TIME_MS = 60000;
export function rapidGuessThresholdMs(expectedTimeMs: number): number { const expected = Number.isFinite(expectedTimeMs) && expectedTimeMs > 0 ? expectedTimeMs
    : DEFAULT_EXPECTED_TIME_MS; return Math.max(RAPID_GUESS_FLOOR_MS, expected * RAPID_GUESS_RATIO); }
export function isRapidGuess(timeSpentMs: number, expectedTimeMs: number): boolean { if (!Number.isFinite(timeSpentMs) || timeSpentMs <= 0) return false;
  return timeSpentMs < rapidGuessThresholdMs(expectedTimeMs); }
