#!/usr/bin/env python3
"""
scripts/seed_digital_sat_exam_config.py
Đăng ký idempotent cấu hình Phòng thi thích ứng 2 Module Digital SAT Math (Bluebook + Desmos)
từ tệp <MA_DE>-meta.json vào bảng digital_sat_exam_configs trên SQLite (app.db).
An toàn tuyệt đối cho WAL mode, tự động sao lưu nóng trước khi ghi nếu chỉ định --backup-dir.
"""

import argparse
import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path


def ensure_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS digital_sat_exam_configs (
          exam_id INTEGER PRIMARY KEY,
          exam_code TEXT NOT NULL UNIQUE,
          routing_threshold INTEGER NOT NULL DEFAULT 14,
          module_duration_sec INTEGER NOT NULL DEFAULT 2100,
          m1_section_label TEXT NOT NULL DEFAULT 'I',
          m2_easy_section_label TEXT NOT NULL DEFAULT 'II',
          m2_hard_section_label TEXT NOT NULL DEFAULT 'III',
          question_extras_json TEXT NOT NULL DEFAULT '{}',
          is_active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS digital_sat_attempts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL,
          exam_id INTEGER NOT NULL,
          status TEXT NOT NULL DEFAULT 'IN_MODULE_1',
          routed_module2 TEXT DEFAULT NULL,
          module1_started_at INTEGER NOT NULL,
          module1_deadline_at INTEGER NOT NULL,
          module1_submitted_at INTEGER DEFAULT NULL,
          module2_started_at INTEGER DEFAULT NULL,
          module2_deadline_at INTEGER DEFAULT NULL,
          module2_submitted_at INTEGER DEFAULT NULL,
          module1_draft_json TEXT NOT NULL DEFAULT '{}',
          module2_draft_json TEXT NOT NULL DEFAULT '{}',
          module1_correct INTEGER DEFAULT 0,
          module2_correct INTEGER DEFAULT 0,
          scaled_score INTEGER DEFAULT NULL,
          domain_stats_json TEXT NOT NULL DEFAULT '{}',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE INDEX IF NOT EXISTS idx_dsat_attempts_user_exam
          ON digital_sat_attempts(user_id, exam_id, status);
        """
    )


def hot_backup_sqlite(src_db: Path, backup_dir: Path) -> Path:
    backup_dir.mkdir(parents=True, exist_ok=True)
    ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    dst_db = backup_dir / f"app_pre_dsat_{ts}.db"
    with sqlite3.connect(str(src_db)) as src_conn, sqlite3.connect(str(dst_db)) as dst_conn:
        src_conn.backup(dst_conn)
    return dst_db


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed Digital SAT adaptive config into app.db")
    parser.add_argument("--db", required=True, help="Đường dẫn tới tệp SQLite app.db")
    parser.add_argument("--meta", required=True, help="Đường dẫn tới tệp <MA_DE>-meta.json")
    parser.add_argument("--exam-id", type=int, default=None, help="exam_id trong library_exams (tự dò theo tiêu đề nếu bỏ trống)")
    parser.add_argument("--routing-threshold", type=int, default=14, help="Số câu đúng tối thiểu ở Module 1 để vào Module 2B Khó (mặc định 14/22)")
    parser.add_argument("--module-duration-sec", type=int, default=2100, help="Thời lượng mỗi Module tính bằng giây (mặc định 2100 = 35 phút)")
    parser.add_argument("--backup-dir", default=None, help="Thư mục lưu bản sao lưu nóng trước khi cập nhật")
    args = parser.parse_args()

    db_path = Path(args.db).resolve()
    meta_path = Path(args.meta).resolve()
    if not db_path.exists():
        raise SystemExit(f"Không tìm thấy tệp cơ sở dữ liệu: {db_path}")
    if not meta_path.exists():
        raise SystemExit(f"Không tìm thấy tệp meta: {meta_path}")

    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    exam_code = str(meta.get("exam") or meta_path.stem.replace("-meta", "")).strip()
    exam_title = str(meta.get("examTitle") or exam_code).strip()

    if args.backup_dir:
        bk = hot_backup_sqlite(db_path, Path(args.backup_dir))
        print(f"[BACKUP] Đã tạo bản sao lưu nóng SQLite tại: {bk}")

    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    try:
        ensure_schema(conn)

        exam_id = args.exam_id
        if exam_id is None:
            row = conn.execute(
                """
                SELECT id, title FROM library_exams
                WHERE title LIKE ? OR title LIKE ?
                ORDER BY id DESC LIMIT 1
                """,
                (f"%{exam_code}%", f"%{exam_title[:40]}%"),
            ).fetchone()
            if not row:
                raise SystemExit(
                    f"Chưa tìm thấy đề '{exam_code}' trong bảng library_exams. Hãy nạp đề qua ht.mjs trước hoặc truyền --exam-id."
                )
            exam_id = int(row["id"])

        extras_map = {}
        for q in meta.get("questions", []):
            sec = str(q.get("section", "I")).replace("PHẦN", "").strip()
            num = int(q.get("number", 1))
            key = f"{sec}:{num}"
            extras_map[key] = {
                "satDomain": q.get("satDomain", ""),
                "satModule": q.get("satModule", ""),
                "sprAcceptedForms": q.get("sprAcceptedForms", []),
                "desmosExpressions": q.get("desmosExpressions", []),
                "desmosTipVi": q.get("desmosTipVi", ""),
                "trapNotes": q.get("trapNotes", ""),
                "formulaSummaryTex": q.get("formulaSummaryTex", ""),
                "expectedTimeSec": q.get("expectedTimeSec", 95),
            }

        with conn:
            conn.execute(
                """
                INSERT INTO digital_sat_exam_configs (
                  exam_id,
                  exam_code,
                  routing_threshold,
                  module_duration_sec,
                  m1_section_label,
                  m2_easy_section_label,
                  m2_hard_section_label,
                  question_extras_json,
                  is_active,
                  updated_at
                ) VALUES (?, ?, ?, ?, 'I', 'II', 'III', ?, 1, datetime('now'))
                ON CONFLICT(exam_id) DO UPDATE SET
                  exam_code = excluded.exam_code,
                  routing_threshold = excluded.routing_threshold,
                  module_duration_sec = excluded.module_duration_sec,
                  question_extras_json = excluded.question_extras_json,
                  is_active = 1,
                  updated_at = datetime('now')
                """,
                (
                    exam_id,
                    exam_code,
                    args.routing_threshold,
                    args.module_duration_sec,
                    json.dumps(extras_map, ensure_ascii=False),
                ),
            )

        print(
            f"[OK] Đã đăng ký cấu hình Digital SAT Bluebook cho exam_id={exam_id} "
            f"(mã {exam_code}, {len(extras_map)} câu, ngưỡng rẽ nhánh Hard >= {args.routing_threshold}/22)."
        )
    finally:
        conn.close()


if __name__ == "__main__":
    main()
