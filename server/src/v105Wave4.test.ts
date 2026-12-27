import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import * as schema from "./schema";
import { Actions } from "./actions";
import {
  normalizeCanonicalProvinceW4,
  repairW4ExamTitlesAndProvincesDb,
  resolveCasioMp4OnDiskW4,
} from "./policy/w4DataHygiene";
import { countCanonicalApprovedBankQuestionsDb } from "./policy/approvedBankSql";
import { countUnifiedPublicVideosDb } from "./videoFeedService";
import { getShowroomOrdersAdminSummary } from "./sepayV34Extensions";
import { ensureCasioSkillsSchema } from "./casioSkillsService";
import { ensureStudentPlusSchema } from "./studentPlusService";

const REPO_ROOT = resolve(join(import.meta.dir, "..", ".."));

function fakeCtx(db: any, isOwner = true): any {
  return {
    db: () => db,
    viewer: isOwner ? { kind: "local", isOwner: true } : undefined,
    blobs: {
      put: async () => ({ key: "k", url: "/media/k" }),
      getUrl: async (k: string) => `/media/${k}`,
      delete: async () => {},
      head: async () => null,
      list: async () => [],
    },
  };
}

describe("Đợt W4 (R41-032..040)", () => {
  test("[W4-1] Ánh xạ đủ 46 tệp .mp4 Casio (23 cặp 580/880) kể cả alias hoa thường & fx580vnx/fx880btg", () => {
    const dir = mkdtempSync(join(tmpdir(), "w4-casio-"));
    try {
      for (let i = 1; i <= 23; i++) {
        const idx = String(i).padStart(2, "0");
        writeFileSync(join(dir, `BM_KNTT_12_${idx}_580.mp4`), Buffer.alloc(2048, 1));
        writeFileSync(join(dir, `BM_KNTT_12_${idx}_880.mp4`), Buffer.alloc(2048, 2));
      }
      // Khớp đủ 46 tệp kể cả truy vấn bằng chữ thường & hậu tố fx580vnx / fx880btg
      let matched = 0;
      for (let i = 1; i <= 23; i++) {
        const idx = String(i).padStart(2, "0");
        if (resolveCasioMp4OnDiskW4(`bm_kntt_12_${idx}_fx580vnx.mp4`, [dir])) matched += 1;
        if (resolveCasioMp4OnDiskW4(`bm_kntt_12_${idx}_fx880btg.mp4`, [dir])) matched += 1;
      }
      expect(matched).toBe(46);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("[W4-3 & W4-4] Công thức đếm kép Kho Video (totalClipCount - totalCardCount === casioTwinBothCount) & xóa h2 trùng ở /video", async () => {
    const sqlite = new Database(":memory:");
    sqlite.exec("PRAGMA foreign_keys = OFF;");
    sqlite.exec(`
      CREATE TABLE students (id INTEGER PRIMARY KEY, name TEXT, email TEXT, access_code_hash TEXT, owner_id INTEGER DEFAULT 0, created_at INTEGER);
      CREATE TABLE student_video_marks (id INTEGER PRIMARY KEY, student_id INTEGER, video_id INTEGER, liked INTEGER DEFAULT 0, saved INTEGER DEFAULT 0);
      CREATE TABLE bank_lessons (id INTEGER PRIMARY KEY, grade TEXT, chapter TEXT, title TEXT, owner_id INTEGER DEFAULT 0);
      CREATE TABLE solution_videos (id INTEGER PRIMARY KEY, title TEXT, kind TEXT, track TEXT, summary TEXT, question_tex TEXT, bank_lesson_id INTEGER, visibility TEXT, bank_question_id INTEGER, owner_id INTEGER DEFAULT 0, video_blob_key TEXT, video_url TEXT, created_at INTEGER, updated_at INTEGER);
      CREATE TABLE courses (id INTEGER PRIMARY KEY, title TEXT, grade TEXT, price_vnd INTEGER DEFAULT 0, status TEXT DEFAULT 'published', owner_id INTEGER DEFAULT 0, created_at INTEGER, updated_at INTEGER);
      CREATE TABLE lessons (id INTEGER PRIMARY KEY, course_id INTEGER, title TEXT, summary TEXT DEFAULT '', position INTEGER DEFAULT 1, video_blob_key TEXT, video_url TEXT, created_at INTEGER);
      CREATE TABLE course_enrollments (id INTEGER PRIMARY KEY, student_id INTEGER, course_id INTEGER, created_at INTEGER);
      CREATE TABLE class_memberships (id INTEGER PRIMARY KEY, student_id INTEGER, course_id INTEGER, status TEXT, created_at INTEGER);
    `);
    const db = drizzle(sqlite, { schema });
    ensureStudentPlusSchema(db);
    ensureCasioSkillsSchema(db);
    const now = Date.now();
    // 3 video đơn + 2 chuyên đề Casio song ánh (4 clip) -> 5 thẻ DOM, 7 tệp nguồn, hiệu = 2
    for (let i = 1; i <= 3; i++) {
      sqlite
        .query(`INSERT INTO solution_videos (id, title, kind, track, summary, question_tex, visibility, owner_id, video_url, created_at, updated_at) VALUES (?, ?, 'solution', 'Lớp 12', '', '', 'public', 0, ?, ?, ?)`)
        .run(i, `Video giải ${i}`, `/media/sol-${i}.mp4`, now, now);
    }
    sqlite.exec("DELETE FROM casio_skills");
    for (let i = 1; i <= 2; i++) {
      const calcJson = JSON.stringify({
        fx580vnx: { videoUrl: `/casio-videos/s${i}_580.mp4` },
        fx880btg: { videoUrl: `/casio-videos/s${i}_880.mp4` },
      });
      sqlite
        .query(`INSERT INTO casio_skills (code, skill_code, title, access_tier, show_on_storefront, calculators_json, created_at, updated_at) VALUES (?, ?, ?, 'storefront', 1, ?, ?, ?)`)
        .run(`CASIO_${i}`, `CASIO_${i}`, `Kỹ năng ${i}`, calcJson, now, now);
    }

    const res = await Actions.listSolutionVideos.handler(fakeCtx(db, true), {});
    expect(res.casioCardCount).toBe(2);
    expect(res.casioClipCount).toBe(4);
    expect(res.casioTwinBothCount).toBe(2);
    expect(res.totalCardCount).toBe(5);
    expect(res.totalClipCount).toBe(7);
    expect(res.totalClipCount - res.totalCardCount).toBe(res.casioTwinBothCount);

    const unified = countUnifiedPublicVideosDb(db);
    expect(unified.totalPublicVideoCards).toBe(5);
    expect(unified.totalPublicVideos).toBe(7);
    expect(unified.totalPublicVideos - unified.totalPublicVideoCards).toBe(unified.casioTwinBothCount);

    // W4-4: Không còn tiêu đề h2 "Thư viện Video Toán" lặp trong SolutionVideos
    const qbSrc = readFileSync(join(REPO_ROOT, "client", "src", "QuestionBank.tsx"), "utf8");
    expect(qbSrc).not.toContain("<h2>Thư viện Video Toán</h2>");
    // W4-7: Khóa cứng 3 khối lớp 10, 11, 12 trong Matrices
    expect(qbSrc).toContain('"Lớp 10", "Lớp 11", "Lớp 12", ...data.matrices.map');
    sqlite.close();
  });

  test("[W4-5 & W4-6] Backup trước khi sửa 4 đề tiêu đề 'Sai' và gộp TP.HCM về 1 giá trị chuẩn", () => {
    const sqlite = new Database(":memory:");
    sqlite.exec(`
      CREATE TABLE library_exams (id INTEGER PRIMARY KEY, title TEXT, exam_type TEXT, school TEXT, province TEXT, school_year TEXT, inferred_grade TEXT);
      CREATE TABLE library_exam_questions (id INTEGER PRIMARY KEY, exam_id INTEGER, prompt_tex TEXT);
      INSERT INTO library_exams VALUES
        (1, 'Sai', 'GK1', 'THPT Lê Hồng Phong', 'TP. Hồ Chí Minh', '2026-2027', '12'),
        (2, 'Sai', 'HK1', 'THPT Nguyễn Du', 'Thành phố Hồ Chí Minh', '2026-2027', '11'),
        (3, 'Sai', 'TN THPT', '', 'TPHCM', '2026-2027', ''),
        (4, 'Sai', 'GK2', 'THPT Gia Định', 'TP Hồ Chí Minh', '2026-2027', '10');
      INSERT INTO library_exam_questions VALUES (10, 3, 'Tính tích phân và nguyên hàm của hàm số');
    `);

    const summary = repairW4ExamTitlesAndProvincesDb(sqlite);
    expect(summary.renamedExams).toBe(4);
    expect(summary.normalizedProvinces).toBe(3);

    const backupTitles = sqlite.query("SELECT * FROM backup_w4_exam_titles").all() as any[];
    expect(backupTitles).toHaveLength(4);
    const updatedTitles = sqlite.query("SELECT title FROM library_exams").all() as Array<{ title: string }>;
    for (const r of updatedTitles) {
      expect(r.title).not.toBe("Sai");
      expect(r.title.length).toBeGreaterThan(10);
    }

    const backupProvs = sqlite.query("SELECT * FROM backup_w4_provinces").all() as any[];
    expect(backupProvs).toHaveLength(3);
    const distinctProvs = sqlite.query("SELECT DISTINCT province FROM library_exams").all() as Array<{ province: string }>;
    expect(distinctProvs).toEqual([{ province: "Thành phố Hồ Chí Minh" }]);
    expect(normalizeCanonicalProvinceW4("TP. Hồ Chí Minh")).toBe("Thành phố Hồ Chí Minh");
    expect(normalizeCanonicalProvinceW4("Thành phố Hồ Chí Minh")).toBe("Thành phố Hồ Chí Minh");
    sqlite.close();
  });

  test("[W4-8 & W4-9] 1 nguồn đếm Ngân hàng chuẩn KT2 & tách đơn test khỏi KPI Doanh thu 30 ngày", () => {
    const sqlite = new Database(":memory:");
    const now = Date.now();
    sqlite.exec(`
      CREATE TABLE bank_questions (id INTEGER PRIMARY KEY, owner_id INTEGER DEFAULT 0, status TEXT, visibility TEXT, audit_count INTEGER);
      INSERT INTO bank_questions VALUES
        (1, 0, 'approved', 'public', 2),
        (2, 0, 'approved', 'public', NULL),
        (3, 0, 'approved', 'public', 1),
        (4, 0, 'draft', 'public', 2),
        (5, 0, 'approved', 'private', 2),
        (6, 7, 'approved', 'public', 2);

      CREATE TABLE courses (id INTEGER PRIMARY KEY, title TEXT);
      CREATE TABLE orders (id INTEGER PRIMARY KEY, order_code TEXT, learner_name TEXT, learner_email TEXT, amount_vnd INTEGER, status TEXT, course_id INTEGER, is_test_order INTEGER DEFAULT 0, created_at INTEGER, updated_at INTEGER);
      INSERT INTO courses VALUES (10, 'Luyện đề 12'), (11, 'Kiểm tra SePay');
      INSERT INTO orders VALUES
        (1, 'HTREAL001', 'Nguyễn Văn A', 'nva@gmail.com', 199000, 'paid', 10, 0, ${now}, ${now}),
        (2, 'HTREAL002', 'Kiểm tra SePay', 'admin@hocgihocdi.online', 399000, 'paid', 10, 0, ${now}, ${now}),
        (3, 'HTREAL003', 'Trần Thị B', 'ttb@gmail.com', 299000, 'paid', 10, 1, ${now}, ${now});
    `);
    const db = drizzle(sqlite);

    // W4-8: chỉ đếm 2 câu sạch (id 1 & 2), loại câu HOLD (audit_count=1), nháp, private, GV ngoài
    expect(countCanonicalApprovedBankQuestionsDb(db)).toBe(2);

    // W4-9: chỉ tính đơn thật 199.000đ; loại đơn "Kiểm tra SePay" (399k) và is_test_order=1 (299k)
    const rev = getShowroomOrdersAdminSummary(db);
    expect(rev.last30dRevenueVnd).toBe(199000);
    expect(rev.todayRevenueVnd).toBe(199000);
    expect(rev.paidCount).toBe(1);
    expect(rev.testOrderCount).toBe(2);
    expect(rev.testOrdersRevenueVnd).toBe(698000);
    sqlite.close();
  });
});
