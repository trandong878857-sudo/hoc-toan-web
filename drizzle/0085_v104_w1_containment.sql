-- v10.4-W1 Containment & Post-Exposure Cleanup (INC-02, INC-03, P0-3, P0-4, P0-7)
UPDATE activation_codes SET code_plain = '' WHERE code_plain != '';
--> statement-breakpoint
UPDATE student_login_codes SET code_plain = '' WHERE code_plain != '';
--> statement-breakpoint
UPDATE teacher_login_codes SET code_plain = '' WHERE code_plain != '';
--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_v104_forbid_code_plain_ins;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS trg_v104_forbid_code_plain_ins
BEFORE INSERT ON activation_codes
WHEN NEW.code_plain != '' AND (SELECT `db_role` FROM `system_identity` WHERE `id` = 1) = 'production_live'
BEGIN
  SELECT RAISE(ABORT, 'V104_SECURITY_LOCK: activation_codes.code_plain plaintext forbidden on production_live');
END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_v104_forbid_code_plain_upd;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS trg_v104_forbid_code_plain_upd
BEFORE UPDATE OF code_plain ON activation_codes
WHEN NEW.code_plain != '' AND (SELECT `db_role` FROM `system_identity` WHERE `id` = 1) = 'production_live'
BEGIN
  SELECT RAISE(ABORT, 'V104_SECURITY_LOCK: activation_codes.code_plain plaintext forbidden on production_live');
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS sepay_processed_tx_v104 (
  tx_id TEXT PRIMARY KEY NOT NULL,
  order_code TEXT NOT NULL,
  paid_amount_vnd INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS w1_quarantined_zero_orders_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_table TEXT NOT NULL,
  order_id INTEGER NOT NULL,
  order_code TEXT NOT NULL,
  amount_vnd INTEGER NOT NULL,
  paid_amount_vnd INTEGER NOT NULL,
  paid_via TEXT,
  learner_ref TEXT,
  prev_status TEXT NOT NULL,
  new_status TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS w1_quarantined_enrollments_backup (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  enrollment_id INTEGER NOT NULL,
  student_id INTEGER NOT NULL,
  course_id INTEGER NOT NULL,
  activation_code_id INTEGER,
  enrolled_tier TEXT,
  paid_amount_vnd INTEGER,
  order_code TEXT NOT NULL,
  quarantined_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS w1_expired_duplicate_orders_backup (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  order_code TEXT,
  course_id INTEGER NOT NULL,
  learner_email TEXT NOT NULL,
  amount_vnd INTEGER NOT NULL,
  raw_row_json TEXT NOT NULL,
  archived_at INTEGER NOT NULL
);
--> statement-breakpoint
ALTER TABLE bank_questions ADD COLUMN audit_count INTEGER NOT NULL DEFAULT 2;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_v104_bank_vis_audit_grade ON bank_questions(visibility, audit_count, grade);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_v104_bank_owner_audit ON bank_questions(owner_id, audit_count);
