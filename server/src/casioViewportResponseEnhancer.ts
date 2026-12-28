// Bổ sung CSS co khít tỷ lệ thân máy Casio 580 (375/760) & 880 (506/1059) theo chiều cao thực của iframe (100vh)
// và bật thanh cuộn luôn nổi cho chế độ Phóng to — áp dụng trực tiếp lúc trả phản hồi HTML của /casio-proxy/*
// nên có hiệu lực NGAY LẬP TỨC kể cả với tệp HTML đã lưu đệm trên ổ đĩa máy chủ.

export const CASIO_IFRAME_FIT_AND_SCROLLBAR_PATCH_ID = "ht-casio-fit-v2-fix";
export const CASIO_K4_VIEWPORT_TOUCH_PATCH_ID = "ht-casio-k4-viewport-touch-fix";

export const CASIO_IFRAME_FIT_AND_SCROLLBAR_STYLE = `<style id="${CASIO_IFRAME_FIT_AND_SCROLLBAR_PATCH_ID}">
  /* Chế độ Trọn máy (ht-mode-fit): tự động co kích thước layout theo min(chiều rộng, chiều cao thực * tỷ lệ vỏ máy)
     để hiển thị trọn vẹn 100% từ màn hình LCD tới hàng phím đáy (1 2 3 + - và 0 . x10^x Ans =) mà không bị cắt lẹm! */
  html.ht-mode-fit,
  html.ht-mode-fit body {
    height: 100% !important;
    max-height: 100% !important;
    overflow: hidden !important;
    margin: 0 !important;
    padding: 0 !important;
  }
  html.ht-mode-fit .app-shell,
  html.ht-mode-fit main.app-shell,
  html.ht-mode-fit #device-stage,
  html.ht-mode-fit .device-stage {
    position: relative !important;
    inset: auto !important;
    width: 100% !important;
    height: 100% !important;
    min-height: 0 !important;
    max-height: 100% !important;
    padding: 4px 6px !important;
    box-sizing: border-box !important;
    display: flex !important;
    align-items: flex-start !important;
    justify-content: center !important;
    overflow: hidden !important;
    transform-origin: top center !important;
  }
  html.ht-mode-fit .calculator {
    width: min(100%, 400px, calc((100vh - 12px) * 375 / 760)) !important;
    height: auto !important;
    max-height: calc(100vh - 12px) !important;
    aspect-ratio: 375 / 760 !important;
    transform-origin: top center !important;
    margin: 0 auto !important;
  }
  html.ht-mode-fit .device {
    width: min(100%, 380px, calc((100vh - 12px) * 506 / 1059)) !important;
    height: auto !important;
    max-height: calc(100vh - 12px) !important;
    aspect-ratio: 506 / 1059 !important;
    transform-origin: top center !important;
    margin: 0 auto !important;
  }
  .calculator,
  .device,
  #device,
  #device-stage,
  .device-stage {
    transform-origin: top center !important;
  }
  .calculator .key::after,
  .device .key::after {
    content: none !important;
    pointer-events: none !important;
  }

  /* Chế độ Phóng to (ht-mode-scroll): luôn hiển thị rõ thanh cuộn dọc ngay cạnh thân máy */
  html.ht-mode-scroll,
  html.ht-mode-scroll body {
    scrollbar-width: auto !important;
    scrollbar-color: rgba(71, 85, 105, 0.72) rgba(148, 163, 184, 0.22);
  }
  html.ht-mode-scroll::-webkit-scrollbar,
  html.ht-mode-scroll body::-webkit-scrollbar {
    display: block !important;
    width: 12px !important;
  }
  html.ht-mode-scroll::-webkit-scrollbar-track,
  html.ht-mode-scroll body::-webkit-scrollbar-track {
    background: rgba(148, 163, 184, 0.22) !important;
  }
  html.ht-mode-scroll::-webkit-scrollbar-thumb,
  html.ht-mode-scroll body::-webkit-scrollbar-thumb {
    background-color: rgba(71, 85, 105, 0.7) !important;
    border-radius: 999px !important;
    border: 2px solid transparent !important;
    background-clip: content-box !important;
  }
  html.ht-mode-scroll::-webkit-scrollbar-thumb:hover,
  html.ht-mode-scroll body::-webkit-scrollbar-thumb:hover {
    background-color: #0b6b4f !important;
    border: 2px solid transparent !important;
    background-clip: content-box !important;
  }
</style>`;

