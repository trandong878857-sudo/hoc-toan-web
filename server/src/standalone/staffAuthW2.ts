/**
 * server/src/standalone/staffAuthW2.ts — Đợt v10.5-W2 (P0-12 → P0-29 & PERF-W2)
 *
 * Hạng mục thực thi đơn khẳng định:
 * - P0-12: POST /api/auth/staff-login phân giải Owner vs Giáo viên ngay tại máy chủ sau chuẩn hóa email.trim().toLowerCase().
 * - P0-13 + PERF-W2: Phản hồi lỗi đồng nhất ("Email hoặc mật khẩu chưa đúng."), verify giả đồng chi phí (bcrypt cost=10)
 *   qua semaphore KDF giới hạn luồng để /healthz giữ p95 <= 50 ms và |p50_exist - p50_nonexist| <= 60 ms.
 * - P0-14: Khóa đăng nhập mật khẩu bền vững SQLite (auth_rate_limits) theo cặp (ip_hash, account_key) 15 phút sau 5 lần sai
 *   cho cả Owner, GV, HS (sống qua restart server, không khóa lây sang IP hợp lệ của chủ tài khoản).
 * - P0-15: Khóa chống rải mật khẩu (credential spraying) theo ip_hash (15 phút, HTTP 429 + Retry-After) từ lượt sai thứ 15.
 * - P0-16: Giảm tốc lũy tiến cấp account_key + ghi cờ distributed_alert = 1 khi >= 20 lần sai phân tán từ nhiều IP trong 15 phút.
 * - P0-17: POST /api/auth/staff-request-code trả cấu trúc phản hồi & thời gian đồng nhất, không lộ địa chỉ OWNER_EMAIL.
 * - P0-18: Khóa getOwnerLoginEmail (trong actions.ts + cổng HTTP) không trả OWNER_EMAIL cho phiên chưa xác thực Owner.
 * - P0-19: Cấp phiên Giáo viên qua cookie HttpOnly (ht-teacher-session; Path=/; Secure; SameSite=Lax), ngừng lưu localStorage.
 * - P0-20: Xóa bản ghi phiên cũ trên máy chủ & xoay mã phiên 32-byte mới (session rotation) khi đăng nhập hoặc đăng xuất.
 * - P0-21: Chuyển vai đăng nhập luôn phát Set-Cookie xóa cookie vai còn lại khớp Path=/; Secure; SameSite=Lax; Max-Age=0.
 * - P0-22..P0-26: Ma trận Credential 4 trạng thái (409 AMBIGUOUS_SESSION, 403 OWNER_REQUIRED + xóa cookie hỏng,
 *   200 teacherId thật + xóa cookie hỏng, 401 TEACHER_TOKEN_EXPIRED, 400 MALFORMED_CREDENTIAL + xóa cookie méo).
 * - P0-27: Cổng RBAC máy chủ trả cứng HTTP 403 OWNER_REQUIRED cho mọi API/action CMS Owner, Quản lý GV và Cài đặt AI.
 */
import { createHash, randomBytes } from "node:crypto";
import os from "node:os";
import type { Database } from "bun:sqlite";
import { eq } from "drizzle-orm";
import * as schema from "../schema";
import {
  createOwnerSession,
  isOwnerConfigured,
  OWNER_COOKIE_NAME,
  OWNER_SESSION_TTL_MS,
  revokeOwnerSession,
  verifyOwnerPassword,
  verifyOwnerSession,
} from "./owner";
import { recordAuthAuditLog } from "./securityW3";

export const TEACHER_COOKIE_NAME = "ht-teacher-session";
export const STUDENT_COOKIE_NAME = "ht-student-session";
export const STAFF_SESSION_TTL_MS = OWNER_SESSION_TTL_MS; // 30 ngày
export const UNIFORM_INVALID_CREDENTIALS_MSG = "Email hoặc mật khẩu chưa đúng.";

// Bcrypt cost=10 chuẩn cho dummy verify đồng chi phí (khớp hashLinkPassword cost=10 của bảng teachers & students).
export const DUMMY_BCRYPT_COST10_HASH =
  "$2b$10$1GSsiE.xgxZPWl8qhaQxr.RFmLFgGaOR7nJQskCmuNXi7I0A9p8tS";

const AUTH_RATE_WINDOW_MS = 15 * 60 * 1000; // 15 phút
const IP_ACCOUNT_MAX_FAILURES = 5;
const IP_SPRAY_MAX_FAILURES = 15;
const ACCOUNT_DIST_THRESHOLD = 20;
const REQUEST_CODE_COOLDOWN_MS = 60 * 1000; // 60 giây
const REQUEST_CODE_IP_MAX_15M = 15;

const TOKEN_HEX64_RE = /^[0-9a-fA-F]{64}$/;
const EMAIL_BASIC_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const COOKIE_CTL_RE = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;

/**
 * Semaphore giới hạn số tác vụ KDF chạy đồng thời để giữ nguyên 1+ vCPU rảnh cho luồng HTTP (/healthz p95 <= 50ms).
 * Trên máy <= 2 vCPU: conc = 1; máy 3..4 vCPU: conc = cpus - 1; máy >= 5 vCPU: conc = 4.
 */
const DEFAULT_KDF_CONCURRENCY = Math.max(
  1,
  Math.min(4, os.cpus().length <= 2 ? 1 : os.cpus().length - 1),
);
let activeKdfWorkers = 0;
const kdfWaitQueue: Array<() => void> = [];

export async function runWithKdfSemaphore<T>(fn: () => Promise<T>): Promise<T> {
  const limit = Number(process.env.HGHD_KDF_MAX_CONCURRENCY ?? DEFAULT_KDF_CONCURRENCY) || 1;
  if (activeKdfWorkers >= limit) {
    await new Promise<void>((resolve) => kdfWaitQueue.push(resolve));
  }
  activeKdfWorkers += 1;
  try {
    // Nhường 1 tick I/O ngắn trước khi đẩy tác vụ KDF vào worker để socket /healthz luôn được flush tức thì.
    await Bun.sleep(0);
    return await fn();
  } finally {
    activeKdfWorkers -= 1;
    const next = kdfWaitQueue.shift();
    if (next) next();
  }
}

