-- Migration 0052: thanh toán tự động qua SePay (VietQR + webhook) — Alpha 10/12
-- Thông tin ngân hàng nhận tiền của từng giáo viên (migration 0045 chỉ có
-- 1 ô chữ tự do): tên ngân hàng + mã BIN + số tài khoản + tên chủ tài
-- khoản để dựng mã VietQR bằng code thuần. Không lưu mật khẩu/OTP ngân
-- hàng ở bất cứ đâu.
-- Đơn hàng: mã đơn (HT + 10 ký tự, duy nhất) để học sinh ghi vào nội dung
-- chuyển khoản; hạn 24 giờ; cờ "đã báo chuyển khoản"; giao dịch SePay
-- đã khớp; mã kích hoạt đã cấp cho đơn; kênh thanh toán (manual/sepay).
-- Bảng sepay_webhook_logs: mỗi giao dịch SePay chỉ xử lý 1 lần — UNIQUE
-- trên sepay_transaction_id (mã giao dịch SePay giữ nguyên qua mọi lần
-- gửi lại) + INSERT OR IGNORE.
-- Chỉ ALTER TABLE / CREATE TABLE / CREATE INDEX, không rebuild bảng
-- (tránh bẫy RENAME + khóa ngoại của migration 0038/0039).
ALTER TABLE `teacher_payment_instructions` ADD COLUMN `bank_name` TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE `teacher_payment_instructions` ADD COLUMN `bank_bin` TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE `teacher_payment_instructions` ADD COLUMN `bank_account_number` TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE `teacher_payment_instructions` ADD COLUMN `bank_account_holder` TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE `orders` ADD COLUMN `order_code` TEXT;
--> statement-breakpoint
ALTER TABLE `orders` ADD COLUMN `expires_at` INTEGER;
--> statement-breakpoint
ALTER TABLE `orders` ADD COLUMN `claimed_paid_at` INTEGER;
--> statement-breakpoint
ALTER TABLE `orders` ADD COLUMN `sepay_transaction_id` TEXT;
--> statement-breakpoint
ALTER TABLE `orders` ADD COLUMN `activation_code_id` INTEGER REFERENCES `activation_codes` (`id`) ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE `orders` ADD COLUMN `paid_via` TEXT NOT NULL DEFAULT 'manual';
--> statement-breakpoint
CREATE UNIQUE INDEX `orders_order_code_unique` ON `orders` (`order_code`) WHERE `order_code` IS NOT NULL;
--> statement-breakpoint
CREATE TABLE `sepay_webhook_logs` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `sepay_transaction_id` TEXT NOT NULL,
  `order_id` INTEGER,
  `status` TEXT NOT NULL,
  `amount` INTEGER NOT NULL DEFAULT 0,
  `note` TEXT NOT NULL DEFAULT '',
  `payload_json` TEXT NOT NULL DEFAULT '',
  `created_at` INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sepay_webhook_logs_transaction_unique` ON `sepay_webhook_logs` (`sepay_transaction_id`);
