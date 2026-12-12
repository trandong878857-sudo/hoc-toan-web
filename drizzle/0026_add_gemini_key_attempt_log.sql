CREATE TABLE `gemini_key_attempts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`label` text DEFAULT '' NOT NULL,
	`masked_key` text DEFAULT '' NOT NULL,
	`source` text DEFAULT 'add' NOT NULL,
	`outcome` text NOT NULL,
	`http_status` integer DEFAULT 0 NOT NULL,
	`model` text DEFAULT '' NOT NULL,
	`message` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL
);
