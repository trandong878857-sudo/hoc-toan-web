import { describe, expect, it } from "bun:test";
import { createMigratedTestDb } from "./testDb";
import { Actions } from "./actions";
import { ensureV34SchemaAndHygiene, handleOwnerCmsApiV35 } from "./sepayV34Extensions";
import { ensureClassroomV4SchemaAndSeed, getClassroomTwoZoneLobbyV4 } from "./classroomV4Service";
import { createLessonStudyPlayerActions } from "./lessonStudyPlayerService";

async function callCms(db: unknown, pathname: string, body?: Record<string, unknown>, qs = "") {
  const fullUrl = `http://localhost${pathname}${qs ? `?${qs}` : ""}`;
  const req = new Request(fullUrl, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const res = await handleOwnerCmsApiV35(req, new URL(fullUrl), pathname, db, "/tmp");
  const json: any = await res.json();
  if (res.status !== 200) console.error("CMS_ERR:", pathname, res.status, json);
  expect(res.status).toBe(200);
  return json;
}

describe("V6.0.1 — Thẻ Trên lớp cho HS chưa mua khóa & Admin sửa Video + Câu hỏi Đề trong Tuần Khóa học", () => {
  it("1. Học sinh miễn phí (0 khóa học) luôn có showClassTab = true và thấy đủ 6 khóa dẫn dắt ở Vùng 2 Sảnh Trên lớp", async () => {
    const { sqlite, db } = createMigratedTestDb();
    ensureV34SchemaAndHygiene(db);
    ensureClassroomV4SchemaAndSeed(sqlite as any, { force: true });
    const guestCtx = { viewer: undefined, db: () => db, invalidateQueries: () => undefined, blobs: { getUrl: async (k: string) => `/blobs/${k}` } } as any;
    const reg = await Actions.registerStudent.handler(guestCtx, {
      name: "Học Sinh Mới 0 Khóa", className: "12A1", email: "hs0khoa@test.vn", grade: "12", province: "Tây Ninh", schoolName: "THPT Lý Thường Kiệt", password: "Password123!",
    } as any);
    const dash = await Actions.getStudentDashboardBySession.handler(guestCtx, { sessionToken: reg.sessionToken });
    expect(dash.enrolled).toBe(false);
    expect(dash.profile.entitlements!.showClassTab).toBe(true);
    const lobby = getClassroomTwoZoneLobbyV4(sqlite as any, { studentGrade: "12", enrolledCourseIds: [] });
    expect(lobby.zone1ActiveCourses.length).toBe(0);
    expect(lobby.zone2DiscoverCourses.length).toBeGreaterThanOrEqual(6);
    sqlite.close();
  });

  it("2. Admin sửa trực tiếp Video bài giảng & Nội dung Câu hỏi + Video chữa ngay trong Bài/Tuần học của Khóa học và đồng bộ 1–1 sang Phòng học Học sinh", async () => {
    const { sqlite, db } = createMigratedTestDb();
    ensureV34SchemaAndHygiene(db);
    ensureClassroomV4SchemaAndSeed(sqlite as any, { force: true });
    const now = Date.now();
    // Seed a real bank lesson + bank question matching Lesson 1 of Toán 12
    const boot = await callCms(db, "/api/docx-shuffle/admin/cms/bootstrap");
    const g12Course = boot.courses.find((c: any) => c.productKind === "course_2tier" && /12/.test(c.title)) ?? boot.courses[0];
    expect(g12Course).toBeTruthy();

    const tree = await callCms(db, "/api/docx-shuffle/admin/cms/v4-course-tree", undefined, `courseId=${g12Course.id}`);
    const bp1 = tree.blueprints[0];
    expect(bp1).toBeTruthy();

    // Ensure at least one bank question exists for this lesson or blueprint mandatoryPack
    sqlite.prepare(`INSERT OR IGNORE INTO bank_lessons (owner_id, grade, chapter, title, created_at) VALUES (0, 'Lớp 12', 'Chương 1', ?, ?)`).run(bp1.title, now);
    const bqIns = sqlite.prepare(
      `INSERT INTO bank_questions (owner_id, grade, lesson, question_type, level, prompt_tex, options_json, answer_tex, explanation_tex, tags, status, visibility, audit_count, created_at, updated_at)
       VALUES (0, 'Lớp 12', ?, 'multiple_choice', 2, 'Câu gốc trước khi sửa: $y = x^3 - 3x$', '["$2$","$-2$","$0$","$1$"]', 'A', 'Lời giải cũ', 'kntt', 'approved', 'public', 2, ?, ?)`
    ).run(bp1.title, now, now);
    const seededQid = Number(bqIns.lastInsertRowid);

    const liveBefore = await callCms(db, "/api/docx-shuffle/admin/cms/v5-live-room-items", undefined, `courseId=${g12Course.id}&lessonId=${bp1.lessonId}`);
    expect(liveBefore.lessonId).toBeGreaterThan(0);
    const firstVidKey = liveBefore.videos[0]?.itemKey ?? "main:1";
    const targetQ = [...liveBefore.tier1Questions, ...liveBefore.tier2Questions][0] ?? { questionId: seededQid };

    // A) Admin edits Lesson Video title + URL inside the week/lesson
    const vidEditRes = await callCms(db, "/api/docx-shuffle/admin/cms/v5-update-room-item-content", {
      kind: "video",
      courseId: g12Course.id,
      lessonId: liveBefore.lessonId,
      blueprintId: bp1.id ?? 0,
      itemKey: firstVidKey,
      refId: liveBefore.videos[0]?.refId ?? 0,
      position: 1,
      title: "Bài 1 (ĐÃ CẬP NHẬT V6.0.1): Đơn điệu & Cực trị Hàm số — Bản Chưng Cất Mới",
      videoUrl: "https://drive.google.com/file/d/12xAIBpnABwBaz-rPe0wCMe79BGQ13RQb/view",
    });
    expect(vidEditRes.ok).toBe(true);

    // B) Admin edits Question prompt, options, answer, explanation & solution video inside the week/lesson
    const qEditRes = await callCms(db, "/api/docx-shuffle/admin/cms/v5-update-room-item-content", {
      kind: "question",
      courseId: g12Course.id,
      lessonId: liveBefore.lessonId,
      blueprintId: bp1.id ?? 0,
      questionId: targetQ.questionId,
      questionType: "multiple_choice",
      promptTex: "Câu hỏi ĐÃ SỬA TRONG TUẦN KHÓA HỌC: Cho hàm số $y = x^3 - 3x^2 + 4$. Giá trị cực đại $y_{\\text{CĐ}}$ bằng:",
      options: ["$y_{\\text{CĐ}} = 0$", "$y_{\\text{CĐ}} = 2$", "$y_{\\text{CĐ}} = 4$", "$y_{\\text{CĐ}} = -2$"],
      answerTex: "C",
      explanationTex: "Ta có $y' = 3x^2 - 6x = 0 \\Leftrightarrow x = 0$ (CĐ) hoặc $x = 2$ (CT). Suy ra $y_{\\text{CĐ}} = y(0) = 4$.",
      videoTitle: "Video thầy chữa Câu Cực trị hàm bậc ba (Mới cập nhật)",
      videoUrl: "/blobs/chua-cau-cuc-tri-v601.mp4",
    });
    expect(qEditRes.ok).toBe(true);

    // Verify immediately in Admin live-room-items AND in Student LessonStudyPlayer!
    const liveAfter = await callCms(db, "/api/docx-shuffle/admin/cms/v5-live-room-items", undefined, `courseId=${g12Course.id}&lessonId=${liveBefore.lessonId}`);
    expect(liveAfter.videos.some((v: any) => v.title.includes("ĐÃ CẬP NHẬT V6.0.1"))).toBe(true);
    const updatedQAdmin = [...liveAfter.tier1Questions, ...liveAfter.tier2Questions].find((q: any) => q.questionId === targetQ.questionId);
    expect(updatedQAdmin?.promptTex).toContain("ĐÃ SỬA TRONG TUẦN KHÓA HỌC");
    expect(updatedQAdmin?.answerTex).toBe("C");
    expect(updatedQAdmin?.videoUrl).toContain("chua-cau-cuc-tri-v601.mp4");

    const player = createLessonStudyPlayerActions(sqlite as any);
    const studentRoom = player.getLessonStudyRoom({ courseId: g12Course.id, lessonId: liveBefore.lessonId, tier: "sgk", ownerPreview: true });
    expect(JSON.stringify(studentRoom.step1Lecture)).toContain("12xAIBpnABwBaz-rPe0wCMe79BGQ13RQb");
    sqlite.close();
  });

  it("3. Admin gắn Đề kiểm tra vào Khóa học Cả năm (course_2tier) và sửa Nội dung Câu hỏi + Video chữa của từng câu trong Đề", async () => {
    const { sqlite, db } = createMigratedTestDb();
    ensureV34SchemaAndHygiene(db);
    ensureClassroomV4SchemaAndSeed(sqlite as any, { force: true });
    const boot = await callCms(db, "/api/docx-shuffle/admin/cms/bootstrap");
    const g12Course = boot.courses.find((c: any) => c.productKind === "course_2tier" && /12/.test(c.title)) ?? boot.courses[0];

    // Import a LaTeX exam directly attached to g12Course
    const rawTex = `
\\begin{ex}
Cho hàm số $y = 2x + 1$. Hệ số góc của đường thẳng là
\\choice
{\\True $2$}
{$1$}
{$-2$}
{$0$}
\\loigiai{Hệ số góc $k = 2$.}
\\end{ex}
`;
    const imp = await callCms(db, "/api/docx-shuffle/admin/cms/import-tex-exam", {
      title: "Đề Kiểm Tra Tuần 1 Chương 1 Toán 12", school: "THPT Chuyên Hoàng Lê Kha", province: "Tây Ninh", examType: "Kiểm tra tuần", grade: "12",
      rawTex, attachCourseId: g12Course.id, durationMinutes: 45,
    });
    expect(imp.questionCount).toBe(1);

    const slots = await callCms(db, "/api/docx-shuffle/admin/cms/course-slots", undefined, `courseId=${g12Course.id}`);
    expect(slots.slots.length).toBeGreaterThanOrEqual(1);
    const slot0 = slots.slots[slots.slots.length - 1];

    const eqBefore = await callCms(db, "/api/docx-shuffle/admin/cms/exam-questions", undefined, `sourceKind=${slot0.sourceKind}&examId=${slot0.examId}`);
    expect(eqBefore.questions.length).toBe(1);
    const q0 = eqBefore.questions[0];

    // Edit question content + answer + options + explanation
    await callCms(db, "/api/docx-shuffle/admin/cms/update-question-content", {
      libraryQuestionId: q0.libraryQuestionId,
      bankQuestionId: q0.bankQuestionId,
      questionType: "multiple_choice",
      promptTex: "Câu 1 (ĐÃ SỬA ĐỀ TUẦN 1): Đạo hàm của hàm số $y = x^4 - 2x^2 + 5$ tại $x = 2$ bằng:",
      options: ["$8$", "$16$", "$24$", "$12$"],
      answerTex: "C",
      explanationTex: "Ta có $y' = 4x^3 - 4x \\Rightarrow y'(2) = 32 - 8 = 24$. Chọn C.",
    });

    // Attach/update solution video for that exam question
    await callCms(db, "/api/docx-shuffle/admin/cms/upsert-question-video", {
      libraryQuestionId: q0.libraryQuestionId,
      bankQuestionId: q0.bankQuestionId,
      title: "Video chữa Câu 1 Đề Tuần 1 Chương 1 Toán 12",
      videoUrl: "/blobs/video-chua-de-tuan-1-cau-1.mp4",
    });

    const eqAfter = await callCms(db, "/api/docx-shuffle/admin/cms/exam-questions", undefined, `sourceKind=${slot0.sourceKind}&examId=${slot0.examId}`);
    expect(eqAfter.questions[0].promptTex).toContain("ĐÃ SỬA ĐỀ TUẦN 1");
    expect(eqAfter.questions[0].answerTex).toBe("C");
    expect(eqAfter.questions[0].video?.videoUrl).toContain("video-chua-de-tuan-1-cau-1.mp4");
    sqlite.close();
  });
});
