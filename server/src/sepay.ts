// SePay — xác nhận chuyển khoản tự động qua webhook.
// Chỉ chứa logic thuần + đọc cấu hình lúc chạy; mọi ghi DB và gửi mail
// nằm ở actions.ts (tránh vòng import: actions.ts dùng các hàm ở đây).
//
// Tài liệu chính thức (developer.sepay.vn):
// - Webhook: POST JSON tới URL của mình; trả HTTP 200/201 + body đúng
//   {"success": true} trong 30 giây mới tính là nhận thành công.
// - Xác thực HMAC-SHA256 (khuyên dùng): header
//   X-SePay-Signature: sha256={hex} và X-SePay-Timestamp: {unix giây};
//   chuỗi ký là "{timestamp}.{raw_body}" — DÙNG BODY THÔ, không
//   JSON.stringify lại body đã parse (sai khoảng trắng/thứ tự khóa là
//   lệch chữ ký). Chống phát lại: lệch thời gian quá 300 giây thì từ chối.
// - Payload (JSON): id (int, mã giao dịch SePay — khóa chống trùng, giữ
//   nguyên qua mọi lần gửi lại), gateway (tên ngân hàng), transactionDate
//   (YYYY-MM-DD HH:mm:ss, giờ VN), accountNumber, subAccount (có thể
//   rỗng), code (string|null — mã thanh toán SePay tách từ nội dung theo
//   tiền tố cấu hình trong dashboard; null khi không khớp), content
//   (nội dung chuyển khoản gốc của ngân hàng), transferType ('in'|'out'),
//   description, transferAmount (int VND, luôn dương), accumulated,
//   referenceCode.
// - Chống trùng: UNIQUE trên mã giao dịch rồi INSERT IGNORE — an toàn
//   cả khi 2 webhook tới cùng lúc (xem sepay_webhook_logs).
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { SePayPgClient } from "sepay-pg-node";
import { extractOrderCodeFromContent } from "./vietqr";

export type SepayWebhookPayload = {
  id: number;
  gateway: string;
  transactionDate: string;
  accountNumber: string;
  subAccount: string;
  code: string | null;
  content: string;
  transferType: "in" | "out";
  description: string;
  transferAmount: number;
  accumulated: number;
  referenceCode: string;
};

/** Lệch thời gian tối đa cho phép giữa chữ ký SePay và giờ máy chủ (giây). */
export const SEPAY_SIGNATURE_MAX_DRIFT_SECONDS = 300;

/** Đường nhận webhook SePay trên máy chủ này. */
export const SEPAY_WEBHOOK_PATH = "/sepay-webhook";

/** Đường nhận IPN chính thức của SePay Payment Gateway. */
export const SEPAY_PG_IPN_PATH = "/api/sepay/ipn";

export type SepayPgEnv = "sandbox" | "production";

export interface SepayPgConfig {
  env: SepayPgEnv;
  merchantId: string;
  secretKey: string;
  configured: boolean;
  source: "admin" | "file" | "env" | "none";
}

export interface SepayPgPublicStatus {
  env: SepayPgEnv;
  merchantId: string;
  secretKeyMasked: string;
  hasSecretKey: boolean;
  configured: boolean;
  source: "admin" | "file" | "env" | "none";
  checkoutUrl: string | null;
  ipnPath: string;
}

export interface SepayPgCheckoutData {
  checkoutUrl: string;
  fields: Record<string, string | number>;
  env: SepayPgEnv;
}

export interface SepayPgIpnPayload {
  notificationType: string;
  orderInvoiceNumber: string;
  orderStatus: string;
  transactionStatus: string;
  amountVnd: number;
  transactionId: string;
  isPaid: boolean;
  signature?: string;
}

function normalizeSepayPgEnv(raw: unknown): SepayPgEnv | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().toLowerCase();
  if (v === "production" || v === "prod" || v === "live") return "production";
  if (v === "sandbox" || v === "test") return "sandbox";
  return null;
}

