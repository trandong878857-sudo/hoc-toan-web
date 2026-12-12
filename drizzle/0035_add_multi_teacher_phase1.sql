CREATE TABLE `teachers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`phone` text NOT NULL DEFAULT '',
	`subject` text NOT NULL DEFAULT '',
	`school` text NOT NULL DEFAULT '',
	`status` text DEFAULT 'pending' NOT NULL,
	`reject_reason` text NOT NULL DEFAULT '',
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `teachers_email_unique` ON `teachers` (`email`);
--> statement-breakpoint
CREATE TABLE `teacher_login_codes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`teacher_id` integer NOT NULL REFERENCES `teachers`(`id`) ON DELETE cascade,
	`email` text NOT NULL,
	`code_hash` text NOT NULL,
	`code_plain` text NOT NULL,
	`expires_at` integer NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`used_at` integer,
	`sent_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `teacher_sessions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`teacher_id` integer NOT NULL REFERENCES `teachers`(`id`) ON DELETE cascade,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `teacher_sessions_token_hash_unique` ON `teacher_sessions` (`token_hash`);
--> statement-breakpoint
CREATE TABLE `class_memberships` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`course_id` integer NOT NULL REFERENCES `courses`(`id`) ON DELETE cascade,
	`student_id` integer NOT NULL REFERENCES `students`(`id`) ON DELETE cascade,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `class_memberships_course_student_unique` ON `class_memberships` (`course_id`, `student_id`);
--> statement-breakpoint
ALTER TABLE `courses` ADD `owner_id` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `courses` ADD `class_code` text;
--> statement-breakpoint
ALTER TABLE `courses` ADD `auto_approve` integer DEFAULT false NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX `courses_class_code_unique` ON `courses` (`class_code`);
--> statement-breakpoint
ALTER TABLE `bank_lessons` ADD `owner_id` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `bank_questions` ADD `owner_id` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `solution_videos` ADD `owner_id` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `exam_matrices` ADD `owner_id` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `generated_exams` ADD `owner_id` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `learning_tasks` ADD `owner_id` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `library_exams` ADD `owner_id` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `exam_share_links` ADD `owner_id` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `students` ADD `owner_id` integer DEFAULT 0 NOT NULL;
