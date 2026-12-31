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
import { useEscapeDismiss } from "./useEscapeDismiss";

const fmtVnd = (n: number) => `${Math.max(0, Math.round(n)).toLocaleString("vi-VN")} đ`;
const BUYER_EMAIL_CACHE_KEY = "ht-showroom-buyer-email";
const ORDER_CLAIM_PREFIX = "ht-v36-claim-";

function readCachedEmail(): string {
  try {
    return window.localStorage.getItem(BUYER_EMAIL_CACHE_KEY) ?? "";
  } catch {
    return "";
  }
}

function readActiveStudentSessionTokenV43(explicitToken?: string): string {
  if (explicitToken && explicitToken.trim()) return explicitToken.trim();
  try {
    return (window.localStorage.getItem("ht-student-session") ?? "").trim();
  } catch {
    return "";
  }
}

export async function invalidateAllEnrollmentAndClassroomQueriesV43(
  queryClient: ReturnType<typeof useQueryClient>,
  orderCode?: string,
  courseId?: number,
): Promise<void> {
  try {
    window.dispatchEvent(new CustomEvent("ht-v4-lobby-refresh", { detail: { orderCode, courseId } }));
  } catch {}
  await Promise.all([
    orderCode
      ? queryClient.invalidateQueries({ queryKey: ["public-checkout-order-v36", orderCode] })
      : Promise.resolve(),
    queryClient.invalidateQueries({ queryKey: ["showroom-catalog"] }),
    queryClient.invalidateQueries({ queryKey: ["my-enrollments"] }),
    courseId
      ? queryClient.invalidateQueries({ queryKey: ["course-learner", courseId] })
      : queryClient.invalidateQueries({ queryKey: ["course-learner"] }),
    queryClient.invalidateQueries({ queryKey: ["student-dashboard"] }),
    queryClient.invalidateQueries({ queryKey: ["student-dashboard-session"] }),
    queryClient.invalidateQueries({ queryKey: ["workspace"] }),
  ]);
}

function writeCachedEmail(email: string): void {
  try {
    if (email) window.localStorage.setItem(BUYER_EMAIL_CACHE_KEY, email.trim().toLowerCase());
  } catch {}
}

export function saveOrderClaimTokenLocalV36(orderCode: string, claimToken: string): void {
  try {
    if (orderCode && claimToken) {
      window.localStorage.setItem(`${ORDER_CLAIM_PREFIX}${orderCode.toUpperCase()}`, claimToken);
    }
  } catch {}
}

export function readOrderClaimTokenLocalV36(orderCode: string): string {
  try {
    return window.localStorage.getItem(`${ORDER_CLAIM_PREFIX}${orderCode.toUpperCase()}`) ?? "";
  } catch {
    return "";
  }
}

export function parseDedicatedCheckoutRouteV36(pathname: string): string | null {
  const clean = (pathname || "").replace(/\/+$/, "");
  const m = /^\/thanh-toan\/([A-Za-z0-9_-]{3,40})$/i.exec(clean);
  return m?.[1] ? m[1].toUpperCase() : null;
}

export interface CheckoutUiClientV36 {
  openDedicatedPage: boolean;
  enableCreditCardCheckout: boolean;
  showAccountHolderOnCheckout: boolean;
  customAccountHolderLabel: string;
  showInvoiceRequestButton: boolean;
  showPrintAndBackButtons: boolean;
  fontScale: "large" | "xlarge";
  pageTitle: string;
  pageSubtitle: string;
  pendingStatusText: string;
  paidStatusText: string;
  keepContentNotice: string;
  qrScanHintText: string;
  supportContactText: string;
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
  tripwireTarget?: "tn" | "vact" | "hsca" | "sat" | "sgk" | "toan_12" | "toan_11" | "toan_10";
}

