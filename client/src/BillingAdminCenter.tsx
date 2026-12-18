import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, getTeacherToken, type StudentPlusPackageItem } from "./api";
import { formatActionError, toast } from "./Toast";

type BillingTab = "student_plus" | "teacher_shuffle" | "course_orders" | "sepay_logs";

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
  { id: "plus14", label: "Vé Nước Rút Mùa Thi", days: 14, amountVnd: 39000, badge: "Phổ biến mùa thi", enabled: true },
  { id: "plus150", label: "Gói Học Kỳ Plus", days: 150, amountVnd: 119000, badge: "Tiết kiệm", enabled: true },
  { id: "plus300", label: "Gói Trọn Năm + TN THPT & V-ACT", days: 300, amountVnd: 199000, badge: "Trọn gói 12", enabled: true },
];

const vnd = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
  maximumFractionDigits: 0,
});

function shuffleAuthHeaders(): Record<string, string> {
  const token = getTeacherToken();
  return token ? { authorization: `Bearer ${token}` } : {};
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
  const [tab, setTab] = useState<BillingTab>("student_plus");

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
      stepTutorEnabled: boolean;
      packages: StudentPlusPackageItem[];
    }>) =>
      api.updateStudentPlusSettings({
        billingEnabled: override?.billingEnabled ?? plusBillingEnabled,
        autoFreeForEnrolled: override?.autoFreeForEnrolled ?? plusAutoFreeEnrolled,
        lockAdvancedFormulas: override?.lockAdvancedFormulas ?? plusLockFormulas,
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

  const [pgEnv, setPgEnv] = useState<"sandbox" | "production">("sandbox");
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
      setPgEnv(d.sepayPg.env);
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

  return (
    <div className="billing-admin-center">
      <nav className="bank-tabs billing-admin-tabs" role="tablist" aria-label="Trung tâm Quản trị Thu phí">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "student_plus"}
          className={tab === "student_plus" ? "active" : ""}
          onClick={() => setTab("student_plus")}
        >
          Học sinh Plus ({plusOrders.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "teacher_shuffle"}
          className={tab === "teacher_shuffle" ? "active" : ""}
          onClick={() => setTab("teacher_shuffle")}
        >
          Trộn đề Giáo viên ({shuffleOrders.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "course_orders"}
          className={tab === "course_orders" ? "active" : ""}
          onClick={() => setTab("course_orders")}
        >
          Đơn Khóa học ({courseOrdersCount})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "sepay_logs"}
          className={tab === "sepay_logs" ? "active" : ""}
          onClick={() => setTab("sepay_logs")}
        >
          Cổng SePay &amp; Nhật ký ({sepayLogs.length})
        </button>
      </nav>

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
                          id: `plus${Date.now().toString(36).slice(-4)}`,
                          label: "Gói Plus mới",
                          days: 30,
                          amountVnd: 59000,
                          badge: "",
                          enabled: true,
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

      {/* ===== TAB 4: CỔNG SEPAY & NHẬT KÝ ===== */}
      {tab === "sepay_logs" ? (
        <div className="billing-tab-stack">
          {bankSettingsNode}

          <div className="data-panel billing-card">
            <h3>Cổng thanh toán SePay Payment Gateway</h3>
            <label className="billing-switch-row">
              <input
                type="checkbox"
                checked={shuffleOverview.data?.settings.sepayAutoEnabled !== false}
                disabled={saveShuffleSettings.isPending}
                onChange={(e) => saveShuffleSettings.mutate({ sepayAutoEnabled: e.target.checked })}
              />
              <span>Tự động duyệt tiền vào qua SePay cho cả 3 luồng (Plus · Trộn đề · Khóa học)</span>
            </label>

            <div className="billing-quota-grid">
              <label>
                <span>Môi trường</span>
                <select
                  value={pgEnv}
                  onChange={(e) => setPgEnv(e.target.value === "production" ? "production" : "sandbox")}
                >
                  <option value="sandbox">Sandbox (Thử nghiệm)</option>
                  <option value="production">Production (Chạy thật)</option>
                </select>
              </label>
              <label>
                <span>Merchant ID</span>
                <input
                  value={pgMerchantId}
                  onChange={(e) => setPgMerchantId(e.target.value)}
                  placeholder="SP-LIVE-..."
                />
              </label>
              <label>
                <span>
                  Secret Key{" "}
                  {shuffleOverview.data?.sepayPg?.hasSecretKey
                    ? `(đã lưu: ${shuffleOverview.data.sepayPg.secretKeyMasked})`
                    : ""}
                </span>
                <input
                  type="password"
                  value={pgSecretKey}
                  onChange={(e) => setPgSecretKey(e.target.value)}
                  placeholder="Để trống để giữ nguyên Secret Key cũ"
                  autoComplete="off"
                />
              </label>
            </div>
            <div className="row-actions">
              <button
                type="button"
                className="primary"
                disabled={saveShuffleSettings.isPending}
                onClick={() =>
                  saveShuffleSettings.mutate({
                    sepayPg: {
                      env: pgEnv,
                      merchantId: pgMerchantId.trim(),
                      ...(pgSecretKey.trim() ? { secretKey: pgSecretKey.trim() } : {}),
                    },
                  })
                }
              >
                {saveShuffleSettings.isPending ? "Đang lưu…" : "Lưu cấu hình SePay PG"}
              </button>
            </div>
          </div>

          <div className="data-panel billing-card">
            <h3>Nhật ký Webhook SePay chung ({sepayLogs.length})</h3>
            {sepayLogs.length === 0 ? (
              <p className="form-note">Chưa có nhật ký Webhook SePay nào.</p>
            ) : (
              <div className="order-list">
                {sepayLogs.map((log) => (
                  <article key={log.id}>
                    <div>
                      <span>
                        Mã GD: <code>{log.sepayTransactionId}</code> ·{" "}
                        {new Date(log.receivedAt).toLocaleString("vi-VN")}
                      </span>
                      <p>{log.note || "—"}</p>
                    </div>
                    <div>
                      <span className={log.status === "fulfilled" || log.status === "paid" ? "paid" : ""}>
                        {log.status}
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
