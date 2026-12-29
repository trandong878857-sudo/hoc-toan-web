// ==============================================================================
// Đợt 5.1 — Bộ Test Hậu Kiểm Thực Chứng (B1, B2, B3, B5, B6, B7-resolver & A5)
// ==============================================================================
import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import * as schema from "./schema";
import { Actions, normalizeSolutionVideoKind } from "./actions";
import { createMigratedTestDb } from "./testDb";
import type { Ctx } from "./standalone/shim";
import { computeEffectiveOrderStatus, ensureV34SchemaAndHygiene } from "./sepayV34Extensions";
import { getSiteComplianceConfig } from "./complianceService";
import {
  ensureCommercialShowroomSchema,
  resolveBankQuestionSolutionVideos,
  signSolutionVideoStreamUrl,
  verifySolutionVideoStreamSignature,
} from "./commercialShowroomService";
import {
  canonicalExamTypeGroup,
  inferCanonicalExamTerm,
  resolveVideoMapForBankQuestionIds,
} from "./uxExperienceRound2Service";
import { join } from "node:path";
import { resolveExamGradeAndScope } from "./adaptive/precisionEngine";

function makeCtxForTest(
  db: ReturnType<typeof createMigratedTestDb>["db"],
  opts: { isOwner?: boolean } = {},
): Ctx {
  return {
    db: (() => db) as unknown as Ctx["db"],
    viewer: opts.isOwner ? { isOwner: true } : undefined,
    invalidateQueries: () => {},
    blobs: {
      put: async () => ({ key: "k", url: "/media/k" }),
      getUrl: async (key: string) => `/media/${key}`,
      delete: async () => {},
    },
  } as unknown as Ctx;
}

function sha256Hex(raw: string): string {
  return createHash("sha256").update(raw, "utf8").digest("hex");
}

