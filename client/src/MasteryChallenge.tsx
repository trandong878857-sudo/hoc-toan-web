// Mastery theo chủ đề + ôn lại kiểu Khan Mastery Challenge — mục 19 (C6)
// của báo cáo rà soát giao diện.
//
// Mức vững (định nghĩa ở phía máy chủ — masteryLevelFromEvents):
//   0 Chưa vững · 1 Làm quen · 2 Vững · 3 Khá vững · 4 Thành thạo.
//   Suy từ tỉ lệ đúng có trọng số thời gian (bài mới nặng hơn bài cũ,
//   nửa đời 14 ngày); Thành thạo cần đúng từ 90% trở lên trên tối thiểu
//   5 câu. MỨC TỤT ĐƯỢC: làm sai lần gần nhất khi đang ở mức Vững trở
//   lên thì tụt 1 mức. Chưa đủ 3 câu ở chủ đề đó thì nhãn "Chưa đủ dữ
//   liệu" (mức vẫn tính nhưng chưa kết luận).
// Ôn lại: chủ đề đủ 12 giờ từ lần làm gần nhất thì được ôn, qua 24 giờ
// thì "đến hạn ôn". Bài ôn (tối đa 10 câu, tối đa 3 chủ đề, yếu nhất
// ôn trước) trộn câu em đã làm sai trước đây + câu mới cùng dạng ở mức
// luyện — dùng chung luật chọn câu với đề luyện gợi ý, không viết lại
// bộ sinh đề. Đề ôn ở trạng thái nháp, giáo viên duyệt rồi giao qua
// nhiệm vụ như đề luyện gợi ý (xem AssignPracticeExamButton).
//
// Component có 2 chế độ:
//   mode="teacher": xem mastery của một em + tạo bài ôn nháp + giao +
//     mở đề cho em. Props: studentId (bắt buộc), studentName (tên để
//     ghi vào hướng dẫn giao bài).
//   mode="student": học sinh tự xem mức vững + bài ôn của chính mình.
//     Props: accessCode/sessionToken (như các component cổng học sinh
//     khác), onOpenExam (điều phối viên nối vào requestOpenExam của
//     StudentMissionsSection để nút "Bắt đầu ôn lại" mở đúng đề; không
//     truyền thì hiện hướng dẫn mở ở tab Nhiệm vụ).
import { useState } from "react";
import { MathText } from "./MathText";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import { formatActionError, toast } from "./Toast";

type TeacherMastery = ApiResponse<typeof api, "getTeacherStudentMastery">;
type MasteryTopic = TeacherMastery["topics"][number];
type MasteryBuildResult = ApiResponse<typeof api, "buildMasteryReview">;
type ReviewDraftRef = { examId: number; title: string; questionCount: number; assigned: boolean; published: boolean };

// Huy hiệu mức 0–4: màu cố định + chữ mức, không chỉ dùng màu.
const MASTERY_BADGE: Record<number, { background: string; color: string }> = {
  0: { background: "#fee2e2", color: "#7f1d1d" },
  1: { background: "#ffedd5", color: "#7c2d12" },
  2: { background: "#dbeafe", color: "#1e3a8a" },
  3: { background: "#dcfce7", color: "#166534" },
  4: { background: "#15803d", color: "#ffffff" },
};
const MASTERY_BADGE_FALLBACK = { background: "#f1f5f9", color: "#334155" };

function formatLastDone(hoursSinceLast: number | null, lastAt: number | null): string {
  if (hoursSinceLast === null || lastAt === null) return "Chưa làm";
  if (hoursSinceLast < 1) return "Vừa làm xong";
  if (hoursSinceLast < 24) return `${Math.floor(hoursSinceLast)} giờ trước`;
  if (hoursSinceLast < 24 * 7) return `${Math.floor(hoursSinceLast / 24)} ngày trước`;
  return new Date(lastAt).toLocaleDateString("vi-VN");
}

