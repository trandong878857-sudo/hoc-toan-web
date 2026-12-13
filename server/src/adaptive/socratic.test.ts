// Test Socratic. Chạy: bun test server/src/adaptive/socratic.test.ts
import { describe, expect, test } from "bun:test";
import {
  buildSocraticPrompt,
  canContinueSocratic,
  MAX_SOCRATIC_TURNS,
  parseSocraticMessages,
  socraticTurnCount,
} from "./socratic";

describe("parseSocraticMessages / đếm lượt", () => {
  test("đọc lịch sử hợp lệ, bỏ mục hỏng", () => {
    const messages = parseSocraticMessages(JSON.stringify([
      { role: "tutor", text: "Em nghĩ sao?", at: 1 },
      { role: "student", text: "Em quên dấu ạ.", at: 2 },
      { role: "admin", text: "rác", at: 3 },
      { role: "tutor", text: "", at: 4 },
    ]));
    expect(messages.length).toBe(2);
    expect(socraticTurnCount(messages)).toBe(1);
    expect(parseSocraticMessages("hỏng")).toEqual([]);
  });

  test("hết 4 lượt hoặc đã resolved thì dừng", () => {
    const full = Array.from({ length: MAX_SOCRATIC_TURNS }, (_, i) => ({
      role: "tutor" as const, text: `lượt ${i + 1}`, at: i,
    }));
    expect(canContinueSocratic(full, false)).toBe(false);
    expect(canContinueSocratic(full.slice(0, 3), false)).toBe(true);
    expect(canContinueSocratic([], true)).toBe(false);
  });
});

describe("buildSocraticPrompt", () => {
  const base = {
    promptTex: "Tính đạo hàm của $x^2$.",
    options: ["x", "2x", "x^2", "2"],
    answerTex: "B",
    selectedOption: "A",
    messages: [],
  };

  test("lượt 1-2 cấm giải hộ, lượt 4 mới chốt", () => {
    expect(buildSocraticPrompt({ ...base, turn: 1 })).toContain("TUYỆT ĐỐI không nêu đáp án đúng");
    expect(buildSocraticPrompt({ ...base, turn: 2 })).toContain("TUYỆT ĐỐI không nêu đáp án đúng");
    expect(buildSocraticPrompt({ ...base, turn: 3 })).toContain("gợi ý MỘT nấc");
    expect(buildSocraticPrompt({ ...base, turn: 4 })).toContain("lượt cuối");
  });

  test("chứa đề, phương án đã chọn và lịch sử", () => {
    const prompt = buildSocraticPrompt({
      ...base,
      turn: 2,
      distractorReason: "Quên nhân hệ số mũ.",
      messages: [{ role: "tutor", text: "Em dùng công thức nào?", at: 1 }],
      studentReply: "Em dùng $(x^n)' = x^{n-1}$ ạ.",
    });
    expect(prompt).toContain("Tính đạo hàm");
    expect(prompt).toContain("đã chọn phương án: A");
    expect(prompt).toContain("Quên nhân hệ số mũ.");
    expect(prompt).toContain("Gia sư: Em dùng công thức nào?");
  });
});
