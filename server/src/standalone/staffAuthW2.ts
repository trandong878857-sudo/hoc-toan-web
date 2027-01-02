import { safeParseJsonV605, recordHandledCatchV605 } from "../runtimeSafetyV605";
import { createHash, randomBytes } from "node:crypto"; import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import os from "node:os"; import { join } from "node:path"; import type { Database } from "bun:sqlite"; import { eq } from "drizzle-orm";
import * as schema from "../schema"; import { createOwnerSession, isOwnerConfigured, OWNER_COOKIE_NAME, OWNER_SESSION_TTL_MS, ownerConfigDir,
  revokeOwnerSession, verifyOwnerPassword, } from "./owner"; import { recordAuthAuditLog } from "./securityW3";
export const TEACHER_COOKIE_NAME = "ht-teacher-session"; export const STUDENT_COOKIE_NAME = "ht-student-session";
export const STAFF_SESSION_TTL_MS = OWNER_SESSION_TTL_MS; export const UNIFORM_INVALID_CREDENTIALS_MSG = "Email hoặc mật khẩu chưa đúng.";
export const DUMMY_BCRYPT_COST10_HASH = "$2b$10$1GSsiE.xgxZPWl8qhaQxr.RFmLFgGaOR7nJQskCmuNXi7I0A9p8tS"; const AUTH_RATE_WINDOW_MS = 15 * 60 * 1000;
const IP_ACCOUNT_MAX_FAILURES = 5; const IP_SPRAY_MAX_FAILURES = 15; const ACCOUNT_DIST_THRESHOLD = 20; const REQUEST_CODE_COOLDOWN_MS = 60 * 1000;
const REQUEST_CODE_IP_MAX_15M = 15; const TOKEN_HEX64_RE = /^[0-9a-fA-F]{64}$/; const EMAIL_BASIC_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const COOKIE_CTL_RE = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/; const STATE_CHANGING_METHODS_K1 = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const CSRF_EXEMPT_PATHS_K1 = new Set(["/sepay-webhook", "/api/sepay/ipn", "/api/webhooks/sepay"]);
const ALLOWED_SEC_FETCH_SITES_K1 = new Set(["same-origin", "same-site", "none"]); const DEFAULT_KDF_CONCURRENCY = Math.max(1,
  Math.min(4, os.cpus().length <= 2 ? 1 : os.cpus().length - 1),); let activeKdfWorkers = 0; const kdfWaitQueue: Array<() => void> = [];
export async function runWithKdfSemaphore<T>(fn: () => Promise<T>): Promise<T> {
  const limit = Number(process.env.HGHD_KDF_MAX_CONCURRENCY ?? DEFAULT_KDF_CONCURRENCY) || 1; if (activeKdfWorkers >= limit) {
    await new Promise<void>((resolve) => kdfWaitQueue.push(resolve)); }
  activeKdfWorkers += 1; try { await Bun.sleep(0); return await fn(); } finally { activeKdfWorkers -= 1; const next = kdfWaitQueue.shift(); if (next) next(); }
}
export function sha256HexSync(value: string): string { return createHash("sha256").update(value).digest("hex"); }
export function hashClientIpW2(ip: string): string { const clean = (ip || "unknown").trim().toLowerCase();
  return sha256HexSync(`hghd-ip-v105-w2:${clean}`).slice(0, 32); }
export function normalizeStaffEmailW2(raw: unknown): string { if (typeof raw !== "string") return ""; return raw.trim().toLowerCase(); }
export function staffCookieSecure(): boolean { return process.env.OWNER_COOKIE_SECURE !== "0"; }
export function buildStaffSessionSetCookie(cookieName: string, token: string, expiresAt: Date, secure = staffCookieSecure(),): string {
  const maxAge = Math.max(1, Math.floor((expiresAt.getTime() - Date.now()) / 1000)); const parts = [`${cookieName}=${token}`, "HttpOnly", "Path=/",
    "SameSite=Lax", `Max-Age=${maxAge}`, `Expires=${expiresAt.toUTCString()}`,]; if (secure) parts.push("Secure"); return parts.join("; "); }
export function buildStaffSessionClearCookie(cookieName: string, secure = staffCookieSecure(),): string { const parts = [`${cookieName}=`, "HttpOnly", "Path=/",
    "SameSite=Lax", "Max-Age=0", "Expires=Thu, 01 Jan 1970 00:00:00 GMT",]; if (secure) parts.push("Secure"); return parts.join("; "); }
export function jsonWithSetCookies(body: unknown, status = 200, setCookies: string[] = [], extraHeaders: Record<string, string> = {},): Response {
  const headers = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store", ...extraHeaders, });
  for (const sc of setCookies) { if (sc) headers.append("set-cookie", sc); }
  return new Response(JSON.stringify(body), { status, headers }); }
export function appendCookiesAndHeadersToResponse(resp: Response, setCookies: string[] = [], extraHeaders: Record<string, string> = {},): Response {
  if (setCookies.length === 0 && Object.keys(extraHeaders).length === 0) { return resp; }
  const headers = new Headers(resp.headers); for (const [k, v] of Object.entries(extraHeaders)) { headers.set(k, v); }
  for (const sc of setCookies) { if (sc) headers.append("set-cookie", sc); }
  return new Response(resp.body, { status: resp.status, statusText: resp.statusText, headers, }); }
export function ensureWave2AuthSchema(sqlite: Database): void { sqlite.exec(`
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
    CREATE TABLE IF NOT EXISTS owner_session_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      session_epoch INTEGER NOT NULL DEFAULT 1,
      password_fingerprint TEXT NOT NULL DEFAULT '',
      updated_at_ms INTEGER NOT NULL DEFAULT 0
    );
  `); }
function readOwnerPasswordFingerprintW2(standaloneDir?: string): string | null { try { const dir = ownerConfigDir(standaloneDir || process.cwd());
    const p = join(dir, "owner.json"); if (!existsSync(p)) return null; const parsed = safeParseJsonV605(readFileSync(p, "utf-8")) as { passwordHash?: unknown };
    if (typeof parsed?.passwordHash !== "string" || !parsed.passwordHash) return null; return sha256HexSync(parsed.passwordHash); } catch { return null; } }
export function getCurrentOwnerSessionEpochW2(sqlite: Database, standaloneDir?: string): number { ensureWave2AuthSchema(sqlite);
  const pwFp = readOwnerPasswordFingerprintW2(standaloneDir) ?? ""; const nowMs = Date.now(); const row = sqlite
    .query(`SELECT session_epoch AS ep, password_fingerprint AS fp FROM owner_session_state WHERE id = 1 LIMIT 1`) .get() as { ep: number; fp: string } | null;
  if (!row) { sqlite .query(`INSERT OR IGNORE INTO owner_session_state (id, session_epoch, password_fingerprint, updated_at_ms)
         VALUES (1, 1, ?, ?)`,) .run(pwFp, nowMs); return 1; }
  const curEpoch = Math.max(1, Number(row.ep ?? 1)); if (pwFp && row.fp && row.fp !== pwFp) { const nextEpoch = curEpoch + 1; sqlite .query(
        `UPDATE owner_session_state
         SET session_epoch = ?, password_fingerprint = ?, updated_at_ms = ?
         WHERE id = 1`,) .run(nextEpoch, pwFp, nowMs); return nextEpoch; }
  if (pwFp && !row.fp) { sqlite .query(`UPDATE owner_session_state SET password_fingerprint = ?, updated_at_ms = ? WHERE id = 1`) .run(pwFp, nowMs); }
  return curEpoch; }
export function bumpOwnerSessionEpochW2(sqlite: Database, standaloneDir?: string): number { const cur = getCurrentOwnerSessionEpochW2(sqlite, standaloneDir);
  const next = cur + 1; const pwFp = readOwnerPasswordFingerprintW2(standaloneDir) ?? ""; sqlite .query(`UPDATE owner_session_state
       SET session_epoch = ?, password_fingerprint = CASE WHEN ? != '' THEN ? ELSE password_fingerprint END, updated_at_ms = ?
       WHERE id = 1`,) .run(next, pwFp, pwFp, Date.now()); return next; }
interface OwnerSessionEntryWithEpoch { tokenHash: string; expiresAt: string; sessionEpoch?: number; }
function readOwnerSessionsFileW2(standaloneDir: string): OwnerSessionEntryWithEpoch[] { try {
    const path = join(ownerConfigDir(standaloneDir), "owner-sessions.json"); if (!existsSync(path)) return [];
    const parsed = safeParseJsonV605(readFileSync(path, "utf-8")) as { sessions?: OwnerSessionEntryWithEpoch[] };
    return Array.isArray(parsed?.sessions) ? parsed.sessions : []; } catch { return []; } }
function writeOwnerSessionsFileW2(standaloneDir: string, sessions: OwnerSessionEntryWithEpoch[]): void { const dir = ownerConfigDir(standaloneDir);
  mkdirSync(dir, { recursive: true }); const path = join(dir, "owner-sessions.json"); const tmp = `${path}.tmp-${process.pid}-${Date.now()}`;
  writeFileSync(tmp, JSON.stringify({ sessions }, null, 2), { mode: 0o600 }); try { chmodSync(tmp, 0o600); } catch (_errV605) { recordHandledCatchV605(_errV605); }
  renameSync(tmp, path); try { chmodSync(path, 0o600); } catch (_errV605) { recordHandledCatchV605(_errV605); } }
export function createOwnerSessionWithEpochW2(standaloneDir: string, sqlite: Database,): { token: string; expiresAt: Date; sessionEpoch: number } {
  const epoch = getCurrentOwnerSessionEpochW2(sqlite, standaloneDir); const created = createOwnerSession(standaloneDir);
  const tokenHash = sha256HexSync(created.token); const sessions = readOwnerSessionsFileW2(standaloneDir).map((s) =>
    s.tokenHash === tokenHash ? { ...s, sessionEpoch: epoch } : s,); writeOwnerSessionsFileW2(standaloneDir, sessions);
  return { ...created, sessionEpoch: epoch }; }
export function verifyOwnerSessionDetailedW2(standaloneDir: string, sqlite: Database | null | undefined, token: string | null | undefined,):
  | { valid: true; sessionEpoch: number } | { valid: false; code: "SESSION_EXPIRED" | "SESSION_REVOKED" | "NOT_FOUND" } {
  if (!token || !TOKEN_HEX64_RE.test(token)) { return { valid: false, code: "NOT_FOUND" }; }
  if (!isOwnerConfigured(standaloneDir)) { return { valid: false, code: "SESSION_REVOKED" }; }
  const tokenHash = sha256HexSync(token.toLowerCase()); const sessions = readOwnerSessionsFileW2(standaloneDir);
  const hit = sessions.find((s) => s.tokenHash === tokenHash); if (!hit) { return { valid: false, code: "NOT_FOUND" }; }
  if (new Date(hit.expiresAt).getTime() <= Date.now()) { return { valid: false, code: "SESSION_EXPIRED" }; }
  const rowEpoch = Math.max(1, Number(hit.sessionEpoch ?? 1)); if (sqlite) { const currentEpoch = getCurrentOwnerSessionEpochW2(sqlite, standaloneDir);
    if (rowEpoch !== currentEpoch) { return { valid: false, code: "SESSION_REVOKED" }; } }
  return { valid: true, sessionEpoch: rowEpoch }; }
