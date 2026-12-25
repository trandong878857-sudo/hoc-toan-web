// Hợp đồng Thi công Kỹ thuật Toàn diện v9.9 — Danh mục 14 Khóa Đơn lẻ, Reboot Unseal, Signed Video <=10m, Guest Claim PIN & Xóa Trẻ Em Xuyên Backup
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { sha256HexSync } from "./cryptoApprovalAndBulk";

export interface KeyInventorySpecV99 {
  readonly keyId:
    | "KEY-01"
    | "KEY-02"
    | "KEY-03"
    | "KEY-04"
    | "KEY-05"
    | "KEY-06"
    | "KEY-07"
    | "KEY-08"
    | "KEY-09"
    | "KEY-10"
    | "KEY-11"
    | "KEY-12"
    | "KEY-13"
    | "KEY-14";
  readonly name: string;
  readonly purpose: string;
  readonly storageLocation: string;
  readonly rotationDays: number;
  readonly separatedFromHostAndBackup: boolean;
  readonly requiredInTmpfsAtBoot: boolean;
}

export const KEY_INVENTORY_14_V99: readonly KeyInventorySpecV99[] = [
  { keyId: "KEY-01", name: "K_MASTER_KEK", purpose: "AES-256-GCM bọc DEK_student", storageLocation: "External KMS / Vault ngoài debian-2", rotationDays: 90, separatedFromHostAndBackup: true, requiredInTmpfsAtBoot: false },
  { keyId: "KEY-02", name: "K_BACKUP_AGE_KEYPAIR", purpose: "PUB mã hóa backup trên host; PRIV giải mã cất ở KMS tài khoản khác", storageLocation: "PUB: /etc/hghd/backup_age.pub; PRIV: Offline KMS (hủy sau 30d)", rotationDays: 7, separatedFromHostAndBackup: true, requiredInTmpfsAtBoot: false },
  { keyId: "KEY-03", name: "DEK_student", purpose: "Khóa dữ liệu riêng từng học sinh <18 tuổi", storageLocation: "student_crypto_keys.wrapped_dek (chỉ bản bọc bởi KEY-01)", rotationDays: 90, separatedFromHostAndBackup: true, requiredInTmpfsAtBoot: false },
  { keyId: "KEY-04", name: "K_APPROVER_PASSKEY_ES256", purpose: "Ký số phê duyệt plan_hash từng Admin", storageLocation: "PRIV: FIDO2 Hardware Token; PUB: /etc/hghd/approver_pubkeys.json (ro)", rotationDays: 180, separatedFromHostAndBackup: true, requiredInTmpfsAtBoot: false },
  { keyId: "KEY-05", name: "K_WITNESS_COSIGN_ED25519", purpose: "External Witness đồng ký phiếu & biên lai WORM", storageLocation: "PRIV: External Witness Worker; PUB: ghim trong Kernel", rotationDays: 90, separatedFromHostAndBackup: true, requiredInTmpfsAtBoot: false },
  { keyId: "KEY-06", name: "K_AUDIT_SHIPPER_ED25519", purpose: "BG-1 ký lô sự kiện đẩy lên WORM", storageLocation: "/run/hghd-secrets/key06_audit_ed25519 (tmpfs 0400)", rotationDays: 90, separatedFromHostAndBackup: true, requiredInTmpfsAtBoot: true },
  { keyId: "KEY-07", name: "K_WORM_PUT_CREDENTIAL", purpose: "Token chỉ-ghi s3:PutObject lên R2/S3 Object Lock (0 quyền Delete)", storageLocation: "/run/hghd-secrets/key07_worm_put (tmpfs 0400)", rotationDays: 60, separatedFromHostAndBackup: true, requiredInTmpfsAtBoot: true },
  { keyId: "KEY-08", name: "K_TLS_ORIGIN_MTLS", purpose: "Khóa TLS / Cloudflare Origin Pull mTLS của Reverse Proxy", storageLocation: "/run/edge-secrets/key08_tls (tách UID khỏi Bun)", rotationDays: 60, separatedFromHostAndBackup: true, requiredInTmpfsAtBoot: false },
  { keyId: "KEY-09", name: "K_SESSION_HMAC_PEPPER", purpose: "Băm HMAC token phiên Web/Mobile/PAT & OTP 6 số", storageLocation: "/run/hghd-secrets/key09_session_pepper (tmpfs 0400)", rotationDays: 60, separatedFromHostAndBackup: true, requiredInTmpfsAtBoot: true },
  { keyId: "KEY-10", name: "K_MEDIA_STREAM_HMAC", purpose: "Ký URL Byte-Range video trả phí <= 10 phút gắn entitlement_ver", storageLocation: "/run/hghd-secrets/key10_media_hmac (tmpfs 0400)", rotationDays: 30, separatedFromHostAndBackup: true, requiredInTmpfsAtBoot: true },
  { keyId: "KEY-11", name: "K_INTERNAL_TRON_DE_API", purpose: "X-API-Key xác thực loopback Bun <-> tron-de-api 127.0.0.1:8000", storageLocation: "/run/hghd-secrets/key11_tronde_internal (tmpfs 0400)", rotationDays: 60, separatedFromHostAndBackup: true, requiredInTmpfsAtBoot: true },
  { keyId: "KEY-12", name: "K_SEPAY_WEBHOOK_SECRET", purpose: "Xác thực HMAC webhook biến động số dư SePay", storageLocation: "/run/hghd-secrets/key12_sepay_webhook (tmpfs 0400)", rotationDays: 90, separatedFromHostAndBackup: true, requiredInTmpfsAtBoot: true },
  { keyId: "KEY-13", name: "K_SEPAY_API_TOKEN", purpose: "Token gọi chiều đi đối soát cổng thanh toán SePay", storageLocation: "/run/hghd-secrets/key13_sepay_api (tmpfs 0400)", rotationDays: 90, separatedFromHostAndBackup: true, requiredInTmpfsAtBoot: true },
  { keyId: "KEY-14", name: "K_OUTBOUND_PROVIDERS", purpose: "Tách từng tệp riêng cho SMTP, Resend, Gemini AI (doc-worker nhận 0 tệp)", storageLocation: "/run/hghd-secrets/key14_* (tmpfs 0400)", rotationDays: 90, separatedFromHostAndBackup: true, requiredInTmpfsAtBoot: true },
];

