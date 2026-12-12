-- Migration 0049: cột ghi đè tóm tắt chương/bài của đề thư viện
-- Quyết Alpha 09/12: đề nào thiếu dữ liệu bài thì nhờ Gemini xác định
-- phạm vi chương/bài rồi lưu vào đây; server ưu tiên giá trị này hơn giá
-- trị tính từ mã bài các câu đã vào ngân hàng (nhưng thua chính sách trống:
-- đề thi thử tốt nghiệp THPT / V-ACT vẫn không hiện dòng chương/bài).
-- Chỉ ADD COLUMN, không rebuild bảng (tránh bẫy RENAME + khóa ngoại của
-- migration 0038/0039). Đề đã có trước migration này để trống, điền sau
-- bằng action updateExamLibraryMeta khi Gemini trả bảng xác định về.
ALTER TABLE `library_exams` ADD COLUMN `lesson_summary_override` TEXT;