interface RateLimitRow { scope_type: string; scope_key: string; failures: number; distinct_counter: number; window_started_at_ms: number;
  last_failure_at_ms: number; locked_until_ms: number | null; throttle_delay_ms: number; distributed_alert: number; distinct_peers_json: string; }
export interface PreAuthLockCheckResult { blocked: boolean; status: 429 | 200; retryAfterSec: number; code?: "AUTH_IP_SPRAY_LOCKED" | "AUTH_IP_ACCOUNT_LOCKED";
  error?: string; throttleDelayMs: number; throttleStep: number; distributedAlert: boolean; }
export function computeAccountProgressiveDelayMs(failures: number): { delayMs: number; step: number; alert: boolean; } {
  if (failures < ACCOUNT_DIST_THRESHOLD) { return { delayMs: 0, step: 0, alert: false }; }
  const step = failures - ACCOUNT_DIST_THRESHOLD + 1; const delayMs = Math.min(2000, 150 * Math.pow(2, Math.min(4, step - 1)));
  return { delayMs, step, alert: true }; }
function readActiveRateRow(sqlite: Database, scopeType: string, scopeKey: string, nowMs: number, windowMs = AUTH_RATE_WINDOW_MS,): RateLimitRow | null {
  const row = sqlite .query(`SELECT scope_type, scope_key, failures, distinct_counter, window_started_at_ms,
              last_failure_at_ms, locked_until_ms, throttle_delay_ms, distributed_alert, distinct_peers_json
       FROM auth_rate_limits
       WHERE scope_type = ? AND scope_key = ?
       LIMIT 1`,) .get(scopeType, scopeKey) as RateLimitRow | null; if (!row) return null;
  const lockActive = row.locked_until_ms !== null && row.locked_until_ms > nowMs; const inWindow = nowMs - row.window_started_at_ms < windowMs;
  if (!lockActive && !inWindow) { sqlite .query(`DELETE FROM auth_rate_limits WHERE scope_type = ? AND scope_key = ?`) .run(scopeType, scopeKey); return null; }
  return row; }
export function checkPasswordRateLimitPreVerifyW2(sqlite: Database, ip: string, audience: "staff" | "student", normalizedEmail: string, nowMs = Date.now(),
): PreAuthLockCheckResult { ensureWave2AuthSchema(sqlite); const ipHash = hashClientIpW2(ip); const accountKey = `${audience}:${normalizedEmail}`;
  const sprayRow = readActiveRateRow(sqlite, "ip_spray", ipHash, nowMs); if (sprayRow?.locked_until_ms && sprayRow.locked_until_ms > nowMs) {
    const retryAfterSec = Math.max(1, Math.ceil((sprayRow.locked_until_ms - nowMs) / 1000)); return { blocked: true, status: 429, retryAfterSec,
      code: "AUTH_IP_SPRAY_LOCKED", error: "Phát hiện quá nhiều lượt đăng nhập thất bại từ địa chỉ mạng này. Hãy thử lại sau 15 phút.", throttleDelayMs: 0,
      throttleStep: 0, distributedAlert: false, }; }
  const pairKey = `${ipHash}:${accountKey}`; const pairRow = readActiveRateRow(sqlite, "ip_account", pairKey, nowMs);
  if (pairRow?.locked_until_ms && pairRow.locked_until_ms > nowMs) { const retryAfterSec = Math.max(1, Math.ceil((pairRow.locked_until_ms - nowMs) / 1000));
    return { blocked: true, status: 429, retryAfterSec, code: "AUTH_IP_ACCOUNT_LOCKED",
      error: "Tạm khóa đăng nhập mật khẩu từ thiết bị/mạng này trong 15 phút do nhập sai nhiều lần.", throttleDelayMs: 0, throttleStep: 0,
      distributedAlert: false, }; }
  const distRow = readActiveRateRow(sqlite, "account_dist", accountKey, nowMs); if (distRow && distRow.failures >= ACCOUNT_DIST_THRESHOLD) {
    const prog = computeAccountProgressiveDelayMs(distRow.failures + 1); return { blocked: false, status: 200, retryAfterSec: 0, throttleDelayMs: prog.delayMs,
      throttleStep: prog.step, distributedAlert: true, }; }
  return { blocked: false, status: 200, retryAfterSec: 0, throttleDelayMs: 0, throttleStep: 0, distributedAlert: false, }; }
export interface PostFailureRateResult { ipAccountFailures: number; ipAccountLockedUntilMs: number | null; ipSprayFailures: number; ipSprayLockedNow: boolean;
  ipSprayRetryAfterSec: number; accountDistFailures: number; accountDistDistinctIps: number; throttleDelayMs: number; throttleStep: number;
  distributedAlert: boolean; }
export function recordPasswordFailureW2(sqlite: Database, ip: string, audience: "staff" | "student", normalizedEmail: string, nowMs = Date.now(),
): PostFailureRateResult { ensureWave2AuthSchema(sqlite); const ipHash = hashClientIpW2(ip); const accountKey = `${audience}:${normalizedEmail}`;
  const pairKey = `${ipHash}:${accountKey}`; let out!: PostFailureRateResult; const tx = sqlite.transaction(() => {
    const curPair = readActiveRateRow(sqlite, "ip_account", pairKey, nowMs); const pairFailures = (curPair?.failures ?? 0) + 1;
    const pairStart = curPair?.window_started_at_ms ?? nowMs; const pairLock =
      pairFailures >= IP_ACCOUNT_MAX_FAILURES ? nowMs + AUTH_RATE_WINDOW_MS : curPair?.locked_until_ms ?? null; sqlite .query(`INSERT INTO auth_rate_limits
          (scope_type, scope_key, failures, distinct_counter, window_started_at_ms, last_failure_at_ms, locked_until_ms, throttle_delay_ms, distributed_alert, distinct_peers_json)
         VALUES ('ip_account', ?, ?, 1, ?, ?, ?, 0, 0, '[]')
         ON CONFLICT(scope_type, scope_key) DO UPDATE SET
           failures = excluded.failures,
           window_started_at_ms = excluded.window_started_at_ms,
           last_failure_at_ms = excluded.last_failure_at_ms,
           locked_until_ms = excluded.locked_until_ms`,) .run(pairKey, pairFailures, pairStart, nowMs, pairLock);
    const curSpray = readActiveRateRow(sqlite, "ip_spray", ipHash, nowMs); let sprayPeers: string[] = []; try {
      sprayPeers = curSpray ? (safeParseJsonV605(curSpray.distinct_peers_json) as string[]) : []; } catch { sprayPeers = []; }
    if (!sprayPeers.includes(accountKey) && sprayPeers.length < 64) { sprayPeers.push(accountKey); }
    const sprayFailures = (curSpray?.failures ?? 0) + 1; const sprayStart = curSpray?.window_started_at_ms ?? nowMs; const sprayLock =
      sprayFailures >= IP_SPRAY_MAX_FAILURES ? nowMs + AUTH_RATE_WINDOW_MS : curSpray?.locked_until_ms ?? null; sqlite .query(`INSERT INTO auth_rate_limits
          (scope_type, scope_key, failures, distinct_counter, window_started_at_ms, last_failure_at_ms, locked_until_ms, throttle_delay_ms, distributed_alert, distinct_peers_json)
         VALUES ('ip_spray', ?, ?, ?, ?, ?, ?, 0, 0, ?)
         ON CONFLICT(scope_type, scope_key) DO UPDATE SET
           failures = excluded.failures,
           distinct_counter = excluded.distinct_counter,
           window_started_at_ms = excluded.window_started_at_ms,
           last_failure_at_ms = excluded.last_failure_at_ms,
           locked_until_ms = excluded.locked_until_ms,
           distinct_peers_json = excluded.distinct_peers_json`,)
      .run(ipHash, sprayFailures, sprayPeers.length, sprayStart, nowMs, sprayLock, JSON.stringify(sprayPeers));
    const curDist = readActiveRateRow(sqlite, "account_dist", accountKey, nowMs); let distIps: string[] = []; try {
      distIps = curDist ? (safeParseJsonV605(curDist.distinct_peers_json) as string[]) : []; } catch { distIps = []; }
    if (!distIps.includes(ipHash) && distIps.length < 128) { distIps.push(ipHash); }
    const distFailures = (curDist?.failures ?? 0) + 1; const distStart = curDist?.window_started_at_ms ?? nowMs;
    const prog = computeAccountProgressiveDelayMs(distFailures); sqlite .query(`INSERT INTO auth_rate_limits
          (scope_type, scope_key, failures, distinct_counter, window_started_at_ms, last_failure_at_ms, locked_until_ms, throttle_delay_ms, distributed_alert, distinct_peers_json)
         VALUES ('account_dist', ?, ?, ?, ?, ?, NULL, ?, ?, ?)
         ON CONFLICT(scope_type, scope_key) DO UPDATE SET
           failures = excluded.failures,
           distinct_counter = excluded.distinct_counter,
           window_started_at_ms = excluded.window_started_at_ms,
           last_failure_at_ms = excluded.last_failure_at_ms,
           throttle_delay_ms = excluded.throttle_delay_ms,
           distributed_alert = excluded.distributed_alert,
           distinct_peers_json = excluded.distinct_peers_json`,) .run(accountKey, distFailures, distIps.length, distStart, nowMs, prog.delayMs,
        prog.alert ? 1 : 0, JSON.stringify(distIps),); const sprayLockedNow = sprayLock !== null && sprayLock > nowMs && sprayFailures >= IP_SPRAY_MAX_FAILURES;
    out = { ipAccountFailures: pairFailures, ipAccountLockedUntilMs: pairLock, ipSprayFailures: sprayFailures, ipSprayLockedNow: sprayLockedNow,
      ipSprayRetryAfterSec: sprayLock ? Math.max(1, Math.ceil((sprayLock - nowMs) / 1000)) : 0, accountDistFailures: distFailures,
      accountDistDistinctIps: distIps.length, throttleDelayMs: prog.delayMs, throttleStep: prog.step, distributedAlert: prog.alert, }; }); tx(); return out; }
export function clearPasswordFailuresForIpAccountW2(sqlite: Database, ip: string, audience: "staff" | "student", normalizedEmail: string,): void {
  ensureWave2AuthSchema(sqlite); const ipHash = hashClientIpW2(ip); const pairKey = `${ipHash}:${audience}:${normalizedEmail}`; sqlite
    .query(`DELETE FROM auth_rate_limits WHERE scope_type = 'ip_account' AND scope_key = ?`) .run(pairKey); }
export interface CodeRequestRateLimitResultW2 { allowed: boolean; status: 200 | 429; retryAfterSec: number;
  code?: "OTP_COOLDOWN_ACTIVE" | "OTP_IP_RATE_LIMITED"; error?: string; }
