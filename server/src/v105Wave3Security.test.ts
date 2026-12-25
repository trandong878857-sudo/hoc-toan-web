import { describe, expect, test } from "bun:test";
import { createHash, createHmac } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { eq } from "drizzle-orm";
import * as schema from "./schema";
import { Actions, getLastTestOtpForEmail } from "./actions";
import {
  authorizeCasioVideoAccessW3,
  authorizeLessonPdfAccessW3,
  checkCsrfProtectionW3,
  ensureAuthAuditLogsSchema,
  UNIFORM_OTP_ERROR_MSG,
} from "./standalone/securityW3";
import { createBlobClient } from "./standalone/blobs";
import {
  authorizeDriveVideoAccessW3,
  ensureV34SchemaAndHygiene,
  handleSepayUniversalWebhookV36,
  serveLocalMp4WithIosByteRange,
} from "./sepayV34Extensions";
import { getPublishedCourseShareOgMeta } from "./shareFrameService";
import { buildSitemapXml, clearSitemapCache } from "./seoService";
import { ensureStudentPlusSchema, grantStudentPlusDays } from "./studentPlusService";
import { ensureCasioSkillsSchema } from "./casioSkillsService";
import { ensureLessonStudyPlayerSchema } from "./lessonStudyPlayerService";
import { ensureWave2AuthSchema } from "./standalone/staffAuthW2";

const REPO_ROOT = resolve(join(import.meta.dir, "..", ".."));

function createW3TestDb() {
  const sqlite = new Database(":memory:");
  sqlite.exec("PRAGMA foreign_keys = OFF;");
  sqlite.exec(`
    CREATE TABLE students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      class_name TEXT NOT NULL DEFAULT '',
      email TEXT,
      access_code_hash TEXT NOT NULL DEFAULT 'h',
      owner_id INTEGER NOT NULL DEFAULT 0,
      password_hash TEXT,
      grade TEXT NOT NULL DEFAULT '12',
      province TEXT NOT NULL DEFAULT '',
      school_name TEXT NOT NULL DEFAULT '',
      profile_completed INTEGER NOT NULL DEFAULT 0,
      intake_completed INTEGER NOT NULL DEFAULT 0,
      commitment_completed INTEGER NOT NULL DEFAULT 0,
      session_epoch INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'active',
      created_at INTEGER NOT NULL
    );
    CREATE TABLE student_login_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      email TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      code_plain TEXT NOT NULL DEFAULT '',
      expires_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      used_at INTEGER,
      sent_at INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE student_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      session_epoch INTEGER NOT NULL DEFAULT 1,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE password_login_failures (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL,
      audience TEXT NOT NULL,
      failures INTEGER NOT NULL DEFAULT 0,
      locked_until INTEGER,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      grade TEXT NOT NULL DEFAULT 'Lớp 12',
      description TEXT NOT NULL DEFAULT '',
      price_vnd INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'draft',
      owner_id INTEGER NOT NULL DEFAULT 0,
      storefront_shelf TEXT NOT NULL DEFAULT 'none',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE lessons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      position INTEGER NOT NULL DEFAULT 1,
      duration_minutes INTEGER NOT NULL DEFAULT 30,
      video_blob_key TEXT,
      video_url TEXT,
      advanced_video_url TEXT,
      summary_pdf_blob_key TEXT,
      is_free_preview INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE course_enrollments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL,
      activation_code_id INTEGER,
      enrolled_tier TEXT NOT NULL DEFAULT 'class_full',
      paid_amount_vnd INTEGER NOT NULL DEFAULT 0,
      basic_enrolled_at INTEGER,
      upgraded_at INTEGER,
      expires_at INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE class_memberships (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at INTEGER NOT NULL
    );
    CREATE TABLE orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      learner_name TEXT NOT NULL,
      learner_email TEXT NOT NULL,
      amount_vnd INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      order_code TEXT,
      paid_via TEXT,
      sepay_tx_id TEXT,
      activation_code_id INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE activation_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      code_hash TEXT NOT NULL UNIQUE,
      code_plain TEXT NOT NULL DEFAULT '',
      used_by_student_id INTEGER,
      used_at INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE solution_videos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL DEFAULT '',
      video_url TEXT,
      video_blob_key TEXT,
      visibility TEXT NOT NULL DEFAULT 'private',
      owner_id INTEGER NOT NULL DEFAULT 0,
      bank_question_id INTEGER
    );
    CREATE TABLE course_archive_audit_w2 (
      course_id INTEGER PRIMARY KEY,
      reason TEXT NOT NULL DEFAULT '',
      archived_at_ms INTEGER NOT NULL
    );
  `);
  const db = drizzle(sqlite, { schema });
  ensureWave2AuthSchema(sqlite);
  ensureAuthAuditLogsSchema(sqlite);
  ensureStudentPlusSchema(db);
  ensureCasioSkillsSchema(db);
  ensureLessonStudyPlayerSchema(sqlite);
  ensureV34SchemaAndHygiene(db);
  return { sqlite, db };
}

