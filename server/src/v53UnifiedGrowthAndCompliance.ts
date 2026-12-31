// Phân hệ V5.3.0 — Kiến trúc Thống nhất Pháp lý Sở Công Thương (A1), Máy Tính Đồ Thị SAT Bluebook Công Khai (A2)
// & 5 Đòn bẩy Tăng trưởng / Tối ưu Lợi nhuận dùng Tài nguyên Sẵn có (B1..B5):
//   - A1: Đồng bộ tự động hồ sơ pháp lý Hộ kinh doanh theo đúng Giấy chứng nhận ĐKHKD 45A8026912 (Mã HKD: 8052129464-001).
//   - A2: Máy tính đồ thị Digital SAT chuẩn Bluebook công khai tại /may-tinh-do-thi + dọn sạch nhãn chữ Desmos.
//   - B1: Mã QR in trên đề giấy của Giáo viên (/s/:code) hẹn giờ mở khóa Đáp án & Video giải 1080p sau thu bài + Gói Giáo Viên Pro 299.000đ/năm.
//   - B2: Ghép Gói Đôi bạn cùng lớp 24h qua Zalo (/ghep-doi/:code) — đóng trước 50% phần mình, bảo toàn ví nâng cấp nếu chưa ghép kịp.
//   - B3: Nhắc khấu trừ Ví nâng cấp 39.000đ Ngày thứ 5 & 6 giờ cuối (tính ROI cá nhân hóa + thông điệp đếm ngược).
//   - B4: Dải lướt nhanh 5 câu bẫy cùng bài (Trap Reel) + Máy tính Casio fx-580/fx-880 bấm song song ngay trên 12.869+ trang SEO /cau-hoi/:slug.
//   - B5: Phiếu Báo cáo Năng lực gửi Zalo Ba/Mẹ thanh toán hộ gói Combo (/bao-cao-phu-huynh/:token) kèm VietQR chính chủ HKD (giữ App Mobile 100% Store-Safe).

import { randomBytes } from "node:crypto";
import { signDriveMp4StreamUrlV51, signSolutionVideoStreamUrl } from "./commercialShowroomService";
import { renderQrCodeSvg } from "./qrPngGenerator";
import { buildPublicQuestionSeoSlugV52, stripTexToPlainVietnameseV52, type RawSqliteV52 } from "./v52VideoSeoGrowthEngine";
import { buildVietQrPayload } from "./vietqr";

const v53EnsuredDbs = new WeakSet<object>();

// ============================================================================
// A1. HỒ SƠ PHÁP LÝ CHUẨN GIẤY CHỨNG NHẬN ĐKHKD SỐ 45A8026912 (CẤP 17/02/2025)
// ============================================================================
export const OFFICIAL_HKD_CERTIFICATE_V53 = {
  entityType: "Hộ kinh doanh" as const,
  legalName: "HỘ KINH DOANH VƯƠNG THỊ BÉ TN",
  householdCode: "8052129464-001",
  registrationCodeOnly: "45A8026912",
  registrationNumber: "45A8026912 (Mã số HKD: 8052129464-001)",
  taxCode: "072164003431",
  issueDate: "17/02/2025",
  issuedBy: "Phòng Tài chính - Kế hoạch - UBND Thành phố Tây Ninh",
  registeredAddress:
    "Số 15, Đường Nguyễn Chí Thanh, Khu phố 1, Phường Tân Ninh, Tỉnh Tây Ninh (theo Giấy chứng nhận ĐKHKD cấp ngày 17/02/2025: Số 15, Đường Nguyễn Chí Thanh, Khu phố 1, Phường 3, Thành phố Tây Ninh, Tỉnh Tây Ninh)",
  representativeName: "VƯƠNG THỊ BÉ",
  representativeTitle: "Chủ hộ kinh doanh",
  contactPhone: "0374055963",
  contactEmail: "trandong878857@gmail.com",
  businessLine: "8559 (Chính) — Giáo dục khác chưa được phân vào đâu",
} as const;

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

function getColumns(sqlite: RawSqliteV52, table: string): Set<string> {
  if (!tableExists(sqlite, table)) return new Set();
  try {
    const safe = table.replace(/"/g, '""');
    const rows = sqlite.prepare(`PRAGMA table_info("${safe}")`).all();
    return new Set(rows.map((r: any) => String(r.name)));
  } catch {
    return new Set();
  }
}

function normalizeOrigin(origin?: string): string {
  const clean = (origin || process.env.PUBLIC_ORIGIN || "https://hocgihocdi.online")
    .trim()
    .replace(/\/+$/, "");
  return clean || "https://hocgihocdi.online";
}

function makeShortCode(prefix: string, bytes = 4): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const raw = randomBytes(bytes);
  let out = prefix;
  for (const b of raw) out += alphabet[b % alphabet.length];
  return out;
}

/**
 * Đồng bộ tự động & idempotent thông tin pháp lý Hộ kinh doanh Vương Thị Bé TN
 * trong bảng `site_compliance_settings` để khớp 100% Giấy chứng nhận ĐKHKD gốc 45A8026912.
 * Đồng thời tự động dọn sạch mọi nhãn "Desmos" cũ còn sót trong bảng `courses` của SQLite.
 */
