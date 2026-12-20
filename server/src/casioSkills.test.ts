import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { join } from "node:path";
import * as schema from "./schema";
import { Actions } from "./actions";
import {
  DEFAULT_CASIO_FREE_MEMBER_CODES,
  DEFAULT_CASIO_PLUS_CODES,
  DEFAULT_CASIO_SKILL_SEEDS,
  DEFAULT_CASIO_STOREFRONT_CODES,
  ensureCasioSkillsMigration,
  ensureCasioSkillsSchema,
  evaluateCasioSkillAccess,
  extractCasioPreviewStepTex,
  inferCasioChapterNumber,
  inferCasioGradeFromMeta,
  parseCasioKeys,
  parseCasioSkillCodes,
  serializeCasioSkillCodes,
} from "./casioSkillsService";
import { createMigratedTestDb } from "./testDb";
import type { Ctx } from "./standalone/shim";

function fakeCtx(db: ReturnType<typeof createMigratedTestDb>["db"], isOwner = true): Ctx {
  return {
    db: (() => db) as unknown as Ctx["db"],
    viewer: isOwner ? { isOwner: true } : undefined,
    blobs: {
      getUrl: async (key: string) => `/blobs/${key}`,
    },
    invalidateQueries: () => {},
  } as unknown as Ctx;
}

async function createBasicTeacher(db: ReturnType<typeof createMigratedTestDb>["db"], email = "gv1@example.com") {
  const [teacher] = await db
    .insert(schema.teachers)
    .values({
      name: "GV Cơ Bản",
      email,
      status: "approved",
    })
    .returning();
  const token = `teacher-token-${Math.random().toString(36).slice(2)}-${Date.now()}000000`;
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await db.insert(schema.teacherSessions).values({
    teacherId: teacher!.id,
    tokenHash,
    expiresAt: new Date(Date.now() + 86_400_000),
  });
  return { teacher: teacher!, token };
}