export function sha256HexSync(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function hashClientIpW2(ip: string): string {
  const clean = (ip || "unknown").trim().toLowerCase();
  return sha256HexSync(`hghd-ip-v105-w2:${clean}`).slice(0, 32);
}

export function normalizeStaffEmailW2(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().toLowerCase();
}

/**
 * Cờ Secure cho cookie phiên (P0-19, P0-21):
 * Mặc định BẬT (true) trên mọi môi trường (Production HTTPS & localhost/127.0.0.1 W3C Secure Context),
 * chỉ tắt khi chủ đích đặt OWNER_COOKIE_SECURE="0".
 */
export function staffCookieSecure(): boolean {
  return process.env.OWNER_COOKIE_SECURE !== "0";
}

export function buildStaffSessionSetCookie(
  cookieName: string,
  token: string,
  expiresAt: Date,
  secure = staffCookieSecure(),
): string {
  const maxAge = Math.max(1, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
  const parts = [
    `${cookieName}=${token}`,
    "HttpOnly",
    "Path=/",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
    `Expires=${expiresAt.toUTCString()}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function buildStaffSessionClearCookie(
  cookieName: string,
  secure = staffCookieSecure(),
): string {
  const parts = [
    `${cookieName}=`,
    "HttpOnly",
    "Path=/",
    "SameSite=Lax",
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function jsonWithSetCookies(
  body: unknown,
  status = 200,
  setCookies: string[] = [],
  extraHeaders: Record<string, string> = {},
): Response {
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    "cache-control": "private, no-store",
    ...extraHeaders,
  });
  for (const sc of setCookies) {
    if (sc) headers.append("set-cookie", sc);
  }
  return new Response(JSON.stringify(body), { status, headers });
}

export function appendCookiesAndHeadersToResponse(
  resp: Response,
  setCookies: string[] = [],
  extraHeaders: Record<string, string> = {},
): Response {
  if (setCookies.length === 0 && Object.keys(extraHeaders).length === 0) {
    return resp;
  }
  const headers = new Headers(resp.headers);
  for (const [k, v] of Object.entries(extraHeaders)) {
    headers.set(k, v);
  }
  for (const sc of setCookies) {
    if (sc) headers.append("set-cookie", sc);
  }
  return new Response(resp.body, {
    status: resp.status,
    statusText: resp.statusText,
    headers,
  });
}

// ============================================================================
// 1. Bảng SQLite Bền vững Mở rộng (Expand-Only, 0 phá hủy, an toàn Rollback)
// ============================================================================

export function ensureWave2AuthSchema(sqlite: Database): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS auth_rate_limits (
      scope_type TEXT NOT NULL,
      scope_key TEXT NOT NULL,
      failures INTEGER NOT NULL DEFAULT 0,
      distinct_counter INTEGER NOT NULL DEFAULT 0,
      window_started_at_ms INTEGER NOT NULL,
      last_failure_at_ms INTEGER NOT NULL,
      locked_until_ms INTEGER,
      throttle_delay_ms INTEGER NOT NULL DEFAULT 0,
      distributed_alert INTEGER NOT NULL DEFAULT 0,
      distinct_peers_json TEXT NOT NULL DEFAULT '[]',
      PRIMARY KEY (scope_type, scope_key)
    );
    CREATE INDEX IF NOT EXISTS idx_auth_rate_limits_locked
      ON auth_rate_limits(locked_until_ms);
  `);
}

interface RateLimitRow {
  scope_type: string;
  scope_key: string;
  failures: number;
  distinct_counter: number;
  window_started_at_ms: number;
  last_failure_at_ms: number;
  locked_until_ms: number | null;
  throttle_delay_ms: number;
  distributed_alert: number;
  distinct_peers_json: string;
}

export interface PreAuthLockCheckResult {
  blocked: boolean;
  status: 429 | 200;
  retryAfterSec: number;
  code?: "AUTH_IP_SPRAY_LOCKED" | "AUTH_IP_ACCOUNT_LOCKED";
  error?: string;
  throttleDelayMs: number;
  throttleStep: number;
  distributedAlert: boolean;
}

export function computeAccountProgressiveDelayMs(failures: number): {
  delayMs: number;
  step: number;
  alert: boolean;
} {
  if (failures < ACCOUNT_DIST_THRESHOLD) {
    return { delayMs: 0, step: 0, alert: false };
  }
  const step = failures - ACCOUNT_DIST_THRESHOLD + 1; // #20 -> step 1, #21 -> step 2, #22 -> step 3
  const delayMs = Math.min(2000, 150 * Math.pow(2, Math.min(4, step - 1))); // 150ms, 300ms, 600ms, 1200ms, 2000ms
  return { delayMs, step, alert: true };
}

function readActiveRateRow(
  sqlite: Database,
  scopeType: string,
  scopeKey: string,
  nowMs: number,
  windowMs = AUTH_RATE_WINDOW_MS,
): RateLimitRow | null {
  const row = sqlite
    .query(
      `SELECT scope_type, scope_key, failures, distinct_counter, window_started_at_ms,
              last_failure_at_ms, locked_until_ms, throttle_delay_ms, distributed_alert, distinct_peers_json
       FROM auth_rate_limits
       WHERE scope_type = ? AND scope_key = ?
       LIMIT 1`,
    )
    .get(scopeType, scopeKey) as RateLimitRow | null;
  if (!row) return null;
  const lockActive = row.locked_until_ms !== null && row.locked_until_ms > nowMs;
  const inWindow = nowMs - row.window_started_at_ms < windowMs;
  if (!lockActive && !inWindow) {
    sqlite
      .query(`DELETE FROM auth_rate_limits WHERE scope_type = ? AND scope_key = ?`)
      .run(scopeType, scopeKey);
    return null;
  }
  return row;
}

/**
 * Kiểm tra trước khi băm KDF cho cả 3 tầng (P0-14, P0-15, P0-16):
 * 1) ip_spray: >= 15 lần sai từ cùng IP trên nhiều tài khoản trong 15 phút -> 429 + Retry-After.
 * 2) ip_account: >= 5 lần sai từ cặp (ip_hash, account_key) trong 15 phút -> 429 + Retry-After.
 * 3) account_dist: >= 20 lần sai phân tán trên 1 account_key -> trả độ trễ giảm tốc lũy tiến.
 */
export function checkPasswordRateLimitPreVerifyW2(
  sqlite: Database,
  ip: string,
  audience: "staff" | "student",
  normalizedEmail: string,
  nowMs = Date.now(),
): PreAuthLockCheckResult {
  ensureWave2AuthSchema(sqlite);
  const ipHash = hashClientIpW2(ip);
  const accountKey = `${audience}:${normalizedEmail}`;

  const sprayRow = readActiveRateRow(sqlite, "ip_spray", ipHash, nowMs);
  if (sprayRow?.locked_until_ms && sprayRow.locked_until_ms > nowMs) {
    const retryAfterSec = Math.max(1, Math.ceil((sprayRow.locked_until_ms - nowMs) / 1000));
    return {
      blocked: true,
      status: 429,
      retryAfterSec,
      code: "AUTH_IP_SPRAY_LOCKED",
      error: "Phát hiện quá nhiều lượt đăng nhập thất bại từ địa chỉ mạng này. Hãy thử lại sau 15 phút.",
      throttleDelayMs: 0,
      throttleStep: 0,
      distributedAlert: false,
    };
  }

  const pairKey = `${ipHash}:${accountKey}`;
  const pairRow = readActiveRateRow(sqlite, "ip_account", pairKey, nowMs);
  if (pairRow?.locked_until_ms && pairRow.locked_until_ms > nowMs) {
    const retryAfterSec = Math.max(1, Math.ceil((pairRow.locked_until_ms - nowMs) / 1000));
    return {
      blocked: true,
      status: 429,
      retryAfterSec,
      code: "AUTH_IP_ACCOUNT_LOCKED",
      error: "Tạm khóa đăng nhập mật khẩu từ thiết bị/mạng này trong 15 phút do nhập sai nhiều lần.",
      throttleDelayMs: 0,
      throttleStep: 0,
      distributedAlert: false,
    };
  }

  const distRow = readActiveRateRow(sqlite, "account_dist", accountKey, nowMs);
  if (distRow && distRow.failures >= ACCOUNT_DIST_THRESHOLD) {
    // Tính bậc tiếp theo nếu lượt đang chạy sẽ là lượt >= 20
    const prog = computeAccountProgressiveDelayMs(distRow.failures + 1);
    return {
      blocked: false,
      status: 200,
      retryAfterSec: 0,
      throttleDelayMs: prog.delayMs,
      throttleStep: prog.step,
      distributedAlert: true,
    };
  }

  return {
    blocked: false,
    status: 200,
    retryAfterSec: 0,
    throttleDelayMs: 0,
    throttleStep: 0,
    distributedAlert: false,
  };
}

export interface PostFailureRateResult {
  ipAccountFailures: number;
  ipAccountLockedUntilMs: number | null;
  ipSprayFailures: number;
  ipSprayLockedNow: boolean;
  ipSprayRetryAfterSec: number;
  accountDistFailures: number;
  accountDistDistinctIps: number;
  throttleDelayMs: number;
  throttleStep: number;
  distributedAlert: boolean;
}

/**
 * Ghi nhận 1 lượt sai mật khẩu nguyên tử vào SQLite trên đủ 3 tầng (P0-14, P0-15, P0-16).
 */
export function recordPasswordFailureW2(
  sqlite: Database,
  ip: string,
  audience: "staff" | "student",
  normalizedEmail: string,
  nowMs = Date.now(),
): PostFailureRateResult {
  ensureWave2AuthSchema(sqlite);
  const ipHash = hashClientIpW2(ip);
  const accountKey = `${audience}:${normalizedEmail}`;
  const pairKey = `${ipHash}:${accountKey}`;

  let out!: PostFailureRateResult;
  const tx = sqlite.transaction(() => {
    // 1) Tầng (ip_hash, account_key): khóa 15 phút sau 5 lần sai
    const curPair = readActiveRateRow(sqlite, "ip_account", pairKey, nowMs);
    const pairFailures = (curPair?.failures ?? 0) + 1;
    const pairStart = curPair?.window_started_at_ms ?? nowMs;
    const pairLock =
      pairFailures >= IP_ACCOUNT_MAX_FAILURES ? nowMs + AUTH_RATE_WINDOW_MS : curPair?.locked_until_ms ?? null;
    sqlite
      .query(
        `INSERT INTO auth_rate_limits
          (scope_type, scope_key, failures, distinct_counter, window_started_at_ms, last_failure_at_ms, locked_until_ms, throttle_delay_ms, distributed_alert, distinct_peers_json)
         VALUES ('ip_account', ?, ?, 1, ?, ?, ?, 0, 0, '[]')
         ON CONFLICT(scope_type, scope_key) DO UPDATE SET
           failures = excluded.failures,
           window_started_at_ms = excluded.window_started_at_ms,
           last_failure_at_ms = excluded.last_failure_at_ms,
           locked_until_ms = excluded.locked_until_ms`,
      )
      .run(pairKey, pairFailures, pairStart, nowMs, pairLock);

    // 2) Tầng ip_spray (credential spraying): từ lần sai thứ 15 trở đi trả ngay 429 + Retry-After
    const curSpray = readActiveRateRow(sqlite, "ip_spray", ipHash, nowMs);
    let sprayPeers: string[] = [];
    try {
      sprayPeers = curSpray ? (JSON.parse(curSpray.distinct_peers_json) as string[]) : [];
    } catch {
      sprayPeers = [];
    }
    if (!sprayPeers.includes(accountKey) && sprayPeers.length < 64) {
      sprayPeers.push(accountKey);
    }
    const sprayFailures = (curSpray?.failures ?? 0) + 1;
    const sprayStart = curSpray?.window_started_at_ms ?? nowMs;
    const sprayLock =
      sprayFailures >= IP_SPRAY_MAX_FAILURES ? nowMs + AUTH_RATE_WINDOW_MS : curSpray?.locked_until_ms ?? null;
    sqlite
      .query(
        `INSERT INTO auth_rate_limits
          (scope_type, scope_key, failures, distinct_counter, window_started_at_ms, last_failure_at_ms, locked_until_ms, throttle_delay_ms, distributed_alert, distinct_peers_json)
         VALUES ('ip_spray', ?, ?, ?, ?, ?, ?, 0, 0, ?)
         ON CONFLICT(scope_type, scope_key) DO UPDATE SET
           failures = excluded.failures,
           distinct_counter = excluded.distinct_counter,
           window_started_at_ms = excluded.window_started_at_ms,
           last_failure_at_ms = excluded.last_failure_at_ms,
           locked_until_ms = excluded.locked_until_ms,
           distinct_peers_json = excluded.distinct_peers_json`,
      )
      .run(ipHash, sprayFailures, sprayPeers.length, sprayStart, nowMs, sprayLock, JSON.stringify(sprayPeers));

    // 3) Tầng account_dist (dò mật khẩu phân tán từ nhiều IP vào 1 tài khoản): >= 20 lần -> giảm tốc lũy tiến + cờ cảnh báo
    const curDist = readActiveRateRow(sqlite, "account_dist", accountKey, nowMs);
    let distIps: string[] = [];
    try {
      distIps = curDist ? (JSON.parse(curDist.distinct_peers_json) as string[]) : [];
    } catch {
      distIps = [];
    }
    if (!distIps.includes(ipHash) && distIps.length < 128) {
      distIps.push(ipHash);
    }
    const distFailures = (curDist?.failures ?? 0) + 1;
    const distStart = curDist?.window_started_at_ms ?? nowMs;
    const prog = computeAccountProgressiveDelayMs(distFailures);
    sqlite
      .query(
        `INSERT INTO auth_rate_limits
          (scope_type, scope_key, failures, distinct_counter, window_started_at_ms, last_failure_at_ms, locked_until_ms, throttle_delay_ms, distributed_alert, distinct_peers_json)
         VALUES ('account_dist', ?, ?, ?, ?, ?, NULL, ?, ?, ?)
         ON CONFLICT(scope_type, scope_key) DO UPDATE SET
           failures = excluded.failures,
           distinct_counter = excluded.distinct_counter,
           window_started_at_ms = excluded.window_started_at_ms,
           last_failure_at_ms = excluded.last_failure_at_ms,
           throttle_delay_ms = excluded.throttle_delay_ms,
           distributed_alert = excluded.distributed_alert,
           distinct_peers_json = excluded.distinct_peers_json`,
      )
      .run(
        accountKey,
        distFailures,
        distIps.length,
        distStart,
        nowMs,
        prog.delayMs,
        prog.alert ? 1 : 0,
        JSON.stringify(distIps),
      );

    const sprayLockedNow = sprayLock !== null && sprayLock > nowMs && sprayFailures >= IP_SPRAY_MAX_FAILURES;
    out = {
      ipAccountFailures: pairFailures,
      ipAccountLockedUntilMs: pairLock,
      ipSprayFailures: sprayFailures,
      ipSprayLockedNow: sprayLockedNow,
      ipSprayRetryAfterSec: sprayLock ? Math.max(1, Math.ceil((sprayLock - nowMs) / 1000)) : 0,
      accountDistFailures: distFailures,
      accountDistDistinctIps: distIps.length,
      throttleDelayMs: prog.delayMs,
      throttleStep: prog.step,
      distributedAlert: prog.alert,
    };
  });
  tx();
  return out;
}

export function clearPasswordFailuresForIpAccountW2(
  sqlite: Database,
  ip: string,
  audience: "staff" | "student",
  normalizedEmail: string,
): void {
  ensureWave2AuthSchema(sqlite);
  const ipHash = hashClientIpW2(ip);
  const pairKey = `${ipHash}:${audience}:${normalizedEmail}`;
  sqlite
    .query(`DELETE FROM auth_rate_limits WHERE scope_type = 'ip_account' AND scope_key = ?`)
    .run(pairKey);
}

// ============================================================================
// 2. Phân tích Cookie / Header & Ma trận Credential 4 Trạng thái (P0-22..P0-26)
// ============================================================================

export interface ParsedRequestCredentialsW2 {
  malformed: boolean;
  malformedReason?: string;
  clearOwnerCookie: boolean;
  clearTeacherCookie: boolean;
  ownerToken: string | null;
  teacherToken: string | null;
  cliPatToken: string | null;
  hasExplicitLegacyTeacherHeaderOrArg: boolean;
}

const CLI_PAT_RE = /^hghd_pat_[A-Za-z0-9_-]{16,160}$/;

export function parseStaffCredentialsFromRequestW2(
  req: Request,
  url: URL,
  bodyTeacherToken?: unknown,
): ParsedRequestCredentialsW2 {
  const rawCookie = req.headers.get("cookie");
  let clearOwnerCookie = false;
  let clearTeacherCookie = false;
  let malformed = false;
  let malformedReason: string | undefined;

  const ownerCookies: string[] = [];
  const teacherCookies: string[] = [];

  if (rawCookie !== null) {
    if (COOKIE_CTL_RE.test(rawCookie)) {
      return {
        malformed: true,
        malformedReason: "COOKIE_CONTROL_CHARS",
        clearOwnerCookie: true,
        clearTeacherCookie: true,
        ownerToken: null,
        teacherToken: null,
        cliPatToken: null,
        hasExplicitLegacyTeacherHeaderOrArg: false,
      };
    }
    for (const part of rawCookie.split(";")) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx < 0) continue;
      const name = trimmed.slice(0, eqIdx).trim();
      const val = trimmed.slice(eqIdx + 1).trim();
      if (name === OWNER_COOKIE_NAME) {
        if (!TOKEN_HEX64_RE.test(val)) {
          malformed = true;
          malformedReason = "MALFORMED_OWNER_COOKIE";
          clearOwnerCookie = true;
        } else {
          ownerCookies.push(val.toLowerCase());
        }
      } else if (name === TEACHER_COOKIE_NAME) {
        if (!TOKEN_HEX64_RE.test(val)) {
          malformed = true;
          malformedReason = "MALFORMED_TEACHER_COOKIE";
          clearTeacherCookie = true;
        } else {
          teacherCookies.push(val.toLowerCase());
        }
      }
    }
  }

  if (new Set(ownerCookies).size > 1) {
    malformed = true;
    malformedReason = "DUPLICATE_CONFLICTING_OWNER_COOKIES";
    clearOwnerCookie = true;
  }
  if (new Set(teacherCookies).size > 1) {
    malformed = true;
    malformedReason = "DUPLICATE_CONFLICTING_TEACHER_COOKIES";
    clearTeacherCookie = true;
  }

  const xOwnerHeader = req.headers.get("x-owner-token");
  let headerOwnerToken: string | null = null;
  if (xOwnerHeader !== null && xOwnerHeader.trim().length > 0) {
    const v = xOwnerHeader.trim();
    if (!TOKEN_HEX64_RE.test(v)) {
      malformed = true;
      malformedReason = "MALFORMED_X_OWNER_HEADER";
      clearOwnerCookie = true;
    } else {
      headerOwnerToken = v.toLowerCase();
    }
  }

  const xTeacherHeader = req.headers.get("x-teacher-token");
  const authHeader = req.headers.get("authorization");
  const queryTeacherToken = url.searchParams.get("teacherToken");
  let legacyTeacherToken: string | null = null;
  let cliPatToken: string | null = null;
  let hasExplicitLegacyTeacherHeaderOrArg = false;

  if (xTeacherHeader !== null && xTeacherHeader.length > 0) {
    hasExplicitLegacyTeacherHeaderOrArg = true;
    const v = xTeacherHeader.trim();
    if (!TOKEN_HEX64_RE.test(v)) {
      malformed = true;
      malformedReason = "MALFORMED_X_TEACHER_HEADER";
      clearTeacherCookie = true;
    } else {
      legacyTeacherToken = v.toLowerCase();
    }
  }

  if (!malformed && authHeader !== null && authHeader.trim().length > 0) {
    const m = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
    if (m && CLI_PAT_RE.test(m[1]!)) {
      cliPatToken = m[1]!;
    } else if (!m || !TOKEN_HEX64_RE.test(m[1]!)) {
      hasExplicitLegacyTeacherHeaderOrArg = true;
      malformed = true;
      malformedReason = "MALFORMED_AUTHORIZATION_BEARER";
      clearTeacherCookie = true;
    } else {
      hasExplicitLegacyTeacherHeaderOrArg = true;
      if (!legacyTeacherToken) legacyTeacherToken = m[1]!.toLowerCase();
    }
  }

  if (!malformed && queryTeacherToken !== null && queryTeacherToken.length > 0) {
    hasExplicitLegacyTeacherHeaderOrArg = true;
    const v = queryTeacherToken.trim();
    if (!TOKEN_HEX64_RE.test(v)) {
      malformed = true;
      malformedReason = "MALFORMED_QUERY_TEACHER_TOKEN";
      clearTeacherCookie = true;
    } else if (!legacyTeacherToken) {
      legacyTeacherToken = v.toLowerCase();
    }
  }

  if (!malformed && typeof bodyTeacherToken === "string" && bodyTeacherToken.length > 0) {
    // Chuỗi rỗng "" từ client cũ khi getTeacherToken() === null được coi là không truyền.
    const v = bodyTeacherToken.trim();
    if (v.length === 0) {
      malformed = true;
      malformedReason = "WHITESPACE_BODY_TEACHER_TOKEN";
      clearTeacherCookie = true;
    } else if (!TOKEN_HEX64_RE.test(v)) {
      hasExplicitLegacyTeacherHeaderOrArg = true;
      malformed = true;
      malformedReason = "MALFORMED_BODY_TEACHER_TOKEN";
      clearTeacherCookie = true;
    } else {
      hasExplicitLegacyTeacherHeaderOrArg = true;
      if (!legacyTeacherToken) legacyTeacherToken = v.toLowerCase();
    }
  }

  const cookieOwnerToken = ownerCookies[0] ?? null;
  const cookieTeacherToken = teacherCookies[0] ?? null;

  if (
    !malformed &&
    cookieTeacherToken &&
    legacyTeacherToken &&
    cookieTeacherToken !== legacyTeacherToken
  ) {
    malformed = true;
    malformedReason = "MISMATCHED_COOKIE_AND_HEADER_TEACHER_TOKEN";
    clearTeacherCookie = true;
  }

  return {
    malformed,
    malformedReason,
    clearOwnerCookie,
    clearTeacherCookie,
    ownerToken: cookieOwnerToken ?? headerOwnerToken,
    teacherToken: cookieTeacherToken ?? legacyTeacherToken,
    cliPatToken,
    hasExplicitLegacyTeacherHeaderOrArg,
  };
}

