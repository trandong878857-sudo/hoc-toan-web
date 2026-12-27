// W6-1 (R41-050..052): Tách riêng Recharts ra khỏi entry bundle của App.tsx
// để Mặt tiền, Đăng nhập, /hoc/hom-nay và /thi/<token> không phải tải ~500 KiB Recharts.
import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface WeakTopicItem {
  topic: string;
  wrong: number;
  total: number;
}

export interface RadarAxisItem {
  label: string;
  percent: number | null;
  correct?: number;
  total?: number;
}

export interface StudentRadarInput {
  name: string;
  overallPercent: number | null;
  radarLessons: { axes: RadarAxisItem[]; groupedByChapter?: boolean };
  radarLevels: { axes: RadarAxisItem[] };
}

function overallClassification(percent: number | null): string {
  if (percent === null) return "CHƯA ĐỦ DỮ LIỆU";
  if (percent >= 80) return "TỐT";
  if (percent >= 65) return "KHÁ";
  if (percent >= 50) return "TRUNG BÌNH";
  return "CẦN CỐ GẮNG";
}

export function WeakTopicChartInner({ topics }: { topics: WeakTopicItem[] }) {
  const data = topics.map((item) => ({
    topic: item.topic,
    wrong: item.wrong,
    rate: Math.round((item.wrong / item.total) * 100),
  }));
  if (!data.length) {
    return (
      <div className="chart-empty">
        <b>Chưa phát hiện nội dung yếu.</b>
        <span>Làm bài có gắn nội dung kiến thức để hệ thống phân tích lỗi sai.</span>
      </div>
    );
  }
  return (
    <div className="chart-wrap" role="img" aria-label="Biểu đồ số câu sai theo nội dung kiến thức">
      <ResponsiveContainer width="100%" height={Math.max(190, data.length * 52)}>
        <BarChart data={data} layout="vertical" margin={{ top: 8, right: 24, left: 8, bottom: 8 }} accessibilityLayer>
          <CartesianGrid stroke="var(--border)" horizontal={false} />
          <XAxis type="number" domain={[0, "dataMax"]} allowDecimals={false} stroke="var(--dim)" />
          <YAxis type="category" dataKey="topic" width={118} tick={{ fontSize: 11, fill: "var(--dim)" }} stroke="var(--dim)" />
          <Tooltip
            contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8 }}
            formatter={(value, _name, entry) => [`${String(value)} câu (${String(entry.payload.rate)}%)`, "Sai"]}
          />
          <Bar dataKey="wrong" fill="var(--accent)" radius={[0, 5, 5, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function StudentRadarInner({ student }: { student: StudentRadarInput }) {
  const [mode, setMode] = useState<"lessons" | "levels">("lessons");
  const source = mode === "lessons" ? student.radarLessons.axes : student.radarLevels.axes;
  const data = source.map((axis) => ({
    label: axis.label.length > 26 ? `${axis.label.slice(0, 26)}…` : axis.label,
    chart: axis.percent ?? 0,
    percent: axis.percent,
  }));
  const classification = overallClassification(student.overallPercent);
  const radarTotals = source.reduce(
    (sum, axis) => ({ correct: sum.correct + (axis.correct ?? 0), total: sum.total + (axis.total ?? 0) }),
    { correct: 0, total: 0 },
  );
  return (
    <div className="student-radar">
      <div className="radar-mode-toggle" role="group" aria-label="Chế độ biểu đồ radar tiến bộ">
        <button type="button" className={mode === "lessons" ? "active" : ""} aria-pressed={mode === "lessons"} onClick={() => setMode("lessons")}>
          Theo bài học
        </button>
        <button type="button" className={mode === "levels" ? "active" : ""} aria-pressed={mode === "levels"} onClick={() => setMode("levels")}>
          Theo 4 mức độ
        </button>
      </div>
      {mode === "lessons" && student.radarLessons.groupedByChapter ? (
        <p className="gate-note">Số bài học của năm học nhiều nên biểu đồ đang gom các bài theo chương cho dễ đọc.</p>
      ) : null}
      {source.length >= 3 ? (
        <div
          className="chart-wrap"
          role="img"
          aria-label={`Biểu đồ radar tiến bộ ${mode === "lessons" ? "theo bài học" : "theo 4 mức độ"} của ${student.name}`}
        >
          <ResponsiveContainer width="100%" height={330}>
            <RadarChart data={data} outerRadius="66%" margin={{ top: 18, right: 34, bottom: 18, left: 34 }}>
              <PolarGrid stroke="var(--border)" />
              <PolarAngleAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--dim)" }} />
              <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
              <Tooltip
                contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8 }}
                formatter={(_value, _name, entry) => {
                  const percent = (entry as { payload?: { percent?: number | null } }).payload?.percent;
                  return [percent === null || percent === undefined ? "Chưa có dữ liệu" : `${percent}% làm đúng`, "Tỉ lệ làm đúng"];
                }}
              />
              <Radar name="Tỉ lệ làm đúng" dataKey="chart" stroke="var(--accent)" fill="var(--accent)" fillOpacity={0.32} strokeWidth={2} />
            </RadarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="chart-empty">
          <b>Chưa đủ dữ liệu để vẽ radar.</b>
          <span>Khi học sinh có điểm kiểm tra hoặc bài làm ở ít nhất 3 bài / nội dung, biểu đồ radar sẽ hiện tại đây.</span>
        </div>
      )}
      {source.length ? (
        <ul className="radar-axis-list">
          {source.map((axis) => (
            <li key={axis.label}>
              <span>{axis.label}</span>
              <b>{axis.percent === null ? "Chưa có dữ liệu" : `${axis.percent}% · đúng ${axis.correct}/${axis.total}`}</b>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="radar-verdict">
        Xếp loại kết quả đánh giá CHUNG: <strong>{classification}</strong>
        {student.overallPercent !== null ? (
          <span> · Tỉ lệ làm đúng chung: {student.overallPercent}% (đúng {radarTotals.correct}/{radarTotals.total} câu)</span>
        ) : (
          <span> · Chưa có điểm hay bài làm nào để xếp loại</span>
        )}
      </p>
    </div>
  );
}

export default { WeakTopicChartInner, StudentRadarInner };
