import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { filterExamsByTerm, rankExam } from "./examRanking";
import {
  buildOutlineProgress, buildStudentRecommendationPlan, chunkCompletion,
  paginateExams, readinessCheckFor, resolveIncludePastTerms,
  resolveLibraryPagination, targetDifficultyTierOf,
  type RecommendableExam,
} from "./recommendationPlan";

// Đề đã chấm D/L/S bằng đúng rankExam (công thức duy nhất) như
// actions.ts truyền vào.
const exam = (
  id: number, examType: string, levels: number[],
  extra: Partial<RecommendableExam> = {},
): RecommendableExam => {
  const ranking = rankExam({
    id, examType, questionCount: levels.length, levels,
    bestScore: extra.bestScore, attemptCount: extra.attemptCount,
  });
  return {
    id, title: `Đề ${id}`, examType, questionCount: levels.length,
    difficulty: ranking.difficulty, difficultyLabel: ranking.difficultyLabel,
    lengthLabel: ranking.lengthLabel, rankScore: ranking.rankScore,
    group: ranking.group, ...extra,
  };
};
const fill = (level: number, count: number) => Array(count).fill(level) as number[];

describe("tier đích + cold-start + vượt cấp", () => {
  test("cold-start (chưa có mastery) tier Dễ, thẻ 1 là chặng 5 dễ", () => {
    expect(targetDifficultyTierOf({ hasMasteryData: false, averagePEffective: null }))
      .toEqual({ tier: "Dễ", coldStart: true, challengeUp: false });
    const plan = buildStudentRecommendationPlan({
      exams: [
        exam(1, "Rèn luyện theo bài", fill(2, 40)),
        exam(2, "GK2", fill(1, 10)),
        exam(3, "GK2", fill(2, 22)),
      ],
      currentTerm: "GK2",
      mastery: { hasData: false, averagePEffective: null },
    });
    expect(plan.coldStart).toBe(true);
    expect(plan.targetDifficultyTier).toBe("Dễ");
    expect(plan.dailyRecommendations[0]?.chunkSize).toBe(5);
  });

  test("pEffective trung bình quyết tier theo 4 ngưỡng", () => {
    const tierOf = (averagePEffective: number) =>
      targetDifficultyTierOf({ hasMasteryData: true, averagePEffective }).tier;
    expect(tierOf(0.44)).toBe("Dễ");
    expect(tierOf(0.45)).toBe("Trung bình");
    expect(tierOf(0.69)).toBe("Trung bình");
    expect(tierOf(0.7)).toBe("Khá");
    expect(tierOf(0.84)).toBe("Khá");
    expect(tierOf(0.85)).toBe("Khó");
  });

  test("vừa đạt ≥85% ở đề Dễ/Trung bình thì nâng tier một bậc ngay", () => {
    const raised = targetDifficultyTierOf({
      hasMasteryData: true, averagePEffective: 0.3,
      recentSubmissions: [{ percent: 90, difficultyLabel: "Dễ", submittedAt: 2 }],
    });
    expect(raised).toEqual({ tier: "Trung bình", coldStart: false, challengeUp: true });
    const raisedFromMedium = targetDifficultyTierOf({
      hasMasteryData: true, averagePEffective: 0.5,
      recentSubmissions: [{ percent: 85, difficultyLabel: "Trung bình", submittedAt: 2 }],
    });
    expect(raisedFromMedium.tier).toBe("Khá");
    // Dưới 85% hoặc đề Khá/Khó thì không tự nâng; tier cao sẵn không bị hạ.
    expect(targetDifficultyTierOf({
      hasMasteryData: true, averagePEffective: 0.3,
      recentSubmissions: [{ percent: 84, difficultyLabel: "Dễ" }],
    }).challengeUp).toBe(false);
    expect(targetDifficultyTierOf({
      hasMasteryData: true, averagePEffective: 0.9,
      recentSubmissions: [{ percent: 95, difficultyLabel: "Dễ" }],
    }).tier).toBe("Khó");
    // Thẻ 2 đổi nhãn Thử vượt cấp và khớp tier mới.
    const plan = buildStudentRecommendationPlan({
      exams: [
        exam(1, "Rèn luyện theo bài", fill(1, 40)),
        exam(2, "GK2", fill(1, 10)),
        exam(3, "GK2", fill(2, 10)),
        exam(4, "GK2", fill(2, 22)),
      ],
      currentTerm: "GK2",
      mastery: { hasData: true, averagePEffective: 0.3 },
      recentSubmissions: [{ percent: 90, difficultyLabel: "Dễ", submittedAt: 1 }],
    });
    const levelCard = plan.dailyRecommendations.find((card) => card.slot === "level");
    expect(levelCard?.kind).toBe("challenge");
    expect(levelCard?.examId).toBe(3);
  });
});

