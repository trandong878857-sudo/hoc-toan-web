// Test đoán nhanh RTE. Chạy: bun test server/src/adaptive/rte.test.ts
import { describe, expect, test } from "bun:test";
import { isRapidGuess, rapidGuessThresholdMs } from "./rte";

describe("rapidGuessThresholdMs", () => {
  test("sàn 3 giây cho câu ngắn, 25% cho câu dài", () => {
    expect(rapidGuessThresholdMs(8000)).toBe(3000);
    expect(rapidGuessThresholdMs(60000)).toBe(15000);
    expect(rapidGuessThresholdMs(12000)).toBe(3000);
  });

  test("thời gian kỳ vọng hỏng thì dùng mặc định 60 giây", () => {
    expect(rapidGuessThresholdMs(0)).toBe(15000);
    expect(rapidGuessThresholdMs(Number.NaN)).toBe(15000);
  });
});

describe("isRapidGuess", () => {
  test("dưới ngưỡng là đoán nhanh, bằng ngưỡng thì không", () => {
    expect(isRapidGuess(2999, 8000)).toBe(true);
    expect(isRapidGuess(3000, 8000)).toBe(false);
    expect(isRapidGuess(14999, 60000)).toBe(true);
    expect(isRapidGuess(45000, 60000)).toBe(false);
  });

  test("không đo được thời gian thì không kết tội", () => {
    expect(isRapidGuess(0, 60000)).toBe(false);
    expect(isRapidGuess(-5, 60000)).toBe(false);
    expect(isRapidGuess(Number.NaN, 60000)).toBe(false);
  });
});
