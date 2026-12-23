import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { toast } from "./Toast";

export interface OfflinePanelCourseOption {
  id: number;
  title: string;
  grade?: string;
  priceVnd?: number;
  targetSegment?: string;
}

interface OfflineGrantRow {
  id: number;
  courseId: number;
  studentEmail: string;
  studentName: string;
  classGroupLabel: string;
  grantedTier: "basic" | "advanced";
  bonusPlusDays: number;
  status: "active" | "revoked";
  claimState: "claimed" | "waiting_first_login" | "revoked";
  claimedStudentId: number | null;
  claimedAtIso: string | null;
  createdAtIso: string;
}

interface ActivationCodeRow {
  id: number;
  code: string;
  status: "unused" | "used" | "disabled";
  usedByName: string | null;
  usedAt: string | null;
  createdAt: string;
  recipientNote?: string;
  grantedTier?: "basic" | "advanced";
}

const QUICK_EMAIL_SCAN_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;

function countPreviewUniqueEmails(raw: string): number {
  const matches = String(raw ?? "").match(QUICK_EMAIL_SCAN_RE) ?? [];
  const uniq = new Set(matches.map((m) => m.trim().toLowerCase()));
  return uniq.size;
}

export function OfflineClassAccessPanel({
  courseId: fixedCourseId,
  courseTitle: fixedCourseTitle,
  availableCourses,
  mode = "bulk_first",
}: {
  courseId?: number;
  courseTitle?: string;
  availableCourses?: OfflinePanelCourseOption[];
  mode?: "bulk_first" | "codes_first" | "admin_hub";
}) {
  const queryClient = useQueryClient();

  const defaultSelectedId = useMemo(() => {
    if (fixedCourseId && fixedCourseId > 0) return fixedCourseId;
    if (!availableCourses || availableCourses.length === 0) return 0;
    const vact = availableCourses.find(
      (c) => c.targetSegment === "vact_20" || /20\s*đề.*v-?act/i.test(c.title),
    );
    return vact?.id ?? availableCourses[0]?.id ?? 0;
  }, [fixedCourseId, availableCourses]);

  const [selectedCourseId, setSelectedCourseId] = useState<number>(defaultSelectedId);
  const activeCourseId = fixedCourseId && fixedCourseId > 0 ? fixedCourseId : selectedCourseId || defaultSelectedId;
  const activeCourseTitle = useMemo(() => {
    if (fixedCourseTitle) return fixedCourseTitle;
    const found = availableCourses?.find((c) => c.id === activeCourseId);
    return found?.title ?? `Khóa học #${activeCourseId}`;
  }, [fixedCourseTitle, availableCourses, activeCourseId]);

  const [activeSubTab, setActiveSubTab] = useState<"bulk_email" | "single_code">(
    mode === "codes_first" ? "single_code" : "bulk_email",
  );

  // --- State Cách 1: Ô Dán Email Cả Lớp Học Thêm ---
  const [classGroupLabel, setClassGroupLabel] = useState("Lớp học thêm thực tế của thầy");
  const [rawEmailsText, setRawEmailsText] = useState("");
  const [grantedTier, setGrantedTier] = useState<"advanced" | "basic">("advanced");
  const [bonusPlusDays, setBonusPlusDays] = useState("0");
  const [filterGroup, setFilterGroup] = useState("ALL");
  const [copiedKey, setCopiedKey] = useState("");

  // --- State Mã Kích Hoạt Riêng Lẻ ---
  const [recipientNote, setRecipientNote] = useState("");
  const [codeCount, setCodeCount] = useState("1");
  const [codeTier, setCodeTier] = useState<"advanced" | "basic">("advanced");
  const [freshCodes, setFreshCodes] = useState<Array<{ code: string; note: string }>>([]);

  const detectedEmailCount = useMemo(() => countPreviewUniqueEmails(rawEmailsText), [rawEmailsText]);

  const copyToClipboard = async (text: string, key: string, successTitle = "Đã sao chép vào bộ nhớ tạm") => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(""), 2500);
      toast.success(successTitle);
      return;
    } catch {
      toast.info("Trình duyệt chặn chép tự động", "Thầy hãy bôi đen đoạn văn bản và bấm Ctrl+C nhé.");
    }
  };

  const grantsQuery = useQuery({
    queryKey: ["offline-class-grants", activeCourseId],
    enabled: activeCourseId > 0,
    queryFn: () =>
      (
        api as unknown as {
          listOfflineClassGrantsAdmin: (args: { courseId: number }) => Promise<{
            courseId: number;
            grants: OfflineGrantRow[];
            summary: {
              totalActive: number;
              claimedCount: number;
              waitingFirstLoginCount: number;
              revokedCount: number;
              groups: string[];
            };
          }>;
        }
      ).listOfflineClassGrantsAdmin({ courseId: activeCourseId }),
  });

  const codesQuery = useQuery({
    queryKey: ["activation-codes", activeCourseId],
    enabled: activeCourseId > 0,
    queryFn: () =>
      (
        api as unknown as {
          listActivationCodes: (args: { courseId: number }) => Promise<{
            codes: ActivationCodeRow[];
            enrolledCount: number;
          }>;
        }
      ).listActivationCodes({ courseId: activeCourseId }),
  });

  const bulkGrantMut = useMutation({
    mutationFn: () =>
      (
        api as unknown as {
          grantOfflineClassEmailsAdmin: (args: {
            courseId: number;
            rawEmailsText: string;
            classGroupLabel: string;
            grantedTier: "basic" | "advanced";
            bonusPlusDays: number;
          }) => Promise<{
            totalValid: number;
            activatedImmediatelyCount: number;
            waitingFirstLoginCount: number;
            duplicateCount: number;
            invalidTokens: string[];
            courseTitle: string;
            classGroupLabel: string;
          }>;
        }
      ).grantOfflineClassEmailsAdmin({
        courseId: activeCourseId,
        rawEmailsText,
        classGroupLabel: classGroupLabel.trim() || "Lớp học thêm thực tế",
        grantedTier,
        bonusPlusDays: Number(bonusPlusDays) || 0,
      }),
    onSuccess: async (res) => {
      setRawEmailsText("");
      await queryClient.invalidateQueries({ queryKey: ["offline-class-grants", activeCourseId] });
      await queryClient.invalidateQueries({ queryKey: ["activation-codes", activeCourseId] });
      await queryClient.invalidateQueries({ queryKey: ["class-members", activeCourseId] });
      toast.success(
        `Đã mở khóa cho ${res.totalValid} email học sinh (${res.classGroupLabel})!`,
        `Kích hoạt ngay: ${res.activatedImmediatelyCount} tài khoản đã có · Mở sẵn chờ đăng nhập lần đầu: ${res.waitingFirstLoginCount} email (0đ, không tạo đơn ảo SePay).`,
      );
    },
    onError: (err) => toast.fromError(err, "Chưa cấp quyền được cho danh sách email"),
  });

  const revokeGrantMut = useMutation({
    mutationFn: (grantId: number) =>
      (
        api as unknown as {
          revokeOfflineClassGrantAdmin: (args: {
            courseId: number;
            grantId: number;
          }) => Promise<{ ok: true; revokedEmail: string; enrollmentRemoved: boolean }>;
        }
      ).revokeOfflineClassGrantAdmin({ courseId: activeCourseId, grantId }),
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ["offline-class-grants", activeCourseId] });
      await queryClient.invalidateQueries({ queryKey: ["activation-codes", activeCourseId] });
      await queryClient.invalidateQueries({ queryKey: ["class-members", activeCourseId] });
      toast.success(
        `Đã thu hồi quyền của ${res.revokedEmail}`,
        res.enrollmentRemoved
          ? "Quyền vào khóa học từ lớp học thêm đã được gỡ sạch."
          : "Đã tắt quyền lớp offline (giữ nguyên quyền học sinh đã mua trả phí riêng).",
      );
    },
    onError: (err) => toast.fromError(err, "Không thu hồi được quyền email này"),
  });

  const createCodesMut = useMutation({
    mutationFn: () =>
      (
        api as unknown as {
          createActivationCodes: (args: {
            courseId: number;
            count: number;
            recipientNote?: string;
            grantedTier?: "basic" | "advanced";
          }) => Promise<{ codes: string[] }>;
        }
      ).createActivationCodes({
        courseId: activeCourseId,
        count: Math.max(1, Math.min(50, Number(codeCount) || 1)),
        recipientNote: recipientNote.trim() || undefined,
        grantedTier: codeTier,
      }),
    onSuccess: async (res) => {
      const savedNote = recipientNote.trim();
      setFreshCodes(res.codes.map((c) => ({ code: c, note: savedNote })));
      setRecipientNote("");
      await queryClient.invalidateQueries({ queryKey: ["activation-codes", activeCourseId] });
      toast.success(
        `Đã tạo ${res.codes.length} mã kích hoạt riêng lẻ`,
        "Thầy bấm 'Chép tin nhắn Zalo gửi em' ở ngay bên dưới để gửi cho học sinh trong 1 chạm.",
      );
    },
    onError: (err) => toast.fromError(err, "Không tạo được mã kích hoạt riêng lẻ"),
  });

  const toggleCodeDisabledMut = useMutation({
    mutationFn: (input: { id: number; disabled: boolean }) => api.setActivationCodeDisabled(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["activation-codes", activeCourseId] });
      toast.success("Đã cập nhật trạng thái mã kích hoạt");
    },
    onError: (err) => toast.fromError(err, "Không đổi được trạng thái mã"),
  });

  const visibleGrants = useMemo(() => {
    const all = grantsQuery.data?.grants ?? [];
    if (filterGroup === "ALL") return all.filter((g) => g.status === "active");
    if (filterGroup === "REVOKED") return all.filter((g) => g.status === "revoked");
    return all.filter((g) => g.status === "active" && g.classGroupLabel === filterGroup);
  }, [grantsQuery.data, filterGroup]);

  const zaloBulkMessage = `Thầy đã mở sẵn gói "${activeCourseTitle}" miễn phí cho email của cả lớp mình trên https://hocgihocdi.online rồi nhé! Tụi con chỉ cần vào web hoặc app đăng nhập / đăng ký đúng bằng địa chỉ Email đã gửi cho thầy là gói đề tự mở sẵn 100%, vào làm đề và xem video giải ngay, không cần thanh toán hay nhập mã gì cả!`;

  const buildZaloSingleCodeMessage = (code: string, note?: string) =>
    `Thầy gửi ${note ? `${note} ` : "em "}mã kích hoạt mở trọn gói "${activeCourseTitle}" trên https://hocgihocdi.online:\n👉 Mã kích hoạt: ${code}\nEm vào trang chủ bấm nút "🔑 Nhập mã kích hoạt" rồi dán mã này vào là mở khóa làm đề và xem video giải ngay nhé!`;

  return (
    <section
      className="data-panel"
      style={{
        border: "1.5px solid rgba(37, 99, 235, 0.28)",
        borderRadius: 18,
        padding: 18,
        background: "linear-gradient(180deg, rgba(37,99,235,0.04) 0%, rgba(16,185,129,0.02) 100%)",
        display: "flex",
        flexDirection: "column",
        gap: 16,
      }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <div>
          <span
            style={{
              display: "inline-block",
              fontSize: 11.5,
              fontWeight: 800,
              textTransform: "uppercase",
              letterSpacing: "0.05em",
              color: "#1d4ed8",
              background: "rgba(37,99,235,0.11)",
              padding: "4px 10px",
              borderRadius: 999,
              marginBottom: 6,
            }}
          >
            Cấp Quyền Lớp Học Thêm Thực Tế (0đ · Sạch Sổ Thuế SePay) &amp; Mã Kích Hoạt Lẻ
          </span>
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 900 }}>
            {mode === "admin_hub"
              ? "Mở Khóa Nhanh Cho Lớp Học Thêm Offline Hoặc Cấp Mã Lẻ 1 Học Sinh"
              : `Cấp Quyền Học Sinh Lớp Offline & Mã Lẻ — ${activeCourseTitle}`}
          </h3>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button
            type="button"
            className={activeSubTab === "bulk_email" ? "primary" : "secondary"}
            onClick={() => setActiveSubTab("bulk_email")}
          >
            📧 Cách 1: Ô dán Email cả lớp ({grantsQuery.data?.summary.totalActive ?? 0})
          </button>
          <button
            type="button"
            className={activeSubTab === "single_code" ? "primary" : "secondary"}
            onClick={() => setActiveSubTab("single_code")}
          >
            🔑 Mã kích hoạt riêng lẻ ({codesQuery.data?.codes.length ?? 0})
          </button>
        </div>
      </div>

      {!fixedCourseId && availableCourses && availableCourses.length > 0 ? (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 10,
            padding: "10px 14px",
            borderRadius: 12,
            background: "rgba(255,255,255,0.85)",
            border: "1px solid rgba(148,163,184,0.3)",
          }}
        >
          <strong style={{ fontSize: 13.5 }}>Chọn gói đề / khóa học muốn mở cho học sinh:</strong>
          <select
            value={activeCourseId}
            onChange={(e) => setSelectedCourseId(Number(e.target.value))}
            style={{ flex: "1 1 280px", fontWeight: 700 }}
          >
            {availableCourses.map((c) => (
              <option key={c.id} value={c.id}>
                #{c.id} · {c.title} {c.priceVnd ? `(${c.priceVnd.toLocaleString("vi-VN")}đ)` : ""}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {activeSubTab === "bulk_email" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
              gap: 10,
            }}
          >
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
              <b>Tên nhóm lớp học thêm (để thầy dễ lọc &amp; quản lý)</b>
              <input
                value={classGroupLabel}
                onChange={(e) => setClassGroupLabel(e.target.value)}
                placeholder="VD: Lớp V-ACT Offline Tối T3-T5"
              />
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
              <b>Phạm vi mở khóa</b>
              <select
                value={grantedTier}
                onChange={(e) => setGrantedTier(e.target.value as "advanced" | "basic")}
              >
                <option value="advanced">Mở trọn gói 100% (Full 20 Đề / 10+10 Đề / SGK + SBT)</option>
                <option value="basic">Chỉ mở tầng Cơ bản SGK</option>
              </select>
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
              <b>Tặng kèm Học Tốt Plus (tùy chọn)</b>
              <select value={bonusPlusDays} onChange={(e) => setBonusPlusDays(e.target.value)}>
                <option value="0">Không tặng thêm Plus (0 ngày)</option>
                <option value="30">Tặng kèm 30 ngày Plus</option>
                <option value="90">Tặng kèm 90 ngày Plus (1 học kỳ)</option>
                <option value="180">Tặng kèm 180 ngày Plus (cả mùa thi)</option>
              </select>
            </label>
          </div>

          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8 }}>
              <b>
                Ô dán danh sách Email cả lớp (dán thẳng từ Excel / Google Sheets / Zalo — mỗi dòng 1 em hoặc Họ tên + Email):
              </b>
              <span
                style={{
                  fontWeight: 800,
                  color: detectedEmailCount > 0 ? "#047857" : "#64748b",
                }}
              >
                {detectedEmailCount > 0
                  ? `✓ Đã nhận diện ${detectedEmailCount} email hợp lệ`
                  : "Chưa có email nào trong ô"}
              </span>
            </div>
            <textarea
              rows={5}
              value={rawEmailsText}
              onChange={(e) => setRawEmailsText(e.target.value)}
              placeholder={
                "Ví dụ thầy copy 2 cột từ Excel hoặc danh sách Zalo dán thẳng vào đây:\nNguyễn Minh Khôi\tminhkhoi2k9@gmail.com\nTrần Bảo Ngọc - baongoc12a2@gmail.com\nhoangnam.vact@gmail.com"
              }
              style={{
                width: "100%",
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                fontSize: 13,
                padding: 12,
                borderRadius: 12,
              }}
            />
          </label>

          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
            <button
              type="button"
              className="primary"
              disabled={activeCourseId <= 0 || detectedEmailCount === 0 || bulkGrantMut.isPending}
              onClick={() => bulkGrantMut.mutate()}
            >
              {bulkGrantMut.isPending
                ? "Đang mở khóa hàng loạt…"
                : `✓ Mở khóa miễn phí ngay cho ${detectedEmailCount || ""} Email này`}
            </button>

            <button
              type="button"
              className="secondary"
              onClick={() =>
                void copyToClipboard(
                  zaloBulkMessage,
                  "zalo-bulk",
                  "Đã chép lời nhắn thông báo cho nhóm Zalo lớp!",
                )
              }
            >
              {copiedKey === "zalo-bulk"
                ? "Đã chép tin nhắn nhóm Zalo ✓"
                : "📋 Chép lời nhắn báo nhóm Zalo cả lớp"}
            </button>
          </div>

          <small style={{ fontSize: 12.5, opacity: 0.82, lineHeight: 1.45 }}>
            💡 <b>Cơ chế tự động 2 chiều:</b> Học sinh đã có tài khoản trên web/app sẽ được mở khóa ngay tức thì. Học sinh{" "}
            <b>chưa tạo tài khoản</b> vẫn được hệ thống ghi nhận sẵn — ngay khoảnh khắc em đăng ký hoặc đăng nhập đúng bằng Email đó, gói đề sẽ tự động mở khóa 100% mà không hiện bảng thu phí và không tạo đơn hàng ảo trong sổ doanh thu SePay.
          </small>

          {grantsQuery.data && (grantsQuery.data.summary.totalActive > 0 || grantsQuery.data.summary.revokedCount > 0) ? (
            <div
              style={{
                marginTop: 4,
                paddingTop: 12,
                borderTop: "1px solid rgba(148,163,184,0.25)",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, fontSize: 12.5, fontWeight: 700 }}>
                  <span style={{ padding: "3px 10px", borderRadius: 999, background: "rgba(37,99,235,0.12)", color: "#1d4ed8" }}>
                    Tổng đang mở: {grantsQuery.data.summary.totalActive}
                  </span>
                  <span style={{ padding: "3px 10px", borderRadius: 999, background: "rgba(16,185,129,0.14)", color: "#047857" }}>
                    ✓ Đã vào tài khoản: {grantsQuery.data.summary.claimedCount}
                  </span>
                  <span style={{ padding: "3px 10px", borderRadius: 999, background: "rgba(245,158,11,0.15)", color: "#b45309" }}>
                    ⏳ Chờ em đăng nhập lần đầu: {grantsQuery.data.summary.waitingFirstLoginCount}
                  </span>
                </div>

                <select
                  value={filterGroup}
                  onChange={(e) => setFilterGroup(e.target.value)}
                  style={{ fontSize: 12.5, padding: "5px 10px" }}
                >
                  <option value="ALL">Tất cả nhóm lớp đang mở ({grantsQuery.data.summary.totalActive})</option>
                  {grantsQuery.data.summary.groups.map((grp) => (
                    <option key={grp} value={grp}>
                      Nhóm: {grp}
                    </option>
                  ))}
                  {grantsQuery.data.summary.revokedCount > 0 ? (
                    <option value="REVOKED">Đã thu hồi ({grantsQuery.data.summary.revokedCount})</option>
                  ) : null}
                </select>
              </div>

              <div style={{ maxHeight: 290, overflowY: "auto", display: "grid", gap: 6 }}>
                {visibleGrants.map((g) => (
                  <div
                    key={g.id}
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      padding: "8px 12px",
                      borderRadius: 10,
                      background: "rgba(255,255,255,0.9)",
                      border: "1px solid rgba(148,163,184,0.24)",
                      fontSize: 13,
                    }}
                  >
                    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <div>
                        <strong>{g.studentEmail}</strong>
                        {g.studentName ? <span style={{ opacity: 0.8 }}> · {g.studentName}</span> : null}
                      </div>
                      <small style={{ opacity: 0.75 }}>
                        {g.classGroupLabel} ·{" "}
                        {g.claimState === "claimed" ? (
                          <b style={{ color: "#047857" }}>✓ Đã kích hoạt vào tài khoản</b>
                        ) : g.claimState === "waiting_first_login" ? (
                          <b style={{ color: "#1d4ed8" }}>⏳ Đã mở sẵn — tự mở ngay khi em đăng ký/đăng nhập</b>
                        ) : (
                          <b style={{ color: "#dc2626" }}>Đã thu hồi quyền</b>
                        )}
                      </small>
                    </div>

                    {g.status === "active" ? (
                      <button
                        type="button"
                        className="text-button muted"
                        disabled={revokeGrantMut.isPending}
                        onClick={() => revokeGrantMut.mutate(g.id)}
                      >
                        Thu hồi quyền
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        /* --- TAB 2: MÃ KÍCH HOẠT RIÊNG LẺ CÓ GHI CHÚ NGƯỜI NHẬN & CHÉP TIN NHẮN ZALO 1 CHẠM --- */
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
              gap: 10,
              alignItems: "end",
            }}
          >
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
              <b>Ghi chú tên học sinh nhận mã (tùy chọn)</b>
              <input
                value={recipientNote}
                onChange={(e) => setRecipientNote(e.target.value)}
                placeholder="VD: Em Bảo Ngọc 12A2 - đóng phí lẻ"
              />
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
              <b>Số mã riêng lẻ muốn tạo (1–50)</b>
              <input
                type="number"
                min={1}
                max={50}
                value={codeCount}
                onChange={(e) => setCodeCount(e.target.value)}
              />
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
              <b>Quyền của mã</b>
              <select value={codeTier} onChange={(e) => setCodeTier(e.target.value as "advanced" | "basic")}>
                <option value="advanced">Trọn gói 100% (Full đề / SGK + SBT)</option>
                <option value="basic">Tầng Cơ bản SGK</option>
              </select>
            </label>

            <button
              type="button"
              className="primary"
              disabled={activeCourseId <= 0 || createCodesMut.isPending}
              onClick={() => createCodesMut.mutate()}
            >
              {createCodesMut.isPending ? "Đang tạo mã…" : "+ Tạo mã kích hoạt riêng lẻ"}
            </button>
          </div>

          {freshCodes.length > 0 ? (
            <div
              style={{
                padding: 12,
                borderRadius: 12,
                background: "rgba(16,185,129,0.1)",
                border: "1px solid rgba(16,185,129,0.35)",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <strong style={{ fontSize: 13.5, color: "#047857" }}>
                ✓ Mã vừa tạo xong — mỗi mã chỉ dùng mở khóa được đúng 1 lần cho 1 tài khoản:
              </strong>
              {freshCodes.map((fc) => (
                <div
                  key={fc.code}
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    padding: "8px 10px",
                    borderRadius: 8,
                    background: "#ffffff",
                  }}
                >
                  <div>
                    <code style={{ fontSize: 15, fontWeight: 900, color: "#0f172a" }}>{fc.code}</code>
                    {fc.note ? <span style={{ fontSize: 12.5, marginLeft: 8, opacity: 0.8 }}>({fc.note})</span> : null}
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => void copyToClipboard(fc.code, `raw-${fc.code}`, `Đã chép mã ${fc.code}`)}
                    >
                      {copiedKey === `raw-${fc.code}` ? "Đã chép mã ✓" : "Chép mã"}
                    </button>
                    <button
                      type="button"
                      className="primary"
                      onClick={() =>
                        void copyToClipboard(
                          buildZaloSingleCodeMessage(fc.code, fc.note),
                          `zalo-${fc.code}`,
                          "Đã chép nguyên tin nhắn Zalo gửi học sinh!",
                        )
                      }
                    >
                      {copiedKey === `zalo-${fc.code}` ? "Đã chép tin Zalo ✓" : "📋 Chép tin nhắn Zalo gửi em"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {codesQuery.isPending ? (
            <div style={{ fontSize: 13, opacity: 0.7 }}>Đang tải danh sách mã kích hoạt…</div>
          ) : codesQuery.data?.codes.length ? (
            <div style={{ maxHeight: 300, overflowY: "auto", display: "grid", gap: 6 }}>
              {codesQuery.data.codes.map((item) => (
                <div
                  key={item.id}
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    padding: "8px 12px",
                    borderRadius: 10,
                    background: "rgba(255,255,255,0.9)",
                    border: "1px solid rgba(148,163,184,0.24)",
                    fontSize: 13,
                  }}
                >
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                    <code style={{ fontWeight: 800, fontSize: 13.5 }}>{item.code}</code>
                    {item.recipientNote ? (
                      <span
                        style={{
                          padding: "2px 8px",
                          borderRadius: 999,
                          background: "rgba(37,99,235,0.1)",
                          color: "#1d4ed8",
                          fontSize: 12,
                          fontWeight: 700,
                        }}
                      >
                        {item.recipientNote}
                      </span>
                    ) : null}
                    <span style={{ fontSize: 12.5, opacity: 0.78 }}>
                      {item.status === "unused"
                        ? "🟢 Chưa dùng"
                        : item.status === "used"
                          ? `✓ Đã dùng${item.usedByName ? ` bởi ${item.usedByName}` : ""}${item.usedAt ? ` (${new Date(item.usedAt).toLocaleDateString("vi-VN")})` : ""}`
                          : "⛔ Đã khóa"}
                    </span>
                  </div>

                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {item.status === "unused" ? (
                      <>
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => void copyToClipboard(item.code, `list-${item.code}`, `Đã chép mã ${item.code}`)}
                        >
                          {copiedKey === `list-${item.code}` ? "Đã chép ✓" : "Sao chép mã"}
                        </button>
                        <button
                          type="button"
                          className="text-button"
                          onClick={() =>
                            void copyToClipboard(
                              buildZaloSingleCodeMessage(item.code, item.recipientNote),
                              `list-zalo-${item.code}`,
                              "Đã chép tin nhắn Zalo gửi mã!",
                            )
                          }
                        >
                          {copiedKey === `list-zalo-${item.code}` ? "Đã chép Zalo ✓" : "Chép tin Zalo"}
                        </button>
                        <button
                          type="button"
                          className="text-button muted"
                          disabled={toggleCodeDisabledMut.isPending}
                          onClick={() => toggleCodeDisabledMut.mutate({ id: item.id, disabled: true })}
                        >
                          Vô hiệu hóa
                        </button>
                      </>
                    ) : null}
                    {item.status === "disabled" ? (
                      <button
                        type="button"
                        className="text-button"
                        disabled={toggleCodeDisabledMut.isPending}
                        onClick={() => toggleCodeDisabledMut.mutate({ id: item.id, disabled: false })}
                      >
                        Mở lại mã
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: 13, opacity: 0.75 }}>
              Chưa có mã kích hoạt riêng lẻ nào cho gói này. Thầy có thể tạo lẻ 1 mã kèm ghi chú tên học sinh ở trên.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * Hộp "🔑 Nhập mã kích hoạt thầy cấp" cho học sinh ngay trên Mặt tiền Showroom hoặc bên trong Modal VietQR.
 */
export function StudentQuickActivationCodeBox({
  accessCode,
  sessionToken,
  defaultEmail = "",
  expectedCourseId,
  compact = false,
  onUnlocked,
}: {
  accessCode?: string;
  sessionToken?: string;
  defaultEmail?: string;
  expectedCourseId?: number;
  compact?: boolean;
  onUnlocked: (claimedSessionToken: string | null, courseId: number) => void;
}) {
  const queryClient = useQueryClient();
  const loggedIn = Boolean(accessCode || sessionToken);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState(defaultEmail);
  const [existingAccountNotice, setExistingAccountNotice] = useState<string | null>(null);

  const redeemMut = useMutation({
    mutationFn: () =>
      (
        api as unknown as {
          redeemAnyActivationCode: (args: {
            code: string;
            expectedCourseId?: number;
            learnerName?: string;
            learnerEmail?: string;
            deviceHint?: string;
            accessCode?: string;
            sessionToken?: string;
          }) => Promise<{
            ok: true;
            courseId: number;
            courseTitle: string;
            grantedTier: "basic" | "advanced";
            issuedSessionToken: string | null;
            requiresLoginForExistingEmail: boolean;
            unlockedEmail: string | null;
          }>;
        }
      ).redeemAnyActivationCode({
        code: code.trim(),
        expectedCourseId,
        learnerName: !loggedIn ? name.trim() || undefined : undefined,
        learnerEmail: !loggedIn ? email.trim() || undefined : undefined,
        deviceHint: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 100) : "",
        accessCode,
        sessionToken,
      }),
    onSuccess: async (res) => {
      setCode("");
      await queryClient.invalidateQueries({ queryKey: ["showroom-catalog"] });
      await queryClient.invalidateQueries({ queryKey: ["my-enrollments"] });
      await queryClient.invalidateQueries({ queryKey: ["course-commercial-detail"] });
      await queryClient.invalidateQueries({ queryKey: ["course-learner", res.courseId] });

      if (res.requiresLoginForExistingEmail) {
        const msg = `Đã kích hoạt thành công "${res.courseTitle}" vào tài khoản ${res.unlockedEmail ?? email}! Em bấm Đăng nhập ở góc trên bằng mật khẩu hoặc mã Email để vào làm đề ngay nhé.`;
        setExistingAccountNotice(msg);
        toast.success("Đã kích hoạt mã vào tài khoản của em!", msg);
        return;
      }

      toast.success(
        "Mở khóa thành công!",
        `Chào mừng em vào thẳng trọn gói "${res.courseTitle}".`,
      );
      onUnlocked(res.issuedSessionToken, res.courseId);
    },
    onError: (err) => toast.fromError(err, "Chưa mở khóa được bằng mã kích hoạt này"),
  });

  return (
    <div
      style={{
        padding: compact ? 12 : 16,
        borderRadius: 14,
        background: "linear-gradient(135deg, rgba(37,99,235,0.08), rgba(16,185,129,0.08))",
        border: "1.5px solid rgba(37,99,235,0.28)",
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <strong style={{ fontSize: compact ? 13 : 14.5, color: "#1e3a8a" }}>
          🔑 Nhập mã kích hoạt riêng thầy Đông cấp (mở thẳng trọn gói, không cần quét QR)
        </strong>
        <span style={{ fontSize: 12, opacity: 0.8 }}>
          {loggedIn
            ? "Dán mã dạng HT-XXXXXX-XXXXXX thầy gửi để mở thẳng vào phòng đề của tài khoản đang đăng nhập."
            : "Nếu thầy đã thêm Email của em theo danh sách lớp học thêm, em chỉ cần bấm Đăng nhập ở góc trên là gói tự mở, không cần mã! Nếu thầy cấp mã lẻ riêng, dán mã kèm Email bên dưới:"}
        </span>
      </div>

      {!loggedIn ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 8 }}>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Họ và tên của em"
          />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email của em (bắt buộc) *"
          />
        </div>
      ) : null}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="Dán mã kích hoạt: HT-XXXXXX-XXXXXX"
          autoCapitalize="characters"
          autoComplete="off"
          style={{
            flex: "1 1 210px",
            fontWeight: 800,
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
          }}
        />
        <button
          type="button"
          className="primary"
          disabled={
            redeemMut.isPending ||
            code.trim().length < 6 ||
            (!loggedIn && !email.trim().includes("@"))
          }
          onClick={() => redeemMut.mutate()}
        >
          {redeemMut.isPending ? "Đang mở khóa…" : "Kích hoạt & Vào học ngay"}
        </button>
      </div>

      {existingAccountNotice ? (
        <div
          style={{
            padding: "8px 12px",
            borderRadius: 10,
            background: "rgba(16,185,129,0.14)",
            color: "#065f46",
            fontSize: 12.5,
            fontWeight: 700,
          }}
        >
          ✓ {existingAccountNotice}
        </div>
      ) : null}
    </div>
  );
}
