-- V4.0 store config must not reuse production settings (id/updated_at/owner_theme_mode)
CREATE TABLE IF NOT EXISTS course_v4_store_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL DEFAULT 0
);
