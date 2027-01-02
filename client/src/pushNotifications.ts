import { recordHandledCatchV605 } from "./runtimeSafetyV605";
import { PushNotifications } from "@capacitor/push-notifications"; import { api } from "./api"; import { isNativeApp, nativePlatform } from "./nativeApp";
const STUDENT_SESSION_KEY = "ht-student-session"; export const NOTIFICATION_PATHS: readonly string[] = ["/", "/ma-tran", "/de", "/video", "/thu-vien",
  "/ngan-hang", "/lop-hoc", "/lop-hoc/hoc-sinh", "/ban-khoa-hoc", "/hoc", "/hoc/nhiem-vu", "/hoc/tong-quan", "/hoc/tong-quan/cung-co", "/hoc/thu-vien",
  "/hoc/video", "/hoc/vao-lop", "/hoc/nhap-ma",]; export function resolveNotificationPath(path: string | null | undefined): string | null {
  if (!path || typeof path !== "string") return null; if (path.includes("?") || path.includes("#")) return null; const clean = path.replace(/\/+$/, "") || "/";
  if (!clean.startsWith("/")) return null; if (clean === "/khoa-hoc") return "/lop-hoc"; return NOTIFICATION_PATHS.includes(clean) ? clean : null; }
function readStudentSessionToken(): string | null { try { return window.localStorage.getItem(STUDENT_SESSION_KEY); } catch { return null; } }
let sentToken: string | null = null; let listenersInstalled = false; async function sendTokenToServer(token: string): Promise<void> {
  if (sentToken === token) return; const sessionToken = readStudentSessionToken(); if (!sessionToken) return; const platform = nativePlatform(); try {
    await api.registerPushToken({ sessionToken, platform: platform === "ios" ? "ios" : "android", token, }); sentToken = token; } catch (_errV605) { recordHandledCatchV605(_errV605); } }
export function initPushNotificationListeners(): void { if (!isNativeApp() || listenersInstalled) return; listenersInstalled = true;
  void PushNotifications.addListener("registration", (token) => { void sendTokenToServer(token.value); });
  void PushNotifications.addListener("registrationError", (error) => { console.warn("[push] Không đăng ký được thông báo đẩy:", error?.error); });
  void PushNotifications.addListener("pushNotificationReceived", () => {}); void PushNotifications.addListener("pushNotificationActionPerformed", (action) => {
    const data = (action?.notification as { data?: Record<string, unknown> } | undefined)?.data;
    const path = resolveNotificationPath(typeof data?.path === "string" ? data.path : null); if (path) window.location.assign(path); }); }
export async function registerStudentPushToken(sessionToken: string | null): Promise<void> { if (!isNativeApp()) return; if (!sessionToken) return; try {
    const check = await PushNotifications.checkPermissions(); if (check.receive !== "granted") { const asked = await PushNotifications.requestPermissions();
      if (asked.receive !== "granted") return; }
    await PushNotifications.register(); } catch (_errV605) { recordHandledCatchV605(_errV605); } }
