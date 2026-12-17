// Test các action thông báo đẩy trên DB giả lập (bun:sqlite :memory:).
// FCM thật được thay bằng transport test tiêm vào fcm.ts — ghi vào
// outbox trên globalThis thay vì gọi mạng. Không dùng mock.module vì
// mock đó rò sang file test khác trong một lượt `bun test` thường.
// Chạy: bun test server/src/pushActions.test.ts
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

type OutboxMsg = { token: string; title: string; body: string; data?: Record<string, string> };

function outbox(): OutboxMsg[] {
  const g = globalThis as unknown as { __pushTestOutbox?: OutboxMsg[] };
  g.__pushTestOutbox ??= [];
  return g.__pushTestOutbox;
}

function noFcmFlag(): boolean {
  return (globalThis as unknown as { __pushTestNoFcm?: boolean }).__pushTestNoFcm === true;
}

beforeAll(() => {
  setFcmTransportForTests({
    loadServiceAccount: () => {
      if (noFcmFlag()) return null;
      return {
        type: "service_account",
        project_id: "test-project",
        private_key_id: "kid",
        private_key: "-----BEGIN PRIVATE KEY-----\nx",
        client_email: "a@test-project.iam.gserviceaccount.com",
      };
    },
    sendMessage: async (_sa, msg) => {
      outbox().push(msg);
      if (msg.token.startsWith("bad-token")) return { ok: false, invalidToken: true, error: "UNREGISTERED" };
      if (msg.token.startsWith("fail-token")) return { ok: false, invalidToken: false, error: "boom" };
      return { ok: true };
    },
  });
});

afterAll(() => {
  setFcmTransportForTests(null);
});

import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { eq } from "drizzle-orm";
import * as schema from "./schema";
import { Actions } from "./actions";
import { setFcmTransportForTests } from "./fcm";
import type { Ctx } from "./standalone/shim";

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function makeDb() {
  const sqlite = new Database(":memory:");
  sqlite.exec(`CREATE TABLE students (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, class_name TEXT NOT NULL DEFAULT '',
    email TEXT, access_code_hash TEXT NOT NULL, password_hash TEXT, owner_id INTEGER NOT NULL DEFAULT 0,
    province TEXT NOT NULL DEFAULT '', ward TEXT NOT NULL DEFAULT '', school_name TEXT NOT NULL DEFAULT '',
    school_id INTEGER, grade TEXT NOT NULL DEFAULT '', latest_math_score REAL, purpose TEXT NOT NULL DEFAULT '',
    exam_interests TEXT NOT NULL DEFAULT '[]', profile_completed INTEGER NOT NULL DEFAULT 0,
    push_reminder_enabled INTEGER NOT NULL DEFAULT 1, push_reminder_time TEXT NOT NULL DEFAULT '19:00',
    push_exam_reminders INTEGER NOT NULL DEFAULT 1, push_announcements INTEGER NOT NULL DEFAULT 1,
    last_push_reminder_date TEXT, theme_mode TEXT NOT NULL DEFAULT 'light', recent_math_score REAL, recent_math_score_label TEXT NOT NULL DEFAULT '', academic_tier TEXT NOT NULL DEFAULT '', strong_domains_json TEXT NOT NULL DEFAULT '[]', weak_domains_json TEXT NOT NULL DEFAULT '[]', intake_completed INTEGER NOT NULL DEFAULT 0, intake_ai_note TEXT NOT NULL DEFAULT '', commitment_completed INTEGER NOT NULL DEFAULT 0, target_math_score REAL, current_algebra_code TEXT NOT NULL DEFAULT '', current_geometry_code TEXT NOT NULL DEFAULT '', progress_anchored_at INTEGER, upcoming_exam_kind TEXT NOT NULL DEFAULT '', upcoming_exam_date TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE student_sessions (
    id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL, token_hash TEXT NOT NULL,
    expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE push_tokens (
    id INTEGER PRIMARY KEY, owner_type TEXT NOT NULL, owner_id INTEGER NOT NULL,
    platform TEXT NOT NULL DEFAULT 'android', token TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE push_exam_reminders_sent (
    id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL, exam_id TEXT NOT NULL,
    days_before INTEGER NOT NULL, sent_date TEXT NOT NULL, created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE quiz_attempts (
    id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL, lesson_id INTEGER NOT NULL,
    score INTEGER NOT NULL, total INTEGER NOT NULL, created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE class_memberships (
    id INTEGER PRIMARY KEY, course_id INTEGER NOT NULL, student_id INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE courses (id INTEGER PRIMARY KEY, owner_id INTEGER NOT NULL DEFAULT 0, title TEXT NOT NULL, grade TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', price_vnd INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'draft', class_code TEXT, auto_approve INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE class_announcements (id INTEGER PRIMARY KEY, course_id INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL DEFAULT 0)`);
  return drizzle(sqlite, { schema });
}

