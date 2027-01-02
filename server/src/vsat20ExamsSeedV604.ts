import { safeParseJsonV605, recordHandledCatchV605 } from "./runtimeSafetyV605";
/**
 * V6.0.4 — Bộ 20 Đề Thi V-SAT Môn Toán Chuẩn Cấu Trúc Trên Máy Tính (25 câu / 90 phút / 150 điểm)
 * - VSAT-01 (MIỄN PHÍ 100%): Đề minh họa chính thức V-SAT môn Toán (Trung tâm Khảo thí Quốc gia - Bộ GD&ĐT / ĐH Cần Thơ / ĐH Đồng Tháp).
 * - VSAT-02..VSAT-20 (Khóa Paywall 4 lớp thuộc Gói 20 Đề Thực Chiến V-SAT Môn Toán 2027 - 249.000đ).
 * - Cam kết kiến trúc: 0 ALTER TABLE (chỉ INSERT idempotent vào các bảng sẵn có: courses, library_exams, library_exam_questions, course_exam_items).
 */

import type { RawSqliteLikeV603 } from "./v603ExamScoringAndPaywall";

export interface VsatSeedQuestionV604 {
  position: number;
  questionType: "true_false" | "multiple_choice" | "short_answer";
  level: number;
  section: string;
  sharedStemTex: string;
  promptTex: string;
  options: string[];
  answerTex: string;
  explanationTex: string;
}

export interface VsatSeedExamV604 {
  slot: number;
  code: string;
  isFree: boolean;
  title: string;
  school: string;
  province: string;
  questions: VsatSeedQuestionV604[];
}

import { readFileSync } from "node:fs";

let cachedVsatExamsV604: VsatSeedExamV604[] | null = null;

export function getVsat20ExamsDataV604(): VsatSeedExamV604[] {
  if (!cachedVsatExamsV604) {
    const raw = readFileSync(new URL("./vsat20ExamsDataV604.json", import.meta.url), "utf8");
    cachedVsatExamsV604 = safeParseJsonV605(raw) as VsatSeedExamV604[];
  }
  return cachedVsatExamsV604;
}
function prep(db: RawSqliteLikeV603, sqlText: string) {
  if (typeof db.prepare === "function") return db.prepare(sqlText);
  if (typeof db.query === "function") return db.query(sqlText);
  throw new Error("Unsupported SQLite handle in vsat20ExamsSeedV604");
}

