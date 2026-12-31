import { useEffect, useMemo, useRef, useState } from "react";
import { MathText } from "./MathText";
import { toast } from "./Toast";

function getOrCreateV5GuestKey(): string {
  try {
    const existing = window.localStorage.getItem("ht-v5-guest-key");
    if (existing && existing.trim().length >= 8) return existing.trim();
    const created = `g_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem("ht-v5-guest-key", created);
    return created;
  } catch {
    return "g_browser_session";
  }
}

export async function callClassroomV5Api(
  subPath: string,
  opts?: {
    method?: "GET" | "POST";
    query?: Record<string, string | number | boolean | null | undefined>;
    body?: Record<string, any>;
    accessCode?: string;
    sessionToken?: string;
  },
): Promise<any> {
  const method = opts?.method ?? (opts?.body ? "POST" : "GET");
  const guestKey = getOrCreateV5GuestKey();
  const url = new URL(`/api/classroom-v5/${subPath.replace(/^\/+/, "")}`, window.location.origin);

  if (method === "GET") {
    const q: Record<string, any> = {
      guestKey,
      ...(opts?.accessCode ? { accessCode: opts.accessCode } : {}),
      ...(opts?.query ?? {}),
    };
    for (const [k, v] of Object.entries(q)) {
      if (v !== undefined && v !== null && String(v) !== "") {
        url.searchParams.set(k, String(v));
      }
    }
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "x-requested-with": "XMLHttpRequest",
    "x-hghd-client": "web-v5",
  };
  if (opts?.sessionToken) {
    headers["x-student-session"] = opts.sessionToken;
  }

  const res = await fetch(url.pathname + url.search, {
    method,
    credentials: "include",
    headers,
    ...(method === "POST"
      ? {
          body: JSON.stringify({
            guestKey,
            ...(opts?.accessCode ? { accessCode: opts.accessCode } : {}),
            ...(opts?.sessionToken ? { sessionToken: opts.sessionToken } : {}),
            ...(opts?.body ?? {}),
          }),
        }
      : {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.error) {
    throw new Error(data?.error || `Lỗi kết nối Động cơ Thích ứng V5 (${res.status})`);
  }
  return data;
}

function fmtClockSec(sec: number): string {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function bandColors(band: string): { bg: string; border: string; text: string; badgeBg: string; dot: string } {
  if (band === "red") {
    return { bg: "#fef2f2", border: "#fca5a5", text: "#991b1b", badgeBg: "#fee2e2", dot: "#dc2626" };
  }
  if (band === "green") {
    return { bg: "#f0fdf4", border: "#86efac", text: "#065f46", badgeBg: "#dcfce7", dot: "#16a34a" };
  }
  return { bg: "#fffbeb", border: "#fcd34d", text: "#92400e", badgeBg: "#fef3c7", dot: "#d97706" };
}

// ============================================================================
// 1. MODAL BÀI TEST CHẨN ĐOÁN ĐẦU KHÓA (15–18 CÂU ĐẦY ĐỦ & 6 CÂU MINI MIỄN PHÍ)
// ============================================================================
export function CourseDiagnosticModalV5({
  open,
  courseId,
  courseTitle,
  mode = "full",
  accessCode,
  sessionToken,
  defaultEmail = "",
  onClose,
  onCompletedAndSelectTopic,
}: {
  open: boolean;
  courseId: number;
  courseTitle?: string;
  mode?: "full" | "mini6";
  accessCode?: string;
  sessionToken?: string;
  defaultEmail?: string;
  onClose: () => void;
  onCompletedAndSelectTopic?: (result: { lessonId?: number; lessonCode?: string; summary?: any }) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [attempt, setAttempt] = useState<any | null>(null);
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [syncEmail, setSyncEmail] = useState(defaultEmail);
  const [resultData, setResultData] = useState<any | null>(null);
  const [showDetailedReview, setShowDetailedReview] = useState(false);
  const [remainingSec, setRemainingSec] = useState<number>(22 * 60);
  const draftTimerRef = useRef<number | null>(null);

  const loadDiagnostic = async (forceNew = false) => {
    if (!courseId) return;
    setLoading(true);
    setResultData(null);
    try {
      const res = await callClassroomV5Api("diagnostic/start", {
        method: "POST",
        accessCode,
        sessionToken,
        body: {
          courseId,
          mode,
          forceNew,
          email: syncEmail.trim() || undefined,
        },
      });
      setAttempt(res);
      setAnswers(res?.draftAnswers && typeof res.draftAnswers === "object" ? res.draftAnswers : {});
      setRemainingSec(Number(res?.durationMinutes ?? (mode === "mini6" ? 9 : 22)) * 60);
    } catch (err: any) {
      toast.fromError(err, "Không khởi tạo được Bài Test Chẩn Đoán Đầu Khóa");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && courseId > 0) {
      void loadDiagnostic(false);
    }
    return () => {
      if (draftTimerRef.current) window.clearTimeout(draftTimerRef.current);
    };
  }, [open, courseId, mode]);

  useEffect(() => {
    if (!open || !attempt || resultData) return;
    const iv = window.setInterval(() => {
      setRemainingSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(iv);
  }, [open, attempt?.attemptId, Boolean(resultData)]);

  const scheduleDraftSave = (nextAnswers: Record<string, any>, nextEmail?: string) => {
    if (!attempt?.attemptId || resultData) return;
    if (draftTimerRef.current) window.clearTimeout(draftTimerRef.current);
    draftTimerRef.current = window.setTimeout(() => {
      void callClassroomV5Api("diagnostic/draft", {
        method: "POST",
        accessCode,
        sessionToken,
        body: {
          attemptId: attempt.attemptId,
          draftAnswers: nextAnswers,
          email: (nextEmail ?? syncEmail).trim() || undefined,
        },
      }).catch(() => {});
    }, 750);
  };

  const updateAnswer = (uid: string, val: any) => {
    setAnswers((prev) => {
      const next = { ...prev, [uid]: val };
      scheduleDraftSave(next);
      return next;
    });
  };

  const questions: any[] = Array.isArray(attempt?.questions) ? attempt.questions : [];
  const answeredCount = useMemo(() => {
    return questions.filter((q) => {
      const a = answers[q.uid];
      if (a === undefined || a === null || a === "") return false;
      if (Array.isArray(a)) return a.some((v) => v !== null && v !== undefined && v !== "");
      return true;
    }).length;
  }, [questions, answers]);

  const handleSubmit = async () => {
    if (!attempt?.attemptId || submitting) return;
    setSubmitting(true);
    try {
      const res = await callClassroomV5Api("diagnostic/submit", {
        method: "POST",
        accessCode,
        sessionToken,
        body: {
          attemptId: attempt.attemptId,
          answers,
          email: syncEmail.trim() || undefined,
        },
      });
      setResultData(res);
      window.dispatchEvent(new CustomEvent("ht-v4-lobby-refresh"));
      toast.success(
        `Đã chấm xong Chẩn đoán Đầu khóa: ${res.baselineScore10}/10đ`,
        "Hệ thống đã phân loại Đỏ / Vàng / Xanh từng chủ đề và xếp lộ trình riêng cho em!",
      );
    } catch (err: any) {
      toast.fromError(err, "Chưa nộp được Bài Test Chẩn Đoán");
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Bài Test Chẩn Đoán Đầu Khóa V5.0"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9600,
        background: "rgba(15, 23, 42, 0.72)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "12px",
        overflowY: "auto",
      }}
    >
      <div
        style={{
          width: "min(900px, 100%)",
          maxHeight: "92dvh",
          background: "#ffffff",
          borderRadius: 18,
          border: "1.5px solid #cbd5e1",
          boxShadow: "0 24px 60px rgba(15, 23, 42, 0.28)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        {/* Header cố định */}
        <div
          style={{
            padding: "14px 18px",
            background: "linear-gradient(135deg, #064e3b 0%, #0f766e 100%)",
            color: "#ffffff",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 800, opacity: 0.9, letterSpacing: 0.4 }}>
              {mode === "mini6"
                ? "🎯 MINI-TEST CHẨN ĐOÁN MIỄN PHÍ (6 CÂU CỐT LÕI)"
                : "🎯 BÀI TEST CHẨN ĐOÁN NĂNG LỰC ĐẦU KHÓA (BAO PHỦ 100% CHỦ ĐỀ)"}
            </div>
            <strong style={{ fontSize: 16, display: "block", marginTop: 2 }}>
              {attempt?.courseTitle || courseTitle || `Khóa luyện #${courseId}`}
            </strong>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {!resultData && questions.length > 0 ? (
              <span
                style={{
                  padding: "5px 11px",
                  borderRadius: 999,
                  background: remainingSec <= 120 ? "#fee2e2" : "rgba(255,255,255,0.18)",
                  color: remainingSec <= 120 ? "#991b1b" : "#ffffff",
                  fontWeight: 800,
                  fontSize: 13,
                }}
              >
                ⏱ {fmtClockSec(remainingSec)} · Đã làm {answeredCount}/{questions.length}
              </span>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              style={{
                background: "rgba(255,255,255,0.16)",
                color: "#ffffff",
                border: "1px solid rgba(255,255,255,0.35)",
                borderRadius: 10,
                padding: "6px 12px",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Đóng ✕
            </button>
          </div>
        </div>

        {/* Thân cuộn mượt */}
        <div style={{ padding: "16px 18px", overflowY: "auto", flex: 1, display: "grid", gap: 14 }}>
          {loading ? (
            <div style={{ padding: 28, textAlign: "center", color: "#334155", fontWeight: 700 }}>
              Đang rút đề chẩn đoán bao phủ đều tất cả chủ đề của khóa học…
            </div>
          ) : resultData ? (
            <div style={{ display: "grid", gap: 16 }}>
              {/* Thẻ tổng kết điểm gốc S0 */}
              <div
                style={{
                  padding: 16,
                  borderRadius: 14,
                  background: "linear-gradient(135deg, #ecfdf5 0%, #f0f9ff 100%)",
                  border: "1.5px solid #6ee7b7",
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ fontSize: 12, fontWeight: 800, color: "#047857" }}>
                    MỐC NĂNG LỰC BAN ĐẦU (S₀) ĐÃ LƯU VÀO HỒ SƠ KHÓA HỌC
                  </div>
                  <div style={{ fontSize: 28, fontWeight: 900, color: "#064e3b", marginTop: 2 }}>
                    {resultData.baselineScore10} / 10 điểm
                  </div>
                  <div style={{ fontSize: 13, color: "#334155", marginTop: 4 }}>
                    Mục tiêu chặng kế tiếp:{" "}
                    <b style={{ color: "#0f766e" }}>
                      {Math.min(10, Number((Number(resultData.baselineScore10 || 4.5) + 1.5).toFixed(1)))}đ (+1,5đ)
                    </b>{" "}
                    ·{" "}
                    <span style={{ color: "#dc2626", fontWeight: 700 }}>
                      {resultData.redCount ?? 0} Chủ đề Đỏ cần lấp ngay
                    </span>{" "}
                    ·{" "}
                    <span style={{ color: "#d97706", fontWeight: 700 }}>
                      {resultData.amberCount ?? 0} Chủ đề Vàng luyện bẫy
                    </span>{" "}
                    ·{" "}
                    <span style={{ color: "#16a34a", fontWeight: 700 }}>
                      {resultData.greenCount ?? 0} Chủ đề Xanh đã vững
                    </span>
                  </div>
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {resultData.recommendedNextTopic ? (
                    <button
                      type="button"
                      className="primary"
                      onClick={() => {
                        onCompletedAndSelectTopic?.({
                          lessonId: resultData.recommendedNextTopic.lessonId,
                          lessonCode: resultData.recommendedNextTopic.lessonCode,
                          summary: resultData,
                        });
                        onClose();
                      }}
                      style={{ fontWeight: 800, padding: "10px 16px" }}
                    >
                      🚀 Vào học ngay Chủ đề Ưu tiên #1 →
                    </button>
                  ) : (
                    <button type="button" className="primary" onClick={onClose}>
                      Vào Phòng học Thích ứng →
                    </button>
                  )}
                </div>
              </div>

              {/* Bản đồ nhiệt Đỏ / Vàng / Xanh toàn khóa */}
              <div style={{ display: "grid", gap: 8 }}>
                <strong style={{ fontSize: 14, color: "#0f172a" }}>
                  🗺️ Phác Đồ Củng Cố Kiến Thức &amp; Chỉ Định Video · Bài Tập · Đề Cho Từng Chủ Đề
                </strong>
                <div style={{ display: "grid", gap: 8 }}>
                  {(resultData.topicBreakdown ?? []).map((tp: any) => {
                    const c = bandColors(tp.band);
                    return (
                      <div
                        key={tp.lessonCode}
                        style={{
                          padding: "11px 13px",
                          borderRadius: 12,
                          background: c.bg,
                          border: `1.5px solid ${c.border}`,
                          display: "flex",
                          flexWrap: "wrap",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 10,
                        }}
                      >
                        <div style={{ flex: "1 1 260px", display: "grid", gap: 3 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                            <span
                              style={{
                                fontSize: 11.5,
                                fontWeight: 800,
                                padding: "2px 8px",
                                borderRadius: 999,
                                background: c.badgeBg,
                                color: c.text,
                              }}
                            >
                              {tp.band === "red"
                                ? `🔴 Cần lấp gốc (${tp.baselinePct}%)`
                                : tp.band === "green"
                                  ? `🟢 Đã vững (${tp.baselinePct}%)`
                                  : `🟡 Cần rèn bẫy (${tp.baselinePct}%)`}
                            </span>
                            <b style={{ fontSize: 13.5, color: "#0f172a" }}>{tp.topicTitle}</b>
                          </div>
                          <div style={{ fontSize: 12.5, color: "#334155" }}>
                            🎬 <b>Chỉ định Video:</b> {tp.videoActionLabel || "Xem phân cảnh trọng tâm"} · ✍️{" "}
                            <b>Bài tập:</b> Mức {tp.recommendedLevel ?? 2} + Đổi số 1–1
                          </div>
                        </div>
                        {onCompletedAndSelectTopic ? (
                          <button
                            type="button"
                            className="secondary"
                            style={{ fontSize: 12, fontWeight: 800 }}
                            onClick={() => {
                              onCompletedAndSelectTopic({
                                lessonId: tp.lessonId,
                                lessonCode: tp.lessonCode,
                                summary: resultData,
                              });
                              onClose();
                            }}
                          >
                            Mở chủ đề này →
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Xem lại đáp án & lời giải từng câu */}
              <div>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setShowDetailedReview((v) => !v)}
                  style={{ fontSize: 12.5, fontWeight: 700 }}
                >
                  {showDetailedReview
                    ? "Ẩn chi tiết đáp án từng câu ▴"
                    : `📖 Xem đáp án & lời giải chi tiết (${(resultData.questionReviews ?? []).length} câu) ▾`}
                </button>
                {showDetailedReview ? (
                  <div style={{ display: "grid", gap: 10, marginTop: 10 }}>
                    {(resultData.questionReviews ?? []).map((qr: any, idx: number) => (
                      <div
                        key={qr.uid ?? idx}
                        style={{
                          padding: 12,
                          borderRadius: 12,
                          border: `1px solid ${qr.isCorrect ? "#86efac" : "#fca5a5"}`,
                          background: qr.isCorrect ? "#f0fdf4" : "#fef2f2",
                          fontSize: 13,
                          display: "grid",
                          gap: 6,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                          <b>
                            Câu {idx + 1} · {qr.topicTitle}
                          </b>
                          <span style={{ fontWeight: 800, color: qr.isCorrect ? "#15803d" : "#b91c1c" }}>
                            {qr.isCorrect ? "✓ Chính xác" : `✕ Đáp án chuẩn: ${qr.correctAnswerDisplay}`}
                          </span>
                        </div>
                        <MathText>{qr.promptTex}</MathText>
                        {qr.explanationTex ? (
                          <div style={{ padding: 8, borderRadius: 8, background: "#ffffff", fontSize: 12.5 }}>
                            <b>Lời giải: </b>
                            <MathText>{qr.explanationTex}</MathText>
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          ) : (
            <>
              {/* Thanh giải thích ngắn + lưu nháp tự động + đồng bộ Email */}
              <div
                style={{
                  padding: "10px 13px",
                  borderRadius: 12,
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  fontSize: 12.5,
                }}
              >
                <span style={{ color: "#334155" }}>
                  💡 Hệ thống <b>tự lưu nháp từng câu</b>. Kết quả sẽ dùng để mở đúng phân cảnh Video, mức Bài tập &amp; Đề vừa sức nhất với em.
                </span>
                {(!sessionToken && !accessCode) || mode === "mini6" ? (
                  <input
                    type="email"
                    value={syncEmail}
                    onChange={(e) => {
                      setSyncEmail(e.target.value);
                      scheduleDraftSave(answers, e.target.value);
                    }}
                    placeholder="Nhập Email để lưu đồng bộ kết quả App ↔ Web"
                    style={{ minWidth: 250, padding: "6px 10px", borderRadius: 8, fontSize: 12.5 }}
                  />
                ) : null}
              </div>

              {/* Danh sách câu hỏi chẩn đoán */}
              <div style={{ display: "grid", gap: 12 }}>
                {questions.map((q: any, idx: number) => {
                  const curAns = answers[q.uid];
                  return (
                    <article
                      key={q.uid}
                      style={{
                        padding: 14,
                        borderRadius: 14,
                        border: "1px solid #cbd5e1",
                        background: "#ffffff",
                        display: "grid",
                        gap: 10,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                        <span
                          style={{
                            fontSize: 11.5,
                            fontWeight: 800,
                            padding: "2px 9px",
                            borderRadius: 999,
                            background: "#ecfdf5",
                            color: "#065f46",
                          }}
                        >
                          Câu {idx + 1}/{questions.length} · {q.topicTitle}
                        </span>
                        <small style={{ color: "#64748b", fontWeight: 700 }}>
                          {q.questionType === "true_false"
                            ? "Đúng/Sai 4 mệnh đề (chấm bậc thang Bộ GD)"
                            : q.questionType === "short_answer"
                              ? "Trả lời ngắn"
                              : "Trắc nghiệm 4 phương án"}
                        </small>
                      </div>

                      <div style={{ fontSize: 14, lineHeight: 1.55, color: "#0f172a" }}>
                        <MathText>{q.promptTex}</MathText>
                      </div>

                      {q.questionType === "multiple_choice" ? (
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>
                          {(q.options ?? []).map((opt: string, oIdx: number) => {
                            const letter = String.fromCharCode(65 + oIdx);
                            const picked = curAns === letter || curAns === oIdx || String(curAns) === String(oIdx);
                            return (
                              <button
                                key={oIdx}
                                type="button"
                                onClick={() => updateAnswer(q.uid, letter)}
                                style={{
                                  textAlign: "left",
                                  padding: "9px 12px",
                                  borderRadius: 10,
                                  border: picked ? "2px solid #0b6b4f" : "1px solid #cbd5e1",
                                  background: picked ? "#ecfdf5" : "#f8fafc",
                                  color: "#0f172a",
                                  cursor: "pointer",
                                  fontSize: 13.5,
                                }}
                              >
                                <b style={{ color: "#0b6b4f", marginRight: 6 }}>{letter}.</b>
                                <MathText>{opt}</MathText>
                              </button>
                            );
                          })}
                        </div>
                      ) : q.questionType === "true_false" ? (
                        <div style={{ display: "grid", gap: 8 }}>
                          {(q.options ?? []).slice(0, 4).map((stmt: string, sIdx: number) => {
                            const arr: Array<boolean | null> = Array.isArray(curAns)
                              ? curAns
                              : [null, null, null, null];
                            const val = arr[sIdx];
                            const letter = String.fromCharCode(97 + sIdx);
                            return (
                              <div
                                key={sIdx}
                                style={{
                                  padding: "8px 10px",
                                  borderRadius: 10,
                                  background: "#f8fafc",
                                  border: "1px solid #e2e8f0",
                                  display: "flex",
                                  flexWrap: "wrap",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: 8,
                                }}
                              >
                                <div style={{ flex: "1 1 240px", fontSize: 13.5 }}>
                                  <b>{letter}) </b>
                                  <MathText>{stmt}</MathText>
                                </div>
                                <div style={{ display: "flex", gap: 6 }}>
                                  {[
                                    { label: "Đúng", boolVal: true },
                                    { label: "Sai", boolVal: false },
                                  ].map((choice) => {
                                    const active = val === choice.boolVal;
                                    return (
                                      <button
                                        key={choice.label}
                                        type="button"
                                        onClick={() => {
                                          const nextArr = [...arr];
                                          while (nextArr.length < 4) nextArr.push(null);
                                          nextArr[sIdx] = choice.boolVal;
                                          updateAnswer(q.uid, nextArr);
                                        }}
                                        style={{
                                          padding: "5px 12px",
                                          borderRadius: 8,
                                          fontWeight: 800,
                                          fontSize: 12.5,
                                          border: active ? "1.5px solid #0b6b4f" : "1px solid #cbd5e1",
                                          background: active ? "#0b6b4f" : "#ffffff",
                                          color: active ? "#ffffff" : "#334155",
                                          cursor: "pointer",
                                        }}
                                      >
                                        {choice.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div>
                          <input
                            type="text"
                            inputMode="decimal"
                            autoComplete="off"
                            value={typeof curAns === "string" ? curAns : ""}
                            onChange={(e) => updateAnswer(q.uid, e.target.value)}
                            placeholder="Nhập đáp số (VD: 12,5 hoặc -0,375)"
                            style={{
                              maxWidth: 280,
                              padding: "9px 12px",
                              borderRadius: 10,
                              border: "1.5px solid #94a3b8",
                              fontSize: 14,
                              fontWeight: 700,
                            }}
                          />
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Footer nộp bài */}
        {!loading && !resultData && questions.length > 0 ? (
          <div
            style={{
              padding: "12px 18px",
              borderTop: "1px solid #e2e8f0",
              background: "#f8fafc",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <span style={{ fontSize: 12.5, color: "#475569", fontWeight: 700 }}>
              Đã hoàn thành {answeredCount}/{questions.length} câu · Tự động lưu nháp an toàn
            </span>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="secondary" onClick={onClose}>
                Tạm đóng (làm tiếp sau)
              </button>
              <button
                type="button"
                className="primary"
                disabled={submitting}
                onClick={() => void handleSubmit()}
                style={{ fontWeight: 800, padding: "9px 18px" }}
              >
                {submitting ? "Đang chấm & dựng lộ trình…" : "✓ Nộp bài & Nhận Phác Đồ Cá Nhân Hóa"}
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

// ============================================================================
// 2. THANH THƯỚC ĐO TĂNG TRƯỞNG (S0 -> S_HIỆN_TẠI) + CHỈ ĐỊNH VIDEO + BẢO LƯU 15-30 NGÀY
// ============================================================================
export function AdaptiveCourseGrowthBannerV5({
  courseId,
  courseTitle: _courseTitle,
  v5Data,
  accessCode,
  sessionToken,
  isFreeTrial = false,
  completedLessonsCount = 0,
  totalLessonsCount = 0,
  onOpenDiagnostic,
  onOpenExamSlotsView,
  onSelectLessonId,
  onSeekVideoSec,
  onSetVideoSpeed,
  onRefreshRoom,
}: {
  courseId: number;
  courseTitle?: string;
  v5Data: any;
  accessCode?: string;
  sessionToken?: string;
  isFreeTrial?: boolean;
  completedLessonsCount?: number;
  totalLessonsCount?: number;
  onOpenDiagnostic: (mode: "full" | "mini6") => void;
  onOpenExamSlotsView?: () => void;
  onSelectLessonId?: (lessonId: number) => void;
  onSeekVideoSec?: (sec: number) => void;
  onSetVideoSpeed?: (rate: number) => void;
  onRefreshRoom?: () => void;
}) {
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [leaveDays, setLeaveDays] = useState(15);
  const [leaveReason, setLeaveReason] = useState("Tạm bảo lưu ôn thi định kỳ trên trường");
  const [busyLeave, setBusyLeave] = useState(false);
  const [showTopicMap, setShowTopicMap] = useState(true);

  if (!courseId) return null;

  const hasDiag = Boolean(v5Data?.hasAnyDiagnostic);
  const activeTp = v5Data?.activeTopicAdaptive;
  const leave = v5Data?.leaveStatus;

  const handlePauseCourse = async () => {
    if (busyLeave) return;
    setBusyLeave(true);
    try {
      await callClassroomV5Api("leave/pause", {
        method: "POST",
        accessCode,
        sessionToken,
        body: { courseId, days: leaveDays, reason: leaveReason },
      });
      toast.success(
        `Đã bảo lưu khóa học ${leaveDays} ngày`,
        "Hạn sử dụng gói học sẽ tự động được cộng bù tương ứng khi em quay lại học!",
      );
      setLeaveModalOpen(false);
      onRefreshRoom?.();
    } catch (err: any) {
      toast.fromError(err, "Chưa thực hiện được bảo lưu");
    } finally {
      setBusyLeave(false);
    }
  };

  const handleResumeCourse = async () => {
    if (busyLeave) return;
    setBusyLeave(true);
    try {
      await callClassroomV5Api("leave/resume", {
        method: "POST",
        accessCode,
        sessionToken,
        body: { courseId },
      });
      toast.success("Chào mừng em quay lại!", "Đã kích hoạt lại lộ trình và cộng bù ngày bảo lưu vào hạn gói học.");
      onRefreshRoom?.();
    } catch (err: any) {
      toast.fromError(err, "Chưa mở lại được khóa học");
    } finally {
      setBusyLeave(false);
    }
  };

  const topicsArr: any[] = Array.isArray(v5Data?.topicsBySyllabusOrder) ? v5Data.topicsBySyllabusOrder : [];
  const totalTops = totalLessonsCount > 0 ? totalLessonsCount : topicsArr.length;
  const greenTops =
    completedLessonsCount > 0
      ? completedLessonsCount
      : topicsArr.filter((t: any) => t.band === "green" || Number(t.currentPct ?? 0) >= 70).length;
  const unlockRatioPct = totalTops > 0 ? Math.min(100, Math.round((greenTops * 100) / totalTops)) : 0;
  const neededFor50 = totalTops > 0 ? Math.max(1, Math.ceil(totalTops * 0.5)) : 0;
  const unlocked50 = totalTops === 0 || unlockRatioPct >= 50 || greenTops >= neededFor50;

  return (
    <div
      style={{
        margin: "5px 0 7px",
        padding: "6px 10px",
        borderRadius: 10,
        background: hasDiag ? "linear-gradient(135deg, #f0fdf4 0%, #f8fafc 100%)" : "#f8fafc",
        border: hasDiag ? "1px solid #86efac" : "1px solid #cbd5e1",
        display: "grid",
        gap: 4,
      }}
    >
      {/* THANH LỘ TRÌNH MỞ KHÓA BỘ ĐỀ SIÊU GỌN (HIỆN MẶC ĐỊNH — GỌN HƠN HÌNH 10) */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 6,
          fontSize: 11.5,
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 5, minWidth: 0 }}>
          <span
            style={{
              padding: "2px 8px",
              borderRadius: 999,
              background: unlocked50 ? "#dcfce7" : "#fef3c7",
              color: unlocked50 ? "#065f46" : "#92400e",
              border: `1px solid ${unlocked50 ? "#86efac" : "#fcd34d"}`,
              fontWeight: 800,
              whiteSpace: "nowrap",
            }}
          >
            {unlocked50
              ? `🏆 Đã mở trọn Bộ Đề (${greenTops}/${totalTops || "?"} CĐ · ${unlockRatioPct}%)`
              : `🏆 Lộ trình Mở Đề: Đạt ${greenTops}/${neededFor50} CĐ (mốc ≥ 50% mở trọn Bộ Đề)`}
          </span>
          {showTopicMap && topicsArr.length > 0 ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 4,
                overflowX: "auto",
                maxWidth: "100%",
                scrollbarWidth: "none",
              }}
            >
              {topicsArr.map((t: any) => {
                const c = bandColors(t.band);
                return (
                  <button
                    key={t.lessonCode || t.position}
                    type="button"
                    title={`${t.title || `Chủ đề ${t.position}`}: ${t.currentPct}%`}
                    onClick={() => t.lessonId > 0 && onSelectLessonId?.(t.lessonId)}
                    style={{
                      padding: "1px 6px",
                      borderRadius: 999,
                      border: `1px solid ${c.border}`,
                      background: c.bg,
                      color: c.text,
                      fontSize: 10.5,
                      fontWeight: 800,
                      lineHeight: 1.4,
                      cursor: t.lessonId > 0 ? "pointer" : "default",
                      whiteSpace: "nowrap",
                    }}
                  >
                    CĐ{t.position}:{t.currentPct}%
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 5, flexShrink: 0 }}>
          {onOpenExamSlotsView ? (
            <button
              type="button"
              onClick={onOpenExamSlotsView}
              style={{
                padding: "3px 10px",
                borderRadius: 8,
                background: "#0b6b4f",
                color: "#ffffff",
                border: "none",
                fontSize: 11.5,
                fontWeight: 800,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              📝 Bộ đề khóa học
            </button>
          ) : null}
          {!hasDiag ? (
            <button
              type="button"
              onClick={() => onOpenDiagnostic(isFreeTrial ? "mini6" : "full")}
              style={{
                padding: "3px 9px",
                borderRadius: 8,
                background: "#fef3c7",
                color: "#92400e",
                border: "1px solid #fcd34d",
                fontSize: 11.5,
                fontWeight: 800,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              🎯 Test đầu khóa
            </button>
          ) : null}
        </div>
      </div>
      {leave?.isPaused ? (
        <div
          style={{
            padding: "8px 12px",
            borderRadius: 10,
            background: "#eff6ff",
            border: "1px solid #93c5fd",
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
            fontSize: 12.5,
          }}
        >
          <span style={{ color: "#1e3a8a", fontWeight: 700 }}>
            ⏸ Khóa học đang bảo lưu tạm thời ({leave.requestedDays} ngày) · Tự mở lại ngày{" "}
            {leave.autoResumeAt ? new Date(leave.autoResumeAt).toLocaleDateString("vi-VN") : ""} (tự cộng bù hạn dùng)
          </span>
          <button
            type="button"
            className="primary"
            disabled={busyLeave}
            onClick={() => void handleResumeCourse()}
            style={{ fontSize: 12, padding: "5px 12px" }}
          >
            ▶ Mở học lại ngay
          </button>
        </div>
      ) : null}

      {!hasDiag ? null : (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
              <span
                style={{
                  padding: "4px 10px",
                  borderRadius: 999,
                  background: "#065f46",
                  color: "#ffffff",
                  fontWeight: 800,
                  fontSize: 12,
                }}
              >
                📈 Đầu khóa: {v5Data.baselineScore10}đ ➔ Hiện tại: {v5Data.currentScore10}đ (
                {v5Data.deltaScore10 >= 0 ? `+${v5Data.deltaScore10}` : v5Data.deltaScore10}đ)
              </span>
              <span style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>
                🔴 {v5Data.redCount} Đỏ · 🟡 {v5Data.amberCount} Vàng · 🟢 {v5Data.greenCount} Xanh
              </span>
            </div>

            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              <button
                type="button"
                className="secondary"
                style={{ fontSize: 11.5, padding: "4px 9px" }}
                onClick={() => setShowTopicMap((v) => !v)}
              >
                {showTopicMap ? "Ẩn bản đồ chủ đề ▴" : "🗺️ Bản đồ chủ đề & Mở khóa Đề ▾"}
              </button>
              <button
                type="button"
                className="secondary"
                style={{ fontSize: 11.5, padding: "4px 9px" }}
                onClick={() => onOpenDiagnostic(isFreeTrial ? "mini6" : "full")}
              >
                ↻ Chẩn đoán lại
              </button>
              {!isFreeTrial && !leave?.isPaused && (sessionToken || accessCode) ? (
                <button
                  type="button"
                  className="secondary"
                  style={{ fontSize: 11.5, padding: "4px 9px" }}
                  onClick={() => setLeaveModalOpen((v) => !v)}
                  title="Tạm bảo lưu gói học 15–30 ngày khi bận thi trên trường (tự cộng bù hạn dùng)"
                >
                  ⏸ Bảo lưu
                </button>
              ) : null}
            </div>
          </div>

          {/* Chỉ định cá nhân hóa cho đúng bài/chủ đề đang mở */}
          {activeTp ? (
            <div
              style={{
                padding: "7px 11px",
                borderRadius: 10,
                background: bandColors(activeTp.band).bg,
                border: `1px solid ${bandColors(activeTp.band).border}`,
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                fontSize: 12.5,
              }}
            >
              <span style={{ color: bandColors(activeTp.band).text }}>
                <b>
                  {activeTp.band === "red"
                    ? `🔴 Chủ đề cần lấp gốc (${activeTp.currentPct}%): `
                    : activeTp.band === "green"
                      ? `🟢 Chủ đề đã vững (${activeTp.currentPct}%): `
                      : `🟡 Chủ đề rèn bẫy (${activeTp.currentPct}%): `}
                </b>
                {activeTp.videoActionLabel} · Bài tập khuyến nghị: <b>Mức {activeTp.recommendedLevel}</b>
              </span>
              <div style={{ display: "flex", gap: 6 }}>
                {activeTp.videoAction === "jump_to_trap_scene" &&
                Number(activeTp.recommendedSceneSec) > 0 &&
                onSeekVideoSec ? (
                  <button
                    type="button"
                    className="secondary"
                    style={{ fontSize: 11.5, padding: "3px 9px", fontWeight: 800 }}
                    onClick={() => onSeekVideoSec(Number(activeTp.recommendedSceneSec))}
                  >
                    ⏩ Tua tới mốc bẫy ({fmtClockSec(activeTp.recommendedSceneSec)})
                  </button>
                ) : null}
                {activeTp.videoAction === "fast_review_15x_or_pdf" && onSetVideoSpeed ? (
                  <button
                    type="button"
                    className="secondary"
                    style={{ fontSize: 11.5, padding: "3px 9px", fontWeight: 800 }}
                    onClick={() => onSetVideoSpeed(1.5)}
                  >
                    ⚡ Lướt nhanh 1.5x
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          {null}
        </>
      )}

      {leaveModalOpen ? (
        <div
          style={{
            padding: 12,
            borderRadius: 10,
            background: "#ffffff",
            border: "1.5px solid #93c5fd",
            display: "grid",
            gap: 8,
            fontSize: 12.5,
          }}
        >
          <strong style={{ color: "#1e3a8a" }}>
            ⏸ Bảo lưu gói học tạm thời (Tự động cộng bù ngày vào hạn sử dụng — Tối đa 1 lần/khóa)
          </strong>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <select
              value={leaveDays}
              onChange={(e) => setLeaveDays(Number(e.target.value))}
              style={{ padding: "6px 10px", borderRadius: 8, fontWeight: 700 }}
            >
              <option value={15}>Bảo lưu 15 ngày</option>
              <option value={21}>Bảo lưu 21 ngày</option>
              <option value={30}>Bảo lưu 30 ngày</option>
            </select>
            <input
              value={leaveReason}
              onChange={(e) => setLeaveReason(e.target.value)}
              placeholder="Lý do bảo lưu (VD: Ôn thi học kỳ các môn trên lớp)"
              style={{ flex: "1 1 220px", padding: "6px 10px", borderRadius: 8 }}
            />
            <button type="button" className="secondary" onClick={() => setLeaveModalOpen(false)}>
              Hủy
            </button>
            <button
              type="button"
              className="primary"
              disabled={busyLeave}
              onClick={() => void handlePauseCourse()}
            >
              {busyLeave ? "Đang lưu…" : "Xác nhận bảo lưu"}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ============================================================================
// 3. RADAR 3 NHIỆM VỤ THÍCH ỨNG ƯU TIÊN HÔM NAY (TAB 1: HÔM NAY — KHÔNG CHỒNG CHÉO)
// ============================================================================
export function TodayTop3AdaptiveRadarV5({
  accessCode,
  sessionToken,
  onOpenCourseTask,
}: {
  accessCode?: string;
  sessionToken?: string;
  onOpenCourseTask: (courseId: number, lessonId?: number) => void;
}) {
  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!accessCode && !sessionToken) return;
    let alive = true;
    setLoading(true);
    callClassroomV5Api("today-tasks", {
      method: "GET",
      accessCode,
      sessionToken,
    })
      .then((res) => {
        if (alive && Array.isArray(res?.tasks)) setTasks(res.tasks);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [accessCode, sessionToken]);

  if (loading || tasks.length === 0) return null;

  return (
    <section
      className="data-panel"
      aria-label="3 Nhiệm vụ thích ứng ưu tiên hôm nay"
      style={{
        border: "1.5px solid #0b6b4f",
        background: "linear-gradient(135deg, #f0fdf4 0%, #ffffff 100%)",
      }}
    >
      <div className="panel-head">
        <div>
          <span
            style={{
              fontSize: 11,
              fontWeight: 800,
              color: "#065f46",
              background: "#dcfce7",
              padding: "2px 8px",
              borderRadius: 999,
            }}
          >
            🎯 LỘ TRÌNH THÍCH ỨNG HÔM NAY · TỐI ĐA 3 VIỆC TRỌNG TÂM
          </span>
          <h2 style={{ marginTop: 4, color: "#064e3b" }}>3 việc giúp em tăng điểm nhanh nhất hôm nay</h2>
        </div>
      </div>

      <div style={{ display: "grid", gap: 10, marginTop: 8 }}>
        {tasks.map((t, idx) => (
          <div
            key={t.id ?? idx}
            style={{
              padding: "11px 13px",
              borderRadius: 12,
              background: "#ffffff",
              border: "1px solid #bbf7d0",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <div style={{ flex: "1 1 250px", display: "grid", gap: 3 }}>
              <div style={{ fontSize: 11.5, fontWeight: 800, color: "#047857" }}>
                ƯU TIÊN #{idx + 1} · {t.courseTitle || "Khóa đang học"} · ~{t.estimatedMinutes ?? 15} phút
              </div>
              <strong style={{ fontSize: 14, color: "#0f172a" }}>{t.title}</strong>
              <span style={{ fontSize: 12.5, color: "#475569" }}>{t.subtitle}</span>
            </div>
            <button
              type="button"
              className="primary"
              onClick={() => onOpenCourseTask(Number(t.courseId), Number(t.lessonId || 0) || undefined)}
              style={{ fontSize: 12.5, fontWeight: 800 }}
            >
              {t.ctaLabel || "Làm ngay →"}
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

// ============================================================================
// 4. SỔ PHỤC THÙ LỖI SAI CÁ NHÂN HỢP NHẤT (TAB 5: ÔN TẬP)
// ============================================================================
export function UnifiedMistakeNotebookV5({
  accessCode,
  sessionToken,
}: {
  accessCode?: string;
  sessionToken?: string;
}) {
  const [items, setItems] = useState<any[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [resolvingId, setResolvingId] = useState<number | null>(null);

  const loadMistakes = () => {
    if (!accessCode && !sessionToken) return;
    callClassroomV5Api("mistakes", {
      method: "GET",
      accessCode,
      sessionToken,
    })
      .then((res) => {
        if (Array.isArray(res?.mistakes)) setItems(res.mistakes);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadMistakes();
  }, [accessCode, sessionToken]);

  const handleResolve = async (mistakeId: number) => {
    setResolvingId(mistakeId);
    try {
      await callClassroomV5Api("mistakes/resolve", {
        method: "POST",
        accessCode,
        sessionToken,
        body: { mistakeId },
      });
      setItems((prev) => prev.filter((x) => x.id !== mistakeId));
      toast.success("Đã xóa khỏi Sổ đỏ!", "Tuyệt vời, em đã khóa chặt được lỗ hổng kiến thức này.");
    } catch (err: any) {
      toast.fromError(err, "Chưa cập nhật được Sổ Phục Thù");
    } finally {
      setResolvingId(null);
    }
  };

  if (!accessCode && !sessionToken) return null;

  return (
    <section
      className="data-panel review-section-card"
      style={{
        border: items.length > 0 ? "1.5px solid #fca5a5" : "1px solid #e2e8f0",
        background: items.length > 0 ? "#fff5f5" : "#ffffff",
      }}
    >
      <button
        type="button"
        className="review-overview-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
      >
        <div className="review-overview-copy">
          <h2>📕 Sổ Phục Thù Lỗi Sai Cá Nhân ({items.length} câu cần phục thù)</h2>
          <span>
            Tự động gom mọi câu em làm sai từ Bài Test Đầu Khóa, Bài tập Phòng học &amp; Đề thi để ôn đúng chỗ hổng
          </span>
        </div>
        <span className="review-overview-arrow" aria-hidden="true">
          {expanded ? "▴" : "▾"}
        </span>
      </button>

      {expanded ? (
        <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
          {items.length === 0 ? (
            <div style={{ padding: 12, borderRadius: 10, background: "#f0fdf4", color: "#065f46", fontSize: 13 }}>
              ✓ Sổ Phục Thù đang sạch bóng 0 lỗi tồn đọng! Khi em làm sai câu nào ở Test Đầu Khóa hoặc Phòng học, hệ thống sẽ tự lưu vào đây để em ôn lại trước ngày thi.
            </div>
          ) : (
            items.map((m) => (
              <article
                key={m.id}
                style={{
                  padding: 12,
                  borderRadius: 12,
                  background: "#ffffff",
                  border: "1px solid #fecaca",
                  display: "grid",
                  gap: 8,
                  fontSize: 13,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ fontWeight: 800, color: "#991b1b" }}>
                    {m.courseTitle ? `${m.courseTitle} · ` : ""}
                    {m.topicTitle || "Chủ đề trọng tâm"} · Sai {m.wrongCount} lần
                  </span>
                  <button
                    type="button"
                    className="secondary"
                    disabled={resolvingId === m.id}
                    onClick={() => void handleResolve(m.id)}
                    style={{ fontSize: 11.5, fontWeight: 800, color: "#065f46", borderColor: "#86efac" }}
                  >
                    {resolvingId === m.id ? "Đang lưu…" : "✓ Đã hiểu & Phục thù xong"}
                  </button>
                </div>

                <div style={{ color: "#0f172a" }}>
                  <MathText>{m.promptTex}</MathText>
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 12, fontSize: 12.5 }}>
                  {m.studentWrongAnswer ? (
                    <span style={{ color: "#dc2626" }}>
                      ✕ Lần trước chọn: <b>{m.studentWrongAnswer}</b>
                    </span>
                  ) : null}
                  <span style={{ color: "#059669" }}>
                    ✓ Đáp án chuẩn: <b>{m.correctAnswerTex}</b>
                  </span>
                </div>

                {m.explanationTex ? (
                  <div style={{ padding: 8, borderRadius: 8, background: "#f8fafc", fontSize: 12.5 }}>
                    <b>Giải thích cặn kẽ: </b>
                    <MathText>{m.explanationTex}</MathText>
                  </div>
                ) : null}
              </article>
            ))
          )}
        </div>
      ) : null}
    </section>
  );
}
