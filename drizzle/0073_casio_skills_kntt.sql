-- Migration 0073: hop nhat Casio KNTT 17 bai (ban 05df50a) len tren 0072 cua origin.
-- Idempotent qua trinh chay migration (PRAGMA table_info truoc ALTER); production
-- da co cac cot nay tu ban 05df50a nen chi bo sung cot con thieu + calculators_json.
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
CREATE UNIQUE INDEX IF NOT EXISTS `bank_questions_external_code_unique` ON `bank_questions` (`external_code`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `bank_questions_casio_skill_code_idx` ON `bank_questions` (`casio_skill_code`);
--> statement-breakpoint
ALTER TABLE `casio_skills` ADD COLUMN `skill_code` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `casio_skills` ADD COLUMN `slug` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `casio_skills` ADD COLUMN `grade` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `casio_skills` ADD COLUMN `chapter_title` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `casio_skills` ADD COLUMN `lesson_title` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `casio_skills` ADD COLUMN `showcase_model` text DEFAULT '580' NOT NULL;
--> statement-breakpoint
ALTER TABLE `casio_skills` ADD COLUMN `certainty_level` text DEFAULT 'exact' NOT NULL;
--> statement-breakpoint
ALTER TABLE `casio_skills` ADD COLUMN `disclaimer_short` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `casio_skills` ADD COLUMN `disclaimer_tex` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `casio_skills` ADD COLUMN `keys580_json` text DEFAULT '[]' NOT NULL;
--> statement-breakpoint
ALTER TABLE `casio_skills` ADD COLUMN `keys880_json` text DEFAULT '[]' NOT NULL;
--> statement-breakpoint
ALTER TABLE `casio_skills` ADD COLUMN `steps580_tex` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `casio_skills` ADD COLUMN `steps880_tex` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `casio_skills` ADD COLUMN `video_url` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `casio_skills` ADD COLUMN `drive_file_id` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `casio_skills` ADD COLUMN `drive_view_url` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `casio_skills` ADD COLUMN `duration_sec` real DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `casio_skills` ADD COLUMN `sample_question_external_code` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `casio_skills` ADD COLUMN `sample_bank_question_id` integer REFERENCES bank_questions(id) ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE `casio_skills` ADD COLUMN `is_active` integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
ALTER TABLE `casio_skills` ADD COLUMN `storefront_featured` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `casio_skills` ADD COLUMN `created_at` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `casio_skills` ADD COLUMN `calculators_json` text DEFAULT '{}' NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `casio_skills_skill_code_unique` ON `casio_skills` (`skill_code`);
