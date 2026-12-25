// Test đối chiếu điều khoản v2 giai đoạn 1 (13/12/2026): duyệt tin bắt
// nguồn, khách không nhận khối ẩn, GV thường bị chặn action lớp/bán
// hàng, GV tự đăng ký + xác thực email, bỏ quản trị tạo, stats owner0 + H-SCA.
// Chạy: bun test server/src/phase1Terms.test.ts
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { eq } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as schema from "./schema";
import { Actions, getLastTestOtpForEmail } from "./actions";
import type { Ctx } from "./standalone/shim";

function makeDb() {
  const sqlite = new Database(":memory:");
  const dir = join(import.meta.dir, "..", "..", "drizzle");
  for (const name of readdirSync(dir).filter((item) => item.endsWith(".sql")).sort()) {
    sqlite.exec(readFileSync(join(dir, name), "utf8"));
  }
  sqlite.exec("UPDATE system_identity SET db_role = 'legacy_fixture_test' WHERE id = 1;");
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
async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
const TEACHER_TOKEN = "teacher-token-test-phase1-1234567890";
async function seedTeacher(db: TestDb) {
  await db.insert(schema.teachers).values({ id: 7, name: "GV TEST", email: "gv-test@example.com", status: "approved" });
  await db.insert(schema.teacherSessions).values({ teacherId: 7, tokenHash: await sha256Hex(TEACHER_TOKEN), expiresAt: new Date(Date.now() + 86400000) });
}

describe("mặt tiền động — tin và khối ẩn", () => {
  test("duyệt tin thiếu nguồn/link nguồn bị chặn; đủ nguồn thì qua", async () => {
    const db = makeDb();
    await expect(Actions.saveSiteNews.handler(fakeCtx(db, true), {
      title: "Tin TEST", body: "Nội dung TEST", source: "", sourceUrl: "", status: "approved",
    })).rejects.toThrow(/nguồn/);
    await expect(Actions.saveSiteNews.handler(fakeCtx(db, true), {
      title: "Tin TEST", body: "Nội dung TEST", source: "Bộ GD&ĐT", sourceUrl: "khong-phai-link", status: "approved",
    })).rejects.toThrow(/http/);
    const ok = await Actions.saveSiteNews.handler(fakeCtx(db, true), {
      title: "Tin TEST", body: "Nội dung TEST", source: "Bộ GD&ĐT", sourceUrl: "https://example.com/tin", status: "approved",
    });
    expect(ok.id).toBeGreaterThan(0);
    const guest = await Actions.getSiteContent.handler(fakeCtx(db), {});
    expect(guest.news.map((item) => item.title)).toContain("Tin TEST");
  });

  test("khách không nhận giá trị khối ẩn/key lạ; owner nhận đủ; stats chỉ owner0 + H-SCA", async () => {
    const db = makeDb();
    await db.insert(schema.siteContent).values([
      { key: "introInfo", value: "GIÁ TRỊ ẨN TEST", visible: false },
      { key: "contactEmail", value: "lienhe@hocgihocdi.online", visible: true },
      { key: "teacherAvatar:7", value: "{\"kind\":\"preset\"}", visible: false },
    ]);
    await db.insert(schema.courses).values([
      { id: 1, title: "Khóa owner TEST", grade: "Lớp 12", status: "published", ownerId: 0, priceVnd: 100000 },
      { id: 2, title: "Khóa GV legacy TEST", grade: "Lớp 12", status: "published", ownerId: 7, priceVnd: 100000 },
    ]);
    await db.insert(schema.libraryExams).values({ id: 10, title: "Đề H-SCA TEST", examType: "H-SCA chuyên biệt", school: "", province: "", schoolYear: "2026-2027", status: "published", visibility: "public" });
    const guest = await Actions.getSiteContent.handler(fakeCtx(db), {});
    expect(guest.blocks.find((block) => block.key === "introInfo")?.value).toBe("");
    expect(guest.blocks.some((block) => block.key.startsWith("teacherAvatar:"))).toBe(false);
    expect(guest.blocks.find((block) => block.key === "contactEmail")?.value).toBe("lienhe@hocgihocdi.online");
    expect(guest.stats.courseCount).toBe(1);
    expect(guest.stats.hscaExamCount).toBe(1);
    const owner = await Actions.getSiteContent.handler(fakeCtx(db, true), {});
    expect(owner.blocks.find((block) => block.key === "introInfo")?.value).toBe("GIÁ TRỊ ẨN TEST");
  });

  test("saveSiteBlock whitelist khối mặt tiền + validate email liên hệ", async () => {
    const db = makeDb();
    await expect(Actions.saveSiteBlock.handler(fakeCtx(db, true), { key: "keyLa", value: "x", visible: true })).rejects.toThrow(/khối mặt tiền/);
    await expect(Actions.saveSiteBlock.handler(fakeCtx(db, true), { key: "contactEmail", value: "", visible: true })).rejects.toThrow(/Email liên hệ/);
    await expect(Actions.saveSiteBlock.handler(fakeCtx(db, true), { key: "contactEmail", value: "khong-phai-email", visible: true })).rejects.toThrow(/Email liên hệ/);
    const saved = await Actions.saveSiteBlock.handler(fakeCtx(db, true), { key: "feature1Title", value: "Tiêu đề TEST", visible: false });
    expect(saved.block.visible).toBe(false);
    const guest2 = await Actions.getSiteContent.handler(fakeCtx(db), {});
    expect(guest2.blocks.find((block) => block.key === "feature1Title")?.value).toBe("");
    expect(guest2.blocks.some((block) => block.key === "howSection")).toBe(true);
  });
});

describe("GV thường bị chặn lớp/bán hàng; khóa GV không bán được", () => {
  test("listStudentInsights/listOrders/getBankSettings chặn GV thường", async () => {
    const db = makeDb();
    await seedTeacher(db);
    await expect(Actions.listStudentInsights.handler(fakeCtx(db), { teacherToken: TEACHER_TOKEN })).rejects.toThrow();
    await expect(Actions.listOrders.handler(fakeCtx(db), { teacherToken: TEACHER_TOKEN })).rejects.toThrow();
    await expect(Actions.getBankSettings.handler(fakeCtx(db), { teacherToken: TEACHER_TOKEN })).rejects.toThrow();
  });

  test("placeOrder khóa GV legacy bị chặn", async () => {
    const db = makeDb();
    await seedTeacher(db);
    await db.insert(schema.courses).values({ id: 2, title: "Khóa GV legacy TEST", grade: "Lớp 12", status: "published", ownerId: 7, priceVnd: 100000 });
    await expect(Actions.placeOrder.handler(fakeCtx(db), {
      courseId: 2, learnerName: "HS TEST", learnerEmail: "hs-test@example.com",
    })).rejects.toThrow();
  });
});

describe("GV tự đăng ký + xác thực email; bỏ quản trị tạo", () => {
  test("createTeacher bị bỏ kể cả với admin", async () => {
    const db = makeDb();
    await expect(Actions.createTeacher.handler(fakeCtx(db, true), {
      name: "GV Mới TEST", email: "gv-moi@example.com", phone: "", subject: "Toán", school: "THPT ABC",
    })).rejects.toThrow(/tự đăng ký/);
    await expect(Actions.createTeacher.handler(fakeCtx(db), {
      name: "GV Lậu TEST", email: "gv-lau@example.com", phone: "", subject: "", school: "",
    })).rejects.toThrow();
    expect(await db.select().from(schema.teachers)).toHaveLength(0);
  });

  test("registerTeacher tạo pending + mã 6 số; chưa xác thực chưa vào được; nhập mã thì approved", async () => {
    process.env.SMTP_TEST_MODE = "1";
    const db = makeDb();
    const registered = await Actions.registerTeacher.handler(fakeCtx(db), {
      name: "GV Tự Đăng Ký TEST", email: "gv-tu-dang-ky@example.com", password: "matkhau123", phone: "", subject: "Toán", school: "THPT ABC",
    });
    expect(registered.teacherId).toBeGreaterThan(0);
    const [row] = await db.select().from(schema.teachers).where(eq(schema.teachers.id, registered.teacherId));
    expect(row?.status).toBe("pending");
    // Trùng email bị chặn.
    await expect(Actions.registerTeacher.handler(fakeCtx(db), {
      name: "GV Trùng TEST", email: "GV-TU-DANG-KY@example.com", password: "matkhau456", phone: "", subject: "", school: "",
    })).rejects.toThrow(/đã đăng ký/);
    // Mật khẩu đúng nhưng chưa xác thực email: chưa đăng nhập được.
    await expect(Actions.loginTeacherWithPassword.handler(fakeCtx(db), {
      email: "gv-tu-dang-ky@example.com", password: "matkhau123",
    })).rejects.toThrow(/chưa xác thực email/);
    // Mã sai bị tính lượt thử; mã đúng kích hoạt + mở phiên.
    const [codeRow] = await db.select().from(schema.teacherLoginCodes).where(eq(schema.teacherLoginCodes.teacherId, registered.teacherId));
    expect(codeRow?.codePlain).toBe("");
    const sentOtp1 = getLastTestOtpForEmail("gv-tu-dang-ky@example.com")!;
    expect(sentOtp1).toMatch(/^\d{6}$/);
    const wrongCode = sentOtp1 === "000000" ? "111111" : "000000";
    await expect(Actions.verifyTeacherLoginCode.handler(fakeCtx(db), {
      email: "gv-tu-dang-ky@example.com", code: wrongCode,
    })).rejects.toThrow(/chưa đúng/);
    const verified = await Actions.verifyTeacherLoginCode.handler(fakeCtx(db), {
      email: "gv-tu-dang-ky@example.com", code: sentOtp1,
    });
    expect(verified.teacher.status).toBe("approved");
    expect(verified.sessionToken.length).toBeGreaterThanOrEqual(20);
    const [after] = await db.select().from(schema.teachers).where(eq(schema.teachers.id, registered.teacherId));
    expect(after?.status).toBe("approved");
    // Đã xác thực: đăng nhập mật khẩu + dùng dịch vụ cơ bản (workspace rỗng, không lớp mẫu).
    const loggedIn = await Actions.loginTeacherWithPassword.handler(fakeCtx(db), {
      email: "gv-tu-dang-ky@example.com", password: "matkhau123",
    });
    const workspace = await Actions.getWorkspace.handler(fakeCtx(db), { teacherToken: loggedIn.sessionToken });
    expect(workspace.teacher?.email).toBe("gv-tu-dang-ky@example.com");
    expect(workspace.courses).toHaveLength(0);
    expect(workspace.pendingOrders).toBe(0);
    // Vẫn không bán khóa/mở lớp: tạo khóa mới + mã lớp + lớp học đều bị chặn.
    await expect(Actions.saveCourse.handler(fakeCtx(db), {
      title: "Khóa GV TEST", grade: "Lớp 12", description: "", priceVnd: 0, status: "draft", teacherToken: loggedIn.sessionToken,
    } as never)).rejects.toThrow(/không tạo khóa/);
    await expect(Actions.ensureClassCode.handler(fakeCtx(db), {
      courseId: 1, teacherToken: loggedIn.sessionToken,
    })).rejects.toThrow();
    await expect(Actions.listClassMembers.handler(fakeCtx(db), {
      courseId: 1, teacherToken: loggedIn.sessionToken,
    })).rejects.toThrow();
  });

  test("admin khóa GV: phiên bị thu hồi, đăng nhập lại bị chặn; mở lại thì vào được", async () => {
    process.env.SMTP_TEST_MODE = "1";
    const db = makeDb();
    const registered = await Actions.registerTeacher.handler(fakeCtx(db), {
      name: "GV Bị Khóa TEST", email: "gv-bi-khoa@example.com", password: "matkhau123", phone: "", subject: "", school: "",
    });
    const sentOtp2 = getLastTestOtpForEmail("gv-bi-khoa@example.com")!;
    const verified = await Actions.verifyTeacherLoginCode.handler(fakeCtx(db), {
      email: "gv-bi-khoa@example.com", code: sentOtp2,
    });
    await db.insert(schema.libraryExams).values({ id: 99, title: "Đề nháp GV TEST", examType: "GK1", school: "", province: "", schoolYear: "2026-2027", status: "draft", ownerId: registered.teacherId });
    const beforeLock = await Actions.listExamLibrary.handler(fakeCtx(db), { teacherToken: verified.sessionToken });
    expect(beforeLock.canManage).toBe(true);
    expect(beforeLock.exams.map((e) => e.id)).toContain(99);
    await Actions.setTeacherStatus.handler(fakeCtx(db, true), { teacherId: registered.teacherId, action: "suspend", reason: "" });
    // Token cũ không dùng được ở workspace/thư viện nữa.
    await expect(Actions.getWorkspace.handler(fakeCtx(db), { teacherToken: verified.sessionToken })).rejects.toThrow();
    const library = await Actions.listExamLibrary.handler(fakeCtx(db), { teacherToken: verified.sessionToken });
    expect(library.canManage).toBe(false);
    expect(library.exams.map((e) => e.id)).not.toContain(99);
    await expect(Actions.loginTeacherWithPassword.handler(fakeCtx(db), {
      email: "gv-bi-khoa@example.com", password: "matkhau123",
    })).rejects.toThrow(/đã bị khóa/);
    await expect(Actions.requestTeacherLoginCode.handler(fakeCtx(db), {
      email: "gv-bi-khoa@example.com",
    })).rejects.toThrow(/đã bị khóa/);
    // GV thường không tự mở khóa được.
    await expect(Actions.setTeacherStatus.handler(fakeCtx(db), {
      teacherId: registered.teacherId, action: "reopen", reason: "",
    })).rejects.toThrow();
    await Actions.setTeacherStatus.handler(fakeCtx(db, true), { teacherId: registered.teacherId, action: "reopen", reason: "" });
    const relogin = await Actions.loginTeacherWithPassword.handler(fakeCtx(db), {
      email: "gv-bi-khoa@example.com", password: "matkhau123",
    });
    expect(relogin.teacher.status).toBe("approved");
  });

  test("chống spam: quá nhiều đăng ký chưa xác thực trong 1 giờ bị chặn", async () => {
    process.env.SMTP_TEST_MODE = "1";
    const db = makeDb();
    for (let i = 0; i < 30; i++) {
      await db.insert(schema.teachers).values({ name: `GV Spam ${i}`, email: `spam-${i}@example.com`, status: "pending" });
    }
    await expect(Actions.registerTeacher.handler(fakeCtx(db), {
      name: "GV Thật TEST", email: "gv-that@example.com", password: "matkhau123", phone: "", subject: "", school: "",
    })).rejects.toThrow(/quá nhiều đăng ký/);
  });

  test("đổi email hồ sơ phải xác thực lại; email owner bị chặn", async () => {
    process.env.SMTP_TEST_MODE = "1";
    process.env.OWNER_EMAIL = "owner-test@example.com";
    try {
      const db = makeDb();
      await seedTeacher(db);
      await expect(Actions.updateTeacherProfile.handler(fakeCtx(db), {
        name: "GV TEST", email: "owner-test@example.com", phone: "", subject: "", school: "", teacherToken: TEACHER_TOKEN,
      })).rejects.toThrow(/chủ sở hữu/);
      await Actions.updateTeacherProfile.handler(fakeCtx(db), {
        name: "GV TEST", email: "gv-email-moi@example.com", phone: "", subject: "", school: "", teacherToken: TEACHER_TOKEN,
      });
      const [row] = await db.select().from(schema.teachers).where(eq(schema.teachers.id, 7));
      expect(row?.status).toBe("pending");
      expect(row?.email).toBe("gv-email-moi@example.com");
      // Phiên cũ bị thu hồi.
      await expect(Actions.getWorkspace.handler(fakeCtx(db), { teacherToken: TEACHER_TOKEN })).rejects.toThrow();
      // Mã gửi về email mới xác thực lại được.
      const codes = await db.select().from(schema.teacherLoginCodes).where(eq(schema.teacherLoginCodes.teacherId, 7));
      expect(codes).toHaveLength(1);
      expect(codes[0]!.codePlain).toBe("");
      const sentOtp3 = getLastTestOtpForEmail("gv-email-moi@example.com")!;
      const verified = await Actions.verifyTeacherLoginCode.handler(fakeCtx(db), {
        email: "gv-email-moi@example.com", code: sentOtp3,
      });
      expect(verified.teacher.status).toBe("approved");
    } finally {
      delete process.env.OWNER_EMAIL;
    }
  });
});