export interface VersionedHmacKeyRing {
  currKid: string;
  currSecret: Buffer;
  prevKid: string | null;
  prevSecret: Buffer | null;
  prevValidUntilMs: number;
  revokedKids: Set<string>;
}

/** Quản lý xoay khóa nóng (`[curr, prev]`) không rớt phiên hợp lệ và thu hồi tức thì `kid` bị lộ. */
export class RotatingHmacKeyManager {
  private ring: VersionedHmacKeyRing;

  constructor(initialKid: string, initialSecret: string | Buffer) {
    this.ring = {
      currKid: initialKid,
      currSecret: Buffer.isBuffer(initialSecret) ? initialSecret : Buffer.from(initialSecret, "utf8"),
      prevKid: null,
      prevSecret: null,
      prevValidUntilMs: 0,
      revokedKids: new Set(),
    };
  }

  rotate(newKid: string, newSecret: string | Buffer, overlapWindowMs: number, nowMs: number): void {
    this.ring = {
      currKid: newKid,
      currSecret: Buffer.isBuffer(newSecret) ? newSecret : Buffer.from(newSecret, "utf8"),
      prevKid: this.ring.currKid,
      prevSecret: this.ring.currSecret,
      prevValidUntilMs: nowMs + Math.max(0, overlapWindowMs),
      revokedKids: this.ring.revokedKids,
    };
  }

  revokeKidImmediately(kid: string): void {
    this.ring.revokedKids.add(kid);
    if (this.ring.prevKid === kid) {
      this.ring.prevKid = null;
      this.ring.prevSecret = null;
      this.ring.prevValidUntilMs = 0;
    }
  }

  sign(payload: string): { kid: string; mac: string } {
    if (this.ring.revokedKids.has(this.ring.currKid)) {
      throw new Error("CURRENT_KID_REVOKED");
    }
    const mac = createHmac("sha256", this.ring.currSecret).update(payload).digest("base64url");
    return { kid: this.ring.currKid, mac };
  }

