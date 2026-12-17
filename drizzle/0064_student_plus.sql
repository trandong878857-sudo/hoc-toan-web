-- Phân hệ Thu phí Học sinh Plus (17/12/2026):
-- cấu hình gói/hạn mức, thuê bao cộng dồn ngày, đơn hàng SePay/VietQR,
-- theo dõi hạn mức theo ngày (giờ VN) và cờ phân tách link tự luyện Thư viện.
-- Migration additive 100%, khớp ensureStudentPlusSchema lúc khởi động.
CREATE TABLE IF NOT EXISTS student_plus_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  billing_enabled INTEGER NOT NULL DEFAULT 1,
  auto_free_for_enrolled INTEGER NOT NULL DEFAULT 1,
  free_exams_per_day INTEGER NOT NULL DEFAULT 1,
  free_explanations_per_day INTEGER NOT NULL DEFAULT 3,
  free_ai_turns_per_day INTEGER NOT NULL DEFAULT 3,
  lock_advanced_formulas INTEGER NOT NULL DEFAULT 1,
  plus_ai_turns_per_day INTEGER NOT NULL DEFAULT 40,
  plus_essay_ai_grades_per_day INTEGER NOT NULL DEFAULT 10,
  packages_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS student_plus_subscriptions (
  student_id INTEGER PRIMARY KEY,
  expires_at INTEGER NOT NULL,
  total_days_purchased INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS student_plus_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_code TEXT NOT NULL UNIQUE,
  student_id INTEGER NOT NULL,
  student_email TEXT NOT NULL DEFAULT '',
  student_name TEXT NOT NULL DEFAULT '',
  package_id TEXT NOT NULL,
  package_label TEXT NOT NULL DEFAULT '',
  duration_days INTEGER NOT NULL,
  amount_vnd INTEGER NOT NULL,
  received_vnd INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  paid_via TEXT,
  sepay_tx_id TEXT,
  expires_at INTEGER NOT NULL,
  paid_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS student_daily_quota_usage (
  student_id INTEGER NOT NULL,
  date_vn TEXT NOT NULL,
  self_exams_started INTEGER NOT NULL DEFAULT 0,
  unlocked_explanations_json TEXT NOT NULL DEFAULT '[]',
  ai_turns_used INTEGER NOT NULL DEFAULT 0,
  essay_ai_grades_used INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (student_id, date_vn)
);

ALTER TABLE exam_share_links ADD COLUMN is_self_service INTEGER NOT NULL DEFAULT 0;
