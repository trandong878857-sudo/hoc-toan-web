-- Migration 0051: thông báo đẩy Firebase (FCM) — Alpha 10/12 (làm luôn)
-- Bảng push_tokens: token FCM của từng thiết bị (học sinh hoặc giáo viên);
-- token UNIQUE để một thiết bị chỉ thuộc về một người — đăng ký lại thì
-- chuyển chủ (xóa hàng cũ, chèn hàng mới). Cột cài đặt nhắc nhở trên
-- students (mặc định bật hết, giờ nhắc 19:00) + ngày nhắc lần cuối để
-- sendDuePushReminders không gửi trùng trong ngày. Bảng
-- push_exam_reminders_sent: mỗi (học sinh, kỳ thi, mốc 7/1 ngày, ngày
-- gửi) chỉ gửi 1 lần — chặn chạy cron trùng.
-- Chỉ CREATE TABLE / ADD COLUMN / CREATE INDEX, không rebuild bảng
-- (tránh bẫy RENAME + khóa ngoại của migration 0038/0039).
CREATE TABLE `push_tokens` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `owner_type` TEXT NOT NULL,
  `owner_id` INTEGER NOT NULL,
  `platform` TEXT NOT NULL DEFAULT 'android',
  `token` TEXT NOT NULL,
  `created_at` INTEGER NOT NULL,
  `updated_at` INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_tokens_token_unique` ON `push_tokens` (`token`);
--> statement-breakpoint
CREATE INDEX `push_tokens_owner_idx` ON `push_tokens` (`owner_type`, `owner_id`);
--> statement-breakpoint
ALTER TABLE `students` ADD COLUMN `push_reminder_enabled` INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE `students` ADD COLUMN `push_reminder_time` TEXT NOT NULL DEFAULT '19:00';
--> statement-breakpoint
ALTER TABLE `students` ADD COLUMN `push_exam_reminders` INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE `students` ADD COLUMN `push_announcements` INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE `students` ADD COLUMN `last_push_reminder_date` TEXT;
--> statement-breakpoint
CREATE TABLE `push_exam_reminders_sent` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `student_id` INTEGER NOT NULL,
  `exam_id` TEXT NOT NULL,
  `days_before` INTEGER NOT NULL,
  `sent_date` TEXT NOT NULL,
  `created_at` INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_exam_reminders_sent_unique` ON `push_exam_reminders_sent` (`student_id`, `exam_id`, `days_before`, `sent_date`);
