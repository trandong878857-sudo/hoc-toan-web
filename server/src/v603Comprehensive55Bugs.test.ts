import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { Database } from "bun:sqlite";
import {
  checkCommercialSolutionVideoLockedV603,
  checkLibraryExamPackEntitlementV603,
  computeVactIrtScaledScoresV603,
  deriveGuestSatUserIdV603,
  detectSpecializedExamFlavorV603,
  extractHscaStatementNumbersV603,
  gradeHscaStatementComboThousandthsV603,
  gradeVsatMatchingHundredthsV603,
  gradeVsatTrueFalseHundredthsV603,
  isHscaStatementComboQuestionV603,
  isVsatMatchingAnswerV603,
  runV603BootDataHygieneDb,
  scrubInternalCurriculumJargonV603,
  summarizeHscaScore2027V603,
} from "./v603ExamScoringAndPaywall";
import {
  FORMULA_SEED_CARDS,
  inferExamFormulaMode,
  selectPreExamFormulaCards,
} from "./adaptive/formulaSeedData";
import {
  calculateDigitalSatMathScaledScore,
  DigitalSatExamService,
} from "./digitalSatExamService";
import { buildAppleAppSiteAssociation, buildAndroidAssetLinks } from "./shareFrameService";
import { BASE_SECURITY_HEADERS, injectSeoCanonicalAndMetaIntoIndexHtml, isLegitimateSpaRouteV34 } from "./sepayV34Extensions";

const WEB_ROOT = path.resolve(import.meta.dir, "../..");
const MOBILE_ROOT = path.resolve(WEB_ROOT, "../hoc-toan-mobile");