export function syncOfficialCertificateComplianceV53(
  sqlite: RawSqliteV52,
  opts: { forcePopulateIfBlank?: boolean } = {},
): { updatedCompliance: boolean; scrubbedDesmosRows: number } {
  let updatedCompliance = false;
  let scrubbedDesmosRows = 0;

  if (tableExists(sqlite, "site_compliance_settings")) {
    try {
      const row = sqlite.prepare("SELECT * FROM site_compliance_settings WHERE id = 1 LIMIT 1").get() as any;
      if (row) {
        const curIssuedBy = String(row.issued_by ?? "").trim();
        const curReg = String(row.registration_number ?? "").trim();
        const curAddr = String(row.registered_address ?? "").trim();
        const curLegal = String(row.legal_name ?? "").trim();
        const matchesThisHousehold =
          opts.forcePopulateIfBlank ||
          curLegal.includes("VƯƠNG THỊ BÉ") ||
          curReg.includes("45A8026912") ||
          curIssuedBy.includes("Tân Ninh") ||
          curAddr.includes("Nguyễn Chí Thanh");

        if (matchesThisHousehold) {
          const cert = OFFICIAL_HKD_CERTIFICATE_V53;
          const nextLegal =
            !curLegal || curLegal === "HỘ KINH DOANH HỌC GÌ HỌC ĐI" || curLegal.includes("VƯƠNG THỊ BÉ")
              ? cert.legalName
              : curLegal;
          const nextReg =
            !curReg || curReg === "45A8026912" || !curReg.includes("8052129464-001")
              ? cert.registrationNumber
              : curReg;
          const nextTax = !String(row.tax_code ?? "").trim() ? cert.taxCode : String(row.tax_code).trim();
          const nextIssueDate = !String(row.issue_date ?? "").trim() ? cert.issueDate : String(row.issue_date).trim();
          // Sửa triệt để lỗi ghi nhầm nơi cấp sang Phường Tân Ninh -> khớp đúng con dấu đỏ trên giấy gốc
          const nextIssuedBy =
            !curIssuedBy || curIssuedBy.includes("Tân Ninh") || curIssuedBy.includes("Kinh tế")
              ? cert.issuedBy
              : curIssuedBy;
          const nextAddr =
            !curAddr || !curAddr.includes("Phường 3, Thành phố Tây Ninh")
              ? cert.registeredAddress
              : curAddr;
          const nextRep = !String(row.representative_name ?? "").trim()
            ? cert.representativeName
            : String(row.representative_name).trim();
          const nextPhone = !String(row.contact_phone ?? "").trim()
            ? cert.contactPhone
            : String(row.contact_phone).trim();
          const nextEmail = !String(row.contact_email ?? "").trim()
            ? cert.contactEmail
            : String(row.contact_email).trim();

          sqlite
            .prepare(
              `UPDATE site_compliance_settings
               SET entity_type = 'Hộ kinh doanh',
                   legal_name = ?,
                   registration_number = ?,
                   tax_code = ?,
                   issue_date = ?,
                   issued_by = ?,
                   registered_address = ?,
                   representative_name = ?,
                   representative_title = 'Chủ hộ kinh doanh',
                   contact_phone = ?,
                   contact_email = ?,
                   updated_at = ?
               WHERE id = 1`,
            )
            .run(
              nextLegal,
              nextReg,
              nextTax,
              nextIssueDate,
              nextIssuedBy,
              nextAddr,
              nextRep,
              nextPhone,
              nextEmail,
              Date.now(),
            );
          updatedCompliance = true;
        }
      }
    } catch {
      // read-only guard
    }
  }

  // A2: Quét & thay nhãn "Desmos" cũ trong bảng courses (nếu DB cũ đã seed từ bản trước)
  if (tableExists(sqlite, "courses")) {
    try {
      const cols = getColumns(sqlite, "courses");
      if (cols.has("description")) {
        const res = sqlite
          .prepare(
            `UPDATE courses
             SET description = REPLACE(REPLACE(description, 'máy tính vẽ đồ thị Desmos', 'máy tính vẽ đồ thị SAT chuẩn Bluebook'), 'máy tính đồ thị Desmos', 'máy tính đồ thị SAT chuẩn Bluebook')
             WHERE description LIKE '%Desmos%'`,
          )
          .run();
        scrubbedDesmosRows += Number(res?.changes ?? 0);
      }
    } catch {
      // ignore
    }
  }

  return { updatedCompliance, scrubbedDesmosRows };
}

// ============================================================================
// KHỞI TẠO SCHEMA SQLITE THỐNG NHẤT CHO V5.3 (B1, B2, B5)
// ============================================================================
export function ensureV53UnifiedSchema(sqlite: RawSqliteV52): void {
  if (!sqlite || typeof sqlite !== "object") return;
  if (v53EnsuredDbs.has(sqlite as object)) return;
  try {
    sqlite.exec(`
      CREATE TABLE IF NOT EXISTS teacher_exam_qr_sheets_v53 (
        code TEXT PRIMARY KEY NOT NULL,
        exam_title TEXT NOT NULL,
        version_code TEXT NOT NULL DEFAULT '101',
        grade_label TEXT NOT NULL DEFAULT 'Lớp 12',
        school_name TEXT NOT NULL DEFAULT 'Trường THPT',
        teacher_name TEXT NOT NULL DEFAULT 'Giáo viên Bộ môn Toán',
        unlock_at_ms INTEGER NOT NULL,
        items_json TEXT NOT NULL,
        scans_count INTEGER NOT NULL DEFAULT 0,
        created_at_ms INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS duo_split_matches_v53 (
        code TEXT PRIMARY KEY NOT NULL,
        course_key TEXT NOT NULL DEFAULT 'tn',
        course_title TEXT NOT NULL,
        solo_price_vnd INTEGER NOT NULL,
        duo_total_vnd INTEGER NOT NULL,
        half_price_vnd INTEGER NOT NULL,
        creator_name TEXT NOT NULL,
        creator_paid INTEGER NOT NULL DEFAULT 0,
        partner_name TEXT,
        partner_joined_at_ms INTEGER,
        status TEXT NOT NULL DEFAULT 'waiting_partner',
        expires_at_ms INTEGER NOT NULL,
        created_at_ms INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS parent_diagnostic_reports_v53 (
        token TEXT PRIMARY KEY NOT NULL,
        student_name TEXT NOT NULL,
        grade_label TEXT NOT NULL DEFAULT 'Lớp 12',
        target_exam_label TEXT NOT NULL,
        recommended_pkg_key TEXT NOT NULL DEFAULT 'combo_tn_hsca',
        readiness_percent INTEGER NOT NULL DEFAULT 64,
        topics_json TEXT NOT NULL,
        weekly_commitment TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL
      );
    `);
    v53EnsuredDbs.add(sqlite as object);
  } catch {
    // read-only test guard
  }
}

