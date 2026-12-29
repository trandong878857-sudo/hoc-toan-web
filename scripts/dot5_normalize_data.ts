#!/usr/bin/env bun
// ==============================================================================
// Đợt 5.3 (B6): Script chuẩn hóa dữ liệu SQLite — MẶC ĐỊNH CHẠY `--dry-run` (CHỈ ĐỌC, 0 GHI DB)
// - Mặc định (hoặc truyền `--dry-run`): mở SQLite `{ readonly: true }`, chỉ chạy SELECT báo cáo
//   tác động dạng bảng + JSON ra stdout, tuyệt đối KHÔNG ghi/sửa/tạo bảng trên DB.
// - Chỉ khi truyền ĐỒNG THỜI cả `--apply` VÀ `--confirm-production` mới thực thi chuẩn hóa
//   (tạo bảng sao lưu `backup_dot5_*` trước khi UPDATE, bảo toàn 21/21 triggers).
// - Truyền `--apply` mà thiếu `--confirm-production` -> từ chối chạy (exit code 2).
//
// Ví dụ:
//   bun run scripts/dot5_normalize_data.ts --db /path/to/app.db
//   bun run scripts/dot5_normalize_data.ts --db /path/to/app.db --dry-run
//   bun run scripts/dot5_normalize_data.ts --db /path/to/app.db --apply --confirm-production
// ==============================================================================

import { Database } from "bun:sqlite";
import { resolve } from "node:path";
import {
  auditAndDemoteBrokenTikzQuestionsDb,
  inferChuyenDeChapterKntt,
  normalizeDot5ExamsDb,
  relinkChuyenDeQuestionsDot5Db,
} from "../server/src/policy/dot5DataHygiene";
import { isGarbageExamTitleW4, normalizeCanonicalProvinceW4 } from "../server/src/policy/w4DataHygiene";
import { validateQuestionTikz } from "../server/src/tikzValidator";
import { canonicalExamTypeGroup } from "../server/src/uxExperienceRound2Service";

function resolveDbPath(args: string[]): string {
  const idx = args.indexOf("--db");
  if (idx >= 0 && args[idx + 1]) return resolve(args[idx + 1]!);
  if (process.env.APP_DB_PATH?.trim()) return resolve(process.env.APP_DB_PATH.trim());
  return resolve(process.cwd(), "app.db");
}

