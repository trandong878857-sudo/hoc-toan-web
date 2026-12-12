CREATE TABLE `bank_questions` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `grade` text NOT NULL,
  `lesson` text NOT NULL,
  `question_type` text NOT NULL,
  `level` integer NOT NULL,
  `prompt_tex` text NOT NULL,
  `options_json` text DEFAULT '[]' NOT NULL,
  `answer_tex` text DEFAULT '' NOT NULL,
  `explanation_tex` text DEFAULT '' NOT NULL,
  `tags` text DEFAULT '' NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `exam_matrices` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `title` text NOT NULL,
  `grade` text NOT NULL,
  `duration_minutes` integer DEFAULT 60 NOT NULL,
  `shuffle_questions` integer DEFAULT 1 NOT NULL,
  `shuffle_options` integer DEFAULT 1 NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `exam_matrix_rows` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `matrix_id` integer NOT NULL,
  `lesson` text NOT NULL,
  `question_type` text NOT NULL,
  `level` integer NOT NULL,
  `quantity` integer NOT NULL,
  FOREIGN KEY (`matrix_id`) REFERENCES `exam_matrices`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `generated_exams` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `matrix_id` integer,
  `title` text NOT NULL,
  `grade` text NOT NULL,
  `duration_minutes` integer NOT NULL,
  `version_code` text NOT NULL,
  `published` integer DEFAULT 0 NOT NULL,
  `created_at` integer NOT NULL,
  FOREIGN KEY (`matrix_id`) REFERENCES `exam_matrices`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `generated_exam_questions` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `exam_id` integer NOT NULL,
  `bank_question_id` integer NOT NULL,
  `position` integer NOT NULL,
  `option_order_json` text DEFAULT '[]' NOT NULL,
  FOREIGN KEY (`exam_id`) REFERENCES `generated_exams`(`id`) ON UPDATE no action ON DELETE cascade,
  FOREIGN KEY (`bank_question_id`) REFERENCES `bank_questions`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `bank_questions_filter_idx` ON `bank_questions` (`grade`, `lesson`, `question_type`, `level`);
--> statement-breakpoint
CREATE INDEX `exam_matrix_rows_matrix_idx` ON `exam_matrix_rows` (`matrix_id`);
--> statement-breakpoint
CREATE INDEX `generated_exam_questions_exam_idx` ON `generated_exam_questions` (`exam_id`);