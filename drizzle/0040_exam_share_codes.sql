-- Migration 0040: mã chia sẻ đề giữa các giáo viên (đa giáo viên Giai đoạn 2 — fork).
-- Chỉ ADD COLUMN + CREATE INDEX, không rebuild bảng nào (tránh bẫy RENAME +
-- khóa ngoại của migration 0038: SQLite tự viết lại FK khi RENAME bảng).
-- Mã chia sẻ sống trong MỘT không gian tên chung cho cả hai loại đề: khi nhận
-- mã, máy chủ tra cả library_exams và generated_exams; mã phải duy nhất trong
-- từng bảng (index UNIQUE từng phần, NULL không tính) và bộ sinh mã kiểm tra
-- cả hai bảng trước khi gán.
-- forked_from_exam_id / forked_from_kind chỉ ghi nguồn của bản sao để hiện
-- nhãn "Bản sao" — KHÔNG đặt khóa ngoại (đề gốc bị xóa thì bản sao vẫn còn).
ALTER TABLE `library_exams` ADD COLUMN `share_code` text;
--> statement-breakpoint
ALTER TABLE `library_exams` ADD COLUMN `forked_from_exam_id` integer;
--> statement-breakpoint
ALTER TABLE `library_exams` ADD COLUMN `forked_from_kind` text;
--> statement-breakpoint
ALTER TABLE `generated_exams` ADD COLUMN `share_code` text;
--> statement-breakpoint
CREATE UNIQUE INDEX `library_exams_share_code_unique` ON `library_exams` (`share_code`) WHERE `share_code` IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX `generated_exams_share_code_unique` ON `generated_exams` (`share_code`) WHERE `share_code` IS NOT NULL;
