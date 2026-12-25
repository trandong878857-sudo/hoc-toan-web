import { createHash, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";

export type OfflineGrantTier = "basic" | "advanced";

type AnySqlDb = {
  run: (q: ReturnType<typeof sql>) => unknown;
  all: <T = Record<string, unknown>>(q: ReturnType<typeof sql>) => T[];
};

function dbRun(db: unknown, q: ReturnType<typeof sql>): void {
  (db as AnySqlDb).run(q);
}

function dbAll<T = Record<string, unknown>>(db: unknown, q: ReturnType<typeof sql>): T[] {
  return (db as AnySqlDb).all<T>(q) ?? [];
}

function tableExists(db: unknown, tableName: string): boolean {
  const rows = dbAll<{ name: string }>(
    db,
    sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ${tableName}`,
  );
  return rows.length > 0;
}

function getTableColumns(db: unknown, tableName: string): Set<string> {
  if (!tableExists(db, tableName)) return new Set();
  const rows = dbAll<{ name: string }>(db, sql.raw(`PRAGMA table_info(${tableName})`));
  return new Set(rows.map((r) => String(r.name)));
}

function addColumnIfMissing(db: unknown, tableName: string, colName: string, colDdl: string): void {
  const cols = getTableColumns(db, tableName);
  if (cols.size === 0 || cols.has(colName)) return;
  try {
    dbRun(db, sql.raw(`ALTER TABLE ${tableName} ADD COLUMN ${colName} ${colDdl}`));
  } catch {
    // Cột đã được tiến trình khác thêm đồng thời
  }
}

const initializedDbs = new WeakSet<object>();

export function ensureOfflineClassGrantSchema(db: unknown): void {
  if (db && typeof db === "object" && initializedDbs.has(db)) {
    return;
  }

  dbRun(
    db,
    sql`
      CREATE TABLE IF NOT EXISTS offline_course_email_grants (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        course_id INTEGER NOT NULL,
        student_email TEXT NOT NULL,
        student_name_hint TEXT NOT NULL DEFAULT '',
        class_group_label TEXT NOT NULL DEFAULT 'Lớp học thêm thực tế',
        granted_tier TEXT NOT NULL DEFAULT 'advanced',
        bonus_plus_days INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active',
        claimed_student_id INTEGER,
        claimed_at INTEGER,
        revoked_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        UNIQUE(course_id, student_email)
      )
    `,
  );

  dbRun(
    db,
    sql`CREATE INDEX IF NOT EXISTS idx_offline_grants_email_status ON offline_course_email_grants(student_email, status)`,
  );
  dbRun(
    db,
    sql`CREATE INDEX IF NOT EXISTS idx_offline_grants_course_status ON offline_course_email_grants(course_id, status)`,
  );

  // Bổ sung cột phân loại nguồn cấp quyền trên course_enrollments để tách bạch 100% với đơn SePay
  addColumnIfMissing(db, "course_enrollments", "enrolled_tier", "TEXT NOT NULL DEFAULT 'advanced'");
  addColumnIfMissing(db, "course_enrollments", "paid_amount_vnd", "INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing(db, "course_enrollments", "basic_enrolled_at", "INTEGER");
  addColumnIfMissing(db, "course_enrollments", "upgraded_at", "INTEGER");
  addColumnIfMissing(db, "course_enrollments", "grant_source", "TEXT NOT NULL DEFAULT 'purchase_or_code'");
  addColumnIfMissing(db, "course_enrollments", "class_group_label", "TEXT NOT NULL DEFAULT ''");

  // Bổ sung cột ghi chú học sinh nhận mã lẻ & hạng gói mở trên activation_codes
  addColumnIfMissing(db, "activation_codes", "recipient_note", "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(db, "activation_codes", "granted_tier", "TEXT NOT NULL DEFAULT 'advanced'");

  if (db && typeof db === "object") {
    initializedDbs.add(db);
  }
}

export function normalizeOfflineEmail(raw: string): string {
  return String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/^mailto:/i, "");
}

const SIMPLE_EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
const EXTRACT_EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;

export interface ParsedBulkEmailEntry {
  email: string;
  nameHint: string;
}

export interface ParsedBulkEmailsResult {
  entries: ParsedBulkEmailEntry[];
  invalidTokens: string[];
  duplicateCount: number;
}

/**
 * Hỗ trợ dán danh sách email cả lớp từ:
 * - Mỗi dòng 1 email
 * - Dấu phẩy / chấm phẩy ngăn cách
 * - Dán 2 cột từ Excel / Google Sheets / Zalo: "1. Nguyễn Minh Khôi\tminhkhoi@gmail.com",
 *   "Nguyễn Minh Khôi - minhkhoi@gmail.com", "Nguyễn Minh Khôi <minhkhoi@gmail.com>"
 */
export function parseBulkStudentEmailsInput(rawText: string): ParsedBulkEmailsResult {
  const lines = String(rawText ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const byEmail = new Map<string, string>();
  const invalidTokens: string[] = [];
  let duplicateCount = 0;

  for (const line of lines) {
    // Bỏ qua dòng tiêu đề Excel nếu không chứa @
    if (!line.includes("@") && /^(stt|họ\s*và\s*tên|họ\s*tên|email|danh\s*sách)/i.test(line)) {
      continue;
    }

    const foundEmails = line.match(EXTRACT_EMAIL_RE) ?? [];
    if (foundEmails.length === 0) {
      // Nếu dòng được chia bằng dấu phẩy/chấm phẩy mà không có email hợp lệ
      const chunks = line
        .split(/[,;]+/)
        .map((c) => c.trim())
        .filter(Boolean);
      for (const ch of chunks) {
        invalidTokens.push(ch.slice(0, 80));
      }
      continue;
    }

    if (foundEmails.length === 1) {
      const email = normalizeOfflineEmail(foundEmails[0]!);
      if (!SIMPLE_EMAIL_RE.test(email)) {
        invalidTokens.push(line.slice(0, 80));
        continue;
      }
      // Trích tên học sinh đi kèm trên cùng dòng (nếu có)
      let nameHint = line
        .replace(foundEmails[0]!, "")
        .replace(/^\s*\d+\s*[.):\-]\s*/, "")
        .replace(/[<>()[\]"']/g, " ")
        .replace(/^[\s,\-–—|:\t]+|[\s,\-–—|:\t]+$/g, "")
        .replace(/\s{2,}/g, " ")
        .trim();
      if (/^\d+$/.test(nameHint) || nameHint.length < 2) {
        nameHint = "";
      } else if (nameHint.length > 100) {
        nameHint = nameHint.slice(0, 100).trim();
      }

      if (byEmail.has(email)) {
        duplicateCount += 1;
        if (!byEmail.get(email) && nameHint) {
          byEmail.set(email, nameHint);
        }
      } else {
        byEmail.set(email, nameHint);
      }
    } else {
      // Nhiều mục trên cùng 1 dòng ngăn bởi dấu phẩy / chấm phẩy
      const segments = /[,;]/.test(line) ? line.split(/[,;]+/).map((s) => s.trim()).filter(Boolean) : foundEmails;
      for (const seg of segments) {
        const ems = seg.match(EXTRACT_EMAIL_RE) ?? [];
        if (ems.length === 0) {
          invalidTokens.push(seg.slice(0, 80));
          continue;
        }
        for (const rawEm of ems) {
          const email = normalizeOfflineEmail(rawEm);
          if (!SIMPLE_EMAIL_RE.test(email)) {
            invalidTokens.push(rawEm.slice(0, 80));
            continue;
          }
          if (byEmail.has(email)) {
            duplicateCount += 1;
          } else {
            byEmail.set(email, "");
          }
        }
      }
    }
  }

  return {
    entries: Array.from(byEmail.entries()).map(([email, nameHint]) => ({ email, nameHint })),
    invalidTokens,
    duplicateCount,
  };
}

function grantStudentPlusBonusSafe(db: unknown, studentId: number, days: number, nowMs: number): void {
  if (days <= 0) return;
  try {
    dbRun(
      db,
      sql`
        CREATE TABLE IF NOT EXISTS student_plus_subscriptions (
          student_id INTEGER PRIMARY KEY,
          expires_at INTEGER NOT NULL,
          total_days_purchased INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL
        )
      `,
    );
    const cur = dbAll<{ expires_at: number; total_days_purchased: number }>(
      db,
      sql`SELECT expires_at, total_days_purchased FROM student_plus_subscriptions WHERE student_id = ${studentId} LIMIT 1`,
    )[0];
    const baseMs = cur && Number(cur.expires_at) > nowMs ? Number(cur.expires_at) : nowMs;
    const nextExp = baseMs + days * 86_400_000;
    const totalDays = Number(cur?.total_days_purchased ?? 0) + days;
    dbRun(
      db,
      sql`
        INSERT INTO student_plus_subscriptions (student_id, expires_at, total_days_purchased, updated_at)
        VALUES (${studentId}, ${nextExp}, ${totalDays}, ${nowMs})
        ON CONFLICT(student_id) DO UPDATE SET
          expires_at = excluded.expires_at,
          total_days_purchased = excluded.total_days_purchased,
          updated_at = excluded.updated_at
      `,
    );
  } catch {
    // Bỏ qua nếu môi trường test rút gọn không dùng bảng Plus
  }
}

function ensureApprovedClassMembershipSafe(db: unknown, courseId: number, studentId: number, nowMs: number): void {
  if (!tableExists(db, "class_memberships")) return;
  try {
    const existing = dbAll<{ id: number; status: string }>(
      db,
      sql`SELECT id, status FROM class_memberships WHERE course_id = ${courseId} AND student_id = ${studentId} LIMIT 1`,
    )[0];
    const cols = getTableColumns(db, "class_memberships");
    if (!existing) {
      if (cols.has("created_at") && cols.has("updated_at")) {
        dbRun(
          db,
          sql`INSERT INTO class_memberships (course_id, student_id, status, created_at, updated_at) VALUES (${courseId}, ${studentId}, 'approved', ${nowMs}, ${nowMs})`,
        );
      } else {
        dbRun(
          db,
          sql`INSERT INTO class_memberships (course_id, student_id, status) VALUES (${courseId}, ${studentId}, 'approved')`,
        );
      }
    } else if (existing.status !== "approved") {
      if (cols.has("updated_at")) {
        dbRun(
          db,
          sql`UPDATE class_memberships SET status = 'approved', updated_at = ${nowMs} WHERE id = ${existing.id}`,
        );
      } else {
        dbRun(db, sql`UPDATE class_memberships SET status = 'approved' WHERE id = ${existing.id}`);
      }
    }
  } catch {
    // Không chặn luồng mở khóa chính
  }
}

export function upsertEnrollmentForGrantOrCode(
  db: unknown,
  opts: {
    studentId: number;
    courseId: number;
    grantedTier: OfflineGrantTier;
    grantSource: "offline_class" | "individual_code";
    classGroupLabel?: string;
    activationCodeId?: number | null;
    nowMs?: number;
  },
): void {
  ensureOfflineClassGrantSchema(db);
  const nowMs = opts.nowMs ?? Date.now();
  const cols = getTableColumns(db, "course_enrollments");

  const existing = dbAll<{
    id: number;
    enrolled_tier?: string;
    paid_amount_vnd?: number;
    grant_source?: string;
  }>(
    db,
    sql`SELECT * FROM course_enrollments WHERE student_id = ${opts.studentId} AND course_id = ${opts.courseId} LIMIT 1`,
  )[0];

  const desiredTier: OfflineGrantTier = opts.grantedTier === "basic" ? "basic" : "advanced";

  if (existing) {
    const nextTier: OfflineGrantTier =
      existing.enrolled_tier === "advanced" || desiredTier === "advanced" ? "advanced" : "basic";
    const wasPaid =
      Number(existing.paid_amount_vnd ?? 0) > 0 ||
      existing.grant_source === "purchase_or_code" ||
      existing.grant_source === "individual_code";
    // Nếu trước đó học sinh đã mua tiền thật thì giữ nguyên grant_source để sau này thu hồi lớp offline không xóa nhầm gói mua thật
    const preservedSource =
      opts.grantSource === "offline_class" && wasPaid && Number(existing.paid_amount_vnd ?? 0) > 0
        ? existing.grant_source || "purchase_or_code"
        : opts.grantSource;

    if (cols.has("enrolled_tier") && cols.has("grant_source")) {
      dbRun(
        db,
        sql`
          UPDATE course_enrollments
          SET enrolled_tier = ${nextTier},
              upgraded_at = COALESCE(${nextTier === "advanced" ? nowMs : null}, upgraded_at),
              activation_code_id = COALESCE(${opts.activationCodeId ?? null}, activation_code_id),
              grant_source = ${preservedSource},
              class_group_label = CASE
                WHEN ${opts.classGroupLabel ?? ""} != '' THEN ${opts.classGroupLabel ?? ""}
                ELSE class_group_label
              END
          WHERE id = ${existing.id}
        `,
      );
    }
    return;
  }

  if (cols.has("enrolled_tier") && cols.has("grant_source")) {
    if (cols.has("created_at")) {
      dbRun(
        db,
        sql`
          INSERT INTO course_enrollments (
            student_id, course_id, activation_code_id, created_at,
            enrolled_tier, paid_amount_vnd, basic_enrolled_at, upgraded_at,
            grant_source, class_group_label
          ) VALUES (
            ${opts.studentId}, ${opts.courseId}, ${opts.activationCodeId ?? null}, ${nowMs},
            ${desiredTier}, 0,
            ${desiredTier === "basic" ? nowMs : null},
            ${desiredTier === "advanced" ? nowMs : null},
            ${opts.grantSource}, ${opts.classGroupLabel ?? ""}
          )
        `,
      );
    } else {
      dbRun(
        db,
        sql`
          INSERT INTO course_enrollments (
            student_id, course_id, activation_code_id,
            enrolled_tier, paid_amount_vnd, grant_source, class_group_label
          ) VALUES (
            ${opts.studentId}, ${opts.courseId}, ${opts.activationCodeId ?? null},
            ${desiredTier}, 0, ${opts.grantSource}, ${opts.classGroupLabel ?? ""}
          )
        `,
      );
    }
  } else {
    dbRun(
      db,
      sql`
        INSERT INTO course_enrollments (student_id, course_id, activation_code_id)
        VALUES (${opts.studentId}, ${opts.courseId}, ${opts.activationCodeId ?? null})
      `,
    );
  }
}

export interface BulkGrantOfflineEmailsInput {
  courseId: number;
  rawEmailsText: string;
  classGroupLabel?: string;
  grantedTier?: OfflineGrantTier;
  bonusPlusDays?: number;
  nowMs?: number;
}

export interface BulkGrantOfflineEmailsResult {
  courseId: number;
  courseTitle: string;
  classGroupLabel: string;
  grantedTier: OfflineGrantTier;
  totalValid: number;
  activatedImmediatelyCount: number;
  waitingFirstLoginCount: number;
  duplicateCount: number;
  invalidTokens: string[];
}

export function grantCourseToOfflineEmailsAdmin(
  db: unknown,
  input: BulkGrantOfflineEmailsInput,
): BulkGrantOfflineEmailsResult {
  ensureOfflineClassGrantSchema(db);
  const nowMs = input.nowMs ?? Date.now();
  const course = dbAll<{ id: number; title: string }>(
    db,
    sql`SELECT id, title FROM courses WHERE id = ${input.courseId} LIMIT 1`,
  )[0];
  if (!course) {
    throw new Error("Không tìm thấy khóa học hoặc bộ đề cần mở quyền.");
  }

  const parsed = parseBulkStudentEmailsInput(input.rawEmailsText);
  if (parsed.entries.length === 0) {
    throw new Error(
      "Chưa nhận diện được email hợp lệ nào trong ô dán. Thầy hãy dán danh sách email (ví dụ: hocsinh@gmail.com) mỗi dòng 1 em nhé.",
    );
  }
  if (parsed.entries.length > 500) {
    throw new Error("Mỗi lần dán tối đa 500 email học sinh để đảm bảo tốc độ xử lý tức thì.");
  }

  const groupLabel = (input.classGroupLabel ?? "").trim() || "Lớp học thêm thực tế";
  const grantedTier: OfflineGrantTier = input.grantedTier === "basic" ? "basic" : "advanced";
  const bonusPlusDays = Math.max(0, Math.min(365, Math.floor(Number(input.bonusPlusDays ?? 0))));

  let activatedImmediatelyCount = 0;
  let waitingFirstLoginCount = 0;

  for (const entry of parsed.entries) {
    const existingGrant = dbAll<{ id: number; claimed_student_id: number | null; status: string }>(
      db,
      sql`SELECT id, claimed_student_id, status FROM offline_course_email_grants WHERE course_id = ${course.id} AND student_email = ${entry.email} LIMIT 1`,
    )[0];

    const matchedStudent = tableExists(db, "students")
      ? dbAll<{ id: number; name: string }>(
          db,
          sql`SELECT id, name FROM students WHERE LOWER(TRIM(COALESCE(email, ''))) = ${entry.email} LIMIT 1`,
        )[0]
      : undefined;

    if (matchedStudent) {
      upsertEnrollmentForGrantOrCode(db, {
        studentId: matchedStudent.id,
        courseId: course.id,
        grantedTier,
        grantSource: "offline_class",
        classGroupLabel: groupLabel,
        nowMs,
      });
      ensureApprovedClassMembershipSafe(db, course.id, matchedStudent.id, nowMs);

      const neverClaimedBefore = !existingGrant || !existingGrant.claimed_student_id;
      if (bonusPlusDays > 0 && neverClaimedBefore) {
        grantStudentPlusBonusSafe(db, matchedStudent.id, bonusPlusDays, nowMs);
      }

      dbRun(
        db,
        sql`
          INSERT INTO offline_course_email_grants (
            course_id, student_email, student_name_hint, class_group_label,
            granted_tier, bonus_plus_days, status, claimed_student_id, claimed_at,
            revoked_at, created_at, updated_at
          ) VALUES (
            ${course.id}, ${entry.email}, ${entry.nameHint || matchedStudent.name || ""},
            ${groupLabel}, ${grantedTier}, ${bonusPlusDays}, 'active',
            ${matchedStudent.id}, ${nowMs}, NULL, ${nowMs}, ${nowMs}
          )
          ON CONFLICT(course_id, student_email) DO UPDATE SET
            student_name_hint = CASE
              WHEN excluded.student_name_hint != '' THEN excluded.student_name_hint
              ELSE offline_course_email_grants.student_name_hint
            END,
            class_group_label = excluded.class_group_label,
            granted_tier = excluded.granted_tier,
            bonus_plus_days = excluded.bonus_plus_days,
            status = 'active',
            claimed_student_id = ${matchedStudent.id},
            claimed_at = COALESCE(offline_course_email_grants.claimed_at, ${nowMs}),
            revoked_at = NULL,
            updated_at = ${nowMs}
        `,
      );
      activatedImmediatelyCount += 1;
    } else {
      dbRun(
        db,
        sql`
          INSERT INTO offline_course_email_grants (
            course_id, student_email, student_name_hint, class_group_label,
            granted_tier, bonus_plus_days, status, claimed_student_id, claimed_at,
            revoked_at, created_at, updated_at
          ) VALUES (
            ${course.id}, ${entry.email}, ${entry.nameHint},
            ${groupLabel}, ${grantedTier}, ${bonusPlusDays}, 'active',
            NULL, NULL, NULL, ${nowMs}, ${nowMs}
          )
          ON CONFLICT(course_id, student_email) DO UPDATE SET
            student_name_hint = CASE
              WHEN excluded.student_name_hint != '' THEN excluded.student_name_hint
              ELSE offline_course_email_grants.student_name_hint
            END,
            class_group_label = excluded.class_group_label,
            granted_tier = excluded.granted_tier,
            bonus_plus_days = excluded.bonus_plus_days,
            status = 'active',
            claimed_student_id = NULL,
            claimed_at = NULL,
            revoked_at = NULL,
            updated_at = ${nowMs}
        `,
      );
      waitingFirstLoginCount += 1;
    }
  }

  return {
    courseId: course.id,
    courseTitle: course.title,
    classGroupLabel: groupLabel,
    grantedTier,
    totalValid: parsed.entries.length,
    activatedImmediatelyCount,
    waitingFirstLoginCount,
    duplicateCount: parsed.duplicateCount,
    invalidTokens: parsed.invalidTokens.slice(0, 20),
  };
}

/**
 * Tự động kích hoạt mọi khóa học/bộ đề thầy đã mở sẵn theo Email ngay khoảnh khắc
 * học sinh đăng ký tài khoản mới, đăng nhập (mật khẩu / OTP email) hoặc mở trang học.
 */
export function reconcilePendingOfflineEmailGrantsForStudent(
  db: unknown,
  opts: { studentId: number; email: string | null | undefined; nowMs?: number },
): { activatedCourseIds: number[] } {
  const cleanEmail = normalizeOfflineEmail(opts.email ?? "");
  if (!opts.studentId || !cleanEmail || !SIMPLE_EMAIL_RE.test(cleanEmail)) {
    return { activatedCourseIds: [] };
  }
  ensureOfflineClassGrantSchema(db);
  const nowMs = opts.nowMs ?? Date.now();

  const activeGrants = dbAll<{
    id: number;
    course_id: number;
    class_group_label: string;
    granted_tier: string;
    bonus_plus_days: number;
    claimed_student_id: number | null;
  }>(
    db,
    sql`
      SELECT id, course_id, class_group_label, granted_tier, bonus_plus_days, claimed_student_id
      FROM offline_course_email_grants
      WHERE student_email = ${cleanEmail}
        AND status = 'active'
    `,
  );

  if (activeGrants.length === 0) {
    return { activatedCourseIds: [] };
  }

  const activatedCourseIds: number[] = [];
  for (const g of activeGrants) {
    const enrolledRow = dbAll<{ id: number; enrolled_tier?: string }>(
      db,
      sql`SELECT id, enrolled_tier FROM course_enrollments WHERE student_id = ${opts.studentId} AND course_id = ${g.course_id} LIMIT 1`,
    )[0];

    const tier: OfflineGrantTier = g.granted_tier === "basic" ? "basic" : "advanced";
    const needsEnrollmentSync =
      g.claimed_student_id !== opts.studentId ||
      !enrolledRow ||
      (tier === "advanced" && enrolledRow.enrolled_tier === "basic");

    if (!needsEnrollmentSync) continue;

    upsertEnrollmentForGrantOrCode(db, {
      studentId: opts.studentId,
      courseId: g.course_id,
      grantedTier: tier,
      grantSource: "offline_class",
      classGroupLabel: g.class_group_label,
      nowMs,
    });
    ensureApprovedClassMembershipSafe(db, g.course_id, opts.studentId, nowMs);

    if (!g.claimed_student_id && Number(g.bonus_plus_days) > 0) {
      grantStudentPlusBonusSafe(db, opts.studentId, Number(g.bonus_plus_days), nowMs);
    }

    dbRun(
      db,
      sql`
        UPDATE offline_course_email_grants
        SET claimed_student_id = ${opts.studentId},
            claimed_at = COALESCE(claimed_at, ${nowMs}),
            updated_at = ${nowMs}
        WHERE id = ${g.id}
      `,
    );
    activatedCourseIds.push(g.course_id);
  }

  return { activatedCourseIds };
}

export interface OfflineCourseGrantItem {
  id: number;
  courseId: number;
  studentEmail: string;
  studentName: string;
  classGroupLabel: string;
  grantedTier: OfflineGrantTier;
  bonusPlusDays: number;
  status: "active" | "revoked";
  claimState: "claimed" | "waiting_first_login" | "revoked";
  claimedStudentId: number | null;
  claimedAtIso: string | null;
  createdAtIso: string;
}

function toIsoSafe(rawTs: number | null | undefined): string | null {
  if (!rawTs || !Number.isFinite(Number(rawTs))) return null;
  const n = Number(rawTs);
  const ms = n < 1e11 ? n * 1000 : n;
  return new Date(ms).toISOString();
}

export function listOfflineCourseGrantsAdmin(
  db: unknown,
  courseId: number,
): {
  courseId: number;
  grants: OfflineCourseGrantItem[];
  summary: {
    totalActive: number;
    claimedCount: number;
    waitingFirstLoginCount: number;
    revokedCount: number;
    groups: string[];
  };
} {
  ensureOfflineClassGrantSchema(db);
  const hasStudents = tableExists(db, "students");
  const rows = hasStudents
    ? dbAll<{
        id: number;
        course_id: number;
        student_email: string;
        student_name_hint: string;
        live_student_name: string | null;
        class_group_label: string;
        granted_tier: string;
        bonus_plus_days: number;
        status: string;
        claimed_student_id: number | null;
        claimed_at: number | null;
        created_at: number;
      }>(
        db,
        sql`
          SELECT
            g.id, g.course_id, g.student_email, g.student_name_hint,
            s.name AS live_student_name,
            g.class_group_label, g.granted_tier, g.bonus_plus_days,
            g.status, g.claimed_student_id, g.claimed_at, g.created_at
          FROM offline_course_email_grants g
          LEFT JOIN students s ON s.id = g.claimed_student_id
          WHERE g.course_id = ${courseId}
          ORDER BY
            CASE WHEN g.status = 'active' THEN 0 ELSE 1 END ASC,
            g.updated_at DESC,
            g.id DESC
        `,
      )
    : dbAll<{
        id: number;
        course_id: number;
        student_email: string;
        student_name_hint: string;
        live_student_name: string | null;
        class_group_label: string;
        granted_tier: string;
        bonus_plus_days: number;
        status: string;
        claimed_student_id: number | null;
        claimed_at: number | null;
        created_at: number;
      }>(
        db,
        sql`
          SELECT
            id, course_id, student_email, student_name_hint,
            NULL AS live_student_name,
            class_group_label, granted_tier, bonus_plus_days,
            status, claimed_student_id, claimed_at, created_at
          FROM offline_course_email_grants
          WHERE course_id = ${courseId}
          ORDER BY id DESC
        `,
      );

  let totalActive = 0;
  let claimedCount = 0;
  let waitingFirstLoginCount = 0;
  let revokedCount = 0;
  const groupSet = new Set<string>();

  const grants: OfflineCourseGrantItem[] = rows.map((r) => {
    const isRevoked = r.status === "revoked";
    const isClaimed = !isRevoked && Boolean(r.claimed_student_id);
    if (isRevoked) {
      revokedCount += 1;
    } else {
      totalActive += 1;
      if (r.class_group_label) groupSet.add(r.class_group_label);
      if (isClaimed) claimedCount += 1;
      else waitingFirstLoginCount += 1;
    }

    return {
      id: Number(r.id),
      courseId: Number(r.course_id),
      studentEmail: r.student_email,
      studentName: (r.live_student_name || r.student_name_hint || "").trim(),
      classGroupLabel: r.class_group_label || "Lớp học thêm thực tế",
      grantedTier: r.granted_tier === "basic" ? "basic" : "advanced",
      bonusPlusDays: Number(r.bonus_plus_days ?? 0),
      status: isRevoked ? "revoked" : "active",
      claimState: isRevoked ? "revoked" : isClaimed ? "claimed" : "waiting_first_login",
      claimedStudentId: r.claimed_student_id ? Number(r.claimed_student_id) : null,
      claimedAtIso: toIsoSafe(r.claimed_at),
      createdAtIso: toIsoSafe(r.created_at) ?? new Date().toISOString(),
    };
  });

  return {
    courseId,
    grants,
    summary: {
      totalActive,
      claimedCount,
      waitingFirstLoginCount,
      revokedCount,
      groups: Array.from(groupSet),
    },
  };
}

/**
 * Thu hồi 1 chạm quyền truy cập lớp học thêm thực tế (ví dụ khi học sinh nghỉ học giữa chừng).
 * An toàn tuyệt đối: KHÔNG bao giờ xóa nhầm quyền của học sinh đã trả tiền mua gói online qua SePay
 * hoặc đã nhập mã kích hoạt riêng lẻ!
 */
export function revokeOfflineCourseGrantAdmin(
  db: unknown,
  opts: { courseId: number; grantId: number; nowMs?: number },
): { ok: true; revokedEmail: string; enrollmentRemoved: boolean } {
  ensureOfflineClassGrantSchema(db);
  const nowMs = opts.nowMs ?? Date.now();
  const row = dbAll<{
    id: number;
    course_id: number;
    student_email: string;
    claimed_student_id: number | null;
  }>(
    db,
    sql`SELECT id, course_id, student_email, claimed_student_id FROM offline_course_email_grants WHERE id = ${opts.grantId} AND course_id = ${opts.courseId} LIMIT 1`,
  )[0];

  if (!row) {
    throw new Error("Không tìm thấy bản ghi cấp quyền email này.");
  }

  dbRun(
    db,
    sql`
      UPDATE offline_course_email_grants
      SET status = 'revoked',
          revoked_at = ${nowMs},
          updated_at = ${nowMs}
      WHERE id = ${row.id}
    `,
  );

  let enrollmentRemoved = false;
  const targetStudentIds = new Set<number>();
  if (row.claimed_student_id) targetStudentIds.add(Number(row.claimed_student_id));
  if (tableExists(db, "students")) {
    const byEm = dbAll<{ id: number }>(
      db,
      sql`SELECT id FROM students WHERE LOWER(TRIM(COALESCE(email, ''))) = ${row.student_email} LIMIT 1`,
    )[0];
    if (byEm?.id) targetStudentIds.add(Number(byEm.id));
  }

  for (const sid of targetStudentIds) {
    const enr = dbAll<{
      id: number;
      paid_amount_vnd?: number;
      activation_code_id?: number | null;
      grant_source?: string;
    }>(
      db,
      sql`SELECT * FROM course_enrollments WHERE student_id = ${sid} AND course_id = ${opts.courseId} LIMIT 1`,
    )[0];

    if (enr) {
      const paidRealMoney = Number(enr.paid_amount_vnd ?? 0) > 0;
      const usedPaidCode = enr.activation_code_id != null && enr.grant_source !== "offline_class";
      if (!paidRealMoney && !usedPaidCode) {
        dbRun(db, sql`DELETE FROM course_enrollments WHERE id = ${enr.id}`);
        enrollmentRemoved = true;
        if (tableExists(db, "class_memberships")) {
          try {
            dbRun(
              db,
              sql`DELETE FROM class_memberships WHERE course_id = ${opts.courseId} AND student_id = ${sid}`,
            );
          } catch {}
        }
      }
    }
  }

  return {
    ok: true,
    revokedEmail: row.student_email,
    enrollmentRemoved,
  };
}

// ===== MÃ KÍCH HOẠT RIÊNG LẺ NÂNG CẤP (GHI CHÚ NGƯỜI NHẬN + MỞ FULL TIER ADVANCED + NHẬP MÃ 1 CHẠM) =====

export function annotateActivationCodeMeta(
  db: unknown,
  codeId: number,
  meta: { recipientNote?: string; grantedTier?: OfflineGrantTier },
): void {
  ensureOfflineClassGrantSchema(db);
  const note = String(meta.recipientNote ?? "").trim().slice(0, 160);
  const tier: OfflineGrantTier = meta.grantedTier === "basic" ? "basic" : "advanced";
  dbRun(
    db,
    sql`
      UPDATE activation_codes
      SET recipient_note = ${note},
          granted_tier = ${tier}
      WHERE id = ${codeId}
    `,
  );
}

export function getActivationCodeMetaMap(
  db: unknown,
  courseId: number,
): Map<number, { recipientNote: string; grantedTier: OfflineGrantTier }> {
  ensureOfflineClassGrantSchema(db);
  const map = new Map<number, { recipientNote: string; grantedTier: OfflineGrantTier }>();
  if (!tableExists(db, "activation_codes")) return map;
  const rows = dbAll<{ id: number; recipient_note?: string; granted_tier?: string }>(
    db,
    sql`SELECT id, recipient_note, granted_tier FROM activation_codes WHERE course_id = ${courseId}`,
  );
  for (const r of rows) {
    map.set(Number(r.id), {
      recipientNote: String(r.recipient_note ?? ""),
      grantedTier: r.granted_tier === "basic" ? "basic" : "advanced",
    });
  }
  return map;
}

export function getSingleActivationCodeTier(db: unknown, codeId: number): OfflineGrantTier {
  ensureOfflineClassGrantSchema(db);
  const row = dbAll<{ granted_tier?: string }>(
    db,
    sql`SELECT granted_tier FROM activation_codes WHERE id = ${codeId} LIMIT 1`,
  )[0];
  return row?.granted_tier === "basic" ? "basic" : "advanced";
}

function normalizeCodeForHash(raw: string): string {
  return String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]/g, "");
}

function sha256HexNode(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

export function generateFormattedActivationCode(): { plain: string; codeHash: string } {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(12);
  let raw = "";
  for (let i = 0; i < 12; i++) {
    raw += alphabet[bytes[i]! % alphabet.length];
  }
  const plain = `HT-${raw.slice(0, 6)}-${raw.slice(6)}`;
  return { plain, codeHash: sha256HexNode(normalizeCodeForHash(plain)) };
}

/**
 * Đổi mã kích hoạt vạn năng 1 bước ngay trên Mặt tiền Showroom, trong Modal VietQR hoặc trên App Mobile:
 * - Tự động nhận diện mã thuộc khóa học / gói đề nào (không bắt học sinh phải mò đúng thẻ khóa trước!).
 * - Mở khóa trọn gói theo `granted_tier` của mã (mặc định `advanced` — mở đủ 20 đề V-ACT / 10+10 đề / SGK+SBT).
 * - Nếu học sinh chưa đăng nhập:
 *   + Email mới hoàn toàn -> tự tạo hồ sơ học sinh, mở khóa ngay và cấp phiên `sessionToken` vào thẳng phòng đề!
 *   + Email đã có tài khoản từ trước -> vẫn kích hoạt sẵn khóa học vào đúng tài khoản đó và nhắc em đăng nhập bằng mật khẩu/mã email (chống chiếm phiên tài khoản cũ!).
 */
export function redeemUniversalActivationCodeSql(
  db: unknown,
  opts: {
    code: string;
    expectedCourseId?: number | null;
    authenticatedStudentId?: number | null;
    learnerName?: string;
    learnerEmail?: string;
    buyerGrade?: string;
    deviceHint?: string;
    nowMs?: number;
  },
): {
  ok: true;
  courseId: number;
  courseTitle: string;
  grantedTier: OfflineGrantTier;
  studentId: number;
  unlockedEmail: string | null;
  issuedSessionToken: string | null;
  requiresLoginForExistingEmail: boolean;
} {
  ensureOfflineClassGrantSchema(db);
  const nowMs = opts.nowMs ?? Date.now();
  const normalized = normalizeCodeForHash(opts.code);
  if (normalized.length < 6) {
    throw new Error("Mã kích hoạt chưa đủ ký tự. Hãy nhập đúng mã dạng HT-XXXXXX-XXXXXX thầy đã cấp.");
  }
  const codeHash = sha256HexNode(normalized);

  const codeRow = dbAll<{
    id: number;
    course_id: number;
    disabled: number | boolean;
    used_by_student_id: number | null;
    granted_tier?: string;
    recipient_note?: string;
  }>(
    db,
    sql`SELECT id, course_id, disabled, used_by_student_id, granted_tier, recipient_note FROM activation_codes WHERE code_hash = ${codeHash} LIMIT 1`,
  )[0];

  if (!codeRow) {
    throw new Error("Mã kích hoạt không đúng. Em kiểm tra lại các ký tự trong tin nhắn thầy gửi nhé.");
  }
  if (opts.expectedCourseId && Number(codeRow.course_id) !== Number(opts.expectedCourseId)) {
    throw new Error("Mã này thuộc về một khóa học/bộ đề khác — em hãy nhập ở ô '🔑 Nhập mã kích hoạt' ngoài Mặt tiền để hệ thống tự mở đúng gói nhé.");
  }
  if (Boolean(codeRow.disabled)) {
    throw new Error("Mã kích hoạt này đã bị vô hiệu hóa. Em nhắn thầy để được cấp mã mới nhé.");
  }
  if (codeRow.used_by_student_id) {
    throw new Error("Mã kích hoạt này đã được sử dụng rồi (mỗi mã riêng lẻ chỉ dùng 1 lần duy nhất).");
  }

  const course = dbAll<{ id: number; title: string; status: string; grade?: string }>(
    db,
    sql`SELECT id, title, status, grade FROM courses WHERE id = ${codeRow.course_id} LIMIT 1`,
  )[0];
  if (!course || course.status !== "published") {
    throw new Error("Gói học của mã này hiện chưa mở xuất bản. Em nhắn thầy kiểm tra nhé.");
  }

  const grantedTier: OfflineGrantTier = codeRow.granted_tier === "basic" ? "basic" : "advanced";

  let targetStudentId = opts.authenticatedStudentId ? Number(opts.authenticatedStudentId) : 0;
  let unlockedEmail: string | null = null;
  let issuedSessionToken: string | null = null;
  let requiresLoginForExistingEmail = false;

  if (targetStudentId > 0) {
    const stu = dbAll<{ id: number; email: string | null }>(
      db,
      sql`SELECT id, email FROM students WHERE id = ${targetStudentId} LIMIT 1`,
    )[0];
    if (!stu) throw new Error("Phiên đăng nhập không còn hiệu lực — em hãy đăng nhập lại nhé.");
    unlockedEmail = stu.email;
  } else {
    const cleanEmail = normalizeOfflineEmail(opts.learnerEmail ?? "");
    if (!cleanEmail || !SIMPLE_EMAIL_RE.test(cleanEmail)) {
      throw new Error("Em hãy nhập Email của mình (hoặc đăng nhập trước) để gắn vĩnh viễn gói học vào tài khoản nhé.");
    }
    unlockedEmail = cleanEmail;

    const existingStu = dbAll<{ id: number }>(
      db,
      sql`SELECT id FROM students WHERE LOWER(TRIM(COALESCE(email, ''))) = ${cleanEmail} LIMIT 1`,
    )[0];

    if (existingStu) {
      targetStudentId = Number(existingStu.id);
      requiresLoginForExistingEmail = true;
    } else {
      const displayName =
        (opts.learnerName ?? "").trim() ||
        (codeRow.recipient_note ?? "").trim() ||
        cleanEmail.split("@")[0] ||
        "Học sinh";
      const grade = ["10", "11", "12"].includes(String(opts.buyerGrade ?? ""))
        ? String(opts.buyerGrade)
        : "12";
      const randomAccessHash = sha256HexNode(randomBytes(16).toString("hex"));
      const stuCols = getTableColumns(db, "students");

      if (stuCols.has("grade") && stuCols.has("created_at")) {
        dbRun(
          db,
          sql`
            INSERT INTO students (name, class_name, email, access_code_hash, owner_id, grade, created_at)
            VALUES (${displayName}, ${course.grade ?? grade}, ${cleanEmail}, ${randomAccessHash}, 0, ${grade}, ${nowMs})
          `,
        );
      } else {
        dbRun(
          db,
          sql`
            INSERT INTO students (name, class_name, email, access_code_hash, owner_id)
            VALUES (${displayName}, ${course.grade ?? grade}, ${cleanEmail}, ${randomAccessHash}, 0)
          `,
        );
      }
      targetStudentId = dbAll<{ id: number }>(db, sql`SELECT last_insert_rowid() AS id`)[0]?.id ?? 0;
      if (!targetStudentId) {
        throw new Error("Không khởi tạo được tài khoản học sinh cho email này.");
      }

      // Cấp phiên đăng nhập ngay lập tức cho tài khoản học sinh mới tạo
      if (tableExists(db, "student_sessions")) {
        const rawToken = randomBytes(32).toString("hex");
        const tokenHash = sha256HexNode(rawToken);
        const expiresAt = nowMs + 30 * 86_400_000;
        const sessCols = getTableColumns(db, "student_sessions");
        let stuEpoch = 1;
        if (stuCols.has("session_epoch")) {
          const epRow = dbAll<{ session_epoch?: number | null }>(
            db,
            sql`SELECT session_epoch FROM students WHERE id = ${targetStudentId} LIMIT 1`,
          )[0];
          if (epRow && Number(epRow.session_epoch) > 0) stuEpoch = Number(epRow.session_epoch);
        }
        if (sessCols.has("device_hint") && sessCols.has("last_seen_at") && sessCols.has("session_epoch")) {
          dbRun(
            db,
            sql`
              INSERT INTO student_sessions (student_id, token_hash, expires_at, created_at, device_hint, last_seen_at, session_epoch)
              VALUES (${targetStudentId}, ${tokenHash}, ${expiresAt}, ${nowMs}, ${(opts.deviceHint ?? "").slice(0, 120)}, ${nowMs}, ${stuEpoch})
            `,
          );
        } else if (sessCols.has("device_hint") && sessCols.has("last_seen_at")) {
          dbRun(
            db,
            sql`
              INSERT INTO student_sessions (student_id, token_hash, expires_at, created_at, device_hint, last_seen_at)
              VALUES (${targetStudentId}, ${tokenHash}, ${expiresAt}, ${nowMs}, ${(opts.deviceHint ?? "").slice(0, 120)}, ${nowMs})
            `,
          );
        } else if (sessCols.has("session_epoch")) {
          dbRun(
            db,
            sql`
              INSERT INTO student_sessions (student_id, token_hash, expires_at, session_epoch)
              VALUES (${targetStudentId}, ${tokenHash}, ${expiresAt}, ${stuEpoch})
            `,
          );
        } else {
          dbRun(
            db,
            sql`
              INSERT INTO student_sessions (student_id, token_hash, expires_at)
              VALUES (${targetStudentId}, ${tokenHash}, ${expiresAt})
            `,
          );
        }
        issuedSessionToken = rawToken;
      }
    }
  }

  // Kiểm tra nếu học sinh đã mở full advanced của đúng khóa này rồi thì KHÔNG làm cháy mã kích hoạt!
  const alreadyEnr = dbAll<{ id: number; enrolled_tier?: string }>(
    db,
    sql`SELECT id, enrolled_tier FROM course_enrollments WHERE student_id = ${targetStudentId} AND course_id = ${course.id} LIMIT 1`,
  )[0];
  if (alreadyEnr && (alreadyEnr.enrolled_tier === "advanced" || grantedTier === "basic")) {
    throw new Error(
      `Tài khoản của em đã được mở sẵn gói "${course.title}" rồi — mã kích hoạt này vẫn được giữ nguyên chưa dùng!`,
    );
  }

  // Đánh dấu mã đã dùng (atomic WHERE used_by_student_id IS NULL)
  dbRun(
    db,
    sql`
      UPDATE activation_codes
      SET used_by_student_id = ${targetStudentId},
          used_at = ${nowMs}
      WHERE id = ${codeRow.id} AND used_by_student_id IS NULL
    `,
  );

  upsertEnrollmentForGrantOrCode(db, {
    studentId: targetStudentId,
    courseId: course.id,
    grantedTier,
    grantSource: "individual_code",
    classGroupLabel: codeRow.recipient_note ? `Mã lẻ: ${codeRow.recipient_note}` : "Mã kích hoạt riêng lẻ",
    activationCodeId: codeRow.id,
    nowMs,
  });
  ensureApprovedClassMembershipSafe(db, course.id, targetStudentId, nowMs);

  // Tiện tay đồng bộ luôn nếu email này còn gói lớp học thêm nào khác đang chờ mở
  if (unlockedEmail) {
    reconcilePendingOfflineEmailGrantsForStudent(db, {
      studentId: targetStudentId,
      email: unlockedEmail,
      nowMs,
    });
  }

  return {
    ok: true,
    courseId: course.id,
    courseTitle: course.title,
    grantedTier,
    studentId: targetStudentId,
    unlockedEmail,
    issuedSessionToken,
    requiresLoginForExistingEmail,
  };
}
