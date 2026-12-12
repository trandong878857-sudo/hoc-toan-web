// Trạng thái panel mua khóa học trên web — tách thành hàm thuần để test
// được, panel thật (BuyCoursePanel) chỉ render theo trạng thái này.
// Thứ tự ưu tiên: đơn đã trả > đơn chờ (hiện QR) > chưa có ngân hàng
// (không mời mua) > khách chưa đăng nhập (nút mua → hộp đăng ký/đăng
// nhập) > đã đăng nhập (form tạo đơn).
export type BuyPanelState = "no-bank" | "cta" | "auth" | "form" | "qr" | "paid";

export function resolveBuyPanelState(input: {
  loggedIn: boolean;
  bankConfigured: boolean;
  hasOrder: boolean;
  orderPaid: boolean;
  authOpen: boolean;
}): BuyPanelState {
  if (input.orderPaid) return "paid";
  if (input.hasOrder) return "qr";
  if (!input.bankConfigured) return "no-bank";
  if (!input.loggedIn && input.authOpen) return "auth";
  if (!input.loggedIn) return "cta";
  return "form";
}