describe("3 thẻ Gợi ý hôm nay không trùng", () => {
  test("khởi động chặng dở / đúng trình độ Vừa S nhỏ nhất / chuẩn kỳ hiện tại", () => {
    const outline = exam(1, "Rèn luyện theo bài", fill(2, 40), {
      pEffective: 0.3,
      outlineProgress: buildOutlineProgress({ totalCount: 40, completedCount: 4, attemptedCount: 5 }),
    });
    const plan = buildStudentRecommendationPlan({
      exams: [
        outline,
        exam(2, "GK2", fill(2, 12)), // Vừa Trung bình, S lớn hơn đề 3
        exam(3, "GK2", fill(2, 7)), // Vừa Trung bình, S nhỏ nhất
        exam(4, "GK2", fill(2, 22), { bestScore: 9, attemptCount: 1 }), // đã đạt, loại
        exam(5, "GK2", fill(3, 22)), // Chuẩn Khá
        exam(6, "HK1", fill(2, 22)), // Chuẩn kỳ cũ
      ],
      currentTerm: "GK2",
      mastery: { hasData: true, averagePEffective: 0.55 },
    });
    expect(plan.dailyRecommendations).toHaveLength(3);
    expect(new Set(plan.dailyRecommendations.map((card) => card.examId)).size).toBe(3);
    expect(plan.dailyRecommendations.map((card) => card.slot))
      .toEqual(["warmup", "level", "standard"]);
    expect(plan.dailyRecommendations[0]).toMatchObject({ examId: 1, chunkSize: 5, questionCount: 5 });
    expect(plan.dailyRecommendations[1]).toMatchObject({ examId: 3, chunkSize: null });
    expect(plan.dailyRecommendations[1]!.questionCount).toBeGreaterThanOrEqual(7);
    expect(plan.dailyRecommendations[1]!.questionCount).toBeLessThanOrEqual(12);
    // Đề Chuẩn kỳ hiện tại thắng đề kỳ cũ dù khó hơn tier một bậc.
    expect(plan.dailyRecommendations[2]?.examId).toBe(5);
    // recommendedForYou chỉ bật ở đúng 3 đề trong thẻ.
    expect(plan.exams.filter((item) => item.recommendedForYou).map((item) => item.examId).sort())
      .toEqual([1, 3, 5]);
    expect(plan.exams.find((item) => item.examId === 4)?.alreadyPassed).toBe(true);
  });

  test("có Nên làm lại kỳ hiện tại thì thẻ 3 ưu tiên kèm nhãn; mục tiêu V-ACT lấy đề chuyên biệt", () => {
    const retryPlan = buildStudentRecommendationPlan({
      exams: [
        exam(1, "Rèn luyện theo bài", fill(1, 40)),
        exam(2, "GK2", fill(2, 10)),
        exam(3, "GK2", fill(2, 22), { bestScore: 6, attemptCount: 1 }),
        exam(4, "GK2", fill(2, 22)),
      ],
      currentTerm: "GK2",
      mastery: { hasData: true, averagePEffective: 0.55 },
    });
    expect(retryPlan.dailyRecommendations[2]).toMatchObject({
      examId: 3, kind: "retry", statusLabel: "Nên làm lại",
    });
    expect(retryPlan.exams.find((item) => item.examId === 3)?.needsRetry).toBe(true);

    const vactPlan = buildStudentRecommendationPlan({
      exams: [
        exam(1, "Rèn luyện theo bài", fill(1, 40)),
        exam(2, "GK2", fill(2, 10)),
        exam(3, "V-ACT", fill(2, 30)),
        exam(4, "GK2", fill(2, 22)),
      ],
      currentTerm: "GK2",
      examGoal: "vact",
      mastery: { hasData: true, averagePEffective: 0.55 },
    });
    expect(vactPlan.dailyRecommendations[2]).toMatchObject({ examId: 3, kind: "specialized" });
  });

  test("frustration hạ khởi động về chặng 5 Dễ (D<1,8), không khóa đề khác", () => {
    const plan = buildStudentRecommendationPlan({
      exams: [
        exam(1, "Rèn luyện theo bài", fill(3, 40)), // đề cương khó
        exam(2, "Rèn luyện theo bài", fill(1, 40)), // đề cương dễ
        exam(3, "GK2", fill(2, 10)),
        exam(4, "GK2", fill(3, 22)),
      ],
      currentTerm: "GK2",
      mastery: { hasData: true, averagePEffective: 0.75 },
      frustration: { frustrated: true, reasons: ["Sai liên tiếp 3 câu."], intervention: "confidence_boost" },
    });
    expect(plan.frustrated).toBe(true);
    expect(plan.dailyRecommendations[0]).toMatchObject({ examId: 2, chunkSize: 5, kind: "warmup" });
    // Đề khó vẫn mở (chỉ cảnh báo mềm), tier đích không bị hạ theo.
    expect(plan.targetDifficultyTier).toBe("Khá");
    expect(plan.exams.every((item) => item.readinessCheck.locked === false)).toBe(true);
  });
});

