import { useMemo, useState } from "react";
import { MathText } from "./MathText";
import { useQuery } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";

type InsightsResponse = ApiResponse<typeof api, "listStudentInsights">;
type StudentInsight = InsightsResponse["students"][number];
type ScoresViewMode = "row" | "grid";
type ScoresSortMode = "score_desc" | "score_asc" | "attempts_desc" | "recent_login" | "name_asc";

const SCORES_VIEW_STORAGE_KEY = "ht-teacher-scores-view";

function readInitialViewMode(): ScoresViewMode {
  try {
    const v = window.localStorage.getItem(SCORES_VIEW_STORAGE_KEY);
    return v === "grid" ? "grid" : "row";
  } catch {
    return "row";
  }
}

function formatScore10(overallPercent: number | null): string {
  if (overallPercent === null || !Number.isFinite(overallPercent)) return "Chưa có dữ liệu";
  return `${(overallPercent / 10).toFixed(2).replace(".", ",")}/10`;
}

/**
 * W8-6 (R41-079): Học sinh có 0 bài kiểm tra và 0 lượt luyện đã nộp tuyệt đối không bị gán điểm khảo sát đầu vào làm Điểm TB.
 */
export function getSubmittedAveragePercentW8(s: {
  scores: readonly unknown[];
  attempts: readonly unknown[];
  overallPercent: number | null;
}): number | null {
  if (s.scores.length === 0 && s.attempts.length === 0) return null;
  return s.overallPercent;
}