export function maskSecretKey(secret: string): string {
  const s = secret.trim();
  if (!s) return "";
  if (s.length <= 8) return "••••••••";
  return `${s.slice(0, 4)}••••••${s.slice(-4)}`;
}

function readSepayJsonFile(): { path: string; data: Record<string, unknown> } | null {
  for (const path of sepayConfigPaths()) {
    try {
      const parsed = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
      if (parsed && typeof parsed === "object") {
        return { path, data: parsed };
      }
    } catch {
      // Chưa có file ở đường này
    }
  }
  return null;
}

/** Ghi đè an toàn các trường SePay PG vào file sepay.json (giữ nguyên webhookSecret hiện có). */
export function saveSepayPgConfigToFile(patch: {
  env?: SepayPgEnv;
  merchantId?: string;
  secretKey?: string;
}): boolean {
  const existing = readSepayJsonFile();
  const targetPath =
    existing?.path ?? sepayConfigPaths().find((p) => existsSync(dirname(p))) ?? null;
  if (!targetPath) return false;
  try {
    const next: Record<string, unknown> = { ...(existing?.data ?? {}) };
    if (patch.env) next.pgEnv = patch.env;
    if (patch.merchantId !== undefined) next.merchantId = patch.merchantId.trim();
    if (patch.secretKey !== undefined && patch.secretKey.trim()) {
      next.secretKey = patch.secretKey.trim();
    }
    writeFileSync(targetPath, JSON.stringify(next, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
    return true;
  } catch {
    return false;
  }
}

/**
 * Đọc cấu hình cổng thanh toán SePay Payment Gateway theo thứ tự ưu tiên:
 * override (Admin đã lưu trong DB) → file /srv/hoc-toan/server/config/sepay.json → biến môi trường SEPAY_*.
 */
export function loadSepayPgConfig(override?: {
  env?: string | null;
  merchantId?: string | null;
  secretKey?: string | null;
}): SepayPgConfig {
  const fileData = readSepayJsonFile()?.data ?? {};
  const fileEnv = normalizeSepayPgEnv(fileData.pgEnv ?? fileData.env);
  const fileMerchant =
    typeof fileData.merchantId === "string"
      ? fileData.merchantId.trim()
      : typeof fileData.merchant_id === "string"
        ? fileData.merchant_id.trim()
        : "";
  const fileSecret =
    typeof fileData.secretKey === "string"
      ? fileData.secretKey.trim()
      : typeof fileData.secret_key === "string"
        ? fileData.secret_key.trim()
        : "";

  const envMode = normalizeSepayPgEnv(process.env.SEPAY_PG_ENV);
  const envMerchant = (process.env.SEPAY_MERCHANT_ID ?? "").trim();
  const envSecret = (process.env.SEPAY_SECRET_KEY ?? "").trim();

  const ovEnv = normalizeSepayPgEnv(override?.env);
  const ovMerchant = (override?.merchantId ?? "").trim();
  const ovSecret = (override?.secretKey ?? "").trim();

  const env: SepayPgEnv = ovEnv ?? fileEnv ?? envMode ?? "sandbox";
  const merchantId = ovMerchant || fileMerchant || envMerchant;
  const secretKey = ovSecret || fileSecret || envSecret;
  const configured = Boolean(merchantId && secretKey);

  let source: SepayPgConfig["source"] = "none";
  if (ovMerchant || ovSecret || ovEnv) source = "admin";
  else if (fileMerchant || fileSecret || fileEnv) source = "file";
  else if (envMerchant || envSecret || envMode) source = "env";

  return { env, merchantId, secretKey, configured, source };
}

export function toSepayPgPublicStatus(cfg: SepayPgConfig): SepayPgPublicStatus {
  let checkoutUrl: string | null = null;
  if (cfg.configured) {
    try {
      const client = new SePayPgClient({
        env: cfg.env,
        merchant_id: cfg.merchantId,
        secret_key: cfg.secretKey,
      });
      checkoutUrl = client.checkout.initCheckoutUrl();
    } catch {
      checkoutUrl = null;
    }
  }
  return {
    env: cfg.env,
    merchantId: cfg.merchantId,
    secretKeyMasked: maskSecretKey(cfg.secretKey),
    hasSecretKey: Boolean(cfg.secretKey),
    configured: cfg.configured,
    source: cfg.source,
    checkoutUrl,
    ipnPath: SEPAY_PG_IPN_PATH,
  };
}

/** Khởi tạo form checkout SePay Payment Gateway chính thức bằng sepay-pg-node. */
export function buildSepayPgCheckout(opts: {
  config: SepayPgConfig;
  orderCode: string;
  amountVnd: number;
  description?: string;
  origin: string;
  returnQueryPrefix?: string;
}): SepayPgCheckoutData | null {
  if (!opts.config.configured || !opts.config.merchantId || !opts.config.secretKey) return null;
  try {
    const client = new SePayPgClient({
      env: opts.config.env,
      merchant_id: opts.config.merchantId,
      secret_key: opts.config.secretKey,
    });
    const baseOrigin = opts.origin.replace(/\/+$/, "");
    const prefix = opts.returnQueryPrefix ?? "/?tron-de=1";
    const baseUrl = `${baseOrigin}${prefix.startsWith("/") ? prefix : `/${prefix}`}`;
    const sep = baseUrl.includes("?") ? "&" : "?";
    const encodedOrder = encodeURIComponent(opts.orderCode);
    const checkoutUrl = client.checkout.initCheckoutUrl();
    const rawFields = client.checkout.initOneTimePaymentFields({
      payment_method: "BANK_TRANSFER",
      order_invoice_number: opts.orderCode,
      order_amount: Math.max(1000, Math.round(opts.amountVnd)),
      currency: "VND",
      order_description: opts.description?.trim() || `Thanh toan don hang ${opts.orderCode}`,
      success_url: `${baseUrl}${sep}order=${encodedOrder}&payment=success`,
      error_url: `${baseUrl}${sep}order=${encodedOrder}&payment=error`,
      cancel_url: `${baseUrl}${sep}order=${encodedOrder}&payment=cancel`,
    });
    const fields: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(rawFields)) {
      if (v !== undefined && v !== null) fields[k] = v as string | number;
    }
    return { checkoutUrl, fields, env: opts.config.env };
  } catch (err) {
    console.warn("[sepay-pg] Không khởi tạo được checkout fields:", err instanceof Error ? err.message : err);
    return null;
  }
}

/** Nơi tìm file cấu hình — biến môi trường thắng, rồi đường trong
 * container, rồi đường trên host (cùng mẫu với FCM). File JSON dạng
 * { "webhookSecret": "..." }, chmod 600, KHÔNG nằm trong repo. */
export function sepayConfigPaths(): string[] {
  return ["/app/server/config/sepay.json", "/srv/hoc-toan/server/config/sepay.json"];
}

/** Đọc secret xác thực webhook lúc chạy. Trả null khi chưa cấu hình —
 * endpoint phải FAIL CLOSED (từ chối mọi webhook) thay vì nhận bừa. */
export function loadSepayWebhookSecret(): string | null {
  const fromEnv = (process.env.SEPAY_WEBHOOK_SECRET ?? "").trim();
  if (fromEnv) return fromEnv;
  for (const path of sepayConfigPaths()) {
    try {
      const parsed = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
      const secret = typeof parsed.webhookSecret === "string" ? parsed.webhookSecret.trim() : "";
      if (secret) return secret;
      console.warn(`[sepay] File cấu hình không có webhookSecret: ${path}`);
      return null;
    } catch {
      // Chưa có file ở đường này — thử đường tiếp theo.
    }
  }
  console.warn("[sepay] Chưa cấu hình webhook secret (server/config/sepay.json) — webhook đang TẮT, mọi giao dịch sẽ bị từ chối.");
  return null;
}

/** So sánh 2 chuỗi hex bằng thời gian hằng số (qua SHA-256 để cùng độ dài). */
function timingSafeEqualHex(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a, "utf8").digest();
  const hb = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(ha, hb);
}

