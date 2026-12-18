-- Migration 0069: Cấu hình Chế độ Thương mại & Tuân thủ Pháp lý Bộ Công Thương (additive 100%).
CREATE TABLE IF NOT EXISTS `site_compliance_settings` (
  `id` integer PRIMARY KEY NOT NULL CHECK (`id` = 1),
  `commerce_mode` text NOT NULL DEFAULT 'review',
  `enable_student_plus_sales` integer NOT NULL DEFAULT 1,
  `enable_teacher_plan_sales` integer NOT NULL DEFAULT 1,
  `enable_course_sales` integer NOT NULL DEFAULT 1,
  `entity_type` text NOT NULL DEFAULT 'Hộ kinh doanh',
  `legal_name` text NOT NULL DEFAULT 'HỘ KINH DOANH HỌC GÌ HỌC ĐI',
  `registration_number` text NOT NULL DEFAULT '',
  `tax_code` text NOT NULL DEFAULT '',
  `issue_date` text NOT NULL DEFAULT '',
  `issued_by` text NOT NULL DEFAULT '',
  `registered_address` text NOT NULL DEFAULT '',
  `representative_name` text NOT NULL DEFAULT '',
  `representative_title` text NOT NULL DEFAULT 'Chủ hộ kinh doanh',
  `contact_phone` text NOT NULL DEFAULT '',
  `contact_email` text NOT NULL DEFAULT '',
  `hosting_disclosure` text NOT NULL DEFAULT 'Máy chủ tự quản lý kết nối qua hạ tầng Cloudflare',
  `bank_name` text NOT NULL DEFAULT '',
  `bank_branch` text NOT NULL DEFAULT '',
  `bank_account_number` text NOT NULL DEFAULT '',
  `bank_account_holder` text NOT NULL DEFAULT '',
  `bct_verified` integer NOT NULL DEFAULT 0,
  `bct_profile_url` text NOT NULL DEFAULT '',
  `bct_custom_html` text NOT NULL DEFAULT '',
  `updated_at` integer NOT NULL DEFAULT 0
);

INSERT OR IGNORE INTO `site_compliance_settings` (`id`, `commerce_mode`, `updated_at`)
VALUES (1, 'review', strftime('%s','now') * 1000);
