// Tách Nháp (chưa hoàn thiện) khỏi Riêng tư + thao tác hàng loạt kiểu
// Gmail cho Thư viện đề và Ngân hàng câu hỏi (Alpha chốt 13/12/2026).
// DB giả lập dựng từ toàn bộ migration trong drizzle/ (như
// phase1Terms.test.ts) — không bao giờ chạm app.db thật.
// Chạy: bun test server/src/bulkStatusVisibility.test.ts
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as schema from "./schema";
import { Actions } from "./actions";
import type { Ctx } from "./standalone/shim";

const MIGRATION_DIR = join(import.meta.dir, "..", "..", "drizzle");

function applyMigrations(sqlite: Database, upTo?: string) {
  for (const name of readdirSync(MIGRATION_DIR).filter((item) => item.endsWith(".sql")).sort()) {
    if (upTo && name > upTo) continue;
    sqlite.exec(readFileSync(join(MIGRATION_DIR, name), "utf8"));
  }
}

function makeDb() {
  const sqlite = new Database(":memory:");
  applyMigrations(sqlite);
  // Khớp server thật (standalone/ctx.ts) để cascade khi xóa chạy đúng.
  sqlite.exec("PRAGMA foreign_keys=ON");
  return drizzle(sqlite, { schema });
}
type TestDb = ReturnType<typeof makeDb>;

