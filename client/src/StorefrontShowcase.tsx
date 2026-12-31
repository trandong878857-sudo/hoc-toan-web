import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { lazyWithChunkRecovery } from "./lazyWithChunkRecovery";
import {
  PersonalDataConsentCheckbox,
  REVIEW_BLOCK_FALLBACK_MESSAGE,
  usePublicComplianceConfig,
} from "./LegalFooter";
import { MathText, stripDuplicateOptionLabel } from "./MathText";
import { CANONICAL_EXAM_TYPE_LABEL_BY_GROUP, canonicalExamTypeGroup } from "./examTypeTaxonomy";
import { isNativeApp } from "./nativeApp";
import { QrCodeImage } from "./QrCode";
import { useStorefrontUiConfigV35 } from "./storefrontUiConfigV35";
import { useSiteContent } from "./SiteBlocks";
import { buildCourseSharePath, isCourseShareEnabledClientW7 } from "./sharedFrameRoute";
import { formatActionError, toast } from "./Toast";
import { StorefrontInstantVideoSearchV52 } from "./GrowthFlywheelV52";
import { StorefrontGrowthActionStripV53 } from "./UnifiedGrowthV53";
import { useEscapeDismiss } from "./useEscapeDismiss";

function copyCourseShareLinkW7(courseId: number, title: string) {
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "https://hocgihocdi.online";
  const url = `${origin}${buildCourseSharePath(courseId, title)}`;
  try {
    void navigator.clipboard?.writeText(url);
    toast.success("Đã sao chép link chia sẻ khóa học", url);
  } catch {
    toast.info("Link chia sẻ khóa học", url);
  }
}

function copyBundleShareLinkW7(bundleId: number, title: string, fallbackCourseId?: number) {
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "https://hocgihocdi.online";
  const url = fallbackCourseId
    ? `${origin}${buildCourseSharePath(fallbackCourseId, title)}`
    : `${origin}/?combo=${encodeURIComponent(String(bundleId))}#sr-shelf-combos`;
  try {
    void navigator.clipboard?.writeText(url);
    toast.success("Đã sao chép link chia sẻ gói Combo", url);
  } catch {
    toast.info("Link chia sẻ gói Combo", url);
  }
}

const StudentQuickActivationCodeBox = lazyWithChunkRecovery(
  () => import("./OfflineClassAccessPanel").then((m) => ({ default: m.StudentQuickActivationCodeBox })),
  "Kích hoạt mã lớp học thêm",
);
const ShowroomQuickCheckoutModalV34 = lazyWithChunkRecovery(
  () => import("./CheckoutSepayV34").then((m) => ({ default: m.ShowroomQuickCheckoutModalV34 })),
  "Cổng thanh toán VietQR",
);
const AdminSovereignStudioV35 = lazyWithChunkRecovery(
  () => import("./AdminSovereignStudioV35").then((m) => ({ default: m.AdminSovereignStudioV35 })),
  "Quản Trị Toàn Trang",
);

const fmtVndPlain = (n: number) => `${Math.max(0, Math.round(n)).toLocaleString("vi-VN")}đ`;

const BUYER_EMAIL_CACHE_KEY = "ht-showroom-buyer-email";

type CourseTier = "basic" | "advanced";
type CompassGrade = "all" | "10" | "11" | "12";
type TargetFilter =
  | "all"
  | "sgk"
  | "tn_7plus"
  | "vact_20"
  | "hsca_10_10"
  | "dgnl_vact_hsca"
  | "sat_math";
type StorefrontTripwireTabKey = "tn" | "vact" | "hsca" | "sat" | "sgk";
type TripwireTargetKey = StorefrontTripwireTabKey | "toan_12" | "toan_11" | "toan_10";
function toStorefrontTabKey(k?: TripwireTargetKey | null): StorefrontTripwireTabKey {
  if (k === "tn" || k === "vact" || k === "hsca" || k === "sat" || k === "sgk") return k;
  return "sgk";
}

export interface ShowroomCourseCard {
  id: number;
  audienceText?: string;
  title: string;
  grade: string;
  description: string;
  productKind: "tripwire_pack" | "exam_pack" | "course_2tier";
  targetSegment: string;
  storefrontShelf: "none" | "tripwire" | "exam_10_10" | "sgk_sbt";
  badgeText: string;
  listPriceVnd: number;
  priceVnd: number;
  advancedPriceVnd: number;
  earlyUpgradeDiffVnd: number;
  lateUpgradeDiffVnd: number;
  earlyUpgradeDays: number;
  duoPriceVnd: number;
  status: "draft" | "published";
  originalExamCount: number;
  twinExamCount: number;
  lessonCount: number;
  enrolledTier: CourseTier | null;
}

export interface ShowroomBundleCard {
  id: number;
  slug: string;
  title: string;
  subtitle: string;
  badgeText: string;
  grade: string;
  listPriceVnd: number;
  priceVnd: number;
  grantPlusDays: number;
  isFeatured: boolean;
  status: "draft" | "published";
  items: Array<{ courseId: number; courseTitle: string; grantedTier: CourseTier }>;
}

type CheckoutTarget = {
  targetKind: "course" | "bundle";
  targetId: number;
  title: string;
  tier: CourseTier;
  orderPurpose: "new_purchase" | "tier_upgrade" | "bundle_purchase";
  duoAvailable: boolean;
  basePriceVnd: number;
  duoPriceVnd: number;
  gradeHint: string;
  tripwireTarget?: TripwireTargetKey;
};

const COMPASS_GRADES: Array<{ id: CompassGrade; label: string; sub: string }> = [
  { id: "all", label: "Tất cả khối", sub: "Lớp 10 · 11 · 12" },
  { id: "10", label: "Lớp 10", sub: "2K11 · Xây gốc SGK" },
  { id: "11", label: "Lớp 11", sub: "2K10 · Bứt phá & SAT" },
  { id: "12", label: "Lớp 12 / 2K9", sub: "TN · V-ACT · H-SCA" },
];

const COMPASS_GOALS: Array<{ id: TargetFilter; label: string; pillLabel: string }> = [
  { id: "all", label: "Xem toàn bộ các kệ", pillLabel: "Tất cả kệ hàng" },
  { id: "sgk", label: "🏫 Điểm cao Giữa kỳ & Học kỳ trên lớp", pillLabel: "🏫 Học kỳ & SGK 10–11–12" },
  { id: "tn_7plus", label: "🎓 Kho Đề Trường & Sở 2026–2027", pillLabel: "🎓 Tốt nghiệp THPT 2027" },
  { id: "vact_20", label: "🧭 V-ACT ĐHQG TP.HCM (20 đề)", pillLabel: "🧭 V-ACT ĐHQG (20 đề)" },
  { id: "hsca_10_10", label: "🏛️ Toán Chuyên Biệt H-SCA ĐHSP (20 đề)", pillLabel: "🏛️ H-SCA ĐHSP (20 đề)" },
  { id: "sat_math", label: "🌎 Digital SAT Math Quốc tế 750+", pillLabel: "🌎 Digital SAT Math" },
];

const TRIPWIRE_TARGETS: Record<
  StorefrontTripwireTabKey,
  {
    key: StorefrontTripwireTabKey;
    shortTab: string;
    badge: string;
    title: string;
    desc: string;
    unitText: string;
    gradeHint: string;
  }
> = {
  tn: {
    key: "tn",
    shortTab: "🎓 Tốt nghiệp THPT",
    badge: "KỲ THI TỐT NGHIỆP THPT 2027",
    title: "Vé Thi Thử 7 Ngày — Kho Đề Trường & Sở 2026–2027",
    desc: "Làm thử đề Trường & Sở năm học 2026–2027 bấm giờ 90 phút, xem lời giải và video câu hay bẫy, rồi luyện đề tương tự đổi số để chắc tay.",
    unitText: "9.750đ / đề · Hoàn 100% vào Ví",
    gradeHint: "12",
  },
  vact: {
    key: "vact",
    shortTab: "🧭 V-ACT ĐHQG-HCM",
    badge: "KỲ THI ĐGNL ĐHQG TP.HCM (V-ACT)",
    title: "Vé Thi Thử 7 Ngày — ĐGNL V-ACT ĐHQG TP.HCM (2 Đề 120 Câu Thật + 14 Video Toán · Logic · Số Liệu)",
    desc: "Thử sức đề V-ACT 120 câu / 150 phút thật trước khi mở trọn bộ 20 đề: kèm 14 video giảng chi tiết từng bước với hình vẽ và bảng biến thiên trực quan, giải cặn kẽ Toán tham số, Tư duy Logic và Phân tích Số liệu.",
    unitText: "19.500đ / đề 120 câu + 14 video",
    gradeHint: "12",
  },
  hsca: {
    key: "hsca",
    shortTab: "🏛️ H-SCA ĐHSP",
    badge: "MÔN TOÁN CHUYÊN BIỆT ĐHSP TP.HCM (H-SCA)",
    title: "Vé Thi Thử 7 Ngày — Toán Chuyên Biệt H-SCA ĐHSP TP.HCM (Đề 40 Câu + Video)",
    desc: "Dành riêng cho thí sinh xét ĐH Sư phạm TP.HCM: đúng đề Toán 40 câu 4 phần, kèm video, mẹo bấm máy tính và đề tương tự đổi số.",
    unitText: "Trọn 7 ngày · Hoàn 100% vào Ví",
    gradeHint: "12",
  },
  sat: {
    key: "sat",
    shortTab: "🌎 Digital SAT Math",
    badge: "CHỨNG CHỈ QUỐC TẾ DIGITAL SAT MATH",
    title: "Vé Thi Thử 7 Ngày — Digital SAT Math (Thi Máy Tính + Video)",
    desc: "Dành cho Lớp 11–12 săn điểm SAT Math: làm thử đề tiếng Anh trên máy tính, tích hợp Máy tính vẽ đồ thị SAT chuẩn Bluebook, xem video mẹo giải nhanh và luyện đề tương tự đổi số.",
    unitText: "Trọn 7 ngày · Hoàn 100% vào Ví",
    gradeHint: "11",
  },
  sgk: {
    key: "sgk",
    shortTab: "🏫 Học kỳ 10–11–12",
    badge: "ÔN GIỮA KỲ & HỌC KỲ TRÊN LỚP (TOÁN 10 · 11 · 12)",
    title: "Vé Học Thử 7 Ngày — Khóa Toán 10–11–12 Kết Nối Tri Thức",
    desc: "Dành cho học sinh Lớp 10, 11, 12 học chắc Sách giáo khoa & Chuyên đề: video từng bài, Tờ tóm tắt công thức 1 trang A4, chốt nhanh và bài tập tự chấm.",
    unitText: "Trọn 7 ngày · Hoàn 100% khi mở khóa năm",
    gradeHint: "10",
  },
};

const AUDIENCE_BY_SEGMENT: Record<string, string> = {
  tn_7plus:
    "Em học Lớp 12 và muốn luyện đúng đề Trường & Sở mới nhất suốt năm học 2026–2027, không phải mua lại mỗi đợt đề.",
  tn_85plus:
    "Em học Lớp 12 và muốn luyện đề mới của Trường & Sở suốt mùa thi.",
  vact_20:
    "Em dự thi Đánh Giá Năng Lực ĐHQG TP.HCM và cần luyện trọn 20 đề cho cả Đợt 1 lẫn Đợt 2.",
  dgnl_vact_hsca:
    "Thí sinh 2K9 xét tuyển các trường thành viên ĐHQG TP.HCM & hơn 100 trường Đại học phía Nam.",
  hsca_10_10:
    "Em dự thi môn Toán riêng của ĐH Sư phạm TP.HCM và cần luyện đúng đề 40 câu.",
  sat_math:
    "Em học Lớp 11 hoặc 12 và muốn săn điểm Digital SAT Math 750–800.",
  sgk_12:
    "Em học Lớp 12 và muốn học chắc Sách giáo khoa & Chuyên đề cả năm trên lớp.",
  sgk_11:
    "Em học Lớp 11 và muốn học chắc từng bài Sách giáo khoa & Chuyên đề cả năm.",
  sgk_10:
    "Em học Lớp 10 và muốn xây gốc chắc từ Sách giáo khoa & Chuyên đề cả năm.",
};

const SGK_STATS_BY_SEGMENT: Record<string, string> = {
  sgk_12: "32 bài học · Tờ tóm tắt công thức 1 trang A4 · Bài tập tự chấm & câu tương tự đổi số",
  sgk_11: "54 bài học · Tờ tóm tắt công thức 1 trang A4 · Bài tập tự chấm & câu tương tự đổi số",
  sgk_10: "44 bài học · Tờ tóm tắt công thức 1 trang A4 · Bài tập tự chấm & câu tương tự đổi số",
};

function readCachedBuyerEmail(): string {
  try {
    return window.localStorage.getItem(BUYER_EMAIL_CACHE_KEY) ?? "";
  } catch {
    return "";
  }
}

function saveCachedBuyerEmail(email: string): void {
  try {
    if (email) window.localStorage.setItem(BUYER_EMAIL_CACHE_KEY, email.trim().toLowerCase());
  } catch {}
}

function segmentBadgeTone(seg: string): string {
  if (seg === "tn_85plus") return "sr-badge-indigo";
  if (seg === "vact_20" || seg === "dgnl_vact_hsca") return "sr-badge-emerald";
  if (seg === "hsca_10_10") return "sr-badge-amber";
  if (seg === "sat_math") return "sr-badge-purple";
  if (seg.startsWith("sgk")) return "sr-badge-emerald";
  return "sr-badge-blue";
}

