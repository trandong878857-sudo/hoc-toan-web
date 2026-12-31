import { signMagicClassroomEntryV51 } from "./v51ExperienceRemediation";
import {
  adminDeleteChapterV4,
  adminDeleteFormulaCardV4,
  adminDeleteLessonV4Blueprint,
  adminGetCourseV4StudioTree,
  adminSetCourseEssayModeV4,
  adminGetRosterAndErrorInboxV4,
  adminManageStudentEnrollmentV4,
  adminReorderChapterV4,
  adminReorderLessonV4Blueprint,
  adminResolveQuestionErrorReportV4,
  adminSearchBankQuestionsForV4Studio,
  adminUpsertChapterV4,
  adminUpsertFormulaCardV4,
  adminUpsertLessonV4Blueprint,
  getStoreSafePaymentConfigV4,
  setStoreSafePaymentConfigV4,
} from "./classroomV4Service";
import { createLessonStudyPlayerActions } from "./lessonStudyPlayerService";
import {
  ensureV51ExperienceSchema,
  getBankItemUsageBadgesV51,
  setAdminRoomItemBindingV51,
} from "./v51ExperienceRemediation";
import {
  adminBulkBindCourseVideosV5,
  adminListUndoSnapshotsV5,
  adminRestoreUndoSnapshotV5,
  adminSearchVideoCatalogV5,
  pauseCourseEntitlementV5,
  resumeCourseEntitlementV5,
} from "./courseDiagnosticV5Service";
// Phân hệ mở rộng Toàn Quyền V3.6 cho Học Gì Học Đi (hocgihocdi.online):
// - Trang thanh toán riêng /thanh-toan/:orderCode + Ẩn Thẻ tín dụng + Ẩn/Đổi tên Chủ tài khoản
// - Universal SePay Webhook Pre-Auth Forensic Logger + Đa chuẩn xác thực (Apikey / HMAC / X-Secret-Key / SePay API)
// - Hệ thống gửi Email SQLite (Gmail SMTP / Resend / Brevo) cấu hình ngay trên trình duyệt + Nhật ký Email
// - Hệ Quản trị Tự chủ Toàn diện 8 phân hệ + Sửa chữ trực tiếp toàn trang + Nạp đề TeX ex_test 0% AI + Stream MP4 HTTP 206.

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { extractRawSqliteFromDrizzle, hasSqliteTable, routeSepayIncomingWithSuspenseQuarantineDb } from "./policy/phase2IsolationV103";
import {
  decryptConfigEnvelopeV104,
  encryptConfigEnvelopeV104,
  resolveSafeCanonicalOriginV104,
  verifyAndConsumeStepUpTicketV104Db,
} from "./policy/approvedBankSql";
import {
  getArchivedCourseIdsW2Db,
  syncOwnerBankConfigUnifiedDb,
} from "./policy/w2DataAndCatalog";
import { getCanonicalPlatformCounts } from "./policy/canonicalCounts";
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { sql } from "drizzle-orm";
import { createTransport } from "nodemailer";
import {
  claimPaidShowroomOrderSession,
  ensureCommercialShowroomSchema,
  fulfillShowroomOrderSideEffects,
  resolveUnifiedOwnerBank,
} from "./commercialShowroomService";
import {
  adminMarkShuffleOrderPaid,
  getEffectiveSepayPgConfig,
  tryFulfillSepayPgShuffleOrder,
  tryFulfillSepayShuffleOrder,
} from "./shuffleService";
import {
  adminMarkStudentPlusOrderPaid,
  getStudentPlusSettings,
  getStudentPlusStatus,
  tryFulfillSepayPgStudentPlusOrder,
  tryFulfillSepayStudentPlusOrder,
} from "./studentPlusService";
import { normalizeCasioAccessTier } from "./casioSkillsService";
import { resolveCasioMp4OnDiskW4 } from "./policy/w4DataHygiene";
import { recordAuthAuditLog, type MediaViewerW3 } from "./standalone/securityW3";

type AnySqlDb = {
  run: (q: ReturnType<typeof sql>) => unknown;
  all: <T = Record<string, unknown>>(q: ReturnType<typeof sql>) => T[];
};

const BIN_TO_VIETQR_BANK: Record<string, string> = {
  "970422": "MBBank",
  "970436": "Vietcombank",
  "970415": "VietinBank",
  "970418": "BIDV",
  "970407": "Techcombank",
  "970416": "ACB",
  "970432": "VPBank",
  "970423": "TPBank",
  "970403": "Sacombank",
  "970405": "Agribank",
  "970426": "MSB",
  "970448": "OCB",
  "970441": "VIB",
  "970437": "HDBank",
  "970454": "VietCapitalBank",
  "970429": "SCB",
  "970431": "Eximbank",
  "970443": "SHB",
  "970414": "Oceanbank",
  "970452": "KienLongBank",
  "970424": "ShinhanBank",
};

const v34InitializedDbs = new WeakSet<object>();
let latestInitializedDbRef: unknown = null;
const apiCheckThrottleByOrder = new Map<string, number>();
const driveMp4InFlight = new Map<string, Promise<string | null>>();

export interface CheckoutUiSettingsV36 {
  openDedicatedPage: boolean;
  enableCreditCardCheckout: boolean;
  showAccountHolderOnCheckout: boolean;
  customAccountHolderLabel: string;
  showInvoiceRequestButton: boolean;
  showPrintAndBackButtons: boolean;
  fontScale: "large" | "xlarge";
  pageTitle: string;
  pageSubtitle: string;
  pendingStatusText: string;
  paidStatusText: string;
  keepContentNotice: string;
  qrScanHintText: string;
  supportContactText: string;
}

export const DEFAULT_CHECKOUT_UI_SETTINGS_V36: CheckoutUiSettingsV36 = {
  openDedicatedPage: true,
  enableCreditCardCheckout: false,
  showAccountHolderOnCheckout: false,
  customAccountHolderLabel: "Hộ kinh doanh Học Gì Học Đi",
  showInvoiceRequestButton: true,
  showPrintAndBackButtons: true,
  fontScale: "large",
  pageTitle: "Đặt hàng thành công",
  pageSubtitle: "Cảm ơn quý phụ huynh & các em đã tin tưởng lựa chọn Học Gì Học Đi.",
  pendingStatusText: "Đơn hàng chưa được thanh toán",
  paidStatusText: "Đã nhận thanh toán thành công — Đang mở khóa phòng học!",
  keepContentNotice: "Vui lòng giữ nguyên nội dung chuyển khoản để hệ thống tự động xác nhận và mở khóa ngay sau vài giây.",
  qrScanHintText: "Dùng ứng dụng ngân hàng quét mã QR để chuyển khoản",
  supportContactText: "",
};

export interface StorefrontUiConfigV35 {
  announcementEnabled: boolean;
  announcementText: string;
  heroBadge: string;
  heroTitle: string;
  heroSubtitle: string;
  stat1Num: string;
  stat1Label: string;
  stat2Num: string;
  stat2Label: string;
  stat3Num: string;
  stat3Label: string;
  stat4Num: string;
  stat4Label: string;
  examShelfTitle: string;
  examShelfDesc: string;
  sgkShelfTitle: string;
  sgkShelfDesc: string;
  comboShelfTitle: string;
  comboShelfDesc: string;
  disableStudentAiUi: boolean;
  checkoutUi: CheckoutUiSettingsV36;
  customTextMap: Record<string, string>;
  policyOverrides: Record<string, string>;
  customCss: string;
}

export const DEFAULT_STOREFRONT_UI_CONFIG_V35: StorefrontUiConfigV35 = {
  announcementEnabled: false,
  announcementText: "🔥 Khai mở lộ trình Luyện đề Thực chiến & Phòng học 4 bước — Mở khóa tự động sau 3 giây qua VietQR!",
  heroBadge: "● KHÔNG HOANG MANG CHỌN NHẦM · ĐÚNG KHỐI LỚP · ĐÚNG KỲ THI",
  heroTitle: "Học đúng bài đang yếu trên lớp. Luyện đúng cấu trúc kỳ thi em chọn.",
  heroSubtitle:
    "Từ Phòng học 4 bước SGK & SBT Toán 10–11–12 giữ điểm cao trên trường, tới các bộ đề tách bạch rõ từng kỳ thi Tốt nghiệp THPT, Trọn Bộ 20 Đề ĐGNL V-ACT ĐHQG TP.HCM, 10+10 Đề H-SCA ĐHSP và Digital SAT Math. Câu dễ đọc lời giải chữ trong 5 giây; câu gài bẫy có video thầy gỡ từng bước.",
  stat1Num: "",
  stat1Label: "Bài giảng SGK & CĐHT 10–12",
  stat2Num: "",
  stat2Label: "Đề thi & giải sâu V-ACT/THPT",
  stat3Num: "",
  stat3Label: "Câu hỏi chuẩn KT2 & Đổi số",
  stat4Num: "",
  stat4Label: "Video bài giảng & Casio 580/880",
  examShelfTitle: "Chọn Đúng Bộ Đề Kỳ Thi Em Tham Gia — Bấm Giờ Như Thi Thật & Xem Video Câu Gài Bẫy",
  examShelfDesc:
    "Tách riêng rõ ràng từng mục tiêu kỳ thi để em không bao giờ mua nhầm. Hỗ trợ cả mua cá nhân hoặc Đôi bạn cùng bàn (cấp 2 tài khoản email độc lập).",
  sgkShelfTitle: "130 Video Bài Giảng SGK & Chuyên Đề Học Tập — Gạt Lên Nâng Cao (+SBT) Bất Cứ Lúc Nào",
  sgkShelfDesc:
    "Mỗi bài học đều có đủ 4 bước khép kín: Video 16:9 phân cảnh → Phiếu công thức PDF 1 trang A4 → Chốt nhanh lý thuyết → Khay bài tập SGK chấm tự động kèm câu Đổi số 1–1.",
  comboShelfTitle: "Gói Combo Tiết Kiệm Cho Học Sinh Ôn Song Song Nhiều Mục Tiêu",
  comboShelfDesc:
    "Kết hợp nền tảng SGK/SBT trên lớp với bộ đề thực chiến kỳ thi riêng giúp tiết kiệm học phí tối đa và tự động khấu trừ khóa lẻ đã mua.",
  disableStudentAiUi: false,
  checkoutUi: { ...DEFAULT_CHECKOUT_UI_SETTINGS_V36 },
  customTextMap: {},
  policyOverrides: {},
  customCss: "",
};

export interface SepaySecretConfigRowV36 {
  webhookAuthMode: "smart" | "strict" | "none";
  webhookSecretKey: string;
  sepayApiToken: string;
  pgEnabled: boolean;
  pgMerchantId: string;
  pgSecretKey: string;
  pgIpnSecretKey: string;
  einvoiceToken: string;
  einvoiceProviderAccountId: string;
  einvoiceTemplateCode: string;
  einvoiceSeries: string;
  updatedAt: number;
}

export interface EmailConfigRowV36 {
  enabled: boolean;
  provider: "auto" | "gmail_smtp" | "resend" | "brevo";
  fromName: string;
  fromEmail: string;
  replyToEmail: string;
  bccOwnerEmail: string;
  gmailUser: string;
  gmailAppPassword: string;
  resendApiKey: string;
  brevoApiKey: string;
  receiptSubjectTpl: string;
  receiptIntroTpl: string;
  receiptFooterTpl: string;
  updatedAt: number;
}

export const DEFAULT_EMAIL_CONFIG_V36: EmailConfigRowV36 = {
  enabled: true,
  provider: "auto",
  fromName: "Học Gì Học Đi",
  fromEmail: "",
  replyToEmail: "hotro@hocgihocdi.online",
  bccOwnerEmail: "",
  gmailUser: "",
  gmailAppPassword: "",
  resendApiKey: "",
  brevoApiKey: "",
  receiptSubjectTpl: "Biên lai mở khóa: {{ten_goi}} (#{{ma_don}}) — Học Gì Học Đi",
  receiptIntroTpl: "Hệ thống Học Gì Học Đi xác nhận đã nhận thanh toán và kích hoạt tự động gói học vào tài khoản của em:",
  receiptFooterTpl: "Mọi thắc mắc cần hỗ trợ, em chỉ cần trả lời trực tiếp email này.",
  updatedAt: 0,
};

// ============================================================================
// PHẦN A: TƯỜNG LỬA CHỐNG XÂM NHẬP, CHUẨN HÓA ALIAS SEO 301 & CHỐNG SOFT-404
// ============================================================================
const ALLOWED_SPA_EXACT_ROUTES = new Set<string>(["/", "/ban-khoa-hoc", "/bang-gia", "/bao-mat", "/cai-dat-ai", "/chinh-sach", "/chinh-sach/bao-mat-du-lieu", "/chinh-sach/bao-ve-du-lieu-ca-nhan", "/chinh-sach/dieu-khoan-giao-dich", "/chinh-sach/giai-quyet-khieu-nai", "/chinh-sach/giao-nhan-kich-hoat", "/chinh-sach/hoan-tien-huy-goi", "/chinh-sach/thanh-toan", "/chinh-sach/thong-tin-chu-so-huu", "/danh-muc-bai-hoc", "/de", "/de-thi", "/diem-so", "/digital-sat", "/giao-vien", "/gop-y", "/hoc", "/hoc/video", "/khoa-hoc", "/lop-hoc", "/lop-hoc/hoc-sinh", "/luyen-bam-may", "/ma-kich-hoat", "/ma-tran", "/may-tinh-do-thi", "/ngan-hang", "/nhap-de", "/thanh-toan", "/thu-vien", "/tron-de", "/video"]);
const ALLOWED_SPA_PREFIX_ROUTES: string[] = ["/bao-cao-phu-huynh/", "/cau-hoi/", "/chinh-sach/", "/digital-sat/", "/e/", "/embed/", "/ghep-doi/", "/hoc/", "/luyen-bam-may/", "/s/", "/shorts/", "/thach-dau/", "/thanh-toan/", "/thi/"];

const SEO_301_ALIASES: Record<string, string> = {
  "/index.html": "/",
  "/index.htm": "/",
  "/home": "/",
  "/trang-chu": "/",
  "/showroom": "/",
  "/banggia": "/bang-gia",
  "/bang-gia-khoa-hoc": "/bang-gia",
  "/pricing": "/bang-gia",
  "/goi-hoc": "/bang-gia",
  "/mua-goi": "/bang-gia",
  "/casio": "/luyen-bam-may",
  "/bam-may": "/luyen-bam-may",
  "/may-tinh": "/luyen-bam-may",
  "/may-tinh-casio": "/luyen-bam-may",
  "/may-tinh-sat": "/may-tinh-do-thi",
  "/do-thi": "/may-tinh-do-thi",
  "/graphing-calculator": "/may-tinh-do-thi",
  "/chinh-sach": "/chinh-sach/dieu-khoan-giao-dich",
  "/dieu-khoan": "/chinh-sach/dieu-khoan-giao-dich",
  "/bao-mat": "/chinh-sach/bao-ve-du-lieu-ca-nhan",
  "/quyen-rieng-tu": "/chinh-sach/bao-ve-du-lieu-ca-nhan",
  "/chinh-sach-thanh-toan": "/chinh-sach/thanh-toan",
  "/hoan-tien": "/chinh-sach/hoan-tien-huy-goi",
};

const SEO_PAGE_META: Record<string, { title: string; description: string }> = {
  "/": {
    title: "Học Gì Học Đi — Luyện Đề Tốt Nghiệp THPT, 20 Đề V-ACT, H-SCA, Digital SAT & Toán 10–11–12",
    description:
      "Nền tảng học Toán thích ứng THPT: Phòng học 4 bước SGK & SBT Toán 10–11–12, Kho đề Trường & Sở, 20 Đề V-ACT kèm video giải chi tiết, H-SCA ĐHSP, Digital SAT Math.",
  },
  "/bang-gia": {
    title: "Bảng Giá Gói Luyện Đề & Khóa Học Toán 10–11–12 — Học Gì Học Đi",
    description:
      "Bảng giá minh bạch các gói luyện đề Tốt nghiệp THPT, 20 Đề ĐGNL V-ACT ĐHQG TP.HCM, Toán chuyên biệt H-SCA, Digital SAT Math và Khóa Toán 10–11–12 mở khóa tự động qua VietQR.",
  },
  "/luyen-bam-may": {
    title: "Luyện Bấm Máy Tính Casio fx-580VN X & fx-880BTG Thực Chiến — Học Gì Học Đi",
    description:
      "46 chuyên đề video bấm máy tính Casio fx-580VN X và fx-880BTG giải nhanh trắc nghiệm, mệnh đề Đúng/Sai và 4 ô Trả lời ngắn Toán 10–11–12.",
  },
  "/chinh-sach/bao-mat-du-lieu": {
    title: "Chính Sách Bảo Mật & Bảo Vệ Dữ Liệu Cá Nhân — Học Gì Học Đi",
    description: "Quy định thu thập, bảo mật và quyền của người học đối với dữ liệu cá nhân tại Hộ kinh doanh Học Gì Học Đi.",
  },
  "/chinh-sach/bao-ve-du-lieu-ca-nhan": {
    title: "Chính Sách Bảo Vệ Dữ Liệu Cá Nhân — Học Gì Học Đi",
    description: "Quy định thu thập, bảo mật và quyền của người học đối với dữ liệu cá nhân tại Hộ kinh doanh Học Gì Học Đi.",
  },
  "/chinh-sach/dieu-khoan-giao-dich": {
    title: "Điều Khoản Giao Dịch Chung — Học Gì Học Đi",
    description: "Điều khoản cung cấp dịch vụ học tập và luyện đề trực tuyến trên nền tảng Học Gì Học Đi.",
  },
  "/chinh-sach/thanh-toan": {
    title: "Phương Thức Thanh Toán & Kích Hoạt Tự Động VietQR — Học Gì Học Đi",
    description: "Hướng dẫn thanh toán chuyển khoản VietQR tự động và thông tin tài khoản chính thức của Hộ kinh doanh Học Gì Học Đi.",
  },
  "/chinh-sach/hoan-tien-huy-goi": {
    title: "Chính Sách Đổi Gói, Nâng Cấp & Hoàn Tiền — Học Gì Học Đi",
    description: "Quy định khấu trừ ví trải nghiệm, nâng cấp gói học và chính sách hoàn tiền minh bạch tại Học Gì Học Đi.",
  },
};

const scannerHitsByIp = new Map<string, { hits: number[]; blockedUntil: number }>();
const SCANNER_WINDOW_MS = 5 * 60 * 1000;
const SCANNER_BLOCK_MS = 15 * 60 * 1000;
const SCANNER_MAX_HITS = 8;

const INTRUSION_PATH_REGEX = new RegExp(
  [
    "(?:^|/)(?:\\.env|\\.git|\\.svn|\\.hg|\\.aws|\\.ssh|\\.docker|\\.htaccess|\\.htpasswd|\\.DS_Store|\\.vscode|\\.idea)(?:$|/|\\.)",
    "\\.(?:php\\d?|phtml|asp|aspx|jsp|jspx|cgi|pl|sh|bash|py|rb|sql|sqlite\\d?|db|db-wal|db-shm|bak|old|orig|swp|log|ini|conf|yaml|yml|toml|pem|key|crt)(?:$|[.?])",
    "^/(?:wp-admin|wp-login|wp-content|wp-includes|xmlrpc|phpmyadmin|pma|myadmin|adminer|mysql|cgi-bin|actuator|boaform|HNAP1|GponForm|Autodiscover|ecp|owa|telescope|debug|_ignition|vendor/phpunit|docker-compose|Dockerfile|package\\.json|tsconfig\\.json|bun\\.lock)(?:$|/|\\.)",
  ].join("|"),
  "i",
);

export const BASE_SECURITY_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "SAMEORIGIN",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), fullscreen=(self)",
};

function recordScannerStrike(ip: string): boolean {
  const now = Date.now();
  const entry = scannerHitsByIp.get(ip) ?? { hits: [], blockedUntil: 0 };
  if (entry.blockedUntil > now) return true;
  entry.hits = entry.hits.filter((t) => now - t < SCANNER_WINDOW_MS);
  entry.hits.push(now);
  if (entry.hits.length >= SCANNER_MAX_HITS) {
    entry.blockedUntil = now + SCANNER_BLOCK_MS;
    scannerHitsByIp.set(ip, entry);
    return true;
  }
  scannerHitsByIp.set(ip, entry);
  if (scannerHitsByIp.size > 5000) {
    for (const [k, v] of scannerHitsByIp) {
      if (v.blockedUntil < now && v.hits.every((t) => now - t >= SCANNER_WINDOW_MS)) {
        scannerHitsByIp.delete(k);
      }
    }
  }
  return false;
}

export function isIpTemporarilyBlockedByFirewall(ip: string): boolean {
  const entry = scannerHitsByIp.get(ip);
  return Boolean(entry && entry.blockedUntil > Date.now());
}

function decodeURIComponentSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export function interceptSecurityAndSeoPreRoutingV34(
  req: Request,
  url: URL,
  ip: string,
): Response | null {
  if (isIpTemporarilyBlockedByFirewall(ip)) {
    return new Response("Too Many Requests", {
      status: 429,
      headers: {
        ...BASE_SECURITY_HEADERS,
        "retry-after": "900",
        "cache-control": "no-store",
        "x-robots-tag": "noindex, nofollow",
      },
    });
  }

  const rawPath = url.pathname;
  const rawUrlLower = decodeURIComponentSafe(rawPath + url.search).toLowerCase();

  if (
    rawPath.includes("..") ||
    rawUrlLower.includes("..") ||
    rawUrlLower.includes("\0") ||
    rawUrlLower.includes("<script") ||
    INTRUSION_PATH_REGEX.test(rawPath)
  ) {
    const blockedNow = recordScannerStrike(ip);
    return new Response(null, {
      status: blockedNow ? 429 : 403,
      headers: {
        ...BASE_SECURITY_HEADERS,
        "cache-control": "public, max-age=3600",
        "x-robots-tag": "noindex, nofollow, noarchive",
      },
    });
  }

  if (req.method === "GET" || req.method === "HEAD") {
    if (rawPath === "/sepay-webhook" || rawPath === "/sepay-pg-ipn") {
      return new Response(
        req.method === "HEAD"
          ? null
          : JSON.stringify({
              ok: true,
              endpoint: rawPath,
              methodRequired: "POST",
              message:
                "Cổng nhận biến động thanh toán tự động SePay đang hoạt động bình thường (chỉ tiếp nhận bản tin POST từ máy chủ SePay).",
            }),
        {
          status: 405,
          headers: {
            ...BASE_SECURITY_HEADERS,
            allow: "POST",
            "content-type": "application/json; charset=utf-8",
            "cache-control": "no-store",
            "x-robots-tag": "noindex, nofollow",
          },
        },
      );
    }

    if (
      rawPath === "/actions" ||
      rawPath === "/owner/login" ||
      rawPath === "/owner/setup" ||
      rawPath === "/owner/logout"
    ) {
      return new Response(
        req.method === "HEAD" ? null : JSON.stringify({ error: "Method Not Allowed" }),
        {
          status: 405,
          headers: {
            ...BASE_SECURITY_HEADERS,
            allow: "POST",
            "content-type": "application/json; charset=utf-8",
            "cache-control": "no-store",
            "x-robots-tag": "noindex, nofollow",
          },
        },
      );
    }

    const noTrailing = rawPath.length > 1 ? rawPath.replace(/\/+$/, "") : "/";
    const lowerClean = noTrailing.toLowerCase();
    const aliasTarget = SEO_301_ALIASES[lowerClean];
    if (aliasTarget && aliasTarget !== rawPath) {
      return new Response(null, {
        status: 301,
        headers: {
          ...BASE_SECURITY_HEADERS,
          location: `${aliasTarget}${url.search}`,
          "cache-control": "public, max-age=3600",
        },
      });
    }
    if (
      noTrailing !== rawPath &&
      !rawPath.startsWith("/casio-proxy/") &&
      !rawPath.startsWith("/media/") &&
      !rawPath.startsWith("/assets/")
    ) {
      return new Response(null, {
        status: 301,
        headers: {
          ...BASE_SECURITY_HEADERS,
          location: `${noTrailing}${url.search}`,
          "cache-control": "public, max-age=3600",
        },
      });
    }
  }

  return null;
}

export function isLegitimateSpaRouteV34(pathname: string): boolean {
  if (pathname.startsWith("/thanh-toan/")) {
    const rest = pathname.slice("/thanh-toan/".length);
    return /^[A-Za-z0-9._~-]{2,80}$/.test(rest);
  }
  if (ALLOWED_SPA_EXACT_ROUTES.has(pathname)) return true;
  for (const prefix of ALLOWED_SPA_PREFIX_ROUTES) {
    if (pathname.startsWith(prefix)) {
      const rest = pathname.slice(prefix.length);
      if (/^[A-Za-z0-9._~/-]{1,120}$/.test(rest) && !rest.includes("..")) {
        return true;
      }
    }
  }
  return false;
}

