CREATE TABLE `gemini_web_settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`bridge_url` text DEFAULT '' NOT NULL,
	`secret_plain` text DEFAULT '' NOT NULL,
	`probe_ok` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'unknown' NOT NULL,
	`last_error` text DEFAULT '' NOT NULL,
	`calls_today` integer DEFAULT 0 NOT NULL,
	`calls_date` text DEFAULT '' NOT NULL,
	`last_used_at` integer,
	`last_probed_at` integer,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `gemini_web_attempts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`masked_secret` text DEFAULT '' NOT NULL,
	`source` text DEFAULT 'probe' NOT NULL,
	`outcome` text NOT NULL,
	`message` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL
);
