import { describe, expect, test } from "bun:test";
import {
  currentTermFromMilestones, cutOutlineChunk, difficultyLabelOf, examDifficulty,
  examGroupOf, filterExamsByTerm, lengthRankOf, rankExam, sortExamsByRanking,
  suggestedChunkSize, type ChunkCandidate,
} from "./examRanking";

const exam = (id: number, examType: string, levels: number[], extra = {}) =>
  ({ id, examType, questionCount: levels.length, levels, ...extra });

describe("xếp hạng D/L/S", () => {
  test("D trung bình mức, thiếu mức tính 2, nhãn độ khó đúng ngưỡng", () => {
    expect(examDifficulty([1, 2, 3, 4])).toBe(2.5);
    expect(examDifficulty([1, null, undefined])).toBe(1.667);
    expect(examDifficulty([])).toBe(2);
    expect(difficultyLabelOf(1.79)).toBe("Dễ");
    expect(difficultyLabelOf(1.8)).toBe("Trung bình");
    expect(difficultyLabelOf(2.6)).toBe("Khá");
    expect(difficultyLabelOf(3.2)).toBe("Khó");
  });

  test("hạng độ dài Ngắn/Vừa/Chuẩn/Đề cương", () => {
    expect(lengthRankOf(6)).toEqual({ rank: 1, label: "Ngắn" });
    expect(lengthRankOf(7).label).toBe("Vừa");
    expect(lengthRankOf(12).label).toBe("Vừa");
    expect(lengthRankOf(13).label).toBe("Chuẩn");
    expect(lengthRankOf(22).label).toBe("Chuẩn");
    expect(lengthRankOf(23).label).toBe("Đề cương");
  });

  test("S = 0.80*D + 0.20*L, S nhỏ xếp trên", () => {
    const easyShort = exam(1, "GK2", [1, 1, 2, 1, 2]);
    const hardStandard = exam(2, "GK2", Array(22).fill(4));
    expect(rankExam(easyShort).rankScore).toBeCloseTo(0.8 * 1.4 + 0.2, 3);
    const sorted = sortExamsByRanking([hardStandard, easyShort]);
    expect(sorted.map((e) => e.id)).toEqual([1, 2]);
  });

  test("lọc riêng một hạng thì xếp thuần theo D", () => {
    const a = exam(1, "HK2", Array(22).fill(3));
    const b = exam(2, "HK2", [...Array(21).fill(1), 4]);
    const sorted = sortExamsByRanking([a, b], { lengthFilter: "Chuẩn" });
    expect(sorted[0]!.id).toBe(2);
  });

  test("đề đã đạt >=80% tụt dưới đề chưa làm cùng độ khó, <70% Nên làm lại", () => {
    const done = exam(1, "GK2", [2, 2, 2, 2, 2], { bestScore: 8.5, attemptCount: 1 });
    const fresh = exam(2, "GK2", [2, 2, 2, 2, 2]);
    const weak = exam(3, "GK2", [2, 2, 2, 2, 2], { bestScore: 6.5, attemptCount: 2 });
    expect(rankExam(done).statusLabel).toBe("Đã đạt");
    expect(rankExam(weak).statusLabel).toBe("Nên làm lại");
    const sorted = sortExamsByRanking([done, fresh]);
    expect(sorted.map((e) => e.id)).toEqual([2, 1]);
  });
});

describe("lọc mốc thời gian", () => {
  const milestones = [
    { id: "gk1", end: new Date(2026, 9, 7) },
    { id: "ck1", end: new Date(2027, 0, 9) },
    { id: "gk2", end: new Date(2027, 1, 27) },
    { id: "ck2", end: new Date(2027, 4, 15) },
  ];
  const exams = ["GK1", "HK1", "GK2", "HK2", "Rèn luyện theo bài", "V-ACT"]
    .map((examType, i) => exam(i + 1, examType, [2, 2]));

  test("trước GK1 giữ hết; qua GK1 ẩn GK1; qua HK1 ẩn GK1+HK1; qua GK2 còn HK2", () => {
    expect(currentTermFromMilestones(milestones, new Date(2026, 8, 15))).toBe("GK1");
    expect(filterExamsByTerm(exams, { currentTerm: "GK1" })).toHaveLength(6);
    expect(currentTermFromMilestones(milestones, new Date(2026, 10, 1))).toBe("HK1");
    expect(filterExamsByTerm(exams, { currentTerm: "HK1" }).map((e) => e.examType))
      .not.toContain("GK1");
    expect(currentTermFromMilestones(milestones, new Date(2027, 0, 20))).toBe("GK2");
    expect(filterExamsByTerm(exams, { currentTerm: "GK2" }).map((e) => e.examType))
      .toEqual(["GK2", "HK2", "Rèn luyện theo bài", "V-ACT"]);
    expect(currentTermFromMilestones(milestones, new Date(2027, 2, 10))).toBe("HK2");
    expect(filterExamsByTerm(exams, { currentTerm: "HK2" }).map((e) => e.examType))
      .toEqual(["HK2", "Rèn luyện theo bài", "V-ACT"]);
  });

  test("includePastTerms và chip kỳ cũ tra lại được đề cũ", () => {
    expect(filterExamsByTerm(exams, { currentTerm: "HK2", includePastTerms: true })).toHaveLength(6);
    expect(filterExamsByTerm(exams, { currentTerm: "HK2", explicitTerm: "GK1" })
      .map((e) => e.examType)).toEqual(["GK1"]);
  });
});

