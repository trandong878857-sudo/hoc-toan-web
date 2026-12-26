-- v10.4-W2 Data Normalization, Reversible Course Archive, Library Relabel Audit & Feedback Index
CREATE TABLE IF NOT EXISTS course_archive_audit_w2 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id INTEGER NOT NULL UNIQUE,
  prev_status TEXT NOT NULL,
  prev_storefront_shelf TEXT NOT NULL,
  title TEXT NOT NULL,
  price_vnd INTEGER NOT NULL,
  reason TEXT NOT NULL,
  raw_course_json TEXT NOT NULL,
  archived_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS w2_library_exam_relabel_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  exam_id INTEGER NOT NULL,
  prev_title TEXT NOT NULL,
  new_title TEXT NOT NULL,
  prev_exam_type TEXT NOT NULL,
  new_exam_type TEXT NOT NULL,
  prev_inferred_grade TEXT,
  new_inferred_grade TEXT,
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS w2_course22_unlinked_semester_exams_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id INTEGER NOT NULL,
  slot_number INTEGER NOT NULL,
  variant_role TEXT NOT NULL,
  library_exam_id INTEGER,
  generated_exam_id INTEGER,
  share_link_id INTEGER,
  title_override TEXT NOT NULL DEFAULT '',
  exam_title TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL,
  unlinked_at INTEGER NOT NULL
);
--> statement-breakpoint
ALTER TABLE library_exams ADD COLUMN showcase_pinned INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_v104_w2_feedback_cat_created ON student_feedback_reports(category, status, created_at DESC);
