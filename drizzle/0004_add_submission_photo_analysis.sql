CREATE TABLE `submission_analyses` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `student_id` integer NOT NULL,
  `test_name` text NOT NULL,
  `image_blob_key` text NOT NULL,
  `score_text` text DEFAULT '' NOT NULL,
  `summary` text NOT NULL,
  `overall_advice` text NOT NULL,
  `status` text NOT NULL,
  `created_at` integer NOT NULL,
  FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `analysis_findings` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `analysis_id` integer NOT NULL,
  `question_label` text DEFAULT '' NOT NULL,
  `topic` text NOT NULL,
  `evidence` text NOT NULL,
  `advice` text NOT NULL,
  `confidence` text NOT NULL,
  `recommended_lesson_id` integer,
  FOREIGN KEY (`analysis_id`) REFERENCES `submission_analyses`(`id`) ON UPDATE no action ON DELETE cascade,
  FOREIGN KEY (`recommended_lesson_id`) REFERENCES `lessons`(`id`) ON UPDATE no action ON DELETE set null
);