describe("casioSkills (migration 0072, RBAC & bulk assignment)", () => {
  test("migration 0072 idempotent trên DB sản xuất đã có cột & seed đủ 7 bài nền SGK (tách rõ 2 bài Thống kê)", async () => {
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false });
    const drizzleDir = join(import.meta.dir, "..", "..", "drizzle");

    // Giả lập bảng __drizzle_migrations của production chưa ghi hash 0072 nhưng bảng/cột đã có sẵn
    sqlite.exec("CREATE TABLE IF NOT EXISTS __drizzle_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, hash TEXT NOT NULL, created_at NUMERIC)");

    ensureCasioSkillsMigration(sqlite as unknown as Parameters<typeof ensureCasioSkillsMigration>[0], drizzleDir);
    const countAfterFirst = (sqlite.query("SELECT COUNT(*) AS cnt FROM casio_skills").get() as { cnt: number }).cnt;
    expect(countAfterFirst).toBe(DEFAULT_CASIO_SKILL_SEEDS.length);
    expect(countAfterFirst).toBe(7);

    // Chạy lại lần 2 phải hoàn toàn an toàn (idempotent, không seed trùng, không lỗi duplicate column)
    ensureCasioSkillsMigration(sqlite as unknown as Parameters<typeof ensureCasioSkillsMigration>[0], drizzleDir);
    const countAfterSecond = (sqlite.query("SELECT COUNT(*) AS cnt FROM casio_skills").get() as { cnt: number }).cnt;
    expect(countAfterSecond).toBe(7);

    const migrationCount = (sqlite.query("SELECT COUNT(*) AS cnt FROM __drizzle_migrations").get() as { cnt: number }).cnt;
    expect(migrationCount).toBe(3); // 0072 origin + 0073 KNTT hợp nhất + 0074 phân quyền 3 tầng

    // Vai owner để đọc đủ steps/tip của seed (khách bị che bài tầng free_member từ migration 0074)
    const storefront = await Actions.listCasioSkills.handler(fakeCtx(db, true), { storefrontOnly: true });
    expect(storefront.skills.length).toBe(7);

    const codes = storefront.skills.map((s) => s.code);
    expect(codes).toContain("tk-trung-binh-phuong-sai");
    expect(codes).toContain("tk-tu-phan-vi-mot-ghep-nhom");

    const statsAvg = storefront.skills.find((s) => s.code === "tk-trung-binh-phuong-sai")!;
    expect(statsAvg.steps580Tex).toContain("SHIFT");
    expect(statsAvg.tipTex).toContain("\\sigma_x");

    const statsQuartile = storefront.skills.find((s) => s.code === "tk-tu-phan-vi-mot-ghep-nhom")!;
    expect(statsQuartile.tipTex).toContain("Q_k");
    expect(statsQuartile.tipTex).toContain("MENU 6");
  });

  test("RBAC nghiêm ngặt: chỉ Admin (Owner) được đưa bài lên Mặt tiền hoặc sửa/xóa bài Mặt tiền", async () => {
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false });
    ensureCasioSkillsMigration(sqlite as unknown as Parameters<typeof ensureCasioSkillsMigration>[0], join(import.meta.dir, "..", "..", "drizzle"));

    const { token: gv1Token } = await createBasicTeacher(db, "gv-casio-1@example.com");
    const { token: gv2Token } = await createBasicTeacher(db, "gv-casio-2@example.com");

    // 1. GV cơ bản cố bật showOnStorefront = true -> bị chặn tuyệt đối
    await expect(
      Actions.saveCasioSkill.handler(fakeCtx(db, false), {
        teacherToken: gv1Token,
        topic: "Chuyên đề riêng",
        badge: "CALC",
        title: "Bài mẫu GV muốn đưa ra Mặt tiền",
        promptTex: "Tính $2+3$.",
        steps580Tex: "Bấm 2 + 3 =",
        steps880Tex: "Bấm 2 + 3 EXE",
        keys580: ["2", "add", "3", "equals"],
        keys880: ["2", "add", "3", "equals"],
        expectedTex: "$5$",
        tipTex: "",
        showOnStorefront: true,
      }),
    ).rejects.toThrow("Chỉ chủ sở hữu (Admin)");

    // 2. GV cơ bản tạo bài nội bộ (showOnStorefront = false) -> thành công
    const created = await Actions.saveCasioSkill.handler(fakeCtx(db, false), {
      teacherToken: gv1Token,
      code: "gv1-tinh-nhanh-gioi-han",
      topic: "Giải tích 11",
      badge: "CALC",
      title: "Bấm giới hạn bằng CALC",
      promptTex: "Tính $\\lim_{x\\to 1} \\frac{x^2-1}{x-1}$.",
      steps580Tex: "Nhập biểu thức rồi CALC $x = 1.000001$.",
      steps880Tex: "Nhập biểu thức rồi CALC $x = 1.000001$.",
      keys580: ["fraction"],
      keys880: ["fraction"],
      expectedTex: "$2$",
      tipTex: "Thử cả $1 + 10^{-6}$ và $1 - 10^{-6}$.",
      showOnStorefront: false,
    });
    expect(created.code).toBe("gv1-tinh-nhanh-gioi-han");

    // 3. GV2 KHÔNG được sửa hay xóa bài của GV1
    await expect(
      Actions.saveCasioSkill.handler(fakeCtx(db, false), {
        id: created.id,
        teacherToken: gv2Token,
        topic: "Sửa lén",
        badge: "",
        title: "Bị sửa lén",
        promptTex: "x",
        steps580Tex: "",
        steps880Tex: "",
        keys580: [],
        keys880: [],
        expectedTex: "",
        tipTex: "",
      }),
    ).rejects.toThrow("chính mình tạo");

    await expect(
      Actions.deleteCasioSkill.handler(fakeCtx(db, false), { id: created.id, teacherToken: gv2Token }),
    ).rejects.toThrow("chính mình tạo");

    // 4. GV1 KHÔNG được sửa hay xóa bài đang hiện trên Mặt tiền
    const storefrontList = await Actions.listCasioSkills.handler(fakeCtx(db, false), { storefrontOnly: true });
    const firstStorefront = storefrontList.skills[0]!;
    await expect(
      Actions.deleteCasioSkill.handler(fakeCtx(db, false), { id: firstStorefront.id, teacherToken: gv1Token }),
    ).rejects.toThrow("Mặt tiền");

    // 5. Owner có toàn quyền đưa bài của GV1 lên Mặt tiền & đổi thứ tự
    await Actions.saveCasioSkill.handler(fakeCtx(db, true), {
      id: created.id,
      topic: "Giải tích 11",
      badge: "CALC",
      title: "Bấm giới hạn bằng CALC (Đã duyệt)",
      promptTex: "Tính $\\lim_{x\\to 1} \\frac{x^2-1}{x-1}$.",
      steps580Tex: "CALC $1 + 10^{-6}$",
      steps880Tex: "CALC $1 + 10^{-6}$",
      keys580: ["fraction"],
      keys880: ["fraction"],
      expectedTex: "$2$",
      tipTex: "",
      showOnStorefront: true,
      sortOrder: 8,
    });
    const afterOwner = await Actions.listCasioSkills.handler(fakeCtx(db, true), { storefrontOnly: true });
    expect(afterOwner.skills.length).toBe(8);
    expect(afterOwner.skills.some((s) => s.code === "gv1-tinh-nhanh-gioi-han")).toBe(true);

    // Khi bài đã lên Mặt tiền, ngay cả GV1 tạo ra nó cũng không tự xóa được nữa
    await expect(
      Actions.deleteCasioSkill.handler(fakeCtx(db, false), { id: created.id, teacherToken: gv1Token }),
    ).rejects.toThrow("Mặt tiền");

    // Owner xóa được bình thường
    await Actions.deleteCasioSkill.handler(fakeCtx(db, true), { id: created.id });
    const afterDelete = await Actions.listCasioSkills.handler(fakeCtx(db, true), { storefrontOnly: true });
    expect(afterDelete.skills.length).toBe(7);
  });

  test("gán và gỡ nhóm bấm máy hàng loạt (ids & filter) + đọc lại trong listQuestionBank & linkedQuestionCount", async () => {
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false });
    ensureCasioSkillsMigration(sqlite as unknown as Parameters<typeof ensureCasioSkillsMigration>[0], join(import.meta.dir, "..", "..", "drizzle"));

    const ownerCtx = fakeCtx(db, true);
    await Actions.saveBankLesson.handler(ownerCtx, {
      grade: "Lớp 11",
      chapter: "Chương III: Thống kê",
      title: "Bài 8: Mẫu số liệu ghép nhóm",
    });

    const q1 = await Actions.saveBankQuestion.handler(ownerCtx, {
      grade: "Lớp 11",
      lesson: "Bài 8: Mẫu số liệu ghép nhóm",
      questionType: "short_answer",
      level: 2,
      promptTex: "Tính số trung bình của bảng tần số ghép nhóm sau.",
      options: [],
      answerTex: "28",
      explanationTex: "Dùng giá trị đại diện và bấm MENU 6.",
      tags: "thong-ke",
      casioSkillCodes: ["tk-trung-binh-phuong-sai"],
    });
    const q2 = await Actions.saveBankQuestion.handler(ownerCtx, {
      grade: "Lớp 11",
      lesson: "Bài 8: Mẫu số liệu ghép nhóm",
      questionType: "short_answer",
      level: 2,
      promptTex: "Tính tứ phân vị thứ ba $Q_3$ của bảng tần số ghép nhóm sau.",
      options: [],
      answerTex: "35",
      explanationTex: "Áp dụng công thức nội suy SGK.",
      tags: "thong-ke",
    });

    // Gán hàng loạt theo ids cho cả q1 và q2
    const bulkAssign = await Actions.bulkUpdateBankQuestions.handler(ownerCtx, {
      action: "assign_casio_skills",
      casioSkillCodes: ["tk-tu-phan-vi-mot-ghep-nhom"],
      ids: [q1.id, q2.id],
    });
    expect(bulkAssign.changed).toBe(2);
    expect(bulkAssign.skipped).toBe(0);

    // Gán lại lần nữa cùng mã -> changed = 0, skipped = 2 (không ghi trùng)
    const bulkAssignDup = await Actions.bulkUpdateBankQuestions.handler(ownerCtx, {
      action: "assign_casio_skills",
      casioSkillCodes: ["tk-tu-phan-vi-mot-ghep-nhom"],
      ids: [q1.id, q2.id],
    });
    expect(bulkAssignDup.changed).toBe(0);
    expect(bulkAssignDup.skipped).toBe(2);

    // Kiểm tra listQuestionBank trả đúng mảng casioSkillCodes
    const bank = await Actions.listQuestionBank.handler(ownerCtx, {
      search: "",
      grade: "Lớp 11",
      limit: 30,
      offset: 0,
      sortBy: "newest",
    });
    const r1 = bank.questions.find((q) => q.id === q1.id)!;
    const r2 = bank.questions.find((q) => q.id === q2.id)!;
    expect(r1.casioSkillCodes).toEqual(["tk-trung-binh-phuong-sai", "tk-tu-phan-vi-mot-ghep-nhom"]);
    expect(r2.casioSkillCodes).toEqual(["tk-tu-phan-vi-mot-ghep-nhom"]);

    // Kiểm tra linkedQuestionCount trong listCasioSkills
    const skills = await Actions.listCasioSkills.handler(ownerCtx, {});
    expect(skills.skills.find((s) => s.code === "tk-tu-phan-vi-mot-ghep-nhom")?.linkedQuestionCount).toBe(2);
    expect(skills.skills.find((s) => s.code === "tk-trung-binh-phuong-sai")?.linkedQuestionCount).toBe(1);

    // Gỡ nhóm theo filter (tất cả câu Lớp 11)
    const bulkRemove = await Actions.bulkUpdateBankQuestions.handler(ownerCtx, {
      action: "remove_casio_skills",
      casioSkillCodes: ["tk-tu-phan-vi-mot-ghep-nhom"],
      filter: { grade: "Lớp 11" },
    });
    expect(bulkRemove.changed).toBe(2);

    const bankAfter = await Actions.listQuestionBank.handler(ownerCtx, {
      search: "",
      grade: "Lớp 11",
      limit: 30,
      offset: 0,
      sortBy: "newest",
    });
    expect(bankAfter.questions.find((q) => q.id === q1.id)?.casioSkillCodes).toEqual(["tk-trung-binh-phuong-sai"]);
    expect(bankAfter.questions.find((q) => q.id === q2.id)?.casioSkillCodes).toEqual([]);

    // Kiểm tra helper parse/serialize
    expect(parseCasioSkillCodes('["TK-A", "tk-a", "bad!!"]')).toEqual(["tk-a", "bad"]);
    expect(serializeCasioSkillCodes(["A_1", "a-1", "B 2"])).toBe('["a-1","b-2"]');
  });
});


