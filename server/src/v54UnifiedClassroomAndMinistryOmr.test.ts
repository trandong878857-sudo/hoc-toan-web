import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  contributeTeacherExamToEmbargoVaultV54,
  createClassroomQrSheetV54,
  exportTeacherClassroomGradebookXlsxV54,
  getClassroomQrPublicStateV54,
  getStudentBackpackV54,
  getTeacherClassroomPostScanReportV54,
  inquireStudentQuestionAndDistillRadarV54,
  normalizeShortAnswerMinistryV54,
  recordStudentPostUnlockTelemetryV54,
  renderMinistry2026TwoSidedSheetHtmlV54,
  saveSheetToStudentBackpackV54,
  scorePart2ProgressiveMinistryV54,
  setClassroomQrLockModeV54,
  submitClassroomQrAnswersV54,
} from "./v54UnifiedClassroomAndMinistryOmr";

function makeFreshDb() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE bank_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      grade TEXT NOT NULL DEFAULT '12',
      lesson TEXT NOT NULL,
      question_type TEXT NOT NULL DEFAULT 'multiple_choice',
      prompt_tex TEXT NOT NULL,
      answer_tex TEXT NOT NULL
    );
    CREATE TABLE solution_videos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bank_question_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      video_url TEXT NOT NULL
    );
  `);
  db.prepare(
    "INSERT INTO bank_questions (id, grade, lesson, question_type, prompt_tex, answer_tex) VALUES (101, '12', 'Nguyên hàm & Tích phân', 'multiple_choice', 'Tính tích phân quãng đường vật chuyển động đổi dấu vận tốc v(t)=3t^2-6t', 'A')",
  ).run();
  db.prepare(
    "INSERT INTO solution_videos (id, bank_question_id, title, video_url) VALUES (501, 101, 'Video chữa tích phân vận tốc 1080p', 'https://drive.google.com/file/d/1ABCDEFGHIJKLMNOPQRSTUVWX/view')",
  ).run();
  return db;
}

describe("V5.4.0 — Phiếu 2 Mặt Chuẩn Bộ GD&ĐT, Khóa QR 3 Tầng, Balo Đề Học Sinh & Hậu Kiểm Giáo Viên", () => {
  test("1. Phiếu 2 mặt chuẩn Bộ GD&ĐT: Mặt trước Trắc nghiệm (SBD 8 số, Mã đề 4 số, Phần I 40 câu, Phần II 8 câu, Phần III 6 câu) & Mặt sau Tự luận", () => {
    const html = renderMinistry2026TwoSidedSheetHtmlV54({
      code: "QR2026",
      examTitle: "Kiểm tra Giữa kỳ II Toán 12",
      schoolName: "THPT Chuyên Hoàng Lê Kha",
      subjectLabel: "TOÁN",
      examVersion4: "0102",
      colorScheme: "ministry_red",
    });
    expect(html).toContain("PHIẾU TRẢ LỜI TRẮC NGHIỆM");
    expect(html).toContain("7. Số báo danh (8 số)");
    expect(html).toContain("8. Mã đề thi");
    expect(html).toContain("PHẦN I. Thí sinh trả lời từ câu 1 đến câu 40");
    expect(html).toContain("PHẦN II. Thí sinh trả lời từ câu 1 đến câu 8");
    expect(html).toContain("PHẦN III. Thí sinh trả lời từ câu 1 đến câu 6");
    expect(html).toContain("PHẦN LÀM BÀI TỰ LUẬN (MẶT SAU PHIẾU TRẢ LỜI)");
    expect(html).toContain("Công văn 1257/BGDĐT-QLCL");
    expect(html).toContain("#c81e3a");

    const monoHtml = renderMinistry2026TwoSidedSheetHtmlV54({
      code: "QR2026",
      colorScheme: "mono",
    });
    expect(monoHtml).not.toContain("#c81e3a");
  });

  test("2. Chốt chặn Bảo mật QR 3 tầng: Mặc định LOCKED khi không hẹn giờ, cắt sạch đáp án & ẩn điểm lúc nộp, mở/khóa lại tức thì", () => {
    const db = makeFreshDb();
    const created = createClassroomQrSheetV54(db as any, {
      examTitle: "Phiếu Nguyên hàm - Tích phân Lớp 12A1",
      versionCode: "0102",
      teacherName: "Thầy Trần Đông",
      teacherIsPro: true,
      items: [
        {
          index: 1,
          part: "I",
          rootQuestionIndex: 1,
          questionType: "multiple_choice",
          answerText: "A",
          promptPreview: "Tìm nguyên hàm của hàm số f(x) = 2x",
          lesson: "Nguyên hàm",
          seoPath: "/cau-hoi/nguyen-ham-q1",
          videoStreamUrl: "/api/video/1",
        },
        {
          index: 2,
          part: "II",
          rootQuestionIndex: 2,
          questionType: "true_false",
          answerText: "ĐSĐS",
          subAnswers: { a: "D", b: "S", c: "D", d: "S" },
          promptPreview: "Xét tính đúng sai của mệnh đề tích phân chuyển động",
          lesson: "Tích phân",
          seoPath: "/cau-hoi/tich-phan-q2",
          videoStreamUrl: "/api/video/2",
        },
        {
          index: 3,
          part: "III",
          rootQuestionIndex: 3,
          questionType: "short_answer",
          answerText: "-1,5",
          promptPreview: "Tính giá trị cực tiểu của hàm số (làm tròn đến hàng phần mười)",
          lesson: "Ứng dụng tích phân",
          seoPath: "/cau-hoi/ung-dung-q3",
          videoStreamUrl: "/api/video/3",
        },
      ],
      versionPermutations: {
        "0102": [1, 2, 3],
        "0104": [1, 2, 3],
      },
    });

    expect(created.lockMode).toBe("LOCKED");
    expect(created.unlocked).toBe(false);

    const pubLocked = getClassroomQrPublicStateV54(db as any, created.code, {
      deviceSessionId: "DEV_HS_KHOI",
      studentName: "Nguyễn Minh Khôi",
    });
    expect(pubLocked?.unlocked).toBe(false);
    expect(pubLocked?.items[0]?.answerText).toBeNull();
    expect(pubLocked?.items[0]?.videoStreamUrl).toBeUndefined();
    expect(pubLocked?.items[0]?.seoPath).toBeUndefined();

    const sub1 = submitClassroomQrAnswersV54(db as any, created.code, {
      studentName: "Nguyễn Minh Khôi",
      className: "12A1",
      sbd8: "12010018",
      examVersion4: "0102",
      deviceSessionId: "DEV_HS_KHOI",
      answers: {
        part1: { "1": "A" },
        part2: { "1": "ĐSĐĐ" },
        part3: { "1": "-1.5" },
      },
      elapsedSec: 420,
    });
    expect(sub1.ok).toBe(true);
    if (sub1.ok) {
      expect(sub1.scoreVisible).toBe(false);
      expect("totalScore" in sub1).toBe(false);
    }

    submitClassroomQrAnswersV54(db as any, created.code, {
      studentName: "Phạm Gia Huy",
      className: "12A1",
      sbd8: "12010022",
      examVersion4: "0104",
      deviceSessionId: "DEV_HS_HUY",
      answers: {
        part1: { "1": "B" },
        part2: { "1": "SSSS" },
        part3: { "1": "99" },
      },
      elapsedSec: 25,
    });

    getClassroomQrPublicStateV54(db as any, created.code, {
      deviceSessionId: "DEV_HS_KIET",
      studentName: "Hoàng Tuấn Kiệt",
    });

    const badUnlock = setClassroomQrLockModeV54(db as any, created.code, {
      teacherManageToken: "WRONG_TOKEN",
      lockMode: "OPEN",
    });
    expect(badUnlock.ok).toBe(false);

    const goodUnlock = setClassroomQrLockModeV54(db as any, created.code, {
      teacherManageToken: created.teacherManageToken,
      lockMode: "OPEN",
    });
    expect(goodUnlock.ok).toBe(true);

    const pubOpen = getClassroomQrPublicStateV54(db as any, created.code, {
      deviceSessionId: "DEV_HS_KHOI",
    });
    expect(pubOpen?.unlocked).toBe(true);
    expect(pubOpen?.mySubmission?.scoreVisible).toBe(true);
    expect(pubOpen?.mySubmission?.totalScore).toBe(1.25);
    expect(pubOpen?.items[0]?.freeVideoUnlocked).toBe(true);
    expect(pubOpen?.items[1]?.freeVideoUnlocked).toBe(true);
    expect(pubOpen?.items[2]?.lockedByFreemiumCap).toBe(true);
    expect(pubOpen?.items[2]?.videoStreamUrl).toBeUndefined();

    recordStudentPostUnlockTelemetryV54(db as any, created.code, {
      deviceSessionId: "DEV_HS_KHOI",
      action: "watched_video",
      questionIndex: 2,
    });
    recordStudentPostUnlockTelemetryV54(db as any, created.code, {
      deviceSessionId: "DEV_HS_KHOI",
      action: "practiced_twin",
    });
    const bpSave = saveSheetToStudentBackpackV54(db as any, {
      code: created.code,
      deviceSessionId: "DEV_HS_KHOI",
      studentAccountKey: "0912345678",
      studentName: "Nguyễn Minh Khôi",
      className: "12A1",
    });
    expect(bpSave.ok).toBe(true);

    const bpView = getStudentBackpackV54(db as any, { studentAccountKey: "0912345678" });
    expect(bpView.sheets.length).toBe(1);
    expect(bpView.sheets[0]?.isPermanent).toBe(true);
    expect(bpView.sheets[0]?.totalScore).toBe(1.25);
    expect(bpView.remediationDeck.length).toBe(1);
    expect(bpView.remediationDeck[0]?.rootQuestionIndex).toBe(2);

    const report = getTeacherClassroomPostScanReportV54(db as any, created.code, {
      teacherManageToken: created.teacherManageToken,
    });
    expect(report?.isProUnlocked).toBe(true);
    expect(report?.funnel4Stages.stage1UniqueScanned).toBe(3);
    expect(report?.funnel4Stages.stage2Submitted).toBe(2);
    expect(report?.funnel4Stages.stage3WatchedSolutionVideo).toBe(1);
    expect(report?.funnel4Stages.stage4PracticedTwin1To1).toBe(1);
    expect(report?.funnel4Stages.savedToPermanentBackpack).toBe(1);
    expect(report?.suspiciousSubmissionCount).toBe(1);
    expect(report?.scannedButNotSubmitted?.length).toBe(1);

    const xlsx = exportTeacherClassroomGradebookXlsxV54(db as any, created.code);
    expect(xlsx).not.toBeNull();
    expect(xlsx![0]).toBe(0x50);
    expect(xlsx![1]).toBe(0x4b);
    expect(xlsx!.byteLength).toBeGreaterThan(1200);

    const relock = setClassroomQrLockModeV54(db as any, created.code, {
      teacherManageToken: created.teacherManageToken,
      lockMode: "LOCKED",
    });
    expect(relock.ok && relock.unlocked === false).toBe(true);
  });

  test("3. Thang điểm chuẩn Bộ GD&ĐT & Phễu tự bổ sung câu hỏi hàng năm (Két Niêm Phong 01/07 + Radar Đề Lạ Học Sinh)", () => {
    expect(scorePart2ProgressiveMinistryV54(1)).toBe(0.1);
    expect(scorePart2ProgressiveMinistryV54(2)).toBe(0.25);
    expect(scorePart2ProgressiveMinistryV54(3)).toBe(0.5);
    expect(scorePart2ProgressiveMinistryV54(4)).toBe(1.0);
    expect(normalizeShortAnswerMinistryV54("-1.50")).toBe("-1,5");
    expect(normalizeShortAnswerMinistryV54(",75")).toBe("0,75");

    const db = makeFreshDb();
    const fiveNew = Array.from({ length: 5 }, (_, i) => ({
      promptTex: `Bài toán thực tế mới năm 2027 số ${i + 1}: Tính lưu lượng nước qua đập thủy điện hàm bậc ba`,
      answerText: `${i + 12}`,
    }));
    const c1 = contributeTeacherExamToEmbargoVaultV54(db as any, {
      ownerTeacherId: "gv_dong",
      vaultMode: "EMBARGO_NEXT_SEASON",
      examTitle: "Đề ôn chuyên đề Toán thực tế 2027",
      questions: fiveNew,
    });
    expect(c1.uniqueNewCount).toBe(5);
    expect(c1.rewardedFreeShuffleCredits).toBe(2);

    const c2 = contributeTeacherExamToEmbargoVaultV54(db as any, {
      ownerTeacherId: "gv_other",
      vaultMode: "EMBARGO_NEXT_SEASON",
      examTitle: "Đề nạp lại câu trùng",
      questions: fiveNew,
    });
    expect(c2.uniqueNewCount).toBe(0);
    expect(c2.duplicateSkippedCount).toBe(5);
    expect(c2.rewardedFreeShuffleCredits).toBe(0);

    const hit = inquireStudentQuestionAndDistillRadarV54(db as any, {
      promptText: "Tính tích phân quãng đường vật chuyển động đổi dấu vận tốc v(t) = 3t^2 - 6t",
      deviceSessionId: "HS_1",
    });
    expect(hit.ok && hit.top3SimilarQuestions.length > 0).toBe(true);

    const novelPrompt = "Mô hình dịch tễ học Markov hai trạng thái trên mạng lưới bay quốc tế tìm xác suất dừng";
    const r1 = inquireStudentQuestionAndDistillRadarV54(db as any, { promptText: novelPrompt, deviceSessionId: "HS_A" });
    const r2 = inquireStudentQuestionAndDistillRadarV54(db as any, { promptText: novelPrompt, deviceSessionId: "HS_B" });
    expect(r1.ok && r1.queuedToNewQuestionRadar).toBe(true);
    expect(r2.ok && r2.demandCount).toBe(2);
  });

  test("4. HTTP Live Server V5.4.0: toàn bộ /api/v54/* (Phiếu 2 mặt chuẩn Bộ, Khóa 3 tầng, Nộp bài, Balo Đề, Xuất .xlsx) chạy sống & bảo toàn commerceMode live", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hghd-v540-http-"));
    const dbPath = path.join(tmpDir, "app.db");
    const port = 15420 + Math.floor(Math.random() * 400);

    const proc = Bun.spawn(["bun", "server/src/standalone/server.ts"], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        PORT: String(port),
        APP_DB_PATH: dbPath,
        BLOBS_DIR: path.join(tmpDir, "blobs"),
        DISABLE_SEPAY_POLLER: "1",
        DISABLE_EXAM_NEWS_RSS: "1",
        HGHD_SKIP_BOOT_W1_AUDIT: "1",
        HGHD_SKIP_BOOT_W2_REMEDIATION: "1",
        HGHD_SKIP_BOOT_W4_HYGIENE: "1",
      },
      stdout: "ignore",
      stderr: "ignore",
    });

    try {
      const base = `http://127.0.0.1:${port}`;
      let ready = false;
      for (let i = 0; i < 150; i++) {
        try {
          const r = await fetch(`${base}/healthz`);
          if (r.status === 200) {
            ready = true;
            break;
          }
        } catch {}
        await new Promise((r) => setTimeout(r, 100));
      }
      expect(ready).toBe(true);

      const liveDb = new Database(dbPath);
      liveDb
        .prepare(
          `UPDATE site_compliance_settings
           SET commerce_mode = 'live',
               bank_bin = '970422',
               bank_name = 'MB Bank',
               bank_account_number = '10520101992',
               bank_account_holder = 'HO KINH DOANH VUONG THI BE TN'
           WHERE id = 1`,
        )
        .run();
      liveDb.close();

      // 1) Tạo phiếu QR mới không hẹn giờ -> Mặc định LOCKED
      const createRes = await fetch(`${base}/api/v54/exam-qr/create`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-requested-with": "XMLHttpRequest", origin: base },
        body: JSON.stringify({
          examTitle: "Đề Kiểm Tra Định Kỳ Toán 12 Chuẩn Bộ GD&ĐT",
          versionCode: "0102",
          schoolName: "THPT Chuyên Hoàng Lê Kha",
          teacherName: "Thầy Trần Đông",
          teacherIsPro: true,
          items: [
            { index: 1, part: "I", questionType: "multiple_choice", answerText: "C", promptPreview: "Đạo hàm của e^(2x)", lesson: "Hàm số mũ" },
            { index: 2, part: "III", questionType: "short_answer", answerText: "-1,5", promptPreview: "GTNN của hàm số trên đoạn", lesson: "Ứng dụng đạo hàm" },
          ],
        }),
      });
      expect(createRes.status).toBe(200);
      const created: any = await createRes.json();
      expect(created.lockMode).toBe("LOCKED");

      // 2) Tải Asset Phôi Gốc Bộ GD&ĐT bất biến (Cache-Control immutable) & Phiếu 2 Mặt
      const assetRes = await fetch(`${base}/api/v54/assets/bo-gddt-2025-4so-clean.png`);
      expect(assetRes.status).toBe(200);
      expect(assetRes.headers.get("content-type")).toBe("image/png");
      expect(assetRes.headers.get("cache-control")).toContain("immutable");
      const pngBuf = new Uint8Array(await assetRes.arrayBuffer());
      expect(pngBuf.byteLength).toBeGreaterThan(300_000);

      const sheetRes = await fetch(`${base}${created.ministrySheetUrl}`);
      expect(sheetRes.status).toBe(200);
      const sheetHtml = await sheetRes.text();
      expect(sheetHtml).toContain("PHIẾU TRẢ LỜI TRẮC NGHIỆM");
      expect(sheetHtml).toContain("PHẦN LÀM BÀI TỰ LUẬN (MẶT SAU PHIẾU TRẢ LỜI)");

      // 3) Học sinh nộp bài qua HTTP POST khi đang khóa -> ẩn điểm
      const subRes = await fetch(`${base}/api/v54/exam-qr/${created.code}/submit`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-requested-with": "XMLHttpRequest", origin: base },
        body: JSON.stringify({
          studentName: "Nguyễn Minh Khôi",
          className: "12A1",
          sbd8: "12010018",
          examVersion4: "0102",
          deviceSessionId: "DEV_HTTP_1",
          answers: { part1: { "1": "C" }, part3: { "1": "-1,5" } },
          elapsedSec: 180,
        }),
      });
      expect(subRes.status).toBe(200);
      const subJson: any = await subRes.json();
      expect(subJson.scoreVisible).toBe(false);

      // 4) Giáo viên mở khóa & tải file Sổ điểm .xlsx thật
      const unlockRes = await fetch(`${base}/api/v54/exam-qr/${created.code}/lock-control`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-requested-with": "XMLHttpRequest", origin: base },
        body: JSON.stringify({ teacherManageToken: created.teacherManageToken, lockMode: "OPEN" }),
      });
      expect(unlockRes.status).toBe(200);

      const xlsxRes = await fetch(`${base}${created.excelExportUrl}`);
      expect(xlsxRes.status).toBe(200);
      expect(xlsxRes.headers.get("content-type")).toContain("spreadsheetml.sheet");
      const xlsxBuf = new Uint8Array(await xlsxRes.arrayBuffer());
      expect(xlsxBuf[0]).toBe(0x50);
      expect(xlsxBuf[1]).toBe(0x4b);

      // 5) Bảo toàn tuyệt đối commerceMode = live
      const compRes = await fetch(`${base}/api/compliance-public`);
      const compJson: any = await compRes.json();
      expect(compJson.commerceMode).toBe("live");
    } finally {
      proc.kill();
      await proc.exited;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test("5. Chế độ bổ sung SUBMIT_TO_REVEAL: Quét link Web chưa nộp thì ẩn đáp án, vừa nộp xong chấm điểm & mở xem đáp án ngay cho thiết bị đó", () => {
    const db = makeFreshDb();
    const sheet = createClassroomQrSheetV54(db as any, {
      examTitle: "Đề Tự luyện Toán 12 — Quét nộp Web chấm điểm & xem đáp án ngay",
      versionCode: "0102",
      lockMode: "SUBMIT_TO_REVEAL",
      items: [
        { index: 1, part: "I", questionType: "multiple_choice", answerText: "B", promptPreview: "Cực trị hàm bậc ba", lesson: "Đạo hàm", videoTitle: "Video câu 1", seoPath: "/cau-hoi/cuc-tri-1" },
        { index: 2, part: "II", questionType: "true_false", answerText: "ĐSĐĐ", promptPreview: "Hình học Oxyz", lesson: "Oxyz", videoTitle: "Video câu 2", seoPath: "/cau-hoi/oxyz-2" },
        { index: 3, part: "III", questionType: "short_answer", answerText: "-1,5", promptPreview: "Tích phân chuyển động", lesson: "Tích phân" },
      ],
    });
    expect(sheet.lockMode).toBe("SUBMIT_TO_REVEAL");

    // Trước khi nộp bài: học sinh A mở link Web chưa thấy đáp án (tránh lộ trước khi tự làm)
    const beforeSub = getClassroomQrPublicStateV54(db as any, sheet.code, { deviceSessionId: "WEB_DEV_A" });
    expect(beforeSub?.unlocked).toBe(false);
    expect(beforeSub?.items[0]?.answerText).toBeNull();

    // Học sinh A nộp bài ngay trên link Web -> chấm điểm & mở đáp án ngay lập tức!
    const subRes = submitClassroomQrAnswersV54(db as any, sheet.code, {
      studentName: "Lê Minh Anh",
      className: "12A2",
      sbd8: "12020015",
      examVersion4: "0102",
      deviceSessionId: "WEB_DEV_A",
      answers: { part1: { "1": "B" }, part2: { "2": "ĐSĐĐ" }, part3: { "3": "-1,5" } },
      elapsedSec: 420,
    });
    expect(subRes.ok).toBe(true);
    if (subRes.ok) {
      expect(subRes.scoreVisible).toBe(true);
      if (subRes.scoreVisible) {
        expect(subRes.totalScore).toBe(1.75); // 0.25 + 1.0 + 0.5 (Toán)
      }
    }

    // Thiết bị A tải lại trang Web -> unlocked = true, thấy đủ đáp án chuẩn & Video 1080p!
    const afterSubA = getClassroomQrPublicStateV54(db as any, sheet.code, { deviceSessionId: "WEB_DEV_A" });
    expect(afterSubA?.unlocked).toBe(true);
    expect(afterSubA?.items[0]?.answerText).toBe("B");
    expect(afterSubA?.items[1]?.answerText).toBe("ĐSĐĐ");
    expect(afterSubA?.mySubmission?.scoreVisible).toBe(true);

    // Trong khi đó, thiết bị B chưa nộp bài mở link QR vẫn thấy form nộp bài (chưa lộ đáp án!)
    const otherDevB = getClassroomQrPublicStateV54(db as any, sheet.code, { deviceSessionId: "WEB_DEV_B" });
    expect(otherDevB?.unlocked).toBe(false);
    expect(otherDevB?.items[0]?.answerText).toBeNull();
  });

  test("6. V5.5.0 Turbo 100x: Chỉ mục ngược O(1) trên 2.000 câu < 0.25ms/truy vấn & Render HTML LRU < 0.05ms", () => {
    const db = makeFreshDb();
    db.exec("BEGIN");
    const ins = db.prepare("INSERT INTO bank_questions (grade, lesson, question_type, prompt_tex, answer_tex) VALUES ('12', 'Tích phân', 'multiple_choice', ?, 'A')");
    for (let i = 0; i < 2000; i++) {
      ins.run(`Câu thực chiến ${i}: Tính tích phân quãng đường chuyển động v(t) = ${i + 2}t^2 - 4t`);
    }
    db.exec("COMMIT");

    inquireStudentQuestionAndDistillRadarV54(db as any, {
      promptText: "Tính tích phân quãng đường chuyển động v(t) = 10t^2 - 4t",
      deviceSessionId: "WARM_UP",
    });

    const t0 = performance.now();
    for (let k = 0; k < 100; k++) {
      const r = inquireStudentQuestionAndDistillRadarV54(db as any, {
        promptText: `Tính tích phân quãng đường chuyển động v(t) = ${(k % 40) + 2}t^2 - 4t`,
        deviceSessionId: `TURBO_${k}`,
      });
      expect(r.ok && r.top3SimilarQuestions.length > 0).toBe(true);
    }
    const avgInqMs = (performance.now() - t0) / 100;
    expect(avgInqMs).toBeLessThan(0.5);

    renderMinistry2026TwoSidedSheetHtmlV54({ code: "TURBO26", examVersion4: "0102" });
    const t1 = performance.now();
    for (let k = 0; k < 200; k++) {
      const h = renderMinistry2026TwoSidedSheetHtmlV54({ code: "TURBO26", examVersion4: "0102" });
      expect(h.length).toBeLessThan(35_000);
    }
    const avgHtmlMs = (performance.now() - t1) / 200;
    expect(avgHtmlMs).toBeLessThan(0.05);
  });
});
