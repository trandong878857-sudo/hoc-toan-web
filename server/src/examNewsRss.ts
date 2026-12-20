// Bộ quét tin thi cử chính thống từ RSS Giáo dục Việt Nam (VnExpress, Tuổi Trẻ, Dân Trí, Thanh Niên).
// Luôn chạy an toàn (timeout 8s/nguồn, bắt lỗi êm), chống trùng tuyệt đối theo sourceUrl
// kể cả các tin Admin đã xóa/từ chối, chỉ lưu ở trạng thái status = "pending" để Admin duyệt.
import { desc, eq, inArray } from "drizzle-orm";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import * as schema from "./schema";

export const RSS_SEEN_URLS_KEY = "system:rssSeenUrls";
export const MAX_PENDING_SITE_NEWS = 12;
const MAX_STORED_SEEN_URLS = 1000;
const RSS_FETCH_TIMEOUT_MS = 8000;

export type ExamNewsFeed = {
  source: string;
  url: string;
};

export const DEFAULT_EXAM_NEWS_FEEDS: ReadonlyArray<ExamNewsFeed> = [
  { source: "VnExpress Giáo dục", url: "https://vnexpress.net/rss/giao-duc.rss" },
  { source: "Tuổi Trẻ Giáo dục", url: "https://tuoitre.vn/rss/giao-duc.rss" },
  { source: "Dân Trí Giáo dục", url: "https://dantri.com.vn/rss/giao-duc.rss" },
  { source: "Thanh Niên Giáo dục", url: "https://thanhnien.vn/rss/giao-duc.rss" },
];

export type ParsedRssItem = {
  title: string;
  link: string;
  description: string;
  pubDateMs: number;
  source: string;
};

export type ExamNewsScanResult = {
  ok: true;
  scannedFeeds: number;
  fetchedItems: number;
  matchedItems: number;
  insertedCount: number;
  skippedDuplicateCount: number;
  pendingCount: number;
  errors: string[];
};

const RELEVANT_KEYWORDS = [
  "tot nghiep thpt",
  "thi tot nghiep",
  "ky thi thpt",
  "danh gia nang luc",
  "dgnl",
  "v-act",
  "vact",
  "h-sca",
  "hsca",
  "danh gia tu duy",
  "tuyen sinh dai hoc",
  "xet tuyen dai hoc",
  "de minh hoa",
  "de tham khao",
  "cau truc de toan",
  "de thi toan",
  "mon toan",
  "lich thi thpt",
  "thi thu tot nghiep",
  "diem chuan dai hoc",
  "thi dgnl",
];

function stripVietnameseDiacritics(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, (ch) => (ch === "Đ" ? "D" : "d"))
    .toLowerCase();
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'");
}

export function cleanRssText(raw: string): string {
  return decodeHtmlEntities(raw)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeNewsUrl(rawUrl: string): string {
  const trimmed = (rawUrl ?? "").trim();
  if (!/^https?:\/\//i.test(trimmed)) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    parsed.hash = "";
    const toDelete: string[] = [];
    parsed.searchParams.forEach((_v, k) => {
      if (/^(utm_.*|fbclid|gclid|ref|source)$/i.test(k)) toDelete.push(k);
    });
    for (const k of toDelete) parsed.searchParams.delete(k);
    parsed.hostname = parsed.hostname.toLowerCase();
    let out = parsed.toString();
    if (out.endsWith("/") && parsed.pathname !== "/") {
      out = out.slice(0, -1);
    }
    return out;
  } catch {
    return "";
  }
}

export function isRelevantExamNews(title: string, description: string): boolean {
  const haystack = stripVietnameseDiacritics(`${title} ${description}`);
  return RELEVANT_KEYWORDS.some((kw) => haystack.includes(kw));
}

function extractTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i");
  const match = block.match(re);
  return match ? match[1] ?? "" : "";
}

export function parseRssItems(xml: string, source: string): ParsedRssItem[] {
  const items: ParsedRssItem[] = [];
  const itemMatches = xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi);
  for (const match of itemMatches) {
    const block = match[1] ?? "";
    const title = cleanRssText(extractTag(block, "title"));
    const linkRaw = cleanRssText(extractTag(block, "link")) || cleanRssText(extractTag(block, "guid"));
    const link = normalizeNewsUrl(linkRaw);
    const description = cleanRssText(extractTag(block, "description"));
    const pubDateRaw = cleanRssText(extractTag(block, "pubDate"));
    const parsedDate = pubDateRaw ? Date.parse(pubDateRaw) : Number.NaN;
    if (!title || !link) continue;
    items.push({
      title: title.slice(0, 280),
      link,
      description: description.slice(0, 1200),
      pubDateMs: Number.isFinite(parsedDate) ? parsedDate : Date.now(),
      source,
    });
  }
  return items;
}

export function buildFallbackSummary(title: string, description: string): string {
  const clean = description.trim();
  if (!clean) {
    return `${title}. Xem chi tiết tại nguồn báo chính thức bên dưới trước khi đăng.`;
  }
  const sentences = clean
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const picked = sentences.slice(0, 3).join(" ");
  if (picked.length <= 420) return picked;
  return `${picked.slice(0, 417).trimEnd()}…`;
}

async function readSeenUrls(db: BunSQLiteDatabase<typeof schema>): Promise<Set<string>> {
  const seen = new Set<string>();
  try {
    const [row] = await db
      .select({ value: schema.siteContent.value })
      .from(schema.siteContent)
      .where(eq(schema.siteContent.key, RSS_SEEN_URLS_KEY))
      .limit(1);
    if (row?.value) {
      const parsed = JSON.parse(row.value) as unknown;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === "string" && item.trim()) {
            seen.add(normalizeNewsUrl(item) || item.trim());
          }
        }
      }
    }
  } catch {
    // ignore corrupt JSON
  }
  return seen;
}

