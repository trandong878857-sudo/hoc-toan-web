CREATE TABLE `student_login_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`student_id` integer NOT NULL,
	`method` text DEFAULT 'email_code' NOT NULL,
	`device_type` text DEFAULT 'unknown' NOT NULL,
	`device_label` text DEFAULT '' NOT NULL,
	`user_agent` text DEFAULT '' NOT NULL,
	`timezone` text DEFAULT '' NOT NULL,
	`location_hint` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `student_video_progress` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`student_id` integer NOT NULL,
	`video_id` integer NOT NULL,
	`watch_count` integer DEFAULT 1 NOT NULL,
	`completed_at` integer,
	`last_watched_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`video_id`) REFERENCES `solution_videos`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `student_video_progress_student_video_unique` ON `student_video_progress` (`student_id`,`video_id`);
--> statement-breakpoint
CREATE TABLE `learning_tasks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`instructions` text DEFAULT '' NOT NULL,
	`kind` text DEFAULT 'custom' NOT NULL,
	`video_id` integer,
	`exam_id` integer,
	`lesson_id` integer,
	`due_on` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`video_id`) REFERENCES `solution_videos`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`exam_id`) REFERENCES `generated_exams`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`lesson_id`) REFERENCES `lessons`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `task_assignments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`task_id` integer NOT NULL,
	`student_id` integer NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`completed_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `learning_tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `task_assignments_task_student_unique` ON `task_assignments` (`task_id`,`student_id`);
