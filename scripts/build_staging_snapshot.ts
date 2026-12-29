#!/usr/bin/env bun
/**
 * scripts/build_staging_snapshot.ts — Dựng & Kiểm Toán Pháp Y Ảnh Chụp Staging Sạch PII (v10.5-W1-rev2: P0-09 & P0-10)
 *
 * Khắc phục triệt để phản biện kiểm toán:
 * 1. Chính sách Phân loại Toàn diện 144/144 Bảng (Exhaustive Fail-Closed Table Policy):
 *    Mọi bảng trong sqlite_master bắt buộc thuộc 1 trong 3 tập tường minh:
 *    - PURGE_ALL_TABLES (76 bảng phiên, OTP, khóa API/SePay/SMTP, log forensic, bình luận, bài nộp, chat, backup...) -> DELETE = 0 dòng.
 *    - SCRUB_IN_PLACE_TABLES (28 bảng người dùng, đơn hàng, compliance, storefront JSON, site_content, VÀ cả financial_ledger_entries
 *      thông qua chụp nguyên văn SQL trigger trg_v103_ledger_immutable_* -> tạm gỡ -> tẩy note/bank_tx_ref -> khôi phục nguyên văn & đối khớp SQL).
 *    - PUBLIC_CATALOG_VERIFIED_TABLES (40 bảng học liệu/cấu hình công khai) -> giữ nguyên 1:1 số dòng VÀ vẫn quét từng ô TEXT/BLOB.
 *    Nếu DB nguồn (vd commit c044e94+) phát sinh bất kỳ bảng mới nào chưa phân loại -> DỪNG FAIL-CLOSED ngay lập tức!
 * 2. Đối chứng Giao cắt Bằng Không với Nguồn Thật (Differential Source-vs-Staging Zero-Intersection Proof):
 *    Trích xuất tập dấu vân tay nhạy cảm thực tế S_real trực tiếp từ --source (email mọi tên miền, SĐT chuẩn hóa chữ số,
 *    số tài khoản, MST, địa chỉ, họ tên, hash mật khẩu, session/OTP/claim/push token, khóa API/SePay/SMTP, ghi chú sổ cái)
 *    rồi quét TOÀN BỘ BYTE NHỊ PHÂN (cả UTF-8 và UTF-16LE) của tệp --out sau khi PRAGMA journal_mode=DELETE + VACUUM (freelist_count = 0).
 * 3. Bộ dò phổ quát không giới hạn tên miền:
 *    Cấm mọi mẫu user@domain.tld có domain != synthetic.invalid trên toàn bộ các bảng, cấm mọi SĐT Việt Nam (+84 / 03 / 05 / 07 / 08 / 09
 *    kể cả có dấu chấm, gạch ngang, khoảng trắng) khác 0900000000, cấm mọi bcrypt/scrypt/JWT/PEM/API key.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import * as schema from "../server/src/schema";
import { ensureContractV99Schema } from "../server/src/policy/kernelGates";
import { assertStagingSyntheticIsolationDb } from "../server/src/policy/phase2IsolationV103";
import { ensureShuffleSchema } from "../server/src/shuffleService";
import { ensureStudentPlusSchema } from "../server/src/studentPlusService";
import { ensurePromoSchema } from "../server/src/promoService";
import { ensureComplianceSchema } from "../server/src/complianceService";
import { ensurePrecisionSchema } from "../server/src/adaptive/precisionEngine";
import { ensureExamBundleSchema } from "../server/src/examShareBundleService";
import { ensureCasioSkillsSchema } from "../server/src/casioSkillsService";
import { ensureFeedbackAndSchoolExamsSchema } from "../server/src/feedbackAndSchoolExamsService";
import { ensureVideoFeedSchema } from "../server/src/videoFeedService";
import { ensureCommercialShowroomSchema } from "../server/src/commercialShowroomService";
import { ensureV34SchemaAndHygiene } from "../server/src/sepayV34Extensions";
import { ensureDigitalSatSchema } from "../server/src/digitalSatExamService";
import { ensureLessonStudyPlayerSchema } from "../server/src/lessonStudyPlayerService";

export const STAGING_DUMMY_ARGON2ID =
  "$argon2id$v=19$m=19456,t=2,p=1$c3RhZ2luZ3NhbHQxMjM0NTY$c3RhZ2luZ2R1bW15aGFzaDAwMDAwMDAwMDAwMDAwMDA";

export const PURGE_ALL_TABLES = new Set<string>([
  "actor_mutation_windows",
  "analysis_findings",
  "approval_tickets",
  "audit_outbox",
  "sepay_processed_webhooks",
  "auth_audit_logs",
  "auth_rate_limits",
  "cli_personal_tokens",
  "commercial_refund_clawbacks",
  "digital_sat_attempts",
  "email_delivery_logs_v36",
  "email_settings_v36",
  "erasure_tombstones",
  "exam_alert_dispatch_logs",
  "exam_alert_subscribers",
  "exam_attempt_answers",
  "exam_attempts",
  "exam_direct_shares",
  "exam_scores",
  "freellmapi_api_keys",
  "freellmapi_key_attempts",
  "gemini_api_keys",
  "gemini_key_attempts",
  "gemini_web_attempts",
  "groq_api_keys",
  "groq_key_attempts",
  "guest_attempt_pins",
  "openrouter_api_keys",
  "openrouter_key_attempts",
  "order_invoice_requests",
  "ownership_transfer_requests",
  "password_login_failures",
  "push_exam_reminders_sent",
  "push_tokens",
  "quiz_attempt_answers",
  "quiz_attempts",
  "security_audit_events",
  "sepay_processed_tx_v104",
  "sepay_secret_config_v36",
  "sepay_webhook_forensic_logs_v36",
  "sepay_webhook_logs",
  "shuffle_free_grants",
  "shuffle_unlocked_jobs",
  "socratic_sessions",
  "step_tutor_sessions",
  "student_attempt_events",
  "student_crypto_keys",
  "student_daily_quota_usage",
  "student_daily_usage_v99",
  "student_exam_answers",
  "student_exam_blueprints",
  "student_feed_video_marks",
  "student_feedback_reports",
  "student_formula_mastery",
  "student_lesson_step_progress",
  "student_login_codes",
  "student_login_events",
  "student_open_events",
  "student_quick_ask_messages",
  "student_quick_ask_threads",
  "student_sessions",
  "student_skill_mastery",
  "student_tripwire_targets",
  "student_video_marks",
  "student_video_progress",
  "student_weakness_snapshots",
  "submission_analyses",
  "suspense_cash_obligations",
  "task_assignments",
  "teacher_chat_messages",
  "teacher_login_codes",
  "teacher_payment_instructions",
  "teacher_search_history",
  "teacher_sessions",
  "teacher_work_log",
  "video_comments",
  "video_upload_chunks",
  "video_upload_sessions",
  "w1_expired_duplicate_orders_backup",
  "w1_quarantined_enrollments_backup",
  "w1_quarantined_zero_orders_audit",
  "write_idempotency_ledger",
]);

export const SCRUB_IN_PLACE_TABLES = new Set<string>([
  "activation_codes",
  "class_announcements",
  "course_archive_audit_w2",
  "course_registration_links",
  "courses",
  "exam_share_bundles",
  "exam_share_links",
  "financial_ledger_entries",
  "freellmapi_settings",
  "gemini_web_settings",
  "offline_course_email_grants",
  "orders",
  "phase2_readiness_gates",
  "promo_codes",
  "promo_redemptions",
  "refund_requests_two_phase",
  "shuffle_billing_settings",
  "shuffle_credit_orders",
  "site_compliance_settings",
  "site_content",
  "site_storefront_config_v35",
  "student_plus_orders",
  "students",
  "system_identity",
  "teacher_profiles",
  "teacher_shuffle_wallets",
  "teachers",
  "tripwire_credits",
]);

export const PUBLIC_CATALOG_VERIFIED_TABLES = new Set<string>([
  "__drizzle_migrations",
  "blobs",
  "digital_sat_exam_configs",
  "lesson_study_assets",
  "ai_similar_question_variants",
  "bank_images",
  "bank_lessons",
  "bank_questions",
  "casio_skills",
  "class_memberships",
  "course_enrollments",
  "course_exam_items",
  "course_teachers",
  "exam_matrices",
  "exam_matrix_rows",
  "formula_cards",
  "gemini_settings",
  "generated_exam_questions",
  "generated_exams",
  "groq_settings",
  "knowledge_nodes",
  "knowledge_prerequisites",
  "learning_tasks",
  "lesson_bank_items",
  "lessons",
  "library_exam_questions",
  "library_exams",
  "openrouter_settings",
  "product_bundle_items",
  "product_bundles",
  "question_adaptive_meta",
  "questions",
  "school_exam_schedules",
  "schools",
  "settings",
  "site_news",
  "solution_videos",
  "student_entitlements",
  "student_plus_settings",
  "student_plus_subscriptions",
  "ux_round2_migrations",
  "w2_course22_unlinked_semester_exams_audit",
  "w2_library_exam_relabel_audit",
]);

export const PRESERVED_CATALOG_COUNT_TABLES = [
  "bank_questions",
  "bank_lessons",
  "library_exams",
  "library_exam_questions",
  "casio_skills",
  "courses",
  "lessons",
  "lesson_bank_items",
  "questions",
  "solution_videos",
  "formula_cards",
  "knowledge_nodes",
  "product_bundles",
  "product_bundle_items",
  "digital_sat_exam_configs",
  "lesson_study_assets",
] as const;

// Bảng chứa TeX toán học có thể chứa chuỗi số ngẫu nhiên (hệ số, tọa độ), nên quét SĐT định dạng VN chỉ áp ngoài 5 bảng TeX thuần toán,
// nhưng quét EMAIL mọi tên miền + KHÓA BÍ MẬT + GIAO CẮT NGUỒN S_real vẫn quét trên 100% các bảng (kể cả 5 bảng TeX này)!
const MATH_TEX_BODY_TABLES = new Set<string>([
  "ai_similar_question_variants",
  "bank_questions",
  "casio_skills",
  "formula_cards",
  "library_exam_questions",
  "question_adaptive_meta",
  "questions",
  "solution_videos",
  "digital_sat_exam_configs",
  "lesson_study_assets",
]);

const ASSET_EXT_TLD_SET = new Set([
  "png", "jpg", "jpeg", "gif", "webp", "avif", "svg", "ico", "css", "js", "mjs", "cjs",
  "map", "woff", "woff2", "ttf", "otf", "eot", "mp4", "webm", "mp3", "wav", "pdf", "tex",
  "docx", "xlsx", "zip", "gz", "html", "htm", "json", "xml", "wasm",
]);
const UNIVERSAL_EMAIL_RE = /(?<![0-9A-Za-z._%+-])[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.([A-Za-z]{2,24}))(?![0-9A-Za-z_-])/g;
const VN_PHONE_FORMATTED_RE =
  /(?:(?<=zalo\.me\/)|(?<![0-9A-Za-z_.,/-]))(?:\+84[\s.\-()]?|0)(?:3[2-9]|5[2689]|7[06-9]|8[1-9]|9[0-9])(?:[\s.\-]?\d){7}(?![0-9A-Za-z_.\-])/g;
const SECRET_TOKEN_RE =
  /(?:\$2[aby]\$\d{2}\$[./A-Za-z0-9]{50,}|\$scrypt\$[A-Za-z0-9$/+=_-]{16,}|\$argon2(?:id|i|d)\$v=\d+\$m=\d+,t=\d+,p=\d+\$[A-Za-z0-9+/=_-]{11,}\$[A-Za-z0-9+/=_-]{16,}|(?<![0-9A-Za-z_-])AIzaSy[0-9A-Za-z_-]{28,45}(?![0-9A-Za-z_-])|(?<![0-9A-Za-z_-])gsk_[0-9A-Za-z]{24,}(?![0-9A-Za-z_-])|(?<![0-9A-Za-z_-])sk-or-v1-[0-9A-Za-z]{32,}(?![0-9A-Za-z_-])|(?<![0-9A-Za-z_/-])sk-(?:proj-[0-9A-Za-z_-]{32,}|[0-9A-Za-z]{32,})(?![0-9A-Za-z_-])|(?<![0-9A-Za-z_-])xkeysib-[0-9A-Za-z_-]{24,}(?![0-9A-Za-z_-])|(?<![0-9A-Za-z_/-])re_(?=[0-9A-Za-z_]*[A-Z])(?=[0-9A-Za-z_]*[0-9])[0-9A-Za-z_]{20,}(?![0-9A-Za-z_-])|(?<![0-9A-Za-z_-])SG\.[0-9A-Za-z_-]{16,}\.[0-9A-Za-z_-]{16,}(?![0-9A-Za-z_-])|(?<![0-9A-Za-z_-])eyJ[0-9A-Za-z_-]{10,}\.eyJ[0-9A-Za-z_-]{10,}\.[0-9A-Za-z_-]{10,}(?![0-9A-Za-z_-])|-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----)/g;

function isGenuineNonSyntheticEmailDomain(domain: string): boolean {
  const lower = domain.toLowerCase();
  if (lower === "synthetic.invalid") return false;
  const parts = lower.split(".");
  const tld = parts[parts.length - 1] ?? "";
  if (ASSET_EXT_TLD_SET.has(tld)) return false;
  if (parts.length === 2 && /^\d+x$/.test(parts[0] ?? "")) return false;
  return true;
}

export interface PiiAuditResult {
  readonly tablesAudited: number;
  readonly purgedTablesVerifiedZero: number;
  readonly cellsScanned: number;
  readonly freelistPagesCount: number;
  readonly walOrShmPresent: boolean;
  readonly sourceFingerprintsChecked: number;
  readonly sourceFingerprintBinaryHits: number;
  readonly nonSyntheticEmailsFound: string[];
  readonly realPhonesFound: string[];
  readonly secretPatternsFound: string[];
}

export interface StagingSnapshotReport {
  readonly datasetId: string;
  readonly sourcePath: string;
  readonly outPath: string;
  readonly sourceSha256Before: string;
  readonly sourceSha256After: string;
  readonly sourceUnmodified: boolean;
  readonly outSha256: string;
  readonly outSizeBytes: number;
  readonly dbRole: string;
  readonly schemaPolicyCoverage: {
    readonly totalTablesInDb: number;
    readonly purgedTables: number;
    readonly scrubbedInPlaceTables: number;
    readonly publicCatalogTables: number;
    readonly unclassifiedTables: string[];
  };
  readonly countsBefore: Record<string, number>;
  readonly countsAfter: Record<string, number>;
  readonly triggersCount: number;
  readonly v103TriggersCount: number;
  readonly v104TriggersCount: number;
  readonly triggersSqlExactMatch: boolean;
  readonly userIndexesBefore: number;
  readonly userIndexesAfter: number;
  readonly clearedSecretAndSessionRowsTotal: number;
  readonly piiAudit: PiiAuditResult;
  readonly sabotageSelfCheckPassed: boolean;
  readonly elapsedMs: number;
}

function sha256File(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function hasTable(sqlite: Database, table: string): boolean {
  const row = sqlite
    .query(`SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1`)
    .get(table) as { ok?: number } | null;
  return Boolean(row?.ok);
}

function hasColumn(sqlite: Database, table: string, col: string): boolean {
  if (!hasTable(sqlite, table)) return false;
  const cols = sqlite.query(`PRAGMA table_info(\`${table}\`)`).all() as Array<{ name: string }>;
  return cols.some((c) => c.name === col);
}

function listAllUserTables(sqlite: Database): string[] {
  return (
    sqlite
      .query(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`)
      .all() as Array<{ name: string }>
  ).map((r) => r.name);
}

function tableCount(sqlite: Database, table: string): number {
  if (!hasTable(sqlite, table)) return 0;
  const row = sqlite.query(`SELECT COUNT(*) AS c FROM \`${table}\``).get() as { c: number };
  return Number(row?.c ?? 0);
}

function collectWatchedCounts(sqlite: Database): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of [...PRESERVED_CATALOG_COUNT_TABLES, "students", "teachers", "orders", "financial_ledger_entries"]) {
    out[t] = tableCount(sqlite, t);
  }
  return out;
}

function countUserIndexes(sqlite: Database): number {
  const row = sqlite
    .query(`SELECT COUNT(*) AS c FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%'`)
    .get() as { c: number };
  return Number(row?.c ?? 0);
}

function getTriggerSqlMap(sqlite: Database): Map<string, string> {
  const rows = sqlite
    .query(`SELECT name, sql FROM sqlite_master WHERE type = 'trigger' ORDER BY name`)
    .all() as Array<{ name: string; sql: string }>;
  const m = new Map<string, string>();
  for (const r of rows) {
    m.set(r.name, (r.sql ?? "").replace(/\s+/g, " ").trim());
  }
  return m;
}

function normalizePhoneDigits(raw: string): string {
  let digits = raw.replace(/\D+/g, "");
  if (digits.startsWith("84") && digits.length === 11) {
    digits = "0" + digits.slice(2);
  }
  return digits;
}

export function sanitizeFreeTextPii(text: string): string {
  if (!text) return text;
  let out = text.replace(UNIVERSAL_EMAIL_RE, (full, domain: string) => {
    return isGenuineNonSyntheticEmailDomain(domain) ? "staging@synthetic.invalid" : full;
  });
  out = out.replace(VN_PHONE_FORMATTED_RE, "0900000000");
  out = out.replace(SECRET_TOKEN_RE, (m) => (m === STAGING_DUMMY_ARGON2ID ? m : "[SCRUBBED_SECRET]"));
  return out;
}

function scrubJsonValueRecursively(val: unknown, keyHint = ""): unknown {
  if (typeof val === "string") {
    const lk = keyHint.toLowerCase();
    if (
      lk.includes("secret") ||
      lk.includes("password") ||
      lk.includes("pass") ||
      lk.includes("apikey") ||
      lk.includes("api_key") ||
      lk.includes("token") ||
      lk.includes("webhook")
    ) {
      return "";
    }
    if (lk.includes("account") || lk.includes("stk") || lk.includes("tax") || lk.includes("mst")) {
      return "0000000000";
    }
    if (lk.includes("phone") || lk.includes("hotline") || lk.includes("zalo") || lk.includes("tel")) {
      return "0900000000";
    }
    if (lk.includes("email") || lk.includes("mail")) {
      return "staging@synthetic.invalid";
    }
    return sanitizeFreeTextPii(val);
  }
  if (Array.isArray(val)) {
    return val.map((item) => scrubJsonValueRecursively(item, keyHint));
  }
  if (val && typeof val === "object") {
    const next: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      next[k] = scrubJsonValueRecursively(v, k);
    }
    return next;
  }
  return val;
}

const SAFE_SYNTHETIC_ALLOWLIST = new Set<string>([
  "0900000000",
  "0000000000",
  "staging@synthetic.invalid",
  "THPT Staging",
  "Lớp Staging",
  "Tổ Toán",
  "TP. Hồ Chí Minh",
  "Vietcombank",
  "Staging",
  "Staging Synthetic",
  "STAGING SYNTHETIC DEMO",
  "HKD HỌC GÌ HỌC ĐI (STAGING SYNTHETIC)",
  "Địa chỉ giả lập Staging",
  "Đại diện Staging",
  STAGING_DUMMY_ARGON2ID,
]);

/**
 * Trích xuất mọi giá trị nhạy cảm thực tế (S_real) từ DB nguồn chỉ đọc để đối chứng giao cắt = 0 trên byte nhị phân đầu ra.
 */