function RedVVietQrOverlay({ value, size = 256, alt }: { value: string; size?: number; alt: string }) {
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
          width: 44,
          height: 44,
          borderRadius: 11,
          background: "#ffffff",
          boxShadow: "0 2px 10px rgba(15,23,42,0.2)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg width="28" height="26" viewBox="0 0 32 28" fill="none">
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

interface PublicCheckoutOrderPayloadV36 {
  found: boolean;
  isDemoPreview?: boolean;
  orderKind: "showroom" | "shuffle" | "student_plus";
  orderCode: string;
  status: string;
  courseId: number;
  productTitle: string;
  basePriceVnd: number;
  discountAmountVnd: number;
  amountVnd: number;
  buyerEmailDisplay: string;
  claimedPaidAt?: number | null;
  canEditEmail: boolean;
  createdAt: number;
  claim?: { claimed?: boolean; sessionToken?: string | null; learnerEmail?: string } | null;
  bank: {
    bankBin: string;
    bankName: string;
    bankSlug: string;
    accountNumber: string;
    accountHolder: string;
    configured: boolean;
  };
  vietQrOnlyUrl: string | null;
  vietQrDownloadUrl: string | null;
  sepayQrFallbackUrl: string | null;
  sepayPgForm?: {
    enabled: boolean;
    actionUrl: string;
    fields: Record<string, string>;
  } | null;
  checkoutUi: CheckoutUiClientV36;
}

// ==============================================================================
// TRANG THANH TOÁN RIÊNG TOÀN MÀN HÌNH (/thanh-toan/:orderCode) — MÔ PHỎNG CHUẨN HÌNH SỐ 2
// ==============================================================================
export function DedicatedOrderCheckoutPageV36({
  orderCode,
  onNavigate,
  onUnlockedSession,
  embeddedCompact = false,
  sessionTokenProp,
}: {
  orderCode: string;
  onNavigate: (path: string) => void;
  onUnlockedSession?: (claimedSessionToken: string | null, courseId: number) => void;
  embeddedCompact?: boolean;
  sessionTokenProp?: string;
}) {
  const queryClient = useQueryClient();
  const claimToken = readOrderClaimTokenLocalV36(orderCode);
  const activeSessionTok = readActiveStudentSessionTokenV43(sessionTokenProp);
  const [qrStep, setQrStep] = useState<0 | 1 | 2>(0);
  const [paymentMethod, setPaymentMethod] = useState<"vietqr" | "card">("vietqr");
  const [copiedKey, setCopiedKey] = useState<string>("");
  const [checkingNow, setCheckingNow] = useState(false);
  const [buyerClaimedPaidV38, setBuyerClaimedPaidV38] = useState(false);
  const [lastPollClockV38, setLastPollClockV38] = useState<string>(() =>
    new Date().toLocaleTimeString("vi-VN", { hour12: false }),
  );
  const [editingEmail, setEditingEmail] = useState(false);
  const [emailDraft, setEmailDraft] = useState("");
  const [showInvoiceForm, setShowInvoiceForm] = useState(false);
  const [invName, setInvName] = useState("");
  const [invTaxCode, setInvTaxCode] = useState("");
  const [invAddress, setInvAddress] = useState("");
  const [invEmail, setInvEmail] = useState("");
  const [invSaved, setInvSaved] = useState(false);
  const unlockedHandledRef = useRef(false);

  const orderQuery = useQuery({
    queryKey: ["public-checkout-order-v36", orderCode, claimToken, activeSessionTok],
    queryFn: async () => {
      const qs = new URLSearchParams({ claim: claimToken });
      if (activeSessionTok) qs.set("session", activeSessionTok);
      const r = await fetch(
        `/api/showroom/public-order/${encodeURIComponent(orderCode)}?${qs.toString()}`,
        {
          headers: activeSessionTok ? { "x-student-session": activeSessionTok } : undefined,
        },
      );
      if (!r.ok) return null;
      return (await r.json()) as PublicCheckoutOrderPayloadV36;
    },
    refetchInterval: (q) => (q.state.data?.status === "paid" || q.state.data?.isDemoPreview ? false : 3000),
  });

  const data = orderQuery.data;

  useEffect(() => {
    if (data?.claimedPaidAt) setBuyerClaimedPaidV38(true);
  }, [data?.claimedPaidAt]);

  useEffect(() => {
    if (data?.buyerEmailDisplay && !emailDraft && !data.buyerEmailDisplay.includes("•")) {
      setEmailDraft(data.buyerEmailDisplay);
      setInvEmail(data.buyerEmailDisplay);
    }
  }, [data?.buyerEmailDisplay, emailDraft]);

  // V4.3 RACE-PROOF AUTO-UNLOCK: Dù GET public-order hay POST check-transfer thấy "paid" trước,
  // đều đảm bảo claim phiên học sinh (0 hỏi lại OTP nếu đã đăng nhập) + làm tươi toàn bộ cache + tự mở Phòng học!
  useEffect(() => {
    if (!data || data.isDemoPreview || data.status !== "paid" || unlockedHandledRef.current) return;
    unlockedHandledRef.current = true;
    let alive = true;
    void (async () => {
      let claimedTok: string | null = data.claim?.sessionToken ?? (activeSessionTok || null);
      if (!claimedTok && claimToken) {
        try {
          const r = await fetch("/api/showroom/check-transfer", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-requested-with": "XMLHttpRequest",
              ...(activeSessionTok ? { "x-student-session": activeSessionTok } : {}),
            },
            body: JSON.stringify({
              orderCode: data.orderCode,
              claimToken,
              sessionToken: activeSessionTok || undefined,
              deviceHint: navigator.userAgent.slice(0, 100),
            }),
          });
          if (r.ok) {
            const j = (await r.json()) as { claim?: { sessionToken?: string | null } | null };
            if (j.claim?.sessionToken) claimedTok = j.claim.sessionToken;
          }
        } catch {}
      }
      if (claimedTok) {
        try {
          window.localStorage.setItem("ht-student-session", claimedTok);
        } catch {}
      }
      await invalidateAllEnrollmentAndClassroomQueriesV43(queryClient, orderCode, data.courseId);
      if (!alive) return;
      toast.success("Thanh toán thành công!", "Hệ thống đã mở khóa tự động — đang chuyển thẳng vào Phòng học.");
      if (onUnlockedSession && data.courseId) {
        setTimeout(() => onUnlockedSession(claimedTok, data.courseId), 1100);
      }
    })();
    return () => {
      alive = false;
    };
  }, [data, claimToken, activeSessionTok, onUnlockedSession, orderCode, queryClient]);

  // Đối soát định kỳ 3.5 giây/lần + gọi SePay API dự phòng mỗi 14 giây
  useEffect(() => {
    if (!data || data.isDemoPreview || data.status === "paid") return;
    let alive = true;
    let ticks = 0;
    const timer = setInterval(async () => {
      ticks += 1;
      try {
        const r = await fetch("/api/showroom/check-transfer", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-requested-with": "XMLHttpRequest",
            ...(activeSessionTok ? { "x-student-session": activeSessionTok } : {}),
          },
          body: JSON.stringify({
            orderCode: data.orderCode,
            claimToken,
            sessionToken: activeSessionTok || undefined,
            deviceHint: navigator.userAgent.slice(0, 100),
            force: ticks % 4 === 0,
          }),
        });
        if (!r.ok || !alive) return;
        setLastPollClockV38(new Date().toLocaleTimeString("vi-VN", { hour12: false }));
        const j = (await r.json()) as {
          status?: string;
          courseId?: number;
          claim?: { claimed?: boolean; sessionToken?: string | null; learnerEmail?: string } | null;
        };
        if (j.status === "paid") {
          clearInterval(timer);
          const resolvedCid = j.courseId || data.courseId;
          const resolvedTok = j.claim?.sessionToken ?? (activeSessionTok || null);
          if (resolvedTok) {
            try {
              window.localStorage.setItem("ht-student-session", resolvedTok);
            } catch {}
          }
          await invalidateAllEnrollmentAndClassroomQueriesV43(queryClient, orderCode, resolvedCid);
          if (!unlockedHandledRef.current) {
            unlockedHandledRef.current = true;
            toast.success("Thanh toán thành công!", "Hệ thống đã kích hoạt gói học tự động.");
            if (onUnlockedSession && resolvedCid) {
              setTimeout(() => onUnlockedSession(resolvedTok, resolvedCid), 1100);
            }
          }
        }
      } catch {}
    }, 3500);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [data, claimToken, activeSessionTok, onUnlockedSession, orderCode, queryClient]);

  const copyField = (val: string, key: string, label: string) => {
    navigator.clipboard
      .writeText(val)
      .then(() => {
        setCopiedKey(key);
        toast.success(`Đã sao chép ${label}: ${val}`);
        setTimeout(() => setCopiedKey((cur) => (cur === key ? "" : cur)), 2200);
      })
      .catch(() => {});
  };

  if (orderQuery.isPending) {
    return (
      <main style={{ maxWidth: 960, margin: "32px auto", padding: "0 18px", minHeight: "65vh" }}>
        <div
          style={{
            padding: 36,
            borderRadius: 16,
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            textAlign: "center",
            fontSize: 17,
            fontWeight: 700,
            color: "#334155",
          }}
        >
          Đang tải thông tin đơn hàng #{orderCode}…
        </div>
      </main>
    );
  }

  if (!data || !data.found) {
    return (
      <main style={{ maxWidth: 720, margin: "40px auto", padding: "0 18px", minHeight: "60vh" }}>
        <div
          style={{
            padding: 32,
            borderRadius: 18,
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            textAlign: "center",
          }}
        >
          <h2 style={{ margin: "0 0 10px", fontSize: 23, color: "#0f172a" }}>
            Không tìm thấy đơn hàng #{orderCode}
          </h2>
          <p style={{ margin: "0 0 20px", fontSize: 16, color: "#475569" }}>
            Mã đơn không tồn tại hoặc đã được thay thế bằng đơn mới.
          </p>
          <button
            type="button"
            className="primary"
            style={{ padding: "12px 22px", fontSize: 16, fontWeight: 800 }}
            onClick={() => onNavigate("/")}
          >
            ← Quay về Mặt tiền chọn lại gói học
          </button>
        </div>
      </main>
    );
  }

  const ui = data.checkoutUi;
  const xl = ui.fontScale === "xlarge";
  const baseFs = xl ? 18 : 16.5;
  const valFs = xl ? 21 : 19;
  const amountFs = xl ? 26 : 23;
  const isPaid = data.status === "paid";
  const showCardOption = Boolean(ui.enableCreditCardCheckout && data.sepayPgForm?.enabled);
  const showHolderRow = Boolean(ui.showAccountHolderOnCheckout && data.bank.accountHolder);

  const rawActiveQrUrlV38 =
    qrStep === 0 ? data.vietQrOnlyUrl : qrStep === 1 ? data.sepayQrFallbackUrl : null;
  const activeQrUrl = rawActiveQrUrlV38
    ? rawActiveQrUrlV38.replace(/template=qronly/g, "template=compact")
    : null;

  const downloadQrImage = async () => {
    const dlUrl = data.vietQrDownloadUrl || activeQrUrl;
    if (!dlUrl) return;
    try {
      const r = await fetch(dlUrl);
      const blob = await r.blob();
      const u = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = u;
      a.download = `VietQR-${data.orderCode}.png`;
      a.click();
      URL.revokeObjectURL(u);
      toast.success("Đã tải ảnh mã QR về thiết bị!");
    } catch {
      window.open(dlUrl, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <main
      style={{
        background: embeddedCompact ? "transparent" : "#f8fafc",
        minHeight: embeddedCompact ? undefined : "calc(100vh - 140px)",
        padding: embeddedCompact ? "4px 0 12px" : "clamp(14px, 3.5vw, 28px) clamp(10px, 3vw, 16px) 56px",
        color: "#0f172a",
        maxWidth: "100%",
        boxSizing: "border-box",
        overflowX: "hidden",
      }}
    >
      <div style={{ maxWidth: 960, width: "100%", minWidth: 0, margin: "0 auto", display: "flex", flexDirection: "column", gap: embeddedCompact ? 14 : 22 }}>
        {data.isDemoPreview ? (
          <div
            style={{
              padding: "12px 18px",
              borderRadius: 12,
              background: "#fef3c7",
              border: "1.5px solid #f59e0b",
              color: "#92400e",
              fontSize: 15,
              fontWeight: 800,
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
            }}
          >
            <span>👁️ ĐANG XEM THỬ TRANG THANH TOÁN RIÊNG (/thanh-toan/DEMO) — Mọi thay đổi trong Admin cập nhật trực tiếp tại đây!</span>
            <button
              type="button"
              className="secondary"
              style={{ fontSize: 14, padding: "6px 14px" }}
              onClick={() => onNavigate("/ban-khoa-hoc")}
            >
              Quay về trang Quản trị
            </button>
          </div>
        ) : null}

        {/* KHỐI 1: THÔNG TIN ĐƠN HÀNG & TRẠNG THÁI (CHUẨN GIAO DIỆN MẪU HÌNH SỐ 2 — CHỐNG TRÀN 100% TRÊN ĐIỆN THOẠI) */}
        <section
          style={{
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: 16,
            padding: "clamp(16px, 4vw, 28px) clamp(14px, 4vw, 30px)",
            boxShadow: "0 6px 24px rgba(15,23,42,0.04)",
            maxWidth: "100%",
            minWidth: 0,
            boxSizing: "border-box",
            overflowWrap: "anywhere",
          }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: 14,
              paddingBottom: 18,
              borderBottom: "1px solid #e2e8f0",
            }}
          >
            <div>
              <h1
                style={{
                  margin: 0,
                  fontSize: xl ? 28 : 25,
                  fontWeight: 900,
                  color: isPaid ? "#059669" : "#1d4ed8",
                  lineHeight: 1.25,
                }}
              >
                {isPaid ? "✓ Thanh toán thành công" : ui.pageTitle || "Đặt hàng thành công"}
              </h1>
              {ui.pageSubtitle ? (
                <p style={{ margin: "6px 0 0", fontSize: baseFs - 0.5, color: "#475569", lineHeight: 1.5 }}>
                  {ui.pageSubtitle}
                </p>
              ) : null}
            </div>

            {ui.showInvoiceRequestButton ? (
              <button
                type="button"
                onClick={() => setShowInvoiceForm((v) => !v)}
                style={{
                  border: "1.5px solid #2563eb",
                  background: "#ffffff",
                  color: "#1d4ed8",
                  borderRadius: 10,
                  padding: "9px 16px",
                  fontSize: 15,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                🧾 {invSaved ? "Đã lưu yêu cầu hóa đơn ĐT" : "Yêu cầu xuất hóa đơn điện tử"}
              </button>
            ) : null}
          </div>

          {/* Chi tiết sản phẩm & Tổng tiền cỡ chữ to rõ */}
          <div
            style={{
              padding: "18px 0",
              borderBottom: "1px solid #e2e8f0",
              display: "flex",
              flexDirection: "column",
              gap: 12,
              fontSize: baseFs,
            }}
          >
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 12, alignItems: "baseline", minWidth: 0 }}>
              <div style={{ flex: "1 1 min(340px, 100%)", minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: baseFs + 1.5, color: "#0f172a", lineHeight: 1.4, overflowWrap: "anywhere", wordBreak: "break-word" }}>
                  {data.productTitle}
                </div>
                <div style={{ marginTop: 6, color: "#475569", fontSize: baseFs - 1, display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", minWidth: 0 }}>
                  <span style={{ overflowWrap: "anywhere" }}>
                    Mã đơn hàng: <strong style={{ color: "#0f172a" }}>#{data.orderCode}</strong>
                  </span>
                  {data.buyerEmailDisplay ? (
                    <>
                      <span>·</span>
                      {!editingEmail ? (
                        <span style={{ minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>
                          Tài khoản nhận gói: <strong style={{ color: "#1d4ed8" }}>{data.buyerEmailDisplay}</strong>{" "}
                          {data.canEditEmail ? (
                            <button
                              type="button"
                              onClick={() => setEditingEmail(true)}
                              style={{
                                border: 0,
                                background: "transparent",
                                color: "#2563eb",
                                textDecoration: "underline",
                                fontWeight: 700,
                                fontSize: baseFs - 1.5,
                                cursor: "pointer",
                              }}
                            >
                              Sửa email
                            </button>
                          ) : null}
                        </span>
                      ) : (
                        <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
                          <input
                            type="email"
                            value={emailDraft}
                            onChange={(e) => setEmailDraft(e.target.value)}
                            style={{ padding: "6px 10px", fontSize: 15, width: 240, borderRadius: 8, border: "1px solid #94a3b8" }}
                          />
                          <button
                            type="button"
                            className="primary"
                            style={{ padding: "6px 14px", fontSize: 14 }}
                            onClick={async () => {
                              const clean = emailDraft.trim().toLowerCase();
                              if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
                                toast.error("Email chưa đúng định dạng.");
                                return;
                              }
                              const r = await fetch("/api/showroom/update-order-email", {
                                method: "POST",
                                headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
                                body: JSON.stringify({
                                  orderCode: data.orderCode,
                                  claimToken,
                                  newEmail: clean,
                                }),
                              });
                              if (r.ok) {
                                writeCachedEmail(clean);
                                setEditingEmail(false);
                                toast.success("Đã cập nhật email nhận khóa học!");
                                await queryClient.invalidateQueries({ queryKey: ["public-checkout-order-v36", orderCode] });
                              }
                            }}
                          >
                            Lưu
                          </button>
                        </span>
                      )}
                    </>
                  ) : null}
                </div>
              </div>

              <div style={{ textAlign: "right" }}>
                {data.discountAmountVnd > 0 ? (
                  <div style={{ fontSize: baseFs - 1.5, color: "#64748b", textDecoration: "line-through" }}>
                    {fmtVnd(data.basePriceVnd)}
                  </div>
                ) : null}
                <div style={{ fontSize: amountFs, fontWeight: 900, color: "#1d4ed8" }}>
                  {fmtVnd(data.amountVnd)}
                </div>
              </div>
            </div>
          </div>

          {showInvoiceForm ? (
            <div
              style={{
                marginTop: 16,
                padding: 18,
                borderRadius: 12,
                background: "#f8fafc",
                border: "1px solid #cbd5e1",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <strong style={{ fontSize: 15.5, color: "#0f172a" }}>
                Thông tin xuất Hóa đơn bán hàng điện tử (Hộ kinh doanh Học Gì Học Đi):
              </strong>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
                <input
                  value={invName}
                  onChange={(e) => setInvName(e.target.value)}
                  placeholder="Họ tên người mua hoặc Tên đơn vị *"
                  style={{ padding: "10px 12px", fontSize: 15, background: "#ffffff", color: "#0f172a" }}
                />
                <input
                  value={invTaxCode}
                  onChange={(e) => setInvTaxCode(e.target.value)}
                  placeholder="Mã số thuế / CCCD (nếu có)"
                  style={{ padding: "10px 12px", fontSize: 15, background: "#ffffff", color: "#0f172a" }}
                />
                <input
                  value={invAddress}
                  onChange={(e) => setInvAddress(e.target.value)}
                  placeholder="Địa chỉ ghi trên hóa đơn"
                  style={{ padding: "10px 12px", fontSize: 15, background: "#ffffff", color: "#0f172a" }}
                />
                <input
                  type="email"
                  value={invEmail}
                  onChange={(e) => setInvEmail(e.target.value)}
                  placeholder="Email nhận hóa đơn điện tử *"
                  style={{ padding: "10px 12px", fontSize: 15, background: "#ffffff", color: "#0f172a" }}
                />
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="secondary" onClick={() => setShowInvoiceForm(false)}>
                  Đóng
                </button>
                <button
                  type="button"
                  className="primary"
                  style={{ fontSize: 15, padding: "9px 18px" }}
                  onClick={async () => {
                    if (invName.trim().length < 2 || !invEmail.includes("@")) {
                      toast.error("Hãy nhập Họ tên/Đơn vị và Email nhận hóa đơn.");
                      return;
                    }
                    const r = await fetch("/api/showroom/invoice-request", {
                      method: "POST",
                      headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
                      body: JSON.stringify({
                        orderCode: data.orderCode,
                        claimToken,
                        buyerName: invName.trim(),
                        taxCode: invTaxCode.trim(),
                        address: invAddress.trim(),
                        receiverEmail: invEmail.trim(),
                      }),
                    });
                    if (r.ok) {
                      setInvSaved(true);
                      setShowInvoiceForm(false);
                      toast.success("Đã ghi nhận thông tin xuất hóa đơn điện tử!");
                    }
                  }}
                >
                  Lưu thông tin hóa đơn
                </button>
              </div>
            </div>
          ) : null}

          {/* Thanh trạng thái ngang chuẩn Hình số 2 + Radar quét trực tiếp V3.8 */}
          <div
            style={{
              marginTop: 18,
              padding: "14px 20px",
              borderRadius: 12,
              border: isPaid
                ? "2px solid #10b981"
                : buyerClaimedPaidV38
                  ? "2px solid #2563eb"
                  : "1px solid #cbd5e1",
              background: isPaid ? "#ecfdf5" : buyerClaimedPaidV38 ? "#eff6ff" : "#f8fafc",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "1 1 320px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: baseFs, fontWeight: 800, color: isPaid ? "#047857" : buyerClaimedPaidV38 ? "#1d4ed8" : "#1e293b" }}>
                <span
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: 999,
                    background: isPaid ? "#10b981" : buyerClaimedPaidV38 ? "#2563eb" : "#f59e0b",
                    boxShadow: isPaid
                      ? "0 0 0 4px rgba(16,185,129,0.22)"
                      : buyerClaimedPaidV38
                        ? "0 0 0 4px rgba(37,99,235,0.22)"
                        : "0 0 0 4px rgba(245,158,11,0.2)",
                    display: "inline-block",
                    flexShrink: 0,
                  }}
                />
                <span>
                  {isPaid
                    ? ui.paidStatusText || "Đã nhận thanh toán thành công — Gói học đã được mở khóa!"
                    : buyerClaimedPaidV38
                      ? `📡 Đã ghi nhận bạn báo chuyển khoản mã ${data.orderCode} — Đang chờ ngân hàng báo có để tự mở khóa!`
                      : ui.pendingStatusText || "Đơn hàng đang chờ quét mã thanh toán"}
                </span>
              </div>
              {!isPaid && !data.isDemoPreview ? (
                <div style={{ fontSize: 13, color: buyerClaimedPaidV38 ? "#1e40af" : "#64748b", paddingLeft: 22 }}>
                  🔄 Hệ thống đang tự động quét tín hiệu ngân hàng mỗi 3 giây (lần kiểm tra gần nhất: <b>{lastPollClockV38}</b>). Giữ mở trang này, khóa học sẽ tự mở ngay khi tiền vào.
                </div>
              ) : null}
            </div>

            {isPaid ? (
              <button
                type="button"
                className="primary"
                style={{ background: "#059669", padding: "11px 22px", fontSize: 16, fontWeight: 800 }}
                onClick={() => {
                  if (onUnlockedSession && data.courseId) {
                    onUnlockedSession(data.claim?.sessionToken ?? null, data.courseId);
                  } else {
                    onNavigate("/");
                  }
                }}
              >
                Vào Phòng Học &amp; Luyện Đề Ngay →
              </button>
            ) : (
              <button
                type="button"
                disabled={checkingNow || Boolean(data.isDemoPreview)}
                onClick={async () => {
                  setCheckingNow(true);
                  try {
                    const r = await fetch("/api/showroom/check-transfer", {
                      method: "POST",
                      headers: {
                        "Content-Type": "application/json",
                        "x-requested-with": "XMLHttpRequest",
                        ...(activeSessionTok ? { "x-student-session": activeSessionTok } : {}),
                      },
                      body: JSON.stringify({
                        orderCode: data.orderCode,
                        claimToken,
                        sessionToken: activeSessionTok || undefined,
                        deviceHint: navigator.userAgent.slice(0, 100),
                        force: true,
                        markClaimed: true,
                      }),
                    });
                    const j = (await r.json()) as {
                      status?: string;
                      courseId?: number;
                      claim?: { sessionToken?: string | null } | null;
                    };
                    if (j.status === "paid") {
                      const resolvedCid = j.courseId || data.courseId;
                      const resolvedTok = j.claim?.sessionToken ?? (activeSessionTok || null);
                      unlockedHandledRef.current = true;
                      if (resolvedTok) {
                        try {
                          window.localStorage.setItem("ht-student-session", resolvedTok);
                        } catch {}
                      }
                      await invalidateAllEnrollmentAndClassroomQueriesV43(queryClient, orderCode, resolvedCid);
                      toast.success("Đã xác nhận khoản chuyển — Đang mở phòng học!");
                      if (onUnlockedSession && resolvedCid) {
                        onUnlockedSession(resolvedTok, resolvedCid);
                      }
                    } else {
                      setBuyerClaimedPaidV38(true);
                      setLastPollClockV38(new Date().toLocaleTimeString("vi-VN", { hour12: false }));
                      toast.success("Đã ghi nhận thông báo chuyển khoản!", `Mã đơn ${data.orderCode} đã được đánh dấu ưu tiên và đang quét xác nhận từ ngân hàng mỗi 3 giây.`);
                    }
                  } finally {
                    setCheckingNow(false);
                  }
                }}
                style={{
                  border: "1.5px solid #2563eb",
                  background: "#ffffff",
                  color: "#1d4ed8",
                  fontWeight: 800,
                  fontSize: 15,
                  borderRadius: 10,
                  padding: "9px 16px",
                  cursor: "pointer",
                }}
              >
                {checkingNow ? "Đang kiểm tra giao dịch…" : "Tôi đã chuyển khoản · Kiểm tra ngay"}
              </button>
            )}
          </div>
        </section>

        {/* KHỐI 2: MÃ VIETQR & THÔNG TIN CHUYỂN KHOẢN 2 CỘT RỘNG RÃI (CHUẨN HÌNH SỐ 2 — CHỐNG TRÀN MOBILE) */}
        {!isPaid ? (
          <section
            style={{
              background: "#ffffff",
              border: "1px solid #e2e8f0",
              borderRadius: 16,
              padding: "clamp(16px, 4vw, 28px) clamp(14px, 4vw, 30px)",
              boxShadow: "0 6px 24px rgba(15,23,42,0.04)",
              maxWidth: "100%",
              minWidth: 0,
              boxSizing: "border-box",
              overflowWrap: "anywhere",
            }}
          >
            {/* QUY TẮC VÀNG: KHI ẨN THẺ TÍN DỤNG -> ẨN LUÔN CẢ KHUNG RADIO ĐỂ KHÔNG BAO GIỜ NHẢY SANG TRANG TRẮNG PAY.SEPAY.VN */}
            {showCardOption ? (
              <div style={{ marginBottom: 24 }}>
                <div style={{ fontSize: 15.5, color: "#475569", fontWeight: 700, marginBottom: 10 }}>
                  Chọn hình thức thanh toán
                </div>
                <div style={{ border: "1px solid #cbd5e1", borderRadius: 12, overflow: "hidden" }}>
                  <label
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: "14px 18px",
                      cursor: "pointer",
                      borderBottom: "1px solid #e2e8f0",
                      background: paymentMethod === "vietqr" ? "#eff6ff" : "#ffffff",
                      fontWeight: 800,
                      fontSize: 16,
                    }}
                  >
                    <input
                      type="radio"
                      name="checkout-v36-method"
                      checked={paymentMethod === "vietqr"}
                      onChange={() => setPaymentMethod("vietqr")}
                    />
                    <span>Quét mã QR Code — Chuyển khoản ngân hàng</span>
                  </label>
                  <label
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: "14px 18px",
                      cursor: "pointer",
                      background: paymentMethod === "card" ? "#eff6ff" : "#ffffff",
                      fontWeight: 700,
                      fontSize: 16,
                    }}
                  >
                    <input
                      type="radio"
                      name="checkout-v36-method"
                      checked={paymentMethod === "card"}
                      onChange={() => setPaymentMethod("card")}
                    />
                    <span>Thẻ tín dụng / Ghi nợ quốc tế (Visa / Mastercard / JCB)</span>
                  </label>
                </div>
              </div>
            ) : null}

            {!showCardOption || paymentMethod === "vietqr" ? (
              <>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(min(260px, 100%), 1fr))",
                    gap: "clamp(18px, 4vw, 36px)",
                    alignItems: "center",
                    minWidth: 0,
                  }}
                >
                  {/* Cột trái: Ảnh QR qronly sắc nét không dính chữ nhỏ li ti + Nút Tải ảnh QR */}
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
                    <div
                      style={{
                        padding: 16,
                        borderRadius: 16,
                        border: "1.5px solid #e2e8f0",
                        background: "#ffffff",
                        boxShadow: "0 4px 16px rgba(15,23,42,0.05)",
                      }}
                    >
                      {activeQrUrl ? (
                        <img
                          src={activeQrUrl}
                          alt={`Mã VietQR chính thức đơn ${data.orderCode}`}
                          width={296}
                          style={{
                            width: 296,
                            maxWidth: "100%",
                            height: "auto",
                            objectFit: "contain",
                            display: "block",
                            borderRadius: 8,
                          }}
                          onError={() => setQrStep((prev) => (prev === 0 ? 1 : 2))}
                        />
                      ) : (
                        <RedVVietQrOverlay
                          value={`${data.bank.bankSlug}|${data.bank.accountNumber}|${data.amountVnd}|${data.orderCode}`}
                          size={260}
                          alt={`Mã QR đơn ${data.orderCode}`}
                        />
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={downloadQrImage}
                      style={{
                        border: "1.5px solid #cbd5e1",
                        background: "#ffffff",
                        color: "#1d4ed8",
                        borderRadius: 10,
                        padding: "9px 20px",
                        fontSize: 15.5,
                        fontWeight: 800,
                        cursor: "pointer",
                      }}
                    >
                      ↓ Tải ảnh QR
                    </button>
                  </div>

                  {/* Cột phải: Bảng Thông tin thanh toán chữ TO RÕ 18px–23px */}
                  <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                    <h2 style={{ margin: "0 0 4px", fontSize: xl ? 22 : 20, fontWeight: 900, color: "#0f172a" }}>
                      Thông tin thanh toán
                    </h2>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "minmax(96px, 136px) minmax(0, 1fr)",
                        gap: 12,
                        alignItems: "center",
                        paddingBottom: 12,
                        borderBottom: "1px solid #f1f5f9",
                      }}
                    >
                      <span style={{ fontSize: baseFs, color: "#64748b" }}>Ngân hàng</span>
                      <strong style={{ fontSize: valFs - 1, color: "#0f172a" }}>
                        {data.bank.bankName || data.bank.bankSlug}
                      </strong>
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "minmax(96px, 136px) minmax(0, 1fr)",
                        gap: 12,
                        alignItems: "center",
                        paddingBottom: 12,
                        borderBottom: "1px solid #f1f5f9",
                      }}
                    >
                      <span style={{ fontSize: baseFs, color: "#64748b" }}>Số tài khoản</span>
                      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
                        <strong
                          style={{
                            fontSize: valFs,
                            color: "#0f172a",
                            fontVariantNumeric: "tabular-nums",
                            letterSpacing: "0.02em",
                          }}
                        >
                          {data.bank.accountNumber}
                        </strong>
                        <button
                          type="button"
                          onClick={() => copyField(data.bank.accountNumber, "acc", "Số tài khoản")}
                          style={{
                            border: "1px solid #cbd5e1",
                            background: copiedKey === "acc" ? "#ecfdf5" : "#f8fafc",
                            color: copiedKey === "acc" ? "#047857" : "#1e293b",
                            borderRadius: 8,
                            padding: "6px 12px",
                            fontSize: 14,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          {copiedKey === "acc" ? "✓ Đã chép" : "Sao chép"}
                        </button>
                      </div>
                    </div>

                    {showHolderRow ? (
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "minmax(96px, 136px) minmax(0, 1fr)",
                          gap: 12,
                          alignItems: "center",
                          paddingBottom: 12,
                          borderBottom: "1px solid #f1f5f9",
                        }}
                      >
                        <span style={{ fontSize: baseFs, color: "#64748b" }}>Thụ hưởng</span>
                        <strong style={{ fontSize: valFs - 1, color: "#0f172a" }}>{data.bank.accountHolder}</strong>
                      </div>
                    ) : null}

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "minmax(96px, 136px) minmax(0, 1fr)",
                        gap: 12,
                        alignItems: "center",
                        paddingBottom: 12,
                        borderBottom: "1px solid #f1f5f9",
                      }}
                    >
                      <span style={{ fontSize: baseFs, color: "#64748b" }}>Nội dung CK</span>
                      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
                        <strong
                          style={{
                            fontSize: valFs,
                            color: "#1d4ed8",
                            background: "#eff6ff",
                            border: "1px solid #bfdbfe",
                            padding: "4px 12px",
                            borderRadius: 8,
                            fontVariantNumeric: "tabular-nums",
                            letterSpacing: "0.03em",
                          }}
                        >
                          {data.orderCode}
                        </strong>
                        <button
                          type="button"
                          onClick={() => copyField(data.orderCode, "memo", "Nội dung chuyển khoản")}
                          style={{
                            border: "1px solid #cbd5e1",
                            background: copiedKey === "memo" ? "#ecfdf5" : "#f8fafc",
                            color: copiedKey === "memo" ? "#047857" : "#1e293b",
                            borderRadius: 8,
                            padding: "6px 12px",
                            fontSize: 14,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          {copiedKey === "memo" ? "✓ Đã chép" : "Sao chép"}
                        </button>
                      </div>
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "minmax(96px, 136px) minmax(0, 1fr)",
                        gap: 12,
                        alignItems: "center",
                      }}
                    >
                      <span style={{ fontSize: baseFs, color: "#64748b" }}>Số tiền</span>
                      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
                        <strong style={{ fontSize: amountFs, fontWeight: 900, color: "#1d4ed8" }}>
                          {fmtVnd(data.amountVnd)}
                        </strong>
                        <button
                          type="button"
                          onClick={() => copyField(String(data.amountVnd), "amt", "Số tiền")}
                          style={{
                            border: "1px solid #cbd5e1",
                            background: copiedKey === "amt" ? "#ecfdf5" : "#f8fafc",
                            color: copiedKey === "amt" ? "#047857" : "#1e293b",
                            borderRadius: 8,
                            padding: "6px 12px",
                            fontSize: 14,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          {copiedKey === "amt" ? "✓ Đã chép" : "Sao chép"}
                        </button>
                      </div>
                    </div>

                    <div
                      style={{
                        marginTop: 4,
                        padding: "12px 16px",
                        borderRadius: 10,
                        background: "#f1f5f9",
                        color: "#334155",
                        fontSize: baseFs - 1,
                        fontWeight: 600,
                      }}
                    >
                      📱 {ui.qrScanHintText || "Dùng ứng dụng ngân hàng quét mã QR để chuyển khoản"}
                    </div>
                  </div>
                </div>

                {/* Thanh lưu ý màu xanh dịu cuối khung chuẩn Hình số 2 */}
                <div
                  style={{
                    marginTop: 24,
                    padding: "14px 18px",
                    borderRadius: 12,
                    background: "#eff6ff",
                    border: "1px solid #bfdbfe",
                    color: "#1e40af",
                    fontSize: baseFs - 0.5,
                    lineHeight: 1.55,
                  }}
                >
                  ⓘ <b>Nội dung chuyển khoản bắt buộc: {data.orderCode}.</b>{" "}
                  {ui.keepContentNotice ||
                    "Vui lòng giữ nguyên nội dung chuyển khoản để hệ thống tự động xác nhận ngay sau vài giây."}
                </div>
              </>
            ) : data.sepayPgForm?.enabled ? (
              <div
                style={{
                  padding: 22,
                  borderRadius: 14,
                  background: "#f8fafc",
                  border: "1px solid #cbd5e1",
                  display: "flex",
                  flexDirection: "column",
                  gap: 14,
                }}
              >
                <div style={{ fontSize: baseFs, color: "#0f172a" }}>
                  Thanh toán thẻ quốc tế Visa / Mastercard / JCB cho đơn <b>#{data.orderCode}</b> ({fmtVnd(data.amountVnd)}).
                </div>
                <form action={data.sepayPgForm.actionUrl} method="POST">
                  {Object.entries(data.sepayPgForm.fields).map(([k, v]) => (
                    <input key={k} type="hidden" name={k} value={v} />
                  ))}
                  <button type="submit" className="primary" style={{ padding: "12px 22px", fontSize: 16, fontWeight: 800 }}>
                    Tiếp tục thanh toán Thẻ →
                  </button>
                </form>
              </div>
            ) : null}

            {ui.supportContactText ? (
              <div style={{ marginTop: 16, fontSize: 15, color: "#475569", textAlign: "center" }}>
                {ui.supportContactText}
              </div>
            ) : null}

            {ui.showPrintAndBackButtons ? (
              <div
                style={{
                  marginTop: 22,
                  paddingTop: 16,
                  borderTop: "1px solid #e2e8f0",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <button
                  type="button"
                  onClick={() => onNavigate("/")}
                  style={{
                    border: 0,
                    background: "transparent",
                    color: "#334155",
                    fontSize: 15.5,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  &lt; Quay lại Mặt tiền
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  style={{
                    border: "1px solid #cbd5e1",
                    background: "#ffffff",
                    color: "#334155",
                    borderRadius: 8,
                    padding: "7px 16px",
                    fontSize: 15,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  🖨️ In đơn hàng
                </button>
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
    </main>
  );
}

// ==============================================================================
// HỘP THOẠI BƯỚC 1 NHẬP EMAIL NHANH -> TỰ MỞ SANG TRANG RIÊNG /thanh-toan/:orderCode
// ==============================================================================
export function ShowroomQuickCheckoutModalV34({
  target,
  accessCode,
  sessionToken,
  onClose,
  onEmailEntered,
  onUnlocked,
  preferInlineQr = false,
}: {
  target: V34CheckoutTarget;
  accessCode?: string;
  sessionToken?: string;
  onClose: () => void;
  onEmailEntered?: (email: string) => void;
  onUnlocked: (claimedSessionToken: string | null, courseId: number) => void;
  preferInlineQr?: boolean;
}) {
  useEscapeDismiss(true, onClose);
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
  const [inlineOrderCode, setInlineOrderCode] = useState<string | null>(null);

  const uiConfigQuery = useQuery({
    queryKey: ["showroom-ui-config-v35"],
    queryFn: async () => {
      const r = await fetch("/api/showroom/ui-config");
      if (!r.ok) return null;
      return (await r.json()) as { checkoutUi?: CheckoutUiClientV36 };
    },
    staleTime: 30_000,
  });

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
          placeShowroomOrder: (args: Record<string, unknown>) => Promise<{
            orderId: number;
            orderCode: string;
            amountVnd: number;
            claimToken: string;
          }>;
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
    onSuccess: (res) => {
      const usedEm = email.trim().toLowerCase();
      if (usedEm) onEmailEntered?.(usedEm);
      saveOrderClaimTokenLocalV36(res.orderCode, res.claimToken);

      const useDedicatedPage =
        !preferInlineQr && uiConfigQuery.data?.checkoutUi?.openDedicatedPage !== false;
      if (useDedicatedPage) {
        const nextUrl = `/thanh-toan/${encodeURIComponent(res.orderCode)}`;
        onClose();
        try {
          window.history.pushState({}, "", nextUrl);
          window.dispatchEvent(new PopStateEvent("popstate"));
          window.scrollTo({ top: 0 });
        } catch {
          window.location.assign(nextUrl);
        }
      } else {
        setInlineOrderCode(res.orderCode);
      }
    },
    onError: (err) => toast.fromError(err, "Chưa tạo được đơn thanh toán"),
  });

  if (inlineOrderCode) {
    return (
      <div className="showroom-overlay" role="dialog" aria-modal="true" onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 2250, background: "rgba(15, 23, 42, 0.66)", display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "16px 12px 32px", overflowY: "auto" }}>
        <div
          className="showroom-modal"
          style={{ width: "min(960px, 100%)", padding: 0, background: "#f8fafc" }}
          onClick={(e) => e.stopPropagation()}
        >
          <DedicatedOrderCheckoutPageV36
            orderCode={inlineOrderCode}
            sessionTokenProp={sessionToken}
            onNavigate={() => onClose()}
            onUnlockedSession={(tok, cid) => {
              onClose();
              onUnlocked(tok, cid);
            }}
          />
        </div>
      </div>
    );
  }

  const quote = quoteQuery.data as
    | {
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
  const basePrice = quote?.basePriceVnd ?? target.basePriceVnd;
  const totalDiscount =
    (quote?.priorEnrollmentDeductionVnd ?? quote?.priorPaidDeductionVnd ?? 0) +
    (quote?.tripwireDiscountVnd ?? quote?.tripwireCreditDiscountVnd ?? 0) +
    (quote?.promoDiscountVnd ?? 0);
  const finalAmount = quote?.finalAmountVnd ?? target.basePriceVnd;

  return (
    <div className="showroom-overlay" role="dialog" aria-modal="true" onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 2250, background: "rgba(15, 23, 42, 0.66)", display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "16px 12px 32px", overflowY: "auto" }}>
      <div
        className="showroom-modal"
        style={{
          width: "min(580px, 100%)",
          maxWidth: "100%",
          boxSizing: "border-box",
          overflowWrap: "anywhere",
          background: "#ffffff",
          color: "#0f172a",
          padding: "clamp(18px, 4vw, 26px) clamp(16px, 4vw, 28px)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
          <div>
            <small style={{ fontWeight: 800, color: "#2563eb", fontSize: 12.5, letterSpacing: "0.04em" }}>
              ĐẶT GÓI HỌC &amp; MỞ KHÓA TỰ ĐỘNG QUA VIETQR
            </small>
            <h2 style={{ margin: "4px 0 0", fontSize: 20, fontWeight: 900, lineHeight: 1.35, color: "#0f172a" }}>
              {target.title}
            </h2>
          </div>
          <button type="button" className="secondary" onClick={onClose} style={{ fontSize: 14 }}>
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
            <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14.5 }}>
              <b style={{ color: "#0f172a" }}>
                Email nhận gói học &amp; biên lai <span style={{ color: "#dc2626" }}>*</span>
              </b>
              <input
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  writeCachedEmail(e.target.value);
                }}
                placeholder="VD: hocsinh@gmail.com"
                style={{
                  fontSize: 15.5,
                  padding: "10px 12px",
                  borderColor: email && !emailValid ? "#dc2626" : "#cbd5e1",
                  background: "#f8fafc",
                  color: "#0f172a",
                }}
              />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14.5 }}>
              <b style={{ color: "#334155" }}>Họ và tên (tùy chọn)</b>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Để trống tự lấy theo email"
                style={{ fontSize: 15.5, padding: "10px 12px", background: "#f8fafc", color: "#0f172a", borderColor: "#cbd5e1" }}
              />
            </label>
          </div>
        ) : null}

        {isDuo ? (
          <div
            style={{
              background: "#ecfdf5",
              border: "1px solid #a7f3d0",
              padding: 14,
              borderRadius: 14,
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <strong style={{ fontSize: 14, color: "#047857" }}>
              Tài khoản độc lập thứ 2 cho bạn cùng học:
            </strong>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 8 }}>
              <input
                type="email"
                value={partnerEmail}
                onChange={(e) => setPartnerEmail(e.target.value)}
                placeholder="Email bạn cùng học *"
                style={{ fontSize: 15, padding: "9px 12px", background: "#ffffff", color: "#0f172a" }}
              />
              <input
                value={partnerName}
                onChange={(e) => setPartnerName(e.target.value)}
                placeholder="Tên bạn cùng học"
                style={{ fontSize: 15, padding: "9px 12px", background: "#ffffff", color: "#0f172a" }}
              />
            </div>
          </div>
        ) : null}

        <div style={{ display: "flex", gap: 8 }}>
          <input
            value={promoDraft}
            onChange={(e) => setPromoDraft(e.target.value.toUpperCase())}
            placeholder="Mã ưu đãi (nếu có)"
            style={{ flex: 1, fontSize: 15, padding: "9px 12px", background: "#f8fafc", color: "#0f172a" }}
          />
          <button
            type="button"
            className="secondary"
            style={{ fontSize: 14.5 }}
            onClick={() => setAppliedPromo(promoDraft.trim().toUpperCase())}
          >
            Áp dụng
          </button>
        </div>
        {quote?.promoMessage || quote?.promoError ? (
          <small style={{ fontSize: 13.5, color: quote.promoDiscountVnd > 0 ? "#15803d" : "#b45309", fontWeight: 700 }}>
            {quote.promoMessage || quote.promoError}
          </small>
        ) : null}

        <div
          style={{
            background: "#f8fafc",
            border: "1px solid #e2e8f0",
            padding: "14px 18px",
            borderRadius: 14,
            fontSize: 15.5,
            display: "flex",
            flexDirection: "column",
            gap: 8,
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
              fontSize: 19,
              fontWeight: 900,
              paddingTop: 8,
              borderTop: "1px solid #e2e8f0",
            }}
          >
            <span>Tổng thanh toán:</span>
            <span style={{ color: "#1d4ed8" }}>{fmtVnd(finalAmount)}</span>
          </div>
        </div>

        <PersonalDataConsentCheckbox checked={consent} onChange={setConsent} />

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
            padding: "14px 20px",
            fontSize: 16,
            fontWeight: 800,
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
          {createMut.isPending ? "Đang chuyển sang trang thanh toán…" : `Tiếp tục tới Trang Thanh Toán QR (${fmtVnd(finalAmount)}) →`}
        </button>
      </div>
    </div>
  );
}

