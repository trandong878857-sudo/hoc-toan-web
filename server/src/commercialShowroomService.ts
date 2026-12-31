import { verifyMagicClassroomEntryV51 } from "./v51ExperienceRemediation";
import { remediateHscaExamTaxonomyV41 } from "./classroomV4KnttHydrator";
// Phân hệ Thương mại Giai đoạn 1–2–3 cho Học Gì Học Đi (hocgihocdi.online):
// - Kiến trúc Gói Đề Thực Chiến 10+10 nối ExamLink + Video chọn lọc từng câu + Kế thừa video sang Đề Song Sinh đổi số 1-1
// - Khóa Học Ghi Sẵn 2 Tầng: Cơ bản SGK (249k) -> Chuyển gói bù chênh lệch (+150k trong 14 ngày / +179k sau 14 ngày) lên Nâng cao (+SBT) giữ 100% tiến độ
// - Ví khấu trừ 100% Gói Mồi 39.000đ trong 7 ngày (tripwire_credits), Gói Combo (product_bundles) và Gói Đôi Bạn Cùng Bàn (2 tài khoản độc lập)
// - Hệ thống Mã giảm giá (promo_codes) & Đại sứ Giáo viên (tự cộng lượt trộn vào teacher_shuffle_wallets)
// - Làm thử 5 câu + xem 1 video chữa trên Mặt tiền không cần đăng nhập (chống lộ câu thứ 6..N)
// - Luồng video bảo mật ký HMAC (/api/media/solution-stream/:videoId) & SEO tự động (/robots.txt, /sitemap.xml)

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { hasBankAuditCountColumn } from "./policy/approvedBankSql";
import {
  getArchivedCourseIdsW2Db,
  resolveCanonicalCourseContentCountsDb,
  syncOwnerBankConfigUnifiedDb,
} from "./policy/w2DataAndCatalog";
import {
  resolveFallbackPreviewQuestionsForTarget,
  cleanLivingDdgvtTitle,
  ddgvtExamNumber,
  runShowroomV2CatalogMigration,
  runShowroomV3LivingCatalogMigration,
  runShowroomV31CatalogMigration,
  runShowroomV32CatalogMigration,
} from "./showroomV2MigrationAndPreviews";
import {
  assertCompliancePaymentAllowed,
  getSiteComplianceConfig,
  REVIEW_PAYMENT_BLOCK_MESSAGE,
  HIDDEN_PAYMENT_BLOCK_MESSAGE,
  type CommerceMode,
} from "./complianceService";
import { buildVietQrPayload, ORDER_CODE_ALPHABET } from "./vietqr";
import { ensureStudentPlusSchema } from "./studentPlusService";
import { ensureShuffleSchema } from "./shuffleService";
import {
  COMMERCIAL_CATALOG_17_V99,
  grantCommercialOrderEntitlementsDb,
} from "./policy/entitlementAlgebra";
import {
  sendDuoPartnerInviteEmail,
  sendExamAlertMilestoneEmail,
  sendExamAlertWelcomeEmail,
  sendShowroomReceiptEmail,
} from "./standalone/mail";
import { courseHasFourStepContent } from "./lessonStudyPlayerService";
import { getSqliteMutationStamp } from "./policy/canonicalCounts";
import { isSemesterOrRegularExamType } from "./uxExperienceRound2Service";

export type ProductKind = "tripwire_pack" | "exam_pack" | "course_2tier";
export type TargetSegment =
  | "tn_7plus"
  | "tn_85plus"
  | "vact_20"
  | "hsca_10_10"
  | "dgnl_vact_hsca"
  | "sat_math"
  | "sgk_10"
  | "sgk_11"
  | "sgk_12";
export type StorefrontShelf = "none" | "tripwire" | "exam_10_10" | "sgk_sbt";
export type CourseTier = "basic" | "advanced";
export type ExamFlavor = "tn_thpt" | "dgnl" | "hsca" | "sat_math";
export type StudentLearningMode = "roadmap" | "exam_only";

type AnyDrizzleDb = {
  run: (q: ReturnType<typeof sql>) => unknown;
  all: <T = Record<string, unknown>>(q: ReturnType<typeof sql>) => T[];
};

const initializedShowroomDbs = new WeakSet<object>();
const seededShowroomDbs = new WeakSet<object>();

function dbRun(db: unknown, query: ReturnType<typeof sql>): void {
  const d = db as AnyDrizzleDb;
  if (typeof d?.run === "function") {
    d.run(query);
  }
}

function dbAll<T = Record<string, unknown>>(db: unknown, query: ReturnType<typeof sql>): T[] {
  const d = db as AnyDrizzleDb;
  if (typeof d?.all === "function") {
    return d.all<T>(query) ?? [];
  }
  return [];
}

