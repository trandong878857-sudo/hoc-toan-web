CREATE TABLE `library_exams` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`exam_type` text NOT NULL,
	`school` text NOT NULL,
	`province` text NOT NULL,
	`school_year` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`is_demo` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `library_exam_questions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`exam_id` integer NOT NULL REFERENCES `library_exams`(`id`) ON DELETE cascade,
	`position` integer DEFAULT 0 NOT NULL,
	`question_type` text NOT NULL,
	`level` integer NOT NULL DEFAULT 1,
	`prompt_tex` text NOT NULL,
	`options_json` text DEFAULT '[]' NOT NULL,
	`answer_tex` text DEFAULT '' NOT NULL,
	`explanation_tex` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`bank_question_id` integer REFERENCES `bank_questions`(`id`) ON DELETE set null
);