type TestDb = ReturnType<typeof makeDb>;

function fakeCtx(db: TestDb, owner = false): Ctx {
  return {
    db: (() => db) as unknown as Ctx["db"],
    viewer: owner ? { isOwner: true } : undefined,
    invalidateQueries: () => {},
  } as unknown as Ctx;
}

async function addStudent(db: TestDb, id: number, patch: Partial<typeof schema.students.$inferInsert> = {}) {
  await db.insert(schema.students).values({
    id, name: `Học sinh ${id}`, className: "12A1", accessCodeHash: `code-hash-${id}`,
    ...patch,
  });
}

async function addSession(db: TestDb, studentId: number, token: string) {
  await db.insert(schema.studentSessions).values({
    studentId, tokenHash: await sha256Hex(token), expiresAt: new Date(Date.now() + 86400000),
  });
}

async function addToken(db: TestDb, ownerId: number, token: string) {
  await db.insert(schema.pushTokens).values({ ownerType: "student", ownerId, platform: "android", token });
}

function resetOutbox() {
  (globalThis as unknown as { __pushTestOutbox?: OutboxMsg[] }).__pushTestOutbox = [];
  (globalThis as unknown as { __pushTestNoFcm?: boolean }).__pushTestNoFcm = false;
}

describe("registerPushToken / unregisterPushToken", () => {
  test("đăng ký token cho học sinh; đăng ký lại cho em khác thì chuyển chủ", async () => {
    resetOutbox();
    const db = makeDb();
    await addStudent(db, 1);
    await addStudent(db, 2);
    await addSession(db, 1, "session-token-student-1-abcdef");
    await addSession(db, 2, "session-token-student-2-abcdef");
    const r1 = await Actions.registerPushToken.handler(fakeCtx(db), { sessionToken: "session-token-student-1-abcdef", platform: "android", token: "tok-A-1234567890" });
    expect(r1).toEqual({ ok: true });
    let rows = await db.select().from(schema.pushTokens);
    expect(rows.length).toBe(1);
    expect(rows[0]!.ownerId).toBe(1);
    expect(rows[0]!.ownerType).toBe("student");
    // Đăng ký lại cùng token cho em 2 → chỉ còn 1 hàng, chủ là em 2.
    await Actions.registerPushToken.handler(fakeCtx(db), { sessionToken: "session-token-student-2-abcdef", platform: "android", token: "tok-A-1234567890" });
    rows = await db.select().from(schema.pushTokens);
    expect(rows.length).toBe(1);
    expect(rows[0]!.ownerId).toBe(2);
  });

  test("không đăng nhập thì từ chối đăng ký", async () => {
    resetOutbox();
    const db = makeDb();
    await expect(Actions.registerPushToken.handler(fakeCtx(db), { platform: "android", token: "tok-X-1234567890" })).rejects.toThrow("Hãy đăng nhập trước.");
  });

  test("gỡ token của mình thì mất; gỡ token của người khác thì không", async () => {
    resetOutbox();
    const db = makeDb();
    await addStudent(db, 1);
    await addStudent(db, 2);
    await addSession(db, 1, "session-token-student-1-abcdef");
    await addSession(db, 2, "session-token-student-2-abcdef");
    await addToken(db, 1, "tok-B-1234567890");
    const other = await Actions.unregisterPushToken.handler(fakeCtx(db), { sessionToken: "session-token-student-2-abcdef", token: "tok-B-1234567890" });
    expect(other).toEqual({ ok: true, removed: false });
    expect((await db.select().from(schema.pushTokens)).length).toBe(1);
    const mine = await Actions.unregisterPushToken.handler(fakeCtx(db), { sessionToken: "session-token-student-1-abcdef", token: "tok-B-1234567890" });
    expect(mine).toEqual({ ok: true, removed: true });
    expect((await db.select().from(schema.pushTokens)).length).toBe(0);
  });
});

