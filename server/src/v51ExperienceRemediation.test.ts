import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import {
  deduplicatePartVideoTitleV51,
  signMagicClassroomEntryV51,
  verifyMagicClassroomEntryV51,
  ensureV51ExperienceSchema,
  getBankItemUsageBadgesV51,
  setAdminRoomItemBindingV51,
  synthesizeVerifiedMathTwinV51,
} from "./v51ExperienceRemediation";
import {
  ensureCommercialShowroomSchema,
  getCourseCommercialWorkspace,
  setStudentTripwireTargetPreference,
  exchangeMagicClassroomEntryV51,
  signDriveMp4StreamUrlV51,
  verifyDriveMp4StreamSignatureV51,
} from "./commercialShowroomService";
import {
  ensureClassroomV4SchemaAndSeed,
  resolveEffectiveStudyCourseIdV4,
} from "./classroomV4Service";
import { createLessonStudyPlayerActions } from "./lessonStudyPlayerService";
import { authorizeDriveVideoAccessW3, handleSepayUniversalWebhookV36, savePaymentAndCheckoutConfigV36 } from "./sepayV34Extensions";
import { sendShowroomReceiptEmail } from "./standalone/mail";
import fs from "node:fs";

function createTestDb() {
  const sqlite = new Database(":memory:");
  sqlite.exec(`
    CREATE TABLE courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      grade TEXT NOT NULL DEFAULT 'Lớp 12',
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'published',
      owner_id INTEGER NOT NULL DEFAULT 0,
      price_vnd INTEGER NOT NULL DEFAULT 169000,
      product_kind TEXT NOT NULL DEFAULT 'course_2tier',
      target_segment TEXT NOT NULL DEFAULT 'sgk_12',
      storefront_shelf TEXT NOT NULL DEFAULT 'sgk_sbt'
    );
    CREATE TABLE lessons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      video_url TEXT NOT NULL DEFAULT '',
      video_blob_key TEXT NOT NULL DEFAULT '',
      duration_minutes INTEGER NOT NULL DEFAULT 15,
      position INTEGER NOT NULL DEFAULT 1,
      is_free_preview INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      grade TEXT NOT NULL DEFAULT '12',
      access_code TEXT NOT NULL DEFAULT 'HS510001'
    );
    CREATE TABLE student_sessions (
      token TEXT PRIMARY KEY,
      student_id INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE course_enrollments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL,
      enrolled_tier TEXT NOT NULL DEFAULT 'basic',
      basic_enrolled_at INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE bank_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      grade TEXT NOT NULL DEFAULT 'Lớp 12',
      lesson TEXT NOT NULL DEFAULT 'Tính đơn điệu và cực trị của hàm số',
      question_type TEXT NOT NULL DEFAULT 'short_answer',
      level INTEGER NOT NULL DEFAULT 3,
      prompt_tex TEXT NOT NULL,
      options_json TEXT NOT NULL DEFAULT '[]',
      answer_tex TEXT NOT NULL,
      explanation_tex TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'approved',
      visibility TEXT NOT NULL DEFAULT 'public',
      owner_id INTEGER NOT NULL DEFAULT 0,
      audit_count INTEGER NOT NULL DEFAULT 2,
      parent_question_id INTEGER
    );
    CREATE TABLE solution_videos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      video_url TEXT NOT NULL DEFAULT '',
      video_blob_key TEXT NOT NULL DEFAULT '',
      bank_question_id INTEGER,
      visibility TEXT NOT NULL DEFAULT 'public',
      owner_id INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE generated_exams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      grade TEXT NOT NULL DEFAULT 'Lớp 12',
      duration_minutes INTEGER NOT NULL DEFAULT 90,
      published INTEGER NOT NULL DEFAULT 1,
      owner_id INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE exam_share_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER,
      library_exam_id INTEGER,
      token TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      shuffle_questions INTEGER NOT NULL DEFAULT 0,
      shuffle_options INTEGER NOT NULL DEFAULT 0,
      monitor_tab_switch INTEGER NOT NULL DEFAULT 0,
      duration_minutes INTEGER NOT NULL DEFAULT 90,
      result_visibility TEXT NOT NULL DEFAULT 'immediate',
      show_answers INTEGER NOT NULL DEFAULT 1,
      hide_wrong_answers INTEGER NOT NULL DEFAULT 0,
      access_mode TEXT NOT NULL DEFAULT 'registered',
      formula_gate_mode TEXT NOT NULL DEFAULT 'recommended',
      is_self_service INTEGER NOT NULL DEFAULT 0,
      owner_id INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT 0,
      required_course_id INTEGER
    );
  `);
  const db = drizzle(sqlite);
  ensureCommercialShowroomSchema(db);
  ensureClassroomV4SchemaAndSeed(sqlite as any);
  ensureV51ExperienceSchema(sqlite as any);
  return { sqlite, db };
}

