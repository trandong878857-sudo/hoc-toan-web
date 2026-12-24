// Phân hệ mở rộng V3.4 cho Học Gì Học Đi (hocgihocdi.online):
// 1) Tường lửa chống xâm nhập / quét lỗ hổng + Chuẩn hóa Alias SEO 301 + Strict Route Whitelist (xóa sạch lỗi Soft-404)
//    + Bơm thẻ Canonical / Meta Title riêng cho từng trang + Security Headers bảo vệ toàn trang.
// 2) Tự động tải & đệm bền vững MP4 từ Google Drive (blobs/drive-mp4-cache/<DRIVE_ID>.mp4) + Stream HTTP 206 Byte-Range
//    sửa dứt điểm lỗi 0:00 không xem được video trên cả Web Desktop lẫn iOS Safari.
// 3) Hệ sinh thái SePay Hộ kinh doanh: VietQR chữ V đỏ (#2), Đối soát SePay API (#3), Cổng thẻ Production (#5),
//    Yêu cầu xuất Hóa đơn bán hàng điện tử mẫu số 2 (#6) + Thống kê Doanh thu & Duyệt đơn 1 chạm cho Admin.

import { createHmac } from "node:crypto";
import { existsSync, mkdirSync, renameSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { sql } from "drizzle-orm";
import { resolveUnifiedOwnerBank } from "./commercialShowroomService";
import { getEffectiveSepayPgConfig } from "./shuffleService";

type AnySqlDb = {
  run: (q: ReturnType<typeof sql>) => unknown;
  all: <T = Record<string, unknown>>(q: ReturnType<typeof sql>) => T[];
};

const BIN_TO_VIETQR_BANK: Record<string, string> = {
  "970422": "MBBank",
  "970436": "Vietcombank",
  "970415": "VietinBank",
  "970418": "BIDV",
  "970407": "Techcombank",
  "970416": "ACB",
  "970432": "VPBank",
  "970423": "TPBank",
  "970403": "Sacombank",
  "970405": "Agribank",
  "970426": "MSB",
  "970448": "OCB",
  "970441": "VIB",
  "970437": "HDBank",
  "970454": "VietCapitalBank",
  "970429": "SCB",
  "970431": "Eximbank",
  "970443": "SHB",
  "970414": "Oceanbank",
  "970452": "KienLongBank",
  "970424": "ShinhanBank",
};

const v34InitializedDbs = new WeakSet<object>();
const apiCheckThrottleByOrder = new Map<string, number>();
const driveMp4InFlight = new Map<string, Promise<string | null>>();

// ============================================================================
// PHẦN A: TƯỜNG LỬA CHỐNG XÂM NHẬP, CHUẨN HÓA ALIAS SEO 301 & CHỐNG SOFT-404
// ============================================================================
const ALLOWED_SPA_EXACT_ROUTES = new Set<string>([
  "/", "/bang-gia", "/luyen-bam-may", "/thu-vien", "/tron-de", "/ma-tran", "/de", "/video",
  "/ngan-hang", "/lop-hoc", "/lop-hoc/hoc-sinh", "/ban-khoa-hoc", "/diem-so", "/gop-y",
  "/hoc", "/hoc/hom-nay", "/hoc/hoi-lien", "/hoc/video", "/hoc/tong-quan", "/hoc/tong-quan/cung-co",
  "/hoc/tren-lop", "/hoc/nhiem-vu", "/hoc/vao-lop", "/hoc/nhap-ma", "/hoc/on-tap", "/hoc/thu-vien",
  "/hoc/so-tay-cong-thuc",
  "/chinh-sach/bao-mat-du-lieu", "/chinh-sach/dieu-khoan-giao-dich", "/chinh-sach/thanh-toan",
  "/chinh-sach/hoan-tien-huy-goi", "/chinh-sach/giai-quyet-khieu-nai",
]);
const ALLOWED_SPA_PREFIX_ROUTES: string[] = ["/digital-sat/", "/e/", "/embed/", "/luyen-bam-may/", "/s/", "/shorts/", "/thi/"];

// Bảng điều hướng 301 Permanent Redirect gom các alias người dùng hay gõ về đúng URL chuẩn SEO duy nhất
const SEO_301_ALIASES: Record<string, string> = {
  "/index.html": "/",
  "/index.htm": "/",
  "/home": "/",
  "/trang-chu": "/",
  "/showroom": "/",
  "/banggia": "/bang-gia",
  "/bang-gia-khoa-hoc": "/bang-gia",
  "/pricing": "/bang-gia",
  "/goi-hoc": "/bang-gia",
  "/khoa-hoc": "/bang-gia",
  "/mua-goi": "/bang-gia",
  "/casio": "/luyen-bam-may",
  "/bam-may": "/luyen-bam-may",
  "/may-tinh": "/luyen-bam-may",
  "/may-tinh-casio": "/luyen-bam-may",
  "/chinh-sach": "/chinh-sach/dieu-khoan-giao-dich",
  "/dieu-khoan": "/chinh-sach/dieu-khoan-giao-dich",
  "/bao-mat": "/chinh-sach/bao-mat-du-lieu",
  "/chinh-sach/bao-ve-du-lieu-ca-nhan": "/chinh-sach/bao-mat-du-lieu",
  "/quyen-rieng-tu": "/chinh-sach/bao-mat-du-lieu",
  "/chinh-sach-thanh-toan": "/chinh-sach/thanh-toan",
  "/hoan-tien": "/chinh-sach/hoan-tien-huy-goi",
};

const SEO_PAGE_META: Record<string, { title: string; description: string }> = {
  "/": {
    title: "Học Gì Học Đi — Luyện Đề Tốt Nghiệp THPT, 20 Đề V-ACT, H-SCA, Digital SAT & Toán 10–11–12",
    description:
      "Nền tảng học Toán thích ứng THPT: Phòng học 4 bước SGK & SBT Toán 10–11–12, Kho đề Trường & Sở 2026–2027, 20 Đề V-ACT 134 video, H-SCA ĐHSP, Digital SAT Math và Gia sư AI từng bước.",
  },
  "/bang-gia": {
    title: "Bảng Giá Gói Luyện Đề & Khóa Học Toán 10–11–12 — Học Gì Học Đi",
    description:
      "Bảng giá minh bạch các gói luyện đề Tốt nghiệp THPT 2027, 20 Đề ĐGNL V-ACT ĐHQG TP.HCM, Toán chuyên biệt H-SCA, Digital SAT Math và Khóa Toán 10–11–12 Kết Nối Tri Thức mở khóa tự động qua VietQR.",
  },
  "/luyen-bam-may": {
    title: "Luyện Bấm Máy Tính Casio fx-580VN X & fx-880BTG Thực Chiến — Học Gì Học Đi",
    description:
      "46 chuyên đề video bấm máy tính Casio fx-580VN X và fx-880BTG giải nhanh trắc nghiệm, mệnh đề Đúng/Sai và 4 ô Trả lời ngắn Toán 10–11–12.",
  },
  "/chinh-sach/bao-mat-du-lieu": {
    title: "Chính Sách Bảo Vệ Dữ Liệu Cá Nhân — Học Gì Học Đi",
    description: "Quy định thu thập, bảo mật và quyền của người học đối với dữ liệu cá nhân tại Hộ kinh doanh Học Gì Học Đi.",
  },
  "/chinh-sach/dieu-khoan-giao-dich": {
    title: "Điều Khoản Giao Dịch Chung — Học Gì Học Đi",
    description: "Điều khoản cung cấp dịch vụ học tập và luyện đề trực tuyến trên nền tảng Học Gì Học Đi.",
  },
  "/chinh-sach/thanh-toan": {
    title: "Phương Thức Thanh Toán & Kích Hoạt Tự Động VietQR — Học Gì Học Đi",
    description: "Hướng dẫn thanh toán chuyển khoản VietQR tự động và thông tin tài khoản chính thức của Hộ kinh doanh Học Gì Học Đi.",
  },
  "/chinh-sach/hoan-tien-huy-goi": {
    title: "Chính Sách Đổi Gói, Nâng Cấp & Hoàn Tiền — Học Gì Học Đi",
    description: "Quy định khấu trừ ví trải nghiệm, nâng cấp gói học và chính sách hoàn tiền minh bạch tại Học Gì Học Đi.",
  },
};

// Bộ đếm IP quét lỗ hổng: >= 8 lần chạm bẫy scanner trong 5 phút -> khóa IP 15 phút (429)
const scannerHitsByIp = new Map<string, { hits: number[]; blockedUntil: number }>();
const SCANNER_WINDOW_MS = 5 * 60 * 1000;
const SCANNER_BLOCK_MS = 15 * 60 * 1000;
const SCANNER_MAX_HITS = 8;

const INTRUSION_PATH_REGEX = new RegExp(
  [
    "(?:^|/)(?:\\.env|\\.git|\\.svn|\\.hg|\\.aws|\\.ssh|\\.docker|\\.htaccess|\\.htpasswd|\\.DS_Store|\\.vscode|\\.idea)(?:$|/|\\.)",
    "\\.(?:php\\d?|phtml|asp|aspx|jsp|jspx|cgi|pl|sh|bash|py|rb|sql|sqlite\\d?|db|db-wal|db-shm|bak|old|orig|swp|log|ini|conf|yaml|yml|toml|pem|key|crt)(?:$|[.?])",
    "^/(?:wp-admin|wp-login|wp-content|wp-includes|xmlrpc|phpmyadmin|pma|myadmin|adminer|mysql|cgi-bin|actuator|boaform|HNAP1|GponForm|Autodiscover|ecp|owa|telescope|debug|_ignition|vendor/phpunit|docker-compose|Dockerfile|package\\.json|tsconfig\\.json|bun\\.lock)(?:$|/|\\.)",
  ].join("|"),
  "i",
);

export const BASE_SECURITY_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "SAMEORIGIN",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(self), microphone=(self), geolocation=(self), payment=(self)",
};