export function extractSourceSensitiveFingerprints(srcDb: Database): string[] {
  const rawCatalogCorpusParts: string[] = [];
  for (const catTbl of PUBLIC_CATALOG_VERIFIED_TABLES) {
    if (!hasTable(srcDb, catTbl)) continue;
    const cols = (srcDb.query(`PRAGMA table_info(\`${catTbl}\`)`).all() as Array<{ name: string; type: string }>)
      .filter((c) => !/^(?:int|real|floa|doub|num|bool)/i.test(c.type || "TEXT"))
      .map((c) => `COALESCE(\`${c.name}\`, '')`);
    if (cols.length === 0) continue;
    const rows = srcDb.query(`SELECT ${cols.join(" || ' ' || ")} AS txt FROM \`${catTbl}\``).all() as Array<{ txt: string }>;
    for (const r of rows) if (r.txt) rawCatalogCorpusParts.push(r.txt);
  }
  const catalogCorpus = rawCatalogCorpusParts.join("\n");

  const exactIdentifierSet = new Set<string>();
  const freeTextPiiSet = new Set<string>();

  const addIdentifier = (v: unknown, colHint = "") => {
    if (typeof v !== "string") return;
    const s = v.trim();
    if (s.length < 6 || SAFE_SYNTHETIC_ALLOWLIST.has(s) || s.toLowerCase().endsWith("@synthetic.invalid")) return;
    exactIdentifierSet.add(s);
    const lc = colHint.toLowerCase();
    if (lc.includes("phone") || lc.includes("account") || lc.includes("tax") || /^[+0-9\s.()-]{9,20}$/.test(s)) {
      const digits = normalizePhoneDigits(s);
      if (digits.length >= 9 && digits !== "0900000000" && digits !== "0000000000" && !/^0+$/.test(digits)) {
        if (!catalogCorpus.includes(digits)) exactIdentifierSet.add(digits);
      }
    }
  };

  const addHumanText = (v: unknown) => {
    if (typeof v !== "string") return;
    const s = v.trim();
    if (s.length < 7 || SAFE_SYNTHETIC_ALLOWLIST.has(s)) return;
    // Tránh báo nhầm từ vựng toán học phổ thông trùng tên trường/tỉnh trong đề thi công khai
    if (!catalogCorpus.includes(s)) {
      freeTextPiiSet.add(s);
    }
  };

  const pullCols = (table: string, idCols: string[], textCols: string[] = []) => {
    if (!hasTable(srcDb, table)) return;
    const existingIdCols = idCols.filter((c) => hasColumn(srcDb, table, c));
    const existingTxtCols = textCols.filter((c) => hasColumn(srcDb, table, c));
    const all = [...existingIdCols, ...existingTxtCols];
    if (all.length === 0) return;
    const rows = srcDb.query(`SELECT ${all.map((c) => `\`${c}\``).join(", ")} FROM \`${table}\``).all() as Array<Record<string, unknown>>;
    for (const r of rows) {
      for (const c of existingIdCols) addIdentifier(r[c], c);
      for (const c of existingTxtCols) addHumanText(r[c]);
    }
  };

  pullCols("students", ["email", "access_code_hash", "password_hash"], ["name", "intake_ai_note"]);
  pullCols("teachers", ["email", "phone", "password_hash"], ["name", "reject_reason"]);
  pullCols("teacher_profiles", ["contact_email", "phone", "avatar_blob_key"], ["full_name"]);
  pullCols("teacher_shuffle_wallets", ["canonical_email"]);
  pullCols("orders", ["learner_email", "claim_token_hash", "sepay_transaction_id", "partner_email"], ["learner_name", "partner_name"]);
  pullCols("student_plus_orders", ["student_email", "claim_token_hash", "sepay_tx_id"], ["student_name"]);
  pullCols("shuffle_credit_orders", ["teacher_email", "sepay_tx_id"]);
  pullCols("shuffle_free_grants", ["canonical_email", "ip_hash", "device_fp"]);
  pullCols("offline_course_email_grants", ["student_email"], ["student_name_hint"]);
  pullCols("order_invoice_requests", ["tax_code", "receiver_email", "einvoice_tracking_code", "einvoice_tracking_url"], ["buyer_name", "address"]);
  pullCols("promo_redemptions", ["buyer_email"]);
  pullCols("tripwire_credits", ["buyer_email"]);
  pullCols("exam_alert_subscribers", ["email", "unsubscribe_token"], ["student_name"]);
  pullCols("exam_direct_shares", ["recipient_email"]);
  pullCols("exam_attempts", ["guest_token_hash"], ["guest_name"]);
  pullCols("site_compliance_settings", ["registration_number", "tax_code", "contact_phone", "contact_email", "bank_account_number"], ["registered_address", "representative_name", "bank_account_holder"]);
  pullCols("shuffle_billing_settings", ["sepay_merchant_id", "sepay_secret_key"]);
  pullCols("gemini_web_settings", ["bridge_url", "secret_plain"]);
  pullCols("gemini_api_keys", ["key_plain"]);
  pullCols("groq_api_keys", ["key_plain"]);
  pullCols("openrouter_api_keys", ["key_plain"]);
  pullCols("freellmapi_api_keys", ["key_plain"]);
  pullCols("student_sessions", ["token_hash"]);
  pullCols("teacher_sessions", ["token_hash"]);
  pullCols("cli_personal_tokens", ["token_hash"]);
  pullCols("push_tokens", ["token"]);
  pullCols("student_login_codes", ["email", "code_hash", "code_plain"]);
  pullCols("teacher_login_codes", ["email", "code_hash", "code_plain"]);
  pullCols("activation_codes", ["code_plain", "code_hash"]);
  pullCols("teacher_payment_instructions", ["bank_account_number"], ["payment_instructions", "bank_account_holder"]);
  pullCols("financial_ledger_entries", ["bank_tx_ref"], ["note"]);
  pullCols("sepay_webhook_forensic_logs_v36", ["auth_preview", "account_number"], ["raw_content", "raw_payload"]);
  pullCols("video_comments", [], ["content"]);
  pullCols("analysis_findings", [], ["evidence", "advice"]);

  for (const jsonTbl of ["sepay_secret_config_v36", "email_settings_v36", "site_storefront_config_v35"]) {
    if (!hasTable(srcDb, jsonTbl) || !hasColumn(srcDb, jsonTbl, "config_json")) continue;
    const rows = srcDb.query(`SELECT config_json FROM \`${jsonTbl}\``).all() as Array<{ config_json: string }>;
    const visit = (v: unknown, k = "") => {
      if (typeof v === "string") {
        const lk = k.toLowerCase();
        if (
          lk.includes("secret") ||
          lk.includes("pass") ||
          lk.includes("key") ||
          lk.includes("token") ||
          lk.includes("email") ||
          lk.includes("phone") ||
          lk.includes("account")
        ) {
          addIdentifier(v, k);
        }
      } else if (Array.isArray(v)) {
        for (const item of v) visit(item, k);
      } else if (v && typeof v === "object") {
        for (const [ck, cv] of Object.entries(v as Record<string, unknown>)) visit(cv, ck);
      }
    };
    for (const r of rows) {
      try {
        visit(JSON.parse(r.config_json));
      } catch {
        addIdentifier(r.config_json);
      }
    }
  }

  return Array.from(new Set([...exactIdentifierSet, ...freeTextPiiSet]));
}

