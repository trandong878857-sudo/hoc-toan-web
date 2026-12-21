-- Migration 0076: Bảng bình luận video (video_comments) & đánh dấu tim/lưu/đã xem
-- thống nhất cho Feed Video kiểu TikTok (hỗ trợ cả casio_skill, solution_video & course_lesson).
-- Chạy an toàn với PRAGMA foreign_keys=OFF; chỉ thêm bảng mới, không RENAME bảng cũ.
CREATE TABLE IF NOT EXISTS `video_comments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`target_kind` text NOT NULL,
	`target_id` integer NOT NULL,
	`author_role` text DEFAULT 'student' NOT NULL,
	`author_id` integer DEFAULT 0 NOT NULL,
	`author_name` text NOT NULL,
	`content` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `video_comments_target_idx` ON `video_comments` (`target_kind`, `target_id`, `created_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `video_comments_recent_idx` ON `video_comments` (`created_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `student_feed_video_marks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`student_id` integer NOT NULL,
	`target_kind` text NOT NULL,
	`target_id` integer NOT NULL,
	`liked` integer DEFAULT 0 NOT NULL,
	`saved` integer DEFAULT 0 NOT NULL,
	`watched_at` integer,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `student_feed_video_marks_unique` ON `student_feed_video_marks` (`student_id`, `target_kind`, `target_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `student_feed_video_marks_target_idx` ON `student_feed_video_marks` (`target_kind`, `target_id`, `liked`);
