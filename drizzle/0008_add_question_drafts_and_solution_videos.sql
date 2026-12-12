ALTER TABLE `bank_questions` ADD COLUMN `status` text DEFAULT 'approved' NOT NULL;
--> statement-breakpoint
CREATE TABLE `solution_videos` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`bank_lesson_id` integer REFERENCES bank_lessons(`id`) ON DELETE set null,
	`video_blob_key` text,
	`video_url` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
