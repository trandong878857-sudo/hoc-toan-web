import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, test } from "bun:test";
import { PHASE2_GATED_ACTIONS_11 } from "./policy/phase2IsolationV103";
import { buildRobotsTxt, clearSitemapCache, injectRouteSeoHtml, resolveRouteSeoMeta } from "./seoService";
import { isLegitimateSpaRouteV34 } from "./sepayV34Extensions";
import {
  buildPublicQuestionSeoSlugV52,
  buildQuestionsSitemapIndexXmlV52,
  buildQuestionsSitemapShardXmlV52,
  clearV52SitemapCache,
  countApprovedVideoQuestionsV52,
  createClassmateDuelV52,
  ensureV52GrowthSchema,
  getClassmateDuelPublicV52,
  getPublicQuestionVideoDetailV52,
  parseQuestionIdFromSeoSlugV52,
  searchInstantQuestionVideosV52,
  submitClassmateDuelV52,
} from "./v52VideoSeoGrowthEngine";

function createV52TestDb() {
  const sqlite = new Database(":memory:");
  sqlite.exec(`
    CREATE TABLE courses (
      id INTEGER PRIMARY KEY,
      owner_id INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      grade TEXT NOT NULL DEFAULT '12',
      price_vnd INTEGER NOT NULL DEFAULT 199000,
      status TEXT NOT NULL DEFAULT 'published'
    );
    CREATE TABLE bank_questions (
      id INTEGER PRIMARY KEY,
      grade TEXT NOT NULL,
      lesson TEXT NOT NULL,
      question_type TEXT NOT NULL,
      level INTEGER NOT NULL DEFAULT 2,
      prompt_tex TEXT NOT NULL,
      options_json TEXT NOT NULL DEFAULT '[]',
      answer_tex TEXT NOT NULL DEFAULT '',
      explanation_tex TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'approved',
      visibility TEXT NOT NULL DEFAULT 'public',
      shared_stem_tex TEXT NOT NULL DEFAULT '',
      audit_count INTEGER DEFAULT 2,
      round2_audit_status TEXT DEFAULT 'PASS'
    );
    CREATE TABLE solution_videos (
      id INTEGER PRIMARY KEY,
      title TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'solution',
      track TEXT NOT NULL DEFAULT 'TN THPT',
      summary TEXT NOT NULL DEFAULT '',
      question_tex TEXT NOT NULL DEFAULT '',
      visibility TEXT NOT NULL DEFAULT 'public',
      bank_question_id INTEGER,
      owner_id INTEGER NOT NULL DEFAULT 0,
      video_blob_key TEXT,
      video_url TEXT,
      created_at INTEGER NOT NULL DEFAULT 1767000000000,
      updated_at INTEGER NOT NULL DEFAULT 1767000000000
    );
  `);

  ensureV52GrowthSchema(sqlite as any);

  sqlite
    .prepare("INSERT INTO courses (id, owner_id, title, grade, price_vnd, status) VALUES (?, 0, ?, '12', ?, 'published')")
    .run(21, "Vé Học & Thi Thử 7 Ngày", 39000);
  sqlite
    .prepare("INSERT INTO courses (id, owner_id, title, grade, price_vnd, status) VALUES (?, 0, ?, '12', ?, 'published')")
    .run(22, "Kho Đề Thi Thử Tốt Nghiệp THPT 2026–2027", 199000);

  // 1. Câu công khai đạt chuẩn PASS có Video Drive 1080p
  sqlite
    .prepare(
      `INSERT INTO bank_questions (id, grade, lesson, question_type, level, prompt_tex, options_json, answer_tex, explanation_tex, status, visibility, audit_count, round2_audit_status)
       VALUES (?, 'Lớp 12', 'Ứng dụng đạo hàm tối ưu kinh tế', 'multiple_choice', 3, ?, ?, 'B', ?, 'approved', 'public', 2, 'PASS')`,
    )
    .run(
      24222,
      "Chi phí sản xuất $x$ sản phẩm là $C(x) = x^2 + 100$. Chi phí trung bình mỗi sản phẩm đạt giá trị nhỏ nhất khi $x$ bằng:",
      JSON.stringify(["$5$", "$10$", "$20$", "$100$"]),
      "Chi phí trung bình $\\bar{C}(x) = x + \\frac{100}{x} \\ge 2\\sqrt{100} = 20$, dấu bằng xảy ra khi $x = 10$.",
    );
  sqlite
    .prepare(
      `INSERT INTO solution_videos (id, title, kind, track, visibility, bank_question_id, owner_id, video_url)
       VALUES (501, 'Giải chi tiết tối ưu chi phí C(x) bằng BĐT Cauchy & Đạo hàm', 'solution', 'TN THPT', 'public', 24222, 0, 'https://drive.google.com/file/d/19nuMPaqYZVCAItfkp1J_X_X-tMW92-5L/view')`,
    )
    .run();

  // 2. Câu cùng chuyên đề có Video để kiểm tra liên kết nội bộ SEO
  sqlite
    .prepare(
      `INSERT INTO bank_questions (id, grade, lesson, question_type, level, prompt_tex, options_json, answer_tex, explanation_tex, status, visibility, audit_count, round2_audit_status)
       VALUES (?, 'Lớp 12', 'Ứng dụng đạo hàm tối ưu kinh tế', 'multiple_choice', 2, ?, ?, 'A', ?, 'approved', 'public_free', 2, 'PASS_AUTOFIXED')`,
    )
    .run(
      24223,
      "Tiệm cận ngang của đồ thị hàm số $y = \\frac{4x - 1}{x + 2}$ là đường thẳng:",
      JSON.stringify(["$y = 4$", "$y = -2$", "$x = -2$", "$y = 2$"]),
      "Giới hạn tại vô cực bằng $4$ nên tiệm cận ngang là $y = 4$.",
    );
  sqlite
    .prepare(
      `INSERT INTO solution_videos (id, title, kind, track, visibility, bank_question_id, owner_id, video_url)
       VALUES (502, 'Mẹo nhận diện nhanh tiệm cận ngang trong 5 giây', 'solution', 'H-SCA', 'public', 24223, 0, 'https://drive.google.com/file/d/1QQmEc26raAGhr-FhvjJsGxJEGi7k4JXC/view')`,
    )
    .run();

  // 3. Câu PRIVATE & câu FLAGGED_P0 (BẮT BUỘC BỊ CHẶN 100%, KHÔNG LỘ RA SEO / SITEMAP / TÌM NHANH)
  sqlite
    .prepare(
      `INSERT INTO bank_questions (id, grade, lesson, question_type, level, prompt_tex, options_json, answer_tex, explanation_tex, status, visibility, audit_count, round2_audit_status)
       VALUES (99001, 'Lớp 12', 'Câu riêng tư nội bộ', 'multiple_choice', 3, 'Nội dung bí mật riêng tư', '["A","B","C","D"]', 'A', 'Giải', 'approved', 'private', 2, 'PASS')`,
    )
    .run();
  sqlite
    .prepare(
      `INSERT INTO solution_videos (id, title, visibility, bank_question_id, owner_id, video_url)
       VALUES (901, 'Video riêng tư', 'public', 99001, 0, 'https://drive.google.com/file/d/19nuMPaqYZVCAItfkp1J_X_X-tMW92-5L/view')`,
    )
    .run();

  sqlite
    .prepare(
      `INSERT INTO bank_questions (id, grade, lesson, question_type, level, prompt_tex, options_json, answer_tex, explanation_tex, status, visibility, audit_count, round2_audit_status)
       VALUES (99002, 'Lớp 12', 'Câu bị cách ly P0', 'multiple_choice', 3, 'Nội dung lỗi P0 đang cách ly', '["A","B","C","D"]', 'A', 'Giải', 'approved', 'public', 2, 'FLAGGED_P0')`,
    )
    .run();
  sqlite
    .prepare(
      `INSERT INTO solution_videos (id, title, visibility, bank_question_id, owner_id, video_url)
       VALUES (902, 'Video câu lỗi P0', 'public', 99002, 0, 'https://drive.google.com/file/d/19nuMPaqYZVCAItfkp1J_X_X-tMW92-5L/view')`,
    )
    .run();

  return sqlite;
}

