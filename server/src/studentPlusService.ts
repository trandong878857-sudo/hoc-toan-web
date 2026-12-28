// Phân hệ Thu phí Học sinh Plus — quản lý gói Plus, hạn mức theo ngày (giờ VN),
// thanh toán tự động VietQR / SePay PG và bảng điều khiển Owner.
// Khởi tạo bảng SQLite hoàn toàn additive (CREATE TABLE IF NOT EXISTS / ALTER TABLE ADD COLUMN bọc try-catch),
// tuyệt đối bảo toàn dữ liệu sống app.db và không xung đột với đơn Khóa học hay đơn Trộn đề.

import { createHash, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import {
  buildSepayPgCheckout,
  type SepayPgCheckoutData,
  type SepayPgConfig,
} from "./sepay";
import { getEffectiveSepayPgConfig } from "./shuffleService";
import { getComplianceIfInitialized, type CommerceMode } from "./complianceService";
import { buildVietQrPayload, ORDER_CODE_ALPHABET } from "./vietqr";
import { ensurePromoSchema, recordPaidPromoRedemption } from "./promoService";
import { sendOrderReceiptEmail } from "./standalone/mail";
import {
  COMMERCIAL_CATALOG_17_V99,
  grantCommercialOrderEntitlementsDb,
} from "./policy/entitlementAlgebra";

export type StudentPackageTier = "exam_only" | "exam_pro" | "self_paced_plus";
export type EffectiveStudentTier = "free" | "exam_only" | "exam_pro" | "self_paced_plus" | "class_full";
export type StudentLearningMode = "exam_only" | "roadmap";

export interface StudentEntitlements {
  skipMandatoryCommitment: boolean;
  skipMandatoryExamDate: boolean;
  hideBlueprintPrompt: boolean;
  showTodayTab: boolean;
  showVideoTab: boolean;
  showAskTab: boolean;
  showClassTab: boolean;
  allowSimilarBankDrill: boolean;
  allowAiSimilarGen: boolean;
}

export interface StudentEntitlementsResult {
  effectiveTier: EffectiveStudentTier;
  learningMode: StudentLearningMode;
  entitlements: StudentEntitlements;
  activeSchoolYear: string;
  enrolledClassCount: number;
}

export interface StudentPlusPackage {
  id: string;
  label: string;
  days: number;
  amountVnd: number;
  badge: string;
  enabled: boolean;
  tier?: StudentPackageTier;
}

export interface StudentPlusSettings {
  billingEnabled: boolean;
  autoFreeForEnrolled: boolean;
  freeExamsPerDay: number;
  freeExplanationsPerDay: number;
  freeAiTurnsPerDay: number;
  lockAdvancedFormulas: boolean;
  lockAdvancedCasio: boolean;
  freeCasioPlusUnlocksPerDay: number;
  plusAiTurnsPerDay: number;
  plusEssayAiGradesPerDay: number;
  stepTutorEnabled: boolean;
  stepTutorMinLevel: number;
  freeDeepQuestionsPerDay: number;
  plusDeepQuestionsPerDay: number;
  maxTurnsPerDeepQuestion: number;
  freeQuickAskDailyLimit: number;
  plusQuickAskDailyLimit: number;
  packages: StudentPlusPackage[];
  updatedAt: number;
}

export interface StudentDailyQuotaUsage {
  dateVn: string;
  selfExamsStarted: number;
  unlockedExplanationsCount: number;
  unlockedExplanationKeys: string[];
  unlockedCasioSkillsCount: number;
  unlockedCasioSkillCodes: string[];
  aiTurnsUsed: number;
  essayAiGradesUsed: number;
  deepQuestionsCount: number;
  deepQuestionKeys: string[];
  quickAskUsed: number;
  quickAskOffTopicCount: number;
  quickAskLockedUntil: number | null;
}

export type StudentPlusSource = "free_global" | "enrolled_class" | "enrolled_course" | "subscription" | "none";

export interface StudentPlusStatusResult {
  billingEnabled: boolean;
  commerceMode?: CommerceMode;
  isPlus: boolean;
  source: StudentPlusSource;
  expiresAt: number | null;
  quotasToday: StudentDailyQuotaUsage;
  limits: {
    freeExamsPerDay: number;
    freeExplanationsPerDay: number;
    freeAiTurnsPerDay: number;
    lockAdvancedFormulas: boolean;
    lockAdvancedCasio: boolean;
    freeCasioPlusUnlocksPerDay: number;
    plusAiTurnsPerDay: number;
    plusEssayAiGradesPerDay: number;
    stepTutorEnabled: boolean;
    stepTutorMinLevel: number;
    freeDeepQuestionsPerDay: number;
    plusDeepQuestionsPerDay: number;
    maxTurnsPerDeepQuestion: number;
    freeQuickAskDailyLimit: number;
    plusQuickAskDailyLimit: number;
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
    label: "Vé Học & Thi Thử 7 Ngày",
    days: 7,
    amountVnd: 39_000,
    badge: "Khấu trừ 100% học phí",
    enabled: true,
    tier: "exam_pro",
  },
  {
    id: "plus150",
    label: "Gói Học Kỳ Plus",
    days: 150,
    amountVnd: 119_000,
    badge: "Tiết kiệm",
    enabled: true,
    tier: "self_paced_plus",
  },
  {
    id: "plus300",
    label: "Gói Trọn Năm + TN THPT & V-ACT",
    days: 300,
    amountVnd: 199_000,
    badge: "Trọn gói 12",
    enabled: true,
    tier: "self_paced_plus",
  },
];

export function normalizePackageTier(
  raw: unknown,
  fallbackId?: string,
  days?: number,
): StudentPackageTier {
  if (raw === "exam_only" || raw === "exam_pro" || raw === "self_paced_plus") return raw;
  const id = String(fallbackId ?? "").toLowerCase();
  if (id.includes("exam_only") || id.includes("luyende_thuan") || id.includes("de_thuan")) return "exam_only";
  if (id === "plus14" || id.includes("exam_pro") || (typeof days === "number" && days <= 30)) return "exam_pro";
  return "self_paced_plus";
}

export function tierRank(tier: EffectiveStudentTier): number {
  switch (tier) {
    case "free":
      return 0;
    case "exam_only":
      return 1;
    case "exam_pro":
      return 2;
    case "self_paced_plus":
      return 3;
    case "class_full":
      return 4;
  }
}

/** Năm học hiện hành theo lịch Việt Nam (từ 01/07 năm Y đến 30/06 năm Y+1, mặc định tối thiểu 2026-2027 cho dữ liệu hiện tại). */
export function currentSchoolYear(nowMs: number = Date.now()): string {
  const vn = new Date(nowMs + 7 * 3600_000);
  const y = vn.getUTCFullYear();
  const m = vn.getUTCMonth() + 1;
  if (y < 2026 || (y === 2026 && m <= 6)) return "2026-2027";
  return m >= 7 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}

export function sha256Hex(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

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
        step_tutor_enabled INTEGER NOT NULL DEFAULT 1,
        step_tutor_min_level INTEGER NOT NULL DEFAULT 3,
        free_deep_questions_per_day INTEGER NOT NULL DEFAULT 1,
        plus_deep_questions_per_day INTEGER NOT NULL DEFAULT 25,
        max_turns_per_deep_question INTEGER NOT NULL DEFAULT 8,
        packages_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      )
    `);
  } catch {
    // Bỏ qua nếu bảng đã tồn tại
  }

  for (const alterSql of [
    sql`ALTER TABLE student_plus_settings ADD COLUMN step_tutor_enabled INTEGER NOT NULL DEFAULT 1`,
    sql`ALTER TABLE student_plus_settings ADD COLUMN step_tutor_min_level INTEGER NOT NULL DEFAULT 3`,
    sql`ALTER TABLE student_plus_settings ADD COLUMN free_deep_questions_per_day INTEGER NOT NULL DEFAULT 1`,
    sql`ALTER TABLE student_plus_settings ADD COLUMN plus_deep_questions_per_day INTEGER NOT NULL DEFAULT 25`,
    sql`ALTER TABLE student_plus_settings ADD COLUMN max_turns_per_deep_question INTEGER NOT NULL DEFAULT 8`,
    sql`ALTER TABLE student_plus_settings ADD COLUMN free_quick_ask_daily_limit INTEGER NOT NULL DEFAULT 3`,
    sql`ALTER TABLE student_plus_settings ADD COLUMN plus_quick_ask_daily_limit INTEGER NOT NULL DEFAULT 30`,
    sql`ALTER TABLE student_plus_settings ADD COLUMN lock_advanced_casio INTEGER NOT NULL DEFAULT 1`,
    sql`ALTER TABLE student_plus_settings ADD COLUMN free_casio_plus_unlocks_per_day INTEGER NOT NULL DEFAULT 1`,
  ]) {
    try {
      d.run(alterSql);
    } catch {
      // Cột đã tồn tại
    }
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
        deep_question_keys_json TEXT NOT NULL DEFAULT '[]',
        PRIMARY KEY (student_id, date_vn)
      )
    `);
  } catch {
    // Bỏ qua
  }

  for (const quotaAlter of [
    sql`ALTER TABLE student_daily_quota_usage ADD COLUMN deep_question_keys_json TEXT NOT NULL DEFAULT '[]'`,
    sql`ALTER TABLE student_daily_quota_usage ADD COLUMN quick_ask_used INTEGER NOT NULL DEFAULT 0`,
    sql`ALTER TABLE student_daily_quota_usage ADD COLUMN quick_ask_off_topic_count INTEGER NOT NULL DEFAULT 0`,
    sql`ALTER TABLE student_daily_quota_usage ADD COLUMN quick_ask_locked_until INTEGER`,
    sql`ALTER TABLE student_daily_quota_usage ADD COLUMN unlocked_casio_skills_json TEXT NOT NULL DEFAULT '[]'`,
  ]) {
    try {
      d.run(quotaAlter);
    } catch {
      // Cột đã tồn tại
    }
  }

  try {
    d.run(sql`
      CREATE TABLE IF NOT EXISTS student_quick_ask_threads (
        id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
        student_id INTEGER NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        context_kind TEXT NOT NULL DEFAULT 'general',
        context_id INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )
    `);
    d.run(sql`CREATE INDEX IF NOT EXISTS student_quick_ask_threads_student_idx ON student_quick_ask_threads (student_id, updated_at)`);
  } catch {
    // Bỏ qua
  }

  try {
    d.run(sql`
      CREATE TABLE IF NOT EXISTS student_quick_ask_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
        thread_id INTEGER NOT NULL REFERENCES student_quick_ask_threads(id) ON DELETE CASCADE,
        student_id INTEGER NOT NULL,
        role TEXT NOT NULL,
        text_content TEXT NOT NULL DEFAULT '',
        image_url TEXT,
        has_audio INTEGER NOT NULL DEFAULT 0,
        audio_duration_sec INTEGER,
        formula_summary_tex TEXT NOT NULL DEFAULT '',
        is_math_topic INTEGER NOT NULL DEFAULT 1,
        multi_problem_noted INTEGER NOT NULL DEFAULT 0,
        harvested_bank_id INTEGER,
        created_at INTEGER NOT NULL
      )
    `);
    d.run(sql`CREATE INDEX IF NOT EXISTS student_quick_ask_messages_thread_idx ON student_quick_ask_messages (thread_id, id)`);
  } catch {
    // Bỏ qua
  }

  try {
    d.run(sql`
      CREATE TABLE IF NOT EXISTS step_tutor_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL,
        target_kind TEXT NOT NULL,
        target_id INTEGER NOT NULL,
        video_timestamp_sec INTEGER,
        focused_step_tex TEXT NOT NULL DEFAULT '',
        messages_json TEXT NOT NULL DEFAULT '[]',
        understood INTEGER NOT NULL DEFAULT 0,
        off_topic_strikes INTEGER NOT NULL DEFAULT 0,
        locked_until INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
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

  for (const tierAlterSql of [
    sql`ALTER TABLE student_plus_subscriptions ADD COLUMN active_tier TEXT NOT NULL DEFAULT 'self_paced_plus'`,
    sql`ALTER TABLE student_plus_subscriptions ADD COLUMN last_paid_amount_vnd INTEGER NOT NULL DEFAULT 0`,
    sql`ALTER TABLE student_plus_subscriptions ADD COLUMN last_paid_at INTEGER`,
    sql`ALTER TABLE student_plus_subscriptions ADD COLUMN last_duration_days INTEGER NOT NULL DEFAULT 0`,
    sql`ALTER TABLE student_plus_subscriptions ADD COLUMN school_year TEXT NOT NULL DEFAULT '2026-2027'`,
    sql`ALTER TABLE student_plus_orders ADD COLUMN guest_grade TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE student_plus_orders ADD COLUMN package_tier TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE student_plus_orders ADD COLUMN claim_token_hash TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE student_plus_orders ADD COLUMN claim_token_used_at INTEGER`,
    sql`ALTER TABLE student_plus_orders ADD COLUMN email_existed_at_create INTEGER NOT NULL DEFAULT 0`,
    sql`ALTER TABLE student_plus_orders ADD COLUMN upgrade_from_tier TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE student_plus_orders ADD COLUMN upgrade_credit_vnd INTEGER NOT NULL DEFAULT 0`,
    sql`ALTER TABLE students ADD COLUMN learning_mode TEXT NOT NULL DEFAULT 'roadmap'`,
    sql`ALTER TABLE courses ADD COLUMN product_kind TEXT NOT NULL DEFAULT 'class_course'`,
    sql`ALTER TABLE courses ADD COLUMN package_tier TEXT NOT NULL DEFAULT 'class_full'`,
    sql`ALTER TABLE courses ADD COLUMN features_json TEXT NOT NULL DEFAULT '{}'`,
    sql`ALTER TABLE courses ADD COLUMN school_year TEXT NOT NULL DEFAULT '2026-2027'`,
    sql`ALTER TABLE orders ADD COLUMN guest_grade TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE orders ADD COLUMN package_tier TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE orders ADD COLUMN claim_token_hash TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE orders ADD COLUMN claim_token_used_at INTEGER`,
    sql`ALTER TABLE orders ADD COLUMN email_existed_at_create INTEGER NOT NULL DEFAULT 0`,
  ]) {
    try {
      d.run(tierAlterSql);
    } catch {
      // Cột đã tồn tại hoặc bảng chưa khởi tạo trong môi trường unit test cô lập
    }
  }

  try {
    d.run(sql`
      CREATE TABLE IF NOT EXISTS ai_similar_question_variants (
        id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
        source_kind TEXT NOT NULL,
        source_question_id INTEGER NOT NULL,
        grade TEXT NOT NULL DEFAULT '',
        lesson TEXT NOT NULL DEFAULT '',
        question_type TEXT NOT NULL DEFAULT 'mc',
        level INTEGER NOT NULL DEFAULT 2,
        prompt_tex TEXT NOT NULL,
        options_json TEXT NOT NULL DEFAULT '[]',
        answer_tex TEXT NOT NULL DEFAULT '',
        explanation_tex TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL
      )
    `);
    d.run(
      sql`CREATE INDEX IF NOT EXISTS ai_similar_variants_source_idx ON ai_similar_question_variants (source_kind, source_question_id)`,
    );
  } catch {
    // Bỏ qua
  }

  // Đảm bảo bảng mã giảm giá & cột lưu vết trên orders/student_plus_orders luôn sẵn sàng
  ensurePromoSchema(db);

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
    const tier = normalizePackageTier(obj.tier, id, days);
    if (!id || !label || !Number.isFinite(days) || !Number.isFinite(amountVnd)) continue;
    // ADM-02 (Q2 = 7 ngày): Tự động nâng cấp dòng mặc định cũ "Vé Nước Rút Mùa Thi" 14 ngày / 39.000đ về chuẩn 7 ngày / 39.000đ khớp 100% Mặt tiền Showroom
    const isLegacyDefault14d =
      id === "plus14" &&
      days === 14 &&
      amountVnd === 39_000;
    cleaned.push({
      id: id.slice(0, 40),
      label: (isLegacyDefault14d ? "Vé Học & Thi Thử 7 Ngày" : label).slice(0, 120),
      days: isLegacyDefault14d ? 7 : days,
      amountVnd,
      badge: isLegacyDefault14d ? "Khấu trừ 100% học phí" : badge,
      enabled,
      tier,
    });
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
    lock_advanced_casio?: number;
    free_casio_plus_unlocks_per_day?: number;
    plus_ai_turns_per_day: number;
    plus_essay_ai_grades_per_day: number;
    step_tutor_enabled?: number;
    step_tutor_min_level?: number;
    free_deep_questions_per_day?: number;
    plus_deep_questions_per_day?: number;
    max_turns_per_deep_question?: number;
    free_quick_ask_daily_limit?: number;
    plus_quick_ask_daily_limit?: number;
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
      lockAdvancedCasio: true,
      freeCasioPlusUnlocksPerDay: 1,
      plusAiTurnsPerDay: 40,
      plusEssayAiGradesPerDay: 10,
      stepTutorEnabled: true,
      stepTutorMinLevel: 3,
      freeDeepQuestionsPerDay: 1,
      plusDeepQuestionsPerDay: 25,
      maxTurnsPerDeepQuestion: 8,
      freeQuickAskDailyLimit: 3,
      plusQuickAskDailyLimit: 30,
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
    lockAdvancedCasio: row.lock_advanced_casio === undefined ? true : Boolean(row.lock_advanced_casio),
    freeCasioPlusUnlocksPerDay: Math.max(0, Number(row.free_casio_plus_unlocks_per_day ?? 1)),
    plusAiTurnsPerDay: Math.max(1, Number(row.plus_ai_turns_per_day ?? 40)),
    plusEssayAiGradesPerDay: Math.max(1, Number(row.plus_essay_ai_grades_per_day ?? 10)),
    stepTutorEnabled: row.step_tutor_enabled === undefined ? true : Boolean(row.step_tutor_enabled),
    stepTutorMinLevel: Math.max(1, Math.min(4, Number(row.step_tutor_min_level ?? 3))),
    freeDeepQuestionsPerDay: Math.max(0, Number(row.free_deep_questions_per_day ?? 1)),
    plusDeepQuestionsPerDay: Math.max(1, Number(row.plus_deep_questions_per_day ?? 25)),
    maxTurnsPerDeepQuestion: Math.max(1, Math.min(30, Number(row.max_turns_per_deep_question ?? 8))),
    freeQuickAskDailyLimit: Math.max(0, Number(row.free_quick_ask_daily_limit ?? 3)),
    plusQuickAskDailyLimit: Math.max(1, Number(row.plus_quick_ask_daily_limit ?? 30)),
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
    lockAdvancedCasio: patch.lockAdvancedCasio ?? current.lockAdvancedCasio,
    freeCasioPlusUnlocksPerDay:
      patch.freeCasioPlusUnlocksPerDay !== undefined
        ? Math.max(0, Math.min(30, Math.round(patch.freeCasioPlusUnlocksPerDay)))
        : current.freeCasioPlusUnlocksPerDay,
    plusAiTurnsPerDay:
      patch.plusAiTurnsPerDay !== undefined
        ? Math.max(1, Math.min(500, Math.round(patch.plusAiTurnsPerDay)))
        : current.plusAiTurnsPerDay,
    plusEssayAiGradesPerDay:
      patch.plusEssayAiGradesPerDay !== undefined
        ? Math.max(1, Math.min(200, Math.round(patch.plusEssayAiGradesPerDay)))
        : current.plusEssayAiGradesPerDay,
    stepTutorEnabled: patch.stepTutorEnabled ?? current.stepTutorEnabled,
    stepTutorMinLevel:
      patch.stepTutorMinLevel !== undefined
        ? Math.max(1, Math.min(4, Math.round(patch.stepTutorMinLevel)))
        : current.stepTutorMinLevel,
    freeDeepQuestionsPerDay:
      patch.freeDeepQuestionsPerDay !== undefined
        ? Math.max(0, Math.min(50, Math.round(patch.freeDeepQuestionsPerDay)))
        : current.freeDeepQuestionsPerDay,
    plusDeepQuestionsPerDay:
      patch.plusDeepQuestionsPerDay !== undefined
        ? Math.max(1, Math.min(200, Math.round(patch.plusDeepQuestionsPerDay)))
        : current.plusDeepQuestionsPerDay,
    maxTurnsPerDeepQuestion:
      patch.maxTurnsPerDeepQuestion !== undefined
        ? Math.max(1, Math.min(30, Math.round(patch.maxTurnsPerDeepQuestion)))
        : current.maxTurnsPerDeepQuestion,
    freeQuickAskDailyLimit:
      patch.freeQuickAskDailyLimit !== undefined
        ? Math.max(0, Math.min(100, Math.round(patch.freeQuickAskDailyLimit)))
        : current.freeQuickAskDailyLimit,
    plusQuickAskDailyLimit:
      patch.plusQuickAskDailyLimit !== undefined
        ? Math.max(1, Math.min(300, Math.round(patch.plusQuickAskDailyLimit)))
        : current.plusQuickAskDailyLimit,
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
        lock_advanced_casio = ${next.lockAdvancedCasio ? 1 : 0},
        free_casio_plus_unlocks_per_day = ${next.freeCasioPlusUnlocksPerDay},
        plus_ai_turns_per_day = ${next.plusAiTurnsPerDay},
        plus_essay_ai_grades_per_day = ${next.plusEssayAiGradesPerDay},
        step_tutor_enabled = ${next.stepTutorEnabled ? 1 : 0},
        step_tutor_min_level = ${next.stepTutorMinLevel},
        free_deep_questions_per_day = ${next.freeDeepQuestionsPerDay},
        plus_deep_questions_per_day = ${next.plusDeepQuestionsPerDay},
        max_turns_per_deep_question = ${next.maxTurnsPerDeepQuestion},
        free_quick_ask_daily_limit = ${next.freeQuickAskDailyLimit},
        plus_quick_ask_daily_limit = ${next.plusQuickAskDailyLimit},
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
    unlocked_casio_skills_json?: string;
    ai_turns_used: number;
    essay_ai_grades_used: number;
    deep_question_keys_json?: string;
    quick_ask_used?: number;
    quick_ask_off_topic_count?: number;
    quick_ask_locked_until?: number | null;
  }>(
    db,
    sql`
      SELECT self_exams_started, unlocked_explanations_json, unlocked_casio_skills_json, ai_turns_used, essay_ai_grades_used, deep_question_keys_json,
             quick_ask_used, quick_ask_off_topic_count, quick_ask_locked_until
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
      unlockedCasioSkillsCount: 0,
      unlockedCasioSkillCodes: [],
      aiTurnsUsed: 0,
      essayAiGradesUsed: 0,
      deepQuestionsCount: 0,
      deepQuestionKeys: [],
      quickAskUsed: 0,
      quickAskOffTopicCount: 0,
      quickAskLockedUntil: null,
    };
  }
  const keys = parseUnlockedKeys(row.unlocked_explanations_json);
  const casioCodes = parseUnlockedKeys(row.unlocked_casio_skills_json);
  const deepKeys = parseUnlockedKeys(row.deep_question_keys_json);
  return {
    dateVn,
    selfExamsStarted: Math.max(0, Number(row.self_exams_started ?? 0)),
    unlockedExplanationsCount: keys.length,
    unlockedExplanationKeys: keys,
    unlockedCasioSkillsCount: casioCodes.length,
    unlockedCasioSkillCodes: casioCodes,
    aiTurnsUsed: Math.max(0, Number(row.ai_turns_used ?? 0)),
    essayAiGradesUsed: Math.max(0, Number(row.essay_ai_grades_used ?? 0)),
    deepQuestionsCount: deepKeys.length,
    deepQuestionKeys: deepKeys,
    quickAskUsed: Math.max(0, Number(row.quick_ask_used ?? 0)),
    quickAskOffTopicCount: Math.max(0, Number(row.quick_ask_off_topic_count ?? 0)),
    quickAskLockedUntil: row.quick_ask_locked_until ? Number(row.quick_ask_locked_until) : null,
  };
}