export function lookupActiveCliPatSqliteW2(
  sqlite: Database,
  patToken: string | null,
):
  | { kind: "owner"; scopes: string[] }
  | { kind: "teacher"; teacher: ActiveTeacherRecordW2; scopes: string[] }
  | null {
  if (!patToken || !CLI_PAT_RE.test(patToken)) return null;
  const tokenHash = sha256HexSync(patToken);
  const nowMs = Date.now();
  try {
    const row = sqlite
      .query(
        `SELECT id, principal_kind AS principalKind, principal_id AS principalId,
                scopes_json AS scopesJson, expires_at_ms AS expiresAtMs, revoked_at_ms AS revokedAtMs
         FROM cli_personal_tokens
         WHERE token_hash = ?
         LIMIT 1`,
      )
      .get(tokenHash) as {
      id: number;
      principalKind: string;
      principalId: number;
      scopesJson: string;
      expiresAtMs: number;
      revokedAtMs: number | null;
    } | null;
    if (!row || row.revokedAtMs !== null || Number(row.expiresAtMs) <= nowMs) return null;
    let scopes: string[] = [];
    try {
      const parsed = JSON.parse(row.scopesJson || "[]");
      if (Array.isArray(parsed)) scopes = parsed.map(String);
    } catch {}
    try {
      sqlite.query(`UPDATE cli_personal_tokens SET last_used_at_ms = ? WHERE id = ?`).run(nowMs, row.id);
    } catch {}
    if (row.principalKind === "owner") {
      return { kind: "owner", scopes };
    }
    if (row.principalKind === "teacher" && row.principalId > 0) {
      const tRow = sqlite
        .query(`SELECT id, name, email, status FROM teachers WHERE id = ? LIMIT 1`)
        .get(row.principalId) as { id: number; name: string; email: string; status: "pending" | "approved" | "suspended" } | null;
      if (!tRow || tRow.status !== "approved") return null;
      return {
        kind: "teacher",
        teacher: {
          id: tRow.id,
          name: tRow.name,
          email: tRow.email,
          status: tRow.status,
          sessionToken: patToken,
        },
        scopes,
      };
    }
  } catch {
    return null;
  }
  return null;
}

