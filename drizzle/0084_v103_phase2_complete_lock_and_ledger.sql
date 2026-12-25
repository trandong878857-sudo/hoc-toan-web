-- Migration 0084 (v10.3): Khóa cứng toàn diện Phase 2 ở tầng SQLite (19 Triggers: INSERT + UPDATE + Đơn 0đ + Cấp quyền trực tiếp + Payout),
-- Sổ cái bút toán kép bất biến (Append-Only), Hoàn tiền 2 pha trước thu hồi, Sổ tiền treo SePay & 7 Cổng Pháp lý (0 tích sẵn).

CREATE TABLE IF NOT EXISTS `system_identity` (
  `id` integer PRIMARY KEY NOT NULL CHECK (`id` = 1),
  `db_role` text NOT NULL DEFAULT 'production_live' CHECK (`db_role` IN ('production_live', 'staging_synthetic', 'legacy_fixture_test')),
  `phase2_prod_unlocked` integer NOT NULL DEFAULT 0 CHECK (`phase2_prod_unlocked` IN (0, 1)),
  `manifest_sha256` text NOT NULL DEFAULT '',
  `updated_at_ms` integer NOT NULL DEFAULT 0
);
--> statement-breakpoint
INSERT OR IGNORE INTO `system_identity` (`id`, `db_role`, `phase2_prod_unlocked`, `manifest_sha256`, `updated_at_ms`)
VALUES (1, 'production_live', 0, '', 1798200000000);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `phase2_readiness_gates` (
  `gate_code` text PRIMARY KEY NOT NULL,
  `title` text NOT NULL,
  `responsible_entity` text NOT NULL,
  `submission_authority` text NOT NULL,
  `statutory_basis` text NOT NULL,
  `required_artifact_desc` text NOT NULL,
  `dossier_ref` text,
  `approver_name` text,
  `approved_at_ms` integer,
  `evidence_pdf_sha256` text,
  `status` text NOT NULL DEFAULT 'UNVERIFIED' CHECK (`status` IN ('UNVERIFIED', 'VERIFIED'))
);
--> statement-breakpoint
INSERT OR IGNORE INTO `phase2_readiness_gates` (`gate_code`, `title`, `responsible_entity`, `submission_authority`, `statutory_basis`, `required_artifact_desc`, `status`) VALUES
  ('G-01', 'Pháp nhân Doanh nghiệp & Đăng ký Sàn giao dịch TMĐT', 'Pháp nhân Công ty/Doanh nghiệp nâng cấp từ HKD Học Gì Học Đi', 'Cục TMĐT và Kinh tế số — Bộ Công Thương (online.gov.vn)', 'Nghị định 52/2013/NĐ-CP & Nghị định 85/2021/NĐ-CP (Điều 52-58)', 'Giấy CNĐKDN có mã ngành TMĐT + Công văn/Xác nhận duyệt Đăng ký Sàn TMĐT + Quy chế Sàn công khai', 'UNVERIFIED'),
  ('G-02', 'Hợp đồng Hợp tác Giáo viên & Cam kết Bản quyền Học liệu', 'Chủ thể vận hành Sàn & từng Giáo viên đối tác có KYC/MST', 'Ký kết dân sự/thương mại song phương lưu hồ sơ pháp chế', 'Bộ luật Dân sự 2015, Luật Thương mại 2005, Luật SHTT sửa đổi 2022', 'Bản scan PDF hợp đồng ký số có điều khoản bản quyền đề/video, tỷ lệ chia doanh thu và ủy quyền thu hộ', 'UNVERIFIED'),
  ('G-03', 'Thuế, Hóa đơn Điện tử & Khấu trừ Thuế Nhà bán trên Sàn', 'Bộ phận Kế toán Thuế của Chủ thể vận hành Sàn', 'Cơ quan Thuế quản lý trực tiếp (Tổng cục Thuế)', 'Luật QLT 38/2019/QH14, NĐ 123/2020, NĐ 70/2025, TT 40/2021 & NĐ 91/2022', 'Kết nối HĐĐT chuẩn Tổng cục Thuế (bán ra + điều chỉnh hoàn tiền) & quy trình khấu trừ/kê khai thuế đối tác', 'UNVERIFIED'),
  ('G-04', 'Luồng Dòng tiền Ngân hàng & Không làm Trung gian Thanh toán', 'Chủ tài khoản Ngân hàng định danh của Pháp nhân Sàn', 'Ngân hàng thương mại & Đối tác đối soát SePay', 'Luật Các tổ chức tín dụng 2024 & Nghị định 52/2024/NĐ-CP', 'Hợp đồng tài khoản chuyên thu/đối soát, cam kết 0 ví nạp-rút tự do, quy chế quyết toán kỳ cố định', 'UNVERIFIED'),
  ('G-05', 'Quy chế & Vận hành Hoàn tiền Trước Thu hồi (Refund-Before-Revoke)', 'Bộ phận Vận hành & Chăm sóc Học viên', 'Công bố công khai trước thanh toán theo Luật BVQLNTD', 'Luật Bảo vệ quyền lợi người tiêu dùng 19/2023/QH15 (Điều 37-40)', 'Quy chế hoàn tiền niêm yết công khai + Biên bản nghiệm thu máy trạng thái giữ quyền học tới khi chi hoàn thật', 'UNVERIFIED'),
  ('G-06', 'Giải quyết Khiếu nại & Bảo vệ Dữ liệu Cá nhân Trẻ em', 'Người phụ trách Bảo vệ Dữ liệu Cá nhân (DPO) của Chủ sàn', 'Cục An ninh mạng A05 — Bộ Công an (Hồ sơ đánh giá tác động DLCN)', 'Điều 36 NĐ 52/2013, Nghị định 13/2023/NĐ-CP (Điều 20 trẻ em) & Luật Trẻ em 2016', 'Biên nhận nộp Hồ sơ ĐGTĐ xử lý DLCN (A05) + luồng đồng ý của cha mẹ/giám hộ + SLA khiếu nại 48h', 'UNVERIFIED'),
  ('G-07', 'Quy trình Kiểm duyệt Học thuật 2 Vòng & Cách ly Lỗi P0/P1', 'Hội đồng Kiểm duyệt Học thuật Nội bộ', 'Chủ sàn phê duyệt trước xuất bản', 'Luật Giáo dục 2019 & Luật An ninh mạng 2018', 'Quy chế kiểm duyệt 100% đề/video đối tác đạt audit_count >= 2, khóa cứng P0 (409) và hàng đợi sửa P1', 'UNVERIFIED');
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `offline_course_email_grants` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `course_id` integer NOT NULL,
  `student_email` text NOT NULL,
  `student_name_hint` text NOT NULL DEFAULT '',
  `class_group_label` text NOT NULL DEFAULT 'Lớp học thêm thực tế',
  `granted_tier` text NOT NULL DEFAULT 'advanced',
  `bonus_plus_days` integer NOT NULL DEFAULT 0,
  `status` text NOT NULL DEFAULT 'active',
  `claimed_student_id` integer,
  `claimed_at` integer,
  `revoked_at` integer,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL,
  UNIQUE(`course_id`, `student_email`)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_offline_grants_email_status` ON `offline_course_email_grants`(`student_email`, `status`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_offline_grants_course_status` ON `offline_course_email_grants`(`course_id`, `status`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `financial_ledger_entries` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `entry_kind` text NOT NULL,
  `debit_account` text NOT NULL,
  `credit_account` text NOT NULL,
  `amount_vnd` integer NOT NULL CHECK (`amount_vnd` >= 0),
  `order_code` text NOT NULL DEFAULT '',
  `bank_tx_ref` text NOT NULL DEFAULT '',
  `note` text NOT NULL DEFAULT '',
  `created_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `refund_requests_two_phase` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `student_id` integer NOT NULL,
  `entitlement_id` integer NOT NULL,
  `order_code` text NOT NULL,
  `refund_amount_vnd` integer NOT NULL CHECK (`refund_amount_vnd` > 0),
  `status` text NOT NULL DEFAULT 'REFUND_PENDING_PAYOUT' CHECK (`status` IN ('REFUND_PENDING_PAYOUT', 'REFUND_PAID_AND_REVOKED', 'CANCELLED')),
  `bank_payout_tx_ref` text,
  `requested_at_ms` integer NOT NULL,
  `paid_and_revoked_at_ms` integer
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `suspense_cash_obligations` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `sepay_tx_id` text NOT NULL UNIQUE,
  `order_code_raw` text NOT NULL DEFAULT '',
  `amount_vnd` integer NOT NULL CHECK (`amount_vnd` > 0),
  `quarantine_reason` text NOT NULL,
  `status` text NOT NULL DEFAULT 'PENDING_REFUND_24H' CHECK (`status` IN ('PENDING_REFUND_24H', 'REFUNDED')),
  `received_at_ms` integer NOT NULL,
  `due_refund_by_ms` integer NOT NULL,
  `refund_bank_tx_ref` text
);
--> statement-breakpoint
-- Sổ cái tài chính BẤT BIẾN (Append-Only): cấm tuyệt đối UPDATE và DELETE ở mọi chế độ! (2 Triggers)
CREATE TRIGGER IF NOT EXISTS `trg_v103_ledger_immutable_upd`
BEFORE UPDATE ON `financial_ledger_entries`
BEGIN
  SELECT RAISE(ABORT, 'LEDGER_IMMUTABLE: Cam sua doi but toan so cai da ghi');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `trg_v103_ledger_immutable_del`
BEFORE DELETE ON `financial_ledger_entries`
BEGIN
  SELECT RAISE(ABORT, 'LEDGER_IMMUTABLE: Cam xoa but toan so cai da ghi');
END;
--> statement-breakpoint
-- 1) Chặn đơn hàng khóa học của giáo viên ngoài (owner_id > 0) trên CẢ INSERT lẫn UPDATE, kể cả đơn 0đ!
CREATE TRIGGER IF NOT EXISTS `trg_v103_lock_orders_ins`
BEFORE INSERT ON `orders`
WHEN (SELECT `db_role` FROM `system_identity` WHERE `id` = 1) = 'production_live'
 AND (SELECT `phase2_prod_unlocked` FROM `system_identity` WHERE `id` = 1) = 0
 AND COALESCE((SELECT `owner_id` FROM `courses` WHERE `id` = NEW.`course_id`), 0) > 0
BEGIN
  SELECT RAISE(ABORT, 'PHASE2_DB_TRIGGER_ABORT: Cam tao don hang (ke ca 0d) cho khoa hoc giao vien ngoai khi Phase 2 OFF');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `trg_v103_lock_orders_upd`
BEFORE UPDATE ON `orders`
WHEN (SELECT `db_role` FROM `system_identity` WHERE `id` = 1) = 'production_live'
 AND (SELECT `phase2_prod_unlocked` FROM `system_identity` WHERE `id` = 1) = 0
 AND COALESCE((SELECT `owner_id` FROM `courses` WHERE `id` = NEW.`course_id`), 0) > 0
BEGIN
  SELECT RAISE(ABORT, 'PHASE2_DB_TRIGGER_ABORT: Cam sua don hang tro sang khoa hoc giao vien ngoai khi Phase 2 OFF');
END;
--> statement-breakpoint
-- 2) Chặn đặt giá bán hoặc chuyển chủ sở hữu khóa học đang có đơn/mã/học viên/email-grant sang owner_id > 0!
CREATE TRIGGER IF NOT EXISTS `trg_v103_lock_courses_ins`
BEFORE INSERT ON `courses`
WHEN (SELECT `db_role` FROM `system_identity` WHERE `id` = 1) = 'production_live'
 AND (SELECT `phase2_prod_unlocked` FROM `system_identity` WHERE `id` = 1) = 0
 AND NEW.`owner_id` > 0 AND COALESCE(NEW.`price_vnd`, 0) > 0
BEGIN
  SELECT RAISE(ABORT, 'PHASE2_DB_TRIGGER_ABORT: Cam giao vien ngoai tao khoa hoc thu phi khi Phase 2 OFF');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `trg_v103_lock_courses_upd`
BEFORE UPDATE ON `courses`
WHEN (SELECT `db_role` FROM `system_identity` WHERE `id` = 1) = 'production_live'
 AND (SELECT `phase2_prod_unlocked` FROM `system_identity` WHERE `id` = 1) = 0
 AND NEW.`owner_id` > 0
 AND (
   COALESCE(NEW.`price_vnd`, 0) > 0
   OR OLD.`owner_id` != NEW.`owner_id`
   OR EXISTS (SELECT 1 FROM `orders` WHERE `course_id` = NEW.`id`)
   OR EXISTS (SELECT 1 FROM `activation_codes` WHERE `course_id` = NEW.`id`)
   OR EXISTS (SELECT 1 FROM `course_enrollments` WHERE `course_id` = NEW.`id`)
   OR EXISTS (SELECT 1 FROM `offline_course_email_grants` WHERE `course_id` = NEW.`id`)
 )
BEGIN
  SELECT RAISE(ABORT, 'PHASE2_DB_TRIGGER_ABORT: Cam chuyen khoa hoc hoac bat thu phi giao vien ngoai khi Phase 2 OFF');
END;
--> statement-breakpoint
-- 3) Chặn phát hành mã kích hoạt, ghi danh trực tiếp & cấp quyền theo email cho owner_id > 0 (Cả INSERT và UPDATE)!
CREATE TRIGGER IF NOT EXISTS `trg_v103_lock_actcodes_ins`
BEFORE INSERT ON `activation_codes`
WHEN (SELECT `db_role` FROM `system_identity` WHERE `id` = 1) = 'production_live'
 AND (SELECT `phase2_prod_unlocked` FROM `system_identity` WHERE `id` = 1) = 0
 AND COALESCE((SELECT `owner_id` FROM `courses` WHERE `id` = NEW.`course_id`), 0) > 0
BEGIN
  SELECT RAISE(ABORT, 'PHASE2_DB_TRIGGER_ABORT: Cam phat hanh ma kich hoat cho khoa giao vien ngoai khi Phase 2 OFF');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `trg_v103_lock_actcodes_upd`
BEFORE UPDATE ON `activation_codes`
WHEN (SELECT `db_role` FROM `system_identity` WHERE `id` = 1) = 'production_live'
 AND (SELECT `phase2_prod_unlocked` FROM `system_identity` WHERE `id` = 1) = 0
 AND COALESCE((SELECT `owner_id` FROM `courses` WHERE `id` = NEW.`course_id`), 0) > 0
BEGIN
  SELECT RAISE(ABORT, 'PHASE2_DB_TRIGGER_ABORT: Cam sua ma kich hoat sang khoa giao vien ngoai khi Phase 2 OFF');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `trg_v103_lock_enroll_ins`
BEFORE INSERT ON `course_enrollments`
WHEN (SELECT `db_role` FROM `system_identity` WHERE `id` = 1) = 'production_live'
 AND (SELECT `phase2_prod_unlocked` FROM `system_identity` WHERE `id` = 1) = 0
 AND COALESCE((SELECT `owner_id` FROM `courses` WHERE `id` = NEW.`course_id`), 0) > 0
BEGIN
  SELECT RAISE(ABORT, 'PHASE2_DB_TRIGGER_ABORT: Cam cap quyen truc tiep course_enrollments cho giao vien ngoai khi Phase 2 OFF');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `trg_v103_lock_enroll_upd`
BEFORE UPDATE ON `course_enrollments`
WHEN (SELECT `db_role` FROM `system_identity` WHERE `id` = 1) = 'production_live'
 AND (SELECT `phase2_prod_unlocked` FROM `system_identity` WHERE `id` = 1) = 0
 AND COALESCE((SELECT `owner_id` FROM `courses` WHERE `id` = NEW.`course_id`), 0) > 0
BEGIN
  SELECT RAISE(ABORT, 'PHASE2_DB_TRIGGER_ABORT: Cam sua course_enrollments sang khoa giao vien ngoai khi Phase 2 OFF');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `trg_v103_lock_offline_grants_ins`
BEFORE INSERT ON `offline_course_email_grants`
WHEN (SELECT `db_role` FROM `system_identity` WHERE `id` = 1) = 'production_live'
 AND (SELECT `phase2_prod_unlocked` FROM `system_identity` WHERE `id` = 1) = 0
 AND COALESCE((SELECT `owner_id` FROM `courses` WHERE `id` = NEW.`course_id`), 0) > 0
BEGIN
  SELECT RAISE(ABORT, 'PHASE2_DB_TRIGGER_ABORT: Cam cap quyen email truc tiep offline_course_email_grants cho giao vien ngoai khi Phase 2 OFF');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `trg_v103_lock_offline_grants_upd`
BEFORE UPDATE ON `offline_course_email_grants`
WHEN (SELECT `db_role` FROM `system_identity` WHERE `id` = 1) = 'production_live'
 AND (SELECT `phase2_prod_unlocked` FROM `system_identity` WHERE `id` = 1) = 0
 AND COALESCE((SELECT `owner_id` FROM `courses` WHERE `id` = NEW.`course_id`), 0) > 0
BEGIN
  SELECT RAISE(ABORT, 'PHASE2_DB_TRIGGER_ABORT: Cam sua offline_course_email_grants sang khoa giao vien ngoai khi Phase 2 OFF');
END;
--> statement-breakpoint
-- 4) Chặn cấp quyền trực tiếp student_entitlements thuộc nguồn Sàn / Duo / Affiliate / GV ngoài (INSERT & UPDATE)!
CREATE TRIGGER IF NOT EXISTS `trg_v103_lock_entitlements_ins`
BEFORE INSERT ON `student_entitlements`
WHEN (SELECT `db_role` FROM `system_identity` WHERE `id` = 1) = 'production_live'
 AND (SELECT `phase2_prod_unlocked` FROM `system_identity` WHERE `id` = 1) = 0
 AND (NEW.`source_kind` IN ('marketplace_teacher', 'duo_split', 'affiliate_promo') OR NEW.`scope_id` LIKE 'teacher_paid:%')
BEGIN
  SELECT RAISE(ABORT, 'PHASE2_DB_TRIGGER_ABORT: Cam cap quyen san/duo/affiliate truc tiep khi Phase 2 OFF');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `trg_v103_lock_entitlements_upd`
BEFORE UPDATE ON `student_entitlements`
WHEN (SELECT `db_role` FROM `system_identity` WHERE `id` = 1) = 'production_live'
 AND (SELECT `phase2_prod_unlocked` FROM `system_identity` WHERE `id` = 1) = 0
 AND (NEW.`source_kind` IN ('marketplace_teacher', 'duo_split', 'affiliate_promo') OR NEW.`scope_id` LIKE 'teacher_paid:%')
BEGIN
  SELECT RAISE(ABORT, 'PHASE2_DB_TRIGGER_ABORT: Cam sua student_entitlements sang quyen san khi Phase 2 OFF');
END;
--> statement-breakpoint
-- 5) Chặn Đa giáo viên (course_teachers) & Chuyển nhượng lớp (ownership_transfer_requests) trên cả INSERT và UPDATE!
CREATE TRIGGER IF NOT EXISTS `trg_v103_lock_courseteachers_ins`
BEFORE INSERT ON `course_teachers`
WHEN (SELECT `db_role` FROM `system_identity` WHERE `id` = 1) = 'production_live'
 AND (SELECT `phase2_prod_unlocked` FROM `system_identity` WHERE `id` = 1) = 0
BEGIN
  SELECT RAISE(ABORT, 'PHASE2_DB_TRIGGER_ABORT: Cam them dong giao vien/tro giang khi Phase 2 OFF');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `trg_v103_lock_courseteachers_upd`
BEFORE UPDATE ON `course_teachers`
WHEN (SELECT `db_role` FROM `system_identity` WHERE `id` = 1) = 'production_live'
 AND (SELECT `phase2_prod_unlocked` FROM `system_identity` WHERE `id` = 1) = 0
BEGIN
  SELECT RAISE(ABORT, 'PHASE2_DB_TRIGGER_ABORT: Cam sua bang course_teachers khi Phase 2 OFF');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `trg_v103_lock_transfer_ins`
BEFORE INSERT ON `ownership_transfer_requests`
WHEN (SELECT `db_role` FROM `system_identity` WHERE `id` = 1) = 'production_live'
 AND (SELECT `phase2_prod_unlocked` FROM `system_identity` WHERE `id` = 1) = 0
BEGIN
  SELECT RAISE(ABORT, 'PHASE2_DB_TRIGGER_ABORT: Cam khoi tao chuyen nhuong chu so huu khi Phase 2 OFF');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `trg_v103_lock_transfer_upd`
BEFORE UPDATE ON `ownership_transfer_requests`
WHEN (SELECT `db_role` FROM `system_identity` WHERE `id` = 1) = 'production_live'
 AND (SELECT `phase2_prod_unlocked` FROM `system_identity` WHERE `id` = 1) = 0
BEGIN
  SELECT RAISE(ABORT, 'PHASE2_DB_TRIGGER_ABORT: Cam cap nhat chuyen nhuong chu so huu khi Phase 2 OFF');
END;
--> statement-breakpoint
-- 6) Chặn mọi bút toán Payout / Chia doanh thu GV ngoài / Hoa hồng Affiliate trên Production!
CREATE TRIGGER IF NOT EXISTS `trg_v103_lock_ledger_payout_ins`
BEFORE INSERT ON `financial_ledger_entries`
WHEN (SELECT `db_role` FROM `system_identity` WHERE `id` = 1) = 'production_live'
 AND (SELECT `phase2_prod_unlocked` FROM `system_identity` WHERE `id` = 1) = 0
 AND NEW.`entry_kind` IN ('TEACHER_PAYOUT', 'AFFILIATE_COMMISSION', 'MARKETPLACE_SPLIT')
BEGIN
  SELECT RAISE(ABORT, 'PHASE2_DB_TRIGGER_ABORT: Cam ghi but toan chi tra/chia doanh thu da ben khi Phase 2 OFF');
END;
