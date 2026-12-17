import { describe, expect, test } from "bun:test";
import {
  buildSepayPgCheckout,
  isSepayPgIpnBody,
  maskSecretKey,
  parseSepayPgIpnPayload,
  signSepayBody,
  verifySepayPgIpnRequest,
  type SepayPgConfig,
} from "./sepay";

const TEST_PG_CONFIG: SepayPgConfig = {
  env: "sandbox",
  merchantId: "SP-TEST-HOCGI123",
  secretKey: "spsk_test_1234567890abcdef",
  configured: true,
  source: "admin",
};

describe("SePay Payment Gateway (sepay-pg-node)", () => {
  test("khởi tạo checkoutUrl & checkoutFields đúng chuẩn SDK sepay-pg-node", () => {
    const out = buildSepayPgCheckout({
      config: TEST_PG_CONFIG,
      orderCode: "HTK7M2QX9P4R",
      amountVnd: 25_000,
      origin: "https://hocgihocdi.online",
      returnQueryPrefix: "/?tron-de=1",
    });
    expect(out).not.toBeNull();
    expect(out!.checkoutUrl).toContain("sandbox");
    expect(out!.checkoutUrl).toContain("/init");
    expect(out!.fields.merchant).toBe("SP-TEST-HOCGI123");
    expect(out!.fields.payment_method).toBe("BANK_TRANSFER");
    expect(out!.fields.order_invoice_number).toBe("HTK7M2QX9P4R");
    expect(out!.fields.order_amount).toBe(25_000);
    expect(out!.fields.currency).toBe("VND");
    expect(out!.fields.success_url).toBe("https://hocgihocdi.online/?tron-de=1&order=HTK7M2QX9P4R&payment=success");
    expect(out!.fields.error_url).toBe("https://hocgihocdi.online/?tron-de=1&order=HTK7M2QX9P4R&payment=error");
    expect(out!.fields.cancel_url).toBe("https://hocgihocdi.online/?tron-de=1&order=HTK7M2QX9P4R&payment=cancel");
    expect(typeof out!.fields.signature).toBe("string");
    expect(String(out!.fields.signature).length).toBeGreaterThan(10);
  });

  test("parse & verify SePay PG IPN (X-Secret-Key, Authorization, HMAC, fail closed)", () => {
    const ipnObj = {
      timestamp: 1759134682,
      notification_type: "ORDER_PAID",
      order: {
        order_id: "NQD-999",
        order_status: "CAPTURED",
        order_currency: "VND",
        order_amount: "25000.00",
        order_invoice_number: "HTK7M2QX9P4R",
      },
      transaction: {
        transaction_id: "TXN-888",
        transaction_status: "APPROVED",
        transaction_amount: "25000",
      },
    };
    const rawBody = JSON.stringify(ipnObj);
    expect(isSepayPgIpnBody(ipnObj)).toBe(true);
    const parsed = parseSepayPgIpnPayload(ipnObj);
    expect(parsed).not.toBeNull();
    expect(parsed!.orderInvoiceNumber).toBe("HTK7M2QX9P4R");
    expect(parsed!.amountVnd).toBe(25_000);
    expect(parsed!.isPaid).toBe(true);
    expect(parsed!.transactionId).toBe("pg:TXN-888");

    // X-Secret-Key hợp lệ
    expect(
      verifySepayPgIpnRequest({
        rawBody,
        parsedBody: ipnObj,
        secretKeyHeader: TEST_PG_CONFIG.secretKey,
        authorizationHeader: null,
        signatureHeader: null,
        timestampHeader: null,
        pgConfig: TEST_PG_CONFIG,
      }),
    ).toEqual({ ok: true });

    // Authorization: Apikey hợp lệ
    expect(
      verifySepayPgIpnRequest({
        rawBody,
        parsedBody: ipnObj,
        secretKeyHeader: null,
        authorizationHeader: `Apikey ${TEST_PG_CONFIG.secretKey}`,
        signatureHeader: null,
        timestampHeader: null,
        pgConfig: TEST_PG_CONFIG,
      }),
    ).toEqual({ ok: true });

    // HMAC signature hợp lệ
    const now = 1796904000;
    const sig = signSepayBody(rawBody, String(now), TEST_PG_CONFIG.secretKey);
    expect(
      verifySepayPgIpnRequest({
        rawBody,
        parsedBody: ipnObj,
        secretKeyHeader: null,
        authorizationHeader: null,
        signatureHeader: sig,
        timestampHeader: String(now),
        pgConfig: TEST_PG_CONFIG,
        nowSeconds: now,
      }),
    ).toEqual({ ok: true });

    // Sai secret -> từ chối
    expect(
      verifySepayPgIpnRequest({
        rawBody,
        parsedBody: ipnObj,
        secretKeyHeader: "wrong-secret",
        authorizationHeader: null,
        signatureHeader: null,
        timestampHeader: null,
        pgConfig: TEST_PG_CONFIG,
      }).ok,
    ).toBe(false);

    // Mask secret key
    expect(maskSecretKey(TEST_PG_CONFIG.secretKey)).toBe("spsk••••••cdef");
  });
});
