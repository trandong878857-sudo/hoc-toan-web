import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { api, getTeacherToken, type CreateStudentPlusOrderResponse } from "./api";
import {
  HIDDEN_BLOCK_FALLBACK_MESSAGE,
  LegalFooter,
  PersonalDataConsentCheckbox,
  REVIEW_BLOCK_FALLBACK_MESSAGE,
  usePublicComplianceConfig,
} from "./LegalFooter";
import { QrCodeImage } from "./QrCode";
import { formatActionError, toast } from "./Toast";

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
  onNavigate,
}: {
  studentSession?: string;
  studentCode?: string;
  onNavigate: (path: string) => void;
}) {
  const compliance = usePublicComplianceConfig();
  const cfg = compliance.data;

  const [selectedPlan, setSelectedPlan] = useState<SelectedPlan | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);
  const [reviewNoticed, setReviewNoticed] = useState(false);
  const [studentCheckout, setStudentCheckout] = useState<CreateStudentPlusOrderResponse | null>(null);
  const [teacherCheckout, setTeacherCheckout] = useState<TeacherOrderCheckout | null>(null);
  const [checkoutError, setCheckoutError] = useState("");

  const hasStudentCreds = Boolean(studentSession || studentCode);
  const hasTeacherCreds = Boolean(getTeacherToken());

  const createStudentOrder = useMutation({
    mutationFn: (packageId: string) =>
      api.createStudentPlusOrder({
        sessionToken: studentSession || undefined,
        accessCode: studentCode || undefined,
        packageId,
      }),
    onSuccess: (res) => {
      setCheckoutError("");
      setStudentCheckout(res);
    },
    onError: (err) => {
      const msg = formatActionError(err);
      setCheckoutError(msg);
      toast.error("Chưa khởi tạo được thanh toán", msg);
    },
  });

  const createTeacherOrder = useMutation({
    mutationFn: async (packageId: string) => {
      const token = getTeacherToken();
      const r = await fetch("/api/docx-shuffle/orders/create", {
        method: "POST",
        headers: {
          "content-type": "application/json",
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
  };

  const openOrderModal = (plan: SelectedPlan) => {
    setSelectedPlan(plan);
    setConsentChecked(false);
    setReviewNoticed(false);
    setStudentCheckout(null);
    setTeacherCheckout(null);
    setCheckoutError("");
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
        window.location.assign("/?auth=login");
        return;
      }
      createStudentOrder.mutate(selectedPlan.id);
    } else {
      if (!hasTeacherCreds) {
        window.location.assign("/?teacher-login=1");
        return;
      }
      createTeacherOrder.mutate(selectedPlan.id);
    }
  };

  const plusPackages = useMemo(
    () => (cfg?.pricing.studentPlus.packages ?? []).filter((p) => p.enabled && p.amountVnd > 0),
    [cfg],
  );
  const teacherPackages = useMemo(
    () => (cfg?.pricing.teacherPlan.packages ?? []).filter((p) => p.amountVnd > 0),
    [cfg],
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
        {compliance.isPending ? (
          <div className="loading">Đang tải bảng giá dịch vụ…</div>
        ) : compliance.error || !cfg ? (
          <section className="legal-card">
            <h1>Không tải được bảng giá</h1>
            <p className="error">{formatActionError(compliance.error)}</p>
            <button type="button" className="primary" onClick={() => onNavigate("/")}>
              ← Quay về trang chính
            </button>
          </section>
        ) : cfg.commerceMode === "hidden" ? (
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

              {cfg.commerceMode === "review" ? (
                <div className="pricing-review-banner" role="status">
                  <strong>🟡 Trạng thái chờ xác nhận Thông báo TMĐT (Bộ Công Thương):</strong>{" "}
                  {cfg.reviewBlockMessage || REVIEW_BLOCK_FALLBACK_MESSAGE}
                </div>
              ) : null}
            </section>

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
                      onClick={() => window.location.assign("/?auth=register")}
                    >
                      Đăng ký tài khoản miễn phí →
                    </button>
                  </div>
                </article>
              </div>
            </section>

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
                          {pkg.badge ? <span className="pricing-badge">{pkg.badge}</span> : null}
                          <h3>{pkg.label}</h3>
                          <div className="pricing-amount">
                            {vnd.format(pkg.amountVnd)}
                            <span> / {pkg.days} ngày (~{perDay.toLocaleString("vi-VN")}đ/ngày)</span>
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
                            {vnd.format(pkg.amountVnd)}
                            <span> / {pkg.credits} lượt tải (~{perCredit.toLocaleString("vi-VN")}đ/lượt)</span>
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

            {studentCheckout ? (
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
                {studentCheckout.qrPayload ? (
                  <div className="student-plus-qr-box">
                    <QrCodeImage payload={studentCheckout.qrPayload} alt={`Mã VietQR đơn ${studentCheckout.orderCode}`} />
                    <small>Quét bằng ứng dụng ngân hàng · Nội dung: {studentCheckout.orderCode}</small>
                  </div>
                ) : null}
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
                    <dd><strong className="pricing-confirm-amount">{vnd.format(selectedPlan.amountVnd)}</strong> (đã gồm mọi chi phí)</dd>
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
                <p className="form-note">{selectedPlan.summary}</p>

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
                      ? "Đang khởi tạo đơn…"
                      : "Tiếp tục thanh toán"}
                  </button>
                  <button type="button" className="secondary" onClick={closeModal}>
                    Đóng
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}

      <LegalFooter onNavigate={onNavigate} />
    </div>
  );
}
