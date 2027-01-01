// Phân hệ V5.4.0 — Kiến trúc Lớp Học Thống Nhất & Phiếu Thi 2 Mặt Chuẩn Bộ GD&ĐT (Công văn 1239, 1257/BGDĐT-QLCL & 7991/BGDĐT-GDTrH):
//   1. Sinh Phiếu Trả Lời 2 Mặt Chuẩn Bộ GD&ĐT khổ A4:
//      - Mặt trước: Trắc nghiệm chuẩn Bộ (Mục 1..8, SBD 8 số, Mã đề 4 số, 4 góc định vị đen + vạch hàng,
//        ô tròn đỏ hồng chuẩn Bộ cho Phần I 40 câu ABCD, Phần II 8 câu Đúng/Sai, Phần III 6 câu -, , 0..9 + QR khóa mặc định).
//      - Mặt sau: Phần Tự Luận chuẩn kiểm tra định kỳ (khung điểm TN + TL + Tổng, 4 góc định vị Vision AI, dòng kẻ chấm & hướng dẫn tô).
//   2. Chốt chặn Bảo mật Mã QR 3 Tầng (Mặc định LOCKED khi xuất đề, cắt sạch đáp án trên RAM Server, nút Khóa lại tức thì 0,1s).
//   3. Chấm bài chuẩn thang Bộ GD&ĐT (Phần II lũy tiến 0,1 - 0,25 - 0,5 - 1,0đ; Phần III quy chuẩn -1,5 == -1.5) & Balo Đề Đã Quét 2 tầng.
//   4. Bảng Hậu Kiểm Giáo Viên 4 Nấc + Bản đồ nhiệt quy đổi câu gốc từ nhiều mã đề trộn + Xuất Sổ Điểm Microsoft Excel (.xlsx) thật.
//   5. Phễu Tự Bổ Sung Câu Hỏi Hàng Năm: Két Niêm Phong 01/07 cho Giáo viên đổi lượt miễn phí & Radar Gom Câu Hỏi Lạ Hot Nhất từ Học sinh.

import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { zipDocx } from "./docxMathtypeConvert";
import { renderQrCodeSvg } from "./qrPngGenerator";
import {
  createTeacherExamQrSheetV53,
  getTeacherExamQrSheetPublicV53,
  TEACHER_PRO_ANNUAL_PLAN_V53,
  type ExamQrQuestionItemV53,
} from "./v53UnifiedGrowthAndCompliance";
import {
  buildPublicQuestionSeoSlugV52,
  stripTexToPlainVietnameseV52,
  type RawSqliteV52,
} from "./v52VideoSeoGrowthEngine";

const v54EnsuredDbs = new WeakSet<object>();

export type QrLockModeV54 = "LOCKED" | "SCHEDULED" | "OPEN" | "SUBMIT_TO_REVEAL";
export type TeacherVaultModeV54 = "PRIVATE_VAULT" | "EMBARGO_NEXT_SEASON";

export interface MinistryQuestionSpecV54 extends ExamQrQuestionItemV53 {
  part?: "I" | "II" | "III" | "IV";
  rootQuestionIndex?: number;
  subAnswers?: { a: "D" | "S"; b: "D" | "S"; c: "D" | "S"; d: "D" | "S" };
  points?: number;
  rubricSteps?: string[];
}

export interface StudentSubmittedAnswersV54 {
  part1?: Record<string, string>; // "1" -> "A"
  part2?: Record<string, { a?: string; b?: string; c?: string; d?: string } | string>; // "1" -> {a:"D",b:"S",c:"D",d:"D"} or "DSDD"
  part3?: Record<string, string>; // "1" -> "-1,5"
  essayNote?: string;
  essayImageAttached?: boolean;
  essayPreliminaryScore?: number;
}

function tableExists(sqlite: RawSqliteV52, name: string): boolean {
  try {
    return Boolean(
      sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1")
        .get(name),
    );
  } catch {
    return false;
  }
}

function makeToken(prefix: string, bytes = 8): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const raw = randomBytes(bytes);
  let out = prefix;
  for (let i = 0; i < raw.length; i++) {
    const b = raw[i] ?? 0;
    out += alphabet[b % alphabet.length];
  }
  return out;
}