export function withSecurityHeadersV34(resp: Response, extra?: Record<string, string>): Response {
  const h = new Headers(resp.headers);
  for (const [k, v] of Object.entries(BASE_SECURITY_HEADERS)) {
    if (!h.has(k)) h.set(k, v);
  }
  if (extra) {
    for (const [k, v] of Object.entries(extra)) h.set(k, v);
  }
  return new Response(resp.body, { status: resp.status, statusText: resp.statusText, headers: h });
}

function recordScannerStrike(ip: string): boolean {
  const now = Date.now();
  const entry = scannerHitsByIp.get(ip) ?? { hits: [], blockedUntil: 0 };
  if (entry.blockedUntil > now) return true;
  entry.hits = entry.hits.filter((t) => now - t < SCANNER_WINDOW_MS);
  entry.hits.push(now);
  if (entry.hits.length >= SCANNER_MAX_HITS) {
    entry.blockedUntil = now + SCANNER_BLOCK_MS;
    scannerHitsByIp.set(ip, entry);
    return true;
  }
  scannerHitsByIp.set(ip, entry);
  if (scannerHitsByIp.size > 5000) {
    for (const [k, v] of scannerHitsByIp) {
      if (v.blockedUntil < now && v.hits.every((t) => now - t >= SCANNER_WINDOW_MS)) {
        scannerHitsByIp.delete(k);
      }
    }
  }
  return false;
}

export function isIpTemporarilyBlockedByFirewall(ip: string): boolean {
  const entry = scannerHitsByIp.get(ip);
  return Boolean(entry && entry.blockedUntil > Date.now());
}

/**
 * Kiểm tra sớm ở đầu Bun.serve.fetch(req):
 * - Chặn IP đang bị khóa tạm do quét lỗ hổng (429)
 * - Chặn mọi đường dẫn dò tệp nhạy cảm / Path Traversal / CMS scanner (403, 0 byte)
 * - Chặn sai phương thức GET trên các cổng chỉ nhận POST như /sepay-webhook, /sepay-pg-ipn, /actions, /owner/* (405)
 * - Điều hướng 301 chuẩn SEO cho dấu gạch chéo cuối & các alias thân thiện (/banggia -> /bang-gia, /casio -> /luyen-bam-may)
 */