describe("getPushSettings / updatePushSettings", () => {
  test("mặc định bật hết, giờ nhắc 19:00; đổi giờ + tắt nhắc thì lưu đúng", async () => {
    resetOutbox();
    const db = makeDb();
    await addStudent(db, 1);
    await addSession(db, 1, "session-token-student-1-abcdef");
    const before = await Actions.getPushSettings.handler(fakeCtx(db), { sessionToken: "session-token-student-1-abcdef" });
    expect(before).toEqual({ reminderEnabled: true, reminderTime: "19:00", examReminders: true, announcements: true, hasToken: false });
    const after = await Actions.updatePushSettings.handler(fakeCtx(db), { sessionToken: "session-token-student-1-abcdef", reminderTime: "20:30", reminderEnabled: false });
    expect(after).toEqual({ ok: true, reminderEnabled: false, reminderTime: "20:30", examReminders: true, announcements: true });
    await addToken(db, 1, "tok-C-1234567890");
    const withToken = await Actions.getPushSettings.handler(fakeCtx(db), { sessionToken: "session-token-student-1-abcdef" });
    expect(withToken.hasToken).toBe(true);
  });
});

describe("sendDuePushReminders", () => {
  // 2026-12-10 19:05 giờ VN — giờ nhắc 19:00 vừa qua 5 phút.
  const NOW_MS = new Date("2026-12-10T12:05:00Z").getTime();

  async function seed(db: TestDb) {
    await addStudent(db, 1, { pushReminderTime: "19:00" });
    await addToken(db, 1, "tok-good-1");
    await addStudent(db, 2, { pushReminderTime: "19:00" });
    await addToken(db, 2, "tok-good-2");
    await db.insert(schema.quizAttempts).values({ studentId: 2, lessonId: 1, score: 8, total: 10, createdAt: new Date(NOW_MS - 3600000) });
    await addStudent(db, 3, { pushReminderTime: "16:00" });
    await addToken(db, 3, "tok-good-3");
    await addStudent(db, 4, { pushReminderTime: "19:00" });
    await addStudent(db, 5, { pushReminderTime: "19:00", lastPushReminderDate: "2026-12-10" });
    await addToken(db, 5, "tok-good-5");
    await addStudent(db, 6, { pushReminderEnabled: false, pushReminderTime: "19:00" });
    await addToken(db, 6, "tok-good-6");
    await addStudent(db, 7, { pushReminderTime: "19:00" });
    await addToken(db, 7, "bad-token-7");
  }

  test("chỉ gửi cho em đến giờ + chưa luyện + chưa nhắc; token hỏng bị xóa; gọi lại không gửi trùng", async () => {
    resetOutbox();
    const db = makeDb();
    await seed(db);
    const ctx = fakeCtx(db, true);
    const first = await Actions.sendDuePushReminders.handler(ctx, { nowMs: NOW_MS });
    expect(first.fcmConfigured).toBe(true);
    expect(first.sent).toBe(1);
    expect(first.skippedStudied).toBe(1);
    expect(first.skippedNotDue).toBe(1);
    expect(first.skippedNoToken).toBe(1);
    expect(first.failed).toBe(1);
    expect(first.invalidTokensRemoved).toBe(1);
    expect(outbox().map((m) => m.token).sort()).toEqual(["bad-token-7", "tok-good-1"]);
    expect(outbox()[0]!.data).toEqual({ type: "daily_reminder", path: "/hoc/thu-vien" });
    const s1 = (await db.select().from(schema.students).where(eq(schema.students.id, 1)))[0];
    expect(s1!.lastPushReminderDate).toBe("2026-12-10");
    const s7 = (await db.select().from(schema.students).where(eq(schema.students.id, 7)))[0];
    expect(s7!.lastPushReminderDate).toBeNull();
    expect((await db.select().from(schema.pushTokens).where(eq(schema.pushTokens.token, "bad-token-7"))).length).toBe(0);
    // Gọi lại cùng ngày: em 1 đã nhắc rồi, em 7 mất token → không gửi thêm.
    resetOutbox();
    const second = await Actions.sendDuePushReminders.handler(ctx, { nowMs: NOW_MS });
    expect(second.sent).toBe(0);
    expect(second.skippedNoToken).toBe(2);
    expect(outbox().length).toBe(0);
  });

  test("không phải chủ sở hữu thì từ chối", async () => {
    resetOutbox();
    const db = makeDb();
    await expect(Actions.sendDuePushReminders.handler(fakeCtx(db, false), { nowMs: NOW_MS })).rejects.toThrow("Chỉ chủ sở hữu");
  });

  test("chưa cấu hình FCM thì trả fcmConfigured false, không crash", async () => {
    resetOutbox();
    (globalThis as unknown as { __pushTestNoFcm?: boolean }).__pushTestNoFcm = true;
    const db = makeDb();
    await addStudent(db, 1, { pushReminderTime: "19:00" });
    const result = await Actions.sendDuePushReminders.handler(fakeCtx(db, true), { nowMs: NOW_MS });
    expect(result).toEqual({ ok: true, fcmConfigured: false, sent: 0, skippedNotDue: 0, skippedStudied: 0, skippedNoToken: 0, failed: 0, invalidTokensRemoved: 0 });
  });
});