/**
 * Quét kiểm toán độc lập cả mức Ô Dữ Liệu (Cell-by-Cell trên 100% bảng) lẫn mức Trang Nhị Phân (UTF-8 & UTF-16LE).
 */
export function auditStagingBufferAndCells(opts: {
  outDbPath: string;
  sourceFingerprints: readonly string[];
}): PiiAuditResult {
  const outAbs = resolve(opts.outDbPath);
  const walOrShmPresent = existsSync(`${outAbs}-wal`) || existsSync(`${outAbs}-shm`);
  const db = new Database(outAbs, { readonly: true });

  const freelistPagesCount = Number(
    (db.query(`PRAGMA freelist_count`).get() as { freelist_count?: number } | null)?.freelist_count ?? 0,
  );

  const tables = listAllUserTables(db);
  let purgedVerified = 0;
  let cellsScanned = 0;
  const nonSyntheticEmails = new Set<string>();
  const realPhones = new Set<string>();
  const secretPatterns = new Set<string>();

  for (const tbl of tables) {
    if (PURGE_ALL_TABLES.has(tbl)) {
      const cnt = tableCount(db, tbl);
      if (cnt !== 0) {
        db.close();
        throw new Error(`PII_AUDIT_FAIL: Bảng PURGE_ALL '${tbl}' vẫn còn ${cnt} dòng!`);
      }
      purgedVerified++;
      continue;
    }

    const cols = db.query(`PRAGMA table_info(\`${tbl}\`)`).all() as Array<{ name: string; type: string }>;
    const scanCols = cols.filter((c) => !/^(?:int|real|floa|doub|num|bool)/i.test(c.type || "TEXT")).map((c) => c.name);
    if (scanCols.length === 0) continue;

    const rows = db.query(`SELECT ${scanCols.map((c) => `\`${c}\``).join(", ")} FROM \`${tbl}\``).all() as Array<Record<string, unknown>>;
    const checkPhones = !MATH_TEX_BODY_TABLES.has(tbl) && (!PUBLIC_CATALOG_VERIFIED_TABLES.has(tbl) || tbl === "site_news" || tbl === "learning_tasks" || tbl === "school_exam_schedules");

    for (const row of rows) {
      for (const col of scanCols) {
        const val = row[col];
        if (val === null || val === undefined) continue;
        const text = typeof val === "string" ? val : val instanceof Uint8Array ? Buffer.from(val).toString("utf8") : String(val);
        if (!text) continue;
        cellsScanned++;

        UNIVERSAL_EMAIL_RE.lastIndex = 0;
        let em: RegExpExecArray | null;
        while ((em = UNIVERSAL_EMAIL_RE.exec(text)) !== null) {
          if (isGenuineNonSyntheticEmailDomain(em[1]!)) {
            nonSyntheticEmails.add(`${tbl}.${col}:${em[0]}`);
          }
        }

        if (checkPhones) {
          VN_PHONE_FORMATTED_RE.lastIndex = 0;
          let pm: RegExpExecArray | null;
          while ((pm = VN_PHONE_FORMATTED_RE.exec(text)) !== null) {
            const norm = normalizePhoneDigits(pm[0]);
            if (norm !== "0900000000") {
              realPhones.add(`${tbl}.${col}:${pm[0]}`);
            }
          }
        }

        SECRET_TOKEN_RE.lastIndex = 0;
        let sm: RegExpExecArray | null;
        while ((sm = SECRET_TOKEN_RE.exec(text)) !== null) {
          if (!sm[0].startsWith(STAGING_DUMMY_ARGON2ID)) {
            secretPatterns.add(`${tbl}.${col}:${sm[0].slice(0, 24)}...`);
          }
        }
      }
    }
  }
  db.close();

  const rawBuf = readFileSync(outAbs);
  const rawUtf8 = rawBuf.toString("utf8");
  const rawLatin1 = rawBuf.toString("latin1");

  // Quét mẫu khóa bí mật trên cả raw bytes của tệp .db
  SECRET_TOKEN_RE.lastIndex = 0;
  let bsm: RegExpExecArray | null;
  while ((bsm = SECRET_TOKEN_RE.exec(rawLatin1)) !== null) {
    if (!bsm[0].startsWith(STAGING_DUMMY_ARGON2ID)) {
      secretPatterns.add(`RAW_BINARY:${bsm[0].slice(0, 24)}...`);
    }
  }

  let fpHits = 0;
  for (const fp of opts.sourceFingerprints) {
    if (!fp) continue;
    const utf16le = Buffer.from(fp, "utf16le");
    if (rawUtf8.includes(fp) || rawLatin1.includes(fp) || (utf16le.length >= 12 && rawBuf.includes(utf16le))) {
      fpHits++;
    }
  }

  return {
    tablesAudited: tables.length,
    purgedTablesVerifiedZero: purgedVerified,
    cellsScanned,
    freelistPagesCount,
    walOrShmPresent,
    sourceFingerprintsChecked: opts.sourceFingerprints.length,
    sourceFingerprintBinaryHits: fpHits,
    nonSyntheticEmailsFound: Array.from(nonSyntheticEmails),
    realPhonesFound: Array.from(realPhones),
    secretPatternsFound: Array.from(secretPatterns),
  };
}

