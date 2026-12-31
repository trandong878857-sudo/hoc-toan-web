import { installCrossPlatformKeyboardViewportGuard } from "./keyboardViewportGuard";
import { SafeAreaTopScrim, spaceQueryClient } from "./standalone/client-shim";
import { QueryClientProvider } from "@tanstack/react-query";
import { Component, StrictMode, Suspense, useCallback, useEffect, useState, type ErrorInfo, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { initChunkRecoveryLifecycle, lazyWithChunkRecovery } from "./lazyWithChunkRecovery";
import { LEGAL_POLICY_LINKS, type LegalPolicySlug } from "./LegalFooter";
import { PageScrollbar } from "./PageScrollbar";
import { ThemeToggle } from "./ThemeToggle";
import { updateLogoFavicon } from "./ColorTheme";
import { ToastProvider } from "./Toast";
import { initPushNotificationListeners, registerStudentPushToken } from "./pushNotifications";
import "./theme.css";
import "./casioHeaderOffsetSync";
import "./casioAndScrollbarFix.css";

initChunkRecoveryLifecycle();

const FullAppLazy = lazyWithChunkRecovery(
  () => import("./App").then((m) => ({ default: m.App })),
  "Học Gì Học Đi",
);
const PublicFastLandingLazy = lazyWithChunkRecovery(
  () => import("./PublicFastLanding").then((m) => ({ default: m.PublicFastLanding })),
  "Trang chủ Học Gì Học Đi",
);
const PublicPricingPageLazy = lazyWithChunkRecovery(
  () => import("./PublicPricingPage").then((m) => ({ default: m.PublicPricingPage })),
  "Bảng giá dịch vụ",
);
const LegalPolicyPageLazy = lazyWithChunkRecovery(
  () => import("./LegalPolicyPages").then((m) => ({ default: m.LegalPolicyPage })),
  "Chính sách pháp lý",
);
const LegalPolicyOverrideLazy = lazyWithChunkRecovery(
  () =>
    import("./storefrontUiConfigV35").then((m) => ({
      default: m.LegalPolicyPageWithOwnerOverrideV36,
    })),
  "Chính sách pháp lý",
);

function parseBootstrapLegalPolicySlug(pathname: string): LegalPolicySlug | null {
  const clean = pathname.replace(/\/+$/, "");
  if (clean === "/chinh-sach" || clean === "/bao-mat" || clean === "/quyen-rieng-tu") {
    return "bao-mat-du-lieu";
  }
  const match = /^\/chinh-sach\/([a-z0-9-]+)$/i.exec(clean);
  if (!match) return null;
  const candidate = match[1]?.toLowerCase() ?? "";
  if (candidate === "bao-ve-du-lieu-ca-nhan" || candidate === "bao-mat-du-lieu") {
    return "bao-mat-du-lieu";
  }
  const hit = LEGAL_POLICY_LINKS.find((item) => item.slug === candidate);
  return hit ? hit.slug : null;
}

function readStudentStorage(): { session: string; code: string } {
  try {
    return {
      session: window.localStorage.getItem("ht-student-session") ?? "",
      code: window.localStorage.getItem("ht-student-code") ?? "",
    };
  } catch {
    return { session: "", code: "" };
  }
}

const PASSIVE_GUEST_QUERY_KEY_RE = /^(?:utm_[a-z0-9_]+|fbclid|gclid|ttclid|zarsrc)$/i;

export function isPureGuestHomeUrl(
  pathname: string,
  search: string,
  hash: string,
  hasStoredStudent = false,
): boolean {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (clean !== "/") return false;
  if (hasStoredStudent) return false;
  const { session, code } = readStudentStorage();
  if (session || code) return false;
  try {
    const cleanHash = hash.replace(/^#\/?/, "").trim();
    if (cleanHash.length > 0) return false;
    const sp = new URLSearchParams(search);
    for (const [key] of sp.entries()) {
      if (!PASSIVE_GUEST_QUERY_KEY_RE.test(key)) return false;
    }
  } catch {
    return false;
  }
  return true;
}

function BootstrapRouter() {
  const [loc, setLoc] = useState(() => ({
    pathname: window.location.pathname,
    search: window.location.search,
    hash: window.location.hash,
  }));
  const [elevatedToFullApp, setElevatedToFullApp] = useState(false);

  const syncLoc = useCallback(() => {
    setLoc({
      pathname: window.location.pathname,
      search: window.location.search,
      hash: window.location.hash,
    });
  }, []);

  useEffect(() => {
    window.addEventListener("popstate", syncLoc);
    return () => window.removeEventListener("popstate", syncLoc);
  }, [syncLoc]);

  const navigateSpa = useCallback(
    (nextPath: string) => {
      try {
        window.history.pushState({}, "", nextPath);
        window.dispatchEvent(new PopStateEvent("popstate"));
        const root = document.querySelector<HTMLElement>("[data-generated-space-root]");
        if (root) root.scrollTo({ top: 0 });
        window.scrollTo({ top: 0 });
      } catch {
        window.location.assign(nextPath);
      }
      syncLoc();
    },
    [syncLoc],
  );

  const elevateToFullApp = useCallback(
    (nextPath?: string) => {
      if (nextPath) {
        try {
          window.history.pushState({}, "", nextPath);
          const root = document.querySelector<HTMLElement>("[data-generated-space-root]");
          if (root) root.scrollTo({ top: 0 });
          window.scrollTo({ top: 0 });
        } catch {
          window.location.assign(nextPath);
          return;
        }
        syncLoc();
      }
      setElevatedToFullApp(true);
    },
    [syncLoc],
  );

  const cleanPath = loc.pathname.replace(/\/+$/, "") || "/";

  if (!elevatedToFullApp && cleanPath === "/bang-gia") {
    const { session, code } = readStudentStorage();
    return (
      <div className="app-shell">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <Suspense fallback={<div className="loading full">Đang tải bảng giá dịch vụ…</div>}>
          <PublicPricingPageLazy
            studentSession={session}
            studentCode={code}
            onStudentSession={(tok) => {
              try {
                window.localStorage.setItem("ht-student-session", tok);
              } catch {}
              elevateToFullApp("/hoc/hom-nay");
            }}
            onNavigate={(nextPath) => {
              const targetClean = nextPath.split("?")[0]?.split("#")[0]?.replace(/\/+$/, "") || "/";
              if (targetClean === "/bang-gia" || parseBootstrapLegalPolicySlug(targetClean) || nextPath === "/") {
                navigateSpa(nextPath);
              } else {
                elevateToFullApp(nextPath);
              }
            }}
          />
        </Suspense>
      </div>
    );
  }

  const legalSlug = !elevatedToFullApp ? parseBootstrapLegalPolicySlug(cleanPath) : null;
  if (legalSlug) {
    return (
      <div className="app-shell">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <Suspense fallback={<div className="loading full">Đang tải trang chính sách…</div>}>
          <LegalPolicyOverrideLazy
            slug={legalSlug}
            onNavigate={(nextPath) => {
              const targetClean = nextPath.split("?")[0]?.split("#")[0]?.replace(/\/+$/, "") || "/";
              if (targetClean === "/bang-gia" || parseBootstrapLegalPolicySlug(targetClean) || nextPath === "/") {
                navigateSpa(nextPath);
              } else {
                elevateToFullApp(nextPath);
              }
            }}
            FallbackComponent={LegalPolicyPageLazy}
          />
        </Suspense>
      </div>
    );
  }

  if (!elevatedToFullApp && isPureGuestHomeUrl(loc.pathname, loc.search, loc.hash)) {
    return (
      <Suspense fallback={<div className="loading full">Đang mở trang chủ…</div>}>
        <PublicFastLandingLazy
          onNavigate={navigateSpa}
          onElevateToFullApp={elevateToFullApp}
        />
      </Suspense>
    );
  }

  return (
    <RootErrorBoundaryV5>
      <Suspense fallback={<div className="loading full">Đang tải…</div>}>
        <FullAppLazy />
      </Suspense>
    </RootErrorBoundaryV5>
  );
}

class RootErrorBoundaryV5 extends Component<{ children: ReactNode }, { err: Error | null }> {
  override state: { err: Error | null } = { err: null };
  static getDerivedStateFromError(err: Error) {
    return { err };
  }
  override componentDidCatch(err: Error, info: ErrorInfo) {
    try {
      console.error("[RootErrorBoundaryV5]", err, info?.componentStack);
    } catch {}
  }
  override render(): ReactNode {
    if (this.state.err) {
      return (
        <div style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, background: "var(--bg, #f7f7f4)" }}>
          <div style={{ maxWidth: 520, width: "100%", padding: 22, borderRadius: 16, background: "#fff", border: "1.5px solid #cbd5e1", display: "grid", gap: 12 }}>
            <strong style={{ fontSize: 17, color: "#0f172a" }}>Hệ thống vừa cập nhật giao diện học tập</strong>
            <span style={{ fontSize: 14, color: "#475569", lineHeight: 1.55 }}>
              Vui lòng bấm tải lại hoặc quay về trang chủ để tiếp tục phiên học ngay lập tức.
            </span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              <button type="button" className="primary" onClick={() => window.location.reload()}>
                🔄 Tải lại ngay
              </button>
              <button type="button" className="secondary" onClick={() => window.location.assign("/hoc/tren-lop")}>
                ← Về Sảnh Trên lớp
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const rootEl = typeof document !== "undefined" ? document.querySelector<HTMLElement>("[data-generated-space-root]") : null;
if (typeof document !== "undefined" && !rootEl) {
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

if (rootEl) createRoot(rootEl).render(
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
          <BootstrapRouter />
        </ToastProvider>
      </div>
    </QueryClientProvider>
  </StrictMode>,
);

installCrossPlatformKeyboardViewportGuard();
