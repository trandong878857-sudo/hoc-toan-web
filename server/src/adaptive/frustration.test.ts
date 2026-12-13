// Test phát hiện nản chí. Chạy: bun test server/src/adaptive/frustration.test.ts
import { describe, expect, test } from "bun:test";
import { assessFrustration } from "./frustration";

const base = { streakWrong: 0, timeSpentMs: 60000, expectedTimeMs: 60000, answerChanges: 0 };

describe("assessFrustration", () => {
  test("bình thường thì không can thiệp", () => {
    const result = assessFrustration(base);
    expect(result.frustrated).toBe(false);
    expect(result.intervention).toBe("none");
    expect(result.reasons).toEqual([]);
  });

  test("sai liên tiếp 3 câu -> chèn câu dễ lấy lại đà", () => {
    const result = assessFrustration({ ...base, streakWrong: 3 });
    expect(result.frustrated).toBe(true);
    expect(result.intervention).toBe("confidence_boost");
    expect(assessFrustration({ ...base, streakWrong: 2 }).frustrated).toBe(false);
  });

  test("vật lộn lâu + đổi đáp án nhiều -> gợi ý", () => {
    const result = assessFrustration({ ...base, timeSpentMs: 200000, answerChanges: 4 });
    expect(result.frustrated).toBe(true);
    expect(result.intervention).toBe("hint");
  });

  test("lâu nhưng không đổi đáp án, hoặc đổi nhiều nhưng nhanh: chưa nản", () => {
    expect(assessFrustration({ ...base, timeSpentMs: 200000, answerChanges: 1 }).frustrated).toBe(false);
    expect(assessFrustration({ ...base, timeSpentMs: 90000, answerChanges: 5 }).frustrated).toBe(false);
  });

  test("cả hai tín hiệu: ưu tiên hạ độ khó", () => {
    const result = assessFrustration({ streakWrong: 5, timeSpentMs: 300000, expectedTimeMs: 60000, answerChanges: 6 });
    expect(result.intervention).toBe("confidence_boost");
    expect(result.reasons.length).toBe(2);
  });
});
