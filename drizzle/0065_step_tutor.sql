-- Trợ giảng Hỏi sâu bước chưa hiểu cho câu khó (Mức 3, 4) & Video bài giải (17/12/2026).
-- Additive migration 100%, khớp ensureStudentPlusSchema lúc khởi động.
ALTER TABLE student_plus_settings ADD COLUMN step_tutor_enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE student_plus_settings ADD COLUMN step_tutor_min_level INTEGER NOT NULL DEFAULT 3;
ALTER TABLE student_plus_settings ADD COLUMN free_deep_questions_per_day INTEGER NOT NULL DEFAULT 1;
ALTER TABLE student_plus_settings ADD COLUMN plus_deep_questions_per_day INTEGER NOT NULL DEFAULT 25;
ALTER TABLE student_plus_settings ADD COLUMN max_turns_per_deep_question INTEGER NOT NULL DEFAULT 8;

ALTER TABLE student_daily_quota_usage ADD COLUMN deep_question_keys_json TEXT NOT NULL DEFAULT '[]';

CREATE TABLE IF NOT EXISTS step_tutor_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  target_kind TEXT NOT NULL,
  target_id INTEGER NOT NULL,
  video_timestamp_sec INTEGER,
  focused_step_tex TEXT NOT NULL DEFAULT '',
  messages_json TEXT NOT NULL DEFAULT '[]',
  understood INTEGER NOT NULL DEFAULT 0,
  off_topic_strikes INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
