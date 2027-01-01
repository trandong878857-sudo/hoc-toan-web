import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { getTeacherToken } from "./api";
import { MathText } from "./MathText";
import { QrCodeImage } from "./QrCode";
import { PersonalDataConsentCheckbox, REVIEW_BLOCK_FALLBACK_MESSAGE } from "./LegalFooter";
import { toast } from "./Toast";

type SourceMode = "docx" | "tex";
type PreviewTab = "summary" | "exam-view" | "key-pdf";

const IS_TOUCH_MOBILE_PICKER =
  typeof navigator !== "undefined" &&
  (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
const TEX_INPUT_ACCEPT = IS_TOUCH_MOBILE_PICKER ? undefined : ".tex,.txt";
const WORD_INPUT_ACCEPT =
  ".doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function isWordFileName(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return lower.endsWith(".docx") || lower.endsWith(".doc");
}

interface CreditPackage {
  id: string;
  label: string;
  credits: number;
  amountVnd: number;
}

interface MathtypeServiceStatus {
  ok?: boolean;
  engine?: string;
  libreofficeAvailable?: boolean;
  mathtypeFontsInstalled?: boolean;
}

interface MathtypeConvertResponse {
  ok: boolean;
  filename: string;
  docxBase64: string;
  existingMathtypeCount: number;
  convertedOmmlCount: number;
  convertedTexCount: number;
  upgradedLegacyOleCount: number;
  totalMathtypeCount: number;
  failedCount: number;
}

interface AnalyzeQuestion {
  index: number;
  stem: string;
  formula_count?: number;
  image_count?: number;
  table_count?: number;
  options: string[];
  statements: string[];
  answer: string | null;
  answer_source?: "detected" | "ai_suggested" | null;
  ai_hint?: string | null;
}

interface AnalyzePart {
  part: string;
  kind: string;
  title?: string;
  count: number;
  detected_answers?: number;
  questions: AnalyzeQuestion[];
}

interface AnalyzeResponse {
  source: string;
  size: number;
  source_format?: "docx" | "tex";
  detected_exam_code?: string | null;
  needs_ai_normalize?: boolean;
  total_questions: number;
  total_formulas?: number;
  total_images?: number;
  warnings?: string[];
  parts: AnalyzePart[];
  normalized_tex?: string;
  ai_solved_count?: number;
  ai_solved_keys?: Record<string, number[]>;
  ai_mode_used?: "solve_missing" | "full_normalize";
  ai_remaining_quota?: number | null;
}

interface ShuffleQuestionReport {
  index: number;
  orig_index: number;
  stem?: string;
  answer: string;
  answer_original: string;
  perm: number[];
  options: string[];
  statements?: string[];
}

interface ShufflePartReport {
  part: string;
  kind: string;
  title?: string;
  count: number;
  questions: ShuffleQuestionReport[];
}

interface ShuffleVersionResult {
  exam_code: string | null;
  seed: number;
  total_questions: number;
  files: {
    exam?: string;
    answer_key?: string | null;
    exam_tex?: string;
    exam_docx?: string;
    answer_key_tex?: string;
    answer_key_docx?: string;
    mapping_csv: string;
    exam_pdf_preview?: string | null;
    answer_key_pdf_preview?: string | null;
  };
  parts: ShufflePartReport[];
}

interface ShuffleResponse {
  job_id: string;
  source_format?: "docx" | "tex";
  status: string;
  seed: number;
  count: number;
  unlocked?: boolean;
  creditsRemaining?: number;
  pdf_preview_available?: boolean;
  zip: string | null;
  results: ShuffleVersionResult[];
}

interface SepayPgCheckout {
  checkoutUrl: string;
  fields: Record<string, string | number>;
  env: "sandbox" | "production";
}

interface SepayPgPublicStatus {
  env: "sandbox" | "production";
  merchantId: string;
  secretKeyMasked: string;
  hasSecretKey: boolean;
  configured: boolean;
  source: "admin" | "file" | "env" | "none";
  checkoutUrl: string | null;
  ipnPath: string;
}

interface ActiveOrder {
  orderCode: string;
  packageId: string;
  packageLabel: string;
  credits: number;
  amountVnd: number;
  qrPayload: string | null;
  sepayPgCheckout?: SepayPgCheckout | null;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  sepayConfigured: boolean;
}

interface AdminOverview {
  settings: {
    billingEnabled: boolean;
    freeCreditsOnSignup: number;
    freeMaxVersions: number; sepayAutoEnabled: boolean; courseSalesEnabled: boolean;
    paidMaxVersions: number;
    maxFreeAccountsPerIp30d: number;
    packages: CreditPackage[];
  };
  sepayPg?: SepayPgPublicStatus;
  sepayLogs?: { id: number; sepayTransactionId: string; receivedAt: number; status: string; note: string }[]; bank: {
    bankName: string;
    bankBin: string;
    bankAccountNumber: string;
    bankAccountHolder: string;
    sepayConfigured: boolean;
  };
  orders: {
    id: number;
    orderCode: string;
    teacherEmail: string;
    credits: number;
    amountVnd: number;
    status: string;
    paidVia: string | null;
    createdAt: number;
  }[];
  teachers: {
    id: number;
    name: string;
    email: string;
    status: string;
    credits: number;
    totalPurchased: number;
  }[];
}

const MCQ_LETTERS = ["A", "B", "C", "D"] as const;
const SUB_LABELS = ["a)", "b)", "c)", "d)"] as const;
const PART_NUM_BY_KEY: Record<string, string> = { I: "1", II: "2", III: "3", IV: "4" };

const SAMPLE_TEX_DEMO = String.raw`\documentclass[12pt,a4paper]{article}
\usepackage[utf8]{vietnam}
\usepackage{ex_test}
% Mã đề: 305
\begin{document}
\section*{PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn.}
\begin{ex}
Cho hàm số $y = x^3 - 3x + 2$. Giá trị cực đại của hàm số bằng
\choice
  {$0$}
  {\True $4$}
  {$2$}
  {$-2$}
\end{ex}

\begin{ex}
Trong không gian $Oxyz$, mặt phẳng $(P): 2x - y + 3z - 1 = 0$ có một vectơ pháp tuyến là
\choice
  {$(2; 1; 3)$}
  {$(2; -1; -1)$}
  {\True $(2; -1; 3)$}
  {$(-2; -1; 3)$}
\end{ex}

\section*{PHẦN II. Câu trắc nghiệm đúng sai.}
\begin{ex}
Cho hàm số $f(x) = x^2 - 4x + 3$. Xét tính đúng sai của các mệnh đề sau:
\choiceTF
  {\True $f(0) = 3$}
  {Hàm số đồng biến trên khoảng $(0; 3)$}
  {Giá trị nhỏ nhất của $f(x)$ trên $\mathbb{R}$ bằng $1$}
  {\True Đồ thị hàm số cắt trục hoành tại hai điểm phân biệt}
\end{ex}

\section*{PHẦN III. Câu trắc nghiệm trả lời ngắn.}
\begin{ex}
Tìm nghiệm của phương trình $4x + 1 = 0$ (viết dưới dạng số thập phân).
\shortans{$-0{,}25$}
\end{ex}
\end{document}`;

function getDeviceFingerprint(): string {
  try {
    let fp = window.localStorage.getItem("ht-shuffle-dfp");
    if (!fp) {
      const bytes = crypto.getRandomValues(new Uint8Array(12));
      fp = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      window.localStorage.setItem("ht-shuffle-dfp", fp);
    }
    return fp;
  } catch {
    return "";
  }
}

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = { "x-requested-with": "XMLHttpRequest" };
  void getTeacherToken();
  const fp = getDeviceFingerprint();
  if (fp) headers["x-device-fp"] = fp;
  return headers;
}

function appendAuthQuery(rawUrl: string): string {
  void getTeacherToken();
  return rawUrl;
}

