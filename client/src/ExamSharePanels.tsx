// ===== Panel chia sẻ đề (link thi + mã chia sẻ) — Đợt 2 (05/12) =====
// Tách nguyên vẹn từ QuestionBank.tsx sang file riêng để phá vòng import
// tròn: ExamLibrary cần 2 panel này, mà QuestionBank (tab "Thư viện đề")
// lại cần ExamLibrary — giữ cả hai trong QuestionBank sẽ thành vòng tròn
// QuestionBank → ExamLibrary → QuestionBank. Hành vi giữ y hệt, chỉ đổi
// chỗ ở; ExamShareLinkSource/BankExam định nghĩa lại tại đây từ cùng kiểu
// ApiResponse để file này không import ngược QuestionBank.
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, examShareUrl, type ApiResponse, type ExamFormulaGateMode, type ExamShareLinkConfig, type ExamShareLinkConfigPatch, type ExamShareLinkItem, type ExamShareResultVisibility } from "./api";
import { MathText } from "./MathText";
import { qrcodegen } from "./qrcodegen";
import { formatActionError, toast } from "./Toast";

type BankExam = ApiResponse<typeof api, "listQuestionBank">["exams"][number];

// ===== Link thi trực tuyến: xuất bản đề qua /thi/<token> =====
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

const FORMULA_GATE_LABELS: Record<ExamFormulaGateMode, string> = {
  recommended: "Khuyên dùng (có thể bỏ qua)",
  required: "Bắt buộc thuộc mới mở đề",
  off: "Tắt",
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
  formulaGateMode: ExamFormulaGateMode;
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
  formulaGateMode: "recommended",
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
    formulaGateMode: config.formulaGateMode ?? "recommended",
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
  formulaGateMode: draft.formulaGateMode,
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
  formulaGateMode: link.formulaGateMode ?? "recommended",
});

const configSummary = (config?: ExamShareLinkConfig | null): string => {
  if (!config) return "Chưa rõ cấu hình.";
  const parts: string[] = [];
  parts.push(config.shuffleQuestions ? "Trộn thứ tự câu" : "Giữ thứ tự câu");
  parts.push(config.shuffleOptions ? "Trộn phương án" : "Giữ phương án");
  parts.push(config.monitorTabSwitch ? `Giám sát chuyển tab${config.maxTabSwitches ? ` (tối đa ${config.maxTabSwitches} lần)` : ""}` : "Không giám sát chuyển tab");
  parts.push(`Khảo công thức: ${FORMULA_GATE_LABELS[config.formulaGateMode ?? "recommended"]}`);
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
      <label style={{ gridColumn: "1 / -1" }}>
        <span>Khảo công thức 90 giây trước khi tính giờ</span>
        <select value={draft.formulaGateMode} onChange={(e) => set("formulaGateMode", e.target.value as ExamFormulaGateMode)}>
          {(["recommended", "required", "off"] as ExamFormulaGateMode[]).map((value) => (
            <option key={value} value={value}>{FORMULA_GATE_LABELS[value]}</option>
          ))}
        </select>
        <small className="form-note" style={{ marginTop: 4 }}>
          Tự lọc 6 công thức sát nội dung đề; đồng hồ làm bài chỉ bắt đầu đếm sau khi học sinh khảo xong.
        </small>
      </label>
      <label><span>Khi nào hiện điểm cho học sinh</span><select value={draft.resultVisibility} onChange={(e) => set("resultVisibility", e.target.value as ExamShareResultVisibility)}>{(Object.keys(RESULT_VISIBILITY_LABELS) as ExamShareResultVisibility[]).map((value) => <option key={value} value={value}>{RESULT_VISIBILITY_LABELS[value]}</option>)}</select></label>
      <label className="share-link-check"><input type="checkbox" checked={draft.showAnswers} onChange={(e) => set("showAnswers", e.target.checked)} /> Cho xem đáp án đúng và lời giải</label>
      <label className="share-link-check"><input type="checkbox" checked={draft.hideWrongAnswers} disabled={!draft.showAnswers} onChange={(e) => set("hideWrongAnswers", e.target.checked)} /> Ẩn đáp án của câu làm sai (chỉ hiện đáp án câu đúng)</label>
    </div>
    <button className="primary" disabled={submitting}>{submitting ? "Đang lưu…" : submitLabel}</button>
  </form>;
}

