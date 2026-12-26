// Quản lý lượt trộn đề (credits), chống tạo tài khoản ảo nhận Free, thanh toán tự động VietQR / SePay
// và cấu hình toàn quyền cho Admin (Owner).
// Tự động khởi tạo bảng SQLite (CREATE TABLE IF NOT EXISTS) trên app.db hoặc :memory: test DB mà không cần chạy SQL tay.

import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import {
  buildSepayPgCheckout,
  loadSepayPgConfig,
  saveSepayPgConfigToFile,
  toSepayPgPublicStatus,
  type SepayPgCheckoutData,
  type SepayPgConfig,
  type SepayPgEnv,
  type SepayPgPublicStatus,
} from "./sepay";
import { buildVietQrPayload, ORDER_CODE_ALPHABET } from "./vietqr";
import { getComplianceIfInitialized } from "./complianceService";

export interface ShuffleCreditPackage {
  id: string;
  label: string;
  credits: number;
  amountVnd: number;
}

export interface ShuffleBillingSettings {
  billingEnabled: boolean;
  sepayAutoEnabled: boolean;
  courseSalesEnabled: boolean;
  freeCreditsOnSignup: number;
  freeMaxVersions: number;
  paidMaxVersions: number;
  maxFreeAccountsPerIp30d: number;
  packages: ShuffleCreditPackage[];
}

export interface SepayWebhookLogItem {
  id: number;
  sepayTransactionId: string;
  receivedAt: number;
  status: string;
  note: string;
}

export interface TeacherShuffleWallet {
  teacherId: number;
  credits: number;
  totalPurchased: number;
  freeGrantClaimed: boolean;
}

export interface ShuffleCreditOrderRow {
  id: number;
  orderCode: string;
  teacherId: number;
  teacherEmail: string;
  packageId: string;
  credits: number;
  amountVnd: number;
  receivedVnd: number;
  status: "pending" | "paid" | "expired";
  paidVia: string | null;
  sepayTxId: string | null;
  expiresAt: number;
  paidAt: number | null;
  createdAt: number;
}

export const DEFAULT_SHUFFLE_PACKAGES: ShuffleCreditPackage[] = [
  { id: "pack10", label: "Gói Cơ bản (10 lượt)", credits: 10, amountVnd: 10_000 },
  { id: "pack30", label: "Gói Học kỳ (30 lượt)", credits: 30, amountVnd: 25_000 },
  { id: "pack80", label: "Gói Cả năm (80 lượt)", credits: 80, amountVnd: 50_000 },
];

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  "10minutemail.com",
  "10minutemail.net",
  "20minutemail.com",
  "dispostable.com",
  "emailondeck.com",
  "fakeinbox.com",
  "getairmail.com",
  "getnada.com",
  "guerrillamail.biz",
  "guerrillamail.com",
  "guerrillamail.de",
  "guerrillamail.info",
  "guerrillamail.net",
  "guerrillamail.org",
  "harakirimail.com",
  "inboxbear.com",
  "jetable.org",
  "mailcatch.com",
  "maildrop.cc",
  "mailesia.com",
  "mailinator.com",
  "mailinator.net",
  "mailnesia.com",
  "mailnull.com",
  "mintemail.com",
  "mohmal.com",
  "mytemp.email",
  "nada.email",
  "sharklasers.com",
  "spam4.me",
  "spamgourmet.com",
  "temp-mail.io",
  "temp-mail.org",
  "tempail.com",
  "tempmail.com",
  "tempmail.dev",
  "tempmail.net",
  "tempmail.plus",
  "tempmailo.com",
  "throwawaymail.com",
  "tmpmail.net",
  "tmpmail.org",
  "trashmail.com",
  "trashmail.net",
  "yopmail.com",
  "yopmail.fr",
  "yopmail.net",
]);

const initializedDbs = new WeakSet<object>();

type AnyDrizzleDb = {
  run: (query: ReturnType<typeof sql>) => unknown;
  all?: <T = Record<string, unknown>>(query: ReturnType<typeof sql>) => T[];
  get?: <T = Record<string, unknown>>(query: ReturnType<typeof sql>) => T | undefined;
};

function dbAll<T = Record<string, unknown>>(db: unknown, query: ReturnType<typeof sql>): T[] {
  const d = db as AnyDrizzleDb;
  if (typeof d.all === "function") {
    return d.all<T>(query) ?? [];
  }
  return [];
}