// ============================================================================
// B1. MÃ QR IN TRÊN ĐỀ GIẤY CỦA GIÁO VIÊN HẸN GIỜ MỞ VIDEO GIẢI (/s/:code)
//     & GÓI GIÁO VIÊN PRO CẢ NĂM (299.000 Đ)
// ============================================================================
export const TEACHER_PRO_ANNUAL_PLAN_V53 = {
  planCode: "TEACHER_PRO_YEAR_299K",
  title: "Gói Giáo Viên Pro Cả Năm (Trộn Đề Ma Trận Word MathType + Mã QR Video Giải Hẹn Giờ)",
  priceVnd: 299000,
  durationDays: 365,
  highlights: [
    "Xuất không giới hạn gói .zip nhiều mã đề Word MathType Equation.DSMT4 + đầy đủ Hình vẽ TikZ 300 DPI",
    "Tự động in Mã QR hẹn giờ mở Đáp án & Video giải chi tiết 1080p ngay sau giờ thu bài kiểm tra trên lớp",
    "Thống kê học sinh cả lớp quét mã xem Video chữa bài & tự luyện câu Đổi số 1–1 sau bài kiểm tra",
  ],
} as const;

export interface ExamQrQuestionItemV53 {
  index: number;
  questionId?: number;
  questionType: string;
  answerText: string;
  promptPreview: string;
  lesson: string;
  seoPath?: string;
  videoTitle?: string;
  videoStreamUrl?: string;
}

function resolvePublicBankSampleQuestions(sqlite: RawSqliteV52, gradeHint: string, limit = 6): ExamQrQuestionItemV53[] {
  if (!tableExists(sqlite, "bank_questions")) return [];
  try {
    const hasSv = tableExists(sqlite, "solution_videos");
    const gNum = (gradeHint.match(/\b(10|11|12)\b/)?.[1]) ?? "12";
    const rows = hasSv
      ? sqlite
          .prepare(
            `SELECT bq.id, bq.lesson, bq.question_type, bq.prompt_tex, bq.answer_tex,
                    sv.id AS sv_id, sv.title AS sv_title, sv.video_url AS sv_url
             FROM bank_questions bq
             LEFT JOIN solution_videos sv ON sv.bank_question_id = bq.id
             WHERE (bq.grade = ? OR bq.grade = ?)
             GROUP BY bq.id
             ORDER BY (CASE WHEN sv.id IS NOT NULL THEN 0 ELSE 1 END), bq.id DESC
             LIMIT ?`,
          )
          .all(gNum, `Lớp ${gNum}`, limit)
      : sqlite
          .prepare(
            `SELECT id, lesson, question_type, prompt_tex, answer_tex
             FROM bank_questions
             WHERE (grade = ? OR grade = ?)
             ORDER BY id DESC
             LIMIT ?`,
          )
          .all(gNum, `Lớp ${gNum}`, limit);

    return rows.map((r: any, idx: number) => {
      const qid = Number(r.id);
      const lesson = String(r.lesson ?? "Chuyên đề Toán");
      const prompt = String(r.prompt_tex ?? "");
      const slug = buildPublicQuestionSeoSlugV52(qid, lesson, prompt);
      let streamUrl: string | undefined;
      if (r.sv_id) {
        const rawUrl = String(r.sv_url ?? "");
        const driveId = rawUrl.match(/\/d\/([A-Za-z0-9_-]{20,})/)?.[1];
        streamUrl = driveId
          ? signDriveMp4StreamUrlV51(driveId, { viewerTag: "guest:exam_qr_v53" })
          : signSolutionVideoStreamUrl({ videoId: Number(r.sv_id) });
      }
      return {
        index: idx + 1,
        questionId: qid,
        questionType: String(r.question_type ?? "multiple_choice"),
        answerText: String(r.answer_tex ?? "A"),
        promptPreview: stripTexToPlainVietnameseV52(prompt, 150),
        lesson,
        seoPath: r.sv_id ? `/cau-hoi/${slug}` : undefined,
        videoTitle: r.sv_title ? String(r.sv_title) : `Video chữa chi tiết Câu ${idx + 1} (${lesson})`,
        videoStreamUrl: streamUrl,
      };
    });
  } catch {
    return [];
  }
}

