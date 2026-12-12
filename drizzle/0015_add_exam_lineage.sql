ALTER TABLE `generated_exams` ADD COLUMN `lineage_kind` text;
--> statement-breakpoint
ALTER TABLE `generated_exams` ADD COLUMN `source_exam_id` integer;
--> statement-breakpoint
ALTER TABLE `generated_exams` ADD COLUMN `source_version_code` text;