export interface ActiveTeacherRecordW2 {
  id: number;
  name: string;
  email: string;
  status: "pending" | "approved" | "suspended";
  sessionToken: string;
}

export function lookupActiveTeacherSessionSqliteW2(
  sqlite: Database,
  token: string | null,
): ActiveTeacherRecordW2 | null {
  if (!token || !TOKEN_HEX64_RE.test(token)) return null;
  const tokenHash = sha256HexSync(token.toLowerCase());
  const nowSecOrMs = Date.now();
  const row = sqlite
    .query(
      `SELECT ts.teacher_id AS teacherId,
              ts.expires_at AS expiresAt,
              COALESCE(ts.session_epoch, 1) AS sessionEpoch,
              t.name AS name,
              t.email AS email,
              t.status AS status,
              COALESCE(t.session_epoch, 1) AS teacherEpoch
       FROM teacher_sessions ts
       JOIN teachers t ON t.id = ts.teacher_id
       WHERE ts.token_hash = ?
       LIMIT 1`,
    )
    .get(tokenHash) as {
    teacherId: number;
    expiresAt: number;
    sessionEpoch: number;
    name: string;
    email: string;
    status: "pending" | "approved" | "suspended";
    teacherEpoch: number;
  } | null;
  if (!row) return null;
  // Drizzle mode:"timestamp" lưu giây epoch hoặc ms epoch tùy cột; chuẩn hóa tự động:
  const expMs = row.expiresAt > 1e12 ? row.expiresAt : row.expiresAt * 1000;
  if (expMs <= nowSecOrMs) return null;
  if (row.sessionEpoch !== row.teacherEpoch) return null;
  if (row.status !== "approved") return null;
  return {
    id: row.teacherId,
    name: row.name,
    email: row.email,
    status: row.status,
    sessionToken: token.toLowerCase(),
  };
}

export function revokeTeacherSessionByTokenSqliteW2(
  sqlite: Database,
  token: string | null | undefined,
): void {
  if (!token || !TOKEN_HEX64_RE.test(token)) return;
  const tokenHash = sha256HexSync(token.toLowerCase());
  sqlite.query(`DELETE FROM teacher_sessions WHERE token_hash = ?`).run(tokenHash);
}

export async function issueRotatedTeacherSessionW2(
  db: any,
  sqlite: Database,
  teacherId: number,
  priorTokenToRevoke?: string | null,
): Promise<{ token: string; expiresAt: Date }> {
  if (priorTokenToRevoke) {
    revokeTeacherSessionByTokenSqliteW2(sqlite, priorTokenToRevoke);
  }
  const token = randomBytes(32).toString("hex");
  const tokenHash = sha256HexSync(token);
  const expiresAt = new Date(Date.now() + STAFF_SESSION_TTL_MS);
  const teacherRow = sqlite
    .query(`SELECT COALESCE(session_epoch, 1) AS ep FROM teachers WHERE id = ? LIMIT 1`)
    .get(teacherId) as { ep: number } | null;
  const epoch = teacherRow?.ep ?? 1;
  await db.delete(schema.teacherSessions).where(eq(schema.teacherSessions.teacherId, teacherId));
  await db.insert(schema.teacherSessions).values({
    teacherId,
    tokenHash,
    expiresAt,
    ...(epoch ? { sessionEpoch: epoch } : {}),
  } as any);
  return { token, expiresAt };
}

/**
 * Danh mục đầy đủ các Action độc quyền Chủ sở hữu trên POST /actions (P0-27 & P0-23).
 * Kiểm tra ngay tại cổng HTTP trước khi chạy Zod/handler để mọi phiên Giáo viên ngoài hoặc
 * cookie Owner hết hạn đều nhận cứng HTTP 403 OWNER_REQUIRED (0 rò cấu trúc hay dữ liệu quản trị).
 */
