// SEO Google Tự động: robots.txt, sitemap.xml (cache RAM 60 phút), OG Banner & bơm Meta/JSON-LD theo route.

import { sql } from "drizzle-orm";
import { getPublicShowroomCatalog } from "./commercialShowroomService";
import { getSiteComplianceConfig } from "./complianceService";
import { getCanonicalPlatformCounts, getSqliteMutationStamp } from "./policy/canonicalCounts";
import { getArchivedCourseIdsW2Db } from "./policy/w2DataAndCatalog";
import { getStudentPlusSettings } from "./studentPlusService";
import {
  buildSsrClassmateDuelSeoMetaV52,
  buildSsrPublicQuestionSeoMetaV52,
  clearV52SitemapCache,
  type RawSqliteV52,
} from "./v52VideoSeoGrowthEngine";

const SITEMAP_CACHE_TTL_MS = 60 * 60 * 1000;
const sitemapCache = new Map<string, { xml: string; expiresAt: number }>();

type AnyDrizzleDb = {
  all?: <T = Record<string, unknown>>(query: ReturnType<typeof sql>) => T[];
};

function dbAll<T = Record<string, unknown>>(db: unknown, query: ReturnType<typeof sql>): T[] {
  const d = db as AnyDrizzleDb;
  if (typeof d.all === "function") return d.all<T>(query) ?? [];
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

export function clearSitemapCache(): void {
  sitemapCache.clear();
  clearV52SitemapCache();
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function normalizeOrigin(origin?: string): string {
  const clean = (origin || process.env.PUBLIC_ORIGIN || "https://hocgihocdi.online")
    .trim()
    .replace(/\/+$/, "");
  return clean || "https://hocgihocdi.online";
}

export function buildRobotsTxt(origin?: string): string {
  const base = normalizeOrigin(origin);
  return [
    "User-agent: *",
    "Allow: /",
    "Allow: /bang-gia",
    "Allow: /luyen-bam-may",
    "Allow: /may-tinh-do-thi",
    "Allow: /tron-de",
    "Allow: /chinh-sach/",
    "Allow: /s/",
    "Allow: /cau-hoi/",
    "Allow: /thach-dau/",
    "Allow: /ghep-doi/",
    "Allow: /bao-cao-phu-huynh/",
    "Disallow: /actions",
    "Disallow: /api/",
    "Disallow: /owner/",
    "Disallow: /casio-proxy/",
    "Disallow: /ngan-hang",
    "Disallow: /hoc/",
    "",
    `Sitemap: ${base}/sitemap.xml`,
    `Sitemap: ${base}/sitemap-questions-index.xml`,
    "",
  ].join("\n");
}

export function buildSitemapXml(db: unknown, origin?: string, nowMs: number = Date.now()): string {
  const base = normalizeOrigin(origin);
  const cached = sitemapCache.get(base);
  if (cached && cached.expiresAt > nowMs) {
    return cached.xml;
  }

  const todayIso = new Date(nowMs).toISOString().slice(0, 10);
  const entries: Array<{ loc: string; lastmod?: string; changefreq: string; priority: string }> = [
    { loc: `${base}/`, lastmod: todayIso, changefreq: "daily", priority: "1.0" },
    { loc: `${base}/bang-gia`, lastmod: todayIso, changefreq: "weekly", priority: "0.9" },
    { loc: `${base}/luyen-bam-may`, lastmod: todayIso, changefreq: "weekly", priority: "0.9" },
    { loc: `${base}/tron-de`, lastmod: todayIso, changefreq: "weekly", priority: "0.8" },
    { loc: `${base}/chinh-sach/bao-mat-du-lieu`, lastmod: todayIso, changefreq: "monthly", priority: "0.4" },
    { loc: `${base}/chinh-sach/dieu-khoan-giao-dich`, lastmod: todayIso, changefreq: "monthly", priority: "0.4" },
    { loc: `${base}/chinh-sach/thanh-toan`, lastmod: todayIso, changefreq: "monthly", priority: "0.4" },
    { loc: `${base}/chinh-sach/hoan-tien-huy-goi`, lastmod: todayIso, changefreq: "monthly", priority: "0.4" },
    { loc: `${base}/chinh-sach/giai-quyet-khieu-nai`, lastmod: todayIso, changefreq: "monthly", priority: "0.4" },
  ];

  // Chuyên đề bấm máy Casio đang hoạt động (/s/casio/{code})
  if (tableExists(db, "casio_skills")) {
    try {
      const skills = dbAll<{ skill_code?: string; code?: string; slug?: string; updated_at?: number }>(
        db,
        sql`SELECT skill_code, slug, updated_at FROM casio_skills WHERE COALESCE(is_active, 1) = 1 ORDER BY id DESC LIMIT 500`,
      );
      for (const s of skills) {
        const slug = (s.slug || s.skill_code || s.code || "").trim();
        if (!slug) continue;
        const lm = s.updated_at ? new Date(Number(s.updated_at)).toISOString().slice(0, 10) : todayIso;
        entries.push({
          loc: `${base}/s/casio/${encodeURIComponent(slug)}`,
          lastmod: lm,
          changefreq: "weekly",
          priority: "0.8",
        });
      }
    } catch {
      // Bỏ qua nếu cấu trúc bảng khác trong test cô lập
    }
  }

  // Khóa học / Bộ đề công khai của đơn vị vận hành (W3-M5: chỉ status = 'published' và loại trừ khóa đã lưu trữ archived)
  if (tableExists(db, "courses")) {
    try {
      const archivedIds = getArchivedCourseIdsW2Db(db);
      const courses = dbAll<{ id: number; updated_at?: number }>(
        db,
        sql`SELECT id, updated_at FROM courses WHERE status = 'published' AND owner_id = 0 ORDER BY id DESC LIMIT 500`,
      );
      for (const c of courses) {
        if (archivedIds.has(Number(c.id))) continue;
        const lm = c.updated_at ? new Date(Number(c.updated_at)).toISOString().slice(0, 10) : todayIso;
        entries.push({
          loc: `${base}/?course=${Number(c.id)}`,
          lastmod: lm,
          changefreq: "weekly",
          priority: "0.8",
        });
      }
    } catch {
      // Bỏ qua
    }
  }

  // Đề thi thử công khai đã duyệt trong Thư viện (giới hạn 2.000 mục mới nhất)
  if (tableExists(db, "library_exams")) {
    try {
      const exams = dbAll<{ id: number; updated_at?: number }>(
        db,
        sql`
          SELECT id, updated_at FROM library_exams
          WHERE status = 'published'
            AND visibility = 'public'
            AND (owner_id = 0 OR COALESCE(owner_approved, 0) = 1)
          ORDER BY id DESC
          LIMIT 2000
        `,
      );
      for (const e of exams) {
        const lm = e.updated_at ? new Date(Number(e.updated_at)).toISOString().slice(0, 10) : todayIso;
        entries.push({
          loc: `${base}/?library=1&exam=${Number(e.id)}`,
          lastmod: lm,
          changefreq: "monthly",
          priority: "0.7",
        });
      }
    } catch {
      // Bỏ qua
    }
  }

  const urlsXml = entries
    .map(
      (item) =>
        `  <url>\n    <loc>${escapeXml(item.loc)}</loc>${
          item.lastmod ? `\n    <lastmod>${escapeXml(item.lastmod)}</lastmod>` : ""
        }\n    <changefreq>${item.changefreq}</changefreq>\n    <priority>${item.priority}</priority>\n  </url>`,
    )
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlsXml}\n</urlset>\n`;
  sitemapCache.set(base, { xml, expiresAt: nowMs + SITEMAP_CACHE_TTL_MS });
  return xml;
}

export function buildOgBannerSvg(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f3d2e" />
      <stop offset="55%" stop-color="#175943" />
      <stop offset="100%" stop-color="#0d2b22" />
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)" />
  <circle cx="1050" cy="110" r="190" fill="#238866" opacity="0.22" />
  <circle cx="140" cy="540" r="220" fill="#2ea87f" opacity="0.14" />
  <rect x="72" y="72" width="1056" height="486" rx="28" fill="#ffffff" fill-opacity="0.06" stroke="#ffffff" stroke-opacity="0.18" stroke-width="2" />
  <text x="120" y="170" fill="#86efac" font-family="Segoe UI, Arial, sans-serif" font-size="28" font-weight="700">HOCGIHOCDI.ONLINE · TOÁN THPT &amp; ĐGNL V-ACT</text>
  <text x="120" y="270" fill="#ffffff" font-family="Segoe UI, Arial, sans-serif" font-size="64" font-weight="800">Học Gì Học Đi</text>
  <text x="120" y="346" fill="#e2f7ec" font-family="Segoe UI, Arial, sans-serif" font-size="34" font-weight="600">Luyện đề Toán 10–11–12, Giải thích lỗi sai AI &amp; Casio 580/880</text>
  <text x="120" y="430" fill="#bbf7d0" font-family="Segoe UI, Arial, sans-serif" font-size="26">Kho câu hỏi chuẩn KT2 bám sát SGK · Làm thử đề thật · Trộn đề Word MathType &amp; LaTeX</text>
  <rect x="120" y="472" width="330" height="52" rx="26" fill="#22c55e" />
  <text x="285" y="506" text-anchor="middle" fill="#052e16" font-family="Segoe UI, Arial, sans-serif" font-size="24" font-weight="800">Vào luyện ngay hôm nay →</text>
</svg>`;
}

export interface RouteSeoMeta {
  title: string;
  description: string;
  canonicalUrl: string;
  imageUrl: string;
  jsonLd: Record<string, unknown>;
  /** Khối HTML tóm tắt danh mục thực từ DB chèn thay màn chờ tĩnh trên `/` và `/bang-gia` (K7-1). */
  ssrBodyHtml?: string;
}

const LEGAL_POLICY_SEO: Record<string, { title: string; description: string }> = {
  "bao-mat-du-lieu": {
    title: "Chính sách Bảo vệ Dữ liệu Cá nhân — Học Gì Học Đi",
    description: "Chính sách thu thập, lưu trữ và bảo vệ dữ liệu cá nhân theo Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 tại hocgihocdi.online.",
  },
  "dieu-khoan-giao-dich": {
    title: "Điều khoản Giao dịch & Sử dụng — Học Gì Học Đi",
    description: "Điều kiện giao dịch chung, quyền và nghĩa vụ của người sử dụng phần mềm tự học Toán THPT tại hocgihocdi.online.",
  },
  "thanh-toan": {
    title: "Chính sách Thanh toán VietQR & SePay — Học Gì Học Đi",
    description: "Hướng dẫn thanh toán minh bạch qua chuyển khoản VietQR / SePay và quy trình kích hoạt dịch vụ số tự động.",
  },
  "hoan-tien-huy-goi": {
    title: "Chính sách Hoàn tiền & Hủy gói — Học Gì Học Đi",
    description: "Quy định xử lý hủy gói, khấu trừ nâng cấp và hoàn tiền minh bạch cho học sinh và giáo viên.",
  },
  "giai-quyet-khieu-nai": {
    title: "Chính sách Giải quyết Khiếu nại — Học Gì Học Đi",
    description: "Quy trình tiếp nhận, phản hồi và giải quyết khiếu nại khách hàng tại hocgihocdi.online.",
  },
};

function escapeHtmlText(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function fmtVndShort(amount: number): string {
  const n = Math.max(0, Math.round(amount));
  if (n === 0) return "0đ";
  return `${n.toLocaleString("vi-VN")}đ`;
}

function fmtVndRange(amounts: number[], fallback: string): string {
  const pos = amounts.filter((v) => Number.isFinite(v) && v > 0);
  if (pos.length === 0) return fallback;
  const lo = Math.min(...pos);
  const hi = Math.max(...pos);
  return lo === hi ? fmtVndShort(lo) : `${fmtVndShort(lo)}–${fmtVndShort(hi)}`;
}

interface CatalogSeoSnapshot {
  commerceMode: "hidden" | "review" | "live";
  lowPrice: number;
  highPrice: number;
  offerCount: number;
  tripwirePriceText: string;
  tripwireItems: Array<{ title: string; priceVnd: number; grade: string }>;
  examAndSgkCount: number;
  examAndSgkRangeText: string;
  examAndSgkItems: Array<{ title: string; priceVnd: number; grade: string }>;
  comboRangeText: string;
  comboItems: Array<{ title: string; priceVnd: number; grade: string }>;
  plusItems: Array<{ label: string; amountVnd: number; days: number }>;
  bankQuestionCount: number;
  examCount: number;
  videoCardCount: number;
  casioCardCount: number;
}

function buildLiveCatalogSeoSnapshot(db: unknown): CatalogSeoSnapshot {
  let commerceMode: "hidden" | "review" | "live" = "review";
  const tripwireItems: Array<{ title: string; priceVnd: number; grade: string }> = [];
  const examAndSgkItems: Array<{ title: string; priceVnd: number; grade: string }> = [];
  const comboItems: Array<{ title: string; priceVnd: number; grade: string }> = [];
  const plusItems: Array<{ label: string; amountVnd: number; days: number }> = [];
  let bankQuestionCount = 0;
  let examCount = 0;
  let videoCardCount = 0;
  let casioCardCount = 0;

  try {
    const comp = getSiteComplianceConfig(db);
    commerceMode = comp.commerceMode;
  } catch {
    // Giữ chế độ mặc định an toàn
  }

  try {
    const counts = getCanonicalPlatformCounts(db);
    bankQuestionCount = counts.bankQuestionCount;
    examCount = counts.examCount;
    videoCardCount = counts.videoCardCount;
    casioCardCount = counts.casioCardCount;
  } catch {
    // Bỏ qua trong test DB tối giản chưa đủ bảng
  }

  if (commerceMode !== "hidden") {
    try {
      const catalog = getPublicShowroomCatalog(db, { ownerPreview: false });
      if (catalog.tripwireCard) {
        tripwireItems.push({
          title: catalog.tripwireCard.title,
          priceVnd: Math.max(0, Number(catalog.tripwireCard.priceVnd ?? 0)),
          grade: catalog.tripwireCard.grade,
        });
      }
      for (const c of [...catalog.examPacks, ...catalog.twoTierCourses]) {
        const price = Math.max(0, Number(c.priceVnd ?? 0));
        examAndSgkItems.push({ title: c.title, priceVnd: price, grade: c.grade });
      }
      for (const b of catalog.bundles) {
        const price = Math.max(0, Number(b.priceVnd ?? 0));
        comboItems.push({ title: b.title, priceVnd: price, grade: b.grade });
      }
    } catch {
      // Fallback an toàn nếu bảng thương mại chưa tồn tại trong test cô lập
    }

    try {
      const plus = getStudentPlusSettings(db);
      for (const p of plus.packages) {
        if (p.enabled && p.amountVnd > 0) {
          plusItems.push({ label: p.label, amountVnd: p.amountVnd, days: p.days });
        }
      }
    } catch {
      // Bỏ qua
    }
  }

  const allPaidPrices = [
    ...tripwireItems.map((i) => i.priceVnd),
    ...examAndSgkItems.map((i) => i.priceVnd),
    ...comboItems.map((i) => i.priceVnd),
    ...plusItems.map((i) => i.amountVnd),
  ].filter((v) => v > 0);

  const tripwirePriceText = fmtVndRange(
    tripwireItems.map((i) => i.priceVnd),
    "39.000đ",
  );
  const examAndSgkRangeText = fmtVndRange(
    examAndSgkItems.map((i) => i.priceVnd),
    "249.000đ–299.000đ",
  );
  const comboRangeText = fmtVndRange(
    comboItems.map((i) => i.priceVnd),
    "399.000đ–449.000đ",
  );

  const examAndSgkCount = examAndSgkItems.length > 0 ? examAndSgkItems.length : 4;
  const offerCount =
    commerceMode === "hidden"
      ? 1
      : Math.max(
          1 + tripwireItems.length + examAndSgkItems.length + comboItems.length + plusItems.length,
          4,
        );
  const lowPrice = 0;
  const highPrice =
    commerceMode === "hidden"
      ? 0
      : allPaidPrices.length > 0
        ? Math.max(...allPaidPrices)
        : 449_000;

  return {
    commerceMode,
    lowPrice,
    highPrice,
    offerCount,
    tripwirePriceText,
    tripwireItems,
    examAndSgkCount,
    examAndSgkRangeText,
    examAndSgkItems,
    comboRangeText,
    comboItems,
    plusItems,
    bankQuestionCount,
    examCount,
    videoCardCount,
    casioCardCount,
  };
}

function buildSsrCatalogSummaryHtml(
  route: "/" | "/bang-gia",
  snap: CatalogSeoSnapshot,
): string {
  const heading =
    route === "/bang-gia"
      ? "Bảng giá phần mềm tự học Toán THPT, V-ACT &amp; Combo tiết kiệm — Học Gì Học Đi"
      : "Học Gì Học Đi — Luyện đề Toán THPT 10–11–12, V-ACT &amp; Casio 580/880";
  const statsParts: string[] = [];
  if (snap.bankQuestionCount > 0) statsParts.push(`${snap.bankQuestionCount.toLocaleString("vi-VN")} câu hỏi Toán 10–11–12`);
  if (snap.examCount > 0) statsParts.push(`${snap.examCount.toLocaleString("vi-VN")} đề thi chọn lọc`);
  if (snap.videoCardCount > 0) statsParts.push(`${snap.videoCardCount.toLocaleString("vi-VN")} video bài giảng &amp; chữa bài`);
  if (snap.casioCardCount > 0) statsParts.push(`${snap.casioCardCount.toLocaleString("vi-VN")} chuyên đề Casio 580/880`);
  const statsLine = statsParts.length > 0
    ? `<p class="ssr-catalog-stats">${statsParts.join(" · ")}</p>`
    : "";

  if (snap.commerceMode === "hidden") {
    return `<main class="ssr-catalog-shell" data-ssr-catalog-summary="true" data-route="${route}"><h1>${heading}</h1>${statsLine}<p>Nền tảng tự học Toán THPT lớp 10–11–12: luyện đề chuẩn SGK, Gia sư AI Hỏi liền và Phòng bấm máy Casio fx-580VN X / fx-880BTG miễn phí.</p></main>`;
  }

  const tierListItems: string[] = [
    `<li><strong>Gói miễn phí (0đ):</strong> Tài khoản học sinh &amp; giáo viên cơ bản, làm đề thư viện miễn phí, Sổ tay công thức chuẩn SGK và thực hành Casio 580/880.</li>`,
    `<li><strong>Vé trải nghiệm 7 ngày (${escapeHtmlText(snap.tripwirePriceText)}):</strong> ${
      snap.tripwireItems.length > 0
        ? escapeHtmlText(snap.tripwireItems.map((i) => `${i.title} (${fmtVndShort(i.priceVnd)})`).join("; "))
        : "Mở khóa 7 ngày theo mục tiêu kỳ thi THPT / V-ACT / H-SCA / SGK 10–11–12, khấu trừ 39.000đ khi nâng cấp gói chính."
    }</li>`,
    `<li><strong>${snap.examAndSgkCount} gói kỳ thi &amp; SGK (${escapeHtmlText(snap.examAndSgkRangeText)}):</strong> ${
      snap.examAndSgkItems.length > 0
        ? escapeHtmlText(
            snap.examAndSgkItems
              .slice(0, 8)
              .map((i) => `${i.title} (${fmtVndShort(i.priceVnd)})`)
              .join("; "),
          )
        : "Lộ trình Toán SGK 10–11–12, Luyện đề TN THPT, Đánh giá năng lực V-ACT và H-SCA kèm lời giải chi tiết."
    }</li>`,
    `<li><strong>Các gói Combo (${escapeHtmlText(snap.comboRangeText)}):</strong> ${
      snap.comboItems.length > 0
        ? escapeHtmlText(
            snap.comboItems
              .slice(0, 6)
              .map((i) => `${i.title} (${fmtVndShort(i.priceVnd)})`)
              .join("; "),
          )
        : "Combo học trọn năm &amp; luyện đề mục tiêu tiết kiệm chi phí so với mua lẻ."
    }</li>`,
  ];

  return `<main class="ssr-catalog-shell" data-ssr-catalog-summary="true" data-route="${route}"><h1>${heading}</h1>${statsLine}<section aria-label="Tóm tắt các gói dịch vụ"><h2>Các gói dịch vụ từ dữ liệu thực</h2><ul>${tierListItems.join("")}</ul></section><nav class="ssr-catalog-links" aria-label="Liên kết nhanh"><a href="/">Trang chủ</a> · <a href="/bang-gia">Bảng giá</a> · <a href="/luyen-bam-may">Phòng bấm máy Casio</a> · <a href="/?auth=login">Đăng nhập</a></nav></main>`;
}

const SEO_SNAPSHOT_TTL_MS = 15_000;
const seoSnapshotCache = new WeakMap<
  object,
  { stamp: string; expiresAt: number; value: CatalogSeoSnapshot }
>();

function getCachedCatalogSeoSnapshot(db: unknown): CatalogSeoSnapshot {
  const now = Date.now();
  const stamp = getSqliteMutationStamp(db);
  if (stamp !== null && db && typeof db === "object") {
    const hit = seoSnapshotCache.get(db);
    if (hit && hit.stamp === stamp && hit.expiresAt > now) {
      return hit.value;
    }
  }
  const built = buildLiveCatalogSeoSnapshot(db);
  const afterStamp = getSqliteMutationStamp(db) ?? stamp;
  if (afterStamp !== null && db && typeof db === "object") {
    seoSnapshotCache.set(db, {
      stamp: afterStamp,
      expiresAt: Date.now() + SEO_SNAPSHOT_TTL_MS,
      value: built,
    });
  }
  return built;
}

function resolveKnownLegalPolicySlug(clean: string): string | null {
  if (clean === "/chinh-sach" || clean === "/bao-mat" || clean === "/quyen-rieng-tu") {
    return "bao-mat-du-lieu";
  }
  const m = /^\/chinh-sach\/([a-z0-9-]+)$/i.exec(clean);
  if (!m) return null;
  const rawSlug = m[1]?.toLowerCase() ?? "";
  const slug = rawSlug === "bao-ve-du-lieu-ca-nhan" ? "bao-mat-du-lieu" : rawSlug;
  return LEGAL_POLICY_SEO[slug] ? slug : null;
}

export function resolveRouteSeoMeta(db: unknown, pathname: string, origin?: string): RouteSeoMeta | null {
  const clean = pathname.replace(/\/+$/, "") || "/";
  const rawSqlite = ((db as any)?.$client ?? (typeof (db as any)?.prepare === "function" ? db : null)) as RawSqliteV52 | null;
  if (rawSqlite && clean.startsWith("/cau-hoi/")) {
    const qSlug = clean.slice("/cau-hoi/".length).trim();
    if (qSlug) return buildSsrPublicQuestionSeoMetaV52(rawSqlite, qSlug, origin);
    return null;
  }
  if (rawSqlite && clean.startsWith("/thach-dau/")) {
    const dCode = clean.slice("/thach-dau/".length).trim();
    if (dCode) return buildSsrClassmateDuelSeoMetaV52(rawSqlite, dCode, origin);
    return null;
  }
  if (clean === "/may-tinh-do-thi") {
    const base = normalizeOrigin(origin);
    const canonicalUrl = `${base}/may-tinh-do-thi`;
    return {
      title: "Máy Tính Đồ Thị Digital SAT Chuẩn Bluebook Miễn Phí — Học Gì Học Đi",
      description:
        "Máy tính vẽ đồ thị Digital SAT chuẩn Bluebook trực tuyến miễn phí 100%: vẽ hàm số, phương trình đường tròn, bất phương trình, bảng hồi quy y₁ ~ m·x₁ + b, thống kê mean/median/stdev/nCr và bàn phím toán học đầy đủ.",
      canonicalUrl,
      imageUrl: `${base}/og-banner.svg`,
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "WebApplication",
        name: "Máy Tính Đồ Thị Digital SAT Chuẩn Bluebook — Học Gì Học Đi",
        applicationCategory: "EducationalApplication",
        operatingSystem: "Web",
        url: canonicalUrl,
        offers: { "@type": "Offer", price: "0", priceCurrency: "VND" },
      },
    };
  }
  const isPrimarySeoRoute = clean === "/" || clean === "/bang-gia" || clean === "/luyen-bam-may";
  const legalSlug = isPrimarySeoRoute ? null : resolveKnownLegalPolicySlug(clean);
  if (!isPrimarySeoRoute && !legalSlug) {
    return null;
  }
  const base = normalizeOrigin(origin);
  const imageUrl = `${base}/og-banner.svg`;
  const snap = getCachedCatalogSeoSnapshot(db);

  const catalogOfferSummary =
    snap.commerceMode === "hidden"
      ? "Gói học tập miễn phí 0đ dành cho học sinh và giáo viên Toán 10–11–12."
      : `Gói miễn phí 0đ, Vé trải nghiệm 7 ngày ${snap.tripwirePriceText}, ${snap.examAndSgkCount} gói kỳ thi & SGK ${snap.examAndSgkRangeText}, và các gói Combo ${snap.comboRangeText}.`;

  const baseAppJsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Học Gì Học Đi — Học Toán THPT Online",
    applicationCategory: "EducationalApplication",
    operatingSystem: "Web, iOS, Android",
    url: base,
    image: imageUrl,
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: "VND",
      lowPrice: String(snap.lowPrice),
      highPrice: String(snap.highPrice),
      offerCount: String(snap.offerCount),
    },
  };

  if (clean === "/") {
    return {
      title: "Học Gì Học Đi — Luyện đề Toán THPT 10–11–12, V-ACT & Casio 580/880",
      description: `Nền tảng tự học Toán THPT thích ứng: kho câu hỏi & đề thi đã kiểm duyệt, Gia sư AI Hỏi liền và Máy tính Casio fx-580VN X / fx-880BTG. ${catalogOfferSummary}`,
      canonicalUrl: `${base}/`,
      imageUrl,
      jsonLd: baseAppJsonLd,
      ssrBodyHtml: buildSsrCatalogSummaryHtml("/", snap),
    };
  }
  if (clean === "/bang-gia") {
    return {
      title: "Bảng giá gói học Toán THPT, V-ACT & Combo tiết kiệm — Học Gì Học Đi",
      description: `Bảng giá minh bạch cập nhật trực tiếp: ${catalogOfferSummary}`,
      canonicalUrl: `${base}/bang-gia`,
      imageUrl,
      jsonLd: baseAppJsonLd,
      ssrBodyHtml: buildSsrCatalogSummaryHtml("/bang-gia", snap),
    };
  }
  if (clean === "/luyen-bam-may") {
    return {
      title: "Phòng bấm máy Casio fx-580VN X & fx-880BTG Toán THPT — Học Gì Học Đi",
      description:
        "Thực hành trực tiếp kỹ năng bấm máy tính cầm tay fx-580VN X & fx-880BTG kèm đèn dẫn phím và video thực chiến Toán 10–11–12.",
      canonicalUrl: `${base}/luyen-bam-may`,
      imageUrl,
      jsonLd: baseAppJsonLd,
    };
  }
  if (clean === "/tron-de") {
    return {
      title: "Trộn đề Toán Word MathType & LaTeX trực tuyến — Học Gì Học Đi",
      description:
        "Công cụ trộn đề trắc nghiệm, Đúng/Sai, Trả lời ngắn giữ nguyên công thức MathType thật và mã LaTeX ex_test cho giáo viên Toán.",
      canonicalUrl: `${base}/tron-de`,
      imageUrl,
      jsonLd: baseAppJsonLd,
    };
  }
  if (clean.startsWith("/chinh-sach/")) {
    const slug = clean.slice("/chinh-sach/".length);
    const policy = LEGAL_POLICY_SEO[slug];
    if (policy) {
      return {
        title: policy.title,
        description: policy.description,
        canonicalUrl: `${base}/chinh-sach/${slug}`,
        imageUrl,
        jsonLd: baseAppJsonLd,
      };
    }
  }
  return null;
}

