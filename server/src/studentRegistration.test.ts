// Test tự đăng ký tài khoản học sinh để mua khóa (registerStudent).
// Chạy: bun test server/src/studentRegistration.test.ts
import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import * as schema from "./schema";
import { Actions } from "./actions";
import { createMigratedTestDb } from "./testDb";
import type { Ctx } from "./standalone/shim";

function makeDb() {
  return createMigratedTestDb({ foreignKeys: false }).db;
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

  test("đăng ký Bước 1 lưu ngay grade, province, schoolName và commitmentCompleted = false", async () => {
    const db = makeDb();
    const result = await Actions.registerStudent.handler(fakeCtx(db), {
      name: "Trần Thị B",
      email: "hs11@example.com",
      password: "matkhau123",
      grade: "11",
      province: "Tây Ninh",
      schoolName: "THPT Chuyên Hoàng Lê Kha",
    });
    expect(result.student.grade).toBe("11");
    expect(result.student.province).toBe("Tây Ninh");
    expect(result.student.schoolName).toBe("THPT Chuyên Hoàng Lê Kha");
    const [row] = await db.select().from(schema.students).where(eq(schema.students.email, "hs11@example.com")).limit(1);
    expect(row).toBeDefined();
    expect(row!.grade).toBe("11");
    expect(row!.province).toBe("Tây Ninh");
    expect(row!.schoolName).toBe("THPT Chuyên Hoàng Lê Kha");
    expect(row!.commitmentCompleted).toBe(false);
  });
});
