import { useEffect, useState } from "react"; import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"; import { api } from "./api";
import { SCHOOL_EXAM_TERM_LABELS, type SchoolExamTermKind } from "./examDates"; import { formatActionError, toast } from "./Toast";
import { useEscapeDismiss } from "./useEscapeDismiss"; export type FeedbackCategory = | "wrong_answer" | "tex_display" | "video_issue" | "feature_idea"
  | "other"; export type FeedbackTargetKind = | "bank_question" | "library_question" | "casio_skill" | "solution_video" | "app";
export type FeedbackStatus = "open" | "reviewing" | "resolved"; export const FEEDBACK_CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  wrong_answer: "Sai đáp án / lời giải", tex_display: "Lỗi hiển thị công thức toán", video_issue: "Video không phát / lỗi hình tiếng",
  feature_idea: "Góp ý tính năng mới", other: "Khác", }; export const FEEDBACK_STATUS_LABELS: Record<FeedbackStatus, string> = { open: "Mới gửi",
  reviewing: "Đang kiểm tra", resolved: "Đã xử lý", }; function defaultCategoryForTarget(targetKind: FeedbackTargetKind): FeedbackCategory {
  if (targetKind === "solution_video" || targetKind === "casio_skill") return "video_issue";
  if (targetKind === "bank_question" || targetKind === "library_question") return "wrong_answer"; return "feature_idea"; }
function readStoredStudentCreds(accessCode?: string, sessionToken?: string,): { accessCode?: string; sessionToken?: string } { if (sessionToken || accessCode) {
    return { sessionToken: sessionToken || undefined, accessCode: accessCode || undefined, }; }
  try { const s = window.localStorage.getItem("ht-student-session") ?? ""; const c = window.localStorage.getItem("ht-student-code") ?? ""; return {
      sessionToken: s || undefined, accessCode: c || undefined, }; } catch { return {}; } }
export function StudentFeedbackButton({ targetKind, targetId, contextLabel, accessCode, sessionToken, compact = true, label = "🚩 Báo lỗi / Góp ý",
  className = "", }: { targetKind: FeedbackTargetKind; targetId?: number | null; contextLabel?: string; accessCode?: string; sessionToken?: string;
  compact?: boolean; label?: string; className?: string; }) { const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<FeedbackCategory>(() => defaultCategoryForTarget(targetKind)); const [message, setMessage] = useState("");
  const creds = readStoredStudentCreds(accessCode, sessionToken); const loggedIn = Boolean(creds.sessionToken || creds.accessCode);
  useEscapeDismiss(open, () => setOpen(false)); const submitMut = useMutation({ mutationFn: () => api.submitStudentFeedback({ ...creds, category, targetKind,
        targetId: targetId ?? null, pageUrl: typeof window !== "undefined" ? `${window.location.pathname}${window.location.search}` : "",
        message: message.trim(), }), onSuccess: () => {
      toast.success("Cảm ơn em đã góp ý!", "Báo lỗi / góp ý đã được gửi tới thầy cô & quản trị viên để kiểm tra."); setMessage(""); setOpen(false); },
    onError: (err) => toast.fromError(err, "Chưa gửi được góp ý"), }); if (!loggedIn) return null; return (<>
      <button
        type="button"
        className={`student-feedback-trigger${compact ? " is-compact" : ""} ${className}`.trim()}
        onClick={(e) => { e.stopPropagation(); setCategory(defaultCategoryForTarget(targetKind)); setOpen(true); }}
      >
        {label}
      </button>
      {open ? (<div
          className="profile-onboarding-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Báo lỗi hoặc góp ý"
          onClick={(e) => { if (e.target === e.currentTarget && !submitMut.isPending) setOpen(false); }}
        >
          <section className="profile-onboarding-panel feedback-modal-panel">
            <div className="blueprint-modal-head">
              <h2>🚩 Báo lỗi / Góp ý</h2>
              <button
                type="button"
                className="text-button"
                disabled={submitMut.isPending}
                onClick={() => setOpen(false)}
              >
                Đóng
              </button>
            </div>
            <p className="form-note">
              {contextLabel ? `Đính kèm tự động: ${contextLabel}`
                : targetId ? `Đính kèm tự động: mục #${targetId}`
                  : "Góp ý về trải nghiệm học tập, giao diện hoặc tính năng em muốn có thêm."}
            </p>
            <label className="field">
              <span>Loại báo lỗi / góp ý</span>
              <select aria-label="Chọn tùy chọn"
                value={category}
                onChange={(e) => setCategory(e.target.value as FeedbackCategory)}
              >
                {(Object.keys(FEEDBACK_CATEGORY_LABELS) as FeedbackCategory[]).map((key) => (<option key={key} value={key}>
                    {FEEDBACK_CATEGORY_LABELS[key]}
                  </option>))}
              </select>
            </label>
            <label className="field">
              <span>Nội dung chi tiết</span>
              <textarea aria-label="Mô tả ngắn gọn chỗ em thấy sai hoặc điều em muốn góp ý…"
                rows={4}
                maxLength={2000}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Mô tả ngắn gọn chỗ em thấy sai hoặc điều em muốn góp ý…"
              />
            </label>
            {submitMut.error ? <p className="error">{formatActionError(submitMut.error)}</p> : null}
            <div className="row-actions">
              <button
                type="button"
                className="primary"
                disabled={submitMut.isPending || message.trim().length < 3}
                onClick={() => submitMut.mutate()}
              >
                {submitMut.isPending ? "Đang gửi…" : "Gửi báo lỗi / góp ý"}
              </button>
              <button
                type="button"
                className="secondary"
                disabled={submitMut.isPending}
                onClick={() => setOpen(false)}
              >
                Hủy
              </button>
            </div>
          </section>
        </div>) : null}
    </>); }
