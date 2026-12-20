import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import * as schema from "./schema";
import { encodeQuestionSlug } from "./shareSlug";
import {
  buildAndroidAssetLinks,
  buildAppleAppSiteAssociation,
  buildSharedFrameOgHtml,
  getSharedFrameOgMeta,
  resolveSharedFrame,
  type ShareViewerRole,
} from "./shareFrameService";

const TEST_SECRET = "share-frame-service-test-secret-abcdef0123456789";

function createTestDb() {
  const sqlite = new Database(":memory:");
  sqlite.exec(`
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
      casio_skill_code TEXT,
      storefront_featured INTEGER NOT NULL DEFAULT 0,
      certainty_level TEXT,
      disclaimer_short TEXT NOT NULL DEFAULT '',
      disclaimer_tex TEXT NOT NULL DEFAULT '',
      external_code TEXT,
      casio_skill_codes TEXT NOT NULL DEFAULT '[]',
      owner_id INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE library_exams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      exam_type TEXT NOT NULL DEFAULT 'GK1',
      visibility TEXT NOT NULL DEFAULT 'private',
      owner_approved INTEGER NOT NULL DEFAULT 0,
      owner_id INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE library_exam_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER NOT NULL,
      bank_question_id INTEGER,
      position INTEGER NOT NULL DEFAULT 0,
      question_type TEXT NOT NULL DEFAULT 'multiple_choice',
      level INTEGER NOT NULL DEFAULT 1,
      prompt_tex TEXT NOT NULL DEFAULT '',
      options_json TEXT NOT NULL DEFAULT '[]',
      answer_tex TEXT NOT NULL DEFAULT '',
      explanation_tex TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE casio_skills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      skill_code TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL DEFAULT '',
      topic TEXT NOT NULL DEFAULT '',
      badge TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      grade INTEGER NOT NULL DEFAULT 12,
      chapter_number INTEGER,
      chapter_title TEXT NOT NULL DEFAULT '',
      lesson_title TEXT NOT NULL DEFAULT '',
      access_tier TEXT NOT NULL DEFAULT 'free_member',
      showcase_model TEXT NOT NULL DEFAULT '580',
      certainty_level TEXT NOT NULL DEFAULT 'exact',
      disclaimer_short TEXT NOT NULL DEFAULT '',
      disclaimer_tex TEXT NOT NULL DEFAULT '',
      anchor_question_id INTEGER,
      prompt_tex TEXT NOT NULL DEFAULT '',
      steps_580_tex TEXT NOT NULL DEFAULT '',
      steps_880_tex TEXT NOT NULL DEFAULT '',
      steps580_tex TEXT NOT NULL DEFAULT '',
      steps880_tex TEXT NOT NULL DEFAULT '',
      keys_580_json TEXT NOT NULL DEFAULT '[]',
      keys_880_json TEXT NOT NULL DEFAULT '[]',
      keys580_json TEXT NOT NULL DEFAULT '[]',
      keys880_json TEXT NOT NULL DEFAULT '[]',
      expected_tex TEXT NOT NULL DEFAULT '',
      tip_tex TEXT NOT NULL DEFAULT '',
      video_id INTEGER,
      video_url TEXT NOT NULL DEFAULT '',
      drive_file_id TEXT NOT NULL DEFAULT '',
      drive_view_url TEXT NOT NULL DEFAULT '',
      duration_sec REAL NOT NULL DEFAULT 0,
      sample_question_external_code TEXT NOT NULL DEFAULT '',
      sample_bank_question_id INTEGER,
      is_active INTEGER NOT NULL DEFAULT 1,
      show_on_storefront INTEGER NOT NULL DEFAULT 0,
      storefront_featured INTEGER NOT NULL DEFAULT 0,
      calculators_json TEXT NOT NULL DEFAULT '{}',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_by_teacher_id INTEGER,
      created_at INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE knowledge_nodes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      grade TEXT NOT NULL DEFAULT '',
      chapter TEXT NOT NULL DEFAULT '',
      formula_summary_tex TEXT NOT NULL DEFAULT '',
      parent_id INTEGER,
      position INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE formula_cards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      knowledge_code TEXT NOT NULL,
      grade TEXT NOT NULL,
      tier TEXT NOT NULL,
      source_book TEXT NOT NULL DEFAULT 'BOTH',
      title TEXT NOT NULL,
      formula_tex TEXT NOT NULL,
      tip_tex TEXT NOT NULL,
      quiz_prompt_tex TEXT NOT NULL DEFAULT '',
      quiz_options_json TEXT NOT NULL DEFAULT '[]',
      correct_index INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL DEFAULT 1
    );
  `);

  // Seed 3 Casio skills tương ứng 3 tầng: public / login / paid
  sqlite.exec(`
    INSERT INTO casio_skills (
      code, skill_code, slug, topic, badge, title, grade, showcase_model, certainty_level,
      disclaimer_tex, prompt_tex, steps_580_tex, steps_880_tex, keys_580_json, keys_880_json,
      expected_tex, tip_tex, show_on_storefront, storefront_featured, calculators_json
    ) VALUES
    (
      'BM_PUBLIC_12', 'BM_PUBLIC_12', 'bm-public-12', 'Giải tích 12', 'd/dx', 'Tính đạo hàm bằng Casio', 12, '580', 'exact',
      '', 'Tính đạo hàm của $f(x) = x^2 + 1$ tại $x=1$.', 'SHIFT -> d/dx -> nhập x^2+1', 'HOME -> CATALOG -> d/dx', '["shift","integral"]', '["menu","1"]',
      '$f\''(1) = 2$', 'Bấm trực tiếp ra 2.', 1, 1,
      '{"fx580vnx":{"stepsTex":"SHIFT -> d/dx","keys":["shift"],"videoUrl":"/casio-videos/pub-580.mp4"},"fx880btg":{"stepsTex":"HOME -> CATALOG","keys":["menu"],"videoUrl":"/casio-videos/pub-880.mp4"}}'
    ),
    (
      'BM_LOGIN_11', 'BM_LOGIN_11', 'bm-login-11', 'Lượng giác 11', 'CALC', 'Kiểm tra đẳng thức lượng giác', 11, '880', 'exact',
      '', 'Rút gọn $\\sin^2 x + \\cos^2 x$.', 'Nhập biểu thức -> CALC x=1.2', 'HOME -> Calculate -> CALC', '["calc"]', '["menu"]',
      '$1$', 'Dùng Radian.', 0, 0,
      '{"fx580vnx":{"stepsTex":"CALC 580","keys":["calc"],"videoUrl":"/casio-videos/login-580.mp4"},"fx880btg":{"stepsTex":"CALC 880","keys":["menu"],"videoUrl":"/casio-videos/login-880.mp4"}}'
    ),
    (
      'BM_PAID_12', 'BM_PAID_12', 'bm-paid-12', 'Vận dụng cao 12', 'Tham số m · 9+', 'Dò nghiệm tham số m nâng cao', 12, '580', 'heuristic_warning',
      'Cần thử nhiều điểm mồi x0 để tránh bỏ sót nghiệm.', 'Tìm $m$ để $x^3 - 3x = m$ có 3 nghiệm.', 'MENU 8 -> Table', 'HOME -> Table', '["menu","8"]', '["menu","8"]',
      '$-2 < m < 2$', 'Đọc cực đại/cực tiểu từ bảng Table.', 0, 0,
      '{"fx580vnx":{"stepsTex":"Bước 1: Định hướng dò nghiệm bằng bảng giá trị.\\nTABLE 580","keys":["menu","8"],"videoUrl":"/casio-videos/paid-580.mp4"},"fx880btg":{"stepsTex":"Bước 1: Định hướng dò nghiệm bằng bảng giá trị.\\nTABLE 880","keys":["menu","8"],"videoUrl":"/casio-videos/paid-880.mp4"}}'
    );
  `);

  // Seed câu hỏi: 1 public (storefront), 1 login (cơ bản), 1 paid (mức 4), 1 private teacher unapproved
  sqlite.exec(`
    INSERT INTO bank_questions (id, grade, lesson, question_type, level, prompt_tex, options_json, answer_tex, explanation_tex, status, visibility, storefront_featured, casio_skill_code, owner_id) VALUES
    (101, 'Lớp 12', 'Đạo hàm', 'multiple_choice', 2, 'Tính $f\''(1)$ với $f(x)=x^2$.', '["1","2","3","4"]', 'B', 'Ta có $f\''(x)=2x \\Rightarrow f\''(1)=2$.', 'approved', 'public', 1, 'BM_PUBLIC_12', 0),
    (102, 'Lớp 11', 'Cấp số cộng', 'multiple_choice', 2, 'Cho $u_1=2, d=3$. Tính $u_4$.', '["8","11","14","17"]', 'B', 'Công thức $u_4 = u_1 + 3d = 11$.', 'approved', 'public', 0, 'BM_LOGIN_11', 0),
    (103, 'Lớp 12', 'Cực trị chứa m', 'multiple_choice', 4, 'Tìm $m$ để hàm số có 3 cực trị.', '["m<0","m>0","m=0","m\\\\ge 0"]', 'A', 'Điều kiện $ab < 0 \\Rightarrow m < 0$.', 'approved', 'public', 0, 'BM_PAID_12', 0),
    (104, 'Lớp 12', 'Đề nội bộ GV', 'multiple_choice', 2, 'Câu nội bộ chưa duyệt công khai.', '["A","B","C","D"]', 'A', 'Lời giải nội bộ.', 'approved', 'public', 0, NULL, 77),
    (105, 'Lớp 12', 'Câu riêng tư', 'multiple_choice', 2, 'Câu ẩn private.', '["A","B"]', 'A', 'Ẩn.', 'approved', 'private', 0, NULL, 0);
  `);
  sqlite.exec(`
    INSERT INTO library_exams (id, title, visibility, owner_approved, owner_id) VALUES (50, 'Đề riêng GV 77', 'pending_public', 0, 77);
    INSERT INTO library_exam_questions (exam_id, bank_question_id, prompt_tex) VALUES (50, 104, 'Câu nội bộ chưa duyệt công khai.');
  `);

  // Seed kiến thức + thẻ công thức
  sqlite.exec(`
    INSERT INTO knowledge_nodes (code, title, grade, chapter, formula_summary_tex) VALUES
    ('11.2.1', 'Cấp số cộng', 'Lớp 11', 'Dãy số', '$u_n = u_1 + (n-1)d$');
    INSERT INTO formula_cards (slug, knowledge_code, grade, tier, title, formula_tex, tip_tex, quiz_prompt_tex, quiz_options_json) VALUES
    ('csc-so-hang-tong-quat', '11.2.1', 'Lớp 11', 'core', 'Số hạng tổng quát CSC', '$u_n = u_1 + (n-1)d$', 'Nhớ hệ số của d là n-1.', 'Công thức $u_n$?', '["u1+(n-1)d","u1+nd"]'),
    ('ham-bac-3-tham-so-m', '12.1.2', 'Lớp 12', 'param_m', 'Cực trị hàm bậc 3 chứa m', '$\\Delta\''=b^2-3ac > 0$', 'Xét dấu Delta phẩy.', 'Điều kiện có 2 cực trị?', '["b^2-3ac>0","b^2-3ac<0"]');
  `);

  return drizzle(sqlite, { schema });
}

