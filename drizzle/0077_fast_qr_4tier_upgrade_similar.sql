ALTER TABLE `site_compliance_settings` ADD `bank_bin` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `courses` ADD `product_kind` text DEFAULT 'class_course' NOT NULL;
--> statement-breakpoint
ALTER TABLE `courses` ADD `package_tier` text DEFAULT 'class_full' NOT NULL;
--> statement-breakpoint
ALTER TABLE `courses` ADD `features_json` text DEFAULT '{}' NOT NULL;
--> statement-breakpoint
ALTER TABLE `courses` ADD `school_year` text DEFAULT '2026-2027' NOT NULL;
--> statement-breakpoint
ALTER TABLE `students` ADD `learning_mode` text DEFAULT 'roadmap' NOT NULL;
--> statement-breakpoint
ALTER TABLE `orders` ADD `guest_grade` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `orders` ADD `package_tier` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `orders` ADD `claim_token_hash` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `orders` ADD `claim_token_used_at` integer;
--> statement-breakpoint
ALTER TABLE `orders` ADD `email_existed_at_create` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `ai_similar_question_variants` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source_kind` text DEFAULT 'bank' NOT NULL,
	`source_question_id` integer NOT NULL,
	`grade` text DEFAULT '' NOT NULL,
	`lesson` text DEFAULT '' NOT NULL,
	`question_type` text DEFAULT 'multiple_choice' NOT NULL,
	`level` integer DEFAULT 2 NOT NULL,
	`prompt_tex` text NOT NULL,
	`options_json` text DEFAULT '[]' NOT NULL,
	`answer_tex` text DEFAULT '' NOT NULL,
	`explanation_tex` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `ai_similar_variants_source_idx` ON `ai_similar_question_variants` (`source_kind`,`source_question_id`);
