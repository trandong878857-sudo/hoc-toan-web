ALTER TABLE `courses` ADD COLUMN `is_demo` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `students` ADD COLUMN `is_demo` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `bank_lessons` ADD COLUMN `is_demo` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `bank_questions` ADD COLUMN `is_demo` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `solution_videos` ADD COLUMN `is_demo` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `exam_matrices` ADD COLUMN `is_demo` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `generated_exams` ADD COLUMN `is_demo` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `learning_tasks` ADD COLUMN `is_demo` integer DEFAULT 0 NOT NULL;