describe("V5.2.0 — 20.000 Video SEO Engine, Instant 3s Search, Zalo Duel & Mobile Store-Safe", () => {
  test("1. Giữ nguyên bất biến khóa cứng 11 action Phase 2 & cho phép SPA route /cau-hoi/ + /thach-dau/", () => {
    expect(PHASE2_GATED_ACTIONS_11.size).toBe(11);
    expect(isLegitimateSpaRouteV34("/cau-hoi/toi-uu-chi-phi-q24222")).toBe(true);
    expect(isLegitimateSpaRouteV34("/thach-dau/TD849A")).toBe(true);
    expect(isLegitimateSpaRouteV34("/cau-hoi/../../etc/passwd")).toBe(false);

    const robots = buildRobotsTxt("https://hocgihocdi.online");
    expect(robots).toContain("Allow: /cau-hoi/");
    expect(robots).toContain("Allow: /thach-dau/");
    expect(robots).toContain("Sitemap: https://hocgihocdi.online/sitemap.xml");
    expect(robots).toContain("Sitemap: https://hocgihocdi.online/sitemap-questions-index.xml");
  });

  test("2. Sitemap phân tầng & SSR VideoObject/QAPage chỉ xuất câu công khai PASS, chặn tuyệt đối câu private/FLAGGED_P0", () => {
    const sqlite = createV52TestDb();
    try {
      clearSitemapCache();
      clearV52SitemapCache();

      expect(countApprovedVideoQuestionsV52(sqlite as any)).toBe(2);

      const smIdx = buildQuestionsSitemapIndexXmlV52(sqlite as any, "https://hocgihocdi.online");
      expect(smIdx).toContain("<sitemapindex");
      expect(smIdx).toContain("https://hocgihocdi.online/sitemap-questions-1.xml");

      const smShard1 = buildQuestionsSitemapShardXmlV52(sqlite as any, 1, "https://hocgihocdi.online");
      expect(smShard1).not.toBeNull();
      expect(smShard1!).toContain("-q24222</loc>");
      expect(smShard1!).toContain("-q24223</loc>");
      expect(smShard1!).toContain("<video:video>");
      expect(smShard1!).not.toContain("99001");
      expect(smShard1!).not.toContain("99002");

      const slug = buildPublicQuestionSeoSlugV52(24222, "Ứng dụng đạo hàm", "Chi phí C(x) = x^2 + 100");
      expect(parseQuestionIdFromSeoSlugV52(slug)).toBe(24222);

      const detail = getPublicQuestionVideoDetailV52(sqlite as any, slug);
      expect(detail).not.toBeNull();
      expect(detail!.video).not.toBeNull();
      expect(detail!.video!.streamUrl).toContain("/api/media/drive-mp4/19nuMPaqYZVCAItfkp1J_X_X-tMW92-5L");
      expect(detail!.video!.streamUrl).toContain("sig=");
      // Cầu nối Đổi số 1-1 khác đề bài gốc 100%
      expect(detail!.twinChallenge).not.toBeNull();
      expect(detail!.twinChallenge!.promptTex).not.toBe(detail!.promptTex);
      expect(detail!.relatedQuestions.length).toBe(1);
      expect(detail!.relatedQuestions[0]!.questionId).toBe(24223);

      // Chặn hoàn toàn câu private & câu FLAGGED_P0
      expect(getPublicQuestionVideoDetailV52(sqlite as any, "cau-rieng-tu-q99001")).toBeNull();
      expect(getPublicQuestionVideoDetailV52(sqlite as any, "cau-cach-ly-q99002")).toBeNull();

      // Kiểm tra SSR injectRouteSeoHtml xuất đầy đủ VideoObject + QAPage + HTML đề bài tĩnh
      const seoMeta = resolveRouteSeoMeta({ $client: sqlite }, `/cau-hoi/${slug}`, "https://hocgihocdi.online");
      expect(seoMeta).not.toBeNull();
      const baseHtml = '<!doctype html><html><head><title>App</title></head><body><div class="app-shell"><div class="loading full">Đang mở không gian học…</div></div></body></html>';
      const renderedHtml = injectRouteSeoHtml(baseHtml, seoMeta!);
      expect(renderedHtml).toContain("VideoObject");
      expect(renderedHtml).toContain("QAPage");
      expect(renderedHtml).toContain('data-v52-ssr-question="24222"');
      expect(renderedHtml).toContain("C(x) = x^2 + 100");
    } finally {
      sqlite.close();
    }
  });

  test("3. Thanh tìm nhanh 3s & Phòng Thách Đấu Bạn Cùng Bàn 3 Câu qua Zalo chấm điểm chính xác, không lộ đáp án trước khi nộp", () => {
    const sqlite = createV52TestDb();
    try {
      const searchRes = searchInstantQuestionVideosV52(sqlite as any, { query: "chi phí C(x)" });
      expect(searchRes.ok).toBe(true);
      expect(searchRes.hits.length).toBeGreaterThanOrEqual(1);
      expect(searchRes.hits[0]!.questionId).toBe(24222);
      expect(searchRes.hits.some((h) => h.questionId === 99001 || h.questionId === 99002)).toBe(false);

      const created = createClassmateDuelV52(sqlite as any, {
        senderName: "Minh Khoa",
        seedQuestionId: 24222,
        senderScore: 3,
        senderTimeSec: 48,
        origin: "https://hocgihocdi.online",
      });
      expect(created.code).toMatch(/^TD[A-Z0-9]{4}$/);
      expect(created.zaloShareText).toContain(`https://hocgihocdi.online/thach-dau/${created.code}`);

      const publicDuel = getClassmateDuelPublicV52(sqlite as any, created.code);
      expect(publicDuel).not.toBeNull();
      expect(publicDuel!.questions.length).toBe(3);
      // Không rò rỉ đáp án trước khi nộp
      expect("correctLetter" in (publicDuel!.questions[0] as any)).toBe(false);

      const duelSeo = resolveRouteSeoMeta({ $client: sqlite }, `/thach-dau/${created.code}`, "https://hocgihocdi.online");
      expect(duelSeo).not.toBeNull();
      expect(duelSeo!.title).toContain("Minh Khoa");

      const submitted = submitClassmateDuelV52(sqlite as any, created.code, {
        answers: { "1": "A", "2": "B", "3": "C" },
        elapsedSec: 39,
      });
      expect(submitted).not.toBeNull();
      expect(submitted!.graded.length).toBe(3);
      expect(submitted!.graded[0]!.correctLetter).toBeDefined();
    } finally {
      sqlite.close();
    }
  });

  test("4. Thành phần Mobile V5.2 (MobileStreakOfflineA4V52.tsx) tuân thủ 100% Store-Safe & 0 Sigma / 0 cf", () => {
    const mobileFile = resolve(
      join(import.meta.dir, "..", "..", "..", "hoc-toan-mobile", "src", "components", "MobileStreakOfflineA4V52.tsx"),
    );
    const src = readFileSync(mobileFile, "utf-8");
    expect(src).not.toMatch(/39\.000|199\.000|249\.000|VietQR|thanh toán|quét mã QR/i);
    expect(src).not.toMatch(/\\sum\b|∑|Σ|tần số tích lũy/i);
  });
});
