#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
sync_130_lesson_study_assets.py
Đồng bộ idempotent toàn bộ 130 bài giảng Toán 10-11-12 KNTT (79 bài cốt lõi + 24 ôn tập chương + 27 chuyên đề)
gồm thanh mốc phân cảnh sceneTimeline tiếng Việt, link Phiếu PDF 1 trang A4, keyFormulasTex và mã Casio
vào bảng lesson_study_assets của SQLite production (/srv/hoc-toan/server/data/app.db hoặc /srv/hoc-toan/app.db).

Chạy thử (dry-run):
  python3 scripts/sync_130_lesson_study_assets.py --db /srv/hoc-toan/server/data/app.db --dry-run
Áp dụng thật:
  python3 scripts/sync_130_lesson_study_assets.py --db /srv/hoc-toan/server/data/app.db --apply
"""
import argparse
import json
import sqlite3
import sys
import time
from pathlib import Path

DEFAULT_MANIFEST = Path(__file__).resolve().parent.parent / "web/data/kntt_130_lesson_study_manifest.json"
FALLBACK_MANIFEST = Path(__file__).resolve().parent.parent / "data/kntt_130_lesson_study_manifest.json"

BANNED_TOKENS = ("\\sum", "∑", "Σ", "xoay ngang")


def check_clean(text: str, ctx: str) -> None:
    low = text.lower()
    for tok in BANNED_TOKENS:
        if tok == "xoay ngang":
            if tok in low:
                raise ValueError(f"Vi phạm quy chuẩn '{tok}' tại {ctx}")
        elif tok in text:
            raise ValueError(f"Vi phạm quy chuẩn ký hiệu Sigma '{tok}' tại {ctx}")


def ensure_tables(cur: sqlite3.Cursor) -> None:
    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS lesson_study_assets (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          bank_lesson_id INTEGER,
          lesson_code TEXT UNIQUE NOT NULL,
          knowledge_node_code TEXT NOT NULL DEFAULT '',
          slug TEXT NOT NULL DEFAULT '',
          grade_label TEXT NOT NULL DEFAULT '',
          grade_number INTEGER NOT NULL DEFAULT 12,
          chapter_number INTEGER,
          chapter_title TEXT NOT NULL DEFAULT '',
          lesson_title TEXT NOT NULL DEFAULT '',
          display_title TEXT NOT NULL DEFAULT '',
          sgk_pages TEXT NOT NULL DEFAULT '',
          category TEXT NOT NULL DEFAULT 'core',
          is_elective_chuyen_de INTEGER NOT NULL DEFAULT 0,
          summary TEXT NOT NULL DEFAULT '',
          video_url TEXT NOT NULL DEFAULT '',
          video_drive_url TEXT NOT NULL DEFAULT '',
          duration_sec REAL NOT NULL DEFAULT 0,
          scene_timeline_json TEXT NOT NULL DEFAULT '[]',
          pdf_file_name TEXT NOT NULL DEFAULT '',
          pdf_local_url TEXT NOT NULL DEFAULT '',
          pdf_drive_url TEXT NOT NULL DEFAULT '',
          key_formulas_json TEXT NOT NULL DEFAULT '[]',
          casio_skill_codes_json TEXT NOT NULL DEFAULT '[]',
          prerequisite_codes_json TEXT NOT NULL DEFAULT '[]',
          updated_at INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS idx_lesson_study_assets_bank_lesson
          ON lesson_study_assets(bank_lesson_id);
        CREATE INDEX IF NOT EXISTS idx_lesson_study_assets_grade_title
          ON lesson_study_assets(grade_label, lesson_title);

        CREATE TABLE IF NOT EXISTS student_lesson_step_progress (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          student_key TEXT NOT NULL,
          course_id INTEGER NOT NULL DEFAULT 0,
          lesson_id INTEGER NOT NULL DEFAULT 0,
          bank_lesson_id INTEGER NOT NULL DEFAULT 0,
          tier TEXT NOT NULL DEFAULT 'sgk',
          last_video_sec REAL NOT NULL DEFAULT 0,
          max_video_pct INTEGER NOT NULL DEFAULT 0,
          video_completed INTEGER NOT NULL DEFAULT 0,
          pdf_opened INTEGER NOT NULL DEFAULT 0,
          quick_check_score INTEGER NOT NULL DEFAULT 0,
          quick_check_total INTEGER NOT NULL DEFAULT 0,
          quick_check_passed INTEGER NOT NULL DEFAULT 0,
          quick_check_answers_json TEXT NOT NULL DEFAULT '{}',
          exercise_attempts_json TEXT NOT NULL DEFAULT '{}',
          exercises_solved_count INTEGER NOT NULL DEFAULT 0,
          exercises_total_count INTEGER NOT NULL DEFAULT 0,
          twin_solved_count INTEGER NOT NULL DEFAULT 0,
          mastery_pct INTEGER NOT NULL DEFAULT 0,
          lesson_completed INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL DEFAULT 0,
          UNIQUE(student_key, course_id, lesson_id, tier)
        );
        CREATE INDEX IF NOT EXISTS idx_student_lesson_step_lookup
          ON student_lesson_step_progress(student_key, course_id, tier);
        """
    )


