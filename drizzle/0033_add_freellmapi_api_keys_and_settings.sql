CREATE TABLE `freellmapi_api_keys` (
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
CREATE TABLE `freellmapi_key_attempts` (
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
--> statement-breakpoint
CREATE TABLE `freellmapi_settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`model` text DEFAULT 'auto' NOT NULL,
	`base_url` text DEFAULT 'http://freellmapi:3001/v1' NOT NULL,
	`updated_at` integer NOT NULL
);