describe("shareFrameService — 3 tầng × 3 vai trò & chống rò rỉ dữ liệu", () => {
  test("ma trận 3 tầng (public / login / paid) × 3 vai trò (guest / student_free / student_plus)", async () => {
    const db = createTestDb();
    const cases: Array<{
      tier: "public" | "login" | "paid";
      slug: string;
      expected: Record<"guest" | "student_free" | "student_plus", boolean>;
    }> = [
      { tier: "public", slug: "BM_PUBLIC_12", expected: { guest: true, student_free: true, student_plus: true } },
      { tier: "login", slug: "BM_LOGIN_11", expected: { guest: false, student_free: true, student_plus: true } },
      { tier: "paid", slug: "BM_PAID_12", expected: { guest: false, student_free: false, student_plus: true } },
    ];

    for (const c of cases) {
      for (const role of ["guest", "student_free", "student_plus"] as const) {
        const res = await resolveSharedFrame(
          db,
          role as ShareViewerRole,
          { type: "casio", slug: c.slug, calc: "880" },
          { secret: TEST_SECRET },
        );
        expect(res.found).toBe(true);
        if (!res.found) continue;
        expect(res.tier).toBe(c.tier);
        expect(res.unlocked).toBe(c.expected[role]);
        expect(res.activeCalc).toBe("880");
        // Đề bài luôn mở cho mọi vai trò
        expect(res.stem.length).toBeGreaterThan(5);

        if (!res.unlocked) {
          // Xác nhận cắt sạch đáp án, lời giải, bước bấm máy và mọi link .mp4 khỏi JSON trả về
          const rawJson = JSON.stringify(res);
          expect(res.correctAnswer).toBeUndefined();
          expect(res.solution).toBeUndefined();
          expect(res.steps580).toBeUndefined();
          expect(res.steps880).toBeUndefined();
          expect(res.videoUrl580).toBeUndefined();
          expect(res.videoUrl880).toBeUndefined();
          expect(rawJson).not.toContain(".mp4");
          expect(rawJson).not.toContain("TABLE 580");
          expect(rawJson).not.toContain("CALC 580");
          expect(res.teaserLine?.length).toBeGreaterThan(5);
        } else {
          expect(res.steps580).toBeTruthy();
          expect(res.steps880).toBeTruthy();
          expect(res.videoUrl580).toContain(".mp4");
          expect(res.videoUrl880).toContain(".mp4");
        }
      }
    }
  });

  test("câu hỏi: chống cào ID trần, chặn đề riêng chưa duyệt (owner_approved = 0) và cắt đáp án khi khóa", async () => {
    const db = createTestDb();

    // ID số trần -> 404
    const rawNumeric = await resolveSharedFrame(db, "owner", { type: "cau-hoi", slug: "101" }, { secret: TEST_SECRET });
    expect(rawNumeric.found).toBe(false);

    // Câu nội bộ giáo viên chưa duyệt công khai -> 404 kể cả khi slug hợp lệ
    const privateTeacherSlug = encodeQuestionSlug(104, TEST_SECRET);
    const privTeacherRes = await resolveSharedFrame(
      db,
      "student_plus",
      { type: "cau-hoi", slug: privateTeacherSlug },
      { secret: TEST_SECRET },
    );
    expect(privTeacherRes.found).toBe(false);

    // Câu visibility = private -> 404
    const privateVisSlug = encodeQuestionSlug(105, TEST_SECRET);
    const privVisRes = await resolveSharedFrame(
      db,
      "owner",
      { type: "cau-hoi", slug: privateVisSlug },
      { secret: TEST_SECRET },
    );
    expect(privVisRes.found).toBe(false);

    // Câu mức 4 (tầng paid) với học sinh miễn phí -> có đề + 4 phương án sạch, KHÔNG lộ đáp án/lời giải/.mp4
    const paidQSlug = encodeQuestionSlug(103, TEST_SECRET);
    const lockedPaid = await resolveSharedFrame(
      db,
      "student_free",
      { type: "cau-hoi", slug: paidQSlug },
      { secret: TEST_SECRET },
    );
    expect(lockedPaid.found).toBe(true);
    if (lockedPaid.found) {
      expect(lockedPaid.tier).toBe("paid");
      expect(lockedPaid.unlocked).toBe(false);
      expect(lockedPaid.requiredTier).toBe("paid");
      expect(lockedPaid.choices).toEqual(["m<0", "m>0", "m=0", "m\\ge 0"]);
      const rawJson = JSON.stringify(lockedPaid);
      expect(lockedPaid.correctAnswer).toBeUndefined();
      expect(lockedPaid.solution).toBeUndefined();
      expect(rawJson).not.toContain("ab < 0");
      expect(rawJson).not.toContain(".mp4");
    }

    // Giáo viên / Owner / Học sinh Plus mở khóa trọn vẹn câu mức 4 kèm warningNote & video Casio
    const unlockedTeacher = await resolveSharedFrame(
      db,
      "teacher",
      { type: "cau-hoi", slug: paidQSlug },
      { secret: TEST_SECRET },
    );
    expect(unlockedTeacher.found).toBe(true);
    if (unlockedTeacher.found) {
      expect(unlockedTeacher.unlocked).toBe(true);
      expect(unlockedTeacher.correctAnswer).toBe("A");
      expect(unlockedTeacher.solution).toContain("ab < 0");
      expect(unlockedTeacher.warningNote).toContain("điểm mồi");
      expect(unlockedTeacher.videoUrl580).toBe("/casio-videos/paid-580.mp4");
    }
  });

  test("khung kiến thức (SGK login vs công thức tham số m paid), OpenGraph sạch & well-known deep links", async () => {
    const db = createTestDb();

    const sgkGuest = await resolveSharedFrame(db, "guest", { type: "kien-thuc", slug: "11.2.1" });
    expect(sgkGuest.found).toBe(true);
    if (sgkGuest.found) {
      expect(sgkGuest.tier).toBe("login");
      expect(sgkGuest.unlocked).toBe(false);
      expect(sgkGuest.solution).toBeUndefined();
    }

    const sgkFree = await resolveSharedFrame(db, "student_free", { type: "kien-thuc", slug: "11.2.1" });
    expect(sgkFree.found).toBe(true);
    if (sgkFree.found) {
      expect(sgkFree.unlocked).toBe(true);
      expect(sgkFree.solution).toContain("u_n = u_1");
    }

    const paramFree = await resolveSharedFrame(db, "student_free", { type: "kien-thuc", slug: "ham-bac-3-tham-so-m" });
    expect(paramFree.found).toBe(true);
    if (paramFree.found) {
      expect(paramFree.tier).toBe("paid");
      expect(paramFree.unlocked).toBe(false);
      expect(paramFree.correctAnswer).toBeUndefined();
    }

    const og = await getSharedFrameOgMeta(
      db,
      { type: "casio", slug: "BM_PUBLIC_12", calc: "580", origin: "https://hocgihocdi.online" },
      { secret: TEST_SECRET },
    );
    expect(og).not.toBeNull();
    expect(og!.description).toContain("x²");
    expect(og!.description).not.toContain("$");

    const html = buildSharedFrameOgHtml("<!doctype html><html><head><title>Old</title></head><body></body></html>", og!);
    expect(html).toContain('property="og:type" content="article"');
    expect(html).toContain('property="og:url" content="https://hocgihocdi.online/s/casio/BM_PUBLIC_12?calc=580"');
    expect(html).not.toContain("<title>Old</title>");

    const aasa = buildAppleAppSiteAssociation();
    expect(JSON.stringify(aasa)).toContain("online.hocgihocdi.app");
    expect(JSON.stringify(aasa)).toContain("/s/*");

    const assetlinks = buildAndroidAssetLinks();
    expect(JSON.stringify(assetlinks)).toContain("online.hocgihocdi.app");
  });
});
