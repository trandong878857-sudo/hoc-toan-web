// Test xác thực webhook SePay (HMAC-SHA256) + tách mã đơn từ payload.
// Chỉ dùng secret + payload giả lập trong test, KHÔNG gọi mạng, KHÔNG
// dùng secret thật nào. Chạy: bun test server/src/sepay.test.ts
import { createHmac } from "node:crypto";
import { describe, expect, test } from "bun:test";
import {
  extractOrderCodeFromSepayPayload,
  loadSepayWebhookSecret,
  parseSepayWebhookPayload,
  signSepayBody,
  verifySepaySignature,
  type SepayWebhookPayload,
} from "./sepay";

const SECRET = "test-webhook-secret-abc123";
const NOW = 1796904000; // 2026-12-10 19:00:00 giờ VN
const BODY = JSON.stringify({
  id: 12345,
  gateway: "MBBank",
  transactionDate: "2026-12-10 18:59:30",
  accountNumber: "123456789",
  subAccount: "",
  code: "HTK7M2QX9P4R",
  content: "NGUYEN VAN A chuyen tien HTK7M2QX9P4R",
  transferType: "in",
  description: "NGUYEN VAN A chuyen tien HTK7M2QX9P4R",
  transferAmount: 399000,
  accumulated: 1000000,
  referenceCode: "MB123456",
});

function goodPayload(): SepayWebhookPayload {
  const parsed = parseSepayWebhookPayload(JSON.parse(BODY));
  if (!parsed) throw new Error("payload mẫu phải parse được");
  return parsed;
}

describe("verifySepaySignature", () => {
  test("chữ ký đúng theo công thức SePay {timestamp}.{raw_body} thì qua", () => {
    const ts = String(NOW);
    const sig = signSepayBody(BODY, ts, SECRET);
    expect(verifySepaySignature({ rawBody: BODY, timestamp: ts, signature: sig, secret: SECRET, nowSeconds: NOW })).toEqual({ ok: true });
  });

  test("body đã parse rồi stringify lại (khác khoảng trắng) thì trượt", () => {
    const ts = String(NOW);
    const reserialized = JSON.stringify(JSON.parse(BODY), null, 2);
    const sig = signSepayBody(reserialized, ts, SECRET);
    // Chữ ký tính trên body đã định dạng lại nhưng gửi kèm body gốc → lệch.
    expect(verifySepaySignature({ rawBody: BODY, timestamp: ts, signature: sig, secret: SECRET, nowSeconds: NOW }).ok).toBe(false);
  });

  test("sai secret, sai chữ ký, thiếu header đều từ chối", () => {
    const ts = String(NOW);
    const sig = signSepayBody(BODY, ts, SECRET);
    expect(verifySepaySignature({ rawBody: BODY, timestamp: ts, signature: sig, secret: "secret-khac", nowSeconds: NOW })).toEqual({ ok: false, reason: "signature_mismatch" });
    expect(verifySepaySignature({ rawBody: BODY, timestamp: ts, signature: "sha256=" + "0".repeat(64), secret: SECRET, nowSeconds: NOW })).toEqual({ ok: false, reason: "signature_mismatch" });
    expect(verifySepaySignature({ rawBody: BODY, timestamp: ts, signature: null, secret: SECRET, nowSeconds: NOW }).ok).toBe(false);
    expect(verifySepaySignature({ rawBody: BODY, timestamp: null, signature: sig, secret: SECRET, nowSeconds: NOW }).ok).toBe(false);
  });

  test("timestamp lệch quá 300 giây thì từ chối (chống phát lại)", () => {
    const oldTs = String(NOW - 301);
    const sig = signSepayBody(BODY, oldTs, SECRET);
    expect(verifySepaySignature({ rawBody: BODY, timestamp: oldTs, signature: sig, secret: SECRET, nowSeconds: NOW })).toEqual({ ok: false, reason: "stale_timestamp" });
    const edgeTs = String(NOW - 300);
    const edgeSig = signSepayBody(BODY, edgeTs, SECRET);
    expect(verifySepaySignature({ rawBody: BODY, timestamp: edgeTs, signature: edgeSig, secret: SECRET, nowSeconds: NOW })).toEqual({ ok: true });
  });

  test("chưa cấu hình secret thì từ chối mọi webhook (fail closed)", () => {
    const ts = String(NOW);
    const sig = signSepayBody(BODY, ts, SECRET);
    expect(verifySepaySignature({ rawBody: BODY, timestamp: ts, signature: sig, secret: null, nowSeconds: NOW })).toEqual({ ok: false, reason: "unconfigured" });
    expect(verifySepaySignature({ rawBody: BODY, timestamp: ts, signature: sig, secret: "   ", nowSeconds: NOW })).toEqual({ ok: false, reason: "unconfigured" });
  });

  test("chữ ký tự tính bằng node:crypto khớp hàm ký của module", () => {
    const ts = String(NOW);
    const manual = "sha256=" + createHmac("sha256", SECRET).update(`${ts}.${BODY}`, "utf8").digest("hex");
    expect(signSepayBody(BODY, ts, SECRET)).toBe(manual);
  });
});

