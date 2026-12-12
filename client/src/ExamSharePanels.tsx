// ===== Panel chia sẻ đề (link thi + mã chia sẻ) — Đợt 2 (05/12) =====
// Tách nguyên vẹn từ QuestionBank.tsx sang file riêng để phá vòng import
// tròn: ExamLibrary cần 2 panel này, mà QuestionBank (tab "Thư viện đề")
// lại cần ExamLibrary — giữ cả hai trong QuestionBank sẽ thành vòng tròn
// QuestionBank → ExamLibrary → QuestionBank. Hành vi giữ y hệt, chỉ đổi
// chỗ ở; ExamShareLinkSource/BankExam định nghĩa lại tại đây từ cùng kiểu
// ApiResponse để file này không import ngược QuestionBank.
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, examShareUrl, type ApiResponse, type ExamShareLinkConfig, type ExamShareLinkConfigPatch, type ExamShareLinkItem, type ExamShareResultVisibility } from "./api";
import { qrcodegen } from "./qrcodegen";
import { formatActionError, toast } from "./Toast";

type BankExam = ApiResponse<typeof api, "listQuestionBank">["exams"][number];

// ===== Link thi kiểu Azota: xuất bản đề qua /thi/<token> =====
// Học sinh mở link, đăng nhập bằng email + mã OTP rồi làm bài có đồng hồ
// đếm ngược, tự lưu và giám sát chuyển tab. Mọi học sinh đã đăng nhập đều
// bình đẳng — không phân hạng, không phân biệt miễn phí / trả phí.

const RESULT_VISIBILITY_LABELS: Record<ExamShareResultVisibility, string> = {
  immediate: "Hiện điểm ngay sau khi nộp",
  after_close: "Hiện sau khi hết thời gian làm bài",
  never: "Không hiện điểm (chỉ giáo viên xem)",
};

