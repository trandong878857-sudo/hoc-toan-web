-- Migration 0080: Phase 0 P0 Security Hardening (Additive-only, <30s binary rollback compatible)
ALTER TABLE exam_share_links ADD COLUMN max_uses integer;--> statement-breakpoint
ALTER TABLE exam_share_links ADD COLUMN used_count integer NOT NULL DEFAULT 0;--> statement-breakpoint
ALTER TABLE teachers ADD COLUMN session_epoch integer NOT NULL DEFAULT 1;--> statement-breakpoint
ALTER TABLE teachers ADD COLUMN can_manage_classes integer NOT NULL DEFAULT 0;--> statement-breakpoint
ALTER TABLE students ADD COLUMN session_epoch integer NOT NULL DEFAULT 1;--> statement-breakpoint
ALTER TABLE students ADD COLUMN status text NOT NULL DEFAULT 'active';--> statement-breakpoint
ALTER TABLE students ADD COLUMN entitlement_ver integer NOT NULL DEFAULT 1;--> statement-breakpoint
ALTER TABLE students ADD COLUMN grade_locked_at integer;--> statement-breakpoint
ALTER TABLE students ADD COLUMN pending_delete_until_ms integer;--> statement-breakpoint
ALTER TABLE student_sessions ADD COLUMN session_epoch integer NOT NULL DEFAULT 1;--> statement-breakpoint
ALTER TABLE teacher_sessions ADD COLUMN session_epoch integer NOT NULL DEFAULT 1;--> statement-breakpoint
UPDATE student_login_codes SET code_plain = '', used_at = COALESCE(used_at, CAST(unixepoch() * 1000 AS INTEGER));--> statement-breakpoint
UPDATE teacher_login_codes SET code_plain = '', used_at = COALESCE(used_at, CAST(unixepoch() * 1000 AS INTEGER));--> statement-breakpoint
CREATE TABLE IF NOT EXISTS security_audit_events (
  id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  seq_no integer NOT NULL UNIQUE,
  occurred_at_ms integer NOT NULL,
  actor_key text NOT NULL,
  action_name text NOT NULL,
  resource_ref text NOT NULL,
  decision text NOT NULL,
  reason_or_ticket text NOT NULL DEFAULT '',
  prev_hash text NOT NULL,
  event_hash text NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_security_audit_events_actor ON security_audit_events(actor_key, occurred_at_ms);