function xmlEscape(raw: string): string {
  return String(raw)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function htmlEscape(raw: string): string {
  return xmlEscape(raw);
}

export function ensureV54ClassroomSchema(sqlite: RawSqliteV52): void {
  if (v54EnsuredDbs.has(sqlite as object)) return;
  try {
    sqlite.exec(`
      CREATE TABLE IF NOT EXISTS classroom_qr_controls_v54 (
        code TEXT PRIMARY KEY NOT NULL,
        owner_teacher_id TEXT NOT NULL DEFAULT 'teacher_default',
        teacher_manage_token TEXT NOT NULL,
        subject_code TEXT NOT NULL DEFAULT 'TOAN',
        lock_mode TEXT NOT NULL DEFAULT 'LOCKED',
        unlock_at_ms INTEGER NOT NULL DEFAULT 0,
        teacher_is_pro INTEGER NOT NULL DEFAULT 0,
        version_map_json TEXT NOT NULL DEFAULT '{}',
        items_v54_json TEXT NOT NULL DEFAULT '[]',
        updated_at_ms INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS classroom_qr_unique_scans_v54 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL,
        device_session_id TEXT NOT NULL,
        student_name TEXT NOT NULL DEFAULT '',
        first_scanned_at_ms INTEGER NOT NULL,
        last_scanned_at_ms INTEGER NOT NULL,
        UNIQUE(code, device_session_id)
      );

      CREATE TABLE IF NOT EXISTS classroom_qr_submissions_v54 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        receipt_code TEXT UNIQUE NOT NULL,
        code TEXT NOT NULL,
        student_name TEXT NOT NULL,
        class_name TEXT NOT NULL DEFAULT '',
        sbd_8 TEXT NOT NULL DEFAULT '',
        exam_version_4 TEXT NOT NULL DEFAULT '0101',
        device_session_id TEXT NOT NULL,
        student_account_key TEXT NOT NULL DEFAULT '',
        answers_json TEXT NOT NULL,
        part1_score REAL NOT NULL DEFAULT 0,
        part2_score REAL NOT NULL DEFAULT 0,
        part3_score REAL NOT NULL DEFAULT 0,
        essay_score REAL NOT NULL DEFAULT 0,
        total_score REAL NOT NULL DEFAULT 0,
        wrong_root_indices_json TEXT NOT NULL DEFAULT '[]',
        elapsed_sec INTEGER NOT NULL DEFAULT 0,
        fast_submit_flag INTEGER NOT NULL DEFAULT 0,
        shared_device_flag INTEGER NOT NULL DEFAULT 0,
        watched_videos_json TEXT NOT NULL DEFAULT '[]',
        practiced_twin_count INTEGER NOT NULL DEFAULT 0,
        submitted_at_ms INTEGER NOT NULL,
        updated_at_ms INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS student_sheet_backpack_v54 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL,
        device_session_id TEXT NOT NULL,
        student_account_key TEXT NOT NULL DEFAULT '',
        student_name TEXT NOT NULL DEFAULT '',
        class_name TEXT NOT NULL DEFAULT '',
        exam_version_4 TEXT NOT NULL DEFAULT '0101',
        is_permanent INTEGER NOT NULL DEFAULT 0,
        bonus_video_credits INTEGER NOT NULL DEFAULT 0,
        saved_at_ms INTEGER NOT NULL,
        expires_at_ms INTEGER NOT NULL,
        UNIQUE(code, device_session_id)
      );

      CREATE TABLE IF NOT EXISTS teacher_embargo_vault_v54 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        vault_code TEXT UNIQUE NOT NULL,
        owner_teacher_id TEXT NOT NULL,
        vault_mode TEXT NOT NULL DEFAULT 'EMBARGO_NEXT_SEASON',
        subject_code TEXT NOT NULL DEFAULT 'TOAN',
        grade_label TEXT NOT NULL DEFAULT 'Lớp 12',
        exam_title TEXT NOT NULL,
        embargo_until_iso TEXT NOT NULL,
        total_submitted_count INTEGER NOT NULL DEFAULT 0,
        unique_new_count INTEGER NOT NULL DEFAULT 0,
        duplicate_skipped_count INTEGER NOT NULL DEFAULT 0,
        rewarded_credits INTEGER NOT NULL DEFAULT 0,
        questions_json TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS teacher_embargo_fingerprints_v54 (
        fingerprint TEXT PRIMARY KEY NOT NULL,
        vault_code TEXT NOT NULL,
        embargo_until_iso TEXT NOT NULL,
        prompt_preview TEXT NOT NULL,
        answer_text TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS student_question_demand_radar_v54 (
        fingerprint TEXT PRIMARY KEY NOT NULL,
        subject_code TEXT NOT NULL DEFAULT 'TOAN',
        grade_label TEXT NOT NULL DEFAULT 'Lớp 12',
        sample_prompt TEXT NOT NULL,
        best_similarity REAL NOT NULL DEFAULT 0,
        demand_count INTEGER NOT NULL DEFAULT 1,
        distinct_devices_json TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'PENDING_CURATION',
        first_asked_at_ms INTEGER NOT NULL,
        last_asked_at_ms INTEGER NOT NULL
      );
    `);
    v54EnsuredDbs.add(sqlite as object);
  } catch {
    // read-only test guard
  }
}

// ============================================================================
// 1. CHUẨN HÓA ĐÁP ÁN & CHẤM ĐIỂM CHUẨN BỘ GD&ĐT 2026 (PHẦN I, II LŨY TIẾN, III, IV)
// ============================================================================
export function normalizeShortAnswerMinistryV54(raw: string): string {
  let s = String(raw ?? "")
    .trim()
    .replace(/\s+/g, "")
    .replace(/−/g, "-")
    .replace(/\./g, ",");
  if (!s) return "";
  if (s.startsWith(",")) s = `0${s}`;
  if (s.startsWith("-,")) s = `-0,${s.slice(2)}`;
  if (s.includes(",")) {
    s = s.replace(/,0+$/, "").replace(/(,\d*?[1-9])0+$/, "$1");
  }
  if (/^-?0+$/.test(s)) return "0";
  return s.slice(0, 4);
}

export function scorePart2ProgressiveMinistryV54(correctSubCount: number): number {
  if (correctSubCount >= 4) return 1.0;
  if (correctSubCount === 3) return 0.5;
  if (correctSubCount === 2) return 0.25;
  if (correctSubCount === 1) return 0.1;
  return 0;
}

function parsePart2StringOrObj(
  val: { a?: string; b?: string; c?: string; d?: string } | string | undefined,
): { a: string; b: string; c: string; d: string } {
  const norm = (ch: string | undefined): string => {
    const u = String(ch ?? "").trim().toUpperCase();
    if (u === "Đ" || u === "D" || u === "T" || u === "1" || u === "TRUE") return "D";
    if (u === "S" || u === "F" || u === "0" || u === "FALSE") return "S";
    return "";
  };
  if (typeof val === "string") {
    const cleaned = val.trim().toUpperCase().replace(/[^ĐDSTF01]/g, "");
    return {
      a: norm(cleaned[0]),
      b: norm(cleaned[1]),
      c: norm(cleaned[2]),
      d: norm(cleaned[3]),
    };
  }
  return {
    a: norm(val?.a),
    b: norm(val?.b),
    c: norm(val?.c),
    d: norm(val?.d),
  };
}

// ============================================================================
// 2. CHỐT CHẶN BẢO MẬT MÃ QR 3 TẦNG (DEFAULT = LOCKED, SERVER-SIDE STRIPPING)
// ============================================================================
export function isClassroomSheetUnlockedV54(
  lockMode: QrLockModeV54,
  unlockAtMs: number,
  nowMs = Date.now(),
): boolean {
  if (lockMode === "LOCKED" || lockMode === "SUBMIT_TO_REVEAL") return false;
  if (lockMode === "OPEN") return true;
  if (unlockAtMs <= 0) return false;
  return nowMs >= unlockAtMs;
}

export function createClassroomQrSheetV54(
  sqlite: RawSqliteV52,
  input: {
    examTitle?: string;
    versionCode?: string;
    gradeLabel?: string;
    schoolName?: string;
    teacherName?: string;
    ownerTeacherId?: string;
    subjectCode?: string;
    teacherIsPro?: boolean;
    lockMode?: QrLockModeV54;
    unlockAtMs?: number;
    unlockAfterMinutes?: number;
    items?: MinistryQuestionSpecV54[];
    versionPermutations?: Record<string, number[]>; // e.g. { "0102": [2,1,3,...] } mapping version question idx -> rootQuestionIndex
    origin?: string;
  },
) {
  ensureV54ClassroomSchema(sqlite);
  const now = Date.now();
  // TẦNG 1: MẶC ĐỊNH KHÓA CỨNG (Default = LOCKED) khi Giáo viên không chỉ định hẹn giờ mở!
  const hasExplicitTimer =
    (typeof input.unlockAtMs === "number" && Number.isFinite(input.unlockAtMs) && input.unlockAtMs > 0) ||
    (typeof input.unlockAfterMinutes === "number" && Number.isFinite(input.unlockAfterMinutes) && input.unlockAfterMinutes > 0);

  const lockMode: QrLockModeV54 = input.lockMode
    ? input.lockMode
    : hasExplicitTimer
      ? "SCHEDULED"
      : "LOCKED";

  const effectiveUnlockAtMs =
    lockMode === "OPEN"
      ? now
      : lockMode === "SCHEDULED"
        ? typeof input.unlockAtMs === "number" && input.unlockAtMs > 0
          ? Math.round(input.unlockAtMs)
          : now + Math.round(Number(input.unlockAfterMinutes ?? 90)) * 60_000
        : now + 365 * 24 * 3600_000; // Khóa cứng trên cả bảng V5.3 cũ để tương thích ngược tuyệt đối

  const baseSheet = createTeacherExamQrSheetV53(sqlite, {
    examTitle: input.examTitle,
    versionCode: input.versionCode ? String(input.versionCode).padStart(4, "0").slice(0, 4) : "0101",
    gradeLabel: input.gradeLabel,
    schoolName: input.schoolName,
    teacherName: input.teacherName,
    unlockAtMs: effectiveUnlockAtMs,
    items: input.items,
    origin: input.origin,
  });

  // Hydrate full items from V5.3 table if default bank questions were resolved
  const v53Row = sqlite
    .prepare("SELECT items_json FROM teacher_exam_qr_sheets_v53 WHERE code = ? LIMIT 1")
    .get(baseSheet.code) as any;
  let storedItems: MinistryQuestionSpecV54[] = [];
  try {
    storedItems =
      Array.isArray(input.items) && input.items.length > 0
        ? input.items
        : JSON.parse(String(v53Row?.items_json || "[]"));
  } catch {
    storedItems = [];
  }

  const normalizedItems: MinistryQuestionSpecV54[] = storedItems.map((it, idx) => {
    const qType = String(it.questionType || "multiple_choice");
    const inferredPart: "I" | "II" | "III" | "IV" =
      it.part ??
      (qType.includes("true_false")
        ? "II"
        : qType.includes("short")
          ? "III"
          : qType.includes("essay")
            ? "IV"
            : "I");
    return {
      ...it,
      index: it.index || idx + 1,
      part: inferredPart,
      rootQuestionIndex: it.rootQuestionIndex ?? (it.index || idx + 1),
    };
  });

  const teacherManageToken = makeToken("TMT_", 12);
  const ownerTeacherId = (input.ownerTeacherId || "teacher_default").trim().slice(0, 80);
  const subjectCode = (input.subjectCode || "TOAN").trim().toUpperCase().slice(0, 24);

  sqlite
    .prepare(
      `INSERT OR REPLACE INTO classroom_qr_controls_v54
       (code, owner_teacher_id, teacher_manage_token, subject_code, lock_mode, unlock_at_ms, teacher_is_pro, version_map_json, items_v54_json, updated_at_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      baseSheet.code,
      ownerTeacherId,
      teacherManageToken,
      subjectCode,
      lockMode,
      lockMode === "SCHEDULED" ? effectiveUnlockAtMs : 0,
      input.teacherIsPro ? 1 : 0,
      JSON.stringify(input.versionPermutations ?? {}),
      JSON.stringify(normalizedItems),
      now,
    );

  return {
    ...baseSheet,
    lockMode,
    unlocked: lockMode === "OPEN",
    subjectCode,
    ownerTeacherId,
    teacherManageToken,
    ministrySheetUrl: `/api/v54/ministry-sheet/${baseSheet.code}`,
    excelExportUrl: `/api/v54/exam-qr/${baseSheet.code}/export.xlsx`,
  };
}

export function setClassroomQrLockModeV54(
  sqlite: RawSqliteV52,
  codeRaw: string,
  input: {
    teacherManageToken: string;
    lockMode: QrLockModeV54;
    unlockAtMs?: number;
  },
  nowMs = Date.now(),
) {
  ensureV54ClassroomSchema(sqlite);
  const code = String(codeRaw ?? "").trim().toUpperCase();
  const ctrl = sqlite
    .prepare("SELECT * FROM classroom_qr_controls_v54 WHERE UPPER(code) = ? LIMIT 1")
    .get(code) as any;
  if (!ctrl) return { ok: false as const, status: 404, error: "Không tìm thấy phiếu QR." };
  if (!input.teacherManageToken || String(ctrl.teacher_manage_token) !== String(input.teacherManageToken)) {
    return { ok: false as const, status: 403, error: "Mã quản trị Giáo viên không hợp lệ." };
  }

  const nextMode = input.lockMode;
  const nextUnlockMs =
    nextMode === "SCHEDULED"
      ? Math.max(nowMs + 1000, Math.round(Number(input.unlockAtMs ?? nowMs + 90 * 60_000)))
      : 0;
  const compatV53UnlockMs =
    nextMode === "OPEN" ? nowMs - 1000 : nextMode === "SCHEDULED" ? nextUnlockMs : nowMs + 365 * 24 * 3600_000;

  sqlite
    .prepare("UPDATE classroom_qr_controls_v54 SET lock_mode = ?, unlock_at_ms = ?, updated_at_ms = ? WHERE code = ?")
    .run(nextMode, nextUnlockMs, nowMs, ctrl.code);
  sqlite
    .prepare("UPDATE teacher_exam_qr_sheets_v53 SET unlock_at_ms = ? WHERE code = ?")
    .run(compatV53UnlockMs, ctrl.code);

  return {
    ok: true as const,
    code: String(ctrl.code),
    lockMode: nextMode,
    unlockAtMs: nextUnlockMs,
    unlocked: isClassroomSheetUnlockedV54(nextMode, nextUnlockMs, nowMs),
  };
}

export function getClassroomQrPublicStateV54(
  sqlite: RawSqliteV52,
  codeRaw: string,
  opts: { deviceSessionId?: string; studentName?: string; nowMs?: number } = {},
) {
  ensureV54ClassroomSchema(sqlite);
  const nowMs = opts.nowMs ?? Date.now();
  const base = getTeacherExamQrSheetPublicV53(sqlite, codeRaw, nowMs);
  if (!base) return null;

  const ctrl = sqlite
    .prepare("SELECT * FROM classroom_qr_controls_v54 WHERE UPPER(code) = ? LIMIT 1")
    .get(base.code.toUpperCase()) as any;

  const lockMode: QrLockModeV54 = ctrl ? (String(ctrl.lock_mode) as QrLockModeV54) : base.unlocked ? "OPEN" : "SCHEDULED";
  const unlockAtMs = ctrl ? Number(ctrl.unlock_at_ms || 0) : base.unlockAtMs;
  const unlocked = ctrl ? isClassroomSheetUnlockedV54(lockMode, unlockAtMs, nowMs) : base.unlocked;
  const remainingSec =
    unlocked || lockMode === "LOCKED" ? 0 : Math.max(1, Math.ceil((unlockAtMs - nowMs) / 1000));

  const deviceId = String(opts.deviceSessionId ?? "").trim().slice(0, 80);
  if (deviceId) {
    try {
      sqlite
        .prepare(
          `INSERT INTO classroom_qr_unique_scans_v54 (code, device_session_id, student_name, first_scanned_at_ms, last_scanned_at_ms)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(code, device_session_id) DO UPDATE SET
             last_scanned_at_ms = excluded.last_scanned_at_ms,
             student_name = CASE WHEN excluded.student_name != '' THEN excluded.student_name ELSE classroom_qr_unique_scans_v54.student_name END`,
        )
        .run(base.code, deviceId, String(opts.studentName ?? "").trim().slice(0, 80), nowMs, nowMs);

      // Tầng 1 Giữ chân: Tự động ghim tạm 30 ngày vào bộ nhớ thiết bị ngay khi quét
      sqlite
        .prepare(
          `INSERT INTO student_sheet_backpack_v54
           (code, device_session_id, student_name, exam_version_4, is_permanent, saved_at_ms, expires_at_ms)
           VALUES (?, ?, ?, ?, 0, ?, ?)
           ON CONFLICT(code, device_session_id) DO UPDATE SET expires_at_ms = MAX(student_sheet_backpack_v54.expires_at_ms, excluded.expires_at_ms)`,
        )
        .run(
          base.code,
          deviceId,
          String(opts.studentName ?? "").trim().slice(0, 80),
          String(base.versionCode).padStart(4, "0").slice(0, 4),
          nowMs,
          nowMs + 30 * 24 * 3600_000,
        );
    } catch {
      // ignore read-only
    }
  }

  let fullItems: MinistryQuestionSpecV54[] = [];
  try {
    if (ctrl && ctrl.items_v54_json) {
      fullItems = JSON.parse(String(ctrl.items_v54_json));
    } else {
      const rawRow = sqlite
        .prepare("SELECT items_json FROM teacher_exam_qr_sheets_v53 WHERE code = ? LIMIT 1")
        .get(base.code) as any;
      fullItems = JSON.parse(String(rawRow?.items_json || "[]"));
    }
  } catch {
    fullItems = [];
  }

  const subRow = deviceId
    ? (sqlite
        .prepare(
          "SELECT * FROM classroom_qr_submissions_v54 WHERE code = ? AND device_session_id = ? ORDER BY id DESC LIMIT 1",
        )
        .get(base.code, deviceId) as any)
    : null;

  // Chức năng bổ sung SUBMIT_TO_REVEAL: Chưa nộp thì ẩn đáp án để học sinh làm/quét nộp trên Web;
  // vừa nộp xong là mở ngay điểm số + đáp án chuẩn + Video chữa bài cho chính học sinh đó!
  const unlockedForViewer = unlocked || (lockMode === "SUBMIT_TO_REVEAL" && Boolean(subRow));

  // TẦNG 2: CẮT ĐỨT DỮ LIỆU ĐÁP ÁN & LINK VIDEO TRÊN RAM SERVER KHI CHƯA MỞ KHÓA!
  const safeItems = unlockedForViewer
    ? fullItems.map((it, idx) => ({
        index: it.index || idx + 1,
        part: it.part || "I",
        questionType: it.questionType,
        lesson: it.lesson,
        promptPreview: it.promptPreview,
        answerText: it.answerText,
        subAnswers: it.subAnswers,
        freeVideoUnlocked: idx < 2,
        seoPath: idx < 2 ? it.seoPath : undefined,
        videoTitle: it.videoTitle,
        videoStreamUrl: idx < 2 ? it.videoStreamUrl : undefined,
        lockedByFreemiumCap: idx >= 2,
      }))
    : fullItems.map((it, idx) => ({
        index: it.index || idx + 1,
        part: it.part || "I",
        questionType: it.questionType,
        lesson: it.lesson,
        promptPreview: it.promptPreview,
        answerText: null,
        subAnswers: null,
        freeVideoUnlocked: false,
        seoPath: undefined,
        videoTitle: undefined,
        videoStreamUrl: undefined,
        lockedByFreemiumCap: false,
      }));

  // Nếu thiết bị này đã nộp bài, trả trạng thái biên nhận (mở điểm ngay nếu OPEN hoặc SUBMIT_TO_REVEAL, ẩn điểm nếu LOCKED/SCHEDULED chưa tới giờ!)
  let existingSubmission: any = null;
  if (subRow) {
    let parsedAns: any = {};
    try {
      parsedAns = JSON.parse(String(subRow.answers_json || "{}"));
    } catch {
      parsedAns = {};
    }
    existingSubmission = unlockedForViewer
      ? {
          receiptCode: String(subRow.receipt_code),
          studentName: String(subRow.student_name),
          className: String(subRow.class_name),
          sbd8: String(subRow.sbd_8),
          examVersion4: String(subRow.exam_version_4),
          submittedAtMs: Number(subRow.submitted_at_ms),
          scoreVisible: true,
          part1Score: Number(subRow.part1_score),
          part2Score: Number(subRow.part2_score),
          part3Score: Number(subRow.part3_score),
          essayScore: Number(subRow.essay_score),
          totalScore: Number(subRow.total_score),
          studentAnswers: parsedAns,
          wrongRootIndices: JSON.parse(String(subRow.wrong_root_indices_json || "[]")),
        }
      : {
          receiptCode: String(subRow.receipt_code),
          studentName: String(subRow.student_name),
          className: String(subRow.class_name),
          sbd8: String(subRow.sbd_8),
          examVersion4: String(subRow.exam_version_4),
          submittedAtMs: Number(subRow.submitted_at_ms),
          scoreVisible: false,
          totalScore: null,
          wrongRootIndices: [],
        };
  }

  return {
    ok: true as const,
    code: base.code,
    examTitle: base.examTitle,
    versionCode: String(base.versionCode).padStart(4, "0").slice(0, 4),
    gradeLabel: base.gradeLabel,
    schoolName: base.schoolName,
    teacherName: base.teacherName,
    subjectCode: ctrl ? String(ctrl.subject_code) : "TOAN",
    lockMode,
    unlockAtMs,
    unlocked: unlockedForViewer,
    globalUnlocked: unlocked,
    allowWebScanAndSubmit: true,
    remainingSec: lockMode === "SUBMIT_TO_REVEAL" ? 0 : remainingSec,
    scansCount: base.scansCount,
    items: safeItems,
    mySubmission: existingSubmission,
    ministrySheetUrl: `/api/v54/ministry-sheet/${base.code}`,
  };
}

// ============================================================================
// 3. HỌC SINH NỘP BÀI & BALO ĐỀ ĐÃ QUÉT 2 TẦNG (30 NGÀY & LƯU VĨNH VIỄN)
// ============================================================================
export function submitClassroomQrAnswersV54(
  sqlite: RawSqliteV52,
  codeRaw: string,
  input: {
    studentName: string;
    className?: string;
    sbd8?: string;
    examVersion4?: string;
    deviceSessionId: string;
    studentAccountKey?: string;
    answers: StudentSubmittedAnswersV54;
    elapsedSec?: number;
    nowMs?: number;
  },
) {
  ensureV54ClassroomSchema(sqlite);
  const nowMs = input.nowMs ?? Date.now();
  const code = String(codeRaw ?? "").trim().toUpperCase();
  const v53Row = sqlite
    .prepare("SELECT * FROM teacher_exam_qr_sheets_v53 WHERE UPPER(code) = ? LIMIT 1")
    .get(code) as any;
  if (!v53Row) return { ok: false as const, status: 404, error: "Mã QR đề thi không tồn tại." };

  const ctrl = sqlite
    .prepare("SELECT * FROM classroom_qr_controls_v54 WHERE UPPER(code) = ? LIMIT 1")
    .get(code) as any;

  let items: MinistryQuestionSpecV54[] = [];
  let versionMap: Record<string, number[]> = {};
  try {
    items = ctrl?.items_v54_json ? JSON.parse(String(ctrl.items_v54_json)) : JSON.parse(String(v53Row.items_json || "[]"));
    versionMap = ctrl?.version_map_json ? JSON.parse(String(ctrl.version_map_json)) : {};
  } catch {
    items = [];
  }

  const studentName = String(input.studentName ?? "").trim().slice(0, 80);
  if (!studentName) {
    return { ok: false as const, status: 400, error: "Em vui lòng nhập Họ và tên để nộp bài cho thầy cô." };
  }
  const className = String(input.className ?? "").trim().slice(0, 32);
  const sbd8 = String(input.sbd8 ?? "").replace(/\D/g, "").padStart(8, "0").slice(0, 8);
  const examVersion4 = String(input.examVersion4 || v53Row.version_code || "0101")
    .replace(/\D/g, "")
    .padStart(4, "0")
    .slice(0, 4);
  const deviceSessionId = String(input.deviceSessionId || makeToken("DEV_", 6)).trim().slice(0, 80);
  const studentAccountKey = String(input.studentAccountKey ?? "").trim().slice(0, 80);
  const subjectCode = ctrl ? String(ctrl.subject_code) : "TOAN";

  // Bảng ánh xạ từ vị trí câu trên mã đề trộn -> câu gốc
  const perm = versionMap[examVersion4];
  const byRoot = new Map<number, MinistryQuestionSpecV54>();
  items.forEach((it, i) => {
    const rIdx = it.rootQuestionIndex ?? it.index ?? i + 1;
    byRoot.set(rIdx, it);
  });

  let part1Score = 0;
  let part2Score = 0;
  let part3Score = 0;
  const wrongRootIndices: number[] = [];
  let answeredCount = 0;

  let p1Counter = 0;
  let p2Counter = 0;
  let p3Counter = 0;

  items.forEach((rawItem, idx) => {
    const rootIdx = Array.isArray(perm) && perm[idx] ? perm[idx]! : (rawItem.rootQuestionIndex ?? rawItem.index ?? idx + 1);
    const targetItem = byRoot.get(rootIdx) ?? rawItem;
    const part = targetItem.part ?? "I";

    if (part === "I") {
      p1Counter += 1;
      const picked = String(input.answers.part1?.[String(p1Counter)] ?? input.answers.part1?.[String(idx + 1)] ?? "")
        .trim()
        .toUpperCase();
      if (picked) answeredCount += 1;
      const truth = String(targetItem.answerText ?? "A").trim().toUpperCase();
      if (picked && picked === truth) {
        part1Score += targetItem.points ?? 0.25;
      } else {
        wrongRootIndices.push(rootIdx);
      }
    } else if (part === "II") {
      p2Counter += 1;
      const rawAns = input.answers.part2?.[String(p2Counter)] ?? input.answers.part2?.[String(idx + 1)];
      const studentSub = parsePart2StringOrObj(rawAns);
      if (studentSub.a || studentSub.b || studentSub.c || studentSub.d) answeredCount += 1;
      const truthSub = targetItem.subAnswers
        ? parsePart2StringOrObj(targetItem.subAnswers)
        : parsePart2StringOrObj(targetItem.answerText);
      let subOk = 0;
      if (studentSub.a && studentSub.a === truthSub.a) subOk += 1;
      if (studentSub.b && studentSub.b === truthSub.b) subOk += 1;
      if (studentSub.c && studentSub.c === truthSub.c) subOk += 1;
      if (studentSub.d && studentSub.d === truthSub.d) subOk += 1;
      part2Score += scorePart2ProgressiveMinistryV54(subOk);
      if (subOk < 4) wrongRootIndices.push(rootIdx);
    } else if (part === "III") {
      p3Counter += 1;
      const rawShort = String(input.answers.part3?.[String(p3Counter)] ?? input.answers.part3?.[String(idx + 1)] ?? "");
      const normPicked = normalizeShortAnswerMinistryV54(rawShort);
      if (normPicked) answeredCount += 1;
      const normTruth = normalizeShortAnswerMinistryV54(String(targetItem.answerText ?? ""));
      const perItemPts = targetItem.points ?? (subjectCode === "TOAN" ? 0.5 : 0.25);
      if (normPicked && normPicked === normTruth) {
        part3Score += perItemPts;
      } else {
        wrongRootIndices.push(rootIdx);
      }
    }
  });

  const essayScore =
    typeof input.answers.essayPreliminaryScore === "number" && Number.isFinite(input.answers.essayPreliminaryScore)
      ? Math.max(0, Math.min(10, Number(input.answers.essayPreliminaryScore)))
      : 0;
  const totalScore = Math.round((part1Score + part2Score + part3Score + essayScore) * 100) / 100;
  const elapsedSec = Math.max(0, Math.round(Number(input.elapsedSec ?? 0)));
  const fastSubmitFlag = elapsedSec > 0 && elapsedSec < 45 && answeredCount >= 3 ? 1 : 0;

  // Kiểm tra 1 thiết bị nộp hộ cho nhiều tên học sinh khác nhau
  const otherNamesRow = sqlite
    .prepare(
      "SELECT COUNT(DISTINCT LOWER(student_name)) AS cnt FROM classroom_qr_submissions_v54 WHERE code = ? AND device_session_id = ? AND LOWER(student_name) != LOWER(?)",
    )
    .get(v53Row.code, deviceSessionId, studentName) as any;
  const sharedDeviceFlag = Number(otherNamesRow?.cnt ?? 0) >= 1 ? 1 : 0;
  if (sharedDeviceFlag) {
    sqlite
      .prepare("UPDATE classroom_qr_submissions_v54 SET shared_device_flag = 1 WHERE code = ? AND device_session_id = ?")
      .run(v53Row.code, deviceSessionId);
  }

  // Ghi nhận vào bảng quét duy nhất & Balo Đề
  sqlite
    .prepare(
      `INSERT INTO classroom_qr_unique_scans_v54 (code, device_session_id, student_name, first_scanned_at_ms, last_scanned_at_ms)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(code, device_session_id) DO UPDATE SET last_scanned_at_ms = excluded.last_scanned_at_ms, student_name = excluded.student_name`,
    )
    .run(v53Row.code, deviceSessionId, studentName, nowMs, nowMs);

  const receiptCode = makeToken("RCPT_", 6);
  sqlite
    .prepare(
      `INSERT INTO classroom_qr_submissions_v54
       (receipt_code, code, student_name, class_name, sbd_8, exam_version_4, device_session_id, student_account_key,
        answers_json, part1_score, part2_score, part3_score, essay_score, total_score, wrong_root_indices_json,
        elapsed_sec, fast_submit_flag, shared_device_flag, submitted_at_ms, updated_at_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      receiptCode,
      v53Row.code,
      studentName,
      className,
      sbd8,
      examVersion4,
      deviceSessionId,
      studentAccountKey,
      JSON.stringify(input.answers),
      part1Score,
      part2Score,
      part3Score,
      essayScore,
      totalScore,
      JSON.stringify([...new Set(wrongRootIndices)]),
      elapsedSec,
      fastSubmitFlag,
      sharedDeviceFlag,
      nowMs,
      nowMs,
    );

  sqlite
    .prepare(
      `INSERT INTO student_sheet_backpack_v54
       (code, device_session_id, student_account_key, student_name, class_name, exam_version_4, is_permanent, bonus_video_credits, saved_at_ms, expires_at_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(code, device_session_id) DO UPDATE SET
         student_name = excluded.student_name,
         class_name = excluded.class_name,
         exam_version_4 = excluded.exam_version_4,
         student_account_key = CASE WHEN excluded.student_account_key != '' THEN excluded.student_account_key ELSE student_sheet_backpack_v54.student_account_key END,
         is_permanent = MAX(student_sheet_backpack_v54.is_permanent, excluded.is_permanent)`,
    )
    .run(
      v53Row.code,
      deviceSessionId,
      studentAccountKey,
      studentName,
      className,
      examVersion4,
      studentAccountKey ? 1 : 0,
      studentAccountKey ? 2 : 0,
      nowMs,
      studentAccountKey ? nowMs + 5 * 365 * 24 * 3600_000 : nowMs + 30 * 24 * 3600_000,
    );

  const lockMode: QrLockModeV54 = ctrl ? (String(ctrl.lock_mode) as QrLockModeV54) : "SCHEDULED";
  const unlockAtMs = ctrl ? Number(ctrl.unlock_at_ms || 0) : Number(v53Row.unlock_at_ms || 0);
  const unlocked =
    (ctrl ? isClassroomSheetUnlockedV54(lockMode, unlockAtMs, nowMs) : nowMs >= unlockAtMs) ||
    lockMode === "SUBMIT_TO_REVEAL";

  // CHỐNG LỘ BÀI TRƯỚC GIỜ MỞ KHÓA: Nếu đang khóa cứng (LOCKED) hoặc hẹn giờ chưa tới (SCHEDULED), ẩn điểm tuyệt đối;
  // nếu là chế độ SUBMIT_TO_REVEAL (Nộp xong xem điểm & đáp án luôn) hoặc OPEN thì mở điểm & đáp án ngay lập tức!
  if (!unlocked) {
    return {
      ok: true as const,
      receiptCode,
      code: String(v53Row.code),
      studentName,
      className,
      sbd8,
      examVersion4,
      answeredCount,
      scoreVisible: false as const,
      lockMode,
      unlockAtMs,
      message:
        lockMode === "SCHEDULED"
          ? `Đã thu bài Mã đề ${examVersion4} của ${studentName}. Điểm và Video giải 1080p sẽ mở đúng giờ hẹn thu bài.`
          : `Đã thu bài Mã đề ${examVersion4} của ${studentName}. Điểm và Video giải sẽ mở ngay khi Giáo viên mở khóa.`,
      backpackAutoPinnedDays: 30,
    };
  }

  return {
    ok: true as const,
    receiptCode,
    code: String(v53Row.code),
    studentName,
    className,
    sbd8,
    examVersion4,
    answeredCount,
    scoreVisible: true as const,
    unlockedAfterSubmit: true as const,
    lockMode,
    part1Score,
    part2Score,
    part3Score,
    essayScore,
    totalScore,
    studentAnswers: input.answers,
    wrongRootIndices: [...new Set(wrongRootIndices)],
  };
}

export function saveSheetToStudentBackpackV54(
  sqlite: RawSqliteV52,
  input: {
    code: string;
    deviceSessionId: string;
    studentAccountKey: string;
    studentName?: string;
    className?: string;
    nowMs?: number;
  },
) {
  ensureV54ClassroomSchema(sqlite);
  const nowMs = input.nowMs ?? Date.now();
  const code = String(input.code ?? "").trim().toUpperCase();
  const accountKey = String(input.studentAccountKey ?? "").trim().slice(0, 80);
  const deviceId = String(input.deviceSessionId ?? "").trim().slice(0, 80);
  if (!code || !accountKey || !deviceId) {
    return { ok: false as const, status: 400, error: "Thiếu thông tin liên kết Balo Đề." };
  }

  sqlite
    .prepare(
      `INSERT INTO student_sheet_backpack_v54
       (code, device_session_id, student_account_key, student_name, class_name, exam_version_4, is_permanent, bonus_video_credits, saved_at_ms, expires_at_ms)
       VALUES (?, ?, ?, ?, ?, '0101', 1, 2, ?, ?)
       ON CONFLICT(code, device_session_id) DO UPDATE SET
         student_account_key = excluded.student_account_key,
         is_permanent = 1,
         bonus_video_credits = MAX(student_sheet_backpack_v54.bonus_video_credits, 2),
         expires_at_ms = excluded.expires_at_ms`,
    )
    .run(
      code,
      deviceId,
      accountKey,
      String(input.studentName ?? "").trim().slice(0, 80),
      String(input.className ?? "").trim().slice(0, 32),
      nowMs,
      nowMs + 5 * 365 * 24 * 3600_000,
    );

  sqlite
    .prepare("UPDATE classroom_qr_submissions_v54 SET student_account_key = ? WHERE code = ? AND device_session_id = ?")
    .run(accountKey, code, deviceId);

  return {
    ok: true as const,
    code,
    studentAccountKey: accountKey,
    isPermanent: true,
    bonusVideoCreditsGranted: 2,
  };
}

export function getStudentBackpackV54(
  sqlite: RawSqliteV52,
  opts: { deviceSessionId?: string; studentAccountKey?: string; nowMs?: number },
) {
  ensureV54ClassroomSchema(sqlite);
  const nowMs = opts.nowMs ?? Date.now();
  const dev = String(opts.deviceSessionId ?? "").trim();
  const acc = String(opts.studentAccountKey ?? "").trim();
  if (!dev && !acc) return { ok: true as const, sheets: [], remediationDeck: [] };

  const rows = sqlite
    .prepare(
      `SELECT bp.*, s.exam_title, s.grade_label, s.school_name, s.teacher_name, c.lock_mode, c.unlock_at_ms, c.items_v54_json
       FROM student_sheet_backpack_v54 bp
       JOIN teacher_exam_qr_sheets_v53 s ON UPPER(s.code) = UPPER(bp.code)
       LEFT JOIN classroom_qr_controls_v54 c ON UPPER(c.code) = UPPER(bp.code)
       WHERE bp.expires_at_ms > ?
         AND ((? != '' AND bp.student_account_key = ?) OR (? != '' AND bp.device_session_id = ?))
       ORDER BY bp.saved_at_ms DESC`,
    )
    .all(nowMs, acc, acc, dev, dev) as any[];

  const remediationDeck: Array<{ code: string; examTitle: string; rootQuestionIndex: number; lesson: string; promptPreview: string }> = [];

  const sheets = rows.map((r) => {
    const lockMode: QrLockModeV54 = r.lock_mode ? (String(r.lock_mode) as QrLockModeV54) : "SCHEDULED";
    const unlockAtMs = Number(r.unlock_at_ms || 0);
    const unlocked = r.lock_mode ? isClassroomSheetUnlockedV54(lockMode, unlockAtMs, nowMs) : true;
    const sub = sqlite
      .prepare(
        `SELECT * FROM classroom_qr_submissions_v54
         WHERE UPPER(code) = UPPER(?) AND ((? != '' AND student_account_key = ?) OR device_session_id = ?)
         ORDER BY id DESC LIMIT 1`,
      )
      .get(r.code, acc, acc, r.device_session_id) as any;

    let wrongIndices: number[] = [];
    if (unlocked && sub) {
      try {
        wrongIndices = JSON.parse(String(sub.wrong_root_indices_json || "[]"));
      } catch {
        wrongIndices = [];
      }
      let parsedItems: MinistryQuestionSpecV54[] = [];
      try {
        parsedItems = JSON.parse(String(r.items_v54_json || "[]"));
      } catch {
        parsedItems = [];
      }
      for (const wIdx of wrongIndices) {
        const found = parsedItems.find((it, idx) => (it.rootQuestionIndex ?? it.index ?? idx + 1) === wIdx);
        if (found) {
          remediationDeck.push({
            code: String(r.code),
            examTitle: String(r.exam_title),
            rootQuestionIndex: wIdx,
            lesson: found.lesson,
            promptPreview: found.promptPreview,
          });
        }
      }
    }

    return {
      code: String(r.code),
      sharePath: `/s/${r.code}`,
      examTitle: String(r.exam_title),
      gradeLabel: String(r.grade_label),
      teacherName: String(r.teacher_name),
      examVersion4: String(r.exam_version_4),
      isPermanent: Boolean(r.is_permanent),
      bonusVideoCredits: Number(r.bonus_video_credits || 0),
      unlocked,
      submitted: Boolean(sub),
      totalScore: unlocked && sub ? Number(sub.total_score) : null,
      wrongCount: unlocked && sub ? wrongIndices.length : null,
      savedAtMs: Number(r.saved_at_ms),
    };
  });

  return {
    ok: true as const,
    sheets,
    remediationDeckCount: remediationDeck.length,
    remediationDeck: remediationDeck.slice(0, 20),
  };
}

export function recordStudentPostUnlockTelemetryV54(
  sqlite: RawSqliteV52,
  codeRaw: string,
  input: {
    deviceSessionId: string;
    action: "watched_video" | "practiced_twin";
    questionIndex?: number;
  },
) {
  ensureV54ClassroomSchema(sqlite);
  const code = String(codeRaw ?? "").trim().toUpperCase();
  const sub = sqlite
    .prepare(
      "SELECT id, watched_videos_json, practiced_twin_count FROM classroom_qr_submissions_v54 WHERE UPPER(code) = ? AND device_session_id = ? ORDER BY id DESC LIMIT 1",
    )
    .get(code, String(input.deviceSessionId ?? "").trim()) as any;
  if (!sub) return { ok: false as const, error: "Chưa có bài nộp tương ứng trên thiết bị này." };

  if (input.action === "watched_video") {
    let watched: number[] = [];
    try {
      watched = JSON.parse(String(sub.watched_videos_json || "[]"));
    } catch {
      watched = [];
    }
    const qIdx = Number(input.questionIndex ?? 1);
    if (!watched.includes(qIdx)) watched.push(qIdx);
    sqlite
      .prepare("UPDATE classroom_qr_submissions_v54 SET watched_videos_json = ?, updated_at_ms = ? WHERE id = ?")
      .run(JSON.stringify(watched), Date.now(), sub.id);
  } else if (input.action === "practiced_twin") {
    sqlite
      .prepare("UPDATE classroom_qr_submissions_v54 SET practiced_twin_count = practiced_twin_count + 1, updated_at_ms = ? WHERE id = ?")
      .run(Date.now(), sub.id);
  }
  return { ok: true as const };
}

// ============================================================================
// 4. HẬU KIỂM GIÁO VIÊN 4 NẤC, BẢN ĐỒ NHIỆT CÂU GỐC & XUẤT EXCEL (.XLSX) THẬT
// ============================================================================
export function getTeacherClassroomPostScanReportV54(
  sqlite: RawSqliteV52,
  codeRaw: string,
  opts: { teacherManageToken?: string; forceProPreview?: boolean } = {},
) {
  ensureV54ClassroomSchema(sqlite);
  const code = String(codeRaw ?? "").trim().toUpperCase();
  const sheet = sqlite
    .prepare("SELECT * FROM teacher_exam_qr_sheets_v53 WHERE UPPER(code) = ? LIMIT 1")
    .get(code) as any;
  if (!sheet) return null;

  const ctrl = sqlite
    .prepare("SELECT * FROM classroom_qr_controls_v54 WHERE UPPER(code) = ? LIMIT 1")
    .get(code) as any;

  const tokenValid =
    ctrl && opts.teacherManageToken && String(ctrl.teacher_manage_token) === String(opts.teacherManageToken);
  const isProUnlocked = Boolean(opts.forceProPreview || (ctrl && Number(ctrl.teacher_is_pro) === 1 && tokenValid));

  const scansRows = sqlite
    .prepare("SELECT * FROM classroom_qr_unique_scans_v54 WHERE UPPER(code) = ? ORDER BY first_scanned_at_ms ASC")
    .all(code) as any[];
  const subRows = sqlite
    .prepare("SELECT * FROM classroom_qr_submissions_v54 WHERE UPPER(code) = ? ORDER BY total_score DESC, submitted_at_ms ASC")
    .all(code) as any[];
  const bpCountRow = sqlite
    .prepare("SELECT COUNT(*) AS cnt FROM student_sheet_backpack_v54 WHERE UPPER(code) = ? AND is_permanent = 1")
    .get(code) as any;

  const submittedDevices = new Set<string>();
  let watchedVideoStudents = 0;
  let practicedTwinStudents = 0;
  let scoreSum = 0;
  let suspiciousCount = 0;
  const wrongFreq = new Map<number, number>();

  for (const s of subRows) {
    submittedDevices.add(String(s.device_session_id));
    scoreSum += Number(s.total_score || 0);
    let watched: number[] = [];
    try {
      watched = JSON.parse(String(s.watched_videos_json || "[]"));
    } catch {
      watched = [];
    }
    if (watched.length > 0) watchedVideoStudents += 1;
    if (Number(s.practiced_twin_count || 0) > 0) practicedTwinStudents += 1;
    if (Number(s.fast_submit_flag) === 1 || Number(s.shared_device_flag) === 1) suspiciousCount += 1;
    let wrongs: number[] = [];
    try {
      wrongs = JSON.parse(String(s.wrong_root_indices_json || "[]"));
    } catch {
      wrongs = [];
    }
    for (const w of wrongs) {
      wrongFreq.set(w, (wrongFreq.get(w) ?? 0) + 1);
    }
  }

  const uniqueScannedCount = Math.max(scansRows.length, submittedDevices.size);
  const submittedCount = subRows.length;
  const averageScore = submittedCount > 0 ? Math.round((scoreSum / submittedCount) * 100) / 100 : 0;

  let items: MinistryQuestionSpecV54[] = [];
  try {
    items = ctrl?.items_v54_json ? JSON.parse(String(ctrl.items_v54_json)) : JSON.parse(String(sheet.items_json || "[]"));
  } catch {
    items = [];
  }

  const fullHeatmap = items
    .map((it, idx) => {
      const rIdx = it.rootQuestionIndex ?? it.index ?? idx + 1;
      const wrongCount = wrongFreq.get(rIdx) ?? 0;
      const wrongRatePercent = submittedCount > 0 ? Math.round((wrongCount / submittedCount) * 1000) / 10 : 0;
      return {
        rootQuestionIndex: rIdx,
        part: it.part ?? "I",
        lesson: it.lesson,
        promptPreview: it.promptPreview,
        wrongCount,
        wrongRatePercent,
      };
    })
    .sort((a, b) => b.wrongRatePercent - a.wrongRatePercent);

  const scannedOnlyNoSubmit = scansRows
    .filter((sc) => !submittedDevices.has(String(sc.device_session_id)))
    .map((sc) => ({
      studentName: String(sc.student_name || "Học sinh quét ẩn danh"),
      scannedAtMs: Number(sc.first_scanned_at_ms),
      statusLabel: "Đã quét mở QR nhưng chưa bấm nộp bài",
    }));

  const studentRoster = subRows.map((s) => {
    let watched: number[] = [];
    let wrongs: number[] = [];
    try {
      watched = JSON.parse(String(s.watched_videos_json || "[]"));
      wrongs = JSON.parse(String(s.wrong_root_indices_json || "[]"));
    } catch {
      // ignore
    }
    const flags: string[] = [];
    if (Number(s.fast_submit_flag) === 1) flags.push(`Tích nộp quá nhanh (${s.elapsed_sec}s)`);
    if (Number(s.shared_device_flag) === 1) flags.push("Trùng thiết bị nộp nhiều tên");
    return {
      studentName: String(s.student_name),
      className: String(s.class_name),
      sbd8: String(s.sbd_8),
      examVersion4: String(s.exam_version_4),
      part1Score: Number(s.part1_score),
      part2Score: Number(s.part2_score),
      part3Score: Number(s.part3_score),
      essayScore: Number(s.essay_score),
      totalScore: Number(s.total_score),
      elapsedSec: Number(s.elapsed_sec),
      watchedVideoCount: watched.length,
      wrongCount: wrongs.length,
      practicedTwinCount: Number(s.practiced_twin_count || 0),
      antiCheatWarnings: flags,
      submittedAtMs: Number(s.submitted_at_ms),
    };
  });

  return {
    ok: true as const,
    code: String(sheet.code),
    examTitle: String(sheet.exam_title),
    lockMode: ctrl ? (String(ctrl.lock_mode) as QrLockModeV54) : "SCHEDULED",
    isProUnlocked,
    funnel4Stages: {
      stage1UniqueScanned: uniqueScannedCount,
      stage2Submitted: submittedCount,
      stage3WatchedSolutionVideo: watchedVideoStudents,
      stage4PracticedTwin1To1: practicedTwinStudents,
      savedToPermanentBackpack: Number(bpCountRow?.cnt ?? 0),
    },
    averageScore,
    suspiciousSubmissionCount: suspiciousCount,
    // GV Miễn phí xem Top 3 câu cả lớp sai nhiều nhất; GV Pro mở toàn bộ bản đồ câu gốc + danh sách từng em
    wrongQuestionHeatmap: isProUnlocked ? fullHeatmap : fullHeatmap.slice(0, 3),
    studentRoster: isProUnlocked ? studentRoster : null,
    scannedButNotSubmitted: isProUnlocked ? scannedOnlyNoSubmit : null,
    upgradePlanIfLocked: isProUnlocked ? null : TEACHER_PRO_ANNUAL_PLAN_V53,
  };
}

function colLetter(colIdx1: number): string {
  let n = colIdx1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function buildWorksheetXml(
  rows: Array<Array<{ v: string | number; s?: number }>>,
  colWidths?: number[],
  mergeRows?: string[],
): string {
  const colsXml =
    colWidths && colWidths.length > 0
      ? `<cols>` +
        colWidths
          .map((w, idx) => `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`)
          .join("") +
        `</cols>`
      : "";
  const mergeXml =
    mergeRows && mergeRows.length > 0
      ? `<mergeCells count="${mergeRows.length}">` +
        mergeRows.map((ref) => `<mergeCell ref="${ref}"/>`).join("") +
        `</mergeCells>`
      : "";
  const rowXml: string[] = [];
  rows.forEach((cells, r0) => {
    const rNum = r0 + 1;
    const cellXml = cells
      .map((cell, c0) => {
        const ref = `${colLetter(c0 + 1)}${rNum}`;
        const styleAttr = typeof cell.s === "number" ? ` s="${cell.s}"` : "";
        if (typeof cell.v === "number" && Number.isFinite(cell.v)) {
          return `<c r="${ref}"${styleAttr} t="n"><v>${cell.v}</v></c>`;
        }
        return `<c r="${ref}"${styleAttr} t="inlineStr"><is><t>${xmlEscape(String(cell.v ?? ""))}</t></is></c>`;
      })
      .join("");
    rowXml.push(`<row r="${rNum}">${cellXml}</row>`);
  });
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>` +
    colsXml +
    `<sheetData>${rowXml.join("")}</sheetData>` +
    mergeXml +
    `<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>` +
    `</worksheet>`
  );
}

export function exportTeacherClassroomGradebookXlsxV54(
  sqlite: RawSqliteV52,
  codeRaw: string,
): Uint8Array | null {
  const report = getTeacherClassroomPostScanReportV54(sqlite, codeRaw, { forceProPreview: true });
  if (!report) return null;

  const sheet1Rows: Array<Array<{ v: string | number; s?: number }>> = [
    [{ v: `SỔ ĐIỂM & HẬU KIỂM PHIẾU QR — ${report.examTitle} (${report.code})`, s: 1 }],
    [
      {
        v: `Đã quét: ${report.funnel4Stages.stage1UniqueScanned} | Đã nộp: ${report.funnel4Stages.stage2Submitted} | Đã xem Video giải: ${report.funnel4Stages.stage3WatchedSolutionVideo} | Đã luyện Đổi số 1-1: ${report.funnel4Stages.stage4PracticedTwin1To1} | ĐTB: ${report.averageScore}`,
        s: 0,
      },
    ],
    [
      { v: "STT", s: 1 },
      { v: "Họ và tên học sinh", s: 1 },
      { v: "Lớp", s: 1 },
      { v: "Số báo danh (8 số)", s: 1 },
      { v: "Mã đề (4 số)", s: 1 },
      { v: "Phần I", s: 1 },
      { v: "Phần II (Lũy tiến)", s: 1 },
      { v: "Phần III", s: 1 },
      { v: "Tự luận", s: 1 },
      { v: "Tổng điểm (/10)", s: 1 },
      { v: "Thời gian làm (giây)", s: 1 },
      { v: "Video chữa đã xem", s: 1 },
      { v: "Câu Đổi số 1-1", s: 1 },
      { v: "Cảnh báo hậu kiểm", s: 1 },
    ],
  ];

  (report.studentRoster ?? []).forEach((st, idx) => {
    const warnText =
      st.antiCheatWarnings.length > 0
        ? `CẢNH BÁO: ${st.antiCheatWarnings.join("; ")}`
        : st.watchedVideoCount > 0
          ? "Đã tự xem Video chữa bài"
          : "Bình thường";
    const rowStyle = st.antiCheatWarnings.length > 0 ? 2 : 0;
    sheet1Rows.push([
      { v: idx + 1, s: rowStyle },
      { v: st.studentName, s: rowStyle },
      { v: st.className, s: rowStyle },
      { v: st.sbd8, s: rowStyle },
      { v: st.examVersion4, s: rowStyle },
      { v: st.part1Score, s: rowStyle },
      { v: st.part2Score, s: rowStyle },
      { v: st.part3Score, s: rowStyle },
      { v: st.essayScore, s: rowStyle },
      { v: st.totalScore, s: rowStyle },
      { v: st.elapsedSec, s: rowStyle },
      { v: `${st.watchedVideoCount}/${st.wrongCount} câu sai`, s: rowStyle },
      { v: st.practicedTwinCount, s: rowStyle },
      { v: warnText, s: rowStyle },
    ]);
  });

  (report.scannedButNotSubmitted ?? []).forEach((sc, idx) => {
    sheet1Rows.push([
      { v: (report.studentRoster?.length ?? 0) + idx + 1, s: 3 },
      { v: sc.studentName, s: 3 },
      { v: "", s: 3 },
      { v: "", s: 3 },
      { v: "", s: 3 },
      { v: "", s: 3 },
      { v: "", s: 3 },
      { v: "", s: 3 },
      { v: "", s: 3 },
      { v: "", s: 3 },
      { v: "", s: 3 },
      { v: "0", s: 3 },
      { v: 0, s: 3 },
      { v: sc.statusLabel, s: 3 },
    ]);
  });

  const sheet2Rows: Array<Array<{ v: string | number; s?: number }>> = [
    [{ v: "Câu gốc", s: 1 }, { v: "Phần", s: 1 }, { v: "Chuyên đề", s: 1 }, { v: "Số HS sai", s: 1 }, { v: "Tỷ lệ sai (%)", s: 1 }, { v: "Trích dẫn đề", s: 1 }],
    ...report.wrongQuestionHeatmap.map((h) => [
      { v: `Câu gốc #${h.rootQuestionIndex}` },
      { v: `Phần ${h.part}` },
      { v: h.lesson },
      { v: h.wrongCount },
      { v: h.wrongRatePercent },
      { v: h.promptPreview },
    ]),
  ];

  const enc = (s: string) => new TextEncoder().encode(s);
  const files = new Map<string, Uint8Array>();
  files.set(
    "[Content_Types].xml",
    enc(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
        `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
        `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
        `<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
        `</Types>`,
    ),
  );
  files.set(
    "_rels/.rels",
    enc(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
        `</Relationships>`,
    ),
  );
  files.set(
    "xl/workbook.xml",
    enc(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
        `<sheets>` +
        `<sheet name="So_Diem_Lop" sheetId="1" r:id="rId1"/>` +
        `<sheet name="Ban_Do_Cau_Sai_Goc" sheetId="2" r:id="rId2"/>` +
        `</sheets>` +
        `</workbook>`,
    ),
  );
  files.set(
    "xl/_rels/workbook.xml.rels",
    enc(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
        `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>` +
        `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        `</Relationships>`,
    ),
  );
  files.set(
    "xl/styles.xml",
    enc(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
        `<fonts count="2"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts>` +
        `<fills count="5">` +
        `<fill><patternFill patternType="none"/></fill>` +
        `<fill><patternFill patternType="gray125"/></fill>` +
        `<fill><patternFill patternType="solid"><fgColor rgb="FF1E3A8A"/></patternFill></fill>` +
        `<fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/></patternFill></fill>` +
        `<fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/></patternFill></fill>` +
        `</fills>` +
        `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
        `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
        `<cellXfs count="4">` +
        `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
        `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
        `<xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyFill="1"/>` +
        `<xf numFmtId="0" fontId="0" fillId="4" borderId="0" xfId="0" applyFill="1"/>` +
        `</cellXfs>` +
        `</styleSheet>`,
    ),
  );
  files.set(
    "xl/worksheets/sheet1.xml",
    enc(buildWorksheetXml(sheet1Rows, [6, 25, 9, 18, 13, 9, 18, 9, 9, 15, 19, 19, 15, 42], ["A1:N1", "A2:N2"])),
  );
  files.set(
    "xl/worksheets/sheet2.xml",
    enc(buildWorksheetXml(sheet2Rows, [14, 12, 28, 12, 15, 54])),
  );

  return zipDocx(files);
}

