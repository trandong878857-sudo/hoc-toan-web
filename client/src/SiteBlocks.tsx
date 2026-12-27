import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { EXAM_COUNTDOWN_ENTRIES } from "./examDates";
import { formatActionError, toast } from "./Toast";

export type SiteBlockKey =
  | "heroSection"
  | "featuresSection"
  | "examSection"
  | "newsSection"
  | "librarySection"
  | "howSection"
  | "teacherRegisterSection"
  | "footerSection"
  | "headerBrand"
  | "headerSub"
  | "navLogin"
  | "navLibrary"
  | "navCasio"
  | "navCourses"
  | "navShuffle"
  | "navPricing"
  | "heroTag"
  | "heroTitle"
  | "heroIntro"
  | "feature1Title"
  | "feature1Text"
  | "feature2Title"
  | "feature2Text"
  | "feature3Title"
  | "feature3Text"
  | "examTitle"
  | "examCardsJson"
  | "examCard1Name"
  | "examCard2Name"
  | "examCard3Name"
  | "examCard4Name"
  | "newsTitle"
  | "newsEmpty"
  | "libraryTitle"
  | "introInfo"
  | "statExamLabel"
  | "statQuestionLabel"
  | "statBankLabel"
  | "statVideoLabel"
  | "statCourseLabel"
  | "statGraduationLabel"
  | "statVactLabel"
  | "statHscaLabel"
  | "libraryButton"
  | "howTitle"
  | "step1Title"
  | "step1Text"
  | "step2Title"
  | "step2Text"
  | "step3Title"
  | "step3Text"
  | "step4Title"
  | "step4Text"
  | "refundLinkText"
  | "teacherRegisterTitle"
  | "teacherRegisterIntro"
  | "teacherRegisterBtn"
  | "teacherLoginBtn"
  | "publicLibKicker"
  | "publicLibTitle"
  | "publicLibIntro"
  | "publicLibRegisterBtn"
  | "publicLibCardBtn"
  | "casioLabKicker"
  | "casioLabTitle"
  | "casioLabIntro"
  | "casioLabGuideBtn"
  | "casioLabLibraryBtn"
  | "courseInfo"
  | "footerBrand"
  | "footerTeam"
  | "businessInfo"
  | "footerNote"
  | "contactTitle"
  | "contactEmail"
  | "contactPhone"
  | "footerTermsLabel"
  | "footerPrivacyLabel"
  | "footerRefundLabel";

export type SiteBlock = { key: string; value: string; visible: boolean };
export type SiteNewsItem = {
  id: number;
  title: string;
  body: string;
  source: string;
  sourceUrl: string;
  publishedAt: number | string | null;
};
export type SiteNewsAdminItem = SiteNewsItem & { status: string };
export type SiteStats = {
  examCount: number;
  questionCount: number;
  bankQuestionCount: number;
  videoCount: number;
  courseCount: number;
  graduationExamCount: number;
  vactExamCount: number;
  hscaExamCount?: number;
};
export type SiteContent = { blocks: SiteBlock[]; news: SiteNewsItem[]; stats: SiteStats };
export type ExamNewsScanResult = {
  ok: true;
  scannedFeeds: number;
  fetchedItems: number;
  matchedItems: number;
  insertedCount: number;
  skippedDuplicateCount: number;
  pendingCount: number;
  errors: string[];
};

export interface SiteApi {
  getSiteContent: (args: Record<string, never>) => Promise<SiteContent>;
  saveSiteBlock: (args: { key: SiteBlockKey; value: string; visible: boolean }) => Promise<unknown>;
  listSiteNewsAdmin: (args: Record<string, never>) => Promise<{ news: SiteNewsAdminItem[] }>;
  saveSiteNews: (args: {
    id?: number;
    title: string;
    body: string;
    source: string;
    sourceUrl: string;
    status: string;
  }) => Promise<unknown>;
  deleteSiteNews: (args: { id: number }) => Promise<unknown>;
  suggestSiteNews: (args: { topic: string }) => Promise<unknown>;
  scanExamNewsRss: (args: Record<string, never>) => Promise<ExamNewsScanResult>;
}

export const siteApi = api as unknown as SiteApi;

