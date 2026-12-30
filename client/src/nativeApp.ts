// Nhận diện app native iOS/Android (Capacitor) so với web trên trình duyệt.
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
 */
export function isNativeApp(platform: AppPlatform = nativePlatform()): boolean {
  return platform !== "web";
}

/**
 * V4.3.2: Trên trình duyệt Web (Safari iOS / Chrome Android / Desktop), trình duyệt đã có sẵn
 * nút Quay lại (<) và cử chỉ vuốt cạnh trái của hệ thống => ẩn các nút "← Sảnh" / "← Quay lại"
 * trùng lặp trong giao diện và thống nhất dùng 100% nút Quay lại của hệ thống/trình duyệt.
 * Chỉ giữ nút Quay lại nội bộ khi chạy trong Native App hoặc PWA cài ra màn hình chính (standalone, không có thanh Safari).
 */
export function shouldShowInAppBackButton(): boolean {
  if (isNativeApp()) return true;
  if (typeof window === "undefined") return false;
  try {
    const standaloneMedia = window.matchMedia?.("(display-mode: standalone)")?.matches === true;
    const iosStandalone = Boolean((window.navigator as any)?.standalone === true);
    return standaloneMedia || iosStandalone;
  } catch {
    return false;
  }
}
