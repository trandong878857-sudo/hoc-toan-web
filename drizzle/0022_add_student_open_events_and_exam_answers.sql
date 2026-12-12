CREATE TABLE `student_open_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`student_id` integer NOT NULL,
	`is_demo` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `student_exam_answers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`student_id` integer NOT NULL,
	`exam_id` integer NOT NULL,
	`bank_question_id` integer NOT NULL,
	`correct` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`exam_id`) REFERENCES `generated_exams`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`bank_question_id`) REFERENCES `bank_questions`(`id`) ON UPDATE no action ON DELETE cascade
);
