import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import vm from "node:vm";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import * as schema from "./schema";
import {
  auditStagingBufferAndCells,
  buildStagingSnapshot,
  CANARY_PII_AND_SECRETS,
  type StagingSnapshotReport,
} from "../../scripts/build_staging_snapshot";
import { ensureContractV99Schema } from "./policy/kernelGates";
import { ensureShuffleSchema } from "./shuffleService";
import { ensureStudentPlusSchema } from "./studentPlusService";
import { ensurePromoSchema } from "./promoService";
import { ensureComplianceSchema } from "./complianceService";
import { ensurePrecisionSchema } from "./adaptive/precisionEngine";
import { ensureExamBundleSchema } from "./examShareBundleService";
import { ensureCasioSkillsSchema } from "./casioSkillsService";
import { ensureFeedbackAndSchoolExamsSchema } from "./feedbackAndSchoolExamsService";
import { ensureVideoFeedSchema } from "./videoFeedService";
import { ensureCommercialShowroomSchema } from "./commercialShowroomService";
import { ensureV34SchemaAndHygiene } from "./sepayV34Extensions";
import { ensureDigitalSatSchema } from "./digitalSatExamService";
import { ensureLessonStudyPlayerSchema } from "./lessonStudyPlayerService";

const REPO_ROOT = resolve(join(import.meta.dir, "..", ".."));
const TEST_PORT = 13925;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;
const MP4_PROBE_NAME = "v105_w1_unit_probe.mp4";

let tmpDir = "";
let tmpBlobsDir = "";
let mp4ProbePath = "";
let testDbPath = "";
let canarySrcPath = "";
let stagingOutPath = "";
let stagingReport: StagingSnapshotReport;
let serverProc: ReturnType<typeof Bun.spawn> | null = null;
let mp4ExpectedBytes: Uint8Array;
let builtJsAsset = "";
let builtCssAsset = "";

function sha256File(p: string): string {
  return createHash("sha256").update(readFileSync(p)).digest("hex");
}

function createServiceWorkerHarness(swCode: string, origin: string) {
  const store = new Map<string, Map<string, Response>>();
  const listeners = new Map<string, Array<(ev: any) => void>>();

  const cachesApi = {
    async open(cacheName: string) {
      if (!store.has(cacheName)) store.set(cacheName, new Map());
      const bucket = store.get(cacheName)!;
      return {
        async addAll(urls: string[]) {
          for (const u of urls) {
            const full = new URL(u, origin).toString();
            const res = await fetch(full);
            if (!res.ok) throw new Error(`cache.addAll failed on ${full}: ${res.status}`);
            bucket.set(full, res.clone() as any);
          }
        },
        async match(reqOrUrl: Request | string) {
          const key = typeof reqOrUrl === "string" ? new URL(reqOrUrl, origin).toString() : reqOrUrl.url;
          const hit = bucket.get(key);
          return hit ? hit.clone() : undefined;
        },
        async put(reqOrUrl: Request | string, response: Response) {
          const key = typeof reqOrUrl === "string" ? new URL(reqOrUrl, origin).toString() : reqOrUrl.url;
          bucket.set(key, response.clone() as any);
        },
        async delete(reqOrUrl: Request | string) {
          const key = typeof reqOrUrl === "string" ? new URL(reqOrUrl, origin).toString() : reqOrUrl.url;
          return bucket.delete(key);
        },
        async keys() {
          return Array.from(bucket.keys()).map((u) => new Request(u));
        },
      };
    },
    async keys() {
      return Array.from(store.keys());
    },
    async delete(cacheName: string) {
      return store.delete(cacheName);
    },
    async match(reqOrUrl: Request | string) {
      const key = typeof reqOrUrl === "string" ? new URL(reqOrUrl, origin).toString() : reqOrUrl.url;
      for (const bucket of store.values()) {
        const hit = bucket.get(key);
        if (hit) return hit.clone();
      }
      return undefined;
    },
  };

  const selfObj: any = {
    location: new URL(origin),
    caches: cachesApi,
    skipWaiting: () => Promise.resolve(),
    clients: { claim: () => Promise.resolve() },
    addEventListener(type: string, fn: (ev: any) => void) {
      const arr = listeners.get(type) ?? [];
      arr.push(fn);
      listeners.set(type, arr);
    },
  };

  const ctx = vm.createContext({
    self: selfObj,
    caches: cachesApi,
    URL,
    Request,
    Response,
    Headers,
    Promise,
    Array,
    fetch: (input: Request | string, init?: RequestInit) => fetch(input, init),
  });
  vm.runInContext(swCode, ctx, { filename: "client/dist/sw.js" });

  async function dispatchLifecycle(type: "install" | "activate") {
    const pending: Promise<unknown>[] = [];
    const ev = {
      waitUntil(p: Promise<unknown>) {
        pending.push(Promise.resolve(p));
      },
    };
    for (const fn of listeners.get(type) ?? []) fn(ev);
    await Promise.all(pending);
  }

  async function dispatchFetch(
    req: Request,
    mode: "cors" | "same-origin" | "no-cors" | "navigate" = "cors",
  ): Promise<{ intercepted: boolean; response: Response }> {
    let responded: Promise<Response> | null = null;
    const reqProxy = new Proxy(req, {
      get(target, prop) {
        if (prop === "mode") return mode;
        const val = (target as any)[prop];
        return typeof val === "function" ? val.bind(target) : val;
      },
    });
    const ev = {
      request: reqProxy,
      respondWith(p: Promise<Response> | Response) {
        responded = Promise.resolve(p);
      },
    };
    for (const fn of listeners.get("fetch") ?? []) fn(ev);
    if (responded) {
      return { intercepted: true, response: await responded };
    }
    return { intercepted: false, response: await fetch(req) };
  }

  return { store, cachesApi, dispatchLifecycle, dispatchFetch };
}

