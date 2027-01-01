export const AI_PROVIDER_ORDER = ["gemini-web", "gemini", "groq", "freellmapi", "openrouter",] as const;
export type AiProvider = (typeof AI_PROVIDER_ORDER)[number]; export type AiProviderEnabledMap = Partial<Record<AiProvider, boolean>>;
export function filterEnabledAiProviders<T extends { key: AiProvider }>(providers: readonly T[], enabled: AiProviderEnabledMap,): T[] {
  return providers.filter((provider) => enabled[provider.key] !== false); }
export const AI_COOLDOWN_RATE_LIMIT_MS = 60_000; export const AI_COOLDOWN_AUTH_MS = 10 * 60_000; export const AI_COOLDOWN_TRANSIENT_MS = 30_000;
export const AI_TEXT_ATTEMPT_TIMEOUT_MS = 8_000; export const AI_VISION_ATTEMPT_TIMEOUT_MS = 25_000; export type AiFailureLike = { status: number;
  timeout?: boolean; transport?: boolean; invalid?: boolean; }; export function aiCooldownMsForFailure(failure: AiFailureLike): number {
  if (failure.status === 429) return AI_COOLDOWN_RATE_LIMIT_MS; if (failure.status === 401 || failure.status === 403 || failure.invalid) {
    return AI_COOLDOWN_AUTH_MS; }
  if (failure.timeout || failure.transport || failure.status === 0 || failure.status >= 500) { return AI_COOLDOWN_TRANSIENT_MS; }
  return 0; }
export function aiAttemptTimeoutMs(opts: { hasImages?: boolean; deadlineAt?: number; overrideMs?: number; nowMs?: number; }): number {
  const nowMs = opts.nowMs ?? Date.now(); const cap = opts.overrideMs ?? (opts.hasImages ? AI_VISION_ATTEMPT_TIMEOUT_MS : AI_TEXT_ATTEMPT_TIMEOUT_MS);
  const remaining = opts.deadlineAt ? opts.deadlineAt - nowMs : Number.POSITIVE_INFINITY; return Math.max(1_000, Math.min(cap, remaining)); }
type AiKeyState = { cooldownUntilMs: number; successCount: number; failureCount: number; emaLatencyMs: number | null; lastSuccessAtMs: number | null; };
export type AiCandidate<T> = { keyId: number; value: T }; export class AiRouter { private readonly state = new Map<string, AiKeyState>();
  private slot(provider: AiProvider, keyId: number): AiKeyState { const id = `${provider}:${keyId}`; let entry = this.state.get(id); if (!entry) { entry = {
        cooldownUntilMs: 0, successCount: 0, failureCount: 0, emaLatencyMs: null, lastSuccessAtMs: null, }; this.state.set(id, entry); }
    return entry; }
  recordSuccess(provider: AiProvider, keyId: number, latencyMs: number, nowMs = Date.now()): void { const entry = this.slot(provider, keyId);
    entry.cooldownUntilMs = 0; entry.successCount += 1; entry.lastSuccessAtMs = nowMs; const sample = Math.max(0, latencyMs);
    entry.emaLatencyMs = entry.emaLatencyMs === null ? sample
      : entry.emaLatencyMs * 0.7 + sample * 0.3; }
  recordFailure(provider: AiProvider, keyId: number, failure: AiFailureLike, nowMs = Date.now(),): number { const entry = this.slot(provider, keyId);
    entry.failureCount += 1; const cooldownMs = aiCooldownMsForFailure(failure); if (cooldownMs > 0) {
      entry.cooldownUntilMs = Math.max(entry.cooldownUntilMs, nowMs + cooldownMs); return entry.cooldownUntilMs; }
    return 0; }
  cooldownUntilMs(provider: AiProvider, keyId: number): number { return this.state.get(`${provider}:${keyId}`)?.cooldownUntilMs ?? 0; }
  isCooling(provider: AiProvider, keyId: number, nowMs = Date.now()): boolean { return this.cooldownUntilMs(provider, keyId) > nowMs; }
  orderCandidates<T>(provider: AiProvider, candidates: readonly AiCandidate<T>[], nowMs = Date.now(),
  ): { ordered: AiCandidate<T>[]; earliestExpiryMs: number | null } {
    const available: { candidate: AiCandidate<T>; index: number; entry: AiKeyState | undefined }[] = []; let earliestExpiryMs: number | null = null;
    candidates.forEach((candidate, index) => { const entry = this.state.get(`${provider}:${candidate.keyId}`); const until = entry?.cooldownUntilMs ?? 0;
      if (until > nowMs) { if (earliestExpiryMs === null || until < earliestExpiryMs) earliestExpiryMs = until; return; }
      available.push({ candidate, index, entry }); }); available.sort((a, b) => { const aOk = (a.entry?.successCount ?? 0) > 0;
      const bOk = (b.entry?.successCount ?? 0) > 0; if (aOk !== bOk) return aOk ? -1 : 1; const aLatency = a.entry?.emaLatencyMs ?? Number.POSITIVE_INFINITY;
      const bLatency = b.entry?.emaLatencyMs ?? Number.POSITIVE_INFINITY; if (aLatency !== bLatency) return aLatency - bLatency; return a.index - b.index; });
    return { ordered: available.map((item) => item.candidate), earliestExpiryMs }; }
  earliestExpiryCandidate<T>(provider: AiProvider, candidates: readonly AiCandidate<T>[],): AiCandidate<T> | null { let best: AiCandidate<T> | null = null;
    let bestUntil = Number.POSITIVE_INFINITY; for (const candidate of candidates) { const until = this.cooldownUntilMs(provider, candidate.keyId);
      if (until < bestUntil) { bestUntil = until; best = candidate; } }
    return best; } }
export const aiRouter = new AiRouter();
