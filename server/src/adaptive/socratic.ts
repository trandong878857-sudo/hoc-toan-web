// Hỏi ngược kiểu Socratic: học sinh sai thì gia sư AI KHÔNG giải hộ
// ngay mà hỏi gợi mở để em tự tìm chỗ sai. Tối đa 4 lượt tutor:
// lượt 1-2 chỉ hỏi, không lộ đáp án/cách giải; lượt 3 được gợi ý một
// nấc; lượt 4 mới chốt lời giải ngắn nếu em vẫn bí.

export const MAX_SOCRATIC_TURNS = 4;

export interface SocraticMessage {
  role: "student" | "tutor";
  text: string;
  at: number;
}

/** Đọc messages_json khoan dung: hỏng thì []. */
export function parseSocraticMessages(json: string | null | undefined): SocraticMessage[] {
  if (!json) return [];
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    const out: SocraticMessage[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const record = item as Record<string, unknown>;
      if (record.role !== "student" && record.role !== "tutor") continue;
      if (typeof record.text !== "string" || !record.text.trim()) continue;
      out.push({
        role: record.role,
        text: record.text,
        at: typeof record.at === "number" ? record.at : 0,
      });
    }
    return out;
  } catch {
    return [];
  }
}

/** Số lượt tutor đã dùng trong phiên. */
export function socraticTurnCount(messages: SocraticMessage[]): number {
  return messages.filter((message) => message.role === "tutor").length;
}

/** Phiên còn hỏi tiếp được không (chưa hết 4 lượt, chưa resolved). */
export function canContinueSocratic(messages: SocraticMessage[], resolved: boolean): boolean {
  return !resolved && socraticTurnCount(messages) < MAX_SOCRATIC_TURNS;
}

/**
 * Prompt cho lượt tutor thứ `turn` (1-based, lượt sắp sinh). Đáp án
 * đúng được đưa vào ngữ cảnh để tutor không hỏi lạc, kèm lệnh cấm
 * tiết lộ ở lượt 1-2.
 */
export function buildSocraticPrompt(input: {
  promptTex: string;
  options: string[];
  answerTex: string;
  selectedOption?: string | null;
  distractorReason?: string | null;
  messages: SocraticMessage[];
  studentReply?: string | null;
  turn: number;
}): string {
  const optionLines = input.options
    .map((option, index) => `${String.fromCharCode(65 + index)}. ${option}`)
    .join("\n");
  const history = input.messages
    .map((message) => `${message.role === "tutor" ? "Gia sư" : "Học sinh"}: ${message.text}`)
    .join("\n");
  const turnRule = input.turn <= 2
    ? "Lượt này TUYỆT ĐỐI không nêu đáp án đúng, không trình bày cách giải, không nói phương án nào đúng/sai. Chỉ đặt MỘT câu hỏi gợi mở ngắn để học sinh tự kiểm tra lại bước tư duy dẫn tới phương án em đã chọn."
    : input.turn === 3
      ? "Lượt này được gợi ý MỘT nấc cụ thể (công thức hoặc bước kiểm tra) nhưng vẫn chưa nêu đáp án cuối; kết thúc bằng một câu hỏi để học sinh tự đi bước tiếp theo."
      : "Đây là lượt cuối: chốt lời giải ngắn gọn, chỉ rõ chỗ sai và đáp án đúng, rồi động viên học sinh làm câu tương tự.";
  return [
    "Bạn là gia sư Toán THPT dạy theo phương pháp Socratic: hỏi để học sinh tự tìm ra chỗ sai, không giải hộ sớm. Nói tiếng Việt, thân thiện, ngắn gọn (tối đa ~120 từ), xưng \"thầy/cô\" gọi \"em\".",
    `Đề bài (TeX):\n${input.promptTex}`,
    optionLines ? `Các phương án:\n${optionLines}` : "",
    `Đáp án đúng (chỉ để bạn định hướng, theo luật lượt ở dưới): ${input.answerTex}`,
    input.selectedOption ? `Học sinh đã chọn phương án: ${input.selectedOption} (sai).` : "Học sinh làm sai câu này.",
    input.distractorReason ? `Lỗi tư duy điển hình của phương án đó: ${input.distractorReason}` : "",
    history ? `Lịch sử hội thoại:\n${history}` : "",
    input.studentReply ? `Học sinh vừa trả lời: ${input.studentReply}` : "",
    `Đây là lượt ${input.turn}/${MAX_SOCRATIC_TURNS} của bạn. ${turnRule}`,
    "Trả về JSON: {reply: nội dung bạn nói với học sinh, resolved: true chỉ khi học sinh đã tự nói đúng hướng sửa/đáp án trong lượt trả lời của em, ngược lại false}.",
  ].filter(Boolean).join("\n\n");
}
