// ==============================================================================
// Đợt 5.3 — Bộ Test Thực Chứng (MP4 Duration, Video Catalog Phân trang/Facet/RBAC,
// Nén HTTP Brotli/Gzip, Tách biệt MEDIA_STREAM_SECRET, và B6 Dry-Run Mặc Định)
// ==============================================================================
import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { Database } from "bun:sqlite";
import { Actions } from "./actions";
import { createMigratedTestDb } from "./testDb";
import type { Ctx } from "./standalone/shim";
import { ensureContractV99Schema } from "./policy/kernelGates";
import { ensureV34SchemaAndHygiene } from "./sepayV34Extensions";
import { readMp4DurationSec } from "./mp4Duration";
import { compressJsonResponseIfAccepted } from "./standalone/httpCompression";
import {
  getPublicShowroomCatalog,
  hasActiveTripwireAccessToCourse,
  resolveTripwireTargetCourse,
  setStudentTripwireTargetPreference,
  signSolutionVideoStreamUrl,
} from "./commercialShowroomService";
import * as schema from "./schema";

function writeBox(type: string, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + payload.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, out.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(payload, 8);
  return out;
}

function makeMvhdV0Payload(timescale: number, duration: number): Uint8Array {
  const payload = new Uint8Array(100);
  const view = new DataView(payload.buffer);
  payload[0] = 0; // version 0, flags = 0,0,0
  view.setUint32(12, timescale, false);
  view.setUint32(16, duration, false);
  return payload;
}

