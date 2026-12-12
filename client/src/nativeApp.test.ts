// Kiểm helper nhận diện app native (Capacitor): isNativeApp nhận platform
// làm tham số nên test được logic ẩn giá/mua bán mà không cần mock Capacitor;
// nativePlatform() trong môi trường test (không có WebView native) phải
// trả về "web".
import { describe, expect, test } from "bun:test";
import { isNativeApp, nativePlatform } from "./nativeApp";

describe("nativeApp", () => {
  test("isNativeApp: ios/android là native, web không phải", () => {
    expect(isNativeApp("ios")).toBe(true);
    expect(isNativeApp("android")).toBe(true);
    expect(isNativeApp("web")).toBe(false);
  });

  test("nativePlatform: môi trường test (không WebView native) trả về web", () => {
    expect(nativePlatform()).toBe("web");
  });

  test("isNativeApp() không tham số: môi trường test là web nên false", () => {
    expect(isNativeApp()).toBe(false);
  });
});
