-- V4.1 Admin 1-to-1 CMS columns (scene timeline, key formulas, free preview flag, admin_customized lock)
ALTER TABLE course_v4_chapters ADD COLUMN admin_customized INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE lesson_v4_blueprints ADD COLUMN scene_timeline_json TEXT NOT NULL DEFAULT '[]';
--> statement-breakpoint
ALTER TABLE lesson_v4_blueprints ADD COLUMN key_formulas_tex_json TEXT NOT NULL DEFAULT '[]';
--> statement-breakpoint
ALTER TABLE lesson_v4_blueprints ADD COLUMN is_free_preview INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE lesson_v4_blueprints ADD COLUMN admin_customized INTEGER NOT NULL DEFAULT 0;
