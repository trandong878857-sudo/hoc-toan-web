import { describe, expect, test } from "bun:test";
import {
  precheckQuickAskText,
  QUICK_ASK_REFUSAL_MESSAGE,
  quickAskAiResponseSchema,
  quickAskHarvestSchema,
} from "./quickAskTutor";

describe("quickAskTutor guards & schemas", () => {
  test("precheckQuickAskText blocks obvious non-math spam without burning AI tokens", () => {
    const res1 = precheckQuickAskText("Viết bài văn nghị luận xã hội về lòng dũng cảm");
    expect(res1.ok).toBe(false);
    if (!res1.ok) expect(res1.message).toBe(QUICK_ASK_REFUSAL_MESSAGE);

    const res2 = precheckQuickAskText("Dịch sang tiếng Anh đoạn này giúp mình");
    expect(res2.ok).toBe(false);
  });

  test("precheckQuickAskText allows math questions even with casual phrasing", () => {
    expect(precheckQuickAskText("Tìm $m$ để hàm số $y = x^3 - 3mx + 1$ đồng biến trên $\\mathbb{R}$").ok).toBe(true);
    expect(precheckQuickAskText("Cho cấp số cộng có u_1 = 2, d = 3, tìm u_n").ok).toBe(true);
  });

  test("schemas validate valid tutor & harvest payloads", () => {
    const tutor = quickAskAiResponseSchema.parse({
      isMathTopic: true,
      multiProblemDetected: false,
      transcriptSummary: "",
      replyTex: "**Bước 1:** Ta có $y' = 3x^2 - 3$.",
      formulaSummaryTex: "$(x^n)' = n x^{n-1}$",
      suggestedTitle: "Đạo hàm hàm bậc ba",
      harvestCandidate: true,
    });
    expect(tutor.isMathTopic).toBe(true);

    const harvest = quickAskHarvestSchema.parse({
      shouldHarvest: true,
      grade: "Lớp 12",
      lesson: "Bài 1: Tính đơn điệu và cực trị của hàm số",
      questionType: "essay",
      level: 3,
      promptTex: "Tìm $m$ để hàm số $y = x^3 - 3mx + 1$ đồng biến trên $\\mathbb{R}$.",
      options: [],
      answerTex: "",
      explanationTex: "Ta có $y' = 3x^2 - 3m \\ge 0 \\forall x \\in \\mathbb{R} \\Leftrightarrow m \\le 0$. (0,5đ)",
      hasFigureInImage: false,
    });
    expect(harvest.shouldHarvest).toBe(true);
  });
});
