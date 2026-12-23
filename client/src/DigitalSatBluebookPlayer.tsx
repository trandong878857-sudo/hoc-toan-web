import React, { useEffect, useMemo, useRef, useState } from 'react';
import './digital-sat-bluebook.css';

declare global {
  interface Window {
    Desmos?: {
      GraphingCalculator: (
        el: HTMLElement,
        options?: Record<string, unknown>
      ) => {
        setBlank: () => void;
        setExpression: (expr: Record<string, unknown>) => void;
        setExpressions: (exprs: Array<Record<string, unknown>>) => void;
        resize: () => void;
        destroy: () => void;
      };
    };
  }
}

export interface DesmosExpressionSeed {
  id: string;
  latex: string;
  color?: string;
  sliderBounds?: { min: string; max: string; step?: string };
}

export interface SatClientQuestion {
  libQuestionId: number;
  bankQuestionId: number | null;
  moduleIndex: 1 | 2;
  numberInModule: number;
  questionType: 'multiple_choice' | 'short_answer';
  stemTex: string;
  options: string[];
  satDomain: string;
}

export interface SatReviewQuestion extends SatClientQuestion {
  studentAnswer: string;
  correctAnswer: string;
  sprAcceptedForms: string[];
  isCorrect: boolean;
  markedForReview: boolean;
  solutionTex: string;
  trapNotes: string;
  formulaSummaryTex: string;
  desmosExpressions: DesmosExpressionSeed[];
  desmosTipVi: string;
  videoUrl: string | null;
  videoTitle: string | null;
}

export interface SatDraftItem {
  answer: string;
  markedForReview?: boolean;
  eliminatedOptions?: string[];
}

export interface DigitalSatBluebookPlayerProps {
  examId: number;
  examTitle: string;
  studentName?: string;
  desmosApiKey?: string;
  renderMathHtml: (tex: string) => string;
  apiCall: (action: string, payload: Record<string, unknown>) => Promise<any>;
  onExit: () => void;
}

const LETTERS = ['A', 'B', 'C', 'D'] as const;
const OFFICIAL_CB_DESMOS_URL = 'https://www.desmos.com/testing/cb-sat-ap/graphing';

function validateSprClient(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (/\s/.test(s)) {
    return 'Không nhập dấu cách hoặc hỗn số (hãy nhập phân số kiểu 23/4 hoặc số thập phân 5.75).';
  }
  const norm = s.replace(/,/g, '.');
  const maxLen = norm.startsWith('-') ? 6 : 5;
  if (norm.length > maxLen) {
    return `Tối đa ${maxLen} ký tự theo chuẩn Bluebook.`;
  }
  if (!/^-?(?:\d+\.?\d*|\.\d+)(?:\/(?:\d+\.?\d*|\.\d+))?$/.test(norm)) {
    return 'Chỉ nhập chữ số, dấu trừ (-), dấu chấm thập phân (.) hoặc gạch chéo phân số (/).';
  }
  if (norm.includes('/')) {
    const [, den] = norm.split('/');
    if (Number(den) === 0) return 'Mẫu số phải khác 0.';
  }
  return null;
}

