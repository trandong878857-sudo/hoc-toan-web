CREATE TABLE IF NOT EXISTS `bank_images` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`blob_key` text NOT NULL,
	`url` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `bank_images_blob_key_unique` ON `bank_images` (`blob_key`);