export type SepaySignatureCheck =
  | { ok: true }
  | { ok: false; reason: string };

/** Kiểm tra chữ ký HMAC-SHA256 của SePay trên BODY THÔ. Secret rỗng →
 * từ chối luôn (fail closed). nowSeconds cho phép test chèn giờ. */
export function verifySepaySignature(opts: {
  rawBody: string;
  timestamp: string | null;
  signature: string | null;
  secret: string | null;
  nowSeconds?: number;
}): SepaySignatureCheck {
  const secret = (opts.secret ?? "").trim();
  if (!secret) return { ok: false, reason: "unconfigured" };
  const tsRaw = (opts.timestamp ?? "").trim();
  if (!/^\d{9,12}$/.test(tsRaw)) return { ok: false, reason: "bad_timestamp" };
  const ts = Number(tsRaw);
  const now = opts.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - ts) > SEPAY_SIGNATURE_MAX_DRIFT_SECONDS) return { ok: false, reason: "stale_timestamp" };
  const m = /^sha256=([0-9a-f]{64})$/i.exec((opts.signature ?? "").trim());
  if (!m) return { ok: false, reason: "bad_signature_format" };
  const expected = createHmac("sha256", secret).update(`${tsRaw}.${opts.rawBody}`, "utf8").digest("hex");
  if (!timingSafeEqualHex(m[1]!.toLowerCase(), expected)) return { ok: false, reason: "signature_mismatch" };
  return { ok: true };
}