// Alpha chốt 12/12: danh sách chủ đề tách hai nhóm rõ ràng — "Dạng thức"
// (câu thư viện theo phần đề: Trắc nghiệm / Đúng-Sai / Trả lời ngắn) và
// "Bài học" (Bài 1..N xếp đúng thứ tự số bài). Không trộn hai loại.
function topicGroup(topic: string): "format" | "lesson" {
  return topic.startsWith("Thư viện ·") ? "format" : "lesson";
}
function topicDisplayName(topic: string): string {
  if (!topic.startsWith("Thư viện ·")) return topic;
  const section = topic.slice("Thư viện ·".length).trim();
  if (/PHẦN I\b/i.test(section) && !/PHẦN II/i.test(section)) return "Trắc nghiệm";
  if (/PHẦN II\b/i.test(section) && !/PHẦN III/i.test(section)) return "Đúng / Sai";
  if (/PHẦN III\b/i.test(section)) return "Trả lời ngắn";
  if (/PHẦN IV\b/i.test(section)) return "Tự luận";
  if (!section || /chưa rõ/i.test(section)) return "Chưa phân loại";
  return section;
}
function lessonNumber(topic: string): number {
  const match = topic.match(/Bài\s*(\d+)/i);
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
}
const FORMAT_ORDER = ["Trắc nghiệm", "Đúng / Sai", "Trả lời ngắn", "Tự luận"];
function groupTopics<T extends { topic: string }>(topics: T[]): { title: string; items: T[] }[] {
  // Alpha chốt 12/12: dạng thức chưa phân loại thì dẹp khỏi giao diện.
  const formats = topics.filter((item) => topicGroup(item.topic) === "format" && topicDisplayName(item.topic) !== "Chưa phân loại")
    .sort((a, b) => {
      const ai = FORMAT_ORDER.indexOf(topicDisplayName(a.topic));
      const bi = FORMAT_ORDER.indexOf(topicDisplayName(b.topic));
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi) || topicDisplayName(a.topic).localeCompare(topicDisplayName(b.topic), "vi");
    });
  const lessons = topics.filter((item) => topicGroup(item.topic) === "lesson")
    .sort((a, b) => lessonNumber(a.topic) - lessonNumber(b.topic) || a.topic.localeCompare(b.topic, "vi", { numeric: true }));
  return [
    ...(formats.length ? [{ title: "Dạng thức", items: formats }] : []),
    ...(lessons.length ? [{ title: "Bài học", items: lessons }] : []),
  ];
}

function MasteryTopicsTable({ topics }: { topics: MasteryTopic[] }) {
  if (!topics.length) {
    return <div className="chart-empty"><b>Chưa có dữ liệu mastery.</b><span>Em chưa làm bài nào để hệ thống tính mức vững theo chủ đề — làm vài bài rồi quay lại.</span></div>;
  }
  return <div className="spec-table-scroll"><table className="spec-table">
    <thead><tr>
      <th className="spec-content-head">Dạng thức / Bài học</th>
      <th className="spec-num">Mức vững</th>
      <th className="spec-num">Đúng (5 lần gần nhất)</th>
      <th className="spec-num">Tỉ lệ đúng*</th>
      <th className="spec-num">Lần làm gần nhất</th>
      <th className="spec-content-head">Trạng thái</th>
    </tr></thead>
    <tbody>
      {groupTopics(topics).flatMap((group) => [
        <tr key={group.title}><th colSpan={6} style={{ textAlign: "left", background: "rgba(11,107,79,.12)", fontSize: ".95rem" }}>{typeof group.title === "string" && (group.title.includes("$") || group.title.includes("\\")) ? <MathText>{group.title}</MathText> : group.title}</th></tr>,
        ...group.items.map((topic) => {
        const badge = MASTERY_BADGE[topic.level] ?? MASTERY_BADGE_FALLBACK;
        const status = !topic.sufficient
          ? "Chưa đủ dữ liệu (làm dưới 3 câu)"
          : topic.dropped
            ? "Đã tụt 1 mức vì làm sai lần gần nhất"
            : topic.due
              ? "Đến hạn ôn (qua 24 giờ)"
              : topic.eligible
                ? "Ôn được rồi (qua 12 giờ)"
                : `Chưa tới giờ ôn — mới làm ${topic.hoursSinceLast ?? 0} giờ trước`;
        return <tr key={topic.topic}>
          <th scope="row" style={{ textAlign: "left" }}>{topicDisplayName(topic.topic)}</th>
          <td className="spec-num"><span style={{ ...badge, borderRadius: 999, padding: "3px 10px", fontSize: ".78rem", fontWeight: 700, whiteSpace: "nowrap" }}>Mức {topic.level} · {topic.label}</span></td>
          <td className="spec-num">{topic.recentCorrect}/{topic.recentTotal}</td>
          <td className="spec-num">{topic.weightedRate !== null ? `${Math.round(topic.weightedRate * 100)}%` : "—"}<br /><small>{topic.correct}/{topic.total} câu</small></td>
          <td className="spec-num">{formatLastDone(topic.hoursSinceLast, topic.lastAt)}</td>
          <td>{status}</td>
        </tr>;
        }),
      ])}
    </tbody>
  </table></div>;
}

