-- Migration 0082: Multi-Teacher Roles (T2/T3/T4), Asymmetric Plan_Hash ES256/Ed25519 & 24h Anti-Salami Bulk (v9.9)
CREATE TABLE IF NOT EXISTS course_teachers (
  course_id integer NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  teacher_id integer NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  role text NOT NULL,
  can_publish_open_link integer NOT NULL DEFAULT 0,
  assigned_attempt_ids_json text NOT NULL DEFAULT '[]',
  status text NOT NULL DEFAULT 'active',
  row_ver integer NOT NULL DEFAULT 1,
  updated_at_ms integer NOT NULL,
  PRIMARY KEY (course_id, teacher_id)
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS ownership_transfer_requests (
  id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  resource_kind text NOT NULL,
  resource_id integer NOT NULL,
  from_teacher_id integer NOT NULL,
  to_teacher_id integer NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  expires_at_ms integer NOT NULL,
  created_at_ms integer NOT NULL,
  decided_at_ms integer
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS approval_tickets (
  id text PRIMARY KEY NOT NULL,
  plan_hash text NOT NULL UNIQUE,
  canonical_plan_json text NOT NULL,
  action_name text NOT NULL,
  requester_id text NOT NULL,
  approver_id text,
  is_break_glass integer NOT NULL DEFAULT 0,
  break_glass_reason text NOT NULL DEFAULT '',
  incident_ref text NOT NULL DEFAULT '',
  webauthn_cred_id text,
  es256_signature text,
  witness_cosig text,
  nonce_256b text NOT NULL UNIQUE,
  nonce_used integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending',
  created_at_ms integer NOT NULL,
  expires_at_ms integer NOT NULL,
  consumed_at_ms integer,
  review_due_at_ms integer,
  review_closed_by text,
  review_closed_at_ms integer
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS actor_mutation_windows (
  id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  window_key text NOT NULL,
  action_family text NOT NULL,
  affected_count integer NOT NULL,
  committed_at_ms integer NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_actor_mutation_windows_lookup ON actor_mutation_windows(window_key, action_family, committed_at_ms);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS cli_personal_tokens (
  id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  principal_kind text NOT NULL,
  principal_id integer NOT NULL,
  label text NOT NULL DEFAULT '',
  token_hash text NOT NULL UNIQUE,
  scopes_json text NOT NULL DEFAULT '[]',
  session_epoch integer NOT NULL DEFAULT 1,
  expires_at_ms integer NOT NULL,
  revoked_at_ms integer,
  created_at_ms integer NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS guest_attempt_pins (
  attempt_id integer PRIMARY KEY NOT NULL REFERENCES exam_attempts(id) ON DELETE CASCADE,
  link_id integer NOT NULL REFERENCES exam_share_links(id) ON DELETE CASCADE,
  pin_hash text NOT NULL,
  claimed_by_student_id integer,
  claimed_at_ms integer,
  created_at_ms integer NOT NULL
);
