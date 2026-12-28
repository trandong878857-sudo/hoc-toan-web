import { useEffect, useState, type ReactNode } from "react";
import { MathText } from "./MathText";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, getTeacherToken, type StudentPlusPackageItem } from "./api";
import { formatActionError, toast } from "./Toast";
import { ShowroomAdminTab } from "./StorefrontShowcase";
import { AdminSepayAndEmailControlCenterV36 } from "./CheckoutSepayV34";

export const BILLING_ADMIN_TABS = [
  { id: "compliance", label: "Pháp lý & Công tắc bán hàng", icon: "🛡️" },
  { id: "student_plus", label: "Học sinh Plus", icon: "" },
  { id: "promo_codes", label: "Mã giảm giá & Đại sứ GV", icon: "🎟️" },
  { id: "teacher_shuffle", label: "Trộn đề Giáo viên", icon: "" },
  { id: "course_orders", label: "Đơn Khóa học", icon: "" },
  { id: "sepay_logs", label: "Cổng SePay & Nhật ký", icon: "" },
  { id: "showroom", label: "Showroom 10+10 & Phễu 2K9", icon: "" },
] as const;

export type BillingTab = (typeof BILLING_ADMIN_TABS)[number]["id"];

function isValidBillingTab(value: string | null): value is BillingTab {
  return value !== null && BILLING_ADMIN_TABS.some((item) => item.id === value);
}

const LIVE_COMPLIANCE_PLACEHOLDER_RE = /đang\s*cập\s*nhật|chưa\s*cập\s*nhật|placeholder|todo/i;

function isBlankOrPlaceholderValue(raw: string): boolean {
  const s = raw.trim();
  return s.length === 0 || LIVE_COMPLIANCE_PLACEHOLDER_RE.test(s);
}

function getMissingLiveComplianceLabels(fields: {
  legalName: string;
  registrationNumber: string;
  taxCode: string;
  registeredAddress: string;
  representativeName: string;
  contactPhone: string;
  contactEmail: string;
  bankBin: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
}): string[] {
  const missing: string[] = [];
  if (isBlankOrPlaceholderValue(fields.legalName)) missing.push("Tên đầy đủ trên Giấy chứng nhận ĐKKD");
  if (isBlankOrPlaceholderValue(fields.registrationNumber)) missing.push("Số Giấy chứng nhận ĐKKD / ĐKDN");
  if (isBlankOrPlaceholderValue(fields.taxCode)) missing.push("Mã số thuế");
  if (isBlankOrPlaceholderValue(fields.registeredAddress)) missing.push("Địa chỉ trụ sở theo ĐKKD");
  if (isBlankOrPlaceholderValue(fields.representativeName)) missing.push("Người đại diện / Chịu trách nhiệm quản lý");
  if (isBlankOrPlaceholderValue(fields.contactPhone)) missing.push("Điện thoại hỗ trợ & khiếu nại");
  if (isBlankOrPlaceholderValue(fields.contactEmail)) missing.push("Email hỗ trợ & bảo vệ dữ liệu cá nhân");
  if (!/^\d{6}$/.test(fields.bankBin.replace(/\D/g, ""))) missing.push("Ngân hàng Napas (Mã BIN)");
  if (isBlankOrPlaceholderValue(fields.bankName)) missing.push("Tên hiển thị ngân hàng");
  if (isBlankOrPlaceholderValue(fields.bankAccountNumber)) missing.push("Số tài khoản SePay");
  if (isBlankOrPlaceholderValue(fields.bankAccountHolder)) missing.push("Chủ tài khoản ngân hàng");
  return missing;
}

type ShufflePackageDraft = {
  id: string;
  label: string;
  credits: number;
  amountVnd: number;
};

type ShuffleAdminOverviewData = {
  settings: {
    billingEnabled: boolean;
    sepayAutoEnabled?: boolean;
    courseSalesEnabled?: boolean;
    freeCreditsOnSignup: number;
    freeMaxVersions: number;
    paidMaxVersions: number;
    maxFreeAccountsPerIp30d?: number;
    packages: ShufflePackageDraft[];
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
  sepayLogs?: {
    id: number;
    sepayTransactionId: string;
    receivedAt: number;
    status: string;
    note: string;
  }[];
  sepayPg?: {
    env: "sandbox" | "production";
    merchantId: string;
    secretKeyMasked: string;
    hasSecretKey: boolean;
    configured: boolean;
    source: string;
    checkoutUrl: string | null;
    ipnPath: string;
  };
};

const DEFAULT_STUDENT_PLUS_PKGS: StudentPlusPackageItem[] = [
  { id: "plus14", label: "Vé Học & Thi Thử 7 Ngày", days: 7, amountVnd: 39000, badge: "Khấu trừ 100% học phí", enabled: true, tier: "exam_pro" },
  { id: "plus150", label: "Gói Học Kỳ Plus", days: 150, amountVnd: 119000, badge: "Tiết kiệm", enabled: true, tier: "self_paced_plus" },
  { id: "plus300", label: "Gói Trọn Năm + TN THPT & V-ACT", days: 300, amountVnd: 199000, badge: "Trọn gói 12", enabled: true, tier: "self_paced_plus" },
];

const vnd = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
  maximumFractionDigits: 0,
});

function shuffleAuthHeaders(): Record<string, string> {
  const token = getTeacherToken();
  return {
    "x-requested-with": "XMLHttpRequest",
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  };
}

