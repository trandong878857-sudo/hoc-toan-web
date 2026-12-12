// Gợi ý cài app lên màn hình chính (PWA giai đoạn 1) — một thẻ nhỏ ở mặt
// tiền. Logic hiện/ẩn tách thành hàm thuần getPwaHintState để test được.
// iOS không có hộp thoại mời cài tự động nên phải hướng dẫn tay (Chia sẻ
// → Thêm vào màn hình chính); Android/Chrome có beforeinstallprompt thì
// hiện nút "Cài đặt app" gọi prompt().
import { useEffect, useState } from "react";
import { isNativeApp } from "./nativeApp";

export const PWA_HINT_DISMISSED_KEY = "ht-pwa-hint-dismissed";

export type PwaHintEnv = {
  // Đang chạy ở chế độ app đã cài (display-mode: standalone hoặc iOS standalone).
  isStandalone: boolean;
  // Đã bấm đóng trước đó (localStorage ht-pwa-hint-dismissed).
  dismissed: boolean;
  // iPhone/iPad — không có beforeinstallprompt, phải hướng dẫn tay.
  isIOS: boolean;
  // Trình duyệt đã bắn beforeinstallprompt (Chrome/Android).
  hasInstallPrompt: boolean;
};

export type PwaHintState = "hidden" | "ios" | "install" | "generic";

export function getPwaHintState(env: PwaHintEnv): PwaHintState {
  if (env.isStandalone || env.dismissed) return "hidden";
  if (env.hasInstallPrompt) return "install";
  if (env.isIOS) return "ios";
  return "generic";
}

function detectIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  if (/iphone|ipad|ipod/i.test(navigator.userAgent)) return true;
  // iPadOS 13+ báo userAgent như Mac — nhận qua màn hình cảm ứng.
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}

function detectStandalone(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia("(display-mode: standalone)").matches) return true;
  return (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

// Sự kiện cài đặt của trình duyệt (không có trong lib.dom của TS nên định
// nghĩa tay): prompt() mở hộp thoại cài của hệ thống.
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};

export default function PwaInstallHint() {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(PWA_HINT_DISMISSED_KEY) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const onPrompt = (event: Event) => {
      // Giữ sự kiện lại để hiện nút "Cài đặt app" khi người dùng bấm.
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  const state = getPwaHintState({
    isStandalone: detectStandalone(),
    dismissed,
    isIOS: detectIOS(),
    hasInstallPrompt: promptEvent !== null,
  });
  // Đang ở trong app native (Capacitor) thì không gợi ý "cài app" nữa.
  if (state === "hidden" || isNativeApp()) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(PWA_HINT_DISMISSED_KEY, "1");
    } catch {
      /* Trình duyệt chặn lưu trữ: chỉ ẩn trong phiên này. */
    }
    setDismissed(true);
  };

  const install = async () => {
    if (!promptEvent) return;
    try {
      await promptEvent.prompt();
    } catch {
      /* Người dùng đóng hộp thoại hoặc trình duyệt chặn: giữ nguyên thẻ. */
    }
    setPromptEvent(null);
  };

  return (
    <div className="pwa-install-hint" role="region" aria-label="Cài app lên điện thoại">
      <div>
        <b>Cài app Học Toán lên điện thoại</b>
        {state === "ios" ? (
          <p>Bấm nút Chia sẻ ở dưới trình duyệt → “Thêm vào màn hình chính”.</p>
        ) : state === "install" ? (
          <p>Mở app nhanh như app thật, không cần qua cửa hàng.</p>
        ) : (
          <p>Thêm vào màn hình chính để mở app nhanh như app thật.</p>
        )}
      </div>
      {state === "install" ? (
        <button type="button" className="primary" onClick={install}>
          Cài đặt app
        </button>
      ) : null}
      <button type="button" className="pwa-install-dismiss" aria-label="Đóng gợi ý cài app" onClick={dismiss}>
        ✕
      </button>
    </div>
  );
}
