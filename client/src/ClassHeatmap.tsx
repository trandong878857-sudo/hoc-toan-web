import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import { formatActionError } from "./Toast";

// Mục 18 (C5) — Heat map lớp cho giáo viên.
// Hàng = học sinh, cột = chủ đề/dạng, ô màu = mức vững (tỉ lệ đúng).
// Dữ liệu từ api.getClassHeatmap (tính thuần code từ bài làm đã có +
// bản chụp phân tích chỗ yếu). Ô dưới 3 câu làm cơ sở thì rate = null
// và hiện "—" (chưa đủ dữ liệu), không tô màu theo tỉ lệ.
//
// ĐIỂM GẮN (do điều phối viên gắn vào App.tsx — file này KHÔNG tự gắn):
//   InsightsView, tab "tasks" (App.tsx, ngay sau <PracticeSuggestionsPanel />),
//   <ClassHeatmap /> — không cần props (mặc định toàn bộ học sinh trong
//   phạm vi giáo viên). Muốn giới hạn một lớp thì truyền courseId (id khóa
//   học trong getWorkspace) hoặc className (tên lớp kiểu "12A1").

type HeatmapData = ApiResponse<typeof api, "getClassHeatmap">;
type HeatmapCell = HeatmapData["students"][number]["cells"][number];

function cellStyle(cell: HeatmapCell): { background: string; color: string } {
  if (!cell.sufficient || cell.rate === null) return { background: "#ececec", color: "#666666" };
  if (cell.rate >= 0.85) return { background: "#15803d", color: "#ffffff" };
  if (cell.rate >= 0.65) return { background: "#86efac", color: "#14532d" };
  if (cell.rate >= 0.4) return { background: "#fde68a", color: "#713f12" };
  return { background: "#fca5a5", color: "#7f1d1d" };
}

function cellLabel(cell: HeatmapCell): string {
  if (!cell.sufficient || cell.rate === null) return "—";
  return `${Math.round(cell.rate * 100)}%`;
}

function levelWord(rate: number | null, sufficient: boolean): string {
  if (!sufficient || rate === null) return "chưa đủ dữ liệu";
  if (rate >= 0.85) return "thành thạo";
  if (rate >= 0.65) return "vững";
  if (rate >= 0.4) return "làm quen";
  return "chưa vững";
}