export function checkAndRecordCodeRequestRateLimitW2(sqlite: Database, ip: string, audience: "staff" | "student", normalizedEmail: string, nowMs = Date.now(),
): CodeRequestRateLimitResultW2 { ensureWave2AuthSchema(sqlite); const ipHash = hashClientIpW2(ip);
  const cdKey = `${audience}:otp_cd:${ipHash}:${normalizedEmail}`;
  const cdRow = readActiveRateRow(sqlite, "otp_cooldown", cdKey, nowMs, REQUEST_CODE_COOLDOWN_MS);
  if (cdRow && nowMs - cdRow.window_started_at_ms < REQUEST_CODE_COOLDOWN_MS) { const retrySec = Math.max(1,
      Math.ceil((REQUEST_CODE_COOLDOWN_MS - (nowMs - cdRow.window_started_at_ms)) / 1000),); return { allowed: false, status: 429, retryAfterSec: retrySec,
      code: "OTP_COOLDOWN_ACTIVE", error: `Yêu cầu gửi mã quá nhanh. Hãy đợi ${retrySec} giây rồi thử lại.`, }; }
  const ipKey = `${audience}:${ipHash}`; const ipOtpRow = readActiveRateRow(sqlite, "otp_ip", ipKey, nowMs, AUTH_RATE_WINDOW_MS);
  if ((ipOtpRow?.failures ?? 0) >= REQUEST_CODE_IP_MAX_15M) { const retrySec = Math.max(1,
      Math.ceil((AUTH_RATE_WINDOW_MS - (nowMs - (ipOtpRow?.window_started_at_ms ?? nowMs))) / 1000),); return { allowed: false, status: 429,
      retryAfterSec: retrySec, code: "OTP_IP_RATE_LIMITED", error: "Địa chỉ mạng này đã yêu cầu quá nhiều mã xác thực. Hãy thử lại sau ít phút.", }; }
  const tx = sqlite.transaction(() => { sqlite .query(`INSERT INTO auth_rate_limits
          (scope_type, scope_key, failures, distinct_counter, window_started_at_ms, last_failure_at_ms, locked_until_ms, throttle_delay_ms, distributed_alert, distinct_peers_json)
         VALUES ('otp_cooldown', ?, 1, 1, ?, ?, NULL, 0, 0, '[]')
         ON CONFLICT(scope_type, scope_key) DO UPDATE SET
           failures = auth_rate_limits.failures + 1,
           window_started_at_ms = excluded.window_started_at_ms,
           last_failure_at_ms = excluded.last_failure_at_ms`,) .run(cdKey, nowMs, nowMs); const ipStart = ipOtpRow?.window_started_at_ms ?? nowMs; sqlite
      .query(`INSERT INTO auth_rate_limits
          (scope_type, scope_key, failures, distinct_counter, window_started_at_ms, last_failure_at_ms, locked_until_ms, throttle_delay_ms, distributed_alert, distinct_peers_json)
         VALUES ('otp_ip', ?, ?, 1, ?, ?, NULL, 0, 0, '[]')
         ON CONFLICT(scope_type, scope_key) DO UPDATE SET
           failures = excluded.failures,
           window_started_at_ms = excluded.window_started_at_ms,
           last_failure_at_ms = excluded.last_failure_at_ms`,) .run(ipKey, (ipOtpRow?.failures ?? 0) + 1, ipStart, nowMs); }); tx();
  return { allowed: true, status: 200, retryAfterSec: 0 }; }
export function checkIpSprayLockPreVerifyW2(sqlite: Database, ip: string, nowMs = Date.now(),
): { blocked: boolean; status: 200 | 429; retryAfterSec: number; code?: "AUTH_IP_SPRAY_LOCKED"; error?: string } { ensureWave2AuthSchema(sqlite);
  const ipHash = hashClientIpW2(ip); const sprayRow = readActiveRateRow(sqlite, "ip_spray", ipHash, nowMs);
  if (sprayRow?.locked_until_ms && sprayRow.locked_until_ms > nowMs) { const retryAfterSec = Math.max(1, Math.ceil((sprayRow.locked_until_ms - nowMs) / 1000));
    return { blocked: true, status: 429, retryAfterSec, code: "AUTH_IP_SPRAY_LOCKED",
      error: "Phát hiện quá nhiều lượt xác thực thất bại từ địa chỉ mạng này. Hãy thử lại sau 15 phút.", }; }
  return { blocked: false, status: 200, retryAfterSec: 0 }; }
export function recordOtpVerifyFailureW2(sqlite: Database, ip: string, audience: "staff" | "student", normalizedEmail: string, nowMs = Date.now(),
): { ipVerifyFailures: number; ipSprayLockedNow: boolean; ipSprayRetryAfterSec: number } { ensureWave2AuthSchema(sqlite); const ipHash = hashClientIpW2(ip);
  const accountKey = `${audience}:${normalizedEmail}`; const verifyKey = `${audience}:${ipHash}`;
  let out = { ipVerifyFailures: 0, ipSprayLockedNow: false, ipSprayRetryAfterSec: 0 }; const tx = sqlite.transaction(() => {
    const curOtpIp = readActiveRateRow(sqlite, "otp_verify_ip", verifyKey, nowMs); const otpFailures = (curOtpIp?.failures ?? 0) + 1;
    const otpStart = curOtpIp?.window_started_at_ms ?? nowMs; sqlite .query(`INSERT INTO auth_rate_limits
          (scope_type, scope_key, failures, distinct_counter, window_started_at_ms, last_failure_at_ms, locked_until_ms, throttle_delay_ms, distributed_alert, distinct_peers_json)
         VALUES ('otp_verify_ip', ?, ?, 1, ?, ?, NULL, 0, 0, '[]')
         ON CONFLICT(scope_type, scope_key) DO UPDATE SET
           failures = excluded.failures,
           window_started_at_ms = excluded.window_started_at_ms,
           last_failure_at_ms = excluded.last_failure_at_ms`,) .run(verifyKey, otpFailures, otpStart, nowMs);
    const curSpray = readActiveRateRow(sqlite, "ip_spray", ipHash, nowMs); let sprayPeers: string[] = []; try {
      sprayPeers = curSpray ? (safeParseJsonV605(curSpray.distinct_peers_json) as string[]) : []; } catch { sprayPeers = []; }
    if (!sprayPeers.includes(accountKey) && sprayPeers.length < 64) { sprayPeers.push(accountKey); }
    const sprayFailures = (curSpray?.failures ?? 0) + 1; const sprayStart = curSpray?.window_started_at_ms ?? nowMs; const sprayLock =
      sprayFailures >= IP_SPRAY_MAX_FAILURES ? nowMs + AUTH_RATE_WINDOW_MS : curSpray?.locked_until_ms ?? null; sqlite .query(`INSERT INTO auth_rate_limits
          (scope_type, scope_key, failures, distinct_counter, window_started_at_ms, last_failure_at_ms, locked_until_ms, throttle_delay_ms, distributed_alert, distinct_peers_json)
         VALUES ('ip_spray', ?, ?, ?, ?, ?, ?, 0, 0, ?)
         ON CONFLICT(scope_type, scope_key) DO UPDATE SET
           failures = excluded.failures,
           distinct_counter = excluded.distinct_counter,
           window_started_at_ms = excluded.window_started_at_ms,
           last_failure_at_ms = excluded.last_failure_at_ms,
           locked_until_ms = excluded.locked_until_ms,
           distinct_peers_json = excluded.distinct_peers_json`,)
      .run(ipHash, sprayFailures, sprayPeers.length, sprayStart, nowMs, sprayLock, JSON.stringify(sprayPeers)); out = { ipVerifyFailures: otpFailures,
      ipSprayLockedNow: sprayLock !== null && sprayLock > nowMs && sprayFailures >= IP_SPRAY_MAX_FAILURES,
      ipSprayRetryAfterSec: sprayLock ? Math.max(1, Math.ceil((sprayLock - nowMs) / 1000)) : 0, }; }); tx(); return out; }
function normalizeOriginStringK1(raw: string): string | null { const trimmed = raw.trim(); if (!trimmed || trimmed.toLowerCase() === "null") return null; try {
    const parsed = new URL(trimmed); if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null; return parsed.origin.toLowerCase(); } catch {
    return null; } }
