// Auth owner cho server độc lập (Bước 3).
//   - Mật khẩu owner RIÊNG (không phải mật khẩu Muse/Google). Hash bcrypt lưu
//     ở file riêng server/config/owner.json (chmod 600) — KHÔNG đưa vào
//     app.db vì file DB này sẽ được copy khi deploy/backup.
//   - Session: cookie HttpOnly "ht-owner-session", token 32 byte ngẫu nhiên,
//     phía server chỉ lưu SHA-256 của token (server/config/owner-sessions.json,
//     chmod 600), TTL 30 ngày, logout vô hiệu hóa. Đổi mật khẩu thì mọi
//     session cũ hết hiệu lực.
//   - Chưa đặt mật khẩu (chưa có owner.json) thì login luôn 401 — trạng thái
//     mặc định sau khi tách, đặt bằng CLI `bun run owner:reset`.
//   - Đọc file config mỗi lần login/verify (không cache) để đặt lại mật khẩu
//     hay xóa file là có hiệu lực ngay, không cần restart server.
import { createHash, randomBytes } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

export const OWNER_COOKIE_NAME = "ht-owner-session";
export const OWNER_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 ngày
export const MIN_OWNER_PASSWORD_LENGTH = 8;

export function ownerConfigDir(standaloneDir: string): string {
  const overrideDir = process.env.OWNER_CONFIG_DIR?.trim();
  return overrideDir ? overrideDir : join(standaloneDir, "server", "config");
}

const ownerFile = (dir: string) => join(dir, "owner.json");
const sessionsFile = (dir: string) => join(dir, "owner-sessions.json");

function ensureDir(dir: string) {
  mkdirSync(dir, { recursive: true });
}

/** Ghi JSON nguyên tử (ghi file tạm rồi đổi tên) + chmod 600. */
function writePrivateJson(path: string, data: unknown) {
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, path);
  chmodSync(path, 0o600);
}

interface OwnerConfig {
  passwordHash: string;
  createdAt: string;
}

interface OwnerSessionRow {
  tokenHash: string;
  expiresAt: string;
}

function readOwnerConfig(dir: string): OwnerConfig | null {
  try {
    const parsed = JSON.parse(readFileSync(ownerFile(dir), "utf-8")) as OwnerConfig;
    return typeof parsed?.passwordHash === "string" ? parsed : null;
  } catch {
    return null;
  }
}

export function isOwnerConfigured(standaloneDir: string): boolean {
  return readOwnerConfig(ownerConfigDir(standaloneDir)) !== null;
}

/** Đặt (lần đầu) hoặc đổi mật khẩu owner. Mọi session cũ bị vô hiệu. */
export async function setOwnerPassword(
  standaloneDir: string,
  password: string,
): Promise<void> {
  if (password.length < MIN_OWNER_PASSWORD_LENGTH) {
    throw new Error(
      `Mật khẩu owner phải từ ${MIN_OWNER_PASSWORD_LENGTH} ký tự trở lên.`,
    );
  }
  const dir = ownerConfigDir(standaloneDir);
  ensureDir(dir);
  // v10.5-W2 (P0-13): Đồng bộ bcrypt cost=10 với bảng teachers để cân bằng độ trễ KDF chống dò vai trò;
  // Bun.password.verify vẫn xác thực tương thích ngược 100% mọi hash cost=12 hiện có trên Production.
  const passwordHash = await Bun.password.hash(password, {
    algorithm: "bcrypt",
    cost: 10,
  });
  writePrivateJson(ownerFile(dir), {
    passwordHash,
    createdAt: new Date().toISOString(),
  });
  // Đổi mật khẩu thì mọi phiên đăng nhập owner cũ hết hiệu lực.
  writePrivateJson(sessionsFile(dir), { sessions: [] });
}

