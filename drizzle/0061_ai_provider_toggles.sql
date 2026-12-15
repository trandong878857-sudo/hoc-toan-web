-- Bật/tắt từng hãng AI trong chuỗi dự phòng (Alpha 15/12/2026):
-- Gemini Web (Pro) -> Gemini API -> Groq -> FreeLLMAPI -> OpenRouter.
-- Hãng đang tắt (enabled = 0) bị router bỏ qua hoàn toàn, lượt gọi
-- chuyển sang hãng kế tiếp đang bật; mặc định 1 = bật (giữ hành vi cũ).
ALTER TABLE gemini_web_settings ADD COLUMN enabled integer DEFAULT 1 NOT NULL;
ALTER TABLE gemini_settings ADD COLUMN enabled integer DEFAULT 1 NOT NULL;
ALTER TABLE groq_settings ADD COLUMN enabled integer DEFAULT 1 NOT NULL;
ALTER TABLE freellmapi_settings ADD COLUMN enabled integer DEFAULT 1 NOT NULL;
ALTER TABLE openrouter_settings ADD COLUMN enabled integer DEFAULT 1 NOT NULL;
ALTER TABLE freellmapi_settings ADD COLUMN vision_model text DEFAULT 'auto:vision' NOT NULL;