// ==============================================================================
// V4.3: KHUNG THANH TOÁN VIETQR LOGO ĐỎ NHÚNG TRỰC TIẾP TRONG PHÒNG KHÓA HỌC & TRÊN LỚP
// (0 nút Thẻ SePay lỗi đầu khung · 0 màn đòi nhập mã HT-****** · Tự mở thẳng Focus Mode)
// ==============================================================================
export function InlineClassroomVietQrPanelV43({
  courseId,
  courseTitle,
  priceVnd,
  originalPriceVnd,
  returningDiscountPct,
  duoPriceVnd = 0,
  gradeHint = "12",
  bankConfigured,
  accessCode,
  sessionToken,
  onSession,
  onUnlockedCourse,
}: {
  courseId: number;
  courseTitle: string;
  priceVnd: number;
  originalPriceVnd?: number;
  returningDiscountPct?: number;
  duoPriceVnd?: number;
  gradeHint?: string;
  bankConfigured: boolean;
  accessCode?: string;
  sessionToken?: string;
  onSession: (token: string) => void;
  onUnlockedCourse?: (courseId: number) => void;
}) {
  const queryClient = useQueryClient();
  const compliance = usePublicComplianceConfig();
  const loggedIn = Boolean(accessCode || sessionToken);
  const [name, setName] = useState("");
  const [email, setEmail] = useState(() => readCachedEmail());
  const [grade, setGrade] = useState(() => {
    const m = String(gradeHint || "").match(/10|11|12/);
    return m?.[0] ?? "12";
  });
  const [promoDraft, setPromoDraft] = useState("");
  const [appliedPromo, setAppliedPromo] = useState("");
  const [isDuo, setIsDuo] = useState(false);
  const [partnerEmail, setPartnerEmail] = useState("");
  const [partnerName, setPartnerName] = useState("");
  const [consent, setConsent] = useState(false);
  const [reviewNoticed, setReviewNoticed] = useState(false);
  const [activeOrderCode, setActiveOrderCode] = useState<string | null>(null);
  const duoEligible = Number(duoPriceVnd ?? 0) > 0;

  const courseSalesDisabled =
    (compliance.data?.commerceMode ?? "review") === "hidden" ||
    compliance.data?.enableCourseSales === false;

  const quoteQuery = useQuery({
    queryKey: [
      "classroom-inline-quote-v43",
      courseId,
      isDuo && duoEligible,
      email.trim().toLowerCase(),
      appliedPromo,
      accessCode ?? "",
      sessionToken ?? "",
    ],
    queryFn: () =>
      api.previewShowroomOrder({
        targetKind: "course",
        targetId: courseId,
        tier: "advanced",
        orderPurpose: "new_purchase",
        isDuo: isDuo && duoEligible,
        buyerEmail: email.trim() || undefined,
        promoCode: appliedPromo || undefined,
        accessCode,
        sessionToken,
      }),
    enabled: bankConfigured && !courseSalesDisabled && !activeOrderCode,
  });

  const deriveCleanName = (rawName: string, rawEm: string) => {
    const t = rawName.trim();
    if (t.length >= 2) return t;
    const p = rawEm.trim().split("@")[0]?.replace(/[._-]+/g, " ").trim() ?? "";
    return p.length >= 2 ? p.slice(0, 60) : "Học viên";
  };

  const createOrderMut = useMutation({
    mutationFn: () =>
      (
        api as unknown as {
          placeShowroomOrder: (args: Record<string, unknown>) => Promise<{
            orderId: number;
            orderCode: string;
            amountVnd: number;
            claimToken: string;
          }>;
        }
      ).placeShowroomOrder({
        targetKind: "course",
        targetId: courseId,
        tier: "advanced",
        orderPurpose: "new_purchase",
        isDuo: isDuo && duoEligible,
        learnerName: deriveCleanName(name, email),
        learnerEmail: email.trim() || undefined,
        buyerGrade: grade,
        partnerName: isDuo && duoEligible ? deriveCleanName(partnerName, partnerEmail) : undefined,
        partnerEmail: isDuo && duoEligible ? partnerEmail.trim() : undefined,
        promoCode: appliedPromo || undefined,
        accessCode,
        sessionToken,
      }),
    onSuccess: (res) => {
      if (email.trim()) writeCachedEmail(email.trim());
      saveOrderClaimTokenLocalV36(res.orderCode, res.claimToken);
      setActiveOrderCode(res.orderCode);
    },
    onError: (err) => toast.fromError(err, "Chưa tạo được mã VietQR thanh toán"),
  });

  if (courseSalesDisabled) return null;

  if (!bankConfigured) {
    return (
      <div className="order-panel buy-panel" style={{ maxWidth: "100%", boxSizing: "border-box", overflowWrap: "anywhere" }}>
        <h2>Đăng ký mở khóa học</h2>
        <p>
          Khóa học này hiện chưa bật thanh toán tự động trên web — em liên hệ Đội ngũ Học Gì Học Đi qua email ở chân trang để được hỗ trợ mở khóa nhé.
        </p>
      </div>
    );
  }

  if (activeOrderCode) {
    return (
      <div style={{ maxWidth: "100%", minWidth: 0, boxSizing: "border-box" }}>
        <DedicatedOrderCheckoutPageV36
          orderCode={activeOrderCode}
          embeddedCompact
          sessionTokenProp={sessionToken}
          onNavigate={() => setActiveOrderCode(null)}
          onUnlockedSession={async (tok, unlockedCid) => {
            if (tok && tok !== sessionToken) {
              onSession(tok);
            }
            await invalidateAllEnrollmentAndClassroomQueriesV43(
              queryClient,
              activeOrderCode,
              unlockedCid || courseId,
            );
            onUnlockedCourse?.(unlockedCid || courseId);
          }}
        />
      </div>
    );
  }

  const quote = quoteQuery.data as
    | {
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
  const duoPartnerValid = !(isDuo && duoEligible) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(partnerEmail.trim());
  const basePrice = quote?.basePriceVnd ?? originalPriceVnd ?? priceVnd;
  const finalAmount = quote?.finalAmountVnd ?? priceVnd;
  const totalDiscount = Math.max(
    0,
    (quote
      ? (quote.priorEnrollmentDeductionVnd ?? quote.priorPaidDeductionVnd ?? 0) +
        (quote.tripwireDiscountVnd ?? quote.tripwireCreditDiscountVnd ?? 0) +
        (quote.promoDiscountVnd ?? 0)
      : (originalPriceVnd && originalPriceVnd > priceVnd ? originalPriceVnd - priceVnd : 0)),
  );

  return (
    <section
      aria-label="Đăng ký & mở khóa tự động qua VietQR"
      style={{
        background: "#ffffff",
        border: "1.5px solid #cbd5e1",
        borderRadius: 16,
        padding: "clamp(16px, 4vw, 24px)",
        boxShadow: "0 6px 22px rgba(15,23,42,0.05)",
        display: "grid",
        gap: 14,
        maxWidth: "100%",
        minWidth: 0,
        boxSizing: "border-box",
        overflowWrap: "anywhere",
      }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
        <div style={{ flex: "1 1 min(260px, 100%)", minWidth: 0 }}>
          <span
            style={{
              display: "inline-block",
              fontSize: 11.5,
              fontWeight: 800,
              letterSpacing: "0.04em",
              color: "#be123c",
              background: "#ffe4e6",
              padding: "3px 9px",
              borderRadius: 999,
              marginBottom: 6,
            }}
          >
            VIETQR TỰ ĐỘNG · MỞ THẲNG PHÒNG HỌC SAU ~3 GIÂY
          </span>
          <h2 style={{ margin: 0, fontSize: "clamp(18px, 4.4vw, 21px)", fontWeight: 900, color: "#0f172a", lineHeight: 1.35 }}>
            Đăng ký trọn bộ: {courseTitle}
          </h2>
        </div>

        <div style={{ textAlign: "right" }}>
          {totalDiscount > 0 && basePrice > finalAmount ? (
            <div style={{ fontSize: 13.5, color: "#64748b", textDecoration: "line-through" }}>
              {fmtVnd(basePrice)}
            </div>
          ) : null}
          <div style={{ fontSize: "clamp(20px, 5vw, 24px)", fontWeight: 900, color: "#0b6b4f" }}>
            {fmtVnd(finalAmount)}
          </div>
          {returningDiscountPct && returningDiscountPct > 0 ? (
            <span style={{ fontSize: 11.5, fontWeight: 800, color: "#166534", background: "#dcfce7", padding: "2px 8px", borderRadius: 999 }}>
              Ưu đãi học viên cũ -{returningDiscountPct}%
            </span>
          ) : null}
        </div>
      </div>

      <p style={{ margin: 0, fontSize: 14, color: "#475569", lineHeight: 1.5 }}>
        Quét mã <b>VietQR chính thức</b> bằng ứng dụng ngân hàng — hệ thống tự động đối soát qua SePay, mở thẳng Phòng học Focus Mode trên tài khoản của em (không cần nhập lại mã kích hoạt thủ công) và gửi biên lai về Gmail.
      </p>

      {loggedIn ? (
        <div
          style={{
            padding: "10px 14px",
            borderRadius: 11,
            background: "#f0fdf4",
            border: "1px solid #86efac",
            color: "#166534",
            fontSize: 13.5,
            fontWeight: 700,
          }}
        >
          ✓ Đang gắn trực tiếp với tài khoản học sinh đang đăng nhập của em — thanh toán xong khóa học tự mở ngay lập tức.
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: 12 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 14, minWidth: 0 }}>
            <b style={{ color: "#0f172a" }}>
              Email nhận khóa học &amp; biên lai <span style={{ color: "#dc2626" }}>*</span>
            </b>
            <input
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                writeCachedEmail(e.target.value);
              }}
              placeholder="VD: hocsinh@gmail.com"
              style={{
                fontSize: 16,
                padding: "10px 12px",
                borderRadius: 10,
                border: `1px solid ${email && !emailValid ? "#dc2626" : "#cbd5e1"}`,
                background: "#f8fafc",
                color: "#0f172a",
                maxWidth: "100%",
                boxSizing: "border-box",
              }}
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 14, minWidth: 0 }}>
            <b style={{ color: "#334155" }}>Họ và tên học sinh</b>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Để trống tự lấy theo email"
              style={{
                fontSize: 16,
                padding: "10px 12px",
                borderRadius: 10,
                border: "1px solid #cbd5e1",
                background: "#f8fafc",
                color: "#0f172a",
                maxWidth: "100%",
                boxSizing: "border-box",
              }}
            />
          </label>
          <div style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 14 }}>
            <b style={{ color: "#334155" }}>Khối lớp đang học</b>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {(["10", "11", "12"] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  className={grade === g ? "primary" : "secondary"}
                  style={{ padding: "7px 13px", fontSize: 13.5, fontWeight: 700 }}
                  onClick={() => setGrade(g)}
                >
                  Lớp {g}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {duoEligible ? (
        <div style={{ padding: "12px 14px", borderRadius: 12, background: isDuo ? "#f0fdf4" : "#f8fafc", border: `1.5px solid ${isDuo ? "#16a34a" : "#cbd5e1"}`, display: "grid", gap: 10 }}>
          <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, cursor: "pointer", flexWrap: "wrap" }}>
            <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 800, color: "#0f172a" }}>
              <input type="checkbox" checked={isDuo} onChange={(e) => setIsDuo(e.target.checked)} />
              👯 Chế độ &ldquo;Đôi bạn cùng bàn&rdquo; — Mua chung 2 bạn tiết kiệm ~16%
            </span>
            <span style={{ fontSize: 13.5, fontWeight: 900, color: "#15803d" }}>
              {fmtVnd(Number(duoPriceVnd))} / 2 tài khoản ({fmtVnd(Math.round(Number(duoPriceVnd) / 2))}/bạn)
            </span>
          </label>
          {isDuo ? (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(210px, 100%), 1fr))", gap: 10 }}>
              <input
                type="email"
                value={partnerEmail}
                onChange={(e) => setPartnerEmail(e.target.value)}
                placeholder="Email bạn học cùng mở khóa *"
                style={{ fontSize: 15, padding: "9px 12px", borderRadius: 10, border: `1px solid ${partnerEmail && !duoPartnerValid ? "#dc2626" : "#86efac"}`, background: "#fff" }}
              />
              <input
                value={partnerName}
                onChange={(e) => setPartnerName(e.target.value)}
                placeholder="Tên bạn cùng bàn (tùy chọn)"
                style={{ fontSize: 15, padding: "9px 12px", borderRadius: 10, border: "1px solid #cbd5e1", background: "#fff" }}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input
          value={promoDraft}
          onChange={(e) => setPromoDraft(e.target.value.toUpperCase())}
          placeholder="Mã ưu đãi / Mã thầy cô (nếu có)"
          style={{
            flex: "1 1 180px",
            minWidth: 0,
            fontSize: 15,
            padding: "9px 12px",
            borderRadius: 10,
            border: "1px solid #cbd5e1",
            background: "#f8fafc",
            color: "#0f172a",
          }}
        />
        <button
          type="button"
          className="secondary"
          style={{ fontSize: 14, fontWeight: 700 }}
          onClick={() => setAppliedPromo(promoDraft.trim().toUpperCase())}
        >
          Áp dụng
        </button>
      </div>
      {quote?.promoMessage || quote?.promoError ? (
        <small style={{ fontSize: 13.5, color: quote.promoDiscountVnd > 0 ? "#15803d" : "#b45309", fontWeight: 700 }}>
          {quote.promoMessage || quote.promoError}
        </small>
      ) : null}

      <PersonalDataConsentCheckbox
        id={`v43-inline-vietqr-consent-${courseId}`}
        checked={consent}
        onChange={(next) => {
          setConsent(next);
          if (!next) setReviewNoticed(false);
        }}
      />

      {reviewNoticed ? (
        <div className="compliance-review-alert" role="status">
          {compliance.data?.reviewBlockMessage || REVIEW_BLOCK_FALLBACK_MESSAGE}
        </div>
      ) : null}

      <button
        type="button"
        className="primary"
        disabled={!consent || !emailValid || !duoPartnerValid || createOrderMut.isPending}
        style={{
          width: "100%",
          padding: "13px 18px",
          fontSize: 15.5,
          fontWeight: 800,
          justifyContent: "center",
          opacity: !consent || !emailValid || !duoPartnerValid ? 0.6 : 1,
        }}
        onClick={() => {
          if (isReviewMode) {
            setReviewNoticed(true);
            return;
          }
          createOrderMut.mutate();
        }}
      >
        {createOrderMut.isPending
          ? "Đang tạo mã VietQR chính thức…"
          : `Hiện mã VietQR chuyển khoản (${fmtVnd(finalAmount)}) →`}
      </button>
    </section>
  );
}

