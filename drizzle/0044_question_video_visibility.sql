-- Migration 0044: công khai / riêng tư cho câu hỏi ngân hàng + video, và
-- gắn video bài giải vào đúng một câu hỏi ngân hàng (Alpha 05/12).
-- Chỉ ADD COLUMN, không rebuild bảng nào (tránh bẫy RENAME + khóa ngoại
-- của migration 0038/0039: SQLite tự viết lại FK khi RENAME bảng).
-- visibility: "public" (mặc định — học sinh thấy video, giáo viên khác
-- thấy câu khi chia sẻ) | "private" (chỉ chủ sở hữu thấy).
-- bank_question_id: video chữa cho câu ngân hàng nào (NULL = video bài
-- học / luyện thi chung, không gắn một câu cụ thể); xóa câu thì video
-- tự gỡ gắn (ON DELETE SET NULL), không xóa video theo.
ALTER TABLE `bank_questions` ADD COLUMN `visibility` text DEFAULT 'public' NOT NULL;
--> statement-breakpoint
ALTER TABLE `solution_videos` ADD COLUMN `visibility` text DEFAULT 'public' NOT NULL;
--> statement-breakpoint
ALTER TABLE `solution_videos` ADD COLUMN `bank_question_id` integer REFERENCES `bank_questions`(`id`) ON DELETE SET NULL;