function hasTable(sqlite: Database, table: string): boolean {
  const row = sqlite
    .query(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1`)
    .get(table) as { name?: string } | null;
  return Boolean(row?.name);
}

function hasColumn(sqlite: Database, table: string, col: string): boolean {
  if (!hasTable(sqlite, table)) return false;
  const cols = sqlite.query(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return cols.some((c) => c.name === col);
}

export function buildDot5DryRunImpactReport(dbPath: string) {
  const sqlite = new Database(dbPath, { readonly: true });
  try {
    const triggers = (
      sqlite.query(`SELECT name FROM sqlite_master WHERE type = 'trigger' ORDER BY name`).all() as Array<{
        name: string;
      }>
    ).map((r) => r.name);

    const dbRoleRow = hasTable(sqlite, "system_identity")
      ? (sqlite.query(`SELECT db_role FROM system_identity WHERE id = 1 LIMIT 1`).get() as { db_role?: string } | null)
      : null;

    // 1) Ứng viên nối lại Chuyên đề SGK (chỉ SELECT)
    let bankLessonsMissingChapter = 0;
    let questionsMissingLessonId = 0;
    if (hasTable(sqlite, "bank_lessons")) {
      const blRows = sqlite
        .query(`SELECT id, grade, chapter, title FROM bank_lessons`)
        .all() as Array<{ id: number; grade: string; chapter: string; title: string }>;
      for (const r of blRows) {
        if (!String(r.chapter ?? "").trim() && inferChuyenDeChapterKntt(r.grade, r.title)) {
          bankLessonsMissingChapter += 1;
        }
      }
    }
    if (hasTable(sqlite, "bank_questions") && hasColumn(sqlite, "bank_questions", "lesson_id")) {
      questionsMissingLessonId =
        (
          sqlite
            .query(`SELECT COUNT(*) AS c FROM bank_questions WHERE lesson_id IS NULL`)
            .get() as { c: number } | null
        )?.c ?? 0;
    }

    // 2) Ứng viên chuẩn hóa đề thi (TP.HCM, tiêu đề "Sai"/rác, exam_type rỗng/unclassified)
    let examsProvinceVariants = 0;
    let examsGarbageTitle = 0;
    let examsUnclassifiedType = 0;
    const sampleGarbageExamIds: number[] = [];
    if (hasTable(sqlite, "library_exams")) {
      const exRows = sqlite
        .query(`SELECT id, title, province, exam_type FROM library_exams`)
        .all() as Array<{ id: number; title: string; province: string; exam_type: string }>;
      for (const r of exRows) {
        const prov = String(r.province ?? "").trim();
        if (prov && normalizeCanonicalProvinceW4(prov) !== prov) {
          examsProvinceVariants += 1;
        }
        if (isGarbageExamTitleW4(r.title)) {
          examsGarbageTitle += 1;
          if (sampleGarbageExamIds.length < 20) sampleGarbageExamIds.push(r.id);
        }
        if (canonicalExamTypeGroup(r.title, r.exam_type) === "unclassified") {
          examsUnclassifiedType += 1;
        }
      }
    }

    // 3) Ứng viên TikZ lỗi đang nằm trong tập approved/KT2
    let tikzScanned = 0;
    let tikzBrokenPassCandidates = 0;
    const sampleBrokenTikzIds: number[] = [];
    if (hasTable(sqlite, "bank_questions")) {
      const hasAuditCount = hasColumn(sqlite, "bank_questions", "audit_count");
      const qRows = sqlite
        .query(
          `SELECT id, prompt_tex, explanation_tex, status${hasAuditCount ? ", audit_count" : ", 0 AS audit_count"}
             FROM bank_questions
            WHERE prompt_tex LIKE '%tikzpicture%' OR prompt_tex LIKE '%@@TIKZ@@%'
               OR explanation_tex LIKE '%tikzpicture%' OR explanation_tex LIKE '%@@TIKZ@@%'`,
        )
        .all() as Array<{
        id: number;
        prompt_tex: string;
        explanation_tex: string;
        status: string;
        audit_count: number | null;
      }>;
      tikzScanned = qRows.length;
      for (const q of qRows) {
        const res = validateQuestionTikz(q.prompt_tex ?? "", q.explanation_tex ?? "");
        if (!res.ok && (q.status === "approved" || Number(q.audit_count ?? 0) >= 2)) {
          tikzBrokenPassCandidates += 1;
          if (sampleBrokenTikzIds.length < 20) sampleBrokenTikzIds.push(q.id);
        }
      }
    }

    // 4) Trạng thái certainty_level & solution_videos.duration_sec (thông tin phụ trợ)
    let certaintyLegacyCount = 0;
    if (hasTable(sqlite, "bank_questions") && hasColumn(sqlite, "bank_questions", "certainty_level")) {
      certaintyLegacyCount =
        (
          sqlite
            .query(`SELECT COUNT(*) AS c FROM bank_questions WHERE certainty_level IN ('', 'verified_100')`)
            .get() as { c: number } | null
        )?.c ?? 0;
    }

    let solutionVideosNullDuration = 0;
    if (hasTable(sqlite, "solution_videos") && hasColumn(sqlite, "solution_videos", "duration_sec")) {
      solutionVideosNullDuration =
        (
          sqlite
            .query(`SELECT COUNT(*) AS c FROM solution_videos WHERE duration_sec IS NULL`)
            .get() as { c: number } | null
        )?.c ?? 0;
    }

    return {
      mode: "dry-run" as const,
      readOnlyOpened: true,
      mutationsPerformed: 0,
      dbPath,
      dbRole: dbRoleRow?.db_role ?? "unknown",
      executedAtIso: new Date().toISOString(),
      triggersCount: triggers.length,
      impactSummary: {
        bankLessonsMissingChapter,
        questionsMissingLessonId,
        examsProvinceVariants,
        examsGarbageTitle,
        sampleGarbageExamIds,
        examsUnclassifiedType,
        tikzScanned,
        tikzBrokenPassCandidates,
        sampleBrokenTikzIds,
        certaintyLegacyCount,
        solutionVideosNullDuration,
      },
      howToApply:
        "Để thực thi ghi thay đổi (có bảng backup_dot5_*), bắt buộc truyền đồng thời: --apply --confirm-production",
    };
  } finally {
    sqlite.close();
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const dbPath = resolveDbPath(args);
  const hasApply = args.includes("--apply");
  const hasDryRun = args.includes("--dry-run");
  const hasConfirmProduction = args.includes("--confirm-production");

  if (hasApply && !hasConfirmProduction && !hasDryRun) {
    console.error(
      JSON.stringify(
        {
          ok: false,
          code: "CONFIRM_PRODUCTION_REQUIRED",
          error:
            "TỪ CHỐI GHI DB: Cờ --apply chỉ được phép chạy khi đi kèm cờ xác nhận tường minh --confirm-production. Mặc định hãy chạy --dry-run để xem báo cáo tác động trước.",
          dbPath,
        },
        null,
        2,
      ),
    );
    process.exit(2);
  }

  const shouldApply = hasApply && hasConfirmProduction && !hasDryRun;

  if (!shouldApply) {
    const dryReport = buildDot5DryRunImpactReport(dbPath);
    const s = dryReport.impactSummary;
    console.error(
      [
        `=== DOT 5 NORMALIZE DATA — DRY-RUN (READ-ONLY, 0 WRITES) ===`,
        `DB: ${dryReport.dbPath} (role=${dryReport.dbRole}, triggers=${dryReport.triggersCount})`,
        `  - bank_lessons thiếu chapter (Chuyên đề): ${s.bankLessonsMissingChapter}`,
        `  - bank_questions thiếu lesson_id        : ${s.questionsMissingLessonId}`,
        `  - library_exams lệch tên tỉnh TP.HCM    : ${s.examsProvinceVariants}`,
        `  - library_exams tiêu đề rác ("Sai"...)  : ${s.examsGarbageTitle}`,
        `  - library_exams chưa phân loại exam_type: ${s.examsUnclassifiedType}`,
        `  - TikZ lỗi đang ở approved/KT2          : ${s.tikzBrokenPassCandidates} / ${s.tikzScanned}`,
        `  - bank_questions certainty_level cũ     : ${s.certaintyLegacyCount}`,
        `  - solution_videos duration_sec IS NULL  : ${s.solutionVideosNullDuration}`,
        `=============================================================`,
      ].join("\n"),
    );
    console.log(JSON.stringify(dryReport, null, 2));
    process.exit(0);
  }

  const sqlite = new Database(dbPath);
  sqlite.exec("PRAGMA busy_timeout = 5000;");

  const triggersBefore = (
    sqlite.query(`SELECT name FROM sqlite_master WHERE type = 'trigger' ORDER BY name`).all() as Array<{
      name: string;
    }>
  ).map((r) => r.name);

  const relinkReport = relinkChuyenDeQuestionsDot5Db(sqlite);
  const examReport = normalizeDot5ExamsDb(sqlite);
  const tikzReport = auditAndDemoteBrokenTikzQuestionsDb(sqlite);

  const triggersAfter = (
    sqlite.query(`SELECT name FROM sqlite_master WHERE type = 'trigger' ORDER BY name`).all() as Array<{
      name: string;
    }>
  ).map((r) => r.name);

  const fkViolations = sqlite.query(`PRAGMA foreign_key_check`).all();

  sqlite.close();

  console.log(
    JSON.stringify(
      {
        mode: "apply",
        dbPath,
        executedAtIso: new Date().toISOString(),
        triggersBeforeCount: triggersBefore.length,
        triggersAfterCount: triggersAfter.length,
        triggersPreserved:
          triggersBefore.length === triggersAfter.length &&
          triggersBefore.every((t, i) => t === triggersAfter[i]),
        foreignKeyViolations: fkViolations.length,
        relinkReport,
        examReport,
        tikzReport,
      },
      null,
      2,
    ),
  );
}