function fakeCtx(db: TestDb, owner = false): Ctx {
  return {
    db: (() => db) as unknown as Ctx["db"],
    viewer: owner ? { isOwner: true } : undefined,
    blobs: { delete: async () => {} },
    invalidateQueries: () => {},
  } as unknown as Ctx;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

const TEACHER7_TOKEN = "teacher7-token-0123456789abcdef";
const TEACHER8_TOKEN = "teacher8-token-0123456789abcdef";

async function seedTeachers(db: TestDb) {
  await db.insert(schema.teachers).values([
    { id: 7, name: "GV TEST 7", email: "gv7@example.com", status: "approved" },
    { id: 8, name: "GV TEST 8", email: "gv8@example.com", status: "approved" },
  ]);
  await db.insert(schema.teacherSessions).values([
    { teacherId: 7, tokenHash: await sha256Hex(TEACHER7_TOKEN), expiresAt: new Date(Date.now() + 86400000) },
    { teacherId: 8, tokenHash: await sha256Hex(TEACHER8_TOKEN), expiresAt: new Date(Date.now() + 86400000) },
  ]);
}

async function seedExam(db: TestDb, values: Partial<typeof schema.libraryExams.$inferInsert> & { title: string }) {
  const [row] = await db.insert(schema.libraryExams).values({
    examType: "GK1", school: "", province: "", schoolYear: "2026-2027",
    status: "draft", visibility: "private", ownerId: 0, ...values,
  }).returning({ id: schema.libraryExams.id });
  return row!.id;
}

async function seedBankQuestion(db: TestDb, values: Partial<typeof schema.bankQuestions.$inferInsert> = {}) {
  const [row] = await db.insert(schema.bankQuestions).values({
    grade: "Lớp 12", lesson: "Bài 1. Nguyên hàm", questionType: "multiple_choice", level: 1,
    promptTex: "Tính $1+1$.", optionsJson: JSON.stringify(["1", "2", "3", "4"]),
    answerTex: "B", explanationTex: "1+1=2.", tags: "",
    status: "draft", visibility: "private", ownerId: 0, ...values,
  }).returning({ id: schema.bankQuestions.id });
  return row!.id;
}

async function examState(db: TestDb, id: number) {
  const sqlite = (db as unknown as { $client: Database }).$client;
  return sqlite.query("SELECT status, visibility FROM library_exams WHERE id = ?").get(id) as { status: string; visibility: string } | null;
}
async function bankState(db: TestDb, id: number) {
  const sqlite = (db as unknown as { $client: Database }).$client;
  return sqlite.query("SELECT status, visibility FROM bank_questions WHERE id = ?").get(id) as { status: string; visibility: string } | null;
}

describe("migration 0057 — tách Nháp khỏi Riêng tư", () => {
  test("published cũ thành public, draft giữ private, không mất đề", () => {
    const sqlite = new Database(":memory:");
    applyMigrations(sqlite, "0056_account_theme_mode.sql");
    sqlite.exec(`INSERT INTO library_exams (id, title, exam_type, school, province, school_year, status, owner_id, created_at, updated_at) VALUES
      (1, 'TEST published', 'GK1', '', '', '2026-2027', 'published', 0, 0, 0),
      (2, 'TEST draft', 'GK1', '', '', '2026-2027', 'draft', 0, 0, 0),
      (3, 'TEST published GV', 'HK1', '', '', '2026-2027', 'published', 7, 0, 0)`);
    sqlite.exec(readFileSync(join(MIGRATION_DIR, "0057_library_exam_visibility.sql"), "utf8"));
    const rows = sqlite.query("SELECT id, status, visibility FROM library_exams ORDER BY id").all() as { id: number; status: string; visibility: string }[];
    expect(rows).toEqual([
      { id: 1, status: "published", visibility: "public" },
      { id: 2, status: "draft", visibility: "private" },
      { id: 3, status: "published", visibility: "public" },
    ]);
  });
});

describe("bulkUpdateLibraryExams", () => {
  test("approve: nháp riêng tư duyệt xong vẫn riêng tư, không tự công khai", async () => {
    const db = makeDb();
    const draftId = await seedExam(db, { title: "TEST nháp" });
    const doneId = await seedExam(db, { title: "TEST xong", status: "published", visibility: "private" });
    const result = await Actions.bulkUpdateLibraryExams.handler(fakeCtx(db, true), { action: "approve", ids: [draftId, doneId, 999] });
    expect(result).toEqual({ ok: true, changed: 1, skipped: 2, total: 3 });
    expect(await examState(db, draftId)).toEqual({ status: "published", visibility: "private" });
    // Duyệt đơn lẻ cũng giữ visibility.
    const draft2 = await seedExam(db, { title: "TEST nháp 2" });
    await Actions.setExamLibraryPublished.handler(fakeCtx(db, true), { id: draft2, published: true });
    expect(await examState(db, draft2)).toEqual({ status: "published", visibility: "private" });
  });

  test("public/private: chỉ đề hoàn thiện, nháp bị skipped", async () => {
    const db = makeDb();
    const draftId = await seedExam(db, { title: "TEST nháp" });
    const privateId = await seedExam(db, { title: "TEST riêng", status: "published", visibility: "private" });
    const publicId = await seedExam(db, { title: "TEST công khai", status: "published", visibility: "public" });
    const toPublic = await Actions.bulkUpdateLibraryExams.handler(fakeCtx(db, true), { action: "public", ids: [draftId, privateId, publicId] });
    expect(toPublic).toEqual({ ok: true, changed: 1, skipped: 2, total: 3 });
    expect(await examState(db, draftId)).toEqual({ status: "draft", visibility: "private" });
    expect(await examState(db, privateId)).toEqual({ status: "published", visibility: "public" });
    const toPrivate = await Actions.bulkUpdateLibraryExams.handler(fakeCtx(db, true), { action: "private", ids: [draftId, privateId] });
    expect(toPrivate).toEqual({ ok: true, changed: 1, skipped: 1, total: 2 });
    expect(await examState(db, privateId)).toEqual({ status: "published", visibility: "private" });
  });

  test("filter-all: chọn tất cả kết quả lọc, không trần 100", async () => {
    const db = makeDb();
    const sqlite = (db as unknown as { $client: Database }).$client;
    const values: string[] = [];
    for (let i = 1; i <= 105; i++) values.push(`(${i}, 'TEST GK1 ${i}', 'GK1', '', 'Tây Ninh', '2026-2027', 'published', 'private', 0, 0, 0)`);
    values.push(`(200, 'TEST HK1', 'HK1', '', 'Tây Ninh', '2026-2027', 'published', 'private', 0, 0, 0)`);
    values.push(`(201, 'TEST GK1 nháp', 'GK1', '', 'Tây Ninh', '2026-2027', 'draft', 'private', 0, 0, 0)`);
    sqlite.exec(`INSERT INTO library_exams (id, title, exam_type, school, province, school_year, status, visibility, owner_id, created_at, updated_at) VALUES ${values.join(",")}`);
    const result = await Actions.bulkUpdateLibraryExams.handler(fakeCtx(db, true), {
      action: "public", filter: { examType: "GK1", status: "published", visibility: "private" },
    });
    expect(result).toEqual({ ok: true, changed: 105, skipped: 0, total: 105 });
    expect(await examState(db, 200)).toEqual({ status: "published", visibility: "private" });
    expect(await examState(db, 201)).toEqual({ status: "draft", visibility: "private" });
  });

  test("quyền: giáo viên khác bị skipped, admin đổi được của mọi người", async () => {
    const db = makeDb();
    await seedTeachers(db);
    const mine = await seedExam(db, { title: "TEST của 7", status: "published", visibility: "private", ownerId: 7 });
    const theirs = await seedExam(db, { title: "TEST của 8", status: "published", visibility: "private", ownerId: 8 });
    const pool = await seedExam(db, { title: "TEST kho chung", status: "published", visibility: "public", ownerId: 0 });
    const asTeacher = await Actions.bulkUpdateLibraryExams.handler(fakeCtx(db), {
      action: "public", ids: [mine, theirs, pool], teacherToken: TEACHER7_TOKEN,
    });
    expect(asTeacher).toEqual({ ok: true, changed: 1, skipped: 2, total: 3 });
    expect(await examState(db, theirs)).toEqual({ status: "published", visibility: "private" });
    const asAdmin = await Actions.bulkUpdateLibraryExams.handler(fakeCtx(db, true), { action: "public", ids: [theirs] });
    expect(asAdmin).toEqual({ ok: true, changed: 1, skipped: 0, total: 1 });
  });

  test("delete: xóa thật đề + câu hỏi của đề", async () => {
    const db = makeDb();
    const examId = await seedExam(db, { title: "TEST xóa" });
    const keepId = await seedExam(db, { title: "TEST giữ" });
    await db.insert(schema.libraryExamQuestions).values({
      examId, position: 1, questionType: "multiple_choice", level: 1,
      promptTex: "Tính $1+1$.", optionsJson: JSON.stringify(["1", "2", "3", "4"]), answerTex: "B",
    });
    const result = await Actions.bulkUpdateLibraryExams.handler(fakeCtx(db, true), { action: "delete", ids: [examId, 999] });
    expect(result).toEqual({ ok: true, changed: 1, skipped: 1, total: 2 });
    expect(await examState(db, examId)).toBeNull();
    expect(await examState(db, keepId)).not.toBeNull();
    const sqlite = (db as unknown as { $client: Database }).$client;
    expect(sqlite.query("SELECT COUNT(*) AS c FROM library_exam_questions WHERE exam_id = ?").get(examId)).toEqual({ c: 0 });
  });

  test("không ids không filter thì báo lỗi, không quét toàn bộ", async () => {
    const db = makeDb();
    await seedExam(db, { title: "TEST" });
    await expect(Actions.bulkUpdateLibraryExams.handler(fakeCtx(db, true), { action: "delete" })).rejects.toThrow("chọn");
  });
});

describe("đọc thư viện theo visibility", () => {
  test("khách chỉ thấy published+public của kho chung; GV thấy của mình + public của người khác", async () => {
    const db = makeDb();
    await seedTeachers(db);
    await seedExam(db, { title: "TEST kho public", status: "published", visibility: "public", ownerId: 0 });
    await seedExam(db, { title: "TEST kho private", status: "published", visibility: "private", ownerId: 0 });
    await seedExam(db, { title: "TEST kho draft", status: "draft", visibility: "private", ownerId: 0 });
    await seedExam(db, { title: "TEST 7 draft", status: "draft", visibility: "private", ownerId: 7 });
    await seedExam(db, { title: "TEST 8 public", status: "published", visibility: "public", ownerId: 8 });
    await seedExam(db, { title: "TEST 8 private", status: "published", visibility: "private", ownerId: 8 });

    const guest = await Actions.listExamLibrary.handler(fakeCtx(db), {});
    expect(guest.exams.map((exam) => exam.title)).toEqual(["TEST kho public"]);
    expect(guest.exams[0]?.visibility).toBe("public");

    const teacher = await Actions.listExamLibrary.handler(fakeCtx(db), { teacherToken: TEACHER7_TOKEN });
    expect(teacher.exams.map((exam) => exam.title).sort()).toEqual(["TEST 7 draft", "TEST 8 public", "TEST kho public"]);

    const admin = await Actions.listExamLibrary.handler(fakeCtx(db, true), {});
    expect(admin.exams).toHaveLength(6);
  });
});

describe("bulkUpdateBankQuestions", () => {
  test("approve không công khai; public bỏ qua nháp", async () => {
    const db = makeDb();
    const draftId = await seedBankQuestion(db);
    const approvedPrivate = await seedBankQuestion(db, { status: "approved", visibility: "private" });
    const approve = await Actions.bulkUpdateBankQuestions.handler(fakeCtx(db, true), { action: "approve", ids: [draftId, approvedPrivate] });
    expect(approve).toEqual({ ok: true, changed: 1, skipped: 1, total: 2 });
    expect(await bankState(db, draftId)).toEqual({ status: "approved", visibility: "private" });

    const draft2 = await seedBankQuestion(db);
    const toPublic = await Actions.bulkUpdateBankQuestions.handler(fakeCtx(db, true), { action: "public", ids: [draft2, draftId] });
    expect(toPublic).toEqual({ ok: true, changed: 1, skipped: 1, total: 2 });
    expect(await bankState(db, draft2)).toEqual({ status: "draft", visibility: "private" });
    expect(await bankState(db, draftId)).toEqual({ status: "approved", visibility: "public" });
  });

  test("filter-all theo trạng thái/bài học + quyền người khác skipped", async () => {
    const db = makeDb();
    await seedTeachers(db);
    for (let i = 0; i < 105; i++) await seedBankQuestion(db, { status: "approved", visibility: "private", ownerId: 7 });
    const theirs = await seedBankQuestion(db, { status: "approved", visibility: "private", ownerId: 8 });
    await seedBankQuestion(db, { status: "draft", visibility: "private", ownerId: 7 });
    // Giáo viên 7 chọn tất cả kết quả lọc: chỉ thấy câu của mình (câu
    // riêng tư của GV8 không nằm trong tập lọc), đổi đủ 105 câu.
    const result = await Actions.bulkUpdateBankQuestions.handler(fakeCtx(db), {
      action: "public", filter: { status: "approved", visibility: "private", grade: "Lớp 12" }, teacherToken: TEACHER7_TOKEN,
    });
    expect(result).toEqual({ ok: true, changed: 105, skipped: 0, total: 105 });
    expect(await bankState(db, theirs)).toEqual({ status: "approved", visibility: "private" });
    // Theo ids thì câu của người khác bị skipped.
    const byIds = await Actions.bulkUpdateBankQuestions.handler(fakeCtx(db), {
      action: "public", ids: [theirs], teacherToken: TEACHER7_TOKEN,
    });
    expect(byIds).toEqual({ ok: true, changed: 0, skipped: 1, total: 1 });
  });

  test("delete: câu đang nằm trong đề đã tạo bị skipped, câu còn lại xóa thật", async () => {
    const db = makeDb();
    const usedId = await seedBankQuestion(db, { status: "approved" });
    const freeId = await seedBankQuestion(db, { status: "approved" });
    const [exam] = await db.insert(schema.generatedExams).values({
      title: "TEST đề đã tạo", grade: "Lớp 12", durationMinutes: 90, versionCode: "TEST01", ownerId: 0,
    }).returning({ id: schema.generatedExams.id });
    await db.insert(schema.generatedExamQuestions).values({ examId: exam!.id, bankQuestionId: usedId, position: 1 });
    const result = await Actions.bulkUpdateBankQuestions.handler(fakeCtx(db, true), { action: "delete", ids: [usedId, freeId] });
    expect(result).toEqual({ ok: true, changed: 1, skipped: 1, total: 2 });
    expect(await bankState(db, usedId)).not.toBeNull();
    expect(await bankState(db, freeId)).toBeNull();
  });
});