function tableExists(db: unknown, name: string): boolean {
  return Boolean(
    dbAll<{ name: string }>(
      db,
      sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ${name} LIMIT 1`,
    )[0],
  );
}

export function sha256HexSync(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

export function normalizeEmailAddr(raw: string): string {
  return (raw ?? "").trim().toLowerCase();
}

function getStreamHmacSecret(): string | null {
  // Đợt 5.3 (B7): Tách bạch tuyệt đối secret ký stream video khỏi secret webhook SePay (fail-closed).
  const candidate =
    process.env.MEDIA_STREAM_SECRET?.trim() ||
    process.env.MEDIA_SIGN_SECRET?.trim() ||
    "";
  return candidate.length >= 16 ? candidate : null;
}

export function signSolutionVideoStreamUrl(opts: {
  videoId: number;
  viewerTag?: string;
  ttlMs?: number;
}): string {
  const secret = getStreamHmacSecret();
  if (!secret) {
    throw Object.assign(
      new Error("Thiếu biến môi trường MEDIA_STREAM_SECRET (>= 16 ký tự) để ký đường dẫn phát video bảo mật."),
      { status: 500, code: "MEDIA_STREAM_SECRET_REQUIRED" },
    );
  }
  const exp = Date.now() + (opts.ttlMs ?? 30 * 60 * 1000);
  const viewer = (opts.viewerTag ?? "member").slice(0, 64);
  const payload = `${opts.videoId}:${exp}:${viewer}`;
  const sig = createHmac("sha256", secret)
    .update(payload, "utf8")
    .digest("hex")
    .slice(0, 32);
  return `/api/media/solution-stream/${opts.videoId}?exp=${exp}&v=${encodeURIComponent(viewer)}&sig=${sig}`;
}

export function verifySolutionVideoStreamSignature(opts: {
  videoId: number;
  exp: number;
  viewerTag: string;
  sig: string;
  nowMs?: number;
}): boolean {
  const secret = getStreamHmacSecret();
  if (!secret) return false;
  const now = opts.nowMs ?? Date.now();
  if (!Number.isFinite(opts.exp) || opts.exp < now) return false;
  if (!opts.sig || opts.sig.length !== 32) return false;
  const payload = `${opts.videoId}:${opts.exp}:${opts.viewerTag}`;
  const expected = createHmac("sha256", secret)
    .update(payload, "utf8")
    .digest("hex")
    .slice(0, 32);
  try {
    return timingSafeEqual(Buffer.from(expected, "utf8"), Buffer.from(opts.sig, "utf8"));
  } catch {
    return false;
  }
}

const EPHEMERAL_DRIVE_MP4_SECRET_V51 = randomBytes(32).toString("hex");
function getDriveMp4HmacSecretV51(): string {
  return getStreamHmacSecret() || EPHEMERAL_DRIVE_MP4_SECRET_V51;
}

export function signDriveMp4StreamUrlV51(
  rawUrl: string,
  opts?: { viewerTag?: string; ttlMs?: number },
): string {
  const s = String(rawUrl ?? "").trim();
  if (!s) return "";
  const dm =
    /^\/api\/media\/drive-mp4\/([A-Za-z0-9_-]{20,64})(?:\?.*)?$/.exec(s) ||
    s.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{20,64})/i) ||
    s.match(/drive\.google\.com\/(?:open|uc)\?[^#]*id=([A-Za-z0-9_-]{20,64})/i);
  const driveId = dm?.[1];
  if (!driveId) return s;
  const exp = Date.now() + (opts?.ttlMs ?? 2 * 3600 * 1000);
  const vt = String(opts?.viewerTag ?? "room-v51").slice(0, 64);
  const payload = `drive-mp4-v51:${driveId}:${exp}:${vt}`;
  const sig = createHmac("sha256", getDriveMp4HmacSecretV51())
    .update(payload, "utf8")
    .digest("hex")
    .slice(0, 32);
  return `/api/media/drive-mp4/${driveId}?exp=${exp}&vt=${encodeURIComponent(vt)}&sig=${sig}`;
}

export function verifyDriveMp4StreamSignatureV51(opts: {
  driveId: string;
  exp: number;
  viewerTag: string;
  sig: string;
  nowMs?: number;
}): boolean {
  const now = opts.nowMs ?? Date.now();
  if (!opts.driveId || !Number.isFinite(opts.exp) || opts.exp < now) return false;
  if (!opts.sig || opts.sig.length !== 32) return false;
  const payload = `drive-mp4-v51:${opts.driveId}:${opts.exp}:${opts.viewerTag}`;
  const expected = createHmac("sha256", getDriveMp4HmacSecretV51())
    .update(payload, "utf8")
    .digest("hex")
    .slice(0, 32);
  try {
    return timingSafeEqual(Buffer.from(expected, "utf8"), Buffer.from(opts.sig, "utf8"));
  } catch {
    return false;
  }
}

export function ensureCommercialShowroomSchema(db: unknown): void {
  const rawSq = (db as any)?.$client ?? (db as any)?.session?.client;
  if (rawSq && typeof rawSq.prepare === 'function') { try { remediateHscaExamTaxonomyV41(rawSq); } catch {} }
  if (!db || typeof db !== "object") return;
  if (initializedShowroomDbs.has(db)) return;
  const d = db as AnyDrizzleDb;
  if (typeof d.run !== "function") return;

  // 1. Bổ sung các cột additive trên bảng hiện có (bọc try-catch để chạy được cả trên DB test tối giản)
  const alters: Array<ReturnType<typeof sql>> = [
    // courses
    sql`ALTER TABLE courses ADD COLUMN product_kind TEXT NOT NULL DEFAULT 'course_2tier'`,
    sql`ALTER TABLE courses ADD COLUMN target_segment TEXT NOT NULL DEFAULT 'sgk_12'`,
    sql`ALTER TABLE courses ADD COLUMN list_price_vnd INTEGER NOT NULL DEFAULT 0`,
    sql`ALTER TABLE courses ADD COLUMN advanced_price_vnd INTEGER NOT NULL DEFAULT 0`,
    sql`ALTER TABLE courses ADD COLUMN early_upgrade_diff_vnd INTEGER NOT NULL DEFAULT 150000`,
    sql`ALTER TABLE courses ADD COLUMN late_upgrade_diff_vnd INTEGER NOT NULL DEFAULT 179000`,
    sql`ALTER TABLE courses ADD COLUMN early_upgrade_days INTEGER NOT NULL DEFAULT 14`,
    sql`ALTER TABLE courses ADD COLUMN duo_price_vnd INTEGER NOT NULL DEFAULT 0`,
    sql`ALTER TABLE courses ADD COLUMN tripwire_credit_eligible INTEGER NOT NULL DEFAULT 1`,
    sql`ALTER TABLE courses ADD COLUMN storefront_shelf TEXT NOT NULL DEFAULT 'none'`,
    sql`ALTER TABLE courses ADD COLUMN storefront_order INTEGER NOT NULL DEFAULT 0`,
    sql`ALTER TABLE courses ADD COLUMN badge_text TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE courses ADD COLUMN default_learning_mode TEXT NOT NULL DEFAULT 'exam_only'`,
    sql`ALTER TABLE courses ADD COLUMN admin_unpublished INTEGER NOT NULL DEFAULT 0`,
    // course_enrollments
    sql`ALTER TABLE course_enrollments ADD COLUMN enrolled_tier TEXT NOT NULL DEFAULT 'advanced'`,
    sql`ALTER TABLE course_enrollments ADD COLUMN paid_amount_vnd INTEGER NOT NULL DEFAULT 0`,
    sql`ALTER TABLE course_enrollments ADD COLUMN basic_enrolled_at INTEGER`,
    sql`ALTER TABLE course_enrollments ADD COLUMN upgraded_at INTEGER`,
    // orders
    sql`ALTER TABLE orders ADD COLUMN order_purpose TEXT NOT NULL DEFAULT 'new_purchase'`,
    sql`ALTER TABLE orders ADD COLUMN target_tier TEXT NOT NULL DEFAULT 'basic'`,
    sql`ALTER TABLE orders ADD COLUMN bundle_id INTEGER`,
    sql`ALTER TABLE orders ADD COLUMN is_duo_order INTEGER NOT NULL DEFAULT 0`,
    sql`ALTER TABLE orders ADD COLUMN partner_name TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE orders ADD COLUMN partner_email TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE orders ADD COLUMN tripwire_credit_id INTEGER`,
    sql`ALTER TABLE orders ADD COLUMN tripwire_discount_vnd INTEGER NOT NULL DEFAULT 0`,
    sql`ALTER TABLE orders ADD COLUMN promo_code TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE orders ADD COLUMN original_amount_vnd INTEGER NOT NULL DEFAULT 0`,
    sql`ALTER TABLE orders ADD COLUMN discount_amount_vnd INTEGER NOT NULL DEFAULT 0`,
    sql`ALTER TABLE orders ADD COLUMN claim_token_hash TEXT`,
    sql`ALTER TABLE orders ADD COLUMN claimed_session_at INTEGER`,
    sql`ALTER TABLE orders ADD COLUMN buyer_grade TEXT NOT NULL DEFAULT '12'`,
    sql`ALTER TABLE orders ADD COLUMN tripwire_target TEXT NOT NULL DEFAULT ''`,
    // students
    sql`ALTER TABLE students ADD COLUMN learning_mode TEXT NOT NULL DEFAULT 'roadmap'`,
    // bank_questions & library_exam_questions (dòng dõi Đề Song Sinh đổi số 1-1)
    sql`ALTER TABLE bank_questions ADD COLUMN parent_question_id INTEGER`,
    sql`ALTER TABLE library_exam_questions ADD COLUMN parent_question_id INTEGER`,
    // exam_share_links (khóa bảo vệ đề nằm trong gói trả phí)
    sql`ALTER TABLE exam_share_links ADD COLUMN required_course_id INTEGER`,
    // lessons & questions (hỗ trợ 2 ngăn SGK vs SBT)
    sql`ALTER TABLE lessons ADD COLUMN summary_pdf_blob_key TEXT`,
    sql`ALTER TABLE lessons ADD COLUMN advanced_video_blob_key TEXT`,
    sql`ALTER TABLE lessons ADD COLUMN advanced_video_url TEXT`,
    sql`ALTER TABLE questions ADD COLUMN content_tier TEXT NOT NULL DEFAULT 'basic'`,
    // student_sessions (theo dõi thiết bị giới hạn 2 thiết bị Giai đoạn 2)
    sql`ALTER TABLE student_sessions ADD COLUMN device_hint TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE student_sessions ADD COLUMN last_seen_at INTEGER`,
  ];

  for (const q of alters) {
    try {
      d.run(q);
    } catch {
      // Cột đã tồn tại hoặc bảng chưa được khởi tạo trong unit test cô lập
    }
  }

  // 2. Tạo các bảng mới Giai đoạn 2 & 3
  const creates: Array<ReturnType<typeof sql>> = [
    sql`
      CREATE TABLE IF NOT EXISTS exam_alert_subscribers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL UNIQUE,
        student_name TEXT NOT NULL DEFAULT '',
        grade TEXT NOT NULL DEFAULT '12_2k9',
        exam_keys_json TEXT NOT NULL DEFAULT '["vact","hsca","tot_nghiep"]',
        consent_accepted INTEGER NOT NULL DEFAULT 1,
        consent_at INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        source_tag TEXT NOT NULL DEFAULT 'exam_countdown_2k9',
        unsubscribe_token TEXT NOT NULL,
        welcome_sent_at INTEGER,
        converted_order_code TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )
    `,
    sql`CREATE INDEX IF NOT EXISTS idx_exam_alert_subscribers_status ON exam_alert_subscribers(status)`,
    sql`
      CREATE TABLE IF NOT EXISTS exam_alert_dispatch_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        subscriber_id INTEGER NOT NULL,
        milestone_key TEXT NOT NULL,
        sent_at INTEGER NOT NULL,
        UNIQUE(subscriber_id, milestone_key)
      )
    `,
    sql`
      CREATE TABLE IF NOT EXISTS course_exam_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        course_id INTEGER NOT NULL,
        slot_number INTEGER NOT NULL,
        variant_role TEXT NOT NULL DEFAULT 'original',
        title_override TEXT NOT NULL DEFAULT '',
        generated_exam_id INTEGER,
        library_exam_id INTEGER,
        share_link_id INTEGER,
        duration_minutes INTEGER NOT NULL DEFAULT 90,
        exam_flavor TEXT NOT NULL DEFAULT 'tn_thpt',
        is_free_preview INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        UNIQUE(course_id, slot_number, variant_role)
      )
    `,
    sql`
      CREATE TABLE IF NOT EXISTS lesson_bank_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lesson_id INTEGER NOT NULL,
        bank_question_id INTEGER NOT NULL,
        content_tier TEXT NOT NULL DEFAULT 'basic',
        section_kind TEXT NOT NULL DEFAULT 'sgk_exercise',
        position INTEGER NOT NULL DEFAULT 0,
        is_free_preview INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        UNIQUE(lesson_id, bank_question_id)
      )
    `,
    sql`
      CREATE TABLE IF NOT EXISTS tripwire_credits (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER,
        buyer_email TEXT NOT NULL,
        source_order_id INTEGER NOT NULL UNIQUE,
        credit_amount_vnd INTEGER NOT NULL DEFAULT 39000,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        redeemed_order_code TEXT,
        redeemed_at INTEGER
      )
    `,
    sql`
      CREATE TABLE IF NOT EXISTS student_tripwire_targets (
        student_id INTEGER PRIMARY KEY,
        target_key TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      )
    `,
    sql`
      CREATE TABLE IF NOT EXISTS product_bundles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        subtitle TEXT NOT NULL DEFAULT '',
        badge_text TEXT NOT NULL DEFAULT '',
        grade TEXT NOT NULL DEFAULT 'Lớp 12',
        list_price_vnd INTEGER NOT NULL,
        price_vnd INTEGER NOT NULL,
        grant_learning_mode TEXT NOT NULL DEFAULT 'roadmap',
        grant_plus_days INTEGER NOT NULL DEFAULT 0,
        tripwire_credit_eligible INTEGER NOT NULL DEFAULT 1,
        is_featured INTEGER NOT NULL DEFAULT 0,
        storefront_order INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'published',
        admin_unpublished INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )
    `,
    sql`
      CREATE TABLE IF NOT EXISTS product_bundle_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        bundle_id INTEGER NOT NULL,
        course_id INTEGER NOT NULL,
        granted_tier TEXT NOT NULL DEFAULT 'advanced',
        UNIQUE(bundle_id, course_id)
      )
    `,
    sql`
      CREATE TABLE IF NOT EXISTS promo_codes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        label TEXT NOT NULL DEFAULT '',
        discount_kind TEXT NOT NULL DEFAULT 'percent',
        discount_value INTEGER NOT NULL,
        max_discount_vnd INTEGER,
        min_order_vnd INTEGER NOT NULL DEFAULT 0,
        applicable_scopes TEXT NOT NULL DEFAULT 'all',
        max_uses INTEGER,
        max_uses_per_email INTEGER NOT NULL DEFAULT 1,
        used_count INTEGER NOT NULL DEFAULT 0,
        affiliate_teacher_id INTEGER,
        reward_teacher_credits INTEGER NOT NULL DEFAULT 0,
        reward_commission_percent INTEGER NOT NULL DEFAULT 0,
        starts_at INTEGER,
        expires_at INTEGER,
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )
    `,
    sql`
      CREATE TABLE IF NOT EXISTS promo_redemptions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        promo_code_id INTEGER NOT NULL,
        code TEXT NOT NULL,
        order_kind TEXT NOT NULL DEFAULT 'course',
        order_code TEXT NOT NULL UNIQUE,
        buyer_email TEXT NOT NULL DEFAULT '',
        original_amount_vnd INTEGER NOT NULL,
        discount_amount_vnd INTEGER NOT NULL,
        final_amount_vnd INTEGER NOT NULL,
        affiliate_teacher_id INTEGER,
        rewarded_credits INTEGER NOT NULL DEFAULT 0,
        commission_vnd INTEGER NOT NULL DEFAULT 0,
        paid_at INTEGER NOT NULL
      )
    `,
  ];

  for (const c of creates) {
    try {
      d.run(c);
    } catch {
      // Bỏ qua nếu đã tồn tại
    }
  }

  try {
    d.run(sql`CREATE INDEX IF NOT EXISTS idx_bank_q_parent ON bank_questions(parent_question_id)`);
  } catch {}
  try {
    d.run(sql`CREATE INDEX IF NOT EXISTS idx_tripwire_email ON tripwire_credits(buyer_email, expires_at)`);
  } catch {}

  initializedShowroomDbs.add(db);
  try { d.run(sql`ALTER TABLE courses ADD COLUMN admin_unpublished INTEGER NOT NULL DEFAULT 0`); } catch {}
  try { d.run(sql`ALTER TABLE product_bundles ADD COLUMN admin_unpublished INTEGER NOT NULL DEFAULT 0`); } catch {}
  seedPhase3CatalogDefaults(db);
  // UX Round 2 (Mục 12): Mở hiển thị kệ Showroom 5 bậc trên DB live đúng 1 lần nếu Admin chưa chủ động ẩn
  try {
    dbRun(db, sql`CREATE TABLE IF NOT EXISTS ux_round2_migrations (flag_key TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)`);
    const done = dbAll<{ flag_key: string }>(db, sql`SELECT flag_key FROM ux_round2_migrations WHERE flag_key = 'phase3_showroom_default_published_v1' LIMIT 1`);
    if (done.length === 0) {
      dbRun(db, sql`UPDATE courses SET status = 'published' WHERE storefront_shelf != 'none' AND owner_id = 0 AND COALESCE(admin_unpublished, 0) = 0`);
      dbRun(db, sql`UPDATE product_bundles SET status = 'published' WHERE COALESCE(admin_unpublished, 0) = 0`);
      dbRun(db, sql`INSERT OR REPLACE INTO ux_round2_migrations (flag_key, applied_at) VALUES ('phase3_showroom_default_published_v1', ${Date.now()})`);
    }
  } catch {}
  runShowroomV2CatalogMigration(db);
  runShowroomV3LivingCatalogMigration(db);
  runShowroomV31CatalogMigration(db);
  runShowroomV32CatalogMigration(db);
  try { syncLivingGraduation2627Exams(db); } catch { /* không chặn boot nếu DB test thiếu bảng */ }
}

/**
 * Khởi tạo khung sản phẩm mẫu Thang giá 5 bậc ở trạng thái 'draft' (chỉ chạy 1 lần khi chưa có kệ hàng nào).
 * Không bao giờ tự đăng 'published' khi thầy chưa gắn đề thật.
 */
export function seedPhase3CatalogDefaults(db: unknown): void {
  if (!db || typeof db !== "object") return;
  if (seededShowroomDbs.has(db)) return;
  seededShowroomDbs.add(db);
  if (!tableExists(db, "courses") || !tableExists(db, "product_bundles")) return;

  const existingShelf = dbAll<{ cnt: number }>(
    db,
    sql`SELECT COUNT(*) AS cnt FROM courses WHERE storefront_shelf != 'none'`,
  )[0]?.cnt ?? 0;
  if (existingShelf > 0) return;

  const now = Date.now();
  const insertDraftCourse = (item: {
    title: string;
    grade: string;
    description: string;
    productKind: ProductKind;
    targetSegment: TargetSegment;
    listPriceVnd: number;
    priceVnd: number;
    advancedPriceVnd: number;
    duoPriceVnd: number;
    shelf: StorefrontShelf;
    order: number;
    badge: string;
    learningMode: StudentLearningMode;
  }): number => {
    dbRun(
      db,
      sql`
        INSERT INTO courses (
          title, grade, description, price_vnd, status, owner_id, auto_approve,
          product_kind, target_segment, list_price_vnd, advanced_price_vnd,
          early_upgrade_diff_vnd, late_upgrade_diff_vnd, early_upgrade_days,
          duo_price_vnd, tripwire_credit_eligible, storefront_shelf, storefront_order,
          badge_text, default_learning_mode, created_at, updated_at
        ) VALUES (
          ${item.title}, ${item.grade}, ${item.description}, ${item.priceVnd}, 'published', 0, 0,
          ${item.productKind}, ${item.targetSegment}, ${item.listPriceVnd}, ${item.advancedPriceVnd},
          150000, 179000, 14,
          ${item.duoPriceVnd}, ${item.productKind === "tripwire_pack" ? 0 : 1}, ${item.shelf}, ${item.order},
          ${item.badge}, ${item.learningMode}, ${now}, ${now}
        )
      `,
    );
    return dbAll<{ id: number }>(db, sql`SELECT last_insert_rowid() AS id`)[0]?.id ?? 0;
  };

  try {
    insertDraftCourse({
      title: "Gói Khởi Động 2+2 Đề Thực Chiến & Casio Chọn Lọc",
      grade: "Lớp 12",
      description: "2 đề chuẩn online + video chữa câu chốt điểm + 2 đề tương tự đổi số 1-1. Khấu trừ lại đủ 100% (39.000đ) khi nâng cấp trong 7 ngày.",
      productKind: "tripwire_pack",
      targetSegment: "tn_7plus",
      listPriceVnd: 99000,
      priceVnd: 39000,
      advancedPriceVnd: 0,
      duoPriceVnd: 0,
      shelf: "tripwire",
      order: 1,
      badge: "VÉ KHỞI ĐỘNG · HOÀN 100% KHI NÂNG CẤP",
      learningMode: "exam_only",
    });

    const id7Plus = insertDraftCourse({
      title: "Tổ Hợp 10+10 Đề Chắc Điểm 7+ Tốt Nghiệp THPT",
      grade: "Lớp 12",
      description: "10 đề chuẩn cấu trúc mới làm trực tuyến + video thầy chữa các câu chốt điểm 6.0-7.5 + 10 đề tương tự đổi số 1-1 khóa chắc phản xạ.",
      productKind: "exam_pack",
      targetSegment: "tn_7plus",
      listPriceVnd: 350000,
      priceVnd: 199000,
      advancedPriceVnd: 0,
      duoPriceVnd: 338000,
      shelf: "exam_10_10",
      order: 1,
      badge: "MỤC TIÊU 7+ CHẮC ĐIỂM",
      learningMode: "exam_only",
    });

    insertDraftCourse({
      title: "Tổ Hợp 10+10 Đề Bứt Phá 8.5+ Tốt Nghiệp THPT",
      grade: "Lớp 12",
      description: "Tăng cường video phân tích các câu vận dụng thực tế, xác suất có điều kiện, Oxyz và tối ưu hàm số chuẩn cấu trúc mới kèm 10 đề đổi số 1-1.",
      productKind: "exam_pack",
      targetSegment: "tn_85plus",
      listPriceVnd: 420000,
      priceVnd: 249000,
      advancedPriceVnd: 0,
      duoPriceVnd: 418000,
      shelf: "exam_10_10",
      order: 2,
      badge: "BỨT PHÁ 8.5+ ĐẠI HỌC TOP",
      learningMode: "exam_only",
    });

    const idDgnl = insertDraftCourse({
      title: "Tổ Hợp 10+10 Đề ĐGNL V-ACT & Chuyên Biệt",
      grade: "Lớp 12",
      description: "10 đề Tư duy Toán & Phân tích số liệu thực chiến + video chữa câu phân loại + 10 đề tương tự đổi số 1-1 giữ nguyên cấu trúc bảng biểu.",
      productKind: "exam_pack",
      targetSegment: "dgnl_vact_hsca",
      listPriceVnd: 499000,
      priceVnd: 299000,
      advancedPriceVnd: 0,
      duoPriceVnd: 518000,
      shelf: "exam_10_10",
      order: 3,
      badge: "ĐGNL V-ACT & CHUYÊN BIỆT",
      learningMode: "exam_only",
    });

    insertDraftCourse({
      title: "Tổ Hợp 10+10 Đề Digital SAT Math Thực Chiến",
      grade: "Lớp 11-12",
      description: "10 đề chuẩn Module 1 & Module 2 Digital SAT + video phân tích bẫy tư duy 650-780+ + 10 đề tương tự đổi số 1-1 luyện tốc độ.",
      productKind: "exam_pack",
      targetSegment: "sat_math",
      listPriceVnd: 799000,
      priceVnd: 399000,
      advancedPriceVnd: 0,
      duoPriceVnd: 698000,
      shelf: "exam_10_10",
      order: 4,
      badge: "DIGITAL SAT MATH 750+",
      learningMode: "exam_only",
    });

    const idSgk12 = insertDraftCourse({
      title: "Toán 12 Kết Nối Tri Thức — Học Sẵn Cả Năm (SGK & SBT)",
      grade: "Lớp 12",
      description: "Ngăn Cơ bản: Video bài giảng SGK 16:9 + Ví dụ & Bài tập SGK. Ngăn Nâng cao: Mở rộng trọn bộ bài tập Sách bài tập & vận dụng.",
      productKind: "course_2tier",
      targetSegment: "sgk_12",
      listPriceVnd: 399000,
      priceVnd: 249000,
      advancedPriceVnd: 399000,
      duoPriceVnd: 438000,
      shelf: "sgk_sbt",
      order: 1,
      badge: "TỰ HỌC CẢ NĂM · NÂNG CẤP LINH HOẠT",
      learningMode: "roadmap",
    });

    insertDraftCourse({
      title: "Toán 11 Kết Nối Tri Thức — Học Sẵn Cả Năm (SGK & SBT)",
      grade: "Lớp 11",
      description: "Nắm trọn gốc SGK Toán 11 bằng video 16:9 tinh gọn, nâng cấp mở khóa Sách bài tập bất cứ lúc nào mà vẫn giữ nguyên tiến độ.",
      productKind: "course_2tier",
      targetSegment: "sgk_11",
      listPriceVnd: 399000,
      priceVnd: 249000,
      advancedPriceVnd: 399000,
      duoPriceVnd: 438000,
      shelf: "sgk_sbt",
      order: 2,
      badge: "SGK & SÁCH BÀI TẬP LỚP 11",
      learningMode: "roadmap",
    });

    insertDraftCourse({
      title: "Toán 10 Kết Nối Tri Thức — Học Sẵn Cả Năm (SGK & SBT)",
      grade: "Lớp 10",
      description: "Xây nền tảng Toán 10 vững chắc ngay từ Chương I với video bài giảng SGK 16:9, ví dụ mẫu và tầng bài tập SBT nâng cao.",
      productKind: "course_2tier",
      targetSegment: "sgk_10",
      listPriceVnd: 399000,
      priceVnd: 249000,
      advancedPriceVnd: 399000,
      duoPriceVnd: 438000,
      shelf: "sgk_sbt",
      order: 3,
      badge: "SGK & SÁCH BÀI TẬP LỚP 10",
      learningMode: "roadmap",
    });

    // Seed 3 gói Combo mẫu (draft)
    const insertBundle = (b: {
      slug: string;
      title: string;
      subtitle: string;
      badge: string;
      listPrice: number;
      price: number;
      plusDays: number;
      featured: number;
      order: number;
      items: Array<{ courseId: number; tier: CourseTier }>;
    }) => {
      dbRun(
        db,
        sql`
          INSERT OR IGNORE INTO product_bundles (
            slug, title, subtitle, badge_text, grade, list_price_vnd, price_vnd,
            grant_learning_mode, grant_plus_days, tripwire_credit_eligible,
            is_featured, storefront_order, status, created_at, updated_at
          ) VALUES (
            ${b.slug}, ${b.title}, ${b.subtitle}, ${b.badge}, 'Lớp 12', ${b.listPrice}, ${b.price},
            'roadmap', ${b.plusDays}, 1, ${b.featured}, ${b.order}, 'published', ${now}, ${now}
          )
        `,
      );
      const bid = dbAll<{ id: number }>(
        db,
        sql`SELECT id FROM product_bundles WHERE slug = ${b.slug} LIMIT 1`,
      )[0]?.id;
      if (bid) {
        for (const it of b.items) {
          if (it.courseId > 0) {
            dbRun(
              db,
              sql`INSERT OR IGNORE INTO product_bundle_items (bundle_id, course_id, granted_tier) VALUES (${bid}, ${it.courseId}, ${it.tier})`,
            );
          }
        }
      }
    };

    insertBundle({
      slug: "combo-kep-tn-dgnl",
      title: "Combo Song Hành Tốt Nghiệp + ĐGNL (40 Đề Thực Chiến)",
      subtitle: "Gồm trọn bộ 10+10 Đề 7+ TN THPT và 10+10 Đề ĐGNL V-ACT / Chuyên biệt.",
      badge: "TIẾT KIỆM 99.000Đ",
      listPrice: 498000,
      price: 399000,
      plusDays: 90,
      featured: 0,
      order: 1,
      items: [
        { courseId: id7Plus, tier: "advanced" },
        { courseId: idDgnl, tier: "advanced" },
      ],
    });

    insertBundle({
      slug: "combo-ve-dich-75-tn",
      title: "Combo Quốc Dân Về Đích 7.5+ (Khóa SGK+SBT Nâng Cao + 20 Đề 7+)",
      subtitle: "Học chắc toàn bộ SGK + Sách bài tập Toán 12 cả năm kèm 20 đề thực chiến 7+ và 180 ngày Casio Plus.",
      badge: "ĐƯỢC CHỌN NHIỀU NHẤT · TIẾT KIỆM 99K",
      listPrice: 598000,
      price: 499000,
      plusDays: 180,
      featured: 1,
      order: 2,
      items: [
        { courseId: idSgk12, tier: "advanced" },
        { courseId: id7Plus, tier: "advanced" },
      ],
    });

    insertBundle({
      slug: "combo-toan-dien-2k9",
      title: "Combo Toàn Diện Cả Năm (SGK+SBT + 20 Đề TN + 20 Đề ĐGNL + Casio V3)",
      subtitle: "Mở khóa trọn gói mọi học liệu lớp 12 và 365 ngày Học Tốt Plus & 46 video Casio V3.",
      badge: "TRỌN GÓI VIP · TIẾT KIỆM 248K",
      listPrice: 897000,
      price: 649000,
      plusDays: 365,
      featured: 0,
      order: 3,
      items: [
        { courseId: idSgk12, tier: "advanced" },
        { courseId: id7Plus, tier: "advanced" },
        { courseId: idDgnl, tier: "advanced" },
      ],
    });
  } catch {
    // Giữ an toàn nếu schema test tùy biến
  }
}

// ===== 1. Đồng bộ 2 chiều Ngân hàng Owner (teacher_id = 0 <-> site_compliance_settings) =====
export interface UnifiedOwnerBank {
  bankBin: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  paymentInstructions: string;
  configured: boolean;
}

export function resolveUnifiedOwnerBank(db: unknown): UnifiedOwnerBank {
  ensureComplianceSchemaSafe(db);
  let tRow:
    | {
        bank_name: string;
        bank_bin: string;
        bank_account_number: string;
        bank_account_holder: string;
        payment_instructions: string;
      }
    | undefined;
  if (tableExists(db, "teacher_payment_instructions")) {
    tRow = dbAll<{
      bank_name: string;
      bank_bin: string;
      bank_account_number: string;
      bank_account_holder: string;
      payment_instructions: string;
    }>(
      db,
      sql`SELECT bank_name, bank_bin, bank_account_number, bank_account_holder, payment_instructions FROM teacher_payment_instructions WHERE teacher_id = 0 LIMIT 1`,
    )[0];
  }
  const cCfg = getSiteComplianceConfig(db);

  // ADM-07: Ưu tiên đọc từ site_compliance_settings (nguồn chuẩn pháp lý HKD), fallback sang teacher_payment_instructions(0)
  const bankBin = (cCfg.bankBin || tRow?.bank_bin || "").replace(/\D+/g, "");
  const accountNumber = (cCfg.bankAccountNumber || tRow?.bank_account_number || "").replace(/\D+/g, "");
  const bankName = (cCfg.bankName || tRow?.bank_name || "").trim();
  const accountHolder = (cCfg.bankAccountHolder || tRow?.bank_account_holder || "").trim();
  const paymentInstructions = (tRow?.payment_instructions || "").trim();
  const configured = /^\d{6}$/.test(bankBin) && /^\d{6,19}$/.test(accountNumber);

  return {
    bankBin,
    bankName,
    accountNumber,
    accountHolder,
    paymentInstructions,
    configured,
  };
}

function ensureComplianceSchemaSafe(db: unknown) {
  try {
    getSiteComplianceConfig(db);
  } catch {}
}

export function syncTeacherZeroBankToCompliance(
  db: unknown,
  info: { bankBin: string; bankName: string; accountNumber: string; accountHolder: string },
): void {
  syncOwnerBankConfigUnifiedDb(db, info);
}

// ===== 2. Ví khấu trừ Gói mồi 39.000đ trong 7 ngày & Mã giảm giá (Voucher / Đại sứ GV) =====
export interface ActiveTripwireCredit {
  id: number;
  creditAmountVnd: number;
  expiresAt: number;
  remainingHours: number;
}

export function findActiveTripwireCredit(
  db: unknown,
  opts: { studentId?: number | null; buyerEmail?: string | null; nowMs?: number },
): ActiveTripwireCredit | null {
  ensureCommercialShowroomSchema(db);
  const now = opts.nowMs ?? Date.now();
  const cleanEmail = normalizeEmailAddr(opts.buyerEmail ?? "");
  let row: { id: number; credit_amount_vnd: number; expires_at: number } | undefined;

  if (opts.studentId && opts.studentId > 0 && cleanEmail) {
    row = dbAll<{ id: number; credit_amount_vnd: number; expires_at: number }>(
      db,
      sql`
        SELECT id, credit_amount_vnd, expires_at
        FROM tripwire_credits
        WHERE redeemed_order_code IS NULL
          AND expires_at > ${now}
          AND (student_id = ${opts.studentId} OR buyer_email = ${cleanEmail})
        ORDER BY credit_amount_vnd DESC, expires_at ASC
        LIMIT 1
      `,
    )[0];
  } else if (opts.studentId && opts.studentId > 0) {
    row = dbAll<{ id: number; credit_amount_vnd: number; expires_at: number }>(
      db,
      sql`
        SELECT id, credit_amount_vnd, expires_at
        FROM tripwire_credits
        WHERE redeemed_order_code IS NULL
          AND expires_at > ${now}
          AND student_id = ${opts.studentId}
        ORDER BY credit_amount_vnd DESC, expires_at ASC
        LIMIT 1
      `,
    )[0];
  } else if (cleanEmail) {
    row = dbAll<{ id: number; credit_amount_vnd: number; expires_at: number }>(
      db,
      sql`
        SELECT id, credit_amount_vnd, expires_at
        FROM tripwire_credits
        WHERE redeemed_order_code IS NULL
          AND expires_at > ${now}
          AND buyer_email = ${cleanEmail}
        ORDER BY credit_amount_vnd DESC, expires_at ASC
        LIMIT 1
      `,
    )[0];
  }

  if (!row) return null;
  return {
    id: row.id,
    creditAmountVnd: row.credit_amount_vnd,
    expiresAt: row.expires_at,
    remainingHours: Math.max(1, Math.ceil((row.expires_at - now) / 3_600_000)),
  };
}

export interface PromoValidationResult {
  valid: boolean;
  code: string;
  label: string;
  discountVnd: number;
  promoId: number | null;
  affiliateTeacherId: number | null;
  rewardTeacherCredits: number;
  rewardCommissionPercent: number;
  reason?: string;
}

export function evaluatePromoCode(
  db: unknown,
  opts: {
    rawCode?: string | null;
    amountAfterCreditsVnd: number;
    scope: "course" | "student_plus" | "shuffle";
    buyerEmail?: string | null;
    nowMs?: number;
  },
): PromoValidationResult {
  ensureCommercialShowroomSchema(db);
  const code = (opts.rawCode ?? "").trim().toUpperCase();
  if (!code) {
    return {
      valid: false,
      code: "",
      label: "",
      discountVnd: 0,
      promoId: null,
      affiliateTeacherId: null,
      rewardTeacherCredits: 0,
      rewardCommissionPercent: 0,
    };
  }
  const now = opts.nowMs ?? Date.now();
  const row = dbAll<{
    id: number;
    code: string;
    label: string;
    discount_kind: string;
    discount_value: number;
    max_discount_vnd: number | null;
    min_order_vnd: number;
    applicable_scopes: string;
    max_uses: number | null;
    max_uses_per_email: number;
    used_count: number;
    affiliate_teacher_id: number | null;
    reward_teacher_credits: number;
    reward_commission_percent: number;
    starts_at: number | null;
    expires_at: number | null;
    enabled: number;
  }>(db, sql`SELECT * FROM promo_codes WHERE code = ${code} LIMIT 1`)[0];

  if (!row || !row.enabled) {
    return {
      valid: false,
      code,
      label: "",
      discountVnd: 0,
      promoId: null,
      affiliateTeacherId: null,
      rewardTeacherCredits: 0,
      rewardCommissionPercent: 0,
      reason: "Mã ưu đãi không tồn tại hoặc đã tạm tắt.",
    };
  }
  if (row.starts_at && now < row.starts_at) {
    return {
      valid: false,
      code,
      label: row.label,
      discountVnd: 0,
      promoId: null,
      affiliateTeacherId: null,
      rewardTeacherCredits: 0,
      rewardCommissionPercent: 0,
      reason: "Mã ưu đãi này chưa tới giờ mở.",
    };
  }
  if (row.expires_at && now > row.expires_at) {
    return {
      valid: false,
      code,
      label: row.label,
      discountVnd: 0,
      promoId: null,
      affiliateTeacherId: null,
      rewardTeacherCredits: 0,
      rewardCommissionPercent: 0,
      reason: "Mã ưu đãi đã hết hạn sử dụng.",
    };
  }
  if (row.max_uses !== null && row.used_count >= row.max_uses) {
    return {
      valid: false,
      code,
      label: row.label,
      discountVnd: 0,
      promoId: null,
      affiliateTeacherId: null,
      rewardTeacherCredits: 0,
      rewardCommissionPercent: 0,
      reason: "Mã ưu đãi đã hết lượt sử dụng.",
    };
  }
  if (row.applicable_scopes !== "all" && row.applicable_scopes !== opts.scope) {
    return {
      valid: false,
      code,
      label: row.label,
      discountVnd: 0,
      promoId: null,
      affiliateTeacherId: null,
      rewardTeacherCredits: 0,
      rewardCommissionPercent: 0,
      reason: "Mã ưu đãi không áp dụng cho nhóm gói này.",
    };
  }
  if (opts.amountAfterCreditsVnd < row.min_order_vnd) {
    return {
      valid: false,
      code,
      label: row.label,
      discountVnd: 0,
      promoId: null,
      affiliateTeacherId: null,
      rewardTeacherCredits: 0,
      rewardCommissionPercent: 0,
      reason: `Đơn tối thiểu ${row.min_order_vnd.toLocaleString("vi-VN")}đ mới áp dụng được mã này.`,
    };
  }
  const cleanEmail = normalizeEmailAddr(opts.buyerEmail ?? "");
  if (cleanEmail && row.max_uses_per_email > 0) {
    const usedByEmail =
      dbAll<{ cnt: number }>(
        db,
        sql`SELECT COUNT(*) AS cnt FROM promo_redemptions WHERE promo_code_id = ${row.id} AND buyer_email = ${cleanEmail}`,
      )[0]?.cnt ?? 0;
    if (usedByEmail >= row.max_uses_per_email) {
      return {
        valid: false,
        code,
        label: row.label,
        discountVnd: 0,
        promoId: null,
        affiliateTeacherId: null,
        rewardTeacherCredits: 0,
        rewardCommissionPercent: 0,
        reason: "Email này đã dùng hết lượt của mã ưu đãi.",
      };
    }
  }

  let rawDiscount =
    row.discount_kind === "fixed_vnd"
      ? row.discount_value
      : Math.round((opts.amountAfterCreditsVnd * row.discount_value) / 100 / 1000) * 1000;
  if (row.max_discount_vnd !== null && rawDiscount > row.max_discount_vnd) {
    rawDiscount = row.max_discount_vnd;
  }
  rawDiscount = Math.max(0, Math.min(rawDiscount, opts.amountAfterCreditsVnd - 10_000));

  return {
    valid: true,
    code: row.code,
    label: row.label || `Giảm ${rawDiscount.toLocaleString("vi-VN")}đ`,
    discountVnd: rawDiscount,
    promoId: row.id,
    affiliateTeacherId: row.affiliate_teacher_id,
    rewardTeacherCredits: row.reward_teacher_credits,
    rewardCommissionPercent: row.reward_commission_percent,
  };
}

// ===== 3. Tính giá thanh toán Showroom (Gói đề, Khóa 2 tầng, Bù chênh lệch SBT, Combo, Đôi bạn cùng bàn) =====
export interface ShowroomPricingQuote {
  commerceMode: CommerceMode;
  reviewNotice: string | null;
  targetKind: "course" | "bundle";
  targetId: number;
  title: string;
  orderPurpose: "new_purchase" | "tier_upgrade" | "bundle_purchase";
  targetTier: CourseTier;
  isDuoOrder: boolean;
  listPriceVnd: number;
  basePriceVnd: number;
  priorEnrollmentDeductionVnd: number;
  tripwireCreditId: number | null;
  tripwireDiscountVnd: number;
  promoCode: string;
  promoLabel: string;
  promoDiscountVnd: number;
  promoError: string | null;
  finalAmountVnd: number;
  isWithinEarlyUpgradeWindow: boolean;
  earlyUpgradeDaysRemaining: number | null;
}

export function previewShowroomCheckout(
  db: unknown,
  opts: {
    targetKind: "course" | "bundle";
    targetId: number;
    tier?: CourseTier;
    orderPurpose?: "new_purchase" | "tier_upgrade" | "bundle_purchase";
    isDuo?: boolean;
    studentId?: number | null;
    buyerEmail?: string | null;
    promoCode?: string | null;
    nowMs?: number;
  },
): ShowroomPricingQuote {
  ensureCommercialShowroomSchema(db);
  const now = opts.nowMs ?? Date.now();
  const compliance = getSiteComplianceConfig(db);
  const reviewNotice =
    compliance.commerceMode === "review"
      ? REVIEW_PAYMENT_BLOCK_MESSAGE
      : compliance.commerceMode === "hidden"
        ? HIDDEN_PAYMENT_BLOCK_MESSAGE
        : null;

  let resolvedStudentId = opts.studentId ?? null;
  const cleanEmail = normalizeEmailAddr(opts.buyerEmail ?? "");
  if (!resolvedStudentId && cleanEmail && tableExists(db, "students")) {
    resolvedStudentId =
      dbAll<{ id: number }>(
        db,
        sql`SELECT id FROM students WHERE lower(email) = ${cleanEmail} LIMIT 1`,
      )[0]?.id ?? null;
  }

  if (opts.targetKind === "bundle") {
    const bundle = dbAll<{
      id: number;
      title: string;
      list_price_vnd: number;
      price_vnd: number;
      tripwire_credit_eligible: number;
      status: string;
    }>(db, sql`SELECT * FROM product_bundles WHERE id = ${opts.targetId} LIMIT 1`)[0];
    if (!bundle) throw new Error("Không tìm thấy gói Combo này.");

    const bItems = dbAll<{ course_id: number; granted_tier: string }>(
      db,
      sql`SELECT course_id, granted_tier FROM product_bundle_items WHERE bundle_id = ${bundle.id}`,
    );

    // Khấu trừ khóa lẻ học sinh đã mở trong vòng 30 ngày gần nhất
    let priorDeduction = 0;
    if (resolvedStudentId && bItems.length && tableExists(db, "course_enrollments")) {
      const thirtyDaysAgo = now - 30 * 86_400_000;
      for (const it of bItems) {
        const enr = dbAll<{ paid_amount_vnd: number; created_at: number }>(
          db,
          sql`SELECT paid_amount_vnd, created_at FROM course_enrollments WHERE student_id = ${resolvedStudentId} AND course_id = ${it.course_id} LIMIT 1`,
        )[0];
        if (enr && enr.paid_amount_vnd > 0 && Number(enr.created_at) >= thirtyDaysAgo) {
          priorDeduction += enr.paid_amount_vnd;
        }
      }
    }

    const basePriceVnd = bundle.price_vnd;
    priorDeduction = Math.min(priorDeduction, Math.max(0, basePriceVnd - 99_000));
    let running = basePriceVnd - priorDeduction;

    const tw = bundle.tripwire_credit_eligible
      ? findActiveTripwireCredit(db, { studentId: resolvedStudentId, buyerEmail: cleanEmail, nowMs: now })
      : null;
    const twDiscount = tw ? Math.min(tw.creditAmountVnd, Math.max(0, running - 50_000)) : 0;
    running -= twDiscount;

    const promo = evaluatePromoCode(db, {
      rawCode: opts.promoCode,
      amountAfterCreditsVnd: running,
      scope: "course",
      buyerEmail: cleanEmail,
      nowMs: now,
    });
    const floorVnd = Math.max(99_000, Math.round(basePriceVnd * 0.6) - priorDeduction);
    const promoDiscount = promo.valid ? Math.max(0, Math.min(promo.discountVnd, running - floorVnd)) : 0;
    const finalAmountVnd = Math.max(10_000, running - promoDiscount);

    return {
      commerceMode: compliance.commerceMode,
      reviewNotice,
      targetKind: "bundle",
      targetId: bundle.id,
      title: bundle.title,
      orderPurpose: "bundle_purchase",
      targetTier: "advanced",
      isDuoOrder: false,
      listPriceVnd: bundle.list_price_vnd,
      basePriceVnd,
      priorEnrollmentDeductionVnd: priorDeduction,
      tripwireCreditId: twDiscount > 0 && tw ? tw.id : null,
      tripwireDiscountVnd: twDiscount,
      promoCode: promo.valid ? promo.code : "",
      promoLabel: promo.valid ? promo.label : "",
      promoDiscountVnd: promoDiscount,
      promoError: opts.promoCode?.trim() && !promo.valid ? (promo.reason ?? "Mã không hợp lệ") : null,
      finalAmountVnd,
      isWithinEarlyUpgradeWindow: false,
      earlyUpgradeDaysRemaining: null,
    };
  }

  // targetKind === "course"
  const course = dbAll<{
    id: number;
    title: string;
    price_vnd: number;
    list_price_vnd: number;
    advanced_price_vnd: number;
    early_upgrade_diff_vnd: number;
    late_upgrade_diff_vnd: number;
    early_upgrade_days: number;
    duo_price_vnd: number;
    tripwire_credit_eligible: number;
    product_kind: ProductKind;
  }>(db, sql`SELECT * FROM courses WHERE id = ${opts.targetId} LIMIT 1`)[0];
  if (!course) throw new Error("Không tìm thấy gói học hoặc bộ đề.");

  const existingEnr =
    resolvedStudentId && tableExists(db, "course_enrollments")
      ? dbAll<{
          enrolled_tier: string;
          paid_amount_vnd: number;
          basic_enrolled_at: number | null;
          created_at: number;
        }>(
          db,
          sql`SELECT enrolled_tier, paid_amount_vnd, basic_enrolled_at, created_at FROM course_enrollments WHERE student_id = ${resolvedStudentId} AND course_id = ${course.id} LIMIT 1`,
        )[0]
      : undefined;

  const isUpgrade =
    opts.orderPurpose === "tier_upgrade" ||
    (course.product_kind === "course_2tier" &&
      existingEnr?.enrolled_tier === "basic" &&
      (opts.tier === "advanced"));

  let basePriceVnd = course.price_vnd;
  let listPriceVnd = course.list_price_vnd > 0 ? course.list_price_vnd : course.price_vnd;
  let targetTier: CourseTier =
    course.product_kind === "course_2tier" ? (opts.tier ?? "basic") : "advanced";
  let orderPurpose: "new_purchase" | "tier_upgrade" = "new_purchase";
  let isDuoOrder = Boolean(opts.isDuo && course.duo_price_vnd > 0 && !isUpgrade);
  let isWithinEarly = false;
  let earlyDaysRemaining: number | null = null;

  if (isUpgrade) {
    if (existingEnr?.enrolled_tier === "advanced") {
      throw new Error("Tài khoản của em đã ở Gói Nâng cao (+Sách bài tập) của khóa này rồi.");
    }
    orderPurpose = "tier_upgrade";
    targetTier = "advanced";
    isDuoOrder = false;
    const anchorMs = Number(existingEnr?.basic_enrolled_at ?? existingEnr?.created_at ?? now);
    const windowMs = (course.early_upgrade_days || 14) * 86_400_000;
    const elapsed = Math.max(0, now - anchorMs);
    isWithinEarly = elapsed <= windowMs;
    earlyDaysRemaining = isWithinEarly ? Math.max(1, Math.ceil((windowMs - elapsed) / 86_400_000)) : 0;
    basePriceVnd = isWithinEarly
      ? course.early_upgrade_diff_vnd || 150_000
      : course.late_upgrade_diff_vnd || 179_000;
    listPriceVnd = Math.max(basePriceVnd, course.late_upgrade_diff_vnd || 179_000);
  } else if (isDuoOrder) {
    basePriceVnd = course.duo_price_vnd;
    listPriceVnd = (course.price_vnd || basePriceVnd) * 2;
  } else if (course.product_kind === "course_2tier" && targetTier === "advanced" && course.advanced_price_vnd > 0) {
    basePriceVnd = course.advanced_price_vnd;
    listPriceVnd = Math.max(course.list_price_vnd, course.price_vnd + (course.late_upgrade_diff_vnd || 179_000));
  }

  let running = basePriceVnd;
  const canUseTripwire =
    course.product_kind !== "tripwire_pack" &&
    Boolean(course.tripwire_credit_eligible) &&
    orderPurpose === "new_purchase";
  const tw = canUseTripwire
    ? findActiveTripwireCredit(db, { studentId: resolvedStudentId, buyerEmail: cleanEmail, nowMs: now })
    : null;
  const twDiscount = tw ? Math.min(tw.creditAmountVnd, Math.max(0, running - 30_000)) : 0;
  running -= twDiscount;

  const promo = evaluatePromoCode(db, {
    rawCode: opts.promoCode,
    amountAfterCreditsVnd: running,
    scope: "course",
    buyerEmail: cleanEmail,
    nowMs: now,
  });
  const floorVnd = Math.max(20_000, Math.round(basePriceVnd * 0.6));
  const promoDiscount = promo.valid ? Math.max(0, Math.min(promo.discountVnd, running - floorVnd)) : 0;
  const finalAmountVnd = Math.max(10_000, running - promoDiscount);

  return {
    commerceMode: compliance.commerceMode,
    reviewNotice,
    targetKind: "course",
    targetId: course.id,
    title: course.title,
    orderPurpose,
    targetTier,
    isDuoOrder,
    listPriceVnd,
    basePriceVnd,
    priorEnrollmentDeductionVnd: 0,
    tripwireCreditId: twDiscount > 0 && tw ? tw.id : null,
    tripwireDiscountVnd: twDiscount,
    promoCode: promo.valid ? promo.code : "",
    promoLabel: promo.valid ? promo.label : "",
    promoDiscountVnd: promoDiscount,
    promoError: opts.promoCode?.trim() && !promo.valid ? (promo.reason ?? "Mã không hợp lệ") : null,
    finalAmountVnd,
    isWithinEarlyUpgradeWindow: isWithinEarly,
    earlyUpgradeDaysRemaining: earlyDaysRemaining,
  };
}

function generateShowroomOrderCode(db: unknown): string {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const bytes = randomBytes(8);
    let suffix = "";
    for (let i = 0; i < 8; i += 1) {
      suffix += ORDER_CODE_ALPHABET[(bytes[i] ?? 0) % ORDER_CODE_ALPHABET.length];
    }
    const code = `HT${suffix}`;
    const hit = dbAll<{ id: number }>(
      db,
      sql`SELECT id FROM orders WHERE order_code = ${code} LIMIT 1`,
    )[0];
    if (!hit) return code;
  }
  return `HT${Date.now().toString(36).toUpperCase().slice(-8)}`;
}

export interface CreatedShowroomOrder {
  orderId: number;
  orderCode: string;
  amountVnd: number;
  status: "pending" | "paid";
  expiresAtMs: number;
  claimToken: string;
  quote: ShowroomPricingQuote;
  bank: UnifiedOwnerBank;
  qrPayload: string | null;
}

export function createShowroomOrder(
  db: unknown,
  opts: {
    targetKind: "course" | "bundle";
    targetId: number;
    tier?: CourseTier;
    orderPurpose?: "new_purchase" | "tier_upgrade" | "bundle_purchase";
    isDuo?: boolean;
    learnerName: string;
    learnerEmail: string;
    buyerGrade?: string;
    partnerName?: string;
    partnerEmail?: string;
    promoCode?: string;
    tripwireTarget?: string | null;
    studentId?: number | null;
    nowMs?: number;
  },
): CreatedShowroomOrder {
  ensureCommercialShowroomSchema(db);
  assertCompliancePaymentAllowed(db, "course");

  const learnerEmail = normalizeEmailAddr(opts.learnerEmail ?? "");
  const rawNameTrim = (opts.learnerName ?? "").trim();
  const learnerName = rawNameTrim.length >= 2 ? rawNameTrim : ((learnerEmail.split("@")[0] || "").replace(/[._-]+/g, " ").trim().slice(0, 60) || "Học viên");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(learnerEmail)) {
    throw new Error("Hãy nhập địa chỉ email hợp lệ để mở khóa tự động và nhận biên lai.");
  }

  let partnerName = "";
  let partnerEmail = "";
  if (opts.isDuo) {
    partnerEmail = normalizeEmailAddr(opts.partnerEmail ?? "");
    const rawPName = (opts.partnerName ?? "").trim();
    partnerName = rawPName.length >= 2 ? rawPName : ((partnerEmail.split("@")[0] || "").replace(/[._-]+/g, " ").trim().slice(0, 60) || "Bạn cùng học");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(partnerEmail)) {
      throw new Error("Hãy nhập email hợp lệ của bạn cùng học.");
    }
    if (partnerEmail === learnerEmail) {
      throw new Error("Email bạn cùng học phải khác email của em để tạo 2 tài khoản độc lập.");
    }
  }

  const now = opts.nowMs ?? Date.now();
  const quote = previewShowroomCheckout(db, {
    targetKind: opts.targetKind,
    targetId: opts.targetId,
    tier: opts.tier,
    orderPurpose: opts.orderPurpose,
    isDuo: opts.isDuo,
    studentId: opts.studentId,
    buyerEmail: learnerEmail,
    promoCode: opts.promoCode,
    nowMs: now,
  });

  // Xác định anchor course_id cho bảng orders (nếu mua bundle thì trỏ về khóa đầu tiên trong bundle để thỏa FK bảng orders)
  let anchorCourseId = quote.targetId;
  if (quote.targetKind === "bundle") {
    const firstCourse = dbAll<{ course_id: number }>(
      db,
      sql`SELECT course_id FROM product_bundle_items WHERE bundle_id = ${quote.targetId} ORDER BY id ASC LIMIT 1`,
    )[0];
    if (!firstCourse) {
      throw new Error("Gói Combo này chưa được gắn khóa học thành phần.");
    }
    anchorCourseId = firstCourse.course_id;
  }

  const rawClaimToken = randomBytes(24).toString("hex");
  const claimTokenHash = sha256HexSync(rawClaimToken);
  const bundleIdNullable = quote.targetKind === "bundle" ? quote.targetId : null;
  const gradeClean = ["10", "11", "12"].includes((opts.buyerGrade ?? "").trim())
    ? (opts.buyerGrade ?? "12").trim()
    : "12";

  // P0-4 Idempotency: Tái sử dụng đơn pending còn hạn của cùng (học viên, gói, số tiền) tránh đẻ cặp đơn trùng (#10 pending / #11 paid)
  const reusablePending = dbAll<{ id: number; order_code: string; expires_at: number }>(
    db,
    sql`
      SELECT id, order_code, expires_at
        FROM orders
       WHERE status = 'pending'
         AND lower(learner_email) = ${learnerEmail}
         AND course_id = ${anchorCourseId}
         AND amount_vnd = ${quote.finalAmountVnd}
         AND COALESCE(bundle_id, 0) = ${bundleIdNullable ?? 0}
         AND COALESCE(is_duo_order, 0) = ${quote.isDuoOrder ? 1 : 0}
         AND COALESCE(expires_at, 0) > ${now + 5 * 60_000}
       ORDER BY id DESC
       LIMIT 1
    `,
  )[0];

  if (reusablePending && reusablePending.order_code) {
    dbRun(
      db,
      sql`UPDATE orders SET claim_token_hash = ${claimTokenHash}, learner_name = ${learnerName}, buyer_grade = ${gradeClean}, updated_at = ${now} WHERE id = ${reusablePending.id}`,
    );
    const bankReuse = resolveUnifiedOwnerBank(db);
    const qrReuse = bankReuse.configured
      ? buildVietQrPayload({
          bin: bankReuse.bankBin,
          accountNumber: bankReuse.accountNumber,
          amount: quote.finalAmountVnd,
          purpose: reusablePending.order_code,
        })
      : null;
    return {
      orderId: reusablePending.id,
      orderCode: reusablePending.order_code,
      amountVnd: quote.finalAmountVnd,
      status: "pending",
      expiresAtMs: Number(reusablePending.expires_at),
      claimToken: rawClaimToken,
      quote,
      bank: bankReuse,
      qrPayload: qrReuse,
    };
  }

  const orderCode = generateShowroomOrderCode(db);
  const expiresAtMs = now + 24 * 3_600_000;

  dbRun(
    db,
    sql`
      INSERT INTO orders (
        course_id, learner_name, learner_email, amount_vnd, status,
        order_code, expires_at, paid_via, created_at, updated_at,
        order_purpose, target_tier, bundle_id, is_duo_order, partner_name, partner_email,
        tripwire_credit_id, tripwire_discount_vnd, promo_code, original_amount_vnd,
        discount_amount_vnd, claim_token_hash, buyer_grade
      ) VALUES (
        ${anchorCourseId}, ${learnerName}, ${learnerEmail}, ${quote.finalAmountVnd}, 'pending',
        ${orderCode}, ${expiresAtMs}, 'sepay', ${now}, ${now},
        ${quote.orderPurpose}, ${quote.targetTier}, ${quote.targetKind === "bundle" ? quote.targetId : null},
        ${quote.isDuoOrder ? 1 : 0}, ${partnerName}, ${partnerEmail},
        ${quote.tripwireCreditId}, ${quote.tripwireDiscountVnd}, ${quote.promoCode},
        ${quote.basePriceVnd}, ${quote.tripwireDiscountVnd + quote.promoDiscountVnd + quote.priorEnrollmentDeductionVnd},
        ${claimTokenHash}, ${gradeClean}
      )
    `,
  );

  const orderId = dbAll<{ id: number }>(db, sql`SELECT last_insert_rowid() AS id`)[0]?.id ?? 0;
  if (orderId > 0 && opts.tripwireTarget) {
    try { dbRun(db, sql`UPDATE orders SET tripwire_target = ${String(opts.tripwireTarget).trim().slice(0, 32)} WHERE id = ${orderId}`); } catch {}
  }
  const bank = resolveUnifiedOwnerBank(db);
  const qrPayload = bank.configured
    ? buildVietQrPayload({
        bin: bank.bankBin,
        accountNumber: bank.accountNumber,
        amount: quote.finalAmountVnd,
        purpose: orderCode,
      })
    : null;

  return {
    orderId,
    orderCode,
    amountVnd: quote.finalAmountVnd,
    status: "pending",
    expiresAtMs,
    claimToken: rawClaimToken,
    quote,
    bank,
    qrPayload,
  };
}

function findOrCreateStudentForEmail(
  db: unknown,
  opts: {
    email: string;
    name: string;
    grade: string;
    preferredLearningMode: StudentLearningMode;
    nowMs: number;
  },
): { studentId: number; wasExisting: boolean } {
  const cleanEmail = normalizeEmailAddr(opts.email);
  const existing = dbAll<{ id: number; learning_mode?: string }>(
    db,
    sql`SELECT id, learning_mode FROM students WHERE lower(email) = ${cleanEmail} LIMIT 1`,
  )[0];
  if (existing) {
    // Nếu tài khoản chưa hoàn tất cam kết mà mua gói đề thuần -> chuyển sang exam_only để vào thi ngay
    if (opts.preferredLearningMode === "exam_only") {
      const stu = dbAll<{ commitment_completed: number }>(
        db,
        sql`SELECT commitment_completed FROM students WHERE id = ${existing.id} LIMIT 1`,
      )[0];
      if (stu && !stu.commitment_completed) {
        try {
          dbRun(db, sql`UPDATE students SET learning_mode = 'exam_only' WHERE id = ${existing.id}`);
        } catch {}
      }
    }
    return { studentId: existing.id, wasExisting: true };
  }

  const randomCodeHash = sha256HexSync(`auto:${cleanEmail}:${randomBytes(16).toString("hex")}`);
  dbRun(
    db,
    sql`
      INSERT INTO students (
        name, class_name, email, access_code_hash, owner_id, grade,
        learning_mode, created_at
      ) VALUES (
        ${opts.name || "Học sinh"}, '', ${cleanEmail}, ${randomCodeHash}, 0, ${opts.grade || "12"},
        ${opts.preferredLearningMode}, ${opts.nowMs}
      )
    `,
  );
  const newId = dbAll<{ id: number }>(db, sql`SELECT last_insert_rowid() AS id`)[0]?.id ?? 0;
  return { studentId: newId, wasExisting: false };
}

function upsertCourseEnrollmentWithTier(
  db: unknown,
  opts: {
    studentId: number;
    courseId: number;
    grantedTier: CourseTier;
    paidDeltaVnd: number;
    activationCodeId?: number | null;
    nowMs: number;
  },
): void {
  const existing = dbAll<{
    id: number;
    enrolled_tier: string;
    paid_amount_vnd: number;
    basic_enrolled_at: number | null;
  }>(
    db,
    sql`SELECT id, enrolled_tier, paid_amount_vnd, basic_enrolled_at FROM course_enrollments WHERE student_id = ${opts.studentId} AND course_id = ${opts.courseId} LIMIT 1`,
  )[0];

  if (existing) {
    const nextTier: CourseTier =
      existing.enrolled_tier === "advanced" || opts.grantedTier === "advanced" ? "advanced" : "basic";
    const upgradedAt =
      existing.enrolled_tier === "basic" && nextTier === "advanced" ? opts.nowMs : null;
    dbRun(
      db,
      sql`
        UPDATE course_enrollments
        SET enrolled_tier = ${nextTier},
            paid_amount_vnd = ${Number(existing.paid_amount_vnd || 0) + opts.paidDeltaVnd},
            upgraded_at = COALESCE(${upgradedAt}, upgraded_at),
            activation_code_id = COALESCE(${opts.activationCodeId ?? null}, activation_code_id)
        WHERE id = ${existing.id}
      `,
    );
    return;
  }

  dbRun(
    db,
    sql`
      INSERT INTO course_enrollments (
        student_id, course_id, activation_code_id, created_at,
        enrolled_tier, paid_amount_vnd, basic_enrolled_at, upgraded_at
      ) VALUES (
        ${opts.studentId}, ${opts.courseId}, ${opts.activationCodeId ?? null}, ${opts.nowMs},
        ${opts.grantedTier}, ${opts.paidDeltaVnd},
        ${opts.grantedTier === "basic" ? opts.nowMs : null},
        ${opts.grantedTier === "advanced" ? opts.nowMs : null}
      )
    `,
  );
}

function grantStudentPlusDaysDirect(db: unknown, studentId: number, days: number, nowMs: number): void {
  if (days <= 0) return;
  try {
    ensureStudentPlusSchema(db);
    const cur = dbAll<{ expires_at: number; total_days_purchased: number }>(
      db,
      sql`SELECT expires_at, total_days_purchased FROM student_plus_subscriptions WHERE student_id = ${studentId} LIMIT 1`,
    )[0];
    const baseMs = cur && cur.expires_at > nowMs ? cur.expires_at : nowMs;
    const nextExp = baseMs + days * 86_400_000;
    const totalDays = (cur?.total_days_purchased ?? 0) + days;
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
  } catch {}
}

/**
 * Thực thi kích hoạt tự động toàn diện khi đơn trong bảng `orders` được thanh toán (SePay / Manual).
 * Trả về chi tiết kích hoạt để gửi mail biên lai và cho trình duyệt auto-claim phiên học.
 */
export async function fulfillShowroomOrderSideEffects(
  db: unknown,
  orderId: number,
  activationCodeId?: number | null,
  nowMs = Date.now(),
): Promise<{
  buyerStudentId: number;
  partnerStudentId: number | null;
  tripwireCreditEarnedVnd: number;
}> {
  ensureCommercialShowroomSchema(db);
  const order = dbAll<{
    id: number;
    course_id: number;
    learner_name: string;
    learner_email: string;
    amount_vnd: number;
    order_code: string | null;
    order_purpose: string;
    target_tier: string;
    bundle_id: number | null;
    is_duo_order: number;
    partner_name: string;
    partner_email: string;
    tripwire_credit_id: number | null;
    tripwire_discount_vnd: number;
    promo_code: string;
    original_amount_vnd: number;
    discount_amount_vnd: number;
    buyer_grade: string;
  }>(db, sql`SELECT * FROM orders WHERE id = ${orderId} LIMIT 1`)[0];

  if (!order) throw new Error("Không tìm thấy đơn hàng để kích hoạt.");

  const course = dbAll<{
    id: number;
    title: string;
    product_kind: ProductKind;
    default_learning_mode: StudentLearningMode;
  }>(
    db,
    sql`SELECT id, title, product_kind, default_learning_mode FROM courses WHERE id = ${order.course_id} LIMIT 1`,
  )[0];

  let preferredMode: StudentLearningMode =
    course?.default_learning_mode === "exam_only" ||
    course?.product_kind === "exam_pack" ||
    course?.product_kind === "tripwire_pack"
      ? "exam_only"
      : "roadmap";

  let receiptTitle = course?.title ?? "Gói học tập";
  let bundlePlusDays = 0;
  let bundleItems: Array<{ course_id: number; granted_tier: CourseTier }> = [];

  if (order.order_purpose === "bundle_purchase" && order.bundle_id) {
    const bundle = dbAll<{
      id: number;
      title: string;
      grant_learning_mode: string;
      grant_plus_days: number;
    }>(db, sql`SELECT * FROM product_bundles WHERE id = ${order.bundle_id} LIMIT 1`)[0];
    if (bundle) {
      receiptTitle = bundle.title;
      preferredMode = bundle.grant_learning_mode === "exam_only" ? "exam_only" : "roadmap";
      bundlePlusDays = bundle.grant_plus_days || 0;
      bundleItems = dbAll<{ course_id: number; granted_tier: CourseTier }>(
        db,
        sql`SELECT course_id, granted_tier FROM product_bundle_items WHERE bundle_id = ${bundle.id}`,
      );
    }
  }

  const buyer = findOrCreateStudentForEmail(db, {
    email: order.learner_email,
    name: order.learner_name,
    grade: order.buyer_grade || "12",
    preferredLearningMode: preferredMode,
    nowMs,
  });

  const grantedTier: CourseTier =
    order.target_tier === "advanced" ||
    course?.product_kind === "exam_pack" ||
    course?.product_kind === "tripwire_pack"
      ? "advanced"
      : "basic";

  if (bundleItems.length > 0) {
    const perItemShare = Math.round(order.amount_vnd / bundleItems.length);
    for (const bi of bundleItems) {
      upsertCourseEnrollmentWithTier(db, {
        studentId: buyer.studentId,
        courseId: bi.course_id,
        grantedTier: bi.granted_tier === "basic" ? "basic" : "advanced",
        paidDeltaVnd: perItemShare,
        nowMs,
      });
    }
    if (bundlePlusDays > 0) {
      grantStudentPlusDaysDirect(db, buyer.studentId, bundlePlusDays, nowMs);
    }
  } else {
    upsertCourseEnrollmentWithTier(db, {
      studentId: buyer.studentId,
      courseId: order.course_id,
      grantedTier,
      paidDeltaVnd: order.is_duo_order ? Math.round(order.amount_vnd / 2) : order.amount_vnd,
      activationCodeId,
      nowMs,
    });
  }

  // Xử lý tài khoản thứ 2 độc lập cho gói "Đôi bạn cùng bàn"
  let partnerStudentId: number | null = null;
  if (order.is_duo_order && order.partner_email) {
    const partner = findOrCreateStudentForEmail(db, {
      email: order.partner_email,
      name: order.partner_name || "Bạn cùng lớp",
      grade: order.buyer_grade || "12",
      preferredLearningMode: preferredMode,
      nowMs,
    });
    partnerStudentId = partner.studentId;
    upsertCourseEnrollmentWithTier(db, {
      studentId: partner.studentId,
      courseId: order.course_id,
      grantedTier,
      paidDeltaVnd: Math.round(order.amount_vnd / 2),
      nowMs,
    });
  }

  // Phản chiếu đơn showroom đã thanh toán sang bảng student_entitlements đa gói độc lập (Hợp đồng v9.9, best-effort)
  try {
    const rawSql = (db as { $client?: any; session?: { client?: any } })?.$client ??
      (db as { session?: { client?: any } })?.session?.client;
    if (rawSql && typeof rawSql.query === "function" && tableExists(db, "student_entitlements")) {
      const targetStudentIds = partnerStudentId ? [buyer.studentId, partnerStudentId] : [buyer.studentId];
      let catalogCode: string | null = null;
      if (order.order_purpose === "bundle_purchase" && order.bundle_id) {
        const bRow = dbAll<{ code?: string | null }>(
          db,
          sql`SELECT code FROM product_bundles WHERE id = ${order.bundle_id} LIMIT 1`,
        )[0];
        const bCode = String(bRow?.code ?? "").trim();
        if (bCode && COMMERCIAL_CATALOG_17_V99[bCode]) catalogCode = bCode;
      }
      if (!catalogCode && course) {
        const cMeta = dbAll<{ target_segment?: string | null; grade?: string | null }>(
          db,
          sql`SELECT target_segment, grade FROM courses WHERE id = ${course.id} LIMIT 1`,
        )[0];
        const seg = String(cMeta?.target_segment ?? "").trim();
        if (course.product_kind === "tripwire_pack") catalogCode = "tripwire_pack";
        else if (seg && COMMERCIAL_CATALOG_17_V99[seg]) catalogCode = seg;
        else if (seg === "sat_math") catalogCode = "sat_math_20";
        else if (seg === "sgk_10") catalogCode = "sgk_10_step4";
        else if (seg === "sgk_11") catalogCode = "sgk_11_step4";
        else if (seg === "sgk_12") catalogCode = "sgk_12_step4";
        else if (course.product_kind === "exam_pack") catalogCode = "tn_7plus";
        else if (course.product_kind === "course_2tier") {
          const g = String(cMeta?.grade ?? "12").replace(/[^0-9]/g, "");
          catalogCode = g === "10" ? "sgk_10_step4" : g === "11" ? "sgk_11_step4" : "sgk_12_step4";
        }
      }
      if (catalogCode && COMMERCIAL_CATALOG_17_V99[catalogCode]) {
        grantCommercialOrderEntitlementsDb(rawSql, {
          orderId: order.order_code || `ORD${order.id}`,
          productCode: catalogCode,
          studentIds: targetStudentIds,
          paidAmountVnd: Number(order.amount_vnd ?? 0),
          paidAtMs: nowMs,
        });
      }
    }
  } catch {
    // Không chặn fulfill nếu DB unit test cũ chưa có student_entitlements
  }

  // Đóng dấu đã sử dụng tripwire_credit nếu đơn này có trừ 39k
  const orderCodeStr = order.order_code || `ORD${order.id}`;
  if (order.tripwire_credit_id && order.tripwire_discount_vnd > 0) {
    dbRun(
      db,
      sql`
        UPDATE tripwire_credits
        SET redeemed_order_code = ${orderCodeStr},
            redeemed_at = ${nowMs}
        WHERE id = ${order.tripwire_credit_id} AND redeemed_order_code IS NULL
      `,
    );
  }

  // Sinh tripwire_credits mới (hạn 7 ngày) nếu học sinh vừa mua gói mồi tripwire_pack
  let tripwireCreditEarnedVnd = 0;
  if (course?.product_kind === "tripwire_pack" && order.amount_vnd > 0) {
    tripwireCreditEarnedVnd = order.amount_vnd;
    dbRun(
      db,
      sql`
        INSERT OR IGNORE INTO tripwire_credits (
          student_id, buyer_email, source_order_id, credit_amount_vnd, created_at, expires_at
        ) VALUES (
          ${buyer.studentId}, ${normalizeEmailAddr(order.learner_email)}, ${order.id},
          ${order.amount_vnd}, ${nowMs}, ${nowMs + 7 * 86_400_000}
        )
      `,
    );
  }

  // Ghi nhận lượt dùng Mã giảm giá & Cộng thưởng lượt trộn đề cho Đại sứ Giáo viên
  if (order.promo_code) {
    const promoRow = dbAll<{
      id: number;
      code: string;
      affiliate_teacher_id: number | null;
      reward_teacher_credits: number;
      reward_commission_percent: number;
    }>(db, sql`SELECT * FROM promo_codes WHERE code = ${order.promo_code} LIMIT 1`)[0];

    if (promoRow) {
      const existingRed = dbAll<{ id: number }>(
        db,
        sql`SELECT id FROM promo_redemptions WHERE order_code = ${orderCodeStr} LIMIT 1`,
      )[0];
      if (!existingRed) {
        const commissionVnd = Math.round((order.amount_vnd * (promoRow.reward_commission_percent || 0)) / 100);
        dbRun(
          db,
          sql`
            INSERT INTO promo_redemptions (
              promo_code_id, code, order_kind, order_code, buyer_email,
              original_amount_vnd, discount_amount_vnd, final_amount_vnd,
              affiliate_teacher_id, rewarded_credits, commission_vnd, paid_at
            ) VALUES (
              ${promoRow.id}, ${promoRow.code}, 'course', ${orderCodeStr}, ${normalizeEmailAddr(order.learner_email)},
              ${order.original_amount_vnd || order.amount_vnd}, ${order.discount_amount_vnd || 0}, ${order.amount_vnd},
              ${promoRow.affiliate_teacher_id}, ${promoRow.reward_teacher_credits || 0}, ${commissionVnd}, ${nowMs}
            )
          `,
        );
        dbRun(
          db,
          sql`UPDATE promo_codes SET used_count = used_count + 1, updated_at = ${nowMs} WHERE id = ${promoRow.id}`,
        );
        if (promoRow.affiliate_teacher_id && promoRow.affiliate_teacher_id > 0 && promoRow.reward_teacher_credits > 0) {
          try {
            ensureShuffleSchema(db);
            dbRun(
              db,
              sql`
                INSERT INTO teacher_shuffle_wallets (teacher_id, credits, total_purchased, free_grant_claimed, canonical_email, updated_at)
                VALUES (${promoRow.affiliate_teacher_id}, ${promoRow.reward_teacher_credits}, 0, 0, '', ${nowMs})
                ON CONFLICT(teacher_id) DO UPDATE SET
                  credits = teacher_shuffle_wallets.credits + ${promoRow.reward_teacher_credits},
                  updated_at = ${nowMs}
              `,
            );
          } catch {}
        }
      }
    }
  }

  // Tự động đánh dấu chuyển đổi (Lead -> Paid) nếu học sinh từng đăng ký nhận chuông nhắc lịch thi 2K9
  try {
    const cleanBuyerMail = normalizeEmailAddr(order.learner_email);
    if (cleanBuyerMail) {
      dbRun(
        db,
        sql`
          UPDATE exam_alert_subscribers
          SET converted_order_code = COALESCE(converted_order_code, ${orderCodeStr}),
              updated_at = ${nowMs}
          WHERE email = ${cleanBuyerMail}
        `,
      );
    }
    if (order.is_duo_order && order.partner_email) {
      const cleanPartnerMail = normalizeEmailAddr(order.partner_email);
      if (cleanPartnerMail) {
        dbRun(
          db,
          sql`
            UPDATE exam_alert_subscribers
            SET converted_order_code = COALESCE(converted_order_code, ${orderCodeStr}),
                updated_at = ${nowMs}
            WHERE email = ${cleanPartnerMail}
          `,
        );
      }
    }
  } catch {}

  // Gửi biên lai điện tử & thư mời bạn cùng bàn (không làm gãy luồng webhook nếu mạng mail chập chờn)
  const tierLabel =
    order.order_purpose === "tier_upgrade"
      ? "Nâng cấp lên Gói Nâng cao (+Sách bài tập)"
      : course?.product_kind === "course_2tier"
        ? grantedTier === "advanced"
          ? "Gói Nâng cao (SGK + Sách bài tập)"
          : "Gói Cơ bản (Nền tảng SGK)"
        : undefined;

  let resolvedClassCode = "";
  if (order.course_id && tableExists(db, "courses")) {
    try {
      const cRow = dbAll<{ class_code?: string | null }>(
        db,
        sql`SELECT class_code FROM courses WHERE id = ${Number(order.course_id)} LIMIT 1`,
      )[0];
      resolvedClassCode = String(cRow?.class_code ?? "").trim().toUpperCase();
    } catch {}
  }
  if (orderCodeStr && tableExists(db, "sepay_webhook_forensic_logs_v36")) {
    try {
      dbRun(
        db,
        sql`
          UPDATE sepay_webhook_forensic_logs_v36
          SET auth_ok = 1,
              http_status = 200,
              match_status = 'fulfilled',
              note = ${`Đã đối soát xác thực & mở khóa thành công đơn ${orderCodeStr}.`}
          WHERE extracted_order_code = ${orderCodeStr}
            AND match_status IN ('auth_rejected', 'hmac_timestamp_rejected')
        `,
      );
    } catch {}
  }

  await sendShowroomReceiptEmail({
    email: order.learner_email,
    studentName: order.learner_name,
    itemTitle: receiptTitle,
    orderCode: orderCodeStr,
    amountVnd: order.amount_vnd,
    tierLabel,
    partnerEmail: order.is_duo_order && order.partner_email ? order.partner_email : undefined,
    tripwireCreditEarnedVnd: tripwireCreditEarnedVnd > 0 ? tripwireCreditEarnedVnd : undefined,
    courseId: order.course_id ? Number(order.course_id) : undefined,
    classCode: resolvedClassCode || undefined,
    activationCode: orderCodeStr,
  }).catch(() => undefined);

  if (order.is_duo_order && order.partner_email) {
    await sendDuoPartnerInviteEmail({
      partnerEmail: order.partner_email,
      partnerName: order.partner_name || "Bạn cùng lớp",
      buyerName: order.learner_name,
      itemTitle: receiptTitle,
      orderCode: orderCodeStr,
    }).catch(() => undefined);
  }

  return {
    buyerStudentId: buyer.studentId,
    partnerStudentId,
    tripwireCreditEarnedVnd,
  };
}

/**
 * Cho phép trình duyệt người vừa thanh toán nhận phiên đăng nhập tự động (checkoutClaimToken)
 * nếu tài khoản mới chưa đặt mật khẩu — hoặc yêu cầu xác thực OTP nếu tài khoản cũ đã có mật khẩu/lịch sử để chống chiếm quyền!
 */
export function claimPaidShowroomOrderSession(
  db: unknown,
  opts: {
    orderCode: string;
    claimToken: string;
    deviceHint?: string;
    nowMs?: number;
    currentSessionToken?: string | null;
    peekOnly?: boolean;
  },
): {
  claimed: boolean;
  requiresEmailLogin: boolean;
  sessionToken: string | null;
  learnerEmail: string;
  learningMode: StudentLearningMode;
} {
  ensureCommercialShowroomSchema(db);
  const now = opts.nowMs ?? Date.now();
  const order = dbAll<{
    id: number;
    status: string;
    learner_email: string;
    claim_token_hash: string | null;
    claimed_session_at: number | null;
  }>(db, sql`SELECT id, status, learner_email, claim_token_hash, claimed_session_at FROM orders WHERE order_code = ${opts.orderCode} LIMIT 1`)[0];

  if (!order || order.status !== "paid") {
    throw new Error("Đơn hàng chưa ở trạng thái đã thanh toán.");
  }
  const providedHash = sha256HexSync((opts.claimToken ?? "").trim());
  if (!order.claim_token_hash || order.claim_token_hash !== providedHash) {
    throw new Error("Mã xác nhận phiên thanh toán không hợp lệ.");
  }

  const stu = dbAll<{
    id: number;
    password_hash: string | null;
    learning_mode: string;
  }>(
    db,
    sql`SELECT id, password_hash, learning_mode FROM students WHERE lower(email) = ${normalizeEmailAddr(order.learner_email)} LIMIT 1`,
  )[0];
  if (!stu) {
    throw new Error("Chưa tìm thấy hồ sơ học sinh tương ứng với đơn hàng.");
  }
  const resolvedLearningMode: StudentLearningMode =
    stu.learning_mode === "exam_only" ? "exam_only" : "roadmap";

  // V4.3: Nếu trình duyệt ĐÃ ĐĂNG NHẬP SẴN đúng tài khoản học sinh của đơn này -> mở thẳng 100%,
  // không bao giờ bắt xác thực lại OTP/mật khẩu kể cả khi mua gói thứ 2, thứ 3 hay khi tài khoản đã đặt mật khẩu!
  const cleanCurrentToken = String(opts.currentSessionToken ?? "").trim();
  if (cleanCurrentToken && tableExists(db, "student_sessions")) {
    try {
      const currentHash = sha256HexSync(cleanCurrentToken);
      const activeMatch = dbAll<{ id: number }>(
        db,
        sql`SELECT id FROM student_sessions WHERE student_id = ${stu.id} AND token_hash = ${currentHash} AND expires_at > ${now} LIMIT 1`,
      )[0];
      if (activeMatch) {
        if (!opts.peekOnly && !order.claimed_session_at) {
          dbRun(db, sql`UPDATE orders SET claimed_session_at = ${now} WHERE id = ${order.id}`);
        }
        return {
          claimed: true,
          requiresEmailLogin: false,
          sessionToken: cleanCurrentToken,
          learnerEmail: order.learner_email,
          learningMode: resolvedLearningMode,
        };
      }
    } catch {}
  }

  // V4.3: GET /api/showroom/public-order chỉ kiểm tra trạng thái (peekOnly = true) chứ TUYỆT ĐỐI KHÔNG đốt claimed_session_at trước khi check-transfer nhận sessionToken!
  if (opts.peekOnly) {
    return {
      claimed: false,
      requiresEmailLogin: Boolean(stu.password_hash),
      sessionToken: null,
      learnerEmail: order.learner_email,
      learningMode: resolvedLearningMode,
    };
  }

  if (order.claimed_session_at) {
    return {
      claimed: false,
      requiresEmailLogin: true,
      sessionToken: null,
      learnerEmail: order.learner_email,
      learningMode: resolvedLearningMode,
    };
  }

  // Bảo mật chống chiếm tài khoản cho khách chưa đăng nhập: nếu email này đã từng đặt mật khẩu riêng -> yêu cầu đăng nhập đúng chủ
  if (stu.password_hash) {
    dbRun(db, sql`UPDATE orders SET claimed_session_at = ${now} WHERE id = ${order.id}`);
    return {
      claimed: false,
      requiresEmailLogin: true,
      sessionToken: null,
      learnerEmail: order.learner_email,
      learningMode: resolvedLearningMode,
    };
  }

  // Giới hạn tối đa 2 thiết bị hoạt động đồng thời (Giai đoạn 2): thu hồi phiên cũ thứ 3 trở đi
  const activeSessions = dbAll<{ id: number }>(
    db,
    sql`SELECT id FROM student_sessions WHERE student_id = ${stu.id} AND expires_at > ${now} ORDER BY created_at DESC`,
  );
  if (activeSessions.length >= 2) {
    for (const old of activeSessions.slice(1)) {
      dbRun(db, sql`DELETE FROM student_sessions WHERE id = ${old.id}`);
    }
  }

  const rawSession = randomBytes(32).toString("hex");
  const tokenHash = sha256HexSync(rawSession);
  const expiresAt = now + 30 * 86_400_000;
  let stuEpoch = 1;
  try {
    const epRow = dbAll<{ session_epoch?: number | null }>(
      db,
      sql`SELECT session_epoch FROM students WHERE id = ${stu.id} LIMIT 1`,
    )[0];
    if (epRow && Number(epRow.session_epoch) > 0) stuEpoch = Number(epRow.session_epoch);
  } catch {}
  const sessCols = new Set(
    dbAll<{ name: string }>(db, sql.raw("PRAGMA table_info(student_sessions)")).map((r) => r.name),
  );
  if (sessCols.has("session_epoch")) {
    dbRun(
      db,
      sql`
        INSERT INTO student_sessions (student_id, token_hash, expires_at, created_at, device_hint, last_seen_at, session_epoch)
        VALUES (${stu.id}, ${tokenHash}, ${expiresAt}, ${now}, ${(opts.deviceHint ?? "").slice(0, 120)}, ${now}, ${stuEpoch})
      `,
    );
  } else {
    dbRun(
      db,
      sql`
        INSERT INTO student_sessions (student_id, token_hash, expires_at, created_at, device_hint, last_seen_at)
        VALUES (${stu.id}, ${tokenHash}, ${expiresAt}, ${now}, ${(opts.deviceHint ?? "").slice(0, 120)}, ${now})
      `,
    );
  }
  dbRun(db, sql`UPDATE orders SET claimed_session_at = ${now} WHERE id = ${order.id}`);

  return {
    claimed: true,
    requiresEmailLogin: false,
    sessionToken: rawSession,
    learnerEmail: order.learner_email,
    learningMode: stu.learning_mode === "exam_only" ? "exam_only" : "roadmap",
  };
}

// ===== 4. Tra cứu Video từng câu có tự động kế thừa sang Đề Đổi Số (Zero-Waste Inheritance) =====
export interface ResolvedQuestionSolutionVideo {
  videoId: number;
  title: string;
  streamUrl: string;
  inheritedFromOriginal: boolean;
}

export interface VideoResolverAccessContext {
  isOwner?: boolean;
  teacherId?: number | null;
  studentId?: number | null;
  enrolledCourseIds?: number[];
  freePreviewBankQuestionIds?: Iterable<number>;
  allowPrivateForAdmin?: boolean;
}

function collectEnrolledCourseIdsForVideoAccess(
  db: unknown,
  access?: VideoResolverAccessContext,
): number[] {
  const courseIds = new Set<number>();
  if (access?.enrolledCourseIds) {
    for (const cid of access.enrolledCourseIds) {
      if (Number.isInteger(cid) && cid > 0) courseIds.add(cid);
    }
  }
  const studentId = typeof access?.studentId === "number" && access.studentId > 0 ? access.studentId : null;
  if (studentId) {
    if (tableExists(db, "course_enrollments")) {
      try {
        const rows = dbAll<{ course_id: number }>(
          db,
          sql`SELECT course_id FROM course_enrollments WHERE student_id = ${studentId}`,
        );
        for (const r of rows) {
          if (Number(r.course_id) > 0) courseIds.add(Number(r.course_id));
        }
      } catch {}
    }
    if (tableExists(db, "class_memberships")) {
      try {
        const rows = dbAll<{ course_id: number }>(
          db,
          sql`SELECT course_id FROM class_memberships WHERE student_id = ${studentId} AND status = 'approved'`,
        );
        for (const r of rows) {
          if (Number(r.course_id) > 0) courseIds.add(Number(r.course_id));
        }
      } catch {}
    }
    // Nếu học sinh đang có Vé 7 ngày (tripwire_pack) còn hạn, cấp quyền xem video của gói mục tiêu liên kết
    if (courseIds.size > 0 && tableExists(db, "courses")) {
      try {
        const hasTripwire = dbAll<{ id: number }>(
          db,
          sql`
            SELECT id FROM courses
            WHERE product_kind = 'tripwire_pack'
              AND id IN (${sql.join([...courseIds].map((id) => sql`${id}`), sql`, `)})
            LIMIT 1
          `,
        ).length > 0;
        if (hasTripwire) {
          const pass = resolveStudentActiveTripwirePass(db, { studentId });
          if (pass.active && pass.linkedCourseId && pass.linkedCourseId > 0) {
            courseIds.add(pass.linkedCourseId);
          }
        }
      } catch {}
    }
  }
  return [...courseIds];
}

function isBankQuestionEnrolledInCoursesDb(
  db: unknown,
  candidateQuestionIds: number[],
  enrolledCourseIds: number[],
): boolean {
  if (!candidateQuestionIds.length || !enrolledCourseIds.length) return false;
  const qList = sql.join(candidateQuestionIds.map((id) => sql`${id}`), sql`, `);
  const cList = sql.join(enrolledCourseIds.map((id) => sql`${id}`), sql`, `);

  if (tableExists(db, "course_exam_items") && tableExists(db, "generated_exam_questions")) {
    try {
      const hit = dbAll<{ ok: number }>(
        db,
        sql`
          SELECT 1 AS ok
          FROM course_exam_items cei
          INNER JOIN generated_exam_questions geq ON geq.exam_id = cei.generated_exam_id
          WHERE cei.course_id IN (${cList})
            AND geq.bank_question_id IN (${qList})
          LIMIT 1
        `,
      )[0];
      if (hit) return true;
    } catch {}
  }

  if (tableExists(db, "course_exam_items") && tableExists(db, "library_exam_questions")) {
    try {
      const hit = dbAll<{ ok: number }>(
        db,
        sql`
          SELECT 1 AS ok
          FROM course_exam_items cei
          INNER JOIN library_exam_questions leq ON leq.exam_id = cei.library_exam_id
          WHERE cei.course_id IN (${cList})
            AND leq.bank_question_id IN (${qList})
          LIMIT 1
        `,
      )[0];
      if (hit) return true;
    } catch {}
  }

  if (tableExists(db, "lessons") && tableExists(db, "lesson_bank_items")) {
    try {
      const hit = dbAll<{ ok: number }>(
        db,
        sql`
          SELECT 1 AS ok
          FROM lessons l
          INNER JOIN lesson_bank_items lbi ON lbi.lesson_id = l.id
          WHERE l.course_id IN (${cList})
            AND lbi.bank_question_id IN (${qList})
          LIMIT 1
        `,
      )[0];
      if (hit) return true;
    } catch {}
  }

  return false;
}

export function canAccessSolutionVideoRow(
  db: unknown,
  videoMeta: { visibility?: string | null; owner_id?: number | null },
  candidateQuestionIds: number[],
  access?: VideoResolverAccessContext,
  cachedEnrolledCourseIds?: number[],
): boolean {
  const vis = String(videoMeta.visibility ?? "public").trim().toLowerCase();
  if (vis !== "private") return true;

  if (access?.isOwner === true || access?.allowPrivateForAdmin === true) return true;
  if (
    typeof access?.teacherId === "number" &&
    access.teacherId > 0 &&
    Number(videoMeta.owner_id ?? 0) === access.teacherId
  ) {
    return true;
  }
  if (access?.freePreviewBankQuestionIds) {
    const previewSet =
      access.freePreviewBankQuestionIds instanceof Set
        ? access.freePreviewBankQuestionIds
        : new Set(access.freePreviewBankQuestionIds);
    for (const qid of candidateQuestionIds) {
      if (previewSet.has(qid)) return true;
    }
  }
  const enrolledCourseIds =
    cachedEnrolledCourseIds ?? collectEnrolledCourseIdsForVideoAccess(db, access);
  if (enrolledCourseIds.length > 0 && isBankQuestionEnrolledInCoursesDb(db, candidateQuestionIds, enrolledCourseIds)) {
    return true;
  }
  return false;
}

export function resolveBankQuestionSolutionVideos(
  db: unknown,
  bankQuestionIds: number[],
  viewerTag = "student",
  access?: VideoResolverAccessContext,
): Map<number, ResolvedQuestionSolutionVideo> {
  ensureCommercialShowroomSchema(db);
  const out = new Map<number, ResolvedQuestionSolutionVideo>();
  const uniq = [...new Set(bankQuestionIds.filter((id) => Number.isInteger(id) && id > 0))];
  if (!uniq.length || !tableExists(db, "solution_videos") || !tableExists(db, "bank_questions")) {
    return out;
  }

  const parentMap = new Map<number, number>();
  for (const qid of uniq) {
    const qRow = dbAll<{ id: number; parent_question_id: number | null }>(
      db,
      sql`SELECT id, parent_question_id FROM bank_questions WHERE id = ${qid} LIMIT 1`,
    )[0];
    if (qRow?.parent_question_id && qRow.parent_question_id > 0) {
      parentMap.set(qid, qRow.parent_question_id);
    }
  }

  const enrolledCourseIds = collectEnrolledCourseIdsForVideoAccess(db, access);
  const svCols = new Set(
    dbAll<{ name: string }>(db, sql`PRAGMA table_info(solution_videos)`).map((c) => c.name),
  );
  const hasVisibilityCol = svCols.has("visibility");
  const hasOwnerIdCol = svCols.has("owner_id");

  const allLookupIds = [...new Set([...uniq, ...parentMap.values()])];
  const videosByBankQ = new Map<
    number,
    Array<{ id: number; title: string; visibility: string; owner_id: number }>
  >();
  for (const lookId of allLookupIds) {
    const rows = dbAll<{
      id: number;
      title: string;
      visibility?: string | null;
      owner_id?: number | null;
    }>(
      db,
      sql.raw(
        `SELECT id, title,
                ${hasVisibilityCol ? "COALESCE(visibility, 'public')" : "'public'"} AS visibility,
                ${hasOwnerIdCol ? "COALESCE(owner_id, 0)" : "0"} AS owner_id
         FROM solution_videos
         WHERE bank_question_id = ${Number(lookId)}
           AND (video_blob_key IS NOT NULL OR (video_url IS NOT NULL AND video_url != ''))
         ORDER BY id DESC
         LIMIT 5`,
      ),
    );
    if (rows.length > 0) {
      videosByBankQ.set(
        lookId,
        rows.map((r) => ({
          id: Number(r.id),
          title: String(r.title ?? ""),
          visibility: String(r.visibility ?? "public"),
          owner_id: Number(r.owner_id ?? 0),
        })),
      );
    }
  }

  const pickAuthorized = (
    lookId: number,
    candidateQuestionIds: number[],
  ): { id: number; title: string } | null => {
    const candidates = videosByBankQ.get(lookId);
    if (!candidates || !candidates.length) return null;
    for (const vRow of candidates) {
      if (canAccessSolutionVideoRow(db, vRow, candidateQuestionIds, access, enrolledCourseIds)) {
        return { id: vRow.id, title: vRow.title };
      }
    }
    return null;
  };

  for (const qid of uniq) {
    const parentId = parentMap.get(qid);
    const candidateQids = parentId ? [qid, parentId] : [qid];
    const direct = pickAuthorized(qid, candidateQids);
    if (direct) {
      out.set(qid, {
        videoId: direct.id,
        title: direct.title,
        streamUrl: signSolutionVideoStreamUrl({ videoId: direct.id, viewerTag }),
        inheritedFromOriginal: false,
      });
      continue;
    }
    if (parentId) {
      const inherited = pickAuthorized(parentId, candidateQids);
      if (inherited) {
        out.set(qid, {
          videoId: inherited.id,
          title: inherited.title,
          streamUrl: signSolutionVideoStreamUrl({ videoId: inherited.id, viewerTag }),
          inheritedFromOriginal: true,
        });
      }
    }
  }

  return out;
}

// ===== 5. Danh mục Showroom Mặt tiền 3 Kệ & API Làm thử 5 câu (Chống rò rỉ câu 6..N) =====
export interface ShowroomCourseCard {
  id: number;
  audienceText?: string;
  title: string;
  grade: string;
  description: string;
  productKind: ProductKind;
  targetSegment: TargetSegment;
  storefrontShelf: StorefrontShelf;
  badgeText: string;
  listPriceVnd: number;
  priceVnd: number;
  advancedPriceVnd: number;
  earlyUpgradeDiffVnd: number;
  lateUpgradeDiffVnd: number;
  earlyUpgradeDays: number;
  duoPriceVnd: number;
  status: "draft" | "published";
  originalExamCount: number;
  twinExamCount: number;
  lessonCount: number;
  enrolledTier: CourseTier | null;
}

export interface ShowroomBundleCard {
  id: number;
  slug: string;
  title: string;
  subtitle: string;
  badgeText: string;
  grade: string;
  listPriceVnd: number;
  priceVnd: number;
  grantPlusDays: number;
  isFeatured: boolean;
  status: "draft" | "published";
  items: Array<{ courseId: number; courseTitle: string; grantedTier: CourseTier }>;
}

export function countLiveVactVideosDb(db: unknown): number {
  if (!tableExists(db, "solution_videos")) return 0;
  try {
    const row = dbAll<{ cnt: number }>(
      db,
      sql`
        SELECT COUNT(*) AS cnt
        FROM solution_videos
        WHERE LOWER(COALESCE(kind, '')) = 'vact'
           OR LOWER(COALESCE(track, '')) LIKE 'vact%'
           OR LOWER(COALESCE(track, '')) LIKE '%dgnl%'
      `,
    )[0];
    return Number(row?.cnt ?? 0);
  } catch {
    return 0;
  }
}

/**
 * Đợt 5.2+ (B4): Tự động thay chuỗi cứng cũ "134 video" / "134 Video" trong tiêu đề
 * hoặc mô tả gói V-ACT (vd id=24 trên DB production) bằng số lượng video V-ACT thật.
 */
export function sanitizeVactLegacyVideoCountText(
  text: string,
  liveVactVideoCount: number,
  isVactCourse: boolean,
): string {
  const raw = String(text ?? "");
  if (!isVactCourse || !/\b134\s*video\b/i.test(raw)) return raw;
  if (liveVactVideoCount > 0) {
    return raw.replace(/\b134(\s*video)\b/gi, `${liveVactVideoCount}$1`);
  }
  return raw
    .replace(/\s*\+\s*134\s*video\b/gi, " + Video chữa chi tiết")
    .replace(/\b134\s*video\b/gi, "video chữa chi tiết");
}

const GUEST_SHOWROOM_CACHE_TTL_MS = 10_000;
const guestShowroomCatalogCache = new WeakMap<
  object,
  { stamp: string; expiresAt: number; value: unknown }
>();

export function getPublicShowroomCatalog(
  db: unknown,
  opts: { ownerPreview?: boolean; studentId?: number | null; buyerEmail?: string | null },
) {
  ensureCommercialShowroomSchema(db);
  const isPureGuestRead = !opts.ownerPreview && !opts.studentId && !opts.buyerEmail;
  const preStamp = isPureGuestRead ? getSqliteMutationStamp(db) : null;
  if (isPureGuestRead && preStamp !== null && db && typeof db === "object") {
    const hit = guestShowroomCatalogCache.get(db);
    if (hit && hit.stamp === preStamp && hit.expiresAt > Date.now()) {
      return structuredClone(hit.value) as ReturnType<typeof computePublicShowroomCatalogUncached>;
    }
  }
  const result = computePublicShowroomCatalogUncached(db, opts);
  if (isPureGuestRead && db && typeof db === "object") {
    const postStamp = getSqliteMutationStamp(db) ?? preStamp;
    if (postStamp !== null) {
      guestShowroomCatalogCache.set(db, {
        stamp: postStamp,
        expiresAt: Date.now() + GUEST_SHOWROOM_CACHE_TTL_MS,
        value: structuredClone(result),
      });
    }
  }
  return result;
}

function computePublicShowroomCatalogUncached(
  db: unknown,
  opts: { ownerPreview?: boolean; studentId?: number | null; buyerEmail?: string | null },
) {
  const compliance = getSiteComplianceConfig(db);
  const includeDrafts = Boolean(opts.ownerPreview);
  const liveVactVideoCount = countLiveVactVideosDb(db);

  const rawCourses = dbAll<{
    id: number;
    title: string;
    grade: string;
    description: string;
    product_kind: ProductKind;
    target_segment: TargetSegment;
    storefront_shelf: StorefrontShelf;
    badge_text: string;
    list_price_vnd: number;
    price_vnd: number;
    advanced_price_vnd: number;
    early_upgrade_diff_vnd: number;
    late_upgrade_diff_vnd: number;
    early_upgrade_days: number;
    duo_price_vnd: number;
    status: "draft" | "published";
    storefront_order: number;
  }>(
    db,
    sql`
      SELECT * FROM courses
      WHERE owner_id = 0
        AND storefront_shelf != 'none'
      ORDER BY storefront_order ASC, id ASC
    `,
  ).filter((c) => includeDrafts || c.status === "published");

  const enrollmentMap = new Map<number, CourseTier>();
  if (opts.studentId && tableExists(db, "course_enrollments")) {
    const enrs = dbAll<{ course_id: number; enrolled_tier: string }>(
      db,
      sql`SELECT course_id, enrolled_tier FROM course_enrollments WHERE student_id = ${opts.studentId}`,
    );
    for (const e of enrs) {
      enrollmentMap.set(e.course_id, e.enrolled_tier === "basic" ? "basic" : "advanced");
    }
  }

  const archivedIds = getArchivedCourseIdsW2Db(db);
  const cards: ShowroomCourseCard[] = rawCourses
    .filter((c) => !archivedIds.has(c.id))
    .map((c) => {
      const counts = resolveCanonicalCourseContentCountsDb(db, c);
      const isVactCourse =
        c.id === 24 ||
        c.target_segment === "vact_20" ||
        c.target_segment === "dgnl_vact_hsca" ||
        /\bv-?act\b/i.test(String(c.title ?? ""));

      return {
        id: c.id,
        title: sanitizeVactLegacyVideoCountText(c.title, liveVactVideoCount, isVactCourse),
        grade: c.grade,
        description: sanitizeVactLegacyVideoCountText(c.description, liveVactVideoCount, isVactCourse),
        productKind: c.product_kind,
        targetSegment: c.target_segment,
        storefrontShelf: c.storefront_shelf,
        badgeText: c.badge_text,
        listPriceVnd: c.list_price_vnd > 0 ? c.list_price_vnd : c.price_vnd,
        priceVnd: c.price_vnd,
        advancedPriceVnd: c.advanced_price_vnd,
        earlyUpgradeDiffVnd: c.early_upgrade_diff_vnd || 150_000,
        lateUpgradeDiffVnd: c.late_upgrade_diff_vnd || 179_000,
        earlyUpgradeDays: c.early_upgrade_days || 14,
        duoPriceVnd: c.duo_price_vnd || 0,
        status: c.status,
        originalExamCount: counts.originalExamCount,
        twinExamCount: counts.twinExamCount,
        lessonCount:
          c.product_kind === "course_2tier" || c.target_segment.startsWith("sgk_")
            ? counts.lessonCount
            : 0,
        audienceText: String((c as unknown as { audience_text?: string }).audience_text ?? ""),
        enrolledTier: enrollmentMap.get(c.id) ?? null,
      };
    });

  const rawBundles = dbAll<{
    id: number;
    slug: string;
    title: string;
    subtitle: string;
    badge_text: string;
    grade: string;
    list_price_vnd: number;
    price_vnd: number;
    grant_plus_days: number;
    is_featured: number;
    status: "draft" | "published";
  }>(
    db,
    sql`SELECT * FROM product_bundles ORDER BY storefront_order ASC, id ASC`,
  ).filter((b) => includeDrafts || b.status === "published");

  const bundles: ShowroomBundleCard[] = rawBundles.map((b) => {
    const items = dbAll<{ course_id: number; granted_tier: string; title: string }>(
      db,
      sql`
        SELECT bi.course_id, bi.granted_tier, COALESCE(c.title, 'Khóa học') AS title
        FROM product_bundle_items bi
        LEFT JOIN courses c ON c.id = bi.course_id
        WHERE bi.bundle_id = ${b.id}
      `,
    );
    return {
      id: b.id,
      slug: b.slug,
      title: b.title,
      subtitle: b.subtitle,
      badgeText: b.badge_text,
      grade: b.grade,
      listPriceVnd: b.list_price_vnd,
      priceVnd: b.price_vnd,
      grantPlusDays: b.grant_plus_days,
      isFeatured: Boolean(b.is_featured),
      status: b.status,
      items: items.map((it) => ({
        courseId: it.course_id,
        courseTitle: it.title,
        grantedTier: it.granted_tier === "basic" ? "basic" : "advanced",
      })),
    };
  });

  const activeTripwire = findActiveTripwireCredit(db, {
    studentId: opts.studentId,
    buyerEmail: opts.buyerEmail,
  });

  return {
    commerceMode: compliance.commerceMode,
    bankConfigured: resolveUnifiedOwnerBank(db).configured,
    activeTripwireCredit: activeTripwire,
    tripwireCard: cards.find((c) => c.storefrontShelf === "tripwire") ?? null,
    examPacks: cards.filter((c) => c.storefrontShelf === "exam_10_10"),
    twoTierCourses: cards.filter((c) => c.storefrontShelf === "sgk_sbt"),
    bundles,
  };
}

export interface ShowroomPreviewQuestion {
  questionId: number;
  questionType: "multiple_choice" | "true_false" | "short_answer" | "essay";
  level: number;
  contentTier: CourseTier;
  promptTex: string;
  sharedStemTex: string;
  options: string[];
  answerTex: string;
  explanationTex: string;
  solutionVideo: ResolvedQuestionSolutionVideo | null;
}

/**
 * Trích xuất tối đa 5 câu làm thử cho InstantPreviewDrawer trên Mặt tiền.
 * TUYỆT ĐỐI KHÔNG gửi câu thứ 6 trở đi qua mạng để bảo vệ bản quyền bộ đề!
 */
export function getShowroomInstantPreview(
  db: unknown,
  courseId: number,
  previewTarget?: string,
): {
  courseId: number;
  title: string;
  productKind: ProductKind;
  sampleLessonVideoUrl: string | null;
  totalQuestionsInFullPack: number;
  previewQuestions: ShowroomPreviewQuestion[];
} {
  ensureCommercialShowroomSchema(db);
  const course = dbAll<{ id: number; title: string; product_kind: ProductKind; target_segment?: string }>(
    db,
    sql`SELECT id, title, product_kind, target_segment FROM courses WHERE id = ${courseId} LIMIT 1`,
  )[0];
  if (!course) throw new Error("Không tìm thấy gói học cần xem thử.");

  let sampleLessonVideoUrl: string | null = null;
  const previewQuestions: ShowroomPreviewQuestion[] = [];
  let totalInPack = 0;

  if (course.product_kind === "exam_pack" || course.product_kind === "tripwire_pack") {
    type PreviewSlot = {
      generated_exam_id: number | null;
      library_exam_id: number | null;
      is_free_preview?: number | null;
    };
    let slot: PreviewSlot | undefined;
    try {
      // V3.4: ưu tiên slot Làm thử đã đánh dấu; nếu chưa có, chọn slot có
      // video lời giải thật (TN #22 slot 32) thay vì slot 1 không video.
      slot = dbAll<PreviewSlot>(
        db,
        sql`
          SELECT cei.generated_exam_id, cei.library_exam_id, cei.is_free_preview
          FROM course_exam_items cei
          LEFT JOIN library_exam_questions leq ON leq.exam_id = cei.library_exam_id
          LEFT JOIN solution_videos sv
            ON sv.bank_question_id = leq.bank_question_id AND sv.visibility = 'public'
          WHERE cei.course_id = ${courseId}
          GROUP BY cei.id
          ORDER BY cei.is_free_preview DESC, COUNT(DISTINCT sv.id) DESC, cei.slot_number ASC
          LIMIT 1
        `,
      )[0];
    } catch {
      slot = dbAll<PreviewSlot>(
        db,
        sql`
          SELECT generated_exam_id, library_exam_id, is_free_preview
          FROM course_exam_items
          WHERE course_id = ${courseId}
          ORDER BY is_free_preview DESC, slot_number ASC
          LIMIT 1
        `,
      )[0];
    }

    if (slot?.generated_exam_id && tableExists(db, "generated_exam_questions")) {
      totalInPack =
        dbAll<{ cnt: number }>(
          db,
          sql`SELECT COUNT(*) AS cnt FROM generated_exam_questions WHERE exam_id = ${slot.generated_exam_id}`,
        )[0]?.cnt ?? 0;

      const rawQs = dbAll<{
        id: number;
        question_type: "multiple_choice" | "true_false" | "short_answer" | "essay";
        level: number;
        prompt_tex: string;
        shared_stem_tex: string;
        options_json: string;
        answer_tex: string;
        explanation_tex: string;
      }>(
        db,
        sql`
          SELECT bq.id, bq.question_type, bq.level, bq.prompt_tex, bq.shared_stem_tex,
                 bq.options_json, bq.answer_tex, bq.explanation_tex
          FROM generated_exam_questions geq
          INNER JOIN bank_questions bq ON bq.id = geq.bank_question_id
          WHERE geq.exam_id = ${slot.generated_exam_id}
            AND (${hasBankAuditCountColumn(db) ? sql`COALESCE(bq.audit_count, 2) >= 2` : sql`1 = 1`})
          ORDER BY geq.position ASC
          LIMIT 120
        `,
      );

      const videoMap = resolveBankQuestionSolutionVideos(
        db,
        rawQs.map((q) => q.id),
        "preview",
        Number(slot.is_free_preview ?? 0) === 1
          ? { freePreviewBankQuestionIds: rawQs.map((q) => q.id) }
          : undefined,
      );
      // Ưu tiên lấy 2 câu không có video (câu dễ) + 3 câu có video (câu chốt điểm) để học sinh trải nghiệm đúng triết lý của thầy!
      const withVid = rawQs.filter((q) => videoMap.has(q.id));
      const withoutVid = rawQs.filter((q) => !videoMap.has(q.id));
      const picked = [...withoutVid.slice(0, 2), ...withVid.slice(0, 3)];
      for (const rem of rawQs) {
        if (picked.length >= 5) break;
        if (!picked.some((p) => p.id === rem.id)) picked.push(rem);
      }

      for (const q of picked.slice(0, 5)) {
        previewQuestions.push({
          questionId: q.id,
          questionType: q.question_type,
          level: q.level,
          contentTier: "basic",
          promptTex: q.prompt_tex,
          sharedStemTex: q.shared_stem_tex || "",
          options: stripDuplicateOptionLabels(safeParseStringArray(q.options_json)),
          answerTex: q.answer_tex,
          explanationTex: q.explanation_tex,
          solutionVideo: videoMap.get(q.id) ?? null,
        });
      }
    } else if (slot?.library_exam_id && tableExists(db, "library_exam_questions")) {
      totalInPack =
        dbAll<{ cnt: number }>(
          db,
          sql`SELECT COUNT(*) AS cnt FROM library_exam_questions WHERE exam_id = ${slot.library_exam_id}`,
        )[0]?.cnt ?? 0;

      // V3.2: previewTarget chỉ quyết định cho Vé 39k; gói đề thật luôn theo segment của gói,
      // tránh thẻ Tốt nghiệp (31 đề) bị truyền nhầm "vact" rồi rơi về câu mẫu V-ACT.
      const isVactPreview =
        course.target_segment === "vact_20" ||
        (course.product_kind === "tripwire_pack" &&
          String(previewTarget ?? "").trim().toLowerCase() === "vact");
      type RawLibQ = {
        id: number;
        exam_id: number;
        position: number;
        section: string;
        bank_question_id: number | null;
        is_free_preview?: number | null;
        question_type: "multiple_choice" | "true_false" | "short_answer" | "essay";
        level: number;
        prompt_tex: string;
        shared_stem_tex: string;
        options_json: string;
        answer_tex: string;
        explanation_tex: string;
      };
      let rawLibQs: RawLibQ[] = [];
      try {
        rawLibQs = isVactPreview
          ? dbAll<RawLibQ>(
              db,
              sql`
                SELECT leq.id, leq.exam_id, leq.position, COALESCE(leq.section, '') AS section,
                       leq.bank_question_id, cei.is_free_preview, leq.question_type, leq.level, leq.prompt_tex,
                       leq.shared_stem_tex, leq.options_json, leq.answer_tex, leq.explanation_tex
                FROM course_exam_items cei
                INNER JOIN library_exam_questions leq ON leq.exam_id = cei.library_exam_id
                WHERE cei.course_id = ${courseId}
                  AND cei.library_exam_id IS NOT NULL
                  AND leq.position >= 41
                ORDER BY cei.is_free_preview DESC, cei.slot_number ASC,
                         CASE WHEN cei.variant_role = 'original' THEN 0 ELSE 1 END,
                         leq.position ASC
                LIMIT 360
              `,
            )
          : dbAll<RawLibQ>(
              db,
              sql`
                SELECT id, exam_id, position, COALESCE(section, '') AS section,
                       bank_question_id, ${Number(slot.is_free_preview ?? 0)} AS is_free_preview,
                       question_type, level, prompt_tex, shared_stem_tex,
                       options_json, answer_tex, explanation_tex
                FROM library_exam_questions
                WHERE exam_id = ${slot.library_exam_id}
                ORDER BY position ASC
                LIMIT 120
              `,
            );
      } catch {
        // DB test cũ chưa có cột section: V-ACT cắt theo vị trí phần Toán của đề 120 câu.
        rawLibQs = dbAll<RawLibQ>(
          db,
          sql`
            SELECT id, exam_id, position, '' AS section,
                   bank_question_id, ${Number(slot.is_free_preview ?? 0)} AS is_free_preview,
                   question_type, level, prompt_tex, shared_stem_tex,
                   options_json, answer_tex, explanation_tex
            FROM library_exam_questions
            WHERE exam_id = ${slot.library_exam_id}
              AND (${isVactPreview ? 1 : 0} = 0 OR position >= 61)
            ORDER BY position ASC
            LIMIT 120
          `,
        );
      }

      const sectionKey = (q: RawLibQ) =>
        String(q.section ?? "")
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/đ/gi, "d")
          .toLowerCase();
      const candidates = isVactPreview
        ? rawLibQs.filter((q) => {
            const sec = sectionKey(q);
            if (!sec) return q.position >= 61;
            if (sec.includes("tieng viet") || sec.includes("tieng anh") || sec.includes("ngon ngu")) return false;
            if (sec.includes("suy luan khoa hoc")) return false;
            return (
              sec.includes("toan hoc") ||
              sec.includes("logic") ||
              sec.includes("so lieu") ||
              sec.includes("phan tich")
            );
          })
        : rawLibQs;

      const bankIds = candidates.map((q) => q.bank_question_id).filter((id): id is number => id !== null);
      const freePreviewBankIds = candidates
        .filter((q) => Number(q.is_free_preview ?? 0) === 1 && q.bank_question_id !== null)
        .map((q) => q.bank_question_id as number);
      const videoMap = resolveBankQuestionSolutionVideos(
        db,
        bankIds,
        "preview",
        freePreviewBankIds.length > 0 ? { freePreviewBankQuestionIds: freePreviewBankIds } : undefined,
      );
      const hasVideo = (q: RawLibQ) => Boolean(q.bank_question_id && videoMap.has(q.bank_question_id));
      const picked: RawLibQ[] = [];
      const take = (rows: RawLibQ[], max: number) => {
        for (const q of rows) {
          if (picked.length >= max) break;
          if (!picked.some((p) => p.id === q.id)) picked.push(q);
        }
      };
      if (isVactPreview) {
        // Nghiệm thu V3.1: cả 5 câu đều Toán/Logic/Số liệu và đều có video thầy giảng.
        take(candidates.filter((q) => hasVideo(q) && sectionKey(q).includes("toan hoc")), 3);
        take(
          candidates.filter(
            (q) => hasVideo(q) && (sectionKey(q).includes("logic") || sectionKey(q).includes("so lieu")),
          ),
          5,
        );
        take(candidates.filter(hasVideo), 5);
        take(candidates.filter((q) => q.explanation_tex?.trim()), 5);
      } else {
        take(candidates.filter(hasVideo), 3);
        take(
          candidates.filter((q) => !hasVideo(q) && q.level <= 2 && q.explanation_tex?.trim()),
          5,
        );
        take(candidates, 5);
      }
      for (const q of picked.slice(0, 5)) {
        previewQuestions.push({
          questionId: q.id,
          questionType: q.question_type,
          level: q.level,
          contentTier: "basic",
          promptTex: q.prompt_tex,
          sharedStemTex: q.shared_stem_tex || "",
          options: stripDuplicateOptionLabels(safeParseStringArray(q.options_json)),
          answerTex: q.answer_tex,
          explanationTex: q.explanation_tex,
          solutionVideo: q.bank_question_id ? (videoMap.get(q.bank_question_id) ?? null) : null,
        });
      }
    }
  } else {
    // Khóa học 2 tầng SGK & SBT
    if (tableExists(db, "lessons")) {
      const firstLesson = dbAll<{ id: number; video_url: string | null; video_blob_key: string | null }>(
        db,
        sql`SELECT id, video_url, video_blob_key FROM lessons WHERE course_id = ${courseId} ORDER BY position ASC, id ASC LIMIT 1`,
      )[0];
      if (firstLesson) {
        sampleLessonVideoUrl =
          firstLesson.video_blob_key || firstLesson.video_url
            ? `/api/media/lesson-preview/${courseId}`
            : null;

        if (tableExists(db, "lesson_bank_items") && tableExists(db, "bank_questions")) {
          const items = dbAll<{
            id: number;
            content_tier: string;
            is_free_preview?: number | null;
            question_type: "multiple_choice" | "true_false" | "short_answer" | "essay";
            level: number;
            prompt_tex: string;
            shared_stem_tex: string;
            options_json: string;
            answer_tex: string;
            explanation_tex: string;
          }>(
            db,
            sql`
              SELECT bq.id, lbi.content_tier, lbi.is_free_preview, bq.question_type, bq.level, bq.prompt_tex,
                     bq.shared_stem_tex, bq.options_json, bq.answer_tex, bq.explanation_tex
              FROM lesson_bank_items lbi
              INNER JOIN bank_questions bq ON bq.id = lbi.bank_question_id
              WHERE lbi.lesson_id = ${firstLesson.id}
                AND (${hasBankAuditCountColumn(db) ? sql`COALESCE(bq.audit_count, 2) >= 2` : sql`1 = 1`})
              ORDER BY lbi.position ASC
              LIMIT 5
            `,
          );
          const freeLessonQIds = items
            .filter((x) => Number(x.is_free_preview ?? 0) === 1)
            .map((x) => x.id);
          const videoMap = resolveBankQuestionSolutionVideos(
            db,
            items.map((x) => x.id),
            "preview",
            freeLessonQIds.length > 0 ? { freePreviewBankQuestionIds: freeLessonQIds } : undefined,
          );
          for (const q of items.slice(0, 5)) {
            previewQuestions.push({
              questionId: q.id,
              questionType: q.question_type,
              level: q.level,
              contentTier: q.content_tier === "advanced" ? "advanced" : "basic",
              promptTex: q.prompt_tex,
              sharedStemTex: q.shared_stem_tex || "",
              options: stripDuplicateOptionLabels(safeParseStringArray(q.options_json)),
              answerTex: q.answer_tex,
              explanationTex: q.explanation_tex,
              solutionVideo: videoMap.get(q.id) ?? null,
            });
          }
        }
      }
    }
  }

  const finalPreviewQuestions =
    previewQuestions.length > 0
      ? previewQuestions.slice(0, 5)
      : resolveFallbackPreviewQuestionsForTarget(
          course.product_kind === "tripwire_pack"
            ? previewTarget || course.target_segment
            : course.target_segment,
        );
  return {
    courseId: course.id,
    title: course.title,
    productKind: course.product_kind,
    sampleLessonVideoUrl,
    totalQuestionsInFullPack: Math.max(totalInPack, finalPreviewQuestions.length),
    previewQuestions: finalPreviewQuestions,
  };
}

// ===== 6. Không gian học bên trong Gói Đề 10+10, Vé 7 Ngày 39k (Phương án A) & Khóa 2 Tầng SGK/SBT =====
export type TripwireTargetKey =
  | "tn"
  | "vact"
  | "hsca"
  | "sat"
  | "toan_12"
  | "toan_11"
  | "toan_10"
  | "sgk";

export const TRIPWIRE_TARGET_META: Record<
  TripwireTargetKey,
  { key: TripwireTargetKey; shortLabel: string; label: string; segments: string[] }
> = {
  tn: {
    key: "tn",
    shortLabel: "TN THPT",
    label: "Ôn thi Tốt nghiệp THPT 2027",
    segments: ["tot_nghiep", "tn_7plus", "tn_85plus"],
  },
  vact: {
    key: "vact",
    shortLabel: "V-ACT",
    label: "ĐGNL V-ACT ĐHQG TP.HCM",
    segments: ["vact_20", "dgnl_vact_hsca"],
  },
  hsca: {
    key: "hsca",
    shortLabel: "H-SCA",
    label: "ĐGNL H-SCA ĐH Sư phạm TP.HCM",
    segments: ["hsca_10_10", "dgnl_vact_hsca"],
  },
  sat: {
    key: "sat",
    shortLabel: "Digital SAT",
    label: "Digital SAT Math 800",
    segments: ["sat_math"],
  },
  toan_12: {
    key: "toan_12",
    shortLabel: "Toán 12",
    label: "Toán 12 SGK Kết nối tri thức",
    segments: ["sgk_12"],
  },
  toan_11: {
    key: "toan_11",
    shortLabel: "Toán 11",
    label: "Toán 11 SGK Kết nối tri thức",
    segments: ["sgk_11"],
  },
  toan_10: {
    key: "toan_10",
    shortLabel: "Toán 10",
    label: "Toán 10 SGK Kết nối tri thức",
    segments: ["sgk_10"],
  },
  sgk: {
    key: "sgk",
    shortLabel: "SGK 10–11–12",
    label: "SGK 10–11–12 Kết nối tri thức",
    segments: ["sgk_12", "sgk_11", "sgk_10"],
  },
};

export function getCourseCommercialMetaMap(
  db: unknown,
  courseIds?: number[],
): Map<number, { productKind: ProductKind; targetSegment: string }> {
  const out = new Map<number, { productKind: ProductKind; targetSegment: string }>();
  if (!tableExists(db, "courses")) return out;
  try {
    ensureCommercialShowroomSchema(db);
    const rows = dbAll<{ id: number; product_kind?: string | null; target_segment?: string | null }>(
      db,
      sql`SELECT id, product_kind, target_segment FROM courses`,
    );
    const filter = courseIds && courseIds.length > 0 ? new Set(courseIds) : null;
    for (const r of rows) {
      const id = Number(r.id);
      if (filter && !filter.has(id)) continue;
      const pkRaw = String(r.product_kind ?? "").trim();
      const productKind: ProductKind =
        pkRaw === "tripwire_pack" || pkRaw === "exam_pack" || pkRaw === "course_2tier"
          ? pkRaw
          : "course_2tier";
      out.set(id, {
        productKind,
        targetSegment: String(r.target_segment ?? "").trim(),
      });
    }
  } catch {
    // minimal schema fallback
  }
  return out;
}

export function normalizeTripwireTarget(raw: unknown): TripwireTargetKey | null {
  const s = String(raw ?? "").trim().toLowerCase();
  if (s === "tn" || s === "tn_7plus" || s === "tn_85plus" || s === "thpt" || s === "tot_nghiep" || s === "tn_thpt_2027") return "tn";
  if (s === "vact" || s === "vact_20" || s === "vact_2027") return "vact";
  if (s === "hsca" || s === "hsca_10_10" || s === "hsca_2027") return "hsca";
  if (s === "sat" || s === "sat_math" || s === "digital_sat_800") return "sat";
  if (s === "toan_10" || s === "sgk_10" || s === "toan_10_kntt") return "toan_10";
  if (s === "toan_11" || s === "sgk_11" || s === "toan_11_kntt") return "toan_11";
  if (s === "toan_12" || s === "sgk_12" || s === "toan_12_kntt") return "toan_12";
  if (s === "sgk") return "sgk";
  return null;
}

function normalizeEpochMs(raw: unknown): number {
  const n = Number(raw ?? 0);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n < 1e12 ? n * 1000 : n;
}

function resolveTripwireStudentGrade(db: unknown, studentId: number | null, buyerEmail?: string): "10" | "11" | "12" {
  if (studentId && studentId > 0) {
    try {
      if (tableExists(db, "students")) {
        const s = dbAll<{ grade?: string | null }>(
          db,
          sql`SELECT grade FROM students WHERE id = ${studentId} LIMIT 1`,
        )[0];
        const g = String(s?.grade ?? "").trim();
        if (g === "10" || g === "11" || g === "12") return g;
      }
    } catch {}
  }
  const cleanEmail = normalizeEmailAddr(buyerEmail ?? "");
  if (cleanEmail) {
    try {
      if (tableExists(db, "orders")) {
        const o = dbAll<{ buyer_grade?: string | null }>(
          db,
          sql`SELECT buyer_grade FROM orders WHERE LOWER(learner_email) = ${cleanEmail} AND buyer_grade IN ('10','11','12') ORDER BY id DESC LIMIT 1`,
        )[0];
        const g = String(o?.buyer_grade ?? "").trim();
        if (g === "10" || g === "11" || g === "12") return g;
      }
    } catch {}
  }
  return "12";
}

export function resolveTripwireTargetCourse(
  db: unknown,
  target: TripwireTargetKey,
  studentGrade: "10" | "11" | "12",
): {
  id: number;
  title: string;
  productKind: ProductKind;
  targetSegment: string;
} | null {
  if (!tableExists(db, "courses")) return null;
  const hasLessons = tableExists(db, "lessons");
  const rows = dbAll<{
    id: number;
    title: string;
    grade: string | null;
    product_kind: string | null;
    target_segment: string | null;
    status: string | null;
    lesson_count: number | null;
  }>(
    db,
    hasLessons
      ? sql`
          SELECT c.id, c.title, c.grade, c.product_kind, c.target_segment, c.status,
                 (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) AS lesson_count
          FROM courses c
          WHERE c.owner_id = 0 AND COALESCE(c.product_kind, '') != 'tripwire_pack'
          ORDER BY c.id ASC
        `
      : sql`
          SELECT c.id, c.title, c.grade, c.product_kind, c.target_segment, c.status,
                 0 AS lesson_count
          FROM courses c
          WHERE c.owner_id = 0 AND COALESCE(c.product_kind, '') != 'tripwire_pack'
          ORDER BY c.id ASC
        `,
  );
  if (rows.length === 0) return null;

  const extractGradeNum = (row: (typeof rows)[number]): "10" | "11" | "12" | null => {
    const seg = String(row.target_segment ?? "").trim().toLowerCase();
    if (seg === "sgk_10") return "10";
    if (seg === "sgk_11") return "11";
    if (seg === "sgk_12") return "12";
    const combined = `${String(row.grade ?? "")} ${String(row.title ?? "")}`;
    const m = combined.match(/(?:lớp|lop|toán|toan|khối|khoi|sgk)\s*[-–_]?\s*(10|11|12)\b/i) || combined.match(/^\s*(10|11|12)\s*$/);
    if (m?.[1] === "10" || m?.[1] === "11" || m?.[1] === "12") return m[1];
    return null;
  };

  const sortSgkCandidates = (list: typeof rows) =>
    [...list].sort((a, b) => {
      const aHasLessons = Number(a.lesson_count ?? 0) > 0 ? 0 : 1;
      const bHasLessons = Number(b.lesson_count ?? 0) > 0 ? 0 : 1;
      if (aHasLessons !== bHasLessons) return aHasLessons - bHasLessons;
      const aPub = String(a.status ?? "") === "published" ? 0 : 1;
      const bPub = String(b.status ?? "") === "published" ? 0 : 1;
      if (aPub !== bPub) return aPub - bPub;
      const cntDiff = Number(b.lesson_count ?? 0) - Number(a.lesson_count ?? 0);
      if (cntDiff !== 0) return cntDiff;
      return Number(a.id) - Number(b.id);
    });

  const pickBySegments = (segments: string[], preferredKind?: ProductKind) => {
    for (const seg of segments) {
      const exact = rows.find(
        (r) =>
          String(r.target_segment ?? "").trim() === seg &&
          (!preferredKind || String(r.product_kind ?? "") === preferredKind),
      );
      if (exact) return exact;
    }
    return null;
  };

  let picked: (typeof rows)[number] | null = null;
  // V5.1: Ưu tiên 1 — đồng bộ tuyệt đối 1-1 với resolveEffectiveStudyCourseIdV4 qua course_v4_meta.canonical_key
  if (tableExists(db, "course_v4_meta")) {
    const desiredCanonicalKey =
      target === "toan_10"
        ? "toan_10_kntt"
        : target === "toan_11"
          ? "toan_11_kntt"
          : target === "toan_12"
            ? "toan_12_kntt"
            : target === "tn"
              ? "tn_thpt_2027"
              : target === "vact"
                ? "vact_2027"
                : target === "hsca"
                  ? "hsca_2027"
                  : target === "sat"
                    ? "digital_sat_800"
                    : studentGrade === "10"
                      ? "toan_10_kntt"
                      : studentGrade === "11"
                        ? "toan_11_kntt"
                        : "toan_12_kntt";
    try {
      const metaRows = dbAll<{ course_id: number }>(
        db,
        sql`SELECT course_id FROM course_v4_meta WHERE canonical_key = ${desiredCanonicalKey} LIMIT 1`,
      );
      const cidMeta = Number(metaRows[0]?.course_id ?? 0);
      if (cidMeta > 0) {
        const matchedRow = rows.find((r) => Number(r.id) === cidMeta) ?? null;
        if (matchedRow) {
          picked = matchedRow;
        }
      }
    } catch {}
  }

  if (!picked && (target === "toan_10" || target === "toan_11" || target === "toan_12")) {
    const gExact: "10" | "11" | "12" = target === "toan_10" ? "10" : target === "toan_11" ? "11" : "12";
    const twoTierCourses = rows.filter((r) => String(r.product_kind ?? "course_2tier") === "course_2tier");
    const matching = sortSgkCandidates(
      twoTierCourses.filter((r) => extractGradeNum(r) === gExact && Number(r.lesson_count ?? 0) > 0),
    );
    picked = matching[0] ?? pickBySegments([`sgk_${gExact}`], "course_2tier") ?? pickBySegments([`sgk_${gExact}`]);
  } else if (target === "sgk") {
    const orderedGrades: Array<"10" | "11" | "12"> =
      studentGrade === "10"
        ? ["10", "12", "11"]
        : studentGrade === "11"
        ? ["11", "12", "10"]
        : ["12", "11", "10"];
    // Đợt 5.2+ (A5): Ưu tiên khóa course_2tier đúng khối lớp CÓ BÀI HỌC THẬT (Toán 12 32 bài / Toán 11 54 bài / Toán 10 44 bài)
    // thay vì lấy bản ghi đầu tiên theo id thấp có thể là vỏ 0 bài.
    const twoTierCourses = rows.filter((r) => String(r.product_kind ?? "course_2tier") === "course_2tier");
    for (const g of orderedGrades) {
      const matchingWithLessons = sortSgkCandidates(
        twoTierCourses.filter((r) => extractGradeNum(r) === g && Number(r.lesson_count ?? 0) > 0),
      );
      if (matchingWithLessons[0]) {
        picked = matchingWithLessons[0];
        break;
      }
    }
    if (!picked) {
      const orderedSegs = orderedGrades.map((g) => `sgk_${g}`);
      picked = pickBySegments(orderedSegs, "course_2tier") ?? pickBySegments(orderedSegs);
    }
    if (!picked && twoTierCourses.length > 0) {
      picked = sortSgkCandidates(twoTierCourses)[0] ?? null;
    }
  } else {
    const segs = TRIPWIRE_TARGET_META[target].segments;
    picked = pickBySegments(segs, "exam_pack") ?? pickBySegments(segs);
    if (!picked) {
      picked = rows.find((r) => String(r.product_kind ?? "") === "exam_pack") ?? null;
    }
  }

  if (!picked) return null;
  const pk = String(picked.product_kind ?? "course_2tier");
  return {
    id: Number(picked.id),
    title: String(picked.title ?? ""),
    productKind: pk === "exam_pack" || pk === "tripwire_pack" ? pk : "course_2tier",
    targetSegment: String(picked.target_segment ?? ""),
  };
}

export function setStudentTripwireTargetPreference(
  db: unknown,
  opts: { studentId: number; target: TripwireTargetKey; nowMs?: number },
): { ok: true; target: TripwireTargetKey } {
  ensureCommercialShowroomSchema(db);
  const now = opts.nowMs ?? Date.now();
  const normalized = normalizeTripwireTarget(opts.target) ?? "tn";
  dbRun(
    db,
    sql`
      INSERT INTO student_tripwire_targets (student_id, target_key, updated_at)
      VALUES (${opts.studentId}, ${normalized}, ${now})
      ON CONFLICT(student_id) DO UPDATE SET
        target_key = excluded.target_key,
        updated_at = excluded.updated_at
    `,
  );
  // V5.1: Đồng bộ song hành sang bảng student_tripwire_preferences để Phòng học 4 bước và Phòng đề luôn thống nhất 100%
  try {
    dbRun(
      db,
      sql`
        CREATE TABLE IF NOT EXISTS student_tripwire_preferences (
          student_id INTEGER PRIMARY KEY,
          target_key TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        )
      `,
    );
    dbRun(
      db,
      sql`
        INSERT INTO student_tripwire_preferences (student_id, target_key, updated_at)
        VALUES (${opts.studentId}, ${normalized}, ${now})
        ON CONFLICT(student_id) DO UPDATE SET
          target_key = excluded.target_key,
          updated_at = excluded.updated_at
      `,
    );
  } catch {}
  // Đồng bộ vào đơn Vé 39k gần nhất theo email của học sinh nếu có
  try {
    if (tableExists(db, "orders") && tableExists(db, "courses") && tableExists(db, "students")) {
      const sRow = dbAll<{ email?: string | null }>(
        db,
        sql`SELECT email FROM students WHERE id = ${opts.studentId} LIMIT 1`,
      )[0];
      const cleanEmail = normalizeEmailAddr(sRow?.email ?? "");
      if (cleanEmail) {
        const latest = dbAll<{ id: number }>(
          db,
          sql`
            SELECT o.id
            FROM orders o
            INNER JOIN courses c ON c.id = o.course_id
            WHERE LOWER(o.learner_email) = ${cleanEmail} AND c.product_kind = 'tripwire_pack'
            ORDER BY o.id DESC
            LIMIT 1
          `,
        )[0];
        if (latest?.id) {
          dbRun(db, sql`UPDATE orders SET tripwire_target = ${normalized} WHERE id = ${latest.id}`);
        }
      }
    }
  } catch {}
  return { ok: true, target: normalized };
}

export interface StudentTripwirePassInfo {
  active: boolean;
  target: TripwireTargetKey;
  targetShortLabel: string;
  targetLabel: string;
  expiresAt: number;
  remainingHours: number;
  remainingDays: number;
  walletBalanceVnd: number;
  walletRedeemed: boolean;
  linkedCourseId: number | null;
  linkedCourseTitle: string;
  linkedProductKind: ProductKind | null;
  linkedTargetSegment: string;
  linkedHasFourStepContent?: boolean;
  studentGrade: "10" | "11" | "12";
}

export function resolveStudentActiveTripwirePass(
  db: unknown,
  opts: { studentId: number | null; buyerEmail?: string | null; nowMs?: number; isOwnerPreview?: boolean },
): StudentTripwirePassInfo {
  ensureCommercialShowroomSchema(db);
  const now = opts.nowMs ?? Date.now();
  const sevenDaysMs = 7 * 86_400_000;

  let buyerEmail = normalizeEmailAddr(opts.buyerEmail ?? "");
  if (!buyerEmail && opts.studentId && tableExists(db, "students")) {
    try {
      const sRow = dbAll<{ email?: string | null }>(
        db,
        sql`SELECT email FROM students WHERE id = ${opts.studentId} LIMIT 1`,
      )[0];
      buyerEmail = normalizeEmailAddr(sRow?.email ?? "");
    } catch {}
  }

  const studentGrade = resolveTripwireStudentGrade(db, opts.studentId, buyerEmail);

  let selectedTarget: TripwireTargetKey | null = null;
  if (opts.studentId && tableExists(db, "student_tripwire_targets")) {
    try {
      const pref = dbAll<{ target_key: string }>(
        db,
        sql`SELECT target_key FROM student_tripwire_targets WHERE student_id = ${opts.studentId} LIMIT 1`,
      )[0];
      selectedTarget = normalizeTripwireTarget(pref?.target_key);
    } catch {}
  }
  if (!selectedTarget && opts.studentId && tableExists(db, "student_tripwire_preferences")) {
    try {
      const prefOld = dbAll<{ target_key: string }>(
        db,
        sql`SELECT target_key FROM student_tripwire_preferences WHERE student_id = ${opts.studentId} LIMIT 1`,
      )[0];
      selectedTarget = normalizeTripwireTarget(prefOld?.target_key);
    } catch {}
  }

  if (!selectedTarget && buyerEmail && tableExists(db, "orders") && tableExists(db, "courses")) {
    try {
      const ord = dbAll<{ tripwire_target?: string | null }>(
        db,
        sql`
          SELECT o.tripwire_target
          FROM orders o
          INNER JOIN courses c ON c.id = o.course_id
          WHERE c.product_kind = 'tripwire_pack'
            AND o.tripwire_target != ''
            AND LOWER(o.learner_email) = ${buyerEmail}
          ORDER BY CASE WHEN o.status = 'paid' THEN 0 ELSE 1 END, o.id DESC
          LIMIT 1
        `,
      )[0];
      selectedTarget = normalizeTripwireTarget(ord?.tripwire_target);
    } catch {}
  }

  const target: TripwireTargetKey = selectedTarget ?? (studentGrade === "12" ? "tn" : "sgk");

  // Xác định hạn 7 ngày từ enrollment Vé 39k và Ví 39k trong tripwire_credits
  let passExpiresAt = 0;
  if (opts.studentId && tableExists(db, "course_enrollments") && tableExists(db, "courses")) {
    try {
      const enrRows = dbAll<{ created_at: number | null; basic_enrolled_at: number | null }>(
        db,
        sql`
          SELECT ce.created_at, ce.basic_enrolled_at
          FROM course_enrollments ce
          INNER JOIN courses c ON c.id = ce.course_id
          WHERE ce.student_id = ${opts.studentId} AND c.product_kind = 'tripwire_pack'
          ORDER BY ce.id DESC
          LIMIT 3
        `,
      );
      for (const r of enrRows) {
        const anchor = normalizeEpochMs(r.basic_enrolled_at) || normalizeEpochMs(r.created_at);
        if (anchor > 0) {
          passExpiresAt = Math.max(passExpiresAt, anchor + sevenDaysMs);
        }
      }
    } catch {}
  }

  const activeCredit = findActiveTripwireCredit(db, {
    studentId: opts.studentId,
    buyerEmail: buyerEmail || null,
    nowMs: now,
  });

  if (activeCredit && activeCredit.expiresAt > passExpiresAt) {
    passExpiresAt = activeCredit.expiresAt;
  }

  // Kiểm tra ví đã dùng chưa (nếu không còn credit chưa dùng nhưng từng có credit đã redeemed)
  let walletRedeemed = false;
  if (!activeCredit && (opts.studentId || buyerEmail) && tableExists(db, "tripwire_credits")) {
    try {
      const used = dbAll<{ id: number }>(
        db,
        sql`
          SELECT id FROM tripwire_credits
          WHERE redeemed_order_code IS NOT NULL
            AND (${opts.studentId ? sql`student_id = ${opts.studentId}` : sql`0 = 1`}
                 OR (${buyerEmail} != '' AND buyer_email = ${buyerEmail}))
          LIMIT 1
        `,
      )[0];
      walletRedeemed = Boolean(used);
    } catch {}
  }

  if (opts.isOwnerPreview && passExpiresAt <= now) {
    passExpiresAt = now + sevenDaysMs;
  }

  const active = Boolean(opts.isOwnerPreview || passExpiresAt > now);
  const remainingMs = Math.max(0, passExpiresAt - now);
  const remainingHours = remainingMs > 0 ? Math.max(1, Math.ceil(remainingMs / 3_600_000)) : 0;
  const remainingDays = remainingHours > 0 ? Math.floor(remainingHours / 24) : 0;
  const walletBalanceVnd = activeCredit
    ? activeCredit.creditAmountVnd
    : active && !walletRedeemed
    ? 39_000
    : 0;

  const linked = resolveTripwireTargetCourse(db, target, studentGrade);
  const meta = TRIPWIRE_TARGET_META[target];

  return {
    active,
    target,
    targetShortLabel: meta.shortLabel,
    targetLabel: meta.label,
    expiresAt: passExpiresAt,
    remainingHours,
    remainingDays,
    walletBalanceVnd,
    walletRedeemed,
    linkedCourseId: linked?.id ?? null,
    linkedCourseTitle: linked?.title ?? meta.label,
    linkedProductKind: linked?.productKind ?? null,
    linkedTargetSegment: linked?.targetSegment ?? "",
    studentGrade,
  };
}

export function hasActiveTripwireAccessToCourse(
  db: unknown,
  studentId: number,
  targetCourseId: number,
  nowMs?: number,
): boolean {
  if (!studentId || !targetCourseId) return false;
  const pass = resolveStudentActiveTripwirePass(db, { studentId, nowMs });
  if (!pass.active) return false;
  if (pass.linkedCourseId === targetCourseId) return true;
  if (!tableExists(db, "courses")) return false;
  try {
    const row = dbAll<{ product_kind: string | null; target_segment: string | null }>(
      db,
      sql`SELECT product_kind, target_segment FROM courses WHERE id = ${targetCourseId} LIMIT 1`,
    )[0];
    if (!row) return false;
    const seg = String(row.target_segment ?? "").trim();
    if (pass.target === "sgk" && String(row.product_kind ?? "") === "course_2tier") return true;
    return TRIPWIRE_TARGET_META[pass.target].segments.includes(seg);
  } catch {
    return false;
  }
}

export function getCourseCommercialWorkspace(
  db: unknown,
  opts: {
    courseId: number;
    studentId: number | null;
    isOwner: boolean;
    nowMs?: number;
  },
) {
  ensureCommercialShowroomSchema(db);
  const now = opts.nowMs ?? Date.now();
  const rawCourse = dbAll<{
    id: number;
    title: string;
    grade: string;
    product_kind: ProductKind;
    target_segment?: string;
    price_vnd: number;
    advanced_price_vnd: number;
    early_upgrade_diff_vnd: number;
    late_upgrade_diff_vnd: number;
    early_upgrade_days: number;
  }>(db, sql`SELECT * FROM courses WHERE id = ${opts.courseId} LIMIT 1`)[0];
  if (!rawCourse) throw new Error("Không tìm thấy gói học.");
  const isVactWorkspaceCourse =
    rawCourse.id === 24 ||
    rawCourse.target_segment === "vact_20" ||
    rawCourse.target_segment === "dgnl_vact_hsca" ||
    /\bv-?act\b/i.test(String(rawCourse.title ?? ""));
  const course = isVactWorkspaceCourse
    ? {
        ...rawCourse,
        title: sanitizeVactLegacyVideoCountText(rawCourse.title, countLiveVactVideosDb(db), true),
      }
    : rawCourse;

  let enrolled = opts.isOwner;
  let enrolledTier: CourseTier | null = opts.isOwner ? "advanced" : null;
  let isWithinEarlyWindow = false;
  let earlyDaysRemaining: number | null = null;
  let upgradePriceVnd = course.late_upgrade_diff_vnd || 179_000;

  if (!opts.isOwner && opts.studentId && tableExists(db, "course_enrollments")) {
    const enr = dbAll<{
      enrolled_tier: string;
      basic_enrolled_at: number | null;
      created_at: number;
    }>(
      db,
      sql`SELECT enrolled_tier, basic_enrolled_at, created_at FROM course_enrollments WHERE student_id = ${opts.studentId} AND course_id = ${course.id} LIMIT 1`,
    )[0];
    if (enr) {
      enrolled = true;
      enrolledTier = enr.enrolled_tier === "basic" ? "basic" : "advanced";
      if (enrolledTier === "basic") {
        const anchor = Number(enr.basic_enrolled_at ?? enr.created_at ?? now);
        const winMs = (course.early_upgrade_days || 14) * 86_400_000;
        const elapsed = Math.max(0, now - anchor);
        isWithinEarlyWindow = elapsed <= winMs;
        earlyDaysRemaining = isWithinEarlyWindow ? Math.max(1, Math.ceil((winMs - elapsed) / 86_400_000)) : 0;
        upgradePriceVnd = isWithinEarlyWindow
          ? course.early_upgrade_diff_vnd || 150_000
          : course.late_upgrade_diff_vnd || 179_000;
      }
    }
  }

  // K3-2 Phương án A: Với Vé Học & Thi Thử 7 Ngày (tripwire_pack) đã mở, nạp trực tiếp bộ đề/phòng học mục tiêu
  let tripwirePass: StudentTripwirePassInfo | null = null;
  let examSourceCourseId = course.id;
  let effectiveTargetSegment = course.target_segment ?? "";
  if (course.product_kind === "tripwire_pack" && enrolled) {
    tripwirePass = resolveStudentActiveTripwirePass(db, {
      studentId: opts.studentId,
      nowMs: now,
      isOwnerPreview: opts.isOwner,
    });
    if (tripwirePass.linkedCourseId) {
      examSourceCourseId = tripwirePass.linkedCourseId;
      effectiveTargetSegment = tripwirePass.linkedTargetSegment || effectiveTargetSegment;
    } else if (tripwirePass.target === "sgk") {
      effectiveTargetSegment = tripwirePass.linkedTargetSegment || `sgk_${tripwirePass.studentGrade}`;
    }
  }

  // Danh sách cặp Đề gốc & Đề đổi số 1-1
  let rawSlots = dbAll<{
    id: number;
    slot_number: number;
    variant_role: string;
    title_override: string;
    generated_exam_id: number | null;
    library_exam_id: number | null;
    share_link_id: number | null;
    duration_minutes: number;
    exam_flavor: ExamFlavor;
    is_free_preview: number;
  }>(
    db,
    sql`SELECT * FROM course_exam_items WHERE course_id = ${examSourceCourseId} ORDER BY slot_number ASC, variant_role DESC`,
  );
  if (rawSlots.length === 0 && examSourceCourseId !== course.id) {
    rawSlots = dbAll<{
      id: number;
      slot_number: number;
      variant_role: string;
      title_override: string;
      generated_exam_id: number | null;
      library_exam_id: number | null;
      share_link_id: number | null;
      duration_minutes: number;
      exam_flavor: ExamFlavor;
      is_free_preview: number;
    }>(
      db,
      sql`SELECT * FROM course_exam_items WHERE course_id = ${course.id} ORDER BY slot_number ASC, variant_role DESC`,
    );
  }

  // V5.1: Vé 39k (tripwire_pack) chỉ hiển thị & mở 2 cặp đề trải nghiệm (2+2 đề: Slot 1 & Slot 2) thay vì phơi toàn bộ kho đề của khóa chính!
  const isTripwireTrialWorkspace = course.product_kind === "tripwire_pack" && !opts.isOwner;
  const TRIPWIRE_TRIAL_SLOT_LIMIT = 2;
  const totalFullCourseSlotsCount = new Set(rawSlots.map((x) => Number(x.slot_number))).size;
  const visibleRawSlots = isTripwireTrialWorkspace
    ? rawSlots.filter((x) => Number(x.slot_number) <= TRIPWIRE_TRIAL_SLOT_LIMIT)
    : rawSlots;

  const slotMap = new Map<
    number,
    {
      slotNumber: number;
      original: {
        itemId: number;
        title: string;
        shareToken: string | null;
        durationMinutes: number;
        examFlavor: ExamFlavor;
      } | null;
      twin: {
        itemId: number;
        title: string;
        shareToken: string | null;
        durationMinutes: number;
        examFlavor: ExamFlavor;
      } | null;
    }
  >();

  for (const s of visibleRawSlots) {
    if (!slotMap.has(s.slot_number)) {
      slotMap.set(s.slot_number, { slotNumber: s.slot_number, original: null, twin: null });
    }
    const entry = slotMap.get(s.slot_number)!;
    let shareToken: string | null = null;
    if (enrolled && tableExists(db, "exam_share_links")) {
      if (s.share_link_id) {
        shareToken =
          dbAll<{ token: string }>(
            db,
            sql`SELECT token FROM exam_share_links WHERE id = ${s.share_link_id} LIMIT 1`,
          )[0]?.token ?? null;
      }
      // V5.1: Tự động cấp bù exam_share_links nếu khe đề đã có generated_exam_id / library_exam_id nhưng thiếu token
      if (!shareToken && (s.generated_exam_id || s.library_exam_id)) {
        try {
          const mintedToken = `pk_${examSourceCourseId}_${s.slot_number}${s.variant_role === "twin" ? "b" : "a"}_${randomBytes(5).toString("hex")}`;
          dbRun(
            db,
            sql`
              INSERT INTO exam_share_links (
                exam_id, library_exam_id, token, enabled, shuffle_questions, shuffle_options,
                monitor_tab_switch, duration_minutes, result_visibility, show_answers, hide_wrong_answers,
                access_mode, formula_gate_mode, is_self_service, owner_id, created_at, required_course_id
              ) VALUES (
                ${s.generated_exam_id ?? null},
                ${s.library_exam_id ?? null},
                ${mintedToken}, 1, 0, 0, 0, ${s.duration_minutes || 90}, 'immediate', 1, 0,
                'registered', 'recommended', 0, 0, ${now}, ${examSourceCourseId}
              )
            `,
          );
          const newLinkId = dbAll<{ id: number }>(db, sql`SELECT last_insert_rowid() AS id`)[0]?.id ?? 0;
          if (newLinkId > 0) {
            dbRun(db, sql`UPDATE course_exam_items SET share_link_id = ${newLinkId} WHERE id = ${s.id}`);
            shareToken = mintedToken;
          }
        } catch {}
      }
    }
    const fallbackTitle =
      s.variant_role === "twin"
        ? `Đề tương tự đổi số ${String(s.slot_number).padStart(2, "0")}B`
        : `Đề chuẩn thực chiến ${String(s.slot_number).padStart(2, "0")}`;
    const resolved = {
      itemId: s.id,
      title: s.title_override || fallbackTitle,
      shareToken,
      durationMinutes: s.duration_minutes,
      examFlavor: s.exam_flavor,
    };
    if (s.variant_role === "twin") entry.twin = resolved;
    else entry.original = resolved;
  }

  // Danh sách bài tập theo tầng cho từng lesson (SGK vs SBT — mở 2 câu SBT đầu tiên làm thử cho gói basic)
  const lessonItemsByLesson: Record<
    number,
    {
      basicQuestions: Array<{
        questionId: number;
        sectionKind: string;
        questionType: string;
        promptTex: string;
        options: string[];
        answerTex: string;
        explanationTex: string;
      }>;
      advancedPreviewAndUnlocked: Array<{
        questionId: number;
        sectionKind: string;
        questionType: string;
        promptTex: string;
        options: string[];
        answerTex: string;
        explanationTex: string;
        isFreeSample: boolean;
      }>;
      lockedAdvancedCount: number;
    }
  > = {};

  if (course.product_kind === "course_2tier" && enrolled && tableExists(db, "lessons") && tableExists(db, "lesson_bank_items")) {
    const lessons = dbAll<{ id: number }>(
      db,
      sql`SELECT id FROM lessons WHERE course_id = ${course.id} ORDER BY position ASC, id ASC`,
    );
    let freeSbtGrantedInCourse = 0;
    for (const les of lessons) {
      const rows = dbAll<{
        bank_question_id: number;
        content_tier: string;
        section_kind: string;
        is_free_preview: number;
        question_type: string;
        prompt_tex: string;
        options_json: string;
        answer_tex: string;
        explanation_tex: string;
      }>(
        db,
        sql`
          SELECT lbi.bank_question_id, lbi.content_tier, lbi.section_kind, lbi.is_free_preview,
                 bq.question_type, bq.prompt_tex, bq.options_json, bq.answer_tex, bq.explanation_tex
          FROM lesson_bank_items lbi
          INNER JOIN bank_questions bq ON bq.id = lbi.bank_question_id
          WHERE lbi.lesson_id = ${les.id}
            AND (${hasBankAuditCountColumn(db) ? sql`COALESCE(bq.audit_count, 2) >= 2` : sql`1 = 1`})
          ORDER BY lbi.position ASC, lbi.id ASC
        `,
      );
      const basicQs: typeof lessonItemsByLesson[number]["basicQuestions"] = [];
      const advQs: typeof lessonItemsByLesson[number]["advancedPreviewAndUnlocked"] = [];
      let lockedAdv = 0;

      for (const r of rows) {
        if (r.content_tier !== "advanced") {
          basicQs.push({
            questionId: r.bank_question_id,
            sectionKind: r.section_kind,
            questionType: r.question_type,
            promptTex: r.prompt_tex,
            options: safeParseStringArray(r.options_json),
            answerTex: r.answer_tex,
            explanationTex: r.explanation_tex,
          });
        } else {
          const allowAsSample = Boolean(r.is_free_preview) || freeSbtGrantedInCourse < 2;
          if (enrolledTier === "advanced" || allowAsSample) {
            if (enrolledTier !== "advanced" && allowAsSample) {
              freeSbtGrantedInCourse += 1;
            }
            advQs.push({
              questionId: r.bank_question_id,
              sectionKind: r.section_kind,
              questionType: r.question_type,
              promptTex: r.prompt_tex,
              options: safeParseStringArray(r.options_json),
              answerTex: r.answer_tex,
              explanationTex: r.explanation_tex,
              isFreeSample: enrolledTier !== "advanced",
            });
          } else {
            lockedAdv += 1;
          }
        }
      }

      lessonItemsByLesson[les.id] = {
        basicQuestions: basicQs,
        advancedPreviewAndUnlocked: advQs,
        lockedAdvancedCount: lockedAdv,
      };
    }
  }

  const enrichedTripwirePass = tripwirePass
    ? {
        ...tripwirePass,
        linkedHasFourStepContent: tripwirePass.linkedCourseId
          ? courseHasFourStepContent(db, tripwirePass.linkedCourseId)
          : false,
      }
    : null;

  return {
    courseId: course.id,
    title: course.title,
    productKind: course.product_kind,
    targetSegment: effectiveTargetSegment,
    hasFourStepContent: courseHasFourStepContent(db, course.id),
    enrolled,
    enrolledTier,
    tripwirePass: enrichedTripwirePass,
    upgradeOffer:
      enrolled && enrolledTier === "basic" && course.product_kind === "course_2tier"
        ? {
            upgradePriceVnd,
            isWithinEarlyWindow,
            earlyDaysRemaining,
          }
        : null,
    examSlots: [...slotMap.values()].sort((a, b) => a.slotNumber - b.slotNumber),
    tripwireTrialExamCap:
      course.product_kind === "tripwire_pack"
        ? {
            isCapped: isTripwireTrialWorkspace,
            visibleSlots: TRIPWIRE_TRIAL_SLOT_LIMIT,
            totalFullCourseSlots: Math.max(totalFullCourseSlotsCount, TRIPWIRE_TRIAL_SLOT_LIMIT),
          }
        : null,
    topicMasteryGateV51: (() => {
      try {
        const targetCid = examSourceCourseId || course.id;
        let totalTopics = 0;
        if (tableExists(db, "lesson_v4_blueprints")) {
          totalTopics =
            dbAll<{ cnt: number }>(
              db,
              sql`SELECT COUNT(*) AS cnt FROM lesson_v4_blueprints WHERE course_id = ${targetCid}`,
            )[0]?.cnt ?? 0;
        }
        if (totalTopics === 0 && tableExists(db, "lessons")) {
          totalTopics =
            dbAll<{ cnt: number }>(
              db,
              sql`SELECT COUNT(*) AS cnt FROM lessons WHERE course_id = ${targetCid}`,
            )[0]?.cnt ?? 0;
        }
        let completedTopics = 0;
        if (opts.studentId && tableExists(db, "student_lesson_step_progress")) {
          const sKey = `student:${opts.studentId}`;
          completedTopics =
            dbAll<{ cnt: number }>(
              db,
              sql`SELECT COUNT(DISTINCT lesson_id) AS cnt
                  FROM student_lesson_step_progress
                  WHERE student_key = ${sKey}
                    AND course_id = ${targetCid}
                    AND (lesson_completed = 1 OR mastery_pct >= 70)`,
            )[0]?.cnt ?? 0;
        }
        const pct = totalTopics > 0 ? Math.min(100, Math.round((completedTopics * 100) / totalTopics)) : 100;
        const requiredTopics = totalTopics > 0 ? Math.max(1, Math.ceil(totalTopics * 0.5)) : 0;
        return {
          targetCourseId: targetCid,
          totalTopics,
          completedTopics,
          completionPct: pct,
          requiredPct: 50,
          requiredTopics,
          fullSetUnlocked: opts.isOwner || totalTopics === 0 || pct >= 50 || completedTopics >= requiredTopics,
        };
      } catch {
        return {
          targetCourseId: examSourceCourseId || course.id,
          totalTopics: 0,
          completedTopics: 0,
          completionPct: 100,
          requiredPct: 50,
          requiredTopics: 0,
          fullSetUnlocked: true,
        };
      }
    })(),
    lessonItemsByLesson,
  };
}

/**
 * Gắn một đề (generated hoặc library) vào khe Gói Đề 10+10 và tự tạo exam_share_links bảo vệ theo required_course_id.
 */
export function linkExamToCoursePackSlot(
  db: unknown,
  opts: {
    courseId: number;
    slotNumber: number;
    variantRole: "original" | "twin";
    sourceKind: "generated" | "library";
    examId: number;
    titleOverride?: string;
    durationMinutes?: number;
    examFlavor?: ExamFlavor;
    isFreePreview?: boolean;
    nowMs?: number;
  },
): { slotItemId: number; shareLinkId: number; shareToken: string } {
  ensureCommercialShowroomSchema(db);
  // Đợt 5.2 (B5): Chặn ở validator server không cho gán đề có exam_type thuộc nhóm Giữa kỳ / Học kỳ / thường xuyên
  // (midterm_*, final_*, gk*, hk*, regular_*, GK1/HK1/GK2/HK2) vào danh sách đề của khóa Tốt nghiệp THPT (tn_7plus / tn_85plus).
  if (opts.sourceKind === "library" && tableExists(db, "courses") && tableExists(db, "library_exams")) {
    const courseSeg = dbAll<{ target_segment?: string }>(
      db,
      sql`SELECT COALESCE(target_segment, '') AS target_segment FROM courses WHERE id = ${opts.courseId} LIMIT 1`,
    )[0]?.target_segment ?? "";
    const isTnCourse = courseSeg === "tn_7plus" || courseSeg === "tn_85plus";
    if (isTnCourse) {
      const libRow = dbAll<{ exam_type?: string; title?: string }>(
        db,
        sql`SELECT COALESCE(exam_type, '') AS exam_type, COALESCE(title, '') AS title FROM library_exams WHERE id = ${opts.examId} LIMIT 1`,
      )[0];
      if (libRow && isSemesterOrRegularExamType(String(libRow.exam_type ?? ""))) {
        throw new Error(
          `Không được gắn đề kiểm tra Giữa kỳ/Học kỳ (exam_type="${libRow.exam_type}") vào khóa luyện thi Tốt nghiệp THPT.`,
        );
      }
    }
  }
  const now = opts.nowMs ?? Date.now();
  const duration = opts.durationMinutes ?? 90;
  const token = `pk_${opts.courseId}_${opts.slotNumber}${opts.variantRole === "twin" ? "b" : "a"}_${randomBytes(6).toString("hex")}`;

  dbRun(
    db,
    sql`
      INSERT INTO exam_share_links (
        exam_id, library_exam_id, token, enabled, shuffle_questions, shuffle_options,
        monitor_tab_switch, duration_minutes, result_visibility, show_answers, hide_wrong_answers,
        access_mode, formula_gate_mode, is_self_service, owner_id, created_at, required_course_id
      ) VALUES (
        ${opts.sourceKind === "generated" ? opts.examId : null},
        ${opts.sourceKind === "library" ? opts.examId : null},
        ${token}, 1, 0, 0, 0, ${duration}, 'immediate', 1, 0,
        'registered', 'recommended', 0, 0, ${now}, ${opts.courseId}
      )
    `,
  );
  const shareLinkId = dbAll<{ id: number }>(db, sql`SELECT last_insert_rowid() AS id`)[0]?.id ?? 0;

  dbRun(
    db,
    sql`
      INSERT INTO course_exam_items (
        course_id, slot_number, variant_role, title_override,
        generated_exam_id, library_exam_id, share_link_id,
        duration_minutes, exam_flavor, is_free_preview, created_at, updated_at
      ) VALUES (
        ${opts.courseId}, ${opts.slotNumber}, ${opts.variantRole}, ${(opts.titleOverride ?? "").trim()},
        ${opts.sourceKind === "generated" ? opts.examId : null},
        ${opts.sourceKind === "library" ? opts.examId : null},
        ${shareLinkId}, ${duration}, ${opts.examFlavor ?? "tn_thpt"},
        ${opts.isFreePreview ? 1 : 0}, ${now}, ${now}
      )
      ON CONFLICT(course_id, slot_number, variant_role) DO UPDATE SET
        title_override = excluded.title_override,
        generated_exam_id = excluded.generated_exam_id,
        library_exam_id = excluded.library_exam_id,
        share_link_id = excluded.share_link_id,
        duration_minutes = excluded.duration_minutes,
        exam_flavor = excluded.exam_flavor,
        is_free_preview = excluded.is_free_preview,
        updated_at = excluded.updated_at
    `,
  );
  const slotItemId =
    dbAll<{ id: number }>(
      db,
      sql`SELECT id FROM course_exam_items WHERE course_id = ${opts.courseId} AND slot_number = ${opts.slotNumber} AND variant_role = ${opts.variantRole} LIMIT 1`,
    )[0]?.id ?? 0;

  return { slotItemId, shareLinkId, shareToken: token };
}


function normalizeLivingExamKey(raw: string): string {
  return String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/\b(twin|doi so|song sinh|tuong tu)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function isLivingTwinTitle(title: string): boolean {
  const key = normalizeLivingExamKey(title);
  const raw = String(title ?? "").toLowerCase();
  return raw.includes("twin") || key.includes("doi so") || raw.includes("đổi số") || raw.includes("song sinh");
}

function livingExamTitleOverride(row: {
  title: string;
  school?: string | null;
  province?: string | null;
  school_year?: string | null;
}): string {
  return cleanLivingDdgvtTitle(row.title, row.school, row.province);
}

function isDdgvtTitle(title: string): boolean {
  const key = normalizeLivingExamKey(title);
  return key.includes("ddgvt") || String(title ?? "").normalize("NFC").toUpperCase().includes("DĐGVT");
}

/**
 * Đề cuối học kỳ trường/sở (CK1/HK1/HK2/CK2) KHÔNG thuộc kho thi thử tốt nghiệp,
 * kể cả khi tiêu đề bị gắn nhầm tiền tố DĐGVT (sự cố HK1 24/12/2026: id 866/869).
 * Lưu ý: "Giữa HK1" lớp 12 trong bộ DĐGVT gốc (exam_type GK1, đã ở slot 1–31)
 * không bị loại bởi luật này; chỉ loại kỳ cuối học kỳ.
 */
function isSemesterFinalExam(row: { title: string; exam_type?: string | null }): boolean {
  // HS-02 / Q3: Loại sạch CẢ đề Giữa học kỳ (GK1/GHK1/GK2/GHK2) LẪN Cuối học kỳ (CK1/HK1/CK2/HK2) khỏi Kho đề Tốt nghiệp THPT (Course 22)!
  const typeKey = normalizeLivingExamKey(String(row.exam_type ?? ""));
  if (["gk1", "ghk1", "gk2", "ghk2", "hk1", "hk2", "ck1", "ck2"].includes(typeKey)) return true;
  if (/\b(gk1|ghk1|gk2|ghk2|ck1|ck2|hk1|hk2|giua hoc ky|giua ky|cuoi hoc ky|cuoi ky)\b/.test(typeKey)) return true;
  const key = normalizeLivingExamKey(row.title);
  if (/\b(gk1|ghk1|gk2|ghk2|ck1|ck2|hk1|hk2)\b/.test(key)) return true;
  return /\b(giua hoc ky|giua ki|giua ky|giua hk1|giua hk2|cuoi hoc ky|cuoi ki|hoc ky 1|hoc ky 2|cuoi ky 1|cuoi ky 2)\b/.test(key);
}

function isHsgExam(row: { title: string; exam_type?: string | null }): boolean {
  return /\bhsg\b/i.test(row.title) || /\bhsg\b/i.test(String(row.exam_type ?? ""));
}

/** Bỏ tiền tố DĐGVT gắn nhầm + đuôi năm học lặp khỏi tên đề học kỳ. */
function stripWrongDdgvtPrefix(title: string): string {
  let clean = String(title ?? "")
    .normalize("NFC")
    .replace(/^\s*(?:DĐGVT|DDGVT)\s*(?:\d{1,3}\s*)?[—\-–:]\s*/i, "")
    .trim();
  if (/2026\s*[-–]\s*2027/.test(clean)) {
    clean = clean.replace(/\s*[—\-–]\s*Năm học\s*2026\s*[-–]\s*2027\s*$/i, "").trim();
  }
  return clean;
}

/**
 * Kho đề sống Trường & Sở V3.1: CHỈ đề thi thử tốt nghiệp DĐGVT/DDGVT đã xuất bản.
 * - Gỡ mọi đề khác (HSG, đề cuối học kỳ CK1/HK1/HK2/CK2 kể cả gắn nhầm tiền tố
 *   DĐGVT, Thi thử không có mã DĐGVT) khỏi course tn_7plus.
 * - Xếp theo số DĐGVT tăng dần, slot liền mạch 1..N; Twin cùng slot với gốc.
 * - title_override sạch NFC, không mã thô, đúng một đuôi năm học.
 * Idempotent theo library_exam_id; đề DĐGVT mới tự nối tiếp.
 */
export function syncLivingGraduation2627Exams(db: unknown): {
  courseId: number | null;
  matched: number;
  linkedOriginal: number;
  linkedTwin: number;
  skippedExisting: number;
  removedNonDdgvt: number;
} {
  ensureCommercialShowroomSchema(db);
  const empty = {
    courseId: null,
    matched: 0,
    linkedOriginal: 0,
    linkedTwin: 0,
    skippedExisting: 0,
    removedNonDdgvt: 0,
  };
  if (!tableExists(db, "courses") || !tableExists(db, "library_exams") || !tableExists(db, "course_exam_items")) {
    return empty;
  }
  const course = dbAll<{ id: number }>(
    db,
    sql`SELECT id FROM courses WHERE owner_id = 0 AND target_segment = 'tn_7plus' AND storefront_shelf = 'exam_10_10' ORDER BY id ASC LIMIT 1`,
  )[0];
  if (!course) return empty;
  const courseId = Number(course.id);

  type LivingRow = {
    id: number;
    title: string;
    exam_type: string;
    school: string | null;
    province: string | null;
    school_year: string | null;
    status: string;
  };
  const existing = dbAll<{
    id: number;
    slot_number: number;
    variant_role: string;
    library_exam_id: number | null;
    share_link_id: number | null;
  }>(
    db,
    sql`
      SELECT id, slot_number, variant_role, library_exam_id, share_link_id
      FROM course_exam_items
      WHERE course_id = ${courseId}
      ORDER BY slot_number ASC, id ASC
    `,
  );
  // V3.2: title thư viện đã làm sạch hết mã DĐGVT; đề đã gắn trong kho vẫn thuộc kho
  // (nhận diện theo course_exam_items + slot cũ), đề mới vẫn nhận diện bằng chữ DĐGVT.
  const existingSlotByExamId = new Map<number, number>();
  for (const item of existing) {
    if (item.library_exam_id) existingSlotByExamId.set(Number(item.library_exam_id), Number(item.slot_number));
  }
  const livingOrder = (row: LivingRow) => {
    const num = ddgvtExamNumber(row.title);
    return num !== Number.MAX_SAFE_INTEGER ? num : (existingSlotByExamId.get(Number(row.id)) ?? Number.MAX_SAFE_INTEGER);
  };
  const allRows = dbAll<LivingRow>(
    db,
    sql`
      SELECT id, title, COALESCE(exam_type, '') AS exam_type,
             school, province, school_year, COALESCE(status, '') AS status
      FROM library_exams
      ORDER BY id ASC
    `,
  );
  // Đề học kỳ bị gắn nhầm tiền tố DĐGVT: trả tên đúng CK1/HK1 trường/sở,
  // không để mã thi thử tốt nghiệp xuất hiện trên đề học kỳ ở thư viện.
  for (const row of allRows) {
    if (!isSemesterFinalExam(row) || !isDdgvtTitle(row.title)) continue;
    const clean = stripWrongDdgvtPrefix(row.title);
    if (clean && clean !== row.title) {
      try {
        dbRun(db, sql`UPDATE library_exams SET title = ${clean} WHERE id = ${row.id}`);
      } catch {}
      row.title = clean;
    }
    // Thẻ câu ngân hàng của đề học kỳ cũng không mang mã DĐGVT gắn nhầm.
    if (tableExists(db, "bank_questions") && tableExists(db, "library_exam_questions")) {
      try {
        dbRun(
          db,
          sql`UPDATE bank_questions
              SET tags = REPLACE(REPLACE(tags, 'DĐGVT — ', ''), 'DDGVT — ', '')
              WHERE id IN (
                SELECT bank_question_id FROM library_exam_questions
                WHERE exam_id = ${row.id} AND bank_question_id IS NOT NULL
              ) AND (tags LIKE '%DĐGVT — %' OR tags LIKE '%DDGVT — %')`,
        );
      } catch {}
    }
  }
  const rows = allRows
    .filter(
      (row) =>
        String(row.status).toLowerCase() === "published" &&
        !isSemesterFinalExam(row) &&
        !isHsgExam(row) &&
        (isDdgvtTitle(row.title) || existingSlotByExamId.has(Number(row.id))),
    )
    .sort(
      (a, b) =>
        livingOrder(a) - livingOrder(b) ||
        Number(isLivingTwinTitle(a.title)) - Number(isLivingTwinTitle(b.title)) ||
        Number(a.id) - Number(b.id),
    );
  // Đề DĐGVT mới về sau: làm sạch luôn title thư viện công khai khi gắn vào kho.
  for (const row of rows) {
    if (!isDdgvtTitle(row.title)) continue;
    const twin = isLivingTwinTitle(row.title);
    const baseTitle = twin
      ? row.title.replace(/\s*[—\-–]\s*(?:Twin\s*)?(?:đổi số|doi so|song sinh).*$/i, "")
      : row.title;
    const clean =
      cleanLivingDdgvtTitle(baseTitle, row.school, row.province) + (twin ? " — Twin đổi số" : "");
    if (clean && clean !== row.title) {
      try {
        dbRun(db, sql`UPDATE library_exams SET title = ${clean} WHERE id = ${row.id}`);
      } catch {}
      row.title = clean;
    }
  }
  const rowById = new Map(rows.map((r) => [Number(r.id), r]));

  let removedNonDdgvt = 0;
  const keptByExamId = new Map<number, (typeof existing)[number]>();
  for (const item of existing) {
    const examId = item.library_exam_id ? Number(item.library_exam_id) : 0;
    if (!examId || !rowById.has(examId) || keptByExamId.has(examId)) {
      if (item.share_link_id && tableExists(db, "exam_share_links")) {
        try {
          dbRun(db, sql`UPDATE exam_share_links SET enabled = 0 WHERE id = ${item.share_link_id}`);
        } catch {}
      }
      dbRun(db, sql`DELETE FROM course_exam_items WHERE id = ${item.id}`);
      removedNonDdgvt += 1;
    } else {
      keptByExamId.set(examId, item);
    }
  }

  // Đưa item giữ lại về slot tạm để đánh số lại không đụng UNIQUE(course,slot,variant).
  let temp = 10000;
  for (const item of keptByExamId.values()) {
    temp += 1;
    dbRun(
      db,
      sql`UPDATE course_exam_items SET slot_number = ${temp}, updated_at = ${Date.now()} WHERE id = ${item.id}`,
    );
    item.slot_number = temp;
  }

  let linkedOriginal = 0;
  let linkedTwin = 0;
  const itemIdByExamId = new Map<number, number>();
  for (const [examId, item] of keptByExamId) itemIdByExamId.set(examId, Number(item.id));

  for (const row of rows) {
    const examId = Number(row.id);
    if (itemIdByExamId.has(examId)) continue;
    temp += 1;
    const linked = linkExamToCoursePackSlot(db, {
      courseId,
      slotNumber: temp,
      variantRole: isLivingTwinTitle(row.title) ? "twin" : "original",
      sourceKind: "library",
      examId,
      titleOverride: livingExamTitleOverride(row),
      durationMinutes: 90,
      examFlavor: "tn_thpt",
    });
    itemIdByExamId.set(examId, linked.slotItemId);
    if (isLivingTwinTitle(row.title)) linkedTwin += 1;
    else linkedOriginal += 1;
  }

  // Ghép Twin vào cùng slot gốc; Twin mồ côi thành một slot original riêng.
  const originalByKey = new Map<string, LivingRow>();
  for (const row of rows) {
    if (!isLivingTwinTitle(row.title)) originalByKey.set(normalizeLivingExamKey(row.title), row);
  }
  type Unit = { original: LivingRow; twin?: LivingRow };
  const units: Unit[] = [];
  const unitByOriginalId = new Map<number, Unit>();
  for (const row of rows.filter((r) => !isLivingTwinTitle(r.title))) {
    const unit = { original: row };
    units.push(unit);
    unitByOriginalId.set(Number(row.id), unit);
  }
  for (const row of rows.filter((r) => isLivingTwinTitle(r.title))) {
    const base = originalByKey.get(normalizeLivingExamKey(row.title));
    const unit = base ? unitByOriginalId.get(Number(base.id)) : undefined;
    if (unit && !unit.twin) unit.twin = row;
    else units.push({ original: row });
  }
  units.sort(
    (a, b) => livingOrder(a.original) - livingOrder(b.original) || Number(a.original.id) - Number(b.original.id),
  );
  if (units.length > 500) throw new Error("Kho đề Trường & Sở đã chạm trần 500 slot.");

  const now = Date.now();
  units.forEach((unit, idx) => {
    const slot = idx + 1;
    const assign = (row: LivingRow, variant: "original" | "twin") => {
      const itemId = itemIdByExamId.get(Number(row.id));
      if (!itemId) return;
      dbRun(
        db,
        sql`
          UPDATE course_exam_items
          SET slot_number = ${slot}, variant_role = ${variant},
              title_override = ${livingExamTitleOverride(row)},
              duration_minutes = 90, exam_flavor = 'tn_thpt', updated_at = ${now}
          WHERE id = ${itemId}
        `,
      );
      const shareLinkId = dbAll<{ share_link_id: number | null }>(
        db,
        sql`SELECT share_link_id FROM course_exam_items WHERE id = ${itemId} LIMIT 1`,
      )[0]?.share_link_id;
      if (shareLinkId && tableExists(db, "exam_share_links")) {
        try {
          dbRun(
            db,
            sql`
              UPDATE exam_share_links
              SET enabled = 1, required_course_id = ${courseId},
                  formula_gate_mode = 'recommended', duration_minutes = 90
              WHERE id = ${shareLinkId}
            `,
          );
        } catch {}
      }
    };
    assign(unit.original, "original");
    if (unit.twin) assign(unit.twin, "twin");
  });

  return {
    courseId,
    matched: rows.length,
    linkedOriginal,
    linkedTwin,
    skippedExisting: keptByExamId.size,
    removedNonDdgvt,
  };
}

/**
 * Kiểm tra quyền mở link đề thuộc Gói Đề trả phí (chống chia sẻ lậu link /e/:token ra nhóm ngoài).
 */
export function assertStudentCanAccessProtectedShareLink(
  db: unknown,
  opts: { linkId: number; studentId: number | null; isOwnerOrTeacher: boolean },
): void {
  if (opts.isOwnerOrTeacher) return;
  if (!tableExists(db, "exam_share_links")) return;
  const row = dbAll<{ required_course_id: number | null }>(
    db,
    sql`SELECT required_course_id FROM exam_share_links WHERE id = ${opts.linkId} LIMIT 1`,
  )[0];
  if (!row || !row.required_course_id) return;
  if (!opts.studentId) {
    throw new Error("Đề thực chiến này thuộc Gói luyện đề trả phí — em hãy đăng nhập bằng tài khoản đã mở gói để vào làm bài nhé.");
  }
  const enr = dbAll<{ id: number }>(
    db,
    sql`SELECT id FROM course_enrollments WHERE student_id = ${opts.studentId} AND course_id = ${row.required_course_id} LIMIT 1`,
  )[0];
  if (!enr && !hasActiveTripwireAccessToCourse(db, opts.studentId, row.required_course_id)) {
    throw new Error("Tài khoản của em chưa mở Gói luyện đề chứa bài thi này. Hãy mở khóa gói trên Mặt tiền để làm trọn bộ nhé.");
  }
}

// ===== 7. Công cụ Admin Nhân Bản Đề Song Sinh (Đổi Số 1-1) =====
export interface SourceQuestionForSwap {
  sourceBankQuestionId: number;
  position: number;
  grade: string;
  lesson: string;
  questionType: "multiple_choice" | "true_false" | "short_answer" | "essay";
  level: number;
  promptTex: string;
  sharedStemTex: string;
  options: string[];
  answerTex: string;
  explanationTex: string;
  casioSkillCodesJson: string;
}

export interface SwappedQuestionDraft {
  sourceBankQuestionId: number;
  position: number;
  promptTex: string;
  sharedStemTex: string;
  options: string[];
  answerTex: string;
  explanationTex: string;
}

export function groupQuestionsBySharedStem(
  questions: SourceQuestionForSwap[],
): SourceQuestionForSwap[][] {
  const clusters: SourceQuestionForSwap[][] = [];
  for (const q of questions) {
    const stem = q.sharedStemTex.trim();
    const prev = clusters[clusters.length - 1];
    if (stem && prev && prev[0]?.sharedStemTex.trim() === stem) {
      prev.push(q);
    } else {
      clusters.push([q]);
    }
  }
  return clusters;
}

export function validateSwappedQuestionDraft(
  src: SourceQuestionForSwap,
  draft: SwappedQuestionDraft,
  examFlavor: ExamFlavor = "tn_thpt",
): { ok: boolean; issue: string | null } {
  if (!draft.promptTex.trim()) return { ok: false, issue: "Đề bài đổi số bị rỗng." };
  if (src.questionType === "multiple_choice") {
    if (draft.options.length !== 4 || draft.options.some((o) => !o.trim())) {
      return { ok: false, issue: "Câu trắc nghiệm đổi số phải có đủ 4 lựa chọn không rỗng." };
    }
    const uniq = new Set(draft.options.map((o) => o.trim()));
    if (uniq.size < 4) {
      return { ok: false, issue: "Các phương án nhiễu của câu đổi số bị trùng nhau." };
    }
    if (!["A", "B", "C", "D"].includes(draft.answerTex.trim().toUpperCase())) {
      return { ok: false, issue: "Đáp án trắc nghiệm phải là A, B, C hoặc D." };
    }
  } else if (src.questionType === "true_false") {
    if (draft.options.length !== 4) {
      return { ok: false, issue: "Câu Đúng/Sai phải có đủ 4 mệnh đề a, b, c, d." };
    }
  } else if (src.questionType === "short_answer") {
    const ans = draft.answerTex.trim();
    if (!ans) return { ok: false, issue: "Câu trả lời ngắn thiếu đáp án." };
    const maxLen = examFlavor === "sat_math" ? 6 : 4;
    if (ans.length > maxLen) {
      return { ok: false, issue: `Đáp án trả lời ngắn "${ans}" dài quá ${maxLen} ô ký tự.` };
    }
  }
  return { ok: true, issue: null };
}

export function persistClonedNumberSwapExam(
  db: unknown,
  opts: {
    sourceExamTitle: string;
    grade: string;
    durationMinutes: number;
    targetTitle?: string;
    examFlavor?: ExamFlavor;
    sources: SourceQuestionForSwap[];
    swapped: SwappedQuestionDraft[];
    autoLinkCourseId?: number;
    slotNumber?: number;
    approveImmediately?: boolean;
    nowMs?: number;
  },
): {
  newGeneratedExamId: number;
  questionCount: number;
  warningCount: number;
  linkedSlotItemId: number | null;
} {
  ensureCommercialShowroomSchema(db);
  const now = opts.nowMs ?? Date.now();
  const statusVal = opts.approveImmediately ? "approved" : "draft";
  const swapByPos = new Map(opts.swapped.map((s) => [s.position, s]));

  const newTitle = (opts.targetTitle ?? "").trim() || `${opts.sourceExamTitle} (Đề Song Sinh Đổi Số)`;
  dbRun(
    db,
    sql`
      INSERT INTO generated_exams (
        matrix_id, title, grade, duration_minutes, version_code, published,
        owner_id, lineage_kind, practice_lesson, created_at
      ) VALUES (
        NULL, ${newTitle}, ${opts.grade || "Lớp 12"}, ${opts.durationMinutes || 90}, 'TWIN', ${opts.approveImmediately ? 1 : 0},
        0, 'root', '', ${now}
      )
    `,
  );
  const newExamId = dbAll<{ id: number }>(db, sql`SELECT last_insert_rowid() AS id`)[0]?.id ?? 0;

  let warningCount = 0;
  for (const src of opts.sources) {
    const draft = swapByPos.get(src.position);
    if (!draft) throw new Error(`Thiếu dữ liệu câu đổi số tại vị trí câu ${src.position}.`);
    const check = validateSwappedQuestionDraft(src, draft, opts.examFlavor ?? "tn_thpt");
    if (!check.ok) warningCount += 1;

    dbRun(
      db,
      sql`
        INSERT INTO bank_questions (
          grade, lesson, question_type, level, prompt_tex, options_json,
          answer_tex, explanation_tex, tags, status, visibility,
          shared_stem_tex, has_casio_guide, casio_skill_codes,
          owner_id, parent_question_id, created_at, updated_at
        ) VALUES (
          ${src.grade}, ${src.lesson}, ${src.questionType}, ${src.level},
          ${draft.promptTex}, ${JSON.stringify(draft.options)},
          ${draft.answerTex.trim()}, ${draft.explanationTex},
          ${check.issue ? `twin_swap,can_kiem_tra:${check.issue}` : "twin_swap"},
          ${statusVal}, 'private',
          ${draft.sharedStemTex || ""}, 0, ${src.casioSkillCodesJson || "[]"},
          0, ${src.sourceBankQuestionId}, ${now}, ${now}
        )
      `,
    );
    const newBankQId = dbAll<{ id: number }>(db, sql`SELECT last_insert_rowid() AS id`)[0]?.id ?? 0;

    dbRun(
      db,
      sql`
        INSERT INTO generated_exam_questions (exam_id, bank_question_id, position, option_order_json)
        VALUES (${newExamId}, ${newBankQId}, ${src.position}, '[0,1,2,3]')
      `,
    );
  }

  let linkedSlotItemId: number | null = null;
  if (opts.autoLinkCourseId && opts.slotNumber) {
    const linked = linkExamToCoursePackSlot(db, {
      courseId: opts.autoLinkCourseId,
      slotNumber: opts.slotNumber,
      variantRole: "twin",
      sourceKind: "generated",
      examId: newExamId,
      durationMinutes: opts.durationMinutes,
      examFlavor: opts.examFlavor,
      nowMs: now,
    });
    linkedSlotItemId = linked.slotItemId;
  }

  return {
    newGeneratedExamId: newExamId,
    questionCount: opts.sources.length,
    warningCount,
    linkedSlotItemId,
  };
}

// ===== 8. SEO Google Tự động (/robots.txt & /sitemap.xml) =====
export function buildDynamicRobotsTxt(origin: string): string {
  const base = origin.replace(/\/+$/, "");
  return [
    "User-agent: *",
    "Allow: /",
    "Allow: /bang-gia",
    "Allow: /luyen-bam-may",
    "Allow: /chinh-sach/",
    "Allow: /s/",
    "Disallow: /owner/",
    "Disallow: /actions",
    "Disallow: /api/",
    "Disallow: /sepay-webhook",
    "Disallow: /sepay-pg-ipn",
    "Disallow: /thanh-toan/",
    "Disallow: /casio-proxy/",
    `Sitemap: ${base}/sitemap.xml`,
    "",
  ].join("\n");
}

export function buildDynamicSitemapXml(db: unknown, origin: string): string {
  ensureCommercialShowroomSchema(db);
  const base = origin.replace(/\/+$/, "");
  const urls: string[] = [
    `${base}/`,
    `${base}/bang-gia`,
    `${base}/luyen-bam-may`,
    `${base}/chinh-sach/bao-mat-du-lieu`,
    `${base}/chinh-sach/dieu-khoan-giao-dich`,
    `${base}/chinh-sach/thanh-toan`,
    `${base}/chinh-sach/hoan-tien-huy-goi`,
  ];

  if (tableExists(db, "casio_skills")) {
    const skills = dbAll<{ code: string }>(
      db,
      sql`SELECT code FROM casio_skills WHERE access_tier IN ('storefront', 'free_member') ORDER BY id ASC LIMIT 100`,
    );
    for (const sk of skills) {
      urls.push(`${base}/s/casio/${encodeURIComponent(sk.code)}`);
    }
  }
  if (tableExists(db, "library_exams")) {
    const exams = dbAll<{ id: number }>(
      db,
      sql`SELECT id FROM library_exams WHERE visibility = 'public' AND status = 'published' ORDER BY id DESC LIMIT 200`,
    );
    for (const ex of exams) {
      urls.push(`${base}/s/exam/${ex.id}`);
    }
  }

  const escXml = (u: string) =>
    u.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls.map((u) => `  <url><loc>${escXml(u)}</loc></url>`).join("\n") +
    `\n</urlset>\n`
  );
}

function safeParseStringArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.map((x) => String(x ?? ""));
  } catch {}
  return [];
}

/** Bỏ nhãn A./B) có sẵn trong options để preview không hiện lặp "A. A." (V3.2). */
export function stripDuplicateOptionLabels(options: string[]): string[] {
  return options.map((opt, idx) => {
    const letter = String.fromCharCode(65 + idx);
    return String(opt ?? "").replace(new RegExp(`^\\s*${letter}\\s*[.)]\\s*`, "i"), "");
  });
}


// ============================================================================
// PHỄU THU HÚT HỌC SINH 2K9: ĐĂNG KÝ NHẬN EMAIL NHẮC LỊCH MỞ CỔNG THI 2027
// ============================================================================

export type ExamAlertTrackKey = "vact" | "hsca" | "sat" | "tot_nghiep";

export const EXAM_ALERT_TRACK_CATALOG: Record<
  ExamAlertTrackKey,
  {
    key: ExamAlertTrackKey;
    title: string;
    shortLabel: string;
    scheduleSummary: string;
    portalUrl: string;
    portalLabel: string;
  }
> = {
  vact: {
    key: "vact",
    title: "ĐGNL ĐHQG TP.HCM (V-ACT 2027 — Đợt 1 & Đợt 2)",
    shortLabel: "V-ACT ĐHQG-HCM",
    scheduleSummary:
      "Đợt 1 mở đăng ký 22/01–12/02/2027 (thi 28/03/2027); Đợt 2 mở đăng ký 12/04–22/04/2027 (thi 23/05/2027)",
    portalUrl: "https://thinangluc.vnuhcm.edu.vn",
    portalLabel: "Cổng đăng ký V-ACT (ĐHQG-HCM)",
  },
  hsca: {
    key: "hsca",
    title: "ĐGNL Chuyên biệt ĐH Sư phạm TP.HCM (H-SCA 2027)",
    shortLabel: "H-SCA ĐHSP TP.HCM",
    scheduleSummary:
      "Bắn thông báo ngay trong ngày ĐHSP TP.HCM công bố lịch mở cổng chính thức các đợt dự kiến tháng 4–5/2027",
    portalUrl: "https://dgnl.hcmue.edu.vn",
    portalLabel: "Cổng H-SCA (ĐHSP TP.HCM)",
  },
  sat: {
    key: "sat",
    title: "Digital SAT 2027 (College Board — Đợt Xuân & Hè)",
    shortLabel: "Digital SAT 2027",
    scheduleSummary:
      "Đợt 06/03/2027 (hạn ĐK chuẩn 19/02/2027), Đợt 01/05/2027 (hạn 16/04/2027) và Đợt 05/06/2027 (hạn 21/05/2027)",
    portalUrl: "https://satsuite.collegeboard.org/sat/dates-deadlines",
    portalLabel: "Cổng đăng ký SAT (College Board)",
  },
  tot_nghiep: {
    key: "tot_nghiep",
    title: "Kỳ thi Tốt nghiệp THPT 2027 (11–12/06/2027 dự kiến)",
    shortLabel: "Tốt nghiệp THPT 2027",
    scheduleSummary:
      "Nhắc mở cổng đăng ký trực tuyến trên Hệ thống Quản lý thi Bộ GD&ĐT (dự kiến cuối T4 – đầu T5/2027) & trước ngày thi 7 ngày",
    portalUrl: "https://thisinh.thitotnghiepthpt.edu.vn",
    portalLabel: "Cổng đăng ký dự thi Bộ GD&ĐT",
  },
};

const VALID_ALERT_KEYS: ExamAlertTrackKey[] = ["vact", "hsca", "sat", "tot_nghiep"];

function examAlertHmacSecret(): string {
  return (
    process.env.EXAM_ALERT_HMAC_SECRET ||
    process.env.SOLUTION_STREAM_SECRET ||
    process.env.OWNER_SESSION_SECRET ||
    "hocgihocdi-exam-alert-hmac-2027"
  );
}

export function buildExamAlertUnsubscribeToken(email: string): string {
  const clean = normalizeEmailAddr(email);
  return createHmac("sha256", examAlertHmacSecret())
    .update(`unsub:${clean}`)
    .digest("hex")
    .slice(0, 32);
}

export function buildExamAlertUnsubscribeUrl(email: string, origin = "https://hocgihocdi.online"): string {
  const clean = normalizeEmailAddr(email);
  const base = origin.replace(/\/+$/, "");
  const token = buildExamAlertUnsubscribeToken(clean);
  return `${base}/api/exam-alerts/unsubscribe?email=${encodeURIComponent(clean)}&token=${encodeURIComponent(token)}`;
}

export async function subscribeExamRegistrationAlert(
  db: unknown,
  opts: {
    email: string;
    studentName?: string;
    grade?: string;
    examKeys: string[];
    personalDataConsent: boolean;
    sourceTag?: string;
    origin?: string;
    nowMs?: number;
  },
): Promise<{
  ok: true;
  subscriberId: number;
  isNew: boolean;
  subscribedExams: ExamAlertTrackKey[];
  totalActiveSubscribers: number;
}> {
  ensureCommercialShowroomSchema(db);
  if (!opts.personalDataConsent) {
    throw new Error(
      "Em cần tích ô đồng ý nhận email nhắc lịch theo Chính sách bảo vệ dữ liệu cá nhân trước khi đăng ký.",
    );
  }
  const cleanEmail = normalizeEmailAddr(opts.email);
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error("Vui lòng nhập địa chỉ email hợp lệ (ví dụ: minhkhoi2k9@gmail.com).");
  }
  const normalizedKeys = Array.from(
    new Set(
      (opts.examKeys || []).filter((k): k is ExamAlertTrackKey =>
        VALID_ALERT_KEYS.includes(k as ExamAlertTrackKey),
      ),
    ),
  );
  if (normalizedKeys.length === 0) {
    throw new Error("Vui lòng chọn ít nhất 1 kỳ thi muốn nhận email nhắc lịch mở cổng.");
  }

  const nowMs = opts.nowMs ?? Date.now();
  const cleanName = (opts.studentName ?? "").trim().slice(0, 120);
  const cleanGrade = (opts.grade ?? "12_2k9").trim().slice(0, 40) || "12_2k9";
  const cleanSource = (opts.sourceTag ?? "exam_countdown_2k9").trim().slice(0, 60);
  const unsubToken = buildExamAlertUnsubscribeToken(cleanEmail);
  const keysJson = JSON.stringify(normalizedKeys);

  const existing = dbAll<{
    id: number;
    exam_keys_json: string;
    status: string;
    welcome_sent_at: number | null;
  }>(
    db,
    sql`SELECT id, exam_keys_json, status, welcome_sent_at FROM exam_alert_subscribers WHERE email = ${cleanEmail} LIMIT 1`,
  )[0];

  let subscriberId = 0;
  const isNew = !existing;
  const tracksChanged =
    !existing || existing.status !== "active" || existing.exam_keys_json !== keysJson;

  if (!existing) {
    dbRun(
      db,
      sql`
        INSERT INTO exam_alert_subscribers (
          email, student_name, grade, exam_keys_json, consent_accepted, consent_at,
          status, source_tag, unsubscribe_token, welcome_sent_at, created_at, updated_at
        ) VALUES (
          ${cleanEmail}, ${cleanName}, ${cleanGrade}, ${keysJson}, 1, ${nowMs},
          'active', ${cleanSource}, ${unsubToken}, ${nowMs}, ${nowMs}, ${nowMs}
        )
      `,
    );
    const inserted = dbAll<{ id: number }>(
      db,
      sql`SELECT id FROM exam_alert_subscribers WHERE email = ${cleanEmail} LIMIT 1`,
    )[0];
    subscriberId = inserted?.id ?? 0;
  } else {
    subscriberId = existing.id;
    dbRun(
      db,
      sql`
        UPDATE exam_alert_subscribers
        SET student_name = CASE WHEN ${cleanName} <> '' THEN ${cleanName} ELSE student_name END,
            grade = ${cleanGrade},
            exam_keys_json = ${keysJson},
            consent_accepted = 1,
            consent_at = ${nowMs},
            status = 'active',
            unsubscribe_token = ${unsubToken},
            updated_at = ${nowMs}
        WHERE id = ${existing.id}
      `,
    );
  }

  if (tracksChanged) {
    const origin = opts.origin || process.env.PUBLIC_SITE_URL || "https://hocgihocdi.online";
    const tracks = normalizedKeys.map((k) => {
      const cat = EXAM_ALERT_TRACK_CATALOG[k];
      return {
        key: cat.key,
        title: cat.title,
        scheduleSummary: cat.scheduleSummary,
        portalUrl: cat.portalUrl,
      };
    });
    await sendExamAlertWelcomeEmail({
      email: cleanEmail,
      studentName: cleanName,
      tracks,
      unsubscribeUrl: buildExamAlertUnsubscribeUrl(cleanEmail, origin),
      siteOrigin: origin,
    }).catch(() => undefined);

    dbRun(
      db,
      sql`UPDATE exam_alert_subscribers SET welcome_sent_at = ${nowMs} WHERE id = ${subscriberId}`,
    );
  }

  const countRow = dbAll<{ c: number }>(
    db,
    sql`SELECT COUNT(*) AS c FROM exam_alert_subscribers WHERE status = 'active'`,
  )[0];

  return {
    ok: true,
    subscriberId,
    isNew,
    subscribedExams: normalizedKeys,
    totalActiveSubscribers: Number(countRow?.c ?? 1),
  };
}

export function unsubscribeExamAlertByToken(
  db: unknown,
  opts: { email: string; token: string; nowMs?: number },
): { ok: boolean; message: string } {
  ensureCommercialShowroomSchema(db);
  const cleanEmail = normalizeEmailAddr(opts.email);
  if (!cleanEmail || !opts.token) {
    return { ok: false, message: "Liên kết hủy đăng ký không hợp lệ." };
  }
  const expected = buildExamAlertUnsubscribeToken(cleanEmail);
  if (opts.token.trim() !== expected) {
    return { ok: false, message: "Mã xác thực hủy đăng ký không khớp." };
  }
  const nowMs = opts.nowMs ?? Date.now();
  dbRun(
    db,
    sql`
      UPDATE exam_alert_subscribers
      SET status = 'unsubscribed', updated_at = ${nowMs}
      WHERE email = ${cleanEmail}
    `,
  );
  return {
    ok: true,
    message: `Đã hủy nhận email nhắc lịch thi cho địa chỉ ${cleanEmail}. Em có thể bật lại bất cứ lúc nào trên hocgihocdi.online.`,
  };
}

export interface ExamRegistrationMilestoneDef {
  milestoneKey: string;
  dateIso: string; // YYYY-MM-DD (giờ Việt Nam)
  examKey: ExamAlertTrackKey;
  headline: string;
  bodyText: string;
}

export const EXAM_REGISTRATION_ALERT_MILESTONES: ExamRegistrationMilestoneDef[] = [
  {
    milestoneKey: "vact1_2027_open_minus_3d",
    dateIso: "2027-01-19",
    examKey: "vact",
    headline: "Còn 3 ngày mở cổng đăng ký ĐGNL ĐHQG-HCM (V-ACT 2027 — Đợt 1)",
    bodyText:
      "Cổng đăng ký V-ACT Đợt 1 sẽ chính thức mở từ ngày 22/01/2027 đến 12/02/2027 (ngày thi 28/03/2027). Em chuẩn bị sẵn ảnh thẻ, CCCD và email cá nhân để đăng ký sớm nhé!",
  },
  {
    milestoneKey: "vact1_2027_open_day",
    dateIso: "2027-01-22",
    examKey: "vact",
    headline: "HÔM NAY mở cổng đăng ký V-ACT 2027 — Đợt 1 (ĐHQG TP.HCM)",
    bodyText:
      "Cổng thinangluc.vnuhcm.edu.vn đã mở nhận đăng ký Đợt 1 (tới 12/02/2027). Lưu ý sau khi chọn địa điểm thi, em nhớ hoàn tất bước đóng lệ phí 360.000đ và kiểm tra trạng thái Đã thanh toán!",
  },
  {
    milestoneKey: "vact1_2027_close_minus_2d",
    dateIso: "2027-02-10",
    examKey: "vact",
    headline: "Còn 48 giờ khóa cổng đăng ký & đóng lệ phí V-ACT 2027 — Đợt 1",
    bodyText:
      "Hạn chót đăng ký V-ACT Đợt 1 là ngày 12/02/2027. Em đăng nhập lại cổng ĐHQG-HCM kiểm tra chắc chắn hồ sơ đã ở trạng thái hoàn tất thanh toán nhé!",
  },
  {
    milestoneKey: "sat_mar_2027_close_minus_3d",
    dateIso: "2027-02-16",
    examKey: "sat",
    headline: "Còn 3 ngày hết hạn đăng ký chuẩn Digital SAT đợt 06/03/2027",
    bodyText:
      "Hạn đăng ký chuẩn (không mất phí đăng ký muộn) cho kỳ thi Digital SAT ngày 06/03/2027 sẽ đóng vào ngày 19/02/2027 trên cổng College Board.",
  },
  {
    milestoneKey: "sat_mar_2027_close_day",
    dateIso: "2027-02-19",
    examKey: "sat",
    headline: "Hôm nay hạn chót đăng ký chuẩn Digital SAT đợt 06/03/2027",
    bodyText:
      "Hôm nay (19/02/2027) là hạn cuối đăng ký chuẩn kỳ thi Digital SAT ngày 06/03/2027 trước khi chuyển sang khung phí đăng ký muộn.",
  },
  {
    milestoneKey: "vact2_2027_open_minus_3d",
    dateIso: "2027-04-09",
    examKey: "vact",
    headline: "Còn 3 ngày mở cổng đăng ký V-ACT 2027 — Đợt 2 (ĐHQG TP.HCM)",
    bodyText:
      "Đợt 2 V-ACT 2027 mở đăng ký từ 12/04 đến 22/04/2027 (thi ngày 23/05/2027) — cơ hội vàng để cải thiện điểm số xét tuyển đại học!",
  },
  {
    milestoneKey: "vact2_2027_open_day",
    dateIso: "2027-04-12",
    examKey: "vact",
    headline: "HÔM NAY mở cổng đăng ký V-ACT 2027 — Đợt 2 (12/04–22/04/2027)",
    bodyText:
      "Cổng đăng ký V-ACT Đợt 2 đã mở trên thinangluc.vnuhcm.edu.vn và chỉ kéo dài 11 ngày (tới 22/04/2027). Em vào hoàn tất hồ sơ sớm nhé!",
  },
  {
    milestoneKey: "sat_may_2027_close_minus_3d",
    dateIso: "2027-04-13",
    examKey: "sat",
    headline: "Còn 3 ngày hết hạn đăng ký chuẩn Digital SAT đợt 01/05/2027",
    bodyText:
      "Hạn đăng ký chuẩn cho kỳ thi Digital SAT ngày 01/05/2027 là ngày 16/04/2027 trên College Board.",
  },
  {
    milestoneKey: "vact2_2027_close_minus_2d",
    dateIso: "2027-04-20",
    examKey: "vact",
    headline: "Còn 48 giờ khóa cổng đăng ký V-ACT 2027 — Đợt 2",
    bodyText:
      "Cổng đăng ký V-ACT Đợt 2 sẽ đóng vào ngày 22/04/2027. Em kiểm tra lại biên lai đóng lệ phí trên hệ thống ĐHQG-HCM nhé!",
  },
  {
    milestoneKey: "sat_jun_2027_close_minus_3d",
    dateIso: "2027-05-18",
    examKey: "sat",
    headline: "Còn 3 ngày hết hạn đăng ký chuẩn Digital SAT đợt 05/06/2027",
    bodyText:
      "Hạn đăng ký chuẩn cho kỳ thi Digital SAT ngày 05/06/2027 đóng vào ngày 21/05/2027.",
  },
  {
    milestoneKey: "tot_nghiep_2027_exam_minus_7d",
    dateIso: "2027-06-04",
    examKey: "tot_nghiep",
    headline: "Còn 7 ngày tới Kỳ thi Tốt nghiệp THPT 2027 (11–12/06/2027 dự kiến)",
    bodyText:
      "Chỉ còn 1 tuần nước rút trước kỳ thi Tốt nghiệp THPT 2027! Em kiểm tra lại Giấy báo dự thi trên thisinh.thitotnghiepthpt.edu.vn và rà lại các câu chốt điểm nhé.",
  },
];

function vietnamDateIso(nowMs: number): string {
  const vn = new Date(nowMs + 7 * 3600 * 1000);
  const y = vn.getUTCFullYear();
  const m = String(vn.getUTCMonth() + 1).padStart(2, "0");
  const d = String(vn.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export async function processDueExamRegistrationAlerts(
  db: unknown,
  opts?: { targetDateIso?: string; origin?: string; nowMs?: number },
): Promise<{ checkedDateIso: string; sentCount: number; matchedMilestones: string[] }> {
  ensureCommercialShowroomSchema(db);
  const nowMs = opts?.nowMs ?? Date.now();
  const dateIso = opts?.targetDateIso || vietnamDateIso(nowMs);
  const dueMilestones = EXAM_REGISTRATION_ALERT_MILESTONES.filter((m) => m.dateIso === dateIso);
  if (dueMilestones.length === 0) {
    return { checkedDateIso: dateIso, sentCount: 0, matchedMilestones: [] };
  }

  const origin = opts?.origin || process.env.PUBLIC_SITE_URL || "https://hocgihocdi.online";
  const activeSubs = dbAll<{
    id: number;
    email: string;
    student_name: string;
    exam_keys_json: string;
  }>(
    db,
    sql`SELECT id, email, student_name, exam_keys_json FROM exam_alert_subscribers WHERE status = 'active'`,
  );

  let sentCount = 0;
  for (const ms of dueMilestones) {
    const cat = EXAM_ALERT_TRACK_CATALOG[ms.examKey];
    for (const sub of activeSubs) {
      const keys = safeParseStringArray(sub.exam_keys_json);
      if (!keys.includes(ms.examKey)) continue;
      const already = dbAll<{ id: number }>(
        db,
        sql`SELECT id FROM exam_alert_dispatch_logs WHERE subscriber_id = ${sub.id} AND milestone_key = ${ms.milestoneKey} LIMIT 1`,
      )[0];
      if (already) continue;

      dbRun(
        db,
        sql`INSERT OR IGNORE INTO exam_alert_dispatch_logs (subscriber_id, milestone_key, sent_at) VALUES (${sub.id}, ${ms.milestoneKey}, ${nowMs})`,
      );
      await sendExamAlertMilestoneEmail({
        email: sub.email,
        studentName: sub.student_name,
        examTitle: cat.title,
        headline: ms.headline,
        bodyText: ms.bodyText,
        portalUrl: cat.portalUrl,
        portalLabel: cat.portalLabel,
        unsubscribeUrl: buildExamAlertUnsubscribeUrl(sub.email, origin),
        siteOrigin: origin,
      }).catch(() => undefined);
      sentCount += 1;
    }
  }

  return {
    checkedDateIso: dateIso,
    sentCount,
    matchedMilestones: dueMilestones.map((m) => m.milestoneKey),
  };
}

export async function broadcastExamAlertAdmin(
  db: unknown,
  opts: {
    examKey: ExamAlertTrackKey;
    milestoneKey: string;
    headline: string;
    bodyText: string;
    portalUrl?: string;
    origin?: string;
    nowMs?: number;
  },
): Promise<{ ok: true; sentCount: number; milestoneKey: string }> {
  ensureCommercialShowroomSchema(db);
  const nowMs = opts.nowMs ?? Date.now();
  const origin = opts.origin || process.env.PUBLIC_SITE_URL || "https://hocgihocdi.online";
  const cat = EXAM_ALERT_TRACK_CATALOG[opts.examKey];
  const cleanMilestone =
    opts.milestoneKey.trim().replace(/[^a-zA-Z0-9_-]/g, "_") ||
    `manual_${opts.examKey}_${nowMs}`;

  const activeSubs = dbAll<{
    id: number;
    email: string;
    student_name: string;
    exam_keys_json: string;
  }>(
    db,
    sql`SELECT id, email, student_name, exam_keys_json FROM exam_alert_subscribers WHERE status = 'active'`,
  );

  let sentCount = 0;
  for (const sub of activeSubs) {
    const keys = safeParseStringArray(sub.exam_keys_json);
    if (!keys.includes(opts.examKey)) continue;
    const already = dbAll<{ id: number }>(
      db,
      sql`SELECT id FROM exam_alert_dispatch_logs WHERE subscriber_id = ${sub.id} AND milestone_key = ${cleanMilestone} LIMIT 1`,
    )[0];
    if (already) continue;

    dbRun(
      db,
      sql`INSERT OR IGNORE INTO exam_alert_dispatch_logs (subscriber_id, milestone_key, sent_at) VALUES (${sub.id}, ${cleanMilestone}, ${nowMs})`,
    );
    await sendExamAlertMilestoneEmail({
      email: sub.email,
      studentName: sub.student_name,
      examTitle: cat.title,
      headline: opts.headline.trim(),
      bodyText: opts.bodyText.trim(),
      portalUrl: (opts.portalUrl ?? "").trim() || cat.portalUrl,
      portalLabel: cat.portalLabel,
      unsubscribeUrl: buildExamAlertUnsubscribeUrl(sub.email, origin),
      siteOrigin: origin,
    }).catch(() => undefined);
    sentCount += 1;
  }

  return { ok: true, sentCount, milestoneKey: cleanMilestone };
}

export function getExamAlertSubscribersOverviewAdmin(db: unknown): {
  totalActive: number;
  totalUnsubscribed: number;
  totalConvertedPaid: number;
  byExam: Record<ExamAlertTrackKey, number>;
  recentSubscribers: Array<{
    id: number;
    email: string;
    studentName: string;
    grade: string;
    examKeys: string[];
    status: string;
    convertedOrderCode: string | null;
    createdAt: number;
  }>;
  csvContent: string;
} {
  ensureCommercialShowroomSchema(db);
  const rows = dbAll<{
    id: number;
    email: string;
    student_name: string;
    grade: string;
    exam_keys_json: string;
    status: string;
    converted_order_code: string | null;
    created_at: number;
  }>(
    db,
    sql`SELECT id, email, student_name, grade, exam_keys_json, status, converted_order_code, created_at FROM exam_alert_subscribers ORDER BY created_at DESC LIMIT 2000`,
  );

  let totalActive = 0;
  let totalUnsubscribed = 0;
  let totalConvertedPaid = 0;
  const byExam: Record<ExamAlertTrackKey, number> = {
    vact: 0,
    hsca: 0,
    sat: 0,
    tot_nghiep: 0,
  };

  for (const r of rows) {
    if (r.converted_order_code) totalConvertedPaid += 1;
    if (r.status === "active") {
      totalActive += 1;
      const keys = safeParseStringArray(r.exam_keys_json);
      for (const k of VALID_ALERT_KEYS) {
        if (keys.includes(k)) byExam[k] += 1;
      }
    } else {
      totalUnsubscribed += 1;
    }
  }

  const escCsv = (val: string) => `"${String(val ?? "").replace(/"/g, '""')}"`;
  const csvLines = [
    ["Email", "Ho_Ten", "Khoi_Lop", "Ky_Thi_Dang_Ky_Nhac", "Trang_Thai", "Ma_Don_Chuyen_Doi", "Ngay_Dang_Ky"].join(","),
    ...rows.map((r) =>
      [
        escCsv(r.email),
        escCsv(r.student_name),
        escCsv(r.grade),
        escCsv(safeParseStringArray(r.exam_keys_json).join("|")),
        escCsv(r.status),
        escCsv(r.converted_order_code ?? ""),
        escCsv(new Date(r.created_at).toISOString()),
      ].join(","),
    ),
  ];

  return {
    totalActive,
    totalUnsubscribed,
    totalConvertedPaid,
    byExam,
    recentSubscribers: rows.slice(0, 50).map((r) => ({
      id: r.id,
      email: r.email,
      studentName: r.student_name,
      grade: r.grade,
      examKeys: safeParseStringArray(r.exam_keys_json),
      status: r.status,
      convertedOrderCode: r.converted_order_code,
      createdAt: r.created_at,
    })),
    csvContent: "\uFEFF" + csvLines.join("\n"),
  };
}

