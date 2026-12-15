// ===== AI router: cooldown + smart routing (pure, không I/O) =====
// Lớp quyết định THUẦN cho chuỗi gọi AI trong actions.ts: không đọc DB,
// không gọi mạng, đồng hồ truyền vào được (nowMs) để test xác định.
// Trạng thái nằm trong bộ nhớ tiến trình (mất khi restart — chấp nhận
// được: cooldown dài nhất 10 phút, restart xong thử lại một lượt là tự
// học lại). Khóa trạng thái theo provider + keyId (id dòng key trong DB,
// KHÔNG bao giờ dùng bản thân API key làm khóa/log).
//
// Quy tắc (Alpha chốt 14/12/2026):
// - Cooldown sau lỗi: 429 → 60 giây; 401/403 (key sai/bị thu hồi) →
//   10 phút; timeout / 5xx / lỗi mạng (status 0) → 30 giây. Lỗi khác
//   (400 fatal — lỗi ở yêu cầu) không cooldown: xoay key cũng vô ích.
// - Smart routing trong từng hãng: key từng thành công và nhanh (EMA độ
//   trễ thấp) đi trước; chưa có lịch sử thì giữ nguyên thứ tự đầu vào
//   (thứ tự xoay vòng LRU sẵn có của actions.ts). Thứ tự HÃNG không đổi:
//   Gemini Web (Pro) → Gemini → Groq → FreeLLMAPI → OpenRouter.
// - Safety valve: mọi key của một hãng đang cooldown thì vẫn trả về
//   đúng MỘT key hết cooldown sớm nhất (earliest expiry) khi caller yêu
//   cầu force — thà thử một lượt có cơ hội nhất còn hơn báo lỗi ngay
//   trong khi hạn mức có thể đã hồi sớm hơn đồng hồ của app.
// - Ngân sách một lượt gọi hãng: chữ 8 giây, có ảnh (vision) 15 giây,
//   không vượt hạn chót chung; caller truyền override cho đường dài
//   (phân tích tài liệu 300 giây) để giữ nguyên hành vi cũ ở đó.

export const AI_PROVIDER_ORDER = [
  "gemini-web",
  "gemini",
  "groq",
  "freellmapi",
  "openrouter",
] as const;
export type AiProvider = (typeof AI_PROVIDER_ORDER)[number];

// Trạng thái bật/tắt từng hãng do chủ sở hữu chọn trong Cài đặt AI.
// Thiếu khóa = bật (cài đặt cũ chưa có dòng settings vẫn chạy như trước).
export type AiProviderEnabledMap = Partial<Record<AiProvider, boolean>>;

// Lọc danh sách hãng theo công tắc bật/tắt, giữ nguyên thứ tự chuỗi:
// hãng đang tắt bị loại hoàn toàn khỏi lượt gọi.
export function filterEnabledAiProviders<T extends { key: AiProvider }>(
  providers: readonly T[],
  enabled: AiProviderEnabledMap,
): T[] {
  return providers.filter((provider) => enabled[provider.key] !== false);
}

export const AI_COOLDOWN_RATE_LIMIT_MS = 60_000;
export const AI_COOLDOWN_AUTH_MS = 10 * 60_000;
export const AI_COOLDOWN_TRANSIENT_MS = 30_000;
export const AI_TEXT_ATTEMPT_TIMEOUT_MS = 8_000;
export const AI_VISION_ATTEMPT_TIMEOUT_MS = 15_000;

export type AiFailureLike = {
  status: number;
  timeout?: boolean;
  transport?: boolean;
  invalid?: boolean;
};

// Thời gian cooldown cho một lỗi; 0 = không cooldown.
export function aiCooldownMsForFailure(failure: AiFailureLike): number {
  if (failure.status === 429) return AI_COOLDOWN_RATE_LIMIT_MS;
  if (failure.status === 401 || failure.status === 403 || failure.invalid) {
    return AI_COOLDOWN_AUTH_MS;
  }
  if (failure.timeout || failure.transport || failure.status === 0 || failure.status >= 500) {
    return AI_COOLDOWN_TRANSIENT_MS;
  }
  return 0;
}

// Ngân sách fetch cho MỘT lượt gọi hãng (AbortSignal.timeout ở tầng
// privileged nhận đúng số này): chữ 8s / vision 15s, override cho đường
// dài, và không bao giờ vượt thời gian còn lại tới hạn chót chung.
export function aiAttemptTimeoutMs(opts: {
  hasImages?: boolean;
  deadlineAt?: number;
  overrideMs?: number;
  nowMs?: number;
}): number {
  const nowMs = opts.nowMs ?? Date.now();
  const cap = opts.overrideMs
    ?? (opts.hasImages ? AI_VISION_ATTEMPT_TIMEOUT_MS : AI_TEXT_ATTEMPT_TIMEOUT_MS);
  const remaining = opts.deadlineAt ? opts.deadlineAt - nowMs : Number.POSITIVE_INFINITY;
  return Math.max(1_000, Math.min(cap, remaining));
}