export async function verifyOwnerPassword(
  standaloneDir: string,
  password: string,
): Promise<boolean> {
  const cfg = readOwnerConfig(ownerConfigDir(standaloneDir));
  if (!cfg) return false;
  try {
    return await Bun.password.verify(password, cfg.passwordHash);
  } catch {
    return false;
  }
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function readSessions(dir: string): OwnerSessionRow[] {
  try {
    const parsed = JSON.parse(
      readFileSync(sessionsFile(dir), "utf-8"),
    ) as { sessions?: OwnerSessionRow[] };
    return Array.isArray(parsed?.sessions) ? parsed.sessions : [];
  } catch {
    return [];
  }
}

function writeSessions(dir: string, sessions: OwnerSessionRow[]) {
  ensureDir(dir);
  writePrivateJson(sessionsFile(dir), { sessions });
}

function pruneExpired(sessions: OwnerSessionRow[]): OwnerSessionRow[] {
  const now = Date.now();
  return sessions.filter((s) => new Date(s.expiresAt).getTime() > now);
}

/** Tạo session owner mới; trả token (đưa vào cookie) + thời hạn. */
export function createOwnerSession(standaloneDir: string): {
  token: string;
  expiresAt: Date;
} {
  const dir = ownerConfigDir(standaloneDir);
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + OWNER_SESSION_TTL_MS);
  const sessions = pruneExpired(readSessions(dir));
  sessions.push({ tokenHash: sha256Hex(token), expiresAt: expiresAt.toISOString() });
  writeSessions(dir, sessions);
  return { token, expiresAt };
}

export function verifyOwnerSession(
  standaloneDir: string,
  token: string | null | undefined,
): boolean {
  if (!token) return false;
  const sessions = readSessions(ownerConfigDir(standaloneDir));
  return sessions.some(
    (s) =>
      s.tokenHash === sha256Hex(token) &&
      new Date(s.expiresAt).getTime() > Date.now(),
  );
}

export function revokeOwnerSession(
  standaloneDir: string,
  token: string | null | undefined,
): void {
  if (!token) return;
  const dir = ownerConfigDir(standaloneDir);
  writeSessions(
    dir,
    readSessions(dir).filter((s) => s.tokenHash !== sha256Hex(token)),
  );
}

/** Thu hồi toàn bộ phiên Owner trong owner-sessions.json (dùng cho revokeAllMySessions). */
export function revokeAllOwnerSessions(standaloneDir: string): void {
  writeSessions(ownerConfigDir(standaloneDir), []);
}

/** Xóa toàn bộ file auth owner (dùng khi hủy mật khẩu tạm sau test). */
export function clearOwnerAuth(standaloneDir: string): void {
  const dir = ownerConfigDir(standaloneDir);
  for (const f of [ownerFile(dir), sessionsFile(dir)]) {
    try {
      if (existsSync(f)) unlinkSync(f);
    } catch {
      // Chưa có file — không làm gì.
    }
  }
}

// --- Cookie ---

/** Cookie owner có cần Secure không — bật khi chạy sau HTTPS (deploy). */
export function ownerCookieSecure(): boolean {
  return process.env.OWNER_COOKIE_SECURE !== "0";
}

export function ownerSessionCookie(
  token: string,
  expiresAt: Date,
  secure: boolean,
): string {
  const parts = [
    `${OWNER_COOKIE_NAME}=${token}`,
    "HttpOnly",
    "Path=/",
    "SameSite=Lax",
    `Max-Age=${Math.floor(OWNER_SESSION_TTL_MS / 1000)}`,
    `Expires=${expiresAt.toUTCString()}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function ownerSessionClearCookie(secure: boolean): string {
  const parts = [
    `${OWNER_COOKIE_NAME}=`,
    "HttpOnly",
    "Path=/",
    "SameSite=Lax",
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function parseOwnerSessionToken(
  cookieHeader: string | null,
): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === OWNER_COOKIE_NAME) return rest.join("=").trim() || null;
  }
  return null;
}
