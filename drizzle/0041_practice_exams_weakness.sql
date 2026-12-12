-- Migration 0041: đề luyện gợi ý từ phân tích chỗ yếu (thuật toán thuần code).
-- Chỉ ADD COLUMN + CREATE TABLE, không rebuild bảng nào (tránh bẫy RENAME +
-- khóa ngoại của migration 0038: SQLite tự viết lại FK khi RENAME bảng).
-- generated_exams.practice_student_id / practice_lesson đánh dấu đề nháp do
-- hệ thống tự tạo cho một học sinh (chờ giáo viên duyệt rồi giao qua nhiệm
-- vụ); NULL = đề thường. student_weakness_snapshots giữ một bản chụp phân
-- tích mới nhất cho mỗi học sinh (tính lại sau mỗi lần nộp bài qua link).
ALTER TABLE `generated_exams` ADD COLUMN `practice_student_id` integer REFERENCES `students`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE `generated_exams` ADD COLUMN `practice_lesson` text DEFAULT '' NOT NULL;
--> statement-breakpoint
CREATE TABLE `student_weakness_snapshots` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`student_id` integer NOT NULL REFERENCES `students`(`id`) ON DELETE cascade,
	`is_demo` integer DEFAULT false NOT NULL,
	`analysis_json` text NOT NULL,
	`computed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `student_weakness_snapshots_student_unique` ON `student_weakness_snapshots` (`student_id`);