/** Ký một body thô như SePay ký (dùng trong test + tài liệu hướng dẫn). */
export function signSepayBody(rawBody: string, timestamp: string, secret: string): string {
  return "sha256=" + createHmac("sha256", secret).update(`${timestamp}.${rawBody}`, "utf8").digest("hex");
}

/** Kiểm tra + chuẩn hóa payload webhook. Sai định dạng thì null (gọi lại
 * trả 400 để SePay gửi lại sau, không ghi bừa vào DB). */
export function parseSepayWebhookPayload(value: unknown): SepayWebhookPayload | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (typeof v.id !== "number" || !Number.isInteger(v.id) || v.id <= 0) return null;
  if (v.transferType !== "in" && v.transferType !== "out") return null;
  if (typeof v.transferAmount !== "number" || !Number.isInteger(v.transferAmount) || v.transferAmount <= 0) return null;
  if (typeof v.accountNumber !== "string" || !v.accountNumber.trim()) return null;
  if (typeof v.content !== "string") return null;
  if (v.code !== null && typeof v.code !== "string") return null;
  return {
    id: v.id,
    gateway: typeof v.gateway === "string" ? v.gateway : "",
    transactionDate: typeof v.transactionDate === "string" ? v.transactionDate : "",
    accountNumber: v.accountNumber.trim(),
    subAccount: typeof v.subAccount === "string" ? v.subAccount : "",
    code: v.code,
    content: v.content,
    transferType: v.transferType,
    description: typeof v.description === "string" ? v.description : "",
    transferAmount: v.transferAmount,
    accumulated: typeof v.accumulated === "number" ? v.accumulated : 0,
    referenceCode: typeof v.referenceCode === "string" ? v.referenceCode : "",
  };
}

/** Lấy mã đơn từ payload: ưu tiên trường `code` SePay đã tách (theo tiền
 * tố cấu hình trong dashboard), nếu null thì tìm trong `content` gốc. */