export type DynamicExamCard = {
  id: string;
  name: string;
  examDate: string; // YYYY-MM-DD hoặc "" nếu chưa có ngày dương lịch cố định
  dateText: string; // Dòng chữ thời gian dự kiến hoặc ghi đè khoảng ngày (vd "11–12/06/2027")
  tentative: boolean;
  registration: string;
  infoLabel: string;
  infoUrl: string;
  visible: boolean;
};

function toIsoDate(d: Date | null): string {
  if (!d) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export const DEFAULT_DYNAMIC_EXAM_CARDS: DynamicExamCard[] = EXAM_COUNTDOWN_ENTRIES.map((e) => ({
  id: e.id,
  name: e.name,
  examDate: toIsoDate(e.examDate),
  dateText: e.dateText ?? (e.examDate ? "" : "Chưa có lịch chính thức — dự kiến tháng 4–5/2027"),
  tentative: Boolean(e.tentative),
  registration: e.registration ?? "",
  infoLabel: e.infoLabel,
  infoUrl: e.infoUrl,
  visible: true,
}));

export function parseIsoExamDate(iso: string): Date | null {
  const m = (iso ?? "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (!Number.isFinite(year) || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return new Date(year, month - 1, day);
}

export function parseExamCardsFromBlocks(blocks?: SiteBlock[]): DynamicExamCard[] {
  const raw = blocks?.find((b) => b.key === "examCardsJson")?.value?.trim() ?? "";
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        const clean: DynamicExamCard[] = parsed
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
          .map((item, idx) => ({
            id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : `exam-${idx + 1}`,
            name: typeof item.name === "string" ? item.name.trim() : "",
            examDate: typeof item.examDate === "string" ? item.examDate.trim() : "",
            dateText: typeof item.dateText === "string" ? item.dateText.trim() : "",
            tentative: Boolean(item.tentative),
            registration: typeof item.registration === "string" ? item.registration.trim() : "",
            infoLabel: typeof item.infoLabel === "string" ? item.infoLabel.trim() : "",
            infoUrl: typeof item.infoUrl === "string" ? item.infoUrl.trim() : "",
            visible: item.visible !== false,
          }))
          .filter((item) => item.name.length > 0);
        if (clean.length > 0) return clean;
      }
    } catch {
      // fallback về 4 kỳ thi mặc định 2027
    }
  }
  const legacyNameKeys: SiteBlockKey[] = [
    "examCard1Name",
    "examCard2Name",
    "examCard3Name",
    "examCard4Name",
  ];
  return DEFAULT_DYNAMIC_EXAM_CARDS.map((card, idx) => {
    const legacyKey = legacyNameKeys[idx];
    const override = legacyKey ? blocks?.find((b) => b.key === legacyKey) : undefined;
    return {
      ...card,
      name: override && override.value.trim() ? override.value.trim() : card.name,
      visible: override ? override.visible !== false : card.visible,
    };
  });
}

