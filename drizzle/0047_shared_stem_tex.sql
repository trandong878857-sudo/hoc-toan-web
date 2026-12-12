-- Migration 0047: đề chung (shared stem) cho nhóm câu
-- Đề ĐGNL/V-ACT có đề chung nuôi nhiều câu (vd "Dựa vào thông tin dưới
-- đây để trả lời các câu hỏi từ 72 đến 74" + "Cho hàm số
-- $y = x^3 + x^2 + mx + 1$."): câu thiếu đề chung thành câu cụt trong
-- ngân hàng. Lưu NỘI DUNG đề chung thành trường riêng của từng câu trong
-- nhóm (không lưu dòng tiêu đề "Dựa vào… từ X đến Y" — dòng này mang số
-- thứ tự của đề thi, renderer tự tạo lại từ số câu trong nhóm).
-- Chỉ ADD COLUMN, không rebuild bảng (tránh bẫy RENAME + khóa ngoại của
-- migration 0038/0039). Câu đã nhập trước migration này để trống, điền
-- sau bằng bước backfill chạy lại bộ tách trên file .tex gốc.
ALTER TABLE `bank_questions` ADD COLUMN `shared_stem_tex` TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE `library_exam_questions` ADD COLUMN `shared_stem_tex` TEXT NOT NULL DEFAULT '';
