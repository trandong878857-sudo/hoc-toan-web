// Test đợt điều chỉnh phía học sinh (review 12/12/2026):
// P0 điểm/lịch sử thống nhất bài thư viện + đề luyện, củng cố/band cùng
// nguồn; kiểm tra công thức hỏng; P2 hộp thư thông báo.
// Chạy: bun test server/src/studentReview.test.ts
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as schema from "./schema";
import { Actions, formulaIssuesIn } from "./actions";
import type { Ctx } from "./standalone/shim";

function makeDb() {
  const sqlite = new Database(":memory:");
  const dir = join(import.meta.dir, "..", "..", "drizzle");
  for (const name of readdirSync(dir).filter((item) => item.endsWith(".sql")).sort()) {
    sqlite.exec(readFileSync(join(dir, name), "utf8"));
  }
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

describe("formulaIssuesIn", () => {
  test("chặn phân số/căn thiếu toán hạng và phép nhân thiếu toán hạng", () => {
    expect(formulaIssuesIn(String.raw`$\overline{x}=\dfrac{165+155}{}$`, "Lời giải").length).toBeGreaterThan(0);
    expect(formulaIssuesIn(String.raw`$AC=\sqrt{}$`, "Lời giải").length).toBeGreaterThan(0);
    expect(formulaIssuesIn(String.raw`$u_1 = \cdot + = 3$`, "Lời giải").length).toBeGreaterThan(0);
    expect(formulaIssuesIn(String.raw`$\frac{1}$`, "Đề bài").length).toBeGreaterThan(0);
  });
  test("không báo nhầm công thức đúng", () => {
    expect(formulaIssuesIn(String.raw`Cho $u_n = 2n + 1$ với $n \in \mathbb{N}^*$. $u_1=2\cdot 1+1=3$.`, "Đề bài")).toEqual([]);
    expect(formulaIssuesIn(String.raw`$x=\dfrac{\pi}{2}+k\pi$, $\cos(a+b)=\cos a\cos b-\sin a\sin b$`, "Đề bài")).toEqual([]);
    expect(formulaIssuesIn(String.raw`$\dfrac{\sqrt{6}}{5}$ và $\sqrt{x^2+1}$`, "Đề bài")).toEqual([]);
  });
});

describe("dashboard thống nhất điểm/lịch sử", () => {
  test("bài thư viện qua link + đề luyện trong app đều vào scores/attempts, band/củng cố cùng nguồn", async () => {
    const db = makeDb();
    const now = new Date("2026-12-12T15:46:00Z");
    await db.insert(schema.students).values({ id: 1, name: "TEST Học Sinh", className: "Lớp 12", accessCodeHash: "x", grade: "12", latestMathScore: 7, purpose: "exam", profileCompleted: true });
    await db.insert(schema.studentSessions).values({ studentId: 1, tokenHash: await sha256Hex("session-token-test-student-1"), expiresAt: new Date(Date.now() + 86400000) });
    await db.insert(schema.libraryExams).values({ id: 10, title: "ĐỀ THƯ VIỆN TEST", examType: "GK1", school: "THPT TEST", province: "Tây Ninh", schoolYear: "2026-2027", status: "published" });
    await db.insert(schema.generatedExams).values({ id: 20, title: "kiem tra gk1 TEST", grade: "Lớp 11", durationMinutes: 60, versionCode: "821", published: true });
    await db.insert(schema.examShareLinks).values({ id: 30, token: "tok-test", libraryExamId: 10, examId: null, durationMinutes: 60 });
    await db.insert(schema.libraryExamQuestions).values({ id: 40, examId: 10, position: 1, questionType: "multiple_choice", level: 1, promptTex: "Câu TEST $1+1$?", optionsJson: JSON.stringify(["1", "2", "3", "4"]), answerTex: "B", section: "PHẦN III" });
    await db.insert(schema.examAttempts).values({
      id: 50, linkId: 30, studentId: 1, questionOrderJson: "[40]", optionOrderJson: "[]",
      startedAt: now, deadlineAt: new Date(now.getTime() + 3600000), submittedAt: now,
      status: "submitted", scoreHundredths: 219, totalHundredths: 1000,
      resultsJson: JSON.stringify([{ questionId: 40, correct: false }]),
    });
    await db.insert(schema.bankQuestions).values({ id: 60, grade: "Lớp 11", lesson: "Bài 5: Dãy số", questionType: "multiple_choice", level: 1, promptTex: "Cho $u_n=2n+1$", optionsJson: JSON.stringify(["5", "1", "3", "2"]), answerTex: "C" });
    await db.insert(schema.studentExamAnswers).values({ studentId: 1, examId: 20, bankQuestionId: 60, correct: true, createdAt: now });

    const dash = await Actions.getStudentDashboardBySession.handler(fakeCtx(db), { sessionToken: "session-token-test-student-1" });
    const titles = dash.scores.map((item) => item.testName);
    expect(titles).toContain("ĐỀ THƯ VIỆN TEST");
    expect(titles).toContain("kiem tra gk1 TEST");
    expect(dash.scores.find((item) => item.testName === "ĐỀ THƯ VIỆN TEST")).toMatchObject({ score: 2.19, maxScore: 10, source: "Thư viện đề thi" });
    expect(dash.attempts.length).toBe(2);
    expect(dash.attempts.map((item) => item.source).sort()).toEqual(["Thư viện đề thi", "Đề luyện"]);
    expect(dash.band).toBe("Khá");
    // Sai 1/1 ở Phần III chưa đủ ngưỡng củng cố (tối thiểu 3 câu) — cùng
    // nguồn với thẻ gợi ý nên không mâu thuẫn.
    expect(dash.weakTopics).toEqual([]);
  });
});

describe("hộp thư thông báo", () => {
  test("giáo viên gửi thông báo lớp thì học sinh đã vào lớp đọc được trong hộp thư", async () => {
    const db = makeDb();
    await db.insert(schema.students).values({ id: 1, name: "TEST Học Sinh", className: "12A1", accessCodeHash: "x" });
    await db.insert(schema.studentSessions).values({ studentId: 1, tokenHash: await sha256Hex("session-token-test-student-1"), expiresAt: new Date(Date.now() + 86400000) });
    await db.insert(schema.courses).values({ id: 5, title: "Lớp TEST", grade: "Lớp 12", status: "published" });
    await db.insert(schema.classMemberships).values({ courseId: 5, studentId: 1, status: "approved" });
    const sent = await Actions.announceToClass.handler(fakeCtx(db, true), { courseId: 5, title: "TEST thông báo", body: "Nội dung TEST" });
    expect(sent.ok).toBe(true);
    const inbox = await Actions.listMyAnnouncements.handler(fakeCtx(db), { sessionToken: "session-token-test-student-1" });
    expect(inbox.announcements.length).toBe(1);
    expect(inbox.announcements[0]).toMatchObject({ title: "TEST thông báo", body: "Nội dung TEST", courseTitle: "Lớp TEST" });
  });
});
