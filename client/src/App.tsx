import { Component, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ChangeEvent, type ErrorInfo, type FormEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fileToBase64, SafeAreaTopScrim } from "./standalone/client-shim";
import { initChunkRecoveryLifecycle, lazyWithChunkRecovery } from "./lazyWithChunkRecovery";
import { api, getTeacherToken, setTeacherToken, type ApiResponse } from "./api";
import { closeHistoryDetail, pushHistoryDetail, readHistoryDetail } from "./historyState";
import type { BankTab } from "./QuestionBank";
import {
  LEGAL_POLICY_LINKS,
  LegalFooter,
  PersonalDataConsentCheckbox,
  REVIEW_BLOCK_FALLBACK_MESSAGE,
  usePublicComplianceConfig,
  type LegalPolicySlug,
} from "./LegalFooter";
import { StudentPlusModal, openStudentPlusModal, studentPlusBadgeLabel, useStudentPlusStatus } from "./StudentPlusModal";
import { CasioDrawer, CasioOpenButton, useCasioEnabled } from "./CasioDrawer";
import {
  consumeShareReturnTo,
  parseSharedFrameRoute,
  saveShareReturnTo,
} from "./sharedFrameRoute";
import {
  LegalPolicyPageWithOwnerOverrideV36,
  useOwnerPendingShowroomOrdersCountV35,
  useStorefrontUiConfigV35,
} from "./storefrontUiConfigV35";
import "./uxRound2Overrides.css";
import "./casioHeaderOffsetSync";
import "./casioAndScrollbarFix.css";
import { getNearestSchoolExamTerm } from "./examDates";
import {
  clearPendingQuickAskDraft,
  readPendingQuickAskDraft,
  type QuickAskDraftContext,
} from "./quickAskDraft";
import { RegisterStepper, StudentIntakeStep2 } from "./StudentIntake";
import { ProvinceSelect, SchoolCombobox, schoolOptionsFor, catalogSchoolNames, DEFAULT_PROVINCE } from "./schoolCatalogUi";
import { FloatingBackButton } from "./FloatingBack";
import { useEscapeDismiss } from "./useEscapeDismiss";
import {
  DEFAULT_DYNAMIC_EXAM_CARDS,
  EditableSiteBlock,
  OwnerSiteBlocksVisibilityDrawer,
  parseExamCardsFromBlocks,
  SITE_ADMIN_EDITABLE_KEYS,
  SITE_BLOCK_LABELS,
  siteApi,
  siteBlockInfo,
  SiteSection,
  useSiteContent,
  type DynamicExamCard,
  type SiteBlock,
  type SiteBlockKey,
  type SiteNewsAdminItem,
} from "./SiteBlocks";
import LearningTree, { courseGradeCode } from "./LearningTree";
import { resolveBuyPanelState } from "./buyFlow";
import { isNativeApp, shouldShowInAppBackButton } from "./nativeApp";
import { QrCodeImage } from "./QrCode";
import { registerStudentPushToken } from "./pushNotifications";
import { MAX_VIDEO_BYTES, uploadVideoFile, VIDEO_FORMAT_MESSAGE, VIDEO_TOO_BIG_MESSAGE } from "./videoUpload";
import { BASIC_CLASS_PRESETS, bankGradeForClass, ClassSelect, isExamPrepClass, mergeClassOptions, OTHER_CLASS_VALUE } from "./ClassSelect";
import { OtpSixDigitsInput } from "./OtpSixDigitsInput";
import { MathText, renderMathToHtmlString, stripDuplicateOptionLabel } from "./MathText";
import { ColorThemePicker } from "./ColorTheme";
import { syncAccountTheme, ThemeToggle } from "./ThemeToggle";
import { formatActionError, toast } from "./Toast";
import trangNguyenChao from "./avatars/trang-nguyen-chao.webp";
import trangNguyenCho from "./avatars/trang-nguyen-cho.webp";
import trangNguyenLamViec from "./avatars/trang-nguyen-lam-viec.webp";

// W6-1 & W6-2 (R41-050..054): Tách động các phân hệ nặng qua lazyWithChunkRecovery
initChunkRecoveryLifecycle();

function parseLegalPolicySlug(pathname: string): LegalPolicySlug | null {
  const clean = pathname.replace(/\/+$/, "");
  if (clean === "/chinh-sach" || clean === "/bao-mat" || clean === "/quyen-rieng-tu") {
    return "bao-mat-du-lieu";
  }
  const match = /^\/chinh-sach\/([a-z0-9-]+)$/i.exec(clean);
  if (!match) return null;
  const candidate = match[1]?.toLowerCase() ?? "";
  if (candidate === "bao-ve-du-lieu-ca-nhan" || candidate === "bao-mat-du-lieu") {
    return "bao-mat-du-lieu";
  }
  const hit = LEGAL_POLICY_LINKS.find((item) => item.slug === candidate);
  return hit ? hit.slug : null;
}

function parseDedicatedCheckoutRouteV36(pathname: string): string | null {
  const clean = (pathname || "").replace(/\/+$/, "");
  const m = /^\/thanh-toan\/([A-Za-z0-9_-]{3,40})$/i.exec(clean);
  return m?.[1] ? m[1].toUpperCase() : null;
}

function parseExamLinkToken(): string {
  try {
    const match = window.location.pathname.match(/^\/thi\/([A-Za-z0-9_-]+)\/?$/);
    return match?.[1] ?? "";
  } catch {
    return "";
  }
}

const PublicExamPage = lazyWithChunkRecovery(
  () => import("./ExamLink").then((m) => ({ default: m.PublicExamPage })),
  "Phòng thi trực tuyến",
);
const StorefrontShowcase = lazyWithChunkRecovery(
  () => import("./StorefrontShowcase").then((m) => ({ default: m.StorefrontShowcase })),
  "Mặt tiền khóa học",
);
const CourseCommercialWorkspacePanel = lazyWithChunkRecovery(
  () => import("./StorefrontShowcase").then((m) => ({ default: m.CourseCommercialWorkspacePanel })),
  "Quản lý thương mại khóa học",
);
const StudentTodayTab = lazyWithChunkRecovery(
  () => import("./StudentThreeTabs").then((m) => ({ default: m.StudentTodayTab })),
  "Hôm nay",
);
const StudentClassroomTab = lazyWithChunkRecovery(
  () => import("./StudentThreeTabs").then((m) => ({ default: m.StudentClassroomTab })),
  "Trên lớp",
);
const StudentReviewTab = lazyWithChunkRecovery(
  () => import("./StudentThreeTabs").then((m) => ({ default: m.StudentReviewTab })),
  "Ôn tập",
);
const QuickAskTab = lazyWithChunkRecovery(
  () => import("./QuickAskTab").then((m) => ({ default: m.QuickAskTab })),
  "Hỏi liền",
);
const PublicQuestionVideoSeoPageV52 = lazyWithChunkRecovery(
  () => import("./GrowthFlywheelV52").then((m) => ({ default: m.PublicQuestionVideoSeoPageV52 })),
  "Trang bài giải Video 1080p",
);
const PublicClassmateDuelPageV52 = lazyWithChunkRecovery(
  () => import("./GrowthFlywheelV52").then((m) => ({ default: m.PublicClassmateDuelPageV52 })),
  "Phòng thách đấu tốc độ",
);
const PublicBluebookGraphingCalcPageV53 = lazyWithChunkRecovery(
  () => import("./UnifiedGrowthV53").then((m) => ({ default: m.PublicBluebookGraphingCalcPageV53 })),
  "Máy tính đồ thị Digital SAT Bluebook",
);
const PublicTeacherExamQrUnlockPageV53 = lazyWithChunkRecovery(
  () => import("./UnifiedGrowthV53").then((m) => ({ default: m.PublicTeacherExamQrUnlockPageV53 })),
  "Phiếu QR Đáp án & Video giải hẹn giờ",
);
const PublicDuoSplitPayMatchPageV53 = lazyWithChunkRecovery(
  () => import("./UnifiedGrowthV53").then((m) => ({ default: m.PublicDuoSplitPayMatchPageV53 })),
  "Ghép Gói Đôi bạn cùng lớp 24h",
);
const PublicParentDiagnosticReportPageV53 = lazyWithChunkRecovery(
  () => import("./UnifiedGrowthV53").then((m) => ({ default: m.PublicParentDiagnosticReportPageV53 })),
  "Phiếu Báo cáo Năng lực gửi Phụ huynh",
);
const SharedFrameView = lazyWithChunkRecovery(
  () => import("./SharedFrameView").then((m) => ({ default: m.SharedFrameView })),
  "Khung nội dung chia sẻ",
);
const StorefrontCasioShowcase = lazyWithChunkRecovery(
  () => import("./StorefrontCasioShowcase").then((m) => ({ default: m.StorefrontCasioShowcase })),
  "Trình diễn bấm máy",
);
const MasteryChallenge = lazyWithChunkRecovery(
  () => import("./MasteryChallenge").then((m) => ({ default: m.MasteryChallenge })),
  "Thử thách làm chủ",
);
const AdaptiveWrongHelp = lazyWithChunkRecovery(
  () => import("./AdaptiveWrongHelp").then((m) => ({ default: m.AdaptiveWrongHelp })),
  "Phân tích lỗi sai",
);
const SolutionStepTutor = lazyWithChunkRecovery(
  () => import("./SolutionStepTutor").then((m) => ({ default: m.SolutionStepTutor })),
  "Trợ giảng hỏi sâu",
);
const VideoStepTutorTrigger = lazyWithChunkRecovery(
  () => import("./SolutionStepTutor").then((m) => ({ default: m.VideoStepTutorTrigger })),
  "Hỏi sâu video",
);
const StudentCommitmentGate = lazyWithChunkRecovery(
  () => import("./StudentCommitmentGate").then((m) => ({ default: m.StudentCommitmentGate })),
  "Cam kết mục tiêu học tập",
);
const StudentExamDateModal = lazyWithChunkRecovery(
  () => import("./StudentCommitmentGate").then((m) => ({ default: m.StudentExamDateModal })),
  "Cập nhật ngày thi",
);
const HeatMap = lazyWithChunkRecovery(
  () => import("./HeatMap").then((m) => ({ default: m.HeatMap })),
  "Bản đồ kiến thức",
);
const ExamCountdown = lazyWithChunkRecovery(
  () => import("./ExamCountdown"),
  "Đếm ngược kỳ thi",
);
const LibraryStats = lazyWithChunkRecovery(
  () => import("./LibraryStats"),
  "Thống kê kho đề",
);
const StudentFeedbackButton = lazyWithChunkRecovery(
  () => import("./StudentFeedbackModal").then((m) => ({ default: m.StudentFeedbackButton })),
  "Báo lỗi & góp ý",
);

const QuestionBank = lazyWithChunkRecovery(
  () => import("./QuestionBank").then((m) => ({ default: m.QuestionBank })),
  "Ngân hàng câu hỏi & Đề thi",
);
const BillingAdminCenter = lazyWithChunkRecovery(
  () => import("./BillingAdminCenter").then((m) => ({ default: m.BillingAdminCenter })),
  "Quản trị Thu phí",
);
const AdminSovereignStudioV35 = lazyWithChunkRecovery(
  () => import("./AdminSovereignStudioV35").then((m) => ({ default: m.AdminSovereignStudioV35 })),
  "Quản Trị Toàn Trang",
);
const OwnerStudioModalDialogV35 = lazyWithChunkRecovery(
  () => import("./AdminSovereignStudioV35").then((m) => ({ default: m.OwnerStudioModalDialogV35 })),
  "Cửa sổ Quản trị",
);
const DocxShufflePanel = lazyWithChunkRecovery(
  () => import("./DocxShufflePanel").then((m) => ({ default: m.DocxShufflePanel })),
  "Trộn đề Word & LaTeX",
);
const DigitalSatBluebookPlayer = lazyWithChunkRecovery(
  () => import("./DigitalSatBluebookPlayer").then((m) => ({ default: m.DigitalSatBluebookPlayer })),
  "Phòng thi Digital SAT",
);
const TeacherScoresDashboard = lazyWithChunkRecovery(
  () => import("./TeacherScoresDashboard").then((m) => ({ default: m.TeacherScoresDashboard })),
  "Bảng điểm học sinh",
);
const PublicPricingPage = lazyWithChunkRecovery(
  () => import("./PublicPricingPage").then((m) => ({ default: m.PublicPricingPage })),
  "Bảng giá dịch vụ",
);
const LegalPolicyPage = lazyWithChunkRecovery(
  () => import("./LegalPolicyPages").then((m) => ({ default: m.LegalPolicyPage })),
  "Chính sách pháp lý",
);
const CasioPracticeLab = lazyWithChunkRecovery(
  () => import("./CasioPracticeLab").then((m) => ({ default: m.CasioPracticeLab })),
  "Phòng bấm máy",
);
const PublicLibraryShowcase = lazyWithChunkRecovery(
  () => import("./PublicLibraryShowcase").then((m) => ({ default: m.PublicLibraryShowcase })),
  "Thư viện đề thi chuẩn",
);
const LessonStudyPlayer = lazyWithChunkRecovery(
  () => import("./LessonStudyPlayer").then((m) => ({ default: m.LessonStudyPlayer })),
  "Phòng học 4 bước",
);
const StudentVideoFeed = lazyWithChunkRecovery(
  () => import("./StudentVideoFeed").then((m) => ({ default: m.StudentVideoFeed })),
  "Kho video ngắn",
);
const PaperScanPanel = lazyWithChunkRecovery(
  () => import("./PaperScanPanel").then((m) => ({ default: m.PaperScanPanel })),
  "Chấm bài qua ảnh",
);
const DedicatedOrderCheckoutPageV36 = lazyWithChunkRecovery(
  () => import("./CheckoutSepayV34").then((m) => ({ default: m.DedicatedOrderCheckoutPageV36 })),
  "Trang thanh toán",
);
const InlineClassroomVietQrPanelV43 = lazyWithChunkRecovery(
  () => import("./CheckoutSepayV34").then((m) => ({ default: m.InlineClassroomVietQrPanelV43 })),
  "Thanh toán VietQR khóa học",
);
const OfflineClassAccessPanel = lazyWithChunkRecovery(
  () => import("./OfflineClassAccessPanel").then((m) => ({ default: m.OfflineClassAccessPanel })),
  "Cấp quyền lớp học thêm",
);
const AdminFeedbackPanel = lazyWithChunkRecovery(
  () => import("./StudentFeedbackModal").then((m) => ({ default: m.AdminFeedbackPanel })),
  "Quản lý góp ý",
);
const WeakTopicChartLazy = lazyWithChunkRecovery(
  () => import("./AnalyticsCharts").then((m) => ({ default: m.WeakTopicChartInner })),
  "Biểu đồ chủ đề yếu",
);
const StudentRadarLazy = lazyWithChunkRecovery(
  () => import("./AnalyticsCharts").then((m) => ({ default: m.StudentRadarInner })),
  "Biểu đồ năng lực",
);
const AiSettingsViewLazy = lazyWithChunkRecovery(
  () => import("./AiSettingsView").then((m) => ({ default: m.AiSettingsView })),
  "Cài đặt AI",
);

function LazySlot({ children }: { children: ReactNode }) {
  return <Suspense fallback={<div className="loading">Đang tải…</div>}>{children}</Suspense>;
}

class FocusModeErrorBoundaryInnerV5 extends Component<
  { onExit?: () => void; children: ReactNode },
  { caughtError: Error | null }
> {
  override state: { caughtError: Error | null } = { caughtError: null };

  static getDerivedStateFromError(error: Error): { caughtError: Error } {
    return { caughtError: error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    try {
      console.error("[FocusModeErrorBoundaryV5]", error, info?.componentStack);
    } catch {}
  }

  override render(): ReactNode {
    if (this.state.caughtError) {
      return (
        <div
          role="alert"
          style={{
            maxWidth: 640,
            margin: "24px auto",
            padding: "20px 22px",
            borderRadius: 16,
            background: "#ffffff",
            border: "1.5px solid #cbd5e1",
            boxShadow: "0 10px 28px rgba(15,23,42,0.08)",
            display: "grid",
            gap: 12,
          }}
        >
          <strong style={{ fontSize: 16.5, color: "#0f172a" }}>
            Phòng học Focus Mode vừa cần đồng bộ lại phiên hiển thị
          </strong>
          <span style={{ fontSize: 14, color: "#475569", lineHeight: 1.55 }}>
            Trình duyệt vừa gặp gián đoạn khi dựng khung bài giảng. Em bấm <b>Thử mở lại</b> hoặc <b>Quay lại Sảnh Trên lớp</b> nhé.
          </span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            <button
              type="button"
              className="primary"
              onClick={() => this.setState({ caughtError: null })}
            >
              🔄 Thử mở lại Phòng học
            </button>
            {this.props.onExit ? (
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  this.setState({ caughtError: null });
                  this.props.onExit?.();
                }}
              >
                ← Quay lại Sảnh Trên lớp
              </button>
            ) : null}
            <button
              type="button"
              className="secondary"
              onClick={() => window.location.reload()}
            >
              Tải lại trang mới nhất
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function FocusModeSafeBoundaryV5({
  onExit,
  children,
}: {
  onExit?: () => void;
  children: ReactNode;
}) {
  return (
    <FocusModeErrorBoundaryInnerV5 onExit={onExit}>
      <Suspense
        fallback={
          <div style={{ display: "grid", gap: 10, padding: "8px 4px" }}>
            {onExit ? (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 12px", borderRadius: 12, background: "#0f241d", color: "#fff" }}>
                <button
                  type="button"
                  onClick={onExit}
                  style={{ height: 34, padding: "0 12px", borderRadius: 9, border: "1px solid rgba(255,255,255,0.22)", background: "rgba(255,255,255,0.12)", color: "#fff", fontWeight: 800, fontSize: 12.5, cursor: "pointer" }}
                >
                  ← Quay lại Sảnh Trên lớp
                </button>
                <span style={{ fontSize: 12.5, fontWeight: 700 }}>Đang tải Phòng học Focus Mode…</span>
              </div>
            ) : null}
            <div className="loading">Đang mở Phòng học 4 bước…</div>
          </div>
        }
      >
        {children}
      </Suspense>
    </FocusModeErrorBoundaryInnerV5>
  );
}

// W6-5 (R41-058): Điều hướng SPA tức thì cho các liên kết nội bộ Mặt tiền, giữ nguyên Ctrl/Cmd+Click mở tab mới.
function navigateSpaPath(nextPath: string): void {
  try {
    window.history.pushState({}, "", nextPath);
    window.dispatchEvent(new PopStateEvent("popstate"));
    const root = document.querySelector<HTMLElement>("[data-generated-space-root]");
    if (root) root.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  } catch {
    window.location.assign(nextPath);
  }
}

function handleSpaAnchorClick(e: ReactMouseEvent<HTMLAnchorElement>, path: string): void {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
  e.preventDefault();
  navigateSpaPath(path);
}

type Workspace = ApiResponse<typeof api, "getWorkspace">;
type CourseSummary = Workspace["courses"][number];
type CourseDetail = ApiResponse<typeof api, "getCourse">;
type Lesson = CourseDetail["lessons"][number];
type StudentDashboardData = ApiResponse<typeof api, "getStudentDashboard">;
type PhotoAnalysis = ApiResponse<typeof api, "analyzeWorksheetPhoto">["analysis"];

// Đợt 2 (05/12, theo chỉ đạo Alpha): bỏ "overview" (Tổng quan) và
// "catalog" (Xem trang học) khỏi phía giáo viên — giáo viên vào thẳng
// Ma trận, còn "students" giữ nguyên giá trị để history/back và các chỗ
// gọi pickTeacherSection("students") không đổi (xem khung "Lớp học" gộp).
// Mục 7 (05/12): "sales" (Khóa học) là tab đầu tiên ở khung trái
// và bottom nav, cho MỌI giáo viên — trước đây nó nằm bên trong khung
// nhìn Khóa học ("studio-sales"), trong sheet "Thêm" ở bottom nav,
// rồi trong panel hồ sơ/avatar (đợt tái cấu trúc 05/12), rồi chỉ chủ
// sở hữu (05/12 tối) — Alpha chỉ ra anh chưa từng nói chỉ chủ sở hữu
// mới được bán, nên mở cho mọi giáo viên từ 05/12.
// Gộp nav (05/12, theo chỉ đạo mới của Alpha): "matrices" là MỘT mục
// "Đề" — 4 tab con (Ma trận · Đề đã tạo · Thư viện đề · Nhập đề)
// do QuestionBank variant "exams" render; "exams" không còn là section
// hợp lệ — chỉ còn trong legacyTeacherSection để map giá trị cũ đã lưu.
// "teacher-videos" là mục Video của giáo viên (không dùng "videos" để
// khỏi đụng StudentSection "videos" của HS); "bank-import",
// "bank-consistency", "bank-videos", "library" cũng chỉ còn trong
// legacyTeacherSection.
type TeacherSection ="docx-shuffle" |  "studio" | "bank-lessons" | "bank-questions" | "matrices" | "teacher-videos" | "students" | "storefront" | "ai-settings" | "teachers" | "sales" | "scores" | "feedback";

const bankTabForSection = (section: TeacherSection): BankTab | null => {
  switch (section) {
    case "bank-lessons": return "lessons";
    case "bank-questions": return "questions";
    case "matrices": return "matrices";
    case "teacher-videos": return "videos";
    default: return null;
  }
};
const isBankSection = (section: TeacherSection) => bankTabForSection(section) !== null;

// Đường dẫn đẹp cho các mục chính của giáo viên: gõ URL là vào đúng mục,
// bấm tab trong app thì URL đổi theo để chia sẻ được.
// /khoa-hoc và /lop-hoc cùng trỏ tới mục "studio" — đó là MỘT mục, chỉ
// khác nhãn theo vai trò (trước đợt 2 chủ sở hữu thấy "Khóa học", giáo
// viên ngoài thấy "Lớp học"; từ đợt 2 mọi vai trò đều thấy "Lớp học").
// Gộp nav (05/12): /ma-tran là URL chính của mục "Đề";
// /de là alias trỏ cùng mục (mở ở tab Đề đã tạo), /thu-vien là alias
// mở mục Đề ở tab Thư viện đề; /video → mục Video của GV, /ngan-hang
// → Ngân hàng (cả tab Câu hỏi lẫn Danh mục bài học); /ban-khoa-hoc
// → tab Khóa học (mọi giáo viên đều bán được khóa của mình).
const TEACHER_SECTION_PATHS: Partial<Record<TeacherSection, string>> = {
  matrices: "/ma-tran",
  studio: "/lop-hoc",
  students: "/lop-hoc/hoc-sinh",
  "bank-questions": "/ngan-hang",
  "bank-lessons": "/ngan-hang",
  "teacher-videos": "/video",
  sales: "/ban-khoa-hoc",
  scores: "/diem-so",
  feedback: "/gop-y",
  "docx-shuffle": "/tron-de",
  teachers: "/giao-vien",
  "ai-settings": "/cai-dat-ai",
};
const TEACHER_PATH_SECTIONS: Record<string, TeacherSection> = {
  "/": "matrices",
  "/ma-tran": "matrices",
  "/de": "matrices",
  "/de-thi": "matrices",
  "/nhap-de": "matrices",
  "/video": "teacher-videos",
  "/thu-vien": "matrices",
  "/khoa-hoc": "studio",
  "/ma-kich-hoat": "studio",
  "/ngan-hang": "bank-questions",
  "/danh-muc-bai-hoc": "bank-lessons",
  "/lop-hoc": "studio",
  "/lop-hoc/hoc-sinh": "students",
  "/ban-khoa-hoc": "sales",
  "/diem-so": "scores",
  "/gop-y": "feedback",
  "/tron-de": "docx-shuffle",
  "/giao-vien": "teachers",
  "/cai-dat-ai": "ai-settings",
};
const TEACHER_SECTIONS: TeacherSection[] = ["docx-shuffle", "studio", "bank-lessons", "bank-questions", "matrices", "teacher-videos", "students", "storefront", "ai-settings", "teachers", "sales", "scores", "feedback"];
// Đợt 2 (05/12): "overview" và "catalog" đã bỏ khỏi phía giáo viên —
// mục cũ còn lưu trong history.state / localStorage thì rơi về
// "matrices" (mục mặc định mới) thay vì bị bỏ qua.
// Gộp nav (05/12): các section đã bỏ cũng map về mục mới tương đương —
// "exams" (mục Đề cũ) → mục "Đề", "bank-import" → mục Đề (tab Nhập
// đề), "bank-videos"/"videos" → Video, "bank-consistency" → Ngân hàng,
// hàng, "library" → mục gộp (tab Thư viện đề).
const legacyTeacherSection = (value: unknown): TeacherSection | null => {
  switch (value) {
    case "overview":
    case "catalog": return "matrices";
    case "bank-import":
    case "library":
    case "exams": return "matrices";
    case "bank-videos":
    case "videos": return "teacher-videos";
    case "bank-consistency": return "bank-questions";
    default: return null;
  }
};
// Tab con đi kèm khi một giá trị cũ map sang mục mới (vd "bank-import"
// → mục Đề ở tab Nhập đề; "library" → mục Đề ở tab Thư viện đề;
// "exams" (mục Đề cũ) → mục Đề ở tab Đề đã tạo).
const legacyBankTab = (value: unknown): BankTab | null =>
  value === "bank-import" ? "import" : value === "library" ? "library" : value === "exams" ? "exams" : null;
// Tab con suy từ đường dẫn: "/thu-vien" mở mục gộp ở tab Thư viện đề,
// "/de" (alias cũ của mục Đề) mở mục gộp ở tab Đề đã tạo — các đường
// khác không mang tab con nên trả null.
const bankTabForPath = (pathname: string): BankTab | null => {
  try {
    const clean = pathname.replace(/\/+$/, "") || "/";
    if (clean === "/thu-vien") return "library";
    if (clean === "/de" || clean === "/de-thi") return "exams";
    if (clean === "/nhap-de") return "import";
    if (clean === "/danh-muc-bai-hoc") return "lessons";
    return null;
  } catch { return null; }
};
const sectionPathFor = (section: TeacherSection): string | null => TEACHER_SECTION_PATHS[section] ?? null;
const sectionForPath = (pathname: string): TeacherSection | null => {
  try {
    const clean = pathname.replace(/\/+$/, "") || "/";
    return TEACHER_PATH_SECTIONS[clean] ?? null;
  } catch { return null; }
};
// Đổi URL theo mục đang mở (không tải lại trang). Mục không có đường đẹp
// thì về "/" — tải lại "/" sẽ mở lại mục đã lưu trong localStorage.
// AUD-39: mục không có đường đẹp VẪN cần một entry lịch sử riêng (cùng
// URL "/" nhưng state.section khác nhau) để Back đi ngược đúng từng mục
// thay vì thoát khỏi app. Entry mục không mang theo state.detail của
// trang chi tiết đang mở (chi tiết đã đóng khi đổi mục).
// Gộp nav (05/12): mục Đề ở tab Thư viện đề thì URL là alias
// "/thu-vien", ở tab Đề đã tạo thì URL là "/de"; các tab còn lại
// → "/ma-tran".
const syncSectionUrl = (section: TeacherSection, tab?: BankTab | null) => {
  try {
    let target = sectionPathFor(section) ?? "/";
    if (section === "matrices" && tab === "library") target = "/thu-vien";
    else if (section === "matrices" && tab === "exams") target = "/de";
    else if (section === "matrices" && tab === "import") target = "/nhap-de";
    else if (section === "bank-lessons" || tab === "lessons") target = "/danh-muc-bai-hoc";
    const current = window.history.state as { section?: unknown; bankTab?: unknown } | null;
    if (window.location.pathname === target && current?.section === section && (tab ? current?.bankTab === tab : true)) return;
    window.history.pushState({ section, ...(tab ? { bankTab: tab } : {}) }, "", target);
  } catch { /* Trình duyệt chặn thì chỉ giữ trong phiên. */ }
};

const money = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 });

// Thông tin thiết bị học sinh tự gửi lên khi đăng nhập để giáo viên theo dõi
// hoạt động: loại máy (điện thoại / máy tính bảng / máy tính), hệ điều hành +
// trình duyệt, múi giờ. Vị trí chỉ là gợi ý tương đối theo múi giờ thiết bị —
// trình duyệt không cho biết địa chỉ thật và hệ thống cũng không thu tọa độ.
function collectDeviceInfo(): { deviceType: "phone" | "tablet" | "computer" | "unknown"; deviceLabel: string; userAgent: string; timezone: string; locationHint: string } {
  const ua = navigator.userAgent || "";
  const lower = ua.toLocaleLowerCase("vi");
  const isTablet = /ipad|tablet/.test(lower) || (/android/.test(lower) && !/mobile/.test(lower));
  const isPhone = !isTablet && (/iphone|ipod|android.*mobile|windows phone|mobile/.test(lower));
  const deviceType = isTablet ? "tablet" : isPhone ? "phone" : ua ? "computer" : "unknown";
  const os = /iphone|ipad|ipod/.test(lower) ? "iOS" : /android/.test(lower) ? "Android" : /windows/.test(lower) ? "Windows" : /mac os|macintosh/.test(lower) ? "macOS" : /linux/.test(lower) ? "Linux" : "";
  const browser = /edg\//.test(lower) ? "Edge" : /coc coc/.test(lower) ? "Cốc Cốc" : /chrome|crios/.test(lower) ? "Chrome" : /firefox|fxios/.test(lower) ? "Firefox" : /safari/.test(lower) ? "Safari" : "";
  const deviceLabel = [deviceType === "phone" ? "Điện thoại" : deviceType === "tablet" ? "Máy tính bảng" : deviceType === "computer" ? "Máy tính" : "Thiết bị", os, browser].filter(Boolean).join(" · ");
  let timezone = "";
  try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch { timezone = ""; }
  const locationHint = timezone ? `Khu vực theo múi giờ thiết bị: ${timezone}` : "Chưa xác định được khu vực";
  return { deviceType, deviceLabel, userAgent: ua.slice(0, 400), timezone, locationHint };
}

const deviceTypeLabels: Record<string, string> = { phone: "Điện thoại", tablet: "Máy tính bảng", computer: "Máy tính", unknown: "Không rõ thiết bị" };
const taskKindLabels: Record<string, string> = { video: "Xem video", exam: "Làm bài trắc nghiệm", lesson_quiz: "Luyện bài trong khóa học", custom: "Việc khác" };

function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

// Trường bắt buộc: truyền required để nhãn tự có dấu * đỏ (Alpha 13/12:
// chỗ nào bắt buộc thì nhãn thêm *, không bắt buộc thì không thêm).
function Field({ label, children, hint, error, errorId, required = false }: { label: ReactNode; children: ReactNode; hint?: string; error?: string; errorId?: string; required?: boolean }) {
  return <label className="field"><span>{label}{required ? <> <span className="required-mark" aria-hidden="true">*</span><span className="sr-only">(bắt buộc)</span></> : null}</span>{children}{hint ? <small>{hint}</small> : null}{error ? <small className="field-error" id={errorId} role="alert">{error}</small> : null}</label>;
}


// ===== Mặt tiền động: helper ngày + chuẩn hóa chữ công khai =====
// Toàn bộ định nghĩa SiteBlock / EditableSiteBlock / SiteSection nằm tập trung tại ./SiteBlocks.tsx.
function formatSiteDate(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
}

// Chuẩn hóa chữ công khai: "Khoá" → "Khóa", chèn khoảng trắng bị dính
// kiểu "lớp12" / "20bài" để thẻ khóa không hiện chữ dính nhau.
function normalizePublicText(value: string): string {
  return value
    .replace(/Khoá/g, "Khóa")
    .replace(/khoá/g, "khóa")
    .replace(/(\p{L})(\d)/gu, "$1 $2")
    .replace(/\s{2,}/g, " ")
    .trim();
}

// Link thường dưới nút đăng nhập (không ô tick bắt buộc — ô tick chỉ ở
// đăng ký/mua/đăng ký vào lớp).
// Chuyển tab cổng đăng nhập: cuộn về đầu trang ngay, không giữ vị trí
// cuộn của form cũ (tránh tiêu đề bị cắt/chồng chữ khi form đổi chiều cao).
function scrollGateTop() {
  document.querySelector("[data-generated-space-root]")?.scrollTo({ top: 0 });
}
function TermsLinks() {
  return <p className="gate-note terms-links">Xem <a href="/chinh-sach/dieu-khoan-giao-dich" target="_blank" rel="noopener noreferrer">Điều khoản giao dịch</a> và <a href="/chinh-sach/bao-mat-du-lieu" target="_blank" rel="noopener noreferrer">Chính sách bảo vệ dữ liệu cá nhân</a>.</p>;
}

// Đầu trang mặt tiền: logo/tên + menu Đăng nhập/Đăng ký (gộp một mục, mở
// màn chọn học sinh/giáo viên) · Khóa học · Thư viện + nút sáng/tối
// (ThemeToggle có sẵn; nút nổi toàn cục được ẩn khi có header này để
// không trùng 2 nút — xem theme.css). Không lặp nhóm nút đăng nhập dưới
// đoạn giới thiệu nữa (Alpha 13/12: trùng với header).
type AuthIntent = "login" | "register";
if (typeof document !== "undefined" && !document.getElementById("ht-v38-clean-public-header-css")) {
  const st = document.createElement("style");
  st.id = "ht-v38-clean-public-header-css";
  st.textContent = `
    .public-header.public-header-v38 {
      position: sticky !important;
      top: 0 !important;
      z-index: 1100 !important;
      overflow: visible !important;
      display: flex !important;
      flex-direction: column !important;
      align-items: stretch !important;
      gap: 6px !important;
      padding: 8px max(14px, calc(50% - 610px)) !important;
      background: var(--surface) !important;
      border-bottom: 1px solid var(--border) !important;
    }
    .public-header-v38 .ph-top-row-v38 {
      display: flex !important;
      align-items: center !important;
      justify-content: space-between !important;
      gap: 10px !important;
      width: 100% !important;
      overflow: visible !important;
    }
    .public-header-v38 .public-brand {
      display: inline-flex !important;
      align-items: center !important;
      gap: 9px !important;
      max-width: none !important;
      overflow: visible !important;
      padding: 2px 0 !important;
      flex: 0 1 auto !important;
      min-width: 0 !important;
    }
    .public-header-v38 .public-brand-copy {
      display: block !important;
      max-width: none !important;
      overflow: visible !important;
    }
    .public-header-v38 .public-brand-name {
      display: block !important;
      white-space: nowrap !important;
      font-size: 1.04rem !important;
      font-weight: 850 !important;
      letter-spacing: -0.01em !important;
      color: var(--text) !important;
    }
    .public-header-v38 .ph-right-actions-v38 {
      display: inline-flex !important;
      align-items: center !important;
      gap: 8px !important;
      flex: none !important;
      overflow: visible !important;
      position: relative !important;
    }
    .public-header-v38 .public-auth-menu {
      position: relative !important;
      overflow: visible !important;
    }
    .public-header-v38 .public-login-button {
      display: inline-flex !important;
      align-items: center !important;
      gap: 5px !important;
      padding: 8px 13px !important;
      font-size: 0.88rem !important;
      font-weight: 800 !important;
      border-radius: 999px !important;
      white-space: nowrap !important;
      cursor: pointer !important;
    }
    .public-header-v38 .public-auth-dropdown {
      position: absolute !important;
      top: calc(100% + 8px) !important;
      right: 0 !important;
      left: auto !important;
      z-index: 2500 !important;
      min-width: 215px !important;
      padding: 7px !important;
      border-radius: 14px !important;
      background: var(--surface, #ffffff) !important;
      border: 1px solid var(--border, #cbd5e1) !important;
      box-shadow: 0 18px 42px rgba(15, 23, 42, 0.22) !important;
      display: grid !important;
      gap: 4px !important;
    }
    .public-header-v38 .public-auth-dropdown button {
      width: 100% !important;
      text-align: left !important;
      padding: 11px 13px !important;
      border-radius: 9px !important;
      font-size: 0.93rem !important;
      font-weight: 750 !important;
      color: var(--text) !important;
      background: transparent !important;
      border: 0 !important;
      cursor: pointer !important;
    }
    .public-header-v38 .public-auth-dropdown button:hover {
      background: color-mix(in srgb, var(--accent, #0b6b4f) 12%, transparent) !important;
    }
    .public-header-v38 .public-nav.ph-nav-row-v38 {
      display: flex !important;
      align-items: center !important;
      justify-content: flex-start !important;
      flex-wrap: nowrap !important;
      overflow-x: auto !important;
      overflow-y: hidden !important;
      scrollbar-width: none !important;
      -webkit-overflow-scrolling: touch !important;
      gap: 4px !important;
      width: 100% !important;
      padding: 2px 0 1px !important;
      border-top: 1px solid color-mix(in srgb, var(--border) 55%, transparent) !important;
    }
    .public-header-v38 .public-nav.ph-nav-row-v38::-webkit-scrollbar {
      display: none !important;
    }
    .public-header-v38 .public-nav-link {
      flex: none !important;
      white-space: nowrap !important;
      padding: 6px 11px !important;
      font-size: 0.88rem !important;
      font-weight: 700 !important;
      border-radius: 8px !important;
    }
    @media (min-width: 980px) {
      .public-header.public-header-v38 {
        flex-direction: row !important;
        align-items: center !important;
        justify-content: space-between !important;
        gap: 16px !important;
        padding-top: 10px !important;
        padding-bottom: 10px !important;
      }
      .public-header-v38 .ph-top-row-v38 {
        display: contents !important;
      }
      .public-header-v38 .public-brand {
        order: 1 !important;
      }
      .public-header-v38 .public-nav.ph-nav-row-v38 {
        order: 2 !important;
        width: auto !important;
        flex: 1 1 auto !important;
        justify-content: center !important;
        border-top: 0 !important;
        padding: 0 !important;
        overflow: visible !important;
        gap: 6px !important;
      }
      .public-header-v38 .ph-right-actions-v38 {
        order: 3 !important;
      }
    }
  `;
  document.head.appendChild(st);
}

function PublicHeader({
  onLogin,
  onHome,
  onLibrary,
  onCourses,
  onShuffle,
  onCasioLab,
  editable = false,
  studentSession,
  studentCode,
  onGoStudentPortal,
  onStudentLogout,
}: {
  onLogin?: (intent: AuthIntent) => void;
  onHome?: () => void;
  onLibrary?: () => boolean;
  onCourses?: () => void;
  onShuffle?: () => void;
  onCasioLab?: () => void;
  editable?: boolean;
  studentSession?: string;
  studentCode?: string;
  onGoStudentPortal?: () => void;
  onStudentLogout?: () => void;
}) {
  const site = useSiteContent();
  const compliance = usePublicComplianceConfig();
  const headerWorkspace = useQuery({ queryKey: ["workspace"], queryFn: () => api.getWorkspace({}), staleTime: 30_000 });
  const hasActiveStaffSession = Boolean(headerWorkspace.data?.isOwner || headerWorkspace.data?.teacher);
  const storedStudentSession =
    studentSession !== undefined
      ? studentSession
      : (() => {
          try {
            return window.localStorage.getItem("ht-student-session") ?? "";
          } catch {
            return "";
          }
        })();
  const storedStudentCode =
    studentCode !== undefined
      ? studentCode
      : (() => {
          try {
            return window.localStorage.getItem("ht-student-code") ?? "";
          } catch {
            return "";
          }
        })();
  const hasActiveStudentSession = !editable && Boolean(storedStudentSession || storedStudentCode);
  const headerStudentProfile = useQuery({
    queryKey: ["public-header-student-profile", storedStudentSession, storedStudentCode],
    queryFn: () =>
      storedStudentSession
        ? api.getStudentDashboardBySession({ sessionToken: storedStudentSession })
        : api.getStudentDashboard({ accessCode: storedStudentCode }),
    enabled: hasActiveStudentSession,
    staleTime: 60_000,
    retry: false,
  });
  useEffect(() => {
    if (!headerStudentProfile.isError || !storedStudentSession) return;
    const err = headerStudentProfile.error as { status?: number; message?: string } | null;
    const msg = String(err?.message ?? err ?? "").toLocaleLowerCase("vi");
    const isUnauthorized =
      err?.status === 401 ||
      msg.includes("hết hạn") ||
      msg.includes("bị thu hồi") ||
      msg.includes("không tìm thấy hồ sơ học sinh") ||
      msg.includes("401");
    if (!isUnauthorized) return;
    try {
      window.localStorage.removeItem("ht-student-session");
      window.dispatchEvent(new CustomEvent("ht-student-session-cleared"));
    } catch { /* ignore */ }
  }, [headerStudentProfile.isError, headerStudentProfile.error, storedStudentSession]);
  const showStudentSessionBar = hasActiveStudentSession && !headerStudentProfile.isError;
  const studentDisplayName = headerStudentProfile.data?.student?.name?.trim() || "Học sinh";
  const casioVisible = useCasioEnabled();
  const commerceMode = compliance.data?.commerceMode ?? "review";
  const hideSalesUi = commerceMode === "hidden";
  const blocks = site.data?.blocks;
  const [authMenuOpen, setAuthMenuOpen] = useState(false);
  const authMenuRef = useRef<HTMLDivElement>(null);
  useEscapeDismiss(authMenuOpen, () => setAuthMenuOpen(false));
  useEffect(() => {
    if (!authMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => { if (!authMenuRef.current?.contains(event.target as Node)) setAuthMenuOpen(false); };
    document.addEventListener("pointerdown", onPointerDown);
    return () => { document.removeEventListener("pointerdown", onPointerDown); };
  }, [authMenuOpen]);
  const goStudentPortal = () => {
    if (onGoStudentPortal) {
      onGoStudentPortal();
      return;
    }
    navigateSpaPath("/hoc/hom-nay");
  };
  const doStudentLogout = () => {
    if (onStudentLogout) {
      onStudentLogout();
      return;
    }
    if (storedStudentSession) {
      void api.studentLogout({ sessionToken: storedStudentSession }).catch(() => undefined);
    }
    try {
      window.localStorage.removeItem("ht-student-session");
      window.localStorage.removeItem("ht-student-code");
    } catch { /* ignore */ }
    window.location.assign("/");
  };
  const chooseAuth = (intent: AuthIntent) => {
    setAuthMenuOpen(false);
    if (onLogin) { onLogin(intent); return; }
    navigateSpaPath(intent === "register" ? "/?auth=register" : "/?auth=login");
  };
  const goHome = () => {
    if (onHome) { onHome(); return; }
    navigateSpaPath("/");
  };
  const goCourses = () => {
    if (onCourses) { onCourses(); return; }
    navigateSpaPath("/?courses=1");
  };
  const goLibrary = () => {
    if (onLibrary?.()) return;
    navigateSpaPath("/?library=1");
  };
  const goCasioLab = () => {
    if (onCasioLab) { onCasioLab(); return; }
    navigateSpaPath("/luyen-bam-may");
  };
  const showNav = (key: SiteBlockKey) => editable || siteBlockInfo(blocks, key).visible;
  const goShuffle = () => {
    try {
      window.localStorage.setItem("ht-teacher-section", "docx-shuffle");
    } catch {}
    if (hasActiveStaffSession) {
      try {
        window.sessionStorage.removeItem("ht-post-auth-redirect");
        window.history.pushState({ section: "docx-shuffle" }, "", "/tron-de");
        window.dispatchEvent(new PopStateEvent("popstate"));
        window.scrollTo({ top: 0 });
        return;
      } catch {
        window.location.assign("/tron-de");
        return;
      }
    }
    try {
      window.sessionStorage.setItem("ht-post-auth-redirect", "/tron-de");
    } catch {}
    if (onShuffle) {
      onShuffle();
    } else {
      window.location.assign("/?teacher-register=1");
    }
  };
  return (
    <header className="public-header public-header-v38">
      <div className="ph-top-row-v38">
        <button type="button" className="public-brand" onClick={goHome} aria-label="Học Gì Học Đi, về trang chính">
          <span className="public-logo" aria-hidden="true">Σ</span>
          <span className="public-brand-copy">
            <EditableSiteBlock blockKey="headerBrand" blocks={blocks} editable={editable} as="span" className="public-brand-name" multiline={false} />
          </span>
        </button>
        <div className="ph-right-actions-v38">
          {showStudentSessionBar ? (
            <div className="ph-student-session-bar" role="region" aria-label="Phiên học sinh đang đăng nhập">
              <UserAvatar name={studentDisplayName} fallbackInitials="HS" size={26} className="ph-student-avatar" decorative />
              <span className="ph-student-name" title={studentDisplayName}>
                {studentDisplayName}
              </span>
              <button
                type="button"
                className="primary public-login-button ph-student-portal-btn"
                onClick={goStudentPortal}
              >
                🎯 Góc học tập
              </button>
              <button
                type="button"
                className="secondary ph-student-logout-btn"
                onClick={doStudentLogout}
              >
                Đăng xuất
              </button>
            </div>
          ) : showNav("navLogin") ? (
            <div className="public-auth-menu" ref={authMenuRef}>
              <button
                type="button"
                className="primary public-login-button"
                aria-haspopup="menu"
                aria-expanded={authMenuOpen}
                onClick={() => setAuthMenuOpen((value) => !value)}
              >
                <EditableSiteBlock blockKey="navLogin" blocks={blocks} editable={editable} as="span" multiline={false} />
                <span aria-hidden="true">▾</span>
              </button>
              {authMenuOpen ? (
                <div className="public-auth-dropdown" role="menu" aria-label="Đăng nhập hoặc đăng ký">
                  <button type="button" role="menuitem" onClick={() => chooseAuth("login")}>
                    🔑 Đăng nhập (HS / GV)
                  </button>
                  <button type="button" role="menuitem" onClick={() => chooseAuth("register")}>
                    ✨ Đăng ký tài khoản mới
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
          <ThemeToggle />
        </div>
      </div>
      <nav className="public-nav ph-nav-row-v38" aria-label="Menu mặt tiền">
        {!hideSalesUi && showNav("navCourses") ? (
          <button type="button" className="public-nav-link" onClick={goCourses}>
            <EditableSiteBlock blockKey="navCourses" blocks={blocks} editable={editable} as="span" multiline={false} />
          </button>
        ) : null}
        {showNav("navLibrary") ? (
          <button type="button" className="public-nav-link" onClick={goLibrary}>
            <EditableSiteBlock blockKey="navLibrary" blocks={blocks} editable={editable} as="span" multiline={false} />
          </button>
        ) : null}
        {casioVisible && showNav("navCasio") ? (
          <button type="button" className="public-nav-link" onClick={goCasioLab}>
            <EditableSiteBlock blockKey="navCasio" blocks={blocks} editable={editable} as="span" multiline={false} />
          </button>
        ) : null}
        {showNav("navShuffle") ? (
          <button type="button" className="public-nav-link" onClick={goShuffle}>
            <EditableSiteBlock blockKey="navShuffle" blocks={blocks} editable={editable} as="span" multiline={false} />
          </button>
        ) : null}
        {!hideSalesUi && showNav("navPricing") ? (
          <a className="public-nav-link" href="/bang-gia" onClick={(e) => handleSpaAnchorClick(e, "/bang-gia")}>
            <EditableSiteBlock blockKey="navPricing" blocks={blocks} editable={editable} as="span" multiline={false} />
          </a>
        ) : null}
      </nav>
    </header>
  );
}

// Chân trang hợp nhất 1 nguồn duy nhất (LegalFooter đọc trực tiếp ComplianceConfig) —
// tuyệt đối không hiện 2 chân trang chồng nhau kể cả khi Admin bật Xem trước mặt tiền.
function SiteFooter({ editable: _editable = false }: { editable?: boolean }) {
  return <LegalFooter />;
}

const SITE_NEWS_STATUS_LABELS: Record<string, string> = {
  pending: "Chờ duyệt",
  published: "Đã duyệt",
  approved: "Đã duyệt",
  draft: "Bản nháp",
  rejected: "Đã từ chối",
};

// Trình quản lý trực quan Danh sách Kỳ thi đếm ngược (lưu JSON vào site_blocks.examCardsJson).
function ExamCardsAdminManager({ blocks }: { blocks?: SiteBlock[] }) {
  const queryClient = useQueryClient();
  const initialCards = parseExamCardsFromBlocks(blocks);
  const [cards, setCards] = useState<DynamicExamCard[]>(initialCards);
  const [lastSyncedJson, setLastSyncedJson] = useState<string>(() => JSON.stringify(initialCards));

  const currentServerJson = JSON.stringify(parseExamCardsFromBlocks(blocks));
  if (currentServerJson !== lastSyncedJson) {
    setLastSyncedJson(currentServerJson);
    setCards(parseExamCardsFromBlocks(blocks));
  }

  const save = useMutation({
    mutationFn: (nextCards: DynamicExamCard[]) =>
      siteApi.saveSiteBlock({
        key: "examCardsJson",
        value: JSON.stringify(nextCards),
        visible: true,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["site-content"] });
      toast.success("Đã lưu danh sách Kỳ thi đếm ngược");
    },
    onError: (err) => toast.fromError(err, "Không lưu được danh sách kỳ thi"),
  });

  const updateCard = (idx: number, patch: Partial<DynamicExamCard>) => {
    setCards((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const moveCard = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    setCards((prev) => {
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      if (!moved) return prev;
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const removeCard = (idx: number) => {
    setCards((prev) => prev.filter((_, i) => i !== idx));
  };

  const addCard = () => {
    setCards((prev) => [
      ...prev,
      {
        id: `exam-${Date.now()}`,
        name: "Kỳ thi mới",
        examDate: "",
        dateText: "Dự kiến tháng …/2027",
        tentative: true,
        registration: "",
        infoLabel: "Trang thông tin chính thức",
        infoUrl: "https://",
        visible: true,
      },
    ]);
  };

  return (
    <div className="site-admin-subpanel">
      <div className="site-admin-subhead">
        <div>
          <h3>📅 Danh sách Kỳ thi đếm ngược ({cards.length} thẻ)</h3>
          <p className="form-note">
            Chọn ngày thi dương lịch để hệ thống tự đếm ngược “Còn X ngày”. Nếu để trống ngày, trang sẽ hiện dòng chữ thời gian dự kiến bạn nhập.
          </p>
        </div>
        <div className="row-actions">
          <button type="button" className="secondary" onClick={addCard}>
            + Thêm kỳ thi mới
          </button>
          <button
            type="button"
            className="text-button muted"
            onClick={() => {
              if (window.confirm("Khôi phục 5 kỳ thi mặc định năm 2027?")) {
                setCards(DEFAULT_DYNAMIC_EXAM_CARDS);
              }
            }}
          >
            Khôi phục mặc định 2027
          </button>
        </div>
      </div>

      <div className="exam-admin-list">
        {cards.map((card, idx) => (
          <div
            key={card.id}
            className={`exam-admin-item${card.visible ? "" : " is-hidden"}`}
          >
            <div className="exam-admin-item-bar">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={card.visible}
                  onChange={(e) => updateCard(idx, { visible: e.target.checked })}
                />
                <b>Thẻ #{idx + 1}: {card.name || "(chưa đặt tên)"}</b>
              </label>
              <div className="row-actions">
                <button
                  type="button"
                  className="secondary"
                  disabled={idx === 0}
                  title="Đẩy lên trên"
                  onClick={() => moveCard(idx, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={idx === cards.length - 1}
                  title="Đẩy xuống dưới"
                  onClick={() => moveCard(idx, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="text-button muted"
                  onClick={() => removeCard(idx)}
                >
                  Xóa
                </button>
              </div>
            </div>

            <div className="exam-admin-grid">
              <Field label="Tên kỳ thi">
                <input
                  data-vn-ime
                  value={card.name}
                  onChange={(e) => updateCard(idx, { name: e.target.value })}
                  placeholder="Vd: V-ACT 2027 — Đợt 1"
                />
              </Field>
              <Field label="Ngày thi (YYYY-MM-DD, để trống nếu chưa ấn định)">
                <input
                  type="date"
                  value={card.examDate}
                  onChange={(e) => updateCard(idx, { examDate: e.target.value })}
                />
              </Field>
              <Field label="Chữ ngày / thời gian dự kiến (tùy chọn)">
                <input
                  data-vn-ime
                  value={card.dateText}
                  onChange={(e) => updateCard(idx, { dateText: e.target.value })}
                  placeholder="Vd: 11–12/06/2027 hoặc Dự kiến tháng 4–5/2027"
                />
              </Field>
              <Field label="Thời hạn đăng ký (tùy chọn)">
                <input
                  data-vn-ime
                  value={card.registration}
                  onChange={(e) => updateCard(idx, { registration: e.target.value })}
                  placeholder="Vd: Đăng ký: 22/01–12/02/2027"
                />
              </Field>
              <Field label="Nhãn link chính thức">
                <input
                  data-vn-ime
                  value={card.infoLabel}
                  onChange={(e) => updateCard(idx, { infoLabel: e.target.value })}
                  placeholder="Vd: Cổng đăng ký V-ACT (ĐHQG-HCM)"
                />
              </Field>
              <Field label="URL thông tin chính thức">
                <input
                  type="url"
                  value={card.infoUrl}
                  onChange={(e) => updateCard(idx, { infoUrl: e.target.value })}
                  placeholder="https://…"
                />
              </Field>
            </div>
            <label className="checkbox-row" style={{ marginTop: 4 }}>
              <input
                type="checkbox"
                checked={card.tentative}
                onChange={(e) => updateCard(idx, { tentative: e.target.checked })}
              />
              <span>Gắn chữ “(dự kiến)” cạnh ngày thi</span>
            </label>
          </div>
        ))}
      </div>

      <div className="row-actions" style={{ marginTop: 10 }}>
        <button
          type="button"
          className="primary"
          disabled={save.isPending || cards.length === 0}
          onClick={() => save.mutate(cards.filter((c) => c.name.trim().length > 0))}
        >
          {save.isPending ? "Đang lưu…" : "Lưu danh sách kỳ thi"}
        </button>
      </div>
    </div>
  );
}

// Thẻ chỉnh nhanh Chân trang & Thông tin Pháp lý: ghi thẳng vào ComplianceConfig (1 nguồn duy nhất cho LegalFooter).
function ComplianceFooterQuickCard() {
  const queryClient = useQueryClient();
  const compliance = usePublicComplianceConfig();
  const cfg = compliance.data;
  const [legalName, setLegalName] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [taxCode, setTaxCode] = useState("");
  const [registeredAddress, setRegisteredAddress] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [hydrated, setHydrated] = useState(false);

  if (cfg && !hydrated) {
    setHydrated(true);
    setLegalName(cfg.legalName || "");
    setRegistrationNumber(cfg.registrationNumber || "");
    setTaxCode(cfg.taxCode || "");
    setRegisteredAddress(cfg.registeredAddress || "");
    setContactPhone(cfg.contactPhone || "");
    setContactEmail(cfg.contactEmail || "");
  }

  const save = useMutation({
    mutationFn: () =>
      api.saveComplianceConfig({
        legalName: legalName.trim(),
        registrationNumber: registrationNumber.trim(),
        taxCode: taxCode.trim(),
        registeredAddress: registeredAddress.trim(),
        contactPhone: contactPhone.trim(),
        contactEmail: contactEmail.trim(),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["public-compliance-config"] });
      toast.success("Đã cập nhật Chân trang & Thông tin Pháp lý", "Chân trang công khai ngoài mặt tiền đã đồng bộ ngay.");
    },
    onError: (err) => toast.fromError(err, "Chưa lưu được thông tin chân trang"),
  });

  return (
    <div className="site-admin-subpanel">
      <div className="site-admin-subhead">
        <div>
          <h3>🏛 Chân trang &amp; Thông tin Pháp lý (1 nguồn duy nhất)</h3>
          <p className="form-note">
            Mọi thông tin sửa tại đây ghi trực tiếp vào Cấu hình Pháp lý và hiển thị ngay ở Chân trang công khai (không còn chân trang trùng).
          </p>
        </div>
      </div>
      <div className="exam-admin-grid">
        <Field label="Tên đơn vị / Hộ kinh doanh">
          <input data-vn-ime value={legalName} onChange={(e) => setLegalName(e.target.value)} placeholder="HỘ KINH DOANH HỌC GÌ HỌC ĐI" />
        </Field>
        <Field label="Số ĐKKD">
          <input value={registrationNumber} onChange={(e) => setRegistrationNumber(e.target.value)} placeholder="Số giấy chứng nhận ĐKKD" />
        </Field>
        <Field label="Mã số thuế (MST)">
          <input value={taxCode} onChange={(e) => setTaxCode(e.target.value)} placeholder="Mã số thuế" />
        </Field>
        <Field label="Địa chỉ trụ sở">
          <input data-vn-ime value={registeredAddress} onChange={(e) => setRegisteredAddress(e.target.value)} placeholder="Địa chỉ đăng ký kinh doanh" />
        </Field>
        <Field label="Số điện thoại liên hệ">
          <input value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} placeholder="09xx xxx xxx" />
        </Field>
        <Field label="Email liên hệ">
          <input type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="lienhe@hocgihocdi.online" />
        </Field>
      </div>
      <div className="row-actions" style={{ marginTop: 10 }}>
        <button type="button" className="primary" disabled={save.isPending || compliance.isPending} onClick={() => save.mutate()}>
          {save.isPending ? "Đang lưu…" : "Lưu thông tin Chân trang"}
        </button>
      </div>
    </div>
  );
}

// Panel quản trị mặt tiền (chỉ chủ sở hữu, trong mục Mặt tiền): bật/tắt
// từng khối, lịch kỳ thi đếm ngược động, chân trang hợp nhất, quét RSS tin thi cử thật,
// tin chờ duyệt (duyệt/sửa/xóa), AI đề xuất tin theo chủ đề, thêm tin tay.
function SiteAdminPanel({ blocks }: { blocks?: SiteBlock[] }) {
  const queryClient = useQueryClient();
  const newsAdmin = useQuery({ queryKey: ["site-news-admin"], queryFn: () => siteApi.listSiteNewsAdmin({}), retry: false });
  const [editingKey, setEditingKey] = useState<SiteBlockKey | null>(null);
  const [blockDraft, setBlockDraft] = useState("");
  const [blocksDrawerOpen, setBlocksDrawerOpen] = useState(false);
  const [lastHiddenBlock, setLastHiddenBlock] = useState<{ key: SiteBlockKey; value: string; label: string } | null>(null);
  const [topic, setTopic] = useState("");
  const [newsForm, setNewsForm] = useState<{ id?: number; title: string; body: string; source: string; sourceUrl: string; status: string }>({ title: "", body: "", source: "", sourceUrl: "", status: "pending" });
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["site-content"] });
    await queryClient.invalidateQueries({ queryKey: ["site-news-admin"] });
  };
  const saveBlock = useMutation({
    mutationFn: (args: { key: SiteBlockKey; value: string; visible: boolean }) => siteApi.saveSiteBlock(args),
    onSuccess: async (_res, vars) => {
      setEditingKey(null);
      await refresh();
      if (!vars.visible) {
        setLastHiddenBlock({ key: vars.key, value: vars.value, label: SITE_BLOCK_LABELS[vars.key] });
        toast.info("Đã ẩn khối nội dung", `${SITE_BLOCK_LABELS[vars.key]} — bấm Hoàn tác nếu muốn bật lại ngay.`);
      } else {
        setLastHiddenBlock((prev) => (prev?.key === vars.key ? null : prev));
        toast.success("Đã lưu khối nội dung");
      }
    },
    onError: (error) => toast.fromError(error, "Không lưu được khối nội dung"),
  });
  const saveNews = useMutation({
    mutationFn: (args: { id?: number; title: string; body: string; source: string; sourceUrl: string; status: string }) => siteApi.saveSiteNews(args),
    onSuccess: async (_result, args) => { setNewsForm({ title: "", body: "", source: "", sourceUrl: "", status: "pending" }); await refresh(); toast.success(args.status === "approved" ? "Đã duyệt / đăng tin" : "Đã lưu tin (chờ duyệt)"); },
    onError: (error) => toast.fromError(error, "Không lưu được tin"),
  });
  const deleteNews = useMutation({
    mutationFn: (id: number) => siteApi.deleteSiteNews({ id }),
    onSuccess: async () => { await refresh(); toast.success("Đã xóa tin", "Hệ thống đã ghi nhớ link nguồn để RSS không gợi ý trùng lại."); },
    onError: (error) => toast.fromError(error, "Không xóa được tin"),
  });
  const suggest = useMutation({
    mutationFn: () => siteApi.suggestSiteNews({ topic: topic.trim() }),
    onSuccess: async () => { setTopic(""); await refresh(); toast.success("AI đã soạn nháp tin", "Bản nháp nằm ở hàng chờ duyệt bên dưới — admin kiểm chứng nguồn chính thức (nguồn + link nguồn) rồi mới duyệt đăng."); },
    onError: (error) => toast.fromError(error, "AI chưa soạn được bản nháp tin"),
  });
  const scanRss = useMutation({
    mutationFn: () => siteApi.scanExamNewsRss({}),
    onSuccess: async (res) => {
      await refresh();
      if (res.insertedCount > 0) {
        toast.success(
          `Đã quét được ${res.insertedCount} tin thi cử mới`,
          `Từ ${res.scannedFeeds} báo giáo dục chính thống (${res.matchedItems} tin khớp chủ đề). Các tin mới đã nằm trong hàng chờ duyệt bên dưới.`,
        );
      } else {
        toast.info(
          "Không có tin tuyển sinh mới chưa trùng",
          `Đã kiểm tra ${res.scannedFeeds} nguồn RSS (${res.fetchedItems} bài, bỏ qua ${res.skippedDuplicateCount} tin đã tồn tại hoặc đã xóa).`,
        );
      }
    },
    onError: (error) => toast.fromError(error, "Chưa quét được RSS tin tuyển sinh"),
  });
  const news = newsAdmin.data?.news ?? [];
  const pendingNews = news.filter((item) => item.status === "pending" || item.status === "draft");
  const otherNews = news.filter((item) => item.status !== "pending" && item.status !== "draft");
  const renderNewsRow = (item: SiteNewsAdminItem) => { const missingSource = !item.source.trim() || !/^https?:\/\//i.test(item.sourceUrl.trim()); return <article key={item.id} className="site-admin-news-row">
    <div>
      <b>{typeof item.title === "string" && (item.title.includes("$") || item.title.includes("\\")) ? <MathText>{item.title}</MathText> : item.title}</b>
      <span className={`status-pill status-${item.status}`}>{SITE_NEWS_STATUS_LABELS[item.status] ?? item.status}</span>
      {item.body ? <p>{item.body}</p> : null}
      <small>{item.source ? `Nguồn: ${item.source}` : "Chưa ghi nguồn"}{item.sourceUrl ? <> · <a href={item.sourceUrl} target="_blank" rel="noreferrer">{item.sourceUrl}</a></> : null}{formatSiteDate(item.publishedAt) ? ` · ${formatSiteDate(item.publishedAt)}` : ""}</small>
    </div>
    <div className="row-actions">
      {item.status !== "approved" ? <button type="button" className="primary" disabled={saveNews.isPending || missingSource} title={missingSource ? "Chưa duyệt được: tin công khai bắt buộc có nguồn và link nguồn chính thức (http/https). Bấm Sửa để bổ sung nguồn, kiểm chứng rồi duyệt." : undefined} onClick={() => saveNews.mutate({ id: item.id, title: item.title, body: item.body, source: item.source, sourceUrl: item.sourceUrl, status: "approved" })}>Duyệt đăng</button> : null}
      {item.status !== "approved" && missingSource ? <small className="error">Chưa duyệt đăng được: thiếu nguồn hoặc link nguồn chính thức (http/https) — bấm Sửa để bổ sung và kiểm chứng nguồn trước khi duyệt.</small> : null}
      <button type="button" className="secondary" onClick={() => setNewsForm({ id: item.id, title: item.title, body: item.body, source: item.source, sourceUrl: item.sourceUrl, status: item.status })}>Sửa</button>
      <button type="button" className="text-button muted" disabled={deleteNews.isPending} onClick={() => { if (window.confirm(`Xóa tin “${item.title}”?`)) deleteNews.mutate(item.id); }}>Xóa</button>
    </div>
  </article>; };
  return <section className="site-admin-panel" aria-label="Quản trị mặt tiền">
    <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
      <div>
        <h2>Quản trị mặt tiền</h2>
        <p>Mỗi mục, thanh menu và từng nội dung trên mặt tiền (kể cả trang Thư viện &amp; Phòng bấm máy) đều có thể bật/tắt an toàn qua khay quản lý riêng. Tin thi cử chỉ hiển thị công khai sau khi bạn duyệt.</p>
      </div>
      <button type="button" className="secondary" onClick={() => setBlocksDrawerOpen(true)}>
        👁️ Khay Ẩn/Hiện khối Mặt tiền
      </button>
    </header>
    {lastHiddenBlock ? (
      <div className="owner-blocks-undo-bar" role="status" aria-live="polite" style={{ marginBottom: 12 }}>
        <span>Đã ẩn <b>{lastHiddenBlock.label}</b> khỏi Mặt tiền.</span>
        <button type="button" className="primary" disabled={saveBlock.isPending} onClick={() => saveBlock.mutate({ key: lastHiddenBlock.key, value: lastHiddenBlock.value, visible: true })}>↺ Hoàn tác</button>
      </div>
    ) : null}
    <OwnerSiteBlocksVisibilityDrawer open={blocksDrawerOpen} onClose={() => setBlocksDrawerOpen(false)} />
    <ExamCardsAdminManager blocks={blocks} />
    <ComplianceFooterQuickCard />
    <div className="site-admin-blocks">
      {SITE_ADMIN_EDITABLE_KEYS.map((key) => {
        const info = siteBlockInfo(blocks, key);
        return <div key={key} className="site-admin-block-row">
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={info.visible}
              disabled={saveBlock.isPending}
              onChange={(e) => {
                const nextVisible = e.target.checked;
                if (!nextVisible && info.visible) {
                  if (!window.confirm(`Xác nhận ẩn khối công khai “${SITE_BLOCK_LABELS[key]}” khỏi Mặt tiền?`)) return;
                }
                saveBlock.mutate({ key, value: info.value, visible: nextVisible });
              }}
            />
            <span><b>{SITE_BLOCK_LABELS[key]}</b><small>{info.value.trim() ? info.value.trim().slice(0, 120) : "(trống)"}</small></span>
          </label>
          {editingKey === key ? <div className="site-block-editor">
            <textarea data-vn-ime rows={3} value={blockDraft} onChange={(e) => setBlockDraft(e.target.value)} aria-label={SITE_BLOCK_LABELS[key]} autoFocus />
            <div className="row-actions">
              <button type="button" className="primary" disabled={saveBlock.isPending} onClick={() => saveBlock.mutate({ key, value: blockDraft.trim(), visible: info.visible })}>{saveBlock.isPending ? "Đang lưu…" : "Lưu"}</button>
              <button type="button" className="secondary" onClick={() => setEditingKey(null)}>Hủy</button>
            </div>
          </div> : <button type="button" className="secondary" onClick={() => { setEditingKey(key); setBlockDraft(info.value); }}>Sửa</button>}
        </div>;
      })}
    </div>
    <div className="site-admin-rss-bar">
      <div>
        <b>📰 Quét tin thi cử &amp; tuyển sinh tự động (RSS báo giáo dục)</b>
        <p className="form-note">Tự động quét định kỳ mỗi 12 giờ từ VnExpress, Tuổi Trẻ, Dân Trí, Thanh Niên — giữ nguyên link bài gốc, chống trùng cả tin đã xóa, đẩy vào hàng chờ duyệt bên dưới.</p>
      </div>
      <button type="button" className="primary" disabled={scanRss.isPending} onClick={() => scanRss.mutate()}>
        {scanRss.isPending ? "Đang quét RSS…" : "🔄 Quét tin tuyển sinh mới trên mạng"}
      </button>
    </div>
    <form className="site-admin-suggest" onSubmit={(event) => { event.preventDefault(); if (topic.trim()) suggest.mutate(); }}>
      <Field required label="AI soạn nháp tin theo chủ đề — admin kiểm chứng nguồn chính thức trước khi duyệt"><input data-vn-ime value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Ví dụ: Lịch thi tốt nghiệp THPT, đổi mới đề Toán…" /></Field>
      <button type="submit" className="primary" disabled={suggest.isPending || !topic.trim()}>{suggest.isPending ? "AI đang soạn nháp…" : "AI soạn nháp tin"}</button>
      {!topic.trim() ? <small className="w8-disabled-hint">Nhập chủ đề tin tức ở ô phía trên để bật nút “AI soạn nháp tin” (cần đã cấu hình khóa AI trong Cài đặt AI).</small> : null}
      {suggest.error ? <p className="error">{formatActionError(suggest.error)}</p> : null}
    </form>
    <div className="site-admin-news">
      <h3>Tin chờ duyệt ({pendingNews.length})</h3>
      {newsAdmin.isPending ? <p className="gate-note">Đang tải danh sách tin…</p>
        : newsAdmin.error ? <p className="error">Không tải được tin quản trị: {formatActionError(newsAdmin.error)}</p>
        : pendingNews.length ? pendingNews.map(renderNewsRow) : <p className="gate-note">Không có tin nào chờ duyệt.</p>}
      {otherNews.length ? <><h3>Tin đã xử lý ({otherNews.length})</h3>{otherNews.map(renderNewsRow)}</> : null}
    </div>
    <form className="site-admin-news-form" onSubmit={(event) => { event.preventDefault(); saveNews.mutate({ id: newsForm.id, title: newsForm.title.trim(), body: newsForm.body.trim(), source: newsForm.source.trim(), sourceUrl: newsForm.sourceUrl.trim(), status: newsForm.status }); }}>
      <h3>{newsForm.id ? "Sửa tin" : "Thêm tin thủ công"}</h3>
      <Field required label="Tiêu đề"><input data-vn-ime value={newsForm.title} onChange={(e) => setNewsForm((c) => ({ ...c, title: e.target.value }))} required /></Field>
      <Field required label="Nội dung"><textarea data-vn-ime rows={4} value={newsForm.body} onChange={(e) => setNewsForm((c) => ({ ...c, body: e.target.value }))} required /></Field>
      <div className="form-grid">
        <Field required={newsForm.status === "approved"} label="Nguồn"><input data-vn-ime value={newsForm.source} onChange={(e) => setNewsForm((c) => ({ ...c, source: e.target.value }))} placeholder="Ví dụ: Bộ Giáo dục và Đào tạo" /></Field>
        <Field required={newsForm.status === "approved"} label="Link nguồn"><input type="url" value={newsForm.sourceUrl} onChange={(e) => setNewsForm((c) => ({ ...c, sourceUrl: e.target.value }))} placeholder="https://…" /></Field>
      </div>
      <Field label="Trạng thái"><select value={newsForm.status} onChange={(e) => setNewsForm((c) => ({ ...c, status: e.target.value }))}>
        <option value="pending">Chờ duyệt</option>
        <option value="approved">Đã duyệt (hiện công khai)</option>
      </select></Field>
      {newsForm.status === "approved" && (!newsForm.source.trim() || !/^https?:\/\//i.test(newsForm.sourceUrl.trim())) ? <p className="error">Chưa duyệt đăng được: tin công khai bắt buộc ghi nguồn và link nguồn chính thức (http/https). Hãy bổ sung nguồn, kiểm chứng với nguồn chính thức rồi duyệt.</p> : null}
      {saveNews.error ? <p className="error">{formatActionError(saveNews.error)}</p> : null}
      <div className="row-actions">
        <button type="submit" className="primary" disabled={saveNews.isPending || !newsForm.title.trim() || !newsForm.body.trim() || (newsForm.status === "approved" && (!newsForm.source.trim() || !/^https?:\/\//i.test(newsForm.sourceUrl.trim())))}>{saveNews.isPending ? "Đang lưu…" : newsForm.id ? "Lưu tin" : "Thêm tin"}</button>
        {newsForm.id ? <button type="button" className="secondary" onClick={() => setNewsForm({ title: "", body: "", source: "", sourceUrl: "", status: "pending" })}>Hủy sửa</button> : null}
      </div>
      {!newsForm.title.trim() || !newsForm.body.trim() ? (
        <small className="w8-disabled-hint">Nhập đủ Tiêu đề và Nội dung tin ở phía trên để bật nút “{newsForm.id ? "Lưu tin" : "Thêm tin"}”.</small>
      ) : newsForm.status === "approved" && (!newsForm.source.trim() || !/^https?:\/\//i.test(newsForm.sourceUrl.trim())) ? (
        <small className="w8-disabled-hint">Điền đủ Nguồn và Link nguồn (http/https) hoặc đổi trạng thái sang “Chờ duyệt” để bật nút lưu.</small>
      ) : null}
    </form>
  </section>;
}


function EmptyState({ onCreate, isTeacher = false }: { onCreate: () => void; isTeacher?: boolean }) {
  return (
    <section className="empty-stage">
      <div className="equation" aria-hidden="true">f(x) → {isTeacher ? "lớp học" : "khóa học"}</div>
      <p className="stage-label">Bắt đầu từ bài bạn phải dạy lại nhiều nhất</p>
      <h2>{isTeacher ? "Chưa có khóa học nào trong phạm vi của bạn." : "Đóng gói một bài giảng thành khóa học có thể bán."}</h2>
      <p>{isTeacher ? "Dịch vụ cơ bản của giáo viên: soạn đề, ngân hàng câu hỏi và video trong các mục bên trái." : "Tạo khóa học, thêm video và câu hỏi tự chấm."}</p>
      {isTeacher ? null : <button className="primary big" onClick={onCreate}>Tạo khóa học đầu tiên</button>}
      <div className="stage-steps" aria-label="Quy trình tạo khóa học">
        <span><b>01</b> {isTeacher ? "Tên lớp & khối" : "Giá & mô tả"}</span><span><b>02</b> Video bài học</span><span><b>03</b> Bài tập tự chấm</span>
      </div>
    </section>
  );
}

// Giáo viên ngoài (đa giáo viên) tạo LỚP thay vì khóa bán: không có giá,
// không có "mở bán" — lớp mới mở ngay cho học sinh vào bằng mã lớp, và có
// công tắc đóng/mở lớp thay cho ô Trạng thái của khóa bán.
function CourseForm({ initial, onDone, isTeacher = false }: { initial?: CourseSummary; onDone: (id: number) => void; isTeacher?: boolean }) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(initial?.title ?? "");
  // Lớp của khóa học: chọn trong các lớp cơ bản (khớp thẻ lớp ở luồng chào
  // mừng) hoặc "Khác (tự nhập)" để tự điền tên lớp riêng. Lớp hiện tại của
  // khóa cũ không thuộc lớp cơ bản thì mở sẵn ở chế độ tự nhập với đúng
  // tên cũ — không mất, không ép đổi.
  const initialIsBasic = initial ? (BASIC_CLASS_PRESETS as readonly string[]).includes(initial.grade) : true;
  const [gradeChoice, setGradeChoice] = useState<string>(initial ? (initialIsBasic ? initial.grade : OTHER_CLASS_VALUE) : "Lớp 10");
  const [customGrade, setCustomGrade] = useState(initial && !initialIsBasic ? initial.grade : "");
  const [gradeError, setGradeError] = useState("");
  const grade = gradeChoice === OTHER_CLASS_VALUE ? customGrade.trim() : gradeChoice;
  const [description, setDescription] = useState(initial?.description ?? "");
  const [price, setPrice] = useState(initial?.priceVnd ? String(initial.priceVnd) : "");
  const [status, setStatus] = useState<"draft" | "published">(initial?.status ?? "draft");
  const save = useMutation({
    mutationFn: () => api.saveCourse({ id: initial?.id, title, grade, description, priceVnd: isTeacher ? 0 : Number(price || 0), status: isTeacher ? "draft" : status }),
    onSuccess: async (result) => { await queryClient.invalidateQueries({ queryKey: ["workspace"] }); await queryClient.invalidateQueries({ queryKey: ["question-bank"] }); await queryClient.invalidateQueries({ queryKey: ["student-insights"] }); await queryClient.invalidateQueries({ queryKey: ["teacher-work-log"] }); toast.success(initial ? (isTeacher ? "Đã lưu thay đổi lớp học" : "Đã lưu thay đổi khóa học") : (isTeacher ? "Đã tạo lớp học mới" : "Đã tạo khóa học mới"), isTeacher && !initial ? (Number(price || 0) > 0 ? `“${title}” đã mở bán — tạo mã kích hoạt ở tab “Mã kích hoạt” để cấp cho học sinh đã trả tiền.` : `“${title}” đã mở — mã lớp hiện trong trang lớp, gửi mã cho học sinh để các em xin vào.`) : `“${title}” đã sẵn sàng trong danh sách khóa học.`); onDone(result.id); },
    onError: (error) => toast.fromError(error, initial ? (isTeacher ? "Không lưu được lớp học" : "Không lưu được khóa học") : (isTeacher ? "Không tạo được lớp học" : "Không tạo được khóa học")),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (gradeChoice === OTHER_CLASS_VALUE && !customGrade.trim()) { setGradeError("Hãy nhập tên lớp của khóa học — lớp tự điền này sẽ thành lớp đã đăng ký để các sổ chọn lớp khác dùng lại."); return; }
    setGradeError("");
    save.mutate();
  };
  return (
    <form className="editor-form" onSubmit={submit}>
      <div className="form-heading"><div><span className="step-no">01</span><h2>{initial ? (isTeacher ? "Thông tin lớp học" : "Thông tin khóa học") : (isTeacher ? "Lớp học mới" : "Khóa học mới")}</h2></div><p>{isTeacher ? "Bán khóa học và mở lớp không thuộc dịch vụ cơ bản của giáo viên tự đăng ký." : "Học sinh sẽ nhìn thấy phần này đầu tiên."}</p></div>
      <div className="form-grid">
        <Field required label={isTeacher ? "Tên lớp học" : "Tên khóa học"}><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ví dụ: Nắm chắc hàm số bậc hai" required /></Field>
        <Field required label="Khối lớp" hint={gradeChoice === OTHER_CLASS_VALUE ? undefined : bankGradeForClass(gradeChoice) ? `Khóa lớp này sẽ gợi ý bài học từ kho ngân hàng ${gradeChoice} khi thêm bài.` : isExamPrepClass(gradeChoice) ? "Khóa ôn thi sẽ gợi ý bài học từ toàn bộ kho ngân hàng (nhiều khối) khi thêm bài." : undefined} error={gradeError} errorId="course-grade-err">
          <ClassSelect value={gradeChoice} options={[...BASIC_CLASS_PRESETS]} includeOther onChange={(value) => { setGradeChoice(value); setGradeError(""); }} ariaLabel="Sổ chọn khối lớp của khóa học" />
          {gradeChoice === OTHER_CLASS_VALUE ? <input value={customGrade} onChange={(e) => { setCustomGrade(e.target.value); setGradeError(""); }} placeholder="Tự nhập tên lớp, ví dụ: Chuyên đề vectơ" aria-label="Tên lớp tự nhập của khóa học" aria-required="true" aria-invalid={Boolean(gradeError)} aria-describedby={gradeError ? "course-grade-err" : undefined} autoFocus /> : null}
        </Field>
        {isTeacher ? <p className="gate-note">Dịch vụ cơ bản không gồm đặt giá, mở bán khóa học hay mở lớp.</p>
        : <><Field label="Giá bán (VNĐ)" hint="Nhập 0 nếu muốn mở miễn phí"><input type="number" min="0" step="1000" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="399000" /></Field>
        <Field label="Trạng thái" hint={!initial ? "Có thể chọn Đang mở bán ngay cho Gói luyện đề hoặc lưu Bản nháp." : "Chỉ mở bán khi đã có ít nhất một video xem được."}><select value={status} onChange={(e) => setStatus(e.target.value as "draft" | "published")}><option value="draft">Bản nháp</option><option value="published">Đang mở bán</option></select></Field></>}
        <Field label={isTeacher ? "Mô tả lớp học" : "Mô tả khóa học"}><textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Học sinh sẽ đạt được gì sau khóa học?" rows={4} /></Field>
      </div>
      <button className="primary" disabled={save.isPending}>{save.isPending ? "Đang lưu…" : initial ? "Lưu thay đổi" : (isTeacher ? "Tạo lớp học" : "Tạo khóa học")}</button>
    </form>
  );
}

function AddLessonForm({ courseId, courseGrade, onAdded }: { courseId: number; courseGrade: string; onAdded: () => void }) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [duration, setDuration] = useState("45");
  const [videoUrl, setVideoUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState("");
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  // Gợi ý bài học từ kho ngân hàng theo lớp của khóa học đang mở: khóa
  // Lớp 10/11/12 chỉ gợi ý bài của khối đó; khóa ôn thi (tốt nghiệp THPT /
  // đại học / V-ACT) gợi ý toàn bộ kho; khóa lớp tự điền không gợi ý theo
  // khối nào — giáo viên tự đặt tên bài. Chọn một gợi ý là điền tên bài.
  const bank = useQuery({ queryKey: ["question-bank"], queryFn: () => api.listQuestionBank({ search: "", limit: 0, offset: 0 }) });
  const bankGrade = bankGradeForClass(courseGrade);
  const examPrep = isExamPrepClass(courseGrade);
  const suggestedLessons = (bank.data?.lessons ?? []).filter((lesson) => (bankGrade ? lesson.grade === bankGrade : examPrep ? true : false));
  const [pickedSuggestion, setPickedSuggestion] = useState("");
  const add = useMutation({
    mutationFn: async () => {
      let videoUploadId: string | undefined;
      if (file) {
        setUploadPct(0);
        try {
          videoUploadId = await uploadVideoFile(file, (sent, total) => setUploadPct(Math.round((sent / total) * 100)));
        } finally {
          setUploadPct(null);
        }
      }
      return api.addLesson({ courseId, title, summary, durationMinutes: Number(duration || 0), videoUrl: file ? undefined : videoUrl || undefined, videoUploadId });
    },
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["course", courseId] }); await queryClient.invalidateQueries({ queryKey: ["workspace"] }); toast.success("Đã thêm bài học", `“${title}” đã được thêm vào khóa học.`); onAdded(); },
    onError: (error) => toast.fromError(error, "Không thêm được bài học"),
  });
  const onFile = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0] ?? null;
    if (picked && picked.size > MAX_VIDEO_BYTES) { event.target.value = ""; setFile(null); setFileError(VIDEO_TOO_BIG_MESSAGE); return; }
    if (picked && (picked.type === "video/quicktime" || /\.mov$/i.test(picked.name) || /\.qt$/i.test(picked.name))) { event.target.value = ""; setFile(null); setFileError(VIDEO_FORMAT_MESSAGE); return; }
    setFileError("");
    setFile(picked);
  };
  return (
    <form className="subform" onSubmit={(event) => { event.preventDefault(); add.mutate(); }}>
      <p className="class-select-note">Bài học mới sẽ thuộc khóa học này — lớp của bài học mặc định là lớp của khóa học: <b>{courseGrade}</b>.</p>
      <div className="form-grid">
        <Field required label="Tên bài học"><input value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="Ví dụ: Đỉnh và trục đối xứng" /></Field>
        {bankGrade || examPrep ? <Field label={bankGrade ? `Gợi ý từ kho ngân hàng ${bankGrade}` : "Gợi ý từ kho ngân hàng (mọi khối — khóa ôn thi)"} hint="Chọn một bài trong kho để điền sẵn tên bài học cho khóa này; vẫn sửa tên thoải mái.">
          <select value={pickedSuggestion} onChange={(e) => { const picked = suggestedLessons.find((lesson) => `${lesson.grade}\u0000${lesson.title}` === e.target.value); setPickedSuggestion(e.target.value); if (picked) setTitle(picked.title); }} aria-label="Chọn bài gợi ý từ kho ngân hàng">
            <option value="">— Chọn bài trong kho ngân hàng —</option>
            {suggestedLessons.map((lesson) => <option key={lesson.id} value={`${lesson.grade}\u0000${lesson.title}`}>{examPrep ? `${lesson.grade} · ` : ""}{lesson.chapter ? `${lesson.chapter} · ` : ""}{lesson.title}</option>)}
          </select>
          {bank.isPending ? <small>Đang tải kho ngân hàng…</small> : !suggestedLessons.length ? <small>Kho ngân hàng chưa có bài nào phù hợp lớp này — hãy thêm bài ở mục Danh mục bài học trước, hoặc tự đặt tên bài bên cạnh.</small> : null}
        </Field> : <Field label="Gợi ý từ kho ngân hàng" hint="Khóa học thuộc lớp tự điền nên không gợi ý bài theo khối — bạn tự đặt tên bài học; vẫn có thể gắn bài ngân hàng thủ công ở mục Ngân hàng câu hỏi nếu muốn."><input value="Không gợi ý theo khối cho lớp tự điền" disabled aria-label="Không có gợi ý ngân hàng cho lớp tự điền" /></Field>}
        <Field label="Thời lượng (phút)"><input type="number" min="0" max="600" value={duration} onChange={(e) => setDuration(e.target.value)} /></Field>
        <Field label="Tóm tắt"><textarea value={summary} onChange={(e) => setSummary(e.target.value)} rows={3} placeholder="Nội dung chính và mục tiêu" /></Field>
        <Field label="Tải video lên" hint="Chỉ MP4 hoặc WebM. Giới hạn 90 MB là dung lượng tệp khi tải trực tiếp — không phải giới hạn số phút; thời lượng bao lâu cũng được miễn tệp nhẹ hơn 90 MB."><input type="file" accept="video/mp4,video/webm" onChange={onFile} /></Field>
        <Field label="Video dài: dán liên kết YouTube, Vimeo hoặc MP4" hint="Video dài/nặng nên được tải lên kênh YouTube/Vimeo của bạn trước rồi dán liên kết — phía liên kết không giới hạn dung lượng lẫn thời lượng; liên kết phải dùng HTTPS."><input type="url" value={videoUrl} disabled={Boolean(file)} onChange={(e) => setVideoUrl(e.target.value)} placeholder="https://…" /></Field>
      </div>
      {fileError ? <p className="error">{fileError}</p> : null}
      {add.error ? <p className="error">{String(add.error)}</p> : null}
      <button className="primary" disabled={add.isPending}>{uploadPct !== null ? `Đang tải video lên… ${uploadPct}%` : add.isPending ? "Đang thêm…" : "Thêm bài học"}</button>
    </form>
  );
}

function AddQuestionForm({ lessonId, onAdded }: { lessonId: number; onAdded: () => void }) {
  const queryClient = useQueryClient();
  const [prompt, setPrompt] = useState("");
  const [options, setOptions] = useState(["", "", "", ""]);
  const [correctIndex, setCorrectIndex] = useState(0);
  const [explanation, setExplanation] = useState("");
  const [topic, setTopic] = useState("");
  const add = useMutation({
    mutationFn: () => api.addQuestion({ lessonId, prompt, options, correctIndex, explanation, topic }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["course"] }); await queryClient.invalidateQueries({ queryKey: ["workspace"] }); toast.success("Đã lưu câu hỏi", "Câu hỏi đã được gắn vào bài học và sẽ chấm tự động cho học sinh."); onAdded(); },
    onError: (error) => toast.fromError(error, "Không lưu được câu hỏi"),
  });
  const updateOption = (index: number, value: string) => setOptions((current) => current.map((item, i) => i === index ? value : item));
  return (
    <form className="subform question-form" onSubmit={(event) => { event.preventDefault(); add.mutate(); }}>
      <Field required label="Nội dung kiến thức" hint="Dùng cùng một tên để hệ thống gom lỗi sai, ví dụ: Phương trình lượng giác"><input value={topic} onChange={(e) => setTopic(e.target.value)} required placeholder="Ví dụ: Hàm số lượng giác" /></Field>
      <Field required label="Đề bài"><textarea rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} required placeholder="Nhập câu hỏi…" /></Field>
      <fieldset><legend>Phương án trả lời <RequiredMark /></legend>{options.map((option, index) => <label className="option-input" key={index}><input type="radio" name={`correct-${lessonId}`} checked={correctIndex === index} onChange={() => setCorrectIndex(index)} aria-label={`Đặt phương án ${String.fromCharCode(65 + index)} là đáp án đúng`} /><span>{String.fromCharCode(65 + index)}</span><input value={option} onChange={(e) => updateOption(index, e.target.value)} required aria-label={`Phương án ${String.fromCharCode(65 + index)}`} /></label>)}</fieldset>
      <Field required label="Lời giải"><textarea rows={3} value={explanation} onChange={(e) => setExplanation(e.target.value)} required placeholder="Giải thích vì sao đáp án đúng" /></Field>
      {add.error ? <p className="error">{String(add.error)}</p> : null}
      <button className="primary" disabled={add.isPending}>{add.isPending ? "Đang lưu…" : "Lưu câu hỏi"}</button>
    </form>
  );
}

const activationStatusLabels: Record<string, string> = { unused: "Chưa dùng", used: "Đã dùng", disabled: "Đã vô hiệu hóa" };

export function ActivationCodesPanel({ course }: { course: CourseSummary }) {
  const queryClient = useQueryClient();
  const codes = useQuery({ queryKey: ["activation-codes", course.id], queryFn: () => api.listActivationCodes({ courseId: course.id }) });
  const [count, setCount] = useState("5");
  const [freshCodes, setFreshCodes] = useState<string[]>([]);
  // Sao chép mã kích hoạt: mỗi mã đều có nút copy kế bên (phản hồi của
  // Alpha 10/12 — trước đây mã chỉ hiện dạng text, phải gõ tay).
  const [copiedCode, setCopiedCode] = useState("");
  const copyCodeText = async (text: string, key: string) => {
    if (!text) return;
    try { await navigator.clipboard.writeText(text); setCopiedCode(key); setTimeout(() => setCopiedCode(""), 2500); return; }
    catch { /* Clipboard bị chặn — chép tay từ mã hiện trên màn hình */ }
    toast.info("Chưa sao chép tự động được", "Hãy bấm vào mã, chọn hết và sao chép bằng tay.");
  };
  const create = useMutation({
    mutationFn: () => api.createActivationCodes({ courseId: course.id, count: Number(count || 1) }),
    onSuccess: async (result) => { setFreshCodes(result.codes); await queryClient.invalidateQueries({ queryKey: ["activation-codes", course.id] }); await queryClient.invalidateQueries({ queryKey: ["teacher-work-log"] }); toast.success(`Đã tạo ${result.codes.length} mã kích hoạt`, "Chép các mã vừa tạo bên dưới gửi cho người mua — mã chỉ mở đúng khóa này."); },
    onError: (error) => toast.fromError(error, "Không tạo được mã kích hoạt"),
  });
  const setDisabled = useMutation({
    mutationFn: (input: { id: number; disabled: boolean }) => api.setActivationCodeDisabled(input),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["activation-codes", course.id] }); await queryClient.invalidateQueries({ queryKey: ["teacher-work-log"] }); toast.success("Đã cập nhật mã kích hoạt", "Trạng thái mã đã thay đổi — mã bị vô hiệu hóa sẽ không mở được khóa nữa."); },
    onError: (error) => toast.fromError(error, "Không đổi được trạng thái mã"),
  });
  return <section className="data-panel activation-panel">
    <div className="panel-head"><div><h3>Mã kích hoạt khóa học</h3><span>Bạn thu tiền qua kênh riêng rồi cấp mã — học sinh đăng nhập và nhập mã để mở đúng khóa này{codes.data ? ` · Đã có ${codes.data.enrolledCount} học sinh mở khóa` : ""}</span></div></div>
    <div className="activation-create">
      <Field label="Số mã tạo thêm"><input type="number" min="1" max="50" value={count} onChange={(e) => setCount(e.target.value)} aria-label="Số mã kích hoạt tạo thêm" /></Field>
      <button type="button" className="primary" disabled={create.isPending} onClick={() => create.mutate()}>{create.isPending ? "Đang tạo…" : "Tạo mã kích hoạt"}</button>
    </div>
    {freshCodes.length ? <div className="activation-fresh"><b>Mã vừa tạo — chép lại để gửi người mua:</b><div className="activation-fresh-list">{freshCodes.map((code) => <code key={code}>{code}</code>)}</div><div className="row-actions"><button type="button" className="secondary" onClick={() => { void copyCodeText(freshCodes.join("\n"), "all"); }}>{copiedCode === "all" ? "Đã sao chép ✓" : "Sao chép tất cả"}</button></div></div> : null}
    {codes.isPending ? <div className="loading">Đang tải danh sách mã…</div> : codes.data?.codes.length ? <><div className="row-actions"><button type="button" className="secondary" onClick={() => { void copyCodeText(codes.data?.codes.map((item) => item.code).join("\n") ?? "", "all-list"); }}>{copiedCode === "all-list" ? "Đã sao chép ✓" : "Sao chép tất cả"}</button></div><div className="activation-list">{codes.data.codes.map((item) => <article key={item.id} className={`activation-row ${item.status}`}>
      <code>{item.code}</code>
      <button type="button" className="text-button" onClick={() => { void copyCodeText(item.code, item.code); }}>{copiedCode === item.code ? "Đã sao chép ✓" : "Sao chép"}</button>
      <span className={`activation-status ${item.status}`}>{activationStatusLabels[item.status]}{item.status === "used" && item.usedByName ? ` · ${item.usedByName}${item.usedAt ? ` · ${new Date(item.usedAt).toLocaleDateString("vi-VN")}` : ""}` : ""}</span>
      {item.status === "unused" ? <button type="button" className="text-button muted" disabled={setDisabled.isPending} onClick={() => setDisabled.mutate({ id: item.id, disabled: true })}>Vô hiệu hóa</button> : null}
      {item.status === "disabled" ? <button type="button" className="text-button" disabled={setDisabled.isPending} onClick={() => setDisabled.mutate({ id: item.id, disabled: false })}>Kích hoạt lại</button> : null}
    </article>)}</div></> : <p className="gate-note">Chưa có mã kích hoạt nào cho khóa này. Tạo mã đầu tiên để bắt đầu bán bằng mã.</p>}
  </section>;
}


const OTHER_OPTION_VALUE = "__other__";

function RegistrationLinkPanel({ course }: { course: CourseSummary }) {
  const queryClient = useQueryClient();
  const link = useQuery({ queryKey: ["registration-link", course.id], queryFn: () => api.getRegistrationLink({ courseId: course.id }) });
  const [copied, setCopied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const create = useMutation({
    mutationFn: () => api.createRegistrationLink({ courseId: course.id }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["registration-link", course.id] }); toast.success("Đã tạo mã đăng ký", "Sao chép link đăng ký trong khung này rồi gửi cho học sinh — các em mở link là ra thẳng form, không cần đăng nhập trước."); },
    onError: (error) => toast.fromError(error, "Không tạo được mã đăng ký"),
  });
  const setEnabled = useMutation({
    mutationFn: (enabled: boolean) => api.setRegistrationLinkEnabled({ courseId: course.id, enabled }),
    onSuccess: async (_result, enabled) => { await queryClient.invalidateQueries({ queryKey: ["registration-link", course.id] }); toast.success(enabled ? "Đã mở đăng ký" : "Đã tắt đăng ký", enabled ? "Học sinh lại nộp được form bằng mã đăng ký này." : "Học sinh nhập mã sẽ thấy “Đăng ký đã đóng” và không nộp được."); },
    onError: (error) => toast.fromError(error, "Không đổi được trạng thái đăng ký"),
  });
  const token = link.data?.token ?? null;
  const enabled = Boolean(link.data?.enabled);
  const registerLink = token ? `${window.location.origin}/?register=${token}` : "";
  const codeInputRef = useRef<HTMLInputElement>(null);
  const linkInputRef = useRef<HTMLInputElement>(null);
  // Sao chép ô chỉ đọc: thử Clipboard API trước, bị chặn (trình duyệt
  // không cấp quyền) thì chọn hết nội dung ô rồi copy bằng lệnh cũ.
  const copyValue = async (text: string, input: HTMLInputElement | null, setDone: (value: boolean) => void) => {
    if (!text) return;
    try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 2500); return; }
    catch { /* rơi xuống đường dự phòng bên dưới */ }
    if (input) {
      input.focus();
      input.select();
      try {
        if (document.execCommand("copy")) { setDone(true); setTimeout(() => setDone(false), 2500); return; }
      } catch { /* rơi xuống thông báo chép tay */ }
    }
    toast.info("Chưa sao chép tự động được", "Hãy bấm vào ô, chọn hết và sao chép bằng tay.");
  };
  const copyCode = () => { void copyValue(token ?? "", codeInputRef.current, setCopied); };
  const copyLink = () => { void copyValue(registerLink, linkInputRef.current, setCopiedLink); };
  // Khóa đang bán thì link đăng ký miễn phí không dùng được (máy chủ
  // chặn submitPublicRegistration với khóa có phí) — đừng để giáo viên
  // gửi link chết cho học sinh; học sinh vào bằng mã kích hoạt sau khi mua.
  if (course.priceVnd > 0) return <section className="data-panel registration-link-panel">
    <div className="panel-head"><div><h3>Đăng ký vào lớp cho học sinh</h3><span>Khóa này có phí — học sinh vào bằng mã kích hoạt sau khi mua.</span></div></div>
    <p className="gate-note">Khóa đang bán nên link đăng ký miễn phí không dùng được — học sinh mua khóa rồi nhập mã kích hoạt ở trang khóa học để vào. Tạo mã ở khung “Mã kích hoạt khóa học” phía trên.</p>
  </section>;
  return <section className="data-panel registration-link-panel">
    <div className="panel-head"><div><h3>Đăng ký vào lớp cho học sinh</h3><span>Học sinh điền form (họ tên, email, tỉnh, trường THPT) là vào thẳng lớp này.</span></div></div>
    {link.isPending ? <div className="loading">Đang tải mã đăng ký…</div> : token ? <>
      <div className="registration-link-row">
        <input ref={linkInputRef} readOnly value={registerLink} aria-label="Link đăng ký vào lớp này" onFocus={(e) => e.target.select()} />
        <button type="button" className="primary" onClick={() => { void copyLink(); }}>{copiedLink ? "Đã sao chép ✓" : "Sao chép link"}</button>
      </div>
      <p className="gate-note">Gửi link này cho học sinh — các em mở link là ra thẳng form đăng ký, điền họ tên/email/tỉnh/phường/trường là vào lớp, không cần đăng nhập trước.</p>
      <div className="registration-link-row">
        <input ref={codeInputRef} readOnly value={token} aria-label="Mã đăng ký của khóa này" onFocus={(e) => e.target.select()} />
        <button type="button" className="secondary" onClick={() => { void copyCode(); }}>{copied ? "Đã sao chép ✓" : "Sao chép mã"}</button>
        <button type="button" className={enabled ? "secondary" : "primary"} disabled={setEnabled.isPending} onClick={() => setEnabled.mutate(!enabled)}>{enabled ? "Tắt đăng ký" : "Mở đăng ký"}</button>
      </div>
      <p className="gate-note">Mã đăng ký (dự phòng): học sinh nào đã mở sẵn app thì vào mục “Đăng ký vào lớp” rồi dán mã này. {enabled ? "Đăng ký đang mở — học sinh nộp được form." : "Đăng ký đang tắt — học sinh nhập mã sẽ thấy thông báo đã đóng."}</p>
    </> : <>
      <p className="gate-note">Chưa có mã đăng ký cho khóa này.</p>
      <button type="button" className="primary" disabled={create.isPending} onClick={() => create.mutate()}>{create.isPending ? "Đang tạo…" : "Tạo mã đăng ký"}</button>
    </>}
    {create.error ? <p className="error">{String(create.error)}</p> : null}
    {setEnabled.error ? <p className="error">{String(setEnabled.error)}</p> : null}
  </section>;
}

// Form đăng ký công khai của chính app: học sinh mở link ?register=<token>,
// không cần đăng nhập. Đúng 4 trường: Họ và tên (*), Email (*), Tỉnh/Thành
// phố (sổ xuống *, mặc định Tây Ninh), Trường THPT (sổ xuống + Khác *).
// Không hỏi Phường/Xã nữa (04/12): chỉ có vài trường THPT ở trung tâm
// Tây Ninh cũ nên tên trường đã đủ biết em ở đâu. Sổ Trường chỉ hiện dữ
// liệu đã biết thật trong hệ thống của phạm vi khóa học cộng mục Khác —
// không bịa tên.
function PublicRegistrationForm({ token }: { token: string }) {
  const info = useQuery({ queryKey: ["public-registration", token], queryFn: () => api.getPublicRegistration({ token }), retry: false });
  const [name, setName] = useState("");
  const [magicLoginHint] = useState<{ email: string; courseTitle: string; orderCode: string; hasPassword: boolean; message: string } | null>(() => {
    try {
      const raw = window.sessionStorage.getItem("hghd_magic_login_hint_v511");
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  });
  const [email, setEmail] = useState(() => magicLoginHint?.email ?? "");
  const [password, setPassword] = useState("");
  const [province, setProvince] = useState(DEFAULT_PROVINCE);
  const [schoolChoice, setSchoolChoice] = useState("");
  const [schoolCustom, setSchoolCustom] = useState("");
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; email?: string; password?: string; province?: string; school?: string }>({});
  const [done, setDone] = useState(false);
  const [already, setAlready] = useState(false);
  const school = schoolChoice === OTHER_OPTION_VALUE ? schoolCustom.trim() : schoolChoice;
  const knownSchools = useMemo(() => Array.from(new Set((info.data?.knownSchools ?? []).filter((item) => item.province === province).map((item) => item.school))), [info.data, province]);
  const submitReg = useMutation({
    mutationFn: () => api.submitPublicRegistration({ token, name: name.trim(), email: email.trim(), password, province, school }),
    onSuccess: (result) => { if (result.alreadyRegistered) { setAlready(true); setDone(false); } else { setDone(true); setAlready(false); } },
    onError: (error) => toast.fromError(error, "Không nộp được đăng ký"),
  });
  const validate = (): boolean => {
    const next: typeof errors = {};
    if (name.trim().length < 2) next.name = "Họ và tên là bắt buộc (ít nhất 2 ký tự).";
    if (!email.trim()) next.email = "Email đăng nhập là bắt buộc.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) next.email = "Email chưa đúng định dạng (ví dụ đúng: em@example.com).";
    if (password.length < 6) next.password = "Mật khẩu phải từ 6 ký tự trở lên.";
    if (!province) next.province = "Hãy chọn Tỉnh/Thành phố.";
    if (!school) next.school = "Hãy chọn trường THPT, hoặc chọn “Trường khác” rồi nhập tên trường.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };
  if (info.isPending) return <section className="public-register"><div className="loading">Đang mở form đăng ký…</div></section>;
  if (info.error || !info.data?.found) return <section className="public-register"><h1>Mã đăng ký không đúng</h1><p>Mã đăng ký này không tồn tại hoặc khóa học đã bị gỡ. Hãy kiểm tra lại mã quản trị/đơn vị vận hành đã gửi, hoặc liên hệ đơn vị vận hành qua email ở chân trang để nhận mã mới.</p></section>;
  if (!info.data.enabled) return <section className="public-register"><h1>Đăng ký đã đóng</h1><p>Đơn vị vận hành đã tắt đăng ký của lớp “{info.data.courseTitle}” — hiện không nộp được form. Hãy liên hệ đơn vị vận hành qua email ở chân trang để được hỗ trợ.</p></section>;
  if (done) return <section className="public-register"><h1>Đăng ký thành công</h1><p>Đã đăng ký vào lớp <b>{info.data.courseTitle}</b>.</p><p><b>Bước tiếp theo:</b> vào cổng học sinh, nhập email <b>{email.trim()}</b> và mật khẩu vừa đặt để đăng nhập — không cần chờ mã nữa.</p><button type="button" className="primary big" onClick={() => window.location.assign("/")}>Vào cổng học sinh</button></section>;
  return <section className="public-register">
    <span className="step-no">∑</span>
    <h1>Đăng ký vào lớp</h1>
    <p className="public-register-course"><b>{info.data.courseTitle}</b>{info.data.grade ? <span> · {info.data.grade}</span> : null}</p>
    <p>Điền đúng các mục dưới đây — trường có dấu <RequiredMark /> là bắt buộc.</p>
    {already ? <><p className="error" role="alert">Email này đã đăng ký — email đã là học sinh trong lớp này, không tạo thêm hồ sơ trùng. Hãy dùng email đó để đăng nhập vào cổng học sinh.</p><button type="button" className="secondary" onClick={() => window.location.assign("/")}>Vào cổng học sinh</button></> : null}
    <form noValidate onSubmit={(event) => { event.preventDefault(); if (validate()) submitReg.mutate(); }}>
      <Field label={<>Họ và tên <RequiredMark /></>} error={errors.name} errorId="reg-err-name"><input value={name} onChange={(e) => { setName(e.target.value); setErrors((c) => ({ ...c, name: undefined })); }} aria-required="true" aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? "reg-err-name" : undefined} aria-label="Họ và tên học sinh đăng ký" autoComplete="name" /></Field>
      <Field label={<>Email đăng nhập <RequiredMark /></>} hint="Email + mật khẩu này là tài khoản đăng nhập vào cổng học sinh" error={errors.email} errorId="reg-err-email"><input type="email" value={email} onChange={(e) => { setEmail(e.target.value); setErrors((c) => ({ ...c, email: undefined })); setAlready(false); }} aria-required="true" aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "reg-err-email" : undefined} aria-label="Email đăng nhập của học sinh đăng ký" autoComplete="email" /></Field>
      <PasswordField label="Mật khẩu" value={password} onChange={(value) => { setPassword(value); setErrors((c) => ({ ...c, password: undefined })); }} placeholder="Từ 6 ký tự trở lên" autoComplete="new-password" showNote error={errors.password} errorId="reg-err-password" />
      <Field label={<>Tỉnh/Thành phố <RequiredMark /></>} error={errors.province} errorId="reg-err-province">
        <select value={province} onChange={(e) => { setProvince(e.target.value); setSchoolChoice(""); setSchoolCustom(""); setErrors((c) => ({ ...c, province: undefined })); }} aria-required="true" aria-invalid={Boolean(errors.province)} aria-describedby={errors.province ? "reg-err-province" : undefined} aria-label="Sổ chọn Tỉnh/Thành phố">
          <option value="">— Chọn tỉnh/thành phố —</option>
          {info.data.provinces.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </Field>
      <Field label={<>Trường THPT <RequiredMark /></>} error={errors.school} errorId="reg-err-school">
        <select value={schoolChoice} onChange={(e) => { setSchoolChoice(e.target.value); setErrors((c) => ({ ...c, school: undefined })); }} disabled={!province} aria-required="true" aria-invalid={Boolean(errors.school)} aria-describedby={errors.school ? "reg-err-school" : undefined} aria-label="Sổ chọn Trường THPT">
          <option value="">— Chọn trường THPT —</option>
          {knownSchools.map((item) => <option key={item} value={item}>{item}</option>)}
          <option value={OTHER_OPTION_VALUE}>Trường khác (tự nhập tên trường)</option>
        </select>
        {!province ? <small>Chọn Tỉnh/Thành phố trước.</small> : knownSchools.length ? null : <small>Trường của em chưa có trong hệ thống — chọn “Trường khác” và tự nhập tên trường.</small>}
        {schoolChoice === OTHER_OPTION_VALUE ? <input value={schoolCustom} onChange={(e) => { setSchoolCustom(e.target.value); setErrors((c) => ({ ...c, school: undefined })); }} placeholder="Nhập tên trường THPT của em" aria-label="Tên trường THPT tự nhập" aria-required="true" autoFocus /> : null}
      </Field>
      <PersonalDataConsentCheckbox id="public-reg-consent" checked={consent} onChange={setConsent} />{submitReg.error ? <p className="error">{formatActionError(submitReg.error)}</p> : null}
      <button className="primary big" disabled={submitReg.isPending || !consent}>{submitReg.isPending ? "Đang nộp…" : "Đăng ký vào lớp"}</button>
    </form>
  </section>;
}

// ===== Dọn phiên chủ sở hữu trước khi đăng nhập giáo viên ngoài =====
// Máy chủ ưu tiên phiên chủ sở hữu (cookie HttpOnly `ht-owner-session`)
// hơn token giáo viên (localStorage `ht-teacher-token`): đăng nhập giáo
// viên mới mà cookie chủ sở hữu còn thì mọi action sau đó vẫn chạy dưới
// quyền chủ sở hữu (dữ liệu tạo nhầm vào tài khoản chủ). Cả hai chỗ đăng
// nhập giáo viên thành công (đăng ký + đăng nhập OTP) đều gọi hàm này
// TRƯỚC khi setTeacherToken; lỗi dọn phiên thì vẫn tiếp tục đăng nhập.
function makeClientRequestId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch { /* fallback below */ }
  return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function makeStaffAuthHeaders(): Record<string, string> {
  return {
    "content-type": "application/json",
    "x-requested-with": "XMLHttpRequest",
    "x-request-id": makeClientRequestId(),
  };
}

async function clearOwnerSession(): Promise<void> {
  try {
    await fetch("/api/auth/staff-logout", {
      method: "POST",
      credentials: "same-origin",
      headers: makeStaffAuthHeaders(),
      body: "{}",
    });
  } catch {
    /* dọn phiên lỗi thì vẫn tiếp tục */
  }
}

// ===== Đăng ký giáo viên: TỰ ĐĂNG KÝ dịch vụ cơ bản =====
// ?teacher-register=1 mở form công khai: họ tên / email / mật khẩu (dấu
// * bắt buộc) + ô tick đồng ý điều khoản (dấu *), rồi xác thực mã 6 số
// gửi qua email. Dịch vụ cơ bản: soạn đề từ ma trận / thư viện / ngân
// hàng câu hỏi, gửi đề qua link / mã đề, chấm tự động, xem kết quả của
// đề mình gửi, video riêng tư. Không gồm bán khóa học, mở lớp, quản lý
// lớp hay theo dõi tiến độ dài hạn của từng học sinh.
const TEACHER_PROVINCE_SCHOOL_HINT =
  "✨ Gợi ý nên điền (không bắt buộc): Nhập Tỉnh và Trường của bạn để mỗi khi tạo đề hoặc xuất Word/PDF, hệ thống tự động dàn sẵn khung tiêu đề 2 cột chuẩn đề thi chính thức (SỞ GD&ĐT... / TRƯỜNG... IN HOA cân đối) — không cần gõ lại thủ công.";

function TeacherRegistrationFields({ onSwitchLogin }: { onSwitchLogin?: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [province, setProvince] = useState("");
  const [school, setSchool] = useState("");
  const [consent, setConsent] = useState(false);
  const [sentTo, setSentTo] = useState("");
  const [otp, setOtp] = useState("");
  const [delivery, setDelivery] = useState<"queued" | "unavailable" | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const libraryList = useQuery({
    queryKey: ["exam-library-provinces-teacher"],
    queryFn: () => api.listExamLibrary({ limit: 1 }),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const schoolOptions = useMemo(() => (libraryList.data ? schoolOptionsFor(libraryList.data, province) : []), [libraryList.data, province]);
  const catalogNames = useMemo(() => (libraryList.data ? catalogSchoolNames(libraryList.data) : new Set<string>()), [libraryList.data]);
  const changeProvince = (next: string) => {
    setProvince(next);
    if (school && catalogNames.has(school) && libraryList.data && !schoolOptionsFor(libraryList.data, next).includes(school)) {
      setSchool("");
    }
  };
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);
  const register = useMutation({
    mutationFn: () => api.registerTeacher({ name: name.trim(), email: email.trim(), password, phone: "", subject: "", province: province.trim(), school: school.trim() }),
    onSuccess: (result) => { setSentTo(email.trim()); setDelivery(result.delivery); setCooldown(60); toast.success("Đã gửi mã xác thực", "Kiểm tra email của bạn để lấy mã 6 số — mã có hiệu lực 20 phút."); },
    onError: (error) => toast.fromError(error, "Không đăng ký được"),
  });
  const resend = useMutation({
    mutationFn: () => api.requestTeacherLoginCode({ email: sentTo }),
    onSuccess: (result) => { setDelivery(result.delivery); setCooldown(60); toast.success("Đã gửi lại mã", "Mã mới đã gửi về email của bạn."); },
    onError: (error) => toast.fromError(error, "Không gửi lại được mã"),
  });
  const verify = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/auth/staff-verify-code", {
        method: "POST",
        credentials: "same-origin",
        headers: makeStaffAuthHeaders(),
        body: JSON.stringify({ email: sentTo, code: otp }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; teacher?: { name: string } };
      if (!res.ok) throw new Error(data?.error || "Mã xác thực chưa đúng hoặc đã hết hạn.");
      return data;
    },
    onSuccess: async (result) => {
      setTeacherToken(null);
      try {
        window.localStorage.removeItem("ht-student-session");
        window.localStorage.removeItem("ht-student-code");
        window.localStorage.setItem("ht-teacher-section", "matrices");
      } catch { /* ignore */ }
      try { window.dispatchEvent(new Event("ht-student-session-cleared")); } catch { /* ignore */ }
      toast.success(`Chào ${result.teacher?.name ?? "Thầy/Cô"}`, "Tài khoản giáo viên đã sẵn sàng — bạn dùng dịch vụ cơ bản ngay, không cần chờ duyệt.");
      let postRedirect: string | null = null;
      try {
        postRedirect = window.sessionStorage.getItem("ht-post-auth-redirect");
        if (postRedirect) window.sessionStorage.removeItem("ht-post-auth-redirect");
      } catch { /* ignore */ }
      window.location.replace(postRedirect || "/ma-tran");
    },
    onError: (error) => toast.fromError(error, "Không đăng nhập được"),
  });
  return <>
        <p className="gate-note">Đăng ký tài khoản giáo viên miễn phí để dùng dịch vụ cơ bản: soạn đề từ ma trận, thư viện và ngân hàng câu hỏi; gửi đề qua link / mã đề; chấm tự động và xem kết quả của đề mình gửi. Không gồm bán khóa học, mở lớp hay quản lý lớp. Mã xác thực 6 số sẽ gửi về email.</p>
        {!sentTo ? <form onSubmit={(event) => { event.preventDefault(); register.mutate(); }}>
          <Field required label="Họ tên"><input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={120} autoComplete="name" placeholder="Ví dụ: Nguyễn Văn A" /></Field>
          <Field required label="Email đăng nhập"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={200} autoComplete="email" placeholder="Ví dụ: email@gmail.com" /></Field>
          <PasswordField label="Mật khẩu" value={password} onChange={setPassword} placeholder="Từ 6 ký tự trở lên" autoComplete="new-password" showNote />
          <div style={{ padding: "10px 12px", borderRadius: 10, background: "rgba(31, 138, 112, 0.08)", border: "1px solid rgba(31, 138, 112, 0.35)", fontSize: 12.5, lineHeight: 1.5, margin: "8px 0" }}>
            {TEACHER_PROVINCE_SCHOOL_HINT}
          </div>
          <Field label="Tỉnh / Thành phố (Sở GD&ĐT)">
            {libraryList.data ? (
              <div style={{ display: "grid", gap: 6 }}>
                <ProvinceSelect list={libraryList.data} value={province} onChange={changeProvince} ariaLabel="Chọn tỉnh / thành phố (Sở GD&ĐT)" />
                <input value={province} onChange={(e) => setProvince(e.target.value)} maxLength={120} autoComplete="off" placeholder="Hoặc gõ tự do tên Tỉnh / Sở GD&ĐT (không bắt buộc)" />
              </div>
            ) : (
              <input value={province} onChange={(e) => setProvince(e.target.value)} maxLength={120} autoComplete="off" placeholder="Ví dụ: Tây Ninh (không bắt buộc)" />
            )}
          </Field>
          <Field label="Trường giảng dạy">
            {libraryList.data ? (
              <SchoolCombobox value={school} onChange={setSchool} options={schoolOptions} ariaLabel="Chọn hoặc nhập trường giảng dạy" placeholder={province ? "Chọn trường trong tỉnh hoặc gõ tự do…" : "Gõ tên trường giảng dạy (không bắt buộc)"} />
            ) : (
              <input value={school} onChange={(e) => setSchool(e.target.value)} maxLength={140} autoComplete="off" placeholder="Ví dụ: THPT Hoàng Lê Kha (không bắt buộc)" />
            )}
          </Field>
          <PersonalDataConsentCheckbox id="teacher-reg-consent" checked={consent} onChange={setConsent} />
          {register.error ? <p className="error">{formatActionError(register.error)}</p> : null}
          <button type="submit" className="primary" disabled={register.isPending || !consent || name.trim().length < 2 || !email.trim() || password.length < 6}>{register.isPending ? "Đang đăng ký…" : "Đăng ký & gửi mã xác thực"}</button>
          <div className="row-actions">{onSwitchLogin ? <button type="button" className="text-button" onClick={onSwitchLogin}>Đã có tài khoản? Đăng nhập</button> : <><a className="text-button" href="/">← Về trang chính</a><a className="text-button" href="/tron-de">Công cụ Trộn đề Word MathType (GV) →</a>
        <a className="text-button" href="/?teacher-login=1">Đã có tài khoản? Đăng nhập</a></>}</div>
        </form> : <form onSubmit={(event) => { event.preventDefault(); verify.mutate(); }}>
          <div className="field"><span>Mã 6 số đã gửi tới {sentTo} <span className="required-mark" aria-hidden="true">*</span></span><OtpSixDigitsInput value={otp} onChange={(next) => { setOtp(next); if (verify.error) verify.reset(); }} onComplete={() => { if (!verify.isPending) verify.mutate(); }} disabled={verify.isPending} error={Boolean(verify.error)} ariaLabel={`Mã 6 số đã gửi tới ${sentTo}`} /></div>
          {delivery === "queued" ? <small className="gate-note">Mã đang được gửi — kiểm tra cả mục Spam/Quảng cáo nếu chưa thấy sau vài phút. Mã có hiệu lực 20 phút và chỉ dùng một lần.</small> : <small className="gate-note">Hệ thống chưa xác nhận gửi được email tự động. Nếu chưa nhận được thư, hãy thử gửi lại mã — mã vẫn dùng được trong 20 phút.</small>}
          {verify.error ? <p className="error">{formatActionError(verify.error)}</p> : null}
          {resend.error ? <p className="error">{formatActionError(resend.error)}</p> : null}
          <button type="submit" className="primary" disabled={verify.isPending || otp.length < 6}>{verify.isPending ? "Đang kiểm tra mã…" : "Xác thực & vào trang giáo viên"}</button>
          <div className="row-actions"><button type="button" className="secondary" disabled={cooldown > 0 || resend.isPending} onClick={() => resend.mutate()}>{cooldown > 0 ? `Gửi lại mã (${cooldown}s)` : resend.isPending ? "Đang gửi lại…" : "Gửi lại mã"}</button><button type="button" className="text-button" onClick={() => { setSentTo(""); setOtp(""); setDelivery(null); }}>Dùng email khác</button></div>
        </form>}
  </>;
}

// Trang riêng ?teacher-register=1: cùng panel gọn như cổng đăng nhập,
// không khối tiêu đề lớn riêng (đối xứng học sinh/giáo viên).
function TeacherRegistrationForm() {
  return <>
    <PublicHeader onLogin={(intent) => window.location.assign(intent === "register" ? "/?teacher-register=1" : "/?teacher-login=1")} />
    <div className="page-wrap"><section className="student-gate gate-no-copy" aria-label="Đăng ký giáo viên">
      <div className="gate-panel"><TeacherRegistrationFields /></div>
    </section></div>
    <SiteFooter />
  </>;
}

// ===== Gửi thông báo đẩy cho cả lớp (FCM, migration 0051) =====
// Giáo viên soạn tiêu đề + nội dung rồi gửi tới điện thoại của học sinh
// đã vào lớp (chỉ em nào bật nhận thông báo lớp và đã cài app). Gửi qua
// announceToClass; máy chủ chưa có key Firebase thì báo rõ chứ không
// giả vờ đã gửi.
function ClassAnnounceForm({ courseId }: { courseId: number }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const announce = useMutation({
    mutationFn: () => api.announceToClass({ courseId, title: title.trim(), body: body.trim() }),
    onSuccess: (result) => {
      setTitle("");
      setBody("");
      if (!result.fcmConfigured) toast.info("Chưa gửi được thông báo", "Máy chủ chưa có key Firebase — thông báo đẩy đang tắt. Học sinh vẫn xem được nội dung khi vào lớp.");
      else if (result.sent === 0) toast.info("Chưa gửi được cho em nào", "Các em trong lớp chưa cài app hoặc chưa bật nhận thông báo lớp.");
      else toast.success(`Đã gửi thông báo cho ${result.sent} học sinh`, result.sent < result.recipients ? `${result.recipients - result.sent} em chưa cài app hoặc chưa bật nhận thông báo nên chưa nhận được.` : "Các em sẽ thấy thông báo trên điện thoại.");
    },
    onError: (error) => toast.fromError(error, "Không gửi được thông báo"),
  });
  return <form className="class-announce-form" onSubmit={(event) => { event.preventDefault(); announce.mutate(); }}>
    <h4>Thông báo cho lớp</h4>
    <p className="gate-note">Gửi thông báo đẩy tới điện thoại của học sinh đã vào lớp. Chỉ em nào bật nhận thông báo lớp và đã cài app mới nhận được.</p>
    <Field required label="Tiêu đề"><input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={120} placeholder="Ví dụ: Kiểm tra chương 3 vào thứ 7" /></Field>
    <Field required label="Nội dung"><textarea value={body} onChange={(e) => setBody(e.target.value)} required maxLength={500} rows={3} placeholder="Ví dụ: Thứ 7 kiểm tra chương 3, các em ôn lại dạng bài trọng tâm rồi vào app làm thử một đề." /></Field>
    {announce.error ? <p className="error">{String(announce.error)}</p> : null}
    <button type="submit" className="primary" disabled={announce.isPending || !title.trim() || !body.trim()}>{announce.isPending ? "Đang gửi…" : "Gửi thông báo cho lớp"}</button>
  </form>;
}

// ===== Quản lý lớp của giáo viên ngoài (đa giáo viên, Giai đoạn 1) =====
// Mã lớp 6 ký tự + link mời, công tắc tự động duyệt, danh sách học sinh
// chờ duyệt / đã vào, và thêm học sinh bằng tay qua email (gửi thư mời).
function ClassMembersPanel({ course }: { course: CourseSummary }) {
  const queryClient = useQueryClient();
  const members = useQuery({ queryKey: ["class-members", course.id], queryFn: () => api.listClassMembers({ courseId: course.id }) });
  const [autoApprove, setAutoApprove] = useState(course.autoApprove);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [copied, setCopied] = useState("");
  const joinLink = course.classCode ? `${window.location.origin}/?join=${course.classCode}` : "";
  const copyText = async (text: string, key: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(""), 2500); return; }
    catch { /* Clipboard bị chặn — học sinh/giáo viên chép tay từ ô chỉ đọc */ }
    toast.info("Chưa sao chép tự động được", "Hãy bấm vào ô, chọn hết và sao chép bằng tay.");
  };
  const setAuto = useMutation({
    mutationFn: (next: boolean) => api.setClassAutoApprove({ courseId: course.id, autoApprove: next }),
    onSuccess: async (_result, next) => { setAutoApprove(next); await queryClient.invalidateQueries({ queryKey: ["workspace"] }); toast.success(next ? "Đã bật tự động duyệt" : "Đã tắt tự động duyệt", next ? "Học sinh xin vào lớp bằng mã lớp sẽ vào ngay, không cần bạn duyệt tay." : "Học sinh xin vào sẽ ở trạng thái chờ duyệt — bạn duyệt từng em bên dưới."); },
    onError: (error) => toast.fromError(error, "Không đổi được tự động duyệt"),
  });
  const setMember = useMutation({
    mutationFn: ({ membershipId, action }: { membershipId: number; action: "approve" | "remove" }) => api.setClassMemberStatus({ membershipId, action }),
    onSuccess: async (_result, { action }) => { await queryClient.invalidateQueries({ queryKey: ["class-members", course.id] }); await queryClient.invalidateQueries({ queryKey: ["student-insights"] }); toast.success(action === "approve" ? "Đã duyệt học sinh vào lớp" : "Đã xóa học sinh khỏi lớp"); },
    onError: (error) => toast.fromError(error, "Không cập nhật được học sinh"),
  });
  const invite = useMutation({
    mutationFn: () => api.inviteStudentToClass({ courseId: course.id, email: inviteEmail.trim(), name: inviteName.trim() }),
    onSuccess: async (result) => { setInviteName(""); setInviteEmail(""); await queryClient.invalidateQueries({ queryKey: ["class-members", course.id] }); await queryClient.invalidateQueries({ queryKey: ["student-insights"] }); toast.success("Đã thêm học sinh vào lớp", result.delivery === "queued" ? `Thư mời kèm mã lớp đã gửi tới ${inviteEmail.trim()} — em đăng nhập rồi vào mục Khóa học của em để vào lớp.` : "Chưa gửi được thư mời tự động — hãy gửi mã lớp cho em bằng kênh riêng của bạn."); },
    onError: (error) => toast.fromError(error, "Không thêm được học sinh"),
  });
  // Khóa cũ chưa có mã (chủ app tạo trước 10/12): sinh mã ngay tại đây.
  const ensureCode = useMutation({
    mutationFn: () => api.ensureClassCode({ courseId: course.id }),
    onSuccess: async (result) => { await queryClient.invalidateQueries({ queryKey: ["workspace"] }); toast.success("Đã tạo mã lớp", `Mã lớp của lớp này là ${result.classCode} — gửi mã cho học sinh để các em xin vào.`); },
    onError: (error) => toast.fromError(error, "Không tạo được mã lớp"),
  });
  const pending = (members.data?.members ?? []).filter((m) => m.status === "pending");
  const approved = (members.data?.members ?? []).filter((m) => m.status === "approved");
  return <section className="data-panel class-members-panel">
    <div className="panel-head"><div><h3>Học sinh trong lớp</h3><span>Mã lớp + link mời · duyệt học sinh xin vào · thêm học sinh bằng email.</span></div></div>
    {course.classCode ? <div className="class-code-row">
      <div><span>Mã lớp</span><strong>{course.classCode}</strong></div>
      <button type="button" className="secondary" onClick={() => { void copyText(course.classCode ?? "", "code"); }}>{copied === "code" ? "Đã sao chép ✓" : "Sao chép mã lớp"}</button>
      <button type="button" className="secondary" onClick={() => { void copyText(joinLink, "link"); }}>{copied === "link" ? "Đã sao chép ✓" : "Sao chép link mời"}</button>
    </div> : <div className="class-code-row">
      <div><span>Mã lớp</span><strong>Chưa có mã lớp</strong></div>
      <button type="button" className="secondary" disabled={ensureCode.isPending} onClick={() => ensureCode.mutate()}>{ensureCode.isPending ? "Đang tạo…" : "Tạo mã lớp"}</button>
    </div>}
    <p className="gate-note">Gửi mã lớp hoặc link mời cho học sinh — các em đăng nhập rồi vào mục “Khóa học của em”, nhập mã lớp là xin vào.</p>
    {course.priceVnd > 0 ? <p className="gate-note">Khóa này đang bán — học sinh không vào được bằng mã lớp; các em mua rồi nhập mã kích hoạt để vào. Muốn cho em nào vào miễn phí thì thêm bằng email bên dưới.</p> : null}
    <label className="checkbox-row"><input type="checkbox" checked={autoApprove} disabled={setAuto.isPending} onChange={(e) => setAuto.mutate(e.target.checked)} /> Tự động duyệt học sinh xin vào lớp</label>
    {setAuto.error ? <p className="error">{String(setAuto.error)}</p> : null}
    {members.isPending ? <div className="loading">Đang tải danh sách học sinh…</div> : members.error ? <p className="error">Không tải được danh sách học sinh: {String(members.error)}</p> : <>
      {pending.length ? <div className="class-members-group"><h4>Chờ duyệt ({pending.length})</h4>{pending.map((m) => <div key={m.membershipId} className="class-member-row"><div><b>{m.name}</b><small>{m.className}{m.email ? ` · ${m.email}` : ""}</small></div><div className="row-actions"><button type="button" className="primary" disabled={setMember.isPending} onClick={() => setMember.mutate({ membershipId: m.membershipId, action: "approve" })}>Duyệt vào lớp</button><button type="button" className="text-button muted" disabled={setMember.isPending} onClick={() => setMember.mutate({ membershipId: m.membershipId, action: "remove" })}>Từ chối</button></div></div>)}</div> : <p className="gate-note">Không có học sinh nào đang chờ duyệt.</p>}
      {approved.length ? <div className="class-members-group"><h4>Đã vào lớp ({approved.length})</h4>{approved.map((m) => <div key={m.membershipId} className="class-member-row"><div><b>{m.name}</b><small>{m.className}{m.email ? ` · ${m.email}` : ""}</small></div><button type="button" className="text-button muted" disabled={setMember.isPending} onClick={() => setMember.mutate({ membershipId: m.membershipId, action: "remove" })}>Xóa khỏi lớp</button></div>)}</div> : <p className="gate-note">Chưa có học sinh nào trong lớp.</p>}
    </>}
    {setMember.error ? <p className="error">{String(setMember.error)}</p> : null}
    <form className="class-invite-form" onSubmit={(event) => { event.preventDefault(); invite.mutate(); }}>
      <h4>Thêm học sinh bằng email</h4>
      <div className="form-grid">
        <Field required label="Họ và tên học sinh"><input value={inviteName} onChange={(e) => setInviteName(e.target.value)} required minLength={2} placeholder="Ví dụ: Nguyễn Văn A" /></Field>
        <Field required label="Email học sinh"><input type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} required placeholder="Ví dụ: email@gmail.com" /></Field>
      </div>
      <small className="gate-note">Học sinh được thêm sẽ vào lớp ngay và nhận thư mời kèm mã lớp (nếu gửi được email). Học sinh chưa có hồ sơ thì hệ thống tạo mới theo lớp này.</small>
      {invite.error ? <p className="error">{String(invite.error)}</p> : null}
      <button type="submit" className="primary" disabled={invite.isPending || !inviteName.trim() || !inviteEmail.trim()}>{invite.isPending ? "Đang thêm…" : "Thêm vào lớp"}</button>
    </form>
    <ClassAnnounceForm courseId={course.id} />
  </section>;
}

function CourseBuilder({ course, onBack, onPreview, isTeacher = false }: { course: CourseSummary; onBack: () => void; onPreview: () => void; isTeacher?: boolean }) {
  const queryClient = useQueryClient();
  const detail = useQuery({ queryKey: ["course", course.id], queryFn: () => api.getCourse({ id: course.id }) });
  const [showLesson, setShowLesson] = useState(false);
  const [questionFor, setQuestionFor] = useState<number | null>(null);
  const [editingInfo, setEditingInfo] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  // Sao chép mã lớp ở header chi tiết khóa (mọi chỗ hiện mã đều phải có
  // nút copy — phản hồi của Alpha 10/12).
  const [copiedHead, setCopiedHead] = useState(false);
  const copyHeadCode = async () => {
    if (!course.classCode) return;
    try { await navigator.clipboard.writeText(course.classCode); setCopiedHead(true); setTimeout(() => setCopiedHead(false), 2500); return; }
    catch { /* Clipboard bị chặn — chép tay từ mã hiện trên màn hình */ }
    toast.info("Chưa sao chép tự động được", "Hãy bấm vào mã lớp, chọn hết và sao chép bằng tay.");
  };
  // Mục 12: chi tiết khóa học tách thành tab con thay vì 1 trang dài —
  // giáo viên ngoài: Bài học | Học sinh & duyệt (mã lớp + duyệt + thêm
  // HS nằm trong ClassMembersPanel) | Mã kích hoạt (mã bán khóa + link
  // đăng ký — chỉ khóa của chính mình); chủ sở hữu: Bài học | Học sinh &
  // duyệt | Mã kích hoạt (mã + link đăng ký) | Giá & xuất bản (form sửa
  // thông tin khóa). Từ 10/12 chủ sở hữu cũng có tab Học sinh & duyệt
  // (trước đây chỉ giáo viên ngoài mới thấy mã lớp + nút sao chép).
  type CourseTab = "lessons" | "exam_pack" | "students" | "codes" | "price";
  const looksLikeExamPack = !isTeacher && /10\+10|2\+2|gói khởi động|tổ hợp.*đề/i.test(course.title);
  const [courseTab, setCourseTab] = useState<CourseTab>(() => (looksLikeExamPack ? "exam_pack" : "lessons"));
  const courseTabs: { key: CourseTab; label: string }[] = isTeacher
    ? [{ key: "lessons", label: "Bài học" }, { key: "students", label: "Học sinh & duyệt" }, { key: "codes", label: "Mã kích hoạt" }]
    : [
        ...(looksLikeExamPack
          ? [{ key: "exam_pack" as const, label: "🎯 Phòng luyện đề & Video câu khó" }, { key: "lessons" as const, label: "Bài học bổ trợ" }]
          : [{ key: "lessons" as const, label: "Bài học" }, { key: "exam_pack" as const, label: "🎯 Phòng luyện đề & Video câu khó" }]),
        { key: "students", label: "Học sinh & duyệt" },
        { key: "codes", label: "Mã kích hoạt" },
        { key: "price", label: "Giá & xuất bản" },
      ];
  const removeLesson = useMutation({ mutationFn: (id: number) => api.deleteLesson({ id }), onSuccess: async () => { setDeleteId(null); await queryClient.invalidateQueries({ queryKey: ["course", course.id] }); await queryClient.invalidateQueries({ queryKey: ["workspace"] }); toast.success("Đã xóa bài học", "Bài học và các câu hỏi của bài đã được gỡ khỏi khóa học."); }, onError: (error) => toast.fromError(error, "Không xóa được bài học") });
  if (detail.isPending) return <div className="loading">Đang mở khóa học…</div>;
  if (detail.error || !detail.data) return <p className="error">Không thể mở khóa học: {String(detail.error)}</p>;
  return (
    <section className="builder">
      <FloatingBackButton onClick={onBack}>← {isTeacher ? "Tất cả lớp học" : "Tất cả khóa học"}</FloatingBackButton>
      <header className="course-head"><div><span className={`status ${course.status}`}>{course.status === "published" ? (course.priceVnd === 0 ? "Miễn phí" : "Đang mở bán") : "Bản nháp"}</span><h1>{typeof course.title === "string" && (course.title.includes("$") || course.title.includes("\\")) ? <MathText>{course.title}</MathText> : course.title}</h1><p>{course.grade}{course.classCode ? ` · Mã lớp: ${course.classCode}` : ""}{isTeacher ? (course.priceVnd > 0 ? ` · ${money.format(course.priceVnd)}` : "") : ` · ${money.format(course.priceVnd)}`}</p></div><div className="head-actions">{course.classCode ? <button type="button" className="secondary" onClick={() => { void copyHeadCode(); }}>{copiedHead ? "Đã sao chép ✓" : "Sao chép mã lớp"}</button> : null}<button className="secondary" onClick={() => { if (isTeacher) setEditingInfo((v) => !v); else setCourseTab("price"); }}>Sửa thông tin</button><button className="primary" onClick={onPreview}>Xem như học sinh</button></div></header>
      {editingInfo && isTeacher ? <CourseForm initial={course} isTeacher={isTeacher} onDone={() => setEditingInfo(false)} /> : null}
      <nav className="bank-tabs" aria-label="Các phần của khóa học">
        {courseTabs.map((tab) => <button key={tab.key} type="button" className={courseTab === tab.key ? "active" : ""} aria-pressed={courseTab === tab.key} onClick={() => setCourseTab(tab.key)}>{tab.label}</button>)}
      </nav>
      {courseTab === "exam_pack" && !isTeacher ? (
        <div className="data-panel" style={{ border: "1.5px solid #86efac", background: "#f0fdf4", padding: 16 }}>
          <strong style={{ color: "#065f46", fontSize: 15, display: "block", marginBottom: 6 }}>
            🎛️ Đã hợp nhất Quản trị Đề thi · Video · Bài học về 1 Cửa Duy Nhất (Admin Studio V5.0)
          </strong>
          <p style={{ margin: 0, fontSize: 13.5, color: "#334155" }}>
            Để tránh chỉnh sửa chồng chéo ở 2 nơi khác nhau, toàn bộ thao tác gắn Đề thi vào Khóa học, Nạp đề LaTeX 0% AI, chọn Video có xem thử trực quan và chỉnh Bài học 3 Ngăn đều được thực hiện tập trung tại mục <b>Quản trị Mặt tiền &amp; Học liệu 1–1 (Tab 3: Học liệu &amp; Đề thi Khóa học)</b>.
          </p>
        </div>
      ) : null}
      {courseTab === "students" ? <><OfflineClassAccessPanel courseId={course.id} courseTitle={course.title} mode="bulk_first" /><ClassMembersPanel course={course} /></> : null}
      {courseTab === "codes" ? <><OfflineClassAccessPanel courseId={course.id} courseTitle={course.title} mode="codes_first" /><RegistrationLinkPanel course={course} /></> : null}
      {courseTab === "price" && !isTeacher ? <CourseForm initial={course} isTeacher={isTeacher} onDone={() => setCourseTab("lessons")} /> : null}
      {courseTab === "lessons" ? <>
      <div className="timeline-heading"><div><span className="step-no">02</span><h2>Nội dung khóa học</h2></div><button className="primary" onClick={() => setShowLesson((v) => !v)}>{showLesson ? "Đóng" : "+ Thêm bài học"}</button></div>
      {showLesson ? <AddLessonForm courseId={course.id} courseGrade={course.grade} onAdded={() => setShowLesson(false)} /> : null}
      {detail.data.lessons.length === 0 ? <div className="inline-empty"><b>Chưa có bài học.</b><span>Thêm video đầu tiên để tạo nhịp học cho khóa này.</span></div> : <ol className="lesson-timeline">{detail.data.lessons.map((lesson, index) => <li key={lesson.id}><div className="lesson-index">{String(index + 1).padStart(2, "0")}</div><div className="lesson-body"><div className="lesson-title-row"><div><h3>{typeof lesson.title === "string" && (lesson.title.includes("$") || lesson.title.includes("\\")) ? <MathText>{lesson.title}</MathText> : lesson.title}</h3><p>{lesson.durationMinutes ? `${lesson.durationMinutes} phút` : "Chưa đặt thời lượng"} · {lesson.questions.length} câu hỏi</p></div><div className="lesson-actions"><button className="secondary" onClick={() => setQuestionFor(questionFor === lesson.id ? null : lesson.id)}>+ Câu hỏi</button>{deleteId === lesson.id ? <><button className="danger" onClick={() => removeLesson.mutate(lesson.id)}>Xóa thật</button><button className="text-button" onClick={() => setDeleteId(null)}>Hủy</button></> : <button className="icon-button" aria-label={`Xóa bài ${lesson.title}`} onClick={() => setDeleteId(lesson.id)}>×</button>}</div></div>{lesson.summary ? <p className="lesson-summary">{typeof lesson.summary === "string" && (lesson.summary.includes("$") || lesson.summary.includes("\\")) ? <MathText>{lesson.summary}</MathText> : lesson.summary}</p> : null}{lesson.videoUrl ? <span className="media-ready">Video đã sẵn sàng</span> : <span className="media-missing">Chưa có video</span>}{questionFor === lesson.id ? <AddQuestionForm lessonId={lesson.id} onAdded={() => setQuestionFor(null)} /> : null}</div></li>)}</ol>}
      </> : null}
    </section>
  );
}

function Quiz({ lesson, accessCode, sessionToken }: { lesson: Lesson; accessCode?: string; sessionToken?: string }) {
  const queryClient = useQueryClient();
  const [answers, setAnswers] = useState<number[]>(() => lesson.questions.map(() => -1));
  // Thời gian từng câu cho RTE: khoảng từ lần chọn đáp án trước (hoặc
  // lúc mở bài) tới lần chọn đáp án câu này.
  const lastPickAt = useRef(Date.now());
  const timePerQuestion = useRef<number[]>(lesson.questions.map(() => 0));
  const submit = useMutation({
    mutationFn: () => api.submitQuiz({ lessonId: lesson.id, answers, timeSpentMsPerQuestion: timePerQuestion.current, accessCode, sessionToken }),
    onSuccess: (result) => { toast.success("Đã nộp bài luyện", `Kết quả: đúng ${result.score}/${result.total} câu. Xem lời giải ngay bên dưới nhé.`); queryClient.invalidateQueries({ queryKey: ["student-dashboard", accessCode] }); queryClient.invalidateQueries({ queryKey: ["student-dashboard-session", sessionToken] }); queryClient.invalidateQueries({ queryKey: ["student-missions"] }); void queryClient.invalidateQueries({ queryKey: ["adaptive-mastery"] }); },
    onError: (error) => toast.fromError(error, "Không nộp được bài"),
  });
  if (!lesson.questions.length) return <div className="inline-empty compact"><b>Bài này chưa có bài tập.</b><span>Học sinh có thể xem video trước.</span></div>;
  return <div className="quiz"><div className="quiz-head"><span>Bài kiểm tra nhanh</span><b>{lesson.questions.length} câu</b></div>{lesson.questions.map((question, qIndex) => { const result = submit.data?.results[qIndex]; return <fieldset key={question.id} className={result ? (result.correct ? "question correct" : "question wrong") : "question"}><legend><b>Câu {qIndex + 1}.</b> <MathText>{question.prompt}</MathText></legend>{question.options.map((option, index) => <label className="answer" key={index}><input type="radio" name={`q-${question.id}`} aria-label={`Chọn đáp án ${String.fromCharCode(65 + index)}: ${option}`} checked={answers[qIndex] === index} disabled={Boolean(submit.data)} onChange={() => { const now = Date.now(); timePerQuestion.current[qIndex] = now - lastPickAt.current; lastPickAt.current = now; setAnswers((current) => current.map((value, i) => i === qIndex ? index : value)); }} /><span>{String.fromCharCode(65 + index)}. <MathText>{stripDuplicateOptionLabel(option, String.fromCharCode(65 + index))}</MathText></span></label>)}{result ? <div className="explanation">{!result.correct && result.adaptive?.isRapidGuess ? <b>Chưa đúng</b> : <><b>{result.correct ? "Chính xác" : `Đáp án đúng: ${String.fromCharCode(65 + result.correctIndex)}`}</b><MathText className="explanation-text">{result.explanation}</MathText>{result.explanation ? <SolutionStepTutor targetKind="lesson" targetId={question.id} explanationTex={result.explanation} level={3} accessCode={accessCode} sessionToken={sessionToken} /> : null}</>}{!result.correct ? <AdaptiveWrongHelp questionId={question.id} adaptive={result.adaptive} accessCode={accessCode} sessionToken={sessionToken} /> : null}</div> : null}</fieldset>; })}{submit.data ? <div className="score"><div><span>Kết quả</span>{accessCode || sessionToken ? <small>{submit.data.saved ? "Đã lưu vào hồ sơ học tập" : "Chưa thể lưu kết quả"}</small> : null}</div><strong>{submit.data.score}/{submit.data.total}</strong><button className="secondary" onClick={() => { setAnswers(lesson.questions.map(() => -1)); timePerQuestion.current = lesson.questions.map(() => 0); lastPickAt.current = Date.now(); submit.reset(); }}>Làm lại</button></div> : <button className="primary" onClick={() => submit.mutate()} disabled={answers.includes(-1) || submit.isPending}>{submit.isPending ? "Đang chấm…" : "Nộp bài và xem lời giải"}</button>}</div>;
}

function VideoPlayer({ src, title }: { src: string; title: string }) {
  let embedUrl: string | null = null;
  try {
    const url = new URL(src);
    if (url.hostname === "youtu.be") {
      const id = url.pathname.split("/").filter(Boolean)[0];
      if (id && /^[A-Za-z0-9_-]{6,20}$/.test(id)) embedUrl = `https://www.youtube.com/embed/${id}`;
    } else if (url.hostname === "www.youtube.com" || url.hostname === "youtube.com") {
      const id = url.searchParams.get("v");
      if (id && /^[A-Za-z0-9_-]{6,20}$/.test(id)) embedUrl = `https://www.youtube.com/embed/${id}`;
    } else if (url.hostname === "vimeo.com" || url.hostname === "www.vimeo.com") {
      const id = url.pathname.split("/").filter(Boolean)[0];
      if (id && /^\d+$/.test(id)) embedUrl = `https://player.vimeo.com/video/${id}`;
    }
  } catch {
    embedUrl = null;
  }
  if (embedUrl) return <iframe src={embedUrl} title={title} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen />;
  return <video controls preload="metadata" src={src}>Trình duyệt không hỗ trợ video.</video>;
}

// Hộp đăng ký / đăng nhập ngay tại trang khóa (mua kiểu web bán hàng,
// Alpha 10/12): khách bấm "Mua khóa học" thì đăng ký tài khoản mới
// (họ tên + email + mật khẩu) hoặc đăng nhập tài khoản đã có — xong là
// hiện ngay panel QR, không bắt quay lại cổng học sinh. Đăng ký dùng
// action registerStudent (chỉ tạo tài khoản, không ghi danh vào khóa).
function CourseAuthBox({ courseId, pendingCode, initialTab = "register", onSession, onClose }: { courseId: number; pendingCode?: string; initialTab?: "register" | "login"; onSession: (token: string) => void; onClose: () => void }) {
  const [tab, setTab] = useState<"register" | "login" | "code">(initialTab);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [consent, setConsent] = useState(false);
  const [sentTo, setSentTo] = useState("");
  const [otp, setOtp] = useState("");
  const [delivery, setDelivery] = useState<"queued" | "unavailable" | null>(null);
  const finishLogin = (token: string, method: "password" | "email_code") => {
    onSession(token);
    void registerStudentPushToken(token);
    void api.logStudentLogin({ sessionToken: token, method, device: collectDeviceInfo() }).catch(() => undefined);
    toast.success("Đăng nhập thành công", "Chào em — giờ tạo đơn mua và chuyển khoản đúng mã đơn nhé.");
  };
  const register = useMutation({
    mutationFn: () => api.registerStudent({ courseId, name: name.trim(), email: email.trim(), password }),
    onSuccess: (result) => { finishLogin(result.sessionToken, "password"); },
    onError: (error) => toast.fromError(error, "Không đăng ký được"),
  });
  const loginPassword = useMutation({
    mutationFn: () => api.loginStudentWithPassword({ email: email.trim(), password }),
    onSuccess: (result) => { finishLogin(result.sessionToken, "password"); },
    onError: (error) => toast.fromError(error, "Không đăng nhập được"),
  });
  const requestCode = useMutation({
    mutationFn: () => api.requestEmailLoginCode({ email: email.trim() }),
    onSuccess: (result) => { setSentTo(email.trim()); setDelivery(result.delivery); },
    onError: (error) => toast.fromError(error, "Không gửi được mã"),
  });
  const verify = useMutation({
    mutationFn: () => api.verifyEmailLoginCode({ email: email.trim(), code: otp }),
    onSuccess: (result) => { finishLogin(result.sessionToken, "email_code"); },
    onError: (error) => toast.fromError(error, "Mã chưa đúng"),
  });
  return <div className="order-panel buy-panel">
    <h2>{tab === "register" ? "Đăng ký để mua khóa học" : "Đăng nhập để mua khóa học"}</h2>
    {pendingCode ? <p className="gate-note">Mã kích hoạt <code>{pendingCode}</code> đã lưu — đăng nhập xong mã sẽ tự nhập, không cần gõ lại.</p> : null}
    <div className="status-chips" role="group" aria-label="Đăng ký hay đăng nhập"><button type="button" className={tab === "register" ? "active" : ""} onClick={() => setTab("register")}>Đăng ký mới</button><button type="button" className={tab === "login" || tab === "code" ? "active" : ""} onClick={() => setTab("login")}>Đã có tài khoản</button></div>
    {tab === "register" ? <form onSubmit={(event) => { event.preventDefault(); register.mutate(); }}>
      <Field required label="Họ tên"><input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} autoComplete="name" placeholder="Ví dụ: Nguyễn Văn A" /></Field>
      <Field required label="Email đăng nhập"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" placeholder="Ví dụ: email@gmail.com" /></Field>
      <PasswordField label="Mật khẩu" value={password} onChange={setPassword} placeholder="Từ 6 ký tự trở lên" autoComplete="new-password" />
      <PersonalDataConsentCheckbox id="course-auth-reg-consent" checked={consent} onChange={setConsent} />
      {register.error ? <p className="error">{String(register.error)}</p> : null}
      <button className="primary" disabled={register.isPending || !consent || name.trim().length < 2 || !email.trim() || password.length < 6}>{register.isPending ? "Đang tạo tài khoản…" : "Đăng ký & tiếp tục mua"}</button>
      <div className="row-actions"><button type="button" className="text-button" onClick={onClose}>Để sau</button></div>
    </form> : tab === "login" ? <form onSubmit={(event) => { event.preventDefault(); loginPassword.mutate(); }}>
      <Field required label="Email đăng nhập"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" placeholder="Ví dụ: email@gmail.com" /></Field>
      <PasswordField label="Mật khẩu" value={password} onChange={setPassword} placeholder="Nhập mật khẩu" autoComplete="current-password" />
      {loginPassword.error ? (
        <div className="error-with-recovery" role="alert">
          <p className="error">{String(loginPassword.error)}</p>
          <p className="gate-note">Lưu ý: Mật khẩu Học sinh độc lập với mật khẩu Giáo viên. Nếu tài khoản của em (ví dụ vừa mở Vé 39k) chưa đặt mật khẩu Học sinh riêng, hãy nhận mã 6 số qua email để vào học và đặt mật khẩu mới.</p>
          <button
            type="button"
            className="secondary"
            disabled={requestCode.isPending}
            onClick={() => {
              setTab("code");
              if (email.trim()) requestCode.mutate();
            }}
          >
            {requestCode.isPending ? "Đang gửi mã…" : "Nhận mã 6 số qua email"}
          </button>
        </div>
      ) : null}
      <button className="primary" disabled={loginPassword.isPending || !email.trim() || !password}>{loginPassword.isPending ? "Đang kiểm tra…" : "Đăng nhập"}</button><TermsLinks />
      <div className="row-actions"><button type="button" className="text-button" onClick={() => setTab("code")}>Quên mật khẩu / nhận mã qua email</button><button type="button" className="text-button" onClick={onClose}>Để sau</button></div>
    </form> : (!sentTo ? <form onSubmit={(event) => { event.preventDefault(); requestCode.mutate(); }}>
      <Field required label="Email đăng nhập"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" placeholder="Ví dụ: email@gmail.com" /></Field>
      <small className="gate-note">Mã 6 số gửi qua email, hiệu lực 20 phút.</small>
      {requestCode.error ? <p className="error">{String(requestCode.error)}</p> : null}
      <button className="primary" disabled={requestCode.isPending || !email.trim()}>{requestCode.isPending ? "Đang gửi mã…" : "Gửi mã đăng nhập qua email"}</button>
      <div className="row-actions"><button type="button" className="text-button" onClick={() => setTab("login")}>Quay lại đăng nhập bằng mật khẩu</button></div>
    </form> : <form onSubmit={(event) => { event.preventDefault(); verify.mutate(); }}>
      <div className="field"><span>Mã 6 số đã gửi tới {sentTo} <span className="required-mark" aria-hidden="true">*</span></span><OtpSixDigitsInput value={otp} onChange={(next) => { setOtp(next); if (verify.error) verify.reset(); }} onComplete={() => { if (!verify.isPending) verify.mutate(); }} disabled={verify.isPending} error={Boolean(verify.error)} ariaLabel={`Mã 6 số đã gửi tới ${sentTo}`} /></div>
      {delivery === "queued" ? <small className="gate-note">Mã đang được gửi — kiểm tra cả mục Spam/Quảng cáo nếu chưa thấy sau vài phút.</small> : <small className="gate-note">Hệ thống chưa xác nhận gửi được email tự động — liên hệ Đội ngũ Học Gì Học Đi qua email ở chân trang nếu chưa nhận được thư.</small>}
      {verify.error ? <p className="error">{String(verify.error)}</p> : null}
      <button className="primary" disabled={verify.isPending || otp.length < 6}>{verify.isPending ? "Đang kiểm tra…" : "Đăng nhập"}</button>
      <div className="row-actions"><button type="button" className="text-button" onClick={() => { setSentTo(""); setOtp(""); }}>Dùng email khác</button></div>
    </form>)}
  </div>;
}

// Mua khóa học bằng VietQR (WEB ONLY — app native ẩn mua bán theo quy
// tắc store, xem nativeApp.ts): học sinh tạo đơn → quét mã QR chuyển
// khoản đúng số tiền + đúng mã đơn → tiền vào thì webhook SePay tự cấp
// mã kích hoạt gửi về email; nút "Đã chuyển khoản" chỉ ghi nhận đã trả,
// không cấp mã. Đơn chờ hết hạn sau 24 giờ.
type PlacedOrder = ApiResponse<typeof api, "placeOrder">;

export function BuyCoursePanel({ courseId, courseTitle, priceVnd, originalPriceVnd, returningDiscountPct, bankConfigured, accessCode, sessionToken, pendingCode, onCodeReceived, onSession }: { courseId: number; courseTitle: string; priceVnd: number; originalPriceVnd?: number; returningDiscountPct?: number; bankConfigured: boolean; accessCode?: string; sessionToken?: string; pendingCode?: string; onCodeReceived: (code: string) => void; onSession: (token: string) => void }) {
  const queryClient = useQueryClient();
  const compliance = usePublicComplianceConfig();
  const commerceMode = compliance.data?.commerceMode ?? "review";
  const courseSalesDisabled = commerceMode === "hidden" || compliance.data?.enableCourseSales === false;
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [guestGrade, setGuestGrade] = useState<"10" | "11" | "12">("12");
  const [promoCodeInput, setPromoCodeInput] = useState(() => {
    try { return new URLSearchParams(window.location.search).get("ref")?.trim().toUpperCase() ?? ""; } catch { return ""; }
  });
  const [appliedPromo, setAppliedPromo] = useState<{ code: string; label: string; originalAmountVnd: number; discountAmountVnd: number; finalAmountVnd: number } | null>(null);
  const [promoError, setPromoError] = useState("");
  const [consent, setConsent] = useState(false);
  const [reviewNoticed, setReviewNoticed] = useState(false);
  const [order, setOrder] = useState<PlacedOrder | null>(null);
  const [copied, setCopied] = useState("");
  const [authVerifyInfo, setAuthVerifyInfo] = useState<{ email: string; notice: string } | null>(null);
  const [verifyOtp, setVerifyOtp] = useState("");
  const [verifyPassword, setVerifyPassword] = useState("");
  const [verifyMode, setVerifyMode] = useState<"otp" | "password">("otp");
  const loggedIn = Boolean(accessCode || sessionToken);
  const [authOpen, setAuthOpen] = useState(false);
  const [authTab, setAuthTab] = useState<"register" | "login">("login");
  useEffect(() => { if (pendingCode) { setAuthTab("login"); setAuthOpen(true); } }, [pendingCode]);
  useEffect(() => {
    if (!order || order.status !== "pending" || authVerifyInfo) return;
    let active = true;
    const timer = setInterval(async () => {
      try {
        if (!loggedIn && order.checkoutClaimToken) {
          const claimed = await api.claimPaidCheckoutSession({
            orderType: "course",
            orderCode: order.orderCode,
            checkoutClaimToken: order.checkoutClaimToken,
          });
          if (!active || !claimed.paid) return;
          if (claimed.requiresAuthVerification) {
            setAuthVerifyInfo({
              email: claimed.email ?? order.learnerEmail,
              notice:
                claimed.notice ||
                `Thanh toán thành công! Khóa học đã mở trong tài khoản ${claimed.email ?? order.learnerEmail} — hãy nhập mật khẩu hoặc mã 6 số vừa gửi qua email.`,
            });
            return;
          }
          if (claimed.sessionToken) {
            try {
              window.sessionStorage.setItem(
                "ht-post-checkout-banner",
                claimed.notice ||
                  "Khóa học đã mở khóa! Em hãy bấm Đặt mật khẩu (và kiểm tra lại email nhận thông báo) trong mục Tài khoản nhé.",
              );
            } catch { /* ignore */ }
            toast.success("Thanh toán khóa học thành công!", "Khóa học đã mở trực tiếp — đang vào học ngay.");
            onSession(claimed.sessionToken);
            await queryClient.invalidateQueries({ queryKey: ["course-learner", courseId] });
            await queryClient.invalidateQueries({ queryKey: ["my-enrollments"] });
          }
          return;
        }
        const res = await api.placeOrder({ courseId, learnerName: name.trim() || undefined, learnerEmail: email.trim() || order.learnerEmail, accessCode, sessionToken });
        if (!active) return;
        if (res.status === "paid") {
          setOrder(res);
          await queryClient.invalidateQueries({ queryKey: ["course-learner", courseId] });
          await queryClient.invalidateQueries({ queryKey: ["my-enrollments"] });
          toast.success("Thanh toán khóa học thành công!", "Khóa học đã mở khóa tự động trên tài khoản của em.");
        }
      } catch { /* ignore */ }
    }, 3000);
    return () => { active = false; clearInterval(timer); };
  }, [order, courseId, name, email, accessCode, sessionToken, loggedIn, authVerifyInfo, onSession, queryClient]);
  const copyText = async (text: string, key: string) => {
    if (!text) return;
    try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(""), 2500); return; }
    catch { /* Clipboard bị chặn — chép tay từ màn hình */ }
    toast.info("Chưa sao chép tự động được", "Hãy bấm vào mã, chọn hết và sao chép bằng tay.");
  };
  const applyPromo = useMutation({
    mutationFn: () => api.validatePromoCode({
      code: promoCodeInput.trim(),
      scope: "course",
      courseId,
      buyerEmail: email.trim() || undefined,
    }),
    onSuccess: (res) => {
      if (res.valid && res.code) {
        setPromoError("");
        setAppliedPromo({ code: res.code, label: res.label || "Đã áp mã ưu đãi", originalAmountVnd: res.originalAmountVnd, discountAmountVnd: res.discountAmountVnd, finalAmountVnd: res.finalAmountVnd });
      } else {
        setAppliedPromo(null);
        setPromoError(res.reason || "Mã ưu đãi không hợp lệ.");
      }
    },
    onError: (err) => { setAppliedPromo(null); setPromoError(formatActionError(err)); },
  });
  const place = useMutation({
    mutationFn: () => api.placeOrder({
      courseId,
      learnerName: name.trim() || undefined,
      learnerEmail: email.trim() || undefined,
      guestGrade: !loggedIn ? guestGrade : undefined,
      promoCode: appliedPromo?.code || undefined,
      accessCode,
      sessionToken,
    }),
    onSuccess: (result) => {
      setOrder(result);
      if (result.checkoutClaimToken) {
        try { window.sessionStorage.setItem(`ht-claim-${result.orderCode}`, result.checkoutClaimToken); } catch { /* ignore */ }
      }
    },
    onError: (error) => toast.fromError(error, "Không tạo được đơn mua"),
  });
  const verifyExistingOtp = useMutation({
    mutationFn: () => api.verifyEmailLoginCode({ email: authVerifyInfo?.email ?? "", code: verifyOtp.trim() }),
    onSuccess: async (res) => {
      toast.success("Đăng nhập thành công!", "Khóa học đã mở trực tiếp trên tài khoản của em.");
      onSession(res.sessionToken);
      await queryClient.invalidateQueries({ queryKey: ["course-learner", courseId] });
      await queryClient.invalidateQueries({ queryKey: ["my-enrollments"] });
    },
    onError: (err) => toast.fromError(err, "Mã 6 số chưa đúng"),
  });
  const verifyExistingPassword = useMutation({
    mutationFn: () => api.loginStudentWithPassword({ email: authVerifyInfo?.email ?? "", password: verifyPassword }),
    onSuccess: async (res) => {
      toast.success("Đăng nhập thành công!", "Khóa học đã mở trực tiếp trên tài khoản của em.");
      onSession(res.sessionToken);
      await queryClient.invalidateQueries({ queryKey: ["course-learner", courseId] });
      await queryClient.invalidateQueries({ queryKey: ["my-enrollments"] });
    },
    onError: (err) => toast.fromError(err, "Mật khẩu chưa đúng"),
  });
  const claim = useMutation({
    mutationFn: () => api.markOrderClaimedPaid({ orderId: order!.orderId, learnerEmail: order!.learnerEmail }),
    onSuccess: (result) => { setOrder((prev) => prev ? { ...prev, claimedPaidAt: result.claimedPaidAt } : prev); toast.success("Đã ghi nhận", "Đơn vị vận hành sẽ đối chiếu tiền vào với mã đơn, bấm xác nhận rồi kích hoạt khóa học cho em."); },
    onError: (error) => toast.fromError(error, "Không ghi nhận được"),
  });
  const refresh = useMutation({
    mutationFn: () => api.placeOrder({ courseId, learnerName: name.trim() || undefined, learnerEmail: email.trim() || undefined, checkSepayNow: true, accessCode, sessionToken }),
    onSuccess: async (result) => {
      setOrder(result);
      if (result.status === "paid") {
        await queryClient.invalidateQueries({ queryKey: ["course-learner", courseId] });
        await queryClient.invalidateQueries({ queryKey: ["my-enrollments"] });
        toast.success("Đã thanh toán", "Khóa học đã được mở khóa cho tài khoản của em.");
      }
    },
    onError: (error) => toast.fromError(error, "Không kiểm tra được đơn"),
  });
  // Luồng 1 bước: cho phép cả Khách chưa đăng nhập hiện thẳng form gọn + VietQR mà không bị ép đăng nhập trước
  const panelState = resolveBuyPanelState({ loggedIn: true, bankConfigured, hasOrder: Boolean(order), orderPaid: order?.status === "paid" && Boolean(order.activationCode), authOpen: false });
  if (courseSalesDisabled) return null;
  if (panelState === "no-bank") return <div className="order-panel buy-panel">
    <h2>Mua khóa học</h2>
    <p>Khóa này chưa mở mua trực tiếp trên web — em liên hệ Đội ngũ Học Gì Học Đi qua email ở chân trang để mua khóa học nhé.</p>
  </div>;
  if (!loggedIn && authOpen) return <CourseAuthBox courseId={courseId} pendingCode={pendingCode} initialTab={authTab} onSession={(token) => { setAuthOpen(false); onSession(token); }} onClose={() => setAuthOpen(false)} />;
  if (authVerifyInfo) return <div className="order-panel buy-panel">
    <h2>Thanh toán thành công!</h2>
    <p>{authVerifyInfo.notice}</p>
    <div className="row-actions" style={{ marginBottom: 10 }}>
      <button type="button" className={verifyMode === "otp" ? "primary" : "secondary"} onClick={() => setVerifyMode("otp")}>Nhập mã 6 số qua email</button>
      <button type="button" className={verifyMode === "password" ? "primary" : "secondary"} onClick={() => setVerifyMode("password")}>Nhập mật khẩu</button>
    </div>
    {verifyMode === "otp" ? (
      <form onSubmit={(e) => { e.preventDefault(); if (verifyOtp.trim().length === 6) verifyExistingOtp.mutate(); }}>
        <OtpSixDigitsInput value={verifyOtp} onChange={setVerifyOtp} onComplete={() => { if (!verifyExistingOtp.isPending) verifyExistingOtp.mutate(); }} disabled={verifyExistingOtp.isPending} ariaLabel={`Mã 6 số gửi tới ${authVerifyInfo.email}`} />
        {verifyExistingOtp.error ? <p className="error">{formatActionError(verifyExistingOtp.error)}</p> : null}
        <button type="submit" className="primary" style={{ marginTop: 10 }} disabled={verifyExistingOtp.isPending || verifyOtp.length < 6}>{verifyExistingOtp.isPending ? "Đang xác thực…" : "Xác thực & vào học ngay"}</button>
      </form>
    ) : (
      <form onSubmit={(e) => { e.preventDefault(); if (verifyPassword) verifyExistingPassword.mutate(); }}>
        <PasswordField label={`Mật khẩu tài khoản ${authVerifyInfo.email}`} value={verifyPassword} onChange={setVerifyPassword} placeholder="Nhập mật khẩu" autoComplete="current-password" minLength={1} />
        {verifyExistingPassword.error ? <p className="error">{formatActionError(verifyExistingPassword.error)}</p> : null}
        <button type="submit" className="primary" disabled={verifyExistingPassword.isPending || !verifyPassword}>{verifyExistingPassword.isPending ? "Đang đăng nhập…" : "Đăng nhập & vào học ngay"}</button>
      </form>
    )}
  </div>;
  if (panelState === "form") return <div className="order-panel buy-panel">
    <h2>
      Mua khóa học —{" "}
      {appliedPromo ? (
        <>
          <s style={{ opacity: 0.55, marginRight: 8 }}>{money.format(appliedPromo.originalAmountVnd)}</s>
          {money.format(appliedPromo.finalAmountVnd)}
        </>
      ) : originalPriceVnd && originalPriceVnd > priceVnd ? (
        <>
          <s style={{ opacity: 0.55, marginRight: 8 }}>{money.format(originalPriceVnd)}</s>
          {money.format(priceVnd)}
          {returningDiscountPct ? (
            <span style={{ marginLeft: 8, fontSize: 12, padding: "2px 8px", borderRadius: 999, background: "#dcfce7", color: "#166534", verticalAlign: "middle" }}>
              Ưu đãi học viên cũ -{returningDiscountPct}%
            </span>
          ) : null}
        </>
      ) : money.format(priceVnd)}
    </h2>
    <p>Quét mã VietQR chuyển khoản đúng số tiền và <b>đúng nội dung mã đơn</b> — hệ thống đối chiếu tự động qua SePay và mở thẳng khóa học ngay sau vài giây.</p>
    {loggedIn ? <p className="gate-note">Em đã đăng nhập — họ tên và email lấy từ hồ sơ của em (để trống 2 ô dưới cũng được).</p> : null}
    <form onSubmit={(event) => {
      event.preventDefault();
      if (!consent) return;
      if (commerceMode === "review") {
        setReviewNoticed(true);
        return;
      }
      place.mutate();
    }}>
      <Field required={!loggedIn} label="Họ và tên"><input value={name} onChange={(e) => setName(e.target.value)} required={!loggedIn} minLength={loggedIn ? undefined : 2} autoComplete="name" placeholder="Ví dụ: Nguyễn Văn A" /></Field>
      <Field required={!loggedIn} label="Email của em (hoặc phụ huynh)"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required={!loggedIn} autoComplete="email" placeholder="Ví dụ: email@gmail.com" /></Field>
      {!loggedIn ? <div className="field"><span>Khối lớp</span><div className="status-chips" role="radiogroup" aria-label="Chọn khối lớp">{(["10", "11", "12"] as const).map((g) => <button key={g} type="button" className={guestGrade === g ? "active" : ""} onClick={() => setGuestGrade(g)}>Lớp {g}</button>)}</div></div> : null}
      <div className="field">
        <span>Mã ưu đãi / Mã giới thiệu của thầy cô (nếu có)</span>
        <div style={{ display: "flex", gap: 8 }}>
          <input
            value={promoCodeInput}
            onChange={(e) => { setPromoCodeInput(e.target.value.toUpperCase()); if (appliedPromo) setAppliedPromo(null); if (promoError) setPromoError(""); }}
            placeholder="VD: THAYDONG20"
            style={{ flex: 1 }}
          />
          <button type="button" className="secondary" disabled={applyPromo.isPending || promoCodeInput.trim().length < 3} onClick={() => applyPromo.mutate()}>
            {applyPromo.isPending ? "Đang kiểm tra…" : "Áp dụng"}
          </button>
        </div>
        {appliedPromo ? <small style={{ color: "#15803d", fontWeight: 700 }}>✓ {appliedPromo.label} — giảm {money.format(appliedPromo.discountAmountVnd)}</small> : null}
        {promoError ? <small className="error">{promoError}</small> : null}
      </div>
      <PersonalDataConsentCheckbox id={`buy-course-consent-${courseId}`} checked={consent} onChange={(next) => { setConsent(next); if (!next) setReviewNoticed(false); }} />
      {reviewNoticed ? <div className="pricing-review-notice-box" role="alert"><strong>Thông báo trạng thái thẩm định Bộ Công Thương</strong><p>{compliance.data?.reviewBlockMessage || REVIEW_BLOCK_FALLBACK_MESSAGE}</p></div> : null}
      {place.error ? <p className="error">{String(place.error)}</p> : null}
      <button className="primary" disabled={place.isPending || !consent || (!loggedIn && (name.trim().length < 2 || !email.trim()))}>{place.isPending ? "Đang tạo mã VietQR…" : loggedIn ? "Hiện mã QR thanh toán" : "Hiện mã VietQR thanh toán ngay"}</button>
      {!loggedIn ? <div className="row-actions" style={{ marginTop: 8 }}><button type="button" className="text-button" onClick={() => { setAuthTab("login"); setAuthOpen(true); }}>Đã có tài khoản? Đăng nhập trước để cộng trực tiếp</button></div> : null}
    </form>
  </div>;
  // Tới đây panelState chỉ còn "qr" hoặc "paid" nên chắc chắn đã có đơn.
  if (!order) return null;
  if (order.status === "paid") {
    const isMaskedCode = !order.activationCode || order.activationCode.includes("*");
    return <div className="order-panel buy-panel buy-panel-paid" style={{ overflowWrap: "anywhere" }}>
      <h2>✓ Thanh toán thành công — Đã mở khóa tự động</h2>
      <p>Khóa “{courseTitle}” đã được kích hoạt trực tiếp cho tài khoản <b>{order.learnerEmail}</b>.</p>
      {!isMaskedCode && order.activationCode ? (
        <p className="buy-code"><code>{order.activationCode}</code><button type="button" className="secondary" onClick={() => copyText(order.activationCode ?? "", "code")}>{copied === "code" ? "Đã sao chép" : "Sao chép"}</button></p>
      ) : null}
      <button
        className="primary"
        onClick={async () => {
          await queryClient.invalidateQueries({ queryKey: ["course-learner", courseId] });
          await queryClient.invalidateQueries({ queryKey: ["my-enrollments"] });
          await queryClient.invalidateQueries({ queryKey: ["student-dashboard"] });
          await queryClient.invalidateQueries({ queryKey: ["student-dashboard-session"] });
          if (!isMaskedCode && order.activationCode) onCodeReceived(order.activationCode);
        }}
      >
        Vào Phòng học Focus Mode ngay →
      </button>
    </div>;
  }
  return <div className="order-panel buy-panel" style={{ overflowWrap: "anywhere" }}>
    <h2>Chuyển khoản VietQR theo mã đơn</h2>
    {order.qrPayload ? <QrCodeImage payload={order.qrPayload} alt={`Mã QR chuyển khoản ${money.format(order.amountVnd)} cho khóa ${courseTitle}`} /> : <p className="error">Hãy chuyển khoản theo thông tin bên dưới và ghi đúng mã đơn; đơn vị vận hành sẽ đối chiếu, xác nhận thủ công rồi gửi mã kích hoạt qua email.</p>}
    <dl className="buy-details">
      <div><dt>Số tiền</dt><dd><b>{money.format(order.amountVnd)}</b></dd></div>
      <div><dt>Nội dung chuyển khoản</dt><dd><code>{order.orderCode}</code><button type="button" className="secondary" onClick={() => copyText(order.orderCode, "order")}>{copied === "order" ? "Đã sao chép" : "Sao chép"}</button></dd></div>
      {order.bank ? <>
        <div><dt>Ngân hàng</dt><dd>{order.bank.bankName || "—"}</dd></div>
        <div><dt>Số tài khoản</dt><dd><code>{order.bank.accountNumber}</code><button type="button" className="secondary" onClick={() => copyText(order.bank?.accountNumber ?? "", "account")}>{copied === "account" ? "Đã sao chép" : "Sao chép"}</button></dd></div>
        <div><dt>Chủ tài khoản</dt><dd>{order.bank.accountHolder || "—"}</dd></div>
      </> : null}
      <div><dt>Email nhận mã</dt><dd>{order.learnerEmail}</dd></div>
      {order.expiresAt ? <div><dt>Đơn hết hạn lúc</dt><dd>{new Date(order.expiresAt).toLocaleString("vi-VN")}</dd></div> : null}
    </dl>
    {order.paymentInstructions ? <p className="activation-instructions"><b>Hướng dẫn thanh toán:</b> {order.paymentInstructions}</p> : null}
    <p className="gate-note">{(order as { sepayActive?: boolean }).sepayActive !== false ? "Chuyển đúng số tiền và đúng nội dung mã đơn: hệ thống tự động đối chiếu qua SePay (3–5 giây) để hiện ngay mã kích hoạt tại đây và gửi về email của em. Đơn hết hạn sau 24 giờ nếu chưa chuyển khoản." : "Chuyển đúng số tiền và đúng nội dung mã đơn, rồi bấm “Đã chuyển khoản” bên dưới. Đơn vị vận hành đối chiếu tiền vào với mã đơn, bấm xác nhận rồi gửi mã kích hoạt qua email của em. Đơn hết hạn sau 24 giờ nếu chưa chuyển khoản."}</p>
    {order.claimedPaidAt ? <p><b>Đã ghi nhận em báo đã chuyển khoản</b> ({new Date(order.claimedPaidAt).toLocaleString("vi-VN")}) — đơn vị vận hành đang đối chiếu tiền vào với mã đơn; xác nhận xong sẽ gửi mã kích hoạt qua email của em.</p> : <button className="primary" disabled={claim.isPending} onClick={() => claim.mutate()}>{claim.isPending ? "Đang ghi nhận…" : "Đã chuyển khoản"}</button>}
    {claim.error ? <p className="error">{String(claim.error)}</p> : null}
    <button type="button" className="secondary" disabled={refresh.isPending} onClick={() => refresh.mutate()}>{refresh.isPending ? "Đang kiểm tra…" : "Kiểm tra lại — tiền đã vào chưa?"}</button>
    {refresh.error ? <p className="error">{String(refresh.error)}</p> : null}
  </div>;
}

function CoursePreviewFiveQuestions({ courseId, onUnlockClick }: { courseId: number; onUnlockClick: () => void }) {
  const [open, setOpen] = useState(false);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const preview = useQuery({
    queryKey: ["course-preview-5", courseId],
    queryFn: () => api.getCourseOrPackPreview({ courseId }),
    staleTime: 60_000,
    retry: false,
  });
  const data = preview.data;
  if (!data || data.questions.length === 0) return null;
  const correctCount = submitted
    ? data.questions.filter((q) => answers[q.id] === q.correctIndex).length
    : 0;
  return (
    <div className="order-panel" style={{ marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <b>👀 Làm thử {data.questions.length} câu đầu miễn phí</b>
          <p className="gate-note" style={{ margin: "4px 0 0" }}>
            {data.totalQuestions} câu hỏi trong {data.totalLessons} bài
            {data.realAttemptCount >= 10 ? ` · ${data.realAttemptCount.toLocaleString("vi-VN")} lượt làm bài thực tế` : ""}
          </p>
        </div>
        <button type="button" className={open ? "secondary" : "primary"} onClick={() => setOpen((v) => !v)}>
          {open ? "Thu gọn bài làm thử" : `👀 Làm thử ${data.questions.length} câu đầu miễn phí`}
        </button>
      </div>
      {open ? (
        <div style={{ marginTop: 14, display: "grid", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <small>Bài mẫu: <b>{data.previewLessonTitle}</b> (tối đa 5 câu đầu)</small>
            <CasioOpenButton compact />
          </div>
          {data.questions.map((q, idx) => {
            const picked = answers[q.id];
            const isCorrect = submitted && picked === q.correctIndex;
            return (
              <fieldset key={q.id} className={`adaptive-drill-question${submitted ? (isCorrect ? " correct" : " wrong") : ""}`}>
                <legend><small>Câu mẫu {idx + 1}/{data.questions.length}</small></legend>
                <MathText>{q.promptTex}</MathText>
                <div className="generated-options">
                  {q.options.map((opt, optIdx) => (
                    <label key={optIdx}>
                      <input
                        type="radio"
                        name={`preview-q-${q.id}`}
                        checked={picked === optIdx}
                        disabled={submitted}
                        onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                      />
                      <span><b>{String.fromCharCode(65 + optIdx)}.</b> <MathText>{opt}</MathText></span>
                    </label>
                  ))}
                </div>
                {submitted ? (
                  <div className="explanation">
                    <b>{isCorrect ? "✓ Chính xác" : `Đáp án đúng: ${String.fromCharCode(65 + q.correctIndex)}`}</b>
                    {q.explanationTex ? <MathText className="explanation-text">{q.explanationTex}</MathText> : null}
                  </div>
                ) : null}
              </fieldset>
            );
          })}
          {!submitted ? (
            <button
              type="button"
              className="primary"
              disabled={Object.keys(answers).length === 0}
              onClick={() => setSubmitted(true)}
            >
              Chấm ngay {data.questions.length} câu làm thử
            </button>
          ) : (
            <div className="pricing-review-notice-box" role="status">
              <strong>
                Em làm đúng {correctCount}/{data.questions.length} câu mẫu — Mở khóa trọn bộ {data.totalQuestions} câu &amp; luyện câu tương tự ngay qua VietQR!
              </strong>
              <div className="row-actions" style={{ marginTop: 8 }}>
                <button type="button" className="primary" onClick={onUnlockClick}>
                  Mở khóa trọn bộ qua VietQR ↓
                </button>
                <button type="button" className="secondary" onClick={() => { setAnswers({}); setSubmitted(false); }}>
                  Làm lại 5 câu mẫu
                </button>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

function LearnerCourse({
  courseId,
  onBack,
  accessCode,
  sessionToken,
  onSession,
  initialLessonId,
  initialOpenMode,
  studentGrade,
  embeddedInStudentShell = false,
  onGoReview,
  onPromoteToStudentShell,
}: {
  courseId: number;
  onBack: () => void;
  accessCode?: string;
  sessionToken?: string;
  onSession: (token: string) => void;
  initialLessonId?: number | null;
  initialOpenMode?: "study" | "trial" | "checkout";
  studentGrade?: string | null;
  embeddedInStudentShell?: boolean;
  onGoReview?: () => void;
  onPromoteToStudentShell?: (courseId: number, lessonId?: number | null) => void;
}) {
  const queryClient = useQueryClient();
  const detail = useQuery({ queryKey: ["course-learner", courseId, accessCode ?? "", sessionToken ?? ""], queryFn: () => api.getCourse({ id: courseId, accessCode, sessionToken }) });
  const [lessonId, setLessonId] = useState<number | null>(initialLessonId ?? null);
  const [focusSubView, setFocusSubView] = useState<"lessons" | "exam_slots">("lessons");
  useEffect(() => {
    if (focusSubView !== "exam_slots") return;
    pushHistoryDetail({ kind: "student-focus-sublayer", id: courseId, subKey: "exam_slots" });
    const onPopExam = () => {
      const cur = readHistoryDetail();
      if (cur?.subKey !== "exam_slots") setFocusSubView("lessons");
    };
    window.addEventListener("popstate", onPopExam);
    return () => window.removeEventListener("popstate", onPopExam);
  }, [focusSubView, courseId]);
  useEffect(() => {
    setFocusSubView("lessons");
    setLessonId(initialLessonId ?? null);
  }, [courseId, initialLessonId]);
  const [freeTrialLesson1Open, setFreeTrialLesson1Open] = useState<boolean>(() => {
    if (initialOpenMode === "trial") return true;
    if (initialOpenMode === "checkout") return false;
    try { return new URLSearchParams(window.location.search).get('trialLesson1') === '1'; } catch { return false; }
  });
  useEffect(() => {
    if (initialOpenMode === "trial") setFreeTrialLesson1Open(true);
    else if (initialOpenMode === "checkout") {
      setFreeTrialLesson1Open(false);
      const t = setTimeout(() => buyPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 120);
      return () => clearTimeout(t);
    }
  }, [courseId, initialOpenMode]);
  const learningRef = useRef<HTMLDivElement | null>(null);
  const lessonVideoRef = useRef<HTMLDivElement | null>(null);
  const buyPanelRef = useRef<HTMLDivElement | null>(null);
  const [activationCode, setActivationCode] = useState("");
  // Mã kích hoạt khách đã nhập trước khi đăng nhập: đăng nhập xong tự
  // nhập luôn, không bắt gõ lại (mua kiểu web bán hàng, Alpha 10/12).
  // Ghi nhớ mã đã nhập để effect chạy lại không nhập trùng, nhưng mã mới
  // khác thì vẫn nhập.
  const [pendingCode, setPendingCode] = useState("");
  const redeemedCodeRef = useRef("");
  const redeem = useMutation({
    mutationFn: (code: string) => api.redeemActivationCode({ courseId, code, accessCode, sessionToken }),
    onSuccess: async (result) => { setActivationCode(""); await queryClient.invalidateQueries({ queryKey: ["course-learner", courseId] }); await queryClient.invalidateQueries({ queryKey: ["my-enrollments"] }); toast.success("Đã mở khóa học", `“${result.courseTitle}” đã mở — bạn xem được toàn bộ video và bài tập của khóa.`); },
    onError: (error) => toast.fromError(error, "Không mở được khóa học bằng mã này"),
  });
  const activeLesson = useMemo(() => detail.data?.lessons.find((lesson) => lesson.id === lessonId) ?? detail.data?.lessons[0], [detail.data, lessonId]);
  useEffect(() => {
    if (!pendingCode || redeemedCodeRef.current === pendingCode || !(accessCode || sessionToken)) return;
    redeemedCodeRef.current = pendingCode;
    const code = pendingCode;
    setPendingCode("");
    redeem.mutate(code);
  }, [pendingCode, accessCode, sessionToken]);
  // K3-1: Học sinh đã mở khóa học thì luôn đặt Phòng học bên trong Shell 5 tab Học sinh, không rơi ra PublicHeader.
  const promotedShellRef = useRef(false);
  useEffect(() => {
    if (
      embeddedInStudentShell ||
      promotedShellRef.current ||
      !onPromoteToStudentShell ||
      !(accessCode || sessionToken) ||
      !detail.data
    ) {
      return;
    }
    if (detail.data.enrolled && !detail.data.locked) {
      promotedShellRef.current = true;
      onPromoteToStudentShell(courseId, initialLessonId ?? null);
    }
  }, [embeddedInStudentShell, onPromoteToStudentShell, accessCode, sessionToken, detail.data, courseId, initialLessonId]);
  if (detail.isPending) return <div className="loading">Đang tải bài học…</div>;
  if (detail.error || !detail.data) return <p className="error">{String(detail.error)}</p>;
  const { course, lessons, locked, enrolled, requiresActivation, paymentInstructions, quizAttempts } = detail.data;
  const isUnlockedClassroom = Boolean(enrolled && !locked);
  const isTripwirePack = course.productKind === "tripwire_pack" || /vé học.*7 ngày|gói khởi động/i.test(course.title);
  const isExamPack = course.productKind === "exam_pack" || /10\+10|2\+2|tổ hợp.*đề/i.test(course.title);
  const isExamOrTripwire = isTripwirePack || isExamPack;
  const hasAnyVideo = lessons.some((lesson) => lesson.hasVideo);
  const videoLessonCount = lessons.filter((lesson) => lesson.hasVideo).length;
  const building = !isExamOrTripwire && lessons.length > 0 && videoLessonCount < lessons.length;
  const loggedIn = Boolean(accessCode || sessionToken);
  // App native (Capacitor): ẩn giá + hướng dẫn mua bán (quy tắc store),
  // chỉ giữ ô nhập mã kích hoạt — xem nativeApp.ts. Web giữ nguyên.
  const native = isNativeApp();
  const treeGrade = isExamOrTripwire ? null : courseGradeCode(course.grade, lessons);
  const openRefundPolicySpa = (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    try {
      window.history.pushState({}, "", "/chinh-sach/hoan-tien-huy-goi");
      window.dispatchEvent(new PopStateEvent("popstate"));
      window.scrollTo({ top: 0 });
    } catch {
      window.location.assign("/chinh-sach/hoan-tien-huy-goi");
    }
  };
  const salesCountLabel = isExamOrTripwire
    ? isTripwirePack
      ? "Vé trải nghiệm 7 ngày theo mục tiêu"
      : "Gói luyện đề thực chiến & lời giải chi tiết"
    : lessons.length > 0
      ? videoLessonCount > 0
        ? `${lessons.length} bài học · ${videoLessonCount}/${lessons.length} bài có video`
        : `${lessons.length} bài học`
      : null;

  return <section className={`learner-course${embeddedInStudentShell ? " is-embedded" : ""}${isUnlockedClassroom ? " is-classroom" : ""}`}>
    {isUnlockedClassroom && isExamOrTripwire ? (
      <header className="learner-classroom-bar" aria-label="Thanh tiêu đề phòng học">
        {shouldShowInAppBackButton() ? (
          <button type="button" className="secondary learner-back-btn" onClick={onBack}>
            ← Quay lại
          </button>
        ) : null}
        <div className="learner-classroom-title-wrap">
          <span className="learner-classroom-grade">
            {normalizePublicText(course.grade)}
            {isTripwirePack ? " · Phòng học Vé 7 ngày" : isExamPack ? " · Phòng luyện đề" : " · Phòng học 4 bước"}
          </span>
          <h1>{normalizePublicText(course.title)}</h1>
          {course.description && !isTripwirePack ? <p>{course.description}</p> : null}
        </div>
      </header>
    ) : (
      <>
        {shouldShowInAppBackButton() ? (
          <FloatingBackButton onClick={onBack}>← Quay lại</FloatingBackButton>
        ) : null}
        <header className="learner-hero">
          <div>
            <span>{normalizePublicText(course.grade)}{course.status === "published" && building && videoLessonCount > 0 ? ` · Đang cập nhật — ${videoLessonCount}/${lessons.length} bài có video` : ""}</span>
            <h1>{normalizePublicText(course.title)}</h1>
            <p>{course.description || "Khóa học Toán theo từng bài, có video và bài tập tự chấm."}</p>
          </div>
          <div className="price-panel">
            {native ? null : (
              <>
                {(course as any).originalPriceVnd && (course as any).originalPriceVnd > course.priceVnd ? (
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2 }}>
                    <span style={{ fontSize: 12, fontWeight: 800, color: "#166534", background: "#dcfce7", padding: "2px 8px", borderRadius: 999 }}>
                      Ưu đãi HV cũ -{(course as any).returningDiscountPct ?? 15}%
                    </span>
                    <s style={{ fontSize: 13, opacity: 0.6 }}>{money.format((course as any).originalPriceVnd)}</s>
                    <strong>{money.format(course.priceVnd)}</strong>
                  </div>
                ) : (
                  <strong>{course.priceVnd ? money.format(course.priceVnd) : "Miễn phí"}</strong>
                )}
                {course.priceVnd > 0 ? <a className="refund-link" href="/chinh-sach/hoan-tien-huy-goi" onClick={openRefundPolicySpa}>Xem Chính sách hoàn tiền &amp; hủy gói trước khi mua.</a> : <a className="refund-link" href="/chinh-sach/hoan-tien-huy-goi" onClick={openRefundPolicySpa}>Chính sách hoàn tiền &amp; hủy gói</a>}
              </>
            )}
            {salesCountLabel ? <small>{salesCountLabel}</small> : null}
            {requiresActivation ? <small>Mở bằng mã kích hoạt</small> : null}
          </div>
        </header>
      </>
    )}
    {!isUnlockedClassroom && course.status === "published" && building ? (
      course.priceVnd === 0
        ? <div className="order-panel"><b>Khóa học tự học miễn phí</b><p>Khóa học tự học miễn phí — video bài giảng đang được cập nhật bổ sung theo tuần{videoLessonCount > 0 ? ` (${videoLessonCount}/${lessons.length} bài đã có video)` : ""}.</p></div>
        : <div className="order-panel"><b>Khóa học đang xây dựng.</b><p>Hiện có {videoLessonCount}/{lessons.length} bài có video{hasAnyVideo ? " — các bài còn lại giáo viên đang chuẩn bị, sẽ bổ sung dần" : " — giáo viên đang chuẩn bị video, khóa chưa sẵn sàng để học"}. Em cân nhắc trước khi mua nhé.</p></div>
    ) : null}
    {!isUnlockedClassroom && !native && course.priceVnd > 0 && !detail.data.bankConfigured ? <div className="order-panel"><b>Chưa mua online được.</b><p>Khóa này chưa bật mua trực tiếp trên web — em liên hệ Đội ngũ Học Gì Học Đi qua email ở chân trang để mua khóa học và nhận mã kích hoạt nhé.</p></div> : null}
    {locked ? (
      <div style={{ marginBottom: 14, padding: 14, borderRadius: 14, background: '#f0fdf4', border: '2px solid #0b6b4f', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ flex: '1 1 min(260px, 100%)', minWidth: 0 }}>
          <strong style={{ color: '#065f46', fontSize: 15 }}>🎁 Học thử miễn phí trọn vẹn Bài 1 trong Phòng Focus Mode V4.3</strong>
          <div style={{ fontSize: 13, color: '#334155' }}>Trải nghiệm ngay Video phân cảnh, Khay bài tập chấm tự động &amp; Sổ tay công thức trượt nhanh trước khi đăng ký.</div>
        </div>
        <button type="button" className="primary" onClick={() => setFreeTrialLesson1Open((v) => !v)}>
          {freeTrialLesson1Open ? 'Thu gọn Phòng học thử' : '▶ Vào học thử Bài 1 ngay'}
        </button>
      </div>
    ) : null}
    {locked && freeTrialLesson1Open ? (
      <div
        className="v4-fullscreen-focus-overlay"
        role="region"
        aria-label="Phòng học thử Bài 1 Focus Mode toàn màn hình"
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 1120,
          background: "var(--bg, #f8fafc)",
          overflowY: "auto",
          WebkitOverflowScrolling: "touch",
          padding: "10px 14px 32px",
        }}
      >
        <div style={{ maxWidth: 1320, margin: "0 auto" }}>
          <FocusModeSafeBoundaryV5
            onExit={() => {
              setFreeTrialLesson1Open(false);
              if (initialOpenMode === "trial") onBack();
            }}
          >
            <LessonStudyPlayer
              courseId={courseId}
              accessCode={accessCode}
              sessionToken={sessionToken}
              studentGrade={studentGrade ?? undefined}
              api={api}
              freeTrialFirstLesson
              hideExternalUpgradeCta={native}
              onRequestTierUpgrade={() => {
                setFreeTrialLesson1Open(false);
                try {
                  const url = new URL(window.location.href);
                  if (url.searchParams.has("trialLesson1")) {
                    url.searchParams.delete("trialLesson1");
                    window.history.replaceState({}, "", url.pathname + url.search + url.hash);
                  }
                } catch { /* ignore */ }
                setTimeout(() => buyPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
              }}
              onExitFocusMode={() => {
                let cameDirectFromTrial = initialOpenMode === "trial";
                try {
                  const url = new URL(window.location.href);
                  if (url.searchParams.get("trialLesson1") === "1") {
                    cameDirectFromTrial = true;
                    url.searchParams.delete("trialLesson1");
                    window.history.replaceState({}, "", url.pathname + url.search + url.hash);
                  }
                } catch { /* ignore */ }
                setFreeTrialLesson1Open(false);
                if (cameDirectFromTrial) onBack();
              }}
              renderMath={(tex) => <MathText>{tex}</MathText>}
            />
          </FocusModeSafeBoundaryV5>
        </div>
      </div>
    ) : null}
    {locked ? (
      <div className="order-panel activation-panel-public" style={{ maxWidth: "100%", boxSizing: "border-box", overflowWrap: "anywhere" }}>
        {!native && course.priceVnd > 0 ? (
          <CoursePreviewFiveQuestions
            courseId={courseId}
            onUnlockClick={() => buyPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
          />
        ) : null}
        {!native && course.priceVnd > 0 ? (
          <div ref={buyPanelRef}>
            <LazySlot>
              <InlineClassroomVietQrPanelV43
                courseId={courseId}
                courseTitle={course.title}
                priceVnd={course.priceVnd}
                originalPriceVnd={(course as any).originalPriceVnd}
                returningDiscountPct={(course as any).returningDiscountPct}
                duoPriceVnd={(course as any).duoPriceVnd}
                gradeHint={studentGrade ?? course.grade}
                bankConfigured={detail.data.bankConfigured}
                accessCode={accessCode}
                sessionToken={sessionToken}
                onSession={onSession}
                onUnlockedCourse={() => {
                  setFreeTrialLesson1Open(false);
                  void detail.refetch();
                }}
              />
            </LazySlot>
          </div>
        ) : null}
        {native ? (
          <>
            <h2>Mở khóa học bằng mã kích hoạt</h2>
            <p>Nhập mã kích hoạt giáo viên đã cấp cho bạn để mở khóa học này.</p>
            {!loggedIn ? (
              <p className="gate-note">Hãy đăng nhập ở cổng học sinh (bằng email hoặc mã học sinh) trước, rồi quay lại khóa này để nhập mã kích hoạt.</p>
            ) : (
              <form onSubmit={(event) => { event.preventDefault(); const code = activationCode.trim(); if (code.length < 6) return; redeem.mutate(code); }}>
                <Field required label="Mã kích hoạt của khóa này">
                  <input value={activationCode} onChange={(e) => setActivationCode(e.target.value)} required minLength={6} autoCapitalize="characters" autoComplete="off" placeholder="Ví dụ: HT-XXXXXX-XXXXXX" />
                </Field>
                {redeem.error ? <p className="error">{String(redeem.error)}</p> : null}
                <button className="primary" disabled={redeem.isPending || activationCode.trim().length < 6}>{redeem.isPending ? "Đang kiểm tra mã…" : "Nhập mã — mở khóa học"}</button>
              </form>
            )}
          </>
        ) : (
          <details className="classroom-activation-details" style={{ marginTop: 12 }}>
            <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: 13.5, color: "#334155" }}>
              🔑 Đã có mã kích hoạt riêng do thầy/cô cấp (HT-XXXXXX-XXXXXX)?
            </summary>
            <div style={{ marginTop: 10 }}>
              {paymentInstructions ? <p className="activation-instructions"><b>Ghi chú:</b> {paymentInstructions}</p> : null}
              <form onSubmit={(event) => { event.preventDefault(); const code = activationCode.trim(); if (code.length < 6) return; if (loggedIn) redeem.mutate(code); else setPendingCode(code); }}>
                <Field required label="Mã kích hoạt của khóa này">
                  <input value={activationCode} onChange={(e) => setActivationCode(e.target.value)} required minLength={6} autoCapitalize="characters" autoComplete="off" placeholder="Ví dụ: HT-XXXXXX-XXXXXX" />
                </Field>
                {redeem.error ? <p className="error">{String(redeem.error)}</p> : null}
                <button className="secondary" disabled={redeem.isPending || activationCode.trim().length < 6}>{redeem.isPending ? "Đang kiểm tra mã…" : "Nhập mã kích hoạt"}</button>
              </form>
              {!loggedIn && pendingCode ? <p className="gate-note">Đã lưu mã <code>{pendingCode}</code> — hãy đăng nhập tài khoản học sinh để áp mã này.</p> : null}
            </div>
          </details>
        )}
      </div>
    ) : null}
    {locked ? (
      <CourseCommercialWorkspacePanel
        courseId={courseId}
        activeLessonId={activeLesson?.id ?? null}
        accessCode={accessCode}
        sessionToken={sessionToken}
        onGoReview={onGoReview}
      />
    ) : null}
    {treeGrade && !isUnlockedClassroom ? <LearningTree lessons={lessons} quizAttempts={quizAttempts ?? []} grade={treeGrade} activeLessonId={activeLesson?.id ?? null} onSelectLesson={(id) => { setLessonId(id); learningRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }} /> : null}
    {/* HOCGIHOCDI_LESSON_PLAYER_4STEPS_V1 + V4.2 UNIFIED FULL-SCREEN FOCUS MODE (ZERO DUPLICATION) */}
    {!locked ? (
      <div
        className="v4-fullscreen-focus-overlay"
        role="region"
        aria-label="Phòng học Focus Mode V4.2 toàn màn hình"
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 1120,
          background: "var(--bg, #f8fafc)",
          overflowY: "auto",
          WebkitOverflowScrolling: "touch",
          padding: "8px 10px 28px",
        }}
      >
        <style>{`.learner-course .learning-layout { display: none !important; }`}</style>
        <div style={{ maxWidth: 1280, margin: "0 auto" }}>
          {isExamOrTripwire && focusSubView === "exam_slots" ? (
            <div style={{ display: "grid", gap: 12 }}>
              <header
                style={{
                  height: 46,
                  padding: "0 10px",
                  borderRadius: 13,
                  background: "#0f241d",
                  color: "#f8fafc",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <button
                  type="button"
                  onClick={() => setFocusSubView("lessons")}
                  style={{
                    height: 32,
                    background: "#10b981",
                    color: "#052e16",
                    border: "none",
                    borderRadius: 9,
                    padding: "0 11px",
                    fontSize: 12,
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >
                  ← Quay lại Video &amp; Bài giảng 4 bước
                </button>
                <strong style={{ fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {normalizePublicText(course.title)}
                </strong>
                <button
                  type="button"
                  onClick={onBack}
                  style={{
                    height: 32,
                    background: "rgba(255,255,255,0.12)",
                    color: "#fff",
                    border: "1px solid rgba(255,255,255,0.22)",
                    borderRadius: 9,
                    padding: "0 10px",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  Thoát
                </button>
              </header>
              <CourseCommercialWorkspacePanel
                courseId={courseId}
                activeLessonId={activeLesson?.id ?? null}
                accessCode={accessCode}
                sessionToken={sessionToken}
                onGoReview={onGoReview}
                onBackToLessons={() => setFocusSubView("lessons")}
                renderSgkClassroom={() => (
                  <div style={{ padding: 14, borderRadius: 14, background: "#f0fdf4", border: "1.5px solid #86efac", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                    <strong style={{ color: "#065f46", fontSize: 13.5 }}>
                      Phòng học Video &amp; Bài tập SGK 4 bước đang sẵn sàng cho mục tiêu của em.
                    </strong>
                    <button type="button" className="primary" onClick={() => setFocusSubView("lessons")}>
                      ▶ Vào học Video ngay
                    </button>
                  </div>
                )}
              />
            </div>
          ) : (
            <FocusModeSafeBoundaryV5 onExit={onBack}>
              <LessonStudyPlayer
                courseId={courseId}
                initialLessonId={activeLesson?.id ?? initialLessonId ?? null}
                accessCode={accessCode}
                sessionToken={sessionToken}
                studentGrade={studentGrade ?? undefined}
                api={api}
                hideExternalUpgradeCta={native}
                onExitFocusMode={onBack}
                onOpenExamSlotsView={isExamOrTripwire ? () => setFocusSubView("exam_slots") : undefined}
                onActiveLessonChange={(id) => setLessonId(id)}
                renderMath={(tex) => <MathText>{tex}</MathText>}
              />
            </FocusModeSafeBoundaryV5>
          )}
        </div>
      </div>
    ) : null}
    {!isExamOrTripwire ? (
      <div className="learning-layout" ref={learningRef} style={{ position: "relative" }}>
        {!locked && course.priceVnd > 0 && (accessCode || sessionToken) ? (
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              inset: 0,
              pointerEvents: "none",
              overflow: "hidden",
              opacity: 0.05,
              zIndex: 2,
              display: "grid",
              gridTemplateColumns: "repeat(3, 1fr)",
              gap: 48,
              padding: 32,
              fontSize: 14,
              fontWeight: 800,
              transform: "rotate(-18deg)",
              userSelect: "none",
            }}
          >
            {Array.from({ length: 9 }).map((_, idx) => (
              <span key={idx}>hocgihocdi.online · {accessCode ? `HS-${accessCode.slice(0, 6)}` : "Học viên chính thức"}</span>
            ))}
          </div>
        ) : null}
        <aside className="lesson-nav"><h2>Lộ trình</h2>{lessons.length ? lessons.map((lesson, index) => <button key={lesson.id} className={activeLesson?.id === lesson.id ? "active" : ""} onClick={() => setLessonId(lesson.id)}><span>{String(index + 1).padStart(2, "0")}</span><div><b>{typeof lesson.title === "string" && (lesson.title.includes("$") || lesson.title.includes("\\")) ? <MathText>{lesson.title}</MathText> : lesson.title}</b><small>{locked ? (lesson.hasVideo ? "Có video · Cần mở khóa để xem" : "Đang cập nhật bài giảng") : `${lesson.durationMinutes ? `${lesson.durationMinutes} phút` : "Bài học"}${lesson.questions.length > 0 ? ` · ${lesson.questions.length} câu` : ""}`}</small></div></button>) : <p>Khóa học đang được biên soạn.</p>}</aside><main className="lesson-stage">{activeLesson ? <><div className="video-shell" ref={lessonVideoRef}>{locked ? <div className="video-empty"><span>🔒</span><b>Khóa học chưa được mở</b><p>Nhập mã kích hoạt ở phía trên để xem video bài học.</p></div> : activeLesson.videoUrl ? <VideoPlayer key={activeLesson.videoUrl} src={activeLesson.videoUrl} title={`Video bài ${activeLesson.title}`} /> : <div className="video-empty"><span>▶</span><b>Video đang được chuẩn bị</b></div>}</div>{!locked && activeLesson.videoUrl && loggedIn ? <VideoStepTutorTrigger videoContainerRef={lessonVideoRef} targetKind="lesson" targetId={activeLesson.id} isLessonVideo accessCode={accessCode} sessionToken={sessionToken} /> : null}<div className="lesson-copy"><span>Bài {lessons.findIndex((item) => item.id === activeLesson.id) + 1} · {course.grade} · {course.title}{activeLesson.durationMinutes ? ` · ${activeLesson.durationMinutes} phút` : ""}</span><h2>{typeof activeLesson.title === "string" && (activeLesson.title.includes("$") || activeLesson.title.includes("\\")) ? <MathText>{activeLesson.title}</MathText> : activeLesson.title}</h2>{activeLesson.summary ? <p><b>Tóm tắt:{" "}</b>{activeLesson.summary}</p> : null}</div>{locked ? null : <Quiz key={activeLesson.id} lesson={activeLesson} accessCode={accessCode} sessionToken={sessionToken} />}</> : <div className="inline-empty"><b>Chưa có nội dung.</b><span>Hãy quay lại sau khi giáo viên thêm bài học.</span></div>}</main>
      </div>
    ) : null}
  </section>;
}

function WeakTopicChart({ topics }: { topics: StudentDashboardData["weakTopics"] }) {
  return <LazySlot><WeakTopicChartLazy topics={topics} /></LazySlot>;
}

// Thẻ gắn cho học sinh học tệ / cần chăm sóc: tiêu chí do máy chủ tính từ
// dữ liệu thật — điểm trung bình dưới 5 (tỉ lệ làm đúng chung dưới 50%)
// hoặc có từ 3 chủ đề yếu trở lên.
function CareTag() {
  return <span className="care-tag" title="Điểm trung bình dưới 5 hoặc có từ 3 chủ đề yếu trở lên — nên được giáo viên quan tâm thêm">Cần chăm sóc</span>;
}

function StudentRadar({ student }: { student: InsightStudent }) {
  return <LazySlot><StudentRadarLazy student={student} /></LazySlot>;
}

function AnalysisReport({ analysis, onOpen }: { analysis: PhotoAnalysis; onOpen?: (courseId: number, lessonId: number) => void }) {
  const statusLabel = analysis.status === "complete" ? "Đã phân tích" : analysis.status === "partial" ? "Ảnh chưa đủ rõ" : "Không đọc được ảnh";
  return <article className="analysis-report"><header><div><span className={`analysis-status ${analysis.status}`}>{statusLabel}</span><h4>{analysis.testName}</h4><small>{new Date(analysis.createdAt).toLocaleString("vi-VN")}{analysis.scoreText ? ` · ${analysis.scoreText}` : ""}</small></div><b>{analysis.findings.length} lỗi nhận diện</b></header><p className="analysis-summary">{typeof analysis.summary === "string" && (analysis.summary.includes("$") || analysis.summary.includes("\\")) ? <MathText>{analysis.summary}</MathText> : analysis.summary}</p>{analysis.findings.length ? <div className="finding-list">{analysis.findings.map((finding, index) => <section key={`${finding.questionLabel}-${index}`}><div className="finding-title"><span>{finding.questionLabel || `Lỗi ${index + 1}`}</span><b>{typeof finding.topic === "string" && (finding.topic.includes("$") || finding.topic.includes("\\")) ? <MathText>{finding.topic}</MathText> : finding.topic}</b><small>Độ tin cậy: {finding.confidence === "high" ? "cao" : finding.confidence === "medium" ? "vừa" : "thấp"}</small></div><p><strong>Bằng chứng:</strong> {finding.evidence}</p><p><strong>Nên làm:</strong> {finding.advice}</p>{onOpen && finding.recommendedCourseId && finding.recommendedLessonId ? <button className="secondary" onClick={() => onOpen(finding.recommendedCourseId ?? 0, finding.recommendedLessonId ?? 0)}>Mở bài {finding.recommendedLessonTitle}</button> : null}</section>)}</div> : null}<div className="overall-advice"><b>Lời khuyên chung</b><p>{analysis.overallAdvice}</p></div></article>;
}

function PhotoAnalysisForm({ studentId }: { studentId: number }) {
  const queryClient = useQueryClient();
  const [testName, setTestName] = useState("");
  const [teacherNote, setTeacherNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState("");
  const analyze = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("Hãy chọn ảnh bài làm.");
      const encoded = await fileToBase64(file);
      if (encoded.mimeType !== "image/jpeg" && encoded.mimeType !== "image/png") throw new Error("Ảnh cần ở định dạng JPG hoặc PNG.");
      return api.analyzeWorksheetPhoto({ studentId, testName, teacherNote, imageDataBase64: encoded.dataBase64, imageMimeType: encoded.mimeType, imageFilename: file.name });
    },
    onSuccess: async () => {
      setTestName(""); setTeacherNote(""); setFile(null);
      await queryClient.invalidateQueries({ queryKey: ["student-insights"] });
      toast.success("Đã phân tích xong bài làm", "Kết quả phân tích hiện trong mục “Kết quả phân tích ảnh” của học sinh.");
    },
    onError: (error) => toast.fromError(error, "Không phân tích được ảnh bài làm"),
  });
  const chooseFile = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0] ?? null;
    if (picked && picked.size > 10 * 1024 * 1024) { event.target.value = ""; setFile(null); setFileError("Ảnh vượt quá 10 MB."); return; }
    if (picked && !["image/jpeg", "image/png"].includes(picked.type)) { event.target.value = ""; setFile(null); setFileError("Chỉ nhận ảnh JPG hoặc PNG."); return; }
    setFileError(""); setFile(picked);
  };
  return <form className="data-panel photo-analysis-form" onSubmit={(event) => { event.preventDefault(); analyze.mutate(); }}><div className="panel-head"><div><h3>Phân tích ảnh bài làm</h3><span>AI đọc phần chấm, đối chiếu nội dung và gợi ý ôn tập</span></div></div><Field required label="Tên bài kiểm tra"><input data-vn-ime value={testName} onChange={(e) => setTestName(e.target.value)} required placeholder="Ví dụ: Kiểm tra Chương I" /></Field><Field required label="Ảnh bài làm đã chấm" hint="JPG hoặc PNG, tối đa 10 MB. Ảnh nên rõ cả câu hỏi, bài làm và dấu chấm."><input type="file" accept="image/jpeg,image/png" onChange={chooseFile} required /></Field><Field label="Ghi chú cho hệ thống (không bắt buộc)"><textarea data-vn-ime value={teacherNote} onChange={(e) => setTeacherNote(e.target.value)} rows={2} placeholder="Ví dụ: Trang 1/2, học sinh làm tự luận" /></Field>{fileError ? <p className="error">{fileError}</p> : null}{analyze.error ? <p className="error">{String(analyze.error)}</p> : null}<button className="primary" disabled={analyze.isPending}>{analyze.isPending ? "Đang đọc và phân tích ảnh…" : "Phân tích bài làm"}</button><small className="analysis-note">Kết quả có ghi độ tin cậy. Hãy kiểm tra lại những lỗi đánh dấu “thấp” hoặc ảnh chưa đủ rõ.</small></form>;
}

function StudentAccessPanel({ studentId, email }: { studentId: number; email: string | null }) {
  const queryClient = useQueryClient();
  const [emailInput, setEmailInput] = useState(email ?? "");
  const saveEmail = useMutation({
    mutationFn: () => api.updateStudent({ id: studentId, email: emailInput.trim() }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["student-insights"] }); toast.success("Đã lưu email đăng nhập", emailInput.trim() ? `Học sinh dùng ${emailInput.trim()} để xin mã đăng nhập qua email.` : "Đã gỡ email khỏi hồ sơ học sinh."); },
    onError: (error) => toast.fromError(error, "Không lưu được email"),
  });
  const allStudents = useQuery({ queryKey: ["student-insights"], queryFn: () => api.listStudentInsights({}) });
  const duplicateOwner = emailInput.trim() ? allStudents.data?.students.find((student) => student.id !== studentId && (student.email ?? "").toLocaleLowerCase("vi") === emailInput.trim().toLocaleLowerCase("vi")) : undefined;
  return <section className="data-panel access-panel"><div className="panel-head"><div><h3>Email đăng nhập của học sinh</h3><span>Mã đăng nhập 6 số chỉ gửi trực tiếp tới hộp thư học sinh (không lưu bản rõ trên hệ thống theo chuẩn bảo mật v9.9)</span></div></div><form onSubmit={(event) => { event.preventDefault(); saveEmail.mutate(); }}><Field label="Email"><input type="email" value={emailInput} onChange={(e) => setEmailInput(e.target.value)} placeholder="Ví dụ: em@example.com — để trống nếu chưa có" /></Field>{duplicateOwner ? <p className="error">Email này đã thuộc về học sinh "{duplicateOwner.name}" — không thể gán cho hai học sinh.</p> : null}{saveEmail.error ? <p className="error">{String(saveEmail.error)}</p> : null}<div className="row-actions"><button className="primary" disabled={saveEmail.isPending || Boolean(duplicateOwner)}>{saveEmail.isPending ? "Đang lưu…" : "Lưu email"}</button></div></form></section>;
}

function StudentGradeScoreForm({ studentId, grade, latestMathScore }: { studentId: number; grade: string; latestMathScore: number | null }) {
  const queryClient = useQueryClient();
  const [gradeInput, setGradeInput] = useState(grade);
  const [scoreInput, setScoreInput] = useState(latestMathScore === null ? "" : String(latestMathScore).replace(".", ","));
  const [formError, setFormError] = useState("");
  const save = useMutation({
    mutationFn: () => {
      const raw = scoreInput.trim().replace(",", ".");
      const score = raw === "" ? null : Number(raw);
      if (score !== null && (Number.isNaN(score) || score < 0 || score > 10)) throw new Error("Điểm Toán phải là số từ 0 đến 10 (ví dụ: 7,5).");
      return api.updateStudent({ id: studentId, grade: (gradeInput || "") as "10" | "11" | "12" | "", latestMathScore: score });
    },
    onSuccess: async () => { setFormError(""); await queryClient.invalidateQueries({ queryKey: ["student-insights"] }); toast.success("Đã lưu khối & điểm Toán", "Hồ sơ học sinh đã cập nhật."); },
    onError: (error) => setFormError(String(error)),
  });
  return <form className="data-panel inner-panel" onSubmit={(event) => { event.preventDefault(); setFormError(""); save.mutate(); }}><div className="panel-head"><div><h3>Khối &amp; điểm Toán</h3><span>Sửa khối lớp và điểm kiểm tra Toán gần nhất của học sinh</span></div></div><div className="score-inputs"><Field label="Khối lớp đang học"><select value={gradeInput} onChange={(e) => setGradeInput(e.target.value)} aria-label="Khối lớp đang học"><option value="">Chưa đặt khối</option><option value="10">Lớp 10</option><option value="11">Lớp 11</option><option value="12">Lớp 12</option></select></Field><Field label="Điểm Toán gần nhất (thang 10)"><input type="number" min={0} max={10} step={0.5} value={scoreInput} onChange={(e) => setScoreInput(e.target.value)} inputMode="decimal" placeholder="Ví dụ: 7,5" aria-label="Điểm Toán gần nhất của học sinh" /></Field></div>{formError ? <p className="error">{formError}</p> : null}<div className="row-actions"><button className="primary" disabled={save.isPending}>{save.isPending ? "Đang lưu…" : "Lưu khối & điểm"}</button></div></form>;
}

type ImportRow = { name: string; className: string; email: string; grade?: "10" | "11" | "12"; latestMathScore?: number };
type ImportRowStatus = "ok" | "invalid" | "duplicate_email" | "duplicate_in_file";

// Khối suy từ ô lớp/khối ("12", "Lớp 12", "Khối 11" → 12/11); không nhận
// "123" hay "Lớp DEMO".
const gradeFromCell = (cell: string): "10" | "11" | "12" | undefined => {
  const m = /(?:^|\D)(10|11|12)(?!\d)/.exec(cell.trim());
  return m ? (m[1] as "10" | "11" | "12") : undefined;
};
// Điểm chấp nhận cả dấu phẩy (7,5) lẫn dấu chấm (7.5); ngoài 0–10 hoặc
// không phải số thì coi như chưa nhập.
const scoreFromCell = (cell: string): number | undefined => {
  const raw = cell.trim().replace(",", ".");
  if (!raw) return undefined;
  const n = Number(raw);
  return Number.isNaN(n) || n < 0 || n > 10 ? undefined : n;
};

function parseStudentList(text: string): ImportRow[] {
  const cleaned = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = cleaned.split("\n").filter((line) => line.trim().length > 0);
  if (!lines.length) return [];
  const splitLine = (line: string): string[] => {
    const delimiter = line.includes("\t") ? "\t" : line.includes(";") ? ";" : ",";
    const cells: string[] = [];
    let current = "";
    let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i] ?? "";
      if (quoted) {
        if (ch === '"') {
          if (line[i + 1] === '"') { current += '"'; i += 1; } else quoted = false;
        } else current += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === delimiter) { cells.push(current.trim()); current = ""; }
      else current += ch;
    }
    cells.push(current.trim());
    return cells;
  };
  const rows = lines.map(splitLine);
  const header = (rows[0] ?? []).map((cell) => cell.toLocaleLowerCase("vi"));
  // AUD-36: chỉ coi hàng đầu là tiêu đề khi khớp mẫu tiêu đề ở NHIỀU cột
  // (≥2 nhóm từ khóa) — một ô Lớp ghi "Lớp 12A1" ở hàng dữ liệu đầu
  // không đủ để nuốt mất học sinh đầu tiên.
  const headerGroupCount = [
    /tên|name|họ/,
    /lớp|class/,
    /email|mail/,
    /khối|grade/,
    /điểm|score/,
  ].filter((pattern) => header.some((cell) => pattern.test(cell))).length;
  const hasHeader = headerGroupCount >= 2;
  let nameIdx = 0;
  let classIdx = 1;
  let emailIdx = 2;
  let gradeIdx = 3;
  let scoreIdx = 4;
  if (hasHeader) {
    const foundName = header.findIndex((cell) => cell.includes("tên") || cell.includes("name") || cell.includes("họ"));
    const foundClass = header.findIndex((cell) => cell.includes("lớp") || cell.includes("class"));
    const foundEmail = header.findIndex((cell) => cell.includes("email") || cell.includes("mail"));
    const foundGrade = header.findIndex((cell) => cell.includes("khối") || cell.includes("grade"));
    const foundScore = header.findIndex((cell) => cell.includes("điểm") || cell.includes("score"));
    if (foundName >= 0) nameIdx = foundName;
    if (foundClass >= 0) classIdx = foundClass;
    if (foundEmail >= 0) emailIdx = foundEmail;
    if (foundGrade >= 0) gradeIdx = foundGrade;
    if (foundScore >= 0) scoreIdx = foundScore;
  }
  return (hasHeader ? rows.slice(1) : rows).map((cells) => ({
    name: cells[nameIdx] ?? "",
    className: cells[classIdx] ?? "",
    email: cells[emailIdx] ?? "",
    grade: gradeFromCell(cells[gradeIdx] ?? ""),
    latestMathScore: scoreFromCell(cells[scoreIdx] ?? ""),
  })).filter((row) => row.name || row.email);
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

// Đọc file Excel .xlsx ở phía trình duyệt (xlsx là gói zip chứa XML):
// giải nén sharedStrings + sheet đầu tiên bằng DecompressionStream sẵn có
// của trình duyệt, không gọi dịch vụ ngoài, không thêm thư viện. File .csv
// thì đọc thẳng như cũ. Trả về văn bản phân cách bằng tab để parseStudentList
// tách như trước.
async function readSpreadsheetText(file: File): Promise<string> {
  if (!/\.xlsx$/i.test(file.name)) return file.text();
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= 0 && i >= bytes.length - 22 - 66000; i -= 1) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("File .xlsx không đọc được — hãy lưu lại bằng Excel hoặc xuất ra CSV rồi tải lên.");
  const total = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  type ZipEntry = { method: number; size: number; local: number };
  const entries = new Map<string, ZipEntry>();
  for (let n = 0; n < total; n += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const method = view.getUint16(offset + 10, true);
    const size = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const local = view.getUint32(offset + 42, true);
    const name = new TextDecoder().decode(bytes.slice(offset + 46, offset + 46 + nameLen));
    entries.set(name, { method, size, local });
    offset += 46 + nameLen + extraLen + commentLen;
  }
  const extractText = async (name: string): Promise<string> => {
    const entry = entries.get(name);
    if (!entry) return "";
    const nameLen = view.getUint16(entry.local + 26, true);
    const extraLen = view.getUint16(entry.local + 28, true);
    const start = entry.local + 30 + nameLen + extraLen;
    const comp = bytes.slice(start, start + entry.size);
    if (entry.method === 0) return new TextDecoder().decode(comp);
    if (entry.method === 8) {
      const DS = (globalThis as unknown as { DecompressionStream?: new (format: "deflate-raw") => TransformStream<Uint8Array, Uint8Array> }).DecompressionStream;
      if (!DS) throw new Error("Trình duyệt này không giải nén được .xlsx — hãy xuất ra CSV rồi tải lên.");
      const stream = new Blob([comp as BlobPart]).stream().pipeThrough(new DS("deflate-raw"));
      return new TextDecoder().decode(await new Response(stream as BodyInit).arrayBuffer());
    }
    throw new Error("File .xlsx dùng cách nén lạ — hãy xuất ra CSV rồi tải lên.");
  };
  const parser = new DOMParser();
  const shared: string[] = [];
  const sharedXml = await extractText("xl/sharedStrings.xml");
  if (sharedXml) {
    const doc = parser.parseFromString(sharedXml, "text/xml");
    doc.querySelectorAll("si").forEach((si) => { shared.push(Array.from(si.querySelectorAll("t")).map((t) => t.textContent ?? "").join("")); });
  }
  const sheetName = Array.from(entries.keys()).find((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name));
  if (!sheetName) throw new Error("Không thấy trang tính nào trong file .xlsx.");
  const sheetDoc = parser.parseFromString(await extractText(sheetName), "text/xml");
  const lines: string[] = [];
  sheetDoc.querySelectorAll("row").forEach((row) => {
    const cells: string[] = [];
    row.querySelectorAll("c").forEach((cell) => {
      const type = cell.getAttribute("t");
      const value = cell.querySelector("v")?.textContent ?? "";
      const text = type === "s"
        ? (shared[Number(value)] ?? "")
        : type === "inlineStr"
          ? Array.from(cell.querySelectorAll("t")).map((t) => t.textContent ?? "").join("")
          : value;
      // AUD-13: Excel/Sheets không ghi thẻ <c> cho ô trống, nên không được
      // đọc các thẻ theo thứ tự xuất hiện — đặt giá trị theo cột từ thuộc
      // tính r (vd r="D2" → cột 4), ô thiếu điền "" để các cột sau không dồn trái.
      const letters = /^[A-Za-z]+/.exec(cell.getAttribute("r") ?? "")?.[0];
      let idx: number;
      if (letters) {
        let col = 0;
        for (const ch of letters.toUpperCase()) col = col * 26 + (ch.charCodeAt(0) - 64);
        idx = col - 1; // đổi 1-based (A=1) sang 0-based
      } else {
        idx = cells.length; // thẻ không có r (không gặp ở file thật): nối tiếp như cũ
      }
      while (cells.length <= idx) cells.push("");
      cells[idx] = text;
    });
    lines.push(cells.join("\t"));
  });
  return lines.join("\n");
}

function StudentImportExport({ students }: { students: { name: string; email: string | null }[] }) {
  const queryClient = useQueryClient();
  const [rawText, setRawText] = useState("");
  const [fileName, setFileName] = useState("");
  const [fileError, setFileError] = useState("");
  const rows = useMemo(() => parseStudentList(rawText), [rawText]);
  const existingByEmail = useMemo(() => {
    const map = new Map<string, string>();
    for (const student of students) if (student.email) map.set(student.email.toLocaleLowerCase("vi"), student.name);
    return map;
  }, [students]);
  const checked = useMemo(() => {
    const seen = new Set<string>();
    return rows.map((row): { row: ImportRow; status: ImportRowStatus; message: string } => {
      const email = row.email.trim().toLocaleLowerCase("vi");
      if (row.name.trim().length < 2) return { row, status: "invalid", message: "Thiếu họ tên" };
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { row, status: "invalid", message: "Email chưa đúng định dạng" };
      if (email && seen.has(email)) return { row, status: "duplicate_in_file", message: "Trùng email với dòng khác trong danh sách này" };
      if (email) seen.add(email);
      if (email && existingByEmail.has(email)) return { row, status: "duplicate_email", message: `Email đã thuộc về "${existingByEmail.get(email)}"` };
      return { row, status: "ok", message: "Sẵn sàng nhập" };
    });
  }, [rows, existingByEmail]);
  const okCount = checked.filter((item) => item.status === "ok").length;
  const dupCount = checked.filter((item) => item.status === "duplicate_email" || item.status === "duplicate_in_file").length;
  const doImport = useMutation({
    mutationFn: () => api.importStudents({ rows }),
    onSuccess: async (result) => { await queryClient.invalidateQueries({ queryKey: ["student-insights"] }); const skipped = result.results.filter((r) => r.status !== "imported").length; if (skipped) toast.info(`Đã nhập ${result.imported} học sinh`, `${skipped} dòng bị bỏ qua — lý do ghi rõ trong kết quả bên dưới.`); else toast.success(`Đã nhập ${result.imported} học sinh`, "Toàn bộ danh sách hợp lệ đã vào hồ sơ. Tải file kết quả để lấy mã truy cập dự phòng của từng em."); },
    onError: (error) => toast.fromError(error, "Không nhập được danh sách học sinh"),
  });
  const doExport = useMutation({
    mutationFn: () => api.exportStudents({}),
    onSuccess: (result) => { downloadTextFile("danh-sach-hoc-sinh.csv", result.csv); toast.success("Đã xuất danh sách học sinh", "File CSV đã được tải xuống — mở bằng Excel để xem hoặc lưu dự phòng."); },
    onError: (error) => toast.fromError(error, "Không xuất được danh sách học sinh"),
  });
  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!picked) return;
    setFileError("");
    try {
      const text = await readSpreadsheetText(picked);
      setFileName(picked.name);
      setRawText(text);
      doImport.reset();
      if (!parseStudentList(text).length) setFileError("File chưa có dòng học sinh nào đọc được — kiểm tra lại cột Họ và tên, Lớp, Email trong file.");
    } catch (error) {
      setFileName("");
      setRawText("");
      setFileError(error instanceof Error ? error.message : "Không đọc được file này.");
    }
  };
  const downloadResults = () => {
    if (!doImport.data) return;
    const escape = (value: string) => `"${value.replace(/"/g, '""')}"`;
    const lines = ["Dòng,Họ và tên,Kết quả,Chi tiết,Mã truy cập (dự phòng)"];
    for (const result of doImport.data.results) {
      lines.push([String(result.row), result.name, result.status === "imported" ? "Đã nhập" : "Bỏ qua", result.message, result.accessCode ?? ""].map(escape).join(","));
    }
    downloadTextFile("ket-qua-nhap-hoc-sinh.csv", `\uFEFF${lines.join("\r\n")}`);
  };
  return <section className="data-panel import-export"><div className="panel-head"><div><h3>Cách 2 · Import file Excel</h3><span>Tải file .xlsx hoặc .csv — cột theo thứ tự: Họ và tên, Lớp, Email, Khối, Điểm Toán gần nhất (Khối và Điểm không bắt buộc; có hàng tiêu đề càng tốt; điểm dùng 7.5 hoặc 7,5)</span></div></div><div className="import-grid"><div><Field required label="Chọn file danh sách (.xlsx / .csv)"><input type="file" accept=".xlsx,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,text/plain" onChange={onFile} aria-label="Chọn file Excel hoặc CSV danh sách học sinh" /></Field>{fileError ? <p className="error" role="alert">{fileError}</p> : null}<div className="row-actions"><button type="button" className="secondary" onClick={() => downloadTextFile("mau-danh-sach-hoc-sinh.csv", "\uFEFFHọ và tên,Lớp,Email,Khối,Điểm Toán gần nhất\r\nNguyễn Văn A,12A1,a@example.com,12,7.5")}>Tải file mẫu CSV</button><button type="button" className="secondary" disabled={doExport.isPending || !students.length} onClick={() => doExport.mutate()}>{doExport.isPending ? "Đang xuất…" : `Xuất danh sách (${students.length} học sinh)`}</button></div>{doExport.error ? <p className="error">{String(doExport.error)}</p> : null}<small className="gate-note">File xuất ra gồm họ tên, lớp và email — mở được bằng Excel. Mã truy cập của học sinh được lưu dạng mã băm nên không xuất ra được; mã mới tạo khi nhập sẽ có trong file kết quả nhập.</small></div><div>{rows.length ? <><div className="import-summary"><b>{rows.length} dòng{fileName ? ` từ ${fileName}` : ""}</b><span>{okCount} dòng sẵn sàng nhập · {dupCount} dòng trùng email · {checked.length - okCount - dupCount} dòng chưa hợp lệ</span></div><div className="import-preview" role="table" aria-label="Xem trước danh sách nhập">{checked.map((item, index) => <div className={`import-row ${item.status}`} role="row" key={`${index}-${item.row.email}-${item.row.name}`}><span className="import-row-no">{index + 1}</span><span className="import-row-main"><b>{item.row.name || "(chưa có tên)"}</b><small>{item.row.className || "—"} · {item.row.email || "chưa có email"}{item.row.grade ? ` · Khối ${item.row.grade}` : ""}{typeof item.row.latestMathScore === "number" ? ` · Điểm ${String(item.row.latestMathScore).replace(".", ",")}` : ""}</small></span><span className={`import-status ${item.status}`}>{item.message}</span></div>)}</div>{doImport.error ? <p className="error">{String(doImport.error)}</p> : null}{doImport.data ? <div className="import-result"><p className="success-note">Đã nhập {doImport.data.imported}/{rows.length} học sinh. {doImport.data.results.filter((r) => r.status !== "imported").length ? "Các dòng bị bỏ qua có ghi rõ lý do bên dưới." : ""}</p>{doImport.data.results.filter((r) => r.status !== "imported").map((r) => <p className="error" key={r.row}>Dòng {r.row} — {r.name || "(chưa có tên)"}: {r.message}</p>)}{doImport.data.results.some((r) => r.accessCode) ? <><div className="import-codes">{doImport.data.results.filter((r) => r.accessCode).map((r) => <div key={r.row}><b>{r.name}</b><code>{r.accessCode}</code></div>)}</div><small className="gate-note">Đây là mã truy cập dự phòng của các học sinh vừa nhập — chỉ hiện lần này. Hãy tải file kết quả để lưu lại và phát cho từng em.</small><button type="button" className="secondary" onClick={downloadResults}>Tải kết quả nhập (CSV, kèm mã truy cập)</button></> : null}</div> : <button type="button" className="primary" disabled={!okCount || doImport.isPending} onClick={() => doImport.mutate()}>{doImport.isPending ? "Đang nhập…" : `Nhập ${okCount} học sinh hợp lệ`}</button>}</> : <div className="chart-empty"><b>Chưa có danh sách để nhập.</b><span>Chọn file .xlsx hoặc .csv — hệ thống sẽ kiểm tra từng dòng và báo ngay dòng nào trùng email trước khi bạn bấm nhập.</span></div>}</div></div></section>;
}

// ===== Sổ chọn (dropdown) cho bộ lọc Khối / Lớp =====
// Nút sổ chọn thật thay cho viên pill tĩnh trước đây: bấm vào thì xổ danh
// sách lựa chọn, mục đang chọn có dấu tick, chọn xong đóng sổ và lọc ngay,
// bấm ra ngoài hoặc nhấn Escape cũng đóng, dùng được bằng bàn phím (các
// mục trong sổ là nút bấm thật, Tab/Enter/Space hoạt động bình thường).
function FilterSelect({ caption, value, options, onChange, ariaLabel }: { caption: string; value: string; options: { value: string; label: string }[]; onChange: (value: string) => void; ariaLabel: string }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => { if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false); };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => { document.removeEventListener("pointerdown", onPointerDown); document.removeEventListener("keydown", onKeyDown); };
  }, [open ]);
  const selectedLabel = options.find((option) => option.value === value)?.label ?? options[0]?.label ?? "Tất cả";
  return <div className="filter-select" ref={rootRef}>
    <span className="filter-select-caption" aria-hidden="true">{caption}</span>
    <button type="button" className={`filter-select-button${open ? " open" : ""}`} aria-haspopup="listbox" aria-expanded={open} aria-label={`${ariaLabel}: đang chọn ${selectedLabel} — bấm để mở sổ chọn`} onClick={() => setOpen((current) => !current)}>
      <span className="filter-select-value">{selectedLabel}</span>
      <span className="filter-select-chevron" aria-hidden="true">{open ? "▴" : "▾"}</span>
    </button>
    {open ? <ul className="filter-select-menu" role="listbox" aria-label={ariaLabel}>
      {options.map((option) => <li key={option.value || "__all__"} role="presentation">
        <button type="button" role="option" aria-selected={option.value === value} className={`filter-select-option${option.value === value ? " selected" : ""}`} onClick={() => { onChange(option.value); setOpen(false); }}>
          <span>{option.label}</span>
          {option.value === value ? <span className="filter-select-tick" aria-hidden="true">✓</span> : null}
        </button>
      </li>)}
    </ul> : null}
  </div>;
}

// ===== Luồng chào mừng giáo viên mới =====
// Chỉ hiện khi máy chủ báo needsOnboarding (chưa hoàn tất hồ sơ và chưa có
// dữ liệu cũ, hoặc luồng được mở lại chủ động). 4 màn hình: chào mừng →
// 1) thông tin cơ bản → 2) lớp học muốn tạo → 3) nhập danh sách học sinh.
// Trường bắt buộc gắn (*) đỏ và được kiểm tra ngay tại trường trước khi
// cho qua bước; bước 3 được "Để sau".
function RequiredMark() {
  return <><span className="req-star" aria-hidden="true">*</span><span className="sr-only">(bắt buộc)</span></>;
}

const ONBOARDING_CLASS_PRESETS = ["Lớp 10", "Lớp 11", "Lớp 12", "Ôn thi tốt nghiệp THPT", "Ôn thi đại học", "Ôn thi V-ACT"];
const TEACHER_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function TeacherOnboarding({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const [step, setStep] = useState(0);
  const [fullName, setFullName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [school, setSchool] = useState("");
  const [department, setDepartment] = useState("");
  const [phone, setPhone] = useState("");
  const [errors, setErrors] = useState<{ fullName?: string; email?: string; phone?: string; classes?: string }>({});
  const [selectedClasses, setSelectedClasses] = useState<string[]>([]);
  const [customClass, setCustomClass] = useState("");
  const complete = useMutation({
    mutationFn: () => api.completeTeacherOnboarding({ fullName: fullName.trim(), contactEmail: contactEmail.trim(), school: school.trim(), department: department.trim(), phone: phone.trim(), classes: selectedClasses }),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["teacher-onboarding"] });
      await queryClient.invalidateQueries({ queryKey: ["workspace"] });
      await queryClient.invalidateQueries({ queryKey: ["student-insights"] });
      await queryClient.invalidateQueries({ queryKey: ["teacher-work-log"] });
      toast.success("Hoàn tất đăng ký — chào mừng bạn đến với Học Toán Online", result.createdCourses ? `Đã tạo ${result.createdCourses} lớp/khóa học bản nháp từ lựa chọn của bạn — mở mục Khóa học để thêm bài học.` : "Hồ sơ của bạn đã được lưu — các lớp đã chọn đã có trong tài khoản.");
      onDone();
    },
    onError: (error) => toast.fromError(error, "Không hoàn tất được đăng ký"),
  });
  const validateStep1 = (): boolean => {
    const next: typeof errors = {};
    if (fullName.trim().length < 2) next.fullName = "Họ và tên là bắt buộc — hãy nhập họ và tên của bạn (ít nhất 2 ký tự).";
    if (!contactEmail.trim()) next.email = "Email liên hệ là bắt buộc — hãy nhập email của bạn.";
    else if (!TEACHER_EMAIL_RE.test(contactEmail.trim())) next.email = "Email chưa đúng định dạng (ví dụ đúng: ten@truong.edu.vn).";
    if (phone.trim() && !/^[0-9+\s().-]{9,18}$/.test(phone.trim())) next.phone = "Số điện thoại chưa đúng định dạng — chỉ gồm số, dấu + và khoảng trắng (9–15 ký tự).";
    setErrors(next);
    return Object.keys(next).length === 0;
  };
  const validateStep2 = (): boolean => {
    if (!selectedClasses.length) { setErrors({ classes: "Hãy chọn ít nhất 1 thẻ lớp hoặc thêm một lớp tự đặt tên." }); return false; }
    setErrors({});
    return true;
  };
  const toggleClass = (label: string) => { setSelectedClasses((current) => current.includes(label) ? current.filter((item) => item !== label) : [...current, label]); setErrors((current) => ({ ...current, classes: undefined })); };
  const addCustomClass = () => {
    const label = customClass.trim();
    if (label.length < 2) { setErrors((current) => ({ ...current, classes: "Tên lớp tự thêm cần ít nhất 2 ký tự." })); return; }
    if (!selectedClasses.includes(label)) setSelectedClasses((current) => [...current, label]);
    setCustomClass("");
    setErrors((current) => ({ ...current, classes: undefined }));
  };
  const stepLabels = ["Chào mừng", "1 · Thông tin cơ bản", "2 · Lớp học muốn tạo", "3 · Danh sách học sinh"];
  return <section className="onboarding" aria-label="Luồng chào mừng giáo viên mới">
    <ol className="onboarding-steps" aria-label="Các bước đăng ký giáo viên mới">
      {stepLabels.map((label, index) => <li key={label} className={index === step ? "active" : index < step ? "done" : ""} aria-current={index === step ? "step" : undefined}>{label}</li>)}
    </ol>
    {step === 0 ? <div className="onboarding-card">
      <span className="step-no">Chào mừng giáo viên mới</span>
      <h1>Đây là trang web học Toán THPT</h1>
      <p>Học Toán Online giúp bạn dạy một lần rồi dùng lại nhiều lần, quản lý lớp học thêm và bán khóa học — mọi thứ gói trong một trang:</p>
      <ul className="onboarding-intro-list">
        <li><b>Video bài giảng theo bài</b> — quay một lần, học sinh xem lại bất cứ lúc nào.</li>
        <li><b>Trắc nghiệm chấm tự động</b> — ngân hàng câu hỏi, ma trận, sinh đề và đáp án kèm lời giải.</li>
        <li><b>Quản lý lớp học thêm</b> — hồ sơ từng học sinh, điểm số, tiến bộ và nhiệm vụ được giao.</li>
        <li><b>Khóa học bằng mã kích hoạt</b> — thu tiền qua kênh riêng của bạn rồi cấp mã mở khóa.</li>
      </ul>
      <p>Ba bước ngắn tiếp theo: nhập thông tin cơ bản, chọn các lớp bạn muốn tạo, rồi nhập danh sách học sinh (bước cuối để sau cũng được).</p>
      <button type="button" className="primary big" onClick={() => setStep(1)}>Bắt đầu đăng ký</button>
    </div> : null}
    {step === 1 ? <form className="onboarding-card" noValidate onSubmit={(event) => { event.preventDefault(); if (validateStep1()) setStep(2); }}>
      <span className="step-no">Bước 1 / 3</span>
      <h2>Thông tin cơ bản của bạn</h2>
      <p>Trường có dấu <RequiredMark /> là bắt buộc — hệ thống kiểm tra ngay khi bạn bấm Tiếp tục, sai ở trường nào sẽ báo ngay tại trường đó.</p>
      <div className="form-grid">
        <label className="field"><span>Họ và tên <RequiredMark /></span>
          <input value={fullName} onChange={(e) => { setFullName(e.target.value); setErrors((current) => ({ ...current, fullName: undefined })); }} aria-required="true" aria-invalid={Boolean(errors.fullName)} aria-describedby={errors.fullName ? "ob-err-name" : undefined} placeholder="Ví dụ: Nguyễn Văn A" autoComplete="name" />
          {errors.fullName ? <small className="field-error" id="ob-err-name" role="alert">{errors.fullName}</small> : null}
        </label>
        <label className="field"><span>Email liên hệ <RequiredMark /></span>
          <input type="email" value={contactEmail} onChange={(e) => { setContactEmail(e.target.value); setErrors((current) => ({ ...current, email: undefined })); }} aria-required="true" aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "ob-err-email" : undefined} placeholder="ten@truong.edu.vn" autoComplete="email" />
          {errors.email ? <small className="field-error" id="ob-err-email" role="alert">{errors.email}</small> : null}
        </label>
        <label className="field"><span>Trường đang dạy</span>
          <input value={school} onChange={(e) => setSchool(e.target.value)} placeholder="Ví dụ: THPT ABC" autoComplete="organization" />
        </label>
        <label className="field"><span>Tổ chuyên môn</span>
          <input value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="Ví dụ: Tổ Toán" />
        </label>
        <label className="field"><span>Số điện thoại</span>
          <input type="tel" value={phone} onChange={(e) => { setPhone(e.target.value); setErrors((current) => ({ ...current, phone: undefined })); }} aria-invalid={Boolean(errors.phone)} aria-describedby={errors.phone ? "ob-err-phone" : undefined} placeholder="Không bắt buộc" autoComplete="tel" />
          {errors.phone ? <small className="field-error" id="ob-err-phone" role="alert">{errors.phone}</small> : null}
        </label>
      </div>
      <div className="row-actions">
        <button type="button" className="secondary" onClick={() => setStep(0)}>← Quay lại</button>
        <button type="submit" className="primary">Tiếp tục — sang chọn lớp</button>
      </div>
    </form> : null}
    {step === 2 ? <div className="onboarding-card">
      <span className="step-no">Bước 2 / 3</span>
      <h2>Bạn muốn tạo những lớp học nào? <RequiredMark /></h2>
      <p>Bấm vào các thẻ để chọn — chọn ít nhất 1 thẻ, hoặc tự thêm lớp theo tên lớp của bạn (ví dụ 12A1). Các lớp đã chọn sẽ được tạo thật trong tài khoản của bạn khi bạn hoàn tất đăng ký.</p>
      <div className="onboarding-class-chips" role="group" aria-label="Thẻ chọn nhanh lớp học muốn tạo">
        {ONBOARDING_CLASS_PRESETS.map((label) => <button key={label} type="button" className={`onboarding-chip${selectedClasses.includes(label) ? " active" : ""}`} aria-pressed={selectedClasses.includes(label)} onClick={() => toggleClass(label)}>{selectedClasses.includes(label) ? "✓ " : ""}{label}</button>)}
      </div>
      <form className="onboarding-custom-class" onSubmit={(event) => { event.preventDefault(); addCustomClass(); }}>
        <label className="field"><span>Thêm lớp tự đặt tên</span>
          <input value={customClass} onChange={(e) => setCustomClass(e.target.value)} placeholder="Ví dụ: 12A1 — Lớp học thêm tối thứ 3" aria-label="Tên lớp tự đặt thêm" />
        </label>
        <button type="submit" className="secondary">+ Thêm lớp này</button>
      </form>
      {selectedClasses.length ? <div className="onboarding-selected" aria-label="Các lớp đã chọn">
        <b>Đã chọn {selectedClasses.length} lớp:</b>
        <div className="onboarding-selected-chips">{selectedClasses.map((label) => <span key={label} className="onboarding-selected-chip">{label}<button type="button" aria-label={`Bỏ chọn lớp ${label}`} onClick={() => toggleClass(label)}>×</button></span>)}</div>
      </div> : <p className="gate-note">Chưa chọn lớp nào.</p>}
      {errors.classes ? <p className="field-error" role="alert">{errors.classes}</p> : null}
      <div className="row-actions">
        <button type="button" className="secondary" onClick={() => setStep(1)}>← Quay lại thông tin</button>
        <button type="button" className="primary" onClick={() => { if (validateStep2()) setStep(3); }}>Tiếp tục — sang nhập học sinh</button>
      </div>
    </div> : null}
    {step === 3 ? <div className="onboarding-card wide">
      <span className="step-no">Bước 3 / 3</span>
      <h2>Nhập danh sách học sinh cho từng lớp</h2>
      <p>Nhập danh sách cho các lớp bạn vừa chọn bằng một trong các cách sau — bước này <b>để sau cũng được</b>, bạn có thể bổ sung bất cứ lúc nào ở mục Học sinh → Thêm học sinh:</p>
      <ul className="onboarding-intro-list">
        <li><b>Nhập tay từng em</b> — điền họ tên, lớp và email ở mục Học sinh → Thêm học sinh sau khi vào trang giáo viên.</li>
        <li><b>Import file Excel</b> — tải file .xlsx hoặc .csv danh sách lớp lên, hệ thống kiểm tra và báo trùng email trước khi nhập.</li>
      </ul>
      {complete.error ? <p className="error">{String(complete.error)}</p> : null}
      <div className="row-actions">
        <button type="button" className="secondary" onClick={() => setStep(2)}>← Quay lại chọn lớp</button>
        <button type="button" className="secondary" disabled={complete.isPending} onClick={() => complete.mutate()}>Để sau — vào trang giáo viên</button>
        <button type="button" className="primary" disabled={complete.isPending} onClick={() => complete.mutate()}>{complete.isPending ? "Đang hoàn tất…" : "Hoàn tất — vào trang giáo viên"}</button>
      </div>
      <small className="gate-note">Bấm Hoàn tất (hoặc Để sau) sẽ lưu hồ sơ của bạn và tạo thật các lớp đã chọn ở bước 2 — lần vào sau luồng này không hiện lại nữa.</small>
    </div> : null}
  </section>;
}

type InsightsData = ApiResponse<typeof api, "listStudentInsights">;
type InsightStudent = InsightsData["students"][number];
type TaskTargets = InsightsData["taskTargets"];

function CollapsibleSection({ title, hint, defaultOpen = false, children }: { title: string; hint?: string; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return <section className="data-panel collapsible-panel">
    <button type="button" className="collapsible-head" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
      <span className="collapsible-copy"><b>{title}</b>{hint ? <small>{hint}</small> : null}</span>
      <span className="collapsible-chevron" aria-hidden="true">{open ? "▾" : "▸"}</span>
    </button>
    {open ? <div className="collapsible-body">{children}</div> : null}
  </section>;
}

function StudentLoginPanel({ student }: { student: InsightStudent }) {
  const deviceCounts = new Map<string, number>();
  for (const login of student.logins) deviceCounts.set(login.deviceType, (deviceCounts.get(login.deviceType) ?? 0) + 1);
  return <div>
    <div className="activity-summary">
      <div><span>Lần gần nhất</span><b>{student.lastLoginAt ? formatDateTime(student.lastLoginAt) : "Chưa từng đăng nhập"}</b></div>
      <div><span>Số lần đăng nhập</span><b>{student.loginCount} lần</b></div>
      <div><span>Thiết bị đã dùng</span><b>{deviceCounts.size ? Array.from(deviceCounts, ([type, count]) => `${deviceTypeLabels[type] ?? type} × ${count}`).join(" · ") : "—"}</b></div>
    </div>
    {student.logins.length ? <div className="login-list">{student.logins.map((login) => <article key={login.id}><div><b>{formatDateTime(login.createdAt)}</b><small>{login.method === "email_code" ? "Đăng nhập bằng mã gửi qua email" : login.method === "password" ? "Đăng nhập bằng email + mật khẩu" : "Đăng nhập bằng mã học sinh (dự phòng)"}</small></div><div className="login-device"><b>{login.deviceLabel || deviceTypeLabels[login.deviceType] || login.deviceType}</b><small>{login.locationHint || (login.timezone ? `Múi giờ ${login.timezone}` : "Chưa xác định được khu vực")}</small></div></article>)}</div> : <div className="chart-empty"><b>Chưa ghi nhận lần đăng nhập nào.</b><span>Mỗi lần học sinh đăng nhập thành công sẽ được ghi lại tại đây — kèm giờ, cách đăng nhập và loại thiết bị.</span></div>}
    <small className="gate-note">Vị trí đăng nhập chỉ ở mức tương đối theo múi giờ/khu vực mạng của thiết bị học sinh, không phải địa chỉ nhà chính xác — hệ thống không thu tọa độ GPS của học sinh.</small>
  </div>;
}

function StudentProgressPanel({ student }: { student: InsightStudent }) {
  const videosDone = student.videoProgress.filter((item) => item.completed).length;
  const tasksDone = student.tasks.filter((item) => item.status === "completed").length;
  return <div>
    <div className="progress-lines">
      <div><span>Video đã mở xem</span><b>{student.videoProgress.length} video · {videosDone} video đã xem xong</b></div>
      <div><span>Nhiệm vụ đã hoàn thành</span><b>{tasksDone}/{student.tasks.length}</b></div>
      <div className="progress-bar" role="img" aria-label={`Đã hoàn thành ${tasksDone} trên ${student.tasks.length} nhiệm vụ`}><i style={{ width: `${student.tasks.length ? Math.round((tasksDone / student.tasks.length) * 100) : 0}%` }} /></div>
    </div>
    {student.videoProgress.length ? <div className="video-progress-list">{student.videoProgress.map((item) => <article key={item.videoId}><div><b>{typeof item.title === "string" && (item.title.includes("$") || item.title.includes("\\")) ? <MathText>{item.title}</MathText> : item.title}</b><small>{item.lessonTitle ? `${item.track ? `${item.track} · ` : ""}${item.lessonTitle} · ` : item.track ? `${item.track} · ` : ""}Mở xem {item.watchCount} lần · gần nhất {formatDateTime(item.lastWatchedAt)}</small></div><span className={item.completed ? "watch-state done" : "watch-state"}>{item.completed ? "Đã xem xong" : "Đang xem"}</span></article>)}</div> : <p className="gate-note">Học sinh chưa mở video nào trong kho video.</p>}
  </div>;
}

function StudentTasksPanel({ student }: { student: InsightStudent }) {
  const queryClient = useQueryClient();
  const setStatus = useMutation({
    mutationFn: ({ assignmentId, status }: { assignmentId: number; status: "pending" | "completed" }) => api.setAssignmentStatus({ assignmentId, status }),
    onSuccess: async (_result, variables) => { await queryClient.invalidateQueries({ queryKey: ["student-insights"] }); await queryClient.invalidateQueries({ queryKey: ["teacher-work-log"] }); toast.success(variables.status === "completed" ? "Đã đánh dấu nhiệm vụ hoàn thành" : "Đã mở lại nhiệm vụ", variables.status === "completed" ? "Tiến độ của học sinh đã được cập nhật." : "Nhiệm vụ trở lại trạng thái chưa làm."); },
    onError: (error) => toast.fromError(error, "Không cập nhật được trạng thái nhiệm vụ"),
  });
  const removeTask = useMutation({
    mutationFn: (id: number) => api.deleteLearningTask({ id }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["student-insights"] }); toast.success("Đã xóa nhiệm vụ", "Nhiệm vụ đã được gỡ khỏi tất cả học sinh được giao."); },
    onError: (error) => toast.fromError(error, "Không xóa được nhiệm vụ"),
  });
  const [deleteTaskId, setDeleteTaskId] = useState<number | null>(null);
  const tasksDone = student.tasks.filter((item) => item.status === "completed").length;
  const today = new Date().toISOString().slice(0, 10);
  return <div>
    <p className="gate-note">{tasksDone}/{student.tasks.length} nhiệm vụ đã hoàn thành.</p>
    {setStatus.error ? <p className="error">{String(setStatus.error)}</p> : null}
    {removeTask.error ? <p className="error">{String(removeTask.error)}</p> : null}
    {student.tasks.length ? <div className="task-list">{student.tasks.map((task) => { const overdue = task.status === "pending" && task.dueOn !== null && task.dueOn < today; return <article key={task.assignmentId} className={task.status === "completed" ? "task done" : "task"}><div className="task-main"><b>{typeof task.title === "string" && (task.title.includes("$") || task.title.includes("\\")) ? <MathText>{task.title}</MathText> : task.title}</b><small>{taskKindLabels[task.kind] ?? task.kind} · {task.targetLabel}{task.dueOn ? ` · Hạn: ${new Date(`${task.dueOn}T00:00:00`).toLocaleDateString("vi-VN")}` : ""}{overdue ? " · ĐÃ QUÁ HẠN" : ""}</small>{task.instructions ? <small className="task-note">{task.instructions}</small> : null}{task.status === "completed" && task.completedAt ? <small>Hoàn thành lúc {formatDateTime(task.completedAt)}</small> : null}</div><div className="task-actions"><span className={task.status === "completed" ? "task-state done" : "task-state"}>{task.status === "completed" ? "Đã hoàn thành" : "Chưa làm"}</span><button type="button" className="secondary" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ assignmentId: task.assignmentId, status: task.status === "completed" ? "pending" : "completed" })}>{task.status === "completed" ? "Đánh dấu chưa làm" : "Đánh dấu đã làm"}</button>{deleteTaskId === task.taskId ? <><button type="button" className="danger" disabled={removeTask.isPending} onClick={() => removeTask.mutate(task.taskId)}>Xóa cho mọi học sinh được giao</button><button type="button" className="text-button" onClick={() => setDeleteTaskId(null)}>Hủy</button></> : <button type="button" className="text-button muted" onClick={() => setDeleteTaskId(task.taskId)}>Xóa nhiệm vụ</button>}</div></article>; })}</div> : <div className="chart-empty"><b>Chưa giao nhiệm vụ nào.</b><span>Dùng mẫu “Giao nhiệm vụ mới” bên dưới để giao việc xem video hoặc làm bài trắc nghiệm cho học sinh này.</span></div>}
  </div>;
}

// Mục 6: form giao nhiệm vụ DUY NHẤT — mọi đường vào (nút "Giao nhiệm
// vụ" ở đầu tab Học sinh, hồ sơ một em, Trợ lý, Đề luyện gợi ý) đều mở
// cùng form này, chỉ khác giá trị điền sẵn (initial). `student` cố định
// khi giao từ hồ sơ một em; không có student thì chọn em trong sổ xuống.
type AssignInitial = {
  kind?: "video" | "exam" | "lesson_quiz" | "custom";
  title?: string; instructions?: string;
  videoId?: number; examId?: number; lessonId?: number;
  dueOn?: string | null; scope?: "one" | "all"; studentId?: number;
};
function AssignTaskForm({ student, students, targets, initial, onDone }: { student?: InsightStudent | null; students: InsightStudent[]; targets: TaskTargets; initial?: AssignInitial; onDone?: () => void }) {
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<"video" | "exam" | "lesson_quiz" | "custom">(initial?.kind ?? "video");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [instructions, setInstructions] = useState(initial?.instructions ?? "");
  const [videoId, setVideoId] = useState(initial?.videoId ? String(initial.videoId) : "");
  const [examId, setExamId] = useState(initial?.examId ? String(initial.examId) : "");
  const [lessonId, setLessonId] = useState(initial?.lessonId ? String(initial.lessonId) : "");
  const [dueOn, setDueOn] = useState(initial?.dueOn ?? "");
  const [scope, setScope] = useState<"one" | "all">(initial?.scope ?? (student ? "one" : "all"));
  const [targetStudentId, setTargetStudentId] = useState(initial?.studentId ? String(initial.studentId) : (student ? String(student.id) : ""));
  const assign = useMutation({
    mutationFn: () => api.assignLearningTask({
      title: title.trim(), instructions: instructions.trim(), kind,
      videoId: kind === "video" ? Number(videoId) || null : null,
      examId: kind === "exam" ? Number(examId) || null : null,
      lessonId: kind === "lesson_quiz" ? Number(lessonId) || null : null,
      dueOn: dueOn || null,
      studentIds: scope === "one" ? [Number(targetStudentId)] : undefined,
      assignToAll: scope === "all",
    }),
    onSuccess: async (result) => { setTitle(""); setInstructions(""); setDueOn(""); await queryClient.invalidateQueries({ queryKey: ["student-insights"] }); await queryClient.invalidateQueries({ queryKey: ["teacher-work-log"] }); toast.success("Đã giao nhiệm vụ", `Đã giao cho ${result.assigned} học sinh. Học sinh mở cổng của mình sẽ thấy nhiệm vụ ngay.`); onDone?.(); },
    onError: (error) => toast.fromError(error, "Không giao được nhiệm vụ"),
  });
  const pickKind = (next: typeof kind) => {
    setKind(next);
    if (!title.trim()) {
      if (next === "video") { const video = targets.videos.find((item) => item.id === Number(videoId)) ?? targets.videos[0]; if (video) { setVideoId(String(video.id)); setTitle(`Xem video: ${video.title}`); } }
      if (next === "exam") { const exam = targets.exams.find((item) => item.id === Number(examId)) ?? targets.exams[0]; if (exam) { setExamId(String(exam.id)); setTitle(`Làm đề: ${exam.title}`); } }
      if (next === "lesson_quiz") { const lesson = targets.lessonQuizzes.find((item) => item.lessonId === Number(lessonId)) ?? targets.lessonQuizzes[0]; if (lesson) { setLessonId(String(lesson.lessonId)); setTitle(`Luyện bài: ${lesson.lessonTitle}`); } }
    }
  };
  return <form className="data-panel assign-form" onSubmit={(event) => { event.preventDefault(); assign.mutate(); }}>
    <div className="panel-head"><div><h3>Giao nhiệm vụ mới</h3><span>Giao việc cụ thể — học sinh tự thấy trong cổng của mình.</span></div></div>
    <div className="form-grid">
      <Field label="Loại nhiệm vụ"><select value={kind} onChange={(e) => pickKind(e.target.value as typeof kind)} aria-label="Loại nhiệm vụ"><option value="video">Xem video trong kho</option><option value="exam">Làm bài trắc nghiệm (đề đã tạo)</option><option value="lesson_quiz">Luyện bài trắc nghiệm trong khóa học</option><option value="custom">Việc khác (tự mô tả)</option></select></Field>
      <Field label="Giao cho"><select value={scope} onChange={(e) => setScope(e.target.value as "one" | "all")} aria-label="Phạm vi giao nhiệm vụ">{student ? <option value="one">Chỉ {student.name}</option> : <option value="one">Chọn một em…</option>}<option value="all">Tất cả học sinh</option></select></Field>
      {scope === "one" && !student ? <Field required label="Chọn học sinh"><select value={targetStudentId} onChange={(e) => setTargetStudentId(e.target.value)} required aria-label="Chọn học sinh nhận nhiệm vụ"><option value="">Chọn em…</option>{students.map((item) => <option key={item.id} value={item.id}>{item.name}{item.className ? ` · ${item.className}` : ""}</option>)}</select></Field> : null}
      {kind === "video" ? <Field required label="Chọn video"><select value={videoId} onChange={(e) => { setVideoId(e.target.value); const video = targets.videos.find((item) => item.id === Number(e.target.value)); if (video) setTitle(`Xem video: ${video.title}`); }} required aria-label="Chọn video cho nhiệm vụ"><option value="">Chọn video…</option>{targets.videos.map((video) => <option key={video.id} value={video.id}>{video.title}</option>)}</select></Field> : null}
      {kind === "exam" ? <Field required label="Chọn đề"><select value={examId} onChange={(e) => { setExamId(e.target.value); const exam = targets.exams.find((item) => item.id === Number(e.target.value)); if (exam) setTitle(`Làm đề: ${exam.title}`); }} required aria-label="Chọn đề cho nhiệm vụ"><option value="">Chọn đề…</option>{targets.exams.map((exam) => <option key={exam.id} value={exam.id}>{exam.title}</option>)}</select></Field> : null}
      {kind === "lesson_quiz" ? <Field required label="Chọn bài luyện"><select value={lessonId} onChange={(e) => { setLessonId(e.target.value); const lesson = targets.lessonQuizzes.find((item) => item.lessonId === Number(e.target.value)); if (lesson) setTitle(`Luyện bài: ${lesson.lessonTitle}`); }} required aria-label="Chọn bài luyện cho nhiệm vụ"><option value="">Chọn bài…</option>{targets.lessonQuizzes.map((lesson) => <option key={lesson.lessonId} value={lesson.lessonId}>{lesson.courseTitle} — {lesson.lessonTitle}</option>)}</select></Field> : null}
      <Field label="Hạn hoàn thành (không bắt buộc)"><input type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} /></Field>
      <Field required label="Tên nhiệm vụ"><input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={3} maxLength={160} placeholder="Ví dụ: Xem video chữa câu vận dụng cao" /></Field>
      <Field label="Dặn dò thêm (không bắt buộc)"><input value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={1000} placeholder="Ví dụ: Xem kỹ phần phút 10–15 rồi làm lại câu tương tự" /></Field>
    </div>
    {kind === "video" && !targets.videos.length ? <p className="form-note">Kho video đang trống — hãy thêm video ở thẻ Ngân hàng đề → Kho video trước.</p> : null}
    {kind === "exam" && !targets.exams.length ? <p className="form-note">Chưa có đề nào được tạo — hãy tạo đề ở thẻ Ngân hàng đề → Ma trận trước.</p> : null}
    {kind === "lesson_quiz" && !targets.lessonQuizzes.length ? <p className="form-note">Chưa có bài học nào trong các khóa học — hãy thêm bài học trước.</p> : null}
    {assign.error ? <p className="error">{String(assign.error)}</p> : null}
    <button className="primary" disabled={assign.isPending || (scope === "one" && !targetStudentId)}>{assign.isPending ? "Đang giao…" : "Giao nhiệm vụ"}</button>
  </form>;
}

// Bảng giao nhiệm vụ mở phủ lên nội dung (mục 6): cùng form
// AssignTaskForm, đóng bằng nút ×, bấm ra ngoài hoặc phím Escape.
function AssignTaskSheet({ initial, student, students, targets, onClose }: { initial: AssignInitial; student?: InsightStudent | null; students: InsightStudent[]; targets: TaskTargets; onClose: () => void }) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);
  return <div className="assign-sheet-wrap" role="dialog" aria-modal="true" aria-label="Giao nhiệm vụ">
    <div className="assign-sheet-backdrop" aria-hidden="true" onClick={onClose} />
    <div className="assign-sheet">
      <div className="assign-sheet-close"><button type="button" className="icon-button" aria-label="Đóng bảng giao nhiệm vụ" onClick={onClose}>×</button></div>
      <AssignTaskForm student={student} students={students} targets={targets} initial={initial} onDone={onClose} />
    </div>
  </div>;
}

type StudentTab = "profile" | "tasks" | "add" | "find" | "heatmap";
const STUDENT_PAGE_SIZE = 20;
// Quy định hiển thị danh sách học sinh: tổng số học sinh của giáo viên
// trong phạm vi từ 24 em trở xuống thì hiện hết; nhiều hơn 24 em thì
// không đổ toàn bộ — phải tìm (gõ tên hoặc chọn Lớp / Khối) mới hiện kết
// quả, kèm tải thêm theo đợt.
const STUDENT_SHOW_ALL_LIMIT = 24;

function gradeOfClass(className: string): string {
  const match = className.match(/(?:^|\D)(10|11|12)(?:\D|$)/);
  if (match) return `Khối ${match[1]}`;
  return className.trim() ? "Khác" : "Chưa đặt lớp";
}

type PracticeBuildResult = ApiResponse<typeof api, "buildPracticeExamForStudent">;
type ClassPracticeResult = ApiResponse<typeof api, "analyzeClassWeakness">;

// Nút giao một đề luyện nháp cho đúng học sinh của đề đó (một chạm).
// Mục 6: khi có onAssign thì mở cùng form giao nhiệm vụ (điền sẵn đề +
// học sinh) thay vì giao thẳng — giáo viên vẫn sửa được hạn/phạm vi
// trước khi giao; không có onAssign thì giao thẳng như trước.
function AssignPracticeExamButton({ examId, title, studentId, studentName, lesson, wrong, total, wrongRate, disabled, initialAssigned, onAssign }: { examId: number; title: string; studentId: number; studentName: string; lesson: string; wrong: number; total: number; wrongRate: number | null; disabled?: boolean; initialAssigned?: boolean; onAssign?: (initial: AssignInitial) => void }) {
  const queryClient = useQueryClient();
  const [assigned, setAssigned] = useState(Boolean(initialAssigned));
  const assign = useMutation({
    mutationFn: () => api.assignLearningTask({
      title,
      instructions: `Đề luyện gợi ý cho ${studentName}: ${lesson}${total ? ` — sai ${wrong}/${total} (${Math.round((wrongRate ?? 0) * 100)}%)` : ""}. Làm xong em sẽ thấy kết quả ngay.`,
      kind: "exam", examId, studentIds: [studentId],
    }),
    onSuccess: async () => {
      setAssigned(true);
      await queryClient.invalidateQueries({ queryKey: ["practice-suggestions"] });
      await queryClient.invalidateQueries({ queryKey: ["student-insights"] });
      toast.success("Đã giao đề luyện", `“${title}” đã vào tab Nhiệm vụ của ${studentName}.`);
    },
    onError: (error) => toast.fromError(error, "Không giao được đề luyện"),
  });
  if (assigned) return <span className="task-state done">Đã giao</span>;
  if (onAssign) return <button type="button" className="primary" disabled={disabled} onClick={() => onAssign({ kind: "exam", examId, title, instructions: `Đề luyện gợi ý cho ${studentName}: ${lesson}${total ? ` — sai ${wrong}/${total} (${Math.round((wrongRate ?? 0) * 100)}%)` : ""}. Làm xong em sẽ thấy kết quả ngay.`, scope: "one", studentId })}>Giao cho em</button>;
  return <button type="button" className="primary" disabled={disabled || assign.isPending} onClick={() => assign.mutate()}>{assign.isPending ? "Đang giao…" : "Giao cho em"}</button>;
}

// Danh sách đề luyện nháp chờ duyệt + nút phân tích & tạo đề cho cả lớp.
function PracticeSuggestionsPanel({ onAssign }: { onAssign?: (initial: AssignInitial) => void }) {
  const queryClient = useQueryClient();
  const suggestions = useQuery({ queryKey: ["practice-suggestions"], queryFn: () => api.listPracticeSuggestions({}) });
  const [classResult, setClassResult] = useState<ClassPracticeResult | null>(null);
  const [dismissId, setDismissId] = useState<number | null>(null);
  const analyzeClass = useMutation({
    mutationFn: () => api.analyzeClassWeakness({}),
    onSuccess: async (result) => {
      setClassResult(result);
      await queryClient.invalidateQueries({ queryKey: ["practice-suggestions"] });
      toast.success(`Đã phân tích cả lớp — tạo ${result.built} đề luyện`, result.skipped ? `${result.skipped} em bỏ qua (không có bài yếu hoặc đang ở mức Xuất sắc).` : "Mọi em có bài yếu đều đã có đề luyện nháp.");
    },
    onError: (error) => toast.fromError(error, "Không phân tích được cả lớp"),
  });
  const dismiss = useMutation({
    mutationFn: (examId: number) => api.deleteGeneratedExam({ id: examId }),
    onSuccess: async () => {
      setDismissId(null);
      await queryClient.invalidateQueries({ queryKey: ["practice-suggestions"] });
      toast.success("Đã bỏ qua đề luyện", "Đề nháp đã được xóa khỏi danh sách gợi ý.");
    },
    onError: (error) => toast.fromError(error, "Không xóa được đề luyện"),
  });
  return <section className="data-panel">
    <div className="panel-head"><div><h3>Đề luyện gợi ý</h3><span>Tự tìm bài yếu rồi tạo đề nháp — bạn duyệt rồi giao.</span></div><button type="button" className="secondary" disabled={analyzeClass.isPending} onClick={() => analyzeClass.mutate()}>{analyzeClass.isPending ? "Đang phân tích cả lớp…" : "Phân tích & tạo đề luyện cho cả lớp"}</button></div>
    {classResult ? <div className="gate-note" role="status">Cả lớp: tạo {classResult.built} đề · bỏ qua {classResult.skipped} em.
      {classResult.results.filter((item) => item.skippedReason).length ? <ul className="practice-class-list">{classResult.results.filter((item) => item.builtExamId === null).map((item) => <li key={item.studentId}><b>{item.studentName}</b> ({item.band}) — {item.skippedReason}</li>)}</ul> : null}
    </div> : null}
    {suggestions.isPending ? <div className="loading">Đang tải đề luyện gợi ý…</div>
      : suggestions.error || !suggestions.data ? <p className="error">Không thể tải đề luyện gợi ý: {String(suggestions.error)}</p>
      : suggestions.data.suggestions.length ? <div className="task-list">{suggestions.data.suggestions.map((item) => <article key={item.examId} className="task">
        <div className="task-main"><b>{typeof item.title === "string" && (item.title.includes("$") || item.title.includes("\\")) ? <MathText>{item.title}</MathText> : item.title}</b>
          <small>{item.studentName} · {item.className || "Chưa đặt lớp"}{item.band ? ` · Mức ${item.band}` : ""}</small>
          <small>Yếu: {item.lesson}{item.total ? ` — sai ${item.wrong}/${item.total} (${Math.round((item.wrongRate ?? 0) * 100)}%)` : ""}{item.weakestLevel !== null ? ` · yếu nhất mức ${item.weakestLevel}` : ""}</small>
          <small>Đề nháp {item.questionCount} câu · mức {item.levels.length ? item.levels.join(", ") : "—"} · mã {item.versionCode}</small>
        </div>
        <div className="task-actions">
          {item.assigned ? <span className="task-state done">Đã giao</span> : <AssignPracticeExamButton examId={item.examId} title={item.title} studentId={item.studentId} studentName={item.studentName} lesson={item.lesson} wrong={item.wrong} total={item.total} wrongRate={item.wrongRate} onAssign={onAssign} />}
          {item.assigned ? null : dismissId === item.examId ? <><button type="button" className="danger" disabled={dismiss.isPending} onClick={() => dismiss.mutate(item.examId)}>Xóa đề nháp</button><button type="button" className="text-button" onClick={() => setDismissId(null)}>Hủy</button></> : <button type="button" className="text-button muted" onClick={() => setDismissId(item.examId)}>Bỏ qua</button>}
        </div>
      </article>)}</div>
      : <div className="chart-empty"><b>Chưa có đề luyện gợi ý nào.</b><span>Bấm “Phân tích &amp; tạo đề luyện cho cả lớp” ở trên, hoặc mở hồ sơ một em rồi bấm “Phân tích &amp; tạo đề luyện” — hệ thống đếm bài làm của em rồi tạo đề nháp 10 câu từ các bài yếu.</span></div>}
  </section>;
}

// Phân tích chỗ yếu + tạo đề luyện cho một học sinh (trong hồ sơ của em).
function StudentPracticePanel({ student }: { student: InsightStudent }) {
  const queryClient = useQueryClient();
  const [analysis, setAnalysis] = useState<ApiResponse<typeof api, "analyzeStudentWeakness"> | null>(null);
  const [result, setResult] = useState<PracticeBuildResult | null>(null);
  const analyze = useMutation({
    mutationFn: () => api.analyzeStudentWeakness({ studentId: student.id }),
    onSuccess: (data) => { setAnalysis(data); },
    onError: (error) => toast.fromError(error, "Không phân tích được"),
  });
  const build = useMutation({
    mutationFn: () => api.buildPracticeExamForStudent({ studentId: student.id }),
    onSuccess: async (data) => {
      setResult(data);
      await queryClient.invalidateQueries({ queryKey: ["practice-suggestions"] });
      if (data.ok) toast.success("Đã tạo đề luyện nháp", data.message);
    },
    onError: (error) => toast.fromError(error, "Không tạo được đề luyện"),
  });
  return <div>
    <div className="row-actions" style={{ marginBottom: 12 }}>
      <button type="button" className="primary" disabled={build.isPending} onClick={() => build.mutate()}>{build.isPending ? "Đang phân tích & tạo đề…" : "Phân tích & tạo đề luyện"}</button>
      <button type="button" className="secondary" disabled={analyze.isPending} onClick={() => analyze.mutate()}>{analyze.isPending ? "Đang phân tích…" : "Chỉ xem phân tích"}</button>
    </div>
    {build.error ? <p className="error">{formatActionError(build.error)}</p> : null}
    {result ? <div className="gate-note" role="status"><b>{result.message}</b>
      {result.lessons.length ? <ul className="practice-class-list">{result.lessons.map((item) => <li key={item.lesson}>{item.lesson} — sai {item.wrong}/{item.total} ({Math.round(item.wrongRate * 100)}%){item.weakestLevel !== null ? ` · yếu nhất mức ${item.weakestLevel}` : ""} · lấy {item.picked}/{item.planned} câu · mức {item.levelsUsed.length ? item.levelsUsed.join(", ") : "—"}{item.missing > 0 ? ` · THIẾU ${item.missing} câu (ngân hàng chưa đủ)` : ""}{item.filledFromOtherLevels ? " · đã bù bằng mức gần nhất" : ""}</li>)}</ul> : null}
      {result.ok && result.examId !== null ? <div style={{ marginTop: 8 }}><AssignPracticeExamButton examId={result.examId} title={result.title} studentId={student.id} studentName={student.name} lesson={result.lessons[0]?.lesson ?? ""} wrong={0} total={0} wrongRate={null} initialAssigned={result.assigned} /></div> : null}
    </div> : null}
    {analysis ? <div>
      <div className="metric-row metrics-4"><article><span>Mức hiện tại</span><strong>{analysis.band}</strong></article><article><span>Điểm trung bình</span><strong>{analysis.bandScore !== null ? `${analysis.bandScore.toFixed(2)}/10` : "—"}</strong></article><article><span>Câu đã làm</span><strong>{analysis.totalAnswered}</strong></article><article><span>Câu sai</span><strong>{analysis.totalWrong}</strong></article></div>
      {analysis.weakLessons.length ? <div className="task-list">{analysis.weakLessons.map((item) => <article key={item.lesson} className="task"><div className="task-main"><b>{item.lesson}</b><small>Sai {item.wrong}/{item.total} ({Math.round(item.wrongRate * 100)}%){item.weakestLevel !== null ? ` · yếu nhất mức ${item.weakestLevel}` : ""}{item.lastAt ? ` · lần làm gần nhất ${new Date(item.lastAt).toLocaleDateString("vi-VN")}` : ""}</small><small>{item.levels.map((level) => `Mức ${level.level}: sai ${level.wrong}/${level.total}`).join(" · ") || "Chưa có dữ liệu theo mức (bài luyện không ghi mức)."}</small></div></article>)}</div>
        : <div className="chart-empty"><b>Chưa tìm thấy bài yếu.</b><span>Em chưa có bài nào sai từ 50% trở lên trên tối thiểu 3 câu — hoặc em chưa làm đủ bài để kết luận.</span></div>}
    </div> : null}
  </div>;
}

function InsightsView({ tab, onTabChange, focusStudentId, focusSignal, isTeacher = false }: { tab: StudentTab; onTabChange: (tab: StudentTab) => void; focusStudentId?: number | null; focusSignal?: number; isTeacher?: boolean }) {
  const queryClient = useQueryClient();
  const insights = useQuery({ queryKey: ["student-insights"], queryFn: () => api.listStudentInsights({}) });
  // Mục "Tìm nhiều": học sinh giáo viên hay mở nhất trong phạm vi (lưu
  // bền ở máy chủ), hiện sẵn bên dưới phần tìm kiếm để khỏi tìm lại.
  // Chỉ chủ sở hữu dùng — giáo viên ngoài không có mục này.
  const frequent = useQuery({ queryKey: ["frequent-students"], queryFn: () => api.listFrequentStudents({}), enabled: !isTeacher });
  const recordOpen = useMutation({
    mutationFn: (studentId: number) => api.recordStudentOpen({ studentId }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["frequent-students"] }); },
  });
  const [selectedId, setSelectedId] = useState<number | null>(null);
  // Tìm kiếm toàn app ở khung phải bấm vào một học sinh: khung cha truyền
  // mã học sinh + tín hiệu để mở đúng hồ sơ của em đó ở khung giữa.
  useEffect(() => {
    if (focusSignal && focusStudentId) {
      setSelectedId(focusStudentId);
      if (isTeacher) return;
      void api.recordStudentOpen({ studentId: focusStudentId })
        .then(() => queryClient.invalidateQueries({ queryKey: ["frequent-students"] }))
        .catch(() => undefined);
    }
  }, [focusStudentId, focusSignal, queryClient, isTeacher]);
  const [search, setSearch] = useState("");
  // Từ khóa đã áp dụng tìm kiếm: gõ là lọc tự động, Enter hoặc nút kính
  // lúp bấm được ở cuối ô cũng áp dụng ngay cùng một từ khóa này.
  const [appliedSearch, setAppliedSearch] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [gradeFilter, setGradeFilter] = useState("");
  const [visibleCount, setVisibleCount] = useState(STUDENT_PAGE_SIZE);
  const [studentName, setStudentName] = useState("");
  // Lớp của học sinh mới: chọn từ sổ xuống các lớp đã đăng ký của phạm vi
  // (lớp của các khóa học, máy chủ tính) + các lớp cơ bản; chọn "Khác (tự
  // nhập)" thì tự điền tên lớp cụ thể (ví dụ 11A1) — chỉ dùng cho em này,
  // không tạo lớp đăng ký hay khóa học mới.
  const [classChoice, setClassChoice] = useState("");
  const [customClass, setCustomClass] = useState("");
  const className = classChoice === OTHER_CLASS_VALUE ? customClass.trim() : classChoice;
  const [studentEmail, setStudentEmail] = useState("");
  const [accessCode, setAccessCode] = useState("");
  // Khối + điểm Toán gần nhất của học sinh mới (không bắt buộc): thầy nhập
  // luôn lúc tạo để học sinh khỏi điền lại lúc đăng nhập đầu tiên.
  const [manualGrade, setManualGrade] = useState("");
  const [manualScore, setManualScore] = useState("");
  const [manualErrors, setManualErrors] = useState<{ name?: string; className?: string; email?: string; score?: string }>({});
  const [testName, setTestName] = useState("");
  const [score, setScore] = useState("");
  const [maxScore, setMaxScore] = useState("10");
  const [weakTopic, setWeakTopic] = useState("");
  const [takenOn, setTakenOn] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Mục 6: bảng giao nhiệm vụ (cùng form AssignTaskForm) mở từ nút ở
  // đầu tab hoặc từ Đề luyện gợi ý — giá trị điền sẵn trong initial.
  const [assignSheet, setAssignSheet] = useState<AssignInitial | null>(null);
  const allStudents = insights.data?.students ?? [];
  const classOptions = useMemo(() => Array.from(new Set(allStudents.map((student) => student.className).filter(Boolean))).sort((a, b) => a.localeCompare(b, "vi")), [allStudents]);
  // Sổ chọn lớp cho các form nhập học sinh: lớp đã đăng ký của phạm vi
  // (máy chủ tính từ các khóa học) gộp với các lớp cơ bản.
  const manualClassOptions = useMemo(() => mergeClassOptions(insights.data?.registeredClasses ?? []), [insights.data]);
  const gradeOptions = useMemo(() => Array.from(new Set(allStudents.map((student) => gradeOfClass(student.className)))).sort((a, b) => a.localeCompare(b, "vi")), [allStudents]);
  const filtered = useMemo(() => {
    const needle = appliedSearch.trim().toLocaleLowerCase("vi");
    return allStudents.filter((student) => (!needle || student.name.toLocaleLowerCase("vi").includes(needle)) && (!classFilter || student.className === classFilter) && (!gradeFilter || gradeOfClass(student.className) === gradeFilter));
  }, [allStudents, appliedSearch, classFilter, gradeFilter]);
  // Quy định 24 em: từ 24 em trở xuống hiện hết danh sách (sau lọc);
  // nhiều hơn 24 em thì chưa tìm (chưa gõ tên, chưa chọn Lớp / Khối) là
  // chưa hiện em nào, đã tìm thì hiện kết quả khớp theo đợt tải thêm.
  const mustSearch = allStudents.length > STUDENT_SHOW_ALL_LIMIT;
  const hasQuery = Boolean(appliedSearch.trim() || classFilter || gradeFilter);
  const visibleStudents = mustSearch ? filtered.slice(0, visibleCount) : filtered;
  const displayStudents = mustSearch && !hasQuery ? [] : visibleStudents;
  const active = allStudents.find((student) => student.id === selectedId) ?? (tab === "profile" ? (allStudents[0] ?? null) : null);
  const frequentStudents = frequent.data?.students ?? [];
  const showFrequentSection = !hasQuery && frequentStudents.length > 0 && (mustSearch || allStudents.length > frequentStudents.length);
  const frequentIdSet = new Set(showFrequentSection ? frequentStudents.map((item) => item.id) : []);
  const deduplicatedDisplayStudents = showFrequentSection
    ? displayStudents.filter((student) => !frequentIdSet.has(student.id))
    : displayStudents;
  const pendingTaskCount = allStudents.reduce((sum, student) => sum + student.tasks.filter((task) => task.status === "pending").length, 0);
  const validateManualStudent = (): boolean => {
    const next: { name?: string; className?: string; email?: string; score?: string } = {};
    if (studentName.trim().length < 2) next.name = "Họ và tên là bắt buộc — hãy nhập họ và tên học sinh (ít nhất 2 ký tự).";
    if (!className.trim()) next.className = "Lớp là bắt buộc — hãy chọn lớp đã đăng ký trong sổ xuống, hoặc chọn “Khác (tự nhập)” rồi điền tên lớp cụ thể (ví dụ: 11A1).";
    if (!studentEmail.trim()) next.email = "Email đăng nhập là bắt buộc — hãy nhập email của học sinh.";
    else if (!TEACHER_EMAIL_RE.test(studentEmail.trim())) next.email = "Email chưa đúng định dạng (ví dụ đúng: em@example.com).";
    const scoreRaw = manualScore.trim().replace(",", ".");
    if (scoreRaw) {
      const n = Number(scoreRaw);
      if (Number.isNaN(n) || n < 0 || n > 10) next.score = "Điểm Toán phải là số từ 0 đến 10 (ví dụ: 7,5).";
    }
    setManualErrors(next);
    return Object.keys(next).length === 0;
  };
  const createStudent = useMutation({
    mutationFn: () => {
      const scoreRaw = manualScore.trim().replace(",", ".");
      const scoreNum = scoreRaw ? Number(scoreRaw) : null;
      return api.createStudent({ name: studentName.trim(), className: className.trim(), email: studentEmail.trim(), accessCode: accessCode.trim() || undefined, grade: (manualGrade || undefined) as "10" | "11" | "12" | undefined, latestMathScore: scoreNum });
    },
    onSuccess: async (result) => {
      const addedName = studentName.trim();
      const addedClass = className.trim();
      const newId = result.id;
      setStudentName(""); setClassChoice(""); setCustomClass(""); setStudentEmail(""); setAccessCode(""); setManualGrade(""); setManualScore(""); setManualErrors({});
      setSelectedId(newId);
      await queryClient.invalidateQueries({ queryKey: ["student-insights"] });
      await queryClient.invalidateQueries({ queryKey: ["teacher-work-log"] });
      toast.success(
        addedName ? `Đã thêm học sinh ${addedName} · ${addedClass}` : "Đã thêm học sinh",
        "Hồ sơ đã được tạo xong.",
        {
          actionLabel: "Nhấn để xem hồ sơ",
          onClick: () => { setSelectedId(newId); setConfirmDelete(false); onTabChange("profile"); recordOpen.mutate(newId); },
        },
      );
    },
    onError: (error) => toast.fromError(error, "Không thêm được học sinh"),
  });
  const addScore = useMutation({
    mutationFn: () => api.recordExamScore({ studentId: active?.id ?? 0, testName, score: Number(score), maxScore: Number(maxScore), weakTopic, takenOn }),
    onSuccess: async () => { const savedName = testName; setTestName(""); setScore(""); setWeakTopic(""); setTakenOn(""); await queryClient.invalidateQueries({ queryKey: ["student-insights"] }); await queryClient.invalidateQueries({ queryKey: ["teacher-work-log"] }); toast.success("Đã lưu điểm kiểm tra", savedName ? `Điểm bài “${savedName}” đã vào lịch sử và đường tiến bộ của học sinh.` : "Điểm đã vào lịch sử và đường tiến bộ của học sinh."); },
    onError: (error) => toast.fromError(error, "Không lưu được điểm"),
  });
  const remove = useMutation({ mutationFn: (id: number) => api.deleteStudent({ id }), onSuccess: async () => { setConfirmDelete(false); setSelectedId(null); await queryClient.invalidateQueries({ queryKey: ["student-insights"] }); toast.success("Đã xóa hồ sơ học sinh", "Hồ sơ cùng điểm số và hoạt động của học sinh đã được gỡ."); }, onError: (error) => toast.fromError(error, "Không xóa được hồ sơ học sinh") });
  if (insights.isPending) return <div className="loading">Đang tổng hợp tiến bộ…</div>;
  if (insights.error || !insights.data) return <p className="error">Không thể tải dữ liệu học tập: {String(insights.error)}</p>;
  const duplicateEmailOwner = studentEmail.trim() ? allStudents.find((student) => (student.email ?? "").toLocaleLowerCase("vi") === studentEmail.trim().toLocaleLowerCase("vi")) : undefined;
  const pickStudent = (id: number) => { setSelectedId(id); setConfirmDelete(false); onTabChange("profile"); recordOpen.mutate(id); };
  const careOf = (id: number) => allStudents.find((student) => student.id === id)?.careNeeded ?? false;
  // ---- Tổng hợp nhiệm vụ đã giao (chỉ từ dữ liệu thật của phạm vi) ----
  type TaskAgg = { taskId: number; title: string; kind: string; dueOn: string | null; total: number; done: number; pending: number; classes: Map<string, { total: number; done: number }>; pendingNames: string[] };
  const taskAggs: TaskAgg[] = (() => {
    const map = new Map<number, TaskAgg>();
    for (const student of allStudents) {
      for (const task of student.tasks) {
        let agg = map.get(task.taskId);
        if (!agg) { agg = { taskId: task.taskId, title: task.title, kind: task.kind, dueOn: task.dueOn, total: 0, done: 0, pending: 0, classes: new Map(), pendingNames: [] }; map.set(task.taskId, agg); }
        agg.total += 1;
        const cls = student.className || "Chưa đặt lớp";
        const clsAgg = agg.classes.get(cls) ?? { total: 0, done: 0 };
        clsAgg.total += 1;
        if (task.status === "completed") { agg.done += 1; clsAgg.done += 1; } else { agg.pending += 1; agg.pendingNames.push(`${student.name} (${cls})`); }
        agg.classes.set(cls, clsAgg);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.title.localeCompare(b.title, "vi"));
  })();
  const totalAssignments = taskAggs.reduce((sum, agg) => sum + agg.total, 0);
  const totalDone = taskAggs.reduce((sum, agg) => sum + agg.done, 0);
  const overallRate = totalAssignments ? Math.round((totalDone / totalAssignments) * 100) : 0;
  const slowestTask = taskAggs.length ? [...taskAggs].sort((a, b) => (a.total ? a.done / a.total : 1) - (b.total ? b.done / b.total : 1))[0] : undefined;
  const classTaskStats = (() => {
    const map = new Map<string, { total: number; done: number }>();
    for (const student of allStudents) {
      const cls = student.className || "Chưa đặt lớp";
      const entry = map.get(cls) ?? { total: 0, done: 0 };
      entry.total += student.tasks.length;
      entry.done += student.tasks.filter((task) => task.status === "completed").length;
      map.set(cls, entry);
    }
    return Array.from(map.entries()).map(([cls, value]) => ({ cls, ...value, rate: value.total ? Math.round((value.done / value.total) * 100) : 0 })).sort((a, b) => b.rate - a.rate);
  })();
  const bestClass = classTaskStats.length ? classTaskStats[0] : undefined;
  const worstClass = classTaskStats.length ? classTaskStats[classTaskStats.length - 1] : undefined;
  const todayStr = new Date().toISOString().slice(0, 10);
  return <section className="insights">
    <header className="studio-heading"><div><span>Quản lý học sinh &amp; tiến độ</span><h1>Quản lý Học sinh</h1><p>Theo dõi nhiệm vụ đã giao, hồ sơ năng lực, kết quả làm đề và bản đồ độ vững từng bài học của học sinh.</p></div>{allStudents.length > 0 ? <button type="button" className="primary" onClick={() => setAssignSheet({ scope: "all", kind: "custom", title: "" })}>+ Giao nhiệm vụ</button> : null}</header>
    <div className="student-tabs" role="tablist" aria-label="Các lựa chọn trong thẻ Học sinh">
      <button type="button" role="tab" aria-selected={tab === "tasks"} className={`student-tab${tab === "tasks" ? " active" : ""}`} onClick={() => onTabChange("tasks")}>Nhiệm vụ đã giao{pendingTaskCount ? <span className="student-tab-badge">{pendingTaskCount} chưa xong</span> : null}</button>
      <button type="button" role="tab" aria-selected={tab === "find"} className={`student-tab${tab === "find" ? " active" : ""}`} onClick={() => onTabChange("find")}>Tìm &amp; chọn học sinh</button>
      <button type="button" role="tab" aria-selected={tab === "profile"} className={`student-tab${tab === "profile" ? " active" : ""}`} onClick={() => { if (!selectedId && allStudents[0]) setSelectedId(allStudents[0].id); onTabChange("profile"); }}>{active ? `Hồ sơ: ${active.name}` : "Hồ sơ học sinh"}</button>
      <button type="button" role="tab" aria-selected={tab === "heatmap"} className={`student-tab${tab === "heatmap" ? " active" : ""}`} onClick={() => onTabChange("heatmap")}>Heat map</button>
    </div>

    {tab === "add" ? <div className="student-add-center">
      <form className="data-panel add-student-panel" noValidate onSubmit={(event) => { event.preventDefault(); if (validateManualStudent()) createStudent.mutate(); }} aria-label="Form thêm học sinh từng em">
        <div className="panel-head"><div><h3>Cách 1 · Nhập tay từng em</h3><span>Điền họ tên, lớp và email rồi bấm Thêm học sinh. Trường có dấu <RequiredMark /> là bắt buộc.</span></div></div>
        <div className="form-grid">
          <Field label={<>Họ và tên <RequiredMark /></>} error={manualErrors.name} errorId="manual-err-name"><input value={studentName} onChange={(e) => { setStudentName(e.target.value); setManualErrors((current) => ({ ...current, name: undefined })); }} aria-required="true" aria-invalid={Boolean(manualErrors.name)} aria-describedby={manualErrors.name ? "manual-err-name" : undefined} aria-label="Họ và tên học sinh mới" /></Field>
          <Field label={<>Lớp <RequiredMark /></>} hint="Chọn lớp đã đăng ký khi tạo khóa học; lớp cụ thể kiểu 11A1 thì chọn “Khác (tự nhập)”." error={manualErrors.className} errorId="manual-err-class">
            <ClassSelect value={classChoice} options={manualClassOptions} includeOther onChange={(value) => { setClassChoice(value); setManualErrors((current) => ({ ...current, className: undefined })); }} ariaLabel="Sổ chọn lớp của học sinh mới" />
            {classChoice === OTHER_CLASS_VALUE ? <input value={customClass} onChange={(e) => { setCustomClass(e.target.value); setManualErrors((current) => ({ ...current, className: undefined })); }} placeholder="Ví dụ: 11A1" aria-required="true" aria-invalid={Boolean(manualErrors.className)} aria-describedby={manualErrors.className ? "manual-err-class" : undefined} aria-label="Tên lớp tự nhập của học sinh mới" autoFocus /> : null}
          </Field>
          <Field label={<>Email đăng nhập <RequiredMark /></>} hint="Học sinh nhập email này để nhận mã đăng nhập qua email" error={manualErrors.email} errorId="manual-err-email"><input type="email" value={studentEmail} onChange={(e) => { setStudentEmail(e.target.value); setManualErrors((current) => ({ ...current, email: undefined })); }} placeholder="em@example.com" aria-required="true" aria-invalid={Boolean(manualErrors.email)} aria-describedby={manualErrors.email ? "manual-err-email" : undefined} aria-label="Email đăng nhập của học sinh mới" /></Field>
          <Field label="Khối lớp" hint="Không bắt buộc — để trống thì học sinh tự chọn lúc đăng nhập đầu tiên"><select value={manualGrade} onChange={(e) => setManualGrade(e.target.value)} aria-label="Khối lớp của học sinh mới"><option value="">— Chưa nhập —</option><option value="10">Lớp 10</option><option value="11">Lớp 11</option><option value="12">Lớp 12</option></select></Field>
          <Field label="Điểm Toán gần nhất (thang 10)" hint="Không bắt buộc — để trống thì học sinh tự điền lúc đăng nhập đầu tiên" error={manualErrors.score} errorId="manual-err-score"><input type="number" min={0} max={10} step={0.5} value={manualScore} onChange={(e) => { setManualScore(e.target.value); setManualErrors((current) => ({ ...current, score: undefined })); }} placeholder="Ví dụ: 7,5" inputMode="decimal" aria-invalid={Boolean(manualErrors.score)} aria-describedby={manualErrors.score ? "manual-err-score" : undefined} aria-label="Điểm Toán gần nhất của học sinh mới" /></Field>
          <Field label="Mã truy cập (dự phòng)" hint="Không bắt buộc — để trống thì hệ thống tự tạo mã (mã tự đặt từ 8–20 ký tự, chỉ chữ/số/dấu gạch ngang)"><input value={accessCode} onChange={(e) => setAccessCode(e.target.value)} minLength={8} maxLength={20} pattern="[A-Za-z0-9-]+" autoComplete="off" aria-label="Mã truy cập dự phòng của học sinh mới" /></Field>
        </div>
        {duplicateEmailOwner ? <p className="error">Email này đã thuộc về học sinh &quot;{duplicateEmailOwner.name}&quot; — mỗi email chỉ dùng cho một học sinh, hãy kiểm tra lại.</p> : null}
        {createStudent.error ? <p className="error">{formatActionError(createStudent.error)}</p> : null}
        <button className="primary" disabled={createStudent.isPending || Boolean(duplicateEmailOwner)}>{createStudent.isPending ? "Đang thêm…" : "Thêm học sinh"}</button>
      </form>
      <div className="student-add-methods-note"><b>Cách 2 · Import file Excel</b><span> — dùng khung nhập danh sách ngay bên dưới: tải file .xlsx hoặc .csv, hệ thống kiểm tra và báo trùng email trước khi nhập.</span></div>
      <StudentImportExport students={allStudents} />
    </div> : null}

    {tab === "tasks" ? <div className="student-tasks-overview">
      <PracticeSuggestionsPanel onAssign={(initial) => setAssignSheet(initial)} />
      <section className="data-panel">
        <div className="panel-head"><div><h3>Phân tích tổng quát nhiệm vụ</h3><span>Tính từ {totalAssignments} lượt giao việc trong phạm vi này</span></div></div>
        {taskAggs.length ? <>
          <div className="metric-row metrics-4"><article><span>Tổng lượt giao</span><strong>{totalAssignments}</strong></article><article><span>Đã xong</span><strong>{totalDone}</strong></article><article><span>Chưa xong</span><strong>{totalAssignments - totalDone}</strong></article><article><span>Tỉ lệ hoàn thành</span><strong>{overallRate}% ({totalDone}/{totalAssignments})</strong></article></div>
          <div className="progress-bar" role="img" aria-label={`Tỉ lệ hoàn thành nhiệm vụ chung ${overallRate}%`}><i style={{ width: `${overallRate}%` }} /></div>
          <p className="gate-note">{slowestTask ? <>Nhiệm vụ chậm nhất: <b>{typeof slowestTask.title === "string" && (slowestTask.title.includes("$") || slowestTask.title.includes("\\")) ? <MathText>{slowestTask.title}</MathText> : slowestTask.title}</b> — mới xong {slowestTask.done}/{slowestTask.total} ({slowestTask.total ? Math.round((slowestTask.done / slowestTask.total) * 100) : 0}%). </> : null}{bestClass && worstClass && bestClass.cls !== worstClass.cls ? <>Lớp hoàn thành cao nhất: <b>{bestClass.cls}</b> ({bestClass.done}/{bestClass.total} · {bestClass.rate}%). Lớp thấp nhất: <b>{worstClass.cls}</b> ({worstClass.done}/{worstClass.total} · {worstClass.rate}%).</> : bestClass ? <>Lớp <b>{bestClass.cls}</b>: hoàn thành {bestClass.done}/{bestClass.total} ({bestClass.rate}%).</> : null}</p>
          {classTaskStats.length ? <div className="task-class-stats">{classTaskStats.map((item) => <div key={item.cls} className="task-class-row"><b>{item.cls}</b><span>{item.done}/{item.total} lượt xong · {item.rate}%</span><div className="progress-bar" role="img" aria-label={`${item.cls} hoàn thành ${item.rate}%`}><i style={{ width: `${item.rate}%` }} /></div></div>)}</div> : null}
        </> : <div className="chart-empty"><b>Chưa giao nhiệm vụ nào.</b><span>Chọn học sinh ở tab “Tìm &amp; chọn học sinh” để mở hồ sơ giao bài, hoặc bấm “+ Giao nhiệm vụ” ở góc trên.</span></div>}
      </section>
      {taskAggs.map((agg) => { const rate = agg.total ? Math.round((agg.done / agg.total) * 100) : 0; const overdue = agg.dueOn !== null && agg.dueOn < todayStr && agg.pending > 0; return <section className="data-panel" key={agg.taskId}>
        <div className="panel-head"><div><h3>{typeof agg.title === "string" && (agg.title.includes("$") || agg.title.includes("\\")) ? <MathText>{agg.title}</MathText> : agg.title}</h3><span>{taskKindLabels[agg.kind] ?? agg.kind} · Giao cho: {Array.from(agg.classes.keys()).join(", ")}{agg.dueOn ? ` · Hạn: ${new Date(`${agg.dueOn}T00:00:00`).toLocaleDateString("vi-VN")}` : " · Không đặt hạn"}{overdue ? " · ĐÃ QUÁ HẠN" : ""}</span></div><b>{agg.done}/{agg.total} xong</b></div>
        <div className="progress-bar" role="img" aria-label={`Nhiệm vụ ${agg.title} hoàn thành ${rate}%`}><i style={{ width: `${rate}%` }} /></div>
        <p className="gate-note">Đã xong: <b>{agg.done}</b> em · Chưa xong: <b>{agg.pending}</b> em · Tỉ lệ hoàn thành: <b>{rate}% ({agg.done}/{agg.total} em)</b>{agg.classes.size > 1 ? <> · Theo lớp: {Array.from(agg.classes.entries()).map(([cls, value]) => `${cls}: ${value.done}/${value.total}`).join(" · ")}</> : null}</p>
        {agg.pendingNames.length ? <p className="gate-note">Chưa xong: {agg.pendingNames.join(", ")}</p> : <p className="gate-note">Tất cả học sinh được giao đã hoàn thành nhiệm vụ này.</p>}
      </section>; })}
    </div> : null}

    {tab === "heatmap" ? <HeatMap onSelectStudent={(studentId) => { setSelectedId(studentId); onTabChange("profile"); }} /> : null}

    {tab === "find" ? <div className="student-browser">
      <div className="app-search student-search-shell">
        <form className="app-search-box student-search-box" role="search" aria-label="Tìm học sinh" onSubmit={(event) => { event.preventDefault(); setAppliedSearch(search); setVisibleCount(STUDENT_PAGE_SIZE); }}>
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.8-3.8" /></svg>
          <span className="sr-only">Tìm học sinh theo tên</span>
          <input type="search" value={search} onChange={(e) => { setSearch(e.target.value); setAppliedSearch(e.target.value); setVisibleCount(STUDENT_PAGE_SIZE); }} placeholder="Tìm học sinh theo tên…" aria-label="Tìm học sinh theo tên" />
          {search ? <button type="button" className="app-search-clear" aria-label="Xóa từ khóa tìm học sinh" onClick={() => { setSearch(""); setAppliedSearch(""); setVisibleCount(STUDENT_PAGE_SIZE); }}>×</button> : null}
          <button type="submit" className="student-search-go" aria-label="Tìm học sinh (nút kính lúp)">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.8-3.8" /></svg>
            <span>Tìm</span>
          </button>
        </form>
        <div className="student-filter-selects">
          <FilterSelect caption="Khối" ariaLabel="Sổ chọn khối" value={gradeFilter} onChange={(value) => { setGradeFilter(value); setVisibleCount(STUDENT_PAGE_SIZE); }} options={[{ value: "", label: "Tất cả khối" }, ...Array.from(new Set(["Khối 10", "Khối 11", "Khối 12", "Khác", ...gradeOptions])).map((grade) => ({ value: grade, label: grade }))]} />
          <FilterSelect caption="Lớp" ariaLabel="Sổ chọn lớp" value={classFilter} onChange={(value) => { setClassFilter(value); setVisibleCount(STUDENT_PAGE_SIZE); }} options={[{ value: "", label: "Tất cả lớp" }, ...classOptions.map((name) => ({ value: name, label: name }))]} />
          {gradeFilter || classFilter ? <button type="button" className="secondary student-filter-reset" onClick={() => { setGradeFilter(""); setClassFilter(""); setVisibleCount(STUDENT_PAGE_SIZE); }}>Bỏ lọc khối/lớp</button> : null}
        </div>
        <span className="student-count-note" role="status">{allStudents.length === 0 ? "Phạm vi này chưa có học sinh nào." : mustSearch && !hasQuery ? `Tổng ${allStudents.length} em — nhiều hơn ${STUDENT_SHOW_ALL_LIMIT} em nên cần tìm mới hiện danh sách.` : filtered.length === 0 ? `Không có em nào khớp — tổng số học sinh trong phạm vi: ${allStudents.length} em.` : mustSearch ? `Tìm thấy ${filtered.length} em khớp (tổng ${allStudents.length} em) — đang hiện ${displayStudents.length} em.` : `Hiện hết ${filtered.length}/${allStudents.length} em — tổng số không quá ${STUDENT_SHOW_ALL_LIMIT} em nên hiện toàn bộ danh sách.`}</span>
      </div>
      {showFrequentSection ? <div className="frequent-students">
        <div className="frequent-head"><h3>Tìm nhiều</h3><span>Những em bạn hay mở hồ sơ nhất — bấm vào là mở thẳng, khỏi tìm lại.</span></div>
        <div className="student-compact-list" role="list" aria-label="Học sinh tìm nhiều — bấm vào một em để mở hồ sơ">
          {frequentStudents.map((item) => <button type="button" key={item.id} className={`student-compact-row${active?.id === item.id ? " active" : ""}`} aria-current={active?.id === item.id ? "true" : undefined} aria-label={`Mở hồ sơ của ${item.name} (đã mở ${item.openCount} lần)`} onClick={() => pickStudent(item.id)}>
            <span className="student-compact-avatar" aria-hidden="true">{item.name.trim().charAt(0).toLocaleUpperCase("vi") || "H"}</span>
            <span className="student-compact-main"><b>{item.name}</b>{careOf(item.id) ? <CareTag /> : null}<small>{item.className || "Chưa đặt lớp"} · {gradeOfClass(item.className)}</small></span>
            <span className="student-compact-stats"><small>Đã mở {item.openCount} lần</small><small>Gần nhất {new Date(item.lastOpenedAt).toLocaleDateString("vi-VN")}</small><small className="student-compact-open">Xem hồ sơ →</small></span>
          </button>)}
        </div>
      </div> : null}
      {deduplicatedDisplayStudents.length ? <div className="student-compact-list tall" role="list" aria-label="Danh sách học sinh — bấm vào một em để xem hồ sơ">
        {deduplicatedDisplayStudents.map((student) => <button type="button" key={student.id} className={`student-compact-row${active?.id === student.id ? " active" : ""}`} aria-current={active?.id === student.id ? "true" : undefined} aria-label={`Mở hồ sơ của ${student.name}`} onClick={() => pickStudent(student.id)}>
          <span className="student-compact-avatar" aria-hidden="true">{student.name.trim().charAt(0).toLocaleUpperCase("vi") || "H"}</span>
          <span className="student-compact-main"><b>{student.name}</b>{student.careNeeded ? <CareTag /> : null}<small>{student.className || "Chưa đặt lớp"} · {gradeOfClass(student.className)}{student.schoolName ? ` · ${student.schoolName}` : ""}</small></span>
          <span className="student-compact-stats"><small>{student.scores.length + student.attempts.length} kết quả</small><small>Nhiệm vụ {student.tasks.filter((task) => task.status === "completed").length}/{student.tasks.length}</small><small>{student.loginCount} lần đăng nhập</small><small className="student-compact-open">Xem hồ sơ →</small></span>
        </button>)}
      </div> : showFrequentSection ? null : allStudents.length === 0 ? <div className="search-empty">
          <span className="search-empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="8" r="3.4" /><path d="M3.5 19.5c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5" /><path d="M16 5.5v5M13.5 8h5" /></svg></span>
          <b>Chưa có hồ sơ học sinh nào trong phạm vi này</b>
          <span>Thêm học sinh đầu tiên bằng form nhập ở khung giữa — nhập tay từng em hoặc import file Excel.</span>
          <button type="button" className="primary" onClick={() => onTabChange("add")}>+ Thêm học sinh</button>
        </div> : mustSearch && !hasQuery ? <div className="search-empty">
          <span className="search-empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.8-3.8" /></svg></span>
          <b>Phạm vi có {allStudents.length} học sinh — nhiều hơn {STUDENT_SHOW_ALL_LIMIT} em nên cần tìm mới hiện danh sách</b>
          <span>Gõ tên học sinh vào ô tìm kiếm phía trên, hoặc chọn Lớp / Khối để hiện các em khớp. Những em bạn hay mở sẽ nằm sẵn ở mục “Tìm nhiều” ngay bên dưới phần tìm kiếm.</span>
        </div> : <div className="search-empty">
          <span className="search-empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.8-3.8" /></svg></span>
          <b>Không tìm thấy học sinh nào khớp bộ lọc</b>
          <span>Thử xóa từ khóa tìm kiếm hoặc chọn lại lớp / khối — phạm vi này đang có {allStudents.length} học sinh.</span>
          <button type="button" className="secondary" onClick={() => { setSearch(""); setAppliedSearch(""); setClassFilter(""); setGradeFilter(""); setVisibleCount(STUDENT_PAGE_SIZE); }}>Xóa bộ lọc</button>
        </div>}
      {mustSearch && hasQuery && visibleCount < filtered.length ? <button type="button" className="secondary student-load-more" onClick={() => setVisibleCount((value) => value + STUDENT_PAGE_SIZE)}>Tải thêm {Math.min(STUDENT_PAGE_SIZE, filtered.length - visibleCount)} học sinh (còn {filtered.length - visibleCount})</button> : null}
    </div> : null}

    {tab === "profile" ? (active ? <div className="student-detail">
      <div className="student-head"><div><span>{active.className || "Học sinh"} · Hồ sơ #{active.id}</span><h2>{active.name}</h2>{active.careNeeded ? <p className="student-head-care"><CareTag /><small>Điểm trung bình {active.overallPercent !== null ? `${(active.overallPercent / 10).toFixed(1)}/10` : "chưa có"} · {active.weakTopicCount} chủ đề yếu — nên quan tâm thêm.</small></p> : null}</div><div className="row-actions"><button type="button" className="secondary" onClick={() => onTabChange("find")}>← Tìm &amp; chọn học sinh khác</button>{confirmDelete ? <><button className="danger" onClick={() => remove.mutate(active.id)}>Xóa hồ sơ</button><button className="secondary" onClick={() => setConfirmDelete(false)}>Hủy</button></> : <button className="text-button muted" onClick={() => setConfirmDelete(true)}>Xóa học sinh</button>}</div></div>
      <CollapsibleSection title="Thông tin chung" hint="Tên · lớp · mã hồ sơ" defaultOpen>
        <div className="student-info-grid">
          <div><span>Họ và tên</span><b>{active.name}</b></div>
          <div><span>Lớp</span><b>{active.className || "Chưa đặt lớp"}</b></div>
          <div><span>Khối</span><b>{gradeOfClass(active.className)}</b></div>
          <div><span>Mã hồ sơ</span><b>HS-{active.id}</b></div>
          <div><span>Email đăng nhập</span><b>{active.email || "Chưa có email"}</b></div>
          <div><span>Trường THPT</span><b>{active.schoolName || "Chưa ghi"}</b></div>
          <div><span>Tỉnh/Thành phố</span><b>{active.province || "Chưa ghi"}</b></div>
        </div>
        <div className="metric-row metrics-5"><article><span>Điểm đã ghi</span><strong>{active.scores.length}</strong></article><article><span>Lượt luyện</span><strong>{active.attempts.length}</strong></article><article><span>Nội dung cần ôn</span><strong>{active.weakTopics.length}</strong></article><article><span>Lần đăng nhập</span><strong>{active.loginCount}</strong></article><article><span>Nhiệm vụ xong</span><strong>{active.tasks.filter((task) => task.status === "completed").length}/{active.tasks.length}</strong></article></div>
        <StudentGradeScoreForm key={`grade-${active.id}`} studentId={active.id} grade={active.grade ?? ""} latestMathScore={active.latestMathScore ?? null} />
      </CollapsibleSection>
      <CollapsibleSection title="Đăng nhập & liên hệ" hint="Email đăng nhập · mã đang chờ hỗ trợ">
        <StudentAccessPanel key={active.id} studentId={active.id} email={active.email} />
      </CollapsibleSection>
      <CollapsibleSection title="Tiến bộ" hint="Sơ đồ radar · lỗi sai · ghi điểm · video đã xem" defaultOpen>
        <section className="data-panel inner-panel"><div className="panel-head"><h3>Sơ đồ tiến bộ</h3><span>Radar tỉ lệ làm đúng — theo bài học hoặc theo 4 mức độ</span></div><StudentRadar student={active} /></section>
        <div className="panel-grid">
          <section className="data-panel inner-panel"><div className="panel-head"><h3>Phân tích lỗi sai</h3><span>Số câu sai theo nội dung</span></div><WeakTopicChart topics={active.weakTopics} /></section>
          <form className="data-panel inner-panel score-form" onSubmit={(event) => { event.preventDefault(); addScore.mutate(); }}><div className="panel-head"><h3>Ghi điểm kiểm tra</h3><span>Điểm trên lớp hoặc bài thi giấy</span></div><Field required label="Tên bài kiểm tra"><input value={testName} onChange={(e) => setTestName(e.target.value)} required placeholder="Ví dụ: Giữa kỳ I" /></Field><div className="score-inputs"><Field required label="Điểm"><input type="number" min="0" step="0.01" value={score} onChange={(e) => setScore(e.target.value)} required /></Field><Field required label="Thang điểm"><input type="number" min="0.01" step="0.01" value={maxScore} onChange={(e) => setMaxScore(e.target.value)} required /></Field></div><Field required label="Ngày kiểm tra"><input type="date" value={takenOn} onChange={(e) => setTakenOn(e.target.value)} required /></Field><Field label="Nội dung còn yếu"><input value={weakTopic} onChange={(e) => setWeakTopic(e.target.value)} placeholder="Ví dụ: Công thức lượng giác" /></Field>{addScore.error ? <p className="error">{String(addScore.error)}</p> : null}<button className="primary" disabled={addScore.isPending}>Lưu điểm</button></form>
        </div>
        <section className="data-panel inner-panel"><div className="panel-head"><h3>Tiến độ xem video</h3><span>Tự ghi nhận khi xem đủ 80%</span></div><StudentProgressPanel student={active} /></section>
        <PhotoAnalysisForm studentId={active.id} />
        {active.analyses.length ? <section className="analysis-history"><div className="panel-head"><h3>Kết quả phân tích ảnh</h3><span>{active.analyses.length} bài đã phân tích</span></div>{active.analyses.map((analysis) => <AnalysisReport key={analysis.id} analysis={analysis} />)}</section> : null}
        {active.scores.length ? <section className="data-panel inner-panel"><div className="panel-head"><h3>Lịch sử kiểm tra</h3><span>{active.scores.length} bài</span></div><div className="score-list">{[...active.scores].reverse().map((item) => <article key={item.id}><div><b>{item.testName}</b><span>{new Date(`${item.takenOn}T00:00:00`).toLocaleDateString("vi-VN")}</span></div><strong>{item.score}/{item.maxScore}</strong><small>{item.weakTopic || "Chưa ghi nhận nội dung yếu"}</small></article>)}</div></section> : null}
      </CollapsibleSection>
      <CollapsibleSection title="Nhiệm vụ của học sinh này" hint="Đã giao cho em · giao thêm việc mới" defaultOpen>
        <StudentTasksPanel student={active} />
        <AssignTaskForm student={active} students={allStudents} targets={insights.data.taskTargets} />
      </CollapsibleSection>
      <CollapsibleSection title="Phân tích chỗ yếu & đề luyện" hint="Thuật toán tự tìm bài yếu và tạo đề luyện nháp">
        <StudentPracticePanel student={active} />
      </CollapsibleSection>
      <CollapsibleSection title="Mastery theo chủ đề & ôn lại" hint="Mức vững tụt được · ôn lại sau 12–24 giờ">
        <MasteryChallenge mode="teacher" studentId={active.id} studentName={active.name} />
      </CollapsibleSection>
      <CollapsibleSection title="Hoạt động" hint="Lịch sử đăng nhập gần đây dạng dòng thời gian">
        <StudentLoginPanel student={active} />
      </CollapsibleSection>
    </div> : <div className="insight-empty"><h2>Chưa chọn học sinh nào</h2><p>Sang tab “Tìm &amp; chọn học sinh”, chọn lớp / khối rồi bấm vào một em — hồ sơ và việc học tập của em đó sẽ hiện ở đây.</p><button type="button" className="primary" onClick={() => onTabChange("find")}>Tới Tìm &amp; chọn học sinh</button></div>) : null}
    {assignSheet ? <AssignTaskSheet initial={assignSheet} students={allStudents} targets={insights.data.taskTargets} onClose={() => setAssignSheet(null)} /> : null}
  </section>;
}

type StudentSection = "today" | "ask" | "video" | "classroom" | "review";
type RailPanelMode = "activity" | "scan" | "push" | "appearance";

// Đường dẫn gọn cho 5 mục cổng học sinh (giữ alias URL cũ để bookmark không gãy).
const STUDENT_SECTION_PATHS: Record<StudentSection, string> = {
  today: "/hoc/hom-nay",
  ask: "/hoc/hoi-lien",
  video: "/hoc/video",
  classroom: "/hoc/tren-lop",
  review: "/hoc/on-tap",
};
const STUDENT_PATH_SECTIONS: Record<string, StudentSection> = {
  "/hoc": "today",
  "/hoc/hom-nay": "today",
  "/hoc/hoi-lien": "ask",
  "/hoc/video": "video",
  "/hoc/tong-quan": "today",
  "/hoc/tong-quan/cung-co": "today",
  "/hoc/tren-lop": "classroom",
  "/hoc/nhiem-vu": "classroom",
  "/hoc/vao-lop": "classroom",
  "/hoc/nhap-ma": "classroom",
  "/hoc/on-tap": "review",
  "/hoc/thu-vien": "review",
  "/hoc/so-tay-cong-thuc": "review",
};
const studentSectionForPath = (pathname: string): StudentSection | null => {
  try {
    const clean = pathname.replace(/\/+$/, "") || "/";
    return STUDENT_PATH_SECTIONS[clean] ?? null;
  } catch { return null; }
};
const normalizeStudentSection = (value: unknown): StudentSection | null => {
  if (value === "today" || value === "ask" || value === "video" || value === "classroom" || value === "review") return value;
  if (value === "videos") return "video";
  if (value === "missions" || value === "courses" || value === "join") return "classroom";
  if (value === "library" || value === "formulas") return "review";
  if (value === "overview" || value === "weak") return "today";
  return null;
};
// Đổi URL theo tab học sinh đang mở (không tải lại trang). Entry ghi
// khóa riêng `studentSection` (không dùng chung `section` của GV) để
// listener popstate phía GV không nhầm tab HS thành mục GV. Đổi tab =
// đóng chi tiết đang mở (nếu có) nên entry push không mang theo
// state.detail — giống syncSectionUrl phía GV; còn replace (sửa URL cho
// khớp tab hiện tại, không tạo entry mới) thì giữ nguyên state cũ.
const syncStudentSectionUrl = (section: StudentSection, push = true) => {
  try {
    const target = STUDENT_SECTION_PATHS[section];
    const current = window.history.state as { studentSection?: unknown } | null;
    if (window.location.pathname === target && current?.studentSection === section) return;
    if (push) window.history.pushState({ studentSection: section }, "", target);
    else window.history.replaceState({ ...(window.history.state ?? {}), studentSection: section }, "", target);
  } catch { /* Trình duyệt chặn thì chỉ giữ trong phiên. */ }
};

// ===== Avatar Trạng nguyên (GIF, dùng chung cho cả giáo viên lẫn học sinh) =====
type TrangNguyenPhase = "chao" | "cho" | "lam-viec";
const TRANG_NGUYEN_GREETING_MS = 5000;
const TRANG_NGUYEN_IDLE_MS = 12000;
let trangNguyenPhase: TrangNguyenPhase = "chao";
let trangNguyenListeners = new Set<() => void>();
let trangNguyenIdleTimer: ReturnType<typeof setTimeout> | null = null;
let trangNguyenStarted = false;

function trangNguyenGif(phase: TrangNguyenPhase): string {
  switch (phase) {
    case "chao": return trangNguyenChao;
    case "cho": return trangNguyenCho;
    case "lam-viec": return trangNguyenLamViec;
  }
}

function trangNguyenSetPhase(next: TrangNguyenPhase) {
  if (trangNguyenPhase === next) return;
  trangNguyenPhase = next;
  trangNguyenListeners.forEach((notify) => notify());
}

function trangNguyenScheduleIdle() {
  if (trangNguyenIdleTimer !== null) clearTimeout(trangNguyenIdleTimer);
  trangNguyenIdleTimer = setTimeout(() => trangNguyenSetPhase("cho"), TRANG_NGUYEN_IDLE_MS);
}

function trangNguyenNoteActivity() {
  if (trangNguyenPhase !== "chao") trangNguyenSetPhase("lam-viec");
  trangNguyenScheduleIdle();
}

function trangNguyenSubscribe(onStoreChange: () => void) {
  trangNguyenListeners.add(onStoreChange);
  if (!trangNguyenStarted) {
    trangNguyenStarted = true;
    setTimeout(() => {
      trangNguyenSetPhase("lam-viec");
      trangNguyenScheduleIdle();
    }, TRANG_NGUYEN_GREETING_MS);
    trangNguyenScheduleIdle();
    const onActivity = () => trangNguyenNoteActivity();
    window.addEventListener("pointerdown", onActivity, { passive: true });
    window.addEventListener("keydown", onActivity);
    window.addEventListener("touchstart", onActivity, { passive: true });
    window.addEventListener("wheel", onActivity, { passive: true });
  }
  return () => { trangNguyenListeners.delete(onStoreChange); };
}

function trangNguyenGetPhase(): TrangNguyenPhase {
  return trangNguyenPhase;
}

function useTrangNguyenPhase(): TrangNguyenPhase {
  return useSyncExternalStore(trangNguyenSubscribe, trangNguyenGetPhase);
}

export function getAvatarInitials(name?: string | null, fallback = "GV"): string {
  const cleaned = String(name ?? "").trim().replace(/\s+/g, " ");
  if (!cleaned) return fallback;
  const parts = cleaned.split(" ").filter(Boolean);
  if (parts.length >= 2) {
    const first = Array.from(parts[0] ?? "")[0] ?? "";
    const last = Array.from(parts[parts.length - 1] ?? "")[0] ?? "";
    const initials = `${first}${last}`.toLocaleUpperCase("vi");
    return initials || fallback;
  }
  const chars = Array.from(parts[0] ?? "").slice(0, 2).join("").toLocaleUpperCase("vi");
  return chars || fallback;
}

export function UserAvatar({
  src,
  name,
  fallbackInitials = "GV",
  size = 40,
  className = "",
  imgClassName = "",
  alt = "",
  preset,
  decorative = false,
}: {
  src?: string | null;
  name?: string | null;
  fallbackInitials?: string;
  size?: number;
  className?: string;
  imgClassName?: string;
  alt?: string;
  preset?: string;
  decorative?: boolean;
}) {
  const trimmedSrc = typeof src === "string" ? src.trim() : "";
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const img = imgRef.current;
    if (trimmedSrc && img && img.complete && img.naturalWidth === 0) {
      setFailedSrc(trimmedSrc);
    }
  }, [trimmedSrc]);

  const showFallback = !trimmedSrc || failedSrc === trimmedSrc;
  const initials = getAvatarInitials(name, fallbackInitials);
  const presetClass = preset && preset !== "mascot" ? ` preset-${preset}` : "";

  if (showFallback) {
    return (
      <span
        className={`user-avatar-fallback${presetClass}${className ? ` ${className}` : ""}`}
        data-avatar-fallback="initials"
        style={{ width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.38)) }}
        aria-hidden={decorative ? true : undefined}
        role={decorative ? undefined : "img"}
        aria-label={decorative ? undefined : (alt || (name ? `Avatar của ${name}` : "Avatar người dùng"))}
      >
        {initials}
      </span>
    );
  }

  return (
    <img
      ref={imgRef}
      className={imgClassName || className || "user-avatar-img"}
      src={trimmedSrc}
      alt={decorative ? "" : alt}
      aria-hidden={decorative ? true : undefined}
      width={size}
      height={size}
      loading={decorative ? "lazy" : "eager"}
      decoding="async"
      draggable={false}
      style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover", display: "block" }}
      onError={() => setFailedSrc(trimmedSrc)}
      onLoad={(event) => {
        if (event.currentTarget.naturalWidth === 0) {
          setFailedSrc(trimmedSrc);
        }
      }}
    />
  );
}

function TrangNguyenAvatar({
  size = 34,
  name,
  fallbackInitials = "GV",
  preset,
}: {
  size?: number;
  name?: string | null;
  fallbackInitials?: string;
  preset?: string;
}) {
  const phase = useTrangNguyenPhase();
  return (
    <UserAvatar
      src={trangNguyenGif(phase)}
      name={name}
      fallbackInitials={fallbackInitials}
      size={size}
      preset={preset}
      imgClassName="trang-nguyen-avatar" /* loading="lazy" */
      decorative
    />
  );
}

function isScrollbarPress(event: PointerEvent): boolean {
  const el = event.target as HTMLElement | null;
  if (!el || typeof el.getBoundingClientRect !== "function" || typeof el.clientWidth !== "number") return false;
  const rect = el.getBoundingClientRect();
  return event.clientX >= rect.left + el.clientWidth || event.clientY >= rect.top + el.clientHeight;
}

// ===== Cài đặt thông báo đẩy của học sinh (FCM, migration 0051) =====
// Nhắc luyện Toán hằng ngày (bật/tắt + giờ nhắc), nhắc kỳ thi sắp tới,
// thông báo từ giáo viên của lớp. Lưu qua getPushSettings /
// updatePushSettings. Trên web trình duyệt vẫn cho sửa (lưu cho app);
// chỉ app trên điện thoại mới hiện thông báo thật.
export function StudentPushSettings({ accessCode, sessionToken }: { accessCode?: string; sessionToken?: string }) {
  const queryClient = useQueryClient();
  const inbox = useQuery({
    queryKey: ["my-announcements", sessionToken ?? accessCode ?? ""],
    queryFn: () => api.listMyAnnouncements({ accessCode: accessCode || undefined, sessionToken: sessionToken || undefined }),
    enabled: Boolean(accessCode || sessionToken),
    retry: false,
  });
  const settings = useQuery({
    queryKey: ["push-settings", sessionToken ?? accessCode ?? ""],
    queryFn: () => api.getPushSettings({ accessCode: accessCode || undefined, sessionToken: sessionToken || undefined }),
  });
  const [timeDraft, setTimeDraft] = useState("");
  const save = useMutation({
    mutationFn: (patch: { reminderEnabled?: boolean; reminderTime?: string; examReminders?: boolean; announcements?: boolean }) =>
      api.updatePushSettings({ accessCode: accessCode || undefined, sessionToken: sessionToken || undefined, ...patch }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["push-settings"] }); toast.success("Đã lưu cài đặt thông báo"); },
    onError: (error) => toast.fromError(error, "Không lưu được cài đặt thông báo"),
  });
  const data = settings.data;
  useEffect(() => { if (data) setTimeDraft(data.reminderTime); }, [data?.reminderTime]);
  if (settings.isPending) return <div className="push-settings"><p className="gate-note">Đang tải cài đặt thông báo…</p></div>;
  if (settings.error || !data) return null;
  return <div className="push-settings">
    <h4>Thông báo nhắc học</h4>
    {!isNativeApp() ? <p className="gate-note">Thông báo đẩy chỉ hiện trên app điện thoại — cài app Học Toán để nhận nhắc. Cài đặt dưới đây vẫn được lưu cho app.</p>
      : !data.hasToken ? <p className="gate-note">Thiết bị này chưa đăng ký nhận thông báo — mở app trên điện thoại và cho phép thông báo để nhận nhắc.</p> : null}
    <label className="checkbox-row"><input type="checkbox" checked={data.reminderEnabled} disabled={save.isPending} onChange={(e) => save.mutate({ reminderEnabled: e.target.checked })} /> Nhắc ôn bài lúc {data.reminderTime}: {data.reminderEnabled ? "Đang bật" : "Đang tắt"}</label>
    {data.reminderEnabled ? <Field label="Giờ nhắc hằng ngày"><input type="time" value={timeDraft} disabled={save.isPending} onChange={(e) => setTimeDraft(e.target.value)} onBlur={() => { if (/^([01]\d|2[0-3]):[0-5]\d$/.test(timeDraft) && timeDraft !== data.reminderTime) save.mutate({ reminderTime: timeDraft }); }} /></Field> : null}
    <label className="checkbox-row"><input type="checkbox" checked={data.examReminders} disabled={save.isPending} onChange={(e) => save.mutate({ examReminders: e.target.checked })} /> Nhắc kỳ thi sắp tới (V-ACT, tốt nghiệp): {data.examReminders ? "Đang bật" : "Đang tắt"}</label>
    <label className="checkbox-row"><input type="checkbox" checked={data.announcements} disabled={save.isPending} onChange={(e) => save.mutate({ announcements: e.target.checked })} /> Thông báo từ giáo viên của lớp em: {data.announcements ? "Đang bật" : "Đang tắt"}</label>
    <div className="announcement-inbox" aria-label="Hộp thư thông báo">
      <h4>Hộp thư thông báo</h4>
      {inbox.isPending ? <p className="gate-note">Đang tải thông báo…</p>
        : inbox.data?.announcements.length ? inbox.data.announcements.map((item) => <article key={item.id} className="rail-row"><div><b>{typeof item.title === "string" && (item.title.includes("$") || item.title.includes("\\")) ? <MathText>{item.title}</MathText> : item.title}</b><small>{typeof item.courseTitle === "string" && (item.courseTitle.includes("$") || item.courseTitle.includes("\\")) ? <MathText>{item.courseTitle}</MathText> : item.courseTitle} · {formatDateTime(item.createdAt)}</small><small>{item.body}</small></div></article>)
        : <p className="gate-note">Chưa có thông báo nào. Khi giáo viên gửi thông báo cho lớp, thông báo sẽ hiện tại hộp thư này (và đẩy về app điện thoại nếu em đã bật nhận thông báo).</p>}
    </div>
    {save.error ? <p className="error">{String(save.error)}</p> : null}
  </div>;
}

function StudentPortal({ courses, accessCode, onAccessCode, sessionToken, onSession, onLogout, onOpen: _onOpen, initialAudience = "student", initialIntent = "login", initialSection, initialCourseId = null, initialCourseLessonId = null, onClearInitialCourse }: { courses: CourseSummary[]; accessCode: string; onAccessCode: (code: string) => void; sessionToken: string; onSession: (token: string) => void; onLogout: () => void; onOpen: (courseId: number, lessonId?: number) => void; initialAudience?: "student" | "teacher"; initialIntent?: AuthIntent; initialSection?: StudentSection; initialCourseId?: number | null; initialCourseLessonId?: number | null; onClearInitialCourse?: () => void }) {
  const [authIntent, setAuthIntent] = useState<AuthIntent>(initialIntent);
  const [mode, setMode] = useState<"password" | "email" | "code" | "forgot">(() => {
    try {
      const raw = window.sessionStorage.getItem("hghd_magic_login_hint_v511");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.hasPassword === false) return "email";
      }
    } catch {}
    return "password";
  });
  const [regName, setRegName] = useState("");
  const [regGrade, setRegGrade] = useState<"10" | "11" | "12">("12");
  const [regProvince, setRegProvince] = useState("");
  const [regSchool, setRegSchool] = useState("");
  const [intakeSession, setIntakeSession] = useState<string | null>(null);
  // Đối tượng đăng nhập ở cổng chung: học sinh là mặc định; tab "Giáo viên"
  // cho giáo viên ngoài đăng nhập trực tiếp bằng email + mật khẩu (mã email
  // làm đường dự phòng); đúng email chủ sở hữu thì hiện ô mật khẩu owner
  // thay vì đăng nhập giáo viên. Mở bằng ?teacher-login=1 (link trong form
  // đăng ký giáo viên) thì vào thẳng tab Giáo viên thay vì để giáo viên tự
  // tìm nút chuyển tab.
  const [audience, setAudience] = useState<"student" | "teacher">(initialAudience);
  // Link mời vào lớp /?join=<MÃ>: ghi nhớ để nhắc học sinh sau khi đăng
  // nhập xong (mã tự điền sẵn trong hộp nhập mã lớp ở mục Khóa học của em).
  const invitedJoinCode = (() => { try { return new URLSearchParams(window.location.search).get("join")?.toUpperCase() ?? ""; } catch { return ""; } })();
  const [portalMagicHint] = useState<{ email: string; courseTitle: string; orderCode: string; hasPassword: boolean; message: string } | null>(() => {
    try {
      const raw = window.sessionStorage.getItem("hghd_magic_login_hint_v511");
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [draftCode, setDraftCode] = useState(accessCode);
  const [email, setEmail] = useState(() => portalMagicHint?.email ?? "");
  const [password, setPassword] = useState("");
  const [regConsent, setRegConsent] = useState(false);
  // Phiên vừa đăng nhập bằng mã mà tài khoản chưa có mật khẩu: nhắc đặt
  // mật khẩu trước khi vào (bấm Bỏ qua thì vào luôn).
  const [pendingStudentSession, setPendingStudentSession] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState("");
  const [otp, setOtp] = useState("");
  const [delivery, setDelivery] = useState<"queued" | "unavailable" | null>(null);
  const [cooldown, setCooldown] = useState(0);
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);
  const codeDashboard = useQuery({ queryKey: ["student-dashboard", accessCode], queryFn: () => api.getStudentDashboard({ accessCode }), enabled: Boolean(accessCode) && !sessionToken, retry: false });
  const sessionDashboard = useQuery({ queryKey: ["student-dashboard-session", sessionToken], queryFn: () => api.getStudentDashboardBySession({ sessionToken }), enabled: Boolean(sessionToken), retry: false });
  const missionsData = useQuery({ queryKey: ["student-missions", accessCode || undefined, sessionToken || undefined], queryFn: () => api.getStudentMissions({ accessCode: accessCode || undefined, sessionToken: sessionToken || undefined }), enabled: Boolean(accessCode || sessionToken), retry: false });
  const myEnrollments = useQuery({ queryKey: ["my-enrollments", accessCode || undefined, sessionToken || undefined], queryFn: () => api.listMyEnrollments({ accessCode: accessCode || undefined, sessionToken: sessionToken || undefined }), enabled: Boolean(accessCode || sessionToken), retry: false });
  const myVideoMarks = useQuery({ queryKey: ["my-video-marks", accessCode || undefined, sessionToken || undefined], queryFn: () => api.getMyVideoMarks({ accessCode: accessCode || undefined, sessionToken: sessionToken || undefined }), enabled: Boolean(accessCode || sessionToken), retry: false });
  const studentPlus = useStudentPlusStatus({ sessionToken: sessionToken || undefined, accessCode: accessCode || undefined, enabled: Boolean(accessCode || sessionToken) });
  const plusBadge = studentPlusBadgeLabel(studentPlus.data);
  // Đã vào lớp hay chưa (có ít nhất một class_membership đã duyệt) quyết
  // định bộ tab của cổng học sinh: miễn phí chỉ Thư viện đề thi / Video /
  // Nhập mã vào lớp; đã vào lớp thêm Nhiệm vụ (mặc định) + Tổng quan +
  // Vào lớp. Đọc từ query dashboard (đã có trước khi mục được khởi tạo).
  const dashboardQuery = sessionToken ? sessionDashboard : codeDashboard;
  const enrolled = dashboardQuery.data?.enrolled ?? false;
  // Khung Avatar phải: 4 công cụ gọn (Hoạt động · Quét bài giấy · Nhắc học · Giao diện)
  const [railPanel, setRailPanel] = useState<RailPanelMode>("activity");
  const [studentPasswordFormOpen, setStudentPasswordFormOpen] = useState(false);
  const [studentAccountOpen, setStudentAccountOpen] = useState(false);
  const [deleteStudentAccountOpen, setDeleteStudentAccountOpen] = useState(false);
  const [deleteStudentPassword, setDeleteStudentPassword] = useState("");
  const [profilePanelOpen, setProfilePanelOpen] = useState(false);
  // K3-1: Phòng học đã mở khóa render ngay trong Shell 5 tab của Học sinh (không văng ra PublicHeader).
  const [embeddedCourse, setEmbeddedCourse] = useState<{
    courseId: number;
    lessonId?: number | null;
    mode?: "study" | "trial" | "checkout";
    nonce?: number;
  } | null>(
    initialCourseId ? { courseId: initialCourseId, lessonId: initialCourseLessonId ?? null, nonce: 1 } : null,
  );
  // K3-3: Tách riêng state mở hộp "Nhập mã vào lớp" khỏi state chế độ học "Lộ trình đầy đủ".
  const [joinClassPanelOpen, setJoinClassPanelOpen] = useState(false);
  useEffect(() => {
    if (initialCourseId) {
      setEmbeddedCourse({ courseId: initialCourseId, lessonId: initialCourseLessonId ?? null });
      setSection("classroom");
      syncStudentSectionUrl("classroom", false);
    }
  }, [initialCourseId, initialCourseLessonId]);
  useEffect(() => {
    if (!profilePanelOpen) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setProfilePanelOpen(false); };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [profilePanelOpen]);
  useEffect(() => {
    if (!sessionToken) return;
    void registerStudentPushToken(sessionToken);
  }, [sessionToken]);
  // ĐÚNG 3 MỤC RỘNG THOÁNG: Hôm nay (mặc định) · Trên lớp · Ôn tập
  const [section, setSection] = useState<StudentSection>(() => {
    if (initialCourseId) return "classroom";
    if (initialSection) return initialSection;
    try {
      const fromPath = studentSectionForPath(window.location.pathname);
      if (fromPath) return fromPath;
      const saved = normalizeStudentSection(window.localStorage.getItem("ht-student-section"));
      if (saved) return saved;
    } catch { /* giữ trong phiên */ }
    return "today";
  });
  const clearStaleTrialParam = () => {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has("trialLesson1")) {
        url.searchParams.delete("trialLesson1");
        window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      }
    } catch { /* ignore */ }
  };
  const pickSection = (next: StudentSection, pushUrl = true) => {
    setSection(next);
    // Bấm lại thẻ "Trên lớp" khi đang mở khóa học -> quay thẳng về Sảnh Trên lớp sạch sẽ!
    setEmbeddedCourse(null);
    if (next !== "classroom") {
      setJoinClassPanelOpen(false);
    }
    onClearInitialCourse?.();
    clearStaleTrialParam();
    try { window.localStorage.setItem("ht-student-section", next); } catch { /* giữ trong phiên */ }
    if (pushUrl) syncStudentSectionUrl(next);
  };
  const openCourseInsideShell = (
    courseId: number,
    lessonId?: number,
    mode?: "study" | "trial" | "checkout",
  ) => {
    setJoinClassPanelOpen(false);
    clearStaleTrialParam();
    syncStudentSectionUrl("classroom");
    pushHistoryDetail({ kind: "student-embedded-course", id: courseId, lessonId: lessonId ?? null, subKey: mode ?? "study" });
    setEmbeddedCourse((prev) => ({
      courseId,
      lessonId: lessonId ?? null,
      mode,
      nonce: (prev?.nonce ?? 0) + 1,
    }));
    setSection("classroom");
    try { window.localStorage.setItem("ht-student-section", "classroom"); } catch { /* giữ trong phiên */ }
  };
  const closeCourseInsideShell = () => {
    clearStaleTrialParam();
    const activeCid = embeddedCourse?.courseId ?? null;
    if (activeCid !== null && closeHistoryDetail({ kind: "student-embedded-course", id: activeCid })) {
      return;
    }
    setEmbeddedCourse(null);
    onClearInitialCourse?.();
  };
  const [sectionSettled, setSectionSettled] = useState(false);
  const [postCheckoutBanner, setPostCheckoutBanner] = useState<string>(() => {
    try {
      const msg = window.sessionStorage.getItem("ht-post-checkout-banner") ?? "";
      if (msg) window.sessionStorage.removeItem("ht-post-checkout-banner");
      return msg;
    } catch { return ""; }
  });
  const queryClientStudent = useQueryClient();
  const switchLearningMode = useMutation({
    mutationFn: (mode: "exam_only" | "roadmap") =>
      api.setStudentLearningMode({
        accessCode: accessCode || undefined,
        sessionToken: sessionToken || undefined,
        mode,
      }),
    onSuccess: async (res) => {
      await queryClientStudent.invalidateQueries({ queryKey: ["student-dashboard"] });
      await queryClientStudent.invalidateQueries({ queryKey: ["student-dashboard-session"] });
      if (res.learningMode === "exam_only") {
        pickSection("review");
        toast.success("Đã chuyển sang chế độ Chỉ giải đề (ẩn nhắc việc hàng ngày)", "Ẩn mục Hôm nay và bỏ các cửa sổ hỏi mục tiêu để em tập trung giải đề.");
      } else {
        pickSection("today");
        toast.success("Đã chuyển sang Chế độ Lộ trình đầy đủ", "Mở lại mục Hôm nay theo tiến độ học trên trường.");
      }
    },
    onError: (err) => toast.fromError(err, "Chưa đổi được chế độ học"),
  });
  useEffect(() => {
    if (audience === "teacher" || initialAudience === "teacher" || !dashboardQuery.data || sectionSettled) return;
    if (initialCourseId || embeddedCourse) {
      if (section !== "classroom") setSection("classroom");
      if (studentSectionForPath(window.location.pathname) !== "classroom") syncStudentSectionUrl("classroom", false);
      setSectionSettled(true);
      return;
    }
    const ent = dashboardQuery.data.profile.entitlements;
    const fromPath = studentSectionForPath(window.location.pathname);
    const defaultTab: StudentSection = ent?.showTodayTab === false ? "review" : "today";
    const candidate: StudentSection = initialSection ?? fromPath ?? defaultTab;
    const next: StudentSection =
      (candidate === "today" && ent?.showTodayTab === false) ||
      (candidate === "ask" && ent?.showAskTab === false) ||
      (candidate === "video" && ent?.showVideoTab === false) ||
      (candidate === "classroom" && ent?.showClassTab === false)
        ? "review"
        : candidate;
    if (next !== section) {
      setSection(next);
      try { window.localStorage.setItem("ht-student-section", next); } catch { /* giữ trong phiên */ }
    }
    if (studentSectionForPath(window.location.pathname) !== next) syncStudentSectionUrl(next, false);
    setSectionSettled(true);
  }, [audience, initialAudience, dashboardQuery.data, sectionSettled, section, initialSection, initialCourseId, embeddedCourse]);
  useEffect(() => {
    if (audience === "teacher" || initialAudience === "teacher") return;
    try { window.history.replaceState({ ...(window.history.state ?? {}), studentSection: section }, ""); } catch { /* giữ trong phiên */ }
    const onPopState = (event: PopStateEvent) => {
      const detail = readHistoryDetail(event.state);
      if (detail?.kind === "student-focus-sublayer") {
        // Đang lùi trong lớp con của Phòng học Focus Mode: giữ nguyên embeddedCourse
        return;
      }
      if (detail?.kind === "student-embedded-course") {
        setSection("classroom");
        setEmbeddedCourse((prev) =>
          prev && prev.courseId === detail.id
            ? prev
            : {
                courseId: detail.id,
                lessonId: detail.lessonId ?? null,
                mode: (detail.subKey as "study" | "trial" | "checkout") || "study",
                nonce: (prev?.nonce ?? 0) + 1,
              },
        );
        return;
      }
      if (detail?.kind === "student-checkout-modal") {
        return;
      }
      // Khi lùi từ Phòng học Focus Mode về Sảnh Trên lớp (state không còn detail student-embedded-course):
      clearStaleTrialParam();
      setEmbeddedCourse(null);
      onClearInitialCourse?.();
      setProfilePanelOpen(false);
      const fromState = normalizeStudentSection((event.state as { studentSection?: unknown } | null)?.studentSection);
      if (fromState) { pickSection(fromState, false); return; }
      const fromPath = studentSectionForPath(window.location.pathname);
      if (fromPath) { pickSection(fromPath, false); return; }
      pickSection("today", false);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audience, initialAudience]);
  const [profileFormOpen, setProfileFormOpen] = useState(false);
  const PENDING_EXAM_TOKEN_KEY = "ht-pending-exam-token";
  const [pendingExamToken, setPendingExamToken] = useState<string | null>(() => {
    try { return window.sessionStorage.getItem(PENDING_EXAM_TOKEN_KEY); } catch { return null; }
  });
  const clearPendingExamToken = () => {
    setPendingExamToken(null);
    try { window.sessionStorage.removeItem(PENDING_EXAM_TOKEN_KEY); } catch { /* giữ trong phiên */ }
  };
  const handleCommitmentDone = () => {
    setProfileFormOpen(false);
    if (pendingExamToken) {
      const token = pendingExamToken;
      clearPendingExamToken();
      window.location.assign(`/thi/${token}`);
    }
  };
  useEffect(() => {
    if (audience === "teacher" || initialAudience === "teacher" || !dashboardQuery.data || !pendingExamToken) return;
    if (dashboardQuery.data.profile.commitmentCompleted || dashboardQuery.data.profile.profileCompleted) {
      const token = pendingExamToken;
      clearPendingExamToken();
      window.location.assign(`/thi/${token}`);
    }
  }, [audience, initialAudience, dashboardQuery.data, pendingExamToken]);
  const [reviewVideoId, setReviewVideoId] = useState<number | null>(null);
  const [quickAskDraft, setQuickAskDraft] = useState<QuickAskDraftContext | null>(null);
  // Chỉ nạp và xóa nháp Hỏi liền SAU KHI học sinh đã đăng nhập (tránh làm mất câu hỏi khi khách vãng lai đi qua bước Đăng nhập / Đăng ký).
  useEffect(() => {
    if ((!accessCode && !sessionToken) || audience === "teacher" || initialAudience === "teacher") return;
    const pending = readPendingQuickAskDraft();
    if (!pending) return;
    clearPendingQuickAskDraft();
    setQuickAskDraft(pending);
    setReviewVideoId(null);
    pickSection("ask");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessCode, sessionToken, audience, initialAudience]);
  useEffect(() => {
    const onOpenQuickAsk = (ev: Event) => {
      const detail = (ev as CustomEvent<QuickAskDraftContext>).detail;
      if (!detail?.promptText) return;
      clearPendingQuickAskDraft();
      setQuickAskDraft(detail);
      setReviewVideoId(null);
      pickSection("ask");
    };
    window.addEventListener("ht-open-quick-ask", onOpenQuickAsk);
    return () => window.removeEventListener("ht-open-quick-ask", onOpenQuickAsk);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const openVideoInReview = (videoId: number) => {
    setReviewVideoId(videoId);
    pickSection("review");
  };
  const videoListNav = useQuery({
    queryKey: ["video-catalog", "student-saved-nav", accessCode ?? "", sessionToken ?? ""],
    queryFn: () => api.queryVideoCatalog({ watchStatus: "saved", accessCode, sessionToken, limit: 24 }),
    enabled: Boolean(accessCode || sessionToken),
    staleTime: 60_000,
  });
  const login = useMutation({
    mutationFn: () => api.getStudentDashboard({ accessCode: draftCode }),
    onError: (error) => toast.fromError(error, "Đăng nhập chưa thành công"),
    onSuccess: () => { toast.success("Đăng nhập thành công", "Chào em — chúc em học tốt.");
      const code = draftCode.trim().toUpperCase();
      onAccessCode(code);
      // Ghi lại lần đăng nhập này (giờ, thiết bị, khu vực theo múi giờ) cho giáo viên theo dõi.
      void api.logStudentLogin({ accessCode: code, method: "access_code", device: collectDeviceInfo() }).catch(() => undefined);
    },
  });
  const requestCode = useMutation({
    mutationFn: () => api.requestEmailLoginCode({ email: email.trim() }),
    onSuccess: (result) => { setSentTo(email.trim().toLocaleLowerCase("vi")); setDelivery(result.delivery); setOtp(""); setCooldown(60); if (result.delivery === "queued") toast.success("Đã gửi mã đăng nhập", `Mã 6 số đang được gửi tới ${email.trim()} — kiểm tra cả mục Spam/Quảng cáo nếu chưa thấy.`); else toast.info("Đã tạo mã đăng nhập", "Hệ thống chưa xác nhận gửi được email tự động — nếu chưa nhận được thư, hãy bấm gửi lại mã."); },
    onError: (error) => toast.fromError(error, "Không gửi được mã đăng nhập"),
  });
  const resendCode = useMutation({
    mutationFn: () => api.requestEmailLoginCode({ email: sentTo }),
    onSuccess: (result) => { setDelivery(result.delivery); setCooldown(60); toast.success("Đã gửi lại mã mới", `Mã 6 số mới đang được gửi tới ${sentTo}.`); },
    onError: (error) => toast.fromError(error, "Không gửi lại được mã"),
  });
  const verify = useMutation({
    mutationFn: () => api.verifyEmailLoginCode({ email: sentTo, code: otp.trim() }),
    onError: (error) => toast.fromError(error, "Mã đăng nhập chưa đúng"),
    onSuccess: (result) => {
      // Tài khoản chưa có mật khẩu thì nhắc đặt trước khi vào (bỏ qua được).
      if (!result.student.hasPassword) { setPendingStudentSession(result.sessionToken); return; }
      toast.success("Đăng nhập thành công", "Chào em — chúc em học tốt.");
      onSession(result.sessionToken);
      // Ghi lại lần đăng nhập này (giờ, thiết bị, khu vực theo múi giờ) cho giáo viên theo dõi.
      void api.logStudentLogin({ sessionToken: result.sessionToken, method: "email_code", device: collectDeviceInfo() }).catch(() => undefined);
    },
  });
  const loginStudentPassword = useMutation({
    mutationFn: () => api.loginStudentWithPassword({ email: email.trim(), password }),
    onError: (error) => toast.fromError(error, "Đăng nhập chưa thành công"),
    onSuccess: (result) => { toast.success("Đăng nhập thành công", "Chào em — chúc em học tốt.");
      onSession(result.sessionToken);
      // Ghi lại lần đăng nhập này (giờ, thiết bị, khu vực theo múi giờ) cho giáo viên theo dõi.
      void api.logStudentLogin({ sessionToken: result.sessionToken, method: "password", device: collectDeviceInfo() }).catch(() => undefined);
    },
  });
  const registerFree = useMutation({
    mutationFn: () => api.registerStudent({
      name: regName.trim(),
      email: email.trim(),
      password,
      grade: regGrade,
      province: regProvince.trim() || undefined,
      schoolName: regSchool.trim() || undefined,
    }),
    onSuccess: (result) => {
      toast.success("Đăng ký thành công", "Chốt mục tiêu 30 giây để AI xếp đúng đề lớp em nhé.");
      void registerStudentPushToken(result.sessionToken);
      void api.logStudentLogin({ sessionToken: result.sessionToken, method: "password", device: collectDeviceInfo() }).catch(() => undefined);
      // Mở Bước 2 khảo sát mục tiêu 30 giây (StudentIntakeStep2) với đúng sessionToken, grade, province, schoolName vừa nhập;
      // chỉ gọi onSession(token) khi học sinh bấm "Hoàn tất & tạo lộ trình" hoặc "Để sau, vào học ngay".
      setIntakeSession(result.sessionToken);
      scrollGateTop();
    },
    onError: (error) => toast.fromError(error, "Không đăng ký được"),
  });
  const setStudentPasswordAfterCode = useMutation({
    mutationFn: (newPassword: string) => api.setStudentPassword({ newPassword, sessionToken: pendingStudentSession ?? "" }),
    onSuccess: () => { const token = pendingStudentSession; setPendingStudentSession(null); if (!token) return; toast.success("Đã đặt mật khẩu", "Lần sau đăng nhập bằng email và mật khẩu này, khỏi mở Gmail lấy mã.");
      onSession(token);
      // Ghi lại lần đăng nhập này (giờ, thiết bị, khu vực theo múi giờ) cho giáo viên theo dõi.
      void api.logStudentLogin({ sessionToken: token, method: "email_code", device: collectDeviceInfo() }).catch(() => undefined);
    },
    onError: (error) => toast.fromError(error, "Không đặt được mật khẩu"),
  });
  const changeStudentPassword = useMutation({
    mutationFn: (input: { newPassword: string; currentPassword?: string }) => api.setStudentPassword({ ...input, sessionToken: sessionToken || "" }),
    onSuccess: () => { setStudentPasswordFormOpen(false); toast.success("Đã đổi mật khẩu", "Lần sau đăng nhập bằng mật khẩu mới. Các phiên khác đã bị đăng xuất."); },
    onError: (error) => toast.fromError(error, "Không đổi được mật khẩu"),
  });
  const deleteStudentAccount = useMutation({
    mutationFn: (currentPassword: string) => api.deleteStudentAccount({ sessionToken: sessionToken || "", currentPassword: currentPassword || undefined }),
    onSuccess: () => { toast.success("Đã xóa tài khoản", "Tài khoản và dữ liệu của em đã được xóa."); onLogout(); },
    onError: (error) => toast.fromError(error, "Không xóa được tài khoản"),
  });
  if ((!accessCode && !sessionToken) || audience === "teacher") return <section className="student-gate gate-no-copy">{portalMagicHint && audience === "student" ? <div className="gate-note" style={{ background: "#ecfdf5", border: "1.5px solid #059669", color: "#065f46", borderRadius: 12, padding: "12px 14px", marginBottom: 12, fontWeight: 600 }}>✅ {portalMagicHint.message} (Mã vào lớp / Mã đơn: <code>{portalMagicHint.orderCode}</code>)</div> : null}{invitedJoinCode && audience === "student" ? <p className="gate-note">Bạn được mời vào một lớp — đăng nhập xong, vào mục “Nhập mã vào lớp” để nhập mã lớp {invitedJoinCode}.</p> : null}<div className="gate-panel"><h1 className="gate-title">{authIntent === "register" ? "Đăng ký tài khoản" : "Đăng nhập"}</h1><div className="status-chips auth-audience-tabs" role="group" aria-label={authIntent === "register" ? "Đăng ký học sinh hoặc giáo viên" : "Đăng nhập học sinh hoặc giáo viên"}><button type="button" className={audience === "student" ? "active" : ""} onClick={() => { setAudience("student"); setAuthIntent("login"); setMode("password"); scrollGateTop(); }}>Học sinh</button><button type="button" className={audience === "teacher" ? "active" : ""} onClick={() => { setAudience("teacher"); setAuthIntent("login"); scrollGateTop(); }}>Giáo viên</button></div>{audience === "teacher" ? <TeacherLoginForm intent={authIntent} onIntentChange={(intent) => { setAuthIntent(intent); scrollGateTop(); }} /> : pendingStudentSession ? <PasswordSetForm
    title="Đặt mật khẩu để lần sau đăng nhập nhanh hơn — không cần mở Gmail lấy mã nữa."
    submitLabel="Đặt mật khẩu & vào hồ sơ"
    onSubmit={(newPassword) => setStudentPasswordAfterCode.mutate(newPassword)}
    onCancel={() => { const token = pendingStudentSession; setPendingStudentSession(null); if (!token) return; toast.success("Đăng nhập thành công", "Chào em — chúc em học tốt."); onSession(token); void api.logStudentLogin({ sessionToken: token, method: "email_code", device: collectDeviceInfo() }).catch(() => undefined); }}
    busy={setStudentPasswordAfterCode.isPending}
  /> : intakeSession ? <StudentIntakeStep2 sessionToken={intakeSession} grade={regGrade} province={regProvince} schoolName={regSchool} onDone={() => { const token = intakeSession; setIntakeSession(null); if (token) onSession(token); }} /> : mode === "forgot" ? <PasswordResetForm audience="student" initialEmail={email.trim()} onDone={(token) => { onSession(token); void api.logStudentLogin({ sessionToken: token, method: "password", device: collectDeviceInfo() }).catch(() => undefined); }} onCancel={() => setMode("password")} /> : <>{authIntent === "register" ? <form onSubmit={(event) => { event.preventDefault(); registerFree.mutate(); }}><RegisterStepper current={1} /><p className="gate-note">Đăng ký tài khoản miễn phí — không cần mua khóa học, không cần mã lớp.</p><Field required label="Họ tên của em"><input value={regName} onChange={(e) => setRegName(e.target.value)} required minLength={2} autoComplete="name" placeholder="Ví dụ: Nguyễn Văn A" /></Field><Field required label="Email đăng nhập"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" placeholder="Ví dụ: email@gmail.com" /></Field><PasswordField label="Mật khẩu" value={password} onChange={setPassword} placeholder="Từ 6 ký tự trở lên" autoComplete="new-password" showNote /><Field required label="Lớp đang học"><div className="profile-choice-group" role="radiogroup" aria-label="Lớp đang học">{(["10", "11", "12"] as const).map((value) => <label key={value}><input type="radio" name="register-grade" value={value} checked={regGrade === value} onChange={() => setRegGrade(value)} /> Lớp {value}</label>)}</div></Field><Field label="Tỉnh / Thành phố"><input value={regProvince} onChange={(e) => setRegProvince(e.target.value)} autoComplete="off" placeholder="Ví dụ: Tây Ninh" /></Field><Field label="Trường đang học"><input value={regSchool} onChange={(e) => setRegSchool(e.target.value)} autoComplete="off" placeholder="Tên trường của em" /></Field><PersonalDataConsentCheckbox id="student-free-reg-consent" checked={regConsent} onChange={setRegConsent} />{registerFree.error ? <p className="error">{formatActionError(registerFree.error)}</p> : null}<button className="primary" disabled={registerFree.isPending || !regConsent || regName.trim().length < 2 || !email.trim() || password.length < 6}>{registerFree.isPending ? "Đang tạo tài khoản…" : "Tạo tài khoản & tiếp tục"}</button><div className="row-actions auth-switch-row"><button type="button" className="text-button" onClick={() => { setAuthIntent("login"); setMode("password"); scrollGateTop(); }}>Đã có tài khoản? Đăng nhập</button></div></form> : mode === "password" ? <form onSubmit={(event) => { event.preventDefault(); loginStudentPassword.mutate(); }}><Field required label="Email đăng nhập" hint="Email đã dùng khi đăng ký tài khoản."><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" placeholder="Ví dụ: email@gmail.com" /></Field><PasswordField label="Mật khẩu" value={password} onChange={setPassword} placeholder="Nhập mật khẩu" autoComplete="current-password" />{loginStudentPassword.error ? <div className="error-with-recovery" role="alert"><p className="error">{formatActionError(loginStudentPassword.error)}</p><p className="gate-note">Lưu ý: Mật khẩu Học sinh độc lập với mật khẩu Giáo viên. Nếu tài khoản của em (ví dụ vừa mở Vé 39k) chưa đặt mật khẩu Học sinh riêng, hãy nhận mã 6 số qua email để vào học và đặt mật khẩu mới.</p><button type="button" className="secondary" disabled={requestCode.isPending} onClick={() => { setMode("email"); if (email.trim()) requestCode.mutate(); scrollGateTop(); }}>{requestCode.isPending ? "Đang gửi mã…" : "Nhận mã 6 số qua email"}</button></div> : null}<button className="primary" disabled={loginStudentPassword.isPending || !email.trim() || !password}>{loginStudentPassword.isPending ? "Đang kiểm tra…" : "Đăng nhập"}</button><TermsLinks /><div className="row-actions auth-secondary-actions"><button type="button" className="text-button" onClick={() => { setMode("forgot"); scrollGateTop(); }}>Quên mật khẩu?</button><button type="button" className="text-button" onClick={() => { setMode("email"); scrollGateTop(); }}>Đăng nhập bằng mã email</button><button type="button" className="text-button" onClick={() => { setMode("code"); scrollGateTop(); }}>Đăng nhập bằng mã học sinh</button><button type="button" className="text-button" onClick={() => { setAuthIntent("register"); scrollGateTop(); }}>Chưa có tài khoản? Đăng ký</button></div></form> : mode === "email" ? (!sentTo ? <form onSubmit={(event) => { event.preventDefault(); requestCode.mutate(); }}><Field required label="Email đăng nhập"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" placeholder="Ví dụ: email@gmail.com" /></Field><small className="gate-note">Hệ thống gửi mã 6 số về email này — dùng khi tài khoản chưa đặt mật khẩu. Mã có hiệu lực 20 phút và chỉ dùng một lần.</small>{requestCode.error ? <p className="error">{formatActionError(requestCode.error)}</p> : null}<button className="primary" disabled={requestCode.isPending || !email.trim()}>{requestCode.isPending ? "Đang gửi mã…" : "Gửi mã đăng nhập qua email"}</button><div className="row-actions auth-secondary-actions"><button type="button" className="text-button" onClick={() => { setMode("password"); scrollGateTop(); }}>Đăng nhập bằng mật khẩu</button><button type="button" className="text-button" onClick={() => { setAuthIntent("register"); scrollGateTop(); }}>Chưa có tài khoản? Đăng ký</button></div></form> : <form onSubmit={(event) => { event.preventDefault(); verify.mutate(); }}><div className="field"><span>Mã 6 số đã gửi tới {sentTo} <span className="required-mark" aria-hidden="true">*</span></span><OtpSixDigitsInput value={otp} onChange={(next) => { setOtp(next); if (verify.error) verify.reset(); }} onComplete={() => { if (!verify.isPending) verify.mutate(); }} disabled={verify.isPending} error={Boolean(verify.error)} ariaLabel={`Mã 6 số đã gửi tới ${sentTo}`} /></div>{delivery === "queued" ? <small className="gate-note">Mã đang được gửi — kiểm tra cả mục Spam/Quảng cáo nếu chưa thấy sau vài phút.</small> : <small className="gate-note">Hệ thống chưa xác nhận gửi được email tự động. Nếu chưa nhận được thư, hãy bấm gửi lại mã — mã vẫn dùng được trong 20 phút.</small>}{verify.error ? <p className="error">{formatActionError(verify.error)}</p> : null}{resendCode.error ? <p className="error">{formatActionError(resendCode.error)}</p> : null}<button className="primary" disabled={verify.isPending || otp.length < 6}>{verify.isPending ? "Đang kiểm tra mã…" : "Đăng nhập"}</button><TermsLinks /><div className="row-actions"><button type="button" className="secondary" disabled={cooldown > 0 || resendCode.isPending} onClick={() => resendCode.mutate()}>{cooldown > 0 ? `Gửi lại mã (${cooldown}s)` : resendCode.isPending ? "Đang gửi lại…" : "Gửi lại mã"}</button><button type="button" className="text-button" onClick={() => { setSentTo(""); setOtp(""); setDelivery(null); }}>Dùng email khác</button></div></form>) : <form onSubmit={(event) => { event.preventDefault(); login.mutate(); }}><Field required label="Mã học sinh"><input value={draftCode} onChange={(e) => setDraftCode(e.target.value)} required minLength={4} autoCapitalize="characters" autoComplete="off" placeholder="Nhập mã giáo viên đã cấp" /></Field><small className="gate-note">Mã học sinh do giáo viên cấp khi tạo hồ sơ hoặc nhập danh sách lớp — hỏi giáo viên nếu bạn chưa có. Đây là cách dự phòng khi bạn chưa có email trong hồ sơ.</small>{login.error ? <p className="error">{formatActionError(login.error)}</p> : null}<button className="primary" disabled={login.isPending}>{login.isPending ? "Đang kiểm tra…" : "Đăng nhập"}</button><TermsLinks /><div className="row-actions auth-secondary-actions"><button type="button" className="text-button" onClick={() => { setMode("password"); scrollGateTop(); }}>Đăng nhập bằng email</button><button type="button" className="text-button" onClick={() => { setAuthIntent("register"); scrollGateTop(); }}>Chưa có tài khoản? Đăng ký</button></div></form>}</>}</div></section>;
  const dashboard = sessionToken ? sessionDashboard : codeDashboard;
  if (dashboard.isPending) return <div className="loading full">Đang mở hồ sơ học tập…</div>;
  if (dashboard.error || !dashboard.data) return <section className="student-gate"><div><h1>Không mở được hồ sơ</h1><p>{formatActionError(dashboard.error)}</p><button className="secondary" onClick={onLogout}>Đăng nhập lại</button></div></section>;
  const data = dashboard.data;
  const missionsInfo = missionsData.data;
  const pendingTasks = (missionsInfo?.tasks ?? []).filter((task) => task.status === "pending");
  const enrolledIds = new Set(myEnrollments.data?.courseIds ?? []);
  const entitlements = data.profile.entitlements;
  const needsCommitment = !data.profile.commitmentCompleted && !entitlements?.skipMandatoryCommitment;

  // Bộ tab linh hoạt theo Kiến trúc 4 tầng & Chế độ học (entitlements)
  type StudentNavItem = { key: StudentSection; label: string; hint: string; badge?: string; icon: ReactNode };
  const allNavItems: StudentNavItem[] = [
    { key: "today", label: "🎯 Hôm nay", hint: "Công thức & bài trúng đích", icon: navIcons.missions },
    { key: "ask", label: "💬 Hỏi liền", hint: "Chụp ảnh / nói hỏi Gia sư AI", icon: navIcons.chat },
    { key: "video", label: "🎬 Video", hint: "Vuốt học máy tính & bài giảng", icon: navIcons.video },
    { key: "classroom", label: "🏫 Trên lớp", hint: enrolled ? "Bài thầy giao & lớp học" : "Nhập mã vào lớp", badge: pendingTasks.length ? `${pendingTasks.length} chưa nộp` : undefined, icon: navIcons.book },
    { key: "review", label: entitlements?.showTodayTab === false ? "📘 Bộ đề & Ôn tập" : "📘 Ôn tập", hint: data.profile.grade ? `Đề trường & Toán ${data.profile.grade}` : "Đề trường & chương SGK", icon: navIcons.library },
  ];
  const navItems = allNavItems.filter((item) => {
    if (item.key === "today") return entitlements?.showTodayTab !== false;
    if (item.key === "ask") return entitlements?.showAskTab !== false;
    if (item.key === "video") return entitlements?.showVideoTab !== false;
    if (item.key === "classroom") return entitlements?.showClassTab !== false;
    return true;
  });

  const courseGradeOf = (grade: string): string | null => {
    const g = (grade ?? "").trim();
    if (g === "Lớp 10" || g === "10") return "10";
    if (g === "Lớp 11" || g === "11") return "11";
    if (g === "Lớp 12" || g === "12") return "12";
    if (g.startsWith("Ôn thi")) return "12";
    return null;
  };
  const coursesToShow = (() => {
    if (!data.profile.grade) return courses;
    const relevant = courses.filter((course) => enrolledIds.has(course.id) || courseGradeOf(course.grade) === data.profile.grade);
    return relevant.length ? relevant : courses;
  })();

  const savedVideoIds = new Set((myVideoMarks.data?.marks ?? []).filter((mark) => mark.saved).map((mark) => mark.videoId));
  const savedVideosList = (videoListNav.data?.items ?? []).filter((v) => v.cardKind === "solution_video" && savedVideoIds.has(v.id));
  const recentScoresRail = [...data.scores].sort((a, b) => b.takenOn.localeCompare(a.takenOn)).slice(0, 5);

  return <div className="student-shell" data-immersive-mobile={section === "video" || (section === "classroom" && Boolean(embeddedCourse)) ? "true" : undefined}>
    <div className="narrow-avatar-bar"><button type="button" className="narrow-avatar-launch" aria-haspopup="dialog" aria-label={`Mở panel hồ sơ của ${data.student.name}`} onClick={() => { if (!profileFormOpen) setProfilePanelOpen(true); }}><span className="student-avatar-halo" aria-hidden="true" /><TrangNguyenAvatar size={48} name={data.student.name} fallbackInitials="HS" /></button></div>
    <div className="student-layout">
      <nav className="student-nav student-nav-three" aria-label="5 mục học tập chính">
        {navItems.map((item) => {
          const active = item.key === section;
          return <div className="student-nav-group" key={item.key}>
            <button type="button" className={active ? "active" : ""} aria-pressed={active} aria-current={active ? "page" : undefined} title={item.label} onClick={() => { if (item.key !== "review") setReviewVideoId(null); pickSection(item.key); }}>
              <span className="nav-rail-icon" aria-hidden="true">{item.icon}</span>
              <span className="student-nav-copy"><b>{item.label}</b><small>{item.hint}</small></span>
              {item.badge ? <span className="student-nav-badge">{typeof item.badge === "string" && (item.badge.includes("$") || item.badge.includes("\\")) ? <MathText>{item.badge}</MathText> : item.badge}</span> : null}
              {railBadgeCount(item.badge) ? <span className="nav-rail-count" aria-hidden="true">{railBadgeCount(item.badge)}</span> : null}
            </button>
          </div>;
        })}
      </nav>
      <main className="student-center">
        {postCheckoutBanner ? (
          <div className="pricing-review-notice-box" role="status" style={{ marginBottom: 12, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <span>🎉 {postCheckoutBanner}</span>
            <div className="row-actions">
              <button type="button" className="secondary" onClick={() => { setProfilePanelOpen(true); setStudentAccountOpen(true); setStudentPasswordFormOpen(true); setPostCheckoutBanner(""); }}>Đặt mật khẩu</button>
              <button type="button" className="text-button" aria-label="Đóng thông báo" onClick={() => setPostCheckoutBanner("")}>✕</button>
            </div>
          </div>
        ) : null}
        {section === "today" ? (
          <StudentTodayTab
            accessCode={accessCode || undefined}
            sessionToken={sessionToken || undefined}
            onOpenVideo={openVideoInReview}
            onGoClassroom={() => pickSection("classroom")}
            onEditCommitment={() => setProfileFormOpen(true)}
          />
        ) : section === "ask" ? (
          <QuickAskTab
            accessCode={accessCode || undefined}
            sessionToken={sessionToken || undefined}
            studentGrade={data.profile.grade}
            incomingContext={quickAskDraft}
            onConsumedContext={() => setQuickAskDraft(null)}
          />
        ) : section === "video" ? (
          <StudentVideoFeed
            accessCode={accessCode || undefined}
            sessionToken={sessionToken || undefined}
          />
        ) : section === "classroom" ? (
          embeddedCourse ? (
            <LearnerCourse
              key={`shell-course-${embeddedCourse.courseId}-${embeddedCourse.mode ?? "auto"}-${embeddedCourse.nonce ?? 0}`}
              embeddedInStudentShell
              courseId={embeddedCourse.courseId}
              initialLessonId={embeddedCourse.lessonId}
              initialOpenMode={embeddedCourse.mode}
              studentGrade={data.profile.grade}
              accessCode={accessCode || undefined}
              sessionToken={sessionToken || undefined}
              onSession={onSession}
              onBack={closeCourseInsideShell}
              onGoReview={() => {
                closeCourseInsideShell();
                pickSection("review");
              }}
            />
          ) : (
            <StudentClassroomTab
              accessCode={accessCode || undefined}
              sessionToken={sessionToken || undefined}
              data={data}
              missions={missionsInfo}
              courses={coursesToShow}
              enrolledIds={enrolledIds}
              enrolled={enrolled}
              onOpenCourse={openCourseInsideShell}
              onOpenVideo={openVideoInReview}
              forceShowAddCode={joinClassPanelOpen}
              onCloseAddCode={() => setJoinClassPanelOpen(false)}
            />
          )
        ) : (
          <StudentReviewTab
            accessCode={accessCode || undefined}
            sessionToken={sessionToken || undefined}
            currentAlgebraCode={data.profile.currentAlgebraCode}
            currentGeometryCode={data.profile.currentGeometryCode}
            initialVideoId={reviewVideoId}
            onClearInitialVideo={() => setReviewVideoId(null)}
          />
        )}
      </main>
      <aside className={`student-rail-right${profilePanelOpen ? " panel-popover-open" : ""}`} aria-label="Hồ sơ học sinh và công cụ cá nhân">
        <section className="muse-panel" aria-label="Hồ sơ và công cụ học tập">
          <button type="button" className="profile-panel-close" aria-label="Đóng panel hồ sơ" onClick={() => setProfilePanelOpen(false)}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" /></svg></button>
          <div className="muse-profile">
            <TrangNguyenAvatar size={92} name={data.student.name} fallbackInitials="HS" />
            <b className="muse-profile-name">{data.student.name}</b>
            <span className="muse-profile-status" title={`${data.profile.grade ? `Toán ${data.profile.grade}` : "Đã kết nối"}${data.profile.schoolName ? ` · ${data.profile.schoolName}` : ""}`}><i aria-hidden="true" /><span className="muse-profile-status-text">{data.profile.grade ? `Toán ${data.profile.grade}` : "Đã kết nối"}{data.profile.schoolName ? ` · ${data.profile.schoolName}` : ""}</span></span>
            {plusBadge.kind === "plus" ? (
              <span className="student-plus-pill">{plusBadge.text}</span>
            ) : plusBadge.kind === "upgrade" ? (
              <button type="button" className="student-plus-upgrade-pill" onClick={() => openStudentPlusModal()}>
                {plusBadge.text}
              </button>
            ) : null}
            <div className="profile-action-row">
              <button type="button" className="text-button" onClick={() => { setProfilePanelOpen(false); setProfileFormOpen(true); }}>Hồ sơ &amp; mốc bài</button>
              <button type="button" className="text-button" aria-expanded={studentAccountOpen} onClick={() => setStudentAccountOpen((value) => !value)}>Tài khoản</button>
              <StudentFeedbackButton
                targetKind="app"
                contextLabel="Góp ý chung từ menu Tài khoản học sinh"
                accessCode={accessCode || undefined}
                sessionToken={sessionToken || undefined}
              />
            </div>
          </div>
          {studentAccountOpen ? <section className="settings-section account-section" aria-label="Tài khoản của em">
            <h3 className="settings-section-title">Tài khoản</h3>
            <dl className="account-info">
              <div><dt>Họ và tên</dt><dd>{data.student.name}</dd></div>
              <div><dt>Email</dt><dd>{data.student.email ?? "Đăng nhập bằng mã học sinh"}</dd></div>
              {data.student.className ? <div><dt>Lớp</dt><dd>{data.student.className}</dd></div> : null}
              <div><dt>Mật khẩu</dt><dd>{data.student.hasPassword ? "Đã đặt mật khẩu" : "Chưa đặt mật khẩu"}</dd></div>
              <div><dt>Chế độ học</dt><dd>{data.profile.learningMode === "exam_only" ? "Chỉ giải đề (ẩn nhắc việc hàng ngày)" : "Lộ trình đầy đủ"}</dd></div>
            </dl>
            <div className="settings-section" style={{ marginTop: 8 }}>
              <div className="row-actions" style={{ flexWrap: "wrap", gap: 6 }}>
                <button
                  type="button"
                  data-student-mode-btn="exam_only"
                  className={!joinClassPanelOpen && data.profile.learningMode === "exam_only" ? "primary" : "secondary"}
                  aria-pressed={!joinClassPanelOpen && data.profile.learningMode === "exam_only"}
                  disabled={switchLearningMode.isPending}
                  onClick={() => {
                    setJoinClassPanelOpen(false);
                    switchLearningMode.mutate("exam_only");
                  }}
                >
                  Chỉ giải đề (ẩn nhắc việc hàng ngày)
                </button>
                <button
                  type="button"
                  data-student-mode-btn="roadmap"
                  className={!joinClassPanelOpen && data.profile.learningMode !== "exam_only" ? "primary" : "secondary"}
                  aria-pressed={!joinClassPanelOpen && data.profile.learningMode !== "exam_only"}
                  disabled={switchLearningMode.isPending}
                  onClick={() => {
                    setJoinClassPanelOpen(false);
                    switchLearningMode.mutate("roadmap");
                  }}
                >
                  Lộ trình đầy đủ
                </button>
                <button
                  type="button"
                  data-student-mode-btn="join_class"
                  className={joinClassPanelOpen ? "primary" : "secondary"}
                  aria-pressed={joinClassPanelOpen}
                  onClick={() => {
                    const nextOpen = !joinClassPanelOpen;
                    setJoinClassPanelOpen(nextOpen);
                    if (nextOpen) {
                      setEmbeddedCourse(null);
                      setProfilePanelOpen(false);
                      pickSection("classroom");
                    }
                  }}
                >
                  🏫 Nhập mã vào lớp
                </button>
              </div>
            </div>
            {sessionToken ? <>
              <button type="button" className="text-button" onClick={() => setStudentPasswordFormOpen((value) => !value)}>{data.student.hasPassword ? "Đổi mật khẩu" : "Đặt mật khẩu"}</button>
              {studentPasswordFormOpen ? <div className="teacher-panel-result"><PasswordSetForm requireCurrent={data.student.hasPassword} title={data.student.hasPassword ? "Đổi mật khẩu đăng nhập của em." : "Đặt mật khẩu đăng nhập của em."} submitLabel={data.student.hasPassword ? "Đổi mật khẩu" : "Đặt mật khẩu"} cancelLabel="Hủy" busy={changeStudentPassword.isPending} onSubmit={(password, currentPassword) => changeStudentPassword.mutate({ newPassword: password, currentPassword })} onCancel={() => setStudentPasswordFormOpen(false)} /></div> : null}
            </> : <p className="form-note">Đăng nhập bằng email để đổi mật khẩu hoặc xóa tài khoản.</p>}
            <div className="settings-section">
              <button type="button" className="text-button" onClick={onLogout}>Đăng xuất</button>
            </div>
            {sessionToken ? <div className="settings-section settings-section-danger">
              <button type="button" className="text-button danger-text" onClick={() => setDeleteStudentAccountOpen((value) => !value)}>Xóa tài khoản</button>
              {deleteStudentAccountOpen ? <div className="teacher-panel-result delete-account-box" role="alertdialog" aria-label="Xác nhận xóa tài khoản">
                <b>Xóa tài khoản của em?</b>
                <p>Thao tác này không thể hoàn tác.</p>
                <PasswordField label="Mật khẩu hiện tại để xác nhận" value={deleteStudentPassword} onChange={setDeleteStudentPassword} placeholder="Nhập mật khẩu đang dùng" autoComplete="current-password" />
                <div className="form-actions">
                  <button type="button" className="danger" disabled={deleteStudentAccount.isPending} onClick={() => deleteStudentAccount.mutate(deleteStudentPassword)}>{deleteStudentAccount.isPending ? "Đang xóa…" : "Xóa tài khoản"}</button>
                  <button type="button" className="secondary" onClick={() => setDeleteStudentAccountOpen(false)}>Hủy</button>
                </div>
              </div> : null}
            </div> : null}
          </section> : null}

          <div className="muse-pillbar" role="group" aria-label="Công cụ trong hồ sơ">
            <button type="button" className={railPanel === "activity" ? "active" : ""} onClick={() => setRailPanel("activity")}>
              <span aria-hidden="true">📊</span><span className="muse-pill-label">Hoạt động</span>
            </button>
            <button type="button" className={railPanel === "scan" ? "active" : ""} onClick={() => setRailPanel("scan")}>
              <span aria-hidden="true">📸</span><span className="muse-pill-label">Quét giấy</span>
            </button>
            <button type="button" className={railPanel === "push" ? "active" : ""} onClick={() => setRailPanel("push")}>
              <span aria-hidden="true">🔔</span><span className="muse-pill-label">Nhắc học</span>
            </button>
            <button type="button" className={railPanel === "appearance" ? "active" : ""} onClick={() => setRailPanel("appearance")}>
              <span aria-hidden="true">🎨</span><span className="muse-pill-label">Giao diện</span>
            </button>
          </div>

          {railPanel === "scan" ? (
            <div className="rail-tool-pane">
              <PaperScanPanel accessCode={accessCode || undefined} sessionToken={sessionToken || undefined} />
            </div>
          ) : railPanel === "push" ? (
            <div className="rail-tool-pane">
              <StudentPushSettings accessCode={accessCode || undefined} sessionToken={sessionToken || undefined} />
            </div>
          ) : railPanel === "appearance" ? (
            <div className="appearance-section" role="region" aria-label="Sáng/Tối và Họ màu">
              <div className="rail-theme-toggle-row">
                <span>Chế độ hiển thị</span>
                <ThemeToggle />
              </div>
              <ColorThemePicker />
            </div>
          ) : (
            <div className="muse-feed">
              <h3 className="muse-today-heading">Điểm gần đây</h3>
              {recentScoresRail.length > 0 ? recentScoresRail.map((sc) => (
                <div key={`${sc.source}-${sc.id}`} className="muse-feed-card static">
                  <span className="muse-tick done" aria-hidden="true">✓</span>
                  <span className="muse-feed-copy">
                    <b>{sc.testName}</b>
                    <small className="muse-feed-desc">Điểm {String(sc.score).replace(".", ",")}/{String(sc.maxScore).replace(".", ",")} · {sc.source}</small>
                  </span>
                </div>
              )) : <p className="rail-empty muse-feed-empty">Chưa có bài chấm nào — làm bài đầu tiên ở mục Hôm nay nhé.</p>}

              {savedVideosList.length > 0 ? <>
                <h3 className="muse-today-heading">Video đã lưu</h3>
                {savedVideosList.slice(0, 5).map((v) => (
                  <button key={v.id} type="button" className="muse-feed-card" onClick={() => { openVideoInReview(v.id); setProfilePanelOpen(false); }}>
                    <span className="muse-tick" aria-hidden="true">▶</span>
                    <span className="muse-feed-copy">
                      <b>{typeof v.title === "string" && (v.title.includes("$") || v.title.includes("\\")) ? <MathText>{v.title}</MathText> : v.title}</b>
                      <small className="muse-feed-meta">♥ {v.likeCount}</small>
                    </span>
                  </button>
                ))}
              </> : null}
            </div>
          )}
        </section>
      </aside>
    </div>
    <BottomNav
      tabs={navItems.map((item) => ({
        key: item.key,
        label: item.key === "today" ? "Hôm nay" : item.key === "ask" ? "Hỏi liền" : item.key === "video" ? "Video" : item.key === "classroom" ? "Trên lớp" : "Ôn tập",
        icon: item.icon,
        badge: item.badge,
        active: section === item.key,
        onSelect: () => {
          if (item.key !== "review") setReviewVideoId(null);
          pickSection(item.key);
        },
      }))}
    />
    {profilePanelOpen ? <div className="profile-popover-backdrop" aria-hidden="true" onClick={() => setProfilePanelOpen(false)} /> : null}
    {needsCommitment ? (
      <StudentCommitmentGate
        profile={data.profile}
        studentName={data.student.name}
        accessCode={accessCode || undefined}
        sessionToken={sessionToken || undefined}
        mode="mandatory"
        onDone={handleCommitmentDone}
      />
    ) : profileFormOpen ? (
      <StudentCommitmentGate
        profile={data.profile}
        studentName={data.student.name}
        accessCode={accessCode || undefined}
        sessionToken={sessionToken || undefined}
        mode="edit"
        onDone={() => setProfileFormOpen(false)}
      />
    ) : (() => {
      const activeTermKey = getNearestSchoolExamTerm(data.profile.grade || "11").termKey;
      const needsOneTimeExamDate =
        !entitlements?.skipMandatoryExamDate && data.profile.examDateConfirmedTerm !== activeTermKey;
      return needsOneTimeExamDate ? (
        <StudentExamDateModal
          open
          mandatory
          grade={data.profile.grade || "11"}
          schoolName={data.profile.schoolName}
          initialExamKind={data.profile.upcomingExamKind}
          initialExamDate={data.profile.upcomingExamDate}
          accessCode={accessCode || undefined}
          sessionToken={sessionToken || undefined}
          onDone={() => {}}
        />
      ) : null;
    })()}
    <StudentPlusModal sessionToken={sessionToken || undefined} accessCode={accessCode || undefined} />
    <CasioDrawer />
  </div>;
}

// AiSettingsView đã tách sang ./AiSettingsView.tsx (lazy-loaded)

// Thẻ khóa học đang bán ở đầu tab Lớp học (chỉ chủ sở hữu) — số liệu
// thật: khóa học đã xuất bản + có giá; số đơn lấy từ listOrders (cùng
// query key "orders" với OrdersView nên dùng chung cache, khớp đơn với
// khóa bằng courseId). Chưa có khóa nào đang bán thì thẻ chỉ còn 1 dòng
// + nút đi tới Khóa học, không chiếm chỗ.
function SalesCard({ courses, onOpenSales }: { courses: { id: number; title: string; priceVnd: number; status: string }[]; onOpenSales: () => void }) {
  const orders = useQuery({ queryKey: ["orders"], queryFn: () => api.listOrders({}) });
  const onSale = courses.filter((course) => course.status === "published" && course.priceVnd > 0);
  if (onSale.length === 0) return <section className="sales-card sales-card-empty" aria-label="Khóa học đang bán"><p><b>Chưa có khóa học nào đang bán.</b><span>Xuất bản khóa học có giá để mở bán.</span></p><button type="button" className="secondary" onClick={onOpenSales}>Mở Bán khóa học / Thanh toán →</button></section>;
  const list = orders.data?.orders ?? [];
  return <section className="sales-card" aria-label="Khóa học đang bán">
    <header><div><span>Đang mở bán</span><h2>Khóa học đang bán</h2></div><button type="button" className="secondary" onClick={() => { try { sessionStorage.setItem("ht-billing-initial-tab", "course_orders"); window.dispatchEvent(new CustomEvent("ht-open-billing-tab", { detail: "course_orders" })); } catch {} onOpenSales(); }}>Quản lý đơn →</button></header>
    <div className="sales-card-rows">{onSale.map((course) => {
      const courseOrders = list.filter((order) => order.courseId === course.id);
      const paidCnt = courseOrders.filter((order) => order.status === "paid").length;
      const claimedCnt = courseOrders.filter((order) => order.status === "pending" && Boolean(order.claimedPaidAt)).length;
      const qrPreviewCnt = courseOrders.filter((order) => order.status === "pending" && !order.claimedPaidAt).length;
      const expiredCnt = courseOrders.filter((order) => order.status === "expired").length;
      return <div key={course.id} className="sales-card-row"><div><b><MathText>{course.title}</MathText></b><small>{orders.isPending ? "Đang tải số đơn…" : orders.error ? "Không tải được số đơn" : `${paidCnt} đã thu${claimedCnt > 0 ? ` · ${claimedCnt} báo đã chuyển` : ""}${qrPreviewCnt > 0 ? ` · ${qrPreviewCnt} lượt xem QR` : ""}${expiredCnt > 0 ? ` · ${expiredCnt} hết hạn` : ""}`}</small></div><strong>{money.format(course.priceVnd)}</strong></div>;
    })}</div>
  </section>;
}

function OrdersView({ paymentInstructions }: { paymentInstructions: string }) {
  const queryClient = useQueryClient();
  const orders = useQuery({ queryKey: ["orders"], queryFn: () => api.listOrders({}) });
  const bank = useQuery({ queryKey: ["bank-settings"], queryFn: () => api.getBankSettings({}) });
  const [instructions, setInstructions] = useState(paymentInstructions);
  const [bankName, setBankName] = useState("");
  const [bankBin, setBankBin] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountHolder, setAccountHolder] = useState("");
  const [bankLoaded, setBankLoaded] = useState(false);
  useEffect(() => {
    if (bank.data && !bankLoaded) {
      setBankName(bank.data.bankName); setBankBin(bank.data.bankBin);
      setAccountNumber(bank.data.accountNumber); setAccountHolder(bank.data.accountHolder);
      setBankLoaded(true);
    }
  }, [bank.data, bankLoaded]);
  const saveInstructions = useMutation({ mutationFn: () => api.savePaymentInstructions({ paymentInstructions: instructions, bankName, bankBin, accountNumber, accountHolder }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["workspace"] }); queryClient.invalidateQueries({ queryKey: ["bank-settings"] }); toast.success("Đã lưu thông tin thanh toán", "Học sinh và giáo viên sẽ chuyển khoản vào tài khoản này."); }, onError: (error) => toast.fromError(error, "Không lưu được thông tin thanh toán") });
  const markPaid = useMutation({ mutationFn: (id: number) => api.markOrderPaid({ id }), onSuccess: (result) => { queryClient.invalidateQueries({ queryKey: ["orders"] }); queryClient.invalidateQueries({ queryKey: ["workspace"] }); toast.success("Đã xác nhận thanh toán", result.activationCode ? `Mã kích hoạt đã cấp và gửi về email học sinh: ${result.activationCode}` : "Đơn đăng ký đã chuyển sang trạng thái đã thanh toán."); }, onError: (error) => toast.fromError(error, "Không xác nhận được thanh toán") });
  const [copied, setCopied] = useState("");
  const copyText = async (text: string, key: string) => {
    if (!text) return;
    try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(""), 2500); return; }
    catch { /* Clipboard bị chặn — chép tay từ màn hình */ }
    toast.info("Chưa sao chép tự động được", "Hãy bấm vào mã, chọn hết và sao chép bằng tay.");
  };

  const bankSettingsNode = (
    <form className="payment-settings" onSubmit={(event) => { event.preventDefault(); saveInstructions.mutate(); }}>
      <h2>Tài khoản ngân hàng nhận tiền</h2>
      <p className="gate-note">Chỉ lưu số tài khoản và tên chủ tài khoản — <b>không bao giờ</b> nhập mật khẩu hay mã OTP ngân hàng vào đây.</p>
      {bank.isPending ? <p className="loading">Đang tải thông tin ngân hàng…</p> : bank.error ? <p className="error">{String(bank.error)}</p> : <>
        <Field label="Ngân hàng"><select value={bankBin} onChange={(e) => { const bin = e.target.value; setBankBin(bin); const found = bank.data?.banks.find((b) => b.bin === bin); setBankName(found?.name ?? ""); }}><option value="">— Chưa chọn —</option>{bank.data?.banks.map((b) => <option key={b.bin} value={b.bin}>{b.name}</option>)}</select></Field>
        <Field label="Số tài khoản"><input value={accountNumber} onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ""))} inputMode="numeric" autoComplete="off" placeholder="Ví dụ: 0123456789" /></Field>
        <Field label="Tên chủ tài khoản"><input value={accountHolder} onChange={(e) => setAccountHolder(e.target.value)} autoComplete="off" placeholder="Ví dụ: NGUYEN VAN A" /></Field>
        <Field label="Hướng dẫn thanh toán gửi cho học sinh"><textarea rows={3} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Ví dụ: Nội dung chuyển khoản, thời hạn xác nhận…" /></Field>
        <button className="secondary" disabled={saveInstructions.isPending}>Lưu thông tin thanh toán</button>
        <div className="sepay-status">
          <b>Thanh toán tự động (SePay): {bank.data?.sepayConfigured ? "đã kết nối" : "chưa kết nối"}</b>
          {bank.data?.sepayConfigured
            ? <><p>Tiền vào đúng tài khoản + đúng mã đơn sẽ tự kích hoạt Học sinh Plus, cộng lượt Trộn đề hoặc cấp mã Khóa học.</p><p>URL webhook: <code>{bank.data?.webhookUrl ?? ""}</code> <button type="button" className="secondary" onClick={() => copyText(bank.data?.webhookUrl ?? "", "webhook")}>{copied === "webhook" ? "Đã sao chép" : "Sao chép"}</button></p></>
            : <p><b>Thanh toán tự động đang tắt.</b> Đơn mua sẽ được xác nhận thủ công sau khi đối chiếu tiền vào tài khoản.</p>}
        </div>
      </>}
    </form>
  );

  const [showQrDraftPreviewsV37, setShowQrDraftPreviewsV37] = useState(false);
  const [pruningDraftsV37, setPruningDraftsV37] = useState(false);
  const allCourseOrdersV37 = orders.data?.orders ?? [];
  const realOrClaimedOrdersV37 = allCourseOrdersV37.filter((o) => o.status === "paid" || (o.status === "pending" && Boolean(o.claimedPaidAt)));
  const activeQrDraftCountV37 = allCourseOrdersV37.filter((o) => o.status === "pending" && !o.claimedPaidAt).length;
  const expiredOrderCountV37 = allCourseOrdersV37.filter((o) => o.status === "expired").length;
  const hiddenNonClaimedCountV37 = allCourseOrdersV37.length - realOrClaimedOrdersV37.length;
  const visibleCourseOrdersV37 = showQrDraftPreviewsV37 ? allCourseOrdersV37 : realOrClaimedOrdersV37;

  const pruneQrDraftsNowV37 = async () => {
    if (!window.confirm(`Đánh dấu hết hạn ${activeQrDraftCountV37} lượt chỉ mới mở xem mã VietQR (chưa chuyển khoản)? Mọi đơn đã thanh toán và dấu vết sổ cái được giữ nguyên.`)) return;
    setPruningDraftsV37(true);
    try {
      const tk = getTeacherToken();
      const res = await fetch("/api/docx-shuffle/admin/cms/prune-draft-orders", {
        method: "POST",
        credentials: "include",
        headers: {
          "content-type": "application/json",
          "x-requested-with": "XMLHttpRequest",
          ...(tk ? { Authorization: `Bearer ${tk}` } : {}),
        },
        body: "{}",
      });
      const data = (await res.json().catch(() => ({}))) as { deletedCount?: number; expiredCount?: number };
      await queryClient.invalidateQueries({ queryKey: ["orders"] });
      await queryClient.invalidateQueries({ queryKey: ["workspace"] });
      toast.success("Đã chốt hết hạn QR nháp", `Đã chuyển ${data.expiredCount ?? data.deletedCount ?? activeQrDraftCountV37} đơn QR xem thử sang trạng thái hết hạn.`);
    } catch (err) {
      toast.fromError(err, "Không thể chốt hết hạn QR nháp");
    } finally {
      setPruningDraftsV37(false);
    }
  };

  const courseOrdersNode = orders.isPending
    ? <div className="loading">Đang tải đơn khóa học…</div>
    : <>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "12px 16px", marginBottom: 12, borderRadius: 12, background: "#f0fdf4", border: "1px solid #86efac", color: "#14532d", fontSize: 13.5 }}>
          <div style={{ flex: "1 1 360px" }}>
            <b>⚡ Mở khóa tự động 100% qua SePay (~3 giây):</b> Khi học sinh quét VietQR chuyển khoản thật, SePay tự động gạch nợ, mở khóa gói học và gửi Email biên lai — <b>thầy không cần bấm duyệt tay</b>.
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <button type="button" className="secondary" onClick={() => setShowQrDraftPreviewsV37((v) => !v)}>
              {showQrDraftPreviewsV37 ? `Ẩn đơn QR nháp & hết hạn (${hiddenNonClaimedCountV37})` : `Xem cả QR nháp (${activeQrDraftCountV37}) & hết hạn (${expiredOrderCountV37})`}
            </button>
            {activeQrDraftCountV37 > 0 ? (
              <button type="button" className="secondary" disabled={pruningDraftsV37} onClick={() => { void pruneQrDraftsNowV37(); }}>
                {pruningDraftsV37 ? "Đang xử lý…" : `🧹 Chốt hết hạn ${activeQrDraftCountV37} QR nháp`}
              </button>
            ) : null}
          </div>
        </div>
        {visibleCourseOrdersV37.length
          ? <div className="order-list">{visibleCourseOrdersV37.map((orderItem) => <article key={orderItem.id}><div><span>#{orderItem.id} · {new Date(orderItem.createdAt).toLocaleDateString("vi-VN")}{orderItem.orderCode ? ` · Mã đơn ${orderItem.orderCode}` : ""}</span><h3>{orderItem.learnerName}</h3><p>{orderItem.learnerEmail}</p>{orderItem.status === "expired" ? <small style={{ color: "#64748b", fontWeight: 700 }}>⏱️ Đã hết hạn thanh toán{orderItem.expiredAt ? ` lúc ${new Date(orderItem.expiredAt).toLocaleString("vi-VN")}` : ""}</small> : orderItem.status === "pending" ? (orderItem.claimedPaidAt ? <small style={{ color: "#b45309", fontWeight: 700 }}>🔔 Học sinh báo đã chuyển lúc {new Date(orderItem.claimedPaidAt).toLocaleString("vi-VN")}</small> : <small style={{ opacity: 0.78 }}>👁️ Mới mở xem mã QR · Chưa chuyển khoản (SePay tự duyệt khi tiền vào)</small>) : null}{orderItem.activationCode ? <p>Mã kích hoạt: <code>{orderItem.activationCode}</code> <button type="button" className="secondary" onClick={() => copyText(orderItem.activationCode ?? "", `code-${orderItem.id}`)}>{copied === `code-${orderItem.id}` ? "Đã sao chép" : "Sao chép"}</button></p> : null}</div><div><b><MathText>{orderItem.courseTitle}</MathText></b><strong>{money.format(orderItem.amountVnd)}</strong></div><div>{orderItem.status === "paid" ? <span className="paid">Đã thanh toán{orderItem.paidVia === "sepay" ? " · tự động (SePay)" : " · duyệt thu tiền mặt"}</span> : orderItem.status === "expired" ? <span className="status-pill" style={{ background: "#f1f5f9", color: "#475569" }}>Hết hạn</span> : <button type="button" className="secondary" disabled={markPaid.isPending} onClick={() => { if (window.confirm(`Chỉ dùng khi thu tiền mặt trực tiếp cho đơn ${orderItem.orderCode || "#" + orderItem.id} (chuyển khoản ngân hàng đã có SePay tự động mở khóa). Xác nhận cấp quyền học?`)) { markPaid.mutate(orderItem.id); } }}>Duyệt thu tiền mặt</button>}</div></article>)}</div>
          : <div className="inline-empty"><b>{hiddenNonClaimedCountV37 > 0 ? `Chưa có đơn chuyển khoản mới (đang ẩn ${activeQrDraftCountV37} lượt xem QR và ${expiredOrderCountV37} đơn hết hạn).` : "Chưa có đơn đăng ký khóa học."}</b><span>Khi học sinh chuyển khoản qua VietQR, đơn đã thanh toán sẽ tự động xuất hiện tại đây.</span></div>}
      </>;

  return <section className="orders">
    <header className="section-head">
      <div><span className="step-no">03</span><h1>Trung tâm Quản trị Thu phí &amp; Thanh toán</h1></div>
      <p>Quản lý tập trung Học sinh Plus, Trộn đề Giáo viên, Đơn Khóa học và cổng SePay tự động trên một nguồn dữ liệu duy nhất.</p>
    </header>
    <BillingAdminCenter
      courseOrdersNode={courseOrdersNode}
      bankSettingsNode={bankSettingsNode}
      courseOrdersCount={realOrClaimedOrdersV37.length}
    />
  </section>;
}

function Catalog({ courses, onOpen, ownerPreview, compact = false, enrolledIds }: { courses: CourseSummary[]; onOpen: (id: number) => void; ownerPreview: boolean; compact?: boolean; enrolledIds?: Set<number> }) {
  const compliance = usePublicComplianceConfig();
  const hideSalesUi = (compliance.data?.commerceMode ?? "review") === "hidden" || compliance.data?.enableCourseSales === false;
  const visible = ownerPreview ? courses : courses.filter((course) => course.status === "published" && (course.lessonCount > 0 || enrolledIds?.has(course.id)) && (!hideSalesUi || course.priceVnd === 0 || enrolledIds?.has(course.id)));
  // App native (Capacitor) hoặc chế độ HIDDEN: ẩn giá và đường dẫn mua khóa học trả phí.
  const native = isNativeApp() || hideSalesUi;
  return <section id={compact ? undefined : "khoa-hoc"} className={compact ? "catalog compact" : "catalog"}><header className="catalog-head"><span>{compact ? "Kho bài học" : "Khóa học"}</span><h1>{compact ? <>Chọn bài để học tiếp.</> : <>Toán rõ bản chất. Luyện đến khi chắc.</>}</h1><p>Video bài giảng, bài tập chấm ngay và lời giải đi thẳng vào cách nghĩ.</p></header>{visible.length ? <div className="catalog-list">{visible.map((course, index) => { const isExamOrTripwire = course.productKind === "tripwire_pack" || course.productKind === "exam_pack" || /10\+10|2\+2|vé học.*7 ngày|gói khởi động/i.test(course.title); const finishing = !isExamOrTripwire && course.status === "published" && course.videoLessonCount > 0 && course.videoLessonCount < course.lessonCount; const opened = enrolledIds?.has(course.id) ?? false; const lessonMeta = isExamOrTripwire ? (course.productKind === "tripwire_pack" ? "Vé trải nghiệm 7 ngày theo mục tiêu" : "Gói luyện đề thực chiến") : [course.lessonCount > 0 ? `${course.lessonCount} bài${course.videoLessonCount > 0 ? ` (${course.videoLessonCount} bài có video)` : ""}` : "", course.questionCount > 0 ? `${course.questionCount} câu hỏi` : ""].filter(Boolean).join(" · "); return <article className="catalog-course" key={course.id}><button type="button" className="catalog-course-main" onClick={() => onOpen(course.id)}><span className="catalog-index">0{index + 1}</span><div><span>{normalizePublicText(course.grade)}{course.status === "draft" ? " · Bản xem trước" : ""}{finishing ? ` · Đang xây dựng — ${course.videoLessonCount}/${course.lessonCount} bài có video` : ""}{opened ? " · Đã mở khóa" : ""}</span><h2>{normalizePublicText(course.title)}</h2><p>{course.description || "Khóa học có video bài giảng và bài tập tự chấm."}</p><div className="course-meta">{native ? null : <b>{course.priceVnd ? money.format(course.priceVnd) : "Miễn phí"}</b>}<span>{lessonMeta}{!hideSalesUi && course.priceVnd > 0 && !opened ? `${lessonMeta ? " · " : ""}Mở khóa tự động qua VietQR` : ""}</span></div></div><i aria-hidden="true">→</i></button>{native ? null : <a className="refund-link catalog-refund-link" href="/chinh-sach/hoan-tien-huy-goi" onClick={(e) => handleSpaAnchorClick(e, "/chinh-sach/hoan-tien-huy-goi")}>Xem Chính sách hoàn tiền trước khi mua.</a>}</article>; })}</div> : <div className="public-empty"><div aria-hidden="true">x²</div><h2>Khóa học đầu tiên đang được chuẩn bị.</h2><p>Vui lòng quay lại sau.</p></div>}</section>;
}

// ===== Mặt tiền công khai =====
// Nội dung động từ getSiteContent: khối chữ (hero/giới thiệu/khóa học),
// tin đã duyệt và số liệu tự đếm. Chủ sở hữu xem trước (editable) thì
// nhấp đúp sửa khối tại chỗ + panel quản trị mặt tiền ở cuối trang.
// Không còn nhóm nút đăng nhập dưới giới thiệu (trùng header — Alpha
// 13/12): đăng nhập/đăng ký chỉ ở header, mở màn chọn học sinh/giáo viên;
// giáo viên tự đăng ký dịch vụ cơ bản ở mục riêng trên mặt tiền.
function Storefront({ onOpen, onLogin, onLibrary, onCasioLab, editable = false, accessCode, sessionToken, onClaimedSession }: { courses?: CourseSummary[]; onOpen?: (id: number) => void; onLogin?: (intent: AuthIntent) => void; onLibrary?: () => void; onCasioLab?: () => void; editable?: boolean; accessCode?: string; sessionToken?: string; onClaimedSession?: (token: string, courseId: number) => void }) {
  const compliance = usePublicComplianceConfig();
  const hideSalesUi = (compliance.data?.commerceMode ?? "review") === "hidden";
  const hideCourseSales = hideSalesUi || compliance.data?.enableCourseSales === false;
  const native = isNativeApp() || hideCourseSales;
  const site = useSiteContent();
  const blocks = site.data?.blocks;
  const stats = site.data?.stats;
  const news = site.data?.news ?? [];
  const format = (value: number) => value.toLocaleString("vi-VN");
  const statCards = stats ? [
    { value: stats.examCount, labelKey: "statExamLabel" as SiteBlockKey },
    { value: stats.questionCount, labelKey: "statQuestionLabel" as SiteBlockKey },
    { value: stats.bankQuestionCount, labelKey: "statBankLabel" as SiteBlockKey },
    { value: stats.videoCount, labelKey: "statVideoLabel" as SiteBlockKey },
    { value: stats.courseCount, labelKey: "statCourseLabel" as SiteBlockKey },
    { value: stats.graduationExamCount, labelKey: "statGraduationLabel" as SiteBlockKey },
    { value: stats.vactExamCount, labelKey: "statVactLabel" as SiteBlockKey },
    { value: stats.hscaExamCount ?? 0, labelKey: "statHscaLabel" as SiteBlockKey },
  ].filter((item) => editable || item.value > 0) : [];
  const featureKeys = [["feature1Title", "feature1Text"], ["feature2Title", "feature2Text"], ["feature3Title", "feature3Text"]] as Array<[SiteBlockKey, SiteBlockKey]>;
  const stepKeys = [["step1Title", "step1Text"], ["step2Title", "step2Text"], ["step3Title", "step3Text"], ["step4Title", "step4Text"]] as Array<[SiteBlockKey, SiteBlockKey]>;
  const dynamicExamCards = parseExamCardsFromBlocks(blocks);
  return <>
    {editable ? (
      <SiteSection sectionKey="heroSection" label="Giới thiệu đầu trang" blocks={blocks} editable={editable} className="storefront-hero">
        <EditableSiteBlock blockKey="heroTag" blocks={blocks} editable={editable} as="span" className="storefront-tag" />
        <EditableSiteBlock blockKey="heroTitle" blocks={blocks} editable={editable} as="h1" />
        <EditableSiteBlock blockKey="heroIntro" blocks={blocks} editable={editable} as="p" />
      </SiteSection>
    ) : null}
    <StorefrontShowcase
      accessCode={accessCode}
      sessionToken={sessionToken}
      ownerPreview={editable}
      onOpenCourse={onOpen}
      onClaimedSession={onClaimedSession}
    />
    <SiteSection sectionKey="examSection" label="Kỳ thi sắp tới" blocks={blocks} editable={editable} className="storefront-exam-wrap">
      <ExamCountdown titleNode={<EditableSiteBlock blockKey="examTitle" blocks={blocks} editable={editable} as="span" multiline={false} />} cards={dynamicExamCards} editable={editable} />
    </SiteSection>
    {(news.length > 0 || editable) ? (
      <SiteSection sectionKey="newsSection" label="Tin tức thi cử" blocks={blocks} editable={editable} className="storefront-news" ariaLabel="Tin tức">
        <EditableSiteBlock blockKey="newsTitle" blocks={blocks} editable={editable} as="h2" />
        {news.length ? <div className="storefront-news-list">
          {news.map((item) => <article key={item.id} className="storefront-news-card">
            <h3>{typeof item.title === "string" && (item.title.includes("$") || item.title.includes("\\")) ? <MathText>{item.title}</MathText> : item.title}</h3>
            {item.body ? <p>{item.body}</p> : null}
            <small>
              {item.source ? <>Nguồn: {item.sourceUrl ? <a href={item.sourceUrl} target="_blank" rel="noreferrer">{item.source}</a> : item.source}</> : item.sourceUrl ? <a href={item.sourceUrl} target="_blank" rel="noreferrer">{item.sourceUrl}</a> : null}
              {formatSiteDate(item.publishedAt) ? `${item.source || item.sourceUrl ? " · " : ""}${formatSiteDate(item.publishedAt)}` : ""}
            </small>
          </article>)}
        </div> : <EditableSiteBlock blockKey="newsEmpty" blocks={blocks} editable={editable} as="p" className="storefront-news-empty" />}
      </SiteSection>
    ) : null}
{/* showroom-v2-top-placed */}
    <SiteSection sectionKey="featuresSection" label="Thẻ tính năng" blocks={blocks} editable={editable} className="storefront-features">
      <div className="storefront-points">
        {featureKeys.map(([titleKey, textKey]) => <article key={titleKey}><EditableSiteBlock blockKey={titleKey} blocks={blocks} editable={editable} as="span" className="storefront-point-title" /><EditableSiteBlock blockKey={textKey} blocks={blocks} editable={editable} as="p" /></article>)}
      </div>
    </SiteSection>
    <StorefrontCasioShowcase onOpenCasioLab={onCasioLab} />
    <SiteSection sectionKey="librarySection" label="Thư viện đề thi" blocks={blocks} editable={editable} id="thu-vien-de-thi" className="library-stats" ariaLabel="Thư viện đề thi">
      <EditableSiteBlock blockKey="libraryTitle" blocks={blocks} editable={editable} as="h2" />
      <EditableSiteBlock blockKey="introInfo" blocks={blocks} editable={editable} as="p" className="storefront-block-text" />
      {statCards.length ? <div className="library-stats-grid">
          {statCards.map((card) => <article key={card.labelKey} className="library-stats-card">
            <span className="library-stats-num">{format(card.value)}</span>
            <EditableSiteBlock blockKey={card.labelKey} blocks={blocks} editable={editable} as="span" className="library-stats-label" />
          </article>)}
        </div> : <LibraryStats />}
      {onLogin ? <div><button type="button" className="secondary" onClick={() => (onLibrary ? onLibrary() : onLogin("login"))}><EditableSiteBlock blockKey="libraryButton" blocks={blocks} editable={editable} as="span" /></button></div> : null}
    </SiteSection>
    {(native || !editable) ? null : <SiteSection sectionKey="howSection" label="Mua khóa học 4 bước" blocks={blocks} editable={editable} className="storefront-how" ariaLabel="Hướng dẫn mua khóa học bằng mã kích hoạt">
      <EditableSiteBlock blockKey="howTitle" blocks={blocks} editable={editable} as="h2" />
      <ol className="storefront-steps">
        {stepKeys.map(([titleKey, textKey]) => <li key={titleKey}><EditableSiteBlock blockKey={titleKey} blocks={blocks} editable={editable} as="span" className="storefront-step-title" /><EditableSiteBlock blockKey={textKey} blocks={blocks} editable={editable} as="span" className="storefront-step-text" /></li>)}
      </ol>
      <p className="gate-note"><a href="/chinh-sach/hoan-tien-huy-goi" onClick={(e) => handleSpaAnchorClick(e, "/chinh-sach/hoan-tien-huy-goi")}><EditableSiteBlock blockKey="refundLinkText" blocks={blocks} editable={editable} as="span" /></a></p>
    </SiteSection>}
    <SiteSection sectionKey="teacherRegisterSection" label="Giáo viên tự đăng ký — dịch vụ cơ bản" blocks={blocks} editable={editable} className="storefront-how" ariaLabel="Giáo viên tự đăng ký dịch vụ cơ bản">
      <EditableSiteBlock blockKey="teacherRegisterTitle" blocks={blocks} editable={editable} as="h2" multiline={false} />
      <EditableSiteBlock blockKey="teacherRegisterIntro" blocks={blocks} editable={editable} as="p" className="storefront-block-text" />
      <div className="row-actions">
        <a className="primary teacher-register-login-link" href="/?teacher-register=1" onClick={(e) => handleSpaAnchorClick(e, "/?teacher-register=1")}>
          <EditableSiteBlock blockKey="teacherRegisterBtn" blocks={blocks} editable={editable} as="span" multiline={false} showToggle={false} />
        </a>
        <a className="text-button" href="/?teacher-login=1" onClick={(e) => handleSpaAnchorClick(e, "/?teacher-login=1")}>
          <EditableSiteBlock blockKey="teacherLoginBtn" blocks={blocks} editable={editable} as="span" multiline={false} showToggle={false} />
        </a>
      </div>
    </SiteSection>
    {editable ? <SiteAdminPanel blocks={blocks} /> : null}
  </>;
}

// Thông tin khóa học chuyển sang trang Khóa học riêng (mặt tiền không còn
// danh sách khóa — header đã có Khóa học, Alpha 13/12).
function CourseInfoBlock({ editable = false }: { editable?: boolean }) {
  const site = useSiteContent();
  return <EditableSiteBlock blockKey="courseInfo" blocks={site.data?.blocks} editable={editable} as="p" className="storefront-block-text storefront-course-info" />;
}

function EyeIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.8 12S6.2 5.8 12 5.8 21.2 12 21.2 12 17.8 18.2 12 18.2 2.8 12 2.8 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.8 12S6.2 5.8 12 5.8 21.2 12 21.2 12 17.8 18.2 12 18.2 2.8 12 2.8 12z" />
      <circle cx="12" cy="12" r="3" />
      <path d="M3 3l18 18" />
    </svg>
  );
}

// ===== Đăng nhập giáo viên ngoài + chủ sở hữu (đa giáo viên, Giai đoạn 1) =====
// Tab "Giáo viên" trong cổng đăng nhập chung: nhập email rồi rẽ nhánh —
// đúng email chủ sở hữu (OWNER_EMAIL, lấy từ máy chủ qua getOwnerLoginEmail)
// thì hiện ô mật khẩu và đăng nhập bằng /owner/login như panel cũ (session
// cookie owner, tải lại workspace); email khác thì gửi mã OTP giáo viên.
// Panel đăng nhập riêng bên dưới trang chính đã bỏ (02/12/2026).
function OwnerPasswordLoginForm({ email, onUseOtherEmail }: { email: string; onUseOtherEmail: () => void }) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<"login" | "setup">("login");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [setupPassword, setSetupPassword] = useState("");
  const [setupConfirm, setSetupConfirm] = useState("");
  const [setupError, setSetupError] = useState("");
  const [setupBusy, setSetupBusy] = useState(false);
  const [setupDone, setSetupDone] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showSetupPassword, setShowSetupPassword] = useState(false);
  const [showSetupConfirm, setShowSetupConfirm] = useState(false);
  const [ownerCapsLock, setOwnerCapsLock] = useState(false);

  const login = async (event: FormEvent) => {
    event.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/owner/login", {
        method: "POST",
        headers: { "content-type": "application/json", "x-requested-with": "XMLHttpRequest" },
        body: JSON.stringify({ password }),
        credentials: "same-origin",
      });
      const data = await res.json().catch(() => ({})) as { error?: unknown };
      if (res.ok) {
        setPassword("");
        await queryClient.invalidateQueries({ queryKey: ["workspace"] });
        toast.success("Đăng nhập thành công", "Chào thầy — trang quản trị đang mở."); try { const postRedirect = window.sessionStorage.getItem("ht-post-auth-redirect"); if (postRedirect) { window.sessionStorage.removeItem("ht-post-auth-redirect"); window.location.href = postRedirect; } } catch {}
        return;
      }
      const message = typeof data?.error === "string" ? data.error : "Đăng nhập chưa thành công.";
      if (message.includes("chưa đặt mật khẩu")) {
        setMode("setup");
        setSetupDone(false);
        setSetupError("");
        // Điền sẵn mật khẩu vừa gõ vào ô "Mật khẩu mới" — lần đầu chỉ cần gõ thêm 1 lần xác nhận.
        setSetupPassword(password);
        setSetupConfirm("");
      } else {
        setError(message);
      }
    } catch {
      setError("Không kết nối được tới máy chủ — thử lại sau.");
    } finally {
      setBusy(false);
    }
  };

  const setup = async (event: FormEvent) => {
    event.preventDefault();
    if (setupBusy) return;
    if (setupPassword.length < 8) { setSetupError("Mật khẩu phải từ 8 ký tự trở lên."); return; }
    if (setupPassword !== setupConfirm) { setSetupError("Hai lần nhập mật khẩu chưa khớp."); return; }
    setSetupBusy(true);
    setSetupError("");
    try {
      const res = await fetch("/owner/setup", {
        method: "POST",
        headers: { "content-type": "application/json", "x-requested-with": "XMLHttpRequest" },
        body: JSON.stringify({ password: setupPassword }),
        credentials: "same-origin",
      });
      const data = await res.json().catch(() => ({})) as { error?: unknown };
      if (res.ok) {
        setPassword(setupPassword);
        setSetupPassword("");
        setSetupConfirm("");
        setSetupDone(true);
        setMode("login");
        toast.success("Đã đặt mật khẩu owner", "Đăng nhập ngay bên dưới để vào trang quản trị.");
        return;
      }
      if (res.status === 409) {
        setMode("login");
        setError("Tài khoản owner đã có mật khẩu — đăng nhập bằng mật khẩu đó.");
        return;
      }
      setSetupError(typeof data?.error === "string" ? data.error : "Không đặt được mật khẩu.");
    } catch {
      setSetupError("Không kết nối được tới máy chủ — thử lại sau.");
    } finally {
      setSetupBusy(false);
    }
  };

  return mode === "login" ? <form onSubmit={login}>
    <small className="gate-note">Email {email} là tài khoản chủ sở hữu — đăng nhập bằng mật khẩu owner.</small>
    <Field required label="Mật khẩu chủ sở hữu"><div className="password-field"><input type={showLoginPassword ? "text" : "password"} value={password} onChange={(e) => { setPassword(e.target.value); setError(""); }} onKeyDown={(e) => setOwnerCapsLock(Boolean(e.getModifierState?.("CapsLock")))} onKeyUp={(e) => setOwnerCapsLock(Boolean(e.getModifierState?.("CapsLock")))} onBlur={() => setOwnerCapsLock(false)} required autoComplete="current-password" placeholder="Nhập mật khẩu owner" /><button type="button" className="password-visibility" aria-label={showLoginPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"} title={showLoginPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"} onClick={() => setShowLoginPassword((v) => !v)}>{showLoginPassword ? <EyeOffIcon /> : <EyeIcon />}</button></div><PasswordInputWarnings capsLock={ownerCapsLock} value={password} /></Field>
    {setupDone ? <small className="gate-note">Đã đặt mật khẩu — đăng nhập ngay bên dưới.</small> : null}
    {error ? <p className="error">{error}</p> : null}
    <button className="primary" disabled={busy || !password}>{busy ? "Đang kiểm tra…" : "Đăng nhập"}</button><TermsLinks />
    <div className="row-actions"><button type="button" className="text-button" onClick={onUseOtherEmail}>Dùng email khác</button></div>
  </form> : <form onSubmit={setup}>
    <Field required label="Mật khẩu mới (từ 8 ký tự)"><div className="password-field"><input type={showSetupPassword ? "text" : "password"} value={setupPassword} onChange={(e) => { setSetupPassword(e.target.value); setSetupError(""); }} onKeyDown={(e) => setOwnerCapsLock(Boolean(e.getModifierState?.("CapsLock")))} onKeyUp={(e) => setOwnerCapsLock(Boolean(e.getModifierState?.("CapsLock")))} onBlur={() => setOwnerCapsLock(false)} required minLength={8} autoComplete="new-password" placeholder="Đặt mật khẩu owner" /><button type="button" className="password-visibility" aria-label={showSetupPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"} title={showSetupPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"} onClick={() => setShowSetupPassword((v) => !v)}>{showSetupPassword ? <EyeOffIcon /> : <EyeIcon />}</button></div><PasswordInputWarnings capsLock={ownerCapsLock} value={setupPassword} /></Field>
    <Field required label="Nhập lại mật khẩu"><div className="password-field"><input type={showSetupConfirm ? "text" : "password"} value={setupConfirm} onChange={(e) => { setSetupConfirm(e.target.value); setSetupError(""); }} onKeyDown={(e) => setOwnerCapsLock(Boolean(e.getModifierState?.("CapsLock")))} onKeyUp={(e) => setOwnerCapsLock(Boolean(e.getModifierState?.("CapsLock")))} onBlur={() => setOwnerCapsLock(false)} required minLength={8} autoComplete="new-password" placeholder="Nhập lại mật khẩu" /><button type="button" className="password-visibility" aria-label={showSetupConfirm ? "Ẩn mật khẩu" : "Hiện mật khẩu"} title={showSetupConfirm ? "Ẩn mật khẩu" : "Hiện mật khẩu"} onClick={() => setShowSetupConfirm((v) => !v)}>{showSetupConfirm ? <EyeOffIcon /> : <EyeIcon />}</button></div><PasswordInputWarnings capsLock={ownerCapsLock} value={setupConfirm} /></Field>
    <small className="gate-note">Chỉ đặt được một lần duy nhất — sau này muốn đổi thì dùng lệnh đặt lại qua SSH. Mật khẩu chỉ lưu dạng băm trên máy chủ.</small>
    {setupError ? <p className="error">{setupError}</p> : null}
    <button className="primary" disabled={setupBusy}>{setupBusy ? "Đang đặt mật khẩu…" : "Đặt mật khẩu"}</button>
    <div className="row-actions"><button type="button" className="text-button" onClick={() => { setMode("login"); setSetupError(""); }}>Quay lại đăng nhập</button></div>
  </form>;
}

// ===== Đăng nhập bằng mật khẩu (migration 0048, Alpha 08/12) =====
// Email + mật khẩu cho cả hai cổng (học sinh + giáo viên); quên mật khẩu
// thì gửi mã 6 số qua email rồi đặt lại. Mật khẩu chỉ lưu dạng băm bcrypt
// trên máy chủ, không bao giờ hiện lại phía trình duyệt.
const PASSWORD_NOTE = "Nên đặt mật khẩu riêng cho app, đừng dùng lại mật khẩu Gmail hay email khác.";
const VIETNAMESE_DIACRITIC_RE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ\u0300-\u036f]/i;

export function hasVietnameseDiacriticsW8(value: string): boolean {
  return VIETNAMESE_DIACRITIC_RE.test(value);
}

function PasswordInputWarnings({ capsLock, value }: { capsLock: boolean; value: string }) {
  const hasVn = hasVietnameseDiacriticsW8(value);
  if (!capsLock && !hasVn) return null;
  return (
    <div className="password-input-warnings" role="status" aria-live="polite">
      {capsLock ? <small className="password-warn-line" data-warn="capslock">⚠ Phím CapsLock đang bật — chữ hoa/thường trong mật khẩu có thể bị lệch.</small> : null}
      {hasVn ? <small className="password-warn-line" data-warn="vn-ime">⚠ Mật khẩu đang có dấu tiếng Việt (bộ gõ Unikey/Telex) — hãy kiểm tra lại nếu không cố ý.</small> : null}
    </div>
  );
}

function PasswordField({ label, value, onChange, placeholder, autoComplete, required = true, minLength = 6, showNote = false, error, errorId }: {
  label: ReactNode; value: string; onChange: (value: string) => void; placeholder?: string;
  autoComplete?: string; required?: boolean; minLength?: number; showNote?: boolean;
  error?: string; errorId?: string;
}) {
  const [show, setShow] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const checkCaps = (event: { getModifierState?: (key: "CapsLock") => boolean }) => {
    setCapsLock(Boolean(event.getModifierState?.("CapsLock")));
  };
  return <Field label={label} required={required} hint={showNote ? PASSWORD_NOTE : undefined} error={error} errorId={errorId}><div className="password-field"><input type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={checkCaps} onKeyUp={checkCaps} onBlur={() => setCapsLock(false)} required={required} minLength={minLength} maxLength={100} autoComplete={autoComplete} placeholder={placeholder} aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined} /><button type="button" className="password-visibility" aria-label={show ? "Ẩn mật khẩu" : "Hiện mật khẩu"} title={show ? "Ẩn mật khẩu" : "Hiện mật khẩu"} onClick={() => setShow((v) => !v)}>{show ? <EyeOffIcon /> : <EyeIcon />}</button></div><PasswordInputWarnings capsLock={capsLock} value={value} /></Field>;
}

// Form đặt/đổi mật khẩu dùng chung: nhắc đặt lần đầu sau khi đăng nhập
// bằng mã (có nút Bỏ qua) và đổi mật khẩu trong hồ sơ (nút Hủy).
function PasswordSetForm({ title, submitLabel, onSubmit, onCancel, cancelLabel = "Bỏ qua", busy = false, requireCurrent = false }: {
  title: string; submitLabel: string; onSubmit: (password: string, currentPassword?: string) => void; onCancel: () => void; cancelLabel?: string; busy?: boolean; requireCurrent?: boolean;
}) {
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (requireCurrent && !current) { setError("Hãy nhập mật khẩu hiện tại."); return; }
    if (password.length < 6) { setError("Mật khẩu phải từ 6 ký tự trở lên."); return; }
    if (password !== confirm) { setError("Hai lần nhập mật khẩu chưa khớp."); return; }
    onSubmit(password, requireCurrent ? current : undefined);
  };
  return <form onSubmit={submit}>
    <p className="gate-note">{title}{requireCurrent ? " Đổi xong, các phiên đăng nhập khác sẽ bị đăng xuất." : ""}</p>
    {requireCurrent ? <PasswordField label="Mật khẩu hiện tại" value={current} onChange={(value) => { setCurrent(value); setError(""); }} placeholder="Nhập mật khẩu đang dùng" autoComplete="current-password" /> : null}
    <PasswordField label="Mật khẩu mới (từ 6 ký tự)" value={password} onChange={(value) => { setPassword(value); setError(""); }} placeholder="Đặt mật khẩu cho lần sau" autoComplete="new-password" showNote />
    <PasswordField label="Nhập lại mật khẩu" value={confirm} onChange={(value) => { setConfirm(value); setError(""); }} placeholder="Nhập lại mật khẩu" autoComplete="new-password" />
    {error ? <p className="error">{error}</p> : null}
    <button className="primary" disabled={busy}>{busy ? "Đang lưu…" : submitLabel}</button>
    <div className="row-actions"><button type="button" className="text-button" onClick={onCancel}>{cancelLabel}</button></div>
  </form>;
}

// Luồng "Quên mật khẩu?" dùng chung hai cổng: nhập email → nhận mã 6 số
// qua email → nhập mã + đặt mật khẩu mới → đăng nhập luôn.
function PasswordResetForm({ audience, initialEmail, onDone, onCancel }: {
  audience: "teacher" | "student"; initialEmail?: string;
  onDone: (sessionToken: string, name: string) => void; onCancel: () => void;
}) {
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState(initialEmail ?? "");
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [formError, setFormError] = useState("");
  const [delivery, setDelivery] = useState<"queued" | "unavailable" | null>(null);
  const [cooldown, setCooldown] = useState(0);
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);
  const request = useMutation({
    mutationFn: () => api.requestPasswordReset({ email: email.trim(), audience }),
    onSuccess: (result) => { setSentTo(email.trim().toLocaleLowerCase("vi")); setDelivery(result.delivery); setStep("code"); setCooldown(60); toast.success("Đã gửi mã đặt lại mật khẩu", "Mã 6 số đang được gửi về email — kiểm tra cả mục Spam/Quảng cáo nếu chưa thấy."); },
    onError: (error) => toast.fromError(error, "Không gửi được mã đặt lại mật khẩu"),
  });
  const resend = useMutation({
    mutationFn: () => api.requestPasswordReset({ email: sentTo, audience }),
    onSuccess: (result) => { setDelivery(result.delivery); setCooldown(60); toast.success("Đã gửi lại mã", "Mã mới đã gửi về email của bạn."); },
    onError: (error) => toast.fromError(error, "Không gửi lại được mã"),
  });
  const reset = useMutation({
    mutationFn: () => api.resetPasswordWithCode({ email: sentTo, code: code.trim(), newPassword, audience }),
    onSuccess: (result) => { toast.success("Đã đặt mật khẩu mới", `Chào ${result.account.name} — bạn đã đăng nhập.`); onDone(result.sessionToken, result.account.name); },
    onError: (error) => toast.fromError(error, "Không đặt lại được mật khẩu"),
  });
  const submitCode = (event: FormEvent) => {
    event.preventDefault();
    if (newPassword.length < 6) { setFormError("Mật khẩu phải từ 6 ký tự trở lên."); return; }
    if (newPassword !== confirm) { setFormError("Hai lần nhập mật khẩu chưa khớp."); return; }
    setFormError("");
    reset.mutate();
  };
  if (step === "email") return <form onSubmit={(event) => { event.preventDefault(); request.mutate(); }}>
    <Field required label="Email đã đăng ký"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" placeholder="Ví dụ: email@gmail.com" /></Field>
    <small className="gate-note">Hệ thống gửi mã 6 số về email này để đặt lại mật khẩu. Mã có hiệu lực 20 phút.</small>
    {request.error ? <p className="error">{formatActionError(request.error)}</p> : null}
    <button className="primary" disabled={request.isPending || !email.trim()}>{request.isPending ? "Đang gửi mã…" : "Gửi mã đặt lại mật khẩu"}</button>
    <div className="row-actions"><button type="button" className="text-button" onClick={onCancel}>Quay lại đăng nhập</button></div>
  </form>;
  return <form onSubmit={submitCode}>
    <div className="field"><span>Mã 6 số đã gửi tới {sentTo} <span className="required-mark" aria-hidden="true">*</span></span><OtpSixDigitsInput value={code} onChange={(next) => { setCode(next); if (reset.error) reset.reset(); }} onComplete={() => { if (!reset.isPending && newPassword.length >= 6 && newPassword === confirm) reset.mutate(); }} disabled={reset.isPending} error={Boolean(reset.error)} ariaLabel={`Mã 6 số đã gửi tới ${sentTo}`} /></div>
    {delivery === "queued" ? <small className="gate-note">Mã đang được gửi — kiểm tra cả mục Spam/Quảng cáo nếu chưa thấy sau vài phút.</small> : <small className="gate-note">Hệ thống chưa xác nhận gửi được email tự động. Nếu chưa nhận được thư, hãy bấm gửi lại mã.</small>}
    <PasswordField label="Mật khẩu mới (từ 6 ký tự)" value={newPassword} onChange={(value) => { setNewPassword(value); setFormError(""); }} placeholder="Đặt mật khẩu mới" autoComplete="new-password" showNote />
    <PasswordField label="Nhập lại mật khẩu mới" value={confirm} onChange={(value) => { setConfirm(value); setFormError(""); }} placeholder="Nhập lại mật khẩu mới" autoComplete="new-password" />
    {formError ? <p className="error">{formError}</p> : null}
    {reset.error ? <p className="error">{formatActionError(reset.error)}</p> : null}
    {resend.error ? <p className="error">{formatActionError(resend.error)}</p> : null}
    <button className="primary" disabled={reset.isPending || code.length < 6 || newPassword.length < 6}>{reset.isPending ? "Đang đặt lại…" : "Đặt mật khẩu mới & đăng nhập"}</button>
    <div className="row-actions"><button type="button" className="secondary" disabled={cooldown > 0 || resend.isPending} onClick={() => resend.mutate()}>{cooldown > 0 ? `Gửi lại mã (${cooldown}s)` : resend.isPending ? "Đang gửi lại…" : "Gửi lại mã"}</button><button type="button" className="text-button" onClick={() => { setStep("email"); setCode(""); setNewPassword(""); setConfirm(""); setFormError(""); }}>Dùng email khác</button></div>
  </form>;
}

function TeacherLoginForm({ intent = "login", onIntentChange }: { intent?: AuthIntent; onIntentChange?: (intent: AuthIntent) => void }) {
  const queryClient = useQueryClient();
  const [teacherEmail, setTeacherEmail] = useState("");
  const [teacherSentTo, setTeacherSentTo] = useState("");
  const [teacherOtp, setTeacherOtp] = useState("");
  const [teacherDelivery, setTeacherDelivery] = useState<"queued" | "unavailable" | null>(null);
  const [teacherCooldown, setTeacherCooldown] = useState(0);
  const [teacherPassword, setTeacherPassword] = useState("");
  const [view, setView] = useState<"password" | "code" | "forgot">("password");
  const [pendingTeacherSession, setPendingTeacherSession] = useState<{ name: string; status: string } | null>(null);
  useEffect(() => {
    if (teacherCooldown <= 0) return;
    const timer = window.setTimeout(() => setTeacherCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [teacherCooldown]);

  void clearOwnerSession;
  void OwnerPasswordLoginForm;
  const finishStaffLogin = async (role: "owner" | "teacher", name?: string, status?: string) => {
    setTeacherToken(null);
    setTeacherOtp("");
    setTeacherPassword("");
    setPendingTeacherSession(null);
    try {
      window.localStorage.removeItem("ht-student-session");
      window.localStorage.removeItem("ht-student-code");
      window.localStorage.setItem("ht-teacher-section", "matrices");
    } catch { /* ignore */ }
    try {
      window.dispatchEvent(new Event("ht-student-session-cleared"));
    } catch { /* ignore */ }
    await queryClient.invalidateQueries();
    if (role === "owner") {
      toast.success("Đăng nhập thành công", "Chào thầy — trang quản trị đang mở.");
    } else {
      toast.success(
        `Chào ${name ?? "Thầy/Cô"}`,
        status === "suspended"
          ? "Tài khoản giáo viên đã bị khóa."
          : "Bạn đã đăng nhập vào trang giáo viên — dịch vụ cơ bản.",
      );
    }
    let postRedirect: string | null = null;
    try {
      postRedirect = window.sessionStorage.getItem("ht-post-auth-redirect");
      if (postRedirect) window.sessionStorage.removeItem("ht-post-auth-redirect");
    } catch { /* ignore */ }
    window.location.replace(postRedirect || "/ma-tran");
  };

  const loginStaffPassword = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/auth/staff-login", {
        method: "POST",
        credentials: "same-origin",
        headers: makeStaffAuthHeaders(),
        body: JSON.stringify({ email: teacherEmail.trim(), password: teacherPassword }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        role?: "owner" | "teacher";
        teacher?: { name: string; status: string };
        error?: string;
      };
      if (!res.ok) {
        throw new Error(typeof data?.error === "string" ? data.error : "Email hoặc mật khẩu chưa đúng.");
      }
      return data;
    },
    onSuccess: async (result) => {
      if (result.role === "owner") {
        await finishStaffLogin("owner");
      } else {
        await finishStaffLogin("teacher", result.teacher?.name, result.teacher?.status);
      }
    },
    onError: (error) => toast.fromError(error, "Không đăng nhập được"),
  });

  const setTeacherPasswordAfterCode = useMutation({
    mutationFn: (newPassword: string) => api.setTeacherPassword({ newPassword }),
    onSuccess: async () => {
      if (!pendingTeacherSession) return;
      toast.success("Đã đặt mật khẩu", "Lần sau đăng nhập bằng email và mật khẩu này, khỏi mở Gmail lấy mã.");
      await finishStaffLogin("teacher", pendingTeacherSession.name, pendingTeacherSession.status);
    },
    onError: (error) => toast.fromError(error, "Không đặt được mật khẩu"),
  });

  const requestStaffCodeCall = async (targetEmail: string) => {
    const res = await fetch("/api/auth/staff-request-code", {
      method: "POST",
      credentials: "same-origin",
      headers: makeStaffAuthHeaders(),
      body: JSON.stringify({ email: targetEmail.trim() }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      delivery?: "queued" | "unavailable";
      cooldownSec?: number;
      error?: string;
    };
    if (!res.ok) {
      throw new Error(typeof data?.error === "string" ? data.error : "Không gửi được mã đăng nhập.");
    }
    return data;
  };

  const requestTeacherCode = useMutation({
    mutationFn: () => requestStaffCodeCall(teacherEmail),
    onSuccess: (result) => {
      setTeacherSentTo(teacherEmail.trim());
      setTeacherDelivery(result.delivery ?? "queued");
      setTeacherOtp("");
      setTeacherCooldown(result.cooldownSec ?? 60);
      toast.success(
        "Đã tiếp nhận yêu cầu mã",
        "Nếu email thuộc tài khoản hợp lệ hỗ trợ mã 6 số, mã đã được gửi tới hộp thư của bạn.",
      );
    },
    onError: (error) => toast.fromError(error, "Không gửi được mã đăng nhập"),
  });

  const resendTeacherCode = useMutation({
    mutationFn: () => requestStaffCodeCall(teacherSentTo),
    onSuccess: (result) => {
      setTeacherDelivery(result.delivery ?? "queued");
      setTeacherCooldown(result.cooldownSec ?? 60);
      toast.success("Đã gửi lại mã", "Vui lòng kiểm tra hộp thư của bạn.");
    },
    onError: (error) => toast.fromError(error, "Không gửi lại được mã"),
  });

  const verifyTeacherCode = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/auth/staff-verify-code", {
        method: "POST",
        credentials: "same-origin",
        headers: makeStaffAuthHeaders(),
        body: JSON.stringify({ email: teacherSentTo, code: teacherOtp }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        teacher?: { name: string; status: string; hasPassword: boolean };
        error?: string;
      };
      if (!res.ok || !data.teacher) {
        throw new Error(typeof data?.error === "string" ? data.error : "Mã xác thực chưa đúng hoặc đã hết hạn.");
      }
      return data.teacher;
    },
    onSuccess: async (teacher) => {
      setTeacherToken(null);
      if (!teacher.hasPassword) {
        setPendingTeacherSession({ name: teacher.name, status: teacher.status });
        return;
      }
      await finishStaffLogin("teacher", teacher.name, teacher.status);
    },
    onError: (error) => toast.fromError(error, "Không đăng nhập được"),
  });

  const submitPassword = (event: FormEvent) => {
    event.preventDefault();
    loginStaffPassword.mutate();
  };
  const submitEmailForCode = (event: FormEvent) => {
    event.preventDefault();
    requestTeacherCode.mutate();
  };

  if (pendingTeacherSession) return <PasswordSetForm
    title="Đặt mật khẩu để lần sau đăng nhập nhanh hơn — không cần mở Gmail lấy mã nữa."
    submitLabel="Đặt mật khẩu & vào trang giáo viên" cancelLabel="Để sau, vào trang quản lý ngay"
    onSubmit={(password) => setTeacherPasswordAfterCode.mutate(password)}
    onCancel={() => { const pending = pendingTeacherSession; setPendingTeacherSession(null); if (pending) void finishStaffLogin("teacher", pending.name, pending.status); }}
    busy={setTeacherPasswordAfterCode.isPending}
  />;
  if (intent === "register") return <TeacherRegistrationFields onSwitchLogin={() => { onIntentChange?.("login"); setView("password"); scrollGateTop(); }} />;
  if (view === "forgot") return <PasswordResetForm audience="teacher" initialEmail={teacherEmail.trim()} onDone={(_token, name) => { void finishStaffLogin("teacher", name, "approved"); }} onCancel={() => setView("password")} />;
  if (view === "code") return <>{!teacherSentTo ? <form onSubmit={submitEmailForCode}>
    <Field required label="Email đăng nhập"><input type="email" value={teacherEmail} onChange={(e) => setTeacherEmail(e.target.value)} required autoComplete="email" placeholder="Ví dụ: email@gmail.com" /></Field>
    <small className="gate-note">Hệ thống gửi mã 6 số về email này — dùng khi tài khoản chưa đặt mật khẩu. Mã có hiệu lực 20 phút và chỉ dùng một lần.</small>
    {requestTeacherCode.error ? <p className="error">{formatActionError(requestTeacherCode.error)}</p> : null}
    <button className="primary" disabled={requestTeacherCode.isPending || !teacherEmail.trim()}>{requestTeacherCode.isPending ? "Đang gửi mã…" : "Gửi mã đăng nhập qua email"}</button><div className="row-actions auth-secondary-actions"><button type="button" className="text-button" onClick={() => { setView("password"); scrollGateTop(); }}>Đăng nhập bằng mật khẩu</button><button type="button" className="text-button" onClick={() => { onIntentChange?.("register"); scrollGateTop(); }}>Chưa có tài khoản? Đăng ký</button></div>
  </form> : <form onSubmit={(event) => { event.preventDefault(); verifyTeacherCode.mutate(); }}>
    <div className="field"><span>Mã 6 số đã gửi tới {teacherSentTo} <span className="required-mark" aria-hidden="true">*</span></span><OtpSixDigitsInput value={teacherOtp} onChange={(next) => { setTeacherOtp(next); if (verifyTeacherCode.error) verifyTeacherCode.reset(); }} onComplete={() => { if (!verifyTeacherCode.isPending) verifyTeacherCode.mutate(); }} disabled={verifyTeacherCode.isPending} error={Boolean(verifyTeacherCode.error)} ariaLabel={`Mã 6 số đã gửi tới ${teacherSentTo}`} /></div>
    {teacherDelivery === "queued" ? <small className="gate-note">Mã đang được gửi — kiểm tra cả mục Spam/Quảng cáo nếu chưa thấy sau vài phút. Mã có hiệu lực 20 phút và chỉ dùng một lần.</small> : <small className="gate-note">Hệ thống chưa xác nhận gửi được email tự động. Nếu chưa nhận được thư, hãy bấm gửi lại mã.</small>}
    {verifyTeacherCode.error ? <p className="error">{formatActionError(verifyTeacherCode.error)}</p> : null}
    {resendTeacherCode.error ? <p className="error">{formatActionError(resendTeacherCode.error)}</p> : null}
    <button className="primary" disabled={verifyTeacherCode.isPending || teacherOtp.length < 6}>{verifyTeacherCode.isPending ? "Đang kiểm tra mã…" : "Đăng nhập"}</button><TermsLinks />
    <div className="row-actions"><button type="button" className="secondary" disabled={teacherCooldown > 0 || resendTeacherCode.isPending} onClick={() => resendTeacherCode.mutate()}>{teacherCooldown > 0 ? `Gửi lại mã (${teacherCooldown}s)` : resendTeacherCode.isPending ? "Đang gửi lại…" : "Gửi lại mã"}</button><button type="button" className="text-button" onClick={() => { setTeacherSentTo(""); setTeacherOtp(""); setTeacherDelivery(null); }}>Dùng email khác</button></div>
  </form>}</>;
  return <form onSubmit={submitPassword}>
    <Field required label="Email đăng nhập" hint="Email đã dùng khi đăng ký tài khoản."><input type="email" value={teacherEmail} onChange={(e) => setTeacherEmail(e.target.value)} required autoComplete="email" placeholder="Ví dụ: email@gmail.com" /></Field>
    <PasswordField label="Mật khẩu" value={teacherPassword} onChange={setTeacherPassword} placeholder="Nhập mật khẩu" autoComplete="current-password" />
    {loginStaffPassword.error ? <p className="error">{formatActionError(loginStaffPassword.error)}</p> : null}
    <button className="primary" disabled={loginStaffPassword.isPending || !teacherEmail.trim() || !teacherPassword}>{loginStaffPassword.isPending ? "Đang kiểm tra…" : "Đăng nhập"}</button><TermsLinks />
    <div className="row-actions auth-secondary-actions"><button type="button" className="text-button" onClick={() => { setView("forgot"); scrollGateTop(); }}>Quên mật khẩu?</button><button type="button" className="text-button" onClick={() => { setView("code"); scrollGateTop(); }}>Đăng nhập bằng mã email</button><button type="button" className="text-button" onClick={() => { onIntentChange?.("register"); scrollGateTop(); }}>Chưa có tài khoản? Đăng ký</button></div>
  </form>;
}

function VisitorHome({ courses, onOpen, studentCode, onStudentCode, sessionToken, onSession, onStudentLogout, forceStorefront = false, initialTeacherLogin = false, initialStudentLogin = false, initialRegister = false, ownerPreview = false, initialCourseId = null, initialCourseLessonId = null, onClearInitialCourse }: {
  courses: CourseSummary[];
  onOpen: (id: number) => void;
  studentCode: string;
  onStudentCode: (code: string) => void;
  sessionToken: string;
  onSession: (token: string) => void;
  onStudentLogout: () => void;
  forceStorefront?: boolean;
  // Mở bằng ?teacher-login=1 thì vào thẳng cổng đăng nhập ở tab Giáo viên;
  // ?login=1 (header trang pháp lý) vào tab Học sinh.
  initialTeacherLogin?: boolean;
  initialStudentLogin?: boolean;
  initialRegister?: boolean;
  // Chủ sở hữu xem trước mặt tiền: sửa khối tại chỗ + panel quản trị.
  ownerPreview?: boolean;
  initialCourseId?: number | null;
  initialCourseLessonId?: number | null;
  onClearInitialCourse?: () => void;
}) {
  const studentLoggedIn = Boolean(studentCode || sessionToken);
  // Header/trang pháp lý: /?courses=1 (hoặc hash cũ #khoa-hoc) mở trang
  // danh sách khóa riêng; /?library=1 (hoặc #thu-vien-de-thi) vào thẳng
  // thư viện — chưa đăng nhập thì cổng đăng nhập hiện trước, đăng nhập
  // xong rơi đúng tab Thư viện. Không cuộn mặt tiền nữa (Alpha 13/12).
  const initialParams = (() => { try { return new URLSearchParams(window.location.search); } catch { return new URLSearchParams(); } })();
  const initialHash = window.location.hash.replace(/^#\/?/, "");
  const initialLibrary = initialParams.get("library") !== null || initialHash === "thu-vien-de-thi";
  const initialCourses = !initialLibrary && (initialParams.get("courses") !== null || initialHash === "khoa-hoc");
  const initialNextAsk = initialParams.get("next") === "ask";
  // Phễu Mặt tiền mở: /?library=1 hoặc #thu-vien-de-thi mở thẳng Thư viện đề chuẩn công khai cho khách (KHÔNG bắt đăng nhập!)
  const [view, setView] = useState<"home" | "portal" | "courses" | "library" | "casio-lab">(
    initialTeacherLogin || initialStudentLogin || initialRegister
      ? "portal"
      : initialLibrary
        ? (studentLoggedIn ? "portal" : "library")
        : initialCourses
          ? "courses"
          : "home",
  );
  const [portalAudience, setPortalAudience] = useState<"student" | "teacher">(initialTeacherLogin ? "teacher" : "student");
  const [portalIntent, setPortalIntent] = useState<AuthIntent>(initialRegister ? "register" : "login");
  const [portalSection, setPortalSection] = useState<StudentSection | undefined>(
    initialNextAsk ? "ask" : initialLibrary ? "review" : undefined,
  );
  const [portalNonce, setPortalNonce] = useState(0);
  // W6-5 (R41-058): Đồng bộ trạng thái view Mặt tiền tức thì khi điều hướng SPA bằng history.pushState
  useEffect(() => {
    const syncFromUrl = () => {
      try {
        const path = window.location.pathname.replace(/\/+$/, "") || "/";
        if (path !== "/") return;
        const p = new URLSearchParams(window.location.search);
        const h = window.location.hash.replace(/^#\/?/, "");
        if (p.get("teacher-login") !== null || h.startsWith("teacher-login")) {
          setPortalAudience("teacher"); setPortalIntent("login"); setView("portal"); return;
        }
        if (p.get("auth") === "register") {
          setPortalAudience("student"); setPortalIntent("register"); setView("portal"); return;
        }
        if (p.get("auth") === "login") {
          setPortalAudience("student"); setPortalIntent("login"); setView("portal"); return;
        }
        if (p.get("library") !== null || h === "thu-vien-de-thi") {
          setView(studentLoggedIn && !forceStorefront ? "portal" : "library");
          if (studentLoggedIn && !forceStorefront) setPortalSection("review");
          return;
        }
        if (p.get("courses") !== null || h === "khoa-hoc") {
          setView("courses");
          return;
        }
        setView("home");
      } catch {}
    };
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, [studentLoggedIn, forceStorefront]);
  const openPortal = (intent: AuthIntent) => { setPortalAudience("student"); setPortalIntent(intent); setPortalSection(undefined); setPortalNonce((value) => value + 1); setView("portal"); scrollGateTop(); };
  // Khách chưa đăng nhập bấm "Thư viện" hoặc "Vào thư viện đề thi →" -> xem & làm thử đề chuẩn công khai ngay ngoài Mặt tiền!
  const openLibraryShowcaseOrPortal = () => {
    if (studentLoggedIn && !forceStorefront) {
      setPortalAudience("student");
      setPortalIntent("login");
      setPortalSection("review");
      setPortalNonce((value) => value + 1);
      setView("portal");
      return;
    }
    setView("library");
    scrollGateTop();
  };
  const headerLibrary = () => {
    openLibraryShowcaseOrPortal();
    return true;
  };
  const openCasioLab = () => {
    if (ownerPreview) {
      setView("casio-lab");
      scrollGateTop();
      return;
    }
    try {
      window.history.pushState({}, "", "/luyen-bam-may");
      window.dispatchEvent(new PopStateEvent("popstate"));
      window.scrollTo({ top: 0 });
    } catch {
      window.location.assign("/luyen-bam-may");
    }
  };
  const visitorWs = useQuery({ queryKey: ["workspace"], queryFn: () => api.getWorkspace({}), staleTime: 30_000 });
  const visitorHasActiveStaff = Boolean(visitorWs.data?.isOwner || visitorWs.data?.teacher || forceStorefront);
  const openCoursesPage = () => setView("courses");
  const openTeacherShufflePortal = () => {
    try { window.localStorage.setItem("ht-teacher-section", "docx-shuffle"); } catch {}
    if (visitorHasActiveStaff) {
      try {
        window.sessionStorage.removeItem("ht-post-auth-redirect");
        window.history.pushState({ section: "docx-shuffle" }, "", "/tron-de");
        window.dispatchEvent(new PopStateEvent("popstate"));
        window.scrollTo({ top: 0 });
        return;
      } catch {
        window.location.assign("/tron-de");
        return;
      }
    }
    try { window.sessionStorage.setItem("ht-post-auth-redirect", "/tron-de"); } catch {}
    setPortalAudience("teacher"); setPortalIntent("register"); setPortalSection(undefined); setPortalNonce((value) => value + 1); setView("portal"); scrollGateTop();
    toast.info("Trộn đề Word & LaTeX cho Giáo viên", "Đăng ký tài khoản giáo viên miễn phí để nhận lượt tải dùng thử và mở ngay máy trộn đề.");
  };
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("teacher-register") === "1" || (window.location.pathname === "/tron-de" && !visitorHasActiveStaff)) {
        window.localStorage.setItem("ht-teacher-section", "docx-shuffle");
        window.sessionStorage.setItem("ht-post-auth-redirect", "/tron-de");
        setPortalAudience("teacher"); setPortalIntent("register"); setPortalSection(undefined); setPortalNonce((value) => value + 1); setView("portal"); scrollGateTop();
      }
    } catch {}
  }, [visitorHasActiveStaff]);
  if (view === "casio-lab") {
    return <>
      <PublicHeader onLogin={openPortal} onHome={() => setView("home")} onLibrary={headerLibrary} onCourses={openCoursesPage} onShuffle={openTeacherShufflePortal} onCasioLab={openCasioLab} editable={ownerPreview} studentSession={sessionToken} studentCode={studentCode} onGoStudentPortal={() => navigateSpaPath("/hoc/hom-nay")} onStudentLogout={onStudentLogout} />
      <div className="page-wrap visitor-library-view">
        <CasioPracticeLab
          onBackHome={() => setView("home")}
          onOpenLibrary={() => setView("library")}
          editable={ownerPreview}
          isOwner={ownerPreview}
          onManageSkills={ownerPreview ? () => {
            try {
              window.localStorage.setItem("ht-teacher-section", "bank-questions");
              (window as unknown as { __htTeacherJumpPending?: { target: string; ts: number } }).__htTeacherJumpPending = { target: "bank-casio-skills", ts: Date.now() };
            } catch { /* ignore */ }
            window.location.assign("/ngan-hang");
          } : undefined}
        />
      </div>
      <SiteFooter editable={ownerPreview} />
    </>;
  }
  if (view === "library") {
    return <>
      <PublicHeader onLogin={openPortal} onHome={() => setView("home")} onLibrary={headerLibrary} onCourses={openCoursesPage} onShuffle={openTeacherShufflePortal} onCasioLab={openCasioLab} editable={ownerPreview} studentSession={sessionToken} studentCode={studentCode} onGoStudentPortal={() => navigateSpaPath("/hoc/hom-nay")} onStudentLogout={onStudentLogout} />
      <div className="page-wrap visitor-library-view">
        <PublicLibraryShowcase onBackHome={() => setView("home")} onLogin={openPortal} onOpenCasioLab={openCasioLab} editable={ownerPreview} />
      </div>
      <CasioDrawer />
      <SiteFooter editable={ownerPreview} />
    </>;
  }
  if (view === "courses") {
    return <>
      <PublicHeader onLogin={openPortal} onHome={() => setView("home")} onLibrary={headerLibrary} onCourses={openCoursesPage} onShuffle={openTeacherShufflePortal} onCasioLab={openCasioLab} editable={ownerPreview} studentSession={sessionToken} studentCode={studentCode} onGoStudentPortal={() => navigateSpaPath("/hoc/hom-nay")} onStudentLogout={onStudentLogout} />
      <div className="page-wrap visitor-courses-view">
        <FloatingBackButton onClick={() => setView("home")}>← Về trang chính</FloatingBackButton>
        <CourseInfoBlock editable={ownerPreview} />
        <StorefrontShowcase
          accessCode={studentCode || undefined}
          sessionToken={sessionToken || undefined}
          ownerPreview={ownerPreview}
          onOpenCourse={onOpen}
          onClaimedSession={(tok, cId) => { onSession(tok); onOpen(cId); }}
        />
        <Catalog courses={courses} ownerPreview={false} onOpen={onOpen} />
      </div>
      <CasioDrawer />
      <SiteFooter editable={ownerPreview} />
    </>;
  }
  if (studentLoggedIn && !forceStorefront && !initialTeacherLogin && portalAudience !== "teacher") {
    return <StudentPortal key={portalNonce} courses={courses} accessCode={studentCode} onAccessCode={onStudentCode} sessionToken={sessionToken} onSession={onSession} onLogout={onStudentLogout} onOpen={onOpen} initialAudience={portalAudience} initialIntent={portalIntent} initialSection={portalSection} initialCourseId={initialCourseId} initialCourseLessonId={initialCourseLessonId} onClearInitialCourse={onClearInitialCourse} />;
  }
  if (view === "portal") {
    return <>
      <PublicHeader onLogin={openPortal} onHome={() => setView("home")} onLibrary={headerLibrary} onCourses={openCoursesPage} onShuffle={openTeacherShufflePortal} onCasioLab={openCasioLab} studentSession={sessionToken} studentCode={studentCode} onGoStudentPortal={() => navigateSpaPath("/hoc/hom-nay")} onStudentLogout={onStudentLogout} />
      <div className="page-wrap visitor-portal-view">
        <FloatingBackButton onClick={() => setView("home")}>← Quay lại trang chủ</FloatingBackButton>
        <StudentPortal key={portalNonce} courses={courses} accessCode={studentCode} onAccessCode={onStudentCode} sessionToken={sessionToken} onSession={onSession} onLogout={onStudentLogout} onOpen={onOpen} initialAudience={portalAudience} initialIntent={portalIntent} initialSection={portalSection} />
      </div>
      <CasioDrawer />
      <SiteFooter />
    </>;
  }
  return <>
    <PublicHeader onLogin={openPortal} onHome={() => setView("home")} onLibrary={headerLibrary} onCourses={openCoursesPage} onShuffle={openTeacherShufflePortal} onCasioLab={openCasioLab} editable={ownerPreview} studentSession={sessionToken} studentCode={studentCode} onGoStudentPortal={() => navigateSpaPath("/hoc/hom-nay")} onStudentLogout={onStudentLogout} />
    <div className="page-wrap"><Storefront courses={courses} onOpen={onOpen} onLogin={openPortal} onLibrary={openLibraryShowcaseOrPortal} onCasioLab={openCasioLab} editable={ownerPreview} accessCode={studentCode || undefined} sessionToken={sessionToken || undefined} onClaimedSession={(tok, cId) => { onSession(tok); onOpen(cId); }} /></div>
    <CasioDrawer />
    <SiteFooter editable={ownerPreview} />
  </>;
}

// ===== Trợ lý giáo viên — khung chat CHỈ trong trang quản trị =====
// Chỉ được dựng ở nhánh quản trị của App (chủ sở hữu);
// cổng học sinh không hề chứa component này. Mọi thao tác ghi đều qua các
// action có sẵn và chỉ chạy khi giáo viên bấm nút duyệt trên từng thẻ nháp.
type ChatData = ApiResponse<typeof api, "teacherChat">;
type AssistantQuestionDraft = NonNullable<ChatData["questionDraft"]>;

const assistantTypeLabels: Record<string, string> = { multiple_choice: "Trắc nghiệm", true_false: "Đúng/Sai", short_answer: "Trả lời ngắn", essay: "Tự luận" };

function AssistantQuestionDraftCard({ draft }: { draft: AssistantQuestionDraft }) {
  const queryClient = useQueryClient();
  const bank = useQuery({ queryKey: ["question-bank"], queryFn: () => api.listQuestionBank({ search: "", limit: 0, offset: 0 }) });
  const lessons = bank.data?.lessons ?? [];
  const [choice, setChoice] = useState("");
  const [saved, setSaved] = useState(false);
  const effectiveChoice = choice || (draft.lesson ? `${draft.grade}\u0000${draft.lesson}` : "");
  const [gradePart = "", lessonPart = ""] = effectiveChoice.split("\u0000");
  const save = useMutation({
    mutationFn: () => api.saveBankQuestion({ grade: gradePart, lesson: lessonPart, questionType: draft.questionType, level: draft.level, promptTex: draft.promptTex, options: draft.options, answerTex: draft.answerTex, explanationTex: draft.explanationTex, tags: "Trợ lý giáo viên", status: "draft" }),
    onSuccess: async () => { setSaved(true); await queryClient.invalidateQueries({ queryKey: ["question-bank"] }); toast.success("Đã đưa vào hàng chờ duyệt", "Câu hỏi đang ở trạng thái bản nháp trong Ngân hàng đề — bạn vẫn cần duyệt ở đó thì câu mới được dùng để sinh đề."); },
    onError: (error) => toast.fromError(error, "Không đưa được câu hỏi vào hàng chờ duyệt"),
  });
  return <div className="assistant-draft-card">
    <div className="assistant-draft-head"><b>Câu hỏi nháp — chờ bạn duyệt</b><span>{assistantTypeLabels[draft.questionType] ?? draft.questionType} · Mức {draft.level}</span></div>
    <MathText>{draft.promptTex}</MathText>
    {draft.options.length ? <ol className="assistant-draft-options">{draft.options.map((option, index) => <li key={index}><b>{draft.questionType === "true_false" ? String.fromCharCode(97 + index) : String.fromCharCode(65 + index)}.</b> <MathText>{stripDuplicateOptionLabel(option, String.fromCharCode(65 + index))}</MathText></li>)}</ol> : null}
    {draft.questionType !== "essay" ? <p className="assistant-draft-answer"><b>Đáp án:</b> {draft.answerTex || "—"}</p> : null}
    {draft.explanationTex ? <div className="assistant-draft-explanation"><b>{draft.questionType === "essay" ? "Hướng dẫn giải" : "Lời giải"}</b><MathText>{draft.explanationTex}</MathText></div> : null}
    {draft.levelReason ? <p className="assistant-draft-reason"><b>Căn cứ mức độ:</b> {draft.levelReason}</p> : null}
    <label className="assistant-draft-lesson"><span>Bài học (chọn đúng bài trước khi lưu) <RequiredMark /></span>
      <select aria-label="Bài học cho câu hỏi nháp" value={effectiveChoice} onChange={(e) => setChoice(e.target.value)}>
        <option value="">— Chọn bài học —</option>
        {lessons.map((lesson) => <option key={lesson.id} value={`${lesson.grade}\u0000${lesson.title}`}>{lesson.grade} · {lesson.title}</option>)}
      </select>
    </label>
    {saved ? <p className="assistant-draft-saved">✓ Đã ở trong hàng chờ duyệt của Ngân hàng đề (trạng thái bản nháp).</p> : <button type="button" className="primary" disabled={save.isPending || !effectiveChoice} onClick={() => save.mutate()}>{save.isPending ? "Đang lưu…" : "Đưa vào hàng chờ duyệt"}</button>}
  </div>;
}

function AssistantExamReportCard({ report }: { report: NonNullable<ChatData["examReport"]> }) {
  const shownScores = report.scores.slice(0, 12);
  return <div className="assistant-draft-card">
    <div className="assistant-draft-head"><b>Báo cáo kết quả — {typeof report.examTitle === "string" && (report.examTitle.includes("$") || report.examTitle.includes("\\")) ? <MathText>{report.examTitle}</MathText> : report.examTitle}</b><span>Mã {report.versionCode} · {report.totalQuestions} câu</span></div>
    <p className="assistant-report-stats">
      <span>Đã nộp: <b>{report.submittedCount}</b> lượt</span>
      <span>Trung bình: <b>{report.averageScore !== null ? `${report.averageScore.toFixed(2).replace(".", ",")}/10` : "—"}</b></span>
      <span>Cao nhất: <b>{report.highestScore !== null ? `${report.highestScore.toFixed(2).replace(".", ",")}/10` : "—"}</b></span>
      <span>Thấp nhất: <b>{report.lowestScore !== null ? `${report.lowestScore.toFixed(2).replace(".", ",")}/10` : "—"}</b></span>
      {report.inProgressCount ? <span>Đang làm dở: <b>{report.inProgressCount}</b> lượt</span> : null}
    </p>
    {report.parts.length ? <ul className="assistant-report-rows">
      {report.parts.map((part) => <li key={part.part}><b>{part.part} ({part.label})</b> — {part.correct}/{part.total} câu đúng ({(part.rate * 100).toFixed(1).replace(".", ",")}%){report.weakestPart === `${part.part} (${part.label})` && part.rate < 1 ? " · yếu nhất" : ""}</li>)}
    </ul> : null}
    {shownScores.length ? <ul className="assistant-report-rows">
      {shownScores.map((item, index) => <li key={`${item.name}-${index}`}>{item.name}: <b>{item.score.toFixed(2).replace(".", ",")}/10</b>{item.source === "in_app" ? " (nộp trong app)" : ""}</li>)}
      {report.scores.length > shownScores.length ? <li>…và {report.scores.length - shownScores.length} lượt nữa (xem đủ trong nội dung trả lời).</li> : null}
    </ul> : null}
    {report.notSubmitted.length ? <p className="assistant-report-note">Chưa nộp ({report.notSubmitted.length} em): {report.notSubmitted.join(", ")}</p> : null}
    {!report.submittedCount && !report.notSubmitted.length ? <p className="assistant-report-note">Chưa có lượt nộp nào cho đề này.</p> : null}
  </div>;
}

function AssistantTaskDraftCard({ draft }: { draft: NonNullable<ChatData["taskDraft"]> }) {
  const [created, setCreated] = useState(false);
  const [showForm, setShowForm] = useState(false);
  // Mục 6: bấm duyệt thì mở cùng form giao nhiệm vụ (điền sẵn nháp của
  // Trợ lý) thay vì giao thẳng — giáo viên sửa được hạn/phạm vi trước
  // khi giao. Dữ liệu học sinh/mục tiêu lấy từ cache "student-insights"
  // dùng chung với tab Học sinh (chỉ tải khi mở form).
  const insights = useQuery({ queryKey: ["student-insights"], queryFn: () => api.listStudentInsights({}), enabled: showForm });
  const emptyTargets: TaskTargets = { videos: [], exams: [], lessonQuizzes: [] };
  return <div className="assistant-draft-card">
    <div className="assistant-draft-head"><b>Nhiệm vụ nháp — chờ bạn duyệt</b>{draft.dueOn ? <span>Hạn: {draft.dueOn}</span> : null}</div>
    <p className="assistant-draft-title">{typeof draft.title === "string" && (draft.title.includes("$") || draft.title.includes("\\")) ? <MathText>{draft.title}</MathText> : draft.title}</p>
    {draft.instructions ? <p>{draft.instructions}</p> : null}
    {created ? <p className="assistant-draft-saved">✓ Đã giao cho cả lớp — xem ở tab Học sinh → Nhiệm vụ đã giao.</p>
    : showForm ? <AssignTaskForm students={insights.data?.students ?? []} targets={insights.data?.taskTargets ?? emptyTargets} initial={{ kind: "custom", title: draft.title, instructions: draft.instructions, dueOn: draft.dueOn, scope: "all" }} onDone={() => { setCreated(true); setShowForm(false); }} />
    : <button type="button" className="primary" onClick={() => setShowForm(true)}>Duyệt & giao cho cả lớp</button>}
  </div>;
}

function TeacherAssistant({ open, onClose }: { open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [input, setInput] = useState("");
  const [lastFailed, setLastFailed] = useState("");
  useEscapeDismiss(open, onClose);
  const history = useQuery({ queryKey: ["teacher-chat"], queryFn: () => api.listTeacherChat({}), enabled: open });
  const send = useMutation({
    mutationFn: (payload: { message: string; confirmedStudentId?: number }) => api.teacherChat(payload),
    onSuccess: async () => { setInput(""); setLastFailed(""); await queryClient.invalidateQueries({ queryKey: ["teacher-chat"] }); },
    onError: (error, payload) => { setLastFailed(payload.message); toast.fromError(error, "Trợ lý chưa trả lời được"); },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const message = input.trim();
    if (!message || send.isPending) return;
    send.mutate({ message });
  };
  const suggestions = ["Ma trận còn thiếu ô nào?", "Ngân hàng có bao nhiêu câu theo mức?", "Tóm tắt mảng yếu của lớp", "Báo cáo kết quả đề 821", "Soạn một câu hỏi nháp"];
  if (!open) return null;
  const messages = history.data?.messages ?? [];
  return <section className="assistant-panel" aria-label="Khung chat Trợ lý giáo viên">
    <header className="assistant-head">
      <div><h2>Trợ lý giáo viên</h2><span>Chỉ đề xuất & soạn bản nháp — bạn duyệt mới có hiệu lực</span></div>
      <div className="assistant-head-actions">
        <button type="button" className="icon-button" aria-label="Đóng khung chat Trợ lý giáo viên" onClick={onClose}>×</button>
      </div>
    </header>
    <div className="assistant-messages" aria-live="polite">
      {history.isPending ? <div className="loading">Đang tải lịch sử trò chuyện…</div> : null}
      {!history.isPending && !messages.length ? <p className="assistant-empty">Chưa có cuộc trò chuyện nào trong phạm vi này. Thử một gợi ý bên dưới hoặc gõ câu hỏi của bạn.</p> : null}
      {messages.map((message) => <article key={message.id} className={`assistant-msg ${message.role}`}>
        <span className="assistant-msg-role">{message.role === "user" ? "Bạn" : "Trợ lý"}</span>
        <div className="assistant-msg-body">
          <p>{message.content}</p>
          {message.questionDraft ? <AssistantQuestionDraftCard draft={message.questionDraft} /> : null}
          {message.taskDraft ? <AssistantTaskDraftCard draft={message.taskDraft} /> : null}
          {message.examReport ? <AssistantExamReportCard report={message.examReport} /> : null}
          {message.confirmStudent ? <div className="assistant-confirm"><p>Xem tóm tắt riêng của <b>{message.confirmStudent.name}</b>?</p><button type="button" className="secondary" disabled={send.isPending} onClick={() => send.mutate({ message: `Tóm tắt riêng học sinh ${message.confirmStudent?.name ?? ""}`, confirmedStudentId: message.confirmStudent?.id })}>Tôi xác nhận — tóm tắt riêng em này</button></div> : null}
        </div>
      </article>)}
      {send.isPending ? <p className="assistant-thinking" role="status">Trợ lý đang suy nghĩ…</p> : null}
      {lastFailed && !send.isPending ? <div className="assistant-retry"><span>Gửi chưa thành công.</span><button type="button" className="secondary" onClick={() => send.mutate({ message: lastFailed })}>Gửi lại</button></div> : null}
    </div>
    <div className="assistant-suggestions" role="group" aria-label="Câu hỏi gợi ý">
      {suggestions.map((suggestion) => <button key={suggestion} type="button" disabled={send.isPending} onClick={() => send.mutate({ message: suggestion })}>{suggestion}</button>)}
    </div>
    <form className="assistant-form" onSubmit={submit}>
      <label className="sr-only" htmlFor="assistant-input">Nội dung gửi trợ lý giáo viên</label>
      <textarea id="assistant-input" data-vn-ime rows={2} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ví dụ: Soạn một câu hỏi trắc nghiệm mức 3 về đạo hàm…" maxLength={2000} />
      <button type="submit" className="primary" disabled={send.isPending || !input.trim()}>{send.isPending ? "Đang gửi…" : "Gửi"}</button>
    </form>
  </section>;
}

// ===== Trang giáo viên bố cục 3 khung (kiểu muse.ai, giống cổng học sinh) =====
// Khung trái: cây điều hướng các mảng quản trị kèm huy hiệu số liệu. Mỗi
// mục mở rộng/thu gọn độc lập: bấm vào mục thì kết quả/mục con của nó hiện
// ngay bên dưới mục đó trong chính khung trái; bấm một dòng kết quả thì
// chi tiết hiện ở khung giữa.
// Khung giữa: vùng làm việc rộng nhất của mục đang chọn.
// Khung phải: panel kiểu Muse hiệu chỉnh cho giáo viên — avatar, thao tác
// nhanh, thẻ bao quát công việc và mục "Hôm nay" (việc chờ xử lý + hoạt
// động gần đây). Bấm biểu tượng pill ở khung phải chỉ hiện kết quả/gợi ý
// của nó ngay bên dưới thanh pill trong khung phải. Hai khung trái/phải
// giữ trạng thái riêng: bấm bên này không xóa hay thay thế kết quả đang
// hiện ở bên kia.
// Đợt 2 (05/12): Tổng quan đã bỏ nên bản tóm tắt chỉ còn số liệu cho huy
// hiệu khung trái + sheet "Thêm": số lớp, số ma trận/đề, số câu ngân hàng,
// số đơn chờ xác nhận. Các trường cũ (điểm yếu tuần, việc chờ, số câu chờ
// duyệt...) đã dọn theo trang Tổng quan.
type TeacherSummary = {
  courses: number;
  bankTotal: number;
  videoCardCount?: number;
  videoClipCount?: number;
  matrices: number; exams: number; pendingOrders: number;
  openFeedbackCount?: number;
};

// Khung trái KHÔNG có mục Trợ lý giáo viên: lối vào duy nhất của trợ lý
// là nút nổi ở góc dưới bên phải (TeacherAssistant tự dựng nút đó).
type TeacherNavItem = { key: TeacherSection; label: string; hint: string; badge?: string; icon: ReactNode };
// Biểu tượng của từng mục khung trái: ở màn hình rộng bị ẩn (CSS), ở
// chiều rộng hẹp khung trái thu thành thanh chỉ-biểu-tượng nên đây là
// thứ người dùng nhìn và bấm — mỗi mục một biểu tượng riêng, dễ phân biệt.
const navIcon = (children: ReactNode) => <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
const navIcons = {
  overview: navIcon(<><rect x="3.5" y="3.5" width="7" height="7" rx="1.6" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.6" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.6" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.6" /></>),
  book: navIcon(<><path d="M5 4.8A1.8 1.8 0 0 1 6.8 3H19v15.2H6.8A1.8 1.8 0 0 0 5 20z" /><path d="M5 20V4.8" /><path d="M19 18.2H6.8" /></>),
  students: navIcon(<><circle cx="9" cy="8" r="3.4" /><path d="M3.6 19.8c.6-3.1 2.7-4.9 5.4-4.9s4.8 1.8 5.4 4.9" /><path d="M15.8 5.1a3.4 3.4 0 0 1 0 5.8" /><path d="M17.3 15.2c1.6.7 2.6 2.2 3 4.6" /></>),
  questions: navIcon(<><circle cx="12" cy="12" r="8.6" /><path d="M9.6 9.4A2.6 2.6 0 1 1 12 12.3c-.8.3-1.1.8-1.1 1.8" /><path d="M12 17.2h.01" strokeWidth="2.8" /></>),
  matrix: navIcon(<><rect x="3.5" y="4.5" width="17" height="15" rx="1.6" /><path d="M3.5 9.7h17M3.5 14.8h17M9.2 4.5v15M14.8 4.5v15" /></>),
  video: navIcon(<><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M10.2 9.4v5.2l4.6-2.6z" fill="currentColor" stroke="none" /></>),
  eye: navIcon(<><path d="M2.8 12S6.2 5.8 12 5.8 21.2 12 21.2 12 17.8 18.2 12 18.2 2.8 12 2.8 12z" /><circle cx="12" cy="12" r="3" /></>),
  storefront: navIcon(<><path d="M4 9.8 5.3 4h13.4L20 9.8" /><path d="M4 9.8a2.9 2.9 0 0 0 5.4 1.2 2.9 2.9 0 0 0 5.2 0A2.9 2.9 0 0 0 20 9.8" /><path d="M5.2 13.4V20h13.6v-6.6" /><path d="M9.6 20v-4.4h4.8V20" /></>),
  missions: navIcon(<><path d="M9.5 6H20M9.5 12H20M9.5 18H20" /><path d="M3.9 6.2 5.1 7.4 7.3 4.9" /><path d="M3.9 12.2l1.2 1.2 2.2-2.5" /><path d="M3.9 18.2l1.2 1.2 2.2-2.5" /></>),
  pencil: navIcon(<><path d="M4.2 19.8 5.2 15.8 16.6 4.4a2.12 2.12 0 0 1 3 3L8.2 18.8z" /><path d="M14.6 6.4l3 3" /></>),
  key: navIcon(<><circle cx="8" cy="14.5" r="4.6" /><path d="M11.3 11.2 19.5 3" /><path d="M16.2 6.3l3 3" /><path d="M13.4 9.1l2.4 2.4" /></>),
  library: navIcon(<><path d="M6 3.5h13.5v17H6z" /><path d="M9.5 3.5v17" /><path d="M13 8h3.8M13 11.5h3.8M13 15h3.8" /></>),
  formula: navIcon(<><path d="M17.5 5H7l5.5 7L7 19h10.5" /><path d="M17.5 5v2.2M17.5 16.8V19" /></>),
  chat: navIcon(<><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7A2.5 2.5 0 0 1 17.5 16H10l-4.5 3.5V16H6.5A2.5 2.5 0 0 1 4 13.5z" /><path d="M8.5 9.5h7M8.5 12.5h4.5" /></>),
  profile: navIcon(<><circle cx="12" cy="8" r="3.6" /><path d="M5 20c.8-3.4 3.4-5.2 7-5.2s6.2 1.8 7 5.2" /></>),
};
// Số đầu tiên trong huy hiệu ("2 việc chờ" → "2") để hiện bong bóng số
// trên thanh biểu tượng hẹp; huy hiệu đầy đủ vẫn giữ trong tên truy cập.
// W7-2 (R41-065..066 | A2): Rút gọn huy hiệu số lượng lớn (>= 1.000 -> "26,5k") để không bao giờ đè lên icon Ngân hàng ở thanh điều hướng.
const railBadgeCount = (badge?: string): string | null => {
  const raw = badge?.match(/\d+(?:[.,]\d{3})*/)?.[0];
  if (!raw) return null;
  const num = Number(raw.replace(/[.,]/g, ""));
  if (Number.isFinite(num) && num >= 1000) {
    return `${(num / 1000).toFixed(num >= 10000 ? 1 : 1).replace(/\.0$/, "").replace(".", ",")}k`;
  }
  return raw;
};

// ===== Bottom nav màn hẹp (≤1100px, đợt 1 mục #1) =====
// Thay thanh nav trái (rộng: nhãn đầy đủ; hẹp cũ: cột icon 58px không
// nhãn) bằng thanh điều hướng cố định ở đáy màn hình, tối đa 5–6 nút có
// nhãn + icon, theo Apple HIG / Material 3. Chỉ đổi CÁCH RENDER nav ở
// màn hẹp: mọi nút gọi đúng hàm chuyển tab cũ (pickSection /
// pickTeacherSection) — không đổi logic tab, không đổi dữ liệu.
// "more": nút cuối mở bảng chọn (sheet) trượt lên trên bottom nav với
// các mục còn lại — chỉ phía HỌC SINH còn dùng (nút "Hồ sơ" mở sheet
// Tổng quan / Vào lớp / Hồ sơ học tập). Phía GIÁO VIÊN không truyền
// `more` nữa (tái cấu trúc nav 05/12: 5 tab chính đủ chỗ, nút "Thêm" bỏ
// hẳn; 4 mục chỉ chủ sở hữu cũ trong sheet chuyển vào panel hồ sơ).
// Học sinh đã vào lớp: nút "Hồ sơ" mở sheet Tổng quan / Vào lớp /
// Hồ sơ học tập (hai mục này không còn chỗ trên thanh 4 nút).
// Tái cấu trúc nav (05/12): bottom nav giáo viên đúng 5 tab — Ma trận,
// Lớp học, Đề, Video, Ngân hàng — cùng thứ tự với khung trái.
// Ở màn rộng (≥1101px) component vẫn mount nhưng CSS ẩn hẳn
// (.bottom-nav { display: none }) nên không ảnh hưởng bố cục cũ.
type BottomNavItem = { key: string; label: string; icon: ReactNode; badge?: string; active: boolean; onSelect: () => void };
function BottomNav({ tabs, more }: { tabs: BottomNavItem[]; more?: { label: string; icon: ReactNode; items: BottomNavItem[]; active: boolean } }) {
  const [moreOpen, setMoreOpen] = useState(false);
  useEscapeDismiss(moreOpen, () => setMoreOpen(false));
  return <>
    {more && moreOpen ? <div className="bottom-nav-backdrop" aria-hidden="true" onClick={() => setMoreOpen(false)} /> : null}
    {more && moreOpen ? <div className="bottom-nav-sheet" role="menu" aria-label={more.label}>
      {more.items.map((item) => <button key={item.key} type="button" role="menuitem" className={item.active ? "active" : ""} aria-current={item.active ? "page" : undefined} onClick={() => { setMoreOpen(false); item.onSelect(); }}>
        <span className="bottom-nav-sheet-icon" aria-hidden="true">{item.icon}</span>
        <span className="bottom-nav-sheet-label">{item.label}</span>
        {item.badge ? <span className="bottom-nav-sheet-badge">{typeof item.badge === "string" && (item.badge.includes("$") || item.badge.includes("\\")) ? <MathText>{item.badge}</MathText> : item.badge}</span> : null}
      </button>)}
    </div> : null}
    <nav className="bottom-nav" aria-label="Điều hướng chính">
      {tabs.map((item) => { const count = railBadgeCount(item.badge); return <button key={item.key} type="button" className={item.active ? "active" : ""} aria-pressed={item.active} aria-current={item.active ? "page" : undefined} onClick={item.onSelect}>
        <span className="bottom-nav-icon" aria-hidden="true">{item.icon}{count ? <span className="bottom-nav-count">{count}</span> : null}</span>
        <span className="bottom-nav-label">{item.label}</span>
      </button>; })}
      {more ? <button type="button" className={more.active || moreOpen ? "active" : ""} aria-pressed={moreOpen} aria-haspopup="menu" aria-expanded={moreOpen} onClick={() => setMoreOpen((open) => !open)}>
        <span className="bottom-nav-icon" aria-hidden="true">{more.icon}</span>
        <span className="bottom-nav-label">{more.label}</span>
      </button> : null}
    </nav>
  </>;
}
function teacherNavItems(s: TeacherSummary, isTeacher = false): TeacherNavItem[] {
  // Tái cấu trúc nav (05/12, theo chỉ đạo mới của Alpha): khung trái
  // giáo viên có 5 mục theo thứ tự — Khóa học (chỉ chủ sở hữu,
  // tab đầu tiên), Đề, Lớp học, Video, Ngân hàng. Giáo viên ngoài chỉ
  // thấy 4 mục sau. "Tổng quan" đã bỏ từ đợt 2; "Mặt tiền", "Giáo
  // viên", "Cài đặt AI" ở panel hồ sơ/avatar (TeacherRightPanel).
  // "Lớp học" + "Học sinh" gộp thành một mục (tab phụ chọn bên trong,
  // key "studio", label "Lớp học" cho MỌI vai trò). Huy hiệu "việc
  // chờ" của Tổng quan cũ mất theo — số chưa nộp vẫn xem được trong
  // tab Học sinh.
  if (isTeacher) {
    return [
      { key: "matrices", label: "Đề", hint: "Ma trận · đề đã tạo · thư viện đề · nhập đề", badge: s.matrices || s.exams ? `${s.matrices} ma trận · ${s.exams} đề` : undefined, icon: navIcons.matrix },
      { key: "docx-shuffle", label: "Trộn đề Word", hint: "Tiền xử lý · trộn mã đề · xem trước · tải .docx", icon: navIcons.library },
      { key: "teacher-videos", label: "Video", hint: "Bài giảng SGK · Casio · Chữa đề", badge: s.videoCardCount ? `${s.videoCardCount} thẻ (${s.videoClipCount ?? s.videoCardCount} tệp)` : undefined, icon: navIcons.video },
      { key: "bank-questions", label: "Ngân hàng", hint: "Câu hỏi · danh mục bài học", badge: s.bankTotal ? `${s.bankTotal.toLocaleString("vi-VN")} câu` : undefined, icon: navIcons.questions },
      { key: "feedback", label: "📩 Góp ý & Báo lỗi", hint: "Báo lỗi câu hỏi · video · góp ý HS", badge: s.openFeedbackCount ? `${s.openFeedbackCount} mới` : undefined, icon: navIcons.chat },
    ];
  }
  const alertCount = Number(s.pendingOrders ?? 0) + Number(s.openFeedbackCount ?? 0);
  const unifiedBadge = alertCount > 0 ? `${alertCount} cần xử lý` : s.courses ? `${s.courses} khóa` : undefined;
  return [
    { key: "studio", label: "Khóa học & Học viên", hint: "Đơn hàng · Báo lỗi · Kệ khóa · Studio 1–1", badge: unifiedBadge, icon: navIcons.book },
    { key: "matrices", label: "Đề thi", hint: "Ma trận · đề đã tạo · thư viện đề · nhập đề", badge: s.matrices || s.exams ? `${s.matrices} ma trận · ${s.exams} đề` : undefined, icon: navIcons.matrix },
    { key: "docx-shuffle", label: "Trộn đề Word", hint: "MathType Equation.DSMT4 · trộn mã đề · .docx", icon: navIcons.library },
    { key: "teacher-videos", label: "Video", hint: "Bài giảng SGK · Casio · Chữa đề", badge: s.videoCardCount ? `${s.videoCardCount} thẻ (${s.videoClipCount ?? s.videoCardCount} tệp)` : undefined, icon: navIcons.video },
    { key: "bank-questions", label: "Ngân hàng", hint: "27.717 câu hỏi · danh mục bài học", badge: s.bankTotal ? `${s.bankTotal.toLocaleString("vi-VN")} câu` : undefined, icon: navIcons.questions },
    { key: "scores", label: "Điểm số", hint: "Tổng hợp theo lớp · học sinh", icon: navIcons.missions },
  ];
}

// ===== Panel admin quản lý giáo viên tự đăng ký (chỉ chủ sở hữu) =====
// Giáo viên tự đăng ký dịch vụ cơ bản, dùng ngay không chờ duyệt.
// Quản trị không tạo tài khoản giáo viên ở đây — chỉ khóa tài khoản vi
// phạm (đăng xuất mọi phiên ngay) hoặc mở lại tài khoản đã khóa.
type TeacherRow = ApiResponse<typeof api, "listTeachers">["teachers"][number];
const teacherStatusLabels: Record<TeacherRow["status"], string> = { pending: "Đã tự đăng ký", approved: "Giáo viên", suspended: "Đã khóa" };

function TeachersAdminPanel() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<"all" | TeacherRow["status"]>("all");
  const list = useQuery({ queryKey: ["teachers", filter], queryFn: () => api.listTeachers({ status: filter === "all" ? undefined : filter }) });
  const setStatus = useMutation({
    mutationFn: ({ teacherId, action }: { teacherId: number; action: "suspend" | "reopen" | "approve" }) => api.setTeacherStatus({ teacherId, action, reason: "" }),
    onSuccess: async (_result, { action }) => { await queryClient.invalidateQueries({ queryKey: ["teachers"] }); toast.success(action === "suspend" ? "Đã khóa tài khoản giáo viên" : action === "approve" ? "Đã duyệt kích hoạt giáo viên" : "Đã mở lại tài khoản giáo viên", action === "suspend" ? "Mọi phiên đăng nhập của giáo viên đó đã bị đăng xuất." : ""); },
    onError: (error) => toast.fromError(error, "Không cập nhật được trạng thái giáo viên"),
  });
  const shuffleOverview = useQuery({ queryKey: ["docx-shuffle-admin-overview"], queryFn: async () => { const token = getTeacherToken(); const r = await fetch("/api/docx-shuffle/admin/overview", { headers: token ? { authorization: `Bearer ${token}` } : {} }); if (!r.ok) return null; return (await r.json()) as { teachers?: { id: number; credits: number; totalPurchased: number }[] }; } }); const walletByTeacherId = useMemo(() => { const map = new Map<number, { credits: number; totalPurchased: number }>(); for (const t of shuffleOverview.data?.teachers ?? []) { map.set(t.id, { credits: t.credits ?? 0, totalPurchased: t.totalPurchased ?? 0 }); } return map; }, [shuffleOverview.data]); const grantCredits = useMutation({ mutationFn: async (teacher: TeacherRow) => { const token = getTeacherToken(); const r = await fetch("/api/docx-shuffle/admin/grant-credits", { method: "POST", headers: { "content-type": "application/json", "x-requested-with": "XMLHttpRequest", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ teacherId: teacher.id, email: teacher.email, delta: 10 }) }); if (!r.ok) throw new Error(`Lỗi (${r.status})`); return r.json(); }, onSuccess: async (_res, teacher) => { await queryClient.invalidateQueries({ queryKey: ["docx-shuffle-admin-overview"] }); toast.success("Đã cộng +10 lượt trộn", `Tài khoản ${teacher.email} đã được cộng 10 lượt trộn.`); }, onError: (error) => toast.fromError(error, "Không cộng được lượt trộn") }); const teachers = list.data?.teachers ?? [];
  return <section className="teachers-admin">
    <header className="studio-heading"><div><span>Chỉ chủ sở hữu</span><h1>Giáo viên tự đăng ký</h1><p>Giáo viên tự đăng ký dịch vụ cơ bản: soạn đề, ngân hàng câu hỏi và video; không bán khóa hay mở lớp. Quản trị chỉ khóa hoặc mở lại tài khoản tại đây.</p></div></header>
    <nav className="bank-tabs" aria-label="Lọc giáo viên theo trạng thái">
      {(["all", "pending", "approved", "suspended"] as const).map((key) => <button key={key} type="button" className={filter === key ? "active" : ""} aria-pressed={filter === key} onClick={() => setFilter(key)}>{key === "all" ? "Tất cả" : teacherStatusLabels[key]}</button>)}
    </nav>
    {list.isPending ? <div className="loading">Đang tải danh sách giáo viên…</div> : list.error ? <p className="error">Không tải được danh sách giáo viên: {String(list.error)}</p> : teachers.length === 0 ? <div className="inline-empty"><b>Chưa có giáo viên nào{filter === "all" ? "" : ` ở trạng thái “${teacherStatusLabels[filter]}”`}.</b><span>Giáo viên tự đăng ký dịch vụ cơ bản sẽ hiện tại đây.</span></div> : <div className="teachers-list">{teachers.map((teacher) => <article key={teacher.id} className="teacher-admin-row">
      <div><b>{teacher.name}</b><small>{teacher.email}{teacher.phone ? ` · ${teacher.phone}` : ""}</small><small>{teacher.subject || "Chưa ghi môn dạy"}{teacher.school ? ` · ${teacher.school}` : ""}</small><small>{teacher.classCount} lớp · {teacher.studentCount} học sinh · Đăng ký {new Date(teacher.createdAt).toLocaleDateString("vi-VN")}</small>{(() => { const w = walletByTeacherId.get(teacher.id); return w ? <small>🎟 {w.credits} lượt trộn (đã nạp {w.totalPurchased})</small> : null; })()}</div>
      <div className="teacher-admin-status"><span className={`status-pill status-${teacher.status}`}>{teacherStatusLabels[teacher.status]}</span>{teacher.rejectReason ? <small>Lý do từ chối: {teacher.rejectReason}</small> : null}</div>
      <div className="row-actions">
        <button type="button" className="secondary" disabled={grantCredits.isPending} onClick={() => grantCredits.mutate(teacher)}>+10 lượt trộn</button>{teacher.status === "pending" ? <button type="button" className="primary" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ teacherId: teacher.id, action: "approve" })}>Duyệt kích hoạt</button> : null}{teacher.status !== "suspended" ? <button type="button" className="danger" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ teacherId: teacher.id, action: "suspend" })}>Khóa tài khoản</button> : null}
        {teacher.status === "suspended" ? <button type="button" className="primary" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ teacherId: teacher.id, action: "reopen" })}>Mở lại</button> : null}
      </div>
    </article>)}</div>}
    {setStatus.error ? <p className="error">{String(setStatus.error)}</p> : null}
    <p className="gate-note">Giáo viên tự đăng ký dùng ngay dịch vụ cơ bản; “Khóa tài khoản” ngăn giáo viên đó đăng nhập và đăng xuất mọi phiên của họ.</p>
  </section>;
}

const teacherAvatarPresets: { id: "mascot" | "mint" | "sun" | "ocean" | "rose"; label: string }[] = [
  { id: "mascot", label: "Linh vật mặc định" },
  { id: "mint", label: "Xanh bạc hà" },
  { id: "sun", label: "Vàng nắng" },
  { id: "ocean", label: "Xanh biển" },
  { id: "rose", label: "Hồng đào" },
];

function TeacherAvatarGraphic({
  kind,
  preset,
  url,
  name = "Giáo viên",
  size = 68,
}: {
  kind: string;
  preset: string;
  url: string | null;
  name?: string | null;
  size?: number;
}) {
  if (kind === "upload" && url) {
    return (
      <UserAvatar
        src={url}
        name={name}
        fallbackInitials="GV"
        preset={preset}
        size={size}
        imgClassName="teacher-avatar-img"
      />
    );
  }
  return (
    <span className={`teacher-avatar-preset preset-${preset}`} style={{ width: size, height: size }} aria-hidden="true">
      <TrangNguyenAvatar size={Math.round(size * 0.82)} name={name} fallbackInitials="GV" preset={preset} />
    </span>
  );
}

function TeacherAvatarMenu({ displayName = "Giáo viên" }: { displayName?: string | null }) {
  const queryClient = useQueryClient();
  const profile = useQuery({ queryKey: ["teacher-profile"], queryFn: () => api.getTeacherProfile({}) });
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const badgeRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  // Menu Đổi avatar dựng qua Portal (position: fixed, z-index cao) nên
  // không khung cha nào — panel khung phải cuộn riêng, popover, hay
  // overflow: hidden khóa cuộn — cắt được nó. Tọa độ đo từ huy hiệu bút
  // chì: mở xuống dưới khi còn chỗ, tự lật lên trên khi gần đáy màn
  // hình, luôn kẹp trong viewport (kể cả màn hẹp 390px).
  const [menuBox, setMenuBox] = useState<{ top: number; left: number; width: number } | null>(null);
  useEffect(() => {
    if (!open) { setMenuBox(null); return; }
    const place = () => {
      const badge = badgeRef.current;
      const drop = dropdownRef.current;
      if (!badge || !drop) return;
      const rect = badge.getBoundingClientRect();
      const width = Math.min(320, window.innerWidth - 16);
      const height = drop.offsetHeight;
      const left = Math.min(Math.max(8, rect.right - width), Math.max(8, window.innerWidth - width - 8));
      let top = rect.bottom + 8;
      if (top + height > window.innerHeight - 8) {
        const above = rect.top - 8 - height;
        top = above >= 8 ? above : Math.max(8, window.innerHeight - 8 - height);
      }
      setMenuBox((prev) => (prev && prev.top === top && prev.left === left && prev.width === width ? prev : { top, left, width }));
    };
    place();
    const raf = requestAnimationFrame(place);
    const observer = typeof ResizeObserver !== "undefined" && dropdownRef.current ? new ResizeObserver(place) : null;
    if (observer && dropdownRef.current) observer.observe(dropdownRef.current);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => { cancelAnimationFrame(raf); observer?.disconnect(); window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
  }, [open ]);
  useEffect(() => {
    if (!open) return;
    // Khóa cuộn panel chứa menu trong lúc menu mở (giữ đúng MỘT vùng
    // cuộn là danh sách avatar trong menu): dropdown Portal không còn
    // nằm trong cây DOM của panel nên luật CSS :has không bắt được —
    // gắn/gỡ class khóa cuộn lên khung phải gần nhất theo vòng đời menu.
    const rail = menuRef.current?.closest(".teacher-rail-right");
    rail?.classList.add("avatar-menu-open");
    const onPointerDown = (event: PointerEvent) => { if (isScrollbarPress(event)) return; const target = event.target as Node; if (menuRef.current?.contains(target) || dropdownRef.current?.contains(target)) return; setOpen(false); };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => { rail?.classList.remove("avatar-menu-open"); document.removeEventListener("pointerdown", onPointerDown); document.removeEventListener("keydown", onKeyDown); };
  }, [open ]);
  const kind = profile.data?.avatarKind ?? "mascot";
  const preset = profile.data?.avatarPreset ?? "mascot";
  const url = profile.data?.avatarUrl ?? null;
  const setPreset = useMutation({
    mutationFn: (next: "mascot" | "mint" | "sun" | "ocean" | "rose") => api.setTeacherAvatar({ preset: next }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["teacher-profile"] }); await queryClient.invalidateQueries({ queryKey: ["teacher-work-log"] }); toast.success("Đã đổi avatar", "Avatar mới đang hiện ở panel giáo viên và được lưu cho lần vào sau."); },
    onError: (error) => toast.fromError(error, "Không đổi được avatar"),
  });
  const reopen = useMutation({
    mutationFn: () => api.resetTeacherOnboarding({}),
    onSuccess: async () => { setOpen(false); await queryClient.invalidateQueries({ queryKey: ["teacher-onboarding"] }); toast.success("Đã mở lại hướng dẫn chào mừng", "Luồng chào mừng giáo viên mới đang hiện — bạn đi hết các bước hoặc bấm Để sau ở bước cuối để quay lại trang giáo viên."); },
    onError: (error) => toast.fromError(error, "Không mở lại được hướng dẫn chào mừng"),
  });
  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Ảnh avatar cần ở định dạng JPG, PNG hoặc WebP.");
      if (file.size > 6 * 1024 * 1024) throw new Error("Ảnh avatar cần nhỏ hơn 6 MB.");
      const encoded = await fileToBase64(file);
      const mime = encoded.mimeType === "image/png" || encoded.mimeType === "image/webp" ? encoded.mimeType : "image/jpeg";
      return api.uploadTeacherAvatar({ imageDataBase64: encoded.dataBase64, imageMimeType: mime });
    },
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["teacher-profile"] }); await queryClient.invalidateQueries({ queryKey: ["teacher-work-log"] }); toast.success("Đã đổi avatar", "Ảnh avatar mới đang hiện ở panel giáo viên và được lưu cho lần vào sau."); },
    onError: (error) => toast.fromError(error, "Không tải được ảnh avatar"),
  });
  return <div className="student-avatar-menu in-panel teacher-avatar-menu" ref={menuRef}>
    <span className="teacher-avatar-wrap">
      {/* Avatar trong panel chỉ để HIỂN THỊ (đúng panel mẫu Muse): bấm
          vào avatar KHÔNG mở menu Đổi avatar — đổi avatar chỉ mở từ huy
          hiệu bút chì bên dưới. */}
      <span className="student-avatar-button large teacher-avatar-button teacher-avatar-display" role="img" aria-label={`Avatar ${displayName || "giáo viên"}`}>
        <span className="student-avatar-halo" aria-hidden="true" />
        <TeacherAvatarGraphic kind={kind} preset={preset} url={url} name={displayName} size={92} />
      </span>
      <button type="button" ref={badgeRef} className="teacher-avatar-edit-badge" aria-label="Đổi avatar" title="Đổi avatar" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z" /></svg>
      </button>
    </span>
    {open ? createPortal(<div ref={dropdownRef} className="student-avatar-dropdown teacher-avatar-dropdown teacher-avatar-dropdown-portal" role="menu" aria-label="Menu tài khoản giáo viên — đổi avatar" style={menuBox ? { top: menuBox.top, left: menuBox.left, width: menuBox.width } : { top: 0, left: 0, width: 320, visibility: "hidden" }}>
      <div className="student-avatar-id"><TeacherAvatarGraphic kind={kind} preset={preset} url={url} name={displayName} size={40} /><div><b>{displayName || "Giáo viên"}</b><small>Quản trị · phạm vi thật — avatar lưu riêng theo phạm vi</small></div></div>
      <p className="teacher-avatar-menu-title" role="presentation">Đổi avatar</p>
      <div className="teacher-avatar-presets" role="group" aria-label="Chọn avatar có sẵn">
        {teacherAvatarPresets.map((item) => <button key={item.id} type="button" role="menuitemradio" aria-checked={kind !== "upload" && preset === item.id} aria-label={`Chọn avatar ${item.label}`} className={`teacher-avatar-preset-choice${kind !== "upload" && preset === item.id ? " active" : ""}`} disabled={setPreset.isPending} onClick={() => setPreset.mutate(item.id)}><TeacherAvatarGraphic kind="preset" preset={item.id} url={null} name={displayName} size={40} /><span>{item.label}</span></button>)}
      </div>
      <label className="teacher-avatar-upload">
        <span>{upload.isPending ? "Đang tải ảnh lên…" : "Tải ảnh avatar lên"}</span>
        <input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Tải ảnh avatar lên" disabled={upload.isPending} onChange={(event) => { const file = event.target.files?.[0] ?? null; event.target.value = ""; if (file) upload.mutate(file); }} />
      </label>
      <small className="gate-note">Ảnh tải lên hoặc mẫu đã chọn được lưu ở máy chủ theo tài khoản giáo viên thật — lần vào sau vẫn hiện đúng avatar này.</small>
      <button type="button" role="menuitem" className="secondary teacher-avatar-reopen" disabled={reopen.isPending} onClick={() => reopen.mutate()}>{reopen.isPending ? "Đang mở lại hướng dẫn…" : "Xem lại hướng dẫn chào mừng"}</button>
    </div>, document.body) : null}
  </div>;
}

// Nút avatar mở panel hồ sơ ở chiều rộng hẹp (≤900px, CSS
// .narrow-avatar-bar lo phần hiện/định vị: nằm GIỮA phía trên màn hình,
// ghim khi cuộn, ngay dưới mép trên của trang). Bấm nút này CHỈ mở panel hồ sơ
// giáo viên dạng lồi ra — KHÔNG mở thẳng menu Đổi avatar; đổi avatar chỉ
// từ huy hiệu bút chì trên avatar trong panel (TeacherAvatarMenu).
function TeacherAvatarLaunchButton({ onOpen, displayName = "Giáo viên" }: { onOpen: () => void; displayName?: string | null }) {
  const profile = useQuery({ queryKey: ["teacher-profile"], queryFn: () => api.getTeacherProfile({}) });
  const kind = profile.data?.avatarKind ?? "mascot";
  const preset = profile.data?.avatarPreset ?? "mascot";
  const url = profile.data?.avatarUrl ?? null;
  return <button type="button" className="narrow-avatar-launch" aria-haspopup="dialog" aria-label="Mở panel hồ sơ giáo viên" onClick={onOpen}>
    <span className="student-avatar-halo" aria-hidden="true" />
    <TeacherAvatarGraphic kind={kind} preset={preset} url={url} name={displayName} size={44} />
  </button>;
}

type AppSearchResult = ApiResponse<typeof api, "searchApp">["results"][number];

const appSearchKindOrder: AppSearchResult["kind"][] = ["course", "question", "exam", "matrix", "student", "video", "task"];
const appSearchKindLabels: Record<AppSearchResult["kind"], string> = { course: "Khóa học", question: "Câu hỏi ngân hàng", exam: "Đề đã tạo", matrix: "Ma trận", student: "Học sinh", video: "Video", task: "Nhiệm vụ" };

function AppSearchKindIcon({ kind }: { kind: AppSearchResult["kind"] }) {
  const common = { viewBox: "0 0 24 24", width: 18, height: 18, fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
  switch (kind) {
    case "course": return <svg {...common}><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5v-15z" /><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20" /></svg>;
    case "question": return <svg {...common}><path d="M9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.8.3-.9 1-.9 1.7" /><path d="M12 17.5h.01" strokeWidth="2.6" /></svg>;
    case "exam": return <svg {...common}><path d="M6 2.8h8L19 8v13.2H6z" /><path d="M13.5 3v5.5H19" /><path d="M9 13h6M9 16.5h6" /></svg>;
    case "matrix": return <svg {...common}><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></svg>;
    case "student": return <svg {...common}><circle cx="12" cy="8" r="3.6" /><path d="M5 20c.8-3.4 3.6-5 7-5s6.2 1.6 7 5" /></svg>;
    case "video": return <svg {...common}><rect x="3" y="5.5" width="18" height="13" rx="2.5" /><path d="M10.5 9.5l5 2.5-5 2.5z" fill="currentColor" stroke="none" /></svg>;
    case "task": return <svg {...common}><path d="M12 3l7 3v5c0 4.6-3 7.7-7 9-4-1.3-7-4.4-7-9V6l7-3z" /><path d="M9 12l2.2 2.2L15.5 10" /></svg>;
  }
}


function TeacherScoresView() {
  return <TeacherScoresDashboard />;
}

function TeacherStartChecklist({ summary, onCreateClass, onNavigate, isTeacher = false }: { summary: TeacherSummary; onCreateClass: () => void; onNavigate: (section: TeacherSection) => void; isTeacher?: boolean }) {
  const queryClient = useQueryClient();
  const [sampleIds, setSampleIds] = useState<{ courseId?: number; questionId?: number; lessonId?: number }>(() => { try { return JSON.parse(window.localStorage.getItem("ht-sample-data") ?? "{}") as { courseId?: number; questionId?: number; lessonId?: number }; } catch { return {}; } });
  const createSample = useMutation({
    mutationFn: async () => {
      const course = await api.saveCourse({ title: "Lớp mẫu — xóa được", grade: "Lớp 10", description: "Lớp mẫu để thử tính năng. Xóa bằng nút Xóa dữ liệu mẫu.", priceVnd: 0, status: "draft" });
      const lesson = await api.saveBankLesson({ grade: "Lớp 10", chapter: "Chương mẫu", title: "Bài mẫu — xóa được" });
      const question = await api.saveBankQuestion({ grade: "Lớp 10", lesson: "Bài mẫu — xóa được", questionType: "multiple_choice", level: 1, promptTex: "Câu hỏi mẫu: $1+1$ bằng bao nhiêu?", options: ["1", "2", "3", "4"], answerTex: "B", explanationTex: "$1+1=2$.", tags: "Mẫu", status: "draft" });
      return { courseId: course.id, lessonId: lesson.id, questionId: question.id };
    },
    onSuccess: async (ids) => { setSampleIds(ids); try { window.localStorage.setItem("ht-sample-data", JSON.stringify(ids)); } catch { /* giữ trong phiên */ } await queryClient.invalidateQueries(); toast.success("Đã tạo dữ liệu mẫu", "Lớp mẫu, bài mẫu và câu hỏi mẫu đã sẵn sàng để thử — xóa bằng một nút khi xong."); },
    onError: (error) => toast.fromError(error, "Không tạo được dữ liệu mẫu"),
  });
  const deleteSample = useMutation({
    mutationFn: async () => {
      if (sampleIds.questionId) await api.deleteBankQuestion({ id: sampleIds.questionId });
      if (sampleIds.lessonId) await api.deleteBankLesson({ id: sampleIds.lessonId }).catch(() => undefined);
      if (sampleIds.courseId) await api.deleteCourse({ id: sampleIds.courseId });
    },
    onSuccess: async () => { setSampleIds({}); try { window.localStorage.removeItem("ht-sample-data"); } catch { /* bỏ qua */ } await queryClient.invalidateQueries(); toast.success("Đã xóa dữ liệu mẫu", "Lớp mẫu, bài mẫu và câu hỏi mẫu đã được gỡ."); },
    onError: (error) => toast.fromError(error, "Không xóa được dữ liệu mẫu"),
  });
  const dispatchTeacherJump = (target: "bank-add-question" | "matrix-new" | "matrix-generate" | "exams-list") => {
    try {
      (window as unknown as { __htTeacherJumpPending?: { target: string; ts: number } }).__htTeacherJumpPending = {
        target,
        ts: Date.now(),
      };
      window.dispatchEvent(new CustomEvent("ht-teacher-jump", { detail: { target } }));
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent("ht-teacher-jump", { detail: { target } }));
      }, 90);
    } catch {
      // bỏ qua trong môi trường không có window
    }
  };
  const jumpToQuestions = () => {
    onNavigate("bank-questions");
    dispatchTeacherJump("bank-add-question");
  };
  const jumpToNewMatrix = () => {
    onNavigate("matrices");
    dispatchTeacherJump("matrix-new");
  };
  const jumpToGenerateOrExams = () => {
    onNavigate("matrices");
    if (summary.exams > 0) dispatchTeacherJump("exams-list");
    else if (summary.matrices > 0) dispatchTeacherJump("matrix-generate");
    else dispatchTeacherJump("matrix-new");
  };
  // Giáo viên tự đăng ký (dịch vụ cơ bản): checklist chỉ gồm việc thuộc
  // dịch vụ cơ bản — không tạo lớp/khóa, không dữ liệu mẫu có lớp mẫu.
  const steps = isTeacher ? [
    { done: summary.bankTotal > 0, label: "Thêm câu hỏi vào ngân hàng", action: jumpToQuestions },
    { done: summary.matrices > 0, label: "Tạo ma trận đề", action: jumpToNewMatrix },
    { done: summary.exams > 0, label: "Sinh đề và gửi link / mã đề cho học sinh", action: jumpToGenerateOrExams },
  ] : [
    { done: summary.courses > 0, label: "Tạo lớp đầu tiên", action: onCreateClass },
    { done: summary.bankTotal > 0, label: "Thêm bài học và câu hỏi vào ngân hàng", action: jumpToQuestions },
    { done: summary.matrices > 0, label: "Tạo ma trận đề", action: jumpToNewMatrix },
    { done: summary.exams > 0, label: "Sinh đề từ ma trận", action: jumpToGenerateOrExams },
  ];
  if (steps.every((step) => step.done) && !sampleIds.courseId) return null;
  return <section className="data-panel" aria-label="Checklist bắt đầu cho giáo viên mới"><div className="panel-head"><h2>Bắt đầu trong {steps.length} bước</h2><span>{isTeacher ? "Giáo viên · dịch vụ cơ bản" : "Giáo viên mới"}</span></div>
    <ol className="teacher-start-list">{steps.map((step, idx) => (
      <li key={step.label} className={`teacher-start-item${step.done ? " is-done" : ""}`}>
        <div className="teacher-start-left">
          <span className={`start-step-badge ${step.done ? "done" : "todo"}`} aria-hidden="true">
            {step.done ? (
              <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3.2 8.4l3.1 3.1 6.5-6.8" />
              </svg>
            ) : (
              idx + 1
            )}
          </span>
          <span className="start-step-label">{step.label}</span>
        </div>
        {step.done ? (
          <span className="start-step-done-pill">Hoàn tất</span>
        ) : (
          <button type="button" className="start-step-cta" onClick={step.action}>
            <span>Làm ngay</span>
            <span className="cta-arrow" aria-hidden="true">→</span>
          </button>
        )}
      </li>
    ))}</ol>
    {isTeacher ? null : <div className="row-actions">{sampleIds.courseId ? <button type="button" className="danger" disabled={deleteSample.isPending} onClick={() => deleteSample.mutate()}>{deleteSample.isPending ? "Đang xóa…" : "Xóa dữ liệu mẫu"}</button> : <button type="button" className="secondary" disabled={createSample.isPending} onClick={() => createSample.mutate()}>{createSample.isPending ? "Đang tạo…" : "Tạo lớp mẫu + ngân hàng mẫu để thử"}</button>}</div>}
  </section>;
}

function TeacherRightPanel({
  isTeacher = false,
  teacher = null,
  onOpenSearchResult,
  onClosePanel,
  onCollapseDesktopRail,
  onNavigate,
  activeSection,
  onOpenOwnerStudio,
  onOpenAssistant,
  pendingOrdersCount = 0,
}: {
  isTeacher?: boolean;
  teacher?: { name: string; email: string; phone?: string; subject?: string; province?: string; school?: string; status: string } | null;
  onOpenSearchResult: (result: AppSearchResult) => void;
  onClosePanel?: () => void;
  onCollapseDesktopRail?: () => void;
  onNavigate?: (section: TeacherSection) => void;
  activeSection?: TeacherSection;
  onOpenOwnerStudio?: () => void;
  onOpenAssistant?: () => void;
  pendingOrdersCount?: number;
}) {
  // Khung phải giữ trạng thái RIÊNG: bấm một biểu tượng pill thì kết quả
  // của nó mở rộng NGAY BÊN DƯỚI thanh pill trong chính khung phải —
  // khung giữa không đổi. Áp dụng cho cả 3 thẻ cũ (thêm câu hỏi, giao
  // nhiệm vụ, tạo mã kích hoạt — giữ nguyên, chỉ hiện gợi ý), thẻ Tìm
  // kiếm toàn app mới và thẻ Lịch sử (danh sách làm việc đổ xuống dưới,
  // cuộn trong khung phải, có tải thêm — không chuyển khung giữa nữa).
  // Giáo viên ngoài: KHÔNG có lịch sử làm việc / lịch sử tìm kiếm / mã
  // kích hoạt (chỉ chủ sở hữu) — ẩn các pill đó; avatar chỉ hiện tên +
  // trạng thái, không đổi avatar; đăng xuất thì xóa phiên giáo viên.
  const queryClient = useQueryClient();
  const [quickKey, setQuickKey] = useState("search");
  const [historyLimit, setHistoryLimit] = useState(20);
  const [searchInput, setSearchInput] = useState("");
  const workLog = useQuery({ queryKey: ["teacher-work-log", historyLimit], queryFn: () => api.listTeacherWorkLog({ limit: historyLimit }), enabled: quickKey === "history" });
  const searchHistory = useQuery({ queryKey: ["teacher-search-history"], queryFn: () => api.listTeacherSearchHistory({}), enabled: !isTeacher });
  const teacherProfile = useQuery({ queryKey: ["teacher-profile"], queryFn: () => api.getTeacherProfile({}), enabled: isTeacher });
  const teacherLogout = useMutation({
    mutationFn: async () => {
      await fetch("/api/auth/staff-logout", { method: "POST", credentials: "same-origin", headers: makeStaffAuthHeaders(), body: "{}" });
      return { ok: true };
    },
    onSuccess: () => { setTeacherToken(null); window.location.assign("/"); },
    onError: () => { setTeacherToken(null); window.location.assign("/"); },
  });
  // Đổi mật khẩu giáo viên ngoài trong panel hồ sơ (chủ sở hữu dùng mật
  // khẩu owner riêng, đặt lại bằng bun run owner:reset — không qua đây).
  const [passwordFormOpen, setPasswordFormOpen] = useState(false);
  const changeTeacherPassword = useMutation({
    mutationFn: (input: { newPassword: string; currentPassword?: string }) => api.setTeacherPassword({ ...input, teacherToken: getTeacherToken() ?? "" }),
    onSuccess: () => { setPasswordFormOpen(false); toast.success("Đã đổi mật khẩu", "Lần sau đăng nhập bằng mật khẩu mới. Các phiên khác đã bị đăng xuất."); },
    onError: (error) => toast.fromError(error, "Không đổi được mật khẩu"),
  });
  // Tự xóa tài khoản (Apple 5.1.1): chỉ giáo viên ngoài — chủ sở hữu
  // không bao giờ thấy nút này (máy chủ cũng chặn). Máy chủ trả về số
  // lượng khóa học / đề thư viện / đơn chưa xử lý nếu bị chặn.
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const [deleteBlockers, setDeleteBlockers] = useState<{ courses: number; libraryExams: number; pendingOrders: number } | null>(null);
  const [deletePassword, setDeletePassword] = useState("");
  const [profileOpen, setProfileOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [profileForm, setProfileForm] = useState({ name: teacher?.name ?? "", email: teacher?.email ?? "", phone: teacher?.phone ?? "", subject: teacher?.subject ?? "", province: teacher?.province ?? "", school: teacher?.school ?? "" });
  const profileLibraryList = useQuery({
    queryKey: ["exam-library-provinces-teacher"],
    queryFn: () => api.listExamLibrary({ limit: 1 }),
    enabled: isTeacher && profileOpen,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const profileSchoolOptions = useMemo(
    () => (profileLibraryList.data ? schoolOptionsFor(profileLibraryList.data, profileForm.province) : []),
    [profileLibraryList.data, profileForm.province],
  );
  const profileCatalogNames = useMemo(
    () => (profileLibraryList.data ? catalogSchoolNames(profileLibraryList.data) : new Set<string>()),
    [profileLibraryList.data],
  );
  const changeProfileProvince = (next: string) => {
    setProfileForm((c) => {
      const clearSchool =
        c.school &&
        profileCatalogNames.has(c.school) &&
        profileLibraryList.data &&
        !schoolOptionsFor(profileLibraryList.data, next).includes(c.school);
      return { ...c, province: next, school: clearSchool ? "" : c.school };
    });
  };
  const updateProfile = useMutation({
    mutationFn: () => api.updateTeacherProfile(profileForm),
    onSuccess: async () => { setProfileOpen(false); await queryClient.invalidateQueries({ queryKey: ["workspace"] }); toast.success("Đã cập nhật hồ sơ", "Tên và email đăng nhập mới đã được lưu."); },
    onError: (error) => toast.fromError(error, "Không cập nhật được hồ sơ"),
  });
  const deleteTeacherAccount = useMutation({
    mutationFn: () => api.deleteTeacherAccount({ currentPassword: deletePassword || undefined }),
    onSuccess: (result) => {
      if (result.blocked) { setDeleteBlockers({ courses: result.courses, libraryExams: result.libraryExams, pendingOrders: result.pendingOrders }); return; }
      setTeacherToken(null); window.location.reload();
    },
    onError: (error) => toast.fromError(error, "Không xóa được tài khoản"),
  });
  const searchAbortRef = useRef<AbortController | null>(null);
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchData, setSearchData] = useState<{ query: string; results: AppSearchResult[] } | null>(null);
  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
    };
  }, [activeSection]);
  const clearHistory = useMutation({
    mutationFn: () => api.clearTeacherSearchHistory({}),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["teacher-search-history"] }); toast.success("Đã xóa lịch sử tìm kiếm", "Danh sách “Tìm kiếm gần đây” trong phạm vi này đã được làm trống."); },
    onError: (error) => toast.fromError(error, "Không xóa được lịch sử tìm kiếm"),
  });
  const runSearch = (raw: string) => {
    const query = raw.trim();
    if (!query) return;
    setSearchInput(query);
    searchAbortRef.current?.abort();
    const ctrl = new AbortController();
    searchAbortRef.current = ctrl;
    setSearchBusy(true);
    api
      .searchApp({ query })
      .then(async (res) => {
        if (ctrl.signal.aborted) return;
        setSearchData(res);
        await queryClient.invalidateQueries({ queryKey: ["teacher-search-history"] });
      })
      .catch((error) => {
        if (ctrl.signal.aborted) return;
        toast.fromError(error, "Không tìm kiếm được");
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setSearchBusy(false);
      });
  };
  const search = { isPending: searchBusy, data: searchData };
  const searchResults = searchData?.results ?? [];
  return <section className="muse-panel teacher-panel" aria-label="Panel giáo viên: thao tác nhanh">
    {onCollapseDesktopRail ? (
      <button
        type="button"
        className="teacher-rail-collapse-btn"
        title="Thu gọn cột phải để mở rộng khung làm việc trên máy tính"
        onClick={onCollapseDesktopRail}
      >
        ⇔ Mở rộng khung làm việc
      </button>
    ) : null}
    {onClosePanel ? <button type="button" className="profile-panel-close" aria-label="Đóng panel hồ sơ" onClick={onClosePanel}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" /></svg></button> : null}
    <div className="muse-profile">
      {isTeacher ? <><TeacherAvatarGraphic kind={teacherProfile.data?.avatarKind ?? "mascot"} preset={teacherProfile.data?.avatarPreset ?? "mint"} url={teacherProfile.data?.avatarUrl ?? null} name={teacher?.name ?? "Giáo viên"} size={68} />
      <b className="muse-profile-name">{teacher?.name ?? "Giáo viên"}</b>
      <span className="muse-profile-status" title={`Đã kết nối · ${teacher?.status === "suspended" ? "Đã khóa" : "Giáo viên · dịch vụ cơ bản"}`}><i aria-hidden="true" /><span className="muse-profile-status-text">Đã kết nối · {teacher?.status === "suspended" ? "Đã khóa" : "Giáo viên · dịch vụ cơ bản"}</span></span>
      <div className="profile-action-row">
        <button type="button" className="text-button muted" onClick={() => { setProfileForm({ name: teacher?.name ?? "", email: teacher?.email ?? "", phone: teacher?.phone ?? "", subject: teacher?.subject ?? "", province: teacher?.province ?? "", school: teacher?.school ?? "" }); setProfileOpen((value) => !value); }}>Hồ sơ</button>
        <button type="button" className="text-button muted" aria-expanded={accountOpen} onClick={() => setAccountOpen((value) => !value)}>Tài khoản</button>
      </div></> : <><TeacherAvatarMenu displayName="Giáo viên" />
      <b className="muse-profile-name">Giáo viên</b>
      <span className="muse-profile-status" title="Đã kết nối · Quản trị"><i aria-hidden="true" /><span className="muse-profile-status-text">Đã kết nối · Quản trị</span></span>
      {/* Đăng xuất owner thì dọn HẾT cache (không chỉ workspace): các
          query ngân hàng / học sinh / mã kích hoạt đang giữ dữ liệu phạm
          vi chủ sở hữu — để lại là bộ đếm hiện số cũ sau khi đổi tài khoản. */}
      <button type="button" className="text-button muted" onClick={async () => { try { await fetch("/api/auth/staff-logout", { method: "POST", credentials: "same-origin", headers: makeStaffAuthHeaders(), body: "{}" }); } catch { /* vẫn thoát khỏi trang quản trị */ } setTeacherToken(null); await queryClient.invalidateQueries(); toast.success("Đã đăng xuất", "Phiên đăng nhập giáo viên đã đóng."); }}>Đăng xuất</button></>}
    </div>
    {isTeacher && accountOpen ? <section className="teacher-panel-result account-section" aria-label="Tài khoản giáo viên">
      <h3 className="settings-section-title">Tài khoản</h3>
      <dl className="account-info">
        <div><dt>Họ và tên</dt><dd>{teacher?.name ?? "Giáo viên"}</dd></div>
        <div><dt>Email (Gmail)</dt><dd>{teacher?.email ?? "—"}</dd></div>
        <div><dt>Tên đăng nhập</dt><dd>{teacher?.email ?? "—"}</dd></div>
        {teacher?.phone ? <div><dt>Số điện thoại</dt><dd>{teacher.phone}</dd></div> : null}
        {teacher?.subject ? <div><dt>Môn dạy</dt><dd>{teacher.subject}</dd></div> : null}
        {teacher?.province ? <div><dt>Tỉnh / Sở GD&ĐT</dt><dd>{teacher.province}</dd></div> : null}
        {teacher?.school ? <div><dt>Trường giảng dạy</dt><dd>{teacher.school}</dd></div> : null}
        <div><dt>Trạng thái</dt><dd>{teacher?.status === "suspended" ? "Đã khóa" : "Giáo viên · dịch vụ cơ bản"}</dd></div>
      </dl>
      <button type="button" className="text-button" onClick={() => setPasswordFormOpen((value) => !value)}>Đổi mật khẩu</button>
      {passwordFormOpen ? <PasswordSetForm requireCurrent title="Đổi mật khẩu đăng nhập của bạn — nhập đúng mật khẩu cũ mới đổi được." submitLabel="Đổi mật khẩu" cancelLabel="Hủy" busy={changeTeacherPassword.isPending} onSubmit={(password, currentPassword) => changeTeacherPassword.mutate({ newPassword: password, currentPassword })} onCancel={() => setPasswordFormOpen(false)} /> : null}
      <div className="settings-section"><button type="button" className="text-button" disabled={teacherLogout.isPending} onClick={() => teacherLogout.mutate()}>{teacherLogout.isPending ? "Đang đăng xuất…" : "Đăng xuất"}</button></div>
      <div className="settings-section settings-section-danger">
        <button type="button" className="text-button danger-text" onClick={() => setDeleteAccountOpen((value) => !value)}>Xóa tài khoản</button>
        {deleteAccountOpen ? <div className="delete-account-box" role="alertdialog" aria-label="Xác nhận xóa tài khoản">
          <b>Xóa tài khoản giáo viên?</b>
          <p>Cảnh báo: thao tác này không thể hoàn tác. Sẽ xóa vĩnh viễn tài khoản, phiên đăng nhập, thông báo đẩy và thông tin thanh toán đã lưu của bạn.</p>
          <p>Bạn chỉ xóa được khi không còn khóa học, đề thư viện hay đơn chưa xử lý nào — hãy xóa các nội dung đó trong trang quản trị trước.</p>
          <PasswordField label="Mật khẩu hiện tại để xác nhận" value={deletePassword} onChange={setDeletePassword} placeholder="Nhập mật khẩu đang dùng" autoComplete="current-password" />
          {deleteBlockers ? <p className="danger-text">Chưa xóa được vì bạn còn: {[deleteBlockers.courses ? `${deleteBlockers.courses} khóa học` : null, deleteBlockers.libraryExams ? `${deleteBlockers.libraryExams} đề thư viện` : null, deleteBlockers.pendingOrders ? `${deleteBlockers.pendingOrders} đơn chưa xử lý` : null].filter(Boolean).join(" · ")}. Hãy xóa hoặc xử lý xong rồi thử lại.</p> : null}
          <div className="form-actions"><button type="button" className="danger" disabled={deleteTeacherAccount.isPending} onClick={() => deleteTeacherAccount.mutate()}>{deleteTeacherAccount.isPending ? "Đang xóa…" : "Xóa tài khoản của tôi"}</button><button type="button" className="secondary" onClick={() => { setDeleteAccountOpen(false); setDeleteBlockers(null); }}>Hủy</button></div>
        </div> : null}
      </div>
    </section> : null}
    {isTeacher && profileOpen ? <form className="teacher-panel-result" onSubmit={(event) => { event.preventDefault(); updateProfile.mutate(); }}>
      <p className="gate-note">Hồ sơ giáo viên — sửa tên, email đăng nhập và thông tin liên hệ.</p>
      <Field required label="Họ và tên"><input value={profileForm.name} onChange={(e) => setProfileForm((c) => ({ ...c, name: e.target.value }))} required minLength={2} maxLength={120} autoComplete="name" /></Field>
      <Field required label="Email đăng nhập"><input type="email" value={profileForm.email} onChange={(e) => setProfileForm((c) => ({ ...c, email: e.target.value }))} required maxLength={200} autoComplete="email" /></Field>
      <Field label="Số điện thoại"><input value={profileForm.phone} onChange={(e) => setProfileForm((c) => ({ ...c, phone: e.target.value }))} maxLength={30} autoComplete="tel" /></Field>
      <Field label="Môn dạy"><input value={profileForm.subject} onChange={(e) => setProfileForm((c) => ({ ...c, subject: e.target.value }))} maxLength={80} /></Field>
      <div style={{ padding: "10px 12px", borderRadius: 10, background: "rgba(31, 138, 112, 0.08)", border: "1px solid rgba(31, 138, 112, 0.35)", fontSize: 12.5, lineHeight: 1.5, margin: "6px 0" }}>
        {TEACHER_PROVINCE_SCHOOL_HINT}
      </div>
      <Field label="Tỉnh / Thành phố (Sở GD&ĐT)">
        {profileLibraryList.data ? (
          <div style={{ display: "grid", gap: 6 }}>
            <ProvinceSelect list={profileLibraryList.data} value={profileForm.province} onChange={changeProfileProvince} ariaLabel="Chọn tỉnh / thành phố (Sở GD&ĐT)" />
            <input value={profileForm.province} onChange={(e) => setProfileForm((c) => ({ ...c, province: e.target.value }))} maxLength={120} autoComplete="off" placeholder="Hoặc gõ tự do tên Tỉnh / Sở GD&ĐT" />
          </div>
        ) : (
          <input value={profileForm.province} onChange={(e) => setProfileForm((c) => ({ ...c, province: e.target.value }))} maxLength={120} autoComplete="off" placeholder="Ví dụ: Tây Ninh" />
        )}
      </Field>
      <Field label="Trường giảng dạy">
        {profileLibraryList.data ? (
          <SchoolCombobox value={profileForm.school} onChange={(next) => setProfileForm((c) => ({ ...c, school: next }))} options={profileSchoolOptions} ariaLabel="Chọn hoặc nhập trường giảng dạy" placeholder={profileForm.province ? "Chọn trường trong tỉnh hoặc gõ tự do…" : "Gõ tên trường giảng dạy"} />
        ) : (
          <input value={profileForm.school} onChange={(e) => setProfileForm((c) => ({ ...c, school: e.target.value }))} maxLength={140} autoComplete="off" placeholder="Ví dụ: THPT Hoàng Lê Kha" />
        )}
      </Field>
      {updateProfile.error ? <p className="error">{String(updateProfile.error)}</p> : null}
      <div className="form-actions"><button type="submit" className="primary" disabled={updateProfile.isPending}>{updateProfile.isPending ? "Đang lưu…" : "Lưu hồ sơ"}</button><button type="button" className="secondary" onClick={() => setProfileOpen(false)}>Hủy</button></div>
    </form> : null}
    {/* Tái cấu trúc nav (05/12): các mục quản trị cũ ở khung trái /
        sheet "Thêm" chuyển vào panel hồ sơ này — bấm thì điều hướng
        đúng section như cũ. "Khóa học" giờ là tab đầu tiên ở khung
        trái / bottom nav nên không còn ở đây; "Mặt tiền" không bao giờ
        sáng active vì khi mở xem trước thì component đã return sớm ở
        màn xem trước. */}
    {!isTeacher ? (
      <nav className="teacher-panel-admin" aria-label="Mục quản trị">
        {onOpenOwnerStudio ? (
          <button
            type="button"
            className="app-search-row"
            onClick={() => {
              onClosePanel?.();
              onOpenOwnerStudio();
            }}
          >
            <span className="app-search-row-icon" aria-hidden="true">{navIcons.storefront}</span>
            <span className="app-search-row-copy">
              <b>Quản Trị Toàn Trang</b>
              <small>{pendingOrdersCount > 0 ? `${pendingOrdersCount} đơn chờ xử lý · Kệ hàng & SePay` : "Kệ hàng · SePay · Giao diện"}</small>
            </span>
            <span className="app-search-row-arrow" aria-hidden="true">→</span>
          </button>
        ) : null}
        {onOpenAssistant ? (
          <button
            type="button"
            className="app-search-row"
            onClick={() => {
              onClosePanel?.();
              onOpenAssistant();
            }}
          >
            <span className="app-search-row-icon" aria-hidden="true">{navIcons.chat}</span>
            <span className="app-search-row-copy">
              <b>Trợ lý giáo viên</b>
              <small>Soạn câu hỏi nháp · Tóm tắt lớp</small>
            </span>
            <span className="app-search-row-arrow" aria-hidden="true">→</span>
          </button>
        ) : null}
        {([
          { key: "storefront", label: "Mặt tiền", path: "/", badge: undefined, icon: navIcons.eye },
          { key: "teachers", label: "Giáo viên", path: "/giao-vien", badge: undefined, icon: navIcons.students },
          { key: "ai-settings", label: "Cài đặt AI", path: "/cai-dat-ai", badge: undefined, icon: navIcons.key },
        ] as { key: TeacherSection; label: string; path: string; badge?: string; icon: ReactNode }[]).map((item) => {
          const currentPathSection = typeof window !== "undefined" ? sectionForPath(window.location.pathname) : null;
          const resolvedSection = activeSection ?? currentPathSection ?? undefined;
          const isCurrent =
            resolvedSection === item.key &&
            (item.key === "storefront" || !currentPathSection || currentPathSection === item.key);
          return (
          <button
            key={item.key}
            type="button"
            data-admin-nav-key={item.key}
            data-admin-nav-path={item.path}
            className={`app-search-row${isCurrent ? " active" : ""}`}
            aria-current={isCurrent ? "page" : undefined}
            aria-pressed={isCurrent}
            onClick={(e) => {
              e.currentTarget.blur();
              onNavigate?.(item.key);
            }}
          >
            <span className="app-search-row-icon" aria-hidden="true">{item.icon}</span>
            <span className="app-search-row-copy">
              <b>{item.label}</b>
              {item.badge ? (
                <small>
                  {typeof item.badge === "string" && (item.badge.includes("$") || item.badge.includes("\\")) ? (
                    <MathText>{item.badge}</MathText>
                  ) : (
                    item.badge
                  )}
                </small>
              ) : null}
            </span>
            <span className="app-search-row-arrow" aria-hidden="true">→</span>
          </button>
          );
        })}
      </nav>
    ) : null}
    <div className="muse-pillbar teacher-pillbar teacher-pillbar-3" role="group" aria-label="Thao tác nhanh của giáo viên">
      <button type="button" className={quickKey === "search" ? "active" : ""} aria-pressed={quickKey === "search"} aria-label="Tìm kiếm toàn app" title="Tìm kiếm toàn app" onClick={() => setQuickKey("search")}><span className="teacher-pill-icon"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.8-3.8" /></svg></span><span className="teacher-pill-label">Tìm kiếm</span></button>
      <button type="button" className={quickKey === "history" ? "active" : ""} aria-pressed={quickKey === "history"} aria-label="Lịch sử làm việc" title="Lịch sử làm việc" onClick={() => setQuickKey("history")}><span className="teacher-pill-icon"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 12a8.5 8.5 0 1 1 2.5 6" /><path d="M3.5 12H7M3.5 12l2-2.5" /><path d="M12 7.5V12l3 2" /></svg></span><span className="teacher-pill-label">Lịch sử</span></button>
      <button type="button" className={quickKey === "appearance" ? "active" : ""} aria-pressed={quickKey === "appearance"} aria-label="Giao diện website" title="Giao diện website" onClick={() => setQuickKey("appearance")}><span className="teacher-pill-icon"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-.9 2-1.9 0-.8-.6-1.3-.6-2.1 0-.9.8-1.6 1.8-1.6h1.8a5 5 0 0 0 5-5C22 6.4 17.5 3 12 3z" /><circle cx="7.5" cy="10.5" r="1.15" fill="currentColor" stroke="none" /><circle cx="11" cy="6.8" r="1.15" fill="currentColor" stroke="none" /><circle cx="15.5" cy="8.3" r="1.15" fill="currentColor" stroke="none" /></svg></span><span className="teacher-pill-label">Giao diện</span></button>
    </div>
    {quickKey === "search" ? <div className="teacher-panel-result app-search-panel" role="region" aria-label="Tìm kiếm toàn app">
      <form className="app-search-box" onSubmit={(event) => { event.preventDefault(); runSearch(searchInput); }}>
        <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.8-3.8" /></svg>
        <span className="sr-only">Tìm kiếm toàn app</span>
        <input type="search" data-vn-ime value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Tìm khóa học, câu hỏi, đề, học sinh…" aria-label="Tìm kiếm toàn app" />
        <button type="submit" className="app-search-submit" disabled={search.isPending || !searchInput.trim()}>{search.isPending ? "Đang tìm…" : "Tìm"}</button>
      </form>
      {isTeacher ? null : (searchHistory.data?.queries.length ? <div className="search-recent">
        <div className="search-recent-head"><b>Tìm kiếm gần đây</b><button type="button" className="text-button muted" disabled={clearHistory.isPending} onClick={() => clearHistory.mutate()}>Xóa lịch sử</button></div>
        <div className="search-recent-chips">{searchHistory.data.queries.map((query) => <button key={query} type="button" className="search-recent-chip" aria-label={`Tìm lại: ${query}`} onClick={() => runSearch(query)}><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M3.5 12a8.5 8.5 0 1 1 2.5 6" /><path d="M3.5 12H7M3.5 12l2-2.5" /><path d="M12 7.5V12l3 2" /></svg>{query}</button>)}</div>
      </div> : null)}
      {search.isPending ? <p className="teacher-panel-note">Đang tìm trong toàn app…</p> : search.data ? (searchResults.length ? <div className="app-search-results" aria-label={`Kết quả tìm kiếm cho “${search.data.query}”`}>
        {appSearchKindOrder.map((kind) => {
          const group = searchResults.filter((result) => result.kind === kind);
          if (!group.length) return null;
          return <div key={kind} className="app-search-group">
            <span className="app-search-group-title">{appSearchKindLabels[kind]} · {group.length}</span>
            {group.map((result) => <button key={`${result.kind}-${result.refId}`} type="button" className="app-search-row" aria-label={`Mở ${appSearchKindLabels[kind]}: ${result.title}`} onClick={() => onOpenSearchResult(result)}>
              <span className="app-search-row-icon"><AppSearchKindIcon kind={result.kind} /></span>
              <span className="app-search-row-copy"><b>{typeof result.title === "string" && (result.title.includes("$") || result.title.includes("\\")) ? <MathText>{result.title}</MathText> : result.title}</b><small>{result.meta}</small></span>
              <span className="app-search-row-arrow" aria-hidden="true">→</span>
            </button>)}
          </div>;
        })}
      </div> : <div className="search-empty compact">
        <b>Không tìm thấy kết quả nào cho “{search.data.query}”</b>
        <span>Thử từ khóa ngắn hơn hoặc kiểm tra lại chính tả — kết quả chỉ gồm nội dung trong phạm vi tài khoản của bạn.</span>
      </div>) : <p className="teacher-panel-note">Gõ từ khóa rồi bấm Tìm — kết quả hiện ngay bên dưới, nhóm theo loại. Bấm một kết quả để mở đúng mục đó ở khung giữa.</p>}
    </div> : null}
    {quickKey === "history" ? <div className="teacher-panel-result teacher-panel-history" role="region" aria-label="Lịch sử làm việc — mở rộng trong khung phải">
      <b className="teacher-panel-history-title">Lịch sử làm việc</b>
      <p className="teacher-panel-note">Việc bạn đã làm trong các lần vào trước — lưu ở máy chủ, mới nhất lên đầu.</p>
      {workLog.isPending ? <p className="teacher-panel-note">Đang tải lịch sử làm việc…</p> : workLog.error ? <p className="error">Không tải được lịch sử làm việc: {String(workLog.error)}</p> : workLog.data?.entries.length ? <>
        <div className="teacher-history-scroll" aria-label="Danh sách lịch sử làm việc">
          {workLog.data.entries.map((entry) => <div key={entry.id} className="teacher-history-row"><span className="teacher-history-dot" aria-hidden="true" /><span className="teacher-history-copy"><b>{entry.action}</b>{entry.detail ? <small>{entry.detail}</small> : null}<small className="teacher-history-time">{formatDateTime(entry.createdAt)}</small></span></div>)}
        </div>
        {workLog.data.entries.length >= historyLimit && historyLimit < 100 ? <button type="button" className="secondary teacher-history-more" onClick={() => setHistoryLimit((value) => Math.min(100, value + 20))}>Tải thêm lịch sử</button> : null}
      </> : <p className="teacher-panel-note">Chưa ghi nhận việc nào. Các thao tác quản trị (tạo khóa học, thêm câu hỏi, giao nhiệm vụ, đổi avatar…) sẽ tự lưu vào đây.</p>}
    </div> : null}
    {quickKey === "appearance" ? <div className="teacher-panel-result appearance-panel" role="region" aria-label="Giao diện website — chọn họ màu">
      <ColorThemePicker />
    </div> : null}
  </section>;
}

export function App() {
  const queryClient = useQueryClient();
  useStorefrontUiConfigV35();
  const [publicRoutePath, setPublicRoutePath] = useState<string>(() => {
    try { return window.location.pathname; } catch { return "/"; }
  });
  useEffect(() => {
    const syncPath = () => {
      try { setPublicRoutePath(window.location.pathname); } catch { /* ignore */ }
    };
    window.addEventListener("popstate", syncPath);
    return () => window.removeEventListener("popstate", syncPath);
  }, []);
  const navigatePublicRoute = (nextPath: string) => {
    try {
      window.history.pushState({}, "", nextPath);
      const parsed = new URL(nextPath, window.location.origin);
      setPublicRoutePath(parsed.pathname);
      window.dispatchEvent(new PopStateEvent("popstate"));
      const root = document.querySelector<HTMLElement>("[data-generated-space-root]");
      if (root) root.scrollTo({ top: 0 });
      window.scrollTo({ top: 0 });
    } catch {
      window.location.assign(nextPath);
    }
  };
  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => api.getWorkspace({}) });
  // Số liệu bao quát cho khung trái/phải của trang giáo viên: dùng đúng
  // query key của các màn hình con nên React Query dùng chung cache,
  // không tải trùng. Chỉ bật khi đang ở phía quản trị (chủ sở hữu, giáo
  // viên ngoài) để người ngoài không gọi thừa.
  const teacherScope = Boolean(workspace.data?.isOwner || workspace.data?.teacher);
  const [ownerStudioModalOpen, setOwnerStudioModalOpen] = useState(false);
  const [ownerBlocksDrawerOpen, setOwnerBlocksDrawerOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const ownerPendingShowroomCount = useOwnerPendingShowroomOrdersCountV35(Boolean(workspace.data?.isOwner));
  const bankShell = useQuery({ queryKey: ["question-bank"], queryFn: () => api.listQuestionBank({ search: "", limit: 0, offset: 0 }), enabled: teacherScope });
  const siteShell = useQuery({ queryKey: ["site-content"], queryFn: () => siteApi.getSiteContent({}), enabled: teacherScope, staleTime: 60_000 });
  const feedbackShell = useQuery({ queryKey: ["admin-student-feedback", "shell-count"], queryFn: () => api.listStudentFeedback({ status: "open", category: "all", limit: 1, offset: 0 }), enabled: teacherScope, staleTime: 60_000 });
  // Đợt 2 (05/12): chỉ bankShell còn đọc .data (huy hiệu khung trái);
  // 2 query dưới chỉ để làm ấm cache cho tab Học sinh / Kho video (cùng
  // query key với màn con nên mở tab ra là có dữ liệu ngay, không tải
  // trùng) — gọi không gán biến để khỏi vướng noUnusedLocals.
  useQuery({ queryKey: ["student-insights"], queryFn: () => api.listStudentInsights({}), enabled: false });
  useQuery({ queryKey: ["video-catalog-facets", "staff", {}], queryFn: () => api.getVideoCatalogFacets({}), enabled: false });
  // Luồng chào mừng chỉ dành cho chủ sở hữu — giáo viên ngoài không đi luồng này.
  const onboarding = useQuery({ queryKey: ["teacher-onboarding"], queryFn: () => api.getTeacherOnboarding({}), enabled: Boolean(workspace.data?.isOwner) });
  // Phiên giáo viên hết hạn: máy chủ từ chối getWorkspace khi token cũ
  // còn trong localStorage — xóa token rồi tải lại workspace để về trang
  // công khai (giáo viên đăng nhập lại bằng mật khẩu hoặc mã email mới).
  useEffect(() => {
    if (workspace.error && getTeacherToken() && /hết hạn/i.test(String(workspace.error))) {
      setTeacherToken(null);
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    }
  }, [workspace.error, queryClient]);
  const [teacherSection, setTeacherSection] = useState<TeacherSection>(() => { try { const qs = new URLSearchParams(window.location.search); if (qs.get("tron-de") === "1") { try { window.localStorage.setItem("ht-teacher-section", "docx-shuffle"); } catch { /* giữ trong phiên */ } return "docx-shuffle"; } const detail = readHistoryDetail(); if (detail?.kind === "course") return "studio"; const fromPath = sectionForPath(window.location.pathname); if (fromPath) { try { window.localStorage.setItem("ht-teacher-section", fromPath); } catch { /* giữ trong phiên */ } return fromPath; } const saved = window.localStorage.getItem("ht-teacher-section"); const legacy = legacyTeacherSection(saved); if (legacy) return legacy; return TEACHER_SECTIONS.includes(saved as TeacherSection) ? (saved as TeacherSection) : "matrices"; } catch { return "matrices"; } });
  const [bankTab, setBankTab] = useState<BankTab>(() => { try { return bankTabForPath(window.location.pathname) ?? legacyBankTab(window.localStorage.getItem("ht-teacher-section")) ?? bankTabForSection(teacherSection) ?? "questions"; } catch { return bankTabForSection(teacherSection) ?? "questions"; } });
  const [studentTab, setStudentTab] = useState<StudentTab>("tasks");
  const pickTeacherSection = (next: TeacherSection, pushUrl = true) => {
    setTeacherSection(next);
    const mapped = bankTabForSection(next);
    if (mapped) setBankTab(mapped);
    setSelectedId(null);
    setCreating(false);
    try { window.localStorage.setItem("ht-teacher-section", next); } catch { /* Trình duyệt chặn lưu trữ thì chỉ giữ trong phiên. */ }
    if (pushUrl) syncSectionUrl(next, mapped);
  };
  // Nút Back/Forward của trình duyệt: khôi phục đúng mục theo lịch sử.
  // Mỗi lần đổi mục, pickTeacherSection đã ghi mục vào history.state; tải
  // trang lần đầu thì ghi đè mục hiện tại vào entry đó để Back về được.
  useEffect(() => {
    try { window.history.replaceState({ ...(window.history.state ?? {}), section: teacherSection }, ""); } catch { /* giữ trong phiên */ }
    const onPopState = (event: PopStateEvent) => {
      // AUD-40: entry chi tiết (đề thư viện / khóa học / đề đã tạo) thì
      // khôi phục đúng trang chi tiết đó; chi tiết do component con giữ
      // (thư viện, đề đã tạo) thì chỉ đồng bộ mục, component con tự mở
      // lại chi tiết của nó qua listener riêng.
      const detail = readHistoryDetail(event.state);
      if (detail?.kind === "learner-course") { setLearnerCourseId(detail.id); setLearnerLessonId(detail.lessonId ?? null); return; }
      if (detail?.kind === "course") {
        setTeacherSection("studio"); setSelectedId(detail.id);
        try { window.localStorage.setItem("ht-teacher-section", "studio"); } catch { /* giữ trong phiên */ }
        return;
      }
      // Entry không còn chi tiết nào: khóa học đang mở (nếu có) đã đóng.
      setLearnerCourseId(null); setLearnerLessonId(null);
      // Cổng học sinh (/hoc/*) có listener popstate riêng trong
      // StudentPortal (khóa `studentSection`); entry HS không mang
      // state.section của GV nên bỏ qua để khỏi đụng mục giáo viên.
      // Entry chi tiết learner-course đã xử lý ở trên nên không tới đây.
      if (window.location.pathname.startsWith("/hoc/")) return;
      if (detail) {
        const detailSection = (event.state as { section?: unknown } | null)?.section;
        if (typeof detailSection === "string" && TEACHER_SECTIONS.includes(detailSection as TeacherSection)) {
          setTeacherSection(detailSection as TeacherSection);
          const detailTab = bankTabForSection(detailSection as TeacherSection);
          if (detailTab) setBankTab(detailTab);
          // Entry ở /thu-vien hay /de thì tab con suy từ URL (Thư viện
          // đề / Đề đã tạo), không reset về tab mặc định của mục.
          const pathTab = bankTabForPath(window.location.pathname);
          if (pathTab) setBankTab(pathTab);
          try { window.localStorage.setItem("ht-teacher-section", detailSection); } catch { /* giữ trong phiên */ }
        } else if (typeof detailSection === "string" && legacyTeacherSection(detailSection)) {
          // Entry cũ trỏ mục đã bỏ ("overview"/"catalog" → "matrices",
          // "bank-import"/"library"/"exams" → mục gộp, "bank-videos" → Video…).
          const mapped = legacyTeacherSection(detailSection) as TeacherSection;
          setTeacherSection(mapped);
          const legacyTab = legacyBankTab(detailSection) ?? bankTabForSection(mapped);
          if (legacyTab) setBankTab(legacyTab);
          try { window.localStorage.setItem("ht-teacher-section", mapped); } catch { /* giữ trong phiên */ }
        }
        return;
      }
      const stateObj = event.state as { section?: unknown; bankTab?: unknown } | null;
      const fromState = stateObj?.section;
      if (typeof fromState === "string" && TEACHER_SECTIONS.includes(fromState as TeacherSection)) { pickTeacherSection(fromState as TeacherSection, false); const savedBt = typeof stateObj?.bankTab === "string" ? (stateObj.bankTab as BankTab) : null; const pathTab = bankTabForPath(window.location.pathname) ?? savedBt; if (pathTab) setBankTab(pathTab); return; }
      if (typeof fromState === "string" && legacyTeacherSection(fromState)) { const mapped = legacyTeacherSection(fromState) as TeacherSection; pickTeacherSection(mapped, false); const legacyTab = legacyBankTab(fromState); if (legacyTab) setBankTab(legacyTab); return; }
      const fromPath = sectionForPath(window.location.pathname);
      if (fromPath) { pickTeacherSection(fromPath, false); const pathTab = bankTabForPath(window.location.pathname); if (pathTab) setBankTab(pathTab); return; }
      try { const saved = window.localStorage.getItem("ht-teacher-section"); if (saved && TEACHER_SECTIONS.includes(saved as TeacherSection)) pickTeacherSection(saved as TeacherSection, false); else if (saved && legacyTeacherSection(saved)) { const mapped = legacyTeacherSection(saved) as TeacherSection; pickTeacherSection(mapped, false); const legacyTab = legacyBankTab(saved); if (legacyTab) setBankTab(legacyTab); } } catch { /* giữ trong phiên */ }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
    // Chỉ gắn 1 lần lúc mount; pickTeacherSection chỉ dùng setState ổn định.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Mở một học sinh cụ thể từ kết quả tìm kiếm toàn app ở khung phải:
  // InsightsView nhận mã + tín hiệu này để chọn đúng em và hiện hồ sơ.
  const [studentFocusId, setStudentFocusId] = useState<number | null>(null);
  const [studentFocusSignal, setStudentFocusSignal] = useState(0);
  const openSearchResult = (result: AppSearchResult) => {
    setTeacherPanelOpen(false);
    switch (result.kind) {
      case "course": pickTeacherSection("studio"); openCourseDetail(result.refId); break;
      case "question": pickTeacherSection("bank-questions"); break;
      case "exam": pickTeacherSection("matrices"); setBankTab("exams"); break;
      case "matrix": pickTeacherSection("matrices"); break;
      case "video": pickTeacherSection("teacher-videos"); break;
      case "task": pickTeacherSection("students"); setStudentTab("tasks"); break;
      case "student": pickTeacherSection("students"); setStudentFocusId(result.refId); setStudentFocusSignal((value) => value + 1); setStudentTab("profile"); break;
    }
  };
  // Khung trái giáo viên chỉ có đúng 2 cấp: tab mẹ (cấp 1) và tab con
  // (cấp 2) — KHÔNG liệt kê mục riêng lẻ nào (khóa học, đề, ma trận, bài
  // học, câu hỏi, video…) ở khung trái; danh sách/chi tiết từng mục chỉ
  // nằm trong nội dung tab ở khung giữa. Panel/mục con CHỈ mở khi bấm
  // rõ ràng vào tab mẹ có mục con: không tự mở khi tải trang, không mở
  // khi rê chuột; bấm tab mẹ lần nữa thì đóng; bấm ra ngoài khung trái
  // (hoặc Escape) thì đóng.
  // Panel hồ sơ giáo viên dạng LỒI RA ở chiều rộng hẹp (≤900px): bấm
  // nút avatar nằm giữa phía trên màn hình thì panel khung phải cũ hiện
  // phủ lên nội dung (avatar giữa panel, tên, "Đã kết nối", thanh pill,
  // nội dung pill bên dưới); đóng bằng nút X trong panel, bấm ra ngoài
  // (lớp phủ) hoặc phím Escape. Màn hình rộng không dùng trạng thái này
  // (panel nằm yên ở khung phải như cũ).
  const [teacherPanelOpen, setTeacherPanelOpen] = useState(false);
  // Thu gọn / mở rộng cột phải trên Laptop / PC (>= 1101px) để tăng diện tích khung giữa;
  // tự động thu gọn khi mở form "Bảng đặc tả ma trận", vẫn có nút bấm mở lại bất cứ lúc nào.
  const [rightRailCollapsed, setRightRailCollapsed] = useState<boolean>(() => {
    try { return window.localStorage.getItem("ht-teacher-rail-collapsed") === "1"; } catch { return false; }
  });
  const rightRailCollapsedRef = useRef(rightRailCollapsed);
  rightRailCollapsedRef.current = rightRailCollapsed;
  const autoExpandedByMatrixRef = useRef(false);
  const toggleRightRail = (next: boolean) => {
    autoExpandedByMatrixRef.current = false;
    setRightRailCollapsed(next);
    try { window.localStorage.setItem("ht-teacher-rail-collapsed", next ? "1" : "0"); } catch { /* giữ trong phiên */ }
  };
  useEffect(() => {
    const onMatrixFormToggle = (event: Event) => {
      const detail = (event as CustomEvent<{ open?: boolean }>).detail;
      if (detail?.open) {
        if (!rightRailCollapsedRef.current) {
          autoExpandedByMatrixRef.current = true;
          setRightRailCollapsed(true);
        }
      } else if (autoExpandedByMatrixRef.current) {
        autoExpandedByMatrixRef.current = false;
        setRightRailCollapsed(false);
      }
    };
    // UX Round 2 (Mục 10): Giữ nguyên sidebar bên phải trên laptop khi tạo/sửa ma trận đề
    void onMatrixFormToggle;
  }, []);
  useEscapeDismiss(teacherPanelOpen, () => setTeacherPanelOpen(false));
  // Cột trái giáo viên chỉ còn tab cấp 1: bấm tab mẹ chỉ đổi khung giữa
  // sang đúng mục đó (kèm hàng tab phụ trong khung giữa nếu mục có khung
  // nhìn con); cột trái không xổ xuống, không panel bay, không mục riêng
  // lẻ nào — và tab "Kho video" đã bỏ hẳn khỏi cột trái (video nằm ở tab
  // phụ Kho video trong Ngân hàng câu hỏi).
  // Xem trước mặt tiền: chỉ là trạng thái hiển thị phía giáo viên — dựng
  // lại đúng VisitorHome của người ngoài, không đổi dữ liệu hay phiên.
  const storefrontPreview = teacherSection === "storefront";
  const setStorefrontPreview = (show: boolean, pushUrl = true) => pickTeacherSection(show ? "storefront" : "matrices", pushUrl);
  const [creating, setCreating] = useState(false);
  // AUD-40: F5 tải lại vẫn mở lại đúng trang chi tiết nhờ history.state
  // còn nguyên sau khi tải lại (đọc lúc khởi tạo state).
  const [selectedId, setSelectedId] = useState<number | null>(() => { try { const detail = readHistoryDetail(); return detail?.kind === "course" ? detail.id : null; } catch { return null; } });
  const [learnerCourseId, setLearnerCourseId] = useState<number | null>(() => { try { const detail = readHistoryDetail(); return detail?.kind === "learner-course" ? detail.id : null; } catch { return null; } });
  const [learnerLessonId, setLearnerLessonId] = useState<number | null>(() => { try { const detail = readHistoryDetail(); return detail?.kind === "learner-course" ? (detail.lessonId ?? null) : null; } catch { return null; } });
  // Phiên học sinh phải sống qua lần tải lại trang: mã học sinh + phiên
  // email lưu trong localStorage (như token giáo viên), máy chủ giữ phiên
  // 30 ngày nên token cũ hết hạn thì cổng tự báo đăng nhập lại.
  const [studentCode, setStudentCode] = useState(() => { try { return window.localStorage.getItem("ht-student-code") ?? ""; } catch { return ""; } });
  const [studentSession, setStudentSession] = useState(() => { try { return window.localStorage.getItem("ht-student-session") ?? ""; } catch { return ""; } });
  const onStudentCode = (code: string) => {
    setStudentCode(code);
    try {
      if (code) window.localStorage.setItem("ht-student-code", code);
      else window.localStorage.removeItem("ht-student-code");
    } catch { /* Trình duyệt chặn lưu trữ thì chỉ giữ trong phiên. */ }
    if (code) {
      setStorefrontPreview(false, false);
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
      const returnPath = consumeShareReturnTo();
      if (returnPath) navigatePublicRoute(returnPath);
      else {
        let redirected = false;
        try {
          const raw = window.sessionStorage.getItem("ht-pending-checkout");
          const parsed = raw ? (JSON.parse(raw) as { returnTo?: string }) : null;
          if (parsed?.returnTo && parsed.returnTo.startsWith("/")) {
            navigatePublicRoute(parsed.returnTo);
            redirected = true;
          }
        } catch { /* ignore */ }
        if (!redirected && !learnerCourseId && studentSectionForPath(window.location.pathname) === null) {
          navigatePublicRoute("/hoc/hom-nay");
        }
      }
    }
  };
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const params = new URLSearchParams(window.location.search);
      const magicOrder = (params.get("magicOrder") ?? params.get("order") ?? "").trim().toUpperCase();
      const magicEmail = (params.get("magicEmail") ?? params.get("email") ?? "").trim();
      const magicCourseId = Number(params.get("magicCourseId") ?? params.get("classroomCourseId") ?? 0);
      const magicExp = Number(params.get("magicExp") ?? 0);
      const magicSig = (params.get("magicSig") ?? "").trim();
      const hasMagicLinkParams = Boolean(magicOrder && (magicSig || magicCourseId > 0 || magicEmail));
      if (!hasMagicLinkParams) return;
      // Chỉ chạy cho đường dẫn học sinh hoặc trang chủ (không can thiệp /tron-de của giáo viên)
      if (window.location.pathname.startsWith("/tron-de")) return;

      // Dọn sạch query nhạy cảm trên thanh địa chỉ ngay lập tức
      for (const k of ["magicOrder", "magicEmail", "magicCourseId", "magicExp", "magicSig", "classroomCourseId"]) {
        params.delete(k);
      }
      if (magicSig || magicCourseId > 0) {
        params.delete("order");
        params.delete("email");
      }
      const cleanQs = params.toString();
      window.history.replaceState({}, "", `/hoc/tren-lop${cleanQs ? `?${cleanQs}` : ""}`);

      void fetch("/api/showroom/magic-classroom-enter", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          orderCode: magicOrder,
          email: magicEmail || undefined,
          courseId: magicCourseId || undefined,
          exp: magicExp || undefined,
          sig: magicSig || undefined,
          currentSessionToken: studentSession || window.localStorage.getItem("ht-student-session") || undefined,
        }),
      })
        .then((r) => r.json())
        .then((res) => {
          if (!res || !res.ok) return;
          window.sessionStorage.setItem(
            "hghd_magic_classroom_welcome_v511",
            JSON.stringify({
              courseId: res.courseId,
              courseTitle: res.courseTitle,
              orderCode: res.orderCode,
              classCode: res.classCode || "",
              studentName: res.studentName,
              studentEmail: res.studentEmail,
              hasPassword: Boolean(res.hasPassword),
              ts: Date.now(),
            }),
          );
          if (res.autoLoggedIn && res.sessionToken) {
            window.sessionStorage.removeItem("hghd_magic_login_hint_v511");
            setStudentSession(res.sessionToken);
            try { window.localStorage.setItem("ht-student-session", res.sessionToken); } catch {}
            void queryClient.invalidateQueries();
            navigatePublicRoute("/hoc/tren-lop");
          } else if (res.requiresLogin) {
            window.sessionStorage.setItem(
              "hghd_magic_login_hint_v511",
              JSON.stringify({
                email: res.studentEmail,
                courseTitle: res.courseTitle,
                orderCode: res.orderCode,
                hasPassword: Boolean(res.hasPassword),
                message: res.message,
              }),
            );
            window.sessionStorage.setItem("ht-pending-checkout", JSON.stringify({ returnTo: "/hoc/tren-lop" }));
            navigatePublicRoute("/?auth=login");
          }
        })
        .catch(() => {});
    } catch {}
  }, []);

    const onStudentSession = (token: string) => {
    setStudentSession(token);
    try {
      if (token) window.localStorage.setItem("ht-student-session", token);
      else window.localStorage.removeItem("ht-student-session");
    } catch { /* Trình duyệt chặn lưu trữ thì chỉ giữ trong phiên. */ }
    if (token) {
      setStorefrontPreview(false, false);
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
      const returnPath = consumeShareReturnTo();
      if (returnPath) navigatePublicRoute(returnPath);
      else {
        let redirected = false;
        try {
          const raw = window.sessionStorage.getItem("ht-pending-checkout");
          const parsed = raw ? (JSON.parse(raw) as { returnTo?: string }) : null;
          if (parsed?.returnTo && parsed.returnTo.startsWith("/")) {
            navigatePublicRoute(parsed.returnTo);
            redirected = true;
          }
        } catch { /* ignore */ }
        if (!redirected && !learnerCourseId && studentSectionForPath(window.location.pathname) === null) {
          navigatePublicRoute("/hoc/hom-nay");
        }
      }
    }
  };
  useEffect(() => {
    try {
      const returnTo = new URLSearchParams(window.location.search).get("returnTo");
      if (returnTo && returnTo.startsWith("/s/")) saveShareReturnTo(returnTo);
    } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    const onCleared = () => {
      setStudentSession("");
      setStudentCode("");
      setStorefrontPreview(false, false);
    };
    window.addEventListener("ht-student-session-cleared", onCleared);
    return () => window.removeEventListener("ht-student-session-cleared", onCleared);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Giao diện sáng/tối theo tài khoản (Alpha 13/12): khách mặc định
  // sáng; đã đăng nhập thì áp lựa chọn đã lưu của đúng HS/GV/admin đó;
  // đăng xuất (mất phiên/tài khoản) tự về sáng.
  useEffect(() => {
    if (workspace.data?.isOwner) syncAccountTheme({ kind: "owner" });
    else if (workspace.data?.teacher) syncAccountTheme({ kind: "teacher" });
    else if (studentSession || studentCode) syncAccountTheme({ kind: "student", accessCode: studentCode || undefined, sessionToken: studentSession || undefined });
    else if (workspace.data) syncAccountTheme(null);
  }, [workspace.data, studentSession, studentCode]);
  const onStudentLogout = () => {
    // AUD-15: thu hồi phiên ở máy chủ TRƯỚC khi xóa localStorage
    // (best-effort: lỗi mạng cũng vẫn xóa localStorage và đăng xuất như thường).
    const token = studentSession;
    if (token) {
      void api.studentLogout({ sessionToken: token }).catch(() => undefined);
    }
    onStudentCode(""); onStudentSession("");
    // Đăng xuất xong URL phải về trang chủ công khai, không còn
    // /hoc/nhiem-vu của phiên học sinh (review HS 12/12).
    try { window.history.replaceState({}, "", "/"); } catch { /* giữ nguyên URL */ }
  };
  // AUD-40: mở/đóng chi tiết khóa học qua entry pushState riêng để nút
  // Back đi ngược đúng từng trang và F5 mở lại đúng chỗ; nút "← Quay
  // lại" trong app vẫn hoạt động như trước (đi Back thay vì setState).
  const openCourseDetail = (id: number) => { setSelectedId(id); pushHistoryDetail({ kind: "course", id }); };
  const closeCourseDetail = () => { if (selectedId === null || !closeHistoryDetail({ kind: "course", id: selectedId })) setSelectedId(null); };
  const [studentShellCourse, setStudentShellCourse] = useState<{ courseId: number; lessonId?: number | null } | null>(null);
  const openLearnerCourse = (courseId: number, lessonId?: number) => { setLearnerLessonId(lessonId ?? null); setLearnerCourseId(courseId); pushHistoryDetail({ kind: "learner-course", id: courseId, lessonId: lessonId ?? null }); };
  const promoteToStudentShell = (courseId: number, lessonId?: number | null) => {
    setLearnerCourseId(null);
    setLearnerLessonId(null);
    setStudentShellCourse({ courseId, lessonId: lessonId ?? null });
    try {
      window.history.replaceState({ studentSection: "classroom" }, "", "/hoc/tren-lop");
    } catch { /* giữ nguyên URL */ }
  };
  const [previewReturnCourseId, setPreviewReturnCourseId] = useState<number | null>(null);
  const openPreviewCourse = (courseId: number) => { setPreviewReturnCourseId(courseId); openLearnerCourse(courseId); };
  const closeLearnerCourse = () => {
    if (previewReturnCourseId !== null) { setLearnerCourseId(null); setLearnerLessonId(null); setSelectedId(previewReturnCourseId); setPreviewReturnCourseId(null); setTeacherSection("studio"); return; }
    if (learnerCourseId === null || !closeHistoryDetail({ kind: "learner-course", id: learnerCourseId })) { setLearnerCourseId(null); setLearnerLessonId(null); }
  };
  const [deleteCourseId, setDeleteCourseId] = useState<number | null>(null);
  // Sao chép mã lớp trong danh sách khóa học (giáo viên ngoài thấy mã ở
  // đây dạng text — phản hồi của Alpha 10/12).
  const [copiedListCode, setCopiedListCode] = useState("");
  const copyListCode = async (text: string, key: string) => {
    if (!text) return;
    try { await navigator.clipboard.writeText(text); setCopiedListCode(key); setTimeout(() => setCopiedListCode(""), 2500); return; }
    catch { /* Clipboard bị chặn — chép tay từ mã hiện trên màn hình */ }
    toast.info("Chưa sao chép tự động được", "Hãy bấm vào mã lớp, chọn hết và sao chép bằng tay.");
  };
  const removeCourse = useMutation({ mutationFn: (id: number) => api.deleteCourse({ id }), onSuccess: () => { setDeleteCourseId(null); queryClient.invalidateQueries({ queryKey: ["workspace"] }); toast.success("Đã xóa khóa học", "Khóa học cùng các bài học của nó đã được gỡ."); }, onError: (error) => toast.fromError(error, "Không xóa được khóa học") });
  // Trang Bảng giá công khai (/bang-gia) và 5 trang Chính sách pháp lý (/chinh-sach/:slug):
  // truy cập trực tiếp không cần đăng nhập và không phụ thuộc trạng thái tải workspace.
  const cleanPublicRoute = publicRoutePath.replace(/\/+$/, "") || "/";
  const dedicatedCheckoutCodeV36 = parseDedicatedCheckoutRouteV36(cleanPublicRoute);
  if (dedicatedCheckoutCodeV36) {
    return (
      <div className="app-shell">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <PublicHeader
          onHome={() => navigatePublicRoute("/")}
          onLogin={(intent) => navigatePublicRoute(intent === "register" ? "/?auth=register" : "/?auth=login")}
          onLibrary={() => {
            navigatePublicRoute("/?library=1");
            return true;
          }}
          onCasioLab={() => navigatePublicRoute("/luyen-bam-may")}
        />
        <LazySlot>
          <DedicatedOrderCheckoutPageV36
            orderCode={dedicatedCheckoutCodeV36}
            sessionTokenProp={studentSession || undefined}
            onNavigate={navigatePublicRoute}
            onUnlockedSession={async (tok, cid) => {
              if (tok && tok !== studentSession) onStudentSession(tok);
              try {
                window.dispatchEvent(new CustomEvent("ht-v4-lobby-refresh", { detail: { courseId: cid } }));
              } catch {}
              await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["my-enrollments"] }),
                cid > 0
                  ? queryClient.invalidateQueries({ queryKey: ["course-learner", cid] })
                  : queryClient.invalidateQueries({ queryKey: ["course-learner"] }),
                queryClient.invalidateQueries({ queryKey: ["student-dashboard"] }),
                queryClient.invalidateQueries({ queryKey: ["student-dashboard-session"] }),
                queryClient.invalidateQueries({ queryKey: ["workspace"] }),
              ]);
              const hasActiveStudentAuth = Boolean(tok || studentSession || studentCode);
              if (hasActiveStudentAuth && cid > 0) {
                promoteToStudentShell(cid);
              } else {
                navigatePublicRoute("/");
                if (cid > 0) setTimeout(() => openLearnerCourse(cid), 150);
              }
            }}
          />
        </LazySlot>
        
        <SiteFooter />
      </div>
    );
  }
  if (cleanPublicRoute === "/bang-gia") {
    return (
      <div className="app-shell">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <PublicPricingPage
          studentSession={studentSession}
          studentCode={studentCode}
          onStudentSession={onStudentSession}
          onNavigate={navigatePublicRoute}
        />
      </div>
    );
  }
  const legalPolicySlug = parseLegalPolicySlug(cleanPublicRoute);
  if (legalPolicySlug) {
    return (
      <div className="app-shell">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <LegalPolicyPageWithOwnerOverrideV36 slug={legalPolicySlug} onNavigate={navigatePublicRoute} FallbackComponent={LegalPolicyPage} />
        
      </div>
    );
  }
  if (cleanPublicRoute === "/luyen-bam-may") {
    const isStudentAuthed = Boolean(studentSession || studentCode);
    return (
      <div className="app-shell">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <PublicHeader
          onHome={() => navigatePublicRoute("/")}
          onLogin={(intent) => navigatePublicRoute(intent === "register" ? "/?auth=register" : "/?auth=login")}
          onLibrary={() => {
            navigatePublicRoute("/?library=1");
            return true;
          }}
          onCasioLab={() => navigatePublicRoute("/luyen-bam-may")}
          studentSession={studentSession}
          studentCode={studentCode}
          onGoStudentPortal={() => navigatePublicRoute("/hoc/hom-nay")}
          onStudentLogout={onStudentLogout}
        />
        <div className="page-wrap">
          <LazySlot>
            <CasioPracticeLab
              onBackHome={() => navigatePublicRoute("/")}
              onOpenLibrary={() => navigatePublicRoute("/?library=1")}
            editable={Boolean(workspace.data?.isOwner)}
            isOwner={Boolean(workspace.data?.isOwner)}
            studentSession={studentSession || undefined}
            studentCode={studentCode || undefined}
            isStudentLoggedIn={isStudentAuthed}
            onBackToStudentPortal={() => navigatePublicRoute("/")}
            onManageSkills={workspace.data?.isOwner ? () => {
              try {
                window.localStorage.setItem("ht-teacher-section", "bank-questions");
                (window as unknown as { __htTeacherJumpPending?: { target: string; ts: number } }).__htTeacherJumpPending = { target: "bank-casio-skills", ts: Date.now() };
              } catch { /* ignore */ }
              setTeacherSection("bank-questions");
              setBankTab("casio-skills");
              navigatePublicRoute("/ngan-hang");
            } : undefined}
          />
          </LazySlot>
        </div>
        <StudentPlusModal sessionToken={studentSession || undefined} accessCode={studentCode || undefined} />
        <SiteFooter />
      </div>
    );
  }
  const publicQuestionSeoMatchV52 = /^\/cau-hoi\/([A-Za-z0-9._~-]{1,120})$/i.exec(cleanPublicRoute);
  if (publicQuestionSeoMatchV52?.[1]) {
    return (
      <div className="app-shell">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <PublicHeader
          onHome={() => navigatePublicRoute("/")}
          onLogin={(intent) => {
            saveShareReturnTo(window.location.pathname + window.location.search);
            navigatePublicRoute(intent === "register" ? "/?auth=register" : "/?auth=login");
          }}
          onLibrary={() => {
            navigatePublicRoute("/?library=1");
            return true;
          }}
          onCasioLab={() => navigatePublicRoute("/luyen-bam-may")}
          studentSession={studentSession}
          studentCode={studentCode}
          onGoStudentPortal={() => navigatePublicRoute("/hoc/tren-lop")}
          onStudentLogout={onStudentLogout}
        />
        <div className="page-wrap">
          <LazySlot>
            <PublicQuestionVideoSeoPageV52
              slug={publicQuestionSeoMatchV52[1]}
              isUnlockedLearner={Boolean(studentSession || studentCode || workspace.data?.isOwner || workspace.data?.teacher)}
              onNavigate={navigatePublicRoute}
            />
          </LazySlot>
        </div>
        <CasioDrawer />
        <SiteFooter />
      </div>
    );
  }
  if (cleanPublicRoute === "/may-tinh-do-thi") {
    return (
      <div className="app-shell">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <PublicHeader
          onHome={() => navigatePublicRoute("/")}
          onLogin={(intent) => navigatePublicRoute(intent === "register" ? "/?auth=register" : "/?auth=login")}
          onLibrary={() => {
            navigatePublicRoute("/?library=1");
            return true;
          }}
          onCasioLab={() => navigatePublicRoute("/luyen-bam-may")}
          studentSession={studentSession}
          studentCode={studentCode}
          onGoStudentPortal={() => navigatePublicRoute("/hoc/tren-lop")}
          onStudentLogout={onStudentLogout}
        />
        <div className="page-wrap">
          <LazySlot>
            <PublicBluebookGraphingCalcPageV53 onNavigate={navigatePublicRoute} />
          </LazySlot>
        </div>
        <CasioDrawer />
        <SiteFooter />
      </div>
    );
  }
  const publicExamQrMatchV53 = /^\/s\/([A-Za-z0-9_-]{4,24})$/i.exec(cleanPublicRoute);
  if (publicExamQrMatchV53?.[1]) {
    return (
      <div className="app-shell">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <PublicHeader
          onHome={() => navigatePublicRoute("/")}
          onLogin={(intent) => navigatePublicRoute(intent === "register" ? "/?auth=register" : "/?auth=login")}
          onLibrary={() => {
            navigatePublicRoute("/?library=1");
            return true;
          }}
          onCasioLab={() => navigatePublicRoute("/luyen-bam-may")}
          studentSession={studentSession}
          studentCode={studentCode}
          onGoStudentPortal={() => navigatePublicRoute("/hoc/tren-lop")}
          onStudentLogout={onStudentLogout}
        />
        <div className="page-wrap">
          <LazySlot>
            <PublicTeacherExamQrUnlockPageV53
              code={publicExamQrMatchV53[1].toUpperCase()}
              onNavigate={navigatePublicRoute}
            />
          </LazySlot>
        </div>
        <CasioDrawer />
        <SiteFooter />
      </div>
    );
  }
  const publicDuoMatchV53 = /^\/ghep-doi\/([A-Za-z0-9_-]{4,20})$/i.exec(cleanPublicRoute);
  if (publicDuoMatchV53?.[1]) {
    return (
      <div className="app-shell">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <PublicHeader
          onHome={() => navigatePublicRoute("/")}
          onLogin={(intent) => navigatePublicRoute(intent === "register" ? "/?auth=register" : "/?auth=login")}
          onLibrary={() => {
            navigatePublicRoute("/?library=1");
            return true;
          }}
          onCasioLab={() => navigatePublicRoute("/luyen-bam-may")}
          studentSession={studentSession}
          studentCode={studentCode}
          onGoStudentPortal={() => navigatePublicRoute("/hoc/tren-lop")}
          onStudentLogout={onStudentLogout}
        />
        <div className="page-wrap">
          <LazySlot>
            <PublicDuoSplitPayMatchPageV53
              code={publicDuoMatchV53[1].toUpperCase()}
              onNavigate={navigatePublicRoute}
            />
          </LazySlot>
        </div>
        <CasioDrawer />
        <SiteFooter />
      </div>
    );
  }
  const publicParentReportMatchV53 = /^\/bao-cao-phu-huynh\/([A-Za-z0-9_-]{4,24})$/i.exec(cleanPublicRoute);
  if (publicParentReportMatchV53?.[1]) {
    return (
      <div className="app-shell">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <PublicHeader
          onHome={() => navigatePublicRoute("/")}
          onLogin={(intent) => navigatePublicRoute(intent === "register" ? "/?auth=register" : "/?auth=login")}
          onLibrary={() => {
            navigatePublicRoute("/?library=1");
            return true;
          }}
          onCasioLab={() => navigatePublicRoute("/luyen-bam-may")}
          studentSession={studentSession}
          studentCode={studentCode}
          onGoStudentPortal={() => navigatePublicRoute("/hoc/tren-lop")}
          onStudentLogout={onStudentLogout}
        />
        <div className="page-wrap">
          <LazySlot>
            <PublicParentDiagnosticReportPageV53
              token={publicParentReportMatchV53[1].toUpperCase()}
              onNavigate={navigatePublicRoute}
            />
          </LazySlot>
        </div>
        <CasioDrawer />
        <SiteFooter />
      </div>
    );
  }
  const publicDuelMatchV52 = /^\/thach-dau\/([A-Za-z0-9_-]{3,16})$/i.exec(cleanPublicRoute);
  if (publicDuelMatchV52?.[1]) {
    return (
      <div className="app-shell">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <PublicHeader
          onHome={() => navigatePublicRoute("/")}
          onLogin={(intent) => navigatePublicRoute(intent === "register" ? "/?auth=register" : "/?auth=login")}
          onLibrary={() => {
            navigatePublicRoute("/?library=1");
            return true;
          }}
          onCasioLab={() => navigatePublicRoute("/luyen-bam-may")}
          studentSession={studentSession}
          studentCode={studentCode}
          onGoStudentPortal={() => navigatePublicRoute("/hoc/tren-lop")}
          onStudentLogout={onStudentLogout}
        />
        <div className="page-wrap">
          <LazySlot>
            <PublicClassmateDuelPageV52
              code={publicDuelMatchV52[1].toUpperCase()}
              onNavigate={navigatePublicRoute}
            />
          </LazySlot>
        </div>
        <CasioDrawer />
        <SiteFooter />
      </div>
    );
  }
  const sharedFrameRoute = parseSharedFrameRoute(
    cleanPublicRoute,
    typeof window !== "undefined" ? window.location.search : "",
  );
  if (sharedFrameRoute) {
    return (
      <div className="app-shell">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <PublicHeader
          onHome={() => navigatePublicRoute("/")}
          onLogin={(intent) => {
            saveShareReturnTo(window.location.pathname + window.location.search);
            navigatePublicRoute(intent === "register" ? "/?auth=register" : "/?auth=login");
          }}
          onLibrary={() => {
            navigatePublicRoute("/?library=1");
            return true;
          }}
          onCasioLab={() => navigatePublicRoute("/luyen-bam-may")}
        />
        <div className="page-wrap">
          <SharedFrameView
            route={sharedFrameRoute}
            studentSession={studentSession || undefined}
            studentCode={studentCode || undefined}
            onNavigate={navigatePublicRoute}
          />
        </div>
        <StudentPlusModal sessionToken={studentSession || undefined} accessCode={studentCode || undefined} />
        <CasioDrawer />
        <SiteFooter />
      </div>
    );
  }
  // Link đăng ký vào lớp: học sinh mở địa chỉ có ?register=<token> (hoặc
  // #register/<token>) thì thấy form công khai của chính app — không cần
  // đăng nhập, không phụ thuộc trạng thái tải workspace.
  const registerToken = (() => {
    try {
      const fromSearch = new URLSearchParams(window.location.search).get("register");
      if (fromSearch) return fromSearch;
      const hash = window.location.hash.replace(/^#\/?/, "");
      if (hash.startsWith("register/")) return hash.slice("register/".length);
      return new URLSearchParams(hash).get("register") ?? "";
    } catch { return ""; }
  })();
  if (registerToken) return <div className="app-shell"><SafeAreaTopScrim backgroundColor="var(--bg)" /><PublicHeader onLogin={(intent) => window.location.assign(intent === "register" ? "/?auth=register" : "/?auth=login")} /><PublicRegistrationForm token={registerToken} /><SiteFooter /></div>;
  // Đăng ký giáo viên ngoài: người ngoài mở ?teacher-register=1 (hoặc
  // #teacher-register) thì thấy form công khai — không cần đăng nhập,
  // không phụ thuộc trạng thái tải workspace.
  const teacherRegister = (() => {
    try {
      if (new URLSearchParams(window.location.search).get("teacher-register")) return true;
      const hash = window.location.hash.replace(/^#\/?/, "");
      return hash.startsWith("teacher-register") || new URLSearchParams(hash).get("teacher-register") !== null;
    } catch { return false; }
  })();
  if (teacherRegister) return <div className="app-shell"><SafeAreaTopScrim backgroundColor="var(--bg)" /><TeacherRegistrationForm /></div>;
  // Link "Đã đăng ký rồi? Đăng nhập giáo viên" trong form đăng ký: mở
  // ?teacher-login=1 (hoặc #teacher-login) thì vào thẳng cổng đăng nhập
  // ở tab Giáo viên, khỏi dừng ở mặt tiền rồi tự tìm nút chuyển tab.
  const studentLogin = (() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("login") || params.get("auth") === "login") return true;
      const hash = window.location.hash.replace(/^#\/?/, "");
      return new URLSearchParams(hash).get("login") !== null;
    } catch { return false; }
  })();
  const studentRegister = (() => {
    try { return new URLSearchParams(window.location.search).get("auth") === "register"; } catch { return false; }
  })();
  const teacherLogin = (() => {
    try {
      if (new URLSearchParams(window.location.search).get("teacher-login")) return true;
      const hash = window.location.hash.replace(/^#\/?/, "");
      return hash.startsWith("teacher-login") || new URLSearchParams(hash).get("teacher-login") !== null;
    } catch { return false; }
  })();
  // Link thi trực tuyến: học sinh mở /thi/<token> thì thấy đúng trang thi
  // — không mặt tiền, không cổng học sinh, không workspace — và không phụ
  // thuộc trạng thái tải workspace (đặt trước mọi nhánh khác như register).

  const dsatMatch = window.location.pathname.match(/^\/digital-sat\/(\d+)\/?$/);
  if (dsatMatch) {
    const examId = Number(dsatMatch[1]);
    if (!studentSession && !studentCode) return <div className="app-shell"><p className="error full">Hãy đăng nhập học sinh trước khi vào phòng thi Digital SAT. <a href="/?auth=login">Đăng nhập</a></p></div>;
    return (
      <DigitalSatBluebookPlayer
        examId={examId}
        examTitle="Digital SAT Math — Bluebook"
        renderMathHtml={renderMathToHtmlString}
        apiCall={async (action, payload) =>
          (api as any)[action]({
            ...payload,
            sessionToken: studentSession || undefined,
            accessCode: studentCode || undefined,
          })
        }
        onExit={() => {
          let ret = "";
          try {
            ret = window.sessionStorage.getItem("hghd_exam_return_url") || "";
          } catch {}
          window.location.assign(ret || "/hoc/tren-lop");
        }}
      />
    );
  }
  const examToken = parseExamLinkToken();
  if (examToken) {
    let savedExamReturnUrl = "";
    try {
      savedExamReturnUrl = window.sessionStorage.getItem("hghd_exam_return_url") || "";
    } catch {}
    return (
      <div className="app-shell">
        <SafeAreaTopScrim backgroundColor="#F4F5F3" />
        {savedExamReturnUrl ? (
          <div
            style={{
              background: "#0f241d",
              color: "#f8fafc",
              padding: "6px 14px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              fontSize: 12.5,
            }}
          >
            <button
              type="button"
              onClick={() => {
                try {
                  window.sessionStorage.removeItem("hghd_exam_return_url");
                } catch {}
                window.location.assign(savedExamReturnUrl);
              }}
              style={{
                background: "#10b981",
                color: "#052e16",
                border: "none",
                borderRadius: 8,
                padding: "4px 11px",
                fontWeight: 800,
                fontSize: 12,
                cursor: "pointer",
              }}
            >
              ← Quay lại Phòng học khóa học
            </button>
            <span style={{ opacity: 0.86, fontWeight: 700 }}>Phòng làm đề trực tuyến Học Gì Học Đi</span>
          </div>
        ) : null}
        <PublicExamPage token={examToken} sessionToken={studentSession} accessCode={studentCode} />
        <CasioDrawer />
        <SiteFooter />
      </div>
    );
  }
  if (learnerCourseId) return <div className="app-shell"><SafeAreaTopScrim backgroundColor="var(--bg)" /><PublicHeader onHome={() => { closeLearnerCourse(); navigatePublicRoute("/"); }} onLogin={(intent) => { closeLearnerCourse(); navigatePublicRoute(intent === "register" ? "/?auth=register" : "/?auth=login"); }} onLibrary={() => { closeLearnerCourse(); if (studentCode || studentSession) { navigatePublicRoute("/hoc/thu-vien"); return true; } navigatePublicRoute("/?library=1"); return true; }} onCasioLab={() => { closeLearnerCourse(); navigatePublicRoute("/luyen-bam-may"); }} /><LearnerCourse courseId={learnerCourseId} initialLessonId={learnerLessonId} accessCode={studentCode || undefined} sessionToken={studentSession || undefined} onSession={onStudentSession} onBack={closeLearnerCourse} onPromoteToStudentShell={previewReturnCourseId === null && (studentCode || studentSession) ? promoteToStudentShell : undefined} /><CasioDrawer /><SiteFooter /></div>;
  const isOnHocPath = typeof window !== "undefined" && (window.location.pathname === "/hoc" || window.location.pathname.startsWith("/hoc/"));
  const isStudentRoute = typeof window !== "undefined" && (isOnHocPath || studentSectionForPath(window.location.pathname) !== null);
  const isPublicFastTrackRoute = cleanPublicRoute === "/" || isStudentRoute || studentLogin || studentRegister || teacherLogin;
  if ((workspace.isPending || workspace.error || !workspace.data) && isPublicFastTrackRoute) {
    // K7-1: Dựng ngay Mặt tiền công khai `/` và luồng đăng nhập/Học sinh mà không chặn trắng sau "Đang mở không gian học…".
    return (
      <div className="app-shell">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <VisitorHome
          courses={workspace.data?.courses ?? []}
          onOpen={openLearnerCourse}
          studentCode={studentCode}
          onStudentCode={onStudentCode}
          sessionToken={studentSession}
          onSession={onStudentSession}
          onStudentLogout={onStudentLogout}
          forceStorefront={false}
          initialTeacherLogin={teacherLogin}
          initialStudentLogin={studentLogin}
          initialRegister={studentRegister}
          initialCourseId={studentShellCourse?.courseId ?? null}
          initialCourseLessonId={studentShellCourse?.lessonId ?? null}
          onClearInitialCourse={() => setStudentShellCourse(null)}
        />
      </div>
    );
  }
  if (workspace.isPending) return <div className="app-shell"><SafeAreaTopScrim backgroundColor="var(--bg)" /><div className="loading full">Đang mở không gian học…</div></div>;
  if (workspace.error || !workspace.data) return <div className="app-shell"><SafeAreaTopScrim backgroundColor="var(--bg)" /><p className="error full">Không thể tải dữ liệu: {String(workspace.error)}</p></div>;
  const data = workspace.data;
  const selected = data.courses.find((course) => course.id === selectedId);
  // Tổng hợp bao quát cho 3 khung giáo viên từ đúng các nguồn dữ liệu thật
  // (workspace, ngân hàng đề, hồ sơ học sinh, kho video) — không số liệu giả.
  const teacherSummary: TeacherSummary = (() => {
    const canonical = siteShell.data?.stats as
      | (NonNullable<typeof siteShell.data>["stats"] & {
          staffVideoCardCount?: number;
          staffVideoClipCount?: number;
        })
      | undefined;
    const isStaffFull = Boolean(data.isOwner || data.teacher);
    return {
      courses: data.courses.length,
      bankTotal: canonical?.bankQuestionCount ?? bankShell.data?.summary.canonicalApprovedCount ?? bankShell.data?.summary.approved ?? bankShell.data?.summary.total ?? 0,
      videoCardCount: isStaffFull
        ? (canonical?.staffVideoCardCount ?? canonical?.videoCardCount ?? canonical?.videoCount ?? 0)
        : (canonical?.videoCardCount ?? canonical?.videoCount ?? 0),
      videoClipCount: isStaffFull
        ? (canonical?.staffVideoClipCount ?? canonical?.videoClipCount ?? canonical?.videoCount ?? 0)
        : (canonical?.videoClipCount ?? canonical?.videoCount ?? 0),
      matrices: bankShell.data?.matrices.length ?? 0,
      exams: bankShell.data?.exams.length ?? 0,
      pendingOrders: data.pendingOrders,
      openFeedbackCount: feedbackShell.data?.openCount ?? 0,
    };
  })();
  // Người ngoài (không phải chủ sở hữu, không phải giáo viên ngoài đã
  // đăng nhập) thì thấy mặt tiền + cổng học sinh (tab Giáo viên trong cổng:
  // giáo viên ngoài dùng OTP, chủ sở hữu dùng email + mật khẩu).
  const activeStaffGoingShuffle = Boolean((data.isOwner || data.teacher) && cleanPublicRoute === "/tron-de" && !teacherRegister);
  if ((!data.isOwner && !data.teacher) || isStudentRoute || studentLogin || studentRegister || (teacherLogin && !activeStaffGoingShuffle)) return <div className="app-shell"><SafeAreaTopScrim backgroundColor="var(--bg)" /><VisitorHome courses={data.courses} onOpen={openLearnerCourse} studentCode={studentCode} onStudentCode={onStudentCode} sessionToken={studentSession} onSession={onStudentSession} onStudentLogout={onStudentLogout} forceStorefront={Boolean((data.isOwner || data.teacher) && !isStudentRoute && !studentLogin && !studentRegister)} initialTeacherLogin={teacherLogin} initialStudentLogin={studentLogin} initialRegister={studentRegister} initialCourseId={studentShellCourse?.courseId ?? null} initialCourseLessonId={studentShellCourse?.lessonId ?? null} onClearInitialCourse={() => setStudentShellCourse(null)} /></div>;
  // Giáo viên xem trước mặt tiền: cùng một VisitorHome như người ngoài,
  // thêm thanh báo đang xem trước kèm nút thoát (không rò viền sửa chữ và tuyệt đối không hiện trên /hoc*).
  if (storefrontPreview && !activeStaffGoingShuffle && !isOnHocPath) return <div className="app-shell"><SafeAreaTopScrim backgroundColor="var(--bg)" /><div className="storefront-preview-bar" role="region" aria-label="Đang xem trước mặt tiền công khai"><span className="storefront-preview-bar-text">Đang xem trước mặt tiền công khai đúng như học sinh nhìn thấy.</span><div className="storefront-preview-bar-actions">{data.isOwner ? <><button type="button" className="secondary" onClick={() => setOwnerBlocksDrawerOpen(true)}>👁️ Ẩn/Hiện khối</button><button type="button" className="primary" onClick={() => setOwnerStudioModalOpen(true)}>🛠️ Quản Trị Toàn Trang</button></> : null}<button type="button" className="secondary" onClick={() => setStorefrontPreview(false)}>Thoát xem trước</button></div></div><VisitorHome courses={data.courses} onOpen={openLearnerCourse} studentCode={studentCode} onStudentCode={onStudentCode} sessionToken={studentSession} onSession={onStudentSession} onStudentLogout={onStudentLogout} forceStorefront ownerPreview={false} />{data.isOwner ? <><OwnerSiteBlocksVisibilityDrawer open={ownerBlocksDrawerOpen} onClose={() => setOwnerBlocksDrawerOpen(false)} /><OwnerStudioModalDialogV35 open={ownerStudioModalOpen} onClose={() => setOwnerStudioModalOpen(false)} /></> : null}</div>;
  // Luồng chào mừng giáo viên mới: chỉ hiện khi máy chủ báo cần (hồ sơ chưa
  // hoàn tất và chưa có dữ liệu cũ, hoặc giáo viên mở lại chủ động từ menu
  // avatar). Giáo viên đã có khóa học / học sinh như hiện tại không bị bắt
  // đi lại luồng này. Chỉ chủ sở hữu đi luồng này — giáo viên ngoài không.
  if (data.isOwner && onboarding.data?.needsOnboarding) return <div className="app-shell"><SafeAreaTopScrim backgroundColor="var(--bg)" /><TeacherOnboarding onDone={() => { void onboarding.refetch(); }} /></div>;
  const isTeacher = Boolean(data.teacher);
  const navItems = teacherNavItems(teacherSummary, isTeacher);
  // Bottom nav màn hẹp (tái cấu trúc nav 05/12): cùng thứ tự với khung
  // trái — Khóa học (chỉ chủ sở hữu), Đề, Lớp học, Video, Ngân
  // hàng; giáo viên ngoài chỉ thấy 4 tab sau. KHÔNG còn nút "Thêm"
  // (các mục chỉ chủ sở hữu còn lại ở panel hồ sơ). Icon + huy hiệu
  // lấy đúng từ navItems. Tab "Ngân hàng" sáng ở 2 tab con ngân hàng
  // (câu hỏi / danh mục); tab "Lớp học" sáng cả khi đang ở tab con
  // "Học sinh"; tab "Đề" sáng ở mọi tab con của mục gộp (Ma trận ·
  // Đề đã tạo · Thư viện đề · Nhập đề).
  const teacherNavByKey = new Map(navItems.map((item) => [item.key, item]));
  const teacherBottomTabs: BottomNavItem[] = isTeacher
    ? [
        { key: "matrices", label: "Đề", icon: navIcons.matrix, badge: teacherNavByKey.get("matrices")?.badge, active: teacherSection === "matrices", onSelect: () => pickTeacherSection("matrices") },
        { key: "docx-shuffle", label: "Trộn Word", icon: navIcons.library, active: teacherSection === "docx-shuffle", onSelect: () => pickTeacherSection("docx-shuffle") },
        { key: "teacher-videos", label: "Video", icon: navIcons.video, badge: teacherNavByKey.get("teacher-videos")?.badge, active: teacherSection === "teacher-videos", onSelect: () => pickTeacherSection("teacher-videos") },
        { key: "bank-questions", label: "Ngân hàng", icon: navIcons.questions, badge: teacherNavByKey.get("bank-questions")?.badge, active: teacherSection === "bank-lessons" || teacherSection === "bank-questions", onSelect: () => pickTeacherSection("bank-questions") },
      ]
    : [
        {
          key: "studio",
          label: "Khóa & HV",
          icon: navIcons.book,
          badge: teacherNavByKey.get("studio")?.badge,
          active: teacherSection === "studio" || teacherSection === "students" || teacherSection === "sales" || teacherSection === "feedback",
          onSelect: () => pickTeacherSection("studio"),
        },
        { key: "matrices", label: "Đề thi", icon: navIcons.matrix, badge: teacherNavByKey.get("matrices")?.badge, active: teacherSection === "matrices", onSelect: () => pickTeacherSection("matrices") },
        { key: "docx-shuffle", label: "Trộn Word", icon: navIcons.library, active: teacherSection === "docx-shuffle", onSelect: () => pickTeacherSection("docx-shuffle") },
        { key: "teacher-videos", label: "Video", icon: navIcons.video, badge: teacherNavByKey.get("teacher-videos")?.badge, active: teacherSection === "teacher-videos", onSelect: () => pickTeacherSection("teacher-videos") },
        { key: "bank-questions", label: "Ngân hàng", icon: navIcons.questions, badge: teacherNavByKey.get("bank-questions")?.badge, active: teacherSection === "bank-lessons" || teacherSection === "bank-questions", onSelect: () => pickTeacherSection("bank-questions") },
      ];
  // Tái cấu trúc nav (05/12): "Lớp học" + "Học sinh" gộp thành MỘT mục
  // khung trái (key "studio", label "Lớp học") — hàng tab phụ Lớp học |
  // Học sinh ở đầu khung, nội dung mỗi tab giữ nguyên như trước khi gộp.
  // Giá trị TeacherSection "students" giữ nguyên để history/back và các
  // chỗ gọi pickTeacherSection("students") không đổi. "Tổng quan" và
  // "Xem trang học" đã bỏ; mục "Đề" / Video / Ngân hàng
  // render qua QuestionBank với variant riêng (xem map variant bên dưới).
  const centerContent = isTeacher && (teacherSection === "studio" || teacherSection === "students" || teacherSection === "sales" || teacherSection === "scores" || teacherSection === "teachers" || teacherSection === "ai-settings") ? <section className="studio-home"><header className="studio-heading"><div><span>Dịch vụ cơ bản</span><h1>Mục này không thuộc dịch vụ cơ bản.</h1></div></header><p className="gate-note">Giáo viên tự đăng ký dùng dịch vụ cơ bản: soạn đề (gồm gửi link / mã đề), ngân hàng câu hỏi và video. Bán khóa học, mở lớp, quản lý lớp và điểm số theo lớp không thuộc dịch vụ cơ bản.</p><div className="row-actions"><button type="button" className="primary" onClick={() => pickTeacherSection("matrices")}>Vào mục Đề →</button><button type="button" className="secondary" onClick={() => pickTeacherSection("bank-questions")}>Ngân hàng câu hỏi</button><button type="button" className="secondary" onClick={() => pickTeacherSection("teacher-videos")}>Video</button></div></section>
    : !isTeacher && (teacherSection === "studio" || teacherSection === "sales" || teacherSection === "feedback" || teacherSection === "students") ? <div className="studio-home-wrap">
    {teacherSection === "students" ? (
      <>
        <div style={{ marginBottom: 10 }}>
          <button type="button" className="secondary" onClick={() => pickTeacherSection("studio")}>
            ← Quay về Trạm Khóa học &amp; Học viên V4.1
          </button>
        </div>
        <InsightsView tab={studentTab} onTabChange={setStudentTab} focusStudentId={studentFocusId} focusSignal={studentFocusSignal} isTeacher={isTeacher} />
      </>
    ) : selected ? (
      <CourseBuilder course={selected} isTeacher={isTeacher} onBack={closeCourseDetail} onPreview={() => openPreviewCourse(selected.id)} />
    ) : creating ? (
      <><button className="text-button" onClick={() => setCreating(false)}>← Quay lại</button><CourseForm isTeacher={isTeacher} onDone={(id) => { setCreating(false); openCourseDetail(id); }} /></>
    ) : (
      <AdminSovereignStudioV35
        key={teacherSection === "sales" || teacherSection === "feedback" ? "v41-orders" : "v41-studio"}
        initialTab={teacherSection === "sales" || teacherSection === "feedback" ? "orders" : "courses"}
        onOpenLegacyCourseBuilder={openCourseDetail}
        onOpenExamLibrarySection={() => {
          setBankTab("library");
          pickTeacherSection("matrices");
          syncSectionUrl("matrices", "library");
        }}
      />
    )}
  </div>
    : teacherSection === "studio" || teacherSection === "students" ? <div className="studio-home-wrap">
    {selected ? null : <nav className="bank-tabs cols-2" aria-label="Chọn Khóa học hoặc Học sinh">
      <button type="button" className={teacherSection === "studio" ? "active" : ""} aria-pressed={teacherSection === "studio"} onClick={() => pickTeacherSection("studio")}>Khóa học</button>
      <button type="button" className={teacherSection === "students" ? "active" : ""} aria-pressed={teacherSection === "students"} onClick={() => pickTeacherSection("students")}>Học sinh</button>
    </nav>}
    {teacherSection === "students" ? <InsightsView tab={studentTab} onTabChange={setStudentTab} focusStudentId={studentFocusId} focusSignal={studentFocusSignal} isTeacher={isTeacher} />
    : selected ? <CourseBuilder course={selected} isTeacher={isTeacher} onBack={closeCourseDetail} onPreview={() => openPreviewCourse(selected.id)} />
    : creating ? <><button className="text-button" onClick={() => setCreating(false)}>← Quay lại</button><CourseForm isTeacher={isTeacher} onDone={(id) => { setCreating(false); openCourseDetail(id); }} /></>
    : data.courses.length === 0 ? <><TeacherStartChecklist summary={teacherSummary} onCreateClass={() => setCreating(true)} onNavigate={pickTeacherSection} isTeacher={isTeacher} /><EmptyState isTeacher={isTeacher} onCreate={() => setCreating(true)} /></>
        : <section className="studio-home"><header className="studio-heading"><div><span>{data.courses.filter((course) => course.status === "published").length} khóa đang mở bán</span><h1>Tiếp tục biên soạn</h1></div>{isTeacher ? null : <button className="primary" onClick={() => setCreating(true)}>+ Khóa học mới</button>}</header><TeacherStartChecklist summary={teacherSummary} onCreateClass={() => setCreating(true)} onNavigate={pickTeacherSection} isTeacher={isTeacher} />{isTeacher ? null : <SalesCard courses={data.courses} onOpenSales={() => pickTeacherSection("sales")} />}<div className="course-stack">{data.courses.map((course, index) => <article className="studio-course" key={course.id}><button className="course-open" onClick={() => openCourseDetail(course.id)}><span className="stack-index">{String(index + 1).padStart(2, "0")}</span><div><span className={`status ${course.status}`}>{course.status === "published" ? (course.priceVnd === 0 ? "Miễn phí" : "Đang mở bán") : "Bản nháp"}</span><h2>{typeof course.title === "string" && (course.title.includes("$") || course.title.includes("\\")) ? <MathText>{course.title}</MathText> : course.title}</h2><p>{course.grade} · {course.lessonCount} bài học · {course.questionCount} câu hỏi</p></div><strong>{isTeacher ? "" : money.format(course.priceVnd)}</strong><i aria-hidden="true">→</i></button><div className="course-row-actions">{isTeacher && course.classCode ? <button type="button" className="text-button" onClick={() => { void copyListCode(course.classCode ?? "", `list-${course.id}`); }}>{copiedListCode === `list-${course.id}` ? "Đã sao chép ✓" : "Sao chép mã lớp"}</button> : null}{deleteCourseId === course.id ? <><button className="danger" onClick={() => removeCourse.mutate(course.id)}>Xóa khóa học</button><button className="text-button" onClick={() => setDeleteCourseId(null)}>Hủy</button></> : <button className="text-button muted" onClick={() => setDeleteCourseId(course.id)}>Xóa</button>}</div></article>)}</div></section>}
  </div>
    : teacherSection === "docx-shuffle" ? <DocxShufflePanel />
    : teacherSection === "scores" ? <TeacherScoresView />
    : teacherSection === "sales" ? <OrdersView paymentInstructions={data.paymentInstructions} />
    : isBankSection(teacherSection) ? <>{isTeacher && teacherSection === "matrices" ? <TeacherStartChecklist summary={teacherSummary} onCreateClass={() => pickTeacherSection("matrices")} onNavigate={pickTeacherSection} isTeacher /> : null}<QuestionBank variant={teacherSection === "matrices" ? "exams" : teacherSection === "teacher-videos" ? "videos" : "bank"} controlledTab={bankTab} isTeacher={isTeacher} onTabChange={(next) => { setBankTab(next); // Tab con thuộc đúng mục đang mở: trong mục gộp, các tab matrices / exams / library / import đều ở lại "matrices" (chỉ đổi bankTab); "lessons"/"questions"/"casio-skills" ở lại Ngân hàng; "videos" là mục Video.
      const mapped: TeacherSection = next === "lessons" ? "bank-lessons" : (next === "questions" || next === "casio-skills") ? "bank-questions" : next === "videos" ? "teacher-videos" : "matrices"; setTeacherSection(mapped); try { window.localStorage.setItem("ht-teacher-section", mapped); } catch { /* giữ trong phiên */ } syncSectionUrl(mapped, next); }} /></>
    : teacherSection === "teachers" && !isTeacher ? <TeachersAdminPanel />
    : teacherSection === "feedback" ? <AdminFeedbackPanel isOwner={Boolean(data.isOwner)} />
    : teacherSection === "ai-settings" && !isTeacher ? <LazySlot><AiSettingsViewLazy /></LazySlot>
    : null;
  return <div className="app-shell"><SafeAreaTopScrim backgroundColor="var(--bg)" />
    <div className="teacher-shell">
      <div className="narrow-avatar-bar"><TeacherAvatarLaunchButton displayName={data.teacher?.name ?? "Giáo viên"} onOpen={() => setTeacherPanelOpen(true)} /></div>
      <div className={`teacher-layout${rightRailCollapsed ? " teacher-layout--wide" : ""}`}>
        <nav className="teacher-nav" aria-label="Các mảng quản trị">
          {navItems.map((item) => { const itemActive = teacherSection === item.key || (item.key === "bank-questions" && (teacherSection === "bank-lessons" || teacherSection === "bank-questions")) || (item.key === "studio" && (teacherSection === "students" || teacherSection === "sales" || teacherSection === "feedback")); return <div className="student-nav-group teacher-nav-group" key={`${item.key}-${item.label}`}>
            <button type="button" className={itemActive ? "active" : ""} aria-pressed={itemActive} aria-current={itemActive ? "page" : undefined} title={item.label} onClick={() => pickTeacherSection(item.key)}><span className="nav-rail-icon" aria-hidden="true">{item.icon}</span><span className="student-nav-copy"><b>{item.label}</b><small>{item.hint}</small></span>{item.badge ? <span className="student-nav-badge">{typeof item.badge === "string" && (item.badge.includes("$") || item.badge.includes("\\")) ? <MathText>{item.badge}</MathText> : item.badge}</span> : null}{railBadgeCount(item.badge) ? <span className="nav-rail-count" aria-hidden="true">{railBadgeCount(item.badge)}</span> : null}</button>
          </div>; })}
        </nav>
        <main className="teacher-center">
          {rightRailCollapsed ? (
            <div className="teacher-wide-restore-bar">
              <button
                type="button"
                className="teacher-wide-restore-btn"
                title="Mở lại cột phải (hồ sơ & công cụ nhanh)"
                onClick={() => toggleRightRail(false)}
              >
                ⇤ Hiện cột phải
              </button>
            </div>
          ) : null}
          {centerContent}
        </main>
        <aside className={`teacher-rail-right${teacherPanelOpen ? " panel-popover-open" : ""}`} aria-label="Panel giáo viên: bao quát công việc và hôm nay">
          <TeacherRightPanel isTeacher={isTeacher} teacher={data.teacher} onOpenSearchResult={openSearchResult} onClosePanel={() => setTeacherPanelOpen(false)} onCollapseDesktopRail={() => toggleRightRail(true)} onNavigate={(section) => { setTeacherPanelOpen(false); pickTeacherSection(section); }} activeSection={teacherSection} onOpenOwnerStudio={!isTeacher ? () => setOwnerStudioModalOpen(true) : undefined} onOpenAssistant={!isTeacher ? () => setAssistantOpen(true) : undefined} pendingOrdersCount={Math.max(data.pendingOrders, ownerPendingShowroomCount)} />
        </aside>
      </div>
      {teacherPanelOpen ? <div className="profile-popover-backdrop" aria-hidden="true" onClick={() => setTeacherPanelOpen(false)} /> : null}
    </div>
    <BottomNav tabs={teacherBottomTabs} />
    <CasioDrawer />
    {isTeacher ? null : <><TeacherAssistant open={assistantOpen} onClose={() => setAssistantOpen(false)} /><OwnerStudioModalDialogV35 open={ownerStudioModalOpen} onClose={() => setOwnerStudioModalOpen(false)} /></>}
  </div>;
}