function makeMvhdV1Payload(timescale: number, durationBig: bigint): Uint8Array {
  const payload = new Uint8Array(112);
  const view = new DataView(payload.buffer);
  payload[0] = 1; // version 1, flags = 0,0,0
  view.setUint32(20, timescale, false);
  view.setBigUint64(24, durationBig, false);
  return payload;
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

function makeCtxForTest(
  db: ReturnType<typeof createMigratedTestDb>["db"],
  opts: { isOwner?: boolean; onBlobGetUrl?: (key: string) => void } = {},
): Ctx {
  return {
    db: (() => db) as unknown as Ctx["db"],
    viewer: opts.isOwner ? { isOwner: true } : undefined,
    invalidateQueries: () => {},
    blobs: {
      put: async () => ({ key: "k", url: "/media/k" }),
      getUrl: async (key: string) => {
        opts.onBlobGetUrl?.(key);
        return `/media/${key}?sig=signed_test_sig`;
      },
      signPathQuery: (key: string) => `sig=casio_${key.length}`,
      delete: async () => {},
    },
  } as unknown as Ctx;
}

function sha256Hex(raw: string): string {
  return createHash("sha256").update(raw, "utf8").digest("hex");
}

describe("Đợt 5.3 — Video Catalog Phân trang/Facet/RBAC, MP4 Duration, Nén HTTP & B6 Dry-Run", () => {
  test("C1+B7 MP4 Duration: Đọc moov->mvhd ở đầu file (v0) & cuối file 220KB (v1) chỉ tốn <= 128KB RAM, file lỗi trả null (0 gán bừa 0)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dot53-mp4-"));
    try {
      const ftyp = writeBox("ftyp", new Uint8Array([0x69, 0x73, 0x6f, 0x6d, 0, 0, 2, 0]));
      const mdatBig = writeBox("mdat", new Uint8Array(220 * 1024));

      // 1) Fast-start MP4: moov (mvhd v0: 245.4s -> 245s) nằm ở đầu file
      const moovHead = writeBox("moov", writeBox("mvhd", makeMvhdV0Payload(1000, 245_400)));
      const fastPath = join(dir, "head_faststart.mp4");
      writeFileSync(fastPath, concatBytes(ftyp, moovHead, mdatBig));
      const fastRes = await readMp4DurationSec(fastPath);
      expect(fastRes.durationSec).toBe(245);
      expect(fastRes.bytesRead).toBeLessThanOrEqual(64 * 1024);

      // 2) Tail-moov MP4: moov (mvhd v1 64-bit: 615s) nằm ở cuối file sau 220KB mdat
      const moovTail = writeBox("moov", writeBox("mvhd", makeMvhdV1Payload(90_000, BigInt(615 * 90_000))));
      const tailPath = join(dir, "tail_moov.mp4");
      writeFileSync(tailPath, concatBytes(ftyp, mdatBig, moovTail));
      const tailRes = await readMp4DurationSec(tailPath);
      expect(tailRes.durationSec).toBe(615);
      expect(tailRes.bytesRead).toBeLessThanOrEqual(128 * 1024);

      // 3) File hỏng / không phải MP4 / thiếu file -> null (KHÔNG bao giờ 0)
      const corruptPath = join(dir, "corrupt.mp4");
      writeFileSync(corruptPath, Buffer.from("not a valid mp4 payload at all"));
      const corruptRes = await readMp4DurationSec(corruptPath);
      expect(corruptRes.durationSec).toBeNull();

      const missingRes = await readMp4DurationSec(join(dir, "does-not-exist.mp4"));
      expect(missingRes.durationSec).toBeNull();

      // 4) Kiểm tra script backfill (dry-run vs apply) trên DB tạm
      const dbPath = join(dir, "backfill.db");
      const sq = new Database(dbPath);
      sq.exec(`
        CREATE TABLE solution_videos (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          video_blob_key TEXT,
          video_url TEXT,
          duration_sec INTEGER
        );
        INSERT INTO solution_videos (id, video_blob_key, video_url, duration_sec)
        VALUES
          (1, 'head_faststart.mp4', '/media/head_faststart.mp4', NULL),
          (2, 'tail_moov.mp4', '/media/tail_moov.mp4', NULL),
          (3, 'corrupt.mp4', '/media/corrupt.mp4', NULL),
          (4, NULL, 'https://youtube.com/watch?v=abc', NULL);
      `);
      sq.close();

      const dryProc = Bun.spawnSync(
        ["bun", "run", "scripts/backfill_video_duration.ts", "--db", dbPath, "--blobs-dir", dir],
        { cwd: join(import.meta.dir, "..", ".."), stdout: "pipe", stderr: "pipe" },
      );
      expect(dryProc.exitCode).toBe(0);
      const dryJson = JSON.parse(dryProc.stdout.toString());
      expect(dryJson.mode).toBe("dry-run");
      expect(dryJson.wouldUpdate).toBe(2);
      expect(dryJson.updated).toBe(0);

      const applyProc = Bun.spawnSync(
        ["bun", "run", "scripts/backfill_video_duration.ts", "--db", dbPath, "--blobs-dir", dir, "--apply"],
        { cwd: join(import.meta.dir, "..", ".."), stdout: "pipe", stderr: "pipe" },
      );
      expect(applyProc.exitCode).toBe(0);
      const applyJson = JSON.parse(applyProc.stdout.toString());
      expect(applyJson.mode).toBe("apply");
      expect(applyJson.updated).toBe(2);
      expect(applyJson.unreadable).toBe(1);
      expect(applyJson.skippedExternal).toBe(1);

      const sqCheck = new Database(dbPath, { readonly: true });
      const rows = sqCheck.query(`SELECT id, duration_sec FROM solution_videos ORDER BY id ASC`).all() as Array<{
        id: number;
        duration_sec: number | null;
      }>;
      sqCheck.close();
      expect(rows).toEqual([
        { id: 1, duration_sec: 245 },
        { id: 2, duration_sec: 615 },
        { id: 3, duration_sec: null },
        { id: 4, duration_sec: null },
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("C1+B7 queryVideoCatalog & getVideoCatalogFacets: RBAC chặt chẽ, đếm khớp 1:1, lọc AND, Q14956, NULLS LAST, lazy signing <= 24 và payload < 100KB raw / < 25KB br", async () => {
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
    ensureV34SchemaAndHygiene(db);
    const now = Date.now();

    // Tạo 1 giáo viên ngoài + phiên
    const gvTok = "tok_gv_dot53_catalog_001";
    const [gv] = await db
      .insert(schema.teachers)
      .values({
        name: "GV Đợt 5.3",
        email: "gv-dot53@example.com",
        passwordHash: "hash",
        status: "approved",
      })
      .returning({ id: schema.teachers.id });
    await db.insert(schema.teacherSessions).values({
      teacherId: gv!.id,
      tokenHash: sha256Hex(gvTok),
      sessionEpoch: 1,
      expiresAt: new Date(now + 86_400_000),
    });

    // Seed bài học 2 khối 11 & 12
    sqlite.exec(`
      INSERT INTO bank_lessons (id, owner_id, grade, chapter, title, created_at, updated_at)
      VALUES
        (11, 0, 'Lớp 12', 'Chương I. Hàm số', 'Bài 1: Đơn điệu', ${now}, ${now}),
        (12, 0, 'Lớp 11', 'Chương I. Lượng giác', 'Bài 1: Góc lượng giác', ${now}, ${now});
    `);

    // Seed 35 video public (có duration ngắn/vừa/dài/NULL + 1 video gắn câu Q14956) + 3 video private (2 của Owner, 1 của GV)
    for (let i = 1; i <= 35; i++) {
      const lessonId = i <= 25 ? 11 : 12;
      const dur = i % 5 === 0 ? "NULL" : i % 3 === 0 ? "720" : i % 2 === 0 ? "300" : "95";
      const bqId = i === 7 ? "14956" : "NULL";
      const title =
        i === 7
          ? "Chữa chi tiết câu cực trị hàm bậc ba đặc biệt"
          : `Video bài giải chuẩn số ${i}`;
      sqlite.exec(`
        INSERT INTO solution_videos (id, owner_id, title, kind, track, visibility, summary, question_tex, bank_lesson_id, bank_question_id, video_blob_key, video_url, duration_sec, created_at, updated_at)
        VALUES (${i}, 0, '${title}', '${i <= 30 ? "solution" : "lesson"}', '${lessonId === 11 ? "Toán 12" : "Toán 11"}', 'public', 'Tóm tắt câu ${i}', 'Đề câu ${i}', ${lessonId}, ${bqId}, 'vid_${i}.mp4', '/media/vid_${i}.mp4', ${dur}, ${now - (40 - i) * 1000}, ${now});
      `);
    }
    sqlite.exec(`
      INSERT INTO solution_videos (id, owner_id, title, kind, track, visibility, summary, question_tex, bank_lesson_id, video_blob_key, video_url, duration_sec, created_at, updated_at)
      VALUES
        (201, 0, 'Video nội bộ Owner 1', 'solution', 'Toán 12', 'private', '', '', 11, 'priv_o1.mp4', '/media/priv_o1.mp4', 120, ${now}, ${now}),
        (202, 0, 'Video nội bộ Owner 2', 'solution', 'Toán 12', 'private', '', '', 11, 'priv_o2.mp4', '/media/priv_o2.mp4', NULL, ${now}, ${now}),
        (203, ${gv!.id}, 'Video riêng tư GV ngoài', 'solution', 'Toán 11', 'private', '', '', 12, 'priv_gv.mp4', '/media/priv_gv.mp4', 210, ${now}, ${now});
    `);

    // Seed 2 thẻ Casio song ánh 580/880
    const calcBoth = JSON.stringify({
      fx580vnx: { videoUrl: "/casio-videos/c1_580.mp4" },
      fx880btg: { videoUrl: "/casio-videos/c1_880.mp4" },
    });
    const calc580Only = JSON.stringify({
      fx580vnx: { videoUrl: "/casio-videos/c2_580.mp4" },
    });
    sqlite.exec(`
      INSERT INTO casio_skills (code, skill_code, title, topic, badge, grade, prompt_tex, video_url, calculators_json, duration_sec, is_active, show_on_storefront, created_at, updated_at)
      VALUES
        ('CS53_1', 'SK_CS53_1', 'Casio tìm cực trị song ánh', 'Hàm số', '12', 12, 'Đề Casio 1', '/casio-videos/c1_580.mp4', '${calcBoth}', 150, 1, 1, ${now}, ${now}),
        ('CS53_2', 'SK_CS53_2', 'Casio giải phương trình 580', 'Lượng giác', '11', 11, 'Đề Casio 2', '/casio-videos/c2_580.mp4', '${calc580Only}', 220, 1, 1, ${now}, ${now});
    `);

    // 1) Guest: KHÔNG thấy video private dù cố truyền visibilityScope: "private"; lazy signing <= 24!
    const signedKeysGuest: string[] = [];
    const guestCtx = makeCtxForTest(db, {
      isOwner: false,
      onBlobGetUrl: (k) => signedKeysGuest.push(k),
    });

    const guestPage1 = Actions.queryVideoCatalog.response.parse(
      await Actions.queryVideoCatalog.handler(guestCtx, { page: 1, limit: 24 }),
    );
    const guestFacets = Actions.getVideoCatalogFacets.response.parse(
      await Actions.getVideoCatalogFacets.handler(guestCtx, {}),
    );
    expect(guestPage1.items.length).toBe(24);
    expect(guestPage1.totalFiltered).toBe(37); // 35 public + 2 casio (0 private!)
    expect(guestPage1.totalCardsInScope).toBe(guestFacets.totalCards);
    expect(guestPage1.privateCardCount).toBe(0);
    expect(guestPage1.items.every((it) => it.visibility === "public")).toBe(true);
    // Lazy signing: tổng số lần gọi blobs.getUrl PHẢI <= 24 (không ký toàn bộ 35 video!)
    expect(signedKeysGuest.length).toBeLessThanOrEqual(24);

    // Guest cố lọc visibilityScope = "private" -> bị khóa trả 0 kết quả
    const guestTryPrivate = await Actions.queryVideoCatalog.handler(guestCtx, {
      visibilityScope: "private",
      limit: 24,
    });
    expect(guestTryPrivate.totalFiltered).toBe(0);
    expect(guestTryPrivate.items.length).toBe(0);

    // 2) Owner thấy đủ toàn kho (35 public + 3 private + 2 casio = 40), đối xứng facet 1:1
    const ownerCtx = makeCtxForTest(db, { isOwner: true });
    const ownerFacets = Actions.getVideoCatalogFacets.response.parse(
      await Actions.getVideoCatalogFacets.handler(ownerCtx, {}),
    );
    expect(ownerFacets.isStaffFullCatalog).toBe(true);
    expect(ownerFacets.totalCards).toBe(40);
    expect(ownerFacets.publicCards).toBe(37);
    expect(ownerFacets.privateCards).toBe(3);

    // 3) GV ngoài chỉ thấy public (35) + casio (2) + video riêng của chính mình (1) = 38, KHÔNG thấy 2 video nội bộ của Owner!
    const gvRes = await Actions.queryVideoCatalog.handler(guestCtx, {
      teacherToken: gvTok,
      visibilityScope: "private",
      limit: 24,
    });
    expect(gvRes.totalFiltered).toBe(1);
    expect(gvRes.items[0]?.id).toBe(203);

    // 4) Tìm kiếm mã câu hỏi Q14956 + không dấu
    const byCode = await Actions.queryVideoCatalog.handler(guestCtx, { q: "Q14956", limit: 24 });
    expect(byCode.totalFiltered).toBe(1);
    expect(byCode.items[0]?.id).toBe(7);
    expect(byCode.items[0]?.questionCode).toBe("Q14956");

    const byNoAccent = await Actions.queryVideoCatalog.handler(guestCtx, { q: "cuc tri ham bac ba", limit: 24 });
    expect(byNoAccent.items.some((x) => x.id === 7)).toBe(true);

    // 5) Chương tự thu gọn theo Khối (cascading chapters)
    const facets11 = await Actions.getVideoCatalogFacets.handler(guestCtx, { grade: "11" });
    expect(facets11.chapters.some((c) => c.label.includes("Lượng giác"))).toBe(true);
    expect(facets11.chapters.some((c) => c.label.includes("Hàm số"))).toBe(false);

    // 6) Lọc Casio model: "both" chỉ trả CS53_1
    const casioBoth = await Actions.queryVideoCatalog.handler(guestCtx, { kind: "casio", casioModel: "both" });
    expect(casioBoth.totalFiltered).toBe(1);
    expect(casioBoth.items[0]?.casioCode).toBe("CS53_1");

    // 7) Sort thời lượng: NULLS LAST cho CẢ duration_asc lẫn duration_desc!
    const ascDur = await Actions.queryVideoCatalog.handler(guestCtx, {
      kind: "solution",
      sortBy: "duration_asc",
      limit: 48,
    });
    const firstNullAsc = ascDur.items.findIndex((i) => i.durationSec === null);
    expect(firstNullAsc).toBeGreaterThan(0);
    expect(ascDur.items.slice(firstNullAsc).every((i) => i.durationSec === null)).toBe(true);
    expect(ascDur.items[0]?.durationSec).toBe(95);

    const descDur = await Actions.queryVideoCatalog.handler(guestCtx, {
      kind: "solution",
      sortBy: "duration_desc",
      limit: 48,
    });
    const firstNullDesc = descDur.items.findIndex((i) => i.durationSec === null);
    expect(firstNullDesc).toBeGreaterThan(0);
    expect(descDur.items.slice(firstNullDesc).every((i) => i.durationSec === null)).toBe(true);
    expect(descDur.items[0]?.durationSec).toBe(720);

    // 8) Payload trang đầu (24 mục) < 100 KB raw & < 25 KB sau nén Brotli/Gzip!
    const payloadStr = JSON.stringify({ data: guestPage1 });
    const rawBytes = Buffer.byteLength(payloadStr, "utf8");
    expect(rawBytes).toBeLessThan(100 * 1024);

    const fakeRes = new Response(payloadStr, {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "set-cookie": "ht-test=1; Path=/; HttpOnly",
      },
    });
    const brRes = await compressJsonResponseIfAccepted(
      new Request("https://hocgihocdi.online/actions", { headers: { "accept-encoding": "br, gzip" } }),
      fakeRes.clone() as unknown as Response,
    );
    expect(brRes.headers.get("content-encoding")).toBe("br");
    expect(brRes.headers.get("vary")).toContain("Accept-Encoding");
    expect(brRes.headers.get("set-cookie")).toContain("ht-test=1");
    const brBytes = new Uint8Array(await brRes.arrayBuffer());
    expect(brBytes.byteLength).toBeLessThan(25 * 1024);
    expect(brotliDecompressSync(brBytes).toString("utf8")).toBe(payloadStr);

    const gzRes = await compressJsonResponseIfAccepted(
      new Request("https://hocgihocdi.online/actions", { headers: { "accept-encoding": "gzip" } }),
      fakeRes.clone() as unknown as Response,
    );
    expect(gzRes.headers.get("content-encoding")).toBe("gzip");
    const gzBytes = new Uint8Array(await gzRes.arrayBuffer());
    expect(gzBytes.byteLength).toBeLessThan(25 * 1024);
    expect(gunzipSync(gzBytes).toString("utf8")).toBe(payloadStr);

    // 9) Tương thích ngược: listSolutionVideos cũ vẫn hoạt động bình thường cho APK Mobile cũ
    const legacy = await Actions.listSolutionVideos.handler(guestCtx, {});
    expect(legacy.videos.length).toBe(35);
    expect(legacy.casioVideos.length).toBe(2);
  });

  test("B7 Secret Isolation: getStreamHmacSecret từ chối dùng fallback SEPAY_WEBHOOK_SECRET, chỉ chấp nhận MEDIA_STREAM_SECRET", () => {
    const prevMedia = process.env.MEDIA_STREAM_SECRET;
    const prevSign = process.env.MEDIA_SIGN_SECRET;
    const prevSepay = process.env.SEPAY_WEBHOOK_SECRET;
    try {
      delete process.env.MEDIA_STREAM_SECRET;
      delete process.env.MEDIA_SIGN_SECRET;
      process.env.SEPAY_WEBHOOK_SECRET = "sepay_secret_only_must_not_sign_videos_123456";

      expect(() => signSolutionVideoStreamUrl({ videoId: 42 })).toThrow(/MEDIA_STREAM_SECRET/i);

      process.env.MEDIA_STREAM_SECRET = "dedicated_media_stream_secret_dot53_ok";
      const signed = signSolutionVideoStreamUrl({ videoId: 42 });
      expect(signed).toContain("/api/media/solution-stream/42?");
      expect(signed).toContain("sig=");
    } finally {
      if (prevMedia === undefined) delete process.env.MEDIA_STREAM_SECRET;
      else process.env.MEDIA_STREAM_SECRET = prevMedia;
      if (prevSign === undefined) delete process.env.MEDIA_SIGN_SECRET;
      else process.env.MEDIA_SIGN_SECRET = prevSign;
      if (prevSepay === undefined) delete process.env.SEPAY_WEBHOOK_SECRET;
      else process.env.SEPAY_WEBHOOK_SECRET = prevSepay;
    }
  });

  test("B6 Dry-Run Default: scripts/dot5_normalize_data.ts mặc định chỉ đọc (0 ghi DB), và từ chối --apply khi thiếu --confirm-production", () => {
    const dir = mkdtempSync(join(tmpdir(), "dot53-b6-"));
    try {
      const dbPath = join(dir, "prod-sim.db");
      const { sqlite } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
      ensureContractV99Schema(sqlite);
      // Export in-memory DB sang file tạm để chạy CLI thật
      const serialized = sqlite.serialize();
      writeFileSync(dbPath, serialized);
      sqlite.close();

      const fileDb = new Database(dbPath);
      const now = Date.now();
      fileDb.exec(`
        INSERT INTO library_exams (id, owner_id, title, exam_type, school, province, school_year, inferred_grade, status, visibility, owner_approved, created_at, updated_at)
        VALUES (1, 0, 'Sai', '', 'THPT Test', 'TP. Hồ Chí Minh', '2026-2027', '12', 'published', 'public', 1, ${now}, ${now});
      `);
      fileDb.close();

      // 1) Chạy KHÔNG cờ -> mặc định --dry-run (chỉ đọc, 0 ghi DB, 0 tạo bảng backup_dot5_*)
      const dryRun = Bun.spawnSync(["bun", "run", "scripts/dot5_normalize_data.ts", "--db", dbPath], {
        cwd: join(import.meta.dir, "..", ".."),
        stdout: "pipe",
        stderr: "pipe",
      });
      expect(dryRun.exitCode).toBe(0);
      const dryReport = JSON.parse(dryRun.stdout.toString());
      expect(dryReport.mode).toBe("dry-run");
      expect(dryReport.readOnlyOpened).toBe(true);
      expect(dryReport.mutationsPerformed).toBe(0);
      expect(dryReport.impactSummary.examsProvinceVariants).toBe(1);
      expect(dryReport.impactSummary.examsGarbageTitle).toBe(1);
      expect(dryReport.impactSummary.examsUnclassifiedType).toBe(1);

      const checkAfterDry = new Database(dbPath, { readonly: true });
      const backupTablesAfterDry = checkAfterDry
        .query(`SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'backup_dot5_%'`)
        .all();
      const examRowAfterDry = checkAfterDry.query(`SELECT title, province FROM library_exams WHERE id = 1`).get() as {
        title: string;
        province: string;
      };
      checkAfterDry.close();
      expect(backupTablesAfterDry.length).toBe(0);
      expect(examRowAfterDry).toEqual({ title: "Sai", province: "TP. Hồ Chí Minh" });

      // 2) Truyền --apply nhưng thiếu --confirm-production -> exit code 2, 0 ghi DB!
      const blockedApply = Bun.spawnSync(
        ["bun", "run", "scripts/dot5_normalize_data.ts", "--db", dbPath, "--apply"],
        {
          cwd: join(import.meta.dir, "..", ".."),
          stdout: "pipe",
          stderr: "pipe",
        },
      );
      expect(blockedApply.exitCode).toBe(2);
      expect(blockedApply.stderr.toString()).toContain("CONFIRM_PRODUCTION_REQUIRED");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("A5 Tripwire SGK: resolveTripwireTargetCourse ưu tiên khóa course_2tier có bài học thật, và học sinh có Vé 7 ngày vào thẳng Phòng học 4 bước", async () => {
    const { db, sqlite } = createMigratedTestDb({ foreignKeys: false });
    ensureContractV99Schema(sqlite);
    ensureV34SchemaAndHygiene(db);
    const now = Date.now();

    // Tạo 1 vỏ khóa sgk_12 (id thấp, 0 bài) và 1 khóa SGK Toán 12 thật (id cao hơn, có bài học thật)
    sqlite.exec(`
      INSERT INTO courses (id, owner_id, title, grade, description, price_vnd, status, product_kind, target_segment, storefront_shelf, created_at, updated_at)
      VALUES
        (500, 0, 'Vỏ SGK 12 cũ (trống)', 'Toán 12', '', 299000, 'published', 'course_2tier', 'sgk_12', 'sgk', ${now}, ${now}),
        (501, 0, 'Toán 12 Kết nối tri thức', 'Toán 12', '', 299000, 'published', 'course_2tier', 'sgk_12', 'sgk', ${now}, ${now}),
        (502, 0, 'Vé Học & Thi Thử 7 Ngày', 'Lớp 10–11–12', '', 39000, 'published', 'tripwire_pack', 'tn_7plus', 'tripwire', ${now}, ${now});
      INSERT INTO lessons (id, course_id, title, summary, position, duration_minutes, created_at)
      VALUES
        (9001, 501, 'Bài 1. Tính đơn điệu của hàm số', 'Tóm tắt SGK', 1, 12, ${now}),
        (9002, 501, 'Bài 2. Cực trị hàm số', 'Tóm tắt SGK', 2, 15, ${now});
      INSERT INTO students (id, name, email, grade, access_code_hash, status, session_epoch, created_at)
      VALUES (601, 'Học sinh Vé 7 ngày', 'tw601@example.com', '12', '${createHash("sha256").update("TW601CODE").digest("hex")}', 'active', 1, ${now});
      INSERT INTO student_sessions (id, student_id, token_hash, expires_at, session_epoch, created_at)
      VALUES (601, 601, '${createHash("sha256").update("tw601_sess_tok").digest("hex")}', ${now + 86_400_000}, 1, ${now});
      INSERT INTO course_enrollments (id, student_id, course_id, enrolled_tier, basic_enrolled_at, created_at)
      VALUES (601, 601, 502, 'basic', ${now}, ${now});
    `);

    const picked = resolveTripwireTargetCourse(db, "sgk", "12");
    expect(picked?.id).toBe(501);
    expect(picked?.productKind).toBe("course_2tier");

    setStudentTripwireTargetPreference(db, { studentId: 601, target: "sgk", nowMs: now });
    expect(hasActiveTripwireAccessToCourse(db, 601, 501, now)).toBe(true);

    const stuCtx = makeCtxForTest(db, { isOwner: false });
    const courseRes = await Actions.getCourse.handler(stuCtx, {
      id: 501,
      sessionToken: "tw601_sess_tok",
    });
    expect(courseRes.locked).toBe(false);
    expect(courseRes.enrolled).toBe(true);

    const roomRes = await Actions.getLessonStudyRoom.handler(stuCtx, {
      courseId: 501,
      sessionToken: "tw601_sess_tok",
    });
    expect(roomRes.locked).toBe(false);
    expect(roomRes.enrolled).toBe(true);
    expect(Array.isArray(roomRes.syllabus) && roomRes.syllabus.length).toBeGreaterThanOrEqual(2);
  });

  test("B4 Dynamic V-ACT Video Count: thay động '134 video' trên khóa id=24 bằng số video V-ACT thật", async () => {
    const { db, sqlite } = createMigratedTestDb({ foreignKeys: false });
    ensureContractV99Schema(sqlite);
    ensureV34SchemaAndHygiene(db);
    const now = Date.now();

    sqlite.exec(`
      INSERT INTO courses (id, owner_id, title, grade, description, price_vnd, status, product_kind, target_segment, storefront_shelf, created_at, updated_at)
      VALUES (24, 0, 'Trọn Bộ 20 Đề ĐGNL V-ACT + 134 Video', 'Lớp 12 · V-ACT', '20 đề chuẩn + 134 video chữa chi tiết.', 299000, 'published', 'exam_pack', 'vact_20', 'exam_10_10', ${now}, ${now});
      INSERT INTO solution_videos (id, owner_id, title, kind, track, video_url, visibility, created_at, updated_at)
      VALUES
        (701, 0, 'V-ACT Đề 1 Câu 1', 'vact', 'vact_20', 'https://example.com/v1.mp4', 'public', ${now}, ${now}),
        (702, 0, 'V-ACT Đề 1 Câu 2', 'vact', 'vact_20', 'https://example.com/v2.mp4', 'public', ${now}, ${now}),
        (703, 0, 'V-ACT Đề 1 Câu 3', 'vact', 'vact_20', 'https://example.com/v3.mp4', 'public', ${now}, ${now});
    `);

    const catalog = getPublicShowroomCatalog(db, { ownerPreview: true });
    const vactCard = catalog.examPacks.find((c) => c.id === 24);
    expect(vactCard).toBeDefined();
    expect(vactCard!.title).toContain("3 Video");
    expect(vactCard!.title).not.toContain("134");
    expect(vactCard!.description).toContain("3 video");
    expect(vactCard!.description).not.toContain("134");

    const ownerCtx = makeCtxForTest(db, { isOwner: true });
    const listRes = await Actions.getWorkspace.handler(ownerCtx, {});
    const listed = listRes.courses.find((c) => c.id === 24);
    expect(listed?.title).toContain("3 Video");
    expect(listed?.description).not.toContain("134");

    const getRes = await Actions.getCourse.handler(ownerCtx, { id: 24 });
    expect(getRes.course.title).toContain("3 Video");
    expect(getRes.course.description).not.toContain("134");
  });

  test("C1 Duration Buckets: lọc chuẩn 4 khoảng <3p / 3-7p / 7-15p / >15p và unknown", async () => {
    const { db, sqlite } = createMigratedTestDb({ foreignKeys: false });
    ensureContractV99Schema(sqlite);
    ensureV34SchemaAndHygiene(db);
    const now = Date.now();

    sqlite.exec(`
      INSERT INTO solution_videos (id, owner_id, title, kind, track, video_url, visibility, duration_sec, created_at, updated_at)
      VALUES
        (801, 0, 'Clip ngắn 2p', 'solution', 'toan12', 'https://example.com/a.mp4', 'public', 120, ${now}, ${now}),
        (802, 0, 'Clip vừa 5p', 'solution', 'toan12', 'https://example.com/b.mp4', 'public', 300, ${now}, ${now}),
        (803, 0, 'Clip khá dài 11p', 'solution', 'toan12', 'https://example.com/c.mp4', 'public', 660, ${now}, ${now}),
        (804, 0, 'Clip dài 20p', 'solution', 'toan12', 'https://example.com/d.mp4', 'public', 1200, ${now}, ${now}),
        (805, 0, 'Clip chưa đo', 'solution', 'toan12', 'https://example.com/e.mp4', 'public', NULL, ${now}, ${now});
    `);

    const ctx = makeCtxForTest(db, { isOwner: false });
    const facets = await Actions.getVideoCatalogFacets.handler(ctx, {});
    const bucketCounts = Object.fromEntries(facets.durationBuckets.map((b) => [b.value, b.count]));
    expect(bucketCounts).toMatchObject({
      all: 5,
      short: 1,
      medium: 1,
      long: 1,
      xlong: 1,
      unknown: 1,
    });

    const xlongRes = await Actions.queryVideoCatalog.handler(ctx, { durationBucket: "xlong" });
    expect(xlongRes.totalFiltered).toBe(1);
    expect(xlongRes.items[0]?.id).toBe(804);

    const longRes = await Actions.queryVideoCatalog.handler(ctx, { durationBucket: "long" });
    expect(longRes.totalFiltered).toBe(1);
    expect(longRes.items[0]?.id).toBe(803);
  });

  test("C2 Web Fullscreen Freeze & CSS: không bọc vrow-, đóng băng ResizeObserver/IntersectionObserver khi Fullscreen, giữ lưới 2 cột xoay ngang", () => {
    const repoRoot = join(import.meta.dir, "..", "..");
    const vwSrc = readFileSync(join(repoRoot, "client/src/useVirtualWindow.ts"), "utf8");
    const feedSrc = readFileSync(join(repoRoot, "client/src/StudentVideoFeed.tsx"), "utf8");
    const catalogSrc = readFileSync(join(repoRoot, "client/src/VideoCatalogBrowser.tsx"), "utf8");
    const cssSrc = readFileSync(join(repoRoot, "client/src/theme.css"), "utf8");

    expect(vwSrc).toContain("isDocumentFullscreen");
    expect(vwSrc).toContain("fullscreenchange");
    expect(vwSrc).toContain("webkitfullscreenchange");
    expect(feedSrc).toContain("isPinnedFullscreen");
    expect(feedSrc).toContain("webkitfullscreenchange");
    expect(catalogSrc).not.toContain("vrow-");
    expect(catalogSrc).toContain("key={item.cardKey}");
    expect(cssSrc).toContain(".direct-player:fullscreen");
    expect(cssSrc).toContain(":-webkit-full-screen");
    expect(cssSrc).toContain("height: 100dvh");
    expect(cssSrc).toContain("@media (max-width: 1100px)");
    expect(cssSrc).toContain("calc(88px + env(safe-area-inset-bottom, 0px))");
    expect(cssSrc).toContain("@media (max-width: 1120px)");
  });
});