// ==============================================================================
// THẺ ĐÈN LED ĐỒ HỌA CHO KHÓA BÍ MẬT (KHÔNG Ô NHẬP TRỐNG, KHÔNG DÀI DÒNG CHỮ NGHĨA!)
// ==============================================================================
function VisualKeyLampBadgeV36({
  title,
  hasKey,
  maskedPreview,
  placeholder,
  onSaveNewKey,
  onClearKey,
}: {
  title: string;
  hasKey: boolean;
  maskedPreview: string;
  placeholder: string;
  onSaveNewKey: (val: string) => Promise<void>;
  onClearKey?: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  if (!editing && hasKey) {
    return (
      <div
        style={{
          padding: "12px 16px",
          borderRadius: 14,
          background: "#ecfdf5",
          border: "2px solid #10b981",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span
            aria-hidden="true"
            style={{
              width: 13,
              height: 13,
              borderRadius: 999,
              background: "#10b981",
              boxShadow: "0 0 0 4px rgba(16,185,129,0.24)",
              display: "inline-block",
            }}
          />
          <strong style={{ fontSize: 14, color: "#065f46" }}>{title}</strong>
          <span
            style={{
              background: "#ffffff",
              border: "1px solid #6ee7b7",
              color: "#047857",
              padding: "3px 10px",
              borderRadius: 999,
              fontFamily: "monospace",
              fontSize: 13.5,
              fontWeight: 800,
            }}
          >
            🔒 {maskedPreview}
          </span>
          <span
            style={{
              background: "#10b981",
              color: "#ffffff",
              padding: "2px 9px",
              borderRadius: 999,
              fontSize: 11.5,
              fontWeight: 900,
            }}
          >
            ĐANG CHẠY
          </span>
        </div>

        <div style={{ display: "flex", gap: 6 }}>
          <button
            type="button"
            className="secondary"
            style={{ fontSize: 12.5, padding: "5px 11px", background: "#ffffff" }}
            onClick={() => {
              setDraft("");
              setEditing(true);
            }}
          >
            🔄 Đổi khóa
          </button>
          {onClearKey ? (
            <button
              type="button"
              className="secondary"
              style={{ fontSize: 12.5, padding: "5px 9px", color: "#dc2626", background: "#ffffff" }}
              disabled={busy}
              onClick={async () => {
                if (!window.confirm(`Xóa khóa "${title}" đang lưu?`)) return;
                setBusy(true);
                try {
                  await onClearKey();
                } finally {
                  setBusy(false);
                }
              }}
            >
              ✕
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  if (!editing && !hasKey) {
    return (
      <div
        style={{
          padding: "12px 16px",
          borderRadius: 14,
          background: "#fffbeb",
          border: "1.5px dashed #f59e0b",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span
            aria-hidden="true"
            style={{
              width: 12,
              height: 12,
              borderRadius: 999,
              background: "#94a3b8",
              display: "inline-block",
            }}
          />
          <strong style={{ fontSize: 14, color: "#78350f" }}>{title}</strong>
          <span
            style={{
              background: "#fef3c7",
              color: "#b45309",
              padding: "2px 9px",
              borderRadius: 999,
              fontSize: 11.5,
              fontWeight: 900,
            }}
          >
            CHƯA NHẬP
          </span>
        </div>

        <button
          type="button"
          className="primary"
          style={{ fontSize: 12.5, padding: "6px 13px" }}
          onClick={() => {
            setDraft("");
            setEditing(true);
          }}
        >
          + Nhập khóa
        </button>
      </div>
    );
  }

  return (
    <div
      style={{
        padding: "12px 16px",
        borderRadius: 14,
        background: "#eff6ff",
        border: "2px solid #2563eb",
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 8,
      }}
    >
      <strong style={{ fontSize: 13.5, color: "#1e3a8a" }}>{title}:</strong>
      <input
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={placeholder}
        style={{ flex: "1 1 220px", padding: "7px 11px", fontSize: 13.5, background: "#ffffff", color: "#0f172a" }}
        autoFocus
      />
      <button
        type="button"
        className="primary"
        disabled={busy || !draft.trim()}
        style={{ fontSize: 12.5, padding: "7px 14px" }}
        onClick={async () => {
          setBusy(true);
          try {
            await onSaveNewKey(draft.trim());
            setDraft("");
            setEditing(false);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "…" : "✓ Lưu"}
      </button>
      <button
        type="button"
        className="secondary"
        style={{ fontSize: 12.5, padding: "7px 11px" }}
        onClick={() => setEditing(false)}
      >
        Hủy
      </button>
    </div>
  );
}

// ==============================================================================
// TRUNG TÂM ĐIỀU KHIỂN ĐÈN LED SEPAY · TRANG /thanh-toan · GMAIL & NHẬT KÝ FORENSIC
// ==============================================================================
export function AdminSepayAndEmailControlCenterV36() {
  const queryClient = useQueryClient();
  const [checkoutDraft, setCheckoutDraft] = useState<CheckoutUiClientV36 | null>(null);
  const [pgMerchantDraft, setPgMerchantDraft] = useState("");
  const [gmailUserDraft, setGmailUserDraft] = useState("");
  const [fromNameDraft, setFromNameDraft] = useState("Học Gì Học Đi");
  const [fromEmailDraft, setFromEmailDraft] = useState("");
  const [bccDraft, setBccDraft] = useState("");
  const [subjectTplDraft, setSubjectTplDraft] = useState("");
  const [introTplDraft, setIntroTplDraft] = useState("");
  const [testEmailTarget, setTestEmailTarget] = useState("");
  const [manualMatchChoice, setManualMatchChoice] = useState<Record<number, string>>({});
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [testingMail, setTestingMail] = useState(false);

  const overviewQuery = useQuery({
    queryKey: ["owner-payment-email-overview-v36"],
    retry: false,
    queryFn: async () => {
      const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      let timedOut = false;
      const timerId = setTimeout(() => {
        timedOut = true;
        try {
          controller?.abort();
        } catch {}
      }, 15_000);
      try {
        const r = await fetch("/api/docx-shuffle/admin/cms/payment-email-overview", {
          credentials: "include",
          signal: controller?.signal,
          headers: { "x-requested-with": "XMLHttpRequest" },
        });
        if (!r.ok) throw new Error(`Không tải được cấu hình Thanh toán & Email (HTTP ${r.status})`);
        return (await r.json()) as {
          bank: {
            bankBin: string;
            bankName: string;
            accountNumber: string;
            accountHolder: string;
            configured: boolean;
          };
          sepay: {
            webhookAuthMode: "smart" | "strict" | "none";
            hasWebhookSecret: boolean;
            webhookSecretMasked: string;
            hasSepayApiToken: boolean;
            sepayApiTokenMasked: string;
            pgEnabled: boolean;
            pgMerchantId: string;
            hasPgSecret: boolean;
            pgSecretMasked: string;
            hasEinvoiceToken: boolean;
            einvoiceTokenMasked: string;
            lastWebhookAt: number;
            lastWebhookStatus: string;
            lastWebhookHttp: number;
          };
          checkoutUi: CheckoutUiClientV36;
          email: {
            enabled: boolean;
            isReady: boolean;
            provider: "auto" | "gmail_smtp" | "resend" | "brevo";
            fromName: string;
            fromEmail: string;
            replyToEmail: string;
            bccOwnerEmail: string;
            gmailUser: string;
            hasGmailAppPassword: boolean;
            gmailAppPasswordMasked: string;
            hasResendApiKey: boolean;
            resendApiKeyMasked: string;
            hasBrevoApiKey: boolean;
            brevoApiKeyMasked: string;
            receiptSubjectTpl: string;
            receiptIntroTpl: string;
            receiptFooterTpl: string;
          };
          forensicLogs: Array<{
            id: number;
            receivedAt: number;
            authScheme: string;
            authPreview: string;
            authOk: boolean;
            sepayTxId: string;
            gateway: string;
            accountNumber: string;
            transferType: string;
            amountVnd: number;
            rawContent: string;
            extractedOrderCode: string;
            matchStatus: string;
            note: string;
            httpStatus: number;
          }>;
          emailLogs: Array<{
            id: number;
            createdAt: number;
            toEmail: string;
            subject: string;
            provider: string;
            status: string;
            errorText: string;
          }>;
          pendingOrders: Array<{ orderCode: string; label: string; amountVnd: number }>;
        };
      } catch (err) {
        if (timedOut) {
          throw new Error("Tải Bảng Đèn Tín Hiệu Thanh Toán & Gmail quá 15 giây. Vui lòng bấm Thử lại.");
        }
        throw err;
      } finally {
        clearTimeout(timerId);
      }
    },
    refetchInterval: 10_000,
  });

  const d = overviewQuery.data;

  useEffect(() => {
    if (!d) return;
    if (!checkoutDraft) setCheckoutDraft(d.checkoutUi);
    if (!pgMerchantDraft && d.sepay.pgMerchantId) setPgMerchantDraft(d.sepay.pgMerchantId);
    if (!gmailUserDraft && d.email.gmailUser) setGmailUserDraft(d.email.gmailUser);
    if (!fromEmailDraft && d.email.fromEmail) setFromEmailDraft(d.email.fromEmail);
    if (!bccDraft && d.email.bccOwnerEmail) setBccDraft(d.email.bccOwnerEmail);
    if (d.email.fromName) setFromNameDraft(d.email.fromName);
    if (!subjectTplDraft && d.email.receiptSubjectTpl) setSubjectTplDraft(d.email.receiptSubjectTpl);
    if (!introTplDraft && d.email.receiptIntroTpl) setIntroTplDraft(d.email.receiptIntroTpl);
    if (!testEmailTarget && (d.email.bccOwnerEmail || d.email.gmailUser)) {
      setTestEmailTarget(d.email.bccOwnerEmail || d.email.gmailUser);
    }
  }, [d]);

  const postCms = async (endpoint: string, payload: Record<string, unknown>) => {
    const r = await fetch(`/api/docx-shuffle/admin/cms/${endpoint}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
      body: JSON.stringify(payload),
    });
    const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (!r.ok) throw new Error(String(j.error || `Lỗi ${r.status}`));
    await queryClient.invalidateQueries({ queryKey: ["owner-payment-email-overview-v36"] });
    await queryClient.invalidateQueries({ queryKey: ["showroom-ui-config-v35"] });
    return j;
  };

  if (overviewQuery.isError) {
    return (
      <div className="inline-empty" role="alert" style={{ padding: 18, borderColor: "rgba(220,38,38,0.35)" }}>
        <b>Không tải được Bảng Đèn Tín Hiệu Thanh Toán &amp; Gmail</b>
        <span>{String(overviewQuery.error)}</span>
        <button type="button" className="secondary" onClick={() => void overviewQuery.refetch()}>
          Thử lại
        </button>
      </div>
    );
  }

  if (!d || !checkoutDraft) {
    return <div style={{ padding: 16 }}>Đang tải Bảng Đèn Tín Hiệu Thanh Toán &amp; Gmail…</div>;
  }

  const webhookUrl = `${window.location.origin}/sepay-webhook`;
  const webhookHealthy = d.sepay.lastWebhookHttp === 200 || d.sepay.hasWebhookSecret || d.sepay.webhookAuthMode !== "strict";

  const toggleCheckoutFlag = async (patch: Partial<CheckoutUiClientV36>) => {
    const next = { ...checkoutDraft, ...patch };
    setCheckoutDraft(next);
    await postCms("save-sepay-secrets", { checkoutUi: next });
    toast.success("Đã áp dụng ngay lên trang thanh toán!");
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18, minWidth: 0, maxWidth: "100%" }}>
      {/* BẢNG 3 ĐÈN TÍN HIỆU TRỰC QUAN — NHÌN 1 GIÂY BIẾT NGAY ĐANG CHẠY HAY CHƯA */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(250px, 100%), 1fr))",
          gap: 12,
          minWidth: 0,
        }}
      >
        {/* ĐÈN 1: WEBHOOK SEPAY */}
        <div
          style={{
            padding: "14px 16px",
            borderRadius: 16,
            background: webhookHealthy ? "#ecfdf5" : "#fef2f2",
            border: webhookHealthy ? "2px solid #10b981" : "2px solid #ef4444",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 999,
                  background: webhookHealthy ? "#10b981" : "#ef4444",
                  boxShadow: webhookHealthy ? "0 0 0 4px rgba(16,185,129,0.25)" : "0 0 0 4px rgba(239,68,68,0.25)",
                }}
              />
              <strong style={{ fontSize: 15, color: "#0f172a" }}>Cổng Webhook SePay</strong>
            </div>
            <span
              style={{
                background: webhookHealthy ? "#10b981" : "#ef4444",
                color: "#ffffff",
                padding: "2px 10px",
                borderRadius: 999,
                fontSize: 11.5,
                fontWeight: 900,
              }}
            >
              {d.sepay.lastWebhookHttp === 200 ? "200 OK" : "SẴN SÀNG"}
            </span>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              className="secondary"
              style={{ fontSize: 12, padding: "5px 10px", background: "#ffffff" }}
              onClick={() => {
                navigator.clipboard.writeText(webhookUrl);
                toast.success(`Đã chép URL Webhook: ${webhookUrl}`);
              }}
            >
              📋 Chép URL Webhook
            </button>
            <button
              type="button"
              className="primary"
              disabled={testingWebhook}
              style={{ fontSize: 12, padding: "5px 11px", background: "#059669" }}
              onClick={async () => {
                setTestingWebhook(true);
                try {
                  const res = await postCms("test-webhook-loopback", {});
                  if (res.ok) toast.success("✅ Cổng /sepay-webhook phản hồi 200 OK chuẩn SePay!");
                  else toast.error(`Lỗi phản hồi HTTP ${String(res.httpStatus)}`);
                } finally {
                  setTestingWebhook(false);
                }
              }}
            >
              {testingWebhook ? "…" : "⚡ Bấm Test Webhook"}
            </button>
          </div>
        </div>

        {/* ĐÈN 2: TRANG THANH TOÁN RIÊNG /thanh-toan */}
        <div
          style={{
            padding: "14px 16px",
            borderRadius: 16,
            background: d.bank.configured ? "#ecfdf5" : "#fffbeb",
            border: d.bank.configured ? "2px solid #10b981" : "2px solid #f59e0b",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 999,
                  background: d.bank.configured ? "#10b981" : "#f59e0b",
                  boxShadow: "0 0 0 4px rgba(16,185,129,0.22)",
                }}
              />
              <strong style={{ fontSize: 15, color: "#0f172a" }}>Trang QR Riêng</strong>
            </div>
            <span
              style={{
                background: d.bank.configured ? "#10b981" : "#f59e0b",
                color: "#ffffff",
                padding: "2px 10px",
                borderRadius: 999,
                fontSize: 11.5,
                fontWeight: 900,
              }}
            >
              {d.bank.configured ? `${d.bank.bankName} · ${d.bank.accountNumber}` : "CHƯA CÓ STK"}
            </span>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <a
              href="/thanh-toan/DEMO"
              target="_blank"
              rel="noreferrer"
              style={{
                textDecoration: "none",
                background: "#2563eb",
                color: "#ffffff",
                padding: "6px 13px",
                borderRadius: 8,
                fontSize: 12.5,
                fontWeight: 800,
              }}
            >
              👁️ Mở xem thử Trang Thanh Toán Riêng →
            </a>
          </div>
        </div>

        {/* ĐÈN 3: GỬI GMAIL BIÊN LAI */}
        <div
          style={{
            padding: "14px 16px",
            borderRadius: 16,
            background: d.email.isReady ? "#ecfdf5" : "#fffbeb",
            border: d.email.isReady ? "2px solid #10b981" : "2px solid #f59e0b",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 999,
                  background: d.email.isReady ? "#10b981" : "#f59e0b",
                  boxShadow: d.email.isReady ? "0 0 0 4px rgba(16,185,129,0.22)" : "0 0 0 4px rgba(245,158,11,0.22)",
                }}
              />
              <strong style={{ fontSize: 15, color: "#0f172a" }}>Gửi Gmail Biên Lai</strong>
            </div>
            <span
              style={{
                background: d.email.isReady ? "#10b981" : "#f59e0b",
                color: "#ffffff",
                padding: "2px 10px",
                borderRadius: 999,
                fontSize: 11.5,
                fontWeight: 900,
              }}
            >
              {d.email.isReady ? "ĐANG CHẠY" : "CHƯA CÀI KHÓA"}
            </span>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <input
              type="email"
              value={testEmailTarget}
              onChange={(e) => setTestEmailTarget(e.target.value)}
              placeholder="Gmail nhận thử..."
              style={{ flex: 1, padding: "5px 9px", fontSize: 12.5, background: "#ffffff", color: "#0f172a" }}
            />
            <button
              type="button"
              className="primary"
              disabled={testingMail || !d.email.isReady}
              style={{ fontSize: 12, padding: "5px 11px" }}
              onClick={async () => {
                setTestingMail(true);
                try {
                  const res = await postCms("send-test-email", { toEmail: testEmailTarget });
                  toast.success(`✅ Đã gửi mail thật tới ${String(res.toEmail)}!`);
                } catch (err) {
                  toast.fromError(err, "Chưa gửi được mail thử");
                } finally {
                  setTestingMail(false);
                }
              }}
            >
              {testingMail ? "…" : "📨 Gửi thử"}
            </button>
          </div>
        </div>
      </div>

      {/* KHỐI A: CÔNG TẮC GIAO DIỆN TRANG THANH TOÁN (/thanh-toan/:orderCode) — ẨN THẺ, ẨN TÊN CÁ NHÂN, ĐỔI CHỮ & CỠ CHỮ */}
      <div
        style={{
          padding: 18,
          borderRadius: 16,
          border: "1.5px solid #cbd5e1",
          background: "var(--surface, #ffffff)",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <strong style={{ fontSize: 16, color: "#0f172a" }}>
          🎛️ Tùy Chỉnh Trang Thanh Toán Riêng (/thanh-toan/...) — Bấm 1 Chạm Đổi Ngay
        </strong>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(270px, 100%), 1fr))", gap: 10 }}>
          <label
            style={{
              padding: "11px 14px",
              borderRadius: 12,
              border: "1px solid #cbd5e1",
              background: checkoutDraft.openDedicatedPage ? "#ecfdf5" : "#f8fafc",
              display: "flex",
              alignItems: "center",
              gap: 10,
              cursor: "pointer",
              fontWeight: 800,
              fontSize: 13.5,
            }}
          >
            <input
              type="checkbox"
              checked={checkoutDraft.openDedicatedPage}
              onChange={(e) => toggleCheckoutFlag({ openDedicatedPage: e.target.checked })}
            />
            <span>Mở Trang thanh toán riêng toàn màn hình (thay cho Popup)</span>
          </label>

          <label
            style={{
              padding: "11px 14px",
              borderRadius: 12,
              border: "1px solid #cbd5e1",
              background: !checkoutDraft.enableCreditCardCheckout ? "#ecfdf5" : "#fffbeb",
              display: "flex",
              alignItems: "center",
              gap: 10,
              cursor: "pointer",
              fontWeight: 800,
              fontSize: 13.5,
            }}
          >
            <input
              type="checkbox"
              checked={!checkoutDraft.enableCreditCardCheckout}
              onChange={(e) => toggleCheckoutFlag({ enableCreditCardCheckout: !e.target.checked })}
            />
            <span>Ẩn sạch mục Thẻ tín dụng / Quốc tế (chặn nhảy sang trang trắng)</span>
          </label>

          <label
            style={{
              padding: "11px 14px",
              borderRadius: 12,
              border: "1px solid #cbd5e1",
              background: !checkoutDraft.showAccountHolderOnCheckout ? "#ecfdf5" : "#f8fafc",
              display: "flex",
              alignItems: "center",
              gap: 10,
              cursor: "pointer",
              fontWeight: 800,
              fontSize: 13.5,
            }}
          >
            <input
              type="checkbox"
              checked={!checkoutDraft.showAccountHolderOnCheckout}
              onChange={(e) => toggleCheckoutFlag({ showAccountHolderOnCheckout: !e.target.checked })}
            />
            <span>Ẩn tên cá nhân chủ tài khoản trên trang thanh toán</span>
          </label>

          <label
            style={{
              padding: "11px 14px",
              borderRadius: 12,
              border: "1px solid #cbd5e1",
              display: "flex",
              alignItems: "center",
              gap: 10,
              cursor: "pointer",
              fontWeight: 700,
              fontSize: 13.5,
            }}
          >
            <input
              type="checkbox"
              checked={checkoutDraft.showInvoiceRequestButton}
              onChange={(e) => toggleCheckoutFlag({ showInvoiceRequestButton: e.target.checked })}
            />
            <span>Hiện nút Yêu cầu xuất hóa đơn điện tử</span>
          </label>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: 10 }}>
          {checkoutDraft.showAccountHolderOnCheckout ? (
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
              <b>Tên Thụ hưởng muốn hiển thị (thay cho tên cá nhân)</b>
              <input
                value={checkoutDraft.customAccountHolderLabel}
                onChange={(e) => setCheckoutDraft({ ...checkoutDraft, customAccountHolderLabel: e.target.value })}
                placeholder="VD: Hộ kinh doanh Học Gì Học Đi"
              />
            </label>
          ) : null}

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
            <b>Cỡ chữ Trang thanh toán</b>
            <select
              value={checkoutDraft.fontScale}
              onChange={(e) =>
                setCheckoutDraft({
                  ...checkoutDraft,
                  fontScale: e.target.value === "xlarge" ? "xlarge" : "large",
                })
              }
            >
              <option value="large">To rõ chuẩn (17px – 23px)</option>
              <option value="xlarge">Rất to (19px – 26px)</option>
            </select>
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
            <b>Tiêu đề đầu trang thanh toán</b>
            <input
              value={checkoutDraft.pageTitle}
              onChange={(e) => setCheckoutDraft({ ...checkoutDraft, pageTitle: e.target.value })}
            />
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
            <b>Lời cảm ơn dưới tiêu đề</b>
            <input
              value={checkoutDraft.pageSubtitle}
              onChange={(e) => setCheckoutDraft({ ...checkoutDraft, pageSubtitle: e.target.value })}
            />
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
            <b>Dòng nhắc giữ nguyên nội dung chuyển khoản</b>
            <input
              value={checkoutDraft.keepContentNotice}
              onChange={(e) => setCheckoutDraft({ ...checkoutDraft, keepContentNotice: e.target.value })}
            />
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
            <b>Dòng Hotline / Zalo hỗ trợ cuối trang (để trống nếu ẩn)</b>
            <input
              value={checkoutDraft.supportContactText}
              onChange={(e) => setCheckoutDraft({ ...checkoutDraft, supportContactText: e.target.value })}
              placeholder="VD: Cần hỗ trợ mở khóa nhanh liên hệ Zalo thầy Đông: 09xx..."
            />
          </label>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button
            type="button"
            className="primary"
            onClick={async () => {
              await postCms("save-sepay-secrets", { checkoutUi: checkoutDraft });
              toast.success("Đã lưu toàn bộ câu chữ & giao diện Trang thanh toán!");
            }}
          >
            ✓ Lưu Giao Diện Trang Thanh Toán
          </button>
        </div>
      </div>

      {/* KHỐI B: HỘP KHÓA ĐÈN LED SEPAY (KHÔNG CÒN Ô TRỐNG GÂY HIỂU LẦM NHƯ HÌNH SỐ 4!) */}
      <div
        style={{
          padding: 18,
          borderRadius: 16,
          border: "1.5px solid #cbd5e1",
          background: "var(--surface, #ffffff)",
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <strong style={{ fontSize: 16, color: "#0f172a" }}>🔐 Khóa Kết Nối Tự Động SePay</strong>
          <select
            value={d.sepay.webhookAuthMode}
            onChange={async (e) => {
              await postCms("save-sepay-secrets", { webhookAuthMode: e.target.value });
              toast.success("Đã đổi chế độ kiểm tra Webhook!");
            }}
            style={{ fontSize: 13, padding: "6px 10px", fontWeight: 700 }}
          >
            <option value="smart">Chế độ: Tự động thông minh (Khuyên dùng)</option>
            <option value="none">Chế độ: Không kiểm tra khóa (Mở nhận mọi Webhook SePay)</option>
            <option value="strict">Chế độ: Bắt buộc khớp khóa nghiêm ngặt</option>
          </select>
        </div>

        <VisualKeyLampBadgeV36
          title="Khóa Bảo Mật Webhook Ngân Hàng (API Key / HMAC)"
          hasKey={d.sepay.hasWebhookSecret}
          maskedPreview={d.sepay.webhookSecretMasked}
          placeholder="Nhập API Key hoặc Secret Key ở Bước 3 Bảo mật trên my.sepay.vn..."
          onSaveNewKey={async (val) => {
            await postCms("save-sepay-secrets", { webhookSecretKey: val });
            toast.success("Đã lưu Khóa Webhook Ngân hàng!");
          }}
          onClearKey={async () => {
            await postCms("save-sepay-secrets", { clearWebhookSecret: true });
            toast.success("Đã gỡ Khóa Webhook riêng.");
          }}
        />

        <VisualKeyLampBadgeV36
          title="SePay API Token (Đối soát chủ động dự phòng)"
          hasKey={d.sepay.hasSepayApiToken}
          maskedPreview={d.sepay.sepayApiTokenMasked}
          placeholder="Nhập API Token tạo trong mục Tích hợp -> API Access trên my.sepay.vn..."
          onSaveNewKey={async (val) => {
            await postCms("save-sepay-secrets", { sepayApiToken: val });
            toast.success("Đã lưu SePay API Token!");
          }}
          onClearKey={async () => {
            await postCms("save-sepay-secrets", { clearSepayApiToken: true });
            toast.success("Đã gỡ SePay API Token.");
          }}
        />

        {checkoutDraft.enableCreditCardCheckout ? (
          <div style={{ display: "grid", gap: 8, paddingTop: 6 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <b style={{ fontSize: 13 }}>Merchant ID Cổng Thẻ:</b>
              <input
                value={pgMerchantDraft}
                onChange={(e) => setPgMerchantDraft(e.target.value)}
                placeholder="SP-LIVE-..."
                style={{ width: 220 }}
              />
              <button
                type="button"
                className="secondary"
                style={{ fontSize: 12.5 }}
                onClick={async () => {
                  await postCms("save-sepay-secrets", { pgMerchantId: pgMerchantDraft });
                  toast.success("Đã lưu Merchant ID!");
                }}
              >
                Lưu ID
              </button>
            </div>
            <VisualKeyLampBadgeV36
              title="Khóa Cổng Thẻ SePay PG (spsk_live_...)"
              hasKey={d.sepay.hasPgSecret}
              maskedPreview={d.sepay.pgSecretMasked}
              placeholder="spsk_live_..."
              onSaveNewKey={async (val) => {
                await postCms("save-sepay-secrets", { pgSecretKey: val, pgMerchantId: pgMerchantDraft });
                toast.success("Đã lưu Khóa Cổng Thẻ SePay PG!");
              }}
              onClearKey={async () => {
                await postCms("save-sepay-secrets", { clearPgSecret: true });
                toast.success("Đã gỡ Khóa Cổng Thẻ.");
              }}
            />
          </div>
        ) : null}
      </div>

      {/* KHỐI C: CẤU HÌNH GỬI GMAIL / EMAIL BIÊN LAI TRỰC TIẾP TRÊN TRÌNH DUYỆT */}
      <div
        style={{
          padding: 18,
          borderRadius: 16,
          border: "1.5px solid #cbd5e1",
          background: "var(--surface, #ffffff)",
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <strong style={{ fontSize: 16, color: "#0f172a" }}>
          📨 Gửi Gmail Biên Lai Tự Động &amp; Mẫu Thư (Không Cần Chạm Vào Máy Chủ)
        </strong>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: 10 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
            <b>Địa chỉ Gmail dùng để gửi đi (Gmail SMTP miễn phí)</b>
            <input
              type="email"
              value={gmailUserDraft}
              onChange={(e) => setGmailUserDraft(e.target.value)}
              placeholder="VD: thaydong@gmail.com"
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
            <b>Tên thương hiệu người gửi</b>
            <input
              value={fromNameDraft}
              onChange={(e) => setFromNameDraft(e.target.value)}
              placeholder="Học Gì Học Đi"
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
            <b>Gửi bản sao (BCC) mọi biên lai về Gmail của thầy</b>
            <input
              type="email"
              value={bccDraft}
              onChange={(e) => setBccDraft(e.target.value)}
              placeholder="Nhập Gmail của thầy để nhận 1 bản mỗi khi có đơn..."
            />
          </label>
        </div>

        <VisualKeyLampBadgeV36
          title="Mật Khẩu Ứng Dụng Google (16 ký tự Gmail App Password)"
          hasKey={d.email.hasGmailAppPassword}
          maskedPreview={d.email.gmailAppPasswordMasked}
          placeholder="Nhập 16 ký tự Mật khẩu ứng dụng Google (myaccount.google.com/apppasswords)..."
          onSaveNewKey={async (val) => {
            await postCms("save-email-settings", {
              gmailUser: gmailUserDraft,
              gmailAppPassword: val,
              fromName: fromNameDraft,
              bccOwnerEmail: bccDraft,
            });
            toast.success("Đã lưu Gmail & Mật khẩu ứng dụng!");
          }}
          onClearKey={async () => {
            await postCms("save-email-settings", { clearGmailAppPassword: true });
            toast.success("Đã gỡ Mật khẩu ứng dụng Gmail.");
          }}
        />

        <details style={{ fontSize: 13 }}>
          <summary style={{ cursor: "pointer", fontWeight: 700, color: "#475569" }}>
            Tùy chọn nâng cao: Dùng Resend / Brevo API hoặc sửa câu chữ Email biên lai
          </summary>
          <div style={{ display: "grid", gap: 10, marginTop: 10 }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
              <b>Email tên miền riêng (nếu dùng Resend / Brevo)</b>
              <input
                value={fromEmailDraft}
                onChange={(e) => setFromEmailDraft(e.target.value)}
                placeholder="noreply@mail.hocgihocdi.online"
              />
            </label>
            <VisualKeyLampBadgeV36
              title="Resend API Key"
              hasKey={d.email.hasResendApiKey}
              maskedPreview={d.email.resendApiKeyMasked}
              placeholder="re_..."
              onSaveNewKey={async (val) => {
                await postCms("save-email-settings", { resendApiKey: val, fromEmail: fromEmailDraft });
                toast.success("Đã lưu Resend API Key!");
              }}
              onClearKey={async () => {
                await postCms("save-email-settings", { clearResendApiKey: true });
              }}
            />
            <VisualKeyLampBadgeV36
              title="Brevo API Key"
              hasKey={d.email.hasBrevoApiKey}
              maskedPreview={d.email.brevoApiKeyMasked}
              placeholder="xkeysib-..."
              onSaveNewKey={async (val) => {
                await postCms("save-email-settings", { brevoApiKey: val, fromEmail: fromEmailDraft });
                toast.success("Đã lưu Brevo API Key!");
              }}
              onClearKey={async () => {
                await postCms("save-email-settings", { clearBrevoApiKey: true });
              }}
            />
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
              <b>Tiêu đề Email biên lai (hỗ trợ &#123;&#123;ten_goi&#125;&#125;, &#123;&#123;ma_don&#125;&#125;)</b>
              <input value={subjectTplDraft} onChange={(e) => setSubjectTplDraft(e.target.value)} />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
              <b>Lời mở đầu trong Email biên lai</b>
              <input value={introTplDraft} onChange={(e) => setIntroTplDraft(e.target.value)} />
            </label>
          </div>
        </details>

        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button
            type="button"
            className="primary"
            onClick={async () => {
              await postCms("save-email-settings", {
                gmailUser: gmailUserDraft,
                fromName: fromNameDraft,
                fromEmail: fromEmailDraft,
                bccOwnerEmail: bccDraft,
                receiptSubjectTpl: subjectTplDraft,
                receiptIntroTpl: introTplDraft,
              });
              toast.success("Đã lưu cấu hình gửi Email!");
            }}
          >
            ✓ Lưu Cấu Hình Email
          </button>
        </div>
      </div>

      {/* KHỐI D: NHẬT KÝ GIAO DỊCH SEPAY FORENSIC (GHI 100% MỌI LƯỢT GỌI KỂ CẢ LỖI KHÓA & QUÊN GHI MÃ ĐƠN!) */}
      <div
        style={{
          padding: 18,
          borderRadius: 16,
          border: "1.5px solid #cbd5e1",
          background: "var(--surface, #ffffff)",
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <strong style={{ fontSize: 16, color: "#0f172a" }}>
          📜 Nhật Ký Biến Động &amp; Webhook SePay Thời Gian Thực ({d.forensicLogs.length} bản tin gần nhất — Tự động hồi tố V3.8)
        </strong>
        {d.forensicLogs.filter((x) => x.gateway !== "TEST_NOI_BO").length === 0 ? (
          <div
            style={{
              padding: "12px 14px",
              borderRadius: 10,
              border: "1.5px solid #f59e0b",
              background: "#fffbeb",
              color: "#92400e",
              fontSize: 13.5,
              lineHeight: 1.55,
            }}
          >
            <b>⚠️ Máy chủ chưa nhận được gói tin ngân hàng thật nào từ SePay gửi vào <code>/sepay-webhook</code>.</b>
            <br />
            Nếu thầy đã chuyển khoản thật mà bảng dưới chưa xuất hiện dòng nào (ngoài dòng <code>TEST_NOI_BO</code>), nghĩa là trên trang quản trị <b>my.sepay.vn → Tích hợp Webhooks</b> chưa gắn URL nhận tin:
            <div style={{ marginTop: 6, fontWeight: 800, color: "#78350f" }}>
              👉 URL cần dán trên my.sepay.vn: <code>https://hocgihocdi.online/sepay-webhook</code> (Sự kiện: <b>Tiền vào</b> · Chứng thực: <b>Không cần chứng thực</b> hoặc <b>API Key</b>)
            </div>
          </div>
        ) : null}

        {d.forensicLogs.length === 0 ? (
          <div style={{ fontSize: 13.5, color: "#64748b" }}>
            Chưa có bản tin nào gọi vào <code>/sepay-webhook</code>. Hãy bấm nút <b>⚡ Bấm Test Webhook</b> trên Đèn số 1 ở đầu trang để kiểm tra ngay!
          </div>
        ) : (
          <div style={{ overflowX: "auto", maxHeight: 360, overflowY: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "1.5px solid #cbd5e1" }}>
                  <th style={{ padding: "8px 6px" }}>Thời gian</th>
                  <th style={{ padding: "8px 6px" }}>Số tiền</th>
                  <th style={{ padding: "8px 6px" }}>Nội dung CK nhận được</th>
                  <th style={{ padding: "8px 6px" }}>Trạng thái</th>
                  <th style={{ padding: "8px 6px" }}>Thao tác khớp tay</th>
                </tr>
              </thead>
              <tbody>
                {d.forensicLogs.map((lg) => {
                  const ok = lg.matchStatus === "fulfilled" || lg.matchStatus === "duplicate";
                  const canManualMatch = !ok && lg.transferType === "in";
                  return (
                    <tr key={lg.id} style={{ borderBottom: "1px solid #e2e8f0" }}>
                      <td style={{ padding: "8px 6px", whiteSpace: "nowrap" }}>
                        {new Date(lg.receivedAt).toLocaleString("vi-VN")}
                        <div style={{ fontSize: 11, color: "#64748b" }}>
                          {lg.gateway} · {lg.authScheme} (HTTP {lg.httpStatus})
                        </div>
                      </td>
                      <td style={{ padding: "8px 6px", fontWeight: 900, color: "#1d4ed8", whiteSpace: "nowrap" }}>
                        {fmtVnd(lg.amountVnd)}
                      </td>
                      <td style={{ padding: "8px 6px", maxWidth: 280 }}>
                        <div style={{ fontWeight: 700 }}>{lg.rawContent || "—"}</div>
                        <div style={{ fontSize: 11.5, color: ok ? "#047857" : "#b45309" }}>{lg.note}</div>
                      </td>
                      <td style={{ padding: "8px 6px" }}>
                        <span
                          style={{
                            display: "inline-block",
                            padding: "3px 9px",
                            borderRadius: 999,
                            fontSize: 11.5,
                            fontWeight: 800,
                            background: ok ? "#ecfdf5" : lg.httpStatus === 401 ? "#fef2f2" : "#fffbeb",
                            color: ok ? "#047857" : lg.httpStatus === 401 ? "#dc2626" : "#b45309",
                          }}
                        >
                          {ok ? "✓ ĐÃ MỞ KHÓA" : lg.matchStatus.toUpperCase()}
                        </span>
                      </td>
                      <td style={{ padding: "8px 6px" }}>
                        {canManualMatch ? (
                          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                            <input
                              list={`pending-orders-list-${lg.id}`}
                              value={manualMatchChoice[lg.id] ?? lg.extractedOrderCode ?? ""}
                              onChange={(e) =>
                                setManualMatchChoice({ ...manualMatchChoice, [lg.id]: e.target.value.toUpperCase() })
                              }
                              placeholder="Mã đơn HT..."
                              style={{ width: 125, padding: "4px 8px", fontSize: 12 }}
                            />
                            <datalist id={`pending-orders-list-${lg.id}`}>
                              {d.pendingOrders.map((po) => (
                                <option key={po.orderCode} value={po.orderCode}>
                                  {po.label}
                                </option>
                              ))}
                            </datalist>
                            <button
                              type="button"
                              className="primary"
                              style={{ fontSize: 11.5, padding: "5px 10px", background: "#059669" }}
                              onClick={async () => {
                                const code = (manualMatchChoice[lg.id] ?? lg.extractedOrderCode ?? "").trim();
                                if (!code) {
                                  toast.error("Hãy chọn hoặc gõ mã đơn HT... cần khớp.");
                                  return;
                                }
                                await postCms("manual-match-webhook", { logId: lg.id, orderCode: code });
                                toast.success(`Đã khớp giao dịch vào đơn ${code} & mở khóa ngay!`);
                              }}
                            >
                              ⚡ Khớp &amp; Mở khóa
                            </button>
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {d.emailLogs.length > 0 ? (
          <details style={{ marginTop: 6 }}>
            <summary style={{ cursor: "pointer", fontWeight: 800, fontSize: 13.5 }}>
              📨 Xem Nhật Ký Gửi Email Biên Lai &amp; OTP ({d.emailLogs.length} thư gần nhất)
            </summary>
            <div style={{ maxHeight: 220, overflowY: "auto", marginTop: 8, display: "grid", gap: 6 }}>
              {d.emailLogs.map((em) => (
                <div
                  key={em.id}
                  style={{
                    padding: "7px 10px",
                    borderRadius: 8,
                    border: "1px solid #e2e8f0",
                    fontSize: 12.5,
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <span>
                    <b>{em.toEmail}</b> · {em.subject} ({new Date(em.createdAt).toLocaleString("vi-VN")})
                  </span>
                  <span style={{ fontWeight: 800, color: em.status === "sent" ? "#047857" : "#dc2626" }}>
                    {em.status === "sent" ? `✓ Đã gửi (${em.provider})` : `✗ ${em.errorText || em.status}`}
                  </span>
                </div>
              ))}
            </div>
          </details>
        ) : null}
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
        testOrderCount?: number;
        testOrdersRevenueVnd?: number;
        invoicePendingCount: number;
        sepayApiTokenConfigured: boolean;
        sepayEInvoiceConfigured: boolean;
        emailConfigured?: boolean;
        orders: Array<{
          id: number;
          orderCode: string;
          learnerName: string;
          learnerEmail: string;
          amountVnd: number;
          status: string;
          isTestOrder?: boolean;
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
        headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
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
          <span className={`sr-badge ${d.emailConfigured ? "sr-badge-emerald" : "sr-badge-amber"}`}>
            {d.emailConfigured ? "🟢 Gmail Biên lai: Đang chạy" : "⚪ Gmail Biên lai: Chưa cài"}
          </span>
          <span className={`sr-badge ${d.sepayApiTokenConfigured ? "sr-badge-emerald" : "sr-badge-blue"}`}>
            {d.sepayApiTokenConfigured ? "🟢 SePay API: Đang chạy" : "Webhook Trực tiếp"}
          </span>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(155px, 1fr))", gap: 10, marginBottom: 14 }}>
        <div style={{ padding: 12, borderRadius: 12, background: "var(--surface, #fff)", border: "1px solid rgba(148,163,184,0.28)" }}>
          <small style={{ opacity: 0.72 }}>Doanh thu thực thu hôm nay</small>
          <div style={{ fontSize: 19, fontWeight: 900, color: "#059669" }}>{fmtVnd(d.todayRevenueVnd)}</div>
        </div>
        <div style={{ padding: 12, borderRadius: 12, background: "var(--surface, #fff)", border: "1px solid rgba(148,163,184,0.28)" }}>
          <small style={{ opacity: 0.72 }}>Doanh thu thực thu 30 ngày</small>
          <div style={{ fontSize: 19, fontWeight: 900, color: "#2563eb" }}>{fmtVnd(d.last30dRevenueVnd)}</div>
        </div>
        <div style={{ padding: 12, borderRadius: 12, background: "var(--surface, #fff)", border: "1px solid rgba(148,163,184,0.28)" }}>
          <small style={{ opacity: 0.72 }}>Đơn thật đã thanh toán</small>
          <div style={{ fontSize: 19, fontWeight: 900 }}>{d.paidCount} đơn</div>
        </div>
        <div style={{ padding: 12, borderRadius: 12, background: "var(--surface, #fff)", border: "1px solid rgba(148,163,184,0.28)" }}>
          <small style={{ opacity: 0.72 }}>Đơn yêu cầu xuất HĐ</small>
          <div style={{ fontSize: 19, fontWeight: 900, color: d.invoicePendingCount > 0 ? "#d97706" : "inherit" }}>
            {d.invoicePendingCount} đơn
          </div>
        </div>
      </div>
      {(d.testOrderCount ?? 0) > 0 ? (
        <div style={{ marginBottom: 12, fontSize: 12, opacity: 0.82 }}>
          🧪 Đã tách riêng <b>{d.testOrderCount} đơn thử nghiệm</b> ({fmtVnd(d.testOrdersRevenueVnd ?? 0)}) khỏi KPI Doanh thu thực thu để đối soát sạch.
        </div>
      ) : null}

      {d.orders.length > 0 ? (
        <div style={{ overflowX: "auto", maxHeight: 360, overflowY: "auto" }}>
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
                    <a href={`/thanh-toan/${o.orderCode}`} target="_blank" rel="noreferrer" style={{ color: "#1d4ed8" }}>
                      {o.orderCode} ↗
                    </a>
                    {o.isTestOrder ? (
                      <span className="sr-badge sr-badge-amber" style={{ marginLeft: 6, fontSize: 10.5 }}>🧪 Đơn test</span>
                    ) : null}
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
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                      {o.status === "paid" ? (
                        <>
                          <span className="sr-badge sr-badge-emerald">✓ Đã mở khóa</span>
                          <button
                            type="button"
                            className="secondary"
                            style={{ fontSize: 11, padding: "3px 8px" }}
                            onClick={async () => {
                              const r = await fetch("/api/docx-shuffle/admin/cms/resend-order-receipt", {
                                method: "POST",
                                credentials: "include",
                                headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
                                body: JSON.stringify({ orderCode: o.orderCode }),
                              });
                              const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string };
                              if (r.ok && j.ok) toast.success(`Đã gửi lại biên lai về ${o.learnerEmail}!`);
                              else toast.error(j.error || "Chưa gửi được email (hãy kiểm tra khóa Gmail).");
                            }}
                          >
                            📨 Gửi lại Gmail
                          </button>
                        </>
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
                    </div>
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
