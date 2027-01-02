import { safeParseJsonV605, recordHandledCatchV605 } from "../runtimeSafetyV605";
import { createHash, randomBytes } from "node:crypto"; import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync,
} from "node:fs"; import { join } from "node:path"; export const OWNER_COOKIE_NAME = "ht-owner-session";
export const OWNER_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; export const MIN_OWNER_PASSWORD_LENGTH = 8;
export function ownerConfigDir(standaloneDir: string): string { const overrideDir = process.env.OWNER_CONFIG_DIR?.trim();
  return overrideDir ? overrideDir : join(standaloneDir, "server", "config"); }
const ownerFile = (dir: string) => join(dir, "owner.json"); const sessionsFile = (dir: string) => join(dir, "owner-sessions.json");
function ensureDir(dir: string) { mkdirSync(dir, { recursive: true }); }
function writePrivateJson(path: string, data: unknown) { const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 }); chmodSync(tmp, 0o600); renameSync(tmp, path); chmodSync(path, 0o600); }
interface OwnerConfig { passwordHash: string; createdAt: string; }
interface OwnerSessionRow { tokenHash: string; expiresAt: string; }
function readOwnerConfig(dir: string): OwnerConfig | null { try { const parsed = safeParseJsonV605(readFileSync(ownerFile(dir), "utf-8")) as OwnerConfig;
    return typeof parsed?.passwordHash === "string" ? parsed : null; } catch { return null; } }
export function isOwnerConfigured(standaloneDir: string): boolean { return readOwnerConfig(ownerConfigDir(standaloneDir)) !== null; }
export async function setOwnerPassword(standaloneDir: string, password: string,): Promise<void> { if (password.length < MIN_OWNER_PASSWORD_LENGTH) {
    throw new Error(`Mật khẩu owner phải từ ${MIN_OWNER_PASSWORD_LENGTH} ký tự trở lên.`,); }
  const dir = ownerConfigDir(standaloneDir); ensureDir(dir); const passwordHash = await Bun.password.hash(password, { algorithm: "bcrypt", cost: 10, });
  writePrivateJson(ownerFile(dir), { passwordHash, createdAt: new Date().toISOString(), }); writePrivateJson(sessionsFile(dir), { sessions: [] }); }
export async function verifyOwnerPassword(standaloneDir: string, password: string,): Promise<boolean> {
  const cfg = readOwnerConfig(ownerConfigDir(standaloneDir)); if (!cfg) return false; try { return await Bun.password.verify(password, cfg.passwordHash);
  } catch { return false; } }
function sha256Hex(value: string): string { return createHash("sha256").update(value).digest("hex"); }
function readSessions(dir: string): OwnerSessionRow[] { try { const parsed = safeParseJsonV605(readFileSync(sessionsFile(dir), "utf-8"),
    ) as { sessions?: OwnerSessionRow[] }; return Array.isArray(parsed?.sessions) ? parsed.sessions : []; } catch { return []; } }
function writeSessions(dir: string, sessions: OwnerSessionRow[]) { ensureDir(dir); writePrivateJson(sessionsFile(dir), { sessions }); }
function pruneExpired(sessions: OwnerSessionRow[]): OwnerSessionRow[] { const now = Date.now();
  return sessions.filter((s) => new Date(s.expiresAt).getTime() > now); }
export function createOwnerSession(standaloneDir: string): { token: string; expiresAt: Date; } { const dir = ownerConfigDir(standaloneDir);
  const token = randomBytes(32).toString("hex"); const expiresAt = new Date(Date.now() + OWNER_SESSION_TTL_MS);
  const sessions = pruneExpired(readSessions(dir)); sessions.push({ tokenHash: sha256Hex(token), expiresAt: expiresAt.toISOString() });
  writeSessions(dir, sessions); return { token, expiresAt }; }
export function verifyOwnerSession(standaloneDir: string, token: string | null | undefined,): boolean { if (!token) return false;
  const sessions = readSessions(ownerConfigDir(standaloneDir)); return sessions.some((s) => s.tokenHash === sha256Hex(token) &&
      new Date(s.expiresAt).getTime() > Date.now(),); }
export function revokeOwnerSession(standaloneDir: string, token: string | null | undefined,): void { if (!token) return;
  const dir = ownerConfigDir(standaloneDir); writeSessions(dir, readSessions(dir).filter((s) => s.tokenHash !== sha256Hex(token)),); }
export function revokeAllOwnerSessions(standaloneDir: string): void { writeSessions(ownerConfigDir(standaloneDir), []); }
export function clearOwnerAuth(standaloneDir: string): void { const dir = ownerConfigDir(standaloneDir); for (const f of [ownerFile(dir), sessionsFile(dir)]) {
    try { if (existsSync(f)) unlinkSync(f); } catch (_errV605) { recordHandledCatchV605(_errV605); } } }
export function ownerCookieSecure(): boolean { return process.env.OWNER_COOKIE_SECURE !== "0"; }
export function ownerSessionCookie(token: string, expiresAt: Date, secure: boolean,): string { const parts = [`${OWNER_COOKIE_NAME}=${token}`, "HttpOnly",
    "Path=/", "SameSite=Lax", `Max-Age=${Math.floor(OWNER_SESSION_TTL_MS / 1000)}`, `Expires=${expiresAt.toUTCString()}`,]; if (secure) parts.push("Secure");
  return parts.join("; "); }
export function ownerSessionClearCookie(secure: boolean): string { const parts = [`${OWNER_COOKIE_NAME}=`, "HttpOnly", "Path=/", "SameSite=Lax", "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",]; if (secure) parts.push("Secure"); return parts.join("; "); }
export function parseOwnerSessionToken(cookieHeader: string | null,): string | null { if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) { const [name, ...rest] = part.trim().split("=");
    if (name === OWNER_COOKIE_NAME) return rest.join("=").trim() || null; }
  return null; }
