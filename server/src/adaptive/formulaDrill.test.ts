import { describe, expect, test } from "bun:test";
import { FORMULA_SEED_CARDS, inferExamFormulaMode, selectPreExamFormulaCards } from "./formulaSeedData";
import {
  formatFormulaCardSummary,
  hasParamMInPrompt,
  shouldEnrichFormulaSummary,
} from "./formulaService";

describe("Pre-Exam Formula Drill & Handbook helpers", () => {
  test("FORMULA_SEED_CARDS contains 79 unique cards across 3 tiers", () => {
    expect(FORMULA_SEED_CARDS.length).toBe(79);
    const slugs = new Set(FORMULA_SEED_CARDS.map((c) => c.slug));
    expect(slugs.size).toBe(79);
    const tiers = new Set(FORMULA_SEED_CARDS.map((c) => c.tier));
    expect(tiers.has("core")).toBe(true);
    expect(tiers.has("fast_trick")).toBe(true);
    expect(tiers.has("param_m")).toBe(true);
  });

  test("hasParamMInPrompt detects tham số m questions accurately", () => {
    expect(hasParamMInPrompt("Tìm tất cả các giá trị của tham số m để hàm số đồng biến trên R")).toBe(true);
    expect(hasParamMInPrompt("Tìm m để đồ thị hàm số có 3 điểm cực trị")).toBe(true);
    expect(hasParamMInPrompt("Tính tích phân I = \\int_0^1 x^2 dx")).toBe(false);
  });

  test("inferExamFormulaMode & selectPreExamFormulaCards pick 6 relevant cards", () => {
    const modeRes = inferExamFormulaMode({
      examType: "Thi thử Tốt nghiệp THPT",
      title: "Đề minh họa 2026",
      knowledgeCodes: ["12.1", "12.13"],
      hasParamMQuestions: true,
    });
    expect(modeRes.mode).toBe("thpt_graduation");
    expect(modeRes.allowedTiers).toContain("fast_trick");
    expect(modeRes.allowedTiers).toContain("param_m");

    const picked = selectPreExamFormulaCards(FORMULA_SEED_CARDS, {
      examType: "Thi thử Tốt nghiệp THPT",
      title: "Đề minh họa 2026",
      examGrade: "12",
      knowledgeCodes: ["12.1", "12.13"],
      hasParamMQuestions: true,
      limit: 6,
    });
    expect(picked.cards.length).toBe(6);
  });

  test("shouldEnrichFormulaSummary & formatFormulaCardSummary enrich short/empty text", () => {
    expect(shouldEnrichFormulaSummary("")).toBe(true);
    expect(shouldEnrichFormulaSummary("Chương 1: Đạo hàm")).toBe(true);
    expect(shouldEnrichFormulaSummary("Công thức dài đầy đủ $y' = 3ax^2 + 2bx + c$ và $\\Delta = b^2 - 3ac$")).toBe(false);

    const sample = FORMULA_SEED_CARDS[0]!;
    const formatted = formatFormulaCardSummary(sample);
    expect(formatted).toContain(sample.title);
    expect(formatted).toContain(sample.formulaTex);
    expect(formatted).toContain(sample.tipTex);
  });
});