def sync_manifest(db_path: Path, manifest_path: Path, apply_changes: bool) -> dict:
    raw = manifest_path.read_text(encoding="utf-8")
    check_clean(raw, str(manifest_path))
    manifest = json.loads(raw)
    lessons = manifest.get("lessons") or []

    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()

    ensure_tables(cur)

    has_bank_lessons = (
        cur.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='bank_lessons'"
        ).fetchone()
        is not None
    )
    bank_rows = (
        cur.execute("SELECT id, grade, chapter, title FROM bank_lessons").fetchall()
        if has_bank_lessons
        else []
    )

    now_ms = int(time.time() * 1000)
    matched_bank_count = 0
    upserted = 0
    total_scenes = 0

    for item in lessons:
        matched_id = item.get("existingBankLessonId")
        if has_bank_lessons:
            exact = next(
                (
                    r["id"]
                    for r in bank_rows
                    if str(r["grade"]) == str(item["gradeLabel"])
                    and str(r["title"]).strip().lower()
                    == str(item["bankLessonTitle"]).strip().lower()
                ),
                None,
            )
            if exact is not None:
                matched_id = int(exact)
            elif matched_id is not None:
                exists_by_id = any(int(r["id"]) == int(matched_id) for r in bank_rows)
                if not exists_by_id:
                    matched_id = None

        if matched_id is not None:
            matched_bank_count += 1

        scenes = item.get("sceneTimeline") or []
        total_scenes += len(scenes)

        cur.execute(
            """
            INSERT INTO lesson_study_assets (
              bank_lesson_id, lesson_code, knowledge_node_code, slug,
              grade_label, grade_number, chapter_number, chapter_title,
              lesson_title, display_title, sgk_pages, category,
              is_elective_chuyen_de, summary, video_url, video_drive_url,
              duration_sec, scene_timeline_json, pdf_file_name, pdf_local_url,
              pdf_drive_url, key_formulas_json, casio_skill_codes_json,
              prerequisite_codes_json, updated_at
            ) VALUES (
              ?, ?, ?, ?,
              ?, ?, ?, ?,
              ?, ?, ?, ?,
              ?, ?, ?, ?,
              ?, ?, ?, ?,
              ?, ?, ?,
              ?, ?
            )
            ON CONFLICT(lesson_code) DO UPDATE SET
              bank_lesson_id = COALESCE(excluded.bank_lesson_id, lesson_study_assets.bank_lesson_id),
              knowledge_node_code = excluded.knowledge_node_code,
              slug = excluded.slug,
              grade_label = excluded.grade_label,
              grade_number = excluded.grade_number,
              chapter_number = excluded.chapter_number,
              chapter_title = excluded.chapter_title,
              lesson_title = excluded.lesson_title,
              display_title = excluded.display_title,
              sgk_pages = excluded.sgk_pages,
              category = excluded.category,
              is_elective_chuyen_de = excluded.is_elective_chuyen_de,
              summary = excluded.summary,
              video_url = excluded.video_url,
              video_drive_url = excluded.video_drive_url,
              duration_sec = excluded.duration_sec,
              scene_timeline_json = excluded.scene_timeline_json,
              pdf_file_name = excluded.pdf_file_name,
              pdf_local_url = excluded.pdf_local_url,
              pdf_drive_url = excluded.pdf_drive_url,
              key_formulas_json = excluded.key_formulas_json,
              casio_skill_codes_json = excluded.casio_skill_codes_json,
              prerequisite_codes_json = excluded.prerequisite_codes_json,
              updated_at = excluded.updated_at
            """,
            (
                matched_id,
                str(item["lessonCode"]),
                str(item.get("canonicalKnowledgeNodeCode") or ""),
                str(item.get("slug") or ""),
                str(item.get("gradeLabel") or f"Lớp {item.get('gradeNumber', 12)}"),
                int(item.get("gradeNumber") or 12),
                item.get("chapterNumber"),
                str(item.get("chapterTitle") or ""),
                str(item.get("bankLessonTitle") or ""),
                str(item.get("displayTitle") or ""),
                str(item.get("sgkPages") or ""),
                str(item.get("category") or "core"),
                1 if item.get("isElectiveChuyenDe") else 0,
                str(item.get("summary") or ""),
                str(item.get("videoUrl") or ""),
                str(item.get("videoDriveViewUrl") or ""),
                float(item.get("durationSec") or 0.0),
                json.dumps(scenes, ensure_ascii=False),
                str(item.get("pdfFileName") or ""),
                str(item.get("pdfLocalUrl") or ""),
                str(item.get("pdfDriveUrl") or ""),
                json.dumps(item.get("keyFormulasTex") or [], ensure_ascii=False),
                json.dumps(item.get("relatedCasioSkillCodes") or [], ensure_ascii=False),
                json.dumps(item.get("prerequisiteNodeCodes") or [], ensure_ascii=False),
                now_ms,
            ),
        )
        upserted += 1

    if apply_changes:
        conn.commit()
    else:
        conn.rollback()
    conn.close()

    return {
        "mode": "APPLIED" if apply_changes else "DRY_RUN",
        "upsertedLessons": upserted,
        "totalScenes": total_scenes,
        "matchedBankLessons": matched_bank_count,
        "hasBankLessonsTable": has_bank_lessons,
    }


