import { useEffect, useRef, useState } from "react";
import { MathText } from "./MathText";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  api,
  type ApiResponse,
  type CreateStudentPlusOrderResponse,
  type StudentPlusPackageItem,
  type StudentPlusStatus,
} from "./api";
import { QrCodeImage } from "./QrCode";
import {
  PersonalDataConsentCheckbox,
  REVIEW_BLOCK_FALLBACK_MESSAGE,
  usePublicComplianceConfig,
} from "./LegalFooter";
import { formatActionError, toast } from "./Toast";
import { useEscapeDismiss } from "./useEscapeDismiss";

const OPEN_EVENT = "ht-open-student-plus";

export function openStudentPlusModal(reason?: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { reason: reason ?? "" } }));
}

export function useStudentPlusStatus({
  sessionToken,
  accessCode,
  enabled = true,
}: {
  sessionToken?: string;
  accessCode?: string;
  enabled?: boolean;
}) {
  return useQuery({
    queryKey: ["student-plus-status", sessionToken ?? "", accessCode ?? ""],
    queryFn: () =>
      api.getStudentPlusStatus({
        sessionToken: sessionToken || undefined,
        accessCode: accessCode || undefined,
      }),
    enabled: enabled && Boolean(sessionToken || accessCode),
    retry: false,
    staleTime: 20_000,
  });
}

export function studentPlusBadgeLabel(status: StudentPlusStatus | undefined): {
  kind: "plus" | "upgrade" | "hidden";
  text: string;
} {
  if (!status || !status.billingEnabled || status.commerceMode === "hidden") {
    return { kind: "hidden", text: "" };
  }
  if (status.commerceMode === "review") {
    return { kind: "upgrade", text: "⚡ Học Tốt Plus" };
  }
  if (status.isPlus) {
    if (status.source === "enrolled_class") {
      return { kind: "plus", text: "✨ Plus Lớp học" };
    }
    if (status.expiresAt && status.expiresAt > Date.now()) {
      const daysLeft = Math.max(1, Math.ceil((status.expiresAt - Date.now()) / 86_400_000));
      return { kind: "plus", text: `✨ Plus · còn ${daysLeft} ngày` };
    }
    return { kind: "plus", text: "✨ Học Tốt Plus" };
  }
  return { kind: "upgrade", text: "⚡ Nâng cấp Plus" };
}

const vnd = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
  maximumFractionDigits: 0,
});

