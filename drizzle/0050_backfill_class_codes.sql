-- Migration 0050: cấp mã lớp cho các khóa học cũ chưa có mã (chủ app tạo
-- trước 10/12 — saveCourse lúc đó chỉ sinh mã cho giáo viên ngoài nên
-- class_code của khóa chủ app luôn NULL; khóa 15 "Toán 10" và khóa 18
-- "TOÁN 12 THPT" đều NULL, inviteStudentToClass văng lỗi "Lớp này chưa
-- có mã lớp."). Mã 6 ký tự, cùng bảng chữ cái với bộ sinh mã phía máy chủ
-- (randomClassCode: A-HJ-NP-Z2-9, không I/L/O/0/1 — 31 ký tự nên chia
-- cho 31, không phải 32). Chỉ UPDATE, không rebuild bảng (tránh bẫy
-- RENAME + khóa ngoại). Tính duy nhất của mã đã được chặn bởi index
-- UNIQUE `courses_class_code_unique` từ migration 0035 (index thường
-- trên cột nullable — SQLite vẫn cho nhiều NULL) nên migration này
-- không tạo thêm index.
UPDATE `courses` SET `class_code` = (
  substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', abs(random()) % 31 + 1, 1)
  || substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', abs(random()) % 31 + 1, 1)
  || substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', abs(random()) % 31 + 1, 1)
  || substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', abs(random()) % 31 + 1, 1)
  || substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', abs(random()) % 31 + 1, 1)
  || substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', abs(random()) % 31 + 1, 1)
) WHERE `class_code` IS NULL;
