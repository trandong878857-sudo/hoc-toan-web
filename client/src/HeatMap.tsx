// Heat map lớp cho giáo viên — mục 18 (C5) của báo cáo rà soát giao diện.
// Hàng = học sinh, cột = chủ đề/bài học, ô = mức vững suy từ tỉ lệ đúng
// trong bài làm của em ở chủ đề đó (kèm mẫu số "đúng/tổng" trong ô).
//
// Mức vững (định nghĩa ở phía máy chủ — heatmapLevelFor, khớp ngưỡng chỗ
// yếu migration 0041: sai ≥ 50% tức đúng ≤ 50% là Yếu):
//   Vững đúng > 80% · Khá đúng 60–80% · Cần củng cố đúng 50–60% ·
//   Yếu đúng ≤ 50% · Chưa có dữ liệu khi làm < 3 câu ở chủ đề đó.
// Ô nào cũng có CHỮ mức trong ô, không chỉ dùng màu (WCAG 1.4.1).
// Cột xếp theo số học sinh yếu ở chủ đề đó (yếu nhất trước); cột chỉ có
// trong danh mục ngân hàng mà chưa em nào làm xếp cuối (toàn "Chưa có
// dữ liệu"). Lọc được theo lớp/khóa qua props courseId/className.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import { formatActionError } from "./Toast";

type Heatmap = ApiResponse<typeof api, "getClassHeatmap">;
type HeatCell = Heatmap["students"][number]["cells"][number];
type HeatLevel = HeatCell["level"];

// Màu ô cố định (không theo theme): nền nhạt + chữ đậm để đọc được trên
// cả nền sáng lẫn tối, và mức còn được ghi bằng chữ trong ô.
const LEVEL_STYLE: Record<HeatLevel, { background: string; color: string }> = {
  strong: { background: "#dcfce7", color: "#14532d" },
  fair: { background: "#dbeafe", color: "#1e3a8a" },
  review: { background: "#fef3c7", color: "#713f12" },
  weak: { background: "#fee2e2", color: "#7f1d1d" },
  "no-data": { background: "#f1f5f9", color: "#64748b" },
};
const LEVEL_ORDER: HeatLevel[] = ["strong", "fair", "review", "weak", "no-data"];
const LEVEL_DEFINITION: Record<HeatLevel, string> = {
  strong: "Vững — đúng trên 80%",
  fair: "Khá — đúng 60–80%",
  review: "Cần củng cố — đúng 50–60%",
  weak: "Yếu — đúng từ 50% trở xuống",
  "no-data": "Chưa có dữ liệu — làm dưới 3 câu",
};

