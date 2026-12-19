-- Migration 0070: Cờ điều khiển Máy tính Casio ảo đôi (fx-580VN X & fx-880BTG) an toàn cho đợt duyệt BCT.
ALTER TABLE `site_compliance_settings` ADD COLUMN `enable_casio_emulator` integer NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE `site_compliance_settings` ADD COLUMN `force_casio_in_review` integer NOT NULL DEFAULT 0;