describe("Đợt 5.1 — Hậu kiểm lõi Server & Dữ liệu", () => {
  test("B1 + B2 + B5: ensureV34SchemaAndHygiene tách khối try/catch độc lập, không nuốt hygiene khi thiếu lesson_id, giữ sổ cái orders (UPDATE expired), chuẩn hóa kind & H-SCA", () => {
    const sqlite = new Database(":memory:");
    const now = Date.now();
    // Dựng DB tối giản KHÔNG có cột bank_questions.lesson_id (tái hiện đúng lỗi gãy dây chuyền trên prod)
    sqlite.exec(`
      CREATE TABLE bank_questions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        grade TEXT NOT NULL DEFAULT 'Lớp 12',
        lesson TEXT NOT NULL DEFAULT 'Bài 1',
        prompt_tex TEXT NOT NULL DEFAULT ''
      );
      CREATE TABLE solution_videos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        kind TEXT NOT NULL,
        track TEXT NOT NULL DEFAULT '',
        bank_lesson_id INTEGER,
        bank_question_id INTEGER,
        visibility TEXT NOT NULL DEFAULT 'public'
      );
      CREATE TABLE orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_code TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL,
        claimed_paid_at INTEGER,
        expires_at INTEGER
      );
      CREATE TABLE library_exams (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        exam_type TEXT NOT NULL DEFAULT '',
        inferred_term TEXT NOT NULL DEFAULT ''
      );
      INSERT INTO solution_videos (id, title, kind, track, bank_lesson_id, bank_question_id)
      VALUES
        (1, 'Chữa câu hàm số', 'teacher_explanation', 'Toán 12', NULL, 10),
        (2, 'Bài giảng đạo hàm', 'teacher_explanation', 'KNTT 11', 5, NULL);
      INSERT INTO orders (id, order_code, status, claimed_paid_at, expires_at)
      VALUES
        (100, 'HTEXP100', 'pending', NULL, ${now - 60_000}),
        (101, 'HTFRESH101', 'pending', NULL, ${now + 600_000}),
        (102, 'HTPAID102', 'paid', ${now - 120_000}, ${now - 60_000});
      INSERT INTO library_exams (id, title, exam_type, inferred_term)
      VALUES
        (200, 'Đề đánh giá năng lực chuyên biệt Toán H-SCA 2027 số 01', 'ĐGNL chuyên biệt (H-SCA)', 'VACT'),
        (201, 'Đề thi thử ĐGNL ĐHQG TP.HCM V-ACT Đợt 1', 'Đánh giá năng lực (V-ACT)', 'VACT');
    `);
    const db = drizzle(sqlite, { schema });

    ensureV34SchemaAndHygiene(db);

    const vids = sqlite
      .query(`SELECT id, kind FROM solution_videos ORDER BY id ASC`)
      .all() as Array<{ id: number; kind: string }>;
    expect(vids).toEqual([
      { id: 1, kind: "solution" },
      { id: 2, kind: "lesson" },
    ]);

    // Đợt 5.2 (B1): Giữ nguyên cột status ('pending'/'paid') khớp CHECK constraint & 21 triggers,
    // đánh dấu quá hạn qua cột không phá hủy `expired_at` và tính effectiveStatus = 'expired'.
    const orders = sqlite
      .query(`SELECT id, status, claimed_paid_at, expires_at, expired_at FROM orders ORDER BY id ASC`)
      .all() as Array<{
        id: number;
        status: string;
        claimed_paid_at: number | null;
        expires_at: number | null;
        expired_at: number | null;
      }>;
    expect(orders.map((o) => o.status)).toEqual(["pending", "pending", "paid"]);
    expect(orders[0]?.expired_at).toBeGreaterThan(0);
    expect(orders[1]?.expired_at).toBeNull();
    expect(orders[2]?.expired_at).toBeNull();
    expect(
      orders.map((o) => ({
        id: o.id,
        effectiveStatus: computeEffectiveOrderStatus({
          status: o.status,
          expiredAt: o.expired_at,
          expiresAt: o.expires_at,
          claimedPaidAt: o.claimed_paid_at,
        }),
      })),
    ).toEqual([
      { id: 100, effectiveStatus: "expired" },
      { id: 101, effectiveStatus: "pending" },
      { id: 102, effectiveStatus: "paid" },
    ]);

    // B5: Đề H-SCA bị gán nhầm inferred_term = 'VACT' được sửa về 'HSCA'; đề V-ACT giữ nguyên 'VACT'
    const exams = sqlite
      .query(`SELECT id, inferred_term FROM library_exams ORDER BY id ASC`)
      .all() as Array<{ id: number; inferred_term: string }>;
    expect(exams).toEqual([
      { id: 200, inferred_term: "HSCA" },
      { id: 201, inferred_term: "VACT" },
    ]);
  });

  test("B1: getStudentMissions vượt qua fixture solution_videos.kind = 'teacher_explanation' không nổ 500 Zod", async () => {
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
    const now = Date.now();
    const reg = await Actions.registerStudent.handler(makeCtxForTest(db), {
      name: "Học sinh Missions",
      email: "missions-dot51@example.com",
      password: "Password123!",
      grade: "12",
      province: "TP. Hồ Chí Minh",
      schoolName: "THPT Nguyễn Thượng Hiền",
    });
    const stuRow = sqlite
      .query(`SELECT id FROM students WHERE email = 'missions-dot51@example.com'`)
      .get() as { id: number };

    // Chèn trực tiếp bản ghi solution_videos có kind = 'teacher_explanation' (bỏ qua hygiene)
    sqlite.exec(`
      INSERT INTO solution_videos (id, owner_id, title, kind, track, visibility, summary, question_tex, video_url, created_at, updated_at)
      VALUES (9001, 0, 'Video giải chi tiết câu 45', 'teacher_explanation', 'Toán 12', 'public', '', '', '/casio-videos/demo.mp4', ${now}, ${now});
      INSERT INTO student_video_progress (student_id, video_id, watch_count, last_watched_at, created_at)
      VALUES (${stuRow.id}, 9001, 2, ${now}, ${now});
    `);

    const missionsRaw = await Actions.getStudentMissions.handler(makeCtxForTest(db), {
      sessionToken: reg.sessionToken,
    });
    const parsed = Actions.getStudentMissions.response.parse(missionsRaw);
    expect(parsed.videoProgress.length).toBe(1);
    expect(parsed.videoProgress[0]?.kind).toBe("solution");
    expect(normalizeSolutionVideoKind("teacher_explanation", "SGK 12", 12, null)).toBe("lesson");
    expect(normalizeSolutionVideoKind("teacher_explanation", "V-ACT 2027", null, 55)).toBe("vact");
  });

  test("B6: getSiteComplianceConfig tự đồng bộ commerce_mode = 'review' vào SQLite khi production_live còn thiếu pháp lý", () => {
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
    const now = Date.now();
    // Khởi tạo bảng rồi cố tình ép DB về commerce_mode = 'live' dù pháp lý còn chữ giữ chỗ
    getSiteComplianceConfig(db);
    sqlite.exec(`
      UPDATE site_compliance_settings
         SET commerce_mode = 'live',
             tax_code = 'Đang cập nhật',
             updated_at = ${now}
       WHERE id = 1;
    `);

    const cfg = getSiteComplianceConfig(db);
    expect(cfg.commerceMode).toBe("review");

    const persisted = sqlite
      .query(`SELECT commerce_mode FROM site_compliance_settings WHERE id = 1`)
      .get() as { commerce_mode: string };
    expect(persisted.commerce_mode).toBe("review");
  });

  test("B3: listQuestionBank & saveBankQuestion hỗ trợ đủ 4 mức visibility (public/public_free/enrolled/private), tách riêng bộ đếm summary và lọc tierCode dài 52 ký tự", async () => {
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
    const now = Date.now();
    const longTier52 = "G11|ALL_MODES|THPT_85PLUS|L5_DINH_CAO_95|CORE_A_52CH";
    expect(longTier52.length).toBe(52);

    sqlite.exec(`
      INSERT INTO bank_lessons (id, owner_id, grade, chapter, title, created_at, updated_at)
      VALUES (1, 0, 'Lớp 11', 'Chương I', 'Bài 1: Hàm số lượng giác', ${now}, ${now});
      INSERT INTO bank_questions (id, owner_id, grade, lesson, question_type, level, prompt_tex, options_json, answer_tex, explanation_tex, tags, status, visibility, audit_count, created_at, updated_at)
      VALUES
        (11, 0, 'Lớp 11', 'Bài 1: Hàm số lượng giác', 'short_answer', 2, 'Câu công khai 1', '[]', '1', 'Giải 1', '', 'approved', 'public', 2, ${now}, ${now}),
        (12, 0, 'Lớp 11', 'Bài 1: Hàm số lượng giác', 'short_answer', 2, 'Câu công khai miễn phí', '[]', '2', 'Giải 2', '', 'approved', 'public_free', 2, ${now}, ${now}),
        (13, 0, 'Lớp 11', 'Bài 1: Hàm số lượng giác', 'short_answer', 3, 'Câu học viên khóa học', '[]', '3', 'Giải 3', '', 'approved', 'enrolled', 2, ${now}, ${now}),
        (14, 0, 'Lớp 11', 'Bài 1: Hàm số lượng giác', 'short_answer', 3, 'Câu riêng tư nội bộ', '[]', '4', 'Giải 4', '', 'approved', 'private', 2, ${now}, ${now});
    `);

    // Gắn tier_code dài 52 ký tự thông qua saveBankQuestion (không bị chặn max(40))
    const ownerCtx = makeCtxForTest(db, { isOwner: true });
    const saveReq = Actions.saveBankQuestion.request.parse({
      id: 13,
      grade: "Lớp 11",
      lesson: "Bài 1: Hàm số lượng giác",
      questionType: "short_answer",
      level: 3,
      promptTex: "Câu học viên khóa học đã gắn tầng dài",
      options: [],
      answerTex: "3",
      explanationTex: "Giải 3",
      tags: "",
      status: "approved",
      visibility: "enrolled",
      tierCode: longTier52,
    });
    await Actions.saveBankQuestion.handler(ownerCtx, saveReq);

    // Owner đọc toàn bộ: không 500 safeParse và tách bạch public / enrolled / private
    const allReq = Actions.listQuestionBank.request.parse({ limit: 30, offset: 0 });
    const allRes = Actions.listQuestionBank.response.parse(
      await Actions.listQuestionBank.handler(ownerCtx, allReq),
    );
    expect(allRes.questions.length).toBe(4);
    expect(allRes.summary.publicCount).toBe(2); // public (1) + public_free (1), KHÔNG gộp enrolled!
    expect(allRes.summary.publicFreeCount).toBe(1);
    expect(allRes.summary.enrolledCount).toBe(1);
    expect(allRes.summary.privateCount).toBe(1);

    // Lọc đúng mã tier dài 52 ký tự (không bị 400 max(40)) + lọc visibility = 'enrolled'
    const filteredReq = Actions.listQuestionBank.request.parse({
      tierCode: longTier52,
      visibility: "enrolled",
      limit: 30,
      offset: 0,
    });
    const filteredRes = Actions.listQuestionBank.response.parse(
      await Actions.listQuestionBank.handler(ownerCtx, filteredReq),
    );
    expect(filteredRes.questionTotal).toBe(1);
    expect(filteredRes.questions[0]?.id).toBe(13);
    expect(filteredRes.questions[0]?.visibility).toBe("enrolled");
    expect(filteredRes.questions[0]?.tierCode).toBe(longTier52);

    // Giáo viên ngoài: chỉ thấy public + public_free của kho chung, KHÔNG thấy enrolled / private
    const tok = "tok_gv_dot51_visibility_check_001";
    const [gv] = await db
      .insert(schema.teachers)
      .values({
        name: "GV Kiểm Thử",
        email: "gv-dot51@example.com",
        passwordHash: "hash",
        status: "approved",
      })
      .returning({ id: schema.teachers.id });
    await db.insert(schema.teacherSessions).values({
      teacherId: gv!.id,
      tokenHash: sha256Hex(tok),
      expiresAt: new Date(now + 86_400_000),
    });
    const gvRes = Actions.listQuestionBank.response.parse(
      await Actions.listQuestionBank.handler(makeCtxForTest(db), {
        ...Actions.listQuestionBank.request.parse({ limit: 30, offset: 0 }),
        teacherToken: tok,
      }),
    );
    expect(gvRes.questions.map((q) => q.id).sort((a, b) => a - b)).toEqual([11, 12]);
  });

  test("B7-resolver: Chặn ký URL khi thiếu secret env và khóa chặt video visibility='private' theo Owner/GV sở hữu/Enrolled/FreePreview", () => {
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
    ensureCommercialShowroomSchema(db);
    const now = Date.now();

    const prevStream = process.env.MEDIA_STREAM_SECRET;
    const prevSign = process.env.MEDIA_SIGN_SECRET;
    const prevSepay = process.env.SEPAY_WEBHOOK_SECRET;
    delete process.env.MEDIA_STREAM_SECRET;
    delete process.env.MEDIA_SIGN_SECRET;
    delete process.env.SEPAY_WEBHOOK_SECRET;

    try {
      // Không có secret từ env -> fail-closed (không có chuỗi secret cứng dự phòng!)
      expect(() => signSolutionVideoStreamUrl({ videoId: 1, viewerTag: "guest" })).toThrow(
        "MEDIA_STREAM_SECRET",
      );
      expect(
        verifySolutionVideoStreamSignature({
          videoId: 1,
          exp: Math.floor(now / 1000) + 600,
          viewerTag: "guest",
          sig: "deadbeef",
        }),
      ).toBe(false);

      process.env.MEDIA_STREAM_SECRET = "dot51-env-secret-key-at-least-32-chars!";

      // Tạo 1 khóa học (course 500), 1 bài (lesson 500), 2 câu hỏi:
      // - câu 501 gắn video PUBLIC (id 601)
      // - câu 502 gắn video PRIVATE thuộc teacher 7 (id 602) & nằm trong khóa 500
      sqlite.exec(`
        INSERT INTO courses (id, owner_id, title, grade, status, created_at, updated_at)
        VALUES (500, 0, 'Khóa Luyện Đề Riêng', 'Lớp 12', 'published', ${now}, ${now});
        INSERT INTO lessons (id, course_id, title, position, created_at)
        VALUES (500, 500, 'Bài 1', 1, ${now});
        INSERT INTO bank_questions (id, owner_id, grade, lesson, question_type, level, prompt_tex, options_json, answer_tex, explanation_tex, tags, status, visibility, created_at, updated_at)
        VALUES
          (501, 0, 'Lớp 12', 'Bài 1', 'short_answer', 2, 'Câu public', '[]', '1', 'Giải', '', 'approved', 'public', ${now}, ${now}),
          (502, 7, 'Lớp 12', 'Bài 1', 'short_answer', 3, 'Câu private', '[]', '2', 'Giải', '', 'approved', 'enrolled', ${now}, ${now});
        INSERT INTO lesson_bank_items (lesson_id, bank_question_id, content_tier, position, created_at)
        VALUES (500, 502, 'basic', 1, ${now});
        INSERT INTO solution_videos (id, owner_id, title, kind, track, bank_question_id, visibility, video_url, created_at, updated_at)
        VALUES
          (601, 0, 'Video Công Khai', 'solution', 'Toán 12', 501, 'public', '/casio-videos/pub.mp4', ${now}, ${now}),
          (602, 7, 'Video Riêng Tư GV7', 'solution', 'Toán 12', 502, 'private', '/casio-videos/priv.mp4', ${now}, ${now});
        INSERT INTO students (id, name, email, access_code_hash, created_at)
        VALUES
          (701, 'HS Đã Mua', 'enrolled@example.com', '${sha256Hex("CODE701")}', ${now}),
          (702, 'HS Chưa Mua', 'outsider@example.com', '${sha256Hex("CODE702")}', ${now});
        INSERT INTO course_enrollments (student_id, course_id, enrolled_tier, created_at)
        VALUES (701, 500, 'basic', ${now});
      `);

      // 1) Khách vãng lai: chỉ thấy video public 501, KHÔNG thấy video private 502
      const guestMap = resolveBankQuestionSolutionVideos(db, [501, 502], "guest");
      expect(guestMap.has(501)).toBe(true);
      expect(guestMap.has(502)).toBe(false);
      expect(resolveVideoMapForBankQuestionIds(db, [501, 502]).has(502)).toBe(false);

      // 2) Học sinh chưa mua (702) & Giáo viên khác (teacherId=8): bị chặn 502
      expect(resolveBankQuestionSolutionVideos(db, [502], "s702", { studentId: 702 }).has(502)).toBe(false);
      expect(resolveBankQuestionSolutionVideos(db, [502], "t8", { teacherId: 8 }).has(502)).toBe(false);
      expect(resolveVideoMapForBankQuestionIds(db, [502], { teacherId: 8 }).has(502)).toBe(false);

      // 3) GV sở hữu (teacherId=7), Owner, Học sinh đã enrolled (701), và câu is_free_preview -> ĐƯỢC phép
      expect(resolveBankQuestionSolutionVideos(db, [502], "t7", { teacherId: 7 }).has(502)).toBe(true);
      expect(resolveVideoMapForBankQuestionIds(db, [502], { teacherId: 7 }).has(502)).toBe(true);
      expect(resolveBankQuestionSolutionVideos(db, [502], "owner", { isOwner: true }).has(502)).toBe(true);
      expect(resolveBankQuestionSolutionVideos(db, [502], "s701", { studentId: 701 }).has(502)).toBe(true);
      expect(
        resolveBankQuestionSolutionVideos(db, [502], "preview", {
          freePreviewBankQuestionIds: [502],
        }).has(502),
      ).toBe(true);
    } finally {
      if (prevStream === undefined) delete process.env.MEDIA_STREAM_SECRET;
      else process.env.MEDIA_STREAM_SECRET = prevStream;
      if (prevSign === undefined) delete process.env.MEDIA_SIGN_SECRET;
      else process.env.MEDIA_SIGN_SECRET = prevSign;
      if (prevSepay === undefined) delete process.env.SEPAY_WEBHOOK_SECRET;
      else process.env.SEPAY_WEBHOOK_SECRET = prevSepay;
    }
  });

  test("B5: canonicalExamTypeGroup ưu tiên tuyệt đối exam_type DB & phân tách tuyệt đối H-SCA khỏi V-ACT", async () => {
    const clientTaxPath = join(import.meta.dir, "..", "..", "client", "src", "examTypeTaxonomy.ts");
    const clientTax = (await import(clientTaxPath)) as {
      canonicalExamTypeGroup: (title: string, examType: string) => string;
    };
    const clientCanonicalExamTypeGroup = clientTax.canonicalExamTypeGroup;

    // Ưu tiên exam_type DB chuẩn, không để chữ trong tiêu đề lật ngược loại kỳ thi
    expect(canonicalExamTypeGroup("Đề kiểm tra học kỳ 1 thử sức", "Thi thử Tốt nghiệp THPT")).toBe("THPT");
    expect(clientCanonicalExamTypeGroup("Đề kiểm tra học kỳ 1 thử sức", "Thi thử Tốt nghiệp THPT")).toBe("THPT");
    expect(canonicalExamTypeGroup("Đề kiểm tra CK2 Toán 11", "Cuối học kỳ II")).toBe("HK2");
    expect(clientCanonicalExamTypeGroup("Đề kiểm tra CK2 Toán 11", "Cuối học kỳ II")).toBe("HK2");

    // H-SCA không bao giờ rơi sang VACT ở cả taxonomy, inferCanonicalExamTerm và precisionEngine
    expect(canonicalExamTypeGroup("Đề ĐGNL chuyên biệt Toán H-SCA ĐHSP TP.HCM", "ĐGNL chuyên biệt (H-SCA)")).toBe("HSCA");
    expect(clientCanonicalExamTypeGroup("Đề ĐGNL chuyên biệt Toán H-SCA ĐHSP TP.HCM", "ĐGNL chuyên biệt (H-SCA)")).toBe("HSCA");
    expect(inferCanonicalExamTerm("Đề ĐGNL chuyên biệt H-SCA ĐHSP TP.HCM", "ĐGNL chuyên biệt (H-SCA)", "VACT")).toBe("HSCA");

    const scopeHsca = resolveExamGradeAndScope({
      title: "Đề Đánh giá năng lực chuyên biệt Toán H-SCA 2027 ĐHSP TP.HCM",
      examType: "ĐGNL chuyên biệt (H-SCA)",
      inferredTerm: "VACT",
    });
    expect(scopeHsca.term).toBe("HSCA");
    expect(scopeHsca.isVact).toBe(false);
  });

  test("A5: Phòng học 0 video / 0 câu hỏi trả masteryPct = 0 và lessonCompleted = false (không báo '✓ Đạt 100%')", async () => {
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
    const now = Date.now();
    sqlite.exec(`
      INSERT INTO courses (id, owner_id, title, grade, status, created_at, updated_at)
      VALUES (888, 0, 'Khóa Trống Kiểm Thử A5', 'Lớp 12', 'published', ${now}, ${now});
    `);
    const room = await Actions.getLessonStudyRoom.handler(makeCtxForTest(db, { isOwner: true }), {
      courseId: 888,
      tier: "sgk",
    });
    expect(room.locked).toBe(false);
    expect(room.step4Summary.masteryPct).toBe(0);
    expect(room.step4Summary.lessonCompleted).toBe(false);
  });
});
