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

  // Để sự kiện chạm gốc đi tự nhiên vào máy 580 và 880 (KHÔNG stopImmediatePropagation ở capture phase):
  // - Rung Haptics thụ động tại pointerdown khi trúng .key
  // - Chỉ lọc chống click đúp cùng 1 phím cách nhau < 45ms
  // - Chỉ khi chạm vào khe vỏ máy trong #keypad (!target.closest('.key')) mới cứu phím gần nhất trong bán kính <= 5px
  var lastHapticAt = -1e9;
  var lastClickAt = -1e9;
  var lastClickKey = null;
  var gapPress = null;

  function notifyHapticKey(keyEl) {
    var now = performance.now();
    if (now - lastHapticAt < DUP_CLICK_MS) return;
    lastHapticAt = now;
    try {
      if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
        var keyId = (keyEl && (keyEl.getAttribute('data-key') || keyEl.getAttribute('data-digit') || keyEl.getAttribute('data-action') || keyEl.id || keyEl.textContent || '')).trim().slice(0, 24);
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'CASIO_KEY', key: keyId }));
      }
    } catch (e) {}
  }

  function findNearestGapKey(clientX, clientY) {
    var keypad = document.getElementById('keypad') || document.querySelector('.keypad');
    if (!keypad) return null;
    var keys = keypad.querySelectorAll('.key:not(.key-locked)');
    var bestKey = null;
    var bestDist = GAP_RADIUS_PX + 0.001;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var r = k.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      // Không bao giờ lấn vào biên trong của bất kỳ phím nào
      if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
        return null;
      }
      var dx = Math.max(r.left - clientX, 0, clientX - r.right);
      var dy = Math.max(r.top - clientY, 0, clientY - r.bottom);
      var dist = Math.hypot(dx, dy);
      if (dist <= GAP_RADIUS_PX && dist < bestDist) {
        bestDist = dist;
        bestKey = k;
      }
    }
    return bestKey;
  }

  window.addEventListener('pointerdown', function (e) {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    var directKey = e.target && e.target.closest ? e.target.closest('.key:not(.key-locked), button[data-key]:not(.key-locked)') : null;
    if (directKey) {
      gapPress = null;
      notifyHapticKey(directKey);
      return;
    }
    var keypad = document.getElementById('keypad') || document.querySelector('.keypad');
    if (keypad && e.target && keypad.contains(e.target)) {
      var nearKey = findNearestGapKey(e.clientX, e.clientY);
      if (nearKey) {
        gapPress = { id: e.pointerId, key: nearKey, startX: e.clientX, startY: e.clientY };
        notifyHapticKey(nearKey);
      }
    }
  }, { passive: true });

  window.addEventListener('pointerup', function (e) {
    if (!gapPress || gapPress.id !== e.pointerId) return;
    var p = gapPress;
    gapPress = null;
    if (Math.hypot(e.clientX - p.startX, e.clientY - p.startY) <= 6) {
      p.key.click();
    }
  }, { passive: true });

  window.addEventListener('pointercancel', function () { gapPress = null; }, { passive: true });

  window.addEventListener('click', function (e) {
    var key = e.target && e.target.closest ? e.target.closest('.key:not(.key-locked), button[data-key]:not(.key-locked)') : null;
    if (!key) return;
    var now = performance.now();
    if (key === lastClickKey && (now - lastClickAt) < DUP_CLICK_MS) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    lastClickAt = now;
    lastClickKey = key;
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