describe("mở khóa mềm + nhảy cóc chặng đề cương", () => {
  test("hoàn thành chặng k (≥60% hoặc làm hết) mở k+1; luôn nhảy nâng cao được", () => {
    const stuck = buildOutlineProgress({
      totalCount: 40, chunkResults: [{ attempted: 3, correct: 1 }],
    });
    expect(stuck.nextChunkIndex).toBe(1);
    expect(stuck.unlockedChunkIndex).toBe(1);
    expect(stuck.allowJumpToAdvanced).toBe(true);

    const byScore = buildOutlineProgress({
      totalCount: 40, chunkResults: [{ attempted: 4, correct: 3 }],
    });
    expect(byScore.nextChunkIndex).toBe(2); // 3/5 = 60%

    const byFinishing = buildOutlineProgress({
      totalCount: 40,
      chunkResults: [{ attempted: 5, correct: 1 }, { attempted: 5, correct: 4 }],
    });
    expect(byFinishing.nextChunkIndex).toBe(3); // làm hết chặng 1, đạt chặng 2
    expect(byFinishing.completedCount).toBe(5);
    expect(byFinishing.attemptedCount).toBe(10);

    expect(chunkCompletion({ correctCount: 3, totalCount: 5, chunkSize: 5 }).unlocksNextChunk).toBe(true);
    expect(chunkCompletion({ correctCount: 1, totalCount: 3, chunkSize: 5 }).completed).toBe(false);
    expect(chunkCompletion({ correctCount: 1, totalCount: 5, chunkSize: 5 }).completed).toBe(true);
  });

  test("cảnh báo mềm: có dữ liệu Khá/Khó + yếu/nản; cold-start chỉ Khó; không khóa cứng", () => {
    const hard = exam(1, "GK2", fill(4, 22), { pEffective: 0.4 });
    const mediumHard = exam(2, "GK2", fill(3, 22), { pEffective: 0.4 });
    const strong = exam(3, "GK2", fill(3, 22), { pEffective: 0.8 });
    expect(readinessCheckFor(hard, { coldStart: false })).toMatchObject({ suggestWarmup: true, locked: false });
    expect(readinessCheckFor(mediumHard, { coldStart: false }).suggestWarmup).toBe(true);
    expect(readinessCheckFor(strong, { coldStart: false }).suggestWarmup).toBe(false);
    expect(readinessCheckFor(strong, { coldStart: false, frustrated: true }).suggestWarmup).toBe(true);
    // Cold-start: Khá (D=3) chưa cảnh báo, Khó (D=4) mới cảnh báo.
    expect(readinessCheckFor(mediumHard, { coldStart: true }).suggestWarmup).toBe(false);
    expect(readinessCheckFor(hard, { coldStart: true }).suggestWarmup).toBe(true);
    expect(readinessCheckFor(hard, { coldStart: true }).warmupHint).toContain("vào làm ngay");
    // Đề cương luyện chặng ngắn: không cảnh báo, nhảy nâng cao luôn mở.
    const outline = exam(4, "Rèn luyện theo bài", fill(4, 40), { pEffective: 0.2 });
    expect(readinessCheckFor(outline, { coldStart: false, frustrated: true }).suggestWarmup).toBe(false);
    const plan = buildStudentRecommendationPlan({
      exams: [outline, hard], currentTerm: "GK2",
      mastery: { hasData: true, averagePEffective: 0.4 },
    });
    expect(plan.exams.find((item) => item.examId === 4)?.allowJumpToAdvanced).toBe(true);
    expect(plan.exams.find((item) => item.examId === 1)?.allowJumpToAdvanced).toBe(false);
  });

  test("nộp chặng vẫn ghi recordAdaptiveAttempts (wiring sẵn có trong actions.ts)", () => {
    // Logic thuần ở trên; đường ghi mastery là wiring có sẵn —
    // kiểm chứng bằng đọc nguồn: adaptiveSubmitOutlineChunk phải
    // gọi recordAdaptiveAttempts với sourceType adaptive_drill.
    const source = readFileSync(new URL("../actions.ts", import.meta.url), "utf8");
    const start = source.indexOf("adaptiveSubmitOutlineChunk: defineAction");
    const end = source.indexOf("adaptiveSeedKnowledge: defineAction", start);
    const block = source.slice(start, end);
    expect(start).toBeGreaterThan(-1);
    expect(block).toContain('recordAdaptiveAttempts(ctx, student.id, "adaptive_drill"');
    expect(block).toContain("chunkCompletion");
  });
});