function cleanFreeExamTitleClient(raw: string): string {
  return String(raw ?? "")
    .replace(/^\s*\[?\s*(?:DĐGVT|DDGVT)\s*\d*\s*\]?\s*[-–—·:|]?\s*/i, "")
    .replace(/\s*[-–—·|]?\s*\bMã(?:\s*đề)?\s*\d{3,6}\b/gi, "")
    .replace(/\s*[—\-·|]\s*chưa rõ mã(?:\s*đề)?/gi, "")
    .replace(/\s*[—\-·|]\s*chưa rõ năm(?:\s*học)?/gi, "")
    .replace(/\(\s*chưa rõ[^)]*\)/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function StorefrontShowcase({
  accessCode,
  sessionToken,
  ownerPreview = false,
  onOpenCourse,
  onClaimedSession,
}: {
  accessCode?: string;
  sessionToken?: string;
  ownerPreview?: boolean;
  onOpenCourse?: (courseId: number) => void;
  onClaimedSession?: (token: string, courseId: number) => void;
}) {
  const compliance = usePublicComplianceConfig();
  const uiCfg = useStorefrontUiConfigV35().data;
  const siteContent = useSiteContent();
  const canonicalStats = siteContent.data?.stats;
  const commerceMode = compliance.data?.commerceMode ?? "review";
  const isReviewMode = commerceMode === "review";
  const native = isNativeApp();
  const [compassGrade, setCompassGrade] = useState<CompassGrade>("all");
  const [filter, setFilter] = useState<TargetFilter>("all");
  const [tripwireTarget, setTripwireTarget] = useState<TripwireTargetKey>("vact");
  const [freeLibTab, setFreeLibTab] = useState<"all" | "10" | "11" | "12" | "tn" | "vact" | "hsca" | "sat">("all");
  const [tierChoiceByCourse, setTierChoiceByCourse] = useState<Record<number, CourseTier>>({});
  const [previewState, setPreviewState] = useState<{
    courseId: number;
    previewTarget?: TripwireTargetKey;
    titleOverride?: string;
  } | null>(null);
  const [checkoutTarget, setCheckoutTarget] = useState<CheckoutTarget | null>(null);
  const [reviewNoticeOpen, setReviewNoticeOpen] = useState(false);
  useEscapeDismiss(reviewNoticeOpen, () => setReviewNoticeOpen(false));
  // V3.2: commerceMode review khóa MỌI nút mua/QR trên trang chủ qua một cổng chung.
  const openCheckout = (target: CheckoutTarget) => {
    if (commerceMode === "review") {
      setReviewNoticeOpen(true);
      return;
    }
    setCheckoutTarget(target);
  };
  const [showRedeemCodeBox, setShowRedeemCodeBox] = useState(false);
  const [cachedEmail, setCachedEmail] = useState<string>(() => readCachedBuyerEmail());

  useEffect(() => {
    const onSelectFilter = (ev: Event) => {
      const custom = ev as CustomEvent<{ filter?: string; scrollToShelf?: boolean }>;
      const raw = custom.detail?.filter;
      let next: TargetFilter | null = null;
      if (raw === "all" || raw === "sgk" || raw === "tn_7plus" || raw === "vact_20" || raw === "hsca_10_10" || raw === "sat_math") {
        next = raw;
      } else if (raw === "dgnl_vact_hsca") {
        next = "vact_20";
      }
      if (next) {
        setFilter(next);
        if (next === "vact_20") setTripwireTarget("vact");
        else if (next === "hsca_10_10") setTripwireTarget("hsca");
        else if (next === "tn_7plus") setTripwireTarget("tn");
        else if (next === "sat_math") setTripwireTarget("sat");
        else if (next === "sgk") setTripwireTarget("sgk");

        if (custom.detail?.scrollToShelf !== false) {
          window.requestAnimationFrame(() => {
            window.setTimeout(() => {
              const targetElId = next === "sgk" ? "sr-shelf-sgk-sbt" : "sr-shelf-exam-10-10";
              const shelf = document.getElementById(targetElId);
              if (shelf) {
                shelf.scrollIntoView({ behavior: "smooth", block: "start" });
                shelf.classList.add("sr-shelf-highlighted");
                window.setTimeout(() => shelf.classList.remove("sr-shelf-highlighted"), 1600);
              }
            }, 70);
          });
        }
      }
    };
    const onBuyerEmailUpdated = (ev: Event) => {
      const custom = ev as CustomEvent<{ email?: string }>;
      if (custom.detail?.email) {
        setCachedEmail(custom.detail.email.trim().toLowerCase());
      }
    };
    window.addEventListener("ht:showroom-select-filter", onSelectFilter);
    window.addEventListener("ht:showroom-buyer-email-updated", onBuyerEmailUpdated);
    return () => {
      window.removeEventListener("ht:showroom-select-filter", onSelectFilter);
      window.removeEventListener("ht:showroom-buyer-email-updated", onBuyerEmailUpdated);
    };
  }, []);

  const catalogQuery = useQuery({
    queryKey: ["showroom-catalog", accessCode ?? "", sessionToken ?? "", cachedEmail, ownerPreview],
    queryFn: () =>
      api.getShowroomCatalog({
        accessCode,
        sessionToken,
        buyerEmail: cachedEmail || undefined,
        ownerPreview,
      }),
  });

  // Đọc danh sách đề thi thật miễn phí trên hệ thống để hiển thị cầu nối sang khóa học
  const publicLibQuery = useQuery({
    queryKey: ["showroom-public-free-exams"],
    queryFn: () =>
      (
        api as unknown as {
          listExamLibrary: (args: Record<string, unknown>) => Promise<{
            exams?: Array<{
              id: number;
              title: string;
              examType: string;
              school: string;
              schoolYear: string;
              questionCount: number;
              grade: string;
            }>;
          }>;
        }
      )
        .listExamLibrary({})
        .catch(() => ({ exams: [] })),
  });

  // ADM-01 & ADM-03: Không cắt cứng .slice(0, 6), ưu tiên đề ghim mặt tiền (showcasePinned) và phân loại chuẩn bằng canonicalExamTypeGroup
  const curatedFreeShowcase = useMemo(() => {
    const rawList = [...(publicLibQuery.data?.exams ?? [])] as Array<{
      id: number;
      title: string;
      examType: string;
      school: string;
      schoolYear: string;
      questionCount: number;
      grade: string;
      showcasePinned?: boolean | number;
    }>;
    rawList.sort((a, b) => Number(Boolean(b.showcasePinned)) - Number(Boolean(a.showcasePinned)));
    const liveExams = rawList.map((ex) => {
      const g = String(ex.grade || "12").includes("10")
        ? "10"
        : String(ex.grade || "12").includes("11")
          ? "11"
          : "12";
      const grp = canonicalExamTypeGroup(ex.title, ex.examType);
      const isGrad = grp === "THPT";
      const isVact = grp === "VACT";
      const isHsca = grp === "HSCA";
      const isSat = grp === "SAT";
      const canonicalLabel = CANONICAL_EXAM_TYPE_LABEL_BY_GROUP[grp] ?? "Chưa phân loại";
      const badge = isGrad
        ? "🎓 Thi thử TN THPT"
        : isVact
          ? "🧭 ĐGNL V-ACT"
          : isHsca
            ? "🏛️ Toán H-SCA"
            : isSat
              ? "🌐 Digital SAT"
              : grp === "unclassified"
                ? `📄 Chưa phân loại · Toán ${g}`
                : `🏫 ${canonicalLabel} · Toán ${g}`;
      return {
        key: `lib-${ex.id}`,
        tabGroup: (isHsca ? "hsca" : isVact ? "vact" : isSat ? "sat" : isGrad ? "tn" : g) as "10" | "11" | "12" | "tn" | "vact" | "hsca" | "sat",
        badge,
        badgeCls: isGrad ? "sr-badge-indigo" : isHsca ? "sr-badge-amber" : "sr-badge-emerald",
        title: cleanFreeExamTitleClient(ex.title),
        meta: `${ex.school ? `${ex.school} · ` : ""}${ex.questionCount} câu chuẩn cấu trúc mới`,
        previewSeg: isVact ? "vact_20" : isHsca ? "hsca_10_10" : isSat ? "sat_math" : isGrad ? "tn_7plus" : `sgk_${g}`,
        previewTarget: (isVact ? "vact" : isHsca ? "hsca" : isSat ? "sat" : isGrad ? "tn" : "sgk") as TripwireTargetKey,
        bridgeLabel: isVact
          ? "Mở Trọn Bộ Đề V-ACT + Video Giải Sâu"
          : isHsca
            ? "Mở Bộ 20 Đề H-SCA ĐHSP"
            : isGrad
              ? "Mở Kho Đề Trường & Sở 2026–2027"
              : `Mở Khóa Toán ${g} Kết Nối Tri Thức`,
        bridgeFilter: (isVact ? "vact_20" : isHsca ? "hsca_10_10" : isSat ? "sat_math" : isGrad ? "tn_7plus" : "sgk") as TargetFilter,
        bridgeGrade: g as CompassGrade,
      };
    });

    const dgnlSamples = [
      {
        key: "sample-vact-01",
        tabGroup: "vact" as const,
        badge: "🧭 Đề mẫu V-ACT",
        badgeCls: "sr-badge-emerald",
        title: "Đề Mở Màn ĐGNL V-ACT ĐHQG TP.HCM (Toán · Logic · Số Liệu)",
        meta: "120 câu / 150 phút · Video giảng chi tiết từng bước",
        previewSeg: "vact_20",
        previewTarget: "vact" as TripwireTargetKey,
        bridgeLabel: "Mở Trọn Bộ Đề V-ACT + Video Giải Sâu",
        bridgeFilter: "vact_20" as TargetFilter,
        bridgeGrade: "12" as CompassGrade,
      },
      {
        key: "sample-hsca-01",
        tabGroup: "hsca" as const,
        badge: "🏛️ Đề mẫu H-SCA",
        badgeCls: "sr-badge-amber",
        title: "Đề Minh Họa Toán Chuyên Biệt H-SCA ĐHSP TP.HCM (Mã HSCA-01)",
        meta: "40 câu 4 phần chuẩn ĐHSP · Video và mẹo bấm máy tính",
        previewSeg: "hsca_10_10",
        previewTarget: "hsca" as TripwireTargetKey,
        bridgeLabel: "Mở Bộ 20 Đề H-SCA ĐHSP",
        bridgeFilter: "hsca_10_10" as TargetFilter,
        bridgeGrade: "12" as CompassGrade,
      },
    ];

    const fallbackSchoolSamples =
      liveExams.length > 0
        ? liveExams
        : [
            {
              key: "fb-780",
              tabGroup: "10" as const,
              badge: "🏫 Học kỳ · Toán 10",
              badgeCls: "sr-badge-emerald",
              title: "Đề Kiểm Tra Giữa Kỳ 1 Toán 10 — THPT Tây Ninh",
              meta: "Năm học 2026–2027 · 20 câu chuẩn cấu trúc mới · 90 phút",
              previewSeg: "sgk_10",
              previewTarget: "sgk" as TripwireTargetKey,
              bridgeLabel: "Mở Khóa Toán 10 Kết Nối Tri Thức",
              bridgeFilter: "sgk" as TargetFilter,
              bridgeGrade: "10" as CompassGrade,
            },
            {
              key: "fb-784",
              tabGroup: "11" as const,
              badge: "🏫 Học kỳ · Toán 11",
              badgeCls: "sr-badge-emerald",
              title: "Đề Kiểm Tra Giữa Kỳ 1 Toán 11 — THPT Chuyên Hoàng Lê Kha",
              meta: "Lượng giác & Dãy số · 20 câu · 90 phút",
              previewSeg: "sgk_11",
              previewTarget: "sgk" as TripwireTargetKey,
              bridgeLabel: "Mở Khóa Toán 11 Kết Nối Tri Thức",
              bridgeFilter: "sgk" as TargetFilter,
              bridgeGrade: "11" as CompassGrade,
            },
            {
              key: "fb-814",
              tabGroup: "tn" as const,
              badge: "🎓 Thi thử TN THPT",
              badgeCls: "sr-badge-indigo",
              title: "Đề Thi Thử Tốt Nghiệp THPT Môn Toán — Sở GD&ĐT Tây Ninh",
              meta: "Đề Trường & Sở 2026–2027 · 90 phút",
              previewSeg: "tn_7plus",
              previewTarget: "tn" as TripwireTargetKey,
              bridgeLabel: "Mở Kho Đề Trường & Sở 2026–2027",
              bridgeFilter: "tn_7plus" as TargetFilter,
              bridgeGrade: "12" as CompassGrade,
            },
          ];

    return [...dgnlSamples, ...fallbackSchoolSamples];
  }, [publicLibQuery.data]);

  if (native || commerceMode === "hidden" || compliance.data?.enableCourseSales === false) {
    return null;
  }

  const data = catalogQuery.data as
    | {
        activeTripwireCredit: { id: number; creditAmountVnd: number; remainingHours: number } | null;
        tripwireCard: ShowroomCourseCard | null;
        examPacks: ShowroomCourseCard[];
        twoTierCourses: ShowroomCourseCard[];
        bundles: ShowroomBundleCard[];
      }
    | undefined;

  if (!data) return null;

  const hasAnyVisible =
    Boolean(data.tripwireCard) ||
    data.examPacks.length > 0 ||
    data.twoTierCourses.length > 0 ||
    data.bundles.length > 0;
  if (!hasAnyVisible) return null;

  const activeCreditVnd = data.activeTripwireCredit?.creditAmountVnd ?? 0;
  const calcCredit = (price: number, isTripwire: boolean, isUpgrade: boolean) =>
    !isTripwire && !isUpgrade && activeCreditVnd > 0
      ? Math.min(activeCreditVnd, Math.max(0, price - 30_000))
      : 0;

  const prioritizeSgkShelf =
    (compassGrade === "10" || compassGrade === "11") && (filter === "all" || filter === "sgk");

  const filteredExamPacks = data.examPacks.filter((c) => {
    if (filter === "sgk") return false;
    if (filter === "all") return true;
    if (filter === "tn_7plus") {
      return c.targetSegment === "tn_7plus" || c.targetSegment === "tn_85plus";
    }
    if (filter === "vact_20") {
      return c.targetSegment === "vact_20" || c.targetSegment === "dgnl_vact_hsca";
    }
    if (filter === "hsca_10_10") {
      return c.targetSegment === "hsca_10_10";
    }
    if (filter === "dgnl_vact_hsca") {
      return (
        c.targetSegment === "vact_20" ||
        c.targetSegment === "hsca_10_10" ||
        c.targetSegment === "dgnl_vact_hsca"
      );
    }
    return c.targetSegment === filter;
  });

  const filteredCourses = data.twoTierCourses
    .filter(() => filter === "all" || filter === "sgk" || compassGrade === "10" || compassGrade === "11")
    .slice()
    .sort((a, b) => {
      const aMatch = compassGrade !== "all" && a.targetSegment === `sgk_${compassGrade}` ? -1 : 0;
      const bMatch = compassGrade !== "all" && b.targetSegment === `sgk_${compassGrade}` ? -1 : 0;
      return aMatch - bMatch;
    });

  const filteredBundles = data.bundles.filter((b) => {
    if (filter === "sat_math") return false;
    if (filter === "all") return true;
    if (filter === "vact_20") {
      return b.slug.includes("dgnl") || b.slug.includes("2k9");
    }
    if (filter === "hsca_10_10") {
      return b.slug.includes("hsca") || b.slug.includes("dgnl");
    }
    if (filter === "tn_7plus") {
      return b.slug.includes("tn") || b.slug.includes("2k9");
    }
    if (filter === "sgk") {
      return b.slug.includes("ve-dich") || b.slug.includes("2k9");
    }
    return true;
  });

  // Tìm nhanh thẻ khóa học / gói đề để La bàn gợi ý bấm làm thử 60 giây tức thì
  const findCourseBySegment = (seg: string): ShowroomCourseCard | undefined =>
    [...data.examPacks, ...data.twoTierCourses].find((c) => c.targetSegment === seg);

  const compassRec = (() => {
    if (compassGrade === "10" && (filter === "all" || filter === "sgk")) {
      const c10 = findCourseBySegment("sgk_10") ?? data.twoTierCourses[0];
      return {
        tag: "LỘ TRÌNH CHUẨN CHO HỌC SINH LỚP 10 (2K11)",
        pain: "Mới lên cấp 3 dễ ngợp với Mệnh đề, Vectơ và dạng trắc nghiệm Đúng/Sai 4 ý mới trên lớp?",
        title: c10?.title ?? "Toán 10 Kết Nối Tri Thức — Phòng Học 4 Bước Cả Năm",
        meta: "44 bài học Sách giáo khoa & Chuyên đề + Tờ tóm tắt công thức 1 trang A4 · 249.000đ cả năm",
        courseId: c10?.id ?? data.tripwireCard?.id ?? 0,
        previewTarget: "sgk" as TripwireTargetKey,
        scrollToId: "sr-shelf-sgk-sbt",
      };
    }
    if (compassGrade === "11" && filter === "sat_math") {
      const sat = findCourseBySegment("sat_math");
      return {
        tag: "LỘ TRÌNH SĂN CHỨNG CHỈ SỚM CHO LỚP 11 (2K10)",
        pain: "Muốn lấy điểm SAT Math 750+ ngay từ Lớp 11 để năm Lớp 12 thảnh thơi xét tuyển Đại học?",
        title: sat?.title ?? "Bộ 20 Đề Toán Tiếng Anh Digital SAT Math",
        meta: "Thi trên máy tính · Máy tính vẽ đồ thị SAT chuẩn Bluebook tích hợp sẵn · 399.000đ",
        courseId: sat?.id ?? data.tripwireCard?.id ?? 0,
        previewTarget: "sat" as TripwireTargetKey,
        scrollToId: "sr-shelf-exam-10-10",
      };
    }
    if (compassGrade === "11" && (filter === "all" || filter === "sgk")) {
      const c11 = findCourseBySegment("sgk_11") ?? data.twoTierCourses[0];
      return {
        tag: "LỘ TRÌNH CHUẨN CHO HỌC SINH LỚP 11 (2K10)",
        pain: "Lượng giác, Giới hạn, Hình không gian vuông góc & Đạo hàm Lớp 11 rất nặng — hổng là mất gốc Lớp 12?",
        title: c11?.title ?? "Toán 11 Kết Nối Tri Thức — Phòng Học 4 Bước Cả Năm",
        meta: "54 bài học Sách giáo khoa & Chuyên đề + Tờ tóm tắt công thức 1 trang A4 · 249.000đ cả năm",
        courseId: c11?.id ?? data.tripwireCard?.id ?? 0,
        previewTarget: "sgk" as TripwireTargetKey,
        scrollToId: "sr-shelf-sgk-sbt",
      };
    }
    if (filter === "vact_20") {
      const vact = findCourseBySegment("vact_20") ?? findCourseBySegment("dgnl_vact_hsca");
      return {
        tag: "GIẢI PHÁP KHỚP 100% KỲ THI ĐGNL ĐHQG TP.HCM (V-ACT)",
        pain: "Đề V-ACT dài 120 câu / 150 phút dễ làm em đuối giờ ở cụm Tư duy Logic và Bảng phân tích số liệu?",
        title: vact?.title ?? "Trọn Bộ 20 Đề ĐGNL V-ACT ĐHQG TP.HCM Thực Chiến",
        meta: "20 đề sát cấu trúc thật (2.175 câu) + video giảng chi tiết · 299.000đ",
        courseId: vact?.id ?? data.tripwireCard?.id ?? 0,
        previewTarget: "vact" as TripwireTargetKey,
        scrollToId: "sr-shelf-exam-10-10",
      };
    }
    if (filter === "hsca_10_10") {
      const hsca = findCourseBySegment("hsca_10_10");
      return {
        tag: "GIẢI PHÁP KHỚP 100% MÔN TOÁN CHUYÊN BIỆT H-SCA ĐHSP TP.HCM",
        pain: "Đang ôn thi ĐH Sư phạm TP.HCM, Y Phạm Ngọc Thạch, Luật nhưng sợ mua nhầm đề tổng hợp 120 câu V-ACT?",
        title: hsca?.title ?? "Bộ 20 Đề Toán Chuyên Biệt ĐH Sư Phạm TP.HCM (H-SCA 2027)",
        meta: "10 đề chính thức 40 câu + 10 đề tương tự đổi số, video và mẹo bấm máy tính · 249.000đ",
        courseId: hsca?.id ?? data.tripwireCard?.id ?? 0,
        previewTarget: "hsca" as TripwireTargetKey,
        scrollToId: "sr-shelf-exam-10-10",
      };
    }
    if (filter === "tn_7plus") {
      const tn = findCourseBySegment("tn_7plus");
      return {
        tag: "GIẢI PHÁP KHỚP 100% KỲ THI TỐT NGHIỆP THPT 2027",
        pain: "Hay mất điểm oan ở mệnh đề Đúng/Sai (sai 1 ý mất nửa điểm) và làm tròn sai 4 ô Trả lời ngắn?",
        title: "Kho Đề Thi Thử Tốt Nghiệp THPT 2026–2027 Các Trường & Sở (199k)",
        meta: "Đề mới cập nhật liên tục, giá không đổi + lời giải, video câu hay bẫy và đề tương tự đổi số",
        courseId: tn?.id ?? data.tripwireCard?.id ?? 0,
        previewTarget: "tn" as TripwireTargetKey,
        scrollToId: "sr-shelf-exam-10-10",
      };
    }
    if (filter === "sat_math") {
      const sat = findCourseBySegment("sat_math");
      return {
        tag: "GIẢI PHÁP KHỚP 100% KỲ THI DIGITAL SAT MATH",
        pain: "Đọc đề tiếng Anh Toán học chậm hoặc hay sập bẫy hằng số ở Module 2 mức 700–800 điểm?",
        title: sat?.title ?? "Bộ 20 Đề Toán Tiếng Anh Digital SAT Math",
        meta: "Thi trên máy tính · Máy tính vẽ đồ thị SAT chuẩn Bluebook tích hợp sẵn · 399.000đ trọn 20 đề",
        courseId: sat?.id ?? data.tripwireCard?.id ?? 0,
        previewTarget: "sat" as TripwireTargetKey,
        scrollToId: "sr-shelf-exam-10-10",
      };
    }
    if (filter === "sgk") {
      const seg = compassGrade === "10" ? "sgk_10" : compassGrade === "11" ? "sgk_11" : "sgk_12";
      const c = findCourseBySegment(seg) ?? data.twoTierCourses[0];
      return {
        tag: "HỌC CHẮC CẢ NĂM TRÊN LỚP — SÁCH GIÁO KHOA & CHUYÊN ĐỀ",
        pain: "Trên lớp thầy cô giảng nhanh chưa kịp ngấm, về nhà làm Sách bài tập không biết hỏi ai?",
        title: c?.title ?? "Phòng Học 4 Bước Toán 10 · 11 · 12 Kết Nối Tri Thức",
        meta: "130 bài học Sách giáo khoa & Chuyên đề + Tờ tóm tắt công thức 1 trang A4 · 249.000đ cả năm",
        courseId: c?.id ?? data.tripwireCard?.id ?? 0,
        previewTarget: "sgk" as TripwireTargetKey,
        scrollToId: "sr-shelf-sgk-sbt",
      };
    }

    const vactDefault = findCourseBySegment("vact_20") ?? findCourseBySegment("tn_7plus") ?? data.examPacks[0];
    return {
      tag:
        compassGrade === "12"
          ? "GỢI Ý TỐI ƯU CHO HỌC SINH LỚP 12 (2K9)"
          : "BẤM CHỌN KHỐI LỚP & KỲ THI Ở TRÊN ĐỂ LỌC ĐÚNG LỘ TRÌNH CỦA EM",
      pain: "Bắt đầu ngay bằng 60 giây làm thử miễn phí hoặc mở Vé 7 ngày (39.000đ, chọn rõ kỳ thi, hoàn cọc 100%):",
      title: "Luyện đúng kỳ thi em chọn: Kho Đề Trường & Sở 2026–2027 (199k) hoặc 20 Đề V-ACT (299k)",
      meta: "Học sinh Lớp 10 & Lớp 11 bấm chọn khối lớp bên trên để đưa khóa học cả năm lên đầu ngay!",
      courseId: vactDefault?.id ?? data.tripwireCard?.id ?? 0,
      previewTarget: "vact" as TripwireTargetKey,
      scrollToId: "sr-tripwire-ticket",
    };
  })();

  const curTwMeta = TRIPWIRE_TARGETS[toStorefrontTabKey(tripwireTarget)];


  const visibleFreeShowcase = curatedFreeShowcase.filter((item) => {
    if (freeLibTab === "all") return true;
    return item.tabGroup === freeLibTab;
  });

  const handleCompassGradeSelect = (g: CompassGrade) => {
    setCompassGrade(g);
    if (g === "10" || g === "11") {
      if (g === "10" || (filter !== "sat_math" && filter !== "sgk")) {
        setFilter("sgk");
      }
      setTripwireTarget(g === "11" && filter === "sat_math" ? "sat" : "sgk");
      setFreeLibTab(g);
    } else if (g === "12") {
      if (filter === "sgk") setFilter("all");
      setFreeLibTab("all");
    } else {
      setFreeLibTab("all");
    }
  };

  const handleCompassGoalSelect = (gl: TargetFilter) => {
    setFilter(gl);
    if (gl === "vact_20") {
      setTripwireTarget("vact");
      setFreeLibTab("vact");
    } else if (gl === "hsca_10_10") {
      setTripwireTarget("hsca");
      setFreeLibTab("hsca");
    } else if (gl === "tn_7plus") {
      setTripwireTarget("tn");
      setFreeLibTab("tn");
    } else if (gl === "sat_math") {
      setTripwireTarget("sat");
      setFreeLibTab("sat");
    } else if (gl === "sgk") {
      setTripwireTarget("sgk");
    }
  };

  return (
    <section className="sr-root" aria-label="Mặt tiền chọn lộ trình Toán 10-11-12 và 4 kỳ thi 2027">
      <style>{`
        .sr-root { margin: 16px auto 40px; display: flex; flex-direction: column; gap: 36px; }
        .sr-wallet-banner { background: linear-gradient(90deg, rgba(245,158,11,0.16), rgba(16,185,129,0.15), rgba(37,99,235,0.14)); border: 1.5px solid rgba(245,158,11,0.45); border-radius: 20px; padding: 14px 20px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
        .sr-wallet-coin { width: 34px; height: 34px; border-radius: 999px; background: #f59e0b; color: #ffffff; font-weight: 900; font-size: 12px; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }

        .sr-hero-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 22px; align-items: start; }
        .sr-stat-strip { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-top: 8px; }
        @media (min-width: 640px) { .sr-stat-strip { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
        .sr-stat-box { background: var(--surface, var(--panel, #ffffff)); border: 1px solid var(--border, rgba(148,163,184,0.28)); border-radius: 16px; padding: 12px; }
        .sr-stat-num { font-size: 19px; font-weight: 900; line-height: 1.15; }
        .sr-stat-lbl { font-size: 11.5px; opacity: 0.72; margin-top: 2px; }

        .sr-compass-card { background: var(--surface, var(--panel, #ffffff)); border: 2px solid rgba(37,99,235,0.72); border-radius: 26px; padding: 20px 22px; box-shadow: 0 16px 40px rgba(37,99,235,0.09); display: flex; flex-direction: column; gap: 14px; }
        .sr-grade-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
        @media (min-width: 620px) { .sr-grade-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
        .sr-grade-btn { text-align: left; padding: 9px 12px; border-radius: 15px; border: 1px solid var(--border, rgba(148,163,184,0.32)); background: rgba(148,163,184,0.06); color: inherit; cursor: pointer; transition: all 0.16s ease; }
        .sr-grade-btn:hover { border-color: #3b82f6; }
        .sr-grade-btn.is-active { background: #2563eb; color: #ffffff; border-color: #2563eb; box-shadow: 0 6px 16px rgba(37,99,235,0.24); }
        .sr-goal-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(215px, 1fr)); gap: 7px; }
        .sr-goal-btn { text-align: left; padding: 9px 12px; border-radius: 13px; border: 1px solid var(--border, rgba(148,163,184,0.3)); background: rgba(148,163,184,0.05); color: inherit; font-size: 12.5px; font-weight: 750; cursor: pointer; display: flex; align-items: center; justify-content: space-between; gap: 6px; transition: all 0.15s ease; }
        .sr-goal-btn:hover { border-color: #3b82f6; }
        .sr-goal-btn.is-active { background: #0f172a; color: #ffffff; border-color: #0f172a; }
        .sr-rec-box { border-radius: 18px; background: linear-gradient(135deg, rgba(37,99,235,0.08), rgba(16,185,129,0.08)); border: 1px solid rgba(37,99,235,0.24); padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; }

        .sr-filter-wrap { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding-top: 2px; }
        .sr-filter-bar { display: flex; flex-wrap: wrap; gap: 7px; }
        .sr-pill { border: 1px solid var(--border, rgba(148,163,184,0.32)); background: var(--surface, var(--panel, #ffffff)); color: inherit; padding: 8px 14px; border-radius: 999px; font-size: 12.5px; font-weight: 750; cursor: pointer; transition: all 0.18s ease; }
        .sr-pill:hover { border-color: #3b82f6; }
        .sr-pill.is-active { background: #2563eb; color: #ffffff; border-color: #2563eb; box-shadow: 0 6px 18px rgba(37,99,235,0.25); }

        .sr-tripwire-hero { position: relative; overflow: hidden; scroll-margin-top: 120px; border-radius: 26px; background: linear-gradient(125deg, #1e40af 0%, #3730a3 52%, #0f172a 100%); color: #ffffff; padding: 24px 26px; box-shadow: 0 18px 42px rgba(29,78,216,0.22); display: flex; flex-direction: column; gap: 16px; }
        .sr-tw-tabs { display: grid; grid-template-columns: repeat(auto-fit, minmax(165px, 1fr)); gap: 8px; }
        .sr-tw-tab { border: 1px solid rgba(255,255,255,0.2); background: rgba(255,255,255,0.1); color: #eff6ff; padding: 9px 12px; border-radius: 14px; font-size: 12px; font-weight: 800; cursor: pointer; display: flex; align-items: center; justify-content: space-between; gap: 6px; transition: all 0.15s ease; text-align: left; }
        .sr-tw-tab:hover { background: rgba(255,255,255,0.18); }
        .sr-tw-tab.is-active { background: #fbbf24; color: #0f172a; border-color: #fcd34d; box-shadow: 0 6px 16px rgba(251,191,36,0.28); }
        .sr-tripwire-tag { display: inline-block; padding: 4px 12px; border-radius: 999px; background: #fbbf24; color: #0f172a; font-size: 11.5px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.03em; }
        .sr-tripwire-subtag { display: inline-block; padding: 4px 12px; border-radius: 999px; background: rgba(16,185,129,0.24); border: 1px solid rgba(110,231,183,0.35); color: #d1fae5; font-size: 11.5px; font-weight: 700; }
        .sr-amber-btn { border: 0; background: #fbbf24; color: #0f172a; font-weight: 900; font-size: 13.5px; padding: 11px 20px; border-radius: 14px; cursor: pointer; box-shadow: 0 8px 20px rgba(251,191,36,0.28); transition: transform 0.15s ease, background 0.15s ease; }
        .sr-amber-btn:hover { background: #fcd34d; transform: translateY(-1px); }
        .sr-ghost-white-btn { border: 1px solid rgba(255,255,255,0.28); background: rgba(255,255,255,0.14); color: #ffffff; font-weight: 700; font-size: 13px; padding: 11px 16px; border-radius: 14px; cursor: pointer; transition: background 0.15s ease; }
        .sr-ghost-white-btn:hover { background: rgba(255,255,255,0.24); }

        .sr-shelf-head { display: flex; flex-direction: column; gap: 4px; margin-bottom: 16px; }
        .sr-shelf-highlighted { animation: srPulseShelf 1.5s ease; }
        @keyframes srPulseShelf { 0% { box-shadow: 0 0 0 0 rgba(37,99,235,0.35); border-radius: 24px; } 100% { box-shadow: 0 0 0 14px rgba(37,99,235,0); border-radius: 24px; } }
        .sr-kicker { font-size: 11.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.07em; }
        .sr-kicker.is-blue { color: #2563eb; }
        .sr-kicker.is-emerald { color: #059669; }
        .sr-kicker.is-purple { color: #7c3aed; }
        .sr-kicker.is-teal { color: #0d9488; }
        .sr-shelf-title { font-size: clamp(21px, 2.5vw, 27px); font-weight: 900; margin: 0; line-height: 1.23; letter-spacing: -0.01em; }
        .sr-shelf-desc { margin: 2px 0 0; font-size: 14px; opacity: 0.8; max-width: 880px; line-height: 1.5; }

        .sr-grid-5 { display: grid; grid-template-columns: repeat(auto-fit, minmax(286px, 1fr)); gap: 18px; }
        .sr-grid-4 { display: grid; grid-template-columns: 1fr; gap: 18px; }
        @media (min-width: 900px) { .sr-grid-4 { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
        .sr-grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(292px, 1fr)); gap: 20px; }
        .sr-grid-2 { display: grid; grid-template-columns: 1fr; gap: 20px; }
        @media (min-width: 780px) { .sr-grid-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
        .sr-grid-free { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 14px; }

        .sr-card { position: relative; background: var(--surface, var(--panel, #ffffff)); border: 1px solid var(--border, rgba(148,163,184,0.28)); border-radius: 24px; padding: 22px; display: flex; flex-direction: column; justify-content: space-between; gap: 15px; box-shadow: 0 10px 28px rgba(15,23,42,0.04); transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.2s ease; }
        .sr-card > :last-child { margin-top: auto; }
        .sr-nowrap-token { white-space: nowrap; }
        .sr-card:hover { transform: translateY(-4px); box-shadow: 0 16px 38px rgba(15,23,42,0.09); }
        .sr-card.is-hot { border: 2px solid #059669; box-shadow: 0 16px 38px rgba(5,150,105,0.13); }
        .sr-card.is-grade-match { border: 2px solid #2563eb; box-shadow: 0 16px 38px rgba(37,99,235,0.14); }
        .sr-card.is-upgrade { border: 2px solid #10b981; box-shadow: 0 16px 38px rgba(16,185,129,0.12); }
        .sr-ribbon { position: absolute; top: -12px; right: 18px; padding: 3px 12px; border-radius: 999px; background: linear-gradient(90deg, #2563eb, #4f46e5); color: #ffffff; font-size: 11px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.04em; box-shadow: 0 4px 12px rgba(37,99,235,0.3); }
        .sr-ribbon.is-emerald { background: linear-gradient(90deg, #059669, #0d9488); box-shadow: 0 4px 12px rgba(5,150,105,0.3); }
        .sr-ribbon.is-left { right: auto; left: 20px; }
        .sr-ribbon.is-live { background: linear-gradient(90deg, #dc2626, #f97316); box-shadow: 0 4px 12px rgba(249,115,22,0.32); }
        .sr-ai-privilege { padding: 10px 12px; border-radius: 14px; background: linear-gradient(135deg, rgba(37,99,235,0.1), rgba(16,185,129,0.1)); border: 1px solid rgba(37,99,235,0.24); color: #1e40af; font-size: 12.5px; font-weight: 800; line-height: 1.45; }

        .sr-audience-box { padding: 9px 12px; border-radius: 14px; background: rgba(37,99,235,0.07); border: 1px solid rgba(37,99,235,0.18); font-size: 12px; line-height: 1.45; }
        .sr-audience-box.is-emerald { background: rgba(16,185,129,0.08); border-color: rgba(16,185,129,0.22); }

        .sr-badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 800; letter-spacing: 0.02em; }
        .sr-badge-blue { background: rgba(37,99,235,0.12); color: #1d4ed8; }
        .sr-badge-indigo { background: rgba(79,70,229,0.12); color: #4338ca; }
        .sr-badge-emerald { background: rgba(16,185,129,0.14); color: #047857; }
        .sr-badge-amber { background: rgba(245,158,11,0.16); color: #b45309; }
        .sr-badge-purple { background: rgba(124,58,237,0.13); color: #6d28d9; }
        .sr-draft-pill { font-size: 11px; font-weight: 800; padding: 3px 9px; border-radius: 999px; background: rgba(245,158,11,0.18); color: #b45309; }

        .sr-pipeline { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px; background: rgba(148,163,184,0.11); padding: 10px 8px; border-radius: 16px; text-align: center; font-size: 11.5px; }
        .sr-pipeline-col { padding: 0 4px; }
        .sr-pipeline-col.is-mid { border-left: 1px solid rgba(148,163,184,0.28); border-right: 1px solid rgba(148,163,184,0.28); }
        .sr-pipeline-col strong { display: block; font-size: 12.5px; font-weight: 800; margin-bottom: 1px; }

        .sr-price-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; }
        .sr-price-now { font-size: 26px; font-weight: 900; color: #2563eb; letter-spacing: -0.02em; }
        .sr-price-now.is-emerald { color: #059669; }
        .sr-price-old { font-size: 13px; text-decoration: line-through; opacity: 0.52; }
        .sr-unit-tag { font-size: 11.5px; font-weight: 800; padding: 3px 9px; border-radius: 999px; background: rgba(16,185,129,0.15); color: #047857; }
        .sr-credit-note { font-size: 11.5px; font-weight: 700; color: #d97706; margin-top: 2px; }
        .sr-duo-line { font-size: 12.5px; margin-top: 4px; opacity: 0.88; }

        .sr-switch-track { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 4px; border-radius: 16px; background: rgba(148,163,184,0.14); }
        .sr-switch-btn { border: 0; background: transparent; color: inherit; padding: 8px 10px; border-radius: 12px; font-size: 12.5px; font-weight: 800; cursor: pointer; transition: all 0.16s ease; }
        .sr-switch-btn.is-active-basic { background: var(--surface, #ffffff); color: #2563eb; box-shadow: 0 2px 8px rgba(15,23,42,0.08); }
        .sr-switch-btn.is-active-adv { background: #2563eb; color: #ffffff; box-shadow: 0 4px 12px rgba(37,99,235,0.25); }

        .sr-checklist { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 8px; font-size: 13px; line-height: 1.45; }
        .sr-checklist li { display: flex; align-items: flex-start; gap: 8px; }
        .sr-checklist li.is-highlight { background: rgba(37,99,235,0.08); border: 1px solid rgba(37,99,235,0.18); padding: 8px 10px; border-radius: 12px; font-weight: 700; }

        .sr-cta-pair { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; margin-top: 6px; align-items: stretch; }
        .sr-cta-pair .sr-btn-share-link { white-space: nowrap; }
        @media (max-width: 400px) { .sr-cta-pair { grid-template-columns: 1fr; } }
        .sr-btn-outline { border: 1px solid var(--border, rgba(148,163,184,0.38)); background: transparent; color: inherit; padding: 10px 12px; border-radius: 13px; font-size: 12.5px; font-weight: 750; cursor: pointer; transition: background 0.15s ease; }
        .sr-btn-outline:hover { background: rgba(148,163,184,0.12); }
        .sr-btn-primary { border: 0; background: #2563eb; color: #ffffff; padding: 10px 14px; border-radius: 13px; font-size: 12.5px; font-weight: 800; cursor: pointer; box-shadow: 0 4px 14px rgba(37,99,235,0.22); transition: background 0.15s ease; }
        .sr-btn-primary:hover { background: #1d4ed8; }
        .sr-btn-emerald { border: 0; background: #059669; color: #ffffff; padding: 10px 14px; border-radius: 13px; font-size: 12.5px; font-weight: 800; cursor: pointer; transition: background 0.15s ease; }
        .sr-btn-emerald:hover { background: #047857; }

        .sr-trust-bar { border-radius: 24px; background: var(--surface, var(--panel, #ffffff)); border: 1px solid var(--border, rgba(148,163,184,0.26)); padding: 24px; display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 20px; }
        .sr-trust-item { display: flex; align-items: flex-start; gap: 14px; }
        .sr-trust-icon { width: 42px; height: 42px; border-radius: 14px; display: inline-flex; align-items: center; justify-content: center; font-weight: 900; font-size: 15px; flex-shrink: 0; }

        .showroom-overlay { position: fixed; inset: 0; background: rgba(15,23,42,0.62); backdrop-filter: blur(5px); z-index: 1200; display: flex; align-items: flex-start; justify-content: center; padding: 16px 12px; overflow-y: auto; }
        .showroom-modal { background: var(--surface, var(--panel, #ffffff)); color: inherit; width: min(740px, 100%); margin: auto; max-height: calc(100dvh - 32px); overflow: hidden; border-radius: 26px; padding: 24px; box-shadow: 0 25px 65px rgba(15,23,42,0.34); border: 1px solid var(--border, rgba(148,163,184,0.25)); display: flex; flex-direction: column; gap: 16px; }
        .showroom-modal-head { flex: none; }
        .showroom-modal-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; padding-right: 2px; }
        .showroom-modal-foot { flex: none; }
        .sr-review-banner { border: 1.5px solid rgba(245,158,11,0.55); background: rgba(245,158,11,0.14); border-radius: 18px; padding: 13px 16px; font-size: 13.5px; line-height: 1.55; }
      `}</style>

      {uiCfg?.announcementEnabled && uiCfg.announcementText ? (
        <div
          role="status"
          style={{
            order: -1,
            padding: "12px 18px",
            borderRadius: 16,
            background: "linear-gradient(90deg, #1e3a8a, #2563eb)",
            color: "#ffffff",
            fontWeight: 800,
            fontSize: 13.5,
            textAlign: "center",
            boxShadow: "0 8px 20px rgba(37,99,235,0.22)",
          }}
        >
          {uiCfg.announcementText}
        </div>
      ) : null}
      {/* Banner Ví nâng cấp 39.000đ tự động bật khi học sinh có gói mồi còn hạn 7 ngày */}
      {data.activeTripwireCredit ? (
        <div className="sr-wallet-banner" role="status" style={{ order: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span className="sr-wallet-coin">39K</span>
            <div style={{ fontSize: 13.5 }}>
              <strong>
                Ví nâng cấp của em đang có sẵn{" "}
                {fmtVndPlain(data.activeTripwireCredit.creditAmountVnd)} tiền cọc!
              </strong>{" "}
              <span style={{ opacity: 0.88 }}>
                Còn <b>{data.activeTripwireCredit.remainingHours} giờ</b> hiệu lực — Toàn bộ Kệ Luyện
                Đề, Khóa Toán 10–11–12 và Combo bên dưới đều tự động trừ thẳng{" "}
                {fmtVndPlain(data.activeTripwireCredit.creditAmountVnd)}.
              </span>
            </div>
          </div>
          <span className="sr-unit-tag">TỰ ĐỘNG KHẤU TRỪ 100%</span>
        </div>
      ) : null}

      {/* HERO + LA BÀN CHỌN KHỐI LỚP 10-11-12 & KỲ THI TRONG 3 GIÂY */}
      <div style={{ order: 1, display: "flex", flexDirection: "column", gap: 16 }}>
        <div className="sr-hero-grid">
          <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingTop: 4 }}>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                alignSelf: "flex-start",
                padding: "5px 13px",
                borderRadius: 999,
                background: "rgba(37,99,235,0.11)",
                color: "#2563eb",
                fontSize: 11.5,
                fontWeight: 850,
              }}
            >
              {uiCfg?.heroBadge?.trim() || "TOÁN LỚP 10 · 11 · 12 & LUYỆN ĐỀ TỐT NGHIỆP · ĐẠI HỌC 2027"}
            </span>
            {ownerPreview ? (
              <h2
                style={{
                  margin: 0,
                  fontSize: "clamp(24px, 3.2vw, 36px)",
                  fontWeight: 900,
                  lineHeight: 1.18,
                  letterSpacing: "-0.02em",
                }}
              >
                {uiCfg?.heroTitle?.trim() || "Học chắc từng bài trên lớp. Luyện sát đề mới nhất kỳ thi em chọn."}
              </h2>
            ) : (
              <h1
                className="sr-hero-main-h1"
                style={{
                  margin: 0,
                  fontSize: "clamp(24px, 3.2vw, 36px)",
                  fontWeight: 900,
                  lineHeight: 1.18,
                  letterSpacing: "-0.02em",
                }}
              >
                {uiCfg?.heroTitle?.trim() || "Học chắc từng bài trên lớp. Luyện sát đề mới nhất kỳ thi em chọn."}
              </h1>
            )}
            <p style={{ margin: 0, fontSize: 14.5, opacity: 0.84, lineHeight: 1.58 }}>
              {uiCfg?.heroSubtitle?.trim() ||
                "Học bài bản Toán 10, 11, 12 để đạt điểm cao trên trường, hoặc luyện trực tiếp Đề thi thử Tốt nghiệp các Trường & Sở năm học 2026–2027 (cập nhật liên tục suốt mùa thi), 20 Đề Đánh giá năng lực ĐHQG TP.HCM (V-ACT), Đề Toán ĐH Sư phạm TP.HCM (H-SCA) và Digital SAT Math. Câu dễ có lời giải ngắn đọc hiểu ngay; câu hay gài bẫy có video thầy giảng từng bước."}
            </p>

            {/* 4 Con số thật đã kiểm chứng trên hệ thống (đồng bộ 1 nguồn getCanonicalPlatformCounts) */}
            <div className="sr-stat-strip" data-canonical-hero-stats="true">
              <div className="sr-stat-box" data-canonical-stat="bank">
                <div className="sr-stat-num" style={{ color: "#059669" }}>
                  {canonicalStats
                    ? `${canonicalStats.bankQuestionCount.toLocaleString("vi-VN")} câu hỏi`
                    : siteContent.isPending
                      ? "Đang đồng bộ…"
                      : "Ngân hàng chuẩn hóa"}
                </div>
                <div className="sr-stat-lbl">Ngân hàng câu hỏi công khai</div>
              </div>
              <div className="sr-stat-box" data-canonical-stat="exam">
                <div className="sr-stat-num" style={{ color: "#2563eb" }}>
                  {canonicalStats
                    ? `${canonicalStats.examCount.toLocaleString("vi-VN")} đề thi`
                    : siteContent.isPending
                      ? "Đang đồng bộ…"
                      : "Đề 2026–27"}
                </div>
                <div className="sr-stat-lbl">Đề thi chọn lọc mở miễn phí</div>
              </div>
              <div className="sr-stat-box" data-canonical-stat="video">
                <div className="sr-stat-num" style={{ color: "#4f46e5" }}>
                  {canonicalStats
                    ? `${(canonicalStats.videoCardCount ?? canonicalStats.videoCount).toLocaleString("vi-VN")} thẻ (${(canonicalStats.videoClipCount ?? canonicalStats.videoCount).toLocaleString("vi-VN")} tệp)`
                    : siteContent.isPending
                      ? "Đang đồng bộ…"
                      : "Video bài giải"}
                </div>
                <div className="sr-stat-lbl">Kho video bài giảng &amp; chữa câu khó</div>
              </div>
              <div className="sr-stat-box" data-canonical-stat="casio">
                <div className="sr-stat-num" style={{ color: "#7c3aed" }}>
                  {canonicalStats
                    ? `${(canonicalStats.casioCardCount ?? 0).toLocaleString("vi-VN")} thẻ đôi (${(canonicalStats.casioClipCount ?? 0).toLocaleString("vi-VN")} tệp)`
                    : siteContent.isPending
                      ? "Đang đồng bộ…"
                      : "Casio 580 & 880"}
                </div>
                <div className="sr-stat-lbl">
                  Bấm máy Casio 580 &amp; 880 ·{" "}
                  {(canonicalStats as { casioGuestPreviewCardCount?: number } | undefined)?.casioGuestPreviewCardCount ?? 6} bài đôi (
                  {(((canonicalStats as { casioGuestPreviewCardCount?: number } | undefined)?.casioGuestPreviewCardCount ?? 6) * 2)} tệp) xem thử
                </div>
              </div>
            </div>
            <div
              style={{
                alignSelf: "flex-start",
                padding: "9px 13px",
                borderRadius: 999,
                background: "linear-gradient(90deg, rgba(37,99,235,0.12), rgba(16,185,129,0.14))",
                border: "1px solid rgba(37,99,235,0.28)",
                color: "#1d4ed8",
                fontSize: 12.5,
                fontWeight: 850,
              }}
            >
              🤖 Hỏi Gia sư AI từng bước câu sai + Tự nhắc công thức &amp; 5 câu tương tự
            </div>
          </div>

          {/* Thẻ La bàn chọn Khối lớp & Kỳ thi trong 3 giây */}
          <div className="sr-compass-card">
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span className="sr-kicker is-blue">🧭 La bàn chọn đúng lộ trình của em trong 3 giây</span>
              <span className="sr-unit-tag">Tự lọc đúng kệ &amp; đề mẫu bên dưới</span>
            </div>

            <div>
              <div style={{ fontSize: 12.5, fontWeight: 800, marginBottom: 6 }}>
                1. Em đang học khối lớp nào?
              </div>
              <div className="sr-grade-grid">
                {COMPASS_GRADES.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    className={`sr-grade-btn${compassGrade === g.id ? " is-active" : ""}`}
                    onClick={() => handleCompassGradeSelect(g.id)}
                  >
                    <div style={{ fontWeight: 900, fontSize: 13 }}>{g.label}</div>
                    <div style={{ fontSize: 10.5, opacity: compassGrade === g.id ? 0.9 : 0.68 }}>
                      {g.sub}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div style={{ fontSize: 12.5, fontWeight: 800, marginBottom: 6 }}>
                2. Nhu cầu hoặc kỳ thi em muốn giải quyết ngay:
              </div>
              <div className="sr-goal-grid">
                {COMPASS_GOALS.map((gl) => {
                  const active = filter === gl.id;
                  return (
                    <button
                      key={gl.id}
                      type="button"
                      className={`sr-goal-btn${active ? " is-active" : ""}`}
                      onClick={() => handleCompassGoalSelect(gl.id)}
                    >
                      <span>{gl.label}</span>
                      {active ? <span>✓</span> : null}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Hộp chẩn đoán & nút học thử miễn phí 60 giây */}
            <div className="sr-rec-box">
              <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                <span style={{ fontSize: 10.5, fontWeight: 900, color: "#1d4ed8", letterSpacing: "0.04em" }}>
                  {compassRec.tag}
                </span>
                <span style={{ fontSize: 12, opacity: 0.85 }}>{compassRec.pain}</span>
                <strong style={{ fontSize: 14.5, lineHeight: 1.35, marginTop: 2 }}>
                  {typeof compassRec.title === "string" && (compassRec.title.includes("$") || compassRec.title.includes("\\")) ? <MathText>{compassRec.title}</MathText> : compassRec.title}
                </strong>
                <span style={{ fontSize: 12, fontWeight: 700, color: "#047857" }}>
                  {compassRec.meta}
                </span>
              </div>
              <div className="sr-cta-pair">
                {compassRec.courseId > 0 ? (
                  <button
                    type="button"
                    className="sr-btn-primary"
                    onClick={() =>
                      setPreviewState({
                        courseId: compassRec.courseId,
                        previewTarget: compassRec.previewTarget,
                      })
                    }
                  >
                    ▶ Học &amp; làm thử miễn phí 60 giây
                  </button>
                ) : null}
                <button
                  type="button"
                  className="sr-btn-outline"
                  style={{ background: "var(--surface, #ffffff)" }}
                  onClick={() => {
                    const el = document.getElementById(compassRec.scrollToId);
                    el?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                >
                  Nhảy thẳng tới kệ gói này ↓
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* V5.2: Thanh Dán Đề Bài Ra Ngay Video Thầy Giải 1080p Trong 3 Giây */}
        <StorefrontInstantVideoSearchV52
          isUnlockedLearner={Boolean(data?.activeTripwireCredit || (sessionToken && sessionToken.length > 5))}
          onOpenTripwireCheckout={(targetKey) => {
            if (data?.tripwireCard) {
              const meta = TRIPWIRE_TARGETS[targetKey] ?? TRIPWIRE_TARGETS.tn;
              setCheckoutTarget({
                targetKind: "course",
                targetId: data.tripwireCard.id,
                title: meta.title,
                tier: "advanced",
                orderPurpose: "new_purchase",
                duoAvailable: false,
                basePriceVnd: data.tripwireCard.priceVnd,
                duoPriceVnd: 0,
                gradeHint: meta.gradeHint,
                tripwireTarget: meta.key,
              });
            } else {
              const el = document.getElementById("sr-shelf-tripwire");
              el?.scrollIntoView({ behavior: "smooth", block: "center" });
            }
          }}
        />

        {/* V5.3: Thanh Đòn bẩy Tăng trưởng (Nhắc Ví 39k + Máy tính SAT Bluebook công khai + Ghép Gói Đôi 24h + Phiếu Báo cáo Phụ huynh) */}
        <StorefrontGrowthActionStripV53
          onNavigate={(p) => {
            try {
              window.history.pushState({}, "", p);
              window.dispatchEvent(new PopStateEvent("popstate"));
            } catch {
              window.location.href = p;
            }
          }}
        />

        {/* Thanh Pill lọc nhanh đồng bộ 2 chiều với La bàn */}
        <div className="sr-filter-wrap">
          <span style={{ fontSize: 12, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.05em", opacity: 0.68 }}>
            Đang lọc theo:{" "}
            {COMPASS_GRADES.find((g) => g.id === compassGrade)?.label} ·{" "}
            {COMPASS_GOALS.find((g) => g.id === filter)?.pillLabel ?? "Tất cả kệ hàng"}
          </span>
          <div className="sr-filter-bar" role="tablist" aria-label="Chọn nhanh kỳ thi mục tiêu">
            {COMPASS_GOALS.map((gl) => (
              <button
                key={gl.id}
                type="button"
                className={`sr-pill${filter === gl.id ? " is-active" : ""}`}
                onClick={() => handleCompassGoalSelect(gl.id)}
              >
                {gl.pillLabel}
              </button>
            ))}
            <button
              type="button"
              className={`sr-pill${showRedeemCodeBox ? " is-active" : ""}`}
              style={
                showRedeemCodeBox
                  ? undefined
                  : { borderColor: "rgba(37,99,235,0.45)", color: "#1d4ed8", fontWeight: 800 }
              }
              onClick={() => setShowRedeemCodeBox((v) => !v)}
            >
              🔑 Nhập mã kích hoạt
            </button>
          </div>
        </div>
        {showRedeemCodeBox ? (
          <div style={{ marginTop: 12 }}>
            <StudentQuickActivationCodeBox
              accessCode={accessCode}
              sessionToken={sessionToken}
              defaultEmail={cachedEmail}
              onUnlocked={(claimedToken, unlockedCourseId) => {
                setShowRedeemCodeBox(false);
                if (claimedToken) onClaimedSession?.(claimedToken, unlockedCourseId);
                onOpenCourse?.(unlockedCourseId);
              }}
            />
          </div>
        ) : null}
      </div>

      {commerceMode === "review" ? (
        <div className="sr-review-banner" role="status" style={{ order: 2 }}>
          <strong>🟡 Trạng thái chờ xác nhận Thông báo TMĐT (Bộ Công Thương):</strong>{" "}
          {compliance.data?.reviewBlockMessage || REVIEW_BLOCK_FALLBACK_MESSAGE}
        </div>
      ) : null}

      {/* VÉ HỌC & THI THỬ 7 NGÀY 39.000Đ — CHO CHỌN RÕ 1 TRONG 5 KỲ THI */}
      {data.tripwireCard ? (
        <article id="sr-tripwire-ticket" className="sr-tripwire-hero" style={{ order: 2 }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              <span className="sr-tripwire-tag">Vé Trải Nghiệm Thật 7 Ngày · Chọn Đúng Kỳ Thi Của Em</span>
              <span className="sr-tripwire-subtag">
                Hoàn lại đủ 100% ({fmtVndPlain(data.tripwireCard.priceVnd)}) vào Ví nâng cấp trong 7 ngày
              </span>
              {data.tripwireCard.status === "draft" ? (
                <span className="sr-draft-pill" style={{ background: "rgba(251,191,36,0.25)", color: "#fde68a" }}>
                  Bản nháp Admin
                </span>
              ) : null}
            </div>
            <span style={{ fontSize: 12, color: "#e2e8f0", fontWeight: 700 }}>
              Bấm chọn 1 trong 5 mục tiêu dưới đây trước khi mở vé:
            </span>
          </div>

          <div className="sr-tw-tabs" role="tablist" aria-label="Chọn kỳ thi cho Vé thử 7 ngày 39k">
            {(Object.values(TRIPWIRE_TARGETS) as Array<(typeof TRIPWIRE_TARGETS)[StorefrontTripwireTabKey]>).map((item) => {
              const on = item.key === tripwireTarget;
              return (
                <button
                  key={item.key}
                  type="button"
                  className={`sr-tw-tab${on ? " is-active" : ""}`}
                  onClick={() => setTripwireTarget(item.key)}
                >
                  <span>{item.shortTab}</span>
                  {on ? <span>✓</span> : null}
                </button>
              );
            })}
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 20,
              paddingTop: 12,
              borderTop: "1px solid rgba(255,255,255,0.16)",
            }}
          >
            <div style={{ flex: "1 1 380px", display: "flex", flexDirection: "column", gap: 6 }}>
              <span style={{ fontSize: 11, fontWeight: 900, color: "#fde047", letterSpacing: "0.05em" }}>
                ĐANG CHỌN: {typeof curTwMeta.badge === "string" && (curTwMeta.badge.includes("$") || curTwMeta.badge.includes("\\")) ? <MathText>{curTwMeta.badge}</MathText> : curTwMeta.badge}
              </span>
              <h2 style={{ margin: 0, fontSize: "clamp(18px, 2.2vw, 23px)", fontWeight: 900, lineHeight: 1.3 }}>
                {typeof curTwMeta.title === "string" && (curTwMeta.title.includes("$") || curTwMeta.title.includes("\\")) ? <MathText>{curTwMeta.title}</MathText> : curTwMeta.title}
              </h2>
              <p style={{ margin: 0, fontSize: 13.5, color: "#e2e8f0", lineHeight: 1.55, maxWidth: 740 }}>
                {curTwMeta.desc}
              </p>
            </div>

            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 10 }}>
              <div style={{ textAlign: "right" }}>
                {data.tripwireCard.listPriceVnd > data.tripwireCard.priceVnd ? (
                  <div style={{ fontSize: 12, textDecoration: "line-through", color: "#cbd5e1" }}>
                    Giá mở lẻ: {fmtVndPlain(data.tripwireCard.listPriceVnd)}
                  </div>
                ) : null}
                <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                  <span style={{ fontSize: 30, fontWeight: 900, color: "#fde047" }}>
                    {fmtVndPlain(data.tripwireCard.priceVnd)}
                  </span>
                  <span
                    style={{
                      fontSize: 11.5,
                      fontWeight: 800,
                      padding: "2px 9px",
                      borderRadius: 999,
                      background: "rgba(16,185,129,0.28)",
                      color: "#a7f3d0",
                    }}
                  >
                    {curTwMeta.unitText}
                  </span>
                </div>
              </div>
              <div className="sr-cta-pair" style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                {data.tripwireCard.enrolledTier ? (
                  <button
                    type="button"
                    data-card-primary-cta="true"
                    className="sr-amber-btn"
                    style={{ background: "#34d399" }}
                    onClick={() => onOpenCourse?.(data.tripwireCard!.id)}
                  >
                    Vào phòng học
                  </button>
                ) : (
                  <button
                    type="button"
                    data-card-primary-cta="true"
                    className="sr-amber-btn"
                    onClick={() => {
                      if (isReviewMode) {
                        setPreviewState({
                          courseId: data.tripwireCard!.id,
                          previewTarget: curTwMeta.key,
                          titleOverride: curTwMeta.title,
                        });
                        return;
                      }
                      openCheckout({
                        targetKind: "course",
                        targetId: data.tripwireCard!.id,
                        title: curTwMeta.title,
                        tier: "advanced",
                        orderPurpose: "new_purchase",
                        duoAvailable: false,
                        basePriceVnd: data.tripwireCard!.priceVnd,
                        duoPriceVnd: 0,
                        gradeHint: curTwMeta.gradeHint,
                        tripwireTarget: curTwMeta.key,
                      });
                    }}
                  >
                    {isReviewMode ? "Học thử miễn phí" : `Mở vé ${fmtVndPlain(data.tripwireCard.priceVnd)} · QR`}
                  </button>
                )}
                {isCourseShareEnabledClientW7() ? (
                  <button
                    type="button"
                    data-card-share-btn="true"
                    className="sr-ghost-white-btn sr-btn-share-link"
                    title="Sao chép link chia sẻ khóa học công khai (/s/khoa-hoc/...)"
                    aria-label={`Chia sẻ khóa học ${curTwMeta.title}`}
                    onClick={() => copyCourseShareLinkW7(data.tripwireCard!.id, curTwMeta.title)}
                  >
                    🔗 Chia sẻ
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </article>
      ) : null}

      {/* KỆ 4 BỘ ĐỀ LUYỆN THI 2027 = 4 KỲ THI */}
      {filteredExamPacks.length > 0 ? (
        <div id="sr-shelf-exam-10-10" style={{ order: prioritizeSgkShelf ? 4 : 3 }}>
          <div className="sr-shelf-head">
            <span className="sr-kicker is-blue">
              Kệ 4 Bộ Đề Luyện Thi 2027
            </span>
            <h2 className="sr-shelf-title">
              {uiCfg?.examShelfTitle?.trim() || "Chọn đúng kỳ thi của em — luyện sát đề thật, xem video câu hay bẫy"}
            </h2>
            <p className="sr-shelf-desc">
              {uiCfg?.examShelfDesc?.trim() ||
                "Mỗi bộ đề bám sát đúng cấu trúc từng kỳ thi 2027, có lời giải chi tiết, video chữa các câu hay gài bẫy và đề tương tự đổi số 1–1 để em tự rèn phản xạ."}
            </p>
          </div>

          <div className="sr-grid-4">
            {filteredExamPacks.map((pack) => {
              // Chỉ nhận diện V-ACT theo segment: kho TN sống có 31 đề, heuristic theo số đề
              // từng khiến thẻ Tốt nghiệp bốc nhầm câu V-ACT (V3.2).
              const isVact20 = pack.targetSegment === "vact_20";
              const isHsca = pack.targetSegment === "hsca_10_10";
              const isLivingTn = pack.targetSegment === "tn_7plus";
              const isHot = isVact20 || isLivingTn;
              const credit = calcCredit(pack.priceVnd, false, false);
              const shownPrice = pack.priceVnd - credit;
              const totalExams = isVact20
                ? Math.max(20, pack.originalExamCount)
                : Math.max(1, pack.originalExamCount + pack.twinExamCount);
              const perExamVnd = Math.round(shownPrice / totalExams);
              const duoPerFriend = 0;
              const audienceText =
                ((pack.audienceText && pack.audienceText.trim()) ||
                AUDIENCE_BY_SEGMENT[pack.targetSegment]) ??
                "Dành cho học sinh THPT muốn luyện đề bấm giờ sát cấu trúc thi thật kèm video chữa câu chốt điểm.";

              return (
                <article
                  key={pack.id}
                  className={`sr-card${isHot ? " is-hot" : ""}`}
                >
                  {isLivingTn ? (
                    <span className="sr-ribbon is-live">🔥 Đề Trường &amp; Sở 2026–2027 · Cập nhật liên tục</span>
                  ) : isVact20 ? (
                    <span className="sr-ribbon is-emerald">{totalExams || 20} đề · Video giải chi tiết</span>
                  ) : isHsca ? (
                    <span className="sr-ribbon">Đúng đề Toán 40 câu</span>
                  ) : null}

                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                      <span className={`sr-badge ${segmentBadgeTone(pack.targetSegment)}`}>
                        {pack.badgeText || pack.grade}
                      </span>
                      {pack.status === "draft" ? (
                        <span className="sr-draft-pill">Nháp Admin</span>
                      ) : null}
                    </div>
                    <div style={{ fontSize: 12, fontWeight: 700, opacity: 0.68 }}>{pack.grade}</div>
                    <h3 style={{ margin: 0, fontSize: 17.5, fontWeight: 900, lineHeight: 1.32 }}>
                      {typeof pack.title === "string" && (pack.title.includes("$") || pack.title.includes("\\")) ? (
                        <MathText>{pack.title}</MathText>
                      ) : pack.title.includes("(H-SCA 2027)") ? (
                        <>
                          {pack.title.split("(H-SCA 2027)")[0]}
                          <span className="sr-nowrap-token">(H-SCA 2027)</span>
                          {pack.title.split("(H-SCA 2027)").slice(1).join("(H-SCA 2027)")}
                        </>
                      ) : (
                        pack.title
                      )}
                    </h3>

                    <div className={`sr-audience-box${isVact20 ? " is-emerald" : ""}`}>
                      <strong style={{ color: isVact20 ? "#047857" : "#1d4ed8" }}>🎯 Phù hợp với em nếu: </strong>
                      <span>{audienceText}</span>
                    </div>

                    <p style={{ margin: 0, fontSize: 13, opacity: 0.82, lineHeight: 1.5 }}>
                      {pack.description}
                    </p>

                    <div className="sr-ai-privilege">
                      🤖 Đặc quyền vượt xa đề PDF: Hỏi Gia sư AI từng bước câu sai + Tự nhắc công thức
                      &amp; 5 câu tương tự ngay dưới đáp án!
                    </div>

                    {isLivingTn ? (
                      <div className="sr-pipeline">
                        <div className="sr-pipeline-col">
                          <strong>Đề Trường &amp; Sở</strong>
                          <span style={{ opacity: 0.72 }}>Đang thi năm 2026–2027</span>
                        </div>
                        <div className="sr-pipeline-col is-mid">
                          <strong style={{ color: "#dc2626" }}>Thêm đề liên tục</strong>
                          <span style={{ opacity: 0.72 }}>Không giới hạn số đề</span>
                        </div>
                        <div className="sr-pipeline-col">
                          <strong style={{ color: "#059669" }}>Giá không đổi</strong>
                          <span style={{ opacity: 0.72 }}>Video + Đề luyện lại</span>
                        </div>
                      </div>
                    ) : isVact20 ? (
                      <div className="sr-pipeline">
                        <div className="sr-pipeline-col">
                          <strong>{totalExams} đề sát cấu trúc thật</strong>
                          <span style={{ opacity: 0.72 }}>2.175 câu độc lập</span>
                        </div>
                        <div className="sr-pipeline-col is-mid">
                          <strong style={{ color: "#2563eb" }}>Video giảng sâu</strong>
                          <span style={{ opacity: 0.72 }}>Chữa chi tiết từng bước</span>
                        </div>
                        <div className="sr-pipeline-col">
                          <strong style={{ color: "#059669" }}>Đợt 1 &amp; Đợt 2</strong>
                          <span style={{ opacity: 0.72 }}>Toán · Logic · Số liệu</span>
                        </div>
                      </div>
                    ) : (
                      <div className="sr-pipeline">
                        <div className="sr-pipeline-col">
                          <strong>{pack.originalExamCount} đề chính thức</strong>
                          <span style={{ opacity: 0.72 }}>
                            {isHsca ? "40 câu · 4 phần" : "Chuẩn cấu trúc thi"}
                          </span>
                        </div>
                        <div className="sr-pipeline-col is-mid">
                          <strong style={{ color: "#2563eb" }}>Video chữa</strong>
                          <span style={{ opacity: 0.72 }}>Câu gài bẫy</span>
                        </div>
                        <div className="sr-pipeline-col">
                          <strong style={{ color: "#059669" }}>+{pack.twinExamCount} đề tương tự</strong>
                          <span style={{ opacity: 0.72 }}>Đổi số để luyện lại</span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div style={{ paddingTop: 10, borderTop: "1px solid rgba(148,163,184,0.18)" }}>
                    <div className="sr-price-row">
                      <span className="sr-price-now">{fmtVndPlain(shownPrice)}</span>
                      {pack.listPriceVnd > shownPrice ? (
                        <span className="sr-price-old">{fmtVndPlain(pack.listPriceVnd)}</span>
                      ) : null}
                      <span className="sr-unit-tag">
                        {isLivingTn
                          ? "Mua 1 lần · Cập nhật thêm đề mới miễn phí"
                          : `Chỉ ${fmtVndPlain(perExamVnd)}/đề`}
                      </span>
                    </div>
                    {credit > 0 ? (
                      <div className="sr-credit-note">
                        Đã tự trừ -{fmtVndPlain(credit)} từ Ví vé thử 7 ngày!
                      </div>
                    ) : null}
                    {duoPerFriend > 0 ? (
                      <div className="sr-duo-line">
                        <b style={{ color: "#4f46e5" }}>Mua chung:</b>{" "}
                        <strong>{fmtVndPlain(duoPerFriend)}/bạn</strong> (2 tài khoản riêng)
                      </div>
                    ) : null}

                    <div className="sr-cta-pair">
                      {pack.enrolledTier ? (
                        <button
                          type="button"
                          data-card-primary-cta="true"
                          className="sr-btn-emerald"
                          onClick={() => onOpenCourse?.(pack.id)}
                        >
                          Vào phòng học
                        </button>
                      ) : (
                        <button
                          type="button"
                          data-card-primary-cta="true"
                          className={isVact20 ? "sr-btn-emerald" : "sr-btn-primary"}
                          onClick={() => {
                            if (isReviewMode) {
                              setPreviewState({
                                courseId: pack.id,
                                previewTarget: isVact20
                                  ? "vact"
                                  : isHsca
                                    ? "hsca"
                                    : pack.targetSegment === "sat_math"
                                      ? "sat"
                                      : "tn",
                              });
                              return;
                            }
                            openCheckout({
                              targetKind: "course",
                              targetId: pack.id,
                              title: pack.title,
                              tier: "advanced",
                              orderPurpose: "new_purchase",
                              duoAvailable: false,
                              basePriceVnd: pack.priceVnd,
                              duoPriceVnd: 0,
                              gradeHint: pack.grade.includes("10")
                                ? "10"
                                : pack.grade.includes("11")
                                  ? "11"
                                  : "12",
                            });
                          }}
                        >
                          {isReviewMode ? "Xem bài mẫu miễn phí" : "Mở trọn bộ · QR"}
                        </button>
                      )}
                      {isCourseShareEnabledClientW7() ? (
                        <button
                          type="button"
                          data-card-share-btn="true"
                          className="sr-btn-outline sr-btn-share-link"
                          title="Sao chép link chia sẻ khóa học công khai (/s/khoa-hoc/...)"
                          aria-label={`Chia sẻ khóa học ${pack.title}`}
                          onClick={() => copyCourseShareLinkW7(pack.id, pack.title)}
                        >
                          🔗 Chia sẻ
                        </button>
                      ) : null}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* KỆ PHÒNG HỌC 4 BƯỚC SGK & SBT 10-11-12 (TỰ ĐỘNG ĐẨY LÊN TRÊN KỆ ĐỀ KHI HỌC SINH CHỌN LỚP 10 / LỚP 11) */}
      {filteredCourses.length > 0 ? (
        <div id="sr-shelf-sgk-sbt" style={{ order: prioritizeSgkShelf ? 3 : 4 }}>
          <div className="sr-shelf-head">
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              <span className="sr-kicker is-emerald">
                Khóa Toán 10, 11, 12 Kết Nối Tri Thức — Học Chắc Cả Năm Trên Lớp
              </span>
              {prioritizeSgkShelf ? (
                <span className="sr-unit-tag">★ Ưu tiên số 1 cho khối lớp em đang chọn</span>
              ) : null}
            </div>
            <h2 className="sr-shelf-title">
              {uiCfg?.sgkShelfTitle?.trim() || "130 bài học Sách giáo khoa & Chuyên đề — học chắc cả năm trên lớp"}
            </h2>
            <p className="sr-shelf-desc">
              {uiCfg?.sgkShelfDesc?.trim() ? (
                uiCfg.sgkShelfDesc.trim()
              ) : (
                <>
                  Mỗi bài học đều có đủ <b>4 bước khép kín</b>: Video 16:9 chia mốc phân cảnh &rarr; Phiếu công
                  thức PDF 1 trang A4 &rarr; Chốt nhanh lý thuyết &rarr; Khay bài tập SGK chấm tự động kèm câu
                  Đổi số 1–1. Mua gói <b>Cơ bản SGK (249.000đ)</b> nâng cấp trong <b>14 ngày đầu chỉ bù đúng +150.000đ</b>{" "}
                  và <b>giữ nguyên 100% tiến độ học</b>!
                </>
              )}
            </p>
          </div>

          <div className="sr-grid-3">
            {filteredCourses.map((course) => {
              const isBasicEnrolled = course.enrolledTier === "basic";
              const isAdvEnrolled = course.enrolledTier === "advanced";
              const selectedTier = isBasicEnrolled
                ? "advanced"
                : (tierChoiceByCourse[course.id] ?? "basic");
              const advPrice =
                course.advancedPriceVnd > 0
                  ? course.advancedPriceVnd
                  : course.priceVnd + course.earlyUpgradeDiffVnd;
              const rawPrice = isBasicEnrolled
                ? course.earlyUpgradeDiffVnd
                : selectedTier === "advanced"
                  ? advPrice
                  : course.priceVnd;
              const credit = calcCredit(rawPrice, false, isBasicEnrolled);
              const finalPrice = rawPrice - credit;
              const gradeMatched =
                compassGrade !== "all" && course.targetSegment === `sgk_${compassGrade}`;
              const sgkAudience =
                ((course.audienceText && course.audienceText.trim()) ||
                AUDIENCE_BY_SEGMENT[course.targetSegment]) ??
                "Học sinh THPT muốn nắm chắc gốc SGK và nâng cao điểm kiểm tra Giữa kỳ, Học kỳ trên lớp.";
              const sgkStatsLine =
                SGK_STATS_BY_SEGMENT[course.targetSegment] ??
                `${Math.max(32, course.lessonCount)} Video 16:9 phân cảnh · Phiếu PDF 1 trang A4 · Bài tập tự chấm`;

              return (
                <article
                  key={course.id}
                  className={`sr-card${
                    isBasicEnrolled ? " is-upgrade" : gradeMatched ? " is-grade-match" : ""
                  }`}
                >
                  {gradeMatched ? (
                    <span className="sr-ribbon">★ Đúng khối Lớp {compassGrade} của em</span>
                  ) : null}
                  <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <span className="sr-badge sr-badge-emerald">{course.badgeText || course.grade}</span>
                      {course.status === "draft" ? (
                        <span className="sr-draft-pill">Nháp Admin</span>
                      ) : (
                        <small style={{ fontWeight: 700, opacity: 0.68 }}>{course.grade} · Cả năm</small>
                      )}
                    </div>
                    <h3 style={{ margin: 0, fontSize: 18, fontWeight: 900, lineHeight: 1.3 }}>
                      {typeof course.title === "string" && (course.title.includes("$") || course.title.includes("\\")) ? <MathText>{course.title}</MathText> : course.title}
                    </h3>

                    <div className="sr-audience-box is-emerald">
                      <strong style={{ color: "#047857" }}>🎯 Phù hợp với em nếu: </strong>
                      <span>{sgkAudience}</span>
                    </div>

                    <p style={{ margin: 0, fontSize: 13, opacity: 0.8 }}>{course.description}</p>

                    <div
                      style={{
                        fontSize: 11.5,
                        fontWeight: 750,
                        color: "#1d4ed8",
                        background: "rgba(148,163,184,0.12)",
                        padding: "8px 11px",
                        borderRadius: 12,
                      }}
                    >
                      ✓ {sgkStatsLine}
                    </div>

                    {isBasicEnrolled ? (
                      <div
                        style={{
                          padding: 12,
                          borderRadius: 16,
                          background: "rgba(16,185,129,0.1)",
                          border: "1px solid rgba(16,185,129,0.28)",
                          fontSize: 12.5,
                        }}
                      >
                        <strong style={{ color: "#047857", display: "block", marginBottom: 3 }}>
                          Đang ở Gói Cơ bản SGK · Giữ 100% tiến độ đã học
                        </strong>
                        <span>
                          Nâng cấp mở trọn bộ Sách bài tập cả năm chỉ bù từ{" "}
                          <b>+{fmtVndPlain(course.earlyUpgradeDiffVnd)}</b> (trong{" "}
                          {course.earlyUpgradeDays} ngày đầu).
                        </span>
                      </div>
                    ) : isAdvEnrolled ? (
                      <div
                        style={{
                          padding: 12,
                          borderRadius: 16,
                          background: "rgba(37,99,235,0.1)",
                          fontSize: 12.5,
                          fontWeight: 700,
                          color: "#1d4ed8",
                        }}
                      >
                        ✓ Đã mở khóa trọn gói Nâng cao (Cả SGK &amp; Sách bài tập)
                      </div>
                    ) : (
                      <div className="sr-switch-track" role="group" aria-label="Chọn gói Cơ bản hoặc Nâng cao">
                        <button
                          type="button"
                          className={`sr-switch-btn${selectedTier === "basic" ? " is-active-basic" : ""}`}
                          onClick={() =>
                            setTierChoiceByCourse((prev) => ({ ...prev, [course.id]: "basic" }))
                          }
                        >
                          Cơ bản SGK · {Math.round(course.priceVnd / 1000)}k
                        </button>
                        <button
                          type="button"
                          className={`sr-switch-btn${selectedTier === "advanced" ? " is-active-adv" : ""}`}
                          onClick={() =>
                            setTierChoiceByCourse((prev) => ({ ...prev, [course.id]: "advanced" }))
                          }
                        >
                          Nâng cao + Sách bài tập · {Math.round(advPrice / 1000)}k
                        </button>
                      </div>
                    )}

                    <ul className="sr-checklist">
                      <li>
                        <span style={{ color: "#059669", fontWeight: 900 }}>✓</span>
                        <span>Video từng bài + Tờ tóm tắt công thức 1 trang A4</span>
                      </li>
                      <li>
                        <span style={{ color: "#059669", fontWeight: 900 }}>✓</span>
                        <span>Chốt nhanh lý thuyết &amp; bài tập tự chấm kèm câu tương tự đổi số</span>
                      </li>
                      {selectedTier === "advanced" || isBasicEnrolled || isAdvEnrolled ? (
                        <li className="is-highlight">
                          <span style={{ color: "#2563eb", fontWeight: 900 }}>★</span>
                          <span>Mở trọn bộ bài tập Sách bài tập nâng cao</span>
                        </li>
                      ) : (
                        <li style={{ opacity: 0.76 }}>
                          <span style={{ fontWeight: 800 }}>↗</span>
                          <span>
                            Mở thử sẵn 2 câu Sách bài tập/chương · Bù +{fmtVndPlain(course.earlyUpgradeDiffVnd)}{" "}
                            trong {course.earlyUpgradeDays} ngày đầu khi muốn lên Nâng cao
                          </span>
                        </li>
                      )}
                    </ul>
                  </div>

                  <div style={{ paddingTop: 10, borderTop: "1px solid rgba(148,163,184,0.18)" }}>
                    <div className="sr-price-row">
                      <span className={`sr-price-now${isBasicEnrolled ? " is-emerald" : ""}`}>
                        {isBasicEnrolled ? `+${fmtVndPlain(finalPrice)}` : fmtVndPlain(finalPrice)}
                      </span>
                      {!isBasicEnrolled && selectedTier === "advanced" ? (
                        <span className="sr-price-old">
                          {fmtVndPlain(course.priceVnd + course.lateUpgradeDiffVnd)}
                        </span>
                      ) : null}
                      <span className="sr-unit-tag">
                        {isBasicEnrolled
                          ? "Bù chênh lệch chuyển gói"
                          : selectedTier === "basic"
                            ? "~27.000đ / tháng"
                            : "Trọn Sách giáo khoa & Sách bài tập"}
                      </span>
                    </div>
                    {credit > 0 ? (
                      <div className="sr-credit-note">
                        Đã tự trừ -{fmtVndPlain(credit)} từ Ví vé thử 7 ngày!
                      </div>
                    ) : null}

                    <div className="sr-cta-pair">
                      {isAdvEnrolled || isBasicEnrolled ? (
                        <button
                          type="button"
                          data-card-primary-cta="true"
                          className="sr-btn-emerald"
                          onClick={() => onOpenCourse?.(course.id)}
                        >
                          Vào phòng học
                        </button>
                      ) : (
                        <button
                          type="button"
                          data-card-primary-cta="true"
                          className="sr-btn-primary"
                          onClick={() => {
                            if (isReviewMode) {
                              setPreviewState({
                                courseId: course.id,
                                previewTarget: "sgk",
                              });
                              return;
                            }
                            openCheckout({
                              targetKind: "course",
                              targetId: course.id,
                              title: course.title,
                              tier: selectedTier,
                              orderPurpose: "new_purchase",
                              duoAvailable: false,
                              basePriceVnd: selectedTier === "advanced" ? advPrice : course.priceVnd,
                              duoPriceVnd: 0,
                              gradeHint: course.grade.includes("10")
                                ? "10"
                                : course.grade.includes("11")
                                  ? "11"
                                  : "12",
                            });
                          }}
                        >
                          {isReviewMode
                            ? "Học thử miễn phí"
                            : selectedTier === "advanced"
                              ? "Mở gói Nâng cao"
                              : "Mở gói Cơ bản"}
                        </button>
                      )}
                      {isCourseShareEnabledClientW7() ? (
                        <button
                          type="button"
                          data-card-share-btn="true"
                          className="sr-btn-outline sr-btn-share-link"
                          title="Sao chép link chia sẻ khóa học công khai (/s/khoa-hoc/...)"
                          aria-label={`Chia sẻ khóa học ${course.title}`}
                          onClick={() => copyCourseShareLinkW7(course.id, course.title)}
                        >
                          🔗 Chia sẻ
                        </button>
                      ) : null}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* KỆ COMBO TIẾT KIỆM TỐI ĐA (4 COMBO GỒM CẢ COMBO KÉP ĐGNL V-ACT + H-SCA) */}
      {filteredBundles.length > 0 ? (
        <div id="sr-shelf-combos" style={{ order: 5 }}>
          <div className="sr-shelf-head">
            <span className="sr-kicker is-purple">
              Kệ Combo Lộ Trình Gộp · Tự Động Khấu Trừ Khóa Lẻ Đã Mở Trong 30 Ngày
            </span>
            <h2 className="sr-shelf-title">
              {uiCfg?.comboShelfTitle?.trim() || "Gói Combo Tiết Kiệm Cho Học Sinh Ôn Song Song Nhiều Mục Tiêu"}
            </h2>
            <p className="sr-shelf-desc">
              {uiCfg?.comboShelfDesc?.trim() ? (
                uiCfg.comboShelfDesc.trim()
              ) : (
                <>
                  Thi cả Tốt nghiệp lẫn V-ACT, hoặc săn đồng thời cả{" "}
                  <b>Kho Đề Trường &amp; Sở 2026–2027, 20 Đề V-ACT và 20 Đề H-SCA</b>? Chọn Combo giúp tiết kiệm ngay từ{" "}
                  <b>99.000đ đến 248.000đ</b>.
                </>
              )}
            </p>
          </div>

          <div className="sr-grid-2">
            {filteredBundles.map((b) => {
              const saved = Math.max(0, b.listPriceVnd - b.priceVnd);
              const credit = calcCredit(b.priceVnd, false, false);
              const shownPrice = b.priceVnd - credit;

              return (
                <article key={b.id} className={`sr-card${b.isFeatured ? " is-grade-match" : ""}`}>
                  {b.isFeatured ? (
                    <span className="sr-ribbon is-left">
                      ★ Được phụ huynh & học sinh Lớp 12 chọn nhiều nhất
                    </span>
                  ) : null}
                  <div style={{ display: "flex", flexDirection: "column", gap: 11, paddingTop: b.isFeatured ? 6 : 0 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <span className="sr-badge sr-badge-purple">
                        {b.badgeText || (saved > 0 ? `TIẾT KIỆM ${fmtVndPlain(saved)}` : b.grade)}
                      </span>
                      {b.status === "draft" ? (
                        <span className="sr-draft-pill">Nháp Admin</span>
                      ) : null}
                    </div>
                    <h3 style={{ margin: 0, fontSize: 18, fontWeight: 900, lineHeight: 1.3 }}>
                      {typeof b.title === "string" && (b.title.includes("$") || b.title.includes("\\")) ? <MathText>{b.title}</MathText> : b.title}
                    </h3>
                    <p style={{ margin: 0, fontSize: 13, opacity: 0.8, lineHeight: 1.5 }}>{typeof b.subtitle === "string" && (b.subtitle.includes("$") || b.subtitle.includes("\\")) ? <MathText>{b.subtitle}</MathText> : b.subtitle}</p>
                    <ul className="sr-checklist">
                      {b.items.map((it) => (
                        <li key={it.courseId}>
                          <span style={{ color: "#2563eb", fontWeight: 900 }}>✓</span>
                          <span>
                            {it.courseTitle}{" "}
                            <small style={{ opacity: 0.7 }}>
                              ({it.grantedTier === "advanced" ? "Trọn gói Nâng cao" : "Gói Cơ bản"})
                            </small>
                          </span>
                        </li>
                      ))}
                      {b.grantPlusDays > 0 ? (
                        <li style={{ fontWeight: 700, color: "#1d4ed8" }}>
                          <span>★</span>
                          <span>Tặng kèm {b.grantPlusDays} ngày Học Tốt Plus &amp; 46 video Casio V3</span>
                        </li>
                      ) : null}
                    </ul>
                  </div>

                  <div style={{ paddingTop: 10, borderTop: "1px solid rgba(148,163,184,0.18)", display: "flex", flexDirection: "column", gap: 10 }}>
                    <div>
                      <div className="sr-price-row">
                        <span className="sr-price-now">{fmtVndPlain(shownPrice)}</span>
                        {b.listPriceVnd > shownPrice ? (
                          <span className="sr-price-old">{fmtVndPlain(b.listPriceVnd)}</span>
                        ) : null}
                      </div>
                      {credit > 0 ? (
                        <div className="sr-credit-note">
                          Đã tự trừ -{fmtVndPlain(credit)} từ Ví vé thử 7 ngày!
                        </div>
                      ) : null}
                    </div>
                    <div className="sr-cta-pair">
                      <button
                        type="button"
                        data-card-primary-cta="true"
                        className="sr-btn-primary"
                        style={{ padding: "12px 16px", fontSize: 13.5 }}
                        onClick={() => {
                          if (isReviewMode && b.items[0]?.courseId) {
                            setPreviewState({
                              courseId: b.items[0].courseId,
                              titleOverride: b.title,
                            });
                            return;
                          }
                          openCheckout({
                            targetKind: "bundle",
                            targetId: b.id,
                            title: b.title,
                            tier: "advanced",
                            orderPurpose: "bundle_purchase",
                            duoAvailable: false,
                            basePriceVnd: b.priceVnd,
                            duoPriceVnd: 0,
                            gradeHint: "12",
                          });
                        }}
                      >
                        {isReviewMode ? "Xem bài mẫu Combo miễn phí" : "Mở trọn gói Combo · Quét VietQR"}
                      </button>
                      {isCourseShareEnabledClientW7() ? (
                        <button
                          type="button"
                          data-card-share-btn="true"
                          className="sr-btn-outline sr-btn-share-link"
                          title="Sao chép link chia sẻ gói Combo"
                          aria-label={`Chia sẻ gói Combo ${b.title}`}
                          onClick={() => copyBundleShareLinkW7(b.id, b.title, b.items[0]?.courseId)}
                        >
                          🔗 Chia sẻ
                        </button>
                      ) : null}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* KHO ĐỀ THI THẬT & ĐỀ MẪU MIỄN PHÍ ĐÃ PHÂN LOẠI RÕ NHÃN + CẦU NỐI KHÓA HỌC */}
      <div id="sr-free-exam-bridge" style={{ order: 6 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 12, marginBottom: 14 }}>
          <div className="sr-shelf-head" style={{ marginBottom: 0 }}>
            <span className="sr-kicker is-teal">
              Thư Viện Đề Thi Thật &amp; Đề Mẫu Miễn Phí · Đã Phân Loại Rõ Khối Lớp &amp; Kỳ Thi
            </span>
            <h2 className="sr-shelf-title">
              Làm Thử Đề Thi Thật Các Trường THPT &amp; Đề Mẫu — Biết Ngay Mình Cần Gói Nào
            </h2>
          </div>
          <div className="sr-filter-bar">
            {(
              [
                ["all", "Tất cả đề miễn phí"],
                ["tn", "🎓 TN THPT"],
                ["vact", "🧭 V-ACT"],
                ["hsca", "🏛️ H-SCA (ĐHSP)"],
                ["sat", "🌐 Digital SAT"],
                ["12", "Toán 12 (Học kỳ)"],
                ["11", "Toán 11"],
                ["10", "Toán 10"],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                className={`sr-pill${freeLibTab === k ? " is-active" : ""}`}
                onClick={() => setFreeLibTab(k)}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div className="sr-grid-free">
          {visibleFreeShowcase.map((item) => {
            const targetCourse =
              findCourseBySegment(item.previewSeg) ??
              data.tripwireCard ??
              data.examPacks[0];
            return (
              <article key={item.key} className="sr-card" style={{ padding: 17, gap: 12 }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                    <span className={`sr-badge ${item.badgeCls}`}>{typeof item.badge === "string" && (item.badge.includes("$") || item.badge.includes("\\")) ? <MathText>{item.badge}</MathText> : item.badge}</span>
                    <small style={{ fontWeight: 800, color: "#059669" }}>Miễn phí</small>
                  </div>
                  <h3 style={{ margin: 0, fontSize: 15, fontWeight: 900, lineHeight: 1.35 }}>
                    {typeof item.title === "string" && (item.title.includes("$") || item.title.includes("\\")) ? <MathText>{item.title}</MathText> : item.title}
                  </h3>
                  <p style={{ margin: 0, fontSize: 12, opacity: 0.75, lineHeight: 1.45 }}>
                    {item.meta}
                  </p>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingTop: 8, borderTop: "1px solid rgba(148,163,184,0.16)" }}>
                  {targetCourse ? (
                    <button
                      type="button"
                      className="sr-btn-outline"
                      onClick={() =>
                        setPreviewState({
                          courseId: targetCourse.id,
                          previewTarget: item.previewTarget,
                          titleOverride: item.title,
                        })
                      }
                    >
                      Làm thử câu mẫu ngay
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="sr-btn-primary"
                    style={{ background: "rgba(37,99,235,0.11)", color: "#1d4ed8", boxShadow: "none" }}
                    onClick={() => {
                      setCompassGrade(item.bridgeGrade);
                      handleCompassGoalSelect(item.bridgeFilter);
                      const targetId =
                        item.bridgeFilter === "sgk" ? "sr-shelf-sgk-sbt" : "sr-shelf-exam-10-10";
                      document.getElementById(targetId)?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                  >
                    {item.bridgeLabel} &rarr;
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* DẢI CAM KẾT 3 BƯỚC MỞ KHÓA TỰ ĐỘNG TRONG 10 GIÂY QUA VIETQR */}
      <div className="sr-trust-bar" style={{ order: 7 }}>
        <div className="sr-trust-item">
          <span className="sr-trust-icon" style={{ background: "rgba(37,99,235,0.12)", color: "#2563eb" }}>1</span>
          <div style={{ fontSize: 13 }}>
            <strong style={{ display: "block", fontSize: 14.5, marginBottom: 3 }}>Chọn mục tiêu &amp; Làm thử trước</strong>
            <span style={{ opacity: 0.78 }}>Bấm La bàn 3 giây để chọn đúng khối lớp &amp; kỳ thi, làm thử câu mẫu và xem video thầy chữa không cần đăng ký trước.</span>
          </div>
        </div>
        <div className="sr-trust-item">
          <span className="sr-trust-icon" style={{ background: "rgba(16,185,129,0.14)", color: "#059669" }}>2</span>
          <div style={{ fontSize: 13 }}>
            <strong style={{ display: "block", fontSize: 14.5, marginBottom: 3 }}>Quét VietQR 1 bước duy nhất</strong>
            <span style={{ opacity: 0.78 }}>Tự động điền sẵn số tiền (đã trừ Ví vé thử 39k hoặc mã ưu đãi) và nội dung mã đơn chuẩn NAPAS.</span>
          </div>
        </div>
        <div className="sr-trust-item">
          <span className="sr-trust-icon" style={{ background: "rgba(79,70,229,0.13)", color: "#4f46e5" }}>3</span>
          <div style={{ fontSize: 13 }}>
            <strong style={{ display: "block", fontSize: 14.5, marginBottom: 3 }}>SePay mở khóa tức thì sau 3 giây</strong>
            <span style={{ opacity: 0.78 }}>Tự động kích hoạt thẳng vào khóa học hoặc phòng luyện đề — không cần chờ duyệt hay nhập mã kích hoạt thủ công.</span>
          </div>
        </div>
      </div>

      {previewState !== null ? (
        <InstantPreviewDrawer
          courseId={previewState.courseId}
          previewTarget={previewState.previewTarget}
          titleOverride={previewState.titleOverride}
          isReviewMode={isReviewMode}
          onClose={() => setPreviewState(null)}
          onUnlockNow={(cId, title, priceVnd) => {
            const pTarget = previewState.previewTarget;
            setPreviewState(null);
            const isTw = data.tripwireCard?.id === cId;
            openCheckout({
              targetKind: "course",
              targetId: cId,
              title: isTw && pTarget ? TRIPWIRE_TARGETS[toStorefrontTabKey(pTarget)].title : title,
              tier: "advanced",
              orderPurpose: "new_purchase",
              duoAvailable: false,
              basePriceVnd: isTw ? (data.tripwireCard?.priceVnd ?? 39_000) : priceVnd,
              duoPriceVnd: 0,
              gradeHint: pTarget === "sgk" ? "10" : pTarget === "sat" ? "11" : "12",
              tripwireTarget: isTw ? pTarget : undefined,
            });
          }}
        />
      ) : null}

      {reviewNoticeOpen ? (
        <div className="showroom-overlay" role="dialog" aria-modal="true" onClick={() => setReviewNoticeOpen(false)}>
          <div className="showroom-modal" style={{ width: "min(520px, 100%)" }} onClick={(e) => e.stopPropagation()}>
            <div className="showroom-modal-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 900 }}>Tạm khóa thu phí trực tuyến</h2>
              <button type="button" className="secondary" onClick={() => setReviewNoticeOpen(false)}>Đóng</button>
            </div>
            <div className="showroom-modal-body">
              <div className="sr-review-banner" role="status">
                <strong>🟡 Trạng thái chờ xác nhận Thông báo TMĐT (Bộ Công Thương):</strong>{" "}
                {compliance.data?.reviewBlockMessage || REVIEW_BLOCK_FALLBACK_MESSAGE}
              </div>
              <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55 }}>
                Em vẫn làm thử miễn phí, nhập mã kích hoạt hoặc đăng nhập bằng email lớp học thêm để vào học ngay trong lúc chờ xác nhận.
              </p>
            </div>
            <div className="showroom-modal-foot">
              <button type="button" className="sr-btn-primary" style={{ width: "100%", padding: "12px 16px" }} onClick={() => setReviewNoticeOpen(false)}>
                Đã hiểu
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {checkoutTarget ? (
        <ShowroomQuickCheckoutModalV34
          target={checkoutTarget}
          accessCode={accessCode}
          sessionToken={sessionToken}
          onClose={() => setCheckoutTarget(null)}
          onEmailEntered={(em) => {
            saveCachedBuyerEmail(em);
            setCachedEmail(em);
          }}
          onUnlocked={(token, courseId) => {
            setCheckoutTarget(null);
            if (token && onClaimedSession) {
              onClaimedSession(token, courseId);
            } else if (onOpenCourse) {
              onOpenCourse(courseId);
            }
          }}
        />
      ) : null}
    </section>
  );
}

// Mẫu câu hỏi dự phòng theo từng mục tiêu trên Client (phòng trường hợp mất mạng tạm thời)
const CLIENT_FALLBACK_BY_TARGET: Record<
  StorefrontTripwireTabKey,
  Array<{
    questionId: number;
    questionType: string;
    level: number;
    contentTier: string;
    promptTex: string;
    sharedStemTex: string;
    options: string[];
    answerTex: string;
    explanationTex: string;
    solutionVideo: null;
  }>
> = {
  tn: [
    {
      questionId: -101,
      questionType: "multiple_choice",
      level: 1,
      contentTier: "basic",
      promptTex: "Tập nghiệm của bất phương trình $\\log_2(x - 1) < 3$ là:",
      sharedStemTex: "",
      options: ["$(1; 9)$", "$(-\\infty; 9)$", "$(1; 7)$", "$(0; 9)$"],
      answerTex: "A",
      explanationTex:
        "Điều kiện xác định: $x > 1$. Khi đó $\\log_2(x - 1) < 3 \\Leftrightarrow x - 1 < 8 \\Leftrightarrow x < 9$. Vậy $x \\in (1; 9)$.",
      solutionVideo: null,
    },
    {
      questionId: -102,
      questionType: "multiple_choice",
      level: 3,
      contentTier: "basic",
      promptTex:
        "Một xưởng sản xuất $x$ lô hàng mỗi tuần ($1 \\le x \\le 11$) với lợi nhuận (triệu đồng) $P(x) = -x^3 + 12x^2 - 36x + 64$. Giá trị lợi nhuận cực đại với $x > 3$ bằng bao nhiêu triệu đồng?",
      sharedStemTex: "",
      options: ["$64$", "$32$", "$48$", "$72$"],
      answerTex: "A",
      explanationTex:
        "Giải $P'(x) = -3x^2 + 24x - 36 = 0 \\Leftrightarrow x = 2$ hoặc $x = 6$. Với $x > 3$, hàm số đạt cực đại tại $x = 6$ và $P(6) = 64$ triệu đồng.",
      solutionVideo: null,
    },
  ],
  vact: [
    {
      questionId: -201,
      questionType: "multiple_choice",
      level: 3,
      contentTier: "advanced",
      promptTex:
        "[Phân tích Số liệu V-ACT] Sản lượng mặt hàng X năm 2025 đạt $260$ nghìn tấn và năm 2026 đạt $312$ nghìn tấn (chiếm $40\\%$ tổng sản lượng toàn nhóm năm 2026). Tốc độ tăng năm 2026 so với 2025 và tổng sản lượng toàn nhóm năm 2026 lần lượt là:",
      sharedStemTex: "",
      options: [
        "Tăng $20\\%$ và $780$ nghìn tấn",
        "Tăng $16,7\\%$ và $780$ nghìn tấn",
        "Tăng $20\\%$ và $650$ nghìn tấn",
        "Tăng $52\\%$ và $780$ nghìn tấn",
      ],
      answerTex: "A",
      explanationTex:
        "Tốc độ tăng $\\dfrac{312 - 260}{260} \\cdot 100\\% = 20\\%$; tổng sản lượng nhóm $\\dfrac{312}{0,4} = 780$ nghìn tấn.",
      solutionVideo: null,
    },
  ],
  hsca: [
    {
      questionId: -301,
      questionType: "multiple_choice",
      level: 3,
      contentTier: "advanced",
      promptTex:
        "[Phần II H-SCA ĐHSP] Cho hàm số $y = \\dfrac{x^2 + 1}{x - 1}$ có đồ thị $(C)$. Xét: (1) TCĐ $x = 1$; (2) Nghịch biến trên $(0; 2)$; (3) TCX $y = x + 1$; (4) Tâm đối xứng $I(1; 2)$. Tổ hợp các mệnh đề đúng là:",
      sharedStemTex: "",
      options: ["(1), (3), (4)", "(1), (2), (3)", "Chỉ (1) và (3)", "Cả (1), (2), (3), (4)"],
      answerTex: "A",
      explanationTex:
        "Viết $y = x + 1 + \\dfrac{2}{x - 1}$ ($x \\ne 1$) suy ra (1), (3), (4) đúng; (2) sai do gián đoạn tại $x = 1$.",
      solutionVideo: null,
    },
  ],
  sat: [
    {
      questionId: -401,
      questionType: "multiple_choice",
      level: 3,
      contentTier: "advanced",
      promptTex:
        "[Digital SAT Math] In $2x^2 - kx + 18 = 0$, $k$ is a positive constant. If the equation has exactly one real solution, what is the value of $k$?",
      sharedStemTex: "",
      options: ["$12$", "$6$", "$18$", "$36$"],
      answerTex: "A",
      explanationTex:
        "$\\Delta = (-k)^2 - 4(2)(18) = 0 \\Leftrightarrow k^2 = 144$, với $k > 0 \\Rightarrow k = 12$.",
      solutionVideo: null,
    },
  ],
  sgk: [
    {
      questionId: -501,
      questionType: "multiple_choice",
      level: 1,
      contentTier: "basic",
      promptTex:
        "[Phòng học 4 bước SGK] Mệnh đề phủ định của $P: \\text{\"}\\forall x \\in \\mathbb{R},\\; x^2 + 1 > 0\\text{\"}$ là:",
      sharedStemTex: "",
      options: [
        "$\\exists x \\in \\mathbb{R},\\; x^2 + 1 \\le 0$",
        "$\\forall x \\in \\mathbb{R},\\; x^2 + 1 \\le 0$",
        "$\\exists x \\in \\mathbb{R},\\; x^2 + 1 < 0$",
        "$\\exists x \\in \\mathbb{R},\\; x^2 + 1 \\ne 0$",
      ],
      answerTex: "A",
      explanationTex: "Đổi $\\forall$ thành $\\exists$ và đổi $>$ thành $\\le$.",
      solutionVideo: null,
    },
  ],
};

// ===== Drawer Học Thử & Làm Thử Tức Thì Cá Nhân Hóa Theo Đúng Kỳ Thi / Khối Lớp =====
export function InstantPreviewDrawer({
  courseId,
  previewTarget,
  titleOverride,
  isReviewMode = false,
  onClose,
  onUnlockNow,
}: {
  courseId: number;
  previewTarget?: TripwireTargetKey;
  titleOverride?: string;
  isReviewMode?: boolean;
  onClose: () => void;
  onUnlockNow: (courseId: number, title: string, priceVnd: number) => void;
}) {
  const preview = useQuery({
    queryKey: ["showroom-preview", courseId, previewTarget ?? ""],
    queryFn: () =>
      (
        api as unknown as {
          getShowroomPreview: (args: {
            courseId: number;
            previewTarget?: string;
          }) => Promise<unknown>;
        }
      ).getShowroomPreview({ courseId, previewTarget }),
  });
  const [picked, setPicked] = useState<Record<number, string>>({});
  const [graded, setGraded] = useState(false);
  const modalBodyRef = useRef<HTMLDivElement | null>(null);
  useEscapeDismiss(true, onClose);

  const data = preview.data as
    | {
        courseId: number;
        title: string;
        productKind: string;
        sampleLessonVideoUrl: string | null;
        totalQuestionsInFullPack: number;
        previewQuestions: Array<{
          questionId: number;
          questionType: string;
          level: number;
          contentTier: string;
          promptTex: string;
          sharedStemTex: string;
          options: string[];
          answerTex: string;
          explanationTex: string;
          solutionVideo: {
            videoId: number;
            title: string;
            streamUrl: string;
            inheritedFromOriginal: boolean;
          } | null;
        }>;
      }
    | undefined;

  const fallbackBank = CLIENT_FALLBACK_BY_TARGET[toStorefrontTabKey(previewTarget ?? "tn")] ?? CLIENT_FALLBACK_BY_TARGET.tn;
  const shownQuestions =
    data && data.previewQuestions.length > 0
      ? data.previewQuestions
      : data && !data.sampleLessonVideoUrl
        ? fallbackBank
        : [];

  const displayTitle = titleOverride || data?.title || "Đang tải nội dung thử…";

  return (
    <div className="showroom-overlay" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="showroom-modal" onClick={(e) => e.stopPropagation()}>
        <div className="showroom-modal-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <div>
            <small style={{ fontWeight: 800, color: "#2563eb", letterSpacing: "0.05em" }}>
              HỌC &amp; LÀM THỬ TRỰC TIẾP KHÔNG CẦN ĐĂNG NHẬP
            </small>
            <h2 style={{ margin: "2px 0 0", fontSize: 18.5, fontWeight: 900, lineHeight: 1.3 }}>
              {displayTitle}
            </h2>
          </div>
          <button type="button" className="secondary" onClick={onClose}>
            Đóng
          </button>
        </div>

        <div className="showroom-modal-body" ref={modalBodyRef}>
        {preview.isPending ? <p>Đang tải câu hỏi và video mẫu đúng mục tiêu em chọn…</p> : null}
        {preview.error ? <p className="error">{formatActionError(preview.error)}</p> : null}

        {data?.sampleLessonVideoUrl ? (
          <div style={{ background: "rgba(15,23,42,0.04)", padding: 12, borderRadius: 16 }}>
            <strong style={{ display: "block", marginBottom: 8 }}>Video bài giảng SGK 16:9 mẫu:</strong>
            <video
              src={data.sampleLessonVideoUrl.replace(/^https?:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{20,60}).*$/, "/api/media/drive-mp4/$1")}
              controls
              controlsList="nodownload"
              playsInline
              style={{ width: "100%", borderRadius: 12, maxHeight: 320, background: "#000" }}
            />
          </div>
        ) : null}

        {data && shownQuestions.length > 0 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div
              style={{
                padding: "11px 14px",
                borderRadius: 14,
                background: "rgba(37,99,235,0.08)",
                border: "1px solid rgba(37,99,235,0.2)",
                fontSize: 13,
              }}
            >
              <b>Trải nghiệm đúng mục tiêu của em:</b> Chọn nhanh đáp án rồi bấm{" "}
              <b>Chấm thử &amp; Mở lời giải / Video</b> ở góc dưới — câu cơ bản chỉ hiện lời giải chữ gọn sạch;
              nhóm câu chốt điểm bật ngay lời giải phân tích sâu &amp; video thầy chữa!
            </div>

            {shownQuestions.map((q, idx) => {
              const letters = ["A", "B", "C", "D"];
              const chosen = picked[q.questionId] ?? "";
              return (
                <div
                  key={q.questionId}
                  style={{
                    border: "1px solid rgba(148,163,184,0.3)",
                    borderRadius: 16,
                    padding: 15,
                    display: "flex",
                    flexDirection: "column",
                    gap: 9,
                  }}
                >
                  <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8 }}>
                    <strong>Câu trải nghiệm 0{idx + 1}</strong>
                    <span className={`sr-badge ${q.solutionVideo ? "sr-badge-blue" : "sr-badge-emerald"}`}>
                      {q.solutionVideo
                        ? "Câu chốt điểm · Có video thầy chữa"
                        : q.contentTier === "advanced"
                          ? "Câu phân loại / Vận dụng"
                          : "Câu cơ bản · Đọc lời giải 5 giây"}
                    </span>
                  </div>

                  {q.sharedStemTex ? (
                    <div style={{ fontSize: 13, opacity: 0.85, background: "rgba(148,163,184,0.1)", padding: 10, borderRadius: 10 }}>
                      <MathText text={q.sharedStemTex} />
                    </div>
                  ) : null}

                  <div>
                    <MathText text={q.promptTex} />
                  </div>

                  {q.options.length > 0 ? (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>
                      {q.options.slice(0, 4).map((opt, oIdx) => {
                        const letter = letters[oIdx] ?? String(oIdx + 1);
                        const isChosen = chosen === letter;
                        const isRight = graded && q.answerTex.trim().toUpperCase().startsWith(letter);
                        const isWrongPick = graded && isChosen && !isRight;
                        return (
                          <button
                            key={letter}
                            type="button"
                            onClick={() => !graded && setPicked((p) => ({ ...p, [q.questionId]: letter }))}
                            style={{
                              textAlign: "left",
                              padding: "10px 12px",
                              borderRadius: 12,
                              cursor: graded ? "default" : "pointer",
                              border: isRight
                                ? "2px solid #16a34a"
                                : isWrongPick
                                  ? "2px solid #dc2626"
                                  : isChosen
                                    ? "2px solid #2563eb"
                                    : "1px solid rgba(148,163,184,0.35)",
                              background: isRight
                                ? "rgba(22,163,74,0.1)"
                                : isWrongPick
                                  ? "rgba(220,38,38,0.08)"
                                  : isChosen
                                    ? "rgba(37,99,235,0.12)"
                                    : "transparent",
                            }}
                          >
                            <b>{letter}.</b> <MathText text={stripDuplicateOptionLabel(opt, letter)} />
                          </button>
                        );
                      })}
                    </div>
                  ) : null}

                  {graded ? (
                    <div style={{ marginTop: 6, paddingTop: 10, borderTop: "1px dashed rgba(148,163,184,0.35)", fontSize: 13.5 }}>
                      <div>
                        <strong style={{ color: "#15803d" }}>Đáp án đúng: {q.answerTex}</strong>
                      </div>
                      {q.explanationTex ? (
                        <div style={{ marginTop: 4 }}>
                          <MathText text={q.explanationTex} />
                        </div>
                      ) : null}
                      {q.solutionVideo ? (
                        <div style={{ marginTop: 10, background: "#0f172a", color: "#f8fafc", padding: 12, borderRadius: 14 }}>
                          <div style={{ fontSize: 12.5, fontWeight: 800, marginBottom: 6, color: "#fde047" }}>
                            ▶ Video thầy chữa chi tiết: {q.solutionVideo.title}
                          </div>
                          <video
                            src={q.solutionVideo.streamUrl.replace(/^https?:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{20,60}).*$/, "/api/media/drive-mp4/$1")}
                            controls
                            controlsList="nodownload"
                            playsInline
                            style={{ width: "100%", borderRadius: 10, maxHeight: 280 }}
                          />
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}

        </div>
        <div
          className="showroom-modal-foot"
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
            paddingTop: 12,
            borderTop: "1px solid rgba(148,163,184,0.22)",
          }}
        >
          {!graded && shownQuestions.length > 0 ? (
            <button
              type="button"
              className="sr-btn-emerald"
              onClick={() => {
                setGraded(true);
                window.requestAnimationFrame(() => {
                  if (modalBodyRef.current) modalBodyRef.current.scrollTop = 0;
                });
              }}
            >
              Chấm thử &amp; Mở lời giải / Video
            </button>
          ) : (
            <span style={{ fontSize: 12.5, opacity: 0.78 }}>
              Đã mở lời giải mẫu · Mở trọn gói để luyện toàn bộ đề &amp; video trên hệ thống.
            </span>
          )}
          {data ? (
            <button
              type="button"
              className="sr-btn-primary"
              onClick={() => onUnlockNow(data.courseId, displayTitle, 199_000)}
            >
              {isReviewMode ? "Xem hướng dẫn học thử miễn phí" : "Mở trọn gói này · Quét VietQR"}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

// ===== Modal Thanh Toán VietQR 1 Bước =====
export function ShowroomQuickCheckoutModal({
  target,
  accessCode,
  sessionToken,
  onClose,
  onEmailEntered,
  onUnlocked,
}: {
  target: CheckoutTarget;
  accessCode?: string;
  sessionToken?: string;
  onClose: () => void;
  onEmailEntered?: (email: string) => void;
  onUnlocked: (claimedSessionToken: string | null, courseId: number) => void;
}) {
  const queryClient = useQueryClient();
  const compliance = usePublicComplianceConfig();
  const loggedIn = Boolean(accessCode || sessionToken);
  const [isDuo, setIsDuo] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState(() => readCachedBuyerEmail());
  const [grade, setGrade] = useState(target.gradeHint || "12");
  const [partnerName, setPartnerName] = useState("");
  const [partnerEmail, setPartnerEmail] = useState("");
  const [promoDraft, setPromoDraft] = useState("");
  const [appliedPromo, setAppliedPromo] = useState("");
  const [consent, setConsent] = useState(false);
  const [reviewNoticed, setReviewNoticed] = useState(false);
  const [showModalCodeInput, setShowModalCodeInput] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<{
    orderId: number;
    orderCode: string;
    amountVnd: number;
    claimToken: string;
    qrPayload: string | null;
    bank: { bankName: string; accountNumber: string; accountHolder: string; configured: boolean };
  } | null>(null);

  const quoteQuery = useQuery({
    queryKey: [
      "showroom-quote",
      target.targetKind,
      target.targetId,
      target.tier,
      target.orderPurpose,
      isDuo,
      email.trim().toLowerCase(),
      appliedPromo,
      accessCode ?? "",
      sessionToken ?? "",
    ],
    queryFn: () =>
      api.previewShowroomOrder({
        targetKind: target.targetKind,
        targetId: target.targetId,
        tier: target.tier,
        orderPurpose: target.orderPurpose,
        isDuo,
        buyerEmail: email.trim() || undefined,
        promoCode: appliedPromo || undefined,
        accessCode,
        sessionToken,
      }),
  });

  const createMut = useMutation({
    mutationFn: () =>
      (
        api as unknown as {
          placeShowroomOrder: (args: Record<string, unknown>) => Promise<{
            orderId: number;
            orderCode: string;
            amountVnd: number;
            claimToken: string;
            qrPayload: string | null;
            bank: { bankName: string; accountNumber: string; accountHolder: string; configured: boolean };
          }>;
        }
      ).placeShowroomOrder({
        targetKind: target.targetKind,
        targetId: target.targetId,
        tier: target.tier,
        orderPurpose: target.orderPurpose,
        isDuo,
        learnerName: name.trim() || undefined,
        learnerEmail: email.trim() || undefined,
        buyerGrade: grade,
        partnerName: isDuo ? partnerName.trim() : undefined,
        partnerEmail: isDuo ? partnerEmail.trim() : undefined,
        promoCode: appliedPromo || undefined,
        tripwireTarget: target.tripwireTarget,
        accessCode,
        sessionToken,
      }),
    onSuccess: (res) => {
      if (email.trim()) onEmailEntered?.(email.trim());
      setCreatedOrder(res);
    },
    onError: (err) => toast.fromError(err, "Chưa tạo được mã QR thanh toán"),
  });

  useEffect(() => {
    if (!createdOrder) return;
    let alive = true;
    const timer = setInterval(async () => {
      try {
        const res = await api.pollShowroomOrderStatus({
          orderCode: createdOrder.orderCode,
          claimToken: createdOrder.claimToken,
          deviceHint: navigator.userAgent.slice(0, 100),
        });
        if (!alive || res.status !== "paid") return;
        clearInterval(timer);
        await queryClient.invalidateQueries({ queryKey: ["showroom-catalog"] });
        await queryClient.invalidateQueries({ queryKey: ["my-enrollments"] });
        await queryClient.invalidateQueries({ queryKey: ["course-commercial-detail"] });
        if (res.claim?.claimed && res.claim.sessionToken) {
          toast.success(
            "Đã mở khóa tự động thành công!",
            "Chào mừng em vào thẳng phòng luyện đề & bài giảng.",
          );
          onUnlocked(res.claim.sessionToken, res.courseId);
        } else {
          toast.success(
            "Thanh toán thành công!",
            loggedIn
              ? "Gói học đã được kích hoạt vào tài khoản của em."
              : `Gói học đã mở cho ${res.claim?.learnerEmail ?? email} — em đăng nhập bằng email để vào học ngay nhé.`,
          );
          onUnlocked(null, res.courseId);
        }
      } catch {}
    }, 3000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [createdOrder, email, loggedIn, onUnlocked, queryClient]);

  const quote = quoteQuery.data as
    | {
        title: string;
        commerceMode: string;
        basePriceVnd: number;
        tripwireCreditDiscountVnd: number;
        priorPaidDeductionVnd: number;
        promoDiscountVnd: number;
        promoMessage: string | null;
        finalAmountVnd: number;
      }
    | undefined;

  const isReviewMode = (compliance.data?.commerceMode ?? "review") !== "live";

  // V3.2: cổng cuối trong chính modal — mọi lối vào (kể cả nút nâng cấp trong khóa)
  // đều không hiện form VietQR khi commerce đang review/hidden.
  if (isReviewMode) {
    return (
      <div className="showroom-overlay" role="dialog" aria-modal="true" onClick={onClose}>
        <div className="showroom-modal" style={{ width: "min(540px, 100%)" }} onClick={(e) => e.stopPropagation()}>
          <div className="showroom-modal-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 900 }}>Tạm khóa thu phí trực tuyến</h2>
            <button type="button" className="secondary" onClick={onClose}>Đóng</button>
          </div>
          <div className="showroom-modal-body">
            <div className="sr-review-banner" role="status">
              <strong>🟡 Trạng thái chờ xác nhận Thông báo TMĐT (Bộ Công Thương):</strong>{" "}
              {compliance.data?.reviewBlockMessage || REVIEW_BLOCK_FALLBACK_MESSAGE}
            </div>
            {target.targetKind === "course" ? (
              <StudentQuickActivationCodeBox
                compact
                accessCode={accessCode}
                sessionToken={sessionToken}
                defaultEmail={email}
                expectedCourseId={target.targetId}
                onUnlocked={(claimedToken, unlockedCourseId) => onUnlocked(claimedToken, unlockedCourseId)}
              />
            ) : null}
          </div>
          <div className="showroom-modal-foot">
            <button type="button" className="sr-btn-primary" style={{ width: "100%", padding: "12px 16px" }} onClick={onClose}>
              Đã hiểu
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="showroom-overlay" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="showroom-modal" style={{ width: "min(540px, 100%)" }} onClick={(e) => e.stopPropagation()}>
        <div className="showroom-modal-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <div>
            <small style={{ fontWeight: 800, color: "#2563eb", letterSpacing: "0.05em" }}>
              {target.orderPurpose === "tier_upgrade"
                ? "CHUYỂN GÓI NÂNG CAO (+SÁCH BÀI TẬP) · GIỮ 100% TIẾN ĐỘ"
                : "THANH TOÁN VIETQR 1 BƯỚC · MỞ KHÓA TỰ ĐỘNG SAU 3 GIÂY"}
            </small>
            <h2 style={{ margin: "2px 0 0", fontSize: 18, fontWeight: 900, lineHeight: 1.3 }}>
              {typeof target.title === "string" && (target.title.includes("$") || target.title.includes("\\")) ? <MathText>{target.title}</MathText> : target.title}
            </h2>
          </div>
          <button type="button" className="secondary" onClick={onClose}>
            Đóng
          </button>
        </div>

        <div className="showroom-modal-body">
        {!createdOrder ? (
          <>
            {target.targetKind === "course" ? (
              <div>
                <button
                  type="button"
                  className="secondary"
                  style={{ width: "100%", fontSize: 12.5, fontWeight: 800, color: "#1d4ed8" }}
                  onClick={() => setShowModalCodeInput((v) => !v)}
                >
                  {showModalCodeInput
                    ? "▲ Ẩn ô nhập mã kích hoạt (quay lại thanh toán VietQR)"
                    : "🔑 Đã có mã kích hoạt? Bấm nhập mã mở ngay"}
                </button>
                {showModalCodeInput ? (
                  <div style={{ marginTop: 8 }}>
                    <StudentQuickActivationCodeBox
                      compact
                      accessCode={accessCode}
                      sessionToken={sessionToken}
                      defaultEmail={email}
                      expectedCourseId={target.targetId}
                      onUnlocked={(claimedToken, unlockedCourseId) => {
                        onUnlocked(claimedToken, unlockedCourseId);
                      }}
                    />
                  </div>
                ) : null}
              </div>
            ) : null}
            {false && target.duoAvailable && target.duoPriceVnd > 0 ? (
              <div className="sr-switch-track">
                <button
                  type="button"
                  className={`sr-switch-btn${!isDuo ? " is-active-basic" : ""}`}
                  onClick={() => setIsDuo(false)}
                >
                  Mua 1 mình · {fmtVndPlain(target.basePriceVnd)}
                </button>
                <button
                  type="button"
                  className={`sr-switch-btn${isDuo ? " is-active-adv" : ""}`}
                  style={isDuo ? { background: "#059669" } : undefined}
                  onClick={() => setIsDuo(true)}
                >
                  Mua chung · {fmtVndPlain(Math.round(target.duoPriceVnd / 2))}/bạn
                </button>
              </div>
            ) : null}

            {!loggedIn ? (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
                  <b>Họ và tên học sinh *</b>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Nguyễn Minh Khôi"
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
                  <b>Email mở khóa tự động *</b>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      saveCachedBuyerEmail(e.target.value);
                    }}
                    placeholder="hocsinh@gmail.com"
                  />
                </label>
              </div>
            ) : null}

            {isDuo ? (
              <div
                style={{
                  background: "rgba(16,185,129,0.09)",
                  border: "1px solid rgba(16,185,129,0.28)",
                  padding: 12,
                  borderRadius: 16,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <strong style={{ fontSize: 12.5, color: "#047857" }}>
                  Tài khoản độc lập thứ 2 cho bạn cùng lớp (mỗi bạn một bảng điểm &amp; cây tiến độ riêng):
                </strong>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 8 }}>
                  <input
                    value={partnerName}
                    onChange={(e) => setPartnerName(e.target.value)}
                    placeholder="Họ tên bạn cùng lớp *"
                  />
                  <input
                    type="email"
                    value={partnerEmail}
                    onChange={(e) => setPartnerEmail(e.target.value)}
                    placeholder="Email bạn cùng lớp *"
                  />
                </div>
              </div>
            ) : null}

            <div style={{ display: "flex", gap: 8 }}>
              <input
                value={promoDraft}
                onChange={(e) => setPromoDraft(e.target.value.toUpperCase())}
                placeholder="Mã ưu đãi / Mã GV đại sứ (nếu có)"
                style={{ flex: 1 }}
              />
              <button
                type="button"
                className="secondary"
                onClick={() => setAppliedPromo(promoDraft.trim().toUpperCase())}
              >
                Áp dụng
              </button>
            </div>
            {quote?.promoMessage ? (
              <small style={{ color: quote.promoDiscountVnd > 0 ? "#15803d" : "#b45309", fontWeight: 700 }}>
                {quote.promoMessage}
              </small>
            ) : null}

            {quote ? (
              <div
                style={{
                  background: "rgba(148,163,184,0.1)",
                  padding: 14,
                  borderRadius: 16,
                  fontSize: 13.5,
                  display: "flex",
                  flexDirection: "column",
                  gap: 5,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Giá gói{isDuo ? " (mua chung 2 tài khoản)" : ""}:</span>
                  <b>{fmtVndPlain(quote.basePriceVnd)}</b>
                </div>
                {quote.priorPaidDeductionVnd > 0 ? (
                  <div style={{ display: "flex", justifyContent: "space-between", color: "#047857", fontWeight: 700 }}>
                    <span>Trừ khóa lẻ đã mua trong 30 ngày:</span>
                    <span>-{fmtVndPlain(quote.priorPaidDeductionVnd)}</span>
                  </div>
                ) : null}
                {quote.tripwireCreditDiscountVnd > 0 ? (
                  <div style={{ display: "flex", justifyContent: "space-between", color: "#d97706", fontWeight: 700 }}>
                    <span>Khấu trừ 100% Ví vé thử 7 ngày:</span>
                    <span>-{fmtVndPlain(quote.tripwireCreditDiscountVnd)}</span>
                  </div>
                ) : null}
                {quote.promoDiscountVnd > 0 ? (
                  <div style={{ display: "flex", justifyContent: "space-between", color: "#047857", fontWeight: 700 }}>
                    <span>Mã giảm giá ({appliedPromo}):</span>
                    <span>-{fmtVndPlain(quote.promoDiscountVnd)}</span>
                  </div>
                ) : null}
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 16.5,
                    fontWeight: 900,
                    paddingTop: 8,
                    marginTop: 3,
                    borderTop: "1px solid rgba(148,163,184,0.28)",
                  }}
                >
                  <span>Số tiền quét VietQR:</span>
                  <span style={{ color: "#2563eb" }}>{fmtVndPlain(quote.finalAmountVnd)}</span>
                </div>
              </div>
            ) : null}

            <PersonalDataConsentCheckbox checked={consent} onChange={setConsent} />

            {reviewNoticed ? (
              <div className="compliance-review-alert" role="status">
                {compliance.data?.reviewBlockMessage || REVIEW_BLOCK_FALLBACK_MESSAGE}
              </div>
            ) : null}

            <button
              type="button"
              className="sr-btn-primary"
              style={{ width: "100%", padding: "13px 16px", fontSize: 14 }}
              disabled={
                !consent ||
                createMut.isPending ||
                (!loggedIn && (!name.trim() || !email.trim())) ||
                (isDuo && (!partnerName.trim() || !partnerEmail.trim()))
              }
              onClick={() => {
                if (isReviewMode) {
                  setReviewNoticed(true);
                  return;
                }
                if (!grade) setGrade("12");
                createMut.mutate();
              }}
            >
              {createMut.isPending
                ? "Đang tạo mã VietQR…"
                : `Hiện mã VietQR thanh toán${quote ? ` (${fmtVndPlain(quote.finalAmountVnd)})` : ""}`}
            </button>
          </>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, textAlign: "center" }}>
            {createdOrder.qrPayload ? (
              <QrCodeImage
                payload={createdOrder.qrPayload}
                alt={`Mã VietQR đơn ${createdOrder.orderCode}`}
              />
            ) : (
              <p className="gate-note">
                Đang chờ cấu hình tài khoản ngân hàng nhận tiền trong Trung tâm thương mại Admin.
              </p>
            )}
            <div style={{ width: "100%", background: "rgba(148,163,184,0.1)", padding: 14, borderRadius: 16, fontSize: 13.5, textAlign: "left" }}>
              <div>Ngân hàng: <b>{createdOrder.bank.bankName}</b></div>
              <div>Số tài khoản: <b>{createdOrder.bank.accountNumber}</b> ({createdOrder.bank.accountHolder})</div>
              <div>Số tiền chính xác: <b style={{ color: "#2563eb" }}>{fmtVndPlain(createdOrder.amountVnd)}</b></div>
              <div>Nội dung chuyển khoản bắt buộc: <code style={{ fontWeight: 900, fontSize: 15 }}>{createdOrder.orderCode}</code></div>
            </div>
            <small style={{ opacity: 0.78 }}>
              Màn hình này tự kiểm tra mỗi 3 giây — ngay khi quét xong, hệ thống tự động mở thẳng vào phòng đề mà không cần tải lại trang!
            </small>
          </div>
        )}
        </div>
      </div>
    </div>
  );
}

// ===== Không gian học bên trong các gói đề, Vé 7 ngày 39k (Phương án A) và khóa học cả năm =====
const TRIPWIRE_SWITCH_OPTIONS: Array<{ key: TripwireTargetKey; label: string }> = [
  { key: "tn", label: "TN THPT" },
  { key: "vact", label: "V-ACT" },
  { key: "hsca", label: "H-SCA" },
  { key: "sat", label: "Digital SAT" },
  { key: "toan_12", label: "Toán 12" },
  { key: "toan_11", label: "Toán 11" },
  { key: "toan_10", label: "Toán 10" },
];

export function CourseCommercialWorkspacePanel({
  courseId,
  activeLessonId,
  accessCode,
  sessionToken,
  onGoReview,
  onBackToLessons,
  renderSgkClassroom,
}: {
  courseId: number;
  activeLessonId?: number | null;
  accessCode?: string;
  sessionToken?: string;
  onGoReview?: () => void;
  onBackToLessons?: () => void;
  renderSgkClassroom?: (linkedSgkCourseId: number) => ReactNode;
}) {
  const native = isNativeApp();
  const [sbtTab, setSbtTab] = useState<"sgk" | "sbt">("sgk");
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<number, boolean>>({});
  const [gatedNoticeSlotV51, setGatedNoticeSlotV51] = useState<number | null>(null);
  const queryClient = useQueryClient();

  const wsQuery = useQuery({
    queryKey: ["course-commercial-detail", courseId, accessCode ?? "", sessionToken ?? ""],
    queryFn: () => api.getCourseCommercialDetail({ courseId, accessCode, sessionToken }),
  });

  const switchTripwireTarget = useMutation({
    mutationFn: (target: TripwireTargetKey) =>
      api.setStudentTripwireTarget({ target, accessCode, sessionToken }),
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ["course-commercial-detail", courseId] });
      window.dispatchEvent(new CustomEvent("ht-tripwire-target-changed", { detail: { target: res.target } }));
      const chosen = TRIPWIRE_SWITCH_OPTIONS.find((o) => o.key === res.target)?.label ?? res.target;
      toast.success("Đã đồng bộ mục tiêu Vé 7 ngày", `Cả Phòng Lý thuyết 4 bước và Phòng đề đã chuyển sang ${chosen}.`);
    },
    onError: (err) => toast.fromError(err, "Chưa đổi được mục tiêu Vé 7 ngày"),
  });

  const data = wsQuery.data as
    | {
        courseId: number;
        title: string;
        productKind: "tripwire_pack" | "exam_pack" | "course_2tier";
        targetSegment?: string;
        enrolled: boolean;
        enrolledTier: CourseTier | null;
        tripwirePass?: {
          active: boolean;
          target: TripwireTargetKey;
          targetShortLabel: string;
          targetLabel: string;
          expiresAt: number;
          remainingHours: number;
          remainingDays: number;
          walletBalanceVnd: number;
          walletRedeemed: boolean;
          linkedCourseId: number | null;
          linkedCourseTitle: string;
          linkedProductKind: "tripwire_pack" | "exam_pack" | "course_2tier" | null;
          linkedTargetSegment: string;
          studentGrade: "10" | "11" | "12";
        } | null;
        upgradeOffer: {
          upgradePriceVnd: number;
          isWithinEarlyWindow: boolean;
          earlyDaysRemaining: number | null;
        } | null;
        examSlots: Array<{
          slotNumber: number;
          original: { title: string; shareToken: string | null; durationMinutes: number } | null;
          twin: { title: string; shareToken: string | null; durationMinutes: number } | null;
        }>;
        tripwireTrialExamCap?: {
          isCapped: boolean;
          visibleSlots: number;
          totalFullCourseSlots: number;
        } | null;
        topicMasteryGateV51?: {
          targetCourseId: number;
          totalTopics: number;
          completedTopics: number;
          completionPct: number;
          requiredPct: number;
          requiredTopics: number;
          fullSetUnlocked: boolean;
        } | null;
        lessonItemsByLesson: Record<
          number,
          {
            basicQuestions: Array<{
              questionId: number;
              promptTex: string;
              options: string[];
              answerTex: string;
              explanationTex: string;
            }>;
            advancedPreviewAndUnlocked: Array<{
              questionId: number;
              promptTex: string;
              options: string[];
              answerTex: string;
              explanationTex: string;
              isFreeSample: boolean;
            }>;
            lockedAdvancedCount: number;
          }
        >;
      }
    | undefined;

  if (!data || !data.enrolled) return null;

  const tripwirePass = data.productKind === "tripwire_pack" ? data.tripwirePass ?? null : null;
  const formatPassValidity = (pass: NonNullable<typeof tripwirePass>) => {
    if (!pass.active || pass.remainingHours <= 0) return "Đã hết hạn 7 ngày";
    const days = Math.floor(pass.remainingHours / 24);
    const hrs = pass.remainingHours % 24;
    const dateStr = pass.expiresAt
      ? new Date(pass.expiresAt).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" })
      : "";
    const remText = days > 0 ? `Còn ${days} ngày${hrs > 0 ? ` ${hrs} giờ` : ""}` : `Còn ${hrs} giờ`;
    return dateStr ? `${remText} (đến ${dateStr})` : remText;
  };

  const tripwireStatusBar = tripwirePass ? (
    <section className="tw-pass-status-bar" aria-label="Trạng thái Vé Học & Thi Thử 7 Ngày">
      <div className="tw-pass-meta-row">
        <div className="tw-pass-badges">
          <span className="tw-pass-pill is-target">🎯 Mục tiêu: {tripwirePass.targetShortLabel}</span>
          <span className="tw-pass-pill is-time">⏳ Vé 7 ngày: {formatPassValidity(tripwirePass)}</span>
          <span className="tw-pass-pill is-wallet">
            {tripwirePass.walletBalanceVnd > 0
              ? `💰 Ví nâng cấp: ${fmtVndPlain(tripwirePass.walletBalanceVnd)} sẵn sàng khấu trừ`
              : tripwirePass.walletRedeemed
              ? "✓ Đã khấu trừ Ví 39.000đ"
              : "💰 Ví nâng cấp: 0đ"}
          </span>
        </div>
        <button
          type="button"
          className="secondary tw-pass-review-btn"
          onClick={() => {
            if (onGoReview) onGoReview();
            else window.location.assign("/hoc/on-tap");
          }}
        >
          📘 Bộ đề &amp; Ôn tập
        </button>
      </div>
      <div className="tw-pass-target-row" role="group" aria-label="Đổi mục tiêu kỳ thi Vé 7 ngày">
        <span className="tw-pass-target-label">Đổi mục tiêu nếu chọn nhầm:</span>
        <div className="tw-pass-target-chips">
          {TRIPWIRE_SWITCH_OPTIONS.map((opt) => {
            const active = tripwirePass.target === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                className={`tw-pass-target-chip${active ? " is-active" : ""}`}
                aria-pressed={active}
                disabled={switchTripwireTarget.isPending}
                onClick={() => {
                  if (!active) switchTripwireTarget.mutate(opt.key);
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  ) : null;

  const topicGate = data.topicMasteryGateV51 ?? null;
  const trialCap = data.tripwireTrialExamCap ?? null;

  const compactExamUnlockHeaderV51 = (
    <div
      style={{
        padding: "8px 12px",
        borderRadius: 12,
        background: topicGate?.fullSetUnlocked ? "#f0fdf4" : "#fffbeb",
        border: `1px solid ${topicGate?.fullSetUnlocked ? "#86efac" : "#fcd34d"}`,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
        fontSize: 12.5,
      }}
    >
      <div>
        <strong style={{ color: topicGate?.fullSetUnlocked ? "#065f46" : "#92400e" }}>
          {topicGate?.fullSetUnlocked
            ? `🏆 Đã đạt mốc ≥ 50% chủ đề (${topicGate.completedTopics}/${topicGate.totalTopics} chủ đề · ${topicGate.completionPct}%) — Đã mở trọn bộ đề luyện thi!`
            : `🏆 Lộ trình Mở Đề: Đề #01 mở sẵn đo mốc · Đạt ≥ 50% chủ đề (${topicGate?.completedTopics ?? 0}/${topicGate?.requiredTopics ?? 1} chủ đề cần đạt) để mở toàn bộ đề tổng hợp.`}
        </strong>
        {trialCap?.isCapped ? (
          <div style={{ fontSize: 11.5, color: "#1e40af", fontWeight: 700, marginTop: 2 }}>
            🎫 Vé trải nghiệm 7 ngày (39k) hiển thị {trialCap.visibleSlots} cặp đề trải nghiệm đầu tiên ({trialCap.visibleSlots * 2} đề gốc &amp; đổi số 1–1). Khi nâng cấp khóa chính (trọn bộ {trialCap.totalFullCourseSlots} cặp đề), Ví 39.000đ được khấu trừ 100%.
          </div>
        ) : null}
      </div>
      {onBackToLessons ? (
        <button
          type="button"
          className="secondary"
          style={{ fontSize: 12, fontWeight: 800, padding: "5px 11px" }}
          onClick={onBackToLessons}
        >
          ← Học Lý thuyết 4 bước
        </button>
      ) : null}
    </div>
  );

  const renderExamActionBtnV51 = (
    shareToken: string | null | undefined,
    slotNumber: number,
    label: string,
    btnClass: "primary" | "secondary",
  ) => {
    if (!shareToken) return null;
    const isLockedBy50Pct = Boolean(topicGate && !topicGate.fullSetUnlocked && slotNumber >= 2);
    if (isLockedBy50Pct) {
      return (
        <button
          type="button"
          className="secondary"
          style={{ opacity: 0.88 }}
          onClick={() => setGatedNoticeSlotV51((prev) => (prev === slotNumber ? null : slotNumber))}
        >
          🔒 {label} (cần ≥50% CĐ)
        </button>
      );
    }
    const directExamHref = `/thi/${encodeURIComponent(shareToken)}`;
    return (
      <a
        className={btnClass}
        href={directExamHref}
        onClick={() => {
          try {
            window.sessionStorage.setItem(
              "hghd_exam_return_url",
              window.location.pathname + window.location.search,
            );
          } catch {}
        }}
      >
        {label}
      </a>
    );
  };

  const renderInline50PctNoticeV51 = (slotNumber: number) => {
    if (gatedNoticeSlotV51 !== slotNumber || !topicGate || topicGate.fullSetUnlocked) return null;
    const rem = Math.max(1, topicGate.requiredTopics - topicGate.completedTopics);
    return (
      <div
        style={{
          gridColumn: "1 / -1",
          width: "100%",
          marginTop: 6,
          padding: "9px 12px",
          borderRadius: 11,
          background: "#fffbeb",
          border: "1px solid #f59e0b",
          color: "#92400e",
          fontSize: 12.5,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <span>
          🔒 <b>Chưa mở Đề #{String(slotNumber).padStart(2, "0")}:</b> Em hiện hoàn thành{" "}
          <b>{topicGate.completedTopics}/{topicGate.totalTopics} chủ đề ({topicGate.completionPct}%)</b>. Hãy tích xanh thêm{" "}
          <b>{rem} chủ đề</b> nữa (đạt mốc ≥ 50%) để làm đề tổng hợp hiệu quả mà không bị hổng kiến thức nhé! (Đề #01 vẫn mở sẵn ở trên nếu em muốn thi thử đo mốc ngay).
        </span>
        {onBackToLessons ? (
          <button type="button" className="primary" style={{ fontSize: 12 }} onClick={onBackToLessons}>
            ▶ Về học Lý thuyết ngay
          </button>
        ) : null}
      </div>
    );
  };

  if (
    tripwirePass &&
    (tripwirePass.target === "sgk" ||
      tripwirePass.target === "toan_10" ||
      tripwirePass.target === "toan_11" ||
      tripwirePass.target === "toan_12") &&
    data.examSlots.length === 0
  ) {
    return (
      <div className="tw-pass-room" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {tripwireStatusBar}
        {tripwirePass.linkedCourseId && renderSgkClassroom ? (
          renderSgkClassroom(tripwirePass.linkedCourseId)
        ) : (
          <p className="gate-note">
            Phòng học 4 bước {tripwirePass.targetLabel} đang được nạp cho tài khoản Vé 7 ngày của em.
          </p>
        )}
      </div>
    );
  }

  if (data.productKind === "exam_pack" || data.productKind === "tripwire_pack") {
    const isVact20 = data.targetSegment === "vact_20";

    if (isVact20) {
      return (
        <section style={{ margin: "12px 0 18px", display: "flex", flexDirection: "column", gap: 12 }}>
          {tripwireStatusBar}
          {compactExamUnlockHeaderV51}
          <div
            style={{
              background: "rgba(16,185,129,0.09)",
              borderRadius: 18,
              padding: "16px 20px",
              border: "1px solid rgba(16,185,129,0.26)",
            }}
          >
            <h3 style={{ margin: "0 0 4px", fontWeight: 900 }}>
              Phòng luyện {data.examSlots.length || 20} Đề Đánh Giá Năng Lực ĐHQG TP.HCM (kèm video giải chi tiết)
            </h3>
            <p style={{ margin: 0, fontSize: 13.5, opacity: 0.86 }}>
              Lộ trình khuyến nghị: Luyện <b>Đề #01 – #10</b> cho Chặng Đợt 1 (28/03/2027) và{" "}
              <b>Đề #11 – #20</b> tăng tốc cho Chặng Đợt 2 (23/05/2027). Mọi câu khó Toán tham số, Tư duy
              Logic và Phân tích Số liệu đều gắn sẵn video giảng chi tiết với hình vẽ và bảng biến thiên trực quan!
            </p>
          </div>

          {data.examSlots.length === 0 ? (
            <p className="gate-note">20 đề V-ACT thực chiến đang được thầy kích hoạt lên phòng thi.</p>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(265px, 1fr))", gap: 10 }}>
              {data.examSlots.map((slot) => {
                const phaseLabel =
                  slot.slotNumber <= 10 ? "CHẶNG ĐỢT 1 (28/03)" : "CHẶNG ĐỢT 2 (23/05)";
                return (
                  <div
                    key={slot.slotNumber}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 10,
                      padding: 14,
                      border: "1px solid rgba(16,185,129,0.3)",
                      borderRadius: 16,
                    }}
                  >
                    <div>
                      <small style={{ fontWeight: 800, color: "#059669" }}>
                        {phaseLabel} · ĐỀ V-ACT #{String(slot.slotNumber).padStart(2, "0")}
                      </small>
                      <div style={{ fontWeight: 800 }}>
                        {slot.original?.title ?? `Đề V-ACT thực chiến số ${String(slot.slotNumber).padStart(2, "0")}`}
                      </div>
                      {slot.original ? (
                        <small style={{ opacity: 0.72 }}>
                          {slot.original.durationMinutes} phút · Kèm video giảng chi tiết
                        </small>
                      ) : null}
                    </div>
                    {renderExamActionBtnV51(slot.original?.shareToken, slot.slotNumber, "Thi ngay", "primary")}
                    {renderInline50PctNoticeV51(slot.slotNumber)}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      );
    }

    if (data.targetSegment === "tn_7plus") {
      return (
        <section style={{ margin: "12px 0 18px", display: "flex", flexDirection: "column", gap: 12 }}>
          {tripwireStatusBar}
          {compactExamUnlockHeaderV51}
          <div
            style={{
              background: "linear-gradient(135deg, rgba(249,115,22,0.13), rgba(220,38,38,0.08))",
              borderRadius: 18,
              padding: "16px 20px",
              border: "1px solid rgba(249,115,22,0.34)",
            }}
          >
            <h3 style={{ margin: "0 0 6px", fontWeight: 900 }}>
              🔥 Kho đề sống năm học 2026–2027 — Không giới hạn số lượng đề
            </h3>
            <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, opacity: 0.9 }}>
              Từ nay tới kỳ thi Tốt nghiệp tháng 6/2027, cứ có Trường THPT hoặc Sở GD&amp;ĐT nào vừa
              tổ chức thi đề mới hay là thầy cập nhật thêm ngay vào danh sách bên dưới. Tài khoản của
              em được mở tự động hoàn toàn miễn phí!
            </p>
          </div>

          {data.examSlots.length === 0 ? (
            <p className="gate-note">Đề Trường &amp; Sở 2026–2027 đang được thầy cập nhật vào kho.</p>
          ) : (
            <div style={{ display: "grid", gap: 10 }}>
              {data.examSlots.map((slot) => (
                <div
                  key={slot.slotNumber}
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    padding: 14,
                    border: "1px solid rgba(249,115,22,0.28)",
                    borderRadius: 16,
                  }}
                >
                  <div style={{ flex: "1 1 320px" }}>
                    <small style={{ fontWeight: 800, color: "#c2410c" }}>
                      ĐỀ TRƯỜNG &amp; SỞ #{String(slot.slotNumber).padStart(2, "0")}
                    </small>
                    <div style={{ fontWeight: 800 }}>
                      {slot.original?.title ?? "Đề Trường & Sở 2026–2027"}
                    </div>
                    {slot.original ? (
                      <small style={{ opacity: 0.72 }}>
                        {slot.original.durationMinutes} phút · Lời giải chi tiết · Video câu hay bẫy
                      </small>
                    ) : null}
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {renderExamActionBtnV51(slot.original?.shareToken, slot.slotNumber, "Làm đề", "primary")}
                    {renderExamActionBtnV51(slot.twin?.shareToken, slot.slotNumber, "Làm đề tương tự đổi số", "secondary")}
                  </div>
                  {renderInline50PctNoticeV51(slot.slotNumber)}
                </div>
              ))}
            </div>
          )}
        </section>
      );
    }

    return (
      <section style={{ margin: "12px 0 18px", display: "flex", flexDirection: "column", gap: 12 }}>
        {tripwireStatusBar}
        {compactExamUnlockHeaderV51}
        <div
          style={{
            background: "rgba(37,99,235,0.08)",
            borderRadius: 18,
            padding: "16px 20px",
            border: "1px solid rgba(37,99,235,0.2)",
          }}
        >
          <h3 style={{ margin: "0 0 4px", fontWeight: 900 }}>
            {tripwirePass
              ? `Phòng luyện mục tiêu ${tripwirePass.targetLabel}`
              : "Phòng luyện đề và đề tương tự đổi số"}
          </h3>
          <p style={{ margin: 0, fontSize: 13.5, opacity: 0.85 }}>
            Quy trình đạt hiệu quả cao nhất: Làm <b>Đề chuẩn</b> bấm giờ trực tuyến -&gt; Xem video thầy
            chữa các câu chốt điểm bị vướng -&gt; Mở ngay <b>Đề tương tự đổi số</b> bên cạnh để khóa
            chắc phản xạ!
          </p>
        </div>

        {data.examSlots.length === 0 ? (
          <p className="gate-note">Các cặp đề thực chiến của gói này đang được thầy xuất bản lên kệ.</p>
        ) : (
          <div style={{ display: "grid", gap: 10 }}>
            {data.examSlots.map((slot) => (
              <div
                key={slot.slotNumber}
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
                  gap: 12,
                  padding: 14,
                  border: "1px solid rgba(148,163,184,0.28)",
                  borderRadius: 16,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <div>
                    <small style={{ fontWeight: 800, color: "#2563eb" }}>
                      ĐỀ CHÍNH THỨC #{String(slot.slotNumber).padStart(2, "0")}
                    </small>
                    <div style={{ fontWeight: 800 }}>{slot.original?.title ?? "Chưa gắn đề gốc"}</div>
                    {slot.original ? (
                      <small style={{ opacity: 0.72 }}>
                        {slot.original.durationMinutes} phút · Có video câu chốt điểm
                      </small>
                    ) : null}
                  </div>
                  {renderExamActionBtnV51(slot.original?.shareToken, slot.slotNumber, "Làm đề gốc", "primary")}
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <div>
                    <small style={{ fontWeight: 800, color: "#059669" }}>
                      ĐỀ TƯƠNG TỰ ĐỔI SỐ #{String(slot.slotNumber).padStart(2, "0")}B
                    </small>
                    <div style={{ fontWeight: 800 }}>
                      {slot.twin?.title ?? "Đề tương tự đổi số"}
                    </div>
                    {slot.twin ? (
                      <small style={{ opacity: 0.72 }}>
                        {slot.twin.durationMinutes} phút · Video phương pháp đi kèm
                      </small>
                    ) : null}
                  </div>
                  {renderExamActionBtnV51(slot.twin?.shareToken, slot.slotNumber, "Làm đề tương tự", "secondary")}
                </div>
                {renderInline50PctNoticeV51(slot.slotNumber)}
              </div>
            ))}
          </div>
        )}
      </section>
    );
  }

  const lessonBundle = activeLessonId ? data.lessonItemsByLesson[activeLessonId] : undefined;
  const showSbtSection =
    data.enrolledTier === "basic" ||
    Boolean(
      lessonBundle &&
        (lessonBundle.advancedPreviewAndUnlocked.length > 0 || lessonBundle.lockedAdvancedCount > 0),
    );

  if (!showSbtSection) return null;

  return (
    <section
      style={{
        margin: "18px 0",
        padding: 18,
        borderRadius: 20,
        border: "1px solid rgba(148,163,184,0.28)",
        display: "flex",
        flexDirection: "column",
        gap: 14,
      }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            className={sbtTab === "sgk" ? "primary" : "secondary"}
            onClick={() => setSbtTab("sgk")}
          >
            Ngăn Cơ bản (SGK)
          </button>
          <button
            type="button"
            className={sbtTab === "sbt" ? "primary" : "secondary"}
            onClick={() => setSbtTab("sbt")}
          >
            Ngăn Nâng cao (+Sách bài tập)
            {data.enrolledTier === "basic" ? " 🔒" : ""}
          </button>
        </div>

        {!native && data.enrolledTier === "basic" && data.upgradeOffer ? (
          <button
            type="button"
            className="primary"
            style={{ background: "#059669" }}
            onClick={() => setUpgradeModalOpen(true)}
          >
            Mở khóa toàn bộ Sách bài tập (+{fmtVndPlain(data.upgradeOffer.upgradePriceVnd)}
            {data.upgradeOffer.isWithinEarlyWindow
              ? ` · Còn ${data.upgradeOffer.earlyDaysRemaining} ngày ưu đãi`
              : ""}
            )
          </button>
        ) : null}
      </div>

      {sbtTab === "sbt" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {data.enrolledTier === "basic" ? (
            <div
              style={{
                padding: 12,
                borderRadius: 14,
                background: "rgba(245,158,11,0.12)",
                border: "1px solid rgba(245,158,11,0.32)",
                fontSize: 13,
              }}
            >
              <b>Làm thử Sách bài tập:</b> Em đang được mở sẵn <b>2 câu Sách bài tập đầu tiên</b> của bài
              này để trải nghiệm độ phân hóa. Khi nâng cấp lên gói Nâng cao, toàn bộ{" "}
              <b>{lessonBundle?.lockedAdvancedCount ?? "các"} câu Sách bài tập còn lại</b> mở ngay lập tức và{" "}
              <b>giữ nguyên 100% lịch sử học SGK</b>!
            </div>
          ) : null}

          {(lessonBundle?.advancedPreviewAndUnlocked ?? []).map((q, idx) => (
            <div
              key={q.questionId}
              style={{ padding: 14, borderRadius: 14, border: "1px solid rgba(148,163,184,0.28)" }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                <strong>Bài tập Sách bài tập #{idx + 1}</strong>
                {q.isFreeSample ? (
                  <span className="sr-badge sr-badge-emerald">Câu SBT mở thử miễn phí</span>
                ) : null}
              </div>
              <MathText text={q.promptTex} />
              <div style={{ marginTop: 8 }}>
                <button
                  type="button"
                  className="secondary"
                  onClick={() =>
                    setRevealedIds((prev) => ({ ...prev, [q.questionId]: !prev[q.questionId] }))
                  }
                >
                  {revealedIds[q.questionId] ? "Ẩn hướng dẫn giải" : "Xem đáp án & lời giải"}
                </button>
              </div>
              {revealedIds[q.questionId] ? (
                <div style={{ marginTop: 8, fontSize: 13.5 }}>
                  <div>
                    <b>Đáp án: {q.answerTex}</b>
                  </div>
                  {q.explanationTex ? <MathText text={q.explanationTex} /> : null}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <p style={{ margin: 0, fontSize: 13.5, opacity: 0.8 }}>
          Em đang ở Ngăn Cơ bản chuẩn Sách giáo khoa. Bấm sang tab <b>Ngăn Nâng cao (+Sách bài tập)</b> bên
          cạnh để thử sức các câu vận dụng lấy điểm 8.5–9+ trên lớp nhé!
        </p>
      )}

      {upgradeModalOpen && data.upgradeOffer ? (
        <ShowroomQuickCheckoutModalV34
          target={{
            targetKind: "course",
            targetId: courseId,
            title: `Chuyển gói lên Nâng cao — ${data.title}`,
            tier: "advanced",
            orderPurpose: "tier_upgrade",
            duoAvailable: false,
            basePriceVnd: data.upgradeOffer.upgradePriceVnd,
            duoPriceVnd: 0,
            gradeHint: "12",
          }}
          accessCode={accessCode}
          sessionToken={sessionToken}
          onClose={() => setUpgradeModalOpen(false)}
          onUnlocked={() => {
            setUpgradeModalOpen(false);
            void queryClient.invalidateQueries({ queryKey: ["course-commercial-detail"] });
            void queryClient.invalidateQueries({ queryKey: ["showroom-catalog"] });
          }}
        />
      ) : null}
    </section>
  );
}

// ===== Tab Quản Trị Showroom Cho Chủ Sở Hữu =====
export function ShowroomAdminTab() {
  return <AdminSovereignStudioV35 />;
}