function MasteryReviewPlan({ plan, studentView = false }: { plan: TeacherMastery["plan"]; studentView?: boolean }) {
  // Phía học sinh: chỉ thông báo ngắn, ẩn chi tiết lấy/thiếu/ngân hàng
  // (wording giáo viên/kỹ thuật — Alpha chỉ 12/12).
  if (studentView) {
    if (!plan.topics.length || plan.totalPicked === 0) {
      return <p className="gate-note" role="status">{plan.nextEligibleAt !== null ? plan.message : "Chưa có bài ôn lại. Em luyện thêm trong Thư viện đề thi nhé."}</p>;
    }
    return <p className="gate-note" role="status">Bài ôn lại gồm {plan.totalPicked} câu từ các chủ đề em cần củng cố.</p>;
  }
  return <div>
    <p className="gate-note" role="status">{plan.message}</p>
    {plan.topics.length ? <ul className="practice-class-list">
      {plan.topics.map((item) => <li key={item.topic}>
        <b>{topicDisplayName(item.topic)}</b> — lấy {item.picked}/{item.planned} câu (làm lại {item.retryCount} câu đã sai + {item.freshCount} câu mới){item.levelsUsed.length ? ` · mức ${item.levelsUsed.join(", ")}` : ""}{item.missing > 0 ? ` · THIẾU ${item.missing} câu (ngân hàng chưa đủ)` : ""}
      </li>)}
    </ul> : null}
    {plan.nextEligibleAt !== null && !plan.ready ? <p className="form-note">Chủ đề gần nhất đủ 12 giờ vào {new Date(plan.nextEligibleAt).toLocaleString("vi-VN")} — tới giờ đó mới tạo được bài ôn.</p> : null}
  </div>;
}