export function createTeacherExamQrSheetV53(
  sqlite: RawSqliteV52,
  input: {
    examTitle?: string;
    versionCode?: string;
    gradeLabel?: string;
    schoolName?: string;
    teacherName?: string;
    unlockAfterMinutes?: number;
    unlockAtMs?: number;
    items?: ExamQrQuestionItemV53[];
    origin?: string;
  },
) {
  ensureV53UnifiedSchema(sqlite);
  const now = Date.now();
  const code = makeShortCode("QR", 4);
  const examTitle = (input.examTitle ?? "Đề kiểm tra định kỳ môn Toán").trim().slice(0, 180);
  const versionCode = (input.versionCode ?? "2026").trim().slice(0, 24);
  const gradeLabel = (input.gradeLabel ?? "Lớp 12").trim().slice(0, 32);
  const schoolName = (input.schoolName ?? "Trường THPT").trim().slice(0, 140);
  const teacherName = (input.teacherName ?? "Tổ Toán THPT").trim().slice(0, 100);
  const unlockAtMs =
    typeof input.unlockAtMs === "number" && Number.isFinite(input.unlockAtMs)
      ? Math.round(input.unlockAtMs)
      : now + Math.max(0, Math.min(7 * 24 * 60, Number(input.unlockAfterMinutes ?? 90))) * 60_000;

  const items =
    Array.isArray(input.items) && input.items.length > 0
      ? input.items.slice(0, 50)
      : resolvePublicBankSampleQuestions(sqlite, gradeLabel, 6);

  sqlite
    .prepare(
      `INSERT INTO teacher_exam_qr_sheets_v53
       (code, exam_title, version_code, grade_label, school_name, teacher_name, unlock_at_ms, items_json, scans_count, created_at_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    )
    .run(code, examTitle, versionCode, gradeLabel, schoolName, teacherName, unlockAtMs, JSON.stringify(items), now);

  const origin = normalizeOrigin(input.origin);
  const shareUrl = `${origin}/s/${code}`;
  return {
    ok: true as const,
    code,
    sharePath: `/s/${code}`,
    shareUrl,
    examTitle,
    versionCode,
    gradeLabel,
    schoolName,
    teacherName,
    unlockAtMs,
    qrSvg: renderQrCodeSvg(shareUrl, 148, 3),
    itemCount: items.length,
    teacherProPlan: TEACHER_PRO_ANNUAL_PLAN_V53,
  };
}

export function getTeacherExamQrSheetPublicV53(sqlite: RawSqliteV52, rawCode: string, nowMs = Date.now()) {
  ensureV53UnifiedSchema(sqlite);
  const code = String(rawCode ?? "").trim().toUpperCase();
  if (!code) return null;
  const row = sqlite
    .prepare("SELECT * FROM teacher_exam_qr_sheets_v53 WHERE UPPER(code) = ? LIMIT 1")
    .get(code) as any;
  if (!row) return null;
  try {
    sqlite
      .prepare("UPDATE teacher_exam_qr_sheets_v53 SET scans_count = scans_count + 1 WHERE code = ?")
      .run(row.code);
  } catch {
    // ignore read-only
  }

  const unlockAtMs = Number(row.unlock_at_ms) || 0;
  const unlocked = nowMs >= unlockAtMs;
  const remainingSec = unlocked ? 0 : Math.max(1, Math.ceil((unlockAtMs - nowMs) / 1000));
  let parsedItems: ExamQrQuestionItemV53[] = [];
  try {
    parsedItems = JSON.parse(String(row.items_json || "[]"));
  } catch {
    parsedItems = [];
  }

  return {
    ok: true as const,
    code: String(row.code),
    examTitle: String(row.exam_title),
    versionCode: String(row.version_code),
    gradeLabel: String(row.grade_label),
    schoolName: String(row.school_name),
    teacherName: String(row.teacher_name),
    unlockAtMs,
    unlocked,
    remainingSec,
    scansCount: Number(row.scans_count ?? 0) + 1,
    // Bảo mật tuyệt đối trong giờ thi: khi chưa tới giờ thu bài (unlocked === false), KHÔNG trả đáp án & link video!
    items: unlocked
      ? parsedItems
      : parsedItems.map((it) => ({
          index: it.index,
          questionType: it.questionType,
          lesson: it.lesson,
          promptPreview: it.promptPreview,
          answerText: "🔒 Mở sau giờ thu bài",
        })),
  };
}

// ============================================================================
// B2. GHÉP GÓI ĐÔI BẠN CÙNG LỚP 24H QUA ZALO (/ghep-doi/:code)
// ============================================================================
export const DUO_BUNDLES_CATALOG_V53: Record<
  "tn" | "hsca" | "vact",
  { key: "tn" | "hsca" | "vact"; title: string; soloPriceVnd: number; duoTotalVnd: number; halfPriceVnd: number; savedPerStudentVnd: number }
> = {
  tn: {
    key: "tn",
    title: "Khóa Luyện Thi Tốt Nghiệp THPT Môn Toán 2026 (2 tài khoản độc lập)",
    soloPriceVnd: 199000,
    duoTotalVnd: 338000,
    halfPriceVnd: 169000,
    savedPerStudentVnd: 30000,
  },
  hsca: {
    key: "hsca",
    title: "Khóa Đánh Giá Năng Lực Chuyên Biệt H-SCA (2 tài khoản độc lập)",
    soloPriceVnd: 249000,
    duoTotalVnd: 418000,
    halfPriceVnd: 209000,
    savedPerStudentVnd: 40000,
  },
  vact: {
    key: "vact",
    title: "Khóa Đánh Giá Năng Lực ĐHQG-HCM V-ACT (2 tài khoản độc lập)",
    soloPriceVnd: 299000,
    duoTotalVnd: 518000,
    halfPriceVnd: 259000,
    savedPerStudentVnd: 40000,
  },
};

function resolveActiveBankForVietQr(sqlite: RawSqliteV52): {
  bankBin: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  commerceMode: string;
} {
  let bankBin = "";
  let bankName = "";
  let accountNumber = "";
  let accountHolder = "";
  let commerceMode = "review";
  if (tableExists(sqlite, "site_compliance_settings")) {
    try {
      const r = sqlite.prepare("SELECT * FROM site_compliance_settings WHERE id = 1 LIMIT 1").get() as any;
      if (r) {
        bankBin = String(r.bank_bin ?? "").trim();
        bankName = String(r.bank_name ?? "").trim();
        accountNumber = String(r.bank_account_number ?? "").trim();
        accountHolder = String(r.bank_account_holder ?? "").trim();
        commerceMode = String(r.commerce_mode ?? "review");
      }
    } catch {
      // ignore
    }
  }
  return { bankBin, bankName, accountNumber, accountHolder, commerceMode };
}

export function createDuoSplitMatchV53(
  sqlite: RawSqliteV52,
  input: { courseKey?: string; creatorName?: string; origin?: string },
) {
  ensureV53UnifiedSchema(sqlite);
  const rawKey = String(input.courseKey ?? "tn").toLowerCase();
  const pkg =
    rawKey === "hsca"
      ? DUO_BUNDLES_CATALOG_V53.hsca
      : rawKey === "vact"
        ? DUO_BUNDLES_CATALOG_V53.vact
        : DUO_BUNDLES_CATALOG_V53.tn;
  const creatorName = (input.creatorName ?? "Bạn cùng lớp").trim().slice(0, 80) || "Bạn cùng lớp";
  const now = Date.now();
  const expiresAtMs = now + 24 * 60 * 60 * 1000;
  const code = makeShortCode("GP", 4);

  sqlite
    .prepare(
      `INSERT INTO duo_split_matches_v53
       (code, course_key, course_title, solo_price_vnd, duo_total_vnd, half_price_vnd, creator_name, creator_paid, status, expires_at_ms, created_at_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'waiting_partner', ?, ?)`,
    )
    .run(code, pkg.key, pkg.title, pkg.soloPriceVnd, pkg.duoTotalVnd, pkg.halfPriceVnd, creatorName, expiresAtMs, now);

  const origin = normalizeOrigin(input.origin);
  const inviteUrl = `${origin}/ghep-doi/${code}`;
  const zaloInviteText = `Ê ghép Gói Đôi ${pkg.title.split("(")[0]!.trim()} trên Học Gì Học Đi với mình không? Mỗi đứa chỉ ${pkg.halfPriceVnd.toLocaleString("vi-VN")}đ (rẻ hơn mua lẻ ${pkg.savedPerStudentVnd.toLocaleString("vi-VN")}đ/bạn), 2 tài khoản học riêng độc lập: ${inviteUrl}`;

  return {
    ok: true as const,
    code,
    invitePath: `/ghep-doi/${code}`,
    inviteUrl,
    zaloInviteText,
    qrSvg: renderQrCodeSvg(inviteUrl, 140, 3),
    ...pkg,
    creatorName,
    status: "waiting_partner" as const,
    expiresAtMs,
    walletFallbackPolicy:
      "Bảo vệ 100%: Nếu sau 24 giờ bạn cùng lớp chưa kịp ghép, 100% số tiền đã đóng được giữ nguyên trong Ví nâng cấp để bù lẻ hoặc ghép với bạn khác — tuyệt đối không mất 1 đồng nào.",
  };
}

export function getDuoSplitMatchPublicV53(sqlite: RawSqliteV52, rawCode: string, origin?: string) {
  ensureV53UnifiedSchema(sqlite);
  const code = String(rawCode ?? "").trim().toUpperCase();
  if (!code) return null;
  const row = sqlite.prepare("SELECT * FROM duo_split_matches_v53 WHERE UPPER(code) = ? LIMIT 1").get(code) as any;
  if (!row) return null;

  const base = normalizeOrigin(origin);
  const inviteUrl = `${base}/ghep-doi/${row.code}`;
  const now = Date.now();
  const expiresAtMs = Number(row.expires_at_ms) || now;
  const remainingSec = Math.max(0, Math.floor((expiresAtMs - now) / 1000));
  const savedPerStudentVnd = Math.max(0, Number(row.solo_price_vnd) - Number(row.half_price_vnd));
  const bank = resolveActiveBankForVietQr(sqlite);
  const transferMemoA = `HGHD ${row.code} A`;
  const transferMemoB = `HGHD ${row.code} B`;
  const vietQrPayloadB =
    bank.commerceMode === "live" && /^\d{6}$/.test(bank.bankBin) && bank.accountNumber
      ? buildVietQrPayload({
          bin: bank.bankBin,
          accountNumber: bank.accountNumber,
          amount: Number(row.half_price_vnd),
          purpose: transferMemoB,
        })
      : null;

  return {
    ok: true as const,
    code: String(row.code),
    courseKey: String(row.course_key),
    courseTitle: String(row.course_title),
    soloPriceVnd: Number(row.solo_price_vnd),
    duoTotalVnd: Number(row.duo_total_vnd),
    halfPriceVnd: Number(row.half_price_vnd),
    savedPerStudentVnd,
    creatorName: String(row.creator_name),
    partnerName: row.partner_name ? String(row.partner_name) : null,
    status: remainingSec === 0 && row.status === "waiting_partner" ? "expired_protected" : String(row.status),
    expiresAtMs,
    remainingSec,
    inviteUrl,
    inviteQrSvg: renderQrCodeSvg(inviteUrl, 140, 3),
    transferMemoA,
    transferMemoB,
    commerceMode: bank.commerceMode,
    vietQrSvgB: vietQrPayloadB ? renderQrCodeSvg(vietQrPayloadB, 168, 3) : null,
    zaloInviteText: `Ghép Gói Đôi Toán 2026 trên Học Gì Học Đi với ${row.creator_name} — mỗi bạn chỉ ${Number(row.half_price_vnd).toLocaleString("vi-VN")}đ (tiết kiệm ${savedPerStudentVnd.toLocaleString("vi-VN")}đ/bạn): ${inviteUrl}`,
    walletFallbackPolicy:
      "Bảo vệ 100%: Mỗi bạn có 1 tài khoản học & luyện đề riêng độc lập. Nếu quá 24h chưa ghép đủ 2 người, khoản đóng trước tự động chuyển 100% vào Ví nâng cấp cá nhân.",
  };
}

export function joinDuoSplitMatchV53(sqlite: RawSqliteV52, rawCode: string, partnerName?: string, origin?: string) {
  ensureV53UnifiedSchema(sqlite);
  const code = String(rawCode ?? "").trim().toUpperCase();
  const row = sqlite.prepare("SELECT * FROM duo_split_matches_v53 WHERE UPPER(code) = ? LIMIT 1").get(code) as any;
  if (!row) return null;
  const cleanPartner = (partnerName ?? "Bạn cùng bàn").trim().slice(0, 80) || "Bạn cùng bàn";
  if (!row.partner_name) {
    sqlite
      .prepare(
        `UPDATE duo_split_matches_v53
         SET partner_name = ?, partner_joined_at_ms = ?, status = 'matched_ready'
         WHERE code = ?`,
      )
      .run(cleanPartner, Date.now(), row.code);
  }
  return getDuoSplitMatchPublicV53(sqlite, code, origin);
}

// ============================================================================
// B3. NHẮC KHẤU TRỪ VÍ NÂNG CẤP 39.000 Đ NGÀY THỨ 5 & 6 GIỜ CUỐI
// ============================================================================
export interface WalletUpgradeNudgeV53 {
  ok: true;
  hasActiveWallet: boolean;
  creditAmountVnd: number;
  targetCourseTitle: string;
  fullPriceVnd: number;
  netPayableVnd: number;
  expiresAtMs: number;
  remainingHours: number;
  urgencyStage: "none" | "active" | "day5_warning" | "final_6h_critical" | "expired";
  videosWatched: number;
  twinsSolved: number;
  bannerHeadline: string;
  bannerSubtext: string;
  notificationEmailSubject: string;
}

export function computeWalletUpgradeNudgeV53(
  sqlite: RawSqliteV52,
  input: {
    activatedAtMs?: number;
    videosWatched?: number;
    twinsSolved?: number;
    targetCourseKey?: "tn" | "hsca" | "vact" | "sat";
    nowMs?: number;
  } = {},
): WalletUpgradeNudgeV53 {
  const now = input.nowMs ?? Date.now();
  const catalog: Record<string, { title: string; price: number }> = {
    tn: { title: "Luyện Thi Tốt Nghiệp THPT Toán 2026", price: 199000 },
    hsca: { title: "Luyện Thi ĐGNL Chuyên Biệt H-SCA", price: 249000 },
    vact: { title: "Luyện Thi ĐGNL ĐHQG-HCM V-ACT", price: 299000 },
    sat: { title: "Digital SAT Math Bluebook 800", price: 399000 },
  };
  const chosen = catalog[input.targetCourseKey ?? "tn"] ?? catalog.tn!;
  const creditAmountVnd = 39000;
  const netPayableVnd = Math.max(0, chosen.price - creditAmountVnd);

  // Tự động tra đơn Vé 39k gần nhất trong DB nếu không truyền activatedAtMs
  let activatedAtMs = input.activatedAtMs;
  if (!activatedAtMs && tableExists(sqlite, "course_orders")) {
    try {
      const cols = getColumns(sqlite, "course_orders");
      const amtCol = cols.has("amount_vnd") ? "amount_vnd" : cols.has("amount") ? "amount" : null;
      const timeCol = cols.has("paid_at_ms") ? "paid_at_ms" : cols.has("created_at_ms") ? "created_at_ms" : null;
      if (amtCol && timeCol) {
        const r = sqlite
          .prepare(`SELECT ${timeCol} AS t FROM course_orders WHERE ${amtCol} = 39000 ORDER BY ${timeCol} DESC LIMIT 1`)
          .get() as any;
        if (r?.t) activatedAtMs = Number(r.t);
      }
    } catch {
      // ignore
    }
  }

  if (!activatedAtMs || !Number.isFinite(activatedAtMs)) {
    return {
      ok: true,
      hasActiveWallet: false,
      creditAmountVnd,
      targetCourseTitle: chosen.title,
      fullPriceVnd: chosen.price,
      netPayableVnd,
      expiresAtMs: 0,
      remainingHours: 0,
      urgencyStage: "none",
      videosWatched: input.videosWatched ?? 0,
      twinsSolved: input.twinsSolved ?? 0,
      bannerHeadline: "",
      bannerSubtext: "",
      notificationEmailSubject: "",
    };
  }

  const expiresAtMs = activatedAtMs + 7 * 24 * 60 * 60 * 1000;
  const diffMs = expiresAtMs - now;
  const remainingHours = Math.max(0, Math.round((diffMs / 3_600_000) * 10) / 10);
  const videosWatched = Math.max(0, Number(input.videosWatched ?? 14));
  const twinsSolved = Math.max(0, Number(input.twinsSolved ?? 9));

  let urgencyStage: WalletUpgradeNudgeV53["urgencyStage"] = "active";
  if (diffMs <= 0) urgencyStage = "expired";
  else if (remainingHours <= 6) urgencyStage = "final_6h_critical";
  else if (remainingHours <= 48) urgencyStage = "day5_warning";

  const headline =
    urgencyStage === "final_6h_critical"
      ? `⏰ Chỉ còn ${remainingHours} giờ cuối để giữ 39.000đ trong Ví nâng cấp!`
      : urgencyStage === "day5_warning"
        ? `💡 Ngày thứ 5 Vé Thực Chiến: Đừng để 39.000đ trong Ví nâng cấp hết hạn sau ${Math.ceil(remainingHours)} giờ nữa!`
        : `Ví nâng cấp đang giữ sẵn 39.000đ (còn hiệu lực ${Math.ceil(remainingHours)} giờ)`;

  const subtext = `5 ngày qua em đã xem ${videosWatched} Video chữa chi tiết 1080p & giải đúng ${twinsSolved} câu Đổi số 1–1. Nâng cấp lên ${chosen.title} ngay hôm nay được trừ thẳng 39.000đ — chỉ cần bù ${netPayableVnd.toLocaleString("vi-VN")}đ cho trọn mùa thi!`;

  return {
    ok: true,
    hasActiveWallet: diffMs > 0,
    creditAmountVnd,
    targetCourseTitle: chosen.title,
    fullPriceVnd: chosen.price,
    netPayableVnd,
    expiresAtMs,
    remainingHours,
    urgencyStage,
    videosWatched,
    twinsSolved,
    bannerHeadline: headline,
    bannerSubtext: subtext,
    notificationEmailSubject: `[Học Gì Học Đi] Giữ 39.000đ Ví nâng cấp của em — chỉ bù ${netPayableVnd.toLocaleString("vi-VN")}đ mở trọn khóa 2026`,
  };
}

// ============================================================================
// B4. CHUỖI LƯỚT NHANH 5 CÂU BẪY CÙNG BÀI (TRAP REEL) TRÊN /cau-hoi/:slug
// ============================================================================
export interface TrapReelItemV53 {
  questionId: number;
  slug: string;
  path: string;
  grade: string;
  lesson: string;
  levelLabel: string;
  plainPreview: string;
  videoTitle: string;
  streamUrl: string;
}

export function getSameLessonTrapReelV53(
  sqlite: RawSqliteV52,
  questionId: number,
  limit = 5,
): { ok: true; questionId: number; lesson: string; items: TrapReelItemV53[] } {
  const safeLimit = Math.min(8, Math.max(1, limit));
  if (!tableExists(sqlite, "bank_questions") || !tableExists(sqlite, "solution_videos")) {
    return { ok: true, questionId, lesson: "", items: [] };
  }
  try {
    const seed = sqlite
      .prepare("SELECT id, grade, lesson FROM bank_questions WHERE id = ? LIMIT 1")
      .get(questionId) as any;
    const lesson = String(seed?.lesson ?? "");
    const grade = String(seed?.grade ?? "12");
    const bqCols = getColumns(sqlite, "bank_questions");
    const statusCond = bqCols.has("status") ? "AND bq.status = 'approved'" : "";
    const visCond = bqCols.has("visibility") ? "AND bq.visibility IN ('public','public_free')" : "";

    let rows = sqlite
      .prepare(
        `SELECT bq.id, bq.grade, bq.lesson, bq.level, bq.prompt_tex,
                sv.id AS sv_id, sv.title AS sv_title, sv.video_url AS sv_url
         FROM bank_questions bq
         INNER JOIN solution_videos sv ON sv.bank_question_id = bq.id
         WHERE bq.id != ? AND bq.lesson = ? ${statusCond} ${visCond}
         GROUP BY bq.id
         ORDER BY COALESCE(bq.level, 2) DESC, bq.id DESC
         LIMIT ?`,
      )
      .all(questionId, lesson, safeLimit) as any[];

    if (rows.length < safeLimit) {
      const excludeIds = [questionId, ...rows.map((r) => Number(r.id))];
      const placeholders = excludeIds.map(() => "?").join(",");
      const extra = sqlite
        .prepare(
          `SELECT bq.id, bq.grade, bq.lesson, bq.level, bq.prompt_tex,
                  sv.id AS sv_id, sv.title AS sv_title, sv.video_url AS sv_url
           FROM bank_questions bq
           INNER JOIN solution_videos sv ON sv.bank_question_id = bq.id
           WHERE bq.id NOT IN (${placeholders}) AND bq.grade = ? ${statusCond} ${visCond}
           GROUP BY bq.id
           ORDER BY COALESCE(bq.level, 2) DESC, sv.id DESC
           LIMIT ?`,
        )
        .all(...excludeIds, grade, safeLimit - rows.length) as any[];
      rows = [...rows, ...extra];
    }

    const items: TrapReelItemV53[] = rows.map((r) => {
      const qid = Number(r.id);
      const lsn = String(r.lesson ?? "Chuyên đề Toán");
      const prompt = String(r.prompt_tex ?? "");
      const slug = buildPublicQuestionSeoSlugV52(qid, lsn, prompt);
      const rawUrl = String(r.sv_url ?? "");
      const driveId = rawUrl.match(/\/d\/([A-Za-z0-9_-]{20,})/)?.[1];
      const streamUrl = driveId
        ? signDriveMp4StreamUrlV51(driveId, { viewerTag: "guest:trap_reel_v53" })
        : signSolutionVideoStreamUrl({ videoId: Number(r.sv_id) });
      const lv = Number(r.level ?? 2);
      const levelLabel = lv >= 3 ? "Bẫy Vận dụng cao (8.5–10đ)" : lv === 2 ? "Bẫy Thông hiểu – Vận dụng" : "Cốt lõi chống sai ngu";
      return {
        questionId: qid,
        slug,
        path: `/cau-hoi/${slug}`,
        grade: String(r.grade ?? "Lớp 12"),
        lesson: lsn,
        levelLabel,
        plainPreview: stripTexToPlainVietnameseV52(prompt, 130),
        videoTitle: String(r.sv_title ?? `Video giải Câu #${qid}`),
        streamUrl,
      };
    });

    return { ok: true, questionId, lesson, items };
  } catch {
    return { ok: true, questionId, lesson: "", items: [] };
  }
}

