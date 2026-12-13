ALTER TABLE teacher_work_log ADD COLUMN teacher_id integer NOT NULL DEFAULT 0;
CREATE INDEX teacher_work_log_teacher_idx ON teacher_work_log (teacher_id, created_at);