describe("migration 0073 — casio_skills KNTT hợp nhất + trường bấm máy trên bank_questions", () => {
  test("DB dựng từ chuỗi migration có bảng casio_skills và đủ cột mới", async () => {
    const { sqlite, db } = createMigratedTestDb();
    const cols = (sqlite.query("PRAGMA table_info(bank_questions)").all() as { name: string }[]).map((c) => c.name);
    for (const col of ["has_casio_guide", "casio_skill_code", "storefront_featured", "certainty_level", "disclaimer_short", "disclaimer_tex", "external_code"]) {
      expect(cols).toContain(col);
    }
    const tables = (sqlite.query("SELECT name FROM sqlite_master WHERE type='table' AND name='casio_skills'").all() as { name: string }[]);
    expect(tables.length).toBe(1);

    // ensure chạy lại trên DB đã migrate phải êm (idempotent).
    ensureCasioSkillsSchema(db);
    ensureCasioSkillsSchema(db);

    const [skill] = await db.insert(schema.casioSkills).values({
      skillCode: "BM_KNTT_11_04",
      title: "Giới hạn hàm số bằng CALC",
      grade: 11,
      certaintyLevel: "heuristic_warning",
      disclaimerShort: "CALC chỉ dò xấp xỉ",
      disclaimerTex: "CALC tại $10^{-6}$ chỉ là dò xấp xỉ.",
      keys580Json: JSON.stringify(["menu", "1", "calc"]),
      keys880Json: JSON.stringify(["home", "1", "tools", "ok"]),
      videoUrl: "/casio-videos/BM_KNTT_11_04_gioi_han_ham_so_calc.mp4",
      storefrontFeatured: true,
      sortOrder: 9,
    }).returning({ id: schema.casioSkills.id });
    expect(skill?.id).toBeGreaterThan(0);

    const rows = await db.select().from(schema.casioSkills);
    expect(rows.filter((r) => r.skillCode.startsWith("BM_KNTT")).length).toBe(1);
    expect(rows.find((r) => r.skillCode === "BM_KNTT_11_04")?.certaintyLevel).toBe("heuristic_warning");
    expect(rows.find((r) => r.skillCode === "BM_KNTT_11_04")?.storefrontFeatured).toBe(true);
    expect(parseCasioKeys(rows.find((r) => r.skillCode === "BM_KNTT_11_04")?.keys880Json ?? "[]")).toEqual(["home", "1", "tools", "ok"]);
    expect(parseCasioKeys("không phải json")).toEqual([]);
  });
});