// Nút giao + mở đề cho một bài ôn nháp (dùng lại đúng 2 action đã có của
// đề luyện gợi ý: assignLearningTask rồi setExamPublished — đề nháp phải
// mở thì học sinh mới làm được).
function ReviewDraftActions({ draft, studentId, studentName, assignedIds, publishedIds, onAssigned, onPublished }: {
  draft: ReviewDraftRef;
  studentId: number;
  studentName?: string;
  assignedIds: ReadonlySet<number>;
  publishedIds: ReadonlySet<number>;
  onAssigned: (examId: number) => void;
  onPublished: (examId: number) => void;
}) {
  const queryClient = useQueryClient();
  const assigned = draft.assigned || assignedIds.has(draft.examId);
  const published = draft.published || publishedIds.has(draft.examId);
  const assign = useMutation({
    mutationFn: () => api.assignLearningTask({
      title: draft.title,
      instructions: `Bài ôn lại (mastery) cho ${studentName ?? "em"}: trộn câu em đã làm sai trước đây + câu mới cùng dạng. Làm xong em sẽ thấy kết quả ngay.`,
      kind: "exam", examId: draft.examId, studentIds: [studentId],
    }),
    onSuccess: async () => {
      onAssigned(draft.examId);
      await queryClient.invalidateQueries({ queryKey: ["teacher-mastery", studentId] });
      toast.success("Đã giao bài ôn", "Bài ôn đã vào tab Nhiệm vụ của em — nhớ bấm “Mở đề” để em làm được.");
    },
    onError: (error) => toast.fromError(error, "Không giao được bài ôn"),
  });
  const publish = useMutation({
    mutationFn: () => api.setExamPublished({ id: draft.examId, published: true }),
    onSuccess: async () => {
      onPublished(draft.examId);
      await queryClient.invalidateQueries({ queryKey: ["teacher-mastery", studentId] });
      toast.success("Đã mở đề ôn cho học sinh", "Em sẽ thấy bài ôn trong mục “Đề luyện đang mở”.");
    },
    onError: (error) => toast.fromError(error, "Không mở được đề ôn"),
  });
  return <div className="row-actions" style={{ marginTop: 8 }}>
    {assigned ? <span className="task-state done">Đã giao</span>
      : <button type="button" className="primary" disabled={assign.isPending} onClick={() => assign.mutate()}>{assign.isPending ? "Đang giao…" : "Giao cho em"}</button>}
    {assigned && !published
      ? <button type="button" className="secondary" disabled={publish.isPending} onClick={() => publish.mutate()}>{publish.isPending ? "Đang mở…" : "Mở đề cho em"}</button>
      : null}
    {assigned && published ? <span className="task-state done">Đã mở đề</span> : null}
  </div>;
}

