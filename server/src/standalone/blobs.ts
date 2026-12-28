// Blob client local cho server standalone — thay ctx.blobs của Space.
// Giữ nguyên bố cục dữ liệu của Space để bản copy dùng được ngay:
//   blobs/index.sqlite  (bảng blobs: key, content_type, size_bytes, etag,
//                        visibility, created_at_ms, updated_at_ms, object_id)
//   blobs/objects/<2 ký tự đầu sha256>/<sha256 đầy đủ>  (nội dung, bất biến)
// URL công khai: /media/<key>. URL riêng tư: /media/<key>?exp=<unix>&sig=<hmac>
// (HMAC-SHA256(secret, "<key>.<exp>"), hết hạn mặc định 1 giờ).
import { createHash, createHmac, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Database } from "bun:sqlite";
import type { BlobClient, BlobMetadata } from "./shim";

export interface LocalBlobClient extends BlobClient {
  /** Trả file object + metadata cho key (kèm kiểm tra quyền qua exp/sig hoặc Owner bypass). */
  resolve(
    key: string,
    query?: { exp?: string; sig?: string; bypassPrivateAuth?: boolean },
  ): { path: string; meta: BlobMetadata } | null;
  verifySignature(key: string, exp: string, sig: string): boolean;
  close(): void;
}

export interface BlobStoreOptions {
  /** Thư mục blobs/ (chứa index.sqlite + objects/). */
  dir: string;
  /** Secret HMAC cho URL riêng tư. */
  secret: string;
}

function toBuffer(
  data: string | ArrayBuffer | ArrayBufferView | Blob,
): Buffer | Promise<Buffer> {
  if (typeof data === "string") return Buffer.from(data, "utf-8");
  if (data instanceof Blob) return data.arrayBuffer().then((b) => Buffer.from(b));
  if (data instanceof ArrayBuffer) return Buffer.from(data);
  return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
}

function mediaUrl(key: string): string {
  return `/media/${key.split("/").map(encodeURIComponent).join("/")}`;
}

function rowToMeta(row: any): BlobMetadata {
  return {
    key: row.key,
    contentType: row.content_type,
    sizeBytes: row.size_bytes,
    etag: row.etag,
    visibility: row.visibility === "public" ? "public" : "private",
    createdAtMs: row.created_at_ms,
    updatedAtMs: row.updated_at_ms,
  };
}