const fmtShareDateTime = (value: number | string | null | undefined): string => {
  if (value === null || value === undefined) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

// Điểm máy chủ trả theo phần trăm điểm (100 = 1,0 điểm) — hiện dạng 8,50;
// tổng điểm tối đa là tổng thật của đề theo thang Bộ GD (không cố định 1000).
export const fmtShareScore = (value: number | null | undefined): string =>
  value === null || value === undefined ? "—" : (value / 100).toLocaleString("vi-VN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Mã QR vẽ bằng SVG từ thư viện Nayuki đã vendor (client/src/qrcodegen.ts).
function QrCodeSvg({ text, size = 200 }: { text: string; size?: number }) {
  const svg = useMemo(() => {
    try {
      const qr = qrcodegen.QrCode.encodeText(text, qrcodegen.QrCode.Ecc.MEDIUM);
      const border = 4;
      const total = qr.size + border * 2;
      const parts: string[] = [];
      for (let y = 0; y < qr.size; y++) {
        for (let x = 0; x < qr.size; x++) {
          if (qr.getModule(x, y)) parts.push(`M${x + border} ${y + border}h1v1H${x + border}z`);
        }
      }
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${size}" height="${size}" role="img" aria-label="Mã QR của link thi"><rect width="100%" height="100%" fill="#ffffff"/><path d="${parts.join(" ")}" fill="#000000"/></svg>`;
    } catch {
      return null;
    }
  }, [text, size]);
  if (!svg) return <p className="form-note">Không tạo được mã QR cho link này — vẫn sao chép link để gửi cho học sinh.</p>;
  return <div className="qr-code" dangerouslySetInnerHTML={{ __html: svg }} />;
}

type ExamShareAccessMode = "open" | "registered";

const ACCESS_MODE_LABELS: Record<ExamShareAccessMode, string> = {
  open: "Ai cũng được vào làm (nhập họ tên + lớp)",
  registered: "Chỉ học sinh đã đăng ký email (đăng nhập OTP)",
};

type ShareConfigDraft = {
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  monitorTabSwitch: boolean;
  maxTabSwitches: string;
  openAt: string;
  closeAt: string;
  // Thời gian làm bài (phút) riêng cho link đề thư viện — đề đã tạo dùng
  // thời gian của đề nên để trống (máy chủ bỏ qua).
  durationMinutes: string;
  password: string;
  clearPassword: boolean;
  resultVisibility: ExamShareResultVisibility;
  showAnswers: boolean;
  hideWrongAnswers: boolean;
  accessMode: ExamShareAccessMode;
};

const defaultShareDraft = (): ShareConfigDraft => ({
  shuffleQuestions: true,
  shuffleOptions: true,
  monitorTabSwitch: true,
  maxTabSwitches: "",
  openAt: "",
  closeAt: "",
  durationMinutes: "",
  password: "",
  clearPassword: false,
  resultVisibility: "immediate",
  showAnswers: true,
  hideWrongAnswers: false,
  accessMode: "open",
});

// ISO (máy chủ) → giá trị cho <input type="datetime-local"> theo giờ máy.
const toLocalInput = (iso: number | string | null | undefined): string => {
  if (iso === null || iso === undefined) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const draftFromConfig = (config?: ExamShareLinkConfig | null): ShareConfigDraft => {
  const base = defaultShareDraft();
  if (!config) return base;
  return {
    ...base,
    shuffleQuestions: config.shuffleQuestions ?? true,
    shuffleOptions: config.shuffleOptions ?? true,
    monitorTabSwitch: config.monitorTabSwitch ?? true,
    maxTabSwitches: config.maxTabSwitches ? String(config.maxTabSwitches) : "",
    openAt: toLocalInput(config.openAt),
    closeAt: toLocalInput(config.closeAt),
    durationMinutes: config.durationMinutes ? String(config.durationMinutes) : "",
    resultVisibility: config.resultVisibility ?? "immediate",
    showAnswers: config.showAnswers ?? true,
    hideWrongAnswers: config.hideWrongAnswers ?? false,
    accessMode: config.accessMode ?? "open",
  };
};

const draftToConfig = (draft: ShareConfigDraft): ExamShareLinkConfig => ({
  shuffleQuestions: draft.shuffleQuestions,
  shuffleOptions: draft.shuffleOptions,
  monitorTabSwitch: draft.monitorTabSwitch,
  maxTabSwitches: draft.monitorTabSwitch && draft.maxTabSwitches.trim() ? Math.max(1, Number(draft.maxTabSwitches) || 1) : null,
  openAt: draft.openAt ? new Date(draft.openAt).toISOString() : null,
  closeAt: draft.closeAt ? new Date(draft.closeAt).toISOString() : null,
  durationMinutes: draft.durationMinutes.trim() ? Math.min(600, Math.max(1, Number(draft.durationMinutes) || 90)) : null,
  password: draft.password ? draft.password : undefined,
  resultVisibility: draft.resultVisibility,
  showAnswers: draft.showAnswers,
  hideWrongAnswers: draft.showAnswers ? draft.hideWrongAnswers : false,
  accessMode: draft.accessMode,
});

// Máy chủ trả link dạng PHẲNG (không có object config lồng) — dựng lại
// config từ các trường của link để dùng chung form sửa / tóm tắt.
const configFromLink = (link: ExamShareLinkItem): ExamShareLinkConfig => ({
  shuffleQuestions: link.shuffleQuestions,
  shuffleOptions: link.shuffleOptions,
  monitorTabSwitch: link.monitorTabSwitch,
  maxTabSwitches: link.maxTabSwitches,
  openAt: link.openAt,
  closeAt: link.closeAt,
  durationMinutes: link.durationMinutes,
  password: undefined,
  resultVisibility: link.resultVisibility,
  showAnswers: link.showAnswers,
  hideWrongAnswers: link.hideWrongAnswers,
  accessMode: link.accessMode,
});

const configSummary = (config?: ExamShareLinkConfig | null): string => {
  if (!config) return "Chưa rõ cấu hình.";
  const parts: string[] = [];
  parts.push(config.shuffleQuestions ? "Trộn thứ tự câu" : "Giữ thứ tự câu");
  parts.push(config.shuffleOptions ? "Trộn phương án" : "Giữ phương án");
  parts.push(config.monitorTabSwitch ? `Giám sát chuyển tab${config.maxTabSwitches ? ` (tối đa ${config.maxTabSwitches} lần)` : ""}` : "Không giám sát chuyển tab");
  parts.push(`Hiện điểm: ${config.resultVisibility ? (RESULT_VISIBILITY_LABELS[config.resultVisibility] ?? config.resultVisibility) : "mặc định"}`);
  parts.push(config.accessMode === "registered" ? "Chỉ học sinh đã đăng ký email" : "Ai cũng được vào làm");
  if (config.durationMinutes) parts.push(`Thời gian làm bài: ${config.durationMinutes} phút`);
  parts.push(config.showAnswers ? (config.hideWrongAnswers ? "Xem đáp án (ẩn đáp án câu sai)" : "Xem đáp án + lời giải") : "Không xem đáp án");
  if (config.openAt || config.closeAt) parts.push(`Mở: ${config.openAt ? fmtShareDateTime(config.openAt) : "không giới hạn"} → ${config.closeAt ? fmtShareDateTime(config.closeAt) : "không giới hạn"}`);
  return parts.join(" · ");
};

function ShareLinkConfigForm({ draft, onChange, editing, onSubmit, submitting, submitLabel, showDuration }: {
  draft: ShareConfigDraft;
  onChange: (next: ShareConfigDraft) => void;
  editing: boolean;
  onSubmit: () => void;
  submitting: boolean;
  submitLabel: string;
  // Đề thư viện không có thời gian riêng trong bảng đề nên link mang thời
  // gian làm bài của nó (mặc định 90 phút); đề đã tạo dùng thời gian của
  // đề nên không hiện ô này.
  showDuration?: boolean;
}) {
  const set = <K extends keyof ShareConfigDraft>(key: K, value: ShareConfigDraft[K]) => onChange({ ...draft, [key]: value });
  return <form className="share-link-form" onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>
    <div className="matrix-checks share-link-switches">
      <label className="share-link-switch"><input type="checkbox" checked={draft.shuffleQuestions} onChange={(e) => set("shuffleQuestions", e.target.checked)} /> Trộn thứ tự câu hỏi</label>
      <label className="share-link-switch"><input type="checkbox" checked={draft.shuffleOptions} onChange={(e) => set("shuffleOptions", e.target.checked)} /> Trộn phương án trả lời</label>
      <label className="share-link-switch"><input type="checkbox" checked={draft.monitorTabSwitch} onChange={(e) => set("monitorTabSwitch", e.target.checked)} /> Giám sát chuyển tab (rời khỏi trang làm bài)</label>
      <label className="share-link-switch-max"><span>Số lần chuyển tab tối đa (trống = không giới hạn)</span><input type="number" min={1} max={50} value={draft.maxTabSwitches} disabled={!draft.monitorTabSwitch} onChange={(e) => set("maxTabSwitches", e.target.value)} placeholder="Ví dụ: 3" aria-label="Số lần chuyển tab tối đa" /></label>
    </div>
    <div className="share-link-grid">
      {showDuration ? <label><span>Thời gian làm bài (phút)</span><input type="number" min={1} max={600} value={draft.durationMinutes} onChange={(e) => set("durationMinutes", e.target.value)} placeholder="Mặc định: 90" aria-label="Thời gian làm bài (phút)" /></label> : null}
      <label><span>Mở đề lúc (trống = mở ngay)</span><input type="datetime-local" value={draft.openAt} onChange={(e) => set("openAt", e.target.value)} /></label>
      <label><span>Đóng đề lúc (trống = không tự đóng)</span><input type="datetime-local" value={draft.closeAt} onChange={(e) => set("closeAt", e.target.value)} /></label>
      <label><span>Mật khẩu đề thi (không bắt buộc)</span><input type="password" value={draft.password} onChange={(e) => set("password", e.target.value)} autoComplete="off" placeholder={editing ? "Để trống để giữ mật khẩu cũ" : "Để trống nếu không đặt mật khẩu"} /></label>
      {editing ? <label className="share-link-check"><input type="checkbox" checked={draft.clearPassword} onChange={(e) => set("clearPassword", e.target.checked)} /> Gỡ mật khẩu đã đặt</label> : null}
      <label><span>Ai được vào làm bài</span><select value={draft.accessMode} onChange={(e) => set("accessMode", e.target.value as ExamShareAccessMode)}>{(Object.keys(ACCESS_MODE_LABELS) as ExamShareAccessMode[]).map((value) => <option key={value} value={value}>{ACCESS_MODE_LABELS[value]}</option>)}</select></label>
      <label><span>Khi nào hiện điểm cho học sinh</span><select value={draft.resultVisibility} onChange={(e) => set("resultVisibility", e.target.value as ExamShareResultVisibility)}>{(Object.keys(RESULT_VISIBILITY_LABELS) as ExamShareResultVisibility[]).map((value) => <option key={value} value={value}>{RESULT_VISIBILITY_LABELS[value]}</option>)}</select></label>
      <label className="share-link-check"><input type="checkbox" checked={draft.showAnswers} onChange={(e) => set("showAnswers", e.target.checked)} /> Cho xem đáp án đúng và lời giải</label>
      <label className="share-link-check"><input type="checkbox" checked={draft.hideWrongAnswers} disabled={!draft.showAnswers} onChange={(e) => set("hideWrongAnswers", e.target.checked)} /> Ẩn đáp án của câu làm sai (chỉ hiện đáp án câu đúng)</label>
    </div>
    <button className="primary" disabled={submitting}>{submitting ? "Đang lưu…" : submitLabel}</button>
  </form>;
}

const attemptStatusLabel = (status: string): string => status === "submitted" ? "Đã nộp" : status === "in_progress" ? "Đang làm" : status === "auto_submitted" ? "Tự nộp" : status === "expired" ? "Hết hạn" : status;

function ShareLinkResults({ linkId }: { linkId: number }) {
  const results = useQuery({ queryKey: ["exam-link-results", linkId], queryFn: () => api.getExamLinkResults({ linkId }) });
  if (results.isPending) return <div className="loading">Đang tải kết quả…</div>;
  if (results.error || !results.data) return <p className="error">{String(results.error)}</p>;
  const rows = results.data.results ?? [];
  if (!rows.length) return <p className="form-note">Chưa có học sinh nào mở link này để làm bài.</p>;
  const submitted = rows.filter((row) => row.status === "submitted" || row.status === "auto_submitted").length;
  return <>
    <p className="form-note">{rows.length} lượt làm bài · {submitted} lượt đã nộp.</p>
    <div className="share-results-wrap"><table className="share-results-table"><thead><tr><th>Học sinh</th><th>Lớp</th><th>Email</th><th>Trạng thái</th><th>Điểm</th><th>Chuyển tab</th><th>Bắt đầu</th><th>Nộp bài</th></tr></thead><tbody>
      {rows.map((row, index) => <tr key={`${row.attemptId}-${index}`}><td>{row.studentName}{row.isGuest ? " (khách)" : ""}</td><td>{row.studentClass ?? "—"}</td><td>{row.studentEmail ?? "—"}</td><td>{attemptStatusLabel(row.status)}</td><td>{typeof row.score === "number" && typeof row.total === "number" ? `${fmtShareScore(row.score)}/${fmtShareScore(row.total)}` : "—"}</td><td>{row.tabSwitchCount}</td><td>{fmtShareDateTime(row.startedAt)}</td><td>{fmtShareDateTime(row.submittedAt)}</td></tr>)}
    </tbody></table></div>
  </>;
}

// Nguồn của một link thi: đề đã tạo (Ngân hàng đề) hoặc đề trong thư viện
// (Thư viện đề). Panel dùng chung cho cả hai — chỉ khác tham số lọc/tạo
// link và ô thời gian làm bài (đề thư viện không có thời gian riêng).
export type ExamShareLinkSource =
  | { kind: "generated"; exam: BankExam }
  | { kind: "library"; exam: { id: number; title: string; status: "draft" | "published" } };

export function ExamShareLinksPanel({ source }: { source: ExamShareLinkSource }) {
  const queryClient = useQueryClient();
  const isLibrary = source.kind === "library";
  const exam = source.exam;
  const linkArgs = isLibrary ? { libraryExamId: exam.id } : { examId: exam.id };
  const linksKey = ["exam-share-links", source.kind, exam.id] as const;
  const freshDraft = (): ShareConfigDraft => isLibrary ? { ...defaultShareDraft(), durationMinutes: "90" } : defaultShareDraft();
  const links = useQuery({ queryKey: linksKey, queryFn: () => api.listExamShareLinks(linkArgs) });
  const [showCreate, setShowCreate] = useState(false);
  const [createDraft, setCreateDraft] = useState<ShareConfigDraft>(freshDraft);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<ShareConfigDraft>(defaultShareDraft);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [resultsId, setResultsId] = useState<number | null>(null);

  const create = useMutation({
    mutationFn: () => api.createExamShareLink({ ...linkArgs, config: draftToConfig(createDraft) }),
    onSuccess: async () => { setShowCreate(false); setCreateDraft(freshDraft()); await queryClient.invalidateQueries({ queryKey: linksKey }); toast.success("Đã tạo link thi", "Gửi link hoặc mã QR cho học sinh — các em làm bài có đồng hồ đếm ngược."); },
    onError: (error) => toast.fromError(error, "Không tạo được link thi"),
  });
  const update = useMutation({
    mutationFn: (vars: { linkId: number; draft: ShareConfigDraft }) => {
      // Bản sửa (patch) khác bản tạo: password null = gỡ mật khẩu, chuỗi
      // mới = đổi mật khẩu, bỏ trống = giữ nguyên — nên dựng partial theo
      // đúng kiểu patch thay vì Partial của kiểu tạo.
      const full = draftToConfig(vars.draft);
      const partial: ExamShareLinkConfigPatch = {
        shuffleQuestions: full.shuffleQuestions,
        shuffleOptions: full.shuffleOptions,
        monitorTabSwitch: full.monitorTabSwitch,
        maxTabSwitches: full.maxTabSwitches,
        openAt: full.openAt,
        closeAt: full.closeAt,
        durationMinutes: full.durationMinutes,
        resultVisibility: full.resultVisibility,
        showAnswers: full.showAnswers,
        hideWrongAnswers: full.hideWrongAnswers,
        accessMode: full.accessMode,
      };
      if (vars.draft.clearPassword) partial.password = null;
      else if (vars.draft.password) partial.password = vars.draft.password;
      return api.updateExamShareLink({ linkId: vars.linkId, config: partial });
    },
    onSuccess: async () => { setEditingId(null); await queryClient.invalidateQueries({ queryKey: linksKey }); toast.success("Đã lưu cấu hình link thi", "Cấu hình mới áp dụng cho các lượt làm bài mở sau đó."); },
    onError: (error) => toast.fromError(error, "Không lưu được cấu hình link thi"),
  });
  const setEnabled = useMutation({
    mutationFn: (vars: { linkId: number; enabled: boolean }) => api.setExamShareLinkEnabled(vars),
    onSuccess: async (_result, vars) => { await queryClient.invalidateQueries({ queryKey: linksKey }); toast.success(vars.enabled ? "Đã mở link thi" : "Đã tắt link thi", vars.enabled ? "Học sinh lại làm được bài qua link này." : "Học sinh mở link sẽ thấy thông báo link đã tắt."); },
    onError: (error) => toast.fromError(error, "Không đổi được trạng thái link thi"),
  });
  const remove = useMutation({
    mutationFn: (linkId: number) => api.deleteExamShareLink({ linkId }),
    onSuccess: async () => { setDeleteId(null); await queryClient.invalidateQueries({ queryKey: linksKey }); toast.success("Đã xóa link thi", "Link này không mở được nữa. Link đã có lượt làm bài thì không xóa được — hãy tắt link thay vì xóa."); },
    onError: (error) => { setDeleteId(null); toast.fromError(error, "Không xóa được link thi"); },
  });

  const copyLink = async (url: string, linkId: number) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(linkId);
      setTimeout(() => setCopiedId((current) => current === linkId ? null : current), 2500);
      return;
    } catch { /* Clipboard API bị chặn — học sinh/giáo viên chép tay từ ô link. */ }
    toast.info("Chưa sao chép tự động được", "Hãy bấm vào ô link, chọn hết và sao chép bằng tay.");
  };

  return <section className="data-panel share-link-panel share-link-bright">
    <div className="panel-head"><div><h3 className="share-link-title">Link thi trực tuyến{source.kind === "generated" ? ` — Mã ${source.exam.versionCode}` : ` — ${source.exam.title}`}</h3><span className="share-link-desc">HS mở link làm bài: đếm ngược, tự lưu, giám sát chuyển tab.</span><details className="bank-help"><summary>Link thi hoạt động thế nào?</summary><p>Học sinh mở link làm bài có đồng hồ đếm ngược, tự lưu từng câu và giám sát chuyển tab. Mặc định ai cũng vào được (nhập họ tên + lớp); có thể giới hạn chỉ học sinh đã đăng ký email. Không cần mở đề trong app cho học sinh thấy trước.</p></details></div></div>
    {source.kind === "library" && source.exam.status === "draft" ? <p className="gate-note">Đề đang là bản nháp — học sinh chỉ làm được qua link, chưa thấy trong thư viện.</p> : null}
    {links.isPending ? <div className="loading">Đang tải các link thi…</div> : links.error ? <p className="error">{String(links.error)}</p> : <>
      {links.data?.links.length ? links.data.links.map((link) => {
        const url = examShareUrl(link.token);
        const editing = editingId === link.linkId;
        return <article className="share-link-card" key={link.linkId}>
          <div className="share-link-head"><div><b>Link {link.enabled ? "đang mở" : "đang tắt"}</b><span>{link.started} lượt làm bài · {link.submitted} lượt đã nộp{link.hasPassword ? " · Có mật khẩu" : ""} · Tạo {fmtShareDateTime(link.createdAt)}</span></div><span className={link.enabled ? "published-dot" : "draft-dot"}>{link.enabled ? "Đang mở" : "Đã tắt"}</span></div>
          <p className="form-note">{configSummary(configFromLink(link))}</p>
          <div className="registration-link-row">
            <input className="share-link-url" readOnly value={url} aria-label="Link thi của đề này" onFocus={(e) => e.target.select()} />
            <button type="button" className="secondary" onClick={() => { void copyLink(url, link.linkId); }}>{copiedId === link.linkId ? "Đã sao chép ✓" : "Sao chép link"}</button>
            <button type="button" className={link.enabled ? "secondary" : "primary"} disabled={setEnabled.isPending} onClick={() => setEnabled.mutate({ linkId: link.linkId, enabled: !link.enabled })}>{link.enabled ? "Tắt link" : "Mở link"}</button>
            <button type="button" className="secondary" aria-expanded={editing} onClick={() => { if (editing) { setEditingId(null); } else { setEditingId(link.linkId); setEditDraft(draftFromConfig(configFromLink(link))); } }}>{editing ? "Đóng sửa" : "Sửa cấu hình"}</button>
            <button type="button" className="secondary" aria-expanded={resultsId === link.linkId} onClick={() => { if (resultsId !== link.linkId) void queryClient.invalidateQueries({ queryKey: linksKey }); setResultsId((current) => current === link.linkId ? null : link.linkId); }}>{resultsId === link.linkId ? "Ẩn kết quả" : "Xem kết quả"}</button>
            {deleteId === link.linkId ? <><button type="button" className="danger" disabled={remove.isPending} onClick={() => remove.mutate(link.linkId)}>{remove.isPending ? "Đang xóa…" : "Xóa thật"}</button><button type="button" className="text-button" onClick={() => setDeleteId(null)}>Hủy</button></> : <button type="button" className="text-button danger-text" onClick={() => setDeleteId(link.linkId)}>Xóa link</button>}
          </div>
          <QrCodeSvg text={url} />
          {editing ? <ShareLinkConfigForm draft={editDraft} onChange={setEditDraft} editing showDuration={isLibrary} onSubmit={() => update.mutate({ linkId: link.linkId, draft: editDraft })} submitting={update.isPending} submitLabel="Lưu cấu hình" /> : null}
          {update.error && editing ? <p className="error">{String(update.error)}</p> : null}
          {resultsId === link.linkId ? <ShareLinkResults linkId={link.linkId} /> : null}
        </article>;
      }) : <p className="gate-note">Chưa có link thi nào cho đề này.</p>}
    </>}
    {showCreate ? <>
      <ShareLinkConfigForm draft={createDraft} onChange={setCreateDraft} editing={false} showDuration={isLibrary} onSubmit={() => create.mutate()} submitting={create.isPending} submitLabel="Tạo link thi" />
      {create.error ? <p className="error">{String(create.error)}</p> : null}
      <button type="button" className="text-button" onClick={() => setShowCreate(false)}>Hủy</button>
    </> : <button type="button" className="primary" onClick={() => setShowCreate(true)}>+ Tạo link thi mới</button>}
  </section>;
}

// ===== Chia sẻ đề giữa các giáo viên (đa giáo viên Giai đoạn 2 — fork) =====
// Chủ đề bật mã chia sẻ 6 ký tự cho đề này; giáo viên khác nhập mã vào ô
// "Nhận đề chia sẻ" trong Thư viện đề thi thì nhận được một bản sao đầy đủ
// trong thư viện của họ. Dùng chung cho đề thư viện và đề đã tạo — chỉ
// khác examKind khi gọi máy chủ.
export function ExamShareCodePanel({ kind, examId, shareCode }: { kind: "library" | "generated"; examId: number; shareCode: string | null }) {
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const setCode = useMutation({
    mutationFn: (vars: { regenerate?: boolean; clear?: boolean }) => api.setExamShareCode({ examKind: kind, examId, regenerate: vars.regenerate, clear: vars.clear }),
    onSuccess: async (result, vars) => {
      await queryClient.invalidateQueries({ queryKey: ["exam-library"] });
      await queryClient.invalidateQueries({ queryKey: ["exam-library-item", examId] });
      await queryClient.invalidateQueries({ queryKey: ["question-bank"] });
      if (vars.clear) toast.success("Đã tắt chia sẻ đề", "Mã cũ không dùng được nữa. Giáo viên nào đã nhận bản sao trước đó thì bản sao của họ không bị ảnh hưởng.");
      else if (result.shareCode) toast.success("Đã có mã chia sẻ", "Gửi mã này cho giáo viên khác — họ nhập mã vào ô “Nhận đề chia sẻ” trong Thư viện đề thi là nhận được một bản sao.");
    },
    onError: (error) => toast.fromError(error, "Chưa đổi được mã chia sẻ"),
  });
  const copyCode = async () => {
    if (!shareCode) return;
    try {
      await navigator.clipboard.writeText(shareCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
      return;
    } catch { /* Clipboard API bị chặn — giáo viên chép tay từ ô mã. */ }
    toast.info("Chưa sao chép tự động được", "Hãy bấm vào ô mã, chọn hết và sao chép bằng tay.");
  };
  return <section className="data-panel share-link-panel share-link-bright">
    <div className="panel-head"><div><h3 className="share-link-title">Chia sẻ đề cho giáo viên khác</h3><span className="share-link-desc">GV khác nhập mã nhận bản sao đầy đủ của đề này.</span><details className="bank-help"><summary>Bản sao hoạt động thế nào?</summary><p>Giáo viên khác nhập mã này vào ô “Nhận đề chia sẻ” trong Thư viện đề thi thì nhận được một bản sao đầy đủ của đề này trong thư viện của họ — rồi tự tạo link thi cho học sinh của họ. Bản sao độc lập với đề gốc: bạn sửa đề gốc cũng không đổi bản sao của họ, và họ chỉ thấy học sinh làm link của họ.</p></details></div></div>
    {shareCode ? <>
      <div className="registration-link-row">
        <input className="share-link-url" readOnly value={shareCode} aria-label="Mã chia sẻ đề này" onFocus={(e) => e.target.select()} />
        <button type="button" className="secondary" onClick={() => { void copyCode(); }}>{copied ? "Đã sao chép ✓" : "Sao chép mã"}</button>
        <button type="button" className="secondary" disabled={setCode.isPending} onClick={() => setCode.mutate({ regenerate: true })}>{setCode.isPending ? "Đang đổi…" : "Đổi mã mới"}</button>
        {confirmClear
          ? <><button type="button" className="danger" disabled={setCode.isPending} onClick={() => { setConfirmClear(false); setCode.mutate({ clear: true }); }}>{setCode.isPending ? "Đang tắt…" : "Tắt chia sẻ thật"}</button><button type="button" className="text-button" onClick={() => setConfirmClear(false)}>Hủy</button></>
          : <button type="button" className="text-button danger-text" onClick={() => setConfirmClear(true)}>Tắt chia sẻ</button>}
      </div>
      <p className="form-note">Mã đang bật — ai có mã cũng xem được tên đề và số câu rồi nhận bản sao. Muốn ngừng chia sẻ thì bấm “Tắt chia sẻ”.</p>
    </> : <>
      <p className="form-note">Đề này chưa chia sẻ cho giáo viên khác. Bấm nút dưới để tạo mã chia sẻ 6 ký tự.</p>
      <button type="button" className="primary" disabled={setCode.isPending} onClick={() => setCode.mutate({})}>{setCode.isPending ? "Đang tạo mã…" : "Tạo mã chia sẻ"}</button>
    </>}
    {setCode.error ? <p className="error">{formatActionError(setCode.error)}</p> : null}
  </section>;
}
