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

export interface FeedbackActorScope {
  isOwner: boolean;
  teacherId: number;
}

/**
 * K6-3: Điều kiện SQL lọc phạm vi `student_feedback_reports` cho Giáo viên ngoài
 * (`isOwner === false && teacherId > 0`):
 *  - Học sinh thuộc lớp học / khóa học do giáo viên đó quản lý (`class_memberships` approved
 *    hoặc `course_enrollments` vào khóa `courses.owner_id = teacherId`, hoặc `students.owner_id = teacherId`), HOẶC
 *  - Góp ý gắn trực tiếp vào câu hỏi ngân hàng / câu đề thư viện / video có `owner_id = teacherId`.
 * Chủ sở hữu (`isOwner === true`) trả `null` (toàn quyền).
 */
export function buildTeacherFeedbackScopeSql(
  actor: FeedbackActorScope,
  tableAlias = "student_feedback_reports",
): string | null {
  if (actor.isOwner) return null;
  const tid = Math.trunc(Number(actor.teacherId));
  if (!Number.isFinite(tid) || tid <= 0) {
    return "1 = 0";
  }
  const a = tableAlias;
  return `(
    EXISTS (
      SELECT 1 FROM class_memberships cm
      INNER JOIN courses c ON c.id = cm.course_id
      WHERE cm.student_id = ${a}.student_id
        AND cm.status = 'approved'
        AND c.owner_id = ${tid}
    )
    OR EXISTS (
      SELECT 1 FROM course_enrollments ce
      INNER JOIN courses c ON c.id = ce.course_id
      WHERE ce.student_id = ${a}.student_id
        AND c.owner_id = ${tid}
    )
    OR EXISTS (
      SELECT 1 FROM students s_own
      WHERE s_own.id = ${a}.student_id
        AND s_own.owner_id = ${tid}
    )
    OR (${a}.target_kind = 'bank_question' AND ${a}.target_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM bank_questions bq WHERE bq.id = ${a}.target_id AND bq.owner_id = ${tid}
    ))
    OR (${a}.target_kind = 'library_question' AND ${a}.target_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM library_exam_questions leq
      INNER JOIN library_exams le ON le.id = leq.exam_id
      WHERE leq.id = ${a}.target_id AND le.owner_id = ${tid}
    ))
    OR (${a}.target_kind = 'solution_video' AND ${a}.target_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM solution_videos sv WHERE sv.id = ${a}.target_id AND sv.owner_id = ${tid}
    ))
  )`;
}

export function canActorAccessFeedbackReportSql(
  db: FeedbackSqliteDb,
  actor: FeedbackActorScope,
  reportId: number,
): { exists: boolean; allowed: boolean } {
  ensureFeedbackAndSchoolExamsSchema(db);
  const rid = Math.trunc(Number(reportId));
  if (!Number.isFinite(rid) || rid <= 0) return { exists: false, allowed: false };
  const existsRows = db.all<{ id: number }>(
    sql.raw(`SELECT id FROM student_feedback_reports WHERE id = ${rid} LIMIT 1`),
  );
  if (existsRows.length === 0) return { exists: false, allowed: false };
  if (actor.isOwner) return { exists: true, allowed: true };
  const scopeSql = buildTeacherFeedbackScopeSql(actor, "student_feedback_reports");
  if (!scopeSql) return { exists: true, allowed: true };
  const allowedRows = db.all<{ id: number }>(
    sql.raw(`SELECT id FROM student_feedback_reports WHERE id = ${rid} AND ${scopeSql} LIMIT 1`),
  );
  return { exists: true, allowed: allowedRows.length > 0 };
}

export function buildTeacherVideoCommentScopeSql(
  actor: FeedbackActorScope,
  tableAlias = "video_comments",
): string | null {
  if (actor.isOwner) return null;
  const tid = Math.trunc(Number(actor.teacherId));
  if (!Number.isFinite(tid) || tid <= 0) {
    return "1 = 0";
  }
  const a = tableAlias;
  return `(
    (${a}.author_role = 'teacher' AND ${a}.author_id = ${tid})
    OR (${a}.target_kind = 'solution_video' AND EXISTS (
      SELECT 1 FROM solution_videos sv WHERE sv.id = ${a}.target_id AND sv.owner_id = ${tid}
    ))
    OR (${a}.author_role = 'student' AND (
      EXISTS (
        SELECT 1 FROM class_memberships cm
        INNER JOIN courses c ON c.id = cm.course_id
        WHERE cm.student_id = ${a}.author_id
          AND cm.status = 'approved'
          AND c.owner_id = ${tid}
      )
      OR EXISTS (
        SELECT 1 FROM course_enrollments ce
        INNER JOIN courses c ON c.id = ce.course_id
        WHERE ce.student_id = ${a}.author_id
          AND c.owner_id = ${tid}
      )
      OR EXISTS (
        SELECT 1 FROM students s_own
        WHERE s_own.id = ${a}.author_id
          AND s_own.owner_id = ${tid}
      )
    ))
  )`;
}

export function canActorManageVideoCommentSql(
  db: FeedbackSqliteDb,
  actor: FeedbackActorScope,
  commentId: number,
): boolean {
  if (actor.isOwner) return true;
  const cid = Math.trunc(Number(commentId));
  if (!Number.isFinite(cid) || cid <= 0) return false;
  const scopeSql = buildTeacherVideoCommentScopeSql(actor, "video_comments");
  if (!scopeSql) return true;
  const rows = db.all<{ id: number }>(
    sql.raw(`SELECT id FROM video_comments WHERE id = ${cid} AND ${scopeSql} LIMIT 1`),
  );
  return rows.length > 0;
}