function hasTbl(db: RawSqliteLikeV603, name: string): boolean {
  try {
    const r = prep(db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1").get(name);
    return Boolean(r?.name);
  } catch {
    return false;
  }
}

function tblCols(db: RawSqliteLikeV603, table: string): Set<string> {
  if (!hasTbl(db, table)) return new Set();
  try {
    const rows = prep(db, `PRAGMA table_info(${table})`).all() as Array<{ name?: string }>;
    return new Set(rows.map((r) => String(r.name ?? "")));
  } catch {
    return new Set();
  }
}

const seededVsatHandles = new WeakSet<object>();

/**
 * Nạp idempotent trọn bộ 20 đề V-SAT môn Toán (VSAT-01..VSAT-20 = 500 câu) và gói khóa thương mại V-SAT 2027 (0 ALTER TABLE).
 */
export function ensureVsat20ExamsAndPackSeededDb(
  db: RawSqliteLikeV603 | null | undefined,
  opts?: { force?: boolean },
): { courseId: number | null; seededExams: number; seededQuestions: number; freeExamId: number | null } {
  if (!db || typeof db !== "object") {
    return { courseId: null, seededExams: 0, seededQuestions: 0, freeExamId: null };
  }
  if (!opts?.force && seededVsatHandles.has(db)) {
    try {
      const freeRow = hasTbl(db, "library_exams")
        ? prep(db, "SELECT id FROM library_exams WHERE title LIKE 'VSAT-01:%' LIMIT 1").get()
        : null;
      const cRow = hasTbl(db, "courses")
        ? prep(db, "SELECT id FROM courses WHERE target_segment = 'vsat_20' OR title LIKE '%20 Đề Thực Chiến V-SAT%' LIMIT 1").get()
        : null;
      return {
        courseId: cRow?.id ? Number(cRow.id) : null,
        seededExams: 0,
        seededQuestions: 0,
        freeExamId: freeRow?.id ? Number(freeRow.id) : null,
      };
    } catch (_errV605) { recordHandledCatchV605(_errV605); }
  }
  if (!hasTbl(db, "library_exams") || !hasTbl(db, "library_exam_questions")) {
    return { courseId: null, seededExams: 0, seededQuestions: 0, freeExamId: null };
  }

  const nowMs = Date.now();
  let courseId: number | null = null;
  let seededExams = 0;
  let seededQuestions = 0;
  let freeExamId: number | null = null;

  // 1. Đảm bảo Gói 20 Đề Thực Chiến V-SAT Môn Toán 2027 có mặt trong bảng courses (0 ALTER TABLE)
  if (hasTbl(db, "courses")) {
    const cCols = tblCols(db, "courses");
    const whereSql = cCols.has("target_segment")
      ? "SELECT id FROM courses WHERE target_segment = 'vsat_20' OR title LIKE '%20 Đề Thực Chiến V-SAT%' LIMIT 1"
      : "SELECT id FROM courses WHERE title LIKE '%20 Đề Thực Chiến V-SAT%' LIMIT 1";
    const existingCourse = prep(db, whereSql).get();
    if (existingCourse?.id) {
      courseId = Number(existingCourse.id);
    } else {
      const cols: string[] = [];
      const vals: unknown[] = [];
      const push = (col: string, val: unknown) => {
        if (cCols.has(col)) {
          cols.push(col);
          vals.push(val);
        }
      };
      push("title", "Gói 20 Đề Thực Chiến V-SAT Môn Toán 2027 (Chuẩn Máy Tính 150 Điểm)");
      push("grade", "Lớp 12 · V-SAT");
      push(
        "description",
        "Trọn bộ 20 đề thi đánh giá đầu vào Đại học trên máy tính V-SAT môn Toán (500 câu · 1.700 tiểu mục: Đúng/Sai 1-2-3-6đ, Chùm ngữ liệu, Ghép hợp 2 cột A-F, Trả lời ngắn) bám sát cấu trúc ĐH Cần Thơ, ĐH Sài Gòn, ĐH Ngân hàng, UFM, ĐH Luật TP.HCM, UEF, HV Ngân hàng. Mở miễn phí Đề số 01.",
      );
      push("price_vnd", 249000);
      push("list_price_vnd", 399000);
      push("advanced_price_vnd", 249000);
      push("duo_price_vnd", 418000);
      push("status", "published");
      push("owner_id", 0);
      push("product_kind", "exam_pack");
      push("package_tier", "exam_pro");
      push("target_segment", "vsat_20");
      push("storefront_shelf", "exam_10_10");
      push("storefront_order", 45);
      push("badge_text", "20 đề V-SAT 150đ · Đề 01 Miễn phí");
      push("default_learning_mode", "exam_only");
      push("school_year", "2026-2027");
      push("created_at", nowMs);
      push("updated_at", nowMs);
      if (cols.includes("title") && cols.includes("grade")) {
        const placeholders = cols.map(() => "?").join(", ");
        prep(db, `INSERT INTO courses (${cols.join(", ")}) VALUES (${placeholders})`).run(...vals);
        const inserted = prep(db, whereSql).get();
        if (inserted?.id) courseId = Number(inserted.id);
      }
    }
  }

  const leCols = tblCols(db, "library_exams");
  const leqCols = tblCols(db, "library_exam_questions");
  const hasCei = hasTbl(db, "course_exam_items");
  const ceiCols = hasCei ? tblCols(db, "course_exam_items") : new Set<string>();

  for (const ex of getVsat20ExamsDataV604()) {
    let examId: number | null = null;
    const found = prep(db, "SELECT id FROM library_exams WHERE title LIKE ? LIMIT 1").get(`${ex.code}:%`);
    if (found?.id) {
      examId = Number(found.id);
      // Đảm bảo đề luôn published + public + inferred_term = 'VSAT'
      const upSets: string[] = [];
      const upVals: unknown[] = [];
      if (leCols.has("status")) { upSets.push("status = ?"); upVals.push("published"); }
      if (leCols.has("visibility")) { upSets.push("visibility = ?"); upVals.push("public"); }
      if (leCols.has("owner_approved")) { upSets.push("owner_approved = ?"); upVals.push(1); }
      if (leCols.has("inferred_grade")) { upSets.push("inferred_grade = ?"); upVals.push("12"); }
      if (leCols.has("inferred_term")) { upSets.push("inferred_term = ?"); upVals.push("VSAT"); }
      if (upSets.length > 0) {
        prep(db, `UPDATE library_exams SET ${upSets.join(", ")} WHERE id = ?`).run(...upVals, examId);
      }
    } else {
      const cols: string[] = [];
      const vals: unknown[] = [];
      const push = (col: string, val: unknown) => {
        if (leCols.has(col)) {
          cols.push(col);
          vals.push(val);
        }
      };
      push("title", ex.title);
      push("exam_type", "Đánh giá đầu vào ĐH (V-SAT)");
      push(
        "lesson_summary_override",
        "25 câu · 90 phút · Thang 150 điểm (9 Đúng/Sai + 6 Chùm ngữ liệu + 5 Ghép hợp A–F + 5 Trả lời ngắn)",
      );
      push("school", ex.school);
      push("province", ex.province);
      push("school_year", "2026-2027");
      push("status", "published");
      push("visibility", "public");
      push("owner_approved", 1);
      push("owner_id", 0);
      push("inferred_grade", "12");
      push("inferred_term", "VSAT");
      push("showcase_pinned", ex.isFree ? 1 : 0);
      push("inferred_difficulty", ex.isFree ? 2.4 : 2.6);
      push("covered_codes_json", JSON.stringify(["12.1", "12.2", "12.3", "12.4", "12.5", "12.6", "11.2"]));
      push("created_at", nowMs - (20 - ex.slot) * 60_000);
      push("updated_at", nowMs - (20 - ex.slot) * 60_000);

      const placeholders = cols.map(() => "?").join(", ");
      prep(db, `INSERT INTO library_exams (${cols.join(", ")}) VALUES (${placeholders})`).run(...vals);
      const inserted = prep(db, "SELECT id FROM library_exams WHERE title = ? ORDER BY id DESC LIMIT 1").get(ex.title);
      if (inserted?.id) {
        examId = Number(inserted.id);
        seededExams += 1;
      }
    }

    if (!examId) continue;
    if (ex.isFree) freeExamId = examId;

    const qCountRow = prep(db, "SELECT COUNT(*) AS c FROM library_exam_questions WHERE exam_id = ?").get(examId);
    const existingQCount = Number(qCountRow?.c ?? 0);
    if (existingQCount < 25) {
      if (existingQCount > 0) {
        prep(db, "DELETE FROM library_exam_questions WHERE exam_id = ?").run(examId);
      }
      for (const q of ex.questions) {
        const qCols: string[] = [];
        const qVals: unknown[] = [];
        const pushQ = (col: string, val: unknown) => {
          if (leqCols.has(col)) {
            qCols.push(col);
            qVals.push(val);
          }
        };
        pushQ("exam_id", examId);
        pushQ("position", q.position);
        pushQ("question_type", q.questionType);
        pushQ("level", q.level);
        pushQ("prompt_tex", q.promptTex);
        pushQ("options_json", JSON.stringify(q.options));
        pushQ("answer_tex", q.answerTex);
        pushQ("explanation_tex", q.explanationTex);
        pushQ("notes", `${ex.code} · Câu ${q.position}/25 (6,0 điểm)`);
        pushQ("section", q.section);
        pushQ("shared_stem_tex", q.sharedStemTex);
        const ph = qCols.map(() => "?").join(", ");
        prep(db, `INSERT INTO library_exam_questions (${qCols.join(", ")}) VALUES (${ph})`).run(...qVals);
        seededQuestions += 1;
      }
    }

    if (courseId && hasCei && ceiCols.has("course_id") && ceiCols.has("library_exam_id")) {
      const existingCei = prep(
        db,
        "SELECT id FROM course_exam_items WHERE course_id = ? AND slot_number = ? LIMIT 1",
      ).get(courseId, ex.slot);
      if (!existingCei?.id) {
        const iCols: string[] = [];
        const iVals: unknown[] = [];
        const pushI = (col: string, val: unknown) => {
          if (ceiCols.has(col)) {
            iCols.push(col);
            iVals.push(val);
          }
        };
        pushI("course_id", courseId);
        pushI("slot_number", ex.slot);
        pushI("variant_role", "original");
        pushI("title_override", ex.title);
        pushI("library_exam_id", examId);
        pushI("duration_minutes", 90);
        pushI("exam_flavor", "vsat");
        pushI("is_free_preview", ex.isFree ? 1 : 0);
        pushI("created_at", nowMs);
        pushI("updated_at", nowMs);
        const ph = iCols.map(() => "?").join(", ");
        prep(db, `INSERT OR IGNORE INTO course_exam_items (${iCols.join(", ")}) VALUES (${ph})`).run(...iVals);
      }
    }
  }

  seededVsatHandles.add(db);
  return { courseId, seededExams, seededQuestions, freeExamId };
}