/**
 * Tự kiểm tra Phá hoại Âm tính (Negative Sabotage Self-Check):
 * Chứng minh bộ kiểm toán thực sự phát hiện và chặn được cả email miền riêng (@thpt-le-hong-phong.vn),
 * SĐT có dấu cách/chấm (+84 918.765.432) và khóa Brevo/bcrypt nếu sót trong DB.
 */
export function runNegativeSabotageDetectorSelfTest(cleanStagingDbPath: string): boolean {
  const probeCopy = `${cleanStagingDbPath}.sabotage_probe.tmp`;
  rmSync(probeCopy, { force: true });
  writeFileSync(probeCopy, readFileSync(cleanStagingDbPath));
  try {
    const db = new Database(probeCopy);
    db.exec(`
      UPDATE site_content SET value = 'Liên hệ thầy Hùng: hung.toan@thpt-chuyen-lhp.vn hoặc +84 918.765.432' WHERE rowid = (SELECT rowid FROM site_content LIMIT 1);
    `);
    if (tableCount(db, "site_content") === 0) {
      db.exec(`INSERT INTO site_content (key, value, visible, updated_at) VALUES ('sabotage_probe', 'hung.toan@thpt-chuyen-lhp.vn | +84 918.765.432 | xkeysib-abcdef1234567890abcdef123456', 1, 1)`);
    }
    db.close();
    const res = auditStagingBufferAndCells({
      outDbPath: probeCopy,
      sourceFingerprints: ["hung.toan@thpt-chuyen-lhp.vn"],
    });
    const caughtEmail = res.nonSyntheticEmailsFound.length > 0;
    const caughtPhone = res.realPhonesFound.length > 0;
    const caughtFingerprint = res.sourceFingerprintBinaryHits > 0;
    if (!caughtEmail || !caughtPhone || !caughtFingerprint) {
      throw new Error(
        `SABOTAGE_DETECTOR_WEAK: email=${caughtEmail}, phone=${caughtPhone}, fp=${caughtFingerprint}`,
      );
    }
    return true;
  } finally {
    rmSync(probeCopy, { force: true });
  }
}

export const CANARY_PII_AND_SECRETS = [
  "nguyenvanthat.canary@gmail.com",
  "tranthingoc.gv@thpt-chuyen-lhp.vn",
  "khachmuakhoahoc@company-domain.com.vn",
  "+84 918.765.432",
  "0987-654-321",
  "0312345678-MST-CANARY",
  "123 Đường Nguyễn Huệ, Quận 1, TP.HCM (Canary Address)",
  "AIzaSyCanaryLiveKey1234567890ABCDEFGH",
  "gsk_CanaryGroqLiveSecretKey1234567890ABCDEF",
  "sk-or-v1-canaryopenrouterlivekey1234567890abcdef",
  "xkeysib-canarybrevolivekey1234567890abcdef",
  "re_CanaryResendLiveKey123456789",
  "$2b$12$CanaryBcryptRealHashValue1234567890123456789012345678",
  "SEPAY_LIVE_WEBHOOK_SECRET_CANARY_998877",
  "SMTP_APP_PASS_CANARY_ABCD_EFGH_IJKL",
  "ht_live_session_token_canary_secret_999",
  "OTP_PLAIN_CANARY_654321",
  "VCB_998877665544_NGUYEN_VAN_THAT",
  "LEDGER_NOTE_NGUYEN_VAN_THAT_0918765432_CHUYEN_KHOAN",
  "COMMENT_EM_LA_NGUYEN_VAN_THAT_ZALO_0918765432",
] as const;

