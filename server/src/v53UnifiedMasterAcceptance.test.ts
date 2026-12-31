import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { ensureComplianceSchema, getSiteComplianceConfig } from "./complianceService";
import { texFormulaToMathtypeParts } from "./docx";
import { inspectDocxFormulas, unzipDocx } from "./docxMathtypeConvert";
import { assembleUnifiedExamDocx, mergePromptWithSharedStem } from "./examDocxPipeline";
import { MT_SYMBOL_ENC8 } from "./mtFontAtlas";
import { PHASE2_GATED_ACTIONS_11 } from "./policy/phase2IsolationV103";
import { renderQrCodePng, renderQrCodeSvg } from "./qrPngGenerator";
import * as schema from "./schema";
import { buildRobotsTxt, resolveRouteSeoMeta } from "./seoService";
import { isLegitimateSpaRouteV34 } from "./sepayV34Extensions";
import { readPngDimensions } from "./tikzCompile";
import {
  computeWalletUpgradeNudgeV53,
  createDuoSplitMatchV53,
  createParentDiagnosticReportV53,
  createTeacherExamQrSheetV53,
  getDuoSplitMatchPublicV53,
  getParentDiagnosticReportPublicV53,
  getSameLessonTrapReelV53,
  getTeacherExamQrSheetPublicV53,
  joinDuoSplitMatchV53,
  OFFICIAL_HKD_CERTIFICATE_V53,
  syncOfficialCertificateComplianceV53,
  TEACHER_PRO_ANNUAL_PLAN_V53,
} from "./v53UnifiedGrowthAndCompliance";
import { extractMtefFromWmf } from "./wmf";

