import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import * as schema from "./schema";
import { Actions } from "./actions";
import {
  isRelevantExamNews,
  MAX_PENDING_SITE_NEWS,
  normalizeNewsUrl,
  parseRssItems,
  scanExamNewsRss,
} from "./examNewsRss";
import { createMigratedTestDb } from "./testDb";
import type { Ctx } from "./standalone/shim";

function fakeCtx(db: ReturnType<typeof createMigratedTestDb>["db"], isOwner = true): Ctx {
  return {
    db: (() => db) as unknown as Ctx["db"],
    viewer: isOwner ? { isOwner: true } : undefined,
    invalidateQueries: () => {},
  } as unknown as Ctx;
}

const SAMPLE_RSS_XML = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>VnExpress - Giáo dục</title>
    <item>
      <title><![CDATA[ĐHQG TP HCM công bố lịch thi V-ACT 2027 đợt 1]]></title>
      <link>https://vnexpress.net/lich-thi-vact-2027-4900001.html?utm_source=rss</link>
      <description><![CDATA[<a href="https://vnexpress.net/x"><img src="a.jpg" /></a>Kỳ thi đánh giá năng lực V-ACT đợt 1 tổ chức cuối tháng 3. Thí sinh đăng ký trực tuyến từ tháng 1.]]></description>
      <pubDate>Sat, 19 Dec 2026 09:00:00 +0700</pubDate>
    </item>
    <item>
      <title>Công bố cấu trúc đề Toán thi tốt nghiệp THPT mới</title>
      <link>https://vnexpress.net/cau-truc-de-toan-thpt-4900002.html</link>
      <description>Bộ GD&amp;ĐT giữ ổn định cấu trúc trắc nghiệm nhiều lựa chọn, đúng sai và trả lời ngắn.</description>
      <pubDate>Sat, 19 Dec 2026 08:00:00 +0700</pubDate>
    </item>
    <item>
      <title>Học sinh tiểu học vẽ tranh bảo vệ môi trường</title>
      <link>https://vnexpress.net/hoc-sinh-ve-tranh-4900003.html</link>
      <description>Hoạt động ngoại khóa cuối tuần của các trường tiểu học.</description>
      <pubDate>Sat, 19 Dec 2026 07:00:00 +0700</pubDate>
    </item>
  </channel>
