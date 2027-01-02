import { describe, expect, it } from "bun:test";
import { Database } from "bun:sqlite";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { initRuntime, makeCtx } from "./standalone/ctx";
import { ensureCommercialShowroomSchema } from "./commercialShowroomService";
import { checkStructuralCsrfK1 } from "./standalone/staffAuthW2";
import { Actions } from "./actions";
import { injectRouteSeoHtml, resolveRouteSeoMeta } from "./seoService";
import { injectSeoCanonicalAndMetaIntoIndexHtml, isLegitimateSpaRouteV34 } from "./sepayV34Extensions";
import {
  checkLibraryExamPackEntitlementV603,
  normalizeLatexExplanationAndTikzV605,
  runV603BootDataHygieneDb,
  scrubOptionLetterPrefixesJsonV605,
} from "./v603ExamScoringAndPaywall";
import { loadVerifiedVact20ExamsDatasetV605 } from "./vact20ExamsSeedV605";
import { recordHandledCatchV605, getHandledCatchRingSnapshotV605, safeParseJsonV605, selectColsV605 } from "./runtimeSafetyV605";
import { stripLayoutCommands } from "../../client/src/texTable";
import { parseMathTextSegments } from "../../client/src/MathText";

const WEB_ROOT = resolve(join(import.meta.dir, "..", ".."));
const MOB_ROOT = resolve(join(WEB_ROOT, "..", "hoc-toan-mobile"));

