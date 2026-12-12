ALTER TABLE `exam_share_links` ADD COLUMN `access_mode` text DEFAULT 'open' NOT NULL;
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
INSERT INTO `exam_attempts` (`id`, `link_id`, `student_id`, `question_order_json`, `option_order_json`, `started_at`, `deadline_at`, `submitted_at`, `tab_switch_count`, `status`, `score_hundredths`, `total_hundredths`, `results_json`, `result_visibility`, `show_answers`, `hide_wrong_answers`, `created_at`) SELECT `id`, `link_id`, `student_id`, `question_order_json`, `option_order_json`, `started_at`, `deadline_at`, `submitted_at`, `tab_switch_count`, `status`, `score_hundredths`, `total_hundredths`, `results_json`, `result_visibility`, `show_answers`, `hide_wrong_answers`, `created_at` FROM `__old_exam_attempts`;
--> statement-breakpoint
DROP TABLE `__old_exam_attempts`;
--> statement-breakpoint
ALTER TABLE `exam_attempt_answers` RENAME TO `__old_exam_attempt_answers`;
--> statement-breakpoint
CREATE TABLE `exam_attempt_answers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`attempt_id` integer NOT NULL REFERENCES `exam_attempts`(`id`) ON DELETE cascade,
	`bank_question_id` integer NOT NULL REFERENCES `bank_questions`(`id`) ON DELETE cascade,
	`selected_value` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `exam_attempt_answers` (`id`, `attempt_id`, `bank_question_id`, `selected_value`, `updated_at`) SELECT `id`, `attempt_id`, `bank_question_id`, `selected_value`, `updated_at` FROM `__old_exam_attempt_answers`;
--> statement-breakpoint
DROP TABLE `__old_exam_attempt_answers`;
--> statement-breakpoint
CREATE UNIQUE INDEX `exam_attempt_answers_attempt_question_unique` ON `exam_attempt_answers` (`attempt_id`, `bank_question_id`);