function TeacherMasteryChallenge({ studentId, studentName }: { studentId: number; studentName?: string }) {
  const queryClient = useQueryClient();
  const mastery = useQuery({ queryKey: ["teacher-mastery", studentId], queryFn: () => api.getTeacherStudentMastery({ studentId }) });
  const [buildResult, setBuildResult] = useState<MasteryBuildResult | null>(null);
  const [assignedIds, setAssignedIds] = useState<ReadonlySet<number>>(new Set());
  const [publishedIds, setPublishedIds] = useState<ReadonlySet<number>>(new Set());
  const build = useMutation({
    mutationFn: () => api.buildMasteryReview({ studentId }),
    onSuccess: async (data) => {
      setBuildResult(data);
      await queryClient.invalidateQueries({ queryKey: ["teacher-mastery", studentId] });
      if (data.ok) toast.success("Đã tạo bài ôn nháp", data.message);
    },
    onError: (error) => toast.fromError(error, "Không tạo được bài ôn"),
  });
  const draftFromBuild: ReviewDraftRef | null = buildResult && buildResult.ok && buildResult.examId !== null
    ? { examId: buildResult.examId, title: buildResult.title, questionCount: buildResult.questionCount, assigned: buildResult.assigned, published: false }
    : null;
  const draft = draftFromBuild ?? mastery.data?.reviewDraft ?? null;
  return <section className="data-panel" aria-label="Mastery và ôn lại">
    <div className="panel-head"><div><h3>Mastery &amp; ôn lại</h3><span>Mức vững theo chủ đề — làm sai lại thì tụt mức, qua 12 giờ thì được ôn lại, qua 24 giờ thì đến hạn ôn</span></div></div>
    {mastery.isPending ? <div className="loading">Đang tính mức vững…</div>
      : mastery.error || !mastery.data ? <p className="error">Không thể tải mastery: {formatActionError(mastery.error)}</p>
      : <>
        <div className="metric-row metrics-4" style={{ marginBottom: 12 }}>
          <article><span>Học sinh</span><strong>{mastery.data.studentName}</strong></article>
          <article><span>Band hiện tại</span><strong>{mastery.data.band}{mastery.data.bandScore !== null ? ` (${mastery.data.bandScore.toFixed(2)}/10)` : ""}</strong></article>
          <article><span>Chủ đề đến hạn ôn</span><strong>{mastery.data.topics.filter((item) => item.due).length}/{mastery.data.topics.length}</strong></article>
          <article><span>Chủ đề đã tụt mức</span><strong>{mastery.data.topics.filter((item) => item.dropped).length}</strong></article>
        </div>
        <MasteryTopicsTable topics={mastery.data.topics} />
        <p className="form-note" style={{ marginTop: 8 }}>* Bài làm gần đây được tính nặng hơn bài cũ. Mức 4 Thành thạo cần đúng từ 90% trở lên trên tối thiểu 5 câu; làm sai lần gần nhất khi đang Vững trở lên thì tụt 1 mức.</p>
        <h4 style={{ marginTop: 16 }}>Bài ôn gợi ý</h4>
        <MasteryReviewPlan plan={mastery.data.plan} />
        <div className="row-actions" style={{ marginTop: 8 }}>
          <button type="button" className="primary" disabled={build.isPending || !mastery.data.plan.ready} onClick={() => build.mutate()}>{build.isPending ? "Đang tạo bài ôn…" : "Tạo bài ôn nháp"}</button>
          {!mastery.data.plan.ready ? <span className="form-note">Chưa đủ 12 giờ từ lần làm gần nhất nên chưa tạo được bài ôn.</span> : null}
        </div>
        {build.error ? <p className="error">{formatActionError(build.error)}</p> : null}
        {buildResult ? <div className="gate-note" role="status"><b>{buildResult.message}</b>
          {buildResult.topics.length ? <ul className="practice-class-list">{buildResult.topics.map((item) => <li key={item.topic}>{item.topic} — lấy {item.picked}/{item.planned} câu (làm lại {item.retryCount} + mới {item.freshCount}){item.missing > 0 ? ` · THIẾU ${item.missing} câu` : ""}</li>)}</ul> : null}
        </div> : null}
        {draft ? <div style={{ marginTop: 12 }}>
          <b>{typeof draft.title === "string" && (draft.title.includes("$") || draft.title.includes("\\")) ? <MathText>{draft.title}</MathText> : draft.title}</b>
          <small style={{ display: "block" }}>Bài ôn nháp {draft.questionCount} câu{draft.assigned ? " · đã giao" : " · chưa giao"}{draft.published ? " · đã mở đề" : ""}</small>
          <ReviewDraftActions
            draft={draft} studentId={studentId} studentName={studentName ?? mastery.data.studentName}
            assignedIds={assignedIds} publishedIds={publishedIds}
            onAssigned={(examId) => setAssignedIds((prev) => new Set(prev).add(examId))}
            onPublished={(examId) => setPublishedIds((prev) => new Set(prev).add(examId))}
          />
        </div> : null}
      </>}
  </section>;
}

