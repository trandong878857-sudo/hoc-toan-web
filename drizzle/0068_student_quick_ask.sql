-- Migration 0068: Phân hệ "Hỏi liền" đa phương thức cho Học sinh & Hạn mức Billing Admin
CREATE TABLE IF NOT EXISTS student_quick_ask_threads (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  context_kind TEXT NOT NULL DEFAULT 'general',
  context_id INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS student_quick_ask_threads_student_idx ON student_quick_ask_threads (student_id, updated_at);

CREATE TABLE IF NOT EXISTS student_quick_ask_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  thread_id INTEGER NOT NULL REFERENCES student_quick_ask_threads(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL,
  role TEXT NOT NULL,
  text_content TEXT NOT NULL DEFAULT '',
  image_url TEXT,
  has_audio INTEGER NOT NULL DEFAULT 0,
  audio_duration_sec INTEGER,
  formula_summary_tex TEXT NOT NULL DEFAULT '',
  is_math_topic INTEGER NOT NULL DEFAULT 1,
  multi_problem_noted INTEGER NOT NULL DEFAULT 0,
  harvested_bank_id INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS student_quick_ask_messages_thread_idx ON student_quick_ask_messages (thread_id, id);

ALTER TABLE student_plus_settings ADD COLUMN free_quick_ask_daily_limit INTEGER NOT NULL DEFAULT 3;
ALTER TABLE student_plus_settings ADD COLUMN plus_quick_ask_daily_limit INTEGER NOT NULL DEFAULT 30;
ALTER TABLE student_daily_quota_usage ADD COLUMN quick_ask_used INTEGER NOT NULL DEFAULT 0;
ALTER TABLE student_daily_quota_usage ADD COLUMN quick_ask_off_topic_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE student_daily_quota_usage ADD COLUMN quick_ask_locked_until INTEGER;