// ============================================================================
// 5. SINH PHIẾU TRẢ LỜI 2 MẶT CHUẨN GỐC CỦA BỘ GD&ĐT (SỬA TỪ FILE GỐC BỘ GD&ĐT)
//    - MẶT TRƯỚC: NGUYÊN BẢN MẪU PHIẾU TLTN MÃ ĐỀ 4 SỐ CỦA BỘ GD&ĐT (GIỮ NGUYÊN 100% Ô ĐIỂM, MỤC 1..8, PHẦN I..III,
//                 CHỈ THAY Ô CHỮ KÝ CÁN BỘ COI THI 1 & 2 BẰNG MÃ QR NỘP BÀI & XEM ĐÁP ÁN TRÊN WEB)
//    - MẶT SAU: PHẦN LÀM BÀI TỰ LUẬN ĐỒNG BỘ PHONG CÁCH ĐEN TRẮNG CHUẨN BỘ GD&ĐT
// ============================================================================
let cachedOfficialBoGddtDataUri: string | null = null;

function getOfficialBoGddtCleanBaseDataUri(): string | null {
  if (cachedOfficialBoGddtDataUri !== null) {
    return cachedOfficialBoGddtDataUri || null;
  }
  const candidates = [
    path.resolve(process.cwd(), "server/assets/bo-gddt-2025-4so-clean.png"),
    path.resolve(__dirname, "../assets/bo-gddt-2025-4so-clean.png"),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        const b64 = fs.readFileSync(p).toString("base64");
        cachedOfficialBoGddtDataUri = `data:image/png;base64,${b64}`;
        return cachedOfficialBoGddtDataUri;
      }
    } catch {
      // try next path
    }
  }
  cachedOfficialBoGddtDataUri = "";
  return null;
}

