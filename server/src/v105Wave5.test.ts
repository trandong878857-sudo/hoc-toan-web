import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as schema from "./schema";
import { ensureV34SchemaAndHygiene, handleOwnerCmsApiV35 } from "./sepayV34Extensions";
import { Actions as actions } from "./actions";

function createWave5TestDb() {
  const sqlite = new Database(":memory:");
  sqlite.exec(`
    CREATE TABLE courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      grade TEXT NOT NULL DEFAULT 'Lớp 12',
      description TEXT NOT NULL DEFAULT '',
      audience_text TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'published',
      product_kind TEXT NOT NULL DEFAULT 'exam_pack',
      target_segment TEXT NOT NULL DEFAULT 'tn_7plus',
      storefront_shelf TEXT NOT NULL DEFAULT 'exam_10_10',
      storefront_order INTEGER NOT NULL DEFAULT 0,
      badge_text TEXT NOT NULL DEFAULT '',
      list_price_vnd INTEGER NOT NULL DEFAULT 0,
      price_vnd INTEGER NOT NULL DEFAULT 0,
      advanced_price_vnd INTEGER NOT NULL DEFAULT 0,
      early_upgrade_diff_vnd INTEGER NOT NULL DEFAULT 150000,
      late_upgrade_diff_vnd INTEGER NOT NULL DEFAULT 179000,
      early_upgrade_days INTEGER NOT NULL DEFAULT 14,
      duo_price_vnd INTEGER NOT NULL DEFAULT 0,
      tripwire_credit_eligible INTEGER NOT NULL DEFAULT 1,
      cover_blob_key TEXT,
      created_at INTEGER NOT NULL DEFAULT 1700000000,
      updated_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE lessons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 1,
      summary TEXT NOT NULL DEFAULT '',
      video_blob_key TEXT,
      video_url TEXT NOT NULL DEFAULT '',
      advanced_video_url TEXT NOT NULL DEFAULT '',
      duration_minutes INTEGER NOT NULL DEFAULT 15,
      created_at INTEGER NOT NULL DEFAULT 1700000000,
      updated_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE course_enrollments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      enrolled_tier TEXT NOT NULL DEFAULT 'advanced',
      created_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL DEFAULT 0,
      name TEXT NOT NULL,
      class_name TEXT NOT NULL DEFAULT '',
      email TEXT,
      access_code TEXT NOT NULL DEFAULT 'CODE1',
      password_hash TEXT,
      session_token TEXT,
      grade TEXT NOT NULL DEFAULT '12',
      province TEXT NOT NULL DEFAULT '',
      school_name TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL DEFAULT 1700000000,
      updated_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE library_exams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      school TEXT NOT NULL DEFAULT '',
      province TEXT NOT NULL DEFAULT '',
      school_year TEXT NOT NULL DEFAULT '2025-2026',
      exam_type TEXT NOT NULL DEFAULT 'Thi thử TN THPT',
      visibility TEXT NOT NULL DEFAULT 'public',
      status TEXT NOT NULL DEFAULT 'published',
      created_at INTEGER NOT NULL DEFAULT 1700000000,
      updated_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE library_exam_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER NOT NULL,
      position INTEGER NOT NULL DEFAULT 1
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
      audit_count INTEGER DEFAULT 2,
      tier_code TEXT,
      tier_meta_json TEXT,
      external_code TEXT,
      lesson_id INTEGER,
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
    CREATE TABLE learning_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      created_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE teacher_search_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      query TEXT NOT NULL,
      created_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE student_exam_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER,
      created_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE student_exam_answers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      exam_id INTEGER NOT NULL,
      bank_question_id INTEGER NOT NULL,
      correct INTEGER,
      created_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE exam_share_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER,
      library_exam_id INTEGER,
      token TEXT NOT NULL DEFAULT 'tok'
    );
    CREATE TABLE exam_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      link_id INTEGER NOT NULL,
      student_id INTEGER,
      status TEXT NOT NULL DEFAULT 'submitted',
      results_json TEXT,
      submitted_at INTEGER
    );
    CREATE TABLE class_memberships (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL DEFAULT 0,
      student_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'approved'
    );
    CREATE TABLE teachers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL DEFAULT '',
      subject TEXT NOT NULL DEFAULT '',
      province TEXT NOT NULL DEFAULT '',
      school TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'approved',
      reject_reason TEXT NOT NULL DEFAULT '',
      password_hash TEXT,
      theme_mode TEXT NOT NULL DEFAULT 'light',
      session_epoch INTEGER NOT NULL DEFAULT 1,
      can_manage_classes INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT 1700000000,
      updated_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE teacher_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_id INTEGER NOT NULL,
      token_hash TEXT NOT NULL,
      session_epoch INTEGER NOT NULL DEFAULT 1,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL DEFAULT 1700000000
    );
  `);
  const db = drizzle(sqlite, { schema });
  ensureV34SchemaAndHygiene(db);
  return { sqlite, db };
}