describe("V6.0.3 Web & V6.0.2 Mobile — 55-Bug Comprehensive Audit Verification (Pass 1)", () => {
  test("Group II (GATE-01..05): 4-group formula classification with 0 ALTER TABLE & 3-card school-exam SGK warm-up", () => {
    // 0 ALTER TABLE invariant: still 79 cards across core, fast_trick, param_m
    expect(FORMULA_SEED_CARDS.length).toBe(79);
    const tiers = new Set(FORMULA_SEED_CARDS.map((c) => c.tier));
    expect([...tiers].sort()).toEqual(["core", "fast_trick", "param_m"]);

    // GATE-02: School exam with 'Trường THPT' + 'CK2' / 'HK2' must be lesson_periodic with core-only tier (NOT thpt_vact!)
    const modeCk2 = inferExamFormulaMode({
      title: "Đề kiểm tra Cuối kỳ 2 Toán 12 - Trường THPT Nguyễn Thượng Hiền",
      examType: "Cuối kỳ 2",
    });
    expect(modeCk2.mode).toBe("lesson_periodic");
    expect(modeCk2.allowedTiers).toEqual(["core"]);

    // True TN THPT exam remains thpt_vact
    const modeTn = inferExamFormulaMode({
      title: "Đề thi thử Tốt nghiệp THPT Quốc gia 2027 môn Toán",
      examType: "TN THPT",
    });
    expect(modeTn.mode).toBe("thpt_graduation");

    // GATE-03 & GATE-04: Default pre-exam warm-up selects 3 lightweight core SGK cards for periodic exams
    const selected = selectPreExamFormulaCards(FORMULA_SEED_CARDS, {
      title: "Đề kiểm tra Cuối kỳ 2 Toán 12 - Trường THPT Nguyễn Thượng Hiền",
      examType: "Cuối kỳ 2",
      examGrade: "12",
      knowledgeCodes: ["12.C4.INTEGRAL", "12.C5.PLANE_LINE_SPHERE"],
      masteryBySlug: new Map(),
      allowedTiersOverride: ["core"],
    });
    expect(selected.mode).toBe("lesson_periodic");
    expect(selected.cards.length).toBe(3);
    expect(selected.cards.every((c) => c.tier === "core")).toBe(true);

    // Explicit limit: 6 remains backward-compatible
    const selected6 = selectPreExamFormulaCards(FORMULA_SEED_CARDS, {
      title: "Đề thi thử Tốt nghiệp THPT Quốc gia 2027 môn Toán",
      examType: "TN THPT",
      examGrade: "12",
      knowledgeCodes: ["12.C4.INTEGRAL"],
      masteryBySlug: new Map(),
      limit: 6,
    });
    expect(selected6.cards.length).toBe(6);

    // GATE-05: Web & Mobile PreExamFormulaGate default to limit: 3 and prominent skip button
    const webGate = fs.readFileSync(path.join(WEB_ROOT, "client/src/PreExamFormulaGate.tsx"), "utf8");
    expect(webGate).toContain("limit: 3");
    expect(webGate).toContain("Bỏ qua, vào làm đề ngay →");
    const mobGate = fs.readFileSync(path.join(MOBILE_ROOT, "src/components/PreExamFormulaGate.tsx"), "utf8");
    expect(mobGate).toContain("limit: 3");
    expect(mobGate).toContain("Bỏ qua, vào làm đề ngay →");
  });

  test("Group III (EXAM-01..03): H-SCA 10.0-point scale (40 x 0.25đ), Q21-25 0.125đ partial credit & 2027 No-Học-bạ rule", () => {
    expect(detectSpecializedExamFlavorV603({ title: "Đề H-SCA ĐHSP TP.HCM Số 04", examType: "ĐGNL H-SCA" })).toBe("hsca");

    const promptQ21 =
      "Cho hàm số $y=f(x)$. Xét các mệnh đề sau:\n[**1.**] Hàm số đồng biến trên $(0;2)$.\n[**2.**] Hàm số đạt cực đại tại $x=0$.\n[**3.**] $f(1)=3$.\n[**4.**] Đồ thị cắt trục tung tại $(0;1)$.";
    expect(extractHscaStatementNumbersV603(promptQ21)).toEqual([1, 2, 3, 4]);
    expect(
      isHscaStatementComboQuestionV603({
        questionType: "short_answer",
        promptTex: promptQ21,
        answerTex: "13",
      }),
    ).toBe(true);

    // Full match -> 250 thousandths (0,25đ)
    const full = gradeHscaStatementComboThousandthsV603("31", "1, 3");
    expect(full.earnedThousandths).toBe(250);
    expect(full.allCorrect).toBe(true);

    // Single option selected & belongs to correct set -> 125 thousandths (0,125đ) per official HCMUE spec p.4/8
    const half = gradeHscaStatementComboThousandthsV603("3", "13");
    expect(half.earnedThousandths).toBe(125);
    expect(half.partialCredit).toBe(true);

    // Picking 2 options with 1 wrong -> 0
    const wrongTwo = gradeHscaStatementComboThousandthsV603("12", "13");
    expect(wrongTwo.earnedThousandths).toBe(0);

    // 40 questions: 38 full (38*250 = 9500) + 1 half (125) + 1 wrong (0) = 9625 / 10000 thousandths = 9,625 -> certificate 9,6 / 10,0
    const items = [
      ...Array.from({ length: 20 }, () => ({ earnedThousandths: 250, maxThousandths: 250, partIndex: 1 as const })),
      ...Array.from({ length: 3 }, () => ({ earnedThousandths: 250, maxThousandths: 250, partIndex: 2 as const })),
      { earnedThousandths: 125, maxThousandths: 250, partIndex: 2 as const, partialCredit: true },
      { earnedThousandths: 0, maxThousandths: 250, partIndex: 2 as const },
      ...Array.from({ length: 5 }, () => ({ earnedThousandths: 250, maxThousandths: 250, partIndex: 3 as const })),
      ...Array.from({ length: 10 }, () => ({ earnedThousandths: 250, maxThousandths: 250, partIndex: 4 as const })),
    ];
    const summary = summarizeHscaScore2027V603(items);
    expect(summary.scaleMax).toBe(10);
    expect(summary.usesTranscriptHocBa).toBe(false);
    expect(summary.exactScore10).toBe(9.625);
    expect(summary.certificateScore10).toBe(9.6);
    expect(summary.part2Half).toBe(1);
    expect(summary.admissionNoteVi).toContain("bỏ hoàn toàn xét tuyển Học bạ");
  });

  test("Group III (EXAM-04..06): Digital SAT Bluebook routing, 0/44 HARD -> 200 floor, isolated guest ID & 'A.' prefix grading", () => {
    // EXAM-05: Isolated negative guest IDs
    const g1 = deriveGuestSatUserIdV603("dsatg_session_alpha_123456");
    const g2 = deriveGuestSatUserIdV603("dsatg_session_beta_654321");
    expect(g1).toBeLessThan(0);
    expect(g2).toBeLessThan(0);
    expect(g1).not.toBe(g2);

    // EXAM-05: 0/44 on HARD route returns 200 floor, 44/44 returns 800 ceiling
    expect(calculateDigitalSatMathScaledScore(0, 0, "HARD")).toBe(200);
    expect(calculateDigitalSatMathScaledScore(0, 0, "EASY")).toBe(200);
    expect(calculateDigitalSatMathScaledScore(22, 22, "HARD")).toBe(800);

    // EXAM-06: End-to-end DigitalSatExamService grades 'A.' DB answer prefix & marks review isCorrect = true
    const db = new Database(":memory:");
    db.exec(`
      CREATE TABLE library_exams (id INTEGER PRIMARY KEY, title TEXT, exam_type TEXT, status TEXT, visibility TEXT, owner_id INTEGER);
      INSERT INTO library_exams VALUES (825, 'Digital SAT Math - Đề số 01', 'Digital SAT', 'published', 'public', 0);
      CREATE TABLE library_exam_questions (
        id INTEGER PRIMARY KEY, exam_id INTEGER, bank_question_id INTEGER, section TEXT, position INTEGER,
        question_type TEXT, prompt_tex TEXT, options_json TEXT, answer_tex TEXT, explanation_tex TEXT
      );
      INSERT INTO library_exam_questions VALUES (101, 825, NULL, 'I', 1, 'multiple_choice', 'Solve 2x=4', '["A. 2","B. 4","C. 6","D. 8"]', 'A.', 'x=2');
      INSERT INTO library_exam_questions VALUES (201, 825, NULL, 'II', 2, 'short_answer', 'Value of 3+4', '[]', '7', '3+4=7');
      CREATE TABLE question_adaptive_meta (question_source TEXT, question_id INTEGER, lesson_code TEXT);
      CREATE TABLE bank_questions (id INTEGER PRIMARY KEY, parent_question_id INTEGER);
      CREATE TABLE solution_videos (id INTEGER PRIMARY KEY, bank_question_id INTEGER, video_url TEXT, title TEXT);
    `);
    const svc = new DigitalSatExamService(db);
    const started = svc.startOrResumeSatAttempt(g1, 825);
    expect(started.status).toBe("IN_MODULE_1");
    const m2 = svc.submitModule1AndRoute(g1, started.attemptId, { "101": { answer: "A" } });
    expect(m2.status).toBe("IN_MODULE_2");
    const finished = svc.submitModule2AndFinish(g1, started.attemptId, { "201": { answer: "7" } });
    expect(finished.module1Correct).toBe(1);
    expect(finished.module2Correct).toBe(1);
    expect(finished.module1Review[0].isCorrect).toBe(true);
    db.close();

    // EXAM-04: Both Web & Mobile route Digital SAT exams to Bluebook player
    const webLib = fs.readFileSync(path.join(WEB_ROOT, "client/src/ExamLibrary.tsx"), "utf8");
    expect(webLib).toContain("/digital-sat/");
    const mobExamDetail = fs.readFileSync(path.join(MOBILE_ROOT, "src/app/(app)/exam/[id].tsx"), "utf8");
    expect(mobExamDetail).toContain("/(app)/digital-sat/");
  });

  test("Group III (EXAM-07..10) & DRIVE-14/16: V-ACT 300/1200 IRT, V-SAT 150 scale & 4-layer Commercial Paywall", () => {
    // V-ACT 30-question Math -> 300 scale
    const vact30 = computeVactIrtScaledScoresV603(
      Array.from({ length: 30 }, (_, i) => ({ correct: i < 20, level: (i % 4) + 1 })),
    );
    expect(vact30.scaleMaxPoints).toBe(300);
    expect(vact30.totalScaledPoints).toBeGreaterThan(180);
    expect(vact30.totalScaledPoints).toBeLessThan(240);
    expect(vact30.perItemMaxHundredths.reduce((a, b) => a + b, 0)).toBe(30000);

    // V-ACT 120-question full -> 1200 scale
    const vact120 = computeVactIrtScaledScoresV603(
      Array.from({ length: 120 }, () => ({ correct: true, level: 3 })),
    );
    expect(vact120.scaleMaxPoints).toBe(1200);
    expect(vact120.totalScaledPoints).toBe(1200);

    // V-SAT 150-point scale: True/False 1-2-3-6đ & 4-sub-item Matching 1.5đ x 4 = 6.0đ
    expect(gradeVsatTrueFalseHundredthsV603(1).pointsHundredths).toBe(100);
    expect(gradeVsatTrueFalseHundredthsV603(2).pointsHundredths).toBe(200);
    expect(gradeVsatTrueFalseHundredthsV603(3).pointsHundredths).toBe(300);
    expect(gradeVsatTrueFalseHundredthsV603(4).pointsHundredths).toBe(600);
    expect(isVsatMatchingAnswerV603("1-B, 2-D, 3-A, 4-C")).toBe(true);
    const matchRes = gradeVsatMatchingHundredthsV603("1-B, 2-D, 3-E, 4-C", "1-B, 2-D, 3-A, 4-C");
    expect(matchRes.pointsHundredths).toBe(450); // 3 * 1,5đ = 4,5đ
    expect(matchRes.maxPointsHundredths).toBe(600);

    // Paywall: HSCA-01 (826) & DSAT-01 (825) are FREE; HSCA-04 (829) & DSAT-02 (836) are LOCKED for guests/unentitled students
    const db = new Database(":memory:");
    db.exec(`
      CREATE TABLE courses (id INTEGER PRIMARY KEY, title TEXT, status TEXT, product_kind TEXT, target_segment TEXT, price_vnd INTEGER);
      INSERT INTO courses VALUES (30, 'Gói 20 Đề Thực Chiến H-SCA ĐHSP TP.HCM 2027', 'published', 'exam_pack', 'hsca', 249000);
      INSERT INTO courses VALUES (25, 'Gói 20 Đề Digital SAT Math Adaptive 2027', 'published', 'exam_pack', 'sat', 399000);
      INSERT INTO courses VALUES (24, 'Gói 20 Đề ĐGNL V-ACT ĐHQG TP.HCM 2027', 'published', 'exam_pack', 'vact', 299000);
      CREATE TABLE library_exams (id INTEGER PRIMARY KEY, title TEXT, exam_type TEXT, owner_id INTEGER DEFAULT 0);
      INSERT INTO library_exams VALUES (826, 'HSCA-01: Đề ĐGNL Chuyên Biệt ĐHSP TP.HCM Số 01', 'ĐGNL H-SCA', 0);
      INSERT INTO library_exams VALUES (829, 'HSCA-04: Đề ĐGNL Chuyên Biệt ĐHSP TP.HCM Số 04', 'ĐGNL H-SCA', 0);
      INSERT INTO library_exams VALUES (825, 'Đề số 01 - Digital SAT Math', 'Digital SAT', 0);
      INSERT INTO library_exams VALUES (836, 'DSAT-MATH-02', 'Digital SAT', 0);
      CREATE TABLE library_exam_questions (id INTEGER PRIMARY KEY, exam_id INTEGER, bank_question_id INTEGER);
      INSERT INTO library_exam_questions VALUES (1, 826, 1001);
      INSERT INTO library_exam_questions VALUES (2, 829, 2004);
      CREATE TABLE course_enrollments (id INTEGER PRIMARY KEY, course_id INTEGER, student_id INTEGER, status TEXT);
      CREATE TABLE student_entitlements (id INTEGER PRIMARY KEY, student_id INTEGER, scope_id TEXT, status TEXT, expires_at_ms INTEGER);
      CREATE TABLE exam_share_links (id INTEGER PRIMARY KEY, library_exam_id INTEGER, owner_id INTEGER DEFAULT 0, is_self_service INTEGER DEFAULT 1, enabled INTEGER DEFAULT 1);
      INSERT INTO exam_share_links VALUES (99, 829, 0, 1, 1);
      CREATE TABLE student_lesson_step_progress (id INTEGER PRIMARY KEY, student_key TEXT);
      INSERT INTO student_lesson_step_progress VALUES (1, 'guest:preview');
    `);

    const freeHsca01 = checkLibraryExamPackEntitlementV603(db, { libraryExamId: 826 });
    expect(freeHsca01.isFreePreview).toBe(true);
    expect(freeHsca01.locked).toBe(false);

    const lockedHsca04 = checkLibraryExamPackEntitlementV603(db, { libraryExamId: 829 });
    expect(lockedHsca04.isCommercialPackExam).toBe(true);
    expect(lockedHsca04.locked).toBe(true);
    expect(lockedHsca04.requiredCourseId).toBe(30);

    // Enrolled student unlocks HSCA-04
    db.exec(`INSERT INTO course_enrollments VALUES (1, 30, 77, 'active');`);
    const unlockedHsca04 = checkLibraryExamPackEntitlementV603(db, { libraryExamId: 829, studentId: 77 });
    expect(unlockedHsca04.locked).toBe(false);

    // Commercial video paywall (DRIVE-14 / EXAM-10): free sample video unlocked, paid HSCA-04 video locked for guest & unlocked for student 77
    expect(
      checkCommercialSolutionVideoLockedV603(db, { videoId: 10, kind: "hsca", bankQuestionId: 1001 }).locked,
    ).toBe(false);
    expect(
      checkCommercialSolutionVideoLockedV603(db, { videoId: 11, kind: "hsca", bankQuestionId: 2004 }).locked,
    ).toBe(true);
    expect(
      checkCommercialSolutionVideoLockedV603(db, { videoId: 11, kind: "hsca", bankQuestionId: 2004, studentId: 77 }).locked,
    ).toBe(false);

    // Boot data hygiene cleans 'guest:preview' (DRIVE-08) & disables leaked open share links on paid pack exams (DRIVE-16)
    runV603BootDataHygieneDb(db);
    const guestRows = db.query(`SELECT COUNT(*) AS c FROM student_lesson_step_progress WHERE student_key = 'guest:preview'`).get() as { c: number };
    expect(guestRows.c).toBe(0);
    const leakedLink = db.query(`SELECT enabled FROM exam_share_links WHERE id = 99`).get() as { enabled: number };
    expect(leakedLink.enabled).toBe(0);
    db.close();
  });

  test("Group I (DRIVE-01..17) & Group IV (LIVE-01..23): Static assets, SEO, security headers, deep links & UI fixes verified", () => {
    // DRIVE-03: Internal jargon scrubber (including Unicode 'LĐ' followed by whitespace/punctuation)
    const cleaned = scrubInternalCurriculumJargonV603("Kho 433 trang LĐ và 486 trang LĐ chuẩn (0 cf) · 0đ API · Built-in");
    expect(cleaned).not.toContain("433 trang LĐ");
    expect(cleaned).not.toContain("486 trang LĐ");
    expect(cleaned).not.toContain("(0 cf)");
    expect(cleaned).not.toContain("0đ API");

    // LIVE-07: Real binary PNG og-banner.png (1200x630, PNG magic bytes 89 50 4E 47)
    const ogBuf = fs.readFileSync(path.join(WEB_ROOT, "client/public/og-banner.png"));
    expect(ogBuf.length).toBeGreaterThan(10_000);
    expect(ogBuf[0]).toBe(0x89);
    expect(ogBuf[1]).toBe(0x50);
    expect(ogBuf[2]).toBe(0x4e);
    expect(ogBuf[3]).toBe(0x47);

    // LIVE-23: /manifest.json valid JSON
    const manifestJson = JSON.parse(fs.readFileSync(path.join(WEB_ROOT, "client/public/manifest.json"), "utf8"));
    expect(manifestJson.short_name).toBeTruthy();

    // LIVE-02..05: Dockerfile 10001:10001 ownership & resilient sw.js Promise.allSettled
    const dockerfile = fs.readFileSync(path.join(WEB_ROOT, "Dockerfile"), "utf8");
    expect(dockerfile).toContain("10001:10001");
    const swJs = fs.readFileSync(path.join(WEB_ROOT, "client/public/sw.js"), "utf8");
    expect(swJs).toContain("Promise.allSettled");

    // LIVE-08: AASA & Android assetlinks.json aligned to online.hocgihocdi.app
    const aasa = buildAppleAppSiteAssociation();
    expect(JSON.stringify(aasa)).toContain("online.hocgihocdi.app");
    const assetLinks = buildAndroidAssetLinks();
    expect(Array.isArray(assetLinks)).toBe(true);
    expect(JSON.stringify(assetLinks)).toContain("online.hocgihocdi.app");

    // LIVE-19: Empty /sitemap-questions.xml still emits valid <urlset> with root URL
    const serverTsForSm = fs.readFileSync(path.join(WEB_ROOT, "server/src/standalone/server.ts"), "utf8");
    expect(serverTsForSm).toContain('pathname === "/sitemap-questions.xml"');
    expect(serverTsForSm).toContain("<url><loc>${reqOrigin}/</loc></url>");

    // LIVE-20: Canonical URL preserves ?course=<id> and ?library=1&exam=<id>
    const htmlSample = '<!doctype html><html><head><title>Test</title><link rel="canonical" href="https://hocgihocdi.online/" /></head><body></body></html>';
    const courseReq = new Request("https://www.hocgihocdi.online/?course=30&utm_source=fb", {
      headers: { "x-forwarded-host": "hocgihocdi.online" },
    });
    const courseHtml = injectSeoCanonicalAndMetaIntoIndexHtml(
      htmlSample,
      courseReq,
      new URL(courseReq.url),
    );
    expect(courseHtml).toContain('href="https://hocgihocdi.online/?course=30"');

    // LIVE-01, LIVE-06, LIVE-17, LIVE-18, LIVE-21, LIVE-22 in server.ts & securityW3.ts
    expect(serverTsForSm).toContain('pathname.startsWith("/api/action/")');
    expect(serverTsForSm).toContain('pathname === "/health" || pathname === "/api/health"');
    expect(isLegitimateSpaRouteV34("/chinh-sach/dieu-khoan")).toBe(true);
    expect(isLegitimateSpaRouteV34("/lien-he")).toBe(true);
    const hdrJson = JSON.stringify(BASE_SECURITY_HEADERS).toLowerCase();
    expect(hdrJson).toContain("strict-transport-security");
    expect(hdrJson).toContain("content-security-policy");

    // DRIVE-01..08, DRIVE-12..17 UI checks across Web & Mobile
    const mobMath = fs.readFileSync(path.join(MOBILE_ROOT, "src/components/MathContent.tsx"), "utf8");
    expect(mobMath).toContain("stripLeadingOptionPrefix");
    const mobAsk = fs.readFileSync(path.join(MOBILE_ROOT, "src/app/(app)/(tabs)/ask.tsx"), "utf8");
    expect(mobAsk).toContain("modeChipsGrid");
    const mobVideos = fs.readFileSync(path.join(MOBILE_ROOT, "src/app/(app)/(tabs)/videos.tsx"), "utf8");
    expect(mobVideos).toContain("Phóng rõ chữ");
    const mobAccount = fs.readFileSync(path.join(MOBILE_ROOT, "src/components/StudentAccountScreen.tsx"), "utf8");
    expect(mobAccount).toContain("predictSchoolUpcomingExam");
    expect(mobAccount).toMatch(/v6\.0\.[234]/);
    const webPrintCss = fs.readFileSync(path.join(WEB_ROOT, "client/src/lesson-study-player.css"), "utf8");
    expect(webPrintCss).toContain("@media print");
    const webCalc = fs.readFileSync(path.join(WEB_ROOT, "client/src/SatZeroCostGraphingCalc.tsx"), "utf8");
    expect(webCalc).toContain("Xóa biểu thức");
  });
});
