-- Migration 0074: Phân quyền 3 tầng (storefront | free_member | plus) & chapter_number cho casio_skills.
-- An toàn tuyệt đối với DB production qua ensureCasioSkillsMigration (PRAGMA table_info trước ALTER).
ALTER TABLE `casio_skills` ADD COLUMN `access_tier` text DEFAULT 'free_member' NOT NULL;
--> statement-breakpoint
ALTER TABLE `casio_skills` ADD COLUMN `chapter_number` integer;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `casio_skills_tier_grade_idx` ON `casio_skills` (`access_tier`, `grade`, `sort_order`);
