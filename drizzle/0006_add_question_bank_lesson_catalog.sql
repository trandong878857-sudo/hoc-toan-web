CREATE TABLE `bank_lessons` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `grade` text NOT NULL,
  `title` text NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bank_lessons_grade_title_unique` ON `bank_lessons` (`grade`, `title`);
--> statement-breakpoint
INSERT OR IGNORE INTO `bank_lessons` (`grade`, `title`, `created_at`, `updated_at`)
SELECT DISTINCT `grade`, `lesson`, CAST(strftime('%s','now') AS INTEGER) * 1000, CAST(strftime('%s','now') AS INTEGER) * 1000
FROM `bank_questions`
WHERE trim(`lesson`) <> '';