function makeFakeCtx(db: any, isOwner = false): any {
  return {
    db: () => db,
    viewer: isOwner ? { kind: "local", isOwner: true } : undefined,
    blobs: {
      put: async () => ({ key: "k", url: "/media/k" }),
      getUrl: async (k: string) => `/media/${k}`,
      delete: async () => {},
      head: async () => null,
      list: async () => [],
    },
  };
}

describe("Đợt v10.5-W3 (W3-M1 -> W3-M7)", () => {
  test("[W3-M1] CSRF: chặn Origin lạ & thiếu header AJAX, nhưng giữ nguyên SePay Webhook và Mobile React Native", async () => {
    const { sqlite } = createW3TestDb();
    try {
      // 1) Origin lạ -> 403 CSRF_ORIGIN_DENIED
      const evilReq = new Request("https://hocgihocdi.online/actions", {
        method: "POST",
        headers: {
          origin: "https://evil.attacker.invalid",
          "content-type": "application/json",
          "x-requested-with": "XMLHttpRequest",
        },
        body: "{}",
      });
      const rEvil = checkCsrfProtectionW3({ req: evilReq, url: new URL(evilReq.url), ip: "203.0.113.10", sqlite });
      expect(rEvil?.status).toBe(403);
      expect(((await rEvil!.json()) as any).code).toBe("CSRF_ORIGIN_DENIED");

      // 2) Route nhạy cảm / cookie phiên thiếu x-requested-with & x-request-id -> 403 CSRF_HEADER_REQUIRED
      const noHdrCookieReq = new Request("https://hocgihocdi.online/actions", {
        method: "POST",
        headers: {
          origin: "https://hocgihocdi.online",
          cookie: "ht-teacher-session=" + "a".repeat(64),
          "content-type": "application/json",
        },
        body: "{}",
      });
      const rNoHdr = checkCsrfProtectionW3({ req: noHdrCookieReq, url: new URL(noHdrCookieReq.url), ip: "203.0.113.10", sqlite });
      expect(rNoHdr?.status).toBe(403);
      expect(((await rNoHdr!.json()) as any).code).toBe("CSRF_HEADER_REQUIRED");

      // 3) Trình duyệt hợp lệ (Origin chuẩn + x-requested-with) -> cho qua
      const okWebReq = new Request("https://hocgihocdi.online/api/auth/staff-login", {
        method: "POST",
        headers: {
          origin: "https://hocgihocdi.online",
          "x-requested-with": "XMLHttpRequest",
          "content-type": "application/json",
        },
        body: "{}",
      });
      expect(checkCsrfProtectionW3({ req: okWebReq, url: new URL(okWebReq.url), ip: "203.0.113.10", sqlite })).toBeNull();

      // 4) App Android React Native gọi POST /actions (0 cookie, 0 Origin, có JSON + x-request-id) -> cho qua!
      const mobileReq = new Request("https://hocgihocdi.online/actions", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-request-id": "mob-req-2026-001",
        },
        body: JSON.stringify({ action: "getStudentTodayHub", args: {} }),
      });
      expect(checkCsrfProtectionW3({ req: mobileReq, url: new URL(mobileReq.url), ip: "203.0.113.11", sqlite })).toBeNull();

      // 5) SePay Webhook & IPN miễn trừ cứng (0 Origin, 0 AJAX header) -> cho qua!
      for (const path of ["/sepay-webhook", "/api/sepay/ipn"]) {
        const sepayReq = new Request(`https://hocgihocdi.online${path}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{}",
        });
        expect(checkCsrfProtectionW3({ req: sepayReq, url: new URL(sepayReq.url), ip: "103.1.2.3", sqlite })).toBeNull();
      }

      // 6) Đã ghi nhật ký csrf_blocked vào auth_audit_logs
      const logs = sqlite.query("SELECT * FROM auth_audit_logs WHERE event_type = 'csrf_blocked'").all() as any[];
      expect(logs.length).toBeGreaterThanOrEqual(2);
    } finally {
      sqlite.close();
    }
  });

  test("[W3-M2 & W3-M3] OTP Argon2id+Pepper, hủy mã cũ, 0 lộ số lượt, tiêu thụ nguyên tử & auth_audit_logs 0 PII", async () => {
    const { sqlite, db } = createW3TestDb();
    const prevSmtp = process.env.SMTP_TEST_MODE;
    const prevPepper = process.env.OTP_PEPPER_SECRET;
    process.env.SMTP_TEST_MODE = "1";
    process.env.OTP_PEPPER_SECRET = "unit-test-otp-pepper-secret-32-bytes-minimum";
    try {
      const email = "hs.otp.w3@synthetic.invalid";
      const now = Date.now();
      sqlite
        .query(`INSERT INTO students (id, name, class_name, email, access_code_hash, owner_id, created_at) VALUES (10, 'HS OTP W3', '12A1', ?, 'h10', 0, ?)`)
        .run(email, now);

      // Tạo mã lần 1
      await Actions.requestEmailLoginCode.handler(makeFakeCtx(db), { email });
      const otp1 = getLastTestOtpForEmail(email)!;
      expect(otp1).toMatch(/^\d{6}$/);

      const rows1 = await db.select().from(schema.studentLoginCodes).where(eq(schema.studentLoginCodes.studentId, 10));
      expect(rows1).toHaveLength(1);
      expect(rows1[0]!.codePlain).toBe("");
      expect(rows1[0]!.codeHash.startsWith("$argon2id$")).toBe(true);

      // Lùi created_at mã 1 về quá cooldown -> tạo mã lần 2 -> mã 1 phải bị vô hiệu hóa (used_at != null)
      sqlite.query(`UPDATE student_login_codes SET created_at = ? WHERE id = ?`).run(now - 120_000, rows1[0]!.id);
      await Actions.requestEmailLoginCode.handler(makeFakeCtx(db), { email });
      const otp2 = getLastTestOtpForEmail(email)!;
      expect(otp2).toMatch(/^\d{6}$/);

      const oldRowAfter = sqlite.query(`SELECT used_at FROM student_login_codes WHERE id = ?`).get(rows1[0]!.id) as any;
      expect(oldRowAfter.used_at).not.toBeNull();

      // Nhập sai mã -> lỗi đồng nhất, TUYỆT ĐỐI không lộ "Còn X lần thử"
      const wrongCode = otp2 === "000000" ? "111111" : "000000";
      let errMsg = "";
      try {
        await Actions.verifyEmailLoginCode.handler(makeFakeCtx(db), { email, code: wrongCode });
      } catch (e) {
        errMsg = e instanceof Error ? e.message : String(e);
      }
      expect(errMsg).toBe(UNIFORM_OTP_ERROR_MSG);
      expect(errMsg).not.toMatch(/Còn \d+ lần thử/i);

      // 2 request song song dùng chung 1 mã OTP hợp lệ -> chỉ ĐÚNG 1 request thành công!
      const [rA, rB] = await Promise.allSettled([
        Actions.verifyEmailLoginCode.handler(makeFakeCtx(db), { email, code: otp2 }),
        Actions.verifyEmailLoginCode.handler(makeFakeCtx(db), { email, code: otp2 }),
      ]);
      const fulfilled = [rA, rB].filter((r) => r.status === "fulfilled");
      const rejected = [rA, rB].filter((r) => r.status === "rejected");
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      // Kiểm tra tương thích ngược mã SHA-256 64-hex cũ còn hạn
      const legacyCode = "246810";
      const legacyHash = createHash("sha256").update(`${email}:${legacyCode}`).digest("hex");
      sqlite
        .query(`INSERT INTO student_login_codes (student_id, email, code_hash, code_plain, expires_at, attempts, created_at) VALUES (10, ?, ?, '', ?, 0, ?)`)
        .run(email, legacyHash, Date.now() + 600_000, Date.now() + 5000);
      const legacyOk = await Actions.verifyEmailLoginCode.handler(makeFakeCtx(db), { email, code: legacyCode });
      expect(legacyOk.sessionToken.length).toBeGreaterThanOrEqual(32);

      // W3-M3: Kiểm tra auth_audit_logs có ghi đủ sự kiện và 0 lộ email/OTP/token bản rõ!
      const auditRows = sqlite.query("SELECT * FROM auth_audit_logs").all() as any[];
      expect(auditRows.length).toBeGreaterThanOrEqual(4);
      const serializedAudit = JSON.stringify(auditRows);
      expect(serializedAudit).not.toContain(email);
      expect(serializedAudit).not.toContain(otp1);
      expect(serializedAudit).not.toContain(otp2);
      expect(serializedAudit).not.toContain(legacyOk.sessionToken);
    } finally {
      if (prevSmtp === undefined) delete process.env.SMTP_TEST_MODE;
      else process.env.SMTP_TEST_MODE = prevSmtp;
      if (prevPepper === undefined) delete process.env.OTP_PEPPER_SECRET;
      else process.env.OTP_PEPPER_SECRET = prevPepper;
      sqlite.close();
    }
  });

  test("[W3-M4] Khóa quyền 4 cổng /media, /casio-videos, /lesson-pdfs, /api/media/drive-mp4 & giữ nguyên HTTP 206/416", async () => {
    const { sqlite, db } = createW3TestDb();
    const tmpDir = mkdtempSync(join(tmpdir(), "w3-m4-"));
    try {
      const now = Date.now();
      // 1) /media/<key>: private blob từ chối khi thiếu chữ ký & không phải Owner; mở khi có chữ ký hoặc Owner
      const blobs = createBlobClient({ dir: join(tmpDir, "blobs"), secret: "test-media-secret-w3-32-chars-min" });
      await blobs.put("private/secret.pdf", Buffer.from("%PDF-1.4 secret"), { contentType: "application/pdf", public: false });
      expect(blobs.resolve("private/secret.pdf")).toBeNull();
      expect(blobs.resolve("private/secret.pdf", { bypassPrivateAuth: true })).not.toBeNull();
      const signedUrl = await blobs.getUrl("private/secret.pdf", { expiresInSeconds: 300 });
      const parsedSigned = new URL(signedUrl, "http://localhost");
      expect(
        blobs.resolve("private/secret.pdf", {
          exp: parsedSigned.searchParams.get("exp") ?? undefined,
          sig: parsedSigned.searchParams.get("sig") ?? undefined,
        }),
      ).not.toBeNull();
      blobs.close();

      // 2) /casio-videos/<name>.mp4: storefront public vs free_member login vs plus paid
      sqlite.query(`INSERT INTO students (id, name, email, access_code_hash, owner_id, created_at) VALUES (20, 'HS Free', 'free@s.invalid', 'hf', 0, ?)`).run(now);
      sqlite.query(`INSERT INTO students (id, name, email, access_code_hash, owner_id, created_at) VALUES (21, 'HS Plus', 'plus@s.invalid', 'hp', 0, ?)`).run(now);
      grantStudentPlusDays(db, { studentId: 21, deltaDays: 10 });

      sqlite.query(`INSERT INTO casio_skills (code, skill_code, title, access_tier, show_on_storefront, video_url, created_at, updated_at) VALUES ('W3_PUB', 'W3_PUB', 'Pub', 'storefront', 1, '/casio-videos/w3_pub.mp4', ?, ?)`).run(now, now);
      sqlite.query(`INSERT INTO casio_skills (code, skill_code, title, access_tier, show_on_storefront, video_url, created_at, updated_at) VALUES ('W3_LOG', 'W3_LOG', 'Log', 'free_member', 0, '/casio-videos/w3_log.mp4', ?, ?)`).run(now, now);
      sqlite.query(`INSERT INTO casio_skills (code, skill_code, title, access_tier, show_on_storefront, video_url, created_at, updated_at) VALUES ('W3_PLUS', 'W3_PLUS', 'Plus', 'plus', 0, '/casio-videos/w3_plus.mp4', ?, ?)`).run(now, now);

      const guestViewer = { role: "guest" as const, isOwner: false, teacherId: null, studentId: null };
      const freeStudent = { role: "student" as const, isOwner: false, teacherId: null, studentId: 20 };
      const plusStudent = { role: "student" as const, isOwner: false, teacherId: null, studentId: 21 };
      const ownerViewer = { role: "owner" as const, isOwner: true, teacherId: null, studentId: null };

      expect(authorizeCasioVideoAccessW3({ db, sqlite, fileName: "w3_pub.mp4", url: new URL("http://localhost/casio-videos/w3_pub.mp4"), viewer: guestViewer }).allowed).toBe(true);
      expect(authorizeCasioVideoAccessW3({ db, sqlite, fileName: "w3_log.mp4", url: new URL("http://localhost/casio-videos/w3_log.mp4"), viewer: guestViewer }).status).toBe(401);
      expect(authorizeCasioVideoAccessW3({ db, sqlite, fileName: "w3_log.mp4", url: new URL("http://localhost/casio-videos/w3_log.mp4"), viewer: freeStudent }).allowed).toBe(true);
      expect(authorizeCasioVideoAccessW3({ db, sqlite, fileName: "w3_plus.mp4", url: new URL("http://localhost/casio-videos/w3_plus.mp4"), viewer: guestViewer }).status).toBe(401);
      expect(authorizeCasioVideoAccessW3({ db, sqlite, fileName: "w3_plus.mp4", url: new URL("http://localhost/casio-videos/w3_plus.mp4"), viewer: freeStudent }).status).toBe(403);
      expect(authorizeCasioVideoAccessW3({ db, sqlite, fileName: "w3_plus.mp4", url: new URL("http://localhost/casio-videos/w3_plus.mp4"), viewer: plusStudent }).allowed).toBe(true);

      // 3) /lesson-pdfs/*: khóa trả phí chặn khách (401), bài học thử miễn phí mở cho khách, HS đăng nhập mở được
      sqlite.query(`INSERT INTO courses (id, title, grade, price_vnd, status, owner_id, storefront_shelf, created_at, updated_at) VALUES (50, 'Khóa Paid W3', 'Lớp 12', 299000, 'published', 0, 'paid_pro', ?, ?)`).run(now, now);
      sqlite.query(`INSERT INTO lessons (id, course_id, title, position, video_url, summary_pdf_blob_key, is_free_preview, created_at) VALUES (501, 50, 'Bài 1 Học thử', 1, 'https://drive.google.com/file/d/FREEPREVIEWDRIVE123456/view', '/lesson-pdfs/12/trial.pdf', 1, ?)`).run(now);
      sqlite.query(`INSERT INTO lessons (id, course_id, title, position, video_url, summary_pdf_blob_key, is_free_preview, created_at) VALUES (502, 50, 'Bài 2 Trả phí', 2, 'https://drive.google.com/file/d/PAIDLESSONDRIVE1234567/view', '/lesson-pdfs/12/paid.pdf', 0, ?)`).run(now);
      sqlite.query(`INSERT INTO course_enrollments (student_id, course_id, created_at) VALUES (21, 50, ?)`).run(now);

      expect(authorizeLessonPdfAccessW3({ db, sqlite, relPdf: "12/paid.pdf", viewer: guestViewer }).status).toBe(401);
      expect(authorizeLessonPdfAccessW3({ db, sqlite, relPdf: "12/paid.pdf", viewer: freeStudent }).allowed).toBe(true);
      expect(authorizeLessonPdfAccessW3({ db, sqlite, relPdf: "12/trial.pdf", viewer: guestViewer }).allowed).toBe(true);

      // 4) /api/media/drive-mp4/:driveId: chặn khách & HS chưa mua trên bài trả phí; mở bài học thử & HS đã mua / Owner
      expect(authorizeDriveVideoAccessW3(db, "FREEPREVIEWDRIVE123456", guestViewer).allowed).toBe(true);
      expect(authorizeDriveVideoAccessW3(db, "PAIDLESSONDRIVE1234567", guestViewer).status).toBe(401);
      expect(authorizeDriveVideoAccessW3(db, "PAIDLESSONDRIVE1234567", freeStudent).status).toBe(403);
      const enrolledRes = authorizeDriveVideoAccessW3(db, "PAIDLESSONDRIVE1234567", plusStudent);
      expect(enrolledRes.allowed).toBe(true);
      expect(enrolledRes.isPublicSample).toBe(false);
      expect(authorizeDriveVideoAccessW3(db, "PAIDLESSONDRIVE1234567", ownerViewer).allowed).toBe(true);

      // 5) Giữ nguyên HTTP 206 & 416 byte-range kèm Cache-Control: private, no-store
      const mp4Path = join(tmpDir, "probe.mp4");
      writeFileSync(mp4Path, Buffer.alloc(1024, 9));
      const r206 = serveLocalMp4WithIosByteRange(new Request("http://localhost/probe.mp4", { headers: { Range: "bytes=0-99" } }), mp4Path, "video/mp4", "private, no-store");
      expect(r206.status).toBe(206);
      expect(r206.headers.get("cache-control")).toBe("private, no-store");
      const r416 = serveLocalMp4WithIosByteRange(new Request("http://localhost/probe.mp4", { headers: { Range: "bytes=5000-6000" } }), mp4Path, "video/mp4", "private, no-store");
      expect(r416.status).toBe(416);
    } finally {
      sqlite.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test("[W3-M5] Chặn lộ khóa học nháp/ẩn qua /s/khoa-hoc/:slug OG Share và buildSitemapXml", () => {
    const { sqlite, db } = createW3TestDb();
    try {
      clearSitemapCache();
      const now = Date.now();
      sqlite.query(`INSERT INTO courses (id, title, grade, description, price_vnd, status, owner_id, created_at, updated_at) VALUES (71, 'Khóa Công Khai Chuẩn', 'Lớp 12', 'Mô tả công khai', 199000, 'published', 0, ?, ?)`).run(now, now);
      sqlite.query(`INSERT INTO courses (id, title, grade, description, price_vnd, status, owner_id, created_at, updated_at) VALUES (72, 'Khóa Nháp Bí Mật', 'Lớp 12', 'Nội dung bí mật nháp', 199000, 'draft', 0, ?, ?)`).run(now, now);
      sqlite.query(`INSERT INTO courses (id, title, grade, description, price_vnd, status, owner_id, created_at, updated_at) VALUES (73, 'Khóa Đã Ẩn Archived', 'Lớp 12', 'Nội dung đã lưu trữ', 199000, 'published', 0, ?, ?)`).run(now, now);
      sqlite.query(`INSERT INTO course_archive_audit_w2 (course_id, reason, archived_at_ms) VALUES (73, 'archived_test', ?)`).run(now);

      const pubOg = getPublishedCourseShareOgMeta(db, "71-khoa-cong-khai-chuan", "https://hocgihocdi.online");
      expect(pubOg).not.toBeNull();
      expect(pubOg!.title).toContain("Khóa Công Khai Chuẩn");

      expect(getPublishedCourseShareOgMeta(db, "72", "https://hocgihocdi.online")).toBeNull();
      expect(getPublishedCourseShareOgMeta(db, "72-khoa-nhap-bi-mat", "https://hocgihocdi.online")).toBeNull();
      expect(getPublishedCourseShareOgMeta(db, "73", "https://hocgihocdi.online")).toBeNull();
      expect(getPublishedCourseShareOgMeta(db, "999999", "https://hocgihocdi.online")).toBeNull();

      const sitemap = buildSitemapXml(db, "https://hocgihocdi.online", now + 1000);
      expect(sitemap).toContain("https://hocgihocdi.online/?course=71");
      expect(sitemap).not.toContain("?course=72");
      expect(sitemap).not.toContain("?course=73");
    } finally {
      clearSitemapCache();
      sqlite.close();
    }
  });

  test("[W3-M6] SePay Webhook gỡ fail-open, chặn HMAC quá ±300s & khóa Replay BEGIN IMMEDIATE trên sepay_processed_webhooks", async () => {
    const { sqlite, db } = createW3TestDb();
    const prevSecret = process.env.SEPAY_WEBHOOK_SECRET;
    const prevPgSecret = process.env.SEPAY_PG_SECRET_KEY;
    const prevAllow = process.env.SEPAY_ALLOW_UNAUTHENTICATED_TEST;
    try {
      const now = Date.now();
      sqlite.query(`INSERT INTO courses (id, title, grade, price_vnd, status, owner_id, created_at, updated_at) VALUES (80, 'Khóa SePay W3', 'Lớp 12', 199000, 'published', 0, ?, ?)`).run(now, now);
      sqlite
        .query(`INSERT INTO orders (id, course_id, learner_name, learner_email, amount_vnd, status, order_code, created_at, updated_at) VALUES (801, 80, 'HS W3', 'hsw3@synthetic.invalid', 199000, 'pending', 'HTW3M6001', ?, ?)`)
        .run(now, now);

      // 1) Không cấu hình secret nào (kể cả khi bật SEPAY_ALLOW_UNAUTHENTICATED_TEST=1) -> vẫn 401 WEBHOOK_SECRET_NOT_CONFIGURED!
      delete process.env.SEPAY_WEBHOOK_SECRET;
      delete process.env.SEPAY_PG_SECRET_KEY;
      process.env.SEPAY_ALLOW_UNAUTHENTICATED_TEST = "1";
      const noSecReq = new Request("https://hocgihocdi.online/sepay-webhook", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: "TX_NOSEC_1", transferType: "in", transferAmount: 199000, content: "HTW3M6001" }),
      });
      const rNoSec = await handleSepayUniversalWebhookV36(noSecReq, db, "103.1.2.3", "/sepay-webhook", sqlite);
      expect(rNoSec.status).toBe(401);
      expect(((await rNoSec.json()) as any).code).toBe("WEBHOOK_SECRET_NOT_CONFIGURED");

      // 2) HMAC-SHA256 với X-SePay-Timestamp cũ > 300s -> 401 HMAC_TIMESTAMP_EXPIRED
      const secret = "sepay-secret-w3-m6-test-2026";
      process.env.SEPAY_WEBHOOK_SECRET = secret;
      const bodyStr = JSON.stringify({ id: "TX_W3_REPLAY_1", transferType: "in", transferAmount: 199000, content: "Thanh toan HTW3M6001" });
      const staleTs = String(Math.floor(Date.now() / 1000) - 450);
      const staleSig = createHmac("sha256", secret).update(`${staleTs}.${bodyStr}`, "utf8").digest("hex");
      const staleReq = new Request("https://hocgihocdi.online/sepay-webhook", {
        method: "POST",
        headers: { "content-type": "application/json", "x-sepay-timestamp": staleTs, "x-sepay-signature": staleSig },
        body: bodyStr,
      });
      const rStale = await handleSepayUniversalWebhookV36(staleReq, db, "103.1.2.3", "/sepay-webhook", sqlite);
      expect(rStale.status).toBe(401);
      expect(((await rStale.json()) as any).code).toBe("HMAC_TIMESTAMP_EXPIRED");

      // 3) HMAC hợp lệ trong ±300s -> mở khóa đơn & ghi vào sepay_processed_webhooks
      const freshTs = String(Math.floor(Date.now() / 1000));
      const freshSig = createHmac("sha256", secret).update(`${freshTs}.${bodyStr}`, "utf8").digest("hex");
      const makeFreshReq = () =>
        new Request("https://hocgihocdi.online/sepay-webhook", {
          method: "POST",
          headers: { "content-type": "application/json", "x-sepay-timestamp": freshTs, "x-sepay-signature": freshSig },
          body: bodyStr,
        });
      const rOk = await handleSepayUniversalWebhookV36(makeFreshReq(), db, "103.1.2.3", "/sepay-webhook", sqlite);
      expect(rOk.status).toBe(200);
      const ordRow = sqlite.query("SELECT status FROM orders WHERE id = 801").get() as any;
      expect(ordRow.status).toBe("paid");
      const dedupRow = sqlite.query("SELECT * FROM sepay_processed_webhooks WHERE dedup_key = 'bank:TX_W3_REPLAY_1'").get() as any;
      expect(dedupRow).not.toBeNull();
      expect(dedupRow.outcome_status).toBe("fulfilled");

      // 4) Bắn lặp lại cùng sepay_tx_id -> bị khóa bởi BEGIN IMMEDIATE UNIQUE -> trả 200 { success: true, duplicate: true }
      const rDup = await handleSepayUniversalWebhookV36(makeFreshReq(), db, "103.1.2.3", "/sepay-webhook", sqlite);
      expect(rDup.status).toBe(200);
      const dupJson = (await rDup.json()) as any;
      expect(dupJson.success).toBe(true);
      expect(dupJson.duplicate).toBe(true);

      // Audit logs ghi đủ sự kiện chặn SePay
      const sepayAudit = sqlite.query("SELECT detail_code FROM auth_audit_logs WHERE event_type = 'sepay_webhook_blocked'").all() as any[];
      expect(sepayAudit.map((r) => r.detail_code)).toContain("WEBHOOK_SECRET_NOT_CONFIGURED");
      expect(sepayAudit.map((r) => r.detail_code)).toContain("HMAC_TIMESTAMP_EXPIRED");
    } finally {
      if (prevSecret === undefined) delete process.env.SEPAY_WEBHOOK_SECRET;
      else process.env.SEPAY_WEBHOOK_SECRET = prevSecret;
      if (prevPgSecret === undefined) delete process.env.SEPAY_PG_SECRET_KEY;
      else process.env.SEPAY_PG_SECRET_KEY = prevPgSecret;
      if (prevAllow === undefined) delete process.env.SEPAY_ALLOW_UNAUTHENTICATED_TEST;
      else process.env.SEPAY_ALLOW_UNAUTHENTICATED_TEST = prevAllow;
      sqlite.close();
    }
  });

  test("[W3-M7] Gỡ hoàn toàn nút nổi .site-block-toggle khỏi SiteBlocks.tsx", () => {
    const src = readFileSync(join(REPO_ROOT, "client", "src", "SiteBlocks.tsx"), "utf8");
    expect(src).not.toContain('className="site-block-toggle"');
    expect(src).not.toContain("Đang hiện · Ẩn");
    expect(src).not.toContain("Đang hiện · Ẩn mục");
  });
});
