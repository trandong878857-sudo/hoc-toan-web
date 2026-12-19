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
  const originsSet = new Set<string>(["https://hocgihocdi.online", "http://localhost:5173"]);
  const cleanReqOrigin = (requestOrigin ?? "").trim().replace(/\/+$/, "");
  if (/^https?:\/\/[^/\s]+$/i.test(cleanReqOrigin)) {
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

  // 4) Chèn CSS + JS nhỏ cuối index.html: mở cuộn dọc tự nhiên, hỗ trợ Mouse Grab-to-Scroll
  //    và chế độ thu phóng Fit / 100% / 115% đồng bộ từ khung chứa CasioDrawer.
  const scrollEnhancement = `
<style id="ht-casio-scroll-style">
  html, body {
    height: auto !important;
    min-height: 100% !important;
    overflow-x: hidden !important;
    overflow-y: auto !important;
    overscroll-behavior: contain !important;
    -webkit-overflow-scrolling: touch;
  }
  main.app-shell, .app-shell, #device-stage, .device-stage {
    height: auto !important;
    min-height: 100% !important;
    overflow: visible !important;
  }
  body {
    padding-bottom: 18px !important;
  }
  body.ht-casio-grabbing, body.ht-casio-grabbing * {
    cursor: grabbing !important;
    user-select: none !important;
    -webkit-user-select: none !important;
  }
  html.ht-casio-fit, html.ht-casio-fit body {
    height: 100% !important;
    overflow: hidden !important;
    padding-bottom: 0 !important;
  }
</style>
<script id="ht-casio-scroll-script">
(function () {
  if (window.__htCasioScrollBound) return;
  window.__htCasioScrollBound = true;

  var INTERACTIVE_SEL = 'button, a, input, select, textarea, .key, [data-key], [data-action], [data-digit], [role="button"]';
  var grabbing = false;
  var moved = false;
  var lastY = 0;

  // Mouse Grab-to-Scroll: nhấn giữ chuột trái vào nền/vỏ máy (không phải phím) rồi kéo lên/xuống để cuộn dọc mượt
  document.addEventListener('mousedown', function (e) {
    if (e.button !== 0) return;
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

  // Chế độ hiển thị Fit (vừa khít toàn thân máy) hoặc Phóng rõ 100% / 115% (cuộn dọc mượt xuống hàng phím đáy)
  var currentMode = '100';
  function getTargetEl() {
    return document.querySelector('#device-stage') || document.querySelector('.calculator') || document.querySelector('.device') || document.body;
  }
  function applyViewMode(mode) {
    currentMode = mode || '100';
    var el = getTargetEl();
    if (!el) return;
    el.style.transform = '';
    el.style.transformOrigin = 'top center';
    el.style.marginBottom = '';
    document.documentElement.classList.remove('ht-casio-fit');

    if (currentMode === 'fit') {
      document.documentElement.classList.add('ht-casio-fit');
      var rect = el.getBoundingClientRect();
      var vw = Math.max(180, window.innerWidth - 8);
      var vh = Math.max(240, window.innerHeight - 8);
      if (rect.width > 0 && rect.height > 0) {
        var scale = Math.min(vw / rect.width, vh / rect.height, 1);
        if (scale < 0.995) {
          el.style.transform = 'scale(' + scale.toFixed(4) + ')';
          el.style.transformOrigin = 'top center';
        }
      }
      window.scrollTo(0, 0);
      return;
    }

    var factor = currentMode === '115' ? 1.15 : 1;
    if (factor !== 1) {
      el.style.transform = 'scale(' + factor + ')';
      el.style.transformOrigin = 'top center';
      var r = el.getBoundingClientRect();
      var extra = Math.max(0, Math.round(r.height * (factor - 1) / factor) + 24);
      el.style.marginBottom = extra + 'px';
    }
  }

  window.addEventListener('resize', function () {
    if (currentMode === 'fit') applyViewMode('fit');
  });

  window.addEventListener('message', function (ev) {
    if (ev.source !== window.parent) return;
    var d = ev.data;
    if (!d || typeof d !== 'object') return;
    if (d.bitex === 'ht-view' && (d.mode === 'fit' || d.mode === '100' || d.mode === '115')) {
      applyViewMode(d.mode);
    }
  });
})();
</script>`;

  if (/<\/body>/i.test(html)) {
    html = html.replace(/<\/body>/i, `${scrollEnhancement}\n</body>`);
  } else {
    html = `${html}\n${scrollEnhancement}`;
  }

  return html;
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

/** Xử lý mọi request GET/HEAD vào /casio-proxy/:model... */
export async function handleCasioProxyRequest(
  req: Request,
  url: URL,
  standaloneDir: string,
): Promise<Response> {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const pathname = url.pathname;
  // Redirect 301 nếu thiếu dấu "/" cuối: /casio-proxy/580 -> /casio-proxy/580/
  if (pathname === "/casio-proxy/580" || pathname === "/casio-proxy/880") {
    return new Response(null, {
      status: 301,
      headers: {
        location: `${pathname}/${url.search}`,
        "cache-control": "public, max-age=86400",
      },
    });
  }

  const match = /^\/casio-proxy\/(580|880)\/(.*)$/.exec(pathname);
  if (!match) {
    return new Response("Not Found", { status: 404 });
  }

  const model = match[1] as CasioModel;
  const rawSubpath = match[2] ?? "";
  const relPath = normalizeCasioRelPath(rawSubpath);
  if (!relPath) {
    return new Response("Bad Request", { status: 400 });
  }

  // Không đăng ký Service Worker ngoại lai và chặn script telemetry Netlify
  if (isNoOpCasioScriptPath(relPath)) {
    const headers = new Headers({
      "content-type": "application/javascript; charset=utf-8",
      "cache-control": "public, max-age=86400",
      "content-security-policy": "frame-ancestors 'self'",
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
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }

  const isIndexHtml = relPath === "index.html";
  const headers = new Headers();
  headers.set("content-type", loaded.contentType);
  headers.set("content-security-policy", "frame-ancestors 'self'");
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

  return new Response(req.method === "HEAD" ? null : loaded.bytes, { status: 200, headers });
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
