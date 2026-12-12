ALTER TABLE `students` ADD COLUMN `email` text;
--> statement-breakpoint
CREATE UNIQUE INDEX `students_email_unique` ON `students` (`email`);
--> statement-breakpoint
CREATE TABLE `student_login_codes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`student_id` integer NOT NULL REFERENCES students(`id`) ON DELETE cascade,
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
CREATE TABLE `student_sessions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`student_id` integer NOT NULL REFERENCES students(`id`) ON DELETE cascade,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `student_sessions_token_hash_unique` ON `student_sessions` (`token_hash`);
