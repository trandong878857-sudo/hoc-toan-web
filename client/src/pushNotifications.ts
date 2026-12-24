// Thông báo đẩy (Firebase Cloud Messaging) phía client — chỉ chạy trong
// app native iOS/Android (Capacitor). Web trên trình duyệt không dùng
// module này (isNativeApp() chặn ngay đầu).
//
// Luồng: xin quyền → đăng ký lấy token FCM → gửi token lên máy chủ qua
// action registerPushToken (kèm phiên học sinh). Bấm vào thông báo thì
// mở đúng đường dẫn trong payload khi đường đó nằm trong danh sách cho
// phép, còn không thì chỉ mở app.
//
// Lưu ý: token FCM chỉ gửi lên máy chủ khi học sinh ĐÃ đăng nhập (có
// phiên trong localStorage). Học sinh đăng nhập sau khi app mở thì
// App.tsx gọi lại registerStudentPushToken(sessionToken) — listener
// "registration" đọc phiên lúc sự kiện tới nên lần đăng ký sau vẫn gửi
// được token.
import { PushNotifications } from "@capacitor/push-notifications";
import { api } from "./api";
import { isNativeApp, nativePlatform } from "./nativeApp";

const STUDENT_SESSION_KEY = "ht-student-session";

// Đường dẫn trong app được phép mở khi bấm vào thông báo. Chỉ nhận đúng
// các đường này (không query, không hash, không đường lạ) để payload
// từ máy chủ không bao giờ đẩy người dùng ra ngoài app.
export const NOTIFICATION_PATHS: readonly string[] = [
  "/",
  // Mục giáo viên (App.tsx: TEACHER_PATH_SECTIONS).
  "/ma-tran",
  "/de",
  "/video",
  "/thu-vien",
  "/ngan-hang",
  "/lop-hoc",
  "/lop-hoc/hoc-sinh",
  "/ban-khoa-hoc",
  // Mục học sinh (App.tsx: STUDENT_PATH_SECTIONS).
  "/hoc",
  "/hoc/nhiem-vu",
  "/hoc/tong-quan",
  "/hoc/tong-quan/cung-co",
  "/hoc/thu-vien",
  "/hoc/video",
  "/hoc/vao-lop",
  "/hoc/nhap-ma",
];

/** Đường dẫn trong payload → đường hợp lệ để mở, hoặc null (chỉ mở app). */
export function resolveNotificationPath(path: string | null | undefined): string | null {
  if (!path || typeof path !== "string") return null;
  if (path.includes("?") || path.includes("#")) return null;
  const clean = path.replace(/\/+$/, "") || "/";
  if (!clean.startsWith("/")) return null;
  if (clean === "/khoa-hoc") return "/lop-hoc";
  return NOTIFICATION_PATHS.includes(clean) ? clean : null;
}

function readStudentSessionToken(): string | null {
  try {
    return window.localStorage.getItem(STUDENT_SESSION_KEY);
  } catch {
    return null;
  }
}

// Token FCM đã gửi lên máy chủ thành công — tránh gửi lại cùng token
// mỗi lần register() chạy lại. Chỉ set sau khi máy chủ trả ok.
let sentToken: string | null = null;
let listenersInstalled = false;

async function sendTokenToServer(token: string): Promise<void> {
  if (sentToken === token) return;
  const sessionToken = readStudentSessionToken();
  if (!sessionToken) return;
  const platform = nativePlatform();
  try {
    await api.registerPushToken({
      sessionToken,
      platform: platform === "ios" ? "ios" : "android",
      token,
    });
    sentToken = token;
  } catch {
    // Mất mạng / phiên hết hạn: lần đăng ký sau sẽ thử lại (sentToken
    // chưa set nên không bị chặn).
  }
}

/**
 * Gắn listener thông báo (chỉ chạy 1 lần, chỉ trong app native).
 * Gọi từ main.tsx lúc app khởi động — bấm thông báo khi app chưa mở
 * vẫn mở đúng chỗ vì listener gắn ngay từ đầu.
 */
export function initPushNotificationListeners(): void {
  if (!isNativeApp() || listenersInstalled) return;
  listenersInstalled = true;
  void PushNotifications.addListener("registration", (token) => {
    void sendTokenToServer(token.value);
  });
  void PushNotifications.addListener("registrationError", (error) => {
    console.warn("[push] Không đăng ký được thông báo đẩy:", error?.error);
  });
  // Nhận thông báo lúc app đang mở: v1 không hiện banner thêm (thông
  // báo vẫn nằm trong khay hệ thống khi app ở nền — trường hợp chính).
  void PushNotifications.addListener("pushNotificationReceived", () => {});
  void PushNotifications.addListener("pushNotificationActionPerformed", (action) => {
    const data = (action?.notification as { data?: Record<string, unknown> } | undefined)?.data;
    const path = resolveNotificationPath(typeof data?.path === "string" ? data.path : null);
    if (path) window.location.assign(path);
  });
}

/**
 * Xin quyền + đăng ký lấy token FCM. Gọi khi học sinh đã đăng nhập
 * (App.tsx gọi lại mỗi khi phiên học sinh đổi) và 1 lần lúc khởi động
 * (main.tsx — học sinh đã đăng nhập sẵn từ lần trước).
 * Không có quyền thì thôi — app vẫn dùng được bình thường.
 */
export async function registerStudentPushToken(sessionToken: string | null): Promise<void> {
  if (!isNativeApp()) return;
  if (!sessionToken) return;
  try {
    const check = await PushNotifications.checkPermissions();
    if (check.receive !== "granted") {
      const asked = await PushNotifications.requestPermissions();
      if (asked.receive !== "granted") return;
    }
    await PushNotifications.register();
  } catch {
    // Thiết bị không hỗ trợ push / chưa có google-services.json:
    // bỏ qua lặng lẽ, app vẫn dùng được.
  }
}
