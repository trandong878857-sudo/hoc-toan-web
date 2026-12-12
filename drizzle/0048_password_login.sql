-- Migration 0048: đăng nhập bằng email + mật khẩu cho giáo viên và học sinh
-- Quyết Alpha 08/12: cả hai cổng đều có ô mật khẩu; quên mật khẩu thì gửi
-- mã 6 số qua email để đặt lại (tái dùng hạ tầng mã đăng nhập hiện có);
-- mã email + mã học sinh giữ nguyên làm đường dự phòng.
-- Mật khẩu lưu dạng BĂM bcrypt (Bun.password.hash, cost 10 — cùng cách
-- mật khẩu owner và mật khẩu link đề đang dùng), KHÔNG lưu chữ thường.
-- Chỉ ADD COLUMN + tạo bảng nhỏ chống dò mật khẩu, không rebuild bảng
-- (tránh bẫy RENAME + khóa ngoại của migration 0038/0039).
ALTER TABLE `teachers` ADD COLUMN `password_hash` TEXT;
--> statement-breakpoint
ALTER TABLE `students` ADD COLUMN `password_hash` TEXT;
--> statement-breakpoint
CREATE TABLE `password_login_failures` (
  `email` TEXT NOT NULL,
  `audience` TEXT NOT NULL,
  `failures` INTEGER NOT NULL DEFAULT 0,
  `locked_until` INTEGER,
  PRIMARY KEY (`email`, `audience`)
);
