// Test IRT 3PL. Chạy: bun test server/src/adaptive/irt.test.ts
import { describe, expect, test } from "bun:test";
import {
  estimateTheta,
  fisherInformation,
  irtProbability,
  isIrtReady,
  selectNextItem,
  calibrateItemParams,
} from "./irt";

const item = { a: 1.2, b: 0.5, c: 0.2 };

describe("irtProbability", () => {
  test("theta = b thì P = c + (1-c)/2", () => {
    expect(irtProbability(0.5, item)).toBeCloseTo(0.2 + 0.8 / 2, 12);
  });

  test("theta rất thấp tiệm cận c, rất cao tiệm cận 1", () => {
    expect(irtProbability(-6, item)).toBeGreaterThan(0.2);
    expect(irtProbability(-6, item)).toBeLessThan(0.21);
    expect(irtProbability(6, item)).toBeGreaterThan(0.99);
  });

  test("đơn điệu tăng theo theta", () => {
    const values = [-2, -1, 0, 1, 2].map((theta) => irtProbability(theta, item));
    for (let i = 1; i < values.length; i += 1) {
      expect(values[i] as number).toBeGreaterThan(values[i - 1] as number);
    }
  });
});

describe("fisherInformation / selectNextItem", () => {
  test("thông tin cao nhất gần độ khó của câu", () => {
    const near = fisherInformation(0.5, item);
    expect(near).toBeGreaterThan(fisherInformation(-3, item));
    expect(near).toBeGreaterThan(fisherInformation(4, item));
    expect(near).toBeGreaterThan(0);
  });

  test("chọn câu độ khó gần theta, bỏ câu đã dùng", () => {
    const items = [
      { id: 1, a: 1, b: -2, c: 0.2 },
      { id: 2, a: 1, b: 0.8, c: 0.2 },
      { id: 3, a: 1, b: 3, c: 0.2 },
    ];
    expect(selectNextItem(0.8, items)?.id).toBe(2);
    expect(selectNextItem(0.8, items, new Set([2]))?.id).not.toBe(2);
    expect(selectNextItem(0.8, items, new Set([1, 2, 3]))).toBeNull();
    expect(selectNextItem(0.8, [])).toBeNull();
  });
});

describe("isIrtReady / estimateTheta", () => {
  test("ngưỡng hiệu chuẩn 200 lượt", () => {
    expect(isIrtReady(199)).toBe(false);
    expect(isIrtReady(200)).toBe(true);
  });

  test("đúng câu khó -> theta cao, sai câu dễ -> theta thấp", () => {
    const hard = { a: 1, b: 1.5, c: 0.2 };
    const easy = { a: 1, b: -1.5, c: 0.2 };
    const strong = estimateTheta(Array.from({ length: 10 }, () => ({ correct: true, params: hard })));
    const weak = estimateTheta(Array.from({ length: 10 }, () => ({ correct: false, params: easy })));
    expect(strong).toBeGreaterThan(1);
    expect(weak).toBeLessThan(-1);
    expect(estimateTheta([])).toBe(0);
  });
});

describe("calibrateItemParams", () => {
  test("chưa đủ 200 lượt trả null", () => {
    expect(calibrateItemParams(Array.from({length:199},()=>({correct:true,theta:0})))).toBeNull();
  });
  test("đủ lượt: tham số trong biên, câu dễ b thấp hơn câu khó", () => {
    const mk=(b:number)=>Array.from({length:400},(_,i)=>{
      const theta=-3+6*(i%100)/99;
      return { theta, correct: irtProbability(theta,{a:1.2,b,c:0.2}) > ((i*37)%100)/100 };
    });
    const easy=calibrateItemParams(mk(-1.5)); const hard=calibrateItemParams(mk(1.5));
    expect(easy).not.toBeNull(); expect(hard).not.toBeNull();
    for (const p of [easy,hard]) { expect(p!.a).toBeGreaterThanOrEqual(0.2); expect(p!.a).toBeLessThanOrEqual(3);
      expect(p!.b).toBeGreaterThanOrEqual(-4); expect(p!.b).toBeLessThanOrEqual(4);
      expect(p!.c).toBeGreaterThanOrEqual(0); expect(p!.c).toBeLessThanOrEqual(0.35); }
    expect(easy!.b).toBeLessThan(hard!.b);
  });
});
