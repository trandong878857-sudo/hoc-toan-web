-- Migration 0072: 17 bài tập nền Casio SGK Kết nối tri thức (BM_KNTT_*).
-- Thêm trường liên kết hướng dẫn bấm máy vào bank_questions và bảng
-- casio_skills (chuỗi phím 580/880, video /casio-videos/*, cảnh báo
-- miễn trừ cho bài dò xấp xỉ, cờ Mặt tiền do Admin bật/tắt).
ALTER TABLE `bank_questions` ADD COLUMN `has_casio_guide` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `bank_questions` ADD COLUMN `casio_skill_code` text;
--> statement-breakpoint
ALTER TABLE `bank_questions` ADD COLUMN `storefront_featured` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `bank_questions` ADD COLUMN `certainty_level` text;
--> statement-breakpoint
ALTER TABLE `bank_questions` ADD COLUMN `disclaimer_short` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `bank_questions` ADD COLUMN `disclaimer_tex` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `bank_questions` ADD COLUMN `external_code` text;
--> statement-breakpoint
CREATE UNIQUE INDEX `bank_questions_external_code_unique` ON `bank_questions` (`external_code`);
--> statement-breakpoint
CREATE INDEX `bank_questions_casio_skill_code_idx` ON `bank_questions` (`casio_skill_code`);
--> statement-breakpoint
CREATE TABLE `casio_skills` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`skill_code` text NOT NULL,
	`slug` text DEFAULT '' NOT NULL,
	`title` text NOT NULL,
	`grade` integer NOT NULL,
	`chapter_title` text DEFAULT '' NOT NULL,
	`lesson_title` text DEFAULT '' NOT NULL,
	`showcase_model` text DEFAULT '580' NOT NULL,
	`certainty_level` text DEFAULT 'exact' NOT NULL,
	`disclaimer_short` text DEFAULT '' NOT NULL,
	`disclaimer_tex` text DEFAULT '' NOT NULL,
	`expected_tex` text DEFAULT '' NOT NULL,
	`keys580_json` text DEFAULT '[]' NOT NULL,
	`keys880_json` text DEFAULT '[]' NOT NULL,
	`steps580_tex` text DEFAULT '' NOT NULL,
	`steps880_tex` text DEFAULT '' NOT NULL,
	`tip_tex` text DEFAULT '' NOT NULL,
	`video_url` text DEFAULT '' NOT NULL,
	`drive_file_id` text DEFAULT '' NOT NULL,
	`drive_view_url` text DEFAULT '' NOT NULL,
	`duration_sec` real DEFAULT 0 NOT NULL,
	`sample_question_external_code` text DEFAULT '' NOT NULL,
	`sample_bank_question_id` integer REFERENCES bank_questions(id) ON DELETE SET NULL,
	`is_active` integer DEFAULT 1 NOT NULL,
	`storefront_featured` integer DEFAULT 0 NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `casio_skills_skill_code_unique` ON `casio_skills` (`skill_code`);