beforeAll(async () => {
  tmpDir = mkdtempSync(join(tmpdir(), "hghd-v105-w1-test-"));
  tmpBlobsDir = join(tmpDir, "blobs");
  mp4ProbePath = join(tmpBlobsDir, "casio-videos", MP4_PROBE_NAME);
  testDbPath = join(tmpDir, "app_w1_test.db");
  canarySrcPath = join(tmpDir, "canary_source.db");
  stagingOutPath = join(tmpDir, "staging_clean.db");

  const sqlite = new Database(testDbPath);
  const drizzleDir = join(REPO_ROOT, "drizzle");
  for (const f of readdirSync(drizzleDir).filter((x) => x.endsWith(".sql")).sort()) {
    sqlite.exec(readFileSync(join(drizzleDir, f), "utf8"));
  }
  ensureContractV99Schema(sqlite as any);
  sqlite.exec(`UPDATE system_identity SET db_role = 'production_live', phase2_prod_unlocked = 0 WHERE id = 1`);
  sqlite.close();

  const src = new Database(canarySrcPath);
  for (const f of readdirSync(drizzleDir).filter((x) => x.endsWith(".sql")).sort()) {
    src.exec(readFileSync(join(drizzleDir, f), "utf8"));
  }
  ensureContractV99Schema(src as any);
  const db = drizzle(src, { schema });
  ensureShuffleSchema(db);
  ensureStudentPlusSchema(db);
  ensurePromoSchema(db);
  ensureComplianceSchema(db);
  ensurePrecisionSchema(db);
  ensureExamBundleSchema(db);
  ensureCasioSkillsSchema(db);
  ensureFeedbackAndSchoolExamsSchema(db);
  ensureVideoFeedSchema(db);
  ensureCommercialShowroomSchema(db);
  ensureV34SchemaAndHygiene(db);
  ensureDigitalSatSchema(src as any);
  ensureLessonStudyPlayerSchema(src as any);
  src.exec("CREATE TABLE IF NOT EXISTS __drizzle_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, hash TEXT NOT NULL, created_at NUMERIC)");
  src.exec(`UPDATE system_identity SET db_role = 'production_live', phase2_prod_unlocked = 0 WHERE id = 1`);

  const now = 1798200000000;
  src.exec(`
    INSERT INTO bank_questions (grade, lesson, question_type, level, prompt_tex, options_json, answer_tex, explanation_tex, tags, created_at, updated_at, status, owner_id, visibility, audit_count)
    VALUES ('12', 'Hàm số', 'multiple_choice', '2', 'Câu 1', '["A","B"]', 'A', 'Giải', '[]', ${now}, ${now}, 'approved', 0, 'public', 2),
           ('12', 'Logarit', 'multiple_choice', '3', 'Câu 2', '["A","B"]', 'B', 'Giải', '[]', ${now}, ${now}, 'approved', 0, 'public', 2);
    INSERT INTO library_exams (title, exam_type, school, province, school_year, status, created_at, updated_at, owner_id, visibility, share_code)
    VALUES ('Đề thử nghiệm \\begin{tabular}{@{}c|c@{}} hero@2x.png', 'giua_ki_1', 'THPT Chuyên Lê Hồng Phong', 'TP. Hồ Chí Minh', '2025-2026', 'published', ${now}, ${now}, 0, 'public', 'sk-on-thi-tot-nghiep-thpt-quoc-gia-2027');
    INSERT INTO schools (province, ward, name, created_at)
    VALUES ('TP. Hồ Chí Minh', 'Quận 5', 'THPT Chuyên Lê Hồng Phong', ${now});
    INSERT OR REPLACE INTO ux_round2_migrations (flag_key, applied_at)
    VALUES ('re_unlinked_semester_exams_audit_v2_enabled', 1766091827364);
    INSERT INTO site_news (title, body, source, source_url, status, created_at, published_at)
    VALUES ('Lịch thi 2027', 'Ảnh minh họa banner@2x.png và mascot@3x.webp', 'Tuổi Trẻ', 'https://tuoitre.vn/lich-thi-thpt-2026120918273645.htm', 'published', ${now}, ${now});
    INSERT OR REPLACE INTO digital_sat_exam_configs (exam_id, exam_code, question_extras_json)
    VALUES (1, 'DSAT_01', '{"irt":0.0918273645,"img":"graph@2x.svg"}');
    INSERT INTO digital_sat_attempts (user_id, exam_id, module1_started_at, module1_deadline_at, module1_draft_json)
    VALUES (1, 1, ${now}, ${now + 2100000}, '{"note":"nháp học sinh"}');
    INSERT OR REPLACE INTO lesson_study_assets (lesson_code, slug, lesson_title, video_drive_url, pdf_drive_url)
    VALUES ('G12_C1_L1', 'sk-tinh-don-dieu-ham-so-kntt-12', 'Tính đơn điệu', 'https://drive.google.com/file/d/1AbCd-0918273645_sk-on-thi-thpt-2027/view', 'https://drive.google.com/file/d/re_1234567890abcdefghijklmno/view');
    INSERT INTO student_lesson_step_progress (student_key, course_id, lesson_id, tier, updated_at)
    VALUES ('nguyenvanthat.canary@gmail.com', 1, 1, 'sgk', ${now});
    INSERT OR IGNORE INTO courses (id, title, grade, description, price_vnd, status, created_at, updated_at, owner_id)
    VALUES (1, 'Toán 12', '12', 'Hotline +84 918.765.432 tranthingoc.gv@thpt-chuyen-lhp.vn', 800000, 'published', ${now}, ${now}, 0);
    INSERT INTO students (name, class_name, access_code_hash, created_at, email, owner_id, grade, password_hash, intake_ai_note)
    VALUES ('Nguyễn Văn Thật Canary', '12A1', 'RAW_ACCESS_CANARY_999', ${now}, 'nguyenvanthat.canary@gmail.com', 0, '12', '$2b$12$CanaryBcryptRealHashValue1234567890123456789012345678', '+84 918.765.432');
    INSERT INTO teachers (name, email, phone, status, reject_reason, created_at, updated_at, password_hash)
    VALUES ('Trần Thị Ngọc Canary', 'tranthingoc.gv@thpt-chuyen-lhp.vn', '0987-654-321', 'approved', 'Ghi chú 0987-654-321', ${now}, ${now}, '$2b$12$CanaryBcryptRealHashValue1234567890123456789012345678');
    INSERT INTO orders (course_id, learner_name, learner_email, amount_vnd, status, created_at, updated_at, order_code, claim_token_hash)
    VALUES (1, 'Khách Mua Khóa Học Canary', 'khachmuakhoahoc@company-domain.com.vn', 800000, 'paid', ${now}, ${now}, 'ORD-1', 'claim_hash_canary');
    INSERT INTO financial_ledger_entries (entry_kind, debit_account, credit_account, amount_vnd, order_code, bank_tx_ref, note, created_at_ms)
    VALUES ('RETAIL_SALE_OWNER0', 'CASH_SEPAY', 'REVENUE_OWNER0', 800000, 'ORD-1', 'VCB_998877665544_NGUYEN_VAN_THAT', 'LEDGER_NOTE_NGUYEN_VAN_THAT_0918765432_CHUYEN_KHOAN', ${now});
    INSERT OR REPLACE INTO site_compliance_settings (id, commerce_mode, enable_student_plus_sales, enable_teacher_plan_sales, enable_course_sales, entity_type, legal_name, registration_number, tax_code, issue_date, issued_by, registered_address, representative_name, representative_title, contact_phone, contact_email, hosting_disclosure, bank_name, bank_branch, bank_account_number, bank_account_holder, bct_verified, bct_profile_url, bct_custom_html, updated_at)
    VALUES (1, 'live', 1, 1, 1, 'hkd', 'HKD', '0312345678-MST-CANARY', '0312345678-MST-CANARY', '', '', '123 Đường Nguyễn Huệ, Quận 1, TP.HCM (Canary Address)', 'Nguyễn Văn Thật Canary', '', '+84 918.765.432', 'tranthingoc.gv@thpt-chuyen-lhp.vn', '', 'VCB', '', '998877665544', 'NGUYEN VAN THAT', 0, '', '', ${now});
    INSERT OR REPLACE INTO site_content (key, value, visible, updated_at)
    VALUES ('footer_contact', 'Zalo +84 918.765.432 | tranthingoc.gv@thpt-chuyen-lhp.vn', 1, ${now});
    INSERT OR REPLACE INTO site_storefront_config_v35 (id, config_json, updated_at)
    VALUES (1, '{"email":"tranthingoc.gv@thpt-chuyen-lhp.vn","phone":"+84 918.765.432","webhookSecret":"SEPAY_LIVE_WEBHOOK_SECRET_CANARY_998877"}', ${now});
    INSERT INTO video_comments (target_kind, target_id, author_role, author_id, author_name, content, created_at)
    VALUES ('casio', 1, 'student', 1, 'Thật', 'COMMENT_EM_LA_NGUYEN_VAN_THAT_ZALO_0918765432', ${now});
    INSERT INTO analysis_findings (analysis_id, question_label, topic, evidence, advice, confidence)
    VALUES (1, 'C1', 'Hàm số', 'Nguyễn Văn Thật Canary 0987-654-321', 'Ôn thêm', 90);
    INSERT INTO student_sessions (student_id, token_hash, expires_at, created_at)
    VALUES (1, 'ht_live_session_token_canary_secret_999', ${now + 99999}, ${now});
    INSERT INTO student_login_codes (student_id, email, code_hash, code_plain, expires_at, attempts, sent_at, created_at)
    VALUES (1, 'nguyenvanthat.canary@gmail.com', 'OTP_PLAIN_CANARY_654321', '', ${now + 9999}, 0, ${now}, ${now});
    INSERT OR REPLACE INTO sepay_secret_config_v36 (id, config_json, updated_at)
    VALUES (1, '{"secret":"SEPAY_LIVE_WEBHOOK_SECRET_CANARY_998877"}', ${now});
    INSERT OR REPLACE INTO email_settings_v36 (id, config_json, updated_at)
    VALUES (1, '{"pass":"SMTP_APP_PASS_CANARY_ABCD_EFGH_IJKL","brevo":"xkeysib-canarybrevolivekey1234567890abcdef","resend":"re_CanaryResendLiveKey123456789"}', ${now});
    INSERT INTO gemini_api_keys (label, key_plain, enabled, status, calls_today, calls_date, created_at)
    VALUES ('k1', 'AIzaSyCanaryLiveKey1234567890ABCDEFGH', 1, 'ok', 0, '2026-12-26', ${now});
    INSERT INTO groq_api_keys (label, key_plain, enabled, status, calls_today, calls_date, created_at)
    VALUES ('k2', 'gsk_CanaryGroqLiveSecretKey1234567890ABCDEF', 1, 'ok', 0, '2026-12-26', ${now});
    INSERT INTO openrouter_api_keys (label, key_plain, enabled, status, calls_today, calls_date, created_at)
    VALUES ('k3', 'sk-or-v1-canaryopenrouterlivekey1234567890abcdef', 1, 'ok', 0, '2026-12-26', ${now});
    INSERT OR REPLACE INTO teacher_payment_instructions (teacher_id, payment_instructions, updated_at)
    VALUES (1, 'VCB_998877665544_NGUYEN_VAN_THAT', ${now});
  `);
  src.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  src.close();

  stagingReport = buildStagingSnapshot({
    sourcePath: canarySrcPath,
    outPath: stagingOutPath,
    datasetId: "DS-STG-UNIT",
  });

  const assets = readdirSync(join(REPO_ROOT, "client", "dist", "assets"));
  builtJsAsset = assets.find((a) => a.startsWith("index-") && a.endsWith(".js")) ?? "";
  builtCssAsset = assets.find((a) => a.startsWith("index-") && a.endsWith(".css")) ?? "";
  if (!builtJsAsset || !builtCssAsset) {
    throw new Error("client/dist/assets chưa được build trước khi chạy test W1!");
  }

  // Ghi MP4 probe vào thư mục tạm BLOBS_DIR (TUYỆT ĐỐI 0 ghi vào REPO_ROOT/blobs!)
  mkdirSync(join(tmpBlobsDir, "casio-videos"), { recursive: true });
  const header = Buffer.from("\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom", "binary");
  const full = new Uint8Array(4096);
  full.set(header, 0);
  for (let i = header.length; i < 4096; i++) full[i] = i % 251;
  mp4ExpectedBytes = full;
  writeFileSync(mp4ProbePath, full);

  serverProc = Bun.spawn([process.execPath, "server/src/standalone/server.ts"], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      APP_DB_PATH: testDbPath,
      BLOBS_DIR: tmpBlobsDir,
      DISABLE_SEPAY_POLLER: "1",
      DISABLE_EXAM_NEWS_RSS: "1",
      HGHD_SKIP_BOOT_W1_AUDIT: "1",
      HGHD_SKIP_BOOT_W2_REMEDIATION: "1",
    },
    stdout: "ignore",
    stderr: "ignore",
  });

  let ready = false;
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`${BASE_URL}/healthz`);
      if (r.ok) {
        ready = true;
        break;
      }
    } catch {}
    await Bun.sleep(150);
  }
  if (!ready) throw new Error("server.ts không khởi động kịp cho bộ test v10.5-W1");
}, 30_000);