describe("tách nhóm ĐGNL / đề cương", () => {
  test("V-ACT/ĐGNL >22 câu vẫn nhóm chuyên biệt, GK >22 là đề cương", () => {
    expect(examGroupOf({ examType: "V-ACT", questionCount: 120 })).toBe("specialized");
    expect(examGroupOf({ examType: "ĐGNL TP.HCM", questionCount: 50 })).toBe("specialized");
    expect(examGroupOf({ examType: "GK2", questionCount: 100 })).toBe("outline");
    expect(examGroupOf({ examType: "Rèn luyện theo bài", questionCount: 22 })).toBe("standard");
  });
});

const q = (id: number, questionType: ChunkCandidate["questionType"], level: number, code = "12.1"): ChunkCandidate =>
  ({ id, questionType, level, knowledgeCode: code });

function outlinePool(): ChunkCandidate[] {
  const pool: ChunkCandidate[] = [];
  let id = 1;
  for (const level of [1, 2, 3, 4]) for (let i = 0; i < 15; i++) pool.push(q(id++, "multiple_choice", level, `12.${(id % 5) + 1}`));
  for (let i = 0; i < 10; i++) pool.push(q(id++, "true_false", 2 + (i % 2)));
  for (let i = 0; i < 10; i++) pool.push(q(id++, "short_answer", 2 + (i % 3)));
  return pool;
}

describe("cắt chặng đề cương", () => {
  test("chặng 5 đầu: 3 M1 + 2 M2 toàn TN; chặng sau có 1 M3", () => {
    const first = cutOutlineChunk(outlinePool(), { size: 5, firstChunk: true });
    expect(first.questions).toHaveLength(5);
    expect(first.questions.every((item) => item.questionType === "multiple_choice")).toBe(true);
    expect(first.questions.filter((item) => item.level === 1)).toHaveLength(3);
    expect(first.questions.filter((item) => item.level === 2)).toHaveLength(2);
    const later = cutOutlineChunk(outlinePool(), { size: 5 });
    expect(later.questions.filter((item) => item.level === 3)).toHaveLength(1);
  });

  test("chặng 10: 6 TN + 2 Đ/S + 2 TLN, cơ bản 4-4-2-0", () => {
    const chunk = cutOutlineChunk(outlinePool(), { size: 10 });
    expect(chunk.questions).toHaveLength(10);
    expect(chunk.questions.filter((i) => i.questionType === "multiple_choice")).toHaveLength(6);
    expect(chunk.questions.filter((i) => i.questionType === "true_false")).toHaveLength(2);
    expect(chunk.questions.filter((i) => i.questionType === "short_answer")).toHaveLength(2);
    expect(chunk.questions.filter((i) => i.level === 4)).toHaveLength(0);
    const advanced = cutOutlineChunk(outlinePool(), { size: 10, advanced: true });
    expect(advanced.questions.filter((i) => i.level === 4)).toHaveLength(1);
  });

  test("bù mềm bằng TN khi thiếu Đ/S và TLN", () => {
    const onlyTn = outlinePool().filter((item) => item.questionType === "multiple_choice");
    const chunk = cutOutlineChunk(onlyTn, { size: 10 });
    expect(chunk.questions).toHaveLength(10);
    expect(chunk.questions.every((i) => i.questionType === "multiple_choice")).toBe(true);
  });

  test("đề chỉ có Đ/S: chặng 5 lấy 3 câu Đ/S trọng số 6", () => {
    const onlyDs = Array.from({ length: 20 }, (_, i) => q(i + 1, "true_false", 2));
    const chunk = cutOutlineChunk(onlyDs, { size: 5 });
    expect(chunk.questions).toHaveLength(3);
    expect(chunk.weightedSize).toBe(6);
  });

  test("bỏ câu đã đúng, gài tối đa 1 câu sai, tiến độ completed/total", () => {
    const pool = outlinePool();
    const history = new Map<number, boolean>();
    pool.slice(0, 20).forEach((item) => history.set(item.id, true));
    pool.slice(20, 30).forEach((item) => history.set(item.id, false));
    const chunk = cutOutlineChunk(pool, { size: 10, history });
    expect(chunk.completedCount).toBe(20);
    expect(chunk.totalCount).toBe(pool.length);
    expect(chunk.questions.some((item) => history.get(item.id) === true)).toBe(false);
    expect(chunk.wrongReinserted).toBeLessThanOrEqual(1);
  });

  test("ưu tiên bài pEffective thấp", () => {
    const pool = [
      q(1, "multiple_choice", 1, "12.1"), q(2, "multiple_choice", 1, "12.2"),
      q(3, "multiple_choice", 1, "12.3"), q(4, "multiple_choice", 2, "12.1"),
      q(5, "multiple_choice", 2, "12.2"), q(6, "multiple_choice", 1, "12.4"),
    ];
    const chunk = cutOutlineChunk(pool, {
      size: 5, firstChunk: true,
      pEffectiveByCode: new Map([["12.1", 0.9], ["12.2", 0.1], ["12.3", 0.2], ["12.4", 0.8]]),
    });
    expect(chunk.questions[0]!.knowledgeCode).toBe("12.2");
  });

  test("frustration hạ chặng về 5 câu mức 1–2", () => {
    expect(suggestedChunkSize(true, 10)).toBe(5);
    expect(suggestedChunkSize(false, 10)).toBe(10);
    const chunk = cutOutlineChunk(outlinePool(), { size: 10, frustrated: true });
    expect(chunk.requestedSize).toBe(5);
    expect(chunk.frustratedApplied).toBe(true);
    expect(chunk.questions).toHaveLength(5);
    expect(chunk.questions.every((i) => i.level <= 2 && i.questionType === "multiple_choice")).toBe(true);
  });
});
