-- Migration 0067: Chia sẻ gộp nhiều đề (exam_share_bundles) & Hộp thư gửi đề trực tiếp (exam_direct_shares)
CREATE TABLE IF NOT EXISTS exam_share_bundles (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  owner_teacher_id INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL DEFAULT '',
  exam_ids_json TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  expires_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS exam_share_bundles_code_unique ON exam_share_bundles (code);
CREATE INDEX IF NOT EXISTS exam_share_bundles_owner_idx ON exam_share_bundles (owner_teacher_id);

CREATE TABLE IF NOT EXISTS exam_direct_shares (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  bundle_id INTEGER NOT NULL REFERENCES exam_share_bundles(id) ON DELETE CASCADE,
  sender_teacher_id INTEGER NOT NULL DEFAULT 0,
  recipient_email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS exam_direct_shares_recipient_idx ON exam_direct_shares (recipient_email, status);
CREATE INDEX IF NOT EXISTS exam_direct_shares_bundle_idx ON exam_direct_shares (bundle_id);
