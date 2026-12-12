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
import { readFileSync } from "node:fs";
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