function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return "Chưa ghi nhận";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  return new Date(ts).toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function TeacherScoresDashboard() {
  const insights = useQuery({
    queryKey: ["student-insights"],
    queryFn: () => api.listStudentInsights({}),
  });

  const [viewMode, setViewMode] = useState<ScoresViewMode>(() => readInitialViewMode());
  const [classFilter, setClassFilter] = useState<string>("");
  const [careFilter, setCareFilter] = useState<"all" | "care" | "good">("all");
  const [search, setSearch] = useState<string>("");
  const [sortBy, setSortBy] = useState<ScoresSortMode>("score_desc");
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);

  const changeView = (mode: ScoresViewMode) => {
    setViewMode(mode);
    try {
      window.localStorage.setItem(SCORES_VIEW_STORAGE_KEY, mode);
    } catch {}
  };

  const students = insights.data?.students ?? [];

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of students) set.add(s.className || "Chưa xếp lớp");
    return [...set].sort((a, b) => a.localeCompare(b, "vi", { numeric: true }));
  }, [students]);

  const kpis = useMemo(() => {
    const scored = students.filter((s) => getSubmittedAveragePercentW8(s) !== null);
    const avgPercent = scored.length
      ? scored.reduce((acc, s) => acc + (getSubmittedAveragePercentW8(s) ?? 0), 0) / scored.length
      : null;
    const totalAttempts = students.reduce((acc, s) => acc + s.attempts.length + s.scores.length, 0);
    const completedVideos = students.reduce(
      (acc, s) => acc + s.videoProgress.filter((v) => v.completed).length,
      0,
    );
    const careCount = students.filter((s) => s.careNeeded).length;
    return {
      totalStudents: students.length,
      avgScoreText: avgPercent !== null ? `${(avgPercent / 10).toFixed(2).replace(".", ",")}/10` : "—",
      totalAttempts,
      completedVideos,
      careCount,
    };
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("vi");
    const list = students.filter((s) => {
      const cls = s.className || "Chưa xếp lớp";
      if (classFilter && cls !== classFilter) return false;
      if (careFilter === "care" && !s.careNeeded) return false;
      if (careFilter === "good") {
        const subAvg = getSubmittedAveragePercentW8(s);
        if (subAvg === null || subAvg < 70) return false;
      }
      if (q) {
        const hay = `${s.name} ${s.email ?? ""} ${s.className} ${s.schoolName} ${s.province} ${s.grade}`.toLocaleLowerCase("vi");
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      const aPct = getSubmittedAveragePercentW8(a);
      const bPct = getSubmittedAveragePercentW8(b);
      switch (sortBy) {
        case "score_asc":
          return (aPct ?? 999) - (bPct ?? 999) || a.name.localeCompare(b.name, "vi");
        case "attempts_desc":
          return (
            b.attempts.length + b.scores.length - (a.attempts.length + a.scores.length) ||
            a.name.localeCompare(b.name, "vi")
          );
        case "recent_login":
          return (
            (b.lastLoginAt ? Date.parse(b.lastLoginAt) : 0) -
              (a.lastLoginAt ? Date.parse(a.lastLoginAt) : 0) ||
            a.name.localeCompare(b.name, "vi")
          );
        case "name_asc":
          return a.name.localeCompare(b.name, "vi");
        case "score_desc":
        default:
          return (bPct ?? -1) - (aPct ?? -1) || a.name.localeCompare(b.name, "vi");
      }
    });
    return list;
  }, [students, classFilter, careFilter, search, sortBy]);

  const selectedStudent: StudentInsight | null = useMemo(
    () => students.find((s) => s.id === selectedStudentId) ?? null,
    [students, selectedStudentId],
  );

  return (
    <section className="studio-home">
      <header className="studio-heading">
        <div>
          <span>Điểm kiểm tra · Lượt luyện đề · Tiến độ video &amp; nhiệm vụ</span>
          <h1>Điểm số &amp; Quá trình học tập</h1>
          <p>
            Đấu nối toàn diện điểm bài kiểm tra, lịch sử làm bài luyện, video đã xem, nhiệm vụ được giao và các chủ đề cần củng cố của từng học sinh.
          </p>
        </div>
      </header>

      {insights.isPending ? (
        <div className="loading">Đang tổng hợp điểm số và tiến trình học tập…</div>
      ) : insights.error ? (
        <p className="error">Không tải được điểm số: {String(insights.error)}</p>
      ) : !students.length ? (
        <div className="inline-empty">
          <b>Chưa có học sinh.</b>
          <span>
            Tạo lớp, mời học sinh vào bằng mã lớp, rồi ghi điểm hoặc giao đề luyện — toàn bộ quá trình học tập sẽ tự động đấu nối tại đây.
          </span>
        </div>
      ) : (
        <>
          {/* Dải chỉ số tổng quan */}
          <div className="scores-kpi-grid">
            <div className="scores-kpi-card">
              <span>Tổng số học sinh</span>
              <strong>{kpis.totalStudents}</strong>
            </div>
            <div className="scores-kpi-card">
              <span>Điểm trung bình chung</span>
              <strong>{kpis.avgScoreText}</strong>
            </div>
            <div className="scores-kpi-card">
              <span>Tổng điểm ghi &amp; lượt luyện</span>
              <strong>{kpis.totalAttempts}</strong>
            </div>
            <div className="scores-kpi-card">
              <span>Lượt hoàn thành video</span>
              <strong>{kpis.completedVideos}</strong>
            </div>
            <div className="scores-kpi-card">
              <span>Học sinh cần củng cố sát</span>
              <strong style={{ color: kpis.careCount > 0 ? "#d97706" : "inherit" }}>{kpis.careCount}</strong>
            </div>
          </div>

          {/* Thanh lọc, sắp xếp và chuyển đổi ☰ Hàng ngang | ⊞ Ô lưới */}
          <div className="scores-toolbar">
            <div className="scores-filters-left">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tên học sinh, trường, lớp, email…"
                aria-label="Tìm kiếm học sinh trong bảng điểm"
                style={{ flex: "1 1 210px" }}
              />
              <select
                aria-label="Lọc theo lớp"
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
              >
                <option value="">Tất cả lớp ({students.length})</option>
                {classOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                aria-label="Lọc theo nhóm tiến độ"
                value={careFilter}
                onChange={(e) => setCareFilter(e.target.value as "all" | "care" | "good")}
              >
                <option value="all">Tất cả mức độ</option>
                <option value="care">Cần củng cố sát ({kpis.careCount})</option>
                <option value="good">Đạt khá giỏi (&ge; 7,0/10)</option>
              </select>
              <select
                aria-label="Sắp xếp học sinh"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as ScoresSortMode)}
              >
                <option value="score_desc">Sắp xếp: Điểm TB Cao → Thấp</option>
                <option value="score_asc">Sắp xếp: Điểm TB Thấp → Cao</option>
                <option value="attempts_desc">Sắp xếp: Chăm luyện nhiều → ít</option>
                <option value="recent_login">Sắp xếp: Vào học gần nhất</option>
                <option value="name_asc">Sắp xếp: Tên học sinh A → Z</option>
              </select>
            </div>

            <div className="exams-view-toggle" role="group" aria-label="Chế độ hiển thị Điểm số">
              <button
                type="button"
                className={viewMode === "row" ? "active" : ""}
                aria-pressed={viewMode === "row"}
                onClick={() => changeView("row")}
              >
                ☰ Hàng ngang
              </button>
              <button
                type="button"
                className={viewMode === "grid" ? "active" : ""}
                aria-pressed={viewMode === "grid"}
                onClick={() => changeView("grid")}
              >
                ⊞ Ô lưới
              </button>
            </div>
          </div>

          {/* Hồ sơ chi tiết khi nhấp vào 1 học sinh */}
          {selectedStudent ? (
            <section
              className="data-panel"
              style={{
                marginBottom: 16,
                border: "2px solid #2563eb",
                borderRadius: 16,
                padding: 16,
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                <div>
                  <h2 style={{ margin: 0 }}>{selectedStudent.name}</h2>
                  <p className="form-note" style={{ margin: "3px 0 0" }}>
                    {[
                      selectedStudent.className || "Chưa xếp lớp",
                      selectedStudent.grade ? `Khối ${selectedStudent.grade}` : "",
                      selectedStudent.schoolName,
                      selectedStudent.province,
                      selectedStudent.email ?? "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  {(() => {
                    const selAvg = getSubmittedAveragePercentW8(selectedStudent);
                    return (
                      <strong style={{ fontSize: "1.3rem", color: selAvg === null ? "var(--dim)" : "#059669" }}>
                        {formatScore10(selAvg)}
                      </strong>
                    );
                  })()}
                  <button type="button" className="secondary" onClick={() => setSelectedStudentId(null)}>
                    Đóng chi tiết ×
                  </button>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 12 }}>
                <div style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 12 }}>
                  <b>📝 Điểm kiểm tra đã ghi ({selectedStudent.scores.length})</b>
                  {selectedStudent.scores.length === 0 ? (
                    <p className="form-note">Chưa có bài kiểm tra ghi điểm.</p>
                  ) : (
                    <ul style={{ margin: "8px 0 0", paddingLeft: 18, fontSize: "0.86rem", display: "grid", gap: 4 }}>
                      {selectedStudent.scores.slice(-6).reverse().map((sc) => (
                        <li key={sc.id}>
                          <b>{sc.testName}</b>: {sc.score}/{sc.maxScore} ({sc.takenOn})
                          {sc.weakTopic ? ` · Cần ôn: ${sc.weakTopic}` : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 12 }}>
                  <b>🎯 Lượt luyện bài &amp; khóa học ({selectedStudent.attempts.length})</b>
                  {selectedStudent.attempts.length === 0 ? (
                    <p className="form-note">Chưa nộp lượt bài luyện nào.</p>
                  ) : (
                    <ul style={{ margin: "8px 0 0", paddingLeft: 18, fontSize: "0.86rem", display: "grid", gap: 4 }}>
                      {selectedStudent.attempts.slice(-6).reverse().map((at) => (
                        <li key={at.id}>
                          <b>{typeof at.lessonTitle === "string" && (at.lessonTitle.includes("$") || at.lessonTitle.includes("\\")) ? <MathText>{at.lessonTitle}</MathText> : at.lessonTitle}</b> ({at.courseTitle}): đúng {at.score}/{at.total} ·{" "}
                          {formatDateShort(at.createdAt)}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 12 }}>
                  <b>🎬 Tiến độ Video &amp; Nhiệm vụ</b>
                  <p style={{ margin: "8px 0 4px", fontSize: "0.86rem" }}>
                    Đã xem: <b>{selectedStudent.videoProgress.length}</b> video (hoàn thành{" "}
                    <b>{selectedStudent.videoProgress.filter((v) => v.completed).length}</b>)
                  </p>
                  <p style={{ margin: "0 0 4px", fontSize: "0.86rem" }}>
                    Nhiệm vụ giao:{" "}
                    <b>{selectedStudent.tasks.filter((t) => t.completedAt !== null).length}</b>/
                    {selectedStudent.tasks.length} hoàn thành
                  </p>
                  <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--dim)" }}>
                    Đăng nhập {selectedStudent.loginCount} lần · Gần nhất:{" "}
                    {formatDateShort(selectedStudent.lastLoginAt)}
                  </p>
                </div>

                <div style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 12 }}>
                  <b>📌 Chủ đề cần củng cố ({selectedStudent.weakTopics.length})</b>
                  {selectedStudent.weakTopics.length === 0 ? (
                    <p className="form-note">Chưa phát hiện chủ đề sai lặp lại.</p>
                  ) : (
                    <div className="scores-metric-pills" style={{ marginTop: 8 }}>
                      {selectedStudent.weakTopics.slice(0, 8).map((w) => (
                        <span key={w.topic} className="scores-metric-pill">
                          {typeof w.topic === "string" && (w.topic.includes("$") || w.topic.includes("\\")) ? <MathText>{w.topic}</MathText> : w.topic} (sai {w.wrong}/{w.total})
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>
          ) : null}

          {filteredStudents.length === 0 ? (
            <div className="inline-empty">
              <b>Không có học sinh khớp bộ lọc.</b>
              <span>Hãy thử đổi lớp hoặc xóa từ khóa tìm kiếm phía trên.</span>
            </div>
          ) : viewMode === "row" ? (
            <div className="scores-flat-table-wrap">
              <table className="scores-flat-table">
                <thead>
                  <tr>
                    <th className="scores-col-student">Học sinh · Trường &amp; Khối</th>
                    <th className="scores-col-email">Email</th>
                    <th className="scores-col-class">Lớp</th>
                    <th className="scores-col-avg">Điểm TB tổng hợp</th>
                    <th className="scores-col-attempts">Điểm KT · Lượt luyện</th>
                    <th className="scores-col-progress">Video · Nhiệm vụ</th>
                    <th className="scores-col-weak">Chủ đề cần củng cố</th>
                    <th className="scores-col-activity">Hoạt động gần nhất</th>
                    <th className="scores-col-action">Hồ sơ</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStudents.map((s) => {
                    const completedVids = s.videoProgress.filter((v) => v.completed).length;
                    const doneTasks = s.tasks.filter((t) => t.completedAt !== null).length;
                    return (
                      <tr
                        key={s.id}
                        className="scores-flat-row"
                        onClick={() => setSelectedStudentId(selectedStudentId === s.id ? null : s.id)}
                        style={{ cursor: "pointer" }}
                      >
                        <td className="scores-col-student">
                          <div style={{ display: "grid", gap: 2 }}>
                            <strong>{s.name}</strong>
                            <small className="scores-student-sub" style={{ color: "var(--dim)" }}>
                              {[s.grade ? `Khối ${s.grade}` : "", s.schoolName, s.province]
                                .filter(Boolean)
                                .join(" · ") || "Chưa cập nhật trường"}
                            </small>
                          </div>
                        </td>
                        <td className="scores-col-email scores-email-cell">
                          {s.email ? (
                            <span>{s.email}</span>
                          ) : (
                            <small style={{ color: "var(--dim)" }}>Chưa có email</small>
                          )}
                        </td>
                        <td className="scores-col-class">
                          <span className="bank-lesson-chip">{s.className || "Chưa xếp lớp"}</span>
                        </td>
                        <td className="scores-col-avg">
                          {(() => {
                            const submittedAvg = getSubmittedAveragePercentW8(s);
                            return (
                              <>
                                <strong style={{ color: submittedAvg === null ? "var(--dim)" : s.careNeeded ? "#d97706" : "#059669" }}>
                                  {formatScore10(submittedAvg)}
                                </strong>
                                {s.latestMathScore !== null ? (
                                  <small style={{ display: "block", color: "var(--dim)" }}>
                                    Tự khai đầu vào: {s.latestMathScore}
                                  </small>
                                ) : null}
                              </>
                            );
                          })()}
                        </td>
                        <td className="scores-col-attempts">
                          <span>
                            <b>{s.scores.length}</b> bài KT · <b>{s.attempts.length}</b> lượt luyện
                          </span>
                        </td>
                        <td className="scores-col-progress">
                          <span>
                            🎬 {completedVids}/{s.videoProgress.length} · ✅ {doneTasks}/{s.tasks.length}
                          </span>
                        </td>
                        <td className="scores-col-weak">
                          {s.weakTopics.length > 0 ? (
                            <span title={s.weakTopics.map((w) => w.topic).join(", ")}>
                              {s.weakTopics[0]?.topic}
                              {s.weakTopics.length > 1 ? ` +${s.weakTopics.length - 1}` : ""}
                            </span>
                          ) : (
                            <small style={{ color: "var(--dim)" }}>Ổn định</small>
                          )}
                        </td>
                        <td className="scores-col-activity">
                          <small>{formatDateShort(s.lastLoginAt)}</small>
                        </td>
                        <td className="scores-col-action">
                          <button
                            type="button"
                            className="secondary bank-row-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedStudentId(selectedStudentId === s.id ? null : s.id);
                            }}
                          >
                            {selectedStudentId === s.id ? "Đóng" : "Chi tiết"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="scores-grid-cards">
              {filteredStudents.map((s) => {
                const completedVids = s.videoProgress.filter((v) => v.completed).length;
                const doneTasks = s.tasks.filter((t) => t.completedAt !== null).length;
                return (
                  <article
                    key={s.id}
                    className={`scores-student-card${s.careNeeded ? " is-care" : ""}`}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                      <div>
                        <strong style={{ fontSize: "1rem" }}>{s.name}</strong>
                        <small style={{ display: "block", color: "var(--dim)", marginTop: 2 }}>
                          {[s.className || "Chưa xếp lớp", s.grade ? `Khối ${s.grade}` : "", s.schoolName]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      </div>
                      {(() => {
                        const submittedAvg = getSubmittedAveragePercentW8(s);
                        return (
                          <strong
                            style={{
                              fontSize: "1.05rem",
                              color: submittedAvg === null ? "var(--dim)" : s.careNeeded ? "#d97706" : "#059669",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {formatScore10(submittedAvg)}
                          </strong>
                        );
                      })()}
                    </div>

                    <div className="scores-metric-pills">
                      <span className="scores-metric-pill">📝 {s.scores.length} điểm KT</span>
                      <span className="scores-metric-pill">🎯 {s.attempts.length} lượt luyện</span>
                      <span className="scores-metric-pill">
                        🎬 {completedVids}/{s.videoProgress.length} video
                      </span>
                      <span className="scores-metric-pill">
                        ✅ {doneTasks}/{s.tasks.length} nhiệm vụ
                      </span>
                    </div>

                    {s.weakTopics.length > 0 ? (
                      <div style={{ fontSize: "0.81rem", color: "#b45309" }}>
                        Cần củng cố: <b>{s.weakTopics.slice(0, 2).map((w) => w.topic).join(", ")}</b>
                        {s.weakTopics.length > 2 ? ` (+${s.weakTopics.length - 2})` : ""}
                      </div>
                    ) : (
                      <div style={{ fontSize: "0.81rem", color: "var(--dim)" }}>
                        Hoạt động gần nhất: {formatDateShort(s.lastLoginAt)} ({s.loginCount} lần vào học)
                      </div>
                    )}

                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "auto", paddingTop: 4 }}>
                      <small style={{ color: "var(--dim)" }}>Vào học: {formatDateShort(s.lastLoginAt)}</small>
                      <button
                        type="button"
                        className="secondary bank-row-btn"
                        onClick={() => setSelectedStudentId(selectedStudentId === s.id ? null : s.id)}
                      >
                        {selectedStudentId === s.id ? "Ẩn hồ sơ" : "Xem quá trình →"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}