export const SITE_BLOCK_LABELS: Record<SiteBlockKey, string> = {
  heroSection: "Mục · Giới thiệu đầu trang",
  featuresSection: "Mục · Thẻ tính năng",
  examSection: "Mục · Kỳ thi sắp tới",
  newsSection: "Mục · Tin tức thi cử",
  librarySection: "Mục · Thư viện đề thi",
  howSection: "Mục · Mua khóa học 4 bước",
  teacherRegisterSection: "Mục · Giáo viên tự đăng ký — dịch vụ cơ bản",
  footerSection: "Mục · Chân trang (cũ)",
  headerBrand: "Đầu trang · Tên phụ (không hiện ở header)",
  headerSub: "Đầu trang · Tên web",
  navLogin: "Menu · Đăng nhập/Đăng ký",
  navLibrary: "Menu · Thư viện",
  navCasio: "Menu · Phòng bấm máy",
  navCourses: "Menu · Khóa học",
  navShuffle: "Menu · Trộn đề (GV)",
  navPricing: "Menu · Bảng giá",
  heroTag: "Giới thiệu · Nhãn nhỏ",
  heroTitle: "Giới thiệu · Tiêu đề chính",
  heroIntro: "Giới thiệu · Đoạn giới thiệu",
  feature1Title: "Thẻ tính năng 1 · Tiêu đề",
  feature1Text: "Thẻ tính năng 1 · Nội dung",
  feature2Title: "Thẻ tính năng 2 · Tiêu đề",
  feature2Text: "Thẻ tính năng 2 · Nội dung",
  feature3Title: "Thẻ tính năng 3 · Tiêu đề",
  feature3Text: "Thẻ tính năng 3 · Nội dung",
  examTitle: "Kỳ thi · Tiêu đề mục",
  examCardsJson: "Kỳ thi · Danh sách kỳ thi đếm ngược (JSON)",
  examCard1Name: "Kỳ thi · Tên thẻ 1 (cũ)",
  examCard2Name: "Kỳ thi · Tên thẻ 2 (cũ)",
  examCard3Name: "Kỳ thi · Tên thẻ 3 (cũ)",
  examCard4Name: "Kỳ thi · Tên thẻ 4 (cũ)",
  newsTitle: "Tin tức · Tiêu đề mục",
  newsEmpty: "Tin tức · Chữ khi chưa có tin",
  libraryTitle: "Thư viện · Tiêu đề mục",
  introInfo: "Thư viện · Giới thiệu chung",
  statExamLabel: "Thư viện · Nhãn số đề thi",
  statQuestionLabel: "Thư viện · Nhãn số câu hỏi",
  statBankLabel: "Thư viện · Nhãn câu ngân hàng",
  statVideoLabel: "Thư viện · Nhãn số video",
  statCourseLabel: "Thư viện · Nhãn số khóa học",
  statGraduationLabel: "Thư viện · Nhãn đề tốt nghiệp",
  statVactLabel: "Thư viện · Nhãn đề V-ACT",
  statHscaLabel: "Thư viện · Nhãn đề H-SCA",
  libraryButton: "Thư viện · Nút vào thư viện",
  howTitle: "Mua khóa · Tiêu đề mục",
  step1Title: "Mua khóa · Bước 1 tiêu đề",
  step1Text: "Mua khóa · Bước 1 nội dung",
  step2Title: "Mua khóa · Bước 2 tiêu đề",
  step2Text: "Mua khóa · Bước 2 nội dung",
  step3Title: "Mua khóa · Bước 3 tiêu đề",
  step3Text: "Mua khóa · Bước 3 nội dung",
  step4Title: "Mua khóa · Bước 4 tiêu đề",
  step4Text: "Mua khóa · Bước 4 nội dung",
  refundLinkText: "Mua khóa · Chữ link hoàn tiền",
  teacherRegisterTitle: "Giáo viên tự đăng ký · Tiêu đề",
  teacherRegisterIntro: "Giáo viên tự đăng ký · Đoạn mô tả",
  teacherRegisterBtn: "Giáo viên tự đăng ký · Nút đăng ký",
  teacherLoginBtn: "Giáo viên tự đăng ký · Nút đăng nhập",
  publicLibKicker: "Trang Thư viện công khai · Dòng phụ",
  publicLibTitle: "Trang Thư viện công khai · Tiêu đề chính",
  publicLibIntro: "Trang Thư viện công khai · Đoạn mô tả",
  publicLibRegisterBtn: "Trang Thư viện công khai · Nút tạo tài khoản",
  publicLibCardBtn: "Trang Thư viện công khai · Nút trên từng thẻ đề",
  casioLabKicker: "Trang Phòng bấm máy · Dòng phụ",
  casioLabTitle: "Trang Phòng bấm máy · Tiêu đề chính",
  casioLabIntro: "Trang Phòng bấm máy · Đoạn mô tả",
  casioLabGuideBtn: "Trang Phòng bấm máy · Nút hướng dẫn bấm máy",
  casioLabLibraryBtn: "Trang Phòng bấm máy · Nút làm thử đề thật",
  courseInfo: "Trang Khóa học · Thông tin khóa học",
  footerBrand: "Chân trang (cũ) · Tên web",
  footerTeam: "Chân trang (cũ) · Đơn vị vận hành",
  businessInfo: "Chân trang (cũ) · ĐKKD",
  footerNote: "Chân trang (cũ) · Bản quyền",
  contactTitle: "Chân trang (cũ) · Liên hệ",
  contactEmail: "Chân trang (cũ) · Email liên hệ",
  contactPhone: "Chân trang (cũ) · SĐT liên hệ",
  footerTermsLabel: "Chân trang (cũ) · Link Điều khoản",
  footerPrivacyLabel: "Chân trang (cũ) · Link Riêng tư",
  footerRefundLabel: "Chân trang (cũ) · Link Hoàn tiền",
};

