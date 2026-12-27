// Hợp đồng Khắc phục v10.4-W1 — Containment P0, Bảo mật At-Rest, Step-Up Backup, Canonical Origin Lock & Hậu quả INC-01..04
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { sql, type SQL } from "drizzle-orm";
import * as schema from "../schema";

export const APPROVED_BANK_MIN_AUDIT_COUNT = 2;

/**
 * Cổng SQL bắt buộc cho mọi luồng Học sinh, Khóa học, Đề luyện, Sinh đề ma trận và Giáo viên thường:
 * chỉ phục vụ câu đã qua kiểm duyệt vòng 2 (`COALESCE(audit_count, 2) >= 2`),
 * cách ly tuyệt đối 1.091 câu HOLD (`audit_count = 1`: 441 P0 + 650 P1).
 */
export function approvedBankQuestionWhereSql(): SQL {
  return sql`COALESCE(${schema.bankQuestions.auditCount}, 2) >= 2`;
}

export function isApprovedBankQuestionRow(row: { auditCount?: number | null; audit_count?: number | null }): boolean {
  const raw = row.auditCount !== undefined ? row.auditCount : row.audit_count;
  return Number(raw ?? 2) >= APPROVED_BANK_MIN_AUDIT_COUNT;
}

const auditColCheckedDbs = new WeakMap<object, boolean>();

export function hasBankAuditCountColumn(db: unknown): boolean {
  if (!db || typeof db !== "object") return false;
  const cached = auditColCheckedDbs.get(db);
  if (cached !== undefined) return cached;
  try {
    const d = db as { all?: <T>(q: ReturnType<typeof sql>) => T[] };
    if (typeof d.all === "function") {
      const cols = d.all<{ name?: string }>(sql`PRAGMA table_info(bank_questions)`) ?? [];
      const has = cols.some((c) => c.name === "audit_count");
      auditColCheckedDbs.set(db, has);
      return has;
    }
  } catch {}
  return false;
}

const tierColsEnsuredDbs = new WeakSet<object>();

/**
 * W7-1 (R41-062..064 | Yêu cầu A1): Đảm bảo an toàn dạng expand-only các cột
 * `tier_code` và `tier_meta_json` trên `bank_questions` (không tạo migration phá hủy).
 */
export function ensureBankAuditTierColumnsW7Db(db: unknown): void {
  if (!db || typeof db !== "object") return;
  if (tierColsEnsuredDbs.has(db)) return;
  tierColsEnsuredDbs.add(db);
  const d = db as { all?: <T>(q: ReturnType<typeof sql>) => T[]; run?: (q: ReturnType<typeof sql>) => unknown };
  if (typeof d.all !== "function" || typeof d.run !== "function") return;
  try {
    const hasTbl = d.all<{ name: string }>(
      sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'bank_questions' LIMIT 1`,
    )[0];
    if (!hasTbl) return;
    const cols = new Set((d.all<{ name: string }>(sql`PRAGMA table_info(bank_questions)`) ?? []).map((c) => c.name));
    if (!cols.has("tier_code")) {
      try { d.run(sql`ALTER TABLE bank_questions ADD COLUMN tier_code TEXT`); } catch {}
    }
    if (!cols.has("tier_meta_json")) {
      try { d.run(sql`ALTER TABLE bank_questions ADD COLUMN tier_meta_json TEXT`); } catch {}
    }
  } catch {}
}

/**
 * W4-8 (R41-039): Hàm đếm Ngân hàng câu hỏi ĐƠN NGUỒN duy nhất cho toàn hệ thống
 * (Mặt tiền Hero + dải thống kê cuối trang + Sidebar trái + /ngan-hang):
 * 1 truy vấn SQL trực tiếp trên `bank_questions`, không JOIN nhân dòng,
 * chỉ đếm câu công khai đã duyệt sạch vòng 2 (`status = 'approved'`, `visibility = 'public'`,
 * `COALESCE(audit_count, 2) >= 2`, `owner_id = 0`), không cộng lẫn câu nháp / lưu trữ / HOLD.
 */
export function countCanonicalApprovedBankQuestionsDb(db: unknown): number {
  const d = db as { all?: <T>(q: ReturnType<typeof sql>) => T[] };
  if (typeof d?.all !== "function") return 0;
  try {
    const hasTbl = d.all<{ name: string }>(
      sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'bank_questions' LIMIT 1`,
    )[0];
    if (!hasTbl) return 0;
    const cols = new Set((d.all<{ name: string }>(sql`PRAGMA table_info(bank_questions)`) ?? []).map((c) => c.name));
    const preds: string[] = [];
    if (cols.has("owner_id")) preds.push("COALESCE(owner_id, 0) = 0");
    if (cols.has("status")) preds.push("status = 'approved'");
    if (cols.has("visibility")) preds.push("visibility = 'public'");
    if (cols.has("audit_count")) preds.push("COALESCE(audit_count, 2) >= 2");
    const whereClause = preds.length ? `WHERE ${preds.join(" AND ")}` : "";
    const row = d.all<{ c: number }>(sql.raw(`SELECT COUNT(*) AS c FROM bank_questions ${whereClause}`))[0];
    return Number(row?.c ?? 0);
  } catch {
    return 0;
  }
}

