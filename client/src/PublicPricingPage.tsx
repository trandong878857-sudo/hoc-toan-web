import { useEffect, useMemo, useRef, useState } from "react";
import { MathText } from "./MathText";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, getTeacherToken, type ApiResponse } from "./api";
import {
  HIDDEN_BLOCK_FALLBACK_MESSAGE,
  LegalFooter,
  PersonalDataConsentCheckbox,
  REVIEW_BLOCK_FALLBACK_MESSAGE,
  usePublicComplianceConfig,
} from "./LegalFooter";
import { OtpSixDigitsInput } from "./OtpSixDigitsInput";
import { QrCodeImage } from "./QrCode";
import { formatActionError, toast } from "./Toast";
import { useEscapeDismiss } from "./useEscapeDismiss";

type GuestOrMemberPlusCheckout = ApiResponse<typeof api, "createGuestOrMemberPlusOrder">;

const PENDING_CHECKOUT_STORAGE_KEY = "ht-pending-checkout";
const POST_CHECKOUT_BANNER_KEY = "ht-post-checkout-banner";

const vnd = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
  maximumFractionDigits: 0,
});

type SelectedPlan =
  | {
      kind: "student_plus";
      id: string;
      label: string;
      amountVnd: number;
      durationLabel: string;
      summary: string;
    }
  | {
      kind: "teacher_plan";
      id: string;
      label: string;
      amountVnd: number;
      durationLabel: string;
      summary: string;
    };

type TeacherOrderCheckout = {
  orderCode: string;
  credits: number;
  amountVnd: number;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  qrPayload: string | null;
  sepayConfigured: boolean;
  sepayPgCheckout?: {
    checkoutUrl: string;
    fields: Record<string, string | number>;
    env: "sandbox" | "production";
  } | null;
};

