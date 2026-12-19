-- Migration 0071: Phân quyền Thư viện đề thi 2 tầng — chỉ Admin (Owner) được duyệt Công khai.
-- Thêm cột owner_approved INTEGER NOT NULL DEFAULT 0 vào library_exams.
-- Backfill an toàn: đánh dấu owner_approved = 1 cho toàn bộ đề đang có visibility = 'public'
-- thuộc Owner (owner_id = 0 hoặc owner_id IS NULL), giữ nguyên visibility = 'public' của các đề hiện hữu.
-- Đề của giáo viên ngoài (owner_id > 0) đang public nhưng chưa qua Owner duyệt chuyển về pending_public.
ALTER TABLE `library_exams` ADD COLUMN `owner_approved` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
UPDATE `library_exams` SET `owner_approved` = 1 WHERE (`owner_id` = 0 OR `owner_id` IS NULL) AND `visibility` = 'public';
--> statement-breakpoint
UPDATE `library_exams` SET `visibility` = 'pending_public', `owner_approved` = 0 WHERE `owner_id` > 0 AND `visibility` = 'public' AND `owner_approved` = 0;