describe("hợp nhất trên DB production bản KNTT cũ (05df50a)", () => {
  test("ensure thêm cột origin + calculators_json, giữ 17 bài và đồng bộ gương", () => {
    const { sqlite } = createMigratedTestDb();
    // Giả lập production cũ: bảng chỉ có cột KNTT, 1 bài mẫu
    sqlite.exec("DROP TABLE casio_skills");
    sqlite.exec(`CREATE TABLE casio_skills (id integer PRIMARY KEY AUTOINCREMENT, skill_code text NOT NULL UNIQUE, slug text DEFAULT '' NOT NULL, title text NOT NULL, grade integer NOT NULL, chapter_title text DEFAULT '' NOT NULL, lesson_title text DEFAULT '' NOT NULL, showcase_model text DEFAULT '580' NOT NULL, certainty_level text DEFAULT 'exact' NOT NULL, disclaimer_short text DEFAULT '' NOT NULL, disclaimer_tex text DEFAULT '' NOT NULL, expected_tex text DEFAULT '' NOT NULL, keys580_json text DEFAULT '[]' NOT NULL, keys880_json text DEFAULT '[]' NOT NULL, steps580_tex text DEFAULT '' NOT NULL, steps880_tex text DEFAULT '' NOT NULL, tip_tex text DEFAULT '' NOT NULL, video_url text DEFAULT '' NOT NULL, drive_file_id text DEFAULT '' NOT NULL, drive_view_url text DEFAULT '' NOT NULL, duration_sec real DEFAULT 0 NOT NULL, sample_question_external_code text DEFAULT '' NOT NULL, sample_bank_question_id integer, is_active integer DEFAULT 1 NOT NULL, storefront_featured integer DEFAULT 0 NOT NULL, sort_order integer DEFAULT 0 NOT NULL, created_at integer NOT NULL, updated_at integer NOT NULL)`);
    sqlite.exec("INSERT INTO casio_skills (skill_code,title,grade,storefront_featured,keys580_json,steps580_tex,created_at,updated_at) VALUES ('BM_KNTT_10_01','Bài 1',10,1,'[]','MENU 1',1,1)");
    ensureCasioSkillsMigration(sqlite as unknown as Parameters<typeof ensureCasioSkillsMigration>[0]);
    ensureCasioSkillsMigration(sqlite as unknown as Parameters<typeof ensureCasioSkillsMigration>[0]);
    const cols = (sqlite.query("PRAGMA table_info(casio_skills)").all() as { name: string }[]).map((c) => c.name);
    for (const col of ["code","topic","badge","prompt_tex","show_on_storefront","calculators_json","anchor_question_id","video_id"]) expect(cols).toContain(col);
    const row = sqlite.query("SELECT code, show_on_storefront, keys_580_json, steps_580_tex FROM casio_skills WHERE skill_code='BM_KNTT_10_01'").get() as Record<string, unknown>;
    expect(row.code).toBe("BM_KNTT_10_01");
    expect(row.show_on_storefront).toBe(1);
    expect(row.keys_580_json).toBe('[]');
    expect(row.steps_580_tex).toBe("MENU 1");
  });
});


