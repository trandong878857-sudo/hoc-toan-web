-- Migration 0058: lõi hệ học tập thích ứng (adaptive learning).
-- Sáu bảng mới, chỉ CREATE TABLE / CREATE INDEX, không rebuild bảng cũ
-- (tránh bẫy RENAME + khóa ngoại của migration 0038/0039):
--   knowledge_nodes          cây kiến thức (code duy nhất, cha-con)
--   knowledge_prerequisites  cạnh tiên quyết giữa các nút kiến thức
--   question_adaptive_meta   siêu dữ liệu thích ứng của từng câu hỏi
--                            (ngân hàng / thư viện / bài học), cache 1 lần
--   student_attempt_events   nhật ký từng lượt làm câu (nguồn sự thật
--                            cho BKT/IRT/item-health/xuất dữ liệu ẩn danh)
--   student_skill_mastery    trạng thái BKT + quên lãng theo (học sinh,
--                            mã kiến thức)
--   socratic_sessions        phiên hỏi ngược Socratic (tối đa 4 lượt)
-- question_source/question_id là khóa đa hình (bank|library|lesson)
-- nên không đặt FK; student_id đặt FK cascade để xóa tài khoản học
-- sinh là sạch dữ liệu thích ứng của em đó.
CREATE TABLE `knowledge_nodes` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `code` TEXT NOT NULL,
  `title` TEXT NOT NULL,
  `grade` TEXT NOT NULL DEFAULT '',
  `chapter` TEXT NOT NULL DEFAULT '',
  `formula_summary_tex` TEXT NOT NULL DEFAULT '',
  `parent_id` INTEGER REFERENCES `knowledge_nodes`(`id`) ON DELETE SET NULL,
  `position` INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE UNIQUE INDEX `knowledge_nodes_code_unique` ON `knowledge_nodes` (`code`);
--> statement-breakpoint
CREATE INDEX `knowledge_nodes_parent_idx` ON `knowledge_nodes` (`parent_id`, `position`);
--> statement-breakpoint
CREATE TABLE `knowledge_prerequisites` (
  `node_id` INTEGER NOT NULL REFERENCES `knowledge_nodes`(`id`) ON DELETE CASCADE,
  `prerequisite_node_id` INTEGER NOT NULL REFERENCES `knowledge_nodes`(`id`) ON DELETE CASCADE,
  `weight` REAL NOT NULL DEFAULT 1,
  PRIMARY KEY (`node_id`, `prerequisite_node_id`)
);
--> statement-breakpoint
CREATE TABLE `question_adaptive_meta` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `question_source` TEXT NOT NULL,
  `question_id` INTEGER NOT NULL,
  `knowledge_codes_json` TEXT NOT NULL DEFAULT '[]',
  `difficulty_level` INTEGER NOT NULL DEFAULT 2,
  `irt_a` REAL,
  `irt_b` REAL,
  `irt_c` REAL,
  `distractor_reasons_json` TEXT NOT NULL DEFAULT '[]',
  `expected_time_ms` INTEGER NOT NULL DEFAULT 60000,
  `health_status` TEXT NOT NULL DEFAULT 'ok',
  `health_reason` TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE UNIQUE INDEX `question_adaptive_meta_source_question_unique` ON `question_adaptive_meta` (`question_source`, `question_id`);
--> statement-breakpoint
CREATE INDEX `question_adaptive_meta_health_idx` ON `question_adaptive_meta` (`health_status`, `difficulty_level`);
--> statement-breakpoint
CREATE TABLE `student_attempt_events` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `student_id` INTEGER NOT NULL REFERENCES `students`(`id`) ON DELETE CASCADE,
  `source_type` TEXT NOT NULL,
  `question_source` TEXT NOT NULL,
  `question_id` INTEGER NOT NULL,
  `knowledge_code` TEXT NOT NULL DEFAULT '',
  `selected_option` TEXT,
  `is_correct` INTEGER NOT NULL DEFAULT 0,
  `time_spent_ms` INTEGER NOT NULL DEFAULT 0,
  `answer_changes` INTEGER NOT NULL DEFAULT 0,
  `hints_used` INTEGER NOT NULL DEFAULT 0,
  `is_rapid_guess` INTEGER NOT NULL DEFAULT 0,
  `created_at` INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX `student_attempt_events_student_idx` ON `student_attempt_events` (`student_id`, `created_at`);
--> statement-breakpoint
CREATE INDEX `student_attempt_events_question_idx` ON `student_attempt_events` (`question_source`, `question_id`);
--> statement-breakpoint
CREATE INDEX `student_attempt_events_knowledge_idx` ON `student_attempt_events` (`knowledge_code`, `created_at`);
--> statement-breakpoint
CREATE TABLE `student_skill_mastery` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `student_id` INTEGER NOT NULL REFERENCES `students`(`id`) ON DELETE CASCADE,
  `knowledge_code` TEXT NOT NULL,
  `p_mastery` REAL NOT NULL DEFAULT 0.1,
  `p_init` REAL NOT NULL DEFAULT 0.1,
  `p_transit` REAL NOT NULL DEFAULT 0.15,
  `p_slip` REAL NOT NULL DEFAULT 0.1,
  `p_guess` REAL NOT NULL DEFAULT 0.2,
  `half_life_days` REAL NOT NULL DEFAULT 7,
  `last_practiced_at` INTEGER,
  `streak_correct` INTEGER NOT NULL DEFAULT 0,
  `streak_wrong` INTEGER NOT NULL DEFAULT 0,
  `updated_at` INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `student_skill_mastery_student_code_unique` ON `student_skill_mastery` (`student_id`, `knowledge_code`);
--> statement-breakpoint
CREATE TABLE `socratic_sessions` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `student_id` INTEGER NOT NULL REFERENCES `students`(`id`) ON DELETE CASCADE,
  `question_source` TEXT NOT NULL,
  `question_id` INTEGER NOT NULL,
  `selected_option` TEXT,
  `messages_json` TEXT NOT NULL DEFAULT '[]',
  `resolved` INTEGER NOT NULL DEFAULT 0,
  `created_at` INTEGER NOT NULL,
  `updated_at` INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX `socratic_sessions_student_idx` ON `socratic_sessions` (`student_id`, `updated_at`);
