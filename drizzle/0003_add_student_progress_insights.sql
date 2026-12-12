ALTER TABLE questions ADD COLUMN topic TEXT NOT NULL DEFAULT 'Chưa phân loại';
--> statement-breakpoint
CREATE TABLE students (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  class_name TEXT NOT NULL DEFAULT '',
  access_code_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE exam_scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  test_name TEXT NOT NULL,
  score_hundredths INTEGER NOT NULL,
  max_score_hundredths INTEGER NOT NULL,
  weak_topic TEXT NOT NULL DEFAULT '',
  taken_on TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE quiz_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  score INTEGER NOT NULL,
  total INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE quiz_attempt_answers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  attempt_id INTEGER NOT NULL REFERENCES quiz_attempts(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  selected_index INTEGER NOT NULL,
  correct INTEGER NOT NULL DEFAULT 0,
  topic TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX exam_scores_student_id_idx ON exam_scores(student_id);
--> statement-breakpoint
CREATE INDEX quiz_attempts_student_id_idx ON quiz_attempts(student_id);
--> statement-breakpoint
CREATE INDEX quiz_attempt_answers_attempt_id_idx ON quiz_attempt_answers(attempt_id);