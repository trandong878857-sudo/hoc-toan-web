import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import {
  PersonalDataConsentCheckbox,
  REVIEW_BLOCK_FALLBACK_MESSAGE,
  usePublicComplianceConfig,
} from "./LegalFooter";
import { QrCodeImage } from "./QrCode";
import { toast } from "./Toast";

const fmtVnd = (n: number) => `${Math.max(0, Math.round(n)).toLocaleString("vi-VN")} đ`;
const BUYER_EMAIL_CACHE_KEY = "ht-showroom-buyer-email";

function readCachedEmail(): string {
  try {
    return window.localStorage.getItem(BUYER_EMAIL_CACHE_KEY) ?? "";
  } catch {
    return "";
  }
}

function writeCachedEmail(email: string): void {
  try {
    if (email) window.localStorage.setItem(BUYER_EMAIL_CACHE_KEY, email.trim().toLowerCase());
  } catch {}
}

const BIN_TO_VIETQR_SLUG: Record<string, string> = {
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
};

function resolveClientBankSlug(bankBin?: string, bankName?: string): string {
  const cleanBin = String(bankBin ?? "").replace(/\D+/g, "");
  if (cleanBin && BIN_TO_VIETQR_SLUG[cleanBin]) return BIN_TO_VIETQR_SLUG[cleanBin]!;
  const lower = String(bankName ?? "").toLowerCase();
  if (lower.includes("mb")) return "MBBank";
  if (lower.includes("vietcombank") || lower.includes("vcb")) return "Vietcombank";
  if (lower.includes("vietin")) return "VietinBank";
  if (lower.includes("bidv")) return "BIDV";
  if (lower.includes("techcom")) return "Techcombank";
  if (lower.includes("acb")) return "ACB";
  return cleanBin || (bankName ?? "MBBank").replace(/\s+/g, "");
}

export interface V34CheckoutTarget {
  targetKind: "course" | "bundle";
  targetId: number;
  title: string;
  tier: "basic" | "advanced";
  orderPurpose: "new_purchase" | "tier_upgrade" | "bundle_purchase";
  duoAvailable: boolean;
  basePriceVnd: number;
  duoPriceVnd: number;
  gradeHint: string;
  tripwireTarget?: "tn" | "vact" | "hsca" | "sat" | "sgk";
}

function RedVVietQrOverlay({ value, size = 232, alt }: { value: string; size?: number; alt: string }) {
  return (
    <div style={{ position: "relative", width: size, height: size, display: "inline-block" }}>
      <QrCodeImage payload={value} size={size} alt={alt} />
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          width: 40,
          height: 40,
          borderRadius: 10,
          background: "#ffffff",
          boxShadow: "0 2px 8px rgba(15,23,42,0.18)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg width="26" height="24" viewBox="0 0 32 28" fill="none">
          <path
            d="M4.5 4.5L13.2 23.5C14.3 25.8 17.7 25.8 18.8 23.5L27.5 4.5"
            stroke="#E11D48"
            strokeWidth="6.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </div>
  );
}

