import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import {
  ensureCommercialShowroomSchema,
  getPublicShowroomCatalog,
  getShowroomInstantPreview,
  stripDuplicateOptionLabels,
  syncLivingGraduation2627Exams,
} from "./commercialShowroomService";
import { runShowroomV32CatalogMigration } from "./showroomV2MigrationAndPreviews";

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
    CREATE TABLE library_exam_questions (
      id INTEGER PRIMARY KEY, exam_id INTEGER NOT NULL, position INTEGER NOT NULL,
      section TEXT NOT NULL DEFAULT '', bank_question_id INTEGER,
      question_type TEXT NOT NULL DEFAULT 'multiple_choice', level INTEGER NOT NULL DEFAULT 2,
      prompt_tex TEXT NOT NULL DEFAULT '', shared_stem_tex TEXT NOT NULL DEFAULT '',
      options_json TEXT NOT NULL DEFAULT '[]', answer_tex TEXT NOT NULL DEFAULT '',
      explanation_tex TEXT NOT NULL DEFAULT ''
    );
  `);
  const db = drizzle(sqlite);
  ensureCommercialShowroomSchema(db);
  return { sqlite, db };
}

describe("Showroom V3.2", () => {
  test("V32 khôi phục tên V3 bị V2 ghi đè và làm sạch title thư viện DĐGVT", () => {
    const { sqlite, db } = makeDb();
    // Mô phỏng production: V2 chạy lại ghi đè tên cũ, flag V2 không có.
    sqlite.exec(`
      UPDATE courses SET title='Bộ 10+10 Đề Chắc Điểm 7+ Tốt Nghiệp THPT 2027' WHERE target_segment='tn_7plus' AND storefront_shelf='exam_10_10';
      UPDATE courses SET title='Bộ 10+10 Đề Digital SAT Math Thực Chiến (Module 1 & 2)' WHERE target_segment='sat_math';
      UPDATE product_bundles SET title='Combo Song Hành 2K9: 10+10 Đề TN 7+ & Trọn Bộ 20 Đề V-ACT' WHERE slug='combo-kep-tn-dgnl';
      DELETE FROM ux_round2_migrations WHERE flag_key='showroom_v32_modal_preview_review_logo_2026_12_24';
      INSERT INTO library_exams (id,title,exam_type,school,province,school_year,status)
        VALUES (501,'DĐGVT 18 Mã 1209 KSCL Lần 1 THPT Lạng Giang 1 Bắc Ninh Năm 2026 2027','Thi thử tốt nghiệp THPT','THPT Lạng Giang số 1','Bắc Ninh','2026-2027','published');
    `);
    runShowroomV32CatalogMigration(db);
    const cat = getPublicShowroomCatalog(db, { ownerPreview: false });
    expect(cat.examPacks[0]!.title).toContain("Kho Đề Thi Thử Tốt Nghiệp THPT 2026–2027");
    expect(cat.examPacks.map((p) => p.title).join(" ")).not.toContain("10+10");
    expect(cat.bundles.map((b) => b.title).join(" ")).not.toContain("10+10");
    // Sync gắn đề vào kho và làm sạch luôn title thư viện công khai.
    const sync = syncLivingGraduation2627Exams(db);
    const lib = sqlite.query("SELECT title FROM library_exams WHERE id=501").get() as { title: string };
    expect(lib.title).not.toContain("DĐGVT");
    expect(lib.title).toContain("Năm học 2026–2027");
    expect(sync.matched).toBe(1);
    const sync2 = syncLivingGraduation2627Exams(db);
    expect(sync2.matched).toBe(1);
    expect(sync2.removedNonDdgvt).toBe(0);
  });

  test("preview TN truyền nhầm vact vẫn trả câu TN và bỏ lặp nhãn A.", () => {
    const { sqlite, db } = makeDb();
    const cat = getPublicShowroomCatalog(db, { ownerPreview: false });
    const tn = cat.examPacks.find((p) => p.targetSegment === "tn_7plus")!;
    sqlite.exec(`
      INSERT INTO library_exams (id,title,exam_type,school_year,status)
        VALUES (601,'Đề KSCL THPT Mẫu — Năm học 2026–2027','Thi thử tốt nghiệp THPT','2026-2027','published');
      INSERT INTO course_exam_items
        (course_id,slot_number,variant_role,title_override,library_exam_id,duration_minutes,exam_flavor,is_free_preview,created_at,updated_at)
        VALUES (${tn.id},1,'original','',601,90,'tn_thpt',1,0,0);
    `);
    const ins = sqlite.prepare(
      "INSERT INTO library_exam_questions (id,exam_id,position,section,prompt_tex,options_json,answer_tex,explanation_tex) VALUES (?,?,?,?,?,?,?,?)",
    );
    for (let i = 1; i <= 5; i++) {
      ins.run(i, 601, i, "PHẦN I", `Câu Toán TN ${i}`, JSON.stringify(["A. $1$", "B) $2$", "$3$", "D. $4$"]), "A", "Giải");
    }
    const prev = getShowroomInstantPreview(db, tn.id, "vact");
    expect(prev.previewQuestions).toHaveLength(5);
    expect(prev.previewQuestions.every((q) => q.promptTex.includes("Toán TN"))).toBe(true);
    expect(prev.previewQuestions[0]!.options).toEqual(["$1$", "$2$", "$3$", "$4$"]);
  });

  test("stripDuplicateOptionLabels chỉ cắt nhãn trùng vị trí", () => {
    expect(stripDuplicateOptionLabels(["A. x", "B) y", "C. z", "w"], )).toEqual(["x", "y", "z", "w"]);
    expect(stripDuplicateOptionLabels(["B. không cắt vì sai vị trí"])).toEqual([
      "B. không cắt vì sai vị trí",
    ]);
  });
});
