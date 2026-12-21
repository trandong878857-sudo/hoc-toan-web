-- Migration 0075: Hệ thống Báo lỗi/Góp ý của Học sinh (student_feedback_reports),
-- Lịch thi riêng theo trường cấu hình động từ Admin (school_exam_schedules),
-- và cờ xác nhận ngày thi 1 lần theo kỳ của học sinh (students.exam_date_confirmed_term).
-- Chạy an toàn với PRAGMA foreign_keys=OFF; chỉ thêm bảng & thêm cột, không RENAME bảng cũ.
CREATE TABLE IF NOT EXISTS `student_feedback_reports` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`student_id` integer NOT NULL,
	`category` text DEFAULT 'other' NOT NULL,
	`target_kind` text DEFAULT 'app' NOT NULL,
	`target_id` integer,
	`page_url` text DEFAULT '' NOT NULL,
	`message` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`admin_note` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`resolved_at` integer,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `student_feedback_status_idx` ON `student_feedback_reports` (`status`, `created_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `student_feedback_student_idx` ON `student_feedback_reports` (`student_id`, `created_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `school_exam_schedules` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`school_name` text NOT NULL,
	`school_key` text NOT NULL,
	`grade` text DEFAULT 'all' NOT NULL,
	`exam_kind` text NOT NULL,
	`exam_date` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `school_exam_schedules_key_idx` ON `school_exam_schedules` (`school_key`, `exam_kind`);
--> statement-breakpoint
ALTER TABLE `students` ADD COLUMN `exam_date_confirmed_term` text DEFAULT '' NOT NULL;
