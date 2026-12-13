import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, type ApiResponse } from "./api";

// Dự báo điểm thích ứng (migration 0058): mức vững BKT đã trừ quên
// theo mã kiến thức + dải điểm dự báo + chuyên đề ưu tiên + kế hoạch
// tuần theo điểm mục tiêu em tự đặt. Dữ liệu chỉ có khi em đã làm câu
// qua hệ thích ứng (adaptiveRecordAttempt / quét bài giấy).

type AdaptiveData = ApiResponse<typeof api, "adaptiveGetMastery">;

function formatScore(value: number): string {
  return value.toFixed(2).replace(".", ",");
}

export function AdaptiveForecast({ accessCode, sessionToken }: {
  accessCode?: string;
  sessionToken?: string;
}) {
  const [targetScore, setTargetScore] = useState(8);
  const query = useQuery({
    queryKey: ["adaptive-mastery", accessCode, sessionToken, targetScore],
    queryFn: () => api.adaptiveGetMastery({ accessCode, sessionToken, targetScore }),
    enabled: Boolean(accessCode || sessionToken),
    retry: false,
  });

  const data: AdaptiveData | undefined = query.data;
  const mastery = data?.mastery ?? [];
  const prediction = data?.prediction ?? null;
  const chartData = [...mastery]
    .sort((a, b) => a.pEffective - b.pEffective)
    .slice(0, 12)
    .map((item) => ({
      topic: item.title,
      percent: Math.round(item.pEffective * 100),
    }));

  return <section className="data-panel" aria-label="Dự báo điểm và mức vững thích ứng">
    <div className="panel-head">
      <h2>Dự báo điểm của em</h2>
      <span>Mức vững theo chuyên đề, đã trừ quên theo thời gian</span>
    </div>
    {query.isPending ? <div className="loading">Đang tính dự báo…</div>
      : query.error || !data ? <p className="gate-note">Chưa tải được dự báo điểm — em thử lại sau nhé.</p>
      : !mastery.length ? <div className="chart-empty">
          <b>Chưa có dữ liệu thích ứng.</b>
          <span>Em làm thêm bài luyện — hệ thống sẽ đo mức vững từng chuyên đề và dự báo dải điểm cho em.</span>
        </div>
      : <>
          {prediction ? <p className="gate-note">
            Điểm dự báo hiện tại: <b>{formatScore(prediction.expected)}/10</b>
            {" "}(dải {formatScore(prediction.low)}–{formatScore(prediction.high)},
            độ phủ dữ liệu {Math.round(prediction.coverage * 100)}%).
          </p> : null}
          <div className="chart-wrap" role="img" aria-label="Biểu đồ mức vững theo chuyên đề (phần trăm)">
            <ResponsiveContainer width="100%" height={Math.max(190, chartData.length * 44)}>
              <BarChart data={chartData} layout="vertical" margin={{ top: 8, right: 24, left: 8, bottom: 8 }} accessibilityLayer>
                <CartesianGrid stroke="var(--border)" horizontal={false} />
                <XAxis type="number" domain={[0, 100]} allowDecimals={false} stroke="var(--dim)" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="topic" width={140} tick={{ fontSize: 11, fill: "var(--dim)" }} stroke="var(--dim)" />
                <Tooltip
                  contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8 }}
                  formatter={(value) => [`${String(value)}%`, "Mức vững"]}
                />
                <Bar dataKey="percent" fill="var(--accent)" radius={[0, 5, 5, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="row-actions" style={{ marginTop: 12, alignItems: "center", gap: 8 }}>
            <label>
              Điểm mục tiêu{" "}
              <input
                type="number" min={0} max={10} step={0.5} value={targetScore}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  if (Number.isFinite(value)) setTargetScore(Math.min(10, Math.max(0, value)));
                }}
                style={{ width: 72 }}
                aria-label="Điểm mục tiêu thang 10"
              />
            </label>
            {prediction ? <span className="gate-note">
              Ưu tiên gỡ điểm: {prediction.priorities.map((item) => `${item.title} (+${formatScore(item.potentialGain)})`).join(" · ")}
            </span> : null}
          </div>
          {prediction ? <p className="gate-note" role="status" style={{ marginTop: 8 }}>
            {prediction.weeklyPlan.note}
          </p> : null}
        </>}
  </section>;
}