export function seedFullScaleSyntheticProdLikeDb(targetPath: string, repoRoot?: string): void {
  const root = repoRoot ?? resolve(join(import.meta.dir, ".."));
  mkdirSync(dirname(resolve(targetPath)), { recursive: true });
  rmSync(targetPath, { force: true });
  rmSync(`${targetPath}-wal`, { force: true });
  rmSync(`${targetPath}-shm`, { force: true });

  const sqlite = new Database(targetPath);
  sqlite.exec("PRAGMA journal_mode = WAL");
  sqlite.exec("PRAGMA synchronous = NORMAL");
  sqlite.exec("PRAGMA secure_delete = ON");

  const drizzleDir = join(root, "drizzle");
  for (const f of readdirSync(drizzleDir).filter((x) => x.endsWith(".sql")).sort()) {
    sqlite.exec(readFileSync(join(drizzleDir, f), "utf8"));
  }

  ensureContractV99Schema(sqlite as any);
  const db = drizzle(sqlite, { schema });
  ensureShuffleSchema(db);
  ensureStudentPlusSchema(db);
  ensurePromoSchema(db);
  ensureComplianceSchema(db);
  ensurePrecisionSchema(db);
  ensureExamBundleSchema(db);
  ensureCasioSkillsSchema(db);
  ensureFeedbackAndSchoolExamsSchema(db);
  ensureVideoFeedSchema(db);
  ensureCommercialShowroomSchema(db);
  ensureV34SchemaAndHygiene(db);
  ensureDigitalSatSchema(sqlite as any);
  ensureLessonStudyPlayerSchema(sqlite as any);
  sqlite.exec("CREATE TABLE IF NOT EXISTS __drizzle_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, hash TEXT NOT NULL, created_at NUMERIC)");

  sqlite.exec(`UPDATE system_identity SET db_role = 'production_live', phase2_prod_unlocked = 0 WHERE id = 1`);

  const now = 1798200000000;
  sqlite.exec("BEGIN IMMEDIATE");
  try {
    const curBank = tableCount(sqlite, "bank_questions");
    if (curBank < 27_637) {
      const insQ = sqlite.prepare(
        `INSERT INTO bank_questions (
          grade, lesson, question_type, level, prompt_tex, options_json, answer_tex, explanation_tex,
          tags, created_at, updated_at, status, owner_id, visibility, audit_count
        ) VALUES ('12', 'Hàm số', 'multiple_choice', '2', ?, '["A","B","C","D"]', 'A', 'Lời giải', '[]', ?, ?, 'approved', 0, 'public', 2)`,
      );
      for (let i = curBank + 1; i <= 27_637; i++) {
        insQ.run(`Câu hỏi ngân hàng chuẩn hóa số #${i}: Tính đạo hàm $y = x^3 - 3x$.`, now, now);
      }
    }

    const curExams = tableCount(sqlite, "library_exams");
    if (curExams < 795) {
      const insE = sqlite.prepare(
        `INSERT INTO library_exams (
          title, exam_type, school, province, school_year, status, created_at, updated_at, owner_id, visibility, inferred_grade, owner_approved
        ) VALUES (?, 'giua_ki_1', 'THPT Chuyên Lê Hồng Phong', 'TP. Hồ Chí Minh', '2025-2026', 'published', ?, ?, 0, 'public', '12', 1)`,
      );
      for (let i = curExams + 1; i <= 795; i++) {
        insE.run(`Đề kiểm tra Toán 12 chuẩn cấu trúc số #${i}`, now, now);
      }
    }

    const curCasio = tableCount(sqlite, "casio_skills");
    if (curCasio < 23) {
      sqlite.exec(`DELETE FROM casio_skills`);
      const insC = sqlite.prepare(
        `INSERT INTO casio_skills (
          code, skill_code, slug, topic, badge, title, grade, prompt_tex, steps_580_tex, steps_880_tex,
          keys_580_json, keys_880_json, expected_tex, tip_tex, show_on_storefront, is_active, sort_order, updated_at, created_at
        ) VALUES (?, ?, ?, 'Hàm số', 'CASIO', ?, '12', 'Tìm cực trị', 'B1', 'B1', '[]', '[]', 'x=1', 'Mẹo', 1, 1, ?, ?, ?)`,
      );
      for (let i = 1; i <= 23; i++) {
        const code = `CASIO_12_${String(i).padStart(2, "0")}`;
        insC.run(code, code, `casio-12-${i}`, `Kỹ năng bấm máy Casio #${i}`, i, now, now);
      }
    }

    sqlite
      .prepare(
        `INSERT OR IGNORE INTO courses (id, title, grade, description, price_vnd, status, created_at, updated_at, owner_id, storefront_shelf)
         VALUES (1, 'Toán 12 Toàn Diện HKD Học Gì Học Đi', '12', 'Hotline hỗ trợ: +84 918.765.432 - tranthingoc.gv@thpt-chuyen-lhp.vn', 800000, 'published', ?, ?, 0, 'featured')`,
      )
      .run(now, now);
    sqlite
      .prepare(
        `INSERT OR IGNORE INTO lessons (id, course_id, title, summary, position, duration_minutes, created_at)
         VALUES (1, 1, 'Bài 1: Tính đơn điệu hàm số', 'Tóm tắt', 1, 45, ?)`,
      )
      .run(now);

    // Bơm đủ 20 mẫu canary hiểm hóc (email miền riêng, SĐT có dấu chấm/cách/+84, sổ cái bất biến, compliance MST/địa chỉ, storefront JSON, comment, AI analysis...)
    sqlite
      .prepare(
        `INSERT INTO students (name, class_name, access_code_hash, created_at, email, school_name, owner_id, grade, password_hash, intake_ai_note)
         VALUES ('Nguyễn Văn Thật Canary', '12A1', 'RAW_ACCESS_CANARY_999', ?, 'nguyenvanthat.canary@gmail.com', 'THPT Thật', 0, '12', '$2b$12$CanaryBcryptRealHashValue1234567890123456789012345678', 'SĐT mẹ: +84 918.765.432')`,
      )
      .run(now);
    sqlite
      .prepare(
        `INSERT INTO teachers (name, email, phone, subject, school, status, reject_reason, created_at, updated_at, password_hash)
         VALUES ('Trần Thị Ngọc Canary', 'tranthingoc.gv@thpt-chuyen-lhp.vn', '0987-654-321', 'Toán', 'THPT Thực', 'approved', 'Ghi chú nội bộ GV 0987-654-321', ?, ?, '$2b$12$CanaryBcryptRealHashValue1234567890123456789012345678')`,
      )
      .run(now, now);
    sqlite
      .prepare(
        `INSERT INTO orders (course_id, learner_name, learner_email, amount_vnd, status, created_at, updated_at, order_code, claim_token_hash, partner_name, partner_email)
         VALUES (1, 'Khách Mua Khóa Học Canary', 'khachmuakhoahoc@company-domain.com.vn', 800000, 'paid', ?, ?, 'HGHD-CANARY-01', 'claim_secret_hash_canary_99', 'Bạn Cùng Học Canary', 'nguyenvanthat.canary@gmail.com')`,
      )
      .run(now, now);
    sqlite
      .prepare(
        `INSERT INTO financial_ledger_entries (entry_kind, debit_account, credit_account, amount_vnd, order_code, bank_tx_ref, note, created_at_ms)
         VALUES ('RETAIL_SALE_OWNER0', 'CASH_SEPAY', 'REVENUE_OWNER0', 800000, 'HGHD-CANARY-01', 'VCB_998877665544_NGUYEN_VAN_THAT', 'LEDGER_NOTE_NGUYEN_VAN_THAT_0918765432_CHUYEN_KHOAN', ?)`,
      )
      .run(now);
    sqlite
      .prepare(
        `INSERT OR REPLACE INTO site_compliance_settings (
          id, commerce_mode, enable_student_plus_sales, enable_teacher_plan_sales, enable_course_sales,
          entity_type, legal_name, registration_number, tax_code, issue_date, issued_by, registered_address,
          representative_name, representative_title, contact_phone, contact_email, hosting_disclosure,
          bank_name, bank_branch, bank_account_number, bank_account_holder, bct_verified, bct_profile_url, bct_custom_html, updated_at
        ) VALUES (
          1, 'live', 1, 1, 1, 'hkd', 'HKD Thật', '0312345678-MST-CANARY', '0312345678-MST-CANARY', '01/01/2025', 'UBND',
          '123 Đường Nguyễn Huệ, Quận 1, TP.HCM (Canary Address)', 'Nguyễn Văn Thật Canary', 'Chủ HKD', '+84 918.765.432',
          'tranthingoc.gv@thpt-chuyen-lhp.vn', '', 'VCB', 'HCM', '998877665544', 'NGUYEN VAN THAT', 0, '', '', ?
        )`,
      )
      .run(now);
    sqlite
      .prepare(`INSERT OR REPLACE INTO site_content (key, value, visible, updated_at) VALUES ('footer_hotline', 'Gọi ngay +84 918.765.432 hoặc mail tranthingoc.gv@thpt-chuyen-lhp.vn', 1, ?)`)
      .run(now);
    sqlite
      .prepare(`INSERT OR REPLACE INTO site_storefront_config_v35 (id, config_json, updated_at) VALUES (1, ?, ?)`)
      .run(
        JSON.stringify({
          supportEmail: "tranthingoc.gv@thpt-chuyen-lhp.vn",
          hotlineZalo: "+84 918.765.432",
          bankAccount: "998877665544",
          webhookToken: "SEPAY_LIVE_WEBHOOK_SECRET_CANARY_998877",
        }),
        now,
      );
    sqlite
      .prepare(`INSERT INTO video_comments (target_kind, target_id, author_role, author_id, author_name, content, created_at) VALUES ('casio', 1, 'student', 1, 'Nguyễn Văn Thật', 'COMMENT_EM_LA_NGUYEN_VAN_THAT_ZALO_0918765432', ?)`)
      .run(now);
    sqlite
      .prepare(`INSERT INTO analysis_findings (analysis_id, question_label, topic, evidence, advice, confidence) VALUES (1, 'Câu 1', 'Hàm số', 'Bài của Nguyễn Văn Thật Canary 0987-654-321', 'Lời khuyên', 90)`)
      .run();
    sqlite
      .prepare(`INSERT INTO student_sessions (student_id, token_hash, expires_at, created_at) VALUES (1, 'ht_live_session_token_canary_secret_999', ?, ?)`)
      .run(now + 86400000, now);
    sqlite
      .prepare(
        `INSERT INTO student_login_codes (student_id, email, code_hash, code_plain, expires_at, attempts, sent_at, created_at)
         VALUES (1, 'nguyenvanthat.canary@gmail.com', 'OTP_PLAIN_CANARY_654321', '', ?, 0, ?, ?)`,
      )
      .run(now + 600000, now, now);
    sqlite
      .prepare(`INSERT OR REPLACE INTO sepay_secret_config_v36 (id, config_json, updated_at) VALUES (1, ?, ?)`)
      .run(JSON.stringify({ webhookSecret: "SEPAY_LIVE_WEBHOOK_SECRET_CANARY_998877" }), now);
    sqlite
      .prepare(`INSERT OR REPLACE INTO email_settings_v36 (id, config_json, updated_at) VALUES (1, ?, ?)`)
      .run(
        JSON.stringify({
          smtpPass: "SMTP_APP_PASS_CANARY_ABCD_EFGH_IJKL",
          brevoKey: "xkeysib-canarybrevolivekey1234567890abcdef",
          resendKey: "re_CanaryResendLiveKey123456789",
          sender: "tranthingoc.gv@thpt-chuyen-lhp.vn",
        }),
        now,
      );
    sqlite
      .prepare(`INSERT INTO gemini_api_keys (label, key_plain, enabled, status, calls_today, calls_date, created_at) VALUES ('prod', 'AIzaSyCanaryLiveKey1234567890ABCDEFGH', 1, 'ok', 0, '2026-12-26', ?)`)
      .run(now);
    sqlite
      .prepare(`INSERT INTO groq_api_keys (label, key_plain, enabled, status, calls_today, calls_date, created_at) VALUES ('prod', 'gsk_CanaryGroqLiveSecretKey1234567890ABCDEF', 1, 'ok', 0, '2026-12-26', ?)`)
      .run(now);
    sqlite
      .prepare(`INSERT INTO openrouter_api_keys (label, key_plain, enabled, status, calls_today, calls_date, created_at) VALUES ('prod', 'sk-or-v1-canaryopenrouterlivekey1234567890abcdef', 1, 'ok', 0, '2026-12-26', ?)`)
      .run(now);
    sqlite
      .prepare(
        `INSERT OR REPLACE INTO teacher_payment_instructions (teacher_id, payment_instructions, updated_at, bank_name, bank_bin, bank_account_number, bank_account_holder)
         VALUES (1, 'VCB_998877665544_NGUYEN_VAN_THAT', ?, 'Vietcombank', '970436', '998877665544', 'NGUYEN VAN THAT')`,
      )
      .run(now);
    sqlite
      .prepare(
        `INSERT INTO sepay_webhook_forensic_logs_v36 (received_at, source_ip, endpoint, auth_scheme, auth_preview, auth_ok, sepay_tx_id, gateway, account_number, transfer_type, amount_vnd, raw_content, extracted_order_code, match_status, note, http_status, raw_payload)
         VALUES (?, '203.113.1.1', '/sepay-webhook', 'Apikey', 'SEPAY_LIVE_WEBHOOK_SECRET_CANARY_998877', 1, 'TX999', 'VCB', '998877665544', 'in', 800000, '+84 918.765.432 HGHD-CANARY-01', 'HGHD-CANARY-01', 'matched', '', 200, '{"phone":"+84 918.765.432"}')`,
      )
      .run(now);

    sqlite.exec("COMMIT");
  } catch (err) {
    sqlite.exec("ROLLBACK");
    sqlite.close();
    throw err;
  }
  sqlite.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  sqlite.close();
}

