CREATE TABLE IF NOT EXISTS `casio_skills` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`code` text NOT NULL UNIQUE,
	`topic` text DEFAULT '' NOT NULL,
	`badge` text DEFAULT '' NOT NULL,
	`title` text NOT NULL,
	`anchor_question_id` integer,
	`prompt_tex` text DEFAULT '' NOT NULL,
	`steps_580_tex` text DEFAULT '' NOT NULL,
	`steps_880_tex` text DEFAULT '' NOT NULL,
	`keys_580_json` text DEFAULT '[]' NOT NULL,
	`keys_880_json` text DEFAULT '[]' NOT NULL,
	`expected_tex` text DEFAULT '' NOT NULL,
	`tip_tex` text DEFAULT '' NOT NULL,
	`video_id` integer,
	`show_on_storefront` integer DEFAULT 0 NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_by_teacher_id` integer,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `casio_skills_storefront_idx` ON `casio_skills` (`show_on_storefront`,`sort_order`);
--> statement-breakpoint
ALTER TABLE `bank_questions` ADD COLUMN `casio_skill_codes` text DEFAULT '[]' NOT NULL;