const STATIC_LOADING_PLACEHOLDER_RE =
  /<div class="app-shell"><div class="loading full">Đang mở không gian học…<\/div><\/div>/;

export function injectRouteSeoHtml(baseHtml: string, meta: RouteSeoMeta): string {
  const safeTitle = escapeHtmlAttr(meta.title);
  const safeDesc = escapeHtmlAttr(meta.description);
  const safeUrl = escapeHtmlAttr(meta.canonicalUrl);
  const safeImg = escapeHtmlAttr(meta.imageUrl);
  const jsonLdText = JSON.stringify(meta.jsonLd).replace(/</g, "\\u003c");

  const seoBlock = [
    `<meta name="description" content="${safeDesc}" />`,
    `<link rel="canonical" href="${safeUrl}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="Học Gì Học Đi" />`,
    `<meta property="og:title" content="${safeTitle}" />`,
    `<meta property="og:description" content="${safeDesc}" />`,
    `<meta property="og:url" content="${safeUrl}" />`,
    `<meta property="og:image" content="${safeImg}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${safeTitle}" />`,
    `<meta name="twitter:description" content="${safeDesc}" />`,
    `<meta name="twitter:image" content="${safeImg}" />`,
    `<script type="application/ld+json">${jsonLdText}</script>`,
  ].join("\n  ");

  let html = baseHtml.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  if (/<\/head>/i.test(html)) {
    html = html.replace(/<\/head>/i, `  ${seoBlock}\n</head>`);
  } else {
    html = `${seoBlock}\n${html}`;
  }
  if (meta.ssrBodyHtml) {
    if (STATIC_LOADING_PLACEHOLDER_RE.test(html)) {
      html = html.replace(STATIC_LOADING_PLACEHOLDER_RE, meta.ssrBodyHtml);
    } else if (/<div[^>]*data-generated-space-root[^>]*>\s*<\/div>/i.test(html)) {
      html = html.replace(
        /(<div[^>]*data-generated-space-root[^>]*>)\s*(<\/div>)/i,
        `$1${meta.ssrBodyHtml}$2`,
      );
    }
  }
  return html;
}
