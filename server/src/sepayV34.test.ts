import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildBranded404ResponseV34,
  ensureV34SchemaAndHygiene,
  getShowroomOrdersAdminSummary,
  injectSeoCanonicalAndMetaIntoIndexHtml,
  interceptSecurityAndSeoPreRoutingV34,
  isAuthorizedDriveVideoId,
  isLegitimateSpaRouteV34,
  serveLocalMp4WithIosByteRange,
} from "./sepayV34Extensions";

function req(path: string, init?: RequestInit) {
  return new Request(`https://hocgihocdi.online${path}`, init);
}

describe("V3.4 SEO firewall", () => {
  test("alias, webhook method, sensitive path and whitelist", async () => {
    const alias = interceptSecurityAndSeoPreRoutingV34(req("/khoa-hoc"), new URL("https://hocgihocdi.online/khoa-hoc"), "1.2.3.4");
    expect(alias?.status).toBe(301);
    expect(alias?.headers.get("location")).toBe("/bang-gia");

    const hook = interceptSecurityAndSeoPreRoutingV34(req("/sepay-webhook"), new URL("https://hocgihocdi.online/sepay-webhook"), "1.2.3.5");
    expect(hook?.status).toBe(405);
    expect(((await hook!.json()) as { methodRequired?: string }).methodRequired).toBe("POST");

    const env = interceptSecurityAndSeoPreRoutingV34(req("/.env"), new URL("https://hocgihocdi.online/.env"), "1.2.3.6");
    expect(env?.status).toBe(403);
    expect(await env!.text()).toBe("");

    expect(isLegitimateSpaRouteV34("/lop-hoc/hoc-sinh")).toBe(true);
    expect(isLegitimateSpaRouteV34("/thi/abc123")).toBe(true);
    expect(isLegitimateSpaRouteV34("/digital-sat/825")).toBe(true);
    expect(isLegitimateSpaRouteV34("/chinh-sach/bao-mat-du-lieu")).toBe(true);
    expect(isLegitimateSpaRouteV34("/webhook")).toBe(false);
    expect(isLegitimateSpaRouteV34("/chinh-sach/khong-ton-tai")).toBe(false);

    const notFound = buildBranded404ResponseV34(req("/webhook"), "/webhook");
    expect(notFound.status).toBe(404);
    expect(notFound.headers.get("x-robots-tag")).toContain("noindex");
    expect(await notFound.text()).toContain("∑");
  });

  test("canonical uses fixed public origin", () => {
    const html = injectSeoCanonicalAndMetaIntoIndexHtml(
      "<html><head><title>Old</title></head><body></body></html>",
      req("/bang-gia?utm_source=x", { headers: { host: "evil.example" } }),
      new URL("https://evil.example/bang-gia?utm_source=x"),
    );
    expect(html).toContain('href="https://hocgihocdi.online/bang-gia"');
    expect(html).not.toContain("evil.example");
  });
});

describe("V3.4 video and admin data", () => {
  test("range response and public-only Drive authorization", async () => {
    const dir = mkdtempSync(join(tmpdir(), "v34-"));
    const file = join(dir, "x.mp4");
    writeFileSync(file, Buffer.alloc(2048, 7));
    const res = serveLocalMp4WithIosByteRange(req("/x.mp4", { headers: { range: "bytes=10-19" } }), file);
    expect(res.status).toBe(206);
    expect(res.headers.get("content-type")).toBe("video/mp4");
    expect(res.headers.get("content-range")).toBe("bytes 10-19/2048");
    expect((await res.arrayBuffer()).byteLength).toBe(10);

    const sqlite = new Database(":memory:");
    sqlite.exec(`
      CREATE TABLE solution_videos (id INTEGER PRIMARY KEY, video_url TEXT, video_blob_key TEXT, visibility TEXT);
      CREATE TABLE lessons (id INTEGER PRIMARY KEY, course_id INTEGER, video_url TEXT, video_blob_key TEXT);
      CREATE TABLE courses (id INTEGER PRIMARY KEY, status TEXT, storefront_shelf TEXT);
      INSERT INTO solution_videos VALUES (1,'https://drive.google.com/file/d/AAAAAAAAAAAAAAAAAAAA/view',NULL,'public');
      INSERT INTO solution_videos VALUES (2,'https://drive.google.com/file/d/BBBBBBBBBBBBBBBBBBBB/view',NULL,'private');
    `);
    const db = drizzle(sqlite);
    expect(isAuthorizedDriveVideoId(db, "AAAAAAAAAAAAAAAAAAAA")).toBe(true);
    expect(isAuthorizedDriveVideoId(db, "BBBBBBBBBBBBBBBBBBBB")).toBe(false);
  });

  test("invoice schema and revenue summary use live rows", () => {
    const sqlite = new Database(":memory:");
    sqlite.exec(`
      CREATE TABLE orders (
        id INTEGER PRIMARY KEY, order_code TEXT, learner_name TEXT, learner_email TEXT,
        amount_vnd INTEGER, status TEXT, course_id INTEGER, bundle_id INTEGER,
        created_at INTEGER, updated_at INTEGER
      );
      CREATE TABLE courses (id INTEGER PRIMARY KEY, title TEXT);
      CREATE TABLE product_bundles (id INTEGER PRIMARY KEY, title TEXT);
      INSERT INTO courses VALUES (22,'TN');
      INSERT INTO orders VALUES (1,'HT1','A','a@example.com',199000,'paid',22,NULL,1,${Date.now()});
      INSERT INTO orders VALUES (2,'HT2','B','b@example.com',299000,'pending',22,NULL,2,${Date.now()});
    `);
    const db = drizzle(sqlite);
    ensureV34SchemaAndHygiene(db);
    const summary = getShowroomOrdersAdminSummary(db);
    expect(summary.totalPaidRevenueVnd).toBe(199000);
    expect(summary.paidCount).toBe(1);
    expect(summary.pendingCount).toBe(1);
    expect(summary.orders).toHaveLength(2);
  });
});
