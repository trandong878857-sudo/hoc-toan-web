-- Migration 0046: unique bài học trong danh mục theo từng giáo viên
-- (Alpha 05/12 — kiểm thử vai giáo viên mới): giáo viên mới thêm "Bài 1:
-- Mệnh đề" (Lớp 10) ở "Danh mục bài học" thì lỗi thô
-- `UNIQUE constraint failed: bank_lessons.grade, bank_lessons.title`
-- vì bài đó đã có của chủ sở hữu nhưng giáo viên mới không thấy trong
-- danh mục của mình. Index cũ (migration 0006) unique TOÀN CỤC theo
-- (grade, title), trong khi code saveBankLesson đã kiểm trùng theo từng
-- giáo viên (ownerId). Đổi unique thành (grade, title, owner_id) để mỗi
-- giáo viên có danh mục riêng. Chỉ DROP/CREATE INDEX, không rebuild bảng
-- (tránh bẫy RENAME + khóa ngoại của migration 0038/0039). Đã kiểm tra
-- trên DB live 05/12: không có cặp (grade, title) nào trùng nhau nên
-- CREATE INDEX mới áp được ngay.
DROP INDEX `bank_lessons_grade_title_unique`;
--> statement-breakpoint
CREATE UNIQUE INDEX `bank_lessons_grade_title_owner_unique` ON `bank_lessons` (`grade`, `title`, `owner_id`);
