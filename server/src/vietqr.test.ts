// Test dựng chuỗi payload VietQR bằng code thuần — đối chiếu với chuỗi
// mẫu đã biết từ tài liệu VietQR công khai (ezqr.vn): chuyển 50.000đ
// tới Vietcombank STK 0123456789, nội dung HD1024.
// Chạy: bun test server/src/vietqr.test.ts
import { describe, expect, test } from "bun:test";
import {
  buildVietQrPayload,
  crc16CcittFalse,
  extractOrderCodeFromContent,
  isOrderCode,
  randomOrderCode,
  VIETQR_BANKS,
  vietqrBankName,
} from "./vietqr";

describe("buildVietQrPayload", () => {
  test("khớp chuỗi mẫu VietQR đã biết (VCB, 50.000đ, nội dung HD1024)", () => {
    const payload = buildVietQrPayload({
      bin: "970436",
      accountNumber: "0123456789",
      amount: 50000,
      purpose: "HD1024",
    });
    expect(payload).toBe(
      "00020101021238540010A00000072701240006970436011001234567890208QRIBFTTA53037045405500005802VN62100806HD1024630414ED",
    );
  });

  test("CRC-16/CCITT-FALSE khớp đuôi chuỗi mẫu", () => {
    const withoutCrc =
      "00020101021238540010A00000072701240006970436011001234567890208QRIBFTTA53037045405500005802VN62100806HD10246304";
    expect(crc16CcittFalse(withoutCrc)).toBe("14ED");
  });

  test("mã đơn hàng 12 ký tự nằm gọn trong trường nội dung (tối đa 25)", () => {
    const payload = buildVietQrPayload({
      bin: "970422",
      accountNumber: "123456789",
      amount: 399000,
      purpose: "HTK7M2QX9P4R",
    });
    expect(payload).toContain("62160812HTK7M2QX9P4R");
    expect(payload.slice(-4)).toBe(crc16CcittFalse(payload.slice(0, -4)));
  });

  test("số tiền phải là số nguyên dương, BIN 6 số, STK 6–19 ký tự", () => {
    expect(() => buildVietQrPayload({ bin: "97043", accountNumber: "0123456789", amount: 50000, purpose: "HTK7M2QX9P4R" })).toThrow("BIN");
    expect(() => buildVietQrPayload({ bin: "970436", accountNumber: "123", amount: 50000, purpose: "HTK7M2QX9P4R" })).toThrow("Số tài khoản");
    expect(() => buildVietQrPayload({ bin: "970436", accountNumber: "0123456789", amount: 0, purpose: "HTK7M2QX9P4R" })).toThrow("Số tiền");
    expect(() => buildVietQrPayload({ bin: "970436", accountNumber: "0123456789", amount: 399000.5, purpose: "HTK7M2QX9P4R" })).toThrow("Số tiền");
    expect(() => buildVietQrPayload({ bin: "970436", accountNumber: "0123456789", amount: 50000, purpose: "" })).toThrow("nội dung");
    expect(() => buildVietQrPayload({ bin: "970436", accountNumber: "0123456789", amount: 50000, purpose: "A".repeat(26) })).toThrow("25 ký tự");
  });

  test("bảng BIN có đủ ngân hàng lớn, tra tên theo BIN", () => {
    expect(VIETQR_BANKS.length).toBeGreaterThanOrEqual(10);
    expect(vietqrBankName("970436")).toBe("Vietcombank");
    expect(vietqrBankName("970422")).toBe("MB Bank");
    expect(vietqrBankName("970423")).toBe("TPBank");
    expect(vietqrBankName("970432")).toBe("VPBank");
    expect(vietqrBankName("000000")).toBeNull();
  });
});

describe("mã đơn hàng", () => {
  test("randomOrderCode đúng dạng HT + 10 ký tự, không trùng lặp", () => {
    const codes = new Set(Array.from({ length: 200 }, () => randomOrderCode()));
    expect(codes.size).toBe(200);
    for (const code of codes) {
      expect(code).toMatch(/^HT[A-HJ-NP-Z2-9]{10}$/);
      expect(isOrderCode(code)).toBe(true);
    }
    expect(isOrderCode("HT-ABCDEF-GHIJKL")).toBe(false);
    expect(isOrderCode("HTK7M2QX9P4")).toBe(false);
  });

  test("tìm mã đơn trong nội dung chuyển khoản có kèm chữ khác", () => {
    expect(extractOrderCodeFromContent("NGUYEN VAN A chuyen tien HTK7M2QX9P4R")).toBe("HTK7M2QX9P4R");
    expect(extractOrderCodeFromContent("HTK7M2QX9P4R")).toBe("HTK7M2QX9P4R");
    expect(extractOrderCodeFromContent("chuyen tien hoc phi")).toBeNull();
    expect(extractOrderCodeFromContent("HT-ABCDEF-GHIJKL")).toBeNull();
  });
});
