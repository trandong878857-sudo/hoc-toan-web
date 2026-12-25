-- Migration 0083: Child Crypto-Shredding Keys, WORM Audit Outbox, Erasure Tombstones & Write Idempotency (v9.9)
CREATE TABLE IF NOT EXISTS student_crypto_keys (
  student_id integer PRIMARY KEY NOT NULL,
  kek_kid text NOT NULL,
  wrapped_dek text NOT NULL,
  shredded_at_ms integer,
  updated_at_ms integer NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS erasure_tombstones (
  tombstone_hash text PRIMARY KEY NOT NULL,
  student_id_hint integer,
  erased_at_ms integer NOT NULL,
  worm_receipt_sig text NOT NULL DEFAULT ''
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS audit_outbox (
  seq_no integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  occurred_at_ms integer NOT NULL,
  actor_key text NOT NULL,
  action_name text NOT NULL,
  sensitivity text NOT NULL,
  scope text NOT NULL,
  resource_ref text NOT NULL,
  decision text NOT NULL,
  plan_hash text NOT NULL DEFAULT '',
  prev_hash text NOT NULL,
  event_hash text NOT NULL,
  shipped_at_ms integer,
  worm_receipt text NOT NULL DEFAULT ''
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS write_idempotency_ledger (
  dedupe_key text PRIMARY KEY NOT NULL,
  actor_key text NOT NULL,
  session_epoch integer NOT NULL,
  entitlement_ver integer NOT NULL,
  action_name text NOT NULL,
  response_json text NOT NULL,
  created_at_ms integer NOT NULL
);
