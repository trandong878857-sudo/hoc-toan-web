import { clamp01 } from "./bkt"; export interface TopicMastery { code: string; title?: string; pEffective: number; weight?: number; }
export interface ScorePrediction { expected: number; low: number; high: number; coverage: number; topicCount: number; }
function saneWeight(weight: number | undefined): number { return Number.isFinite(weight) && (weight as number) > 0 ? (weight as number) : 1; }
export function predictScore(topics: TopicMastery[], opts: { expectedTopicCount?: number } = {},): ScorePrediction { if (!topics.length) {
    return { expected: 0, low: 0, high: 10, coverage: 0, topicCount: 0 }; }
  let weightSum = 0; let weighted = 0; for (const topic of topics) { const weight = saneWeight(topic.weight); weightSum += weight;
    weighted += weight * clamp01(topic.pEffective); }
  const mean = weightSum > 0 ? weighted / weightSum : 0; const expected = mean * 10;
  const expectedCount = Number.isFinite(opts.expectedTopicCount) && (opts.expectedTopicCount as number) > 0 ? (opts.expectedTopicCount as number)
    : 20; const coverage = clamp01(topics.length / expectedCount); const variance = topics.reduce((sum, topic) => {
    const diff = clamp01(topic.pEffective) - mean; return sum + saneWeight(topic.weight) * diff * diff; }, 0) / (weightSum || 1);
  const halfWidth = 0.4 + (1 - coverage) * 1.6 + Math.sqrt(variance) * 2; return { expected: round2(expected), low: round2(Math.max(0, expected - halfWidth)),
    high: round2(Math.min(10, expected + halfWidth)), coverage: round2(coverage), topicCount: topics.length, }; }
export interface TopicPriority { code: string; title: string; pEffective: number; potentialGain: number; }
export function prioritizeTopics(topics: TopicMastery[], limit = 5): TopicPriority[] {
  const weightSum = topics.reduce((sum, topic) => sum + saneWeight(topic.weight), 0) || 1; return topics .map((topic) => ({ code: topic.code,
      title: topic.title ?? topic.code, pEffective: round2(clamp01(topic.pEffective)),
      potentialGain: round2((1 - clamp01(topic.pEffective)) * (saneWeight(topic.weight) / weightSum) * 10), }))
    .sort((a, b) => b.potentialGain - a.potentialGain) .slice(0, Math.max(0, limit)); }
export interface WeeklyPlan { targetScore: number; currentExpected: number; gap: number; weeks: number; sessionsPerWeek: number; focusByWeek: string[][];
  note: string; }
export function buildWeeklyPlan(input: { topics: TopicMastery[]; targetScore: number; targetDateMs?: number | null; nowMs: number; }): WeeklyPlan {
  const prediction = predictScore(input.topics); const targetScore = Math.min(10, Math.max(0, Number.isFinite(input.targetScore) ? input.targetScore : 0));
  const gap = round2(targetScore - prediction.expected); let weeks = 12; let assumed = true;
  if (input.targetDateMs && Number.isFinite(input.targetDateMs) && input.targetDateMs > input.nowMs) {
    weeks = Math.max(1, Math.ceil((input.targetDateMs - input.nowMs) / (7 * 24 * 60 * 60 * 1000))); assumed = false; }
  const sessionsPerWeek = gap <= 0 ? 2 : gap <= 1 ? 3 : gap <= 2 ? 4 : gap <= 3.5 ? 5 : 6;
  const priorities = prioritizeTopics(input.topics, 6).map((item) => item.code); const focusByWeek: string[][] = [];
  for (let week = 0; week < weeks; week += 1) { if (!priorities.length) { focusByWeek.push([]); } else {
      const first = priorities[(week * 2) % priorities.length] as string; const second = priorities[(week * 2 + 1) % priorities.length] as string;
      focusByWeek.push(first === second ? [first] : [first, second]); } }
  const note = gap <= 0 ? "Điểm dự báo đã đạt mục tiêu — duy trì 2 buổi/tuần để chống quên, tập trung chuyên đề còn yếu nhất."
    : `Cần gỡ thêm ${String(gap).replace(".", ",")} điểm trong ${weeks} tuần${assumed ? " (giả định 12 tuần vì chưa đặt ngày thi)" : ""}: khoảng ${sessionsPerWeek} buổi/tuần, ưu tiên chuyên đề gỡ được nhiều điểm nhất trước.`;
  return { targetScore, currentExpected: prediction.expected, gap, weeks, sessionsPerWeek, focusByWeek, note, }; }
function round2(value: number): number { return Math.round(value * 100) / 100; }
