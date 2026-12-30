-- V4.0 classroom schema parity for runtime ensureClassroomV4SchemaAndSeed
CREATE TABLE IF NOT EXISTS course_v4_chapters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      chapter_code TEXT UNIQUE NOT NULL,
      position INTEGER NOT NULL DEFAULT 1,
      stage_label TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      is_elective_chuyen_de INTEGER NOT NULL DEFAULT 0,
      always_enabled_for_graduation INTEGER NOT NULL DEFAULT 0,
      formula_topic_codes_json TEXT NOT NULL DEFAULT '[]',
      weekly_day_pattern TEXT NOT NULL DEFAULT '',
      updated_at INTEGER NOT NULL DEFAULT 0
    );
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_course_v4_chapters_course
      ON course_v4_chapters(course_id, position);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS lesson_v4_blueprints (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      lesson_id INTEGER NOT NULL DEFAULT 0,
      lesson_code TEXT UNIQUE NOT NULL,
      chapter_code TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 1,
      title TEXT NOT NULL,
      tier1_sgk_summary TEXT NOT NULL DEFAULT '',
      is_elective_chuyen_de INTEGER NOT NULL DEFAULT 0,
      dang_list_json TEXT NOT NULL DEFAULT '[]',
      mandatory_pack_json TEXT NOT NULL DEFAULT '[]',
      extra_filter_tags_json TEXT NOT NULL DEFAULT '[]',
      scaffold_essay_templates_json TEXT NOT NULL DEFAULT '[]',
      formula_card_codes_json TEXT NOT NULL DEFAULT '[]',
      video_url TEXT NOT NULL DEFAULT '',
      pdf_one_page_url TEXT NOT NULL DEFAULT '',
      casio_skill_codes_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'published',
      updated_at INTEGER NOT NULL DEFAULT 0
    );
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_lesson_v4_blueprints_course
      ON lesson_v4_blueprints(course_id, position);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS course_v4_pacing_stations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      station_code TEXT UNIQUE NOT NULL,
      week_number INTEGER NOT NULL DEFAULT 1,
      session_index INTEGER NOT NULL DEFAULT 1,
      station_kind TEXT NOT NULL DEFAULT 'lesson',
      domain_tag TEXT NOT NULL DEFAULT 'algebra',
      title TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL DEFAULT 45,
      target_lesson_code TEXT NOT NULL DEFAULT '',
      mandatory INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL DEFAULT 0
    );
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_course_v4_pacing_course
      ON course_v4_pacing_stations(course_id, week_number, session_index);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS formula_handbook_v4_cards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      topic_code TEXT UNIQUE NOT NULL,
      topic_number INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      grade_scope TEXT NOT NULL DEFAULT '',
      chapter_tags_json TEXT NOT NULL DEFAULT '[]',
      formulas_tex_json TEXT NOT NULL DEFAULT '[]',
      casio_tip_tex TEXT NOT NULL DEFAULT '',
      fast_trick_note TEXT NOT NULL DEFAULT '',
      is_kntt_verified INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL DEFAULT 0
    );
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS student_course_v4_prefs (
      student_key TEXT NOT NULL,
      course_id INTEGER NOT NULL,
      include_chuyen_de INTEGER NOT NULL DEFAULT 1,
      current_week INTEGER NOT NULL DEFAULT 1,
      completed_sessions INTEGER NOT NULL DEFAULT 0,
      expected_sessions INTEGER NOT NULL DEFAULT 3,
      updated_at INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (student_key, course_id)
    );
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS student_essay_step_attempts_v4 (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_key TEXT NOT NULL,
      course_id INTEGER NOT NULL DEFAULT 0,
      lesson_id INTEGER NOT NULL DEFAULT 0,
      template_code TEXT NOT NULL,
      seed INTEGER NOT NULL DEFAULT 1,
      step1_passed INTEGER NOT NULL DEFAULT 0,
      step2_passed INTEGER NOT NULL DEFAULT 0,
      step3_passed INTEGER NOT NULL DEFAULT 0,
      completed INTEGER NOT NULL DEFAULT 0,
      attempts_count INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL DEFAULT 0,
      UNIQUE(student_key, course_id, lesson_id, template_code, seed)
    );
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS question_error_reports_v4 (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER,
      student_email TEXT NOT NULL DEFAULT '',
      course_id INTEGER NOT NULL DEFAULT 0,
      lesson_id INTEGER NOT NULL DEFAULT 0,
      question_id INTEGER NOT NULL DEFAULT 0,
      question_code TEXT NOT NULL DEFAULT '',
      question_source TEXT NOT NULL DEFAULT 'lesson_pack',
      reason_code TEXT NOT NULL DEFAULT 'wrong_answer',
      note TEXT NOT NULL DEFAULT '',
      prompt_snapshot_tex TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      admin_reply TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL DEFAULT 0,
      resolved_at INTEGER NOT NULL DEFAULT 0
    );
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_question_error_reports_status
      ON question_error_reports_v4(status, created_at DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS course_v4_meta (
      course_id INTEGER PRIMARY KEY,
      canonical_key TEXT UNIQUE NOT NULL,
      summary_four_lines_json TEXT NOT NULL DEFAULT '[]',
      ai_scan_monthly_quota INTEGER NOT NULL DEFAULT 15,
      weekly_schedule_label TEXT NOT NULL DEFAULT '',
      default_include_chuyen_de INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL DEFAULT 0
    );;