export const OWNER_ONLY_ACTIONS_W2 = new Set<string>([
  // Quản lý Giáo viên (TeachersAdminPanel)
  "createTeacher",
  "listTeachers",
  "setTeacherStatus",
  // Cài đặt AI & Khóa API các hãng (AiSettingsView)
  "getGeminiSettings",
  "setAiProviderEnabled",
  "deleteAiAttempt",
  "addGeminiKey",
  "setGeminiKeyEnabled",
  "deleteGeminiKey",
  "testGeminiKey",
  "setGeminiModel",
  "addGroqKey",
  "setGroqKeyEnabled",
  "deleteGroqKey",
  "testGroqKey",
  "setGroqModel",
  "addOpenRouterKey",
  "setOpenRouterKeyEnabled",
  "deleteOpenRouterKey",
  "testOpenRouterKey",
  "setOpenRouterModel",
  "addFreeLLMAPIKey",
  "setFreeLLMAPIKeyEnabled",
  "deleteFreeLLMAPIKey",
  "testFreeLLMAPIKey",
  "setFreeLLMAPISettings",
  "saveGeminiWebBridge",
  "probeGeminiWebBridge",
  "deleteGeminiWebBridge",
  // CMS Mặt tiền, Tin tức, Tuân thủ BCT, Đơn hàng, Mã giảm giá, Học sinh Plus, Offline Grants, Phễu
  "saveSiteBlock",
  "listSiteNewsAdmin",
  "saveSiteNews",
  "deleteSiteNews",
  "saveComplianceConfig",
  "markOrderPaid",
  "deleteCourse",
  "listOrders",
  "createActivationCodes",
  "listActivationCodes",
  "setActivationCodeDisabled",
  "savePaymentInstructions",
  "getBankSettings",
  "saveShowroomCourseMeta",
  "upsertShowroomBundle",
  "updateStudentPlusSettings",
  "createRegistrationLink",
  "sendDuePushReminders",
  "sendExamReminders",
  "importCasioSkills",
  "scanExamNewsRss",
  "listPromoCodesAdmin",
  "savePromoCodeAdmin",
  "togglePromoCodeAdmin",
  "upsertPromoCodeAdmin",
  "getStudentPlusAdminOverview",
  "adminGrantStudentPlusDays",
  "adminMarkStudentPlusOrderPaid",
  "grantOfflineClassEmailsAdmin",
  "listOfflineClassGrantsAdmin",
  "revokeOfflineClassGrantAdmin",
  "getExamSlotQuestionsAdmin",
  "bindExamQuestionVideoAdmin",
  "getExamAlertFunnelOverviewAdmin",
  "broadcastExamAlertAdmin",
  "setCasioSkillStorefront",
  "completeTeacherOnboarding",
  "resetTeacherOnboarding",
  "listTeacherSearchHistory",
  "clearTeacherSearchHistory",
  "listTeacherChat",
  "teacherChat",
  "getTeacherStudentMastery",
]);

/** Các action miễn kiểm xung đột phiên kép để client luôn có thể đăng xuất / dọn phiên. */
const SESSION_CLEANUP_EXEMPT_ACTIONS = new Set<string>([
  "teacherLogout",
  "studentLogout",
]);

/** Các action đọc mặt tiền công khai không mang danh nghĩa ghi của GV (cho phép đọc công khai khi chưa cần quyền GV). */
const PUBLIC_READONLY_ACTIONS_W2 = new Set<string>([
  "getSiteContent",
  "getPublicComplianceConfig",
  "getPublicShowroomCatalog",
  "getCourseCommercialDetail",
  "getPublicExamByToken",
  "validatePromoCode",
  "getClassByCode",
  "getOwnerLoginEmail",
]);

export type CredentialGateOutcomeW2 =
  | {
      allow: false;
      response: Response;
    }
  | {
      allow: true;
      isOwner: boolean;
      teacher: ActiveTeacherRecordW2 | null;
      cleanupSetCookies: string[];
      extraResponseHeaders: Record<string, string>;
    };

/**
 * Bộ phân giải Ma trận Credential 4 Trạng thái dùng chung cho /actions và /api/docx-shuffle/* (P0-22..P0-27):
 * - Ca 4 (P0-26): Malformed cookie/header -> 400 MALFORMED_CREDENTIAL + Set-Cookie Max-Age=0 dọn cookie méo.
 * - Ca 1 (P0-22): Owner hợp lệ + GV hợp lệ cùng tồn tại -> 409 AMBIGUOUS_SESSION.
 * - Ca 2 (P0-23, P0-24): Cookie Owner hỏng/hết hạn + GV hợp lệ:
 *     + Route độc quyền Owner -> 403 OWNER_REQUIRED + Set-Cookie xóa ht-owner-session hỏng.
 *     + Route nghiệp vụ GV -> Cho phép chạy dưới teacherId thật (isOwner=false) + Set-Cookie xóa ht-owner-session hỏng.
 * - Ca 3 (P0-25): Cookie Owner hợp lệ + phiên/token GV hết hạn:
 *     + Thao tác/route GV -> 401 TEACHER_TOKEN_EXPIRED + Set-Cookie xóa ht-teacher-session + X-Clear-Legacy-Token: 1
 *       (TUYỆT ĐỐI không gán ngầm thao tác GV sang quyền Owner!).
 *     + Route độc quyền Owner (/api/docx-shuffle/admin/* hoặc OWNER_ONLY_ACTIONS_W2 khi không đính kèm x-teacher-token cưỡng bức)
 *       -> Cho phép Owner + Set-Cookie xóa cookie GV hết hạn + X-Clear-Legacy-Token: 1.
 * - Chốt RBAC P0-27: Nếu routerequiresOwner === true mà người gọi không phải Owner hợp lệ -> 403 OWNER_REQUIRED.
 */
export function evaluateRequestCredentialMatrixW2(opts: {
  req: Request;
  url: URL;
  standaloneDir: string;
  sqlite: Database;
  routeKind: "actions" | "shuffle_teacher" | "shuffle_owner_admin";
  actionName?: string;
  bodyTeacherToken?: unknown;
}): CredentialGateOutcomeW2 {
  const secure = staffCookieSecure();
  const parsed = parseStaffCredentialsFromRequestW2(opts.req, opts.url, opts.bodyTeacherToken);

  // Ca 4 (P0-26): Credential méo dạng
  if (parsed.malformed) {
    const clears: string[] = [];
    if (parsed.clearOwnerCookie) clears.push(buildStaffSessionClearCookie(OWNER_COOKIE_NAME, secure));
    if (parsed.clearTeacherCookie) clears.push(buildStaffSessionClearCookie(TEACHER_COOKIE_NAME, secure));
    return {
      allow: false,
      response: jsonWithSetCookies(
        {
          error: "Thông tin định danh phiên bị méo dạng hoặc sai bảng mã.",
          code: "MALFORMED_CREDENTIAL",
          reason: parsed.malformedReason,
        },
        400,
        clears,
      ),
    };
  }

  const patProvided = parsed.cliPatToken !== null;
  const patResolved = patProvided ? lookupActiveCliPatSqliteW2(opts.sqlite, parsed.cliPatToken) : null;
  if (patProvided && !patResolved) {
    return {
      allow: false,
      response: jsonWithSetCookies(
        {
          error: "CLI Personal Access Token (PAT) đã hết hạn hoặc bị thu hồi.",
          code: "CLI_PAT_EXPIRED",
        },
        401,
      ),
    };
  }

  const ownerValid =
    patResolved?.kind === "owner" ||
    (parsed.ownerToken !== null ? verifyOwnerSession(opts.standaloneDir, parsed.ownerToken) : false);
  const ownerStale = parsed.ownerToken !== null && !verifyOwnerSession(opts.standaloneDir, parsed.ownerToken) && patResolved?.kind !== "owner";

  const teacherProvided = parsed.teacherToken !== null || patResolved?.kind === "teacher";
  const activeTeacher =
    patResolved?.kind === "teacher"
      ? patResolved.teacher
      : parsed.teacherToken !== null
        ? lookupActiveTeacherSessionSqliteW2(opts.sqlite, parsed.teacherToken)
        : null;
  const teacherValid = activeTeacher !== null;
  const teacherStale = teacherProvided && !teacherValid;

  const cleanupSetCookies: string[] = [];
  const extraResponseHeaders: Record<string, string> = {};
  if (ownerStale) {
    cleanupSetCookies.push(buildStaffSessionClearCookie(OWNER_COOKIE_NAME, secure));
  }

  const isCleanupExempt =
    opts.routeKind === "actions" &&
    opts.actionName !== undefined &&
    SESSION_CLEANUP_EXEMPT_ACTIONS.has(opts.actionName);

  // Ca 1 (P0-22): Tồn tại đồng thời phiên Owner sống và phiên GV sống
  if (ownerValid && teacherValid && !isCleanupExempt) {
    return {
      allow: false,
      response: jsonWithSetCookies(
        {
          error:
            "Phát hiện đồng thời phiên Chủ sở hữu và phiên Giáo viên đang hoạt động. Hãy đăng xuất để chọn lại 1 vai duy nhất.",
          code: "AMBIGUOUS_SESSION",
        },
        409,
      ),
    };
  }

  const isOwnerOnlyRoute =
    opts.routeKind === "shuffle_owner_admin" ||
    (opts.routeKind === "actions" &&
      opts.actionName !== undefined &&
      OWNER_ONLY_ACTIONS_W2.has(opts.actionName));

  // Ca 3 (P0-25): Owner còn sống + phiên/token GV đã hết hạn
  if (ownerValid && teacherStale && !isCleanupExempt) {
    const clearGv = buildStaffSessionClearCookie(TEACHER_COOKIE_NAME, secure);
    const isPublicRead =
      opts.routeKind === "actions" &&
      opts.actionName !== undefined &&
      PUBLIC_READONLY_ACTIONS_W2.has(opts.actionName);

    // Nếu gọi vào route độc quyền Owner (mà không cố tình truyền x-teacher-token giả danh GV) hoặc chỉ đọc public:
    if ((isOwnerOnlyRoute && !parsed.hasExplicitLegacyTeacherHeaderOrArg) || isPublicRead) {
      cleanupSetCookies.push(clearGv);
      extraResponseHeaders["x-clear-legacy-token"] = "1";
      return {
        allow: true,
        isOwner: true,
        teacher: null,
        cleanupSetCookies,
        extraResponseHeaders,
      };
    }

    // Mọi thao tác nghiệp vụ / ghi mang danh GV: CHẶN 401 TEACHER_TOKEN_EXPIRED, cấm gán ngầm sang Owner!
    return {
      allow: false,
      response: jsonWithSetCookies(
        {
          error: "Phiên đăng nhập Giáo viên đã hết hạn. Hệ thống chặn gán ngầm thao tác sang Chủ sở hữu.",
          code: "TEACHER_TOKEN_EXPIRED",
        },
        401,
        [clearGv],
        { "x-clear-legacy-token": "1" },
      ),
    };
  }

  // Ca 2a & P0-27: Route độc quyền Owner nhưng không có phiên Owner hợp lệ (gồm cả khi có phiên GV hợp lệ hoặc cookie Owner hỏng)
  if (isOwnerOnlyRoute && !ownerValid) {
    return {
      allow: false,
      response: jsonWithSetCookies(
        {
          error: "Chỉ chủ sở hữu mới có quyền truy cập chức năng quản trị này.",
          code: "OWNER_REQUIRED",
        },
        403,
        cleanupSetCookies,
      ),
    };
  }

  if (teacherStale) {
    cleanupSetCookies.push(buildStaffSessionClearCookie(TEACHER_COOKIE_NAME, secure));
    extraResponseHeaders["x-clear-legacy-token"] = "1";
    // Trên route /api/docx-shuffle/* (yêu cầu đăng nhập GV/Owner), nếu chỉ có token GV hết hạn -> trả 401 ngay:
    if (opts.routeKind === "shuffle_teacher" && !ownerValid) {
      return {
        allow: false,
        response: jsonWithSetCookies(
          {
            error: "Phiên đăng nhập giáo viên đã hết hạn. Hãy đăng nhập lại.",
            code: "TEACHER_TOKEN_EXPIRED",
          },
          401,
          cleanupSetCookies,
          extraResponseHeaders,
        ),
      };
    }
  }

  return {
    allow: true,
    isOwner: ownerValid,
    teacher: activeTeacher,
    cleanupSetCookies,
    extraResponseHeaders,
  };
}