function submitSepayPgHiddenForm(checkout: NonNullable<CreateStudentPlusOrderResponse["sepayPgCheckout"]>) {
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

export function StudentPlusModal({
  sessionToken,
  accessCode,
  onUpgraded,
}: {
  sessionToken?: string;
  accessCode?: string;
  onUpgraded?: () => void;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [order, setOrder] = useState<CreateStudentPlusOrderResponse | null>(null);
  const [paidDone, setPaidDone] = useState(false);
  const [copiedKey, setCopiedKey] = useState("");
  const [returnOrderCode, setReturnOrderCode] = useState<string | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);
  const [reviewNoticed, setReviewNoticed] = useState(false);
  const [upgradePreview, setUpgradePreview] = useState<ApiResponse<typeof api, "previewTierUpgrade"> | null>(null);
  const [confirmSprint, setConfirmSprint] = useState(false);
  const [promoInput, setPromoInput] = useState("");
  const [appliedPromoCode, setAppliedPromoCode] = useState("");
  const [promoMsg, setPromoMsg] = useState("");
  const [promoErr, setPromoErr] = useState("");
  const [checkingSepay, setCheckingSepay] = useState(false);
  const pollRef = useRef<number | null>(null);

  useEscapeDismiss(open, () => setOpen(false));

  const compliance = usePublicComplianceConfig();
  const statusQuery = useStudentPlusStatus({ sessionToken, accessCode, enabled: Boolean(sessionToken || accessCode) });
  const status = statusQuery.data;
  const commerceMode = compliance.data?.commerceMode ?? status?.commerceMode ?? "review";
  const salesHidden = commerceMode === "hidden" || compliance.data?.enableStudentPlusSales === false;

  // Lắng nghe sự kiện mở modal từ bất kỳ màn hình nào của học sinh
  useEffect(() => {
    const handler = (ev: Event) => {
      if (salesHidden) return;
      const detail = (ev as CustomEvent<{ reason?: string }>).detail;
      setReason(detail?.reason ?? "");
      setOrder(null);
      setPaidDone(false);
      setConsentChecked(false);
      setReviewNoticed(false);
      setUpgradePreview(null);
      setConfirmSprint(false);
      setOpen(true);
    };
    window.addEventListener(OPEN_EVENT, handler);
    return () => window.removeEventListener(OPEN_EVENT, handler);
  }, [salesHidden]);

  // Tự xử lý khi quay về từ cổng SePay (?plus=1&order=HT...&payment=success|error|cancel)
  useEffect(() => {
    if (!sessionToken && !accessCode) return;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("plus") !== "1") return;
      const ord = params.get("order")?.trim() ?? "";
      const pay = params.get("payment")?.trim() ?? "";
      if (pay === "cancel") {
        toast.info("Đã hủy thanh toán SePay", "Em có thể chọn lại gói bất cứ lúc nào.");
      } else if (pay === "error") {
        toast.error("Thanh toán chưa thành công", "Vui lòng thử lại hoặc dùng mã VietQR.");
      } else if (ord) {
        setReturnOrderCode(ord);
        setOpen(true);
      }
      params.delete("plus");
      params.delete("order");
      params.delete("payment");
      const qs = params.toString();
      const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
      window.history.replaceState(window.history.state, "", nextUrl);
    } catch {
      // bỏ qua
    }
  }, [sessionToken, accessCode]);

  const applyPromo = useMutation({
    mutationFn: (code: string) =>
      api.validatePromoCode({
        code,
        scope: "student_plus",
        packageId: (status?.packages ?? []).find((p) => p.enabled)?.id,
      }),
    onSuccess: (res) => {
      if (res.valid && res.code) {
        setAppliedPromoCode(res.code);
        setPromoErr("");
        setPromoMsg(`✓ Đã áp mã ${res.code} (${res.label || "ưu đãi"}) — giảm ngay khi tạo mã QR.`);
      } else {
        setAppliedPromoCode("");
        setPromoMsg("");
        setPromoErr(res.reason || "Mã ưu đãi không hợp lệ.");
      }
    },
    onError: (err) => {
      setAppliedPromoCode("");
      setPromoMsg("");
      setPromoErr(formatActionError(err));
    },
  });

  const createOrder = useMutation({
    mutationFn: (packageId: string) =>
      api.createStudentPlusOrder({
        sessionToken: sessionToken || undefined,
        accessCode: accessCode || undefined,
        packageId,
        promoCode: appliedPromoCode || undefined,
      }),
    onSuccess: (res) => {
      setOrder(res);
      setPaidDone(false);
    },
    onError: (err) => toast.fromError(err, "Chưa tạo được đơn nâng cấp Plus"),
  });

  const checkUpgrade = useMutation({
    mutationFn: (targetPackageId: string) =>
      api.previewTierUpgrade({
        sessionToken: sessionToken || undefined,
        accessCode: accessCode || undefined,
        targetPackageId,
      }),
    onSuccess: (preview, targetPackageId) => {
      if (preview.allowed && preview.creditVnd > 0) {
        setUpgradePreview(preview);
        setConfirmSprint(false);
      } else if (preview.sprintWarning && preview.allowed) {
        setUpgradePreview(preview);
        setConfirmSprint(false);
      } else {
        setUpgradePreview(null);
        createOrder.mutate(targetPackageId);
      }
    },
    onError: (_err, targetPackageId) => {
      setUpgradePreview(null);
      createOrder.mutate(targetPackageId);
    },
  });

  const createUpgrade = useMutation({
    mutationFn: (vars: { targetPackageId: string; confirmSprintWarning?: boolean }) =>
      api.createTierUpgradeOrder({
        sessionToken: sessionToken || undefined,
        accessCode: accessCode || undefined,
        targetPackageId: vars.targetPackageId,
        confirmSprintWarning: vars.confirmSprintWarning,
      }),
    onSuccess: (res) => {
      setUpgradePreview(null);
      setOrder(res);
      setPaidDone(false);
    },
    onError: (err) => toast.fromError(err, "Chưa tạo được đơn nâng tầng"),
  });

  // Tự động kiểm tra trạng thái đơn mỗi 3 giây cho cả đơn vừa tạo lẫn đơn quay về từ SePay
  const activeOrderCode = order?.orderCode ?? returnOrderCode;
  useEffect(() => {
    if (!open || !activeOrderCode || paidDone) return;
    let cancelled = false;
    const checkOnce = async () => {
      try {
        const res = await api.getStudentPlusOrderStatus({
          sessionToken: sessionToken || undefined,
          accessCode: accessCode || undefined,
          orderCode: activeOrderCode,
        });
        if (cancelled) return;
        if (res.found && res.status === "paid") {
          setPaidDone(true);
          setReturnOrderCode(null);
          await queryClient.invalidateQueries({ queryKey: ["student-plus-status"] });
          await queryClient.invalidateQueries({ queryKey: ["formula-handbook"] });
          toast.success(
            "Đã kích hoạt Học Tốt Plus!",
            `Đã cộng +${res.durationDays ?? ""} ngày Plus — mở khóa toàn bộ ngay lập tức.`,
          );
          onUpgraded?.();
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
  }, [open, activeOrderCode, paidDone, sessionToken, accessCode, queryClient, onUpgraded]);

  // Đóng bằng phím Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open || salesHidden) return null;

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

  const enabledPackages: StudentPlusPackageItem[] = (status?.packages ?? []).filter((p) => p.enabled);

  return (
    <div
      className="student-plus-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Nâng cấp Học Tốt Plus"
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div className="student-plus-modal">
        <div className="student-plus-head">
          <div>
            <span className="student-plus-kicker">HỌC TỐT PLUS</span>
            <h2>Luyện đề, lời giải chi tiết &amp; Gia sư AI không giới hạn</h2>
          </div>
          <button
            type="button"
            className="text-button student-plus-close"
            aria-label="Đóng"
            onClick={() => setOpen(false)}
          >
            ✕
          </button>
        </div>

        {reason ? <p className="student-plus-reason">{reason}</p> : null}

        {paidDone ? (
          <div className="student-plus-success">
            <span className="formula-done-icon" aria-hidden="true">✓</span>
            <h3>Chúc mừng em đã kích hoạt Học Tốt Plus!</h3>
            <p className="form-note">
              Toàn bộ đề tự luyện, lời giải chi tiết, công thức Giải nhanh 9+ &amp; Gia sư AI đã được mở khóa ngay tại trang này.
            </p>
            <button type="button" className="primary" onClick={() => setOpen(false)}>
              Tiếp tục học ngay →
            </button>
          </div>
        ) : returnOrderCode && !order ? (
          <div className="student-plus-checking">
            <p className="loading">Đang kiểm tra giao dịch mã <b>{returnOrderCode}</b> từ SePay…</p>
            <button
              type="button"
              className="secondary"
              onClick={() => setReturnOrderCode(null)}
            >
              Chọn gói khác
            </button>
          </div>
        ) : order ? (
          <div className="student-plus-checkout">
            <div className="student-plus-checkout-top">
              <div>
                <b>{order.packageLabel}</b>
                <small>+{order.durationDays} ngày Plus · {vnd.format(order.amountVnd)}</small>
              </div>
              <button
                type="button"
                className="text-button"
                onClick={() => setOrder(null)}
              >
                ← Đổi gói
              </button>
            </div>

            {order.sepayPgCheckout ? (
              <button
                type="button"
                className="primary student-plus-sepay-btn"
                onClick={() => submitSepayPgHiddenForm(order.sepayPgCheckout!)}
              >
                💳 Thanh toán ngay qua cổng SePay
              </button>
            ) : null}

            <div className="student-plus-qr-layout">
              {order.qrPayload ? (
                <div className="student-plus-qr-box">
                  <QrCodeImage payload={order.qrPayload} alt={`Mã VietQR chuyển khoản đơn ${order.orderCode}`} />
                  <small>Quét bằng app Ngân hàng bất kỳ</small>
                </div>
              ) : null}
              <div className="student-plus-bank-rows">
                {order.bankName ? (
                  <div className="student-plus-copy-row">
                    <span>Ngân hàng</span>
                    <b>{order.bankName}</b>
                  </div>
                ) : null}
                {order.accountHolder ? (
                  <div className="student-plus-copy-row">
                    <span>Chủ tài khoản</span>
                    <b>{order.accountHolder}</b>
                  </div>
                ) : null}
                {order.accountNumber ? (
                  <div className="student-plus-copy-row">
                    <span>Số tài khoản</span>
                    <div className="student-plus-copy-val">
                      <code>{order.accountNumber}</code>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => void copyField(order.accountNumber, "acc")}
                      >
                        {copiedKey === "acc" ? "Đã chép" : "Sao chép"}
                      </button>
                    </div>
                  </div>
                ) : null}
                <div className="student-plus-copy-row">
                  <span>Số tiền</span>
                  <div className="student-plus-copy-val">
                    <b>{vnd.format(order.amountVnd)}</b>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => void copyField(String(order.amountVnd), "amt")}
                    >
                      {copiedKey === "amt" ? "Đã chép" : "Sao chép"}
                    </button>
                  </div>
                </div>
                <div className="student-plus-copy-row">
                  <span>Nội dung CK (bắt buộc đúng)</span>
                  <div className="student-plus-copy-val">
                    <code>{order.orderCode}</code>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => void copyField(order.orderCode, "code")}
                    >
                      {copiedKey === "code" ? "Đã chép" : "Sao chép"}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="student-plus-poll-note" role="status">
              {order.sepayConfigured
                ? "Hệ thống tự động kiểm tra giao dịch mỗi 3 giây — chuyển khoản xong sẽ mở khóa Plus ngay tại đây."
                : "Sau khi chuyển khoản đúng mã đơn, quản trị viên sẽ xác nhận và cộng ngày Plus cho em."}
            </div>
            <div className="row-actions" style={{ marginTop: 10 }}>
              <button
                type="button"
                className="secondary"
                disabled={checkingSepay}
                onClick={async () => {
                  setCheckingSepay(true);
                  try {
                    const res = await api.getStudentPlusOrderStatus({
                      sessionToken: sessionToken || undefined,
                      accessCode: accessCode || undefined,
                      orderCode: order.orderCode,
                      checkSepayNow: true,
                    });
                    if (res.found && res.status === "paid") {
                      setPaidDone(true);
                      await queryClient.invalidateQueries({ queryKey: ["student-plus-status"] });
                      toast.success("Đã kích hoạt Học Tốt Plus!", `Đã cộng +${res.durationDays ?? ""} ngày Plus.`);
                      onUpgraded?.();
                    } else {
                      toast.info("Chưa ghi nhận giao dịch vào", "Đợi thêm 5–10 giây sau khi chuyển khoản rồi bấm kiểm tra lại nhé.");
                    }
                  } catch (err) {
                    toast.fromError(err, "Chưa đối soát được");
                  } finally {
                    setCheckingSepay(false);
                  }
                }}
              >
                {checkingSepay ? "Đang đối soát SePay…" : "🔄 Kiểm tra lại — tiền đã vào chưa?"}
              </button>
            </div>
          </div>
        ) : (
          <>
            <ul className="student-plus-perks">
              <li>✓ Luyện không giới hạn mọi đề trong Thư viện đề thi</li>
              <li>✓ Xem toàn bộ lời giải chi tiết từng câu</li>
              <li>✓ Mở khóa Sổ tay công thức Giải nhanh 9+ &amp; Tham số m</li>
              <li>
                ✓ Gia sư AI hỏi ngược ({status?.limits.plusAiTurnsPerDay ?? 40} lượt/ngày) &amp; AI chấm bài ({status?.limits.plusEssayAiGradesPerDay ?? 10} lượt/ngày)
              </li>
            </ul>

            {createOrder.error ? (
              <p className="error">{formatActionError(createOrder.error)}</p>
            ) : null}

            {!sessionToken && !accessCode ? (
              <p className="form-note">
                Em hãy đăng nhập tài khoản học sinh trước để nâng cấp Học Tốt Plus.
              </p>
            ) : enabledPackages.length === 0 ? (
              <p className="form-note">Hiện chưa có gói Học Tốt Plus nào đang mở bán.</p>
            ) : (
              <>
                <div className="field" style={{ marginBottom: 12 }}>
                  <span>Mã ưu đãi / Mã giới thiệu của thầy cô (nếu có)</span>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      value={promoInput}
                      onChange={(e) => {
                        setPromoInput(e.target.value.toUpperCase());
                        if (appliedPromoCode) setAppliedPromoCode("");
                        if (promoErr) setPromoErr("");
                      }}
                      placeholder="VD: THAYDONG20"
                      style={{ flex: 1 }}
                    />
                    <button
                      type="button"
                      className="secondary"
                      disabled={applyPromo.isPending || promoInput.trim().length < 3}
                      onClick={() => applyPromo.mutate(promoInput.trim())}
                    >
                      {applyPromo.isPending ? "Đang kiểm tra…" : "Áp dụng"}
                    </button>
                  </div>
                  {promoMsg ? <small style={{ color: "#15803d", fontWeight: 700 }}>{promoMsg}</small> : null}
                  {promoErr ? <small className="error">{promoErr}</small> : null}
                </div>

                <PersonalDataConsentCheckbox
                  id="student-plus-consent"
                  checked={consentChecked}
                  onChange={(next) => {
                    setConsentChecked(next);
                    if (!next) setReviewNoticed(false);
                  }}
                />

                {reviewNoticed ? (
                  <div className="pricing-review-notice-box" role="alert" style={{ marginBottom: 12 }}>
                    <strong>Thông báo trạng thái thẩm định Bộ Công Thương</strong>
                    <p>{compliance.data?.reviewBlockMessage || REVIEW_BLOCK_FALLBACK_MESSAGE}</p>
                  </div>
                ) : null}

                {upgradePreview ? (
                  <div className="pricing-review-notice-box" style={{ marginBottom: 14 }}>
                    <strong>🔄 Tính bù nâng tầng tự động ({upgradePreview.targetPackageLabel})</strong>
                    <p style={{ margin: "6px 0" }}>
                      Giá gốc gói đích: <b>{vnd.format(upgradePreview.targetAmountVnd)}</b> · Khấu trừ gói đang dùng:{" "}
                      <b>-{vnd.format(upgradePreview.creditVnd)}</b>{" "}
                      ({upgradePreview.creditRule === "full_48h" ? "100% trong 48 giờ đầu" : "Pro-rata theo thời gian còn lại"}) →{" "}
                      Số tiền cần thanh toán bù: <strong>{vnd.format(upgradePreview.payableVnd)}</strong>
                    </p>
                    {upgradePreview.sprintWarning ? (
                      <div style={{ margin: "8px 0", padding: "8px 10px", borderRadius: 8, background: "rgba(245, 158, 11, 0.14)" }}>
                        <p style={{ margin: "0 0 6px" }}>⚠️ {upgradePreview.sprintWarningMessage}</p>
                        <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: "0.9em" }}>
                          <input
                            type="checkbox"
                            checked={confirmSprint}
                            onChange={(e) => setConfirmSprint(e.target.checked)}
                          />
                          <span>Em đã hiểu kỳ thi sắp tới gần và vẫn muốn nâng lên gói dài hạn này.</span>
                        </label>
                      </div>
                    ) : null}
                    <div className="row-actions">
                      <button
                        type="button"
                        className="primary"
                        disabled={createUpgrade.isPending || (upgradePreview.sprintWarning && !confirmSprint)}
                        onClick={() =>
                          createUpgrade.mutate({
                            targetPackageId: upgradePreview.targetPackageId,
                            confirmSprintWarning: confirmSprint,
                          })
                        }
                      >
                        {createUpgrade.isPending
                          ? "Đang tạo mã VietQR bù…"
                          : `Hiện mã QR thanh toán bù (${vnd.format(upgradePreview.payableVnd)})`}
                      </button>
                      <button type="button" className="secondary" onClick={() => setUpgradePreview(null)}>
                        Chọn gói khác
                      </button>
                    </div>
                  </div>
                ) : null}

                <div className="student-plus-pkg-grid">
                  {enabledPackages.map((pkg) => {
                    const perDay = Math.max(100, Math.round(pkg.amountVnd / Math.max(1, pkg.days)));
                    return (
                      <article key={pkg.id} className="student-plus-pkg-card">
                        {pkg.badge ? <span className="student-plus-pkg-badge">{typeof pkg.badge === "string" && (pkg.badge.includes("$") || pkg.badge.includes("\\")) ? <MathText>{pkg.badge}</MathText> : pkg.badge}</span> : null}
                        <h3>{pkg.label}</h3>
                        <div className="student-plus-pkg-price">{vnd.format(pkg.amountVnd)}</div>
                        <small>{pkg.days} ngày · chỉ ~{perDay.toLocaleString("vi-VN")}đ/ngày</small>
                        <button
                          type="button"
                          className="primary"
                          disabled={!consentChecked || createOrder.isPending || checkUpgrade.isPending || createUpgrade.isPending}
                          onClick={() => {
                            if (!consentChecked) return;
                            if (commerceMode === "review") {
                              setReviewNoticed(true);
                              return;
                            }
                            if (status?.isPlus && status.source === "subscription") {
                              checkUpgrade.mutate(pkg.id);
                            } else {
                              createOrder.mutate(pkg.id);
                            }
                          }}
                        >
                          {createOrder.isPending || checkUpgrade.isPending ? "Đang tạo đơn…" : "Hiện mã QR thanh toán"}
                        </button>
                      </article>
                    );
                  })}
                </div>
              </>
            )}

            <p className="gate-note" style={{ marginTop: 10 }}>
              Lưu ý: Mọi bài kiểm tra do giáo viên gửi link riêng luôn miễn phí 100%, không cần Plus.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