type AiKeyState = {
  cooldownUntilMs: number;
  successCount: number;
  failureCount: number;
  // EMA độ trễ lượt thành công; null = chưa từng thành công.
  emaLatencyMs: number | null;
  lastSuccessAtMs: number | null;
};

export type AiCandidate<T> = { keyId: number; value: T };

export class AiRouter {
  private readonly state = new Map<string, AiKeyState>();

  private slot(provider: AiProvider, keyId: number): AiKeyState {
    const id = `${provider}:${keyId}`;
    let entry = this.state.get(id);
    if (!entry) {
      entry = {
        cooldownUntilMs: 0,
        successCount: 0,
        failureCount: 0,
        emaLatencyMs: null,
        lastSuccessAtMs: null,
      };
      this.state.set(id, entry);
    }
    return entry;
  }

  recordSuccess(provider: AiProvider, keyId: number, latencyMs: number, nowMs = Date.now()): void {
    const entry = this.slot(provider, keyId);
    entry.cooldownUntilMs = 0;
    entry.successCount += 1;
    entry.lastSuccessAtMs = nowMs;
    const sample = Math.max(0, latencyMs);
    entry.emaLatencyMs = entry.emaLatencyMs === null
      ? sample
      : entry.emaLatencyMs * 0.7 + sample * 0.3;
  }

  // Trả về mốc hết cooldown (epoch ms); 0 nếu lỗi này không cooldown.
  recordFailure(
    provider: AiProvider,
    keyId: number,
    failure: AiFailureLike,
    nowMs = Date.now(),
  ): number {
    const entry = this.slot(provider, keyId);
    entry.failureCount += 1;
    const cooldownMs = aiCooldownMsForFailure(failure);
    if (cooldownMs > 0) {
      entry.cooldownUntilMs = Math.max(entry.cooldownUntilMs, nowMs + cooldownMs);
      return entry.cooldownUntilMs;
    }
    return 0;
  }

  cooldownUntilMs(provider: AiProvider, keyId: number): number {
    return this.state.get(`${provider}:${keyId}`)?.cooldownUntilMs ?? 0;
  }

  isCooling(provider: AiProvider, keyId: number, nowMs = Date.now()): boolean {
    return this.cooldownUntilMs(provider, keyId) > nowMs;
  }

  // Sắp xếp ứng viên của MỘT hãng: bỏ key đang cooldown; key từng thành
  // công đi trước, nhanh hơn (EMA thấp hơn) trước, hòa thì giữ thứ tự
  // đầu vào. Mọi key đều cooldown → trả [] kèm earliestExpiryMs để
  // caller quyết safety valve (force) hay chuyển hãng.
  orderCandidates<T>(
    provider: AiProvider,
    candidates: readonly AiCandidate<T>[],
    nowMs = Date.now(),
  ): { ordered: AiCandidate<T>[]; earliestExpiryMs: number | null } {
    const available: { candidate: AiCandidate<T>; index: number; entry: AiKeyState | undefined }[] = [];
    let earliestExpiryMs: number | null = null;
    candidates.forEach((candidate, index) => {
      const entry = this.state.get(`${provider}:${candidate.keyId}`);
      const until = entry?.cooldownUntilMs ?? 0;
      if (until > nowMs) {
        if (earliestExpiryMs === null || until < earliestExpiryMs) earliestExpiryMs = until;
        return;
      }
      available.push({ candidate, index, entry });
    });
    available.sort((a, b) => {
      const aOk = (a.entry?.successCount ?? 0) > 0;
      const bOk = (b.entry?.successCount ?? 0) > 0;
      if (aOk !== bOk) return aOk ? -1 : 1;
      const aLatency = a.entry?.emaLatencyMs ?? Number.POSITIVE_INFINITY;
      const bLatency = b.entry?.emaLatencyMs ?? Number.POSITIVE_INFINITY;
      if (aLatency !== bLatency) return aLatency - bLatency;
      return a.index - b.index;
    });
    return { ordered: available.map((item) => item.candidate), earliestExpiryMs };
  }

  // Safety valve: key hết cooldown sớm nhất trong danh sách (hòa thì
  // key đứng trước trong thứ tự đầu vào); null nếu danh sách rỗng.
  earliestExpiryCandidate<T>(
    provider: AiProvider,
    candidates: readonly AiCandidate<T>[],
  ): AiCandidate<T> | null {
    let best: AiCandidate<T> | null = null;
    let bestUntil = Number.POSITIVE_INFINITY;
    for (const candidate of candidates) {
      const until = this.cooldownUntilMs(provider, candidate.keyId);
      if (until < bestUntil) {
        bestUntil = until;
        best = candidate;
      }
    }
    return best;
  }
}

// Singleton dùng chung cả tiến trình server (actions.ts import cái này).
export const aiRouter = new AiRouter();