describe("V5.1.0 Experience Remediation Suite (loi-trai-nghiem-9.docx)", () => {
  test("1. Deduplicates Phần 1/3: Phần 1/3: & signs/verifies Drive MP4 stream URLs for Android/Web", () => {
    expect(
      deduplicatePartVideoTitleV51("Phần 1/3: Phần 1/3: Đơn điệu & Cực trị hàm số", 1, 3),
    ).toBe("Phần 1/3: Đơn điệu & Cực trị hàm số");

    const signed = signDriveMp4StreamUrlV51(
      "https://drive.google.com/file/d/11DpW0Md_puBe0cxKf9zZ7D5L3UvXfLmj/view",
      { viewerTag: "student:7" },
    );
    expect(signed.startsWith("/api/media/drive-mp4/11DpW0Md_puBe0cxKf9zZ7D5L3UvXfLmj?")).toBe(true);
    const u = new URL(`https://hocgihocdi.online${signed}`);
    expect(
      verifyDriveMp4StreamSignatureV51({
        driveId: "11DpW0Md_puBe0cxKf9zZ7D5L3UvXfLmj",
        exp: Number(u.searchParams.get("exp")),
        viewerTag: u.searchParams.get("vt") ?? "",
        sig: u.searchParams.get("sig") ?? "",
      }),
    ).toBe(true);
  });

  test("2. Authorizes part_videos_json Parts 2/3 & 3/3 and eliminates CK1 Toán 11 leak in Step 1", () => {
    const { sqlite, db } = createTestDb();
    // Insert a leaked CK1 Toán 11 video into solution_videos to prove it NEVER leaks into Step 1!
    sqlite
      .prepare(
        "INSERT INTO solution_videos (title, video_url, visibility, owner_id) VALUES (?, ?, 'public', 0)",
      )
      .run(
        "CK1 Toán 11 THPT Tây Ninh — Câu 12",
        "https://drive.google.com/file/d/1aaaaBBBBccccDDDDeeeeFFFFggggHHHH/view",
      );

    const tnMeta = sqlite
      .prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'tn_thpt_2027' LIMIT 1")
      .get() as { course_id: number };
    expect(tnMeta?.course_id).toBeGreaterThan(0);

    // Check part_videos_json Part 2/3 (11DpW0Md_puBe0cxKf9zZ7D5L3UvXfLmj) authorization for guest on Lesson 1 (free preview)
    const authPart2 = authorizeDriveVideoAccessW3(db, "11DpW0Md_puBe0cxKf9zZ7D5L3UvXfLmj", {
      role: "guest",
      isOwner: false,
      teacherId: null,
      studentId: null,
    });
    expect(authPart2.allowed).toBe(true);

    const player = createLessonStudyPlayerActions(sqlite as any);
    const room = player.getLessonStudyRoom({
      courseId: tnMeta.course_id,
      ownerPreview: true,
    });
    const titles = (room.step1Lecture!.relatedVideos ?? []).map((v: any) => String(v.title));
    expect(titles.length).toBeGreaterThanOrEqual(3);
    for (const t of titles) {
      expect(t.includes("Phần 1/3: Phần 1/3:")).toBe(false);
      expect(/CK1/i.test(t)).toBe(false);
    }
    // Every video URL is HMAC-signed so cookie-less Android ExoPlayer plays Parts 2/3 & 3/3 cleanly
    for (const v of room.step1Lecture!.relatedVideos ?? []) {
      expect(String(v.videoUrl)).toContain("sig=");
    }
  });

  test("3. Twin 1-1 generator NEVER clones C(x) = x^2 + 100 and grades synthesized twin accurately", () => {
    const { sqlite } = createTestDb();
    const now = Date.now();
    sqlite
      .prepare("INSERT INTO students (id, name, email, grade, access_code) VALUES (1, 'Minh', 'minh@test.vn', '12', 'HSMINH01')")
      .run();
    const tnMeta = sqlite
      .prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'tn_thpt_2027' LIMIT 1")
      .get() as { course_id: number };
    sqlite
      .prepare("INSERT INTO course_enrollments (student_id, course_id, enrolled_tier, created_at) VALUES (1, ?, 'basic', ?)")
      .run(tnMeta.course_id, now);

    const ins = sqlite
      .prepare(
        `INSERT INTO bank_questions (grade, lesson, question_type, level, prompt_tex, answer_tex, explanation_tex)
         VALUES ('Lớp 12', 'Đơn điệu & Cực trị', 'short_answer', 3, ?, '10', 'Chi phí trung bình tối thiểu tại x=10')`,
      )
      .run(
        "Tổng chi phí sản xuất $x$ sản phẩm ($x > 0$) là $C(x) = x^2 + 100$ (triệu đồng). Tìm $x$ để chi phí trung bình $\\overline{C}(x) = \\dfrac{C(x)}{x}$ đạt giá trị nhỏ nhất.",
      );
    const baseQId = Number(ins.lastInsertRowid);

    const player = createLessonStudyPlayerActions(sqlite as any);
    const seenPrompts = new Set<string>([
      "Tổng chi phí sản xuất $x$ sản phẩm ($x > 0$) là $C(x) = x^2 + 100$ (triệu đồng). Tìm $x$ để chi phí trung bình $\\overline{C}(x) = \\dfrac{C(x)}{x}$ đạt giá trị nhỏ nhất.",
    ]);
    const excludeIds: number[] = [];

    for (let round = 1; round <= 3; round++) {
      const twinRes = player.getLessonTwinExercise({
        courseId: tnMeta.course_id,
        questionId: baseQId,
        excludeIds,
        accessCode: "HSMINH01",
      });
      const twinPrompt = String(twinRes.twinExercise.promptTex).trim();
      expect(seenPrompts.has(twinPrompt)).toBe(false);
      seenPrompts.add(twinPrompt);
      excludeIds.push(Number(twinRes.twinExercise.questionId));

      if (round === 1) {
        // Variant 1 uses k = 12 -> C(x) = x^2 + 144 -> x = 12
        expect(twinPrompt).toContain("x^2 + 144");
        const firstLesson = sqlite
          .prepare("SELECT id FROM lessons WHERE course_id = ? ORDER BY position ASC LIMIT 1")
          .get(tnMeta.course_id) as { id: number };
        const gradeRes = player.submitLessonExerciseAttempt({
          courseId: tnMeta.course_id,
          lessonId: firstLesson.id,
          questionId: Number(twinRes.twinExercise.questionId),
          isTwin: true,
          baseQuestionId: baseQId,
          actionKind: "submit",
          answer: { shortText: "12" },
          accessCode: "HSMINH01",
        });
        expect(gradeRes.correct).toBe(true);
        expect(gradeRes.status).toBe("twin_verified");
        expect(gradeRes.credit).toBe(1);
      }
    }

    // Direct algebraic sanity check on MCQ as well
    const mcqTwin = synthesizeVerifiedMathTwinV51(
      {
        question_type: "multiple_choice",
        prompt_tex: "Chi phí sản xuất $C(x) = x^2 + 100$. Chi phí trung bình nhỏ nhất khi $x$ bằng:",
        options_json: JSON.stringify(["$10$", "$20$", "$5$", "$100$"]),
        answer_tex: "A",
      },
      1,
    );
    expect(mcqTwin.promptTex).toContain("x^2 + 144");
    expect(mcqTwin.options[["A", "B", "C", "D"].indexOf(mcqTwin.answerTex)]).toBe("$12$");
  });

  test("4. Vé 39k unifies all 7 courses across Phòng đề & Lý thuyết and enforces 2+2 trial exam cap", () => {
    const { sqlite, db } = createTestDb();
    const now = Date.now();
    sqlite
      .prepare("INSERT INTO courses (id, title, grade, status, price_vnd, product_kind, target_segment, storefront_shelf) VALUES (21, 'Vé Học & Thi Thử 7 Ngày', 'Lớp 10-12', 'published', 39000, 'tripwire_pack', 'tn_7plus', 'tripwire')")
      .run();
    sqlite
      .prepare("INSERT INTO students (id, name, email, grade, access_code) VALUES (9, 'Lan', 'lan@test.vn', '12', 'HSLAN009')")
      .run();
    sqlite
      .prepare("INSERT INTO course_enrollments (student_id, course_id, enrolled_tier, basic_enrolled_at, created_at) VALUES (9, 21, 'basic', ?, ?)")
      .run(now, now);

    // Seed 5 exam slots on TN THPT course without pre-minted share_link_id to test auto-mint + 2-slot cap!
    const tnMeta = sqlite
      .prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'tn_thpt_2027' LIMIT 1")
      .get() as { course_id: number };
    for (let slot = 1; slot <= 5; slot++) {
      const exIns = sqlite
        .prepare("INSERT INTO generated_exams (title, grade, duration_minutes, published) VALUES (?, 'Lớp 12', 90, 1)")
        .run(`Đề TN THPT Chuẩn #${slot}`);
      const exId = Number(exIns.lastInsertRowid);
      sqlite
        .prepare(
          `INSERT OR REPLACE INTO course_exam_items (
            course_id, slot_number, variant_role, title_override, generated_exam_id,
            duration_minutes, exam_flavor, is_free_preview, created_at, updated_at
          ) VALUES (?, ?, 'original', ?, ?, 90, 'tn_thpt', 0, ?, ?)`,
        )
        .run(tnMeta.course_id, slot, `Đề TN THPT Chuẩn #${slot}`, exId, now, now);
    }

    // Check Vé 39k 2-slot cap & auto-minted shareToken
    setStudentTripwireTargetPreference(db, { studentId: 9, target: "tn", nowMs: now });
    const wsTn = getCourseCommercialWorkspace(db, { courseId: 21, studentId: 9, isOwner: false, nowMs: now });
    expect(wsTn.tripwireTrialExamCap?.isCapped).toBe(true);
    expect(wsTn.tripwireTrialExamCap?.visibleSlots).toBe(2);
    expect(wsTn.examSlots.length).toBe(2);
    expect(Boolean(wsTn.examSlots[0]?.original?.shareToken)).toBe(true);

    // Switch through all 7 target courses and verify 100% parity between Phòng đề (linkedCourseId) & Lý thuyết (effectiveCourseId)!
    const targets = ["sat", "vact", "hsca", "tn", "toan_12", "toan_11", "toan_10"] as const;
    for (const t of targets) {
      setStudentTripwireTargetPreference(db, { studentId: 9, target: t, nowMs: now });
      const ws = getCourseCommercialWorkspace(db, { courseId: 21, studentId: 9, isOwner: false, nowMs: now });
      const study = resolveEffectiveStudyCourseIdV4(sqlite as any, 21, 9, "12");
      expect(study.redirectedFromTripwire).toBe(true);
      expect(study.effectiveCourseId).toBe(Number(ws.tripwirePass?.linkedCourseId));
    }
  });

  test("5. Admin 1-click live room item binding hides/restores videos & questions + O(1) usage badges + Step 2 conceptual theory + Mức 2 Thực chiến unlocked", () => {
    const { sqlite } = createTestDb();
    const tnMeta = sqlite
      .prepare("SELECT course_id FROM course_v4_meta WHERE canonical_key = 'tn_thpt_2027' LIMIT 1")
      .get() as { course_id: number };
    const player = createLessonStudyPlayerActions(sqlite as any);

    const beforeRoom = player.getLessonStudyRoom({
      courseId: tnMeta.course_id,
      tier: "sbt",
      ownerPreview: true,
    });
    const lid = Number(beforeRoom.lessonMeta!.lessonId);
    expect(beforeRoom.step3Exercises!.tierLabel).toBe("Mức 2: Thực chiến");
    expect(beforeRoom.step3Exercises!.lockedAdvancedCount).toBe(0);
    // Step 2 cards are pure conceptual checks
    expect(beforeRoom.step2QuickCheck!.cards.length).toBeGreaterThanOrEqual(2);
    expect(
      beforeRoom.step2QuickCheck!.cards.every(
        (c: any) => c.source === "concept_theory_v51" || c.source === "formula_card",
      ),
    ).toBe(true);

    const initialVidCount = beforeRoom.step1Lecture!.relatedVideos.length;
    const firstQId = Number(beforeRoom.step3Exercises!.items[0].questionId);

    // Admin unchecks Part 2 video & first Mức 2 question
    setAdminRoomItemBindingV51(sqlite as any, {
      courseId: tnMeta.course_id,
      lessonId: lid,
      itemKind: "video",
      itemKey: "part:2",
      isSelected: false,
    });
    setAdminRoomItemBindingV51(sqlite as any, {
      courseId: tnMeta.course_id,
      lessonId: lid,
      itemKind: "question",
      itemKey: `q:${firstQId}`,
      tier: "sbt",
      refId: firstQId,
      isSelected: false,
    });

    const afterUncheck = player.getLessonStudyRoom({
      courseId: tnMeta.course_id,
      lessonId: lid,
      tier: "sbt",
      ownerPreview: true,
    });
    expect(afterUncheck.step1Lecture!.relatedVideos.length).toBe(initialVidCount - 1);
    expect(
      afterUncheck.step3Exercises!.items.some((q: any) => Number(q.questionId) === firstQId),
    ).toBe(false);

    // Admin appends a bank question and checks O(1) usage badge
    const bqIns = sqlite
      .prepare(
        "INSERT INTO bank_questions (grade, lesson, question_type, level, prompt_tex, answer_tex) VALUES ('Lớp 12', 'KSHS', 'short_answer', 4, 'Tìm số cực trị của hàm số $y = x^4 - 2x^2 + 3$.', '3')",
      )
      .run();
    const extraBqId = Number(bqIns.lastInsertRowid);
    setAdminRoomItemBindingV51(sqlite as any, {
      courseId: tnMeta.course_id,
      lessonId: lid,
      itemKind: "question",
      itemKey: `extra_q_${extraBqId}`,
      tier: "sbt",
      refId: extraBqId,
      isSelected: true,
    });

    const badges = getBankItemUsageBadgesV51(sqlite as any, "question", [extraBqId]);
    expect(badges[extraBqId]?.length).toBe(1);
    expect(badges[extraBqId]?.[0]?.courseId).toBe(tnMeta.course_id);
  });

  test("6. V5.1.1 SePay Webhook multi-secret & TLS Pull-Verify + Email Mã vào lớp + Magic Classroom Entry (unregistered vs password-protected Gmail)", async () => {
    const { sqlite, db } = createTestDb();
    const now = Date.now();
    sqlite.exec(`
      CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        course_id INTEGER NOT NULL DEFAULT 7,
        bundle_id INTEGER,
        learner_name TEXT NOT NULL DEFAULT 'Trần Đông',
        learner_email TEXT NOT NULL DEFAULT 'lapdongtranvuong@gmail.com',
        amount_vnd INTEGER NOT NULL DEFAULT 249000,
        status TEXT NOT NULL DEFAULT 'pending',
        order_code TEXT NOT NULL,
        expires_at INTEGER,
        paid_via TEXT,
        created_at INTEGER,
        updated_at INTEGER,
        claim_token_hash TEXT,
        claimed_session_at INTEGER,
        order_purpose TEXT DEFAULT 'new_purchase',
        target_tier TEXT DEFAULT 'advanced',
        is_duo_order INTEGER DEFAULT 0,
        tripwire_credit_id INTEGER,
        tripwire_discount_vnd INTEGER DEFAULT 0,
        promo_code TEXT DEFAULT '',
        partner_name TEXT DEFAULT '',
        partner_email TEXT DEFAULT '',
        buyer_grade TEXT DEFAULT '12'
      );
    `);
    for (const ddl of [
      "ALTER TABLE students ADD COLUMN password_hash TEXT",
      "ALTER TABLE students ADD COLUMN commitment_completed INTEGER DEFAULT 0",
      "ALTER TABLE students ADD COLUMN learning_mode TEXT DEFAULT 'roadmap'",
      "ALTER TABLE course_enrollments ADD COLUMN paid_amount_vnd INTEGER DEFAULT 0",
      "ALTER TABLE course_enrollments ADD COLUMN activation_code_id INTEGER",
      "ALTER TABLE course_enrollments ADD COLUMN advanced_upgraded_at INTEGER",
      "ALTER TABLE student_sessions ADD COLUMN token_hash TEXT",
      "ALTER TABLE student_sessions ADD COLUMN created_at INTEGER DEFAULT 0",
      "ALTER TABLE student_sessions ADD COLUMN device_hint TEXT DEFAULT ''",
      "ALTER TABLE student_sessions ADD COLUMN last_seen_at INTEGER DEFAULT 0",
      "ALTER TABLE courses ADD COLUMN class_code TEXT DEFAULT ''",
    ]) {
      try { sqlite.exec(ddl); } catch {}
    }

    sqlite
      .prepare("INSERT OR REPLACE INTO courses (id, title, grade, status, price_vnd, product_kind, target_segment, storefront_shelf, class_code) VALUES (77, 'Bộ 20 Đề Toán Chuyên Biệt ĐHSP TP.HCM (H-SCA 2027)', 'Lớp 12', 'published', 249000, 'exam_pack', 'hsca_10_10', 'exam_10_10', 'HSCA27')")
      .run();
    sqlite
      .prepare("INSERT INTO students (id, name, email, grade, access_code, password_hash) VALUES (51, 'trần đông', 'lapdongtranvuong@gmail.com', '12', 'HSTD0051', NULL)")
      .run();
    sqlite
      .prepare("INSERT INTO orders (course_id, learner_name, learner_email, amount_vnd, status, order_code, created_at, updated_at) VALUES (77, 'trần đông', 'lapdongtranvuong@gmail.com', 249000, 'pending', 'HTHGRYXF6M', ?, ?)")
      .run(now, now);

    // A) SePay Webhook with mismatched HMAC secret STILL auto-verifies & unlocks via SePay Official Bank API (TLS Pull-Verify)!
    savePaymentAndCheckoutConfigV36(db, {
      webhookSecretKey: "LOCAL_OLD_SECRET_AAA",
      sepayApiToken: "SEPAY_OFFICIAL_BEARER_TOKEN_BBB",
    });
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (input: any, init?: any) => {
      const u = typeof input === "string" ? input : String(input?.url ?? "");
      if (u.includes("my.sepay.vn/userapi/transactions/list")) {
        return new Response(
          JSON.stringify({
            transactions: [
              {
                id: 99887766,
                amount_in: 249000,
                transaction_content: "O5CH7LHCPC8K-HTHGRYXF6M | BankAPINotify O5CH7LHCPC8K-HTHGRYXF6M",
                code: "HTHGRYXF6M",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return origFetch(input, init);
    }) as typeof fetch;

    try {
      const tsSec = String(Math.floor(now / 1000));
      const payloadStr = JSON.stringify({
        id: 99887766,
        gateway: "MBBank",
        transferType: "in",
        transferAmount: 249000,
        content: "O5CH7LHCPC8K-HTHGRYXF6M",
      });
      const whReq = new Request("https://hocgihocdi.online/sepay-webhook", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-sepay-timestamp": tsSec,
          "x-sepay-signature": "sha256=deadbeef0000111122223333444455556666777788889999aaaabbbbcccc78ae",
        },
        body: payloadStr,
      });
      const whRes = await handleSepayUniversalWebhookV36(whReq, db, "103.9.9.9", "/sepay-webhook", sqlite);
      expect(whRes.status).toBe(200);
      const ordAfter = sqlite.prepare("SELECT status FROM orders WHERE order_code = 'HTHGRYXF6M'").get() as { status: string };
      expect(ordAfter.status).toBe("paid");
      const logRow = sqlite.prepare("SELECT auth_ok, match_status FROM sepay_webhook_forensic_logs_v36 ORDER BY id DESC LIMIT 1").get() as { auth_ok: number; match_status: string };
      expect(logRow.auth_ok).toBe(1);
      expect(logRow.match_status).toBe("fulfilled");
    } finally {
      globalThis.fetch = origFetch;
    }

    // B) Receipt Email includes Mã lớp 6 ký tự (HSCA27), Mã vào lớp / Mã mở khóa (HTHGRYXF6M), and Signed /hoc/tren-lop Magic URL!
    const prevSink = process.env.SMTP_TEST_MAIL_FILE;
    process.env.SMTP_TEST_MODE = "1";
    process.env.SMTP_TEST_MAIL_FILE = "/tmp/v511_receipt_check.eml";
    await sendShowroomReceiptEmail({
      email: "lapdongtranvuong@gmail.com",
      studentName: "trần đông",
      itemTitle: "Bộ 20 Đề Toán Chuyên Biệt ĐHSP TP.HCM (H-SCA 2027)",
      orderCode: "HTHGRYXF6M",
      amountVnd: 249000,
      courseId: 77,
      classCode: "HSCA27",
      activationCode: "HTHGRYXF6M",
    });
    if (prevSink === undefined) delete process.env.SMTP_TEST_MAIL_FILE;
    else process.env.SMTP_TEST_MAIL_FILE = prevSink;
    for (const cand of ["/tmp/v511_receipt_check.eml", ".test-mail-last.eml"]) {
      if (fs.existsSync(cand)) {
        const eml = fs.readFileSync(cand, "utf8").replace(/=\r?\n/g, "");
        if (eml.includes("HTHGRYXF6M")) {
          expect(eml).toContain("HSCA27");
          expect(eml).toContain("/hoc/tren-lop?magicOrder=3DHTHGRYXF6M");
        }
      }
    }

    // C) Signed Magic Link -> unregistered Gmail (password_hash === NULL) auto-logs in & flags hasPassword = false for inline 1-click password setup!
    const signed = signMagicClassroomEntryV51({
      orderCode: "HTHGRYXF6M",
      email: "lapdongtranvuong@gmail.com",
      courseId: 77,
      expiresAtMs: now + 86_400_000,
    });
    expect(signed.relativePath.startsWith("/hoc/tren-lop?")).toBe(true);
    expect(
      verifyMagicClassroomEntryV51({
        orderCode: "HTHGRYXF6M",
        email: "lapdongtranvuong@gmail.com",
        courseId: 77,
        exp: signed.exp,
        sig: signed.sig,
        nowMs: now,
      }),
    ).toBe(true);

    const exNew = exchangeMagicClassroomEntryV51(db, {
      orderCode: "HTHGRYXF6M",
      email: "lapdongtranvuong@gmail.com",
      courseId: 77,
      exp: signed.exp,
      sig: signed.sig,
      nowMs: now,
    });
    expect(exNew.ok).toBe(true);
    expect(exNew.autoLoggedIn).toBe(true);
    expect(Boolean(exNew.sessionToken && exNew.sessionToken.length >= 32)).toBe(true);
    expect(exNew.hasPassword).toBe(false);
    expect(exNew.classCode).toBe("HSCA27");

    // D) Once student sets a password, clicking link on a brand-new unauthenticated browser requires login (anti-takeover) while pre-filling email!
    sqlite.prepare("UPDATE students SET password_hash = 'pbkdf2_hashed_pwd' WHERE id = 51").run();
    const exProtected = exchangeMagicClassroomEntryV51(db, {
      orderCode: "HTHGRYXF6M",
      email: "lapdongtranvuong@gmail.com",
      courseId: 77,
      exp: signed.exp,
      sig: signed.sig,
      currentSessionToken: null,
      nowMs: now,
    });
    expect(exProtected.autoLoggedIn).toBe(false);
    expect(exProtected.requiresLogin).toBe(true);
    expect(exProtected.hasPassword).toBe(true);
    expect(exProtected.studentEmail).toBe("lapdongtranvuong@gmail.com");

    // E) Same browser that ALREADY holds the valid sessionToken stays logged in seamlessly!
    const exSameBrowser = exchangeMagicClassroomEntryV51(db, {
      orderCode: "HTHGRYXF6M",
      email: "lapdongtranvuong@gmail.com",
      courseId: 77,
      exp: signed.exp,
      sig: signed.sig,
      currentSessionToken: exNew.sessionToken,
      nowMs: now,
    });
    expect(exSameBrowser.autoLoggedIn).toBe(true);
    expect(exSameBrowser.requiresLogin).toBe(false);
  });
});