function submitSepayPgForm(checkout: { checkoutUrl: string; fields: Record<string, string | number> }) {
  const form = document.createElement("form");
  form.method = "POST";
  form.action = checkout.checkoutUrl;
  form.style.display = "none";
  for (const [k, v] of Object.entries(checkout.fields)) {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = k;
    input.value = String(v);
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
}

export function PublicPricingPage({
  studentSession,
  studentCode,
  onStudentSession,
  onNavigate,
}: {
  studentSession?: string;
  studentCode?: string;
  onStudentSession?: (token: string) => void;
  onNavigate: (path: string) => void;
}) {
  const compliance = usePublicComplianceConfig();
  const cfg = compliance.data;

  const [selectedPlan, setSelectedPlan] = useState<SelectedPlan | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);
  const [reviewNoticed, setReviewNoticed] = useState(false);
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestGrade, setGuestGrade] = useState<"10" | "11" | "12">("12");
  const [promoCodeInput, setPromoCodeInput] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get("ref")?.trim().toUpperCase() ?? "";
    } catch {
      return "";
    }
  });
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    label: string;
    originalAmountVnd: number;
    discountAmountVnd: number;
    finalAmountVnd: number;
  } | null>(null);
  const [promoError, setPromoError] = useState("");
  const [checkingSepay, setCheckingSepay] = useState(false);
  const [studentCheckout, setStudentCheckout] = useState<GuestOrMemberPlusCheckout | null>(null);
  const [teacherCheckout, setTeacherCheckout] = useState<TeacherOrderCheckout | null>(null);
  const [checkoutError, setCheckoutError] = useState("");
  const [copiedKey, setCopiedKey] = useState("");
  const [paidDone, setPaidDone] = useState(false);
  const [authVerifyInfo, setAuthVerifyInfo] = useState<{ email: string; notice: string } | null>(null);
  const [verifyMode, setVerifyMode] = useState<"otp" | "password">("otp");
  const [verifyOtp, setVerifyOtp] = useState("");
  const [verifyPassword, setVerifyPassword] = useState("");
  const pollRef = useRef<number | null>(null);

  const hasStudentCreds = Boolean(studentSession || studentCode);
  const pricingWorkspaceQuery = useQuery({ queryKey: ["workspace"], queryFn: () => api.getWorkspace({}), staleTime: 30_000 });
  const hasTeacherCreds = Boolean(pricingWorkspaceQuery.data?.teacher || pricingWorkspaceQuery.data?.isOwner || getTeacherToken());

  const applyPromo = useMutation({
    mutationFn: (vars: { code: string; packageId: string }) =>
      api.validatePromoCode({
        code: vars.code,
        scope: "student_plus",
        packageId: vars.packageId,
        buyerEmail: guestEmail.trim() || undefined,
      }),
    onSuccess: (res) => {
      if (res.valid && res.code) {
        setPromoError("");
        setAppliedPromo({
          code: res.code,
          label: res.label || "Đã áp dụng ưu đãi",
          originalAmountVnd: res.originalAmountVnd,
          discountAmountVnd: res.discountAmountVnd,
          finalAmountVnd: res.finalAmountVnd,
        });
      } else {
        setAppliedPromo(null);
        setPromoError(res.reason || "Mã ưu đãi không hợp lệ.");
      }
    },
    onError: (err) => {
      setAppliedPromo(null);
      setPromoError(formatActionError(err));
    },
  });

  const createStudentOrder = useMutation({
    mutationFn: (packageId: string) =>
      api.createGuestOrMemberPlusOrder({
        sessionToken: studentSession || undefined,
        accessCode: studentCode || undefined,
        packageId,
        promoCode: appliedPromo?.code || undefined,
        ...(!hasStudentCreds
          ? {
              learnerName: guestName.trim(),
              learnerEmail: guestEmail.trim(),
              guestGrade,
            }
          : {}),
      }),
    onSuccess: (res) => {
      setCheckoutError("");
      setPaidDone(false);
      setAuthVerifyInfo(null);
      setStudentCheckout(res);
      if (res.checkoutClaimToken) {
        try {
          window.sessionStorage.setItem(`ht-claim-${res.orderCode}`, res.checkoutClaimToken);
        } catch {
          // ignore
        }
      }
    },
    onError: (err) => {
      const msg = formatActionError(err);
      setCheckoutError(msg);
      toast.error("Chưa khởi tạo được thanh toán", msg);
    },
  });

  const verifyExistingOtp = useMutation({
    mutationFn: () => api.verifyEmailLoginCode({ email: authVerifyInfo?.email ?? "", code: verifyOtp.trim() }),
    onSuccess: (res) => {
      toast.success("Đăng nhập thành công!", "Gói dịch vụ đã được mở khóa trên tài khoản của em.");
      onStudentSession?.(res.sessionToken);
      onNavigate("/");
    },
    onError: (err) => toast.fromError(err, "Mã 6 số chưa đúng"),
  });

  const verifyExistingPassword = useMutation({
    mutationFn: () => api.loginStudentWithPassword({ email: authVerifyInfo?.email ?? "", password: verifyPassword }),
    onSuccess: (res) => {
      toast.success("Đăng nhập thành công!", "Gói dịch vụ đã được mở khóa trên tài khoản của em.");
      onStudentSession?.(res.sessionToken);
      onNavigate("/");
    },
    onError: (err) => toast.fromError(err, "Mật khẩu chưa đúng"),
  });

  const copyField = async (text: string, key: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(""), 2000);
    } catch {
      toast.info("Không sao chép tự động được", "Em hãy bôi đen và sao chép thủ công nhé.");
    }
  };

  // Tự mở lại đúng gói nếu khách vừa bấm "Đã có tài khoản? Đăng nhập trước" rồi quay lại
  useEffect(() => {
    if (!cfg || selectedPlan) return;
    try {
      const raw = window.sessionStorage.getItem(PENDING_CHECKOUT_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { kind?: string; targetId?: string };
      if (parsed.kind === "student_plus" && parsed.targetId && hasStudentCreds) {
        const pkg = (cfg.pricing.studentPlus.packages ?? []).find((p) => p.id === parsed.targetId && p.enabled);
        window.sessionStorage.removeItem(PENDING_CHECKOUT_STORAGE_KEY);
        if (pkg) {
          setSelectedPlan({
            kind: "student_plus",
            id: pkg.id,
            label: `Học Tốt Plus — ${pkg.label}`,
            amountVnd: pkg.amountVnd,
            durationLabel: `${pkg.days} ngày sử dụng`,
            summary: `Mở khóa kho đề, lời giải chi tiết, Sổ tay công thức 9+, Gia sư AI (${cfg.pricing.studentPlus.plusAiTurnsPerDay} lượt/ngày).`,
          });
        }
      }
    } catch {
      // ignore
    }
  }, [cfg, hasStudentCreds, selectedPlan]);

  // Tự động kiểm tra thanh toán mỗi 3 giây ngay trong khung QR
  useEffect(() => {
    if (!studentCheckout || paidDone || authVerifyInfo) return;
    let cancelled = false;
    const checkOnce = async () => {
      try {
        if (studentCheckout.checkoutClaimToken) {
          const res = await api.claimPaidCheckoutSession({
            orderType: "student_plus",
            orderCode: studentCheckout.orderCode,
            checkoutClaimToken: studentCheckout.checkoutClaimToken,
          });
          if (cancelled || !res.paid) return;
          if (res.requiresAuthVerification) {
            setAuthVerifyInfo({
              email: res.email ?? guestEmail.trim(),
              notice:
                res.notice ||
                `Thanh toán thành công! Gói đã được cộng vào tài khoản ${res.email ?? guestEmail.trim()} — em hãy nhập mật khẩu hoặc mã 6 số vừa gửi qua email để vào học ngay.`,
            });
            return;
          }
          if (res.sessionToken) {
            setPaidDone(true);
            try {
              window.sessionStorage.setItem(
                POST_CHECKOUT_BANNER_KEY,
                res.notice ||
                  "Tài khoản đã mở khóa! Em hãy bấm Đặt mật khẩu (và kiểm tra lại email nhận thông báo) trong mục Tài khoản nhé.",
              );
            } catch {
              // ignore
            }
            toast.success("Thanh toán thành công!", "Đang mở thẳng vào phòng luyện đề cho em…");
            onStudentSession?.(res.sessionToken);
            onNavigate("/");
          }
        } else if (hasStudentCreds) {
          const res = await api.getStudentPlusOrderStatus({
            sessionToken: studentSession || undefined,
            accessCode: studentCode || undefined,
            orderCode: studentCheckout.orderCode,
          });
          if (cancelled) return;
          if (res.found && res.status === "paid") {
            setPaidDone(true);
            toast.success("Đã kích hoạt gói thành công!", `Đã cộng +${res.durationDays ?? ""} ngày sử dụng.`);
          }
        }
      } catch {
        // Thử lại nhịp sau
      }
    };
    void checkOnce();
    pollRef.current = window.setInterval(() => {
      void checkOnce();
    }, 3000);
    return () => {
      cancelled = true;
      if (pollRef.current !== null) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [studentCheckout, paidDone, authVerifyInfo, hasStudentCreds, studentSession, studentCode, guestEmail, onStudentSession, onNavigate]);

  const createTeacherOrder = useMutation({
    mutationFn: async (packageId: string) => {
      const token = getTeacherToken();
      const r = await fetch("/api/docx-shuffle/orders/create", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "content-type": "application/json",
          "x-requested-with": "XMLHttpRequest",
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ packageId }),
      });
      const d = (await r.json().catch(() => ({}))) as Partial<TeacherOrderCheckout> & { error?: string };
      if (!r.ok) {
        throw new Error(d?.error || `Không tạo được đơn thanh toán (${r.status}).`);
      }
      return d as TeacherOrderCheckout;
    },
    onSuccess: (res) => {
      setCheckoutError("");
      setTeacherCheckout(res);
    },
    onError: (err) => {
      const msg = formatActionError(err);
      setCheckoutError(msg);
      toast.error("Chưa khởi tạo được thanh toán", msg);
    },
  });

  const closeModal = () => {
    setSelectedPlan(null);
    setConsentChecked(false);
    setReviewNoticed(false);
    setStudentCheckout(null);
    setTeacherCheckout(null);
    setCheckoutError("");
    setPaidDone(false);
    setAuthVerifyInfo(null);
    setVerifyOtp("");
    setVerifyPassword("");
  };
  useEscapeDismiss(selectedPlan !== null, closeModal);

  const openOrderModal = (plan: SelectedPlan) => {
    setSelectedPlan(plan);
    setConsentChecked(false);
    setReviewNoticed(false);
    setStudentCheckout(null);
    setTeacherCheckout(null);
    setCheckoutError("");
    setPaidDone(false);
    setAuthVerifyInfo(null);
    setAppliedPromo(null);
    setPromoError("");
    if (plan.kind === "student_plus" && promoCodeInput.trim().length >= 3) {
      applyPromo.mutate({ code: promoCodeInput.trim(), packageId: plan.id });
    }
  };

  const handleConfirmOrder = () => {
    if (!selectedPlan || !consentChecked || !cfg) return;
    setCheckoutError("");
    if (cfg.commerceMode === "review") {
      setReviewNoticed(true);
      return;
    }
    if (cfg.commerceMode === "hidden") {
      setCheckoutError(cfg.hiddenBlockMessage || HIDDEN_BLOCK_FALLBACK_MESSAGE);
      return;
    }
    if (selectedPlan.kind === "student_plus") {
      if (!hasStudentCreds) {
        if (guestName.trim().length < 2) {
          setCheckoutError("Em hãy nhập họ và tên (ít nhất 2 ký tự).");
          return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guestEmail.trim())) {
          setCheckoutError("Em hãy nhập email đúng định dạng để nhận xác nhận và mở tài khoản.");
          return;
        }
      }
      createStudentOrder.mutate(selectedPlan.id);
    } else {
      if (!hasTeacherCreds) {
        onNavigate("/?teacher-login=1");
        return;
      }
      createTeacherOrder.mutate(selectedPlan.id);
    }
  };

  const showroomCatalogQuery = useQuery({
    queryKey: ["public-showroom-catalog", "pricing-page"],
    queryFn: () =>
      api.getShowroomCatalog({
        sessionToken: studentSession || undefined,
        accessCode: studentCode || undefined,
      }),
    staleTime: 30_000,
  });

  const plusPackages = useMemo(
    () => (cfg?.pricing.studentPlus.packages ?? []).filter((p) => p.enabled && p.amountVnd > 0),
    [cfg],
  );
  const teacherPackages = useMemo(
    () => (cfg?.pricing.teacherPlan.packages ?? []).filter((p) => p.amountVnd > 0),
    [cfg],
  );
  type PricingShowroomCourse = { id: number; title: string; badgeText?: string; grade?: string; priceVnd: number; description?: string };
  type PricingShowroomBundle = { id: number; title: string; badgeText?: string; priceVnd: number; subtitle?: string };
  const showroomBundles: PricingShowroomBundle[] = (showroomCatalogQuery.data?.bundles ?? []) as PricingShowroomBundle[];
  const tripwireCards = useMemo<PricingShowroomCourse[]>(
    () => (showroomCatalogQuery.data?.tripwireCard ? [showroomCatalogQuery.data.tripwireCard as PricingShowroomCourse] : []),
    [showroomCatalogQuery.data?.tripwireCard],
  );
  const examAndSgkCards = useMemo<PricingShowroomCourse[]>(
    () => [
      ...((showroomCatalogQuery.data?.examPacks ?? []) as PricingShowroomCourse[]),
      ...((showroomCatalogQuery.data?.twoTierCourses ?? []) as PricingShowroomCourse[]),
    ],
    [showroomCatalogQuery.data?.examPacks, showroomCatalogQuery.data?.twoTierCourses],
  );

  return (
    <div className="legal-page-shell">
      <header className="legal-top-bar">
        <a
          href="/"
          className="legal-top-brand"
          onClick={(e) => {
            e.preventDefault();
            onNavigate("/");
          }}
        >
          <span className="public-logo" aria-hidden="true">∑</span>
          <span>Học Gì Học Đi — Bảng giá dịch vụ</span>
        </a>
        <div className="legal-top-actions">
          <a
            href="/"
            className="secondary legal-top-btn"
            onClick={(e) => {
              e.preventDefault();
              onNavigate("/");
            }}
          >
            ← Quay về trang học
          </a>
        </div>
      </header>

      <main className="legal-main-wrap pricing-page-wrap">
        {cfg?.commerceMode === "hidden" ? (
          <section className="legal-card pricing-hidden-card">
            <span className="legal-kicker">THÔNG BÁO DỊCH VỤ</span>
            <h1>Bảng giá dịch vụ</h1>
            <p className="pricing-hidden-message">
              {cfg.hiddenBlockMessage || HIDDEN_BLOCK_FALLBACK_MESSAGE}
            </p>
            <div className="row-actions">
              <button type="button" className="primary" onClick={() => onNavigate("/")}>
                ← Quay về trang học
              </button>
            </div>
          </section>
        ) : (
          <>
            <section className="pricing-hero">
              <span className="legal-kicker">BẢNG GIÁ DỊCH VỤ SỐ CÔNG KHAI</span>
              <h1>Bảng giá phần mềm tự học Toán THPT &amp; Công cụ Giáo viên</h1>
              <p className="pricing-disclosure">
                <b>Bản chất dịch vụ:</b> Học Gì Học Đi (<code>hocgihocdi.online</code>) là nền tảng phần mềm hỗ trợ tự học, luyện đề trực tuyến và học liệu số môn Toán THPT / Đánh giá năng lực (V-ACT), <b>không phải cơ sở đào tạo cấp văn bằng hay chứng chỉ quốc gia</b>. Mọi mức giá niêm yết bằng Đồng Việt Nam (VNĐ) bên dưới đã bao gồm toàn bộ chi phí dịch vụ, không phát sinh phụ thu ẩn.
              </p>

              {cfg?.commerceMode === "review" ? (
                <div className="pricing-review-banner" role="status">
                  <strong>🟡 Trạng thái chờ xác nhận Thông báo TMĐT (Bộ Công Thương):</strong>{" "}
                  {cfg.reviewBlockMessage || REVIEW_BLOCK_FALLBACK_MESSAGE}
                </div>
              ) : null}
            </section>

            {compliance.isPending ? (
              <div className="bank-loading-skeleton" role="status" aria-live="polite">
                <div className="bank-loading-label">Đang tải chi tiết bảng giá dịch vụ…</div>
                {[1, 2, 3].map((n) => (
                  <div key={n} className="bank-skeleton-row">
                    <span className="bank-skeleton-bar w-prompt" />
                    <span className="bank-skeleton-bar w-meta" />
                  </div>
                ))}
              </div>
            ) : compliance.error || !cfg ? (
              <section className="legal-card">
                <h2>Không tải được cấu hình bảng giá</h2>
                <p className="error">{formatActionError(compliance.error)}</p>
                <div className="row-actions">
                  <button type="button" className="secondary" onClick={() => void compliance.refetch()}>
                    Thử lại
                  </button>
                  <button type="button" className="primary" onClick={() => onNavigate("/")}>
                    ← Quay về trang chính
                  </button>
                </div>
              </section>
            ) : (
              <>

            {/* 1. GÓI HỌC TẬP CƠ BẢN (MIỄN PHÍ) */}
            <section className="pricing-section" aria-labelledby="pricing-free-heading">
              <div className="pricing-section-head">
                <h2 id="pricing-free-heading">1. Gói Học tập Cơ bản (Miễn phí)</h2>
                <p>Dành cho mọi học sinh THPT và giáo viên đăng ký tài khoản trải nghiệm không giới hạn thời gian.</p>
              </div>
              <div className="pricing-grid pricing-grid-single">
                <article className="pricing-card pricing-card-free">
                  <div className="pricing-card-head">
                    <span className="pricing-badge pricing-badge-free">Miễn phí 100%</span>
                    <h3>Tài khoản Học sinh &amp; Giáo viên Cơ bản</h3>
                    <div className="pricing-amount">0đ <span>/ không giới hạn thời gian</span></div>
                  </div>
                  <p className="pricing-card-desc">
                    Phần mềm hỗ trợ tự học Toán lớp 10–11–12 &amp; luyện đề theo chương trình GDPT 2018 (học liệu số tự học, không cấp văn bằng/chứng chỉ).
                  </p>
                  <ul className="pricing-specs">
                    <li><b>Tổng giá thanh toán:</b> 0 VNĐ (miễn phí, không thu phí ẩn).</li>
                    <li><b>Thời hạn sử dụng:</b> Không giới hạn thời hạn tài khoản.</li>
                    <li>
                      <b>Quyền lợi Học sinh miễn phí:</b> Làm toàn bộ đề giáo viên gửi link riêng không giới hạn; tự luyện {cfg.pricing.studentPlus.freeExamsPerDay} đề thư viện/ngày; mở {cfg.pricing.studentPlus.freeExplanationsPerDay} lời giải chi tiết/ngày; Sổ tay công thức tầng Chuẩn SGK; {cfg.pricing.studentPlus.freeAiTurnsPerDay} lượt Gia sư AI/ngày; {cfg.pricing.studentPlus.freeQuickAskDailyLimit} lượt Hỏi liền AI/ngày; {cfg.pricing.studentPlus.freeDeepQuestionsPerDay} câu Trợ giảng hỏi sâu/ngày.
                    </li>
                    <li>
                      <b>Quyền lợi Giáo viên miễn phí:</b> Soạn đề từ ma trận, ngân hàng câu hỏi, gửi link thi trực tuyến chấm tự động, xem trước trộn đề Word/LaTeX miễn phí 100% và tặng sẵn {cfg.pricing.teacherPlan.freeCreditsOnSignup} lượt tải đề trộn khi đăng ký.
                    </li>
                    <li><b>Thiết bị tương thích:</b> Trình duyệt Web (máy tính, máy tính bảng, điện thoại) và ứng dụng di động iOS/Android.</li>
                    <li><b>Giới hạn tài khoản:</b> 01 tài khoản cá nhân / email đăng ký.</li>
                  </ul>
                  <div className="pricing-card-foot">
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => onNavigate("/?auth=register")}
                    >
                      Đăng ký tài khoản miễn phí →
                    </button>
                  </div>
                </article>
              </div>
            </section>

            {/* 1B. VÉ TRẢI NGHIỆM 7 NGÀY, CÁC GÓI KỲ THI & SGK VÀ COMBO TỪ DANH MỤC THỰC */}
            {tripwireCards.length > 0 || examAndSgkCards.length > 0 || showroomBundles.length > 0 ? (
              <section className="pricing-section" aria-labelledby="pricing-showroom-heading">
                <div className="pricing-section-head">
                  <h2 id="pricing-showroom-heading">1B. Vé trải nghiệm 7 ngày, Gói Kỳ thi &amp; SGK và Combo</h2>
                  <p>Đồng bộ trực tiếp từ danh mục khóa học đang công bố trên hệ thống.</p>
                </div>
                <div className="pricing-grid">
                  {tripwireCards.map((c) => (
                    <article key={`tw-${c.id}`} className="pricing-card">
                      <div className="pricing-card-head">
                        <span className="pricing-badge">{c.badgeText || "Trải nghiệm 7 ngày"}</span>
                        <h3>{c.title}</h3>
                        <div className="pricing-amount">{vnd.format(c.priceVnd)}</div>
                      </div>
                      <p className="pricing-card-desc">{c.description}</p>
                      <div className="pricing-card-foot">
                        <button type="button" className="primary" onClick={() => onNavigate(`/?course=${c.id}`)}>
                          Xem chi tiết gói →
                        </button>
                      </div>
                    </article>
                  ))}
                  {examAndSgkCards.map((c) => (
                    <article key={`cs-${c.id}`} className="pricing-card">
                      <div className="pricing-card-head">
                        <span className="pricing-badge">{c.badgeText || c.grade}</span>
                        <h3>{c.title}</h3>
                        <div className="pricing-amount">{vnd.format(c.priceVnd)}</div>
                      </div>
                      <p className="pricing-card-desc">{c.description}</p>
                      <div className="pricing-card-foot">
                        <button type="button" className="primary" onClick={() => onNavigate(`/?course=${c.id}`)}>
                          Xem chi tiết gói →
                        </button>
                      </div>
                    </article>
                  ))}
                  {showroomBundles.map((b) => (
                    <article key={`bd-${b.id}`} className="pricing-card">
                      <div className="pricing-card-head">
                        <span className="pricing-badge">{b.badgeText || "Combo tiết kiệm"}</span>
                        <h3>{b.title}</h3>
                        <div className="pricing-amount">{vnd.format(b.priceVnd)}</div>
                      </div>
                      <p className="pricing-card-desc">{b.subtitle}</p>
                      <div className="pricing-card-foot">
                        <button type="button" className="primary" onClick={() => onNavigate("/")}>
                          Xem Combo trên trang chủ →
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            ) : null}

            {/* 2. GÓI HỌC TỐT PLUS CHO HỌC SINH */}
            {cfg.enableStudentPlusSales && plusPackages.length > 0 ? (
              <section className="pricing-section" aria-labelledby="pricing-plus-heading">
                <div className="pricing-section-head">
                  <h2 id="pricing-plus-heading">2. Gói Học Tốt Plus dành cho Học sinh</h2>
                  <p>
                    Mở rộng toàn diện kho đề tự luyện, lời giải chi tiết, Sổ tay công thức 9+ và Gia sư AI Toán THPT/ĐGNL.
                  </p>
                </div>
                <div className="pricing-grid">
                  {plusPackages.map((pkg) => {
                    const perDay = Math.max(100, Math.round(pkg.amountVnd / Math.max(1, pkg.days)));
                    return (
                      <article key={pkg.id} className="pricing-card">
                        <div className="pricing-card-head">
                          {pkg.badge ? <span className="pricing-badge">{typeof pkg.badge === "string" && (pkg.badge.includes("$") || pkg.badge.includes("\\")) ? <MathText>{pkg.badge}</MathText> : pkg.badge}</span> : null}
                          <h3>{pkg.label}</h3>
                          <div className="pricing-amount">
                            <span>{vnd.format(pkg.amountVnd)}</span>
                            <small className="pricing-unit-sub">
                              / {pkg.days} ngày (~{perDay.toLocaleString("vi-VN")}đ/ngày)
                            </small>
                          </div>
                        </div>
                        <p className="pricing-card-desc">
                          Phần mềm hỗ trợ tự học &amp; luyện đề Toán THPT/ĐGNL trực tuyến mở khóa toàn bộ kho đề, lời giải và công cụ AI hỗ trợ học tập (không phải cơ sở cấp văn bằng, chứng chỉ quốc gia).
                        </p>
                        <ul className="pricing-specs">
                          <li>
                            <b>Tổng giá thanh toán:</b> {vnd.format(pkg.amountVnd)} (đã bao gồm mọi chi phí, không phụ thu ẩn).
                          </li>
                          <li>
                            <b>Thời hạn sử dụng:</b> {pkg.days} ngày kể từ thời điểm kích hoạt tự động (cộng dồn nếu còn ngày cũ).
                          </li>
                          <li>
                            <b>Tính năng phần mềm:</b> Luyện không giới hạn kho đề Thư viện &amp; ĐGNL; mở toàn bộ lời giải chi tiết; mở khóa Sổ tay công thức tầng Giải nhanh 9+ &amp; Tham số m; lưu tiến độ thích ứng BKT.
                          </li>
                          <li>
                            <b>Giới hạn tài khoản / lượt dùng mỗi ngày:</b> 01 tài khoản học sinh cá nhân · Gia sư AI hỏi ngược tối đa {cfg.pricing.studentPlus.plusAiTurnsPerDay} lượt/ngày · Hỏi liền đa phương thức {cfg.pricing.studentPlus.plusQuickAskDailyLimit} lượt/ngày · Trợ giảng hỏi sâu {cfg.pricing.studentPlus.plusDeepQuestionsPerDay} câu/ngày · AI chấm bài tự luận {cfg.pricing.studentPlus.plusEssayAiGradesPerDay} lượt/ngày.
                          </li>
                          <li>
                            <b>Thiết bị tương thích:</b> Trình duyệt Web máy tính/điện thoại &amp; ứng dụng di động iOS/Android.
                          </li>
                        </ul>
                        <div className="pricing-card-foot">
                          <button
                            type="button"
                            className="primary"
                            onClick={() =>
                              openOrderModal({
                                kind: "student_plus",
                                id: pkg.id,
                                label: `Học Tốt Plus — ${pkg.label}`,
                                amountVnd: pkg.amountVnd,
                                durationLabel: `${pkg.days} ngày sử dụng`,
                                summary: `Mở khóa kho đề, lời giải chi tiết, Sổ tay công thức 9+, Gia sư AI (${cfg.pricing.studentPlus.plusAiTurnsPerDay} lượt/ngày), Hỏi liền (${cfg.pricing.studentPlus.plusQuickAskDailyLimit} lượt/ngày).`,
                              })
                            }
                          >
                            Chọn gói / Đăng ký mua
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {/* 3. GÓI CÔNG CỤ AI & QUẢN LÝ ĐỀ CHO GIÁO VIÊN */}
            {cfg.enableTeacherPlanSales && teacherPackages.length > 0 ? (
              <section className="pricing-section" aria-labelledby="pricing-teacher-heading">
                <div className="pricing-section-head">
                  <h2 id="pricing-teacher-heading">3. Gói Công cụ AI &amp; Quản lý Đề dành cho Giáo viên</h2>
                  <p>
                    Dành cho giáo viên Toán sử dụng công cụ Trộn đề Word (MathType thật) &amp; LaTeX (.tex) xuất trọn bộ đề in + đáp án + file giải chi tiết.
                  </p>
                </div>
                <div className="pricing-grid">
                  {teacherPackages.map((pkg) => {
                    const perCredit = Math.max(100, Math.round(pkg.amountVnd / Math.max(1, pkg.credits)));
                    return (
                      <article key={pkg.id} className="pricing-card">
                        <div className="pricing-card-head">
                          <span className="pricing-badge pricing-badge-teacher">Công cụ Giáo viên</span>
                          <h3>{pkg.label}</h3>
                          <div className="pricing-amount">
                            <span>{vnd.format(pkg.amountVnd)}</span>
                            <small className="pricing-unit-sub">
                              / {pkg.credits} lượt tải (~{perCredit.toLocaleString("vi-VN")}đ/lượt)
                            </small>
                          </div>
                        </div>
                        <p className="pricing-card-desc">
                          Gói lượt mở khóa tải trọn bộ đề kiểm tra trộn Word (.docx MathType chuẩn), LaTeX (.tex) và bảng đáp án (phần mềm hỗ trợ biên soạn học liệu số cho giáo viên, không cấp văn bằng/chứng chỉ).
                        </p>
                        <ul className="pricing-specs">
                          <li>
                            <b>Tổng giá thanh toán:</b> {vnd.format(pkg.amountVnd)} (đã bao gồm mọi chi phí, không phụ thu ẩn).
                          </li>
                          <li>
                            <b>Thời hạn sử dụng:</b> {pkg.credits} lượt mở khóa tải bộ đề trộn (lượt chưa dùng được bảo lưu trên tài khoản, không giới hạn ngày hết hạn).
                          </li>
                          <li>
                            <b>Tính năng phần mềm:</b> Tiền xử lý, chuẩn hóa AI &amp; xem trước miễn phí 100%; mỗi lần mở khóa trọn bộ 1 đợt trộn (xuất Word MathType, LaTeX, PDF đáp án, gói ZIP) tính 01 lượt.
                          </li>
                          <li>
                            <b>Giới hạn tài khoản / đợt trộn:</b> 01 tài khoản giáo viên · Hỗ trợ trộn tối đa {cfg.pricing.teacherPlan.paidMaxVersions} mã đề trong mỗi đợt trộn.
                          </li>
                          <li>
                            <b>Thiết bị tương thích:</b> Trình duyệt Web máy tính/điện thoại &amp; ứng dụng di động iOS/Android.
                          </li>
                        </ul>
                        <div className="pricing-card-foot">
                          <button
                            type="button"
                            className="primary"
                            onClick={() =>
                              openOrderModal({
                                kind: "teacher_plan",
                                id: pkg.id,
                                label: `Công cụ Giáo viên — ${pkg.label}`,
                                amountVnd: pkg.amountVnd,
                                durationLabel: `${pkg.credits} lượt tải bộ đề trộn`,
                                summary: `Cộng ${pkg.credits} lượt mở khóa tải bộ đề Word MathType / LaTeX / ZIP, tối đa ${cfg.pricing.teacherPlan.paidMaxVersions} mã đề/đợt.`,
                              })
                            }
                          >
                            Chọn gói / Đăng ký mua
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {/* 4. LỚP HỌC THÊM KÈM GIÁO VIÊN (TẦNG 4 — KHÔNG BÁN TỰ ĐỘNG) */}
            <section className="pricing-section" aria-labelledby="pricing-class-heading">
              <div className="pricing-section-head">
                <h2 id="pricing-class-heading">Lớp học thêm kèm Giáo viên (Tầng 4)</h2>
                <p>Học trực tiếp cùng Giáo viên bộ môn theo mã lớp riêng, chấm bài &amp; theo dõi lộ trình hàng tuần.</p>
              </div>
              <div className="pricing-grid pricing-grid-single">
                <article className="pricing-card">
                  <div className="pricing-card-head">
                    <span className="pricing-badge">Duyệt qua Mã lớp</span>
                    <h3>Lớp kèm Giáo viên (Toán 10 · 11 · 12)</h3>
                    <div className="pricing-amount">Theo lớp học <span>/ Giáo viên xét duyệt</span></div>
                  </div>
                  <p className="pricing-card-desc">
                    Lớp học kèm Giáo viên không mở mua tự động — học sinh nhập mã lớp do Giáo viên cấp để gửi yêu cầu tham gia (kiểm tra khớp khối lớp).
                  </p>
                  <div className="pricing-card-foot">
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => onNavigate("/?auth=login")}
                    >
                      Đăng ký xin vào lớp kèm Giáo viên (nhập mã lớp) →
                    </button>
                  </div>
                </article>
              </div>
            </section>

            <section className="legal-card pricing-foot-note">
              <h3>Quy trình đặt mua &amp; kích hoạt dịch vụ</h3>
              <ol>
                <li>Chọn gói dịch vụ phù hợp và xem kỹ mô tả tính năng, thời hạn, hạn mức sử dụng và tổng số tiền thanh toán.</li>
                <li>Kiểm tra tóm tắt đơn hàng, đọc và chủ động tích chọn đồng ý Chính sách bảo vệ dữ liệu cá nhân &amp; Điều khoản giao dịch.</li>
                <li>Thanh toán bằng chuyển khoản ngân hàng qua mã VietQR / cổng SePay chính thức (đúng số tiền và nội dung mã đơn).</li>
                <li>Hệ thống đối soát tự động và kích hoạt gói trực tiếp trên tài khoản trong 05–15 phút (thường trong vòng vài giây).</li>
              </ol>
            </section>
              </>
            )}
          </>
        )}
      </main>

      {/* HỘP THOẠI XÁC NHẬN ĐƠN HÀNG (KÈM CHECKBOX DỮ LIỆU CÁ NHÂN BẮT BUỘC) */}
      {selectedPlan && cfg ? (
        <div
          className="student-plus-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Xác nhận đơn hàng dịch vụ số"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <div className="student-plus-modal pricing-confirm-modal">
            <div className="student-plus-head">
              <div>
                <span className="student-plus-kicker">XÁC NHẬN ĐƠN HÀNG</span>
                <h2>{selectedPlan.label}</h2>
              </div>
              <button type="button" className="text-button student-plus-close" aria-label="Đóng" onClick={closeModal}>
                ✕
              </button>
            </div>

            {authVerifyInfo ? (
              <div className="student-plus-checkout">
                <div className="pricing-review-notice-box" role="status" style={{ marginBottom: 12 }}>
                  <strong>✓ Thanh toán thành công!</strong>
                  <p>{authVerifyInfo.notice}</p>
                </div>
                <div className="row-actions" style={{ marginBottom: 10 }}>
                  <button type="button" className={verifyMode === "otp" ? "primary" : "secondary"} onClick={() => setVerifyMode("otp")}>
                    Nhập mã 6 số qua email
                  </button>
                  <button type="button" className={verifyMode === "password" ? "primary" : "secondary"} onClick={() => setVerifyMode("password")}>
                    Nhập mật khẩu
                  </button>
                </div>
                {verifyMode === "otp" ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (verifyOtp.trim().length === 6) verifyExistingOtp.mutate();
                    }}
                  >
                    <OtpSixDigitsInput
                      value={verifyOtp}
                      onChange={setVerifyOtp}
                      onComplete={() => {
                        if (!verifyExistingOtp.isPending) verifyExistingOtp.mutate();
                      }}
                      disabled={verifyExistingOtp.isPending}
                      ariaLabel={`Mã 6 số gửi tới ${authVerifyInfo.email}`}
                    />
                    {verifyExistingOtp.error ? <p className="error">{formatActionError(verifyExistingOtp.error)}</p> : null}
                    <div className="row-actions" style={{ marginTop: 12 }}>
                      <button type="submit" className="primary" disabled={verifyExistingOtp.isPending || verifyOtp.length < 6}>
                        {verifyExistingOtp.isPending ? "Đang xác thực…" : "Xác thực & vào học ngay"}
                      </button>
                    </div>
                  </form>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (verifyPassword) verifyExistingPassword.mutate();
                    }}
                  >
                    <label className="field">
                      <span>Mật khẩu tài khoản {authVerifyInfo.email}</span>
                      <input
                        type="password"
                        value={verifyPassword}
                        onChange={(e) => setVerifyPassword(e.target.value)}
                        placeholder="Nhập mật khẩu"
                        autoComplete="current-password"
                      />
                    </label>
                    {verifyExistingPassword.error ? <p className="error">{formatActionError(verifyExistingPassword.error)}</p> : null}
                    <div className="row-actions" style={{ marginTop: 12 }}>
                      <button type="submit" className="primary" disabled={verifyExistingPassword.isPending || !verifyPassword}>
                        {verifyExistingPassword.isPending ? "Đang đăng nhập…" : "Đăng nhập & vào học ngay"}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ) : paidDone ? (
              <div className="student-plus-success">
                <span className="formula-done-icon" aria-hidden="true">✓</span>
                <h3>Đã kích hoạt gói thành công!</h3>
                <p className="form-note">Quyền lợi đã được mở khóa trực tiếp trên tài khoản của em.</p>
                <button type="button" className="primary" onClick={() => { closeModal(); onNavigate("/"); }}>
                  Vào học ngay →
                </button>
              </div>
            ) : studentCheckout ? (
              <div className="student-plus-checkout">
                <p>
                  Mã đơn hàng: <code>{studentCheckout.orderCode}</code> · Số tiền:{" "}
                  <b>{vnd.format(studentCheckout.amountVnd)}</b>
                </p>
                {studentCheckout.sepayPgCheckout ? (
                  <button
                    type="button"
                    className="primary student-plus-sepay-btn"
                    onClick={() => submitSepayPgForm(studentCheckout.sepayPgCheckout!)}
                  >
                    💳 Thanh toán ngay qua cổng SePay
                  </button>
                ) : null}
                <div className="student-plus-qr-layout">
                  {studentCheckout.qrPayload ? (
                    <div className="student-plus-qr-box">
                      <QrCodeImage payload={studentCheckout.qrPayload} alt={`Mã VietQR đơn ${studentCheckout.orderCode}`} />
                      <small>Quét bằng ứng dụng ngân hàng bất kỳ</small>
                    </div>
                  ) : null}
                  <div className="student-plus-bank-rows">
                    {studentCheckout.bankName ? (
                      <div className="student-plus-copy-row"><span>Ngân hàng</span><b>{studentCheckout.bankName}</b></div>
                    ) : null}
                    {studentCheckout.accountHolder ? (
                      <div className="student-plus-copy-row"><span>Chủ tài khoản</span><b>{studentCheckout.accountHolder}</b></div>
                    ) : null}
                    {studentCheckout.accountNumber ? (
                      <div className="student-plus-copy-row">
                        <span>Số tài khoản</span>
                        <div className="student-plus-copy-val">
                          <code>{studentCheckout.accountNumber}</code>
                          <button type="button" className="secondary" onClick={() => void copyField(studentCheckout.accountNumber, "acc")}>
                            {copiedKey === "acc" ? "Đã chép" : "Sao chép"}
                          </button>
                        </div>
                      </div>
                    ) : null}
                    <div className="student-plus-copy-row">
                      <span>Số tiền</span>
                      <div className="student-plus-copy-val">
                        <b>{vnd.format(studentCheckout.amountVnd)}</b>
                        <button type="button" className="secondary" onClick={() => void copyField(String(studentCheckout.amountVnd), "amt")}>
                          {copiedKey === "amt" ? "Đã chép" : "Sao chép"}
                        </button>
                      </div>
                    </div>
                    <div className="student-plus-copy-row">
                      <span>Nội dung CK (chính xác)</span>
                      <div className="student-plus-copy-val">
                        <code>{studentCheckout.orderCode}</code>
                        <button type="button" className="secondary" onClick={() => void copyField(studentCheckout.orderCode, "code")}>
                          {copiedKey === "code" ? "Đã chép" : "Sao chép"}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="student-plus-poll-note" role="status">
                  Hệ thống tự động kiểm tra giao dịch mỗi 3 giây — chuyển khoản xong sẽ tự kích hoạt &amp; mở phòng học ngay tại đây.
                </div>
                <div className="row-actions" style={{ marginTop: 10 }}>
                  <button
                    type="button"
                    className="secondary"
                    disabled={checkingSepay}
                    onClick={async () => {
                      setCheckingSepay(true);
                      try {
                        if (studentCheckout.checkoutClaimToken) {
                          const res = await api.claimPaidCheckoutSession({
                            orderType: "student_plus",
                            orderCode: studentCheckout.orderCode,
                            checkoutClaimToken: studentCheckout.checkoutClaimToken,
                          });
                          if (res.paid && res.sessionToken) {
                            setPaidDone(true);
                            onStudentSession?.(res.sessionToken);
                            onNavigate("/");
                            return;
                          }
                          if (res.paid && res.requiresAuthVerification) {
                            setAuthVerifyInfo({ email: res.email ?? guestEmail.trim(), notice: res.notice || "Thanh toán thành công! Vui lòng xác thực tài khoản." });
                            return;
                          }
                        } else if (hasStudentCreds) {
                          const res = await api.getStudentPlusOrderStatus({
                            sessionToken: studentSession || undefined,
                            accessCode: studentCode || undefined,
                            orderCode: studentCheckout.orderCode,
                            checkSepayNow: true,
                          });
                          if (res.found && res.status === "paid") {
                            setPaidDone(true);
                            toast.success("Đã nhận thanh toán!", "Gói của em đã được kích hoạt.");
                            return;
                          }
                        }
                        toast.info("Chưa thấy giao dịch vào", "Nếu em vừa chuyển khoản, đợi thêm 5–10 giây rồi bấm kiểm tra lại nhé.");
                      } catch (err) {
                        toast.fromError(err, "Chưa kiểm tra được giao dịch");
                      } finally {
                        setCheckingSepay(false);
                      }
                    }}
                  >
                    {checkingSepay ? "Đang đối soát SePay…" : "🔄 Kiểm tra lại — tiền đã vào chưa?"}
                  </button>
                </div>
              </div>
            ) : teacherCheckout ? (
              <div className="student-plus-checkout">
                <p>
                  Mã đơn hàng: <code>{teacherCheckout.orderCode}</code> · Số tiền:{" "}
                  <b>{vnd.format(teacherCheckout.amountVnd)}</b>
                </p>
                {teacherCheckout.sepayPgCheckout ? (
                  <button
                    type="button"
                    className="primary student-plus-sepay-btn"
                    onClick={() => submitSepayPgForm(teacherCheckout.sepayPgCheckout!)}
                  >
                    💳 Thanh toán ngay qua cổng SePay
                  </button>
                ) : null}
                {teacherCheckout.qrPayload ? (
                  <div className="student-plus-qr-box">
                    <QrCodeImage payload={teacherCheckout.qrPayload} alt={`Mã VietQR đơn ${teacherCheckout.orderCode}`} />
                    <small>Quét bằng ứng dụng ngân hàng · Nội dung: {teacherCheckout.orderCode}</small>
                  </div>
                ) : null}
              </div>
            ) : (
              <>
                <dl className="pricing-confirm-summary">
                  <div>
                    <dt>Gói dịch vụ</dt>
                    <dd><b>{selectedPlan.label}</b></dd>
                  </div>
                  <div>
                    <dt>Thời hạn / Quyền lợi</dt>
                    <dd>{selectedPlan.durationLabel}</dd>
                  </div>
                  <div>
                    <dt>Tổng thanh toán</dt>
                    <dd>
                      {appliedPromo && selectedPlan.kind === "student_plus" ? (
                        <>
                          <s style={{ opacity: 0.6, marginRight: 8 }}>{vnd.format(appliedPromo.originalAmountVnd)}</s>
                          <strong className="pricing-confirm-amount">{vnd.format(appliedPromo.finalAmountVnd)}</strong>{" "}
                          <small>(đã giảm {vnd.format(appliedPromo.discountAmountVnd)} với mã <code>{appliedPromo.code}</code>)</small>
                        </>
                      ) : (
                        <>
                          <strong className="pricing-confirm-amount">{vnd.format(selectedPlan.amountVnd)}</strong> (đã gồm mọi chi phí)
                        </>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Đơn vị cung cấp</dt>
                    <dd>{(cfg.legalName || "HỘ KINH DOANH HỌC GÌ HỌC ĐI").toLocaleUpperCase("vi")}</dd>
                  </div>
                  <div>
                    <dt>Phương thức</dt>
                    <dd>Chuyển khoản ngân hàng qua cổng thanh toán SePay / VietQR</dd>
                  </div>
                </dl>
                <p className="form-note">{typeof selectedPlan.summary === "string" && (selectedPlan.summary.includes("$") || selectedPlan.summary.includes("\\")) ? <MathText>{selectedPlan.summary}</MathText> : selectedPlan.summary}</p>

                {selectedPlan.kind === "student_plus" ? (
                  <div className="field" style={{ margin: "10px 0" }}>
                    <span>Mã ưu đãi / Mã giới thiệu của thầy cô (nếu có)</span>
                    <div style={{ display: "flex", gap: 8 }}>
                      <input
                        value={promoCodeInput}
                        onChange={(e) => {
                          setPromoCodeInput(e.target.value.toUpperCase());
                          if (appliedPromo) setAppliedPromo(null);
                          if (promoError) setPromoError("");
                        }}
                        placeholder="VD: THAYDONG20"
                        style={{ flex: 1 }}
                      />
                      <button
                        type="button"
                        className="secondary"
                        disabled={applyPromo.isPending || promoCodeInput.trim().length < 3}
                        onClick={() => applyPromo.mutate({ code: promoCodeInput.trim(), packageId: selectedPlan.id })}
                      >
                        {applyPromo.isPending ? "Đang kiểm tra…" : "Áp dụng"}
                      </button>
                    </div>
                    {appliedPromo ? (
                      <small style={{ color: "#15803d", fontWeight: 700 }}>
                        ✓ {appliedPromo.label} — giảm {vnd.format(appliedPromo.discountAmountVnd)}
                      </small>
                    ) : null}
                    {promoError ? <small className="error">{promoError}</small> : null}
                  </div>
                ) : null}

                {selectedPlan.kind === "student_plus" && !hasStudentCreds ? (
                  <div className="pricing-guest-fields" style={{ display: "grid", gap: 10, margin: "10px 0 12px" }}>
                    <label className="field">
                      <span>Họ và tên <span className="required-mark">*</span></span>
                      <input
                        value={guestName}
                        onChange={(e) => setGuestName(e.target.value)}
                        placeholder="Ví dụ: Nguyễn Văn A"
                        autoComplete="name"
                      />
                    </label>
                    <label className="field">
                      <span>Email của em (hoặc phụ huynh) <span className="required-mark">*</span></span>
                      <input
                        type="email"
                        value={guestEmail}
                        onChange={(e) => setGuestEmail(e.target.value)}
                        placeholder="Ví dụ: email@gmail.com"
                        autoComplete="email"
                      />
                    </label>
                    <div className="field">
                      <span>Khối lớp đang học</span>
                      <div className="status-chips" role="radiogroup" aria-label="Chọn khối lớp">
                        {(["10", "11", "12"] as const).map((g) => (
                          <button
                            key={g}
                            type="button"
                            className={guestGrade === g ? "active" : ""}
                            onClick={() => setGuestGrade(g)}
                          >
                            Lớp {g}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : null}

                <PersonalDataConsentCheckbox
                  id="pricing-order-consent"
                  checked={consentChecked}
                  onChange={(next) => {
                    setConsentChecked(next);
                    if (!next) setReviewNoticed(false);
                  }}
                />

                {reviewNoticed ? (
                  <div className="pricing-review-notice-box" role="alert">
                    <strong>Thông báo trạng thái thẩm định Bộ Công Thương</strong>
                    <p>{cfg.reviewBlockMessage || REVIEW_BLOCK_FALLBACK_MESSAGE}</p>
                  </div>
                ) : null}

                {checkoutError ? <p className="error">{checkoutError}</p> : null}

                <div className="row-actions" style={{ marginTop: 12 }}>
                  <button
                    type="button"
                    className="primary"
                    disabled={
                      !consentChecked ||
                      createStudentOrder.isPending ||
                      createTeacherOrder.isPending
                    }
                    onClick={handleConfirmOrder}
                  >
                    {createStudentOrder.isPending || createTeacherOrder.isPending
                      ? "Đang khởi tạo mã VietQR…"
                      : selectedPlan.kind === "student_plus" && !hasStudentCreds
                        ? "Hiện mã VietQR thanh toán ngay"
                        : "Hiện mã QR thanh toán"}
                  </button>
                  <button type="button" className="secondary" onClick={closeModal}>
                    Đóng
                  </button>
                </div>

                {selectedPlan.kind === "student_plus" && !hasStudentCreds ? (
                  <div style={{ marginTop: 10, textAlign: "center" }}>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => {
                        try {
                          window.sessionStorage.setItem(
                            PENDING_CHECKOUT_STORAGE_KEY,
                            JSON.stringify({
                              returnTo: window.location.pathname + window.location.search,
                              kind: "student_plus",
                              targetId: selectedPlan.id,
                            }),
                          );
                        } catch {
                          // ignore
                        }
                        onNavigate("/?auth=login");
                      }}
                    >
                      Đã có tài khoản? Đăng nhập trước để cộng trực tiếp
                    </button>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </div>
      ) : null}

      <LegalFooter onNavigate={onNavigate} />
    </div>
  );
}
