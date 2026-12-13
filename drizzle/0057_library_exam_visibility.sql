-- Migration 0057: tách Nháp (chưa hoàn thiện) khỏi Riêng tư cho đề thư
-- viện (Alpha chốt 13/12/2026). library_exams.status giữ nguyên ý nghĩa
-- hoàn thiện: draft = nháp chưa hoàn thiện, published = đã duyệt/hoàn
-- thiện. Cột visibility mới quyết định ai thấy đề HOÀN THIỆN: public
-- (địa cầu — học sinh + giáo viên khác thấy) hay private (khóa — chỉ chủ
-- đề/admin thấy, vẫn tạo link thi gửi học sinh được).
-- Đề đã published trước đây đang hiển thị công khai nên chuyển thẳng
-- sang public để giữ nguyên hiển thị cũ; đề draft giữ private (mặc định
-- cột). Chỉ ADD COLUMN + UPDATE, không rebuild bảng (tránh bẫy RENAME +
-- khóa ngoại của migration 0038/0039), không mất đề nào.
ALTER TABLE `library_exams` ADD COLUMN `visibility` text DEFAULT 'private' NOT NULL;
--> statement-breakpoint
UPDATE `library_exams` SET `visibility` = 'public' WHERE `status` = 'published';