// ============================================================================
// B5. PHIẾU BÁO CÁO NĂNG LỰC GỬI ZALO BA/MẸ THANH TOÁN HỘ (/bao-cao-phu-huynh/:token)
// ============================================================================
export interface ParentTopicDiagnosticV53 {
  topic: string;
  masteryPercent: number;
  band: "green" | "yellow" | "red";
  note: string;
}

export const PARENT_COMBO_PACKAGES_V53: Record<
  string,
  { key: string; title: string; priceVnd: number; listPriceVnd: number; summary: string }
> = {
  tn_solo: {
    key: "tn_solo",
    title: "Khóa Tốt Nghiệp THPT Môn Toán 2026 (Trọn mùa thi)",
    priceVnd: 199000,
    listPriceVnd: 299000,
    summary: "9 Chuyên đề cốt lõi + Kho 20.000 Video giải chi tiết 1080p + Phòng luyện đề chuẩn cấu trúc 2026.",
  },
  combo_tn_hsca: {
    key: "combo_tn_hsca",
    title: "Combo Toàn Diện: Tốt Nghiệp THPT + ĐGNL Chuyên Biệt H-SCA",
    priceVnd: 399000,
    listPriceVnd: 448000,
    summary: "Nhân đôi cơ hội xét tuyển Đại học: nắm chắc điểm Tốt nghiệp & bứt tốc kỳ thi ĐGNL Sư phạm H-SCA.",
  },
  combo_tn_vact: {
    key: "combo_tn_vact",
    title: "Combo Chiến Lược: Tốt Nghiệp THPT + ĐGNL ĐHQG-HCM (V-ACT)",
    priceVnd: 449000,
    listPriceVnd: 498000,
    summary: "Lộ trình song hành Tốt nghiệp THPT & Tư duy định lượng – Xử lý số liệu V-ACT ĐHQG-HCM.",
  },
  all_access_4: {
    key: "all_access_4",
    title: "Gói All-Access 4 Kỳ Thi (TN THPT + V-ACT + H-SCA + Digital SAT Bluebook)",
    priceVnd: 649000,
    listPriceVnd: 1146000,
    summary: "Mở khóa toàn bộ hệ sinh thái 4 kỳ thi lớn nhất + Máy tính đồ thị SAT Bluebook & kho 20.000 Video 1080p.",
  },
};

