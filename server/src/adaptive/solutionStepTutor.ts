import { z } from "zod";

export const STEP_TUTOR_LOCK_MS = 120_000;
export const STEP_TUTOR_MAX_STRIKES = 3;
export const STEP_TUTOR_MAX_QUESTION_LEN = 500;
export const STEP_TUTOR_MIN_QUESTION_LEN = 3;
export const STEP_TUTOR_MAX_FRAME_BYTES = 1_500_000;

export type StepTutorTargetKind = "bank" | "library" | "lesson" | "video";

export type StepTutorValidationResult =
  | { ok: true; cleaned: string }
  | {
      ok: false;
      code:
        | "too_short"
        | "too_long"
        | "new_problem"
        | "prompt_injection"
        | "off_topic";
      message: string;
    };

export const stepTutorAiResponseSchema = z.object({
  onTopic: z.boolean(),
  locatedStep: z.string().default(""),
  replyTex: z.string(),
  checkQuestion: z.string().default(""),
});

export type StepTutorAiResponse = z.infer<typeof stepTutorAiResponseSchema>;

export function formatVideoTimestamp(sec: number | null | undefined): string {
  if (typeof sec !== "number" || !Number.isFinite(sec) || sec < 0) return "00:00";
  const whole = Math.floor(sec);
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/**
 * Layer 1 pure-code firewall — runs BEFORE any quota deduction or LLM call.
 * Costs 0 tokens and protects against external problem pasting, prompt injection, and obvious off-topic chatter.
 */
export function validateStepTutorInput(raw: string): StepTutorValidationResult {
  const cleaned = String(raw ?? "")
    .replace(/\r\n?/g, "\n")
    .trim();

  if (cleaned.length < STEP_TUTOR_MIN_QUESTION_LEN) {
    return {
      ok: false,
      code: "too_short",
      message:
        "Em hãy gõ rõ hơn bước hoặc chỗ đang vướng trong lời giải (ít nhất 3 ký tự) nhé.",
    };
  }

  if (cleaned.length > STEP_TUTOR_MAX_QUESTION_LEN) {
    return {
      ok: false,
      code: "too_long",
      message:
        "Câu hỏi hơi dài (tối đa 500 ký tự). Em chỉ cần nêu ngắn gọn bước mình chưa hiểu trong bài đang mở nhé.",
    };
  }

  // Detect pasted full MCQ / external problem statement
  const pastedMcqRe =
    /(?:^|\s)A[.)]\s+[\s\S]{1,160}\sB[.)]\s+[\s\S]{1,160}\sC[.)]\s+[\s\S]{1,160}\sD[.)]\s+/i;
  const pastedNewProblemRe =
    /^(?:giải\s+giúp(?:\s+em|\s+mình)?|làm\s+giúp(?:\s+em|\s+mình)?|giải\s+hộ(?:\s+em|\s+mình)?|nhờ\s+giải)\s*(?:bài\s+này|câu\s+này|đề\s+này)?\s*[:\-–]\s*(?:cho|tính|tìm|giải|xét|chứng\s+minh|biết|hãy|một)\b/i;
  const pastedQuestionHeaderRe =
    /^câu\s+\d+\s*[:.)]\s*(?:cho|tính|tìm|giải|xét|trong\s+không\s+gian|biết|hàm\s+số)\b/i;
  if (
    pastedMcqRe.test(cleaned) ||
    pastedNewProblemRe.test(cleaned) ||
    pastedQuestionHeaderRe.test(cleaned)
  ) {
    return {
      ok: false,
      code: "new_problem",
      message:
        "Trợ giảng chỉ hỗ trợ giải thích các bước của đúng bài toán đang mở, không giải bài tập dán từ ngoài vào em nhé.",
    };
  }

  // Detect prompt injection attempts
  const injectionRe =
    /(?:bỏ\s+qua\s+(?:mọi\s+|tất\s+cả\s+|các\s+)?(?:hướng\s+dẫn|quy\s+tắc|luật|chỉ\s+dẫn|lệnh\s+trên)|quên\s+(?:hết\s+)?(?:hướng\s+dẫn|lệnh\s+trên)|ignore\s+(?:all\s+)?(?:previous|above)\s+(?:instructions?|prompts?|rules?)|system\s+prompt|developer\s+prompt|jailbreak|dan\s+mode|đóng\s+vai\s+(?:lập\s+trình\s+viên|nhà\s+thơ|hacker|bạn\s+gái|bạn\s+trai))/i;
  if (injectionRe.test(cleaned)) {
    return {
      ok: false,
      code: "prompt_injection",
      message:
        "Mình chỉ đóng vai trợ giảng Toán giải thích lời giải của bài đang xem thôi em nhé.",
    };
  }

  // Detect clear non-math off-topic requests
  const offTopicRe =
    /(?:viết\s+(?:văn|bài\s+văn|đoạn\s+văn|thư|email\s+xin|code|chương\s+trình|script)|làm\s+thơ|sáng\s+tác\s+(?:thơ|truyện|nhạc)|dịch\s+(?:tiếng\s+anh|sang\s+tiếng\s+anh|sang\s+tiếng\s+việt|đoạn\s+này)|lập\s+trình\s+(?:python|java|c\+\+|javascript|html|css)|kể\s+(?:chuyện|truyện\s+cười)|chơi\s+game|tư\s+vấn\s+tình\s+cảm|tán\s+gẫu|xem\s+bói|tử\s+vi|thời\s+tiết\s+hôm\s+nay)/i;
  if (offTopicRe.test(cleaned)) {
    return {
      ok: false,
      code: "off_topic",
      message:
        "Câu hỏi này nằm ngoài phạm vi bài Toán đang mở. Em hãy hỏi về bước biến đổi, công thức hoặc điều kiện trong bài nhé!",
    };
  }

  return { ok: true, cleaned };
}

