// Header cache cho file static của client.
// Riêng /sw.js phải luôn revalidate để học sinh nhận Service Worker mới
// ngay sau deploy. Cloudflare Browser Cache TTL mặc định 4 giờ có thể ghi
// đè Cache-Control của file .js thành max-age=14400; header
// Cloudflare-CDN-Cache-Control: no-store buộc edge bypass và giữ nguyên
// Cache-Control: no-cache gửi xuống trình duyệt.
export function staticCacheHeaders(rel: string): Record<string, string> {
  if (rel === "sw.js") {
    return {
      "cache-control": "no-cache",
      "cloudflare-cdn-cache-control": "no-store",
    };
  }
  if (rel.startsWith("assets/")) {
    return { "cache-control": "public, max-age=31536000, immutable" };
  }
  return { "cache-control": "no-cache" };
}