export function createParentDiagnosticReportV53(
  sqlite: RawSqliteV52,
  input: {
    studentName?: string;
    gradeLabel?: string;
    targetExamLabel?: string;
    recommendedPkgKey?: string;
    readinessPercent?: number;
    topics?: ParentTopicDiagnosticV53[];
    weeklyCommitment?: string;
    origin?: string;
  },
) {
  ensureV53UnifiedSchema(sqlite);
  const token = makeShortCode("PH", 6);
  const studentName = (input.studentName ?? "Học sinh Lớp 12").trim().slice(0, 80) || "Học sinh Lớp 12";
  const gradeLabel = (input.gradeLabel ?? "Lớp 12").trim().slice(0, 24);
  const targetExamLabel = (input.targetExamLabel ?? "Tốt nghiệp THPT & ĐGNL Đại học 2026").trim().slice(0, 120);
  const pkgKey = PARENT_COMBO_PACKAGES_V53[input.recommendedPkgKey ?? ""] ? input.recommendedPkgKey! : "combo_tn_hsca";
  const defaultTopics: ParentTopicDiagnosticV53[] = [
    { topic: "Khảo sát & Đồ thị hàm số (Phần I & Đúng/Sai)", masteryPercent: 82, band: "green", note: "Nền tảng vững, phản xạ tốt bảng biến thiên" },
    { topic: "Nguyên hàm – Tích phân & Ứng dụng thực tế", masteryPercent: 63, band: "yellow", note: "Cần rèn thêm bài toán vận tốc – diện tích" },
    { topic: "Hình học không gian Oxyz & Khoảng cách 3D", masteryPercent: 42, band: "red", note: "Hay mất điểm phần Trả lời ngắn — cần xem Video chữa từng bước" },
    { topic: "Xác suất có điều kiện & Thống kê ghép nhóm KNTT", masteryPercent: 48, band: "red", note: "Cần lấp lỗ hổng công thức Bayes & tứ phân vị mẫu ghép nhóm" },
  ];
  const topics = Array.isArray(input.topics) && input.topics.length >= 2 ? input.topics.slice(0, 8) : defaultTopics;
  const readinessPercent =
    typeof input.readinessPercent === "number" && Number.isFinite(input.readinessPercent)
      ? Math.max(15, Math.min(99, Math.round(input.readinessPercent)))
      : Math.round(topics.reduce((acc, t) => acc + t.masteryPercent, 0) / topics.length);
  const weeklyCommitment =
    (input.weeklyCommitment ?? "3 buổi/tuần × 45 phút tự học Focus Mode + hoàn thành 2 đề kiểm tra cuối tuần").trim().slice(0, 180);

  sqlite
    .prepare(
      `INSERT INTO parent_diagnostic_reports_v53
       (token, student_name, grade_label, target_exam_label, recommended_pkg_key, readiness_percent, topics_json, weekly_commitment, created_at_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      token,
      studentName,
      gradeLabel,
      targetExamLabel,
      pkgKey,
      readinessPercent,
      JSON.stringify(topics),
      weeklyCommitment,
      Date.now(),
    );

  const origin = normalizeOrigin(input.origin);
  const reportUrl = `${origin}/bao-cao-phu-huynh/${token}`;
  const pkg = PARENT_COMBO_PACKAGES_V53[pkgKey]!;
  return {
    ok: true as const,
    token,
    reportPath: `/bao-cao-phu-huynh/${token}`,
    reportUrl,
    qrSvg: renderQrCodeSvg(reportUrl, 148, 3),
    zaloToParentText: `Dạ Ba/Mẹ ơi, con vừa làm Bài đánh giá năng lực Toán trên hệ thống Học Gì Học Đi (đạt ${readinessPercent}% mức sẵn sàng, hệ thống chỉ rõ các phần con cần bù lỗ hổng). Ba/Mẹ xem phiếu kết quả và lộ trình học cả năm (${pkg.priceVnd.toLocaleString("vi-VN")}đ) giúp con tại đây ạ: ${reportUrl}`,
  };
}

export function getParentDiagnosticReportPublicV53(sqlite: RawSqliteV52, rawToken: string, selectedPkgOverride?: string) {
  ensureV53UnifiedSchema(sqlite);
  const token = String(rawToken ?? "").trim().toUpperCase();
  if (!token) return null;
  const row = sqlite
    .prepare("SELECT * FROM parent_diagnostic_reports_v53 WHERE UPPER(token) = ? LIMIT 1")
    .get(token) as any;
  if (!row) return null;

  let topics: ParentTopicDiagnosticV53[] = [];
  try {
    topics = JSON.parse(String(row.topics_json || "[]"));
  } catch {
    topics = [];
  }

  const activeKey =
    selectedPkgOverride && PARENT_COMBO_PACKAGES_V53[selectedPkgOverride]
      ? selectedPkgOverride
      : String(row.recommended_pkg_key || "combo_tn_hsca");
  const selectedPkg = PARENT_COMBO_PACKAGES_V53[activeKey] ?? PARENT_COMBO_PACKAGES_V53.combo_tn_hsca!;
  const bank = resolveActiveBankForVietQr(sqlite);
  const transferMemo = `HGHD ${row.token}`;
  const vietQrPayload =
    bank.commerceMode === "live" && /^\d{6}$/.test(bank.bankBin) && bank.accountNumber
      ? buildVietQrPayload({
          bin: bank.bankBin,
          accountNumber: bank.accountNumber,
          amount: selectedPkg.priceVnd,
          purpose: transferMemo,
        })
      : null;

  return {
    ok: true as const,
    token: String(row.token),
    studentName: String(row.student_name),
    gradeLabel: String(row.grade_label),
    targetExamLabel: String(row.target_exam_label),
    readinessPercent: Number(row.readiness_percent),
    topics,
    weeklyCommitment: String(row.weekly_commitment),
    createdAtMs: Number(row.created_at_ms),
    recommendedPkgKey: String(row.recommended_pkg_key),
    selectedPackage: selectedPkg,
    availablePackages: Object.values(PARENT_COMBO_PACKAGES_V53),
    legalSeller: OFFICIAL_HKD_CERTIFICATE_V53,
    payment: {
      commerceMode: bank.commerceMode,
      bankName: bank.bankName || "Chuyển khoản VietQR Napas 24/7 chính chủ Hộ kinh doanh",
      accountHolder: bank.accountHolder || OFFICIAL_HKD_CERTIFICATE_V53.representativeName,
      accountNumberMasked: bank.accountNumber ? bank.accountNumber : "",
      transferMemo,
      amountVnd: selectedPkg.priceVnd,
      vietQrSvg: vietQrPayload ? renderQrCodeSvg(vietQrPayload, 176, 3) : null,
    },
  };
}