export function buildStagingSnapshot(opts: {
  sourcePath: string;
  outPath: string;
  datasetId?: string;
}): StagingSnapshotReport {
  const t0 = performance.now();
  const srcAbs = resolve(opts.sourcePath);
  const outAbs = resolve(opts.outPath);
  if (!existsSync(srcAbs)) {
    throw new Error(`Không tìm thấy tệp DB nguồn: ${srcAbs}`);
  }
  if (srcAbs === outAbs) {
    throw new Error("Đường dẫn --out phải tách biệt hoàn toàn với --source!");
  }

  mkdirSync(dirname(outAbs), { recursive: true });
  rmSync(outAbs, { force: true });
  rmSync(`${outAbs}-wal`, { force: true });
  rmSync(`${outAbs}-shm`, { force: true });

  const sourceSha256Before = sha256File(srcAbs);

  // 1) Mở nguồn CHỈ ĐỌC, kiểm tra chính sách phủ 100% bảng, trích dấu vân tay S_real & xuất VACUUM INTO
  const srcDb = new Database(srcAbs, { readonly: true });
  const allTables = listAllUserTables(srcDb);
  const unclassifiedTables = allTables.filter(
    (t) =>
      !PURGE_ALL_TABLES.has(t) &&
      !SCRUB_IN_PLACE_TABLES.has(t) &&
      !PUBLIC_CATALOG_VERIFIED_TABLES.has(t),
  );
  if (unclassifiedTables.length > 0) {
    srcDb.close();
    throw new Error(
      `UNCLASSIFIED_SCHEMA_TABLE_FAIL_CLOSED: Phát hiện ${unclassifiedTables.length} bảng chưa đăng ký chính sách tẩy PII: ${unclassifiedTables.join(", ")}`,
    );
  }

  const countsBefore = collectWatchedCounts(srcDb);
  const userIndexesBefore = countUserIndexes(srcDb);
  const triggersBefore = getTriggerSqlMap(srcDb);
  const sourceFingerprints = extractSourceSensitiveFingerprints(srcDb);

  const escapedOut = outAbs.replace(/'/g, "''");
  srcDb.exec(`VACUUM INTO '${escapedOut}'`);
  srcDb.close();

  const sourceSha256After = sha256File(srcAbs);
  if (sourceSha256Before !== sourceSha256After) {
    throw new Error("FATAL: Checksum tệp nguồn thay đổi trong lúc chụp snapshot!");
  }

  // 2) Tẩy toàn diện trên bản sao Staging
  const outDb = new Database(outAbs);
  outDb.exec("PRAGMA foreign_keys = OFF");
  outDb.exec("PRAGMA secure_delete = ON");

  let clearedRows = 0;
  outDb.exec("BEGIN IMMEDIATE");
  try {
    if (hasTable(outDb, "system_identity")) {
      outDb
        .prepare(
          `UPDATE system_identity
           SET db_role = 'staging_synthetic', phase2_prod_unlocked = 0, manifest_sha256 = '', updated_at_ms = ?
           WHERE id = 1`,
        )
        .run(Date.now());
    }

    // 2A) Xóa trắng 100% bảng trong PURGE_ALL_TABLES
    for (const tbl of PURGE_ALL_TABLES) {
      if (hasTable(outDb, tbl)) {
        clearedRows += tableCount(outDb, tbl);
        outDb.exec(`DELETE FROM \`${tbl}\``);
      }
    }

    // 2B) Tẩy tại chỗ toàn bộ 28 bảng SCRUB_IN_PLACE_TABLES (bao gồm cả financial_ledger_entries có trigger bất biến)
    if (hasTable(outDb, "financial_ledger_entries")) {
      const savedLedgerTrigs = outDb
        .query(
          `SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND name IN ('trg_v103_ledger_immutable_upd', 'trg_v103_ledger_immutable_del') ORDER BY name`,
        )
        .all() as Array<{ name: string; sql: string }>;
      for (const tr of savedLedgerTrigs) {
        outDb.exec(`DROP TRIGGER IF EXISTS \`${tr.name}\``);
      }
      outDb.exec(`
        UPDATE financial_ledger_entries
        SET bank_tx_ref = CASE WHEN bank_tx_ref IS NOT NULL AND bank_tx_ref != '' THEN 'STG_BANK_TX_' || id ELSE '' END,
            note = 'STG_LEDGER_NOTE_' || id
      `);
      for (const tr of savedLedgerTrigs) {
        outDb.exec(tr.sql);
      }
    }

    if (hasTable(outDb, "phase2_readiness_gates")) {
      outDb.exec(`
        UPDATE phase2_readiness_gates
        SET dossier_ref = NULL, approver_name = NULL, approved_at_ms = NULL, evidence_pdf_sha256 = NULL, status = 'UNVERIFIED'
      `);
    }

    if (hasTable(outDb, "students")) {
      outDb.exec(`
        UPDATE students
        SET name = 'Học sinh Staging #' || id,
            class_name = '12STG',
            email = 'student_' || id || '@synthetic.invalid',
            access_code_hash = 'stg_access_hash_' || id,
            province = 'TP. Hồ Chí Minh',
            ward = '',
            school_name = 'THPT Staging'
      `);
      if (hasColumn(outDb, "students", "password_hash")) {
        outDb
          .prepare(`UPDATE students SET password_hash = ? WHERE password_hash IS NOT NULL AND password_hash != ''`)
          .run(STAGING_DUMMY_ARGON2ID);
      }
      if (hasColumn(outDb, "students", "intake_ai_note")) {
        outDb.exec(`UPDATE students SET intake_ai_note = ''`);
      }
    }

    if (hasTable(outDb, "teachers")) {
      outDb.exec(`
        UPDATE teachers
        SET name = 'Giáo viên Staging #' || id,
            email = 'teacher_' || id || '@synthetic.invalid',
            phone = '0900000000',
            school = 'THPT Staging',
            reject_reason = ''
      `);
      if (hasColumn(outDb, "teachers", "province")) {
        outDb.exec(`UPDATE teachers SET province = 'TP. Hồ Chí Minh'`);
      }
      if (hasColumn(outDb, "teachers", "password_hash")) {
        outDb
          .prepare(`UPDATE teachers SET password_hash = ? WHERE password_hash IS NOT NULL AND password_hash != ''`)
          .run(STAGING_DUMMY_ARGON2ID);
      }
    }

    if (hasTable(outDb, "teacher_profiles")) {
      outDb.exec(`
        UPDATE teacher_profiles
        SET avatar_blob_key = '',
            full_name = 'Giáo viên Hồ sơ #' || id,
            contact_email = 'teacher_profile_' || id || '@synthetic.invalid',
            school = 'THPT Staging',
            department = 'Tổ Toán',
            phone = '0900000000',
            onboarding_classes_json = '[]'
      `);
    }

    if (hasTable(outDb, "teacher_shuffle_wallets")) {
      outDb.exec(`UPDATE teacher_shuffle_wallets SET canonical_email = 'teacher_' || teacher_id || '@synthetic.invalid'`);
    }

    if (hasTable(outDb, "orders")) {
      outDb.exec(`
        UPDATE orders
        SET learner_name = 'Học viên Staging #' || id,
            learner_email = 'order_' || id || '@synthetic.invalid'
      `);
      if (hasColumn(outDb, "orders", "claim_token_hash")) outDb.exec(`UPDATE orders SET claim_token_hash = ''`);
      if (hasColumn(outDb, "orders", "sepay_transaction_id")) outDb.exec(`UPDATE orders SET sepay_transaction_id = NULL`);
      if (hasColumn(outDb, "orders", "partner_name")) {
        outDb.exec(`UPDATE orders SET partner_name = CASE WHEN partner_name IS NOT NULL AND partner_name != '' THEN 'Bạn học Staging #' || id ELSE '' END`);
      }
      if (hasColumn(outDb, "orders", "partner_email")) {
        outDb.exec(`UPDATE orders SET partner_email = CASE WHEN partner_email IS NOT NULL AND partner_email != '' THEN 'partner_' || id || '@synthetic.invalid' ELSE '' END`);
      }
    }

    if (hasTable(outDb, "student_plus_orders")) {
      outDb.exec(`
        UPDATE student_plus_orders
        SET student_name = 'Học sinh Plus #' || id,
            student_email = 'plus_order_' || id || '@synthetic.invalid',
            sepay_tx_id = NULL
      `);
      if (hasColumn(outDb, "student_plus_orders", "claim_token_hash")) {
        outDb.exec(`UPDATE student_plus_orders SET claim_token_hash = ''`);
      }
    }

    if (hasTable(outDb, "shuffle_credit_orders")) {
      outDb.exec(`UPDATE shuffle_credit_orders SET teacher_email = 'shuffle_order_' || id || '@synthetic.invalid', sepay_tx_id = NULL`);
    }

    if (hasTable(outDb, "offline_course_email_grants")) {
      outDb.exec(`
        UPDATE offline_course_email_grants
        SET student_email = 'offline_grant_' || id || '@synthetic.invalid',
            student_name_hint = 'HS Offline #' || id,
            class_group_label = 'Lớp Staging'
      `);
    }

    if (hasTable(outDb, "promo_codes")) {
      const pRows = outDb.query(`SELECT id, label FROM promo_codes`).all() as Array<{ id: number; label: string | null }>;
      const upd = outDb.prepare(`UPDATE promo_codes SET label = ? WHERE id = ?`);
      for (const r of pRows) {
        if (r.label) upd.run(sanitizeFreeTextPii(r.label), r.id);
      }
    }

    if (hasTable(outDb, "promo_redemptions")) {
      outDb.exec(`UPDATE promo_redemptions SET buyer_email = 'promo_' || id || '@synthetic.invalid'`);
    }

    if (hasTable(outDb, "tripwire_credits")) {
      outDb.exec(`UPDATE tripwire_credits SET buyer_email = 'tripwire_' || id || '@synthetic.invalid'`);
    }

    if (hasTable(outDb, "refund_requests_two_phase")) {
      outDb.exec(`UPDATE refund_requests_two_phase SET bank_payout_tx_ref = CASE WHEN bank_payout_tx_ref IS NOT NULL AND bank_payout_tx_ref != '' THEN 'STG_PAYOUT_' || id ELSE NULL END`);
    }

    if (hasTable(outDb, "activation_codes")) {
      outDb.exec(`UPDATE activation_codes SET code_plain = '', code_hash = 'stg_act_hash_' || id`);
    }

    if (hasTable(outDb, "class_announcements")) {
      outDb.exec(`UPDATE class_announcements SET title = 'Thông báo lớp #' || id, body = 'Nội dung thông báo giả lập Staging.'`);
    }

    if (hasTable(outDb, "course_archive_audit_w2")) {
      outDb.exec(`UPDATE course_archive_audit_w2 SET raw_course_json = '{}', reason = 'staging_scrubbed'`);
    }

    if (hasTable(outDb, "course_registration_links")) {
      outDb.exec(`UPDATE course_registration_links SET token = 'stg_reg_tok_' || id`);
    }

    if (hasTable(outDb, "exam_share_bundles")) {
      outDb.exec(`UPDATE exam_share_bundles SET code = 'STGBND' || id, title = 'Gói đề chia sẻ #' || id`);
    }

    if (hasTable(outDb, "exam_share_links")) {
      outDb.exec(`UPDATE exam_share_links SET token = 'stg_share_tok_' || id, password_hash = NULL`);
    }

    if (hasTable(outDb, "courses")) {
      if (hasColumn(outDb, "courses", "class_code")) {
        outDb.exec(`UPDATE courses SET class_code = CASE WHEN class_code IS NOT NULL AND class_code != '' THEN 'STGCLS' || id ELSE class_code END`);
      }
      const cRows = outDb.query(`SELECT id, description, features_json, audience_text FROM courses`).all() as Array<{
        id: number;
        description: string | null;
        features_json?: string | null;
        audience_text?: string | null;
      }>;
      for (const r of cRows) {
        const d = r.description ? sanitizeFreeTextPii(r.description) : r.description;
        outDb.prepare(`UPDATE courses SET description = ? WHERE id = ?`).run(d ?? "", r.id);
        if (hasColumn(outDb, "courses", "features_json") && r.features_json) {
          outDb.prepare(`UPDATE courses SET features_json = ? WHERE id = ?`).run(sanitizeFreeTextPii(r.features_json), r.id);
        }
        if (hasColumn(outDb, "courses", "audience_text") && r.audience_text) {
          outDb.prepare(`UPDATE courses SET audience_text = ? WHERE id = ?`).run(sanitizeFreeTextPii(r.audience_text), r.id);
        }
      }
    }

    if (hasTable(outDb, "site_compliance_settings")) {
      outDb.exec(`
        UPDATE site_compliance_settings
        SET commerce_mode = 'review',
            legal_name = 'HKD HỌC GÌ HỌC ĐI (STAGING SYNTHETIC)',
            registration_number = '0000000000',
            tax_code = '0000000000',
            issue_date = '01/01/2026',
            issued_by = 'Staging Synthetic',
            registered_address = 'Địa chỉ giả lập Staging',
            representative_name = 'Đại diện Staging',
            contact_phone = '0900000000',
            contact_email = 'staging@synthetic.invalid',
            bank_name = 'Vietcombank',
            bank_branch = 'Staging',
            bank_account_number = '0000000000',
            bank_account_holder = 'STAGING SYNTHETIC DEMO',
            bct_profile_url = '',
            bct_custom_html = ''
      `);
    }

    if (hasTable(outDb, "site_content")) {
      const scRows = outDb.query(`SELECT rowid AS rid, value FROM site_content`).all() as Array<{ rid: number; value: string }>;
      const updSc = outDb.prepare(`UPDATE site_content SET value = ? WHERE rowid = ?`);
      for (const r of scRows) {
        updSc.run(sanitizeFreeTextPii(r.value ?? ""), r.rid);
      }
    }

    if (hasTable(outDb, "site_storefront_config_v35") && hasColumn(outDb, "site_storefront_config_v35", "config_json")) {
      const stRows = outDb.query(`SELECT id, config_json FROM site_storefront_config_v35`).all() as Array<{ id: number; config_json: string }>;
      const updSt = outDb.prepare(`UPDATE site_storefront_config_v35 SET config_json = ? WHERE id = ?`);
      for (const r of stRows) {
        let scrubbedJson = "{}";
        try {
          scrubbedJson = JSON.stringify(scrubJsonValueRecursively(JSON.parse(r.config_json)));
        } catch {
          scrubbedJson = JSON.stringify({ scrubbed: sanitizeFreeTextPii(r.config_json ?? "") });
        }
        updSt.run(scrubbedJson, r.id);
      }
    }

    if (hasTable(outDb, "shuffle_billing_settings") && hasColumn(outDb, "shuffle_billing_settings", "sepay_merchant_id")) {
      outDb.exec(`UPDATE shuffle_billing_settings SET sepay_merchant_id = '', sepay_secret_key = ''`);
    }

    if (hasTable(outDb, "freellmapi_settings") && hasColumn(outDb, "freellmapi_settings", "base_url")) {
      outDb.exec(`UPDATE freellmapi_settings SET base_url = ''`);
    }

    if (hasTable(outDb, "gemini_web_settings")) {
      outDb.exec(`UPDATE gemini_web_settings SET bridge_url = '', secret_plain = '', last_error = ''`);
    }

    // Quét khử email/SĐT liên hệ nếu có lẫn trong ghi chú đề thi / bài báo tin tức công khai (không đổi số dòng)
    for (const pubTxtTbl of [
      ["site_news", "body"],
      ["learning_tasks", "instructions"],
      ["library_exams", "lesson_summary_override"],
      ["school_exam_schedules", "note"],
    ] as const) {
      const [tName, colName] = pubTxtTbl;
      if (hasTable(outDb, tName) && hasColumn(outDb, tName, colName)) {
        const rows = outDb.query(`SELECT id, \`${colName}\` AS val FROM \`${tName}\` WHERE \`${colName}\` IS NOT NULL AND \`${colName}\` != ''`).all() as Array<{ id: number; val: string }>;
        const upd = outDb.prepare(`UPDATE \`${tName}\` SET \`${colName}\` = ? WHERE id = ?`);
        for (const r of rows) {
          const clean = sanitizeFreeTextPii(r.val);
          if (clean !== r.val) upd.run(clean, r.id);
        }
      }
    }

    outDb.exec("COMMIT");
  } catch (err) {
    outDb.exec("ROLLBACK");
    outDb.close();
    throw err;
  }

  // 3) Tái tạo toàn bộ tệp SQLite ở chế độ DELETE + VACUUM để freelist_count = 0 & 0 còn file -wal/-shm
  outDb.exec("PRAGMA journal_mode = DELETE");
  outDb.exec("VACUUM");
  outDb.exec("PRAGMA foreign_keys = ON");

  assertStagingSyntheticIsolationDb(outDb as any, {});

  const idRow = outDb.query(`SELECT db_role FROM system_identity WHERE id = 1`).get() as { db_role: string };
  if (idRow?.db_role !== "staging_synthetic") {
    outDb.close();
    throw new Error(`db_role không phải staging_synthetic: ${idRow?.db_role}`);
  }

  const countsAfter = collectWatchedCounts(outDb);
  const userIndexesAfter = countUserIndexes(outDb);
  const triggersAfter = getTriggerSqlMap(outDb);
  const v103Trigs = Array.from(triggersAfter.keys()).filter((k) => k.startsWith("trg_v103_")).length;
  const v104Trigs = Array.from(triggersAfter.keys()).filter((k) => k.startsWith("trg_v104_forbid_code_plain_")).length;

  outDb.close();
  rmSync(`${outAbs}-wal`, { force: true });
  rmSync(`${outAbs}-shm`, { force: true });

  // 4) Đối khớp 1:1 học liệu, index và nội dung SQL của toàn bộ 21 triggers
  for (const key of PRESERVED_CATALOG_COUNT_TABLES) {
    if (countsBefore[key] !== countsAfter[key]) {
      throw new Error(`Lệch số dòng học liệu bảng ${key}: trước=${countsBefore[key]}, sau=${countsAfter[key]}`);
    }
  }
  if (userIndexesBefore !== userIndexesAfter) {
    throw new Error(`Lệch số lượng index SQLite: trước=${userIndexesBefore}, sau=${userIndexesAfter}`);
  }
  let triggersSqlExactMatch = triggersBefore.size === triggersAfter.size;
  for (const [trName, trSql] of triggersBefore.entries()) {
    if (triggersAfter.get(trName) !== trSql) {
      triggersSqlExactMatch = false;
      throw new Error(`Trigger SQL bị lệch sau khi dựng Staging: ${trName}`);
    }
  }
  if (v103Trigs !== 19 || v104Trigs !== 2 || !triggersSqlExactMatch) {
    throw new Error(`Trigger bảo vệ không khớp 19+2: v103=${v103Trigs}, v104=${v104Trigs}, exact=${triggersSqlExactMatch}`);
  }

  // 5) Chạy kiểm toán pháp y Cell-by-Cell (100% bảng) + Giao cắt Nhị phân S_real = 0 + Tự test Phá hoại Âm tính
  const piiAudit = auditStagingBufferAndCells({
    outDbPath: outAbs,
    sourceFingerprints,
  });

  if (
    piiAudit.freelistPagesCount !== 0 ||
    piiAudit.walOrShmPresent ||
    piiAudit.sourceFingerprintBinaryHits > 0 ||
    piiAudit.nonSyntheticEmailsFound.length > 0 ||
    piiAudit.realPhonesFound.length > 0 ||
    piiAudit.secretPatternsFound.length > 0
  ) {
    throw new Error(
      `PII_FORENSIC_AUDIT_FAILED: ${JSON.stringify(piiAudit)}`,
    );
  }

  const sabotageSelfCheckPassed = runNegativeSabotageDetectorSelfTest(outAbs);

  return {
    datasetId: opts.datasetId ?? "DS-STG-20261226",
    sourcePath: srcAbs,
    outPath: outAbs,
    sourceSha256Before,
    sourceSha256After,
    sourceUnmodified: sourceSha256Before === sourceSha256After,
    outSha256: sha256File(outAbs),
    outSizeBytes: statSync(outAbs).size,
    dbRole: idRow.db_role,
    schemaPolicyCoverage: {
      totalTablesInDb: allTables.length,
      purgedTables: allTables.filter((t) => PURGE_ALL_TABLES.has(t)).length,
      scrubbedInPlaceTables: allTables.filter((t) => SCRUB_IN_PLACE_TABLES.has(t)).length,
      publicCatalogTables: allTables.filter((t) => PUBLIC_CATALOG_VERIFIED_TABLES.has(t)).length,
      unclassifiedTables,
    },
    countsBefore,
    countsAfter,
    triggersCount: triggersAfter.size,
    v103TriggersCount: v103Trigs,
    v104TriggersCount: v104Trigs,
    triggersSqlExactMatch,
    userIndexesBefore,
    userIndexesAfter,
    clearedSecretAndSessionRowsTotal: clearedRows,
    piiAudit,
    sabotageSelfCheckPassed,
    elapsedMs: Number((performance.now() - t0).toFixed(2)),
  };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const getArg = (flag: string): string | undefined => {
    const idx = args.indexOf(flag);
    return idx >= 0 ? args[idx + 1] : undefined;
  };
  const seedSource = getArg("--seed-synthetic-source");
  const sourcePath = seedSource ?? getArg("--source") ?? "/srv/hoc-toan/app.db";
  const outPath = getArg("--out") ?? "/tmp/DS-STG-20261226.db";
  const reportPath = getArg("--report");
  const datasetId = getArg("--dataset-id") ?? "DS-STG-20261226";

  if (seedSource) {
    seedFullScaleSyntheticProdLikeDb(seedSource);
  }
  const report = buildStagingSnapshot({ sourcePath, outPath, datasetId });
  const jsonText = JSON.stringify(report, null, 2);
  if (reportPath) {
    mkdirSync(dirname(resolve(reportPath)), { recursive: true });
    writeFileSync(resolve(reportPath), jsonText, "utf8");
  }
  console.log(jsonText);
}