async function writeSeenUrls(db: BunSQLiteDatabase<typeof schema>, seen: Set<string>): Promise<void> {
  const list = Array.from(seen).filter(Boolean).slice(-MAX_STORED_SEEN_URLS);
  const value = JSON.stringify(list);
  await db
    .insert(schema.siteContent)
    .values({ key: RSS_SEEN_URLS_KEY, value, visible: false, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: schema.siteContent.key,
      set: { value, visible: false, updatedAt: new Date() },
    });
}

/** Ghi nhớ link bài đã xóa/từ chối để lần quét RSS sau không gợi ý lặp lại. */
export async function rememberDismissedNewsUrl(
  db: BunSQLiteDatabase<typeof schema>,
  sourceUrl: string,
): Promise<void> {
  const norm = normalizeNewsUrl(sourceUrl);
  if (!norm) return;
  try {
    const seen = await readSeenUrls(db);
    seen.add(norm);
    await writeSeenUrls(db, seen);
  } catch {
    // best-effort, không chặn thao tác xóa tin
  }
}

export async function scanExamNewsRss(
  db: BunSQLiteDatabase<typeof schema>,
  opts: {
    feeds?: ReadonlyArray<ExamNewsFeed>;
    fetchImpl?: typeof fetch;
    summarizeFn?: (item: ParsedRssItem) => Promise<string | null>;
    maxNewPerRun?: number;
  } = {},
): Promise<ExamNewsScanResult> {
  const feeds = opts.feeds ?? DEFAULT_EXAM_NEWS_FEEDS;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const maxNewPerRun = Math.max(1, Math.min(12, opts.maxNewPerRun ?? 6));

  const errors: string[] = [];
  const allItems: ParsedRssItem[] = [];

  for (const feed of feeds) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), RSS_FETCH_TIMEOUT_MS);
      let res: Response;
      try {
        res = await fetchImpl(feed.url, {
          headers: {
            "User-Agent": "HocGiHocDi-ExamNewsBot/1.0 (+https://hocgihocdi.online)",
            Accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
          },
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }
      if (!res.ok) {
        errors.push(`${feed.source}: HTTP ${res.status}`);
        continue;
      }
      const xml = await res.text();
      allItems.push(...parseRssItems(xml, feed.source));
    } catch (err) {
      errors.push(`${feed.source}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // Sắp xếp bài mới nhất lên đầu
  allItems.sort((a, b) => b.pubDateMs - a.pubDateMs);

  const relevant = allItems.filter((item) => isRelevantExamNews(item.title, item.description));

  // Tập URL đã tồn tại trong site_news + đã lưu trong system:rssSeenUrls (kể cả tin đã xóa/từ chối)
  const existingRows = await db.select({ sourceUrl: schema.siteNews.sourceUrl }).from(schema.siteNews);
  const seenUrls = await readSeenUrls(db);
  for (const row of existingRows) {
    const norm = normalizeNewsUrl(row.sourceUrl);
    if (norm) seenUrls.add(norm);
  }

  let insertedCount = 0;
  let skippedDuplicateCount = 0;

  for (const item of relevant) {
    if (insertedCount >= maxNewPerRun) break;
    const normUrl = normalizeNewsUrl(item.link);
    if (!normUrl || seenUrls.has(normUrl)) {
      skippedDuplicateCount += 1;
      continue;
    }

    let summary = "";
    if (opts.summarizeFn) {
      try {
        const aiText = await opts.summarizeFn(item);
        if (aiText && aiText.trim().length >= 20) {
          summary = aiText.trim().slice(0, 1000);
        }
      } catch {
        // Fallback êm sang trích đoạn sạch từ RSS
      }
    }
    if (!summary) {
      summary = buildFallbackSummary(item.title, item.description);
    }

    await db.insert(schema.siteNews).values({
      title: item.title,
      body: summary,
      source: item.source,
      sourceUrl: normUrl,
      status: "pending",
      publishedAt: null,
    });
    seenUrls.add(normUrl);
    insertedCount += 1;
  }

  // Giữ tối đa MAX_PENDING_SITE_NEWS (12) bản tin chờ duyệt mới nhất
  const pendingRows = await db
    .select({ id: schema.siteNews.id, sourceUrl: schema.siteNews.sourceUrl })
    .from(schema.siteNews)
    .where(eq(schema.siteNews.status, "pending"))
    .orderBy(desc(schema.siteNews.createdAt), desc(schema.siteNews.id));

  if (pendingRows.length > MAX_PENDING_SITE_NEWS) {
    const excess = pendingRows.slice(MAX_PENDING_SITE_NEWS);
    const excessIds = excess.map((r) => r.id);
    for (const row of excess) {
      const norm = normalizeNewsUrl(row.sourceUrl);
      if (norm) seenUrls.add(norm);
    }
    await db.delete(schema.siteNews).where(inArray(schema.siteNews.id, excessIds));
  }

  await writeSeenUrls(db, seenUrls);

  const finalPendingCount = Math.min(pendingRows.length, MAX_PENDING_SITE_NEWS);

  return {
    ok: true,
    scannedFeeds: feeds.length,
    fetchedItems: allItems.length,
    matchedItems: relevant.length,
    insertedCount,
    skippedDuplicateCount,
    pendingCount: finalPendingCount,
    errors,
  };
}