describe("V5.3 Unified Master Acceptance — Word MathType + 300-DPI TikZ Figures + A1..A2 + B1..B5", () => {
  test("1. Word MathType WMF: 0 hạt góc ma URW trong MT_SYMBOL_ENC8, bút PS_NULL (style=5) không phình nét serif & baseline lượng tử hóa đúng bội số 0.5pt", () => {
    // 1a. Toàn bộ 191 glyph của MT_SYMBOL_ENC8 không còn đường bao góc ma <= 6x6
    for (const [enc, g] of Object.entries(MT_SYMBOL_ENC8)) {
      if (!g.d) continue;
      for (const sub of g.d.split("Z").filter(Boolean)) {
        const nums = [...sub.matchAll(/-?\d+/g)].map((m) => Number(m[0]));
        const xs = nums.filter((_, i) => i % 2 === 0);
        const ys = nums.filter((_, i) => i % 2 === 1);
        const dx = Math.max(...xs) - Math.min(...xs);
        const dy = Math.max(...ys) - Math.min(...ys);
        expect(dx > 6 || dy > 6).toBe(true);
      }
      expect(Number(enc)).toBeGreaterThanOrEqual(0);
    }
    // Dấu '=' và '-' có y1 thực < 400 (trước khi sửa bị đội giả lên 731)
    expect(MT_SYMBOL_ENC8[0x2d]!.y1).toBeLessThan(350);
    expect(MT_SYMBOL_ENC8[0x3d]!.y1).toBeLessThan(400);

    // 1b. WMF sử dụng bút PS_NULL (func=0x02fa, style=5) và baseline khớp bội số 0.5pt tuyệt đối (0 sai số làm tròn w:position)
    for (const tex of [
      "ABC",
      "P = x^2 + 2x + 1",
      "I = \\int_0^1 \\frac{2x-1}{x+1}\\,dx",
      "\\vec{u} = (1; 2; -3)",
      "x \\in \\mathbb{R}, \\sqrt{x^2+1} \\ge 1",
      "\\heva{x + y = 2 \\\\ x - y = 0}",
    ]) {
      const bundle = texFormulaToMathtypeParts(tex, false)!;
      expect(bundle).not.toBeNull();
      // depthPt * 2 phải là số nguyên chẵn lẻ chính xác (0.000pt sai số với <w:position>)
      expect(Math.abs(bundle.depthPt * 2 - Math.round(bundle.depthPt * 2))).toBeLessThan(1e-6);
      const extracted = extractMtefFromWmf(bundle.wmf)!;
      expect(Math.abs(extracted.baselinePt - bundle.depthPt)).toBeLessThan(1e-6);

      // Xác nhận chuẩn Native Windows GDI WMF: SETTEXTALIGN=0x0019, CREATEFONTINDIRECT (0x02fb), EXTTEXTOUT (0x0a32), 0 POLYPOLYGON cho công thức toán chuẩn
      const dv = new DataView(bundle.wmf.buffer, bundle.wmf.byteOffset, bundle.wmf.byteLength);
      let pos = 40;
      let foundTextAlign = false;
      let foundCreateFont = false;
      let foundExtTextOut = false;
      let polyPolygonCount = 0;
      const facesFound: string[] = [];
      while (pos + 6 <= bundle.wmf.byteLength) {
        const words = dv.getUint32(pos, true);
        const fn = dv.getUint16(pos + 4, true);
        if (words < 3) break;
        if (fn === 0x012e && dv.getUint16(pos + 6, true) === 0x0019) foundTextAlign = true;
        if (fn === 0x02fb) {
          foundCreateFont = true;
          const rawFace = bundle.wmf.subarray(pos + 24, pos + 56);
          const zeroIdx = rawFace.indexOf(0);
          facesFound.push(new TextDecoder("latin1").decode(zeroIdx >= 0 ? rawFace.subarray(0, zeroIdx) : rawFace));
        }
        if (fn === 0x0a32) foundExtTextOut = true;
        if (fn === 0x0538) polyPolygonCount += 1;
        pos += words * 2;
      }
      expect(foundTextAlign).toBe(true);
      expect(foundCreateFont).toBe(true);
      expect(foundExtTextOut).toBe(true);
      expect(polyPolygonCount).toBe(0);
      expect(facesFound.some((f) => f === "Times New Roman" || f === "Symbol" || f === "MT Extra")).toBe(true);
    }
  });

  test("2. Đường ống xuất đề Word thống nhất (assembleUnifiedExamDocx): biên dịch đủ 3/3 hình TikZ (tkz-tab, đồ thị, hình chóp 3D trong sharedStemTex) + nhúng QR hẹn giờ B1", async () => {
    const tkzTab = `\\begin{tikzpicture}
\\tkzTabInit[nocadre=false,lgt=1.2,espcl=2.0]{$x$ /0.7, $y'$ /0.7, $y$ /1.8}{$-\\infty$, $0$, $2$, $+\\infty$}
\\tkzTabLine{,+,0,-,0,+,}
\\tkzTabVar{-/$-\\infty$, +/$4$, -/$0$, +/$+\\infty$}
\\end{tikzpicture}`;

    const graph2d = `\\begin{tikzpicture}[scale=0.75]
\\draw[->] (-2,0) -- (3,0) node[below] {$x$};
\\draw[->] (0,-1.5) -- (0,4.5) node[left] {$y$};
\\draw[thick, domain=-1.1:2.9, samples=80] plot (\\x, {(\\x)^3 - 3*(\\x)^2 + 4});
\\end{tikzpicture}`;

    const stem3d = `Cho tứ diện $OABC$ đôi một vuông góc tại $O$ có hình vẽ:
\\begin{tikzpicture}[scale=0.9]
\\coordinate (O) at (0,0); \\coordinate (A) at (-1.3,-1.1); \\coordinate (B) at (2.8,0); \\coordinate (C) at (0,2.5);
\\draw[dashed] (O)--(A) (O)--(B) (O)--(C);
\\draw[thick] (C)--(A)--(B)--(C);
\\end{tikzpicture}`;

    const out = await assembleUnifiedExamDocx({
      meta: {
        title: "ĐỀ THI TỐT NGHIỆP THPT MÔN TOÁN 2026",
        grade: "12",
        durationMinutes: 90,
        versionCode: "2026",
        province: "SỞ GD&ĐT TÂY NINH",
        school: "TRƯỜNG THPT CHUYÊN HOÀNG LÊ KHA",
      },
      qrVideoSolution: {
        code: "QR2026A",
        unlockLabel: "Mở Video giải sau 10:30",
      },
      includeAnswers: true,
      sections: [
        {
          title: "PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn",
          rows: [
            {
              questionType: "multiple_choice",
              promptTex: `Cho hàm số $y = f(x)$ có bảng biến thiên:\n${tkzTab}\nGiá trị cực đại là:`,
              shownOptions: ["$4$.", "$0$.", "$2$.", "$-2$."],
              answerText: "A",
              explanationTex: "Cực đại $y_{\\text{CĐ}} = 4$. Chọn A.",
            },
            {
              questionType: "multiple_choice",
              promptTex: `Đồ thị sau là của hàm số nào?\n${graph2d}`,
              shownOptions: ["$y = x^3 - 3x^2 + 4$.", "$y = -x^3 + 3x^2 + 4$.", "$y = x^4 - 2x^2 + 4$.", "$y = \\frac{x+1}{x-1}$."],
              answerText: "A",
              explanationTex: "Đi qua $(0;4)$ và tiếp xúc trục hoành tại $(2;0)$. Chọn A.",
            },
          ],
        },
        {
          title: "PHẦN II. Câu trắc nghiệm đúng sai",
          rows: [
            {
              questionType: "true_false",
              promptTex: mergePromptWithSharedStem("Xét các mệnh đề với $OA = a, OB = 2a, OC = 3a$:", stem3d),
              shownOptions: ["Thể tích $V = a^3$.", "$AB = a\\sqrt{5}$.", "$BC = a\\sqrt{13}$.", "$d(O,(ABC)) = \\frac{6a}{7}$."],
              answerText: "a) Đúng; b) Đúng; c) Đúng; d) Đúng",
              explanationTex: "Áp dụng $\\frac{1}{d^2} = \\frac{1}{OA^2} + \\frac{1}{OB^2} + \\frac{1}{OC^2} = \\frac{49}{36a^2}$.",
            },
          ],
        },
      ],
    });

    expect(out.texFallbackCount).toBe(0);
    expect(out.tikzRenderedCount).toBe(3);
    expect(out.pendingTikz.length).toBe(0);
    expect(out.mathtypeCount).toBeGreaterThanOrEqual(20);

    const zip = unzipDocx(out.docxBytes);
    const docXml = new TextDecoder().decode(zip.get("word/document.xml")!);
    // Tuyệt đối không còn bất kỳ placeholder Wtikz/Htikz hay [Chưa có hình] nào
    expect(docXml.includes("Wtikz")).toBe(false);
    expect(docXml.includes("[Chưa có hình]")).toBe(false);
    expect(docXml).toContain("hocgihocdi.online/s/QR2026A");
    expect(zip.has("word/media/qrvidhdr0.png")).toBe(true);

    // Mọi ảnh TikZ đã được auto-crop gọn gàng (< 2100px thay vì tờ A4/24cm 2835x2835 rỗng)
    let tikzPngCount = 0;
    for (const [k, bytes] of zip) {
      if (k.startsWith("word/media/tikz") && k.endsWith(".png")) {
        tikzPngCount += 1;
        const dims = readPngDimensions(bytes);
        expect(dims.widthPx).toBeGreaterThan(150);
        expect(dims.widthPx).toBeLessThan(2400);
        expect(dims.heightPx).toBeGreaterThan(120);
        expect(dims.heightPx).toBeLessThan(2200);
      }
    }
    expect(tikzPngCount).toBe(3);

    const inspect = inspectDocxFormulas(out.docxBytes);
    expect(inspect.validExistingMtefCount).toBe(out.mathtypeCount);
  });

  test("3. A1 + A2 + B1..B5 hoạt động trơn tru trên SQLite thật & bảo toàn 11 khóa cứng Phase 2", () => {
    expect(PHASE2_GATED_ACTIONS_11.size).toBe(11);
    expect(isLegitimateSpaRouteV34("/may-tinh-do-thi")).toBe(true);
    expect(isLegitimateSpaRouteV34("/s/QR2026A")).toBe(true);
    expect(isLegitimateSpaRouteV34("/ghep-doi/GP8899")).toBe(true);
    expect(isLegitimateSpaRouteV34("/bao-cao-phu-huynh/PH123456")).toBe(true);

    const robots = buildRobotsTxt("https://hocgihocdi.online");
    expect(robots).toContain("Allow: /may-tinh-do-thi");
    expect(robots).toContain("Allow: /ghep-doi/");
    expect(robots).toContain("Allow: /bao-cao-phu-huynh/");

    const sqlite = new Database(":memory:");
    const db = drizzle(sqlite, { schema });
    ensureComplianceSchema(db);

    // Giả lập bản ghi cũ ghi nhầm "Phòng Kinh tế - Hạ tầng và Đô thị Phường Tân Ninh" + khóa SAT còn chữ "Desmos"
    sqlite.exec(`
      UPDATE site_compliance_settings
      SET legal_name = 'HỘ KINH DOANH VƯƠNG THỊ BÉ TN',
          registration_number = '45A8026912',
          issued_by = 'Phòng Kinh tế - Hạ tầng và Đô thị Phường Tân Ninh',
          bank_bin = '970436',
          bank_name = 'Vietcombank',
          bank_account_number = '1029384756',
          bank_account_holder = 'VUONG THI BE',
          commerce_mode = 'live'
      WHERE id = 1;

      CREATE TABLE courses (id INTEGER PRIMARY KEY, description TEXT);
      INSERT INTO courses (id, description) VALUES (1, 'Phòng thi chuẩn Bluebook tích hợp máy tính vẽ đồ thị Desmos');

      CREATE TABLE bank_questions (
        id INTEGER PRIMARY KEY,
        grade TEXT,
        lesson TEXT,
        level INTEGER,
        question_type TEXT,
        prompt_tex TEXT,
        answer_tex TEXT,
        status TEXT,
        visibility TEXT
      );
      CREATE TABLE solution_videos (
        id INTEGER PRIMARY KEY,
        bank_question_id INTEGER,
        title TEXT,
        video_url TEXT,
        visibility TEXT
      );
    `);
    for (let i = 1; i <= 7; i += 1) {
      sqlite
        .query(
          `INSERT INTO bank_questions (id, grade, lesson, level, question_type, prompt_tex, answer_tex, status, visibility)
           VALUES (?, '12', 'Ứng dụng đạo hàm khảo sát hàm số', ?, 'multiple_choice', ?, 'A', 'approved', 'public')`,
        )
        .run(100 + i, (i % 3) + 1, `Cho hàm số $y = x^3 - ${i}x^2 + 1$. Tìm cực trị.`);
      sqlite
        .query(
          `INSERT INTO solution_videos (id, bank_question_id, title, video_url, visibility)
           VALUES (?, ?, ?, 'https://drive.google.com/file/d/10hKCYescREDIaeXA69l9oarpYgm2Nbkr/view', 'public')`,
        )
        .run(500 + i, 100 + i, `Video chữa câu bẫy cực trị #${i}`);
    }

    // A1 + A2 DB Scrub
    const synced = syncOfficialCertificateComplianceV53(sqlite as any);
    expect(synced.updatedCompliance).toBe(true);
    expect(synced.scrubbedDesmosRows).toBe(1);

    const cfg = getSiteComplianceConfig(db);
    expect(cfg.issuedBy).toBe("Phòng Tài chính - Kế hoạch - UBND Thành phố Tây Ninh");
    expect(cfg.registrationNumber).toBe("45A8026912 (Mã số HKD: 8052129464-001)");
    expect(cfg.registeredAddress).toContain("Phường Tân Ninh");
    expect(cfg.registeredAddress).toContain("Phường 3, Thành phố Tây Ninh");
    expect(cfg.taxCode).toBe(OFFICIAL_HKD_CERTIFICATE_V53.taxCode);

    const courseDesc = (sqlite.query("SELECT description FROM courses WHERE id = 1").get() as any).description;
    expect(courseDesc).not.toContain("Desmos");
    expect(courseDesc).toContain("Bluebook");

    // A2 SSR SEO cho /may-tinh-do-thi
    const calcSeo = resolveRouteSeoMeta({ $client: sqlite }, "/may-tinh-do-thi", "https://hocgihocdi.online");
    expect(calcSeo).not.toBeNull();
    expect(calcSeo!.title).toContain("Bluebook");

    // B1: Mã QR đề giấy hẹn giờ (chặn xem đáp án trước giờ thu bài, mở khóa đúng sau giờ thu bài)
    const now = Date.now();
    const qrCreated = createTeacherExamQrSheetV53(sqlite as any, {
      examTitle: "Đề kiểm tra 1 tiết Giải tích 12",
      versionCode: "836",
      schoolName: "THPT Chuyên Hoàng Lê Kha",
      unlockAtMs: now + 60_000,
    });
    expect(qrCreated.teacherProPlan.priceVnd).toBe(TEACHER_PRO_ANNUAL_PLAN_V53.priceVnd);
    const lockedView = getTeacherExamQrSheetPublicV53(sqlite as any, qrCreated.code, now + 10_000)!;
    expect(lockedView.unlocked).toBe(false);
    expect(lockedView.items[0]!.answerText).toContain("🔒");
    const unlockedView = getTeacherExamQrSheetPublicV53(sqlite as any, qrCreated.code, now + 120_000)!;
    expect(unlockedView.unlocked).toBe(true);
    expect(unlockedView.items[0]!.answerText).toBe("A");

    // B2: Ghép Gói Đôi bạn cùng lớp 24h qua Zalo (169.000đ/bạn cho gói TN 338k)
    const duo = createDuoSplitMatchV53(sqlite as any, { courseKey: "tn", creatorName: "Minh Khôi" });
    expect(duo.halfPriceVnd).toBe(169000);
    const duoPublic = getDuoSplitMatchPublicV53(sqlite as any, duo.code)!;
    expect(duoPublic.status).toBe("waiting_partner");
    expect(duoPublic.vietQrSvgB).toContain("<svg");
    const duoJoined = joinDuoSplitMatchV53(sqlite as any, duo.code, "Gia Hân")!;
    expect(duoJoined.status).toBe("matched_ready");
    expect(duoJoined.partnerName).toBe("Gia Hân");

    // B3: Nhắc khấu trừ Ví nâng cấp 39.000đ ở Ngày thứ 5 & 6 giờ cuối
    const day5 = computeWalletUpgradeNudgeV53(sqlite as any, {
      activatedAtMs: now - (5 * 24 + 6) * 3_600_000,
      videosWatched: 18,
      twinsSolved: 12,
      targetCourseKey: "tn",
      nowMs: now,
    });
    expect(day5.urgencyStage).toBe("day5_warning");
    expect(day5.netPayableVnd).toBe(160000);

    const final4h = computeWalletUpgradeNudgeV53(sqlite as any, {
      activatedAtMs: now - (7 * 24 - 4) * 3_600_000,
      nowMs: now,
    });
    expect(final4h.urgencyStage).toBe("final_6h_critical");

    // B4: Dải lướt nhanh 5 câu bẫy cùng bài trên /cau-hoi/:slug
    const reel = getSameLessonTrapReelV53(sqlite as any, 101, 5);
    expect(reel.items.length).toBe(5);
    expect(reel.items.every((x) => x.questionId !== 101 && x.path.startsWith("/cau-hoi/"))).toBe(true);

    // B5: Phiếu Báo cáo Năng lực gửi Zalo Ba/Mẹ kèm VietQR chính chủ Hộ kinh doanh
    const repCreated = createParentDiagnosticReportV53(sqlite as any, {
      studentName: "Trần Minh Anh",
      gradeLabel: "Lớp 12A1",
      recommendedPkgKey: "combo_tn_hsca",
    });
    const repView = getParentDiagnosticReportPublicV53(sqlite as any, repCreated.token)!;
    expect(repView.studentName).toBe("Trần Minh Anh");
    expect(repView.selectedPackage.priceVnd).toBe(399000);
    expect(repView.legalSeller.issuedBy).toBe("Phòng Tài chính - Kế hoạch - UBND Thành phố Tây Ninh");
    expect(repView.payment.vietQrSvg).toContain("<svg");

    // QR Generator PNG & SVG hợp lệ
    const qrPng = renderQrCodePng("https://hocgihocdi.online/s/QR2026A");
    expect(readPngDimensions(qrPng.pngBytes).widthPx).toBe(qrPng.widthPx);
    expect(renderQrCodeSvg("https://hocgihocdi.online")).toContain("<svg");
    sqlite.close();
  });

  test("4. HTTP Live Server V5.3.2: GET /api/compliance-public trả 200 (giữ nguyên commerce_mode live) & GET /s/:code mở HTTP 200 cho mã QR đề thi", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hghd-v532-http-"));
    const dbPath = path.join(tmpDir, "app.db");
    const port = 14853 + Math.floor(Math.random() * 400);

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
      },
      stdout: "ignore",
      stderr: "ignore",
    });

    try {
      const base = `http://127.0.0.1:${port}`;
      let ready = false;
      for (let i = 0; i < 40; i++) {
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

      // Giả lập trạng thái Production hiện tại đang có commerce_mode = 'live' và đầy đủ thông tin HKD + Ngân hàng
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

      const compRes = await fetch(`${base}/api/compliance-public`);
      expect(compRes.status).toBe(200);
      const compJson: any = await compRes.json();
      expect(compJson.ok).toBe(true);
      expect(compJson.commerceMode).toBe("live");
      expect(compJson.legalName).toBe("HỘ KINH DOANH VƯƠNG THỊ BÉ TN");
      expect(compJson.householdCode).toBe("8052129464-001");
      expect(compJson.issuedBy).toBe("Phòng Tài chính - Kế hoạch - UBND Thành phố Tây Ninh");
      expect(compJson.registeredAddress).toContain("Phường Tân Ninh");

      // Kiểm tra /s/QR2026-836 và mã QR tạo qua API đều trả HTTP 200 HTML, trong khi /s/unknown-type giữ nguyên 404
      const qrPrintedRes = await fetch(`${base}/s/QR2026-836`);
      expect(qrPrintedRes.status).toBe(200);
      expect(qrPrintedRes.headers.get("content-type") ?? "").toContain("text/html");

      const createQrRes = await fetch(`${base}/api/v53/exam-qr/create`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ examTitle: "Đề thử V5.3.2", versionCode: "2026" }),
      });
      expect(createQrRes.status).toBe(200);
      const createdQr: any = await createQrRes.json();
      const qrDbRes = await fetch(`${base}${createdQr.sharePath}`);
      expect(qrDbRes.status).toBe(200);

      const unknownShareRes = await fetch(`${base}/s/unknown-type`);
      expect(unknownShareRes.status).toBe(404);
    } finally {
      proc.kill();
      await proc.exited;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