export const SITE_BLOCK_DEFAULTS: Record<SiteBlockKey, string> = {
  heroSection: "Giới thiệu đầu trang",
  featuresSection: "Thẻ tính năng",
  examSection: "Kỳ thi sắp tới",
  newsSection: "Tin tức thi cử",
  librarySection: "Thư viện đề thi",
  howSection: "Mua khóa học 4 bước",
  teacherRegisterSection: "Giáo viên tự đăng ký — dịch vụ cơ bản",
  footerSection: "Chân trang",
  headerBrand: "Học Gì Học Đi",
  headerSub: "Học Gì Học Đi",
  navLogin: "Đăng nhập/Đăng ký",
  navLibrary: "Thư viện",
  navCasio: "🧮 Phòng bấm máy",
  navCourses: "Khóa học",
  navShuffle: "Trộn đề (GV)",
  navPricing: "Bảng giá",
  heroTag: "Nền tảng Toán THPT thích ứng · Lớp 10–11–12 & V-ACT",
  heroTitle: "Luyện đề Toán THPT chuẩn trường & ĐGNL — AI sửa lỗi sai, tích hợp Casio 580/880.",
  heroIntro:
    "Kho 24.000+ câu hỏi & đề thật các trường/V-ACT đã kiểm duyệt, Gia sư AI Hỏi liền (chụp ảnh/giọng nói), Máy tính Casio ảo ngay trong phòng thi và lộ trình 90 giây mỗi ngày.",
  feature1Title: "Luyện đề thích ứng 24.000+ câu",
  feature1Text:
    "Đề thật các trường THPT, thi thử Tốt nghiệp & V-ACT đã qua kiểm duyệt — chấm điểm tự động, lọc đúng khối lớp và chỉ rõ lỗ hổng kiến thức.",
  feature2Title: "Gia sư AI Hỏi liền & Casio 580/880",
  feature2Text:
    "Chụp ảnh bài tập hoặc hỏi bằng giọng nói để AI giảng chậm từng bước; bấm máy tính Casio fx-580VN X & fx-880BTG ngay trên cùng màn hình.",
  feature3Title: "Lộ trình 90 giây & Video bài giảng",
  feature3Text:
    "Khởi động 6 công thức trọng tâm trong 90 giây trước giờ làm bài, kết hợp video bài giảng & bài giải chi tiết bám sát tiến độ trên trường.",
  examTitle: "Kỳ thi sắp tới",
  examCardsJson: "",
  examCard1Name: "V-ACT 2027 — Đợt 1",
  examCard2Name: "V-ACT 2027 — Đợt 2",
  examCard3Name: "Đánh giá năng lực chuyên biệt (H-SCA) 2027",
  examCard4Name: "Thi tốt nghiệp THPT 2027",
  newsTitle: "Tin tức thi cử",
  newsEmpty: "Chưa có tin thi cử mới. Tin đã kiểm chứng nguồn chính thức sẽ hiện tại đây.",
  libraryTitle: "Thư viện đề thi",
  introInfo:
    "Thư viện đề thi và ngân hàng câu hỏi được biên soạn cho học sinh THPT ôn tập, luyện thi tốt nghiệp và V-ACT. Số liệu trên trang do hệ thống tự đếm từ dữ liệu thật.",
  statExamLabel: "đề thi trong thư viện",
  statQuestionLabel: "câu hỏi trong các đề thi",
  statBankLabel: "câu hỏi trong ngân hàng đề",
  statVideoLabel: "video bài giảng / bài giải",
  statCourseLabel: "khóa học",
  statGraduationLabel: "đề thi thử tốt nghiệp THPT",
  statVactLabel: "đề V-ACT (đánh giá năng lực)",
  statHscaLabel: "đề ĐGNL chuyên biệt (H-SCA)",
  libraryButton: "Vào thư viện đề thi →",
  howTitle: "Mua khóa học bằng mã kích hoạt — 4 bước",
  step1Title: "1. Chọn khóa học",
  step1Text: "Bấm “Khóa học” trên thanh menu để xem giá và lộ trình bài học.",
  step2Title: "2. Mua khóa học",
  step2Text:
    "Bấm “Mua khóa học”, đăng ký tài khoản (hoặc đăng nhập nếu đã có), tạo đơn mua rồi chuyển khoản đúng số tiền và đúng nội dung mã đơn. Đơn vị vận hành đối chiếu và xác nhận thủ công.",
  step3Title: "3. Nhận mã kích hoạt",
  step3Text:
    "Đơn vị vận hành đối chiếu tiền vào với mã đơn, bấm xác nhận rồi gửi mã kích hoạt qua email của bạn.",
  step4Title: "4. Mở khóa học",
  step4Text:
    "Đăng nhập ở cổng học sinh rồi nhập mã kích hoạt trong email vào khóa học là mở ngay.",
  refundLinkText: "Xem Chính sách hoàn tiền trước khi mua.",
  teacherRegisterTitle: "Giáo viên tự đăng ký — dịch vụ cơ bản",
  teacherRegisterIntro:
    "Giáo viên tự tạo tài khoản bằng họ tên, email và mật khẩu để soạn đề từ ma trận, thư viện và ngân hàng câu hỏi; gửi đề cho học sinh qua link / mã đề; chấm tự động và xem kết quả của đề mình gửi. Học sinh đăng ký tài khoản miễn phí, không cần chọn hay mua khóa học. Bán khóa học và mở lớp không thuộc dịch vụ cơ bản của giáo viên.",
  teacherRegisterBtn: "Tự đăng ký giáo viên →",
  teacherLoginBtn: "Đã có tài khoản? Đăng nhập giáo viên",
  publicLibKicker: "Đề chọn lọc có đáp án chi tiết · Làm bài miễn phí, không cần đăng nhập",
  publicLibTitle: "Thư viện đề thi các trường & V-ACT",
  publicLibIntro:
    "Chọn ngay đề Toán Lớp 10, 11, 12, Thi thử Tốt nghiệp THPT hoặc V-ACT — bấm Làm đề này → để vào thẳng phòng thi kèm Máy tính Casio fx-580VN X / fx-880BTG và chấm điểm tự động tức thì.",
  publicLibRegisterBtn: "Tạo tài khoản miễn phí",
  publicLibCardBtn: "Làm đề này →",
  casioLabKicker: "🧮 Thực hành miễn phí · Hỗ trợ cả fx-580VN X & fx-880BTG",
  casioLabTitle: "Phòng bấm máy Casio THPT",
  casioLabIntro:
    "Luyện thao tác 6 chuyên đề bấm máy ăn điểm nhanh nhất Toán THPT & ĐGNL. Bấm ✨ Hướng dẫn bấm máy để máy tính tự phát sáng đúng thứ tự phím cần nhấn.",
  casioLabGuideBtn: "✨ Hướng dẫn bấm máy",
  casioLabLibraryBtn: "📚 Làm thử đề thi thật →",
  courseInfo:
    "Khóa học do Đội ngũ Học Gì Học Đi bán trực tiếp. Mua khóa bằng chuyển khoản, nhận mã kích hoạt để mở khóa và tự học ngay trên web.",
  footerBrand: "Học Gì Học Đi",
  footerTeam: "Đội ngũ Học Gì Học Đi",
  businessInfo: "",
  footerNote:
    "© Đội ngũ Học Gì Học Đi — hocgihocdi.online. Khóa học Toán trực tuyến ghi sẵn cho học sinh THPT tự học.",
  contactTitle: "Liên hệ",
  contactEmail: "lienhe@hocgihocdi.online",
  contactPhone: "",
  footerTermsLabel: "Điều khoản sử dụng",
  footerPrivacyLabel: "Chính sách quyền riêng tư",
  footerRefundLabel: "Chính sách hoàn tiền",
};

