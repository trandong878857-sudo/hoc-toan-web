-- Migration 0043: bỏ cột is_demo khỏi mọi bảng (app giờ chỉ có dữ liệu
-- thật, không còn chế độ Demo nữa; dữ liệu demo đã xóa hết khỏi DB).
-- Chỉ DROP COLUMN + DROP INDEX, không rebuild bảng nào (tránh bẫy RENAME +
-- khóa ngoại của migration 0038/0039). Đã kiểm chứng: is_demo không nằm
-- trong PK/UNIQUE/CHECK/FK nào, trừ unique index
-- teacher_profiles_is_demo_unique (bỏ index trước rồi mới bỏ cột, vì
-- SQLite không cho DROP COLUMN khi cột còn nằm trong một index).
DROP INDEX `teacher_profiles_is_demo_unique`;
--> statement-breakpoint
ALTER TABLE `courses` DROP COLUMN `is_demo`;
--> statement-breakpoint
ALTER TABLE `schools` DROP COLUMN `is_demo`;
--> statement-breakpoint
ALTER TABLE `students` DROP COLUMN `is_demo`;
--> statement-breakpoint
ALTER TABLE `bank_lessons` DROP COLUMN `is_demo`;
--> statement-breakpoint
ALTER TABLE `bank_questions` DROP COLUMN `is_demo`;
--> statement-breakpoint
ALTER TABLE `solution_videos` DROP COLUMN `is_demo`;
--> statement-breakpoint
ALTER TABLE `exam_matrices` DROP COLUMN `is_demo`;
--> statement-breakpoint
ALTER TABLE `generated_exams` DROP COLUMN `is_demo`;
--> statement-breakpoint
ALTER TABLE `student_weakness_snapshots` DROP COLUMN `is_demo`;
--> statement-breakpoint
ALTER TABLE `learning_tasks` DROP COLUMN `is_demo`;
--> statement-breakpoint
ALTER TABLE `teacher_chat_messages` DROP COLUMN `is_demo`;
--> statement-breakpoint
ALTER TABLE `teacher_profiles` DROP COLUMN `is_demo`;
--> statement-breakpoint
ALTER TABLE `teacher_work_log` DROP COLUMN `is_demo`;
--> statement-breakpoint
ALTER TABLE `teacher_search_history` DROP COLUMN `is_demo`;
--> statement-breakpoint
ALTER TABLE `student_open_events` DROP COLUMN `is_demo`;
--> statement-breakpoint
ALTER TABLE `library_exams` DROP COLUMN `is_demo`;