describe("GV/Admin thấy đủ, HS phân trang 12", () => {
  test("mặc định includePastTerms: GV true, HS false; phân trang chỉ HS", () => {
    expect(resolveIncludePastTerms({ isStudent: false })).toBe(true);
    expect(resolveIncludePastTerms({ isStudent: true })).toBe(false);
    expect(resolveIncludePastTerms({ isStudent: true, includePastTerms: true })).toBe(true);
    expect(resolveLibraryPagination({ isStudent: true })).toEqual({ limit: 12, offset: 0 });
    expect(resolveLibraryPagination({ isStudent: true, limit: 24, offset: 12 }))
      .toEqual({ limit: 24, offset: 12 });
    // GV/Admin không bị cắt kể cả khi client gửi limit.
    expect(resolveLibraryPagination({ isStudent: false, limit: 12, offset: 0 }))
      .toEqual({ limit: null, offset: 0 });
  });

  test("GV thấy đủ kỳ cũ + đề cương >22, không cắt trang; HS trang 12 + hasMore", () => {
    const all = [
      ...Array.from({ length: 15 }, (_, i) => exam(i + 1, "GK1", fill(2, 22))),
      exam(100, "Rèn luyện theo bài", fill(2, 60)),
      exam(101, "GK2", fill(2, 22)),
    ];
    const teacherTerms = filterExamsByTerm(all, {
      currentTerm: "GK2",
      includePastTerms: resolveIncludePastTerms({ isStudent: false }),
    });
    expect(teacherTerms).toHaveLength(all.length);
    expect(teacherTerms.some((item) => item.questionCount > 22)).toBe(true);
    const teacherPage = paginateExams(teacherTerms, resolveLibraryPagination({ isStudent: false }));
    expect(teacherPage.page).toHaveLength(all.length);
    expect(teacherPage.hasMore).toBe(false);

    const studentPage = paginateExams(all, resolveLibraryPagination({ isStudent: true }));
    expect(studentPage.page).toHaveLength(12);
    expect(studentPage.totalExams).toBe(all.length);
    expect(studentPage.hasMore).toBe(true);
    const nextPage = paginateExams(all, resolveLibraryPagination({ isStudent: true, offset: 12 }));
    expect(nextPage.page).toHaveLength(all.length - 12);
    expect(nextPage.hasMore).toBe(false);
  });
});