/** Ẩn các key chân trang cũ đã gộp sang LegalFooter/ComplianceConfig và key quản lý riêng bằng UI trực quan. */
const HIDDEN_FROM_GENERIC_ADMIN_LIST = new Set<SiteBlockKey>([
  "headerBrand",
  "examCardsJson",
  "examCard1Name",
  "examCard2Name",
  "examCard3Name",
  "examCard4Name",
  "footerSection",
  "footerBrand",
  "footerTeam",
  "businessInfo",
  "footerNote",
  "contactTitle",
  "contactEmail",
  "contactPhone",
  "footerTermsLabel",
  "footerPrivacyLabel",
  "footerRefundLabel",
]);

export const SITE_ADMIN_EDITABLE_KEYS: SiteBlockKey[] = (
  Object.keys(SITE_BLOCK_LABELS) as SiteBlockKey[]
).filter((k) => !HIDDEN_FROM_GENERIC_ADMIN_LIST.has(k));

export function useSiteContent() {
  return useQuery({
    queryKey: ["site-content"],
    queryFn: () => siteApi.getSiteContent({}),
    staleTime: 60 * 1000,
    retry: false,
  });
}

export function siteBlockInfo(
  blocks: SiteBlock[] | undefined,
  key: SiteBlockKey,
): { value: string; visible: boolean } {
  const found = blocks?.find((block) => block.key === key);
  if (!found) return { value: SITE_BLOCK_DEFAULTS[key], visible: true };
  return { value: found.value ?? "", visible: found.visible !== false };
}

