// Service worker của Học Toán Online — cache giao diện chính để mở được
// khi mất mạng. Build script chèn danh sách precache + version vào 2
// placeholder dưới đây (xem client/build-standalone.mjs); KHÔNG sửa tay.
const SW_VERSION = "__SW_VERSION__";
const PRECACHE_URLS = __PRECACHE_URLS__;
const CACHE_NAME = `hoc-toan-shell-${SW_VERSION}`;

// Cài đặt: cache trước app shell (trang chính + JS/CSS của bản build).
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

// Kích hoạt: dọn cache của bản build cũ, nhận quyền điều khiển ngay.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("hoc-toan-shell-") && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// API (/actions) và media (/media/*: video, file đính kèm) KHÔNG cache:
// dữ liệu thi/nộp bài phải luôn đi mạng, video thì quá nặng để cache.
function isNetworkOnly(url) {
  return (
    url.pathname === "/actions" ||
    url.pathname.startsWith("/actions") ||
    url.pathname.startsWith("/media/") ||
    url.pathname.startsWith("/casio-proxy/") ||
    url.pathname === "/casio-proxy"
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isNetworkOnly(url)) return; // network-only: để trình duyệt tự tải.

  // Điều hướng trong app: network-first, mất mạng thì trả index đã cache.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put("/index.html", copy));
          }
          return response;
        })
        .catch(() => caches.match("/index.html")),
    );
    return;
  }

  // Asset cùng origin (JS/CSS/icon/katex): cache-first, thiếu thì tải rồi cache.
  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ??
        fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        }),
    ),
  );
});
