// Đồng bộ chiều cao khung nhìn thực (window.visualViewport) khi bàn phím ảo bật lên
// trên Android (Samsung Galaxy Tab 4, Chrome, WebView, Capacitor) và iOS (iPhone/iPad Safari, WKWebView).
// Tự động đẩy vùng cuộn lên trên mép bàn phím, cuộn ô đang nhập vào giữa vùng nhìn thấy,
// và chặn tự động phóng to màn hình trên iOS (font-size >= 16px).

let installed = false;

function isEditableElement(el: Element | null): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const type = ((el as HTMLInputElement).type || "text").toLowerCase();
    return !["button", "checkbox", "radio", "submit", "reset", "file", "hidden", "range", "color"].includes(type);
  }
  return el.isContentEditable;
}

export function scrollFocusedInputAboveKeyboard(target?: Element | null): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const active = target ?? document.activeElement;
  if (!isEditableElement(active)) return;

  const vv = window.visualViewport;
  const visibleHeight = vv ? vv.height : window.innerHeight;
  const offsetTop = vv ? vv.offsetTop : 0;
  const rect = active.getBoundingClientRect();

  // Giữ khoảng hở an toàn phía trên (thanh 48px) và phía dưới (thanh gợi ý bàn phím Android/iOS QuickType)
  const safeTop = offsetTop + 60;
  const safeBottom = offsetTop + visibleHeight - 76;

  if (rect.bottom > safeBottom || rect.top < safeTop) {
    try {
      active.scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" });
    } catch {
      active.scrollIntoView();
    }
  }
}

export function installCrossPlatformKeyboardViewportGuard(): void {
  if (installed || typeof window === "undefined" || typeof document === "undefined") return;
  installed = true;

  const root = document.documentElement;

  // Tiêm CSS chuẩn đa nền tảng Android + iOS:
  // 1) 100dvh + đệm đáy động theo --ht-kb-inset để form không bao giờ bị bàn phím che
  // 2) Chữ >= 16px trên thiết bị cảm ứng để iOS không tự zoom lệch khung
  // 3) Thanh neo nổi (Floating Input Dock) bám sát mép trên bàn phím
  if (!document.getElementById("ht-v4-keyboard-viewport-style")) {
    const style = document.createElement("style");
    style.id = "ht-v4-keyboard-viewport-style";
    style.textContent = `
      :root {
        --ht-vv-height: 100dvh;
        --ht-vv-offset-top: 0px;
        --ht-kb-inset: 0px;
      }
      html.ht-kb-open body {
        padding-bottom: calc(var(--ht-kb-inset, 0px) + 72px) !important;
      }
      html.ht-kb-open .lsp-shell,
      html.ht-kb-open .learner-course,
      html.ht-kb-open .data-panel,
      html.ht-kb-open [role="dialog"] {
        padding-bottom: calc(var(--ht-kb-inset, 0px) + 64px);
      }
      html.ht-kb-open input:focus,
      html.ht-kb-open textarea:focus,
      html.ht-kb-open select:focus {
        scroll-margin-top: 72px;
        scroll-margin-bottom: calc(var(--ht-kb-inset, 0px) + 96px);
      }
      .ht-floating-kb-dock {
        position: fixed;
        left: 0;
        right: 0;
        bottom: var(--ht-kb-inset, 0px);
        z-index: 1250;
        display: none;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 8px 14px;
        background: rgba(255, 255, 255, 0.97);
        border-top: 1.5px solid #0b6b4f;
        box-shadow: 0 -6px 20px rgba(15, 23, 42, 0.12);
      }
      html.ht-kb-open .ht-floating-kb-dock.is-enabled {
        display: flex;
      }
      @media (hover: none) and (pointer: coarse) {
        input, textarea, select, .sa-input, .lsp-short-input {
          font-size: 16px !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  let focusScrollTimer = 0;

  const syncViewport = () => {
    const vv = window.visualViewport;
    const winH = window.innerHeight || document.documentElement.clientHeight || 0;
    const vvH = vv ? vv.height : winH;
    const vvTop = vv ? vv.offsetTop : 0;
    const kbInset = Math.max(0, Math.round(winH - vvH - vvTop));
    const kbOpen = kbInset > 110 || (isEditableElement(document.activeElement) && winH > 0 && vvH < winH * 0.82);

    root.style.setProperty("--ht-vv-height", `${Math.round(vvH)}px`);
    root.style.setProperty("--ht-vv-offset-top", `${Math.round(vvTop)}px`);
    root.style.setProperty("--ht-kb-inset", `${kbInset}px`);
    root.classList.toggle("ht-kb-open", kbOpen);

    if (kbOpen && isEditableElement(document.activeElement)) {
      if (focusScrollTimer) window.clearTimeout(focusScrollTimer);
      focusScrollTimer = window.setTimeout(() => {
        scrollFocusedInputAboveKeyboard(document.activeElement);
      }, 60);
    }
  };

  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", syncViewport, { passive: true });
    window.visualViewport.addEventListener("scroll", syncViewport, { passive: true });
  }
  window.addEventListener("resize", syncViewport, { passive: true });

  document.addEventListener(
    "focusin",
    (e) => {
      const target = e.target as Element | null;
      if (!isEditableElement(target)) return;
      syncViewport();
      if (focusScrollTimer) window.clearTimeout(focusScrollTimer);
      focusScrollTimer = window.setTimeout(() => {
        syncViewport();
        scrollFocusedInputAboveKeyboard(target);
      }, 140);
      // Đợt 2 sau khi bàn phím Android / iOS hoàn tất hiệu ứng trượt (320ms)
      window.setTimeout(() => {
        syncViewport();
        scrollFocusedInputAboveKeyboard(target);
      }, 330);
    },
    true,
  );

  document.addEventListener(
    "focusout",
    () => {
      window.setTimeout(syncViewport, 120);
    },
    true,
  );

  syncViewport();
}