  verify(kid: string, payload: string, mac: string, nowMs: number): boolean {
    if (this.ring.revokedKids.has(kid)) return false;
    if (kid === this.ring.currKid) {
      const expected = createHmac("sha256", this.ring.currSecret).update(payload).digest("base64url");
      return expected === mac;
    }
    if (kid === this.ring.prevKid && this.ring.prevSecret && nowMs <= this.ring.prevValidUntilMs) {
      const expected = createHmac("sha256", this.ring.prevSecret).update(payload).digest("base64url");
      return expected === mac;
    }
    return false;
  }
}

/**
 * Máy trạng thái Khôi phục Khóa RAM sau Reboot (`503 SEALED_WAITING_KEYS -> KMS tmpfs Unseal -> READY`):
 * Không bao giờ lưu khóa rõ trên đĩa để tự đọc lúc boot; thiếu khóa RAM thì trả 503 sạch không crash-loop.
 */
export class TmpfsHostSealController {
  private sealed: boolean;
  private loadedSecrets = new Map<string, Buffer>();
  private unsealReceipts: string[] = [];

  constructor(startSealed = false) {
    this.sealed = startSealed;
  }

  isSealed(): boolean {
    return this.sealed;
  }

  simulateHostRebootWipeTmpfs(): void {
    for (const buf of this.loadedSecrets.values()) {
      buf.fill(0); // Zeroize RAM
    }
    this.loadedSecrets.clear();
    this.sealed = true;
  }

  assertReadyOrThrow503(): void {
    if (this.sealed) {
      const err = new Error("503 SEALED_WAITING_KEYS: Máy chủ vừa khởi động lại, đang chờ KMS Unseal vào RAM tmpfs.");
      (err as any).httpStatus = 503;
      (err as any).code = "SEALED_WAITING_KEYS";
      throw err;
    }
  }

  unsealFromAttestedKmsBundle(opts: {
    hostRevokedOnKms: boolean;
    secretsByKeyId: Record<string, string>;
    witnessReceiptSig: string;
  }): { status: "READY"; loadedCount: number } {
    if (opts.hostRevokedOnKms) {
      throw new Error("KMS_HOST_REVOKED: Máy chủ đã bị đánh dấu thu hồi trên KMS.");
    }
    const requiredBootKeys = KEY_INVENTORY_14_V99.filter((k) => k.requiredInTmpfsAtBoot).map((k) => k.keyId);
    for (const reqKey of requiredBootKeys) {
      const val = opts.secretsByKeyId[reqKey];
      if (!val || val.length < 16) {
        throw new Error(`UNSEAL_INCOMPLETE_MANIFEST: Thiếu khóa bắt buộc ${reqKey} trong gói RAM.`);
      }
    }
    for (const [k, v] of Object.entries(opts.secretsByKeyId)) {
      if (k === "KEY-01" || k === "KEY-02-PRIV") {
        throw new Error(`FORBIDDEN_KEY_ON_HOST: Tuyệt đối cấm nạp ${k} xuống máy chủ debian-2!`);
      }
      this.loadedSecrets.set(k, Buffer.from(v, "utf8"));
    }
    this.unsealReceipts.push(opts.witnessReceiptSig);
    this.sealed = false;
    return { status: "READY", loadedCount: this.loadedSecrets.size };
  }
}

export const MAX_MEDIA_STREAM_TTL_MS = 10 * 60 * 1000; // 10 phút cứng

/** Ký URL phát video Byte-Range (`KEY-10`) sống <= 10 phút và gắn cứng `studentId` + `entitlementVer`. */
export function signPaidVideoStreamToken(
  keyManager: RotatingHmacKeyManager,
  opts: { mediaPath: string; studentId: number; entitlementVer: number; nowMs: number; ttlMs?: number },
): { expMs: number; kid: string; sig: string } {
  const ttl = Math.min(MAX_MEDIA_STREAM_TTL_MS, Math.max(5_000, opts.ttlMs ?? MAX_MEDIA_STREAM_TTL_MS));
  const expMs = opts.nowMs + ttl;
  const payload = `${opts.mediaPath}|${opts.studentId}|${opts.entitlementVer}|${expMs}`;
  const { kid, mac } = keyManager.sign(payload);
  return { expMs, kid, sig: mac };
}

