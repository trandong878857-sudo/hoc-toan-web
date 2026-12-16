// Chia sẻ đề giữa các giáo viên (đa giáo viên Giai đoạn 2 — fork): test
// phía máy chủ trên BẢN SAO của DB live (KHÔNG BAO GIỜ chạm app.db thật).
//
// Cách chạy: bun test server/src/examSharing.test.ts
// Bản sao nguồn là /tmp/exam-sharing-test.db (rsync từ debian-2 sau khi
// checkpoint WAL); mỗi lần chạy test copy nó sang
// /tmp/exam-sharing-test-run.db rồi áp migration 0040 lên bản chạy đó.
// Giáo viên thử được tạo trong bản chạy, không dính tới dữ liệu thật.
import { describe, expect, test, beforeAll } from "bun:test";
import { copyFileSync, readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { asc, eq } from "drizzle-orm";
import * as schema from "./schema";
import { Actions, isShareCodeTaken } from "./actions";
import type { Ctx } from "./standalone/shim";

const SOURCE_DB = "/tmp/exam-sharing-test.db";
const HAS_SOURCE_DB = existsSync(SOURCE_DB);
const describeWithSourceDb = describe.skipIf(!HAS_SOURCE_DB);
const RUN_DB = "/tmp/exam-sharing-test-run.db";
const MIGRATION = new URL("../../drizzle/0040_exam_share_codes.sql", import.meta.url);

const TEACHER_TOKEN = "GVTHU-TEST-TOKEN-123456";
const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;

let sqlite: Database;
let db: ReturnType<typeof drizzle<typeof schema>>;

function fakeCtx(viewer: Ctx["viewer"]): Ctx {
  return {
    slug: "exam-sharing-test",
    invocationId: "test",
    spaceDir: "/tmp",
    db: (() => db) as unknown as Ctx["db"],
    viewer,
    blobs: {} as unknown as Ctx["blobs"],
    agent: {} as unknown as Ctx["agent"],
    inference: {} as unknown as Ctx["inference"],
    tool: {} as unknown as Ctx["tool"],
    emit: () => {},
    invalidateQueries: () => {},
    executePrivileged: (async () => { throw new Error("privileged not used in this test"); }) as unknown as Ctx["executePrivileged"],
  } as unknown as Ctx;
}

const ownerCtx = () => fakeCtx({ kind: "local", isOwner: true });
const teacherCtx = () => fakeCtx(undefined);

let teacherId = 0;

beforeAll(async () => {
  if (!HAS_SOURCE_DB) return; // Thiếu DB mẫu thì các describe bên dưới tự skip.
  copyFileSync(SOURCE_DB, RUN_DB);
  sqlite = new Database(RUN_DB);
  sqlite.exec("PRAGMA foreign_keys=ON");
  // Áp migration 0040 lên bản chạy (chia theo mốc statement-breakpoint
  // như cách drizzle chạy file migration; bỏ các dòng chú thích trong mỗi
  // đoạn, chỉ giữ câu lệnh).
  const sql = readFileSync(MIGRATION, "utf-8");
  for (const statement of sql.split("--> statement-breakpoint")) {
    const body = statement.split("\n").filter((line) => !line.trim().startsWith("--")).join("\n").trim();
    if (body) sqlite.exec(body);
  }
  db = drizzle(sqlite, { schema });
  // Giáo viên thử + phiên đăng nhập (token băm SHA-256 hex như
  // teacherBySessionToken vẫn tra).
  const [teacher] = await db.insert(schema.teachers).values({
    name: "Giáo viên thử", email: "gv-thu@example.com", school: "THPT Thử", status: "approved",
  }).returning({ id: schema.teachers.id });
  if (!teacher) throw new Error("Không tạo được giáo viên thử.");
  teacherId = teacher.id;
  const tokenHash = createHash("sha256").update(TEACHER_TOKEN).digest("hex");
  await db.insert(schema.teacherSessions).values({
    teacherId, tokenHash, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
  });
});

describeWithSourceDb("migration 0040", () => {
  test("thêm đúng 4 cột + 2 index duy nhất từng phần, không đụng khóa ngoại", () => {
    const columns = sqlite.query("SELECT name FROM pragma_table_info('library_exams')").all() as { name: string }[];
    const names = new Set(columns.map((row) => row.name));
    expect(names.has("share_code")).toBe(true);
    expect(names.has("forked_from_exam_id")).toBe(true);
    expect(names.has("forked_from_kind")).toBe(true);
    const generatedColumns = sqlite.query("SELECT name FROM pragma_table_info('generated_exams')").all() as { name: string }[];
    expect(new Set(generatedColumns.map((row) => row.name)).has("share_code")).toBe(true);
    const indexes = sqlite.query("SELECT name, sql FROM sqlite_master WHERE type='index' AND name LIKE '%share_code%'").all() as { name: string; sql: string }[];
    expect(indexes.map((row) => row.name).sort()).toEqual(["generated_exams_share_code_unique", "library_exams_share_code_unique"]);
    for (const index of indexes) expect(index.sql).toContain("WHERE");
    const violations = sqlite.query("PRAGMA foreign_key_check").all();
    expect(violations).toEqual([]);
  });
});

describeWithSourceDb("mã chia sẻ", () => {
  test("đặt mã cho đề thư viện: mã 6 ký tự, gọi lại giữ nguyên, đổi mã khác đi, tắt mã xong", async () => {
    const first = await Actions.setExamShareCode.handler(ownerCtx(), { examKind: "library", examId: 3 });
    expect(first.shareCode).toMatch(CODE_RE);
    const again = await Actions.setExamShareCode.handler(ownerCtx(), { examKind: "library", examId: 3 });
    expect(again.shareCode).toBe(first.shareCode);
    const regenerated = await Actions.setExamShareCode.handler(ownerCtx(), { examKind: "library", examId: 3, regenerate: true });
    expect(regenerated.shareCode).toMatch(CODE_RE);
    expect(regenerated.shareCode).not.toBe(first.shareCode);
    const cleared = await Actions.setExamShareCode.handler(ownerCtx(), { examKind: "library", examId: 3, clear: true });
    expect(cleared.shareCode).toBeNull();
    await expect(Actions.previewExamByShareCode.handler(teacherCtx(), { code: first.shareCode!, teacherToken: TEACHER_TOKEN })).rejects.toThrow("Mã chia sẻ không đúng");
  });

  test("mã của đề đã tạo khác mã của đề thư viện; index UNIQUE chặn mã trùng trong cùng bảng", async () => {
    const library = await Actions.setExamShareCode.handler(ownerCtx(), { examKind: "library", examId: 3 });
    const generated = await Actions.setExamShareCode.handler(ownerCtx(), { examKind: "generated", examId: 1 });
    expect(library.shareCode).toMatch(CODE_RE);
    expect(generated.shareCode).toMatch(CODE_RE);
    expect(generated.shareCode).not.toBe(library.shareCode);
    // Index UNIQUE từng phần: chèn trùng mã trong cùng bảng phải lỗi
    // (dùng drizzle để created_at/updated_at được điền mặc định).
    await expect((async () => {
      await db.insert(schema.libraryExams).values({
        title: "trùng mã", examType: "HK1", school: "", province: "", schoolYear: "2026–2027",
        status: "draft", ownerId: 0, shareCode: library.shareCode,
      });
    })()).rejects.toThrow(/UNIQUE constraint failed/);
    // Hai đề khác bảng vẫn gán mã khác nhau qua action (bộ sinh kiểm tra
    // cả hai bảng) — đặt thêm mã cho đề đã tạo thứ hai và đề thư viện
    // thứ nhất rồi kiểm tra không trùng.
    const second = await Actions.setExamShareCode.handler(ownerCtx(), { examKind: "generated", examId: 17 });
    expect(second.shareCode).not.toBe(library.shareCode);
    expect(second.shareCode).not.toBe(generated.shareCode);
  });

  test("isShareCodeTaken kiểm tra chéo cả hai bảng", async () => {
    const ctx = ownerCtx();
    expect(await isShareCodeTaken(ctx, "ZZZZ99")).toBe(false);
    // Gán mã cố định vào đề đã tạo rồi kiểm tra: phải thấy là "đã có".
    await db.update(schema.generatedExams).set({ shareCode: "ZZZZ99" }).where(eq(schema.generatedExams.id, 1));
    expect(await isShareCodeTaken(ctx, "ZZZZ99")).toBe(true);
    // Gán mã cố định khác vào đề thư viện rồi kiểm tra.
    await db.update(schema.libraryExams).set({ shareCode: "YYYY88" }).where(eq(schema.libraryExams.id, 1));
    expect(await isShareCodeTaken(ctx, "YYYY88")).toBe(true);
    expect(await isShareCodeTaken(ctx, "XXXX77")).toBe(false);
    // Dọn mã gán tay để các test sau không bị ảnh hưởng.
    await db.update(schema.generatedExams).set({ shareCode: null }).where(eq(schema.generatedExams.id, 1));
    await db.update(schema.libraryExams).set({ shareCode: null }).where(eq(schema.libraryExams.id, 1));
  });

  test("giáo viên khác không đặt được mã cho đề của chủ sở hữu", async () => {
    await expect(Actions.setExamShareCode.handler(teacherCtx(), { examKind: "library", examId: 3, teacherToken: TEACHER_TOKEN })).rejects.toThrow("Không tìm thấy dữ liệu");
  });
});

describeWithSourceDb("xem trước + fork", () => {
  test("xem trước đề thư viện: đủ thông tin, không lộ câu hỏi; mã sai báo rõ", async () => {
    const { shareCode } = await Actions.setExamShareCode.handler(ownerCtx(), { examKind: "library", examId: 3 });
    const preview = await Actions.previewExamByShareCode.handler(teacherCtx(), { code: shareCode!, teacherToken: TEACHER_TOKEN });
    expect(preview.kind).toBe("library");
    expect(preview.examId).toBe(3);
    expect(preview.title).toBe("đề thi thử VACT lần 1");
    expect(preview.questionCount).toBe(90);
    expect(preview.ownerName.length).toBeGreaterThan(0);
    expect("questions" in preview).toBe(false);
    await expect(Actions.previewExamByShareCode.handler(teacherCtx(), { code: "XXXXXX", teacherToken: TEACHER_TOKEN })).rejects.toThrow("Mã chia sẻ không đúng");
  });

  test("fork đề thư viện sao chép đủ 90 câu, đúng vị trí và nội dung", async () => {
    const { shareCode } = await Actions.setExamShareCode.handler(ownerCtx(), { examKind: "library", examId: 3 });
    const forked = await Actions.forkExamByShareCode.handler(teacherCtx(), { code: shareCode!, teacherToken: TEACHER_TOKEN });
    expect(forked.questionCount).toBe(90);
    const [exam] = await db.select().from(schema.libraryExams).where(eq(schema.libraryExams.id, forked.libraryExamId));
    expect(exam).toBeDefined();
    expect(exam!.ownerId).toBe(teacherId);
    expect(exam!.title).toBe("đề thi thử VACT lần 1");
    expect(exam!.status).toBe("published");
    expect(exam!.forkedFromExamId).toBe(3);
    expect(exam!.forkedFromKind).toBe("library");
    expect(exam!.shareCode).toBeNull();
    const sourceQuestions = await db.select().from(schema.libraryExamQuestions).where(eq(schema.libraryExamQuestions.examId, 3)).orderBy(asc(schema.libraryExamQuestions.position));
    const forkedQuestions = await db.select().from(schema.libraryExamQuestions).where(eq(schema.libraryExamQuestions.examId, forked.libraryExamId)).orderBy(asc(schema.libraryExamQuestions.position));
    expect(forkedQuestions).toHaveLength(90);
    for (let i = 0; i < 90; i++) {
      const source = sourceQuestions[i]!;
      const copy = forkedQuestions[i]!;
      expect(copy.position).toBe(source.position);
      expect(copy.questionType).toBe(source.questionType);
      expect(copy.level).toBe(source.level);
      expect(copy.promptTex).toBe(source.promptTex);
      expect(copy.optionsJson).toBe(source.optionsJson);
      expect(copy.answerTex).toBe(source.answerTex);
      expect(copy.explanationTex).toBe(source.explanationTex);
      expect(copy.notes).toBe(source.notes);
      expect(copy.section).toBe(source.section);
      expect(copy.id).not.toBe(source.id);
    }
  });

  test("fork đề đã tạo 821: câu từ ngân hàng được giữ nguyên, ghi chú = bài học", async () => {
    const { shareCode } = await Actions.setExamShareCode.handler(ownerCtx(), { examKind: "generated", examId: 1 });
    const forked = await Actions.forkExamByShareCode.handler(teacherCtx(), { code: shareCode!, teacherToken: TEACHER_TOKEN });
    expect(forked.questionCount).toBe(7);
    const [exam] = await db.select().from(schema.libraryExams).where(eq(schema.libraryExams.id, forked.libraryExamId));
    expect(exam).toBeDefined();
    expect(exam!.ownerId).toBe(teacherId);
    expect(exam!.examType).toBe("Đề chia sẻ");
    expect(exam!.school).toBe("THPT Thử");
    expect(exam!.status).toBe("published");
    expect(exam!.forkedFromExamId).toBe(1);
    expect(exam!.forkedFromKind).toBe("generated");
    const sourceRows = await db.select({
      position: schema.generatedExamQuestions.position,
      questionType: schema.bankQuestions.questionType,
      level: schema.bankQuestions.level,
      lesson: schema.bankQuestions.lesson,
      promptTex: schema.bankQuestions.promptTex,
      optionsJson: schema.bankQuestions.optionsJson,
      answerTex: schema.bankQuestions.answerTex,
      explanationTex: schema.bankQuestions.explanationTex,
    }).from(schema.generatedExamQuestions)
      .innerJoin(schema.bankQuestions, eq(schema.generatedExamQuestions.bankQuestionId, schema.bankQuestions.id))
      .where(eq(schema.generatedExamQuestions.examId, 1))
      .orderBy(asc(schema.generatedExamQuestions.position));
    const forkedQuestions = await db.select().from(schema.libraryExamQuestions).where(eq(schema.libraryExamQuestions.examId, forked.libraryExamId)).orderBy(asc(schema.libraryExamQuestions.position));
    expect(forkedQuestions).toHaveLength(sourceRows.length);
    for (let i = 0; i < sourceRows.length; i++) {
      const source = sourceRows[i]!;
      const copy = forkedQuestions[i]!;
      expect(copy.position).toBe(source.position);
      expect(copy.questionType).toBe(source.questionType);
      expect(copy.level).toBe(source.level);
      expect(copy.promptTex).toBe(source.promptTex);
      expect(copy.optionsJson).toBe(source.optionsJson);
      expect(copy.answerTex).toBe(source.answerTex);
      expect(copy.explanationTex).toBe(source.explanationTex);
      expect(copy.notes).toBe(source.lesson);
      expect(copy.section).toBe("");
    }
  });
});

describeWithSourceDb("phạm vi kết quả theo thầy", () => {
  test("mỗi thầy chỉ thấy link và kết quả của link mình tạo", async () => {
    // Giáo viên thử fork đề thư viện rồi tạo link cho bản sao của mình.
    const { shareCode } = await Actions.setExamShareCode.handler(ownerCtx(), { examKind: "library", examId: 1 });
    const forked = await Actions.forkExamByShareCode.handler(teacherCtx(), { code: shareCode!, teacherToken: TEACHER_TOKEN });
    const config = { shuffleQuestions: true, shuffleOptions: true, monitorTabSwitch: true, maxTabSwitches: null, openAt: null, closeAt: null, durationMinutes: 90, resultVisibility: "immediate" as const, showAnswers: true, hideWrongAnswers: false, accessMode: "open" as const };
    const teacherLink = await Actions.createExamShareLink.handler(teacherCtx(), { libraryExamId: forked.libraryExamId, config, teacherToken: TEACHER_TOKEN });
    // Chủ sở hữu tạo một link cho đề gốc.
    const ownerLink = await Actions.createExamShareLink.handler(ownerCtx(), { libraryExamId: 1, config });
    // Một lượt làm bài khách trên link của giáo viên thử + một lượt trên
    // link của chủ sở hữu (chèn trực tiếp — luồng bắt đầu lượt đã kiểm
    // riêng ở migration 0038/0039).
    await db.insert(schema.examAttempts).values({
      linkId: teacherLink.linkId, studentId: null, guestName: "Học sinh thầy thử", guestClass: "12A1",
      questionOrderJson: "[]", optionOrderJson: "[]", startedAt: new Date(), deadlineAt: new Date(Date.now() + 90 * 60 * 1000),
      status: "submitted", scoreHundredths: 800, totalHundredths: 1000, resultsJson: "[]",
    });
    await db.insert(schema.examAttempts).values({
      linkId: ownerLink.linkId, studentId: null, guestName: "Học sinh thầy Đông", guestClass: "12A2",
      questionOrderJson: "[]", optionOrderJson: "[]", startedAt: new Date(), deadlineAt: new Date(Date.now() + 90 * 60 * 1000),
      status: "submitted", scoreHundredths: 900, totalHundredths: 1000, resultsJson: "[]",
    });
    // Giáo viên thử chỉ thấy link của mình.
    const teacherLinks = await Actions.listExamShareLinks.handler(teacherCtx(), { teacherToken: TEACHER_TOKEN });
    expect(teacherLinks.links.map((link) => link.linkId)).toContain(teacherLink.linkId);
    expect(teacherLinks.links.map((link) => link.linkId)).not.toContain(ownerLink.linkId);
    // Kết quả link của mình: thấy đúng học sinh của mình.
    const ownResults = await Actions.getExamLinkResults.handler(teacherCtx(), { linkId: teacherLink.linkId, teacherToken: TEACHER_TOKEN });
    expect(ownResults.results).toHaveLength(1);
    expect(ownResults.results[0]!.studentName).toBe("Học sinh thầy thử");
    // Kết quả link của chủ sở hữu: bị chặn.
    await expect(Actions.getExamLinkResults.handler(teacherCtx(), { linkId: ownerLink.linkId, teacherToken: TEACHER_TOKEN })).rejects.toThrow("Không tìm thấy dữ liệu");
    // Chủ sở hữu thấy link của mình và KHÔNG thấy link của giáo viên thử.
    const ownerLinks = await Actions.listExamShareLinks.handler(ownerCtx(), {});
    expect(ownerLinks.links.map((link) => link.linkId)).toContain(ownerLink.linkId);
    expect(ownerLinks.links.map((link) => link.linkId)).not.toContain(teacherLink.linkId);
  });
});
