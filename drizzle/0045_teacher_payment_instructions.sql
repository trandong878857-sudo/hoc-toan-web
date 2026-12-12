-- Migration 0045: hướng dẫn thanh toán theo từng giáo viên (Alpha 05/12:
-- giáo viên ngoài cũng bán khóa học của mình, mỗi người cần hướng dẫn
-- thanh toán riêng — tài khoản nhận tiền khác nhau).
-- Trước đây chỉ có 1 bản chung ở settings.payment_instructions (id = 1):
-- học sinh mở khóa của giáo viên nào cũng thấy hướng dẫn của chủ sở hữu.
-- Bảng mới khóa theo teacher_id: 0 = chủ sở hữu, N > 0 = id bảng teachers.
-- Không đặt FK (teacher_id 0 không có hàng trong bảng teachers).
-- Chỉ CREATE TABLE + INSERT seed + DROP COLUMN, không rebuild bảng nào
-- (tránh bẫy RENAME + khóa ngoại của migration 0038/0039).
CREATE TABLE `teacher_payment_instructions` (
  `teacher_id` integer PRIMARY KEY,
  `payment_instructions` text DEFAULT '' NOT NULL,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `teacher_payment_instructions` (`teacher_id`, `payment_instructions`, `updated_at`)
SELECT 0, `payment_instructions`, `updated_at` FROM `settings` WHERE `id` = 1;
--> statement-breakpoint
ALTER TABLE `settings` DROP COLUMN `payment_instructions`;
