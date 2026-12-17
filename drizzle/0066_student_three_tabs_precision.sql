ALTER TABLE `students` ADD `commitment_completed` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `students` ADD `target_math_score` real;--> statement-breakpoint
ALTER TABLE `students` ADD `current_algebra_code` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `students` ADD `current_geometry_code` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `students` ADD `progress_anchored_at` integer;--> statement-breakpoint
ALTER TABLE `students` ADD `upcoming_exam_kind` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `students` ADD `upcoming_exam_date` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `library_exams` ADD `inferred_grade` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `library_exams` ADD `inferred_term` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `library_exams` ADD `inferred_difficulty` real;--> statement-breakpoint
ALTER TABLE `library_exams` ADD `covered_codes_json` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `student_exam_blueprints` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `student_id` integer NOT NULL,
  `school_name` text DEFAULT '' NOT NULL,
  `grade` text NOT NULL,
  `exam_kind` text NOT NULL,
  `exam_date` text DEFAULT '' NOT NULL,
  `duration_minutes` integer DEFAULT 60 NOT NULL,
  `knowledge_codes_json` text DEFAULT '[]' NOT NULL,
  `mc_count` integer DEFAULT 12 NOT NULL,
  `tf_count` integer DEFAULT 2 NOT NULL,
  `sa_count` integer DEFAULT 4 NOT NULL,
  `essay_count` integer DEFAULT 0 NOT NULL,
  `essay_note` text DEFAULT '' NOT NULL,
  `confirm_count` integer DEFAULT 1 NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL,
  FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `student_exam_blueprints_student_idx` ON `student_exam_blueprints` (`student_id`, `grade`, `exam_kind`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `student_exam_blueprints_school_idx` ON `student_exam_blueprints` (`school_name`, `grade`, `exam_kind`);
