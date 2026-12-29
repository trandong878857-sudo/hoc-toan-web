import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { Actions as actions } from "./actions";
import { getPublicShowroomCatalog } from "./commercialShowroomService";
import { ensureBankAuditTierColumnsW7Db } from "./policy/approvedBankSql";
import { getCanonicalPlatformCounts } from "./policy/canonicalCounts";
import { ensureContractV99Schema, executeThroughSixKernelGates } from "./policy/kernelGates";
import { injectRouteSeoHtml, resolveRouteSeoMeta } from "./seoService";
import { ensureV34SchemaAndHygiene } from "./sepayV34Extensions";
import { createMigratedTestDb } from "./testDb";

const ROOT = join(import.meta.dir, "..", "..");

function createSeededK7BenchmarkDb() {
  const { sqlite, db } = createMigratedTestDb();
  ensureV34SchemaAndHygiene(db);
  ensureBankAuditTierColumnsW7Db(db);

  sqlite.transaction(() => {
    const insLesson = sqlite.prepare(
      "INSERT INTO bank_lessons (id, owner_id, grade, chapter, title, created_at, updated_at) VALUES (?, 0, 'Lớp 12', 'Chương I', ?, 1700000000, 1700000000)",
    );
    for (let i = 1; i <= 20; i++) {
      insLesson.run(i, `Bài ${i}: Chuyên đề Toán 12 #${i}`);
    }

    const insQ = sqlite.prepare(
      `INSERT INTO bank_questions (id, owner_id, grade, lesson, question_type, level, status, visibility, prompt_tex, options_json, answer_tex, explanation_tex, audit_count, tier_code, created_at, updated_at)
       VALUES (?, 0, 'Lớp 12', ?, 'multiple_choice', ?, 'approved', 'public', ?, '["$1$","$2$","$3$","$4$"]', 'A', 'Ta có đạo hàm $f''(x) > 0$.', 2, 'G12_C1_M2', 1700000000, 1700000000)`,
    );
    for (let i = 1; i <= 2000; i++) {
      const lid = ((i - 1) % 20) + 1;
      insQ.run(
        i,
        `Bài ${lid}: Chuyên đề Toán 12 #${lid}`,
        ((i - 1) % 4) + 1,
        `Cho hàm số $y = x^3 - 3x + ${i}$ có đồ thị $(C_{${i}})$. Tìm số điểm cực trị.`,
      );
    }

    const insVid = sqlite.prepare(
      `INSERT INTO solution_videos (id, owner_id, title, kind, track, summary, bank_lesson_id, bank_question_id, visibility, video_url, duration_sec, created_at, updated_at)
       VALUES (?, 0, ?, 'solution', 'Lớp 12', ?, ?, ?, 'public', ?, 80, 1700000000, 1700000000)`,
    );
    for (let i = 1; i <= 1000; i++) {
      const lid = ((i - 1) % 20) + 1;
      insVid.run(
        i,
        `Video chữa câu #${i}`,
        `Bài ${lid}: Chuyên đề Toán 12 #${lid}`,
        lid,
        i,
        `https://cdn.example.com/v/${i}.mp4`,
      );
    }

    const insEx = sqlite.prepare(
      `INSERT INTO library_exams (id, owner_id, owner_approved, title, school, province, school_year, exam_type, status, visibility, inferred_grade, inferred_term, created_at, updated_at)
       VALUES (?, 0, 1, ?, 'THPT Chuyên', 'Tây Ninh', '2026–2027', 'Thi thử TN THPT', 'published', 'public', ?, 'THPT', 1700000000, 1700000000)`,
    );
    const insExQ = sqlite.prepare(
      `INSERT INTO library_exam_questions (exam_id, position, question_type, section, level, prompt_tex, options_json, answer_tex, explanation_tex, bank_question_id)
       VALUES (?, ?, 'multiple_choice', 'PHẦN I', 2, ?, '["1","2","3","4"]', 'A', 'Lời giải chi tiết câu thi.', ?)`,
    );
    const heavyPrompt = "Cho hàm số $f(x) = \\int_0^x (t^2 - 4t + 3)e^t dt$ ".repeat(8);
    for (let e = 1; e <= 88; e++) {
      insEx.run(e, `Đề thi thử TN THPT 2027 số ${e}`, e <= 86 ? "12" : "");
      for (let p = 1; p <= 25; p++) {
        insExQ.run(e, p, heavyPrompt, ((e - 1) * 20 + p) % 2000 + 1);
      }
    }
  })();

  return { sqlite, db };
}