export function createBlobClient(options: BlobStoreOptions): LocalBlobClient {
  const { dir, secret } = options;
  mkdirSync(join(dir, "objects"), { recursive: true });
  const db = new Database(join(dir, "index.sqlite"));
  db.exec("PRAGMA journal_mode=WAL");
  db.exec("PRAGMA busy_timeout=5000");
  db.exec(`CREATE TABLE IF NOT EXISTS blobs (
    key TEXT PRIMARY KEY,
    content_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    etag TEXT NOT NULL,
    visibility TEXT NOT NULL DEFAULT 'private',
    created_at_ms INTEGER NOT NULL,
    updated_at_ms INTEGER NOT NULL,
    object_id TEXT NOT NULL
  )`);

  const getRow = db.query("SELECT * FROM blobs WHERE key = ?");
  const listRows = db.query(
    "SELECT * FROM blobs WHERE key LIKE ? ORDER BY key ASC",
  );
  const countObject = db.query(
    "SELECT COUNT(*) as n FROM blobs WHERE object_id = ?",
  );
  const upsert = db.query(`INSERT INTO blobs
    (key, content_type, size_bytes, etag, visibility, created_at_ms, updated_at_ms, object_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET
      content_type = excluded.content_type,
      size_bytes = excluded.size_bytes,
      etag = excluded.etag,
      visibility = excluded.visibility,
      updated_at_ms = excluded.updated_at_ms,
      object_id = excluded.object_id`);
  const deleteRow = db.query("DELETE FROM blobs WHERE key = ?");

  function objectPath(objectId: string): string {
    return join(dir, "objects", objectId.slice(0, 2), objectId);
  }

  function sign(key: string, exp: number): string {
    return createHmac("sha256", secret).update(`${key}.${exp}`).digest("hex");
  }

  function verifySignature(key: string, exp: string, sig: string): boolean {
    const expNum = Number(exp);
    if (!Number.isFinite(expNum) || expNum * 1000 < Date.now()) return false;
    if (!/^[0-9a-f]{64}$/.test(sig)) return false;
    const expected = sign(key, expNum);
    // So sánh hằng thời gian để tránh rò rỉ qua timing.
    let diff = 0;
    for (let i = 0; i < 64; i++) diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i);
    return diff === 0;
  }

  const client: LocalBlobClient = {
    async put(key, data, opts) {
      const buf = await toBuffer(data);
      const objectId = createHash("sha256").update(buf).digest("hex");
      const path = objectPath(objectId);
      mkdirSync(join(dir, "objects", objectId.slice(0, 2)), { recursive: true });
      if (!existsSync(path)) writeFileSync(path, buf);
      const now = Date.now();
      const existing = getRow.get(key) as any;
      upsert.run(
        key,
        opts?.contentType ?? "application/octet-stream",
        buf.length,
        objectId,
        opts?.public ? "public" : "private",
        existing ? existing.created_at_ms : now,
        now,
        objectId,
      );
      return { key, url: await this.getUrl(key, { public: opts?.public }) };
    },

    async getUrl(key, opts) {
      const row = getRow.get(key) as any;
      if (!row) throw new Error(`blob not found: ${key}`);
      if (opts?.public === true || (opts?.public !== false && row.visibility === "public")) {
        return mediaUrl(key);
      }
      const exp = Math.floor(Date.now() / 1000) + (opts?.expiresInSeconds ?? 3600);
      return `${mediaUrl(key)}?exp=${exp}&sig=${sign(key, exp)}`;
    },

    async delete(key) {
      const row = getRow.get(key) as any;
      if (!row) return;
      deleteRow.run(key);
      const stillUsed = (countObject.get(row.object_id) as any).n as number;
      if (stillUsed === 0) {
        try {
          const { unlinkSync } = await import("node:fs");
          unlinkSync(objectPath(row.object_id));
        } catch {
          // File object đã mất — index đã xóa là đủ.
        }
      }
    },

    async head(key) {
      const row = getRow.get(key) as any;
      return row ? rowToMeta(row) : null;
    },

    async list(prefix) {
      const rows = listRows.all(`${prefix ?? ""}%`) as any[];
      return rows.map(rowToMeta);
    },

    resolve(key, query) {
      const row = getRow.get(key) as any;
      if (!row) return null;
      const meta = rowToMeta(row);
      if (meta.visibility === "public") {
        const path = objectPath(row.object_id);
        return existsSync(path) ? { path, meta } : null;
      }
      if (query?.bypassPrivateAuth === true) {
        const path = objectPath(row.object_id);
        return existsSync(path) ? { path, meta } : null;
      }
      if (query?.exp && query?.sig && verifySignature(key, query.exp, query.sig)) {
        const path = objectPath(row.object_id);
        return existsSync(path) ? { path, meta } : null;
      }
      return null;
    },

    verifySignature,

    signPathQuery(key: string, expiresInSeconds = 7200): string {
      const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
      return `exp=${exp}&sig=${sign(key, exp)}`;
    },

    close() {
      db.close();
    },
  };
  return client;
}

/** Lấy secret HMAC cho media: ưu tiên env, nếu chưa có thì tạo + lưu file. */
export function loadMediaSecret(standaloneDir: string): string {
  const fromEnv = process.env.MEDIA_SIGN_SECRET;
  if (fromEnv && fromEnv.length >= 16) return fromEnv;
  const file = join(standaloneDir, ".media-secret");
  if (existsSync(file)) {
    const saved = readFileSync(file, "utf-8").trim();
    if (saved.length >= 16) return saved;
  }
  const secret = randomBytes(32).toString("hex");
  writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}
