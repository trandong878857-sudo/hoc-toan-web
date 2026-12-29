// Phân hệ Quản trị Chế độ Thương mại & Tuân thủ Pháp lý Bộ Công Thương (migration 0069).
// Hỗ trợ 3 chế độ toàn cục: "live" (Mở bán chính thức) | "review" (Chờ thẩm định BCT) | "hidden" (Ẩn bán hàng).
// Khởi tạo bảng SQLite hoàn toàn additive (CREATE TABLE IF NOT EXISTS / ALTER TABLE ADD COLUMN bọc try-catch).

import { sql } from "drizzle-orm";
import { syncOwnerBankConfigUnifiedDb } from "./policy/w2DataAndCatalog";
import { VIETQR_BANKS } from "./vietqr";

export type CommerceMode = "live" | "review" | "hidden";
export type LegalEntityType = "Hộ kinh doanh" | "Doanh nghiệp";

export const REVIEW_PAYMENT_BLOCK_MESSAGE =
  "Hệ thống thanh toán trực tuyến đang tạm khóa thu phí trong thời gian chờ cơ quan nhà nước xác nhận hồ sơ Thông báo nền tảng thương mại điện tử. Quý thầy cô và học sinh hiện sử dụng miễn phí hệ thống.";

export const HIDDEN_PAYMENT_BLOCK_MESSAGE =
  "Nền tảng hiện đang mở phục vụ học tập miễn phí, chưa triển khai thu phí dịch vụ.";

export interface SiteComplianceConfig {
  commerceMode: CommerceMode;
  enableStudentPlusSales: boolean;
  enableTeacherPlanSales: boolean;
  enableCourseSales: boolean;
  entityType: LegalEntityType;
  legalName: string;
  registrationNumber: string;
  taxCode: string;
  issueDate: string;
  issuedBy: string;
  registeredAddress: string;
  representativeName: string;
  representativeTitle: string;
  contactPhone: string;
  contactEmail: string;
  hostingDisclosure: string;
  bankBin: string;
  bankName: string;
  bankBranch: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
  bctVerified: boolean;
  bctProfileUrl: string;
  bctCustomHtml: string;
  enableCasioEmulator: boolean;
  forceCasioInReview: boolean;
  updatedAt: number;
}

export type SaveComplianceConfigPatch = Partial<Omit<SiteComplianceConfig, "updatedAt">>;

export const DEFAULT_SITE_COMPLIANCE_CONFIG: SiteComplianceConfig = {
  commerceMode: "review",
  enableStudentPlusSales: true,
  enableTeacherPlanSales: true,
  enableCourseSales: true,
  entityType: "Hộ kinh doanh",
  legalName: "HỘ KINH DOANH HỌC GÌ HỌC ĐI",
  registrationNumber: "",
  taxCode: "",
  issueDate: "",
  issuedBy: "",
  registeredAddress: "",
  representativeName: "",
  representativeTitle: "Chủ hộ kinh doanh",
  contactPhone: "",
  contactEmail: "",
  hostingDisclosure: "Máy chủ tự quản lý kết nối qua hạ tầng Cloudflare",
  bankBin: "",
  bankName: "",
  bankBranch: "",
  bankAccountNumber: "",
  bankAccountHolder: "",
  bctVerified: false,
  bctProfileUrl: "",
  bctCustomHtml: "",
  enableCasioEmulator: true,
  forceCasioInReview: false,
  updatedAt: 0,
};

export function isCasioEmulatorVisible(cfg: Pick<SiteComplianceConfig, "enableCasioEmulator">): boolean {
  // Tách độc lập hoàn toàn với commerceMode ("review"): Admin bật/tắt 1 chạm qua enableCasioEmulator.
  return Boolean(cfg.enableCasioEmulator);
}

type AnyDrizzleDb = {
  run: (q: ReturnType<typeof sql>) => unknown;
  all: <T = Record<string, unknown>>(q: ReturnType<typeof sql>) => T[];
};

const initializedDbs = new WeakSet<object>();

function dbAll<T>(db: unknown, query: ReturnType<typeof sql>): T[] {
  const d = db as AnyDrizzleDb;
  if (typeof d?.all === "function") {
    return d.all<T>(query) ?? [];
  }
  return [];
}

