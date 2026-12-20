// Mã hóa hai chiều định danh chia sẻ (/s/:loai/:slug) chống cào tuần tự ngân hàng 24.427+ câu.
// Sử dụng khóa bí mật .media-secret sẵn có (hoặc biến môi trường khi chạy unit test), không cần bảng tra cứu phụ.

import { createHmac, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export { latexToPlainUnicode } from "./latexToPlainUnicode";

export type ShareFrameType = "casio" | "cau-hoi" | "kien-thuc";

const BASE62_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
const SIG_LENGTH = 8;
const QUESTION_PREFIX = "q_";
const MAX_QUESTION_ID = 0x7fffffff; // 2,147,483,647
const SAFE_PUBLIC_SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/;

const FALLBACK_DEV_SECRET = "hoc-toan-share-slug-dev-fallback-secret-v1";
const secretCacheByDir = new Map<string, string>();

/** Lấy khóa bí mật HMAC từ tham số, biến môi trường hoặc tệp .media-secret sẵn có (không ghi file mới khi test). */
export function resolveShareSecret(opts?: { secret?: string; standaloneDir?: string }): string {
  const direct = opts?.secret?.trim();
  if (direct && direct.length >= 16) return direct;

  const fromEnv = (process.env.MEDIA_SIGN_SECRET ?? process.env.SHARE_SLUG_SECRET ?? "").trim();
  if (fromEnv.length >= 16) return fromEnv;

  const dir = opts?.standaloneDir ?? process.cwd();
  const cached = secretCacheByDir.get(dir);
  if (cached) return cached;

  const candidatePaths = [join(dir, ".media-secret"), join(dir, "..", ".media-secret")];
  for (const file of candidatePaths) {
    try {
      if (existsSync(file)) {
        const saved = readFileSync(file, "utf-8").trim();
        if (saved.length >= 16) {
          secretCacheByDir.set(dir, saved);
          return saved;
        }
      }
    } catch {
      // Bỏ qua lỗi đọc tệp và thử nguồn tiếp theo
    }
  }
  return FALLBACK_DEV_SECRET;
}

function toBase62(value: number): string {
  if (value === 0) return "0";
  let n = value >>> 0;
  let out = "";
  while (n > 0) {
    out = BASE62_ALPHABET[n % 62]! + out;
    n = Math.floor(n / 62);
  }
  return out;
}

function fromBase62(str: string): number | null {
  if (!str || str.length > 10) return null;
  let value = 0;
  for (let i = 0; i < str.length; i++) {
    const idx = BASE62_ALPHABET.indexOf(str[i]!);
    if (idx < 0) return null;
    value = value * 62 + idx;
    if (value > 0xffffffff) return null;
  }
  return value >>> 0;
}

function deriveXorMask(secret: string): number {
  const digest = createHmac("sha256", secret).update("ht:share:q-mask:v1").digest();
  // Giữ 31 bit dương để (id ^ mask) luôn nằm trong 0..0x7fffffff
  return digest.readUInt32BE(0) & 0x7fffffff;
}

function computeQuestionSig(id: number, secret: string): string {
  const digest = createHmac("sha256", secret).update(`ht:share:q-sig:v1:${id}`).digest();
  // Chuyển 6 byte đầu (48 bit) sang đúng 8 ký tự Base62 cố định
  let acc = BigInt(0);
  for (let i = 0; i < 6; i++) {
    acc = (acc << BigInt(8)) | BigInt(digest[i]!);
  }
  let out = "";
  for (let i = 0; i < SIG_LENGTH; i++) {
    const rem = Number(acc % BigInt(62));
    out = BASE62_ALPHABET[rem]! + out;
    acc = acc / BigInt(62);
  }
  return out;
}

/**
 * Mã hóa ID câu hỏi ngân hàng thành slug chia sẻ an toàn (ví dụ `q_7k9m2p8x...`),
 * KHÔNG để lộ ID số tự tăng và chống duyệt tuần tự 24.427+ câu.
 */
export function encodeQuestionSlug(id: number, secret?: string): string {
  if (!Number.isInteger(id) || id < 1 || id > MAX_QUESTION_ID) {
    throw new Error(`Invalid question id for share slug: ${id}`);
  }
  const key = resolveShareSecret({ secret });
  const mask = deriveXorMask(key);
  const obfuscated = (id ^ mask) >>> 0;
  const payload = toBase62(obfuscated);
  const sig = computeQuestionSig(id, key);
  return `${QUESTION_PREFIX}${payload}${sig}`;
}

/**
 * Giải mã & xác thực chữ ký HMAC cho slug câu hỏi trong O(1).
 * Mọi ID số trần (`25990`) hoặc slug bị sửa dù 1 ký tự đều trả `null` (-> 404).
 */
export function decodeQuestionSlug(slug: string, secret?: string): number | null {
  if (typeof slug !== "string") return null;
  const trimmed = slug.trim();
  if (!trimmed.startsWith(QUESTION_PREFIX)) return null;
  const body = trimmed.slice(QUESTION_PREFIX.length);
  if (body.length <= SIG_LENGTH || body.length > SIG_LENGTH + 8) return null;

  const payload = body.slice(0, body.length - SIG_LENGTH);
  const providedSig = body.slice(body.length - SIG_LENGTH);
  if (!/^[0-9A-Za-z]+$/.test(payload) || !/^[0-9A-Za-z]{8}$/.test(providedSig)) {
    return null;
  }

  const obfuscated = fromBase62(payload);
  if (obfuscated === null) return null;

  const key = resolveShareSecret({ secret });
  const mask = deriveXorMask(key);
  const candidateId = (obfuscated ^ mask) >>> 0;
  if (candidateId < 1 || candidateId > MAX_QUESTION_ID) return null;

  // Kiểm tra canonical payload (chống thêm số 0 dẫn đầu để giả mạo slug)
  if (toBase62(obfuscated) !== payload) return null;

  const expectedSig = computeQuestionSig(candidateId, key);
  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  return candidateId;
}

export function isShareFrameType(value: string): value is ShareFrameType {
  return value === "casio" || value === "cau-hoi" || value === "kien-thuc";
}

export function isValidPublicSlug(slug: string): boolean {
  return SAFE_PUBLIC_SLUG_RE.test(slug.trim());
}

export function buildSharePath(
  type: ShareFrameType,
  slug: string,
  calc?: "580" | "880" | null,
): string {
  const base = `/s/${type}/${encodeURIComponent(slug.trim())}`;
  return calc === "580" || calc === "880" ? `${base}?calc=${calc}` : base;
}
