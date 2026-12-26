// Header cache, nhận diện tệp tĩnh & phản hồi đồng bộ GET/HEAD cho server standalone (v10.5-W1).
export const ANTI_STALE_HTML_SW_HEADERS: Record<string, string> = {
  "cache-control": "no-cache, no-store, must-revalidate",
  "cloudflare-cdn-cache-control": "no-store",
};

export function staticCacheHeaders(rel: string): Record<string, string> {
  const clean = rel.replace(/^\/+/, "");
  if (clean === "sw.js" || clean.endsWith(".html")) {
    return { ...ANTI_STALE_HTML_SW_HEADERS };
  }
  if (clean.startsWith("assets/")) {
    return { "cache-control": "public, max-age=31536000, immutable" };
  }
  return { "cache-control": "no-cache" };
}

const STATIC_PATH_PREFIXES = [
  "/assets/",
  "/katex/",
  "/casio-videos/",
  "/media/",
  "/lesson-pdfs/",
];

const STATIC_FILE_EXT_RE =
  /\.(?:js|mjs|cjs|css|map|wasm|woff2|woff|ttf|otf|eot|png|jpg|jpeg|gif|webp|avif|svg|ico|mp4|webm|mp3|wav|pdf|json|webmanifest|xml|txt|zip)$/i;

export function isStaticAssetLikePath(pathname: string): boolean {
  if (!pathname) return false;
  if (
    pathname === "/assets" ||
    pathname === "/katex" ||
    pathname === "/casio-videos" ||
    pathname === "/media" ||
    pathname === "/lesson-pdfs"
  ) {
    return true;
  }
  for (const prefix of STATIC_PATH_PREFIXES) {
    if (pathname.startsWith(prefix)) return true;
  }
  const lastSlash = pathname.lastIndexOf("/");
  const base = lastSlash >= 0 ? pathname.slice(lastSlash + 1) : pathname;
  return STATIC_FILE_EXT_RE.test(base);
}

const EXPLICIT_MIME_BY_EXT: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".cjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8",
  ".ico": "image/x-icon",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".eot": "application/vnd.ms-fontobject",
  ".wasm": "application/wasm",
  ".pdf": "application/pdf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".zip": "application/zip",
};

export function resolveStaticContentType(relOrPath: string, fallbackType?: string): string {
  const dot = relOrPath.lastIndexOf(".");
  const ext = dot >= 0 ? relOrPath.slice(dot).toLowerCase() : "";
  if (ext && EXPLICIT_MIME_BY_EXT[ext]) return EXPLICIT_MIME_BY_EXT[ext]!;
  if (fallbackType && fallbackType.trim() !== "") return fallbackType;
  return "application/octet-stream";
}

export function respondTextWithHeadParity(
  req: Request,
  bodyText: string,
  status: number,
  headers: Record<string, string>,
): Response {
  const byteLength = Buffer.byteLength(bodyText, "utf8");
  return new Response(req.method === "HEAD" ? null : bodyText, {
    status,
    headers: {
      ...headers,
      "content-length": String(byteLength),
    },
  });
}

export function buildStaticPlain404Response(
  req: Request,
  baseSecurityHeaders: Record<string, string> = {},
): Response {
  return respondTextWithHeadParity(req, "Not Found", 404, {
    ...baseSecurityHeaders,
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "no-store",
    "cloudflare-cdn-cache-control": "no-store",
    "x-robots-tag": "noindex, nofollow",
  });
}
