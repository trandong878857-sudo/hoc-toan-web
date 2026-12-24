import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  api,
  type ExamFormulaGateMode,
  type PreExamFormulaDrillCard,
  type SubmitFormulaDrillAnswerResponse,
} from "./api";
import { MathText } from "./MathText";
import { formatActionError } from "./Toast";

const OPTION_LETTERS = ["A", "B", "C", "D"];

export function formulaTierMeta(tier: "core" | "fast_trick" | "param_m"): {
  label: string;
  className: string;
} {
  if (tier === "fast_trick") return { label: "⚡ Giải nhanh", className: "formula-tier-fast" };
  if (tier === "param_m") return { label: "🎯 Tham số m", className: "formula-tier-param" };
  return { label: "Chuẩn SGK", className: "formula-tier-core" };
}

type QueueEntry = {
  card: PreExamFormulaDrillCard;
  isRetry: boolean;
  uid: string;
};

export function PreExamFormulaGate({
  token,
  cardsOverride,
  formulaGateMode: propGateMode,
  sessionToken,
  accessCode,
  mode = "pre-exam",
  embedded = false,
  onComplete,
  onSkip,
}: {
  token?: string;
  cardsOverride?: PreExamFormulaDrillCard[];
  formulaGateMode?: ExamFormulaGateMode;
  sessionToken?: string;
  accessCode?: string;
  mode?: "pre-exam" | "self-practice";
  embedded?: boolean;
  onComplete: () => void;
  onSkip?: () => void;
}) {
  const drillQuery = useQuery({
    queryKey: ["pre-exam-formula-drill", token ?? "", sessionToken ?? "", accessCode ?? ""],
    queryFn: () =>
      api.getPreExamFormulaDrill({
        token,
        sessionToken: sessionToken || undefined,
        accessCode: accessCode || undefined,
        limit: 6,
      }),
    enabled: Boolean(token) && !cardsOverride,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const [queue, setQueue] = useState<QueueEntry[]>([]);
  const [initialized, setInitialized] = useState(false);
  const [initialCount, setInitialCount] = useState(0);
  const [completedUnique, setCompletedUnique] = useState<string[]>([]);
  const [requeuedSlugs, setRequeuedSlugs] = useState<string[]>([]);

  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<SubmitFormulaDrillAnswerResponse | null>(null);
  const cardShownAtRef = useRef<number>(Date.now());
  const autoNextTimerRef = useRef<number | null>(null);

  const sourceCards = cardsOverride ?? drillQuery.data?.cards ?? null;
  const effectiveGateMode: ExamFormulaGateMode =
    propGateMode ?? drillQuery.data?.formulaGateMode ?? "recommended";

  useEffect(() => {
    if (initialized || !sourceCards) return;
    if (sourceCards.length === 0) {
      setInitialized(true);
      setInitialCount(0);
      setQueue([]);
      return;
    }
    setQueue(sourceCards.map((card, i) => ({ card, isRetry: false, uid: `${card.slug}-0-${i}` })));
    setInitialCount(sourceCards.length);
    setInitialized(true);
    cardShownAtRef.current = Date.now();
  }, [sourceCards, initialized]);

  useEffect(() => {
    return () => {
      if (autoNextTimerRef.current !== null) window.clearTimeout(autoNextTimerRef.current);
    };
  }, []);

  // Nếu máy chủ trả về chế độ "off" hoặc không có thẻ nào thì tự mở đề luôn
  useEffect(() => {
    if (mode !== "pre-exam") return;
    if (drillQuery.data && (drillQuery.data.formulaGateMode === "off" || drillQuery.data.cards.length === 0)) {
      onComplete();
    }
  }, [drillQuery.data, mode, onComplete]);

  const currentEntry = queue[0] ?? null;

  const advanceNext = (requeueCurrent: boolean) => {
    if (autoNextTimerRef.current !== null) {
      window.clearTimeout(autoNextTimerRef.current);
      autoNextTimerRef.current = null;
    }
    const doneEntry = queue[0];
    setSelectedOption(null);
    setFeedback(null);
    cardShownAtRef.current = Date.now();
    setQueue((prev) => {
      const rest = prev.slice(1);
      if (requeueCurrent && doneEntry && !requeuedSlugs.includes(doneEntry.card.slug)) {
        setRequeuedSlugs((s) => [...s, doneEntry.card.slug]);
        return [...rest, { card: doneEntry.card, isRetry: true, uid: `${doneEntry.card.slug}-retry` }];
      }
      return rest;
    });
  };

  const submitAnswer = useMutation({
    mutationFn: (optionTex: string) => {
      if (!currentEntry) throw new Error("Không có thẻ công thức.");
      return api.submitFormulaDrillAnswer({
        slug: currentEntry.card.slug,
        selectedOptionTex: optionTex,
        timeSpentMs: Math.max(0, Date.now() - cardShownAtRef.current),
        sessionToken: sessionToken || undefined,
        accessCode: accessCode || undefined,
      });
    },
    onSuccess: (res) => {
      setFeedback(res);
      if (res.correct && currentEntry) {
        setCompletedUnique((prev) =>
          prev.includes(currentEntry.card.slug) ? prev : [...prev, currentEntry.card.slug],
        );
        autoNextTimerRef.current = window.setTimeout(() => {
          advanceNext(false);
        }, 550);
      }
    },
  });

  const handlePick = (optionTex: string) => {
    if (submitAnswer.isPending || feedback) return;
    setSelectedOption(optionTex);
    submitAnswer.mutate(optionTex);
  };

  const cardClass = embedded
    ? "formula-gate-card formula-gate-card--embedded"
    : "exam-link-card formula-gate-card";

  if (!cardsOverride && drillQuery.isPending) {
    return (
      <section className={cardClass}>
        <div className="loading">Đang chọn 6 công thức sát đề…</div>
      </section>
    );
  }

  if (!cardsOverride && drillQuery.error) {
    return (
      <section className={cardClass}>
        <h2>Khởi động công thức</h2>
        <p className="error">{formatActionError(drillQuery.error)}</p>
        <button type="button" className="primary big" onClick={onComplete}>
          🚀 Bắt đầu tính giờ làm bài
        </button>
      </section>
    );
  }

  if (initialized && queue.length === 0) {
    return (
      <section className={`${cardClass} formula-gate-done`}>
        <span className="formula-done-icon" aria-hidden="true">✓</span>
        <h2>Đã nạp xong công thức!</h2>
        <p className="form-note">
          {mode === "pre-exam"
            ? `Em đã ôn gọn ${initialCount} công thức trọng tâm. Bấm bên dưới để bắt đầu tính giờ.`
            : `Em đã hoàn thành ${initialCount} thẻ công thức sắp quên.`}
        </p>
        <button type="button" className="primary big" onClick={onComplete}>
          {mode === "pre-exam" ? "🚀 Bắt đầu tính giờ làm bài" : "✓ Xong — Quay lại sổ tay"}
        </button>
      </section>
    );
  }

  if (!currentEntry) return null;

  const { card, isRetry } = currentEntry;
  const tierInfo = formulaTierMeta(card.tier);
  const progressStep = Math.min(initialCount, completedUnique.length + 1);
  const showSkip =
    (mode === "pre-exam" && effectiveGateMode === "recommended" && Boolean(onSkip)) ||
    (mode === "self-practice" && Boolean(onSkip));

  return (
    <section className={cardClass} aria-label="Khảo công thức 90 giây">
      <div className="formula-gate-head">
        <div className="formula-gate-progress">
          <b>
            Khởi động công thức · Câu {progressStep}/{initialCount}
          </b>
          <span className={`formula-tier-badge ${tierInfo.className}`}>{tierInfo.label}</span>
          {isRetry ? <span className="formula-retry-pill">Hỏi lại</span> : null}
        </div>
        {showSkip ? (
          <button type="button" className="text-button formula-skip-btn" onClick={onSkip}>
            {mode === "pre-exam" ? "Bỏ qua, vào đề ngay →" : "Đóng ✕"}
          </button>
        ) : null}
      </div>

      <div className="formula-gate-bar" aria-hidden="true">
        <div
          className="formula-gate-bar-fill"
          style={{ width: `${initialCount ? Math.round((completedUnique.length / initialCount) * 100) : 0}%` }}
        />
      </div>

      <div className="formula-gate-prompt">
        <small className="formula-gate-title">{typeof card.title === "string" && (card.title.includes("$") || card.title.includes("\\")) ? <MathText>{card.title}</MathText> : card.title}</small>
        <MathText>{card.quizPromptTex}</MathText>
      </div>

      <div className="formula-gate-options">
        {card.shuffledOptions.map((opt, idx) => {
          const letter = OPTION_LETTERS[idx] ?? String(idx + 1);
          const isPicked = selectedOption === opt;
          const isCorrectOpt = Boolean(feedback && opt.trim() === feedback.correctOptionTex.trim());
          const stateClass = feedback
            ? isCorrectOpt
              ? " formula-opt--correct"
              : isPicked && !feedback.correct
                ? " formula-opt--wrong"
                : " formula-opt--dim"
            : isPicked
              ? " formula-opt--picked"
              : "";
          return (
            <button
              key={`${currentEntry.uid}-${idx}`}
              type="button"
              className={`formula-opt-btn${stateClass}`}
              disabled={submitAnswer.isPending || Boolean(feedback)}
              onClick={() => handlePick(opt)}
            >
              <span className="formula-opt-letter">{letter}</span>
              <span className="formula-opt-content">
                <MathText>{opt}</MathText>
              </span>
            </button>
          );
        })}
      </div>

      {submitAnswer.error ? <p className="error">{formatActionError(submitAnswer.error)}</p> : null}

      {feedback && feedback.correct ? (
        <div className="formula-correct-toast" role="status">
          ✓ Chính xác!
        </div>
      ) : null}

      {feedback && !feedback.correct ? (
        <div className="formula-rescue-box" role="region" aria-label="Công thức chuẩn và mẹo nhớ">
          <div className="formula-rescue-main">
            <b>Công thức chuẩn · {typeof feedback.title === "string" && (feedback.title.includes("$") || feedback.title.includes("\\")) ? <MathText>{feedback.title}</MathText> : feedback.title}</b>
            <div style={{ marginTop: 6 }}>
              {feedback.formulaRows && feedback.formulaRows.length > 0 ? (
                <div className="formula-rows-table">
                  {feedback.formulaRows.map((row, rIdx) => (
                    <div key={rIdx} className="formula-row">
                      {row.label ? (
                        <div className="formula-row-label">
                          <MathText>{row.label}</MathText>
                        </div>
                      ) : null}
                      <div className="formula-row-math">
                        <MathText>{row.tex}</MathText>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <MathText>{feedback.formulaTex}</MathText>
              )}
            </div>
          </div>
          {feedback.tipTex ? (
            <div className="formula-tip-strip">
              <b>💡 Mẹo nhớ: </b>
              <MathText>{feedback.tipTex}</MathText>
            </div>
          ) : null}
          <button
            type="button"
            className="primary"
            onClick={() => advanceNext(true)}
          >
            Đã nhớ, tiếp tục
          </button>
        </div>
      ) : null}
    </section>
  );
}