/**
 * Khóa cứng Canonical Origin chống Host Header Injection & Cache Poisoning (GV-07 / INC-04).
 * Tuyệt đối không tin cậy `X-Forwarded-Host` hoặc `Host` ngoài danh sách trắng.
 */
const ALLOWED_CANONICAL_HOSTS = new Set<string>(["hocgihocdi.online", "www.hocgihocdi.online"]);

export function resolveSafeCanonicalOriginV104(req: Request): string {
  const configuredBase = (process.env.PUBLIC_BASE_URL ?? "").trim();
  if (configuredBase) {
    try {
      const parsed = new URL(configuredBase);
      if (ALLOWED_CANONICAL_HOSTS.has(parsed.hostname.toLowerCase())) {
        return "https://hocgihocdi.online";
      }
    } catch {}
  }

  if (process.env.NODE_ENV !== "production" && !req.headers.get("x-forwarded-host")) {
    const rawHost = (req.headers.get("host") ?? "").split(",")[0]?.trim().toLowerCase() ?? "";
    if (/^(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(rawHost)) {
      return `http://${rawHost}`;
    }
  }

  return "https://hocgihocdi.online";
}

/**
 * Mã hóa AES-256-GCM at-rest cho `sepay_secret_config_v36.config_json` bằng khóa ngoài DB
 * (`HGHD_SECRET_ENCRYPTION_KEY` hoặc tệp `.media-secret` đã loại khỏi `.dockerignore`).
 */
const ENVELOPE_PREFIX = "enc:v104:aes256gcm:";

function resolveExternalEncryptionKey32(): Buffer | null {
  const envKey = (process.env.HGHD_SECRET_ENCRYPTION_KEY ?? process.env.SEPAY_CONFIG_MASTER_KEY ?? "").trim();
  if (envKey.length >= 16) {
    return createHash("sha256").update(envKey, "utf8").digest();
  }
  const candidates = [
    process.env.MEDIA_SECRET_FILE ?? "",
    "/app/.media-secret",
    "/srv/hoc-toan/.media-secret",
    join(process.cwd(), ".media-secret"),
  ].filter(Boolean);
  for (const p of candidates) {
    try {
      if (existsSync(p)) {
        const raw = readFileSync(p, "utf8").trim();
        if (raw.length >= 16) {
          return createHash("sha256").update(raw, "utf8").digest();
        }
      }
    } catch {}
  }
  return null;
}

export function encryptConfigEnvelopeV104(plainJson: string): string {
  const key = resolveExternalEncryptionKey32();
  if (!key) return plainJson;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plainJson, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENVELOPE_PREFIX}${iv.toString("hex")}:${tag.toString("hex")}:${enc.toString("hex")}`;
}

export function decryptConfigEnvelopeV104(stored: string): string {
  if (!stored.startsWith(ENVELOPE_PREFIX)) return stored;
  const key = resolveExternalEncryptionKey32();
  if (!key) {
    throw new Error("V104_EXTERNAL_KEY_MISSING: Không tìm thấy khóa ngoài DB để giải mã cấu hình SePay.");
  }
  const parts = stored.slice(ENVELOPE_PREFIX.length).split(":");
  if (parts.length !== 3) throw new Error("V104_CORRUPT_ENVELOPE");
  const [ivHex, tagHex, dataHex] = parts as [string, string, string];
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const dec = Buffer.concat([decipher.update(Buffer.from(dataHex, "hex")), decipher.final()]);
  return dec.toString("utf8");
}

/**
 * Cổng Step-Up T2 bắt buộc cho thao tác nhạy cảm (tải raw `app.db` backup hoặc duyệt tay đơn 0đ ngoại lệ).
 * Tái sử dụng 100% bảng `approval_tickets` (migration 0082) của Kernel `policy/cryptoApprovalAndBulk.ts`.
 */
export function verifyAndConsumeStepUpTicketV104Db(
  db: unknown,
  ticketIdRaw: string | null | undefined,
  expectedActionName: string,
  nowMs = Date.now(),
): { ok: true; ticketId: string } | { ok: false; code: string; message: string } {
  const ticketId = String(ticketIdRaw ?? "").trim();
  if (!ticketId) {
    return {
      ok: false,
      code: "STEP_UP_REQUIRED",
      message: `Thao tác '${expectedActionName}' bắt buộc đính kèm vé xác thực Step-Up T2 (x-step-up-ticket).`,
    };
  }
  const d = db as {
    all?: <T>(q: ReturnType<typeof sql>) => T[];
    run?: (q: ReturnType<typeof sql>) => unknown;
  };
  if (typeof d?.all !== "function" || typeof d?.run !== "function") {
    return { ok: false, code: "STEP_UP_DB_UNAVAILABLE", message: "Không kiểm tra được sổ vé Step-Up." };
  }
  const hasApprovalTbl = (d.all<{ name: string }>(
    sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'approval_tickets' LIMIT 1`,
  ) ?? [])[0];
  if (!hasApprovalTbl) {
    return { ok: false, code: "STEP_UP_SCHEMA_MISSING", message: "Bảng approval_tickets (0082) chưa khởi tạo." };
  }
  const row = (d.all<{
    id: string;
    action_name: string;
    status: string;
    es256_signature: string | null;
    nonce_used: number;
    expires_at_ms: number;
  }>(
    sql`SELECT id, action_name, status, es256_signature, COALESCE(nonce_used, 0) AS nonce_used, expires_at_ms
          FROM approval_tickets
         WHERE id = ${ticketId}
         LIMIT 1`,
  ) ?? [])[0];

  if (!row) {
    return { ok: false, code: "STEP_UP_TICKET_NOT_FOUND", message: "Vé Step-Up không tồn tại." };
  }
  if (row.action_name !== expectedActionName) {
    return { ok: false, code: "STEP_UP_ACTION_MISMATCH", message: "Vé Step-Up không khớp tên thao tác." };
  }
  if (Number(row.expires_at_ms) < nowMs) {
    return { ok: false, code: "STEP_UP_TICKET_EXPIRED", message: "Vé Step-Up đã hết hạn." };
  }
  const st = String(row.status ?? "").toLowerCase();
  if (Number(row.nonce_used) !== 0 || (st !== "approved" && st !== "signed") || !row.es256_signature) {
    return { ok: false, code: "STEP_UP_NOT_SIGNED", message: "Vé Step-Up chưa ký xác thực hợp lệ hoặc đã sử dụng." };
  }

  d.run(
    sql`UPDATE approval_tickets
           SET nonce_used = 1, status = 'consumed', consumed_at_ms = ${nowMs}
         WHERE id = ${ticketId} AND COALESCE(nonce_used, 0) = 0`,
  );
  return { ok: true, ticketId };
}