function StudentMasteryChallenge({ accessCode, sessionToken, onOpenExam }: {
  accessCode?: string;
  sessionToken?: string;
  onOpenExam?: (examId: number) => void;
}) {
  const mastery = useQuery({
    queryKey: ["my-mastery", accessCode ?? null, sessionToken ?? null],
    queryFn: () => api.getStudentMastery({ accessCode, sessionToken }),
    retry: false,
  });
  return <section className="data-panel" aria-label="Mức vững và ôn lại của em">
    <div className="panel-head"><div><h3>Mức vững của em</h3><span>Làm đúng nhiều thì mức lên, làm sai lại thì mức tụt — qua 12 giờ thì ôn lại được, qua 24 giờ thì đến hạn ôn</span></div></div>
    {mastery.isPending ? <div className="loading">Đang tính mức vững của em…</div>
      : mastery.error || !mastery.data ? <p className="error">Không thể tải mức vững: {formatActionError(mastery.error)}</p>
      : <>
        <div className="metric-row metrics-4" style={{ marginBottom: 12 }}>
          <article><span>Band hiện tại</span><strong>{mastery.data.band}{mastery.data.bandScore !== null ? ` (${mastery.data.bandScore.toFixed(2)}/10)` : ""}</strong></article>
          <article><span>Chủ đề đã Thành thạo</span><strong>{mastery.data.topics.filter((item) => item.level >= 4).length}/{mastery.data.topics.length}</strong></article>
          <article><span>Chủ đề đến hạn ôn</span><strong>{mastery.data.topics.filter((item) => item.due).length}</strong></article>
          <article><span>Chủ đề đã tụt mức</span><strong>{mastery.data.topics.filter((item) => item.dropped).length}</strong></article>
        </div>
        <MasteryTopicsTable topics={mastery.data.topics} />
        <p className="form-note" style={{ marginTop: 8 }}>* Bài làm gần đây được tính nặng hơn bài cũ. Mức 4 Thành thạo cần đúng từ 90% trở lên trên tối thiểu 5 câu.</p>
        <h4 style={{ marginTop: 16 }}>Bài ôn lại của em</h4>
        <MasteryReviewPlan plan={mastery.data.plan} studentView />
        {(() => {
          const draft = mastery.data.reviewDraft;
          if (!draft) {
            return mastery.data.plan.ready
              ? <p className="gate-note">Chưa có đề ôn nào — thầy sẽ tạo đề ôn cho em từ các chủ đề trên, em cứ làm bài thêm trong lúc chờ nhé.</p>
              : null;
          }
          if (draft.assigned && draft.published) {
            return <div style={{ marginTop: 8 }}>
              <b>{typeof draft.title === "string" && (draft.title.includes("$") || draft.title.includes("\\")) ? <MathText>{draft.title}</MathText> : draft.title}</b>
              <small style={{ display: "block" }}>Bài ôn {draft.questionCount} câu — thầy đã giao và mở đề rồi.</small>
              {onOpenExam
                ? <button type="button" className="primary" style={{ marginTop: 8 }} onClick={() => onOpenExam(draft.examId)}>Bắt đầu ôn lại →</button>
                : <small className="continue-note" style={{ display: "block", marginTop: 8 }}>Mở ở tab Nhiệm vụ → mục “Đề luyện đang mở” để làm bài ôn này.</small>}
            </div>;
          }
          if (draft.assigned) {
            return <div className="gate-note" style={{ marginTop: 8 }}><b>{typeof draft.title === "string" && (draft.title.includes("$") || draft.title.includes("\\")) ? <MathText>{draft.title}</MathText> : draft.title}</b> — thầy đã giao bài ôn nhưng chưa mở đề, em hỏi thầy để được mở đề nhé.</div>;
          }
          return <div className="gate-note" style={{ marginTop: 8 }}><b>{typeof draft.title === "string" && (draft.title.includes("$") || draft.title.includes("\\")) ? <MathText>{draft.title}</MathText> : draft.title}</b> — thầy đang chuẩn bị đề ôn cho em ({draft.questionCount} câu), thầy giao xong em sẽ thấy ở nhiệm vụ.</div>;
        })()}
      </>}
  </section>;
}

export function MasteryChallenge(props:
  | { mode: "teacher"; studentId: number; studentName?: string }
  | { mode: "student"; accessCode?: string; sessionToken?: string; onOpenExam?: (examId: number) => void }) {
  if (props.mode === "teacher") return <TeacherMasteryChallenge studentId={props.studentId} studentName={props.studentName} />;
  return <StudentMasteryChallenge accessCode={props.accessCode} sessionToken={props.sessionToken} onOpenExam={props.onOpenExam} />;
}
