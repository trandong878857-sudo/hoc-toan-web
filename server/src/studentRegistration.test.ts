// Test tự đăng ký tài khoản học sinh để mua khóa (registerStudent).
// Chạy: bun test server/src/studentRegistration.test.ts
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { eq } from "drizzle-orm";
import * as schema from "./schema";
import { Actions } from "./actions";
import type { Ctx } from "./standalone/shim";

function makeDb() {
  const sqlite = new Database(":memory:");
  sqlite.exec(`CREATE TABLE courses (id INTEGER PRIMARY KEY, owner_id INTEGER NOT NULL DEFAULT 0, title TEXT NOT NULL, grade TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', price_vnd INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'draft', class_code TEXT, auto_approve INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0)`);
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
  sqlite.exec(`CREATE TABLE password_login_failures (
    email TEXT NOT NULL, audience TEXT NOT NULL, failures INTEGER NOT NULL DEFAULT 0,
    locked_until INTEGER, PRIMARY KEY (email, audience))`);
  return drizzle(sqlite, { schema });
}

type TestDb = ReturnType<typeof makeDb>;

function fakeCtx(db: TestDb): Ctx {
  return {
    db: (() => db) as unknown as Ctx["db"],
    viewer: undefined,
    invalidateQueries: () => {},
  } as unknown as Ctx;
}

async function addCourse(db: TestDb, priceVnd = 399000, status: "draft" | "published" = "published") {
  await db.insert(schema.courses).values({ id: 18, ownerId: 0, title: "TOÁN 12 THPT", grade: "12", priceVnd, status });
}

describe("registerStudent", () => {
  test("tạo tài khoản + trả phiên đăng nhập, hồ sơ thuộc đơn vị vận hành (khóa ownerId=0)", async () => {
    const db = makeDb();
    await addCourse(db);
    const result = await Actions.registerStudent.handler(fakeCtx(db), {
      courseId: 18, name: "Nguyễn Văn A", email: "  Em@Example.com ", password: "matkhau123",
    });
    expect(result.sessionToken.length).toBeGreaterThanOrEqual(20);
    expect(result.student.name).toBe("Nguyễn Văn A");
    expect(result.student.email).toBe("em@example.com");
    expect(result.student.hasPassword).toBe(true);
    const [row] = await db.select().from(schema.students).where(eq(schema.students.email, "em@example.com")).limit(1);
    expect(row).toBeDefined();
    expect(row!.ownerId).toBe(0);
    expect(row!.className).toBe("12");
    expect(row!.passwordHash).toMatch(/^\$2/);
    const sessions = await db.select().from(schema.studentSessions).where(eq(schema.studentSessions.studentId, row!.id));
    expect(sessions.length).toBe(1);
  });

  test("email đã có tài khoản thì báo đăng nhập, không tạo trùng", async () => {
    const db = makeDb();
    await addCourse(db);
    await Actions.registerStudent.handler(fakeCtx(db), { courseId: 18, name: "Nguyễn Văn A", email: "em@example.com", password: "matkhau123" });
    await expect(Actions.registerStudent.handler(fakeCtx(db), { courseId: 18, name: "Người Khác", email: "EM@example.com", password: "matkhau456" }))
      .rejects.toThrow("đã có tài khoản");
    const rows = await db.select().from(schema.students);
    expect(rows.length).toBe(1);
  });

  test("email sai định dạng / mật khẩu ngắn / tên ngắn thì lỗi", async () => {
    const db = makeDb();
    await addCourse(db);
    // Email sai: handler tự kiểm tra bằng EMAIL_PATTERN.
    await expect(Actions.registerStudent.handler(fakeCtx(db), { courseId: 18, name: "Nguyễn Văn A", email: "khong-phai-email", password: "matkhau123" })).rejects.toThrow("chưa đúng định dạng");
    // Mật khẩu ngắn / tên ngắn: zod ở request schema chặn ngay ở biên API
    // (gọi trực tiếp .handler sẽ bỏ qua zod nên kiểm tra qua schema).
    expect(() => Actions.registerStudent.request.parse({ courseId: 18, name: "Nguyễn Văn A", email: "em@example.com", password: "123" })).toThrow("Mật khẩu phải từ 6 ký tự");
    expect(() => Actions.registerStudent.request.parse({ courseId: 18, name: "A", email: "em@example.com", password: "matkhau123" })).toThrow();
  });

  test("khóa chưa mở bán thì không đăng ký qua trang khóa được; khóa miễn phí vẫn đăng ký tài khoản được", async () => {
    const db = makeDb();
    await addCourse(db, 399000, "draft");
    await expect(Actions.registerStudent.handler(fakeCtx(db), { courseId: 18, name: "Nguyễn Văn A", email: "em@example.com", password: "matkhau123" })).rejects.toThrow("chưa mở đăng ký");
    const db2 = makeDb();
    await addCourse(db2, 0, "published");
    const free = await Actions.registerStudent.handler(fakeCtx(db2), { courseId: 18, name: "Nguyễn Văn A", email: "em@example.com", password: "matkhau123" });
    expect(free.sessionToken.length).toBeGreaterThanOrEqual(20);
  });

  test("đăng ký miễn phí không cần khóa học / mã lớp", async () => {
    const db = makeDb();
    const result = await Actions.registerStudent.handler(fakeCtx(db), { name: "Nguyễn Văn A", email: "free@example.com", password: "matkhau123" });
    expect(result.sessionToken.length).toBeGreaterThanOrEqual(20);
    expect(result.student.className).toBe("");
    const [row] = await db.select().from(schema.students).where(eq(schema.students.email, "free@example.com")).limit(1);
    expect(row!.ownerId).toBe(0);
  });

  test("đăng ký xong đăng nhập được bằng mật khẩu vừa đặt", async () => {
    const db = makeDb();
    await addCourse(db);
    await Actions.registerStudent.handler(fakeCtx(db), { courseId: 18, name: "Nguyễn Văn A", email: "em@example.com", password: "matkhau123" });
    const login = await Actions.loginStudentWithPassword.handler(fakeCtx(db), { email: "em@example.com", password: "matkhau123" });
    expect(login.sessionToken.length).toBeGreaterThanOrEqual(20);
    expect(login.student.name).toBe("Nguyễn Văn A");
  });
});
