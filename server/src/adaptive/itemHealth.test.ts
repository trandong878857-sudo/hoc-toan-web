// Test sức khỏe câu hỏi. Chạy: bun test server/src/adaptive/itemHealth.test.ts
import { describe, expect, test } from "bun:test";
import { assessItemHealth, pointBiserial, type ItemAttemptSample } from "./itemHealth";

function samples(pairs: Array<[boolean, number]>): ItemAttemptSample[] {
  return pairs.map(([correct, totalScore]) => ({ correct, totalScore }));
}

describe("pointBiserial", () => {
  test("học sinh giỏi đúng, yếu sai -> tương quan dương mạnh", () => {
    const data = samples([
      [true, 9], [true, 8], [true, 10], [true, 7],
      [false, 3], [false, 2], [false, 4], [false, 1],
    ]);
    const r = pointBiserial(data);
    expect(r).not.toBeNull();
    expect(r as number).toBeGreaterThan(0.9);
  });

  test("đảo ngược -> tương quan âm", () => {
    const data = samples([
      [false, 9], [false, 8], [false, 10], [false, 7],
      [true, 3], [true, 2], [true, 4], [true, 1],
    ]);
    expect(pointBiserial(data) as number).toBeLessThan(-0.9);
  });

  test("không biến thiên -> null", () => {
    expect(pointBiserial(samples([[true, 5], [true, 6]]))).toBeNull();
    expect(pointBiserial(samples([[true, 5]]))).toBeNull();
    expect(pointBiserial([])).toBeNull();
  });
});

describe("assessItemHealth", () => {
  test(">= 30 lượt và tương quan <= 0 thì gắn cờ", () => {
    const data: ItemAttemptSample[] = [];
    for (let i = 0; i < 15; i += 1) data.push({ correct: false, totalScore: 8 + (i % 3) });
    for (let i = 0; i < 15; i += 1) data.push({ correct: true, totalScore: 2 + (i % 3) });
    const result = assessItemHealth(data);
    expect(result.status).toBe("flagged");
    expect(result.attempts).toBe(30);
    expect(result.pValue).toBeCloseTo(0.5, 10);
  });

  test("dưới 30 lượt thì chưa kết luận dù tương quan âm", () => {
    const data = samples([[false, 9], [true, 2], [false, 8], [true, 3]]);
    const result = assessItemHealth(data);
    expect(result.status).toBe("ok");
    expect(result.reason).toContain("Chưa đủ 30 lượt");
  });

  test("câu phân biệt tốt thì ok", () => {
    const data: ItemAttemptSample[] = [];
    for (let i = 0; i < 20; i += 1) data.push({ correct: true, totalScore: 7 + (i % 4) });
    for (let i = 0; i < 20; i += 1) data.push({ correct: false, totalScore: 2 + (i % 4) });
    expect(assessItemHealth(data).status).toBe("ok");
  });
});
