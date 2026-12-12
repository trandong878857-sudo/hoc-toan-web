CREATE TABLE `schools` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `province` text NOT NULL,
  `ward` text NOT NULL,
  `name` text NOT NULL,
  `is_demo` integer DEFAULT 0 NOT NULL,
  `created_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `students` ADD COLUMN `province` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `students` ADD COLUMN `ward` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `students` ADD COLUMN `school_name` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `students` ADD COLUMN `school_id` integer REFERENCES `schools`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
CREATE TABLE `course_registration_links` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `course_id` integer NOT NULL REFERENCES `courses`(`id`) ON DELETE CASCADE,
  `token` text NOT NULL,
  `enabled` integer DEFAULT 1 NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `course_registration_links_token_unique` ON `course_registration_links` (`token`);
--> statement-breakpoint
CREATE UNIQUE INDEX `course_registration_links_course_unique` ON `course_registration_links` (`course_id`);