export function ClassHeatmap({ courseId, className }: { courseId?: number | null; className?: string | null }) {
  const [sort, setSort] = useState<"name" | "weakest">("weakest");
  const [selected, setSelected] = useState<{ studentId: number; topic: string } | null>(null);
  const heatmap = useQuery({
    queryKey: ["class-heatmap", courseId ?? null, className ?? null],
    queryFn: () => api.getClassHeatmap({ courseId: courseId ?? undefined, className: className ?? undefined }),
  });
  const students = useMemo(() => {
    const list = heatmap.data?.students ?? [];
    if (sort === "name") return [...list].sort((a, b) => a.name.localeCompare(b.name, "vi"));
    return [...list].sort((a, b) => (a.rate ?? 1) - (b.rate ?? 1) || a.name.localeCompare(b.name, "vi"));
  }, [heatmap.data, sort]);
  const selectedDetail = useMemo(() => {
    if (!selected || !heatmap.data) return null;
    const student = heatmap.data.students.find((item) => item.studentId === selected.studentId);
    const cell = student?.cells.find((item) => item.topic === selected.topic);
    if (!student || !cell) return null;
    return { student, cell };
  }, [selected, heatmap.data]);

  return <section className="data-panel" aria-label="Heat map lớp">
    <div className="panel-head"><div><h3>Heat map lớp — mức vững theo chủ đề</h3><span>Hàng là học sinh, cột là chủ đề · ô màu là tỉ lệ đúng · bấm vào một ô để xem số liệu chi tiết</span></div>
      <label className="gate-note">Xếp theo{" "}
        <select value={sort} onChange={(e) => setSort(e.target.value as "name" | "weakest")} aria-label="Xếp học sinh trong heat map">
          <option value="weakest">Yếu nhất trước</option>
          <option value="name">Tên A–Z</option>
        </select>
      </label>
    </div>
    {heatmap.isPending ? <div className="loading">Đang tính heat map lớp…</div>
      : heatmap.error || !heatmap.data ? <p className="error">Không tải được heat map lớp: {formatActionError(heatmap.error)}</p>
      : heatmap.data.students.length === 0 ? <div className="chart-empty"><b>Chưa có học sinh nào trong phạm vi này.</b><span>Thêm học sinh rồi cho các em làm bài — heat map sẽ hiện khi có bài làm.</span></div>
      : <>
        <p className="gate-note">
          {heatmap.data.studentsWithData}/{heatmap.data.totalStudents} em đã có bài làm ·{" "}
          Ô xám “—” = chưa đủ dữ liệu (dưới {heatmap.data.insufficientMin} câu ở chủ đề đó) ·{" "}
          Tỉ lệ tính trên toàn bộ bài làm (luyện trong khóa + đề đã tạo + đề thư viện qua link).
        </p>
        <div className="heatmap-legend" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 10 }} aria-label="Chú thích màu heat map">
          <span style={{ background: "#15803d", color: "#fff", padding: "2px 8px", borderRadius: 4 }}>≥85% thành thạo</span>
          <span style={{ background: "#86efac", color: "#14532d", padding: "2px 8px", borderRadius: 4 }}>65–84% vững</span>
          <span style={{ background: "#fde68a", color: "#713f12", padding: "2px 8px", borderRadius: 4 }}>40–64% làm quen</span>
          <span style={{ background: "#fca5a5", color: "#7f1d1d", padding: "2px 8px", borderRadius: 4 }}>&lt;40% chưa vững</span>
          <span style={{ background: "#ececec", color: "#666", padding: "2px 8px", borderRadius: 4 }}>— chưa đủ dữ liệu</span>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="heatmap-table" style={{ borderCollapse: "collapse", minWidth: "100%" }}>
            <thead><tr>
              <th style={{ textAlign: "left", padding: "6px 8px", minWidth: 140 }}>Học sinh</th>
              <th style={{ textAlign: "center", padding: "6px 8px" }}>Chung</th>
              {heatmap.data.topics.map((topic) => <th key={topic} style={{ textAlign: "center", padding: "6px 4px", minWidth: 64, fontSize: 12 }}>{topic}</th>)}
            </tr></thead>
            <tbody>
              {students.map((student) => <tr key={student.studentId}>
                <td style={{ padding: "6px 8px" }}><b>{student.name}</b><br /><small>{student.className || "Chưa đặt lớp"}{student.weakTopicCount ? ` · ${student.weakTopicCount} chủ đề yếu` : ""}</small></td>
                <td style={{ textAlign: "center", padding: "6px 8px" }}>{student.rate !== null ? `${Math.round(student.rate * 100)}%` : "—"}<br /><small>{student.correct}/{student.total} câu</small></td>
                {student.cells.map((cell) => {
                  const style = cellStyle(cell);
                  const isSelected = selected?.studentId === student.studentId && selected?.topic === cell.topic;
                  return <td key={cell.topic} style={{ padding: 2, textAlign: "center" }}>
                    <button
                      type="button"
                      onClick={() => setSelected(isSelected ? null : { studentId: student.studentId, topic: cell.topic })}
                      title={`${student.name} — ${cell.topic}: ${cell.sufficient && cell.rate !== null ? `đúng ${cell.correct}/${cell.total} (${Math.round(cell.rate * 100)}%) — ${levelWord(cell.rate, cell.sufficient)}` : `chưa đủ dữ liệu (mới làm ${cell.total} câu, cần tối thiểu ${heatmap.data?.insufficientMin ?? 3} câu)`}`}
                      aria-label={`${student.name}, ${cell.topic}: ${cell.sufficient && cell.rate !== null ? `${Math.round(cell.rate * 100)}%, đúng ${cell.correct} trên ${cell.total} câu` : `chưa đủ dữ liệu, mới làm ${cell.total} câu`}`}
                      style={{ ...style, width: "100%", minWidth: 56, padding: "8px 2px", border: isSelected ? "2px solid #111" : "1px solid rgba(0,0,0,0.15)", borderRadius: 4, cursor: "pointer", fontWeight: 600 }}
                    >{cellLabel(cell)}</button>
                  </td>;
                })}
              </tr>)}
              <tr>
                <td style={{ padding: "6px 8px" }}><b>Trung bình lớp</b></td>
                <td style={{ textAlign: "center", padding: "6px 8px" }}>—</td>
                {heatmap.data.topicSummaries.map((summary) => <td key={summary.topic} style={{ textAlign: "center", padding: "6px 4px" }}>
                  {summary.rate !== null ? <><b>{Math.round(summary.rate * 100)}%</b><br /><small>{summary.weakStudents}/{summary.studentsWithData} em yếu</small></> : "—"}
                </td>)}
              </tr>
            </tbody>
          </table>
        </div>
        {selectedDetail ? <div className="gate-note" role="status" style={{ marginTop: 10 }}>
          <b>{selectedDetail.student.name} — {selectedDetail.cell.topic}:</b>{" "}
          {selectedDetail.cell.sufficient && selectedDetail.cell.rate !== null
            ? <>đúng {selectedDetail.cell.correct}/{selectedDetail.cell.total} câu ({Math.round(selectedDetail.cell.rate * 100)}%) — {levelWord(selectedDetail.cell.rate, true)}.</>
            : <>chưa đủ dữ liệu — em mới làm {selectedDetail.cell.total} câu ở chủ đề này (cần tối thiểu {heatmap.data?.insufficientMin ?? 3} câu mới kết luận).</>}
          {" "}Nhìn cả hàng để biết em vững/yếu ở đâu, nhìn cột “Trung bình lớp” để biết chủ đề nào cả lớp đang yếu nhất.
        </div> : null}
      </>}
  </section>;
}
