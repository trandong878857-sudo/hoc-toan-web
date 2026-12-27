import { useEffect, useMemo, useState, type RefObject } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { MathText } from "./MathText";
import { openQuickAskWithContext } from "./quickAskDraft";
import { openStudentPlusModal, useStudentPlusStatus } from "./StudentPlusModal";
import { formatActionError } from "./Toast";

const QUICK_CHIPS = [
  "Sao suy ra được bước này?",
  "Giải thích điều kiện chỗ này",
  "Bung chi tiết từng dòng",
] as const;

export function formatVideoSec(sec: number | null | undefined): string {
  if (typeof sec !== "number" || !Number.isFinite(sec) || sec < 0) return "00:00";
  const whole = Math.floor(sec);
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function splitSolutionSteps(explanationTex?: string): string[] {
  if (!explanationTex) return [];
  const raw = explanationTex
    .replace(/\r\n?/g, "\n")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line.length >= 4);
  if (raw.length >= 2) return raw.slice(0, 14);
  const single = raw[0] ?? "";
  if (single.length < 70) return [];
  // Tách nhẹ theo dấu \\ (LaTeX line break) hoặc câu chuyển bước nếu lời giải viết trên 1 đoạn dài
  const byBreak = single
    .split(/(?:\\\\|(?<=\.)\s+(?=(?:Ta\s+có|Suy\s+ra|Khi\s+đó|Do\s+đó|Vậy|Bước\s+\d|Xét|Đặt|Thay|Từ\s+đó)\b))/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6);
  return byBreak.length >= 2 ? byBreak.slice(0, 12) : [];
}

interface TutorTurnItem {
  role: "student" | "tutor";
  text: string;
  locatedStep?: string;
  checkQuestion?: string;
  onTopic?: boolean;
}

export interface SolutionStepTutorProps {
  targetKind: "bank" | "library" | "lesson" | "video";
  targetId: number;
  isLessonVideo?: boolean;
  explanationTex?: string;
  level?: number;
  videoTimestampSec?: number;
  frameDataUrl?: string;
  defaultExpanded?: boolean;
  sessionToken?: string;
  accessCode?: string;
  onClose?: () => void;
}

