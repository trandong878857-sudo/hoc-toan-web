import { safeParseJsonV605 } from "../runtimeSafetyV605";
export interface DistractorReason { option: string; reason: string; misconception?: string; }
export function parseDistractorReasons(json: string | null | undefined): DistractorReason[] { if (!json) return []; try {
    const parsed: unknown = safeParseJsonV605(json); if (!Array.isArray(parsed)) return []; const out: DistractorReason[] = []; for (const item of parsed) {
      if (!item || typeof item !== "object") continue; const record = item as Record<string, unknown>;
      const option = typeof record.option === "string" ? record.option.trim() : "";
      const reason = typeof record.reason === "string" ? record.reason.trim() : ""; if (!option || !reason) continue;
      const misconception = typeof record.misconception === "string" && record.misconception.trim() ? record.misconception.trim()
        : undefined; out.push(misconception ? { option, reason, misconception } : { option, reason }); }
    return out; } catch { return []; } }
export function reasonForOption(reasons: DistractorReason[], selectedOption: string | null | undefined,): DistractorReason | null {
  if (!selectedOption) return null; const wanted = selectedOption.trim().toUpperCase();
  return reasons.find((item) => item.option.trim().toUpperCase() === wanted) ?? null; }
export function buildDistractorPrompt(question: { promptTex: string; options: string[]; answerTex: string; explanationTex?: string; grade?: string;
  lesson?: string; }): string { const optionLines = question.options .map((option, index) => `${String.fromCharCode(65 + index)}. ${option}`) .join("\n");
  return [
    "Bạn là chuyên gia phân tích lỗi sai Toán THPT Việt Nam. Cho một câu trắc nghiệm, hãy phân tích từng phương án SAI: học sinh chọn phương án đó thường mắc lỗi tư duy gì.",
    question.grade ? `Khối: ${question.grade}.` : "", question.lesson ? `Bài học: ${question.lesson}.` : "", `Đề bài (TeX):\n${question.promptTex}`,
    optionLines ? `Các phương án:\n${optionLines}` : "", `Đáp án đúng (TeX): ${question.answerTex}`,
    question.explanationTex ? `Lời giải sẵn có (TeX):\n${question.explanationTex}` : "", "Trả về:",
    "- knowledgeCodes: 1-3 mã kiến thức ngắn gọn dạng \"12.1.3\" (khối.chương.bài) hoặc mã chữ ngắn nếu không chắc số; mã phải ổn định, dùng lại được cho câu cùng dạng.",
    "- difficultyLevel: 1 (nhận biết), 2 (thông hiểu), 3 (vận dụng), 4 (vận dụng cao).",
    "- expectedTimeMs: thời gian học sinh trung bình cần để làm câu này (mili-giây).",
    "- distractorReasons: với MỖI phương án sai, một mục {option: \"A\"|\"B\"|\"C\"|\"D\", reason: lỗi tư duy điển hình bằng tiếng Việt, 1-2 câu, nói thẳng chỗ sai; misconception: tên ngắn của ngộ nhận}. Không phân tích phương án đúng. Không bịa lỗi không liên quan tới phương án.",
  ].filter(Boolean).join("\n\n"); }
