// Bổ sung CSS co khít tỷ lệ thân máy Casio 580 (375/760) & 880 (506/1059) theo chiều cao thực của iframe (100vh)
// và bật thanh cuộn luôn nổi cho chế độ Phóng to — áp dụng trực tiếp lúc trả phản hồi HTML của /casio-proxy/*
// nên có hiệu lực NGAY LẬP TỨC kể cả với tệp HTML đã lưu đệm trên ổ đĩa máy chủ.

export const CASIO_IFRAME_FIT_AND_SCROLLBAR_PATCH_ID = "ht-casio-fit-v2-fix";
export const CASIO_K4_VIEWPORT_TOUCH_PATCH_ID = "ht-casio-k4-viewport-touch-fix";

export const CASIO_IFRAME_FIT_AND_SCROLLBAR_STYLE = `<style id="${CASIO_IFRAME_FIT_AND_SCROLLBAR_PATCH_ID}">
  /* Chế độ Trọn máy (ht-mode-fit): GIỮ NGUYÊN width thiết kế gốc (375px cho 580, 506px cho 880)
     để không bao giờ bóp vỡ lưới phím bên trong, sau đó co đều bằng transform: scale(s) từ top center (KHÔNG dùng CSS zoom). */
  html.ht-mode-fit,
  html.ht-mode-fit body {
    width: 100% !important;
    max-width: 100% !important;
    height: 100% !important;
    max-height: 100% !important;
    overflow: hidden !important;
    margin: 0 !important;
    padding: 0 !important;
  }
  html.ht-mode-fit body {
    display: flex !important;
    align-items: flex-start !important;
    justify-content: center !important;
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
    padding: 4px 4px !important;
    box-sizing: border-box !important;
    display: flex !important;
    align-items: flex-start !important;
    justify-content: center !important;
    overflow: hidden !important;
    transform-origin: top center !important;
  }
  html.ht-mode-fit .calculator {
    width: 375px !important;
    min-width: 375px !important;
    max-width: none !important;
    height: auto !important;
    max-height: none !important;
    flex-shrink: 0 !important;
    transform-origin: top center !important;
    margin: 0 !important;
  }
  html.ht-mode-fit .device {
    width: 506px !important;
    min-width: 506px !important;
    max-width: none !important;
    height: auto !important;
    max-height: none !important;
    flex-shrink: 0 !important;
    transform-origin: top center !important;
    margin: 0 !important;
  }
  .calculator,
  .device,
  #device,
  #device-stage,
  .device-stage {
    transform-origin: top center !important;
  }
  /* Vô hiệu hóa hoàn toàn ::after cũ nếu bản HTML đệm cũ từng chứa padding âm đè phím kế bên */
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
  var DUP_CLICK_MS = 45;
  var GAP_RADIUS_PX = 5;
  var dispatchingResize = false;
  var lastViewportReady = false;
  var lastViewMode = 'fit';
  var lastZoom = 1;

  function getContainerWidth() {
    var docW = (document.documentElement && document.documentElement.clientWidth) || 0;
    var winW = window.innerWidth || 0;
    if (docW > 0 && winW > 0) return Math.min(docW, winW);
    return docW || winW || 0;
  }

  function getCalculatorRoot() {
    return (
      document.querySelector('.calculator[role="region"]') ||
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
        var is880 = target.classList.contains('device') || target.id === 'device';
        var natW = target.offsetWidth || (is880 ? 506 : 375);
        var natH = target.offsetHeight || (is880 ? 1059 : 760);
        var availW = Math.max(220, vw - 8);
        var availH = Math.max(220, (window.innerHeight || document.documentElement.clientHeight || 560) - 8);
        if (natW > 0 && natH > 0) {
          var s = Math.min(availW / natW, availH / natH, 1);
          if (s < 0.999 && s > 0.2) {
            target.style.transform = 'scale(' + s.toFixed(4) + ')';
          } else {
            target.style.transform = '';
          }
          target.style.transformOrigin = 'top center';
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

  // Giám sát kích thước thật qua ResizeObserver: chỉ khởi chạy khi clientWidth >= 240px và giữ scale khớp khung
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

  // --- Máy trạng thái cảm ứng thống nhất V4 (Chặn tuyệt đối nhảy 2 số 9 -> 99 trên Galaxy Tab 4 / Android WebView & iOS, giữ đủ 99 khi bấm 2 lần thật) ---
  (function installHtCasioTouchFixV2() {
    if (window.__htCasioTouchFixV2) return;
    window.__htCasioTouchFixV2 = true;

    var DEBOUNCE_MS = 35;
    var DUP_CLICK_MS = 45;
    var GAP_RADIUS_PX = 5;
    var GHOST_CLICK_WINDOW_MS = 950;
    var KEY_SELECTOR = '.key:not(.key-locked), button[data-key]:not(.key-locked), button[data-digit]:not(.key-locked), button[data-action]:not(.key-locked)';

    var activePointers = new Set();
    var press = null; // { id, key, startX, startY, scrolled, firedOnDown }
    var lastTouchAt = -1e9;
    var lastSyntheticDispatchAt = -1e9;
    var lastSyntheticKey = null;
    var lastDesktopClickAt = -1e9;
    var lastDesktopClickKey = null;
    var lastHapticAt = -1e9;
    var dispatchingProxyClick = false;

    function notifyRnHaptic(keyEl) {
      var now = performance.now();
      if (now - lastHapticAt < DEBOUNCE_MS) return;
      lastHapticAt = now;
      try {
        if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
          var label = (keyEl && (keyEl.getAttribute('data-key') || keyEl.getAttribute('data-digit') || keyEl.getAttribute('data-action') || keyEl.id || keyEl.textContent || '')).trim().slice(0, 24);
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'CASIO_KEY', key: label }));
        }
      } catch (err) {}
    }

    function getKeypadEl() {
      return document.getElementById('keypad') || document.querySelector('.keypad');
    }

    function isDialogOpen() {
      return Boolean(document.querySelector('dialog[open]'));
    }

    function isScrollMode() {
      return document.documentElement && document.documentElement.classList && document.documentElement.classList.contains('ht-mode-scroll');
    }

    function findNearestGapKey(clientX, clientY) {
      var keypad = getKeypadEl();
      if (!keypad || isDialogOpen()) return null;
      var keys = keypad.querySelectorAll('.key:not(.key-locked)');
      var bestKey = null;
      var bestDist = GAP_RADIUS_PX + 0.001;
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        var r = k.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
          return k;
        }
        // Đón thêm nhãn phụ phía trên phím hàm mỏng (sin^-1 / ln / tan^-1) tối đa 38% chiều cao hoặc 5px khe mà không lấn phím hàng trên
        var padTop = Math.min(8, Math.max(GAP_RADIUS_PX, r.height * 0.36));
        var dx = Math.max(r.left - clientX, 0, clientX - r.right);
        var dy = clientY < r.top ? (r.top - clientY <= padTop ? (r.top - clientY) * 0.55 : r.top - clientY) : Math.max(0, clientY - r.bottom);
        var dist = Math.hypot(dx, dy);
        if (dist <= GAP_RADIUS_PX && dist < bestDist) {
          bestDist = dist;
          bestKey = k;
        }
      }
      return bestKey;
    }

    function resolveKeypadKey(clientX, clientY, target) {
      if (isDialogOpen()) return null;
      var direct = target && target.closest ? target.closest(KEY_SELECTOR) : null;
      if (direct) return direct;
      var keypad = getKeypadEl();
      if (keypad && target && keypad.contains && keypad.contains(target)) {
        return findNearestGapKey(clientX, clientY);
      }
      return findNearestGapKey(clientX, clientY);
    }

    function staysWithinSlop(p, clientX, clientY) {
      var r = p.key.getBoundingClientRect();
      var slop = Math.max(14, Math.min(22, r.height * 0.55));
      return (
        clientX >= r.left - slop &&
        clientX <= r.right + slop &&
        clientY >= r.top - slop - 4 &&
        clientY <= r.bottom + slop
      );
    }

    function clearPress() {
      if (press && press.key && press.key.classList) {
        press.key.classList.remove('touch-pressed');
      }
      press = null;
    }

    function resetAll() {
      clearPress();
      activePointers.clear();
    }

    window.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      var now = performance.now();
      lastTouchAt = now;
      activePointers.add(e.pointerId);
      if (activePointers.size > 1) {
        clearPress();
        return;
      }
      var key = resolveKeypadKey(e.clientX, e.clientY, e.target);
      if (!key) return;

      var scrollMode = isScrollMode();
      if (!scrollMode) {
        e.preventDefault();
      }
      // Chặn sự kiện pointerdown lan xuống gây kích hoạt kép với click tổng hợp bên dưới
      e.stopImmediatePropagation();

      var firedOnDown = false;
      if (!scrollMode) {
        if (now - lastSyntheticDispatchAt < DEBOUNCE_MS) {
          return;
        }
        lastSyntheticDispatchAt = now;
        lastSyntheticKey = key;
        firedOnDown = true;
        notifyRnHaptic(key);
        dispatchingProxyClick = true;
        try {
          key.click();
        } finally {
          dispatchingProxyClick = false;
        }
      }

      press = {
        id: e.pointerId,
        key: key,
        startX: e.clientX,
        startY: e.clientY,
        scrolled: false,
        firedOnDown: firedOnDown
      };
      if (key.classList) key.classList.add('touch-pressed');
    }, { capture: true, passive: false });

    window.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      if (!press || press.id !== e.pointerId) return;
      lastTouchAt = performance.now();

      if (isScrollMode() && Math.abs(e.clientY - press.startY) > 11) {
        press.scrolled = true;
        clearPress();
        return;
      }
      if (!staysWithinSlop(press, e.clientX, e.clientY)) {
        clearPress();
      }
      e.stopImmediatePropagation();
    }, { capture: true, passive: false });

    window.addEventListener('pointerup', function (e) {
      activePointers.delete(e.pointerId);
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      var now = performance.now();
      lastTouchAt = now;

      if (!press || press.id !== e.pointerId) return;
      var p = press;
      var accept = !p.firedOnDown && !p.scrolled && !isDialogOpen() && staysWithinSlop(p, e.clientX, e.clientY);
      clearPress();

      e.preventDefault();
      e.stopImmediatePropagation();

      if (accept && (now - lastSyntheticDispatchAt) >= DEBOUNCE_MS) {
        lastSyntheticDispatchAt = now;
        lastSyntheticKey = p.key;
        notifyRnHaptic(p.key);
        dispatchingProxyClick = true;
        try {
          p.key.click();
        } finally {
          dispatchingProxyClick = false;
        }
      }
    }, { capture: true, passive: false });

    window.addEventListener('pointercancel', function (e) {
      activePointers.delete(e.pointerId);
      if (press && press.id === e.pointerId) clearPress();
    }, { capture: true });

    window.addEventListener('touchstart', function (e) {
      lastTouchAt = performance.now();
      if (!isScrollMode() && e.touches && e.touches.length === 1) {
        var t = e.touches[0];
        if (resolveKeypadKey(t.clientX, t.clientY, e.target)) {
          e.preventDefault();
        }
      }
    }, { capture: true, passive: false });

    window.addEventListener('touchend', function (e) {
      lastTouchAt = performance.now();
      if (!isScrollMode() && e.changedTouches && e.changedTouches.length === 1) {
        var t = e.changedTouches[0];
        if (resolveKeypadKey(t.clientX, t.clientY, e.target)) {
          e.preventDefault();
        }
      }
    }, { capture: true, passive: false });

    // Chặn tuyệt đối click gốc trễ 80-350ms của Galaxy Tab 4 / Android WebView (e.isTrusted === true sau chạm cảm ứng)
    window.addEventListener('click', function (e) {
      if (dispatchingProxyClick) return;
      var now = performance.now();
      var key = (e.target && e.target.closest ? e.target.closest(KEY_SELECTOR) : null) || resolveKeypadKey(e.clientX, e.clientY, e.target);
      if (!key) return;

      if (e.isTrusted) {
        var fromTouch = e.pointerType === 'touch' || e.pointerType === 'pen' || (now - lastTouchAt < GHOST_CLICK_WINDOW_MS);
        if (fromTouch) {
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        if (key === lastDesktopClickKey && (now - lastDesktopClickAt) < DUP_CLICK_MS) {
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        lastDesktopClickAt = now;
        lastDesktopClickKey = key;
      } else if (key === lastSyntheticKey && (now - lastSyntheticDispatchAt) < DEBOUNCE_MS) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, true);

    window.addEventListener('blur', resetAll);
    window.addEventListener('pagehide', resetAll);
  })();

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
