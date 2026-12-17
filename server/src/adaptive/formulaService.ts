// Dịch vụ quản lý bảng formula_cards, student_formula_mastery và seed idempotent 79 thẻ công thức.
// Migration hoàn toàn additive (CREATE TABLE IF NOT EXISTS / ALTER TABLE ADD COLUMN bọc try-catch),
// tuyệt đối không bao giờ xóa hoặc ghi đè dữ liệu sống trong app.db.

import { sql } from "drizzle-orm";
import { FORMULA_SEED_CARDS, type FormulaSeedCard } from "./formulaSeedData";

type RunnableDb = {
  run: (query: ReturnType<typeof sql>) => unknown;
};

const schemaEnsuredDbs = new WeakSet<object>();
const seededDbs = new WeakSet<object>();

/**
 * Đảm bảo bảng formula_cards, student_formula_mastery và cột exam_share_links.formula_gate_mode
 * tồn tại an toàn trên SQLite (additive migration 100%).
 */
export function ensureFormulaSchema(db: unknown): void {
  if (!db || typeof db !== "object") return;
  if (schemaEnsuredDbs.has(db)) return;
  const rdb = db as RunnableDb;
  if (typeof rdb.run !== "function") return;

  try {
    rdb.run(sql`
      CREATE TABLE IF NOT EXISTS formula_cards (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug TEXT NOT NULL UNIQUE,
        knowledge_code TEXT NOT NULL,
        grade TEXT NOT NULL,
        tier TEXT NOT NULL,
        source_book TEXT NOT NULL,
        title TEXT NOT NULL,
        formula_tex TEXT NOT NULL,
        tip_tex TEXT NOT NULL,
        quiz_prompt_tex TEXT NOT NULL,
        quiz_options_json TEXT NOT NULL,
        correct_index INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      )
    `);
  } catch {
    // Bỏ qua nếu bảng đã tồn tại
  }

  try {
    rdb.run(sql`
      CREATE TABLE IF NOT EXISTS student_formula_mastery (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        card_slug TEXT NOT NULL,
        p_mastery REAL NOT NULL DEFAULT 0.2,
        half_life_days REAL NOT NULL DEFAULT 7,
        last_practiced_at INTEGER,
        streak_correct INTEGER NOT NULL DEFAULT 0,
        streak_wrong INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      )
    `);
  } catch {
    // Bỏ qua nếu bảng đã tồn tại
  }

  try {
    rdb.run(sql`
      CREATE UNIQUE INDEX IF NOT EXISTS student_formula_mastery_student_slug_unique
      ON student_formula_mastery(student_id, card_slug)
    `);
  } catch {
    // Bỏ qua nếu index đã tồn tại
  }

  try {
    rdb.run(sql`
      CREATE INDEX IF NOT EXISTS formula_cards_knowledge_code_idx
      ON formula_cards(knowledge_code)
    `);
  } catch {
    // Bỏ qua nếu index đã tồn tại
  }

  try {
    rdb.run(sql`
      ALTER TABLE exam_share_links
      ADD COLUMN formula_gate_mode TEXT NOT NULL DEFAULT 'recommended'
    `);
  } catch {
    // Cột formula_gate_mode đã tồn tại trong bảng exam_share_links
  }

  schemaEnsuredDbs.add(db);
}

/**
 * Seed idempotent toàn bộ 79 thẻ trong FORMULA_SEED_CARDS vào bảng formula_cards theo slug.
 * An toàn chạy nhiều lần lúc khởi động server hoặc trong test.
 */
export function seedFormulaCards(db: unknown, opts?: { force?: boolean }): number {
  if (!db || typeof db !== "object") return 0;
  ensureFormulaSchema(db);
  if (!opts?.force && seededDbs.has(db)) return FORMULA_SEED_CARDS.length;
  const rdb = db as RunnableDb;
  if (typeof rdb.run !== "function") return 0;

  const nowMs = Date.now();
  for (const card of FORMULA_SEED_CARDS) {
    const optionsJson = JSON.stringify(card.quizOptions);
    rdb.run(sql`
      INSERT INTO formula_cards (
        slug, knowledge_code, grade, tier, source_book,
        title, formula_tex, tip_tex, quiz_prompt_tex, quiz_options_json,
        correct_index, updated_at
      ) VALUES (
        ${card.slug}, ${card.knowledgeCode}, ${card.grade}, ${card.tier}, ${card.sourceBook},
        ${card.title}, ${card.formulaTex}, ${card.tipTex}, ${card.quizPromptTex}, ${optionsJson},
        ${card.correctIndex}, ${nowMs}
      )
      ON CONFLICT(slug) DO UPDATE SET
        knowledge_code = excluded.knowledge_code,
        grade = excluded.grade,
        tier = excluded.tier,
        source_book = excluded.source_book,
        title = excluded.title,
        formula_tex = excluded.formula_tex,
        tip_tex = excluded.tip_tex,
        quiz_prompt_tex = excluded.quiz_prompt_tex,
        quiz_options_json = excluded.quiz_options_json,
        correct_index = excluded.correct_index,
        updated_at = excluded.updated_at
    `);
  }
  seededDbs.add(db);
  return FORMULA_SEED_CARDS.length;
}

const PARAM_M_PROMPT_RE =
  /tham\s*số\s*m|giá\s*trị\s*(?:nguyên\s*)?(?:của\s*)?(?:tham\s*số\s*)?\$?m\$?|\bm\b.{0,45}(?:đồng\s*biến|nghịch\s*biến|cực\s*trị|có\s*nghiệm|nghiệm\s*thực|tiệm\s*cận|cắt\s*nhau|chứa\s*tham\s*số)/i;

/** Nhận diện nhanh xem đề bài có chứa bài toán biện luận tham số m hay không. */
export function hasParamMInPrompt(promptTex: string): boolean {
  return PARAM_M_PROMPT_RE.test(promptTex ?? "");
}

/** Chuẩn hóa nội dung công thức ngắn gọn đính kèm phản hồi câu làm sai. */
export function formatFormulaCardSummary(
  card: Pick<FormulaSeedCard, "title" | "formulaTex" | "tipTex">,
): string {
  const parts = [`**${card.title}:** ${card.formulaTex}`];
  if (card.tipTex.trim()) parts.push(`Mẹo: ${card.tipTex.trim()}`);
  return parts.join("\n");
}

/**
 * Kiểm tra xem formulaSummaryTex hiện có có đang rỗng hoặc quá ngắn/chỉ ở mức tiêu đề chương
 * để ưu tiên gắn thẻ công thức sát bài từ formula_cards.
 */
export function shouldEnrichFormulaSummary(currentTex: string | null | undefined): boolean {
  const text = (currentTex ?? "").trim();
  if (!text) return true;
  if (text.length < 48) return true;
  if (!text.includes("$") && !text.includes("\\")) return true;
  return false;
}
