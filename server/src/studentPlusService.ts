// Phân hệ Thu phí Học sinh Plus — quản lý gói Plus, hạn mức theo ngày (giờ VN),
// thanh toán tự động VietQR / SePay PG và bảng điều khiển Owner.
// Khởi tạo bảng SQLite hoàn toàn additive (CREATE TABLE IF NOT EXISTS / ALTER TABLE ADD COLUMN bọc try-catch),
// tuyệt đối bảo toàn dữ liệu sống app.db và không xung đột với đơn Khóa học hay đơn Trộn đề.

import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import {
  buildSepayPgCheckout,
  type SepayPgCheckoutData,
  type SepayPgConfig,
} from "./sepay";
import { getEffectiveSepayPgConfig } from "./shuffleService";
import { buildVietQrPayload, ORDER_CODE_ALPHABET } from "./vietqr";

export interface StudentPlusPackage {
  id: string;
  label: string;
  days: number;
  amountVnd: number;
  badge: string;
  enabled: boolean;
}

export interface StudentPlusSettings {
  billingEnabled: boolean;
  autoFreeForEnrolled: boolean;
  freeExamsPerDay: number;
  freeExplanationsPerDay: number;
  freeAiTurnsPerDay: number;
  lockAdvancedFormulas: boolean;
  plusAiTurnsPerDay: number;
  plusEssayAiGradesPerDay: number;
  packages: StudentPlusPackage[];
  updatedAt: number;
}

export interface StudentDailyQuotaUsage {
  dateVn: string;
  selfExamsStarted: number;
  unlockedExplanationsCount: number;
  unlockedExplanationKeys: string[];
  aiTurnsUsed: number;
  essayAiGradesUsed: number;
}

export type StudentPlusSource = "free_global" | "enrolled_class" | "subscription" | "none";

export interface StudentPlusStatusResult {
  billingEnabled: boolean;
  isPlus: boolean;
  source: StudentPlusSource;
  expiresAt: number | null;
  quotasToday: StudentDailyQuotaUsage;
  limits: {
    freeExamsPerDay: number;
    freeExplanationsPerDay: number;
    freeAiTurnsPerDay: number;
    lockAdvancedFormulas: boolean;
    plusAiTurnsPerDay: number;
    plusEssayAiGradesPerDay: number;
  };
  packages: StudentPlusPackage[];
}

export interface StudentPlusOrderRow {
  id: number;
  orderCode: string;
  studentId: number;
  studentEmail: string;
  studentName: string;
  packageId: string;
  packageLabel: string;
  durationDays: number;
  amountVnd: number;
  receivedVnd: number;
  status: "pending" | "paid" | "expired";
  paidVia: string | null;
  sepayTxId: string | null;
  expiresAt: number;
  paidAt: number | null;
  createdAt: number;
}

export const DEFAULT_STUDENT_PLUS_PACKAGES: StudentPlusPackage[] = [
  {
    id: "plus14",
    label: "Vé Nước Rút Mùa Thi",
    days: 14,
    amountVnd: 39_000,
    badge: "Phổ biến mùa thi",
    enabled: true,
  },
  {
    id: "plus150",
    label: "Gói Học Kỳ Plus",
    days: 150,
    amountVnd: 119_000,
    badge: "Tiết kiệm",
    enabled: true,
  },
  {
    id: "plus300",
    label: "Gói Trọn Năm + TN THPT & V-ACT",
    days: 300,
    amountVnd: 199_000,
    badge: "Trọn gói 12",
    enabled: true,
  },
];

const DAY_MS = 86_400_000;
const initializedDbs = new WeakSet<object>();

type AnyDrizzleDb = {
  run: (query: ReturnType<typeof sql>) => unknown;
  all?: <T = Record<string, unknown>>(query: ReturnType<typeof sql>) => T[];
};

function dbAll<T = Record<string, unknown>>(db: unknown, query: ReturnType<typeof sql>): T[] {
  const d = db as AnyDrizzleDb;
  if (typeof d.all === "function") {
    return d.all<T>(query) ?? [];
  }
  return [];
}