export function renderMinistry2026TwoSidedSheetHtmlV54(opts: {
  code: string;
  examTitle?: string;
  schoolName?: string;
  subjectLabel?: string;
  examVersion4?: string;
  colorScheme?: "ministry_red" | "mono";
  origin?: string;
}): string {
  const origin = (opts.origin || "https://hocgihocdi.online").replace(/\/+$/, "");
  const code = String(opts.code || "QR2026").trim().toUpperCase();
  const qrUrl = `${origin}/s/${encodeURIComponent(code)}`;
  const qrSvg = renderQrCodeSvg(qrUrl, 180, 2);
  const isMono = opts.colorScheme === "mono";
  const btnAccent = isMono ? "#111827" : "#c81e3a";
  const prefillCode = opts.examVersion4 ? String(opts.examVersion4).replace(/\D/g, "").padStart(4, "0").slice(0, 4) : "";
  const officialBgUri = getOfficialBoGddtCleanBaseDataUri();

  const sbdBoxesBack = Array.from({ length: 8 }, () => `<span class="b-dbox"></span>`).join("");
  const madeBoxesBack = Array.from(
    { length: 4 },
    (_, i) => `<span class="b-dbox">${htmlEscape(prefillCode[i] ?? "")}</span>`,
  ).join("");
  const essayLines = Array.from({ length: 22 }, () => `<div class="b-line"></div>`).join("");

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<title>Phiếu Trả Lời Trắc Nghiệm & Tự Luận 2 Mặt Chuẩn Bộ GD&ĐT — ${htmlEscape(code)}</title>
<style>
  @page { size: A4 portrait; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { background: #e2e8f0; color: #111; font-family: 'Times New Roman', 'Liberation Serif', serif; }
  @media print {
    html, body { background: #fff; }
    .no-print { display: none !important; }
    .bo-page { box-shadow: none !important; margin: 0 !important; }
  }
  .toolbar {
    position: sticky; top: 0; z-index: 50; background: #0f172a; color: #fff;
    padding: 10px 18px; display: flex; justify-content: space-between; align-items: center;
    font-family: Arial, sans-serif; font-size: 13px;
  }
  .print-btn {
    background: ${btnAccent}; color: #fff; border: none; border-radius: 8px;
    padding: 8px 16px; font-weight: 800; font-size: 13px; cursor: pointer;
  }
  .bo-page {
    position: relative;
    width: 210mm;
    height: 297mm;
    max-height: 297mm;
    margin: 8mm auto;
    background: #fff;
    overflow: hidden;
    box-shadow: 0 6px 24px rgba(15,23,42,0.16);
    page-break-after: always;
    break-after: page;
  }
  .bo-page:last-of-type { page-break-after: auto; break-after: auto; }
  .bo-orig-img {
    position: absolute; inset: 0; width: 100%; height: 100%; object-fit: fill; display: block;
  }
  /* Tọa độ chính xác ô chữ ký Cán bộ coi thi 1 & 2 trên ảnh gốc Bộ GD&ĐT (x: 125..591 / 2328, y: 591..977 / 3381) */
  .proctor-qr-slot {
    position: absolute;
    left: 5.37%;
    top: 17.48%;
    width: 20.02%;
    height: 11.42%;
    background: #fff;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    padding: 1.1mm 1.2mm 0.9mm;
    text-align: center;
  }
  .proctor-qr-title {
    font-size: 8.3pt; font-weight: 700; color: #111; line-height: 1.15; white-space: nowrap;
  }
  .proctor-qr-svg {
    width: 22.5mm; height: 22.5mm; display: flex; align-items: center; justify-content: center;
  }
  .proctor-qr-svg svg { width: 100%; height: 100%; display: block; }
  .proctor-qr-sub {
    font-size: 7.4pt; color: #1f2937; line-height: 1.1; white-space: nowrap;
  }
  .sr-only {
    position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap;
  }

  /* MẶT SAU (TRANG 2): PHẦN LÀM BÀI TỰ LUẬN ĐỒNG BỘ ĐEN TRẮNG CHUẨN BỘ GD&ĐT */
  .fid { position: absolute; width: 5.68mm; height: 5.51mm; background: #000; }
  .fid.tl { left: 4.06mm; top: 5.36mm; }
  .fid.tr { right: 4.78mm; top: 5.36mm; }
  .fid.bl { left: 4.06mm; bottom: 4.74mm; }
  .fid.br { right: 4.78mm; bottom: 4.74mm; }
  .back-inner {
    position: absolute; left: 11mm; right: 11mm; top: 12.5mm; bottom: 14.5mm;
    display: flex; flex-direction: column;
  }
  .back-title {
    text-align: center; font-size: 15.5pt; font-weight: 700; letter-spacing: 0.2px; margin-bottom: 3.5mm; color: #111;
  }
  .back-top-row {
    display: grid; grid-template-columns: 42.6mm 1fr; gap: 2.5mm; height: 31mm;
  }
  .back-score-box {
    border: 0.85pt solid #444; display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 6.5mm 1fr;
  }
  .back-score-hdr {
    border-bottom: 0.75pt solid #444; font-size: 8.8pt; display: flex; align-items: center; justify-content: center; text-align: center;
  }
  .back-score-hdr:first-child, .back-score-val:first-of-type { border-right: 0.75pt solid #444; }
  .back-info-qr {
    border: 0.85pt solid #444; display: grid; grid-template-columns: 1fr 37mm;
  }
  .back-fields {
    padding: 2mm 3mm; font-size: 9.4pt; line-height: 1.72; display: flex; flex-direction: column; justify-content: space-between;
  }
  .b-box-row { display: flex; align-items: center; gap: 3.5mm; white-space: nowrap; }
  .b-grp { display: inline-flex; vertical-align: middle; margin-left: 1.2mm; }
  .b-dbox {
    width: 4.3mm; height: 5.2mm; border: 0.75pt solid #333; margin-right: -0.75pt;
    display: inline-flex; align-items: center; justify-content: center; font-size: 8.5pt; font-weight: 700;
  }
  .back-qr-col {
    border-left: 0.75pt solid #444; display: flex; flex-direction: column; align-items: center; justify-content: space-between;
    padding: 1.4mm 1.5mm; text-align: center;
  }
  .back-qr-svg { width: 19.5mm; height: 19.5mm; }
  .back-qr-svg svg { width: 100%; height: 100%; display: block; }
  .back-arena {
    position: relative; flex: 1; border: 0.85pt solid #444; margin-top: 4mm; padding: 5.5mm 6.5mm 4mm; overflow: hidden;
  }
  .in-fid { position: absolute; width: 3mm; height: 3mm; background: #000; }
  .in-fid.tl { left: 2mm; top: 2mm; }
  .in-fid.tr { right: 2mm; top: 2mm; }
  .in-fid.bl { left: 2mm; bottom: 2mm; }
  .in-fid.br { right: 2mm; bottom: 2mm; }
  .b-line { height: 9.2mm; border-bottom: 0.6pt dotted #666; }
</style>
</head>
<body>
  <div class="toolbar no-print">
    <div><b>Phiếu Trả Lời 2 Mặt Chuẩn Bộ GD&amp;ĐT (${htmlEscape(code)})</b> — Mặt trước: Trắc nghiệm gốc Bộ GD&amp;ĐT • Mặt sau: Tự luận</div>
    <button class="print-btn" onclick="window.print()">🖨️ In 2 Mặt Khít 1 Tờ A4 / Lưu PDF</button>
  </div>

  <!-- MẶT TRƯỚC (TRANG 1): NGUYÊN BẢN MẪU PHIẾU TLTN CỦA BỘ GD&ĐT, THAY Ô CHỮ KÝ GIÁM THỊ BẰNG MÃ QR -->
  <section class="bo-page" aria-label="PHIẾU TRẢ LỜI TRẮC NGHIỆM">
    ${
      officialBgUri
        ? `<img class="bo-orig-img" src="${officialBgUri}" alt="PHIẾU TRẢ LỜI TRẮC NGHIỆM CHUẨN BỘ GD&ĐT" />`
        : ""
    }
    <div class="proctor-qr-slot">
      <div class="proctor-qr-title">Mã QR nộp bài &amp; xem đáp án</div>
      <div class="proctor-qr-svg">${qrSvg}</div>
      <div class="proctor-qr-sub">Quét nộp Web • ${htmlEscape(code)}</div>
    </div>
    <div class="sr-only">
      PHIẾU TRẢ LỜI TRẮC NGHIỆM Chuẩn Công văn 1257/BGDĐT-QLCL — 7. Số báo danh (8 số) — 8. Mã đề thi —
      PHẦN I. Thí sinh trả lời từ câu 1 đến câu 40 — PHẦN II. Thí sinh trả lời từ câu 1 đến câu 8 —
      PHẦN III. Thí sinh trả lời từ câu 1 đến câu 6
    </div>
  </section>

  <!-- MẶT SAU (TRANG 2): PHẦN LÀM BÀI TỰ LUẬN ĐỒNG BỘ MÀU SẮC & GÓC ĐỊNH VỊ VỚI MẶT TRƯỚC -->
  <section class="bo-page" aria-label="PHẦN LÀM BÀI TỰ LUẬN (MẶT SAU PHIẾU TRẢ LỜI)">
    <div class="fid tl"></div><div class="fid tr"></div><div class="fid bl"></div><div class="fid br"></div>
    <div class="back-inner">
      <div class="back-title">PHẦN LÀM BÀI TỰ LUẬN <span class="sr-only">(MẶT SAU PHIẾU TRẢ LỜI)</span></div>
      <div class="back-top-row">
        <div class="back-score-box">
          <div class="back-score-hdr">Điểm Tự luận</div>
          <div class="back-score-hdr">Tổng điểm</div>
          <div class="back-score-val"></div>
          <div class="back-score-val"></div>
        </div>
        <div class="back-info-qr">
          <div class="back-fields">
            <div>Họ và tên thí sinh: ......................................................... &nbsp; Lớp: ..................</div>
            <div>Môn / Bài thi: ............................................................ &nbsp; Ngày thi: ...../...../20....</div>
            <div class="b-box-row">
              <span>Số báo danh:<span class="b-grp">${sbdBoxesBack}</span></span>
              <span>Mã đề thi:<span class="b-grp">${madeBoxesBack}</span></span>
            </div>
            <div>Lời phê của giáo viên: .....................................................................................</div>
          </div>
          <div class="back-qr-col">
            <div style="font-size:7.4pt;font-weight:700;">Mã QR nộp &amp; xem điểm</div>
            <div class="back-qr-svg">${qrSvg}</div>
            <div style="font-size:7pt;color:#333;">Mặt 2 • ${htmlEscape(code)}</div>
          </div>
        </div>
      </div>

      <div class="back-arena">
        <div class="in-fid tl"></div><div class="in-fid tr"></div><div class="in-fid bl"></div><div class="in-fid br"></div>
        <div style="font-size:10pt;margin-bottom:1.5mm;padding-left:2mm;">
          <b>BÀI LÀM</b> <i>(Thí sinh trình bày lời giải tự luận rõ ràng trong khung dưới đây)</i>
        </div>
        ${essayLines}
      </div>
    </div>
  </section>
</body>
</html>`;
}


// ============================================================================
// 6. KÉT NIÊM PHONG ĐÓNG GÓP ĐỀ GIÁO VIÊN (01/07) & RADAR CHƯNG CẤT ĐỀ LẠ HỌC SINH
// ============================================================================
export function computeMathQuestionFingerprintV54(rawPrompt: string): string {
  const canonical = stripTexToPlainVietnameseV52(rawPrompt, 500)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    // Chuẩn hóa chữ số rời để gom các câu chỉ đổi tham số nhỏ hoặc khoảng trắng
    .replace(/\s+/g, " ")
    .replace(/[^a-z0-9+\-*/=<>^() ]/g, "")
    .trim();
  return createHash("sha256").update(canonical).digest("hex").slice(0, 24);
}

function computeTokenJaccardV54(a: string, b: string): number {
  const tok = (s: string) =>
    new Set(
      stripTexToPlainVietnameseV52(s, 400)
        .toLowerCase()
        .split(/[^a-zA-Z0-9À-ỹ]+/)
        .filter((w) => w.length >= 2),
    );
  const sa = tok(a);
  const sb = tok(b);
  if (sa.size === 0 || sb.size === 0) return 0;
  let inter = 0;
  for (const w of sa) if (sb.has(w)) inter += 1;
  return inter / (sa.size + sb.size - inter);
}

export function contributeTeacherExamToEmbargoVaultV54(
  sqlite: RawSqliteV52,
  input: {
    ownerTeacherId: string;
    vaultMode: TeacherVaultModeV54;
    subjectCode?: string;
    gradeLabel?: string;
    examTitle: string;
    embargoUntilIso?: string;
    questions: Array<{ promptTex: string; answerText: string; part?: string }>;
  },
) {
  ensureV54ClassroomSchema(sqlite);
  const nowMs = Date.now();
  const vaultCode = makeToken("VLT_", 6);
  const ownerTeacherId = String(input.ownerTeacherId || "teacher_default").trim().slice(0, 80);
  const vaultMode = input.vaultMode;
  const nextJulyYear = new Date(nowMs).getMonth() >= 6 ? new Date(nowMs).getFullYear() + 1 : new Date(nowMs).getFullYear();
  const embargoUntilIso =
    vaultMode === "PRIVATE_VAULT"
      ? "9999-12-31"
      : String(input.embargoUntilIso || `${nextJulyYear}-07-01`).slice(0, 10);

  let uniqueNewCount = 0;
  let duplicateSkippedCount = 0;

  // Lấy tập chữ ký mẫu từ kho bank_questions (nếu có) để chống thưởng trùng đề cũ trên mạng
  const existingBankFingerprints = new Set<string>();
  if (tableExists(sqlite, "bank_questions")) {
    try {
      const sampleBank = sqlite
        .prepare("SELECT prompt_tex FROM bank_questions ORDER BY id DESC LIMIT 1500")
        .all() as any[];
      for (const r of sampleBank) {
        existingBankFingerprints.add(computeMathQuestionFingerprintV54(String(r.prompt_tex ?? "")));
      }
    } catch {
      // ignore
    }
  }

  const validQuestions = (input.questions ?? []).filter(
    (q) => String(q.promptTex ?? "").trim().length >= 12 && String(q.answerText ?? "").trim().length >= 1,
  );

  if (vaultMode === "EMBARGO_NEXT_SEASON") {
    for (const q of validQuestions) {
      const fp = computeMathQuestionFingerprintV54(q.promptTex);
      const inEmbargo = sqlite
        .prepare("SELECT 1 FROM teacher_embargo_fingerprints_v54 WHERE fingerprint = ? LIMIT 1")
        .get(fp);
      if (existingBankFingerprints.has(fp) || inEmbargo) {
        duplicateSkippedCount += 1;
      } else {
        uniqueNewCount += 1;
        sqlite
          .prepare(
            `INSERT INTO teacher_embargo_fingerprints_v54
             (fingerprint, vault_code, embargo_until_iso, prompt_preview, answer_text, created_at_ms)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .run(
            fp,
            vaultCode,
            embargoUntilIso,
            stripTexToPlainVietnameseV52(q.promptTex, 200),
            String(q.answerText).trim().slice(0, 64),
            nowMs,
          );
      }
    }
  }

  // Thưởng +2 lượt xuất đề miễn phí khi Giáo viên đóng góp >= 5 câu dạng mới chưa trùng lặp vào Két Niêm Phong
  const rewardedCredits = vaultMode === "EMBARGO_NEXT_SEASON" && uniqueNewCount >= 5 ? 2 : 0;

  sqlite
    .prepare(
      `INSERT INTO teacher_embargo_vault_v54
       (vault_code, owner_teacher_id, vault_mode, subject_code, grade_label, exam_title, embargo_until_iso,
        total_submitted_count, unique_new_count, duplicate_skipped_count, rewarded_credits, questions_json, created_at_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      vaultCode,
      ownerTeacherId,
      vaultMode,
      String(input.subjectCode || "TOAN").toUpperCase(),
      String(input.gradeLabel || "Lớp 12"),
      String(input.examTitle || "Đề đóng góp của Giáo viên").slice(0, 180),
      embargoUntilIso,
      validQuestions.length,
      uniqueNewCount,
      duplicateSkippedCount,
      rewardedCredits,
      JSON.stringify(validQuestions),
      nowMs,
    );

  return {
    ok: true as const,
    vaultCode,
    vaultMode,
    embargoUntilIso,
    neverSharedToPublicBank: vaultMode === "PRIVATE_VAULT",
    totalValidQuestions: validQuestions.length,
    uniqueNewCount,
    duplicateSkippedCount,
    rewardedFreeShuffleCredits: rewardedCredits,
  };
}

export function inquireStudentQuestionAndDistillRadarV54(
  sqlite: RawSqliteV52,
  input: {
    promptText: string;
    gradeLabel?: string;
    subjectCode?: string;
    deviceSessionId?: string;
  },
) {
  ensureV54ClassroomSchema(sqlite);
  const nowMs = Date.now();
  const promptText = String(input.promptText ?? "").trim();
  if (promptText.length < 10) {
    return { ok: false as const, status: 400, error: "Em hãy dán hoặc nhập nội dung câu Toán dài tối thiểu 10 ký tự." };
  }

  // 1. Tìm Top 3 câu cùng dạng sát nhất đã có lời giải & Video 1080p kiểm toán (0 tốn API AI giải bài!)
  const candidates: Array<{
    questionId: number;
    lesson: string;
    promptPreview: string;
    similarity: number;
    seoPath: string;
    hasVideo1080p: boolean;
  }> = [];

  if (tableExists(sqlite, "bank_questions")) {
    try {
      const hasSv = tableExists(sqlite, "solution_videos");
      const rows = hasSv
        ? (sqlite
            .prepare(
              `SELECT bq.id, bq.lesson, bq.prompt_tex, sv.id AS sv_id
               FROM bank_questions bq
               LEFT JOIN solution_videos sv ON sv.bank_question_id = bq.id
               GROUP BY bq.id
               ORDER BY (CASE WHEN sv.id IS NOT NULL THEN 0 ELSE 1 END), bq.id DESC
               LIMIT 400`,
            )
            .all() as any[])
        : (sqlite
            .prepare("SELECT id, lesson, prompt_tex, NULL AS sv_id FROM bank_questions ORDER BY id DESC LIMIT 400")
            .all() as any[]);

      for (const r of rows) {
        const sim = computeTokenJaccardV54(promptText, String(r.prompt_tex ?? ""));
        if (sim > 0.05) {
          const qid = Number(r.id);
          const lesson = String(r.lesson ?? "Chuyên đề Toán");
          candidates.push({
            questionId: qid,
            lesson,
            promptPreview: stripTexToPlainVietnameseV52(String(r.prompt_tex ?? ""), 160),
            similarity: Math.round(sim * 1000) / 1000,
            seoPath: `/cau-hoi/${buildPublicQuestionSeoSlugV52(qid, lesson, String(r.prompt_tex ?? ""))}`,
            hasVideo1080p: Boolean(r.sv_id),
          });
        }
      }
    } catch {
      // ignore
    }
  }

  candidates.sort((a, b) => b.similarity - a.similarity);
  const top3Similar = candidates.slice(0, 3);
  const bestSimilarity = top3Similar[0]?.similarity ?? 0;

  // 2. Nếu độ khớp < 0.65 (câu dạng mới chưa có trong kho), tự động chưng cất vào Radar Dạng Toán Mới & đếm độ hot!
  let queuedToNewQuestionRadar = false;
  let demandCount = 0;
  if (bestSimilarity < 0.65) {
    queuedToNewQuestionRadar = true;
    const fp = computeMathQuestionFingerprintV54(promptText);
    const dev = String(input.deviceSessionId || "anon").trim().slice(0, 64);
    const existing = sqlite
      .prepare("SELECT demand_count, distinct_devices_json FROM student_question_demand_radar_v54 WHERE fingerprint = ? LIMIT 1")
      .get(fp) as any;

    if (!existing) {
      demandCount = 1;
      sqlite
        .prepare(
          `INSERT INTO student_question_demand_radar_v54
           (fingerprint, subject_code, grade_label, sample_prompt, best_similarity, demand_count, distinct_devices_json, status, first_asked_at_ms, last_asked_at_ms)
           VALUES (?, ?, ?, ?, ?, 1, ?, 'PENDING_CURATION', ?, ?)`,
        )
        .run(
          fp,
          String(input.subjectCode || "TOAN").toUpperCase(),
          String(input.gradeLabel || "Lớp 12"),
          promptText.slice(0, 600),
          bestSimilarity,
          JSON.stringify([dev]),
          nowMs,
          nowMs,
        );
    } else {
      let devs: string[] = [];
      try {
        devs = JSON.parse(String(existing.distinct_devices_json || "[]"));
      } catch {
        devs = [];
      }
      if (!devs.includes(dev)) devs.push(dev);
      demandCount = Math.max(Number(existing.demand_count || 1) + 1, devs.length);
      const nextStatus = devs.length >= 10 || demandCount >= 15 ? "HOT_PRIORITY_BATCH" : "PENDING_CURATION";
      sqlite
        .prepare(
          `UPDATE student_question_demand_radar_v54
           SET demand_count = ?, distinct_devices_json = ?, status = ?, last_asked_at_ms = ?
           WHERE fingerprint = ?`,
        )
        .run(demandCount, JSON.stringify(devs.slice(0, 200)), nextStatus, nowMs, fp);
    }
  }

  return {
    ok: true as const,
    bestSimilarity,
    top3SimilarQuestions: top3Similar,
    queuedToNewQuestionRadar,
    demandCount,
  };
}
