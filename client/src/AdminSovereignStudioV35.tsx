import { useEffect, useMemo, useState, type ChangeEvent, type ComponentType } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import {
  AdminRevenueAndOrdersCard,
  AdminSepayAndEmailControlCenterV36,
  type CheckoutUiClientV36,
} from "./CheckoutSepayV34";
import { toast } from "./Toast";

const fmtVnd = (n: number) => `${Math.max(0, Math.round(n)).toLocaleString("vi-VN")}đ`;

interface CmsCourseItem {
  id: number;
  title: string;
  grade: string;
  description: string;
  audienceText: string;
  status: string;
  productKind: string;
  targetSegment: string;
  storefrontShelf: string;
  storefrontOrder: number;
  badgeText: string;
  listPriceVnd: number;
  priceVnd: number;
  advancedPriceVnd: number;
  earlyUpgradeDiffVnd: number;
  lateUpgradeDiffVnd: number;
  earlyUpgradeDays: number;
  duoPriceVnd: number;
  tripwireCreditEligible: boolean;
  originalExamCount: number;
  twinExamCount: number;
  lessonCount: number;
  enrollmentCount: number;
}

interface CmsBundleItem {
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
  storefrontOrder: number;
  status: string;
  items: Array<{ courseId: number; grantedTier: "basic" | "advanced"; courseTitle: string }>;
}

interface CmsAvailableExam {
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
}

interface CmsSlotItem {
  slotItemId: number;
  slotNumber: number;
  variantRole: string;
  titleOverride: string;
  resolvedTitle: string;
  sourceKind: "library" | "generated";
  examId: number;
  shareToken: string | null;
  durationMinutes: number;
  examFlavor: string;
  isFreePreview: boolean;
  formulaGateMode: string;
  questionCount: number;
  videoLinkedCount: number;
}

interface CmsLessonItem {
  id: number;
  position: number;
  title: string;
  summary: string;
  durationMinutes: number;
  videoUrl: string;
  videoBlobKey: string;
  advancedVideoUrl: string;
  summaryPdfBlobKey: string;
  basicQuestionCount: number;
  advancedQuestionCount: number;
}

export interface StorefrontUiConfigClientV35 {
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
  checkoutUi?: CheckoutUiClientV36;
  customTextMap?: Record<string, string>;
  policyOverrides?: Record<string, string>;
  customCss?: string;
}

const POLICY_PAGE_CATALOG_V36: Array<{ slug: string; label: string }> = [
  { slug: "dieu-khoan-giao-dich", label: "1. Điều khoản giao dịch chung (/chinh-sach/dieu-khoan-giao-dich)" },
  { slug: "thanh-toan", label: "2. Chính sách thanh toán & kích hoạt (/chinh-sach/thanh-toan)" },
  { slug: "hoan-tien-huy-goi", label: "3. Chính sách đổi gói & hoàn tiền (/chinh-sach/hoan-tien-huy-goi)" },
  { slug: "bao-ve-du-lieu-ca-nhan", label: "4. Chính sách bảo vệ dữ liệu cá nhân (/chinh-sach/bao-ve-du-lieu-ca-nhan)" },
  { slug: "giai-quyet-khieu-nai", label: "5. Quy trình tiếp nhận & giải quyết khiếu nại (/chinh-sach/giai-quyet-khieu-nai)" },
];

async function cmsFetch<T = unknown>(path: string, body?: Record<string, unknown>): Promise<T> {
  const r = await fetch(`/api/docx-shuffle/admin/cms/${path}`, {
    method: body ? "POST" : "GET",
    credentials: "include",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error((j as { error?: string }).error || `Lỗi HTTP ${r.status}`);
  return j;
}

// Bộ nhớ WeakMap bảo toàn 100% cây React DOM — chỉ thay đổi giá trị chuỗi của nút Text lá, không bao giờ thêm/xóa Node!
const originalLeafTextMapV36 = new WeakMap<Text, string>();
const lastAppliedLeafTextMapV36 = new WeakMap<Text, string>();

function applyCustomTextMapSafelyToDomV36(map: Record<string, string> | undefined): void {
  if (typeof document === "undefined" || !document.body) return;
  const entries = map ? Object.entries(map).filter(([k, v]) => k.trim().length > 0 && k !== v) : [];
  const exactLookup = new Map<string, string>(entries);

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode() as Text | null;
  while (node) {
    const curNode = node;
    node = walker.nextNode() as Text | null;

    const parent = curNode.parentElement;
    if (!parent) continue;
    const tag = parent.tagName;
    if (
      tag === "SCRIPT" ||
      tag === "STYLE" ||
      tag === "TEXTAREA" ||
      tag === "INPUT" ||
      tag === "NOSCRIPT" ||
      tag === "CODE"
    ) {
      continue;
    }
    if (parent.closest("[data-ht-admin-no-replace='1']") || parent.closest(".katex")) {
      continue;
    }

    const currentVal = curNode.nodeValue ?? "";
    const lastApplied = lastAppliedLeafTextMapV36.get(curNode);
    if (lastApplied === undefined || currentVal !== lastApplied) {
      originalLeafTextMapV36.set(curNode, currentVal);
    }

    const origVal = originalLeafTextMapV36.get(curNode) ?? currentVal;
    const trimmedOrig = origVal.trim();
    if (!trimmedOrig) continue;

    const replacement = exactLookup.get(trimmedOrig);
    if (replacement !== undefined) {
      const nextVal = origVal.replace(trimmedOrig, replacement);
      if (curNode.nodeValue !== nextVal) {
        curNode.nodeValue = nextVal;
      }
      lastAppliedLeafTextMapV36.set(curNode, nextVal);
    } else if (lastApplied !== undefined && curNode.nodeValue === lastApplied) {
      curNode.nodeValue = origVal;
      lastAppliedLeafTextMapV36.delete(curNode);
    }
  }
}

export function lookupOriginalLeafTextForElementV36(el: HTMLElement): string {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let n = walker.nextNode() as Text | null;
  while (n) {
    const orig = (originalLeafTextMapV36.get(n) ?? n.nodeValue ?? "").trim();
    if (orig.length >= 2) return orig;
    n = walker.nextNode() as Text | null;
  }
  return (el.innerText || "").trim();
}

if (typeof document !== "undefined" && !document.getElementById("ht-v37-katex-uppercase-guard")) {
  const st = document.createElement("style");
  st.id = "ht-v37-katex-uppercase-guard";
  st.textContent = `
    .katex, .katex * {
      text-transform: none !important;
      letter-spacing: normal !important;
    }
  `;
  document.head.appendChild(st);
}

export function useStorefrontUiConfigV35() {
  const q = useQuery({
    queryKey: ["showroom-ui-config-v35"],
    queryFn: async () => {
      const r = await fetch("/api/showroom/ui-config");
      if (!r.ok) return null;
      return (await r.json()) as StorefrontUiConfigClientV35;
    },
    staleTime: 20_000,
  });

  useEffect(() => {
    if (typeof document === "undefined") return;
    const hideAi = Boolean(q.data?.disableStudentAiUi);
    document.documentElement.classList.toggle("ht-v35-no-student-ai", hideAi);
    if (!document.getElementById("ht-v35-no-ai-style")) {
      const st = document.createElement("style");
      st.id = "ht-v35-no-ai-style";
      st.textContent = `
        html.ht-v35-no-student-ai .step-tutor-trigger,
        html.ht-v35-no-student-ai [data-ai-tutor-btn],
        html.ht-v35-no-student-ai .quick-ask-launch { display: none !important; }
      `;
      document.head.appendChild(st);
    }
  }, [q.data?.disableStudentAiUi]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    let customSt = document.getElementById("ht-v36-owner-custom-css") as HTMLStyleElement | null;
    const cssText = (q.data?.customCss ?? "").trim();
    if (cssText) {
      if (!customSt) {
        customSt = document.createElement("style");
        customSt.id = "ht-v36-owner-custom-css";
        document.head.appendChild(customSt);
      }
      customSt.textContent = cssText;
    } else if (customSt) {
      customSt.textContent = "";
    }
  }, [q.data?.customCss]);

  useEffect(() => {
    if (typeof document === "undefined" || !document.body) return;
    const textMap = q.data?.customTextMap;
    applyCustomTextMapSafelyToDomV36(textMap);
    if (!textMap || Object.keys(textMap).length === 0) return;

    let rafId = 0;
    const obs = new MutationObserver(() => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        applyCustomTextMapSafelyToDomV36(textMap);
      });
    });
    obs.observe(document.body, { childList: true, subtree: true });
    return () => {
      obs.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [q.data?.customTextMap]);

  return q;
}