const attemptStatusLabel = (status: string): string => status === "submitted" ? "Đã nộp" : status === "in_progress" ? "Đang làm" : status === "auto_submitted" ? "Tự nộp" : status === "expired" ? "Hết hạn" : status;

function EssayGradingModal({
  attemptId,
  linkId,
  onClose,
}: {
  attemptId: number;
  linkId: number;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const detail = useQuery({
    queryKey: ["exam-attempt-essay-detail", attemptId],
    queryFn: () => api.getExamAttemptEssayDetail({ attemptId }),
  });
  const [activeIdx, setActiveIdx] = useState(0);
  const [photoIdx, setPhotoIdx] = useState(0);
  const [rotation, setRotation] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [drafts, setDrafts] = useState<Record<number, { scoreText: string; comment: string }>>({});

  useEffect(() => {
    const essays = detail.data?.essays;
    if (!essays) return;
    setDrafts((prev) => {
      const next = { ...prev };
      for (const e of essays) {
        if (!next[e.questionId]) {
          next[e.questionId] = {
            scoreText: e.awardedPointsHundredths !== null ? String(Number((e.awardedPointsHundredths / 100).toFixed(2))) : "",
            comment: e.comment ?? "",
          };
        }
      }
      return next;
    });
  }, [detail.data]);

  useEffect(() => {
    setPhotoIdx(0);
    setRotation(0);
    setZoomed(false);
  }, [activeIdx]);

  const essays = detail.data?.essays ?? [];
  const current = essays[activeIdx] ?? essays[0] ?? null;

  const aiSuggest = useMutation({
    mutationFn: (questionId: number) => api.aiGradeEssayAnswer({ attemptId, questionId }),
    onSuccess: (res, questionId) => {
      setDrafts((prev) => ({
        ...prev,
        [questionId]: {
          scoreText: String(Number((res.suggestedPointsHundredths / 100).toFixed(2))),
          comment: res.comment,
        },
      }));
      toast.success("AI đã gợi ý điểm", `Đề xuất ${fmtShareScore(res.suggestedPointsHundredths)}/${fmtShareScore(res.maxPointsHundredths)}đ — thầy/cô kiểm tra lại trước khi chốt.`);
    },
    onError: (err) => toast.fromError(err, "AI chưa gợi ý được điểm"),
  });

  const saveAll = useMutation({
    mutationFn: () => {
      const grades = essays.map((e) => {
        const d = drafts[e.questionId] ?? { scoreText: "0", comment: "" };
        const parsed = Number(String(d.scoreText).replace(",", "."));
        const rawH = Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) : 0;
        const clampedH = Math.max(0, Math.min(e.maxPointsHundredths, rawH));
        return {
          questionId: e.questionId,
          pointsHundredths: clampedH,
          comment: d.comment.trim(),
        };
      });
      return api.saveTeacherEssayGrades({ attemptId, grades });
    },
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ["exam-link-results", linkId] });
      await queryClient.invalidateQueries({ queryKey: ["exam-attempt-essay-detail", attemptId] });
      toast.success("Đã chốt điểm Tự luận", `Tổng điểm mới: ${fmtShareScore(res.score)} / ${fmtShareScore(res.total)}đ.`);
      onClose();
    },
    onError: (err) => toast.fromError(err, "Chưa lưu được điểm Tự luận"),
  });

  const objScore = detail.data?.objectiveScore ?? 0;
  const objTotal = detail.data?.objectiveTotal ?? 0;
  const essayDraftSum = essays.reduce((sum, e) => {
    const d = drafts[e.questionId];
    const parsed = Number(String(d?.scoreText ?? "").replace(",", "."));
    const h = Number.isFinite(parsed) && parsed >= 0 ? Math.min(e.maxPointsHundredths, Math.round(parsed * 100)) : 0;
    return sum + h;
  }, 0);
  const essayMaxSum = essays.reduce((sum, e) => sum + e.maxPointsHundredths, 0);
  const previewTotal = Math.min(1000, objScore + essayDraftSum);
  const previewMax = Math.min(1000, objTotal + essayMaxSum);

  return (
    <div className="essay-grading-backdrop" role="dialog" aria-modal="true" aria-label="Chấm bài Tự luận">
      <div className="essay-grading-modal">
        <header className="essay-grading-head">
          <div>
            <b>Chấm Tự luận · {detail.data?.studentName || "Học sinh"}{detail.data?.studentClass ? ` (${detail.data.studentClass})` : ""}</b>
            <small>
              Trắc nghiệm: <b>{fmtShareScore(objScore)}/{fmtShareScore(objTotal)}đ</b> · Tự luận: <b>{fmtShareScore(essayDraftSum)}/{fmtShareScore(essayMaxSum)}đ</b> · Tổng: <b>{fmtShareScore(previewTotal)}/{fmtShareScore(previewMax)}đ</b>
            </small>
          </div>
          <button type="button" className="text-button" onClick={onClose}>Đóng ✕</button>
        </header>

        {detail.isPending ? (
          <div className="loading" style={{ padding: 24 }}>Đang tải bài làm Tự luận…</div>
        ) : detail.error || !detail.data ? (
          <p className="error" style={{ padding: 16 }}>{String(detail.error ?? "Không tải được bài làm.")}</p>
        ) : !current ? (
          <p className="form-note" style={{ padding: 16 }}>Bài nộp này không có câu Tự luận.</p>
        ) : (
          <>
            {essays.length > 1 ? (
              <div className="essay-grading-tabs">
                {essays.map((e, i) => (
                  <button
                    key={e.questionId}
                    type="button"
                    className={i === activeIdx ? "primary" : "secondary"}
                    onClick={() => setActiveIdx(i)}
                  >
                    Câu {e.position} ({drafts[e.questionId]?.scoreText ? `${drafts[e.questionId]?.scoreText}đ` : `/${fmtShareScore(e.maxPointsHundredths)}đ`})
                  </button>
                ))}
              </div>
            ) : null}

            <div className="essay-grading-grid">
              {/* Cột trái: Ảnh bài làm của học sinh (phóng to / xoay 90° chỉ 1 chạm) */}
              <div className="essay-grading-left">
                <div className="essay-photo-toolbar">
                  <span>Ảnh bài làm ({current.photos.length})</span>
                  {current.photos.length > 0 ? (
                    <div className="row-actions" style={{ gap: 6 }}>
                      <button type="button" className="secondary" onClick={() => setZoomed((z) => !z)}>
                        {zoomed ? "Thu nhỏ" : "🔍 Phóng to"}
                      </button>
                      <button type="button" className="secondary" onClick={() => setRotation((r) => (r + 90) % 360)}>
                        ↻ Xoay 90°
                      </button>
                    </div>
                  ) : null}
                </div>
                {current.photos.length > 0 ? (
                  <>
                    <div className={`essay-photo-stage${zoomed ? " is-zoomed" : ""}`}>
                      <img
                        src={current.photos[photoIdx]?.url ?? current.photos[0]?.url}
                        alt={`Bài làm câu ${current.position}`}
                        style={{ transform: `rotate(${rotation}deg)` }}
                        onClick={() => setZoomed((z) => !z)}
                      />
                    </div>
                    {current.photos.length > 1 ? (
                      <div className="essay-photo-strip">
                        {current.photos.map((p, idx) => (
                          <button
                            key={p.key || idx}
                            type="button"
                            className={`essay-strip-btn${idx === photoIdx ? " active" : ""}`}
                            onClick={() => { setPhotoIdx(idx); setRotation(0); }}
                          >
                            <img src={p.url} alt={`Trang ${idx + 1}`} />
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </>
                ) : (
                  <p className="form-note">Học sinh không gửi ảnh chụp cho câu này.</p>
                )}
                {current.studentText.trim() ? (
                  <div className="essay-student-text-box">
                    <b>Lời giải gõ chữ của học sinh:</b>
                    <div style={{ whiteSpace: "pre-wrap", marginTop: 4 }}>{current.studentText}</div>
                  </div>
                ) : null}
              </div>

              {/* Cột phải: Đề bài + Biểu điểm chuẩn + Chấm điểm + AI gợi ý */}
              <div className="essay-grading-right">
                <div className="essay-rubric-card">
                  <b>Câu {current.position} (tối đa {fmtShareScore(current.maxPointsHundredths)}đ)</b>
                  <div style={{ marginTop: 6 }}><MathText>{current.promptTex}</MathText></div>
                </div>

                <div className="essay-rubric-card rubric">
                  <b>Biểu điểm &amp; Đáp án chuẩn</b>
                  <div style={{ marginTop: 6 }}>
                    {current.explanationTex ? <MathText>{current.explanationTex}</MathText> : <span className="form-note">Chưa nhập biểu điểm.</span>}
                  </div>
                </div>

                <div className="essay-score-form">
                  <label className="essay-score-field">
                    <span>Điểm câu {current.position} (tối đa {fmtShareScore(current.maxPointsHundredths)}đ)</span>
                    <div className="essay-score-input-row">
                      <input
                        type="number"
                        min={0}
                        max={Number((current.maxPointsHundredths / 100).toFixed(2))}
                        step={0.25}
                        value={drafts[current.questionId]?.scoreText ?? ""}
                        placeholder="0"
                        onChange={(e) => {
                          const raw = e.target.value;
                          const maxF = current.maxPointsHundredths / 100;
                          const num = Number(raw);
                          const val = raw !== "" && Number.isFinite(num) && num > maxF ? String(Number(maxF.toFixed(2))) : raw;
                          setDrafts((prev) => ({
                            ...prev,
                            [current.questionId]: {
                              scoreText: val,
                              comment: prev[current.questionId]?.comment ?? "",
                            },
                          }));
                        }}
                      />
                      <span>/ {fmtShareScore(current.maxPointsHundredths)}đ</span>
                    </div>
                  </label>

                  <label className="essay-score-field">
                    <span>Nhận xét ngắn (1–2 dòng)</span>
                    <textarea
                      rows={2}
                      maxLength={600}
                      value={drafts[current.questionId]?.comment ?? ""}
                      placeholder="Vd: Tìm đúng q = 3 (+0,5đ), thiếu điều kiện kết luận."
                      onChange={(e) => {
                        const text = e.target.value;
                        setDrafts((prev) => ({
                          ...prev,
                          [current.questionId]: {
                            scoreText: prev[current.questionId]?.scoreText ?? "",
                            comment: text,
                          },
                        }));
                      }}
                    />
                  </label>

                  <div className="row-actions" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                    <button
                      type="button"
                      className="secondary"
                      disabled={aiSuggest.isPending}
                      onClick={() => aiSuggest.mutate(current.questionId)}
                    >
                      {aiSuggest.isPending ? "Đang phân tích ảnh…" : "✨ AI chấm gợi ý"}
                    </button>
                    <button
                      type="button"
                      className="primary"
                      disabled={saveAll.isPending}
                      onClick={() => saveAll.mutate()}
                    >
                      {saveAll.isPending ? "Đang lưu…" : "Chốt điểm"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function ShareLinkResults({ linkId }: { linkId: number }) {
  const results = useQuery({ queryKey: ["exam-link-results", linkId], queryFn: () => api.getExamLinkResults({ linkId }) });
  const [gradingAttemptId, setGradingAttemptId] = useState<number | null>(null);
  if (results.isPending) return <div className="loading">Đang tải kết quả…</div>;
  if (results.error || !results.data) return <p className="error">{String(results.error)}</p>;
  const rows = results.data.results ?? [];
  if (!rows.length) return <p className="form-note">Chưa có học sinh nào mở link này để làm bài.</p>;
  const submitted = rows.filter((row) => row.status === "submitted" || row.status === "auto_submitted").length;
  const pendingEssays = rows.filter((row) => row.essayStatus === "pending_essay").length;
  return <>
    <p className="form-note">
      {rows.length} lượt làm bài · {submitted} lượt đã nộp
      {pendingEssays > 0 ? <> · <b style={{ color: "#c2410c" }}>{pendingEssays} bài chờ chấm Tự luận</b></> : null}.
    </p>
    <div className="share-results-wrap"><table className="share-results-table"><thead><tr><th>Học sinh</th><th>Lớp</th><th>Email</th><th>Trạng thái</th><th>Điểm</th><th>Chuyển tab</th><th>Bắt đầu</th><th>Nộp bài</th></tr></thead><tbody>
      {rows.map((row, index) => <tr key={`${row.attemptId}-${index}`}>
        <td>
          <span>{row.studentName}{row.isGuest ? " (khách)" : ""}</span>
          {row.essayStatus === "pending_essay" ? (
            <button type="button" className="essay-pending-badge" onClick={() => setGradingAttemptId(row.attemptId)}>Chờ chấm TL</button>
          ) : row.essayStatus === "graded" ? (
            <button type="button" className="essay-graded-badge" onClick={() => setGradingAttemptId(row.attemptId)}>Đã chấm TL</button>
          ) : null}
        </td>
        <td>{row.studentClass ?? "—"}</td>
        <td>{row.studentEmail ?? "—"}</td>
        <td>{attemptStatusLabel(row.status)}</td>
        <td>
          {typeof row.score === "number" && typeof row.total === "number"
            ? `${fmtShareScore(row.score)}/${fmtShareScore(row.total)}${row.essayStatus === "pending_essay" ? " (TN)" : ""}`
            : "—"}
        </td>
        <td>{row.tabSwitchCount}</td>
        <td>{fmtShareDateTime(row.startedAt)}</td>
        <td>{fmtShareDateTime(row.submittedAt)}</td>
      </tr>)}
    </tbody></table></div>
    {gradingAttemptId !== null ? (
      <EssayGradingModal
        attemptId={gradingAttemptId}
        linkId={linkId}
        onClose={() => setGradingAttemptId(null)}
      />
    ) : null}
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
        formulaGateMode: full.formulaGateMode,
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

export type BundleShareItem = { kind: "library" | "generated"; id: number; title: string };

/**
 * Modal chia sẻ gộp nhiều đề (N >= 1) cho giáo viên đồng nghiệp:
 * - Cách 1: Mã gói đề gộp duy nhất `GOI-XXXXXX` + Sao chép nhanh.
 * - Cách 2: Gửi thẳng qua Email giáo viên (1 hoặc nhiều email cách nhau dấu phẩy / xuống dòng)
 *   để hiện ngay trong hộp thư "Đề đồng nghiệp gửi đến" của người nhận.
 */
export function BundleShareModal({
  items,
  onClose,
}: {
  items: BundleShareItem[];
  onClose: () => void;
}) {
  const defaultTitle =
    items.length === 1
      ? (items[0]?.title ?? "Đề chia sẻ")
      : `Gói ${items.length} đề chia sẻ`;
  const [bundleTitle, setBundleTitle] = useState(defaultTitle);
  const [bundle, setBundle] = useState<{ bundleId: number; code: string; title: string; examCount: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const [emailInput, setEmailInput] = useState("");
  const [sentEmails, setSentEmails] = useState<string[]>([]);
  const [emailNotice, setEmailNotice] = useState<string>("");

  const createBundle = useMutation({
    mutationFn: (opts?: { emails?: string[] }) =>
      api.createExamShareBundle({
        items: items.map((it) => ({ kind: it.kind, id: it.id })),
        title: bundleTitle.trim() || defaultTitle,
        recipientEmails: opts?.emails,
      }),
    onSuccess: (res) => {
      setBundle({ bundleId: res.bundleId, code: res.code, title: res.title, examCount: res.examCount });
      if (res.sentEmails.length) {
        setSentEmails((prev) => [...new Set([...prev, ...res.sentEmails])]);
        setEmailInput("");
        const bad = res.invalidEmails.length ? ` (bỏ qua email chưa đúng định dạng: ${res.invalidEmails.join(", ")})` : "";
        const msg = `Đã gửi gói ${res.examCount} đề tới ${res.sentEmails.length} email đồng nghiệp${bad}.`;
        setEmailNotice(msg);
        toast.success("Đã gửi gói đề qua Email", msg);
      } else if (res.invalidEmails.length) {
        setEmailNotice(`Email chưa đúng định dạng: ${res.invalidEmails.join(", ")}`);
      }
    },
    onError: (err) => toast.fromError(err, "Chưa tạo được mã gói đề chia sẻ"),
  });

  const sendEmailsMut = useMutation({
    mutationFn: async (rawEmails: string[]) => {
      if (!bundle) {
        const created = await api.createExamShareBundle({
          items: items.map((it) => ({ kind: it.kind, id: it.id })),
          title: bundleTitle.trim() || defaultTitle,
          recipientEmails: rawEmails,
        });
        setBundle({ bundleId: created.bundleId, code: created.code, title: created.title, examCount: created.examCount });
        return { sentEmails: created.sentEmails, alreadySentEmails: [] as string[], invalidEmails: created.invalidEmails };
      }
      return api.sendExamShareBundleToEmails({ bundleId: bundle.bundleId, recipientEmails: rawEmails });
    },
    onSuccess: (res) => {
      if (res.sentEmails.length) {
        setSentEmails((prev) => [...new Set([...prev, ...res.sentEmails])]);
        setEmailInput("");
      }
      const parts: string[] = [];
      if (res.sentEmails.length) parts.push(`Đã gửi tới ${res.sentEmails.length} email (${res.sentEmails.join(", ")})`);
      if (res.alreadySentEmails.length) parts.push(`đã gửi trước đó: ${res.alreadySentEmails.join(", ")}`);
      if (res.invalidEmails.length) parts.push(`email không hợp lệ: ${res.invalidEmails.join(", ")}`);
      const msg = parts.join(" · ") || "Chưa có email hợp lệ nào để gửi.";
      setEmailNotice(msg);
      if (res.sentEmails.length) toast.success("Đã gửi thẳng tới hộp thư đồng nghiệp", msg);
      else toast.info("Kiểm tra lại danh sách email", msg);
    },
    onError: (err) => toast.fromError(err, "Chưa gửi được gói đề qua email"),
  });

  useEffect(() => {
    if (items.length > 0 && !bundle && !createBundle.isPending && !createBundle.isError) {
      createBundle.mutate({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const copyCode = async () => {
    if (!bundle?.code) return;
    try {
      await navigator.clipboard.writeText(bundle.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
      toast.success("Đã sao chép mã gói đề", `${bundle.code} (${bundle.examCount} đề)`);
      return;
    } catch { /* Clipboard bị chặn */ }
    toast.info("Hãy bôi đen mã gói đề để sao chép", bundle.code);
  };

  const handleSendEmails = () => {
    const parsed = emailInput
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!parsed.length) {
      setEmailNotice("Hãy nhập ít nhất 1 địa chỉ email giáo viên đồng nghiệp.");
      return;
    }
    setEmailNotice("");
    sendEmailsMut.mutate(parsed);
  };

  return (
    <div className="bundle-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="bundle-modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bundle-share-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bundle-modal-head">
          <div>
            <span className="bundle-modal-kicker">Chia sẻ gộp nhiều đề cho giáo viên</span>
            <h3 id="bundle-share-title">🤝 Chia sẻ {items.length} đề cho đồng nghiệp</h3>
          </div>
          <button type="button" className="text-button" onClick={onClose} aria-label="Đóng hộp thoại chia sẻ">✕ Đóng</button>
        </div>

        <div className="bundle-selected-summary">
          <div className="bundle-selected-head">
            <b>Danh sách đề trong gói ({items.length} đề)</b>
            <small>Đầy đủ câu hỏi, hình ảnh, lời giải &amp; thang điểm; đồng nghiệp nhận bản sao độc lập.</small>
          </div>
          <ul className="bundle-selected-list">
            {items.slice(0, 6).map((it) => (
              <li key={`${it.kind}:${it.id}`}>
                <span className="bundle-kind-pill">{it.kind === "generated" ? "Đề đã tạo" : "Thư viện"}</span>
                <span>{typeof it.title === "string" && (it.title.includes("$") || it.title.includes("\\")) ? <MathText>{it.title}</MathText> : it.title}</span>
              </li>
            ))}
            {items.length > 6 ? <li className="bundle-more-note">… và {items.length - 6} đề khác</li> : null}
          </ul>
        </div>

        <label className="bundle-field">
          <span>Tên gói đề (tùy chọn)</span>
          <input
            value={bundleTitle}
            onChange={(e) => setBundleTitle(e.target.value)}
            maxLength={180}
            placeholder={`Ví dụ: Bộ ${items.length} đề ôn giữa kỳ Toán 11`}
          />
        </label>

        {/* Cách 1: Mã gói đề gộp GOI-XXXXXX */}
        <section className="bundle-method-card">
          <div className="bundle-method-head">
            <b>Cách 1 · Mã gói đề gộp (1 mã duy nhất cho cả {items.length} đề)</b>
            <small>Đồng nghiệp nhập mã này vào ô “Nhận đề chia sẻ” trong Thư viện đề là nhận trọn bộ {items.length} đề.</small>
          </div>
          {createBundle.isPending && !bundle ? (
            <p className="form-note">Đang tạo mã gói đề…</p>
          ) : bundle ? (
            <div className="registration-link-row">
              <input
                className="share-link-url bundle-code-input"
                readOnly
                value={bundle.code}
                aria-label="Mã gói đề chia sẻ"
                onFocus={(e) => e.target.select()}
              />
              <button type="button" className="primary" onClick={() => { void copyCode(); }}>
                {copied ? "Đã sao chép ✓" : "📋 Sao chép mã"}
              </button>
              <button
                type="button"
                className="secondary"
                disabled={createBundle.isPending}
                onClick={() => createBundle.mutate({})}
                title="Tạo mã gói mới với tên gói hiện tại"
              >
                {createBundle.isPending ? "Đang tạo…" : "Tạo mã mới"}
              </button>
            </div>
          ) : (
            <button type="button" className="primary" onClick={() => createBundle.mutate({})}>
              Tạo mã gói đề ({items.length} đề)
            </button>
          )}
          {createBundle.error ? <p className="error">{formatActionError(createBundle.error)}</p> : null}
        </section>

        {/* Cách 2: Gửi thẳng qua Email giáo viên */}
        <section className="bundle-method-card">
          <div className="bundle-method-head">
            <b>Cách 2 · Gửi thẳng qua Email giáo viên đồng nghiệp</b>
            <small>Nhập 1 hoặc nhiều email (cách nhau dấu phẩy hoặc xuống dòng). Gói đề sẽ hiện ngay trong hộp thư “Đề đồng nghiệp gửi đến” của họ.</small>
          </div>
          <textarea
            className="bundle-email-textarea"
            rows={3}
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            placeholder={"gv.a@truong.edu.vn, gv.b@truong.edu.vn\nhoặc mỗi email 1 dòng…"}
            aria-label="Email giáo viên đồng nghiệp nhận gói đề"
          />
          <div className="row-actions" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <button
              type="button"
              className="primary"
              disabled={sendEmailsMut.isPending || !emailInput.trim()}
              onClick={handleSendEmails}
            >
              {sendEmailsMut.isPending ? "Đang gửi…" : `📨 Gửi thẳng ${items.length} đề qua Email`}
            </button>
            {sentEmails.length > 0 ? (
              <span className="bundle-sent-badge">✓ Đã gửi {sentEmails.length} email</span>
            ) : null}
          </div>
          {emailNotice ? <p className="form-note" role="status">{emailNotice}</p> : null}
          {sendEmailsMut.error ? <p className="error">{formatActionError(sendEmailsMut.error)}</p> : null}
        </section>
      </div>
    </div>
  );
}