export function ShowroomQuickCheckoutModalV34({
  target,
  accessCode,
  sessionToken,
  onClose,
  onEmailEntered,
  onUnlocked,
}: {
  target: V34CheckoutTarget;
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
  const [email, setEmail] = useState(() => readCachedEmail());
  const [grade, setGrade] = useState(target.gradeHint || "12");
  const [partnerName, setPartnerName] = useState("");
  const [partnerEmail, setPartnerEmail] = useState("");
  const [promoDraft, setPromoDraft] = useState("");
  const [appliedPromo, setAppliedPromo] = useState("");
  const [consent, setConsent] = useState(false);
  const [reviewNoticed, setReviewNoticed] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<"vietqr" | "card">("vietqr");
  const [qrSourceStep, setQrSourceStep] = useState<0 | 1 | 2>(0);
  const [editingEmail, setEditingEmail] = useState(false);
  const [newEmailDraft, setNewEmailDraft] = useState("");
  const [showInvoiceForm, setShowInvoiceForm] = useState(false);
  const [invName, setInvName] = useState("");
  const [invTaxCode, setInvTaxCode] = useState("");
  const [invAddress, setInvAddress] = useState("");
  const [invEmail, setInvEmail] = useState("");
  const [invSavedMsg, setInvSavedMsg] = useState<string | null>(null);
  const [checkingManual, setCheckingManual] = useState(false);
  const pgFormRef = useRef<HTMLFormElement | null>(null);
  const [sepayPgForm, setSepayPgForm] = useState<{
    enabled: boolean;
    actionUrl: string;
    fields: Record<string, string>;
  } | null>(null);

  const [createdOrder, setCreatedOrder] = useState<{
    orderId: number;
    orderCode: string;
    amountVnd: number;
    claimToken: string;
    qrPayload: string | null;
    learnerEmail?: string;
    vietQrImgUrl?: string | null;
    sepayQrImgUrl?: string | null;
    bank: {
      bankBin?: string;
      bankName: string;
      accountNumber: string;
      accountHolder: string;
      configured: boolean;
    };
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

  const deriveCleanName = (rawName: string, rawEm: string) => {
    const t = rawName.trim();
    if (t.length >= 2) return t;
    const p = rawEm.trim().split("@")[0]?.replace(/[._-]+/g, " ").trim() ?? "";
    return p.length >= 2 ? p.slice(0, 60) : "Học viên";
  };

  const createMut = useMutation({
    mutationFn: () =>
      (
        api as unknown as {
          placeShowroomOrder: (args: Record<string, unknown>) => Promise<NonNullable<typeof createdOrder>>;
        }
      ).placeShowroomOrder({
        targetKind: target.targetKind,
        targetId: target.targetId,
        tier: target.tier,
        orderPurpose: target.orderPurpose,
        isDuo,
        learnerName: deriveCleanName(name, email),
        learnerEmail: email.trim() || undefined,
        buyerGrade: grade,
        partnerName: isDuo ? deriveCleanName(partnerName, partnerEmail) : undefined,
        partnerEmail: isDuo ? partnerEmail.trim() : undefined,
        promoCode: appliedPromo || undefined,
        tripwireTarget: target.tripwireTarget,
        accessCode,
        sessionToken,
      }),
    onSuccess: async (res) => {
      const usedEm = email.trim().toLowerCase();
      if (usedEm) onEmailEntered?.(usedEm);
      setQrSourceStep(0);
      setCreatedOrder({ ...res, learnerEmail: usedEm || res.learnerEmail });
      setNewEmailDraft(usedEm || res.learnerEmail || "");
      setInvEmail(usedEm || res.learnerEmail || "");
      try {
        const pgRes = await fetch("/api/showroom/check-transfer", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            orderCode: res.orderCode,
            claimToken: res.claimToken,
            onlyLoadPgConfig: true,
          }),
        });
        if (pgRes.ok) {
          const pgJson = (await pgRes.json()) as { sepayPgForm?: typeof sepayPgForm };
          if (pgJson.sepayPgForm) setSepayPgForm(pgJson.sepayPgForm);
        }
      } catch {}
    },
    onError: (err) => toast.fromError(err, "Chưa tạo được đơn thanh toán"),
  });

  const handleOrderPaidSuccess = async (res: {
    courseId: number;
    claim?: { claimed?: boolean; sessionToken?: string | null; learnerEmail?: string } | null;
  }) => {
    await queryClient.invalidateQueries({ queryKey: ["showroom-catalog"] });
    await queryClient.invalidateQueries({ queryKey: ["my-enrollments"] });
    await queryClient.invalidateQueries({ queryKey: ["course-commercial-detail"] });
    if (res.claim?.claimed && res.claim.sessionToken) {
      toast.success("Thanh toán thành công!", "Đang mở thẳng vào phòng học & luyện đề của em.");
      onUnlocked(res.claim.sessionToken, res.courseId);
    } else {
      toast.success(
        "Đã kích hoạt gói học thành công!",
        loggedIn
          ? "Gói học đã mở trong tài khoản của em."
          : `Đã mở khóa cho ${res.claim?.learnerEmail ?? createdOrder?.learnerEmail ?? email}.`,
      );
      onUnlocked(null, res.courseId);
    }
  };

  useEffect(() => {
    if (!createdOrder) return;
    let alive = true;
    let ticks = 0;
    const timer = setInterval(async () => {
      ticks += 1;
      try {
        if (ticks % 5 === 0) {
          const rCheck = await fetch("/api/showroom/check-transfer", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              orderCode: createdOrder.orderCode,
              claimToken: createdOrder.claimToken,
              deviceHint: navigator.userAgent.slice(0, 100),
            }),
          });
          if (rCheck.ok) {
            const jCheck = (await rCheck.json()) as {
              status?: string;
              courseId?: number;
              claim?: { claimed?: boolean; sessionToken?: string | null; learnerEmail?: string } | null;
            };
            if (alive && jCheck.status === "paid" && jCheck.courseId) {
              clearInterval(timer);
              await handleOrderPaidSuccess({ courseId: jCheck.courseId, claim: jCheck.claim });
              return;
            }
          }
        }

        const res = await api.pollShowroomOrderStatus({
          orderCode: createdOrder.orderCode,
          claimToken: createdOrder.claimToken,
          deviceHint: navigator.userAgent.slice(0, 100),
        });
        if (!alive || res.status !== "paid") return;
        clearInterval(timer);
        await handleOrderPaidSuccess(res);
      } catch {}
    }, 3000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [createdOrder]);

  const quote = quoteQuery.data as
    | {
        title: string;
        commerceMode: string;
        basePriceVnd: number;
        tripwireDiscountVnd?: number;
        tripwireCreditDiscountVnd?: number;
        priorEnrollmentDeductionVnd?: number;
        priorPaidDeductionVnd?: number;
        promoDiscountVnd: number;
        promoError?: string | null;
        promoMessage?: string | null;
        finalAmountVnd: number;
      }
    | undefined;

  const isReviewMode = (compliance.data?.commerceMode ?? "review") !== "live";
  const emailValid = loggedIn || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const duoEmailValid = !isDuo || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(partnerEmail.trim());

  const copyText = (txt: string, label: string) => {
    navigator.clipboard
      .writeText(txt)
      .then(() => toast.success(`Đã sao chép ${label}: ${txt}`))
      .catch(() => {});
  };

  const bankSlug = createdOrder
    ? resolveClientBankSlug(createdOrder.bank.bankBin, createdOrder.bank.bankName)
    : "MBBank";
  const accClean = createdOrder ? createdOrder.bank.accountNumber.replace(/\D+/g, "") : "";
  const primaryVietQrUrl =
    createdOrder?.vietQrImgUrl ||
    (accClean
      ? `https://vietqr.app/img?acc=${encodeURIComponent(accClean)}&bank=${encodeURIComponent(bankSlug)}&amount=${createdOrder!.amountVnd}&des=${encodeURIComponent(createdOrder!.orderCode)}`
      : null);
  const backupSepayQrUrl =
    createdOrder?.sepayQrImgUrl ||
    (accClean
      ? `https://qr.sepay.vn/img?acc=${encodeURIComponent(accClean)}&bank=${encodeURIComponent(bankSlug)}&amount=${createdOrder!.amountVnd}&des=${encodeURIComponent(createdOrder!.orderCode)}&template=compact`
      : null);

  const activeQrImgUrl = qrSourceStep === 0 ? primaryVietQrUrl : qrSourceStep === 1 ? backupSepayQrUrl : null;

  const downloadQrPng = async () => {
    if (!createdOrder) return;
    const urlToFetch = activeQrImgUrl || primaryVietQrUrl;
    if (urlToFetch) {
      try {
        const res = await fetch(urlToFetch);
        const blob = await res.blob();
        const objUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = objUrl;
        a.download = `VietQR-${createdOrder.orderCode}.png`;
        a.click();
        URL.revokeObjectURL(objUrl);
        toast.success("Đã tải ảnh mã VietQR về máy!");
        return;
      } catch {
        window.open(urlToFetch, "_blank", "noopener,noreferrer");
      }
    }
  };

  const basePrice = quote?.basePriceVnd ?? target.basePriceVnd;
  const totalDiscount =
    (quote?.priorEnrollmentDeductionVnd ?? quote?.priorPaidDeductionVnd ?? 0) +
    (quote?.tripwireDiscountVnd ?? quote?.tripwireCreditDiscountVnd ?? 0) +
    (quote?.promoDiscountVnd ?? 0);
  const finalAmount = createdOrder?.amountVnd ?? quote?.finalAmountVnd ?? target.basePriceVnd;

  return (
    <div className="showroom-overlay" role="dialog" aria-modal="true" onClick={onClose}>
      <div
        className="showroom-modal"
        style={{
          width: createdOrder ? "min(820px, 100%)" : "min(560px, 100%)",
          background: "#ffffff",
          color: "#0f172a",
          padding: createdOrder ? "24px 26px" : "22px 24px",
          maxHeight: "calc(100dvh - 32px)",
          overflowY: "auto",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {!createdOrder ? (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
              <div>
                <small style={{ fontWeight: 800, color: "#2563eb", letterSpacing: "0.04em" }}>
                  THANH TOÁN VIETQR TỰ ĐỘNG · MỞ KHÓA SAU 3 GIÂY
                </small>
                <h2 style={{ margin: "3px 0 0", fontSize: 18.5, fontWeight: 900, lineHeight: 1.32, color: "#0f172a" }}>
                  {target.title}
                </h2>
              </div>
              <button type="button" className="secondary" onClick={onClose}>
                Đóng
              </button>
            </div>

            {target.duoAvailable && target.duoPriceVnd > 0 ? (
              <div className="sr-switch-track">
                <button
                  type="button"
                  className={`sr-switch-btn${!isDuo ? " is-active-basic" : ""}`}
                  onClick={() => setIsDuo(false)}
                >
                  Mua 1 mình · {fmtVnd(target.basePriceVnd)}
                </button>
                <button
                  type="button"
                  className={`sr-switch-btn${isDuo ? " is-active-adv" : ""}`}
                  style={isDuo ? { background: "#059669" } : undefined}
                  onClick={() => setIsDuo(true)}
                >
                  Đôi bạn cùng bàn · {fmtVnd(Math.round(target.duoPriceVnd / 2))}/bạn
                </button>
              </div>
            ) : null}

            {!loggedIn ? (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 13 }}>
                  <b style={{ color: "#0f172a" }}>
                    Email nhận gói học &amp; mở khóa tự động <span style={{ color: "#dc2626" }}>*</span>
                  </b>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      writeCachedEmail(e.target.value);
                    }}
                    placeholder="Nhập email thật của em (VD: em@gmail.com)"
                    style={{
                      borderColor: email && !emailValid ? "#dc2626" : "#cbd5e1",
                      background: "#f8fafc",
                      color: "#0f172a",
                    }}
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 13 }}>
                  <b style={{ color: "#334155" }}>Họ và tên (không bắt buộc)</b>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Để trống hệ thống tự lấy theo email"
                    style={{ background: "#f8fafc", color: "#0f172a", borderColor: "#cbd5e1" }}
                  />
                </label>
              </div>
            ) : null}

            {isDuo ? (
              <div
                style={{
                  background: "#ecfdf5",
                  border: "1px solid #a7f3d0",
                  padding: 12,
                  borderRadius: 14,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <strong style={{ fontSize: 12.5, color: "#047857" }}>
                  Tài khoản độc lập thứ 2 cho bạn cùng học:
                </strong>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 8 }}>
                  <input
                    type="email"
                    value={partnerEmail}
                    onChange={(e) => setPartnerEmail(e.target.value)}
                    placeholder="Email bạn cùng học *"
                    style={{ background: "#ffffff", color: "#0f172a" }}
                  />
                  <input
                    value={partnerName}
                    onChange={(e) => setPartnerName(e.target.value)}
                    placeholder="Tên bạn cùng học (không bắt buộc)"
                    style={{ background: "#ffffff", color: "#0f172a" }}
                  />
                </div>
              </div>
            ) : null}

            <div style={{ display: "flex", gap: 8 }}>
              <input
                value={promoDraft}
                onChange={(e) => setPromoDraft(e.target.value.toUpperCase())}
                placeholder="Mã ưu đãi (nếu có)"
                style={{ flex: 1, background: "#f8fafc", color: "#0f172a" }}
              />
              <button
                type="button"
                className="secondary"
                onClick={() => setAppliedPromo(promoDraft.trim().toUpperCase())}
              >
                Áp dụng
              </button>
            </div>
            {quote?.promoMessage || quote?.promoError ? (
              <small style={{ color: quote.promoDiscountVnd > 0 ? "#15803d" : "#b45309", fontWeight: 700 }}>
                {quote.promoMessage || quote.promoError}
              </small>
            ) : null}

            <div
              style={{
                background: "#f8fafc",
                border: "1px solid #e2e8f0",
                padding: "12px 15px",
                borderRadius: 14,
                fontSize: 13.5,
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#475569" }}>Tạm tính:</span>
                <b>{fmtVnd(basePrice)}</b>
              </div>
              {totalDiscount > 0 ? (
                <div style={{ display: "flex", justifyContent: "space-between", color: "#059669", fontWeight: 700 }}>
                  <span>Ưu đãi / Khấu trừ ví:</span>
                  <span>-{fmtVnd(totalDiscount)}</span>
                </div>
              ) : null}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: 16.5,
                  fontWeight: 900,
                  paddingTop: 8,
                  borderTop: "1px solid #e2e8f0",
                }}
              >
                <span>Tổng thanh toán:</span>
                <span style={{ color: "#2563eb" }}>{fmtVnd(finalAmount)}</span>
              </div>
            </div>

            <PersonalDataConsentCheckbox checked={consent} onChange={setConsent} />

            {!emailValid || !duoEmailValid || !consent ? (
              <div
                style={{
                  fontSize: 12.5,
                  color: "#b45309",
                  background: "#fffbeb",
                  border: "1px solid #fde68a",
                  padding: "8px 12px",
                  borderRadius: 10,
                }}
              >
                {!emailValid
                  ? "👉 Hãy nhập địa chỉ Email hợp lệ để hệ thống gửi biên lai & mở khóa tự động."
                  : !duoEmailValid
                    ? "👉 Hãy nhập thêm Email hợp lệ của bạn cùng học."
                    : "👉 Hãy tích chọn ô đồng ý Chính sách bảo vệ dữ liệu cá nhân ngay phía trên để hiện mã QR."}
              </div>
            ) : null}

            {reviewNoticed ? (
              <div className="compliance-review-alert" role="status">
                {compliance.data?.reviewBlockMessage || REVIEW_BLOCK_FALLBACK_MESSAGE}
              </div>
            ) : null}

            <button
              type="button"
              className="sr-btn-primary"
              style={{
                width: "100%",
                padding: "13px 18px",
                fontSize: 14.5,
                opacity: !consent || !emailValid || !duoEmailValid ? 0.58 : 1,
              }}
              disabled={!consent || createMut.isPending || !emailValid || !duoEmailValid}
              onClick={() => {
                if (isReviewMode) {
                  setReviewNoticed(true);
                  return;
                }
                if (!grade) setGrade("12");
                createMut.mutate();
              }}
            >
              {createMut.isPending ? "Đang khởi tạo đơn hàng…" : `Đặt hàng & Hiện mã VietQR (${fmtVnd(finalAmount)})`}
            </button>
          </>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div
              style={{
                border: "1px solid #e2e8f0",
                borderRadius: 16,
                padding: "20px 22px",
                background: "#ffffff",
                boxShadow: "0 4px 18px rgba(15,23,42,0.04)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ width: 60 }} />
                <h2
                  style={{
                    margin: 0,
                    textAlign: "center",
                    color: "#2563eb",
                    fontSize: 23,
                    fontWeight: 800,
                  }}
                >
                  Đặt hàng thành công
                </h2>
                <button type="button" className="secondary" onClick={onClose} style={{ fontSize: 12.5 }}>
                  Đóng
                </button>
              </div>
              <p style={{ margin: "6px 0 16px", color: "#64748b", fontSize: 13.5, textAlign: "center" }}>
                Cảm ơn quý phụ huynh &amp; các em đã tin tưởng Hộ kinh doanh Học Gì Học Đi.
              </p>

              <div style={{ fontWeight: 800, fontSize: 15.5, color: "#1e293b", marginBottom: 10 }}>
                Chi tiết đơn hàng
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 14,
                  paddingBottom: 12,
                  borderBottom: "1px solid #e2e8f0",
                  fontSize: 14,
                }}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <strong style={{ color: "#0f172a", lineHeight: 1.4 }}>{target.title}</strong>
                  <div style={{ fontSize: 12.5, color: "#475569", display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                    <span>
                      Mã đơn: <b style={{ color: "#0f172a" }}>#{createdOrder.orderCode}</b>
                    </span>
                    <span>·</span>
                    {!editingEmail ? (
                      <span>
                        Tài khoản nhận gói:{" "}
                        <b style={{ color: "#2563eb" }}>{createdOrder.learnerEmail || email || "Tài khoản đang đăng nhập"}</b>{" "}
                        {!loggedIn ? (
                          <button
                            type="button"
                            onClick={() => setEditingEmail(true)}
                            style={{
                              border: 0,
                              background: "transparent",
                              color: "#2563eb",
                              textDecoration: "underline",
                              cursor: "pointer",
                              fontSize: 12,
                              padding: 0,
                            }}
                          >
                            Sửa email
                          </button>
                        ) : null}
                      </span>
                    ) : (
                      <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                        <input
                          type="email"
                          value={newEmailDraft}
                          onChange={(e) => setNewEmailDraft(e.target.value)}
                          style={{ padding: "4px 8px", fontSize: 12.5, width: 210 }}
                        />
                        <button
                          type="button"
                          className="primary"
                          style={{ padding: "4px 10px", fontSize: 12 }}
                          onClick={async () => {
                            const clean = newEmailDraft.trim().toLowerCase();
                            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
                              toast.error("Email mới chưa đúng định dạng.");
                              return;
                            }
                            const r = await fetch("/api/showroom/update-order-email", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                orderCode: createdOrder.orderCode,
                                claimToken: createdOrder.claimToken,
                                newEmail: clean,
                              }),
                            });
                            if (r.ok) {
                              writeCachedEmail(clean);
                              setEmail(clean);
                              setCreatedOrder({ ...createdOrder, learnerEmail: clean });
                              setEditingEmail(false);
                              toast.success("Đã cập nhật email nhận khóa học!");
                            }
                          }}
                        >
                          Lưu
                        </button>
                      </span>
                    )}
                  </div>
                </div>
                <strong style={{ whiteSpace: "nowrap", color: "#334155" }}>{fmtVnd(basePrice)}</strong>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
                <div style={{ width: "min(320px, 100%)", display: "flex", flexDirection: "column", gap: 8, fontSize: 14 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", color: "#475569" }}>
                    <span>Tạm tính:</span>
                    <span>{fmtVnd(basePrice)}</span>
                  </div>
                  {totalDiscount > 0 ? (
                    <div style={{ display: "flex", justifyContent: "space-between", color: "#059669", fontWeight: 700 }}>
                      <span>Ưu đãi / Khấu trừ:</span>
                      <span>-{fmtVnd(totalDiscount)}</span>
                    </div>
                  ) : null}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      paddingTop: 8,
                      borderTop: "1px solid #e2e8f0",
                      fontSize: 16,
                      fontWeight: 800,
                    }}
                  >
                    <span style={{ color: "#334155" }}>Tổng:</span>
                    <span style={{ color: "#2563eb" }}>{fmtVnd(createdOrder.amountVnd)}</span>
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
                <button
                  type="button"
                  onClick={() => setShowInvoiceForm((v) => !v)}
                  style={{
                    border: "1px solid #3b82f6",
                    background: "#ffffff",
                    color: "#2563eb",
                    borderRadius: 8,
                    padding: "6px 13px",
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  🧾 {invSavedMsg ? "Đã ghi nhận yêu cầu xuất hóa đơn" : "Yêu cầu xuất hóa đơn điện tử"}
                </button>
              </div>

              {showInvoiceForm ? (
                <div
                  style={{
                    marginTop: 12,
                    padding: 14,
                    borderRadius: 12,
                    background: "#f8fafc",
                    border: "1px solid #cbd5e1",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <strong style={{ fontSize: 13, color: "#1e293b" }}>
                    Thông tin xuất Hóa đơn bán hàng điện tử (có mã của Cơ quan Thuế — Hộ kinh doanh Học Gì Học Đi):
                  </strong>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 8 }}>
                    <input
                      value={invName}
                      onChange={(e) => setInvName(e.target.value)}
                      placeholder="Tên đơn vị / Họ tên người mua *"
                      style={{ background: "#ffffff", color: "#0f172a" }}
                    />
                    <input
                      value={invTaxCode}
                      onChange={(e) => setInvTaxCode(e.target.value)}
                      placeholder="Mã số thuế hoặc CCCD (nếu có)"
                      style={{ background: "#ffffff", color: "#0f172a" }}
                    />
                    <input
                      value={invAddress}
                      onChange={(e) => setInvAddress(e.target.value)}
                      placeholder="Địa chỉ ghi trên hóa đơn"
                      style={{ background: "#ffffff", color: "#0f172a" }}
                    />
                    <input
                      type="email"
                      value={invEmail}
                      onChange={(e) => setInvEmail(e.target.value)}
                      placeholder="Email nhận hóa đơn điện tử *"
                      style={{ background: "#ffffff", color: "#0f172a" }}
                    />
                  </div>
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                    <button
                      type="button"
                      className="primary"
                      style={{ fontSize: 12.5, padding: "7px 14px" }}
                      onClick={async () => {
                        if (invName.trim().length < 2 || !invEmail.includes("@")) {
                          toast.error("Hãy nhập Tên người mua/đơn vị và Email nhận hóa đơn.");
                          return;
                        }
                        const r = await fetch("/api/showroom/invoice-request", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            orderCode: createdOrder.orderCode,
                            claimToken: createdOrder.claimToken,
                            buyerName: invName.trim(),
                            taxCode: invTaxCode.trim(),
                            address: invAddress.trim(),
                            receiverEmail: invEmail.trim(),
                          }),
                        });
                        if (r.ok) {
                          setInvSavedMsg("Đã lưu thông tin xuất hóa đơn bán hàng điện tử.");
                          setShowInvoiceForm(false);
                          toast.success("Đã lưu yêu cầu xuất hóa đơn điện tử!");
                        }
                      }}
                    >
                      Lưu thông tin hóa đơn
                    </button>
                  </div>
                </div>
              ) : null}

              <div
                style={{
                  marginTop: 14,
                  padding: "10px 14px",
                  borderRadius: 10,
                  background: "#f1f5f9",
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  fontSize: 13.5,
                  color: "#334155",
                }}
              >
                <span>ⓘ Đơn hàng đang chờ thanh toán (tự động mở phòng học ngay khi nhận khoản chuyển)</span>
                <button
                  type="button"
                  disabled={checkingManual}
                  onClick={async () => {
                    setCheckingManual(true);
                    try {
                      const r = await fetch("/api/showroom/check-transfer", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          orderCode: createdOrder.orderCode,
                          claimToken: createdOrder.claimToken,
                          deviceHint: navigator.userAgent.slice(0, 100),
                          force: true,
                        }),
                      });
                      const j = (await r.json()) as {
                        status?: string;
                        courseId?: number;
                        claim?: { claimed?: boolean; sessionToken?: string | null; learnerEmail?: string } | null;
                      };
                      if (j.status === "paid" && j.courseId) {
                        await handleOrderPaidSuccess({ courseId: j.courseId, claim: j.claim });
                      } else {
                        toast.info("Hệ thống chưa ghi nhận biến động mới — vui lòng chờ thêm vài giây sau khi chuyển khoản.");
                      }
                    } finally {
                      setCheckingManual(false);
                    }
                  }}
                  style={{
                    border: "1px solid #cbd5e1",
                    background: "#ffffff",
                    color: "#1d4ed8",
                    fontWeight: 700,
                    fontSize: 12.5,
                    borderRadius: 8,
                    padding: "5px 11px",
                    cursor: "pointer",
                  }}
                >
                  {checkingManual ? "Đang đối soát…" : "Tôi đã chuyển khoản · Kiểm tra ngay"}
                </button>
              </div>
            </div>

            <div
              style={{
                border: "1px solid #e2e8f0",
                borderRadius: 16,
                padding: "18px 22px",
                background: "#ffffff",
                boxShadow: "0 4px 18px rgba(15,23,42,0.04)",
              }}
            >
              <div style={{ fontSize: 14, color: "#64748b", fontWeight: 700, marginBottom: 10 }}>
                Chọn hình thức thanh toán
              </div>

              <div style={{ border: "1px solid #e2e8f0", borderRadius: 10, overflow: "hidden", marginBottom: 18 }}>
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "12px 15px",
                    cursor: "pointer",
                    borderBottom: "1px solid #e2e8f0",
                    background: paymentMethod === "vietqr" ? "#f8fafc" : "#ffffff",
                    fontWeight: 700,
                    fontSize: 14,
                  }}
                >
                  <input
                    type="radio"
                    name="sepay-method"
                    checked={paymentMethod === "vietqr"}
                    onChange={() => setPaymentMethod("vietqr")}
                  />
                  <span>📱 Quét QR Code – Chuyển khoản ngân hàng (0đ phí · Mở khóa tự động sau 3 giây)</span>
                </label>
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "12px 15px",
                    cursor: "pointer",
                    background: paymentMethod === "card" ? "#f8fafc" : "#ffffff",
                    fontWeight: 600,
                    fontSize: 14,
                  }}
                >
                  <input
                    type="radio"
                    name="sepay-method"
                    checked={paymentMethod === "card"}
                    onChange={() => setPaymentMethod("card")}
                  />
                  <span>💳 Thẻ tín dụng / Ghi nợ quốc tế (Visa / Mastercard / JCB)</span>
                </label>
              </div>

              {paymentMethod === "vietqr" ? (
                <>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(245px, 1fr))",
                      gap: 22,
                      alignItems: "center",
                    }}
                  >
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
                      {activeQrImgUrl ? (
                        <div style={{ position: "relative", width: 232, height: 232, display: "inline-block" }}>
                        <img
                          src={activeQrImgUrl}
                          alt={`Mã VietQR đơn ${createdOrder.orderCode}`}
                          width={232}
                          height={232}
                          style={{
                            width: 232,
                            height: 232,
                            objectFit: "contain",
                            borderRadius: 12,
                            border: "1px solid #e2e8f0",
                            padding: 6,
                            background: "#ffffff",
                          }}
                          onError={() =>
                            setQrSourceStep((prev) => (prev === 0 ? 1 : 2))
                          }
                        />
                        <div aria-hidden="true" style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)", width: 40, height: 40, borderRadius: 10, background: "#ffffff", boxShadow: "0 2px 8px rgba(15,23,42,0.18)", display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
                          <svg width="26" height="24" viewBox="0 0 32 28" fill="none"><path d="M4.5 4.5L13.2 23.5C14.3 25.8 17.7 25.8 18.8 23.5L27.5 4.5" stroke="#E11D48" strokeWidth="6.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                        </div>
                        </div>
                      ) : createdOrder.qrPayload ? (
                        <RedVVietQrOverlay
                          value={createdOrder.qrPayload}
                          size={232}
                          alt={`Mã VietQR đơn ${createdOrder.orderCode}`}
                        />
                      ) : (
                        <p className="gate-note">Đang chờ cấu hình tài khoản ngân hàng nhận tiền trong Admin.</p>
                      )}

                      <button
                        type="button"
                        onClick={downloadQrPng}
                        style={{
                          border: "1px solid #3b82f6",
                          background: "#ffffff",
                          color: "#2563eb",
                          borderRadius: 8,
                          padding: "6px 14px",
                          fontSize: 12.5,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        ↓ Tải ảnh QR
                      </button>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: 11, fontSize: 14 }}>
                      <div style={{ fontSize: 16, fontWeight: 800, color: "#1e293b", marginBottom: 2 }}>
                        Thông tin thanh toán
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "118px 1fr", gap: 8, alignItems: "center" }}>
                        <span style={{ color: "#64748b" }}>Ngân hàng:</span>
                        <strong style={{ color: "#1e293b" }}>{createdOrder.bank.bankName || bankSlug}</strong>
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "118px 1fr", gap: 8, alignItems: "center" }}>
                        <span style={{ color: "#64748b" }}>Số tài khoản:</span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 700, color: "#1e293b" }}>
                          {createdOrder.bank.accountNumber}
                          <button
                            type="button"
                            title="Sao chép số tài khoản"
                            onClick={() => copyText(createdOrder.bank.accountNumber, "Số tài khoản")}
                            style={{
                              border: "1px solid #cbd5e1",
                              background: "#f8fafc",
                              borderRadius: 6,
                              padding: "2px 7px",
                              fontSize: 11.5,
                              cursor: "pointer",
                            }}
                          >
                            Sao chép
                          </button>
                        </span>
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "118px 1fr", gap: 8, alignItems: "center" }}>
                        <span style={{ color: "#64748b" }}>Thụ hưởng:</span>
                        <strong style={{ color: "#1e293b" }}>{createdOrder.bank.accountHolder}</strong>
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "118px 1fr", gap: 8, alignItems: "center" }}>
                        <span style={{ color: "#64748b" }}>Nội dung CK:</span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 900, color: "#0f172a" }}>
                          {createdOrder.orderCode}
                          <button
                            type="button"
                            title="Sao chép nội dung chuyển khoản"
                            onClick={() => copyText(createdOrder.orderCode, "Nội dung chuyển khoản")}
                            style={{
                              border: "1px solid #cbd5e1",
                              background: "#f8fafc",
                              borderRadius: 6,
                              padding: "2px 7px",
                              fontSize: 11.5,
                              cursor: "pointer",
                            }}
                          >
                            Sao chép
                          </button>
                        </span>
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "118px 1fr", gap: 8, alignItems: "center" }}>
                        <span style={{ color: "#64748b" }}>Số tiền:</span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 900, fontSize: 16, color: "#2563eb" }}>
                          {fmtVnd(createdOrder.amountVnd)}
                          <button
                            type="button"
                            title="Sao chép số tiền"
                            onClick={() => copyText(String(createdOrder.amountVnd), "Số tiền")}
                            style={{
                              border: "1px solid #cbd5e1",
                              background: "#f8fafc",
                              borderRadius: 6,
                              padding: "2px 7px",
                              fontSize: 11.5,
                              color: "#334155",
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            Sao chép
                          </button>
                        </span>
                      </div>

                      <div
                        style={{
                          marginTop: 4,
                          padding: "10px 13px",
                          borderRadius: 10,
                          background: "#f1f5f9",
                          color: "#475569",
                          fontSize: 13,
                        }}
                      >
                        📱 Dùng ứng dụng ngân hàng quét mã QR để chuyển khoản (đã điền sẵn số tiền &amp; mã đơn)
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      marginTop: 16,
                      padding: "10px 14px",
                      borderRadius: 10,
                      background: "#eff6ff",
                      border: "1px solid #bfdbfe",
                      color: "#1d4ed8",
                      fontSize: 13,
                    }}
                  >
                    ⓘ <b>Vui lòng giữ nguyên nội dung chuyển khoản {createdOrder.orderCode}.</b> Hệ thống sẽ tự nhận diện
                    thanh toán và mở khóa phòng học trong vài giây.
                  </div>
                </>
              ) : (
                <div
                  style={{
                    padding: 18,
                    borderRadius: 12,
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    display: "flex",
                    flexDirection: "column",
                    gap: 12,
                  }}
                >
                  {sepayPgForm?.enabled ? (
                    <>
                      <div style={{ fontSize: 14, color: "#1e293b", lineHeight: 1.5 }}>
                        Thanh toán trực tuyến bằng thẻ <b>Visa / Mastercard / JCB</b> qua Cổng Thanh Toán SePay bảo mật
                        cho đơn hàng <b>#{createdOrder.orderCode}</b> ({fmtVnd(createdOrder.amountVnd)}).
                      </div>
                      <form ref={pgFormRef} action={sepayPgForm.actionUrl} method="POST">
                        {Object.entries(sepayPgForm.fields).map(([k, v]) => (
                          <input key={k} type="hidden" name={k} value={v} />
                        ))}
                        <button type="submit" className="sr-btn-primary" style={{ padding: "11px 20px", fontSize: 14 }}>
                          Tiếp tục thanh toán Thẻ trên Cổng SePay &rarr;
                        </button>
                      </form>
                    </>
                  ) : (
                    <>
                      <div style={{ fontSize: 14, color: "#334155", lineHeight: 1.55 }}>
                        Cổng thẻ quốc tế Visa/Mastercard đang trong quá trình kích hoạt định danh Hộ kinh doanh. Quý phụ
                        huynh &amp; các em vui lòng chọn <b>Quét QR Code – Chuyển khoản ngân hàng</b> ngay phía trên để được{" "}
                        <b>miễn 100% phí giao dịch và mở khóa tự động sau 3 giây</b>.
                      </div>
                      <div>
                        <button
                          type="button"
                          className="sr-btn-primary"
                          onClick={() => setPaymentMethod("vietqr")}
                        >
                          Quay lại Quét mã VietQR mở khóa ngay
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function AdminRevenueAndOrdersCard() {
  const queryClient = useQueryClient();
  const ordersQuery = useQuery({
    queryKey: ["admin-showroom-orders-v34"],
    queryFn: async () => {
      const r = await fetch("/api/docx-shuffle/admin/showroom-orders", { credentials: "include" });
      if (!r.ok) throw new Error("Không tải được thống kê đơn hàng");
      return (await r.json()) as {
        todayRevenueVnd: number;
        last30dRevenueVnd: number;
        totalPaidRevenueVnd: number;
        paidCount: number;
        pendingCount: number;
        invoicePendingCount: number;
        sepayApiTokenConfigured: boolean;
        sepayEInvoiceConfigured: boolean;
        orders: Array<{
          id: number;
          orderCode: string;
          learnerName: string;
          learnerEmail: string;
          amountVnd: number;
          status: string;
          productTitle: string;
          createdAt: number;
          invoiceRequest: {
            buyerName: string;
            taxCode: string;
            address: string;
            receiverEmail: string;
            status: string;
          } | null;
        }>;
      };
    },
    refetchInterval: 15_000,
  });

  const approveMut = useMutation({
    mutationFn: async (orderCode: string) => {
      const r = await fetch("/api/docx-shuffle/admin/approve-course-order", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderCode }),
      });
      const j = (await r.json()) as { ok?: boolean; error?: string };
      if (!r.ok || !j.ok) throw new Error(j.error || "Không duyệt được đơn");
      return j;
    },
    onSuccess: (_, code) => {
      toast.success(`Đã duyệt & mở khóa ngay đơn ${code}!`);
      void queryClient.invalidateQueries({ queryKey: ["admin-showroom-orders-v34"] });
    },
    onError: (err) => toast.fromError(err, "Không duyệt được đơn hàng"),
  });

  const d = ordersQuery.data;
  if (!d) return null;

  return (
    <div style={{ padding: 16, border: "2px solid rgba(37,99,235,0.32)", borderRadius: 16, background: "rgba(37,99,235,0.03)" }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 12 }}>
        <h3 style={{ margin: 0 }}>📊 Thống Kê Doanh Thu &amp; Quản Lý Đơn Hàng Khóa Học / Bộ Đề</h3>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, fontSize: 12 }}>
          <span className={`sr-badge ${d.sepayApiTokenConfigured ? "sr-badge-emerald" : "sr-badge-amber"}`}>
            {d.sepayApiTokenConfigured ? "✓ Đã nối SePay API (#3)" : "Chưa điền SEPAY_API_TOKEN (#3)"}
          </span>
          <span className={`sr-badge ${d.sepayEInvoiceConfigured ? "sr-badge-emerald" : "sr-badge-blue"}`}>
            {d.sepayEInvoiceConfigured ? "✓ Tự xuất eInvoice (#6)" : "Hóa đơn ĐT: Lưu yêu cầu tại bảng dưới"}
          </span>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(155px, 1fr))", gap: 10, marginBottom: 14 }}>
        <div style={{ padding: 12, borderRadius: 12, background: "var(--surface, #fff)", border: "1px solid rgba(148,163,184,0.28)" }}>
          <small style={{ opacity: 0.72 }}>Doanh thu hôm nay</small>
          <div style={{ fontSize: 19, fontWeight: 900, color: "#059669" }}>{fmtVnd(d.todayRevenueVnd)}</div>
        </div>
        <div style={{ padding: 12, borderRadius: 12, background: "var(--surface, #fff)", border: "1px solid rgba(148,163,184,0.28)" }}>
          <small style={{ opacity: 0.72 }}>Doanh thu 30 ngày</small>
          <div style={{ fontSize: 19, fontWeight: 900, color: "#2563eb" }}>{fmtVnd(d.last30dRevenueVnd)}</div>
        </div>
        <div style={{ padding: 12, borderRadius: 12, background: "var(--surface, #fff)", border: "1px solid rgba(148,163,184,0.28)" }}>
          <small style={{ opacity: 0.72 }}>Đơn đã thanh toán</small>
          <div style={{ fontSize: 19, fontWeight: 900 }}>{d.paidCount} đơn</div>
        </div>
        <div style={{ padding: 12, borderRadius: 12, background: "var(--surface, #fff)", border: "1px solid rgba(148,163,184,0.28)" }}>
          <small style={{ opacity: 0.72 }}>Đơn yêu cầu xuất HĐ</small>
          <div style={{ fontSize: 19, fontWeight: 900, color: d.invoicePendingCount > 0 ? "#d97706" : "inherit" }}>
            {d.invoicePendingCount} đơn
          </div>
        </div>
      </div>

      {d.orders.length > 0 ? (
        <div style={{ overflowX: "auto", maxHeight: 340, overflowY: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "1px solid rgba(148,163,184,0.35)" }}>
                <th style={{ padding: "8px 6px" }}>Mã đơn</th>
                <th style={{ padding: "8px 6px" }}>Email học viên</th>
                <th style={{ padding: "8px 6px" }}>Gói mua</th>
                <th style={{ padding: "8px 6px" }}>Số tiền</th>
                <th style={{ padding: "8px 6px" }}>Trạng thái / Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {d.orders.map((o) => (
                <tr key={o.id} style={{ borderBottom: "1px solid rgba(148,163,184,0.18)" }}>
                  <td style={{ padding: "8px 6px", fontWeight: 800 }}>
                    {o.orderCode}
                    {o.invoiceRequest ? (
                      <div style={{ fontSize: 11, color: "#d97706", fontWeight: 700 }}>
                        🧾 Cần xuất HĐ: {o.invoiceRequest.buyerName}
                        {o.invoiceRequest.taxCode ? ` (MST: ${o.invoiceRequest.taxCode})` : ""}
                      </div>
                    ) : null}
                  </td>
                  <td style={{ padding: "8px 6px" }}>{o.learnerEmail}</td>
                  <td style={{ padding: "8px 6px", maxWidth: 240 }}>{o.productTitle}</td>
                  <td style={{ padding: "8px 6px", fontWeight: 800 }}>{fmtVnd(o.amountVnd)}</td>
                  <td style={{ padding: "8px 6px" }}>
                    {o.status === "paid" ? (
                      <span className="sr-badge sr-badge-emerald">✓ Đã mở khóa</span>
                    ) : (
                      <button
                        type="button"
                        className="primary"
                        style={{ padding: "5px 10px", fontSize: 11.5 }}
                        disabled={approveMut.isPending}
                        onClick={() => approveMut.mutate(o.orderCode)}
                      >
                        Duyệt &amp; Mở khóa ngay
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <small style={{ opacity: 0.75 }}>Chưa có đơn hàng nào được tạo.</small>
      )}
    </div>
  );
}
