import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import {
  ensureCommercialShowroomSchema,
  getPublicShowroomCatalog,
  getShowroomInstantPreview,
  syncLivingGraduation2627Exams,
} from "./commercialShowroomService";
import {
  checkAndOpenDeepQuestionQuota,
  ensureStudentPlusSchema,
  getStudentPlusStatus,
  resolveStudentEntitlements,
  studentHasEnrolledCourseAiAccess,
  updateStudentPlusSettings,
} from "./studentPlusService";

function makeDb() {
  const sqlite = new Database(":memory:");
  sqlite.exec(`
    CREATE TABLE courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, grade TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '', price_vnd INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'draft', owner_id INTEGER NOT NULL DEFAULT 0,
      class_code TEXT, auto_approve INTEGER NOT NULL DEFAULT 0,
      package_tier TEXT NOT NULL DEFAULT 'class_full', features_json TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE course_enrollments (
      id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL, course_id INTEGER NOT NULL,
      activation_code_id INTEGER, created_at INTEGER NOT NULL DEFAULT 0,
      basic_enrolled_at INTEGER, enrolled_tier TEXT NOT NULL DEFAULT 'advanced'
    );
    CREATE TABLE students (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL DEFAULT '', email TEXT,
      access_code_hash TEXT, owner_id INTEGER NOT NULL DEFAULT 0,
      grade TEXT NOT NULL DEFAULT '', learning_mode TEXT NOT NULL DEFAULT 'exam_only',
      created_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE class_memberships (
      id INTEGER PRIMARY KEY AUTOINCREMENT, course_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending'
    );
    CREATE TABLE orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT, course_id INTEGER NOT NULL DEFAULT 0,
      learner_name TEXT NOT NULL DEFAULT '', learner_email TEXT NOT NULL DEFAULT '',
      amount_vnd INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'pending',
      order_code TEXT, created_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE exam_share_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT, exam_id INTEGER, library_exam_id INTEGER,
      token TEXT NOT NULL UNIQUE, enabled INTEGER NOT NULL DEFAULT 1,
      shuffle_questions INTEGER NOT NULL DEFAULT 1, shuffle_options INTEGER NOT NULL DEFAULT 1,
      monitor_tab_switch INTEGER NOT NULL DEFAULT 1, duration_minutes INTEGER,
      result_visibility TEXT NOT NULL DEFAULT 'immediate', show_answers INTEGER NOT NULL DEFAULT 1,
      hide_wrong_answers INTEGER NOT NULL DEFAULT 0, access_mode TEXT NOT NULL DEFAULT 'registered',
      formula_gate_mode TEXT NOT NULL DEFAULT 'off', is_self_service INTEGER NOT NULL DEFAULT 0,
      owner_id INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE library_exams (
      id INTEGER PRIMARY KEY, title TEXT NOT NULL, exam_type TEXT NOT NULL DEFAULT '',
      school TEXT NOT NULL DEFAULT '', province TEXT NOT NULL DEFAULT '',
      school_year TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'published',
      visibility TEXT NOT NULL DEFAULT 'private'
    );
  `);
  const db = drizzle(sqlite);
  ensureCommercialShowroomSchema(db);
  ensureStudentPlusSchema(db);
  return { sqlite, db };
}