describe("parseSepayWebhookPayload", () => {
  test("payload đủ trường thì parse đúng, code null vẫn được", () => {
    const p = goodPayload();
    expect(p.id).toBe(12345);
    expect(p.transferType).toBe("in");
    expect(p.transferAmount).toBe(399000);
    expect(p.code).toBe("HTK7M2QX9P4R");
    const noCode = parseSepayWebhookPayload({ ...JSON.parse(BODY), code: null });
    expect(noCode?.code).toBeNull();
  });

  test("thiếu/sai trường bắt buộc thì null", () => {
    const base = JSON.parse(BODY);
    expect(parseSepayWebhookPayload(null)).toBeNull();
    expect(parseSepayWebhookPayload({ ...base, id: "12345" })).toBeNull();
    expect(parseSepayWebhookPayload({ ...base, transferType: "up" })).toBeNull();
    expect(parseSepayWebhookPayload({ ...base, transferAmount: 0 })).toBeNull();
    expect(parseSepayWebhookPayload({ ...base, transferAmount: "399000" })).toBeNull();
    expect(parseSepayWebhookPayload({ ...base, accountNumber: "" })).toBeNull();
    expect(parseSepayWebhookPayload({ ...base, content: 123 })).toBeNull();
    expect(parseSepayWebhookPayload({ ...base, code: 123 })).toBeNull();
  });
});

describe("extractOrderCodeFromSepayPayload", () => {
  test("ưu tiên trường code của SePay", () => {
    expect(extractOrderCodeFromSepayPayload(goodPayload())).toBe("HTK7M2QX9P4R");
  });

  test("code null thì tìm trong content gốc", () => {
    const p = { ...goodPayload(), code: null };
    expect(extractOrderCodeFromSepayPayload(p)).toBe("HTK7M2QX9P4R");
  });

  test("không có mã đơn ở cả hai chỗ thì null", () => {
    const p = { ...goodPayload(), code: null, content: "chuyen tien hoc phi" };
    expect(extractOrderCodeFromSepayPayload(p)).toBeNull();
  });
});

describe("loadSepayWebhookSecret", () => {
  test("chưa có env + chưa có file thì null (không crash)", () => {
    const prev = process.env.SEPAY_WEBHOOK_SECRET;
    delete process.env.SEPAY_WEBHOOK_SECRET;
    try {
      expect(loadSepayWebhookSecret()).toBeNull();
    } finally {
      if (prev !== undefined) process.env.SEPAY_WEBHOOK_SECRET = prev;
    }
  });

  test("biến môi trường thắng file cấu hình", () => {
    const prev = process.env.SEPAY_WEBHOOK_SECRET;
    process.env.SEPAY_WEBHOOK_SECRET = "secret-tu-env";
    try {
      expect(loadSepayWebhookSecret()).toBe("secret-tu-env");
    } finally {
      if (prev === undefined) delete process.env.SEPAY_WEBHOOK_SECRET;
      else process.env.SEPAY_WEBHOOK_SECRET = prev;
    }
  });
});
