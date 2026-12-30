import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { sql } from "drizzle-orm";
import {
  saveSiteComplianceConfig,
  getSiteComplianceConfig,
} from "./complianceService";
import {
  assertStudentCanAccessProtectedShareLink,
  buildDynamicRobotsTxt,
  buildDynamicSitemapXml,
  claimPaidShowroomOrderSession,
  createShowroomOrder,
  ensureCommercialShowroomSchema,
  fulfillShowroomOrderSideEffects,
  getCourseCommercialWorkspace,
  getPublicShowroomCatalog,
  getShowroomInstantPreview,
  groupQuestionsBySharedStem,
  linkExamToCoursePackSlot,
  persistClonedNumberSwapExam,
  previewShowroomCheckout,
  resolveBankQuestionSolutionVideos,
  resolveUnifiedOwnerBank,
  broadcastExamAlertAdmin,
  buildExamAlertUnsubscribeToken,
  getExamAlertSubscribersOverviewAdmin,
  processDueExamRegistrationAlerts,
  subscribeExamRegistrationAlert,
  unsubscribeExamAlertByToken,
  verifySolutionVideoStreamSignature,
  type SourceQuestionForSwap,
  type SwappedQuestionDraft,
} from "./commercialShowroomService";

function createTestDb() {
  process.env.SMTP_TEST_MODE = "1";
  const sqlite = new Database(":memory:");
  const db = drizzle(sqlite);

  sqlite.exec(`
    CREATE TABLE courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      grade TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price_vnd INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'draft',
      owner_id INTEGER NOT NULL DEFAULT 0,
      class_code TEXT,
      auto_approve INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE lessons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      position INTEGER NOT NULL DEFAULT 0,
      duration_minutes INTEGER NOT NULL DEFAULT 0,
      video_blob_key TEXT,
      video_url TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lesson_id INTEGER NOT NULL,
      prompt TEXT NOT NULL,
      option_a TEXT NOT NULL,
      option_b TEXT NOT NULL,
      option_c TEXT NOT NULL,
      option_d TEXT NOT NULL,
      correct_index INTEGER NOT NULL,
      explanation TEXT NOT NULL DEFAULT '',
      topic TEXT NOT NULL DEFAULT '',
      position INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      learner_name TEXT NOT NULL,
      learner_email TEXT NOT NULL,
      amount_vnd INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      order_code TEXT,
      expires_at INTEGER,
      claimed_paid_at INTEGER,
      sepay_transaction_id TEXT,
      activation_code_id INTEGER,
      paid_via TEXT NOT NULL DEFAULT 'sepay',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE teacher_payment_instructions (
      teacher_id INTEGER PRIMARY KEY,
      payment_instructions TEXT NOT NULL DEFAULT '',
      bank_name TEXT NOT NULL DEFAULT '',
      bank_bin TEXT NOT NULL DEFAULT '',
      bank_account_number TEXT NOT NULL DEFAULT '',
      bank_account_holder TEXT NOT NULL DEFAULT '',
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      class_name TEXT NOT NULL DEFAULT '',
      email TEXT UNIQUE,
      access_code_hash TEXT NOT NULL UNIQUE,
      password_hash TEXT,
      owner_id INTEGER NOT NULL DEFAULT 0,
      grade TEXT NOT NULL DEFAULT '',
      commitment_completed INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE student_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE course_enrollments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL,
      activation_code_id INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE quiz_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      lesson_id INTEGER NOT NULL,
      score INTEGER NOT NULL,
      total INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE bank_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      grade TEXT NOT NULL,
      lesson TEXT NOT NULL,
      question_type TEXT NOT NULL,
      level INTEGER NOT NULL,
      prompt_tex TEXT NOT NULL,
      options_json TEXT NOT NULL DEFAULT '[]',
      answer_tex TEXT NOT NULL DEFAULT '',
      explanation_tex TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'approved',
      visibility TEXT NOT NULL DEFAULT 'public',
      shared_stem_tex TEXT NOT NULL DEFAULT '',
      has_casio_guide INTEGER NOT NULL DEFAULT 0,
      casio_skill_codes TEXT NOT NULL DEFAULT '[]',
      owner_id INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE solution_videos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'solution',
      track TEXT NOT NULL DEFAULT '',
      summary TEXT NOT NULL DEFAULT '',
      question_tex TEXT NOT NULL DEFAULT '',
      bank_lesson_id INTEGER,
      visibility TEXT NOT NULL DEFAULT 'public',
      bank_question_id INTEGER,
      owner_id INTEGER NOT NULL DEFAULT 0,
      video_blob_key TEXT,
      video_url TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE generated_exams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      matrix_id INTEGER,
      title TEXT NOT NULL,
      grade TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL,
      version_code TEXT NOT NULL,
      published INTEGER NOT NULL DEFAULT 0,
      owner_id INTEGER NOT NULL DEFAULT 0,
      lineage_kind TEXT,
      practice_lesson TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );
    CREATE TABLE generated_exam_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER NOT NULL,
      bank_question_id INTEGER NOT NULL,
      position INTEGER NOT NULL,
      option_order_json TEXT NOT NULL DEFAULT '[]'
    );
    CREATE TABLE exam_share_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER,
      library_exam_id INTEGER,
      token TEXT NOT NULL UNIQUE,
      enabled INTEGER NOT NULL DEFAULT 1,
      shuffle_questions INTEGER NOT NULL DEFAULT 1,
      shuffle_options INTEGER NOT NULL DEFAULT 1,
      monitor_tab_switch INTEGER NOT NULL DEFAULT 1,
      duration_minutes INTEGER,
      result_visibility TEXT NOT NULL DEFAULT 'immediate',
      show_answers INTEGER NOT NULL DEFAULT 1,
      hide_wrong_answers INTEGER NOT NULL DEFAULT 0,
      access_mode TEXT NOT NULL DEFAULT 'registered',
      formula_gate_mode TEXT NOT NULL DEFAULT 'off',
      is_self_service INTEGER NOT NULL DEFAULT 0,
      owner_id INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
  `);

  ensureCommercialShowroomSchema(db);
  return { sqlite, db };
}