export function SolutionStepTutor({
  targetKind,
  targetId,
  isLessonVideo,
  explanationTex,
  level,
  videoTimestampSec,
  frameDataUrl,
  defaultExpanded,
  sessionToken,
  accessCode,
  onClose,
}: SolutionStepTutorProps) {
  const loggedIn = Boolean(sessionToken || accessCode);
  const queryClient = useQueryClient();
  const plusStatus = useStudentPlusStatus({
    sessionToken,
    accessCode,
    enabled: loggedIn,
  });

  const stepTutorEnabled = plusStatus.data?.limits.stepTutorEnabled ?? true;
  const minLevel = plusStatus.data?.limits.stepTutorMinLevel ?? 3;
  const maxTurnsDefault = plusStatus.data?.limits.maxTurnsPerDeepQuestion ?? 8;

  const isProminent =
    defaultExpanded === true ||
    (typeof level === "number" ? level >= minLevel : false);

  const [expanded, setExpanded] = useState(isProminent);
  const [userToggled, setUserToggled] = useState(false);
  const [focusedStep, setFocusedStep] = useState("");
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<TutorTurnItem[]>([]);
  const [sessionId, setSessionId] = useState<number | undefined>(undefined);
  const [turn, setTurn] = useState(0);
  const [maxTurns, setMaxTurns] = useState(maxTurnsDefault);
  const [understood, setUnderstood] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [needPlusMsg, setNeedPlusMsg] = useState("");
  const [attachedFrame, setAttachedFrame] = useState<string | undefined>(frameDataUrl);

  useEffect(() => {
    setAttachedFrame(frameDataUrl);
  }, [frameDataUrl]);

  useEffect(() => {
    if (!userToggled) {
      setExpanded(isProminent);
    }
  }, [isProminent, userToggled]);

  useEffect(() => {
    setMaxTurns(maxTurnsDefault);
  }, [maxTurnsDefault]);

  const steps = useMemo(() => splitSolutionSteps(explanationTex), [explanationTex]);

  const askMutation = useMutation({
    mutationFn: (questionText: string) =>
      api.askSolutionStepTutor({
        sessionToken: sessionToken || undefined,
        accessCode: accessCode || undefined,
        targetKind,
        targetId,
        isLessonVideo,
        questionText,
        focusedStepTex: focusedStep || undefined,
        videoTimestampSec,
        frameDataUrl: attachedFrame || undefined,
        sessionId,
      }),
    onMutate: (questionText) => {
      setErrorMsg("");
      setNeedPlusMsg("");
      setUnderstood(false);
      setMessages((prev) => [...prev, { role: "student", text: questionText }]);
      setInput("");
    },
    onSuccess: (res) => {
      setSessionId(res.sessionId);
      setTurn(res.turn);
      setMaxTurns(res.maxTurns);
      setMessages((prev) => [
        ...prev,
        {
          role: "tutor",
          text: res.replyTex,
          locatedStep: res.locatedStep || undefined,
          checkQuestion: res.checkQuestion || undefined,
          onTopic: res.onTopic,
        },
      ]);
      void queryClient.invalidateQueries({ queryKey: ["student-plus-status"] });
    },
    onError: (err) => {
      // Bỏ tin nhắn student vừa lạc quan thêm khi bị chặn ở lớp 1 hoặc hết lượt
      setMessages((prev) => prev.slice(0, -1));
      const raw = formatActionError(err);
      if (raw.includes("NEED_PLUS_UPGRADE")) {
        const clean = raw.replace(/^[\s\S]*?NEED_PLUS_UPGRADE:\s*/i, "").trim() ||
          "Hôm nay em đã dùng hết lượt hỏi sâu miễn phí. Nâng cấp Học Tốt Plus để tiếp tục hỏi sâu nhé!";
        setNeedPlusMsg(clean);
        openStudentPlusModal(clean);
        return;
      }
      setErrorMsg(raw);
    },
  });

  const markUnderstoodMutation = useMutation({
    mutationFn: () => {
      if (!sessionId) return Promise.resolve({ ok: true, sessionId: 0 });
      return api.markStepTutorUnderstood({
        sessionToken: sessionToken || undefined,
        accessCode: accessCode || undefined,
        sessionId,
      });
    },
    onSuccess: () => {
      setUnderstood(true);
    },
  });

  if (!loggedIn || !stepTutorEnabled) return null;

  const submitQuestion = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || askMutation.isPending) return;
    askMutation.mutate(trimmed);
  };

  if (!expanded) {
    return (
      <div className="step-tutor-collapsed">
        <button
          type="button"
          className="secondary step-tutor-toggle-btn"
          onClick={() => {
            setUserToggled(true);
            setExpanded(true);
          }}
        >
          🙋 Hỏi sâu bước chưa hiểu
        </button>
      </div>
    );
  }

  const limitReached = turn >= maxTurns;

  return (
    <section className="step-tutor-card" aria-label="Trợ giảng hỏi sâu bước chưa hiểu">
      <header className="step-tutor-head">
        <div className="step-tutor-title-row">
          <strong>🙋 Trợ giảng Hỏi sâu</strong>
          {typeof videoTimestampSec === "number" ? (
            <span className="step-tutor-ts-badge">Tại {formatVideoSec(videoTimestampSec)}</span>
          ) : null}
          {turn > 0 ? (
            <span className="step-tutor-turn-badge">
              Lượt {turn}/{maxTurns}
            </span>
          ) : null}
        </div>
        <button
          type="button"
          className="step-tutor-collapse-btn"
          onClick={() => {
            if (onClose) onClose();
            else {
              setUserToggled(true);
              setExpanded(false);
            }
          }}
        >
          {onClose ? "Đóng" : "Thu gọn"}
        </button>
      </header>

      <p className="step-tutor-sub">
        {typeof videoTimestampSec === "number"
          ? "Hỏi đúng khúc vừa dừng trong video — trợ giảng bung nhỏ từng phép biến đổi."
          : "Chọn dòng em chưa rõ rồi hỏi — trợ giảng chỉ giải thích sâu đúng bài này."}
        {" "}
        <button
          type="button"
          className="step-tutor-link-btn"
          onClick={() => {
            const snippet = focusedStep || (explanationTex ? explanationTex.slice(0, 260) : "");
            openQuickAskWithContext({
              promptText: snippet
                ? `Em đang vướng bước giải này trong bài #${targetId}: "${snippet}". Gia sư giải thích sâu giúp em nhé!`
                : `Em muốn hỏi sâu thêm về bài #${targetId}, Gia sư hướng dẫn em từng bước nhé!`,
              contextKind: targetKind === "video" ? "general" : targetKind,
              contextId: targetKind === "video" ? undefined : targetId,
              contextLabel: typeof videoTimestampSec === "number"
                ? `Video #${targetId} lúc ${formatVideoSec(videoTimestampSec)}`
                : `Câu hỏi #${targetId}`,
            });
          }}
        >
          💬 Mở sang tab Hỏi liền →
        </button>
      </p>

      {attachedFrame ? (
        <div className="step-tutor-frame-bar">
          <img src={attachedFrame} alt="Khung hình video đang hỏi" className="step-tutor-frame-thumb" />
          <span>Đã đính kèm khung hình lúc {formatVideoSec(videoTimestampSec)}</span>
          <button
            type="button"
            className="step-tutor-link-btn"
            onClick={() => setAttachedFrame(undefined)}
          >
            Bỏ ảnh
          </button>
        </div>
      ) : null}

      {steps.length >= 2 ? (
        <div className="step-tutor-steps" role="group" aria-label="Chọn dòng lời giải đang vướng">
          <span className="step-tutor-steps-label">Bấm vào dòng đang vướng (tùy chọn):</span>
          <div className="step-tutor-step-list">
            {steps.map((step, idx) => {
              const selected = focusedStep === step;
              return (
                <button
                  key={idx}
                  type="button"
                  className={`step-tutor-step-btn${selected ? " selected" : ""}`}
                  aria-pressed={selected}
                  onClick={() => setFocusedStep(selected ? "" : step)}
                >
                  <span className="step-tutor-step-idx">Dòng {idx + 1}</span>
                  <span className="step-tutor-step-tex">
                    <MathText>{step}</MathText>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {messages.length > 0 ? (
        <div className="step-tutor-thread" role="log" aria-live="polite">
          {messages.map((m, idx) =>
            m.role === "student" ? (
              <div key={idx} className="step-tutor-msg student">
                <span>{m.text}</span>
              </div>
            ) : (
              <div
                key={idx}
                className={`step-tutor-msg tutor${m.onTopic === false ? " off-topic" : ""}`}
              >
                {m.locatedStep ? (
                  <div className="step-tutor-located">
                    Đang gỡ bước: <MathText>{m.locatedStep}</MathText>
                  </div>
                ) : null}
                <div className="step-tutor-reply">
                  <MathText>{m.text}</MathText>
                </div>
                {m.checkQuestion ? (
                  <div className="step-tutor-check">
                    <strong>Kiểm tra nhanh:</strong> <MathText>{m.checkQuestion}</MathText>
                  </div>
                ) : null}
              </div>
            ),
          )}
          {askMutation.isPending ? (
            <div className="step-tutor-msg tutor pending">Đang bung từng bước giải thích…</div>
          ) : null}
        </div>
      ) : null}

      {needPlusMsg ? (
        <div className="step-tutor-plus-alert" role="alert">
          <span>{needPlusMsg}</span>
          <button
            type="button"
            className="primary"
            onClick={() => openStudentPlusModal(needPlusMsg)}
          >
            ⚡ Nâng cấp Plus
          </button>
        </div>
      ) : null}

      {errorMsg ? (
        <p className="step-tutor-error" role="alert">
          {errorMsg}
        </p>
      ) : null}

      {understood ? (
        <div className="step-tutor-understood-bar" role="status">
          <span>✅ Tuyệt vời! Em đã nắm rõ bước này.</span>
          {!limitReached ? (
            <button
              type="button"
              className="secondary"
              onClick={() => setUnderstood(false)}
            >
              Hỏi tiếp bước khác
            </button>
          ) : null}
        </div>
      ) : !limitReached ? (
        <>
          <div className="step-tutor-chips">
            {QUICK_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                className="step-tutor-chip"
                disabled={askMutation.isPending}
                onClick={() => submitQuestion(chip)}
              >
                {chip}
              </button>
            ))}
          </div>

          <form
            className="step-tutor-form"
            onSubmit={(e) => {
              e.preventDefault();
              submitQuestion(input);
            }}
          >
            <input
              type="text"
              value={input}
              maxLength={500}
              disabled={askMutation.isPending}
              placeholder={
                focusedStep
                  ? "Hỏi về dòng em vừa chọn…"
                  : "Gõ chỗ em chưa hiểu (vd: sao suy ra được bước này?)…"
              }
              onChange={(e) => setInput(e.target.value)}
            />
            <button
              type="submit"
              className="primary"
              disabled={askMutation.isPending || input.trim().length < 3}
            >
              {askMutation.isPending ? "Đang giải thích…" : "Hỏi"}
            </button>
          </form>

          {messages.length > 0 ? (
            <div className="step-tutor-actions">
              <button
                type="button"
                className="secondary step-tutor-done-btn"
                disabled={markUnderstoodMutation.isPending}
                onClick={() => markUnderstoodMutation.mutate()}
              >
                ✅ Em hiểu rồi!
              </button>
              <span className="step-tutor-hint">
                Còn {Math.max(0, maxTurns - turn)} lượt hỏi trong bài này (không trừ thêm câu mới)
              </span>
            </div>
          ) : null}
        </>
      ) : (
        <div className="step-tutor-understood-bar">
          <span>Đã hết {maxTurns} lượt hỏi cho bài này.</span>
          <button
            type="button"
            className="secondary"
            disabled={markUnderstoodMutation.isPending}
            onClick={() => markUnderstoodMutation.mutate()}
          >
            ✅ Em hiểu rồi!
          </button>
        </div>
      )}
    </section>
  );
}

/**
 * Thanh kích hoạt Hỏi sâu ngay dưới trình phát Video (Bài giảng & Kho video bài giải).
 * Khi bấm: tự tạm dừng <video>, lấy mốc giây [MM:SS], chụp nhẹ khung hình (nếu cùng nguồn, <= 960px JPEG)
 * rồi mở khung SolutionStepTutor ngay bên dưới video.
 */
export function VideoStepTutorTrigger({
  videoContainerRef,
  targetKind,
  targetId,
  isLessonVideo,
  sessionToken,
  accessCode,
}: {
  videoContainerRef: RefObject<HTMLDivElement | null>;
  targetKind: "video" | "lesson";
  targetId: number;
  isLessonVideo?: boolean;
  sessionToken?: string;
  accessCode?: string;
}) {
  const loggedIn = Boolean(sessionToken || accessCode);
  const plusStatus = useStudentPlusStatus({
    sessionToken,
    accessCode,
    enabled: loggedIn,
  });
  const [liveSec, setLiveSec] = useState(0);
  const [open, setOpen] = useState(false);
  const [capturedSec, setCapturedSec] = useState(0);
  const [capturedFrame, setCapturedFrame] = useState<string | undefined>(undefined);

  useEffect(() => {
    setOpen(false);
    setLiveSec(0);
    setCapturedFrame(undefined);
  }, [targetKind, targetId]);

  useEffect(() => {
    const wrap = videoContainerRef.current;
    if (!wrap) return;
    let boundVideo: HTMLVideoElement | null = null;
    const onTime = () => {
      if (boundVideo && Number.isFinite(boundVideo.currentTime)) {
        setLiveSec(Math.floor(boundVideo.currentTime));
      }
    };
    const bind = () => {
      const v = wrap.querySelector("video");
      if (v && v !== boundVideo) {
        if (boundVideo) boundVideo.removeEventListener("timeupdate", onTime);
        boundVideo = v;
        boundVideo.addEventListener("timeupdate", onTime);
        onTime();
      }
    };
    bind();
    const timer = window.setInterval(bind, 1200);
    return () => {
      window.clearInterval(timer);
      if (boundVideo) boundVideo.removeEventListener("timeupdate", onTime);
    };
  }, [videoContainerRef, targetKind, targetId]);

  if (!loggedIn) return null;
  if (plusStatus.data && !plusStatus.data.limits.stepTutorEnabled) return null;

  const captureAndOpen = () => {
    const video = videoContainerRef.current?.querySelector("video") ?? null;
    let sec = liveSec;
    let frame: string | undefined;
    if (video) {
      try {
        video.pause();
      } catch {
        // ignore
      }
      if (Number.isFinite(video.currentTime)) {
        sec = Math.max(0, Math.floor(video.currentTime));
      }
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        try {
          const maxW = 960;
          const scale = video.videoWidth > maxW ? maxW / video.videoWidth : 1;
          const w = Math.max(1, Math.round(video.videoWidth * scale));
          const h = Math.max(1, Math.round(video.videoHeight * scale));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx2d = canvas.getContext("2d");
          if (ctx2d) {
            ctx2d.drawImage(video, 0, 0, w, h);
            const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
            if (dataUrl.startsWith("data:image/jpeg;base64,")) {
              frame = dataUrl;
            }
          }
        } catch {
          // Video khác nguồn (CORS) không vẽ được canvas — bỏ qua khung hình, vẫn gửi mốc giây sạch sẽ
          frame = undefined;
        }
      }
    }
    setCapturedSec(sec);
    setCapturedFrame(frame);
    setOpen(true);
  };

  return (
    <div className="video-step-tutor-wrap">
      <div className="video-step-tutor-bar">
        <button
          type="button"
          className="secondary video-step-tutor-btn"
          onClick={captureAndOpen}
        >
          🙋 Chưa hiểu khúc này? Hỏi tại [{formatVideoSec(liveSec)}]
        </button>
      </div>
      {open ? (
        <SolutionStepTutor
          targetKind={targetKind}
          targetId={targetId}
          isLessonVideo={isLessonVideo}
          videoTimestampSec={capturedSec}
          frameDataUrl={capturedFrame}
          defaultExpanded
          sessionToken={sessionToken}
          accessCode={accessCode}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </div>
  );
}
