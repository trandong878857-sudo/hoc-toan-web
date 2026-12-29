// SEO Google Tự động: robots.txt, sitemap.xml (cache RAM 60 phút), OG Banner & bơm Meta/JSON-LD theo route.

import { sql } from "drizzle-orm";
import { getSiteComplianceConfig } from "./complianceService";
import { getArchivedCourseIdsW2Db } from "./policy/w2DataAndCatalog";
import { getStudentPlusSettings } from "./studentPlusService";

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
    "Allow: /tron-de",
    "Allow: /chinh-sach/",
    "Allow: /s/",
    "Disallow: /actions",
    "Disallow: /api/",
    "Disallow: /owner/",
    "Disallow: /casio-proxy/",
    "Disallow: /ngan-hang",
    "Disallow: /hoc/",
    "",
    `Sitemap: ${base}/sitemap.xml`,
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

export function resolveRouteSeoMeta(db: unknown, pathname: string, origin?: string): RouteSeoMeta | null {
  const base = normalizeOrigin(origin);
  const clean = pathname.replace(/\/+$/, "") || "/";
  const imageUrl = `${base}/og-banner.svg`;

  let lowPrice = 0;
  let highPrice = 199_000;
  let offerCount = 3;
  try {
    const comp = getSiteComplianceConfig(db);
    const plus = getStudentPlusSettings(db);
    const enabledPkgs = plus.packages.filter((p) => p.enabled && p.amountVnd > 0);
    if (comp.commerceMode !== "hidden" && enabledPkgs.length > 0) {
      lowPrice = Math.min(...enabledPkgs.map((p) => p.amountVnd));
      highPrice = Math.max(...enabledPkgs.map((p) => p.amountVnd));
      offerCount = enabledPkgs.length + 1;
    }
  } catch {
    // Giữ giá trị mặc định an toàn
  }

  const baseAppJsonLd = {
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
      lowPrice: String(lowPrice),
      highPrice: String(highPrice),
      offerCount: String(offerCount),
    },
  };

  if (clean === "/") {
    return {
      title: "Học Gì Học Đi — Luyện đề Toán THPT 10–11–12, V-ACT & Casio 580/880",
      description:
        "Nền tảng tự học Toán THPT thích ứng: kho câu hỏi chuẩn KT2 & đề thi trường/V-ACT đã kiểm duyệt, Gia sư AI Hỏi liền và Máy tính Casio fx-580VN X / fx-880BTG ngay trong phòng thi.",
      canonicalUrl: `${base}/`,
      imageUrl,
      jsonLd: baseAppJsonLd,
    };
  }
  if (clean === "/bang-gia") {
    return {
      title: "Bảng giá Học Tốt Plus & Công cụ Trộn đề Giáo viên — Học Gì Học Đi",
      description:
        "Bảng giá minh bạch gói Luyện đề thuần, Luyện đề Pro, Học Tốt Plus cho học sinh THPT và gói Trộn đề Word MathType / LaTeX cho giáo viên.",
      canonicalUrl: `${base}/bang-gia`,
      imageUrl,
      jsonLd: baseAppJsonLd,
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
  return html;
}