export interface RawSqliteW1 {
  exec: (sqlText: string) => void;
  query: (sqlText: string) => {
    all: (...params: unknown[]) => Array<Record<string, unknown>>;
    run: (...params: unknown[]) => unknown;
  };
}

export interface PostExposureRemediationReportW1 {
  executedAtIso: string;
  dryRun: boolean;
  inc02_activationCodePlainScrubbed: number;
  inc02_loginCodePlainScrubbed: number;
  inc02_sepayConfigEncryptedAtRest: boolean;
  inc02_forbidCodePlainTriggersInstalled: boolean;
  inc03_quarantinedZeroOrUnderpaidOrders: Array<{
    orderTable: string;
    orderId: number;
    orderCode: string;
    amountVnd: number;
    paidAmountVnd: number;
    paidVia: string;
    reason: string;
  }>;
  inc03_expiredDuplicatePendingOrders: number;
}

/**
 * Runbook thực thi xử lý hậu quả đã xảy ra trên Production (INC-02 & INC-03):
 * 1) Xóa toàn bộ `code_plain != ''` còn sót sau v9.9 + cài Trigger cấm ghi lại + mã hóa `sepay_secret_config_v36` at-rest.
 * 2) Đối soát toàn bộ đơn `status = 'paid' AND amount_vnd > 0` với 3 sổ biên lai ngân hàng SePay:
 *    - Nếu đơn mở qua kênh tự động/webhook/sepay_manual_match nhưng tiền thật xác thực < `amount_vnd` (hoặc <= 0đ),
 *      lưu vết vào `w1_quarantined_zero_orders_audit`, hạ đơn về `status = 'pending', expires_at = 0` (tương thích 100% CHECK constraint `orders.status IN ('pending','paid')`),
 *      và tạm cách ly quyền `course_enrollments` vào `w1_quarantined_enrollments_backup` (hoàn tác 1 chạm).
 *    - Sao lưu các đơn `pending` trùng (cặp #10 pending / #11 paid của cùng học viên + khóa học) vào `w1_expired_duplicate_orders_backup` và dọn khỏi hàng chờ `orders`.
 */