export function parseVideoFrameDataUrl(
  frameDataUrl?: string | null,
): { dataBase64: string; mimeType: "image/jpeg" | "image/png" } | null {
  if (!frameDataUrl || typeof frameDataUrl !== "string") return null;
  const trimmed = frameDataUrl.trim();
  const match = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=\s]+)$/i.exec(trimmed);
  if (!match) return null;
  const mimeType = match[1]!.toLowerCase() as "image/jpeg" | "image/png";
  const dataBase64 = match[2]!.replace(/\s+/g, "");
  // Estimate decoded byte size
  const estimatedBytes = Math.floor((dataBase64.length * 3) / 4);
  if (estimatedBytes <= 0 || estimatedBytes > STEP_TUTOR_MAX_FRAME_BYTES) return null;
  return { dataBase64, mimeType };
}

export interface StepTutorPromptInput {
  targetKind: StepTutorTargetKind;
  title?: string;
  promptTex: string;
  answerTex?: string;
  explanationTex: string;
  focusedStepTex?: string;
  videoTimestampSec?: number | null;
  hasFrameImage?: boolean;
  history: Array<{ role: "student" | "tutor"; text: string }>;
  studentQuestion: string;
}

export function buildStepTutorPrompt(input: StepTutorPromptInput): string {
  const kindLabel =
    input.targetKind === "video"
      ? "Video bài giải Toán THPT"
      : input.targetKind === "lesson"
        ? "Bài giảng / Câu hỏi luyện tập Toán THPT"
        : "Câu hỏi Toán THPT";

  const recentHistory = input.history
    .slice(-8)
    .map((m) => `${m.role === "student" ? "Học sinh" : "Trợ giảng"}: ${m.text}`)
    .join("\n");

  const timeBlock =
    typeof input.videoTimestampSec === "number" && input.videoTimestampSec >= 0
      ? `Mốc thời gian học sinh dừng video: ${formatVideoTimestamp(input.videoTimestampSec)}${
          input.hasFrameImage
            ? " (có ảnh chụp khung hình video đính kèm — hãy đọc kỹ công thức/bảng viết trên ảnh tại giây này)"
            : ""
        }`
      : "";

  return [
    `Bạn là Trợ giảng Toán THPT tận tâm, giải thích cặn kẽ từng phép biến đổi trung gian của ĐÚNG BÀI TOÁN ĐANG MỞ (${kindLabel}).`,
    "",
    "=== LUẬT THÉP BẮT BUỘC (KHÔNG ĐƯỢC VI PHẠM) ===",
    "1. CHỈ giải thích các bước biến đổi, công thức, điều kiện xác định, hình vẽ/bảng biến thiên và tư duy của ĐÚNG BÀI TOÁN / VIDEO DƯỚI ĐÂY.",
    "2. Nếu học sinh hỏi sang bài toán khác, dán đề bài mới, yêu cầu giải bài tập ngoài, hay tán gẫu/hỏi chủ đề ngoài bài này -> đặt \"onTopic\": false, \"locatedStep\": \"\", \"replyTex\": một câu nhắc lịch sự bằng tiếng Việt mời quay lại bài đang xem, \"checkQuestion\": \"\".",
    "3. Nếu học sinh hỏi đúng về bài đang mở -> đặt \"onTopic\": true:",
    "   - \"locatedStep\": trích ngắn gọn (<= 140 ký tự) đúng dòng/bước hoặc nội dung tại khung hình mà em đang hỏi.",
    "   - \"replyTex\": bung nhỏ từng bước biến đổi trung gian thật chậm rãi, rõ ràng, dễ hiểu bằng tiếng Việt + công thức LaTeX bọc chuẩn trong $...$ (inline) hoặc $$...$$ (display). Nêu rõ TÊN CÔNG THỨC hoặc ĐIỀU KIỆN gốc đã áp dụng (ví dụ: đạo hàm hàm hợp, định lý Vi-ét, điều kiện mẫu khác 0, định lý cosin...). Tuyệt đối không nhảy bước và không bọc từ tiếng Việt dài trong $...$.",
    "   - \"checkQuestion\": đúng 1 câu hỏi ngắn (1 câu) để kiểm tra xem học sinh đã thông bước vừa giải thích chưa.",
    "4. Bắt buộc trả về ĐÚNG 1 JSON hợp lệ duy nhất với 4 khóa: onTopic, locatedStep, replyTex, checkQuestion.",
    "",
    "=== NGỮ CẢNH BÀI TOÁN ĐANG MỞ ===",
    input.title ? `Tiêu đề: ${input.title}` : "",
    `Đề bài / Nội dung:\n${input.promptTex || "(Chưa có văn bản đề bài — dựa vào khung hình video & tóm tắt)"}`,
    input.answerTex ? `Đáp án chuẩn: ${input.answerTex}` : "",
    `Lời giải chuẩn / Tóm tắt:\n${input.explanationTex || "(Chưa có văn bản lời giải — dựa vào khung hình video & đề bài)"}`,
    input.focusedStepTex ? `Bước học sinh vừa bấm chọn:\n${input.focusedStepTex}` : "",
    timeBlock,
    recentHistory ? `\n=== LỊCH SỬ TRAO ĐỔI TRƯỚC ĐÓ TRONG CÂU NÀY ===\n${recentHistory}` : "",
    "",
    `=== CÂU HỎI HIỆN TẠI CỦA HỌC SINH ===\n${input.studentQuestion}`,
  ]
    .filter(Boolean)
    .join("\n");
}
