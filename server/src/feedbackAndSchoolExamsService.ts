import { sql } from "drizzle-orm";

export type FeedbackSqliteDb = {
  run: (query: ReturnType<typeof sql.raw>) => unknown;
  all: <T = Record<string, unknown>>(query: ReturnType<typeof sql.raw>) => T[];
};

const ensuredDbs = new WeakSet<object>();

export function normalizeSchoolScheduleKey(raw: string): string {
  return String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .replace(/\b(truong|thpt|chuyen|tp\.?|tinh)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function ensureFeedbackAndSchoolExamsSchema(db: FeedbackSqliteDb): void {
  if (ensuredDbs.has(db as unknown as object)) return;
  try {
    db.run(sql.raw(`
      CREATE TABLE IF NOT EXISTS student_feedback_reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        category TEXT NOT NULL DEFAULT 'other',
        target_kind TEXT NOT NULL DEFAULT 'app',
        target_id INTEGER,
        page_url TEXT NOT NULL DEFAULT '',
        message TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open',
        admin_note TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        resolved_at INTEGER
      )
    `));
    db.run(sql.raw(`
      CREATE INDEX IF NOT EXISTS student_feedback_status_idx
      ON student_feedback_reports (status, created_at)
    `));
    db.run(sql.raw(`
      CREATE INDEX IF NOT EXISTS student_feedback_student_idx
      ON student_feedback_reports (student_id, created_at)
    `));
    db.run(sql.raw(`
      CREATE INDEX IF NOT EXISTS idx_v104_w2_feedback_cat_created
      ON student_feedback_reports (category, status, created_at DESC)
    `));
    db.run(sql.raw(`
      CREATE TABLE IF NOT EXISTS school_exam_schedules (
        id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
        school_name TEXT NOT NULL,
        school_key TEXT NOT NULL,
        grade TEXT NOT NULL DEFAULT 'all',
        exam_kind TEXT NOT NULL,
        exam_date TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        updated_at INTEGER NOT NULL
      )
    `));
    db.run(sql.raw(`
      CREATE INDEX IF NOT EXISTS school_exam_schedules_key_idx
      ON school_exam_schedules (school_key, exam_kind)
    `));
    const cols = db.all<{ name: string }>(sql.raw("PRAGMA table_info(students)"));
    if (cols.length > 0 && !cols.some((c: { name: string }) => c.name === "exam_date_confirmed_term")) {
      db.run(sql.raw("ALTER TABLE students ADD COLUMN exam_date_confirmed_term TEXT NOT NULL DEFAULT ''"));
    }
    ensuredDbs.add(db as unknown as object);
  } catch {
    // Bỏ qua nếu bảng students chưa tồn tại trong fixture tối giản.
  }
}

export interface SchoolExamScheduleRow {
  id: number;
  schoolName: string;
  schoolKey: string;
  grade: "all" | "10" | "11" | "12";
  examKind: "GK1" | "HK1" | "GK2" | "HK2";
  examDate: string;
  note: string;
  updatedAt: number;
}

export function listSchoolExamSchedulesRaw(db: FeedbackSqliteDb): SchoolExamScheduleRow[] {
  ensureFeedbackAndSchoolExamsSchema(db);
  const rows = db.all<{
    id: number;
    school_name: string;
    school_key: string;
    grade: string;
    exam_kind: string;
    exam_date: string;
    note: string;
    updated_at: number;
  }>(sql.raw(`
    SELECT id, school_name, school_key, grade, exam_kind, exam_date, note, updated_at
    FROM school_exam_schedules
    ORDER BY exam_date ASC, id DESC
  `));
  return rows.map((r: {
    id: number;
    school_name: string;
    school_key: string;
    grade: string;
    exam_kind: string;
    exam_date: string;
    note: string;
    updated_at: number;
  }) => ({
    id: Number(r.id),
    schoolName: String(r.school_name ?? ""),
    schoolKey: String(r.school_key ?? ""),
    grade: (r.grade === "10" || r.grade === "11" || r.grade === "12" ? r.grade : "all"),
    examKind: (r.exam_kind === "GK1" || r.exam_kind === "HK1" || r.exam_kind === "GK2" ? r.exam_kind : "HK2"),
    examDate: String(r.exam_date ?? ""),
    note: String(r.note ?? ""),
    updatedAt: Number(r.updated_at ?? 0),
  }));
}

export function findMatchingSchoolExamSchedule(
  db: FeedbackSqliteDb,
  schoolName: string,
  grade: "10" | "11" | "12",
  examKind: "GK1" | "HK1" | "GK2" | "HK2",
): SchoolExamScheduleRow | null {
  const stuKey = normalizeSchoolScheduleKey(schoolName);
  if (!stuKey) return null;
  const all = listSchoolExamSchedulesRaw(db).filter((item) => item.examKind === examKind);
  const matches = all.filter((item) => {
    if (!item.schoolKey) return false;
    return stuKey === item.schoolKey || stuKey.includes(item.schoolKey) || item.schoolKey.includes(stuKey);
  });
  return (
    matches.find((item) => item.grade === grade) ??
    matches.find((item) => item.grade === "all") ??
    null
  );
}
