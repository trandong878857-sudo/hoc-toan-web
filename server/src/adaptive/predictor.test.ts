// Test dự báo điểm. Chạy: bun test server/src/adaptive/predictor.test.ts
import { describe, expect, test } from "bun:test";
import { buildWeeklyPlan, predictScore, prioritizeTopics } from "./predictor";

const topics = [
  { code: "12.1", title: "Hàm số", pEffective: 0.9 },
  { code: "12.2", title: "Mũ - logarit", pEffective: 0.4 },
  { code: "12.3", title: "Nguyên hàm", pEffective: 0.2 },
];

describe("predictScore", () => {
  test("điểm kỳ vọng là trung bình pEffective thang 10", () => {
    const result = predictScore(topics, { expectedTopicCount: 3 });
    expect(result.expected).toBeCloseTo(5, 10);
    expect(result.low).toBeLessThan(result.expected);
    expect(result.high).toBeGreaterThan(result.expected);
    expect(result.coverage).toBe(1);
  });

  test("ít dữ liệu thì dải rộng hơn", () => {
    const sparse = predictScore(topics, { expectedTopicCount: 30 });
    const dense = predictScore(topics, { expectedTopicCount: 3 });
    expect(sparse.high - sparse.low).toBeGreaterThan(dense.high - dense.low);
    expect(sparse.coverage).toBeLessThan(dense.coverage);
  });

  test("không dữ liệu: dải toàn thang, không bịa điểm", () => {
    expect(predictScore([])).toEqual({ expected: 0, low: 0, high: 10, coverage: 0, topicCount: 0 });
  });

  test("trọng số kéo điểm kỳ vọng", () => {
    const result = predictScore([
      { code: "A", pEffective: 1, weight: 3 },
      { code: "B", pEffective: 0, weight: 1 },
    ], { expectedTopicCount: 2 });
    expect(result.expected).toBeCloseTo(7.5, 10);
  });
});

describe("prioritizeTopics", () => {
  test("chuyên đề yếu nhất gỡ được nhiều điểm nhất đứng đầu", () => {
    const priorities = prioritizeTopics(topics);
    expect(priorities[0]?.code).toBe("12.3");
    expect(priorities[0]?.potentialGain).toBeGreaterThan(priorities[1]?.potentialGain ?? 0);
    expect(prioritizeTopics(topics, 2).length).toBe(2);
  });
});

describe("buildWeeklyPlan", () => {
  const now = Date.UTC(2026, 11, 13);

  test("có ngày thi: số tuần và buổi theo khoảng cách", () => {
    const plan = buildWeeklyPlan({
      topics, targetScore: 8, targetDateMs: now + 10 * 7 * 24 * 60 * 60 * 1000, nowMs: now,
    });
    expect(plan.weeks).toBe(10);
    expect(plan.gap).toBeCloseTo(3, 10);
    expect(plan.sessionsPerWeek).toBe(5);
    expect(plan.focusByWeek.length).toBe(10);
    expect(plan.focusByWeek[0]).toContain("12.3");
    expect(plan.note).not.toContain("giả định");
  });

  test("không ngày thi: giả định 12 tuần và ghi rõ", () => {
    const plan = buildWeeklyPlan({ topics, targetScore: 6, nowMs: now });
    expect(plan.weeks).toBe(12);
    expect(plan.note).toContain("giả định 12 tuần");
  });

  test("đã đạt mục tiêu: duy trì chống quên", () => {
    const plan = buildWeeklyPlan({ topics, targetScore: 4, nowMs: now });
    expect(plan.gap).toBeLessThan(0);
    expect(plan.sessionsPerWeek).toBe(2);
  });
});
