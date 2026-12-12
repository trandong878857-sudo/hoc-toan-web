CREATE TABLE `exam_share_links` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`exam_id` integer NOT NULL REFERENCES `generated_exams`(`id`) ON DELETE cascade,
	`token` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`shuffle_questions` integer DEFAULT true NOT NULL,
	`shuffle_options` integer DEFAULT true NOT NULL,
	`monitor_tab_switch` integer DEFAULT true NOT NULL,
	`max_tab_switches` integer,
	`open_at` integer,
	`close_at` integer,
	`password_hash` text,
	`result_visibility` text DEFAULT 'immediate' NOT NULL,
	`show_answers` integer DEFAULT true NOT NULL,
	`hide_wrong_answers` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `exam_share_links_token_unique` ON `exam_share_links` (`token`);
--> statement-breakpoint
CREATE TABLE `exam_attempts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`link_id` integer NOT NULL REFERENCES `exam_share_links`(`id`) ON DELETE cascade,
	`student_id` integer NOT NULL REFERENCES `students`(`id`) ON DELETE cascade,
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
CREATE TABLE `exam_attempt_answers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`attempt_id` integer NOT NULL REFERENCES `exam_attempts`(`id`) ON DELETE cascade,
	`bank_question_id` integer NOT NULL REFERENCES `bank_questions`(`id`) ON DELETE cascade,
	`selected_value` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `exam_attempt_answers_attempt_question_unique` ON `exam_attempt_answers` (`attempt_id`, `bank_question_id`);