export function interceptSecurityAndSeoPreRoutingV34(
  req: Request,
  url: URL,
  ip: string,
): Response | null {
  if (isIpTemporarilyBlockedByFirewall(ip)) {
    return new Response("Too Many Requests", {
      status: 429,
      headers: {
        ...BASE_SECURITY_HEADERS,
        "retry-after": "900",
        "cache-control": "no-store",
        "x-robots-tag": "noindex, nofollow",
      },
    });
  }

  const rawPath = url.pathname;
  const rawUrlLower = decodeURIComponentSafe(rawPath + url.search).toLowerCase();

  // 1) Chặn Path Traversal, Null-byte, SQLi/XSS thô trên URL & Scanner thăm dò tệp nhạy cảm
  if (
    rawPath.includes("..") ||
    rawUrlLower.includes("..") ||
    rawUrlLower.includes("\0") ||
    rawUrlLower.includes("<script") ||
    INTRUSION_PATH_REGEX.test(rawPath)
  ) {
    const blockedNow = recordScannerStrike(ip);
    return new Response(null, {
      status: blockedNow ? 429 : 403,
      headers: {
        ...BASE_SECURITY_HEADERS,
        "cache-control": "public, max-age=3600",
        "x-robots-tag": "noindex, nofollow, noarchive",
      },
    });
  }

  // 2) Cổng chỉ nhận POST (/sepay-webhook, /sepay-pg-ipn, /actions, /owner/*): trả 405 rõ ràng khi gõ GET trên trình duyệt
  if (req.method === "GET" || req.method === "HEAD") {
    if (rawPath === "/sepay-webhook" || rawPath === "/sepay-pg-ipn") {
      return new Response(
        req.method === "HEAD"
          ? null
          : JSON.stringify({
              ok: true,
              endpoint: rawPath,
              methodRequired: "POST",
              message:
                "Cổng nhận biến động thanh toán tự động SePay đang hoạt động bình thường (chỉ tiếp nhận bản tin POST có chữ ký bảo mật từ máy chủ SePay).",
            }),
        {
          status: 405,
          headers: {
            ...BASE_SECURITY_HEADERS,
            allow: "POST",
            "content-type": "application/json; charset=utf-8",
            "cache-control": "no-store",
            "x-robots-tag": "noindex, nofollow",
          },
        },
      );
    }

    if (
      rawPath === "/actions" ||
      rawPath === "/owner/login" ||
      rawPath === "/owner/setup" ||
      rawPath === "/owner/logout"
    ) {
      return new Response(
        req.method === "HEAD" ? null : JSON.stringify({ error: "Method Not Allowed" }),
        {
          status: 405,
          headers: {
            ...BASE_SECURITY_HEADERS,
            allow: "POST",
            "content-type": "application/json; charset=utf-8",
            "cache-control": "no-store",
            "x-robots-tag": "noindex, nofollow",
          },
        },
      );
    }

    // 3) Chuẩn hóa SEO 301: bỏ dấu '/' dư ở cuối & gom các alias dễ nhớ về đúng URL chuẩn
    const noTrailing = rawPath.length > 1 ? rawPath.replace(/\/+$/, "") : "/";
    const lowerClean = noTrailing.toLowerCase();
    const aliasTarget = SEO_301_ALIASES[lowerClean];
    if (aliasTarget && aliasTarget !== rawPath) {
      return new Response(null, {
        status: 301,
        headers: {
          ...BASE_SECURITY_HEADERS,
          location: `${aliasTarget}${url.search}`,
          "cache-control": "public, max-age=3600",
        },
      });
    }
    if (
      noTrailing !== rawPath &&
      !rawPath.startsWith("/casio-proxy/") &&
      !rawPath.startsWith("/media/") &&
      !rawPath.startsWith("/assets/")
    ) {
      return new Response(null, {
        status: 301,
        headers: {
          ...BASE_SECURITY_HEADERS,
          location: `${noTrailing}${url.search}`,
          "cache-control": "public, max-age=3600",
        },
      });
    }
  }

  return null;
}

function decodeURIComponentSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export function isLegitimateSpaRouteV34(pathname: string): boolean {
  if (ALLOWED_SPA_EXACT_ROUTES.has(pathname)) return true;
  for (const prefix of ALLOWED_SPA_PREFIX_ROUTES) {
    if (pathname.startsWith(prefix)) {
      const rest = pathname.slice(prefix.length);
      if (/^[A-Za-z0-9._~/-]{1,120}$/.test(rest) && !rest.includes("..")) {
        return true;
      }
    }
  }
  return false;
}