export function HeatMap({ courseId, className, onSelectStudent }: {
  courseId?: number;
  className?: string;
  // Điều phối viên nối vào: bấm tên học sinh thì mở hồ sơ của em đó.
  onSelectStudent?: (studentId: number) => void;
}) {
  const [search, setSearch] = useState("");
  const heatmap = useQuery({
    queryKey: ["class-heatmap", courseId ?? null, className ?? null],
    queryFn: () => api.getClassHeatmap({ courseId, className }),
  });
  const rows = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("vi");
    const all = heatmap.data?.students ?? [];
    if (!query) return all;
    return all.filter((row) => row.name.toLocaleLowerCase("vi").includes(query) || row.className.toLocaleLowerCase("vi").includes(query));
  }, [heatmap.data, search]);
  const summaries = useMemo(() => {
    const byTopic = new Map((heatmap.data?.topicSummaries ?? []).map((item) => [item.topic, item]));
    return (heatmap.data?.topics ?? []).map((topic) => byTopic.get(topic) ?? null);
  }, [heatmap.data]);

  return <section className="data-panel" aria-label="Heat map lớp">
    <div className="panel-head"><div><h3>Heat map lớp</h3><span>Nhìn một cái biết cả lớp yếu chủ đề nào — mỗi ô ghi rõ mức vững và số câu làm cơ sở, không chỉ tô màu</span></div></div>
    {heatmap.isPending ? <div className="loading">Đang tính heat map cả lớp…</div>
      : heatmap.error || !heatmap.data ? <p className="error">Không thể tải heat map: {formatActionError(heatmap.error)}</p>
      : heatmap.data.totalStudents === 0 ? <div className="chart-empty"><b>Chưa có học sinh nào trong phạm vi này.</b><span>Thêm học sinh hoặc chọn lớp khác để xem heat map.</span></div>
      : <>
        <div className="row-actions" style={{ marginBottom: 12 }}>
          <label className="field" style={{ flex: "1 1 220px" }}><span>Tìm học sinh</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Gõ tên hoặc lớp…" aria-label="Tìm học sinh trong heat map" /></label>
          <span className="form-note" style={{ alignSelf: "end" }}>{heatmap.data.totalStudents} học sinh · {heatmap.data.studentsWithData} em đã có bài làm · tính lúc {new Date(heatmap.data.computedAt).toLocaleTimeString("vi-VN")}</span>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }} role="list" aria-label="Chú thích mức vững">
          {LEVEL_ORDER.map((level) => <span key={level} role="listitem" style={{ ...LEVEL_STYLE[level], borderRadius: 999, padding: "3px 10px", fontSize: ".78rem", fontWeight: 700 }}>{LEVEL_DEFINITION[level]}</span>)}
        </div>
        {rows.length === 0 ? <div className="chart-empty"><b>Không tìm thấy học sinh nào khớp “{search}”.</b><span>Thử gõ tên khác hoặc xóa ô tìm kiếm.</span></div>
          : <div className="spec-table-scroll">
            <table className="spec-table">
              <thead><tr>
                <th className="spec-content-head" style={{ position: "sticky", left: 0, zIndex: 1, minWidth: 170 }}>Học sinh</th>
                <th className="spec-num" style={{ minWidth: 76 }}>Đúng chung</th>
                <th className="spec-num" style={{ minWidth: 64 }}>Bài yếu</th>
                {heatmap.data.topics.map((topic) => <th key={topic} title={topic} style={{ minWidth: 92 }}>{topic}</th>)}
              </tr></thead>
              <tbody>
                {rows.map((row) => <tr key={row.studentId}>
                  <th scope="row" style={{ position: "sticky", left: 0, zIndex: 1, textAlign: "left", background: "var(--surface)" }}>
                    {onSelectStudent
                      ? <button type="button" className="text-button" style={{ fontWeight: 700, textAlign: "left", padding: 0 }} onClick={() => onSelectStudent(row.studentId)}>{row.name}</button>
                      : <span>{row.name}</span>}
                    <br /><small style={{ fontWeight: 400 }}>{row.className || "Chưa đặt lớp"}</small>
                  </th>
                  <td className="spec-num">{row.rate !== null ? `${Math.round(row.rate * 100)}%` : "—"}<br /><small>{row.correct}/{row.total} câu</small></td>
                  <td className="spec-num">{row.weakTopicCount}</td>
                  {row.cells.map((cell) => <td key={cell.topic} className="spec-num" style={{ padding: 0 }}>
                    <div title={`${cell.topic}: ${cell.levelLabel}${cell.total ? ` — đúng ${cell.correct}/${cell.total} câu` : " — chưa làm câu nào"}`} style={{ ...LEVEL_STYLE[cell.level], minHeight: 48, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 1, padding: "5px 4px" }}>
                      <b style={{ fontSize: ".78rem", whiteSpace: "nowrap" }}>{cell.levelLabel}</b>
                      <span style={{ fontSize: ".72rem", whiteSpace: "nowrap" }}>{cell.total ? `${cell.correct}/${cell.total} đúng` : "0 câu"}</span>
                    </div>
                  </td>)}
                </tr>)}
              </tbody>
              <tfoot><tr>
                <th scope="row" style={{ position: "sticky", left: 0, zIndex: 1, textAlign: "left", background: "var(--surface)" }}>Tổng lớp</th>
                <td className="spec-num">—</td>
                <td className="spec-num">—</td>
                {summaries.map((summary, index) => <td key={heatmap.data?.topics[index] ?? index} className="spec-num">
                  {summary && summary.total > 0
                    ? <><b>{summary.rate !== null ? `${Math.round(summary.rate * 100)}%` : "—"}</b><br /><small>yếu {summary.weakStudents}/{summary.studentsWithData} em</small></>
                    : <small>chưa có dữ liệu</small>}
                </td>)}
              </tr></tfoot>
            </table>
          </div>}
        <p className="form-note" style={{ marginTop: 10 }}>Mức “Yếu” khớp ngưỡng chỗ yếu của hệ phân tích (sai từ 50% trở lên trên tối thiểu {heatmap.data.insufficientMin} câu). Cột xếp theo số học sinh yếu ở chủ đề đó, yếu nhất trước — chủ đề chỉ có trong danh mục ngân hàng mà chưa em nào làm xếp cuối.</p>
      </>}
  </section>;
}
