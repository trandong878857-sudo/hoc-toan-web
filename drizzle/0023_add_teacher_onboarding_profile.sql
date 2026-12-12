ALTER TABLE `teacher_profiles` ADD COLUMN `full_name` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `teacher_profiles` ADD COLUMN `contact_email` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `teacher_profiles` ADD COLUMN `school` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `teacher_profiles` ADD COLUMN `department` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `teacher_profiles` ADD COLUMN `phone` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `teacher_profiles` ADD COLUMN `onboarding_completed` integer DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE `teacher_profiles` ADD COLUMN `onboarding_pending` integer DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE `teacher_profiles` ADD COLUMN `onboarding_classes_json` text DEFAULT '[]' NOT NULL;