def main() -> None:
    ap = argparse.ArgumentParser(description="Đồng bộ 130 bài học KNTT vào lesson_study_assets")
    ap.add_argument("--db", required=True, help="Đường dẫn tới app.db")
    ap.add_argument("--manifest", default="", help="Đường dẫn tới kntt_130_lesson_study_manifest.json")
    ap.add_argument("--apply", action="store_true", help="Ghi thật vào SQLite (mặc định dry-run nếu bỏ qua)")
    ap.add_argument("--dry-run", action="store_true", help="Chỉ kiểm thử transaction rồi rollback")
    args = ap.parse_args()

    manifest_path = (
        Path(args.manifest)
        if args.manifest
        else (DEFAULT_MANIFEST if DEFAULT_MANIFEST.exists() else FALLBACK_MANIFEST)
    )
    if not manifest_path.exists():
        print(f"ERROR: Không tìm thấy manifest tại {manifest_path}", file=sys.stderr)
        sys.exit(1)

    db_path = Path(args.db)
    if not db_path.exists():
        print(f"ERROR: Không tìm thấy CSDL tại {db_path}", file=sys.stderr)
        sys.exit(1)

    apply_flag = bool(args.apply and not args.dry_run)
    report = sync_manifest(db_path, manifest_path, apply_flag)
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