function tableExists(db: unknown, tableName: string): boolean {
  return Boolean(
    dbAll<{ name: string }>(
      db,
      sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ${tableName} LIMIT 1`,
    )[0],
  );
}

export function ensureComplianceSchema(db: unknown): void {
  if (!db || typeof db !== "object") return;
  if (initializedDbs.has(db)) return;
  const d = db as AnyDrizzleDb;
  if (typeof d.run !== "function") return;

  try {
    d.run(sql`
      CREATE TABLE IF NOT EXISTS site_compliance_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        commerce_mode TEXT NOT NULL DEFAULT 'review',
        enable_student_plus_sales INTEGER NOT NULL DEFAULT 1,
        enable_teacher_plan_sales INTEGER NOT NULL DEFAULT 1,
        enable_course_sales INTEGER NOT NULL DEFAULT 1,
        entity_type TEXT NOT NULL DEFAULT 'Hộ kinh doanh',
        legal_name TEXT NOT NULL DEFAULT 'HỘ KINH DOANH HỌC GÌ HỌC ĐI',
        registration_number TEXT NOT NULL DEFAULT '',
        tax_code TEXT NOT NULL DEFAULT '',
        issue_date TEXT NOT NULL DEFAULT '',
        issued_by TEXT NOT NULL DEFAULT '',
        registered_address TEXT NOT NULL DEFAULT '',
        representative_name TEXT NOT NULL DEFAULT '',
        representative_title TEXT NOT NULL DEFAULT 'Chủ hộ kinh doanh',
        contact_phone TEXT NOT NULL DEFAULT '',
        contact_email TEXT NOT NULL DEFAULT '',
        hosting_disclosure TEXT NOT NULL DEFAULT 'Máy chủ tự quản lý kết nối qua hạ tầng Cloudflare',
        bank_bin TEXT NOT NULL DEFAULT '',
        bank_name TEXT NOT NULL DEFAULT '',
        bank_branch TEXT NOT NULL DEFAULT '',
        bank_account_number TEXT NOT NULL DEFAULT '',
        bank_account_holder TEXT NOT NULL DEFAULT '',
        bct_verified INTEGER NOT NULL DEFAULT 0,
        bct_profile_url TEXT NOT NULL DEFAULT '',
        bct_custom_html TEXT NOT NULL DEFAULT '',
        enable_casio_emulator INTEGER NOT NULL DEFAULT 1,
        force_casio_in_review INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL DEFAULT 0
      )
    `);
  } catch {
    // Bảng đã tồn tại
  }

  for (const alterSql of [
    sql`ALTER TABLE site_compliance_settings ADD COLUMN commerce_mode TEXT NOT NULL DEFAULT 'review'`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN enable_student_plus_sales INTEGER NOT NULL DEFAULT 1`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN enable_teacher_plan_sales INTEGER NOT NULL DEFAULT 1`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN enable_course_sales INTEGER NOT NULL DEFAULT 1`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN entity_type TEXT NOT NULL DEFAULT 'Hộ kinh doanh'`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN legal_name TEXT NOT NULL DEFAULT 'HỘ KINH DOANH HỌC GÌ HỌC ĐI'`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN registration_number TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN tax_code TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN issue_date TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN issued_by TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN registered_address TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN representative_name TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN representative_title TEXT NOT NULL DEFAULT 'Chủ hộ kinh doanh'`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN contact_phone TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN contact_email TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN hosting_disclosure TEXT NOT NULL DEFAULT 'Máy chủ tự quản lý kết nối qua hạ tầng Cloudflare'`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN bank_bin TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN bank_name TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN bank_branch TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN bank_account_number TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN bank_account_holder TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN bct_verified INTEGER NOT NULL DEFAULT 0`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN bct_profile_url TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN bct_custom_html TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN enable_casio_emulator INTEGER NOT NULL DEFAULT 1`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN force_casio_in_review INTEGER NOT NULL DEFAULT 0`,
    sql`ALTER TABLE site_compliance_settings ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0`,
  ]) {
    try {
      d.run(alterSql);
    } catch {
      // Cột đã tồn tại
    }
  }

  try {
    const now = Date.now();
    d.run(sql`
      INSERT OR IGNORE INTO site_compliance_settings (id, commerce_mode, updated_at)
      VALUES (1, 'review', ${now})
    `);
  } catch {
    // Đã có bản ghi mặc định
  }

  initializedDbs.add(db);
}

export function isValidOnlineGovUrl(rawUrl: string): boolean {
  const trimmed = (rawUrl ?? "").trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      (host === "online.gov.vn" || host === "www.online.gov.vn")
    );
  } catch {
    return false;
  }
}

/**
 * Lọc an toàn mã HTML logo xác nhận Bộ Công Thương:
 * chỉ giữ liên kết tới online.gov.vn và thẻ ảnh hợp lệ, loại bỏ hoàn toàn script / event handler / iframe.
 */
export function sanitizeBctCustomHtml(rawHtml: string): string {
  const src = (rawHtml ?? "").trim();
  if (!src) return "";
  const stripped = src
    .replace(/<(script|style|iframe|object|embed|form|input|svg|link|meta)[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<(script|style|iframe|object|embed|form|input|svg|link|meta)[^>]*\/?>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript\s*:/gi, "");

  const hrefMatch = stripped.match(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>/i);
  const href = hrefMatch?.[1]?.trim() ?? "";
  if (!isValidOnlineGovUrl(href)) return "";

  const imgMatch = stripped.match(/<img\b([^>]*)>/i);
  if (!imgMatch) return "";
  const imgAttrs = imgMatch[1] ?? "";
  const imgSrcMatch = imgAttrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
  const imgSrc = imgSrcMatch?.[1]?.trim() ?? "";
  let imgSrcSafe = "";
  try {
    const parsedImg = new URL(imgSrc);
    if (parsedImg.protocol === "http:" || parsedImg.protocol === "https:") {
      imgSrcSafe = parsedImg.toString();
    }
  } catch {
    imgSrcSafe = "";
  }
  if (!imgSrcSafe) return "";

  const altMatch = imgAttrs.match(/\balt\s*=\s*["']([^"']*)["']/i);
  const altSafe = (altMatch?.[1]?.trim() || "Đã thông báo Bộ Công Thương").replace(/[<>"'&]/g, "");
  const esc = (s: string) =>
    s.replace(/[<>"'&]/g, (ch) =>
      ch === "&" ? "&amp;" : ch === '"' ? "&quot;" : ch === "'" ? "&#39;" : ch === "<" ? "&lt;" : "&gt;",
    );
  return `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer"><img src="${esc(imgSrcSafe)}" alt="${altSafe}" style="height:48px;width:auto;display:block;border:0;" loading="lazy" /></a>`;
}

function normalizeCommerceMode(value: unknown): CommerceMode {
  if (value === "live" || value === "review" || value === "hidden") return value;
  return "review";
}

function normalizeEntityType(value: unknown): LegalEntityType {
  return value === "Doanh nghiệp" ? "Doanh nghiệp" : "Hộ kinh doanh";
}

function cleanText(value: unknown, maxLen: number, fallback = ""): string {
  if (typeof value !== "string") return fallback;
  return value.trim().slice(0, maxLen);
}

type ComplianceRow = {
  commerce_mode: string;
  enable_student_plus_sales: number;
  enable_teacher_plan_sales: number;
  enable_course_sales: number;
  entity_type: string;
  legal_name: string;
  registration_number: string;
  tax_code: string;
  issue_date: string;
  issued_by: string;
  registered_address: string;
  representative_name: string;
  representative_title: string;
  contact_phone: string;
  contact_email: string;
  hosting_disclosure: string;
  bank_bin?: string;
  bank_name: string;
  bank_branch: string;
  bank_account_number: string;
  bank_account_holder: string;
  bct_verified: number;
  bct_profile_url: string;
  bct_custom_html: string;
  enable_casio_emulator?: number;
  force_casio_in_review?: number;
  updated_at: number;
};

export function inferBankBinFromName(bankName: string): string {
  const norm = bankName.trim().toLowerCase().replace(/\s+/g, "");
  if (!norm) return "";
  for (const bank of VIETQR_BANKS) {
    const target = bank.name.toLowerCase().replace(/\s+/g, "");
    if (norm === target || norm.includes(target) || target.includes(norm)) {
      return bank.bin;
    }
  }
  return "";
}

function rowToConfig(row: ComplianceRow | undefined): SiteComplianceConfig {
  if (!row) return { ...DEFAULT_SITE_COMPLIANCE_CONFIG };
  const bctProfileUrl = cleanText(row.bct_profile_url, 500);
  const bctCustomHtml = sanitizeBctCustomHtml(cleanText(row.bct_custom_html, 2000));
  const bctVerified = Boolean(row.bct_verified) && (isValidOnlineGovUrl(bctProfileUrl) || Boolean(bctCustomHtml));
  const bankName = cleanText(row.bank_name, 140);
  const rawBin = cleanText(row.bank_bin ?? "", 6).replace(/\D/g, "");
  const bankBin = /^\d{6}$/.test(rawBin) ? rawBin : inferBankBinFromName(bankName);
  return {
    commerceMode: normalizeCommerceMode(row.commerce_mode),
    enableStudentPlusSales: Boolean(row.enable_student_plus_sales ?? 1),
    enableTeacherPlanSales: Boolean(row.enable_teacher_plan_sales ?? 1),
    enableCourseSales: Boolean(row.enable_course_sales ?? 1),
    entityType: normalizeEntityType(row.entity_type),
    legalName: cleanText(row.legal_name, 220, DEFAULT_SITE_COMPLIANCE_CONFIG.legalName),
    registrationNumber: cleanText(row.registration_number, 100),
    taxCode: cleanText(row.tax_code, 60),
    issueDate: cleanText(row.issue_date, 60),
    issuedBy: cleanText(row.issued_by, 200),
    registeredAddress: cleanText(row.registered_address, 360),
    representativeName: cleanText(row.representative_name, 140),
    representativeTitle: cleanText(row.representative_title, 120, DEFAULT_SITE_COMPLIANCE_CONFIG.representativeTitle),
    contactPhone: cleanText(row.contact_phone, 60),
    contactEmail: cleanText(row.contact_email, 160),
    hostingDisclosure:
      cleanText(row.hosting_disclosure, 260) || DEFAULT_SITE_COMPLIANCE_CONFIG.hostingDisclosure,
    bankBin,
    bankName,
    bankBranch: cleanText(row.bank_branch, 160),
    bankAccountNumber: cleanText(row.bank_account_number, 60),
    bankAccountHolder: cleanText(row.bank_account_holder, 160),
    bctVerified,
    bctProfileUrl,
    bctCustomHtml,
    enableCasioEmulator: row.enable_casio_emulator !== undefined ? Boolean(row.enable_casio_emulator) : true,
    forceCasioInReview: row.force_casio_in_review !== undefined ? Boolean(row.force_casio_in_review) : false,
    updatedAt: Number(row.updated_at) || 0,
  };
}

/** Đọc cấu hình nếu bảng đã tồn tại (không tự tạo bảng trong unit test độc lập). */
export function getComplianceIfInitialized(db: unknown): SiteComplianceConfig | null {
  if (!db || typeof db !== "object") return null;
  if (!tableExists(db, "site_compliance_settings")) return null;
  const row = dbAll<ComplianceRow>(db, sql`SELECT * FROM site_compliance_settings WHERE id = 1 LIMIT 1`)[0];
  return rowToConfig(row);
}

const PLACEHOLDER_IDENTITY_RE = /đang\s*cập\s*nhật|chưa\s*cập\s*nhật|placeholder|todo/i;

export const COMPLIANCE_LIVE_REQUIRED_FIELDS: ReadonlyArray<{
  key:
    | "legalName"
    | "registrationNumber"
    | "taxCode"
    | "registeredAddress"
    | "representativeName"
    | "contactPhone"
    | "contactEmail"
    | "bankBin"
    | "bankName"
    | "bankAccountNumber"
    | "bankAccountHolder";
  label: string;
}> = [
  { key: "legalName", label: "Tên đầy đủ trên Giấy chứng nhận ĐKKD" },
  { key: "registrationNumber", label: "Số Giấy chứng nhận ĐKKD / ĐKDN" },
  { key: "taxCode", label: "Mã số thuế" },
  { key: "registeredAddress", label: "Địa chỉ trụ sở theo ĐKKD" },
  { key: "representativeName", label: "Người đại diện / Chịu trách nhiệm quản lý" },
  { key: "contactPhone", label: "Điện thoại hỗ trợ & khiếu nại" },
  { key: "contactEmail", label: "Email hỗ trợ & bảo vệ dữ liệu cá nhân" },
  { key: "bankBin", label: "Ngân hàng Napas (Mã BIN)" },
  { key: "bankName", label: "Tên hiển thị ngân hàng" },
  { key: "bankAccountNumber", label: "Số tài khoản SePay" },
  { key: "bankAccountHolder", label: "Chủ tài khoản ngân hàng" },
];

function isBlankOrPlaceholderComplianceValue(value: unknown): boolean {
  const s = String(value ?? "").trim();
  if (s.length === 0) return true;
  return PLACEHOLDER_IDENTITY_RE.test(s);
}

export function findMissingLiveComplianceFields(
  cfg: Pick<
    SiteComplianceConfig,
    | "legalName"
    | "registrationNumber"
    | "taxCode"
    | "registeredAddress"
    | "representativeName"
    | "contactPhone"
    | "contactEmail"
    | "bankBin"
    | "bankName"
    | "bankAccountNumber"
    | "bankAccountHolder"
  >,
): Array<{ field: string; label: string }> {
  const missing: Array<{ field: string; label: string }> = [];
  for (const item of COMPLIANCE_LIVE_REQUIRED_FIELDS) {
    if (item.key === "bankBin") {
      const cleanBin = String(cfg.bankBin ?? "").replace(/\D/g, "");
      if (!/^\d{6}$/.test(cleanBin)) {
        missing.push({ field: item.key, label: item.label });
      }
      continue;
    }
    if (isBlankOrPlaceholderComplianceValue(cfg[item.key])) {
      missing.push({ field: item.key, label: item.label });
    }
  }
  return missing;
}

export class ComplianceLiveValidationError extends Error {
  readonly status = 422;
  readonly code = "COMPLIANCE_LIVE_FIELDS_MISSING";
  readonly missingFields: Array<{ field: string; label: string }>;

  constructor(missingFields: Array<{ field: string; label: string }>) {
    const labels = missingFields.map((m) => m.label).join(", ");
    super(
      `Chưa thể bật chế độ LIVE (Mở thu tiền thật) vì còn thiếu hoặc còn chữ giữ chỗ ở Mục 3: ${labels}.`,
    );
    this.name = "ComplianceLiveValidationError";
    this.missingFields = missingFields;
  }
}

export function hasExplicitIdentityPlaceholder(cfg: SiteComplianceConfig): boolean {
  const fields = [
    cfg.legalName,
    cfg.registrationNumber,
    cfg.taxCode,
    cfg.registeredAddress,
    cfg.representativeName,
    cfg.contactPhone,
    cfg.contactEmail,
    cfg.bankName,
    cfg.bankAccountNumber,
    cfg.bankAccountHolder,
  ];
  return fields.some((v) => PLACEHOLDER_IDENTITY_RE.test(String(v ?? "")));
}

export function isPhase1SellerIdentityIncomplete(cfg: SiteComplianceConfig): boolean {
  return findMissingLiveComplianceFields(cfg).length > 0;
}

function isProductionLiveComplianceDb(db: unknown): boolean {
  if (process.env.HGHD_ENFORCE_STRICT_LIVE_IDENTITY === "1") return true;
  if (!db || typeof db !== "object") return false;
  if (!tableExists(db, "system_identity")) return false;
  const r = dbAll<{ db_role?: string }>(
    db,
    sql`SELECT db_role FROM system_identity WHERE id = 1 LIMIT 1`,
  )[0];
  return String(r?.db_role ?? "") === "production_live";
}

export function getSiteComplianceConfig(db: unknown): SiteComplianceConfig {
  ensureComplianceSchema(db);
  const row = dbAll<ComplianceRow>(db, sql`SELECT * FROM site_compliance_settings WHERE id = 1 LIMIT 1`)[0];
  const cfg = rowToConfig(row);
  // P0-6 + Đợt 5.1 (B6) Fail-closed: Trên Production (hoặc khi cấu hình chứa placeholder "Đang cập nhật"),
  // nếu row đang là "live" mà chưa điền đủ định danh pháp lý/SePay thì đồng bộ luôn cột commerce_mode = 'review'
  // trong site_compliance_settings để DB và API khớp 1 nguồn sự thật duy nhất.
  if (
    cfg.commerceMode === "live" &&
    (hasExplicitIdentityPlaceholder(cfg) || (isProductionLiveComplianceDb(db) && isPhase1SellerIdentityIncomplete(cfg)))
  ) {
    const now = Date.now();
    try {
      const d = db as AnyDrizzleDb;
      if (typeof d?.run === "function") {
        d.run(
          sql`UPDATE site_compliance_settings SET commerce_mode = 'review', updated_at = ${now} WHERE id = 1 AND commerce_mode = 'live'`,
        );
      }
    } catch {
      // Bỏ qua nếu kết nối DB đang ở chế độ chỉ đọc (mode=ro)
    }
    return { ...cfg, commerceMode: "review" };
  }
  return cfg;
}

export function saveSiteComplianceConfig(db: unknown, patch: SaveComplianceConfigPatch): SiteComplianceConfig {
  ensureComplianceSchema(db);
  const rawCurrentRow = dbAll<ComplianceRow>(db, sql`SELECT * FROM site_compliance_settings WHERE id = 1 LIMIT 1`)[0];
  const current = rowToConfig(rawCurrentRow);
  const d = db as AnyDrizzleDb;

  const nextCommerceMode =
    patch.commerceMode !== undefined ? normalizeCommerceMode(patch.commerceMode) : current.commerceMode;
  const nextEnableStudentPlus =
    patch.enableStudentPlusSales !== undefined ? Boolean(patch.enableStudentPlusSales) : current.enableStudentPlusSales;
  const nextEnableTeacherPlan =
    patch.enableTeacherPlanSales !== undefined ? Boolean(patch.enableTeacherPlanSales) : current.enableTeacherPlanSales;
  const nextEnableCourse =
    patch.enableCourseSales !== undefined ? Boolean(patch.enableCourseSales) : current.enableCourseSales;
  const nextEntityType =
    patch.entityType !== undefined ? normalizeEntityType(patch.entityType) : current.entityType;
  const nextLegalName =
    patch.legalName !== undefined ? cleanText(patch.legalName, 220) : current.legalName;
  const nextRegNum =
    patch.registrationNumber !== undefined ? cleanText(patch.registrationNumber, 100) : current.registrationNumber;
  const nextTaxCode =
    patch.taxCode !== undefined ? cleanText(patch.taxCode, 60) : current.taxCode;
  const nextIssueDate =
    patch.issueDate !== undefined ? cleanText(patch.issueDate, 60) : current.issueDate;
  const nextIssuedBy =
    patch.issuedBy !== undefined ? cleanText(patch.issuedBy, 200) : current.issuedBy;
  const nextRegisteredAddress =
    patch.registeredAddress !== undefined ? cleanText(patch.registeredAddress, 360) : current.registeredAddress;
  const nextRepName =
    patch.representativeName !== undefined ? cleanText(patch.representativeName, 140) : current.representativeName;
  const nextRepTitle =
    patch.representativeTitle !== undefined ? cleanText(patch.representativeTitle, 120) : current.representativeTitle;
  const nextPhone =
    patch.contactPhone !== undefined ? cleanText(patch.contactPhone, 60) : current.contactPhone;
  const nextEmail =
    patch.contactEmail !== undefined ? cleanText(patch.contactEmail, 160) : current.contactEmail;
  const nextHosting =
    patch.hostingDisclosure !== undefined
      ? cleanText(patch.hostingDisclosure, 260) || DEFAULT_SITE_COMPLIANCE_CONFIG.hostingDisclosure
      : current.hostingDisclosure;
  const nextBankName =
    patch.bankName !== undefined ? cleanText(patch.bankName, 140) : current.bankName;
  const rawNextBankBin =
    patch.bankBin !== undefined ? cleanText(patch.bankBin, 6).replace(/\D/g, "") : current.bankBin;
  const nextBankBin = /^\d{6}$/.test(rawNextBankBin)
    ? rawNextBankBin
    : inferBankBinFromName(nextBankName);
  const nextBankBranch =
    patch.bankBranch !== undefined ? cleanText(patch.bankBranch, 160) : current.bankBranch;
  const nextBankAccountNumber =
    patch.bankAccountNumber !== undefined ? cleanText(patch.bankAccountNumber, 60) : current.bankAccountNumber;
  const nextBankAccountHolder =
    patch.bankAccountHolder !== undefined ? cleanText(patch.bankAccountHolder, 160) : current.bankAccountHolder;

  // K6-1: Chiều sang HIDDEN / REVIEW luôn cho phép ngay không điều kiện.
  // Chiều sang LIVE bắt buộc kiểm tra đủ 11 trường Pháp nhân + tài khoản SePay (không rỗng / không giữ chỗ);
  // thiếu bất kỳ trường nào -> trả HTTP 422 và KHÔNG ghi đè chế độ hiện tại.
  if (nextCommerceMode === "live") {
    const missingForLive = findMissingLiveComplianceFields({
      legalName: nextLegalName,
      registrationNumber: nextRegNum,
      taxCode: nextTaxCode,
      registeredAddress: nextRegisteredAddress,
      representativeName: nextRepName,
      contactPhone: nextPhone,
      contactEmail: nextEmail,
      bankBin: nextBankBin,
      bankName: nextBankName,
      bankAccountNumber: nextBankAccountNumber,
      bankAccountHolder: nextBankAccountHolder,
    });
    if (missingForLive.length > 0) {
      throw new ComplianceLiveValidationError(missingForLive);
    }
  }

  const rawProfileUrl =
    patch.bctProfileUrl !== undefined ? cleanText(patch.bctProfileUrl, 500) : current.bctProfileUrl;
  const nextProfileUrl = rawProfileUrl && isValidOnlineGovUrl(rawProfileUrl) ? rawProfileUrl : "";

  const rawCustomHtml =
    patch.bctCustomHtml !== undefined ? cleanText(patch.bctCustomHtml, 2000) : current.bctCustomHtml;
  const nextCustomHtml = sanitizeBctCustomHtml(rawCustomHtml);

  const rawVerified =
    patch.bctVerified !== undefined ? Boolean(patch.bctVerified) : current.bctVerified;
  const nextBctVerified = rawVerified && (isValidOnlineGovUrl(nextProfileUrl) || Boolean(nextCustomHtml));
  const nextEnableCasio =
    patch.enableCasioEmulator !== undefined ? Boolean(patch.enableCasioEmulator) : current.enableCasioEmulator;
  const nextForceCasioInReview =
    patch.forceCasioInReview !== undefined ? Boolean(patch.forceCasioInReview) : current.forceCasioInReview;

  const now = Date.now();
  d.run(sql`
    INSERT INTO site_compliance_settings (
      id, commerce_mode, enable_student_plus_sales, enable_teacher_plan_sales, enable_course_sales,
      entity_type, legal_name, registration_number, tax_code, issue_date, issued_by,
      registered_address, representative_name, representative_title, contact_phone, contact_email,
      hosting_disclosure, bank_bin, bank_name, bank_branch, bank_account_number, bank_account_holder,
      bct_verified, bct_profile_url, bct_custom_html, enable_casio_emulator, force_casio_in_review, updated_at
    ) VALUES (
      1, ${nextCommerceMode}, ${nextEnableStudentPlus ? 1 : 0}, ${nextEnableTeacherPlan ? 1 : 0}, ${nextEnableCourse ? 1 : 0},
      ${nextEntityType}, ${nextLegalName}, ${nextRegNum}, ${nextTaxCode}, ${nextIssueDate}, ${nextIssuedBy},
      ${nextRegisteredAddress}, ${nextRepName}, ${nextRepTitle}, ${nextPhone}, ${nextEmail},
      ${nextHosting}, ${nextBankBin}, ${nextBankName}, ${nextBankBranch}, ${nextBankAccountNumber}, ${nextBankAccountHolder},
      ${nextBctVerified ? 1 : 0}, ${nextProfileUrl}, ${nextCustomHtml}, ${nextEnableCasio ? 1 : 0}, ${nextForceCasioInReview ? 1 : 0}, ${now}
    )
    ON CONFLICT(id) DO UPDATE SET
      commerce_mode = excluded.commerce_mode,
      enable_student_plus_sales = excluded.enable_student_plus_sales,
      enable_teacher_plan_sales = excluded.enable_teacher_plan_sales,
      enable_course_sales = excluded.enable_course_sales,
      entity_type = excluded.entity_type,
      legal_name = excluded.legal_name,
      registration_number = excluded.registration_number,
      tax_code = excluded.tax_code,
      issue_date = excluded.issue_date,
      issued_by = excluded.issued_by,
      registered_address = excluded.registered_address,
      representative_name = excluded.representative_name,
      representative_title = excluded.representative_title,
      contact_phone = excluded.contact_phone,
      contact_email = excluded.contact_email,
      hosting_disclosure = excluded.hosting_disclosure,
      bank_bin = excluded.bank_bin,
      bank_name = excluded.bank_name,
      bank_branch = excluded.bank_branch,
      bank_account_number = excluded.bank_account_number,
      bank_account_holder = excluded.bank_account_holder,
      bct_verified = excluded.bct_verified,
      bct_profile_url = excluded.bct_profile_url,
      bct_custom_html = excluded.bct_custom_html,
      enable_casio_emulator = excluded.enable_casio_emulator,
      force_casio_in_review = excluded.force_casio_in_review,
      updated_at = excluded.updated_at
  `);

  // ADM-07: Đồng bộ 2 chiều sang teacher_payment_instructions(teacher_id = 0) để xóa tận gốc split-brain
  if (
    patch.bankBin !== undefined ||
    patch.bankName !== undefined ||
    patch.bankAccountNumber !== undefined ||
    patch.bankAccountHolder !== undefined
  ) {
    syncOwnerBankConfigUnifiedDb(db, {
      bankBin: nextBankBin,
      bankName: nextBankName,
      accountNumber: nextBankAccountNumber,
      accountHolder: nextBankAccountHolder,
    });
  }

  const cleanAcc = nextBankAccountNumber.replace(/\D+/g, "");
  if (typeof nextBankBin === "string" && nextBankBin.length === 6 && cleanAcc.length >= 6 && tableExists(db, "teacher_payment_instructions")) {
    try {
      d.run(sql`
        INSERT INTO teacher_payment_instructions (
          teacher_id, payment_instructions, bank_name, bank_bin, bank_account_number, bank_account_holder, updated_at
        ) VALUES (
          0, '', ${nextBankName}, ${nextBankBin}, ${cleanAcc}, ${nextBankAccountHolder}, ${now}
        )
        ON CONFLICT(teacher_id) DO UPDATE SET
          bank_name = excluded.bank_name,
          bank_bin = excluded.bank_bin,
          bank_account_number = excluded.bank_account_number,
          bank_account_holder = excluded.bank_account_holder,
          updated_at = excluded.updated_at
      `);
    } catch {}
  }

  return getSiteComplianceConfig(db);
}

export function assertCompliancePaymentAllowed(
  db: unknown,
  product: "student_plus" | "teacher_plan" | "course",
): SiteComplianceConfig {
  const cfg = getSiteComplianceConfig(db);
  if (cfg.commerceMode === "hidden") {
    throw new Error(HIDDEN_PAYMENT_BLOCK_MESSAGE);
  }
  if (cfg.commerceMode === "review") {
    throw new Error(REVIEW_PAYMENT_BLOCK_MESSAGE);
  }
  if (product === "student_plus" && !cfg.enableStudentPlusSales) {
    throw new Error("Gói Học Tốt Plus hiện đang tạm dừng mở bán.");
  }
  if (product === "teacher_plan" && !cfg.enableTeacherPlanSales) {
    throw new Error("Gói công cụ & nạp lượt dành cho Giáo viên hiện đang tạm dừng mở bán.");
  }
  if (product === "course" && !cfg.enableCourseSales) {
    throw new Error("Đăng ký mua khóa học hiện đang tạm dừng mở bán.");
  }
  return cfg;
}
