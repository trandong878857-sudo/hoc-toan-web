import { describe, expect, test } from "bun:test";
import {
  classifyAcademicTier, computeInitialMasteryPriors, intakeDomainsForGrade,
  shouldInsertIntakePrior, INTAKE_DOMAINS,
} from "./intake";
import { rankExam } from "./examRanking";
import { buildStudentRecommendationPlan, type RecommendableExam } from "./recommendationPlan";
import { knowledgeSeedNodes } from "./seedKnowledge";

const nodes = knowledgeSeedNodes().map((n) => ({ code: n.code, grade: n.grade }));

describe("classifyAcademicTier", () => {
  test("thang điểm 4 mức + bỏ qua", () => {
    expect(classifyAcademicTier(9.5)).toEqual({ tier: "gioi", label: "Giỏi", baseP: 0.6 });
    expect(classifyAcademicTier(8)).toEqual({ tier: "gioi", label: "Giỏi", baseP: 0.6 });
    expect(classifyAcademicTier(6.5)).toEqual({ tier: "kha", label: "Khá", baseP: 0.45 });
    expect(classifyAcademicTier(5)).toEqual({ tier: "trung_binh", label: "Trung bình", baseP: 0.25 });
    expect(classifyAcademicTier(4.9)).toEqual({ tier: "yeu", label: "Cần củng cố", baseP: 0.12 });
    expect(classifyAcademicTier(null).baseP).toBe(0.25);
    expect(classifyAcademicTier(null).tier).toBe("");
  });
});

describe("danh mục mảng 3 lớp", () => {
  test("đủ mảng theo đặc tả, mã kiến thức thuộc đúng khối", () => {
    expect(INTAKE_DOMAINS["10"].map((d) => d.code)).toEqual(
      ["dai_so_9", "hinh_hoc_9", "he_thuc_luong_9", "xac_suat_thong_ke_9"]);
    expect(INTAKE_DOMAINS["11"]).toHaveLength(5);
    expect(INTAKE_DOMAINS["12"]).toHaveLength(6);
    for (const grade of ["10", "11", "12"] as const) {
      for (const domain of intakeDomainsForGrade(grade)) {
        expect(domain.knowledgeCodes.length).toBeGreaterThan(0);
        for (const code of domain.knowledgeCodes) expect(code.startsWith(`${grade}.`)).toBe(true);
      }
    }
    expect(intakeDomainsForGrade("9")).toEqual([]);
  });
});

describe("computeInitialMasteryPriors", () => {
  test("mạnh +0,15 yếu −0,15, kẹp [0,08; 0,72]", () => {
    const priors = computeInitialMasteryPriors({
      grade: "12", recentMathScore: 9,
      strongDomains: ["dao_ham_11"], weakDomains: ["xac_suat_thong_ke_11"],
      knowledgeNodes: nodes,
    });
    const byCode = new Map(priors.map((p) => [p.knowledgeCode, p.pInit]));
    expect(byCode.get("12.1")).toBe(0.72); // 0,60+0,15 kẹp trần
    expect(byCode.get("12.9")).toBe(0.45); // 0,60−0,15
    expect(byCode.get("12.6")).toBe(0.6); // không tick
    const weak = computeInitialMasteryPriors({
      grade: "10", recentMathScore: 3,
      strongDomains: [], weakDomains: ["he_thuc_luong_9"], knowledgeNodes: nodes,
    });
    expect(new Map(weak.map((p) => [p.knowledgeCode, p.pInit])).get("10.5")).toBe(0.08);
  });

  test("mảng nằm cả mạnh lẫn yếu thì bỏ qua điều chỉnh", () => {
    const priors = computeInitialMasteryPriors({
      grade: "11", recentMathScore: 7,
      strongDomains: ["thong_ke_10"], weakDomains: ["thong_ke_10"],
      knowledgeNodes: nodes,
    });
    expect(new Map(priors.map((p) => [p.knowledgeCode, p.pInit])).get("11.8")).toBe(0.45);
  });

  test("chỉ mã bài khối hiện tại, nodes rỗng vẫn suy từ danh mục", () => {
    const priors = computeInitialMasteryPriors({
      grade: "12", recentMathScore: null, strongDomains: [], weakDomains: [],
      knowledgeNodes: nodes,
    });
    expect(priors).toHaveLength(19);
    expect(priors.every((p) => p.knowledgeCode.startsWith("12."))).toBe(true);
    const fallback = computeInitialMasteryPriors({
      grade: "10", recentMathScore: 7, strongDomains: [], weakDomains: [],
      knowledgeNodes: [],
    });
    expect(fallback.length).toBeGreaterThan(20);
  });
});

describe("không ghi đè dữ liệu thật", () => {
  test("đã có mastery hoặc đã làm bài thật thì không chèn prior", () => {
    expect(shouldInsertIntakePrior("12.1", new Set(), new Set())).toBe(true);
    expect(shouldInsertIntakePrior("12.1", new Set(["12.1"]), new Set())).toBe(false);
    expect(shouldInsertIntakePrior("12.1", new Set(), new Set(["12.1"]))).toBe(false);
  });
});

describe("nối Gợi ý hôm nay", () => {
  const exam = (id: number, levels: number[]): RecommendableExam => {
    const r = rankExam({ id, examType: "GK2", questionCount: levels.length, levels });
    return {
      id, title: `Đề ${id}`, examType: "GK2", questionCount: levels.length,
      difficulty: r.difficulty, difficultyLabel: r.difficultyLabel,
      lengthLabel: r.lengthLabel, rankScore: r.rankScore, group: r.group,
    };
  };
  test("học sinh Giỏi vừa intake: tier Trung bình (avg prior ~0,61), không còn cold-start", () => {
    const priors = computeInitialMasteryPriors({
      grade: "12", recentMathScore: 9,
      strongDomains: ["dao_ham_11"], weakDomains: ["xac_suat_thong_ke_11"],
      knowledgeNodes: nodes,
    });
    const avg = priors.reduce((s, p) => s + p.pInit, 0) / priors.length;
    const plan = buildStudentRecommendationPlan({
      exams: [exam(1, Array(40).fill(2)), exam(2, Array(10).fill(3)), exam(3, Array(22).fill(2))],
      currentTerm: "GK2",
      mastery: {
        hasData: true, averagePEffective: avg,
        weakestPEffective: Math.min(...priors.map((p) => p.pInit)),
      },
    });
    expect(plan.coldStart).toBe(false);
    expect(plan.targetDifficultyTier).toBe("Trung bình");
    expect(plan.dailyRecommendations.length).toBeGreaterThan(0);
  });
  test("học sinh Cần củng cố: tier Dễ", () => {
    const priors = computeInitialMasteryPriors({
      grade: "10", recentMathScore: 4, strongDomains: [],
      weakDomains: ["dai_so_9"], knowledgeNodes: nodes,
    });
    const avg = priors.reduce((s, p) => s + p.pInit, 0) / priors.length;
    const plan = buildStudentRecommendationPlan({
      exams: [exam(1, Array(40).fill(1)), exam(2, Array(10).fill(1)), exam(3, Array(22).fill(1))],
      currentTerm: "GK1",
      mastery: { hasData: true, averagePEffective: avg, weakestPEffective: Math.min(...priors.map((p) => p.pInit)) },
    });
    expect(plan.targetDifficultyTier).toBe("Dễ");
  });
});
