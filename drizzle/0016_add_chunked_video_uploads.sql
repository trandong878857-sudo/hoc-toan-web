CREATE TABLE `video_upload_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`mime_type` text NOT NULL,
	`total_size` integer NOT NULL,
	`chunk_count` integer NOT NULL,
	`blob_key` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `video_upload_chunks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`upload_id` text NOT NULL,
	`chunk_index` integer NOT NULL,
	`data_base64` text NOT NULL,
	FOREIGN KEY (`upload_id`) REFERENCES `video_upload_sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `video_upload_chunks_upload_index_unique` ON `video_upload_chunks` (`upload_id`,`chunk_index`);
