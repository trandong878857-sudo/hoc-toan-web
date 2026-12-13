// Test quên lãng nửa đời. Chạy: bun test server/src/adaptive/forgetting.test.ts
import { describe, expect, test } from "bun:test";
import {
  daysBetween,
  effectiveMastery,
  MAX_HALF_LIFE_DAYS,
  MIN_HALF_LIFE_DAYS,
  updateHalfLife,
} from "./forgetting";

describe("effectiveMastery", () => {
  test("đúng một nửa đời: đi nửa đường về sàn", () => {
    // p=0.9, sàn 0.1, 7 ngày với halfLife 7 -> 0.1 + 0.8*0.5 = 0.5
    expect(effectiveMastery(0.9, { pBase: 0.1, daysSincePractice: 7, halfLifeDays: 7 })).toBeCloseTo(0.5, 12);
  });

  test("hai nửa đời còn một phần tư phần vượt sàn", () => {
    expect(effectiveMastery(0.9, { pBase: 0.1, daysSincePractice: 14, halfLifeDays: 7 })).toBeCloseTo(0.3, 12);
  });

  test("chưa trôi ngày hoặc halfLife hỏng thì giữ nguyên", () => {
    expect(effectiveMastery(0.9, { pBase: 0.1, daysSincePractice: 0, halfLifeDays: 7 })).toBe(0.9);
    expect(effectiveMastery(0.9, { pBase: 0.1, daysSincePractice: 30, halfLifeDays: 0 })).toBe(0.9);
    expect(effectiveMastery(0.9, { pBase: 0.1, daysSincePractice: 30, halfLifeDays: Number.NaN })).toBe(0.9);
  });

  test("quên rất lâu tiệm cận sàn, không xuống dưới sàn", () => {
    const p = effectiveMastery(0.95, { pBase: 0.1, daysSincePractice: 3650, halfLifeDays: 7 });
    expect(p).toBeGreaterThanOrEqual(0.1);
    expect(p).toBeLessThan(0.101);
  });
});

describe("updateHalfLife", () => {
  test("đúng giãn, sai co, kẹp hai đầu", () => {
    expect(updateHalfLife(7, true)).toBeCloseTo(11.2, 10);
    expect(updateHalfLife(7, false)).toBeCloseTo(4.2, 10);
    expect(updateHalfLife(MAX_HALF_LIFE_DAYS, true)).toBe(MAX_HALF_LIFE_DAYS);
    expect(updateHalfLife(MIN_HALF_LIFE_DAYS, false)).toBe(MIN_HALF_LIFE_DAYS);
    expect(updateHalfLife(0, true)).toBeCloseTo(11.2, 10);
  });
});

describe("daysBetween", () => {
  test("tính ngày thập phân, không âm", () => {
    const day = 24 * 60 * 60 * 1000;
    expect(daysBetween(0, day * 1.5)).toBeCloseTo(1.5, 12);
    expect(daysBetween(day, 0)).toBe(0);
  });
});