function formatClock(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const DigitalSatBluebookPlayer: React.FC<DigitalSatBluebookPlayerProps> = ({
  examId,
  examTitle,
  studentName = 'Học sinh',
  desmosApiKey,
  renderMathHtml,
  apiCall,
  onExit,
}) => {
  const [loading, setLoading] = useState(true);
  const [attemptId, setAttemptId] = useState<number | null>(null);
  const [status, setStatus] = useState<'IN_MODULE_1' | 'IN_MODULE_2' | 'COMPLETED'>('IN_MODULE_1');
  const [moduleIndex, setModuleIndex] = useState<1 | 2>(1);
  const [questions, setQuestions] = useState<SatClientQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [draft, setDraft] = useState<Record<string, SatDraftItem>>({});
  const [remainingSec, setRemainingSec] = useState(35 * 60);
  const [hideClock, setHideClock] = useState(false);

  // Công cụ Bluebook: Desmos, Reference Sheet, Option Eliminator, Popover 22 câu
  const [showDesmos, setShowDesmos] = useState(false);
  const [desmosFloating, setDesmosFloating] = useState(false);
  const [desmosApiReady, setDesmosApiReady] = useState(false);
  const [showReference, setShowReference] = useState(false);
  const [eliminatorMode, setEliminatorMode] = useState(false);
  const [showQuestionGrid, setShowQuestionGrid] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Dữ liệu chế độ Xem kết quả & Lời giải (sau khi nộp Module 2)
  const [reviewData, setReviewData] = useState<any | null>(null);
  const [reviewModuleTab, setReviewModuleTab] = useState<1 | 2>(1);

  const desmosContainerRef = useRef<HTMLDivElement | null>(null);
  const desmosInstanceRef = useRef<any | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  // 1. Nạp script Desmos JS API nếu có cấu hình desmosApiKey; nếu không, dùng iframe bản thi College Board
  useEffect(() => {
    if (!desmosApiKey) return;
    if (window.Desmos) {
      setDesmosApiReady(true);
      return;
    }
    const script = document.createElement('script');
    script.src = `https://www.desmos.com/api/v1.12/calculator.js?apiKey=${encodeURIComponent(desmosApiKey)}`;
    script.async = true;
    script.onload = () => setDesmosApiReady(Boolean(window.Desmos));
    document.head.appendChild(script);
  }, [desmosApiKey]);

  useEffect(() => {
    if (!desmosApiReady || !desmosContainerRef.current || desmosInstanceRef.current || !window.Desmos) {
      return;
    }
    desmosInstanceRef.current = window.Desmos.GraphingCalculator(desmosContainerRef.current, {
      keypad: true,
      expressions: true,
      settingsMenu: true,
      zoomButtons: true,
      degreeMode: false, // Mặc định Radian chuẩn Bluebook SAT
    });
    return () => {
      desmosInstanceRef.current?.destroy?.();
      desmosInstanceRef.current = null;
    };
  }, [desmosApiReady]);

  useEffect(() => {
    if (showDesmos && desmosInstanceRef.current) {
      setTimeout(() => desmosInstanceRef.current?.resize?.(), 60);
    }
  }, [showDesmos, desmosFloating]);

  // 2. Khởi tạo hoặc khôi phục phiên thi từ máy chủ
  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true);
      try {
        const res = await apiCall('startOrResumeSatAttempt', { examId });
        if (!mounted) return;
        setAttemptId(res.attemptId);
        setStatus(res.status);
        setModuleIndex(res.moduleIndex);
        setQuestions(res.questions || []);
        setDraft(res.draft || {});
        setRemainingSec(res.remainingSec ?? 2100);
        setCurrentIdx(0);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [examId, apiCall]);

  // 3. Đồng hồ đếm ngược cứng 35 phút / Module + tự nộp khi chạm 00:00
  useEffect(() => {
    if (loading || status === 'COMPLETED' || !attemptId) return;
    const timer = window.setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          void handleConfirmSubmitModule();
          return 0;
        }
        if (prev === 301) {
          // Tự động hiện lại đồng hồ khi còn đúng 5 phút cuối giống Bluebook
          setHideClock(false);
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [loading, status, attemptId, moduleIndex]);

  // 4. Lưu nháp tự động mỗi 12 giây
  useEffect(() => {
    if (!attemptId || status === 'COMPLETED') return;
    const syncTimer = window.setInterval(() => {
      void apiCall('saveSatModuleDraft', {
        attemptId,
        moduleIndex,
        draftMap: draftRef.current,
      });
    }, 12000);
    return () => window.clearInterval(syncTimer);
  }, [attemptId, moduleIndex, status, apiCall]);

  const activeReviewQuestions: SatReviewQuestion[] = useMemo(() => {
    if (!reviewData) return [];
    return reviewModuleTab === 1
      ? reviewData.module1Review || []
      : reviewData.module2Review || [];
  }, [reviewData, reviewModuleTab]);

  const currentQuestion =
    status === 'COMPLETED' ? activeReviewQuestions[currentIdx] : questions[currentIdx];

  const updateCurrentDraft = (patch: Partial<SatDraftItem>) => {
    if (!currentQuestion || status === 'COMPLETED') return;
    const qid = String(currentQuestion.libQuestionId);
    setDraft((prev) => ({
      ...prev,
      [qid]: {
        answer: prev[qid]?.answer ?? '',
        markedForReview: prev[qid]?.markedForReview ?? false,
        eliminatedOptions: prev[qid]?.eliminatedOptions ?? [],
        ...patch,
      },
    }));
  };

  const toggleEliminateOption = (letter: string) => {
    if (!currentQuestion || status === 'COMPLETED') return;
    const qid = String(currentQuestion.libQuestionId);
    const existing = draft[qid]?.eliminatedOptions ?? [];
    const next = existing.includes(letter)
      ? existing.filter((x) => x !== letter)
      : [...existing, letter];
    updateCurrentDraft({ eliminatedOptions: next });
  };

  const handleConfirmSubmitModule = async () => {
    if (!attemptId || submitting) return;
    setSubmitting(true);
    setShowConfirmModal(false);
    try {
      if (moduleIndex === 1) {
        const res = await apiCall('submitSatModule1AndRoute', {
          attemptId,
          finalDraftMap: draftRef.current,
        });
        // Xóa nháp trên Desmos khi sang Module 2 mới
        desmosInstanceRef.current?.setBlank?.();
        setStatus('IN_MODULE_2');
        setModuleIndex(2);
        setQuestions(res.questions || []);
        setDraft(res.draft || {});
        setRemainingSec(res.remainingSec ?? 2100);
        setCurrentIdx(0);
      } else {
        const review = await apiCall('submitSatModule2AndFinish', {
          attemptId,
          finalDraftMap: draftRef.current,
        });
        setStatus('COMPLETED');
        setReviewData(review);
        setReviewModuleTab(1);
        setCurrentIdx(0);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoadDesmosSeed = (seeds: DesmosExpressionSeed[]) => {
    setShowDesmos(true);
    if (desmosInstanceRef.current && seeds.length > 0) {
      desmosInstanceRef.current.setBlank();
      desmosInstanceRef.current.setExpressions(seeds);
    }
  };

  if (loading) {
    return (
      <div className="dsat-shell" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ fontSize: 16, fontWeight: 600 }}>Đang khởi tạo Phòng thi Digital SAT (Bluebook)...</p>
      </div>
    );
  }

  const qKey = currentQuestion ? String(currentQuestion.libQuestionId) : '';
  const currentDraft = draft[qKey] ?? { answer: '', markedForReview: false, eliminatedOptions: [] };
  const sprFormatError =
    currentQuestion?.questionType === 'short_answer' && status !== 'COMPLETED'
      ? validateSprClient(currentDraft.answer)
      : null;

  const unansweredCount =
    status === 'COMPLETED'
      ? 0
      : questions.filter((q) => !(draft[String(q.libQuestionId)]?.answer ?? '').trim()).length;

  return (
    <div className="dsat-shell">
      {/* Thanh Header chuẩn Bluebook */}
      <header className="dsat-topbar">
        <div className="dsat-topbar-left">
          <div className="dsat-section-title">
            {status === 'COMPLETED'
              ? `Kết quả & Lời giải: ${examTitle}`
              : `Section 2, Module ${moduleIndex}: Math`}
          </div>
          <button type="button" className="dsat-directions-btn" onClick={onExit}>
            ← Quay lại danh sách đề ({studentName})
          </button>
        </div>

        {status !== 'COMPLETED' ? (
          <div className="dsat-timer-box">
            {!hideClock && (
              <div className={`dsat-timer-digits ${remainingSec <= 300 ? 'is-urgent' : ''}`}>
                {formatClock(remainingSec)}
              </div>
            )}
            <button
              type="button"
              className="dsat-timer-toggle"
              onClick={() => setHideClock((v) => !v)}
            >
              {hideClock ? 'Hiện đồng hồ' : 'Ẩn giờ'}
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className={`dsat-tool-btn ${reviewModuleTab === 1 ? 'is-active' : ''}`}
              onClick={() => {
                setReviewModuleTab(1);
                setCurrentIdx(0);
              }}
            >
              Module 1 ({reviewData?.module1Correct}/{reviewData?.module1Total})
            </button>
            <button
              type="button"
              className={`dsat-tool-btn ${reviewModuleTab === 2 ? 'is-active' : ''}`}
              onClick={() => {
                setReviewModuleTab(2);
                setCurrentIdx(0);
              }}
            >
              Module 2 {reviewData?.routedModule2 === 'HARD' ? 'Nâng cao' : 'Cơ bản'} (
              {reviewData?.module2Correct}/{reviewData?.module2Total})
            </button>
          </div>
        )}

        <div className="dsat-topbar-tools">
          <button
            type="button"
            className={`dsat-tool-btn ${showDesmos ? 'is-active' : ''}`}
            onClick={() => setShowDesmos((v) => !v)}
          >
            <span>📈</span> Calculator
          </button>
          <button
            type="button"
            className={`dsat-tool-btn ${showReference ? 'is-active' : ''}`}
            onClick={() => setShowReference((v) => !v)}
          >
            <span>📐</span> Reference
          </button>
        </div>
      </header>

      {/* Không gian làm việc chia đôi (Desmos giữ nguyên trạng thái + Khung câu hỏi) */}
      <div className="dsat-main">
        <aside
          className={`dsat-desmos-pane ${desmosFloating ? 'is-floating' : ''} ${
            showDesmos ? '' : 'is-hidden'
          }`}
        >
          <div className="dsat-desmos-header">
            <span>Desmos Graphing Calculator (SAT Math)</span>
            <div className="dsat-desmos-header-actions">
              <button
                type="button"
                className="dsat-mini-btn"
                onClick={() => setDesmosFloating((v) => !v)}
              >
                {desmosFloating ? 'Ghép chia đôi' : 'Tách cửa sổ nổi'}
              </button>
              <button
                type="button"
                className="dsat-mini-btn"
                onClick={() => setShowDesmos(false)}
              >
                Đóng ✕
              </button>
            </div>
          </div>

          {desmosApiKey ? (
            <div ref={desmosContainerRef} className="dsat-desmos-host" />
          ) : (
            <iframe
              title="Desmos SAT Graphing Calculator"
              src={OFFICIAL_CB_DESMOS_URL}
              className="dsat-desmos-iframe"
              allow="clipboard-write"
            />
          )}
        </aside>

        <main className="dsat-workspace">
          <div
            className={`dsat-workspace-inner ${
              currentQuestion?.questionType === 'short_answer' && status !== 'COMPLETED'
                ? 'is-spr-split'
                : ''
            }`}
          >
            {/* Cột hướng dẫn điền SPR chuẩn Bluebook bên trái (khi gặp câu điền đáp số ngắn) */}
            {currentQuestion?.questionType === 'short_answer' && status !== 'COMPLETED' && (
              <div className="dsat-spr-guide-card">
                <h4>Quy tắc nhập đáp số ngắn (SPR)</h4>
                <p>
                  • Chấp nhận cả <strong>phân số</strong> (ví dụ <code>23/4</code>) lẫn{' '}
                  <strong>số thập phân</strong> tương đương (ví dụ <code>5.75</code>).
                </p>
                <p>
                  • <strong>Không nhập hỗn số:</strong> viết <code>7/2</code> hoặc <code>3.5</code>,
                  tuyệt đối không gõ <code>3 1/2</code>.
                </p>
                <p>
                  • Số thập phân vô hạn cần làm tròn hoặc cắt đủ chữ số lấp đầy khung{' '}
                  <strong>5 ký tự</strong> (ví dụ <code>2/3</code>, <code>.6666</code> hoặc{' '}
                  <code>.6667</code>; số âm tối đa <strong>6 ký tự</strong>).
                </p>
              </div>
            )}

            <div>
              {/* Bảng tổng kết 200-800 khi đã hoàn thành bài thi */}
              {status === 'COMPLETED' && reviewData && (
                <div className="dsat-review-banner">
                  <div>
                    <div style={{ fontSize: 13, opacity: 0.85 }}>
                      ĐIỂM QUY ĐỔI DIGITAL SAT MATH (THANG 200–800)
                    </div>
                    <div className="dsat-scaled-score-num">{reviewData.scaledScore} / 800</div>
                    <div style={{ fontSize: 13.5, marginTop: 6 }}>
                      Nhánh Module 2:{' '}
                      <strong>
                        {reviewData.routedModule2 === 'HARD'
                          ? 'Module 2B Nâng cao (Mở trần 800đ)'
                          : 'Module 2A Cơ bản (Giới hạn trần 630đ)'}
                      </strong>{' '}
                      · Tổng câu đúng: {reviewData.module1Correct + reviewData.module2Correct}/
                      {reviewData.module1Total + reviewData.module2Total}
                    </div>
                  </div>
                  <div style={{ fontSize: 13, lineHeight: 1.6 }}>
                    {Object.entries(reviewData.domainStats || {}).map(([dom, st]: [string, any]) => (
                      <div key={dom}>
                        • {dom}: <strong>{st.correct}/{st.total}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Thẻ câu hỏi chính */}
              {currentQuestion && (
                <div className="dsat-question-card">
                  <div className="dsat-q-toolbar">
                    <div className="dsat-q-toolbar-left">
                      <span className="dsat-q-number-badge">
                        {currentQuestion.numberInModule}
                      </span>
                      {status !== 'COMPLETED' ? (
                        <button
                          type="button"
                          className={`dsat-mark-btn ${
                            currentDraft.markedForReview ? 'is-marked' : ''
                          }`}
                          onClick={() =>
                            updateCurrentDraft({
                              markedForReview: !currentDraft.markedForReview,
                            })
                          }
                        >
                          {currentDraft.markedForReview ? '🚩 Đã đánh dấu xem lại' : '🏳️ Mark for Review'}
                        </button>
                      ) : (
                        <span style={{ fontSize: 13, fontWeight: 700, color: '#334155' }}>
                          {currentQuestion.satDomain} ·{' '}
                          {(currentQuestion as SatReviewQuestion).isCorrect
                            ? '✅ Chính xác'
                            : '❌ Chưa đúng'}
                        </span>
                      )}
                    </div>

                    {currentQuestion.questionType === 'multiple_choice' &&
                      status !== 'COMPLETED' && (
                        <button
                          type="button"
                          className={`dsat-elim-toggle ${eliminatorMode ? 'is-on' : ''}`}
                          onClick={() => setEliminatorMode((v) => !v)}
                          title="Bật chế độ gạch loại phương án nhiễu"
                        >
                          ABC Gạch loại
                        </button>
                      )}
                  </div>

                  {/* Nội dung đề bài Toán tiếng Anh (hỗ trợ LaTeX & hình SVG/TikZ) */}
                  <div
                    className="dsat-stem-content"
                    dangerouslySetInnerHTML={{
                      __html: renderMathHtml(currentQuestion.stemTex),
                    }}
                  />

                  {/* Lựa chọn A-D hoặc Ô nhập đáp số ngắn SPR */}
                  {currentQuestion.questionType === 'multiple_choice' ? (
                    <div className="dsat-options-list">
                      {LETTERS.map((letter, i) => {
                        const rawOpt = currentQuestion.options[i] ?? '';
                        const strippedOpt = rawOpt.replace(/^[A-D]\.\s*/, '');
                        const isEliminated = (
                          currentDraft.eliminatedOptions ?? []
                        ).includes(letter);

                        const reviewQ =
                          status === 'COMPLETED'
                            ? (currentQuestion as SatReviewQuestion)
                            : null;
                        const selectedLetter = reviewQ
                          ? reviewQ.studentAnswer.toUpperCase()
                          : currentDraft.answer.toUpperCase();
                        const isSelected = selectedLetter === letter;
                        const isRightKey =
                          reviewQ && reviewQ.correctAnswer.toUpperCase() === letter;

                        return (
                          <div key={letter} className="dsat-option-row">
                            <button
                              type="button"
                              disabled={status === 'COMPLETED'}
                              className={`dsat-option-btn ${
                                isSelected ? 'is-selected' : ''
                              } ${isEliminated ? 'is-eliminated' : ''}`}
                              style={
                                isRightKey
                                  ? { borderColor: '#16a34a', background: '#f0fdf4' }
                                  : reviewQ && isSelected && !reviewQ.isCorrect
                                  ? { borderColor: '#dc2626', background: '#fef2f2' }
                                  : undefined
                              }
                              onClick={() => {
                                if (isEliminated) return;
                                updateCurrentDraft({ answer: letter });
                              }}
                            >
                              <span className="dsat-option-letter">{letter}</span>
                              <span
                                dangerouslySetInnerHTML={{
                                  __html: renderMathHtml(strippedOpt),
                                }}
                              />
                            </button>

                            {eliminatorMode && status !== 'COMPLETED' && (
                              <button
                                type="button"
                                className="dsat-crossout-btn"
                                onClick={() => toggleEliminateOption(letter)}
                              >
                                {isEliminated ? 'Bỏ gạch' : `Gạch ${letter}`}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="dsat-spr-input-wrap">
                      {status !== 'COMPLETED' ? (
                        <>
                          <input
                            type="text"
                            className="dsat-spr-input"
                            value={currentDraft.answer}
                            maxLength={currentDraft.answer.trim().startsWith('-') ? 6 : 5}
                            placeholder="Nhập số hoặc a/b"
                            onChange={(e) =>
                              updateCurrentDraft({ answer: e.target.value })
                            }
                          />
                          <div className="dsat-spr-preview">
                            Xem trước đáp số:{' '}
                            <strong>{currentDraft.answer.trim() || '—'}</strong>
                          </div>
                          {sprFormatError && (
                            <div className="dsat-spr-error">{sprFormatError}</div>
                          )}
                        </>
                      ) : (
                        <div className="dsat-spr-preview">
                          Đáp số bạn nhập:{' '}
                          <strong>
                            {(currentQuestion as SatReviewQuestion).studentAnswer ||
                              '(Bỏ trống)'}
                          </strong>{' '}
                          · Đáp án chuẩn:{' '}
                          <strong style={{ color: '#15803d' }}>
                            {[
                              (currentQuestion as SatReviewQuestion).correctAnswer,
                              ...((currentQuestion as SatReviewQuestion).sprAcceptedForms ||
                                []),
                            ]
                              .filter(Boolean)
                              .join(' hoặc ')}
                          </strong>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Hộp Lời giải Tiếng Việt + Mẹo bấm Desmos + Video bài giảng (chế độ Review) */}
                  {status === 'COMPLETED' && (
                    <div className="dsat-solution-box">
                      <div style={{ fontWeight: 700, marginBottom: 8, color: '#14532d' }}>
                        Lời giải chi tiết & Phân tích thuật ngữ tiếng Anh
                      </div>
                      <div
                        dangerouslySetInnerHTML={{
                          __html: renderMathHtml(
                            (currentQuestion as SatReviewQuestion).solutionTex
                          ),
                        }}
                      />

                      {(currentQuestion as SatReviewQuestion).trapNotes && (
                        <p style={{ marginTop: 10, color: '#9a3412', fontWeight: 600 }}>
                          ⚠️ Bẫy cần tránh: {(currentQuestion as SatReviewQuestion).trapNotes}
                        </p>
                      )}

                      {(currentQuestion as SatReviewQuestion).desmosTipVi && (
                        <p style={{ marginTop: 8, color: '#0f766e', fontWeight: 600 }}>
                          💡 Mẹo bấm nhanh trên Desmos:{' '}
                          {(currentQuestion as SatReviewQuestion).desmosTipVi}
                        </p>
                      )}

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                        {((currentQuestion as SatReviewQuestion).desmosExpressions?.length ??
                          0) > 0 && (
                          <button
                            type="button"
                            className="dsat-desmos-try-btn"
                            onClick={() =>
                              handleLoadDesmosSeed(
                                (currentQuestion as SatReviewQuestion).desmosExpressions
                              )
                            }
                          >
                            📈 Mở & Nạp hàm câu này vào Desmos
                          </button>
                        )}

                        {(currentQuestion as SatReviewQuestion).videoUrl && (
                          <a
                            href={(currentQuestion as SatReviewQuestion).videoUrl!}
                            target="_blank"
                            rel="noreferrer"
                            className="dsat-desmos-try-btn"
                            style={{ background: '#1d4ed8', textDecoration: 'none' }}
                          >
                            🎬 Xem Video Thầy Giảng Câu Này
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </main>
      </div>

      {/* Khay Popover chọn nhanh 22 câu hỏi */}
      {showQuestionGrid && (
        <div className="dsat-q-popover">
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
            <span>
              {status === 'COMPLETED'
                ? `Danh sách câu Module ${reviewModuleTab}`
                : `Section 2, Module ${moduleIndex}: Math`}
            </span>
            <button
              type="button"
              style={{ border: 'none', background: 'none', cursor: 'pointer', fontWeight: 700 }}
              onClick={() => setShowQuestionGrid(false)}
            >
              ✕
            </button>
          </div>
          <div className="dsat-q-grid">
            {(status === 'COMPLETED' ? activeReviewQuestions : questions).map((q, idx) => {
              const itemDraft = draft[String(q.libQuestionId)];
              const answered =
                status === 'COMPLETED'
                  ? (q as SatReviewQuestion).isCorrect
                  : Boolean(itemDraft?.answer?.trim());
              const marked =
                status === 'COMPLETED'
                  ? (q as SatReviewQuestion).markedForReview
                  : Boolean(itemDraft?.markedForReview);
              return (
                <button
                  key={q.libQuestionId}
                  type="button"
                  className={`dsat-q-cell ${answered ? 'is-answered' : ''} ${
                    currentIdx === idx ? 'is-current' : ''
                  }`}
                  style={
                    status === 'COMPLETED' && !(q as SatReviewQuestion).isCorrect
                      ? { background: '#fee2e2', borderColor: '#dc2626', color: '#991b1b' }
                      : undefined
                  }
                  onClick={() => {
                    setCurrentIdx(idx);
                    setShowQuestionGrid(false);
                  }}
                >
                  {q.numberInModule}
                  {marked && <span className="dsat-q-cell-flag">🚩</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Thanh điều hướng dưới đáy chuẩn Bluebook */}
      <footer className="dsat-bottombar">
        <div style={{ fontSize: 13.5, fontWeight: 600, color: '#334155' }}>{examTitle}</div>

        <button
          type="button"
          className="dsat-q-picker-btn"
          onClick={() => setShowQuestionGrid((v) => !v)}
        >
          Question {currentIdx + 1} of{' '}
          {(status === 'COMPLETED' ? activeReviewQuestions : questions).length} ▲
        </button>

        <div className="dsat-nav-actions">
          <button
            type="button"
            className="dsat-nav-btn is-secondary"
            disabled={currentIdx === 0}
            onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
          >
            Back
          </button>

          {currentIdx <
          (status === 'COMPLETED' ? activeReviewQuestions : questions).length - 1 ? (
            <button
              type="button"
              className="dsat-nav-btn"
              onClick={() => setCurrentIdx((i) => i + 1)}
            >
              Next
            </button>
          ) : status !== 'COMPLETED' ? (
            <button
              type="button"
              className="dsat-nav-btn is-submit"
              onClick={() => setShowConfirmModal(true)}
            >
              {moduleIndex === 1 ? 'Nộp Module 1 → Sang Module 2' : 'Nộp bài & Chấm điểm 800'}
            </button>
          ) : (
            <button type="button" className="dsat-nav-btn" onClick={onExit}>
              Hoàn tất xem bài
            </button>
          )}
        </div>
      </footer>

      {/* Popup Bảng công thức Reference Sheet chuẩn Digital SAT */}
      {showReference && (
        <div className="dsat-modal-backdrop" onClick={() => setShowReference(false)}>
          <div className="dsat-modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0 }}>SAT Math Reference Sheet (Bảng công thức tra cứu nhanh)</h3>
              <button
                type="button"
                className="dsat-mini-btn"
                onClick={() => setShowReference(false)}
              >
                Đóng ✕
              </button>
            </div>
            <div className="dsat-ref-grid">
              <div className="dsat-ref-item">
                <strong>Hình tròn (Circle)</strong>
                <div>Diện tích: A = πr²</div>
                <div>Chu vi: C = 2πr</div>
              </div>
              <div className="dsat-ref-item">
                <strong>Hình chữ nhật & Tam giác</strong>
                <div>HCN: A = lw</div>
                <div>Tam giác: A = ½bh</div>
                <div>Pythagoras: c² = a² + b²</div>
              </div>
              <div className="dsat-ref-item">
                <strong>Tam giác vuông đặc biệt</strong>
                <div>• 30°–60°–90°: cạnh x, x√3, 2x</div>
                <div>• 45°–45°–90°: cạnh s, s, s√2</div>
              </div>
              <div className="dsat-ref-item">
                <strong>Thể tích khối trụ & khối cầu</strong>
                <div>Hình hộp: V = lwh</div>
                <div>Hình trụ: V = πr²h</div>
                <div>Hình cầu: V = (4/3)πr³</div>
              </div>
              <div className="dsat-ref-item">
                <strong>Thể tích khối nón & khối chóp</strong>
                <div>Hình nón: V = (1/3)πr²h</div>
                <div>Chóp đáy HCN: V = (1/3)lwh</div>
              </div>
              <div className="dsat-ref-item">
                <strong>Góc & Cung tròn</strong>
                <div>• Một vòng tròn = 360° = 2π rad</div>
                <div>• Tổng 3 góc tam giác = 180°</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Hộp thoại xác nhận khóa Module 1 hoặc nộp Module 2 */}
      {showConfirmModal && (
        <div className="dsat-modal-backdrop" onClick={() => setShowConfirmModal(false)}>
          <div
            className="dsat-modal-card"
            style={{ maxWidth: 480 }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ marginTop: 0 }}>
              {moduleIndex === 1
                ? 'Xác nhận khóa sổ Module 1 và chuyển sang Module 2?'
                : 'Xác nhận nộp hoàn tất bài thi Digital SAT Math?'}
            </h3>
            <p style={{ lineHeight: 1.6, color: '#334155' }}>
              {unansweredCount > 0
                ? `Bạn còn ${unansweredCount} câu chưa điền đáp án trong Module ${moduleIndex} (SAT không trừ điểm câu sai, bạn nên điền hết trước khi nộp).`
                : `Bạn đã trả lời đủ toàn bộ ${questions.length} câu của Module ${moduleIndex}.`}{' '}
              Sau khi xác nhận, bạn sẽ <strong>không thể quay lại</strong> sửa đáp án của Module{' '}
              {moduleIndex}.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
              <button
                type="button"
                className="dsat-nav-btn is-secondary"
                onClick={() => setShowConfirmModal(false)}
              >
                Quay lại kiểm tra
              </button>
              <button
                type="button"
                className="dsat-nav-btn is-submit"
                disabled={submitting}
                onClick={handleConfirmSubmitModule}
              >
                {submitting ? 'Đang chấm & chuyển chặng...' : 'Xác nhận nộp ngay'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DigitalSatBluebookPlayer;
