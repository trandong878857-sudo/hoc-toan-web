import { useState } from "react";
import { MathText } from "./MathText";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import { formatActionError, toast } from "./Toast";

// Mục 19 (C6) — Mastery theo chủ đề + ôn lại sau 12–24h (kiểu Khan
// Mastery Challenge). Mức vững tính thuần code từ lịch sử bài làm:
// tỉ lệ đúng có trọng số thời gian (bài mới nặng hơn bài cũ, nửa đời
// 14 ngày); làm sai ở lần gần nhất khi đang Vững/Thành thạo thì tụt
// 1 mức. Bài ôn chỉ gợi ý khi đã qua 12h từ lần làm chủ đề đó (qua
// 24h thì "đến hạn ôn"); bài ôn trộn câu đã làm sai + câu mới cùng dạng,
// tối đa 10 câu. Đề ôn là đề NHÁP — học sinh chỉ làm được sau khi giáo
// viên giao qua nhiệm vụ (assertExamReadable chặn đề chưa mở).
//
// ĐIỂM GẮN (do điều phối viên gắn vào App.tsx — file này KHÔNG tự gắn):
//  A. Phía học sinh — StudentPortal, tab phụ "weak" ("Nội dung cần củng
//     cố", App.tsx ~2668, ngay dưới panel "Tỉ lệ sai theo nội dung"):
//       <MasteryReview mode="student" accessCode={accessCode || undefined}
//         sessionToken={sessionToken || undefined}
//         onRequestOpenExam={onRequestOpenExam} />
//     (StudentPortal hiện chưa có prop onRequestOpenExam — xem ContinueCard
//     dùng onRequestOpenExam ở StudentMissionsSection để lấy hàm mở đề
//     đúng luồng; nếu chưa truyền được thì bỏ prop này, nút "Làm bài ôn"
//     sẽ hiện lời nhắn thay vì mở đề.)
//  B. Phía giáo viên — hồ sơ một em trong InsightsView (App.tsx ~1769,
//     ngay sau <StudentPracticePanel student={active} />):
//       <MasteryReview mode="teacher" studentId={active.id}
//         studentName={active.name} />
//     Nút "Tạo bài ôn" tạo đề nháp rồi nút "Giao cho em" giao qua
//     assignLearningTask (kind "exam") như nút giao đề luyện đã có.

type MasteryData = ApiResponse<typeof api, "getStudentMastery">;
type MasteryTopic = MasteryData["topics"][number];
type MasteryBuildResult = ApiResponse<typeof api, "buildMasteryReview">;

const LEVEL_STYLE: Record<number, { background: string; color: string }> = {
  0: { background: "#fca5a5", color: "#7f1d1d" },
  1: { background: "#fde68a", color: "#713f12" },
  2: { background: "#86efac", color: "#14532d" },
  3: { background: "#15803d", color: "#ffffff" },
};

function formatHoursAgo(hours: number | null, lastAt: number | null): string {
  if (hours === null || lastAt === null) return "chưa làm lần nào";
  if (hours < 1) return "vừa làm xong (dưới 1 giờ trước)";
  if (hours < 24) return `${Math.floor(hours)} giờ trước`;
  const days = Math.floor(hours / 24);
  return `${days} ngày trước`;
}

function formatWait(nextEligibleAt: number | null): string {
  if (nextEligibleAt === null) return "";
  const hours = Math.max(0, (nextEligibleAt - Date.now()) / 3600000);
  if (hours < 1) return "dưới 1 giờ nữa";
  if (hours < 24) return `khoảng ${Math.ceil(hours)} giờ nữa`;
  return `khoảng ${Math.ceil(hours / 24)} ngày nữa`;
}

