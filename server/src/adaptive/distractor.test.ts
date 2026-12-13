// Test distractor. Chạy: bun test server/src/adaptive/distractor.test.ts
import { describe, expect, test } from "bun:test";
import { buildDistractorPrompt, parseDistractorReasons, reasonForOption } from "./distractor";

describe("parseDistractorReasons", () => {
  test("đọc JSON hợp lệ, bỏ mục hỏng", () => {
    const json = JSON.stringify([
      { option: "A", reason: "Quên đổi dấu.", misconception: "dấu" },
      { option: "B", reason: "" },
      { option: 3, reason: "sai kiểu" },
      "rác",
      { option: "C", reason: "Nhầm công thức." },
    ]);
    expect(parseDistractorReasons(json)).toEqual([
      { option: "A", reason: "Quên đổi dấu.", misconception: "dấu" },
      { option: "C", reason: "Nhầm công thức." },
    ]);
  });

  test("JSON hỏng / rỗng -> []", () => {
    expect(parseDistractorReasons("{hỏng")).toEqual([]);
    expect(parseDistractorReasons("")).toEqual([]);
    expect(parseDistractorReasons(null)).toEqual([]);
    expect(parseDistractorReasons("{}")).toEqual([]);
  });
});

describe("reasonForOption", () => {
  const reasons = parseDistractorReasons(JSON.stringify([
    { option: "A", reason: "Lỗi A." },
    { option: "b", reason: "Lỗi B." },
  ]));
  test("so khớp không phân biệt hoa thường", () => {
    expect(reasonForOption(reasons, "a")?.reason).toBe("Lỗi A.");
    expect(reasonForOption(reasons, "B")?.reason).toBe("Lỗi B.");
    expect(reasonForOption(reasons, "D")).toBeNull();
    expect(reasonForOption(reasons, null)).toBeNull();
  });
});

describe("buildDistractorPrompt", () => {
  test("chứa đề, phương án đánh nhãn A-D và đáp án", () => {
    const prompt = buildDistractorPrompt({
      promptTex: "Tính $1+1$.",
      options: ["1", "2", "3", "4"],
      answerTex: "B",
      grade: "10",
    });
    expect(prompt).toContain("Tính $1+1$.");
    expect(prompt).toContain("B. 2");
    expect(prompt).toContain("Đáp án đúng (TeX): B");
    expect(prompt).toContain("distractorReasons");
  });
});
