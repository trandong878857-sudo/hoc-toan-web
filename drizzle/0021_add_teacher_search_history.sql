CREATE TABLE `teacher_search_history` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`is_demo` integer DEFAULT false NOT NULL,
	`query` text NOT NULL,
	`created_at` integer NOT NULL
);
