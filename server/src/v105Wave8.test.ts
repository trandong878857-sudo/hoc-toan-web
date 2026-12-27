import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import * as schema from "./schema";
import { Actions as actions } from "./actions";

const ROOT = join(import.meta.dir, "..", "..");

describe("Wave 8 — Input warnings, visibility drawer, student mgmt, 0-attempt avg, /tron-de & /gop-y (R41-069..083)", () => {
  test("W8-8 (R41-082): listStudentFeedback openCount counts ALL unresolved items (open + reviewing), not 0 while reviewing exists", async () => {
    const sqlite = new Database(":memory:");
    sqlite.exec(`
      CREATE TABLE students (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        grade TEXT NOT NULL DEFAULT '12',
        school_name TEXT NOT NULL DEFAULT ''
      );
      CREATE TABLE student_feedback_reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL,
        category TEXT NOT NULL DEFAULT 'other',
        target_kind TEXT NOT NULL DEFAULT 'app',
        target_id INTEGER,
        page_url TEXT NOT NULL DEFAULT '',
        message TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'open',
        admin_note TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL DEFAULT 1700000000,
        resolved_at INTEGER
      );
      CREATE TABLE school_exam_schedules (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_name TEXT NOT NULL,
        school_key TEXT NOT NULL,
        grade TEXT NOT NULL DEFAULT 'all',
        exam_kind TEXT NOT NULL,
        exam_date TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        updated_at INTEGER NOT NULL DEFAULT 1700000000
      );
    `);
    sqlite.run("INSERT INTO students (id, name, grade, school_name) VALUES (1, 'HS Test', '12', 'THPT A')");
    sqlite.run("INSERT INTO student_feedback_reports (student_id, message, status) VALUES (1, 'Loi 1', 'reviewing')");
    sqlite.run("INSERT INTO student_feedback_reports (student_id, message, status) VALUES (1, 'Loi 2', 'open')");
    sqlite.run("INSERT INTO student_feedback_reports (student_id, message, status) VALUES (1, 'Loi 3', 'resolved')");

    const db = drizzle(sqlite, { schema });
    const ctx = {
      viewer: { isOwner: true },
      db: () => db,
      invalidateQueries: () => undefined,
      blobs: { getUrl: async () => null },
    } as never;

    const res = await actions.listStudentFeedback.handler(ctx, {
      status: "all",
      category: "all",
      limit: 50,
      offset: 0,
    });
    expect(res.openCount).toBe(2);

    // Mark the 'open' item resolved -> 1 'reviewing' still remains => openCount MUST be 1, NOT 0!
    sqlite.run("UPDATE student_feedback_reports SET status = 'resolved' WHERE message = 'Loi 2'");
    const res2 = await actions.listStudentFeedback.handler(ctx, {
      status: "all",
      category: "all",
      limit: 50,
      offset: 0,
    });
    expect(res2.openCount).toBe(1);

    // Resolve the last reviewing item => openCount becomes 0
    sqlite.run("UPDATE student_feedback_reports SET status = 'resolved' WHERE message = 'Loi 1'");
    const res3 = await actions.listStudentFeedback.handler(ctx, {
      status: "all",
      category: "all",
      limit: 50,
      offset: 0,
    });
    expect(res3.openCount).toBe(0);
  });

  test("W8-1..W8-8: frontend UX, CapsLock/VN IME, visibility drawer, 0-attempt avg, /tron-de & review CTA wiring", () => {
    const appTsx = readFileSync(join(ROOT, "client/src/App.tsx"), "utf8");
    const siteBlocks = readFileSync(join(ROOT, "client/src/SiteBlocks.tsx"), "utf8");
    const threeTabs = readFileSync(join(ROOT, "client/src/StudentThreeTabs.tsx"), "utf8");
    const scoresDash = readFileSync(join(ROOT, "client/src/TeacherScoresDashboard.tsx"), "utf8");
    const docxShuffle = readFileSync(join(ROOT, "client/src/DocxShufflePanel.tsx"), "utf8");
    const feedbackModal = readFileSync(join(ROOT, "client/src/StudentFeedbackModal.tsx"), "utf8");
    const storefront = readFileSync(join(ROOT, "client/src/StorefrontShowcase.tsx"), "utf8");
    const themeCss = readFileSync(join(ROOT, "client/src/theme.css"), "utf8");

    // W8-1: CapsLock + Vietnamese IME diacritics warning (non-blocking)
    expect(appTsx).toContain("hasVietnameseDiacriticsW8");
    expect(appTsx).toContain('getModifierState?.("CapsLock")');
    expect(appTsx).toContain("Phím CapsLock đang bật");
    expect(appTsx).toContain("dấu tiếng Việt");

    // W8-2: Owner visibility drawer with confirm before hiding + Undo bar + preview bar responsive CSS
    expect(siteBlocks).toContain("OwnerSiteBlocksVisibilityDrawer");
    expect(siteBlocks).toContain("Xác nhận ẩn khối công khai");
    expect(siteBlocks).toContain("↺ Hoàn tác");
    expect(themeCss).toContain(".storefront-preview-bar-actions");

    // W8-3: InsightsView clean heading ("Quản lý Học sinh"), no fake button hint, deduplicated students
    expect(appTsx).toContain("<h1>Quản lý Học sinh</h1>");
    expect(appTsx).not.toContain('Bấm nút “Giao nhiệm vụ” ở đầu tab Học sinh để giao');
    expect(appTsx).toContain("deduplicatedDisplayStudents");

    // W8-4: Right panel active styling & disabled button helper captions
    expect(appTsx).toContain('data-admin-nav-key={item.key}');
    expect(appTsx).toContain("w8-disabled-hint");
    expect(themeCss).toContain(".teacher-panel-admin .app-search-row.active");

    // W8-5: Step 1 formula count synced 1-to-1
    expect(threeTabs).toContain("const step1FormulaCount = hub.step1Formulas.length");
    expect(threeTabs).toContain("Xem trước ${step1FormulaCount} công thức ▾");
    expect(threeTabs).not.toContain("Math.min(5, hub.step1Formulas.length)");

    // W8-6: 0 submitted exams/attempts -> Chưa có điểm (never intake score)
    expect(scoresDash).toContain("getSubmittedAveragePercentW8");
    expect(scoresDash).toContain("if (s.scores.length === 0 && s.attempts.length === 0) return null");

    // W8-7: /tron-de skeleton while checking & hide MathType box in LaTeX tab
    expect(docxShuffle).toContain('data-wallet-skeleton="true"');
    expect(docxShuffle).toContain("Đang đồng bộ số dư lượt tải");
    expect(docxShuffle).toContain('{sourceMode === "docx" ? (');

    // W8-8: /gop-y accurate unresolved count & Storefront review mode CTAs
    expect(feedbackModal).toContain("unresolvedCount > 0");
    expect(feedbackModal).toContain("Đang tải trạng thái góp ý…");
    expect(storefront).toContain('isReviewMode ? "Xem bài mẫu miễn phí" : "Mở trọn bộ · QR"');
    expect(storefront).toContain('isReviewMode ? "Xem bài mẫu Combo miễn phí" : "Mở trọn gói Combo · Quét VietQR"');
    expect(storefront).toContain('isReviewMode ? "Học thử miễn phí"');
  });
});