function ensureDailyQuotaRow(db: unknown, studentId: number, dateVn: string): void {
  const d = db as AnyDrizzleDb;
  d.run(sql`
    INSERT OR IGNORE INTO student_daily_quota_usage (
      student_id, date_vn, self_exams_started, unlocked_explanations_json, ai_turns_used, essay_ai_grades_used, deep_question_keys_json
    ) VALUES (${studentId}, ${dateVn}, 0, '[]', 0, 0, '[]')
  `);
}

export function studentHasEnrolledFreePlus(
  db: unknown,
  studentId: number,
  nowMs: number = Date.now(),
): boolean {
  if (tableExists(db, "course_enrollments")) {
    if (tableExists(db, "courses")) {
      const courseCols = tableColumns(db, "courses");
      const enrollmentCols = tableColumns(db, "course_enrollments");
      const ownerExpr = courseCols.has("owner_id") ? "COALESCE(c.owner_id, 0)" : "0";
      const kindExpr = courseCols.has("product_kind") ? "c.product_kind" : "NULL";
      const createdExpr = enrollmentCols.has("created_at") ? "ce.created_at" : "NULL";
      const basicExpr = enrollmentCols.has("basic_enrolled_at") ? "ce.basic_enrolled_at" : "NULL";
      try {
        const rows = dbAll<{
          owner_id: number;
          product_kind: string | null;
          created_at: number | null;
          basic_enrolled_at: number | null;
        }>(
          db,
          sql.raw(`
            SELECT ${ownerExpr} AS owner_id, ${kindExpr} AS product_kind,
                   ${createdExpr} AS created_at, ${basicExpr} AS basic_enrolled_at
            FROM course_enrollments ce
            INNER JOIN courses c ON c.id = ce.course_id
            WHERE ce.student_id = ${Math.trunc(studentId)}
          `),
        );
        const hasValidOwnerCourse = rows.some((row) => {
          if (Number(row.owner_id ?? 0) !== 0) return false;
          const kind = String(row.product_kind ?? "").trim();
          if (kind === "tripwire_pack") {
            const enrolledAt = Number(row.basic_enrolled_at ?? row.created_at ?? 0);
            return enrolledAt > 0 && nowMs >= enrolledAt && nowMs - enrolledAt <= 7 * DAY_MS;
          }
          return true;
        });
        if (hasValidOwnerCourse) return true;
      } catch {
        // Fallback nếu test fixture tối giản thiếu cột
      }
    } else {
      const enrolled = dbAll<{ id: number }>(
        db,
        sql`SELECT id FROM course_enrollments WHERE student_id = ${studentId} LIMIT 1`,
      )[0];
      if (enrolled) return true;
    }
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

function tableColumns(db: unknown, tableName: string): Set<string> {
  try {
    return new Set(
      dbAll<{ name: string }>(db, sql.raw(`PRAGMA table_info(${tableName})`)).map((r) => r.name),
    );
  } catch {
    return new Set();
  }
}

/**
 * Quyền Gia sư AI đi kèm gói đã mở: exam_pack/course_2tier không hết hạn theo enrollment,
 * tripwire_pack chỉ trong 7 ngày từ lúc ghi danh. Bao gồm mua QR, mã lẻ và cấp quyền email lớp.
 */
export function studentHasEnrolledCourseAiAccess(
  db: unknown,
  studentId: number,
  nowMs: number = Date.now(),
): boolean {
  if (!tableExists(db, "course_enrollments") || !tableExists(db, "courses")) return false;
  const courseCols = tableColumns(db, "courses");
  const enrollmentCols = tableColumns(db, "course_enrollments");
  if (!courseCols.has("product_kind")) return false;
  const createdExpr = enrollmentCols.has("created_at") ? "ce.created_at" : "NULL";
  const basicExpr = enrollmentCols.has("basic_enrolled_at") ? "ce.basic_enrolled_at" : "NULL";
  try {
    const rows = dbAll<{
      product_kind: string | null;
      created_at: number | null;
      basic_enrolled_at: number | null;
    }>(
      db,
      sql.raw(`
        SELECT c.product_kind, ${createdExpr} AS created_at, ${basicExpr} AS basic_enrolled_at
        FROM course_enrollments ce
        INNER JOIN courses c ON c.id = ce.course_id
        WHERE ce.student_id = ${Math.trunc(studentId)}
      `),
    );
    return rows.some((row) => {
      const kind = String(row.product_kind ?? "").trim();
      if (kind === "exam_pack" || kind === "course_2tier") return true;
      if (kind !== "tripwire_pack") return false;
      const enrolledAt = Number(row.basic_enrolled_at ?? row.created_at ?? 0);
      return enrolledAt > 0 && nowMs >= enrolledAt && nowMs - enrolledAt <= 7 * DAY_MS;
    });
  } catch {
    return false;
  }
}

export interface StudentPlusSubscriptionRow {
  studentId: number;
  expiresAt: number;
  totalDaysPurchased: number;
  activeTier: StudentPackageTier;
  lastPaidAmountVnd: number;
  lastPaidAt: number | null;
  lastDurationDays: number;
  schoolYear: string;
  updatedAt: number;
}

export function getStudentPlusSubscription(
  db: unknown,
  studentId: number,
): StudentPlusSubscriptionRow | null {
  ensureStudentPlusSchema(db);
  const row = dbAll<{
    student_id: number;
    expires_at: number;
    total_days_purchased: number;
    active_tier?: string | null;
    last_paid_amount_vnd?: number | null;
    last_paid_at?: number | null;
    last_duration_days?: number | null;
    school_year?: string | null;
    updated_at: number;
  }>(
    db,
    sql`SELECT student_id, expires_at, total_days_purchased, active_tier, last_paid_amount_vnd, last_paid_at, last_duration_days, school_year, updated_at FROM student_plus_subscriptions WHERE student_id = ${studentId} LIMIT 1`,
  )[0];
  if (!row) return null;
  return {
    studentId: Number(row.student_id),
    expiresAt: Number(row.expires_at),
    totalDaysPurchased: Number(row.total_days_purchased ?? 0),
    activeTier: normalizePackageTier(row.active_tier),
    lastPaidAmountVnd: Math.max(0, Number(row.last_paid_amount_vnd ?? 0)),
    lastPaidAt: row.last_paid_at ? Number(row.last_paid_at) : null,
    lastDurationDays: Math.max(0, Number(row.last_duration_days ?? 0)),
    schoolYear: (row.school_year ?? "").trim() || currentSchoolYear(),
    updatedAt: Number(row.updated_at ?? 0),
  };
}

/** Tự động điền điểm kiểm tra Toán gần nhất từ trung bình >= 2 đề đã làm khi nâng lên lộ trình. */
function maybeAutoFillRecentMathScore(db: unknown, studentId: number): void {
  if (!tableExists(db, "students") || !tableExists(db, "exam_attempts")) return;
  try {
    const st = dbAll<{ recent_math_score?: number | null }>(
      db,
      sql`SELECT recent_math_score FROM students WHERE id = ${studentId} LIMIT 1`,
    )[0];
    if (!st || (st.recent_math_score !== null && st.recent_math_score !== undefined)) return;
    const attempts = dbAll<{ score: number | null; max_score: number | null }>(
      db,
      sql`
        SELECT score, max_score FROM exam_attempts
        WHERE student_id = ${studentId} AND submitted_at IS NOT NULL AND score IS NOT NULL AND max_score IS NOT NULL AND max_score > 0
        ORDER BY submitted_at DESC
        LIMIT 10
      `,
    );
    if (attempts.length < 2) return;
    const sum10 = attempts.reduce((acc, a) => acc + Math.max(0, Math.min(10, (Number(a.score) / Number(a.max_score)) * 10)), 0);
    const avg10 = Math.round((sum10 / attempts.length) * 10) / 10;
    const d = db as AnyDrizzleDb;
    d.run(sql`UPDATE students SET recent_math_score = ${avg10} WHERE id = ${studentId} AND recent_math_score IS NULL`);
  } catch {
    // Bỏ qua trong DB test tối giản
  }
}

/** Cộng (hoặc trừ) ngày Plus cho học sinh — cộng dồn không mất ngày cũ còn lại, đồng thời cập nhật tầng & dữ liệu tính bù nhảy tầng. */
export function grantStudentPlusDays(
  db: unknown,
  opts: {
    studentId: number;
    deltaDays: number;
    countAsPurchase?: boolean;
    activeTier?: StudentPackageTier;
    paidAmountVnd?: number;
    durationDays?: number;
    schoolYear?: string;
    replaceExpiry?: boolean;
    nowMs?: number;
  },
): { studentId: number; expiresAt: number; totalDaysPurchased: number; activeTier: StudentPackageTier } {
  ensureStudentPlusSchema(db);
  const now = opts.nowMs ?? Date.now();
  const delta = Math.round(opts.deltaDays);
  const existing = getStudentPlusSubscription(db, opts.studentId);
  const currentExpiresAt = existing?.expiresAt ?? 0;

  let nextExpires: number;
  if (opts.replaceExpiry && delta > 0) {
    nextExpires = now + delta * DAY_MS;
  } else if (delta >= 0) {
    nextExpires = Math.max(now, currentExpiresAt) + delta * DAY_MS;
  } else {
    nextExpires = Math.max(0, currentExpiresAt + delta * DAY_MS);
  }
  const addPurchased = opts.countAsPurchase && delta > 0 ? delta : 0;
  const nextTotalPurchased = Math.max(0, (existing?.totalDaysPurchased ?? 0) + addPurchased);

  const existingActive = Boolean(existing && existing.expiresAt > now);
  let nextTier: StudentPackageTier = existing?.activeTier ?? "self_paced_plus";
  if (opts.activeTier) {
    if (!existingActive || opts.replaceExpiry || tierRank(opts.activeTier) >= tierRank(nextTier)) {
      nextTier = opts.activeTier;
    }
  } else if (!existing) {
    nextTier = "self_paced_plus";
  }

  const nextPaidAmount =
    opts.paidAmountVnd !== undefined && opts.paidAmountVnd > 0
      ? Math.round(opts.paidAmountVnd)
      : (existing?.lastPaidAmountVnd ?? 0);
  const nextPaidAt =
    opts.paidAmountVnd !== undefined && opts.paidAmountVnd > 0
      ? now
      : (existing?.lastPaidAt ?? null);
  const nextDurationDays =
    opts.durationDays !== undefined && opts.durationDays > 0
      ? Math.round(opts.durationDays)
      : delta > 0
        ? delta
        : (existing?.lastDurationDays ?? 0);
  const nextSchoolYear = (opts.schoolYear ?? "").trim() || currentSchoolYear(now);

  const d = db as AnyDrizzleDb;
  d.run(sql`
    INSERT INTO student_plus_subscriptions (
      student_id, expires_at, total_days_purchased, active_tier, last_paid_amount_vnd, last_paid_at, last_duration_days, school_year, updated_at
    )
    VALUES (
      ${opts.studentId}, ${nextExpires}, ${nextTotalPurchased}, ${nextTier}, ${nextPaidAmount}, ${nextPaidAt}, ${nextDurationDays}, ${nextSchoolYear}, ${now}
    )
    ON CONFLICT(student_id) DO UPDATE SET
      expires_at = excluded.expires_at,
      total_days_purchased = excluded.total_days_purchased,
      active_tier = excluded.active_tier,
      last_paid_amount_vnd = excluded.last_paid_amount_vnd,
      last_paid_at = excluded.last_paid_at,
      last_duration_days = excluded.last_duration_days,
      school_year = excluded.school_year,
      updated_at = excluded.updated_at
  `);

  if (tableExists(db, "students")) {
    try {
      if (nextTier === "self_paced_plus" && opts.replaceExpiry) {
        d.run(sql`UPDATE students SET learning_mode = 'roadmap' WHERE id = ${opts.studentId}`);
        maybeAutoFillRecentMathScore(db, opts.studentId);
      } else if ((nextTier === "exam_only" || nextTier === "exam_pro") && opts.activeTier) {
        d.run(sql`UPDATE students SET learning_mode = 'exam_only' WHERE id = ${opts.studentId} AND COALESCE(commitment_completed, 0) = 0`);
      }
    } catch {
      // Bỏ qua nếu bảng students tối giản thiếu cột
    }
  }

  return {
    studentId: opts.studentId,
    expiresAt: nextExpires,
    totalDaysPurchased: nextTotalPurchased,
    activeTier: nextTier,
  };
}

/** Tổng hợp quyền 4 tầng (OR-union của lớp học, gói Plus còn hạn và khóa học/bộ đề đã ghi danh). */
export function resolveStudentEntitlements(
  db: unknown,
  student: { id: number; learningMode?: string | null },
  nowMs: number = Date.now(),
): StudentEntitlementsResult {
  ensureStudentPlusSchema(db);
  const activeSchoolYear = currentSchoolYear(nowMs);
  let effectiveTier: EffectiveStudentTier = "free";
  let enrolledClassCount = 0;

  const promoteTier = (candidate: EffectiveStudentTier) => {
    if (tierRank(candidate) > tierRank(effectiveTier)) {
      effectiveTier = candidate;
    }
  };

  // (a) Kiểm tra lớp học đã duyệt trong class_memberships (S4 v9.9: lớp GV ngoài owner_id > 0 KHÔNG tự nâng lên class_full toàn sàn!)
  if (tableExists(db, "class_memberships")) {
    try {
      const approved = dbAll<{ cnt: number }>(
        db,
        sql`SELECT COUNT(*) AS cnt FROM class_memberships WHERE student_id = ${student.id} AND status = 'approved'`,
      )[0];
      enrolledClassCount = Math.max(0, Number(approved?.cnt ?? 0));
      if (enrolledClassCount > 0 && tableExists(db, "courses")) {
        const ownerClass = dbAll<{ cnt: number }>(
          db,
          sql`SELECT COUNT(*) AS cnt FROM class_memberships cm INNER JOIN courses c ON c.id = cm.course_id WHERE cm.student_id = ${student.id} AND cm.status = 'approved' AND c.owner_id = 0`,
        )[0];
        if (Number(ownerClass?.cnt ?? 0) > 0) {
          promoteTier("class_full");
        }
      }
    } catch {
      // Bỏ qua
    }
  }

  // (a2) Hợp nhất đa dòng student_entitlements (Hợp đồng v9.9: MAX ai_tier trên các dòng active & còn hạn)
  if (tableExists(db, "student_entitlements")) {
    try {
      const v99Rows = dbAll<{ ai_tier: string }>(
        db,
        sql`SELECT ai_tier FROM student_entitlements WHERE student_id = ${student.id} AND status = 'active' AND expires_at_ms > ${nowMs}`,
      );
      for (const r of v99Rows) {
        const t = String(r.ai_tier ?? "").trim();
        if (t === "exam_only" || t === "exam_pro" || t === "self_paced_plus") {
          promoteTier(t);
        }
      }
    } catch {}
  }

  // (b) Kiểm tra gói student_plus_subscriptions còn hạn
  const sub = getStudentPlusSubscription(db, student.id);
  if (sub && sub.expiresAt > nowMs) {
    promoteTier(sub.activeTier);
  }

  // (c) Kiểm tra course_enrollments gắn với courses (chỉ khóa của Owner owner_id=0; tôn trọng hạn 7 ngày của tripwire_pack & không đội nhầm class_full)
  let featureOverrides: Record<string, unknown> = {};
  const hasEnrolledCourseAiAccess = studentHasEnrolledCourseAiAccess(db, student.id, nowMs);
  if (tableExists(db, "course_enrollments") && tableExists(db, "courses")) {
    try {
      const courseCols = tableColumns(db, "courses");
      const enrollmentCols = tableColumns(db, "course_enrollments");
      const ownerExpr = courseCols.has("owner_id") ? "COALESCE(c.owner_id, 0)" : "0";
      const ptExpr = courseCols.has("package_tier") ? "c.package_tier" : "NULL";
      const kindExpr = courseCols.has("product_kind") ? "c.product_kind" : "NULL";
      const featExpr = courseCols.has("features_json") ? "c.features_json" : "NULL";
      const createdExpr = enrollmentCols.has("created_at") ? "ce.created_at" : "NULL";
      const basicExpr = enrollmentCols.has("basic_enrolled_at") ? "ce.basic_enrolled_at" : "NULL";
      const enrolledCourses = dbAll<{
        owner_id?: number | null;
        package_tier?: string | null;
        product_kind?: string | null;
        features_json?: string | null;
        created_at?: number | null;
        basic_enrolled_at?: number | null;
      }>(
        db,
        sql.raw(`
          SELECT ${ownerExpr} AS owner_id, ${ptExpr} AS package_tier, ${kindExpr} AS product_kind,
                 ${featExpr} AS features_json, ${createdExpr} AS created_at, ${basicExpr} AS basic_enrolled_at
          FROM course_enrollments ce
          INNER JOIN courses c ON c.id = ce.course_id
          WHERE ce.student_id = ${Math.trunc(student.id)}
        `),
      );
      let hasActiveEnrolledCourse = false;
      for (const c of enrolledCourses) {
        // Không để khóa/lớp của giáo viên ngoài (owner_id > 0) tự thăng hạng Plus toàn sàn!
        if (Number(c.owner_id ?? 0) > 0) continue;
        const kind = String(c.product_kind ?? "").trim();
        const pt = String(c.package_tier ?? "").trim();
        if (kind === "tripwire_pack") {
          const enrolledAt = Number(c.basic_enrolled_at ?? c.created_at ?? 0);
          if (enrolledAt > 0 && nowMs >= enrolledAt && nowMs - enrolledAt <= 7 * DAY_MS) {
            promoteTier("exam_pro");
            hasActiveEnrolledCourse = true;
          }
        } else if (kind === "exam_pack") {
          promoteTier(pt === "exam_only" ? "exam_only" : "exam_pro");
          hasActiveEnrolledCourse = true;
        } else if (kind === "course_2tier" || kind === "self_paced_course") {
          promoteTier("self_paced_plus");
          hasActiveEnrolledCourse = true;
        } else if (pt === "exam_only" || pt === "exam_pro" || pt === "self_paced_plus" || pt === "class_full") {
          promoteTier(pt);
          hasActiveEnrolledCourse = true;
        } else {
          promoteTier("class_full");
          hasActiveEnrolledCourse = true;
        }
        if (c.features_json && c.features_json.trim().startsWith("{")) {
          try {
            const parsed = JSON.parse(c.features_json) as Record<string, unknown>;
            for (const [k, v] of Object.entries(parsed)) {
              if (v === true) featureOverrides[k] = true;
            }
          } catch {
            // Bỏ qua JSON lỗi
          }
        }
      }
      if (hasActiveEnrolledCourse) {
        featureOverrides.showClassTab = true;
      }
    } catch {
      // Bỏ qua
    }
  }

  let rawLearningMode = student.learningMode;
  if (!rawLearningMode && tableExists(db, "students")) {
    try {
      const row = dbAll<{ learning_mode?: string | null }>(
        db,
        sql`SELECT learning_mode FROM students WHERE id = ${student.id} LIMIT 1`,
      )[0];
      rawLearningMode = row?.learning_mode ?? null;
    } catch {
      rawLearningMode = null;
    }
  }
  const resolvedTier = effectiveTier as EffectiveStudentTier;
  const learningMode: StudentLearningMode = rawLearningMode === "exam_only" ? "exam_only" : "roadmap";
  const isPureExamTier = resolvedTier === "exam_only" || resolvedTier === "exam_pro";

  const entitlements: StudentEntitlements = {
    skipMandatoryCommitment: learningMode === "exam_only" || isPureExamTier,
    skipMandatoryExamDate: learningMode === "exam_only" || isPureExamTier,
    hideBlueprintPrompt: learningMode === "exam_only" || isPureExamTier,
    showTodayTab: learningMode === "roadmap" && !isPureExamTier,
    showVideoTab: Boolean(featureOverrides.showVideoTab) || resolvedTier !== "exam_only",
    showAskTab: Boolean(featureOverrides.showAskTab) || resolvedTier !== "exam_only",
    showClassTab: Boolean(featureOverrides.showClassTab) || resolvedTier === "class_full" || enrolledClassCount > 0,
    allowSimilarBankDrill: true,
    allowAiSimilarGen:
      hasEnrolledCourseAiAccess ||
      Boolean(featureOverrides.allowAiSimilarGen) ||
      resolvedTier === "exam_pro" ||
      resolvedTier === "self_paced_plus" ||
      resolvedTier === "class_full",
  };

  return {
    effectiveTier: resolvedTier,
    learningMode,
    entitlements,
    activeSchoolYear,
    enrolledClassCount,
  };
}

/** Đảm bảo có tài khoản students cho đơn đã thanh toán (tự tạo nếu khách chưa đăng nhập & email mới). */
export function ensureStudentForPaidOrder(
  db: unknown,
  opts: {
    studentId: number;
    email: string;
    name: string;
    guestGrade?: string;
    packageTier?: string;
    nowMs?: number;
  },
): { studentId: number; created: boolean } {
  ensureStudentPlusSchema(db);
  const now = opts.nowMs ?? Date.now();
  const d = db as AnyDrizzleDb;
  const normalizedEmail = opts.email.trim().toLowerCase();
  const tier = String(opts.packageTier ?? "").trim();
  const defaultLearningMode: StudentLearningMode =
    tier === "exam_only" || tier === "exam_pro" ? "exam_only" : "roadmap";

  if (opts.studentId > 0) {
    if (tableExists(db, "students") && defaultLearningMode === "exam_only") {
      try {
        d.run(sql`UPDATE students SET learning_mode = 'exam_only' WHERE id = ${opts.studentId} AND COALESCE(commitment_completed, 0) = 0`);
      } catch {
        // Bỏ qua
      }
    }
    return { studentId: opts.studentId, created: false };
  }

  if (!tableExists(db, "students")) {
    return { studentId: 0, created: false };
  }

  if (normalizedEmail) {
    const existing = dbAll<{ id: number; commitment_completed?: number | null }>(
      db,
      sql`SELECT id, commitment_completed FROM students WHERE LOWER(TRIM(email)) = ${normalizedEmail} LIMIT 1`,
    )[0];
    if (existing) {
      if (defaultLearningMode === "exam_only" && !existing.commitment_completed) {
        try {
          d.run(sql`UPDATE students SET learning_mode = 'exam_only' WHERE id = ${existing.id}`);
        } catch {
          // Bỏ qua
        }
      }
      return { studentId: Number(existing.id), created: false };
    }
  }

  const displayName = opts.name.trim() || (normalizedEmail ? normalizedEmail.split("@")[0] : "Học sinh") || "Học sinh";
  const cleanGrade = ["10", "11", "12"].includes((opts.guestGrade ?? "").trim())
    ? (opts.guestGrade ?? "").trim()
    : "12";
  const randomCodeHash = sha256Hex(`auto-student-${randomBytes(16).toString("hex")}-${now}`);

  d.run(sql`
    INSERT INTO students (
      name, email, grade, class_name, access_code_hash, password_hash, learning_mode, created_at
    ) VALUES (
      ${displayName}, ${normalizedEmail || null}, ${cleanGrade}, '', ${randomCodeHash}, NULL, ${defaultLearningMode}, ${now}
    )
  `);
  const inserted = dbAll<{ id: number }>(
    db,
    sql`SELECT id FROM students WHERE access_code_hash = ${randomCodeHash} ORDER BY id DESC LIMIT 1`,
  )[0];
  if (!inserted) {
    throw new Error("Không tạo được tài khoản học sinh tự động cho đơn đã thanh toán.");
  }
  return { studentId: Number(inserted.id), created: true };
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
          unlockedCasioSkillsCount: 0,
          unlockedCasioSkillCodes: [],
          aiTurnsUsed: 0,
          essayAiGradesUsed: 0,
          deepQuestionsCount: 0,
          deepQuestionKeys: [],
          quickAskUsed: 0,
          quickAskOffTopicCount: 0,
          quickAskLockedUntil: null,
        };

  const sub = studentId !== null ? getStudentPlusSubscription(db, studentId) : null;
  const subActive = Boolean(sub && sub.expiresAt > nowMs);

  const compliance = getComplianceIfInitialized(db);
  const commerceMode: CommerceMode = compliance?.commerceMode ?? "live";
  const studentPlusSalesEnabled = compliance ? compliance.enableStudentPlusSales : true;
  const hiddenByCompliance = commerceMode === "hidden" || !studentPlusSalesEnabled;
  const reviewFreeByCompliance = commerceMode === "review";

  let isPlus = false;
  let source: StudentPlusSource = "none";
  let expiresAt: number | null = subActive ? sub!.expiresAt : null;

  const hasEnrolledCourseAiAccess =
    studentId !== null && studentHasEnrolledCourseAiAccess(db, studentId, nowMs);
  if (subActive && sub && !(!settings.billingEnabled || hiddenByCompliance || reviewFreeByCompliance)) {
    isPlus = true;
    source = "subscription";
    expiresAt = sub.expiresAt;
  } else if (hasEnrolledCourseAiAccess) {
    isPlus = true;
    source = "enrolled_course";
  } else if (!settings.billingEnabled || hiddenByCompliance || reviewFreeByCompliance) {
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
    billingEnabled: hiddenByCompliance ? false : settings.billingEnabled,
    commerceMode,
    isPlus,
    source,
    expiresAt,
    quotasToday,
    limits: {
      freeExamsPerDay: settings.freeExamsPerDay,
      freeExplanationsPerDay: settings.freeExplanationsPerDay,
      freeAiTurnsPerDay: settings.freeAiTurnsPerDay,
      lockAdvancedFormulas: settings.lockAdvancedFormulas,
      lockAdvancedCasio: settings.lockAdvancedCasio,
      freeCasioPlusUnlocksPerDay: settings.freeCasioPlusUnlocksPerDay,
      plusAiTurnsPerDay: hasEnrolledCourseAiAccess ? Math.max(settings.plusAiTurnsPerDay, 35) : settings.plusAiTurnsPerDay,
      plusEssayAiGradesPerDay: settings.plusEssayAiGradesPerDay,
      stepTutorEnabled: settings.stepTutorEnabled,
      stepTutorMinLevel: settings.stepTutorMinLevel,
      freeDeepQuestionsPerDay: settings.freeDeepQuestionsPerDay,
      plusDeepQuestionsPerDay: hasEnrolledCourseAiAccess ? Math.max(settings.plusDeepQuestionsPerDay, 35) : settings.plusDeepQuestionsPerDay,
      maxTurnsPerDeepQuestion: hasEnrolledCourseAiAccess ? Math.max(settings.maxTurnsPerDeepQuestion, 8) : settings.maxTurnsPerDeepQuestion,
      freeQuickAskDailyLimit: settings.freeQuickAskDailyLimit,
      plusQuickAskDailyLimit: hasEnrolledCourseAiAccess ? Math.max(settings.plusQuickAskDailyLimit, 20) : settings.plusQuickAskDailyLimit,
    },
    packages: settings.packages,
  };
}

export interface QuickAskQuotaState {
  allowed: boolean;
  reason?: "LOCKED_OFF_TOPIC" | "NEED_PLUS_UPGRADE" | "PLUS_DAILY_CAP";
  isPlus: boolean;
  billingEnabled: boolean;
  used: number;
  limit: number;
  remaining: number;
  offTopicCount: number;
  lockedUntil: number | null;
  lockRemainingSec: number;
}

export const QUICK_ASK_OFF_TOPIC_MAX_STRIKES = 5;
export const QUICK_ASK_OFF_TOPIC_LOCK_MS = 15 * 60 * 1000;

export function getQuickAskQuotaState(
  db: unknown,
  studentId: number,
  nowMs: number = Date.now(),
): QuickAskQuotaState {
  const status = getStudentPlusStatus(db, studentId, nowMs);
  const limit = status.isPlus ? status.limits.plusQuickAskDailyLimit : status.limits.freeQuickAskDailyLimit;
  const used = status.quotasToday.quickAskUsed;
  const remaining = Math.max(0, limit - used);
  const offTopicCount = status.quotasToday.quickAskOffTopicCount;
  const lockedUntil = status.quotasToday.quickAskLockedUntil;
  const lockRemainingSec = lockedUntil && lockedUntil > nowMs ? Math.ceil((lockedUntil - nowMs) / 1000) : 0;

  if (lockRemainingSec > 0) {
    return {
      allowed: false,
      reason: "LOCKED_OFF_TOPIC",
      isPlus: status.isPlus,
      billingEnabled: status.billingEnabled,
      used,
      limit,
      remaining,
      offTopicCount,
      lockedUntil,
      lockRemainingSec,
    };
  }
  if (used >= limit) {
    return {
      allowed: false,
      reason: status.isPlus ? "PLUS_DAILY_CAP" : "NEED_PLUS_UPGRADE",
      isPlus: status.isPlus,
      billingEnabled: status.billingEnabled,
      used,
      limit,
      remaining: 0,
      offTopicCount,
      lockedUntil: null,
      lockRemainingSec: 0,
    };
  }
  return {
    allowed: true,
    isPlus: status.isPlus,
    billingEnabled: status.billingEnabled,
    used,
    limit,
    remaining,
    offTopicCount,
    lockedUntil: null,
    lockRemainingSec: 0,
  };
}

/** Chỉ trừ 1 lượt Hỏi liền sau khi AI xác nhận đúng môn Toán và trả lời thành công. */
export function consumeQuickAskQuota(
  db: unknown,
  studentId: number,
  nowMs: number = Date.now(),
): QuickAskQuotaState {
  ensureStudentPlusSchema(db);
  const dateVn = currentDateVn(nowMs);
  ensureDailyQuotaRow(db, studentId, dateVn);
  const d = db as AnyDrizzleDb;
  d.run(sql`
    UPDATE student_daily_quota_usage
    SET quick_ask_used = quick_ask_used + 1
    WHERE student_id = ${studentId} AND date_vn = ${dateVn}
  `);
  return getQuickAskQuotaState(db, studentId, nowMs);
}

/** Ghi nhận 1 lần hỏi ngoài môn Toán (không trừ lượt; quá 5 lần/ngày khóa tạm 15 phút). */
export function recordQuickAskOffTopicStrike(
  db: unknown,
  studentId: number,
  nowMs: number = Date.now(),
): QuickAskQuotaState {
  ensureStudentPlusSchema(db);
  const dateVn = currentDateVn(nowMs);
  ensureDailyQuotaRow(db, studentId, dateVn);
  const current = getStudentDailyQuotaUsage(db, studentId, dateVn);
  const nextCount = current.quickAskOffTopicCount + 1;
  const nextLock = nextCount >= QUICK_ASK_OFF_TOPIC_MAX_STRIKES ? nowMs + QUICK_ASK_OFF_TOPIC_LOCK_MS : current.quickAskLockedUntil;
  const d = db as AnyDrizzleDb;
  d.run(sql`
    UPDATE student_daily_quota_usage
    SET quick_ask_off_topic_count = ${nextCount},
        quick_ask_locked_until = ${nextLock}
    WHERE student_id = ${studentId} AND date_vn = ${dateVn}
  `);
  return getQuickAskQuotaState(db, studentId, nowMs);
}

/**
 * Kiểm tra & ghi nhận mở phiên Trợ giảng Hỏi sâu theo TỪNG CÂU / VIDEO ("bank:123", "library:45", "video:12").
 * Hỏi tiếp nhiều lượt trong cùng câu đã mở trong ngày KHÔNG trừ sang câu mới.
 */
export function checkAndOpenDeepQuestionQuota(
  db: unknown,
  studentId: number,
  targetKey: string,
  nowMs: number = Date.now(),
): {
  allowed: boolean;
  reason?: "disabled" | "NEED_PLUS_UPGRADE" | "plus_cap";
  isPlus: boolean;
  alreadyOpened: boolean;
  used: number;
  limit: number;
  maxTurnsPerQuestion: number;
} {
  const status = getStudentPlusStatus(db, studentId, nowMs);
  if (!status.limits.stepTutorEnabled) {
    return {
      allowed: false,
      reason: "disabled",
      isPlus: status.isPlus,
      alreadyOpened: false,
      used: status.quotasToday.deepQuestionsCount,
      limit: 0,
      maxTurnsPerQuestion: status.limits.maxTurnsPerDeepQuestion,
    };
  }
  const keys = status.quotasToday.deepQuestionKeys;
  const limit = !status.billingEnabled
    ? 999_999
    : status.isPlus
      ? status.limits.plusDeepQuestionsPerDay
      : status.limits.freeDeepQuestionsPerDay;

  if (keys.includes(targetKey)) {
    return {
      allowed: true,
      isPlus: status.isPlus,
      alreadyOpened: true,
      used: keys.length,
      limit,
      maxTurnsPerQuestion: status.limits.maxTurnsPerDeepQuestion,
    };
  }

  if (keys.length >= limit) {
    return {
      allowed: false,
      reason: status.isPlus ? "plus_cap" : "NEED_PLUS_UPGRADE",
      isPlus: status.isPlus,
      alreadyOpened: false,
      used: keys.length,
      limit,
      maxTurnsPerQuestion: status.limits.maxTurnsPerDeepQuestion,
    };
  }

  const nextKeys = [...keys, targetKey];
  const dateVn = currentDateVn(nowMs);
  ensureDailyQuotaRow(db, studentId, dateVn);
  const d = db as AnyDrizzleDb;
  d.run(sql`
    UPDATE student_daily_quota_usage
    SET deep_question_keys_json = ${JSON.stringify(nextKeys)}
    WHERE student_id = ${studentId} AND date_vn = ${dateVn}
  `);
  return {
    allowed: true,
    isPlus: status.isPlus,
    alreadyOpened: false,
    used: nextKeys.length,
    limit,
    maxTurnsPerQuestion: status.limits.maxTurnsPerDeepQuestion,
  };
}

export type StepTutorTargetKind = "bank" | "library" | "lesson" | "video";

export interface StepTutorMessage {
  role: "student" | "tutor";
  text: string;
  locatedStep?: string;
  checkQuestion?: string;
  onTopic?: boolean;
  timestampSec?: number | null;
  at: number;
}

export interface StepTutorSessionRow {
  id: number;
  studentId: number;
  targetKind: StepTutorTargetKind;
  targetId: number;
  videoTimestampSec: number | null;
  focusedStepTex: string;
  messages: StepTutorMessage[];
  understood: boolean;
  offTopicStrikes: number;
  lockedUntil: number | null;
  createdAt: number;
  updatedAt: number;
}

function mapStepTutorSession(r: {
  id: number;
  student_id: number;
  target_kind: string;
  target_id: number;
  video_timestamp_sec: number | null;
  focused_step_tex: string;
  messages_json: string;
  understood: number;
  off_topic_strikes: number;
  locked_until: number | null;
  created_at: number;
  updated_at: number;
}): StepTutorSessionRow {
  let messages: StepTutorMessage[] = [];
  try {
    const parsed = JSON.parse(r.messages_json);
    if (Array.isArray(parsed)) messages = parsed as StepTutorMessage[];
  } catch {
    messages = [];
  }
  return {
    id: Number(r.id),
    studentId: Number(r.student_id),
    targetKind: (r.target_kind as StepTutorTargetKind) ?? "bank",
    targetId: Number(r.target_id),
    videoTimestampSec: r.video_timestamp_sec !== null && r.video_timestamp_sec !== undefined ? Number(r.video_timestamp_sec) : null,
    focusedStepTex: r.focused_step_tex ?? "",
    messages,
    understood: Boolean(r.understood),
    offTopicStrikes: Number(r.off_topic_strikes ?? 0),
    lockedUntil: r.locked_until !== null && r.locked_until !== undefined ? Number(r.locked_until) : null,
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
  };
}

export function getOrCreateStepTutorSession(
  db: unknown,
  opts: {
    studentId: number;
    targetKind: StepTutorTargetKind;
    targetId: number;
    sessionId?: number;
    videoTimestampSec?: number | null;
    focusedStepTex?: string;
  },
): StepTutorSessionRow {
  ensureStudentPlusSchema(db);
  if (opts.sessionId) {
    const found = dbAll<{
      id: number; student_id: number; target_kind: string; target_id: number;
      video_timestamp_sec: number | null; focused_step_tex: string; messages_json: string;
      understood: number; off_topic_strikes: number; locked_until: number | null;
      created_at: number; updated_at: number;
    }>(
      db,
      sql`SELECT * FROM step_tutor_sessions WHERE id = ${opts.sessionId} AND student_id = ${opts.studentId} LIMIT 1`,
    )[0];
    if (found) return mapStepTutorSession(found);
  }
  const latest = dbAll<{
    id: number; student_id: number; target_kind: string; target_id: number;
    video_timestamp_sec: number | null; focused_step_tex: string; messages_json: string;
    understood: number; off_topic_strikes: number; locked_until: number | null;
    created_at: number; updated_at: number;
  }>(
    db,
    sql`
      SELECT * FROM step_tutor_sessions
      WHERE student_id = ${opts.studentId}
        AND target_kind = ${opts.targetKind}
        AND target_id = ${opts.targetId}
      ORDER BY id DESC
      LIMIT 1
    `,
  )[0];
  if (latest) return mapStepTutorSession(latest);

  // Đảm bảo bảng mã giảm giá & cột lưu vết trên orders/student_plus_orders luôn sẵn sàng
  ensurePromoSchema(db);

  const now = Date.now();
  const ts = opts.videoTimestampSec ?? null;
  const focus = (opts.focusedStepTex ?? "").slice(0, 1200);
  const d = db as AnyDrizzleDb;
  d.run(sql`
    INSERT INTO step_tutor_sessions (
      student_id, target_kind, target_id, video_timestamp_sec, focused_step_tex,
      messages_json, understood, off_topic_strikes, locked_until, created_at, updated_at
    ) VALUES (
      ${opts.studentId}, ${opts.targetKind}, ${opts.targetId}, ${ts}, ${focus},
      '[]', 0, 0, NULL, ${now}, ${now}
    )
  `);
  const created = dbAll<{
    id: number; student_id: number; target_kind: string; target_id: number;
    video_timestamp_sec: number | null; focused_step_tex: string; messages_json: string;
    understood: number; off_topic_strikes: number; locked_until: number | null;
    created_at: number; updated_at: number;
  }>(
    db,
    sql`
      SELECT * FROM step_tutor_sessions
      WHERE student_id = ${opts.studentId}
        AND target_kind = ${opts.targetKind}
        AND target_id = ${opts.targetId}
      ORDER BY id DESC
      LIMIT 1
    `,
  )[0];
  if (!created) throw new Error("Không khởi tạo được phiên trợ giảng hỏi sâu.");
  return mapStepTutorSession(created);
}

export function saveStepTutorSession(
  db: unknown,
  opts: {
    sessionId: number;
    studentId: number;
    videoTimestampSec?: number | null;
    focusedStepTex?: string;
    messages: StepTutorMessage[];
    understood?: boolean;
    offTopicStrikes: number;
    lockedUntil: number | null;
  },
): void {
  ensureStudentPlusSchema(db);
  // Đảm bảo bảng mã giảm giá & cột lưu vết trên orders/student_plus_orders luôn sẵn sàng
  ensurePromoSchema(db);

  const now = Date.now();
  const d = db as AnyDrizzleDb;
  const msgJson = JSON.stringify(opts.messages.slice(-40));
  d.run(sql`
    UPDATE step_tutor_sessions
    SET video_timestamp_sec = COALESCE(${opts.videoTimestampSec ?? null}, video_timestamp_sec),
        focused_step_tex = CASE WHEN ${opts.focusedStepTex ?? ""} != '' THEN ${(opts.focusedStepTex ?? "").slice(0, 1200)} ELSE focused_step_tex END,
        messages_json = ${msgJson},
        understood = ${opts.understood ? 1 : 0},
        off_topic_strikes = ${Math.max(0, Math.floor(opts.offTopicStrikes))},
        locked_until = ${opts.lockedUntil},
        updated_at = ${now}
    WHERE id = ${opts.sessionId} AND student_id = ${opts.studentId}
  `);
}

export function markStepTutorSessionUnderstood(
  db: unknown,
  opts: { sessionId: number; studentId: number },
): { ok: boolean; sessionId: number } {
  ensureStudentPlusSchema(db);
  // Đảm bảo bảng mã giảm giá & cột lưu vết trên orders/student_plus_orders luôn sẵn sàng
  ensurePromoSchema(db);

  const now = Date.now();
  const d = db as AnyDrizzleDb;
  d.run(sql`
    UPDATE step_tutor_sessions
    SET understood = 1, updated_at = ${now}
    WHERE id = ${opts.sessionId} AND student_id = ${opts.studentId}
  `);
  return { ok: true, sessionId: opts.sessionId };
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

/** Mở khóa 1 chuyên đề Casio tầng plus trong ngày cho học sinh Free (mở lại cùng mã trong ngày không trừ thêm lượt). */
export function checkAndUnlockCasioSkillQuota(
  db: unknown,
  studentId: number,
  skillCode: string,
  nowMs: number = Date.now(),
): {
  allowed: boolean;
  isPlus: boolean;
  alreadyUnlocked: boolean;
  used: number;
  limit: number;
  remaining: number;
} {
  const cleanCode = String(skillCode ?? "").trim().toUpperCase();
  const status = getStudentPlusStatus(db, studentId, nowMs);
  const codes = status.quotasToday.unlockedCasioSkillCodes.map((c) => c.toUpperCase());
  if (status.isPlus || !status.billingEnabled || !status.limits.lockAdvancedCasio) {
    return {
      allowed: true,
      isPlus: true,
      alreadyUnlocked: true,
      used: codes.length,
      limit: 999_999,
      remaining: 999_999,
    };
  }
  const limit = status.limits.freeCasioPlusUnlocksPerDay;
  if (codes.includes(cleanCode)) {
    return {
      allowed: true,
      isPlus: false,
      alreadyUnlocked: true,
      used: codes.length,
      limit,
      remaining: Math.max(0, limit - codes.length),
    };
  }
  if (codes.length >= limit) {
    return {
      allowed: false,
      isPlus: false,
      alreadyUnlocked: false,
      used: codes.length,
      limit,
      remaining: 0,
    };
  }
  const nextCodes = [...codes, cleanCode];
  const dateVn = currentDateVn(nowMs);
  ensureDailyQuotaRow(db, studentId, dateVn);
  const d = db as AnyDrizzleDb;
  d.run(sql`
    UPDATE student_daily_quota_usage
    SET unlocked_casio_skills_json = ${JSON.stringify(nextCodes)}
    WHERE student_id = ${studentId} AND date_vn = ${dateVn}
  `);
  return {
    allowed: true,
    isPlus: false,
    alreadyUnlocked: false,
    used: nextCodes.length,
    limit,
    remaining: Math.max(0, limit - nextCodes.length),
  };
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
    guestGrade?: string;
    claimTokenHash?: string;
    emailExistedAtCreate?: boolean;
    upgradeFromTier?: string;
    upgradeCreditVnd?: number;
    overrideAmountVnd?: number;
    promoCode?: string;
    originalAmountVnd?: number;
    discountAmountVnd?: number;
  },
) {
  ensureStudentPlusSchema(db);
  const settings = getStudentPlusSettings(db);
  const enabledPkgs = settings.packages.filter((p) => p.enabled);
  const normalizedPkgId =
    opts.packageId === "plus7" || opts.packageId === "tripwire_7d" ? "plus14" : opts.packageId;
  const pkg =
    enabledPkgs.find((p) => p.id === opts.packageId || p.id === normalizedPkgId) ??
    settings.packages.find((p) => p.id === opts.packageId || p.id === normalizedPkgId) ??
    enabledPkgs[0] ??
    settings.packages[0];
  if (!pkg) throw new Error("Chưa có gói Học sinh Plus hợp lệ.");

  const pkgTier = normalizePackageTier(pkg.tier, pkg.id, pkg.days);
  const originalAmountVnd = Math.max(0, Math.round(opts.originalAmountVnd ?? pkg.amountVnd));
  const discountAmountVnd = Math.max(0, Math.round(opts.discountAmountVnd ?? 0));
  const promoCode = (opts.promoCode ?? "").trim().toUpperCase();
  const effectiveAmountVnd =
    opts.overrideAmountVnd !== undefined && opts.overrideAmountVnd >= 10_000
      ? Math.round(opts.overrideAmountVnd)
      : Math.max(10_000, originalAmountVnd - discountAmountVnd);
  const orderCode = generateUniqueOrderCodeAcrossAllTables(db);
  // Đảm bảo bảng mã giảm giá & cột lưu vết trên orders/student_plus_orders luôn sẵn sàng
  ensurePromoSchema(db);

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
        amount: effectiveAmountVnd,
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
          amountVnd: effectiveAmountVnd,
          description: `Thanh toan don hang ${orderCode}`,
          origin,
          returnQueryPrefix: "/?plus=1",
        })
      : null;

  const d = db as AnyDrizzleDb;
  const guestGrade = (opts.guestGrade ?? "").trim();
  const claimTokenHash = (opts.claimTokenHash ?? "").trim();
  const emailExisted = opts.emailExistedAtCreate ? 1 : 0;
  const upgradeFromTier = (opts.upgradeFromTier ?? "").trim();
  const upgradeCreditVnd = Math.max(0, Math.round(opts.upgradeCreditVnd ?? 0));
  d.run(sql`
    INSERT INTO student_plus_orders (
      order_code, student_id, student_email, student_name, package_id, package_label,
      duration_days, amount_vnd, received_vnd, status, expires_at, created_at,
      guest_grade, package_tier, claim_token_hash, email_existed_at_create, upgrade_from_tier, upgrade_credit_vnd,
      promo_code, original_amount_vnd, discount_amount_vnd
    ) VALUES (
      ${orderCode}, ${opts.studentId}, ${opts.studentEmail}, ${opts.studentName},
      ${pkg.id}, ${pkg.label}, ${pkg.days}, ${effectiveAmountVnd}, 0, 'pending', ${expiresAt}, ${now},
      ${guestGrade}, ${pkgTier}, ${claimTokenHash}, ${emailExisted}, ${upgradeFromTier}, ${upgradeCreditVnd},
      ${promoCode}, ${originalAmountVnd}, ${discountAmountVnd}
    )
  `);

  return {
    orderCode,
    packageId: pkg.id,
    packageLabel: pkg.label,
    packageTier: pkgTier,
    durationDays: pkg.days,
    amountVnd: effectiveAmountVnd,
    originalAmountVnd,
    discountAmountVnd,
    promoCode,
    upgradeCreditVnd,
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

function activatePaidStudentPlusOrder(
  db: unknown,
  row: {
    id: number;
    order_code?: string | null;
    student_id: number;
    student_email?: string | null;
    student_name?: string | null;
    guest_grade?: string | null;
    package_id?: string | null;
    package_label?: string | null;
    package_tier?: string | null;
    duration_days: number;
    amount_vnd: number;
    original_amount_vnd?: number | null;
    discount_amount_vnd?: number | null;
    promo_code?: string | null;
    upgrade_from_tier?: string | null;
    upgrade_credit_vnd?: number | null;
  },
  now: number,
) {
  const pkgTier = normalizePackageTier(row.package_tier, row.package_id ?? undefined, Number(row.duration_days));
  const resolved = ensureStudentForPaidOrder(db, {
    studentId: Number(row.student_id ?? 0),
    email: row.student_email ?? "",
    name: row.student_name ?? "",
    guestGrade: row.guest_grade ?? "",
    packageTier: pkgTier,
    nowMs: now,
  });
  const d = db as AnyDrizzleDb;
  if (resolved.studentId > 0 && resolved.studentId !== Number(row.student_id ?? 0)) {
    d.run(sql`UPDATE student_plus_orders SET student_id = ${resolved.studentId} WHERE id = ${row.id}`);
  }
  const isUpgrade = Boolean((row.upgrade_from_tier ?? "").trim());
  const effectivePaidBasis = Number(row.amount_vnd) + Math.max(0, Number(row.upgrade_credit_vnd ?? 0));
  const granted = grantStudentPlusDays(db, {
    studentId: resolved.studentId,
    deltaDays: Number(row.duration_days),
    countAsPurchase: true,
    activeTier: pkgTier,
    paidAmountVnd: effectivePaidBasis,
    durationDays: Number(row.duration_days),
    schoolYear: currentSchoolYear(now),
    replaceExpiry: isUpgrade,
    nowMs: now,
  });
  // Phản chiếu sang bảng student_entitlements độc lập theo từng gói (Hợp đồng v9.9, best-effort nếu bảng đã khởi tạo)
  try {
    const rawSql = (db as { $client?: any; session?: { client?: any } })?.$client ??
      (db as { session?: { client?: any } })?.session?.client;
    if (rawSql && typeof rawSql.query === "function" && tableExists(db, "student_entitlements")) {
      const pid = String(row.package_id ?? "").trim();
      const catalogCode =
        pid && COMMERCIAL_CATALOG_17_V99[pid]
          ? pid
          : Number(row.duration_days) >= 240
            ? "plus300"
            : Number(row.duration_days) >= 90
              ? "plus150"
              : "plus14";
      const insertedEntIds = grantCommercialOrderEntitlementsDb(rawSql, {
        orderId: String(row.order_code || `plus:${row.id}`),
        productCode: catalogCode,
        studentIds: [resolved.studentId],
        paidAmountVnd: Number(row.amount_vnd ?? 0),
        paidAtMs: now,
        sourceKind: "sepay_order",
        customCycleDays: Math.max(1, Number(row.duration_days) || 14),
      });
      if (insertedEntIds.length > 0 && pkgTier !== COMMERCIAL_CATALOG_17_V99[catalogCode]?.aiTier) {
        for (const entId of insertedEntIds) {
          rawSql
            .query(`UPDATE student_entitlements SET ai_tier = ? WHERE id = ?`)
            .run(pkgTier, entId);
        }
      }
    }
  } catch {
    // Không chặn kích hoạt nếu bảng v9.9 chưa khởi tạo trong DB unit test cũ
  }
  // Ghi nhận lượt dùng mã giảm giá & thưởng lượt trộn đề cho Đại sứ Giáo viên (idempotent theo order_code)
  if ((row.promo_code ?? "").trim() && (row.order_code ?? "").trim()) {
    try {
      recordPaidPromoRedemption(db, {
        code: row.promo_code ?? "",
        orderKind: "student_plus",
        orderCode: row.order_code ?? "",
        buyerEmail: row.student_email ?? "",
        originalAmountVnd: Number(row.original_amount_vnd ?? row.amount_vnd),
        discountAmountVnd: Number(row.discount_amount_vnd ?? 0),
        finalAmountVnd: Number(row.amount_vnd),
        nowMs: now,
      });
    } catch {
      // Không chặn kích hoạt quyền lợi học sinh nếu ghi log promo lỗi
    }
  }
  // Gửi biên lai điện tử tự động (best-effort, không chặn webhook)
  if ((row.student_email ?? "").includes("@") && (row.order_code ?? "").trim()) {
    const expStr = new Date(granted.expiresAt).toLocaleDateString("vi-VN");
    void sendOrderReceiptEmail({
      email: row.student_email ?? "",
      recipientName: row.student_name ?? "em",
      orderCode: row.order_code ?? "",
      itemLabel: row.package_label || "Gói Học Tốt Plus",
      amountVnd: Number(row.amount_vnd),
      originalAmountVnd: Number(row.original_amount_vnd ?? row.amount_vnd),
      discountAmountVnd: Number(row.discount_amount_vnd ?? 0),
      promoCode: row.promo_code ?? undefined,
      validityText: `+${row.duration_days} ngày sử dụng (hạn đến ${expStr})`,
    }).catch(() => undefined);
  }
  return { studentId: resolved.studentId, createdStudent: resolved.created, granted };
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
    student_name: string;
    guest_grade?: string | null;
    package_id?: string | null;
    package_tier?: string | null;
    duration_days: number;
    amount_vnd: number;
    received_vnd: number;
    upgrade_from_tier?: string | null;
    upgrade_credit_vnd?: number | null;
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

  // Đảm bảo bảng mã giảm giá & cột lưu vết trên orders/student_plus_orders luôn sẵn sàng
  ensurePromoSchema(db);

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

  const activated = activatePaidStudentPlusOrder(db, row, now);

  return {
    matched: true,
    logStatus: "fulfilled",
    message: "fulfilled",
    note: `Đã cộng +${row.duration_days} ngày Học sinh Plus cho đơn ${row.order_code} (${row.student_email || `student#${activated.studentId}`}).`,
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
    student_name: string;
    guest_grade?: string | null;
    package_id?: string | null;
    package_tier?: string | null;
    duration_days: number;
    amount_vnd: number;
    received_vnd: number;
    upgrade_from_tier?: string | null;
    upgrade_credit_vnd?: number | null;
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
  // Đảm bảo bảng mã giảm giá & cột lưu vết trên orders/student_plus_orders luôn sẵn sàng
  ensurePromoSchema(db);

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

  const activated = activatePaidStudentPlusOrder(db, row, now);

  return {
    matched: true,
    logStatus: "fulfilled",
    message: "fulfilled",
    note: `SePay PG đã cộng +${row.duration_days} ngày Học sinh Plus cho đơn ${row.order_code} (${row.student_email || `student#${activated.studentId}`}).`,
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
    student_email?: string | null;
    student_name?: string | null;
    guest_grade?: string | null;
    package_id?: string | null;
    package_tier?: string | null;
    duration_days: number;
    amount_vnd: number;
    upgrade_from_tier?: string | null;
    upgrade_credit_vnd?: number | null;
    status: string;
  }>(db, sql`SELECT * FROM student_plus_orders WHERE order_code = ${orderCode} LIMIT 1`)[0];
  if (!row) throw new Error("Không tìm thấy đơn Học sinh Plus.");
  if (row.status === "paid") {
    const sub = getStudentPlusSubscription(db, Number(row.student_id));
    return { ok: true, daysAdded: 0, expiresAt: sub?.expiresAt ?? Date.now() };
  }

  const d = db as AnyDrizzleDb;
  // Đảm bảo bảng mã giảm giá & cột lưu vết trên orders/student_plus_orders luôn sẵn sàng
  ensurePromoSchema(db);

  const now = Date.now();
  d.run(sql`
    UPDATE student_plus_orders
    SET received_vnd = ${row.amount_vnd},
        status = 'paid',
        paid_via = 'manual',
        paid_at = ${now}
    WHERE id = ${row.id}
  `);
  const activated = activatePaidStudentPlusOrder(db, row, now);
  return { ok: true, daysAdded: Number(row.duration_days), expiresAt: activated.granted.expiresAt };
}

export interface TierUpgradePreview {
  allowed: boolean;
  reason?: string;
  requiresClassCode?: boolean;
  currentTier: EffectiveStudentTier;
  targetTier: EffectiveStudentTier;
  targetPackageId: string;
  targetPackageLabel: string;
  targetAmountVnd: number;
  targetDays: number;
  creditVnd: number;
  payableVnd: number;
  creditRule: "none" | "full_48h" | "pro_rata" | "exam_pack_unused";
  sprintWarning: boolean;
  sprintWarningMessage?: string;
  schoolYear: string;
}

/** Xem trước điều kiện & số tiền bù khi học sinh nhảy tầng (Module 4). */
export function previewTierUpgrade(
  db: unknown,
  opts: {
    studentId: number;
    targetPackageId: string;
    targetTierOverride?: EffectiveStudentTier;
    nowMs?: number;
  },
): TierUpgradePreview {
  ensureStudentPlusSchema(db);
  const now = opts.nowMs ?? Date.now();
  const activeSchoolYear = currentSchoolYear(now);
  const ent = resolveStudentEntitlements(db, { id: opts.studentId }, now);
  const currentTier = ent.effectiveTier;

  if (opts.targetTierOverride === "class_full" || opts.targetPackageId === "class_full") {
    return {
      allowed: false,
      requiresClassCode: true,
      reason: "Lớp kèm Giáo viên (Tầng 4) không bán tự động — em hãy bấm Đăng ký xin vào lớp kèm Giáo viên và nhập mã lớp.",
      currentTier,
      targetTier: "class_full",
      targetPackageId: "class_full",
      targetPackageLabel: "Lớp học thêm kèm Giáo viên",
      targetAmountVnd: 0,
      targetDays: 0,
      creditVnd: 0,
      payableVnd: 0,
      creditRule: "none",
      sprintWarning: false,
      schoolYear: activeSchoolYear,
    };
  }

  const settings = getStudentPlusSettings(db);
  const normTargetId =
    opts.targetPackageId === "plus7" || opts.targetPackageId === "tripwire_7d" ? "plus14" : opts.targetPackageId;
  const pkg = settings.packages.find((p) => (p.id === opts.targetPackageId || p.id === normTargetId) && p.enabled)
    ?? settings.packages.find((p) => p.id === opts.targetPackageId || p.id === normTargetId);
  if (!pkg) {
    return {
      allowed: false,
      reason: "Không tìm thấy gói đích hợp lệ.",
      currentTier,
      targetTier: currentTier,
      targetPackageId: opts.targetPackageId,
      targetPackageLabel: "",
      targetAmountVnd: 0,
      targetDays: 0,
      creditVnd: 0,
      payableVnd: 0,
      creditRule: "none",
      sprintWarning: false,
      schoolYear: activeSchoolYear,
    };
  }

  const targetTier = normalizePackageTier(pkg.tier, pkg.id, pkg.days);
  if (tierRank(targetTier) <= tierRank(currentTier)) {
    return {
      allowed: false,
      reason: "Chỉ hỗ trợ nâng lên gói tầng cao hơn; không hỗ trợ hạ tầng hoàn tiền ngược.",
      currentTier,
      targetTier,
      targetPackageId: pkg.id,
      targetPackageLabel: pkg.label,
      targetAmountVnd: pkg.amountVnd,
      targetDays: pkg.days,
      creditVnd: 0,
      payableVnd: pkg.amountVnd,
      creditRule: "none",
      sprintWarning: false,
      schoolYear: activeSchoolYear,
    };
  }

  // Kiểm tra cảnh báo nước rút (< 14 ngày tới ngày thi hoặc tháng 5-6 lớp 12) khi nâng lên gói dài hạn >= 150 ngày
  let sprintWarning = false;
  let sprintWarningMessage: string | undefined;
  if (targetTier === "self_paced_plus" && pkg.days >= 150 && tableExists(db, "students")) {
    try {
      const st = dbAll<{ grade?: string | null; upcoming_exam_date?: string | null }>(
        db,
        sql`SELECT grade, upcoming_exam_date FROM students WHERE id = ${opts.studentId} LIMIT 1`,
      )[0];
      const vnDate = new Date(now + 7 * 3600_000);
      const vnMonth = vnDate.getUTCMonth() + 1;
      const gradeStr = String(st?.grade ?? "");
      const isGrade12Late = gradeStr.includes("12") && (vnMonth === 5 || vnMonth === 6);
      let daysToExam: number | null = null;
      if (st?.upcoming_exam_date && /^\d{4}-\d{2}-\d{2}/.test(st.upcoming_exam_date)) {
        const examTs = Date.parse(`${st.upcoming_exam_date.slice(0, 10)}T00:00:00+07:00`);
        if (Number.isFinite(examTs)) {
          daysToExam = Math.ceil((examTs - now) / DAY_MS);
        }
      }
      if ((daysToExam !== null && daysToExam >= 0 && daysToExam < 14) || isGrade12Late) {
        sprintWarning = true;
        sprintWarningMessage =
          "Kỳ thi của em chỉ còn rất gần — em có thể ưu tiên chọn gói Vé Nước Rút (Luyện đề Pro) cho tiết kiệm, hoặc xác nhận tiếp tục nếu vẫn muốn mua gói dài hạn.";
      }
    } catch {
      // Bỏ qua
    }
  }

  // Tính khấu trừ (Upgrade Credit)
  let creditVnd = 0;
  let creditRule: TierUpgradePreview["creditRule"] = "none";

  const sub = getStudentPlusSubscription(db, opts.studentId);
  const subEligible = Boolean(
    sub &&
      sub.expiresAt > now &&
      sub.lastPaidAmountVnd > 0 &&
      (sub.schoolYear === activeSchoolYear || !sub.schoolYear),
  );

  if (subEligible && sub) {
    const elapsedMs = sub.lastPaidAt ? Math.max(0, now - sub.lastPaidAt) : Number.POSITIVE_INFINITY;
    let submittedExamsCount = 0;
    if (sub.lastPaidAt && tableExists(db, "exam_attempts")) {
      try {
        const cntRow = dbAll<{ cnt: number }>(
          db,
          sql`
            SELECT COUNT(*) AS cnt
            FROM exam_attempts
            WHERE student_id = ${opts.studentId}
              AND submitted_at IS NOT NULL
              AND submitted_at >= ${sub.lastPaidAt}
          `,
        )[0];
        submittedExamsCount = Math.max(0, Number(cntRow?.cnt ?? 0));
      } catch {
        submittedExamsCount = 0;
      }
    }

    if (elapsedMs <= 48 * 3600_000 && submittedExamsCount <= 3) {
      creditVnd = sub.lastPaidAmountVnd;
      creditRule = "full_48h";
    } else {
      const remainingMs = Math.max(0, sub.expiresAt - now);
      const totalDurationMs = Math.max(DAY_MS, (sub.lastDurationDays || 30) * DAY_MS);
      const ratio = Math.min(1, remainingMs / totalDurationMs);
      creditVnd = Math.floor((sub.lastPaidAmountVnd * ratio) / 1000) * 1000;
      creditRule = "pro_rata";
    }
  } else if (tableExists(db, "orders") && tableExists(db, "courses")) {
    // Fallback: bộ đề lẻ exam_pack mua đứt trong vòng 30 ngày đầu
    try {
      const recentPack = dbAll<{
        course_id: number;
        amount_vnd: number;
        paid_at: number | null;
        created_at: number;
        school_year?: string | null;
      }>(
        db,
        sql`
          SELECT o.course_id, o.amount_vnd, o.paid_at, o.created_at, c.school_year
          FROM orders o
          INNER JOIN courses c ON c.id = o.course_id
          WHERE o.status = 'paid'
            AND c.product_kind = 'exam_pack'
            AND (o.student_id = ${opts.studentId})
            AND COALESCE(o.paid_at, o.created_at) >= ${now - 30 * DAY_MS}
          ORDER BY COALESCE(o.paid_at, o.created_at) DESC
          LIMIT 1
        `,
      )[0];
      if (recentPack && (!recentPack.school_year || recentPack.school_year === activeSchoolYear)) {
        let totalItems = 1;
        let openedItems = 0;
        if (tableExists(db, "lessons")) {
          const totalRow = dbAll<{ cnt: number }>(
            db,
            sql`SELECT COUNT(*) AS cnt FROM lessons WHERE course_id = ${recentPack.course_id}`,
          )[0];
          totalItems = Math.max(1, Number(totalRow?.cnt ?? 1));
        }
        if (tableExists(db, "lesson_completions")) {
          const doneRow = dbAll<{ cnt: number }>(
            db,
            sql`
              SELECT COUNT(*) AS cnt
              FROM lesson_completions lc
              INNER JOIN lessons l ON l.id = lc.lesson_id
              WHERE lc.student_id = ${opts.studentId} AND l.course_id = ${recentPack.course_id}
            `,
          )[0];
          openedItems = Math.max(0, Number(doneRow?.cnt ?? 0));
        }
        const unusedRatio = Math.max(0, Math.min(1, (totalItems - openedItems) / totalItems));
        creditVnd = Math.floor((Number(recentPack.amount_vnd) * unusedRatio) / 1000) * 1000;
        if (creditVnd > 0) creditRule = "exam_pack_unused";
      }
    } catch {
      // Bỏ qua
    }
  }

  if (creditVnd >= pkg.amountVnd) {
    return {
      allowed: false,
      reason: "Giá trị khấu trừ hiện tại đã bằng hoặc vượt giá gói đích — không áp dụng nâng tầng tự động.",
      currentTier,
      targetTier,
      targetPackageId: pkg.id,
      targetPackageLabel: pkg.label,
      targetAmountVnd: pkg.amountVnd,
      targetDays: pkg.days,
      creditVnd,
      payableVnd: 0,
      creditRule,
      sprintWarning,
      sprintWarningMessage,
      schoolYear: activeSchoolYear,
    };
  }

  const payableVnd = Math.max(10_000, pkg.amountVnd - creditVnd);
  return {
    allowed: true,
    currentTier,
    targetTier,
    targetPackageId: pkg.id,
    targetPackageLabel: pkg.label,
    targetAmountVnd: pkg.amountVnd,
    targetDays: pkg.days,
    creditVnd,
    payableVnd,
    creditRule,
    sprintWarning,
    sprintWarningMessage,
    schoolYear: activeSchoolYear,
  };
}

export function createTierUpgradeOrder(
  db: unknown,
  opts: {
    studentId: number;
    studentEmail: string;
    studentName: string;
    targetPackageId: string;
    confirmSprintWarning?: boolean;
    bankBin: string;
    bankName: string;
    bankAccountNumber: string;
    bankAccountHolder: string;
    sepayConfigured: boolean;
    origin?: string;
    sepayPgConfig?: SepayPgConfig;
    nowMs?: number;
  },
) {
  const preview = previewTierUpgrade(db, {
    studentId: opts.studentId,
    targetPackageId: opts.targetPackageId,
    nowMs: opts.nowMs,
  });
  if (!preview.allowed) {
    throw new Error(preview.reason || "Không đủ điều kiện nâng tầng gói này.");
  }
  if (preview.sprintWarning && !opts.confirmSprintWarning) {
    throw new Error(
      preview.sprintWarningMessage ||
        "Kỳ thi đã cận kề — vui lòng xác nhận rõ nếu em vẫn muốn nâng lên gói dài hạn.",
    );
  }
  const order = createStudentPlusOrder(db, {
    studentId: opts.studentId,
    studentEmail: opts.studentEmail,
    studentName: opts.studentName,
    packageId: preview.targetPackageId,
    bankBin: opts.bankBin,
    bankName: opts.bankName,
    bankAccountNumber: opts.bankAccountNumber,
    bankAccountHolder: opts.bankAccountHolder,
    sepayConfigured: opts.sepayConfigured,
    origin: opts.origin,
    sepayPgConfig: opts.sepayPgConfig,
    upgradeFromTier: preview.currentTier,
    upgradeCreditVnd: preview.creditVnd,
    overrideAmountVnd: preview.payableVnd,
  });
  return {
    ...order,
    preview,
  };
}

export function getStudentPlusAdminOverview(db: unknown) {
  ensureStudentPlusSchema(db);
  const settings = getStudentPlusSettings(db);
  // Đảm bảo bảng mã giảm giá & cột lưu vết trên orders/student_plus_orders luôn sẵn sàng
  ensurePromoSchema(db);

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