function escapeHtmlAttr(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function injectSeoCanonicalAndMetaIntoIndexHtml(
  baseHtml: string,
  req: Request,
  url: URL,
): string {
  void req;
  const origin = (process.env.PUBLIC_ORIGIN || "https://hocgihocdi.online").replace(/\/+$/, "");
  const canonicalUrl = `${origin.replace(/\/+$/, "")}${url.pathname === "/" ? "/" : url.pathname}`;
  const pageMeta = SEO_PAGE_META[url.pathname];

  let html = baseHtml;
  const canonicalTag = `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`;
  if (/<link\s+rel=["']canonical["'][^>]*>/i.test(html)) {
    html = html.replace(/<link\s+rel=["']canonical["'][^>]*>/i, canonicalTag);
  } else {
    html = html.replace("</head>", `  ${canonicalTag}\n</head>`);
  }

  if (pageMeta) {
    const safeTitle = escapeHtmlAttr(pageMeta.title);
    const safeDesc = escapeHtmlAttr(pageMeta.description);
    if (/<title>[\s\S]*?<\/title>/i.test(html)) {
      html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
    }
    const descTag = `<meta name="description" content="${safeDesc}" />`;
    if (/<meta\s+name=["']description["'][^>]*>/i.test(html)) {
      html = html.replace(/<meta\s+name=["']description["'][^>]*>/i, descTag);
    } else {
      html = html.replace("</head>", `  ${descTag}\n</head>`);
    }
  }
  return html;
}

export function buildBranded404ResponseV34(req: Request, pathname: string): Response {
  if (pathname.startsWith("/api/") || pathname.startsWith("/owner/")) {
    return new Response(req.method === "HEAD" ? null : JSON.stringify({ error: "Not Found", path: pathname }), {
      status: 404,
      headers: {
        ...BASE_SECURITY_HEADERS,
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        "x-robots-tag": "noindex, nofollow",
      },
    });
  }

  const safePath = escapeHtmlAttr(pathname.slice(0, 120));
  const html404 = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>404 — Không tìm thấy trang | Học Gì Học Đi</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: #f8fafc; color: #0f172a; display: flex; min-height: 100vh; align-items: center; justify-content: center; padding: 20px; }
    .card { max-width: 520px; width: 100%; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 22px; padding: 28px; box-shadow: 0 16px 40px rgba(15,23,42,0.07); text-align: center; }
    .logo { width: 48px; height: 48px; border-radius: 14px; background: #2563eb; color: #ffffff; font-weight: 900; font-size: 24px; display: inline-flex; align-items: center; justify-content: center; margin-bottom: 12px; }
    h1 { margin: 0 0 8px; font-size: 22px; font-weight: 900; }
    p { margin: 0 0 18px; font-size: 14.5px; color: #475569; line-height: 1.55; }
    code { background: #f1f5f9; padding: 2px 7px; border-radius: 6px; font-size: 13px; color: #dc2626; }
    .links { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; }
    a { text-decoration: none; padding: 10px 16px; border-radius: 12px; font-weight: 800; font-size: 13.5px; }
    a.pri { background: #2563eb; color: #ffffff; }
    a.sec { background: #f1f5f9; color: #1e293b; border: 1px solid #cbd5e1; }
  </style>
</head>
<body>
  <main class="card">
    <div class="logo">∑</div>
    <h1>Không tìm thấy đường dẫn này (404)</h1>
    <p>Đường dẫn <code>${safePath}</code> không tồn tại trên hệ thống <b>Học Gì Học Đi</b>. Hãy chọn một trong các lối tắt chính thức bên dưới:</p>
    <div class="links">
      <a class="pri" href="/">Về Mặt tiền Trang chủ</a>
      <a class="sec" href="/bang-gia">Xem Bảng giá gói học</a>
      <a class="sec" href="/luyen-bam-may">Luyện bấm máy Casio</a>
    </div>
  </main>
</body>
</html>`;

  return new Response(req.method === "HEAD" ? null : html404, {
    status: 404,
    headers: {
      ...BASE_SECURITY_HEADERS,
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex, nofollow",
    },
  });
}

// ============================================================================
// PHẦN B: XỬ LÝ VIDEO GOOGLE DRIVE MP4 & HỆ SINH THÁI SEPAY V3.4
// ============================================================================
function dbRun(db: unknown, q: ReturnType<typeof sql>): void {
  const d = db as AnySqlDb;
  if (typeof d?.run === "function") d.run(q);
}

function dbAll<T = Record<string, unknown>>(db: unknown, q: ReturnType<typeof sql>): T[] {
  const d = db as AnySqlDb;
  if (typeof d?.all === "function") return d.all<T>(q) ?? [];
  return [];
}

function tableExists(db: unknown, name: string): boolean {
  return Boolean(
    dbAll<{ name: string }>(
      db,
      sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ${name} LIMIT 1`,
    )[0],
  );
}

export function extractGoogleDriveFileId(rawUrl: string | null | undefined): string | null {
  const s = String(rawUrl ?? "").trim();
  if (!s) return null;
  const m1 = /\/api\/media\/drive-mp4\/([A-Za-z0-9_-]{20,60})/.exec(s);
  if (m1?.[1]) return m1[1];
  if (!s.includes("drive.google.com") && !s.includes("drive.usercontent.google.com")) {
    return null;
  }
  const m2 = /\/file\/d\/([A-Za-z0-9_-]{20,60})/.exec(s);
  if (m2?.[1]) return m2[1];
  const m3 = /[?&]id=([A-Za-z0-9_-]{20,60})/.exec(s);
  if (m3?.[1]) return m3[1];
  return null;
}

export function resolveVietQrBankSlug(bankBin: string, bankName: string): string {
  const cleanBin = String(bankBin || "").replace(/\D+/g, "");
  if (cleanBin && BIN_TO_VIETQR_BANK[cleanBin]) {
    return BIN_TO_VIETQR_BANK[cleanBin]!;
  }
  const lower = String(bankName || "").toLowerCase();
  if (lower.includes("mb")) return "MBBank";
  if (lower.includes("vietcombank") || lower.includes("vcb")) return "Vietcombank";
  if (lower.includes("vietin")) return "VietinBank";
  if (lower.includes("bidv")) return "BIDV";
  if (lower.includes("techcom")) return "Techcombank";
  if (lower.includes("acb")) return "ACB";
  if (lower.includes("vpbank")) return "VPBank";
  if (lower.includes("tpbank")) return "TPBank";
  if (lower.includes("sacom")) return "Sacombank";
  if (lower.includes("agri")) return "Agribank";
  return cleanBin || bankName.replace(/\s+/g, "") || "MBBank";
}

export function ensureV34SchemaAndHygiene(db: unknown): void {
  if (!db || typeof db !== "object") return;
  if (v34InitializedDbs.has(db)) return;
  v34InitializedDbs.add(db);

  try {
    dbRun(
      db,
      sql`
        CREATE TABLE IF NOT EXISTS order_invoice_requests (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          order_code TEXT NOT NULL UNIQUE,
          buyer_name TEXT NOT NULL DEFAULT '',
          tax_code TEXT NOT NULL DEFAULT '',
          address TEXT NOT NULL DEFAULT '',
          receiver_email TEXT NOT NULL DEFAULT '',
          einvoice_status TEXT NOT NULL DEFAULT 'pending',
          einvoice_tracking_code TEXT NOT NULL DEFAULT '',
          einvoice_tracking_url TEXT NOT NULL DEFAULT '',
          einvoice_error TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        )
      `,
    );
  } catch {}

}

function resolveDriveCacheDir(standaloneDir: string): string {
  const candidates = [
    join(standaloneDir, "blobs", "drive-mp4-cache"),
    "/srv/hoc-toan/blobs/drive-mp4-cache",
    "/app/blobs/drive-mp4-cache",
    join(standaloneDir, "data", "drive-mp4-cache"),
  ];
  for (const dir of candidates) {
    try {
      mkdirSync(dir, { recursive: true });
      return dir;
    } catch {}
  }
  return "/tmp";
}

export async function ensureGoogleDriveMp4CachedOnDisk(
  standaloneDir: string,
  driveFileId: string,
): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{20,60}$/.test(driveFileId)) return null;
  const cacheDir = resolveDriveCacheDir(standaloneDir);
  const destPath = join(cacheDir, `${driveFileId}.mp4`);

  try {
    if (existsSync(destPath) && statSync(destPath).size >= 50_000) {
      return destPath;
    }
  } catch {}

  const existingJob = driveMp4InFlight.get(driveFileId);
  if (existingJob) return existingJob;

  const job = (async (): Promise<string | null> => {
    const candidateUrls = [
      `https://drive.usercontent.google.com/download?id=${driveFileId}&export=download&confirm=t`,
      `https://drive.google.com/uc?export=download&id=${driveFileId}&confirm=t`,
    ];
    for (const dlUrl of candidateUrls) {
      try {
        const res = await fetch(dlUrl, {
          redirect: "follow",
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; HocGiHocDi-MediaStreamer/3.4)",
          },
          signal: AbortSignal.timeout(30_000),
        });
        if (!res.ok || !res.body) continue;
        const declared = Number(res.headers.get("content-length") ?? "0");
        if (declared > 600_000_000) continue;
        const tmpPath = `${destPath}.part.${process.pid}.${Date.now()}.tmp`;
        const writer = Bun.file(tmpPath).writer();
        const reader = res.body.getReader();
        let total = 0;
        let head = Buffer.alloc(0);
        let tooLarge = false;
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!value) continue;
            total += value.byteLength;
            if (total > 600_000_000) { tooLarge = true; break; }
            if (head.length < 16) head = Buffer.concat([head, Buffer.from(value.subarray(0, 16 - head.length))]);
            writer.write(value);
          }
        } finally {
          await writer.end();
        }
        const isMp4 = head.length >= 8 && head.subarray(4, 8).toString("ascii") === "ftyp";
        if (tooLarge || total < 50_000 || !isMp4) {
          try { const { unlinkSync } = await import("node:fs"); unlinkSync(tmpPath); } catch {}
          continue;
        }
        renameSync(tmpPath, destPath);
        return destPath;
      } catch {}
    }
    return null;
  })();

  driveMp4InFlight.set(driveFileId, job);
  try {
    return await job;
  } finally {
    driveMp4InFlight.delete(driveFileId);
  }
}

export function isAuthorizedDriveVideoId(db: unknown, driveFileId: string): boolean {
  if (!/^[A-Za-z0-9_-]{20,60}$/.test(driveFileId)) return false;
  ensureV34SchemaAndHygiene(db);
  const pattern = `%${driveFileId}%`;
  if (tableExists(db, "solution_videos")) {
    const hit = dbAll<{ id: number }>(
      db,
      sql`SELECT id FROM solution_videos WHERE visibility = 'public' AND (video_url LIKE ${pattern} OR video_blob_key LIKE ${pattern}) LIMIT 1`,
    )[0];
    if (hit) return true;
  }
  if (tableExists(db, "lessons") && tableExists(db, "courses")) {
    const hit2 = dbAll<{ id: number }>(
      db,
      sql`
        SELECT l.id FROM lessons l
        INNER JOIN courses c ON c.id = l.course_id
        WHERE c.status = 'published' AND c.storefront_shelf != 'none'
          AND (l.video_url LIKE ${pattern} OR l.video_blob_key LIKE ${pattern})
        LIMIT 1
      `,
    )[0];
    if (hit2) return true;
  }
  return false;
}

export function schedulePrewarmPreviewVideosV34(db: unknown, standaloneDir: string): void {
  const timer = setTimeout(async () => {
    try {
      ensureV34SchemaAndHygiene(db);
      if (!tableExists(db, "solution_videos")) return;
      const rows = dbAll<{ video_url: string }>(
        db,
        sql`
          SELECT DISTINCT video_url
          FROM solution_videos
          WHERE video_url LIKE '/api/media/drive-mp4/%' OR video_url LIKE '%drive.google.com%'
          ORDER BY id ASC
          LIMIT 16
        `,
      );
      for (const r of rows) {
        const fid = extractGoogleDriveFileId(r.video_url);
        if (fid) {
          await ensureGoogleDriveMp4CachedOnDisk(standaloneDir, fid);
        }
      }
    } catch {}
  }, 5000);
  if (typeof (timer as unknown as { unref?: () => void }).unref === "function") {
    (timer as unknown as { unref: () => void }).unref();
  }
}

export function serveLocalMp4WithIosByteRange(
  req: Request,
  filePath: string,
  contentType = "video/mp4",
  cacheControl = "private, max-age=3600",
): Response {
  const file = Bun.file(filePath);
  const size = file.size;
  const baseHeaders: Record<string, string> = {
    ...BASE_SECURITY_HEADERS,
    "content-type": contentType || "video/mp4",
    "accept-ranges": "bytes",
    "cache-control": cacheControl,
  };
  const range = req.headers.get("range");
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (m && (m[1] !== "" || m[2] !== "")) {
      let start: number;
      let end: number;
      if (m[1] === "") {
        const suffix = Number(m[2]);
        start = Math.max(0, size - suffix);
        end = size - 1;
      } else {
        start = Number(m[1]);
        end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
      }
      if (Number.isFinite(start) && Number.isFinite(end) && start <= end && start < size) {
        return new Response(req.method === "HEAD" ? null : file.slice(start, end + 1), {
          status: 206,
          headers: {
            ...baseHeaders,
            "content-length": String(end - start + 1),
            "content-range": `bytes ${start}-${end}/${size}`,
          },
        });
      }
      return new Response("range not satisfiable", {
        status: 416,
        headers: { ...baseHeaders, "content-range": `bytes */${size}` },
      });
    }
  }
  return new Response(req.method === "HEAD" ? null : file, {
    status: 200,
    headers: { ...baseHeaders, "content-length": String(size) },
  });
}

export async function resolveAndStreamSolutionVideoV34(opts: {
  req: Request;
  standaloneDir: string;
  rtBlobs: {
    resolve: (key: string, opts?: { exp?: string; sig?: string }) => { path: string; meta: { contentType: string; sizeBytes: number } } | null;
    getUrl: (key: string, opts?: { expiresInSeconds?: number; public?: boolean }) => Promise<string>;
  };
  blobKey: string | null;
  videoUrl: string | null;
}): Promise<Response> {
  const { req, standaloneDir, rtBlobs, blobKey, videoUrl } = opts;

  const tryDiskCandidates = (rawRel: string): string | null => {
    const clean = rawRel.replace(/^\/+/, "").replace(/\\/g, "/");
    if (!clean || clean.includes("..") || !clean.toLowerCase().endsWith(".mp4")) return null;
    const roots = [standaloneDir, "/srv/hoc-toan", "/app"];
    for (const r of roots) {
      const blobsRoot = resolve(r, "blobs");
      const rels = [
        clean.replace(/^blobs\//, ""),
        clean.replace(/^lesson-videos\//, "lesson-videos/"),
        clean.replace(/^casio-videos\//, "casio-videos/"),
      ];
      for (const rel of rels) {
        const c = resolve(blobsRoot, rel);
        if (!c.startsWith(blobsRoot + "/")) continue;
        try {
          if (existsSync(c) && statSync(c).isFile()) return c;
        } catch {}
      }
    }
    return null;
  };

  const driveIdFromUrl = extractGoogleDriveFileId(videoUrl) || extractGoogleDriveFileId(blobKey);
  if (driveIdFromUrl) {
    const cachedMp4 = await ensureGoogleDriveMp4CachedOnDisk(standaloneDir, driveIdFromUrl);
    if (cachedMp4) {
      return serveLocalMp4WithIosByteRange(req, cachedMp4, "video/mp4", "private, max-age=86400");
    }
  }

  if (blobKey) {
    try {
      const signed = await rtBlobs.getUrl(blobKey, { expiresInSeconds: 1800 });
      if (signed) {
        const u = new URL(signed, "http://localhost");
        const rawKey = decodeURIComponent(u.pathname.replace(/^\/media\//, ""));
        const hit = rtBlobs.resolve(rawKey, {
          exp: u.searchParams.get("exp") ?? undefined,
          sig: u.searchParams.get("sig") ?? undefined,
        });
        if (hit && existsSync(hit.path)) {
          return serveLocalMp4WithIosByteRange(req, hit.path, hit.meta.contentType || "video/mp4");
        }
      }
    } catch {}
    const diskHit = tryDiskCandidates(blobKey);
    if (diskHit) {
      return serveLocalMp4WithIosByteRange(req, diskHit, "video/mp4");
    }
  }

  if (videoUrl) {
    const trimmed = videoUrl.trim();
    if (trimmed.startsWith("/media/")) {
      const keyPart = decodeURIComponent(trimmed.slice("/media/".length).split("?")[0] ?? "");
      try {
        const signed = await rtBlobs.getUrl(keyPart, { expiresInSeconds: 1800 });
        const u = new URL(signed, "http://localhost");
        const hit = rtBlobs.resolve(keyPart, {
          exp: u.searchParams.get("exp") ?? undefined,
          sig: u.searchParams.get("sig") ?? undefined,
        });
        if (hit && existsSync(hit.path)) {
          return serveLocalMp4WithIosByteRange(req, hit.path, hit.meta.contentType || "video/mp4");
        }
      } catch {}
      const diskHit = tryDiskCandidates(keyPart);
      if (diskHit) return serveLocalMp4WithIosByteRange(req, diskHit, "video/mp4");
    }
    if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
      const diskHit = tryDiskCandidates(trimmed);
      if (diskHit) return serveLocalMp4WithIosByteRange(req, diskHit, "video/mp4", "public, max-age=86400");
    }
    if (trimmed.includes("drive.google.com") || trimmed.includes("drive.usercontent.google.com")) {
      return new Response("video upstream unavailable", { status: 502 });
    }
    if (trimmed.startsWith("https://")) {
      return Response.redirect(trimmed, 302);
    }
  }

  return new Response("not found", { status: 404 });
}

export interface SepayPgFormPayload {
  enabled: boolean;
  actionUrl: string;
  fields: Record<string, string>;
}

export function buildSepayPgCheckoutFormForOrder(
  db: unknown,
  opts: {
    orderCode: string;
    amountVnd: number;
    description: string;
    originUrl: string;
  },
): SepayPgFormPayload {
  const pg = getEffectiveSepayPgConfig(db);
  const merchantId = String(pg?.merchantId ?? process.env.SEPAY_PG_MERCHANT_ID ?? "").trim();
  const secretKey = String(pg?.secretKey ?? process.env.SEPAY_PG_SECRET_KEY ?? "").trim();
  if (!merchantId || !secretKey) {
    return {
      enabled: false,
      actionUrl: "https://pay.sepay.vn/v1/checkout/init",
      fields: {},
    };
  }
  const cleanOrigin = opts.originUrl.replace(/\/+$/, "") || "https://hocgihocdi.online";
  const unsignedFields: Record<string, string> = {
    merchant: merchantId,
    currency: "VND",
    order_amount: String(Math.max(1000, Math.round(opts.amountVnd))),
    operation: "PURCHASE",
    order_description: opts.description.slice(0, 120),
    order_invoice_number: opts.orderCode,
    success_url: `${cleanOrigin}/?paid_order=${encodeURIComponent(opts.orderCode)}`,
    error_url: `${cleanOrigin}/?payment_error=${encodeURIComponent(opts.orderCode)}`,
    cancel_url: `${cleanOrigin}/`,
  };
  const signedString = Object.entries(unsignedFields)
    .map(([k, v]) => `${k}=${v}`)
    .join(",");
  const signature = createHmac("sha256", secretKey).update(signedString, "utf8").digest("base64");
  return {
    enabled: true,
    actionUrl: "https://pay.sepay.vn/v1/checkout/init",
    fields: {
      ...unsignedFields,
      signature,
    },
  };
}

export async function checkSepayTransactionsApiForOrder(
  db: unknown,
  opts: { orderCode: string; expectedAmountVnd: number; force?: boolean },
): Promise<{ checked: boolean; matched: boolean; txId: string | null; amountIn: number }> {
  const token = (process.env.SEPAY_API_TOKEN ?? "").trim();
  if (!token) {
    return { checked: false, matched: false, txId: null, amountIn: 0 };
  }
  const codeUpper = opts.orderCode.trim().toUpperCase();
  const now = Date.now();
  const lastCheck = apiCheckThrottleByOrder.get(codeUpper) ?? 0;
  if (!opts.force && now - lastCheck < 12_000) {
    return { checked: false, matched: false, txId: null, amountIn: 0 };
  }
  apiCheckThrottleByOrder.set(codeUpper, now);

  try {
    const bank = resolveUnifiedOwnerBank(db);
    const accParam = bank.accountNumber ? `&account_number=${encodeURIComponent(bank.accountNumber)}` : "";
    const res = await fetch(`https://my.sepay.vn/userapi/transactions/list?limit=25${accParam}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) {
      return { checked: true, matched: false, txId: null, amountIn: 0 };
    }
    const data = (await res.json()) as {
      transactions?: Array<{
        id?: string | number;
        amount_in?: string | number;
        transaction_content?: string;
        code?: string | null;
      }>;
    };
    const list = Array.isArray(data?.transactions) ? data.transactions : [];
    let sumIn = 0;
    let firstTxId: string | null = null;
    for (const tx of list) {
      const content = `${tx.code ?? ""} ${tx.transaction_content ?? ""}`.toUpperCase();
      const amtIn = Number(tx.amount_in ?? 0);
      if (amtIn > 0 && content.includes(codeUpper)) {
        sumIn += amtIn;
        if (!firstTxId && tx.id !== undefined) firstTxId = `sepay_api_${tx.id}`;
      }
    }
    if (sumIn >= opts.expectedAmountVnd && firstTxId) {
      return { checked: true, matched: true, txId: firstTxId, amountIn: sumIn };
    }
    return { checked: true, matched: false, txId: null, amountIn: sumIn };
  } catch {
    return { checked: true, matched: false, txId: null, amountIn: 0 };
  }
}

export async function saveInvoiceRequestAndMaybeCreateSepayEInvoice(
  db: unknown,
  opts: {
    orderCode: string;
    buyerName: string;
    taxCode?: string;
    address?: string;
    receiverEmail: string;
    itemName: string;
    amountVnd: number;
    isOrderPaid: boolean;
  },
): Promise<{
  saved: true;
  einvoiceStatus: string;
  trackingCode: string;
  trackingUrl: string;
}> {
  ensureV34SchemaAndHygiene(db);
  const now = Date.now();
  const code = opts.orderCode.trim().toUpperCase();
  const buyerName = opts.buyerName.trim();
  const taxCode = (opts.taxCode ?? "").trim();
  const address = (opts.address ?? "").trim();
  const receiverEmail = opts.receiverEmail.trim().toLowerCase();

  dbRun(
    db,
    sql`
      INSERT INTO order_invoice_requests (
        order_code, buyer_name, tax_code, address, receiver_email,
        einvoice_status, created_at, updated_at
      ) VALUES (
        ${code}, ${buyerName}, ${taxCode}, ${address}, ${receiverEmail},
        'pending', ${now}, ${now}
      )
      ON CONFLICT(order_code) DO UPDATE SET
        buyer_name = excluded.buyer_name,
        tax_code = excluded.tax_code,
        address = excluded.address,
        receiver_email = excluded.receiver_email,
        updated_at = excluded.updated_at
    `,
  );

  const einvoiceToken = (process.env.SEPAY_EINVOICE_TOKEN ?? "").trim();
  const providerAccountId = (process.env.SEPAY_EINVOICE_PROVIDER_ACCOUNT_ID ?? "").trim();
  if (!einvoiceToken || !providerAccountId || !opts.isOrderPaid) {
    return {
      saved: true,
      einvoiceStatus: "pending",
      trackingCode: "",
      trackingUrl: "",
    };
  }

  try {
    const isoNow = new Date(now + 7 * 3600_000).toISOString().replace("T", " ").slice(0, 19);
    const payload = {
      template_code: (process.env.SEPAY_EINVOICE_TEMPLATE_CODE ?? "2").trim(),
      invoice_series: (process.env.SEPAY_EINVOICE_SERIES ?? "C26HKD").trim(),
      issued_date: isoNow,
      currency: "VND",
      provider_account_id: providerAccountId,
      buyer: {
        name: buyerName,
        ...(taxCode ? { tax_code: taxCode } : {}),
        ...(address ? { address } : {}),
        email: receiverEmail,
      },
      items: [
        {
          line_number: 1,
          line_type: 1,
          item_code: code,
          item_name: opts.itemName.slice(0, 200),
          unit: "gói",
          quantity: 1,
          unit_price: Math.round(opts.amountVnd),
        },
      ],
      is_draft: process.env.SEPAY_EINVOICE_AUTO_ISSUE !== "1",
    };

    const res = await fetch("https://einvoice-api.sepay.vn/v1/invoices/create", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${einvoiceToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(6000),
    });
    const jsonOut = (await res.json().catch(() => ({}))) as {
      data?: { tracking_code?: string; tracking_url?: string };
      message?: string;
    };
    if (res.ok && jsonOut?.data) {
      const st = payload.is_draft ? "draft_created" : "issued";
      const tCode = String(jsonOut.data.tracking_code ?? "");
      const tUrl = String(jsonOut.data.tracking_url ?? "");
      dbRun(
        db,
        sql`
          UPDATE order_invoice_requests
          SET einvoice_status = ${st},
              einvoice_tracking_code = ${tCode},
              einvoice_tracking_url = ${tUrl},
              einvoice_error = '',
              updated_at = ${Date.now()}
          WHERE order_code = ${code}
        `,
      );
      return { saved: true, einvoiceStatus: st, trackingCode: tCode, trackingUrl: tUrl };
    }
    const errMsg = String(jsonOut?.message ?? `HTTP ${res.status}`).slice(0, 240);
    dbRun(
      db,
      sql`UPDATE order_invoice_requests SET einvoice_error = ${errMsg}, updated_at = ${Date.now()} WHERE order_code = ${code}`,
    );
  } catch (err) {
    const errMsg = (err instanceof Error ? err.message : "Lỗi kết nối eInvoice").slice(0, 240);
    dbRun(
      db,
      sql`UPDATE order_invoice_requests SET einvoice_error = ${errMsg}, updated_at = ${Date.now()} WHERE order_code = ${code}`,
    );
  }

  return { saved: true, einvoiceStatus: "pending", trackingCode: "", trackingUrl: "" };
}

export function getShowroomOrdersAdminSummary(db: unknown) {
  ensureV34SchemaAndHygiene(db);
  if (!tableExists(db, "orders")) {
    return {
      todayRevenueVnd: 0,
      last30dRevenueVnd: 0,
      totalPaidRevenueVnd: 0,
      paidCount: 0,
      pendingCount: 0,
      invoicePendingCount: 0,
      sepayApiTokenConfigured: Boolean((process.env.SEPAY_API_TOKEN ?? "").trim()),
      sepayEInvoiceConfigured: Boolean((process.env.SEPAY_EINVOICE_TOKEN ?? "").trim()),
      orders: [],
    };
  }
  const now = Date.now();
  const vnOffset = 7 * 3600_000;
  const startOfTodayVnMs = Math.floor((now + vnOffset) / 86_400_000) * 86_400_000 - vnOffset;
  const thirtyDaysAgoMs = now - 30 * 86_400_000;

  const stats = dbAll<{
    today_rev: number;
    d30_rev: number;
    all_rev: number;
    paid_cnt: number;
    pending_cnt: number;
  }>(
    db,
    sql`
      SELECT
        COALESCE(SUM(CASE WHEN status = 'paid' AND updated_at >= ${startOfTodayVnMs} THEN amount_vnd ELSE 0 END), 0) AS today_rev,
        COALESCE(SUM(CASE WHEN status = 'paid' AND updated_at >= ${thirtyDaysAgoMs} THEN amount_vnd ELSE 0 END), 0) AS d30_rev,
        COALESCE(SUM(CASE WHEN status = 'paid' THEN amount_vnd ELSE 0 END), 0) AS all_rev,
        COALESCE(SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END), 0) AS paid_cnt,
        COALESCE(SUM(CASE WHEN status != 'paid' THEN 1 ELSE 0 END), 0) AS pending_cnt
      FROM orders
    `,
  )[0];

  const invPending =
    dbAll<{ cnt: number }>(
      db,
      sql`SELECT COUNT(*) AS cnt FROM order_invoice_requests WHERE einvoice_status = 'pending'`,
    )[0]?.cnt ?? 0;

  const rows = dbAll<{
    id: number;
    order_code: string;
    learner_name: string;
    learner_email: string;
    amount_vnd: number;
    status: string;
    course_id: number;
    bundle_id: number | null;
    created_at: number;
    updated_at: number;
    course_title: string | null;
    bundle_title: string | null;
    inv_buyer_name: string | null;
    inv_tax_code: string | null;
    inv_address: string | null;
    inv_email: string | null;
    inv_status: string | null;
  }>(
    db,
    sql`
      SELECT
        o.id,
        o.order_code,
        o.learner_name,
        o.learner_email,
        o.amount_vnd,
        o.status,
        o.course_id,
        o.bundle_id,
        o.created_at,
        o.updated_at,
        c.title AS course_title,
        pb.title AS bundle_title,
        ir.buyer_name AS inv_buyer_name,
        ir.tax_code AS inv_tax_code,
        ir.address AS inv_address,
        ir.receiver_email AS inv_email,
        ir.einvoice_status AS inv_status
      FROM orders o
      LEFT JOIN courses c ON c.id = o.course_id
      LEFT JOIN product_bundles pb ON pb.id = o.bundle_id
      LEFT JOIN order_invoice_requests ir ON ir.order_code = o.order_code
      ORDER BY o.id DESC
      LIMIT 80
    `,
  );

  return {
    todayRevenueVnd: Number(stats?.today_rev ?? 0),
    last30dRevenueVnd: Number(stats?.d30_rev ?? 0),
    totalPaidRevenueVnd: Number(stats?.all_rev ?? 0),
    paidCount: Number(stats?.paid_cnt ?? 0),
    pendingCount: Number(stats?.pending_cnt ?? 0),
    invoicePendingCount: Number(invPending),
    sepayApiTokenConfigured: Boolean((process.env.SEPAY_API_TOKEN ?? "").trim()),
    sepayEInvoiceConfigured: Boolean((process.env.SEPAY_EINVOICE_TOKEN ?? "").trim()),
    orders: rows.map((r) => ({
      id: r.id,
      orderCode: r.order_code,
      learnerName: r.learner_name,
      learnerEmail: r.learner_email,
      amountVnd: r.amount_vnd,
      status: r.status,
      productTitle: r.bundle_title || r.course_title || `Khóa học #${r.course_id}`,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      invoiceRequest: r.inv_buyer_name
        ? {
            buyerName: r.inv_buyer_name,
            taxCode: r.inv_tax_code ?? "",
            address: r.inv_address ?? "",
            receiverEmail: r.inv_email ?? "",
            status: r.inv_status ?? "pending",
          }
        : null,
    })),
  };
}