export const CASIO_K4_VIEWPORT_TOUCH_SCRIPT = `<script id="${CASIO_K4_VIEWPORT_TOUCH_PATCH_ID}">
(function () {
  if (window.__htCasioK4ViewportTouchFix) return;
  window.__htCasioK4ViewportTouchFix = true;

  var MIN_READY_WIDTH = 240;
  var DEBOUNCE_MS = 35;
  var dispatchingResize = false;
  var lastViewportReady = false;
  var lastViewMode = 'fit';
  var lastZoom = 1;

  function getContainerWidth() {
    var docW = (document.documentElement && document.documentElement.clientWidth) || 0;
    var bodyW = (document.body && document.body.clientWidth) || 0;
    var winW = window.innerWidth || 0;
    return Math.max(docW, bodyW, winW);
  }

  function getCalculatorRoot() {
    return (
      document.querySelector('.calculator') ||
      document.querySelector('#device') ||
      document.querySelector('.device') ||
      document.querySelector('#device-stage')
    );
  }

  function lockTopCenterOrigin() {
    var nodes = document.querySelectorAll('.calculator, .device, #device, #device-stage, .device-stage');
    for (var i = 0; i < nodes.length; i++) {
      nodes[i].style.transformOrigin = 'top center';
    }
  }

  function runReadyLayout(mode, zoom, forceResize) {
    if (mode === 'fit' || mode === 'scroll') lastViewMode = mode;
    if (typeof zoom === 'number' && isFinite(zoom)) {
      lastZoom = Math.max(0.75, Math.min(1.5, zoom));
    }
    var vw = getContainerWidth();
    if (vw < MIN_READY_WIDTH) {
      lastViewportReady = false;
      return false;
    }
    lastViewportReady = true;
    document.documentElement.style.setProperty('--hg-zoom', String(lastZoom));
    document.documentElement.classList.toggle('ht-mode-fit', lastViewMode === 'fit');
    document.documentElement.classList.toggle('ht-mode-scroll', lastViewMode === 'scroll');
    lockTopCenterOrigin();

    var target = getCalculatorRoot();
    if (target) {
      target.style.transformOrigin = 'top center';
      if (lastViewMode === 'fit') {
        target.style.transform = '';
        var rect = target.getBoundingClientRect();
        var availW = Math.max(MIN_READY_WIDTH - 8, vw - 8);
        var availH = Math.max(220, (window.innerHeight || document.documentElement.clientHeight || 560) - 8);
        if (rect.width > 0 && rect.height > 0 && (rect.height > availH || rect.width > availW)) {
          var s = Math.min(availW / rect.width, availH / rect.height, 1);
          if (s < 0.995 && s > 0.2) {
            target.style.transform = 'scale(' + s.toFixed(4) + ')';
            target.style.transformOrigin = 'top center';
          }
        }
      } else {
        target.style.transform = '';
      }
    }

    if (forceResize && !dispatchingResize) {
      dispatchingResize = true;
      try {
        window.dispatchEvent(new Event('resize'));
      } catch (e) {}
      setTimeout(function () { dispatchingResize = false; }, 16);
    }
    return true;
  }

  function scheduleLayout(mode, zoom, forceResize) {
    var raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : function (fn) { return setTimeout(fn, 16); };
    raf(function () {
      runReadyLayout(mode, zoom, forceResize);
    });
  }

  // Giám sát kích thước thật qua ResizeObserver: chỉ khởi chạy tính toán khung khi clientWidth >= 240px
  if (typeof ResizeObserver === 'function' && document.documentElement) {
    try {
      var ro = new ResizeObserver(function () {
        if (dispatchingResize) return;
        var vw = getContainerWidth();
        if (vw < MIN_READY_WIDTH) {
          lastViewportReady = false;
          return;
        }
        var becameReady = !lastViewportReady;
        scheduleLayout(lastViewMode, lastZoom, becameReady);
      });
      ro.observe(document.documentElement);
      if (document.body) ro.observe(document.body);
    } catch (e) {}
  }

  window.addEventListener('message', function (ev) {
    var d = ev && ev.data;
    if (!d || typeof d !== 'object') return;
    if (d.hocgihocdi === 'setViewMode' || d.hocgihocdi === 'forceResize') {
      var nextMode = d.mode === 'scroll' ? 'scroll' : (d.mode === 'fit' ? 'fit' : lastViewMode);
      var nextZoom = typeof d.zoom === 'number' ? d.zoom : (typeof d.scrollZoom === 'number' ? d.scrollZoom : lastZoom);
      scheduleLayout(nextMode, nextZoom, true);
    } else if (d.bitex === 'ht-view') {
      if (d.mode === 'fit') scheduleLayout('fit', 1, true);
      else if (d.mode === '115') scheduleLayout('scroll', 1.15, true);
      else scheduleLayout('scroll', 1, true);
    }
  });

  // Kích hoạt phím + rung Haptics ngay tại pointerdown (khử dội 35ms, không chờ click trễ 300ms)
  var lastKeyFireAt = -1e9;
  var lastFiredKey = null;
  var lastPdSuppressUntil = -1e9;
  var dispatchingOurClick = false;

  function notifyHapticKey(keyEl) {
    try {
      if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
        var keyId = (keyEl && (keyEl.getAttribute('data-key') || keyEl.id || keyEl.textContent || '')).trim().slice(0, 24);
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'CASIO_KEY', key: keyId }));
      }
    } catch (e) {}
  }

  window.addEventListener('pointerdown', function (e) {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    if (document.documentElement.classList.contains('ht-mode-scroll')) return;
    var key = e.target && e.target.closest ? e.target.closest('.key:not(.key-locked), button[data-key]:not(.key-locked)') : null;
    if (!key) return;
    var now = performance.now();
    if (now - lastKeyFireAt < DEBOUNCE_MS) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    lastKeyFireAt = now;
    lastFiredKey = key;
    lastPdSuppressUntil = now + 420;
    key.classList.add('touch-pressed');
    setTimeout(function () { key.classList.remove('touch-pressed'); }, 110);
    e.preventDefault();
    e.stopImmediatePropagation();
    notifyHapticKey(key);
    dispatchingOurClick = true;
    try {
      key.click();
    } finally {
      dispatchingOurClick = false;
    }
  }, { capture: true, passive: false });

  window.addEventListener('pointerup', function (e) {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    if (performance.now() <= lastPdSuppressUntil && !document.documentElement.classList.contains('ht-mode-scroll')) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, { capture: true, passive: false });

  window.addEventListener('click', function (e) {
    if (dispatchingOurClick) return;
    var now = performance.now();
    if (now <= lastPdSuppressUntil && e.isTrusted) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (!e.isTrusted && lastFiredKey && (now - lastKeyFireAt) < DEBOUNCE_MS) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      scheduleLayout(lastViewMode, lastZoom, true);
    });
  } else {
    scheduleLayout(lastViewMode, lastZoom, true);
  }
})();
</script>`;