</rss>`;

describe("examNewsRss", () => {
  test("parseRssItems & isRelevantExamNews lọc đúng tin thi cử và chuẩn hóa link", () => {
    const items = parseRssItems(SAMPLE_RSS_XML, "VnExpress Giáo dục");
    expect(items.length).toBe(3);
    expect(items[0]?.link).toBe("https://vnexpress.net/lich-thi-vact-2027-4900001.html");
    expect(items[0]?.description).not.toContain("<img");
    expect(items[1]?.description).toContain("Bộ GD&ĐT");

    expect(isRelevantExamNews(items[0]!.title, items[0]!.description)).toBe(true);
    expect(isRelevantExamNews(items[1]!.title, items[1]!.description)).toBe(true);
    expect(isRelevantExamNews(items[2]!.title, items[2]!.description)).toBe(false);
    expect(normalizeNewsUrl("https://vnexpress.net/a.html?utm_medium=web#top")).toBe("https://vnexpress.net/a.html");
  });

  test("scanExamNewsRss chống trùng tuyệt đối kể cả tin đã xóa & giữ nguyên link thật từ RSS", async () => {
    const { db } = createMigratedTestDb({ foreignKeys: false });
    const fakeFetch = (async (url: string) => {
      if (url.includes("broken.example")) throw new Error("network timeout");
      return new Response(SAMPLE_RSS_XML, { status: 200 });
    }) as unknown as typeof fetch;

    const feeds = [
      { source: "VnExpress Giáo dục", url: "https://vnexpress.net/rss/giao-duc.rss" },
      { source: "Nguồn lỗi giả lập", url: "https://broken.example/rss" },
    ];

    // Lần 1: chèn 2 tin khớp (bỏ qua 1 tin tiểu học, bắt lỗi êm nguồn hỏng)
    const first = await scanExamNewsRss(db, { feeds, fetchImpl: fakeFetch });
    expect(first.ok).toBe(true);
    expect(first.insertedCount).toBe(2);
    expect(first.errors.length).toBe(1);

    const rowsAfter1 = await db.select().from(schema.siteNews);
    expect(rowsAfter1.length).toBe(2);
    expect(rowsAfter1.every((r) => r.status === "pending")).toBe(true);
    expect(rowsAfter1.every((r) => r.source === "VnExpress Giáo dục")).toBe(true);
    expect(rowsAfter1.map((r) => r.sourceUrl)).toContain("https://vnexpress.net/lich-thi-vact-2027-4900001.html");

    // Lần 2: chạy lại cùng RSS -> 0 tin mới (chống trùng 100%)
    const second = await scanExamNewsRss(db, { feeds, fetchImpl: fakeFetch });
    expect(second.insertedCount).toBe(0);
    expect(second.skippedDuplicateCount).toBe(2);

    // Admin xóa 1 tin chờ duyệt -> hệ thống ghi nhớ URL để lần 3 KHÔNG gợi ý lại
    const targetId = rowsAfter1[0]!.id;
    await Actions.deleteSiteNews.handler(fakeCtx(db, true), { id: targetId });
    const third = await scanExamNewsRss(db, { feeds, fetchImpl: fakeFetch });
    expect(third.insertedCount).toBe(0);
    expect(third.skippedDuplicateCount).toBe(2);

    // Kiểm tra key nội bộ system:rssSeenUrls không rò ra getSiteContent (kể cả với owner)
    const content = await Actions.getSiteContent.handler(fakeCtx(db, true), {});
    expect(content.blocks.some((b) => b.key.startsWith("system:"))).toBe(false);
  });

  test("giữ tối đa 12 bản tin pending mới nhất và không chạm tin đã approved", async () => {
    const { db } = createMigratedTestDb({ foreignKeys: false });
    await db.insert(schema.siteNews).values({
      title: "Tin đã duyệt",
      body: "Nội dung đã duyệt",
      source: "Bộ GD&ĐT",
      sourceUrl: "https://moet.gov.vn/approved-1",
      status: "approved",
      publishedAt: new Date(),
    });
    for (let i = 1; i <= 15; i += 1) {
      await db.insert(schema.siteNews).values({
        title: `Tin thi tốt nghiệp THPT #${i}`,
        body: "Mô tả ngắn",
        source: "VnExpress Giáo dục",
        sourceUrl: `https://vnexpress.net/old-${i}.html`,
        status: "pending",
      });
    }
    const res = await scanExamNewsRss(db, {
      feeds: [{ source: "VnExpress Giáo dục", url: "https://vnexpress.net/rss/giao-duc.rss" }],
      fetchImpl: (async () => new Response(SAMPLE_RSS_XML, { status: 200 })) as unknown as typeof fetch,
    });
    expect(res.pendingCount).toBe(MAX_PENDING_SITE_NEWS);
    const pending = await db.select().from(schema.siteNews).where(eq(schema.siteNews.status, "pending"));
    const approved = await db.select().from(schema.siteNews).where(eq(schema.siteNews.status, "approved"));
    expect(pending.length).toBe(MAX_PENDING_SITE_NEWS);
    expect(approved.length).toBe(1);
  });

  test("site_blocks mới (menu động, examCardsJson, giáo viên, 2 trang con) lưu và đọc chuẩn", async () => {
    const { db } = createMigratedTestDb({ foreignKeys: false });
    const ctx = fakeCtx(db, true);
    const keysToTest = [
      { key: "navCasio", value: "Máy tính Casio", visible: true },
      { key: "navShuffle", value: "Trộn đề", visible: false },
      { key: "navPricing", value: "Học phí", visible: true },
      { key: "teacherRegisterSection", value: "Giáo viên", visible: false },
      { key: "publicLibTitle", value: "Kho đề thi chọn lọc", visible: true },
      { key: "casioLabTitle", value: "Phòng thực hành Casio", visible: true },
      {
        key: "examCardsJson",
        value: JSON.stringify([
          {
            id: "custom-1",
            name: "Kỳ thi thử 2027",
            examDate: "2027-04-15",
            dateText: "",
            tentative: true,
            registration: "Đăng ký tháng 3",
            infoLabel: "Bộ GD&ĐT",
            infoUrl: "https://moet.gov.vn",
            visible: true,
          },
        ]),
        visible: true,
      },
    ];
    for (const item of keysToTest) {
      const saved = await Actions.saveSiteBlock.handler(ctx, item);
      expect(saved.ok).toBe(true);
    }
    const guest = await Actions.getSiteContent.handler(fakeCtx(db, false), {});
    expect(guest.blocks.find((b) => b.key === "navCasio")?.value).toBe("Máy tính Casio");
    expect(guest.blocks.find((b) => b.key === "navShuffle")?.value).toBe("");
    expect(guest.blocks.find((b) => b.key === "teacherRegisterSection")?.visible).toBe(false);
    expect(guest.blocks.find((b) => b.key === "examCardsJson")?.value).toContain("Kỳ thi thử 2027");
  });
});