export function verifyPaidVideoStreamToken(
  keyManager: RotatingHmacKeyManager,
  opts: {
    mediaPath: string;
    studentId: number;
    liveEntitlementVer: number;
    tokenEntitlementVer: number;
    expMs: number;
    kid: string;
    sig: string;
    nowMs: number;
  },
): { ok: boolean; reason?: string } {
  if (opts.nowMs > opts.expMs) return { ok: false, reason: "VIDEO_TOKEN_EXPIRED" };
  if (opts.tokenEntitlementVer !== opts.liveEntitlementVer) {
    return { ok: false, reason: "ENTITLEMENT_VER_MISMATCH" };
  }
  const payload = `${opts.mediaPath}|${opts.studentId}|${opts.tokenEntitlementVer}|${opts.expMs}`;
  if (!keyManager.verify(opts.kid, payload, opts.sig, opts.nowMs)) {
    return { ok: false, reason: "INVALID_VIDEO_HMAC" };
  }
  return { ok: true };
}

/** Bọc/mở khóa `DEK_student` bằng `KEY-01 (K_MASTER_KEK)` trên KMS (AES-256-GCM) phục vụ Crypto-Shredding. */
export function wrapStudentDekWithMasterKek(masterKek32Bytes: Buffer, dek32Bytes: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", masterKek32Bytes, iv);
  const enc = Buffer.concat([cipher.update(dek32Bytes), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${enc.toString("base64url")}`;
}

export function unwrapStudentDekWithMasterKek(masterKek32Bytes: Buffer, wrapped: string): Buffer {
  const [ivB64, tagB64, encB64] = wrapped.split(".");
  if (!ivB64 || !tagB64 || !encB64) throw new Error("WRAPPED_DEK_CORRUPT");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    masterKek32Bytes,
    Buffer.from(ivB64, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(encB64, "base64url")), decipher.final()]);
}

/**
 * Máy trạng thái Nhận bài Khách (`Guest Attempt Claiming` trên máy dùng chung):
 * - Bắt buộc khớp `guestToken` (HttpOnly cookie) + mã `PIN 4 số`
 * - Trong vòng 24 giờ từ `started_at`
 * - Học sinh `studentId` chưa có bất kỳ lượt làm bài nào khác trên cùng `link_id` (chống thi 5 lần chọn điểm cao!)
 * - Không bao giờ trả `answerTex` nếu link đang trong cửa sổ `GLOBAL_CONTEST_LOCK`.
 */
export function claimGuestAttemptAtomicDb(
  rawSqlite: { exec: (s: string) => void; query: (q: string) => { all: (...p: any[]) => any[]; run: (...p: any[]) => any } },
  opts: {
    attemptId: number;
    studentId: number;
    guestTokenPlain: string;
    pin4Digit: string;
    nowMs: number;
    isGlobalContestLocked: boolean;
  },
): { claimed: true; attemptId: number; solutionsUnlocked: boolean } {
  if (!/^\d{4}$/.test(opts.pin4Digit)) {
    throw new Error("INVALID_GUEST_PIN: Mã PIN nhận bài phải gồm đúng 4 chữ số.");
  }
  const guestTokenHash = sha256HexSync(opts.guestTokenPlain);
  const pinHash = sha256HexSync(`guest-pin:${opts.attemptId}:${opts.pin4Digit}`);

  rawSqlite.exec("BEGIN IMMEDIATE");
  try {
    const attempt = rawSqlite
      .query(
        `SELECT id, link_id, student_id, guest_token_hash, started_at
           FROM exam_attempts WHERE id = ? LIMIT 1`,
      )
      .all(opts.attemptId)[0] as any;
    if (!attempt) throw new Error("ATTEMPT_NOT_FOUND");
    if (attempt.student_id !== null) throw new Error("ATTEMPT_ALREADY_CLAIMED");
    if (!attempt.guest_token_hash || attempt.guest_token_hash !== guestTokenHash) {
      throw new Error("INVALID_GUEST_TOKEN");
    }
    const startedMs = Number(attempt.started_at);
    if (opts.nowMs - startedMs > 24 * 3600 * 1000) {
      throw new Error("CLAIM_WINDOW_EXPIRED_24H");
    }
    const pinRow = rawSqlite
      .query(`SELECT pin_hash, claimed_by_student_id FROM guest_attempt_pins WHERE attempt_id = ? LIMIT 1`)
      .all(opts.attemptId)[0] as any;
    if (!pinRow || pinRow.pin_hash !== pinHash || pinRow.claimed_by_student_id !== null) {
      throw new Error("INVALID_GUEST_PIN");
    }
    const dup = rawSqlite
      .query(`SELECT id FROM exam_attempts WHERE link_id = ? AND student_id = ? LIMIT 1`)
      .all(attempt.link_id, opts.studentId)[0];
    if (dup) {
      throw new Error("DUPLICATE_ATTEMPT_ON_LINK");
    }

    rawSqlite
      .query(
        `UPDATE exam_attempts
            SET student_id = ?, guest_name = NULL, guest_class = NULL, guest_token_hash = NULL
          WHERE id = ? AND student_id IS NULL`,
      )
      .run(opts.studentId, opts.attemptId);
    rawSqlite
      .query(
        `UPDATE guest_attempt_pins
            SET claimed_by_student_id = ?, claimed_at_ms = ?
          WHERE attempt_id = ?`,
      )
      .run(opts.studentId, opts.nowMs, opts.attemptId);

    rawSqlite.exec("COMMIT");
    return {
      claimed: true,
      attemptId: opts.attemptId,
      solutionsUnlocked: !opts.isGlobalContestLocked,
    };
  } catch (err) {
    try {
      rawSqlite.exec("ROLLBACK");
    } catch {}
    throw err;
  }
}

/**
 * Xóa sạch PII trẻ em ở cả các bảng động bị sót (`student_plus_orders`, `offline_course_email_grants`, `orders`, `promo_redemptions`),
 * hủy `DEK_student` (Crypto-Shredding) và ghi `erasure_tombstone` để quét lại khi Restore Backup (`Restore Scrub Gate`).
 */
export function scrubDynamicStudentPiiAndRecordTombstoneDb(
  rawSqlite: { exec: (s: string) => void; query: (q: string) => { all: (...p: any[]) => any[]; run: (...p: any[]) => any } },
  opts: {
    studentId: number;
    studentEmail: string | null;
    tombstonePepper: string;
    nowMs: number;
    wormReceiptSig?: string;
  },
): { tombstoneHash: string } {
  rawSqlite.exec("PRAGMA secure_delete = ON");
  const normEmail = (opts.studentEmail ?? "").trim().toLowerCase();
  const hasTable = (name: string) =>
    Boolean(
      rawSqlite
        .query(`SELECT name FROM sqlite_master WHERE type='table' AND name = ? LIMIT 1`)
        .all(name)[0],
    );

  // 1. Dọn sạch PII trong bảng động student_plus_orders (giữ order_code, amount_vnd, paid_at vô danh cho kế toán thuế)
  if (hasTable("student_plus_orders")) {
    const colInfos = rawSqlite.query(`PRAGMA table_info(student_plus_orders)`).all() as Array<{ name: string; notnull?: number }>;
    const cols = new Set(colInfos.map((c) => c.name));
    const stuIdNotNull = Boolean(colInfos.find((c) => c.name === "student_id")?.notnull);
    const sets: string[] = [stuIdNotNull ? "student_id = 0" : "student_id = NULL"];
    if (cols.has("student_email")) sets.push("student_email = ''");
    if (cols.has("student_name")) sets.push("student_name = 'Học sinh đã xóa'");
    if (cols.has("buyer_email")) sets.push("buyer_email = ''");
    if (cols.has("buyer_name")) sets.push("buyer_name = ''");
    if (cols.has("claim_token_hash")) sets.push("claim_token_hash = ''");
    rawSqlite
      .query(
        `UPDATE student_plus_orders SET ${sets.join(", ")}
          WHERE student_id = ? ${normEmail && cols.has("student_email") ? "OR lower(student_email) = ?" : ""}`,
      )
      .run(...(normEmail && cols.has("student_email") ? [opts.studentId, normEmail] : [opts.studentId]));
  }

  // 2. Dọn sạch PII trong bảng động offline_course_email_grants
  if (hasTable("offline_course_email_grants")) {
    if (normEmail) {
      rawSqlite
        .query(
          `DELETE FROM offline_course_email_grants
            WHERE claimed_student_id = ? OR lower(student_email) = ?`,
        )
        .run(opts.studentId, normEmail);
    } else {
      rawSqlite
        .query(`DELETE FROM offline_course_email_grants WHERE claimed_student_id = ?`)
        .run(opts.studentId);
    }
  }

  // 3. Ẩn danh PII người học trên bảng orders / promo_redemptions nếu có
  if (hasTable("orders") && normEmail) {
    const oCols = new Set(
      (rawSqlite.query(`PRAGMA table_info(orders)`).all() as Array<{ name: string }>).map((c) => c.name),
    );
    if (oCols.has("learner_email") && oCols.has("learner_name")) {
      rawSqlite
        .query(`UPDATE orders SET learner_email = '', learner_name = 'Đã xóa PII' WHERE lower(learner_email) = ?`)
        .run(normEmail);
    }
  }
  if (hasTable("promo_redemptions") && normEmail) {
    rawSqlite
      .query(`UPDATE promo_redemptions SET buyer_email = '' WHERE lower(buyer_email) = ?`)
      .run(normEmail);
  }

  // 4. Crypto-Shredding: xóa trắng wrapped_dek trong student_crypto_keys
  if (hasTable("student_crypto_keys")) {
    rawSqlite
      .query(
        `UPDATE student_crypto_keys
            SET wrapped_dek = '', shredded_at_ms = ?, updated_at_ms = ?
          WHERE student_id = ?`,
      )
      .run(opts.nowMs, opts.nowMs, opts.studentId);
    rawSqlite.query(`DELETE FROM student_crypto_keys WHERE student_id = ?`).run(opts.studentId);
  }

  // 5. Ghi erasure_tombstone để chống hồi sinh khi Restore Backup < 30 ngày
  const tombstoneHash = sha256HexSync(`${opts.tombstonePepper}:student:${opts.studentId}`);
  if (hasTable("erasure_tombstones")) {
    rawSqlite
      .query(
        `INSERT OR REPLACE INTO erasure_tombstones (tombstone_hash, student_id_hint, erased_at_ms, worm_receipt_sig)
         VALUES (?, NULL, ?, ?)`,
      )
      .run(tombstoneHash, opts.nowMs, opts.wormReceiptSig ?? "LOCAL_TOMBSTONE");
  }
  return { tombstoneHash };
}

/**
 * Cổng Quét Xóa Khi Restore Backup (`Restore Scrub Gate`):
 * Nhận danh sách `tombstoneHashes` kéo từ External WORM về, tự tìm mọi `students.id` khớp băm trong bản backup cũ
 * và xóa sạch toàn bộ PII + hủy `DEK_student` TRƯỚC KHI mở cổng HTTP `3000`!
 */
export function runRestoreTombstoneScrubGateDb(
  rawSqlite: { exec: (s: string) => void; query: (q: string) => { all: (...p: any[]) => any[]; run: (...p: any[]) => any } },
  opts: {
    wormTombstoneHashes: ReadonlySet<string>;
    tombstonePepper: string;
    nowMs: number;
  },
): { scrubbedStudentIds: number[] } {
  rawSqlite.exec("PRAGMA secure_delete = ON");
  const rows = rawSqlite.query(`SELECT id, email FROM students`).all() as Array<{
    id: number;
    email: string | null;
  }>;
  const scrubbed: number[] = [];
  for (const stu of rows) {
    const candidateHash = sha256HexSync(`${opts.tombstonePepper}:student:${stu.id}`);
    if (opts.wormTombstoneHashes.has(candidateHash)) {
      scrubDynamicStudentPiiAndRecordTombstoneDb(rawSqlite, {
        studentId: stu.id,
        studentEmail: stu.email,
        tombstonePepper: opts.tombstonePepper,
        nowMs: opts.nowMs,
        wormReceiptSig: "RESTORE_SCRUB_REPLAY",
      });
      rawSqlite.query(`DELETE FROM students WHERE id = ?`).run(stu.id);
      scrubbed.push(stu.id);
    }
  }
  rawSqlite.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  return { scrubbedStudentIds: scrubbed };
}
