-- Migration 0081: Phase 2 Multi-Row Student Entitlements & 17 Commercial Durations / Pause / Refund (v9.9)
CREATE TABLE IF NOT EXISTS student_entitlements (
  id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  student_id integer NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  scope_id text NOT NULL,
  source_kind text NOT NULL,
  source_ref_id text NOT NULL,
  bundle_order_id text,
  ai_tier text NOT NULL DEFAULT 'free',
  status text NOT NULL DEFAULT 'active',
  starts_at_ms integer NOT NULL,
  expires_at_ms integer NOT NULL,
  paid_amount_vnd integer NOT NULL DEFAULT 0,
  pause_count integer NOT NULL DEFAULT 0,
  max_pauses integer NOT NULL DEFAULT 0,
  freeze_used_ms integer NOT NULL DEFAULT 0,
  max_freeze_ms integer NOT NULL DEFAULT 0,
  paused_at_ms integer,
  frozen_remaining_ms integer,
  auto_resume_at_ms integer,
  hide_sensitive_label integer NOT NULL DEFAULT 0,
  review_at_ms integer,
  row_ver integer NOT NULL DEFAULT 1,
  updated_at_ms integer NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_student_entitlements_student_status ON student_entitlements(student_id, status, expires_at_ms);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_student_entitlements_source ON student_entitlements(source_kind, source_ref_id);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS student_daily_usage_v99 (
  student_id integer NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  date_vn text NOT NULL,
  ai_turns_used integer NOT NULL DEFAULT 0,
  quick_ask_used integer NOT NULL DEFAULT 0,
  deep_questions_json text NOT NULL DEFAULT '[]',
  essay_ai_used integer NOT NULL DEFAULT 0,
  self_exams_used integer NOT NULL DEFAULT 0,
  explanations_json text NOT NULL DEFAULT '[]',
  casio_trials_used integer NOT NULL DEFAULT 0,
  PRIMARY KEY (student_id, date_vn)
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS commercial_refund_clawbacks (
  id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  order_ref text NOT NULL,
  student_id integer NOT NULL,
  refund_kind text NOT NULL,
  refund_amount_vnd integer NOT NULL,
  kept_scopes_json text NOT NULL DEFAULT '[]',
  clawback_tripwire_vnd integer NOT NULL DEFAULT 0,
  clawback_affiliate_vnd integer NOT NULL DEFAULT 0,
  clawback_shuffle_credits integer NOT NULL DEFAULT 0,
  created_at_ms integer NOT NULL
);