function appendBeforeBodyClose(html: string, snippet: string): string {
  const closeBodyIdx = html.lastIndexOf("</body>");
  if (closeBodyIdx !== -1) {
    return `${html.slice(0, closeBodyIdx)}\n${snippet}\n${html.slice(closeBodyIdx)}`;
  }
  return `${html}\n${snippet}\n`;
}

function insertEarlyScript(html: string, snippet: string): string {
  const closeHeadIdx = html.toLowerCase().indexOf("</head>");
  if (closeHeadIdx !== -1) {
    return `${html.slice(0, closeHeadIdx)}\n${snippet}\n${html.slice(closeHeadIdx)}`;
  }
  const firstScriptIdx = html.toLowerCase().indexOf("<script");
  if (firstScriptIdx !== -1) {
    return `${html.slice(0, firstScriptIdx)}${snippet}\n${html.slice(firstScriptIdx)}`;
  }
  return appendBeforeBodyClose(html, snippet);
}

export function injectCasioFitAndScrollbarHtml(html: string): string {
  if (!html) return html;
  let out = html;
  if (!out.includes(CASIO_IFRAME_FIT_AND_SCROLLBAR_PATCH_ID)) {
    out = appendBeforeBodyClose(out, CASIO_IFRAME_FIT_AND_SCROLLBAR_STYLE);
  }
  if (!out.includes(CASIO_K4_VIEWPORT_TOUCH_PATCH_ID)) {
    out = insertEarlyScript(out, CASIO_K4_VIEWPORT_TOUCH_SCRIPT);
  }
  return out;
}

export async function enhanceCasioProxyHtmlResponse(res: Response): Promise<Response> {
  const ct = (res.headers.get("content-type") ?? "").toLowerCase();
  if (!ct.includes("text/html")) {
    return res;
  }
  const originalHtml = await res.text();
  const patchedHtml = injectCasioFitAndScrollbarHtml(originalHtml);
  const headers = new Headers(res.headers);
  headers.delete("content-length");
  headers.set("cache-control", "no-cache");
  return new Response(patchedHtml, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}