// ============================================================================
// 3. Cổng Xác thực Nhân sự Hợp nhất (/api/auth/staff-*)
// ============================================================================

async function verifyTeacherStoredPasswordConstantCostW2(
  password: string,
  storedHash: string | null | undefined,
): Promise<boolean> {
  if (!storedHash) {
    await runWithKdfSemaphore(() => Bun.password.verify(password, DUMMY_BCRYPT_COST10_HASH));
    return false;
  }
  if (storedHash.startsWith("$2") || storedHash.startsWith("$argon2")) {
    return runWithKdfSemaphore(() => Bun.password.verify(password, storedHash));
  }
  if (/^[0-9a-f]{64}$/.test(storedHash)) {
    // Tương thích hash legacy 64-hex nhưng vẫn chạy dummy KDF để không lộ chênh lệch thời gian!
    await runWithKdfSemaphore(() => Bun.password.verify(password, DUMMY_BCRYPT_COST10_HASH));
    return sha256HexSync(password) === storedHash;
  }
  await runWithKdfSemaphore(() => Bun.password.verify(password, DUMMY_BCRYPT_COST10_HASH));
  return false;
}

export async function handleStaffLoginW2(opts: {
  req: Request;
  ip: string;
  standaloneDir: string;
  sqlite: Database;
  db: any;
}): Promise<Response> {
  let body: any;
  try {
    body = await opts.req.json();
  } catch {
    return jsonWithSetCookies({ error: "Dữ liệu gửi lên không phải JSON hợp lệ.", code: "INVALID_JSON" }, 400);
  }

  const email = normalizeStaffEmailW2(body?.email);
  const password = typeof body?.password === "string" ? body.password : "";
  if (!email || !EMAIL_BASIC_RE.test(email) || !password || password.length > 200) {
    return jsonWithSetCookies({ error: UNIFORM_INVALID_CREDENTIALS_MSG, code: "INVALID_CREDENTIALS" }, 401);
  }

  // 1) Kiểm tra 3 tầng khóa mật khẩu bền vững SQLite trước khi băm KDF
  const preLock = checkPasswordRateLimitPreVerifyW2(opts.sqlite, opts.ip, "staff", email);
  if (preLock.blocked) {
    recordAuthAuditLog(opts.sqlite, {
      eventType: "login_password",
      actorRole: "staff",
      accountKeyRaw: email,
      ip: opts.ip,
      outcome: "rate_limited",
      detailCode: preLock.code ?? "AUTH_RATE_LIMITED",
    });
    return jsonWithSetCookies(
      { error: preLock.error, code: preLock.code, retryAfterSec: preLock.retryAfterSec },
      429,
      [],
      { "retry-after": String(preLock.retryAfterSec) },
    );
  }
  if (preLock.throttleDelayMs > 0) {
    await Bun.sleep(preLock.throttleDelayMs);
  }

  const ownerEmail = normalizeStaffEmailW2(process.env.OWNER_EMAIL);
  const secure = staffCookieSecure();
  const parsedCreds = parseStaffCredentialsFromRequestW2(opts.req, new URL(opts.req.url));

  // 2A) Nhánh Chủ sở hữu (khi email khớp OWNER_EMAIL)
  if (ownerEmail && email === ownerEmail) {
    if (!isOwnerConfigured(opts.standaloneDir)) {
      // Vẫn chạy dummy KDF để không rò thời gian rồi trả lỗi đồng nhất (trừ khi cài đặt lần đầu qua /owner/setup)
      await runWithKdfSemaphore(() => Bun.password.verify(password, DUMMY_BCRYPT_COST10_HASH));
      recordAuthAuditLog(opts.sqlite, {
        eventType: "login_password",
        actorRole: "owner",
        accountKeyRaw: email,
        ip: opts.ip,
        outcome: "deny",
        detailCode: "OWNER_NOT_CONFIGURED",
      });
      return jsonWithSetCookies({ error: UNIFORM_INVALID_CREDENTIALS_MSG, code: "INVALID_CREDENTIALS" }, 401);
    }
    const okOwner = await runWithKdfSemaphore(() => verifyOwnerPassword(opts.standaloneDir, password));
    if (!okOwner) {
      const fail = recordPasswordFailureW2(opts.sqlite, opts.ip, "staff", email);
      recordAuthAuditLog(opts.sqlite, {
        eventType: "login_password",
        actorRole: "owner",
        accountKeyRaw: email,
        ip: opts.ip,
        outcome: fail.ipSprayLockedNow ? "rate_limited" : "deny",
        detailCode: fail.ipSprayLockedNow ? "AUTH_IP_SPRAY_LOCKED" : "INVALID_CREDENTIALS",
      });
      if (fail.ipSprayLockedNow) {
        return jsonWithSetCookies(
          {
            error: "Phát hiện quá nhiều lượt đăng nhập thất bại từ địa chỉ mạng này. Hãy thử lại sau 15 phút.",
            code: "AUTH_IP_SPRAY_LOCKED",
            retryAfterSec: fail.ipSprayRetryAfterSec,
          },
          429,
          [],
          { "retry-after": String(fail.ipSprayRetryAfterSec) },
        );
      }
      const extraHdrs: Record<string, string> = {};
      if (fail.throttleStep > 0) extraHdrs["x-account-throttle-step"] = String(fail.throttleStep);
      return jsonWithSetCookies(
        { error: UNIFORM_INVALID_CREDENTIALS_MSG, code: "INVALID_CREDENTIALS" },
        401,
        [],
        extraHdrs,
      );
    }

    clearPasswordFailuresForIpAccountW2(opts.sqlite, opts.ip, "staff", email);
    recordAuthAuditLog(opts.sqlite, {
      eventType: "login_password",
      actorRole: "owner",
      accountKeyRaw: email,
      ip: opts.ip,
      outcome: "ok",
      detailCode: "OWNER_LOGIN_OK",
    });
    // P0-20: Thu hồi phiên Owner cũ + phiên GV cũ trên máy chủ & xoay mã 32-byte mới
    if (parsedCreds.ownerToken) {
      revokeOwnerSession(opts.standaloneDir, parsedCreds.ownerToken);
    }
    if (parsedCreds.teacherToken) {
      revokeTeacherSessionByTokenSqliteW2(opts.sqlite, parsedCreds.teacherToken);
    }
    const rotated = createOwnerSession(opts.standaloneDir);
    return jsonWithSetCookies(
      { ok: true, role: "owner" },
      200,
      [
        buildStaffSessionSetCookie(OWNER_COOKIE_NAME, rotated.token, rotated.expiresAt, secure),
        buildStaffSessionClearCookie(TEACHER_COOKIE_NAME, secure),
        buildStaffSessionClearCookie(STUDENT_COOKIE_NAME, secure),
      ],
    );
  }

  // 2B) Nhánh Giáo viên hoặc Email không tồn tại (chống dò tài khoản đồng chi phí P0-13)
  const [teacher] = await opts.db
    .select()
    .from(schema.teachers)
    .where(eq(schema.teachers.email, email))
    .limit(1);

  const okTeacher = await verifyTeacherStoredPasswordConstantCostW2(password, teacher?.passwordHash ?? null);
  if (!teacher || !okTeacher) {
    const fail = recordPasswordFailureW2(opts.sqlite, opts.ip, "staff", email);
    recordAuthAuditLog(opts.sqlite, {
      eventType: "login_password",
      actorRole: "teacher",
      accountKeyRaw: email,
      ip: opts.ip,
      outcome: fail.ipSprayLockedNow ? "rate_limited" : "deny",
      detailCode: fail.ipSprayLockedNow ? "AUTH_IP_SPRAY_LOCKED" : "INVALID_CREDENTIALS",
    });
    if (fail.ipSprayLockedNow) {
      return jsonWithSetCookies(
        {
          error: "Phát hiện quá nhiều lượt đăng nhập thất bại từ địa chỉ mạng này. Hãy thử lại sau 15 phút.",
          code: "AUTH_IP_SPRAY_LOCKED",
          retryAfterSec: fail.ipSprayRetryAfterSec,
        },
        429,
        [],
        { "retry-after": String(fail.ipSprayRetryAfterSec) },
      );
    }
    const extraHdrs: Record<string, string> = {};
    if (fail.throttleStep > 0) extraHdrs["x-account-throttle-step"] = String(fail.throttleStep);
    return jsonWithSetCookies(
      { error: UNIFORM_INVALID_CREDENTIALS_MSG, code: "INVALID_CREDENTIALS" },
      401,
      [],
      extraHdrs,
    );
  }

  clearPasswordFailuresForIpAccountW2(opts.sqlite, opts.ip, "staff", email);

  if (teacher.status === "suspended") {
    recordAuthAuditLog(opts.sqlite, {
      eventType: "login_password",
      actorRole: "teacher",
      accountKeyRaw: email,
      ip: opts.ip,
      outcome: "deny",
      detailCode: "ACCOUNT_SUSPENDED",
    });
    return jsonWithSetCookies(
      {
        error: "Tài khoản giáo viên đã bị khóa. Hãy liên hệ quản trị viên.",
        code: "ACCOUNT_SUSPENDED",
      },
      403,
    );
  }
  if (teacher.status === "pending") {
    recordAuthAuditLog(opts.sqlite, {
      eventType: "login_password",
      actorRole: "teacher",
      accountKeyRaw: email,
      ip: opts.ip,
      outcome: "deny",
      detailCode: "ACCOUNT_PENDING_VERIFICATION",
    });
    return jsonWithSetCookies(
      {
        error: teacher.rejectReason
          ? `Tài khoản giáo viên chưa được duyệt: ${teacher.rejectReason}`
          : "Tài khoản giáo viên chưa xác thực email. Hãy đăng nhập bằng mã 6 số gửi về email để kích hoạt tài khoản.",
        code: "ACCOUNT_PENDING_VERIFICATION",
      },
      403,
    );
  }

  recordAuthAuditLog(opts.sqlite, {
    eventType: "login_password",
    actorRole: "teacher",
    accountKeyRaw: email,
    ip: opts.ip,
    outcome: "ok",
    detailCode: "TEACHER_LOGIN_OK",
  });

  // P0-20 & P0-21: Thu hồi phiên Owner cũ (nếu có) + phiên GV cũ trên máy chủ, xoay token 32-byte mới và xóa chéo cookie
  if (parsedCreds.ownerToken) {
    revokeOwnerSession(opts.standaloneDir, parsedCreds.ownerToken);
  }
  const rotatedTeacher = await issueRotatedTeacherSessionW2(
    opts.db,
    opts.sqlite,
    teacher.id,
    parsedCreds.teacherToken,
  );

  return jsonWithSetCookies(
    {
      ok: true,
      role: "teacher",
      teacher: {
        id: teacher.id,
        name: teacher.name,
        email: teacher.email,
        phone: teacher.phone,
        subject: teacher.subject,
        province: teacher.province ?? "",
        school: teacher.school,
        status: teacher.status,
        hasPassword: true,
      },
    },
    200,
    [
      buildStaffSessionSetCookie(TEACHER_COOKIE_NAME, rotatedTeacher.token, rotatedTeacher.expiresAt, secure),
      buildStaffSessionClearCookie(OWNER_COOKIE_NAME, secure),
      buildStaffSessionClearCookie(STUDENT_COOKIE_NAME, secure),
    ],
  );
}