export function MasteryReview({ mode, accessCode, sessionToken, studentId, studentName, onRequestOpenExam }: {
  mode: "student" | "teacher";
  accessCode?: string;
  sessionToken?: string;
  studentId?: number;
  studentName?: string;
  onRequestOpenExam?: (examId: number) => void;
}) {
  const queryClient = useQueryClient();
  const [built, setBuilt] = useState<MasteryBuildResult | null>(null);
  const [assigned, setAssigned] = useState(false);
  const mastery = useQuery({
    queryKey: mode === "student" ? ["my-mastery", accessCode, sessionToken] : ["teacher-student-mastery", studentId],
    queryFn: () => mode === "student"
      ? api.getStudentMastery({ accessCode, sessionToken })
      : api.getTeacherStudentMastery({ studentId: studentId ?? 0 }),
    enabled: mode === "student" ? Boolean(accessCode || sessionToken) : typeof studentId === "number",
    retry: false,
  });
  const build = useMutation({
    mutationFn: () => api.buildMasteryReview({ studentId: studentId ?? 0 }),
    onSuccess: async (data) => {
      setBuilt(data);
      setAssigned(Boolean(data.assigned));
      await queryClient.invalidateQueries({ queryKey: ["teacher-student-mastery", studentId] });
      await queryClient.invalidateQueries({ queryKey: ["practice-suggestions"] });
      if (data.ok) toast.success("Đã tạo bài ôn nháp", data.message);
      else toast.error("Chưa tạo được bài ôn", data.message);
    },
    onError: (error) => toast.fromError(error, "Không tạo được bài ôn"),
  });
  const assign = useMutation({
    mutationFn: (exam: { examId: number; title: string }) => api.assignLearningTask({
      title: exam.title,
      instructions: `Bài ôn theo mức vững cho ${studentName ?? "em"} — trộn câu đã làm sai và câu mới cùng dạng. Làm xong em sẽ thấy kết quả ngay.`,
      kind: "exam", examId: exam.examId, studentIds: [studentId ?? 0],
    }),
    onSuccess: async () => {
      setAssigned(true);
      await queryClient.invalidateQueries({ queryKey: ["teacher-student-mastery", studentId] });
      await queryClient.invalidateQueries({ queryKey: ["student-insights"] });
      toast.success("Đã giao bài ôn", `Bài ôn đã vào tab Nhiệm vụ của ${studentName ?? "em"}.`);
    },
    onError: (error) => toast.fromError(error, "Không giao được bài ôn"),
  });

  const data = mastery.data;
  const plan = data?.plan;
  const draft = built?.ok && built.examId !== null
    ? { examId: built.examId, title: built.title, questionCount: built.questionCount, assigned }
    : data?.reviewDraft ?? null;

  return <section className="data-panel" aria-label="Mức vững theo chủ đề và bài ôn">
    <div className="panel-head"><div><h3>Mức vững theo chủ đề — ôn lại sau 12–24 giờ</h3><span>Tỉ lệ đúng có trọng số thời gian (bài mới nặng hơn) · làm sai ở lần gần nhất thì tụt 1 mức · bài ôn trộn câu đã sai + câu mới cùng dạng</span></div></div>
    {mastery.isPending ? <div className="loading">Đang tính mức vững…</div>
      : mastery.error || !data ? <p className="error">Không tải được mức vững: {formatActionError(mastery.error)}</p>
      : <>
        <p className="gate-note">Mức hiện tại: <b>{data.band}</b>{data.bandScore !== null ? ` (${data.bandScore.toFixed(2)}/10)` : ""} · {data.topics.length} chủ đề đã có bài làm.</p>
        {data.topics.length ? <div className="task-list">
          {data.topics.map((topic: MasteryTopic) => {
            const style = LEVEL_STYLE[topic.level] ?? LEVEL_STYLE[0];
            return <article key={topic.topic} className="task">
              <div className="task-main">
                <b>{typeof topic.topic === "string" && (topic.topic.includes("$") || topic.topic.includes("\\")) ? <MathText>{topic.topic}</MathText> : topic.topic}</b>{" "}
                <span style={{ ...style, padding: "2px 8px", borderRadius: 4, fontSize: 12, fontWeight: 700 }}>Mức {topic.level} · {topic.label}</span>
                {topic.dropped ? <small>{" "}· Tụt 1 mức vì làm sai ở lần gần nhất</small> : null}
                {topic.due ? <small>{" "}· Đến hạn ôn</small> : topic.eligible ? <small>{" "}· Ôn được rồi</small> : null}
                <small>
                  Đúng {topic.correct}/{topic.total} câu
                  {topic.weightedRate !== null ? ` · tỉ lệ đúng có trọng số ${Math.round(topic.weightedRate * 100)}%` : ""}
                  {` · 5 lần gần nhất đúng ${topic.recentCorrect}/${topic.recentTotal}`}
                  {topic.weakestLevel !== null ? ` · yếu nhất mức ${topic.weakestLevel}` : ""}
                </small>
                <small>Lần làm gần nhất: {formatHoursAgo(topic.hoursSinceLast, topic.lastAt)}{!topic.eligible && topic.lastAt !== null ? ` — ôn được sau ${formatWait((topic.lastAt ?? 0) + 12 * 3600000)}` : ""}</small>
              </div>
            </article>;
          })}
        </div> : <div className="chart-empty"><b>Chưa có dữ liệu để tính mức vững.</b><span>Em làm vài bài đã — mỗi chủ đề cần tối thiểu 3 câu mới tính được mức.</span></div>}
        {plan ? <div className="gate-note" role="status" style={{ marginTop: 12 }}>
          <b>Bài ôn gợi ý: </b>{plan.message}{" "}
          {plan.ready ? plan.topics.map((item) => `${item.topic}: ${item.picked}/${item.planned} câu (${item.retryCount} câu làm lại · ${item.freshCount} câu mới)`).join(" · ") : ""}
          {!plan.ready && plan.nextEligibleAt !== null ? ` Chủ đề gần nhất ôn được sau ${formatWait(plan.nextEligibleAt)}.` : ""}
        </div> : null}
        {mode === "teacher" ? <div className="row-actions" style={{ marginTop: 12 }}>
          <button type="button" className="primary" disabled={build.isPending || !plan?.ready} onClick={() => build.mutate()}>
            {build.isPending ? "Đang tạo bài ôn…" : "Tạo bài ôn (tối đa 10 câu)"}
          </button>
          {plan && !plan.ready ? <span className="gate-note">Chưa có chủ đề nào qua 12 giờ để ôn lại.</span> : null}
        </div> : null}
        {built && !built.ok ? <p className="error" style={{ marginTop: 8 }}>{built.message}</p> : null}
        {draft && mode === "teacher" ? <div className="gate-note" role="status" style={{ marginTop: 8 }}>
          <b>Bài ôn nháp “{typeof draft.title === "string" && (draft.title.includes("$") || draft.title.includes("\\")) ? <MathText>{draft.title}</MathText> : draft.title}”</b> — {draft.questionCount} câu · {draft.assigned || assigned ? "đã giao cho em" : "chưa giao"}.
          {" "}{draft.assigned || assigned ? null : <button type="button" className="primary" disabled={assign.isPending} onClick={() => assign.mutate({ examId: draft.examId, title: draft.title })} style={{ marginLeft: 8 }}>{assign.isPending ? "Đang giao…" : "Giao cho em"}</button>}
        </div> : null}
        {draft && mode === "student" ? <div className="row-actions" style={{ marginTop: 12 }}>
          {draft.assigned
            ? <button type="button" className="primary" onClick={() => { if (onRequestOpenExam) onRequestOpenExam(draft.examId); else toast.info("Bài ôn đã được giao", "Mở tab Nhiệm vụ để làm bài ôn này."); }}>Làm bài ôn →</button>
            : <span className="gate-note">Thầy đã chuẩn bị bài ôn “{typeof draft.title === "string" && (draft.title.includes("$") || draft.title.includes("\\")) ? <MathText>{draft.title}</MathText> : draft.title}” ({draft.questionCount} câu) nhưng chưa giao — em nhắc thầy giao nhé.</span>}
        </div> : null}
        {mode === "student" && !draft && plan?.ready ? <p className="gate-note" style={{ marginTop: 12 }}>Bài ôn đã sẵn sàng theo kế hoạch trên — em nhờ thầy tạo và giao bài ôn nhé.</p> : null}
      </>}
  </section>;
}
