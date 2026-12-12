CREATE TABLE `teacher_profiles` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`is_demo` integer DEFAULT false NOT NULL,
	`avatar_kind` text DEFAULT 'mascot' NOT NULL,
	`avatar_preset` text DEFAULT 'mascot' NOT NULL,
	`avatar_blob_key` text,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `teacher_profiles_is_demo_unique` ON `teacher_profiles` (`is_demo`);
--> statement-breakpoint
CREATE TABLE `teacher_work_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`is_demo` integer DEFAULT false NOT NULL,
	`action` text NOT NULL,
	`detail` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL
);
