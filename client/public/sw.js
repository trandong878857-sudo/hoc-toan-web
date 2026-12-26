// Service Worker của Học Gì Học Đi (v10.5-W1: Default-Deny Static Allowlist).
// Build script (client/build-standalone.mjs) chèn danh sách precache + version
// vào 2 placeholder dưới đây; KHÔNG sửa tay 2 dòng const SW_VERSION / PRECACHE_URLS.
const SW_VERSION = "__SW_VERSION__";
const PRECACHE_URLS = __PRECACHE_URLS__;
const CACHE_NAME = `hoc-toan-static-v105-${SW_VERSION}`;

// P0-01 (C3.1): Danh sách cho phép tường minh (Default-Deny Allowlist) cho tệp tĩnh bất biến:
// - Chỉ chấp nhận asset build có băm nội dung (/assets/<name>-<hash>.<ext>)
// - Và tệp CSS/font tĩnh của KaTeX (/katex/*.(css|woff2|woff|ttf))
// Tuyệt đối cấm cache HTML, /api/*, /owner/*, /actions, /media/*, /casio-videos/*,
// /lesson-pdfs/*, /sepay-*, /health*, manifest.webmanifest hay bất kỳ JSON/redirect nào.
const HASHED_ASSET_PATH_RE =
  /^\/assets\/[A-Za-z0-9._-]+-[A-Za-z0-9]{6,}\.(?:js|mjs|css|woff2|woff|ttf|webp|avif|png|jpg|jpeg|gif|svg|ico|wasm)$/;
const KATEX_STATIC_PATH_RE =
  /^\/katex\/[A-Za-z0-9._/-]+\.(?:css|woff2|woff|ttf)$/;

function isStaticAllowlistPath(pathname) {
  if (!pathname || pathname.includes("..")) return false;
  return HASHED_ASSET_PATH_RE.test(pathname) || KATEX_STATIC_PATH_RE.test(pathname);
}

function isAlwaysNetworkBypassPath(pathname) {
  return (
    pathname === "/sw.js" ||
    pathname === "/actions" ||
    pathname.startsWith("/actions/") ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/owner/") ||
    pathname.startsWith("/auth/") ||
    pathname.startsWith("/media/") ||
    pathname.startsWith("/casio-videos/") ||
    pathname === "/casio-proxy" ||
    pathname.startsWith("/casio-proxy/") ||
    pathname.startsWith("/lesson-pdfs/") ||
    pathname.startsWith("/sepay") ||
    pathname === "/healthz" ||
    pathname.startsWith("/health/")
  );
}

function isCacheableStaticResponse(response) {
  if (!response || response.status !== 200) return false;
  if (response.type && response.type !== "basic" && response.type !== "default") return false;
  const ct = ((response.headers && response.headers.get("content-type")) || "").toLowerCase();
  if (ct.includes("text/html") || ct.includes("application/json")) return false;
  return true;
}

const OFFLINE_FALLBACK_HTML =
  '<!doctype html><html lang="vi"><head><meta charset="utf-8"/>' +
  '<meta name="viewport" content="width=device-width,initial-scale=1"/>' +
  "<title>Thiết bị đang ngoại tuyến — Học Gì Học Đi</title></head>" +
  '<body style="font-family:system-ui,-apple-system,sans-serif;padding:32px;text-align:center;color:#0f172a;background:#f8fafc;">' +
  '<main style="max-width:460px;margin:40px auto;background:#fff;border:1px solid #e2e8f0;border-radius:18px;padding:24px;">' +
  '<h1 style="font-size:20px;margin:0 0 8px;">Thiết bị đang ngoại tuyến</h1>' +
  '<p style="font-size:14.5px;color:#475569;line-height:1.55;margin:0;">Vui lòng kiểm tra kết nối Internet và tải lại trang để nhận dữ liệu mới nhất.</p>' +
  "</main></body></html>";

self.addEventListener("install", (event) => {
  const origin = (self.location && self.location.origin) || "https://hocgihocdi.online";
  const safePrecacheUrls = (Array.isArray(PRECACHE_URLS) ? PRECACHE_URLS : []).filter((rawUrl) => {
    try {
      const parsed = new URL(rawUrl, origin);
      return parsed.origin === origin && isStaticAllowlistPath(parsed.pathname);
    } catch {
      return false;
    }
  });
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => (safePrecacheUrls.length > 0 ? cache.addAll(safePrecacheUrls) : undefined))
      .then(() => self.skipWaiting()),
  );
});

// P0-02 (C3.2): Kích hoạt — xóa sạch mọi kho CacheStorage khác CACHE_NAME
// và quét lại chính CACHE_NAME để loại bỏ bất kỳ mục nào không thuộc allowlist.
self.addEventListener("activate", (event) => {
  const origin = (self.location && self.location.origin) || "https://hocgihocdi.online";
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => caches.open(CACHE_NAME))
      .then((cache) =>
        cache.keys().then((requests) =>
          Promise.all(
            requests.map((req) => {
              try {
                const u = new URL(req.url, origin);
                if (u.origin !== origin || !isStaticAllowlistPath(u.pathname)) {
                  return cache.delete(req);
                }
              } catch {
                return cache.delete(req);
              }
              return false;
            }),
          ),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (!request || request.method !== "GET") return;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (!self.location || url.origin !== self.location.origin) return;
  if (isAlwaysNetworkBypassPath(url.pathname)) return;

  if (request.mode === "navigate" && !isStaticAllowlistPath(url.pathname)) {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(OFFLINE_FALLBACK_HTML, {
            status: 503,
            headers: {
              "content-type": "text/html; charset=utf-8",
              "cache-control": "no-cache, no-store, must-revalidate",
            },
          }),
      ),
    );
    return;
  }

  if (!isStaticAllowlistPath(url.pathname)) return;

  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(request).then((cached) => {
        if (cached && isCacheableStaticResponse(cached)) {
          return cached;
        }
        const cleanupPromise = cached ? cache.delete(request) : Promise.resolve(false);
        return cleanupPromise.then(() =>
          fetch(request).then((response) => {
            if (isCacheableStaticResponse(response)) {
              const copy = response.clone();
              cache.put(request, copy);
            }
            return response;
          }),
        );
      }),
    ),
  );
});
