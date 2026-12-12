-- Migration 0039: sửa khóa ngoại exam_attempts.link_id bị migration 0038 làm lệch.
-- Khi 0038 RENAME exam_share_links -> __old_exam_share_links, SQLite tự viết
-- lại FK ở bảng exam_attempts thành REFERENCES "__old_exam_share_links"(id);
-- sau đó 0038 DROP bảng tạm nên FK trỏ vào bảng không còn tồn tại. Mọi
-- INSERT vào exam_attempts (học sinh bấm "Bắt đầu làm bài", cả link đề đã
-- tạo lẫn link đề thư viện) đều lỗi "no such table: main.__old_exam_share_links".
-- Sửa bằng cách rebuild exam_attempts với FK đúng (exam_share_links).
-- Bật PRAGMA legacy_alter_table=ON trong lúc RENAME để SQLite KHÔNG viết lại
-- FK của exam_attempt_answers (attempt_id vẫn trỏ đúng tên exam_attempts);
-- nếu không, chính FK đó sẽ bị lệch sang __old_exam_attempts khi DROP bảng tạm.
PRAGMA legacy_alter_table = ON;
--> statement-breakpoint
ALTER TABLE `exam_attempts` RENAME TO `__old_exam_attempts`;
--> statement-breakpoint
CREATE TABLE `exam_attempts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`link_id` integer NOT NULL REFERENCES `exam_share_links`(`id`) ON DELETE cascade,
	`student_id` integer REFERENCES `students`(`id`) ON DELETE cascade,
	`guest_name` text,
	`guest_class` text,
	`guest_token_hash` text,
	`question_order_json` text NOT NULL,
	`option_order_json` text NOT NULL,
	`started_at` integer NOT NULL,
	`deadline_at` integer NOT NULL,
	`submitted_at` integer,
	`tab_switch_count` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'in_progress' NOT NULL,
	`score_hundredths` integer,
	`total_hundredths` integer,
	`results_json` text,
	`result_visibility` text DEFAULT 'immediate' NOT NULL,
	`show_answers` integer DEFAULT true NOT NULL,
	`hide_wrong_answers` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `exam_attempts` (`id`, `link_id`, `student_id`, `guest_name`, `guest_class`, `guest_token_hash`, `question_order_json`, `option_order_json`, `started_at`, `deadline_at`, `submitted_at`, `tab_switch_count`, `status`, `score_hundredths`, `total_hundredths`, `results_json`, `result_visibility`, `show_answers`, `hide_wrong_answers`, `created_at`) SELECT `id`, `link_id`, `student_id`, `guest_name`, `guest_class`, `guest_token_hash`, `question_order_json`, `option_order_json`, `started_at`, `deadline_at`, `submitted_at`, `tab_switch_count`, `status`, `score_hundredths`, `total_hundredths`, `results_json`, `result_visibility`, `show_answers`, `hide_wrong_answers`, `created_at` FROM `__old_exam_attempts`;
--> statement-breakpoint
DROP TABLE `__old_exam_attempts`;
--> statement-breakpoint
PRAGMA legacy_alter_table = OFF;
