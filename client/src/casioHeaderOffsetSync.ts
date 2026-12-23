// Tự động đo chiều cao thực tế của thanh .public-header (ở mọi mức phóng đại 100%-150% của Windows)
// để ghim khung Máy tính Casio ngay sát bên dưới Header mà không bao giờ bị che khuất thanh chọn máy
// hay bị tràn các phím số 1-2-3-0-= xuống dưới đáy màn hình.

function installCasioHeaderOffsetSync(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const win = window as unknown as { __htCasioHeaderSyncInstalled?: boolean };
  if (win.__htCasioHeaderSyncInstalled) return;
  win.__htCasioHeaderSyncInstalled = true;

  let headerObserver: ResizeObserver | null = null;
  let observedHeader: Element | null = null;

  const updateOffset = () => {
    const header = document.querySelector(".public-header");
    if (header instanceof HTMLElement) {
      const style = window.getComputedStyle(header);
      const isStickyOrFixed = style.position === "sticky" || style.position === "fixed";
      const h = isStickyOrFixed ? Math.ceil(header.getBoundingClientRect().height) : 0;
      const offsetPx = Math.max(12, h + 8);
      document.documentElement.style.setProperty("--casio-sticky-top", `${offsetPx}px`);
      if (observedHeader !== header && typeof ResizeObserver !== "undefined") {
        headerObserver?.disconnect();
        headerObserver = new ResizeObserver(() => updateOffset());
        headerObserver.observe(header);
        observedHeader = header;
      }
    } else {
      document.documentElement.style.setProperty("--casio-sticky-top", "16px");
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", updateOffset, { once: true });
  } else {
    updateOffset();
  }

  window.addEventListener("resize", updateOffset, { passive: true });

  if (typeof MutationObserver !== "undefined") {
    const mo = new MutationObserver(() => {
      const cur = document.querySelector(".public-header");
      if (cur !== observedHeader) updateOffset();
    });
    const startObserve = () => {
      if (document.body) {
        mo.observe(document.body, { childList: true, subtree: true });
      }
    };
    if (document.body) startObserve();
    else document.addEventListener("DOMContentLoaded", startObserve, { once: true });
  }
}

installCasioHeaderOffsetSync();
export {};