export function isAllowedCsrfOriginK1(rawOriginOrReferer: string, reqUrl: URL): boolean { const normalized = normalizeOriginStringK1(rawOriginOrReferer);
  if (!normalized) return false; const allowed = new Set<string>(["https://hocgihocdi.online",
    "https://www.hocgihocdi.online",
  ]); const envOrigin = normalizeOriginStringK1(process.env.PUBLIC_ORIGIN ?? ""); if (envOrigin) allowed.add(envOrigin);
  if (allowed.has(normalized)) return true; const reqHost = reqUrl.hostname.toLowerCase(); const isLocalOrTest = reqHost === "127.0.0.1" ||
    reqHost === "localhost" || process.env.NODE_ENV !== "production"; if (isLocalOrTest) { try { const parsed = new URL(normalized); if (
        parsed.protocol === "http:" && (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost")) { return true; } } catch { return false; } }
  return false; }
export type StructuralCsrfResultK1 = | { ok: true; hasValidBrowserOrigin: boolean } | { ok: false; response: Response };
export function checkStructuralCsrfK1(opts: { req: Request; url: URL; ip: string; sqlite?: Database | null; }): StructuralCsrfResultK1 {
  const method = opts.req.method.toUpperCase(); const pathname = opts.url.pathname; const origin = (opts.req.headers.get("origin") ?? "").trim();
  const referer = (opts.req.headers.get("referer") ?? "").trim(); const secFetchSite = (opts.req.headers.get("sec-fetch-site") ?? "").trim().toLowerCase();
  const hasValidBrowserOrigin = (origin.length > 0 && isAllowedCsrfOriginK1(origin, opts.url)) ||
    (origin.length === 0 && referer.length > 0 && isAllowedCsrfOriginK1(referer, opts.url)); if (!STATE_CHANGING_METHODS_K1.has(method)) {
    return { ok: true, hasValidBrowserOrigin }; }
  if (CSRF_EXEMPT_PATHS_K1.has(pathname)) { return { ok: true, hasValidBrowserOrigin: false }; }
  const deny = (code: "CSRF_HEADER_REQUIRED" | "CSRF_CROSS_SITE" | "CSRF_ORIGIN_MISMATCH" | "CSRF_REFERER_MISMATCH", message: string,
  ): StructuralCsrfResultK1 => { recordAuthAuditLog(opts.sqlite, { eventType: "csrf_blocked",
      actorRole: (opts.req.headers.get("cookie") ?? "").includes("ht-") ? "cookie_session" : "guest", accountKeyRaw: pathname, ip: opts.ip, outcome: "deny",
      detailCode: code, }); return { ok: false, response: new Response(JSON.stringify({ error: message, code }), { status: 403, headers: {
          "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", }, }), }; };
  if (secFetchSite.length > 0 && !ALLOWED_SEC_FETCH_SITES_K1.has(secFetchSite)) {
    return deny("CSRF_CROSS_SITE", "Yêu cầu xuyên trang bị từ chối bởi chính sách bảo vệ phiên."); }
  if (origin.length > 0) { if (origin.toLowerCase() === "null" || !isAllowedCsrfOriginK1(origin, opts.url)) {
      return deny("CSRF_ORIGIN_MISMATCH", "Yêu cầu bị từ chối do nguồn gốc (Origin) không khớp."); } } else if (referer.length > 0) {
    if (!isAllowedCsrfOriginK1(referer, opts.url)) { return deny("CSRF_REFERER_MISMATCH", "Yêu cầu bị từ chối do nguồn gốc (Referer) không khớp."); } }
  const isStrictWriteRoute = pathname === "/actions" || pathname === "/api/actions" || pathname.startsWith("/api/action/") || pathname.startsWith("/api/docx-shuffle/") || pathname.startsWith("/owner/") ||
    pathname.startsWith("/api/auth/") || pathname.startsWith("/api/mathtype/") || pathname.startsWith("/api/showroom/") ||
    pathname.startsWith("/api/classroom-v5/") || pathname === "/auth/webauthn/approve-challenge"; if (isStrictWriteRoute) {
    const contentType = (opts.req.headers.get("content-type") ?? "").trim().toLowerCase();
    const xRequestId = (opts.req.headers.get("x-request-id") ?? "").trim(); const xRequestedWith = (opts.req.headers.get("x-requested-with") ?? "").trim();
    const xHghdClient = (opts.req.headers.get("x-hghd-client") ?? "").trim();
    const hasCustomHeader = xRequestId.length > 0 || xRequestedWith.length > 0 || xHghdClient.length > 0; const isMultipartShuffleUpload =
      pathname === "/api/docx-shuffle/analyze" || pathname === "/api/docx-shuffle/shuffle" || pathname === "/api/mathtype/convert-docx";
    const isBodylessShuffleUnlock = /^\/api\/docx-shuffle\/jobs\/(docx|tex)\/[0-9a-f]{16}\/unlock$/.test(pathname);
    const contentTypeOk = isMultipartShuffleUpload ? contentType.includes("application/json") || contentType.includes("multipart/form-data")
      : isBodylessShuffleUnlock ? contentType.includes("application/json") || contentType === ""
        : contentType.includes("application/json"); if (!contentTypeOk || !hasCustomHeader) { return deny("CSRF_HEADER_REQUIRED",
        "Thiếu tiêu đề bảo vệ bắt buộc (Content-Type: application/json và X-Request-Id hoặc X-Requested-With).",); } }
  return { ok: true, hasValidBrowserOrigin }; }
export const PAT_ALLOWED_SCOPES_K1 = ["exam:manage", "link:manage", "reminder:send"] as const; export type PatScopeK1 = (typeof PAT_ALLOWED_SCOPES_K1)[number];
const PAT_SCOPE_ACTION_MAP_K1: Record<PatScopeK1, Set<string>> = { "reminder:send": new Set(["sendDuePushReminders", "sendExamReminders"]),
  "exam:manage": new Set(["listQuestionBank", "getGeneratedExam", "generateExamFromMatrix", "generateExam", "saveMatrix", "saveExamMatrix",
    "deleteGeneratedExam",]), "link:manage": new Set(["createExamShareLink", "updateExamShareLink", "listExamShareLinks", "getExamLinkResults",]), };
export function isActionAllowedByPatScopesK1(principalKind: "owner" | "teacher", scopes: string[],
  routeKind: "actions" | "shuffle_teacher" | "shuffle_owner_admin", actionName?: string,): boolean { if (routeKind !== "actions" || !actionName) return false;
  for (const rawScope of scopes) { if (rawScope === "reminder:send") { if (principalKind !== "owner") continue;
      if (PAT_SCOPE_ACTION_MAP_K1["reminder:send"].has(actionName)) return true; } else if (rawScope === "exam:manage") {
      if (PAT_SCOPE_ACTION_MAP_K1["exam:manage"].has(actionName)) return true; } else if (rawScope === "link:manage") {
      if (PAT_SCOPE_ACTION_MAP_K1["link:manage"].has(actionName)) return true; } }
  return false; }
export interface ParsedRequestCredentialsW2 { malformed: boolean; malformedReason?: string; bearerMalformed: boolean; bearerMalformedReason?: string;
  clearOwnerCookie: boolean; clearTeacherCookie: boolean; hasStaffCookieHeader: boolean; hasNonEmptyStaffCookie: boolean; authorizationPresent: boolean;
  hasNonEmptyBearer: boolean; cookieOwnerToken: string | null; cookieTeacherToken: string | null; headerOwnerToken: string | null;
  legacyTeacherToken: string | null; bearerHexToken: string | null; ownerToken: string | null; teacherToken: string | null; cliPatToken: string | null;
  hasExplicitLegacyTeacherHeaderOrArg: boolean; }
export const CLI_PAT_RE = /^hghd_pat_[A-Za-z0-9_-]{20,80}$/; export function parseStaffCredentialsFromRequestW2(req: Request, url: URL,
  bodyTeacherToken?: unknown,): ParsedRequestCredentialsW2 { const rawCookie = req.headers.get("cookie"); let clearOwnerCookie = false;
  let clearTeacherCookie = false; let malformed = false; let malformedReason: string | undefined; let bearerMalformed = false;
  let bearerMalformedReason: string | undefined; let hasStaffCookieHeader = false; let hasNonEmptyStaffCookie = false; const ownerCookies: string[] = [];
  const teacherCookies: string[] = []; if (rawCookie !== null) { for (const part of rawCookie.split(";")) { const eqIdx = part.indexOf("=");
      if (eqIdx < 0) continue; const name = part.slice(0, eqIdx).trim(); if (name !== OWNER_COOKIE_NAME && name !== TEACHER_COOKIE_NAME) continue;
      const val = part.slice(eqIdx + 1).trim(); if (val.length > 0) { hasNonEmptyStaffCookie = true; break; } }
    if (COOKIE_CTL_RE.test(rawCookie)) { hasStaffCookieHeader = rawCookie.includes(OWNER_COOKIE_NAME) || rawCookie.includes(TEACHER_COOKIE_NAME);
      malformed = true; malformedReason = "COOKIE_CONTROL_CHARS"; clearOwnerCookie = true; clearTeacherCookie = true; } else {
      for (const part of rawCookie.split(";")) { const trimmed = part.trim(); if (!trimmed) continue; const eqIdx = trimmed.indexOf("=");
        if (eqIdx < 0) continue; const name = trimmed.slice(0, eqIdx).trim(); const val = trimmed.slice(eqIdx + 1).trim(); if (name === OWNER_COOKIE_NAME) {
          hasStaffCookieHeader = true; if (!TOKEN_HEX64_RE.test(val)) { malformed = true; malformedReason = "MALFORMED_OWNER_COOKIE"; clearOwnerCookie = true;
          } else { ownerCookies.push(val.toLowerCase()); } } else if (name === TEACHER_COOKIE_NAME) { hasStaffCookieHeader = true;
          if (!TOKEN_HEX64_RE.test(val)) { malformed = true; malformedReason = "MALFORMED_TEACHER_COOKIE"; clearTeacherCookie = true; } else {
            teacherCookies.push(val.toLowerCase()); } } } } }
  if (new Set(ownerCookies).size > 1) { malformed = true; malformedReason = "DUPLICATE_CONFLICTING_OWNER_COOKIES"; clearOwnerCookie = true; }
  if (new Set(teacherCookies).size > 1) { malformed = true; malformedReason = "DUPLICATE_CONFLICTING_TEACHER_COOKIES"; clearTeacherCookie = true; }
  const xOwnerHeader = req.headers.get("x-owner-token"); let headerOwnerToken: string | null = null;
  if (xOwnerHeader !== null && xOwnerHeader.trim().length > 0) { const v = xOwnerHeader.trim(); if (!TOKEN_HEX64_RE.test(v)) { malformed = true;
      malformedReason = "MALFORMED_X_OWNER_HEADER"; clearOwnerCookie = true; } else { headerOwnerToken = v.toLowerCase(); } }
  const xTeacherHeader = req.headers.get("x-teacher-token"); const authHeader = req.headers.get("authorization");
  const queryTeacherToken = url.searchParams.get("teacherToken"); let legacyTeacherToken: string | null = null; let cliPatToken: string | null = null;
  let bearerHexToken: string | null = null; let hasExplicitLegacyTeacherHeaderOrArg = false; const trimmedAuthHeader = authHeader?.trim() ?? "";
  const authorizationPresent = trimmedAuthHeader.length > 0; const bearerAnyMatch = authorizationPresent ? /^Bearer\s+(.+)$/i.exec(trimmedAuthHeader) : null;
  const hasNonEmptyBearer = Boolean(bearerAnyMatch && bearerAnyMatch[1]!.trim().length > 0); if (authorizationPresent) {
    const m = /^Bearer\s+(\S+)$/i.exec(trimmedAuthHeader); if (!m) { bearerMalformed = true; bearerMalformedReason = "MALFORMED_AUTHORIZATION_BEARER";
    } else if (CLI_PAT_RE.test(m[1]!)) { cliPatToken = m[1]!; } else if (TOKEN_HEX64_RE.test(m[1]!)) { bearerHexToken = m[1]!.toLowerCase(); } else {
      bearerMalformed = true; bearerMalformedReason = m[1]!.startsWith("hghd_pat_") ? "MALFORMED_PAT_FORMAT"
        : "MALFORMED_AUTHORIZATION_BEARER"; } }
  if (xTeacherHeader !== null && xTeacherHeader.length > 0) { hasExplicitLegacyTeacherHeaderOrArg = true; const v = xTeacherHeader.trim();
    if (!TOKEN_HEX64_RE.test(v)) { malformed = true; malformedReason = "MALFORMED_X_TEACHER_HEADER"; clearTeacherCookie = true; } else {
      legacyTeacherToken = v.toLowerCase(); } }
  if (!malformed && queryTeacherToken !== null && queryTeacherToken.length > 0) { hasExplicitLegacyTeacherHeaderOrArg = true;
    const v = queryTeacherToken.trim(); if (!TOKEN_HEX64_RE.test(v)) { malformed = true; malformedReason = "MALFORMED_QUERY_TEACHER_TOKEN";
      clearTeacherCookie = true; } else if (!legacyTeacherToken) { legacyTeacherToken = v.toLowerCase(); } }
  if (!malformed && typeof bodyTeacherToken === "string" && bodyTeacherToken.length > 0) { const v = bodyTeacherToken.trim(); if (v.length === 0) {
      malformed = true; malformedReason = "WHITESPACE_BODY_TEACHER_TOKEN"; clearTeacherCookie = true; } else if (!TOKEN_HEX64_RE.test(v)) {
      hasExplicitLegacyTeacherHeaderOrArg = true; malformed = true; malformedReason = "MALFORMED_BODY_TEACHER_TOKEN"; clearTeacherCookie = true; } else {
      hasExplicitLegacyTeacherHeaderOrArg = true; if (!legacyTeacherToken) legacyTeacherToken = v.toLowerCase(); } }
  const cookieOwnerToken = ownerCookies[0] ?? null; const cookieTeacherToken = teacherCookies[0] ?? null; if (!malformed && !authorizationPresent &&
    cookieTeacherToken && legacyTeacherToken && cookieTeacherToken !== legacyTeacherToken) { malformed = true;
    malformedReason = "MISMATCHED_COOKIE_AND_HEADER_TEACHER_TOKEN"; clearTeacherCookie = true; }
  return { malformed: malformed || bearerMalformed, malformedReason: bearerMalformed ? bearerMalformedReason : malformedReason, bearerMalformed,
    bearerMalformedReason, clearOwnerCookie, clearTeacherCookie, hasStaffCookieHeader, hasNonEmptyStaffCookie, authorizationPresent, hasNonEmptyBearer,
    cookieOwnerToken, cookieTeacherToken, headerOwnerToken, legacyTeacherToken, bearerHexToken, ownerToken: cookieOwnerToken ?? headerOwnerToken,
    teacherToken: cookieTeacherToken ?? legacyTeacherToken, cliPatToken, hasExplicitLegacyTeacherHeaderOrArg, }; }
export type CliPatLookupResultK1 = | { ok: true; kind: "owner"; scopes: string[] }
  | { ok: true; kind: "teacher"; teacher: ActiveTeacherRecordW2; scopes: string[] }
  | { ok: false; status: 400 | 401; code: "MALFORMED_CREDENTIAL" | "PAT_INVALID" | "PAT_REVOKED" | "PAT_EXPIRED" | "PAT_EPOCH_REVOKED"; error: string };
export function lookupActiveCliPatDetailedSqliteW2(sqlite: Database, patToken: string | null, standaloneDir?: string,): CliPatLookupResultK1 {
  if (!patToken || !CLI_PAT_RE.test(patToken)) { return { ok: false, status: 400, code: "MALFORMED_CREDENTIAL",
      error: "Personal Access Token (PAT) sai định dạng chuẩn.", }; }
  const tokenHash = sha256HexSync(patToken); const nowMs = Date.now(); try { const row = sqlite .query(
        `SELECT id, principal_kind AS principalKind, principal_id AS principalId,
                scopes_json AS scopesJson, COALESCE(session_epoch, 1) AS sessionEpoch,
                expires_at_ms AS expiresAtMs, revoked_at_ms AS revokedAtMs
         FROM cli_personal_tokens
         WHERE token_hash = ?
         LIMIT 1`,) .get(tokenHash) as { id: number; principalKind: string; principalId: number; scopesJson: string; sessionEpoch: number; expiresAtMs: number;
      revokedAtMs: number | null; } | null; if (!row) { return { ok: false, status: 401, code: "PAT_INVALID",
        error: "Personal Access Token (PAT) không tồn tại hoặc không hợp lệ.", }; }
    let scopes: string[] = []; try { const parsed = safeParseJsonV605(row.scopesJson || "[]"); if (Array.isArray(parsed)) scopes = parsed.map(String); } catch (_errV605) { recordHandledCatchV605(_errV605); }
    if (row.principalKind === "owner") { if (!standaloneDir || !isOwnerConfigured(standaloneDir)) { return { ok: false, status: 401, code: "PAT_EPOCH_REVOKED",
          error: "Personal Access Token (PAT) đã mất hiệu lực do tài khoản chủ sở hữu chưa cấu hình hoặc đã xoay khóa.", }; }
      const currentOwnerEpoch = getCurrentOwnerSessionEpochW2(sqlite, standaloneDir); if (Number(row.sessionEpoch ?? 1) !== currentOwnerEpoch) { return {
          ok: false, status: 401, code: "PAT_EPOCH_REVOKED",
          error: "Personal Access Token (PAT) đã bị thu hồi do chủ sở hữu xoay mật khẩu hoặc thu hồi toàn bộ phiên.", }; }
    } else if (row.principalKind === "teacher" && row.principalId > 0) { const tRow = sqlite
        .query(`SELECT id, name, email, status, COALESCE(session_epoch, 1) AS teacherEpoch FROM teachers WHERE id = ? LIMIT 1`) .get(row.principalId) as {
        id: number; name: string; email: string; status: "pending" | "approved" | "suspended"; teacherEpoch: number; } | null;
      if (!tRow || tRow.status !== "approved" || Number(row.sessionEpoch ?? 1) !== Number(tRow.teacherEpoch ?? 1)) { return { ok: false, status: 401,
          code: "PAT_EPOCH_REVOKED", error: "Personal Access Token (PAT) của giáo viên đã bị thu hồi theo phiên hoặc trạng thái tài khoản.", }; }
      if (row.revokedAtMs !== null) { return { ok: false, status: 401, code: "PAT_REVOKED", error: "Personal Access Token (PAT) đã bị thu hồi.", }; }
      if (nowMs >= Number(row.expiresAtMs)) { return { ok: false, status: 401, code: "PAT_EXPIRED", error: "Personal Access Token (PAT) đã hết hạn sử dụng.", };
      }
      try { sqlite.query(`UPDATE cli_personal_tokens SET last_used_at_ms = ? WHERE id = ?`).run(nowMs, row.id); } catch (_errV605) { recordHandledCatchV605(_errV605); }
      return { ok: true, kind: "teacher", teacher: { id: tRow.id, name: tRow.name, email: tRow.email, status: tRow.status, sessionToken: patToken, }, scopes, };
    } else { return { ok: false, status: 401, code: "PAT_INVALID", error: "Personal Access Token (PAT) có chủ thể không hợp lệ.", }; }
    if (row.revokedAtMs !== null) { return { ok: false, status: 401, code: "PAT_REVOKED", error: "Personal Access Token (PAT) đã bị thu hồi.", }; }
    if (nowMs >= Number(row.expiresAtMs)) { return { ok: false, status: 401, code: "PAT_EXPIRED", error: "Personal Access Token (PAT) đã hết hạn sử dụng.", }; }
    try { sqlite.query(`UPDATE cli_personal_tokens SET last_used_at_ms = ? WHERE id = ?`).run(nowMs, row.id); } catch (_errV605) { recordHandledCatchV605(_errV605); }
    return { ok: true, kind: "owner", scopes }; } catch { return { ok: false, status: 401, code: "PAT_INVALID",
      error: "Không xác thực được Personal Access Token (PAT).", }; } }
export function lookupActiveCliPatSqliteW2(sqlite: Database, patToken: string | null, standaloneDir?: string,): | { kind: "owner"; scopes: string[] }
  | { kind: "teacher"; teacher: ActiveTeacherRecordW2; scopes: string[] } | null {
  const res = lookupActiveCliPatDetailedSqliteW2(sqlite, patToken, standaloneDir); if (!res.ok) return null; return res.kind === "owner"
    ? { kind: "owner", scopes: res.scopes }
    : { kind: "teacher", teacher: res.teacher, scopes: res.scopes }; }
export interface ActiveTeacherRecordW2 { id: number; name: string; email: string; status: "pending" | "approved" | "suspended"; sessionToken: string; }
export type TeacherSessionLookupResultW2 = | { ok: true; teacher: ActiveTeacherRecordW2 }
  | { ok: false; code: "SESSION_EXPIRED" | "SESSION_REVOKED" | "NOT_FOUND" | "NOT_APPROVED" }; export function lookupTeacherSessionDetailedSqliteW2(
  sqlite: Database, token: string | null,): TeacherSessionLookupResultW2 { if (!token || !TOKEN_HEX64_RE.test(token)) return { ok: false, code: "NOT_FOUND" };
  const tokenHash = sha256HexSync(token.toLowerCase()); const nowSecOrMs = Date.now(); const row = sqlite .query(`SELECT ts.teacher_id AS teacherId,
              ts.expires_at AS expiresAt,
              COALESCE(ts.session_epoch, 1) AS sessionEpoch,
              t.name AS name,
              t.email AS email,
              t.status AS status,
              COALESCE(t.session_epoch, 1) AS teacherEpoch
       FROM teacher_sessions ts
       JOIN teachers t ON t.id = ts.teacher_id
       WHERE ts.token_hash = ?
       LIMIT 1`,) .get(tokenHash) as { teacherId: number; expiresAt: number; sessionEpoch: number; name: string; email: string;
    status: "pending" | "approved" | "suspended"; teacherEpoch: number; } | null; if (!row) return { ok: false, code: "NOT_FOUND" };
  const expMs = row.expiresAt > 1e12 ? row.expiresAt : row.expiresAt * 1000; if (expMs <= nowSecOrMs) return { ok: false, code: "SESSION_EXPIRED" };
  if (Number(row.sessionEpoch) !== Number(row.teacherEpoch)) return { ok: false, code: "SESSION_REVOKED" };
  if (row.status !== "approved") return { ok: false, code: "NOT_APPROVED" }; return { ok: true, teacher: { id: row.teacherId, name: row.name, email: row.email,
      status: row.status, sessionToken: token.toLowerCase(), }, }; }
export function lookupActiveTeacherSessionSqliteW2(sqlite: Database, token: string | null,): ActiveTeacherRecordW2 | null {
  const res = lookupTeacherSessionDetailedSqliteW2(sqlite, token); return res.ok ? res.teacher : null; }
export function revokeTeacherSessionByTokenSqliteW2(sqlite: Database, token: string | null | undefined,): void {
  if (!token || !TOKEN_HEX64_RE.test(token)) return; const tokenHash = sha256HexSync(token.toLowerCase());
  sqlite.query(`DELETE FROM teacher_sessions WHERE token_hash = ?`).run(tokenHash); }
export async function issueRotatedTeacherSessionW2(db: any, sqlite: Database, teacherId: number, priorTokenToRevoke?: string | null,
): Promise<{ token: string; expiresAt: Date }> { if (priorTokenToRevoke) { revokeTeacherSessionByTokenSqliteW2(sqlite, priorTokenToRevoke); }
  const token = randomBytes(32).toString("hex"); const tokenHash = sha256HexSync(token); const expiresAt = new Date(Date.now() + STAFF_SESSION_TTL_MS);
  const teacherRow = sqlite .query(`SELECT COALESCE(session_epoch, 1) AS ep FROM teachers WHERE id = ? LIMIT 1`) .get(teacherId) as { ep: number } | null;
  const epoch = teacherRow?.ep ?? 1; await db.delete(schema.teacherSessions).where(eq(schema.teacherSessions.teacherId, teacherId));
  await db.insert(schema.teacherSessions).values({ teacherId, tokenHash, expiresAt, ...(epoch ? { sessionEpoch: epoch } : {}), } as any);
  return { token, expiresAt }; }
export const OWNER_ONLY_ACTIONS_W2 = new Set<string>(["createTeacher", "listTeachers", "setTeacherStatus", "getGeminiSettings", "setAiProviderEnabled",
  "deleteAiAttempt", "addGeminiKey", "setGeminiKeyEnabled", "deleteGeminiKey", "testGeminiKey", "setGeminiModel", "addGroqKey", "setGroqKeyEnabled",
  "deleteGroqKey", "testGroqKey", "setGroqModel", "addOpenRouterKey", "setOpenRouterKeyEnabled", "deleteOpenRouterKey", "testOpenRouterKey",
  "setOpenRouterModel", "addFreeLLMAPIKey", "setFreeLLMAPIKeyEnabled", "deleteFreeLLMAPIKey", "testFreeLLMAPIKey", "setFreeLLMAPISettings",
  "saveGeminiWebBridge", "probeGeminiWebBridge", "deleteGeminiWebBridge", "saveSiteBlock", "listSiteNewsAdmin", "saveSiteNews", "deleteSiteNews",
  "saveComplianceConfig", "markOrderPaid", "deleteCourse", "listOrders", "createActivationCodes", "listActivationCodes", "setActivationCodeDisabled",
  "savePaymentInstructions", "getBankSettings", "saveShowroomCourseMeta", "upsertShowroomBundle", "updateStudentPlusSettings", "createRegistrationLink",
  "sendDuePushReminders", "sendExamReminders", "importCasioSkills", "scanExamNewsRss", "listPromoCodesAdmin", "savePromoCodeAdmin", "togglePromoCodeAdmin",
  "upsertPromoCodeAdmin", "getStudentPlusAdminOverview", "adminGrantStudentPlusDays", "adminMarkStudentPlusOrderPaid", "grantOfflineClassEmailsAdmin",
  "listOfflineClassGrantsAdmin", "revokeOfflineClassGrantAdmin", "getExamSlotQuestionsAdmin", "bindExamQuestionVideoAdmin", "getExamAlertFunnelOverviewAdmin",
  "broadcastExamAlertAdmin", "setCasioSkillStorefront", "completeTeacherOnboarding", "resetTeacherOnboarding", "listTeacherSearchHistory",
  "clearTeacherSearchHistory", "listTeacherChat", "teacherChat", "getTeacherStudentMastery",]); const SESSION_CLEANUP_EXEMPT_ACTIONS = new Set<string>([
  "teacherLogout", "studentLogout",]); const PUBLIC_READONLY_ACTIONS_W2 = new Set<string>(["getSiteContent", "getPublicComplianceConfig",
  "getPublicShowroomCatalog", "getCourseCommercialDetail", "getPublicExamByToken", "validatePromoCode", "getClassByCode", "getOwnerLoginEmail",]);
export type CredentialGateOutcomeW2 = | { allow: false; response: Response; } | { allow: true; isOwner: boolean; teacher: ActiveTeacherRecordW2 | null;
      cleanupSetCookies: string[]; extraResponseHeaders: Record<string, string>; }; export function evaluateRequestCredentialMatrixW2(opts: { req: Request;
  url: URL; standaloneDir: string; sqlite: Database; routeKind: "actions" | "shuffle_teacher" | "shuffle_owner_admin"; actionName?: string;
  bodyTeacherToken?: unknown; cookieAuthAllowed?: boolean; }): CredentialGateOutcomeW2 { const secure = staffCookieSecure();
  const parsed = parseStaffCredentialsFromRequestW2(opts.req, opts.url, opts.bodyTeacherToken); const isCleanupExempt = opts.routeKind === "actions" &&
    opts.actionName !== undefined && SESSION_CLEANUP_EXEMPT_ACTIONS.has(opts.actionName); const isOwnerOnlyRoute = opts.routeKind === "shuffle_owner_admin" ||
    (opts.routeKind === "actions" && opts.actionName !== undefined && OWNER_ONLY_ACTIONS_W2.has(opts.actionName));
  if (!isCleanupExempt && parsed.hasNonEmptyBearer && parsed.hasNonEmptyStaffCookie) { return { allow: false, response: jsonWithSetCookies({
          code: "AMBIGUOUS_CREDENTIALS", error: "Không được gửi đồng thời Authorization Bearer và Cookie phiên nhân sự.", }, 409,), }; }
  const effectiveCookieAuthAllowed = parsed.authorizationPresent ? false : opts.cookieAuthAllowed; if (parsed.authorizationPresent) {
    if (parsed.bearerMalformed) { return { allow: false, response: jsonWithSetCookies({ error: "Thông tin xác thực Authorization: Bearer sai định dạng.",
            code: "MALFORMED_CREDENTIAL", reason: parsed.bearerMalformedReason, }, 400,), }; }
    if (parsed.cliPatToken !== null) { const patRes = lookupActiveCliPatDetailedSqliteW2(opts.sqlite, parsed.cliPatToken, opts.standaloneDir,);
      if (!patRes.ok) { return { allow: false, response: jsonWithSetCookies({ error: patRes.error, code: patRes.code, }, patRes.status,), }; }
      if (!isActionAllowedByPatScopesK1(patRes.kind, patRes.scopes, opts.routeKind, opts.actionName,)) { return { allow: false, response: jsonWithSetCookies({
              error: "Personal Access Token (PAT) không được cấp phạm vi quyền cho thao tác này.", code: "PAT_SCOPE_DENIED", }, 403,), }; }
      if (isOwnerOnlyRoute && patRes.kind !== "owner") { return { allow: false, response: jsonWithSetCookies({
              error: "Chỉ chủ sở hữu mới có quyền truy cập chức năng quản trị này.", code: "OWNER_REQUIRED", }, 403,), }; }
      return { allow: true, isOwner: patRes.kind === "owner", teacher: patRes.kind === "teacher" ? patRes.teacher : null, cleanupSetCookies: [],
        extraResponseHeaders: {}, }; }
    if (parsed.bearerHexToken !== null) { const ownerRes = verifyOwnerSessionDetailedW2(opts.standaloneDir, opts.sqlite, parsed.bearerHexToken,);
      const teacherRes = lookupTeacherSessionDetailedSqliteW2(opts.sqlite, parsed.bearerHexToken); const bearerIsOwner = ownerRes.valid;
      const bearerTeacher = teacherRes.ok ? teacherRes.teacher : null; if (bearerIsOwner && bearerTeacher) { return { allow: false,
          response: jsonWithSetCookies({ error: "Xung đột chủ thể phiên xác thực.", code: "AMBIGUOUS_CREDENTIALS", }, 409,), }; }
      if (!bearerIsOwner && !bearerTeacher) { const expired = (!ownerRes.valid && ownerRes.code === "SESSION_EXPIRED") ||
          (!teacherRes.ok && teacherRes.code === "SESSION_EXPIRED"); const code = expired ? "SESSION_EXPIRED" : "SESSION_REVOKED"; const msg = expired
          ? "Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại."
          : "Phiên đăng nhập đã bị thu hồi hoặc không hợp lệ. Hãy đăng nhập lại."; return { allow: false,
          response: jsonWithSetCookies({ error: msg, code }, 401), }; }
      if (isOwnerOnlyRoute && !bearerIsOwner) { return { allow: false, response: jsonWithSetCookies({
              error: "Chỉ chủ sở hữu mới có quyền truy cập chức năng quản trị này.", code: "OWNER_REQUIRED", }, 403,), }; }
      return { allow: true, isOwner: bearerIsOwner, teacher: bearerTeacher, cleanupSetCookies: [], extraResponseHeaders: {}, }; }
    return { allow: false, response: jsonWithSetCookies({ error: "Thông tin xác thực Authorization: Bearer sai định dạng.", code: "MALFORMED_CREDENTIAL", },
        400,), }; }
  const computedCookieAllowed = (() => { if (effectiveCookieAuthAllowed !== undefined) return effectiveCookieAuthAllowed;
    const method = opts.req.method.toUpperCase(); if (!STATE_CHANGING_METHODS_K1.has(method)) return true;
    const origin = (opts.req.headers.get("origin") ?? "").trim(); const referer = (opts.req.headers.get("referer") ?? "").trim(); return (
      (origin.length > 0 && isAllowedCsrfOriginK1(origin, opts.url)) || (origin.length === 0 && referer.length > 0 && isAllowedCsrfOriginK1(referer, opts.url))
    ); })(); if (!computedCookieAllowed) { if (parsed.hasStaffCookieHeader) { return { allow: false, response: jsonWithSetCookies({ error:
              "Xác thực bằng Cookie bắt buộc phải có Origin/Referer hợp lệ. Client native/CLI hãy dùng Authorization: Bearer.",
            code: "CSRF_COOKIE_REQUIRES_ORIGIN", }, 403,), }; }
    if (parsed.malformed) { return { allow: false, response: jsonWithSetCookies({ error: "Thông tin định danh phiên bị méo dạng hoặc sai bảng mã.",
            code: "MALFORMED_CREDENTIAL", reason: parsed.malformedReason, }, 400,), }; }
    const explicitOwnerRes = parsed.headerOwnerToken ? verifyOwnerSessionDetailedW2(opts.standaloneDir, opts.sqlite, parsed.headerOwnerToken)
      : null; const explicitTeacherRes = parsed.legacyTeacherToken ? lookupTeacherSessionDetailedSqliteW2(opts.sqlite, parsed.legacyTeacherToken)
      : null; const explicitOwnerValid = Boolean(explicitOwnerRes?.valid); const explicitTeacher = explicitTeacherRes?.ok ? explicitTeacherRes.teacher : null;
    if (explicitOwnerValid && explicitTeacher && !isCleanupExempt) { return { allow: false, response: jsonWithSetCookies({
            error: "Phát hiện xung đột đồng thời giữa phiên Chủ sở hữu và phiên Giáo viên.", code: "AMBIGUOUS_CREDENTIALS", }, 409,), }; }
    if (isOwnerOnlyRoute && !explicitOwnerValid) { return { allow: false, response: jsonWithSetCookies({
            error: "Chỉ chủ sở hữu mới có quyền truy cập chức năng quản trị này.", code: "OWNER_REQUIRED", }, 403,), }; }
    if (opts.routeKind === "shuffle_teacher" && !explicitOwnerValid && !explicitTeacher) { if (parsed.legacyTeacherToken) {
        const expired = explicitTeacherRes && !explicitTeacherRes.ok && explicitTeacherRes.code === "SESSION_EXPIRED"; return { allow: false,
          response: jsonWithSetCookies({ error: expired ? "Phiên đăng nhập giáo viên đã hết hạn. Hãy đăng nhập lại."
                : "Phiên đăng nhập giáo viên đã bị thu hồi hoặc không hợp lệ. Hãy đăng nhập lại.", code: expired ? "SESSION_EXPIRED" : "SESSION_REVOKED", },
            401,), }; }
      return { allow: false, response: jsonWithSetCookies({ error: "Yêu cầu xác thực Staff qua Authorization: Bearer hoặc Origin trình duyệt hợp lệ.",
            code: "CSRF_COOKIE_REQUIRES_ORIGIN", }, 403,), }; }
    return { allow: true, isOwner: explicitOwnerValid, teacher: explicitTeacher, cleanupSetCookies: [], extraResponseHeaders: {}, }; }
  if (parsed.malformed) { const clears: string[] = []; if (parsed.clearOwnerCookie) clears.push(buildStaffSessionClearCookie(OWNER_COOKIE_NAME, secure));
    if (parsed.clearTeacherCookie) clears.push(buildStaffSessionClearCookie(TEACHER_COOKIE_NAME, secure)); return { allow: false, response: jsonWithSetCookies(
        { error: "Thông tin định danh phiên bị méo dạng hoặc sai bảng mã.", code: "MALFORMED_CREDENTIAL", reason: parsed.malformedReason, }, 400, clears,), }; }
  const ownerCheck = parsed.ownerToken ? verifyOwnerSessionDetailedW2(opts.standaloneDir, opts.sqlite, parsed.ownerToken)
    : null; const ownerValid = Boolean(ownerCheck?.valid); const ownerStale = parsed.ownerToken !== null && !ownerValid;
  const teacherCheck = parsed.teacherToken ? lookupTeacherSessionDetailedSqliteW2(opts.sqlite, parsed.teacherToken)
    : null; const activeTeacher = teacherCheck?.ok ? teacherCheck.teacher : null; const teacherValid = activeTeacher !== null;
  const teacherStale = parsed.teacherToken !== null && !teacherValid; const cleanupSetCookies: string[] = [];
  const extraResponseHeaders: Record<string, string> = {}; if (ownerStale) { cleanupSetCookies.push(buildStaffSessionClearCookie(OWNER_COOKIE_NAME, secure)); }
  if (ownerValid && teacherValid && !isCleanupExempt) { return { allow: false, response: jsonWithSetCookies({ error:
            "Phát hiện đồng thời phiên Chủ sở hữu và phiên Giáo viên đang hoạt động. Hãy đăng xuất để chọn lại 1 vai duy nhất.", code: "AMBIGUOUS_CREDENTIALS",
        }, 409,), }; }
  if (ownerValid && teacherStale && !isCleanupExempt) { const clearGv = buildStaffSessionClearCookie(TEACHER_COOKIE_NAME, secure); const isPublicRead =
      opts.routeKind === "actions" && opts.actionName !== undefined && PUBLIC_READONLY_ACTIONS_W2.has(opts.actionName);
    if ((isOwnerOnlyRoute && !parsed.hasExplicitLegacyTeacherHeaderOrArg) || isPublicRead) { cleanupSetCookies.push(clearGv);
      extraResponseHeaders["x-clear-legacy-token"] = "1"; return { allow: true, isOwner: true, teacher: null, cleanupSetCookies, extraResponseHeaders, }; }
    const teacherExpired = teacherCheck !== null && !teacherCheck.ok && teacherCheck.code === "SESSION_EXPIRED"; return { allow: false,
      response: jsonWithSetCookies({ error: "Phiên đăng nhập Giáo viên đã hết hạn. Hệ thống chặn gán ngầm thao tác sang Chủ sở hữu.",
          code: teacherExpired ? "SESSION_EXPIRED" : "SESSION_REVOKED", }, 401, [clearGv], { "x-clear-legacy-token": "1" },), }; }
  if (isOwnerOnlyRoute && !ownerValid) { return { allow: false, response: jsonWithSetCookies({
          error: "Chỉ chủ sở hữu mới có quyền truy cập chức năng quản trị này.", code: "OWNER_REQUIRED", }, 403, cleanupSetCookies,), }; }
  if (teacherStale) { cleanupSetCookies.push(buildStaffSessionClearCookie(TEACHER_COOKIE_NAME, secure)); extraResponseHeaders["x-clear-legacy-token"] = "1";
    if (opts.routeKind === "shuffle_teacher" && !ownerValid) {
      const teacherExpired = teacherCheck !== null && !teacherCheck.ok && teacherCheck.code === "SESSION_EXPIRED"; return { allow: false,
        response: jsonWithSetCookies({ error: teacherExpired ? "Phiên đăng nhập giáo viên đã hết hạn. Hãy đăng nhập lại."
              : "Phiên đăng nhập giáo viên đã bị thu hồi. Hãy đăng nhập lại.", code: teacherExpired ? "SESSION_EXPIRED" : "SESSION_REVOKED", }, 401,
          cleanupSetCookies, extraResponseHeaders,), }; } }
  return { allow: true, isOwner: ownerValid, teacher: activeTeacher, cleanupSetCookies, extraResponseHeaders, }; }
async function verifyTeacherStoredPasswordConstantCostW2(password: string, storedHash: string | null | undefined,): Promise<boolean> { if (!storedHash) {
    await runWithKdfSemaphore(() => Bun.password.verify(password, DUMMY_BCRYPT_COST10_HASH)); return false; }
  if (storedHash.startsWith("$2") || storedHash.startsWith("$argon2")) { return runWithKdfSemaphore(() => Bun.password.verify(password, storedHash)); }
  if (/^[0-9a-f]{64}$/.test(storedHash)) { await runWithKdfSemaphore(() => Bun.password.verify(password, DUMMY_BCRYPT_COST10_HASH));
    return sha256HexSync(password) === storedHash; }
  await runWithKdfSemaphore(() => Bun.password.verify(password, DUMMY_BCRYPT_COST10_HASH)); return false; }
export async function handleStaffLoginW2(opts: { req: Request; ip: string; standaloneDir: string; sqlite: Database; db: any; }): Promise<Response> {
  let body: any; try { body = await opts.req.json(); } catch {
    return jsonWithSetCookies({ error: "Dữ liệu gửi lên không phải JSON hợp lệ.", code: "INVALID_JSON" }, 400); }
  const email = normalizeStaffEmailW2(body?.email); const password = typeof body?.password === "string" ? body.password : "";
  if (!email || !EMAIL_BASIC_RE.test(email) || !password || password.length > 200) {
    return jsonWithSetCookies({ error: UNIFORM_INVALID_CREDENTIALS_MSG, code: "INVALID_CREDENTIALS" }, 401); }
  const preLock = checkPasswordRateLimitPreVerifyW2(opts.sqlite, opts.ip, "staff", email); if (preLock.blocked) { recordAuthAuditLog(opts.sqlite, {
      eventType: "login_password", actorRole: "staff", accountKeyRaw: email, ip: opts.ip, outcome: "rate_limited",
      detailCode: preLock.code ?? "AUTH_RATE_LIMITED", }); return jsonWithSetCookies(
      { error: preLock.error, code: preLock.code, retryAfterSec: preLock.retryAfterSec }, 429, [], { "retry-after": String(preLock.retryAfterSec) },); }
  if (preLock.throttleDelayMs > 0) { await Bun.sleep(preLock.throttleDelayMs); }
  const ownerEmail = normalizeStaffEmailW2(process.env.OWNER_EMAIL); const secure = staffCookieSecure();
  const parsedCreds = parseStaffCredentialsFromRequestW2(opts.req, new URL(opts.req.url)); if (ownerEmail && email === ownerEmail) {
    if (!isOwnerConfigured(opts.standaloneDir)) { await runWithKdfSemaphore(() => Bun.password.verify(password, DUMMY_BCRYPT_COST10_HASH));
      recordAuthAuditLog(opts.sqlite, { eventType: "login_password", actorRole: "owner", accountKeyRaw: email, ip: opts.ip, outcome: "deny",
        detailCode: "OWNER_NOT_CONFIGURED", }); return jsonWithSetCookies({ error: UNIFORM_INVALID_CREDENTIALS_MSG, code: "INVALID_CREDENTIALS" }, 401); }
    const okOwner = await runWithKdfSemaphore(() => verifyOwnerPassword(opts.standaloneDir, password)); if (!okOwner) {
      const fail = recordPasswordFailureW2(opts.sqlite, opts.ip, "staff", email); recordAuthAuditLog(opts.sqlite, { eventType: "login_password",
        actorRole: "owner", accountKeyRaw: email, ip: opts.ip, outcome: fail.ipSprayLockedNow ? "rate_limited" : "deny",
        detailCode: fail.ipSprayLockedNow ? "AUTH_IP_SPRAY_LOCKED" : "INVALID_CREDENTIALS", }); if (fail.ipSprayLockedNow) { return jsonWithSetCookies({
            error: "Phát hiện quá nhiều lượt đăng nhập thất bại từ địa chỉ mạng này. Hãy thử lại sau 15 phút.", code: "AUTH_IP_SPRAY_LOCKED",
            retryAfterSec: fail.ipSprayRetryAfterSec, }, 429, [], { "retry-after": String(fail.ipSprayRetryAfterSec) },); }
      const extraHdrs: Record<string, string> = {}; if (fail.throttleStep > 0) extraHdrs["x-account-throttle-step"] = String(fail.throttleStep);
      return jsonWithSetCookies({ error: UNIFORM_INVALID_CREDENTIALS_MSG, code: "INVALID_CREDENTIALS" }, 401, [], extraHdrs,); }
    clearPasswordFailuresForIpAccountW2(opts.sqlite, opts.ip, "staff", email); recordAuthAuditLog(opts.sqlite, { eventType: "login_password",
      actorRole: "owner", accountKeyRaw: email, ip: opts.ip, outcome: "ok", detailCode: "OWNER_LOGIN_OK", }); if (parsedCreds.ownerToken) {
      revokeOwnerSession(opts.standaloneDir, parsedCreds.ownerToken); }
    if (parsedCreds.teacherToken) { revokeTeacherSessionByTokenSqliteW2(opts.sqlite, parsedCreds.teacherToken); }
    const rotated = createOwnerSessionWithEpochW2(opts.standaloneDir, opts.sqlite); return jsonWithSetCookies({ ok: true, role: "owner" }, 200, [
        buildStaffSessionSetCookie(OWNER_COOKIE_NAME, rotated.token, rotated.expiresAt, secure), buildStaffSessionClearCookie(TEACHER_COOKIE_NAME, secure),],);
  }
  const [teacher] = await opts.db .select() .from(schema.teachers) .where(eq(schema.teachers.email, email)) .limit(1);
  const okTeacher = await verifyTeacherStoredPasswordConstantCostW2(password, teacher?.passwordHash ?? null); if (!teacher || !okTeacher) {
    const fail = recordPasswordFailureW2(opts.sqlite, opts.ip, "staff", email); recordAuthAuditLog(opts.sqlite, { eventType: "login_password",
      actorRole: "teacher", accountKeyRaw: email, ip: opts.ip, outcome: fail.ipSprayLockedNow ? "rate_limited" : "deny",
      detailCode: fail.ipSprayLockedNow ? "AUTH_IP_SPRAY_LOCKED" : "INVALID_CREDENTIALS", }); if (fail.ipSprayLockedNow) { return jsonWithSetCookies({
          error: "Phát hiện quá nhiều lượt đăng nhập thất bại từ địa chỉ mạng này. Hãy thử lại sau 15 phút.", code: "AUTH_IP_SPRAY_LOCKED",
          retryAfterSec: fail.ipSprayRetryAfterSec, }, 429, [], { "retry-after": String(fail.ipSprayRetryAfterSec) },); }
    const extraHdrs: Record<string, string> = {}; if (fail.throttleStep > 0) extraHdrs["x-account-throttle-step"] = String(fail.throttleStep);
    return jsonWithSetCookies({ error: UNIFORM_INVALID_CREDENTIALS_MSG, code: "INVALID_CREDENTIALS" }, 401, [], extraHdrs,); }
  clearPasswordFailuresForIpAccountW2(opts.sqlite, opts.ip, "staff", email); if (teacher.status === "suspended") { recordAuthAuditLog(opts.sqlite, {
      eventType: "login_password", actorRole: "teacher", accountKeyRaw: email, ip: opts.ip, outcome: "deny", detailCode: "ACCOUNT_SUSPENDED", });
    return jsonWithSetCookies({ error: "Tài khoản giáo viên đã bị khóa. Hãy liên hệ quản trị viên.", code: "ACCOUNT_SUSPENDED", }, 403,); }
  if (teacher.status === "pending") { recordAuthAuditLog(opts.sqlite, { eventType: "login_password", actorRole: "teacher", accountKeyRaw: email, ip: opts.ip,
      outcome: "deny", detailCode: "ACCOUNT_PENDING_VERIFICATION", }); return jsonWithSetCookies({ error: teacher.rejectReason
          ? `Tài khoản giáo viên chưa được duyệt: ${teacher.rejectReason}`
          : "Tài khoản giáo viên chưa xác thực email. Hãy đăng nhập bằng mã 6 số gửi về email để kích hoạt tài khoản.", code: "ACCOUNT_PENDING_VERIFICATION", },
      403,); }
  recordAuthAuditLog(opts.sqlite, { eventType: "login_password", actorRole: "teacher", accountKeyRaw: email, ip: opts.ip, outcome: "ok",
    detailCode: "TEACHER_LOGIN_OK", }); if (parsedCreds.ownerToken) { revokeOwnerSession(opts.standaloneDir, parsedCreds.ownerToken); }
  const rotatedTeacher = await issueRotatedTeacherSessionW2(opts.db, opts.sqlite, teacher.id, parsedCreds.teacherToken,); return jsonWithSetCookies({ ok: true,
      role: "teacher", teacher: { id: teacher.id, name: teacher.name, email: teacher.email, phone: teacher.phone, subject: teacher.subject,
        province: teacher.province ?? "", school: teacher.school, status: teacher.status, hasPassword: true, }, }, 200, [
      buildStaffSessionSetCookie(TEACHER_COOKIE_NAME, rotatedTeacher.token, rotatedTeacher.expiresAt, secure),
      buildStaffSessionClearCookie(OWNER_COOKIE_NAME, secure),],); }
export async function handleStaffRequestCodeW2(opts: { req: Request; ip: string; sqlite: Database;
  dispatchTeacherCodeIfEligible: (email: string) => Promise<void>; }): Promise<Response> { let body: any; try { body = await opts.req.json(); } catch {
    return jsonWithSetCookies({ error: "Dữ liệu gửi lên không phải JSON hợp lệ.", code: "INVALID_JSON" }, 400); }
  const email = normalizeStaffEmailW2(body?.email); if (!email || !EMAIL_BASIC_RE.test(email) || email.length > 200) {
    return jsonWithSetCookies({ error: "Email đăng nhập chưa đúng định dạng.", code: "INVALID_EMAIL" }, 400); }
  const rl = checkAndRecordCodeRequestRateLimitW2(opts.sqlite, opts.ip, "staff", email); if (!rl.allowed) { recordAuthAuditLog(opts.sqlite, {
      eventType: "otp_request", actorRole: "staff", accountKeyRaw: email, ip: opts.ip, outcome: "rate_limited", detailCode: rl.code ?? "OTP_COOLDOWN_ACTIVE",
    }); return jsonWithSetCookies({ error: rl.error, code: rl.code, retryAfterSec: rl.retryAfterSec, }, 429, [], { "retry-after": String(rl.retryAfterSec) },);
  }
  const ownerEmail = normalizeStaffEmailW2(process.env.OWNER_EMAIL); if (!ownerEmail || email !== ownerEmail) { try {
      await opts.dispatchTeacherCodeIfEligible(email); } catch (_errV605) { recordHandledCatchV605(_errV605); } }
  recordAuthAuditLog(opts.sqlite, { eventType: "otp_request", actorRole: "staff", accountKeyRaw: email, ip: opts.ip, outcome: "ok",
    detailCode: "OTP_REQUEST_ACCEPTED", }); return jsonWithSetCookies({ ok: true, cooldownSec: 60, expiresInSec: 1200, delivery: "queued",
      message: "Nếu email thuộc tài khoản hợp lệ hỗ trợ mã đăng nhập, hệ thống đã gửi mã 6 số có hiệu lực 20 phút.", }, 200,); }
export async function handleStaffVerifyCodeW2(opts: { req: Request; ip?: string; standaloneDir: string; sqlite: Database;
  verifyTeacherOtpAction: (email: string, code: string) => Promise<{ sessionToken: string; teacher: { id: number; name: string; email: string; phone: string;
      subject: string; province: string; school: string; status: "pending" | "approved" | "suspended"; hasPassword: boolean; }; }>; }): Promise<Response> {
  let body: any; try { body = await opts.req.json(); } catch {
    return jsonWithSetCookies({ error: "Dữ liệu gửi lên không phải JSON hợp lệ.", code: "INVALID_JSON" }, 400); }
  const email = normalizeStaffEmailW2(body?.email); const code = typeof body?.code === "string" ? body.code.trim() : "";
  if (!email || !EMAIL_BASIC_RE.test(email) || !/^\d{6}$/.test(code)) {
    return jsonWithSetCookies({ error: "Mã xác thực không hợp lệ.", code: "INVALID_OTP_INPUT" }, 400); }
  const ownerEmail = normalizeStaffEmailW2(process.env.OWNER_EMAIL); if (ownerEmail && email === ownerEmail) { recordAuthAuditLog(opts.sqlite, {
      eventType: "otp_verify", actorRole: "owner", accountKeyRaw: email, ip: opts.ip, outcome: "deny", detailCode: "OWNER_OTP_DISALLOWED", });
    return jsonWithSetCookies({ error: "Mã xác thực chưa đúng hoặc đã hết hạn.", code: "INVALID_OTP" }, 401); }
  try { const parsedCreds = parseStaffCredentialsFromRequestW2(opts.req, new URL(opts.req.url));
    const verified = await opts.verifyTeacherOtpAction(email, code); if (parsedCreds.ownerToken) {
      revokeOwnerSession(opts.standaloneDir, parsedCreds.ownerToken); }
    if (parsedCreds.teacherToken && parsedCreds.teacherToken !== verified.sessionToken) {
      revokeTeacherSessionByTokenSqliteW2(opts.sqlite, parsedCreds.teacherToken); }
    const secure = staffCookieSecure(); const expiresAt = new Date(Date.now() + STAFF_SESSION_TTL_MS); recordAuthAuditLog(opts.sqlite, {
      eventType: "otp_verify", actorRole: "teacher", accountKeyRaw: email, ip: opts.ip, outcome: "ok", detailCode: "STAFF_OTP_COOKIE_ISSUED", });
    return jsonWithSetCookies({ ok: true, role: "teacher", teacher: verified.teacher, }, 200, [
        buildStaffSessionSetCookie(TEACHER_COOKIE_NAME, verified.sessionToken, expiresAt, secure), buildStaffSessionClearCookie(OWNER_COOKIE_NAME, secure),],);
  } catch (err) { recordAuthAuditLog(opts.sqlite, { eventType: "otp_verify", actorRole: "teacher", accountKeyRaw: email, ip: opts.ip, outcome: "deny",
      detailCode: "STAFF_OTP_VERIFY_FAILED", }); return jsonWithSetCookies({
        error: err instanceof Error ? err.message : "Mã xác thực chưa đúng hoặc đã hết hạn.", code: "INVALID_OTP", }, 401,); } }
export function handleStaffLogoutW2(opts: { req: Request; ip?: string; standaloneDir: string; sqlite: Database; cookieAuthAllowed?: boolean; }): Response {
  const secure = staffCookieSecure(); const parsed = parseStaffCredentialsFromRequestW2(opts.req, new URL(opts.req.url));
  const cookieAllowed = parsed.authorizationPresent ? false
    : opts.cookieAuthAllowed !== undefined ? opts.cookieAuthAllowed
      : (() => { const origin = (opts.req.headers.get("origin") ?? "").trim(); const referer = (opts.req.headers.get("referer") ?? "").trim();
          const u = new URL(opts.req.url); return ((origin.length > 0 && isAllowedCsrfOriginK1(origin, u)) ||
            (origin.length === 0 && referer.length > 0 && isAllowedCsrfOriginK1(referer, u))); })();
  if (!parsed.authorizationPresent && parsed.hasStaffCookieHeader && !cookieAllowed) { return jsonWithSetCookies({
        error: "Đăng xuất bằng Cookie yêu cầu Origin/Referer hợp lệ hoặc Authorization: Bearer.", code: "CSRF_COOKIE_REQUIRES_ORIGIN", }, 403,); }
  let revokedRole: "owner" | "teacher" | "staff" = "staff"; if (parsed.authorizationPresent) { if (parsed.bearerHexToken) {
      revokeOwnerSession(opts.standaloneDir, parsed.bearerHexToken); revokeTeacherSessionByTokenSqliteW2(opts.sqlite, parsed.bearerHexToken);
      revokedRole = "staff"; } } else { if (cookieAllowed) { const rawCookie = opts.req.headers.get("cookie") ?? ""; for (const part of rawCookie.split(";")) {
        const eqIdx = part.indexOf("="); if (eqIdx < 0) continue; const name = part.slice(0, eqIdx).trim(); const val = part.slice(eqIdx + 1).trim();
        if (name === OWNER_COOKIE_NAME && TOKEN_HEX64_RE.test(val)) { revokeOwnerSession(opts.standaloneDir, val.toLowerCase()); revokedRole = "owner";
        } else if (name === TEACHER_COOKIE_NAME && TOKEN_HEX64_RE.test(val)) { revokeTeacherSessionByTokenSqliteW2(opts.sqlite, val.toLowerCase());
          if (revokedRole === "staff") revokedRole = "teacher"; } } }
    const xOwner = (opts.req.headers.get("x-owner-token") ?? "").trim(); if (TOKEN_HEX64_RE.test(xOwner)) {
      revokeOwnerSession(opts.standaloneDir, xOwner.toLowerCase()); revokedRole = "owner"; }
    const xTeacher = (opts.req.headers.get("x-teacher-token") ?? "").trim(); if (TOKEN_HEX64_RE.test(xTeacher)) {
      revokeTeacherSessionByTokenSqliteW2(opts.sqlite, xTeacher.toLowerCase()); if (revokedRole === "staff") revokedRole = "teacher"; } }
  recordAuthAuditLog(opts.sqlite, { eventType: "logout", actorRole: revokedRole, accountKeyRaw: "staff_logout", ip: opts.ip, outcome: "ok",
    detailCode: "STAFF_LOGOUT_OK", }); return jsonWithSetCookies({ ok: true }, 200, [buildStaffSessionClearCookie(OWNER_COOKIE_NAME, secure),
      buildStaffSessionClearCookie(TEACHER_COOKIE_NAME, secure),],); }
export const issueRotatedTeacherSessionSqliteW2 = issueRotatedTeacherSessionW2;