const TEST_LIVE_LEGAL_FIELDS = {
  legalName: "HỘ KINH DOANH HỌC GÌ HỌC ĐI",
  registrationNumber: "41Q8045123",
  taxCode: "8123456789",
  registeredAddress: "TP.HCM",
  representativeName: "Trần Vương Lập Đông",
  contactPhone: "0909123456",
  contactEmail: "hotro@hocgihocdi.online",
} as const;

describe("Commercial Showroom V3 — 4 kỳ thi và khóa học cả năm", () => {
  test("1. Khởi tạo 4 thẻ đề = 4 kỳ thi và đồng bộ ngân hàng Owner", () => {
    const { db } = createTestDb();
    // Khách thường chưa thấy gói draft
    const publicCat = getPublicShowroomCatalog(db, { ownerPreview: false });
    expect(publicCat.examPacks.length).toBe(4);

    // Owner thấy đúng 4 thẻ đề theo thứ tự TN, V-ACT, H-SCA, SAT
    const adminCat = getPublicShowroomCatalog(db, { ownerPreview: true });
    expect(adminCat.tripwireCard?.priceVnd).toBe(39000);
    expect(adminCat.examPacks.map((p) => p.priceVnd)).toEqual([199000, 299000, 249000, 399000]);
    expect(adminCat.twoTierCourses[0]?.priceVnd).toBe(249000);
    expect(adminCat.twoTierCourses[0]?.advancedPriceVnd).toBe(399000);
    expect(adminCat.bundles.map((b) => b.priceVnd)).toEqual([399000, 449000, 499000, 649000]);

    // Lưu ngân hàng ở Compliance tự đồng bộ sang teacher_payment_instructions(teacher_id=0)
    saveSiteComplianceConfig(db, {
      ...TEST_LIVE_LEGAL_FIELDS,
      commerceMode: "live",
      bankBin: "970422",
      bankName: "MB Bank",
      bankAccountNumber: "0987654321",
      bankAccountHolder: "TRAN VUONG LAP DONG",
    });
    const bank = resolveUnifiedOwnerBank(db);
    expect(bank.configured).toBe(true);
    expect(bank.bankBin).toBe("970422");
    expect(bank.accountNumber).toBe("0987654321");
    expect(getSiteComplianceConfig(db).bankBin).toBe("970422");
  });

  test("2. Nhân bản Đề Song Sinh đổi số 1-1 bảo toàn cụm sharedStemTex & tự động kế thừa Video câu chốt điểm", () => {
    const { sqlite, db } = createTestDb();
    const now = Date.now();
    // Tạo 3 câu: câu 1 dễ (không video), câu 2 & 3 dùng chung sharedStemTex và câu 2 có video thầy chữa
    sqlite.exec(`
      INSERT INTO bank_questions (id, grade, lesson, question_type, level, prompt_tex, options_json, answer_tex, explanation_tex, shared_stem_tex, created_at, updated_at)
      VALUES
        (101, 'Lớp 12', 'C1 · B1', 'multiple_choice', 1, 'Đạo hàm của $y=x^2$ là', '["$2x$","$x$","$2$","$x^2$"]', 'A', 'Áp dụng công thức cơ bản.', '', ${now}, ${now}),
        (102, 'Lớp 12', 'C1 · B2', 'multiple_choice', 3, 'Giá trị cực đại của hàm số đã cho là', '["4","2","0","-2"]', 'A', 'Lập bảng biến thiên.', 'Cho hàm số $f(x) = -x^3 + 3x + 2$.', ${now}, ${now}),
        (103, 'Lớp 12', 'C1 · B2', 'short_answer', 3, 'Hoành độ điểm cực tiểu của hàm số đã cho bằng bao nhiêu?', '[]', '-1', 'Giải $f''(x)=0$ tại $x=-1$.', 'Cho hàm số $f(x) = -x^3 + 3x + 2$.', ${now}, ${now});

      INSERT INTO solution_videos (id, title, kind, bank_question_id, video_url, created_at, updated_at)
      VALUES (501, 'Video chữa câu chốt điểm Cực trị', 'solution', 102, '/casio-videos/sample.mp4', ${now}, ${now});
    `);

    const sources: SourceQuestionForSwap[] = [
      {
        sourceBankQuestionId: 101,
        position: 1,
        grade: "Lớp 12",
        lesson: "C1 · B1",
        questionType: "multiple_choice",
        level: 1,
        promptTex: "Đạo hàm của $y=x^2$ là",
        sharedStemTex: "",
        options: ["$2x$", "$x$", "$2$", "$x^2$"],
        answerTex: "A",
        explanationTex: "Cơ bản.",
        casioSkillCodesJson: "[]",
      },
      {
        sourceBankQuestionId: 102,
        position: 2,
        grade: "Lớp 12",
        lesson: "C1 · B2",
        questionType: "multiple_choice",
        level: 3,
        promptTex: "Giá trị cực đại của hàm số đã cho là",
        sharedStemTex: "Cho hàm số $f(x) = -x^3 + 3x + 2$.",
        options: ["4", "2", "0", "-2"],
        answerTex: "A",
        explanationTex: "Lập BBT.",
        casioSkillCodesJson: "[]",
      },
      {
        sourceBankQuestionId: 103,
        position: 3,
        grade: "Lớp 12",
        lesson: "C1 · B2",
        questionType: "short_answer",
        level: 3,
        promptTex: "Hoành độ điểm cực tiểu của hàm số đã cho bằng bao nhiêu?",
        sharedStemTex: "Cho hàm số $f(x) = -x^3 + 3x + 2$.",
        options: [],
        answerTex: "-1",
        explanationTex: "x = -1.",
        casioSkillCodesJson: "[]",
      },
    ];

    // Kiểm tra gom cụm sharedStemTex: câu 2 và 3 phải vào chung 1 cụm
    const clusters = groupQuestionsBySharedStem(sources);
    expect(clusters.length).toBe(2);
    expect(clusters[1]?.length).toBe(2);

    const adminCat = getPublicShowroomCatalog(db, { ownerPreview: true });
    const pack7PlusId = adminCat.examPacks[0]!.id;

    const swapped: SwappedQuestionDraft[] = [
      {
        sourceBankQuestionId: 101,
        position: 1,
        promptTex: "Đạo hàm của $y=x^3$ là",
        sharedStemTex: "",
        options: ["$3x^2$", "$x^2$", "$3x$", "$x^3$"],
        answerTex: "A",
        explanationTex: "$(x^3)' = 3x^2$.",
      },
      {
        sourceBankQuestionId: 102,
        position: 2,
        promptTex: "Giá trị cực đại của hàm số đã cho là",
        sharedStemTex: "Cho hàm số $f(x) = -x^3 + 3x + 5$.",
        options: ["7", "5", "3", "1"],
        answerTex: "A",
        explanationTex: "Tại $x=1$, $f(1)=7$.",
      },
      {
        sourceBankQuestionId: 103,
        position: 3,
        promptTex: "Hoành độ điểm cực tiểu của hàm số đã cho bằng bao nhiêu?",
        sharedStemTex: "Cho hàm số $f(x) = -x^3 + 3x + 5$.",
        options: [],
        answerTex: "-1",
        explanationTex: "Tại $x=-1$.",
      },
    ];

    const res = persistClonedNumberSwapExam(db, {
      sourceExamTitle: "Đề chuẩn 7+ số 01",
      grade: "Lớp 12",
      durationMinutes: 90,
      sources,
      swapped,
      autoLinkCourseId: pack7PlusId,
      slotNumber: 1,
      approveImmediately: true,
    });
    expect(res.questionCount).toBe(3);
    expect(res.warningCount).toBe(0);
    expect(res.linkedSlotItemId).not.toBeNull();

    // Lấy ID 3 câu mới của đề đổi số
    const twinQs = sqlite
      .query("SELECT id, parent_question_id FROM bank_questions WHERE parent_question_id IS NOT NULL ORDER BY id ASC")
      .all() as Array<{ id: number; parent_question_id: number }>;
    expect(twinQs.length).toBe(3);

    // Kiểm tra kế thừa video: câu gốc 101 & câu đổi số 1 -> KHÔNG có video; câu gốc 102 -> video trực tiếp; câu đổi số 2 -> kế thừa video 501!
    const prevStreamSecret = process.env.MEDIA_STREAM_SECRET;
    process.env.MEDIA_STREAM_SECRET = "test-showroom-hmac-secret-32-chars!";
    try {
      const vidMap = resolveBankQuestionSolutionVideos(
        db,
        [101, 102, twinQs[0]!.id, twinQs[1]!.id],
        "student42",
      );
      expect(vidMap.has(101)).toBe(false);
      expect(vidMap.has(twinQs[0]!.id)).toBe(false);
      expect(vidMap.get(102)?.inheritedFromOriginal).toBe(false);
      expect(vidMap.get(twinQs[1]!.id)?.videoId).toBe(501);
      expect(vidMap.get(twinQs[1]!.id)?.inheritedFromOriginal).toBe(true);

      // Xác thực chữ ký HMAC của streamUrl
      const streamUrl = new URL(vidMap.get(102)!.streamUrl, "https://hocgihocdi.online");
      expect(
        verifySolutionVideoStreamSignature({
          videoId: 501,
          exp: Number(streamUrl.searchParams.get("exp")),
          viewerTag: streamUrl.searchParams.get("v") ?? "",
          sig: streamUrl.searchParams.get("sig") ?? "",
        }),
      ).toBe(true);
      // Giả mạo chữ ký -> bị từ chối ngay
      expect(
        verifySolutionVideoStreamSignature({
          videoId: 501,
          exp: Number(streamUrl.searchParams.get("exp")),
          viewerTag: "hacker",
          sig: streamUrl.searchParams.get("sig") ?? "",
        }),
      ).toBe(false);
    } finally {
      if (prevStreamSecret === undefined) delete process.env.MEDIA_STREAM_SECRET;
      else process.env.MEDIA_STREAM_SECRET = prevStreamSecret;
    }
  });

  test("3. Ví mồi 39.000đ khấu trừ 100% trong 7 ngày, không mất khi đơn pending bị bỏ dở, hết hạn sau 7 ngày", async () => {
    const { sqlite, db } = createTestDb();
    saveSiteComplianceConfig(db, {
      ...TEST_LIVE_LEGAL_FIELDS,
      commerceMode: "live",
      bankBin: "970422",
      bankName: "MB Bank",
      bankAccountNumber: "0987654321",
      bankAccountHolder: "TRAN VUONG LAP DONG",
    });

    const cat = getPublicShowroomCatalog(db, { ownerPreview: true });
    const tripwireId = cat.tripwireCard!.id;
    const pack7PlusId = cat.examPacks[0]!.id;
    sqlite.exec(`UPDATE courses SET status = 'published' WHERE id IN (${tripwireId}, ${pack7PlusId})`);

    const t0 = 1_760_000_000_000;
    const twOrder = createShowroomOrder(db, {
      targetKind: "course",
      targetId: tripwireId,
      learnerName: "Trần Minh An",
      learnerEmail: "minhan@example.com",
      nowMs: t0,
    });
    expect(twOrder.amountVnd).toBe(39000);
    expect(twOrder.qrPayload).toContain(twOrder.orderCode);

    // Thanh toán gói mồi -> tự động tạo tài khoản exam_only & sinh ví 39.000đ hạn 7 ngày
    sqlite.exec(`UPDATE orders SET status = 'paid' WHERE id = ${twOrder.orderId}`);
    const twFulfill = await fulfillShowroomOrderSideEffects(db, twOrder.orderId, null, t0 + 5000);
    expect(twFulfill.tripwireCreditEarnedVnd).toBe(39000);

    // Auto-claim phiên đăng nhập thẳng không cần OTP cho khách mới
    const claimed = claimPaidShowroomOrderSession(db, {
      orderCode: twOrder.orderCode,
      claimToken: twOrder.claimToken,
      nowMs: t0 + 6000,
    });
    expect(claimed.claimed).toBe(true);
    expect(claimed.learningMode).toBe("exam_only");
    expect(claimed.sessionToken).not.toBeNull();

    // Ngày thứ 2: tạo đơn Gói 10+10 Đề 7+ (199.000đ) -> tự trừ 39.000đ còn đúng 160.000đ!
    const day2 = t0 + 2 * 86_400_000;
    const pendingMain = createShowroomOrder(db, {
      targetKind: "course",
      targetId: pack7PlusId,
      learnerName: "Trần Minh An",
      learnerEmail: "minhan@example.com",
      nowMs: day2,
    });
    expect(pendingMain.amountVnd).toBe(160000);

    // Nếu đơn pending chưa trả tiền -> xem lại giá vẫn còn nguyên 39.000đ khấu trừ!
    const quoteWhilePending = previewShowroomCheckout(db, {
      targetKind: "course",
      targetId: pack7PlusId,
      buyerEmail: "minhan@example.com",
      nowMs: day2 + 60_000,
    });
    expect(quoteWhilePending.tripwireDiscountVnd).toBe(39000);
    expect(quoteWhilePending.finalAmountVnd).toBe(160000);

    // Quá 7 ngày (ngày thứ 8) mà chưa dùng -> hết hạn khấu trừ, giá quay về 199.000đ
    const day8 = t0 + 8 * 86_400_000;
    const quoteAfter7d = previewShowroomCheckout(db, {
      targetKind: "course",
      targetId: pack7PlusId,
      buyerEmail: "minhan@example.com",
      nowMs: day8,
    });
    expect(quoteAfter7d.tripwireDiscountVnd).toBe(0);
    expect(quoteAfter7d.finalAmountVnd).toBe(199000);
  });

  test("4. Khóa 2 tầng SGK (249k) mở thử 2 câu SBT, bù +150k trong 14 ngày / +179k sau 14 ngày và giữ nguyên 100% lịch sử SGK", async () => {
    const { sqlite, db } = createTestDb();
    saveSiteComplianceConfig(db, {
      ...TEST_LIVE_LEGAL_FIELDS,
      commerceMode: "live",
      bankBin: "970422",
      bankName: "MB Bank",
      bankAccountNumber: "0987654321",
      bankAccountHolder: "TRAN VUONG LAP DONG",
    });

    const cat = getPublicShowroomCatalog(db, { ownerPreview: true });
    const sgk12Id = cat.twoTierCourses[0]!.id;
    const now = 1_760_100_000_000;

    sqlite.exec(`
      UPDATE courses SET status = 'published' WHERE id = ${sgk12Id};
      INSERT INTO lessons (id, course_id, title, position, created_at) VALUES (10, ${sgk12Id}, 'C1 · B1 Tính đơn điệu', 1, ${now});
      INSERT INTO bank_questions (id, grade, lesson, question_type, level, prompt_tex, answer_tex, created_at, updated_at)
      VALUES
        (201, 'Lớp 12', 'C1 · B1', 'short_answer', 2, 'Bài tập SGK 1', '1', ${now}, ${now}),
        (202, 'Lớp 12', 'C1 · B1', 'short_answer', 3, 'Bài tập SBT 1 (mở thử)', '2', ${now}, ${now}),
        (203, 'Lớp 12', 'C1 · B1', 'short_answer', 3, 'Bài tập SBT 2 (mở thử)', '3', ${now}, ${now}),
        (204, 'Lớp 12', 'C1 · B1', 'short_answer', 4, 'Bài tập SBT 3 (khóa cho gói Cơ bản)', '4', ${now}, ${now}),
        (205, 'Lớp 12', 'C1 · B1', 'short_answer', 4, 'Bài tập SBT 4 (khóa cho gói Cơ bản)', '5', ${now}, ${now});
      INSERT INTO lesson_bank_items (lesson_id, bank_question_id, content_tier, position, created_at)
      VALUES
        (10, 201, 'basic', 1, ${now}),
        (10, 202, 'advanced', 2, ${now}),
        (10, 203, 'advanced', 3, ${now}),
        (10, 204, 'advanced', 4, ${now}),
        (10, 205, 'advanced', 5, ${now});
    `);

    // Học sinh mua gói Cơ bản SGK (249.000đ)
    const basicOrder = createShowroomOrder(db, {
      targetKind: "course",
      targetId: sgk12Id,
      tier: "basic",
      learnerName: "Lê Hoàng Nam",
      learnerEmail: "hoangnam@example.com",
      nowMs: now,
    });
    expect(basicOrder.amountVnd).toBe(249000);
    sqlite.exec(`UPDATE orders SET status = 'paid' WHERE id = ${basicOrder.orderId}`);
    const basicFulfill = await fulfillShowroomOrderSideEffects(db, basicOrder.orderId, null, now);
    const studentId = basicFulfill.buyerStudentId;

    // Ghi nhận lịch sử học tập SGK của học sinh
    sqlite.exec(`INSERT INTO quiz_attempts (student_id, lesson_id, score, total, created_at) VALUES (${studentId}, 10, 9, 10, ${now})`);

    // Kiểm tra quyền ở gói Cơ bản: mở đủ SGK + đúng 2 câu SBT mở thử, khóa 2 câu SBT còn lại
    const wsBasic = getCourseCommercialWorkspace(db, {
      courseId: sgk12Id,
      studentId,
      isOwner: false,
      nowMs: now + 5 * 86_400_000, // ngày thứ 5 (trong 14 ngày đầu)
    });
    expect(wsBasic.enrolledTier).toBe("basic");
    expect(wsBasic.lessonItemsByLesson[10]?.basicQuestions.length).toBe(1);
    expect(wsBasic.lessonItemsByLesson[10]?.advancedPreviewAndUnlocked.length).toBe(2);
    expect(wsBasic.lessonItemsByLesson[10]?.lockedAdvancedCount).toBe(2);
    expect(wsBasic.upgradeOffer?.upgradePriceVnd).toBe(150000);

    // Sau 14 ngày (ngày thứ 16): mức bù nhảy lên 179.000đ
    const day16 = now + 16 * 86_400_000;
    const lateQuote = previewShowroomCheckout(db, {
      targetKind: "course",
      targetId: sgk12Id,
      orderPurpose: "tier_upgrade",
      studentId,
      nowMs: day16,
    });
    expect(lateQuote.finalAmountVnd).toBe(179000);

    // Thực hiện chuyển gói ở ngày thứ 6 (bù đúng 150.000đ) -> mở toàn bộ 4 câu SBT và bảo toàn 100% quiz_attempts!
    const day6 = now + 6 * 86_400_000;
    const upOrder = createShowroomOrder(db, {
      targetKind: "course",
      targetId: sgk12Id,
      orderPurpose: "tier_upgrade",
      learnerName: "Lê Hoàng Nam",
      learnerEmail: "hoangnam@example.com",
      studentId,
      nowMs: day6,
    });
    expect(upOrder.amountVnd).toBe(150000);
    sqlite.exec(`UPDATE orders SET status = 'paid' WHERE id = ${upOrder.orderId}`);
    await fulfillShowroomOrderSideEffects(db, upOrder.orderId, null, day6);

    const wsAdv = getCourseCommercialWorkspace(db, {
      courseId: sgk12Id,
      studentId,
      isOwner: false,
      nowMs: day6 + 1000,
    });
    expect(wsAdv.enrolledTier).toBe("advanced");
    expect(wsAdv.lessonItemsByLesson[10]?.advancedPreviewAndUnlocked.length).toBe(4);
    expect(wsAdv.lessonItemsByLesson[10]?.lockedAdvancedCount).toBe(0);

    const quizRemain = sqlite
      .query(`SELECT score, total FROM quiz_attempts WHERE student_id = ${studentId}`)
      .all() as Array<{ score: number; total: number }>;
    expect(quizRemain).toEqual([{ score: 9, total: 10 }]);
  });

  test("5. Gói Đôi bạn cùng bàn (338k / 2 tài khoản riêng), Combo trừ khóa lẻ 30 ngày, Voucher Đại sứ GV, Chống lộ câu thứ 6..N & SEO", async () => {
    const { sqlite, db } = createTestDb();
    saveSiteComplianceConfig(db, {
      ...TEST_LIVE_LEGAL_FIELDS,
      commerceMode: "live",
      bankBin: "970422",
      bankName: "MB Bank",
      bankAccountNumber: "0987654321",
      bankAccountHolder: "TRAN VUONG LAP DONG",
    });

    const cat = getPublicShowroomCatalog(db, { ownerPreview: true });
    const pack7Plus = cat.examPacks[0]!;
    const combo499 = cat.bundles.find((b) => b.priceVnd === 499000)!;
    const now = Date.now();
    sqlite.exec(`UPDATE courses SET status = 'published' WHERE id = ${pack7Plus.id}`);
    sqlite.exec(`UPDATE product_bundles SET status = 'published' WHERE id = ${combo499.id}`);

    // Tạo mã Đại sứ Giáo viên (teacher_id = 77, giảm 10%, thưởng 8 lượt trộn đề)
    db.run(sql`
      INSERT INTO promo_codes (
        code, label, discount_kind, discount_value, applicable_scopes,
        max_uses_per_email, used_count, affiliate_teacher_id, reward_teacher_credits,
        reward_commission_percent, enabled, created_at, updated_at
      ) VALUES (
        'THAYDONG10', 'Ưu đãi thầy Đông 10%', 'percent', 10, 'all',
        1, 0, 77, 8, 15, 1, ${now}, ${now}
      )
    `);

    // Đơn Đôi bạn cùng bàn (338.000đ - 10% = 304.000đ) cho 2 email độc lập
    const duoOrd = createShowroomOrder(db, {
      targetKind: "course",
      targetId: pack7Plus.id,
      isDuo: true,
      learnerName: "Bạn A",
      learnerEmail: "bana@example.com",
      partnerName: "Bạn B Cùng Bàn",
      partnerEmail: "banb@example.com",
      promoCode: "THAYDONG10",
      nowMs: now,
    });
    expect(duoOrd.amountVnd).toBe(304000);
    sqlite.exec(`UPDATE orders SET status = 'paid' WHERE id = ${duoOrd.orderId}`);
    const duoRes = await fulfillShowroomOrderSideEffects(db, duoOrd.orderId, null, now);
    expect(duoRes.partnerStudentId).not.toBeNull();
    expect(duoRes.buyerStudentId).not.toBe(duoRes.partnerStudentId);

    // Ví lượt trộn đề của Giáo viên đại sứ #77 được cộng tự động 8 lượt!
    const wallet = sqlite
      .query("SELECT credits FROM teacher_shuffle_wallets WHERE teacher_id = 77")
      .get() as { credits: number } | null;
    expect(wallet?.credits).toBe(8);

    // Bạn A đã đóng 152.000đ cho phần của mình ở Gói 7+; 5 ngày sau Bạn A mua Combo 499k -> tự trừ 152k còn 347k!
    const comboQuote = previewShowroomCheckout(db, {
      targetKind: "bundle",
      targetId: combo499.id,
      studentId: duoRes.buyerStudentId,
      nowMs: now + 5 * 86_400_000,
    });
    expect(comboQuote.priorEnrollmentDeductionVnd).toBe(152000);
    expect(comboQuote.finalAmountVnd).toBe(347000);

    // Kiểm tra chống rò rỉ câu 6..N ở API Làm thử (tạo đề 8 câu -> API chỉ trả đúng 5 câu) + khóa link đề trả phí với người chưa mua
    sqlite.exec(`INSERT INTO generated_exams (id, title, grade, duration_minutes, version_code, published, created_at) VALUES (900, 'Đề 8 câu', 'Lớp 12', 90, '101', 1, ${now})`);
    for (let i = 1; i <= 8; i++) {
      sqlite.exec(`INSERT INTO bank_questions (id, grade, lesson, question_type, level, prompt_tex, answer_tex, created_at, updated_at) VALUES (${900 + i}, 'Lớp 12', 'C1', 'short_answer', 2, 'Câu ${i}', '${i}', ${now}, ${now})`);
      sqlite.exec(`INSERT INTO generated_exam_questions (exam_id, bank_question_id, position) VALUES (900, ${900 + i}, ${i})`);
    }
    const linked = linkExamToCoursePackSlot(db, {
      courseId: pack7Plus.id,
      slotNumber: 1,
      variantRole: "original",
      sourceKind: "generated",
      examId: 900,
      isFreePreview: true,
    });
    const previewPayload = getShowroomInstantPreview(db, pack7Plus.id);
    expect(previewPayload.totalQuestionsInFullPack).toBe(8);
    expect(previewPayload.previewQuestions.length).toBe(5);

    // Người chưa mua mở link đề bị chặn; Bạn B (đã được mở từ gói Đôi bạn) mở hợp lệ!
    expect(() =>
      assertStudentCanAccessProtectedShareLink(db, {
        linkId: linked.shareLinkId,
        studentId: 99999,
        isOwnerOrTeacher: false,
      }),
    ).toThrow();
    expect(() =>
      assertStudentCanAccessProtectedShareLink(db, {
        linkId: linked.shareLinkId,
        studentId: duoRes.partnerStudentId,
        isOwnerOrTeacher: false,
      }),
    ).not.toThrow();

    // SEO robots.txt & sitemap.xml chuẩn
    expect(buildDynamicRobotsTxt("https://hocgihocdi.online")).toContain("Sitemap: https://hocgihocdi.online/sitemap.xml");
    expect(buildDynamicSitemapXml(db, "https://hocgihocdi.online")).toContain("<loc>https://hocgihocdi.online/bang-gia</loc>");
  });


  test("8. Phễu 2K9 nhận email nhắc lịch mở cổng thi: kiểm soát đồng ý dữ liệu cá nhân, chống gửi trùng mốc, tự ghi nhận Lead -> Paid và hủy 1 chạm HMAC", async () => {
    const { db } = createTestDb();
    ensureCommercialShowroomSchema(db);

    // Chặn đăng ký nếu chưa tích ô đồng ý dữ liệu cá nhân (Luật 91/2025/QH15)
    await expect(
      subscribeExamRegistrationAlert(db, {
        email: "khoi2k9@example.com",
        studentName: "Nguyễn Minh Khôi",
        examKeys: ["vact", "hsca"],
        personalDataConsent: false,
      }),
    ).rejects.toThrow("Chính sách bảo vệ dữ liệu cá nhân");

    // Đăng ký hợp lệ
    const sub = await subscribeExamRegistrationAlert(db, {
      email: "Khoi2K9@example.com",
      studentName: "Nguyễn Minh Khôi",
      grade: "12_2k9",
      examKeys: ["vact", "hsca", "tot_nghiep"],
      personalDataConsent: true,
    });
    expect(sub.ok).toBe(true);
    expect(sub.isNew).toBe(true);
    expect(sub.subscribedExams).toEqual(["vact", "hsca", "tot_nghiep"]);
    expect(sub.totalActiveSubscribers).toBe(1);

    // Quét nhắc lịch đúng mốc 2027-01-19 (trước 3 ngày mở cổng V-ACT Đợt 1): gửi đúng 1 lần, quét lại không gửi trùng!
    const run1 = await processDueExamRegistrationAlerts(db, { targetDateIso: "2027-01-19" });
    expect(run1.sentCount).toBe(1);
    expect(run1.matchedMilestones).toEqual(["vact1_2027_open_minus_3d"]);

    const run2 = await processDueExamRegistrationAlerts(db, { targetDateIso: "2027-01-19" });
    expect(run2.sentCount).toBe(0);

    // Chủ nền tảng bắn thông báo ngay khi ĐHSP TP.HCM công bố lịch H-SCA 2027
    const bcast = await broadcastExamAlertAdmin(db, {
      examKey: "hsca",
      milestoneKey: "hsca_2027_official_announced",
      headline: "ĐHSP TP.HCM vừa công bố lịch mở cổng H-SCA 2027!",
      bodyText: "Cổng dgnl.hcmue.edu.vn mở đăng ký đợt 1 vào tuần tới, các em chuẩn bị hồ sơ nhé.",
    });
    expect(bcast.sentCount).toBe(1);

    // Khi học sinh trong phễu mua Vé mồi 39k hoặc Gói đề 10+10 -> tự gắn mã đơn chuyển đổi Lead -> Paid!
    saveSiteComplianceConfig(db, {
      commerceMode: "live",
      enableCourseSales: true,
      legalName: "HKD Học Gì Học Đi",
      registrationNumber: "41Q8045123",
      taxCode: "8123456789",
      registeredAddress: "TP.HCM",
      representativeName: "Trần Vương Lập Đông",
      contactPhone: "0900000000",
      contactEmail: "hotro@hocgihocdi.online",
      bankBin: "970422",
      bankName: "MB Bank",
      bankAccountNumber: "0123456789",
      bankAccountHolder: "TRAN VUONG LAP DONG",
    });
    const catalog = getPublicShowroomCatalog(db, { ownerPreview: true });
    const tw = catalog.tripwireCard!;
    const created = createShowroomOrder(db, {
      targetKind: "course",
      targetId: tw.id,
      learnerName: "Nguyễn Minh Khôi",
      learnerEmail: "khoi2k9@example.com",
    });
    db.run(sql`UPDATE orders SET status = 'paid' WHERE id = ${created.orderId}`);
    await fulfillShowroomOrderSideEffects(db, created.orderId);

    const overview = getExamAlertSubscribersOverviewAdmin(db);
    expect(overview.totalActive).toBe(1);
    expect(overview.totalConvertedPaid).toBe(1);
    expect(overview.byExam.vact).toBe(1);
    expect(overview.byExam.hsca).toBe(1);
    expect(overview.byExam.sat).toBe(0);
    expect(overview.csvContent).toContain("khoi2k9@example.com");
    expect(overview.csvContent).toContain(created.orderCode);

    // Hủy nhận email 1 chạm qua HMAC token
    const badUnsub = unsubscribeExamAlertByToken(db, {
      email: "khoi2k9@example.com",
      token: "wrong_token",
    });
    expect(badUnsub.ok).toBe(false);

    const validToken = buildExamAlertUnsubscribeToken("khoi2k9@example.com");
    const goodUnsub = unsubscribeExamAlertByToken(db, {
      email: "khoi2k9@example.com",
      token: validToken,
    });
    expect(goodUnsub.ok).toBe(true);
    expect(getExamAlertSubscribersOverviewAdmin(db).totalActive).toBe(0);
  });

  test("9. V4.3 Chống đua lệnh VietQR (GET public-order peekOnly không đốt claimed_session_at) & Học viên đã đăng nhập mua thêm khóa thứ 2 mở thẳng 0 hỏi lại OTP", async () => {
    const { db, sqlite } = createTestDb();
    ensureCommercialShowroomSchema(db);
    saveSiteComplianceConfig(db, {
      commerceMode: "live",
      enableCourseSales: true,
      legalName: "HKD Học Gì Học Đi",
      registrationNumber: "41Q8045123",
      taxCode: "8123456789",
      registeredAddress: "TP.HCM",
      representativeName: "Trần Vương Lập Đông",
      contactPhone: "0900000000",
      contactEmail: "hotro@hocgihocdi.online",
      bankBin: "970422",
      bankName: "MB Bank",
      bankAccountNumber: "0123456789",
      bankAccountHolder: "TRAN VUONG LAP DONG",
    });
    const { getPublicCheckoutOrderDetailsV36 } = await import("./sepayV34Extensions");

    const catalog = getPublicShowroomCatalog(db, { ownerPreview: true });
    const tw = catalog.tripwireCard!;

    // Case A: Khách mới mua lần đầu — GET public-order chạy trước POST check-transfer KHÔNG đốt mất phiên claim!
    const guestOrd = createShowroomOrder(db, {
      targetKind: "course",
      targetId: tw.id,
      learnerName: "Khách Mới V43",
      learnerEmail: "khachmoi.v43@example.com",
    });
    sqlite.exec(`UPDATE orders SET status = 'paid' WHERE id = ${guestOrd.orderId}`);
    await fulfillShowroomOrderSideEffects(db, guestOrd.orderId);

    const peeked = getPublicCheckoutOrderDetailsV36(
      db,
      guestOrd.orderCode,
      guestOrd.claimToken,
      "https://hocgihocdi.online",
      null,
    );
    expect(peeked?.status).toBe("paid");
    const ordRowAfterPeek = sqlite
      .query(`SELECT claimed_session_at FROM orders WHERE id = ${guestOrd.orderId}`)
      .get() as { claimed_session_at: number | null };
    expect(ordRowAfterPeek.claimed_session_at).toBeNull();

    const claimedGuest = claimPaidShowroomOrderSession(db, {
      orderCode: guestOrd.orderCode,
      claimToken: guestOrd.claimToken,
    });
    expect(claimedGuest.claimed).toBe(true);
    expect(typeof claimedGuest.sessionToken).toBe("string");
    expect((claimedGuest.sessionToken ?? "").length).toBeGreaterThan(20);

    // Case B: Học viên cũ ĐÃ đặt mật khẩu & ĐANG đăng nhập mua tiếp khóa thứ 2 -> mở khóa thẳng bằng currentSessionToken (0 đòi OTP/mật khẩu)
    const activeToken = claimedGuest.sessionToken!;
    sqlite.exec(`UPDATE students SET password_hash = 'pbkdf2_dummy_hash' WHERE email = 'khachmoi.v43@example.com'`);

    const secondCourseId = (catalog as any).examPacks?.[0]?.id ?? tw.id;
    const repeatOrd = createShowroomOrder(db, {
      targetKind: "course",
      targetId: secondCourseId,
      learnerName: "Khách Mới V43",
      learnerEmail: "khachmoi.v43@example.com",
    });
    sqlite.exec(`UPDATE orders SET status = 'paid' WHERE id = ${repeatOrd.orderId}`);
    await fulfillShowroomOrderSideEffects(db, repeatOrd.orderId);

    const claimedLoggedIn = claimPaidShowroomOrderSession(db, {
      orderCode: repeatOrd.orderCode,
      claimToken: repeatOrd.claimToken,
      currentSessionToken: activeToken,
    });
    expect(claimedLoggedIn.claimed).toBe(true);
    expect(claimedLoggedIn.requiresEmailLogin).toBe(false);
    expect(claimedLoggedIn.sessionToken).toBe(activeToken);
  });
});