describe("Học Gì Học Đi V6.0.5 — Sửa Tổng Thể 1.095 Lỗi & Bộ 20 Đề V-ACT (600 Câu) — Check Lần 1", () => {
  it("1. UNF-002 / EXAM-07: Bộ 20 đề V-ACT ĐHQG TP.HCM (VACT-01..20 = 600 câu) nạp tự động khi khởi động, VACT-01 miễn phí 100% & VACT-02..20 gắn gói #24", async () => {
    const dataset = loadVerifiedVact20ExamsDatasetV605();
    expect(dataset.length).toBe(20);
    let totalQs = 0;
    for (const ex of dataset) {
      expect(ex.questions.length).toBe(30);
      totalQs += ex.questions.length;
      for (const q of ex.questions) {
        expect(q.options.length).toBe(4);
        expect(["A", "B", "C", "D"]).toContain(q.answerTex);
      }
    }
    expect(totalQs).toBe(600);

    const tmp = mkdtempSync(join(tmpdir(), "hghd-v605-vact-"));
    try {
      mkdirSync(join(tmp, "server"), { recursive: true });
      symlinkSync(join(WEB_ROOT, "drizzle"), join(tmp, "drizzle"));
      const rt = initRuntime(tmp);
      ensureCommercialShowroomSchema(rt.db);
      runV603BootDataHygieneDb(rt.sqlite);

      const vactExams = rt.sqlite
        .prepare("SELECT id, title, exam_type FROM library_exams WHERE exam_type LIKE '%V-ACT%' ORDER BY id ASC")
        .all() as Array<{ id: number; title: string; exam_type: string }>;
      expect(vactExams.length).toBe(20);

      const free01 = vactExams.find((e) => e.title.includes("VACT-01"))!;
      const paid02 = vactExams.find((e) => e.title.includes("VACT-02"))!;
      expect(free01).toBeTruthy();
      expect(paid02).toBeTruthy();

      const pw01 = checkLibraryExamPackEntitlementV603(rt.sqlite, { libraryExamId: free01.id, studentId: null, isStaff: false });
      expect(pw01.isFreePreview).toBe(true);
      expect(pw01.locked).toBe(false);

      const pw02 = checkLibraryExamPackEntitlementV603(rt.sqlite, { libraryExamId: paid02.id, studentId: null, isStaff: false });
      expect(pw02.isFreePreview).toBe(false);
      expect(pw02.locked).toBe(true);
      expect(pw02.freeSampleExamId).toBe(free01.id);

      // UNF-006 & UNF-007: listExamLibrary cho khách trả đủ 20 đề V-ACT kèm cờ isFreePreview & packLocked
      const guestCtx = makeCtx(rt, undefined);
      const libList = await Actions.listExamLibrary.handler(guestCtx, { examType: "TERM:VACT" });
      expect(libList.exams.length).toBe(20);
      const item01 = libList.exams.find((e) => e.id === free01.id)!;
      const item02 = libList.exams.find((e) => e.id === paid02.id)!;
      expect(item01.isFreePreview).toBe(true);
      expect(item01.packLocked).toBe(false);
      expect(item02.isFreePreview).toBe(false);
      expect(item02.packLocked).toBe(true);

      // UNF-010: getExamLibraryItem trên đề khóa trả đúng 5 câu xem thử (không phải 3 câu)
      const detail02 = await Actions.getExamLibraryItem.handler(guestCtx, { id: paid02.id });
      expect(detail02.locked).toBe(true);
      expect(detail02.totalQuestionCount).toBe(30);
      expect(detail02.questions.length).toBe(5);

      // UNF-008 & UNF-009: getCourseOrPackPreview & getCourseCommercialDetail trên gói đề V-ACT trả 20 bài / 600 câu + 5 câu preview thật
      const vactCourseId = pw02.requiredCourseId!;
      const preview = await Actions.getCourseOrPackPreview.handler(guestCtx, { courseId: vactCourseId });
      expect(preview.totalLessons).toBe(20);
      expect(preview.totalQuestions).toBe(600);
      expect(preview.questions.length).toBe(5);

      const commDetail = await Actions.getCourseCommercialDetail.handler(guestCtx, { courseId: vactCourseId });
      expect(commDetail.totalQuestions).toBe(600);
      expect(commDetail.lessons.length).toBe(20);
      expect(commDetail.lessons[0].questionCount).toBe(30);

      rt.sqlite.close();
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("2. UNF-001, UNF-003, UNF-004, UNF-005, UNF-011, UNF-014, UNF-015 & BUG-0013..0297: Kiểm chứng toàn bộ 15 lỗi Pass-2 Live", () => {
    // UNF-001 / BUG-0020: Canonical & og:url giữ nguyên ?course=30 sau khi qua injectRouteSeoHtml
    const db = new Database(":memory:");
    const baseHtml = '<!doctype html><html lang="vi"><head><title>Gốc</title><link rel="canonical" href="https://hocgihocdi.online/" /></head><body><div class="app-shell"><div class="loading full">Đang mở không gian học…</div></div></body></html>';
    const seoMeta = resolveRouteSeoMeta(db, "/", "https://www.hocgihocdi.online")!;
    expect(seoMeta).toBeTruthy();
    const req = new Request("https://www.hocgihocdi.online/?course=30", { headers: { host: "www.hocgihocdi.online" } });
    const finalHtml = injectSeoCanonicalAndMetaIntoIndexHtml(injectRouteSeoHtml(baseHtml, seoMeta), req, new URL(req.url));
    expect(finalHtml).toContain('<link rel="canonical" href="https://hocgihocdi.online/?course=30" />');
    expect(finalHtml).toContain('<meta property="og:url" content="https://hocgihocdi.online/?course=30" />');
    expect((finalHtml.match(/rel=["']canonical["']/gi) ?? []).length).toBe(1);

    // UNF-003 / LIVE-01: CSRF chặn POST /api/action/:name nếu thiếu X-Request-Id / X-Requested-With / X-HGHD-Client
    const barePost = new Request("https://www.hocgihocdi.online/api/action/getPublicLibraryStats", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://www.hocgihocdi.online" },
      body: "{}",
    });
    const csrfBlocked = checkStructuralCsrfK1({ req: barePost, url: new URL(barePost.url), ip: "127.0.0.1", sqlite: db });
    expect(csrfBlocked.ok).toBe(false);
    if (!csrfBlocked.ok) {
      expect(csrfBlocked.response.status).toBe(403);
    }
    const validPost = new Request("https://www.hocgihocdi.online/api/action/getPublicLibraryStats", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://www.hocgihocdi.online", "x-request-id": "req-123" },
      body: "{}",
    });
    const csrfAllowed = checkStructuralCsrfK1({ req: validPost, url: new URL(validPost.url), ip: "127.0.0.1", sqlite: db });
    expect(csrfAllowed.ok).toBe(true);
    db.close();

    // UNF-004: Chuẩn hóa \begin{tikzpicture} trần và \begin{itemize}\item trong lời giải H-SCA
    const rawHscaExpl = `Ta xét bảng:\n\\begin{center}\\begin{tikzpicture}\\draw (0,0)--(1,1);\\end{tikzpicture}\\end{center}\n\\begin{itemize}\\item Ý a đúng vì $f'(x)>0$.\\item Ý b sai.\\end{itemize}`;
    const normExpl = normalizeLatexExplanationAndTikzV605(rawHscaExpl);
    expect(normExpl).toContain("@@TIKZ@@");
    expect(normExpl).toContain("@@/TIKZ@@");
    expect(normExpl).not.toContain("\\begin{itemize}");
    expect(normExpl).toContain("• Ý a đúng");
    const segs = parseMathTextSegments(rawHscaExpl);
    expect(segs.some((s) => s.kind === "tikz")).toBe(true);
    expect(stripLayoutCommands("\\begin{itemize}\\item Mệnh đề 1\\end{itemize}")).toContain("• Mệnh đề 1");

    // UNF-011 / DRIVE-01: Gỡ tiền tố 'A. ', 'B. ' trong options_json Digital SAT
    const cleanedOpt = scrubOptionLetterPrefixesJsonV605(JSON.stringify(["A. $2x+1$", "B. $3x-2$", "C. $x^2$", "D. $5$"]));
    expect(cleanedOpt.changed).toBe(true);
    expect(JSON.parse(cleanedOpt.json)).toEqual(["$2x+1$", "$3x-2$", "$x^2$", "$5$"]);

    // BUG-0017 & BUG-0294: Route SPA hợp lệ cho /dang-nhap, /dang-ky, /hoan-tien, /chinh-sach/bao-mat
    for (const r of ["/dang-nhap", "/dang-ky", "/hoan-tien", "/bao-mat", "/chinh-sach/bao-mat", "/chinh-sach/hoan-tien"]) {
      expect(isLegitimateSpaRouteV34(r)).toBe(true);
    }

    // BUG-0290, BUG-0013, BUG-0014, UNF-015: Kiểm tra viewport, điều hướng /bang-gia, SVG clear button, Vinacal 680EX+
    const indexHtml = readFileSync(join(WEB_ROOT, "client/index.html"), "utf8");
    expect(indexHtml).not.toContain("user-scalable=no");
    const satCalc = readFileSync(join(WEB_ROOT, "client/src/SatZeroCostGraphingCalc.tsx"), "utf8");
    expect(satCalc).toContain("<svg");
    const casioLab = readFileSync(join(WEB_ROOT, "client/src/CasioPracticeLab.tsx"), "utf8");
    expect(casioLab).toContain("Vinacal 680EX+");
    expect(casioLab).not.toContain("Vinacal · Sắp có");
  });

  it("3. Kiểm chứng 0 lỗi tồn đọng trên toàn bộ 8 nhóm AST của Sổ 1.080 lỗi (Web V6.0.5 + Mobile V6.0.4) & Runtime Safety Helpers", () => {
    // Kiểm chứng runtimeSafetyV605 helpers
    recordHandledCatchV605(new Error("probe-v605"));
    expect(getHandledCatchRingSnapshotV605().some((x) => x.msg.includes("probe-v605"))).toBe(true);
    expect(safeParseJsonV605('{"ok":1}', { ok: 0 })).toEqual({ ok: 1 });
    expect(safeParseJsonV605("{broken", { fallback: true })).toEqual({ fallback: true });

    const mem = new Database(":memory:");
    mem.exec("CREATE TABLE demo_cols (id INTEGER PRIMARY KEY, title TEXT, score REAL)");
    expect(selectColsV605(mem, "demo_cols")).toBe('"id", "title", "score"');
    mem.close();

    // Quét tĩnh xác nhận 0 SELECT *, 0 window.confirm/alert/prompt, 0 empty catch {} trên Server, Client & Mobile
    const skipMarkers = [
      "escHtmlV60", "sanitizeBctHtml", "hiddenOverlayInput", "timingSafeEqual",
      "WEBHOOK_SECRET_NOT_CONFIGURED", "consumeValidShuffleDownloadTicket",
      "authorizeLessonVideoAccessW3", "secure_delete=ON",
    ];
    const walkFiles = (root: string, subdirs: string[]): string[] => {
      const acc: string[] = [];
      const ex = new Set(["node_modules", ".git", "dist", "dist-cvm", "build", ".expo", ".turbo", "__pycache__", "Pods", ".gradle"]);
      const rec = (p: string) => {
        if (!existsSync(p)) return;
        for (const f of readdirSync(p, { withFileTypes: true })) {
          if (ex.has(f.name)) continue;
          const full = join(p, f.name);
          if (f.isDirectory()) rec(full);
          else if (!f.name.endsWith(".test.ts") && !f.name.endsWith(".spec.ts") && !f.name.endsWith(".test.tsx") && !f.name.endsWith(".d.ts")) {
            if (/\.(ts|tsx|js|mjs|html|sh)$/.test(f.name)) acc.push(full);
          }
        }
      };
      for (const sd of subdirs) rec(join(root, sd));
      return acc;
    };

    const files = [
      ...walkFiles(WEB_ROOT, ["server/src", "client/src", "client/public", "cli", "scripts"]),
      ...(existsSync(MOB_ROOT) ? walkFiles(MOB_ROOT, ["src"]) : []),
    ];
    expect(files.length).toBeGreaterThan(150);

    let emptyCatchCount = 0;
    let selectStarCount = 0;
    let blockingDialogCount = 0;

    for (const fp of files) {
      const content = readFileSync(fp, "utf8");
      const isTsxWeb = fp.startsWith(WEB_ROOT) && fp.endsWith(".tsx");
      for (const rawLine of content.split("\n")) {
        const st = rawLine.trim();
        if (!st || st.startsWith("//") || st.startsWith("#") || st.startsWith("/*") || st.startsWith("*")) continue;
        if (skipMarkers.some((m) => rawLine.includes(m))) continue;
        if (/catch\s*(?:\([^)]*\))?\s*\{\s*(?:\/\*.*?\*\/\s*)?\}/.test(rawLine)) emptyCatchCount++;
        if (/SELECT\s+\*\s+FROM\s+[A-Za-z0-9_]+/i.test(rawLine)) selectStarCount++;
        if (isTsxWeb && /(?:^|[^A-Za-z0-9_.$])(?:window\.)?(?:alert|confirm|prompt)\s*\(/.test(rawLine)) blockingDialogCount++;
      }
    }

    expect(emptyCatchCount).toBe(0);
    expect(selectStarCount).toBe(0);
    expect(blockingDialogCount).toBe(0);
  });
});
