// Test BKT thuần. Chạy: bun test server/src/adaptive/bkt.test.ts
import { describe, expect, test } from "bun:test";
import { bktPosterior, bktUpdate, clamp01, DEFAULT_BKT_PARAMS } from "./bkt";

describe("bktPosterior", () => {
  test("đúng làm tăng xác suất vững, sai làm giảm", () => {
    const p = 0.5;
    expect(bktPosterior(p, true, DEFAULT_BKT_PARAMS)).toBeGreaterThan(p);
    expect(bktPosterior(p, false, DEFAULT_BKT_PARAMS)).toBeLessThan(p);
  });

  test("khớp công thức tay: p=0.1, đúng, slip=0.1, guess=0.2", () => {
    // 0.1*0.9 / (0.1*0.9 + 0.9*0.2) = 0.09 / 0.27 = 1/3
    expect(bktPosterior(0.1, true, DEFAULT_BKT_PARAMS)).toBeCloseTo(1 / 3, 10);
  });

  test("khớp công thức tay: p=0.9, sai vẫn còn khá vững (slip)", () => {
    // 0.9*0.1 / (0.9*0.1 + 0.1*0.8) = 0.09 / 0.17 ≈ 0.529
    expect(bktPosterior(0.9, false, DEFAULT_BKT_PARAMS)).toBeCloseTo(0.09 / 0.17, 10);
  });

  test("biên 0 và 1 không vỡ", () => {
    expect(bktPosterior(0, true, DEFAULT_BKT_PARAMS)).toBe(0);
    expect(bktPosterior(1, false, DEFAULT_BKT_PARAMS)).toBe(1);
    expect(bktPosterior(Number.NaN, true, DEFAULT_BKT_PARAMS)).toBe(0);
  });
});

describe("bktUpdate", () => {
  test("cộng transit sau hậu nghiệm", () => {
    const posterior = bktPosterior(0.1, true, DEFAULT_BKT_PARAMS);
    const expected = posterior + (1 - posterior) * DEFAULT_BKT_PARAMS.pTransit;
    expect(bktUpdate(0.1, true, DEFAULT_BKT_PARAMS)).toBeCloseTo(expected, 12);
  });

  test("chuỗi đúng liên tục tiến gần 1, chuỗi sai kéo xuống nhưng không âm", () => {
    let p = DEFAULT_BKT_PARAMS.pInit;
    for (let i = 0; i < 12; i += 1) p = bktUpdate(p, true, DEFAULT_BKT_PARAMS);
    expect(p).toBeGreaterThan(0.99);
    let q = 0.9;
    for (let i = 0; i < 12; i += 1) q = bktUpdate(q, false, DEFAULT_BKT_PARAMS);
    expect(q).toBeGreaterThanOrEqual(0);
    expect(q).toBeLessThan(0.3);
  });
});

describe("clamp01", () => {
  test("kẹp ngoài khoảng và NaN", () => {
    expect(clamp01(-2)).toBe(0);
    expect(clamp01(2)).toBe(1);
    expect(clamp01(0.42)).toBe(0.42);
    expect(clamp01(Number.NaN)).toBe(0);
  });
});