export function EditableSiteBlock({
  blockKey,
  blocks,
  editable = false,
  as = "p",
  className,
  multiline = true,
  linkType,
  showToggle = true,
}: {
  blockKey: SiteBlockKey;
  blocks?: SiteBlock[];
  editable?: boolean;
  as?: "h1" | "h2" | "p" | "div" | "span";
  className?: string;
  multiline?: boolean;
  linkType?: "email" | "phone";
  showToggle?: boolean;
}) {
  const queryClient = useQueryClient();
  const info = siteBlockInfo(blocks, blockKey);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [draftVisible, setDraftVisible] = useState(true);
  const save = useMutation({
    mutationFn: (args?: { value: string; visible: boolean }) =>
      siteApi.saveSiteBlock({
        key: blockKey,
        value: args ? args.value : draft.trim(),
        visible: args ? args.visible : draftVisible,
      }),
    onSuccess: async () => {
      setEditing(false);
      await queryClient.invalidateQueries({ queryKey: ["site-content"] });
      toast.success("Đã lưu khối nội dung", SITE_BLOCK_LABELS[blockKey]);
    },
    onError: (error) => toast.fromError(error, "Không lưu được khối nội dung"),
  });
  const startEdit = () => {
    setDraft(info.value);
    setDraftVisible(info.visible);
    setEditing(true);
  };
  if (editing) {
    return (
      <div
        className="site-block-editor"
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <b>
          {SITE_BLOCK_LABELS[blockKey]}
          {blockKey === "contactEmail" ? (
            <>
              {" "}
              <span className="required-mark" aria-hidden="true">
                *
              </span>
            </>
          ) : null}
        </b>
        {multiline ? (
          <textarea
            data-vn-ime
            rows={4}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label={SITE_BLOCK_LABELS[blockKey]}
            autoFocus
          />
        ) : (
          <input
            data-vn-ime
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label={SITE_BLOCK_LABELS[blockKey]}
            autoFocus
          />
        )}
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={draftVisible}
            onChange={(e) => setDraftVisible(e.target.checked)}
          />{" "}
          Hiện khối này trên mặt tiền
        </label>
        {save.error ? <p className="error">{formatActionError(save.error)}</p> : null}
        <div className="row-actions">
          <button
            type="button"
            className="primary"
            disabled={save.isPending}
            onClick={() => save.mutate(undefined)}
          >
            {save.isPending ? "Đang lưu…" : "Lưu"}
          </button>
          <button
            type="button"
            className="secondary"
            disabled={save.isPending}
            onClick={() => setEditing(false)}
          >
            Hủy
          </button>
        </div>
      </div>
    );
  }
  if (!editable && (!info.visible || !info.value.trim())) return null;
  const Tag = as;
  // W3-M7: Tắt render nút nổi ẩn/hiện đè lên thanh Header/Logo Mặt tiền.
  void showToggle;
  const toggleButton = null;
  if (editable && (!info.visible || !info.value.trim())) {
    return (
      <div className="site-block-hidden" onClick={(e) => e.stopPropagation()}>
        <span
          role="button"
          tabIndex={0}
          title="Nhấp đúp để sửa khối này"
          onDoubleClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            startEdit();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") startEdit();
          }}
        >
          {SITE_BLOCK_LABELS[blockKey]} — đang {info.visible ? "trống" : "ẩn"} (nhấp đúp để sửa)
        </span>
        {toggleButton}
      </div>
    );
  }
  const content =
    !editable && linkType === "email" ? (
      <a href={`mailto:${info.value.trim()}`}>{info.value.trim()}</a>
    ) : !editable && linkType === "phone" ? (
      <a href={`tel:${info.value.replace(/[^\d+]/g, "")}`}>{info.value.trim()}</a>
    ) : (
      info.value
    );
  const tag = (
    <Tag
      className={editable ? `${className ?? ""} site-block-editable`.trim() : className}
      title={editable ? "Nhấp đúp để sửa khối này" : undefined}
      onDoubleClick={
        editable
          ? (e) => {
              e.stopPropagation();
              e.preventDefault();
              startEdit();
            }
          : undefined
      }
    >
      {content}
    </Tag>
  );
  return editable ? (
    <span className="site-block-wrap">
      {tag}
      {toggleButton}
    </span>
  ) : (
    tag
  );
}