describe("đồng bộ Kho video & số đếm Mặt tiền (Casio song ánh 580/880 + video khóa học)", () => {
  test("listSolutionVideos trả đủ cặp video Casio V2 và video khóa học, khớp 100% với getSiteContent.stats.videoCount", async () => {
    const { db } = createMigratedTestDb({ foreignKeys: false });
    const ownerCtx = fakeCtx(db, true);

    // 1 khóa học đã xuất bản có 2 video bài giảng
    const [course] = await db.insert(schema.courses).values({
      title: "Toán 12 Thực chiến",
      grade: "Lớp 12",
      status: "published",
      ownerId: 0,
    }).returning();
    await db.insert(schema.lessons).values([
      { courseId: course!.id, title: "Bài 1: Cực trị", position: 1, videoUrl: "https://example.com/v1.mp4" },
      { courseId: course!.id, title: "Bài 2: Tích phân", position: 2, videoUrl: "https://example.com/v2.mp4" },
    ]);

    // 2 cặp bài bấm máy Casio song ánh (2 * 2 = 4 clip)
    await db.insert(schema.casioSkills).values([
      {
        code: "mat-cau-4-diem-v2",
        skillCode: "BM_V2_01",
        title: "Mặt cầu qua 4 điểm bằng Hệ 4 ẩn",
        topic: "Toán 12 · Oxyz",
        promptTex: "Viết phương trình mặt cầu qua 4 điểm.",
        calculatorsJson: JSON.stringify({
          fx580vnx: { videoUrl: "/casio-videos/mc_580.mp4", stepsTex: "MENU → 9 → 1 → 4", keys: ["menu", "9", "1", "4"] },
          fx880btg: { videoUrl: "/casio-videos/mc_880.mp4", stepsTex: "HOME → Equation → 4 ẩn", keys: ["menu", "9", "1", "4"] },
        }),
        showOnStorefront: 1,
        sortOrder: 1,
      },
      {
        code: "oxyz-cheo-nhau-v2",
        skillCode: "BM_V2_02",
        title: "Khoảng cách 2 đường chéo nhau Oxyz",
        topic: "Toán 12 · Oxyz",
        promptTex: "Tính khoảng cách 2 đường thẳng chéo nhau.",
        calculatorsJson: JSON.stringify({
          fx580vnx: { videoUrl: "/casio-videos/kc_580.mp4", stepsTex: "MENU → 5 → VctA", keys: ["menu", "5"] },
          fx880btg: { videoUrl: "/casio-videos/kc_880.mp4", stepsTex: "HOME → Vector", keys: ["menu", "5"] },
        }),
        showOnStorefront: 1,
        sortOrder: 2,
      },
    ]);

    const lib = await Actions.listSolutionVideos.handler(ownerCtx, {});
    expect(lib.courseLessonVideos.length).toBe(2);
    expect(lib.casioVideos.length).toBe(2);
    expect(lib.casioClipCount).toBe(4);
    expect(lib.totalVideoCount).toBe(6);

    const site = await Actions.getSiteContent.handler(ownerCtx, {});
    expect(site.stats.videoCount).toBe(lib.totalVideoCount);
  });
});

