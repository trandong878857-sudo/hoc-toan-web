import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as schema from "./schema";
import { Actions as actions } from "./actions";
import { ensureBankAuditTierColumnsW7Db } from "./policy/approvedBankSql";
import { getPublicSharedCoursePreviewDb, getPublishedCourseShareOgMeta } from "./shareFrameService";

const ROOT = join(import.meta.dir, "..", "..");

function createWave7Db() {
  const sqlite = new Database(":memory:");
  sqlite.exec(`
    CREATE TABLE courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      grade TEXT NOT NULL DEFAULT 'Lớp 12',
      description TEXT NOT NULL DEFAULT '',
      audience_text TEXT NOT NULL DEFAULT '',
      badge_text TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'published',
      product_kind TEXT NOT NULL DEFAULT 'exam_pack',
      target_segment TEXT NOT NULL DEFAULT 'tn_7plus',
      price_vnd INTEGER NOT NULL DEFAULT 199000,
      list_price_vnd INTEGER NOT NULL DEFAULT 299000,
      created_at INTEGER NOT NULL DEFAULT 1700000000,
      updated_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE course_archive_audit_w2 (
      course_id INTEGER PRIMARY KEY
    );
    CREATE TABLE course_enrollments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL
    );
    CREATE TABLE course_exam_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      slot_number INTEGER NOT NULL DEFAULT 1,
      title_override TEXT NOT NULL DEFAULT '',
      is_free_preview INTEGER NOT NULL DEFAULT 0,
      duration_minutes INTEGER NOT NULL DEFAULT 90,
      library_exam_id INTEGER,
      generated_exam_id INTEGER
    );
    CREATE TABLE library_exams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL
    );
    CREATE TABLE generated_exams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL DEFAULT 0,
      matrix_id INTEGER,
      title TEXT NOT NULL,
      grade TEXT NOT NULL DEFAULT 'Lớp 12',
      duration_minutes INTEGER NOT NULL DEFAULT 90,
      version_code TEXT NOT NULL DEFAULT '101',
      published INTEGER NOT NULL DEFAULT 1,
      share_code TEXT,
      source_exam_id INTEGER,
      created_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE generated_exam_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER NOT NULL,
      bank_question_id INTEGER,
      position INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE exam_share_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER,
      library_exam_id INTEGER,
      token TEXT NOT NULL
    );
    CREATE TABLE exam_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      link_id INTEGER NOT NULL,
      student_id INTEGER,
      status TEXT NOT NULL DEFAULT 'submitted',
      results_json TEXT,
      submitted_at INTEGER
    );
    CREATE TABLE student_exam_answers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      exam_id INTEGER NOT NULL,
      bank_question_id INTEGER NOT NULL,
      correct INTEGER,
      created_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE bank_lessons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL DEFAULT 0,
      grade TEXT NOT NULL,
      chapter TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      created_at INTEGER NOT NULL DEFAULT 1700000000,
      updated_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE bank_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL DEFAULT 0,
      grade TEXT NOT NULL,
      lesson TEXT NOT NULL,
      question_type TEXT NOT NULL DEFAULT 'multiple_choice',
      level INTEGER NOT NULL DEFAULT 1,
      prompt_tex TEXT NOT NULL,
      options_json TEXT NOT NULL DEFAULT '["A","B","C","D"]',
      answer_tex TEXT NOT NULL DEFAULT 'A',
      explanation_tex TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'approved',
      visibility TEXT NOT NULL DEFAULT 'public',
      shared_stem_tex TEXT NOT NULL DEFAULT '',
      casio_skill_codes TEXT NOT NULL DEFAULT '[]',
      audit_count INTEGER,
      external_code TEXT,
      created_at INTEGER NOT NULL DEFAULT 1700000000,
      updated_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE exam_matrices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      grade TEXT NOT NULL DEFAULT 'Lớp 12',
      duration_minutes INTEGER NOT NULL DEFAULT 90,
      shuffle_questions INTEGER NOT NULL DEFAULT 1,
      shuffle_options INTEGER NOT NULL DEFAULT 1,
      section_points_json TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL DEFAULT 1700000000,
      updated_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE exam_matrix_rows (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      matrix_id INTEGER NOT NULL,
      lesson TEXT NOT NULL,
      question_type TEXT NOT NULL DEFAULT 'multiple_choice',
      level INTEGER NOT NULL DEFAULT 1,
      quantity INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE solution_videos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL DEFAULT 0,
      kind TEXT NOT NULL DEFAULT 'solution',
      title TEXT NOT NULL,
      track TEXT NOT NULL DEFAULT '',
      summary TEXT NOT NULL DEFAULT '',
      video_blob_key TEXT,
      video_url TEXT NOT NULL DEFAULT '',
      bank_lesson_id INTEGER,
      bank_question_id INTEGER,
      visibility TEXT NOT NULL DEFAULT 'public',
      created_at INTEGER NOT NULL DEFAULT 1700000000,
      updated_at INTEGER NOT NULL DEFAULT 1700000000
    );
  `);
  const db = drizzle(sqlite, { schema });
  ensureBankAuditTierColumnsW7Db(db);
  return { sqlite, db };
}