export function extractOrderCodeFromSepayPayload(payload: SepayWebhookPayload): string | null {
  const fromCode = (payload.code ?? "").trim().toUpperCase();
  if (fromCode) {
    const m = /\bHT[A-HJ-NP-Z2-9]{10}\b/.exec(fromCode);
    if (m) return m[0];
    // SePay có thể trả đúng mã đơn dù không khớp regex biên (nội dung
    // dính ký tự khác) — thử tìm trong chuỗi.
    const inner = extractOrderCodeFromContent(fromCode);
    if (inner) return inner;
  }
  return extractOrderCodeFromContent(payload.content);
}

/** Nhận diện nhanh payload JSON có phải là IPN của SePay Payment Gateway hay không. */
export function isSepayPgIpnBody(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  if (typeof v.notification_type === "string" && v.notification_type.trim().length > 0) return true;
  if (v.order && typeof v.order === "object" && typeof (v.order as Record<string, unknown>).order_invoice_number === "string") {
    return true;
  }
  if (typeof v.order_invoice_number === "string" && v.order_invoice_number.trim().length > 0) return true;
  return false;
}

function parseVndAmount(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) return Math.round(raw);
  if (typeof raw === "string") {
    const cleaned = raw.trim().replace(/,/g, "");
    const num = Number(cleaned);
    if (Number.isFinite(num)) return Math.round(num);
  }
  return 0;
}

/** Chuẩn hóa payload IPN của SePay Payment Gateway (hỗ trợ cả dạng lồng order/transaction lẫn dạng phẳng). */
export function parseSepayPgIpnPayload(value: unknown): SepayPgIpnPayload | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const orderObj = v.order && typeof v.order === "object" ? (v.order as Record<string, unknown>) : null;
  const txObj = v.transaction && typeof v.transaction === "object" ? (v.transaction as Record<string, unknown>) : null;

  const rawInvoice =
    (typeof orderObj?.order_invoice_number === "string" ? orderObj.order_invoice_number : "") ||
    (typeof v.order_invoice_number === "string" ? v.order_invoice_number : "");
  const orderInvoiceNumber = rawInvoice.trim().toUpperCase();
  if (!orderInvoiceNumber) return null;

  const notificationType =
    typeof v.notification_type === "string" ? v.notification_type.trim().toUpperCase() : "";
  const orderStatus = (
    (typeof orderObj?.order_status === "string" ? orderObj.order_status : "") ||
    (typeof v.order_status === "string" ? v.order_status : "")
  )
    .trim()
    .toUpperCase();
  const transactionStatus = (
    (typeof txObj?.transaction_status === "string" ? txObj.transaction_status : "") ||
    (typeof v.transaction_status === "string" ? v.transaction_status : "")
  )
    .trim()
    .toUpperCase();

  const amountVnd =
    parseVndAmount(txObj?.transaction_amount) ||
    parseVndAmount(orderObj?.order_amount) ||
    parseVndAmount(v.transaction_amount) ||
    parseVndAmount(v.order_amount) ||
    parseVndAmount(v.amount);

  const rawTxId =
    (typeof txObj?.transaction_id === "string" || typeof txObj?.transaction_id === "number"
      ? String(txObj.transaction_id)
      : "") ||
    (typeof txObj?.id === "string" || typeof txObj?.id === "number" ? String(txObj.id) : "") ||
    (typeof orderObj?.order_id === "string" ? orderObj.order_id : "") ||
    (typeof v.transaction_id === "string" || typeof v.transaction_id === "number" ? String(v.transaction_id) : "") ||
    orderInvoiceNumber;

  const isPaid =
    notificationType === "ORDER_PAID" ||
    orderStatus === "CAPTURED" ||
    orderStatus === "PAID" ||
    orderStatus === "COMPLETED" ||
    orderStatus === "SUCCESS" ||
    transactionStatus === "APPROVED" ||
    transactionStatus === "SUCCESS";

  const signature = typeof v.signature === "string" ? v.signature.trim() : undefined;

  return {
    notificationType: notificationType || (isPaid ? "ORDER_PAID" : "UNKNOWN"),
    orderInvoiceNumber,
    orderStatus,
    transactionStatus,
    amountVnd,
    transactionId: `pg:${rawTxId.trim()}`,
    isPaid,
    signature,
  };
}

