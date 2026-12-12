-- Migration 0038: link thi trực tuyến cho đề trong thư viện (Thư viện đề).
-- exam_share_links: exam_id thành nullable + thêm library_exam_id (đề thư
-- viện) và duration_minutes (thời gian làm bài riêng cho link đề thư viện;
-- link đề đã tạo vẫn dùng thời gian của đề). exam_attempt_answers:
-- bank_question_id thành nullable + thêm library_question_id. Mỗi hàng chỉ
-- được gắn đúng một nguồn (CHECK) — SQLite không ALTER được NOT NULL nên
-- phải rebuild bảng theo đúng mẫu của migration 0036 (RENAME → CREATE →
-- INSERT SELECT → DROP → tạo lại index).
ALTER TABLE `exam_share_links` RENAME TO `__old_exam_share_links`;
--> statement-breakpoint
CREATE TABLE `exam_share_links` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`exam_id` integer REFERENCES `generated_exams`(`id`) ON DELETE cascade,
	`library_exam_id` integer REFERENCES `library_exams`(`id`) ON DELETE cascade,
	`token` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`shuffle_questions` integer DEFAULT true NOT NULL,
	`shuffle_options` integer DEFAULT true NOT NULL,
	`monitor_tab_switch` integer DEFAULT true NOT NULL,
	`max_tab_switches` integer,
	`open_at` integer,
	`close_at` integer,
	`duration_minutes` integer,
	`password_hash` text,
	`result_visibility` text DEFAULT 'immediate' NOT NULL,
	`show_answers` integer DEFAULT true NOT NULL,
	`hide_wrong_answers` integer DEFAULT false NOT NULL,
	`access_mode` text DEFAULT 'open' NOT NULL,
	`owner_id` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	CHECK ((`exam_id` IS NOT NULL) + (`library_exam_id` IS NOT NULL) = 1)
);
--> statement-breakpoint
INSERT INTO `exam_share_links` (`id`, `exam_id`, `library_exam_id`, `token`, `enabled`, `shuffle_questions`, `shuffle_options`, `monitor_tab_switch`, `max_tab_switches`, `open_at`, `close_at`, `duration_minutes`, `password_hash`, `result_visibility`, `show_answers`, `hide_wrong_answers`, `access_mode`, `owner_id`, `created_at`) SELECT `id`, `exam_id`, NULL, `token`, `enabled`, `shuffle_questions`, `shuffle_options`, `monitor_tab_switch`, `max_tab_switches`, `open_at`, `close_at`, NULL, `password_hash`, `result_visibility`, `show_answers`, `hide_wrong_answers`, `access_mode`, `owner_id`, `created_at` FROM `__old_exam_share_links`;
--> statement-breakpoint
DROP TABLE `__old_exam_share_links`;
--> statement-breakpoint
CREATE UNIQUE INDEX `exam_share_links_token_unique` ON `exam_share_links` (`token`);
--> statement-breakpoint
ALTER TABLE `exam_attempt_answers` RENAME TO `__old_exam_attempt_answers`;
--> statement-breakpoint
CREATE TABLE `exam_attempt_answers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`attempt_id` integer NOT NULL REFERENCES `exam_attempts`(`id`) ON DELETE cascade,
	`bank_question_id` integer REFERENCES `bank_questions`(`id`) ON DELETE cascade,
	`library_question_id` integer REFERENCES `library_exam_questions`(`id`) ON DELETE cascade,
	`selected_value` text NOT NULL,
	`updated_at` integer NOT NULL,
	CHECK ((`bank_question_id` IS NOT NULL) + (`library_question_id` IS NOT NULL) = 1)
);
--> statement-breakpoint
INSERT INTO `exam_attempt_answers` (`id`, `attempt_id`, `bank_question_id`, `library_question_id`, `selected_value`, `updated_at`) SELECT `id`, `attempt_id`, `bank_question_id`, NULL, `selected_value`, `updated_at` FROM `__old_exam_attempt_answers`;
--> statement-breakpoint
DROP TABLE `__old_exam_attempt_answers`;
--> statement-breakpoint
CREATE UNIQUE INDEX `exam_attempt_answers_attempt_question_unique` ON `exam_attempt_answers` (`attempt_id`, `bank_question_id`) WHERE `bank_question_id` IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX `exam_attempt_answers_attempt_library_question_unique` ON `exam_attempt_answers` (`attempt_id`, `library_question_id`) WHERE `library_question_id` IS NOT NULL;