function buildDocxProxyUrl(jobId: string, mode: "files" | "preview", rawPathOrName: string): string {
  const segs = rawPathOrName.split("/");
  const fileName = segs[segs.length - 1] || rawPathOrName;
  return appendAuthQuery(`/api/docx-shuffle/jobs/${encodeURIComponent(jobId)}/${mode}/${encodeURIComponent(fileName)}`);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(2)} MB`;
}

function formatVnd(amount: number): string {
  return `${amount.toLocaleString("vi-VN")}đ`;
}

function partKindLabel(kind: string): string {
  if (kind === "mcq") return "Trắc nghiệm 4 phương án";
  if (kind === "truefalse") return "Trắc nghiệm Đúng / Sai";
  if (kind === "short") return "Trả lời ngắn";
  if (kind === "essay") return "Tự luận";
  return kind;
}

function computeCodePreview(prefix: string, count: number): string[] {
  const clean = prefix.trim() || "101";
  const m = /^(.*?)(\d+)$/.exec(clean);
  const out: string[] = [];
  const cap = Math.min(Math.max(1, count), 50);
  for (let i = 0; i < cap; i++) {
    if (m) {
      const head = m[1] ?? "";
      const num = m[2] ?? "101";
      out.push(`${head}${String(Number(num) + i).padStart(num.length, "0")}`);
    } else {
      out.push(`${clean}${String(i + 1).padStart(2, "0")}`);
    }
  }
  return out;
}

function normalizeTruthChars(ans: string): string[] {
  const chars: string[] = [];
  for (const ch of (ans || "").toUpperCase()) {
    if (ch === "Đ" || ch === "D") chars.push("Đ");
    else if (ch === "S") chars.push("S");
  }
  while (chars.length < 4) chars.push("");
  return chars.slice(0, 4);
}

function sanitizeUiMessage(raw: string): string {
  return raw
    .replace(/%%\s*HTGRAPH_\d+\s*%%/g, "hình vẽ")
    .replace(/\bstemTex\b|\boptionsTex\b|\bstatementsTex\b/g, "nội dung câu hỏi")
    .replace(/\s{2,}/g, " ")
    .trim();
}

const CARD_STYLE: CSSProperties = {
  background: "var(--surface)",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius, 14px)",
  padding: "18px 20px",
  boxShadow: "var(--shadow)",
  marginBottom: 16,
  width: "100%",
  maxWidth: "100%",
  minWidth: 0,
  boxSizing: "border-box",
  overflowX: "hidden",
};

const METRIC_STYLE: CSSProperties = {
  background: "var(--surface-2)",
  border: "1px solid var(--border)",
  borderRadius: 10,
  padding: "10px 14px",
};

const INPUT_STYLE: CSSProperties = {
  width: "100%",
  padding: "8px 10px",
  borderRadius: 8,
  border: "1px solid var(--border)",
  background: "var(--bg)",
  color: "var(--text)",
};

const FALLBACK_PACKAGES: CreditPackage[] = [
  { id: "pack10", label: "Gói Cơ bản (10 lượt)", credits: 10, amountVnd: 10_000 },
  { id: "pack30", label: "Gói Học kỳ (30 lượt)", credits: 30, amountVnd: 25_000 },
  { id: "pack80", label: "Gói Cả năm (80 lượt)", credits: 80, amountVnd: 50_000 },
];

export function DocxShufflePanel() {
  const docxInputRef = useRef<HTMLInputElement | null>(null);
  const mtFileInputRef = useRef<HTMLInputElement | null>(null);
  const [mtStatus, setMtStatus] = useState<MathtypeServiceStatus | null>(null);
  const [mtConverting, setMtConverting] = useState<boolean>(false);
  const [mtDragging, setMtDragging] = useState<boolean>(false);
  const [mtLastStats, setMtLastStats] = useState<MathtypeConvertResponse | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch("/api/mathtype/status", { headers: authHeaders() });
        if (r.ok) setMtStatus((await r.json()) as MathtypeServiceStatus);
      } catch {
        // optional probe
      }
    })();
  }, []);

  const handleConvertBlobToMathtype = useCallback(async (fileBlob: Blob, filename: string) => {
    setMtConverting(true);
    try {
      const form = new FormData();
      form.append("file", fileBlob, filename);
      const res = await fetch("/api/mathtype/convert-docx", {
        method: "POST",
        headers: authHeaders(),
        body: form,
      });
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(errText || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as MathtypeConvertResponse;
      setMtLastStats(data);
      const bin = atob(data.docxBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      });
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objUrl;
      a.download = data.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
      toast.success(
        "Đã xuất Word chuẩn MathType",
        `Tổng ${data.totalMathtypeCount} công thức Equation.DSMT4 (${data.convertedOmmlCount} Word Equation + ${data.convertedTexCount} TeX).`,
      );
    } catch (err) {
      toast.fromError(err, "Không chuyển đổi được sang MathType");
    } finally {
      setMtConverting(false);
    }
  }, []);
  const texInputRef = useRef<HTMLInputElement | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);
  const pendingDownloadUrlRef = useRef<string | null>(null);

  const [sourceMode, setSourceMode] = useState<SourceMode>("docx");
  const [statusInfo, setStatusInfo] = useState<{
    checking: boolean;
    docxAvailable: boolean;
    version: string | null;
    pdfPreview: boolean;
    isOwner: boolean;
    billingEnabled: boolean;
    commerceMode: "live" | "review" | "hidden";
    reviewBlockMessage: string;
    credits: number;
    maxVersionsAllowed: number;
    freeCreditsOnSignup: number;
    packages: CreditPackage[];
    sepayConfigured: boolean;
    bankConfigured: boolean;
  }>({
    checking: true,
    docxAvailable: false,
    version: null,
    pdfPreview: false,
    isOwner: false,
    billingEnabled: true,
    commerceMode: "review",
    reviewBlockMessage: REVIEW_BLOCK_FALLBACK_MESSAGE,
    credits: 0,
    maxVersionsAllowed: 4,
    freeCreditsOnSignup: 3,
    packages: FALLBACK_PACKAGES,
    sepayConfigured: false,
    bankConfigured: false,
  });

  // File Word hoặc nguồn LaTeX
  const [docxFile, setDocxFile] = useState<File | null>(null);
  const [texSource, setTexSource] = useState<string>("");
  const [texFileName, setTexFileName] = useState<string>("de-goc.tex");
  const [texConfirmed, setTexConfirmed] = useState<boolean>(false);
  const [texDragging, setTexDragging] = useState<boolean>(false);
  const [texEditorOpen, setTexEditorOpen] = useState<boolean>(false);
  const [texGuideOpen, setTexGuideOpen] = useState<boolean>(false);
  const lastAnalyzedTexRef = useRef<string>("");

  const [dragging, setDragging] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [aiPreprocessing, setAiPreprocessing] = useState<boolean>(false);
  const [originalTexBeforeAi, setOriginalTexBeforeAi] = useState<string | null>(null);
  const [manualReviewedKeys, setManualReviewedKeys] = useState<Record<string, boolean>>({});
  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);

  const [editedAnswers, setEditedAnswers] = useState<Record<string, string[]>>({});
  const [answersModified, setAnswersModified] = useState(false);
  const [expandedParts, setExpandedParts] = useState<Record<string, boolean>>({});

  // Cấu hình trộn
  const [numVersions, setNumVersions] = useState<number>(4);
  const [examCodePrefix, setExamCodePrefix] = useState<string>("101");
  const [customTitle, setCustomTitle] = useState<string>("");
  const [seedInput, setSeedInput] = useState<string>("");
  const [shuffleQuestions, setShuffleQuestions] = useState<boolean>(true);
  const [shuffleOptions, setShuffleOptions] = useState<boolean>(true);
  const [shuffleStatements, setShuffleStatements] = useState<boolean>(true);
  const [pairStatements, setPairStatements] = useState<boolean>(true);
  const [stripMarks, setStripMarks] = useState<boolean>(true);
  const [selectedParts, setSelectedParts] = useState<Record<string, boolean>>({});

  // Kết quả trộn & mở khóa tải
  const [shuffling, setShuffling] = useState<boolean>(false);
  const [shuffleResult, setShuffleResult] = useState<ShuffleResponse | null>(null);
  const [jobUnlocked, setJobUnlocked] = useState<boolean>(false);
  const [unlocking, setUnlocking] = useState<boolean>(false);
  const [activeVersionIdx, setActiveVersionIdx] = useState<number>(0);
  const [previewTab, setPreviewTab] = useState<PreviewTab>("exam-view");

  // Modal nạp lượt VietQR / SePay
  const [payModalOpen, setPayModalOpen] = useState<boolean>(false);
  const [selectedPkgId, setSelectedPkgId] = useState<string>("pack10");
  const [creatingOrder, setCreatingOrder] = useState<boolean>(false);
  const [activeOrder, setActiveOrder] = useState<ActiveOrder | null>(null);
  const [payConsentChecked, setPayConsentChecked] = useState<boolean>(false);
  const [payReviewNotice, setPayReviewNotice] = useState<boolean>(false);

  // Khối Admin (Owner)
  const [adminOpen, setAdminOpen] = useState<boolean>(false);
  const [adminData, setAdminData] = useState<AdminOverview | null>(null);
  const [adminLoading, setAdminLoading] = useState<boolean>(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [adminSaving, setAdminSaving] = useState<boolean>(false);
  const [sepayPgEnvDraft, setSepayPgEnvDraft] = useState<"production">("production");
  const [sepayPgMerchantDraft, setSepayPgMerchantDraft] = useState<string>("");
  const [sepayPgSecretDraft, setSepayPgSecretDraft] = useState<string>("");
  const [grantEmail, setGrantEmail] = useState<string>("");
  const [grantDelta, setGrantDelta] = useState<number>(10);

  const refreshStatus = useCallback(async () => {
    try {
      const r = await fetch("/api/docx-shuffle/status", { headers: authHeaders() });
      if (!r.ok) {
        setStatusInfo((prev) => ({ ...prev, checking: false }));
        return;
      }
      const d: any = await r.json();
      const pkgs: CreditPackage[] = Array.isArray(d?.packages) && d.packages.length > 0 ? d.packages : FALLBACK_PACKAGES;
      setStatusInfo({
        checking: false,
        docxAvailable: Boolean(d?.available),
        version: typeof d?.version === "string" ? d.version : null,
        pdfPreview: Boolean(d?.pdfPreview),
        isOwner: Boolean(d?.isOwner),
        billingEnabled: d?.billingEnabled !== false,
        commerceMode: d?.commerceMode === "live" || d?.commerceMode === "hidden" ? d.commerceMode : "review",
        reviewBlockMessage:
          typeof d?.reviewBlockMessage === "string" && d.reviewBlockMessage.trim()
            ? d.reviewBlockMessage
            : REVIEW_BLOCK_FALLBACK_MESSAGE,
        credits: typeof d?.credits === "number" ? d.credits : 0,
        maxVersionsAllowed: typeof d?.maxVersionsAllowed === "number" ? d.maxVersionsAllowed : 4,
        freeCreditsOnSignup: typeof d?.freeCreditsOnSignup === "number" ? d.freeCreditsOnSignup : 3,
        packages: pkgs,
        sepayConfigured: Boolean(d?.sepayConfigured),
        bankConfigured: Boolean(d?.bankConfigured),
      });
      if (pkgs[0]) setSelectedPkgId((cur) => (pkgs.some((p) => p.id === cur) ? cur : (pkgs[0]?.id ?? "pack10")));
    } catch {
      setStatusInfo((prev) => ({ ...prev, checking: false }));
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const buildFallbackAdminOverview = useCallback((): AdminOverview => ({
    settings: {
      billingEnabled: statusInfo.billingEnabled,
      sepayAutoEnabled: true,
      courseSalesEnabled: true,
      freeCreditsOnSignup: statusInfo.freeCreditsOnSignup,
      freeMaxVersions: statusInfo.maxVersionsAllowed || 4,
      paidMaxVersions: 50,
      maxFreeAccountsPerIp30d: 2,
      packages: statusInfo.packages.length > 0 ? statusInfo.packages : FALLBACK_PACKAGES,
    },
    sepayPg: {
      env: sepayPgEnvDraft,
      merchantId: sepayPgMerchantDraft,
      secretKeyMasked: "",
      hasSecretKey: false,
      configured: false,
      source: "none",
      checkoutUrl: null,
      ipnPath: "/api/sepay/ipn",
    },
    sepayLogs: [],
    bank: {
      bankName: "",
      bankBin: "",
      bankAccountNumber: "",
      bankAccountHolder: "",
      sepayConfigured: statusInfo.sepayConfigured,
    },
    orders: [],
    teachers: [],
  }), [statusInfo, sepayPgEnvDraft, sepayPgMerchantDraft]);

  const loadAdminOverview = useCallback(async () => {
    setAdminLoading(true);
    setAdminError(null);
    try {
      const r = await fetch("/api/docx-shuffle/admin/overview", { headers: authHeaders() });
      const rawText = await r.text();
      let parsed: any = null;
      try {
        parsed = rawText ? JSON.parse(rawText) : null;
      } catch {
        parsed = null;
      }
      if (!r.ok || !parsed?.settings) {
        const msg = String(parsed?.error ?? `Không tải được cấu hình quản trị (HTTP ${r.status}).`);
        setAdminError(msg);
        setAdminData((prev) => prev ?? buildFallbackAdminOverview());
        return;
      }
      const d = parsed as AdminOverview;
      setAdminData(d);
      if (d.sepayPg) {
        setSepayPgEnvDraft("production");
        setSepayPgMerchantDraft(d.sepayPg.merchantId ?? "");
        setSepayPgSecretDraft("");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Lỗi kết nối khi tải cấu hình quản trị.";
      setAdminError(msg);
      setAdminData((prev) => prev ?? buildFallbackAdminOverview());
    } finally {
      setAdminLoading(false);
    }
  }, [buildFallbackAdminOverview]);

  useEffect(() => {
    if (adminOpen && statusInfo.isOwner) {
      void loadAdminOverview();
    }
  }, [adminOpen, statusInfo.isOwner, loadAdminOverview]);

  // Xử lý người dùng quay về từ cổng thanh toán SePay PG (?order=...&payment=success|error|cancel)
  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    const payment = (params.get("payment") ?? "").trim().toLowerCase();
    const orderCode = (params.get("order") ?? "").trim().toUpperCase();
    if (!payment && !orderCode) return;

    // Dọn gọn query trên thanh địa chỉ ngay khi đã đọc
    try {
      params.delete("payment");
      params.delete("order");
      params.delete("tron-de");
      const nextQuery = params.toString();
      const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ""}${window.location.hash}`;
      window.history.replaceState(window.history.state, "", nextUrl);
    } catch {
      // ignore
    }

    if (payment === "cancel") {
      toast.info(
        "Đã hủy thanh toán qua cổng SePay",
        orderCode ? `Đơn ${orderCode} chưa bị trừ tiền. Bạn có thể nạp lại bất cứ lúc nào.` : "Bạn có thể nạp lại bất cứ lúc nào.",
      );
      return;
    }
    if (payment === "error") {
      toast.error(
        "Thanh toán qua cổng SePay chưa thành công",
        orderCode ? `Giao dịch cho đơn ${orderCode} gặp lỗi. Vui lòng thử lại hoặc quét mã VietQR dự phòng.` : "Vui lòng thử lại sau.",
      );
      return;
    }

    if (payment === "success" && orderCode) {
      const checkOrderPaid = async () => {
        for (let attempt = 0; attempt < 6; attempt += 1) {
          if (cancelled) return;
          try {
            const r = await fetch(`/api/docx-shuffle/orders/${encodeURIComponent(orderCode)}`, {
              headers: authHeaders(),
            });
            if (r.ok) {
              const d: any = await r.json();
              if (d?.status === "paid") {
                await refreshStatus();
                toast.success(
                  `Thanh toán SePay thành công (+${Number(d?.credits) || 0} lượt)!`,
                  `Đơn ${orderCode} đã được cộng lượt vào tài khoản (số dư hiện tại: ${d?.walletCredits ?? ""} lượt).`,
                );
                return;
              }
            }
          } catch {
            // thử lại
          }
          await new Promise((resolve) => setTimeout(resolve, 2000));
        }
        if (!cancelled) {
          await refreshStatus();
          toast.info(
            "Đã ghi nhận quay về từ cổng SePay",
            `Đơn ${orderCode} đang chờ IPN SePay xác nhận — số dư lượt sẽ tự động cập nhật sau vài giây.`,
          );
        }
      };
      void checkOrderPaid();
    }

    return () => {
      cancelled = true;
    };
  }, [refreshStatus]);

  const initFromAnalysis = useCallback((data: AnalyzeResponse, isTex: boolean) => {
    const initAns: Record<string, string[]> = {};
    const initParts: Record<string, boolean> = {};
    const initExpanded: Record<string, boolean> = {};
    for (const p of data.parts) {
      initAns[p.part] = p.questions.map((q) => q.answer ?? "");
      const pNum = PART_NUM_BY_KEY[p.part] ?? p.part;
      initParts[pNum] = p.kind !== "essay";
      // Với file .tex, mặc định mở sẵn xem trước câu hỏi để giáo viên kiểm tra công thức & đáp án
      initExpanded[p.part] = isTex;
    }
    setEditedAnswers(initAns);
    setAnswersModified(false);
    setManualReviewedKeys({});
    setSelectedParts(initParts);
    setExpandedParts(initExpanded);
    setTexConfirmed(!isTex);
  }, []);

  const switchSourceMode = (next: SourceMode) => {
    if (next === sourceMode) return;
    setSourceMode(next);
    setAnalysis(null);
    setAnalyzeError(null);
    setShuffleResult(null);
    setJobUnlocked(false);
  };

  const handleSelectDocx = useCallback(
    async (chosen: File | null) => {
      if (!chosen) return;
      if (!isWordFileName(chosen.name)) {
        toast.error("Định dạng chưa khớp", "Ở chế độ Word, chỉ nhận tệp .doc hoặc .docx (hoặc chuyển sang tab LaTeX .tex).");
        return;
      }
      setDocxFile(chosen);
      setAnalysis(null);
      setAnalyzeError(null);
      setShuffleResult(null);
      setJobUnlocked(false);
      setAnalyzing(true);

      const fd = new FormData();
      fd.append("file", chosen, chosen.name);
      try {
        const r = await fetch("/api/docx-shuffle/analyze", {
          method: "POST",
          headers: authHeaders(),
          body: fd,
        });
        const payload: any = await r.json();
        if (!r.ok) {
          const msg = String(payload?.error ?? payload?.detail ?? `Không phân tích được đề (${r.status}).`);
          setAnalyzeError(msg);
          toast.error("Tiền xử lý chưa thành công", msg);
          return;
        }
        const parsed = payload as AnalyzeResponse;
        setAnalysis(parsed);
        initFromAnalysis(parsed, false);
        toast.success("Tiền xử lý hoàn tất", `Nhận diện ${parsed.total_questions} câu (${parsed.parts.length} phần).`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Không kết nối được máy trộn đề.";
        setAnalyzeError(msg);
        toast.error("Lỗi kết nối máy trộn", msg);
      } finally {
        setAnalyzing(false);
      }
    },
    [initFromAnalysis],
  );

  const runAnalyzeTex = useCallback(
    async (rawTex: string, fName: string, silent = false) => {
      if (!rawTex.trim()) {
        if (!silent) {
          toast.error("Chưa có nội dung LaTeX", "Hãy tải tệp .tex hoặc dán mã nguồn LaTeX vào ô bên dưới.");
        }
        return;
      }
      lastAnalyzedTexRef.current = rawTex;
      setAnalyzeError(null);
      setShuffleResult(null);
      setJobUnlocked(false);
      setAnalyzing(true);
      try {
        const r = await fetch("/api/docx-shuffle/tex/analyze", {
          method: "POST",
          headers: { ...authHeaders(), "content-type": "application/json" },
          body: JSON.stringify({ texSource: rawTex, fileName: fName }),
        });
        const payload: any = await r.json();
        if (!r.ok) {
          const msg = sanitizeUiMessage(String(payload?.error ?? `Không đọc được cấu trúc .tex (${r.status}).`));
          setAnalyzeError(msg);
          if (!silent) toast.error("Tiền xử lý .tex thất bại", msg);
          return;
        }
        const parsed = payload as AnalyzeResponse;
        setAnalysis(parsed);
        initFromAnalysis(parsed, true);
        if (!silent) {
          toast.success(
            "Đã đọc đề LaTeX",
            `Nhận diện ${parsed.total_questions} câu — hãy xem trước công thức và xác nhận đáp án bên dưới.`,
          );
        }
      } catch (err) {
        const msg = sanitizeUiMessage(err instanceof Error ? err.message : "Không phân tích được đề LaTeX.");
        setAnalyzeError(msg);
        if (!silent) toast.error("Lỗi phân tích .tex", msg);
      } finally {
        setAnalyzing(false);
      }
    },
    [initFromAnalysis],
  );

  // Tự động chạy phân tích bằng Code sau khi gõ/dán vào ô mã nguồn 350ms (im lặng, không bắn toast)
  useEffect(() => {
    if (sourceMode !== "tex") return;
    if (!texSource.trim()) {
      lastAnalyzedTexRef.current = "";
      setAnalysis(null);
      setAnalyzeError(null);
      return;
    }
    if (texSource === lastAnalyzedTexRef.current) return;
    const timer = window.setTimeout(() => {
      void runAnalyzeTex(texSource, texFileName, true);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [sourceMode, texSource, texFileName, runAnalyzeTex]);

  const runAiPreprocessTex = useCallback(
    async (mode: "auto" | "solve_missing" | "full_normalize") => {
      if (!texSource.trim()) {
        toast.error("Chưa có nội dung LaTeX", "Hãy tải tệp .tex hoặc dán nội dung đề LaTeX trước khi gọi AI.");
        return;
      }
      setAiPreprocessing(true);
      setAnalyzeError(null);
      setShuffleResult(null);
      setJobUnlocked(false);
      try {
        const r = await fetch("/api/docx-shuffle/tex/ai-preprocess", {
          method: "POST",
          headers: { ...authHeaders(), "content-type": "application/json" },
          body: JSON.stringify({ texSource, fileName: texFileName, mode }),
        });
        const payload: any = await r.json();
        if (!r.ok) {
          const msg = String(payload?.error ?? `AI chưa xử lý được đề (${r.status}).`);
          setAnalyzeError(msg);
          toast.error("AI tiền xử lý chưa thành công", msg);
          return;
        }
        const parsed = payload as AnalyzeResponse;
        if (parsed.normalized_tex && parsed.normalized_tex.trim()) {
          setOriginalTexBeforeAi((prev) => prev ?? texSource);
          lastAnalyzedTexRef.current = parsed.normalized_tex;
          setTexSource(parsed.normalized_tex);
        }
        setAnalysis(parsed);
        initFromAnalysis(parsed, true);
        setTexConfirmed(false);
        const solvedCnt = parsed.ai_solved_count ?? 0;
        toast.success(
          parsed.ai_mode_used === "full_normalize" ? "AI đã chuẩn hóa cấu trúc đề" : "AI đã giải gợi ý đáp án",
          solvedCnt > 0
            ? `AI gợi ý ${solvedCnt} câu màu cam — hãy rà soát và tích xác nhận trước khi trộn.`
            : `Đã chuẩn hóa ${parsed.total_questions} câu LaTeX.`,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Lỗi kết nối dịch vụ AI tiền xử lý.";
        setAnalyzeError(msg);
        toast.error("Lỗi gọi AI", msg);
      } finally {
        setAiPreprocessing(false);
      }
    },
    [texSource, texFileName, initFromAnalysis],
  );

  const aiUnreviewedCount = useMemo(() => {
    if (!analysis || sourceMode !== "tex") return 0;
    let cnt = 0;
    for (const p of analysis.parts) {
      const solvedList = analysis.ai_solved_keys?.[p.part] ?? [];
      p.questions.forEach((q, qi) => {
        const isAiSolved = q.answer_source === "ai_suggested" || solvedList.includes(q.index);
        if (isAiSolved && !manualReviewedKeys[`${p.part}:${qi + 1}`]) {
          cnt += 1;
        }
      });
    }
    return cnt;
  }, [analysis, sourceMode, manualReviewedKeys]);

  const handleSelectTexFile = async (chosen: File | null) => {
    if (!chosen) return;
    const lower = chosen.name.toLocaleLowerCase("vi");
    if (lower.endsWith(".docx") || lower.endsWith(".doc")) {
      toast.error("Đang ở chế độ LaTeX (.tex)", `"${chosen.name}" là tệp Word (.doc, .docx) — hãy chuyển sang chế độ Đề Word ở trên.`);
      return;
    }
    if (!lower.endsWith(".tex") && !lower.endsWith(".txt")) {
      toast.error("Tệp không đúng định dạng", `"${chosen.name}" — chỉ nhận tệp đề LaTeX (.tex) hoặc văn bản (.txt).`);
      return;
    }
    if (chosen.size > 10 * 1024 * 1024) {
      toast.error("Tệp quá lớn", `"${chosen.name}" vượt quá giới hạn 10 MB.`);
      return;
    }
    const text = await chosen.text();
    lastAnalyzedTexRef.current = text;
    setTexSource(text);
    setTexFileName(chosen.name);
    await runAnalyzeTex(text, chosen.name, false);
  };

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem("ht-prefill-shuffle-tex");
      if (!raw) return;
      window.sessionStorage.removeItem("ht-prefill-shuffle-tex");
      const parsed = JSON.parse(raw) as {
        fileName?: string;
        texSource?: string;
        customTitle?: string;
        examCodePrefix?: string;
      };
      if (parsed.texSource && parsed.texSource.trim()) {
        const fName = parsed.fileName || "de-ma-tran.tex";
        setSourceMode("tex");
        setTexSource(parsed.texSource);
        setTexFileName(fName);
        if (parsed.customTitle) setCustomTitle(parsed.customTitle);
        if (parsed.examCodePrefix) setExamCodePrefix(parsed.examCodePrefix);
        void runAnalyzeTex(parsed.texSource, fName);
      }
    } catch {
      // ignore invalid session payload
    }
  }, [runAnalyzeTex]);

  const missingAnswerCount = useMemo(() => {
    if (!analysis) return 0;
    let missing = 0;
    for (const p of analysis.parts) {
      if (p.kind === "essay") continue;
      const arr = editedAnswers[p.part] ?? [];
      for (let i = 0; i < p.questions.length; i++) {
        const val = (arr[i] ?? "").trim();
        if (!val) missing += 1;
        else if (p.kind === "truefalse" && normalizeTruthChars(val).some((c) => !c)) missing += 1;
      }
    }
    return missing;
  }, [analysis, editedAnswers]);

  const updateSingleAnswer = (partKey: string, qIdx: number, nextVal: string) => {
    setEditedAnswers((prev) => {
      const copy = [...(prev[partKey] ?? [])];
      copy[qIdx] = nextVal;
      return { ...prev, [partKey]: copy };
    });
    setAnswersModified(true);
    setManualReviewedKeys((prev) => ({ ...prev, [`${partKey}:${qIdx + 1}`]: true }));
  };

  const toggleTrueFalseChar = (partKey: string, qIdx: number, subIdx: number) => {
    const cur = (editedAnswers[partKey] ?? [])[qIdx] ?? "";
    const chars = normalizeTruthChars(cur);
    const curChar = chars[subIdx] ?? "S";
    const nextChar = curChar === "Đ" ? "S" : "Đ";
    const filled = chars.map((c, idx) => (idx === subIdx ? nextChar : c || "S"));
    updateSingleAnswer(partKey, qIdx, filled.join(""));
  };

  const handleRunShuffle = async () => {
    if (!analysis) return;
    if (sourceMode === "tex" && !texConfirmed) {
      toast.info("Xác nhận đề LaTeX", "Hãy tích xác nhận bạn đã xem trước nội dung đề và khóa đáp án trước khi trộn.");
      return;
    }
    if (statusInfo.billingEnabled && !statusInfo.isOwner && statusInfo.credits <= 0) {
      toast.info(
        "Bạn đã hết lượt tải đề trộn",
        `Nạp gói lượt (từ ${formatVnd(statusInfo.packages[0]?.amountVnd ?? 10_000)}) để tiếp tục trộn & tải trọn bộ ngay.`,
      );
      void openPaymentModal();
      return;
    }
    if (numVersions > statusInfo.maxVersionsAllowed) {
      toast.info(
        "Vượt giới hạn số mã đề gói hiện tại",
        `Tài khoản hiện trộn tối đa ${statusInfo.maxVersionsAllowed} mã đề/lần. Nạp gói lượt để mở khóa tới 50 mã đề/lần.`,
      );
      void openPaymentModal();
      return;
    }

    setShuffling(true);
    try {
      const essayPartNums = new Set(
        analysis.parts
          .filter((p) => p.kind === "essay")
          .map((p) => PART_NUM_BY_KEY[p.part] ?? p.part),
      );
      const activePartNums = Object.entries(selectedParts)
        .filter(([num, on]) => on && !essayPartNums.has(num))
        .map(([num]) => Number(num));

      const akPayload: Record<string, string[]> = {};
      let hasAnyKey = false;
      for (const p of analysis.parts) {
        if (p.kind === "essay") continue;
        const arr = editedAnswers[p.part] ?? [];
        if (arr.some((v) => v.trim() !== "")) {
          akPayload[p.part] = arr.map((v) => v.trim());
          hasAnyKey = true;
        }
      }

      let r: Response;
      if (sourceMode === "docx") {
        if (!docxFile) return;
        const fd = new FormData();
        fd.append("file", docxFile, docxFile.name);
        fd.append("num_versions", String(Math.min(Math.max(1, numVersions), statusInfo.maxVersionsAllowed)));
        fd.append("exam_code", examCodePrefix.trim() || "101");
        if (customTitle.trim()) fd.append("title", customTitle.trim());
        if (seedInput.trim() && /^\d+$/.test(seedInput.trim())) fd.append("seed", seedInput.trim());
        const noPartsSelected = activePartNums.length === 0; fd.append("shuffle_questions", String(noPartsSelected ? false : shuffleQuestions));
        fd.append("shuffle_options", String(noPartsSelected ? false : shuffleOptions));
        fd.append("shuffle_statements", String(noPartsSelected ? false : shuffleStatements));
        fd.append("pair_statements", String(pairStatements));
        fd.append("strip_marks", String(stripMarks));
        fd.append("make_answer_key", "true");
        fd.append("make_zip", "true");
        if (activePartNums.length > 0) fd.append("shuffle_parts", activePartNums.join(","));
        if (answersModified) fd.append("answer_key", JSON.stringify(akPayload));

        r = await fetch("/api/docx-shuffle/shuffle", {
          method: "POST",
          headers: authHeaders(),
          body: fd,
        });
      } else {
        r = await fetch("/api/docx-shuffle/tex/shuffle", {
          method: "POST",
          headers: { ...authHeaders(), "content-type": "application/json" },
          body: JSON.stringify({
            texSource,
            fileName: texFileName,
            numVersions: Math.min(Math.max(1, numVersions), statusInfo.maxVersionsAllowed),
            seed: seedInput.trim() && /^\d+$/.test(seedInput.trim()) ? Number(seedInput.trim()) : undefined,
            examCodePrefix: examCodePrefix.trim() || "101",
            customTitle: customTitle.trim(),
            shuffleQuestions,
            shuffleOptions,
            shuffleStatements,
            pairStatements,
            shuffleParts: activePartNums,
            answerKey: hasAnyKey ? akPayload : null,
            stripMarks,
          }),
        });
      }

      const payload: any = await r.json();
      if (r.status === 402 || payload?.needPayment) {
        toast.info(
          "Cần nạp thêm lượt tải",
          `Chọn gói nạp lượt (từ ${formatVnd(statusInfo.packages[0]?.amountVnd ?? 10_000)}) để tiếp tục trộn & tải đề ngay.`,
        );
        void openPaymentModal();
        return;
      }
      if (!r.ok) {
        toast.error("Trộn đề thất bại", String(payload?.error ?? payload?.detail ?? `Lỗi (${r.status})`));
        return;
      }
      const res = payload as ShuffleResponse;
      setShuffleResult(res);
      setJobUnlocked(Boolean(res.unlocked) || statusInfo.isOwner || !statusInfo.billingEnabled);
      setActiveVersionIdx(0);
      setPreviewTab("exam-view");
      toast.success("Đã trộn đề xong (Miễn phí xem trước)", "Kiểm tra bản xem trước bên dưới rồi bấm Tải xuống khi đã ưng ý.");
      setTimeout(() => {
        resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 80);
    } catch (err) {
      toast.error("Lỗi kết nối", err instanceof Error ? err.message : "Không gửi được yêu cầu trộn đề.");
    } finally {
      setShuffling(false);
    }
  };

  const triggerBrowserDownload = (url: string) => {
    const a = document.createElement("a");
    a.href = url;
    a.setAttribute("download", "");
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const openPaymentModal = async (pkgId?: string) => {
    if (statusInfo.commerceMode === "hidden") {
      toast.info("Tạm ẩn thanh toán", "Hệ thống hiện đang tạm ẩn tính năng nạp lượt trực tuyến.");
      return;
    }
    const chosenId = pkgId ?? selectedPkgId;
    setSelectedPkgId(chosenId);
    setPayModalOpen(true);
    setActiveOrder(null);
    setPayReviewNotice(false);
    setPayConsentChecked(false);
  };

  const confirmTeacherPaymentOrder = async () => {
    if (!payConsentChecked) return;
    if (statusInfo.commerceMode === "review") {
      setPayReviewNotice(true);
      return;
    }
    if (statusInfo.commerceMode === "hidden") {
      setPayModalOpen(false);
      return;
    }
    setCreatingOrder(true);
    setActiveOrder(null);
    try {
      const r = await fetch("/api/docx-shuffle/orders/create", {
        method: "POST",
        headers: { ...authHeaders(), "content-type": "application/json" },
        body: JSON.stringify({ packageId: selectedPkgId }),
      });
      const d: any = await r.json();
      if (!r.ok) {
        if (d?.reviewBlocked) {
          setPayReviewNotice(true);
          return;
        }
        toast.error("Chưa tạo được mã QR thanh toán", String(d?.error ?? "Vui lòng thử lại sau."));
        return;
      }
      setActiveOrder(d as ActiveOrder);
    } catch (err) {
      toast.error("Lỗi tạo đơn", err instanceof Error ? err.message : "Không kết nối được máy chủ.");
    } finally {
      setCreatingOrder(false);
    }
  };

  const unlockAndDownload = useCallback(
    async (downloadUrl: string) => {
      if (!shuffleResult) return;
      if (jobUnlocked || statusInfo.isOwner || !statusInfo.billingEnabled) {
        triggerBrowserDownload(downloadUrl);
        return;
      }
      if (statusInfo.credits <= 0) {
        pendingDownloadUrlRef.current = downloadUrl;
        toast.info(
          "Cần nạp thêm lượt tải",
          `Quét mã VietQR (từ ${formatVnd(statusInfo.packages[0]?.amountVnd ?? 10_000)} / ${statusInfo.packages[0]?.credits ?? 10} lượt) — thanh toán xong tệp sẽ tự tải xuống ngay.`,
        );
        void openPaymentModal();
        return;
      }
      const kind = shuffleResult.source_format === "tex" || sourceMode === "tex" ? "tex" : "docx";
      setUnlocking(true);
      try {
        const r = await fetch(`/api/docx-shuffle/jobs/${kind}/${encodeURIComponent(shuffleResult.job_id)}/unlock`, {
          method: "POST",
          headers: authHeaders(),
        });
        const d: any = await r.json();
        if (r.status === 402 || d?.needPayment) {
          pendingDownloadUrlRef.current = downloadUrl;
          toast.info("Cần nạp thêm lượt tải", "Quét mã VietQR (từ 10.000đ / 10 lượt) — thanh toán xong tệp sẽ tự tải xuống ngay.");
          void openPaymentModal();
          return;
        }
        if (!r.ok) {
          toast.error("Không mở khóa được bộ đề", String(d?.error ?? "Vui lòng thử lại."));
          return;
        }
        setJobUnlocked(true);
        if (typeof d?.creditsRemaining === "number") {
          setStatusInfo((prev) => ({ ...prev, credits: d.creditsRemaining }));
        }
        if (d?.charged === 1) {
          toast.success("Đã mở khóa bộ đề (-1 lượt)", `Còn lại ${d.creditsRemaining} lượt. Bạn có thể tải mọi tệp của đợt trộn này.`);
        }
        triggerBrowserDownload(downloadUrl);
      } finally {
        setUnlocking(false);
      }
    },
    [shuffleResult, jobUnlocked, statusInfo.isOwner, statusInfo.billingEnabled, statusInfo.credits, statusInfo.packages, sourceMode],
  );

  // Tự động kiểm tra đơn nạp VietQR / SePay mỗi 2.5 giây khi hộp thoại thanh toán đang mở
  useEffect(() => {
    if (!payModalOpen || !activeOrder) return;
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const r = await fetch(`/api/docx-shuffle/orders/${encodeURIComponent(activeOrder.orderCode)}`, {
          headers: authHeaders(),
        });
        if (!r.ok || cancelled) return;
        const d: any = await r.json();
        if (d?.status === "paid") {
          cancelled = true;
          clearInterval(timer);
          setPayModalOpen(false);
          setActiveOrder(null);
          await refreshStatus();
          toast.success(
            `Thanh toán thành công (+${activeOrder.credits} lượt)!`,
            "Đã cộng lượt vào tài khoản — đang tự động mở khóa và tải bộ đề của bạn.",
          );
          const waitingUrl = pendingDownloadUrlRef.current;
          pendingDownloadUrlRef.current = null;
          if (waitingUrl && shuffleResult) {
            const kind = shuffleResult.source_format === "tex" || sourceMode === "tex" ? "tex" : "docx";
            const ur = await fetch(`/api/docx-shuffle/jobs/${kind}/${encodeURIComponent(shuffleResult.job_id)}/unlock`, {
              method: "POST",
              headers: authHeaders(),
            });
            if (ur.ok) {
              const ud: any = await ur.json();
              setJobUnlocked(true);
              if (typeof ud?.creditsRemaining === "number") {
                setStatusInfo((prev) => ({ ...prev, credits: ud.creditsRemaining }));
              }
              triggerBrowserDownload(waitingUrl);
            }
          }
        }
      } catch {
        // chờ lần poll tiếp theo
      }
    }, 2500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [payModalOpen, activeOrder, refreshStatus, shuffleResult, sourceMode]);

  // Thao tác của Admin (Owner)
  const handleSaveAdminSettings = async () => {
    if (!adminData) return;
    setAdminSaving(true);
    try {
      const payload = {
        ...adminData.settings,
        sepayPg: {
          env: sepayPgEnvDraft,
          merchantId: sepayPgMerchantDraft.trim(),
          ...(sepayPgSecretDraft.trim() ? { secretKey: sepayPgSecretDraft.trim() } : {}),
        },
      };
      const r = await fetch("/api/docx-shuffle/admin/settings", {
        method: "POST",
        headers: { ...authHeaders(), "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!r.ok) {
        toast.error("Không lưu được cấu hình", "Vui lòng kiểm tra lại các thông số.");
        return;
      }
      setSepayPgSecretDraft("");
      toast.success("Đã lưu cấu hình thu phí & SePay PG", "Áp dụng ngay cho toàn bộ giáo viên và mặt tiền.");
      await refreshStatus();
      await loadAdminOverview();
    } finally {
      setAdminSaving(false);
    }
  };

  const handleAdminGrantCredits = async () => {
    if (!grantEmail.trim() || !grantDelta) return;
    const r = await fetch("/api/docx-shuffle/admin/grant-credits", {
      method: "POST",
      headers: { ...authHeaders(), "content-type": "application/json" },
      body: JSON.stringify({ email: grantEmail.trim(), delta: grantDelta }),
    });
    const d: any = await r.json();
    if (!r.ok) {
      toast.error("Không cộng được lượt", String(d?.error ?? "Kiểm tra lại email giáo viên."));
      return;
    }
    toast.success("Đã cập nhật ví lượt", `Tài khoản ${d.email} hiện có ${d.credits} lượt.`);
    setGrantEmail("");
    await loadAdminOverview();
  };

  const handleAdminMarkPaid = async (orderCode: string) => {
    const r = await fetch("/api/docx-shuffle/admin/mark-paid", {
      method: "POST",
      headers: { ...authHeaders(), "content-type": "application/json" },
      body: JSON.stringify({ orderCode }),
    });
    const d: any = await r.json();
    if (!r.ok) {
      toast.error("Không xác nhận được đơn", String(d?.error ?? ""));
      return;
    }
    toast.success("Đã duyệt đơn thủ công", `Đã cộng +${d.creditsAdded} lượt cho giáo viên.`);
    await loadAdminOverview();
  };

  const codePreviewList = useMemo(() => computeCodePreview(examCodePrefix, numVersions), [examCodePrefix, numVersions]);
  const lastPreviewCode = codePreviewList[codePreviewList.length - 1] ?? "";
  const activeVersion: ShuffleVersionResult | null = shuffleResult?.results[activeVersionIdx] ?? null;
  const isTexResult = shuffleResult?.source_format === "tex" || ( !shuffleResult?.source_format && sourceMode === "tex" );

  const resolveDownloadUrlForResult = (rawPath: string): string => {
    if (isTexResult) return appendAuthQuery(rawPath);
    return shuffleResult ? buildDocxProxyUrl(shuffleResult.job_id, "files", rawPath) : rawPath;
  };

  return (
    <section
      className="studio-home"
      style={{
        maxWidth: "100%",
        width: "100%",
        minWidth: 0,
        boxSizing: "border-box",
        overflowX: "hidden",
        margin: "0 auto",
      }}
    >
      <header className="studio-heading" style={{ marginBottom: 14 }}>
        <div>
          <span>Công cụ ra đề kiểm tra · Word & LaTeX</span>
          <h1>Trộn đề Word (.doc, .docx) & LaTeX (.tex)</h1>
          <p style={{ color: "var(--dim)", margin: "6px 0 0", fontSize: 14 }}>
            Tiền xử lý & xem trước miễn phí 100% — thấy đề chuẩn đẹp mới mở khóa tải trọn bộ về in.
          </p>
        </div>

        {/* Thanh Ví lượt & Quyền Admin — W8-7: không chớp 0 LƯỢT TẢI trong lúc đang đồng bộ */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {statusInfo.checking ? (
            <span
              role="status"
              aria-busy="true"
              data-wallet-skeleton="true"
              style={{
                padding: "6px 12px",
                borderRadius: 999,
                fontSize: 12.5,
                fontWeight: 700,
                background: "var(--surface-2)",
                color: "var(--dim)",
                border: "1px solid var(--border)",
              }}
            >
              ⏳ Đang đồng bộ số dư lượt tải…
            </span>
          ) : statusInfo.isOwner ? (
            <>
              <span
                style={{
                  padding: "6px 12px",
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 700,
                  background: "rgba(31, 138, 112, 0.15)",
                  color: "var(--success, #1f8a70)",
                  border: "1px solid var(--border)",
                }}
              >
                ★ Chủ sở hữu (Miễn phí vô hạn)
              </span>
              <button
                type="button"
                className={adminOpen ? "primary" : "secondary"}
                style={{ padding: "7px 12px", fontSize: 12.5, fontWeight: 700 }}
                onClick={() => setAdminOpen((v) => !v)}
              >
                ⚙ Cấu hình Thu phí & Lượt (Admin)
              </button>
            </>
          ) : !statusInfo.billingEnabled ? (
            <span
              style={{
                padding: "6px 12px",
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 700,
                background: "rgba(31, 138, 112, 0.15)",
                color: "var(--success, #1f8a70)",
                border: "1px solid var(--border)",
              }}
            >
              ✓ Đang mở miễn phí toàn hệ thống
            </span>
          ) : (
            statusInfo.isOwner ? (
              <span
                style={{
                  padding: "7px 13px",
                  borderRadius: 999,
                  fontSize: 13,
                  fontWeight: 800,
                  background: "rgba(16, 185, 129, 0.14)",
                  color: "#047857",
                  border: "1px solid rgba(16, 185, 129, 0.35)",
                }}
              >
                🎟 Số dư: Không giới hạn
              </span>
            ) : (
              <>
                <span
                  style={{
                    padding: "7px 13px",
                    borderRadius: 999,
                    fontSize: 13,
                    fontWeight: 800,
                    background: statusInfo.credits > 0 ? "var(--surface-2)" : "rgba(183, 67, 54, 0.13)",
                    color: statusInfo.credits > 0 ? "var(--text)" : "var(--danger, #b74336)",
                    border: "1px solid var(--border)",
                  }}
                >
                  🎟 Số dư: {statusInfo.credits} lượt tải
                </span>
                <button
                  type="button"
                  className="primary"
                  style={{ padding: "7px 13px", fontSize: 12.5, fontWeight: 700 }}
                  onClick={() => void openPaymentModal()}
                >
                  + Nạp lượt ({formatVnd(statusInfo.packages[0]?.amountVnd ?? 10_000)} / {statusInfo.packages[0]?.credits ?? 10} lượt)
                </button>
              </>
            )
          )}
        </div>
      </header>

      {!statusInfo.checking && !statusInfo.isOwner && statusInfo.billingEnabled ? (
        <div
          style={{
            marginBottom: 14,
            padding: "10px 14px",
            borderRadius: 10,
            background: "var(--surface-2)",
            border: "1px solid var(--border)",
            fontSize: 13,
            lineHeight: 1.5,
            color: "var(--text)",
          }}
        >
          <b>Chính sách lượt tải:</b> Tải đề, phân tích &amp; xem trước miễn phí 100% — mỗi lần mở khóa tải trọn bộ đề trộn (.docx / .tex / .zip) tính 1 lượt. Tài khoản giáo viên mới được tặng sẵn{" "}
          <b>{statusInfo.freeCreditsOnSignup} lượt miễn phí</b>; nạp thêm tự động qua VietQR (
          {statusInfo.packages.map((p) => `${formatVnd(p.amountVnd)}/${p.credits} lượt`).join(" · ")}).
        </div>
      ) : null}

      <div
        style={{
          marginBottom: 14,
          padding: "11px 15px",
          borderRadius: 12,
          background: "linear-gradient(135deg, #fff1f2, #ffe4e6)",
          border: "1.5px solid #fda4af",
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
        }}
      >
        <div style={{ fontSize: 13, color: "#881337", lineHeight: 1.45 }}>
          <b>📋 Phiếu Trả Lời 2 Mặt Gốc Chuẩn Bộ GD&amp;ĐT (Đã gắn Mã QR vào ô chữ ký giám thị &amp; thêm Mặt sau Tự luận):</b> Hỗ trợ cả chế độ <b>Khóa kín giờ thi</b> lẫn chế độ <b>Học sinh quét QR vừa chụp/nộp trên Web → Chấm điểm &amp; mở xem đáp án luôn</b>.
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <a
            href="/api/v54/ministry-sheet/QR2026"
            target="_blank"
            rel="noreferrer"
            style={{ padding: "7px 13px", borderRadius: 9, background: "#be123c", color: "#fff", fontWeight: 800, fontSize: 12.5, textDecoration: "none" }}
          >
            🖨️ Tải Phiếu 2 Mặt Màu Chuẩn Bộ (A4)
          </a>
          <a
            href="/api/v54/ministry-sheet/QR2026?mono=1"
            target="_blank"
            rel="noreferrer"
            style={{ padding: "7px 13px", borderRadius: 9, background: "#1e293b", color: "#fff", fontWeight: 800, fontSize: 12.5, textDecoration: "none" }}
          >
            🖨️ Bản Đen Trắng Photocopy
          </a>
        </div>
      </div>

      {/* BẢNG ĐIỀU KHIỂN TOÀN QUYỀN CHO ADMIN (OWNER) */}
      {statusInfo.isOwner && adminOpen ? (
        adminLoading && !adminData ? (
          <div style={{ ...CARD_STYLE, border: "2px solid var(--accent)", textAlign: "center", padding: "24px 16px" }}>
            <div style={{ fontWeight: 700, fontSize: 15 }}>⏳ Đang tải cấu hình quản trị...</div>
            <div style={{ fontSize: 12.5, color: "var(--dim)", marginTop: 4 }}>
              Đang lấy bảng giá gói nạp, trạng thái SePay PG và danh sách đơn gần đây.
            </div>
          </div>
        ) : adminData ? (
        <div style={{ ...CARD_STYLE, border: "2px solid var(--accent)" }}>
          {adminError ? (
            <div
              style={{
                marginBottom: 12,
                padding: "10px 12px",
                borderRadius: 10,
                background: "rgba(220, 38, 38, 0.08)",
                border: "1px solid rgba(220, 38, 38, 0.35)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <div style={{ fontSize: 12.5, color: "var(--text)" }}>
                <b>⚠ Không tải đủ dữ liệu quản trị:</b> {adminError} (Đang hiển thị khung chỉnh giá dự phòng từ trạng thái hiện tại.)
              </div>
              <button type="button" className="secondary" style={{ padding: "5px 12px", fontSize: 12 }} onClick={() => void loadAdminOverview()} disabled={adminLoading}>
                {adminLoading ? "Đang thử lại..." : "Thử lại"}
              </button>
            </div>
          ) : null}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 17 }}>⚙ Quản trị Thu phí, Gói nạp SePay & Chống tạo nick ảo</h2>
              <div style={{ fontSize: 12.5, color: "var(--dim)" }}>
                STK nhận SePay hiện tại:{" "}
                <b>
                  {adminData.bank.bankAccountNumber
                    ? `${adminData.bank.bankName} · ${adminData.bank.bankAccountNumber} (${adminData.bank.bankAccountHolder})`
                    : "Chưa cài đặt (vào tab Bán khóa học để điền STK nhận tiền)"}
                </b>{" "}
                · Webhook SePay: <b>{adminData.bank.sepayConfigured ? "Đã kết nối tự động" : "Chưa bật (duyệt tay)"}</b>{" "}
                · SePay PG:{" "}
                <b>
                  {adminData.sepayPg?.configured
                    ? `Đã bật (${"Production"})`
                    : "Chưa cấu hình"}
                </b>
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <button type="button" className="secondary" onClick={() => void loadAdminOverview()} disabled={adminLoading} style={{ fontSize: 12.5 }}>
                {adminLoading ? "Đang tải..." : "↻ Tải lại"}
              </button>
              <button type="button" className="primary" onClick={() => void handleSaveAdminSettings()} disabled={adminSaving}>
                {adminSaving ? "Đang lưu..." : "Lưu cấu hình Admin"}
              </button>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginBottom: 14 }}>
            <label style={{ ...METRIC_STYLE, display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontWeight: 700, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={adminData.settings.billingEnabled}
                onChange={(e) =>
                  setAdminData((prev) =>
                    prev ? { ...prev, settings: { ...prev.settings, billingEnabled: e.target.checked } } : prev,
                  )
                }
              />
              <span>Bật thu phí theo lượt tải</span></label><label style={{ ...METRIC_STYLE, display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontWeight: 700, fontSize: 13 }}><input type="checkbox" checked={adminData.settings.sepayAutoEnabled !== false} onChange={(e) => setAdminData((prev) => prev ? { ...prev, settings: { ...prev.settings, sepayAutoEnabled: e.target.checked } } : prev)} /><span>Tự động duyệt tiền vào qua SePay</span></label><label style={{ ...METRIC_STYLE, display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontWeight: 700, fontSize: 13 }}><input type="checkbox" checked={adminData.settings.courseSalesEnabled !== false} onChange={(e) => setAdminData((prev) => prev ? { ...prev, settings: { ...prev.settings, courseSalesEnabled: e.target.checked } } : prev)} /><span>Mở nhận đơn mua khóa học mới</span>
            </label>

            <div style={METRIC_STYLE}>
              <label style={{ display: "block", fontSize: 12, color: "var(--dim)", marginBottom: 4 }}>
                Lượt Free tặng tài khoản mới
              </label>
              <input
                type="number"
                min={0}
                max={200}
                value={adminData.settings.freeCreditsOnSignup}
                onChange={(e) =>
                  setAdminData((prev) =>
                    prev ? { ...prev, settings: { ...prev.settings, freeCreditsOnSignup: Number(e.target.value) || 0 } } : prev,
                  )
                }
                style={{ ...INPUT_STYLE, fontWeight: 700 }}
              />
            </div>

            <div style={METRIC_STYLE}>
              <label style={{ display: "block", fontSize: 12, color: "var(--dim)", marginBottom: 4 }}>
                Số mã đề tối đa / lần (Gói Free)
              </label>
              <input
                type="number"
                min={1}
                max={50}
                value={adminData.settings.freeMaxVersions}
                onChange={(e) =>
                  setAdminData((prev) =>
                    prev ? { ...prev, settings: { ...prev.settings, freeMaxVersions: Number(e.target.value) || 4 } } : prev,
                  )
                }
                style={{ ...INPUT_STYLE, fontWeight: 700 }}
              />
            </div><div style={METRIC_STYLE}><label style={{ display: "block", fontSize: 12, color: "var(--dim)", marginBottom: 4 }}>Số mã đề tối đa / lần (Gói Đã nạp)</label><input type="number" min={1} max={50} value={adminData.settings.paidMaxVersions} onChange={(e) => setAdminData((prev) => prev ? { ...prev, settings: { ...prev.settings, paidMaxVersions: Number(e.target.value) || 50 } } : prev)} style={{ ...INPUT_STYLE, fontWeight: 700 }} /></div>

            <div style={METRIC_STYLE}>
              <label style={{ display: "block", fontSize: 12, color: "var(--dim)", marginBottom: 4 }}>
                Trần nick nhận Free / IP (30 ngày)
              </label>
              <input
                type="number"
                min={1}
                max={50}
                value={adminData.settings.maxFreeAccountsPerIp30d}
                onChange={(e) =>
                  setAdminData((prev) =>
                    prev
                      ? { ...prev, settings: { ...prev.settings, maxFreeAccountsPerIp30d: Number(e.target.value) || 2 } }
                      : prev,
                  )
                }
                style={{ ...INPUT_STYLE, fontWeight: 700 }}
              />
            </div>
          </div>

          {/* Chỉnh giá các gói nạp */}
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>Các gói nạp VietQR hiển thị cho giáo viên:</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: 8 }}>
              {adminData.settings.packages.map((pkg, idx) => (
                <div key={pkg.id} style={{ ...METRIC_STYLE, display: "grid", gap: 6 }}>
                  <input
                    type="text"
                    value={pkg.label}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAdminData((prev) => {
                        if (!prev) return prev;
                        const nextPkgs = prev.settings.packages.map((p, i) => (i === idx ? { ...p, label: val } : p));
                        return { ...prev, settings: { ...prev.settings, packages: nextPkgs } };
                      });
                    }}
                    style={{ ...INPUT_STYLE, fontSize: 12.5, fontWeight: 700 }}
                  />
                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      type="number"
                      min={1}
                      value={pkg.credits}
                      title="Số lượt"
                      onChange={(e) => {
                        const val = Number(e.target.value) || 1;
                        setAdminData((prev) => {
                          if (!prev) return prev;
                          const nextPkgs = prev.settings.packages.map((p, i) => (i === idx ? { ...p, credits: val } : p));
                          return { ...prev, settings: { ...prev.settings, packages: nextPkgs } };
                        });
                      }}
                      style={{ ...INPUT_STYLE, fontSize: 12.5 }}
                    />
                    <input
                      type="number"
                      min={2000}
                      step={1000}
                      value={pkg.amountVnd}
                      title="Giá VND"
                      onChange={(e) => {
                        const val = Number(e.target.value) || 10_000;
                        setAdminData((prev) => {
                          if (!prev) return prev;
                          const nextPkgs = prev.settings.packages.map((p, i) => (i === idx ? { ...p, amountVnd: val } : p));
                          return { ...prev, settings: { ...prev.settings, packages: nextPkgs } };
                        });
                      }}
                      style={{ ...INPUT_STYLE, fontSize: 12.5 }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Cấu hình cổng thanh toán SePay Payment Gateway (sepay-pg-node) */}
          <div style={{ marginBottom: 14, paddingTop: 10, borderTop: "1px solid var(--border)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
              <div style={{ fontSize: 13, fontWeight: 700 }}>
                💳 Cổng thanh toán SePay Payment Gateway (sepay-pg-node):
              </div>
              <div style={{ fontSize: 12, color: "var(--dim)" }}>
                URL IPN dán vào my.sepay.vn:{" "}
                <code style={{ padding: "2px 6px", borderRadius: 5, background: "var(--surface-2)", fontWeight: 700 }}>
                  {typeof window !== "undefined" ? `${window.location.origin}${adminData.sepayPg?.ipnPath ?? "/api/sepay/ipn"}` : "/api/sepay/ipn"}
                </code>
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }}>
              <div style={METRIC_STYLE}>
                <label style={{ display: "block", fontSize: 12, color: "var(--dim)", marginBottom: 4 }}>
                  Môi trường SePay PG
                </label>
                <select
                  value={sepayPgEnvDraft}
                  onChange={() => setSepayPgEnvDraft("production")}
                  style={{ ...INPUT_STYLE, fontWeight: 700 }}
                >
                  <option value="production">Production (Chạy thật)</option>
                </select>
              </div>
              <div style={METRIC_STYLE}>
                <label style={{ display: "block", fontSize: 12, color: "var(--dim)", marginBottom: 4 }}>
                  Merchant ID (SP-LIVE-... / SP-TEST-...)
                </label>
                <input
                  type="text"
                  value={sepayPgMerchantDraft}
                  onChange={(e) => setSepayPgMerchantDraft(e.target.value)}
                  placeholder="Nhập Merchant ID từ my.sepay.vn"
                  style={{ ...INPUT_STYLE, fontFamily: "monospace", fontSize: 12.5 }}
                />
              </div>
              <div style={METRIC_STYLE}>
                <label style={{ display: "block", fontSize: 12, color: "var(--dim)", marginBottom: 4 }}>
                  Secret Key {adminData.sepayPg?.hasSecretKey ? `(đang lưu: ${adminData.sepayPg.secretKeyMasked})` : "(chưa lưu)"}
                </label>
                <input
                  type="password"
                  value={sepayPgSecretDraft}
                  onChange={(e) => setSepayPgSecretDraft(e.target.value)}
                  placeholder={
                    adminData.sepayPg?.hasSecretKey
                      ? `${adminData.sepayPg.secretKeyMasked} — để trống nếu giữ nguyên`
                      : "Nhập Secret Key từ my.sepay.vn"
                  }
                  style={{ ...INPUT_STYLE, fontFamily: "monospace", fontSize: 12.5 }}
                />
              </div>
            </div>
          </div>

          {/* Cộng / tặng lượt trực tiếp cho Giáo viên */}
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", paddingTop: 10, borderTop: "1px solid var(--border)" }}>
            <span style={{ fontSize: 13, fontWeight: 700 }}>Cộng / Trừ lượt cho GV:</span>
            <input
              type="email"
              list="shuffle-teachers-datalist"
              placeholder="Nhập hoặc chọn email giáo viên..."
              value={grantEmail}
              onChange={(e) => setGrantEmail(e.target.value)}
              style={{ ...INPUT_STYLE, width: 260 }}
            />
            <datalist id="shuffle-teachers-datalist">
              {adminData.teachers.map((t) => (
                <option key={t.id} value={t.email}>
                  {t.name} (Hiện có: {t.credits} lượt)
                </option>
              ))}
            </datalist>
            <input
              type="number"
              value={grantDelta}
              onChange={(e) => setGrantDelta(Number(e.target.value) || 0)}
              style={{ ...INPUT_STYLE, width: 90, fontWeight: 700 }}
            />
            <button type="button" className="secondary" onClick={() => void handleAdminGrantCredits()}>
              Cập nhật ví lượt
            </button>
          </div>

          {adminData.orders.length > 0 ? (
            <div style={{ marginTop: 12, maxHeight: 190, overflowY: "auto", borderTop: "1px solid var(--border)", paddingTop: 10 }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>Đơn nạp lượt gần đây:</div>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                <thead>
                  <tr style={{ background: "var(--surface-2)", textAlign: "left" }}>
                    <th style={{ padding: "5px 8px", border: "1px solid var(--border)" }}>Mã đơn</th>
                    <th style={{ padding: "5px 8px", border: "1px solid var(--border)" }}>Giáo viên</th>
                    <th style={{ padding: "5px 8px", border: "1px solid var(--border)" }}>Gói</th>
                    <th style={{ padding: "5px 8px", border: "1px solid var(--border)" }}>Trạng thái</th>
                    <th style={{ padding: "5px 8px", border: "1px solid var(--border)" }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {adminData.orders.slice(0, 12).map((ord) => (
                    <tr key={ord.id}>
                      <td style={{ padding: "5px 8px", border: "1px solid var(--border)", fontFamily: "monospace" }}>{ord.orderCode}</td>
                      <td style={{ padding: "5px 8px", border: "1px solid var(--border)" }}>{ord.teacherEmail}</td>
                      <td style={{ padding: "5px 8px", border: "1px solid var(--border)" }}>
                        +{ord.credits} lượt ({formatVnd(ord.amountVnd)})
                      </td>
                      <td style={{ padding: "5px 8px", border: "1px solid var(--border)", fontWeight: 700 }}>
                        {ord.status === "paid" ? `✓ Đã thu (${ord.paidVia ?? "sepay"})` : "Chờ chuyển khoản"}
                      </td>
                      <td style={{ padding: "5px 8px", border: "1px solid var(--border)" }}>
                        {ord.status !== "paid" ? (
                          <button
                            type="button"
                            className="secondary"
                            style={{ padding: "3px 8px", fontSize: 11.5 }}
                            onClick={() => void handleAdminMarkPaid(ord.orderCode)}
                          >
                            Xác nhận đã thu
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
        ) : null
      ) : null}

      {/* CHỌN ĐỊNH DẠNG ĐỀ NGUỒN: WORD (.DOC, .DOCX) HOẶC LATEX (.TEX) */}
      <nav className="bank-tabs" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", marginBottom: 14 }}>
        <button type="button" className={sourceMode === "docx" ? "active" : ""} onClick={() => switchSourceMode("docx")}>
          📄 Đề Word (.doc, .docx)
        </button>
        <button type="button" className={sourceMode === "tex" ? "active" : ""} onClick={() => switchSourceMode("tex")}>
          ∑ Đề LaTeX (.tex)
        </button>
      </nav>

      {/* HỘP CHUYỂN ĐỔI NHANH WORD EQUATION / TEX -> MATHTYPE EQUATION.DSMT4 — W8-7: ẩn khi ở tab Đề LaTeX (.tex) */}
      {sourceMode === "docx" ? (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setMtDragging(true);
        }}
        onDragLeave={() => setMtDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setMtDragging(false);
          const f = e.dataTransfer.files?.[0] ?? null;
          if (!f) return;
          if (!isWordFileName(f.name)) {
            toast.error("Định dạng chưa khớp", "Vui lòng chọn hoặc kéo thả tệp Word (.doc, .docx).");
            return;
          }
          void handleConvertBlobToMathtype(f, f.name);
        }}
        style={{
          ...CARD_STYLE,
          border: mtDragging ? "2px dashed var(--accent)" : CARD_STYLE.border,
          background: mtDragging ? "var(--surface-2)" : CARD_STYLE.background,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>Chuẩn hoá công thức sang Word MathType (.doc, .docx)</h2>
          <span
            style={{
              fontSize: 12,
              padding: "3px 10px",
              borderRadius: 999,
              border: "1px solid var(--border)",
              background: "var(--surface-2)",
              color: mtStatus?.ok ? "var(--success)" : "var(--dim)",
            }}
          >
            {mtStatus?.ok
              ? `MathType ${mtStatus.engine ?? "Equation.DSMT4"}${mtStatus.libreofficeAvailable ? " · LibreOffice sẵn sàng" : ""}`
              : "Bộ chuyển Equation.DSMT4"}
          </span>
        </div>
        <p style={{ margin: "0 0 10px", fontSize: 13, color: "var(--dim)" }}>
          Chọn hoặc kéo thả tệp <b>Word (.doc, .docx)</b> vào khung này để chuyển toàn bộ công thức <b>Word Equation (OMML)</b> và mã <b>TeX ($...$, \[...\])</b> sang đối tượng <b>MathType thật (Equation.DSMT4)</b> hiển thị sắc nét trên Word &amp; LibreOffice, nhấp đúp sửa ngay không cần Toggle TeX.
        </p>
        <input
          ref={mtFileInputRef}
          type="file"
          accept={WORD_INPUT_ACCEPT}
          style={{ display: "none" }}
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            e.target.value = "";
            if (!f) return;
            if (!isWordFileName(f.name)) {
              toast.error("Định dạng chưa khớp", "Vui lòng chọn tệp Word (.doc, .docx).");
              return;
            }
            void handleConvertBlobToMathtype(f, f.name);
          }}
        />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <button type="button" className="primary" disabled={mtConverting} onClick={() => mtFileInputRef.current?.click()}>
            {mtConverting ? "Đang chuyển sang MathType…" : "Chọn tệp Word (.doc, .docx) để chuyển sang MathType"}
          </button>
          {docxFile ? (
            <button type="button" className="secondary" disabled={mtConverting} onClick={() => void handleConvertBlobToMathtype(docxFile, docxFile.name)}>
              Chuyển tệp đang nạp ({docxFile.name}) sang MathType
            </button>
          ) : null}
          {mtLastStats ? (
            <span style={{ fontSize: 12, color: "var(--dim)" }}>
              Lần gần nhất: <b>{mtLastStats.totalMathtypeCount}</b> công thức MathType ({mtLastStats.convertedOmmlCount} Equation, {mtLastStats.convertedTexCount} TeX).
            </span>
          ) : null}
        </div>
      </div>
      ) : null}

      {/* BƯỚC 1: TẢI ĐỀ & TIỀN XỬ LÝ */}
      <div style={CARD_STYLE}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 17 }}>
              Bước 1 · {sourceMode === "docx" ? "Tải đề Word (.doc, .docx) & Tiền xử lý" : "Tải hoặc dán đề LaTeX (.tex) & Xem trước xác nhận đáp án"}
            </h2>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--dim)" }}>
              {sourceMode === "docx"
                ? "Hỗ trợ cả Word (.doc, .docx) — tự động đọc PHẦN I / II / III, đếm công thức & hình vẽ, kiểm tra gạch chân đáp án (Miễn phí 100%)."
                : "Không cần theo mẫu cứng — tự nhận cả gói ex_test (\\begin{ex}, \\True, \\choiceTF, \\shortans, \\immini) lẫn LaTeX tự do (Câu 1., tasks, enumerate, Đáp số:)."}
            </p>
          </div>

          {sourceMode === "docx" && docxFile ? (
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="secondary" onClick={() => docxInputRef.current?.click()} disabled={analyzing || shuffling}>
                Chọn file Word (.doc, .docx) khác
              </button>
              <button type="button" className="secondary" onClick={() => void handleSelectDocx(docxFile)} disabled={analyzing || shuffling}>
                Phân tích lại
              </button>
            </div>
          ) : null}

          {sourceMode === "tex" ? (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="secondary"
                style={{ fontSize: 12.5, padding: "6px 11px" }}
                disabled={analyzing || shuffling}
                onClick={() => {
                  lastAnalyzedTexRef.current = SAMPLE_TEX_DEMO;
                  setTexSource(SAMPLE_TEX_DEMO);
                  setTexFileName("de-mau-ex-test.tex");
                  void runAnalyzeTex(SAMPLE_TEX_DEMO, "de-mau-ex-test.tex", false);
                }}
              >
                ⚡ Nạp mẫu thử
              </button>
              <button
                type="button"
                className="secondary"
                style={{ fontSize: 12.5, padding: "6px 11px" }}
                onClick={() => setTexEditorOpen((v) => !v)}
              >
                {texEditorOpen ? "▲ Ẩn ô mã nguồn LaTeX" : "📝 Xem / dán mã nguồn LaTeX trực tiếp"}
              </button>
            </div>
          ) : null}
        </div>

        <input
          ref={docxInputRef}
          type="file"
          accept={WORD_INPUT_ACCEPT}
          style={{ display: "none" }}
          onChange={(e) => {
            void handleSelectDocx(e.target.files?.[0] ?? null);
            e.target.value = "";
          }}
        />
        <input
          ref={texInputRef}
          type="file"
          accept={TEX_INPUT_ACCEPT}
          style={{ display: "none" }}
          onChange={(e) => {
            void handleSelectTexFile(e.target.files?.[0] ?? null);
            e.target.value = "";
          }}
        />

        {sourceMode === "docx" ? (
          !docxFile ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                void handleSelectDocx(e.dataTransfer.files?.[0] ?? null);
              }}
              onClick={() => docxInputRef.current?.click()}
              style={{
                border: `2px dashed ${dragging ? "var(--accent)" : "var(--border)"}`,
                borderRadius: 12,
                padding: "28px 20px",
                textAlign: "center",
                background: dragging ? "var(--surface-2)" : "var(--bg)",
                cursor: "pointer",
              }}
            >
              <div style={{ fontSize: 26, marginBottom: 6 }}>📄</div>
              <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>
                Kéo thả file đề gốc Word (.doc, .docx) vào đây hoặc bấm để chọn tệp
              </div>
              <div style={{ fontSize: 13, color: "var(--dim)", maxWidth: 620, margin: "0 auto" }}>
                Hỗ trợ chuẩn cấu trúc mới: <b>PHẦN I</b> (A–D, gạch chân/tô đỏ đáp án), <b>PHẦN II</b> (Đúng/Sai a–d, gạch chân/tô đỏ ý Đúng), <b>PHẦN III</b> (<code>Đáp số: ...</code>) và <b>Tự luận</b>.
              </div>
            </div>
          ) : (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                padding: "12px 14px",
                borderRadius: 10,
                background: "var(--surface-2)",
                border: "1px solid var(--border)",
                flexWrap: "wrap",
              }}
            >
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>📄 {docxFile.name}</div>
                <div style={{ fontSize: 12, color: "var(--dim)", marginTop: 2 }}>
                  Dung lượng: {formatBytes(docxFile.size)}
                  {analyzing ? " · Đang tiền xử lý..." : ""}
                </div>
              </div>
            </div>
          )
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0, maxWidth: "100%" }}>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setTexDragging(true);
              }}
              onDragLeave={() => setTexDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setTexDragging(false);
                void handleSelectTexFile(e.dataTransfer.files?.[0] ?? null);
              }}
              onClick={() => texInputRef.current?.click()}
              style={{
                border: `2px dashed ${texDragging ? "var(--accent)" : "var(--border)"}`,
                borderRadius: 12,
                padding: texSource.trim() ? "14px 16px" : "26px 20px",
                textAlign: "center",
                background: texDragging ? "var(--surface-2)" : "var(--bg)",
                cursor: "pointer",
                transition: "border-color 150ms, background 150ms",
              }}
            >
              {texSource.trim() ? (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", textAlign: "left" }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>∑ {texFileName}</div>
                    <div style={{ fontSize: 12, color: "var(--dim)", marginTop: 2 }}>
                      Dung lượng: {formatBytes(texSource.length)}
                      {analyzing ? " · Đang tự động phân tích..." : " · Kéo thả tệp .tex mới vào đây hoặc bấm để đổi tệp"}
                    </div>
                  </div>
                  <span style={{ fontSize: 12, fontWeight: 700, color: "var(--accent)" }}>Chọn tệp .tex khác</span>
                </div>
              ) : (
                <>
                  <div style={{ fontSize: 26, marginBottom: 6 }}>∑</div>
                  <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>
                    Kéo thả tệp đề LaTeX (.tex) vào đây hoặc bấm để chọn tệp
                  </div>
                  <div style={{ fontSize: 13, color: "var(--dim)", maxWidth: 620, margin: "0 auto" }}>
                    Tự động phân tích ngay khi nạp tệp — hỗ trợ gói <code>ex_test</code> (<code>\begin&#123;ex&#125;</code>, <code>\True</code>, <code>\choiceTF</code>, <code>\shortans</code>, hình TikZ) và LaTeX tự do.
                  </div>
                </>
              )}
            </div>

            {texEditorOpen ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0, maxWidth: "100%" }}>
                <textarea
                  rows={8}
                  value={texSource}
                  onChange={(e) => setTexSource(e.target.value)}
                  placeholder="Dán trực tiếp mã nguồn đề LaTeX (.tex) vào đây — hệ thống tự động phân tích ngay sau khi dán..."
                  style={{
                    ...INPUT_STYLE,
                    fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
                    fontSize: 12.5,
                    resize: "vertical",
                  }}
                />
                <div style={{ fontSize: 12, color: "var(--dim)" }}>
                  {analyzing ? "⏳ Đang tự động cập nhật xem trước..." : "Mẹo: chỉnh sửa hoặc dán mã trực tiếp, hệ thống tự động đọc lại cấu trúc sau 0,35 giây."}
                </div>
              </div>
            ) : null}
          </div>
        )}

        {analyzeError ? (
          <div
            style={{
              marginTop: 12,
              padding: "12px 14px",
              borderRadius: 10,
              background: "rgba(183, 67, 54, 0.1)",
              border: "1px solid var(--danger, #b74336)",
              color: "var(--danger, #b74336)",
              fontSize: 13,
            }}
          >
            <b>Không tiền xử lý được đề:</b> {sanitizeUiMessage(analyzeError)}
            {sourceMode === "tex" && texSource.trim() ? (
              <div style={{ marginTop: 10 }}>
                <button
                  type="button"
                  className="primary"
                  disabled={aiPreprocessing || analyzing}
                  onClick={() => void runAiPreprocessTex("full_normalize")}
                  style={{ fontWeight: 700 }}
                >
                  {aiPreprocessing ? "AI đang chuẩn hóa..." : "✨ Chuẩn hóa cấu trúc & Đề xuất đáp án"}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* KẾT QUẢ TIỀN XỬ LÝ & XÁC NHẬN ĐÁP ÁN */}
        {analysis ? (
          <div style={{ marginTop: 16, minWidth: 0, maxWidth: "100%" }}>
            {sourceMode === "tex" ? (() => {
              const hasStructuralIssue =
                (analysis.warnings ?? []).some(
                  (w) =>
                    w.includes("ngữ liệu dùng chung") ||
                    w.includes("gộp nhiều câu") ||
                    w.includes("chưa đủ 4 phương án") ||
                    w.includes("không đủ 4 phương án") ||
                    w.includes("không đủ 4 mệnh đề"),
                ) || analysis.total_questions === 0;
              const needsGuidanceBar = hasStructuralIssue || missingAnswerCount > 0;
              if (!needsGuidanceBar && originalTexBeforeAi === null) return null;

              const issueSummary = hasStructuralIssue && missingAnswerCount > 0
                ? `Đã nhận diện ${analysis.total_questions} câu — đề có cấu trúc lệch mẫu/ngữ liệu ngoài câu và còn thiếu ${missingAnswerCount} đáp án.`
                : hasStructuralIssue
                  ? `Đã nhận diện ${analysis.total_questions} câu — phát hiện ngữ liệu dùng chung ngoài câu hoặc cấu trúc lệch mẫu.`
                  : `Đã nhận diện ${analysis.total_questions} câu — còn thiếu đáp án ở ${missingAnswerCount} câu.`;

              return (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                    padding: "12px 14px",
                    borderRadius: 10,
                    background: needsGuidanceBar ? "rgba(217, 119, 6, 0.08)" : "var(--surface-2)",
                    border: needsGuidanceBar ? "1.5px solid rgba(217, 119, 6, 0.45)" : "1px solid var(--border)",
                    marginBottom: 14,
                    minWidth: 0,
                    maxWidth: "100%",
                    boxSizing: "border-box",
                  }}
                >
                  {needsGuidanceBar ? (
                    <div style={{ fontSize: 13, fontWeight: 600, color: "#92400e", overflowWrap: "anywhere" }}>
                      ⚠️ {issueSummary} Bạn có thể sửa tay theo quy ước chuẩn hoặc để AI hỗ trợ 1 chạm:
                    </div>
                  ) : (
                    <div style={{ fontSize: 13, fontWeight: 600, color: "var(--success, #1f8a70)" }}>
                      ✓ Đã chuẩn hóa xong {analysis.total_questions} câu và đầy đủ đáp án — hãy rà soát lại bên dưới trước khi trộn.
                    </div>
                  )}

                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    {needsGuidanceBar ? (
                      <>
                        <button
                          type="button"
                          className="primary"
                          disabled={aiPreprocessing || analyzing}
                          onClick={() => void runAiPreprocessTex(hasStructuralIssue ? "full_normalize" : "auto")}
                          style={{ fontWeight: 700 }}
                        >
                          {aiPreprocessing ? "Đang xử lý bằng AI..." : "✨ Chuẩn hóa cấu trúc & Đề xuất đáp án"}
                        </button>
                        <button
                          type="button"
                          className="secondary"
                          style={{ fontSize: 12, padding: "5px 10px" }}
                          onClick={() => setTexGuideOpen((v) => !v)}
                        >
                          {texGuideOpen ? "Ẩn quy ước chuẩn ▲" : "📖 Xem 3 quy ước sửa tay ▼"}
                        </button>
                      </>
                    ) : null}
                    {originalTexBeforeAi !== null ? (
                      <button
                        type="button"
                        className="secondary"
                        style={{ fontSize: 12.5 }}
                        disabled={aiPreprocessing || analyzing}
                        onClick={() => {
                          const orig = originalTexBeforeAi;
                          lastAnalyzedTexRef.current = orig;
                          setTexSource(orig);
                          setOriginalTexBeforeAi(null);
                          void runAnalyzeTex(orig, texFileName, false);
                        }}
                      >
                        ↩ Hoàn tác mã .tex gốc
                      </button>
                    ) : null}
                    {typeof analysis.ai_remaining_quota === "number" ? (
                      <span style={{ fontSize: 12, color: "var(--dim)" }}>
                        Còn {analysis.ai_remaining_quota} lượt AI hôm nay
                      </span>
                    ) : null}
                  </div>

                  {needsGuidanceBar && texGuideOpen ? (
                    <div
                      style={{
                        fontSize: 12.5,
                        lineHeight: 1.55,
                        padding: "8px 10px",
                        borderRadius: 8,
                        background: "var(--surface)",
                        border: "1px solid var(--border)",
                        color: "var(--text)",
                      }}
                    >
                      <div>1. Mỗi câu bọc trong <code>\begin&#123;ex&#125; ... \end&#123;ex&#125;</code> (hoặc mở đầu rõ <code>Câu 1.</code>), không để giả thiết chung/hình vẽ nằm ngoài câu hỏi.</div>
                      <div>2. Đánh dấu đáp án đúng bằng <code>\True</code> trước phương án (trắc nghiệm <code>\choice</code>, Đúng/Sai <code>\choiceTF</code>) hoặc <code>\shortans&#123;...&#125;</code> cho trả lời ngắn.</div>
                      <div>3. Bấm <b>"📝 Xem / dán mã nguồn LaTeX trực tiếp"</b> ở trên để chỉnh tay — hệ thống tự cập nhật xem trước ngay.</div>
                    </div>
                  ) : null}
                </div>
              );
            })() : null}

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, marginBottom: 14 }}>
              <div style={METRIC_STYLE}>
                <div style={{ fontSize: 12, color: "var(--dim)" }}>Tổng câu hỏi nhận diện</div>
                <div style={{ fontSize: 20, fontWeight: 800, marginTop: 2 }}>{analysis.total_questions} câu</div>
                <div style={{ fontSize: 12, color: "var(--dim)", marginTop: 2 }}>
                  {analysis.parts.map((p) => `P.${p.part}: ${p.count}`).join(" · ")}
                </div>
              </div>
              <div style={METRIC_STYLE}>
                <div style={{ fontSize: 12, color: "var(--dim)" }}>Công thức & Hình vẽ</div>
                <div style={{ fontSize: 20, fontWeight: 800, marginTop: 2 }}>{analysis.total_formulas ?? 0} công thức</div>
                <div style={{ fontSize: 12, color: "var(--dim)", marginTop: 2 }}>{analysis.total_images ?? 0} hình vẽ / TikZ</div>
              </div>
              <div style={METRIC_STYLE}>
                <div style={{ fontSize: 12, color: "var(--dim)" }}>Mã đề gốc phát hiện</div>
                <div style={{ fontSize: 20, fontWeight: 800, marginTop: 2 }}>{analysis.detected_exam_code || "Chưa gắn"}</div>
                <div style={{ fontSize: 12, color: "var(--dim)", marginTop: 2 }}>Tự đồng bộ sang mã đề mới</div>
              </div>
              <div style={METRIC_STYLE}>
                <div style={{ fontSize: 12, color: "var(--dim)" }}>Khóa đáp án gốc</div>
                <div style={{ fontSize: 20, fontWeight: 800, marginTop: 2, color: missingAnswerCount === 0 ? "var(--success, #1f8a70)" : "#b45309" }}>
                  {missingAnswerCount === 0 ? "Đầy đủ 100%" : `Thiếu ${missingAnswerCount} câu`}
                </div>
                <div style={{ fontSize: 12, color: "var(--dim)", marginTop: 2 }}>Bấm chỉnh trực tiếp bên dưới</div>
              </div>
            </div>

            {sourceMode === "docx" && analysis.warnings && analysis.warnings.length > 0 ? (
              <div
                style={{
                  padding: "10px 14px",
                  borderRadius: 10,
                  background: "rgba(217, 119, 6, 0.1)",
                  border: "1px solid rgba(217, 119, 6, 0.4)",
                  fontSize: 13,
                  marginBottom: 14,
                }}
              >
                <div style={{ fontWeight: 700, marginBottom: 4 }}>Lưu ý tiền xử lý:</div>
                <ul style={{ margin: 0, paddingLeft: 18 }}>
                  {analysis.warnings.map((w, idx) => (
                    <li key={idx}>{sanitizeUiMessage(w)}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div
              style={{
                border: "1px solid var(--border)",
                borderRadius: 12,
                padding: "14px 16px",
                background: "var(--bg)",
                width: "100%",
                maxWidth: "100%",
                minWidth: 0,
                boxSizing: "border-box",
                overflowX: "hidden",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>
                    Kiểm tra đề & Khóa đáp án từng câu {answersModified ? "(đã chỉnh sửa thủ công)" : "(tự nhận diện)"}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--dim)" }}>
                    Rà soát từng câu bên dưới; nếu câu nào thiếu hoặc cần đổi đáp án, hãy bấm chọn trực tiếp trước khi trộn.
                  </div>
                </div>
                {answersModified ? (
                  <button
                    type="button"
                    className="secondary"
                    style={{ fontSize: 12, padding: "5px 10px" }}
                    onClick={() => initFromAnalysis(analysis, sourceMode === "tex")}
                  >
                    Khôi phục đáp án gốc
                  </button>
                ) : null}
              </div>

              {analysis.parts.map((part) => {
                const partAns = editedAnswers[part.part] ?? [];
                const isExpanded = Boolean(expandedParts[part.part]);
                return (
                  <div key={part.part} style={{ borderTop: "1px solid var(--border)", paddingTop: 12, marginTop: 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                      <div style={{ fontWeight: 700, fontSize: 13 }}>
                        PHẦN {part.part} · {partKindLabel(part.kind)} ({part.count} câu)
                      </div>
                      <button
                        type="button"
                        className="text-button"
                        style={{ fontSize: 12, padding: 0 }}
                        onClick={() => setExpandedParts((prev) => ({ ...prev, [part.part]: !isExpanded }))}
                      >
                        {isExpanded ? "Thu gọn xem trước câu hỏi ▲" : "Mở xem trước nội dung từng câu ▼"}
                      </button>
                    </div>

                    {part.kind === "mcq" ? (
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(185px, 1fr))", gap: 8 }}>
                        {part.questions.map((q, qi) => {
                          const val = (partAns[qi] ?? "").toUpperCase();
                          const inAiSolvedKeys = Boolean(analysis.ai_solved_keys?.[part.part]?.includes(q.index));
                          const isAi = (q.answer_source === "ai_suggested" || inAiSolvedKeys) && !manualReviewedKeys[`${part.part}:${qi + 1}`];
                          return (
                            <div
                              key={q.index}
                              title={q.ai_hint ? `AI gợi ý: ${q.ai_hint}` : undefined}
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 5,
                                padding: "6px 8px",
                                borderRadius: 8,
                                background: isAi ? "rgba(217, 119, 6, 0.08)" : "var(--surface)",
                                border: isAi ? "1.5px solid #d97706" : `1px solid ${!val ? "var(--danger, #b74336)" : "var(--border)"}`,
                              }}
                            >
                              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                                <span style={{ fontSize: 12, fontWeight: 700 }}>Câu {q.index}</span>
                                <div style={{ display: "flex", gap: 3 }}>
                                  {MCQ_LETTERS.map((letter) => {
                                    const active = val === letter;
                                    return (
                                      <button
                                        key={letter}
                                        type="button"
                                        onClick={() => updateSingleAnswer(part.part, qi, active ? "" : letter)}
                                        style={{
                                          width: 24,
                                          height: 24,
                                          borderRadius: 6,
                                          border: `1px solid ${active ? "var(--accent)" : "var(--border)"}`,
                                          background: active ? "var(--accent)" : "var(--surface-2)",
                                          color: active ? "var(--accent-ink, #fff)" : "var(--text)",
                                          fontWeight: 700,
                                          fontSize: 12,
                                          cursor: "pointer",
                                          padding: 0,
                                        }}
                                      >
                                        {letter}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                              {isAi ? (
                                <span
                                  style={{
                                    alignSelf: "flex-start",
                                    fontSize: 11,
                                    fontWeight: 700,
                                    color: "#b45309",
                                    background: "rgba(217, 119, 6, 0.16)",
                                    border: "1px solid #d97706",
                                    borderRadius: 999,
                                    padding: "1px 7px",
                                  }}
                                >
                                  🤖 AI gợi ý — hãy kiểm tra
                                </span>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    ) : part.kind === "truefalse" ? (
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 8 }}>
                        {part.questions.map((q, qi) => {
                          const chars = normalizeTruthChars(partAns[qi] ?? "");
                          const missing = chars.some((c) => !c);
                          const inAiSolvedKeys = Boolean(analysis.ai_solved_keys?.[part.part]?.includes(q.index));
                          const isAi = (q.answer_source === "ai_suggested" || inAiSolvedKeys) && !manualReviewedKeys[`${part.part}:${qi + 1}`];
                          return (
                            <div
                              key={q.index}
                              title={q.ai_hint ? `AI gợi ý: ${q.ai_hint}` : undefined}
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 5,
                                padding: "7px 10px",
                                borderRadius: 8,
                                background: isAi ? "rgba(217, 119, 6, 0.08)" : "var(--surface)",
                                border: isAi ? "1.5px solid #d97706" : `1px solid ${missing ? "var(--danger, #b74336)" : "var(--border)"}`,
                              }}
                            >
                              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                                <span style={{ fontSize: 12, fontWeight: 700 }}>Câu {q.index}</span>
                                <div style={{ display: "flex", gap: 4 }}>
                                  {SUB_LABELS.map((lbl, si) => {
                                    const ch = chars[si] ?? "";
                                    const isTrue = ch === "Đ";
                                    return (
                                      <button
                                        key={lbl}
                                        type="button"
                                        onClick={() => toggleTrueFalseChar(part.part, qi, si)}
                                        style={{
                                          padding: "3px 7px",
                                          borderRadius: 6,
                                          border: "1px solid var(--border)",
                                          background: !ch ? "var(--surface-2)" : isTrue ? "rgba(31, 138, 112, 0.18)" : "rgba(183, 67, 54, 0.14)",
                                          color: !ch ? "var(--dim)" : isTrue ? "var(--success, #1f8a70)" : "var(--danger, #b74336)",
                                          fontWeight: 700,
                                          fontSize: 11,
                                          cursor: "pointer",
                                        }}
                                      >
                                        {lbl.slice(0, 1)}:{ch || "?"}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                              {isAi ? (
                                <span
                                  style={{
                                    alignSelf: "flex-start",
                                    fontSize: 11,
                                    fontWeight: 700,
                                    color: "#b45309",
                                    background: "rgba(217, 119, 6, 0.16)",
                                    border: "1px solid #d97706",
                                    borderRadius: 999,
                                    padding: "1px 7px",
                                  }}
                                >
                                  🤖 AI gợi ý — hãy kiểm tra
                                </span>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    ) : part.kind === "short" ? (
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(195px, 1fr))", gap: 8 }}>
                        {part.questions.map((q, qi) => {
                          const val = partAns[qi] ?? "";
                          const inAiSolvedKeys = Boolean(analysis.ai_solved_keys?.[part.part]?.includes(q.index));
                          const isAi = (q.answer_source === "ai_suggested" || inAiSolvedKeys) && !manualReviewedKeys[`${part.part}:${qi + 1}`];
                          return (
                            <label
                              key={q.index}
                              title={q.ai_hint ? `AI gợi ý: ${q.ai_hint}` : undefined}
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 5,
                                padding: "6px 10px",
                                borderRadius: 8,
                                background: isAi ? "rgba(217, 119, 6, 0.08)" : "var(--surface)",
                                border: isAi ? "1.5px solid #d97706" : `1px solid ${!val.trim() ? "var(--danger, #b74336)" : "var(--border)"}`,
                              }}
                            >
                              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                <span style={{ fontSize: 12, fontWeight: 700, whiteSpace: "nowrap" }}>Câu {q.index}:</span>
                                <input
                                  type="text"
                                  value={val}
                                  placeholder="Đáp số..."
                                  onChange={(e) => updateSingleAnswer(part.part, qi, e.target.value)}
                                  style={{ ...INPUT_STYLE, padding: "4px 6px", fontSize: 13, fontWeight: 700 }}
                                />
                              </div>
                              {isAi ? (
                                <span
                                  style={{
                                    alignSelf: "flex-start",
                                    fontSize: 11,
                                    fontWeight: 700,
                                    color: "#b45309",
                                    background: "rgba(217, 119, 6, 0.16)",
                                    border: "1px solid #d97706",
                                    borderRadius: 999,
                                    padding: "1px 7px",
                                  }}
                                >
                                  🤖 AI gợi ý — hãy kiểm tra
                                </span>
                              ) : null}
                            </label>
                          );
                        })}
                      </div>
                    ) : null}

                    {/* XEM TRƯỚC TRỰC TIẾP ĐỀ GỐC (RENDER CÔNG THỨC + TIKZ BẰNG MATHTEXT VỚI FILE .TEX) */}
                    {isExpanded ? (
                      <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 8, minWidth: 0, maxWidth: "100%" }}>
                        {part.questions.map((q, qi) => {
                          const currentAns = partAns[qi] ?? "";
                          return (
                            <div
                              key={q.index}
                              style={{
                                padding: "10px 12px",
                                borderRadius: 8,
                                background: "var(--surface)",
                                border: "1px solid var(--border)",
                                fontSize: 13.5,
                                minWidth: 0,
                                maxWidth: "100%",
                                boxSizing: "border-box",
                                overflowWrap: "anywhere",
                                wordBreak: "break-word",
                              }}
                            >
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 4 }}>
                                <b>
                                  Câu {q.index}
                                  {q.answer_source === "ai_suggested" || analysis.ai_solved_keys?.[part.part]?.includes(q.index) ? (
                                    <span
                                      style={{
                                        color: "#b45309",
                                        background: "rgba(217, 119, 6, 0.16)",
                                        border: "1px solid #d97706",
                                        borderRadius: 999,
                                        padding: "1px 8px",
                                        marginLeft: 8,
                                        fontSize: 11.5,
                                        fontWeight: 700,
                                      }}
                                    >
                                      🤖 AI gợi ý — hãy kiểm tra
                                    </span>
                                  ) : null}
                                </b>
                                {part.kind === "essay" ? (
                                  <span
                                    style={{
                                      fontSize: 12,
                                      fontWeight: 700,
                                      color: "var(--dim)",
                                      background: "var(--surface-2)",
                                      border: "1px solid var(--border)",
                                      borderRadius: 999,
                                      padding: "1px 9px",
                                    }}
                                  >
                                    Tự luận
                                  </span>
                                ) : (
                                  <span style={{ fontSize: 12, fontWeight: 700, color: currentAns ? "var(--success, #1f8a70)" : "var(--danger, #b74336)" }}>
                                    Đáp án: {currentAns || "Chưa chọn"}
                                  </span>
                                )}
                              </div>
                              {q.answer_source === "ai_suggested" && q.ai_hint ? (
                                <div
                                  style={{
                                    padding: "6px 10px",
                                    borderRadius: 8,
                                    background: "rgba(217, 119, 6, 0.1)",
                                    border: "1px solid rgba(217, 119, 6, 0.4)",
                                    fontSize: 12.5,
                                    marginBottom: 6,
                                    overflowWrap: "anywhere",
                                  }}
                                >
                                  🤖 Gợi ý phép tính AI: {sanitizeUiMessage(q.ai_hint)}
                                </div>
                              ) : null}
                              <div style={{ minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere" }}>
                                {sourceMode === "tex" ? (
                                  <MathText>{q.stem}</MathText>
                                ) : (
                                  <div style={{ whiteSpace: "pre-line" }}>{q.stem || "(Nội dung công thức / hình ảnh)"}</div>
                                )}
                              </div>
                              {q.options.length > 0 ? (
                                <div style={{ marginTop: 8, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(180px, 100%), 1fr))", gap: 6, fontSize: 13, minWidth: 0, maxWidth: "100%" }}>
                                  {q.options.map((opt, oi) => {
                                    const letter = MCQ_LETTERS[oi] ?? "?";
                                    const isCorrect = currentAns.toUpperCase() === letter;
                                    return (
                                      <div
                                        key={oi}
                                        style={{
                                          padding: "4px 8px",
                                          borderRadius: 6,
                                          background: isCorrect ? "rgba(31, 138, 112, 0.13)" : "var(--surface-2)",
                                          border: `1px solid ${isCorrect ? "var(--success, #1f8a70)" : "transparent"}`,
                                          minWidth: 0,
                                          maxWidth: "100%",
                                          overflowWrap: "anywhere",
                                          wordBreak: "break-word",
                                        }}
                                      >
                                        <b>{letter}.</b> {sourceMode === "tex" ? <MathText>{opt}</MathText> : opt}
                                      </div>
                                    );
                                  })}
                                </div>
                              ) : null}
                              {q.statements.length > 0 ? (
                                <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 4, fontSize: 13, minWidth: 0, maxWidth: "100%" }}>
                                  {q.statements.map((st, si) => {
                                    const truthCh = normalizeTruthChars(currentAns)[si] ?? "";
                                    return (
                                      <div
                                        key={si}
                                        style={{
                                          padding: "4px 8px",
                                          borderRadius: 6,
                                          background: "var(--surface-2)",
                                          minWidth: 0,
                                          maxWidth: "100%",
                                          overflowWrap: "anywhere",
                                          wordBreak: "break-word",
                                        }}
                                      >
                                        <b>{SUB_LABELS[si] ?? "-"}</b>{" "}
                                        {truthCh ? (
                                          <span
                                            style={{
                                              fontWeight: 800,
                                              marginRight: 6,
                                              color: truthCh === "Đ" ? "var(--success, #1f8a70)" : "var(--danger, #b74336)",
                                            }}
                                          >
                                            [{truthCh === "Đ" ? "Đúng" : "Sai"}]
                                          </span>
                                        ) : null}
                                        {sourceMode === "tex" ? <MathText>{st}</MathText> : st}
                                      </div>
                                    );
                                  })}
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                );
              })}

              {sourceMode === "tex" ? (
                <label
                  style={{
                    marginTop: 14,
                    padding: "10px 12px",
                    borderRadius: 8,
                    background: texConfirmed ? "rgba(31, 138, 112, 0.12)" : "var(--surface)",
                    border: `1px solid ${texConfirmed ? "var(--success, #1f8a70)" : "var(--accent)"}`,
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    cursor: "pointer",
                    fontWeight: 700,
                    fontSize: 13.5,
                  }}
                >
                  <input type="checkbox" checked={texConfirmed} onChange={(e) => setTexConfirmed(e.target.checked)} />
                  <span>
                    {aiUnreviewedCount > 0
                      ? `Tôi đã kiểm tra kỹ đề LaTeX (đặc biệt là ${aiUnreviewedCount} câu do 🤖 AI giải gợi ý viền cam) và xác nhận khóa đáp án chính xác`
                      : "Tôi đã xem trước đề LaTeX và xác nhận khóa đáp án từng câu ở trên là chính xác"}
                  </span>
                </label>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {/* BƯỚC 2: CẤU HÌNH & GỬI MÁY TRỘN */}
      {analysis ? (
        <div style={CARD_STYLE}>
          <h2 style={{ margin: "0 0 4px", fontSize: 17 }}>Bước 2 · Cấu hình trộn & Gửi máy trộn (Miễn phí xem trước)</h2>
          <p style={{ margin: "0 0 14px", fontSize: 13, color: "var(--dim)" }}>
            Tài khoản hiện cho phép tạo tối đa <b>{statusInfo.maxVersionsAllowed} mã đề / lần</b>. Bước bấm trộn và xem trước hoàn toàn không trừ lượt.
          </p>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14, marginBottom: 14 }}>
            <div>
              <label style={{ display: "block", fontSize: 13, fontWeight: 700, marginBottom: 6 }}>Số lượng mã đề</label>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                {[2, 4, 6, 8]
                  .filter((p) => p <= Math.max(4, statusInfo.maxVersionsAllowed))
                  .map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={numVersions === preset ? "primary" : "secondary"}
                      style={{ padding: "7px 11px", fontSize: 13 }}
                      onClick={() => setNumVersions(Math.min(preset, statusInfo.maxVersionsAllowed))}
                    >
                      {preset}
                    </button>
                  ))}
                <input
                  type="number"
                  min={1}
                  max={statusInfo.maxVersionsAllowed}
                  value={numVersions}
                  onChange={(e) =>
                    setNumVersions(Math.max(1, Math.min(statusInfo.maxVersionsAllowed, Number(e.target.value) || 1)))
                  }
                  style={{ ...INPUT_STYLE, width: 72, fontWeight: 700 }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: "block", fontSize: 13, fontWeight: 700, marginBottom: 6 }}>Mã đề bắt đầu</label>
              <input
                type="text"
                value={examCodePrefix}
                placeholder="Ví dụ: 101 hoặc A01"
                onChange={(e) => setExamCodePrefix(e.target.value)}
                style={{ ...INPUT_STYLE, fontWeight: 700 }}
              />
              <div style={{ fontSize: 11, color: "var(--dim)", marginTop: 4 }}>
                Mã sẽ tạo:{" "}
                <b>
                  {codePreviewList.slice(0, 5).join(", ")}
                  {codePreviewList.length > 5 ? ` … ${lastPreviewCode}` : ""}
                </b>
              </div>
            </div>

            <div>
              <label style={{ display: "block", fontSize: 13, fontWeight: 700, marginBottom: 6 }}>Tiêu đề đầu trang (tùy chọn)</label>
              <input
                type="text"
                value={customTitle}
                placeholder="Để trống nếu đề đã có khung Sở / Trường"
                onChange={(e) => setCustomTitle(e.target.value)}
                style={INPUT_STYLE}
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: 13, fontWeight: 700, marginBottom: 6 }}>Seed tái lập (tùy chọn)</label>
              <input
                type="text"
                inputMode="numeric"
                value={seedInput}
                placeholder="Để trống = sinh ngẫu nhiên"
                onChange={(e) => setSeedInput(e.target.value.replace(/[^\d]/g, ""))}
                style={INPUT_STYLE}
              />
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
              gap: 10,
              padding: "12px 14px",
              borderRadius: 10,
              background: "var(--surface-2)",
              border: "1px solid var(--border)",
              marginBottom: 14,
              fontSize: 13,
            }}
          >
            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
              <input type="checkbox" checked={shuffleQuestions} onChange={(e) => setShuffleQuestions(e.target.checked)} />
              <span>Trộn thứ tự câu hỏi trong từng phần</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
              <input type="checkbox" checked={shuffleOptions} onChange={(e) => setShuffleOptions(e.target.checked)} />
              <span>Trộn phương án A, B, C, D (Phần I)</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
              <input type="checkbox" checked={shuffleStatements} onChange={(e) => setShuffleStatements(e.target.checked)} />
              <span>Trộn mệnh đề Đúng / Sai a–d (Phần II)</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: shuffleStatements ? "pointer" : "not-allowed", opacity: shuffleStatements ? 1 : 0.55 }}>
              <input type="checkbox" checked={pairStatements} disabled={!shuffleStatements} onChange={(e) => setPairStatements(e.target.checked)} />
              <span>
                <b>Giữ cặp logic (a,b) và (c,d)</b> ở Phần II
              </span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
              <input type="checkbox" checked={stripMarks} onChange={(e) => setStripMarks(e.target.checked)} />
              <span>
                {sourceMode === "docx"
                  ? "Xóa dấu đáp án (gạch chân / tô đỏ / in đậm / Đáp số) trên đề in"
                  : "Xóa dấu đáp án (\\True / gạch chân / Đáp số) trên đề in"}
              </span>
            </label>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontWeight: 700 }}>Phần trộn:</span>
              {analysis.parts.map((p) => {
                const pNum = PART_NUM_BY_KEY[p.part] ?? p.part;
                if (p.kind === "essay") {
                  return (
                    <span
                      key={p.part}
                      title="Phần Tự luận luôn khóa cố định thứ tự gốc"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "3px 9px",
                        borderRadius: 999,
                        fontSize: 12,
                        fontWeight: 700,
                        background: "var(--surface-2)",
                        border: "1px solid var(--border)",
                        color: "var(--dim)",
                      }}
                    >
                      🔒 P.{p.part} Tự luận · Giữ nguyên thứ tự gốc (không trộn)
                    </span>
                  );
                }
                return (
                  <label key={p.part} style={{ display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={Boolean(selectedParts[pNum])}
                      onChange={(e) => setSelectedParts((prev) => ({ ...prev, [pNum]: e.target.checked }))}
                    />
                    <span>P.{p.part}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <div style={{ fontSize: 12, color: "var(--dim)" }}>
              {sourceMode === "tex"
                ? "Xuất đồng thời cả file .tex (giữ preamble gốc) lẫn file .docx (Word Equation) và CSV đối chiếu."
                : "Bảo toàn nguyên vẹn 100% công thức MathType OLE, OMML, hình vẽ và khung tiêu đề trường."}
            </div>
            <button
              type="button"
              className="primary"
              onClick={() => void handleRunShuffle()}
              disabled={shuffling || analyzing || (sourceMode === "tex" && !texConfirmed)}
              style={{ padding: "11px 22px", fontSize: 15, fontWeight: 700 }}
            >
              {shuffling ? "Đang trộn đề..." : `Gửi máy trộn · Tạo ${numVersions} mã đề →`}
            </button>
          </div>
        </div>
      ) : null}

      {/* BƯỚC 3: XEM TRƯỚC KẾT QUẢ & CHỐT CHẶN MỞ KHÓA TẢI XUỐNG */}
      {shuffleResult && activeVersion ? (
        <div ref={resultRef} style={CARD_STYLE}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 12,
              flexWrap: "wrap",
              paddingBottom: 14,
              borderBottom: "1px solid var(--border)",
              marginBottom: 14,
            }}
          >
            <div>
              <h2 style={{ margin: 0, fontSize: 18 }}>
                Bước 3 · Xem trước đề đã trộn ({shuffleResult.count} mã đề)
              </h2>
              <div style={{ fontSize: 12, color: "var(--dim)", marginTop: 4 }}>
                Seed tái lập: <code>{shuffleResult.seed}</code> · Trạng thái:{" "}
                <b style={{ color: jobUnlocked ? "var(--success, #1f8a70)" : "var(--accent)" }}>
                  {jobUnlocked ? "Đã mở khóa toàn bộ tệp tải xuống" : "Đang xem trước miễn phí (Mở khóa tốn 1 lượt cho trọn bộ)"}
                </b>
              </div>
            </div>

            {shuffleResult.zip ? (
              <button
                type="button"
                className="primary"
                disabled={unlocking}
                onClick={() => void unlockAndDownload(resolveDownloadUrlForResult(shuffleResult.zip ?? ""))}
                style={{ padding: "11px 18px", borderRadius: 10, fontWeight: 700, fontSize: 14 }}
              >
                {jobUnlocked || statusInfo.isOwner || !statusInfo.billingEnabled
                  ? `⬇ Tải trọn bộ ${shuffleResult.count} đề + đáp án (.zip)`
                  : statusInfo.credits > 0
                    ? `🔓 Mở khóa & Tải trọn bộ (.zip) — Dùng 1 lượt`
                    : `💳 Nạp ${formatVnd(statusInfo.packages[0]?.amountVnd ?? 10_000)} Mở khóa & Tải trọn bộ (.zip)`}
              </button>
            ) : null}
          </div>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
            {shuffleResult.results.map((ver, idx) => (
              <button
                key={ver.exam_code ?? idx}
                type="button"
                className={idx === activeVersionIdx ? "primary" : "secondary"}
                onClick={() => setActiveVersionIdx(idx)}
                style={{ padding: "8px 14px", fontWeight: 700, fontSize: 13 }}
              >
                Mã đề {ver.exam_code ?? idx + 1}
              </button>
            ))}
          </div>

          {/* Cụm nút tải lẻ */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap",
              padding: "10px 14px",
              borderRadius: 10,
              background: "var(--surface-2)",
              border: "1px solid var(--border)",
              marginBottom: 14,
            }}
          >
            <div style={{ fontWeight: 700, fontSize: 13 }}>
              Tải lẻ Mã đề {activeVersion.exam_code ?? activeVersionIdx + 1}:
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {isTexResult ? (
                <>
                  {activeVersion.files.exam_tex ? (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => void unlockAndDownload(resolveDownloadUrlForResult(activeVersion.files.exam_tex ?? ""))}
                    >
                      ∑ Đề in (.tex)
                    </button>
                  ) : null}
                  {activeVersion.files.exam_docx ? (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => void unlockAndDownload(resolveDownloadUrlForResult(activeVersion.files.exam_docx ?? ""))}
                    >
                      📄 Đề in (.docx)
                    </button>
                  ) : null}
                  {activeVersion.files.answer_key_docx ? (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => void unlockAndDownload(resolveDownloadUrlForResult(activeVersion.files.answer_key_docx ?? ""))}
                    >
                      🔑 Đáp án (.docx)
                    </button>
                  ) : null}
                </>
              ) : (
                <>
                  {activeVersion.files.exam ? (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => void unlockAndDownload(resolveDownloadUrlForResult(activeVersion.files.exam ?? ""))}
                    >
                      📄 Đề in (.docx)
                    </button>
                  ) : null}
                  {activeVersion.files.answer_key ? (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => void unlockAndDownload(resolveDownloadUrlForResult(activeVersion.files.answer_key ?? ""))}
                    >
                      🔑 Bảng đáp án (.docx)
                    </button>
                  ) : null}
                </>
              )}
              <button
                type="button"
                className="secondary"
                onClick={() => void unlockAndDownload(resolveDownloadUrlForResult(activeVersion.files.mapping_csv))}
              >
                📊 Đối chiếu (.csv)
              </button>
            </div>
          </div>

          <nav
            className="bank-tabs"
            style={{
              display: "grid",
              gridTemplateColumns:
                !isTexResult && shuffleResult.pdf_preview_available && jobUnlocked ? "repeat(3, 1fr)" : "repeat(2, 1fr)",
              marginBottom: 14,
            }}
          >
            <button type="button" className={previewTab === "exam-view" ? "active" : ""} onClick={() => setPreviewTab("exam-view")}>
              {isTexResult ? "Xem trước Đề thi đã trộn (LaTeX + TikZ)" : "Xem trang in Đề thi"}
            </button>
            {!isTexResult && shuffleResult.pdf_preview_available && jobUnlocked && activeVersion.files.answer_key_pdf_preview ? (
              <button type="button" className={previewTab === "key-pdf" ? "active" : ""} onClick={() => setPreviewTab("key-pdf")}>
                Xem trang in Bảng đáp án
              </button>
            ) : null}
            <button type="button" className={previewTab === "summary" ? "active" : ""} onClick={() => setPreviewTab("summary")}>
              {jobUnlocked ? "Bảng đáp án & Đối chiếu câu gốc" : "Đối chiếu cấu trúc câu sau trộn"}
            </button>
          </nav>

          {/* NỘI DUNG XEM TRƯỚC */}
          {previewTab === "exam-view" ? (
            isTexResult ? (
              <div style={{ padding: "18px 22px", borderRadius: 12, border: "1px solid var(--border)", background: "var(--bg)", display: "grid", gap: 14 }}>
                <div style={{ textAlign: "center", borderBottom: "1px solid var(--border)", paddingBottom: 10 }}>
                  <div style={{ fontWeight: 800, fontSize: 16 }}>{customTitle.trim() || "ĐỀ KIỂM TRA MÔN TOÁN"}</div>
                  <div style={{ fontWeight: 800, color: "var(--accent)", marginTop: 2 }}>MÃ ĐỀ: {activeVersion.exam_code}</div>
                </div>
                {activeVersion.parts.map((p) => (
                  <div key={p.part}>
                    <div style={{ fontWeight: 800, fontSize: 14.5, marginBottom: 8 }}>{p.title ?? `PHẦN ${p.part}`}</div>
                    <div style={{ display: "grid", gap: 10 }}>
                      {p.questions.map((q) => (
                        <div key={q.index} style={{ padding: "10px 12px", borderRadius: 8, background: "var(--surface)", border: "1px solid var(--border)" }}>
                          <div>
                            <b>Câu {q.index}.</b> <MathText>{q.stem ?? ""}</MathText>
                          </div>
                          {p.kind === "mcq" && q.options.length > 0 ? (
                            <div style={{ marginTop: 6, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 6 }}>
                              {q.options.map((opt, oi) => (
                                <div key={oi}>
                                  <b>{MCQ_LETTERS[oi] ?? "?"}.</b> <MathText>{opt}</MathText>
                                </div>
                              ))}
                            </div>
                          ) : null}
                          {p.kind === "truefalse" && q.statements && q.statements.length > 0 ? (
                            <div style={{ marginTop: 6, display: "grid", gap: 4, paddingLeft: 10 }}>
                              {q.statements.map((st, si) => (
                                <div key={si}>
                                  <b>{SUB_LABELS[si] ?? "-"}</b> <MathText>{st}</MathText>
                                </div>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : shuffleResult.pdf_preview_available && activeVersion.files.exam_pdf_preview ? (
              <div style={{ border: "1px solid var(--border)", borderRadius: 12, overflow: "hidden", background: "#525659" }}>
                <iframe
                  key={activeVersion.files.exam_pdf_preview}
                  title={`Xem trước đề ${activeVersion.exam_code ?? ""}`}
                  src={buildDocxProxyUrl(shuffleResult.job_id, "preview", activeVersion.files.exam_pdf_preview)}
                  style={{ width: "100%", height: 720, border: 0, display: "block" }}
                />
              </div>
            ) : (
              <div style={{ padding: 16, borderRadius: 10, background: "var(--bg)", border: "1px solid var(--border)", fontSize: 13.5 }}>
                Đã trộn xong <b>Mã đề {activeVersion.exam_code}</b> ({activeVersion.total_questions} câu). Chuyển sang tab bên cạnh để xem chi tiết cấu trúc hoán vị từng câu hoặc bấm Tải xuống ở trên.
              </div>
            )
          ) : previewTab === "key-pdf" && activeVersion.files.answer_key_pdf_preview && jobUnlocked ? (
            <div style={{ border: "1px solid var(--border)", borderRadius: 12, overflow: "hidden", background: "#525659" }}>
              <iframe
                key={activeVersion.files.answer_key_pdf_preview}
                title={`Xem trước đáp án ${activeVersion.exam_code ?? ""}`}
                src={buildDocxProxyUrl(shuffleResult.job_id, "preview", activeVersion.files.answer_key_pdf_preview)}
                style={{ width: "100%", height: 640, border: 0, display: "block" }}
              />
            </div>
          ) : (
            <div style={{ padding: "12px 14px", borderRadius: 10, border: "1px solid var(--border)", background: "var(--bg)", overflowX: "auto" }}>
              {!jobUnlocked ? (
                <div
                  style={{
                    marginBottom: 10,
                    padding: "9px 12px",
                    borderRadius: 8,
                    background: "rgba(29, 108, 181, 0.1)",
                    fontSize: 12.5,
                  }}
                >
                  Đang ở chế độ xem trước miễn phí: hiển thị đầy đủ thứ tự đảo câu & phương án để bạn kiểm tra; cột Đáp án mới của từng mã đề sẽ mở khóa toàn bộ ngay khi bạn bấm <b>Mở khóa & Tải trọn bộ</b>.
                </div>
              ) : null}
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ background: "var(--surface-2)", textAlign: "left" }}>
                    <th style={{ padding: "8px 10px", border: "1px solid var(--border)", width: 60 }}>Phần</th>
                    <th style={{ padding: "8px 10px", border: "1px solid var(--border)", width: 80 }}>Câu mới</th>
                    <th style={{ padding: "8px 10px", border: "1px solid var(--border)", width: 80 }}>Câu gốc</th>
                    <th style={{ padding: "8px 10px", border: "1px solid var(--border)", width: 96 }}>Đáp án mới</th>
                    <th style={{ padding: "8px 10px", border: "1px solid var(--border)", width: 106 }}>Thứ tự đảo</th>
                    <th style={{ padding: "8px 10px", border: "1px solid var(--border)" }}>Đề dẫn sau trộn</th>
                  </tr>
                </thead>
                <tbody>
                  {activeVersion.parts.flatMap((part) =>
                    part.questions.map((q) => (
                      <tr key={`${part.part}-${q.index}`} style={{ background: "var(--surface)" }}>
                        <td style={{ padding: "7px 10px", border: "1px solid var(--border)", fontWeight: 700 }}>{part.part}</td>
                        <td style={{ padding: "7px 10px", border: "1px solid var(--border)", fontWeight: 700 }}>Câu {q.index}</td>
                        <td style={{ padding: "7px 10px", border: "1px solid var(--border)", color: "var(--dim)" }}>Câu {q.orig_index}</td>
                        <td style={{ padding: "7px 10px", border: "1px solid var(--border)", fontWeight: 800, color: "var(--accent)" }}>
                          {jobUnlocked ? q.answer || "-" : "🔒 Mở khóa"}
                        </td>
                        <td style={{ padding: "7px 10px", border: "1px solid var(--border)", fontFamily: "monospace", fontSize: 12 }}>
                          {q.perm && q.perm.length > 0 ? q.perm.map((x) => x + 1).join("-") : "Giữ nguyên"}
                        </td>
                        <td style={{ padding: "7px 10px", border: "1px solid var(--border)", fontSize: 12 }}>
                          {(q.stem || "").slice(0, 130)}
                          {(q.stem || "").length > 130 ? "…" : ""}
                        </td>
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {/* HỘP THOẠI NẠP LƯỢT TỰ ĐỘNG QUA VIETQR (SEPAY) */}
      {payModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1000,
            background: "rgba(0, 0, 0, 0.56)",
            display: "grid",
            placeItems: "center",
            padding: 16,
          }}
          onClick={() => setPayModalOpen(false)}
        >
          <div
            style={{
              background: "var(--surface)",
              color: "var(--text)",
              border: "1px solid var(--border)",
              borderRadius: 16,
              padding: "20px 22px",
              maxWidth: 480,
              width: "100%",
              boxShadow: "var(--shadow-lg, 0 12px 32px rgba(0,0,0,0.25))",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <h3 style={{ margin: 0, fontSize: 18 }}>Nạp lượt tải đề trộn (Tự động 24/7)</h3>
              <button type="button" className="secondary" style={{ padding: "4px 10px" }} onClick={() => setPayModalOpen(false)}>
                Đóng
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(3, statusInfo.packages.length)}, 1fr)`, gap: 8, marginBottom: 14 }}>
              {statusInfo.packages.map((pkg) => {
                const active = pkg.id === selectedPkgId;
                return (
                  <button
                    key={pkg.id}
                    type="button"
                    className={active ? "primary" : "secondary"}
                    style={{ padding: "9px 8px", display: "grid", gap: 2, textAlign: "center" }}
                    onClick={() => {
                      setSelectedPkgId(pkg.id);
                      setActiveOrder(null);
                      setPayReviewNotice(false);
                    }}
                  >
                    <span style={{ fontWeight: 800, fontSize: 14 }}>+{pkg.credits} lượt</span>
                    <span style={{ fontSize: 12, opacity: 0.9 }}>{formatVnd(pkg.amountVnd)}</span>
                  </button>
                );
              })}
            </div>

            {creatingOrder ? (
              <div style={{ textAlign: "center", padding: "28px 0", color: "var(--dim)" }}>Đang tạo đơn thanh toán...</div>
            ) : !activeOrder ? (
              <div style={{ display: "grid", gap: 10 }}>
                <PersonalDataConsentCheckbox
                  id="teacher-shuffle-pay-consent"
                  checked={payConsentChecked}
                  onChange={(next) => {
                    setPayConsentChecked(next);
                    if (!next) setPayReviewNotice(false);
                  }}
                />
                {payReviewNotice ? (
                  <div className="pricing-review-notice-box" role="alert">
                    <strong>Thông báo trạng thái thẩm định Bộ Công Thương</strong>
                    <p>{statusInfo.reviewBlockMessage || REVIEW_BLOCK_FALLBACK_MESSAGE}</p>
                  </div>
                ) : null}
                <button
                  type="button"
                  className="primary"
                  disabled={!payConsentChecked || creatingOrder}
                  style={{ width: "100%", padding: "11px 16px", fontWeight: 800 }}
                  onClick={() => void confirmTeacherPaymentOrder()}
                >
                  Tiếp tục thanh toán
                </button>
              </div>
            ) : activeOrder ? (
              <div style={{ textAlign: "center" }}>
                {activeOrder.sepayPgCheckout ? (
                  <form
                    action={activeOrder.sepayPgCheckout.checkoutUrl}
                    method="POST"
                    style={{ marginBottom: 14 }}
                  >
                    {Object.entries(activeOrder.sepayPgCheckout.fields).map(([field, val]) => (
                      <input key={field} type="hidden" name={field} value={String(val)} />
                    ))}
                    <button
                      type="submit"
                      className="primary"
                      style={{
                        width: "100%",
                        padding: "12px 16px",
                        fontSize: 15,
                        fontWeight: 800,
                        borderRadius: 10,
                      }}
                    >
                      💳 Thanh toán ngay qua cổng SePay ({formatVnd(activeOrder.amountVnd)})
                    </button>
                    <div style={{ fontSize: 11.5, color: "var(--dim)", marginTop: 5 }}>
                      Cổng thanh toán chính thức SePay ({"Production"}) — tự động cộng lượt ngay khi hoàn tất.
                    </div>
                  </form>
                ) : null}
                {activeOrder.qrPayload ? (
                  <div style={{ display: "inline-block", padding: 10, background: "#fff", borderRadius: 12, border: "1px solid var(--border)" }}>
                    <QrCodeImage
                      payload={activeOrder.qrPayload}
                      alt={`VietQR nạp ${activeOrder.credits} lượt trộn đề`}
                    />
                  </div>
                ) : null}
                {activeOrder.accountNumber ? (
                  <div style={{ marginTop: 10, fontSize: 13.5, display: "grid", gap: 4 }}>
                    <div>
                      Ngân hàng: <b>{activeOrder.bankName}</b> · STK: <b>{activeOrder.accountNumber}</b>
                    </div>
                    <div>
                      Chủ TK: <b>{activeOrder.accountHolder}</b> · Số tiền: <b style={{ color: "var(--accent)" }}>{formatVnd(activeOrder.amountVnd)}</b>
                    </div>
                    <div>
                      Nội dung chuyển khoản bắt buộc:{" "}
                      <code style={{ padding: "2px 8px", borderRadius: 6, background: "var(--surface-2)", fontWeight: 800, fontSize: 14 }}>
                        {activeOrder.orderCode}
                      </code>
                    </div>
                  </div>
                ) : (
                  <div style={{ marginTop: 8, fontSize: 13 }}>
                    Mã đơn hàng:{" "}
                    <code style={{ padding: "2px 8px", borderRadius: 6, background: "var(--surface-2)", fontWeight: 800, fontSize: 14 }}>
                      {activeOrder.orderCode}
                    </code>
                  </div>
                )}
                <div
                  style={{
                    marginTop: 12,
                    padding: "9px 12px",
                    borderRadius: 8,
                    background: "var(--surface-2)",
                    fontSize: 12.5,
                    color: "var(--dim)",
                  }}
                >
                  {activeOrder.sepayConfigured
                    ? "⏳ Đang chờ SePay xác nhận tự động... Ngay khi thanh toán xong (3–5 giây), tài khoản sẽ được cộng lượt và mở khóa tải ngay!"
                    : "Sau khi chuyển khoản đúng mã đơn trên, quản trị viên sẽ xác nhận cộng lượt ngay cho tài khoản của bạn."}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