/**
 * Xác thực yêu cầu IPN của SePay Payment Gateway (fail closed).
 * Hỗ trợ:
 *  1) Header `X-Secret-Key: <secret_key>` (chuẩn IPN Secret_Key trên my.sepay.vn)
 *  2) Header `Authorization: Apikey <secret_key>` hoặc `Bearer <secret_key>`
 *  3) Header `X-SePay-Signature: sha256=<hex>` + `X-SePay-Timestamp` (ký bằng secret_key hoặc webhookSecret)
 *  4) Trường `signature` trong body khớp chữ ký SDK `SePayPgClient.checkout.signFields`
 */
export function verifySepayPgIpnRequest(opts: {
  rawBody: string;
  parsedBody?: Record<string, unknown> | null;
  secretKeyHeader: string | null;
  authorizationHeader: string | null;
  signatureHeader: string | null;
  timestampHeader: string | null;
  pgConfig: SepayPgConfig;
  webhookSecret?: string | null;
  nowSeconds?: number;
}): SepaySignatureCheck {
  const secretKey = opts.pgConfig.secretKey.trim();
  const webhookSecret = (opts.webhookSecret ?? "").trim();
  if (!secretKey && !webhookSecret) {
    return { ok: false, reason: "unconfigured" };
  }

  // 1) Header X-Secret-Key (chuẩn SePay PG IPN)
  const hdrSecret = (opts.secretKeyHeader ?? "").trim();
  if (hdrSecret && secretKey) {
    if (timingSafeEqualHex(hdrSecret, secretKey)) return { ok: true };
    return { ok: false, reason: "secret_key_mismatch" };
  }

  // 2) Authorization: Apikey <key> hoặc Bearer <key>
  const authHdr = (opts.authorizationHeader ?? "").trim();
  if (authHdr && secretKey) {
    const m = /^(?:Apikey|Bearer)\s+(.+)$/i.exec(authHdr);
    if (m?.[1] && timingSafeEqualHex(m[1].trim(), secretKey)) return { ok: true };
    return { ok: false, reason: "authorization_mismatch" };
  }

  // 3) Header X-SePay-Signature + X-SePay-Timestamp
  if (opts.signatureHeader || opts.timestampHeader) {
    if (secretKey) {
      const checkPg = verifySepaySignature({
        rawBody: opts.rawBody,
        timestamp: opts.timestampHeader,
        signature: opts.signatureHeader,
        secret: secretKey,
        nowSeconds: opts.nowSeconds,
      });
      if (checkPg.ok) return checkPg;
    }
    if (webhookSecret) {
      const checkWh = verifySepaySignature({
        rawBody: opts.rawBody,
        timestamp: opts.timestampHeader,
        signature: opts.signatureHeader,
        secret: webhookSecret,
        nowSeconds: opts.nowSeconds,
      });
      if (checkWh.ok) return checkWh;
    }
    return { ok: false, reason: "signature_mismatch" };
  }

  // 4) Chữ ký trong body (trường signature theo SDK SePayPgClient)
  const bodySig = typeof opts.parsedBody?.signature === "string" ? opts.parsedBody.signature.trim() : "";
  if (bodySig && secretKey && opts.pgConfig.merchantId && opts.parsedBody) {
    try {
      const client = new SePayPgClient({
        env: opts.pgConfig.env,
        merchant_id: opts.pgConfig.merchantId,
        secret_key: secretKey,
      });
      const expected = client.checkout.signFields(opts.parsedBody);
      if (timingSafeEqualHex(bodySig, expected)) return { ok: true };
    } catch {
      // ignore
    }
    return { ok: false, reason: "body_signature_mismatch" };
  }

  return { ok: false, reason: "missing_credentials" };
}
