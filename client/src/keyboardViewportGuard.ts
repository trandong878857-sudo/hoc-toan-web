// Đồng bộ chiều cao khung nhìn thực (window.visualViewport) khi bàn phím ảo bật lên
// trên cả iOS (iPhone/iPad Safari, WKWebView) lẫn Android (Samsung Galaxy Tab 4, Chrome adjustResize, WebView).
// Tự động đẩy khung nhập (Tên đăng nhập, Mật khẩu, Email thanh toán, Mã kích hoạt, Tự luận 3 bước, Trả lời ngắn, Hỏi liền)
// chạy xếch lên vùng nhìn thoáng phía trên bàn phím để bàn phím KHÔNG BAO GIỜ che ô đang gõ hoặc nút xác nhận bên dưới.

let installed = false;
let baselineViewportHeight = 0;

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

function findNearestScrollableAncestor(el: HTMLElement): HTMLElement | null {
  let cur: HTMLElement | null = el.parentElement;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    const st = window.getComputedStyle(cur);
    const oy = st.overflowY;
    if ((oy === "auto" || oy === "scroll" || oy === "overlay") && cur.scrollHeight > cur.clientHeight + 8) {
      return cur;
    }
    cur = cur.parentElement;
  }
  const spaceRoot = document.querySelector<HTMLElement>("[data-generated-space-root]");
  if (spaceRoot && spaceRoot.scrollHeight > spaceRoot.clientHeight + 8) return spaceRoot;
  return (document.scrollingElement as HTMLElement | null) ?? null;
}

