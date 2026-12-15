// Kiểm AI router thuần (cooldown/smart routing/safety valve/timeout):
// bun test server/src/aiRouter.test.ts
import { describe, expect, test } from "bun:test";
import {
  AI_PROVIDER_ORDER,
  AiRouter,
  aiAttemptTimeoutMs,
  aiCooldownMsForFailure,
  filterEnabledAiProviders,
} from "./aiRouter";

const NOW = 1_000_000;

describe("aiCooldownMsForFailure", () => {
  test("429 → 60s, 401/403/invalid → 10 phút", () => {
    expect(aiCooldownMsForFailure({ status: 429 })).toBe(60_000);
    expect(aiCooldownMsForFailure({ status: 401 })).toBe(600_000);
    expect(aiCooldownMsForFailure({ status: 403 })).toBe(600_000);
    expect(aiCooldownMsForFailure({ status: 400, invalid: true })).toBe(600_000);
  });
  test("timeout/5xx/mạng → 30s; 400 fatal → không cooldown", () => {
    expect(aiCooldownMsForFailure({ status: 0, timeout: true })).toBe(30_000);
    expect(aiCooldownMsForFailure({ status: 0, transport: true })).toBe(30_000);
    expect(aiCooldownMsForFailure({ status: 0 })).toBe(30_000);
    expect(aiCooldownMsForFailure({ status: 503 })).toBe(30_000);
    expect(aiCooldownMsForFailure({ status: 400 })).toBe(0);
  });
});

describe("filterEnabledAiProviders (công tắc bật/tắt từng hãng)", () => {
  const providers = AI_PROVIDER_ORDER.map((key) => ({ key }));
  test("mặc định/thiếu khóa = bật hết, giữ nguyên thứ tự", () => {
    expect(filterEnabledAiProviders(providers, {}).map((p) => p.key))
      .toEqual([...AI_PROVIDER_ORDER]);
  });
  test("tắt hãng giữa chuỗi thì bỏ qua, hãng sau vẫn giữ thứ tự", () => {
    expect(filterEnabledAiProviders(providers, { groq: false }).map((p) => p.key))
      .toEqual(["gemini-web", "gemini", "freellmapi", "openrouter"]);
  });
  test("tắt hãng đầu chuỗi thì bắt đầu từ hãng kế tiếp đang bật", () => {
    expect(filterEnabledAiProviders(providers, { "gemini-web": false })[0]?.key)
      .toBe("gemini");
  });
  test("tắt hết thì danh sách rỗng", () => {
    expect(filterEnabledAiProviders(providers, {
      "gemini-web": false, gemini: false, groq: false,
      freellmapi: false, openrouter: false,
    })).toEqual([]);
  });
});

describe("aiAttemptTimeoutMs", () => {
  test("chữ 8s, vision 15s, không vượt hạn chót chung", () => {
    expect(aiAttemptTimeoutMs({ nowMs: NOW })).toBe(8_000);
    expect(aiAttemptTimeoutMs({ hasImages: true, nowMs: NOW })).toBe(15_000);
    expect(aiAttemptTimeoutMs({ deadlineAt: NOW + 3_000, nowMs: NOW })).toBe(3_000);
    expect(aiAttemptTimeoutMs({ hasImages: true, deadlineAt: NOW + 60_000, nowMs: NOW })).toBe(15_000);
  });
  test("override cho đường dài vẫn bị chặn bởi hạn chót", () => {
    expect(aiAttemptTimeoutMs({ overrideMs: 25_000, nowMs: NOW })).toBe(25_000);
    expect(aiAttemptTimeoutMs({ overrideMs: 25_000, deadlineAt: NOW + 10_000, nowMs: NOW })).toBe(10_000);
  });
});

describe("AiRouter cooldown theo provider+keyId", () => {
  test("key lỗi bị bỏ qua, key khác + hãng khác không ảnh hưởng", () => {
    const router = new AiRouter();
    router.recordFailure("gemini", 1, { status: 429 }, NOW);
    const { ordered, earliestExpiryMs } = router.orderCandidates(
      "gemini",
      [{ keyId: 1, value: "a" }, { keyId: 2, value: "b" }],
      NOW + 1_000,
    );
    expect(ordered.map((c) => c.keyId)).toEqual([2]);
    expect(earliestExpiryMs).toBe(NOW + 60_000);
    // Cùng keyId ở hãng khác không bị cooldown lây.
    expect(router.isCooling("groq", 1, NOW + 1_000)).toBe(false);
    // Hết 60s thì key dùng lại được.
    expect(router.isCooling("gemini", 1, NOW + 60_000)).toBe(false);
  });

  test("401 giữ 10 phút; thành công xóa cooldown", () => {
    const router = new AiRouter();
    router.recordFailure("groq", 7, { status: 401 }, NOW);
    expect(router.isCooling("groq", 7, NOW + 9 * 60_000)).toBe(true);
    router.recordSuccess("groq", 7, 900, NOW + 9 * 60_000);
    expect(router.isCooling("groq", 7, NOW + 9 * 60_000)).toBe(false);
  });
});

describe("AiRouter smart routing + safety valve", () => {
  test("key từng thành công và nhanh hơn đi trước; chưa có lịch sử giữ thứ tự vào", () => {
    const router = new AiRouter();
    const candidates = [
      { keyId: 1, value: "a" },
      { keyId: 2, value: "b" },
      { keyId: 3, value: "c" },
    ];
    expect(router.orderCandidates("gemini", candidates, NOW).ordered.map((c) => c.keyId))
      .toEqual([1, 2, 3]);
    router.recordSuccess("gemini", 3, 4_000, NOW);
    router.recordSuccess("gemini", 2, 800, NOW);
    expect(router.orderCandidates("gemini", candidates, NOW).ordered.map((c) => c.keyId))
      .toEqual([2, 3, 1]);
  });

  test("mọi key cooldown → ordered rỗng, safety valve chọn hết hạn sớm nhất", () => {
    const router = new AiRouter();
    router.recordFailure("openrouter", 1, { status: 401 }, NOW); // +10 phút
    router.recordFailure("openrouter", 2, { status: 429 }, NOW); // +60s
    router.recordFailure("openrouter", 3, { status: 503 }, NOW); // +30s
    const candidates = [
      { keyId: 1, value: "a" },
      { keyId: 2, value: "b" },
      { keyId: 3, value: "c" },
    ];
    const { ordered, earliestExpiryMs } = router.orderCandidates("openrouter", candidates, NOW + 1_000);
    expect(ordered).toEqual([]);
    expect(earliestExpiryMs).toBe(NOW + 30_000);
    expect(router.earliestExpiryCandidate("openrouter", candidates)?.keyId).toBe(3);
  });
});
