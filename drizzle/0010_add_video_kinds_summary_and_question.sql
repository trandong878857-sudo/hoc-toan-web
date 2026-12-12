ALTER TABLE `solution_videos` ADD COLUMN `kind` text DEFAULT 'solution' NOT NULL;
--> statement-breakpoint
ALTER TABLE `solution_videos` ADD COLUMN `track` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `solution_videos` ADD COLUMN `summary` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `solution_videos` ADD COLUMN `question_tex` text DEFAULT '' NOT NULL;