describe("Showroom V3 — kho đề sống và Gia sư AI theo gói", () => {
  test("catalog đúng 4 thẻ, Vé 39k không bị kéo lên kệ đề, combo ĐGNL chỉ V-ACT+H-SCA", () => {
    const { sqlite, db } = makeDb();
    const cat = getPublicShowroomCatalog(db, { ownerPreview: false });
    expect(cat.examPacks.map((p) => p.targetSegment)).toEqual([
      "tn_7plus",
      "vact_20",
      "hsca_10_10",
      "sat_math",
    ]);
    expect(cat.examPacks.map((p) => p.priceVnd)).toEqual([199000, 299000, 249000, 399000]);
    expect(cat.tripwireCard?.priceVnd).toBe(39000);
    const tn = cat.examPacks[0]!;
    expect(tn.title).toContain("Kho Đề Thi Thử Tốt Nghiệp THPT 2026–2027");
    for (const bundle of cat.bundles) {
      const hasTn = bundle.items.some((item) => item.courseId === tn.id);
      if (bundle.slug === "combo-kep-dgnl-vact-hsca") {
        expect(hasTn).toBe(false);
        expect(bundle.items).toHaveLength(2);
        expect(bundle.subtitle).toContain("phía Nam");
      } else {
        expect(hasTn).toBe(true);
      }
    }
    const hidden = sqlite
      .query("SELECT status, storefront_shelf FROM courses WHERE target_segment='tn_85plus'")
      .get() as { status: string; storefront_shelf: string };
    expect(hidden).toEqual({ status: "draft", storefront_shelf: "none" });
  });

  test("sync chỉ DĐGVT, gỡ HSG, slot liền mạch, title sạch NFC, twin cùng slot, idempotent", () => {
    const { sqlite, db } = makeDb();
    sqlite.exec(`
      INSERT INTO library_exams (id,title,exam_type,school,province,school_year,status) VALUES
        (101,'DĐGVT 18 Mã 1209 KSCL Lần 1 THPT Lạng Giang 1 Bắc Ninh Năm 2026 2027','Thi thử tốt nghiệp THPT','THPT Lạng Giang số 1','Bắc Ninh','2026-2027','published'),
        (102,'DĐGVT 18 Mã 1209 KSCL Lần 1 THPT Lạng Giang 1 Bắc Ninh Năm 2026 2027 — Twin đổi số','Thi thử tốt nghiệp THPT','','','2026-2027','published'),
        (103,'HSG Toán 12 — Đề ôn thi tốt nghiệp nâng cao 01','Thi thử tốt nghiệp THPT','','','2026-2027','published'),
        (104,'DĐGVT nháp chưa xuất bản','GK1','','','2026-2027','draft'),
        (105,'Thi thử tốt nghiệp THPT năm cũ','Thi thử tốt nghiệp THPT','','','2025-2026','published');
    `);
    const first = syncLivingGraduation2627Exams(db);
    expect(first.matched).toBe(2);
    expect(first.linkedOriginal).toBe(1);
    expect(first.linkedTwin).toBe(1);
    const tnId = first.courseId!;
    expect(tnId).toBeGreaterThan(0);
    const items = sqlite
      .query(
        "SELECT slot_number, variant_role, library_exam_id, title_override FROM course_exam_items WHERE course_id=? ORDER BY slot_number, variant_role",
      )
      .all(tnId) as Array<Record<string, unknown>>;
    expect(items).toHaveLength(2);
    expect(String(items[0]!.title_override)).toBe(
      "Đề KSCL Lần 1 THPT Lạng Giang 1 Bắc Ninh — Năm học 2026–2027",
    );
    expect(String(items[0]!.title_override)).not.toContain("DĐGVT");
    expect(String(items[0]!.title_override)).not.toContain("(2026–2027)");
    expect(items.filter((i) => i.slot_number === 1).map((i) => i.variant_role).sort()).toEqual([
      "original",
      "twin",
    ]);
    expect(String(items[0]!.title_override)).toContain("2026–2027");
    const modes = sqlite
      .query("SELECT DISTINCT formula_gate_mode FROM exam_share_links WHERE required_course_id=?")
      .all(tnId) as Array<{ formula_gate_mode: string }>;
    expect(modes).toEqual([{ formula_gate_mode: "recommended" }]);

    const second = syncLivingGraduation2627Exams(db);
    expect(second.linkedOriginal + second.linkedTwin).toBe(0);
    expect(second.skippedExisting).toBe(2);
  });

  test("đề CK1/HK1 trường sở gắn nhầm tiền tố DĐGVT bị gỡ khỏi kho thi thử TN, không tự gắn lại", () => {
    const { sqlite, db } = makeDb();
    const tnId = (sqlite
      .query("SELECT id FROM courses WHERE target_segment='tn_7plus' AND storefront_shelf='exam_10_10' ORDER BY id LIMIT 1")
      .get() as { id: number }).id;
    sqlite.exec(`
      INSERT INTO library_exams (id,title,exam_type,school,province,school_year,status,visibility) VALUES
        (201,'DĐGVT 32 KSCL Lần 1 THPT Mẫu Năm 2026 2027','Thi thử tốt nghiệp THPT','THPT Mẫu','','2026-2027','published','private'),
        (202,'Giữa HK1 THPT Mẫu — Năm học 2026–2027','GK1','THPT Mẫu','','2026-2027','published','private'),
        (866,'DĐGVT — CK1 Toán 12 — Sở GD&ĐT TP. Hồ Chí Minh — 2026-2027 — Mã 2601 — Năm học 2026–2027','HK1','Sở GD&ĐT TP. Hồ Chí Minh','TP. Hồ Chí Minh','2026-2027','published','public'),
        (869,'DĐGVT — CK1 Toán 12 — Sở GD&ĐT Tây Ninh — 2026-2027 — Mã 204 — Năm học 2026–2027','HK1','Sở GD&ĐT Tây Ninh','Tây Ninh','2026-2027','published','public'),
        (870,'CK1 Toán 11 — THPT Tây Ninh — 2026-2027 — Mã 1103','HK1','THPT Tây Ninh','Tây Ninh','2026-2027','published','public');
      INSERT INTO exam_share_links (id,library_exam_id,token,enabled,access_mode,formula_gate_mode,owner_id,created_at)
        VALUES (901,202,'legacy-gk1',1,'registered','recommended',0,0),
               (902,866,'hk1-866',1,'registered','recommended',0,0),
               (903,869,'hk1-869',1,'registered','recommended',0,0);
      INSERT INTO course_exam_items
        (course_id,slot_number,variant_role,title_override,library_exam_id,share_link_id,duration_minutes,exam_flavor,is_free_preview,created_at,updated_at)
        VALUES (${tnId},1,'original','Giữa HK1 THPT Mẫu — Năm học 2026–2027',202,901,90,'tn_thpt',0,0,0),
               (${tnId},32,'original','DĐGVT — CK1 Toán 12 — Sở GD&ĐT TP. Hồ Chí Minh',866,902,90,'tn_thpt',0,0,0),
               (${tnId},33,'original','DĐGVT — CK1 Toán 12 — Sở GD&ĐT Tây Ninh',869,903,90,'tn_thpt',0,0,0);
    `);
    sqlite.exec(`
      CREATE TABLE bank_questions (id INTEGER PRIMARY KEY, tags TEXT NOT NULL DEFAULT '');
      CREATE TABLE library_exam_questions (id INTEGER PRIMARY KEY, exam_id INTEGER NOT NULL, bank_question_id INTEGER);
      INSERT INTO bank_questions (id,tags) VALUES
        (1,'Thư viện đề thi: DĐGVT — CK1 Toán 12 — Sở GD&ĐT TP. Hồ Chí Minh — 2026-2027 — Mã 2601'),
        (2,'Thư viện đề thi: DĐGVT — CK1 Toán 12 — Sở GD&ĐT Tây Ninh — 2026-2027 — Mã 204');
      INSERT INTO library_exam_questions (id,exam_id,bank_question_id) VALUES (1,866,1),(2,869,2);
    `);
    // exam_share_links trong fixture chưa có required_course_id; schema thật sẽ tự bổ sung.
    try { sqlite.exec(`UPDATE exam_share_links SET required_course_id=${tnId} WHERE id IN (901,902,903)`); } catch {}

    const first = syncLivingGraduation2627Exams(db);
    expect(first.matched).toBe(2); // DĐGVT thi thử TN + Giữa HK1 GK1 thuộc bộ gốc
    expect(first.removedNonDdgvt).toBe(2);
    const items = sqlite
      .query("SELECT slot_number, library_exam_id FROM course_exam_items WHERE course_id=? ORDER BY slot_number")
      .all(tnId) as Array<{ slot_number: number; library_exam_id: number }>;
    expect(items.map((i) => i.library_exam_id).sort()).toEqual([201, 202]);
    expect(items.map((i) => i.slot_number)).toEqual([1, 2]);
    const titles = sqlite
      .query("SELECT id,title,status,visibility FROM library_exams WHERE id IN (866,869,870) ORDER BY id")
      .all() as Array<{ id: number; title: string; status: string; visibility: string }>;
    expect(titles[0]!.title).toBe("CK1 Toán 12 — Sở GD&ĐT TP. Hồ Chí Minh — 2026-2027 — Mã 2601");
    expect(titles[1]!.title).toBe("CK1 Toán 12 — Sở GD&ĐT Tây Ninh — 2026-2027 — Mã 204");
    expect(titles.every((t) => t.status === "published" && t.visibility === "public")).toBe(true);
    const links = sqlite
      .query("SELECT id,enabled FROM exam_share_links WHERE id IN (902,903) ORDER BY id")
      .all() as Array<{ id: number; enabled: number }>;
    expect(links).toEqual([
      { id: 902, enabled: 0 },
      { id: 903, enabled: 0 },
    ]);

    const tags = sqlite.query("SELECT tags FROM bank_questions ORDER BY id").all() as Array<{ tags: string }>;
    expect(tags.map((r) => r.tags)).toEqual([
      "Thư viện đề thi: CK1 Toán 12 — Sở GD&ĐT TP. Hồ Chí Minh — 2026-2027 — Mã 2601",
      "Thư viện đề thi: CK1 Toán 12 — Sở GD&ĐT Tây Ninh — 2026-2027 — Mã 204",
    ]);

    const second = syncLivingGraduation2627Exams(db);
    expect(second.matched).toBe(2);
    expect(second.linkedOriginal + second.linkedTwin).toBe(0);
    expect(second.removedNonDdgvt).toBe(0);
  });

  test("gói đề lẻ/khóa năm/Vé còn hạn mở Gia sư AI; Vé hết hạn thì không", () => {
    const { sqlite, db } = makeDb();
    updateStudentPlusSettings(db, { billingEnabled: true, autoFreeForEnrolled: false });
    const now = Date.UTC(2026, 11, 23, 12, 0, 0);
    const courseId = (segment: string, shelf: string) =>
      (sqlite
        .query("SELECT id FROM courses WHERE target_segment=? AND storefront_shelf=? ORDER BY id LIMIT 1")
        .get(segment, shelf) as { id: number }).id;
    const examPackId = courseId("tn_7plus", "exam_10_10");
    const course2TierId = courseId("sgk_12", "sgk_sbt");
    const tripwireId = courseId("tn_7plus", "tripwire");
    sqlite.exec(`
      INSERT INTO students (id,name,email,access_code_hash,created_at) VALUES
        (1,'A','a@example.com','a',${now}),(2,'B','b@example.com','b',${now}),
        (3,'C','c@example.com','c',${now}),(4,'D','d@example.com','d',${now});
      INSERT INTO course_enrollments (student_id,course_id,created_at,basic_enrolled_at) VALUES
        (1,${examPackId},${now},${now}),
        (2,${course2TierId},${now},${now}),
        (3,${tripwireId},${now},${now}),
        (4,${tripwireId},${now - 8 * 86400000},${now - 8 * 86400000});
    `);

    for (const studentId of [1, 2, 3]) {
      expect(studentHasEnrolledCourseAiAccess(db, studentId, now)).toBe(true);
      const status = getStudentPlusStatus(db, studentId, now);
      expect(status.isPlus).toBe(true);
      expect(status.source).toBe("enrolled_course");
      expect(status.limits.plusDeepQuestionsPerDay).toBeGreaterThanOrEqual(35);
      expect(status.limits.plusQuickAskDailyLimit).toBeGreaterThanOrEqual(20);
      expect(status.limits.maxTurnsPerDeepQuestion).toBeGreaterThanOrEqual(8);
      expect(
        resolveStudentEntitlements(db, { id: studentId, learningMode: "exam_only" }, now).entitlements
          .allowAiSimilarGen,
      ).toBe(true);
    }
    expect(studentHasEnrolledCourseAiAccess(db, 4, now)).toBe(false);

    for (let i = 1; i <= 6; i += 1) {
      const quota = checkAndOpenDeepQuestionQuota(db, 1, `library:101:q${i}`, now);
      expect(quota.allowed).toBe(true);
      expect(quota.reason).not.toBe("NEED_PLUS_UPGRADE");
    }
  });

  test("preview V-ACT bốc Toán/Logic/Số liệu có video, không lấy Tiếng Việt", () => {
    const { sqlite, db } = makeDb();
    const cat = getPublicShowroomCatalog(db, { ownerPreview: false });
    const vact = cat.examPacks.find((p) => p.targetSegment === "vact_20")!;
    sqlite.exec(`
      CREATE TABLE bank_questions (id INTEGER PRIMARY KEY, parent_question_id INTEGER);
      CREATE TABLE solution_videos (
        id INTEGER PRIMARY KEY, title TEXT NOT NULL DEFAULT '', bank_question_id INTEGER,
        video_blob_key TEXT, video_url TEXT
      );
      CREATE TABLE library_exam_questions (
        id INTEGER PRIMARY KEY, exam_id INTEGER NOT NULL, position INTEGER NOT NULL,
        section TEXT NOT NULL DEFAULT '', bank_question_id INTEGER,
        question_type TEXT NOT NULL DEFAULT 'multiple_choice', level INTEGER NOT NULL DEFAULT 2,
        prompt_tex TEXT NOT NULL DEFAULT '', shared_stem_tex TEXT NOT NULL DEFAULT '',
        options_json TEXT NOT NULL DEFAULT '[]', answer_tex TEXT NOT NULL DEFAULT '',
        explanation_tex TEXT NOT NULL DEFAULT ''
      );
      INSERT INTO library_exams (id,title,exam_type,school_year,status)
        VALUES (201,'V-ACT mẫu','V-ACT','2026-2027','published');
      INSERT INTO course_exam_items
        (course_id,slot_number,variant_role,title_override,library_exam_id,duration_minutes,exam_flavor,is_free_preview,created_at,updated_at)
        VALUES (${vact.id},1,'original','',201,90,'vact',1,0,0);
    `);
    const insQ = sqlite.prepare(
      "INSERT INTO library_exam_questions (id,exam_id,position,section,bank_question_id,prompt_tex,explanation_tex) VALUES (?,?,?,?,?,?,?)",
    );
    insQ.run(1, 201, 1, "PHẦN 1. TIẾNG VIỆT", null, "Thơ văn", "Giải");
    for (let i = 0; i < 3; i++) {
      sqlite.exec(`INSERT INTO bank_questions (id) VALUES (${1001 + i})`);
      sqlite.exec(
        `INSERT INTO solution_videos (id,title,bank_question_id,video_url) VALUES (${2001 + i},'Video Toán',${1001 + i},'https://example.com/v.mp4')`,
      );
      insQ.run(10 + i, 201, 61 + i, "PHẦN 2. TOÁN HỌC", 1001 + i, `Toán ${i}`, "Giải");
    }
    for (let i = 0; i < 2; i++) {
      sqlite.exec(`INSERT INTO bank_questions (id) VALUES (${1011 + i})`);
      sqlite.exec(
        `INSERT INTO solution_videos (id,title,bank_question_id,video_url) VALUES (${2011 + i},'Video Logic',${1011 + i},'https://example.com/v.mp4')`,
      );
      insQ.run(20 + i, 201, 91 + i, "PHẦN 3. LOGIC, PHÂN TÍCH SỐ LIỆU", 1011 + i, `Logic ${i}`, "Giải");
    }
    const prev = getShowroomInstantPreview(db, vact.id, "vact");
    expect(prev.previewQuestions).toHaveLength(5);
    expect(prev.previewQuestions.every((q) => q.solutionVideo !== null)).toBe(true);
    expect(prev.previewQuestions.some((q) => q.promptTex.includes("Thơ"))).toBe(false);
  });
});
