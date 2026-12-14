-- Khảo sát năng lực đầu vào 2 bước (Alpha 14/12/2026).
-- Hồ sơ học sinh nằm trong bảng students (không có bảng student_profiles
-- riêng trong hệ này) nên ALTER trực tiếp bảng students, không rebuild.
ALTER TABLE students ADD COLUMN recent_math_score REAL;
ALTER TABLE students ADD COLUMN recent_math_score_label TEXT NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN academic_tier TEXT NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN strong_domains_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE students ADD COLUMN weak_domains_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE students ADD COLUMN intake_completed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE students ADD COLUMN intake_ai_note TEXT NOT NULL DEFAULT '';
