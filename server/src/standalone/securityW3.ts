/**
 * server/src/standalone/securityW3.ts — Đợt v10.5-W3 (W3-M1, W3-M2, W3-M3)
 * - W3-M1: Chống CSRF an toàn (miễn trừ SePay webhook/IPN, bảo toàn Mobile React Native không cookie + x-request-id)
 * - W3-M2: OTP 6 số HMAC-SHA256(pepper) + Argon2id qua KDF semaphore (file pepper 0600, không lộ số lượt)
 * - W3-M3: Bảng nhật ký bảo mật auth_audit_logs (expand-only CREATE TABLE IF NOT EXISTS, 0 PII rõ)
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Database } from "bun:sqlite";
import { hashClientIpW2, runWithKdfSemaphore } from "./staffAuthW2";

const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const CSRF_EXEMPT_PATHS = new Set(["/sepay-webhook", "/api/sepay/ipn", "/api/webhooks/sepay"]);
const SESSION_COOKIE_RE = /\b(?:ht-owner-session|ht-teacher-session|ht-student-session)\s*=/;
const SENSITIVE_CSRF_PREFIXES = ["/owner/", "/api/auth/", "/api/docx-shuffle/", "/api/mathtype/"];
const CLI_PAT_AUTH_RE = /^Bearer\s+hghd_pat_[A-Za-z0-9_-]{16,160}$/i;

export const UNIFORM_OTP_ERROR_MSG = "Mã xác thực chưa đúng hoặc đã hết hạn.";

// ============================================================================
// W3-M3: Bảng nhật ký bảo mật auth_audit_logs (expand-only, 0 PII rõ)
// ============================================================================

const auditedSqliteSet = new WeakSet<object>();

export function ensureAuthAuditLogsSchema(sqlite: Database | null | undefined): void {
  if (!sqlite || auditedSqliteSet.has(sqlite)) return;
  try {
    sqlite.exec(`
      CREATE TABLE IF NOT EXISTS auth_audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at_ms INTEGER NOT NULL,
        event_type TEXT NOT NULL,
        actor_role TEXT NOT NULL,
        account_key_hash TEXT NOT NULL,
        ip_hash TEXT NOT NULL,
        outcome TEXT NOT NULL,
        detail_code TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_auth_audit_logs_created ON auth_audit_logs(created_at_ms DESC);
      CREATE INDEX IF NOT EXISTS idx_auth_audit_logs_event ON auth_audit_logs(event_type, created_at_ms DESC);
    `);
    auditedSqliteSet.add(sqlite);
  } catch {
    // Bỏ qua nếu kết nối read-only hoặc DB đóng
  }
}

export function hashAccountKeyForAudit(rawAccountKey: string | null | undefined): string {
  const clean = (rawAccountKey ?? "").trim().toLowerCase();
  if (!clean) return "none";
  return createHash("sha256").update(`hghd-acct-audit-v105-w3:${clean}`).digest("hex").slice(0, 32);
}

export function recordAuthAuditLog(
  sqlite: Database | null | undefined,
  entry: {
    eventType: string;
    actorRole: string;
    accountKeyRaw?: string | null;
    accountKeyHash?: string;
    ip?: string | null;
    ipHash?: string;
    outcome: "ok" | "deny" | "rate_limited" | "error";
    detailCode: string;
    nowMs?: number;
  },
): void {
  if (!sqlite) return;
  try {
    ensureAuthAuditLogsSchema(sqlite);
    const accHash = entry.accountKeyHash ?? hashAccountKeyForAudit(entry.accountKeyRaw);
    const ipH = entry.ipHash ?? hashClientIpW2(entry.ip ?? "unknown");
    sqlite
      .query(
        `INSERT INTO auth_audit_logs (
           created_at_ms, event_type, actor_role, account_key_hash, ip_hash, outcome, detail_code
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.nowMs ?? Date.now(),
        entry.eventType.slice(0, 64),
        entry.actorRole.slice(0, 32),
        accHash.slice(0, 64),
        ipH.slice(0, 64),
        entry.outcome.slice(0, 24),
        entry.detailCode.slice(0, 80),
      );
  } catch {
    // Tuyệt đối không làm sập request chính nếu ghi audit gặp sự cố
  }
}

// ============================================================================
// W3-M1: Kiểm tra CSRF an toàn
// ============================================================================

function normalizeOriginString(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === "null") return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

export function isAllowedCsrfOriginW3(rawOriginOrReferer: string, reqUrl: URL): boolean {
  const normalized = normalizeOriginString(rawOriginOrReferer);
  if (!normalized) return false;

  const allowed = new Set<string>([
    "https://hocgihocdi.online",
    "https://www.hocgihocdi.online",
  ]);
  const envOrigin = normalizeOriginString(process.env.PUBLIC_ORIGIN ?? "");
  if (envOrigin) allowed.add(envOrigin);

  if (allowed.has(normalized)) return true;

  // Khi chạy local/test (localhost / 127.0.0.1 hoặc ngoài production): cho phép http://127.0.0.1:* và http://localhost:*
  const reqHost = reqUrl.hostname.toLowerCase();
  const isLocalOrTest =
    reqHost === "127.0.0.1" ||
    reqHost === "localhost" ||
    process.env.NODE_ENV !== "production";
  if (isLocalOrTest) {
    try {
      const parsed = new URL(normalized);
      if (
        parsed.protocol === "http:" &&
        (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost")
      ) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

export function checkCsrfProtectionW3(opts: {
  req: Request;
  url: URL;
  ip: string;
  sqlite?: Database | null;
}): Response | null {
  const method = opts.req.method.toUpperCase();
  if (!STATE_CHANGING_METHODS.has(method)) return null;

  const pathname = opts.url.pathname;
  // 1) Miễn trừ cứng SePay Webhook & IPN
  if (CSRF_EXEMPT_PATHS.has(pathname)) return null;

  const origin = (opts.req.headers.get("origin") ?? "").trim();
  const referer = (opts.req.headers.get("referer") ?? "").trim();
  const secFetchSite = (opts.req.headers.get("sec-fetch-site") ?? "").trim().toLowerCase();
  const xRequestedWith = (opts.req.headers.get("x-requested-with") ?? "").trim();
  const xRequestId = (opts.req.headers.get("x-request-id") ?? "").trim();
  const authHeader = (opts.req.headers.get("authorization") ?? "").trim();
  const contentType = (opts.req.headers.get("content-type") ?? "").trim().toLowerCase();
  const rawCookie = opts.req.headers.get("cookie") ?? "";

  const hasSessionCookie = SESSION_COOKIE_RE.test(rawCookie);
  const isSensitiveRoute = SENSITIVE_CSRF_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  const hasAjaxHeader = xRequestedWith.length > 0 || xRequestId.length > 0;
  const isCliPatRequest = !hasSessionCookie && !origin && CLI_PAT_AUTH_RE.test(authHeader);

  const deny = (code: "CSRF_ORIGIN_DENIED" | "CSRF_HEADER_REQUIRED", message: string): Response => {
    recordAuthAuditLog(opts.sqlite, {
      eventType: "csrf_blocked",
      actorRole: hasSessionCookie ? "cookie_session" : "guest",
      accountKeyRaw: pathname,
      ip: opts.ip,
      outcome: "deny",
      detailCode: code,
    });
    return new Response(JSON.stringify({ error: message, code }), {
      status: 403,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  };

  // 2) Chặn ngay mọi Cross-Site Origin hoặc Origin không nằm trong allowlist (bao gồm Origin: null)
  if (secFetchSite === "cross-site") {
    return deny("CSRF_ORIGIN_DENIED", "Yêu cầu bị từ chối do nguồn gốc (Origin) không hợp lệ.");
  }
  if (origin.length > 0) {
    if (!isAllowedCsrfOriginW3(origin, opts.url)) {
      return deny("CSRF_ORIGIN_DENIED", "Yêu cầu bị từ chối do nguồn gốc (Origin) không hợp lệ.");
    }
  } else if (referer.length > 0) {
    if (!isAllowedCsrfOriginW3(referer, opts.url)) {
      return deny("CSRF_ORIGIN_DENIED", "Yêu cầu bị từ chối do nguồn gốc (Referer) không hợp lệ.");
    }
  }

  // 3) CLI PAT dùng Authorization: Bearer hghd_pat_... (không mang cookie trình duyệt, không Origin)
  if (isCliPatRequest) return null;

  // 4) Request mang cookie phiên trình duyệt hoặc gọi /owner/*, /api/auth/*, /api/docx-shuffle/*, /api/mathtype/*
  //    Bắt buộc có Origin (hoặc Referer) hợp lệ KÈM x-requested-with hoặc x-request-id
  if (hasSessionCookie || isSensitiveRoute) {
    const hasValidOriginOrReferer =
      (origin.length > 0 && isAllowedCsrfOriginW3(origin, opts.url)) ||
      (origin.length === 0 && referer.length > 0 && isAllowedCsrfOriginW3(referer, opts.url));
    if (!hasValidOriginOrReferer || !hasAjaxHeader) {
      return deny(
        "CSRF_HEADER_REQUIRED",
        "Thiếu tiêu đề xác thực chống CSRF (Origin/Referer và X-Requested-With hoặc X-Request-Id).",
      );
    }
    return null;
  }

  // 5) Nhánh App di động React Native (hoc-toan-mobile) trên POST /actions:
  //    Không có cookie phiên, không có Origin, nhưng có content-type: application/json + x-request-id (hoặc x-requested-with)
  if (origin.length === 0 && referer.length === 0) {
    if (contentType.includes("application/json") && hasAjaxHeader) {
      return null;
    }
    // Chặn form POST trần không có Origin và không có header AJAX
    if (!hasAjaxHeader) {
      return deny(
        "CSRF_HEADER_REQUIRED",
        "Thiếu tiêu đề xác thực chống CSRF cho yêu cầu thay đổi dữ liệu.",
      );
    }
  }

  return null;
}

// ============================================================================
// W3-M2: OTP 6 số HMAC-SHA256(pepper) + Argon2id qua KDF semaphore
// ============================================================================

let cachedOtpPepper: { dir: string; secret: string } | null = null;

function resolveOtpPepperPath(standaloneDir?: string): string {
  const overrideDir = (process.env.OWNER_CONFIG_DIR ?? "").trim();
  const configDir = overrideDir
    ? overrideDir
    : join(standaloneDir || process.cwd(), "server", "config");
  return join(configDir, "otp-pepper.key");
}

export function loadOrCreateOtpPepper(standaloneDir?: string): string {
  const envSecret = (process.env.OTP_PEPPER_SECRET ?? "").trim();
  if (envSecret.length >= 16) return envSecret;

  const keyPath = resolveOtpPepperPath(standaloneDir);
  if (cachedOtpPepper && cachedOtpPepper.dir === keyPath) {
    return cachedOtpPepper.secret;
  }

  try {
    if (existsSync(keyPath)) {
      const existing = readFileSync(keyPath, "utf8").trim();
      if (existing.length >= 32) {
        cachedOtpPepper = { dir: keyPath, secret: existing };
        return existing;
      }
    }
    const dir = join(keyPath, "..");
    mkdirSync(dir, { recursive: true });
    const generated = randomBytes(32).toString("hex");
    writeFileSync(keyPath, `${generated}\n`, { encoding: "utf8", mode: 0o600 });
    try {
      chmodSync(keyPath, 0o600);
    } catch {
      // Windows không hỗ trợ chmod POSIX 0600
    }
    cachedOtpPepper = { dir: keyPath, secret: generated };
    return generated;
  } catch {
    // Fallback ephemeral trong bộ nhớ nếu filesystem read-only (test sandbox)
    const fallback = randomBytes(32).toString("hex");
    cachedOtpPepper = { dir: keyPath, secret: fallback };
    return fallback;
  }
}

export function computeOtpPreHashW3(
  pepper: string,
  audience: "student" | "teacher",
  normalizedEmail: string,
  code: string,
): string {
  return createHmac("sha256", pepper)
    .update(`${audience}:${normalizedEmail}:${code}`)
    .digest("hex");
}

export async function hashOtpCodeArgon2idW3(opts: {
  audience: "student" | "teacher";
  email: string;
  code: string;
  standaloneDir?: string;
}): Promise<string> {
  const pepper = loadOrCreateOtpPepper(opts.standaloneDir);
  const preHash = computeOtpPreHashW3(pepper, opts.audience, opts.email.trim().toLowerCase(), opts.code.trim());
  return runWithKdfSemaphore(() =>
    Bun.password.hash(preHash, {
      algorithm: "argon2id",
      memoryCost: 19456,
      timeCost: 2,
    }),
  );
}

export async function verifyOtpCodeHashW3(opts: {
  audience: "student" | "teacher";
  email: string;
  code: string;
  storedHash: string;
  standaloneDir?: string;
}): Promise<boolean> {
  const cleanEmail = opts.email.trim().toLowerCase();
  const cleanCode = opts.code.trim();
  const stored = (opts.storedHash ?? "").trim();
  if (!stored) return false;

  const pepper = loadOrCreateOtpPepper(opts.standaloneDir);
  const preHash = computeOtpPreHashW3(pepper, opts.audience, cleanEmail, cleanCode);

  if (stored.startsWith("$argon2")) {
    return runWithKdfSemaphore(() => Bun.password.verify(preHash, stored));
  }

  // Tương thích tạm thời 20 phút đầu sau deploy cho bản ghi SHA-256 64-hex cũ còn hiệu lực
  if (/^[0-9a-f]{64}$/i.test(stored)) {
    const legacyHex = createHash("sha256").update(`${cleanEmail}:${cleanCode}`).digest("hex");
    const a = Buffer.from(legacyHex, "utf8");
    const b = Buffer.from(stored.toLowerCase(), "utf8");
    return a.length === b.length && timingSafeEqual(a, b);
  }

  return false;
}