afterAll(async () => {
  if (serverProc) {
    serverProc.kill();
    await serverProc.exited;
  }
  if (tmpDir) rmSync(tmpDir, { recursive: true, force: true });
}, 15_000);

describe("Hợp đồng v10.5-rev4.2 Đợt W1-rev2 (P0-01..P0-11 + Sabotage Chống PASS Giả)", () => {
  test("AT-01 (P0-01): sw.js Default-Deny chỉ cache GET /assets/*-[hash].* và /katex/* (0 cache API/Owner/Actions/HTML/404)", async () => {
    const swCode = readFileSync(join(REPO_ROOT, "client", "dist", "sw.js"), "utf8");
    const harness = createServiceWorkerHarness(swCode, BASE_URL);

    await harness.dispatchLifecycle("install");
    await harness.dispatchLifecycle("activate");

    expect((await harness.dispatchFetch(new Request(`${BASE_URL}/api/docx-shuffle/status`))).intercepted).toBe(false);
    expect((await harness.dispatchFetch(new Request(`${BASE_URL}/owner/login`))).intercepted).toBe(false);
    expect(
      (
        await harness.dispatchFetch(
          new Request(`${BASE_URL}/actions`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ action: "getSiteContent", args: {} }),
          }),
        )
      ).intercepted,
    ).toBe(false);

    expect((await harness.dispatchFetch(new Request(`${BASE_URL}/`), "navigate")).response.status).toBe(200);
    expect((await harness.dispatchFetch(new Request(`${BASE_URL}/bang-gia`), "navigate")).response.status).toBe(200);
    expect((await harness.dispatchFetch(new Request(`${BASE_URL}/manifest.webmanifest`), "cors")).intercepted).toBe(false);
    expect((await harness.dispatchFetch(new Request(`${BASE_URL}/casio-videos/${MP4_PROBE_NAME}`), "no-cors")).intercepted).toBe(false);
    expect((await harness.dispatchFetch(new Request(`${BASE_URL}/assets/missing-at01-999999.js`))).response.status).toBe(404);
    expect((await harness.dispatchFetch(new Request(`${BASE_URL}/katex/katex.min.css`))).response.status).toBe(200);
    expect((await harness.dispatchFetch(new Request(`${BASE_URL}/assets/${builtJsAsset}`))).response.status).toBe(200);

    const cacheNames = await harness.cachesApi.keys();
    expect(cacheNames.length).toBe(1);
    expect(cacheNames[0]!.startsWith("hoc-toan-static-v105-")).toBe(true);

    const activeBucket = harness.store.get(cacheNames[0]!)!;
    const cachedUrls = Array.from(activeBucket.keys()).map((u) => new URL(u).pathname).sort();
    expect(cachedUrls).toEqual([`/assets/${builtCssAsset}`, `/assets/${builtJsAsset}`, "/katex/katex.min.css"].sort());
  });

  test("AT-02 (P0-02): sw.js activate xóa sạch 100% CacheStorage thế hệ cũ và mục nhiễm bẩn /api/* hoặc HTML", async () => {
    const swCode = readFileSync(join(REPO_ROOT, "client", "dist", "sw.js"), "utf8");
    const harness = createServiceWorkerHarness(swCode, BASE_URL);

    const legacyShell = await harness.cachesApi.open("hoc-toan-shell-7b3ef36c");
    await legacyShell.put(`${BASE_URL}/api/docx-shuffle/status`, new Response("{\"authenticated\":true}", { status: 200 }));
    await legacyShell.put(`${BASE_URL}/index.html`, new Response("<!doctype html>", { status: 200 }));
    const otherLegacy = await harness.cachesApi.open("workbox-precache-legacy-v1");
    await otherLegacy.put(`${BASE_URL}/owner/session`, new Response("{}", { status: 200 }));

    await harness.dispatchLifecycle("install");
    const newCacheKey = (await harness.cachesApi.keys()).find((k) => k.startsWith("hoc-toan-static-v105-"))!;
    await (await harness.cachesApi.open(newCacheKey)).put(`${BASE_URL}/api/rogue`, new Response("{}", { status: 200 }));

    await harness.dispatchLifecycle("activate");
    expect(await harness.cachesApi.keys()).toEqual([newCacheKey]);
    expect(await harness.cachesApi.match(`${BASE_URL}/api/docx-shuffle/status`)).toBeUndefined();
    expect(await harness.cachesApi.match(`${BASE_URL}/index.html`)).toBeUndefined();
    expect(await harness.cachesApi.match(`${BASE_URL}/owner/session`)).toBeUndefined();
    expect(await harness.cachesApi.match(`${BASE_URL}/api/rogue`)).toBeUndefined();
  });

  test("AT-03 (P0-03): Tệp tĩnh thiếu ở mọi độ sâu trả cứng HTTP 404 text/plain, Cache-Control: no-store", async () => {
    for (const p of [
      "/assets/nonexistent-chunk-abc123.js",
      "/katex/fonts/nonexistent-font.woff2",
      "/thi/nonexistent-deep-chunk.js",
      "/s/casio/nonexistent-share-script.js",
      "/casio-videos/nonexistent-video.mp4",
      "/lesson-pdfs/nonexistent-handout.pdf",
      "/nonexistent-root.css",
    ]) {
      const res = await fetch(`${BASE_URL}${p}`);
      const text = await res.text();
      expect(res.status).toBe(404);
      expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(text.toLowerCase().includes("<!doctype html")).toBe(false);
    }
  });

  test("AT-04 (P0-04): HEAD khớp 100% Status, Content-Type, Cache-Control, Content-Length với GET và body 0 byte", async () => {
    for (const p of [
      "/",
      "/bang-gia",
      "/sw.js",
      `/assets/${builtJsAsset}`,
      `/assets/${builtCssAsset}`,
      "/katex/katex.min.css",
      "/robots.txt",
      "/assets/nonexistent-head-check.js",
      "/duong-dan-khong-ton-tai-w1",
    ]) {
      const g = await fetch(`${BASE_URL}${p}`);
      const gBytes = new Uint8Array(await g.arrayBuffer());
      const h = await fetch(`${BASE_URL}${p}`, { method: "HEAD" });
      const hBytes = new Uint8Array(await h.arrayBuffer());

      expect(h.status).toBe(g.status);
      expect(hBytes.byteLength).toBe(0);
      expect(h.headers.get("content-type")).toBe(g.headers.get("content-type"));
      expect(h.headers.get("cache-control")).toBe(g.headers.get("cache-control"));
      expect(h.headers.get("cloudflare-cdn-cache-control")).toBe(g.headers.get("cloudflare-cdn-cache-control"));
      expect(h.headers.get("content-length")).toBe(String(gBytes.byteLength));
    }
  });

  test("AT-05 (P0-05): Tệp .mp4 trong BLOBS_DIR hỗ trợ đầy đủ HTTP 206 Partial Content khớp từng byte", async () => {
    const url = `${BASE_URL}/casio-videos/${MP4_PROBE_NAME}`;

    const r1 = await fetch(url, { headers: { Range: "bytes=0-1023" } });
    const b1 = new Uint8Array(await r1.arrayBuffer());
    expect(r1.status).toBe(206);
    expect(r1.headers.get("content-range")).toBe("bytes 0-1023/4096");
    expect(b1).toEqual(mp4ExpectedBytes.slice(0, 1024));

    const r2 = await fetch(url, { headers: { Range: "bytes=-512" } });
    const b2 = new Uint8Array(await r2.arrayBuffer());
    expect(r2.status).toBe(206);
    expect(r2.headers.get("content-range")).toBe("bytes 3584-4095/4096");
    expect(b2).toEqual(mp4ExpectedBytes.slice(3584, 4096));

    const rHead = await fetch(url, { method: "HEAD", headers: { Range: "bytes=100-299" } });
    expect(rHead.status).toBe(206);
    expect(rHead.headers.get("content-length")).toBe("200");
    expect((await rHead.arrayBuffer()).byteLength).toBe(0);
  });

  test("AT-06 (P0-06): Tệp .mp4 với Range ngoài biên/sai cú pháp trả cứng HTTP 416 + Content-Range: bytes */size và 0 gắn br/gzip", async () => {
    const url = `${BASE_URL}/casio-videos/${MP4_PROBE_NAME}`;
    for (const invalidRange of ["bytes=4096-5000", "bytes=99999-", "bytes=800-200", "bytes=-0", "bytes=-", "bytes=abc-def"]) {
      const res = await fetch(url, {
        headers: { Range: invalidRange, "Accept-Encoding": "br, gzip, deflate" },
      });
      await res.arrayBuffer();
      expect(res.status).toBe(416);
      expect(res.headers.get("content-range")).toBe("bytes */4096");
      expect(res.headers.get("content-encoding")).toBeNull();
    }
  });

  test("AT-07 (P0-07): /sw.js trả Cache-Control: no-cache, no-store, must-revalidate và Cloudflare-CDN-Cache-Control: no-store", async () => {
    const res = await fetch(`${BASE_URL}/sw.js`);
    await res.text();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-cache, no-store, must-revalidate");
    expect(res.headers.get("cloudflare-cdn-cache-control")).toBe("no-store");
  });

  test("AT-08 (P0-08): Toàn bộ bề mặt HTML (200 SPA, SEO, *.html tĩnh, 404 /s/* và 404 trang lạ) trả no-store + Cloudflare no-store", async () => {
    for (const r of [
      "/",
      "/bang-gia",
      "/luyen-bam-may",
      "/chinh-sach/bao-mat-du-lieu",
      "/thi/de-minh-hoa-w1",
      "/privacy.html",
      "/terms.html",
      "/hoan-tien.html",
      "/s/unknown-type",
      "/trang-khong-ton-tai-w1",
    ]) {
      const res = await fetch(`${BASE_URL}${r}`);
      await res.text();
      expect(res.headers.get("content-type")).toContain("text/html");
      expect(res.headers.get("cache-control")).toBe("no-cache, no-store, must-revalidate");
      expect(res.headers.get("cloudflare-cdn-cache-control")).toBe("no-store");
    }
  });

  test("AT-09 (P0-09): Phủ kín 143/143 bảng (0 bảng bỏ sót), tẩy sạch cả sổ cái/storefront/compliance, giao cắt nhị phân S_real = 0 & freelist = 0", () => {
    expect(stagingReport.sourceUnmodified).toBe(true);
    expect(stagingReport.dbRole).toBe("staging_synthetic");
    expect(stagingReport.schemaPolicyCoverage.unclassifiedTables).toEqual([]);
    expect(stagingReport.schemaPolicyCoverage.totalTablesInDb).toBe(148);
    expect(stagingReport.piiAudit.freelistPagesCount).toBe(0);
    expect(stagingReport.piiAudit.walOrShmPresent).toBe(false);
    expect(stagingReport.piiAudit.sourceFingerprintsChecked).toBeGreaterThanOrEqual(18);
    expect(stagingReport.piiAudit.sourceFingerprintBinaryHits).toBe(0);
    expect(stagingReport.piiAudit.nonSyntheticEmailsFound).toEqual([]);
    expect(stagingReport.piiAudit.realPhonesFound).toEqual([]);
    expect(stagingReport.piiAudit.secretPatternsFound).toEqual([]);
    expect(stagingReport.sabotageSelfCheckPassed).toBe(true);

    const rawBytes = readFileSync(stagingOutPath).toString("utf8");
    for (const canary of CANARY_PII_AND_SECRETS) {
      expect(rawBytes.includes(canary)).toBe(false);
    }

    // Chứng minh trigger bất biến sổ cái trg_v103_ledger_immutable_upd đã được khôi phục và vẫn CHẶN UPDATE sau khi tẩy!
    const stg = new Database(stagingOutPath);
    expect(() => {
      stg.exec(`UPDATE financial_ledger_entries SET note = 'hack'`);
    }).toThrow(/LEDGER_IMMUTABLE/);
    stg.close();
  });

  test("AT-09b (Sabotage Fail-Closed): Chặn cứng bảng lạ chưa phân loại (c044e94+) và bắt dính email miền riêng / SĐT dấu chấm nếu lọt", () => {
    // 1) Sabotage: thêm bảng mới chưa đăng ký chính sách -> bắt buộc ném lỗi FAIL-CLOSED
    const rogueSrc = join(tmpDir, "rogue_unclassified_src.db");
    copyFileSync(canarySrcPath, rogueSrc);
    const rdb = new Database(rogueSrc);
    rdb.exec(`CREATE TABLE rogue_future_pii_table (id INTEGER PRIMARY KEY, raw_parent_phone TEXT)`);
    rdb.close();
    expect(() =>
      buildStagingSnapshot({ sourcePath: rogueSrc, outPath: join(tmpDir, "rogue_out.db") }),
    ).toThrow(/UNCLASSIFIED_SCHEMA_TABLE_FAIL_CLOSED/);

    // 2) Sabotage: bơm email miền riêng + SĐT có dấu cách vào bản sao đã tẩy -> bộ kiểm toán phải bắt dính ngay
    const leakedDb = join(tmpDir, "sabotage_leaked.db");
    copyFileSync(stagingOutPath, leakedDb);
    const ldb = new Database(leakedDb);
    ldb.exec(`INSERT INTO site_content (key, value, visible, updated_at) VALUES ('leak_test', 'gv@truong-thpt-abc.vn | +84 912.345.678', 1, 1)`);
    ldb.close();
    const audit = auditStagingBufferAndCells({
      outDbPath: leakedDb,
      sourceFingerprints: ["gv@truong-thpt-abc.vn"],
    });
    expect(audit.nonSyntheticEmailsFound.length).toBeGreaterThan(0);
    expect(audit.realPhonesFound.length).toBeGreaterThan(0);
    expect(audit.sourceFingerprintBinaryHits).toBe(1);
  });

  test("AT-10 (P0-10): Bảo toàn 1:1 toàn bộ 14 bảng học liệu, toàn bộ chỉ mục (indexes) & SQL nguyên văn của 21 triggers", () => {
    expect(stagingReport.countsAfter.bank_questions).toBe(stagingReport.countsBefore.bank_questions);
    expect(stagingReport.countsAfter.library_exams).toBe(stagingReport.countsBefore.library_exams);
    expect(stagingReport.countsAfter.casio_skills).toBe(stagingReport.countsBefore.casio_skills);
    expect(stagingReport.countsAfter.courses).toBe(stagingReport.countsBefore.courses);
    expect(stagingReport.countsAfter.financial_ledger_entries).toBe(stagingReport.countsBefore.financial_ledger_entries);
    expect(stagingReport.userIndexesAfter).toBe(stagingReport.userIndexesBefore);
    expect(stagingReport.v103TriggersCount).toBe(19);
    expect(stagingReport.v104TriggersCount).toBe(2);
    expect(stagingReport.triggersCount).toBe(21);
    expect(stagingReport.triggersSqlExactMatch).toBe(true);
  });

  test("AT-11 (P0-11) & Chống PASS giả Gate: smoke_prod_readonly.sh chỉ đọc <= 10 GET/HEAD & verify_v105_w1_gate.sh từ chối PASS khi thiếu Staging DB", async () => {
    const dbHashBefore = sha256File(testDbPath);
    const proc = Bun.spawn(["bash", join(REPO_ROOT, "scripts", "smoke_prod_readonly.sh"), BASE_URL, testDbPath], {
      cwd: REPO_ROOT,
      stdout: "pipe",
      stderr: "pipe",
    });
    const outText = await new Response(proc.stdout).text();
    const exitCode = await proc.exited;
    expect(exitCode).toBe(0);
    const parsed = JSON.parse(outText);
    expect(parsed.ok).toBe(true);
    expect(parsed.readonlyHttpRequestsUsed).toBeLessThanOrEqual(10);
    expect(parsed.credentialsUsed).toBe(0);
    expect(sha256File(testDbPath)).toBe(dbHashBefore);

    // Chứng minh verify_v105_w1_gate.sh KHÔNG THỂ PASS GIẢ khi thiếu STAGING_DB_PATH
    const failGate = Bun.spawn(
      ["bash", join(REPO_ROOT, "scripts", "verify_v105_w1_gate.sh"), canarySrcPath, BASE_URL, join(tmpDir, "missing_staging.db")],
      { cwd: REPO_ROOT, stdout: "ignore", stderr: "ignore" },
    );
    expect(await failGate.exited).not.toBe(0);

    // Và PASS thật 11/11 khi truyền đủ canarySrcPath + BASE_URL + stagingOutPath + thư mục MP4 thật
    const passGate = Bun.spawn(
      [
        "bash",
        join(REPO_ROOT, "scripts", "verify_v105_w1_gate.sh"),
        canarySrcPath,
        BASE_URL,
        stagingOutPath,
        join(tmpBlobsDir, "casio-videos"),
      ],
      { cwd: REPO_ROOT, stdout: "pipe", stderr: "pipe" },
    );
    const gateStdout = await new Response(passGate.stdout).text();
    const gateStderr = await new Response(passGate.stderr).text();
    expect(await passGate.exited, gateStderr).toBe(0);
    expect(gateStdout).toContain("[PASS 11/11 + INV-LEDGER-01]");
  }, 25_000);
});