describe("sendExamReminders", () => {
  test("đúng 7 ngày trước V-ACT thì nhắc 1 lần; gọi lại không nhắc trùng; ngày khác không nhắc", async () => {
    resetOutbox();
    const db = makeDb();
    await addStudent(db, 1, { pushExamReminders: true });
    await addToken(db, 1, "tok-good-1");
    await addStudent(db, 2, { pushExamReminders: false });
    await addToken(db, 2, "tok-good-2");
    await addStudent(db, 3, { pushExamReminders: true });
    const ctx = fakeCtx(db, true);
    const sevenDays = new Date("2027-03-21T12:00:00+07:00").getTime();
    const first = await Actions.sendExamReminders.handler(ctx, { nowMs: sevenDays });
    expect(first.fcmConfigured).toBe(true);
    expect(first.sent).toBe(1);
    expect(first.exams).toEqual([{ examId: "vact-1", daysBefore: 7, sent: 1 }]);
    expect(outbox().length).toBe(1);
    expect(outbox()[0]!.title).toContain("Còn 7 ngày nữa");
    const logged = await db.select().from(schema.pushExamRemindersSent);
    expect(logged.length).toBe(1);
    expect(logged[0]!).toMatchObject({ studentId: 1, examId: "vact-1", daysBefore: 7, sentDate: "2027-03-21" });
    resetOutbox();
    const second = await Actions.sendExamReminders.handler(ctx, { nowMs: sevenDays });
    expect(second.sent).toBe(0);
    expect(second.exams).toEqual([{ examId: "vact-1", daysBefore: 7, sent: 0 }]);
    expect(outbox().length).toBe(0);
    const otherDay = await Actions.sendExamReminders.handler(ctx, { nowMs: new Date("2027-03-22T12:00:00+07:00").getTime() });
    expect(otherDay).toEqual({ ok: true, fcmConfigured: true, sent: 0, exams: [] });
  });
});

describe("announceToClass", () => {
  test("chỉ gửi cho thành viên đã duyệt + bật thông báo lớp + có token", async () => {
    resetOutbox();
    const db = makeDb();
    await db.insert(schema.courses).values({ id: 1, ownerId: 0, title: "TOÁN 12 THPT", grade: "12" });
    await addStudent(db, 1, { pushAnnouncements: true });
    await addToken(db, 1, "tok-good-1");
    await addStudent(db, 2, { pushAnnouncements: false });
    await addToken(db, 2, "tok-good-2");
    await addStudent(db, 3, { pushAnnouncements: true });
    await addToken(db, 3, "tok-good-3");
    await addStudent(db, 4, { pushAnnouncements: true });
    await db.insert(schema.classMemberships).values([
      { courseId: 1, studentId: 1, status: "approved" },
      { courseId: 1, studentId: 2, status: "approved" },
      { courseId: 1, studentId: 3, status: "pending" },
      { courseId: 1, studentId: 4, status: "approved" },
    ]);
    const result = await Actions.announceToClass.handler(fakeCtx(db, true), { courseId: 1, title: "Kiểm tra tuần này", body: "Thứ 7 kiểm tra chương 3 nhé các em." });
    expect(result).toEqual({ ok: true, fcmConfigured: true, sent: 1, recipients: 2, invalidTokensRemoved: 0 });
    expect(outbox().length).toBe(1);
    expect(outbox()[0]!.token).toBe("tok-good-1");
    expect(outbox()[0]!.data).toEqual({ type: "announcement", courseId: "1", path: "/hoc/vao-lop" });
  });

  test("lớp không tồn tại thì từ chối", async () => {
    resetOutbox();
    const db = makeDb();
    await expect(Actions.announceToClass.handler(fakeCtx(db, true), { courseId: 999, title: "A", body: "B" })).rejects.toThrow();
  });
});
