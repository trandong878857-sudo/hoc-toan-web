// Test trạng thái panel mua khóa học (client/src/buyFlow.ts).
// Chạy: bun test client/src/buyFlow.test.ts
import { describe, expect, test } from "bun:test";
import { resolveBuyPanelState } from "./buyFlow";

const base = { loggedIn: false, bankConfigured: true, hasOrder: false, orderPaid: false, authOpen: false };

describe("resolveBuyPanelState", () => {
  test("khách chưa đăng nhập + có ngân hàng → nút Mua khóa học", () => {
    expect(resolveBuyPanelState(base)).toBe("cta");
  });
  test("khách bấm Mua → hộp đăng ký/đăng nhập", () => {
    expect(resolveBuyPanelState({ ...base, authOpen: true })).toBe("auth");
  });
  test("chưa có ngân hàng → thông báo liên hệ giáo viên, kể cả khi khách đã bấm Mua", () => {
    expect(resolveBuyPanelState({ ...base, bankConfigured: false })).toBe("no-bank");
    expect(resolveBuyPanelState({ ...base, bankConfigured: false, authOpen: true })).toBe("no-bank");
  });
  test("đã đăng nhập + có ngân hàng → form tạo đơn", () => {
    expect(resolveBuyPanelState({ ...base, loggedIn: true })).toBe("form");
  });
  test("đã có đơn chờ → hiện mã QR", () => {
    expect(resolveBuyPanelState({ ...base, loggedIn: true, hasOrder: true })).toBe("qr");
    expect(resolveBuyPanelState({ ...base, hasOrder: true })).toBe("qr");
  });
  test("đơn đã trả → hiện mã kích hoạt", () => {
    expect(resolveBuyPanelState({ ...base, loggedIn: true, hasOrder: true, orderPaid: true })).toBe("paid");
  });
});