function tableExists(db: unknown, tableName: string): boolean {
  return Boolean(
    dbAll<{ name: string }>(
      db,
      sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ${tableName} LIMIT 1`,
    )[0],
  );
}

/** Ngày hiện tại theo múi giờ Việt Nam (Asia/Ho_Chi_Minh = UTC+7), dạng YYYY-MM-DD. */
export function currentDateVn(nowMs: number = Date.now()): string {
  return new Date(nowMs + 7 * 3600_000).toISOString().slice(0, 10);
}

export function ensureStudentPlusSchema(db: unknown): void {
  if (!db || typeof db !== "object") return;
  if (initializedDbs.has(db)) return;
  const d = db as AnyDrizzleDb;
  if (typeof d.run !== "function") return;

  try {
    d.run(sql`
      CREATE TABLE IF NOT EXISTS student_plus_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        billing_enabled INTEGER NOT NULL DEFAULT 1,
        auto_free_for_enrolled INTEGER NOT NULL DEFAULT 1,
        free_exams_per_day INTEGER NOT NULL DEFAULT 1,
        free_explanations_per_day INTEGER NOT NULL DEFAULT 3,
        free_ai_turns_per_day INTEGER NOT NULL DEFAULT 3,
        lock_advanced_formulas INTEGER NOT NULL DEFAULT 1,
        plus_ai_turns_per_day INTEGER NOT NULL DEFAULT 40,
        plus_essay_ai_grades_per_day INTEGER NOT NULL DEFAULT 10,
        packages_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      )
    `);
  } catch {
    // Bỏ qua nếu bảng đã tồn tại
  }

  try {
    d.run(sql`
      CREATE TABLE IF NOT EXISTS student_plus_subscriptions (
        student_id INTEGER PRIMARY KEY,
        expires_at INTEGER NOT NULL,
        total_days_purchased INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      )
    `);
  } catch {
    // Bỏ qua
  }

  try {
    d.run(sql`
      CREATE TABLE IF NOT EXISTS student_plus_orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_code TEXT NOT NULL UNIQUE,
        student_id INTEGER NOT NULL,
        student_email TEXT NOT NULL DEFAULT '',
        student_name TEXT NOT NULL DEFAULT '',
        package_id TEXT NOT NULL,
        package_label TEXT NOT NULL DEFAULT '',
        duration_days INTEGER NOT NULL,
        amount_vnd INTEGER NOT NULL,
        received_vnd INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'pending',
        paid_via TEXT,
        sepay_tx_id TEXT,
        expires_at INTEGER NOT NULL,
        paid_at INTEGER,
        created_at INTEGER NOT NULL
      )
    `);
  } catch {
    // Bỏ qua
  }

  try {
    d.run(sql`
      CREATE TABLE IF NOT EXISTS student_daily_quota_usage (
        student_id INTEGER NOT NULL,
        date_vn TEXT NOT NULL,
        self_exams_started INTEGER NOT NULL DEFAULT 0,
        unlocked_explanations_json TEXT NOT NULL DEFAULT '[]',
        ai_turns_used INTEGER NOT NULL DEFAULT 0,
        essay_ai_grades_used INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (student_id, date_vn)
      )
    `);
  } catch {
    // Bỏ qua
  }

  try {
    d.run(sql`ALTER TABLE exam_share_links ADD COLUMN is_self_service INTEGER NOT NULL DEFAULT 0`);
  } catch {
    // Cột đã tồn tại hoặc bảng chưa tạo trong môi trường unit test cô lập
  }

  const now = Date.now();
  const defaultPkgs = JSON.stringify(DEFAULT_STUDENT_PLUS_PACKAGES);
  try {
    d.run(sql`
      INSERT OR IGNORE INTO student_plus_settings (
        id,
        billing_enabled,
        auto_free_for_enrolled,
        free_exams_per_day,
        free_explanations_per_day,
        free_ai_turns_per_day,
        lock_advanced_formulas,
        plus_ai_turns_per_day,
        plus_essay_ai_grades_per_day,
        packages_json,
        updated_at
      ) VALUES (1, 1, 1, 1, 3, 3, 1, 40, 10, ${defaultPkgs}, ${now})
    `);
  } catch {
    // Bỏ qua nếu đã có dòng mặc định
  }

  initializedDbs.add(db);
}

function normalizePackages(raw: unknown): StudentPlusPackage[] {
  if (!Array.isArray(raw)) return DEFAULT_STUDENT_PLUS_PACKAGES.map((p) => ({ ...p }));
  const cleaned: StudentPlusPackage[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const id = String(obj.id ?? "").trim();
    const label = String(obj.label ?? "").trim();
    const days = Math.max(1, Math.min(3650, Math.round(Number(obj.days ?? 0))));
    const amountVnd = Math.max(1000, Math.min(50_000_000, Math.round(Number(obj.amountVnd ?? 0))));
    const badge = String(obj.badge ?? "").trim().slice(0, 60);
    const enabled = obj.enabled !== false;
    if (!id || !label || !Number.isFinite(days) || !Number.isFinite(amountVnd)) continue;
    cleaned.push({ id: id.slice(0, 40), label: label.slice(0, 120), days, amountVnd, badge, enabled });
  }
  return cleaned.length > 0 ? cleaned : DEFAULT_STUDENT_PLUS_PACKAGES.map((p) => ({ ...p }));
}

export function getStudentPlusSettings(db: unknown): StudentPlusSettings {
  ensureStudentPlusSchema(db);
  const row = dbAll<{
    billing_enabled: number;
    auto_free_for_enrolled: number;
    free_exams_per_day: number;
    free_explanations_per_day: number;
    free_ai_turns_per_day: number;
    lock_advanced_formulas: number;
    plus_ai_turns_per_day: number;
    plus_essay_ai_grades_per_day: number;
    packages_json: string;
    updated_at: number;
  }>(db, sql`SELECT * FROM student_plus_settings WHERE id = 1 LIMIT 1`)[0];

  if (!row) {
    return {
      billingEnabled: true,
      autoFreeForEnrolled: true,
      freeExamsPerDay: 1,
      freeExplanationsPerDay: 3,
      freeAiTurnsPerDay: 3,
      lockAdvancedFormulas: true,
      plusAiTurnsPerDay: 40,
      plusEssayAiGradesPerDay: 10,
      packages: DEFAULT_STUDENT_PLUS_PACKAGES.map((p) => ({ ...p })),
      updatedAt: Date.now(),
    };
  }

  let parsedPkgs: unknown = null;
  try {
    parsedPkgs = JSON.parse(row.packages_json);
  } catch {
    parsedPkgs = null;
  }

  return {
    billingEnabled: Boolean(row.billing_enabled),
    autoFreeForEnrolled: Boolean(row.auto_free_for_enrolled),
    freeExamsPerDay: Math.max(0, Number(row.free_exams_per_day ?? 1)),
    freeExplanationsPerDay: Math.max(0, Number(row.free_explanations_per_day ?? 3)),
    freeAiTurnsPerDay: Math.max(0, Number(row.free_ai_turns_per_day ?? 3)),
    lockAdvancedFormulas: Boolean(row.lock_advanced_formulas),
    plusAiTurnsPerDay: Math.max(1, Number(row.plus_ai_turns_per_day ?? 40)),
    plusEssayAiGradesPerDay: Math.max(1, Number(row.plus_essay_ai_grades_per_day ?? 10)),
    packages: normalizePackages(parsedPkgs),
    updatedAt: Number(row.updated_at ?? Date.now()),
  };
}

export function updateStudentPlusSettings(
  db: unknown,
  patch: Partial<Omit<StudentPlusSettings, "updatedAt">>,
): StudentPlusSettings {
  ensureStudentPlusSchema(db);
  const current = getStudentPlusSettings(db);
  const next: StudentPlusSettings = {
    billingEnabled: patch.billingEnabled ?? current.billingEnabled,
    autoFreeForEnrolled: patch.autoFreeForEnrolled ?? current.autoFreeForEnrolled,
    freeExamsPerDay:
      patch.freeExamsPerDay !== undefined
        ? Math.max(0, Math.min(100, Math.round(patch.freeExamsPerDay)))
        : current.freeExamsPerDay,
    freeExplanationsPerDay:
      patch.freeExplanationsPerDay !== undefined
        ? Math.max(0, Math.min(200, Math.round(patch.freeExplanationsPerDay)))
        : current.freeExplanationsPerDay,
    freeAiTurnsPerDay:
      patch.freeAiTurnsPerDay !== undefined
        ? Math.max(0, Math.min(100, Math.round(patch.freeAiTurnsPerDay)))
        : current.freeAiTurnsPerDay,
    lockAdvancedFormulas: patch.lockAdvancedFormulas ?? current.lockAdvancedFormulas,
    plusAiTurnsPerDay:
      patch.plusAiTurnsPerDay !== undefined
        ? Math.max(1, Math.min(500, Math.round(patch.plusAiTurnsPerDay)))
        : current.plusAiTurnsPerDay,
    plusEssayAiGradesPerDay:
      patch.plusEssayAiGradesPerDay !== undefined
        ? Math.max(1, Math.min(200, Math.round(patch.plusEssayAiGradesPerDay)))
        : current.plusEssayAiGradesPerDay,
    packages: patch.packages ? normalizePackages(patch.packages) : current.packages,
    updatedAt: Date.now(),
  };

  const d = db as AnyDrizzleDb;
  const pkgsJson = JSON.stringify(next.packages);
  d.run(sql`
    UPDATE student_plus_settings
    SET billing_enabled = ${next.billingEnabled ? 1 : 0},
        auto_free_for_enrolled = ${next.autoFreeForEnrolled ? 1 : 0},
        free_exams_per_day = ${next.freeExamsPerDay},
        free_explanations_per_day = ${next.freeExplanationsPerDay},
        free_ai_turns_per_day = ${next.freeAiTurnsPerDay},
        lock_advanced_formulas = ${next.lockAdvancedFormulas ? 1 : 0},
        plus_ai_turns_per_day = ${next.plusAiTurnsPerDay},
        plus_essay_ai_grades_per_day = ${next.plusEssayAiGradesPerDay},
        packages_json = ${pkgsJson},
        updated_at = ${next.updatedAt}
    WHERE id = 1
  `);
  return next;
}

/** Kiểm tra mã đơn đã tồn tại trên CẢ 3 BẢNG orders, shuffle_credit_orders, student_plus_orders. */
export function isOrderCodeTakenAcrossAllTables(db: unknown, candidate: string): boolean {
  if (tableExists(db, "orders")) {
    const hit = dbAll<{ id: number }>(
      db,
      sql`SELECT id FROM orders WHERE order_code = ${candidate} LIMIT 1`,
    )[0];
    if (hit) return true;
  }
  if (tableExists(db, "shuffle_credit_orders")) {
    const hit = dbAll<{ id: number }>(
      db,
      sql`SELECT id FROM shuffle_credit_orders WHERE order_code = ${candidate} LIMIT 1`,
    )[0];
    if (hit) return true;
  }
  if (tableExists(db, "student_plus_orders")) {
    const hit = dbAll<{ id: number }>(
      db,
      sql`SELECT id FROM student_plus_orders WHERE order_code = ${candidate} LIMIT 1`,
    )[0];
    if (hit) return true;
  }
  return false;
}

export function generateUniqueOrderCodeAcrossAllTables(db: unknown): string {
  ensureStudentPlusSchema(db);
  for (let attempt = 0; attempt < 20; attempt++) {
    const bytes = randomBytes(10);
    let suffix = "";
    for (let i = 0; i < 10; i++) {
      const b = bytes[i] ?? 0;
      suffix += ORDER_CODE_ALPHABET[b % ORDER_CODE_ALPHABET.length] ?? "A";
    }
    const candidate = `HT${suffix}`;
    if (!isOrderCodeTakenAcrossAllTables(db, candidate)) return candidate;
  }
  throw new Error("Không tạo được mã đơn hàng duy nhất, vui lòng thử lại.");
}

function parseUnlockedKeys(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((v) => String(v)).filter((v) => v.length > 0);
  } catch {
    return [];
  }
}

export function getStudentDailyQuotaUsage(
  db: unknown,
  studentId: number,
  dateVn: string = currentDateVn(),
): StudentDailyQuotaUsage {
  ensureStudentPlusSchema(db);
  const row = dbAll<{
    self_exams_started: number;
    unlocked_explanations_json: string;
    ai_turns_used: number;
    essay_ai_grades_used: number;
  }>(
    db,
    sql`
      SELECT self_exams_started, unlocked_explanations_json, ai_turns_used, essay_ai_grades_used
      FROM student_daily_quota_usage
      WHERE student_id = ${studentId} AND date_vn = ${dateVn}
      LIMIT 1
    `,
  )[0];
  if (!row) {
    return {
      dateVn,
      selfExamsStarted: 0,
      unlockedExplanationsCount: 0,
      unlockedExplanationKeys: [],
      aiTurnsUsed: 0,
      essayAiGradesUsed: 0,
    };
  }
  const keys = parseUnlockedKeys(row.unlocked_explanations_json);
  return {
    dateVn,
    selfExamsStarted: Math.max(0, Number(row.self_exams_started ?? 0)),
    unlockedExplanationsCount: keys.length,
    unlockedExplanationKeys: keys,
    aiTurnsUsed: Math.max(0, Number(row.ai_turns_used ?? 0)),
    essayAiGradesUsed: Math.max(0, Number(row.essay_ai_grades_used ?? 0)),
  };
}

function ensureDailyQuotaRow(db: unknown, studentId: number, dateVn: string): void {
  const d = db as AnyDrizzleDb;
  d.run(sql`
    INSERT OR IGNORE INTO student_daily_quota_usage (
      student_id, date_vn, self_exams_started, unlocked_explanations_json, ai_turns_used, essay_ai_grades_used
    ) VALUES (${studentId}, ${dateVn}, 0, '[]', 0, 0)
  `);
}

export function studentHasEnrolledFreePlus(db: unknown, studentId: number): boolean {
  if (tableExists(db, "course_enrollments")) {
    const enrolled = dbAll<{ id: number }>(
      db,
      sql`SELECT id FROM course_enrollments WHERE student_id = ${studentId} LIMIT 1`,
    )[0];
    if (enrolled) return true;
  }
  if (tableExists(db, "class_memberships") && tableExists(db, "courses")) {
    const approvedOwnerClass = dbAll<{ id: number }>(
      db,
      sql`
        SELECT cm.id
        FROM class_memberships cm
        INNER JOIN courses c ON c.id = cm.course_id
        WHERE cm.student_id = ${studentId}
          AND cm.status = 'approved'
          AND c.owner_id = 0
        LIMIT 1
      `,
    )[0];
    if (approvedOwnerClass) return true;
  }
  return false;
}

export function getStudentPlusSubscription(
  db: unknown,
  studentId: number,
): { studentId: number; expiresAt: number; totalDaysPurchased: number; updatedAt: number } | null {
  ensureStudentPlusSchema(db);
  const row = dbAll<{
    student_id: number;
    expires_at: number;
    total_days_purchased: number;
    updated_at: number;
  }>(
    db,
    sql`SELECT student_id, expires_at, total_days_purchased, updated_at FROM student_plus_subscriptions WHERE student_id = ${studentId} LIMIT 1`,
  )[0];
  if (!row) return null;
  return {
    studentId: Number(row.student_id),
    expiresAt: Number(row.expires_at),
    totalDaysPurchased: Number(row.total_days_purchased ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
  };
}

/** Cộng (hoặc trừ) ngày Plus cho học sinh — cộng dồn không mất ngày cũ còn lại. */
export function grantStudentPlusDays(
  db: unknown,
  opts: { studentId: number; deltaDays: number; countAsPurchase?: boolean; nowMs?: number },
): { studentId: number; expiresAt: number; totalDaysPurchased: number } {
  ensureStudentPlusSchema(db);
  const now = opts.nowMs ?? Date.now();
  const delta = Math.round(opts.deltaDays);
  const existing = getStudentPlusSubscription(db, opts.studentId);
  const currentExpiresAt = existing?.expiresAt ?? 0;

  let nextExpires: number;
  if (delta >= 0) {
    nextExpires = Math.max(now, currentExpiresAt) + delta * DAY_MS;
  } else {
    nextExpires = Math.max(0, currentExpiresAt + delta * DAY_MS);
  }
  const addPurchased = opts.countAsPurchase && delta > 0 ? delta : 0;
  const nextTotalPurchased = Math.max(0, (existing?.totalDaysPurchased ?? 0) + addPurchased);

  const d = db as AnyDrizzleDb;
  d.run(sql`
    INSERT INTO student_plus_subscriptions (student_id, expires_at, total_days_purchased, updated_at)
    VALUES (${opts.studentId}, ${nextExpires}, ${nextTotalPurchased}, ${now})
    ON CONFLICT(student_id) DO UPDATE SET
      expires_at = excluded.expires_at,
      total_days_purchased = excluded.total_days_purchased,
      updated_at = excluded.updated_at
  `);

  return {
    studentId: opts.studentId,
    expiresAt: nextExpires,
    totalDaysPurchased: nextTotalPurchased,
  };
}

export function getStudentPlusStatus(
  db: unknown,
  studentId: number | null,
  nowMs: number = Date.now(),
): StudentPlusStatusResult {
  ensureStudentPlusSchema(db);
  const settings = getStudentPlusSettings(db);
  const dateVn = currentDateVn(nowMs);
  const quotasToday =
    studentId !== null
      ? getStudentDailyQuotaUsage(db, studentId, dateVn)
      : {
          dateVn,
          selfExamsStarted: 0,
          unlockedExplanationsCount: 0,
          unlockedExplanationKeys: [],
          aiTurnsUsed: 0,
          essayAiGradesUsed: 0,
        };

  const sub = studentId !== null ? getStudentPlusSubscription(db, studentId) : null;
  const subActive = Boolean(sub && sub.expiresAt > nowMs);

  let isPlus = false;
  let source: StudentPlusSource = "none";
  let expiresAt: number | null = subActive ? sub!.expiresAt : null;

  if (!settings.billingEnabled) {
    isPlus = true;
    source = "free_global";
  } else if (studentId !== null && settings.autoFreeForEnrolled && studentHasEnrolledFreePlus(db, studentId)) {
    isPlus = true;
    source = "enrolled_class";
  } else if (subActive && sub) {
    isPlus = true;
    source = "subscription";
    expiresAt = sub.expiresAt;
  }

  return {
    billingEnabled: settings.billingEnabled,
    isPlus,
    source,
    expiresAt,
    quotasToday,
    limits: {
      freeExamsPerDay: settings.freeExamsPerDay,
      freeExplanationsPerDay: settings.freeExplanationsPerDay,
      freeAiTurnsPerDay: settings.freeAiTurnsPerDay,
      lockAdvancedFormulas: settings.lockAdvancedFormulas,
      plusAiTurnsPerDay: settings.plusAiTurnsPerDay,
      plusEssayAiGradesPerDay: settings.plusEssayAiGradesPerDay,
    },
    packages: settings.packages,
  };
}

/** Kiểm tra và trừ 1 lượt tự luyện đề trong ngày (CHỈ gọi khi tạo lượt mới trên link isSelfService = true). */
export function checkAndConsumeSelfExamQuota(
  db: unknown,
  studentId: number,
  nowMs: number = Date.now(),
): { allowed: boolean; isPlus: boolean; used: number; limit: number } {
  const status = getStudentPlusStatus(db, studentId, nowMs);
  if (status.isPlus) {
    return { allowed: true, isPlus: true, used: status.quotasToday.selfExamsStarted, limit: 999_999 };
  }
  const limit = status.limits.freeExamsPerDay;
  if (status.quotasToday.selfExamsStarted >= limit) {
    return { allowed: false, isPlus: false, used: status.quotasToday.selfExamsStarted, limit };
  }
  const dateVn = currentDateVn(nowMs);
  ensureDailyQuotaRow(db, studentId, dateVn);
  const d = db as AnyDrizzleDb;
  d.run(sql`
    UPDATE student_daily_quota_usage
    SET self_exams_started = self_exams_started + 1
    WHERE student_id = ${studentId} AND date_vn = ${dateVn}
  `);
  return { allowed: true, isPlus: false, used: status.quotasToday.selfExamsStarted + 1, limit };
}

/** Mở khóa lời giải chi tiết 1 câu hỏi (cùng câu trong ngày không trừ lượt lần 2). */
export function checkAndUnlockExplanationQuota(
  db: unknown,
  studentId: number,
  questionKey: string,
  nowMs: number = Date.now(),
): { allowed: boolean; isPlus: boolean; alreadyUnlocked: boolean; used: number; limit: number } {
  const status = getStudentPlusStatus(db, studentId, nowMs);
  const keys = status.quotasToday.unlockedExplanationKeys;
  if (status.isPlus) {
    return { allowed: true, isPlus: true, alreadyUnlocked: true, used: keys.length, limit: 999_999 };
  }
  const limit = status.limits.freeExplanationsPerDay;
  if (keys.includes(questionKey)) {
    return { allowed: true, isPlus: false, alreadyUnlocked: true, used: keys.length, limit };
  }
  if (keys.length >= limit) {
    return { allowed: false, isPlus: false, alreadyUnlocked: false, used: keys.length, limit };
  }
  const nextKeys = [...keys, questionKey];
  const dateVn = currentDateVn(nowMs);
  ensureDailyQuotaRow(db, studentId, dateVn);
  const d = db as AnyDrizzleDb;
  d.run(sql`
    UPDATE student_daily_quota_usage
    SET unlocked_explanations_json = ${JSON.stringify(nextKeys)}
    WHERE student_id = ${studentId} AND date_vn = ${dateVn}
  `);
  return { allowed: true, isPlus: false, alreadyUnlocked: false, used: nextKeys.length, limit };
}

/** Kiểm tra và trừ 1 lượt AI (Socratic / Drill) theo trần miễn phí hoặc trần bảo vệ Plus. */
export function checkAndConsumeAiTurnQuota(
  db: unknown,
  studentId: number,
  nowMs: number = Date.now(),
): { allowed: boolean; isPlus: boolean; used: number; limit: number } {
  const status = getStudentPlusStatus(db, studentId, nowMs);
  if (!status.billingEnabled) {
    return { allowed: true, isPlus: true, used: status.quotasToday.aiTurnsUsed, limit: 999_999 };
  }
  const limit = status.isPlus ? status.limits.plusAiTurnsPerDay : status.limits.freeAiTurnsPerDay;
  if (status.quotasToday.aiTurnsUsed >= limit) {
    return { allowed: false, isPlus: status.isPlus, used: status.quotasToday.aiTurnsUsed, limit };
  }
  const dateVn = currentDateVn(nowMs);
  ensureDailyQuotaRow(db, studentId, dateVn);
  const d = db as AnyDrizzleDb;
  d.run(sql`
    UPDATE student_daily_quota_usage
    SET ai_turns_used = ai_turns_used + 1
    WHERE student_id = ${studentId} AND date_vn = ${dateVn}
  `);
  return { allowed: true, isPlus: status.isPlus, used: status.quotasToday.aiTurnsUsed + 1, limit };
}

/** Kiểm tra và trừ 1 lượt AI chấm ảnh bài làm / tự luận tự luyện trong ngày. */
export function checkAndConsumeEssayAiGradeQuota(
  db: unknown,
  studentId: number,
  nowMs: number = Date.now(),
): { allowed: boolean; isPlus: boolean; used: number; limit: number } {
  const status = getStudentPlusStatus(db, studentId, nowMs);
  if (!status.billingEnabled) {
    return { allowed: true, isPlus: true, used: status.quotasToday.essayAiGradesUsed, limit: 999_999 };
  }
  const limit = status.isPlus
    ? status.limits.plusEssayAiGradesPerDay
    : status.limits.freeAiTurnsPerDay;
  const used = status.isPlus
    ? status.quotasToday.essayAiGradesUsed
    : status.quotasToday.aiTurnsUsed + status.quotasToday.essayAiGradesUsed;
  if (used >= limit) {
    return { allowed: false, isPlus: status.isPlus, used, limit };
  }
  const dateVn = currentDateVn(nowMs);
  ensureDailyQuotaRow(db, studentId, dateVn);
  const d = db as AnyDrizzleDb;
  d.run(sql`
    UPDATE student_daily_quota_usage
    SET essay_ai_grades_used = essay_ai_grades_used + 1
    WHERE student_id = ${studentId} AND date_vn = ${dateVn}
  `);
  return { allowed: true, isPlus: status.isPlus, used: used + 1, limit };
}

export function createStudentPlusOrder(
  db: unknown,
  opts: {
    studentId: number;
    studentEmail: string;
    studentName: string;
    packageId: string;
    bankBin: string;
    bankName: string;
    bankAccountNumber: string;
    bankAccountHolder: string;
    sepayConfigured: boolean;
    origin?: string;
    sepayPgConfig?: SepayPgConfig;
  },
) {
  ensureStudentPlusSchema(db);
  const settings = getStudentPlusSettings(db);
  const enabledPkgs = settings.packages.filter((p) => p.enabled);
  const pkg =
    enabledPkgs.find((p) => p.id === opts.packageId) ??
    settings.packages.find((p) => p.id === opts.packageId) ??
    enabledPkgs[0] ??
    settings.packages[0];
  if (!pkg) throw new Error("Chưa có gói Học sinh Plus hợp lệ.");

  const orderCode = generateUniqueOrderCodeAcrossAllTables(db);
  const now = Date.now();
  const expiresAt = now + 24 * 3600_000;

  let qrPayload: string | null = null;
  const cleanBin = opts.bankBin.trim();
  const cleanAcc = opts.bankAccountNumber.replace(/\s+/g, "");
  if (/^\d{6}$/.test(cleanBin) && /^[0-9A-Za-z]{6,19}$/.test(cleanAcc)) {
    try {
      qrPayload = buildVietQrPayload({
        bin: cleanBin,
        accountNumber: cleanAcc,
        amount: pkg.amountVnd,
        purpose: orderCode,
      });
    } catch {
      qrPayload = null;
    }
  }

  const pgCfg = opts.sepayPgConfig ?? getEffectiveSepayPgConfig(db);
  const origin = (opts.origin ?? process.env.PUBLIC_ORIGIN ?? "https://hocgihocdi.online")
    .trim()
    .replace(/\/+$/, "");
  const sepayPgCheckout: SepayPgCheckoutData | null =
    pgCfg.configured && origin
      ? buildSepayPgCheckout({
          config: pgCfg,
          orderCode,
          amountVnd: pkg.amountVnd,
          description: `Thanh toan don hang ${orderCode}`,
          origin,
          returnQueryPrefix: "/?plus=1",
        })
      : null;

  const d = db as AnyDrizzleDb;
  d.run(sql`
    INSERT INTO student_plus_orders (
      order_code, student_id, student_email, student_name, package_id, package_label,
      duration_days, amount_vnd, received_vnd, status, expires_at, created_at
    ) VALUES (
      ${orderCode}, ${opts.studentId}, ${opts.studentEmail}, ${opts.studentName},
      ${pkg.id}, ${pkg.label}, ${pkg.days}, ${pkg.amountVnd}, 0, 'pending', ${expiresAt}, ${now}
    )
  `);

  return {
    orderCode,
    packageId: pkg.id,
    packageLabel: pkg.label,
    durationDays: pkg.days,
    amountVnd: pkg.amountVnd,
    status: "pending" as const,
    qrPayload,
    sepayPgCheckout,
    bankName: opts.bankName,
    bankBin: cleanBin,
    accountNumber: cleanAcc,
    accountHolder: opts.bankAccountHolder,
    sepayConfigured: opts.sepayConfigured || Boolean(sepayPgCheckout),
    expiresAt: new Date(expiresAt).toISOString(),
  };
}

export function getStudentPlusOrderStatus(
  db: unknown,
  opts: { orderCode: string; studentId?: number; isOwner?: boolean },
): {
  found: boolean;
  status?: "pending" | "paid" | "expired";
  packageLabel?: string;
  durationDays?: number;
  amountVnd?: number;
  paidAt?: number | null;
  expiresAt?: number | null;
  subscriptionExpiresAt?: number | null;
  isPlus?: boolean;
} {
  ensureStudentPlusSchema(db);
  const row = dbAll<{
    order_code: string;
    student_id: number;
    package_label: string;
    duration_days: number;
    amount_vnd: number;
    status: string;
    expires_at: number;
    paid_at: number | null;
  }>(db, sql`SELECT * FROM student_plus_orders WHERE order_code = ${opts.orderCode} LIMIT 1`)[0];

  if (!row) return { found: false };
  if (!opts.isOwner && opts.studentId !== undefined && Number(row.student_id) !== opts.studentId) {
    return { found: false };
  }
  const effectiveStatus: "pending" | "paid" | "expired" =
    row.status === "paid"
      ? "paid"
      : row.status === "expired" || row.expires_at <= Date.now()
        ? "expired"
        : "pending";
  const plusStatus = getStudentPlusStatus(db, Number(row.student_id));
  return {
    found: true,
    status: effectiveStatus,
    packageLabel: row.package_label,
    durationDays: Number(row.duration_days),
    amountVnd: Number(row.amount_vnd),
    paidAt: row.paid_at,
    expiresAt: row.expires_at,
    subscriptionExpiresAt: plusStatus.expiresAt,
    isPlus: plusStatus.isPlus,
  };
}

function digitsOnlyAccount(acc: string): string {
  return acc.replace(/\D/g, "");
}

export function tryFulfillSepayStudentPlusOrder(
  db: unknown,
  opts: {
    orderCode: string;
    txId: string;
    transferAmount: number;
    incomingAccountNumber: string;
    ownerBankAccountNumber: string;
  },
): {
  matched: boolean;
  logStatus?: "duplicate" | "expired" | "no_bank_config" | "wrong_account" | "underpaid" | "fulfilled";
  message?: string;
  note?: string;
} {
  ensureStudentPlusSchema(db);
  const row = dbAll<{
    id: number;
    order_code: string;
    student_id: number;
    student_email: string;
    duration_days: number;
    amount_vnd: number;
    received_vnd: number;
    status: string;
    expires_at: number;
  }>(db, sql`SELECT * FROM student_plus_orders WHERE order_code = ${opts.orderCode} LIMIT 1`)[0];

  if (!row) return { matched: false };

  if (row.status === "paid") {
    return {
      matched: true,
      logStatus: "duplicate",
      message: "duplicate",
      note: `Đơn Học sinh Plus ${row.order_code} đã thanh toán trước đó.`,
    };
  }
  if (row.expires_at <= Date.now()) {
    return {
      matched: true,
      logStatus: "expired",
      message: "expired",
      note: `Đơn Học sinh Plus ${row.order_code} đã hết hạn 24 giờ.`,
    };
  }
  if (!opts.ownerBankAccountNumber.trim()) {
    return {
      matched: true,
      logStatus: "no_bank_config",
      message: "no_bank_config",
      note: "Chủ sở hữu chưa cấu hình tài khoản ngân hàng nhận tiền.",
    };
  }
  if (digitsOnlyAccount(opts.incomingAccountNumber) !== digitsOnlyAccount(opts.ownerBankAccountNumber)) {
    return {
      matched: true,
      logStatus: "wrong_account",
      message: "wrong_account",
      note: `Tiền vào TK ${opts.incomingAccountNumber} không khớp TK nhận của Admin.`,
    };
  }

  const d = db as AnyDrizzleDb;
  const nextReceived = Number(row.received_vnd) + Math.max(0, Math.floor(opts.transferAmount));
  if (nextReceived < Number(row.amount_vnd)) {
    d.run(sql`
      UPDATE student_plus_orders
      SET received_vnd = ${nextReceived}
      WHERE id = ${row.id} AND status != 'paid'
    `);
    return {
      matched: true,
      logStatus: "underpaid",
      message: "underpaid",
      note: `Đơn Học sinh Plus ${row.order_code}: đã nhận ${nextReceived}đ / ${row.amount_vnd}đ.`,
    };
  }

  const now = Date.now();
  const res = d.run(sql`
    UPDATE student_plus_orders
    SET received_vnd = ${nextReceived},
        status = 'paid',
        paid_via = 'sepay',
        sepay_tx_id = ${opts.txId},
        paid_at = ${now}
    WHERE id = ${row.id} AND status != 'paid'
  `) as { changes?: number } | undefined;

  if (res && typeof res.changes === "number" && res.changes === 0) {
    return {
      matched: true,
      logStatus: "duplicate",
      message: "duplicate",
      note: `Đơn Học sinh Plus ${row.order_code} đã được xử lý đồng thời.`,
    };
  }

  grantStudentPlusDays(db, {
    studentId: Number(row.student_id),
    deltaDays: Number(row.duration_days),
    countAsPurchase: true,
    nowMs: now,
  });

  return {
    matched: true,
    logStatus: "fulfilled",
    message: "fulfilled",
    note: `Đã cộng +${row.duration_days} ngày Học sinh Plus cho đơn ${row.order_code} (${row.student_email || `student#${row.student_id}`}).`,
  };
}

export function tryFulfillSepayPgStudentPlusOrder(
  db: unknown,
  opts: {
    orderCode: string;
    txId: string;
    paidAmountVnd: number;
  },
): {
  matched: boolean;
  logStatus?: "duplicate" | "expired" | "underpaid" | "fulfilled";
  message?: string;
  note?: string;
} {
  ensureStudentPlusSchema(db);
  const row = dbAll<{
    id: number;
    order_code: string;
    student_id: number;
    student_email: string;
    duration_days: number;
    amount_vnd: number;
    received_vnd: number;
    status: string;
    expires_at: number;
  }>(db, sql`SELECT * FROM student_plus_orders WHERE order_code = ${opts.orderCode} LIMIT 1`)[0];

  if (!row) return { matched: false };

  if (row.status === "paid") {
    return {
      matched: true,
      logStatus: "duplicate",
      message: "duplicate",
      note: `Đơn Học sinh Plus ${row.order_code} đã thanh toán trước đó (SePay PG).`,
    };
  }

  const paidVnd = Math.max(0, Math.floor(opts.paidAmountVnd));
  if (paidVnd < Number(row.amount_vnd)) {
    const d = db as AnyDrizzleDb;
    const nextReceived = Math.max(Number(row.received_vnd), paidVnd);
    d.run(sql`
      UPDATE student_plus_orders
      SET received_vnd = ${nextReceived}
      WHERE id = ${row.id} AND status != 'paid'
    `);
    return {
      matched: true,
      logStatus: "underpaid",
      message: "underpaid",
      note: `Đơn Học sinh Plus ${row.order_code} (SePay PG): nhận ${paidVnd}đ / ${row.amount_vnd}đ.`,
    };
  }

  const d = db as AnyDrizzleDb;
  const now = Date.now();
  const res = d.run(sql`
    UPDATE student_plus_orders
    SET received_vnd = ${paidVnd},
        status = 'paid',
        paid_via = 'sepay_pg',
        sepay_tx_id = ${opts.txId},
        paid_at = ${now}
    WHERE id = ${row.id} AND status != 'paid'
  `) as { changes?: number } | undefined;

  if (res && typeof res.changes === "number" && res.changes === 0) {
    return {
      matched: true,
      logStatus: "duplicate",
      message: "duplicate",
      note: `Đơn Học sinh Plus ${row.order_code} đã được xử lý đồng thời (SePay PG).`,
    };
  }

  grantStudentPlusDays(db, {
    studentId: Number(row.student_id),
    deltaDays: Number(row.duration_days),
    countAsPurchase: true,
    nowMs: now,
  });

  return {
    matched: true,
    logStatus: "fulfilled",
    message: "fulfilled",
    note: `SePay PG đã cộng +${row.duration_days} ngày Học sinh Plus cho đơn ${row.order_code} (${row.student_email || `student#${row.student_id}`}).`,
  };
}

export function adminMarkStudentPlusOrderPaid(
  db: unknown,
  orderCode: string,
): { ok: boolean; daysAdded: number; expiresAt: number } {
  ensureStudentPlusSchema(db);
  const row = dbAll<{
    id: number;
    student_id: number;
    duration_days: number;
    amount_vnd: number;
    status: string;
  }>(db, sql`SELECT * FROM student_plus_orders WHERE order_code = ${orderCode} LIMIT 1`)[0];
  if (!row) throw new Error("Không tìm thấy đơn Học sinh Plus.");
  if (row.status === "paid") {
    const sub = getStudentPlusSubscription(db, Number(row.student_id));
    return { ok: true, daysAdded: 0, expiresAt: sub?.expiresAt ?? Date.now() };
  }

  const d = db as AnyDrizzleDb;
  const now = Date.now();
  d.run(sql`
    UPDATE student_plus_orders
    SET received_vnd = ${row.amount_vnd},
        status = 'paid',
        paid_via = 'manual',
        paid_at = ${now}
    WHERE id = ${row.id}
  `);
  const updated = grantStudentPlusDays(db, {
    studentId: Number(row.student_id),
    deltaDays: Number(row.duration_days),
    countAsPurchase: true,
    nowMs: now,
  });
  return { ok: true, daysAdded: Number(row.duration_days), expiresAt: updated.expiresAt };
}

export function getStudentPlusAdminOverview(db: unknown) {
  ensureStudentPlusSchema(db);
  const settings = getStudentPlusSettings(db);
  const now = Date.now();

  const orders: StudentPlusOrderRow[] = dbAll<{
    id: number;
    order_code: string;
    student_id: number;
    student_email: string;
    student_name: string;
    package_id: string;
    package_label: string;
    duration_days: number;
    amount_vnd: number;
    received_vnd: number;
    status: string;
    paid_via: string | null;
    sepay_tx_id: string | null;
    expires_at: number;
    paid_at: number | null;
    created_at: number;
  }>(db, sql`SELECT * FROM student_plus_orders ORDER BY id DESC LIMIT 100`).map((r) => ({
    id: Number(r.id),
    orderCode: r.order_code,
    studentId: Number(r.student_id),
    studentEmail: r.student_email ?? "",
    studentName: r.student_name ?? "",
    packageId: r.package_id,
    packageLabel: r.package_label ?? "",
    durationDays: Number(r.duration_days),
    amountVnd: Number(r.amount_vnd),
    receivedVnd: Number(r.received_vnd ?? 0),
    status:
      r.status === "paid"
        ? "paid"
        : r.status === "expired" || Number(r.expires_at) <= now
          ? "expired"
          : "pending",
    paidVia: r.paid_via ?? null,
    sepayTxId: r.sepay_tx_id ?? null,
    expiresAt: Number(r.expires_at),
    paidAt: r.paid_at ? Number(r.paid_at) : null,
    createdAt: Number(r.created_at),
  }));

  const subscriptions = dbAll<{
    student_id: number;
    expires_at: number;
    total_days_purchased: number;
    updated_at: number;
    student_name: string | null;
    student_email: string | null;
  }>(
    db,
    sql`
      SELECT s.student_id, s.expires_at, s.total_days_purchased, s.updated_at,
             st.name AS student_name, st.email AS student_email
      FROM student_plus_subscriptions s
      LEFT JOIN students st ON st.id = s.student_id
      ORDER BY s.expires_at DESC
      LIMIT 100
    `,
  ).map((r) => ({
    studentId: Number(r.student_id),
    studentName: r.student_name ?? `Học sinh #${r.student_id}`,
    studentEmail: r.student_email ?? "",
    expiresAt: Number(r.expires_at),
    active: Number(r.expires_at) > now,
    totalDaysPurchased: Number(r.total_days_purchased ?? 0),
    updatedAt: Number(r.updated_at ?? 0),
  }));

  const paidRevenueVnd = orders
    .filter((o) => o.status === "paid")
    .reduce((sum, o) => sum + o.amountVnd, 0);
  const activeSubscriptionsCount = subscriptions.filter((s) => s.active).length;

  return {
    settings,
    orders,
    subscriptions,
    stats: {
      paidOrdersCount: orders.filter((o) => o.status === "paid").length,
      pendingOrdersCount: orders.filter((o) => o.status === "pending").length,
      paidRevenueVnd,
      activeSubscriptionsCount,
    },
  };
}
