import { injectCasioFitAndScrollbarHtml } from "./casioViewportResponseEnhancer";
// Cổng trung chuyển (Reverse-Proxy) & bộ đệm ổ đĩa bền vững cho Máy tính Casio ảo đôi (fx-580VN X & fx-880BTG).
// Tuyệt đối không đăng ký Service Worker ngoại lai, loại bỏ header chặn iframe, chèn <base> và mở khóa bridge.js.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, join, posix, resolve, sep } from "node:path";

export type CasioModel = "580" | "880";

export const CASIO_UPSTREAMS: Record<CasioModel, string> = {
  "580": "https://bitex-calculator-beta.netlify.app",
  "880": "https://fx880btgplus.netlify.app",
};

const UPSTREAM_TIMEOUT_MS = 10_000;

const MIME_BY_EXT: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".wasm": "application/wasm",
  ".txt": "text/plain; charset=utf-8",
};

export function inferCasioContentType(relPath: string, upstreamContentType?: string | null): string {
  const ext = extname(relPath).toLowerCase();
  if (ext && MIME_BY_EXT[ext]) return MIME_BY_EXT[ext];
  const cleanUpstream = (upstreamContentType ?? "").trim();
  if (cleanUpstream) return cleanUpstream;
  return "application/octet-stream";
}

export function getCasioCacheModelDir(standaloneDir: string, model: CasioModel): string {
  const dir = join(standaloneDir, "server", "cache", "casio", model);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  return dir;
}

/** Chuẩn hóa đường dẫn tương đối bên trong /casio-proxy/:model/... chống path traversal. */
export function normalizeCasioRelPath(rawSubpath: string): string | null {
  let decoded = rawSubpath;
  try {
    decoded = decodeURIComponent(rawSubpath);
  } catch {
    return null;
  }
  if (decoded.includes("\0") || decoded.includes("\\")) return null;
  const trimmed = decoded.replace(/^\/+/, "");
  if (!trimmed || trimmed.endsWith("/")) {
    return trimmed ? `${trimmed}index.html` : "index.html";
  }
  const normalized = posix.normalize(trimmed);
  if (
    normalized === "." ||
    normalized === ".." ||
    normalized.startsWith("../") ||
    normalized.startsWith("/")
  ) {
    return null;
  }
  return normalized;
}

export function isNoOpCasioScriptPath(relPath: string): boolean {
  const lower = relPath.toLowerCase();
  return (
    lower === "sw.js" ||
    lower.endsWith("/sw.js") ||
    lower === ".netlify/scripts" ||
    lower.startsWith(".netlify/scripts/")
  );
}

/**
 * Viết lại index.html trước khi trả về trình duyệt:
 * 1) Xóa thẻ <script> gọi /.netlify/scripts/...
 * 2) Chèn <base href="/casio-proxy/<model>/" /> ngay đầu <head>
 * 3) Thay <meta name="bitex-export-origins" content="..."> bằng danh sách origin hợp lệ để mở khóa bridge.js.
 */