export function BillingAdminCenter({
  courseOrdersNode,
  bankSettingsNode,
  courseOrdersCount,
}: {
  courseOrdersNode: ReactNode;
  bankSettingsNode: ReactNode;
  courseOrdersCount: number;
}) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<BillingTab>(() => {
    try {
      const requested = sessionStorage.getItem("ht-billing-initial-tab");
      if (requested) {
        sessionStorage.removeItem("ht-billing-initial-tab");
        if (isValidBillingTab(requested)) return requested;
      }
      const qTab = new URLSearchParams(window.location.search).get("billingTab");
      if (isValidBillingTab(qTab)) return qTab;
    } catch {}
    return "course_orders";
  });

  useEffect(() => {
    const onOpenBillingTab = (ev: Event) => {
      const next = (ev as CustomEvent<string>).detail;
      if (isValidBillingTab(next)) setTab(next);
    };
    window.addEventListener("ht-open-billing-tab", onOpenBillingTab);
    return () => window.removeEventListener("ht-open-billing-tab", onOpenBillingTab);
  }, []);

  // 0) Cấu hình Chế độ Thương mại & Pháp lý Bộ Công Thương
  const complianceQuery = useQuery({
    queryKey: ["public-compliance-config"],
    queryFn: () => api.getPublicComplianceConfig({}),
    retry: false,
  });
  const bankSettingsQuery = useQuery({
    queryKey: ["bank-settings"],
    queryFn: () => api.getBankSettings({}),
    retry: false,
  });

  const [commerceMode, setCommerceMode] = useState<"live" | "review" | "hidden">("review");
  const [enableStudentPlusSales, setEnableStudentPlusSales] = useState(true);
  const [enableTeacherPlanSales, setEnableTeacherPlanSales] = useState(true);
  const [enableCourseSales, setEnableCourseSales] = useState(true);
  const [entityType, setEntityType] = useState<"Hộ kinh doanh" | "Doanh nghiệp">("Hộ kinh doanh");
  const [legalName, setLegalName] = useState("HỘ KINH DOANH HỌC GÌ HỌC ĐI");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [taxCode, setTaxCode] = useState("");
  const [issueDate, setIssueDate] = useState("");
  const [issuedBy, setIssuedBy] = useState("");
  const [registeredAddress, setRegisteredAddress] = useState("");
  const [representativeName, setRepresentativeName] = useState("");
  const [representativeTitle, setRepresentativeTitle] = useState("Chủ hộ kinh doanh");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [hostingDisclosure, setHostingDisclosure] = useState("Máy chủ tự quản lý kết nối qua hạ tầng Cloudflare");
  const [compBankBin, setCompBankBin] = useState("");
  const [compBankName, setCompBankName] = useState("");
  const [compBankBranch, setCompBankBranch] = useState("");
  const [compBankAccountNumber, setCompBankAccountNumber] = useState("");
  const [compBankAccountHolder, setCompBankAccountHolder] = useState("");
  const [bctVerified, setBctVerified] = useState(false);
  const [bctProfileUrl, setBctProfileUrl] = useState("");
  const [bctCustomHtml, setBctCustomHtml] = useState("");
  const [enableCasioEmulator, setEnableCasioEmulator] = useState(true);
  const [forceCasioInReview, setForceCasioInReview] = useState(false);
  const [casioWarmSummary, setCasioWarmSummary] = useState<string>("");
  const [compSyncedAt, setCompSyncedAt] = useState(-1);
  const [liveMissingFields, setLiveMissingFields] = useState<string[]>([]);
  const [liveBlockError, setLiveBlockError] = useState<string>("");

  const resolveEffectiveBankBin = () => {
    const clean = compBankBin.replace(/\D/g, "");
    if (/^\d{6}$/.test(clean)) return clean;
    const normName = compBankName.trim().toLowerCase().replace(/\s+/g, "");
    if (normName) {
      const matched = (bankSettingsQuery.data?.banks ?? []).find((b) => {
        const target = b.name.toLowerCase().replace(/\s+/g, "");
        return normName === target || normName.includes(target) || target.includes(normName);
      });
      if (matched?.bin) return matched.bin;
    }
    return "";
  };

  const computeMissingLiveFields = () =>
    getMissingLiveComplianceLabels({
      legalName,
      registrationNumber,
      taxCode,
      registeredAddress,
      representativeName,
      contactPhone,
      contactEmail,
      bankBin: resolveEffectiveBankBin(),
      bankName: compBankName,
      bankAccountNumber: compBankAccountNumber,
      bankAccountHolder: compBankAccountHolder,
    });

  useEffect(() => {
    const c = complianceQuery.data;
    if (!c || c.updatedAt === compSyncedAt) return;
    setCommerceMode(c.commerceMode);
    setEnableStudentPlusSales(c.enableStudentPlusSales);
    setEnableTeacherPlanSales(c.enableTeacherPlanSales);
    setEnableCourseSales(c.enableCourseSales);
    setEntityType(c.entityType);
    setLegalName(c.legalName);
    setRegistrationNumber(c.registrationNumber);
    setTaxCode(c.taxCode);
    setIssueDate(c.issueDate);
    setIssuedBy(c.issuedBy);
    setRegisteredAddress(c.registeredAddress);
    setRepresentativeName(c.representativeName);
    setRepresentativeTitle(c.representativeTitle);
    setContactPhone(c.contactPhone);
    setContactEmail(c.contactEmail);
    setHostingDisclosure(c.hostingDisclosure);
    setCompBankBin(c.bankBin || "");
    setCompBankName(c.bankName);
    setCompBankBranch(c.bankBranch);
    setCompBankAccountNumber(c.bankAccountNumber);
    setCompBankAccountHolder(c.bankAccountHolder);
    setBctVerified(c.bctVerified);
    setBctProfileUrl(c.bctProfileUrl);
    setBctCustomHtml(c.bctCustomHtml);
    setEnableCasioEmulator(c.enableCasioEmulator ?? true);
    setForceCasioInReview(c.forceCasioInReview ?? false);
    setCompSyncedAt(c.updatedAt);
  }, [complianceQuery.data, compSyncedAt]);

  const saveCompliance = useMutation({
    mutationFn: (override?: {
      commerceMode?: "live" | "review" | "hidden";
      enableStudentPlusSales?: boolean;
      enableTeacherPlanSales?: boolean;
      enableCourseSales?: boolean;
      enableCasioEmulator?: boolean;
      forceCasioInReview?: boolean;
    }) =>
      api.saveComplianceConfig({
        commerceMode: override?.commerceMode ?? commerceMode,
        enableStudentPlusSales: override?.enableStudentPlusSales ?? enableStudentPlusSales,
        enableTeacherPlanSales: override?.enableTeacherPlanSales ?? enableTeacherPlanSales,
        enableCourseSales: override?.enableCourseSales ?? enableCourseSales,
        enableCasioEmulator: override?.enableCasioEmulator ?? enableCasioEmulator,
        forceCasioInReview: override?.forceCasioInReview ?? forceCasioInReview,
        entityType,
        legalName,
        registrationNumber,
        taxCode,
        issueDate,
        issuedBy,
        registeredAddress,
        representativeName,
        representativeTitle,
        contactPhone,
        contactEmail,
        hostingDisclosure,
        bankBin: compBankBin,
        bankName: compBankName,
        bankBranch: compBankBranch,
        bankAccountNumber: compBankAccountNumber,
        bankAccountHolder: compBankAccountHolder,
        bctVerified,
        bctProfileUrl,
        bctCustomHtml,
      }),
    onSuccess: async (saved) => {
      setCommerceMode(saved.commerceMode);
      setLiveMissingFields([]);
      setLiveBlockError("");
      setCompSyncedAt(-1);
      await queryClient.invalidateQueries({ queryKey: ["public-compliance-config"] });
      await queryClient.invalidateQueries({ queryKey: ["bank-settings"] });
      await queryClient.invalidateQueries({ queryKey: ["student-plus-status"] });
      await queryClient.invalidateQueries({ queryKey: ["docx-shuffle-admin-overview"] });
      const modeLabel =
        saved.commerceMode === "live"
          ? "Mở bán chính thức (LIVE)"
          : saved.commerceMode === "review"
            ? "Chờ thẩm định Bộ Công Thương (REVIEW)"
            : "Ẩn sạch bán hàng (HIDDEN)";
      toast.success("Đã lưu cấu hình Pháp lý & Bán hàng", `Chế độ hiện tại: ${modeLabel}.`);
    },
    onError: (err, override) => {
      const attemptedMode = override?.commerceMode ?? commerceMode;
      if (attemptedMode === "live") {
        const missing = computeMissingLiveFields();
        setLiveMissingFields(missing);
        setLiveBlockError(formatActionError(err));
      }
      toast.fromError(err, "Chưa lưu được cấu hình Pháp lý");
    },
  });

  // Ghim bài nền Casio ra Mặt tiền /luyen-bam-may (storefront_featured).
  const casioSkillsQuery = useQuery({
    queryKey: ["casio-skills-admin"],
    queryFn: () => api.listCasioSkills({}),
    retry: false,
  });
  const setCasioStorefront = useMutation({
    mutationFn: (args: { skillCode: string; featured: boolean }) => api.setCasioSkillStorefront(args),
    onSuccess: async (_saved, args) => {
      await queryClient.invalidateQueries({ queryKey: ["casio-skills-admin"] });
      await queryClient.invalidateQueries({ queryKey: ["casio-skills-storefront"] });
      toast.success(
        args.featured ? "Đã ghim ra Mặt tiền Luyện bấm máy" : "Đã gỡ khỏi Mặt tiền Luyện bấm máy",
        args.skillCode,
      );
    },
    onError: (err) => toast.fromError(err, "Chưa đổi được trạng thái Mặt tiền"),
  });

  const prewarmCasio = useMutation({
    mutationFn: () => api.prewarmCasioCache({}),
    onSuccess: (report) => {
      const m580 = report.models.find((m) => m.model === "580");
      const m880 = report.models.find((m) => m.model === "880");
      const summary = `fx-580VN X: ${m580?.cachedCount ?? 0} tệp · fx-880BTG: ${m880?.cachedCount ?? 0} tệp${
        report.totalFailed > 0 ? ` (${report.totalFailed} lỗi nhỏ)` : " (đầy đủ 100%)"
      } · lúc ${new Date(report.warmedAt).toLocaleTimeString("vi-VN")}`;
      setCasioWarmSummary(summary);
      toast.success("Đã tải sẵn bộ đệm Casio lên ổ đĩa", summary);
    },
    onError: (err) => toast.fromError(err, "Chưa làm mới được bộ đệm Casio"),
  });

  // 1) Dữ liệu Học sinh Plus
  const plusOverview = useQuery({
    queryKey: ["student-plus-admin-overview"],
    queryFn: () => api.getStudentPlusAdminOverview({}),
    retry: false,
  });

  // 2) Dữ liệu chung Trộn đề + SePay PG + Nhật ký Webhook (đồng bộ 1 nguồn duy nhất với DocxShufflePanel)
  const shuffleOverview = useQuery({
    queryKey: ["docx-shuffle-admin-overview"],
    queryFn: async () => {
      const r = await fetch("/api/docx-shuffle/admin/overview", { headers: shuffleAuthHeaders() });
      if (!r.ok) throw new Error(`Không tải được cấu hình quản trị (${r.status})`);
      return (await r.json()) as ShuffleAdminOverviewData;
    },
    retry: false,
  });

  // ---- Form state Tab 1: Học sinh Plus ----
  const [plusBillingEnabled, setPlusBillingEnabled] = useState(true);
  const [plusAutoFreeEnrolled, setPlusAutoFreeEnrolled] = useState(true);
  const [plusLockFormulas, setPlusLockFormulas] = useState(true);
  const [plusLockCasio, setPlusLockCasio] = useState(true);
  const [freeCasioPlusUnlocksPerDay, setFreeCasioPlusUnlocksPerDay] = useState(1);
  const [freeExamsPerDay, setFreeExamsPerDay] = useState(1);
  const [freeExplanationsPerDay, setFreeExplanationsPerDay] = useState(3);
  const [freeAiTurnsPerDay, setFreeAiTurnsPerDay] = useState(3);
  const [plusAiTurnsPerDay, setPlusAiTurnsPerDay] = useState(40);
  const [plusEssayAiGradesPerDay, setPlusEssayAiGradesPerDay] = useState(10);
  const [stepTutorEnabled, setStepTutorEnabled] = useState(true);
  const [stepTutorMinLevel, setStepTutorMinLevel] = useState(3);
  const [freeDeepQuestionsPerDay, setFreeDeepQuestionsPerDay] = useState(1);
  const [plusDeepQuestionsPerDay, setPlusDeepQuestionsPerDay] = useState(25);
  const [maxTurnsPerDeepQuestion, setMaxTurnsPerDeepQuestion] = useState(8);
  const [freeQuickAskDailyLimit, setFreeQuickAskDailyLimit] = useState(3);
  const [plusQuickAskDailyLimit, setPlusQuickAskDailyLimit] = useState(30);
  const [plusPackages, setPlusPackages] = useState<StudentPlusPackageItem[]>(DEFAULT_STUDENT_PLUS_PKGS);
  const [plusSyncedAt, setPlusSyncedAt] = useState(0);

  const [grantStudentEmail, setGrantStudentEmail] = useState("");
  const [grantStudentDays, setGrantStudentDays] = useState("14");

  useEffect(() => {
    const s = plusOverview.data?.settings;
    if (!s || s.updatedAt === plusSyncedAt) return;
    setPlusBillingEnabled(s.billingEnabled);
    setPlusAutoFreeEnrolled(s.autoFreeForEnrolled);
    setPlusLockFormulas(s.lockAdvancedFormulas);
    setPlusLockCasio(s.lockAdvancedCasio ?? true);
    setFreeCasioPlusUnlocksPerDay(s.freeCasioPlusUnlocksPerDay ?? 1);
    setFreeExamsPerDay(s.freeExamsPerDay);
    setFreeExplanationsPerDay(s.freeExplanationsPerDay);
    setFreeAiTurnsPerDay(s.freeAiTurnsPerDay);
    setPlusAiTurnsPerDay(s.plusAiTurnsPerDay);
    setPlusEssayAiGradesPerDay(s.plusEssayAiGradesPerDay);
    setStepTutorEnabled(s.stepTutorEnabled);
    setStepTutorMinLevel(s.stepTutorMinLevel);
    setFreeDeepQuestionsPerDay(s.freeDeepQuestionsPerDay);
    setPlusDeepQuestionsPerDay(s.plusDeepQuestionsPerDay);
    setMaxTurnsPerDeepQuestion(s.maxTurnsPerDeepQuestion);
    setFreeQuickAskDailyLimit(s.freeQuickAskDailyLimit ?? 3);
    setPlusQuickAskDailyLimit(s.plusQuickAskDailyLimit ?? 30);
    setPlusPackages(s.packages.map((p) => ({ ...p })));
    setPlusSyncedAt(s.updatedAt);
  }, [plusOverview.data, plusSyncedAt]);

  const savePlusSettings = useMutation({
    mutationFn: (override?: Partial<{
      billingEnabled: boolean;
      autoFreeForEnrolled: boolean;
      lockAdvancedFormulas: boolean;
      lockAdvancedCasio: boolean;
      stepTutorEnabled: boolean;
      packages: StudentPlusPackageItem[];
    }>) =>
      api.updateStudentPlusSettings({
        billingEnabled: override?.billingEnabled ?? plusBillingEnabled,
        autoFreeForEnrolled: override?.autoFreeForEnrolled ?? plusAutoFreeEnrolled,
        lockAdvancedFormulas: override?.lockAdvancedFormulas ?? plusLockFormulas,
        lockAdvancedCasio: override?.lockAdvancedCasio ?? plusLockCasio,
        freeCasioPlusUnlocksPerDay,
        freeExamsPerDay,
        freeExplanationsPerDay,
        freeAiTurnsPerDay,
        plusAiTurnsPerDay,
        plusEssayAiGradesPerDay,
        stepTutorEnabled: override?.stepTutorEnabled ?? stepTutorEnabled,
        stepTutorMinLevel,
        freeDeepQuestionsPerDay,
        plusDeepQuestionsPerDay,
        maxTurnsPerDeepQuestion,
        freeQuickAskDailyLimit,
        plusQuickAskDailyLimit,
        packages: override?.packages ?? plusPackages,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["student-plus-admin-overview"] });
      await queryClient.invalidateQueries({ queryKey: ["student-plus-status"] });
      await queryClient.invalidateQueries({ queryKey: ["casio-skills"] });
      toast.success("Đã lưu cấu hình Học sinh Plus", "Áp dụng ngay lập tức cho toàn bộ học sinh.");
    },
    onError: (err) => toast.fromError(err, "Chưa lưu được cấu hình Học sinh Plus"),
  });

  const grantPlusDays = useMutation({
    mutationFn: () =>
      api.adminGrantStudentPlusDays({
        email: grantStudentEmail.trim(),
        deltaDays: Math.round(Number(grantStudentDays) || 0),
      }),
    onSuccess: async (res) => {
      setGrantStudentEmail("");
      await queryClient.invalidateQueries({ queryKey: ["student-plus-admin-overview"] });
      toast.success(
        "Đã cập nhật ngày Plus",
        `${res.studentName} (${res.studentEmail}) — hạn mới: ${res.expiresAt > Date.now() ? new Date(res.expiresAt).toLocaleDateString("vi-VN") : "Đã hết hạn"}.`,
      );
    },
    onError: (err) => toast.fromError(err, "Chưa cập nhật được ngày Plus"),
  });

  const markPlusOrderPaid = useMutation({
    mutationFn: (orderCode: string) => api.adminMarkStudentPlusOrderPaid({ orderCode }),
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ["student-plus-admin-overview"] });
      toast.success("Đã xác nhận đơn Học sinh Plus", `Đã cộng +${res.daysAdded} ngày Plus cho học sinh.`);
    },
    onError: (err) => toast.fromError(err, "Chưa xác nhận được đơn Plus"),
  });

  // ---- Form state Tab 2 & Tab 4: Trộn đề & SePay PG ----
  const [shBillingEnabled, setShBillingEnabled] = useState(true);
  const [shFreeCredits, setShFreeCredits] = useState(3);
  const [shFreeMaxVer, setShFreeMaxVer] = useState(4);
  const [shPaidMaxVer, setShPaidMaxVer] = useState(50);
  const [shPackages, setShPackages] = useState<ShufflePackageDraft[]>([]);
  const [shLoaded, setShLoaded] = useState(false);

  const [grantTeacherEmail, setGrantTeacherEmail] = useState("");
  const [grantTeacherDelta, setGrantTeacherDelta] = useState("10");

  const [pgEnv, setPgEnv] = useState<"production">("production");
  const [pgMerchantId, setPgMerchantId] = useState("");
  const [pgSecretKey, setPgSecretKey] = useState("");

  useEffect(() => {
    const d = shuffleOverview.data;
    if (!d || shLoaded) return;
    setShBillingEnabled(Boolean(d.settings.billingEnabled));
    setShFreeCredits(Number(d.settings.freeCreditsOnSignup ?? 3));
    setShFreeMaxVer(Number(d.settings.freeMaxVersions ?? 4));
    setShPaidMaxVer(Number(d.settings.paidMaxVersions ?? 50));
    setShPackages((d.settings.packages ?? []).map((p) => ({ ...p })));
    if (d.sepayPg) {
      setPgEnv("production");
      setPgMerchantId(d.sepayPg.merchantId);
    }
    setShLoaded(true);
  }, [shuffleOverview.data, shLoaded]);

  const saveShuffleSettings = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      const r = await fetch("/api/docx-shuffle/admin/settings", {
        method: "POST",
        headers: { "content-type": "application/json", ...shuffleAuthHeaders() },
        body: JSON.stringify(payload),
      });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(json?.error || `Lỗi (${r.status})`);
      return json;
    },
    onSuccess: async () => {
      setPgSecretKey("");
      await queryClient.invalidateQueries({ queryKey: ["docx-shuffle-admin-overview"] });
      toast.success("Đã lưu cấu hình", "Đồng bộ tức thì giữa trang Admin và Máy trộn đề.");
    },
    onError: (err) => toast.fromError(err, "Chưa lưu được cấu hình"),
  });

  const grantShuffleCredits = useMutation({
    mutationFn: async () => {
      const r = await fetch("/api/docx-shuffle/admin/grant-credits", {
        method: "POST",
        headers: { "content-type": "application/json", ...shuffleAuthHeaders() },
        body: JSON.stringify({
          email: grantTeacherEmail.trim(),
          delta: Math.round(Number(grantTeacherDelta) || 0),
        }),
      });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(json?.error || `Lỗi (${r.status})`);
      return json as { email: string; credits: number };
    },
    onSuccess: async (res) => {
      setGrantTeacherEmail("");
      await queryClient.invalidateQueries({ queryKey: ["docx-shuffle-admin-overview"] });
      toast.success("Đã điều chỉnh lượt trộn", `${res.email} hiện còn ${res.credits} lượt.`);
    },
    onError: (err) => toast.fromError(err, "Chưa cập nhật được lượt giáo viên"),
  });

  const markShufflePaid = useMutation({
    mutationFn: async (orderCode: string) => {
      const r = await fetch("/api/docx-shuffle/admin/mark-paid", {
        method: "POST",
        headers: { "content-type": "application/json", ...shuffleAuthHeaders() },
        body: JSON.stringify({ orderCode }),
      });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(json?.error || `Lỗi (${r.status})`);
      return json;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["docx-shuffle-admin-overview"] });
      toast.success("Đã xác nhận đã thu", "Đã cộng lượt trộn cho giáo viên.");
    },
    onError: (err) => toast.fromError(err, "Chưa xác nhận được đơn nạp lượt"),
  });

  const plusOrders = plusOverview.data?.orders ?? [];
  const shuffleOrders = shuffleOverview.data?.orders ?? [];
  const sepayLogs = shuffleOverview.data?.sepayLogs ?? [];

  // 3) Dữ liệu Mã giảm giá & Đại sứ Giáo viên (Phase 2)
  const promosQuery = useQuery({
    queryKey: ["promo-codes-admin"],
    queryFn: () => api.listPromoCodesAdmin({}),
    enabled: tab === "promo_codes",
    retry: false,
  });
  const [promoCodeInput, setPromoCodeInput] = useState("");
  const [promoLabelInput, setPromoLabelInput] = useState("");
  const [promoKind, setPromoKind] = useState<"percent" | "fixed_vnd">("percent");
  const [promoValue, setPromoValue] = useState("20");
  const [promoMaxDiscount, setPromoMaxDiscount] = useState("");
  const [promoScope, setPromoScope] = useState<"all" | "student_plus" | "course" | "shuffle">("all");
  const [promoMaxUses, setPromoMaxUses] = useState("");
  const [promoTeacherEmail, setPromoTeacherEmail] = useState("");
  const [promoRewardCredits, setPromoRewardCredits] = useState("2");
  const [promoCommissionPct, setPromoCommissionPct] = useState("0");

  const savePromo = useMutation({
    mutationFn: () =>
      api.savePromoCodeAdmin({
        code: promoCodeInput.trim(),
        label: promoLabelInput.trim() || undefined,
        discountKind: promoKind,
        discountValue: Math.max(1, Math.round(Number(promoValue) || 10)),
        maxDiscountVnd: promoMaxDiscount.trim() ? Math.max(1000, Math.round(Number(promoMaxDiscount) || 0)) : null,
        applicableScopes: promoScope,
        maxUses: promoMaxUses.trim() ? Math.max(1, Math.round(Number(promoMaxUses) || 1)) : null,
        affiliateTeacherEmail: promoTeacherEmail.trim() || undefined,
        rewardTeacherCredits: Math.max(0, Math.round(Number(promoRewardCredits) || 0)),
        rewardCommissionPercent: Math.max(0, Math.round(Number(promoCommissionPct) || 0)),
        enabled: true,
      }),
    onSuccess: async (res) => {
      setPromoCodeInput("");
      setPromoLabelInput("");
      await queryClient.invalidateQueries({ queryKey: ["promo-codes-admin"] });
      toast.success("Đã lưu mã giảm giá", `Mã ${res.promo.code} đã sẵn sàng áp dụng.`);
    },
    onError: (err) => toast.fromError(err, "Chưa lưu được mã giảm giá"),
  });

  const togglePromo = useMutation({
    mutationFn: (args: { id: number; enabled: boolean }) => api.togglePromoCodeAdmin(args),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["promo-codes-admin"] });
    },
    onError: (err) => toast.fromError(err, "Chưa đổi được trạng thái mã"),
  });

  return (
    <div className="billing-admin-center">
      <nav className="bank-tabs billing-admin-tabs" role="tablist" aria-label="Trung tâm Quản trị Thu phí">
        {BILLING_ADMIN_TABS.map((item) => {
          const count =
            item.id === "student_plus"
              ? plusOrders.length
              : item.id === "teacher_shuffle"
                ? shuffleOrders.length
                : item.id === "course_orders"
                  ? courseOrdersCount
                  : item.id === "sepay_logs"
                    ? sepayLogs.length
                    : null;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              data-billing-tab={item.id}
              aria-selected={tab === item.id}
              className={tab === item.id ? "active" : ""}
              onClick={() => setTab(item.id)}
            >
              {item.icon ? `${item.icon} ` : ""}
              {item.label}
              {count !== null ? ` (${count})` : ""}
            </button>
          );
        })}
      </nav>
      {tab === "showroom" ? (
        <div className="data-panel billing-card">
          <ShowroomAdminTab />
        </div>
      ) : null}

      {/* ===== TAB 0: PHÁP LÝ & CÔNG TẮC BÁN HÀNG ===== */}
      {tab === "compliance" ? (
        complianceQuery.isPending ? (
          <div className="loading">Đang tải cấu hình Pháp lý &amp; Thương mại…</div>
        ) : complianceQuery.error ? (
          <p className="error">{formatActionError(complianceQuery.error)}</p>
        ) : (
          <div className="billing-tab-stack">
            {/* KHỐI 1: CÔNG TẮC TỔNG 3 CHẾ ĐỘ BÁN HÀNG */}
            <div className="data-panel billing-card">
              <div className="billing-card-head">
                <h3>1. Công tắc tổng 3 chế độ bán hàng (1 chạm đổi toàn hệ thống)</h3>
                <span className="compliance-mode-pill" data-mode={commerceMode}>
                  {commerceMode === "live"
                    ? "🟢 LIVE"
                    : commerceMode === "review"
                      ? "🟡 REVIEW BCT"
                      : "🔴 HIDDEN"}
                </span>
              </div>
              <div className="compliance-mode-grid" role="radiogroup" aria-label="Chế độ bán hàng toàn hệ thống">
                {(
                  [
                    {
                      mode: "live" as const,
                      title: "🟢 Mở bán chính thức (LIVE)",
                      desc: "Hiện đầy đủ Bảng giá, cho đặt gói và tạo mã thanh toán SePay / VietQR bình thường.",
                    },
                    {
                      mode: "review" as const,
                      title: "🟡 Chờ thẩm định Bộ Công Thương (REVIEW)",
                      desc: "Vẫn hiện đầy đủ Bảng giá, Chân trang, 5 Chính sách, nút Đặt mua & ô đồng ý dữ liệu cá nhân để chuyên viên thẩm định; NHƯNG chặn tạo mã QR / thu tiền thật ở cả Frontend lẫn Backend. Học sinh & giáo viên dùng miễn phí.",
                    },
                    {
                      mode: "hidden" as const,
                      title: "🔴 Ẩn sạch toàn bộ bán hàng (HIDDEN)",
                      desc: "Ẩn 100% đường dẫn Bảng giá, nút Nâng cấp Plus, mục Mua gói/Khóa học trả phí trên toàn giao diện và khóa toàn bộ API tạo đơn hàng ở Backend.",
                    },
                  ]
                ).map((item) => {
                  const active = commerceMode === item.mode;
                  return (
                    <button
                      key={item.mode}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={saveCompliance.isPending}
                      className={`compliance-mode-card${active ? " active" : ""}`}
                      data-mode={item.mode}
                      onClick={() => {
                        if (item.mode === "live") {
                          const missing = computeMissingLiveFields();
                          if (missing.length > 0) {
                            // Giữ nguyên chế độ cũ, hiện ngay khung cảnh báo đỏ bên dưới nút và vẫn gọi Backend trả 422 đồng bộ.
                            setLiveMissingFields(missing);
                            setLiveBlockError(
                              `Chưa thể bật chế độ LIVE vì còn thiếu ở Mục 3: ${missing.join(", ")}.`,
                            );
                          } else {
                            setLiveMissingFields([]);
                            setLiveBlockError("");
                          }
                          saveCompliance.mutate({ commerceMode: "live" });
                          return;
                        }
                        setLiveMissingFields([]);
                        setLiveBlockError("");
                        saveCompliance.mutate({ commerceMode: item.mode });
                      }}
                    >
                      <strong>{typeof item.title === "string" && (item.title.includes("$") || item.title.includes("\\")) ? <MathText>{item.title}</MathText> : item.title}</strong>
                      <span>{item.desc}</span>
                    </button>
                  );
                })}
              </div>

              {liveMissingFields.length > 0 || liveBlockError ? (
                <div className="compliance-live-error-box" role="alert" data-live-missing-alert="true">
                  <strong>⚠️ Chưa thể chuyển sang chế độ LIVE (Mở thu tiền thật)</strong>
                  <p>
                    {liveMissingFields.length > 0
                      ? 'Vui lòng điền đầy đủ (không bỏ trống và không còn chữ giữ chỗ "Đang cập nhật") các mục ở Mục 3 bên dưới:'
                      : liveBlockError}
                  </p>
                  {liveMissingFields.length > 0 ? (
                    <ul>
                      {liveMissingFields.map((label) => (
                        <li key={label}>{label}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}

              <div className="compliance-preview-links">
                <span>Kiểm tra nhanh trang công khai:</span>
                <a href="/bang-gia" target="_blank" rel="noreferrer">/bang-gia</a>
                <a href="/chinh-sach/bao-mat-du-lieu" target="_blank" rel="noreferrer">Bảo mật dữ liệu</a>
                <a href="/chinh-sach/dieu-khoan-giao-dich" target="_blank" rel="noreferrer">Điều khoản giao dịch</a>
                <a href="/chinh-sach/thanh-toan" target="_blank" rel="noreferrer">Thanh toán</a>
                <a href="/chinh-sach/hoan-tien-huy-goi" target="_blank" rel="noreferrer">Hoàn tiền &amp; hủy gói</a>
                <a href="/chinh-sach/giai-quyet-khieu-nai" target="_blank" rel="noreferrer">Giải quyết khiếu nại</a>
              </div>
            </div>

            {/* KHỐI 2: 3 CÔNG TẮC CON */}
            <div className="data-panel billing-card">
              <h3>2. Công tắc con bật / tắt mở bán từng nhóm sản phẩm</h3>
              <div className="billing-switches">
                <label className="billing-switch-row">
                  <input
                    type="checkbox"
                    checked={enableStudentPlusSales}
                    disabled={saveCompliance.isPending}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setEnableStudentPlusSales(next);
                      saveCompliance.mutate({ enableStudentPlusSales: next });
                    }}
                  />
                  <span>Mở bán Gói Học Tốt Plus (Học sinh)</span>
                </label>
                <label className="billing-switch-row">
                  <input
                    type="checkbox"
                    checked={enableTeacherPlanSales}
                    disabled={saveCompliance.isPending}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setEnableTeacherPlanSales(next);
                      saveCompliance.mutate({ enableTeacherPlanSales: next });
                    }}
                  />
                  <span>Mở bán Gói Công cụ &amp; Lượt trộn đề (Giáo viên)</span>
                </label>
                <label className="billing-switch-row">
                  <input
                    type="checkbox"
                    checked={enableCourseSales}
                    disabled={saveCompliance.isPending}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setEnableCourseSales(next);
                      saveCompliance.mutate({ enableCourseSales: next });
                    }}
                  />
                  <span>Mở bán Khóa học trực tuyến</span>
                </label>
              </div>
            </div>

            {/* KHỐI 2B: MÁY TÍNH CASIO ẢO ĐÔI (580VN X & 880BTG) */}
            <div className="data-panel billing-card">
              <div className="billing-card-head">
                <h3>🧮 Máy tính Casio ảo (fx-580VN X &amp; fx-880BTG)</h3>
                <span
                  className="compliance-mode-pill"
                  data-mode={enableCasioEmulator ? "live" : "review"}
                >
                  {enableCasioEmulator
                    ? "🟢 Đang bật cho học sinh & giáo viên"
                    : "🔴 Đang tắt (đã khóa cả /casio-proxy/*)"}
                </span>
              </div>
              <p className="form-note">
                Máy tính Casio ảo chạy trực tiếp trong ngăn kéo cùng màn hình qua cổng <code>/casio-proxy/580/</code> &amp; <code>/casio-proxy/880/</code> (lưu đệm ổ đĩa, gắn <code>X-Robots-Tag: noindex, nofollow, noarchive</code>). Công tắc này hoạt động <b>độc lập hoàn toàn</b> với Chế độ Thương mại — khi tắt sẽ ẩn nút trên giao diện và khóa cả đường dẫn proxy ngay lập tức.
              </p>
              <div className="billing-switches">
                <label className="billing-switch-row">
                  <input
                    type="checkbox"
                    checked={enableCasioEmulator}
                    disabled={saveCompliance.isPending}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setEnableCasioEmulator(next);
                      saveCompliance.mutate({ enableCasioEmulator: next });
                    }}
                  />
                  <span>Bật Máy tính Casio ảo đôi (fx-580VN X &amp; fx-880BTG) trên toàn hệ thống</span>
                </label>
              </div>
              <div className="row-actions" style={{ marginTop: 10 }}>
                <button
                  type="button"
                  className="secondary"
                  disabled={prewarmCasio.isPending}
                  onClick={() => prewarmCasio.mutate()}
                >
                  {prewarmCasio.isPending
                    ? "⏳ Đang cào & lưu đệm 2 máy Casio…"
                    : "🔄 Làm mới & Tải sẵn bộ đệm Casio (Pre-warm Cache)"}
                </button>
              </div>
              {casioWarmSummary ? (
                <p className="gate-note" style={{ marginTop: 8 }}>
                  ✓ {casioWarmSummary}
                </p>
              ) : null}
              <div style={{ marginTop: 14 }}>
                <b>Bài tập nền Casio SGK trên Mặt tiền /luyen-bam-may</b>
                <p className="form-note" style={{ margin: "4px 0 8px" }}>
                  Bật/tắt từng bài để quyết định bài nào học sinh thấy ở phòng Luyện bấm máy. Tắt không xóa bài khỏi ngân hàng.
                </p>
                {casioSkillsQuery.isLoading ? (
                  <p className="form-note">Đang tải danh sách bài nền…</p>
                ) : (casioSkillsQuery.data?.skills ?? []).length === 0 ? (
                  <p className="form-note">Chưa nạp bài nền Casio nào.</p>
                ) : (
                  <div className="billing-switches">
                    {(casioSkillsQuery.data?.skills ?? []).map((skill) => (
                      <label key={skill.skillCode} className="billing-switch-row">
                        <input
                          type="checkbox"
                          checked={skill.storefrontFeatured}
                          disabled={setCasioStorefront.isPending}
                          onChange={(e) =>
                            setCasioStorefront.mutate({ skillCode: skill.skillCode, featured: e.target.checked })
                          }
                        />
                        <span>
                          Toán {skill.grade} · {skill.lessonTitle}
                          {skill.certaintyLevel === "heuristic_warning" ? " ⚠️" : ""}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* KHỐI 3: THÔNG TIN GPKD, NGÂN HÀNG SEPAY & LOGO BCT */}
            <div className="data-panel billing-card">
              <h3>3. Hồ sơ Pháp nhân GPKD, Tài khoản SePay &amp; Logo Bộ Công Thương</h3>
              <p className="form-note">
                Thông tin tại đây tự động hiển thị đồng bộ ở Chân trang pháp lý, Trang Bảng giá và cả 5 trang Chính sách.
              </p>

              <div className="compliance-form-grid">
                <label>
                  <span>Loại hình chủ thể</span>
                  <select
                    value={entityType}
                    onChange={(e) =>
                      setEntityType(e.target.value === "Doanh nghiệp" ? "Doanh nghiệp" : "Hộ kinh doanh")
                    }
                  >
                    <option value="Hộ kinh doanh">Hộ kinh doanh</option>
                    <option value="Doanh nghiệp">Doanh nghiệp</option>
                  </select>
                </label>
                <label>
                  <span>Tên đầy đủ trên Giấy chứng nhận ĐKKD</span>
                  <input
                    value={legalName}
                    onChange={(e) => setLegalName(e.target.value)}
                    placeholder="VD: HỘ KINH DOANH HỌC GÌ HỌC ĐI"
                  />
                </label>
                <label>
                  <span>Số Giấy chứng nhận ĐKKD / ĐKDN</span>
                  <input
                    value={registrationNumber}
                    onChange={(e) => setRegistrationNumber(e.target.value)}
                    placeholder="VD: 45A8012345"
                  />
                </label>
                <label>
                  <span>Mã số thuế</span>
                  <input
                    value={taxCode}
                    onChange={(e) => setTaxCode(e.target.value)}
                    placeholder="VD: 3901234567"
                  />
                </label>
                <label>
                  <span>Ngày cấp GPKD</span>
                  <input
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    placeholder="VD: 15/06/2026"
                  />
                </label>
                <label>
                  <span>Nơi cấp GPKD</span>
                  <input
                    value={issuedBy}
                    onChange={(e) => setIssuedBy(e.target.value)}
                    placeholder="VD: Phòng Tài chính – Kế hoạch TP. Tây Ninh"
                  />
                </label>
                <label className="compliance-field-wide">
                  <span>Địa chỉ trụ sở theo ĐKKD</span>
                  <input
                    value={registeredAddress}
                    onChange={(e) => setRegisteredAddress(e.target.value)}
                    placeholder="Số nhà, đường, phường/xã, tỉnh/thành phố đúng trên GPKD"
                  />
                </label>
                <label>
                  <span>Người đại diện / Chịu trách nhiệm quản lý</span>
                  <input
                    value={representativeName}
                    onChange={(e) => setRepresentativeName(e.target.value)}
                    placeholder="Họ tên đầy đủ"
                  />
                </label>
                <label>
                  <span>Chức danh</span>
                  <input
                    value={representativeTitle}
                    onChange={(e) => setRepresentativeTitle(e.target.value)}
                    placeholder="Chủ hộ kinh doanh / Giám đốc"
                  />
                </label>
                <label>
                  <span>Điện thoại hỗ trợ &amp; khiếu nại</span>
                  <input
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="VD: 09xx xxx xxx"
                  />
                </label>
                <label>
                  <span>Email hỗ trợ &amp; bảo vệ dữ liệu cá nhân</span>
                  <input
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="VD: hotro@hocgihocdi.online"
                  />
                </label>
                <label className="compliance-field-wide">
                  <span>Công bố hạ tầng lưu trữ / máy chủ</span>
                  <input
                    value={hostingDisclosure}
                    onChange={(e) => setHostingDisclosure(e.target.value)}
                    placeholder="Máy chủ tự quản lý kết nối qua hạ tầng Cloudflare"
                  />
                </label>
              </div>

              <h4 className="compliance-subhead">Tài khoản ngân hàng nhận thanh toán SePay (hiển thị trên Chính sách thanh toán)</h4>
              <p className="compliance-warning-note">
                ⚠️ Lưu ý thẩm định: Chủ tài khoản ngân hàng nhận thanh toán PHẢI trùng khớp với chủ thể đứng tên trên Giấy chứng nhận ĐKKD / Hộ kinh doanh ở trên.
              </p>
              <div className="compliance-form-grid">
                <label>
                  <span>Ngân hàng Napas (tự đồng bộ VietQR)</span>
                  <select
                    value={compBankBin}
                    onChange={(e) => {
                      const nextBin = e.target.value;
                      setCompBankBin(nextBin);
                      const picked = (bankSettingsQuery.data?.banks ?? []).find((b) => b.bin === nextBin);
                      if (picked) setCompBankName(picked.name);
                    }}
                  >
                    <option value="">-- Chọn ngân hàng Napas --</option>
                    {(bankSettingsQuery.data?.banks ?? []).map((b) => (
                      <option key={b.bin} value={b.bin}>
                        {b.name} ({b.bin})
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Tên hiển thị ngân hàng</span>
                  <input
                    value={compBankName}
                    onChange={(e) => setCompBankName(e.target.value)}
                    placeholder="VD: MB Bank / Vietcombank"
                  />
                </label>
                <label>
                  <span>Chi nhánh (nếu có)</span>
                  <input
                    value={compBankBranch}
                    onChange={(e) => setCompBankBranch(e.target.value)}
                    placeholder="VD: Chi nhánh Tây Ninh"
                  />
                </label>
                <label>
                  <span>Số tài khoản</span>
                  <input
                    value={compBankAccountNumber}
                    onChange={(e) => setCompBankAccountNumber(e.target.value)}
                    placeholder="Số tài khoản nhận chuyển khoản VietQR / SePay"
                  />
                </label>
                <label>
                  <span>Chủ tài khoản (trùng chủ thể GPKD)</span>
                  <input
                    value={compBankAccountHolder}
                    onChange={(e) => setCompBankAccountHolder(e.target.value)}
                    placeholder="VD: HKD HOC GI HOC DI hoặc NGUYEN VAN A"
                  />
                </label>
              </div>

              <h4 className="compliance-subhead">Logo Xanh xác nhận Bộ Công Thương (online.gov.vn)</h4>
              <div className="billing-switches">
                <label className="billing-switch-row">
                  <input
                    type="checkbox"
                    checked={bctVerified}
                    onChange={(e) => setBctVerified(e.target.checked)}
                  />
                  <span>
                    Đã được Bộ Công Thương phê duyệt hồ sơ Thông báo TMĐT (chỉ bật khi đã có đường dẫn <code>online.gov.vn</code> chính chủ)
                  </span>
                </label>
              </div>
              <div className="compliance-form-grid">
                <label className="compliance-field-wide">
                  <span>Đường dẫn hồ sơ trên Cổng Bộ Công Thương (online.gov.vn)</span>
                  <input
                    value={bctProfileUrl}
                    onChange={(e) => setBctProfileUrl(e.target.value)}
                    placeholder="http://online.gov.vn/Home/WebDetails/..."
                  />
                </label>
                <label className="compliance-field-wide">
                  <span>Mã HTML Logo Xanh do online.gov.vn cấp (tùy chọn — hệ thống tự lọc an toàn)</span>
                  <textarea
                    rows={3}
                    value={bctCustomHtml}
                    onChange={(e) => setBctCustomHtml(e.target.value)}
                    placeholder='<a href="http://online.gov.vn/Home/WebDetails/..." target="_blank"><img src="..." alt="Đã thông báo Bộ Công Thương" /></a>'
                  />
                </label>
              </div>
              <p className="form-note">
                Hệ thống tuyệt đối không hiển thị ảnh logo Bộ Công Thương mẫu/giả khi chưa bật xác nhận hoặc chưa có đường dẫn <code>online.gov.vn</code> hợp lệ.
              </p>

              <div className="row-actions">
                <button
                  type="button"
                  className="primary"
                  disabled={saveCompliance.isPending}
                  onClick={() => saveCompliance.mutate(undefined)}
                >
                  {saveCompliance.isPending ? "Đang lưu…" : "Lưu toàn bộ cấu hình Pháp lý & Bán hàng"}
                </button>
              </div>
            </div>
          </div>
        )
      ) : null}

      {/* ===== TAB 1B: MÃ GIẢM GIÁ & ĐẠI SỨ GIÁO VIÊN ===== */}
      {tab === "promo_codes" ? (
        <div className="billing-tab-stack">
          <div className="data-panel billing-card">
            <h3>Tạo nhanh Mã giảm giá / Mã Đại sứ Giáo viên</h3>
            <p className="form-note">
              Học sinh có thể nhập mã hoặc mở link dạng <code>https://hocgihocdi.online/bang-gia?ref=MÃ_CỦA_THẦY</code>. Khi đơn chuyển sang <b>paid</b>, hệ thống tự cộng lượt trộn đề thưởng vào ví giáo viên đại sứ.
            </p>
            <div className="compliance-form-grid">
              <label>
                <span>Mã ưu đãi (3–24 ký tự không dấu)</span>
                <input
                  value={promoCodeInput}
                  onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                  placeholder="VD: KHAITRUONG30 hoặc THAYDONG20"
                />
              </label>
              <label>
                <span>Mô tả hiển thị cho người mua</span>
                <input
                  value={promoLabelInput}
                  onChange={(e) => setPromoLabelInput(e.target.value)}
                  placeholder="VD: Ưu đãi mùa thi giảm 20%"
                />
              </label>
              <label>
                <span>Kiểu giảm giá</span>
                <select value={promoKind} onChange={(e) => setPromoKind(e.target.value === "fixed_vnd" ? "fixed_vnd" : "percent")}>
                  <option value="percent">Giảm theo phần trăm (%)</option>
                  <option value="fixed_vnd">Giảm số tiền cố định (VNĐ)</option>
                </select>
              </label>
              <label>
                <span>{promoKind === "percent" ? "Mức giảm (1–90%)" : "Số tiền giảm (VNĐ)"}</span>
                <input type="number" min={1} value={promoValue} onChange={(e) => setPromoValue(e.target.value)} />
              </label>
              <label>
                <span>Trần giảm tối đa (VNĐ, để trống = không giới hạn)</span>
                <input type="number" min={0} step={1000} value={promoMaxDiscount} onChange={(e) => setPromoMaxDiscount(e.target.value)} placeholder="VD: 50000" />
              </label>
              <label>
                <span>Phạm vi áp dụng</span>
                <select value={promoScope} onChange={(e) => setPromoScope(e.target.value as "all" | "student_plus" | "course" | "shuffle")}>
                  <option value="all">Tất cả (Plus, Khóa học, Trộn đề)</option>
                  <option value="student_plus">Chỉ Học Tốt Plus</option>
                  <option value="course">Chỉ Khóa học / Bộ đề</option>
                  <option value="shuffle">Chỉ Trộn đề GV</option>
                </select>
              </label>
              <label>
                <span>Giới hạn tổng lượt (để trống = không giới hạn)</span>
                <input type="number" min={1} value={promoMaxUses} onChange={(e) => setPromoMaxUses(e.target.value)} placeholder="VD: 100" />
              </label>
              <label>
                <span>Email Giáo viên Đại sứ (nếu là mã giới thiệu)</span>
                <input type="email" value={promoTeacherEmail} onChange={(e) => setPromoTeacherEmail(e.target.value)} placeholder="email.giaovien@gmail.com" />
              </label>
              <label>
                <span>Thưởng lượt trộn đề / mỗi đơn paid</span>
                <input type="number" min={0} max={500} value={promoRewardCredits} onChange={(e) => setPromoRewardCredits(e.target.value)} />
              </label>
              <label>
                <span>% ghi nhận hoa hồng đối soát (0–50%)</span>
                <input type="number" min={0} max={50} value={promoCommissionPct} onChange={(e) => setPromoCommissionPct(e.target.value)} />
              </label>
            </div>
            <div className="row-actions" style={{ marginTop: 12 }}>
              <button
                type="button"
                className="primary"
                disabled={savePromo.isPending || promoCodeInput.trim().length < 3}
                onClick={() => savePromo.mutate()}
              >
                {savePromo.isPending ? "Đang lưu…" : "Lưu mã giảm giá"}
              </button>
            </div>
          </div>

          <div className="data-panel billing-card">
            <div className="billing-card-head">
              <h3>Danh sách mã &amp; Thống kê Đại sứ Giáo viên</h3>
              {promosQuery.data ? (
                <small>
                  Tổng {promosQuery.data.totals.totalRedemptions} đơn paid · Doanh thu{" "}
                  <b>{vnd.format(promosQuery.data.totals.totalRevenueVnd)}</b> · Đã thưởng{" "}
                  <b>{promosQuery.data.totals.totalRewardedCredits}</b> lượt trộn
                </small>
              ) : null}
            </div>
            {promosQuery.isPending ? (
              <p className="loading">Đang tải danh sách mã…</p>
            ) : promosQuery.error ? (
              <p className="error">{formatActionError(promosQuery.error)}</p>
            ) : (promosQuery.data?.promos ?? []).length === 0 ? (
              <p className="form-note">Chưa có mã giảm giá nào. Tạo mã đầu tiên ở khung phía trên.</p>
            ) : (
              <div className="billing-pkg-table-wrap">
                <table className="billing-pkg-table">
                  <thead>
                    <tr>
                      <th>Mã</th>
                      <th>Mức giảm</th>
                      <th>Phạm vi</th>
                      <th>Đã dùng</th>
                      <th>Đại sứ GV</th>
                      <th>Doanh thu / Thưởng</th>
                      <th>Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(promosQuery.data?.promos ?? []).map((p) => (
                      <tr key={p.id}>
                        <td>
                          <code>{p.code}</code>
                          {p.label ? <div style={{ fontSize: "0.82em", opacity: 0.78 }}>{p.label}</div> : null}
                        </td>
                        <td>
                          {p.discountKind === "percent" ? `${p.discountValue}%` : vnd.format(p.discountValue)}
                          {p.maxDiscountVnd ? ` (tối đa ${vnd.format(p.maxDiscountVnd)})` : ""}
                        </td>
                        <td>{p.applicableScopes}</td>
                        <td>{p.usedCount}{p.maxUses ? ` / ${p.maxUses}` : ""}</td>
                        <td>
                          {p.affiliateTeacherId ? (
                            <span>{p.affiliateTeacherName || `GV #${p.affiliateTeacherId}`}<br /><small>{p.affiliateTeacherEmail}</small></span>
                          ) : "Hệ thống"}
                        </td>
                        <td>
                          <b>{vnd.format(p.totalRevenueVnd)}</b> ({p.paidOrdersCount} đơn)
                          {p.totalRewardedCredits > 0 ? <div style={{ fontSize: "0.82em" }}>+{p.totalRewardedCredits} lượt trộn</div> : null}
                          {p.totalCommissionVnd > 0 ? <div style={{ fontSize: "0.82em" }}>HH: {vnd.format(p.totalCommissionVnd)}</div> : null}
                        </td>
                        <td>
                          <button
                            type="button"
                            className={p.enabled ? "secondary" : "primary"}
                            disabled={togglePromo.isPending}
                            onClick={() => togglePromo.mutate({ id: p.id, enabled: !p.enabled })}
                          >
                            {p.enabled ? "Đang bật (Tắt)" : "Đang tắt (Bật)"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* ===== TAB 1: HỌC SINH PLUS ===== */}
      {tab === "student_plus" ? (
        plusOverview.isPending ? (
          <div className="loading">Đang tải cấu hình Học sinh Plus…</div>
        ) : plusOverview.error ? (
          <p className="error">{formatActionError(plusOverview.error)}</p>
        ) : (
          <div className="billing-tab-stack">
            <div className="data-panel billing-card">
              <h3>Công tắc &amp; Hạn mức Học Tốt Plus</h3>
              <div className="billing-switches">
                <label className="billing-switch-row">
                  <input
                    type="checkbox"
                    checked={plusBillingEnabled}
                    disabled={savePlusSettings.isPending}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setPlusBillingEnabled(next);
                      savePlusSettings.mutate({ billingEnabled: next });
                    }}
                  />
                  <span>Bật thu phí Gói Học Tốt Plus</span>
                </label>
                <label className="billing-switch-row">
                  <input
                    type="checkbox"
                    checked={plusAutoFreeEnrolled}
                    disabled={savePlusSettings.isPending}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setPlusAutoFreeEnrolled(next);
                      savePlusSettings.mutate({ autoFreeForEnrolled: next });
                    }}
                  />
                  <span>Miễn phí tự động Plus cho học sinh thuộc lớp của Admin</span>
                </label>
                <label className="billing-switch-row">
                  <input
                    type="checkbox"
                    checked={plusLockFormulas}
                    disabled={savePlusSettings.isPending}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setPlusLockFormulas(next);
                      savePlusSettings.mutate({ lockAdvancedFormulas: next });
                    }}
                  />
                  <span>Khóa tầng công thức Giải nhanh 9+ &amp; Tham số m với tài khoản miễn phí</span>
                </label>
                <label className="billing-switch-row">
                  <input
                    type="checkbox"
                    checked={plusLockCasio}
                    disabled={savePlusSettings.isPending}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setPlusLockCasio(next);
                      savePlusSettings.mutate({ lockAdvancedCasio: next });
                    }}
                  />
                  <span>Khóa chuyên đề Casio Thực chiến (tầng Plus) với tài khoản miễn phí</span>
                </label>
                <label className="billing-switch-row">
                  <input
                    type="checkbox"
                    checked={stepTutorEnabled}
                    disabled={savePlusSettings.isPending}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setStepTutorEnabled(next);
                      savePlusSettings.mutate({ stepTutorEnabled: next });
                    }}
                  />
                  <span>Bật Trợ giảng Hỏi sâu bài khó &amp; Video bài giải</span>
                </label>
              </div>

              <div className="billing-quota-grid">
                <label>
                  <span>Đề tự luyện miễn phí / ngày</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={freeExamsPerDay}
                    onChange={(e) => setFreeExamsPerDay(Math.max(0, Number(e.target.value) || 0))}
                  />
                </label>
                <label>
                  <span>Lời giải chi tiết miễn phí / ngày</span>
                  <input
                    type="number"
                    min={0}
                    max={200}
                    value={freeExplanationsPerDay}
                    onChange={(e) => setFreeExplanationsPerDay(Math.max(0, Number(e.target.value) || 0))}
                  />
                </label>
                <label>
                  <span>Lượt Gia sư AI miễn phí / ngày</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={freeAiTurnsPerDay}
                    onChange={(e) => setFreeAiTurnsPerDay(Math.max(0, Number(e.target.value) || 0))}
                  />
                </label>
                <label>
                  <span>Trần Gia sư AI gói Plus / ngày</span>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={plusAiTurnsPerDay}
                    onChange={(e) => setPlusAiTurnsPerDay(Math.max(1, Number(e.target.value) || 1))}
                  />
                </label>
                <label>
                  <span>Trần AI chấm tự luận Plus / ngày</span>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={plusEssayAiGradesPerDay}
                    onChange={(e) => setPlusEssayAiGradesPerDay(Math.max(1, Number(e.target.value) || 1))}
                  />
                </label>
                <label>
                  <span>Mức câu hiện nổi bật Hỏi sâu (1–4)</span>
                  <input
                    type="number"
                    min={1}
                    max={4}
                    value={stepTutorMinLevel}
                    onChange={(e) => setStepTutorMinLevel(Math.max(1, Math.min(4, Number(e.target.value) || 3)))}
                  />
                </label>
                <label>
                  <span>Câu hỏi sâu miễn phí / ngày</span>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={freeDeepQuestionsPerDay}
                    onChange={(e) => setFreeDeepQuestionsPerDay(Math.max(0, Number(e.target.value) || 0))}
                  />
                </label>
                <label>
                  <span>Câu hỏi sâu gói Plus / ngày</span>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={plusDeepQuestionsPerDay}
                    onChange={(e) => setPlusDeepQuestionsPerDay(Math.max(1, Number(e.target.value) || 1))}
                  />
                </label>
                <label>
                  <span>Số lượt hỏi-đáp tối đa / câu</span>
                  <input
                    type="number"
                    min={2}
                    max={20}
                    value={maxTurnsPerDeepQuestion}
                    onChange={(e) => setMaxTurnsPerDeepQuestion(Math.max(2, Math.min(20, Number(e.target.value) || 8)))}
                  />
                </label>
                <label>
                  <span>💬 Hỏi liền miễn phí / ngày</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={freeQuickAskDailyLimit}
                    onChange={(e) => setFreeQuickAskDailyLimit(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                  />
                </label>
                <label>
                  <span>💬 Trần Hỏi liền gói Plus / ngày</span>
                  <input
                    type="number"
                    min={1}
                    max={300}
                    value={plusQuickAskDailyLimit}
                    onChange={(e) => setPlusQuickAskDailyLimit(Math.max(1, Math.min(300, Number(e.target.value) || 1)))}
                  />
                </label>
                <label>
                  <span>🧮 Số chuyên đề Casio Plus mở thử miễn phí / ngày</span>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={freeCasioPlusUnlocksPerDay}
                    onChange={(e) => setFreeCasioPlusUnlocksPerDay(Math.max(0, Math.min(20, Number(e.target.value) || 0)))}
                  />
                </label>
              </div>

              <div className="row-actions">
                <button
                  type="button"
                  className="primary"
                  disabled={savePlusSettings.isPending}
                  onClick={() => savePlusSettings.mutate(undefined)}
                >
                  {savePlusSettings.isPending ? "Đang lưu…" : "Lưu cấu hình"}
                </button>
              </div>
            </div>

            <div className="data-panel billing-card">
              <div className="billing-card-head">
                <h3>Các Gói cước Học sinh Plus</h3>
                <div className="row-actions">
                  <button
                    type="button"
                    className="secondary"
                    onClick={() =>
                      setPlusPackages((prev) => [
                        ...prev,
                        {
                          id: `exam_only_${Date.now().toString(36).slice(-4)}`,
                          label: "Gói Luyện Đề Thuần",
                          days: 30,
                          amountVnd: 29000,
                          badge: "Tập trung giải đề",
                          enabled: true,
                          tier: "exam_only",
                        },
                      ])
                    }
                  >
                    + Thêm gói Luyện đề thuần
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() =>
                      setPlusPackages((prev) => [
                        ...prev,
                        {
                          id: `plus${Date.now().toString(36).slice(-4)}`,
                          label: "Gói Plus mới",
                          days: 30,
                          amountVnd: 59000,
                          badge: "",
                          enabled: true,
                          tier: "exam_pro",
                        },
                      ])
                    }
                  >
                    + Thêm gói mới
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      const reset = DEFAULT_STUDENT_PLUS_PKGS.map((p) => ({ ...p }));
                      setPlusPackages(reset);
                      savePlusSettings.mutate({ packages: reset });
                    }}
                  >
                    Khôi phục mặc định (39k / 119k / 199k)
                  </button>
                </div>
              </div>

              <div className="billing-pkg-table-wrap">
                <table className="billing-pkg-table">
                  <thead>
                    <tr>
                      <th>Tên gói</th>
                      <th>Tầng quyền lợi</th>
                      <th>Số ngày</th>
                      <th>Giá (VNĐ)</th>
                      <th>Nhãn nổi bật</th>
                      <th>Đang bán</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {plusPackages.map((pkg, idx) => (
                      <tr key={pkg.id}>
                        <td>
                          <input
                            value={pkg.label}
                            onChange={(e) =>
                              setPlusPackages((prev) =>
                                prev.map((p, i) => (i === idx ? { ...p, label: e.target.value } : p)),
                              )
                            }
                          />
                        </td>
                        <td>
                          <select
                            value={pkg.tier ?? (pkg.days <= 30 ? "exam_pro" : "self_paced_plus")}
                            onChange={(e) =>
                              setPlusPackages((prev) =>
                                prev.map((p, i) =>
                                  i === idx
                                    ? {
                                        ...p,
                                        tier: e.target.value as "exam_only" | "exam_pro" | "self_paced_plus",
                                      }
                                    : p,
                                ),
                              )
                            }
                          >
                            <option value="exam_only">Tầng 1: Luyện đề thuần</option>
                            <option value="exam_pro">Tầng 2: Luyện đề Pro</option>
                            <option value="self_paced_plus">Tầng 3: Tự học lộ trình Plus</option>
                          </select>
                        </td>
                        <td>
                          <input
                            type="number"
                            min={1}
                            max={3650}
                            style={{ width: 82 }}
                            value={pkg.days}
                            onChange={(e) =>
                              setPlusPackages((prev) =>
                                prev.map((p, i) =>
                                  i === idx ? { ...p, days: Math.max(1, Number(e.target.value) || 1) } : p,
                                ),
                              )
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min={1000}
                            step={1000}
                            style={{ width: 112 }}
                            value={pkg.amountVnd}
                            onChange={(e) =>
                              setPlusPackages((prev) =>
                                prev.map((p, i) =>
                                  i === idx
                                    ? { ...p, amountVnd: Math.max(1000, Number(e.target.value) || 1000) }
                                    : p,
                                ),
                              )
                            }
                          />
                        </td>
                        <td>
                          <input
                            value={pkg.badge}
                            placeholder="VD: Phổ biến"
                            onChange={(e) =>
                              setPlusPackages((prev) =>
                                prev.map((p, i) => (i === idx ? { ...p, badge: e.target.value } : p)),
                              )
                            }
                          />
                        </td>
                        <td style={{ textAlign: "center" }}>
                          <input
                            type="checkbox"
                            checked={pkg.enabled}
                            onChange={(e) =>
                              setPlusPackages((prev) =>
                                prev.map((p, i) => (i === idx ? { ...p, enabled: e.target.checked } : p)),
                              )
                            }
                          />
                        </td>
                        <td>
                          <button
                            type="button"
                            className="text-button danger-text"
                            disabled={plusPackages.length <= 1}
                            onClick={() => setPlusPackages((prev) => prev.filter((_, i) => i !== idx))}
                          >
                            Xóa
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="row-actions">
                <button
                  type="button"
                  className="primary"
                  disabled={savePlusSettings.isPending}
                  onClick={() => savePlusSettings.mutate(undefined)}
                >
                  {savePlusSettings.isPending ? "Đang lưu…" : "Lưu gói cước"}
                </button>
              </div>
            </div>

            <div className="data-panel billing-card">
              <h3>Cấp / Điều chỉnh ngày Plus thủ công</h3>
              <form
                className="billing-grant-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  grantPlusDays.mutate();
                }}
              >
                <input
                  type="email"
                  required
                  value={grantStudentEmail}
                  onChange={(e) => setGrantStudentEmail(e.target.value)}
                  placeholder="Email học sinh (vd: hocsinh@gmail.com)"
                />
                <input
                  type="number"
                  required
                  style={{ width: 120 }}
                  value={grantStudentDays}
                  onChange={(e) => setGrantStudentDays(e.target.value)}
                  placeholder="Số ngày (vd 14, -7)"
                />
                <button
                  type="submit"
                  className="primary"
                  disabled={grantPlusDays.isPending || !grantStudentEmail.trim()}
                >
                  {grantPlusDays.isPending ? "Đang áp dụng…" : "Áp dụng"}
                </button>
              </form>
            </div>

            <div className="data-panel billing-card">
              <h3>
                Đơn mua Gói Học sinh Plus ({plusOrders.length}) · Đang hoạt động:{" "}
                {plusOverview.data?.stats.activeSubscriptionsCount ?? 0}
              </h3>
              {plusOrders.length === 0 ? (
                <p className="form-note">Chưa có đơn mua Học sinh Plus nào.</p>
              ) : (
                <div className="order-list">
                  {plusOrders.map((ord) => (
                    <article key={ord.id}>
                      <div>
                        <span>
                          #{ord.id} · {new Date(ord.createdAt).toLocaleString("vi-VN")} · Mã đơn{" "}
                          <code>{ord.orderCode}</code>
                        </span>
                        <h3>
                          {ord.studentName || `HS #${ord.studentId}`}
                          {ord.studentEmail ? ` (${ord.studentEmail})` : ""}
                        </h3>
                        <p>
                          {ord.packageLabel} (+{ord.durationDays} ngày)
                        </p>
                      </div>
                      <div>
                        <strong>{vnd.format(ord.amountVnd)}</strong>
                      </div>
                      <div>
                        {ord.status === "paid" ? (
                          <span className="paid">
                            Đã thanh toán
                            {ord.paidVia === "sepay" || ord.paidVia === "sepay_pg"
                              ? " · tự động (SePay)"
                              : " · xác nhận tay"}
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="primary"
                            disabled={markPlusOrderPaid.isPending}
                            onClick={() => markPlusOrderPaid.mutate(ord.orderCode)}
                          >
                            Xác nhận đã thu
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>
        )
      ) : null}

      {/* ===== TAB 2: TRỘN ĐỀ GIÁO VIÊN ===== */}
      {tab === "teacher_shuffle" ? (
        shuffleOverview.isPending ? (
          <div className="loading">Đang tải cấu hình Trộn đề…</div>
        ) : shuffleOverview.error ? (
          <p className="error">{formatActionError(shuffleOverview.error)}</p>
        ) : (
          <div className="billing-tab-stack">
            <div className="data-panel billing-card">
              <h3>Cấu hình thu phí Trộn đề Giáo viên</h3>
              <label className="billing-switch-row">
                <input
                  type="checkbox"
                  checked={shBillingEnabled}
                  disabled={saveShuffleSettings.isPending}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setShBillingEnabled(next);
                    saveShuffleSettings.mutate({ billingEnabled: next });
                  }}
                />
                <span>Bật thu phí theo lượt tải Trộn đề (.docx / .tex / .zip)</span>
              </label>

              <div className="billing-quota-grid">
                <label>
                  <span>Lượt tặng khi đăng ký</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={shFreeCredits}
                    onChange={(e) => setShFreeCredits(Math.max(0, Number(e.target.value) || 0))}
                  />
                </label>
                <label>
                  <span>Số mã đề tối đa (Free)</span>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={shFreeMaxVer}
                    onChange={(e) => setShFreeMaxVer(Math.max(1, Number(e.target.value) || 1))}
                  />
                </label>
                <label>
                  <span>Số mã đề tối đa (Trả phí)</span>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={shPaidMaxVer}
                    onChange={(e) => setShPaidMaxVer(Math.max(1, Number(e.target.value) || 1))}
                  />
                </label>
              </div>

              <div className="billing-pkg-table-wrap">
                <table className="billing-pkg-table">
                  <thead>
                    <tr>
                      <th>Tên gói nạp lượt</th>
                      <th>Số lượt</th>
                      <th>Giá (VNĐ)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shPackages.map((pkg, idx) => (
                      <tr key={pkg.id}>
                        <td>
                          <input
                            value={pkg.label}
                            onChange={(e) =>
                              setShPackages((prev) =>
                                prev.map((p, i) => (i === idx ? { ...p, label: e.target.value } : p)),
                              )
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min={1}
                            style={{ width: 90 }}
                            value={pkg.credits}
                            onChange={(e) =>
                              setShPackages((prev) =>
                                prev.map((p, i) =>
                                  i === idx ? { ...p, credits: Math.max(1, Number(e.target.value) || 1) } : p,
                                ),
                              )
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min={1000}
                            step={1000}
                            style={{ width: 120 }}
                            value={pkg.amountVnd}
                            onChange={(e) =>
                              setShPackages((prev) =>
                                prev.map((p, i) =>
                                  i === idx
                                    ? { ...p, amountVnd: Math.max(1000, Number(e.target.value) || 1000) }
                                    : p,
                                ),
                              )
                            }
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="row-actions">
                <button
                  type="button"
                  className="primary"
                  disabled={saveShuffleSettings.isPending}
                  onClick={() =>
                    saveShuffleSettings.mutate({
                      billingEnabled: shBillingEnabled,
                      freeCreditsOnSignup: shFreeCredits,
                      freeMaxVersions: shFreeMaxVer,
                      paidMaxVersions: shPaidMaxVer,
                      packages: shPackages,
                    })
                  }
                >
                  {saveShuffleSettings.isPending ? "Đang lưu…" : "Lưu cấu hình Trộn đề"}
                </button>
              </div>
            </div>

            <div className="data-panel billing-card">
              <h3>Cộng / Trừ lượt trộn theo email giáo viên</h3>
              <form
                className="billing-grant-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  grantShuffleCredits.mutate();
                }}
              >
                <input
                  type="email"
                  required
                  value={grantTeacherEmail}
                  onChange={(e) => setGrantTeacherEmail(e.target.value)}
                  placeholder="Email giáo viên"
                />
                <input
                  type="number"
                  required
                  style={{ width: 120 }}
                  value={grantTeacherDelta}
                  onChange={(e) => setGrantTeacherDelta(e.target.value)}
                  placeholder="Số lượt (vd 10, -2)"
                />
                <button
                  type="submit"
                  className="primary"
                  disabled={grantShuffleCredits.isPending || !grantTeacherEmail.trim()}
                >
                  {grantShuffleCredits.isPending ? "Đang áp dụng…" : "Áp dụng"}
                </button>
              </form>
            </div>

            <div className="data-panel billing-card">
              <h3>Đơn nạp lượt Trộn đề ({shuffleOrders.length})</h3>
              {shuffleOrders.length === 0 ? (
                <p className="form-note">Chưa có đơn nạp lượt Trộn đề nào.</p>
              ) : (
                <div className="order-list">
                  {shuffleOrders.map((ord) => (
                    <article key={ord.id}>
                      <div>
                        <span>
                          #{ord.id} · {new Date(ord.createdAt).toLocaleString("vi-VN")} · Mã đơn{" "}
                          <code>{ord.orderCode}</code>
                        </span>
                        <h3>{ord.teacherEmail}</h3>
                        <p>Gói +{ord.credits} lượt trộn</p>
                      </div>
                      <div>
                        <strong>{vnd.format(ord.amountVnd)}</strong>
                      </div>
                      <div>
                        {ord.status === "paid" ? (
                          <span className="paid">
                            Đã thanh toán
                            {ord.paidVia === "sepay" || ord.paidVia === "sepay_pg"
                              ? " · tự động (SePay)"
                              : " · xác nhận tay"}
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="primary"
                            disabled={markShufflePaid.isPending}
                            onClick={() => markShufflePaid.mutate(ord.orderCode)}
                          >
                            Xác nhận đã thu
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>
        )
      ) : null}

      {/* ===== TAB 3: ĐƠN KHÓA HỌC ===== */}
      {tab === "course_orders" ? (
        <div className="billing-tab-stack">
          <div className="data-panel billing-card">
            <label className="billing-switch-row">
              <input
                type="checkbox"
                checked={shuffleOverview.data?.settings.courseSalesEnabled !== false}
                disabled={saveShuffleSettings.isPending}
                onChange={(e) => saveShuffleSettings.mutate({ courseSalesEnabled: e.target.checked })}
              />
              <span>Mở nhận đơn đăng ký mua khóa học mới</span>
            </label>
          </div>
          {courseOrdersNode}
        </div>
      ) : null}

      {/* ===== TAB 4: BẢNG ĐÈN TÍN HIỆU SEPAY · TRANG QR RIÊNG · GMAIL & NHẬT KÝ FORENSIC V3.6 ===== */}
      {tab === "sepay_logs" ? (
        <div className="billing-tab-stack">
          {void [pgEnv, setPgEnv, pgMerchantId, setPgMerchantId, pgSecretKey, setPgSecretKey, sepayLogs, saveShuffleSettings, shuffleOverview]}
          {bankSettingsNode}
          <AdminSepayAndEmailControlCenterV36 />
        </div>
      ) : null}
    </div>
  );
}
