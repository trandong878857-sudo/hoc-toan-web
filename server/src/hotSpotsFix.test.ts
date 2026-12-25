import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import * as schema from "./schema";
import { Actions } from "./actions";
import type { Ctx } from "./standalone/shim";
import { ensureContractV99Schema } from "./policy/kernelGates";
import { ensureStudentPlusSchema, resolveStudentEntitlements, studentHasEnrolledFreePlus } from "./studentPlusService";
import { ensureCasioSkillsSchema } from "./casioSkillsService";
import { ensureV34SchemaAndHygiene, handleSepayUniversalWebhookV36 } from "./sepayV34Extensions";
import { createLessonStudyPlayerActions } from "./lessonStudyPlayerService";
import { DigitalSatExamService, SAT_GRACE_BUFFER_SEC } from "./digitalSatExamService";
import {
  OWNER_ONLY_ACTIONS_W2,
  evaluateRequestCredentialMatrixW2,
  parseStaffCredentialsFromRequestW2,
} from "./standalone/staffAuthW2";
import { deliverMail } from "./standalone/mail";

const REPO_ROOT = resolve(join(import.meta.dir, "..", ".."));

function sha256Hex(v: string): string {
  return createHash("sha256").update(v).digest("hex");
}

function createMigratedTestDb() {
  const sqlite = new Database(":memory:");
  const drizzleDir = join(REPO_ROOT, "drizzle");
  const sqlFiles = readdirSync(drizzleDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  sqlite.exec("PRAGMA foreign_keys = OFF;");
  for (const f of sqlFiles) {
    const content = readFileSync(join(drizzleDir, f), "utf8");
    for (const stmt of content.split("--> statement-breakpoint")) {
      const trimmed = stmt.trim();
      if (!trimmed) continue;
      try {
        sqlite.exec(trimmed);
      } catch {
        // Bỏ qua lệnh idempotent đã tồn tại
      }
    }
  }
  ensureContractV99Schema(sqlite);
  const db = drizzle(sqlite, { schema });
  ensureStudentPlusSchema(db);
  ensureCasioSkillsSchema(db);
  ensureV34SchemaAndHygiene(db);
  return { sqlite, db };
}

function makeTestCtx(db: ReturnType<typeof drizzle<typeof schema>>, isOwner = false): Ctx {
  return {
    db: () => db as any,
    viewer: isOwner ? { isOwner: true } : { isOwner: false },
    blobs: {
      put: async () => "key",
      get: async () => null,
      delete: async () => {},
      getUrl: async (k: string) => `/media/${k}`,
    },
    invalidateQueries: () => {},
    runPrivileged: async () => {
      throw new Error("not implemented in unit test");
    },
  } as unknown as Ctx;
}

describe("Hot-spots regression & security fixes", () => {
  test("1. OWNER_ONLY_ACTIONS_W2 unblocks markOrderClaimedPaid and guards true owner actions", () => {
    expect(OWNER_ONLY_ACTIONS_W2.has("markOrderClaimedPaid")).toBe(false);
    expect(OWNER_ONLY_ACTIONS_W2.has("deleteCourse")).toBe(true);
    expect(OWNER_ONLY_ACTIONS_W2.has("listOrders")).toBe(true);
    expect(OWNER_ONLY_ACTIONS_W2.has("updateStudentPlusSettings")).toBe(true);
  });

  test("2. CLI PAT (Authorization: Bearer hghd_pat_...) authenticates owner/teacher and blocks revoked PAT with 401", async () => {
    const { sqlite } = createMigratedTestDb();
    const tmpDir = mkdtempSync(join(tmpdir(), "ht-pat-test-"));
    try {
      const now = Date.now();
      const ownerPat = "hghd_pat_owner_valid_1234567890abcdef";
      const revokedPat = "hghd_pat_owner_revoked_1234567890abcd";
      sqlite
        .query(
          `INSERT INTO cli_personal_tokens (principal_kind, principal_id, label, token_hash, scopes_json, session_epoch, expires_at_ms, revoked_at_ms, created_at_ms)
           VALUES ('owner', 0, 'cli-test', ?, '["*"]', 1, ?, NULL, ?)`,
        )
        .run(sha256Hex(ownerPat), now + 86_400_000, now);
      sqlite
        .query(
          `INSERT INTO cli_personal_tokens (principal_kind, principal_id, label, token_hash, scopes_json, session_epoch, expires_at_ms, revoked_at_ms, created_at_ms)
           VALUES ('owner', 0, 'cli-revoked', ?, '["*"]', 1, ?, ?, ?)`,
        )
        .run(sha256Hex(revokedPat), now + 86_400_000, now - 1000, now - 5000);

      const reqOk = new Request("http://127.0.0.1/actions", {
        method: "POST",
        headers: { authorization: `Bearer ${ownerPat}` },
      });
      const parsedOk = parseStaffCredentialsFromRequestW2(reqOk, new URL(reqOk.url));
      expect(parsedOk.malformed).toBe(false);
      expect(parsedOk.cliPatToken).toBe(ownerPat);
      const resOk = evaluateRequestCredentialMatrixW2({
        req: reqOk,
        url: new URL(reqOk.url),
        routeKind: "actions",
        actionName: "listOrders",
        standaloneDir: tmpDir,
        sqlite,
      });
      expect(resOk.allow).toBe(true);
      if (resOk.allow) expect(resOk.isOwner).toBe(true);

      const reqRev = new Request("http://127.0.0.1/actions", {
        method: "POST",
        headers: { authorization: `Bearer ${revokedPat}` },
      });
      const resRev = evaluateRequestCredentialMatrixW2({
        req: reqRev,
        url: new URL(reqRev.url),
        routeKind: "actions",
        actionName: "listOrders",
        standaloneDir: tmpDir,
        sqlite,
      });
      expect(resRev.allow).toBe(false);
      if (!resRev.allow) expect(resRev.response.status).toBe(401);
    } finally {
      sqlite.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test("3. revokeAllMySessions followed by re-login writes matching session_epoch (no lockout)", async () => {
    const { sqlite, db } = createMigratedTestDb();
    try {
      const ctx = makeTestCtx(db, false);
      const reg = await Actions.registerStudent.handler(ctx, {
        name: "Nguyen Van A",
        email: "epoch.student@synthetic.invalid",
        password: "Password#1234",
        grade: "11",
        province: "Tay Ninh",
        schoolName: "THPT Hoang Le Kha",
      });
      expect(reg.sessionToken.length).toBeGreaterThan(20);

      const rev = await Actions.revokeAllMySessions.handler(ctx, {
        sessionToken: reg.sessionToken,
      });
      expect(rev.ok).toBe(true);
      expect(rev.newSessionEpoch).toBe(2);

      // Token cũ phải bị từ chối
      await expect(
        Actions.getStudentDashboardBySession.handler(ctx, { sessionToken: reg.sessionToken }),
      ).rejects.toThrow();

      // Đăng nhập lại phải cấp session mang session_epoch = 2 và hoạt động ngay!
      const relogin = await Actions.loginStudentWithPassword.handler(ctx, {
        email: "epoch.student@synthetic.invalid",
        password: "Password#1234",
      });
      const dash = await Actions.getStudentDashboardBySession.handler(ctx, {
        sessionToken: relogin.sessionToken,
      });
      expect(dash.student.email).toBe("epoch.student@synthetic.invalid");
    } finally {
      sqlite.close();
    }
  });

  test("4. mail.ts does not crash when SMTP_HOST set without creds and delegates to __htDeliverMailV36", async () => {
    const prevHost = process.env.SMTP_HOST;
    const prevUser = process.env.SMTP_USER;
    const prevPass = process.env.SMTP_PASS;
    const prevResend = process.env.RESEND_API_KEY;
    const prevBrevo = process.env.BREVO_API_KEY;
    const prevBridge = (globalThis as any).__htDeliverMailV36;
    let bridgeCalled = false;
    try {
      process.env.SMTP_HOST = "smtp.invalid.test";
      delete process.env.SMTP_USER;
      delete process.env.SMTP_PASS;
      delete process.env.RESEND_API_KEY;
      delete process.env.BREVO_API_KEY;
      (globalThis as any).__htDeliverMailV36 = async () => {
        bridgeCalled = true;
        return { ok: true, provider: "sqlite-bridge", detail: "sent" };
      };
      const res = await deliverMail({
        to: "test@synthetic.invalid",
        subject: "Test",
        text: "Hello",
        html: "<p>Hello</p>",
        logLabel: "hotSpotsFix.test",
      });
      expect(bridgeCalled).toBe(true);
      expect(res.ok).toBe(true);
    } finally {
      if (prevHost === undefined) delete process.env.SMTP_HOST; else process.env.SMTP_HOST = prevHost;
      if (prevUser === undefined) delete process.env.SMTP_USER; else process.env.SMTP_USER = prevUser;
      if (prevPass === undefined) delete process.env.SMTP_PASS; else process.env.SMTP_PASS = prevPass;
      if (prevResend === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = prevResend;
      if (prevBrevo === undefined) delete process.env.BREVO_API_KEY; else process.env.BREVO_API_KEY = prevBrevo;
      (globalThis as any).__htDeliverMailV36 = prevBridge;
    }
  });

  test("5. LessonStudyPlayer blocks ownerPreview spoofing, anonymous peek_solution, and private bank questions", async () => {
    const { sqlite, db } = createMigratedTestDb();
    try {
      const ctxGuest = makeTestCtx(db, false);
      const nowSec = Math.floor(Date.now() / 1000);
      sqlite
        .query(
          `INSERT INTO courses (id, title, grade, description, price_vnd, status, owner_id, created_at, updated_at)
           VALUES (10, 'Khoa Toan 12 Paid', '12', 'Paid', 249000, 'published', 0, ?, ?)`,
        )
        .run(nowSec, nowSec);
      sqlite
        .query(
          `INSERT INTO bank_questions (id, grade, lesson, question_type, level, prompt_tex, options_json, answer_tex, explanation_tex, status, visibility, owner_id, audit_count, created_at, updated_at)
           VALUES (701, '12', 'Bai 1', 'multiple_choice', 2, 'Private Q', '["1","2","3","4"]', 'A', 'Secret sol', 'approved', 'private', 5, 2, ?, ?)`,
        )
        .run(nowSec, nowSec);

      // Khách giả mạo ownerPreview: true trên khóa có phí phải bị khóa
      const roomRes = await Actions.getLessonStudyRoom.handler(ctxGuest, {
        courseId: 10,
        ownerPreview: true,
      });
      expect(roomRes.locked).toBe(true);

      // Khách gọi trực tiếp submitLessonExerciseAttempt với peek_solution bị chặn
      await expect(
        Actions.submitLessonExerciseAttempt.handler(ctxGuest, {
          courseId: 0,
          lessonId: 1,
          questionId: 701,
          actionKind: "peek_solution",
        }),
      ).rejects.toThrow();

      // Học sinh đã đăng nhập nhưng cố xem lời giải câu riêng tư (owner_id = 5) cũng bị chặn
      const reg = await Actions.registerStudent.handler(ctxGuest, {
        name: "HS Test",
        email: "lsp.student@synthetic.invalid",
        password: "Password#1234",
        grade: "12",
      });
      const svc = createLessonStudyPlayerActions(sqlite as any);
      expect(() =>
        svc.submitLessonExerciseAttempt({
          courseId: 0,
          lessonId: 1,
          questionId: 701,
          sourceKind: "bank",
          actionKind: "peek_solution",
          sessionToken: reg.sessionToken,
        }),
      ).toThrow();
    } finally {
      sqlite.close();
    }
  });

  test("6. DigitalSatExamService blocks unpaid access and rejects expired draft saves", async () => {
    const { sqlite, db } = createMigratedTestDb();
    try {
      const nowSec = Math.floor(Date.now() / 1000);
      sqlite
        .query(
          `INSERT INTO students (id, name, class_name, email, access_code_hash, owner_id, created_at)
           VALUES (1, 'HS SAT', '12A1', 'sat@synthetic.invalid', 'hash1', 0, ?)`,
        )
        .run(nowSec);
      sqlite
        .query(
          `INSERT INTO courses (id, title, grade, description, price_vnd, status, owner_id, created_at, updated_at)
           VALUES (20, 'Goi Digital SAT 20', '12', 'SAT', 399000, 'published', 0, ?, ?)`,
        )
        .run(nowSec, nowSec);
      await db.insert(schema.libraryExams).values({
        id: 30,
        title: "SAT Practice 1",
        school: "College Board",
        province: "Quoc te",
        schoolYear: "2026-2027",
        examType: "SAT",
        status: "published",
        visibility: "public",
        ownerId: 0,
        ownerApproved: 1,
      });
      sqlite
        .query(
          `INSERT INTO course_exam_items (course_id, slot_number, variant_role, library_exam_id, is_free_preview, created_at, updated_at)
           VALUES (20, 1, 'original', 30, 0, ?, ?)`,
        )
        .run(Date.now(), Date.now());

      const satSvc = new DigitalSatExamService(sqlite as any);
      // Chưa mua gói -> chặn
      expect(() => satSvc.startOrResumeSatAttempt(1, 30, { isOwner: false })).toThrow();

      // Đã ghi danh -> cho mở phòng thi
      sqlite
        .query(
          `INSERT INTO course_enrollments (student_id, course_id, created_at)
           VALUES (1, 20, ?)`,
        )
        .run(nowSec);
      const started = satSvc.startOrResumeSatAttempt(1, 30, { isOwner: false });
      expect(started.attemptId).toBeGreaterThan(0);

      // Quá deadline + grace buffer -> saveModuleDraft trả { saved: false }
      const expiredDeadline = Math.floor(Date.now() / 1000) - SAT_GRACE_BUFFER_SEC - 10;
      sqlite
        .query(`UPDATE digital_sat_attempts SET module1_deadline_at = ? WHERE id = ?`)
        .run(expiredDeadline, started.attemptId);
      const lateSave = satSvc.saveModuleDraft(1, started.attemptId, 1, {
        "999": { answer: "A" },
      });
      expect(lateSave.saved).toBe(false);
    } finally {
      sqlite.close();
    }
  });

  test("7. SePay universal webhook fails closed (401) without configured secret", async () => {
    const { sqlite, db } = createMigratedTestDb();
    const prevSecret = process.env.SEPAY_WEBHOOK_SECRET;
    const prevAllow = process.env.SEPAY_ALLOW_UNAUTHENTICATED_TEST;
    try {
      delete process.env.SEPAY_WEBHOOK_SECRET;
      delete process.env.SEPAY_ALLOW_UNAUTHENTICATED_TEST;
      const req = new Request("http://127.0.0.1/api/sepay/webhook", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: 99999,
          transferType: "in",
          transferAmount: 39000,
          content: "HGHDTEST123",
          accountNumber: "0123456789",
        }),
      });
      const res = await handleSepayUniversalWebhookV36(req, db, "127.0.0.1", "/sepay-webhook", sqlite);
      expect(res.status).toBe(401);
    } finally {
      if (prevSecret === undefined) delete process.env.SEPAY_WEBHOOK_SECRET; else process.env.SEPAY_WEBHOOK_SECRET = prevSecret;
      if (prevAllow === undefined) delete process.env.SEPAY_ALLOW_UNAUTHENTICATED_TEST; else process.env.SEPAY_ALLOW_UNAUTHENTICATED_TEST = prevAllow;
      sqlite.close();
    }
  });

  test("8. Entitlements: 39k tripwire expires after 7d, exam_pack is exam_pro (not class_full), external teacher course does not grant platform Plus", () => {
    const { sqlite, db } = createMigratedTestDb();
    try {
      const nowMs = Date.now();
      const tenDaysAgoMs = nowMs - 10 * 86_400_000;
      sqlite
        .query(
          `INSERT INTO students (id, name, class_name, email, access_code_hash, owner_id, created_at)
           VALUES (11, 'HS Tripwire Expired', '12A1', 'tw@synthetic.invalid', 'h11', 0, ?),
                  (12, 'HS External Teacher', '12A1', 'ext@synthetic.invalid', 'h12', 0, ?),
                  (13, 'HS Exam Pack', '12A1', 'ep@synthetic.invalid', 'h13', 0, ?)`,
        )
        .run(Math.floor(nowMs / 1000), Math.floor(nowMs / 1000), Math.floor(nowMs / 1000));

      sqlite
        .query(
          `INSERT INTO courses (id, title, grade, description, price_vnd, status, owner_id, product_kind, package_tier, created_at, updated_at)
           VALUES (101, 'Ve 39k', '12', '', 39000, 'published', 0, 'tripwire_pack', 'class_full', ?, ?),
                  (102, 'Lop GV Ngoai', '12', '', 0, 'published', 99, 'course_2tier', 'class_full', ?, ?),
                  (103, 'Goi De 10+10', '12', '', 199000, 'published', 0, 'exam_pack', 'class_full', ?, ?)`,
        )
        .run(
          Math.floor(nowMs / 1000), Math.floor(nowMs / 1000),
          Math.floor(nowMs / 1000), Math.floor(nowMs / 1000),
          Math.floor(nowMs / 1000), Math.floor(nowMs / 1000),
        );

      // Giả lập trạng thái có bản ghi enrollment cũ của khóa GV ngoài trên DB :memory: bằng cách gỡ tạm trigger trên course_enrollments
      const enrTriggers = sqlite
        .query(`SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'course_enrollments'`)
        .all() as Array<{ name: string }>;
      for (const tr of enrTriggers) {
        sqlite.exec(`DROP TRIGGER IF EXISTS "${tr.name}";`);
      }
      sqlite
        .query(
          `INSERT INTO course_enrollments (student_id, course_id, created_at, basic_enrolled_at)
           VALUES (11, 101, ?, ?),
                  (12, 102, ?, ?),
                  (13, 103, ?, ?)`,
        )
        .run(tenDaysAgoMs, tenDaysAgoMs, nowMs, nowMs, nowMs, nowMs);

      // 39k tripwire quá 7 ngày -> KHÔNG còn Plus miễn phí và tier về free
      expect(studentHasEnrolledFreePlus(db, 11, nowMs)).toBe(false);
      expect(resolveStudentEntitlements(db, { id: 11 }, nowMs).effectiveTier).toBe("free");

      // Khóa của GV ngoài (owner_id=99) -> KHÔNG tự mở Plus toàn sàn
      expect(studentHasEnrolledFreePlus(db, 12, nowMs)).toBe(false);
      expect(resolveStudentEntitlements(db, { id: 12 }, nowMs).effectiveTier).toBe("free");

      // Gói exam_pack -> chỉ exam_pro (không đội nhầm class_full dù cột package_tier mặc định class_full)
      expect(resolveStudentEntitlements(db, { id: 13 }, nowMs).effectiveTier).toBe("exam_pro");
    } finally {
      sqlite.close();
    }
  });

  test("9. Actions security: grade_locked_at, in-progress exam answer lock, private bank block, paid video filter, open link 30d limit", async () => {
    const { sqlite, db } = createMigratedTestDb();
    try {
      const ctxStudent = makeTestCtx(db, false);
      const ctxOwner = makeTestCtx(db, true);

      const reg = await Actions.registerStudent.handler(ctxStudent, {
        name: "HS Lock",
        email: "lock.sec@synthetic.invalid",
        password: "Password#1234",
        grade: "11",
      });

      // Khóa grade_locked_at -> saveStudentProfile đổi khối bị chặn
      sqlite
        .query(`UPDATE students SET grade_locked_at = ? WHERE id = ?`)
        .run(Date.now() - 1000, reg.student.id);
      await expect(
        Actions.saveStudentProfile.handler(ctxStudent, {
          sessionToken: reg.sessionToken,
          grade: "12",
          latestMathScore: 8,
          province: "Tay Ninh",
          schoolName: "THPT Test",
          purpose: "final",
          examInterests: [],
        }),
      ).rejects.toThrow(/GRADE_LOCKED/);

      // Câu riêng tư của giáo viên ngoài -> unlockQuestionExplanation bị chặn
      const nowSec = Math.floor(Date.now() / 1000);
      sqlite
        .query(
          `INSERT INTO bank_questions (id, grade, lesson, question_type, level, prompt_tex, options_json, answer_tex, explanation_tex, status, visibility, owner_id, audit_count, created_at, updated_at)
           VALUES (801, '11', 'Bai 1', 'multiple_choice', 2, 'Teacher private', '["A","B","C","D"]', 'A', 'Top secret', 'approved', 'private', 7, 2, ?, ?)`,
        )
        .run(nowSec, nowSec);
      await expect(
        Actions.unlockQuestionExplanation.handler(ctxStudent, {
          sessionToken: reg.sessionToken,
          questionKey: "bank:801",
        }),
      ).rejects.toThrow();

      // Đề đang làm dở (in_progress) -> unlockQuestionExplanation câu trong đề bị chặn
      await db.insert(schema.libraryExams).values({
        id: 401,
        title: "De Dang Thi",
        school: "THPT Test",
        province: "Tay Ninh",
        schoolYear: "2026-2027",
        examType: "GK1",
        status: "published",
        visibility: "public",
        ownerId: 0,
        ownerApproved: 1,
      });
      sqlite
        .query(
          `INSERT INTO library_exam_questions (id, exam_id, position, section, question_type, prompt_tex, options_json, answer_tex, explanation_tex)
           VALUES (901, 401, 1, 'PHẦN I', 'multiple_choice', 'Q in exam', '["1","2","3","4"]', 'B', 'Exam secret explanation')`,
        )
        .run();
      sqlite
        .query(
          `INSERT INTO exam_share_links (id, library_exam_id, token, enabled, owner_id, access_mode, created_at)
           VALUES (501, 401, 'tok_inprog_test_123456', 1, 0, 'open', ?)`,
        )
        .run(nowSec);
      await db.insert(schema.examAttempts).values({
        linkId: 501,
        studentId: reg.student.id,
        status: "in_progress",
        questionOrderJson: "[901]",
        optionOrderJson: "{}",
        startedAt: new Date(),
        deadlineAt: new Date(Date.now() + 3600_000),
      });
      await expect(
        Actions.unlockQuestionExplanation.handler(ctxStudent, {
          sessionToken: reg.sessionToken,
          questionKey: "library:901",
        }),
      ).rejects.toThrow(/GLOBAL_CONTEST_ANSWER_LOCKED|EXAM_IN_PROGRESS_ANSWER_LOCKED/);

      // updateExamShareLink chặn link open vượt quá 30 ngày
      const openMs = Date.now();
      const tooLateMs = openMs + 45 * 86_400_000;
      await expect(
        Actions.updateExamShareLink.handler(ctxOwner, {
          linkId: 501,
          config: { accessMode: "open", openAt: openMs, closeAt: tooLateMs },
        }),
      ).rejects.toThrow(/30 ngày/);

      // listSolutionVideos ẩn video bài giảng của khóa trả phí với khách chưa ghi danh
      sqlite
        .query(
          `INSERT INTO courses (id, title, grade, description, price_vnd, status, owner_id, created_at, updated_at)
           VALUES (601, 'Khoa Paid Video', '11', '', 249000, 'published', 0, ?, ?)`,
        )
        .run(nowSec, nowSec);
      sqlite
        .query(
          `INSERT INTO lessons (id, course_id, position, title, summary, duration_minutes, video_url, created_at)
           VALUES (701, 601, 1, 'Bai 1 Paid', 'Secret', 20, 'https://example.com/paid.mp4', ?)`,
        )
        .run(nowSec);
      const guestVideos = await Actions.listSolutionVideos.handler(ctxStudent, {});
      expect(guestVideos.courseLessonVideos.some((v) => v.courseId === 601)).toBe(false);
    } finally {
      sqlite.close();
    }
  });
});