/**
 * P0-17: POST /api/auth/staff-request-code
 * Trả cấu trúc JSON đồng nhất 100% cho OWNER_EMAIL, email GV đã đăng ký và email lạ (0 tiết lộ OWNER_EMAIL hay danh sách GV).
 */
export async function handleStaffRequestCodeW2(opts: {
  req: Request;
  ip: string;
  sqlite: Database;
  dispatchTeacherCodeIfEligible: (email: string) => Promise<void>;
}): Promise<Response> {
  let body: any;
  try {
    body = await opts.req.json();
  } catch {
    return jsonWithSetCookies({ error: "Dữ liệu gửi lên không phải JSON hợp lệ.", code: "INVALID_JSON" }, 400);
  }

  const email = normalizeStaffEmailW2(body?.email);
  if (!email || !EMAIL_BASIC_RE.test(email) || email.length > 200) {
    return jsonWithSetCookies({ error: "Email đăng nhập chưa đúng định dạng.", code: "INVALID_EMAIL" }, 400);
  }

  ensureWave2AuthSchema(opts.sqlite);
  const nowMs = Date.now();
  const ipHash = hashClientIpW2(opts.ip);

  // Cooldown 60s áp đồng nhất theo cặp (ip_hash, email) TRƯỚC khi tra cứu OWNER_EMAIL hay bảng teachers
  const cdKey = `otp_cd:${ipHash}:${email}`;
  const cdRow = readActiveRateRow(opts.sqlite, "otp_cooldown", cdKey, nowMs, REQUEST_CODE_COOLDOWN_MS);
  if (cdRow && nowMs - cdRow.window_started_at_ms < REQUEST_CODE_COOLDOWN_MS) {
    const retrySec = Math.max(1, Math.ceil((REQUEST_CODE_COOLDOWN_MS - (nowMs - cdRow.window_started_at_ms)) / 1000));
    recordAuthAuditLog(opts.sqlite, {
      eventType: "otp_request",
      actorRole: "staff",
      accountKeyRaw: email,
      ip: opts.ip,
      outcome: "rate_limited",
      detailCode: "OTP_COOLDOWN_ACTIVE",
    });
    return jsonWithSetCookies(
      {
        error: `Yêu cầu gửi mã quá nhanh. Hãy đợi ${retrySec} giây rồi thử lại.`,
        code: "OTP_COOLDOWN_ACTIVE",
        retryAfterSec: retrySec,
      },
      429,
      [],
      { "retry-after": String(retrySec) },
    );
  }

  const ipOtpRow = readActiveRateRow(opts.sqlite, "otp_ip", ipHash, nowMs, AUTH_RATE_WINDOW_MS);
  if ((ipOtpRow?.failures ?? 0) >= REQUEST_CODE_IP_MAX_15M) {
    const retrySec = Math.max(1, Math.ceil((AUTH_RATE_WINDOW_MS - (nowMs - (ipOtpRow?.window_started_at_ms ?? nowMs))) / 1000));
    recordAuthAuditLog(opts.sqlite, {
      eventType: "otp_request",
      actorRole: "staff",
      accountKeyRaw: email,
      ip: opts.ip,
      outcome: "rate_limited",
      detailCode: "OTP_IP_RATE_LIMITED",
    });
    return jsonWithSetCookies(
      {
        error: "Địa chỉ mạng này đã yêu cầu quá nhiều mã xác thực. Hãy thử lại sau ít phút.",
        code: "OTP_IP_RATE_LIMITED",
        retryAfterSec: retrySec,
      },
      429,
      [],
      { "retry-after": String(retrySec) },
    );
  }

  opts.sqlite
    .query(
      `INSERT INTO auth_rate_limits
        (scope_type, scope_key, failures, distinct_counter, window_started_at_ms, last_failure_at_ms, locked_until_ms, throttle_delay_ms, distributed_alert, distinct_peers_json)
       VALUES ('otp_cooldown', ?, 1, 1, ?, ?, NULL, 0, 0, '[]')
       ON CONFLICT(scope_type, scope_key) DO UPDATE SET
         failures = auth_rate_limits.failures + 1,
         window_started_at_ms = excluded.window_started_at_ms,
         last_failure_at_ms = excluded.last_failure_at_ms`,
    )
    .run(cdKey, nowMs, nowMs);

  const ipStart = ipOtpRow?.window_started_at_ms ?? nowMs;
  opts.sqlite
    .query(
      `INSERT INTO auth_rate_limits
        (scope_type, scope_key, failures, distinct_counter, window_started_at_ms, last_failure_at_ms, locked_until_ms, throttle_delay_ms, distributed_alert, distinct_peers_json)
       VALUES ('otp_ip', ?, ?, 1, ?, ?, NULL, 0, 0, '[]')
       ON CONFLICT(scope_type, scope_key) DO UPDATE SET
         failures = excluded.failures,
         window_started_at_ms = excluded.window_started_at_ms,
         last_failure_at_ms = excluded.last_failure_at_ms`,
    )
    .run(ipHash, (ipOtpRow?.failures ?? 0) + 1, ipStart, nowMs);

  const ownerEmail = normalizeStaffEmailW2(process.env.OWNER_EMAIL);
  if (!ownerEmail || email !== ownerEmail) {
    try {
      await opts.dispatchTeacherCodeIfEligible(email);
    } catch {
      // Nuốt mọi lỗi phân biệt tài khoản để phản hồi HTTP luôn đồng nhất tuyệt đối (P0-17).
    }
  }

  recordAuthAuditLog(opts.sqlite, {
    eventType: "otp_request",
    actorRole: "staff",
    accountKeyRaw: email,
    ip: opts.ip,
    outcome: "ok",
    detailCode: "OTP_REQUEST_ACCEPTED",
  });

  return jsonWithSetCookies(
    {
      ok: true,
      cooldownSec: 60,
      expiresInSec: 1200,
      delivery: "queued",
      message: "Nếu email thuộc tài khoản hợp lệ hỗ trợ mã đăng nhập, hệ thống đã gửi mã 6 số có hiệu lực 20 phút.",
    },
    200,
  );
}

