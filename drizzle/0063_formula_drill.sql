-- Khảo công thức 90 giây 3 tầng (17/12/2026): thẻ công thức, mastery
-- Ebbinghaus theo học sinh và chế độ cổng khảo trước giờ làm đề.
-- Migration additive, khớp ensureFormulaSchema lúc khởi động.
CREATE TABLE IF NOT EXISTS formula_cards (
  id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  slug text NOT NULL,
  knowledge_code text NOT NULL,
  grade text NOT NULL,
  tier text NOT NULL,
  source_book text NOT NULL,
  title text NOT NULL,
  formula_tex text NOT NULL,
  tip_tex text NOT NULL,
  quiz_prompt_tex text NOT NULL,
  quiz_options_json text NOT NULL,
  correct_index integer DEFAULT 0 NOT NULL,
  updated_at integer NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS formula_cards_slug_unique ON formula_cards (slug);
CREATE INDEX IF NOT EXISTS formula_cards_knowledge_code_idx ON formula_cards (knowledge_code);
CREATE TABLE IF NOT EXISTS student_formula_mastery (
  id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  student_id integer NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  card_slug text NOT NULL,
  p_mastery real DEFAULT 0.2 NOT NULL,
  half_life_days real DEFAULT 7 NOT NULL,
  last_practiced_at integer,
  streak_correct integer DEFAULT 0 NOT NULL,
  streak_wrong integer DEFAULT 0 NOT NULL,
  updated_at integer NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS student_formula_mastery_student_slug_unique ON student_formula_mastery (student_id, card_slug);
ALTER TABLE exam_share_links ADD COLUMN formula_gate_mode text DEFAULT 'recommended' NOT NULL;