export function ensureShuffleSchema(db: unknown): void {
  if (!db || typeof db !== "object") return;
  if (initializedDbs.has(db)) return;
  const d = db as AnyDrizzleDb;

  d.run(sql`
    CREATE TABLE IF NOT EXISTS shuffle_billing_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      billing_enabled INTEGER NOT NULL DEFAULT 1,
      sepay_auto_enabled INTEGER NOT NULL DEFAULT 1,
      course_sales_enabled INTEGER NOT NULL DEFAULT 1,
      free_credits_on_signup INTEGER NOT NULL DEFAULT 3,
      free_max_versions INTEGER NOT NULL DEFAULT 4,
      paid_max_versions INTEGER NOT NULL DEFAULT 50,
      max_free_accounts_per_ip_30d INTEGER NOT NULL DEFAULT 2,
      packages_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    )
  `);

  d.run(sql`
    CREATE TABLE IF NOT EXISTS teacher_shuffle_wallets (
      teacher_id INTEGER PRIMARY KEY,
      credits INTEGER NOT NULL DEFAULT 0,
      total_purchased INTEGER NOT NULL DEFAULT 0,
      free_grant_claimed INTEGER NOT NULL DEFAULT 0,
      initial_free_grant_applied INTEGER NOT NULL DEFAULT 0,
      canonical_email TEXT NOT NULL DEFAULT '',
      updated_at INTEGER NOT NULL
    )
  `);
  try {
    d.run(sql`ALTER TABLE teacher_shuffle_wallets ADD COLUMN initial_free_grant_applied INTEGER NOT NULL DEFAULT 0`);
  } catch {}

  d.run(sql`
    CREATE TABLE IF NOT EXISTS shuffle_free_grants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      canonical_email TEXT NOT NULL UNIQUE,
      teacher_id INTEGER NOT NULL,
      ip_hash TEXT NOT NULL DEFAULT '',
      device_fp TEXT NOT NULL DEFAULT '',
      credits_granted INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    )
  `);

  d.run(sql`
    CREATE TABLE IF NOT EXISTS shuffle_unlocked_jobs (
      job_key TEXT PRIMARY KEY,
      teacher_id INTEGER NOT NULL,
      unlocked_at INTEGER NOT NULL
    )
  `);

  d.run(sql`
    CREATE TABLE IF NOT EXISTS shuffle_credit_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_code TEXT NOT NULL UNIQUE,
      teacher_id INTEGER NOT NULL,
      teacher_email TEXT NOT NULL,
      package_id TEXT NOT NULL,
      credits INTEGER NOT NULL,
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

  try {
    d.run(sql`ALTER TABLE shuffle_billing_settings ADD COLUMN sepay_auto_enabled INTEGER NOT NULL DEFAULT 1`);
  } catch {}
  try {
    d.run(sql`ALTER TABLE shuffle_billing_settings ADD COLUMN course_sales_enabled INTEGER NOT NULL DEFAULT 1`);
  } catch {}
  try {
    d.run(sql`ALTER TABLE shuffle_billing_settings ADD COLUMN sepay_pg_env TEXT NOT NULL DEFAULT ''`);
  } catch {}
  try {
    d.run(sql`ALTER TABLE shuffle_billing_settings ADD COLUMN sepay_merchant_id TEXT NOT NULL DEFAULT ''`);
  } catch {}
  try {
    d.run(sql`ALTER TABLE shuffle_billing_settings ADD COLUMN sepay_secret_key TEXT NOT NULL DEFAULT ''`);
  } catch {}

  const now = Date.now();
  const defaultPkgs = JSON.stringify(DEFAULT_SHUFFLE_PACKAGES);
  d.run(sql`
    INSERT OR IGNORE INTO shuffle_billing_settings (
      id, billing_enabled, sepay_auto_enabled, course_sales_enabled, free_credits_on_signup, free_max_versions, paid_max_versions, max_free_accounts_per_ip_30d, packages_json, updated_at
    ) VALUES (1, 1, 1, 1, 3, 4, 50, 2, ${defaultPkgs}, ${now})
  `);

  initializedDbs.add(db);
}

export function canonicalEmailForFreeGrant(rawEmail: string): string {
  const clean = rawEmail.trim().toLowerCase();
  const atIdx = clean.lastIndexOf("@");
  if (atIdx <= 0) return clean;
  let local = clean.slice(0, atIdx);
  let domain = clean.slice(atIdx + 1);
  if (domain === "googlemail.com") domain = "gmail.com";
  if (domain === "gmail.com") {
    const plusIdx = local.indexOf("+");
    if (plusIdx >= 0) local = local.slice(0, plusIdx);
    local = local.replace(/\./g, "");
  } else {
    const plusIdx = local.indexOf("+");
    if (plusIdx >= 0) local = local.slice(0, plusIdx);
  }
  return `${local}@${domain}`;
}

export function isDisposableEmailDomain(rawEmail: string): boolean {
  const clean = rawEmail.trim().toLowerCase();
  const atIdx = clean.lastIndexOf("@");
  if (atIdx < 0) return true;
  const domain = clean.slice(atIdx + 1);
  if (!domain || !domain.includes(".")) return true;
  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) return true;
  for (const blocked of DISPOSABLE_EMAIL_DOMAINS) {
    if (domain.endsWith(`.${blocked}`)) return true;
  }
  return false;
}

export function getShuffleBillingSettings(db: unknown): ShuffleBillingSettings {
  ensureShuffleSchema(db);
  const rows = dbAll<{
    billing_enabled: number;
    sepay_auto_enabled?: number;
    course_sales_enabled?: number;
    free_credits_on_signup: number;
    free_max_versions: number;
    paid_max_versions: number;
    max_free_accounts_per_ip_30d: number;
    packages_json: string;
  }>(db, sql`SELECT * FROM shuffle_billing_settings WHERE id = 1 LIMIT 1`);
  const row = rows[0];
  if (!row) {
    return {
      billingEnabled: true,
      sepayAutoEnabled: true,
      courseSalesEnabled: true,
      freeCreditsOnSignup: 3,
      freeMaxVersions: 4,
      paidMaxVersions: 50,
      maxFreeAccountsPerIp30d: 2,
      packages: DEFAULT_SHUFFLE_PACKAGES,
    };
  }
  let packages = DEFAULT_SHUFFLE_PACKAGES;
  try {
    const parsed = JSON.parse(row.packages_json);
    if (Array.isArray(parsed) && parsed.length > 0) {
      packages = parsed
        .map((p: any, idx: number) => ({
          id: typeof p?.id === "string" && p.id.trim() ? p.id.trim() : `pack_${idx + 1}`,
          label: typeof p?.label === "string" && p.label.trim() ? p.label.trim() : `${Number(p?.credits) || 10} lượt`,
          credits: Math.max(1, Math.floor(Number(p?.credits) || 10)),
          amountVnd: Math.max(2000, Math.floor(Number(p?.amountVnd) || 10_000)),
        }))
        .slice(0, 6);
    }
  } catch {
    packages = DEFAULT_SHUFFLE_PACKAGES;
  }
  return {
    billingEnabled: Boolean(row.billing_enabled),
    sepayAutoEnabled: row.sepay_auto_enabled === undefined ? true : Boolean(row.sepay_auto_enabled),
    courseSalesEnabled: row.course_sales_enabled === undefined ? true : Boolean(row.course_sales_enabled),
    freeCreditsOnSignup: Math.max(0, row.free_credits_on_signup),
    freeMaxVersions: Math.max(1, row.free_max_versions),
    paidMaxVersions: Math.max(1, row.paid_max_versions),
    maxFreeAccountsPerIp30d: Math.max(1, row.max_free_accounts_per_ip_30d),
    packages,
  };
}

export function updateShuffleBillingSettings(
  db: unknown,
  patch: Partial<ShuffleBillingSettings>,
): ShuffleBillingSettings {
  const cur = getShuffleBillingSettings(db);
  const next: ShuffleBillingSettings = {
    billingEnabled: patch.billingEnabled !== undefined ? Boolean(patch.billingEnabled) : cur.billingEnabled,
    sepayAutoEnabled: patch.sepayAutoEnabled !== undefined ? Boolean(patch.sepayAutoEnabled) : cur.sepayAutoEnabled,
    courseSalesEnabled: patch.courseSalesEnabled !== undefined ? Boolean(patch.courseSalesEnabled) : cur.courseSalesEnabled,
    freeCreditsOnSignup:
      patch.freeCreditsOnSignup !== undefined
        ? Math.max(0, Math.min(200, Math.floor(patch.freeCreditsOnSignup)))
        : cur.freeCreditsOnSignup,
    freeMaxVersions:
      patch.freeMaxVersions !== undefined ? Math.max(1, Math.min(50, Math.floor(patch.freeMaxVersions))) : cur.freeMaxVersions,
    paidMaxVersions:
      patch.paidMaxVersions !== undefined ? Math.max(1, Math.min(50, Math.floor(patch.paidMaxVersions))) : cur.paidMaxVersions,
    maxFreeAccountsPerIp30d:
      patch.maxFreeAccountsPerIp30d !== undefined
        ? Math.max(1, Math.min(50, Math.floor(patch.maxFreeAccountsPerIp30d)))
        : cur.maxFreeAccountsPerIp30d,
    packages:
      patch.packages && patch.packages.length > 0
        ? patch.packages.map((p, i) => ({
            id: p.id.trim() || `pack_${i + 1}`,
            label: p.label.trim() || `${p.credits} lượt`,
            credits: Math.max(1, Math.floor(p.credits)),
            amountVnd: Math.max(2000, Math.floor(p.amountVnd)),
          }))
        : cur.packages,
  };

  const d = db as AnyDrizzleDb;
  const now = Date.now();
  d.run(sql`
    UPDATE shuffle_billing_settings
    SET billing_enabled = ${next.billingEnabled ? 1 : 0},
        sepay_auto_enabled = ${next.sepayAutoEnabled ? 1 : 0},
        course_sales_enabled = ${next.courseSalesEnabled ? 1 : 0},
        free_credits_on_signup = ${next.freeCreditsOnSignup},
        free_max_versions = ${next.freeMaxVersions},
        paid_max_versions = ${next.paidMaxVersions},
        max_free_accounts_per_ip_30d = ${next.maxFreeAccountsPerIp30d},
        packages_json = ${JSON.stringify(next.packages)},
        updated_at = ${now}
    WHERE id = 1
  `);
  return next;
}

export function getEffectiveSepayPgConfig(db: unknown): SepayPgConfig {
  ensureShuffleSchema(db);
  let row: { sepay_pg_env?: string; sepay_merchant_id?: string; sepay_secret_key?: string } | undefined;
  try {
    row = dbAll<{
      sepay_pg_env?: string;
      sepay_merchant_id?: string;
      sepay_secret_key?: string;
    }>(db, sql`SELECT sepay_pg_env, sepay_merchant_id, sepay_secret_key FROM shuffle_billing_settings WHERE id = 1 LIMIT 1`)[0];
  } catch {
    row = undefined;
  }
  return loadSepayPgConfig({
    env: row?.sepay_pg_env ?? "",
    merchantId: row?.sepay_merchant_id ?? "",
    secretKey: row?.sepay_secret_key ?? "",
  });
}

export function getEffectiveSepayPgPublicStatus(db: unknown): SepayPgPublicStatus {
  return toSepayPgPublicStatus(getEffectiveSepayPgConfig(db));
}

export function updateSepayPgConfig(
  db: unknown,
  patch: { env?: SepayPgEnv; merchantId?: string; secretKey?: string },
): SepayPgPublicStatus {
  ensureShuffleSchema(db);
  const cur = getEffectiveSepayPgConfig(db);
  const nextEnv: SepayPgEnv = "production"; // V3.4: Admin chi con Production
  const nextMerchantId = patch.merchantId !== undefined ? patch.merchantId.trim() : cur.merchantId;
  // Chỉ cập nhật secretKey khi Admin nhập giá trị mới khác rỗng (tránh ghi đè bằng chuỗi ẩn/rỗng)
  const nextSecretKey =
    patch.secretKey !== undefined && patch.secretKey.trim() && !patch.secretKey.includes("••••")
      ? patch.secretKey.trim()
      : cur.secretKey;

  const d = db as AnyDrizzleDb;
  const now = Date.now();
  d.run(sql`
    UPDATE shuffle_billing_settings
    SET sepay_pg_env = ${nextEnv},
        sepay_merchant_id = ${nextMerchantId},
        sepay_secret_key = ${nextSecretKey},
        updated_at = ${now}
    WHERE id = 1
  `);
  saveSepayPgConfigToFile({
    env: nextEnv,
    merchantId: nextMerchantId,
    secretKey: nextSecretKey,
  });
  return getEffectiveSepayPgPublicStatus(db);
}

export function getOrInitTeacherShuffleWallet(
  db: unknown,
  opts: { teacherId: number; email: string; ipHash?: string; deviceFp?: string },
): TeacherShuffleWallet & { grantNote?: string } {
  ensureShuffleSchema(db);
  const d = db as AnyDrizzleDb;
  const existing = dbAll<{
    teacher_id: number;
    credits: number;
    total_purchased: number;
    free_grant_claimed: number;
    initial_free_grant_applied?: number;
  }>(db, sql`SELECT * FROM teacher_shuffle_wallets WHERE teacher_id = ${opts.teacherId} LIMIT 1`)[0];

  if (existing) {
    // GV-05: Nếu ví đã khởi tạo từ lúc chưa duyệt email (credits = 0, free_grant_claimed = 0, initial_free_grant_applied = 0),
    // cấp bù idempotent đúng 1 lần duy nhất khi freeCreditsOnSignup > 0 và email hợp lệ.
    const settingsExisting = getShuffleBillingSettings(db);
    const alreadyApplied = Boolean(existing.free_grant_claimed) || Boolean(existing.initial_free_grant_applied);
    if (
      !alreadyApplied &&
      existing.credits === 0 &&
      existing.total_purchased === 0 &&
      settingsExisting.freeCreditsOnSignup > 0 &&
      opts.email &&
      !isDisposableEmailDomain(opts.email)
    ) {
      const canonicalExisting = canonicalEmailForFreeGrant(opts.email);
      const dupGrant = dbAll<{ id: number }>(
        db,
        sql`SELECT id FROM shuffle_free_grants WHERE canonical_email = ${canonicalExisting} LIMIT 1`,
      )[0];
      if (!dupGrant) {
        const nowExisting = Date.now();
        const grantCnt = settingsExisting.freeCreditsOnSignup;
        d.run(sql`
          INSERT OR IGNORE INTO shuffle_free_grants (canonical_email, teacher_id, ip_hash, device_fp, credits_granted, created_at)
          VALUES (${canonicalExisting}, ${opts.teacherId}, ${(opts.ipHash ?? "").trim()}, ${(opts.deviceFp ?? "").trim()}, ${grantCnt}, ${nowExisting})
        `);
        d.run(sql`
          UPDATE teacher_shuffle_wallets
             SET credits = credits + ${grantCnt},
                 free_grant_claimed = 1,
                 initial_free_grant_applied = 1,
                 canonical_email = ${canonicalExisting},
                 updated_at = ${nowExisting}
           WHERE teacher_id = ${opts.teacherId}
             AND COALESCE(free_grant_claimed, 0) = 0
             AND COALESCE(initial_free_grant_applied, 0) = 0
        `);
        return {
          teacherId: existing.teacher_id,
          credits: existing.credits + grantCnt,
          totalPurchased: existing.total_purchased,
          freeGrantClaimed: true,
        };
      }
    }
    return {
      teacherId: existing.teacher_id,
      credits: existing.credits,
      totalPurchased: existing.total_purchased,
      freeGrantClaimed: Boolean(existing.free_grant_claimed),
    };
  }

  const settings = getShuffleBillingSettings(db);
  const canonical = canonicalEmailForFreeGrant(opts.email);
  const now = Date.now();
  const ipHash = (opts.ipHash ?? "").trim();
  const deviceFp = (opts.deviceFp ?? "").trim();

  let granted = settings.freeCreditsOnSignup;
  let grantNote = "";

  if (granted > 0) {
    if (isDisposableEmailDomain(opts.email)) {
      granted = 0;
      grantNote = "Tên miền email tạm thời không thuộc diện nhận gói dùng thử miễn phí.";
    } else {
      const dupEmail = dbAll<{ id: number }>(
        db,
        sql`SELECT id FROM shuffle_free_grants WHERE canonical_email = ${canonical} LIMIT 1`,
      )[0];
      if (dupEmail) {
        granted = 0;
        grantNote = "Hộp thư gốc này đã nhận gói dùng thử miễn phí trước đó.";
      } else if (ipHash || deviceFp) {
        const windowStart = now - 30 * 24 * 3600 * 1000;
        const recentSameSource = dbAll<{ cnt: number }>(
          db,
          sql`
            SELECT COUNT(*) as cnt FROM shuffle_free_grants
            WHERE created_at >= ${windowStart}
              AND (
                (${ipHash !== ""} AND ip_hash = ${ipHash})
                OR (${deviceFp !== ""} AND device_fp = ${deviceFp})
              )
          `,
        )[0];
        if (Number(recentSameSource?.cnt ?? 0) >= settings.maxFreeAccountsPerIp30d) {
          granted = 0;
          grantNote = "Thiết bị/mạng này đã đạt giới hạn nhận gói dùng thử miễn phí trong 30 ngày.";
        }
      }
    }
  }

  if (granted > 0) {
    d.run(sql`
      INSERT OR IGNORE INTO shuffle_free_grants (canonical_email, teacher_id, ip_hash, device_fp, credits_granted, created_at)
      VALUES (${canonical}, ${opts.teacherId}, ${ipHash}, ${deviceFp}, ${granted}, ${now})
    `);
  }

  d.run(sql`
    INSERT OR IGNORE INTO teacher_shuffle_wallets (teacher_id, credits, total_purchased, free_grant_claimed, initial_free_grant_applied, canonical_email, updated_at)
    VALUES (${opts.teacherId}, ${granted}, 0, ${granted > 0 ? 1 : 0}, 1, ${canonical}, ${now})
  `);

  return {
    teacherId: opts.teacherId,
    credits: granted,
    totalPurchased: 0,
    freeGrantClaimed: granted > 0,
    grantNote: grantNote || undefined,
  };
}

export function isShuffleJobUnlocked(
  db: unknown,
  opts: { isOwner: boolean; teacherId: number; jobKey: string },
): boolean {
  ensureShuffleSchema(db);
  if (opts.isOwner) return true;
  const compliance = getComplianceIfInitialized(db);
  if (compliance && (compliance.commerceMode !== "live" || !compliance.enableTeacherPlanSales)) return true;
  const settings = getShuffleBillingSettings(db);
  if (!settings.billingEnabled) return true;
  const row = dbAll<{ job_key: string }>(
    db,
    sql`SELECT job_key FROM shuffle_unlocked_jobs WHERE job_key = ${opts.jobKey} AND teacher_id = ${opts.teacherId} LIMIT 1`,
  )[0];
  return Boolean(row);
}

export function unlockShuffleJobForDownload(
  db: unknown,
  opts: { isOwner: boolean; teacherId: number; email: string; jobKey: string },
): { unlocked: boolean; needPayment: boolean; creditsRemaining: number; charged: number } {
  ensureShuffleSchema(db);
  const compliance = getComplianceIfInitialized(db);
  if (compliance && (compliance.commerceMode !== "live" || !compliance.enableTeacherPlanSales)) {
    return { unlocked: true, needPayment: false, creditsRemaining: 999_999, charged: 0 };
  }
  const settings = getShuffleBillingSettings(db);
  if (opts.isOwner || !settings.billingEnabled) {
    return { unlocked: true, needPayment: false, creditsRemaining: 999_999, charged: 0 };
  }

  const wallet = getOrInitTeacherShuffleWallet(db, { teacherId: opts.teacherId, email: opts.email });
  const already = dbAll<{ job_key: string }>(
    db,
    sql`SELECT job_key FROM shuffle_unlocked_jobs WHERE job_key = ${opts.jobKey} LIMIT 1`,
  )[0];
  if (already) {
    return { unlocked: true, needPayment: false, creditsRemaining: wallet.credits, charged: 0 };
  }

  if (wallet.credits <= 0) {
    return { unlocked: false, needPayment: true, creditsRemaining: 0, charged: 0 };
  }

  const d = db as AnyDrizzleDb;
  const now = Date.now();
  d.run(sql`
    UPDATE teacher_shuffle_wallets
    SET credits = credits - 1, updated_at = ${now}
    WHERE teacher_id = ${opts.teacherId} AND credits > 0
  `);
  d.run(sql`
    INSERT OR IGNORE INTO shuffle_unlocked_jobs (job_key, teacher_id, unlocked_at)
    VALUES (${opts.jobKey}, ${opts.teacherId}, ${now})
  `);

  const after = getOrInitTeacherShuffleWallet(db, { teacherId: opts.teacherId, email: opts.email });
  return { unlocked: true, needPayment: false, creditsRemaining: after.credits, charged: 1 };
}

function generateShuffleOrderCode(db: unknown): string {
  for (let attempt = 0; attempt < 15; attempt++) {
    const bytes = randomBytes(10);
    let suffix = "";
    for (let i = 0; i < 10; i++) {
      const b = bytes[i] ?? 0;
      suffix += ORDER_CODE_ALPHABET[b % ORDER_CODE_ALPHABET.length] ?? "A";
    }
    const candidate = `HT${suffix}`;
    const inShuffle = dbAll<{ id: number }>(
      db,
      sql`SELECT id FROM shuffle_credit_orders WHERE order_code = ${candidate} LIMIT 1`,
    )[0];
    let inCourseOrders = false;
    const hasOrdersTable = Boolean(
      dbAll<{ name: string }>(
        db,
        sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'orders' LIMIT 1`,
      )[0],
    );
    if (hasOrdersTable) {
      inCourseOrders = Boolean(
        dbAll<{ id: number }>(db, sql`SELECT id FROM orders WHERE order_code = ${candidate} LIMIT 1`)[0],
      );
    }
    let inStudentPlusOrders = false;
    const hasStudentPlusOrdersTable = Boolean(
      dbAll<{ name: string }>(
        db,
        sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'student_plus_orders' LIMIT 1`,
      )[0],
    );
    if (hasStudentPlusOrdersTable) {
      inStudentPlusOrders = Boolean(
        dbAll<{ id: number }>(
          db,
          sql`SELECT id FROM student_plus_orders WHERE order_code = ${candidate} LIMIT 1`,
        )[0],
      );
    }
    if (!inShuffle && !inCourseOrders && !inStudentPlusOrders) return candidate;
  }
  throw new Error("Không tạo được mã đơn nạp lượt duy nhất, vui lòng thử lại.");
}

export function createShuffleCreditOrder(
  db: unknown,
  opts: {
    teacherId: number;
    teacherEmail: string;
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
  ensureShuffleSchema(db);
  const settings = getShuffleBillingSettings(db);
  const pkg = settings.packages.find((p) => p.id === opts.packageId) ?? settings.packages[0];
  if (!pkg) throw new Error("Chưa có gói nạp lượt hợp lệ.");

  const orderCode = generateShuffleOrderCode(db);
  const now = Date.now();
  const expiresAt = now + 24 * 3600 * 1000;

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
  const sepayPgCheckout: SepayPgCheckoutData | null =
    pgCfg.configured && opts.origin
      ? buildSepayPgCheckout({
          config: pgCfg,
          orderCode,
          amountVnd: pkg.amountVnd,
          description: `Thanh toan don hang ${orderCode}`,
          origin: opts.origin,
          returnQueryPrefix: "/?tron-de=1",
        })
      : null;

  const d = db as AnyDrizzleDb;
  d.run(sql`
    INSERT INTO shuffle_credit_orders (
      order_code, teacher_id, teacher_email, package_id, credits, amount_vnd, received_vnd, status, expires_at, created_at
    ) VALUES (
      ${orderCode}, ${opts.teacherId}, ${opts.teacherEmail}, ${pkg.id}, ${pkg.credits}, ${pkg.amountVnd}, 0, 'pending', ${expiresAt}, ${now}
    )
  `);

  return {
    orderCode,
    packageId: pkg.id,
    packageLabel: pkg.label,
    credits: pkg.credits,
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

export function getShuffleOrderStatus(
  db: unknown,
  opts: { orderCode: string; teacherId?: number; isOwner?: boolean },
): { found: boolean; status?: string; credits?: number; amountVnd?: number; paidAt?: number | null; walletCredits?: number } {
  ensureShuffleSchema(db);
  const row = dbAll<{
    order_code: string;
    teacher_id: number;
    teacher_email: string;
    credits: number;
    amount_vnd: number;
    status: string;
    paid_at: number | null;
  }>(db, sql`SELECT * FROM shuffle_credit_orders WHERE order_code = ${opts.orderCode} LIMIT 1`)[0];
  if (!row) return { found: false };
  if (!opts.isOwner && opts.teacherId !== undefined && row.teacher_id !== opts.teacherId) {
    return { found: false };
  }
  const wallet = getOrInitTeacherShuffleWallet(db, { teacherId: row.teacher_id, email: row.teacher_email });
  return {
    found: true,
    status: row.status,
    credits: row.credits,
    amountVnd: row.amount_vnd,
    paidAt: row.paid_at,
    walletCredits: wallet.credits,
  };
}

function digitsOnlyAccount(acc: string): string {
  return acc.replace(/\D/g, "");
}

export function tryFulfillSepayShuffleOrder(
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
  ensureShuffleSchema(db);
  const row = dbAll<{
    id: number;
    order_code: string;
    teacher_id: number;
    teacher_email: string;
    credits: number;
    amount_vnd: number;
    received_vnd: number;
    status: string;
    expires_at: number;
  }>(db, sql`SELECT * FROM shuffle_credit_orders WHERE order_code = ${opts.orderCode} LIMIT 1`)[0];

  if (!row) return { matched: false };

  if (row.status === "paid") {
    return {
      matched: true,
      logStatus: "duplicate",
      message: "duplicate",
      note: `Đơn trộn đề ${row.order_code} đã thanh toán trước đó.`,
    };
  }
  if (row.expires_at <= Date.now()) {
    return {
      matched: true,
      logStatus: "expired",
      message: "expired",
      note: `Đơn trộn đề ${row.order_code} đã hết hạn 24 giờ.`,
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
  const nextReceived = row.received_vnd + Math.max(0, Math.floor(opts.transferAmount));
  if (nextReceived < row.amount_vnd) {
    d.run(sql`
      UPDATE shuffle_credit_orders
      SET received_vnd = ${nextReceived}
      WHERE id = ${row.id}
    `);
    return {
      matched: true,
      logStatus: "underpaid",
      message: "underpaid",
      note: `Đơn trộn đề ${row.order_code}: đã nhận ${nextReceived}đ / ${row.amount_vnd}đ.`,
    };
  }

  getOrInitTeacherShuffleWallet(db, { teacherId: row.teacher_id, email: row.teacher_email });
  const now = Date.now();
  d.run(sql`
    UPDATE shuffle_credit_orders
    SET received_vnd = ${nextReceived},
        status = 'paid',
        paid_via = 'sepay',
        sepay_tx_id = ${opts.txId},
        paid_at = ${now}
    WHERE id = ${row.id}
  `);
  d.run(sql`
    UPDATE teacher_shuffle_wallets
    SET credits = credits + ${row.credits},
        total_purchased = total_purchased + ${row.credits},
        updated_at = ${now}
    WHERE teacher_id = ${row.teacher_id}
  `);

  return {
    matched: true,
    logStatus: "fulfilled",
    message: "fulfilled",
    note: `Đã cộng +${row.credits} lượt trộn đề cho đơn ${row.order_code} (${row.teacher_email}).`,
  };
}

export function tryFulfillSepayPgShuffleOrder(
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
  ensureShuffleSchema(db);
  const row = dbAll<{
    id: number;
    order_code: string;
    teacher_id: number;
    teacher_email: string;
    credits: number;
    amount_vnd: number;
    received_vnd: number;
    status: string;
    expires_at: number;
  }>(db, sql`SELECT * FROM shuffle_credit_orders WHERE order_code = ${opts.orderCode} LIMIT 1`)[0];

  if (!row) return { matched: false };

  if (row.status === "paid") {
    return {
      matched: true,
      logStatus: "duplicate",
      message: "duplicate",
      note: `Đơn trộn đề ${row.order_code} đã thanh toán trước đó (SePay PG).`,
    };
  }
  const paidVnd = Math.max(0, Math.floor(opts.paidAmountVnd));
  if (paidVnd < row.amount_vnd) {
    const d = db as AnyDrizzleDb;
    const nextReceived = Math.max(row.received_vnd, paidVnd);
    d.run(sql`
      UPDATE shuffle_credit_orders
      SET received_vnd = ${nextReceived}
      WHERE id = ${row.id} AND status != 'paid'
    `);
    return {
      matched: true,
      logStatus: "underpaid",
      message: "underpaid",
      note: `Đơn trộn đề ${row.order_code} (SePay PG): nhận ${paidVnd}đ / ${row.amount_vnd}đ.`,
    };
  }

  getOrInitTeacherShuffleWallet(db, { teacherId: row.teacher_id, email: row.teacher_email });
  const d = db as AnyDrizzleDb;
  const now = Date.now();
  const res = d.run(sql`
    UPDATE shuffle_credit_orders
    SET received_vnd = ${paidVnd},
        status = 'paid',
        paid_via = 'sepay_pg',
        sepay_tx_id = ${opts.txId},
        paid_at = ${now}
    WHERE id = ${row.id} AND status != 'paid'
  `) as { changes?: number } | undefined;

  // Chống cộng trùng lượt nếu 2 IPN chạm DB cùng lúc
  if (res && typeof res.changes === "number" && res.changes === 0) {
    return {
      matched: true,
      logStatus: "duplicate",
      message: "duplicate",
      note: `Đơn trộn đề ${row.order_code} đã được xử lý đồng thời (chống trùng).`,
    };
  }

  d.run(sql`
    UPDATE teacher_shuffle_wallets
    SET credits = credits + ${row.credits},
        total_purchased = total_purchased + ${row.credits},
        updated_at = ${now}
    WHERE teacher_id = ${row.teacher_id}
  `);

  return {
    matched: true,
    logStatus: "fulfilled",
    message: "fulfilled",
    note: `SePay PG đã cộng +${row.credits} lượt trộn đề cho đơn ${row.order_code} (${row.teacher_email}).`,
  };
}

export function adminAdjustTeacherCredits(
  db: unknown,
  opts: { teacherId: number; teacherEmail: string; delta: number },
): TeacherShuffleWallet {
  const wallet = getOrInitTeacherShuffleWallet(db, { teacherId: opts.teacherId, email: opts.teacherEmail });
  const nextCredits = Math.max(0, wallet.credits + Math.floor(opts.delta));
  const d = db as AnyDrizzleDb;
  const now = Date.now();
  d.run(sql`
    UPDATE teacher_shuffle_wallets
    SET credits = ${nextCredits},
        total_purchased = CASE WHEN ${opts.delta > 0 ? 1 : 0} = 1 THEN total_purchased + ${Math.max(0, Math.floor(opts.delta))} ELSE total_purchased END,
        updated_at = ${now}
    WHERE teacher_id = ${opts.teacherId}
  `);
  return getOrInitTeacherShuffleWallet(db, { teacherId: opts.teacherId, email: opts.teacherEmail });
}

export function adminMarkShuffleOrderPaid(
  db: unknown,
  orderCode: string,
): { ok: boolean; creditsAdded: number } {
  ensureShuffleSchema(db);
  const row = dbAll<{
    id: number;
    teacher_id: number;
    teacher_email: string;
    credits: number;
    amount_vnd: number;
    status: string;
  }>(db, sql`SELECT * FROM shuffle_credit_orders WHERE order_code = ${orderCode} LIMIT 1`)[0];
  if (!row) throw new Error("Không tìm thấy đơn nạp lượt.");
  if (row.status === "paid") return { ok: true, creditsAdded: 0 };

  getOrInitTeacherShuffleWallet(db, { teacherId: row.teacher_id, email: row.teacher_email });
  const d = db as AnyDrizzleDb;
  const now = Date.now();
  d.run(sql`
    UPDATE shuffle_credit_orders
    SET received_vnd = ${row.amount_vnd},
        status = 'paid',
        paid_via = 'manual',
        paid_at = ${now}
    WHERE id = ${row.id}
  `);
  d.run(sql`
    UPDATE teacher_shuffle_wallets
    SET credits = credits + ${row.credits},
        total_purchased = total_purchased + ${row.credits},
        updated_at = ${now}
    WHERE teacher_id = ${row.teacher_id}
  `);
  return { ok: true, creditsAdded: row.credits };
}

export function getShuffleAdminOverview(db: unknown): {
  settings: ShuffleBillingSettings;
  orders: ShuffleCreditOrderRow[];
  wallets: { teacherId: number; email: string; credits: number; totalPurchased: number }[];
  sepayLogs: SepayWebhookLogItem[];
} {
  const settings = getShuffleBillingSettings(db);
  const rawOrders = dbAll<{
    id: number;
    order_code: string;
    teacher_id: number;
    teacher_email: string;
    package_id: string;
    credits: number;
    amount_vnd: number;
    received_vnd: number;
    status: "pending" | "paid" | "expired";
    paid_via: string | null;
    sepay_tx_id: string | null;
    expires_at: number;
    paid_at: number | null;
    created_at: number;
  }>(db, sql`SELECT * FROM shuffle_credit_orders ORDER BY created_at DESC LIMIT 60`);

  const rawWallets = dbAll<{
    teacher_id: number;
    canonical_email: string;
    credits: number;
    total_purchased: number;
  }>(db, sql`SELECT * FROM teacher_shuffle_wallets ORDER BY updated_at DESC LIMIT 200`);

  let sepayLogs: SepayWebhookLogItem[] = [];
  try {
    const hasSepayLogsTable = Boolean(
      dbAll<{ name: string }>(
        db,
        sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sepay_webhook_logs' LIMIT 1`,
      )[0],
    );
    if (hasSepayLogsTable) {
      const rawLogs = dbAll<{
        id: number;
        sepay_transaction_id: string;
        received_at: number | string;
        status: string;
        note: string;
      }>(
        db,
        sql`SELECT id, sepay_transaction_id, created_at AS received_at, status, note FROM sepay_webhook_logs ORDER BY id DESC LIMIT 40`,
      );
      sepayLogs = rawLogs.map((l) => {
        const ts =
          typeof l.received_at === "number"
            ? l.received_at < 1e12
              ? l.received_at * 1000
              : l.received_at
            : Date.parse(String(l.received_at)) || Date.now();
        return {
          id: l.id,
          sepayTransactionId: l.sepay_transaction_id,
          receivedAt: ts,
          status: l.status,
          note: l.note,
        };
      });
    }
  } catch {
    sepayLogs = [];
  }

  return {
    settings,
    sepayLogs,
    orders: rawOrders.map((r) => ({
      id: r.id,
      orderCode: r.order_code,
      teacherId: r.teacher_id,
      teacherEmail: r.teacher_email,
      packageId: r.package_id,
      credits: r.credits,
      amountVnd: r.amount_vnd,
      receivedVnd: r.received_vnd,
      status: r.status,
      paidVia: r.paid_via,
      sepayTxId: r.sepay_tx_id,
      expiresAt: r.expires_at,
      paidAt: r.paid_at,
      createdAt: r.created_at,
    })),
    wallets: rawWallets.map((w) => ({
      teacherId: w.teacher_id,
      email: w.canonical_email,
      credits: w.credits,
      totalPurchased: w.total_purchased,
    })),
  };
}
