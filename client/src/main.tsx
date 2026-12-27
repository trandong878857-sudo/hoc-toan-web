import { spaceQueryClient } from "./standalone/client-shim";
import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { PageScrollbar } from "./PageScrollbar";
import { ThemeToggle } from "./ThemeToggle";
import { updateLogoFavicon } from "./ColorTheme";
import { ToastProvider } from "./Toast";
import { initPushNotificationListeners, registerStudentPushToken } from "./pushNotifications";
import "./theme.css";
import "./casioHeaderOffsetSync";
import "./casioAndScrollbarFix.css";

const rootEl = document.querySelector<HTMLElement>("[data-generated-space-root]");
if (!rootEl) {
  throw new Error("missing generated space root element");
}

// If you edit this file: keep `<QueryClientProvider client={spaceQueryClient}>`
// wrapping the app (every space shares the SDK's QueryClient), and keep
// BOTH the `hatch-space-root` class AND the `data-hatch-space-root`
// attribute on the outer div. The SDK styles select on
// `.hatch-space-root[data-hatch-space-root]` to apply mobile safe-area
// insets (notches, gesture bars, etc.), correct viewport sizing, and the
// hosting header/chrome offsets — dropping either breaks layout silently.
// PWA (giai đoạn 1): đăng ký service worker để mở được khi mất mạng.
// Đăng ký sau khi trang load xong; lỗi (vd trình duyệt chặn, http không
// an toàn) thì bỏ qua lặng lẽ — app vẫn chạy như web thường.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* Không đăng ký được service worker: bỏ qua, app vẫn dùng được. */
    });
  });
}

// Thông báo đẩy (FCM) — chỉ trong app native: gắn listener bấm thông báo
// ngay từ lúc mở app (kể cả khi app chưa chạy); học sinh đã đăng nhập
// sẵn từ lần trước thì đăng ký token FCM luôn. Học sinh đăng nhập sau
// thì StudentPortal gọi lại registerStudentPushToken khi có phiên.
updateLogoFavicon();
initPushNotificationListeners();
try {
  const existingSession = window.localStorage.getItem("ht-student-session");
  if (existingSession) void registerStudentPushToken(existingSession);
} catch {
  /* Trình duyệt chặn lưu trữ — đăng ký lại khi học sinh đăng nhập. */
}

createRoot(rootEl).render(
  <StrictMode>
    <QueryClientProvider client={spaceQueryClient}>
      <div className="hatch-space-root" data-hatch-space-root>
        <ToastProvider>
          {/* Nút chuyển sáng/tối: dựng một lần ngoài mọi nhánh màn hình
              của App nên hiện ở trang quản trị, cổng học sinh, mặt tiền,
              trang khóa học. Nút nổi cố định góc
              phải trên (CSS .global-theme-bar), không chiếm dòng layout. */}
          <div className="global-theme-bar">
            <ThemeToggle />
          </div>
          {/* Thanh kéo cuộn trang: tay cầm luôn hiện ở mép phải khi trang
              dài hơn màn hình — kéo để cuộn nhanh, bấm rãnh để nhảy tới.
              Thanh cuộn mặc định bị ẩn (CSS) vì trên điện thoại nó tự ẩn
              và không kéo được. */}
          <PageScrollbar />
          <Suspense fallback={<div className="loading full">Đang tải…</div>}>
            <App />
          </Suspense>
        </ToastProvider>
      </div>
    </QueryClientProvider>
  </StrictMode>,
);