export function scrollFocusedInputAboveKeyboard(target?: Element | null): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const active = (target ?? document.activeElement) as HTMLElement | null;
  if (!isEditableElement(active)) return;

  const vv = window.visualViewport;
  const visibleHeight = vv ? vv.height : window.innerHeight;
  const offsetTop = vv ? vv.offsetTop : 0;
  const rect = active.getBoundingClientRect();

  // Đưa tâm ô đang gõ lên dải 34%..40% phía trên của phần màn hình còn lại (trên bàn phím),
  // chừa chỗ thấy rõ cả nhãn phía trên lẫn ô kế tiếp / nút Đăng nhập / Chốt Bước ngay bên dưới!
  const desiredCenterY = offsetTop + Math.max(88, Math.min(visibleHeight * 0.36, 210));
  const currentCenterY = rect.top + rect.height / 2;
  const safeTop = offsetTop + 56;
  const safeBottom = offsetTop + visibleHeight - 104;

  // Luôn đẩy xếch lên khi ô nằm dưới mức thoải mái hoặc bị khuất
  if (rect.bottom > safeBottom || currentCenterY > desiredCenterY + 28 || rect.top < safeTop) {
    const delta = currentCenterY - desiredCenterY;
    const scroller = findNearestScrollableAncestor(active);
    if (scroller && Math.abs(delta) > 10) {
      try {
        if (scroller === document.body || scroller === document.documentElement) {
          window.scrollBy({ top: delta, behavior: "smooth" });
        } else {
          scroller.scrollBy({ top: delta, behavior: "smooth" });
        }
        return;
      } catch {
        // fallback sang scrollIntoView
      }
    }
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
  baselineViewportHeight = Math.max(
    window.innerHeight || 0,
    window.visualViewport?.height || 0,
  );

  if (!document.getElementById("ht-v4-keyboard-viewport-style")) {
    const style = document.createElement("style");
    style.id = "ht-v4-keyboard-viewport-style";
    style.textContent = `
      :root {
        --ht-vv-height: 100dvh;
        --ht-vv-offset-top: 0px;
        --ht-kb-inset: 0px;
      }
      /* Cấp đệm cuộn rộng rãi cho MỌI container cuộn (kể cả màn Đăng nhập căn giữa, Modal VietQR và Phòng Focus Mode)
         để khung nhập luôn có khoảng trống chạy xếch lên trên bàn phím */
      @media (max-width: 960px) {
        html.ht-kb-open body,
        html.ht-input-focused body,
        html.ht-kb-open [data-generated-space-root],
        html.ht-input-focused [data-generated-space-root],
        html.ht-kb-open .student-center,
        html.ht-input-focused .student-center,
        html.ht-kb-open .lsp-shell,
        html.ht-input-focused .lsp-shell,
        html.ht-kb-open .learner-course,
        html.ht-kb-open .v4-fullscreen-focus-overlay,
        html.ht-input-focused .v4-fullscreen-focus-overlay {
          padding-bottom: calc(max(var(--ht-kb-inset, 0px), 260px) + 120px) !important;
        }
        /* Màn hình Đăng nhập / Mật khẩu (.student-gate): tự bỏ căn giữa dọc và đẩy xếch khung lên trên ngay khi chạm vào ô nhập */
        html.ht-kb-open .student-gate,
        html.ht-input-focused .student-gate {
          align-items: flex-start !important;
          justify-content: flex-start !important;
          padding-top: 14px !important;
          padding-bottom: calc(max(var(--ht-kb-inset, 0px), 280px) + 110px) !important;
        }
        html.ht-kb-open .showroom-overlay,
        html.ht-input-focused .showroom-overlay {
          align-items: flex-start !important;
          padding-top: 10px !important;
          padding-bottom: calc(max(var(--ht-kb-inset, 0px), 260px) + 80px) !important;
        }
        html.ht-kb-open .showroom-modal-body,
        html.ht-input-focused .showroom-modal-body {
          padding-bottom: 120px !important;
        }
        /* Tự giấu thanh 4 tab đáy khi bàn phím ảo đang mở trên điện thoại để không ăn mất 64px trên đỉnh bàn phím */
        html.ht-kb-open .bottom-nav {
          transform: translateY(115%) !important;
          pointer-events: none !important;
        }
      }
      html.ht-kb-open input:focus,
      html.ht-kb-open textarea:focus,
      html.ht-kb-open select:focus,
      html.ht-input-focused input:focus,
      html.ht-input-focused textarea:focus {
        scroll-margin-top: 68px;
        scroll-margin-bottom: calc(max(var(--ht-kb-inset, 0px), 260px) + 110px);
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
      @media (hover: none) and (pointer: coarse), (max-width: 768px) {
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
    const activeEditable = isEditableElement(document.activeElement);

    if (!activeEditable && vvH > baselineViewportHeight) {
      baselineViewportHeight = vvH;
    } else if (!activeEditable && winH > 0 && Math.abs(winH - vvH) < 30) {
      baselineViewportHeight = Math.max(baselineViewportHeight * 0.85, vvH);
    }

    // Hỗ trợ cả iOS Safari (winH giữ nguyên, vvH giảm) lẫn Android Chrome adjustResize (cả winH & vvH cùng giảm so với baseline!)
    const iosDiff = Math.max(0, Math.round(winH - vvH - vvTop));
    const androidResizeDiff = activeEditable ? Math.max(0, Math.round(baselineViewportHeight - vvH)) : 0;
    const kbInset = Math.max(iosDiff, androidResizeDiff > 110 ? androidResizeDiff : 0);
    const isSmallOrTouch = window.innerWidth <= 960 || window.matchMedia?.("(pointer: coarse)")?.matches;
    const kbOpen =
      kbInset > 105 ||
      (activeEditable && Boolean(isSmallOrTouch) && baselineViewportHeight > 0 && vvH < baselineViewportHeight * 0.84);

    root.style.setProperty("--ht-vv-height", `${Math.round(vvH)}px`);
    root.style.setProperty("--ht-vv-offset-top", `${Math.round(vvTop)}px`);
    root.style.setProperty("--ht-kb-inset", `${kbInset}px`);
    root.classList.toggle("ht-kb-open", kbOpen);
    root.classList.toggle("ht-input-focused", activeEditable && Boolean(isSmallOrTouch));

    if ((kbOpen || (activeEditable && isSmallOrTouch)) && activeEditable) {
      if (focusScrollTimer) window.clearTimeout(focusScrollTimer);
      focusScrollTimer = window.setTimeout(() => {
        scrollFocusedInputAboveKeyboard(document.activeElement);
      }, 55);
    }
  };

  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", syncViewport, { passive: true });
    window.visualViewport.addEventListener("scroll", syncViewport, { passive: true });
  }
  window.addEventListener("resize", syncViewport, { passive: true });
  window.addEventListener("orientationchange", () => {
    baselineViewportHeight = 0;
    window.setTimeout(() => {
      baselineViewportHeight = Math.max(window.innerHeight || 0, window.visualViewport?.height || 0);
      syncViewport();
    }, 250);
  });

  document.addEventListener(
    "focusin",
    (e) => {
      const target = e.target as Element | null;
      if (!isEditableElement(target)) return;
      syncViewport();
      if (focusScrollTimer) window.clearTimeout(focusScrollTimer);
      // Đợt 1 (80ms): đẩy khung lên ngay khi người dùng vừa chạm
      focusScrollTimer = window.setTimeout(() => {
        syncViewport();
        scrollFocusedInputAboveKeyboard(target);
      }, 85);
      // Đợt 2 (260ms) & Đợt 3 (420ms): khóa vị trí chính xác sau khi bàn phím iOS / Samsung hoàn tất hiệu ứng trượt lên
      window.setTimeout(() => {
        syncViewport();
        scrollFocusedInputAboveKeyboard(target);
      }, 260);
      window.setTimeout(() => {
        syncViewport();
        scrollFocusedInputAboveKeyboard(target);
      }, 420);
    },
    true,
  );

  document.addEventListener(
    "focusout",
    () => {
      window.setTimeout(() => {
        if (!isEditableElement(document.activeElement)) {
          root.classList.remove("ht-input-focused");
        }
        syncViewport();
      }, 130);
    },
    true,
  );

  syncViewport();
}