function escapeHtmlAttr(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function injectSeoCanonicalAndMetaIntoIndexHtml(
  baseHtml: string,
  req: Request,
  url: URL,
): string {
  const origin = resolveSafeCanonicalOriginV104(req);
  const canonicalUrl = `${origin.replace(/\/+$/, "")}${url.pathname === "/" ? "/" : url.pathname}`;
  const isPrivateCheckout = url.pathname.startsWith("/thanh-toan");
  const pageMeta = isPrivateCheckout
    ? {
        title: "Thanh Toán Đơn Hàng — Học Gì Học Đi",
        description: "Trang thanh toán chuyển khoản VietQR mở khóa tự động của nền tảng Học Gì Học Đi.",
      }
    : SEO_PAGE_META[url.pathname];

  let html = baseHtml;
  const canonicalTag = `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`;
  if (/<link\s+rel=["']canonical["'][^>]*>/i.test(html)) {
    html = html.replace(/<link\s+rel=["']canonical["'][^>]*>/i, canonicalTag);
  } else {
    html = html.replace("</head>", `  ${canonicalTag}\n</head>`);
  }

  if (isPrivateCheckout && !/<meta\s+name=["']robots["']/i.test(html)) {
    html = html.replace("</head>", `  <meta name="robots" content="noindex, nofollow" />\n</head>`);
  }

  if (pageMeta) {
    const safeTitle = escapeHtmlAttr(pageMeta.title);
    const safeDesc = escapeHtmlAttr(pageMeta.description);
    if (/<title>[\s\S]*?<\/title>/i.test(html)) {
      html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
    }
    const descTag = `<meta name="description" content="${safeDesc}" />`;
    if (/<meta\s+name=["']description["'][^>]*>/i.test(html)) {
      html = html.replace(/<meta\s+name=["']description["'][^>]*>/i, descTag);
    } else {
      html = html.replace("</head>", `  ${descTag}\n</head>`);
    }
  }
  return html;
}

export function buildBranded404ResponseV34(req: Request, pathname: string): Response {
  if (pathname.startsWith("/api/") || pathname.startsWith("/owner/")) {
    const jsonBody = JSON.stringify({ error: "Not Found", path: pathname });
    return new Response(req.method === "HEAD" ? null : jsonBody, {
      status: 404,
      headers: {
        ...BASE_SECURITY_HEADERS,
        "content-type": "application/json; charset=utf-8",
        "content-length": String(Buffer.byteLength(jsonBody, "utf8")),
        "cache-control": "no-cache, no-store, must-revalidate",
        "cloudflare-cdn-cache-control": "no-store",
        "x-robots-tag": "noindex, nofollow",
      },
    });
  }

  const safePath = escapeHtmlAttr(pathname.slice(0, 120));
  const html404 = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>404 — Không tìm thấy trang | Học Gì Học Đi</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: #f8fafc; color: #0f172a; display: flex; min-height: 100vh; align-items: center; justify-content: center; padding: 20px; }
    .card { max-width: 520px; width: 100%; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 22px; padding: 28px; box-shadow: 0 16px 40px rgba(15,23,42,0.07); text-align: center; }
    .logo { width: 48px; height: 48px; border-radius: 14px; background: #2563eb; color: #ffffff; font-weight: 900; font-size: 24px; display: inline-flex; align-items: center; justify-content: center; margin-bottom: 12px; }
    h1 { margin: 0 0 8px; font-size: 22px; font-weight: 900; }
    p { margin: 0 0 18px; font-size: 14.5px; color: #475569; line-height: 1.55; }
    code { background: #f1f5f9; padding: 2px 7px; border-radius: 6px; font-size: 13px; color: #dc2626; }
    .links { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; }
    a { text-decoration: none; padding: 10px 16px; border-radius: 12px; font-weight: 800; font-size: 13.5px; }
    a.pri { background: #2563eb; color: #ffffff; }
    a.sec { background: #f1f5f9; color: #1e293b; border: 1px solid #cbd5e1; }
  </style>
</head>
<body>
  <main class="card">
    <div class="logo">Σ</div>
    <h1>Không tìm thấy đường dẫn này (404)</h1>
    <p>Đường dẫn <code>${safePath}</code> không tồn tại trên hệ thống <b>Học Gì Học Đi</b>. Hãy chọn một trong các lối tắt chính thức bên dưới:</p>
    <div class="links">
      <a class="pri" href="/">Về Mặt tiền Trang chủ</a>
      <a class="sec" href="/bang-gia">Xem Bảng giá gói học</a>
      <a class="sec" href="/luyen-bam-may">Luyện bấm máy Casio</a>
    </div>
  </main>
</body>
</html>`;

  return new Response(req.method === "HEAD" ? null : html404, {
    status: 404,
    headers: {
      ...BASE_SECURITY_HEADERS,
      "content-type": "text/html; charset=utf-8",
      "content-length": String(Buffer.byteLength(html404, "utf8")),
      "cache-control": "no-cache, no-store, must-revalidate",
      "cloudflare-cdn-cache-control": "no-store",
      "x-robots-tag": "noindex, nofollow",
    },
  });
}

// ============================================================================
// PHẦN B: SCHEMA SQLITE V3.6, KHÓA SEPAY, MAIL ĐA TẦNG & LOG FORENSIC
// ============================================================================
function dbRun(db: unknown, q: ReturnType<typeof sql>): void {
  const d = db as AnySqlDb;
  if (typeof d?.run === "function") d.run(q);
}

function dbAll<T = Record<string, unknown>>(db: unknown, q: ReturnType<typeof sql>): T[] {
  const d = db as AnySqlDb;
  if (typeof d?.all === "function") return d.all<T>(q) ?? [];
  return [];
}

function tableExists(db: unknown, name: string): boolean {
  return Boolean(
    dbAll<{ name: string }>(
      db,
      sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ${name} LIMIT 1`,
    )[0],
  );
}

function sha256HexLocal(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

function safeTimingEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  try {
    return timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

export function maskSecretVisualV36(raw: string | null | undefined): string {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  if (s.length <= 6) return `••••${s.slice(-2)}`;
  const prefix = s.startsWith("spsk_") ? "spsk_" : s.startsWith("re_") ? "re_" : s.slice(0, 3);
  return `${prefix}••••••••${s.slice(-4)}`;
}

function safeJsonArray(raw: unknown): string[] {
  try {
    const parsed = JSON.parse(String(raw ?? "[]"));
    if (Array.isArray(parsed)) return parsed.map((x) => String(x ?? ""));
  } catch {}
  return [];
}

export function cleanExamDisplayTitleV35(raw: string): string {
  return String(raw ?? "")
    .replace(/^\s*\[?\s*(?:DĐGVT|DDGVT)\s*\d*\s*\]?\s*[-–—·:|]?\s*/i, "")
    .replace(/\b(?:DĐGVT|DDGVT)\s*\d*\b\s*[-–—·:|]?\s*/gi, "")
    .replace(/\s*[-–—·|]?\s*\bMã(?:\s*đề)?\s*[A-Za-z0-9]{2,8}\b/gi, "")
    .replace(/\s*[—\-·|]\s*chưa rõ mã(?:\s*đề)?/gi, "")
    .replace(/\s*[—\-·|]\s*chưa rõ năm(?:\s*học)?/gi, "")
    .replace(/(\b202\d\s*[-–]\s*202\d\b)(?:.*\1)+/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function extractGoogleDriveFileId(rawUrl: string | null | undefined): string | null {
  const s = String(rawUrl ?? "").trim();
  if (!s) return null;
  const m1 = /\/api\/media\/drive-mp4\/([A-Za-z0-9_-]{20,60})/.exec(s);
  if (m1?.[1]) return m1[1];
  if (!s.includes("drive.google.com") && !s.includes("drive.usercontent.google.com")) {
    return null;
  }
  const m2 = /\/file\/d\/([A-Za-z0-9_-]{20,60})/.exec(s);
  if (m2?.[1]) return m2[1];
  const m3 = /[?&]id=([A-Za-z0-9_-]{20,60})/.exec(s);
  if (m3?.[1]) return m3[1];
  return null;
}

export function normalizeVideoUrlForStorageV35(rawUrl: string): string {
  const trimmed = String(rawUrl ?? "").trim();
  if (!trimmed) return "";
  const driveId = extractGoogleDriveFileId(trimmed);
  if (driveId) return `/api/media/drive-mp4/${driveId}`;
  return trimmed;
}

export function resolveVietQrBankSlug(bankBin: string, bankName: string): string {
  const cleanBin = String(bankBin || "").replace(/\D+/g, "");
  if (cleanBin && BIN_TO_VIETQR_BANK[cleanBin]) {
    return BIN_TO_VIETQR_BANK[cleanBin]!;
  }
  const lower = String(bankName || "").toLowerCase();
  if (lower.includes("mb")) return "MBBank";
  if (lower.includes("vietcombank") || lower.includes("vcb")) return "Vietcombank";
  if (lower.includes("vietin")) return "VietinBank";
  if (lower.includes("bidv")) return "BIDV";
  if (lower.includes("techcom")) return "Techcombank";
  if (lower.includes("acb")) return "ACB";
  if (lower.includes("vpbank")) return "VPBank";
  if (lower.includes("tpbank")) return "TPBank";
  if (lower.includes("sacom")) return "Sacombank";
  if (lower.includes("agri")) return "Agribank";
  return cleanBin || bankName.replace(/\s+/g, "") || "MBBank";
}

export function ensureV34SchemaAndHygiene(db: unknown): void {
  if (!db || typeof db !== "object") return;
  latestInitializedDbRef = db;

  // Đăng ký hook gửi mail SQLite toàn cục để standalone/mail.ts đọc cấu hình trực tiếp từ Admin
  (globalThis as unknown as {
    __htDeliverMailV36?: (opts: { to: string; subject: string; text: string; html: string; logLabel: string }) => Promise<{ ok: boolean; error?: string; provider?: string }>;
  }).__htDeliverMailV36 = (opts) => deliverMailWithSqliteConfigV36(latestInitializedDbRef, opts);
  (globalThis as unknown as { __htIsMailConfiguredV36?: () => boolean }).__htIsMailConfiguredV36 =
    () => isEmailConfiguredV36(latestInitializedDbRef);

  if (v34InitializedDbs.has(db)) return;
  v34InitializedDbs.add(db);

  try {
    ensureCommercialShowroomSchema(db);
  } catch {}

  try {
    dbRun(db, sql`ALTER TABLE courses ADD COLUMN audience_text TEXT NOT NULL DEFAULT ''`);
  } catch {}

  try {
    dbRun(
      db,
      sql`
        CREATE TABLE IF NOT EXISTS site_storefront_config_v35 (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          config_json TEXT NOT NULL DEFAULT '{}',
          updated_at INTEGER NOT NULL DEFAULT 0
        )
      `,
    );
  } catch {}

  // Bảng lưu khóa kết nối SePay (tách bạch rõ Khóa Webhook Ngân hàng vs Khóa PG Thẻ)
  try {
    dbRun(
      db,
      sql`
        CREATE TABLE IF NOT EXISTS sepay_secret_config_v36 (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          config_json TEXT NOT NULL DEFAULT '{}',
          updated_at INTEGER NOT NULL DEFAULT 0
        )
      `,
    );
  } catch {}

  // Bảng nhật ký Forensic lưu 100% mọi lượt gọi /sepay-webhook TRƯỚC khi kiểm tra chữ ký
  try {
    dbRun(
      db,
      sql`
        CREATE TABLE IF NOT EXISTS sepay_webhook_forensic_logs_v36 (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          received_at INTEGER NOT NULL,
          source_ip TEXT NOT NULL DEFAULT '',
          endpoint TEXT NOT NULL DEFAULT '/sepay-webhook',
          auth_scheme TEXT NOT NULL DEFAULT 'None',
          auth_preview TEXT NOT NULL DEFAULT '',
          auth_ok INTEGER NOT NULL DEFAULT 0,
          sepay_tx_id TEXT NOT NULL DEFAULT '',
          gateway TEXT NOT NULL DEFAULT '',
          account_number TEXT NOT NULL DEFAULT '',
          transfer_type TEXT NOT NULL DEFAULT 'in',
          amount_vnd INTEGER NOT NULL DEFAULT 0,
          raw_content TEXT NOT NULL DEFAULT '',
          extracted_order_code TEXT NOT NULL DEFAULT '',
          match_status TEXT NOT NULL DEFAULT 'received',
          note TEXT NOT NULL DEFAULT '',
          http_status INTEGER NOT NULL DEFAULT 200,
          raw_payload TEXT NOT NULL DEFAULT ''
        )
      `,
    );
  } catch {}

  // Bảng cấu hình Email (Gmail SMTP / Resend / Brevo) & Bảng nhật ký gửi Email
  try {
    dbRun(
      db,
      sql`
        CREATE TABLE IF NOT EXISTS email_settings_v36 (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          config_json TEXT NOT NULL DEFAULT '{}',
          updated_at INTEGER NOT NULL DEFAULT 0
        )
      `,
    );
    dbRun(
      db,
      sql`
        CREATE TABLE IF NOT EXISTS email_delivery_logs_v36 (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          created_at INTEGER NOT NULL,
          to_email TEXT NOT NULL DEFAULT '',
          subject TEXT NOT NULL DEFAULT '',
          provider TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'pending',
          error_text TEXT NOT NULL DEFAULT '',
          log_label TEXT NOT NULL DEFAULT ''
        )
      `,
    );
  } catch {}

  try {
    dbRun(
      db,
      sql`
        CREATE TABLE IF NOT EXISTS order_invoice_requests (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          order_code TEXT NOT NULL UNIQUE,
          buyer_name TEXT NOT NULL DEFAULT '',
          tax_code TEXT NOT NULL DEFAULT '',
          address TEXT NOT NULL DEFAULT '',
          receiver_email TEXT NOT NULL DEFAULT '',
          einvoice_status TEXT NOT NULL DEFAULT 'pending',
          einvoice_tracking_code TEXT NOT NULL DEFAULT '',
          einvoice_tracking_url TEXT NOT NULL DEFAULT '',
          einvoice_error TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        )
      `,
    );
  } catch {}

  // === V3.8_BRAND_HEADER_CLEANUP_AND_RETRO_RECOVERY ===
  try {
    if (tableExists(db, "site_content")) {
      dbRun(
        db,
        sql`
          UPDATE site_content
             SET value = 'Học Gì Học Đi'
           WHERE key IN ('headerSub', 'headerBrand', 'footerBrand')
             AND (value LIKE '%Học Toán Online%' OR trim(coalesce(value, '')) = '')
        `,
      );
    }
  } catch {}

  try {
    void recoverPendingOrdersFromForensicLogsV38(db).catch(() => {});
  } catch {}

  // W4-9 (R41-040): Expand-only cờ is_test_order trên bảng orders để tách đơn thử nghiệm khỏi KPI doanh thu thực thu
  try {
    if (tableExists(db, "orders") && !hasColumnSafeV34(db, "orders", "is_test_order")) {
      dbRun(db, sql`ALTER TABLE orders ADD COLUMN is_test_order INTEGER NOT NULL DEFAULT 0`);
    }
  } catch {}

  // ===== V3.7: TỐI ƯU HÓA TẢI CAO SQLITE (WAL + 64MB CACHE + COMPOSITE B-TREE INDEXES) =====
  try {
    dbRun(db, sql`PRAGMA journal_mode = WAL`);
    dbRun(db, sql`PRAGMA synchronous = NORMAL`);
    dbRun(db, sql`PRAGMA temp_store = MEMORY`);
    dbRun(db, sql`PRAGMA cache_size = -64000`);
    dbRun(db, sql`PRAGMA busy_timeout = 5000`);
  } catch {}

  // Đợt 5.1 (B1 + B2): Tách riêng từng khối try/catch độc lập để lỗi một bảng/cột không bao giờ nuốt các bước phía dưới.
  try {
    if (tableExists(db, "bank_questions")) {
      const bqCols = new Set(dbAll<{ name: string }>(db, sql`PRAGMA table_info(bank_questions)`).map((c) => c.name));
      if (bqCols.has("lesson_id")) {
        try {
          dbRun(db, sql`CREATE INDEX IF NOT EXISTS idx_v37_bank_questions_lesson ON bank_questions(lesson_id, id)`);
        } catch {}
        if (bqCols.has("grade")) {
          try {
            dbRun(db, sql`CREATE INDEX IF NOT EXISTS idx_v37_bank_questions_grade ON bank_questions(grade, lesson_id)`);
          } catch {}
        }
      }
      // W5-6 (R41-046): Expand-only indexes tăng tốc mở trang đầu /ngan-hang & searchApp
      if (bqCols.has("grade") && bqCols.has("status") && bqCols.has("visibility")) {
        try {
          dbRun(db, sql`CREATE INDEX IF NOT EXISTS idx_w5_bq_grade_status_vis ON bank_questions(grade, status, visibility)`);
        } catch {}
      }
      if (bqCols.has("updated_at") && bqCols.has("id")) {
        try {
          dbRun(db, sql`CREATE INDEX IF NOT EXISTS idx_w5_bq_updated_id ON bank_questions(updated_at DESC, id DESC)`);
        } catch {}
      }
      if (bqCols.has("owner_id") && bqCols.has("status") && bqCols.has("updated_at")) {
        try {
          dbRun(db, sql`CREATE INDEX IF NOT EXISTS idx_w5_bq_owner_status_updated ON bank_questions(owner_id, status, updated_at DESC)`);
        } catch {}
      }
      if (bqCols.has("grade") && bqCols.has("lesson")) {
        try {
          dbRun(db, sql`CREATE INDEX IF NOT EXISTS idx_w5_bq_grade_lesson ON bank_questions(grade, lesson)`);
        } catch {}
      }
      if (bqCols.has("audit_count") && bqCols.has("status") && bqCols.has("visibility")) {
        try {
          dbRun(db, sql`CREATE INDEX IF NOT EXISTS idx_w5_bq_audit_status_vis ON bank_questions(audit_count, status, visibility)`);
        } catch {}
      }
      if (bqCols.has("tier_code")) {
        try {
          dbRun(db, sql`CREATE INDEX IF NOT EXISTS idx_w5_bq_tier_code ON bank_questions(tier_code)`);
        } catch {}
      }
    }
  } catch {}

  try {
    if (tableExists(db, "library_exam_questions")) {
      dbRun(db, sql`CREATE INDEX IF NOT EXISTS idx_w5_leq_exam_id ON library_exam_questions(exam_id)`);
      dbRun(db, sql`CREATE INDEX IF NOT EXISTS idx_k7_leq_exam_cover ON library_exam_questions(exam_id, section, level, bank_question_id)`);
    }
  } catch {}

  try {
    if (tableExists(db, "library_exams")) {
      dbRun(db, sql`CREATE INDEX IF NOT EXISTS idx_k7_lex_vis_status_updated ON library_exams(status, visibility, updated_at DESC, id DESC)`);
    }
  } catch {}

  try {
    if (tableExists(db, "generated_exam_questions")) {
      dbRun(db, sql`CREATE INDEX IF NOT EXISTS idx_w5_geq_exam_id ON generated_exam_questions(exam_id)`);
    }
  } catch {}

  try {
    if (tableExists(db, "teacher_search_history")) {
      dbRun(db, sql`CREATE INDEX IF NOT EXISTS idx_k7_tsh_query ON teacher_search_history(query)`);
    }
  } catch {}

  try {
    if (tableExists(db, "solution_videos")) {
      try {
        dbRun(db, sql`CREATE INDEX IF NOT EXISTS idx_k7_sv_owner_vis_updated ON solution_videos(owner_id, visibility, updated_at DESC, id DESC)`);
      } catch {}
      try {
        dbRun(db, sql`CREATE INDEX IF NOT EXISTS idx_k7_sv_bank_qid ON solution_videos(bank_question_id)`);
      } catch {}
      try {
        dbRun(db, sql`CREATE INDEX IF NOT EXISTS idx_k7_sv_bank_lesson_vis ON solution_videos(bank_lesson_id, visibility)`);
      } catch {}
      if (!hasColumnSafeV34(db, "solution_videos", "duration_sec")) {
        try {
          dbRun(db, sql`ALTER TABLE solution_videos ADD COLUMN duration_sec INTEGER`);
        } catch (err) {
          console.error("[boot-hygiene] solution_videos.duration_sec column add failed:", err);
        }
      }
      try {
        dbRun(db, sql`CREATE INDEX IF NOT EXISTS idx_v37_solution_videos_kind_vis ON solution_videos(kind, visibility, created_at DESC)`);
      } catch {}
      if (hasColumnSafeV34(db, "solution_videos", "duration_sec")) {
        try {
          dbRun(db, sql`CREATE INDEX IF NOT EXISTS idx_dot53_sv_duration ON solution_videos(duration_sec)`);
        } catch {}
      }
      // Chuẩn hóa toàn bộ kind bị lệch ('teacher_explanation', ...) về đúng enum 4 nhóm của listSolutionVideos & getStudentMissions
      try {
        dbRun(
          db,
          sql`
            UPDATE solution_videos
               SET kind = CASE
                 WHEN lower(coalesce(track, '')) LIKE 'hsca%' OR lower(coalesce(track, '')) LIKE '%h-sca%' OR lower(trim(coalesce(kind, ''))) IN ('hsca', 'h-sca') THEN 'hsca'
                 WHEN lower(coalesce(track, '')) LIKE 'sat%' OR lower(coalesce(track, '')) LIKE '%digital sat%' OR lower(trim(coalesce(kind, ''))) IN ('sat', 'sat_math') THEN 'sat'
                 WHEN lower(coalesce(track, '')) LIKE 'vact%' OR lower(trim(coalesce(kind, ''))) IN ('vact', 'dgnl', 'v-act') THEN 'vact'
                 WHEN lower(coalesce(track, '')) LIKE 'hk1%' OR lower(coalesce(track, '')) LIKE 'hk2%' OR lower(coalesce(track, '')) LIKE 'thpt%' OR lower(trim(coalesce(kind, ''))) IN ('exam_prep', 'luyen_de') THEN 'exam_prep'
                 WHEN (bank_lesson_id IS NOT NULL AND bank_question_id IS NULL) OR lower(coalesce(track, '')) LIKE 'kntt%' OR lower(coalesce(track, '')) LIKE 'sgk%' OR lower(trim(coalesce(kind, ''))) IN ('lesson', 'bai_giang', 'sgk', 'chuyen_de') THEN 'lesson'
                 ELSE 'solution'
               END
             WHERE kind IS NULL
                OR kind NOT IN ('solution', 'lesson', 'exam_prep', 'vact', 'hsca', 'sat')
                OR (kind = 'exam_prep' AND (lower(coalesce(track, '')) LIKE 'hsca%' OR lower(coalesce(track, '')) LIKE '%h-sca%' OR lower(coalesce(track, '')) LIKE 'sat%'))
          `,
        );
      } catch {}
      try {
        dbRun(
          db,
          sql`
            UPDATE solution_videos
               SET visibility = 'public'
             WHERE visibility IS NULL OR visibility NOT IN ('public', 'private')
          `,
        );
      } catch {}
    }
  } catch {}

  try {
    if (tableExists(db, "orders")) {
      if (!hasColumnSafeV34(db, "orders", "expired_at")) {
        dbRun(db, sql`ALTER TABLE orders ADD COLUMN expired_at INTEGER`);
      }
      if (hasColumnSafeV34(db, "orders", "claimed_paid_at") && hasColumnSafeV34(db, "orders", "created_at")) {
        try {
          dbRun(db, sql`CREATE INDEX IF NOT EXISTS idx_v37_orders_status_claimed ON orders(status, claimed_paid_at, created_at DESC)`);
        } catch (err) {
          console.error("[boot-hygiene] orders index creation failed:", err);
        }
      }
      const nowCleanMs = Date.now();
      // Đợt 5.2 (B1): Giữ nguyên CHECK (status IN ('pending', 'paid')) & 21/21 triggers.
      // Đánh dấu đơn quá hạn qua cột không phá hủy `expired_at` (KHÔNG đổi status, KHÔNG DELETE, KHÔNG rebuild bảng orders).
      if (
        hasColumnSafeV34(db, "orders", "expired_at") &&
        hasColumnSafeV34(db, "orders", "expires_at") &&
        hasColumnSafeV34(db, "orders", "claimed_paid_at")
      ) {
        const hasUpdatedAt = hasColumnSafeV34(db, "orders", "updated_at");
        const hasOwnerCourseFilter =
          tableExists(db, "courses") &&
          hasColumnSafeV34(db, "courses", "owner_id") &&
          hasColumnSafeV34(db, "orders", "course_id");
        const ownerGuardClause = hasOwnerCourseFilter
          ? "AND COALESCE((SELECT owner_id FROM courses WHERE id = orders.course_id), 0) = 0"
          : "";
        const expiredCandidates =
          dbAll<{ cnt: number }>(
            db,
            sql.raw(`
              SELECT COUNT(*) AS cnt FROM orders
               WHERE status = 'pending'
                 AND claimed_paid_at IS NULL
                 AND expired_at IS NULL
                 AND expires_at IS NOT NULL
                 AND expires_at > 0
                 AND expires_at < ${Math.trunc(nowCleanMs)}
                 ${ownerGuardClause}
            `),
          )[0]?.cnt ?? 0;
        if (expiredCandidates > 0) {
          const setClause = hasUpdatedAt
            ? `expired_at = ${Math.trunc(nowCleanMs)}, updated_at = ${Math.trunc(nowCleanMs)}`
            : `expired_at = ${Math.trunc(nowCleanMs)}`;
          dbRun(
            db,
            sql.raw(`
              UPDATE orders
                 SET ${setClause}
               WHERE status = 'pending'
                 AND claimed_paid_at IS NULL
                 AND expired_at IS NULL
                 AND expires_at IS NOT NULL
                 AND expires_at > 0
                 AND expires_at < ${Math.trunc(nowCleanMs)}
                 ${ownerGuardClause}
            `),
          );
        }
        console.info(`[boot-hygiene] orders expired marked: ${Number(expiredCandidates)}`);
      }
    }
  } catch (err) {
    console.error("[boot-hygiene] orders expired hygiene failed:", err);
  }

  // Đợt 5.2 (B3): Chuẩn hóa bank_questions.certainty_level idempotent (chặn 500 ZodError từ '' và 'verified_100')
  try {
    if (tableExists(db, "bank_questions") && hasColumnSafeV34(db, "bank_questions", "certainty_level")) {
      const emptyCnt =
        dbAll<{ cnt: number }>(
          db,
          sql`SELECT COUNT(*) AS cnt FROM bank_questions WHERE certainty_level = ''`,
        )[0]?.cnt ?? 0;
      if (emptyCnt > 0) {
        dbRun(db, sql`UPDATE bank_questions SET certainty_level = NULL WHERE certainty_level = ''`);
      }
      const verified100Cnt =
        dbAll<{ cnt: number }>(
          db,
          sql`SELECT COUNT(*) AS cnt FROM bank_questions WHERE certainty_level = 'verified_100'`,
        )[0]?.cnt ?? 0;
      if (verified100Cnt > 0) {
        dbRun(
          db,
          sql`UPDATE bank_questions SET certainty_level = 'exact' WHERE certainty_level = 'verified_100'`,
        );
      }
      console.info(
        `[boot-hygiene] bank_questions certainty_level normalized: empty->NULL=${Number(emptyCnt)}, verified_100->exact=${Number(verified100Cnt)}`,
      );
    }
  } catch (err) {
    console.error("[boot-hygiene] bank_questions certainty_level hygiene failed:", err);
  }

  // Đợt 5.1 (B5): Sửa inferred_term bị gán nhầm 'VACT' trên các đề H-SCA (giữ nguyên mọi đề khác)
  try {
    if (tableExists(db, "library_exams") && hasColumnSafeV34(db, "library_exams", "inferred_term")) {
      dbRun(
        db,
        sql`
          UPDATE library_exams
             SET inferred_term = 'HSCA'
           WHERE upper(trim(coalesce(inferred_term, ''))) = 'VACT'
             AND (
               lower(coalesce(exam_type, '')) LIKE '%h-sca%'
               OR lower(coalesce(exam_type, '')) LIKE '%hsca%'
               OR lower(coalesce(exam_type, '')) LIKE '%chuyên biệt%'
               OR lower(coalesce(title, '')) LIKE '%h-sca%'
               OR lower(coalesce(title, '')) LIKE '%hsca%'
             )
        `,
      );
    }
  } catch (err) {
    console.error("[boot-hygiene] library_exams HSCA inferred_term fix failed:", err);
  }

  try {
    if (tableExists(db, "solution_videos")) {
      const driveVids = dbAll<{ id: number; video_url: string }>(
        db,
        sql`SELECT id, video_url FROM solution_videos WHERE video_url LIKE '%drive.google.com%'`,
      );
      for (const v of driveVids) {
        const fid = extractGoogleDriveFileId(v.video_url);
        if (fid) {
          dbRun(db, sql`UPDATE solution_videos SET video_url = ${`/api/media/drive-mp4/${fid}`} WHERE id = ${v.id}`);
        }
      }
    }
    if (tableExists(db, "lessons")) {
      const driveLessons = dbAll<{ id: number; video_url: string; advanced_video_url?: string }>(
        db,
        sql`SELECT id, video_url, advanced_video_url FROM lessons WHERE video_url LIKE '%drive.google.com%' OR advanced_video_url LIKE '%drive.google.com%'`,
      );
      for (const l of driveLessons) {
        const fid1 = extractGoogleDriveFileId(l.video_url);
        if (fid1) {
          dbRun(db, sql`UPDATE lessons SET video_url = ${`/api/media/drive-mp4/${fid1}`} WHERE id = ${l.id}`);
        }
        const fid2 = extractGoogleDriveFileId(l.advanced_video_url);
        if (fid2) {
          dbRun(db, sql`UPDATE lessons SET advanced_video_url = ${`/api/media/drive-mp4/${fid2}`} WHERE id = ${l.id}`);
        }
      }
    }
  } catch {}

  try {
    if (tableExists(db, "library_exams")) {
      const dirtyRows = dbAll<{ id: number; title: string }>(
        db,
        sql`SELECT id, title FROM library_exams WHERE title LIKE '%DĐGVT%' OR title LIKE '%DDGVT%'`,
      );
      for (const r of dirtyRows) {
        const cleaned = cleanExamDisplayTitleV35(r.title);
        if (cleaned && cleaned !== r.title) {
          dbRun(db, sql`UPDATE library_exams SET title = ${cleaned} WHERE id = ${r.id}`);
        }
      }
    }
  } catch {}

  try {
    if (tableExists(db, "courses") && tableExists(db, "course_exam_items")) {
      const tnCourses = dbAll<{ id: number }>(
        db,
        sql`SELECT id FROM courses WHERE owner_id = 0 AND target_segment = 'tn_7plus'`,
      );
      for (const c of tnCourses) {
        const hasPreview = dbAll<{ id: number }>(
          db,
          sql`SELECT id FROM course_exam_items WHERE course_id = ${c.id} AND is_free_preview = 1 LIMIT 1`,
        )[0];
        if (!hasPreview) {
          const firstSlot = dbAll<{ id: number }>(
            db,
            sql`SELECT id FROM course_exam_items WHERE course_id = ${c.id} ORDER BY slot_number ASC LIMIT 1`,
          )[0];
          if (firstSlot) {
            dbRun(db, sql`UPDATE course_exam_items SET is_free_preview = 1 WHERE id = ${firstSlot.id}`);
          }
        }
      }
    }
  } catch {}
}

export function getStorefrontUiConfigV35(
  db: unknown,
  opts?: { fastSkipCanonical?: boolean },
): StorefrontUiConfigV35 {
  ensureV34SchemaAndHygiene(db);
  const canonical = opts?.fastSkipCanonical
    ? ({
        sgkLessonVideoCount: 0,
        examCount: 0,
        bankQuestionCount: 0,
        videoClipCount: 0,
        casioClipCount: 0,
      } as ReturnType<typeof getCanonicalPlatformCounts>)
    : getCanonicalPlatformCounts(db);
  const resolveHeroStat = (raw: string | undefined, legacyRe: RegExp, fallback: string): string => {
    const clean = String(raw ?? "").trim();
    if (!clean || legacyRe.test(clean)) return fallback;
    return clean;
  };
  const liveStat1 = canonical.sgkLessonVideoCount > 0 ? `${canonical.sgkLessonVideoCount.toLocaleString("vi-VN")} Video` : "Bài học 10–12";
  const liveStat2 = canonical.examCount > 0 ? `${canonical.examCount.toLocaleString("vi-VN")} Đề thi` : "Đề 2026–27";
  const liveStat3 = canonical.bankQuestionCount > 0 ? `${canonical.bankQuestionCount.toLocaleString("vi-VN")} câu` : "Kho câu hỏi KT2";
  const liveStat4 =
    canonical.videoClipCount > 0
      ? `${canonical.videoClipCount.toLocaleString("vi-VN")} Video`
      : canonical.casioClipCount > 0
        ? `${canonical.casioClipCount.toLocaleString("vi-VN")} Video`
        : "Casio 580 & 880";

  const applyCanonicalHeroStats = (cfg: StorefrontUiConfigV35): StorefrontUiConfigV35 => ({
    ...cfg,
    stat1Num: resolveHeroStat(cfg.stat1Num, /^130\s*Video$/i, liveStat1),
    stat2Num: resolveHeroStat(cfg.stat2Num, /^134\s*Video$/i, liveStat2),
    stat3Num: resolveHeroStat(cfg.stat3Num, /^(?:24\.?000|27\.?595)\+?(?:\s*câu)?$/i, liveStat3),
    stat4Num: resolveHeroStat(cfg.stat4Num, /^46\s*Video$/i, liveStat4),
  });

  try {
    const row = dbAll<{ config_json: string }>(
      db,
      sql`SELECT config_json FROM site_storefront_config_v35 WHERE id = 1 LIMIT 1`,
    )[0];
    if (row?.config_json) {
      const parsed = JSON.parse(row.config_json) as Partial<StorefrontUiConfigV35>;
      return applyCanonicalHeroStats({
        ...DEFAULT_STOREFRONT_UI_CONFIG_V35,
        ...parsed,
        checkoutUi: {
          ...DEFAULT_CHECKOUT_UI_SETTINGS_V36,
          ...(parsed.checkoutUi ?? {}),
        },
        customTextMap:
          parsed.customTextMap && typeof parsed.customTextMap === "object"
            ? parsed.customTextMap
            : {},
        policyOverrides:
          parsed.policyOverrides && typeof parsed.policyOverrides === "object"
            ? parsed.policyOverrides
            : {},
      });
    }
  } catch {}
  return applyCanonicalHeroStats({
    ...DEFAULT_STOREFRONT_UI_CONFIG_V35,
    checkoutUi: { ...DEFAULT_CHECKOUT_UI_SETTINGS_V36 },
    customTextMap: {},
    policyOverrides: {},
  });
}

export function saveStorefrontUiConfigV35(
  db: unknown,
  patch: Partial<StorefrontUiConfigV35>,
): StorefrontUiConfigV35 {
  ensureV34SchemaAndHygiene(db);
  const current = getStorefrontUiConfigV35(db);
  const merged: StorefrontUiConfigV35 = {
    ...current,
    ...patch,
    checkoutUi: {
      ...current.checkoutUi,
      ...(patch.checkoutUi ?? {}),
    },
    customTextMap:
      patch.customTextMap !== undefined ? patch.customTextMap : current.customTextMap,
    policyOverrides:
      patch.policyOverrides !== undefined ? patch.policyOverrides : current.policyOverrides,
  };
  const payload = JSON.stringify(merged);
  const now = Date.now();
  dbRun(
    db,
    sql`
      INSERT INTO site_storefront_config_v35 (id, config_json, updated_at)
      VALUES (1, ${payload}, ${now})
      ON CONFLICT(id) DO UPDATE SET
        config_json = excluded.config_json,
        updated_at = excluded.updated_at
    `,
  );
  return merged;
}

export function getPaymentAndCheckoutConfigV36(db: unknown): SepaySecretConfigRowV36 {
  ensureV34SchemaAndHygiene(db);
  const legacyPg = (() => {
    try {
      return getEffectiveSepayPgConfig(db);
    } catch {
      return null;
    }
  })();

  const base: SepaySecretConfigRowV36 = {
    webhookAuthMode: "smart",
    webhookSecretKey: (process.env.SEPAY_WEBHOOK_SECRET ?? "").trim(),
    sepayApiToken: (process.env.SEPAY_API_TOKEN ?? "").trim(),
    pgEnabled: false,
    pgMerchantId: String(legacyPg?.merchantId ?? process.env.SEPAY_PG_MERCHANT_ID ?? "").trim(),
    pgSecretKey: String(legacyPg?.secretKey ?? process.env.SEPAY_PG_SECRET_KEY ?? "").trim(),
    pgIpnSecretKey: "",
    einvoiceToken: (process.env.SEPAY_EINVOICE_TOKEN ?? "").trim(),
    einvoiceProviderAccountId: (process.env.SEPAY_EINVOICE_PROVIDER_ACCOUNT_ID ?? "").trim(),
    einvoiceTemplateCode: (process.env.SEPAY_EINVOICE_TEMPLATE_CODE ?? "2").trim(),
    einvoiceSeries: (process.env.SEPAY_EINVOICE_SERIES ?? "C26HKD").trim(),
    updatedAt: 0,
  };

  try {
    const row = dbAll<{ config_json: string; updated_at: number }>(
      db,
      sql`SELECT config_json, updated_at FROM sepay_secret_config_v36 WHERE id = 1 LIMIT 1`,
    )[0];
    if (row?.config_json) {
      const plainConfigJson = decryptConfigEnvelopeV104(row.config_json);
      const parsed = JSON.parse(plainConfigJson) as Partial<SepaySecretConfigRowV36>;
      return {
        ...base,
        ...parsed,
        webhookSecretKey:
          parsed.webhookSecretKey !== undefined
            ? String(parsed.webhookSecretKey).trim()
            : base.webhookSecretKey,
        sepayApiToken:
          parsed.sepayApiToken !== undefined
            ? String(parsed.sepayApiToken).trim()
            : base.sepayApiToken,
        pgMerchantId:
          parsed.pgMerchantId !== undefined
            ? String(parsed.pgMerchantId).trim()
            : base.pgMerchantId,
        pgSecretKey:
          parsed.pgSecretKey !== undefined && String(parsed.pgSecretKey).trim()
            ? String(parsed.pgSecretKey).trim()
            : base.pgSecretKey,
        updatedAt: Number(row.updated_at ?? parsed.updatedAt ?? 0),
      };
    }
  } catch {}
  return base;
}

export function savePaymentAndCheckoutConfigV36(
  db: unknown,
  patch: Record<string, unknown>,
): SepaySecretConfigRowV36 {
  ensureV34SchemaAndHygiene(db);
  const cur = getPaymentAndCheckoutConfigV36(db);
  const next: SepaySecretConfigRowV36 = { ...cur };

  if (patch.webhookAuthMode === "smart" || patch.webhookAuthMode === "strict" || patch.webhookAuthMode === "none") {
    next.webhookAuthMode = patch.webhookAuthMode;
  }
  if (patch.clearWebhookSecret === true) next.webhookSecretKey = "";
  else if (typeof patch.webhookSecretKey === "string" && patch.webhookSecretKey.trim()) {
    next.webhookSecretKey = patch.webhookSecretKey.trim();
  }
  if (patch.clearSepayApiToken === true) next.sepayApiToken = "";
  else if (typeof patch.sepayApiToken === "string" && patch.sepayApiToken.trim()) {
    next.sepayApiToken = patch.sepayApiToken.trim();
  }
  if (typeof patch.pgEnabled === "boolean") next.pgEnabled = patch.pgEnabled;
  if (typeof patch.pgMerchantId === "string") next.pgMerchantId = patch.pgMerchantId.trim();
  if (patch.clearPgSecret === true) next.pgSecretKey = "";
  else if (typeof patch.pgSecretKey === "string" && patch.pgSecretKey.trim()) {
    next.pgSecretKey = patch.pgSecretKey.trim();
  }
  if (patch.clearPgIpnSecret === true) next.pgIpnSecretKey = "";
  else if (typeof patch.pgIpnSecretKey === "string" && patch.pgIpnSecretKey.trim()) {
    next.pgIpnSecretKey = patch.pgIpnSecretKey.trim();
  }
  if (patch.clearEinvoiceToken === true) next.einvoiceToken = "";
  else if (typeof patch.einvoiceToken === "string" && patch.einvoiceToken.trim()) {
    next.einvoiceToken = patch.einvoiceToken.trim();
  }
  if (typeof patch.einvoiceProviderAccountId === "string") {
    next.einvoiceProviderAccountId = patch.einvoiceProviderAccountId.trim();
  }
  if (typeof patch.einvoiceTemplateCode === "string" && patch.einvoiceTemplateCode.trim()) {
    next.einvoiceTemplateCode = patch.einvoiceTemplateCode.trim();
  }
  if (typeof patch.einvoiceSeries === "string" && patch.einvoiceSeries.trim()) {
    next.einvoiceSeries = patch.einvoiceSeries.trim();
  }

  const now = Date.now();
  next.updatedAt = now;
  const serializedCfg = encryptConfigEnvelopeV104(JSON.stringify(next));
  dbRun(
    db,
    sql`
      INSERT INTO sepay_secret_config_v36 (id, config_json, updated_at)
      VALUES (1, ${serializedCfg}, ${now})
      ON CONFLICT(id) DO UPDATE SET
        config_json = excluded.config_json,
        updated_at = excluded.updated_at
    `,
  );
  return next;
}

export function getEmailConfigV36(db: unknown): EmailConfigRowV36 {
  ensureV34SchemaAndHygiene(db);
  const envBase: EmailConfigRowV36 = {
    ...DEFAULT_EMAIL_CONFIG_V36,
    gmailUser: (process.env.SMTP_USER ?? "").trim(),
    gmailAppPassword: (process.env.SMTP_PASS ?? "").trim(),
    resendApiKey: (process.env.RESEND_API_KEY ?? "").trim(),
    brevoApiKey: (process.env.BREVO_API_KEY ?? "").trim(),
    replyToEmail: (process.env.MAIL_REPLY_TO ?? "hotro@hocgihocdi.online").trim(),
  };
  try {
    const row = dbAll<{ config_json: string; updated_at: number }>(
      db,
      sql`SELECT config_json, updated_at FROM email_settings_v36 WHERE id = 1 LIMIT 1`,
    )[0];
    if (row?.config_json) {
      const parsed = JSON.parse(row.config_json) as Partial<EmailConfigRowV36>;
      return {
        ...envBase,
        ...parsed,
        gmailUser: parsed.gmailUser !== undefined ? String(parsed.gmailUser).trim() : envBase.gmailUser,
        gmailAppPassword:
          parsed.gmailAppPassword !== undefined && String(parsed.gmailAppPassword).trim()
            ? String(parsed.gmailAppPassword).trim()
            : envBase.gmailAppPassword,
        resendApiKey:
          parsed.resendApiKey !== undefined && String(parsed.resendApiKey).trim()
            ? String(parsed.resendApiKey).trim()
            : envBase.resendApiKey,
        brevoApiKey:
          parsed.brevoApiKey !== undefined && String(parsed.brevoApiKey).trim()
            ? String(parsed.brevoApiKey).trim()
            : envBase.brevoApiKey,
        updatedAt: Number(row.updated_at ?? 0),
      };
    }
  } catch {}
  return envBase;
}

export function saveEmailConfigV36(db: unknown, patch: Record<string, unknown>): EmailConfigRowV36 {
  ensureV34SchemaAndHygiene(db);
  const cur = getEmailConfigV36(db);
  const next: EmailConfigRowV36 = { ...cur };

  if (typeof patch.enabled === "boolean") next.enabled = patch.enabled;
  if (
    patch.provider === "auto" ||
    patch.provider === "gmail_smtp" ||
    patch.provider === "resend" ||
    patch.provider === "brevo"
  ) {
    next.provider = patch.provider;
  }
  if (typeof patch.fromName === "string") next.fromName = patch.fromName.trim() || "Học Gì Học Đi";
  if (typeof patch.fromEmail === "string") next.fromEmail = patch.fromEmail.trim();
  if (typeof patch.replyToEmail === "string") next.replyToEmail = patch.replyToEmail.trim();
  if (typeof patch.bccOwnerEmail === "string") next.bccOwnerEmail = patch.bccOwnerEmail.trim().toLowerCase();
  if (typeof patch.gmailUser === "string") next.gmailUser = patch.gmailUser.trim();
  if (patch.clearGmailAppPassword === true) next.gmailAppPassword = "";
  else if (typeof patch.gmailAppPassword === "string" && patch.gmailAppPassword.trim()) {
    next.gmailAppPassword = patch.gmailAppPassword.replace(/\s+/g, "");
  }
  if (patch.clearResendApiKey === true) next.resendApiKey = "";
  else if (typeof patch.resendApiKey === "string" && patch.resendApiKey.trim()) {
    next.resendApiKey = patch.resendApiKey.trim();
  }
  if (patch.clearBrevoApiKey === true) next.brevoApiKey = "";
  else if (typeof patch.brevoApiKey === "string" && patch.brevoApiKey.trim()) {
    next.brevoApiKey = patch.brevoApiKey.trim();
  }
  if (typeof patch.receiptSubjectTpl === "string" && patch.receiptSubjectTpl.trim()) {
    next.receiptSubjectTpl = patch.receiptSubjectTpl.trim();
  }
  if (typeof patch.receiptIntroTpl === "string") next.receiptIntroTpl = patch.receiptIntroTpl.trim();
  if (typeof patch.receiptFooterTpl === "string") next.receiptFooterTpl = patch.receiptFooterTpl.trim();

  const now = Date.now();
  next.updatedAt = now;
  dbRun(
    db,
    sql`
      INSERT INTO email_settings_v36 (id, config_json, updated_at)
      VALUES (1, ${JSON.stringify(next)}, ${now})
      ON CONFLICT(id) DO UPDATE SET
        config_json = excluded.config_json,
        updated_at = excluded.updated_at
    `,
  );
  return next;
}

export function isEmailConfiguredV36(db: unknown): boolean {
  if (!db) {
    return Boolean(
      process.env.RESEND_API_KEY?.trim() ||
        process.env.BREVO_API_KEY?.trim() ||
        (process.env.SMTP_USER && process.env.SMTP_PASS),
    );
  }
  const cfg = getEmailConfigV36(db);
  if (!cfg.enabled) return false;
  return Boolean(
    (cfg.gmailUser && cfg.gmailAppPassword) ||
      cfg.resendApiKey ||
      cfg.brevoApiKey,
  );
}

function recordEmailDeliveryLogV36(
  db: unknown,
  entry: {
    toEmail: string;
    subject: string;
    provider: string;
    status: "sent" | "failed" | "not_configured";
    errorText?: string;
    logLabel?: string;
  },
): void {
  if (!db) return;
  try {
    dbRun(
      db,
      sql`
        INSERT INTO email_delivery_logs_v36 (
          created_at, to_email, subject, provider, status, error_text, log_label
        ) VALUES (
          ${Date.now()},
          ${entry.toEmail.slice(0, 200)},
          ${entry.subject.slice(0, 240)},
          ${entry.provider.slice(0, 40)},
          ${entry.status},
          ${String(entry.errorText ?? "").slice(0, 400)},
          ${String(entry.logLabel ?? "").slice(0, 200)}
        )
      `,
    );
  } catch {}
}

export async function deliverMailWithSqliteConfigV36(
  db: unknown,
  opts: { to: string; subject: string; text: string; html: string; logLabel: string },
): Promise<{ ok: boolean; error?: string; provider?: string }> {
  if (!db) {
    return { ok: false, error: "Chưa kết nối cơ sở dữ liệu cấu hình Email." };
  }
  const cfg = getEmailConfigV36(db);
  if (!cfg.enabled) {
    recordEmailDeliveryLogV36(db, {
      toEmail: opts.to,
      subject: opts.subject,
      provider: "disabled",
      status: "not_configured",
      errorText: "Đang tắt gửi email trong Admin",
      logLabel: opts.logLabel,
    });
    return { ok: false, error: "Đang tắt gửi email trong Admin." };
  }

  let finalSubject = opts.subject;
  let finalHtml = opts.html;
  let finalText = opts.text;

  // Áp dụng mẫu tùy chỉnh của Thầy Đông cho Email Biên lai Showroom
  if (opts.logLabel.startsWith("bien lai showroom ")) {
    const codeMatch = /#([A-Z0-9]{6,20})/.exec(opts.subject);
    const orderCode = codeMatch?.[1] ?? "";
    const titleMatch = /^Biên lai mở khóa:\s*(.+?)\s*\(#/.exec(opts.subject);
    const itemTitle = titleMatch?.[1] ?? "Gói học tập";
    if (cfg.receiptSubjectTpl) {
      finalSubject = cfg.receiptSubjectTpl
        .replace(/\{\{ten_goi\}\}/g, itemTitle)
        .replace(/\{\{ma_don\}\}/g, orderCode)
        .replace(/\{\{email\}\}/g, opts.to);
    }
    if (cfg.receiptIntroTpl) {
      finalHtml = finalHtml.replace(
        /Hệ thống <strong>Học Gì Học Đi<\/strong> đã nhận thanh toán[^<]*<strong>[^<]*<\/strong>:/,
        escapeHtmlAttr(cfg.receiptIntroTpl),
      );
      finalText = `${cfg.receiptIntroTpl}\n\n${finalText}`;
    }
    if (cfg.receiptFooterTpl) {
      finalHtml = finalHtml.replace(
        /Mọi thắc mắc cần hỗ trợ,[^<]*/,
        escapeHtmlAttr(cfg.receiptFooterTpl),
      );
    }
  }

  const fromName = cfg.fromName || "Học Gì Học Đi";
  const defaultFromEmail = cfg.fromEmail || cfg.gmailUser || "noreply@mail.hocgihocdi.online";
  const replyTo = cfg.replyToEmail || cfg.gmailUser || "hotro@hocgihocdi.online";
  const bccList =
    cfg.bccOwnerEmail &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cfg.bccOwnerEmail) &&
    cfg.bccOwnerEmail.toLowerCase() !== opts.to.trim().toLowerCase()
      ? [cfg.bccOwnerEmail]
      : [];

  const tryGmailSmtp = async (): Promise<{ ok: boolean; error?: string }> => {
    if (!cfg.gmailUser || !cfg.gmailAppPassword) {
      return { ok: false, error: "Chưa nhập Gmail & Mật khẩu ứng dụng 16 ký tự" };
    }
    try {
      const transport = createTransport({
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        auth: { user: cfg.gmailUser, pass: cfg.gmailAppPassword },
      });
      await transport.sendMail({
        from: `"${fromName}" <${cfg.gmailUser}>`,
        replyTo,
        to: opts.to,
        ...(bccList.length ? { bcc: bccList.join(", ") } : {}),
        subject: finalSubject,
        text: finalText,
        html: finalHtml,
      });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  const tryResend = async (): Promise<{ ok: boolean; error?: string }> => {
    if (!cfg.resendApiKey) return { ok: false, error: "Chưa nhập Resend API Key" };
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cfg.resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: `"${fromName}" <${defaultFromEmail}>`,
          to: [opts.to],
          ...(bccList.length ? { bcc: bccList } : {}),
          reply_to: replyTo,
          subject: finalSubject,
          text: finalText,
          html: finalHtml,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) return { ok: true };
      const errBody = await res.text().catch(() => "");
      return { ok: false, error: `Resend HTTP ${res.status}: ${errBody.slice(0, 180)}` };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  const tryBrevo = async (): Promise<{ ok: boolean; error?: string }> => {
    if (!cfg.brevoApiKey) return { ok: false, error: "Chưa nhập Brevo API Key" };
    try {
      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": cfg.brevoApiKey,
          "Content-Type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify({
          sender: { name: fromName, email: defaultFromEmail },
          to: [{ email: opts.to }],
          ...(bccList.length ? { bcc: bccList.map((e) => ({ email: e })) } : {}),
          replyTo: { email: replyTo, name: fromName },
          subject: finalSubject,
          textContent: finalText,
          htmlContent: finalHtml,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) return { ok: true };
      const errBody = await res.text().catch(() => "");
      return { ok: false, error: `Brevo HTTP ${res.status}: ${errBody.slice(0, 180)}` };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  const chain: Array<{ name: string; fn: () => Promise<{ ok: boolean; error?: string }> }> =
    cfg.provider === "gmail_smtp"
      ? [{ name: "gmail_smtp", fn: tryGmailSmtp }]
      : cfg.provider === "resend"
        ? [{ name: "resend", fn: tryResend }]
        : cfg.provider === "brevo"
          ? [{ name: "brevo", fn: tryBrevo }]
          : [
              ...(cfg.gmailUser && cfg.gmailAppPassword ? [{ name: "gmail_smtp", fn: tryGmailSmtp }] : []),
              ...(cfg.resendApiKey ? [{ name: "resend", fn: tryResend }] : []),
              ...(cfg.brevoApiKey ? [{ name: "brevo", fn: tryBrevo }] : []),
            ];

  if (chain.length === 0) {
    const msg = "Chưa nhập khóa gửi Email (Gmail Mật khẩu ứng dụng 16 số hoặc Resend/Brevo) trong mục Quản trị Thanh toán & Gmail.";
    recordEmailDeliveryLogV36(db, {
      toEmail: opts.to,
      subject: finalSubject,
      provider: "none",
      status: "not_configured",
      errorText: msg,
      logLabel: opts.logLabel,
    });
    return { ok: false, error: msg };
  }

  const errors: string[] = [];
  for (const step of chain) {
    const out = await step.fn();
    if (out.ok) {
      recordEmailDeliveryLogV36(db, {
        toEmail: opts.to,
        subject: finalSubject,
        provider: step.name,
        status: "sent",
        errorText: "",
        logLabel: opts.logLabel,
      });
      return { ok: true, provider: step.name };
    }
    if (out.error) errors.push(`${step.name}: ${out.error}`);
  }

  const combinedErr = errors.join(" | ") || "Gửi email thất bại.";
  recordEmailDeliveryLogV36(db, {
    toEmail: opts.to,
    subject: finalSubject,
    provider: chain.map((c) => c.name).join(","),
    status: "failed",
    errorText: combinedErr,
    logLabel: opts.logLabel,
  });
  return { ok: false, error: combinedErr };
}

// ============================================================================
// PHẦN B2: BỘ ĐỆM MP4 GOOGLE DRIVE HTTP 206 + SEPAY WEBHOOK UNIVERSAL + TRANG /thanh-toan/:orderCode
// ============================================================================
function resolveDriveCacheDir(standaloneDir: string): string {
  const candidates = [
    join(standaloneDir, "blobs", "drive-mp4-cache"),
    "/srv/hoc-toan/blobs/drive-mp4-cache",
    "/app/blobs/drive-mp4-cache",
    join(standaloneDir, "data", "drive-mp4-cache"),
  ];
  for (const dir of candidates) {
    try {
      mkdirSync(dir, { recursive: true });
      return dir;
    } catch {}
  }
  return "/tmp";
}

function isValidMediaHeaderBufferW4(buf: Buffer): boolean {
  if (buf.length < 1024) return false;
  const headText = buf.subarray(0, 128).toString("utf8").toLowerCase();
  if (headText.includes("<!doctype html") || headText.includes("<html") || headText.includes("<head>")) {
    return false;
  }
  // MP4/MOV: 'ftyp' thường ở byte 4..7 (hoặc trong 32 byte đầu); WebM/MKV: 0x1A 0x45 0xDF 0xA3
  const headLatin = buf.subarray(0, 32).toString("latin1");
  if (headLatin.includes("ftyp") || headLatin.includes("moov") || headLatin.includes("mdat")) return true;
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return true;
  return false;
}

const V43_THEORY_DRIVE_FILENAME_MAP: Record<string, string> = {
  "1LFZkhoWinsvhkfYm6YcqyVS7X2Aw0Hqw": "HGHD_V43_01_VACT27_B01_LOGIC_SAP_XEP_V30.mp4",
  "1iJ7LMgdHVqQqMMkx3asBl_AM8iQ999Ac": "HGHD_V43_02_VACT27_B02_PHAN_TICH_SO_LIEU_V30.mp4",
  "13lq-u7U41lkdbParTF6kKtOpYagHZZE9": "HGHD_V43_03_VACT27_B03_DAI_SO_MU_LOGA_V30.mp4",
  "1Hks7-JAJPxOpsQ8nKO--zcPciwXyi6Ow": "HGHD_V43_04_VACT27_B04_DAO_HAM_QUY_HOACH_V30.mp4",
  "1JzXgsG01ft4tK5K4q_6ivZDMPGrH4KsB": "HGHD_V43_05_VACT27_B05_TICH_PHAN_OXY_OXYZ_V30.mp4",
  "1Hlqv8O_aQHFSnghMQ0Fn6XU14kx4G064": "HGHD_V43_06_VACT27_B06_XAC_SUAT_THONG_KE_2DONG_V30.mp4",
  "19nuMPaqYZVCAItfkp1J_X_X-tMW92-5L": "HGHD_V51_07_HSCA27_B01_GIAI_TICH_CHUYEN_SAU_FIXED_GRAPH.mp4",
  "1xfCuRacif2tv5R2jmlaedTCPCIXCpxUT": "HGHD_V43_07_HSCA27_B01_GIAI_TICH_CHUYEN_SAU_V30.mp4",
  "19e4JTHds4WFTWaqIa3xoQCt2dB3JfzU8": "HGHD_V43_08_HSCA27_B02_HINH_CONIC_KHONG_GIAN_OXYZ_V30.mp4",
  "1Q8qo6Z5vtKIAzR_ZcxSNst8bbd-DtRPs": "HGHD_V43_09_HSCA27_B03_TO_HOP_BAYES_THONG_KE_DO_THI_V30.mp4",
  "1QiYmvBKih2Q8lorWtbRlKNBzEZ_0OwXc": "HGHD_V43_10_HSCA27_B04_MO_HINH_NGU_LIEU_TONG_HOP_V30.mp4",
  "1eyei7H_MqPQR4n5IA-cUId6rstIJqlGr": "HGHD_V43_11_HSCA27_B05_NHIEU_DAP_AN_VA_DIEN_SO_V30.mp4",
  "1rWMpR3Von8fOjD1sJJSizZeQaRrPH1vg": "HGHD_V43_12_SAT800_B01_DOMAIN1_ALGEBRA_V30.mp4",
  "1QQmEc26raAGhr-FhvjJsGxJEGi7k4JXC": "HGHD_V51_13_SAT800_B02_DOMAIN2_ADVANCED_MATH_FIXED_GRAPH.mp4",
  "1fWXcEOJ3ZPg-pZYecQ7C5jPKdnEYRGEf": "HGHD_V43_13_SAT800_B02_DOMAIN2_ADVANCED_MATH_V30.mp4",
  "1NHiti2zAImWlLI82MRByZ59-9AJkVthu": "HGHD_V43_14_SAT800_B03_DOMAIN3_DATA_ANALYSIS_V30.mp4",
  "1bT3Z7wU-BtJnmAzbyl2ji2yaeUS1MxMX": "HGHD_V43_15_SAT800_B04_DOMAIN4_GEOMETRY_TRIG_V30.mp4",
  "10hKCYescREDIaeXA69l9oarpYgm2Nbkr": "HGHD_V43_16_SAT800_B05_DESMOS_BLUEBOOK_SPR_V30.mp4",
};

export async function ensureGoogleDriveMp4CachedOnDisk(
  standaloneDir: string,
  driveFileId: string,
): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{20,60}$/.test(driveFileId)) return null;
  const cacheDir = resolveDriveCacheDir(standaloneDir);
  const destPath = join(cacheDir, `${driveFileId}.mp4`);

  try {
    if (existsSync(destPath)) {
      const sz = statSync(destPath).size;
      if (sz >= 50_000) {
        // W4-2 (R41-033): Kiểm tra tệp cache không bị rỗng/HTML rác gây trình phát kẹt 0:00
        const probe = readFileSync(destPath).subarray(0, 1024);
        if (isValidMediaHeaderBufferW4(probe)) {
          return destPath;
        }
      }
      // Tự dọn tệp cache lỗi/0-byte để tải lại sạch
      try { unlinkSync(destPath); } catch {}
    }
    const mappedTheoryName = V43_THEORY_DRIVE_FILENAME_MAP[driveFileId];
    if (mappedTheoryName) {
      const altCandidates = [
        join(cacheDir, mappedTheoryName),
        join(standaloneDir, "blobs", "lesson-videos", mappedTheoryName),
        join("/srv/hoc-toan/blobs/drive-mp4-cache", mappedTheoryName),
        join("/srv/hoc-toan/blobs/lesson-videos", mappedTheoryName),
      ];
      for (const altP of altCandidates) {
        if (existsSync(altP) && statSync(altP).size >= 50_000) {
          const probe = readFileSync(altP).subarray(0, 1024);
          if (isValidMediaHeaderBufferW4(probe)) return altP;
        }
      }
    }
  } catch {}

  const existingJob = driveMp4InFlight.get(driveFileId);
  if (existingJob) return existingJob;

  const job = (async (): Promise<string | null> => {
    const candidateUrls = [
      `https://drive.usercontent.google.com/download?id=${driveFileId}&export=download&confirm=t`,
      `https://drive.google.com/uc?export=download&id=${driveFileId}&confirm=t`,
    ];
    for (const dlUrl of candidateUrls) {
      try {
        const res = await fetch(dlUrl, {
          redirect: "follow",
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; HocGiHocDi-MediaStreamer/3.6)",
          },
          signal: AbortSignal.timeout(30_000),
        });
        if (!res.ok) continue;
        const ab = await res.arrayBuffer();
        const buf = Buffer.from(ab);
        if (buf.length < 50_000 || !isValidMediaHeaderBufferW4(buf)) {
          continue;
        }
        const tmpPath = `${destPath}.part.${process.pid}.${Date.now()}.tmp`;
        writeFileSync(tmpPath, buf);
        renameSync(tmpPath, destPath);
        return destPath;
      } catch {}
    }
    return null;
  })();

  driveMp4InFlight.set(driveFileId, job);
  try {
    return await job;
  } finally {
    driveMp4InFlight.delete(driveFileId);
  }
}

export interface DriveVideoAuthResultW3 {
  allowed: boolean;
  status: 200 | 401 | 403;
  isPublicSample: boolean;
  reason: string;
}

function hasColumnSafeV34(db: unknown, table: string, column: string): boolean {
  if (!tableExists(db, table)) return false;
  try {
    const rows = dbAll<{ name: string }>(db, sql.raw(`PRAGMA table_info(${table})`));
    return rows.some((r) => r.name === column);
  } catch {
    return false;
  }
}

export function authorizeDriveVideoAccessW3(
  db: unknown,
  driveFileId: string,
  viewer: MediaViewerW3 = { role: "guest", isOwner: false, teacherId: null, studentId: null },
): DriveVideoAuthResultW3 {
  if (!/^[A-Za-z0-9_-]{20,60}$/.test(driveFileId)) {
    return { allowed: false, status: 403, isPublicSample: false, reason: "INVALID_DRIVE_ID" };
  }
  const pattern = `%${driveFileId}%`;
  const archivedIds = getArchivedCourseIdsW2Db(db);
  const nowMs = Date.now();
  let matchedAnyGatedResource = false;

  const isStudentPlusActive = (): boolean => {
    if (viewer.role !== "student" || !viewer.studentId) return false;
    try {
      const settings = getStudentPlusSettings(db);
      if (!settings.billingEnabled) return true;
      return getStudentPlusStatus(db, viewer.studentId).isPlus;
    } catch {
      return false;
    }
  };

  const isStudentEnrolledInCourse = (courseId: number): boolean => {
    if (viewer.role !== "student" || !viewer.studentId) return false;
    if (tableExists(db, "course_enrollments")) {
      const hasExp = hasColumnSafeV34(db, "course_enrollments", "expires_at");
      const rows = dbAll<{ id: number; expires_at?: number | null }>(
        db,
        hasExp
          ? sql`SELECT id, expires_at FROM course_enrollments WHERE student_id = ${viewer.studentId} AND course_id = ${courseId}`
          : sql`SELECT id FROM course_enrollments WHERE student_id = ${viewer.studentId} AND course_id = ${courseId}`,
      );
      for (const r of rows) {
        if (!hasExp || r.expires_at === null || r.expires_at === undefined) return true;
        const exp = Number(r.expires_at);
        const expMs = exp > 0 && exp < 1e11 ? exp * 1000 : exp;
        if (expMs > nowMs) return true;
      }
    }
    if (tableExists(db, "class_memberships")) {
      const hit = dbAll<{ id: number }>(
        db,
        sql`SELECT id FROM class_memberships WHERE student_id = ${viewer.studentId} AND course_id = ${courseId} AND status = 'approved' LIMIT 1`,
      )[0];
      if (hit) return true;
    }
    // V5.1: Học viên Vé 39k (tripwire_pack) còn hạn 7 ngày được xem đầy đủ video của khóa mục tiêu
    if (tableExists(db, "course_enrollments") && tableExists(db, "courses")) {
      const twRows = dbAll<{ created_at?: number | null; basic_enrolled_at?: number | null }>(
        db,
        sql`SELECT ce.created_at, ce.basic_enrolled_at
            FROM course_enrollments ce
            INNER JOIN courses c ON c.id = ce.course_id
            WHERE ce.student_id = ${viewer.studentId} AND c.product_kind = 'tripwire_pack'
            ORDER BY ce.id DESC LIMIT 3`,
      );
      for (const tw of twRows) {
        const rawAnchor = Number(tw.basic_enrolled_at ?? tw.created_at ?? 0);
        const anchorMs = rawAnchor > 0 && rawAnchor < 1e11 ? rawAnchor * 1000 : rawAnchor;
        if (anchorMs > 0 && anchorMs + 7 * 86_400_000 > nowMs) return true;
      }
    }
    return false;
  };

  // 1) Kiểm tra bảng casio_skills (nếu gắn drive_file_id / video_url / calculators_json)
  if (tableExists(db, "casio_skills")) {
    const hasDriveCol = hasColumnSafeV34(db, "casio_skills", "drive_file_id");
    const hasAccessTier = hasColumnSafeV34(db, "casio_skills", "access_tier");
    const hasShow = hasColumnSafeV34(db, "casio_skills", "show_on_storefront");
    const hasFeat = hasColumnSafeV34(db, "casio_skills", "storefront_featured");
    const hasCalc = hasColumnSafeV34(db, "casio_skills", "calculators_json");
    const cond = hasDriveCol && hasCalc
      ? sql`drive_file_id = ${driveFileId} OR video_url LIKE ${pattern} OR calculators_json LIKE ${pattern}`
      : hasDriveCol
        ? sql`drive_file_id = ${driveFileId} OR video_url LIKE ${pattern}`
        : sql`video_url LIKE ${pattern}`;
    const skillRows = dbAll<{
      access_tier?: string;
      show_on_storefront?: number;
      storefront_featured?: number;
    }>(
      db,
      sql`SELECT ${hasAccessTier ? sql.raw("access_tier") : sql.raw("'free_member' AS access_tier")},
                 ${hasShow ? sql.raw("show_on_storefront") : sql.raw("0 AS show_on_storefront")},
                 ${hasFeat ? sql.raw("storefront_featured") : sql.raw("0 AS storefront_featured")}
          FROM casio_skills WHERE ${cond} LIMIT 5`,
    );
    for (const sr of skillRows) {
      matchedAnyGatedResource = true;
      const tier = normalizeCasioAccessTier(sr.access_tier, Boolean(sr.show_on_storefront || sr.storefront_featured));
      if (tier === "storefront") {
        return { allowed: true, status: 200, isPublicSample: true, reason: "CASIO_STOREFRONT_DRIVE" };
      }
      if (viewer.role === "owner" || viewer.role === "teacher") {
        return { allowed: true, status: 200, isPublicSample: false, reason: "STAFF_CASIO_DRIVE" };
      }
      if (tier === "free_member" && viewer.role === "student") {
        return { allowed: true, status: 200, isPublicSample: false, reason: "MEMBER_CASIO_DRIVE" };
      }
      if (tier === "plus" && isStudentPlusActive()) {
        return { allowed: true, status: 200, isPublicSample: false, reason: "PLUS_CASIO_DRIVE" };
      }
    }
  }

  // 2) Kiểm tra bảng solution_videos (chỉ mở công khai cho bản ghi visibility = 'public' thuộc Owner hoặc câu mẫu miễn phí)
  if (tableExists(db, "solution_videos")) {
    const hasVis = hasColumnSafeV34(db, "solution_videos", "visibility");
    const hasOwner = hasColumnSafeV34(db, "solution_videos", "owner_id");
    const hasBankQ = hasColumnSafeV34(db, "solution_videos", "bank_question_id");
    const svRows = dbAll<{
      id: number;
      visibility?: string;
      owner_id?: number;
      bank_question_id?: number | null;
    }>(
      db,
      sql`SELECT id
                 ${hasVis ? sql.raw(", visibility") : sql.raw("")}
                 ${hasOwner ? sql.raw(", owner_id") : sql.raw("")}
                 ${hasBankQ ? sql.raw(", bank_question_id") : sql.raw("")}
          FROM solution_videos
          WHERE video_url LIKE ${pattern} OR video_blob_key LIKE ${pattern}
          LIMIT 10`,
    );
    for (const sv of svRows) {
      matchedAnyGatedResource = true;
      const isPublic = (!hasVis || sv.visibility === "public") && (!hasOwner || Number(sv.owner_id ?? 0) === 0);
      if (isPublic) {
        return { allowed: true, status: 200, isPublicSample: true, reason: "PUBLIC_SOLUTION_VIDEO" };
      }
      // Câu mẫu học thử miễn phí trên Mặt tiền thuộc khóa đã xuất bản
      if (
        hasBankQ &&
        sv.bank_question_id &&
        tableExists(db, "lesson_bank_items") &&
        tableExists(db, "lessons") &&
        tableExists(db, "courses")
      ) {
        const freeHit = dbAll<{ course_id: number }>(
          db,
          sql`SELECT l.course_id
              FROM lesson_bank_items lbi
              INNER JOIN lessons l ON l.id = lbi.lesson_id
              INNER JOIN courses c ON c.id = l.course_id
              WHERE lbi.bank_question_id = ${sv.bank_question_id}
                AND COALESCE(lbi.is_free_preview, 0) = 1
                AND c.status = 'published'
              LIMIT 1`,
        )[0];
        if (freeHit && !archivedIds.has(Number(freeHit.course_id))) {
          return { allowed: true, status: 200, isPublicSample: true, reason: "FREE_PREVIEW_BANK_SAMPLE" };
        }
      }
      if (viewer.role === "owner") {
        return { allowed: true, status: 200, isPublicSample: false, reason: "OWNER_SOLUTION_VIDEO" };
      }
      if (viewer.role === "teacher" && (!hasOwner || Number(sv.owner_id ?? 0) === 0 || Number(sv.owner_id) === viewer.teacherId)) {
        return { allowed: true, status: 200, isPublicSample: false, reason: "TEACHER_SOLUTION_VIDEO" };
      }
      if (viewer.role === "student" && isStudentPlusActive()) {
        return { allowed: true, status: 200, isPublicSample: false, reason: "PLUS_SOLUTION_VIDEO" };
      }
    }
  }

  // 3) Kiểm tra bảng lessons + courses: chặn sạch khóa nháp/ẩn & bài giảng trả phí với khách lạ
  if (tableExists(db, "lessons") && tableExists(db, "courses")) {
    const hasAdv = hasColumnSafeV34(db, "lessons", "advanced_video_url");
    const hasPos = hasColumnSafeV34(db, "lessons", "position");
    const hasLessonFree = hasColumnSafeV34(db, "lessons", "is_free_preview");
    const hasShelf = hasColumnSafeV34(db, "courses", "storefront_shelf");
    const hasPrice = hasColumnSafeV34(db, "courses", "price_vnd");
    const hasCourseOwner = hasColumnSafeV34(db, "courses", "owner_id");
    const whereMatch = hasAdv
      ? sql`l.video_url LIKE ${pattern} OR l.video_blob_key LIKE ${pattern} OR l.advanced_video_url LIKE ${pattern}`
      : sql`l.video_url LIKE ${pattern} OR l.video_blob_key LIKE ${pattern}`;
    const lessonRows = dbAll<{
      id: number;
      course_id: number;
      position?: number;
      video_url?: string | null;
      video_blob_key?: string | null;
      advanced_video_url?: string | null;
      is_free_preview?: number;
      status?: string;
      storefront_shelf?: string;
      price_vnd?: number;
      owner_id?: number;
    }>(
      db,
      sql`SELECT l.id, l.course_id, l.video_url, l.video_blob_key
                 ${hasPos ? sql.raw(", l.position") : sql.raw(", 0 AS position")}
                 ${hasAdv ? sql.raw(", l.advanced_video_url") : sql.raw("")}
                 ${hasLessonFree ? sql.raw(", l.is_free_preview") : sql.raw("")}
                 , c.status
                 ${hasShelf ? sql.raw(", c.storefront_shelf") : sql.raw(", 'none' AS storefront_shelf")}
                 ${hasPrice ? sql.raw(", c.price_vnd") : sql.raw(", 1 AS price_vnd")}
                 ${hasCourseOwner ? sql.raw(", c.owner_id") : sql.raw(", 0 AS owner_id")}
          FROM lessons l
          INNER JOIN courses c ON c.id = l.course_id
          WHERE ${whereMatch}
          LIMIT 10`,
    );

    for (const lr of lessonRows) {
      matchedAnyGatedResource = true;
      const courseId = Number(lr.course_id);
      const isPublished = lr.status === "published" && !archivedIds.has(courseId);

      if (viewer.role === "owner") {
        return { allowed: true, status: 200, isPublicSample: false, reason: "OWNER_LESSON_VIDEO" };
      }
      if (viewer.role === "teacher") {
        if (Number(lr.owner_id ?? 0) === viewer.teacherId || isPublished) {
          return { allowed: true, status: 200, isPublicSample: false, reason: "TEACHER_LESSON_VIDEO" };
        }
        continue;
      }

      if (!isPublished) {
        // Khóa nháp / đã lưu trữ -> cấm cả khách lẫn học sinh!
        continue;
      }

      // Kiểm tra bài học thử miễn phí công khai trên khóa đã xuất bản
      const isPrimaryLessonVideo =
        String(lr.video_url ?? "").includes(driveFileId) || String(lr.video_blob_key ?? "").includes(driveFileId);
      const isExplicitFreeLesson = Number(lr.is_free_preview ?? 0) === 1;
      const isFreeCourse = hasPrice && Number(lr.price_vnd ?? 1) === 0;
      let isFirstStorefrontPreview = false;
      if (isPrimaryLessonVideo && hasShelf && String(lr.storefront_shelf ?? "none") !== "none" && hasPos) {
        const minPosRow = dbAll<{ min_pos: number | null }>(
          db,
          sql`SELECT MIN(position) AS min_pos FROM lessons WHERE course_id = ${courseId}`,
        )[0];
        if (minPosRow && minPosRow.min_pos !== null && Number(lr.position ?? -1) === Number(minPosRow.min_pos)) {
          isFirstStorefrontPreview = true;
        }
      }
      if (isExplicitFreeLesson || isFreeCourse || isFirstStorefrontPreview) {
        return { allowed: true, status: 200, isPublicSample: true, reason: "PUBLISHED_FREE_PREVIEW_LESSON" };
      }

      // Video bài giảng trả phí: chỉ cho Học sinh đã ghi danh khóa học HOẶC có gói Plus còn hạn
      if (viewer.role === "student" && viewer.studentId) {
        if (isStudentEnrolledInCourse(courseId) || isStudentPlusActive()) {
          return { allowed: true, status: 200, isPublicSample: false, reason: "STUDENT_ENTITLED_LESSON" };
        }
      }
    }
  }

  // 4) Kiểm tra bảng lesson_v4_blueprints (bao gồm cả video_url chính LẪN part_videos_json Phần 2/3, 3/3 cho Android/iOS & Web!)
  if (tableExists(db, "lesson_v4_blueprints") && tableExists(db, "courses")) {
    const hasPartVideosCol = hasColumnSafeV34(db, "lesson_v4_blueprints", "part_videos_json");
    const bpWhere = hasPartVideosCol
      ? sql`bp.video_url LIKE ${pattern} OR COALESCE(bp.part_videos_json, '') LIKE ${pattern}`
      : sql`bp.video_url LIKE ${pattern}`;
    const bpRows = dbAll<{
      course_id: number;
      position?: number;
      is_free_preview?: number;
      status?: string;
    }>(
      db,
      sql`SELECT bp.course_id, bp.position, bp.is_free_preview, c.status
          FROM lesson_v4_blueprints bp
          INNER JOIN courses c ON c.id = bp.course_id
          WHERE ${bpWhere}
          LIMIT 10`,
    );
    for (const bp of bpRows) {
      matchedAnyGatedResource = true;
      const cid = Number(bp.course_id);
      const isPublished = bp.status === "published" && !archivedIds.has(cid);
      if (viewer.role === "owner" || viewer.role === "teacher") {
        return { allowed: true, status: 200, isPublicSample: false, reason: "STAFF_V4_BP_DRIVE" };
      }
      if (!isPublished) continue;
      if (Number(bp.is_free_preview ?? 0) === 1 || Number(bp.position ?? 0) === 1) {
        return { allowed: true, status: 200, isPublicSample: true, reason: "V4_BP_FREE_PREVIEW_DRIVE" };
      }
      if (viewer.role === "student" && viewer.studentId && (isStudentEnrolledInCourse(cid) || isStudentPlusActive())) {
        return { allowed: true, status: 200, isPublicSample: false, reason: "STUDENT_ENTITLED_V4_BP_DRIVE" };
      }
    }
  }

  if (matchedAnyGatedResource) {
    return {
      allowed: false,
      status: viewer.role === "guest" ? 401 : 403,
      isPublicSample: false,
      reason: viewer.role === "guest" ? "DRIVE_VIDEO_AUTH_REQUIRED" : "DRIVE_VIDEO_ENTITLEMENT_REQUIRED",
    };
  }
  return { allowed: false, status: 403, isPublicSample: false, reason: "DRIVE_VIDEO_NOT_REGISTERED" };
}

export function isAuthorizedDriveVideoId(db: unknown, driveFileId: string): boolean {
  return authorizeDriveVideoAccessW3(db, driveFileId, {
    role: "guest",
    isOwner: false,
    teacherId: null,
    studentId: null,
  }).allowed;
}

export function schedulePrewarmPreviewVideosV34(db: unknown, standaloneDir: string): void {
  const timer = setTimeout(async () => {
    try {
      ensureV34SchemaAndHygiene(db);
      if (!tableExists(db, "solution_videos")) return;
      const rows = dbAll<{ video_url: string }>(
        db,
        sql`
          SELECT DISTINCT video_url
          FROM solution_videos
          WHERE video_url LIKE '/api/media/drive-mp4/%' OR video_url LIKE '%drive.google.com%'
          ORDER BY id ASC
          LIMIT 16
        `,
      );
      for (const r of rows) {
        const fid = extractGoogleDriveFileId(r.video_url);
        if (fid) {
          await ensureGoogleDriveMp4CachedOnDisk(standaloneDir, fid);
        }
      }
    } catch {}
  }, 5000);
  if (typeof (timer as unknown as { unref?: () => void }).unref === "function") {
    (timer as unknown as { unref: () => void }).unref();
  }
}

export function serveLocalMp4WithIosByteRange(
  req: Request,
  filePath: string,
  contentType = "video/mp4",
  cacheControl = "private, max-age=3600",
): Response {
  const file = Bun.file(filePath);
  const size = file.size;
  if (!Number.isFinite(size) || size <= 0) {
    return new Response(req.method === "HEAD" ? null : "not found", {
      status: 404,
      headers: {
        ...BASE_SECURITY_HEADERS,
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  }
  const baseHeaders: Record<string, string> = {
    ...BASE_SECURITY_HEADERS,
    "content-type": contentType || "video/mp4",
    "accept-ranges": "bytes",
    "cache-control": cacheControl,
  };
  const reject416 = (): Response => {
    const errBody = "range not satisfiable";
    return new Response(req.method === "HEAD" ? null : errBody, {
      status: 416,
      headers: {
        ...BASE_SECURITY_HEADERS,
        "content-type": "text/plain; charset=utf-8",
        "accept-ranges": "bytes",
        "cache-control": "no-store",
        "content-range": `bytes */${size}`,
        "content-length": String(Buffer.byteLength(errBody, "utf8")),
      },
    });
  };

  const range = req.headers.get("range");
  if (range !== null && range.trim() !== "") {
    const trimmed = range.trim();
    const m = /^bytes=(\d*)-(\d*)$/i.exec(trimmed);
    if (!m || (m[1] === "" && m[2] === "") || size <= 0) {
      return reject416();
    }
    let start: number;
    let end: number;
    if (m[1] === "") {
      const suffix = Number(m[2]);
      if (!Number.isFinite(suffix) || suffix <= 0) {
        return reject416();
      }
      start = Math.max(0, size - suffix);
      end = size - 1;
    } else {
      start = Number(m[1]);
      const rawEnd = m[2] === "" ? size - 1 : Number(m[2]);
      if (!Number.isFinite(start) || !Number.isFinite(rawEnd) || start < 0 || start >= size || start > rawEnd) {
        return reject416();
      }
      end = Math.min(rawEnd, size - 1);
    }
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= size) {
      return reject416();
    }
    return new Response(req.method === "HEAD" ? null : file.slice(start, end + 1), {
      status: 206,
      headers: {
        ...baseHeaders,
        "content-length": String(end - start + 1),
        "content-range": `bytes ${start}-${end}/${size}`,
      },
    });
  }
  return new Response(req.method === "HEAD" ? null : file, {
    status: 200,
    headers: { ...baseHeaders, "content-length": String(size) },
  });
}

export async function resolveAndStreamSolutionVideoV34(opts: {
  req: Request;
  standaloneDir: string;
  rtBlobs: {
    resolve: (key: string, opts?: { exp?: string; sig?: string }) => { path: string; meta: { contentType: string; sizeBytes: number } } | null;
    getUrl: (key: string, opts?: { expiresInSeconds?: number; public?: boolean }) => Promise<string>;
  };
  blobKey: string | null;
  videoUrl: string | null;
}): Promise<Response> {
  const { req, standaloneDir, rtBlobs, blobKey, videoUrl } = opts;

  const tryDiskCandidates = (rawRel: string): string | null => {
    const clean = rawRel.replace(/^\/+/, "").replace(/^blobs\//, "").replace(/\.\./g, "");
    if (!clean) return null;
    const roots = [standaloneDir, "/srv/hoc-toan", "/app", process.cwd()];
    const baseName = clean.split("/").pop() ?? clean;
    for (const r of roots) {
      const candidates = [
        resolve(r, clean),
        resolve(r, "blobs", clean),
        resolve(r, "blobs", "data", clean),
        resolve(r, "blobs", "lesson-videos", clean.replace(/^lesson-videos\//, "")),
        resolve(r, "blobs", "lesson-videos", baseName),
        resolve(r, "blobs", "solution-videos", clean),
        resolve(r, "blobs", "solution-videos", baseName),
        resolve(r, "blobs", "casio-videos", clean.replace(/^casio-videos\//, "")),
        resolve(r, "data", "blobs", clean),
      ];
      for (const c of candidates) {
        try {
          if (existsSync(c) && statSync(c).isFile() && statSync(c).size > 0) return c;
        } catch {}
      }
    }
    if (/\.mp4$/i.test(baseName)) {
      const casioHit = resolveCasioMp4OnDiskW4(
        baseName,
        roots.map((r) => resolve(r, "blobs", "casio-videos")),
      );
      if (casioHit) return casioHit;
    }
    return null;
  };

  const driveIdFromUrl = extractGoogleDriveFileId(videoUrl) || extractGoogleDriveFileId(blobKey);
  if (driveIdFromUrl) {
    const cachedMp4 = await ensureGoogleDriveMp4CachedOnDisk(standaloneDir, driveIdFromUrl);
    if (cachedMp4) {
      return serveLocalMp4WithIosByteRange(req, cachedMp4, "video/mp4", "private, max-age=86400");
    }
  }

  if (blobKey) {
    try {
      const signed = await rtBlobs.getUrl(blobKey, { expiresInSeconds: 1800 });
      if (signed) {
        const u = new URL(signed, "http://localhost");
        const rawKey = decodeURIComponent(u.pathname.replace(/^\/media\//, ""));
        const hit = rtBlobs.resolve(rawKey, {
          exp: u.searchParams.get("exp") ?? undefined,
          sig: u.searchParams.get("sig") ?? undefined,
        });
        if (hit && existsSync(hit.path)) {
          return serveLocalMp4WithIosByteRange(req, hit.path, hit.meta.contentType || "video/mp4");
        }
      }
    } catch {}
    const diskHit = tryDiskCandidates(blobKey);
    if (diskHit) {
      return serveLocalMp4WithIosByteRange(req, diskHit, "video/mp4");
    }
  }

  if (videoUrl) {
    const trimmed = videoUrl.trim();
    if (trimmed.startsWith("/media/")) {
      const keyPart = decodeURIComponent(trimmed.slice("/media/".length).split("?")[0] ?? "");
      try {
        const signed = await rtBlobs.getUrl(keyPart, { expiresInSeconds: 1800 });
        const u = new URL(signed, "http://localhost");
        const hit = rtBlobs.resolve(keyPart, {
          exp: u.searchParams.get("exp") ?? undefined,
          sig: u.searchParams.get("sig") ?? undefined,
        });
        if (hit && existsSync(hit.path)) {
          return serveLocalMp4WithIosByteRange(req, hit.path, hit.meta.contentType || "video/mp4");
        }
      } catch {}
      const diskHit = tryDiskCandidates(keyPart);
      if (diskHit) return serveLocalMp4WithIosByteRange(req, diskHit, "video/mp4");
    }
    if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
      const diskHit = tryDiskCandidates(trimmed);
      if (diskHit) return serveLocalMp4WithIosByteRange(req, diskHit, "video/mp4", "public, max-age=86400");
    }
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      return Response.redirect(trimmed, 302);
    }
  }

  return new Response("not found", { status: 404 });
}

export interface SepayPgFormPayload {
  enabled: boolean;
  actionUrl: string;
  fields: Record<string, string>;
}

export function buildSepayPgCheckoutFormForOrder(
  db: unknown,
  opts: {
    orderCode: string;
    amountVnd: number;
    description: string;
    originUrl: string;
  },
): SepayPgFormPayload {
  const uiCfg = getStorefrontUiConfigV35(db);
  const payCfg = getPaymentAndCheckoutConfigV36(db);
  // Chỉ mở luồng nhảy sang pay.sepay.vn khi Thầy Đông CHỦ ĐỘNG BẬT thanh toán Thẻ tín dụng trong Admin!
  if (!uiCfg.checkoutUi.enableCreditCardCheckout || !payCfg.pgEnabled) {
    return {
      enabled: false,
      actionUrl: "https://pay.sepay.vn/v1/checkout/init",
      fields: {},
    };
  }
  const merchantId = payCfg.pgMerchantId;
  const secretKey = payCfg.pgSecretKey;
  if (!merchantId || !secretKey) {
    return {
      enabled: false,
      actionUrl: "https://pay.sepay.vn/v1/checkout/init",
      fields: {},
    };
  }
  const cleanOrigin = opts.originUrl.replace(/\/+$/, "") || "https://hocgihocdi.online";
  const unsignedFields: Record<string, string> = {
    merchant: merchantId,
    currency: "VND",
    order_amount: String(Math.max(1000, Math.round(opts.amountVnd))),
    operation: "PURCHASE",
    order_description: opts.description.slice(0, 120),
    order_invoice_number: opts.orderCode,
    payment_method: "CARD",
    success_url: `${cleanOrigin}/thanh-toan/${encodeURIComponent(opts.orderCode)}?paid=1`,
    error_url: `${cleanOrigin}/thanh-toan/${encodeURIComponent(opts.orderCode)}?error=1`,
    cancel_url: `${cleanOrigin}/thanh-toan/${encodeURIComponent(opts.orderCode)}`,
  };
  const signedString = Object.entries(unsignedFields)
    .map(([k, v]) => `${k}=${v}`)
    .join(",");
  const signature = createHmac("sha256", secretKey).update(signedString, "utf8").digest("base64");
  return {
    enabled: true,
    actionUrl: "https://pay.sepay.vn/v1/checkout/init",
    fields: {
      ...unsignedFields,
      signature,
    },
  };
}

export async function checkSepayTransactionsApiForOrder(
  db: unknown,
  opts: { orderCode: string; expectedAmountVnd: number; force?: boolean },
): Promise<{ checked: boolean; matched: boolean; txId: string | null; amountIn: number }> {
  const payCfg = getPaymentAndCheckoutConfigV36(db);
  const token = (payCfg.sepayApiToken || process.env.SEPAY_API_TOKEN || "").trim();
  if (!token) {
    return { checked: false, matched: false, txId: null, amountIn: 0 };
  }
  const codeUpper = opts.orderCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!codeUpper) return { checked: false, matched: false, txId: null, amountIn: 0 };

  const now = Date.now();
  const lastCheck = apiCheckThrottleByOrder.get(codeUpper) ?? 0;
  if (!opts.force && now - lastCheck < 8_000) {
    return { checked: false, matched: false, txId: null, amountIn: 0 };
  }
  apiCheckThrottleByOrder.set(codeUpper, now);

  try {
    const bank = resolveUnifiedOwnerBank(db);
    const accParam = bank.accountNumber ? `&account_number=${encodeURIComponent(bank.accountNumber)}` : "";
    const res = await fetch(`https://my.sepay.vn/userapi/transactions/list?limit=35${accParam}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      return { checked: true, matched: false, txId: null, amountIn: 0 };
    }
    const data = (await res.json()) as {
      transactions?: Array<{
        id?: string | number;
        amount_in?: string | number;
        transaction_content?: string;
        code?: string | null;
      }>;
    };
    const list = Array.isArray(data?.transactions) ? data.transactions : [];
    let sumIn = 0;
    let firstTxId: string | null = null;
    for (const tx of list) {
      const compactContent = `${tx.code ?? ""} ${tx.transaction_content ?? ""}`
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "");
      const amtIn = Number(tx.amount_in ?? 0);
      if (amtIn > 0 && compactContent.includes(codeUpper)) {
        sumIn += amtIn;
        if (!firstTxId && tx.id !== undefined) firstTxId = `sepay_api_${tx.id}`;
      }
    }
    if (sumIn >= opts.expectedAmountVnd && firstTxId) {
      return { checked: true, matched: true, txId: firstTxId, amountIn: sumIn };
    }
    return { checked: true, matched: false, txId: null, amountIn: sumIn };
  } catch {
    return { checked: true, matched: false, txId: null, amountIn: 0 };
  }
}

function maskEmailPublic(raw: string): string {
  const s = String(raw ?? "").trim();
  const at = s.indexOf("@");
  if (at <= 1) return s;
  const local = s.slice(0, at);
  const domain = s.slice(at);
  if (local.length <= 3) return `${local[0]}••${domain}`;
  return `${local.slice(0, 3)}•••${local.slice(-1)}${domain}`;
}

export function getPublicCheckoutOrderDetailsV36(
  db: unknown,
  rawOrderCode: string,
  claimToken: string,
  originUrl: string,
  currentSessionToken?: string | null,
): Record<string, unknown> | null {
  ensureV34SchemaAndHygiene(db);
  const orderCode = String(rawOrderCode ?? "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  if (!orderCode) return null;

  const uiCfg = getStorefrontUiConfigV35(db);
  const checkoutUi = uiCfg.checkoutUi;
  const bank = resolveUnifiedOwnerBank(db);
  const bankSlug = resolveVietQrBankSlug(bank.bankBin, bank.bankName);
  const accClean = (bank.accountNumber || "").replace(/\D+/g, "");
  // Theo đúng chỉ đạo của Thầy Đông: mặc định ẨN tên cá nhân VƯƠNG THỊ BÉ; nếu bật thì dùng nhãn tùy chỉnh của thầy!
  const effectiveAccountHolder = checkoutUi.showAccountHolderOnCheckout
    ? (checkoutUi.customAccountHolderLabel.trim() || bank.accountHolder)
    : "";

  const buildQrUrls = (amt: number, code: string) => ({
    vietQrOnlyUrl: accClean
      ? `https://vietqr.app/img?acc=${encodeURIComponent(accClean)}&bank=${encodeURIComponent(bankSlug)}&amount=${Math.round(amt)}&des=${encodeURIComponent(code)}&template=compact`
      : null,
    vietQrDownloadUrl: accClean
      ? `https://vietqr.app/img?acc=${encodeURIComponent(accClean)}&bank=${encodeURIComponent(bankSlug)}&amount=${Math.round(amt)}&des=${encodeURIComponent(code)}&template=compact&download=true`
      : null,
    sepayQrFallbackUrl: accClean
      ? `https://qr.sepay.vn/img?acc=${encodeURIComponent(accClean)}&bank=${encodeURIComponent(bankSlug)}&amount=${Math.round(amt)}&des=${encodeURIComponent(code)}&template=compact`
      : null,
  });

  if (orderCode === "DEMO") {
    const demoAmt = 199_000;
    return {
      found: true,
      isDemoPreview: true,
      orderKind: "showroom",
      orderCode: "HTDEMO2027",
      status: "pending",
      courseId: 22,
      productTitle: "Kho Đề Thi Thử Tốt Nghiệp THPT 2026–2027 Các Trường & Sở (Xem thử giao diện)",
      basePriceVnd: 199_000,
      discountAmountVnd: 0,
      amountVnd: demoAmt,
      buyerEmailDisplay: "hocsinh@gmail.com",
      canEditEmail: true,
      createdAt: Date.now(),
      bank: {
        bankBin: bank.bankBin,
        bankName: bank.bankName || bankSlug,
        bankSlug,
        accountNumber: accClean || "Chưa cấu hình STK",
        accountHolder: effectiveAccountHolder,
        configured: Boolean(accClean),
      },
      ...buildQrUrls(demoAmt, "HTDEMO2027"),
      sepayPgForm: buildSepayPgCheckoutFormForOrder(db, {
        orderCode: "HTDEMO2027",
        amountVnd: demoAmt,
        description: "Thanh toan don HTDEMO2027",
        originUrl,
      }),
      checkoutUi,
    };
  }

  // 1) Tra trong bảng orders (Khóa học / Bộ đề / Combo / Vé 7 ngày)
  if (tableExists(db, "orders")) {
    const ord = dbAll<Record<string, unknown>>(
      db,
      sql`
        SELECT o.*,
               c.title AS course_title,
               pb.title AS bundle_title
        FROM orders o
        LEFT JOIN courses c ON c.id = o.course_id
        LEFT JOIN product_bundles pb ON pb.id = o.bundle_id
        WHERE o.order_code = ${orderCode}
        LIMIT 1
      `,
    )[0];

    if (ord) {
      const claimHash = String(ord.claim_token_hash ?? "");
      const hasValidClaim = Boolean(claimToken && claimHash && sha256HexLocal(claimToken.trim()) === claimHash);
      const rawEmail = String(ord.learner_email ?? "");
      const amt = Number(ord.amount_vnd ?? 0);
      const origAmt = Number(ord.original_amount_vnd ?? amt) || amt;
      const discAmt = Number(ord.discount_amount_vnd ?? Math.max(0, origAmt - amt));
      let claimResult = null;
      if (ord.status === "paid" && hasValidClaim) {
        try {
          claimResult = claimPaidShowroomOrderSession(db, {
            orderCode,
            claimToken: claimToken.trim(),
            currentSessionToken: currentSessionToken ?? null,
            peekOnly: true,
          });
        } catch {}
      }
      return {
        found: true,
        isDemoPreview: false,
        orderKind: "showroom",
        orderCode,
        status: String(ord.status ?? "pending"),
        courseId: Number(ord.course_id ?? 0),
        productTitle: String(ord.bundle_title || ord.course_title || `Gói học trực tuyến #${ord.course_id}`),
        basePriceVnd: origAmt,
        discountAmountVnd: discAmt,
        amountVnd: amt,
        buyerEmailDisplay: hasValidClaim ? rawEmail : maskEmailPublic(rawEmail),
        claimedPaidAt: ord.claimed_paid_at ? Number(ord.claimed_paid_at) : null,
        canEditEmail: hasValidClaim && ord.status !== "paid",
        createdAt: Number(ord.created_at ?? Date.now()),
        claim: claimResult,
        bank: {
          bankBin: bank.bankBin,
          bankName: bank.bankName || bankSlug,
          bankSlug,
          accountNumber: accClean,
          accountHolder: effectiveAccountHolder,
          configured: Boolean(accClean),
        },
        ...buildQrUrls(amt, orderCode),
        sepayPgForm: buildSepayPgCheckoutFormForOrder(db, {
          orderCode,
          amountVnd: amt,
          description: `Thanh toan don ${orderCode}`,
          originUrl,
        }),
        checkoutUi,
      };
    }
  }

  // 2) Tra trong bảng shuffle_credit_orders (Đơn nạp lượt Trộn đề Giáo viên)
  if (tableExists(db, "shuffle_credit_orders")) {
    const sOrd = dbAll<Record<string, unknown>>(
      db,
      sql`SELECT * FROM shuffle_credit_orders WHERE order_code = ${orderCode} LIMIT 1`,
    )[0];
    if (sOrd) {
      const amt = Number(sOrd.amount_vnd ?? 0);
      return {
        found: true,
        isDemoPreview: false,
        orderKind: "shuffle",
        orderCode,
        status: String(sOrd.status ?? "pending"),
        courseId: 0,
        productTitle: `Gói nạp +${Number(sOrd.credits ?? 0)} lượt Trộn đề Giáo viên`,
        basePriceVnd: amt,
        discountAmountVnd: 0,
        amountVnd: amt,
        buyerEmailDisplay: maskEmailPublic(String(sOrd.teacher_email ?? "")),
        canEditEmail: false,
        createdAt: Number(sOrd.created_at ?? Date.now()),
        bank: {
          bankBin: bank.bankBin,
          bankName: bank.bankName || bankSlug,
          bankSlug,
          accountNumber: accClean,
          accountHolder: effectiveAccountHolder,
          configured: Boolean(accClean),
        },
        ...buildQrUrls(amt, orderCode),
        sepayPgForm: buildSepayPgCheckoutFormForOrder(db, {
          orderCode,
          amountVnd: amt,
          description: `Thanh toan don ${orderCode}`,
          originUrl,
        }),
        checkoutUi,
      };
    }
  }

  // 3) Tra trong bảng student_plus_orders (Đơn Học sinh Plus)
  if (tableExists(db, "student_plus_orders")) {
    const pOrd = dbAll<Record<string, unknown>>(
      db,
      sql`SELECT * FROM student_plus_orders WHERE order_code = ${orderCode} LIMIT 1`,
    )[0];
    if (pOrd) {
      const amt = Number(pOrd.amount_vnd ?? 0);
      return {
        found: true,
        isDemoPreview: false,
        orderKind: "student_plus",
        orderCode,
        status: String(pOrd.status ?? "pending"),
        courseId: 0,
        productTitle: String(pOrd.package_label || `Gói Học Tốt Plus (+${Number(pOrd.duration_days ?? 30)} ngày)`),
        basePriceVnd: amt,
        discountAmountVnd: 0,
        amountVnd: amt,
        buyerEmailDisplay: "",
        canEditEmail: false,
        createdAt: Number(pOrd.created_at ?? Date.now()),
        bank: {
          bankBin: bank.bankBin,
          bankName: bank.bankName || bankSlug,
          bankSlug,
          accountNumber: accClean,
          accountHolder: effectiveAccountHolder,
          configured: Boolean(accClean),
        },
        ...buildQrUrls(amt, orderCode),
        sepayPgForm: buildSepayPgCheckoutFormForOrder(db, {
          orderCode,
          amountVnd: amt,
          description: `Thanh toan don ${orderCode}`,
          originUrl,
        }),
        checkoutUi,
      };
    }
  }

  return null;
}

// Trích xuất mã đơn HT... thông minh (kể cả khi ngân hàng chèn khoảng trắng hoặc dấu gạch ngang)
function findMatchingOrderCodeInTextV36(
  db: unknown,
  rawText: string,
): { orderCode: string; kind: "showroom" | "shuffle" | "student_plus" } | null {
  const upper = String(rawText ?? "").toUpperCase();
  const compact = upper.replace(/[^A-Z0-9]/g, "");
  if (!compact) return null;

  // 1) Quét trực tiếp mẫu HT + 6..14 ký tự chữ/số
  const directMatches = [...upper.matchAll(/\b(HT[A-Z0-9]{6,16})\b/g)].map((m) => m[1]!);
  for (const cand of directMatches) {
    if (tableExists(db, "orders")) {
      const hit = dbAll<{ order_code: string }>(
        db,
        sql`SELECT order_code FROM orders WHERE order_code = ${cand} LIMIT 1`,
      )[0];
      if (hit?.order_code) return { orderCode: hit.order_code, kind: "showroom" };
    }
    if (tableExists(db, "shuffle_credit_orders")) {
      const hit2 = dbAll<{ order_code: string }>(
        db,
        sql`SELECT order_code FROM shuffle_credit_orders WHERE order_code = ${cand} LIMIT 1`,
      )[0];
      if (hit2?.order_code) return { orderCode: hit2.order_code, kind: "shuffle" };
    }
    if (tableExists(db, "student_plus_orders")) {
      const hit3 = dbAll<{ order_code: string }>(
        db,
        sql`SELECT order_code FROM student_plus_orders WHERE order_code = ${cand} LIMIT 1`,
      )[0];
      if (hit3?.order_code) return { orderCode: hit3.order_code, kind: "student_plus" };
    }
  }

  // 2) Quét đối chiếu trên chuỗi đã gọt sạch dấu cách/gạch với các đơn gần đây
  if (tableExists(db, "orders")) {
    const recentOrders = dbAll<{ order_code: string }>(
      db,
      sql`SELECT order_code FROM orders WHERE order_code IS NOT NULL AND order_code != '' ORDER BY id DESC LIMIT 120`,
    );
    for (const r of recentOrders) {
      const c = r.order_code.toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (c.length >= 6 && compact.includes(c)) {
        return { orderCode: r.order_code, kind: "showroom" };
      }
    }
  }
  if (tableExists(db, "shuffle_credit_orders")) {
    const recentSh = dbAll<{ order_code: string }>(
      db,
      sql`SELECT order_code FROM shuffle_credit_orders ORDER BY id DESC LIMIT 60`,
    );
    for (const r of recentSh) {
      const c = String(r.order_code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (c.length >= 6 && compact.includes(c)) {
        return { orderCode: r.order_code, kind: "shuffle" };
      }
    }
  }
  if (tableExists(db, "student_plus_orders")) {
    const recentPl = dbAll<{ order_code: string }>(
      db,
      sql`SELECT order_code FROM student_plus_orders ORDER BY id DESC LIMIT 60`,
    );
    for (const r of recentPl) {
      const c = String(r.order_code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (c.length >= 6 && compact.includes(c)) {
        return { orderCode: r.order_code, kind: "student_plus" };
      }
    }
  }
  return null;
}

function mirrorToLegacySepayLog(
  db: unknown,
  txId: string,
  amount: number,
  status: string,
  note: string,
  rawPayload: string,
  orderId: number | null = null,
): void {
  if (!tableExists(db, "sepay_webhook_logs")) return;
  try {
    const nowSec = Math.floor(Date.now() / 1000);
    const existing = dbAll<{ id: number }>(
      db,
      sql`SELECT id FROM sepay_webhook_logs WHERE sepay_transaction_id = ${txId} LIMIT 1`,
    )[0];
    if (existing) {
      dbRun(
        db,
        sql`
          UPDATE sepay_webhook_logs
          SET status = ${status},
              note = ${note.slice(0, 400)},
              order_id = COALESCE(${orderId}, order_id)
          WHERE id = ${existing.id}
        `,
      );
    } else {
      dbRun(
        db,
        sql`
          INSERT INTO sepay_webhook_logs (
            sepay_transaction_id, order_id, status, amount, note, payload_json, received_at
          ) VALUES (
            ${txId}, ${orderId}, ${status}, ${Math.round(amount)}, ${note.slice(0, 400)}, ${rawPayload.slice(0, 4000)}, ${nowSec}
          )
        `,
      );
    }
  } catch {}
}


export async function recoverPaidOrderFromForensicLogsV38(
  db: unknown,
  rawOrderCode: string,
  expectedAmountVnd: number,
): Promise<{ recovered: boolean; txId: string; amountIn: number }> {
  ensureV34SchemaAndHygiene(db);
  const cleanCode = String(rawOrderCode ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (cleanCode.length < 6 || !tableExists(db, "sepay_webhook_forensic_logs_v36")) {
    return { recovered: false, txId: "", amountIn: 0 };
  }
  const ownerBank = resolveUnifiedOwnerBank(db);
  const cleanOwnerAcc = (ownerBank.accountNumber || "").replace(/\D+/g, "");

  const logs = dbAll<{
    id: number;
    sepay_tx_id: string;
    account_number: string;
    transfer_type: string;
    amount_vnd: number;
    raw_content: string;
    extracted_order_code: string;
    match_status: string;
  }>(
    db,
    sql`
      SELECT id, sepay_tx_id, account_number, transfer_type, amount_vnd, raw_content, extracted_order_code, match_status
        FROM sepay_webhook_forensic_logs_v36
       WHERE transfer_type = 'in'
         AND auth_ok = 1
         AND amount_vnd >= ${Math.max(1, Math.round(expectedAmountVnd))}
       ORDER BY id DESC
       LIMIT 120
    `,
  );

  for (const lg of logs) {
    const incomingAcc = String(lg.account_number ?? "").replace(/\D+/g, "");
    if (
      cleanOwnerAcc &&
      incomingAcc &&
      incomingAcc !== cleanOwnerAcc &&
      !incomingAcc.endsWith(cleanOwnerAcc) &&
      !cleanOwnerAcc.endsWith(incomingAcc)
    ) {
      continue;
    }
    const hay = `${lg.extracted_order_code ?? ""} ${lg.raw_content ?? ""}`
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");
    if (!hay.includes(cleanCode)) continue;

    const txId = lg.sepay_tx_id || `forensic_${lg.id}`;
    const out = await fulfillAnyOrderByCodeV36(db, cleanCode, txId, Number(lg.amount_vnd ?? 0), "sepay");
    if (out.fulfilled || out.alreadyPaid) {
      try {
        dbRun(
          db,
          sql`
            UPDATE sepay_webhook_forensic_logs_v36
               SET auth_ok = 1,
                   extracted_order_code = ${cleanCode},
                   match_status = 'fulfilled',
                   note = ${`Đã hồi tố & mở khóa tự động đơn ${cleanCode} từ Nhật ký Forensic.`}
             WHERE id = ${lg.id}
          `,
        );
      } catch {}
      return { recovered: true, txId, amountIn: Number(lg.amount_vnd ?? 0) };
    }
  }
  return { recovered: false, txId: "", amountIn: 0 };
}

async function recoverPendingOrdersFromForensicLogsV38(db: unknown): Promise<void> {
  if (!tableExists(db, "orders") || !tableExists(db, "sepay_webhook_forensic_logs_v36")) return;
  const pendingRows = dbAll<{ order_code: string; amount_vnd: number }>(
    db,
    sql`
      SELECT order_code, amount_vnd
        FROM orders
       WHERE status = 'pending'
         AND order_code IS NOT NULL
         AND order_code != ''
       ORDER BY id DESC
       LIMIT 60
    `,
  );
  for (const r of pendingRows) {
    if (r.order_code && Number(r.amount_vnd ?? 0) > 0) {
      await recoverPaidOrderFromForensicLogsV38(db, r.order_code, Number(r.amount_vnd));
    }
  }
}

export async function fulfillAnyOrderByCodeV36(
  db: unknown,
  orderCode: string,
  txId: string,
  paidAmountVnd: number,
  paidVia: string,
  opts?: { allowVerifiedManualOverride?: boolean },
): Promise<{ fulfilled: boolean; alreadyPaid: boolean; note: string; orderId: number | null }> {
  const cleanCode = orderCode.trim().toUpperCase();
  const cleanTxId = String(txId ?? "").trim();
  const allowManualZero = Boolean(opts?.allowVerifiedManualOverride);

  // P0-4 Guard: Tuyệt đối cấm mở khóa đơn tự động khi số tiền <= 0 hoặc không hợp lệ!
  if (!allowManualZero && (!Number.isFinite(paidAmountVnd) || paidAmountVnd <= 0)) {
    return {
      fulfilled: false,
      alreadyPaid: false,
      note: `V104_REJECT_ZERO_OR_NEGATIVE_AMOUNT: Từ chối duyệt tự động đơn ${cleanCode} với số tiền ${String(paidAmountVnd)}đ.`,
      orderId: null,
    };
  }

  // Khóa Idempotency trên tx_id của SePay: 1 giao dịch ngân hàng không bao giờ được mở 2 đơn khác nhau
  dbRun(
    db,
    sql`CREATE TABLE IF NOT EXISTS sepay_processed_tx_v104 (
      tx_id TEXT PRIMARY KEY NOT NULL,
      order_code TEXT NOT NULL,
      paid_amount_vnd INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    )`,
  );
  if (cleanTxId && !cleanTxId.startsWith("manual_")) {
    const existingTx = dbAll<{ order_code: string }>(
      db,
      sql`SELECT order_code FROM sepay_processed_tx_v104 WHERE tx_id = ${cleanTxId} LIMIT 1`,
    )[0];
    if (existingTx) {
      if (existingTx.order_code === cleanCode) {
        return { fulfilled: true, alreadyPaid: true, note: `Giao dịch ${cleanTxId} đã được xử lý cho đơn ${cleanCode}.`, orderId: null };
      }
      return {
        fulfilled: false,
        alreadyPaid: false,
        note: `V104_DUPLICATE_SEPAY_TX_ID: Giao dịch ${cleanTxId} đã gắn với đơn ${existingTx.order_code}, từ chối gắn trùng sang ${cleanCode}.`,
        orderId: null,
      };
    }
  }

  // 1) Đơn Khóa học / Bộ đề / Combo (bảng orders)
  if (tableExists(db, "orders")) {
    const ord = dbAll<{
      id: number;
      course_id: number;
      amount_vnd: number;
      status: string;
      learner_name: string;
      learner_email: string;
    }>(db, sql`SELECT id, course_id, amount_vnd, status, learner_name, learner_email FROM orders WHERE order_code = ${cleanCode} LIMIT 1`)[0];

    if (ord) {
      if (ord.status === "paid") {
        return { fulfilled: true, alreadyPaid: true, note: `Đơn ${cleanCode} đã mở khóa trước đó.`, orderId: ord.id };
      }
      if (!allowManualZero && (ord.amount_vnd <= 0 || paidAmountVnd < ord.amount_vnd)) {
        return {
          fulfilled: false,
          alreadyPaid: false,
          note: `Chuyển thiếu: nhận ${paidAmountVnd.toLocaleString("vi-VN")}đ / cần ${ord.amount_vnd.toLocaleString("vi-VN")}đ cho đơn ${cleanCode}.`,
          orderId: ord.id,
        };
      }
      const now = Date.now();
      const updatedRes = dbAll<{ id: number }>(
        db,
        sql`SELECT id FROM orders WHERE id = ${ord.id} AND status = 'pending' LIMIT 1`,
      )[0];
      if (!updatedRes && ord.status !== "quarantined_unpaid_audit") {
        return { fulfilled: false, alreadyPaid: false, note: `Đơn ${cleanCode} không ở trạng thái chờ thanh toán (${ord.status}).`, orderId: ord.id };
      }
      const safePaidVia = paidVia === "manual" ? "manual" : "sepay";
      dbRun(
        db,
        sql`UPDATE orders SET status = 'paid', paid_via = ${safePaidVia}, updated_at = ${now} WHERE id = ${ord.id}`,
      );
      if (cleanTxId && !cleanTxId.startsWith("manual_")) {
        dbRun(
          db,
          sql`INSERT OR IGNORE INTO sepay_processed_tx_v104 (tx_id, order_code, paid_amount_vnd, created_at) VALUES (${cleanTxId}, ${cleanCode}, ${Math.round(paidAmountVnd)}, ${now})`,
        );
      }
      await fulfillShowroomOrderSideEffects(db, ord.id, null, now);

      // Nếu học sinh đã đăng ký yêu cầu xuất Hóa đơn điện tử cho đơn này thì tự phát hành bản nháp/hóa đơn
      if (tableExists(db, "order_invoice_requests")) {
        const invReq = dbAll<{
          buyer_name: string;
          tax_code: string;
          address: string;
          receiver_email: string;
          einvoice_status: string;
        }>(db, sql`SELECT * FROM order_invoice_requests WHERE order_code = ${cleanCode} LIMIT 1`)[0];
        if (invReq && invReq.einvoice_status === "pending") {
          const crsTitle =
            dbAll<{ title: string }>(db, sql`SELECT title FROM courses WHERE id = ${ord.course_id} LIMIT 1`)[0]?.title ??
            `Gói học #${ord.course_id}`;
          await saveInvoiceRequestAndMaybeCreateSepayEInvoice(db, {
            orderCode: cleanCode,
            buyerName: invReq.buyer_name,
            taxCode: invReq.tax_code,
            address: invReq.address,
            receiverEmail: invReq.receiver_email,
            itemName: crsTitle,
            amountVnd: ord.amount_vnd,
            isOrderPaid: true,
          }).catch(() => undefined);
        }
      }

      return {
        fulfilled: true,
        alreadyPaid: false,
        note: `Đã mở khóa tự động đơn ${cleanCode} (${ord.learner_email}) & gửi biên lai Email!`,
        orderId: ord.id,
      };
    }
  }

  // 2) Đơn nạp lượt Trộn đề Giáo viên
  const ownerBank = resolveUnifiedOwnerBank(db);
  try {
    if (allowManualZero && paidAmountVnd <= 0) {
      adminMarkShuffleOrderPaid(db, cleanCode);
      return { fulfilled: true, alreadyPaid: false, note: `Đã duyệt thủ công (Step-Up) đơn nạp lượt Trộn đề ${cleanCode}.`, orderId: null };
    }
    const shRes = tryFulfillSepayShuffleOrder(db, {
      orderCode: cleanCode,
      txId,
      transferAmount: paidAmountVnd,
      incomingAccountNumber: ownerBank.accountNumber,
      ownerBankAccountNumber: ownerBank.accountNumber,
    });
    if (shRes.matched) {
      return {
        fulfilled: shRes.logStatus === "fulfilled",
        alreadyPaid: shRes.logStatus === "duplicate",
        note: shRes.note || `Đã xử lý đơn nạp lượt ${cleanCode} (${shRes.logStatus}).`,
        orderId: null,
      };
    }
    const shPgRes = tryFulfillSepayPgShuffleOrder(db, {
      orderCode: cleanCode,
      txId,
      paidAmountVnd,
    });
    if (shPgRes.matched) {
      return {
        fulfilled: shPgRes.logStatus === "fulfilled",
        alreadyPaid: shPgRes.logStatus === "duplicate",
        note: shPgRes.note || `Đã xử lý đơn PG nạp lượt ${cleanCode}.`,
        orderId: null,
      };
    }
  } catch {}

  // 3) Đơn Học sinh Plus
  try {
    if (allowManualZero && paidAmountVnd <= 0) {
      adminMarkStudentPlusOrderPaid(db, cleanCode);
      return { fulfilled: true, alreadyPaid: false, note: `Đã duyệt thủ công (Step-Up) đơn Học sinh Plus ${cleanCode}.`, orderId: null };
    }
    const plRes = tryFulfillSepayStudentPlusOrder(db, {
      orderCode: cleanCode,
      txId,
      transferAmount: paidAmountVnd,
      incomingAccountNumber: ownerBank.accountNumber,
      ownerBankAccountNumber: ownerBank.accountNumber,
    });
    if (plRes.matched) {
      return {
        fulfilled: plRes.logStatus === "fulfilled",
        alreadyPaid: plRes.logStatus === "duplicate",
        note: plRes.note || `Đã xử lý đơn Học sinh Plus ${cleanCode}.`,
        orderId: null,
      };
    }
    const plPgRes = tryFulfillSepayPgStudentPlusOrder(db, {
      orderCode: cleanCode,
      txId,
      paidAmountVnd,
    });
    if (plPgRes.matched) {
      return {
        fulfilled: plPgRes.logStatus === "fulfilled",
        alreadyPaid: plPgRes.logStatus === "duplicate",
        note: plPgRes.note || `Đã xử lý đơn PG Học sinh Plus ${cleanCode}.`,
        orderId: null,
      };
    }
  } catch {}

  return {
    fulfilled: false,
    alreadyPaid: false,
    note: `Không tìm thấy đơn hàng nào khớp mã ${cleanCode}.`,
    orderId: null,
  };
}

const SEPAY_HMAC_MAX_SKEW_MS = 300_000; // ±300 giây

function isFreshSepayHmacTimestampW3(tsHeader: string, nowMs: number): boolean {
  const clean = tsHeader.trim();
  if (!clean || !/^\d{10,13}$/.test(clean)) return false;
  const raw = Number(clean);
  if (!Number.isFinite(raw) || raw <= 0) return false;
  const tsMs = clean.length <= 10 ? raw * 1000 : raw;
  return Math.abs(nowMs - tsMs) <= SEPAY_HMAC_MAX_SKEW_MS;
}

export function ensureSepayProcessedWebhooksSchemaW3(rawSqlite: unknown, db: unknown): void {
  const ddl = `
    CREATE TABLE IF NOT EXISTS sepay_processed_webhooks (
      dedup_key TEXT PRIMARY KEY,
      sepay_tx_id TEXT NOT NULL,
      endpoint TEXT NOT NULL,
      order_code TEXT NOT NULL,
      amount_vnd INTEGER NOT NULL,
      outcome_status TEXT NOT NULL,
      processed_at_ms INTEGER NOT NULL
    )
  `;
  try {
    if (rawSqlite && typeof (rawSqlite as { exec?: (s: string) => void }).exec === "function") {
      (rawSqlite as { exec: (s: string) => void }).exec(ddl);
      return;
    }
    dbRun(db, sql.raw(ddl));
  } catch {
    // Bỏ qua nếu kết nối read-only
  }
}

function verifyHmacCandidate(rawBody: string, timestamp: string | null, signatureHeader: string, secret: string): boolean {
  const cleanSig = signatureHeader.trim().replace(/^sha256=/i, "").replace(/^hmac-sha256=/i, "").trim();
  if (!cleanSig || !secret) return false;
  const ts = timestamp ? timestamp.trim() : "";
  const payloads = ts
    ? [`${ts}.${rawBody}`, rawBody, `${ts}:${rawBody}`, `${ts}\n${rawBody}`, `${rawBody}.${ts}`]
    : [rawBody];
  for (const p of payloads) {
    const hex = createHmac("sha256", secret).update(p, "utf8").digest("hex");
    if (safeTimingEqual(cleanSig.toLowerCase(), hex.toLowerCase())) return true;
    const b64 = createHmac("sha256", secret).update(p, "utf8").digest("base64");
    if (safeTimingEqual(cleanSig, b64)) return true;
  }
  return false;
}

export async function handleSepayUniversalWebhookV36(
  req: Request,
  db: unknown,
  ip: string,
  endpointPath = "/sepay-webhook",
  explicitRawSqlite?: unknown,
): Promise<Response> {
  const rawSqlite = extractRawSqliteFromDrizzle(db, explicitRawSqlite);
  ensureV34SchemaAndHygiene(db);
  const now = Date.now();
  const rawBody = await req.text().catch(() => "");

  const authHeader = (req.headers.get("authorization") ?? "").trim();
  const sigHeader = (req.headers.get("x-sepay-signature") ?? "").trim();
  const tsHeader = (req.headers.get("x-sepay-timestamp") ?? "").trim();
  const xSecretHeader = (req.headers.get("x-secret-key") ?? req.headers.get("x-api-key") ?? "").trim();

  let authScheme = "None";
  let extractedToken = "";
  if (/^Apikey\s+/i.test(authHeader)) {
    authScheme = "Apikey";
    extractedToken = authHeader.replace(/^Apikey\s+/i, "").trim();
  } else if (sigHeader) {
    authScheme = "HMAC-SHA256";
    extractedToken = sigHeader;
  } else if (xSecretHeader) {
    authScheme = "X-Secret-Key";
    extractedToken = xSecretHeader;
  } else if (/^Bearer\s+/i.test(authHeader)) {
    authScheme = "Bearer";
    extractedToken = authHeader.replace(/^Bearer\s+/i, "").trim();
  }

  let parsed: Record<string, unknown> | null = null;
  try {
    const j = JSON.parse(rawBody);
    if (j && typeof j === "object") parsed = j as Record<string, unknown>;
  } catch {
    parsed = null;
  }

  const isPgIpn = Boolean(parsed && typeof parsed.notification_type === "string" && parsed.order);
  const pgOrderObj = isPgIpn && parsed?.order && typeof parsed.order === "object" ? (parsed.order as Record<string, unknown>) : null;
  const pgTxObj =
    isPgIpn && parsed?.transaction && typeof parsed.transaction === "object"
      ? (parsed.transaction as Record<string, unknown>)
      : null;

  const sepayTxId = isPgIpn
    ? String(pgTxObj?.transaction_id ?? pgOrderObj?.order_invoice_number ?? `pg_${now}`)
    : String(parsed?.id ?? `raw_${now}`);
  const gateway = isPgIpn ? String(pgTxObj?.payment_method ?? "SePay_PG") : String(parsed?.gateway ?? "");
  const accountNumber = isPgIpn ? "" : String(parsed?.accountNumber ?? "");
  const transferType = isPgIpn
    ? String(parsed?.notification_type ?? "") === "ORDER_PAID"
      ? "in"
      : "ignore"
    : String(parsed?.transferType ?? "in");
  const amountVnd = isPgIpn
    ? Math.round(Number(pgOrderObj?.order_amount ?? 0))
    : Math.round(Number(parsed?.transferAmount ?? 0));
  const rawContent = isPgIpn
    ? String(pgOrderObj?.order_invoice_number ?? "")
    : [parsed?.code, parsed?.content, parsed?.description].filter(Boolean).join(" | ");

  // BƯỚC 0 (BẤT BIẾN): GHI NHẬT KÝ FORENSIC NGAY LẬP TỨC TRƯỚC MỌI KIỂM TRA XÁC THỰC!
  dbRun(
    db,
    sql`
      INSERT INTO sepay_webhook_forensic_logs_v36 (
        received_at, source_ip, endpoint, auth_scheme, auth_preview, auth_ok,
        sepay_tx_id, gateway, account_number, transfer_type, amount_vnd,
        raw_content, extracted_order_code, match_status, note, http_status, raw_payload
      ) VALUES (
        ${now}, ${ip.slice(0, 80)}, ${endpointPath}, ${authScheme}, ${maskSecretVisualV36(extractedToken)}, 0,
        ${sepayTxId}, ${gateway}, ${accountNumber}, ${transferType}, ${amountVnd},
        ${rawContent.slice(0, 500)}, '', 'received', 'Đang xử lý...', 200, ${rawBody.slice(0, 4000)}
      )
    `,
  );
  const forensicId = dbAll<{ id: number }>(db, sql`SELECT last_insert_rowid() AS id`)[0]?.id ?? 0;

  const finalizeWebhook = (
    httpStatus: number,
    authOk: boolean,
    matchStatus: string,
    extractedCode: string,
    note: string,
    orderId: number | null,
    responseBody: Record<string, unknown>,
  ): Response => {
    try {
      dbRun(
        db,
        sql`
          UPDATE sepay_webhook_forensic_logs_v36
          SET auth_ok = ${authOk ? 1 : 0},
              extracted_order_code = ${extractedCode},
              match_status = ${matchStatus},
              note = ${note.slice(0, 450)},
              http_status = ${httpStatus}
          WHERE id = ${forensicId}
        `,
      );
      mirrorToLegacySepayLog(db, sepayTxId, amountVnd, matchStatus, note, rawBody, orderId);
    } catch {}
    return new Response(JSON.stringify(responseBody), {
      status: httpStatus,
      headers: {
        ...BASE_SECURITY_HEADERS,
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  };

  if (!parsed) {
    return finalizeWebhook(400, false, "invalid_json", "", "Payload không phải JSON hợp lệ.", null, {
      success: false,
      message: "invalid json",
    });
  }

  // BƯỚC 1: XÁC THỰC ĐA CHUẨN FAIL-CLOSED (W3-M6: gỡ bỏ hoàn toàn fail-open, bắt buộc secret & kiểm tra ±300s với HMAC-SHA256)
  const payCfg = getPaymentAndCheckoutConfigV36(db);
  const primaryWebhookSecrets = [
    payCfg.webhookSecretKey,
    (process.env.SEPAY_WEBHOOK_SECRET ?? "").trim(),
    payCfg.pgIpnSecretKey,
  ].filter(Boolean);
  const fallbackAllSecrets = Array.from(
    new Set(
      [
        ...primaryWebhookSecrets,
        payCfg.pgSecretKey,
        (process.env.SEPAY_PG_SECRET_KEY ?? "").trim(),
        payCfg.sepayApiToken,
        (process.env.SEPAY_API_TOKEN ?? "").trim(),
        (process.env.SEPAY_API_KEY ?? "").trim(),
      ].filter(Boolean),
    ),
  );

  if (fallbackAllSecrets.length === 0) {
    recordAuthAuditLog(rawSqlite as any, {
      eventType: "sepay_webhook_blocked",
      actorRole: "sepay_webhook",
      accountKeyRaw: endpointPath,
      ip,
      outcome: "deny",
      detailCode: "WEBHOOK_SECRET_NOT_CONFIGURED",
    });
    return finalizeWebhook(
      401,
      false,
      "secret_not_configured",
      findMatchingOrderCodeInTextV36(db, rawContent)?.orderCode ?? "",
      "Chưa cấu hình khóa bí mật Webhook SePay trên máy chủ (WEBHOOK_SECRET_NOT_CONFIGURED).",
      null,
      { success: false, code: "WEBHOOK_SECRET_NOT_CONFIGURED", message: "webhook secret not configured" },
    );
  }

  if (authScheme === "HMAC-SHA256" && !isFreshSepayHmacTimestampW3(tsHeader, now)) {
    recordAuthAuditLog(rawSqlite as any, {
      eventType: "sepay_webhook_blocked",
      actorRole: "sepay_webhook",
      accountKeyRaw: endpointPath,
      ip,
      outcome: "deny",
      detailCode: "HMAC_TIMESTAMP_EXPIRED",
    });
    return finalizeWebhook(
      401,
      false,
      "hmac_timestamp_rejected",
      findMatchingOrderCodeInTextV36(db, rawContent)?.orderCode ?? "",
      `Thiếu hoặc quá hạn X-SePay-Timestamp (vượt quá ±300 giây so với giờ máy chủ).`,
      null,
      { success: false, code: "HMAC_TIMESTAMP_EXPIRED", message: "hmac timestamp out of window" },
    );
  }

  let authOk = false;
  let authNote = "";

  const rawApikeyToken = /^Apikey\s+/i.test(authHeader)
    ? authHeader.replace(/^Apikey\s+/i, "").trim()
    : /^Bearer\s+/i.test(authHeader)
      ? authHeader.replace(/^Bearer\s+/i, "").trim()
      : "";

  for (const sec of fallbackAllSecrets) {
    if (sigHeader && verifyHmacCandidate(rawBody, tsHeader || null, sigHeader, sec)) {
      authOk = true;
      authNote = "Khớp chữ ký HMAC-SHA256";
      break;
    }
    if (extractedToken && safeTimingEqual(extractedToken, sec)) {
      authOk = true;
      authNote = `Khớp khóa ${authScheme}`;
      break;
    }
    if (rawApikeyToken && safeTimingEqual(rawApikeyToken, sec)) {
      authOk = true;
      authNote = "Khớp khóa Authorization Header";
      break;
    }
    if (xSecretHeader && safeTimingEqual(xSecretHeader, sec)) {
      authOk = true;
      authNote = "Khớp khóa X-Secret-Key";
      break;
    }
  }

  // V5.1.1: Tự động đối soát ngược qua SePay Official Bank API (TLS Pull-Verification)
  // khi chữ ký HMAC trên trang my.sepay.vn lệch với khóa lưu cục bộ nhưng máy chủ có sepayApiToken hợp lệ!
  if (!authOk && transferType === "in" && (payCfg.sepayApiToken || (process.env.SEPAY_API_TOKEN ?? "").trim())) {
    const candidateOrd = findMatchingOrderCodeInTextV36(db, rawContent);
    if (candidateOrd?.orderCode) {
      try {
        const pullCheck = await checkSepayTransactionsApiForOrder(db, {
          orderCode: candidateOrd.orderCode,
          expectedAmountVnd: Math.max(1, amountVnd),
          force: true,
        });
        if (pullCheck.matched) {
          authOk = true;
          authNote = `Xác thực đối soát trực tiếp qua SePay Bank API (${pullCheck.txId ?? "TLS Pull-Verified"})`;
        }
      } catch {}
    }
  }

  if (!authOk) {
    recordAuthAuditLog(rawSqlite as any, {
      eventType: "sepay_webhook_blocked",
      actorRole: "sepay_webhook",
      accountKeyRaw: endpointPath,
      ip,
      outcome: "deny",
      detailCode: "SEPAY_AUTH_REJECTED",
    });
    return finalizeWebhook(
      401,
      false,
      "auth_rejected",
      findMatchingOrderCodeInTextV36(db, rawContent)?.orderCode ?? "",
      `Sai khóa xác thực Webhook (SePay gửi kiểu ${authScheme} ${maskSecretVisualV36(extractedToken) || "trống"}). Thầy có thể bấm [Khớp đơn & Mở khóa ngay] ngay tại dòng này!`,
      null,
      { success: false, code: "AUTH_REJECTED", message: "unauthorized" },
    );
  }

  // Chống xử lý trùng ID giao dịch SePay (tầng đọc nhanh trước khi khóa ghi nguyên tử)
  const priorFulfilled = dbAll<{ id: number }>(
    db,
    sql`
      SELECT id FROM sepay_webhook_forensic_logs_v36
      WHERE sepay_tx_id = ${sepayTxId} AND match_status = 'fulfilled' AND id != ${forensicId}
      LIMIT 1
    `,
  )[0];
  if (priorFulfilled) {
    return finalizeWebhook(200, true, "duplicate", "", `Giao dịch ${sepayTxId} đã được duyệt trước đó.`, null, {
      success: true,
      duplicate: true,
    });
  }

  if (transferType !== "in") {
    return finalizeWebhook(200, true, "ignored_out", "", `Bỏ qua biến động không phải tiền vào (${transferType}).`, null, {
      success: true,
    });
  }

  // Kiểm tra số tài khoản nhận (chỉ chặn khi thầy đã cấu hình STK và payload có trả STK khác hẳn)
  if (!isPgIpn && accountNumber) {
    const ownerBank = resolveUnifiedOwnerBank(db);
    const cleanIncomingAcc = accountNumber.replace(/\D+/g, "");
    const cleanOwnerAcc = (ownerBank.accountNumber || "").replace(/\D+/g, "");
    if (
      cleanOwnerAcc &&
      cleanIncomingAcc &&
      cleanIncomingAcc !== cleanOwnerAcc &&
      !cleanIncomingAcc.endsWith(cleanOwnerAcc) &&
      !cleanOwnerAcc.endsWith(cleanIncomingAcc)
    ) {
      // Lưu ý: Nếu là tài khoản ảo VA (subAccount) khớp thì vẫn cho qua
      const subAcc = String(parsed?.subAccount ?? "").replace(/\D+/g, "");
      if (!subAcc || (subAcc !== cleanOwnerAcc && !rawContent.toUpperCase().includes("HT"))) {
        return finalizeWebhook(
          200,
          true,
          "wrong_account",
          "",
          `Tiền vào STK ${accountNumber} khác STK nhận đã cấu hình (${ownerBank.accountNumber}). Có thể bấm Khớp thủ công nếu đúng.`,
          null,
          { success: true },
        );
      }
    }
  }

  const foundOrder = findMatchingOrderCodeInTextV36(db, rawContent);
  const isPhase2MarketplacePayload = /\bHT(?:DUO|MKT|AFF|SPLIT)[A-Z0-9]{3,}\b/i.test(rawContent);
  const canQuarantineSuspense = amountVnd > 0 && hasSqliteTable(rawSqlite, "suspense_cash_obligations") && hasSqliteTable(rawSqlite, "system_identity");

  // W3-M6: Khóa chống Replay nguyên tử bằng BEGIN IMMEDIATE trên bảng sepay_processed_webhooks
  // TRƯỚC mọi thao tác mở khóa đơn / cộng quyền / hạch toán Sổ Tiền Treo.
  const dedupKey = `${isPgIpn ? "pg" : "bank"}:${sepayTxId}`;
  const initialOrderCode = foundOrder?.orderCode ?? "";
  ensureSepayProcessedWebhooksSchemaW3(rawSqlite, db);
  if (
    rawSqlite &&
    typeof (rawSqlite as { exec?: (s: string) => void }).exec === "function" &&
    typeof (rawSqlite as { query?: (s: string) => { run: (...args: unknown[]) => unknown } }).query === "function"
  ) {
    const sq = rawSqlite as {
      exec: (s: string) => void;
      query: (s: string) => { run: (...args: unknown[]) => unknown };
    };
    let inTx = false;
    try {
      sq.exec("BEGIN IMMEDIATE");
      inTx = true;
      sq.query(
        `INSERT INTO sepay_processed_webhooks (
           dedup_key, sepay_tx_id, endpoint, order_code, amount_vnd, outcome_status, processed_at_ms
         ) VALUES (?, ?, ?, ?, ?, 'processing', ?)`,
      ).run(dedupKey, sepayTxId, endpointPath, initialOrderCode, amountVnd, now);
      sq.exec("COMMIT");
      inTx = false;
    } catch (lockErr) {
      if (inTx) {
        try { sq.exec("ROLLBACK"); } catch {}
      }
      const errMsg = lockErr instanceof Error ? lockErr.message : String(lockErr);
      if (/UNIQUE|PRIMARY KEY|CONSTRAINT/i.test(errMsg)) {
        recordAuthAuditLog(rawSqlite as any, {
          eventType: "sepay_webhook_blocked",
          actorRole: "sepay_webhook",
          accountKeyRaw: dedupKey,
          ip,
          outcome: "deny",
          detailCode: "SEPAY_REPLAY_DUPLICATE",
        });
        return finalizeWebhook(
          200,
          true,
          "duplicate",
          initialOrderCode,
          `Giao dịch ${sepayTxId} đã được ghi nhận nguyên tử trước đó (chống replay).`,
          null,
          { success: true, duplicate: true },
        );
      }
      throw lockErr;
    }
  } else {
    try {
      dbRun(
        db,
        sql`INSERT INTO sepay_processed_webhooks (
              dedup_key, sepay_tx_id, endpoint, order_code, amount_vnd, outcome_status, processed_at_ms
            ) VALUES (${dedupKey}, ${sepayTxId}, ${endpointPath}, ${initialOrderCode}, ${amountVnd}, 'processing', ${now})`,
      );
    } catch (lockErr) {
      const errMsg = lockErr instanceof Error ? lockErr.message : String(lockErr);
      if (/UNIQUE|PRIMARY KEY|CONSTRAINT/i.test(errMsg)) {
        return finalizeWebhook(
          200,
          true,
          "duplicate",
          initialOrderCode,
          `Giao dịch ${sepayTxId} đã được ghi nhận trước đó (chống replay).`,
          null,
          { success: true, duplicate: true },
        );
      }
      throw lockErr;
    }
  }

  const updateDedupOutcome = (outcomeStatus: string, resolvedOrderCode: string): void => {
    try {
      dbRun(
        db,
        sql`UPDATE sepay_processed_webhooks
            SET outcome_status = ${outcomeStatus}, order_code = ${resolvedOrderCode}
            WHERE dedup_key = ${dedupKey}`,
      );
    } catch {}
  };

  if (!foundOrder) {
    let obligationId: number | undefined;
    if (canQuarantineSuspense && rawSqlite) {
      const q = routeSepayIncomingWithSuspenseQuarantineDb(rawSqlite, {
        sepayTxId,
        orderCodeRaw: rawContent.slice(0, 120),
        transferAmountVnd: amountVnd,
        targetCourseOwnerId: null,
        isPhase2MarketplacePayload,
        nowMs: now,
      });
      obligationId = q.obligationId;
    }
    const statusLabel = isPhase2MarketplacePayload ? "quarantined_phase2_off" : "no_match";
    updateDedupOutcome(statusLabel, "");
    return finalizeWebhook(
      200,
      true,
      statusLabel,
      "",
      `Đã nhận ${amountVnd.toLocaleString("vi-VN")}đ (${authNote}) nhưng nội dung "${rawContent.slice(0, 120)}" không khớp đơn mở bán Phase 1${obligationId ? ` -> Đã hạch toán Sổ Tiền Treo 24h (#${obligationId})` : ""}.`,
      null,
      { success: true, ...(obligationId ? { quarantined: true, obligationId } : {}) },
    );
  }

  if (canQuarantineSuspense && rawSqlite) {
    let targetCourseOwnerId = 0;
    if (foundOrder.kind === "showroom" && tableExists(db, "orders")) {
      const ownerRow = dbAll<{ owner_id: number }>(
        db,
        sql`SELECT COALESCE(c.owner_id, 0) AS owner_id FROM orders o LEFT JOIN courses c ON c.id = o.course_id WHERE o.order_code = ${foundOrder.orderCode} LIMIT 1`,
      )[0];
      targetCourseOwnerId = Number(ownerRow?.owner_id ?? 0);
    }
    const q = routeSepayIncomingWithSuspenseQuarantineDb(rawSqlite, {
      sepayTxId,
      orderCodeRaw: foundOrder.orderCode,
      transferAmountVnd: amountVnd,
      targetCourseOwnerId,
      isPhase2MarketplacePayload,
      nowMs: now,
    });
    if (q.outcome === "QUARANTINED_TO_SUSPENSE_24H") {
      updateDedupOutcome("quarantined_phase2_off", foundOrder.orderCode);
      return finalizeWebhook(
        200,
        true,
        "quarantined_phase2_off",
        foundOrder.orderCode,
        `Phase 2 đang TẮT trên Production: đã cách ly ${amountVnd.toLocaleString("vi-VN")}đ của mã ${foundOrder.orderCode} vào Sổ Tiền Treo 24h (#${q.obligationId ?? 0}) chờ hoàn trả.`,
        null,
        { success: true, quarantined: true, obligationId: q.obligationId ?? 0 },
      );
    }
  }

  const outcome = await fulfillAnyOrderByCodeV36(
    db,
    foundOrder.orderCode,
    sepayTxId,
    amountVnd,
    isPgIpn ? "sepay_pg" : "sepay",
  );
  const finalStatus = outcome.alreadyPaid ? "duplicate" : outcome.fulfilled ? "fulfilled" : "underpaid";
  updateDedupOutcome(finalStatus, foundOrder.orderCode);

  return finalizeWebhook(
    200,
    true,
    finalStatus,
    foundOrder.orderCode,
    `${outcome.note} (${authNote})`,
    outcome.orderId,
    outcome.alreadyPaid ? { success: true, duplicate: true } : { success: true },
  );
}

export async function saveInvoiceRequestAndMaybeCreateSepayEInvoice(
  db: unknown,
  opts: {
    orderCode: string;
    buyerName: string;
    taxCode?: string;
    address?: string;
    receiverEmail: string;
    itemName: string;
    amountVnd: number;
    isOrderPaid: boolean;
  },
): Promise<{
  saved: true;
  einvoiceStatus: string;
  trackingCode: string;
  trackingUrl: string;
}> {
  ensureV34SchemaAndHygiene(db);
  const now = Date.now();
  const code = opts.orderCode.trim().toUpperCase();
  const buyerName = opts.buyerName.trim();
  const taxCode = (opts.taxCode ?? "").trim();
  const address = (opts.address ?? "").trim();
  const receiverEmail = opts.receiverEmail.trim().toLowerCase();

  dbRun(
    db,
    sql`
      INSERT INTO order_invoice_requests (
        order_code, buyer_name, tax_code, address, receiver_email,
        einvoice_status, created_at, updated_at
      ) VALUES (
        ${code}, ${buyerName}, ${taxCode}, ${address}, ${receiverEmail},
        'pending', ${now}, ${now}
      )
      ON CONFLICT(order_code) DO UPDATE SET
        buyer_name = excluded.buyer_name,
        tax_code = excluded.tax_code,
        address = excluded.address,
        receiver_email = excluded.receiver_email,
        updated_at = excluded.updated_at
    `,
  );

  const payCfg = getPaymentAndCheckoutConfigV36(db);
  const einvoiceToken = payCfg.einvoiceToken;
  const providerAccountId = payCfg.einvoiceProviderAccountId;
  if (!einvoiceToken || !providerAccountId || !opts.isOrderPaid) {
    return {
      saved: true,
      einvoiceStatus: "pending",
      trackingCode: "",
      trackingUrl: "",
    };
  }

  try {
    const isoNow = new Date(now + 7 * 3600_000).toISOString().replace("T", " ").slice(0, 19);
    const payload = {
      template_code: payCfg.einvoiceTemplateCode || "2",
      invoice_series: payCfg.einvoiceSeries || "C26HKD",
      issued_date: isoNow,
      currency: "VND",
      provider_account_id: providerAccountId,
      buyer: {
        name: buyerName,
        ...(taxCode ? { tax_code: taxCode } : {}),
        ...(address ? { address } : {}),
        email: receiverEmail,
      },
      items: [
        {
          line_number: 1,
          line_type: 1,
          item_code: code,
          item_name: opts.itemName.slice(0, 200),
          unit: "gói",
          quantity: 1,
          unit_price: Math.round(opts.amountVnd),
        },
      ],
      is_draft: process.env.SEPAY_EINVOICE_AUTO_ISSUE !== "1",
    };

    const res = await fetch("https://einvoice-api.sepay.vn/v1/invoices/create", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${einvoiceToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(6000),
    });
    const jsonOut = (await res.json().catch(() => ({}))) as {
      data?: { tracking_code?: string; tracking_url?: string };
      message?: string;
    };
    if (res.ok && jsonOut?.data) {
      const st = payload.is_draft ? "draft_created" : "issued";
      const tCode = String(jsonOut.data.tracking_code ?? "");
      const tUrl = String(jsonOut.data.tracking_url ?? "");
      dbRun(
        db,
        sql`
          UPDATE order_invoice_requests
          SET einvoice_status = ${st},
              einvoice_tracking_code = ${tCode},
              einvoice_tracking_url = ${tUrl},
              einvoice_error = '',
              updated_at = ${Date.now()}
          WHERE order_code = ${code}
        `,
      );
      return { saved: true, einvoiceStatus: st, trackingCode: tCode, trackingUrl: tUrl };
    }
    const errMsg = String(jsonOut?.message ?? `HTTP ${res.status}`).slice(0, 240);
    dbRun(
      db,
      sql`UPDATE order_invoice_requests SET einvoice_error = ${errMsg}, updated_at = ${Date.now()} WHERE order_code = ${code}`,
    );
  } catch (err) {
    const errMsg = (err instanceof Error ? err.message : "Lỗi kết nối eInvoice").slice(0, 240);
    dbRun(
      db,
      sql`UPDATE order_invoice_requests SET einvoice_error = ${errMsg}, updated_at = ${Date.now()} WHERE order_code = ${code}`,
    );
  }

  return { saved: true, einvoiceStatus: "pending", trackingCode: "", trackingUrl: "" };
}

export function isTestOrderRowW4(row: {
  is_test_order?: number | null;
  order_code?: string | null;
  learner_name?: string | null;
  learner_email?: string | null;
  course_title?: string | null;
  bundle_title?: string | null;
}): boolean {
  if (Number(row.is_test_order ?? 0) === 1) return true;
  const name = String(row.learner_name ?? "").toLowerCase();
  const email = String(row.learner_email ?? "").toLowerCase();
  const code = String(row.order_code ?? "").toLowerCase();
  const title = `${row.course_title ?? ""} ${row.bundle_title ?? ""}`.toLowerCase();
  if (
    name.includes("kiểm tra sepay") ||
    name.includes("kiem tra sepay") ||
    name.includes("test sepay") ||
    name.includes("đơn test") ||
    name.includes("don test") ||
    name.includes("nháp test") ||
    name.includes("nhap test") ||
    name.includes("test order") ||
    title.includes("kiểm tra sepay") ||
    title.includes("kiem tra sepay") ||
    title.includes("đơn test") ||
    email.endsWith("@synthetic.invalid") ||
    email.endsWith(".test") ||
    email.includes("+test@") ||
    email.startsWith("test-sepay") ||
    code.startsWith("test") ||
    code.startsWith("httest")
  ) {
    return true;
  }
  return false;
}

export function getShowroomOrdersAdminSummary(db: unknown) {
  ensureV34SchemaAndHygiene(db);
  const payCfg = getPaymentAndCheckoutConfigV36(db);
  const mailConfigured = isEmailConfiguredV36(db);
  if (!tableExists(db, "orders")) {
    return {
      todayRevenueVnd: 0,
      last30dRevenueVnd: 0,
      totalPaidRevenueVnd: 0,
      paidCount: 0,
      pendingCount: 0,
      testOrderCount: 0,
      testOrdersRevenueVnd: 0,
      invoicePendingCount: 0,
      sepayApiTokenConfigured: Boolean(payCfg.sepayApiToken),
      sepayEInvoiceConfigured: Boolean(payCfg.einvoiceToken),
      emailConfigured: mailConfigured,
      orders: [],
    };
  }
  const now = Date.now();
  const vnOffset = 7 * 3600_000;
  const startOfTodayVnMs = Math.floor((now + vnOffset) / 86_400_000) * 86_400_000 - vnOffset;
  const thirtyDaysAgoMs = now - 30 * 86_400_000;
  const hasIsTestCol = hasColumnSafeV34(db, "orders", "is_test_order");
  const hasClaimedPaidCol = hasColumnSafeV34(db, "orders", "claimed_paid_at");
  const hasExpiredAtCol = hasColumnSafeV34(db, "orders", "expired_at");
  const hasExpiresAtCol = hasColumnSafeV34(db, "orders", "expires_at");
  const hasBundleCol = hasColumnSafeV34(db, "orders", "bundle_id");
  const hasBundlesTbl = tableExists(db, "product_bundles");
  const hasCoursesTbl = tableExists(db, "courses");

  // W4-9 (R41-040) + Đợt 5.2 (B1): Tính KPI doanh thu thực thu, loại sạch đơn test & đơn quá hạn khỏi pendingCount
  const allOrderMetrics = dbAll<{
    amount_vnd: number;
    status: string;
    updated_at: number;
    is_test_order?: number;
    claimed_paid_at?: number | null;
    expired_at?: number | null;
    expires_at?: number | null;
    order_code?: string;
    learner_name?: string;
    learner_email?: string;
    course_title?: string | null;
    bundle_title?: string | null;
  }>(
    db,
    sql.raw(`
      SELECT
        o.amount_vnd,
        o.status,
        o.updated_at,
        ${hasIsTestCol ? "COALESCE(o.is_test_order, 0)" : "0"} AS is_test_order,
        ${hasClaimedPaidCol ? "o.claimed_paid_at" : "NULL"} AS claimed_paid_at,
        ${hasExpiredAtCol ? "o.expired_at" : "NULL"} AS expired_at,
        ${hasExpiresAtCol ? "o.expires_at" : "NULL"} AS expires_at,
        o.order_code,
        o.learner_name,
        o.learner_email,
        ${hasCoursesTbl ? "c.title" : "NULL"} AS course_title,
        ${hasBundlesTbl && hasBundleCol ? "pb.title" : "NULL"} AS bundle_title
      FROM orders o
      ${hasCoursesTbl ? "LEFT JOIN courses c ON c.id = o.course_id" : ""}
      ${hasBundlesTbl && hasBundleCol ? "LEFT JOIN product_bundles pb ON pb.id = o.bundle_id" : ""}
    `),
  );

  let todayRev = 0;
  let d30Rev = 0;
  let allRev = 0;
  let paidCnt = 0;
  let pendingCnt = 0;
  let expiredCnt = 0;
  let testOrderCount = 0;
  let testOrdersRevenueVnd = 0;
  for (const r of allOrderMetrics) {
    const isTest = isTestOrderRowW4(r);
    const amt = Number(r.amount_vnd ?? 0);
    const upd = Number(r.updated_at ?? 0);
    const updMs = upd > 0 && upd < 1e11 ? upd * 1000 : upd;
    const effStatus = computeEffectiveOrderStatus(
      {
        status: r.status,
        expiredAt: r.expired_at,
        expiresAt: r.expires_at,
        claimedPaidAt: r.claimed_paid_at,
      },
      now,
    );
    if (isTest) {
      if (effStatus === "paid") {
        testOrderCount += 1;
        testOrdersRevenueVnd += amt;
      }
      continue;
    }
    if (effStatus === "paid") {
      paidCnt += 1;
      allRev += amt;
      if (updMs >= thirtyDaysAgoMs) d30Rev += amt;
      if (updMs >= startOfTodayVnMs) todayRev += amt;
    } else if (effStatus === "expired") {
      expiredCnt += 1;
    } else if (!hasClaimedPaidCol || (r.claimed_paid_at !== null && r.claimed_paid_at !== undefined)) {
      pendingCnt += 1;
    }
  }

  const invPending = tableExists(db, "order_invoice_requests")
    ? (dbAll<{ cnt: number }>(
        db,
        sql`SELECT COUNT(*) AS cnt FROM order_invoice_requests WHERE einvoice_status = 'pending'`,
      )[0]?.cnt ?? 0)
    : 0;

  const rows = dbAll<{
    id: number;
    order_code: string;
    learner_name: string;
    learner_email: string;
    amount_vnd: number;
    status: string;
    claimed_paid_at: number | null;
    expired_at: number | null;
    expires_at: number | null;
    course_id: number;
    bundle_id: number | null;
    is_test_order: number;
    created_at: number;
    updated_at: number;
    course_title: string | null;
    bundle_title: string | null;
    inv_buyer_name: string | null;
    inv_tax_code: string | null;
    inv_address: string | null;
    inv_email: string | null;
    inv_status: string | null;
  }>(
    db,
    sql.raw(`
      SELECT
        o.id,
        o.order_code,
        o.learner_name,
        o.learner_email,
        o.amount_vnd,
        o.status,
        ${hasClaimedPaidCol ? "o.claimed_paid_at" : "NULL"} AS claimed_paid_at,
        ${hasExpiredAtCol ? "o.expired_at" : "NULL"} AS expired_at,
        ${hasExpiresAtCol ? "o.expires_at" : "NULL"} AS expires_at,
        o.course_id,
        ${hasBundleCol ? "o.bundle_id" : "NULL"} AS bundle_id,
        ${hasIsTestCol ? "COALESCE(o.is_test_order, 0)" : "0"} AS is_test_order,
        o.created_at,
        o.updated_at,
        ${hasCoursesTbl ? "c.title" : "NULL"} AS course_title,
        ${hasBundlesTbl && hasBundleCol ? "pb.title" : "NULL"} AS bundle_title,
        ${tableExists(db, "order_invoice_requests") ? "ir.buyer_name" : "NULL"} AS inv_buyer_name,
        ${tableExists(db, "order_invoice_requests") ? "ir.tax_code" : "NULL"} AS inv_tax_code,
        ${tableExists(db, "order_invoice_requests") ? "ir.address" : "NULL"} AS inv_address,
        ${tableExists(db, "order_invoice_requests") ? "ir.receiver_email" : "NULL"} AS inv_email,
        ${tableExists(db, "order_invoice_requests") ? "ir.einvoice_status" : "NULL"} AS inv_status
      FROM orders o
      ${hasCoursesTbl ? "LEFT JOIN courses c ON c.id = o.course_id" : ""}
      ${hasBundlesTbl && hasBundleCol ? "LEFT JOIN product_bundles pb ON pb.id = o.bundle_id" : ""}
      ${tableExists(db, "order_invoice_requests") ? "LEFT JOIN order_invoice_requests ir ON ir.order_code = o.order_code" : ""}
      ORDER BY o.id DESC
      LIMIT 80
    `),
  );

  return {
    todayRevenueVnd: todayRev,
    last30dRevenueVnd: d30Rev,
    totalPaidRevenueVnd: allRev,
    paidCount: paidCnt,
    pendingCount: pendingCnt,
    expiredCount: expiredCnt,
    testOrderCount,
    testOrdersRevenueVnd,
    invoicePendingCount: Number(invPending),
    sepayApiTokenConfigured: Boolean(payCfg.sepayApiToken),
    sepayEInvoiceConfigured: Boolean(payCfg.einvoiceToken),
    emailConfigured: mailConfigured,
    orders: rows.map((r) => ({
      id: r.id,
      orderCode: r.order_code,
      learnerName: r.learner_name,
      learnerEmail: r.learner_email,
      amountVnd: r.amount_vnd,
      status: computeEffectiveOrderStatus(
        {
          status: r.status,
          expiredAt: r.expired_at,
          expiresAt: r.expires_at,
          claimedPaidAt: r.claimed_paid_at,
        },
        now,
      ),
      expiredAt: r.expired_at ?? null,
      isTestOrder: isTestOrderRowW4(r),
      productTitle: r.bundle_title || r.course_title || `Khóa học #${r.course_id}`,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      invoiceRequest: r.inv_buyer_name
        ? {
            buyerName: r.inv_buyer_name,
            taxCode: r.inv_tax_code ?? "",
            address: r.inv_address ?? "",
            receiverEmail: r.inv_email ?? "",
            status: r.inv_status ?? "pending",
          }
        : null,
    })),
  };
}

// ============================================================================
// PHẦN C: BỘ TÁCH ĐỀ LATEX EX_TEST THUẦN THUẬT TOÁN (0% AI — CHẠY TỨC THÌ 50MS)
// ============================================================================
interface DeterministicTexQuestion {
  questionType: "multiple_choice" | "true_false" | "short_answer";
  promptTex: string;
  options: string[];
  answerTex: string;
  explanationTex: string;
  level: number;
}

function readBalancedBraces(text: string, openBracePos: number): { content: string; endPos: number } | null {
  if (text[openBracePos] !== "{") return null;
  let depth = 0;
  let i = openBracePos;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        return { content: text.slice(openBracePos + 1, i), endPos: i + 1 };
      }
    }
    i += 1;
  }
  return null;
}

function skipWsAndOptionalBracket(text: string, pos: number): number {
  let i = pos;
  while (i < text.length && /\s/.test(text[i]!)) i += 1;
  if (text[i] === "[") {
    let depth = 1;
    i += 1;
    while (i < text.length && depth > 0) {
      if (text[i] === "\\") {
        i += 2;
        continue;
      }
      if (text[i] === "[") depth += 1;
      else if (text[i] === "]") depth -= 1;
      i += 1;
    }
    while (i < text.length && /\s/.test(text[i]!)) i += 1;
  }
  return i;
}

export function parseExTestLatexDeterministicV35(rawTex: string): DeterministicTexQuestion[] {
  const stripped = rawTex
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => {
      let idx = 0;
      while (idx < line.length) {
        if (line[idx] === "\\") {
          idx += 2;
          continue;
        }
        if (line[idx] === "%") {
          return line.slice(0, idx);
        }
        idx += 1;
      }
      return line;
    })
    .join("\n");

  const results: DeterministicTexQuestion[] = [];
  const exBlockRegex = /\\begin\{(ex|bt)\}([\s\S]*?)\\end\{\1\}/g;
  let match: RegExpExecArray | null;

  while ((match = exBlockRegex.exec(stripped)) !== null) {
    let body = match[2] ?? "";

    let explanationTex = "";
    const lgMatch = /\\loigiai\b/.exec(body);
    if (lgMatch) {
      const braceStart = skipWsAndOptionalBracket(body, lgMatch.index + lgMatch[0].length);
      const lgParsed = readBalancedBraces(body, braceStart);
      if (lgParsed) {
        explanationTex = lgParsed.content.trim();
        body = (body.slice(0, lgMatch.index) + "\n" + body.slice(lgParsed.endPos)).trim();
      }
    }

    const tfMatch = /\\choiceTF(?:t|s)?\b/.exec(body);
    const mcMatch = !tfMatch ? /\\(?:choice|motcot|haicot|boncot)\b/.exec(body) : null;
    const saMatch = !tfMatch && !mcMatch ? /\\(?:shortans|kq)\b/.exec(body) : null;

    if (tfMatch) {
      let cur = skipWsAndOptionalBracket(body, tfMatch.index + tfMatch[0].length);
      const opts: string[] = [];
      const tfAns: string[] = [];
      for (let k = 0; k < 4; k += 1) {
        while (cur < body.length && /\s/.test(body[cur]!)) cur += 1;
        const p = readBalancedBraces(body, cur);
        if (!p) break;
        const hasTrue = /\\True\b/.test(p.content);
        tfAns.push(hasTrue ? "Đ" : "S");
        opts.push(p.content.replace(/\\True\b\s*/g, "").trim());
        cur = p.endPos;
      }
      const promptTex = (body.slice(0, tfMatch.index) + " " + body.slice(cur)).trim();
      if (promptTex && opts.length === 4) {
        results.push({
          questionType: "true_false",
          promptTex,
          options: opts,
          answerTex: tfAns.join(""),
          explanationTex,
          level: 2,
        });
      }
      continue;
    }

    if (mcMatch) {
      let cur = skipWsAndOptionalBracket(body, mcMatch.index + mcMatch[0].length);
      const opts: string[] = [];
      let correctLetter = "A";
      const letters = ["A", "B", "C", "D"];
      for (let k = 0; k < 4; k += 1) {
        while (cur < body.length && /\s/.test(body[cur]!)) cur += 1;
        const p = readBalancedBraces(body, cur);
        if (!p) break;
        if (/\\True\b/.test(p.content)) {
          correctLetter = letters[k] ?? "A";
        }
        opts.push(p.content.replace(/\\True\b\s*/g, "").trim());
        cur = p.endPos;
      }
      const promptTex = (body.slice(0, mcMatch.index) + " " + body.slice(cur)).trim();
      if (promptTex && opts.length === 4) {
        results.push({
          questionType: "multiple_choice",
          promptTex,
          options: opts,
          answerTex: correctLetter,
          explanationTex,
          level: 2,
        });
      }
      continue;
    }

    if (saMatch) {
      const cur = skipWsAndOptionalBracket(body, saMatch.index + saMatch[0].length);
      const p = readBalancedBraces(body, cur);
      const ans = p ? p.content.replace(/^\$+|\$+$/g, "").trim() : "";
      const promptTex = (body.slice(0, saMatch.index) + " " + (p ? body.slice(p.endPos) : "")).trim();
      if (promptTex) {
        results.push({
          questionType: "short_answer",
          promptTex,
          options: [],
          answerTex: ans,
          explanationTex,
          level: 3,
        });
      }
      continue;
    }
  }

  return results;
}

// ============================================================================
// PHẦN D: HỆ THỐNG CMS TỰ CHỦ TOÀN QUYỀN CHO CHỦ SỞ HỮU (V3.6)
// ============================================================================
function jsonResp(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...BASE_SECURITY_HEADERS,
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function slugifyBundleTitle(raw: string): string {
  const ascii = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `${ascii || "combo"}-${randomBytes(2).toString("hex")}`;
}

function inferGradeLabelFromText(title: string, examType: string): string {
  const s = `${title} ${examType}`;
  if (/\b10\b/.test(s)) return "Lớp 10";
  if (/\b11\b/.test(s)) return "Lớp 11";
  return "Lớp 12";
}

export function computeEffectiveOrderStatus(
  row: {
    status?: string | null;
    expiredAt?: Date | number | string | null;
    expired_at?: number | string | null;
    expiresAt?: Date | number | string | null;
    expires_at?: number | string | null;
    claimedPaidAt?: Date | number | string | null;
    claimed_paid_at?: number | string | null;
  },
  nowMs = Date.now(),
): "paid" | "expired" | "pending" {
  if (row.status === "paid") return "paid";
  const toMs = (v: unknown): number | null => {
    if (v === null || v === undefined || v === "") return null;
    if (v instanceof Date) return Number.isFinite(v.getTime()) ? v.getTime() : null;
    if (typeof v === "string") {
      const num = Number(v);
      if (Number.isFinite(num) && num > 0) return num;
      const parsed = Date.parse(v);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    }
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const expiredAtMs = toMs(row.expiredAt ?? row.expired_at);
  if (expiredAtMs !== null) return "expired";
  const expiresAtMs = toMs(row.expiresAt ?? row.expires_at);
  const claimedAtMs = toMs(row.claimedPaidAt ?? row.claimed_paid_at);
  if (expiresAtMs !== null && expiresAtMs < nowMs && claimedAtMs === null) return "expired";
  return "pending";
}

export function getOrderExpiredAtMapDb(db: unknown, orderIds?: number[]): Map<number, number | null> {
  const map = new Map<number, number | null>();
  if (!tableExists(db, "orders") || !hasColumnSafeV34(db, "orders", "expired_at")) return map;
  const rows =
    orderIds && orderIds.length > 0
      ? dbAll<{ id: number; expired_at: number | null }>(
          db,
          sql.raw(
            `SELECT id, expired_at FROM orders WHERE id IN (${orderIds
              .map((n) => Math.trunc(Number(n)))
              .filter((n) => Number.isFinite(n) && n > 0)
              .join(",") || "0"})`,
          ),
        )
      : dbAll<{ id: number; expired_at: number | null }>(
          db,
          sql`SELECT id, expired_at FROM orders WHERE expired_at IS NOT NULL`,
        );
  for (const r of rows) {
    map.set(Number(r.id), r.expired_at === null || r.expired_at === undefined ? null : Number(r.expired_at));
  }
  return map;
}

export function normalizeCertaintyLevel(
  val: unknown,
  questionId?: number | string | null,
): "exact" | "heuristic_warning" | null {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  if (!s) return null;
  if (s === "exact" || s === "verified_100") return "exact";
  if (s === "heuristic_warning") return "heuristic_warning";
  console.warn(
    `[certainty_level] Unexpected value ${JSON.stringify(s)} on item ${questionId ?? "unknown"}; normalized to null`,
  );
  return null;
}

export async function handleOwnerCmsApiV35(
  req: Request,
  url: URL,
  pathname: string,
  db: unknown,
  standaloneDir: string,
): Promise<Response> {
  ensureV34SchemaAndHygiene(db);

  // ===== CÁC API MỚI V3.6: TRUNG TÂM ĐÈN LED SEPAY · TRANG /thanh-toan · GMAIL & FORENSIC LOGS =====
  if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/prune-draft-orders") {
    let deletedCount = 0;
    if (tableExists(db, "orders")) {
      const nowMs = Date.now();
      const hasExpiredAt = hasColumnSafeV34(db, "orders", "expired_at");
      const hasUpdatedAt = hasColumnSafeV34(db, "orders", "updated_at");
      if (hasExpiredAt) {
        const beforeCnt = dbAll<{ cnt: number }>(
          db,
          sql`
            SELECT COUNT(*) AS cnt FROM orders
             WHERE status = 'pending'
               AND claimed_paid_at IS NULL
               AND expired_at IS NULL
               AND COALESCE((SELECT owner_id FROM courses WHERE id = orders.course_id), 0) = 0
          `,
        )[0]?.cnt ?? 0;
        if (beforeCnt > 0) {
          if (hasUpdatedAt) {
            dbRun(
              db,
              sql`
                UPDATE orders
                   SET expired_at = ${nowMs}, updated_at = ${nowMs}
                 WHERE status = 'pending'
                   AND claimed_paid_at IS NULL
                   AND expired_at IS NULL
                   AND COALESCE((SELECT owner_id FROM courses WHERE id = orders.course_id), 0) = 0
              `,
            );
          } else {
            dbRun(
              db,
              sql`
                UPDATE orders
                   SET expired_at = ${nowMs}
                 WHERE status = 'pending'
                   AND claimed_paid_at IS NULL
                   AND expired_at IS NULL
                   AND COALESCE((SELECT owner_id FROM courses WHERE id = orders.course_id), 0) = 0
              `,
            );
          }
        }
        deletedCount = Number(beforeCnt);
      }
    }
    return jsonResp({ ok: true, deletedCount, expiredCount: deletedCount });
  }

  if (req.method === "GET" && pathname === "/api/docx-shuffle/admin/cms/payment-email-overview") {
    const payCfg = getPaymentAndCheckoutConfigV36(db);
    const mailCfg = getEmailConfigV36(db);
    const uiCfg = getStorefrontUiConfigV35(db);
    const bank = resolveUnifiedOwnerBank(db);

    const forensicLogs = tableExists(db, "sepay_webhook_forensic_logs_v36")
      ? dbAll<Record<string, unknown>>(
          db,
          sql`SELECT * FROM sepay_webhook_forensic_logs_v36 ORDER BY id DESC LIMIT 80`,
        )
      : [];

    const emailLogs = tableExists(db, "email_delivery_logs_v36")
      ? dbAll<Record<string, unknown>>(
          db,
          sql`SELECT * FROM email_delivery_logs_v36 ORDER BY id DESC LIMIT 60`,
        )
      : [];

    const pendingOrders: Array<{ orderCode: string; label: string; amountVnd: number }> = [];
    if (tableExists(db, "orders")) {
      const nowMs = Date.now();
      const hasExpiredAt = hasColumnSafeV34(db, "orders", "expired_at");
      const pRows = dbAll<{
        order_code: string;
        learner_email: string;
        amount_vnd: number;
        status: string;
        expires_at: number | null;
        expired_at?: number | null;
        claimed_paid_at: number | null;
      }>(
        db,
        hasExpiredAt
          ? sql`SELECT order_code, learner_email, amount_vnd, status, expires_at, expired_at, claimed_paid_at FROM orders WHERE status = 'pending' AND order_code IS NOT NULL ORDER BY id DESC LIMIT 100`
          : sql`SELECT order_code, learner_email, amount_vnd, status, expires_at, claimed_paid_at FROM orders WHERE status = 'pending' AND order_code IS NOT NULL ORDER BY id DESC LIMIT 100`,
      );
      for (const p of pRows) {
        if (!p.order_code) continue;
        if (computeEffectiveOrderStatus(p, nowMs) !== "pending") continue;
        pendingOrders.push({
          orderCode: p.order_code,
          label: `${p.order_code} · ${p.learner_email} · ${Number(p.amount_vnd).toLocaleString("vi-VN")}đ`,
          amountVnd: Number(p.amount_vnd),
        });
        if (pendingOrders.length >= 50) break;
      }
    }

    const lastWebhook = forensicLogs[0] ?? null;

    return jsonResp({
      bank: {
        bankBin: bank.bankBin,
        bankName: bank.bankName || resolveVietQrBankSlug(bank.bankBin, bank.bankName),
        accountNumber: bank.accountNumber,
        accountHolder: bank.accountHolder,
        configured: bank.configured,
      },
      sepay: {
        webhookAuthMode: payCfg.webhookAuthMode,
        hasWebhookSecret: Boolean(payCfg.webhookSecretKey),
        webhookSecretMasked: maskSecretVisualV36(payCfg.webhookSecretKey),
        hasSepayApiToken: Boolean(payCfg.sepayApiToken),
        sepayApiTokenMasked: maskSecretVisualV36(payCfg.sepayApiToken),
        pgEnabled: payCfg.pgEnabled,
        pgMerchantId: payCfg.pgMerchantId,
        hasPgSecret: Boolean(payCfg.pgSecretKey),
        pgSecretMasked: maskSecretVisualV36(payCfg.pgSecretKey),
        hasEinvoiceToken: Boolean(payCfg.einvoiceToken),
        einvoiceTokenMasked: maskSecretVisualV36(payCfg.einvoiceToken),
        einvoiceProviderAccountId: payCfg.einvoiceProviderAccountId,
        updatedAt: payCfg.updatedAt,
        lastWebhookAt: lastWebhook ? Number(lastWebhook.received_at ?? 0) : 0,
        lastWebhookStatus: lastWebhook ? String(lastWebhook.match_status ?? "") : "",
        lastWebhookHttp: lastWebhook ? Number(lastWebhook.http_status ?? 0) : 0,
      },
      checkoutUi: uiCfg.checkoutUi,
      email: {
        enabled: mailCfg.enabled,
        isReady: isEmailConfiguredV36(db),
        provider: mailCfg.provider,
        fromName: mailCfg.fromName,
        fromEmail: mailCfg.fromEmail,
        replyToEmail: mailCfg.replyToEmail,
        bccOwnerEmail: mailCfg.bccOwnerEmail,
        gmailUser: mailCfg.gmailUser,
        hasGmailAppPassword: Boolean(mailCfg.gmailAppPassword),
        gmailAppPasswordMasked: maskSecretVisualV36(mailCfg.gmailAppPassword),
        hasResendApiKey: Boolean(mailCfg.resendApiKey),
        resendApiKeyMasked: maskSecretVisualV36(mailCfg.resendApiKey),
        hasBrevoApiKey: Boolean(mailCfg.brevoApiKey),
        brevoApiKeyMasked: maskSecretVisualV36(mailCfg.brevoApiKey),
        receiptSubjectTpl: mailCfg.receiptSubjectTpl,
        receiptIntroTpl: mailCfg.receiptIntroTpl,
        receiptFooterTpl: mailCfg.receiptFooterTpl,
      },
      forensicLogs: forensicLogs.map((r) => ({
        id: Number(r.id),
        receivedAt: Number(r.received_at ?? 0),
        authScheme: String(r.auth_scheme ?? "None"),
        authPreview: String(r.auth_preview ?? ""),
        authOk: Boolean(Number(r.auth_ok ?? 0)),
        sepayTxId: String(r.sepay_tx_id ?? ""),
        gateway: String(r.gateway ?? ""),
        accountNumber: String(r.account_number ?? ""),
        transferType: String(r.transfer_type ?? "in"),
        amountVnd: Number(r.amount_vnd ?? 0),
        rawContent: String(r.raw_content ?? ""),
        extractedOrderCode: String(r.extracted_order_code ?? ""),
        matchStatus: String(r.match_status ?? ""),
        note: String(r.note ?? ""),
        httpStatus: Number(r.http_status ?? 200),
      })),
      emailLogs: emailLogs.map((e) => ({
        id: Number(e.id),
        createdAt: Number(e.created_at ?? 0),
        toEmail: String(e.to_email ?? ""),
        subject: String(e.subject ?? ""),
        provider: String(e.provider ?? ""),
        status: String(e.status ?? ""),
        errorText: String(e.error_text ?? ""),
      })),
      pendingOrders,
    });
  }

  if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/save-sepay-secrets") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    savePaymentAndCheckoutConfigV36(db, body);
    if (body.checkoutUi && typeof body.checkoutUi === "object") {
      const cu = body.checkoutUi as Partial<CheckoutUiSettingsV36>;
      saveStorefrontUiConfigV35(db, { checkoutUi: cu as CheckoutUiSettingsV36 });
      if (typeof cu.enableCreditCardCheckout === "boolean") {
        savePaymentAndCheckoutConfigV36(db, { pgEnabled: cu.enableCreditCardCheckout });
      }
    }
    if (body.bank && typeof body.bank === "object") {
      const bk = body.bank as Record<string, unknown>;
      const bBin = String(bk.bankBin ?? "").replace(/\D+/g, "");
      const bName = String(bk.bankName ?? "").trim();
      const bAcc = String(bk.accountNumber ?? "").replace(/\D+/g, "");
      const bHolder = String(bk.accountHolder ?? "").trim();
      if (bBin || bAcc || bName || bHolder) {
        syncOwnerBankConfigUnifiedDb(db, {
          ...(bBin ? { bankBin: bBin } : {}),
          ...(bName ? { bankName: bName } : {}),
          ...(bAcc ? { accountNumber: bAcc } : {}),
          ...(bHolder ? { accountHolder: bHolder } : {}),
        });
      }
    }
    return jsonResp({ ok: true });
  }

  if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/test-webhook-loopback") {
    const payCfg = getPaymentAndCheckoutConfigV36(db);
    const bank = resolveUnifiedOwnerBank(db);
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (payCfg.webhookSecretKey) {
      headers["authorization"] = `Apikey ${payCfg.webhookSecretKey}`;
    }
    const samplePayload = JSON.stringify({
      id: `TEST_${Date.now()}`,
      gateway: bank.bankName || "MBBank",
      transactionDate: new Date().toISOString().replace("T", " ").slice(0, 19),
      accountNumber: bank.accountNumber || "10520101992",
      code: null,
      content: "KIEM TRA KET NOI WEBHOOK TU ADMIN",
      transferType: "out",
      transferAmount: 1000,
    });
    const fakeReq = new Request("https://hocgihocdi.online/sepay-webhook", {
      method: "POST",
      headers,
      body: samplePayload,
    });
    const resp = await handleSepayUniversalWebhookV36(fakeReq, db, "127.0.0.1 (Admin Self-Test)", "/sepay-webhook");
    const respJson = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    return jsonResp({
      ok: resp.status === 200 && respJson.success === true,
      httpStatus: resp.status,
      response: respJson,
    });
  }

  if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/manual-match-webhook") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const logId = Number(body.logId ?? 0);
    const orderCode = String(body.orderCode ?? "").trim().toUpperCase();
    const stepUpTicket = String(body.stepUpTicket ?? req.headers.get("x-step-up-ticket") ?? "").trim();
    if (!orderCode) return jsonResp({ error: "Hãy chọn hoặc nhập Mã đơn hàng cần mở khóa." }, 400);

    let verifiedLogAmount = 0;
    let matchedTxId = `manual_log_${logId || Date.now()}`;
    if (logId > 0 && tableExists(db, "sepay_webhook_forensic_logs_v36")) {
      const fLog = dbAll<{ amount_vnd: number; sepay_tx_id: string; transfer_type: string }>(
        db,
        sql`SELECT COALESCE(amount_vnd, 0) AS amount_vnd, COALESCE(sepay_tx_id, '') AS sepay_tx_id, COALESCE(transfer_type, 'in') AS transfer_type FROM sepay_webhook_forensic_logs_v36 WHERE id = ${logId} LIMIT 1`,
      )[0];
      if (fLog && fLog.transfer_type === "in") {
        verifiedLogAmount = Number(fLog.amount_vnd ?? 0);
        if (fLog.sepay_tx_id) matchedTxId = fLog.sepay_tx_id;
      }
    }

    let allowVerifiedManualOverride = false;
    if (verifiedLogAmount <= 0) {
      const stepCheck = verifyAndConsumeStepUpTicketV104Db(db, stepUpTicket, "manual_zero_override");
      if (!stepCheck.ok) {
        return jsonResp({ error: stepCheck.message, code: stepCheck.code }, 403);
      }
      allowVerifiedManualOverride = true;
    }

    const outcome = await fulfillAnyOrderByCodeV36(
      db,
      orderCode,
      matchedTxId,
      verifiedLogAmount,
      allowVerifiedManualOverride ? "manual" : "sepay",
      { allowVerifiedManualOverride },
    );
    if (!outcome.fulfilled && !outcome.alreadyPaid) {
      return jsonResp({ error: outcome.note }, 400);
    }
    if (logId > 0 && tableExists(db, "sepay_webhook_forensic_logs_v36")) {
      dbRun(
        db,
        sql`
          UPDATE sepay_webhook_forensic_logs_v36
          SET extracted_order_code = ${orderCode},
              match_status = 'fulfilled',
              auth_ok = 1,
              http_status = 200,
              note = ${`Đã khớp thủ công bởi Admin → ${outcome.note}`}
          WHERE id = ${logId}
        `,
      );
    }
    return jsonResp({ ok: true, note: outcome.note });
  }

  if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/save-email-settings") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    saveEmailConfigV36(db, body);
    return jsonResp({ ok: true, isReady: isEmailConfiguredV36(db) });
  }

  if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/send-test-email") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const cfg = getEmailConfigV36(db);
    const toEmail = String(body.toEmail ?? cfg.bccOwnerEmail ?? cfg.gmailUser ?? "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
      return jsonResp({ error: "Hãy nhập địa chỉ Gmail nhận thư kiểm tra." }, 400);
    }
    const res = await deliverMailWithSqliteConfigV36(db, {
      to: toEmail,
      subject: "✅ Kiểm tra kết nối gửi Email Biên lai — Học Gì Học Đi",
      text: "Xin chào thầy Đông,\nHệ thống gửi Email tự động của Học Gì Học Đi đã hoạt động thông suốt 100%!",
      html:
        `<div style="font-family:system-ui,sans-serif;max-width:540px;padding:18px;border:1px solid #10b981;border-radius:14px;background:#ecfdf5;color:#0f172a;">` +
        `<h3 style="margin:0 0 8px;color:#047857;">✅ Kết nối gửi Email Biên lai thành công!</h3>` +
        `<p style="margin:0 0 8px;">Từ nay mỗi khi học sinh chuyển khoản mua Gói đề hoặc Khóa học, biên lai xác nhận sẽ tự động gửi thẳng về hộp thư Gmail của học sinh.</p>` +
        `<small style="color:#475569;">Gửi lúc: ${new Date().toLocaleString("vi-VN")}</small>` +
        `</div>`,
      logLabel: `admin-test-email to ${toEmail}`,
    });
    if (!res.ok) {
      return jsonResp({ error: res.error || "Không gửi được email thử." }, 400);
    }
    return jsonResp({ ok: true, provider: res.provider, toEmail });
  }

  if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/resend-order-receipt") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const orderCode = String(body.orderCode ?? "").trim().toUpperCase();
    if (!orderCode || !tableExists(db, "orders")) {
      return jsonResp({ error: "Thiếu mã đơn hàng." }, 400);
    }
    const ord = dbAll<{
      id: number;
      course_id: number;
      bundle_id: number | null;
      learner_name: string;
      learner_email: string;
      amount_vnd: number;
    }>(db, sql`SELECT id, course_id, bundle_id, learner_name, learner_email, amount_vnd FROM orders WHERE order_code = ${orderCode} LIMIT 1`)[0];
    if (!ord) return jsonResp({ error: `Không tìm thấy đơn ${orderCode}.` }, 404);

    const itemTitle =
      (ord.bundle_id
        ? dbAll<{ title: string }>(db, sql`SELECT title FROM product_bundles WHERE id = ${ord.bundle_id} LIMIT 1`)[0]?.title
        : null) ||
      dbAll<{ title: string }>(db, sql`SELECT title FROM courses WHERE id = ${ord.course_id} LIMIT 1`)[0]?.title ||
      `Gói học #${ord.course_id}`;

    const crsClassCode =
      (ord.course_id && tableExists(db, "courses")
        ? dbAll<{ class_code?: string | null }>(db, sql`SELECT class_code FROM courses WHERE id = ${ord.course_id} LIMIT 1`)[0]?.class_code
        : null) ?? "";
    const cleanClassCode = String(crsClassCode ?? "").trim().toUpperCase();
    const moneyStr = `${Number(ord.amount_vnd).toLocaleString("vi-VN")} đ`;
    const siteUrl = (process.env.PUBLIC_SITE_URL ?? "https://hocgihocdi.online").replace(/\/+$/, "");
    const signedMagic = signMagicClassroomEntryV51({
      orderCode,
      email: ord.learner_email,
      courseId: Number(ord.course_id ?? 0),
    });
    const magicClassroomUrl = `${siteUrl}${signedMagic.relativePath}`;
    const sendRes = await deliverMailWithSqliteConfigV36(db, {
      to: ord.learner_email,
      subject: `Biên lai mở khóa: ${itemTitle} (#${orderCode}) — Học Gì Học Đi`,
      text:
        `Chào em ${ord.learner_name},\n` +
        `Học Gì Học Đi xác nhận đã mở khóa gói "${itemTitle}" (Mã đơn #${orderCode}, ${moneyStr}).\n` +
        `Mã vào lớp / Mã mở khóa gói học (nhập tại Trên lớp -> + Mã lớp): ${orderCode}${cleanClassCode ? ` (Mã lớp 6 ký tự: ${cleanClassCode})` : ""}\n` +
        `Vào Sảnh Trên lớp ngay tại: ${magicClassroomUrl}`,
      html:
        `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;line-height:1.6;color:#0f172a;">` +
        `<h2 style="color:#1d4ed8;margin-bottom:8px;">Đã mở khóa tự động thành công!</h2>` +
        `<p>Chào em <strong>${escapeHtmlAttr(ord.learner_name)}</strong>,</p>` +
        `<p>Hệ thống <strong>Học Gì Học Đi</strong> đã nhận thanh toán và kích hoạt ngay gói học vào tài khoản <strong>${escapeHtmlAttr(ord.learner_email)}</strong>:</p>` +
        `<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;margin:14px 0;">` +
        `<div><strong>Gói đã mở:</strong> ${escapeHtmlAttr(itemTitle)}</div>` +
        `<div><strong>Mã đơn:</strong> <code>${escapeHtmlAttr(orderCode)}</code></div>` +
        (cleanClassCode ? `<div><strong>Mã lớp 6 ký tự:</strong> <code style="font-weight:800;color:#1d4ed8;">${escapeHtmlAttr(cleanClassCode)}</code></div>` : "") +
        `<div><strong>Mã vào lớp / Mã mở khóa gói học:</strong> <code style="font-weight:800;background:#dbeafe;color:#1e40af;padding:2px 7px;border-radius:6px;">${escapeHtmlAttr(orderCode)}</code> <span style="font-size:12.5px;color:#475569;">(nhập tại mục <b>Trên lớp → + Mã lớp</b> nếu mở trên máy khác)</span></div>` +
        `<div><strong>Số tiền thanh toán:</strong> <strong>${escapeHtmlAttr(moneyStr)}</strong></div>` +
        `</div>` +
        `<p><a href="${escapeHtmlAttr(magicClassroomUrl)}" style="display:inline-block;padding:12px 22px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:10px;font-weight:800;">Vào Sảnh Trên Lớp &amp; bắt đầu học ngay</a></p>` +
        `<div style="background:#eff6ff;border:1px dashed #93c5fd;border-radius:10px;padding:11px 14px;margin:12px 0;font-size:13px;color:#1e3a8a;">` +
        `<strong>Hướng dẫn vào lớp &amp; tài khoản:</strong><br/>` +
        `• Bấm nút xanh phía trên để tự động vào thẳng mục <strong>Trên lớp</strong> (nếu Gmail <strong>${escapeHtmlAttr(ord.learner_email)}</strong> chưa từng đăng ký trước đây, hệ thống đã tạo sẵn tài khoản và có ô để em đặt mật khẩu riêng ngay trên màn hình).<br/>` +
        `• Nếu mở trên điện thoại hoặc máy tính khác: đăng nhập bằng Gmail này hoặc vào <strong>Trên lớp → + Mã lớp</strong> rồi nhập mã <strong>${escapeHtmlAttr(orderCode)}</strong>.` +
        `</div>` +
        `<p style="font-size:13.5px;color:#64748b;">Mọi thắc mắc cần hỗ trợ, em chỉ cần trả lời trực tiếp email này.</p>` +
        `</div>`,
      logLabel: `bien lai showroom ${orderCode} cho ${ord.learner_email}`,
    });

    if (!sendRes.ok) return jsonResp({ error: sendRes.error || "Chưa gửi được biên lai." }, 400);
    return jsonResp({ ok: true, provider: sendRes.provider, toEmail: ord.learner_email });
  }

  // ===== GIỮ NGUYÊN 100% 16 API QUẢN TRỊ KỆ HÀNG, ĐỀ TEX 0% AI, CÂU HỎI, VIDEO & HỌC VIÊN CỦA V3.5 =====
  // 1) GET /api/docx-shuffle/admin/cms/bootstrap
  // W5-1 (R41-041): Gỡ toàn bộ N+1 loop & correlated subquery (~800 câu SQL) -> <= 12 truy vấn GROUP BY (< 50ms)
  if (req.method === "GET" && pathname === "/api/docx-shuffle/admin/cms/bootstrap") {
    const existingTables = new Set(
      dbAll<{ name: string }>(db, sql`SELECT name FROM sqlite_master WHERE type = 'table'`).map((t) => String(t.name)),
    );
    const hasT = (name: string) => existingTables.has(name);

    const archivedIds = hasT("course_archive_audit_w2")
      ? new Set(
          dbAll<{ course_id: number }>(db, sql`SELECT course_id FROM course_archive_audit_w2`).map((r) =>
            Number(r.course_id),
          ),
        )
      : new Set<number>();

    const rawCourses = hasT("courses")
      ? dbAll<Record<string, unknown>>(
          db,
          sql`SELECT * FROM courses WHERE owner_id = 0 ORDER BY storefront_shelf DESC, storefront_order ASC, id DESC`,
        ).filter((c) => !archivedIds.has(Number(c.id)))
      : [];

    // Batch 1: đếm đề gốc / đề đổi số cho mọi khóa học bằng 1 câu GROUP BY
    const examCountsByCourse = new Map<number, { orig: number; twin: number }>();
    if (hasT("course_exam_items")) {
      const slotRows = dbAll<{ course_id: number; variant_role: string; cnt: number }>(
        db,
        sql`SELECT course_id, variant_role, COUNT(*) AS cnt FROM course_exam_items GROUP BY course_id, variant_role`,
      );
      for (const r of slotRows) {
        const cid = Number(r.course_id);
        const cur = examCountsByCourse.get(cid) ?? { orig: 0, twin: 0 };
        if (r.variant_role === "original") cur.orig = Number(r.cnt ?? 0);
        else if (r.variant_role === "twin") cur.twin = Number(r.cnt ?? 0);
        examCountsByCourse.set(cid, cur);
      }
    }

    // Batch 2: đếm số bài giảng trực tiếp theo course_id bằng 1 câu GROUP BY
    const lessonCountsByCourse = new Map<number, number>();
    if (hasT("lessons")) {
      const lRows = dbAll<{ course_id: number; cnt: number }>(
        db,
        sql`SELECT course_id, COUNT(*) AS cnt FROM lessons GROUP BY course_id`,
      );
      for (const r of lRows) lessonCountsByCourse.set(Number(r.course_id), Number(r.cnt ?? 0));
    }

    // Batch 3: fallback đếm lesson_study_assets theo grade_number cho khóa SGK 2 tầng
    const sgkAssetsByGrade = new Map<number, number>();
    if (hasT("lesson_study_assets")) {
      const aRows = dbAll<{ grade_number: number; cnt: number }>(
        db,
        sql`SELECT grade_number, COUNT(*) AS cnt FROM lesson_study_assets GROUP BY grade_number`,
      );
      for (const r of aRows) sgkAssetsByGrade.set(Number(r.grade_number), Number(r.cnt ?? 0));
    }
    const VERIFIED_SGK_FALLBACK: Record<string, number> = { sgk_12: 32, sgk_11: 54, sgk_10: 44 };

    // Batch 4: đếm lượt ghi danh theo course_id bằng 1 câu GROUP BY
    const enrollCountsByCourse = new Map<number, number>();
    if (hasT("course_enrollments")) {
      const eRows = dbAll<{ course_id: number; cnt: number }>(
        db,
        sql`SELECT course_id, COUNT(*) AS cnt FROM course_enrollments GROUP BY course_id`,
      );
      for (const r of eRows) enrollCountsByCourse.set(Number(r.course_id), Number(r.cnt ?? 0));
    }

    const courses = rawCourses.map((c) => {
      const cid = Number(c.id);
      const pKind = String(c.product_kind ?? "exam_pack");
      const tSeg = String(c.target_segment ?? "tn_7plus");
      const gradeStr = String(c.grade ?? "Lớp 12");
      const slotCnt = examCountsByCourse.get(cid) ?? { orig: 0, twin: 0 };
      let origCnt = slotCnt.orig;
      let twinCnt = slotCnt.twin;
      if (origCnt === 0 && (pKind === "tripwire_pack" || pKind === "exam_pack")) {
        origCnt = pKind === "tripwire_pack" ? 2 : tSeg === "vact_20" || tSeg === "sat_math" ? 20 : 10;
      }
      if (twinCnt === 0 && (pKind === "tripwire_pack" || pKind === "exam_pack")) {
        twinCnt =
          tSeg === "vact_20" || tSeg === "sat_math"
            ? 0
            : tSeg === "tn_7plus"
              ? twinCnt
              : pKind === "tripwire_pack"
                ? 2
                : 10;
      }
      let lessonCnt = 0;
      if (pKind === "course_2tier" || tSeg.startsWith("sgk_")) {
        const directLessons = lessonCountsByCourse.get(cid) ?? 0;
        if (directLessons > 0) {
          lessonCnt = directLessons;
        } else {
          const gMatch = `${tSeg} ${gradeStr}`.match(/\b(10|11|12)\b/);
          const gNum = gMatch ? Number(gMatch[1]) : 0;
          lessonCnt = (gNum ? sgkAssetsByGrade.get(gNum) ?? 0 : 0) || VERIFIED_SGK_FALLBACK[tSeg] || 0;
        }
      }
      const enrCnt = enrollCountsByCourse.get(cid) ?? 0;

      return {
        id: cid,
        title: String(c.title ?? ""),
        grade: gradeStr,
        description: String(c.description ?? ""),
        audienceText: String(c.audience_text ?? ""),
        status: String(c.status ?? "draft"),
        productKind: pKind,
        targetSegment: tSeg,
        storefrontShelf: String(c.storefront_shelf ?? "exam_10_10"),
        storefrontOrder: Number(c.storefront_order ?? 0),
        badgeText: String(c.badge_text ?? ""),
        listPriceVnd: Number(c.list_price_vnd ?? 0),
        priceVnd: Number(c.price_vnd ?? 0),
        advancedPriceVnd: Number(c.advanced_price_vnd ?? 0),
        earlyUpgradeDiffVnd: Number(c.early_upgrade_diff_vnd ?? 150000),
        lateUpgradeDiffVnd: Number(c.late_upgrade_diff_vnd ?? 179000),
        earlyUpgradeDays: Number(c.early_upgrade_days ?? 14),
        duoPriceVnd: Number(c.duo_price_vnd ?? 0),
        tripwireCreditEligible: Boolean(Number(c.tripwire_credit_eligible ?? 1)),
        originalExamCount: origCnt,
        twinExamCount: twinCnt,
        lessonCount: lessonCnt,
        enrollmentCount: enrCnt,
      };
    });

    // Batch 5 + 6: bundles + toàn bộ bundle_items trong đúng 2 truy vấn
    const rawBundles = hasT("product_bundles")
      ? dbAll<Record<string, unknown>>(
          db,
          sql`SELECT * FROM product_bundles ORDER BY storefront_order ASC, id ASC`,
        )
      : [];

    const bundleItemsByBundle = new Map<number, Array<{ course_id: number; granted_tier: string; title: string }>>();
    if (hasT("product_bundle_items")) {
      const allBundleItems = dbAll<{ bundle_id: number; course_id: number; granted_tier: string; title: string }>(
        db,
        sql`
          SELECT bi.bundle_id, bi.course_id, bi.granted_tier,
                 COALESCE(c.title, 'Khóa học #' || bi.course_id) AS title
          FROM product_bundle_items bi
          LEFT JOIN courses c ON c.id = bi.course_id
        `,
      );
      for (const it of allBundleItems) {
        const bid = Number(it.bundle_id);
        const list = bundleItemsByBundle.get(bid) ?? [];
        list.push({ course_id: Number(it.course_id), granted_tier: String(it.granted_tier ?? "advanced"), title: String(it.title ?? "") });
        bundleItemsByBundle.set(bid, list);
      }
    }

    const bundles = rawBundles.map((b) => {
      const bid = Number(b.id);
      const items = bundleItemsByBundle.get(bid) ?? [];
      return {
        id: bid,
        slug: String(b.slug ?? ""),
        title: String(b.title ?? ""),
        subtitle: String(b.subtitle ?? ""),
        badgeText: String(b.badge_text ?? ""),
        grade: String(b.grade ?? "Lớp 12"),
        listPriceVnd: Number(b.list_price_vnd ?? 0),
        priceVnd: Number(b.price_vnd ?? 0),
        grantPlusDays: Number(b.grant_plus_days ?? 0),
        isFeatured: Boolean(Number(b.is_featured ?? 0)),
        storefrontOrder: Number(b.storefront_order ?? 0),
        status: String(b.status ?? "draft"),
        items: items.map((it) => ({
          courseId: it.course_id,
          grantedTier: it.granted_tier === "basic" ? "basic" : "advanced",
          courseTitle: it.title,
        })),
      };
    });

    const availableExams: Array<{
      sourceKind: "library" | "generated";
      examId: number;
      title: string;
      cleanTitle: string;
      grade: string;
      school: string;
      examType: string;
      visibility: string;
      status: string;
      questionCount: number;
    }> = [];

    // Batch 7: library_exams + GROUP BY library_exam_questions (1 câu SQL thay vì 500 subquery)
    if (hasT("library_exams")) {
      const libRows = hasT("library_exam_questions")
        ? dbAll<Record<string, unknown>>(
            db,
            sql`
              SELECT le.id, le.title, le.school, le.province, le.school_year, le.exam_type, le.visibility, le.status,
                     COALESCE(q.cnt, 0) AS q_cnt
              FROM library_exams le
              LEFT JOIN (
                SELECT exam_id, COUNT(*) AS cnt FROM library_exam_questions GROUP BY exam_id
              ) q ON q.exam_id = le.id
              ORDER BY le.id DESC
              LIMIT 500
            `,
          )
        : dbAll<Record<string, unknown>>(
            db,
            sql`
              SELECT le.id, le.title, le.school, le.province, le.school_year, le.exam_type, le.visibility, le.status,
                     0 AS q_cnt
              FROM library_exams le
              ORDER BY le.id DESC
              LIMIT 500
            `,
          );
      for (const r of libRows) {
        const rawT = String(r.title ?? "");
        const exT = String(r.exam_type ?? "");
        availableExams.push({
          sourceKind: "library",
          examId: Number(r.id),
          title: rawT,
          cleanTitle: cleanExamDisplayTitleV35(rawT),
          grade: inferGradeLabelFromText(rawT, exT),
          school: [String(r.school ?? ""), String(r.province ?? "")].filter(Boolean).join(" · "),
          examType: exT || String(r.school_year ?? ""),
          visibility: String(r.visibility ?? "public"),
          status: String(r.status ?? "published"),
          questionCount: Number(r.q_cnt ?? 0),
        });
      }
    }

    // Batch 8: generated_exams + GROUP BY generated_exam_questions (1 câu SQL thay vì 300 subquery)
    if (hasT("generated_exams")) {
      const genRows = hasT("generated_exam_questions")
        ? dbAll<Record<string, unknown>>(
            db,
            sql`
              SELECT ge.id, ge.title, ge.grade, ge.duration_minutes, ge.published,
                     COALESCE(q.cnt, 0) AS q_cnt
              FROM generated_exams ge
              LEFT JOIN (
                SELECT exam_id, COUNT(*) AS cnt FROM generated_exam_questions GROUP BY exam_id
              ) q ON q.exam_id = ge.id
              ORDER BY ge.id DESC
              LIMIT 300
            `,
          )
        : dbAll<Record<string, unknown>>(
            db,
            sql`
              SELECT ge.id, ge.title, ge.grade, ge.duration_minutes, ge.published,
                     0 AS q_cnt
              FROM generated_exams ge
              ORDER BY ge.id DESC
              LIMIT 300
            `,
          );
      for (const r of genRows) {
        const rawT = String(r.title ?? "");
        availableExams.push({
          sourceKind: "generated",
          examId: Number(r.id),
          title: rawT,
          cleanTitle: cleanExamDisplayTitleV35(rawT),
          grade: String(r.grade ?? "Lớp 12"),
          school: "",
          examType: `${Number(r.duration_minutes ?? 90)} phút`,
          visibility: Number(r.published ?? 0) ? "public" : "private",
          status: Number(r.published ?? 0) ? "published" : "draft",
          questionCount: Number(r.q_cnt ?? 0),
        });
      }
    }

    // Batch 9: promo_codes
    const promos = hasT("promo_codes")
      ? dbAll<Record<string, unknown>>(db, sql`SELECT * FROM promo_codes ORDER BY id DESC LIMIT 100`)
      : [];

    // Batch 10: recentEnrollments
    const recentEnrollments =
      hasT("course_enrollments") && hasT("students")
        ? dbAll<{
            enrollment_id: number;
            student_id: number;
            student_name: string;
            student_email: string;
            course_id: number;
            course_title: string;
            enrolled_tier: string;
            created_at: number;
          }>(
            db,
            sql`
              SELECT ce.id AS enrollment_id, s.id AS student_id, s.name AS student_name,
                     COALESCE(s.email, '') AS student_email, ce.course_id,
                     COALESCE(c.title, 'Khóa #' || ce.course_id) AS course_title,
                     ce.enrolled_tier, ce.created_at
              FROM course_enrollments ce
              INNER JOIN students s ON s.id = ce.student_id
              LEFT JOIN courses c ON c.id = ce.course_id
              ORDER BY ce.id DESC
              LIMIT 80
            `,
          )
        : [];

    const uiConfig = getStorefrontUiConfigV35(db, { fastSkipCanonical: true });

    return jsonResp({
      courses,
      bundles,
      availableExams,
      promos,
      recentEnrollments,
      uiConfig,
    });
  }

  // 2) POST /api/docx-shuffle/admin/cms/save-ui-config
  if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/save-ui-config") {
    const body = (await req.json().catch(() => ({}))) as Partial<StorefrontUiConfigV35>;
    const saved = saveStorefrontUiConfigV35(db, body);
    return jsonResp({ ok: true, uiConfig: saved });
  }

  // 3) POST /api/docx-shuffle/admin/cms/upsert-course
  if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/upsert-course") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const courseId = Number(body.courseId ?? 0);
    const title = String(body.title ?? "").trim();
    if (title.length < 2) return jsonResp({ error: "Tên gói học cần từ 2 ký tự trở lên." }, 400);

    const grade = String(body.grade ?? "Lớp 12").trim() || "Lớp 12";
    const description = String(body.description ?? "").trim();
    const audienceText = String(body.audienceText ?? "").trim();
    const status = body.status === "published" ? "published" : "draft";
    const productKind = ["tripwire_pack", "exam_pack", "course_2tier"].includes(String(body.productKind))
      ? String(body.productKind)
      : "exam_pack";
    const targetSegment = String(body.targetSegment ?? "tn_7plus").trim() || "tn_7plus";
    const storefrontShelf = ["none", "tripwire", "exam_10_10", "sgk_sbt"].includes(String(body.storefrontShelf))
      ? String(body.storefrontShelf)
      : "exam_10_10";
    const storefrontOrder = Math.max(0, Math.floor(Number(body.storefrontOrder ?? 0)));
    const badgeText = String(body.badgeText ?? "").trim();
    const priceVnd = Math.max(0, Math.round(Number(body.priceVnd ?? 199000)));
    const listPriceVnd = Math.max(0, Math.round(Number(body.listPriceVnd ?? 0)));
    const advancedPriceVnd = Math.max(0, Math.round(Number(body.advancedPriceVnd ?? 0)));
    const earlyUpgradeDiffVnd = Math.max(0, Math.round(Number(body.earlyUpgradeDiffVnd ?? 150000)));
    const lateUpgradeDiffVnd = Math.max(0, Math.round(Number(body.lateUpgradeDiffVnd ?? 179000)));
    const earlyUpgradeDays = Math.max(1, Math.round(Number(body.earlyUpgradeDays ?? 14)));
    const duoPriceVnd = Math.max(0, Math.round(Number(body.duoPriceVnd ?? 0)));
    const tripwireEligible = body.tripwireCreditEligible === false ? 0 : 1;
    const learningMode = productKind === "course_2tier" ? "roadmap" : "exam_only";
    const now = Date.now();

    if (courseId > 0) {
      dbRun(
        db,
        sql`
          UPDATE courses
          SET title = ${title},
              grade = ${grade},
              description = ${description},
              audience_text = ${audienceText},
              price_vnd = ${priceVnd},
              status = ${status},
              product_kind = ${productKind},
              target_segment = ${targetSegment},
              list_price_vnd = ${listPriceVnd},
              advanced_price_vnd = ${advancedPriceVnd},
              early_upgrade_diff_vnd = ${earlyUpgradeDiffVnd},
              late_upgrade_diff_vnd = ${lateUpgradeDiffVnd},
              early_upgrade_days = ${earlyUpgradeDays},
              duo_price_vnd = ${duoPriceVnd},
              tripwire_credit_eligible = ${tripwireEligible},
              storefront_shelf = ${storefrontShelf},
              storefront_order = ${storefrontOrder},
              badge_text = ${badgeText},
              default_learning_mode = ${learningMode},
              updated_at = ${now}
          WHERE id = ${courseId}
        `,
      );
      return jsonResp({ ok: true, courseId, created: false });
    }

    dbRun(
      db,
      sql`
        INSERT INTO courses (
          title, grade, description, audience_text, price_vnd, status, owner_id, auto_approve,
          product_kind, target_segment, list_price_vnd, advanced_price_vnd,
          early_upgrade_diff_vnd, late_upgrade_diff_vnd, early_upgrade_days,
          duo_price_vnd, tripwire_credit_eligible, storefront_shelf, storefront_order,
          badge_text, default_learning_mode, created_at, updated_at
        ) VALUES (
          ${title}, ${grade}, ${description}, ${audienceText}, ${priceVnd}, ${status}, 0, 0,
          ${productKind}, ${targetSegment}, ${listPriceVnd}, ${advancedPriceVnd},
          ${earlyUpgradeDiffVnd}, ${lateUpgradeDiffVnd}, ${earlyUpgradeDays},
          ${duoPriceVnd}, ${tripwireEligible}, ${storefrontShelf}, ${storefrontOrder},
          ${badgeText}, ${learningMode}, ${now}, ${now}
        )
      `,
    );
    const newId = dbAll<{ id: number }>(db, sql`SELECT last_insert_rowid() AS id`)[0]?.id ?? 0;
    return jsonResp({ ok: true, courseId: newId, created: true });
  }

  // 4) POST /api/docx-shuffle/admin/cms/delete-course
  if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/delete-course") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const courseId = Number(body.courseId ?? 0);
    if (!courseId) return jsonResp({ error: "Thiếu courseId." }, 400);
    const enrCnt = tableExists(db, "course_enrollments")
      ? dbAll<{ cnt: number }>(db, sql`SELECT COUNT(*) AS cnt FROM course_enrollments WHERE course_id = ${courseId}`)[0]?.cnt ?? 0
      : 0;
    const ordCnt = tableExists(db, "orders")
      ? dbAll<{ cnt: number }>(db, sql`SELECT COUNT(*) AS cnt FROM orders WHERE course_id = ${courseId}`)[0]?.cnt ?? 0
      : 0;
    if (enrCnt > 0 || ordCnt > 0) {
      dbRun(
        db,
        sql`UPDATE courses SET status = 'draft', storefront_shelf = 'none', updated_at = ${Date.now()} WHERE id = ${courseId}`,
      );
      return jsonResp({
        ok: true,
        archivedOnly: true,
        message: "Gói này đã có dữ liệu đơn hàng/học sinh nên hệ thống đã ẩn an toàn khỏi Mặt tiền để bảo toàn lịch sử học.",
      });
    }
    if (tableExists(db, "course_exam_items")) dbRun(db, sql`DELETE FROM course_exam_items WHERE course_id = ${courseId}`);
    if (tableExists(db, "product_bundle_items")) dbRun(db, sql`DELETE FROM product_bundle_items WHERE course_id = ${courseId}`);
    dbRun(db, sql`DELETE FROM courses WHERE id = ${courseId} AND owner_id = 0`);
    return jsonResp({ ok: true, archivedOnly: false });
  }

  // 5) GET /api/docx-shuffle/admin/cms/course-slots
  if (req.method === "GET" && pathname === "/api/docx-shuffle/admin/cms/course-slots") {
    const courseId = Number(url.searchParams.get("courseId") ?? "0");
    if (!courseId) return jsonResp({ error: "Thiếu courseId." }, 400);
    const rows = dbAll<Record<string, unknown>>(
      db,
      sql`
        SELECT cei.*,
               esl.token AS share_token,
               esl.formula_gate_mode AS formula_gate_mode,
               le.title AS lib_title,
               ge.title AS gen_title
        FROM course_exam_items cei
        LEFT JOIN exam_share_links esl ON esl.id = cei.share_link_id
        LEFT JOIN library_exams le ON le.id = cei.library_exam_id
        LEFT JOIN generated_exams ge ON ge.id = cei.generated_exam_id
        WHERE cei.course_id = ${courseId}
        ORDER BY cei.slot_number ASC, cei.variant_role DESC
      `,
    );

    const slots = rows.map((r) => {
      const libId = r.library_exam_id ? Number(r.library_exam_id) : null;
      const genId = r.generated_exam_id ? Number(r.generated_exam_id) : null;
      const sourceKind: "library" | "generated" = libId ? "library" : "generated";
      const examId = libId ?? genId ?? 0;
      let qCount = 0;
      let vidCount = 0;
      if (libId && tableExists(db, "library_exam_questions")) {
        qCount =
          dbAll<{ cnt: number }>(db, sql`SELECT COUNT(*) AS cnt FROM library_exam_questions WHERE exam_id = ${libId}`)[0]
            ?.cnt ?? 0;
        if (tableExists(db, "solution_videos")) {
          vidCount =
            dbAll<{ cnt: number }>(
              db,
              sql`
                SELECT COUNT(DISTINCT lq.id) AS cnt
                FROM library_exam_questions lq
                INNER JOIN solution_videos sv ON sv.bank_question_id = lq.bank_question_id
                WHERE lq.exam_id = ${libId}
              `,
            )[0]?.cnt ?? 0;
        }
      } else if (genId && tableExists(db, "generated_exam_questions")) {
        qCount =
          dbAll<{ cnt: number }>(db, sql`SELECT COUNT(*) AS cnt FROM generated_exam_questions WHERE exam_id = ${genId}`)[0]
            ?.cnt ?? 0;
        if (tableExists(db, "solution_videos")) {
          vidCount =
            dbAll<{ cnt: number }>(
              db,
              sql`
                SELECT COUNT(DISTINCT gq.bank_question_id) AS cnt
                FROM generated_exam_questions gq
                INNER JOIN solution_videos sv ON sv.bank_question_id = gq.bank_question_id
                WHERE gq.exam_id = ${genId}
              `,
            )[0]?.cnt ?? 0;
        }
      }
      const rawFallback = String(r.lib_title ?? r.gen_title ?? `Đề #${examId}`);
      return {
        slotItemId: Number(r.id),
        slotNumber: Number(r.slot_number),
        variantRole: String(r.variant_role ?? "original"),
        titleOverride: String(r.title_override ?? ""),
        resolvedTitle: String(r.title_override || rawFallback),
        sourceKind,
        examId,
        shareLinkId: r.share_link_id ? Number(r.share_link_id) : null,
        shareToken: r.share_token ? String(r.share_token) : null,
        durationMinutes: Number(r.duration_minutes ?? 90),
        examFlavor: String(r.exam_flavor ?? "tn_thpt"),
        isFreePreview: Boolean(Number(r.is_free_preview ?? 0)),
        formulaGateMode: String(r.formula_gate_mode ?? "recommended"),
        questionCount: qCount,
        videoLinkedCount: vidCount,
      };
    });

    return jsonResp({ courseId, slots });
  }

  // 6) POST /api/docx-shuffle/admin/cms/import-tex-exam
  if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/import-tex-exam") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const title = cleanExamDisplayTitleV35(String(body.title ?? "").trim());
    const rawTex = String(body.rawTex ?? "");
    if (title.length < 3) return jsonResp({ error: "Hãy nhập tên đề thi (từ 3 ký tự trở lên)." }, 400);
    if (!rawTex.includes("\\begin{ex}") && !rawTex.includes("\\begin{bt}")) {
      return jsonResp({ error: "Nội dung LaTeX cần chứa các khối câu hỏi \\begin{ex} ... \\end{ex}." }, 400);
    }

    const parsed = parseExTestLatexDeterministicV35(rawTex);
    if (parsed.length === 0) {
      return jsonResp(
        { error: "Không tách được câu hỏi nào — hãy kiểm tra các lệnh \\choice, \\choiceTF hoặc \\shortans trong khối \\begin{ex}." },
        400,
      );
    }

    const school = String(body.school ?? "").trim();
    const province = String(body.province ?? "").trim();
    const examType = String(body.examType ?? "Thi thử THPT").trim() || "Thi thử THPT";
    const schoolYear = String(body.schoolYear ?? "2026–2027").trim() || "2026–2027";
    const grade = String(body.grade ?? "12").trim() || "12";
    const visibility = body.visibility === "public" ? "public" : "private";
    const attachCourseId = Number(body.attachCourseId ?? 0);
    const durationMinutes = Math.max(15, Math.min(300, Math.round(Number(body.durationMinutes ?? 90))));
    const now = Date.now();

    dbRun(
      db,
      sql`
        INSERT INTO library_exams (
          title, exam_type, school, province, school_year, status, visibility, owner_id, created_at, updated_at
        ) VALUES (
          ${title}, ${examType}, ${school}, ${province}, ${schoolYear}, 'published', ${visibility}, 0, ${now}, ${now}
        )
      `,
    );
    const newExamId = dbAll<{ id: number }>(db, sql`SELECT last_insert_rowid() AS id`)[0]?.id ?? 0;

    for (let i = 0; i < parsed.length; i += 1) {
      const q = parsed[i]!;
      const optsJson = JSON.stringify(q.options);
      dbRun(
        db,
        sql`
          INSERT INTO bank_questions (
            grade, lesson, question_type, level, prompt_tex, options_json,
            answer_tex, explanation_tex, tags, status, visibility,
            shared_stem_tex, has_casio_guide, casio_skill_codes, owner_id, created_at, updated_at
          ) VALUES (
            ${grade}, ${examType}, ${q.questionType}, ${q.level}, ${q.promptTex}, ${optsJson},
            ${q.answerTex}, ${q.explanationTex}, 'tex_direct_v35', 'approved', ${visibility},
            '', 0, '[]', 0, ${now}, ${now}
          )
        `,
      );
      const bankQId = dbAll<{ id: number }>(db, sql`SELECT last_insert_rowid() AS id`)[0]?.id ?? 0;

      dbRun(
        db,
        sql`
          INSERT INTO library_exam_questions (
            exam_id, position, question_type, level, prompt_tex, options_json,
            answer_tex, explanation_tex, notes, section, shared_stem_tex, bank_question_id
          ) VALUES (
            ${newExamId}, ${i + 1}, ${q.questionType}, ${q.level}, ${q.promptTex}, ${optsJson},
            ${q.answerTex}, ${q.explanationTex}, '', '', '', ${bankQId}
          )
        `,
      );
    }

    let attachedSlotNumber: number | null = null;
    if (attachCourseId > 0 && newExamId > 0) {
      const maxRow = dbAll<{ mx: number | null }>(
        db,
        sql`SELECT MAX(slot_number) AS mx FROM course_exam_items WHERE course_id = ${attachCourseId} AND variant_role = 'original'`,
      )[0];
      const nextSlot = (Number(maxRow?.mx ?? 0) || 0) + 1;
      const token = `pk_${attachCourseId}_${nextSlot}a_${randomBytes(6).toString("hex")}`;
      dbRun(
        db,
        sql`
          INSERT INTO exam_share_links (
            exam_id, library_exam_id, token, enabled, shuffle_questions, shuffle_options,
            monitor_tab_switch, duration_minutes, result_visibility, show_answers, hide_wrong_answers,
            access_mode, formula_gate_mode, is_self_service, owner_id, created_at, required_course_id
          ) VALUES (
            NULL, ${newExamId}, ${token}, 1, 0, 0, 0, ${durationMinutes}, 'immediate', 1, 0,
            'registered', 'recommended', 0, 0, ${now}, ${attachCourseId}
          )
        `,
      );
      const shareLinkId = dbAll<{ id: number }>(db, sql`SELECT last_insert_rowid() AS id`)[0]?.id ?? 0;
      dbRun(
        db,
        sql`
          INSERT INTO course_exam_items (
            course_id, slot_number, variant_role, title_override,
            generated_exam_id, library_exam_id, share_link_id,
            duration_minutes, exam_flavor, is_free_preview, created_at, updated_at
          ) VALUES (
            ${attachCourseId}, ${nextSlot}, 'original', ${title},
            NULL, ${newExamId}, ${shareLinkId}, ${durationMinutes}, 'tn_thpt', 0, ${now}, ${now}
          )
        `,
      );
      attachedSlotNumber = nextSlot;
    }

    return jsonResp({
      ok: true,
      libraryExamId: newExamId,
      questionCount: parsed.length,
      attachedSlotNumber,
    });
  }

  // 7) POST /api/docx-shuffle/admin/cms/attach-exams
  if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/attach-exams") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const courseId = Number(body.courseId ?? 0);
    const items = Array.isArray(body.items)
      ? (body.items as Array<{ sourceKind?: string; examId?: number; titleOverride?: string }>)
      : [];
    if (!courseId || !items.length) {
      return jsonResp({ error: "Hãy chọn gói đề và ít nhất 1 đề cần gắn." }, 400);
    }

    const variantRole = body.variantRole === "twin" ? "twin" : "original";
    const durationMinutes = Math.max(10, Math.min(300, Math.round(Number(body.durationMinutes ?? 90))));
    const examFlavor = ["tn_thpt", "dgnl", "hsca", "sat_math"].includes(String(body.examFlavor))
      ? String(body.examFlavor)
      : "tn_thpt";
    const formulaGateMode = ["off", "recommended", "required"].includes(String(body.formulaGateMode))
      ? String(body.formulaGateMode)
      : "recommended";
    const autoCleanTitle = body.autoCleanTitle !== false;
    const lockLibraryPrivate = Boolean(body.lockLibraryPrivate);

    let nextSlot = Number(body.startSlotNumber ?? 0);
    if (nextSlot <= 0) {
      const maxRow = dbAll<{ mx: number | null }>(
        db,
        sql`SELECT MAX(slot_number) AS mx FROM course_exam_items WHERE course_id = ${courseId} AND variant_role = ${variantRole}`,
      )[0];
      nextSlot = (Number(maxRow?.mx ?? 0) || 0) + 1;
    }

    const now = Date.now();
    let attachedCount = 0;

    for (const it of items) {
      const sourceKind = it.sourceKind === "generated" ? "generated" : "library";
      const examId = Number(it.examId ?? 0);
      if (!examId) continue;

      let rawTitle = String(it.titleOverride ?? "").trim();
      if (!rawTitle) {
        if (sourceKind === "library" && tableExists(db, "library_exams")) {
          rawTitle =
            dbAll<{ title: string }>(db, sql`SELECT title FROM library_exams WHERE id = ${examId} LIMIT 1`)[0]?.title ??
            `Đề thực chiến #${nextSlot}`;
        } else if (sourceKind === "generated" && tableExists(db, "generated_exams")) {
          rawTitle =
            dbAll<{ title: string }>(db, sql`SELECT title FROM generated_exams WHERE id = ${examId} LIMIT 1`)[0]?.title ??
            `Đề thực chiến #${nextSlot}`;
        }
      }
      const cleanTitle = autoCleanTitle ? cleanExamDisplayTitleV35(rawTitle) : rawTitle;

      if (lockLibraryPrivate && sourceKind === "library" && tableExists(db, "library_exams")) {
        dbRun(db, sql`UPDATE library_exams SET visibility = 'private' WHERE id = ${examId}`);
      }

      const token = `pk_${courseId}_${nextSlot}${variantRole === "twin" ? "b" : "a"}_${randomBytes(6).toString("hex")}`;
      dbRun(
        db,
        sql`
          INSERT INTO exam_share_links (
            exam_id, library_exam_id, token, enabled, shuffle_questions, shuffle_options,
            monitor_tab_switch, duration_minutes, result_visibility, show_answers, hide_wrong_answers,
            access_mode, formula_gate_mode, is_self_service, owner_id, created_at, required_course_id
          ) VALUES (
            ${sourceKind === "generated" ? examId : null},
            ${sourceKind === "library" ? examId : null},
            ${token}, 1, 0, 0, 0, ${durationMinutes}, 'immediate', 1, 0,
            'registered', ${formulaGateMode}, 0, 0, ${now}, ${courseId}
          )
        `,
      );
      const shareLinkId = dbAll<{ id: number }>(db, sql`SELECT last_insert_rowid() AS id`)[0]?.id ?? 0;

      dbRun(
        db,
        sql`
          INSERT INTO course_exam_items (
            course_id, slot_number, variant_role, title_override,
            generated_exam_id, library_exam_id, share_link_id,
            duration_minutes, exam_flavor, is_free_preview, created_at, updated_at
          ) VALUES (
            ${courseId}, ${nextSlot}, ${variantRole}, ${cleanTitle},
            ${sourceKind === "generated" ? examId : null},
            ${sourceKind === "library" ? examId : null},
            ${shareLinkId}, ${durationMinutes}, ${examFlavor}, 0, ${now}, ${now}
          )
          ON CONFLICT(course_id, slot_number, variant_role) DO UPDATE SET
            title_override = excluded.title_override,
            generated_exam_id = excluded.generated_exam_id,
            library_exam_id = excluded.library_exam_id,
            share_link_id = excluded.share_link_id,
            duration_minutes = excluded.duration_minutes,
            exam_flavor = excluded.exam_flavor,
            updated_at = excluded.updated_at
        `,
      );

      nextSlot += 1;
      attachedCount += 1;
    }

    return jsonResp({ ok: true, attachedCount });
  }

  // 8) update-slot & remove-slot
  if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/update-slot") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const slotItemId = Number(body.slotItemId ?? 0);
    if (!slotItemId) return jsonResp({ error: "Thiếu slotItemId." }, 400);

    const existing = dbAll<{
      id: number;
      course_id: number;
      slot_number: number;
      title_override: string;
      duration_minutes: number;
      is_free_preview: number;
      share_link_id: number | null;
    }>(db, sql`SELECT * FROM course_exam_items WHERE id = ${slotItemId} LIMIT 1`)[0];
    if (!existing) return jsonResp({ error: "Không tìm thấy đề trong gói." }, 404);

    const nextTitle = body.titleOverride !== undefined ? String(body.titleOverride).trim() : existing.title_override;
    const nextDuration =
      body.durationMinutes !== undefined
        ? Math.max(10, Math.min(300, Math.round(Number(body.durationMinutes))))
        : existing.duration_minutes;
    const nextPreview =
      body.isFreePreview !== undefined ? (body.isFreePreview ? 1 : 0) : existing.is_free_preview;
    const nextSlotNum =
      body.slotNumber !== undefined ? Math.max(1, Math.min(1000, Math.round(Number(body.slotNumber)))) : existing.slot_number;

    if (body.isFreePreview === true) {
      dbRun(db, sql`UPDATE course_exam_items SET is_free_preview = 0 WHERE course_id = ${existing.course_id}`);
    }

    dbRun(
      db,
      sql`
        UPDATE course_exam_items
        SET title_override = ${nextTitle},
            duration_minutes = ${nextDuration},
            is_free_preview = ${nextPreview},
            slot_number = ${nextSlotNum},
            updated_at = ${Date.now()}
        WHERE id = ${slotItemId}
      `,
    );

    if (existing.share_link_id && tableExists(db, "exam_share_links")) {
      const gate =
        body.formulaGateMode && ["off", "recommended", "required"].includes(String(body.formulaGateMode))
          ? String(body.formulaGateMode)
          : null;
      dbRun(
        db,
        sql`
          UPDATE exam_share_links
          SET duration_minutes = ${nextDuration},
              formula_gate_mode = COALESCE(${gate}, formula_gate_mode)
          WHERE id = ${existing.share_link_id}
        `,
      );
    }

    return jsonResp({ ok: true });
  }

  if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/remove-slot") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const slotItemId = Number(body.slotItemId ?? 0);
    if (!slotItemId) return jsonResp({ error: "Thiếu slotItemId." }, 400);
    const row = dbAll<{ share_link_id: number | null }>(
      db,
      sql`SELECT share_link_id FROM course_exam_items WHERE id = ${slotItemId} LIMIT 1`,
    )[0];
    if (row?.share_link_id && tableExists(db, "exam_share_links")) {
      dbRun(db, sql`UPDATE exam_share_links SET enabled = 0 WHERE id = ${row.share_link_id}`);
    }
    dbRun(db, sql`DELETE FROM course_exam_items WHERE id = ${slotItemId}`);
    return jsonResp({ ok: true });
  }

  // 9) exam-questions
  if (req.method === "GET" && pathname === "/api/docx-shuffle/admin/cms/exam-questions") {
    const sourceKind = url.searchParams.get("sourceKind") === "generated" ? "generated" : "library";
    const examId = Number(url.searchParams.get("examId") ?? "0");
    if (!examId) return jsonResp({ error: "Thiếu examId." }, 400);

    if (sourceKind === "library") {
      const rows = dbAll<Record<string, unknown>>(
        db,
        sql`
          SELECT lq.id AS lib_q_id, lq.position, lq.bank_question_id, lq.question_type,
                 lq.prompt_tex, lq.options_json, lq.answer_tex, lq.explanation_tex,
                 sv.id AS video_id, sv.title AS video_title, sv.video_url AS video_url
          FROM library_exam_questions lq
          LEFT JOIN solution_videos sv ON sv.bank_question_id = lq.bank_question_id AND lq.bank_question_id IS NOT NULL
          WHERE lq.exam_id = ${examId}
          ORDER BY lq.position ASC, sv.id DESC
        `,
      );
      const seen = new Set<number>();
      const questions = [];
      for (const r of rows) {
        const lid = Number(r.lib_q_id);
        if (seen.has(lid)) continue;
        seen.add(lid);
        questions.push({
          position: Number(r.position ?? questions.length + 1),
          libraryQuestionId: lid,
          bankQuestionId: r.bank_question_id ? Number(r.bank_question_id) : null,
          questionType: String(r.question_type ?? "multiple_choice"),
          promptTex: String(r.prompt_tex ?? ""),
          options: safeJsonArray(r.options_json),
          answerTex: String(r.answer_tex ?? ""),
          explanationTex: String(r.explanation_tex ?? ""),
          video: r.video_id
            ? {
                videoId: Number(r.video_id),
                title: String(r.video_title ?? ""),
                videoUrl: String(r.video_url ?? ""),
              }
            : null,
        });
      }
      return jsonResp({ sourceKind, examId, questions });
    }

    const rows = dbAll<Record<string, unknown>>(
      db,
      sql`
        SELECT gq.position, bq.id AS bank_q_id, bq.question_type,
               bq.prompt_tex, bq.options_json, bq.answer_tex, bq.explanation_tex,
               sv.id AS video_id, sv.title AS video_title, sv.video_url AS video_url
        FROM generated_exam_questions gq
        INNER JOIN bank_questions bq ON bq.id = gq.bank_question_id
        LEFT JOIN solution_videos sv ON sv.bank_question_id = bq.id
        WHERE gq.exam_id = ${examId}
        ORDER BY gq.position ASC, sv.id DESC
      `,
    );
    const seen = new Set<number>();
    const questions = [];
    for (const r of rows) {
      const bid = Number(r.bank_q_id);
      if (seen.has(bid)) continue;
      seen.add(bid);
      questions.push({
        position: Number(r.position ?? questions.length + 1),
        libraryQuestionId: null,
        bankQuestionId: bid,
        questionType: String(r.question_type ?? "multiple_choice"),
        promptTex: String(r.prompt_tex ?? ""),
        options: safeJsonArray(r.options_json),
        answerTex: String(r.answer_tex ?? ""),
        explanationTex: String(r.explanation_tex ?? ""),
        video: r.video_id
          ? {
              videoId: Number(r.video_id),
              title: String(r.video_title ?? ""),
              videoUrl: String(r.video_url ?? ""),
            }
          : null,
      });
    }
    return jsonResp({ sourceKind, examId, questions });
  }

  // 10) update-question-content
  if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/update-question-content") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const libraryQuestionId = Number(body.libraryQuestionId ?? 0);
    const bankQuestionId = Number(body.bankQuestionId ?? 0);
    const addToExamId = Number(body.addToExamId ?? 0);
    const addToSourceKind = body.addToSourceKind === "generated" ? "generated" : "library";

    const questionType = ["multiple_choice", "true_false", "short_answer", "essay"].includes(String(body.questionType))
      ? String(body.questionType)
      : "multiple_choice";
    const promptTex = String(body.promptTex ?? "").trim();
    if (!promptTex) return jsonResp({ error: "Đề bài câu hỏi không được để trống." }, 400);
    const options = Array.isArray(body.options) ? body.options.map((x) => String(x ?? "").trim()) : [];
    const optionsJson = JSON.stringify(options);
    const answerTex = String(body.answerTex ?? "").trim();
    const explanationTex = String(body.explanationTex ?? "").trim();
    const now = Date.now();

    if (addToExamId > 0 && !libraryQuestionId && !bankQuestionId) {
      dbRun(
        db,
        sql`
          INSERT INTO bank_questions (
            grade, lesson, question_type, level, prompt_tex, options_json,
            answer_tex, explanation_tex, tags, status, visibility,
            shared_stem_tex, has_casio_guide, casio_skill_codes, owner_id, created_at, updated_at
          ) VALUES (
            '12', 'Luyện đề tổng hợp', ${questionType}, 2, ${promptTex}, ${optionsJson},
            ${answerTex}, ${explanationTex}, 'admin_manual_v35', 'approved', 'private',
            '', 0, '[]', 0, ${now}, ${now}
          )
        `,
      );
      const newBankId = dbAll<{ id: number }>(db, sql`SELECT last_insert_rowid() AS id`)[0]?.id ?? 0;
      if (addToSourceKind === "library") {
        const nextPos =
          (dbAll<{ mx: number | null }>(
            db,
            sql`SELECT MAX(position) AS mx FROM library_exam_questions WHERE exam_id = ${addToExamId}`,
          )[0]?.mx ?? 0) + 1;
        dbRun(
          db,
          sql`
            INSERT INTO library_exam_questions (
              exam_id, position, question_type, level, prompt_tex, options_json,
              answer_tex, explanation_tex, notes, section, shared_stem_tex, bank_question_id
            ) VALUES (
              ${addToExamId}, ${nextPos}, ${questionType}, 2, ${promptTex}, ${optionsJson},
              ${answerTex}, ${explanationTex}, '', '', '', ${newBankId}
            )
          `,
        );
      } else {
        const nextPos =
          (dbAll<{ mx: number | null }>(
            db,
            sql`SELECT MAX(position) AS mx FROM generated_exam_questions WHERE exam_id = ${addToExamId}`,
          )[0]?.mx ?? 0) + 1;
        dbRun(
          db,
          sql`
            INSERT INTO generated_exam_questions (exam_id, bank_question_id, position, option_order_json)
            VALUES (${addToExamId}, ${newBankId}, ${nextPos}, '[0,1,2,3]')
          `,
        );
      }
      return jsonResp({ ok: true, added: true, bankQuestionId: newBankId });
    }

    if (libraryQuestionId > 0 && tableExists(db, "library_exam_questions")) {
      dbRun(
        db,
        sql`
          UPDATE library_exam_questions
          SET question_type = ${questionType},
              prompt_tex = ${promptTex},
              options_json = ${optionsJson},
              answer_tex = ${answerTex},
              explanation_tex = ${explanationTex}
          WHERE id = ${libraryQuestionId}
        `,
      );
    }

    if (bankQuestionId > 0 && tableExists(db, "bank_questions")) {
      dbRun(
        db,
        sql`
          UPDATE bank_questions
          SET question_type = ${questionType},
              prompt_tex = ${promptTex},
              options_json = ${optionsJson},
              answer_tex = ${answerTex},
              explanation_tex = ${explanationTex},
              updated_at = ${now}
          WHERE id = ${bankQuestionId}
        `,
      );
    }

    return jsonResp({ ok: true, added: false });
  }

  // 11) upsert-question-video
  if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/upsert-question-video") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    let bankQuestionId = Number(body.bankQuestionId ?? 0);
    const libraryQuestionId = Number(body.libraryQuestionId ?? 0);
    const rawVideoUrl = String(body.videoUrl ?? "").trim();
    const videoTitle = String(body.title ?? "").trim() || "Video thầy chữa chi tiết câu hỏi";
    const now = Date.now();

    if (!bankQuestionId && libraryQuestionId > 0 && tableExists(db, "library_exam_questions")) {
      const lq = dbAll<Record<string, unknown>>(
        db,
        sql`
          SELECT lq.*, COALESCE(le.title, '') AS exam_title, COALESCE(le.exam_type, '') AS exam_type
          FROM library_exam_questions lq
          LEFT JOIN library_exams le ON le.id = lq.exam_id
          WHERE lq.id = ${libraryQuestionId}
          LIMIT 1
        `,
      )[0];
      if (!lq) return jsonResp({ error: "Không tìm thấy câu hỏi." }, 404);
      if (lq.bank_question_id) {
        bankQuestionId = Number(lq.bank_question_id);
      } else {
        const inferredGrade = inferGradeLabelFromText(String(lq.exam_title ?? ""), String(lq.exam_type ?? "")).replace(/\D+/g, "") || "12";
        dbRun(
          db,
          sql`
            INSERT INTO bank_questions (
              grade, lesson, question_type, level, prompt_tex, options_json,
              answer_tex, explanation_tex, tags, status, visibility,
              shared_stem_tex, has_casio_guide, casio_skill_codes, owner_id, created_at, updated_at
            ) VALUES (
              ${inferredGrade}, 'Luyện đề tổng hợp', ${String(lq.question_type ?? "multiple_choice")},
              ${Number(lq.level ?? 2)}, ${String(lq.prompt_tex ?? "")}, ${String(lq.options_json ?? "[]")},
              ${String(lq.answer_tex ?? "")}, ${String(lq.explanation_tex ?? "")}, 'admin_video_linked',
              'approved', 'private', ${String(lq.shared_stem_tex ?? "")}, 0, '[]', 0, ${now}, ${now}
            )
          `,
        );
        bankQuestionId = dbAll<{ id: number }>(db, sql`SELECT last_insert_rowid() AS id`)[0]?.id ?? 0;
        dbRun(
          db,
          sql`UPDATE library_exam_questions SET bank_question_id = ${bankQuestionId} WHERE id = ${libraryQuestionId}`,
        );
      }
    }

    if (!bankQuestionId) return jsonResp({ error: "Thiếu mã câu hỏi để gắn video." }, 400);

    if (!rawVideoUrl) {
      dbRun(db, sql`DELETE FROM solution_videos WHERE bank_question_id = ${bankQuestionId}`);
      return jsonResp({ ok: true, removed: true });
    }

    const normalizedUrl = normalizeVideoUrlForStorageV35(rawVideoUrl);
    const existingVid = dbAll<{ id: number }>(
      db,
      sql`SELECT id FROM solution_videos WHERE bank_question_id = ${bankQuestionId} ORDER BY id DESC LIMIT 1`,
    )[0];

    if (existingVid) {
      dbRun(
        db,
        sql`
          UPDATE solution_videos
          SET title = ${videoTitle},
              video_url = ${normalizedUrl},
              updated_at = ${now}
          WHERE id = ${existingVid.id}
        `,
      );
    } else {
      const qPrompt =
        dbAll<{ prompt_tex: string }>(db, sql`SELECT prompt_tex FROM bank_questions WHERE id = ${bankQuestionId} LIMIT 1`)[0]
          ?.prompt_tex ?? "";
      dbRun(
        db,
        sql`
          INSERT INTO solution_videos (
            title, video_url, created_at, updated_at, kind, track, summary, question_tex, visibility, bank_question_id
          ) VALUES (
            ${videoTitle}, ${normalizedUrl}, ${now}, ${now}, 'solution', 'admin_cms',
            '', ${qPrompt}, 'public', ${bankQuestionId}
          )
        `,
      );
    }

    const driveId = extractGoogleDriveFileId(rawVideoUrl);
    if (driveId) {
      void ensureGoogleDriveMp4CachedOnDisk(standaloneDir, driveId);
    }

    return jsonResp({ ok: true, removed: false, normalizedUrl, driveCachedQueued: Boolean(driveId) });
  }

  // 12) course-lessons / upsert-lesson / delete-lesson
  if (req.method === "GET" && pathname === "/api/docx-shuffle/admin/cms/course-lessons") {
    const courseId = Number(url.searchParams.get("courseId") ?? "0");
    if (!courseId || !tableExists(db, "lessons")) return jsonResp({ courseId, lessons: [] });
    const rows = dbAll<Record<string, unknown>>(
      db,
      sql`SELECT * FROM lessons WHERE course_id = ${courseId} ORDER BY position ASC, id ASC`,
    );
    const lessons = rows.map((l) => {
      const lid = Number(l.id);
      const basicCnt = tableExists(db, "lesson_bank_items")
        ? dbAll<{ cnt: number }>(
            db,
            sql`SELECT COUNT(*) AS cnt FROM lesson_bank_items WHERE lesson_id = ${lid} AND content_tier = 'basic'`,
          )[0]?.cnt ?? 0
        : 0;
      const advCnt = tableExists(db, "lesson_bank_items")
        ? dbAll<{ cnt: number }>(
            db,
            sql`SELECT COUNT(*) AS cnt FROM lesson_bank_items WHERE lesson_id = ${lid} AND content_tier = 'advanced'`,
          )[0]?.cnt ?? 0
        : 0;
      return {
        id: lid,
        position: Number(l.position ?? 0),
        title: String(l.title ?? ""),
        summary: String(l.summary ?? ""),
        durationMinutes: Number(l.duration_minutes ?? 45),
        videoUrl: String(l.video_url ?? ""),
        videoBlobKey: String(l.video_blob_key ?? ""),
        advancedVideoUrl: String(l.advanced_video_url ?? ""),
        summaryPdfBlobKey: String(l.summary_pdf_blob_key ?? ""),
        basicQuestionCount: basicCnt,
        advancedQuestionCount: advCnt,
      };
    });
    return jsonResp({ courseId, lessons });
  }

  if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/upsert-lesson") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const courseId = Number(body.courseId ?? 0);
    const lessonId = Number(body.lessonId ?? 0);
    const title = String(body.title ?? "").trim();
    if (!courseId || title.length < 2) return jsonResp({ error: "Hãy nhập tên bài giảng (từ 2 ký tự)." }, 400);

    const summary = String(body.summary ?? "").trim();
    const durationMinutes = Math.max(1, Math.round(Number(body.durationMinutes ?? 45)));
    const rawVideoUrl = String(body.videoUrl ?? "").trim();
    const rawAdvVideoUrl = String(body.advancedVideoUrl ?? "").trim();
    const videoUrl = rawVideoUrl ? normalizeVideoUrlForStorageV35(rawVideoUrl) : null;
    const advVideoUrl = rawAdvVideoUrl ? normalizeVideoUrlForStorageV35(rawAdvVideoUrl) : null;
    const position =
      body.position !== undefined
        ? Math.max(1, Math.round(Number(body.position)))
        : (dbAll<{ mx: number | null }>(db, sql`SELECT MAX(position) AS mx FROM lessons WHERE course_id = ${courseId}`)[0]
            ?.mx ?? 0) + 1;
    const now = Date.now();

    if (lessonId > 0) {
      dbRun(
        db,
        sql`
          UPDATE lessons
          SET title = ${title},
              summary = ${summary},
              duration_minutes = ${durationMinutes},
              position = ${position},
              video_url = COALESCE(${videoUrl}, video_url),
              advanced_video_url = ${advVideoUrl}
          WHERE id = ${lessonId} AND course_id = ${courseId}
        `,
      );
    } else {
      dbRun(
        db,
        sql`
          INSERT INTO lessons (
            course_id, title, summary, duration_minutes, video_url, advanced_video_url, position, created_at
          ) VALUES (
            ${courseId}, ${title}, ${summary}, ${durationMinutes}, ${videoUrl ?? ""}, ${advVideoUrl}, ${position}, ${now}
          )
        `,
      );
    }

    const d1 = extractGoogleDriveFileId(rawVideoUrl);
    if (d1) void ensureGoogleDriveMp4CachedOnDisk(standaloneDir, d1);
    const d2 = extractGoogleDriveFileId(rawAdvVideoUrl);
    if (d2) void ensureGoogleDriveMp4CachedOnDisk(standaloneDir, d2);

    return jsonResp({ ok: true });
  }

  if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/delete-lesson") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const lessonId = Number(body.lessonId ?? 0);
    if (!lessonId) return jsonResp({ error: "Thiếu lessonId." }, 400);
    if (tableExists(db, "lesson_bank_items")) dbRun(db, sql`DELETE FROM lesson_bank_items WHERE lesson_id = ${lessonId}`);
    dbRun(db, sql`DELETE FROM lessons WHERE id = ${lessonId}`);
    return jsonResp({ ok: true });
  }

  // 13) upsert-bundle / delete-bundle
  if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/upsert-bundle") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    let bundleId = Number(body.bundleId ?? 0);
    const title = String(body.title ?? "").trim();
    if (title.length < 2) return jsonResp({ error: "Tên gói Combo cần từ 2 ký tự trở lên." }, 400);

    const subtitle = String(body.subtitle ?? "").trim();
    const badgeText = String(body.badgeText ?? "").trim();
    const grade = String(body.grade ?? "Lớp 12").trim() || "Lớp 12";
    const listPriceVnd = Math.max(10000, Math.round(Number(body.listPriceVnd ?? 498000)));
    const priceVnd = Math.max(10000, Math.round(Number(body.priceVnd ?? 399000)));
    const grantPlusDays = Math.max(0, Math.round(Number(body.grantPlusDays ?? 90)));
    const isFeatured = body.isFeatured ? 1 : 0;
    const storefrontOrder = Math.max(0, Math.round(Number(body.storefrontOrder ?? 1)));
    const status = body.status === "published" ? "published" : "draft";
    const items = Array.isArray(body.items)
      ? (body.items as Array<{ courseId?: number; grantedTier?: string }>)
      : [];
    const now = Date.now();

    if (bundleId > 0) {
      dbRun(
        db,
        sql`
          UPDATE product_bundles
          SET title = ${title},
              subtitle = ${subtitle},
              badge_text = ${badgeText},
              grade = ${grade},
              list_price_vnd = ${listPriceVnd},
              price_vnd = ${priceVnd},
              grant_plus_days = ${grantPlusDays},
              is_featured = ${isFeatured},
              storefront_order = ${storefrontOrder},
              status = ${status},
              updated_at = ${now}
          WHERE id = ${bundleId}
        `,
      );
    } else {
      const slug = slugifyBundleTitle(title);
      dbRun(
        db,
        sql`
          INSERT INTO product_bundles (
            slug, title, subtitle, badge_text, grade, list_price_vnd, price_vnd,
            grant_learning_mode, grant_plus_days, tripwire_credit_eligible,
            is_featured, storefront_order, status, created_at, updated_at
          ) VALUES (
            ${slug}, ${title}, ${subtitle}, ${badgeText}, ${grade}, ${listPriceVnd}, ${priceVnd},
            'roadmap', ${grantPlusDays}, 1, ${isFeatured}, ${storefrontOrder}, ${status}, ${now}, ${now}
          )
        `,
      );
      bundleId = dbAll<{ id: number }>(db, sql`SELECT last_insert_rowid() AS id`)[0]?.id ?? 0;
    }

    if (bundleId > 0 && tableExists(db, "product_bundle_items")) {
      dbRun(db, sql`DELETE FROM product_bundle_items WHERE bundle_id = ${bundleId}`);
      for (const it of items) {
        const cid = Number(it.courseId ?? 0);
        if (!cid) continue;
        const tier = it.grantedTier === "basic" ? "basic" : "advanced";
        dbRun(
          db,
          sql`INSERT OR IGNORE INTO product_bundle_items (bundle_id, course_id, granted_tier) VALUES (${bundleId}, ${cid}, ${tier})`,
        );
      }
    }

    return jsonResp({ ok: true, bundleId });
  }

  if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/delete-bundle") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const bundleId = Number(body.bundleId ?? 0);
    if (!bundleId) return jsonResp({ error: "Thiếu bundleId." }, 400);
    dbRun(db, sql`DELETE FROM product_bundle_items WHERE bundle_id = ${bundleId}`);
    dbRun(db, sql`DELETE FROM product_bundles WHERE id = ${bundleId}`);
    return jsonResp({ ok: true });
  }

  // 14) update-library-exam / clean-all-library-titles / delete-promo
  if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/update-library-exam") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const examId = Number(body.examId ?? 0);
    if (!examId) return jsonResp({ error: "Thiếu examId." }, 400);
    const title = body.title !== undefined ? String(body.title).trim() : null;
    const school = body.school !== undefined ? String(body.school).trim() : null;
    const visibility =
      body.visibility === "public" || body.visibility === "private" ? String(body.visibility) : null;
    dbRun(
      db,
      sql`
        UPDATE library_exams
        SET title = COALESCE(${title}, title),
            school = COALESCE(${school}, school),
            visibility = COALESCE(${visibility}, visibility)
        WHERE id = ${examId}
      `,
    );
    return jsonResp({ ok: true });
  }

  if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/clean-all-library-titles") {
    let cleanedCount = 0;
    if (tableExists(db, "library_exams")) {
      const allRows = dbAll<{ id: number; title: string }>(db, sql`SELECT id, title FROM library_exams`);
      for (const r of allRows) {
        const next = cleanExamDisplayTitleV35(r.title);
        if (next && next !== r.title) {
          dbRun(db, sql`UPDATE library_exams SET title = ${next} WHERE id = ${r.id}`);
          cleanedCount += 1;
        }
      }
    }
    return jsonResp({ ok: true, cleanedCount });
  }

  if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/delete-promo") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const code = String(body.code ?? "").trim().toUpperCase();
    if (!code) return jsonResp({ error: "Thiếu mã giảm giá." }, 400);
    dbRun(db, sql`DELETE FROM promo_codes WHERE code = ${code}`);
    return jsonResp({ ok: true });
  }

  // 15) grant-student-access / revoke-enrollment
  if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/grant-student-access") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const email = String(body.email ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResp({ error: "Hãy nhập địa chỉ Email hợp lệ của học sinh." }, 400);
    }
    const name = String(body.name ?? "").trim() || email.split("@")[0] || "Học sinh";
    const grade = String(body.grade ?? "12").trim() || "12";
    const courseId = Number(body.courseId ?? 0);
    const bundleId = Number(body.bundleId ?? 0);
    const tier = body.tier === "basic" ? "basic" : "advanced";
    if (!courseId && !bundleId) {
      return jsonResp({ error: "Hãy chọn Khóa học / Gói đề hoặc Gói Combo cần cấp quyền." }, 400);
    }

    const now = Date.now();
    let stu = dbAll<{ id: number }>(
      db,
      sql`SELECT id FROM students WHERE lower(email) = ${email} LIMIT 1`,
    )[0];
    let issuedAccessCode: string | null = null;

    if (!stu) {
      issuedAccessCode = `HS${randomBytes(3).toString("hex").toUpperCase()}`;
      const codeHash = sha256HexLocal(issuedAccessCode);
      dbRun(
        db,
        sql`
          INSERT INTO students (
            name, class_name, email, access_code_hash, owner_id, grade, learning_mode, created_at
          ) VALUES (
            ${name}, 'Cấp trực tiếp Admin', ${email}, ${codeHash}, 0, ${grade}, 'exam_only', ${now}
          )
        `,
      );
      const newSid = dbAll<{ id: number }>(db, sql`SELECT last_insert_rowid() AS id`)[0]?.id ?? 0;
      stu = { id: newSid };
    }

    const targetCourses: Array<{ cid: number; t: string }> = [];
    if (bundleId > 0 && tableExists(db, "product_bundle_items")) {
      const bItems = dbAll<{ course_id: number; granted_tier: string }>(
        db,
        sql`SELECT course_id, granted_tier FROM product_bundle_items WHERE bundle_id = ${bundleId}`,
      );
      for (const bi of bItems) {
        targetCourses.push({ cid: bi.course_id, t: bi.granted_tier === "basic" ? "basic" : "advanced" });
      }
    } else if (courseId > 0) {
      targetCourses.push({ cid: courseId, t: tier });
    }

    for (const tc of targetCourses) {
      const ex = dbAll<{ id: number }>(
        db,
        sql`SELECT id FROM course_enrollments WHERE student_id = ${stu.id} AND course_id = ${tc.cid} LIMIT 1`,
      )[0];
      if (ex) {
        dbRun(
          db,
          sql`UPDATE course_enrollments SET enrolled_tier = ${tc.t}, upgraded_at = ${now} WHERE id = ${ex.id}`,
        );
      } else {
        dbRun(
          db,
          sql`
            INSERT INTO course_enrollments (
              student_id, course_id, activation_code_id, created_at,
              enrolled_tier, paid_amount_vnd, basic_enrolled_at, upgraded_at
            ) VALUES (
              ${stu.id}, ${tc.cid}, NULL, ${now}, ${tc.t}, 0,
              ${tc.t === "basic" ? now : null}, ${tc.t === "advanced" ? now : null}
            )
          `,
        );
      }
    }

    return jsonResp({
      ok: true,
      studentId: stu.id,
      email,
      grantedCoursesCount: targetCourses.length,
      issuedAccessCode,
    });
  }

  if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/revoke-enrollment") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const enrollmentId = Number(body.enrollmentId ?? 0);
    if (!enrollmentId) return jsonResp({ error: "Thiếu enrollmentId." }, 400);
    const nowRevokeMs = Date.now();
    const enrRow = dbAll<{ student_id: number; course_id: number }>(
      db,
      sql`SELECT student_id, course_id FROM course_enrollments WHERE id = ${enrollmentId} LIMIT 1`,
    )[0];
    dbRun(db, sql`DELETE FROM course_enrollments WHERE id = ${enrollmentId}`);
    if (enrRow) {
      // Thu hồi đồng bộ class_memberships, offline_course_email_grants và student_entitlements liên quan để không tự hồi sinh khi đăng nhập lại
      try {
        if (tableExists(db, "class_memberships")) {
          dbRun(
            db,
            sql`DELETE FROM class_memberships WHERE student_id = ${enrRow.student_id} AND course_id = ${enrRow.course_id}`,
          );
        }
      } catch {}
      try {
        if (tableExists(db, "offline_course_email_grants")) {
          const stuRow = dbAll<{ email: string | null }>(
            db,
            sql`SELECT email FROM students WHERE id = ${enrRow.student_id} LIMIT 1`,
          )[0];
          const emailLower = (stuRow?.email ?? "").trim().toLowerCase();
          if (emailLower) {
            dbRun(
              db,
              sql`
                UPDATE offline_course_email_grants
                SET status = 'revoked', revoked_at = ${nowRevokeMs}
                WHERE course_id = ${enrRow.course_id}
                  AND lower(email) = ${emailLower}
                  AND status = 'active'
              `,
            );
          }
          dbRun(
            db,
            sql`
              UPDATE offline_course_email_grants
              SET status = 'revoked', revoked_at = ${nowRevokeMs}
              WHERE course_id = ${enrRow.course_id}
                AND student_id = ${enrRow.student_id}
                AND status = 'active'
            `,
          );
        }
      } catch {}
      try {
        if (tableExists(db, "student_entitlements")) {
          const courseRef = `course:${enrRow.course_id}`;
          const classRef = `class_grant:${enrRow.course_id}`;
          dbRun(
            db,
            sql`
              UPDATE student_entitlements
              SET status = 'revoked', row_ver = row_ver + 1, updated_at_ms = ${nowRevokeMs}
              WHERE student_id = ${enrRow.student_id}
                AND (scope_id = ${courseRef} OR scope_id = ${classRef} OR source_ref_id = ${String(enrRow.course_id)})
                AND status IN ('active', 'on_leave')
            `,
          );
          dbRun(
            db,
            sql`UPDATE students SET entitlement_ver = COALESCE(entitlement_ver, 1) + 1 WHERE id = ${enrRow.student_id}`,
          );
        }
      } catch {}
    }
    return jsonResp({ ok: true });
  }

  // 16) download-db-backup (Bắt buộc Step-Up T2 vé ký số còn hạn — ADM-12 / P0-3)
  if (req.method === "GET" && pathname === "/api/docx-shuffle/admin/cms/download-db-backup") {
    const stepTicket = req.headers.get("x-step-up-ticket") ?? url.searchParams.get("stepUpTicket");
    const stepCheck = verifyAndConsumeStepUpTicketV104Db(db, stepTicket, "download_db_backup");
    if (!stepCheck.ok) {
      return jsonResp({ ok: false, code: stepCheck.code, error: stepCheck.message }, 403);
    }
    try {
      dbRun(db, sql`PRAGMA wal_checkpoint(PASSIVE)`);
    } catch {}
    const dbCandidates = [
      process.env.DATABASE_PATH ?? "",
      join(standaloneDir, "app.db"),
      join(standaloneDir, "data", "app.db"),
      "/app/app.db",
      "/app/data/app.db",
      "/srv/hoc-toan/app.db",
      "/srv/hoc-toan/data/app.db",
    ].filter(Boolean);

    for (const cand of dbCandidates) {
      try {
        if (existsSync(cand) && statSync(cand).isFile()) {
          const file = Bun.file(cand);
          const stamp = new Date().toISOString().slice(0, 10);
          return new Response(file, {
            status: 200,
            headers: {
              ...BASE_SECURITY_HEADERS,
              "content-type": "application/x-sqlite3",
              "content-disposition": `attachment; filename="hocgihocdi-backup-${stamp}.db"`,
              "cache-control": "no-store",
            },
          });
        }
      } catch {}
    }
    return jsonResp({ error: "Không định vị được tệp app.db trên đĩa máy chủ." }, 404);
  }


  // ==================== V4.0 ADMIN STUDIO 1-TO-1 ENDPOINTS (TAB 4 & TAB 8 & STORE-SAFE MODE) ====================
  const rawSqliteV4 = (db as any)?.$client ?? (db as any)?.session?.client;
  if (rawSqliteV4 && pathname.startsWith("/api/docx-shuffle/admin/cms/v4-")) {
    try {
      if (req.method === "GET" && pathname === "/api/docx-shuffle/admin/cms/v4-course-tree") {
        const courseId = Number(url.searchParams.get("courseId") ?? 0);
        return jsonResp(adminGetCourseV4StudioTree(rawSqliteV4, courseId));
      }
      if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/v4-toggle-essay-mode") {
        const body: any = await req.json().catch(() => ({}));
        return jsonResp(
          adminSetCourseEssayModeV4(rawSqliteV4, {
            courseId: Number(body?.courseId ?? 0),
            enableEssayMode: Boolean(body?.enableEssayMode),
          }),
        );
      }
      if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/v4-upsert-chapter") {
        const body: any = await req.json().catch(() => ({}));
        return jsonResp(adminUpsertChapterV4(rawSqliteV4, body));
      }
      if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/v4-delete-chapter") {
        const body: any = await req.json().catch(() => ({}));
        return jsonResp(adminDeleteChapterV4(rawSqliteV4, body));
      }
      if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/v4-reorder-chapter") {
        const body: any = await req.json().catch(() => ({}));
        return jsonResp(adminReorderChapterV4(rawSqliteV4, body));
      }
      if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/v4-upsert-lesson") {
        const body: any = await req.json().catch(() => ({}));
        return jsonResp(adminUpsertLessonV4Blueprint(rawSqliteV4, body));
      }
      if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/v4-delete-lesson") {
        const body: any = await req.json().catch(() => ({}));
        return jsonResp(adminDeleteLessonV4Blueprint(rawSqliteV4, body));
      }
      if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/v4-reorder-lesson") {
        const body: any = await req.json().catch(() => ({}));
        return jsonResp(adminReorderLessonV4Blueprint(rawSqliteV4, body));
      }
      if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/v4-upsert-formula") {
        const body: any = await req.json().catch(() => ({}));
        return jsonResp(adminUpsertFormulaCardV4(rawSqliteV4, body));
      }
      if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/v4-delete-formula") {
        const body: any = await req.json().catch(() => ({}));
        return jsonResp(adminDeleteFormulaCardV4(rawSqliteV4, body));
      }
      if (req.method === "GET" && pathname === "/api/docx-shuffle/admin/cms/v4-search-bank") {
        return jsonResp(
          adminSearchBankQuestionsForV4Studio(rawSqliteV4, {
            grade: url.searchParams.get("grade") ?? "all",
            examTrack: (url.searchParams.get("examTrack") as any) ?? "all",
            questionType: url.searchParams.get("questionType") ?? "all",
            level: Number(url.searchParams.get("level") ?? 0),
            q: url.searchParams.get("q") ?? "",
            limit: Number(url.searchParams.get("limit") ?? 25),
          }),
        );
      }
      if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/v4-manage-student") {
        const body: any = await req.json().catch(() => ({}));
        return jsonResp(adminManageStudentEnrollmentV4(rawSqliteV4, body));
      }
      if (req.method === "GET" && pathname === "/api/docx-shuffle/admin/cms/v4-roster-inbox") {
        const courseId = Number(url.searchParams.get("courseId") ?? 0);
        const onlyLateGte3 = url.searchParams.get("onlyLateGte3") === "1";
        const errorStatus = url.searchParams.get("errorStatus") ?? "all";
        return jsonResp(adminGetRosterAndErrorInboxV4(rawSqliteV4, { courseId, onlyLateGte3, errorStatus }));
      }
      if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/v4-resolve-error") {
        const body: any = await req.json().catch(() => ({}));
        return jsonResp(adminResolveQuestionErrorReportV4(rawSqliteV4, body));
      }
      if (req.method === "GET" && pathname === "/api/docx-shuffle/admin/cms/v4-payment-mode") {
        return jsonResp(getStoreSafePaymentConfigV4(rawSqliteV4));
      }
      if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/v4-payment-mode") {
        const body: any = await req.json().catch(() => ({}));
        return jsonResp(setStoreSafePaymentConfigV4(rawSqliteV4, body));
      }
    } catch (err) {
      return jsonResp({ error: err instanceof Error ? err.message : "Lỗi xử lý dữ liệu V4 Admin." }, 400);
    }
  }

  // ==================== V5.0 ADMIN 1-DOOR VIDEO PICKER, BULK MAPPER, 1-CLICK UNDO & PHASE 2A LEAVE ====================
  if (rawSqliteV4 && pathname.startsWith("/api/docx-shuffle/admin/cms/v5-")) {
    try {
      if (req.method === "GET" && pathname === "/api/docx-shuffle/admin/cms/v5-live-room-items") {
        ensureV51ExperienceSchema(rawSqliteV4 as any);
        const courseId = Number(url.searchParams.get("courseId") ?? 0);
        const lessonIdReq = Number(url.searchParams.get("lessonId") ?? 0) || undefined;
        const player = createLessonStudyPlayerActions(rawSqliteV4 as any);
        const roomTier1 = player.getLessonStudyRoom({
          courseId,
          lessonId: lessonIdReq,
          tier: "sgk",
          ownerPreview: true,
        });
        const effLid = Number(roomTier1?.lessonMeta?.lessonId ?? lessonIdReq ?? 0);
        const roomTier2 = player.getLessonStudyRoom({
          courseId,
          lessonId: effLid || lessonIdReq,
          tier: "sbt",
          ownerPreview: true,
        });
        const savedRows = (rawSqliteV4 as any)
          .query(
            `SELECT item_kind, item_key, ref_id, tier, position, is_selected, title_snapshot, url_override
             FROM course_room_item_bindings_v5
             WHERE course_id = ? AND lesson_id = ?
             ORDER BY position ASC, id ASC`,
          )
          .all(courseId, effLid) as any[];

        const activeVideos = (roomTier1?.step1Lecture?.relatedVideos ?? []).map((v: any, idx: number) => ({
          itemKey: String(v.itemKey ?? (v.id < 0 ? `part:${idx + 1}` : `sv:${v.id}`)),
          refId: Number(v.id ?? 0),
          position: idx + 1,
          isSelected: true,
          title: String(v.title ?? `Video #${idx + 1}`),
          videoUrl: String(v.videoUrl ?? ""),
        }));
        const activeVidKeys = new Set(activeVideos.map((v: any) => v.itemKey));
        const uncheckedVideos = savedRows
          .filter((r) => r.item_kind === "video" && Number(r.is_selected) === 0 && !activeVidKeys.has(String(r.item_key)))
          .map((r) => ({
            itemKey: String(r.item_key),
            refId: Number(r.ref_id ?? 0),
            position: Number(r.position ?? 99),
            isSelected: false,
            title: String(r.title_snapshot || `Video đã ẩn (${r.item_key})`),
            videoUrl: String(r.url_override || ""),
          }));

        const mapQuestionList = (items: any[], tierName: "sgk" | "sbt") => {
          const active = (items ?? []).map((q: any, idx: number) => ({
            itemKey: String(q.itemKeyV51 ?? `q:${q.questionId}`),
            questionId: Number(q.questionId),
            tier: tierName,
            position: idx + 1,
            isSelected: true,
            sgkBadge: String(q.sgkBadge ?? ""),
            questionType: String(q.questionType ?? "multiple_choice"),
            promptTex: String(q.promptTex ?? ""),
            options: Array.isArray(q.options) ? q.options : [],
            answerDisplay: String(q.correctAnswerDisplay ?? ""),
          }));
          const activeKeys = new Set(active.map((x: any) => x.itemKey));
          const unchecked = savedRows
            .filter(
              (r) =>
                r.item_kind === "question" &&
                String(r.tier || "sgk") === tierName &&
                Number(r.is_selected) === 0 &&
                !activeKeys.has(String(r.item_key)),
            )
            .map((r) => ({
              itemKey: String(r.item_key),
              questionId: Number(r.ref_id ?? 0),
              tier: tierName,
              position: Number(r.position ?? 99),
              isSelected: false,
              sgkBadge: tierName === "sbt" ? "Đã bỏ chọn · Mức 2" : "Đã bỏ chọn · Mức 1",
              questionType: "multiple_choice",
              promptTex: String(r.title_snapshot || `Câu hỏi đã bỏ chọn (${r.item_key})`),
              options: [],
              answerDisplay: "",
            }));
          return [...active, ...unchecked];
        };

        return jsonResp({
          courseId,
          lessonId: effLid,
          lessonTitle: String(roomTier1?.lessonMeta?.displayTitle || roomTier1?.lessonMeta?.title || ""),
          videos: [...activeVideos, ...uncheckedVideos],
          tier1Questions: mapQuestionList(roomTier1?.step3Exercises?.items ?? [], "sgk"),
          tier2Questions: mapQuestionList(roomTier2?.step3Exercises?.items ?? [], "sbt"),
        });
      }
      if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/v5-set-room-binding") {
        const body: any = await req.json().catch(() => ({}));
        return jsonResp(
          setAdminRoomItemBindingV51(rawSqliteV4 as any, {
            courseId: Number(body?.courseId ?? 0),
            lessonId: Number(body?.lessonId ?? 0),
            blueprintId: Number(body?.blueprintId ?? 0),
            itemKind: body?.itemKind === "video" ? "video" : "question",
            itemKey: String(body?.itemKey ?? ""),
            isSelected: Boolean(body?.isSelected),
            refId: Number(body?.refId ?? 0),
            tier: body?.tier === "sbt" ? "sbt" : "sgk",
            position: Number(body?.position ?? 1),
            titleSnapshot: String(body?.titleSnapshot ?? ""),
            urlOverride: String(body?.urlOverride ?? ""),
            updatedBy: "owner_studio_v51",
          }),
        );
      }
      if (req.method === "GET" && pathname === "/api/docx-shuffle/admin/cms/v5-bank-candidates") {
        ensureV51ExperienceSchema(rawSqliteV4 as any);
        const kind = url.searchParams.get("kind") === "video" ? "video" : "question";
        const qText = (url.searchParams.get("q") ?? "").trim();
        const limit = Math.min(40, Math.max(5, Number(url.searchParams.get("limit") ?? 20)));
        if (kind === "video") {
          const cat = adminSearchVideoCatalogV5(rawSqliteV4, { query: qText, limit });
          const vids = Array.isArray(cat?.videos) ? cat.videos : [];
          const usageMap = getBankItemUsageBadgesV51(
            rawSqliteV4 as any,
            "video",
            vids.map((v: any) => Number(v.id ?? 0)),
          );
          return jsonResp({
            kind: "video",
            items: vids.map((v: any) => ({
              ...v,
              usedIn: usageMap[Number(v.id ?? 0)] ?? [],
            })),
          });
        }
        const likeQ = `%${qText}%`;
        const qRows = qText
          ? ((rawSqliteV4 as any)
              .query(
                `SELECT id, grade, lesson, question_type, level, prompt_tex, answer_tex
                 FROM bank_questions
                 WHERE (prompt_tex LIKE ? OR lesson LIKE ? OR CAST(id AS TEXT) = ?)
                   AND COALESCE(owner_id, 0) = 0
                   AND (status IS NULL OR status NOT IN ('draft', 'quarantined', 'deleted', 'rejected'))
                 ORDER BY id DESC LIMIT ?`,
              )
              .all(likeQ, likeQ, qText, limit) as any[])
          : ((rawSqliteV4 as any)
              .query(
                `SELECT id, grade, lesson, question_type, level, prompt_tex, answer_tex
                 FROM bank_questions
                 WHERE COALESCE(owner_id, 0) = 0
                   AND (status IS NULL OR status NOT IN ('draft', 'quarantined', 'deleted', 'rejected'))
                 ORDER BY id DESC LIMIT ?`,
              )
              .all(limit) as any[]);
        const usageMap = getBankItemUsageBadgesV51(
          rawSqliteV4 as any,
          "question",
          qRows.map((r: any) => Number(r.id)),
        );
        return jsonResp({
          kind: "question",
          items: qRows.map((r: any) => ({
            id: Number(r.id),
            grade: String(r.grade ?? ""),
            lesson: String(r.lesson ?? ""),
            questionType: String(r.question_type ?? "multiple_choice"),
            level: Number(r.level ?? 2),
            promptTex: String(r.prompt_tex ?? ""),
            answerTex: String(r.answer_tex ?? ""),
            usedIn: usageMap[Number(r.id)] ?? [],
          })),
        });
      }
      if (req.method === "GET" && pathname === "/api/docx-shuffle/admin/cms/v5-video-catalog") {
        return jsonResp(
          adminSearchVideoCatalogV5(rawSqliteV4, {
            query: url.searchParams.get("q") ?? "",
            grade: url.searchParams.get("grade") ?? "",
            limit: Number(url.searchParams.get("limit") ?? 45),
          }),
        );
      }
      if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/v5-bulk-bind-videos") {
        const body: any = await req.json().catch(() => ({}));
        return jsonResp(
          adminBulkBindCourseVideosV5(rawSqliteV4, {
            courseId: Number(body?.courseId ?? 0),
            bindings: Array.isArray(body?.bindings) ? body.bindings : [],
          }),
        );
      }
      if (req.method === "GET" && pathname === "/api/docx-shuffle/admin/cms/v5-undo-snapshots") {
        const courseId = Number(url.searchParams.get("courseId") ?? 0);
        return jsonResp(adminListUndoSnapshotsV5(rawSqliteV4, courseId));
      }
      if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/v5-restore-snapshot") {
        const body: any = await req.json().catch(() => ({}));
        return jsonResp(adminRestoreUndoSnapshotV5(rawSqliteV4, Number(body?.snapshotId ?? 0)));
      }
      if (req.method === "POST" && pathname === "/api/docx-shuffle/admin/cms/v5-student-leave") {
        const body: any = await req.json().catch(() => ({}));
        const mode = String(body?.action ?? "pause");
        if (mode === "resume") {
          return jsonResp(
            resumeCourseEntitlementV5(rawSqliteV4, {
              courseId: Number(body?.courseId ?? 0),
              studentId: Number(body?.studentId ?? 0) || null,
              email: body?.email ? String(body.email) : null,
            }),
          );
        }
        return jsonResp(
          pauseCourseEntitlementV5(rawSqliteV4, {
            courseId: Number(body?.courseId ?? 0),
            studentId: Number(body?.studentId ?? 0) || null,
            email: body?.email ? String(body.email) : null,
            days: Number(body?.days ?? 15),
            reason: body?.reason ? String(body.reason) : "Admin hỗ trợ bảo lưu tạm thời",
            actorRole: "admin",
          }),
        );
      }
    } catch (err) {
      return jsonResp({ error: err instanceof Error ? err.message : "Lỗi xử lý dữ liệu V5 Admin." }, 400);
    }
  }

  return jsonResp({ error: "CMS endpoint not found" }, 404);
}
