import { safeParseJsonV605 } from "./runtimeSafetyV605";
import { readFileSync } from "node:fs";
import type { RawSqliteLikeV603 } from "./v603ExamScoringAndPaywall";

export interface VactSeedQuestionV605 {
  orderIndex: number;
  section: string;
  questionType: "multiple_choice";
  level: string | number;
  topic: string;
  promptTex: string;
  options: string[];
  answerTex: string;
  explanationTex: string;
  sharedStemTex?: string;
}

export interface VactSeedExamV605 {
  code: string;
  orderIndex: number;
  title: string;
  examType: string;
  school: string;
  province: string;
  schoolYear: string;
  durationMinutes: number;
  isFreePreview: boolean;
  questions: VactSeedQuestionV605[];
}

let cachedVact20Data: VactSeedExamV605[] | null = null;
const seededVactCompleteSet = new WeakSet<object>();

function prepV605(sqlite: RawSqliteLikeV603, sqlText: string): any {
  const fn = (sqlite as any).prepare ?? (sqlite as any).query;
  return fn.call(sqlite, sqlText);
}

function hasTblV605(sqlite: RawSqliteLikeV603, tableName: string): boolean {
  try {
    const row = prepV605(
      sqlite,
      "SELECT name FROM sqlite_master WHERE type='table' AND name=? LIMIT 1",
    ).get(tableName);
    return Boolean(row?.name);
  } catch (_e) {
    void _e;
    return false;
  }
}

function tblColsV605(sqlite: RawSqliteLikeV603, tableName: string): Set<string> {
  if (!hasTblV605(sqlite, tableName)) return new Set();
  try {
    const rows = (prepV605(sqlite, `PRAGMA table_info("${tableName}")`).all() as Array<{ name?: string }>) ?? [];
    return new Set(rows.map((r) => String(r?.name ?? "")).filter(Boolean));
  } catch (_e) {
    void _e;
    return new Set();
  }
}

function mapVactLevelToIntV605(lv: string | number): number {
  if (typeof lv === "number" && Number.isFinite(lv)) {
    return Math.min(4, Math.max(1, Math.round(lv)));
  }
  const s = String(lv ?? "").trim().toLowerCase();
  if (s === "1" || s === "nb" || s.includes("recog")) return 1;
  if (s === "2" || s === "th" || s.includes("compre")) return 2;
  if (s === "4" || s === "vdc" || s.includes("high")) return 4;
  if (s === "3" || s === "vd" || s.includes("appl")) return 3;
  return 2;
}

export function getVact20ExamsDataV605(): VactSeedExamV605[] {
  if (!cachedVact20Data) {
    const raw = readFileSync(new URL("./vact20ExamsDataV605.json", import.meta.url), "utf8");
    const parsed: unknown = safeParseJsonV605(raw);
    if (!Array.isArray(parsed)) {
      throw new Error("Invalid vact20ExamsDataV605.json root array");
    }
    cachedVact20Data = parsed as VactSeedExamV605[];
  }
  return cachedVact20Data;
}

export const loadVerifiedVact20ExamsDatasetV605 = getVact20ExamsDataV605;