describe("phân quyền Casio 3 tầng (storefront | free_member | plus) & mở thử 1 bài/ngày", () => {
  test("evaluateCasioSkillAccess kiểm soát đúng ma trận vai trò × tầng quyền", () => {
    // Guest
    expect(evaluateCasioSkillAccess({ accessTier: "storefront", code: "BM_KNTT_10_01", viewerRole: "guest", enforcePlusLock: true })).toEqual({
      locked: false,
      lockReason: null,
      unlockedToday: false,
    });
    expect(evaluateCasioSkillAccess({ accessTier: "free_member", code: "BM_KNTT_10_02", viewerRole: "guest", enforcePlusLock: true })).toEqual({
      locked: true,
      lockReason: "login_required",
      unlockedToday: false,
    });
    expect(evaluateCasioSkillAccess({ accessTier: "plus", code: "BM_SHORT_12_18", viewerRole: "guest", enforcePlusLock: true })).toEqual({
      locked: true,
      lockReason: "plus_required",
      unlockedToday: false,
    });

    // Student Free
    expect(evaluateCasioSkillAccess({ accessTier: "free_member", code: "BM_KNTT_10_02", viewerRole: "student_free", enforcePlusLock: true }).locked).toBe(false);
    expect(evaluateCasioSkillAccess({ accessTier: "plus", code: "BM_SHORT_12_18", viewerRole: "student_free", enforcePlusLock: true })).toEqual({
      locked: true,
      lockReason: "plus_required",
      unlockedToday: false,
    });
    expect(
      evaluateCasioSkillAccess({
        accessTier: "plus",
        code: "BM_SHORT_12_18",
        viewerRole: "student_free",
        enforcePlusLock: true,
        unlockedCodesToday: new Set(["BM_SHORT_12_18"]),
      }),
    ).toEqual({
      locked: false,
      lockReason: null,
      unlockedToday: true,
    });
    expect(evaluateCasioSkillAccess({ accessTier: "plus", code: "BM_SHORT_12_18", viewerRole: "student_free", enforcePlusLock: false }).locked).toBe(false);

    // Student Plus, Teacher, Owner -> mở toàn bộ
    for (const viewerRole of ["student_plus", "teacher", "owner"] as const) {
      expect(evaluateCasioSkillAccess({ accessTier: "plus", code: "BM_SHORT_12_18", viewerRole, enforcePlusLock: true }).locked).toBe(false);
    }
  });

  test("extractCasioPreviewStepTex chỉ trích dòng định hướng bước 1, infer grade/chapter chuẩn", () => {
    const preview = extractCasioPreviewStepTex("Bước 1: Chuyển sang Radian (SHIFT → MENU → 2 → 2). Bước 2: Nhập hàm vào Table.");
    expect(preview).toContain("Bước 1");
    expect(preview).not.toContain("Bước 2");

    expect(inferCasioGradeFromMeta({ code: "BM_KNTT_11_04" })).toBe(11);
    expect(inferCasioGradeFromMeta({ code: "BM_SHORT_12_23" })).toBe(12);
    expect(inferCasioChapterNumber({ chapterTitle: "Chương III. Thống kê ghép nhóm" })).toBe(3);
    expect(inferCasioChapterNumber({ topic: "Toán 12 · Chương 5 · Oxyz" })).toBe(5);
  });

  test("migration 0074 phân bổ đúng 6 storefront / 11 free_member / 6 plus và không ghi đè lần chạy sau", () => {
    expect(DEFAULT_CASIO_STOREFRONT_CODES.length).toBe(6);
    expect(DEFAULT_CASIO_FREE_MEMBER_CODES.length).toBe(11);
    expect(DEFAULT_CASIO_PLUS_CODES.length).toBe(6);

    const { sqlite } = createMigratedTestDb();
    sqlite.exec("DROP TABLE casio_skills");
    sqlite.exec(`CREATE TABLE casio_skills (id integer PRIMARY KEY AUTOINCREMENT, skill_code text NOT NULL UNIQUE, slug text DEFAULT '' NOT NULL, title text NOT NULL, grade integer NOT NULL, chapter_title text DEFAULT '' NOT NULL, lesson_title text DEFAULT '' NOT NULL, showcase_model text DEFAULT '580' NOT NULL, certainty_level text DEFAULT 'exact' NOT NULL, disclaimer_short text DEFAULT '' NOT NULL, disclaimer_tex text DEFAULT '' NOT NULL, expected_tex text DEFAULT '' NOT NULL, keys580_json text DEFAULT '[]' NOT NULL, keys880_json text DEFAULT '[]' NOT NULL, steps580_tex text DEFAULT '' NOT NULL, steps880_tex text DEFAULT '' NOT NULL, tip_tex text DEFAULT '' NOT NULL, video_url text DEFAULT '' NOT NULL, drive_file_id text DEFAULT '' NOT NULL, drive_view_url text DEFAULT '' NOT NULL, duration_sec real DEFAULT 0 NOT NULL, sample_question_external_code text DEFAULT '' NOT NULL, sample_bank_question_id integer, is_active integer DEFAULT 1 NOT NULL, storefront_featured integer DEFAULT 0 NOT NULL, sort_order integer DEFAULT 0 NOT NULL, created_at integer NOT NULL, updated_at integer NOT NULL)`);
    sqlite.exec("INSERT INTO casio_skills (skill_code,title,grade,created_at,updated_at) VALUES ('BM_KNTT_10_01','S1',10,1,1),('BM_KNTT_10_02','F1',10,1,1),('BM_SHORT_12_18','P1',12,1,1)");

    ensureCasioSkillsMigration(sqlite as unknown as Parameters<typeof ensureCasioSkillsMigration>[0]);
    const rows = sqlite.query("SELECT skill_code, access_tier, show_on_storefront FROM casio_skills ORDER BY id").all() as Array<{
      skill_code: string;
      access_tier: string;
      show_on_storefront: number;
    }>;
    expect(rows).toEqual([
      { skill_code: "BM_KNTT_10_01", access_tier: "storefront", show_on_storefront: 1 },
      { skill_code: "BM_KNTT_10_02", access_tier: "free_member", show_on_storefront: 0 },
      { skill_code: "BM_SHORT_12_18", access_tier: "plus", show_on_storefront: 0 },
    ]);

    // Admin đổi BM_SHORT_12_18 sang storefront -> chạy lại migration KHÔNG được ghi đè
    sqlite.exec("UPDATE casio_skills SET access_tier = 'storefront', show_on_storefront = 1 WHERE skill_code = 'BM_SHORT_12_18'");
    ensureCasioSkillsMigration(sqlite as unknown as Parameters<typeof ensureCasioSkillsMigration>[0]);
    const after = sqlite.query("SELECT access_tier FROM casio_skills WHERE skill_code = 'BM_SHORT_12_18'").get() as { access_tier: string };
    expect(after.access_tier).toBe("storefront");
  });

  test("listCasioSkills che kín dữ liệu khóa với Khách & unlockCasioSkillForToday mở đúng 1 bài Plus/ngày", async () => {
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false });
    // DB test mặc định commerce_mode=review (mọi HS thành Plus miễn phí) -> chuyển live để kiểm hạn mức Free thật
    sqlite.exec("UPDATE site_compliance_settings SET commerce_mode = 'live', enable_student_plus_sales = 1 WHERE id = 1");
    const ownerCtx = fakeCtx(db, true);
    const guestCtx = fakeCtx(db, false);

    await db.insert(schema.casioSkills).values([
      {
        code: "BM_KNTT_10_01",
        skillCode: "BM_KNTT_10_01",
        title: "Bài mặt tiền",
        topic: "Toán 10",
        grade: 10,
        accessTier: "storefront",
        showOnStorefront: 1,
        promptTex: "Đề 1",
        steps580Tex: "MENU → 9 → 1",
        expectedTex: "$x = 1$",
        calculatorsJson: JSON.stringify({ fx580vnx: { videoUrl: "/v/1.mp4", stepsTex: "MENU → 9 → 1", keys: ["menu", "9"] } }),
      },
      {
        code: "BM_SHORT_12_18",
        skillCode: "BM_SHORT_12_18",
        title: "Tuyệt kỹ Plus 1",
        topic: "Toán 12",
        grade: 12,
        accessTier: "plus",
        showOnStorefront: 0,
        promptTex: "Đề Plus 1",
        steps580Tex: "Bước 1: Đưa về hàm f(x). Bước 2: Bấm SHIFT SOLVE.",
        expectedTex: "$x = 2$",
        tipTex: "Mẹo bí mật",
        calculatorsJson: JSON.stringify({ fx580vnx: { videoUrl: "/v/plus1.mp4", stepsTex: "Bước 1: Đưa về hàm f(x). Bước 2: Bấm SHIFT SOLVE.", keys: ["menu", "1"] } }),
      },
      {
        code: "BM_SHORT_12_19",
        skillCode: "BM_SHORT_12_19",
        title: "Tuyệt kỹ Plus 2",
        topic: "Toán 12",
        grade: 12,
        accessTier: "plus",
        showOnStorefront: 0,
        promptTex: "Đề Plus 2",
        steps580Tex: "Bước 1: Chọn điểm mồi.",
        expectedTex: "$x = 3$",
        calculatorsJson: JSON.stringify({ fx580vnx: { videoUrl: "/v/plus2.mp4", stepsTex: "Bước 1: Chọn điểm mồi.", keys: ["menu", "8"] } }),
      },
    ]);

    // Guest xem listCasioSkills -> bài Plus phải bị che sạch video/steps/keys/expected/tip
    const guestList = await Actions.listCasioSkills.handler(guestCtx, {});
    const p1Guest = guestList.skills.find((s) => s.code === "BM_SHORT_12_18")!;
    expect(p1Guest.locked).toBe(true);
    expect(p1Guest.lockReason).toBe("plus_required");
    expect(p1Guest.videoUrl).toBeNull();
    expect(p1Guest.calculatorsJson).toBe("{}");
    expect(p1Guest.steps580Tex).toBe("");
    expect(p1Guest.expectedTex).toBe("");
    expect(p1Guest.keys580).toEqual([]);
    expect(p1Guest.previewStepTex).toContain("Bước 1");

    // Tạo học sinh Free có accessCode
    const [st] = await db
      .insert(schema.students)
      .values({
        name: "HS Free Test",
        grade: "Lớp 12",
        accessCodeHash: createHash("sha256").update("HSFREE01").digest("hex"),
      })
      .returning();
    expect(st?.id).toBeGreaterThan(0);

    // Mở thử bài Plus 1 -> thành công (còn 0 lượt)
    const u1 = await Actions.unlockCasioSkillForToday.handler(guestCtx, {
      accessCode: "HSFREE01",
      code: "BM_SHORT_12_18",
    });
    expect(u1.unlocked).toBe(true);
    expect(u1.remaining).toBe(0);

    // Kiểm tra listCasioSkills sau khi mở thử -> bài Plus 1 mở khóa đầy đủ, bài Plus 2 vẫn khóa
    const stList = await Actions.listCasioSkills.handler(guestCtx, { accessCode: "HSFREE01" });
    const p1After = stList.skills.find((s) => s.code === "BM_SHORT_12_18")!;
    const p2After = stList.skills.find((s) => s.code === "BM_SHORT_12_19")!;
    expect(p1After.locked).toBe(false);
    expect(p1After.unlockedToday).toBe(true);
    expect(p1After.expectedTex).toBe("$x = 2$");
    expect(p2After.locked).toBe(true);

    // Mở thử bài Plus 2 trong cùng ngày -> bị chặn NEED_PLUS_UPGRADE
    let errMsg = "";
    try {
      await Actions.unlockCasioSkillForToday.handler(guestCtx, {
        accessCode: "HSFREE01",
        code: "BM_SHORT_12_19",
      });
    } catch (err) {
      errMsg = err instanceof Error ? err.message : String(err);
    }
    expect(errMsg).toContain("NEED_PLUS_UPGRADE");

    // Owner đổi tầng quyền 1 chạm
    const changed = await Actions.setCasioSkillAccessTier.handler(ownerCtx, {
      id: p2After.id,
      accessTier: "storefront",
    });
    expect(changed.accessTier).toBe("storefront");
    expect(changed.showOnStorefront).toBe(true);
  });
});