describe("Wave 6 Final (K7-1..K7-4) & Gate G6 Verification + AFTER Metrics", () => {
  test("K7-1: SSR metadata, AggregateOffer & data-ssr-catalog-summary on / and /bang-gia; 0 SQL queries on non-SEO routes", () => {
    const { db } = createSeededK7BenchmarkDb();
    const baseTpl = `<!doctype html><html><head><title>Học Toán</title></head><body><div data-generated-space-root><div class="app-shell"><div class="loading full">Đang mở không gian học…</div></div></div></body></html>`;

    const homeMeta = resolveRouteSeoMeta(db, "/", "https://hocgihocdi.online");
    expect(homeMeta).not.toBeNull();
    expect(homeMeta!.description).toContain("39.000đ");
    expect(homeMeta!.ssrBodyHtml).toContain('data-ssr-catalog-summary="true"');
    expect(homeMeta!.ssrBodyHtml).toContain('data-route="/"');
    expect(homeMeta!.ssrBodyHtml).toContain("2.000 câu hỏi Toán 10–11–12");
    expect(homeMeta!.ssrBodyHtml).toContain("88 đề thi chọn lọc");

    const injectedHome = injectRouteSeoHtml(baseTpl, homeMeta!);
    expect(injectedHome).not.toContain("Đang mở không gian học…");
    expect(injectedHome).toContain('data-ssr-catalog-summary="true"');
    expect(injectedHome).toContain("application/ld+json");

    const pricingMeta = resolveRouteSeoMeta(db, "/bang-gia", "https://hocgihocdi.online");
    expect(pricingMeta).not.toBeNull();
    expect(pricingMeta!.canonicalUrl).toBe("https://hocgihocdi.online/bang-gia");
    expect(pricingMeta!.ssrBodyHtml).toContain('data-route="/bang-gia"');
    const offers = (pricingMeta!.jsonLd as { offers: { lowPrice: string; highPrice: string; offerCount: string } }).offers;
    expect(offers.lowPrice).toBe("0");
    expect(Number(offers.highPrice)).toBeGreaterThanOrEqual(249_000);
    expect(Number(offers.offerCount)).toBeGreaterThanOrEqual(5);

    let spyQueries = 0;
    const origAll = db.all.bind(db);
    (db as unknown as { all: typeof db.all }).all = ((...args: Parameters<typeof db.all>) => {
      spyQueries += 1;
      return origAll(...args);
    }) as typeof db.all;

    expect(resolveRouteSeoMeta(db, "/hoc/hom-nay", "https://hocgihocdi.online")).toBeNull();
    expect(resolveRouteSeoMeta(db, "/ngan-hang", "https://hocgihocdi.online")).toBeNull();
    expect(resolveRouteSeoMeta(db, "/video", "https://hocgihocdi.online")).toBeNull();
    expect(resolveRouteSeoMeta(db, "/chinh-sach/khong-ton-tai", "https://hocgihocdi.online")).toBeNull();
    expect(spyQueries).toBe(0);
  });

  test("K7-2: 6 K7 SQLite indexes, pageOnly bank pagination speedup, selective listExamLibrary, fast getWorkspace & exact mutation-stamp cache", async () => {
    const { sqlite, db } = createSeededK7BenchmarkDb();

    const idxNames = new Set(
      (sqlite.query("SELECT name FROM sqlite_master WHERE type = 'index'").all() as Array<{ name: string }>).map(
        (r) => r.name,
      ),
    );
    for (const expectedIdx of [
      "idx_k7_leq_exam_cover",
      "idx_k7_lex_vis_status_updated",
      "idx_k7_tsh_query",
      "idx_k7_sv_owner_vis_updated",
      "idx_k7_sv_bank_qid",
      "idx_k7_sv_bank_lesson_vis",
    ]) {
      expect(idxNames.has(expectedIdx)).toBe(true);
    }

    const ctx = {
      viewer: { isOwner: true },
      db: () => db,
      invalidateQueries: () => undefined,
      blobs: { getUrl: async () => null },
    } as never;

    const tFull0 = performance.now();
    const fullBank = await actions.listQuestionBank.handler(ctx, {
      search: "",
      sortBy: "newest",
      limit: 30,
      offset: 0,
    });
    const fullBankMs = performance.now() - tFull0;
    const fullPayloadBytes = Buffer.byteLength(JSON.stringify(fullBank), "utf8");

    const tPage0 = performance.now();
    const pageBank = await actions.listQuestionBank.handler(ctx, {
      search: "",
      sortBy: "newest",
      limit: 30,
      offset: 30,
      pageOnly: true,
    });
    const pageBankMs = performance.now() - tPage0;
    const pagePayloadBytes = Buffer.byteLength(JSON.stringify(pageBank), "utf8");

    expect(fullBank.summary.total).toBe(2000);
    expect(fullBank.summary.kt2PassCount).toBe(2000);
    expect(pageBank.questions.length).toBe(30);
    expect(pageBank.questionTotal).toBe(2000);
    expect(pageBank.lessons.length).toBe(0);
    expect(pagePayloadBytes).toBeLessThan(fullPayloadBytes);
    expect(pageBankMs).toBeLessThan(50);

    const tLib1 = performance.now();
    const lib1 = await actions.listExamLibrary.handler(ctx, {});
    const libColdMs = performance.now() - tLib1;
    expect(lib1.exams.length).toBe(88);

    const tLib2 = performance.now();
    const lib2 = await actions.listExamLibrary.handler(ctx, {});
    const libWarmMs = performance.now() - tLib2;
    expect(lib2.exams.length).toBe(88);

    const tWs0 = performance.now();
    const ws = await actions.getWorkspace.handler(ctx, {});
    const wsMs = performance.now() - tWs0;
    expect(ws.courses.length).toBeGreaterThanOrEqual(5);
    expect(wsMs).toBeLessThan(60);

    sqlite.run(
      "INSERT INTO bank_questions (owner_id, grade, lesson, question_type, level, status, visibility, prompt_tex, options_json, answer_tex, explanation_tex, audit_count, created_at, updated_at) VALUES (0, 'Lớp 12', 'Bài 1: Chuyên đề Toán 12 #1', 'multiple_choice', 2, 'approved', 'public', 'Câu mới K7', '[]', 'A', '', 2, 1700000000, 1700000000)",
    );
    const tCntCold0 = performance.now();
    const cCold = getCanonicalPlatformCounts(db);
    const cntColdMs = performance.now() - tCntCold0;
    expect(cCold.bankQuestionCount).toBe(2001);

    const tCntWarm0 = performance.now();
    const cWarm = getCanonicalPlatformCounts(db);
    const cntWarmMs = performance.now() - tCntWarm0;
    expect(cWarm.bankQuestionCount).toBe(2001);
    expect(cntWarmMs).toBeLessThan(2);

    sqlite.run(
      "INSERT INTO bank_questions (owner_id, grade, lesson, question_type, level, status, visibility, prompt_tex, options_json, answer_tex, explanation_tex, audit_count, created_at, updated_at) VALUES (0, 'Lớp 12', 'Bài 1: Chuyên đề Toán 12 #1', 'multiple_choice', 2, 'approved', 'public', 'Câu mới K7 #2', '[]', 'A', '', 2, 1700000000, 1700000000)",
    );
    const cAfterMut = getCanonicalPlatformCounts(db);
    expect(cAfterMut.bankQuestionCount).toBe(2002);

    const tCatCold0 = performance.now();
    const cat1 = getPublicShowroomCatalog(db, { ownerPreview: false });
    const catColdMs = performance.now() - tCatCold0;
    const tCatWarm0 = performance.now();
    const cat2 = getPublicShowroomCatalog(db, { ownerPreview: false });
    const catWarmMs = performance.now() - tCatWarm0;
    expect(cat2.examPacks.length).toBe(cat1.examPacks.length);
    expect(catWarmMs).toBeLessThan(2);

    console.log(
      `[K7-BENCHMARK] bankFull=${fullBankMs.toFixed(2)}ms (${(fullPayloadBytes / 1024).toFixed(1)}KiB) -> bankPageOnly=${pageBankMs.toFixed(2)}ms (${(pagePayloadBytes / 1024).toFixed(1)}KiB) | examLibCold=${libColdMs.toFixed(2)}ms -> examLibWarm=${libWarmMs.toFixed(2)}ms | getWorkspace=${wsMs.toFixed(2)}ms | countsCold=${cntColdMs.toFixed(2)}ms -> countsWarm=${cntWarmMs.toFixed(3)}ms | showroomCold=${catColdMs.toFixed(2)}ms -> showroomWarm=${catWarmMs.toFixed(3)}ms`,
    );
  });

  test("K7-3 & K7-4: Real createRoot entry in index.html, entry graph <= 600 KiB raw / <= 175 KiB br, header CSS & CasioDrawer parity", () => {
    const themeCss = readFileSync(join(ROOT, "client/src/theme.css"), "utf8");
    const fastLanding = readFileSync(join(ROOT, "client/src/PublicFastLanding.tsx"), "utf8");
    const pricingSrc = readFileSync(join(ROOT, "client/src/PublicPricingPage.tsx"), "utf8");
    const checkoutSrc = readFileSync(join(ROOT, "client/src/CheckoutSepayV34.tsx"), "utf8");
    const videoBrowserSrc = readFileSync(join(ROOT, "client/src/VideoCatalogBrowser.tsx"), "utf8");

    expect(themeCss).toContain(".public-header.public-header-v38");
    expect(themeCss).toContain(".ssr-catalog-shell");
    expect(fastLanding).toContain("CasioDrawerLazy");
    expect(fastLanding).toContain("useEscapeDismiss(authMenuOpen");
    expect(fastLanding).toContain('onElevateToFullApp("/tron-de")');
    expect(pricingSrc).toContain("pricing-showroom-heading");
    expect(checkoutSrc).toContain("Tải Bảng Đèn Tín Hiệu Thanh Toán & Gmail quá 15 giây");
    expect(videoBrowserSrc).toContain("aria-posinset={posInSet}");
    expect(videoBrowserSrc).toContain("data-mounted-card-count={items.length}");

    const distDir = join(ROOT, "client/dist");
    const indexHtml = readFileSync(join(distDir, "index.html"), "utf8");
    expect(indexHtml).not.toContain("/assets/assets/");
    const scriptMatch = indexHtml.match(/<script\s+type="module"\s+crossorigin\s+src="\/assets\/([^"]+\.js)"><\/script>/);
    expect(scriptMatch).not.toBeNull();
    const entryFile = scriptMatch![1]!;
    const entryBody = readFileSync(join(distDir, "assets", entryFile), "utf8");
    // Minify đổi tên createRoot; entry thật vẫn chứa root selector và lệnh render.
    expect(entryBody).toContain("data-generated-space-root");
    expect(entryBody).toContain(".render(");

    const visited = new Set<string>();
    const queue = [entryFile];
    while (queue.length > 0) {
      const f = queue.shift()!;
      if (visited.has(f)) continue;
      const p = join(distDir, "assets", f);
      if (!existsSync(p)) continue;
      visited.add(f);
      const txt = readFileSync(p, "utf8");
      expect(txt).not.toContain("/assets/assets/");
      for (const m of txt.matchAll(/(?:\bfrom|\bimport)\s*["'](?:\.\/|\/assets\/)([^"']+\.js)["']/g)) {
        if (m[1] && !visited.has(m[1])) queue.push(m[1]);
      }
    }

    let graphRaw = 0;
    let graphBr = 0;
    for (const f of visited) {
      const p = join(distDir, "assets", f);
      graphRaw += statSync(p).size;
      graphBr += statSync(`${p}.br`).size;
    }
    expect(graphRaw).toBeLessThanOrEqual(600 * 1024);
    expect(graphBr).toBeLessThanOrEqual(175 * 1024);

    const allAssetJs = readdirSync(join(distDir, "assets")).filter((f) => f.endsWith(".js"));
    expect(allAssetJs.some((f) => f.includes("App-") && !visited.has(f))).toBe(true);
    expect(allAssetJs.some((f) => f.includes("PublicFastLanding-") && !visited.has(f))).toBe(true);
  });

  test("Gate G6: SSR HTML routes send no-store headers & Six-Gate pipeline enforces G6 output redaction + private, no-store", async () => {
    const serverSrc = readFileSync(join(ROOT, "server/src/standalone/server.ts"), "utf8");
    expect(serverSrc).toContain("resolveRouteSeoMeta(rt.db, pathname, reqOrigin)");
    expect(serverSrc).toContain("injectRouteSeoHtml(baseHtml, seoMeta)");
    expect(serverSrc).toContain("ANTI_STALE_HTML_SW_HEADERS");

    const sqlite = new Database(":memory:");
    ensureContractV99Schema(sqlite);
    const res = await executeThroughSixKernelGates({
      rawSqlite: sqlite,
      evalCtx: {
        appEnv: "production",
        vector: {
          action: "getStudentDashboardBySession",
          op: "OP_READ",
          sensitivity: "S3_CHILD_PII_FIN",
          scope: "SC_SELF",
          rev: "REV_INSTANT",
        },
        principal: {
          kind: "student",
          id: 42,
          status: "active",
          tokenEpoch: 1,
          liveSessionEpoch: 1,
          entitlementVer: 1,
        },
        targetResourceOwnerId: 42,
        hasActiveEntitlementOrMidAttemptGrace: true,
      },
      runHandlerG5: async () => ({ questionId: 101, answerTex: "SECRET_ANSWER_A" }),
      redactOutputG6: (raw) => ({ ...raw, answerTex: "[REDACTED_G6]" }),
    });

    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("private, no-store");
    expect(res.body.data?.answerTex).toBe("[REDACTED_G6]");
  });
});