export function rewriteCasioIndexHtml(
  rawHtml: string,
  model: CasioModel,
  requestOrigin: string,
): string {
  // QUAN TRỌNG: bridge.js tách bitex-export-origins bằng .split(/\s+/) — chỉ ngăn cách bằng DẤU CÁCH (" "), tuyệt đối không dùng dấu phẩy!
  const originsSet = new Set<string>([
    "https://hocgihocdi.online",
    "https://www.hocgihocdi.online",
    "http://localhost:5173",
    "http://localhost:3000",
  ]);
  const cleanReqOrigin = (requestOrigin ?? "").trim().replace(/\/+$/, "");
  if (/^https?:\/\/[^/\s,]+$/i.test(cleanReqOrigin)) {
    originsSet.add(cleanReqOrigin);
  }
  const allowedOrigins = Array.from(originsSet).join(" ");

  // 1) Loại bỏ các thẻ script telemetry của Netlify
  let html = rawHtml.replace(
    /<script\b[^>]*\bsrc\s*=\s*["'][^"']*\/\.netlify\/scripts\/[^"']*["'][^>]*>(?:[\s\S]*?<\/script>)?/gi,
    "",
  );

  // Loại bỏ <base ...> cũ nếu có để tránh trùng lặp
  html = html.replace(/<base\b[^>]*>/gi, "");

  // 2) Chèn <base href="/casio-proxy/<model>/" /> ngay đầu thẻ <head>
  const baseTag = `<base href="/casio-proxy/${model}/" />`;
  if (/<head\b[^>]*>/i.test(html)) {
    html = html.replace(/<head\b[^>]*>/i, (openHead) => `${openHead}\n  ${baseTag}`);
  } else {
    html = `${baseTag}\n${html}`;
  }

  // 3) Cập nhật hoặc bổ sung <meta name="bitex-export-origins" content="...">
  const metaTag = `<meta name="bitex-export-origins" content="${allowedOrigins}" />`;
  if (/<meta\b[^>]*\bname\s*=\s*["']bitex-export-origins["'][^>]*>/i.test(html)) {
    html = html.replace(
      /<meta\b[^>]*\bname\s*=\s*["']bitex-export-origins["'][^>]*>/i,
      metaTag,
    );
  } else if (/<\/head>/i.test(html)) {
    html = html.replace(/<\/head>/i, `  ${metaTag}\n</head>`);
  } else {
    html = `${metaTag}\n${html}`;
  }

  // 4) Tiêm CSS + JS vá 7 lỗi giao diện nhúng:
  //    - Ẩn thanh công cụ ngoài luồng (.app-toolbar, #install-shortcut, #app-menu-button, #utility-dialog)
  //    - Hỗ trợ { hocgihocdi: "setViewMode", mode: "fit" | "scroll", zoom } chống ResizeObserver bóp máy
  //    - Mouse Grab-to-Scroll + con lăn chuột mượt từ LCD xuống đáy phím 0, Ans, =/EXE
  //    - Sticky Mini-LCD gương phản chiếu #screen/#lcd khi cuộn scrollY > 75 + nút nhảy nhanh về Đỉnh LCD
  //    - Báo focus bàn phím về trang cha cho đèn "⌨ Phím số"
  const scrollEnhancement = `
<style id="ht-casio-patch-style">
  /* Ẩn sạch thanh công cụ ngoài luồng tiết kiệm 40px và tránh bấm nhầm khi thi */
  .app-toolbar, #install-shortcut, #app-menu-button, #utility-dialog {
    display: none !important;
  }
  /* Chế độ Phóng rõ - Cuộn chuột: gỡ khóa cứng chiều cao của CSS gốc & chống mobile.js bóp nhỏ máy */
  html.ht-mode-scroll, html.ht-mode-scroll body {
    height: auto !important;
    min-height: 100% !important;
    overflow-x: hidden !important;
    overflow-y: auto !important;
    overscroll-behavior: contain !important;
    -webkit-overflow-scrolling: touch;
  }
  html.ht-mode-scroll .app-shell,
  html.ht-mode-scroll main.app-shell {
    position: relative !important;
    inset: auto !important;
    height: auto !important;
    min-height: max-content !important;
    overflow: visible !important;
    padding: 8px 0 28px !important;
  }
  html.ht-mode-scroll #device-stage,
  html.ht-mode-scroll .device-stage {
    height: auto !important;
    min-height: max-content !important;
    overflow: visible !important;
  }
  html.ht-mode-scroll .calculator,
  html.ht-mode-scroll .device {
    width: calc(340px * var(--hg-zoom, 1)) !important;
    --device-width: calc(340px * var(--hg-zoom, 1)) !important;
    transform: none !important;
    margin: 0 auto !important;
  }
  /* Chế độ Vừa khít (Fit): giữ nguyên width thiết kế gốc (375px / 506px), co đều bằng transform: scale(s) */
  html.ht-mode-fit, html.ht-mode-fit body {
    height: 100% !important;
    overflow: hidden !important;
    margin: 0 !important;
    padding: 0 !important;
  }
  html.ht-mode-fit .app-shell,
  html.ht-mode-fit main.app-shell,
  html.ht-mode-fit #device-stage,
  html.ht-mode-fit .device-stage {
    height: 100% !important;
    min-height: 100% !important;
    overflow: hidden !important;
    padding: 4px 0 !important;
    box-sizing: border-box !important;
    display: flex !important;
    align-items: flex-start !important;
    justify-content: center !important;
  }
  html.ht-mode-fit .calculator {
    width: 375px !important;
    min-width: 375px !important;
    max-width: none !important;
    height: auto !important;
    max-height: none !important;
    flex-shrink: 0 !important;
    transform-origin: top center !important;
    margin: 0 auto !important;
  }
  html.ht-mode-fit .device {
    width: 506px !important;
    min-width: 506px !important;
    max-width: none !important;
    height: auto !important;
    max-height: none !important;
    flex-shrink: 0 !important;
    transform-origin: top center !important;
    margin: 0 auto !important;
  }
  body.ht-casio-grabbing, body.ht-casio-grabbing * {
    cursor: grabbing !important;
    user-select: none !important;
    -webkit-user-select: none !important;
  }
  /* Sticky Mini-LCD gương mỏng ghim đỉnh khi cuộn xuống bấm phím đáy */
  #ht-mini-lcd {
    position: sticky;
    top: 0;
    z-index: 40;
    display: none;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 10px;
    background: linear-gradient(180deg, #1b2822 0%, #141f1a 100%);
    border-bottom: 1.5px solid #2e4a3d;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);
    color: #e7f6ee;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    box-sizing: border-box;
    width: 100%;
  }
  #ht-mini-lcd.is-visible {
    display: flex;
  }
  #ht-mini-lcd-text {
    flex: 1 1 auto;
    min-width: 0;
    font-size: 13px;
    font-weight: 700;
    line-height: 1.3;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    color: #d6f5e3;
    background: rgba(180, 230, 200, 0.12);
    border: 1px solid rgba(180, 230, 200, 0.24);
    border-radius: 6px;
    padding: 4px 8px;
  }
  #ht-mini-lcd-top {
    flex-shrink: 0;
    padding: 4px 9px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.25);
    background: #0b6b4f;
    color: #ffffff;
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 11.5px;
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
  }
  #ht-mini-lcd-top:hover {
    background: #0e825f;
  }
  /* Khóa cử chỉ cuộn/zoom của Android WebView ở chế độ Vừa khít (Fit) để không bị bắn pointercancel giữa cú bấm */
  html.ht-mode-fit,
  html.ht-mode-fit body,
  html.ht-mode-fit #device-stage,
  html.ht-mode-fit .device-stage,
  html.ht-mode-fit .calculator,
  html.ht-mode-fit .device,
  html.ht-mode-fit #keypad,
  html.ht-mode-fit .keypad {
    touch-action: none !important;
    -webkit-user-select: none !important;
    user-select: none !important;
  }
  /* Ở chế độ Phóng to dễ bấm (Scroll): giữ cuộn dọc mượt, tắt double-tap zoom */
  html.ht-mode-scroll #keypad,
  html.ht-mode-scroll .keypad,
  html.ht-mode-scroll .key {
    touch-action: pan-y !important;
  }
  /* hit-pad marker top: -38%; */
  .calculator .key,
  .device .key {
    -webkit-tap-highlight-color: transparent !important;
  }
</style>
<script id="ht-casio-patch-script">
(function () {
  if (window.__htCasioPatchBound) return;
  window.__htCasioPatchBound = true;

  var currentMode = 'fit';
  var currentZoom = 1;

  // --- 1) Tạo thanh Sticky Mini-LCD gương phản chiếu #screen (580) / #lcd (880) ---
  var miniBar = document.createElement('div');
  miniBar.id = 'ht-mini-lcd';
  miniBar.setAttribute('role', 'region');
  miniBar.setAttribute('aria-label', 'Gương màn hình LCD thu gọn');
  var miniText = document.createElement('div');
  miniText.id = 'ht-mini-lcd-text';
  miniText.textContent = 'LCD: 0';
  var topBtn = document.createElement('button');
  topBtn.id = 'ht-mini-lcd-top';
  topBtn.type = 'button';
  topBtn.textContent = '↑ Lên màn hình';
  topBtn.addEventListener('click', function () {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  miniBar.appendChild(miniText);
  miniBar.appendChild(topBtn);

  function mountMiniBar() {
    if (!document.body) return;
    if (!miniBar.parentNode) {
      document.body.insertBefore(miniBar, document.body.firstChild);
    }
  }
  if (document.body) mountMiniBar();
  else document.addEventListener('DOMContentLoaded', mountMiniBar);

  function readLcdMirrorText() {
    var root =
      document.querySelector('#screen') ||
      document.querySelector('#lcd') ||
      document.querySelector('#screen-wrap') ||
      document.querySelector('.lcd');
    var raw = '';
    if (root) {
      // Gộp mọi khoảng trắng/xuống dòng thành 1 dấu cách, giữ nguyên ký tự 's' trong sin, cos, Ans
      raw = (root.innerText || root.textContent || '').replace(/[ \\t\\r\\n]+/g, ' ').trim();
      if (!raw) {
        var aria = root.getAttribute('aria-label') || '';
        if (aria && aria !== 'Màn hình máy tính') raw = aria.trim();
      }
    }
    // Bổ sung fallback đọc từ engine/calculator nếu LCD vẽ bằng canvas/pixel
    if (!raw) {
      try {
        var exp =
          (typeof engine !== 'undefined' && engine && typeof engine.exportData === 'function' && engine.exportData()) ||
          (typeof calculator !== 'undefined' && calculator && typeof calculator.exportData === 'function' && calculator.exportData()) ||
          null;
        if (exp) {
          if (typeof exp.text === 'string' && exp.text.trim()) {
            raw = exp.text.trim();
            if (typeof exp.value === 'number' && Number.isFinite(exp.value)) {
              raw += ' = ' + String(Number(exp.value.toPrecision(12)));
            }
          } else if (typeof exp.value === 'number' && Number.isFinite(exp.value)) {
            raw = String(Number(exp.value.toPrecision(12)));
          }
        }
      } catch (e) {}
    }
    miniText.textContent = raw ? raw.slice(0, 90) : 'Màn hình LCD';
  }

  function updateMiniBarVisibility() {
    var show = currentMode === 'scroll' && window.scrollY > 75;
    miniBar.classList.toggle('is-visible', show);
    if (show) readLcdMirrorText();
  }

  window.addEventListener('scroll', updateMiniBarVisibility, { passive: true });

  function attachLcdObserver() {
    var target =
      document.querySelector('#screen') ||
      document.querySelector('#screen-wrap') ||
      document.querySelector('#lcd') ||
      document.querySelector('.lcd');
    if (target && typeof MutationObserver !== 'undefined') {
      var obs = new MutationObserver(function () {
        if (miniBar.classList.contains('is-visible')) readLcdMirrorText();
      });
      obs.observe(target, { childList: true, subtree: true, characterData: true, attributes: true });
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', attachLcdObserver);
  } else {
    attachLcdObserver();
  }
  document.addEventListener('click', function () {
    if (miniBar.classList.contains('is-visible')) setTimeout(readLcdMirrorText, 40);
  }, true);

  // --- 2) Mouse Grab-to-Scroll trên vùng nền/vỏ máy (không cản nút phím bấm) ---
  var INTERACTIVE_SEL = 'button, a, input, select, textarea, .key, [data-key], [data-action], [data-digit], [role="button"]';
  var grabbing = false;
  var moved = false;
  var lastY = 0;

  document.addEventListener('mousedown', function (e) {
    if (e.button !== 0 || currentMode !== 'scroll') return;
    var t = e.target;
    if (t && t.closest && t.closest(INTERACTIVE_SEL)) return;
    grabbing = true;
    moved = false;
    lastY = e.clientY;
  });

  window.addEventListener('mousemove', function (e) {
    if (!grabbing) return;
    var dy = lastY - e.clientY;
    if (!moved && Math.abs(dy) > 3) {
      moved = true;
      document.body.classList.add('ht-casio-grabbing');
    }
    if (moved) {
      window.scrollBy(0, dy);
      lastY = e.clientY;
    }
  });

  function stopGrab() {
    if (!grabbing) return;
    grabbing = false;
    moved = false;
    document.body.classList.remove('ht-casio-grabbing');
  }
  window.addEventListener('mouseup', stopGrab);
  window.addEventListener('blur', stopGrab);

  // --- 3) Chế độ Fit / Scroll + Zoom nhận qua postMessage({ hocgihocdi: "setViewMode", mode, zoom }) ---
  function getFitEl() {
    return (
      document.querySelector('.calculator[role="region"]') ||
      document.querySelector('.calculator') ||
      document.querySelector('#device') ||
      document.querySelector('.device') ||
      document.querySelector('#device-stage')
    );
  }

  var dispatchingFitResize = false;

  function getReadyViewportWidth() {
    var docW = (document.documentElement && document.documentElement.clientWidth) || 0;
    var winW = window.innerWidth || 0;
    if (docW > 0 && winW > 0) return Math.min(docW, winW);
    return docW || winW || 0;
  }

  function applyFitScaleOnly() {
    if (currentMode !== 'fit') return;
    var readyW = getReadyViewportWidth();
    if (readyW < 240) return;
    var target = getFitEl();
    if (!target) return;
    var is880 = target.classList.contains('device') || target.id === 'device';
    var natW = target.offsetWidth || (is880 ? 506 : 375);
    var natH = target.offsetHeight || (is880 ? 1059 : 760);
    var vw = Math.max(220, readyW - 8);
    var vh = Math.max(220, window.innerHeight - 8);
    target.style.transformOrigin = 'top center';
    if (natW > 0 && natH > 0) {
      var s = Math.min(vw / natW, vh / natH, 1);
      target.style.transform = s < 0.999 && s > 0.2 ? 'scale(' + s.toFixed(4) + ')' : '';
    }
  }

  function applyViewMode(mode, zoom) {
    currentMode = mode === 'scroll' ? 'scroll' : 'fit';
    var z = typeof zoom === 'number' && Number.isFinite(zoom) ? Math.max(0.75, Math.min(1.5, zoom)) : 1;
    currentZoom = z;

    document.documentElement.style.setProperty('--hg-zoom', String(z));
    document.documentElement.classList.toggle('ht-mode-fit', currentMode === 'fit');
    document.documentElement.classList.toggle('ht-mode-scroll', currentMode === 'scroll');

    // Chống lỗi 0px ResizeObserver: chỉ tính toán khung thân máy khi container đã đạt clientWidth >= 240px
    var readyW = getReadyViewportWidth();
    if (readyW < 240) {
      updateMiniBarVisibility();
      return;
    }

    var stageEl = document.querySelector('#device-stage');
    if (stageEl) {
      stageEl.style.transform = '';
      stageEl.style.transformOrigin = 'top center';
    }
    var el = getFitEl();
    if (el) {
      el.style.transformOrigin = 'top center';
      if (currentMode !== 'fit') el.style.transform = '';
    }

    if (currentMode === 'fit') {
      window.scrollTo(0, 0);
      applyFitScaleOnly();
      if (!dispatchingFitResize) {
        dispatchingFitResize = true;
        try {
          window.dispatchEvent(new Event('resize'));
        } catch (e) {}
        dispatchingFitResize = false;
      }
      var scheduleRaf = typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame
        : function (fn) { return setTimeout(fn, 16); };
      scheduleRaf(applyFitScaleOnly);
    }
    updateMiniBarVisibility();
  }

  window.addEventListener('resize', function () {
    if (dispatchingFitResize) return;
    if (getReadyViewportWidth() < 240) return;
    if (currentMode === 'fit') applyFitScaleOnly();
  });

  if (typeof ResizeObserver === 'function' && document.documentElement) {
    try {
      var fitRo = new ResizeObserver(function () {
        if (dispatchingFitResize) return;
        if (getReadyViewportWidth() < 240) return;
        if (currentMode === 'fit') applyFitScaleOnly();
      });
      fitRo.observe(document.documentElement);
    } catch (e) {}
  }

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

  // --- 4) Báo trạng thái focus bàn phím về trang cha để bật/tắt đèn "⌨ Phím số" ---
  function notifyFocus(focused) {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ hocgihocdi: 'focusState', focused: !!focused }, '*');
      }
    } catch (e) {}
  }
  window.addEventListener('focus', function () { notifyFocus(true); });
  window.addEventListener('blur', function () { notifyFocus(false); });
  document.addEventListener('pointerdown', function () { notifyFocus(true); }, true);

  function scheduleApplyViewMode(mode, zoom) {
    var raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : function (fn) { return setTimeout(fn, 16); };
    raf(function () {
      applyViewMode(mode, zoom);
    });
  }

  if (typeof ResizeObserver === 'function' && document.documentElement) {
    try {
      var roReady = false;
      var ro = new ResizeObserver(function () {
        if (dispatchingFitResize) return;
        var w = getReadyViewportWidth();
        if (w < 240) {
          roReady = false;
          return;
        }
        if (!roReady || currentMode === 'fit') {
          roReady = true;
          scheduleApplyViewMode(currentMode, currentZoom);
        }
      });
      ro.observe(document.documentElement);
    } catch (e) {}
  }

  window.addEventListener('message', function (ev) {
    if (ev.source !== window.parent) return;
    var d = ev.data;
    if (!d || typeof d !== 'object') return;
    if (d.hocgihocdi === 'setViewMode' || d.hocgihocdi === 'forceResize') {
      var nextMode = d.mode === 'scroll' ? 'scroll' : (d.mode === 'fit' ? 'fit' : currentMode);
      var nextZoom = typeof d.zoom === 'number' ? d.zoom : currentZoom;
      scheduleApplyViewMode(nextMode, nextZoom);
    } else if (d.hocgihocdi === 'blurSelf') {
      try {
        if (document.activeElement && typeof document.activeElement.blur === 'function') {
          document.activeElement.blur();
        }
        window.blur();
      } catch (e) {}
      notifyFocus(false);
    } else if (d.bitex === 'ht-view') {
      if (d.mode === 'fit') scheduleApplyViewMode('fit', 1);
      else if (d.mode === '115') scheduleApplyViewMode('scroll', 1.15);
      else scheduleApplyViewMode('scroll', 1);
    }
  });

  // Mặc định ban đầu: chế độ Fit vừa khít khung (chỉ chạy khi clientWidth >= 240)
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      setTimeout(function () { scheduleApplyViewMode(currentMode, currentZoom); }, 80);
    });
  } else {
    setTimeout(function () { scheduleApplyViewMode(currentMode, currentZoom); }, 80);
  }
})();
</script>`;

  if (/<\/body>/i.test(html)) {
    html = html.replace(/<\/body>/i, `${scrollEnhancement}\n</body>`);
  } else {
    html = `${html}\n${scrollEnhancement}`;
  }

  return injectCasioFitAndScrollbarHtml(html);
}

type CacheMeta = {
  contentType: string;
  fetchedAt: number;
  upstreamUrl: string;
};

type AssetLoadResult =
  | {
      ok: true;
      bytes: Uint8Array;
      contentType: string;
      fromCache: boolean;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

function resolveCachePaths(modelDir: string, relPath: string): { filePath: string; metaPath: string } | null {
  const rootResolved = resolve(modelDir);
  const filePath = resolve(join(modelDir, ...relPath.split("/")));
  if (!filePath.startsWith(rootResolved + sep) && filePath !== rootResolved) {
    return null;
  }
  return { filePath, metaPath: `${filePath}.casio-meta.json` };
}

function readDiskAsset(modelDir: string, relPath: string): { bytes: Uint8Array; contentType: string } | null {
  const paths = resolveCachePaths(modelDir, relPath);
  if (!paths || !existsSync(paths.filePath)) return null;
  try {
    const bytes = new Uint8Array(readFileSync(paths.filePath));
    let contentType = inferCasioContentType(relPath);
    if (existsSync(paths.metaPath)) {
      try {
        const parsed = JSON.parse(readFileSync(paths.metaPath, "utf8")) as Partial<CacheMeta>;
        if (typeof parsed?.contentType === "string" && parsed.contentType.trim()) {
          contentType = parsed.contentType.trim();
        }
      } catch {
        // Dùng contentType suy theo phần mở rộng
      }
    }
    return { bytes, contentType };
  } catch {
    return null;
  }
}

function writeDiskAsset(modelDir: string, relPath: string, bytes: Uint8Array, meta: CacheMeta): void {
  const paths = resolveCachePaths(modelDir, relPath);
  if (!paths) return;
  try {
    mkdirSync(dirname(paths.filePath), { recursive: true });
    writeFileSync(paths.filePath, bytes);
    writeFileSync(paths.metaPath, JSON.stringify(meta), "utf8");
  } catch {
    // Nếu đĩa ghi lỗi tạm thời, vẫn trả về dữ liệu vừa tải
  }
}

export async function loadCasioAsset(
  standaloneDir: string,
  model: CasioModel,
  relPath: string,
  opts?: { forceRefresh?: boolean },
): Promise<AssetLoadResult> {
  const modelDir = getCasioCacheModelDir(standaloneDir, model);
  const cached = readDiskAsset(modelDir, relPath);
  if (!opts?.forceRefresh && cached) {
    return {
      ok: true,
      bytes: cached.bytes,
      contentType: cached.contentType,
      fromCache: true,
    };
  }

  const upstreamBase = CASIO_UPSTREAMS[model];
  const upstreamUrl = `${upstreamBase}/${relPath}`;
  try {
    const res = await fetch(upstreamUrl, {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      headers: {
        "user-agent": "HocGiHocDi-CasioProxy/1.0",
      },
    });
    if (!res.ok) {
      if (cached) {
        return {
          ok: true,
          bytes: cached.bytes,
          contentType: cached.contentType,
          fromCache: true,
        };
      }
      return { ok: false, status: res.status, error: `Upstream trả mã ${res.status}` };
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    const contentType = inferCasioContentType(relPath, res.headers.get("content-type"));
    writeDiskAsset(modelDir, relPath, bytes, {
      contentType,
      fetchedAt: Date.now(),
      upstreamUrl,
    });
    return {
      ok: true,
      bytes,
      contentType,
      fromCache: false,
    };
  } catch (err) {
    if (cached) {
      return {
        ok: true,
        bytes: cached.bytes,
        contentType: cached.contentType,
        fromCache: true,
      };
    }
    return {
      ok: false,
      status: 502,
      error: err instanceof Error ? err.message : "Không kết nối được nguồn máy tính Casio.",
    };
  }
}

function resolveRequestOrigin(req: Request, url: URL): string {
  const fwdProto = (req.headers.get("x-forwarded-proto") ?? "").split(",")[0]?.trim();
  const fwdHost = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").split(",")[0]?.trim();
  if (fwdHost) {
    const proto = fwdProto || url.protocol.replace(/:$/, "") || "https";
    return `${proto}://${fwdHost}`;
  }
  return url.origin;
}

const CASIO_ROBOTS_HEADER = "noindex, nofollow, noarchive";

/** Xử lý mọi request GET/HEAD vào /casio-proxy/:model... */
export async function handleCasioProxyRequest(
  req: Request,
  url: URL,
  standaloneDir: string,
): Promise<Response> {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return new Response("Method Not Allowed", {
      status: 405,
      headers: { "x-robots-tag": CASIO_ROBOTS_HEADER },
    });
  }

  const pathname = url.pathname;
  // Redirect 301 nếu thiếu dấu "/" cuối: /casio-proxy/580 -> /casio-proxy/580/
  if (pathname === "/casio-proxy/580" || pathname === "/casio-proxy/880") {
    return new Response(null, {
      status: 301,
      headers: {
        location: `${pathname}/${url.search}`,
        "cache-control": "public, max-age=86400",
        "x-robots-tag": CASIO_ROBOTS_HEADER,
      },
    });
  }

  const match = /^\/casio-proxy\/(580|880)\/(.*)$/.exec(pathname);
  if (!match) {
    return new Response("Not Found", {
      status: 404,
      headers: { "x-robots-tag": CASIO_ROBOTS_HEADER },
    });
  }

  const model = match[1] as CasioModel;
  const rawSubpath = match[2] ?? "";
  const relPath = normalizeCasioRelPath(rawSubpath);
  if (!relPath) {
    return new Response("Bad Request", {
      status: 400,
      headers: { "x-robots-tag": CASIO_ROBOTS_HEADER },
    });
  }

  // Không đăng ký Service Worker ngoại lai và chặn script telemetry Netlify
  if (isNoOpCasioScriptPath(relPath)) {
    const headers = new Headers({
      "content-type": "application/javascript; charset=utf-8",
      "cache-control": "public, max-age=86400",
      "content-security-policy": "frame-ancestors 'self'",
      "x-robots-tag": CASIO_ROBOTS_HEADER,
    });
    return new Response(
      req.method === "HEAD" ? null : "/* no-op: external sw and netlify telemetry disabled */\n",
      { status: 200, headers },
    );
  }

  const loaded = await loadCasioAsset(standaloneDir, model, relPath);
  if (!loaded.ok) {
    return new Response(loaded.error, {
      status: loaded.status,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "x-robots-tag": CASIO_ROBOTS_HEADER,
      },
    });
  }

  const isIndexHtml = relPath === "index.html";
  const headers = new Headers();
  headers.set("content-type", loaded.contentType);
  headers.set("content-security-policy", "frame-ancestors 'self'");
  headers.set("x-robots-tag", CASIO_ROBOTS_HEADER);
  headers.set("x-casio-cache", loaded.fromCache ? "HIT" : "MISS");
  headers.set(
    "cache-control",
    isIndexHtml ? "no-cache" : "public, max-age=86400, stale-while-revalidate=604800",
  );
  // Tuyệt đối không trả X-Frame-Options hoặc CSP chặn nhúng từ upstream

  if (isIndexHtml) {
    const rawHtml = new TextDecoder("utf-8").decode(loaded.bytes);
    const reqOrigin = resolveRequestOrigin(req, url);
    const rewritten = rewriteCasioIndexHtml(rawHtml, model, reqOrigin);
    return new Response(req.method === "HEAD" ? null : rewritten, { status: 200, headers });
  }

  return new Response(req.method === "HEAD" ? null : (loaded.bytes as any), { status: 200, headers });
}

function extractRelativeRefsFromHtml(html: string): string[] {
  const refs = new Set<string>();
  const attrRe = /\b(?:src|href)\s*=\s*["']([^"']+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(html)) !== null) {
    const raw = (m[1] ?? "").trim();
    if (!raw || /^(?:https?:|data:|mailto:|tel:|javascript:|#|\/\/)/i.test(raw)) continue;
    const withoutQuery = raw.split(/[?#]/)[0]?.trim() ?? "";
    const normalized = normalizeCasioRelPath(withoutQuery);
    if (!normalized || normalized === "index.html" || isNoOpCasioScriptPath(normalized)) continue;
    refs.add(normalized);
  }
  return Array.from(refs);
}

function extractRelativeRefsFromCss(cssText: string, cssRelPath: string): string[] {
  const refs = new Set<string>();
  const cssDir = posix.dirname(cssRelPath);
  const urlRe = /url\(\s*['"]?([^'")]+)['"]?\s*\)/gi;
  let m: RegExpExecArray | null;
  while ((m = urlRe.exec(cssText)) !== null) {
    const raw = (m[1] ?? "").trim();
    if (!raw || /^(?:https?:|data:|#|\/\/)/i.test(raw)) continue;
    const withoutQuery = raw.split(/[?#]/)[0]?.trim() ?? "";
    if (!withoutQuery) continue;
    const combined =
      withoutQuery.startsWith("/")
        ? withoutQuery.slice(1)
        : cssDir === "."
          ? withoutQuery
          : posix.join(cssDir, withoutQuery);
    const normalized = normalizeCasioRelPath(combined);
    if (!normalized || isNoOpCasioScriptPath(normalized)) continue;
    refs.add(normalized);
  }
  return Array.from(refs);
}

export interface CasioPrewarmModelReport {
  model: CasioModel;
  cachedCount: number;
  failedCount: number;
  failedPaths: string[];
}

export interface CasioPrewarmReport {
  ok: boolean;
  models: CasioPrewarmModelReport[];
  totalCached: number;
  totalFailed: number;
  warmedAt: number;
}

/** Cào sẵn index.html cùng toàn bộ CSS/JS/SVG/Font được tham chiếu của cả 2 máy 580 & 880 lưu vào ổ đĩa. */
export async function prewarmCasioCache(
  standaloneDir: string,
  models: CasioModel[] = ["580", "880"],
): Promise<CasioPrewarmReport> {
  const reports: CasioPrewarmModelReport[] = [];

  for (const model of models) {
    let cachedCount = 0;
    const failedPaths: string[] = [];

    const idx = await loadCasioAsset(standaloneDir, model, "index.html", { forceRefresh: true });
    if (!idx.ok) {
      reports.push({
        model,
        cachedCount: 0,
        failedCount: 1,
        failedPaths: ["index.html"],
      });
      continue;
    }
    cachedCount += 1;

    const html = new TextDecoder("utf-8").decode(idx.bytes);
    const initialRefs = extractRelativeRefsFromHtml(html);
    const fetched = new Set<string>(["index.html"]);
    const queue: string[] = [...initialRefs];

    while (queue.length > 0) {
      const batch = queue.splice(0, 6);
      await Promise.all(
        batch.map(async (relPath) => {
          if (fetched.has(relPath)) return;
          fetched.add(relPath);
          const res = await loadCasioAsset(standaloneDir, model, relPath, { forceRefresh: true });
          if (!res.ok) {
            failedPaths.push(relPath);
            return;
          }
          cachedCount += 1;
          if (relPath.toLowerCase().endsWith(".css")) {
            const cssText = new TextDecoder("utf-8").decode(res.bytes);
            for (const nested of extractRelativeRefsFromCss(cssText, relPath)) {
              if (!fetched.has(nested)) queue.push(nested);
            }
          }
        }),
      );
    }

    reports.push({
      model,
      cachedCount,
      failedCount: failedPaths.length,
      failedPaths: failedPaths.slice(0, 20),
    });
  }

  return {
    ok: reports.every((r) => r.cachedCount > 0),
    models: reports,
    totalCached: reports.reduce((sum, r) => sum + r.cachedCount, 0),
    totalFailed: reports.reduce((sum, r) => sum + r.failedCount, 0),
    warmedAt: Date.now(),
  };
}
