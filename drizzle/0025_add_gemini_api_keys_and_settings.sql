CREATE TABLE `gemini_api_keys` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`label` text DEFAULT '' NOT NULL,
	`key_plain` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`status` text DEFAULT 'unknown' NOT NULL,
	`last_error` text DEFAULT '' NOT NULL,
	`calls_today` integer DEFAULT 0 NOT NULL,
	`calls_date` text DEFAULT '' NOT NULL,
	`last_used_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `gemini_settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`model` text DEFAULT 'gemini-2.5-flash-lite' NOT NULL,
	`updated_at` integer NOT NULL
);