// Trang Chính sách pháp lý hỗ trợ ghi đè 100% nội dung do Thầy Đông tự soạn trong Admin
export function LegalPolicyPageWithOwnerOverrideV36({
  slug,
  onNavigate,
  FallbackComponent,
}: {
  slug: string;
  onNavigate: (nextPath: string) => void;
  FallbackComponent: ComponentType<{ slug: any; onNavigate: (path: string) => void }>;
}) {
  const uiCfg = useStorefrontUiConfigV35().data;
  const normalizedSlug = slug === "bao-mat-du-lieu" ? "bao-ve-du-lieu-ca-nhan" : slug;
  const customBody = (uiCfg?.policyOverrides?.[normalizedSlug] ?? uiCfg?.policyOverrides?.[slug] ?? "").trim();

  if (!customBody) {
    return <FallbackComponent slug={slug} onNavigate={onNavigate} />;
  }

  const metaTitle =
    POLICY_PAGE_CATALOG_V36.find((p) => p.slug === normalizedSlug)?.label.replace(/^\d+\.\s*/, "").replace(/\s*\(\/.*$/, "") ??
    "Chính sách & Quy định hoạt động";

  return (
    <main style={{ background: "#f8fafc", minHeight: "100vh", padding: "32px 16px 64px", color: "#0f172a" }}>
      <div
        style={{
          maxWidth: 860,
          margin: "0 auto",
          background: "#ffffff",
          border: "1px solid #e2e8f0",
          borderRadius: 20,
          padding: "32px 34px",
          boxShadow: "0 10px 30px rgba(15,23,42,0.05)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 20 }}>
          <button
            type="button"
            className="secondary"
            style={{ fontSize: 14.5, padding: "8px 16px" }}
            onClick={() => onNavigate("/")}
          >
            ← Quay về Mặt tiền Học Gì Học Đi
          </button>
          <span style={{ fontWeight: 900, color: "#1d4ed8", fontSize: 15 }}>Σ Học Gì Học Đi</span>
        </div>
        <h1 style={{ margin: "0 0 18px", fontSize: 26, fontWeight: 900, color: "#0f172a", lineHeight: 1.3 }}>
          {metaTitle}
        </h1>
        <div
          style={{
            whiteSpace: "pre-wrap",
            fontSize: 16.5,
            lineHeight: 1.7,
            color: "#1e293b",
          }}
        >
          {customBody}
        </div>
      </div>
    </main>
  );
}

const SHELF_LABELS: Record<string, string> = {
  exam_10_10: "Kệ Luyện Đề Thực Chiến",
  sgk_sbt: "Kệ Phòng Học 4 Bước SGK & SBT",
  tripwire: "Khung Vé Trải Nghiệm 7 Ngày",
  none: "Ẩn khỏi Mặt tiền (Nội bộ)",
};

const SEGMENT_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "tn_7plus", label: "🎓 Thi Tốt nghiệp THPT / Kho đề Trường & Sở" },
  { value: "tn_85plus", label: "🚀 Tốt nghiệp THPT Vận dụng cao 8.5+" },
  { value: "vact_20", label: "🧭 ĐGNL ĐHQG TP.HCM (V-ACT)" },
  { value: "hsca_10_10", label: "🏛️ ĐGNL Chuyên biệt ĐHSP TP.HCM (H-SCA)" },
  { value: "sat_math", label: "🌎 Digital SAT Math Quốc tế" },
  { value: "sgk_12", label: "🏫 Toán 12 Cả năm (SGK & SBT)" },
  { value: "sgk_11", label: "🏫 Toán 11 Cả năm (SGK & SBT)" },
  { value: "sgk_10", label: "🏫 Toán 10 Cả năm (SGK & SBT)" },
];

type StudioTab =
  | "payment_sepay"
  | "courses"
  | "slots"
  | "lessons"
  | "bundles"
  | "storefront_text"
  | "library"
  | "orders";

export function AdminSovereignStudioV35({ initialTab = "payment_sepay" }: { initialTab?: StudioTab } = {}) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<StudioTab>(initialTab);
  const [selectedPackId, setSelectedPackId] = useState<number>(0);
  const [selected2TierId, setSelected2TierId] = useState<number>(0);

  // Tab Khóa học & Gói đề
  const [editingCourse, setEditingCourse] = useState<Partial<CmsCourseItem> | null>(null);

  // Tab Nạp TeX 0% AI + Gắn đề + Sửa câu hỏi + Gắn video
  const [showTexImporter, setShowTexImporter] = useState(false);
  const [texTitle, setTexTitle] = useState("");
  const [texSchool, setTexSchool] = useState("");
  const [texProvince, setTexProvince] = useState("");
  const [texExamType, setTexExamType] = useState("Thi thử Tốt nghiệp THPT");
  const [texGrade, setTexGrade] = useState("12");
  const [texAttachImmediate, setTexAttachImmediate] = useState(true);
  const [texRawContent, setTexRawContent] = useState("");

  const [examSearch, setExamSearch] = useState("");
  const [examSourceFilter, setExamSourceFilter] = useState<"all" | "library" | "generated">("all");
  const [pickedExamKeys, setPickedExamKeys] = useState<Record<string, boolean>>({});
  const [attachRole, setAttachRole] = useState<"original" | "twin">("original");
  const [attachDuration, setAttachDuration] = useState("90");
  const [attachGate, setAttachGate] = useState<"recommended" | "off" | "required">("recommended");
  const [autoCleanOnAttach, setAutoCleanOnAttach] = useState(true);
  const [lockPrivateOnAttach, setLockPrivateOnAttach] = useState(false);

  const [activeDrawerExam, setActiveDrawerExam] = useState<{
    sourceKind: "library" | "generated";
    examId: number;
    title: string;
  } | null>(null);
  const [videoDraftByPos, setVideoDraftByPos] = useState<Record<number, { url: string; title: string }>>({});
  const [editingQPos, setEditingQPos] = useState<number | "new" | null>(null);
  const [qForm, setQForm] = useState<{
    libraryQuestionId: number | null;
    bankQuestionId: number | null;
    questionType: string;
    promptTex: string;
    options: [string, string, string, string];
    answerTex: string;
    explanationTex: string;
  } | null>(null);

  // Tab Bài giảng Phòng học 4 bước (SGK & SBT)
  const [editingLesson, setEditingLesson] = useState<{
    lessonId: number;
    position: number;
    title: string;
    summary: string;
    durationMinutes: number;
    videoUrl: string;
    advancedVideoUrl: string;
  } | null>(null);

  // Tab Gói Combo
  const [editingBundle, setEditingBundle] = useState<{
    bundleId: number;
    title: string;
    subtitle: string;
    badgeText: string;
    grade: string;
    listPriceVnd: number;
    priceVnd: number;
    grantPlusDays: number;
    isFeatured: boolean;
    storefrontOrder: number;
    status: string;
    selectedCourses: Record<number, "basic" | "advanced" | false>;
  } | null>(null);

  // Tab Chữ Toàn Web, 5 Trang Chính Sách & Công tắc Rút AI
  const [uiDraft, setUiDraft] = useState<StorefrontUiConfigClientV35 | null>(null);
  const [activePolicySlug, setActivePolicySlug] = useState<string>("dieu-khoan-giao-dich");
  const [newReplaceFrom, setNewReplaceFrom] = useState("");
  const [newReplaceTo, setNewReplaceTo] = useState("");

  // Tab Thư viện, Cấp quyền học viên, Voucher & Phễu
  const [libSearch, setLibSearch] = useState("");
  const [grantEmail, setGrantEmail] = useState("");
  const [grantName, setGrantName] = useState("");
  const [grantTarget, setGrantTarget] = useState("");
  const [grantTier, setGrantTier] = useState<"advanced" | "basic">("advanced");
  const [lastIssuedCodeMsg, setLastIssuedCodeMsg] = useState<string | null>(null);

  const [promoCode, setPromoCode] = useState("");
  const [promoLabel, setPromoLabel] = useState("");
  const [promoPct, setPromoPct] = useState("10");

  const [broadcastExam, setBroadcastExam] = useState<"hsca" | "vact" | "sat" | "tot_nghiep">("vact");
  const [broadcastHeadline, setBroadcastHeadline] = useState("");
  const [broadcastBody, setBroadcastBody] = useState("");

  const bootQuery = useQuery({
    queryKey: ["owner-cms-bootstrap-v35"],
    queryFn: () =>
      cmsFetch<{
        courses: CmsCourseItem[];
        bundles: CmsBundleItem[];
        availableExams: CmsAvailableExam[];
        promos: Array<{ code: string; label: string; discount_value: number; used_count: number; enabled: number }>;
        recentEnrollments: Array<{
          enrollment_id: number;
          student_id: number;
          student_name: string;
          student_email: string;
          course_id: number;
          course_title: string;
          enrolled_tier: string;
          created_at: number;
        }>;
        uiConfig: StorefrontUiConfigClientV35;
      }>("bootstrap"),
  });

  useEffect(() => {
    if (bootQuery.data?.uiConfig && !uiDraft) {
      setUiDraft(bootQuery.data.uiConfig);
    }
  }, [bootQuery.data?.uiConfig, uiDraft]);

  const examPacksList = useMemo(
    () => (bootQuery.data?.courses ?? []).filter((c) => c.productKind !== "course_2tier"),
    [bootQuery.data],
  );
  const twoTierCoursesList = useMemo(
    () => (bootQuery.data?.courses ?? []).filter((c) => c.productKind === "course_2tier"),
    [bootQuery.data],
  );

  useEffect(() => {
    if (!selectedPackId && examPacksList.length > 0) setSelectedPackId(examPacksList[0]!.id);
  }, [examPacksList, selectedPackId]);

  useEffect(() => {
    if (!selected2TierId && twoTierCoursesList.length > 0) setSelected2TierId(twoTierCoursesList[0]!.id);
  }, [twoTierCoursesList, selected2TierId]);

  useEffect(() => {
    if (!grantTarget && (bootQuery.data?.courses.length ?? 0) > 0) {
      setGrantTarget(`course:${bootQuery.data!.courses[0]!.id}`);
    }
  }, [bootQuery.data, grantTarget]);

  const slotsQuery = useQuery({
    queryKey: ["owner-cms-slots-v35", selectedPackId],
    enabled: selectedPackId > 0 && tab === "slots",
    queryFn: () => cmsFetch<{ courseId: number; slots: CmsSlotItem[] }>(`course-slots?courseId=${selectedPackId}`),
  });

  const lessonsQuery = useQuery({
    queryKey: ["owner-cms-lessons-v35", selected2TierId],
    enabled: selected2TierId > 0 && tab === "lessons",
    queryFn: () => cmsFetch<{ courseId: number; lessons: CmsLessonItem[] }>(`course-lessons?courseId=${selected2TierId}`),
  });

  const examQuestionsQuery = useQuery({
    queryKey: ["owner-cms-exam-questions-v35", activeDrawerExam?.sourceKind, activeDrawerExam?.examId],
    enabled: Boolean(activeDrawerExam),
    queryFn: () =>
      cmsFetch<{
        questions: Array<{
          position: number;
          libraryQuestionId: number | null;
          bankQuestionId: number | null;
          questionType: string;
          promptTex: string;
          options: string[];
          answerTex: string;
          explanationTex: string;
          video: { videoId: number; title: string; videoUrl: string } | null;
        }>;
      }>(`exam-questions?sourceKind=${activeDrawerExam!.sourceKind}&examId=${activeDrawerExam!.examId}`),
  });

  const alertFunnel = useQuery({
    queryKey: ["admin-exam-alert-funnel-v35"],
    enabled: tab === "orders",
    queryFn: () =>
      (
        api as unknown as {
          getShowroomExamAlertAdminOverview?: (args: Record<string, never>) => Promise<{
            totalActive: number;
            totalConvertedPaid: number;
            byExam: { vact: number; hsca: number; sat: number; tot_nghiep: number };
            csvContent: string;
          }>;
        }
      ).getShowroomExamAlertAdminOverview?.({}) ?? Promise.resolve(null),
  });

  const refreshAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ["owner-cms-bootstrap-v35"] });
    await queryClient.invalidateQueries({ queryKey: ["owner-cms-slots-v35"] });
    await queryClient.invalidateQueries({ queryKey: ["owner-cms-lessons-v35"] });
    await queryClient.invalidateQueries({ queryKey: ["showroom-ui-config-v35"] });
    await queryClient.invalidateQueries({ queryKey: ["showroom-catalog"] });
    await queryClient.invalidateQueries({ queryKey: ["showroom-public-free-exams"] });
    await queryClient.invalidateQueries({ queryKey: ["workspace"] });
  };

  const upsertCourseMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) => cmsFetch<{ courseId: number }>("upsert-course", payload),
    onSuccess: async (res) => {
      toast.success("Đã lưu cấu hình Gói học / Bộ đề lên hệ thống!");
      setEditingCourse(null);
      await refreshAll();
      if (res.courseId) setSelectedPackId(res.courseId);
    },
    onError: (err) => toast.fromError(err, "Không lưu được gói học"),
  });

  const attachExamsMut = useMutation({
    mutationFn: (items: Array<{ sourceKind: "library" | "generated"; examId: number }>) =>
      cmsFetch<{ attachedCount: number }>("attach-exams", {
        courseId: selectedPackId,
        items,
        variantRole: attachRole,
        durationMinutes: Number(attachDuration) || 90,
        formulaGateMode: attachGate,
        autoCleanTitle: autoCleanOnAttach,
        lockLibraryPrivate: lockPrivateOnAttach,
      }),
    onSuccess: async (res) => {
      toast.success(`Đã gắn thành công ${res.attachedCount} đề vào gói!`);
      setPickedExamKeys({});
      await refreshAll();
    },
    onError: (err) => toast.fromError(err, "Không gắn được đề"),
  });

  const filteredAvailableExams = useMemo(() => {
    const all = bootQuery.data?.availableExams ?? [];
    const q = examSearch.trim().toLowerCase();
    return all.filter((e) => {
      if (examSourceFilter !== "all" && e.sourceKind !== examSourceFilter) return false;
      if (!q) return true;
      return `${e.examId} ${e.title} ${e.cleanTitle} ${e.school} ${e.grade}`.toLowerCase().includes(q);
    });
  }, [bootQuery.data, examSearch, examSourceFilter]);

  const filteredLibraryOnly = useMemo(() => {
    const all = (bootQuery.data?.availableExams ?? []).filter((e) => e.sourceKind === "library");
    const q = libSearch.trim().toLowerCase();
    if (!q) return all;
    return all.filter((e) => `${e.examId} ${e.title} ${e.school} ${e.grade}`.toLowerCase().includes(q));
  }, [bootQuery.data, libSearch]);

  const selectedExamItems = useMemo(() => {
    return Object.entries(pickedExamKeys)
      .filter(([, on]) => on)
      .map(([k]) => {
        const [sk, idStr] = k.split(":");
        return { sourceKind: (sk === "generated" ? "generated" : "library") as "library" | "generated", examId: Number(idStr) };
      })
      .filter((x) => x.examId > 0);
  }, [pickedExamKeys]);

  const openNewExamPackForm = () => {
    setEditingCourse({
      id: 0,
      title: "",
      productKind: "exam_pack",
      storefrontShelf: "exam_10_10",
      targetSegment: "tn_7plus",
      grade: "Lớp 12 (2K9)",
      badgeText: "KHO ĐỀ THỰC CHIẾN MỚI",
      audienceText: "",
      description: "Luyện đề bấm giờ trực tuyến sát cấu trúc thi thật kèm lời giải chi tiết từng câu & video thầy gỡ bẫy.",
      priceVnd: 199000,
      listPriceVnd: 350000,
      duoPriceVnd: 338000,
      advancedPriceVnd: 0,
      earlyUpgradeDiffVnd: 150000,
      lateUpgradeDiffVnd: 179000,
      earlyUpgradeDays: 14,
      storefrontOrder: (bootQuery.data?.courses.length ?? 4) + 1,
      tripwireCreditEligible: true,
      status: "published",
    });
  };

  const onReadTexFile = async (ev: ChangeEvent<HTMLInputElement>) => {
    const f = ev.target.files?.[0];
    ev.target.value = "";
    if (!f) return;
    const text = await f.text();
    setTexRawContent(text);
    if (!texTitle.trim()) {
      setTexTitle(f.name.replace(/\.tex$/i, "").replace(/[_-]+/g, " ").trim());
    }
    toast.info(`Đã nạp tệp ${f.name} (${text.length.toLocaleString("vi-VN")} ký tự) — sẵn sàng tách câu 0% AI!`);
  };

  return (
    <div data-ht-admin-no-replace="1" style={{ display: "flex", flexDirection: "column", gap: 18, marginBottom: 20 }}>
      {/* Thanh tiêu đề & 8 Phân Hệ Quản Trị Tự Chủ Toàn Quyền V3.6 */}
      <div
        style={{
          padding: "16px 18px",
          borderRadius: 18,
          background: "linear-gradient(125deg, #0f172a, #1e3a8a)",
          color: "#ffffff",
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <div>
            <small style={{ color: "#93c5fd", fontWeight: 800, letterSpacing: "0.05em" }}>
              HỆ QUẢN TRỊ TỰ CHỦ TOÀN DIỆN V3.6 · VẬN HÀNH 100% TRÊN WEB KHÔNG PHỤ THUỘC AI HAY CODE
            </small>
            <h3 style={{ margin: "2px 0 0", fontSize: 18.5, fontWeight: 900 }}>
              Σ Trung Tâm Điều Hành Thanh Toán QR · Gmail · Kệ Hàng · Đề TeX · Video &amp; Sửa Chữ Toàn Trang
            </h3>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <a
              href="/thanh-toan/DEMO"
              target="_blank"
              rel="noreferrer"
              style={{
                textDecoration: "none",
                border: "1px solid rgba(255,255,255,0.4)",
                background: "rgba(37,99,235,0.45)",
                color: "#ffffff",
                fontWeight: 800,
                padding: "9px 13px",
                borderRadius: 11,
                fontSize: 12,
              }}
            >
              👁️ Xem thử Trang Thanh Toán Riêng
            </a>
            <button
              type="button"
              onClick={() => {
                setTab("courses");
                openNewExamPackForm();
              }}
              style={{
                border: 0,
                background: "#fbbf24",
                color: "#0f172a",
                fontWeight: 900,
                padding: "9px 14px",
                borderRadius: 11,
                cursor: "pointer",
                fontSize: 12.5,
              }}
            >
              + Tạo Gói Luyện Đề / Khóa Học Mới
            </button>
            <a
              href="/api/docx-shuffle/admin/cms/download-db-backup"
              style={{
                textDecoration: "none",
                border: "1px solid rgba(255,255,255,0.35)",
                background: "rgba(16,185,129,0.25)",
                color: "#ffffff",
                fontWeight: 800,
                padding: "9px 13px",
                borderRadius: 11,
                fontSize: 12,
              }}
            >
              ⬇️ Sao lưu Database (.db)
            </a>
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
          {(
            [
              ["payment_sepay", "1. 💳 Đèn LED SePay · Trang QR & Gmail"],
              ["courses", "2. Khóa học & Gói đề"],
              ["slots", "3. Gắn Đề · Sửa Câu · Video & TeX 0% AI"],
              ["lessons", "4. Bài giảng SGK & SBT"],
              ["bundles", "5. Gói Combo"],
              ["storefront_text", "6. ✏️ Sửa chữ Toàn Web · Chính sách & Rút AI"],
              ["library", "7. Thư viện đề"],
              ["orders", "8. Học viên · Đơn hàng & Phễu"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              style={{
                border: tab === k ? "1px solid #fde047" : "1px solid rgba(255,255,255,0.22)",
                background: tab === k ? "#ffffff" : "rgba(255,255,255,0.1)",
                color: tab === k ? "#0f172a" : "#ffffff",
                fontWeight: 800,
                fontSize: 12,
                padding: "7px 12px",
                borderRadius: 10,
                cursor: "pointer",
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* ==================== TAB 1: ĐÈN LED SEPAY · TRANG /thanh-toan & GMAIL ==================== */}
      {tab === "payment_sepay" ? <AdminSepayAndEmailControlCenterV36 /> : null}

      {/* ==================== TAB 2: KHÓA HỌC & GÓI LUYỆN ĐỀ ==================== */}
      {tab === "courses" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {editingCourse ? (
            <div
              style={{
                padding: 18,
                borderRadius: 16,
                border: "2px solid #2563eb",
                background: "var(--surface, #ffffff)",
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ fontSize: 16, color: "#1d4ed8" }}>
                  {editingCourse.id ? `✏️ Chỉnh sửa toàn diện Gói #${editingCourse.id}` : "✨ Tạo mới Gói Luyện Đề / Khóa Học lên Mặt tiền"}
                </strong>
                <button type="button" className="secondary" onClick={() => setEditingCourse(null)}>
                  Đóng form
                </button>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(225px, 1fr))", gap: 10 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
                  <b>Tên gói hiển thị trên thẻ Mặt tiền *</b>
                  <input
                    value={editingCourse.title ?? ""}
                    onChange={(e) => setEditingCourse({ ...editingCourse, title: e.target.value })}
                    placeholder="VD: Kho Đề Thi Thử Học Kỳ 2 Toán 12 Trường & Sở"
                  />
                </label>

                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
                  <b>Loại hình sản phẩm *</b>
                  <select
                    value={editingCourse.productKind ?? "exam_pack"}
                    onChange={(e) =>
                      setEditingCourse({
                        ...editingCourse,
                        productKind: e.target.value,
                        storefrontShelf:
                          e.target.value === "course_2tier"
                            ? "sgk_sbt"
                            : e.target.value === "tripwire_pack"
                              ? "tripwire"
                              : "exam_10_10",
                      })
                    }
                  >
                    <option value="exam_pack">Gói Luyện Đề / Kho Đề (mở bán ngay không cần bài giảng)</option>
                    <option value="course_2tier">Khóa Bài Giảng 2 Tầng (Cơ bản SGK &amp; Nâng cao +SBT)</option>
                    <option value="tripwire_pack">Vé Học &amp; Thi Thử 7 Ngày (Hoàn 100% vào Ví)</option>
                  </select>
                </label>

                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
                  <b>Đặt ở Kệ nào trên Mặt tiền *</b>
                  <select
                    value={editingCourse.storefrontShelf ?? "exam_10_10"}
                    onChange={(e) => setEditingCourse({ ...editingCourse, storefrontShelf: e.target.value })}
                  >
                    <option value="exam_10_10">Kệ Luyện Đề Thực Chiến</option>
                    <option value="sgk_sbt">Kệ Phòng Học 4 Bước SGK &amp; SBT</option>
                    <option value="tripwire">Khung Vé Trải Nghiệm 7 Ngày đầu trang</option>
                    <option value="none">Ẩn khỏi Mặt tiền (Chỉ cấp nội bộ / lớp học thêm)</option>
                  </select>
                </label>

                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
                  <b>Nhóm Kỳ thi trên bộ lọc La bàn *</b>
                  <select
                    value={editingCourse.targetSegment ?? "tn_7plus"}
                    onChange={(e) => setEditingCourse({ ...editingCourse, targetSegment: e.target.value })}
                  >
                    {SEGMENT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
                  <b>Dòng Khối lớp / Phụ đề nhỏ</b>
                  <input
                    value={editingCourse.grade ?? ""}
                    onChange={(e) => setEditingCourse({ ...editingCourse, grade: e.target.value })}
                    placeholder="VD: Lớp 12 (2K9) · Cập nhật liên tục"
                  />
                </label>

                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
                  <b>Nhãn Huy hiệu (Badge góc trên thẻ)</b>
                  <input
                    value={editingCourse.badgeText ?? ""}
                    onChange={(e) => setEditingCourse({ ...editingCourse, badgeText: e.target.value })}
                    placeholder="VD: TRƯỜNG & SỞ 2026–2027"
                  />
                </label>

                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
                  <b>Giá bán thực thu (VNĐ) *</b>
                  <input
                    type="number"
                    value={editingCourse.priceVnd ?? 199000}
                    onChange={(e) => setEditingCourse({ ...editingCourse, priceVnd: Number(e.target.value) })}
                  />
                </label>

                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
                  <b>Giá gốc gạch ngang (VNĐ — 0 nếu tắt)</b>
                  <input
                    type="number"
                    value={editingCourse.listPriceVnd ?? 0}
                    onChange={(e) => setEditingCourse({ ...editingCourse, listPriceVnd: Number(e.target.value) })}
                  />
                </label>

                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
                  <b>Giá Đôi bạn 2 tài khoản (VNĐ — 0 nếu tắt)</b>
                  <input
                    type="number"
                    value={editingCourse.duoPriceVnd ?? 0}
                    onChange={(e) => setEditingCourse({ ...editingCourse, duoPriceVnd: Number(e.target.value) })}
                  />
                </label>

                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
                  <b>Thứ tự đứng trên kệ (1, 2, 3...)</b>
                  <input
                    type="number"
                    value={editingCourse.storefrontOrder ?? 1}
                    onChange={(e) => setEditingCourse({ ...editingCourse, storefrontOrder: Number(e.target.value) })}
                  />
                </label>

                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
                  <b>Trạng thái mở bán</b>
                  <select
                    value={editingCourse.status ?? "published"}
                    onChange={(e) => setEditingCourse({ ...editingCourse, status: e.target.value })}
                  >
                    <option value="published">Đang mở bán công khai trên Mặt tiền</option>
                    <option value="draft">Bản nháp (Chỉ mình Admin nhìn thấy)</option>
                  </select>
                </label>
              </div>

              {editingCourse.productKind === "course_2tier" ? (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
                    gap: 10,
                    padding: 12,
                    borderRadius: 12,
                    background: "rgba(16,185,129,0.08)",
                  }}
                >
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                    <b>Giá Nâng cao +SBT (VNĐ)</b>
                    <input
                      type="number"
                      value={editingCourse.advancedPriceVnd ?? 399000}
                      onChange={(e) => setEditingCourse({ ...editingCourse, advancedPriceVnd: Number(e.target.value) })}
                    />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                    <b>Bù nâng cấp sớm (VNĐ)</b>
                    <input
                      type="number"
                      value={editingCourse.earlyUpgradeDiffVnd ?? 150000}
                      onChange={(e) => setEditingCourse({ ...editingCourse, earlyUpgradeDiffVnd: Number(e.target.value) })}
                    />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                    <b>Số ngày ưu đãi bù sớm</b>
                    <input
                      type="number"
                      value={editingCourse.earlyUpgradeDays ?? 14}
                      onChange={(e) => setEditingCourse({ ...editingCourse, earlyUpgradeDays: Number(e.target.value) })}
                    />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                    <b>Bù nâng cấp sau hạn (VNĐ)</b>
                    <input
                      type="number"
                      value={editingCourse.lateUpgradeDiffVnd ?? 179000}
                      onChange={(e) => setEditingCourse({ ...editingCourse, lateUpgradeDiffVnd: Number(e.target.value) })}
                    />
                  </label>
                </div>
              ) : null}

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
                <b>Dòng &quot;🎯 Dành cho ai&quot; trên thẻ Mặt tiền</b>
                <input
                  value={editingCourse.audienceText ?? ""}
                  onChange={(e) => setEditingCourse({ ...editingCourse, audienceText: e.target.value })}
                  placeholder="VD: Học sinh 2K9 muốn cọ xát đề thi thử mới nhất của các Trường Chuyên & Sở GD&ĐT cả nước."
                />
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
                <b>Mô tả quyền lợi hiển thị trên thẻ</b>
                <textarea
                  rows={3}
                  value={editingCourse.description ?? ""}
                  onChange={(e) => setEditingCourse({ ...editingCourse, description: e.target.value })}
                />
              </label>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="secondary" onClick={() => setEditingCourse(null)}>
                  Hủy
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={upsertCourseMut.isPending}
                  onClick={() =>
                    upsertCourseMut.mutate({
                      courseId: editingCourse.id ?? 0,
                      ...editingCourse,
                    })
                  }
                >
                  {upsertCourseMut.isPending ? "Đang lưu…" : "✓ Lưu Gói Học & Cập Nhật Ngay Lên Mặt Tiền"}
                </button>
              </div>
            </div>
          ) : null}

          <div style={{ display: "grid", gap: 10 }}>
            {(bootQuery.data?.courses ?? []).map((c) => (
              <div
                key={c.id}
                style={{
                  padding: 14,
                  borderRadius: 14,
                  border: "1px solid rgba(148,163,184,0.32)",
                  background: "var(--surface, #ffffff)",
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <div style={{ flex: "1 1 360px", display: "flex", flexDirection: "column", gap: 4 }}>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                    <span className={`sr-badge ${c.status === "published" ? "sr-badge-emerald" : "sr-badge-amber"}`}>
                      {c.status === "published" ? "● ĐANG MỞ BÁN" : "○ BẢN NHÁP"}
                    </span>
                    <span className="sr-badge sr-badge-blue">{SHELF_LABELS[c.storefrontShelf] ?? c.storefrontShelf}</span>
                    <small style={{ opacity: 0.72, fontWeight: 700 }}>
                      Mã #{c.id} · Vị trí #{c.storefrontOrder}
                    </small>
                  </div>
                  <strong style={{ fontSize: 15.5 }}>{c.title}</strong>
                  <div style={{ fontSize: 12.5, opacity: 0.84 }}>
                    Giá bán: <b>{fmtVnd(c.priceVnd)}</b>
                    {c.listPriceVnd > c.priceVnd ? ` (Gốc: ${fmtVnd(c.listPriceVnd)})` : ""}
                    {c.duoPriceVnd > 0 ? ` · Đôi bạn: ${fmtVnd(c.duoPriceVnd)}` : ""}
                    {" · "}
                    {c.productKind === "course_2tier" ? (
                      <b style={{ color: "#059669" }}>{c.lessonCount} bài giảng Phòng học 4 bước</b>
                    ) : (
                      <b style={{ color: "#1d4ed8" }}>
                        {c.originalExamCount} đề gốc{c.twinExamCount > 0 ? ` + ${c.twinExamCount} đề đổi số` : ""} đã gắn
                      </b>
                    )}
                    {` · ${c.enrollmentCount} học viên`}
                  </div>
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {c.productKind !== "course_2tier" ? (
                    <button
                      type="button"
                      className="primary"
                      style={{ background: "#059669" }}
                      onClick={() => {
                        setSelectedPackId(c.id);
                        setTab("slots");
                      }}
                    >
                      🗂️ Quản lý Đề · Câu hỏi &amp; Video ({c.originalExamCount + c.twinExamCount})
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="primary"
                      style={{ background: "#0d9488" }}
                      onClick={() => {
                        setSelected2TierId(c.id);
                        setTab("lessons");
                      }}
                    >
                      🎬 Quản lý Bài giảng 4 bước ({c.lessonCount})
                    </button>
                  )}
                  <button type="button" className="secondary" onClick={() => setEditingCourse({ ...c })}>
                    ✏️ Sửa thông tin thẻ
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    style={{ color: "#dc2626" }}
                    onClick={async () => {
                      if (!window.confirm(`Xóa hoặc ẩn gói "${c.title}" khỏi Mặt tiền?`)) return;
                      const res = await cmsFetch<{ message?: string }>("delete-course", { courseId: c.id });
                      toast.success(res.message || "Đã xóa gói thành công!");
                      await refreshAll();
                    }}
                  >
                    Xóa / Ẩn
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* ==================== TAB 3: GẮN ĐỀ, NẠP TEX 0% AI, SỬA CÂU HỎI & DÁN VIDEO ==================== */}
      {tab === "slots" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div
            style={{
              padding: 14,
              borderRadius: 14,
              background: "rgba(37,99,235,0.06)",
              border: "1px solid rgba(37,99,235,0.24)",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <label style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, fontSize: 13.5, flex: 1 }}>
              <b>Đang quản lý kho đề của gói:</b>
              <select
                value={selectedPackId}
                onChange={(e) => {
                  setSelectedPackId(Number(e.target.value));
                  setActiveDrawerExam(null);
                }}
                style={{ minWidth: 300, fontWeight: 800 }}
              >
                {examPacksList.map((p) => (
                  <option key={p.id} value={p.id}>
                    #{p.id} · {p.title} ({p.originalExamCount + p.twinExamCount} đề)
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="primary"
              style={{ background: "#7c3aed" }}
              onClick={() => setShowTexImporter((v) => !v)}
            >
              {showTexImporter ? "Đóng khung nạp TeX" : "📥 Nạp Đề Mới Từ File LaTeX (.tex) — 0% AI"}
            </button>
          </div>

          {showTexImporter ? (
            <div
              style={{
                padding: 16,
                borderRadius: 16,
                border: "2px solid #7c3aed",
                background: "var(--surface, #fff)",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <strong style={{ color: "#6d28d9", fontSize: 15 }}>
                📥 Nạp Đề LaTeX Chuẩn ex_test Thuần Thuật Toán (Không Cần Bất Kỳ API Key AI Nào!)
              </strong>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 8 }}>
                <input
                  value={texTitle}
                  onChange={(e) => setTexTitle(e.target.value)}
                  placeholder="Tên đề thi (VD: Đề Thi Thử Sở Hà Nội Lần 1) *"
                />
                <input
                  value={texSchool}
                  onChange={(e) => setTexSchool(e.target.value)}
                  placeholder="Trường / Sở (tùy chọn)"
                />
                <input
                  value={texProvince}
                  onChange={(e) => setTexProvince(e.target.value)}
                  placeholder="Tỉnh / Thành phố (tùy chọn)"
                />
                <input
                  value={texExamType}
                  onChange={(e) => setTexExamType(e.target.value)}
                  placeholder="Kỳ thi (VD: Thi thử THPT)"
                />
                <select value={texGrade} onChange={(e) => setTexGrade(e.target.value)}>
                  <option value="12">Khối 12</option>
                  <option value="11">Khối 11</option>
                  <option value="10">Khối 10</option>
                </select>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5 }}>
                  <b>Chọn tệp .tex:</b>
                  <input type="file" accept=".tex,text/plain" onChange={onReadTexFile} />
                </label>
              </div>
              <textarea
                rows={6}
                value={texRawContent}
                onChange={(e) => setTexRawContent(e.target.value)}
                placeholder="Hoặc dán trực tiếp nội dung file .tex chứa các khối \begin{ex} ... \end{ex} vào đây..."
                style={{ fontFamily: "monospace", fontSize: 12 }}
              />
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={texAttachImmediate}
                    onChange={(e) => setTexAttachImmediate(e.target.checked)}
                  />
                  <span>Tự động gắn luôn đề này vào Gói đề đang chọn (#{selectedPackId})</span>
                </label>
                <button
                  type="button"
                  className="primary"
                  onClick={async () => {
                    const res = await cmsFetch<{
                      questionCount: number;
                      attachedSlotNumber: number | null;
                    }>("import-tex-exam", {
                      title: texTitle,
                      school: texSchool,
                      province: texProvince,
                      examType: texExamType,
                      grade: texGrade,
                      rawTex: texRawContent,
                      attachCourseId: texAttachImmediate ? selectedPackId : 0,
                      durationMinutes: Number(attachDuration) || 90,
                    });
                    toast.success(
                      res.attachedSlotNumber
                        ? `Đã tách ${res.questionCount} câu (0% AI) và gắn vào Slot #${res.attachedSlotNumber}!`
                        : `Đã tách & lưu ${res.questionCount} câu vào kho đề!`,
                    );
                    setTexRawContent("");
                    setTexTitle("");
                    setShowTexImporter(false);
                    await refreshAll();
                  }}
                >
                  ⚡ Tách Câu Thuần Code &amp; Lưu Đề Ngay
                </button>
              </div>
            </div>
          ) : null}

          <div style={{ padding: 14, borderRadius: 14, border: "1px solid rgba(148,163,184,0.3)", background: "var(--surface, #fff)" }}>
            <h4 style={{ margin: "0 0 10px" }}>
              Các đề đang gắn trong gói ({slotsQuery.data?.slots.length ?? 0} đề — Hỗ trợ tới 1.000 đề/gói)
            </h4>
            {(slotsQuery.data?.slots.length ?? 0) === 0 ? (
              <p style={{ margin: 0, fontSize: 13, opacity: 0.75 }}>
                Gói này chưa gắn đề nào. Thầy có thể bấm <b>Nạp Đề Mới Từ File LaTeX</b> ở trên hoặc tích chọn đề có sẵn ở dưới.
              </p>
            ) : (
              <div style={{ display: "grid", gap: 8, maxHeight: 380, overflowY: "auto" }}>
                {(slotsQuery.data?.slots ?? []).map((s) => (
                  <div
                    key={s.slotItemId}
                    style={{
                      padding: "10px 12px",
                      borderRadius: 12,
                      border: s.isFreePreview ? "2px solid #059669" : "1px solid rgba(148,163,184,0.28)",
                      background: s.isFreePreview ? "rgba(16,185,129,0.06)" : "transparent",
                      display: "flex",
                      flexWrap: "wrap",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <div style={{ flex: "1 1 320px" }}>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", fontSize: 12 }}>
                        <b>Slot #{String(s.slotNumber).padStart(2, "0")}</b>
                        <span className={`sr-badge ${s.variantRole === "twin" ? "sr-badge-purple" : "sr-badge-blue"}`}>
                          {s.variantRole === "twin" ? "Đề đổi số Twin" : "Đề gốc"}
                        </span>
                        <span>
                          ({s.sourceKind === "library" ? `Thư viện #${s.examId}` : `Đề tạo #${s.examId}`} · {s.questionCount} câu ·{" "}
                          <b style={{ color: s.videoLinkedCount > 0 ? "#059669" : "inherit" }}>{s.videoLinkedCount} câu có video</b>)
                        </span>
                        {s.isFreePreview ? (
                          <span className="sr-badge sr-badge-emerald">★ ĐANG LÀM ĐỀ THỬ MẶT TIỀN</span>
                        ) : null}
                      </div>
                      <div style={{ fontWeight: 800, fontSize: 14, marginTop: 3 }}>{s.resolvedTitle}</div>
                    </div>

                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                      <select
                        value={s.formulaGateMode}
                        onChange={async (e) => {
                          await cmsFetch("update-slot", { slotItemId: s.slotItemId, formulaGateMode: e.target.value });
                          toast.success("Đã đổi chế độ nhắc công thức!");
                          await refreshAll();
                        }}
                        style={{ fontSize: 12, padding: "5px 8px" }}
                      >
                        <option value="recommended">Nhắc CT: Khuyến nghị</option>
                        <option value="required">Nhắc CT: Bắt buộc</option>
                        <option value="off">Nhắc CT: Tắt</option>
                      </select>

                      <button
                        type="button"
                        className="secondary"
                        style={{ fontSize: 12, padding: "5px 9px" }}
                        onClick={async () => {
                          await cmsFetch("update-slot", { slotItemId: s.slotItemId, isFreePreview: !s.isFreePreview });
                          toast.success(
                            !s.isFreePreview
                              ? "Đã chọn đề này làm Đề Làm Thử ngoài Mặt tiền!"
                              : "Đã tắt cờ ưu tiên Làm thử.",
                          );
                          await refreshAll();
                        }}
                      >
                        {s.isFreePreview ? "Bỏ cờ Đề Thử" : "★ Đặt làm Đề Thử"}
                      </button>

                      <button
                        type="button"
                        className="secondary"
                        style={{ fontSize: 12, padding: "5px 9px" }}
                        onClick={async () => {
                          const nextT = window.prompt("Nhập tên hiển thị sạch đẹp cho đề này:", s.resolvedTitle);
                          if (nextT === null) return;
                          await cmsFetch("update-slot", { slotItemId: s.slotItemId, titleOverride: nextT.trim() });
                          toast.success("Đã đổi tên hiển thị của đề!");
                          await refreshAll();
                        }}
                      >
                        ✏️ Đổi tên
                      </button>

                      <button
                        type="button"
                        className="primary"
                        style={{ fontSize: 12, padding: "5px 10px", background: "#2563eb" }}
                        onClick={() => {
                          setVideoDraftByPos({});
                          setEditingQPos(null);
                          setQForm(null);
                          setActiveDrawerExam({
                            sourceKind: s.sourceKind,
                            examId: s.examId,
                            title: s.resolvedTitle,
                          });
                        }}
                      >
                        ✏️ Sửa câu hỏi &amp; 🎬 Video
                      </button>

                      <button
                        type="button"
                        className="secondary"
                        style={{ fontSize: 12, padding: "5px 9px", color: "#dc2626" }}
                        onClick={async () => {
                          if (!window.confirm(`Gỡ "${s.resolvedTitle}" ra khỏi gói này? (Đề gốc vẫn còn nguyên trong kho)`)) return;
                          await cmsFetch("remove-slot", { slotItemId: s.slotItemId });
                          toast.success("Đã gỡ đề ra khỏi gói!");
                          await refreshAll();
                        }}
                      >
                        ✕ Gỡ
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {activeDrawerExam ? (
            <div
              style={{
                padding: 16,
                borderRadius: 16,
                border: "2px solid #059669",
                background: "var(--surface, #fff)",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                <div>
                  <strong style={{ color: "#047857", fontSize: 15 }}>
                    ✏️ Sửa Đề Bài · Đáp Án · Lời Giải &amp; 🎬 Gắn Video — {activeDrawerExam.title}
                  </strong>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    className="primary"
                    style={{ fontSize: 12 }}
                    onClick={() => {
                      setEditingQPos("new");
                      setQForm({
                        libraryQuestionId: null,
                        bankQuestionId: null,
                        questionType: "multiple_choice",
                        promptTex: "",
                        options: ["", "", "", ""],
                        answerTex: "A",
                        explanationTex: "",
                      });
                    }}
                  >
                    + Thêm câu hỏi mới vào cuối đề
                  </button>
                  <button type="button" className="secondary" onClick={() => setActiveDrawerExam(null)}>
                    Đóng bảng câu hỏi
                  </button>
                </div>
              </div>

              {editingQPos !== null && qForm ? (
                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    border: "2px solid #2563eb",
                    background: "rgba(37,99,235,0.04)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <strong>
                    {editingQPos === "new" ? "✨ Thêm câu hỏi mới thủ công" : `✏️ Đang sửa nội dung Câu ${editingQPos}`}
                  </strong>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8 }}>
                    <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12 }}>
                      <b>Dạng câu hỏi</b>
                      <select
                        value={qForm.questionType}
                        onChange={(e) => setQForm({ ...qForm, questionType: e.target.value })}
                      >
                        <option value="multiple_choice">Trắc nghiệm 4 lựa chọn (A/B/C/D)</option>
                        <option value="true_false">Đúng / Sai 4 mệnh đề (VD: ĐSĐS)</option>
                        <option value="short_answer">Trả lời ngắn (Điền đáp số)</option>
                      </select>
                    </label>
                    <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12 }}>
                      <b>Đáp án đúng (VD: A, C, ĐSĐS hoặc 12,5)</b>
                      <input
                        value={qForm.answerTex}
                        onChange={(e) => setQForm({ ...qForm, answerTex: e.target.value })}
                      />
                    </label>
                  </div>
                  <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12 }}>
                    <b>Đề bài (hỗ trợ đầy đủ công thức LaTeX $...$)</b>
                    <textarea
                      rows={3}
                      value={qForm.promptTex}
                      onChange={(e) => setQForm({ ...qForm, promptTex: e.target.value })}
                    />
                  </label>
                  {qForm.questionType !== "short_answer" ? (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 6 }}>
                      {(["A / Ý a)", "B / Ý b)", "C / Ý c)", "D / Ý d)"] as const).map((lbl, idx) => (
                        <label key={lbl} style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 12 }}>
                          <b>{lbl}</b>
                          <input
                            value={qForm.options[idx] ?? ""}
                            onChange={(e) => {
                              const next: [string, string, string, string] = [...qForm.options] as [
                                string,
                                string,
                                string,
                                string,
                              ];
                              next[idx] = e.target.value;
                              setQForm({ ...qForm, options: next });
                            }}
                          />
                        </label>
                      ))}
                    </div>
                  ) : null}
                  <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12 }}>
                    <b>Lời giải chi tiết (LaTeX)</b>
                    <textarea
                      rows={3}
                      value={qForm.explanationTex}
                      onChange={(e) => setQForm({ ...qForm, explanationTex: e.target.value })}
                    />
                  </label>
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => {
                        setEditingQPos(null);
                        setQForm(null);
                      }}
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      className="primary"
                      onClick={async () => {
                        await cmsFetch("update-question-content", {
                          libraryQuestionId: qForm.libraryQuestionId,
                          bankQuestionId: qForm.bankQuestionId,
                          addToExamId: editingQPos === "new" ? activeDrawerExam.examId : 0,
                          addToSourceKind: activeDrawerExam.sourceKind,
                          questionType: qForm.questionType,
                          promptTex: qForm.promptTex,
                          options: qForm.questionType === "short_answer" ? [] : qForm.options,
                          answerTex: qForm.answerTex,
                          explanationTex: qForm.explanationTex,
                        });
                        toast.success(
                          editingQPos === "new" ? "Đã thêm câu hỏi mới vào đề!" : `Đã lưu nội dung Câu ${editingQPos}!`,
                        );
                        setEditingQPos(null);
                        setQForm(null);
                        await queryClient.invalidateQueries({ queryKey: ["owner-cms-exam-questions-v35"] });
                        await refreshAll();
                      }}
                    >
                      ✓ Lưu Nội Dung Câu Hỏi
                    </button>
                  </div>
                </div>
              ) : null}

              <div style={{ display: "grid", gap: 8, maxHeight: 400, overflowY: "auto" }}>
                {(examQuestionsQuery.data?.questions ?? []).map((q) => {
                  const draft = videoDraftByPos[q.position] ?? {
                    url: q.video?.videoUrl ?? "",
                    title: q.video?.title ?? `Câu ${q.position} — ${activeDrawerExam.title}`,
                  };
                  return (
                    <div
                      key={q.position}
                      style={{
                        padding: 10,
                        borderRadius: 10,
                        border: "1px solid rgba(148,163,184,0.28)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                        fontSize: 12.5,
                      }}
                    >
                      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                        <div style={{ flex: "1 1 320px" }}>
                          <strong>
                            Câu {q.position} (Đáp án: {q.answerTex || "—"}):{" "}
                          </strong>
                          <span style={{ opacity: 0.85 }}>{q.promptTex.slice(0, 180)}</span>
                        </div>
                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          {q.video ? (
                            <span className="sr-badge sr-badge-emerald">▶ Đã có video</span>
                          ) : null}
                          <button
                            type="button"
                            className="secondary"
                            style={{ fontSize: 11.5, padding: "4px 9px" }}
                            onClick={() => {
                              setEditingQPos(q.position);
                              setQForm({
                                libraryQuestionId: q.libraryQuestionId,
                                bankQuestionId: q.bankQuestionId,
                                questionType: q.questionType,
                                promptTex: q.promptTex,
                                options: [
                                  q.options[0] ?? "",
                                  q.options[1] ?? "",
                                  q.options[2] ?? "",
                                  q.options[3] ?? "",
                                ],
                                answerTex: q.answerTex,
                                explanationTex: q.explanationTex,
                              });
                            }}
                          >
                            ✏️ Sửa đề · đáp án · lời giải
                          </button>
                        </div>
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1.3fr auto", gap: 6 }}>
                        <input
                          value={draft.title}
                          onChange={(e) =>
                            setVideoDraftByPos({
                              ...videoDraftByPos,
                              [q.position]: { ...draft, title: e.target.value },
                            })
                          }
                          placeholder="Tiêu đề video"
                        />
                        <input
                          value={draft.url}
                          onChange={(e) =>
                            setVideoDraftByPos({
                              ...videoDraftByPos,
                              [q.position]: { ...draft, url: e.target.value },
                            })
                          }
                          placeholder="Dán link Google Drive video hoặc đường dẫn MP4 (xóa trắng để gỡ)"
                        />
                        <button
                          type="button"
                          className="primary"
                          style={{ padding: "6px 12px", fontSize: 12 }}
                          onClick={async () => {
                            await cmsFetch("upsert-question-video", {
                              bankQuestionId: q.bankQuestionId,
                              libraryQuestionId: q.libraryQuestionId,
                              title: draft.title,
                              videoUrl: draft.url,
                            });
                            toast.success(
                              draft.url.trim()
                                ? `Đã lưu & tự tải đệm MP4 cho Câu ${q.position}!`
                                : `Đã gỡ video của Câu ${q.position}.`,
                            );
                            await queryClient.invalidateQueries({ queryKey: ["owner-cms-exam-questions-v35"] });
                            await refreshAll();
                          }}
                        >
                          Lưu Video
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div style={{ padding: 14, borderRadius: 14, border: "1px solid rgba(148,163,184,0.32)", background: "var(--surface, #fff)" }}>
            <h4 style={{ margin: "0 0 10px" }}>+ Tìm &amp; Tích Chọn Gắn Đề Có Sẵn Trong Kho Vào Gói Đang Chọn</h4>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8, marginBottom: 10 }}>
              <input
                value={examSearch}
                onChange={(e) => setExamSearch(e.target.value)}
                placeholder="Tìm tên trường, sở, tên đề, khối lớp..."
              />
              <select
                value={examSourceFilter}
                onChange={(e) => setExamSourceFilter(e.target.value as "all" | "library" | "generated")}
              >
                <option value="all">Tất cả nguồn đề ({bootQuery.data?.availableExams.length ?? 0})</option>
                <option value="library">Thư viện đề đã nhập</option>
                <option value="generated">Đề sinh từ Ma trận</option>
              </select>
              <select value={attachRole} onChange={(e) => setAttachRole(e.target.value as "original" | "twin")}>
                <option value="original">Gắn làm: Đề gốc chính thức</option>
                <option value="twin">Gắn làm: Đề đổi số Twin</option>
              </select>
              <input
                type="number"
                value={attachDuration}
                onChange={(e) => setAttachDuration(e.target.value)}
                placeholder="Thời gian (phút, VD: 90)"
              />
              <select
                value={attachGate}
                onChange={(e) => setAttachGate(e.target.value as "recommended" | "off" | "required")}
              >
                <option value="recommended">Nhắc CT: Khuyến nghị</option>
                <option value="required">Nhắc CT: Bắt buộc</option>
                <option value="off">Nhắc CT: Tắt</option>
              </select>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "center", marginBottom: 10, fontSize: 12.5 }}>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <input type="checkbox" checked={autoCleanOnAttach} onChange={(e) => setAutoCleanOnAttach(e.target.checked)} />
                <span>Tự gọt sạch tiền tố mã thô (DĐGVT / Mã đề)</span>
              </label>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <input type="checkbox" checked={lockPrivateOnAttach} onChange={(e) => setLockPrivateOnAttach(e.target.checked)} />
                <span>Ẩn đề này khỏi Thư viện miễn phí (chỉ mở trong gói trả phí)</span>
              </label>
              <button
                type="button"
                className="secondary"
                style={{ fontSize: 12, padding: "4px 10px" }}
                onClick={() => {
                  const next: Record<string, boolean> = { ...pickedExamKeys };
                  for (const ex of filteredAvailableExams.slice(0, 50)) {
                    next[`${ex.sourceKind}:${ex.examId}`] = true;
                  }
                  setPickedExamKeys(next);
                }}
              >
                Chọn nhanh {Math.min(50, filteredAvailableExams.length)} đề đang lọc
              </button>
              <button
                type="button"
                className="primary"
                disabled={selectedExamItems.length === 0 || attachExamsMut.isPending || !selectedPackId}
                onClick={() => attachExamsMut.mutate(selectedExamItems)}
              >
                {attachExamsMut.isPending
                  ? "Đang gắn đề…"
                  : `+ Gắn ${selectedExamItems.length} đề đã chọn vào Gói #${selectedPackId}`}
              </button>
            </div>

            <div style={{ maxHeight: 260, overflowY: "auto", display: "grid", gap: 6 }}>
              {filteredAvailableExams.slice(0, 120).map((ex) => {
                const k = `${ex.sourceKind}:${ex.examId}`;
                const checked = Boolean(pickedExamKeys[k]);
                return (
                  <label
                    key={k}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      padding: "8px 10px",
                      borderRadius: 10,
                      border: "1px solid rgba(148,163,184,0.22)",
                      background: checked ? "rgba(37,99,235,0.08)" : "transparent",
                      cursor: "pointer",
                      fontSize: 12.5,
                    }}
                  >
                    <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => setPickedExamKeys({ ...pickedExamKeys, [k]: e.target.checked })}
                      />
                      <span>
                        <b>{ex.cleanTitle || ex.title}</b>{" "}
                        <small style={{ opacity: 0.72 }}>
                          ({ex.sourceKind === "library" ? `Thư viện #${ex.examId}` : `Đề tạo #${ex.examId}`} ·{" "}
                          {ex.grade} · {ex.questionCount} câu · {ex.visibility === "public" ? "Công khai" : "Riêng tư"})
                        </small>
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      {/* ==================== TAB 4: BÀI GIẢNG PHÒNG HỌC 4 BƯỚC (SGK & SBT 10-11-12) ==================== */}
      {tab === "lessons" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <label style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, fontSize: 13.5 }}>
              <b>Chọn Khóa bài giảng 2 tầng:</b>
              <select
                value={selected2TierId}
                onChange={(e) => {
                  setSelected2TierId(Number(e.target.value));
                  setEditingLesson(null);
                }}
                style={{ minWidth: 280, fontWeight: 800 }}
              >
                {twoTierCoursesList.map((c) => (
                  <option key={c.id} value={c.id}>
                    #{c.id} · {c.title} ({c.lessonCount} bài)
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="primary"
              onClick={() =>
                setEditingLesson({
                  lessonId: 0,
                  position: (lessonsQuery.data?.lessons.length ?? 0) + 1,
                  title: "",
                  summary: "",
                  durationMinutes: 45,
                  videoUrl: "",
                  advancedVideoUrl: "",
                })
              }
            >
              + Thêm Bài Giảng Mới
            </button>
          </div>

          {editingLesson ? (
            <div
              style={{
                padding: 16,
                borderRadius: 14,
                border: "2px solid #0d9488",
                background: "var(--surface, #fff)",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <strong>
                {editingLesson.lessonId ? `✏️ Sửa Bài giảng #${editingLesson.lessonId}` : "✨ Thêm Bài Giảng Mới Vào Khóa"}
              </strong>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 8 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12 }}>
                  <b>Tên bài giảng *</b>
                  <input
                    value={editingLesson.title}
                    onChange={(e) => setEditingLesson({ ...editingLesson, title: e.target.value })}
                    placeholder="VD: Bài 1. Tính đơn điệu và cực trị của hàm số"
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12 }}>
                  <b>Thứ tự bài (1, 2, 3...)</b>
                  <input
                    type="number"
                    value={editingLesson.position}
                    onChange={(e) => setEditingLesson({ ...editingLesson, position: Number(e.target.value) })}
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12 }}>
                  <b>Thời lượng (phút)</b>
                  <input
                    type="number"
                    value={editingLesson.durationMinutes}
                    onChange={(e) => setEditingLesson({ ...editingLesson, durationMinutes: Number(e.target.value) })}
                  />
                </label>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 8 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12 }}>
                  <b>Link Video bài giảng SGK 16:9 (Google Drive hoặc MP4 — tự đệm MP4)</b>
                  <input
                    value={editingLesson.videoUrl}
                    onChange={(e) => setEditingLesson({ ...editingLesson, videoUrl: e.target.value })}
                    placeholder="https://drive.google.com/file/d/.../view"
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12 }}>
                  <b>Link Video chữa SBT nâng cao (tùy chọn)</b>
                  <input
                    value={editingLesson.advancedVideoUrl}
                    onChange={(e) => setEditingLesson({ ...editingLesson, advancedVideoUrl: e.target.value })}
                    placeholder="https://drive.google.com/file/d/.../view"
                  />
                </label>
              </div>
              <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12 }}>
                <b>Tóm tắt lý thuyết &amp; Công thức trọng tâm của bài (hỗ trợ LaTeX)</b>
                <textarea
                  rows={3}
                  value={editingLesson.summary}
                  onChange={(e) => setEditingLesson({ ...editingLesson, summary: e.target.value })}
                />
              </label>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="secondary" onClick={() => setEditingLesson(null)}>
                  Hủy
                </button>
                <button
                  type="button"
                  className="primary"
                  onClick={async () => {
                    await cmsFetch("upsert-lesson", {
                      courseId: selected2TierId,
                      ...editingLesson,
                    });
                    toast.success("Đã lưu bài giảng & xếp hàng đệm video MP4!");
                    setEditingLesson(null);
                    await refreshAll();
                  }}
                >
                  ✓ Lưu Bài Giảng
                </button>
              </div>
            </div>
          ) : null}

          <div style={{ display: "grid", gap: 8, maxHeight: 420, overflowY: "auto" }}>
            {(lessonsQuery.data?.lessons ?? []).map((l) => (
              <div
                key={l.id}
                style={{
                  padding: "10px 12px",
                  borderRadius: 12,
                  border: "1px solid rgba(148,163,184,0.28)",
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                  fontSize: 13,
                }}
              >
                <div>
                  <b>
                    Bài #{l.position} · {l.title}
                  </b>
                  <div style={{ fontSize: 12, opacity: 0.78 }}>
                    {l.durationMinutes} phút ·{" "}
                    {l.videoUrl || l.videoBlobKey ? (
                      <b style={{ color: "#059669" }}>✓ Đã gắn Video bài giảng</b>
                    ) : (
                      "Chưa gắn video"
                    )}{" "}
                    · Bài tập SGK: <b>{l.basicQuestionCount}</b> · Bài tập SBT: <b>{l.advancedQuestionCount}</b>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className="secondary"
                    style={{ fontSize: 12 }}
                    onClick={() =>
                      setEditingLesson({
                        lessonId: l.id,
                        position: l.position,
                        title: l.title,
                        summary: l.summary,
                        durationMinutes: l.durationMinutes,
                        videoUrl: l.videoUrl,
                        advancedVideoUrl: l.advancedVideoUrl,
                      })
                    }
                  >
                    ✏️ Sửa bài &amp; Video
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    style={{ fontSize: 12, color: "#dc2626" }}
                    onClick={async () => {
                      if (!window.confirm(`Xóa bài giảng "${l.title}"?`)) return;
                      await cmsFetch("delete-lesson", { lessonId: l.id });
                      toast.success("Đã xóa bài giảng.");
                      await refreshAll();
                    }}
                  >
                    Xóa
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* ==================== TAB 5: GÓI COMBO LỘ TRÌNH ==================== */}
      {tab === "bundles" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h4 style={{ margin: 0 }}>Danh sách các Gói Combo Lộ Trình Tiết Kiệm</h4>
            <button
              type="button"
              className="primary"
              onClick={() =>
                setEditingBundle({
                  bundleId: 0,
                  title: "",
                  subtitle: "",
                  badgeText: "COMBO TIẾT KIỆM 99.000Đ",
                  grade: "Lớp 12",
                  listPriceVnd: 498000,
                  priceVnd: 399000,
                  grantPlusDays: 90,
                  isFeatured: false,
                  storefrontOrder: (bootQuery.data?.bundles.length ?? 4) + 1,
                  status: "published",
                  selectedCourses: {},
                })
              }
            >
              + Tạo Gói Combo Mới
            </button>
          </div>

          {editingBundle ? (
            <div
              style={{
                padding: 16,
                borderRadius: 16,
                border: "2px solid #7c3aed",
                background: "var(--surface, #fff)",
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <strong>
                {editingBundle.bundleId ? `✏️ Sửa Gói Combo #${editingBundle.bundleId}` : "✨ Tạo Gói Combo Mới"}
              </strong>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }}>
                <input
                  value={editingBundle.title}
                  onChange={(e) => setEditingBundle({ ...editingBundle, title: e.target.value })}
                  placeholder="Tên gói Combo *"
                />
                <input
                  value={editingBundle.badgeText}
                  onChange={(e) => setEditingBundle({ ...editingBundle, badgeText: e.target.value })}
                  placeholder="Nhãn huy hiệu (VD: TIẾT KIỆM 99.000Đ)"
                />
                <input
                  type="number"
                  value={editingBundle.priceVnd}
                  onChange={(e) => setEditingBundle({ ...editingBundle, priceVnd: Number(e.target.value) })}
                  placeholder="Giá bán Combo (VNĐ)"
                />
                <input
                  type="number"
                  value={editingBundle.listPriceVnd}
                  onChange={(e) => setEditingBundle({ ...editingBundle, listPriceVnd: Number(e.target.value) })}
                  placeholder="Tổng giá lẻ gạch ngang (VNĐ)"
                />
                <input
                  type="number"
                  value={editingBundle.grantPlusDays}
                  onChange={(e) => setEditingBundle({ ...editingBundle, grantPlusDays: Number(e.target.value) })}
                  placeholder="Số ngày tặng Plus (VD: 120)"
                />
                <select
                  value={editingBundle.status}
                  onChange={(e) => setEditingBundle({ ...editingBundle, status: e.target.value })}
                >
                  <option value="published">Đang mở bán</option>
                  <option value="draft">Ẩn về Nháp</option>
                </select>
              </div>
              <textarea
                rows={2}
                value={editingBundle.subtitle}
                onChange={(e) => setEditingBundle({ ...editingBundle, subtitle: e.target.value })}
                placeholder="Mô tả ngắn gói Combo"
              />
              <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={editingBundle.isFeatured}
                  onChange={(e) => setEditingBundle({ ...editingBundle, isFeatured: e.target.checked })}
                />
                <span>Đánh dấu làm Combo Nổi Bật trên kệ</span>
              </label>

              <div style={{ padding: 12, borderRadius: 12, background: "rgba(124,58,237,0.06)", display: "grid", gap: 6 }}>
                <strong style={{ fontSize: 13 }}>Tích chọn các Gói đề / Khóa học thành phần nằm trong Combo này:</strong>
                {(bootQuery.data?.courses ?? []).map((c) => {
                  const pickedTier = editingBundle.selectedCourses[c.id] || false;
                  return (
                    <div key={c.id} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 13 }}>
                      <label style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                        <input
                          type="checkbox"
                          checked={Boolean(pickedTier)}
                          onChange={(e) =>
                            setEditingBundle({
                              ...editingBundle,
                              selectedCourses: {
                                ...editingBundle.selectedCourses,
                                [c.id]: e.target.checked ? "advanced" : false,
                              },
                            })
                          }
                        />
                        <span>
                          #{c.id} · <b>{c.title}</b> ({fmtVnd(c.priceVnd)})
                        </span>
                      </label>
                      {pickedTier ? (
                        <select
                          value={pickedTier}
                          onChange={(e) =>
                            setEditingBundle({
                              ...editingBundle,
                              selectedCourses: {
                                ...editingBundle.selectedCourses,
                                [c.id]: e.target.value as "basic" | "advanced",
                              },
                            })
                          }
                          style={{ fontSize: 12, padding: "3px 8px" }}
                        >
                          <option value="advanced">Mở trọn gói Nâng cao (+SBT / Trọn bộ đề)</option>
                          <option value="basic">Chỉ mở tầng Cơ bản SGK</option>
                        </select>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="secondary" onClick={() => setEditingBundle(null)}>
                  Hủy
                </button>
                <button
                  type="button"
                  className="primary"
                  onClick={async () => {
                    const items = Object.entries(editingBundle.selectedCourses)
                      .filter(([, v]) => Boolean(v))
                      .map(([cid, tier]) => ({ courseId: Number(cid), grantedTier: tier }));
                    if (items.length === 0) {
                      toast.error("Hãy tích chọn ít nhất 1 gói thành phần cho Combo.");
                      return;
                    }
                    await cmsFetch("upsert-bundle", { ...editingBundle, items });
                    toast.success("Đã lưu cấu trúc Gói Combo!");
                    setEditingBundle(null);
                    await refreshAll();
                  }}
                >
                  ✓ Lưu Gói Combo
                </button>
              </div>
            </div>
          ) : null}

          <div style={{ display: "grid", gap: 10 }}>
            {(bootQuery.data?.bundles ?? []).map((b) => (
              <div
                key={b.id}
                style={{
                  padding: 14,
                  borderRadius: 14,
                  border: "1px solid rgba(148,163,184,0.3)",
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <div>
                  <strong>{b.title}</strong>{" "}
                  <span className={`sr-badge ${b.status === "published" ? "sr-badge-emerald" : "sr-badge-amber"}`}>
                    {b.status === "published" ? "Đang mở bán" : "Nháp"}
                  </span>
                  <div style={{ fontSize: 12.5, opacity: 0.84, marginTop: 3 }}>
                    Giá Combo: <b>{fmtVnd(b.priceVnd)}</b> (Giá lẻ: {fmtVnd(b.listPriceVnd)}) · Gồm:{" "}
                    <b>{b.items.map((x) => x.courseTitle).join(" + ") || "Chưa gắn gói"}</b>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      const sel: Record<number, "basic" | "advanced" | false> = {};
                      for (const it of b.items) sel[it.courseId] = it.grantedTier;
                      setEditingBundle({
                        bundleId: b.id,
                        title: b.title,
                        subtitle: b.subtitle,
                        badgeText: b.badgeText,
                        grade: b.grade,
                        listPriceVnd: b.listPriceVnd,
                        priceVnd: b.priceVnd,
                        grantPlusDays: b.grantPlusDays,
                        isFeatured: b.isFeatured,
                        storefrontOrder: b.storefrontOrder,
                        status: b.status,
                        selectedCourses: sel,
                      });
                    }}
                  >
                    ✏️ Sửa &amp; Chọn lại gói thành phần
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    style={{ color: "#dc2626" }}
                    onClick={async () => {
                      if (!window.confirm(`Xóa gói Combo "${b.title}"?`)) return;
                      await cmsFetch("delete-bundle", { bundleId: b.id });
                      toast.success("Đã xóa gói Combo.");
                      await refreshAll();
                    }}
                  >
                    Xóa
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* ==================== TAB 6: SỬA CHỮ TOÀN WEB · 5 TRANG CHÍNH SÁCH & CÔNG TẮC RÚT AI ==================== */}
      {tab === "storefront_text" && uiDraft ? (
        <div
          style={{
            padding: 16,
            borderRadius: 16,
            border: "1px solid rgba(148,163,184,0.32)",
            background: "var(--surface, #fff)",
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          {/* Công tắc Zero-AI Mode */}
          <div
            style={{
              padding: 14,
              borderRadius: 12,
              background: uiDraft.disableStudentAiUi ? "rgba(16,185,129,0.12)" : "rgba(245,158,11,0.1)",
              border: "1.5px solid rgba(16,185,129,0.35)",
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
            }}
          >
            <div style={{ flex: "1 1 360px" }}>
              <strong style={{ fontSize: 14.5 }}>
                🛡️ Chế độ Vận hành Độc lập — Rút AI Phía Học Sinh (Zero-AI Mode)
              </strong>
              <div style={{ fontSize: 12.5, opacity: 0.85, marginTop: 2 }}>
                Ẩn sạch nút Gia sư AI phía Học sinh để chạy 100% bằng <b>Lời giải chuẩn TeX + Video thầy chữa</b> khi thầy tắt hết API key AI.
              </div>
            </div>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 900, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={uiDraft.disableStudentAiUi}
                onChange={(e) => setUiDraft({ ...uiDraft, disableStudentAiUi: e.target.checked })}
              />
              <span>{uiDraft.disableStudentAiUi ? "ĐANG BẬT (Đã ẩn nút AI học sinh)" : "Đang tắt (Cho phép nút AI)"}</span>
            </label>
          </div>

          {/* Thanh thông báo đầu trang */}
          <div style={{ padding: 12, borderRadius: 12, border: "1px solid rgba(148,163,184,0.25)", display: "grid", gap: 8 }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 800, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={uiDraft.announcementEnabled}
                onChange={(e) => setUiDraft({ ...uiDraft, announcementEnabled: e.target.checked })}
              />
              <span>Bật thanh thông báo nổi trên cùng Mặt tiền (Announcement Banner)</span>
            </label>
            <input
              value={uiDraft.announcementText}
              onChange={(e) => setUiDraft({ ...uiDraft, announcementText: e.target.value })}
              placeholder="Nội dung thông báo mùa thi / mã ưu đãi..."
            />
          </div>

          {/* Hero & 4 ô số liệu */}
          <div style={{ display: "grid", gap: 8 }}>
            <strong style={{ fontSize: 13.5 }}>Khối Hero Đầu Trang Chủ &amp; 4 Ô Con Số Thống Kê</strong>
            <input
              value={uiDraft.heroBadge}
              onChange={(e) => setUiDraft({ ...uiDraft, heroBadge: e.target.value })}
              placeholder="Dòng huy hiệu nhỏ phía trên tiêu đề Hero"
            />
            <input
              value={uiDraft.heroTitle}
              onChange={(e) => setUiDraft({ ...uiDraft, heroTitle: e.target.value })}
              placeholder="Tiêu đề lớn Hero"
            />
            <textarea
              rows={2}
              value={uiDraft.heroSubtitle}
              onChange={(e) => setUiDraft({ ...uiDraft, heroSubtitle: e.target.value })}
              placeholder="Đoạn mô tả dưới tiêu đề Hero"
            />
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 8 }}>
              <div style={{ display: "grid", gap: 4 }}>
                <input value={uiDraft.stat1Num} onChange={(e) => setUiDraft({ ...uiDraft, stat1Num: e.target.value })} placeholder="Ô 1: Con số" />
                <input value={uiDraft.stat1Label} onChange={(e) => setUiDraft({ ...uiDraft, stat1Label: e.target.value })} placeholder="Ô 1: Nhãn" />
              </div>
              <div style={{ display: "grid", gap: 4 }}>
                <input value={uiDraft.stat2Num} onChange={(e) => setUiDraft({ ...uiDraft, stat2Num: e.target.value })} placeholder="Ô 2: Con số" />
                <input value={uiDraft.stat2Label} onChange={(e) => setUiDraft({ ...uiDraft, stat2Label: e.target.value })} placeholder="Ô 2: Nhãn" />
              </div>
              <div style={{ display: "grid", gap: 4 }}>
                <input value={uiDraft.stat3Num} onChange={(e) => setUiDraft({ ...uiDraft, stat3Num: e.target.value })} placeholder="Ô 3: Con số" />
                <input value={uiDraft.stat3Label} onChange={(e) => setUiDraft({ ...uiDraft, stat3Label: e.target.value })} placeholder="Ô 3: Nhãn" />
              </div>
              <div style={{ display: "grid", gap: 4 }}>
                <input value={uiDraft.stat4Num} onChange={(e) => setUiDraft({ ...uiDraft, stat4Num: e.target.value })} placeholder="Ô 4: Con số" />
                <input value={uiDraft.stat4Label} onChange={(e) => setUiDraft({ ...uiDraft, stat4Label: e.target.value })} placeholder="Ô 4: Nhãn" />
              </div>
            </div>
          </div>

          <div style={{ display: "grid", gap: 8 }}>
            <strong style={{ fontSize: 13.5 }}>Tiêu Đề &amp; Mô Tả 3 Kệ Hàng Chính</strong>
            <input value={uiDraft.examShelfTitle} onChange={(e) => setUiDraft({ ...uiDraft, examShelfTitle: e.target.value })} placeholder="Tiêu đề Kệ Luyện Đề" />
            <textarea rows={2} value={uiDraft.examShelfDesc} onChange={(e) => setUiDraft({ ...uiDraft, examShelfDesc: e.target.value })} placeholder="Mô tả Kệ Luyện Đề" />
            <input value={uiDraft.sgkShelfTitle} onChange={(e) => setUiDraft({ ...uiDraft, sgkShelfTitle: e.target.value })} placeholder="Tiêu đề Kệ Phòng Học 4 Bước" />
            <textarea rows={2} value={uiDraft.sgkShelfDesc} onChange={(e) => setUiDraft({ ...uiDraft, sgkShelfDesc: e.target.value })} placeholder="Mô tả Kệ Phòng Học 4 Bước" />
            <input value={uiDraft.comboShelfTitle} onChange={(e) => setUiDraft({ ...uiDraft, comboShelfTitle: e.target.value })} placeholder="Tiêu đề Kệ Combo" />
            <textarea rows={2} value={uiDraft.comboShelfDesc} onChange={(e) => setUiDraft({ ...uiDraft, comboShelfDesc: e.target.value })} placeholder="Mô tả Kệ Combo" />
          </div>

          {/* BẢNG THAY THẾ BẤT KỲ DÒNG CHỮ NÀO TRÊN TOÀN WEBSITE (ĐỒNG BỘ VỚI NÚT NỔI ✏️ SỬA CHỮ TRỰC TIẾP) */}
          <div
            style={{
              padding: 14,
              borderRadius: 14,
              border: "1.5px solid #2563eb",
              background: "rgba(37,99,235,0.03)",
              display: "grid",
              gap: 10,
            }}
          >
            <strong style={{ fontSize: 14.5, color: "#1d4ed8" }}>
              ✏️ Bảng Đổi Bất Kỳ Câu Chữ Nào Trên Toàn Website (Mặt tiền · Bảng giá · Casio · Chân trang · Nút bấm)
            </strong>
            <small style={{ opacity: 0.84 }}>
              Mẹo nhanh: Ở góc trái dưới màn hình đã có nút nổi <b>✏️ Sửa chữ trực tiếp</b> — thầy bật nút đó rồi nhấp chuột vào bất kỳ chữ nào trên web để sửa tại chỗ, hoặc thêm cặp chữ cũ → chữ mới ngay bên dưới:
            </small>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 8 }}>
              <input
                value={newReplaceFrom}
                onChange={(e) => setNewReplaceFrom(e.target.value)}
                placeholder="Chữ gốc đang hiển thị trên web..."
              />
              <input
                value={newReplaceTo}
                onChange={(e) => setNewReplaceTo(e.target.value)}
                placeholder="Chữ mới thầy muốn đổi thành..."
              />
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  const k = newReplaceFrom.trim();
                  if (!k) return;
                  const curMap = { ...(uiDraft.customTextMap ?? {}), [k]: newReplaceTo };
                  setUiDraft({ ...uiDraft, customTextMap: curMap });
                  setNewReplaceFrom("");
                  setNewReplaceTo("");
                }}
              >
                + Thêm dòng đổi chữ
              </button>
            </div>

            {Object.keys(uiDraft.customTextMap ?? {}).length > 0 ? (
              <div style={{ display: "grid", gap: 6, maxHeight: 220, overflowY: "auto" }}>
                {Object.entries(uiDraft.customTextMap ?? {}).map(([origText, replacedText]) => (
                  <div
                    key={origText}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr auto",
                      gap: 8,
                      alignItems: "center",
                      fontSize: 12.5,
                      padding: "6px 10px",
                      borderRadius: 8,
                      background: "#ffffff",
                      border: "1px solid #cbd5e1",
                    }}
                  >
                    <span style={{ color: "#64748b", overflow: "hidden", textOverflow: "ellipsis" }}>{origText}</span>
                    <input
                      value={replacedText}
                      onChange={(e) =>
                        setUiDraft({
                          ...uiDraft,
                          customTextMap: { ...(uiDraft.customTextMap ?? {}), [origText]: e.target.value },
                        })
                      }
                    />
                    <button
                      type="button"
                      className="secondary"
                      style={{ color: "#dc2626", padding: "4px 8px", fontSize: 12 }}
                      onClick={() => {
                        const nextMap = { ...(uiDraft.customTextMap ?? {}) };
                        delete nextMap[origText];
                        setUiDraft({ ...uiDraft, customTextMap: nextMap });
                      }}
                    >
                      Khôi phục gốc
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          {/* SOẠN THẢO NỘI DUNG 5 TRANG CHÍNH SÁCH PHÁP LÝ (/chinh-sach/*) */}
          <div style={{ padding: 14, borderRadius: 14, border: "1px solid #cbd5e1", display: "grid", gap: 8 }}>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <strong style={{ fontSize: 14 }}>📜 Soạn thảo / Ghi đè nội dung 5 trang Chính sách (/chinh-sach/*)</strong>
              <select
                value={activePolicySlug}
                onChange={(e) => setActivePolicySlug(e.target.value)}
                style={{ fontWeight: 700, fontSize: 12.5 }}
              >
                {POLICY_PAGE_CATALOG_V36.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              rows={6}
              value={uiDraft.policyOverrides?.[activePolicySlug] ?? ""}
              onChange={(e) =>
                setUiDraft({
                  ...uiDraft,
                  policyOverrides: {
                    ...(uiDraft.policyOverrides ?? {}),
                    [activePolicySlug]: e.target.value,
                  },
                })
              }
              placeholder="Để trống nếu dùng bản chuẩn mặc định của hệ thống; hoặc gõ/dán toàn văn nội dung chính sách riêng của thầy vào đây..."
            />
          </div>

          {/* TÙY CHỈNH CSS GIAO DIỆN TOÀN TRANG (CHO PHÉP ẨN HOẶC ĐỔI MÀU/CỠ CHỮ BẤT KỲ KHỐI NÀO) */}
          <details style={{ fontSize: 13 }}>
            <summary style={{ cursor: "pointer", fontWeight: 800 }}>
              🎨 Tùy chỉnh CSS giao diện nâng cao (đổi cỡ chữ, màu sắc hoặc ẩn bất kỳ thành phần nào)
            </summary>
            <textarea
              rows={4}
              value={uiDraft.customCss ?? ""}
              onChange={(e) => setUiDraft({ ...uiDraft, customCss: e.target.value })}
              placeholder="/* VD: .site-footer { font-size: 15px; } */"
              style={{ width: "100%", marginTop: 8, fontFamily: "monospace", fontSize: 12.5 }}
            />
          </details>

          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button
              type="button"
              className="primary"
              onClick={async () => {
                await cmsFetch("save-ui-config", uiDraft as unknown as Record<string, unknown>);
                toast.success("Đã lưu toàn bộ chữ giao diện, trang chính sách & chế độ vận hành!");
                await refreshAll();
              }}
            >
              ✓ Lưu Toàn Bộ Nội Dung Toàn Website
            </button>
          </div>
        </div>
      ) : null}

      {/* ==================== TAB 7: DỌN TÊN & ẨN/HIỆN KHO ĐỀ THƯ VIỆN CÔNG KHAI ==================== */}
      {tab === "library" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 10 }}>
            <input
              value={libSearch}
              onChange={(e) => setLibSearch(e.target.value)}
              placeholder="Tìm đề trong Thư viện theo tên trường, sở, mã đề..."
              style={{ flex: "1 1 280px" }}
            />
            <button
              type="button"
              className="primary"
              onClick={async () => {
                const r = await cmsFetch<{ cleanedCount: number }>("clean-all-library-titles", {});
                toast.success(`Đã tự động làm sạch tên ${r.cleanedCount} đề trong Thư viện!`);
                await refreshAll();
              }}
            >
              ✨ Tự động làm sạch mã thừa toàn bộ tên đề
            </button>
          </div>

          <div style={{ maxHeight: 420, overflowY: "auto", display: "grid", gap: 8 }}>
            {filteredLibraryOnly.slice(0, 120).map((ex) => (
              <div
                key={ex.examId}
                style={{
                  padding: "10px 12px",
                  borderRadius: 12,
                  border: "1px solid rgba(148,163,184,0.28)",
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                  fontSize: 13,
                }}
              >
                <div>
                  <b>
                    #{ex.examId} · {ex.title}
                  </b>
                  <div style={{ fontSize: 12, opacity: 0.75 }}>
                    {ex.school ? `${ex.school} · ` : ""}
                    {ex.grade} · {ex.questionCount} câu ·{" "}
                    <b>{ex.visibility === "public" ? "Đang mở miễn phí ở Thư viện" : "Đang ẩn (Chỉ mở trong Gói trả phí)"}</b>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className="secondary"
                    style={{ fontSize: 12, padding: "5px 9px" }}
                    onClick={async () => {
                      const nextT = window.prompt("Sửa tên đề:", ex.title);
                      if (!nextT || !nextT.trim()) return;
                      await cmsFetch("update-library-exam", { examId: ex.examId, title: nextT.trim() });
                      toast.success("Đã cập nhật tên đề!");
                      await refreshAll();
                    }}
                  >
                    ✏️ Đổi tên
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    style={{ fontSize: 12, padding: "5px 9px" }}
                    onClick={async () => {
                      const nextVis = ex.visibility === "public" ? "private" : "public";
                      await cmsFetch("update-library-exam", { examId: ex.examId, visibility: nextVis });
                      toast.success(nextVis === "public" ? "Đã bật hiển thị công khai miễn phí!" : "Đã chuyển sang Riêng tư!");
                      await refreshAll();
                    }}
                  >
                    {ex.visibility === "public" ? "Ẩn sang Riêng tư" : "Mở Công khai"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* ==================== TAB 8: CẤP QUYỀN HỌC VIÊN · ĐƠN HÀNG · VOUCHER & PHỄU ==================== */}
      {tab === "orders" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div
            style={{
              padding: 16,
              borderRadius: 16,
              border: "2px solid #059669",
              background: "rgba(16,185,129,0.04)",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <h4 style={{ margin: 0, color: "#047857" }}>
              ⚡ Cấp Quyền Mở Khóa Gói Đề / Khóa Học / Combo Trực Tiếp Cho Học Sinh (Theo Email)
            </h4>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 8 }}>
              <input
                type="email"
                value={grantEmail}
                onChange={(e) => setGrantEmail(e.target.value)}
                placeholder="Email học sinh (VD: em@gmail.com) *"
              />
              <input
                value={grantName}
                onChange={(e) => setGrantName(e.target.value)}
                placeholder="Họ tên học sinh (tùy chọn)"
              />
              <select value={grantTarget} onChange={(e) => setGrantTarget(e.target.value)}>
                <optgroup label="Gói Luyện Đề & Khóa Học">
                  {(bootQuery.data?.courses ?? []).map((c) => (
                    <option key={`c-${c.id}`} value={`course:${c.id}`}>
                      Gói #{c.id}: {c.title}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Gói Combo Lộ Trình">
                  {(bootQuery.data?.bundles ?? []).map((b) => (
                    <option key={`b-${b.id}`} value={`bundle:${b.id}`}>
                      Combo #{b.id}: {b.title}
                    </option>
                  ))}
                </optgroup>
              </select>
              <select value={grantTier} onChange={(e) => setGrantTier(e.target.value as "advanced" | "basic")}>
                <option value="advanced">Mở trọn gói Nâng cao (+SBT / Trọn bộ đề)</option>
                <option value="basic">Mở tầng Cơ bản SGK</option>
              </select>
              <button
                type="button"
                className="primary"
                style={{ background: "#059669" }}
                onClick={async () => {
                  const [kind, idStr] = grantTarget.split(":");
                  const res = await cmsFetch<{
                    email: string;
                    grantedCoursesCount: number;
                    issuedAccessCode: string | null;
                  }>("grant-student-access", {
                    email: grantEmail,
                    name: grantName,
                    courseId: kind === "course" ? Number(idStr) : 0,
                    bundleId: kind === "bundle" ? Number(idStr) : 0,
                    tier: grantTier,
                  });
                  toast.success(`Đã mở khóa ${res.grantedCoursesCount} gói cho ${res.email}!`);
                  setLastIssuedCodeMsg(
                    res.issuedAccessCode
                      ? `Đã tạo tài khoản mới cho ${res.email} (Mã đăng nhập dự phòng: ${res.issuedAccessCode}).`
                      : `Đã cấp quyền thành công vào tài khoản hiện có của ${res.email}.`,
                  );
                  setGrantEmail("");
                  setGrantName("");
                  await refreshAll();
                }}
              >
                ⚡ Mở Khóa Ngay
              </button>
            </div>
            {lastIssuedCodeMsg ? (
              <div style={{ padding: "8px 12px", borderRadius: 10, background: "#ecfdf5", color: "#047857", fontSize: 12.5, fontWeight: 700 }}>
                ✓ {lastIssuedCodeMsg}
              </div>
            ) : null}

            {(bootQuery.data?.recentEnrollments.length ?? 0) > 0 ? (
              <details style={{ marginTop: 4 }}>
                <summary style={{ cursor: "pointer", fontSize: 12.5, fontWeight: 800 }}>
                  Xem danh sách {bootQuery.data!.recentEnrollments.length} quyền truy cập gần đây (có nút Thu hồi)
                </summary>
                <div style={{ maxHeight: 220, overflowY: "auto", display: "grid", gap: 6, marginTop: 8 }}>
                  {bootQuery.data!.recentEnrollments.map((enr) => (
                    <div
                      key={enr.enrollment_id}
                      style={{
                        padding: "6px 10px",
                        borderRadius: 8,
                        border: "1px solid rgba(148,163,184,0.25)",
                        display: "flex",
                        flexWrap: "wrap",
                        justifyContent: "space-between",
                        alignItems: "center",
                        fontSize: 12,
                      }}
                    >
                      <span>
                        <b>{enr.student_email || enr.student_name}</b> &rarr; {enr.course_title} ({enr.enrolled_tier})
                      </span>
                      <button
                        type="button"
                        className="secondary"
                        style={{ fontSize: 11, padding: "2px 8px", color: "#dc2626" }}
                        onClick={async () => {
                          if (!window.confirm(`Thu hồi quyền gói "${enr.course_title}" của ${enr.student_email}?`)) return;
                          await cmsFetch("revoke-enrollment", { enrollmentId: enr.enrollment_id });
                          toast.success("Đã thu hồi quyền truy cập.");
                          await refreshAll();
                        }}
                      >
                        Thu hồi
                      </button>
                    </div>
                  ))}
                </div>
              </details>
            ) : null}
          </div>

          <AdminRevenueAndOrdersCard />

          <div style={{ padding: 16, borderRadius: 14, border: "1px solid rgba(148,163,184,0.3)" }}>
            <h4 style={{ margin: "0 0 10px" }}>🎟️ Tạo &amp; Quản Lý Mã Giảm Giá (Voucher)</h4>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 8 }}>
              <input
                value={promoCode}
                onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                placeholder="Mã (VD: THAYDONG10)"
              />
              <input
                value={promoLabel}
                onChange={(e) => setPromoLabel(e.target.value)}
                placeholder="Mô tả ngắn"
              />
              <input
                type="number"
                value={promoPct}
                onChange={(e) => setPromoPct(e.target.value)}
                placeholder="% giảm (VD: 10)"
              />
              <button
                type="button"
                className="primary"
                disabled={!promoCode.trim()}
                onClick={async () => {
                  await api.upsertPromoCodeAdmin({
                    code: promoCode.trim(),
                    label: promoLabel.trim(),
                    discountKind: "percent",
                    discountValue: Number(promoPct) || 10,
                    rewardTeacherCredits: 0,
                    enabled: true,
                  });
                  toast.success(`Đã lưu mã giảm giá ${promoCode}!`);
                  setPromoCode("");
                  await refreshAll();
                }}
              >
                + Lưu Mã Giảm Giá
              </button>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
              {(bootQuery.data?.promos ?? []).map((p) => (
                <span
                  key={p.code}
                  className="sr-badge sr-badge-blue"
                  style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "5px 10px" }}
                >
                  <b>{p.code}</b> (-{p.discount_value}% · đã dùng {p.used_count})
                  <button
                    type="button"
                    onClick={async () => {
                      await cmsFetch("delete-promo", { code: p.code });
                      toast.success(`Đã xóa mã ${p.code}`);
                      await refreshAll();
                    }}
                    style={{ border: 0, background: "transparent", color: "#dc2626", fontWeight: 900, cursor: "pointer" }}
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div style={{ padding: 16, borderRadius: 14, border: "1px solid rgba(148,163,184,0.3)" }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <h4 style={{ margin: 0 }}>📣 Phễu Học Sinh Nhận Nhắc Lịch Mở Cổng Thi (Lead Funnel)</h4>
              {alertFunnel.data?.csvContent ? (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    const blob = new Blob([alertFunnel.data!.csvContent], { type: "text/csv;charset=utf-8;" });
                    const u = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = u;
                    a.download = `pheu-hoc-sinh-nhac-lich-thi-${new Date().toISOString().slice(0, 10)}.csv`;
                    a.click();
                    URL.revokeObjectURL(u);
                  }}
                >
                  Tải danh sách CSV ({alertFunnel.data.totalActive} học sinh)
                </button>
              ) : null}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8, marginTop: 10 }}>
              <select
                value={broadcastExam}
                onChange={(e) => setBroadcastExam(e.target.value as "hsca" | "vact" | "sat" | "tot_nghiep")}
              >
                <option value="vact">Tệp theo dõi V-ACT (ĐHQG-HCM)</option>
                <option value="hsca">Tệp theo dõi H-SCA (ĐHSP TP.HCM)</option>
                <option value="sat">Tệp theo dõi Digital SAT</option>
                <option value="tot_nghiep">Tệp theo dõi Tốt nghiệp THPT</option>
              </select>
              <input
                value={broadcastHeadline}
                onChange={(e) => setBroadcastHeadline(e.target.value)}
                placeholder="Tiêu đề thông báo"
              />
              <input
                value={broadcastBody}
                onChange={(e) => setBroadcastBody(e.target.value)}
                placeholder="Nội dung ngắn gửi học sinh"
              />
              <button
                type="button"
                className="primary"
                disabled={!broadcastHeadline.trim() || !broadcastBody.trim()}
                onClick={async () => {
                  const fn = (
                    api as unknown as {
                      sendShowroomExamAlertBroadcast?: (args: {
                        examKind: string;
                        headline: string;
                        bodyText: string;
                      }) => Promise<{ sentCount?: number }>;
                    }
                  ).sendShowroomExamAlertBroadcast;
                  if (fn) {
                    const r = await fn({
                      examKind: broadcastExam,
                      headline: broadcastHeadline.trim(),
                      bodyText: broadcastBody.trim(),
                    });
                    toast.success(`Đã gửi thông báo nhắc lịch tới ${r?.sentCount ?? 0} học sinh!`);
                    setBroadcastHeadline("");
                    setBroadcastBody("");
                  }
                }}
              >
                Gửi Email Nhắc Lịch
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ===== THANH NỔI CHỦ SỞ HỮU Ở MỌI TRANG: QUẢN TRỊ TOÀN TRANG + ✏️ BẤM SỬA CHỮ TRỰC TIẾP TRÊN GIAO DIỆN =====
export function OwnerFloatingStudioDockV35() {
  const queryClient = useQueryClient();
  const uiConfigQuery = useStorefrontUiConfigV35();
  const [open, setOpen] = useState(false);
  const [liveEditMode, setLiveEditMode] = useState(false);
  const [liveEditTarget, setLiveEditTarget] = useState<{ origKey: string; currentVal: string } | null>(null);
  const [pendingCount, setPendingCount] = useState<number | null>(null);
  const [savingText, setSavingText] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch("/api/docx-shuffle/admin/showroom-orders", { credentials: "include" })
      .then(async (r) => {
        if (!r.ok) return null;
        return (await r.json()) as { pendingCount?: number };
      })
      .then((d) => {
        if (alive && d) setPendingCount(Number(d.pendingCount ?? 0));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [open]);

  // Chế độ ✏️ Sửa chữ trực tiếp: rê chuột sáng khung, nhấp chuột mở ô đổi chữ ngay tại chỗ!
  useEffect(() => {
    if (!liveEditMode || typeof document === "undefined") return;

    const st = document.createElement("style");
    st.id = "ht-v36-live-edit-cursor";
    st.textContent = `
      body *:not([data-ht-admin-no-replace="1"] *):hover {
        outline: 1.5px dashed rgba(245, 158, 11, 0.75);
        outline-offset: 2px;
      }
    `;
    document.head.appendChild(st);

    const onClickCapture = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target) return;
      if (target.closest("[data-ht-admin-no-replace='1']")) return;
      if (target.closest(".katex")) return;
      const tag = target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "IMG" || tag === "SVG" || tag === "PATH") {
        return;
      }

      const origKey = lookupOriginalLeafTextForElementV36(target);
      if (!origKey || origKey.length < 2 || origKey.length > 360) return;

      ev.preventDefault();
      ev.stopPropagation();
      const existingMapped = uiConfigQuery.data?.customTextMap?.[origKey];
      setLiveEditTarget({
        origKey,
        currentVal: existingMapped !== undefined ? existingMapped : origKey,
      });
    };

    document.addEventListener("click", onClickCapture, true);
    return () => {
      document.removeEventListener("click", onClickCapture, true);
      st.remove();
    };
  }, [liveEditMode, uiConfigQuery.data?.customTextMap]);

  if (pendingCount === null) return null;

  return (
    <div data-ht-admin-no-replace="1">
      <div
        style={{
          position: "fixed",
          left: 14,
          bottom: 14,
          zIndex: 1150,
          display: "flex",
          flexWrap: "wrap",
          gap: 8,
          alignItems: "center",
        }}
      >
        <button
          type="button"
          onClick={() => setOpen(true)}
          style={{
            border: "1.5px solid #34d399",
            background: "linear-gradient(135deg, #0f172a, #065f46)",
            color: "#ffffff",
            borderRadius: 999,
            padding: "10px 16px",
            fontWeight: 900,
            fontSize: 12.5,
            boxShadow: "0 10px 28px rgba(15,23,42,0.32)",
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <span>🛠️ Quản Trị Toàn Trang</span>
          {pendingCount > 0 ? (
            <span
              style={{
                background: "#fbbf24",
                color: "#0f172a",
                borderRadius: 999,
                padding: "2px 7px",
                fontSize: 11,
                fontWeight: 900,
              }}
            >
              {pendingCount} đơn chờ
            </span>
          ) : null}
        </button>

        <button
          type="button"
          onClick={() => {
            const next = !liveEditMode;
            setLiveEditMode(next);
            if (next) {
              toast.info("✏️ Đã bật Sửa chữ trực tiếp: Nhấp vào bất kỳ dòng chữ nào trên trang để đổi ngay!");
            }
          }}
          style={{
            border: liveEditMode ? "2px solid #fbbf24" : "1.5px solid #93c5fd",
            background: liveEditMode ? "#d97706" : "#1e3a8a",
            color: "#ffffff",
            borderRadius: 999,
            padding: "10px 15px",
            fontWeight: 900,
            fontSize: 12.5,
            boxShadow: "0 10px 24px rgba(15,23,42,0.28)",
            cursor: "pointer",
          }}
        >
          {liveEditMode ? "✏️ ĐANG BẬT SỬA CHỮ (Bấm để tắt)" : "✏️ Sửa chữ trực tiếp"}
        </button>
      </div>

      {/* Hộp thoại đổi chữ ngay tại chỗ khi thầy Đông nhấp chuột vào bất kỳ chữ nào trên web */}
      {liveEditTarget ? (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLiveEditTarget(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1400,
            background: "rgba(15,23,42,0.55)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "min(540px, 100%)",
              background: "#ffffff",
              color: "#0f172a",
              borderRadius: 18,
              padding: 22,
              boxShadow: "0 25px 60px rgba(15,23,42,0.38)",
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            <strong style={{ fontSize: 16.5, color: "#1d4ed8" }}>✏️ Đổi nội dung chữ hiển thị trực tiếp</strong>
            <div style={{ fontSize: 12.5, color: "#64748b", background: "#f8fafc", padding: "8px 10px", borderRadius: 8 }}>
              Chữ gốc: <b>{liveEditTarget.origKey}</b>
            </div>
            <textarea
              rows={3}
              value={liveEditTarget.currentVal}
              onChange={(e) => setLiveEditTarget({ ...liveEditTarget, currentVal: e.target.value })}
              style={{ fontSize: 15.5, padding: "10px 12px", background: "#ffffff", color: "#0f172a" }}
              autoFocus
            />
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="secondary"
                style={{ color: "#dc2626", fontSize: 13 }}
                disabled={savingText}
                onClick={async () => {
                  setSavingText(true);
                  try {
                    const nextMap = { ...(uiConfigQuery.data?.customTextMap ?? {}) };
                    delete nextMap[liveEditTarget.origKey];
                    await cmsFetch("save-ui-config", { customTextMap: nextMap });
                    await queryClient.invalidateQueries({ queryKey: ["showroom-ui-config-v35"] });
                    await queryClient.invalidateQueries({ queryKey: ["owner-cms-bootstrap-v35"] });
                    applyCustomTextMapSafelyToDomV36(nextMap);
                    toast.success("Đã khôi phục lại chữ gốc!");
                    setLiveEditTarget(null);
                  } finally {
                    setSavingText(false);
                  }
                }}
              >
                Khôi phục chữ gốc
              </button>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="secondary" onClick={() => setLiveEditTarget(null)}>
                  Hủy
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={savingText}
                  onClick={async () => {
                    setSavingText(true);
                    try {
                      const nextMap = {
                        ...(uiConfigQuery.data?.customTextMap ?? {}),
                        [liveEditTarget.origKey]: liveEditTarget.currentVal,
                      };
                      await cmsFetch("save-ui-config", { customTextMap: nextMap });
                      await queryClient.invalidateQueries({ queryKey: ["showroom-ui-config-v35"] });
                      await queryClient.invalidateQueries({ queryKey: ["owner-cms-bootstrap-v35"] });
                      applyCustomTextMapSafelyToDomV36(nextMap);
                      toast.success("Đã đổi chữ & lưu vĩnh viễn!");
                      setLiveEditTarget(null);
                    } finally {
                      setSavingText(false);
                    }
                  }}
                >
                  {savingText ? "Đang lưu…" : "✓ Lưu Đổi Chữ Ngay"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1300,
            background: "rgba(15,23,42,0.68)",
            backdropFilter: "blur(4px)",
            padding: "16px 12px",
            overflowY: "auto",
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "center",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              margin: "auto",
              width: "min(1120px, 100%)",
              background: "var(--surface, #ffffff)",
              color: "var(--text, #0f172a)",
              borderRadius: 22,
              padding: 20,
              boxShadow: "0 25px 65px rgba(15,23,42,0.4)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 8 }}>
              <button type="button" className="secondary" onClick={() => setOpen(false)}>
                ✕ Đóng cửa sổ Quản trị
              </button>
            </div>
            <AdminSovereignStudioV35 />
          </div>
        </div>
      ) : null}
    </div>
  );
}