export function exchangeMagicClassroomEntryV51(
  db: unknown,
  opts: {
    orderCode: string;
    email?: string | null;
    courseId?: number | null;
    exp?: number | null;
    sig?: string | null;
    currentSessionToken?: string | null;
    deviceHint?: string | null;
    nowMs?: number;
  },
): {
  ok: boolean;
  autoLoggedIn: boolean;
  requiresLogin: boolean;
  sessionToken: string | null;
  studentName: string;
  studentEmail: string;
  hasPassword: boolean;
  courseId: number;
  courseTitle: string;
  orderCode: string;
  classCode: string;
  message: string;
} {
  ensureCommercialShowroomSchema(db);
  const now = opts.nowMs ?? Date.now();
  const cleanOrderCode = String(opts.orderCode ?? "").trim().toUpperCase();
  if (!cleanOrderCode || !tableExists(db, "orders")) {
    throw new Error("Không tìm thấy mã đơn mở khóa.");
  }

  const ord = dbAll<{
    id: number;
    course_id: number;
    bundle_id: number | null;
    status: string;
    learner_name: string;
    learner_email: string;
  }>(
    db,
    sql`SELECT id, course_id, bundle_id, status, learner_name, learner_email FROM orders WHERE order_code = ${cleanOrderCode} LIMIT 1`,
  )[0];
  if (!ord || ord.status !== "paid") {
    throw new Error("Đơn hàng chưa ở trạng thái đã thanh toán.");
  }

  const cleanEmail = normalizeEmailAddr(ord.learner_email);
  const courseId = Number(ord.course_id || opts.courseId || 0);
  const courseRow = courseId > 0 && tableExists(db, "courses")
    ? dbAll<{ title: string; class_code?: string | null }>(
        db,
        sql`SELECT title, class_code FROM courses WHERE id = ${courseId} LIMIT 1`,
      )[0]
    : null;
  const courseTitle = String(courseRow?.title ?? `Khóa học #${courseId}`);
  const classCode = String(courseRow?.class_code ?? "").trim().toUpperCase();

  const stu = tableExists(db, "students")
    ? dbAll<{ id: number; name: string; email: string; password_hash: string | null }>(
        db,
        sql`SELECT id, name, email, password_hash FROM students WHERE lower(email) = ${cleanEmail} LIMIT 1`,
      )[0]
    : null;
  if (!stu) {
    throw new Error("Chưa tìm thấy hồ sơ học sinh tương ứng với email đơn hàng.");
  }

  const hasPassword = Boolean(stu.password_hash && String(stu.password_hash).trim());

  // 1. Nếu trình duyệt đã đăng nhập đúng tài khoản này -> giữ nguyên phiên & đưa thẳng vào Sảnh Trên lớp
  const curTok = String(opts.currentSessionToken ?? "").trim();
  if (curTok && tableExists(db, "student_sessions")) {
    try {
      const curHash = sha256HexSync(curTok);
      const matched = dbAll<{ id: number }>(
        db,
        sql`SELECT rowid AS id FROM student_sessions WHERE student_id = ${stu.id} AND token_hash = ${curHash} AND expires_at > ${now} LIMIT 1`,
      )[0];
      if (matched) {
        return {
          ok: true,
          autoLoggedIn: true,
          requiresLogin: false,
          sessionToken: curTok,
          studentName: stu.name || ord.learner_name || "Học sinh",
          studentEmail: cleanEmail,
          hasPassword,
          courseId,
          courseTitle,
          orderCode: cleanOrderCode,
          classCode,
          message: `Chào mừng ${stu.name || ord.learner_name}! Gói "${courseTitle}" đã sẵn sàng trong mục Trên lớp.`,
        };
      }
    } catch {}
  }

  // 2. Kiểm tra chữ ký Magic Link từ Email biên lai
  const hasValidMagicSig = Boolean(
    opts.sig &&
      opts.exp &&
      verifyMagicClassroomEntryV51({
        orderCode: cleanOrderCode,
        email: cleanEmail,
        courseId: Number(opts.courseId ?? courseId),
        exp: Number(opts.exp),
        sig: String(opts.sig),
        nowMs: now,
      }),
  );

  // Nếu tài khoản Gmail mới mua lần đầu CHƯA ĐẶT MẬT KHẨU và có chữ ký Magic Link hợp lệ từ Email:
  // Tự động đăng nhập ngay và đưa vào Sảnh Trên lớp kèm ô gợi ý tạo mật khẩu 1 chạm!
  if (hasValidMagicSig && !hasPassword && tableExists(db, "student_sessions")) {
    const activeSessions = dbAll<{ id: number }>(
      db,
      sql`SELECT rowid AS id FROM student_sessions WHERE student_id = ${stu.id} AND expires_at > ${now} ORDER BY created_at DESC`,
    );
    if (activeSessions.length >= 2) {
      for (const old of activeSessions.slice(1)) {
        dbRun(db, sql`DELETE FROM student_sessions WHERE rowid = ${old.id}`);
      }
    }
    const rawSession = randomBytes(32).toString("hex");
    const tokenHash = sha256HexSync(rawSession);
    const expiresAt = now + 30 * 86_400_000;
    let stuEpoch = 1;
    try {
      const epRow = dbAll<{ session_epoch?: number | null }>(
        db,
        sql`SELECT session_epoch FROM students WHERE id = ${stu.id} LIMIT 1`,
      )[0];
      if (epRow && Number(epRow.session_epoch) > 0) stuEpoch = Number(epRow.session_epoch);
    } catch {}
    const sessCols = new Set(
      dbAll<{ name: string }>(db, sql.raw("PRAGMA table_info(student_sessions)")).map((r) => r.name),
    );
    if (sessCols.has("token") && !sessCols.has("id")) {
      dbRun(
        db,
        sql`
          INSERT INTO student_sessions (token, student_id, token_hash, expires_at, created_at, device_hint, last_seen_at)
          VALUES (${rawSession}, ${stu.id}, ${tokenHash}, ${expiresAt}, ${now}, ${String(opts.deviceHint ?? "magic_email").slice(0, 120)}, ${now})
        `,
      );
    } else if (sessCols.has("session_epoch")) {
      dbRun(
        db,
        sql`
          INSERT INTO student_sessions (student_id, token_hash, expires_at, created_at, device_hint, last_seen_at, session_epoch)
          VALUES (${stu.id}, ${tokenHash}, ${expiresAt}, ${now}, ${String(opts.deviceHint ?? "magic_email").slice(0, 120)}, ${now}, ${stuEpoch})
        `,
      );
    } else {
      dbRun(
        db,
        sql`
          INSERT INTO student_sessions (student_id, token_hash, expires_at, created_at, device_hint, last_seen_at)
          VALUES (${stu.id}, ${tokenHash}, ${expiresAt}, ${now}, ${String(opts.deviceHint ?? "magic_email").slice(0, 120)}, ${now})
        `,
      );
    }
    return {
      ok: true,
      autoLoggedIn: true,
      requiresLogin: false,
      sessionToken: rawSession,
      studentName: stu.name || ord.learner_name || "Học sinh",
      studentEmail: cleanEmail,
      hasPassword: false,
      courseId,
      courseTitle,
      orderCode: cleanOrderCode,
      classCode,
      message: `Đã tự động đăng nhập tài khoản ${cleanEmail}. Em có thể tạo mật khẩu riêng ngay bên dưới để dùng cho lần sau!`,
    };
  }

  // 3. Nếu Gmail đã có mật khẩu từ trước (hoặc bấm từ link cũ chưa ký HMAC trên thiết bị lạ):
  // Đưa về cổng đăng nhập Sảnh Trên lớp đã điền sẵn Gmail để học sinh nhập mật khẩu hoặc nhận mã 6 số
  return {
    ok: true,
    autoLoggedIn: false,
    requiresLogin: true,
    sessionToken: null,
    studentName: stu.name || ord.learner_name || "Học sinh",
    studentEmail: cleanEmail,
    hasPassword,
    courseId,
    courseTitle,
    orderCode: cleanOrderCode,
    classCode,
    message: hasPassword
      ? `Gói "${courseTitle}" đã kích hoạt cho ${cleanEmail}. Vì tài khoản của em đã có mật khẩu bảo vệ, hãy nhập mật khẩu (hoặc nhận mã 6 số qua email) để vào Sảnh Trên lớp!`
      : `Gói "${courseTitle}" đã kích hoạt cho ${cleanEmail}. Hãy bấm "Gửi mã 6 số qua email" để xác nhận thiết bị và đặt mật khẩu lần đầu!`,
  };
}