export function SiteSection({
  sectionKey,
  label,
  blocks,
  editable = false,
  className,
  id,
  ariaLabel,
  children,
}: {
  sectionKey: SiteBlockKey;
  label: string;
  blocks?: SiteBlock[];
  editable?: boolean;
  className?: string;
  id?: string;
  ariaLabel?: string;
  children: ReactNode;
}) {
  const info = siteBlockInfo(blocks, sectionKey);
  if (!editable && !info.visible) return null;
  return (
    <section
      id={id}
      className={`${className ?? ""}${editable && !info.visible ? " site-section-hidden" : ""}`.trim()}
      aria-label={ariaLabel ?? label}
    >
      {/* W3-M7: Gỡ nút nổi ẩn/hiện mục khỏi Mặt tiền; việc ẩn/hiện mục quản trị qua CMS */}
      {editable && !info.visible ? (
        <div className="site-section-bar">
          <span>Mục: {label} — đang ẩn với khách</span>
        </div>
      ) : null}
      {children}
    </section>
  );
}

/**
 * W8-2 (R41-071..072): Danh sách các khối công khai trên Mặt tiền nằm trong khay quản lý Ẩn/Hiện riêng của Owner.
 */
export const OWNER_STOREFRONT_VISIBILITY_KEYS: SiteBlockKey[] = [
  "heroSection",
  "featuresSection",
  "examSection",
  "newsSection",
  "librarySection",
  "howSection",
  "teacherRegisterSection",
  "navLogin",
  "navLibrary",
  "navCasio",
  "navCourses",
  "navShuffle",
  "navPricing",
];

/**
 * W8-2 (R41-071..072): Khay quản lý Ẩn/Hiện khối Mặt tiền riêng cho Owner.
 * - Yêu cầu xác nhận rõ trước khi ẩn bất kỳ khối công khai nào đang hiển thị.
 * - Ngay sau khi ẩn, hiện thanh "Hoàn tác" (Undo) để khôi phục 1 chạm.
 * - Hỗ trợ phím Escape để đóng và trả focus về nút vừa mở.
 */
export function OwnerSiteBlocksVisibilityDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const siteQuery = useSiteContent();
  const blocks = siteQuery.data?.blocks;
  const [confirmHideKey, setConfirmHideKey] = useState<SiteBlockKey | null>(null);
  const [lastHidden, setLastHidden] = useState<{ key: SiteBlockKey; value: string; label: string } | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) {
      openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      };
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    }
    setConfirmHideKey(null);
    if (openerRef.current && document.contains(openerRef.current)) {
      openerRef.current.focus();
      openerRef.current = null;
    }
    return undefined;
  }, [open, onClose]);

  const toggleBlock = useMutation({
    mutationFn: (args: { key: SiteBlockKey; value: string; visible: boolean }) => siteApi.saveSiteBlock(args),
    onSuccess: async (_res, vars) => {
      await queryClient.invalidateQueries({ queryKey: ["site-content"] });
      setConfirmHideKey(null);
      if (!vars.visible) {
        setLastHidden({ key: vars.key, value: vars.value, label: SITE_BLOCK_LABELS[vars.key] });
        toast.info("Đã ẩn khối Mặt tiền", `${SITE_BLOCK_LABELS[vars.key]} đã ẩn với khách — bấm Hoàn tác nếu cần bật lại ngay.`);
      } else {
        setLastHidden((prev) => (prev?.key === vars.key ? null : prev));
        toast.success("Đã hiện lại khối Mặt tiền", SITE_BLOCK_LABELS[vars.key]);
      }
    },
    onError: (err) => toast.fromError(err, "Không đổi được trạng thái khối Mặt tiền"),
  });

  if (!open) return null;

  return (
    <div
      className="owner-blocks-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Khay quản lý Ẩn/Hiện khối Mặt tiền"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="owner-blocks-drawer" onClick={(e) => e.stopPropagation()}>
        <header className="owner-blocks-drawer-head">
          <div>
            <h3>👁️ Ẩn/Hiện khối Mặt tiền</h3>
            <p className="form-note">Bật hoặc ẩn từng mục/menu công khai. Ẩn khối đang hiển thị sẽ yêu cầu xác nhận để tránh bấm nhầm.</p>
          </div>
          <button type="button" className="secondary" onClick={onClose} aria-label="Đóng khay quản lý khối Mặt tiền">
            Đóng ×
          </button>
        </header>

        {lastHidden ? (
          <div className="owner-blocks-undo-bar" role="status" aria-live="polite">
            <span>
              Đã ẩn <b>{lastHidden.label}</b> khỏi Mặt tiền công khai.
            </span>
            <button
              type="button"
              className="primary"
              disabled={toggleBlock.isPending}
              onClick={() =>
                toggleBlock.mutate({
                  key: lastHidden.key,
                  value: lastHidden.value,
                  visible: true,
                })
              }
            >
              ↺ Hoàn tác
            </button>
          </div>
        ) : null}

        <div className="owner-blocks-drawer-list">
          {OWNER_STOREFRONT_VISIBILITY_KEYS.map((key) => {
            const info = siteBlockInfo(blocks, key);
            const label = SITE_BLOCK_LABELS[key];
            const isConfirming = confirmHideKey === key;
            return (
              <div key={key} className={`owner-blocks-drawer-row${info.visible ? "" : " is-hidden"}`}>
                <div className="owner-blocks-drawer-info">
                  <b>{label}</b>
                  <span className={`owner-blocks-state-pill ${info.visible ? "is-on" : "is-off"}`}>
                    {info.visible ? "Đang hiện công khai" : "Đang ẩn với khách"}
                  </span>
                </div>
                {isConfirming ? (
                  <div className="owner-blocks-confirm-box" role="alertdialog" aria-label={`Xác nhận ẩn ${label}`}>
                    <span>Xác nhận ẩn khối công khai “{label}” khỏi Mặt tiền?</span>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="danger"
                        disabled={toggleBlock.isPending}
                        onClick={() => toggleBlock.mutate({ key, value: info.value, visible: false })}
                      >
                        {toggleBlock.isPending ? "Đang ẩn…" : "Xác nhận ẩn"}
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        disabled={toggleBlock.isPending}
                        onClick={() => setConfirmHideKey(null)}
                      >
                        Hủy
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className={info.visible ? "secondary" : "primary"}
                    disabled={toggleBlock.isPending}
                    onClick={() => {
                      if (info.visible) {
                        setConfirmHideKey(key);
                      } else {
                        toggleBlock.mutate({ key, value: info.value, visible: true });
                      }
                    }}
                  >
                    {info.visible ? "Ẩn khối này" : "Hiện lại"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </aside>
    </div>
  );
}