describe("Wave 5 — SQL speed, no N+1, timeout & virtualization (R41-041..049)", () => {
  test("W5-1: cms/bootstrap batches queries (<= 13 SQL statements, zero N+1) and runs fast", async () => {
    const { sqlite, db } = createWave5TestDb();
    for (let i = 1; i <= 10; i++) {
      sqlite.prepare(`INSERT INTO courses (owner_id, title, grade, status, product_kind, target_segment) VALUES (0, ?, 'Lớp 12', 'published', 'exam_pack', 'tn_7plus')`).run(`Khóa đề ${i}`);
    }
    for (let i = 1; i <= 60; i++) {
      sqlite.prepare(`INSERT INTO library_exams (owner_id, title, exam_type) VALUES (0, ?, 'Thi thử TN THPT')`).run(`Đề thư viện ${i}`);
      sqlite.prepare(`INSERT INTO library_exam_questions (exam_id, position) VALUES (?, 1), (?, 2)`).run(i, i);
    }
    for (let i = 1; i <= 25; i++) {
      sqlite.prepare(`INSERT INTO generated_exams (owner_id, title, grade) VALUES (0, ?, 'Lớp 12')`).run(`Đề trộn ${i}`);
      sqlite.prepare(`INSERT INTO generated_exam_questions (exam_id, position) VALUES (?, 1)`).run(i);
    }

    // Spy on db.all to count SQL queries executed by GET /api/docx-shuffle/admin/cms/bootstrap
    let queryCount = 0;
    const origAll = db.all.bind(db);
    (db as unknown as { all: typeof db.all }).all = ((...args: Parameters<typeof db.all>) => {
      queryCount += 1;
      return origAll(...args);
    }) as typeof db.all;

    const url = new URL("https://hocgihocdi.online/api/docx-shuffle/admin/cms/bootstrap");
    const req = new Request(url.toString(), {
      method: "GET",
      headers: { "x-requested-with": "XMLHttpRequest" },
    });
    const t0 = performance.now();
    const res = await handleOwnerCmsApiV35(
      req,
      url,
      "/api/docx-shuffle/admin/cms/bootstrap",
      db,
      process.cwd(),
    );
    const elapsedMs = performance.now() - t0;

    expect(res).not.toBeNull();
    expect(res!.status).toBe(200);
    const body = (await res!.json()) as {
      courses: Array<{ id: number }>;
      availableExams: Array<{ sourceKind: string; examId: number; questionCount: number }>;
    };
    expect(body.courses.length).toBe(10);
    expect(body.availableExams.length).toBe(85);
    expect(body.availableExams.find((e) => e.sourceKind === "library" && e.examId === 1)?.questionCount).toBe(2);
    expect(body.availableExams.find((e) => e.sourceKind === "generated" && e.examId === 1)?.questionCount).toBe(1);
    // Trước W5-1 sẽ tốn ~150+ queries cho fixture này (~900 trên prod); sau W5-1 chỉ <= 12 queries!
    expect(queryCount).toBeLessThanOrEqual(13);
    expect(elapsedMs).toBeLessThan(120);
  });

  test("W5-3: searchApp never invalidates queries, deduplicates, enforces RBAC and is fast", async () => {
    const { sqlite, db } = createWave5TestDb();
    sqlite.prepare(`INSERT INTO courses (owner_id, title, grade, status) VALUES (0, 'Khóa Tích phân 12', 'Lớp 12', 'published')`).run();
    sqlite.prepare(`INSERT INTO students (owner_id, name, class_name, email) VALUES (0, 'Nguyễn Tích Phân', '12A1', 'tp@example.com')`).run();
    sqlite.prepare(`INSERT INTO teachers (id, name, email, status) VALUES (7, 'GV Ngoại', 'gv@example.com', 'approved')`).run();
    const rawTeacherToken = "w5-teacher-session-token-1234567890abcdef";
    const tokenHash = createHash("sha256").update(rawTeacherToken).digest("hex");
    sqlite
      .prepare(`INSERT INTO teacher_sessions (teacher_id, token_hash, session_epoch, expires_at) VALUES (7, ?, 1, ?)`)
      .run(tokenHash, Date.now() + 3600_000);
    for (let i = 1; i <= 250; i++) {
      const isMatch = i <= 8;
      const audit = i === 1 ? 1 : 2; // Câu #1 là HOLD (audit_count = 1)
      sqlite
        .prepare(
          `INSERT INTO bank_questions (owner_id, grade, lesson, prompt_tex, status, visibility, audit_count) VALUES (0, 'Lớp 12', ?, ?, 'approved', 'public', ?)`,
        )
        .run(
          isMatch ? "Bài tích phân" : "Bài hình học",
          isMatch ? `Tính tích phân đặc biệt mẫu ${i}` : `Câu hỏi hình học không gian số ${i}`,
          audit,
        );
    }

    let invalidated = 0;
    const ownerCtx = {
      db: () => db,
      viewer: { isOwner: true },
      invalidateQueries: () => {
        invalidated += 1;
      },
      blobs: { getUrl: async () => null },
    } as never;

    const t0 = performance.now();
    const ownerRes = await actions.searchApp.handler(ownerCtx, { query: "tích phân" });
    const elapsedMs = performance.now() - t0;

    expect(invalidated).toBe(0);
    expect(elapsedMs).toBeLessThan(120);
    expect(ownerRes.results.some((r) => r.kind === "course")).toBe(true);
    expect(ownerRes.results.some((r) => r.kind === "question")).toBe(true);
    const keys = ownerRes.results.map((r) => `${r.kind}:${r.refId}`);
    expect(new Set(keys).size).toBe(keys.length);

    // Giáo viên ngoài: không được thấy course/student/task và KHÔNG được thấy câu HOLD (#1)
    const teacherCtx = {
      db: () => db,
      viewer: { isOwner: false },
      invalidateQueries: () => {
        invalidated += 1;
      },
      blobs: { getUrl: async () => null },
    } as never;
    const teacherRes = await actions.searchApp.handler(teacherCtx, { query: "tích phân", teacherToken: rawTeacherToken });
    expect(invalidated).toBe(0);
    expect(teacherRes.results.some((r) => r.kind === "course" || r.kind === "student" || r.kind === "task")).toBe(false);
    expect(teacherRes.results.some((r) => r.kind === "question" && r.refId === 1)).toBe(false);
    expect(teacherRes.results.some((r) => r.kind === "question" && r.refId === 2)).toBe(true);
  });

  test("W5-6: expand-only bank_questions indexes exist and listQuestionBank SQL GROUP BY + pagination is fast", async () => {
    const { sqlite, db } = createWave5TestDb();
    const idxs = sqlite.prepare(`SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'bank_questions'`).all() as Array<{ name: string }>;
    const idxNames = new Set(idxs.map((x) => x.name));
    expect(idxNames.has("idx_w5_bq_grade_status_vis")).toBe(true);
    expect(idxNames.has("idx_w5_bq_updated_id")).toBe(true);
    expect(idxNames.has("idx_w5_bq_audit_status_vis")).toBe(true);
    expect(idxNames.has("idx_w5_bq_tier_code")).toBe(true);

    sqlite.prepare(`INSERT INTO bank_lessons (owner_id, grade, chapter, title) VALUES (0, 'Lớp 12', 'Chương 1', 'Bài 1: Đạo hàm')`).run();
    for (let i = 1; i <= 120; i++) {
      sqlite
        .prepare(
          `INSERT INTO bank_questions (owner_id, grade, lesson, question_type, level, prompt_tex, status, visibility, audit_count, tags) VALUES (0, 'Lớp 12', 'Bài 1: Đạo hàm', 'multiple_choice', ?, ?, ?, 'public', 2, ?)`,
        )
        .run((i % 4) + 1, `Đề bài câu đạo hàm số ${i}`, i <= 100 ? "approved" : "draft", i <= 5 ? "tu-hoc-sinh-hoi" : "");
    }

    const ctx = {
      db: () => db,
      viewer: { isOwner: true },
      invalidateQueries: () => {},
      blobs: { getUrl: async () => null },
    } as never;

    const t0 = performance.now();
    const page1 = await actions.listQuestionBank.handler(ctx, {
      search: "",
      sortBy: "newest",
      limit: 30,
      offset: 0,
    });
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(150);
    expect(page1.summary.total).toBe(120);
    expect(page1.summary.approved).toBe(100);
    expect(page1.summary.draft).toBe(20);
    expect(page1.summary.studentAskedCount).toBe(5);
    expect(page1.summary.canonicalApprovedCount).toBe(100);
    expect(page1.questionTotal).toBe(120);
    expect(page1.questions.length).toBe(30);
  });

  test("W5-2 / W5-4 / W5-5 / W5-7 / W5-8: frontend timeout, retry, min-width and virtualization wiring", () => {
    const root = join(import.meta.dir, "..", "..");
    const adminStudio = readFileSync(join(root, "client/src/AdminSovereignStudioV35.tsx"), "utf8");
    const themeCss = readFileSync(join(root, "client/src/theme.css"), "utf8");
    const examLib = readFileSync(join(root, "client/src/ExamLibrary.tsx"), "utf8");
    const qBank = readFileSync(join(root, "client/src/QuestionBank.tsx"), "utf8");
    const vHook = readFileSync(join(root, "client/src/useVirtualWindow.ts"), "utf8");

    expect(adminStudio).toContain("bootQuery.isPending");
    expect(adminStudio).toContain("bootQuery.isError");
    expect(adminStudio).toContain("bootQuery.refetch()");
    expect(themeCss).toMatch(/\.app-search-box input\s*\{[^}]*min-width:\s*120px/);
    expect(examLib).toContain("runActionWithTimeout");
    expect(examLib).toContain("useVirtualWindow");
    expect(examLib).toContain("list.refetch()");
    expect(qBank).toContain("data-virtual-video-grid");
    expect(qBank).toContain("aria-setsize={filteredCardTotal}");
    expect(qBank).toContain("Math.floor(36 / cols)");
    expect(vHook).toContain("FF_VIRTUAL_LIST_V105");
    expect(vHook).toContain("data-generated-space-root");
  });
});
