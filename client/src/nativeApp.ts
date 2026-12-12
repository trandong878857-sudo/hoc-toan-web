// Nhận diện app native iOS/Android (Capacitor) so với web trên trình duyệt.
// Dùng để ẩn mua bán trên bản native: quy tắc store bắt bán hàng số trong
// app phải qua hệ thống thanh toán của Apple/Google; app này bán khóa bằng
// chuyển khoản + mã kích hoạt do giáo viên cấp, nên bản native CHỈ giữ ô
// nhập mã kích hoạt, ẩn hết giá/hướng dẫn thanh toán/link mua.
// Web (platform "web") giữ nguyên 100% — mọi chỗ dùng helper này đều có
// nhánh else giữ nội dung web cũ.
import { Capacitor } from "@capacitor/core";

export type AppPlatform = "ios" | "android" | "web";

/** Nền tảng thật: "ios" | "android" trong app native, "web" trên trình duyệt. */
export function nativePlatform(): AppPlatform {
  try {
    const platform = Capacitor.getPlatform();
    if (platform === "ios" || platform === "android") return platform;
  } catch {
    /* Capacitor chưa nạp / chạy ngoài WebView native: coi như web. */
  }
  return "web";
}

/**
 * true khi chạy trong app native iOS/Android (không phải trình duyệt).
 * Nhận platform làm tham số để test được logic ẩn/hiện mà không cần mock
 * Capacitor; gọi không tham số thì đọc platform thật.
 */
export function isNativeApp(platform: AppPlatform = nativePlatform()): boolean {
  return platform !== "web";
}