export function AdminFeedbackPanel({ isOwner = false, initialTab = "reports" }: { isOwner?: boolean; initialTab?: "reports" | "comments" | "schedules" }) { const queryClient = useQueryClient();
  const [adminTab, setAdminTab] = useState<"reports" | "comments" | "schedules">(initialTab);
  useEffect(() => { setAdminTab(initialTab); }, [initialTab]); const [statusFilter, setStatusFilter] = useState<"all" | FeedbackStatus>("all");
  const [categoryFilter, setCategoryFilter] = useState<"all" | FeedbackCategory>("all");
  const [noteDrafts, setNoteDrafts] = useState<Record<number, string>>({}); const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [schoolName, setSchoolName] = useState(""); const [schoolGrade, setSchoolGrade] = useState<"all" | "10" | "11" | "12">("all");
  const [schoolExamKind, setSchoolExamKind] = useState<SchoolExamTermKind>("HK1"); const [schoolExamDate, setSchoolExamDate] = useState("");
  const [schoolNote, setSchoolNote] = useState(""); const feedbackQuery = useQuery({ queryKey: ["admin-student-feedback", statusFilter, categoryFilter],
    queryFn: () => api.listStudentFeedback({ status: statusFilter, category: categoryFilter, limit: 150, offset: 0, }), }); const schedulesQuery = useQuery({
    queryKey: ["school-exam-schedules"], queryFn: () => api.listSchoolExamSchedules({}), enabled: isOwner, }); const videoCommentsQuery = useQuery({
    queryKey: ["admin-video-comments"], queryFn: () => api.listVideoComments({ recentForAdmin: true, limit: 120 }), enabled: adminTab === "comments", });
  const replyCommentMut = useMutation({ mutationFn: (vars: { targetKind: "casio_skill" | "solution_video"; targetId: number; content: string; key: string }) =>
      api.postVideoComment({ targetKind: vars.targetKind, targetId: vars.targetId, content: vars.content, }), onSuccess: async (_res, vars) => {
      setReplyDrafts((prev) => ({ ...prev, [vars.key]: "" })); await queryClient.invalidateQueries({ queryKey: ["admin-video-comments"] });
      toast.success("Đã gửi phản hồi dưới video"); }, onError: (err) => toast.fromError(err, "Chưa gửi được phản hồi"), });
  const deleteCommentMut = useMutation({ mutationFn: (commentId: number) => api.deleteVideoComment({ commentId }), onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin-video-comments"] }); toast.success("Đã xóa bình luận"); },
    onError: (err) => toast.fromError(err, "Chưa xóa được bình luận"), }); const updateMut = useMutation({
    mutationFn: (vars: { id: number; status: FeedbackStatus; adminNote?: string }) => api.updateStudentFeedbackStatus(vars), onSuccess: async (_res, vars) => {
      await queryClient.invalidateQueries({ queryKey: ["admin-student-feedback"] });
      toast.success("Đã cập nhật trạng thái", `Mục #${vars.id} → ${FEEDBACK_STATUS_LABELS[vars.status]}.`); },
    onError: (err) => toast.fromError(err, "Không cập nhật được trạng thái"), }); const saveScheduleMut = useMutation({ mutationFn: () =>
      api.saveSchoolExamSchedule({ schoolName: schoolName.trim(), grade: schoolGrade, examKind: schoolExamKind, examDate: schoolExamDate.trim(),
        note: schoolNote.trim(), }), onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["school-exam-schedules"] }); setSchoolName("");
      setSchoolExamDate(""); setSchoolNote("");
      toast.success("Đã lưu lịch thi theo trường", "Hệ thống chỉ tự gợi ý lịch này cho đúng học sinh của trường đã cấu hình."); },
    onError: (err) => toast.fromError(err, "Chưa lưu được lịch thi trường"), }); const deleteScheduleMut = useMutation({
    mutationFn: (id: number) => api.deleteSchoolExamSchedule({ id }), onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["school-exam-schedules"] }); toast.success("Đã xóa lịch thi trường"); },
    onError: (err) => toast.fromError(err, "Không xóa được lịch thi trường"), }); const reports = feedbackQuery.data?.reports ?? [];
  const openCount = feedbackQuery.data?.openCount ?? 0; const unresolvedInView = reports.filter((r) => r.status !== "resolved").length;
  const unresolvedCount = Math.max(openCount, unresolvedInView); return (<section className="admin-feedback-view">
      <header className="studio-heading">
        <div>
          <span data-feedback-status-summary="true" data-unresolved-count={unresolvedCount}>
            {feedbackQuery.isPending ? "Đang tải trạng thái góp ý…"
              : feedbackQuery.error ? "Không tải được trạng thái góp ý"
                : unresolvedCount > 0 ? `${unresolvedCount} góp ý chờ xử lý`
                  : "Đã xử lý gọn"}
          </span>
          <h1>📩 Góp ý, Báo lỗi &amp; Bình luận Video</h1>
          <p>
            Theo dõi báo lỗi câu hỏi/công thức/video và trả lời trực tiếp câu hỏi của học sinh ngay dưới các video bài học.
          </p>
        </div>
      </header>
      <nav className="bank-tabs" style={{ display: "flex", flexWrap: "wrap", gap: 8 }} aria-label="Chuyển mục Góp ý, Bình luận Video và Lịch thi trường">
        <button
          type="button"
          className={adminTab === "reports" ? "active" : ""}
          aria-pressed={adminTab === "reports"}
          onClick={() => setAdminTab("reports")}
        >
          🚩 Báo lỗi &amp; Góp ý{unresolvedCount > 0 ? ` (${unresolvedCount})` : ""}
        </button>
        <button
          type="button"
          className={adminTab === "comments" ? "active" : ""}
          aria-pressed={adminTab === "comments"}
          onClick={() => setAdminTab("comments")}
        >
          💬 Bình luận Video{videoCommentsQuery.data?.totalCount ? ` (${videoCommentsQuery.data.totalCount})` : ""}
        </button>
        {isOwner ? (<button
          type="button"
          className={adminTab === "schedules" ? "active" : ""}
          aria-pressed={adminTab === "schedules"}
          onClick={() => setAdminTab("schedules")}
        >
          📅 Lịch thi các trường{schedulesQuery.data?.schedules?.length ? ` (${schedulesQuery.data.schedules.length})` : ""}
        </button>) : null}
      </nav>
      {adminTab === "schedules" && isOwner ? (<div style={{ display: "grid", gap: 12, marginTop: 8 }}>
        <div className="data-panel" style={{ display: "grid", gap: 10 }}>
          <b>📅 Thêm / Cập nhật Lịch thi Học kỳ &amp; Giữa kỳ theo Trường THPT</b>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8 }}>
            <input aria-label="Tên trường (VD: THPT Chuyên Lê Hồng Phong)" value={schoolName} onChange={(e) => setSchoolName(e.target.value)} placeholder="Tên trường (VD: THPT Chuyên Lê Hồng Phong)" />
            <select aria-label="Chọn tùy chọn" value={schoolGrade} onChange={(e) => setSchoolGrade(e.target.value as any)}>
              <option value="all">Cả 3 khối 10–11–12</option>
              <option value="10">Khối 10</option>
              <option value="11">Khối 11</option>
              <option value="12">Khối 12</option>
            </select>
            <select aria-label="Chọn tùy chọn" value={schoolExamKind} onChange={(e) => setSchoolExamKind(e.target.value as SchoolExamTermKind)}>
              <option value="GK1">Giữa học kỳ 1 (GK1)</option>
              <option value="HK1">Cuối học kỳ 1 (HK1)</option>
              <option value="GK2">Giữa học kỳ 2 (GK2)</option>
              <option value="HK2">Cuối học kỳ 2 (HK2)</option>
            </select>
            <input aria-label="Nhập nội dung" type="date" value={schoolExamDate} onChange={(e) => setSchoolExamDate(e.target.value)} />
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input aria-label="Ghi chú phạm vi bài thi (tùy chọn)…" style={{ flex: "1 1 240px" }} value={schoolNote} onChange={(e) => setSchoolNote(e.target.value)} placeholder="Ghi chú phạm vi bài thi (tùy chọn)…" />
            <button type="button" className="primary" disabled={saveScheduleMut.isPending || !schoolName.trim() || !schoolExamDate.trim()} onClick={() => saveScheduleMut.mutate()}>
              {saveScheduleMut.isPending ? "Đang lưu…" : "+ Lưu lịch thi trường"}
            </button>
          </div>
        </div>
        {(schedulesQuery.data?.schedules ?? []).length === 0 ? (<div className="inline-empty"><b>Chưa có lịch thi trường nào được cấu hình.</b><span>Thêm lịch thi phía trên để hệ thống nhắc ôn đúng ngày cho học sinh trường đó.</span></div>) : (
          <div className="feedback-report-list">
            {(schedulesQuery.data?.schedules ?? []).map((sc: any) => (
              <article key={sc.id} className="feedback-report-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                <div>
                  <b>{sc.schoolName}</b> · <span className="library-chip strong">{sc.examKind}</span> · <span className="library-chip">{sc.grade === "all" ? "Khối 10–12" : `Khối ${sc.grade}`}</span> · <b>Ngày thi: {sc.examDate}</b>
                  {sc.note ? <div className="form-note">{sc.note}</div> : null}
                </div>
                <button type="button" className="text-button muted" disabled={deleteScheduleMut.isPending} onClick={() => deleteScheduleMut.mutate(sc.id)}>Xóa</button>
              </article>
            ))}
          </div>
        )}
      </div>) : adminTab === "comments" ? (videoCommentsQuery.isPending ? (<div className="loading">Đang tải bình luận video…</div>) : videoCommentsQuery.error ? (
          <p className="error">{formatActionError(videoCommentsQuery.error)}</p>) : (videoCommentsQuery.data?.comments.length ?? 0) === 0 ? (
          <div className="inline-empty">
            <b>Chưa có bình luận nào trên video.</b>
            <span>Khi học sinh đặt câu hỏi hoặc bình luận ở tab Video, bình luận sẽ hiện tại đây để thầy cô trả lời trực tiếp.</span>
          </div>) : (<div className="feedback-report-list">
            {(videoCommentsQuery.data?.comments ?? []).map((c) => { const replyKey = `${c.targetKind}:${c.targetId}`;
              const replyVal = replyDrafts[replyKey] ?? ""; return (
                <article key={c.id} className={`feedback-report-card${c.authorRole === "student" ? " status-open" : " status-resolved"}`}>
                  <div className="feedback-report-head">
                    <div className="feedback-report-badges">
                      <span className="library-chip strong">{c.targetSummary}</span>
                      <span className="library-chip">
                        {c.authorRole === "admin" ? "Admin" : c.authorRole === "teacher" ? "Giáo viên" : "Học sinh"}: {c.authorName}
                      </span>
                    </div>
                    <small className="feedback-report-time">
                      #{c.id} · {new Date(c.createdAt).toLocaleString("vi-VN")}
                    </small>
                  </div>
                  <p className="feedback-report-message">{c.content}</p>
                  <div className="feedback-report-actions">
                    <input aria-label="Nhập nội dung"
                      value={replyVal}
                      onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [replyKey]: e.target.value }))}
                      placeholder={`Trả lời trực tiếp dưới ${c.targetSummary}…`}
                    />
                    <div className="row-actions">
                      <button
                        type="button"
                        className="primary"
                        disabled={replyCommentMut.isPending || replyVal.trim().length === 0}
                        onClick={() => replyCommentMut.mutate({ targetKind: c.targetKind, targetId: c.targetId, content: replyVal.trim(), key: replyKey, }) }
                      >
                        Trả lời
                      </button>
                      <button
                        type="button"
                        className="text-button muted"
                        disabled={deleteCommentMut.isPending}
                        onClick={() => deleteCommentMut.mutate(c.id)}
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                </article>); })}
          </div>)) : (<>
      <div className="feedback-filter-bar">
        <div className="bank-sort-pills" role="group" aria-label="Lọc theo trạng thái">
          {(["all", "open", "reviewing", "resolved"] as const).map((st) => (<button
              key={st}
              type="button"
              className={`bank-sort-btn${statusFilter === st ? " active" : ""}`}
              aria-pressed={statusFilter === st}
              onClick={() => setStatusFilter(st)}
            >
              {st === "all" ? "Tất cả" : FEEDBACK_STATUS_LABELS[st]}
              {st === "open" && openCount > 0 ? ` (${openCount})` : ""}
            </button>))}
        </div>
        <select
          aria-label="Lọc theo loại góp ý"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as "all" | FeedbackCategory)}
        >
          <option value="all">Tất cả phân loại</option>
          {(Object.keys(FEEDBACK_CATEGORY_LABELS) as FeedbackCategory[]).map((cat) => (<option key={cat} value={cat}>
              {FEEDBACK_CATEGORY_LABELS[cat]}
            </option>))}
        </select>
      </div>
      {feedbackQuery.isPending ? (<div role="status" aria-busy="true" aria-label="Đang tải hộp thư góp ý và báo lỗi" style={{ display: "grid", gap: 10 }}>
              {[0, 1, 2].map((sk) => (<div
                  key={sk}
                  style={{ padding: 14, borderRadius: 14, border: "1px solid var(--border, rgba(148,163,184,0.28))", background: "var(--surface, #ffffff)",
                    display: "grid", gap: 8, }}
                >
                  <div style={{ width: "38%", height: 12, borderRadius: 6, background: "rgba(148,163,184,0.22)" }} />
                  <div style={{ width: "82%", height: 14, borderRadius: 6, background: "rgba(148,163,184,0.18)" }} />
                  <div style={{ width: "56%", height: 12, borderRadius: 6, background: "rgba(148,163,184,0.14)" }} />
                </div>))}
            </div>) : feedbackQuery.error ? (<p className="error">{formatActionError(feedbackQuery.error)}</p>) : reports.length === 0 ? (
        <div className="inline-empty">
          <b>Chưa có báo lỗi hoặc góp ý nào khớp bộ lọc.</b>
          <span>Khi học sinh bấm nút “🚩 Báo lỗi / Góp ý” từ câu hỏi, video hoặc tài khoản, bản ghi sẽ hiện ngay tại đây.</span>
        </div>) : (<div className="feedback-report-list">
          {reports.map((rep) => { const noteVal = noteDrafts[rep.id] !== undefined ? noteDrafts[rep.id]! : rep.adminNote; return (
              <article key={rep.id} className={`feedback-report-card status-${rep.status}`}>
                <div className="feedback-report-head">
                  <div className="feedback-report-badges">
                    <span className={`feedback-status-pill is-${rep.status}`}>
                      {FEEDBACK_STATUS_LABELS[rep.status]}
                    </span>
                    <span className="library-chip strong">{FEEDBACK_CATEGORY_LABELS[rep.category]}</span>
                    <span className="library-chip">{rep.targetSummary}</span>
                  </div>
                  <small className="feedback-report-time">
                    #{rep.id} · {new Date(rep.createdAt).toLocaleString("vi-VN")}
                  </small>
                </div>
                <div className="feedback-report-meta">
                  <b>{rep.studentName}</b>
                  {rep.studentGrade ? <span> · Lớp {rep.studentGrade}</span> : null}
                  {rep.studentSchool ? <span> · {rep.studentSchool}</span> : null}
                  {rep.pageUrl ? (<span className="feedback-report-url">
                      {" "}· Trang: <code>{rep.pageUrl}</code>
                    </span>) : null}
                </div>
                <p className="feedback-report-message">{rep.message}</p>
                <div className="feedback-report-actions">
                  <input
                    value={noteVal}
                    onChange={(e) => setNoteDrafts((prev) => ({ ...prev, [rep.id]: e.target.value })) }
                    placeholder="Ghi chú nội bộ / hướng xử lý của giáo viên hoặc Admin…"
                    aria-label={`Ghi chú xử lý cho góp ý #${rep.id}`}
                  />
                  <div className="row-actions">
                    {rep.status !== "reviewing" ? (<button
                        type="button"
                        className="secondary"
                        disabled={updateMut.isPending}
                        onClick={() => updateMut.mutate({ id: rep.id, status: "reviewing", adminNote: noteVal }) }
                      >
                        Đang kiểm tra
                      </button>) : null}
                    {rep.status !== "resolved" ? (<button
                        type="button"
                        className="primary"
                        disabled={updateMut.isPending}
                        onClick={() => updateMut.mutate({ id: rep.id, status: "resolved", adminNote: noteVal }) }
                      >
                        ✓ Đã xử lý
                      </button>) : (<button
                        type="button"
                        className="secondary"
                        disabled={updateMut.isPending}
                        onClick={() => updateMut.mutate({ id: rep.id, status: "open", adminNote: noteVal }) }
                      >
                        Mở lại
                      </button>)}
                  </div>
                </div>
              </article>); })}
        </div>)}
      {isOwner ? (<details className="data-panel school-schedule-admin-box">
          <summary>
            <b>📅 Cấu hình lịch thi riêng theo trường ({schedulesQuery.data?.schedules.length ?? 0} mục)</b>
            <span>Chỉ tự động gợi ý nếu tên trường của học sinh khớp cấu hình — không áp chung cho trường khác.</span>
          </summary>
          <form
            className="school-schedule-form"
            onSubmit={(e) => { e.preventDefault(); saveScheduleMut.mutate(); }}
          >
            <label className="field">
              <span>Tên trường</span>
              <input aria-label="Ví dụ: THPT Nguyễn Trãi"
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                required
                minLength={2}
                placeholder="Ví dụ: THPT Nguyễn Trãi"
              />
            </label>
            <label className="field">
              <span>Khối áp dụng</span>
              <select aria-label="Chọn tùy chọn" value={schoolGrade} onChange={(e) => setSchoolGrade(e.target.value as typeof schoolGrade)}>
                <option value="all">Tất cả khối 10–12</option>
                <option value="10">Khối 10</option>
                <option value="11">Khối 11</option>
                <option value="12">Khối 12</option>
              </select>
            </label>
            <label className="field">
              <span>Kỳ thi</span>
              <select aria-label="Chọn tùy chọn" value={schoolExamKind} onChange={(e) => setSchoolExamKind(e.target.value as SchoolExamTermKind)}>
                {(Object.keys(SCHOOL_EXAM_TERM_LABELS) as SchoolExamTermKind[]).map((k) => (<option key={k} value={k}>
                    {k} — {SCHOOL_EXAM_TERM_LABELS[k]}
                  </option>))}
              </select>
            </label>
            <label className="field">
              <span>Ngày thi môn Toán</span>
              <input aria-label="Nhập nội dung"
                type="date"
                required
                value={schoolExamDate}
                onChange={(e) => setSchoolExamDate(e.target.value)}
              />
            </label>
            <label className="field school-schedule-note-field">
              <span>Ghi chú lịch (không bắt buộc)</span>
              <input aria-label="Vd: Sáng Thứ Hai 7h25 · 60 phút"
                value={schoolNote}
                onChange={(e) => setSchoolNote(e.target.value)}
                placeholder="Vd: Sáng Thứ Hai 7h25 · 60 phút"
              />
            </label>
            <button
              type="submit"
              className="primary"
              disabled={saveScheduleMut.isPending || schoolName.trim().length < 2 || !schoolExamDate}
            >
              {saveScheduleMut.isPending ? "Đang lưu…" : "+ Lưu lịch trường"}
            </button>
          </form>
          {(schedulesQuery.data?.schedules.length ?? 0) > 0 ? (<div className="school-schedule-list">
              {(schedulesQuery.data?.schedules ?? []).map((item) => (<div key={item.id} className="school-schedule-row">
                  <div>
                    <b>{item.schoolName}</b>
                    <span>
                      {" "}· {item.grade === "all" ? "Khối 10–12" : `Khối ${item.grade}`} · {item.examKind} ({item.examDate.split("-").reverse().join("/")})
                    </span>
                    {item.note ? <small> · {item.note}</small> : null}
                  </div>
                  <button
                    type="button"
                    className="text-button muted"
                    disabled={deleteScheduleMut.isPending}
                    onClick={() => deleteScheduleMut.mutate(item.id)}
                  >
                    Xóa
                  </button>
                </div>))}
            </div>) : (<p className="form-note">Chưa có lịch thi riêng trường nào — hệ thống tự dự đoán kỳ thi theo lịch năm học chung.</p>)}
        </details>) : null}
        </>)}
    </section>); }