describe("Wave 7 — Alpha A1 (audit_count + tier_code), A2 (compact UI) & A3 (/s/khoa-hoc/:slug)", () => {
  test("W7-1 (A1): preserves NULL/0/1/2 audit_count without defaulting to PASS and supports Khối × Vòng kiểm × Tầng filter", async () => {
    const { sqlite, db } = createWave7Db();
    sqlite.prepare(`INSERT INTO bank_lessons (owner_id, grade, chapter, title) VALUES (0, 'Lớp 12', 'Chương 1', 'Bài 1: Hàm số')`).run();
    sqlite.prepare(`INSERT INTO bank_questions (owner_id, grade, lesson, prompt_tex, audit_count, tier_code, tier_meta_json) VALUES (0, 'Lớp 12', 'Bài 1: Hàm số', 'Câu KT2 PASS', 2, 'T1', '{"name":"Nhận biết chuẩn"}')`).run();
    sqlite.prepare(`INSERT INTO bank_questions (owner_id, grade, lesson, prompt_tex, audit_count, tier_code) VALUES (0, 'Lớp 12', 'Bài 1: Hàm số', 'Câu KT1 HOLD', 1, 'T2')`).run();
    sqlite.prepare(`INSERT INTO bank_questions (owner_id, grade, lesson, prompt_tex, audit_count, tier_code) VALUES (0, 'Lớp 12', 'Bài 1: Hàm số', 'Câu chưa kiểm NULL', NULL, NULL)`).run();
    sqlite.prepare(`INSERT INTO bank_questions (owner_id, grade, lesson, prompt_tex, audit_count, tier_code) VALUES (0, 'Lớp 12', 'Bài 1: Hàm số', 'Câu chưa kiểm 0', 0, '')`).run();

    const ctx = {
      db: () => db,
      viewer: { isOwner: true },
      invalidateQueries: () => {},
      blobs: { getUrl: async () => null },
    } as never;

    const allRes = await actions.listQuestionBank.handler(ctx, { search: "", sortBy: "newest", limit: 30, offset: 0 });
    expect(allRes.summary.kt2PassCount).toBe(1);
    expect(allRes.summary.kt1HoldCount).toBe(1);
    expect(allRes.summary.unauditedCount).toBe(2);

    const nullQ = allRes.questions.find((q) => q.promptTex === "Câu chưa kiểm NULL");
    const zeroQ = allRes.questions.find((q) => q.promptTex === "Câu chưa kiểm 0");
    const holdQ = allRes.questions.find((q) => q.promptTex === "Câu KT1 HOLD");
    const passQ = allRes.questions.find((q) => q.promptTex === "Câu KT2 PASS");
    // Tuyệt đối không mặc định NULL hay 0 thành PASS (2)!
    expect(nullQ?.auditCount).toBeNull();
    expect(zeroQ?.auditCount).toBe(0);
    expect(holdQ?.auditCount).toBe(1);
    expect(passQ?.auditCount).toBe(2);
    expect(passQ?.tierCode).toBe("T1");
    expect(nullQ?.tierCode).toBeNull();

    // Lọc kết hợp Khối × Vòng kiểm × Tầng
    const filteredPassT1 = await actions.listQuestionBank.handler(ctx, {
      search: "",
      grade: "Lớp 12",
      auditStatus: "kt2_pass",
      tierCode: "T1",
      sortBy: "newest",
      limit: 30,
      offset: 0,
    });
    expect(filteredPassT1.questionTotal).toBe(1);
    expect(filteredPassT1.questions[0]?.promptTex).toBe("Câu KT2 PASS");

    const filteredUnaudited = await actions.listQuestionBank.handler(ctx, {
      search: "",
      auditStatus: "unaudited",
      tierCode: "__unassigned__",
      sortBy: "newest",
      limit: 30,
      offset: 0,
    });
    expect(filteredUnaudited.questionTotal).toBe(2);
  });

  test("W7-3 (A3): /s/khoa-hoc/:slug blocks draft/archived (null -> 404), writes 0 course_enrollments, unlocks ONLY isFreePreview=true", () => {
    const { sqlite, db } = createWave7Db();
    sqlite.prepare(`INSERT INTO courses (id, title, grade, description, status, price_vnd) VALUES (10, 'Luyện Đề TN THPT 2027', 'Lớp 12', 'Mô tả công khai', 'published', 199000)`).run();
    sqlite.prepare(`INSERT INTO courses (id, title, grade, status) VALUES (11, 'Khóa Nháp Nội Bộ', 'Lớp 12', 'draft')`).run();
    sqlite.prepare(`INSERT INTO courses (id, title, grade, status) VALUES (12, 'Khóa Đã Lưu Trữ', 'Lớp 12', 'published')`).run();
    sqlite.prepare(`INSERT INTO course_archive_audit_w2 (course_id) VALUES (12)`).run();

    sqlite.prepare(`INSERT INTO library_exams (id, title) VALUES (101, 'Đề mẫu miễn phí số 1'), (102, 'Đề VIP trả phí số 2')`).run();
    sqlite.prepare(`INSERT INTO exam_share_links (library_exam_id, token) VALUES (101, 'FREE-TOK-101'), (102, 'PAID-SECRET-102')`).run();
    sqlite.prepare(`INSERT INTO course_exam_items (course_id, slot_number, title_override, is_free_preview, library_exam_id) VALUES (10, 1, 'Đề mẫu miễn phí số 1', 1, 101), (10, 2, 'Đề VIP trả phí số 2', 0, 102)`).run();

    // Draft & archived MUST return null (-> HTTP 404)
    expect(getPublicSharedCoursePreviewDb(db, "11-khoa-nhap-noi-bo")).toBeNull();
    expect(getPublicSharedCoursePreviewDb(db, "12-khoa-da-luu-tru")).toBeNull();
    expect(getPublishedCourseShareOgMeta(db, "11-khoa-nhap-noi-bo", "https://hocgihocdi.online")).toBeNull();

    // Published course returns preview + OG meta
    const preview = getPublicSharedCoursePreviewDb(db, "10-luyen-de-tn-thpt-2027");
    expect(preview).not.toBeNull();
    expect(preview!.id).toBe(10);
    expect(preview!.freePreviewCount).toBe(1);
    expect(preview!.totalItemCount).toBe(2);

    const freeItem = preview!.syllabus.find((s) => s.position === 1);
    const paidItem = preview!.syllabus.find((s) => s.position === 2);
    expect(freeItem?.isFreePreview).toBe(true);
    expect(freeItem?.locked).toBe(false);
    expect(freeItem?.previewToken).toBe("FREE-TOK-101");
    // Mục trả phí tuyệt đối KHÔNG lộ previewToken!
    expect(paidItem?.isFreePreview).toBe(false);
    expect(paidItem?.locked).toBe(true);
    expect(paidItem?.previewToken).toBeNull();

    // Tuyệt đối 0 tự ghi vào course_enrollments!
    const enrCount = (sqlite.prepare(`SELECT COUNT(*) AS c FROM course_enrollments`).get() as { c: number }).c;
    expect(enrCount).toBe(0);
  });

  test("W7-1 / W7-2 / W7-3: frontend UI wiring checks", () => {
    const qBank = readFileSync(join(ROOT, "client/src/QuestionBank.tsx"), "utf8");
    const adminStudio = readFileSync(join(ROOT, "client/src/AdminSovereignStudioV35.tsx"), "utf8");
    const appSrc = readFileSync(join(ROOT, "client/src/App.tsx"), "utf8");
    const themeCss = readFileSync(join(ROOT, "client/src/theme.css"), "utf8");
    const storefront = readFileSync(join(ROOT, "client/src/StorefrontShowcase.tsx"), "utf8");

    expect(qBank).toContain("KT2 · PASS");
    expect(qBank).toContain("KT1 · HOLD");
    expect(qBank).toContain("Chưa kiểm");
    expect(qBank).toContain("Chưa phân tầng");
    expect(qBank).toContain("Lọc theo vòng kiểm định");
    expect(qBank).toContain("Lọc theo mã tầng");
    expect(adminStudio).toContain("admin-courses-compact-list");
    expect(adminStudio).toContain("expandedCourseId");
    expect(appSrc).toContain("num >= 1000");
    expect(themeCss).toContain("max-height: 20vh");
    expect(themeCss).toContain(".bank-audit-pill.tone-pass");
    expect(storefront).toContain("copyCourseShareLinkW7");
  });
});