export function auditAndRemediatePostExposureW1Db(
  rawSqlite: RawSqliteW1,
  opts?: { dryRun?: boolean; nowMs?: number },
): PostExposureRemediationReportW1 {
  const dryRun = Boolean(opts?.dryRun);
  const nowMs = opts?.nowMs ?? Date.now();
  const hasTbl = (name: string) =>
    rawSqlite.query(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1`).all(name).length > 0;

  if (!dryRun) {
    rawSqlite.exec(`
      CREATE TABLE IF NOT EXISTS sepay_processed_tx_v104 (
        tx_id TEXT PRIMARY KEY NOT NULL,
        order_code TEXT NOT NULL,
        paid_amount_vnd INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS w1_quarantined_zero_orders_audit (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_table TEXT NOT NULL,
        order_id INTEGER NOT NULL,
        order_code TEXT NOT NULL,
        amount_vnd INTEGER NOT NULL,
        paid_amount_vnd INTEGER NOT NULL,
        paid_via TEXT,
        learner_ref TEXT,
        prev_status TEXT NOT NULL,
        new_status TEXT NOT NULL,
        reason TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS w1_quarantined_enrollments_backup (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        enrollment_id INTEGER NOT NULL,
        student_id INTEGER NOT NULL,
        course_id INTEGER NOT NULL,
        activation_code_id INTEGER,
        enrolled_tier TEXT,
        paid_amount_vnd INTEGER,
        order_code TEXT NOT NULL,
        quarantined_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS w1_expired_duplicate_orders_backup (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL,
        order_code TEXT,
        course_id INTEGER NOT NULL,
        learner_email TEXT NOT NULL,
        amount_vnd INTEGER NOT NULL,
        raw_row_json TEXT NOT NULL,
        archived_at INTEGER NOT NULL
      );
    `);
  }

  // ===== INC-02: Xóa code_plain cũ & cài Trigger + mã hóa sepay_secret_config_v36 =====
  let actPlainCnt = 0;
  let loginPlainCnt = 0;
  if (hasTbl("activation_codes")) {
    actPlainCnt = Number(
      rawSqlite.query(`SELECT COUNT(*) AS c FROM activation_codes WHERE code_plain IS NOT NULL AND code_plain != ''`).all()[0]?.c ?? 0,
    );
    if (!dryRun && actPlainCnt > 0) {
      rawSqlite.query(`UPDATE activation_codes SET code_plain = '' WHERE code_plain IS NOT NULL AND code_plain != ''`).run();
    }
    if (!dryRun) {
      rawSqlite.exec(`
        DROP TRIGGER IF EXISTS trg_v104_forbid_code_plain_ins;
        CREATE TRIGGER IF NOT EXISTS trg_v104_forbid_code_plain_ins
        BEFORE INSERT ON activation_codes
        WHEN NEW.code_plain != '' AND (SELECT db_role FROM system_identity WHERE id = 1) = 'production_live'
        BEGIN
          SELECT RAISE(ABORT, 'V104_SECURITY_LOCK: activation_codes.code_plain plaintext forbidden on production_live');
        END;
        DROP TRIGGER IF EXISTS trg_v104_forbid_code_plain_upd;
        CREATE TRIGGER IF NOT EXISTS trg_v104_forbid_code_plain_upd
        BEFORE UPDATE OF code_plain ON activation_codes
        WHEN NEW.code_plain != '' AND (SELECT db_role FROM system_identity WHERE id = 1) = 'production_live'
        BEGIN
          SELECT RAISE(ABORT, 'V104_SECURITY_LOCK: activation_codes.code_plain plaintext forbidden on production_live');
        END;
      `);
    }
  }

  for (const tbl of ["student_login_codes", "teacher_login_codes"]) {
    if (hasTbl(tbl)) {
      const c = Number(rawSqlite.query(`SELECT COUNT(*) AS c FROM ${tbl} WHERE code_plain IS NOT NULL AND code_plain != ''`).all()[0]?.c ?? 0);
      loginPlainCnt += c;
      if (!dryRun && c > 0) {
        rawSqlite.query(`UPDATE ${tbl} SET code_plain = '' WHERE code_plain IS NOT NULL AND code_plain != ''`).run();
      }
    }
  }

  let sepayEncrypted = false;
  if (hasTbl("sepay_secret_config_v36")) {
    const cfgRow = rawSqlite.query(`SELECT config_json FROM sepay_secret_config_v36 WHERE id = 1 LIMIT 1`).all()[0];
    const rawCfg = String(cfgRow?.config_json ?? "");
    if (rawCfg.startsWith(ENVELOPE_PREFIX)) {
      sepayEncrypted = true;
    } else if (rawCfg && resolveExternalEncryptionKey32()) {
      const enc = encryptConfigEnvelopeV104(rawCfg);
      if (enc.startsWith(ENVELOPE_PREFIX)) {
        if (!dryRun) {
          rawSqlite.query(`UPDATE sepay_secret_config_v36 SET config_json = ? WHERE id = 1`).run(enc);
        }
        sepayEncrypted = true;
      }
    }
  }

  // ===== INC-03: Đối soát đơn trả phí đã mở lậu 0đ / thiếu tiền & dọn đơn pending trùng =====
  const quarantined: PostExposureRemediationReportW1["inc03_quarantinedZeroOrUnderpaidOrders"] = [];
  const quarantinedOrderIds = new Set<number>();
  const hasForensic = hasTbl("sepay_webhook_forensic_logs_v36");
  const hasWebhookLogs = hasTbl("sepay_webhook_logs");
  const hasProcessedTx = hasTbl("sepay_processed_tx_v104");

  if (hasTbl("orders")) {
    const ordCols = rawSqlite.query(`PRAGMA table_info(orders)`).all().map((c) => String(c.name));
    const hasSepayTxCol = ordCols.includes("sepay_transaction_id");
    const paidOrders = rawSqlite
      .query(
        `SELECT id, course_id, order_code, amount_vnd, status, paid_via, learner_email, activation_code_id${hasSepayTxCol ? ", sepay_transaction_id" : ""}
           FROM orders
          WHERE status = 'paid' AND COALESCE(amount_vnd, 0) > 0`,
      )
      .all();

    for (const o of paidOrders) {
      const oid = Number(o.id);
      const code = String(o.order_code ?? "").trim().toUpperCase();
      const needed = Number(o.amount_vnd ?? 0);
      const via = String(o.paid_via ?? "").trim();
      const ordSepayTxId = hasSepayTxCol ? String(o.sepay_transaction_id ?? "").trim() : "";

      if (via === "manual" || via === "owner_grant") continue;

      let verifiedBankPaid = 0;
      if (code && hasForensic) {
        const fCols = rawSqlite.query(`PRAGMA table_info(sepay_webhook_forensic_logs_v36)`).all().map((c) => String(c.name));
        const amtCol = fCols.includes("amount_vnd") ? "amount_vnd" : fCols.includes("transfer_amount") ? "transfer_amount" : null;
        if (amtCol) {
          const fRow = rawSqlite
            .query(
              `SELECT MAX(COALESCE(${amtCol}, 0)) AS max_amt
                 FROM sepay_webhook_forensic_logs_v36
                WHERE COALESCE(transfer_type, 'in') = 'in'
                  AND (UPPER(COALESCE(extracted_order_code, '')) = ? OR UPPER(COALESCE(raw_content, '')) LIKE '%' || ? || '%')`,
            )
            .all(code, code)[0];
          verifiedBankPaid = Math.max(verifiedBankPaid, Number(fRow?.max_amt ?? 0));
        }
      }
      if (hasWebhookLogs) {
        const wRow = rawSqlite
          .query(
            `SELECT MAX(COALESCE(amount, 0)) AS max_amt
               FROM sepay_webhook_logs
              WHERE (order_id = ? OR (? != '' AND sepay_transaction_id = ?))
                AND status IN ('fulfilled', 'received', 'duplicate')`,
          )
          .all(oid, ordSepayTxId, ordSepayTxId)[0];
        verifiedBankPaid = Math.max(verifiedBankPaid, Number(wRow?.max_amt ?? 0));
      }
      if (code && hasProcessedTx) {
        const pRow = rawSqlite
          .query(`SELECT MAX(COALESCE(paid_amount_vnd, 0)) AS max_amt FROM sepay_processed_tx_v104 WHERE UPPER(order_code) = ?`)
          .all(code)[0];
        verifiedBankPaid = Math.max(verifiedBankPaid, Number(pRow?.max_amt ?? 0));
      }

      if (verifiedBankPaid < needed) {
        const reason =
          verifiedBankPaid <= 0
            ? `V104_ZERO_DONG_LEAK: Đơn ${code} (${needed}đ, kênh '${via || "unknown"}') không có giao dịch ngân hàng >0đ.`
            : `V104_UNDERPAID_LEAK: Đơn ${code} cần ${needed}đ nhưng chỉ ghi nhận ${verifiedBankPaid}đ.`;

        quarantined.push({
          orderTable: "orders",
          orderId: oid,
          orderCode: code,
          amountVnd: needed,
          paidAmountVnd: verifiedBankPaid,
          paidVia: via,
          reason,
        });
        quarantinedOrderIds.add(oid);

        if (!dryRun) {
          rawSqlite
            .query(
              `INSERT INTO w1_quarantined_zero_orders_audit
                (order_table, order_id, order_code, amount_vnd, paid_amount_vnd, paid_via, learner_ref, prev_status, new_status, reason, created_at)
               VALUES ('orders', ?, ?, ?, ?, ?, ?, 'paid', 'pending_quarantined', ?, ?)`,
            )
            .run(oid, code, needed, verifiedBankPaid, via, String(o.learner_email ?? ""), reason, nowMs);

          // Hạ về status='pending' + expires_at=0 để tuân thủ tuyệt đối CHECK (status IN ('pending', 'paid')) của SQLite!
          rawSqlite
            .query(`UPDATE orders SET status = 'pending', paid_via = 'sepay', expires_at = 0, updated_at = ? WHERE id = ?`)
            .run(nowMs, oid);

          if (hasTbl("course_enrollments") && hasTbl("students")) {
            const email = String(o.learner_email ?? "").trim().toLowerCase();
            const stu = email
              ? rawSqlite.query(`SELECT id FROM students WHERE lower(email) = ? LIMIT 1`).all(email)[0]
              : undefined;
            const stuId = Number(stu?.id ?? 0);
            if (stuId > 0) {
              const enrs = rawSqlite
                .query(`SELECT * FROM course_enrollments WHERE student_id = ? AND course_id = ?`)
                .all(stuId, Number(o.course_id));
              for (const enr of enrs) {
                rawSqlite
                  .query(
                    `INSERT INTO w1_quarantined_enrollments_backup
                      (enrollment_id, student_id, course_id, activation_code_id, enrolled_tier, paid_amount_vnd, order_code, quarantined_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                  )
                  .run(
                    Number(enr.id),
                    stuId,
                    Number(o.course_id),
                    enr.activation_code_id ?? null,
                    String(enr.enrolled_tier ?? ""),
                    Number(enr.paid_amount_vnd ?? 0),
                    code,
                    nowMs,
                  );
                rawSqlite.query(`DELETE FROM course_enrollments WHERE id = ?`).run(Number(enr.id));
              }
            }
          }
        }
      }
    }
  }

  // Đóng & lưu trữ các đơn pending trùng (#10 pending khi #11 của cùng học viên + khóa học đã paid hợp lệ)
  let expiredDupCnt = 0;
  if (hasTbl("orders")) {
    const alreadyQuarantinedRows = hasTbl("w1_quarantined_zero_orders_audit")
      ? rawSqlite.query(`SELECT order_id FROM w1_quarantined_zero_orders_audit WHERE order_table = 'orders'`).all()
      : [];
    for (const qr of alreadyQuarantinedRows) quarantinedOrderIds.add(Number(qr.order_id));

    const dupPendings = rawSqlite
      .query(
        `SELECT p.*
           FROM orders p
          WHERE p.status = 'pending'
            AND COALESCE(p.learner_email, '') != ''
            AND EXISTS (
              SELECT 1 FROM orders paid
               WHERE paid.status = 'paid'
                 AND paid.course_id = p.course_id
                 AND lower(paid.learner_email) = lower(p.learner_email)
                 AND paid.id != p.id
            )`,
      )
      .all()
      .filter((p) => !quarantinedOrderIds.has(Number(p.id)));

    expiredDupCnt = dupPendings.length;
    if (!dryRun && expiredDupCnt > 0) {
      for (const dp of dupPendings) {
        rawSqlite
          .query(
            `INSERT INTO w1_expired_duplicate_orders_backup
              (order_id, order_code, course_id, learner_email, amount_vnd, raw_row_json, archived_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            Number(dp.id),
            dp.order_code ? String(dp.order_code) : null,
            Number(dp.course_id),
            String(dp.learner_email ?? ""),
            Number(dp.amount_vnd ?? 0),
            JSON.stringify(dp),
            nowMs,
          );
        rawSqlite.query(`DELETE FROM orders WHERE id = ?`).run(Number(dp.id));
      }
    }
  }

  const trigCnt = rawSqlite
    .query(`SELECT COUNT(*) AS c FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'trg_v104_forbid_code_plain_%'`)
    .all()[0]?.c;

  return {
    executedAtIso: new Date(nowMs).toISOString(),
    dryRun,
    inc02_activationCodePlainScrubbed: actPlainCnt,
    inc02_loginCodePlainScrubbed: loginPlainCnt,
    inc02_sepayConfigEncryptedAtRest: sepayEncrypted,
    inc02_forbidCodePlainTriggersInstalled: dryRun ? Number(trigCnt ?? 0) === 2 : true,
    inc03_quarantinedZeroOrUnderpaidOrders: quarantined,
    inc03_expiredDuplicatePendingOrders: expiredDupCnt,
  };
}