export function ensureVact20ExamsAndPackSeededDb(
  sqlite: RawSqliteLikeV603 | null | undefined,
  opts?: { force?: boolean },
): { courseId: number; seededExams: number; seededQuestions: number; freeExamId: number | null } {
  if (!sqlite) return { courseId: 0, seededExams: 0, seededQuestions: 0, freeExamId: null };
  const hasCei = hasTblV605(sqlite, "course_exam_items");
  if (!opts?.force && hasCei && seededVactCompleteSet.has(sqlite as unknown as object)) {
    return { courseId: 0, seededExams: 0, seededQuestions: 0, freeExamId: null };
  }

  const leCols = tblColsV605(sqlite, "library_exams");
  const leqCols = tblColsV605(sqlite, "library_exam_questions");
  if (!leCols.has("title") || !leCols.has("exam_type") || !leqCols.has("exam_id") || !leqCols.has("prompt_tex")) {
    return { courseId: 0, seededExams: 0, seededQuestions: 0, freeExamId: null };
  }

  const nowMs = Date.now();
  let vactCourseId = 0;
  const courseCols = tblColsV605(sqlite, "courses");

  if (courseCols.has("title") && courseCols.has("grade")) {
    const whereSql = courseCols.has("target_segment")
      ? `SELECT id FROM courses
         WHERE (LOWER(COALESCE(target_segment, '')) IN ('vact_20', 'dgnl_vact_hsca') OR id = 24 OR LOWER(title) LIKE '%v-act%')
         ORDER BY CASE WHEN id = 24 THEN 0 WHEN LOWER(COALESCE(target_segment, '')) = 'vact_20' THEN 1 ELSE 2 END, id ASC LIMIT 1`
      : `SELECT id FROM courses WHERE id = 24 OR LOWER(title) LIKE '%v-act%' ORDER BY CASE WHEN id = 24 THEN 0 ELSE 1 END, id ASC LIMIT 1`;
    const existingCourse = prepV605(sqlite, whereSql).get() as { id?: number } | undefined;
    if (existingCourse?.id) {
      vactCourseId = Number(existingCourse.id);
    } else {
      const cCols: string[] = [];
      const cVals: unknown[] = [];
      const pushC = (col: string, val: unknown) => {
        if (courseCols.has(col)) {
          cCols.push(col);
          cVals.push(val);
        }
      };
      pushC("title", "Trọn Bộ 20 Đề Thi Đánh Giá Năng Lực ĐHQG TP.HCM (V-ACT 2027)");
      pushC("grade", "12");
      pushC(
        "description",
        "Trọn bộ 20 đề thực chiến Phần Toán học ĐGNL ĐHQG TP.HCM (V-ACT 2027 · 30 câu · 45 phút · thang 300 điểm IRT): Mở miễn phí 100% Đề minh họa VACT-01, khóa Paywall 19 đề VACT-02..20 kèm lời giải chi tiết.",
      );
      pushC("price_vnd", 299000);
      pushC("list_price_vnd", 499000);
      pushC("advanced_price_vnd", 299000);
      pushC("duo_price_vnd", 498000);
      pushC("status", "published");
      pushC("owner_id", 0);
      pushC("product_kind", "exam_pack");
      pushC("package_tier", "exam_pro");
      pushC("target_segment", "vact_20");
      pushC("storefront_shelf", "exam_10_10");
      pushC("storefront_order", 25);
      pushC("badge_text", "20 đề V-ACT 300đ IRT · Đề 01 Miễn phí");
      pushC("default_learning_mode", "exam_only");
      pushC("school_year", "2026-2027");
      pushC("created_at", nowMs);
      pushC("updated_at", nowMs);
      const ph = cCols.map(() => "?").join(", ");
      prepV605(sqlite, `INSERT INTO courses (${cCols.join(", ")}) VALUES (${ph})`).run(...cVals);
      const ins = prepV605(sqlite, whereSql).get() as { id?: number } | undefined;
      if (ins?.id) vactCourseId = Number(ins.id);
    }
  }

  const ceiCols = hasCei ? tblColsV605(sqlite, "course_exam_items") : new Set<string>();
  let seededExams = 0;
  let seededQuestions = 0;
  let freeExamId: number | null = null;

  for (const ex of getVact20ExamsDataV605()) {
    let examId: number | null = null;
    const found = prepV605(
      sqlite,
      "SELECT id FROM library_exams WHERE title LIKE ? OR title LIKE ? ORDER BY id ASC LIMIT 1",
    ).get(`${ex.code}:%`, `%[${ex.code}]%`) as { id?: number } | undefined;

    if (found?.id) {
      examId = Number(found.id);
      const upSets: string[] = [];
      const upVals: unknown[] = [];
      if (leCols.has("status")) { upSets.push("status = ?"); upVals.push("published"); }
      if (leCols.has("visibility")) { upSets.push("visibility = ?"); upVals.push("public"); }
      if (leCols.has("owner_approved")) { upSets.push("owner_approved = ?"); upVals.push(1); }
      if (leCols.has("inferred_grade")) { upSets.push("inferred_grade = ?"); upVals.push("12"); }
      if (leCols.has("inferred_term")) { upSets.push("inferred_term = ?"); upVals.push("VACT"); }
      if (upSets.length > 0) {
        prepV605(sqlite, `UPDATE library_exams SET ${upSets.join(", ")} WHERE id = ?`).run(...upVals, examId);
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
      push("exam_type", "ĐGNL ĐHQG TP.HCM (V-ACT)");
      push(
        "lesson_summary_override",
        "30 câu · 45 phút · Thang 300 điểm IRT (Đánh giá năng lực ĐHQG TP.HCM V-ACT)",
      );
      push("school", ex.school);
      push("province", ex.province);
      push("school_year", ex.schoolYear || "2026-2027");
      push("status", "published");
      push("visibility", "public");
      push("owner_approved", 1);
      push("owner_id", 0);
      push("inferred_grade", "12");
      push("inferred_term", "VACT");
      push("showcase_pinned", ex.isFreePreview ? 1 : 0);
      push("inferred_difficulty", ex.isFreePreview ? 2.3 : 2.6);
      push("covered_codes_json", JSON.stringify(["12.1", "12.2", "12.3", "12.4", "12.5", "12.6", "11.2", "10.3"]));
      push("created_at", nowMs - (20 - ex.orderIndex) * 60_000);
      push("updated_at", nowMs - (20 - ex.orderIndex) * 60_000);
      const ph = cols.map(() => "?").join(", ");
      prepV605(sqlite, `INSERT INTO library_exams (${cols.join(", ")}) VALUES (${ph})`).run(...vals);
      const inserted = prepV605(
        sqlite,
        "SELECT id FROM library_exams WHERE title = ? ORDER BY id DESC LIMIT 1",
      ).get(ex.title) as { id?: number } | undefined;
      if (inserted?.id) {
        examId = Number(inserted.id);
        seededExams += 1;
      }
    }

    if (!examId) continue;
    if (ex.isFreePreview) freeExamId = examId;

    const qCountRow = prepV605(sqlite, "SELECT COUNT(*) AS c FROM library_exam_questions WHERE exam_id = ?").get(examId) as { c?: number } | undefined;
    const existingQCount = Number(qCountRow?.c ?? 0);
    if (existingQCount < ex.questions.length) {
      if (existingQCount > 0) {
        prepV605(sqlite, "DELETE FROM library_exam_questions WHERE exam_id = ?").run(examId);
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
        pushQ("position", q.orderIndex);
        pushQ("question_type", q.questionType);
        pushQ("level", mapVactLevelToIntV605(q.level));
        pushQ("prompt_tex", q.promptTex);
        pushQ("options_json", JSON.stringify(q.options));
        pushQ("answer_tex", q.answerTex);
        pushQ("explanation_tex", q.explanationTex);
        pushQ("notes", `${ex.code} · Câu ${60 + q.orderIndex} (${q.topic})`);
        pushQ("section", q.section || "Phần 2: Toán học (Câu 61–90)");
        pushQ("shared_stem_tex", q.sharedStemTex ?? "");
        const ph = qCols.map(() => "?").join(", ");
        prepV605(sqlite, `INSERT INTO library_exam_questions (${qCols.join(", ")}) VALUES (${ph})`).run(...qVals);
        seededQuestions += 1;
      }
    }

    if (vactCourseId > 0 && hasCei && ceiCols.has("course_id") && ceiCols.has("library_exam_id")) {
      const existingCei = ceiCols.has("slot_number")
        ? (prepV605(
            sqlite,
            "SELECT id FROM course_exam_items WHERE course_id = ? AND (slot_number = ? OR library_exam_id = ?) LIMIT 1",
          ).get(vactCourseId, ex.orderIndex, examId) as { id?: number } | undefined)
        : (prepV605(
            sqlite,
            "SELECT id FROM course_exam_items WHERE course_id = ? AND library_exam_id = ? LIMIT 1",
          ).get(vactCourseId, examId) as { id?: number } | undefined);

      if (!existingCei?.id) {
        const iCols: string[] = [];
        const iVals: unknown[] = [];
        const pushI = (col: string, val: unknown) => {
          if (ceiCols.has(col)) {
            iCols.push(col);
            iVals.push(val);
          }
        };
        pushI("course_id", vactCourseId);
        pushI("slot_number", ex.orderIndex);
        pushI("variant_role", "original");
        pushI("title_override", ex.title);
        pushI("library_exam_id", examId);
        pushI("duration_minutes", ex.durationMinutes || 45);
        pushI("exam_flavor", "vact");
        pushI("is_free_preview", ex.isFreePreview ? 1 : 0);
        pushI("created_at", nowMs);
        pushI("updated_at", nowMs);
        const ph = iCols.map(() => "?").join(", ");
        prepV605(sqlite, `INSERT OR IGNORE INTO course_exam_items (${iCols.join(", ")}) VALUES (${ph})`).run(...iVals);
      } else if (ceiCols.has("is_free_preview")) {
        prepV605(sqlite, "UPDATE course_exam_items SET is_free_preview = ?, library_exam_id = ? WHERE id = ?").run(
          ex.isFreePreview ? 1 : 0,
          examId,
          existingCei.id,
        );
      }
    }
  }

  if (vactCourseId > 0 && hasCei) {
    seededVactCompleteSet.add(sqlite as unknown as object);
  }
  return { courseId: vactCourseId, seededExams, seededQuestions, freeExamId };
}