/**
 * POST /api/auth/staff-verify-code — Xác thực OTP 6 số cho Giáo viên, cấp thẳng cookie HttpOnly ht-teacher-session
 * và xóa chéo ht-owner-session (0 trả sessionToken ra localStorage).
 */
export async function handleStaffVerifyCodeW2(opts: {
  req: Request;
  ip?: string;
  standaloneDir: string;
  sqlite: Database;
  verifyTeacherOtpAction: (email: string, code: string) => Promise<{
    sessionToken: string;
    teacher: {
      id: number;
      name: string;
      email: string;
      phone: string;
      subject: string;
      province: string;
      school: string;
      status: "pending" | "approved" | "suspended";
      hasPassword: boolean;
    };
  }>;
}): Promise<Response> {
  let body: any;
  try {
    body = await opts.req.json();
  } catch {
    return jsonWithSetCookies({ error: "Dữ liệu gửi lên không phải JSON hợp lệ.", code: "INVALID_JSON" }, 400);
  }
  const email = normalizeStaffEmailW2(body?.email);
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  if (!email || !EMAIL_BASIC_RE.test(email) || !/^\d{6}$/.test(code)) {
    return jsonWithSetCookies({ error: "Mã xác thực không hợp lệ.", code: "INVALID_OTP_INPUT" }, 400);
  }
  const ownerEmail = normalizeStaffEmailW2(process.env.OWNER_EMAIL);
  if (ownerEmail && email === ownerEmail) {
    recordAuthAuditLog(opts.sqlite, {
      eventType: "otp_verify",
      actorRole: "owner",
      accountKeyRaw: email,
      ip: opts.ip,
      outcome: "deny",
      detailCode: "OWNER_OTP_DISALLOWED",
    });
    return jsonWithSetCookies({ error: "Mã xác thực chưa đúng hoặc đã hết hạn.", code: "INVALID_OTP" }, 401);
  }

  try {
    const parsedCreds = parseStaffCredentialsFromRequestW2(opts.req, new URL(opts.req.url));
    const verified = await opts.verifyTeacherOtpAction(email, code);
    if (parsedCreds.ownerToken) {
      revokeOwnerSession(opts.standaloneDir, parsedCreds.ownerToken);
    }
    if (parsedCreds.teacherToken && parsedCreds.teacherToken !== verified.sessionToken) {
      revokeTeacherSessionByTokenSqliteW2(opts.sqlite, parsedCreds.teacherToken);
    }
    const secure = staffCookieSecure();
    const expiresAt = new Date(Date.now() + STAFF_SESSION_TTL_MS);
    recordAuthAuditLog(opts.sqlite, {
      eventType: "otp_verify",
      actorRole: "teacher",
      accountKeyRaw: email,
      ip: opts.ip,
      outcome: "ok",
      detailCode: "STAFF_OTP_COOKIE_ISSUED",
    });
    return jsonWithSetCookies(
      {
        ok: true,
        role: "teacher",
        teacher: verified.teacher,
      },
      200,
      [
        buildStaffSessionSetCookie(TEACHER_COOKIE_NAME, verified.sessionToken, expiresAt, secure),
        buildStaffSessionClearCookie(OWNER_COOKIE_NAME, secure),
        buildStaffSessionClearCookie(STUDENT_COOKIE_NAME, secure),
      ],
    );
  } catch (err) {
    recordAuthAuditLog(opts.sqlite, {
      eventType: "otp_verify",
      actorRole: "teacher",
      accountKeyRaw: email,
      ip: opts.ip,
      outcome: "deny",
      detailCode: "STAFF_OTP_VERIFY_FAILED",
    });
    return jsonWithSetCookies(
      {
        error: err instanceof Error ? err.message : "Mã xác thực chưa đúng hoặc đã hết hạn.",
        code: "INVALID_OTP",
      },
      401,
    );
  }
}

/**
 * POST /api/auth/staff-logout (và dùng chung cho /owner/logout):
 * Thu hồi ngay lập tức cả bản ghi phiên Owner lẫn bản ghi phiên GV trên máy chủ (P0-20)
 * và phát Set-Cookie Max-Age=0 xóa sạch cả hai cookie.
 */
export function handleStaffLogoutW2(opts: {
  req: Request;
  ip?: string;
  standaloneDir: string;
  sqlite: Database;
}): Response {
  const secure = staffCookieSecure();
  const rawCookie = opts.req.headers.get("cookie") ?? "";
  let revokedRole: "owner" | "teacher" | "staff" = "staff";
  for (const part of rawCookie.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx < 0) continue;
    const name = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (name === OWNER_COOKIE_NAME && TOKEN_HEX64_RE.test(val)) {
      revokeOwnerSession(opts.standaloneDir, val.toLowerCase());
      revokedRole = "owner";
    } else if (name === TEACHER_COOKIE_NAME && TOKEN_HEX64_RE.test(val)) {
      revokeTeacherSessionByTokenSqliteW2(opts.sqlite, val.toLowerCase());
      if (revokedRole === "staff") revokedRole = "teacher";
    }
  }
  const xOwner = (opts.req.headers.get("x-owner-token") ?? "").trim();
  if (TOKEN_HEX64_RE.test(xOwner)) {
    revokeOwnerSession(opts.standaloneDir, xOwner.toLowerCase());
    revokedRole = "owner";
  }
  const xTeacher = (opts.req.headers.get("x-teacher-token") ?? "").trim();
  if (TOKEN_HEX64_RE.test(xTeacher)) {
    revokeTeacherSessionByTokenSqliteW2(opts.sqlite, xTeacher.toLowerCase());
    if (revokedRole === "staff") revokedRole = "teacher";
  }

  recordAuthAuditLog(opts.sqlite, {
    eventType: "logout",
    actorRole: revokedRole,
    accountKeyRaw: "staff_logout",
    ip: opts.ip,
    outcome: "ok",
    detailCode: "STAFF_LOGOUT_OK",
  });

  return jsonWithSetCookies(
    { ok: true },
    200,
    [
      buildStaffSessionClearCookie(OWNER_COOKIE_NAME, secure),
      buildStaffSessionClearCookie(TEACHER_COOKIE_NAME, secure),
    ],
  );
}
