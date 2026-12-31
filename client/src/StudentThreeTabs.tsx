import { TodayTop3AdaptiveRadarV5, UnifiedMistakeNotebookV5 } from "./ClassroomV5AdaptiveComponents";
import { closeHistoryDetail, pushHistoryDetail, readHistoryDetail } from "./historyState";
import { ShowroomQuickCheckoutModalV34, invalidateAllEnrollmentAndClassroomQueriesV43, type V34CheckoutTarget } from "./CheckoutSepayV34";
/* UX_R2_REVIEW_OTHER_SCHOOLS_HINT */
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { lazyWithChunkRecovery } from "./lazyWithChunkRecovery";
import {
  api,
  type ApiResponse,
  type PreExamFormulaDrillCard,
  type StudentReviewHubResponse,
  type StudentTodayHubResponse,
} from "./api";
import { MathText } from "./MathText";
import { TwoZoneClassroomLobbyV4 } from "./ClassroomV4Widgets";
import { isNativeApp } from "./nativeApp";
import { FormulaRowsTable } from "./FormulaHandbook";
import { formulaTierMeta, PreExamFormulaGate } from "./PreExamFormulaGate";
const SolutionVideoCenterPlayer = lazyWithChunkRecovery(
  () => import("./QuestionBank").then((m) => ({ default: m.SolutionVideoCenterPlayer })),
  "Trình phát video bài giải",
);
import { SolutionStepTutor } from "./SolutionStepTutor";
import { BlueprintCaptureModal, StudentExamDateModal } from "./StudentCommitmentGate";
import { StudentFeedbackButton } from "./StudentFeedbackModal";
import { formatBlueprintActionLabel } from "./examDates";
import { openStudentPlusModal, useStudentPlusStatus } from "./StudentPlusModal";
import { CasioOpenButton } from "./CasioDrawer";
import { ShareFrameButton } from "./ShareFrameButton";
import { ChapterCasioSkillsBlock, StudentCasioVideoHub } from "./StudentCasioHub";
import { formatActionError, toast } from "./Toast";

type DashboardData = ApiResponse<typeof api, "getStudentDashboard">;
type MissionsData = ApiResponse<typeof api, "getStudentMissions">;
type CourseItem = ApiResponse<typeof api, "getWorkspace">["courses"][number];

const OPTION_LETTERS = ["A", "B", "C", "D"];
const STATEMENT_LETTERS = ["a", "b", "c", "d"];

function todayLocalKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function fmtShortDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function useStartLibraryExam({
  accessCode,
  sessionToken,
}: {
  accessCode?: string;
  sessionToken?: string;
}) {
  const plusStatus = useStudentPlusStatus({
    sessionToken,
    accessCode,
    enabled: Boolean(sessionToken || accessCode),
  });
  const openLink = useMutation({
    mutationFn: (libraryExamId: number) =>
      api.getOrCreateSelfServiceExamLink({
        libraryExamId,
      }),
    onSuccess: (res) => {
      window.location.assign(`/thi/${res.token}`);
    },
    onError: (err) => toast.fromError(err, "Chưa mở được bài làm"),
  });

  const startExam = (libraryExamId: number) => {
    const ps = plusStatus.data;
    if (
      ps &&
      ps.billingEnabled &&
      !ps.isPlus &&
      ps.quotasToday.selfExamsStarted >= ps.limits.freeExamsPerDay
    ) {
      openStudentPlusModal(
        `Hôm nay em đã dùng hết ${ps.limits.freeExamsPerDay} lượt làm đề tự luyện miễn phí. Nâng cấp Học Tốt Plus để làm đề không giới hạn, hoặc hẹn ngày mai làm tiếp miễn phí nhé!`,
      );
      return;
    }
    openLink.mutate(libraryExamId);
  };

  return { startExam, isStarting: openLink.isPending };
}

// =====================================================================
// MỤC 1: 🎯 HÔM NAY (Màn hình mặc định — không ô lọc, không tab con)
// =====================================================================
export function StudentTodayTab({
  accessCode,
  sessionToken,
  onOpenVideo,
  onGoClassroom,
  onEditCommitment,
}: {
  accessCode?: string;
  sessionToken?: string;
  onOpenVideo: (videoId: number) => void;
  onGoClassroom: () => void;
  onEditCommitment: () => void;
}) {
  const creds = {
    accessCode: accessCode || undefined,
    sessionToken: sessionToken || undefined,
  };
  const hubQuery = useQuery({
    queryKey: ["student-today-hub", accessCode ?? "", sessionToken ?? ""],
    queryFn: () => api.getStudentTodayHub(creds),
    enabled: Boolean(accessCode || sessionToken),
    retry: false,
  });
  const handbookQuery = useQuery({
    queryKey: ["today-formula-cards", accessCode ?? "", sessionToken ?? ""],
    queryFn: () => api.listFormulaHandbook(creds),
    enabled: Boolean(accessCode || sessionToken),
    retry: false,
    staleTime: 60_000,
  });

  const { startExam, isStarting } = useStartLibraryExam({ accessCode, sessionToken });
  const [blueprintOpen, setBlueprintOpen] = useState(false);
  const [examDateModalOpen, setExamDateModalOpen] = useState(false);
  const [formulaGateOpen, setFormulaGateOpen] = useState(false);
  const [formulaPreviewExpanded, setFormulaPreviewExpanded] = useState(false);
  const [formulaDoneToday, setFormulaDoneToday] = useState(() => {
    try {
      return window.localStorage.getItem(`ht-today-formula-done-${todayLocalKey()}`) === "1";
    } catch {
      return false;
    }
  });
  const [microDrillOpen, setMicroDrillOpen] = useState(false);
  const [microAnswers, setMicroAnswers] = useState<Record<number, string>>({});
  const [microSubmitted, setMicroSubmitted] = useState(false);

  const hub: StudentTodayHubResponse | undefined = hubQuery.data;

  // Ghép thẻ quizPromptTex + shuffledOptions cho 5–6 công thức hôm nay
  const todayDrillCards: PreExamFormulaDrillCard[] = useMemo(() => {
    if (!hub || !handbookQuery.data) return [];
    const bySlug = new Map(handbookQuery.data.cards.map((c) => [c.slug, c]));
    return hub.step1Formulas
      .map((f) => {
        const full = bySlug.get(f.slug);
        if (!full) return null;
        return {
          slug: full.slug,
          knowledgeCode: full.knowledgeCode,
          grade: full.grade,
          tier: full.tier,
          title: full.title,
          quizPromptTex: full.quizPromptTex,
          shuffledOptions: full.shuffledOptions,
        };
      })
      .filter((c): c is PreExamFormulaDrillCard => c !== null);
  }, [hub, handbookQuery.data]);

  const handleUrgentTaskClick = () => {
    const task = hub?.urgentClassTask;
    if (!task) return;
    if (task.kind === "video" && task.videoId) {
      onOpenVideo(task.videoId);
      return;
    }
    onGoClassroom();
  };

  const handleStartPrimaryExam = () => {
    const primary = hub?.step2PrimaryExam;
    if (!primary) return;
    if (primary.sourceKind === "generated" && primary.shareToken) {
      window.location.assign(`/thi/${primary.shareToken}`);
      return;
    }
    if (primary.sourceKind === "library") {
      startExam(primary.examId);
    }
  };

  if (hubQuery.isPending) {
    return <div className="loading">Đang dựng lộ trình hôm nay cho em…</div>;
  }
  if (hubQuery.error || !hub) {
    return (
      <section className="data-panel">
        <p className="error">{formatActionError(hubQuery.error)}</p>
        <button type="button" className="secondary" onClick={() => void hubQuery.refetch()}>
          Tải lại
        </button>
      </section>
    );
  }

  const s = hub.studentSummary;

  return (
    <div className="today-hub-stack">
      {/* Dải nhắc cam gọn nếu có bài thầy giao sắp hết hạn */}
      {hub.urgentClassTask ? (
        <div className="today-urgent-strip" role="status">
          <div className="today-urgent-copy">
            <b>📌 Thầy/cô giao: {hub.urgentClassTask.title}</b>
            {hub.urgentClassTask.dueOn ? (
              <span>Hạn {fmtShortDate(hub.urgentClassTask.dueOn)}</span>
            ) : null}
          </div>
          <button type="button" className="primary" onClick={handleUrgentTaskClick}>
            Làm ngay →
          </button>
        </div>
      ) : null}

      {/* Thẻ Mục tiêu 2 dòng + nút gửi cấu trúc bài thi động + Kế hoạch ôn */}
      <section className="today-goal-banner">
        <div className="today-goal-meta">
          <span className="today-grade-pill">
            Toán {s.grade}
            {s.schoolName ? ` · ${s.schoolName}` : ""}
          </span>
          {hub.phase === "sprint" ? (
            <span className="today-phase-pill sprint">🔥 Nước rút · còn {s.daysToExam} ngày</span>
          ) : hub.phase === "kttx" ? (
            <span className="today-phase-pill kttx">⏱ Cửa sổ KTTX 15p</span>
          ) : (
            <span className="today-phase-pill ahead">🚀 Đi trước lớp +1 tuần</span>
          )}
        </div>
        <h1 className="today-headline">{hub.aiBanner.headline}</h1>
        <p className="today-subline">{hub.aiBanner.subline}</p>
        <div className="today-goal-actions">
          <button
            type="button"
            className="secondary today-blueprint-btn"
            onClick={() => setBlueprintOpen(true)}
          >
            📸 {formatBlueprintActionLabel(s.upcomingExamKind, s.grade)}
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => setExamDateModalOpen(true)}
          >
            📅 Kế hoạch ôn{s.upcomingExamDate ? ` (${fmtShortDate(s.upcomingExamDate)})` : ""}
          </button>
          <button type="button" className="text-button" onClick={onEditCommitment}>
            Sửa vị trí bài trên lớp
          </button>
        </div>
      </section>

      <TodayTop3AdaptiveRadarV5
        accessCode={accessCode}
        sessionToken={sessionToken}
        onOpenCourseTask={(cid) => {
          try {
            const u = new URL(window.location.href);
            u.searchParams.set("classroomCourseId", String(cid));
            window.history.replaceState({}, "", u.pathname + u.search);
          } catch {}
          onGoClassroom();
        }}
      />

      {/* BƯỚC 1: Khởi động công thức hôm nay (90 giây) — W8-5: đồng bộ 1-1 tiêu đề, nút xem trước và danh sách */}
      {(() => {
        const step1FormulaCount = hub.step1Formulas.length;
        return (
      <section className="data-panel today-step-card">
        <div className="today-step-head">
          <div>
            <span className="today-step-kicker">BƯỚC 1 · 90 GIÂY</span>
            <h2>
              {step1FormulaCount > 0
                ? `⚡ Khởi động ${step1FormulaCount} công thức hôm nay`
                : "⚡ Khởi động công thức hôm nay"}
            </h2>
          </div>
          {formulaDoneToday && !formulaGateOpen ? (
            <span className="today-done-pill">✓ Đã thuộc công thức hôm nay</span>
          ) : null}
        </div>

        {formulaGateOpen ? (
          todayDrillCards.length > 0 ? (
            <PreExamFormulaGate
              cardsOverride={todayDrillCards}
              formulaGateMode="recommended"
              sessionToken={sessionToken}
              accessCode={accessCode}
              mode="self-practice"
              embedded
              onComplete={() => {
                setFormulaGateOpen(false);
                setFormulaDoneToday(true);
                try {
                  window.localStorage.setItem(`ht-today-formula-done-${todayLocalKey()}`, "1");
                } catch {
                  // ignore
                }
                toast.success("✓ Đã thuộc công thức hôm nay", "Chuyển sang Bước 2 làm bài luyện trúng đích nhé!");
              }}
              onSkip={() => setFormulaGateOpen(false)}
            />
          ) : (
            <p className="form-note">Đang chuẩn bị thẻ công thức…</p>
          )
        ) : formulaDoneToday ? (
          <div className="today-step-done-row">
            <span>Em đã hoàn thành khởi động công thức hôm nay rồi.</span>
            <button
              type="button"
              className="text-button"
              onClick={() => setFormulaGateOpen(true)}
              disabled={todayDrillCards.length === 0}
            >
              Khảo lại 90 giây
            </button>
          </div>
        ) : (
          <>
            <div className="row-actions" style={{ alignItems: "center", flexWrap: "wrap" }}>
              <button
                type="button"
                className="primary"
                disabled={todayDrillCards.length === 0}
                onClick={() => setFormulaGateOpen(true)}
              >
                ⚡ Bắt đầu khảo 90 giây →
              </button>
              {step1FormulaCount > 0 ? (
                <button
                  type="button"
                  className="text-button"
                  aria-expanded={formulaPreviewExpanded}
                  onClick={() => setFormulaPreviewExpanded((v) => !v)}
                >
                  {formulaPreviewExpanded ? "Ẩn danh sách công thức ▴" : `Xem trước ${step1FormulaCount} công thức ▾`}
                </button>
              ) : null}
            </div>
            {formulaPreviewExpanded ? (
              <div className="today-formula-preview-row" style={{ marginTop: 8 }}>
                {hub.step1Formulas.map((f) => {
                  const tm = formulaTierMeta(f.tier);
                  return (
                    <span key={f.slug} className="today-formula-chip">
                      <span className={`formula-tier-badge ${tm.className}`}>{tm.label}</span>
                      {f.title}
                    </span>
                  );
                })}
              </div>
            ) : null}
          </>
        )}
      </section>
        );
      })()}

      {/* BƯỚC 2: Bài luyện trúng đích */}
      <section className="data-panel today-step-card">
        <div className="today-step-head">
          <div>
            <span className="today-step-kicker">BƯỚC 2 · BÀI LUYỆN TRÚNG ĐÍCH</span>
            <h2>
              {hub.step2PastSchoolExam
                ? `Cặp đề ôn ${s.upcomingExamKind} Toán ${s.grade}`
                : "Bài luyện trọng tâm hôm nay"}
            </h2>
          </div>
        </div>

        <div className={hub.step2PastSchoolExam ? "today-exam-pair" : "today-exam-single"}>
          {hub.step2PastSchoolExam ? (
            <article className="today-exam-card past-school">
              <span className="today-exam-tag">🏛️ Đề chính thức năm ngoái trường/tỉnh em</span>
              <h3>{hub.step2PastSchoolExam.title}</h3>
              <p className="today-exam-meta">
                {[
                  hub.step2PastSchoolExam.school || hub.step2PastSchoolExam.province,
                  hub.step2PastSchoolExam.schoolYear,
                  `${hub.step2PastSchoolExam.questionCount} câu`,
                  hub.step2PastSchoolExam.difficultyLabel,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <button
                type="button"
                className="secondary"
                disabled={isStarting}
                onClick={() => startExam(hub.step2PastSchoolExam!.libraryExamId)}
              >
                {isStarting ? "Đang mở đề…" : "Làm đề năm ngoái →"}
              </button>
            </article>
          ) : null}

          {hub.step2PrimaryExam ? (
            <article className="today-exam-card primary-target">
              <span className="today-exam-tag">
                {hub.step2PrimaryExam.generatedPersonal
                  ? "🎯 Đề ôn năm nay vừa sức em (tự ghép theo cấu trúc trường)"
                  : "🎯 Đề ôn năm nay vừa sức em"}
              </span>
              <h3>{hub.step2PrimaryExam.title}</h3>
              <p className="today-exam-meta">
                {hub.step2PrimaryExam.questionCount} câu · {hub.step2PrimaryExam.durationMinutes} phút ·{" "}
                {hub.step2PrimaryExam.difficultyLabel}
              </p>
              <p className="today-exam-sub">{hub.step2PrimaryExam.subtitle}</p>
              <button
                type="button"
                className="primary"
                disabled={isStarting}
                onClick={handleStartPrimaryExam}
              >
                {isStarting ? "Đang mở bài…" : "Bắt đầu làm bài →"}
              </button>
            </article>
          ) : (
            <p className="form-note">
              Chưa có đề luyện phù hợp trong kho — em có thể vào mục Ôn tập để chọn bài theo chương nhé.
            </p>
          )}
        </div>

        {/* Nút gọn 3 phút gỡ nhanh 4 câu bẫy hay sai */}
        {hub.microDrill3Min.questions.length > 0 ? (
          <div className="today-micro-wrap">
            <button
              type="button"
              className="today-micro-trigger"
              aria-expanded={microDrillOpen}
              onClick={() => setMicroDrillOpen((v) => !v)}
            >
              <span>⚡ Chỉ có 3 phút: Gỡ nhanh {hub.microDrill3Min.questions.length} câu bẫy hay sai</span>
              <strong>{microDrillOpen ? "Thu gọn ▴" : "Mở ngay ▾"}</strong>
            </button>

            {microDrillOpen ? (
              <div className="today-micro-body">
                <div className="row-actions" style={{ justifyContent: "space-between", alignItems: "center" }}>
                  <p className="form-note" style={{ margin: 0 }}>{hub.microDrill3Min.reason}</p>
                  <CasioOpenButton compact />
                </div>
                {hub.microDrill3Min.questions.map((q, idx) => (
                  <article key={q.bankQuestionId} className="today-micro-q">
                    <header>
                      <b>Câu {idx + 1}</b>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <small>
                          {q.lesson} · Mức {q.level}
                        </small>
                        <ShareFrameButton
                          type="cau-hoi"
                          questionId={q.bankQuestionId}
                          title={`Câu ${idx + 1} · ${q.lesson}`}
                          subtitle={q.lesson}
                          stemTex={q.promptTex}
                          compact
                        />
                      </div>
                    </header>
                    <MathText>{q.promptTex}</MathText>
                    {q.questionType === "multiple_choice" && q.options.length > 0 ? (
                      <div className="today-micro-opts">
                        {q.options.map((opt, oIdx) => {
                          const selected = microAnswers[q.bankQuestionId] === String(oIdx);
                          return (
                            <button
                              key={oIdx}
                              type="button"
                              className={selected ? "active" : ""}
                              onClick={() =>
                                setMicroAnswers((prev) => ({
                                  ...prev,
                                  [q.bankQuestionId]: String(oIdx),
                                }))
                              }
                            >
                              <b>{OPTION_LETTERS[oIdx]}.</b> <MathText>{opt}</MathText>
                            </button>
                          );
                        })}
                      </div>
                    ) : q.questionType === "true_false" && q.options.length > 0 ? (
                      <div className="today-micro-tf">
                        {q.options.map((st, sIdx) => {
                          const cur = (microAnswers[q.bankQuestionId] ?? ",,,").split(",");
                          return (
                            <div key={sIdx} className="today-micro-tf-row">
                              <span>
                                <b>{STATEMENT_LETTERS[sIdx]})</b> <MathText>{st}</MathText>
                              </span>
                              <div className="today-micro-tf-btns">
                                {(["Đ", "S"] as const).map((pick) => (
                                  <button
                                    key={pick}
                                    type="button"
                                    className={cur[sIdx] === pick ? "active" : ""}
                                    onClick={() => {
                                      const next = (microAnswers[q.bankQuestionId] ?? ",,,").split(",");
                                      next[sIdx] = pick;
                                      setMicroAnswers((prev) => ({
                                        ...prev,
                                        [q.bankQuestionId]: next.join(","),
                                      }));
                                    }}
                                  >
                                    {pick === "Đ" ? "Đúng" : "Sai"}
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <input
                        value={microAnswers[q.bankQuestionId] ?? ""}
                        onChange={(e) =>
                          setMicroAnswers((prev) => ({
                            ...prev,
                            [q.bankQuestionId]: e.target.value,
                          }))
                        }
                        placeholder="Nhập nhanh đáp số…"
                      />
                    )}
                    {microSubmitted ? (
                      <>
                        <SolutionStepTutor
                          targetKind="bank"
                          targetId={q.bankQuestionId}
                          level={3}
                          accessCode={accessCode}
                          sessionToken={sessionToken}
                        />
                        <div className="feedback-inline-row">
                          <StudentFeedbackButton
                            targetKind="bank_question"
                            targetId={q.bankQuestionId}
                            contextLabel={`Câu #${q.bankQuestionId} · ${q.lesson}`}
                            accessCode={accessCode}
                            sessionToken={sessionToken}
                          />
                        </div>
                      </>
                    ) : null}
                  </article>
                ))}
                <div className="row-actions">
                  {!microSubmitted ? (
                    <button
                      type="button"
                      className="primary"
                      onClick={() => {
                        setMicroSubmitted(true);
                        toast.success(
                          "Đã ghi nhận 4 câu khởi động",
                          "Bấm Trợ giảng Hỏi sâu ở câu em còn phân vân để gỡ ngay nhé.",
                        );
                      }}
                    >
                      Kiểm tra &amp; Mở trợ giảng gỡ lỗi
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => {
                        setMicroAnswers({});
                        setMicroSubmitted(false);
                      }}
                    >
                      Làm lại 4 câu này
                    </button>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      <BlueprintCaptureModal
        open={blueprintOpen}
        onClose={() => setBlueprintOpen(false)}
        accessCode={accessCode}
        sessionToken={sessionToken}
        defaultExamKind={
          (s.upcomingExamKind as "GK1" | "HK1" | "GK2" | "HK2") || undefined
        }
        defaultExamDate={s.upcomingExamDate}
      />
      <StudentExamDateModal
        open={examDateModalOpen}
        mandatory={false}
        grade={s.grade}
        schoolName={s.schoolName}
        initialExamKind={s.upcomingExamKind}
        initialExamDate={s.upcomingExamDate}
        accessCode={accessCode}
        sessionToken={sessionToken}
        onDone={() => setExamDateModalOpen(false)}
        onClose={() => setExamDateModalOpen(false)}
      />
    </div>
  );
}

// =====================================================================
// MỤC 2: 🏫 TRÊN LỚP (Tự thích ứng theo trạng thái — 0 tab con)
// =====================================================================
export function StudentClassroomTab({
  accessCode,
  sessionToken,
  data,
  missions,
  courses,
  enrolledIds,
  enrolled,
  onOpenCourse,
  onOpenVideo,
  forceShowAddCode = false,
  onCloseAddCode,
}: {
  accessCode?: string;
  sessionToken?: string;
  data: DashboardData;
  missions?: MissionsData;
  courses: CourseItem[];
  enrolledIds: Set<number>;
  enrolled: boolean;
  onOpenCourse: (courseId: number, lessonId?: number, mode?: "study" | "trial" | "checkout") => void;
  onOpenVideo: (videoId: number) => void;
  forceShowAddCode?: boolean;
  onCloseAddCode?: () => void;
}) {
  const queryClient = useQueryClient();
  const creds = {
    accessCode: accessCode || undefined,
    sessionToken: sessionToken || undefined,
  };
  const myClasses = useQuery({
    queryKey: ["my-classes", accessCode ?? "", sessionToken ?? ""],
    queryFn: () => api.listMyClasses(creds),
    enabled: Boolean(accessCode || sessionToken),
    retry: false,
  });
  const announcements = useQuery({
    queryKey: ["my-announcements", sessionToken ?? accessCode ?? ""],
    queryFn: () => api.listMyAnnouncements(creds),
    enabled: Boolean(accessCode || sessionToken),
    retry: false,
  });

  const approvedClasses = (myClasses.data?.classes ?? []).filter((c) => c.status === "approved");
  const pendingClasses = (myClasses.data?.classes ?? []).filter((c) => c.status === "pending");
  const isInClass = enrolled || approvedClasses.length > 0 || enrolledIds.size > 0;

  const [showAddCode, setShowAddCode] = useState(Boolean(forceShowAddCode));
  useEffect(() => {
    if (forceShowAddCode) setShowAddCode(true);
  }, [forceShowAddCode]);
  const [magicWelcome, setMagicWelcome] = useState<{
    courseId: number;
    courseTitle: string;
    orderCode: string;
    classCode?: string;
    studentName: string;
    studentEmail: string;
    hasPassword: boolean;
  } | null>(() => {
    try {
      const raw = window.sessionStorage.getItem("hghd_magic_classroom_welcome_v511");
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  });
  const [firstTimePwd, setFirstTimePwd] = useState("");
  const [pwdSavedDone, setPwdSavedDone] = useState(false);

  const saveFirstTimePassword = useMutation({
    mutationFn: () =>
      api.setStudentPassword({
        sessionToken: sessionToken || undefined,
        accessCode: accessCode || undefined,
        newPassword: firstTimePwd,
      }),
    onSuccess: () => {
      setPwdSavedDone(true);
      setFirstTimePwd("");
      if (magicWelcome) {
        const updated = { ...magicWelcome, hasPassword: true };
        setMagicWelcome(updated);
        try {
          window.sessionStorage.setItem("hghd_magic_classroom_welcome_v511", JSON.stringify(updated));
        } catch {}
      }
      toast.success("Đã tạo mật khẩu thành công!", "Từ lần sau em có thể đăng nhập bằng Email và mật khẩu này trên mọi thiết bị.");
    },
    onError: (err) => toast.fromError(err, "Chưa lưu được mật khẩu"),
  });

  useEffect(() => {
    try {
      window.sessionStorage.removeItem("hghd_magic_login_hint_v511");
      const params = new URLSearchParams(window.location.search);
      const magicCid = Number(params.get("classroomCourseId") ?? 0);
      if (magicCid > 0) {
        params.delete("classroomCourseId");
        const qs = params.toString();
        window.history.replaceState({}, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
        const matched = courses.find((c) => c.id === magicCid);
        if (!magicWelcome) {
          setMagicWelcome({
            courseId: magicCid,
            courseTitle: matched?.title ?? `Khóa học đã mở #${magicCid}`,
            orderCode: params.get("order")?.toUpperCase() ?? "",
            studentName: (data.profile as any)?.name ?? "em",
            studentEmail: (data.profile as any)?.email ?? "",
            hasPassword: true,
          });
        }
      }
    } catch {}
  }, []);
  const closeAddCodeBox = () => {
    setShowAddCode(false);
    onCloseAddCode?.();
  };
  const [classCode, setClassCode] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get("join")?.toUpperCase() ?? "";
    } catch {
      return "";
    }
  });
  const [lookedUp, setLookedUp] = useState(false);
  const [activationCode, setActivationCode] = useState("");
  const [activationCourseId, setActivationCourseId] = useState<number>(courses[0]?.id ?? 0);
  const [quickCheckoutTarget, setQuickCheckoutTarget] = useState<V34CheckoutTarget | null>(null);
  useEffect(() => {
    if (!quickCheckoutTarget) return;
    const onPop = () => {
      const cur = readHistoryDetail();
      if (!cur || cur.kind !== "student-checkout-modal") {
        setQuickCheckoutTarget(null);
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [quickCheckoutTarget]);

  useEffect(() => {
    if (!activationCourseId && courses[0]?.id) setActivationCourseId(courses[0].id);
  }, [activationCourseId, courses]);

  const lookupClass = useMutation({
    mutationFn: (code: string) => api.getClassByCode({ classCode: code }),
    onSuccess: () => setLookedUp(true),
    onError: () => setLookedUp(true),
  });
  const joinClass = useMutation({
    mutationFn: () => api.requestClassJoin({ classCode: classCode.trim().toUpperCase(), ...creds }),
    onSuccess: async (res) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["my-classes"] }),
        queryClient.invalidateQueries({ queryKey: ["student-dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["student-dashboard-session"] }),
      ]);
      setClassCode("");
      setLookedUp(false);
      closeAddCodeBox();
      toast.success(
        res.status === "approved" ? `Đã vào lớp “${res.courseTitle}”` : `Đã gửi yêu cầu vào lớp “${res.courseTitle}”`,
        res.status === "approved"
          ? `Giáo viên: ${res.teacherName}.`
          : `Thầy/cô ${res.teacherName} duyệt xong lớp sẽ hiện tại đây.`,
      );
    },
    onError: (err) => toast.fromError(err, "Không xin vào lớp được"),
  });

  const redeemCode = useMutation({
    mutationFn: () =>
      api.redeemActivationCode({
        courseId: activationCourseId,
        code: activationCode.trim(),
        ...creds,
      }),
    onSuccess: async (res) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["my-enrollments"] }),
        queryClient.invalidateQueries({ queryKey: ["student-dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["student-dashboard-session"] }),
      ]);
      setActivationCode("");
      closeAddCodeBox();
      toast.success("Đã mở khóa học!", `“${res.courseTitle}” đã sẵn sàng trong mục Trên lớp.`);
    },
    onError: (err) => toast.fromError(err, "Mã kích hoạt chưa hợp lệ"),
  });

  const foundClass = lookupClass.data?.found ? lookupClass.data.course : null;

  const joinCard = (
    <section className="data-panel classroom-join-card">
      <div className="panel-head">
        <div>
          <h2>🏫 Nhập mã lớp hoặc mã kích hoạt khóa học</h2>
          <span>Nhận mã lớp 6 ký tự từ thầy/cô để xem bài giảng, bài giao và điểm chấm riêng của lớp.</span>
        </div>
        {isInClass ? (
          <button type="button" className="text-button" onClick={closeAddCodeBox}>
            Đóng
          </button>
        ) : null}
      </div>

      <form
        className="join-class-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const cleaned = classCode.trim().toUpperCase();
          if (cleaned.length < 6) return;
          if (cleaned.length === 6 && !cleaned.startsWith("HT")) {
            lookupClass.mutate(cleaned);
            return;
          }
          try {
            const resp = await fetch("/api/trpc/claimPaidOrderByBackupCodeV4", {
              method: "POST",
              headers: {
                "content-type": "application/json",
                ...(sessionToken ? { "x-student-session": sessionToken } : {}),
              },
              body: JSON.stringify({
                orderCode: cleaned,
                accessCode: accessCode || undefined,
                sessionToken: sessionToken || undefined,
              }),
            });
            const payload = await resp.json().catch(() => null);
            const okTitle = payload?.result?.data?.courseTitle || payload?.courseTitle;
            if (resp.ok && okTitle) {
              setClassCode("");
              closeAddCodeBox();
              await invalidateAllEnrollmentAndClassroomQueriesV43(queryClient);
              window.dispatchEvent(new CustomEvent("ht-v4-lobby-refresh"));
              toast.success("Đã mở khóa vào Sảnh Trên lớp!", `Gói "${okTitle}" đã sẵn sàng để em vào học.`);
              return;
            }
          } catch {}
          if (cleaned.length === 6) {
            lookupClass.mutate(cleaned);
          } else {
            toast.error("Mã chưa khớp", "Hãy kiểm tra lại Mã lớp 6 ký tự hoặc Mã vào lớp HT... trong Email biên lai nhé.");
          }
        }}
      >
        <label className="field">
          <span>Mã lớp (6 ký tự) hoặc Mã vào lớp trong Email (HT...)</span>
          <input
            value={classCode}
            onChange={(e) => {
              setClassCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 22));
              setLookedUp(false);
            }}
            minLength={6}
            maxLength={22}
            placeholder="Ví dụ: K7M2QX hoặc HTHGRYXF6M"
          />
        </label>
        <button
          type="submit"
          className="primary"
          disabled={lookupClass.isPending || classCode.trim().length < 6}
        >
          {lookupClass.isPending ? "Đang kiểm tra…" : "Vào lớp / Mở khóa"}
        </button>
      </form>

      {lookedUp && !foundClass ? (
        <p className="error">Không tìm thấy lớp với mã này — kiểm tra lại 6 ký tự thầy/cô gửi nhé.</p>
      ) : null}
      {foundClass ? (
        <div className="join-class-found">
          <div>
            <b>{typeof foundClass.title === "string" && (foundClass.title.includes("$") || foundClass.title.includes("\\")) ? <MathText>{foundClass.title}</MathText> : foundClass.title}</b>
            <small>
              {foundClass.grade} · Giáo viên: {foundClass.teacherName}
            </small>
          </div>
          <button
            type="button"
            className="primary"
            disabled={joinClass.isPending}
            onClick={() => joinClass.mutate()}
          >
            {joinClass.isPending ? "Đang gửi…" : "Xin vào lớp này"}
          </button>
        </div>
      ) : null}

      {courses.length > 0 ? (
        <details className="classroom-activation-details">
          <summary>Có mã kích hoạt khóa học (HT-XXXXXX-XXXXXX)?</summary>
          <form
            className="classroom-activation-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (activationCode.trim().length >= 6 && activationCourseId) redeemCode.mutate();
            }}
          >
            <select
              value={activationCourseId}
              onChange={(e) => setActivationCourseId(Number(e.target.value))}
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ({c.grade})
                </option>
              ))}
            </select>
            <input
              value={activationCode}
              onChange={(e) => setActivationCode(e.target.value.toUpperCase())}
              placeholder="HT-XXXXXX-XXXXXX"
            />
            <button
              type="submit"
              className="secondary"
              disabled={redeemCode.isPending || activationCode.trim().length < 6}
            >
              {redeemCode.isPending ? "Đang kiểm tra…" : "Mở khóa"}
            </button>
          </form>
        </details>
      ) : null}

      {pendingClasses.length > 0 ? (
        <div className="classroom-pending-note">
          Đang chờ giáo viên duyệt: {pendingClasses.map((c) => c.title).join(", ")}
        </div>
      ) : null}
    </section>
  );

  // Chưa vào lớp nào: CHỈ hiện đúng 1 thẻ sạch sẽ nhập mã lớp / mã kích hoạt
  const dismissMagicWelcome = () => {
    setMagicWelcome(null);
    try {
      window.sessionStorage.removeItem("hghd_magic_classroom_welcome_v511");
    } catch {}
  };

  const welcomeBannerV511 = magicWelcome ? (
    <section
      className="data-panel"
      role="status"
      style={{
        border: "2px solid #059669",
        background: "linear-gradient(135deg, #ecfdf5 0%, #eff6ff 100%)",
        borderRadius: 16,
        padding: "16px 18px",
        display: "grid",
        gap: 12,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <div style={{ display: "grid", gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 900, color: "#047857", letterSpacing: "0.04em" }}>
            ✅ ĐÃ MỞ KHÓA TỰ ĐỘNG VÀO SẢNH TRÊN LỚP
          </span>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 900, color: "#0f172a" }}>
            Chào {magicWelcome.studentName || "em"}, gói “{magicWelcome.courseTitle}” đã sẵn sàng!
          </h2>
          <div style={{ fontSize: 13.5, color: "#334155" }}>
            Tài khoản đang học: <b>{magicWelcome.studentEmail || (data.profile as any)?.email || "Đã đăng nhập"}</b>
            {magicWelcome.orderCode ? (
              <>
                {" "}· Mã vào lớp / Mã đơn: <code style={{ fontWeight: 800, color: "#1d4ed8" }}>{magicWelcome.orderCode}</code>
              </>
            ) : null}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {magicWelcome.courseId > 0 ? (
            <button
              type="button"
              className="primary"
              onClick={() => onOpenCourse(magicWelcome.courseId, undefined, "study")}
            >
              ▶ Vào Phòng Học Bài 1 Ngay
            </button>
          ) : null}
          <button type="button" className="secondary" onClick={dismissMagicWelcome}>
            Đóng thông báo
          </button>
        </div>
      </div>

      {!magicWelcome.hasPassword && !pwdSavedDone && sessionToken ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (firstTimePwd.length >= 8) saveFirstTimePassword.mutate();
          }}
          style={{
            background: "#ffffff",
            border: "1px solid #93c5fd",
            borderRadius: 12,
            padding: "12px 14px",
            display: "grid",
            gap: 8,
          }}
        >
          <div style={{ fontSize: 13.5, color: "#1e3a8a", lineHeight: 1.5 }}>
            <b>🔒 Đặt mật khẩu cho tài khoản {magicWelcome.studentEmail} (khuyên dùng):</b> Vì Gmail này chưa từng đăng ký trước khi thanh toán, hệ thống đã tạo sẵn tài khoản cho em. Em hãy đặt mật khẩu bên dưới để lần sau đăng nhập dễ dàng trên điện thoại hoặc máy tính khác:
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <input
              type="password"
              value={firstTimePwd}
              onChange={(e) => setFirstTimePwd(e.target.value)}
              minLength={8}
              placeholder="Nhập mật khẩu muốn đặt (tối thiểu 8 ký tự)"
              style={{ flex: "1 1 240px" }}
            />
            <button
              type="submit"
              className="primary"
              disabled={saveFirstTimePassword.isPending || firstTimePwd.length < 8}
            >
              {saveFirstTimePassword.isPending ? "Đang lưu…" : "Lưu mật khẩu"}
            </button>
          </div>
        </form>
      ) : null}
    </section>
  ) : null;

  const lobbyElementV4 = (
    <>
      {welcomeBannerV511}
      <TwoZoneClassroomLobbyV4
        accessCode={accessCode}
        sessionToken={sessionToken}
        studentGrade={data.profile?.grade}
        enrolledCourseIds={Array.from(enrolledIds)}
        isNativeShell={isNativeApp()}
        onOpenCourseStudy={(cid) => onOpenCourse(cid, undefined, "study")}
        onOpenCourseTrialLesson1={(cid) => onOpenCourse(cid, undefined, "trial")}
        onOpenCourseCheckout={(cid, cardMeta) => {
          if (isNativeApp()) {
            onOpenCourse(cid, undefined, "trial");
            return;
          }
          const matchedCourse = courses.find((x) => x.id === cid);
          const price = Number(cardMeta?.returningPriceVnd ?? cardMeta?.priceVnd ?? matchedCourse?.priceVnd ?? 0);
          const gradeDigits = String(data.profile?.grade || cardMeta?.grade || matchedCourse?.grade || "12").match(/10|11|12/)?.[0] ?? "12";
          if (price > 0) {
            pushHistoryDetail({ kind: "student-checkout-modal", id: cid });
            const rawDuoPrice = Number(cardMeta?.duoPriceVnd ?? 0);
            const isSoloDuoEligible = Boolean(cardMeta?.duoAvailable && rawDuoPrice > 0);
            setQuickCheckoutTarget({
              targetKind: "course",
              targetId: cid,
              title: String(cardMeta?.title ?? matchedCourse?.title ?? `Khóa học #${cid}`),
              tier: "advanced",
              orderPurpose: "new_purchase",
              duoAvailable: isSoloDuoEligible,
              basePriceVnd: price,
              duoPriceVnd: isSoloDuoEligible ? rawDuoPrice : 0,
              gradeHint: gradeDigits,
            });
          } else {
            onOpenCourse(cid, undefined, "checkout");
          }
        }}
        onBackupOrderClaimed={() => {
          void invalidateAllEnrollmentAndClassroomQueriesV43(queryClient);
        }}
      />
      {quickCheckoutTarget ? (
        <ShowroomQuickCheckoutModalV34
          target={quickCheckoutTarget}
          preferInlineQr
          accessCode={accessCode}
          sessionToken={sessionToken}
          onClose={() => {
            const cid = quickCheckoutTarget.targetId;
            if (!closeHistoryDetail({ kind: "student-checkout-modal", id: cid })) {
              setQuickCheckoutTarget(null);
            }
          }}
          onUnlocked={async (_tok, unlockedCid) => {
            const destCid = unlockedCid || quickCheckoutTarget.targetId;
            setQuickCheckoutTarget(null);
            await invalidateAllEnrollmentAndClassroomQueriesV43(queryClient, undefined, destCid);
            onOpenCourse(destCid, undefined, "study");
          }}
        />
      ) : null}
    </>
  );

  if (!isInClass) {
    return (
      <div className="classroom-stack">
        {lobbyElementV4}
        {joinCard}
      </div>
    );
  }

  const classAnnouncements = announcements.data?.announcements ?? [];
  const pendingTasks = (missions?.tasks ?? []).filter((t) => t.status === "pending");
  const myCourses = courses.filter(
    (c) => enrolledIds.has(c.id) || approvedClasses.some((cls) => cls.courseId === c.id),
  );
  const recentScores = [...data.scores]
    .sort((a, b) => b.takenOn.localeCompare(a.takenOn))
    .slice(0, 3);

  return (
    <div className="classroom-stack">
      <header className="classroom-topbar">
        <div>
          <h1>🏫 Trên lớp của em</h1>
          <p className="form-note">
            {approvedClasses.length > 0
              ? approvedClasses.map((c) => `${c.title} (${c.teacherName})`).join(" · ")
              : `${myCourses.length} khóa học đã mở`}
          </p>
        </div>
        <button
          type="button"
          className={`${showAddCode ? "primary" : "secondary"} classroom-add-code-btn`}
          aria-pressed={showAddCode}
          onClick={() => {
            if (showAddCode) closeAddCodeBox();
            else setShowAddCode(true);
          }}
        >
          + Mã lớp
        </button>
      </header>

      {showAddCode ? joinCard : null}
      {lobbyElementV4}

      {/* 1) Thông báo mới của thầy/cô (không có thì ẩn hẳn) */}
      {classAnnouncements.length > 0 ? (
        <section className="data-panel classroom-block">
          <div className="panel-head">
            <h2>📣 Thông báo mới của thầy/cô</h2>
            <span>{classAnnouncements.length} thông báo</span>
          </div>
          <div className="classroom-list">
            {classAnnouncements.slice(0, 4).map((a) => (
              <article key={a.id} className="classroom-row">
                <div>
                  <b>{typeof a.title === "string" && (a.title.includes("$") || a.title.includes("\\")) ? <MathText>{a.title}</MathText> : a.title}</b>
                  <p>{a.body}</p>
                  <small>{typeof a.courseTitle === "string" && (a.courseTitle.includes("$") || a.courseTitle.includes("\\")) ? <MathText>{a.courseTitle}</MathText> : a.courseTitle}</small>
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {/* 2) Bài thầy/cô giao chưa nộp */}
      <section className="data-panel classroom-block">
        <div className="panel-head">
          <h2>📝 Bài thầy/cô giao chưa nộp</h2>
          <span>{pendingTasks.length} bài</span>
        </div>
        {pendingTasks.length > 0 ? (
          <div className="classroom-list">
            {pendingTasks.map((t) => (
              <article key={t.assignmentId} className="classroom-row">
                <div>
                  <b>{typeof t.title === "string" && (t.title.includes("$") || t.title.includes("\\")) ? <MathText>{t.title}</MathText> : t.title}</b>
                  <small>
                    {t.targetLabel}
                    {t.dueOn ? ` · Hạn ${fmtShortDate(t.dueOn)}` : ""}
                  </small>
                  {t.instructions ? <p>{t.instructions}</p> : null}
                </div>
                {t.kind === "video" && t.videoId ? (
                  <button
                    type="button"
                    className="primary"
                    onClick={() => onOpenVideo(t.videoId!)}
                  >
                    Xem video →
                  </button>
                ) : t.kind === "lesson_quiz" && t.courseId ? (
                  <button
                    type="button"
                    className="primary"
                    onClick={() => onOpenCourse(t.courseId!, t.lessonId ?? undefined)}
                  >
                    Làm bài →
                  </button>
                ) : t.kind === "exam" && t.examId ? (
                  <button
                    type="button"
                    className="primary"
                    onClick={() => toast.info("Đề lớp giao", "Mở link thi thầy/cô gửi hoặc vào bài giảng của lớp để làm ngay nhé.")}
                  >
                    Mở đề →
                  </button>
                ) : null}
              </article>
            ))}
          </div>
        ) : (
          <p className="form-note">Tuyệt vời — em không còn bài thầy/cô giao nào chưa nộp!</p>
        )}
      </section>

      {/* Đã hợp nhất toàn bộ Phòng học đã mở lên Vùng 1 của TwoZoneClassroomLobbyV4 ở ngay đầu thẻ Trên lớp (0 nhân đôi danh sách khóa) */}

      {/* 4) 3 bài vừa chấm gần nhất (xem điểm & lời phê Tự luận) */}
      {recentScores.length > 0 ? (
        <section className="data-panel classroom-block">
          <div className="panel-head">
            <h2>✅ 3 bài vừa chấm gần nhất</h2>
            <span>Điểm &amp; nhận xét</span>
          </div>
          <div className="classroom-list">
            {recentScores.map((sc) => (
              <article key={`${sc.source}-${sc.id}`} className="classroom-row">
                <div>
                  <b>{sc.testName}</b>
                  <small>
                    {sc.source} · {fmtShortDate(sc.takenOn)}
                    {sc.weakTopic ? ` · Cần ôn: ${sc.weakTopic}` : ""}
                  </small>
                </div>
                <strong className="classroom-score-pill">
                  {String(sc.score).replace(".", ",")}/{String(sc.maxScore).replace(".", ",")}
                </strong>
              </article>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

// =====================================================================
// MỤC 3: 📘 ÔN TẬP (Đúng khối em — 1 ô tìm kiếm duy nhất, 0 tab con)
// =====================================================================
function InlineChunkPractice({
  libraryExamId,
  examTitle,
  accessCode,
  sessionToken,
  onClose,
}: {
  libraryExamId: number;
  examTitle: string;
  accessCode?: string;
  sessionToken?: string;
  onClose: () => void;
}) {
  const creds = {
    accessCode: accessCode || undefined,
    sessionToken: sessionToken || undefined,
  };
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [startedAt] = useState(() => Date.now());
  const chunkQuery = useQuery({
    queryKey: ["inline-chunk-5", libraryExamId, accessCode ?? "", sessionToken ?? ""],
    queryFn: () => api.adaptiveOutlineChunk({ ...creds, libraryExamId, size: 5 }),
    retry: false,
  });
  const submitMutation = useMutation({
    mutationFn: () => {
      const qs = chunkQuery.data?.questions ?? [];
      const perMs = qs.length ? Math.floor((Date.now() - startedAt) / qs.length) : 0;
      return api.adaptiveSubmitOutlineChunk({
        ...creds,
        libraryExamId,
        chunkSize: 5,
        answers: qs.map((q) => ({
          questionId: q.id,
          value: answers[q.id] ?? "",
          timeSpentMs: perMs,
        })),
      });
    },
    onError: (err) => toast.fromError(err, "Chưa nộp được chặng 5 câu"),
  });

  const resultById = new Map((submitMutation.data?.results ?? []).map((r) => [r.questionId, r]));

  return (
    <section className="data-panel inline-chunk-panel">
      <div className="panel-head">
        <div>
          <h2>⚡ Chặng 5 câu · {examTitle}</h2>
          <span>Luyện nhanh 5 câu sát chương, chấm điểm và giải thích ngay.</span>
        </div>
        <button type="button" className="secondary" onClick={onClose}>
          ← Quay lại Ôn tập
        </button>
      </div>
      {chunkQuery.isPending ? (
        <div className="loading">Đang cắt chặng 5 câu…</div>
      ) : chunkQuery.error || !chunkQuery.data ? (
        <p className="error">{formatActionError(chunkQuery.error)}</p>
      ) : (
        <div className="inline-chunk-list">
          {chunkQuery.data.questions.map((q, idx) => {
            const item = resultById.get(q.id);
            const picks = (answers[q.id] ?? ",,,").split(",");
            return (
              <article key={q.id} className="library-question">
                <header>
                  <b>Câu {idx + 1}</b>
                  <span className="library-chip">Mức {q.level}</span>
                  {item ? (
                    <span className={`library-chip ${item.correct ? "ok" : "warn"}`}>
                      {item.correct ? "Đúng" : "Chưa đúng"}
                    </span>
                  ) : null}
                  <ShareFrameButton
                    type="cau-hoi"
                    questionId={q.id}
                    title={`Câu ${idx + 1}`}
                    stemTex={q.promptTex}
                    compact
                  />
                </header>
                {q.sharedStemTex ? <MathText>{q.sharedStemTex}</MathText> : null}
                <MathText>{q.promptTex}</MathText>
                {q.questionType === "multiple_choice" ? (
                  <div className="library-options">
                    {q.options.map((opt, oIdx) => (
                      <label key={oIdx}>
                        <input
                          type="radio"
                          name={`rev-chunk-${q.id}`}
                          disabled={Boolean(submitMutation.data)}
                          checked={answers[q.id] === String(oIdx)}
                          onChange={() =>
                            setAnswers((prev) => ({ ...prev, [q.id]: String(oIdx) }))
                          }
                        />
                        <b>{OPTION_LETTERS[oIdx]}.</b> <MathText>{opt}</MathText>
                      </label>
                    ))}
                  </div>
                ) : q.questionType === "true_false" ? (
                  <div className="library-options">
                    {q.options.map((st, sIdx) => (
                      <div key={sIdx}>
                        <b>{STATEMENT_LETTERS[sIdx]})</b> <MathText>{st}</MathText>
                        {(["Đ", "S"] as const).map((pick) => (
                          <button
                            key={pick}
                            type="button"
                            disabled={Boolean(submitMutation.data)}
                            className={picks[sIdx] === pick ? "primary" : "secondary"}
                            onClick={() =>
                              setAnswers((prev) => {
                                const next = (prev[q.id] ?? ",,,").split(",");
                                next[sIdx] = pick;
                                return { ...prev, [q.id]: next.join(",") };
                              })
                            }
                          >
                            {pick === "Đ" ? "Đúng" : "Sai"}
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                ) : (
                  <input
                    disabled={Boolean(submitMutation.data)}
                    value={answers[q.id] ?? ""}
                    onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                    placeholder="Nhập đáp án…"
                  />
                )}
                {item?.answerTex ? (
                  <p className="library-answer">
                    <b>Đáp án:</b> <MathText>{item.answerTex}</MathText>
                  </p>
                ) : null}
                {item?.explanationTex ? (
                  <div className="library-explanation">
                    <b>Lời giải:</b>
                    <MathText>{item.explanationTex}</MathText>
                    <SolutionStepTutor
                      targetKind="library"
                      targetId={q.id}
                      explanationTex={item.explanationTex}
                      level={q.level}
                      accessCode={accessCode}
                      sessionToken={sessionToken}
                    />
                    <div className="feedback-inline-row">
                      <StudentFeedbackButton
                        targetKind="library_question"
                        targetId={q.id}
                        contextLabel={`Câu #${q.id} · ${examTitle}`}
                        accessCode={accessCode}
                        sessionToken={sessionToken}
                      />
                    </div>
                  </div>
                ) : null}
              </article>
            );
          })}
          {!submitMutation.data ? (
            <button
              type="button"
              className="primary"
              disabled={submitMutation.isPending}
              onClick={() => submitMutation.mutate()}
            >
              {submitMutation.isPending ? "Đang chấm…" : "Nộp chặng 5 câu"}
            </button>
          ) : (
            <div className="today-step-done-row">
              <b>
                Em đúng {submitMutation.data.correctCount}/{submitMutation.data.totalCount} câu chặng này!
              </b>
              <button type="button" className="secondary" onClick={onClose}>
                Quay lại danh sách chương
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export function StudentReviewTab({
  accessCode,
  sessionToken,
  currentAlgebraCode,
  currentGeometryCode,
  initialVideoId,
  onClearInitialVideo,
}: {
  accessCode?: string;
  sessionToken?: string;
  currentAlgebraCode?: string;
  currentGeometryCode?: string;
  initialVideoId?: number | null;
  onClearInitialVideo?: () => void;
}) {
  const queryClient = useQueryClient();
  const creds = {
    accessCode: accessCode || undefined,
    sessionToken: sessionToken || undefined,
  };
  const hubQuery = useQuery({
    queryKey: ["student-review-hub", accessCode ?? "", sessionToken ?? ""],
    queryFn: () => api.getStudentReviewHub(creds),
    enabled: Boolean(accessCode || sessionToken),
    retry: false,
  });

  const { startExam, isStarting } = useStartLibraryExam({ accessCode, sessionToken });
  const [search, setSearch] = useState("");
  const [showOtherSchools, setShowOtherSchools] = useState(false);
  // Bản đồ tổng quan 3 khối chính trên tab Ôn tập: MẶC ĐỊNH THU GỌN để hiển thị trọn trên 1 màn hình điện thoại
  const [schoolExamsOpen, setSchoolExamsOpen] = useState(false);
  const [chaptersOverviewOpen, setChaptersOverviewOpen] = useState(false);
  const [openTerms, setOpenTerms] = useState<Record<string, boolean>>({});
  const [openChapters, setOpenChapters] = useState<Record<number, boolean>>({});
  const [watchingVideoId, setWatchingVideoId] = useState<number | null>(initialVideoId ?? null);
  const [chunkExam, setChunkExam] = useState<{ id: number; title: string } | null>(null);

  useEffect(() => {
    if (initialVideoId) setWatchingVideoId(initialVideoId);
  }, [initialVideoId]);

  const hub: StudentReviewHubResponse | undefined = hubQuery.data;

  // Mở sẵn kỳ sắp thi & chương đang học trên lớp
  useEffect(() => {
    if (!hub) return;
    setOpenTerms((prev) => {
      if (Object.keys(prev).length > 0) return prev;
      const init: Record<string, boolean> = {};
      for (const g of hub.pastSchoolExamsByTerm) {
        init[g.term] = g.isUpcoming;
      }
      return init;
    });
    setOpenChapters((prev) => {
      if (Object.keys(prev).length > 0) return prev;
      const init: Record<number, boolean> = {};
      const activeCodes = new Set([currentAlgebraCode, currentGeometryCode].filter(Boolean));
      let matchedAny = false;
      for (const ch of hub.chapters) {
        if (ch.lessonCodes.some((c) => activeCodes.has(c))) {
          init[ch.chapterNumber] = true;
          matchedAny = true;
        }
      }
      if (!matchedAny && hub.chapters[0]) {
        init[hub.chapters[0].chapterNumber] = true;
      }
      return init;
    });
  }, [hub, currentAlgebraCode, currentGeometryCode]);

  const toggleVideoMark = useMutation({
    mutationFn: (input: { videoId: number; liked?: boolean; saved?: boolean }) =>
      api.setVideoMark({ ...creds, ...input }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["student-review-hub"] });
      void queryClient.invalidateQueries({ queryKey: ["my-video-marks"] });
    },
    onError: (err) => toast.fromError(err, "Chưa lưu được trạng thái video"),
  });

  const startChapterPractice = useMutation({
    mutationFn: (input: { grade: "10" | "11" | "12"; chapterNo: number; count: 5 | 15 }) =>
      api.startChapterFocusedPractice({ ...creds, ...input }),
    onSuccess: (res) => {
      window.location.assign(`/thi/${res.shareToken}`);
    },
    onError: (err) => toast.fromError(err, "Chưa tạo được bài luyện chương"),
  });

  if (watchingVideoId !== null) {
    return (
      <SolutionVideoCenterPlayer
        videoId={watchingVideoId}
        accessCode={accessCode}
        sessionToken={sessionToken}
        onBack={() => {
          setWatchingVideoId(null);
          onClearInitialVideo?.();
        }}
      />
    );
  }

  if (chunkExam) {
    return (
      <InlineChunkPractice
        libraryExamId={chunkExam.id}
        examTitle={chunkExam.title}
        accessCode={accessCode}
        sessionToken={sessionToken}
        onClose={() => setChunkExam(null)}
      />
    );
  }

  if (hubQuery.isPending) {
    return <div className="loading">Đang tải kho ôn tập đúng khối của em…</div>;
  }
  if (hubQuery.error || !hub) {
    return (
      <section className="data-panel">
        <p className="error">{formatActionError(hubQuery.error)}</p>
        <button type="button" className="secondary" onClick={() => void hubQuery.refetch()}>
          Tải lại
        </button>
      </section>
    );
  }

  const qNorm = search.trim().toLocaleLowerCase("vi");
  const totalSchoolExams = hub.pastSchoolExamsByTerm.reduce((sum, g) => sum + g.exams.length, 0);
  const isSchoolExamsOpen = Boolean(qNorm) || schoolExamsOpen;
  const isChaptersOverviewOpen = Boolean(qNorm) || chaptersOverviewOpen;

  return (
    <div className="review-hub-stack">
      {/* 1 ô tìm kiếm nhanh duy nhất + nút mở Máy tính cầm tay */}
      <div className="review-search-bar" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <input
          type="search"
          style={{ flex: "1 1 220px" }}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={`🔍 Tìm nhanh đề, chương, công thức, video hoặc cách bấm máy Toán ${hub.studentGrade}…`}
          aria-label={`Tìm kiếm trong kho ôn tập Toán ${hub.studentGrade}`}
        />
        <CasioOpenButton compact label="Mở máy tính" />
      </div>

      {/* KHỐI 0 (V5.0): 📕 Sổ Phục Thù Lỗi Sai Cá Nhân Hợp Nhất */}
      <UnifiedMistakeNotebookV5 accessCode={accessCode} sessionToken={sessionToken} />

      {/* KHỐI 1: 🏛️ Đề thi trường & tỉnh em (mặc định thu gọn) */}
      <section className="data-panel review-section-card">
        <button
          type="button"
          className="review-overview-toggle"
          aria-expanded={isSchoolExamsOpen}
          onClick={() => setSchoolExamsOpen((v) => !v)}
        >
          <div className="review-overview-copy">
            <h2>🏛️ Đề thi trường &amp; tỉnh em</h2>
            <span>
              {totalSchoolExams} đề Toán {hub.studentGrade}
              {hub.schoolName ? ` · Ưu tiên ${hub.schoolName}` : ""}
            </span>
          </div>
          <span className="review-overview-arrow" aria-hidden="true">
            {isSchoolExamsOpen ? "▴" : "▾"}
          </span>
        </button>

        {isSchoolExamsOpen ? (
          <>
            <div className="review-term-list" style={{ marginTop: 10 }}>
              {hub.pastSchoolExamsByTerm.map((group) => {
                const matchingExams = group.exams.filter((e) => {
                  if (!showOtherSchools) {
                    const hasLocal = group.exams.some((x) => x.isMySchool || x.isMyProvince);
                    if (hasLocal && !e.isMySchool && !e.isMyProvince) return false;
                  }
                  if (!qNorm) return true;
                  return `${e.title} ${e.school} ${e.province} ${e.schoolYear} ${group.label}`
                    .toLocaleLowerCase("vi")
                    .includes(qNorm);
                });
                const isOpen = qNorm ? matchingExams.length > 0 : Boolean(openTerms[group.term]);
                return (
                  <div
                    key={group.term}
                    className={`review-term-accordion${group.isUpcoming ? " is-upcoming" : ""}`}
                  >
                    <button
                      type="button"
                      className="review-term-trigger"
                      aria-expanded={isOpen}
                      onClick={() =>
                        setOpenTerms((prev) => ({ ...prev, [group.term]: !prev[group.term] }))
                      }
                    >
                      <span className="review-term-title">
                        <b>{group.label}</b>
                        {group.isUpcoming ? (
                          <span className="review-upcoming-pill">Kỳ sắp thi</span>
                        ) : null}
                      </span>
                      <span className="review-term-count">
                        {matchingExams.length} đề {isOpen ? "▴" : "▾"}
                      </span>
                    </button>

                    {isOpen ? (
                      matchingExams.length > 0 ? (
                        <div className="review-exam-rows">
                          {matchingExams.map((exam) => (
                            <article key={exam.libraryExamId} className="review-exam-row">
                              <div className="review-exam-copy">
                                <b>{typeof exam.title === "string" && (exam.title.includes("$") || exam.title.includes("\\")) ? <MathText>{exam.title}</MathText> : exam.title}</b>
                                <small>
                                  {[
                                    exam.isMySchool ? `⭐ ${exam.school}` : exam.school || exam.province,
                                    exam.schoolYear,
                                    `${exam.questionCount} câu`,
                                    exam.difficultyLabel,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </small>
                              </div>
                              <div className="review-exam-actions">
                                <button
                                  type="button"
                                  className="primary"
                                  disabled={isStarting}
                                  onClick={() => startExam(exam.libraryExamId)}
                                >
                                  Làm bài
                                </button>
                              </div>
                            </article>
                          ))}
                        </div>
                      ) : (
                        <p className="review-empty-line">
                          Chưa có đề {group.label} Toán {hub.studentGrade} trong phạm vi đang lọc.
                        </p>
                      )
                    ) : null}
                  </div>
                );
              })}
            </div>

            <div className="review-other-schools-row">
              <button
                type="button"
                className="text-button"
                onClick={() => setShowOtherSchools((v) => !v)}
              >
                {showOtherSchools
                  ? "Thu gọn — chỉ ưu tiên đề trường & tỉnh em"
                  : `Xem tất cả đề các trường cùng khối ${hub.studentGrade} →`}
              </button>
            </div>
          </>
        ) : null}
      </section>

      {/* KHỐI 2: 📚 Ôn tập các chương Toán {10/11/12} (mặc định thu gọn) */}
      <section className="data-panel review-section-card">
        <button
          type="button"
          className="review-overview-toggle"
          aria-expanded={isChaptersOverviewOpen}
          onClick={() => setChaptersOverviewOpen((v) => !v)}
        >
          <div className="review-overview-copy">
            <h2>📚 Ôn tập các chương Toán {hub.studentGrade}</h2>
            <span>
              {hub.chapters.length} chương SGK · Công thức, video &amp; luyện tập từng chương
            </span>
          </div>
          <span className="review-overview-arrow" aria-hidden="true">
            {isChaptersOverviewOpen ? "▴" : "▾"}
          </span>
        </button>

        {isChaptersOverviewOpen ? (
          <div className="review-chapter-list" style={{ marginTop: 10 }}>
            {hub.chapters.map((ch) => {
              const chapterMatchesSearch =
                !qNorm ||
                ch.title.toLocaleLowerCase("vi").includes(qNorm) ||
                ch.formulas.some((f) => f.title.toLocaleLowerCase("vi").includes(qNorm)) ||
                (ch.casioSkills ?? []).some((s) => `${s.title} ${s.topic} ${s.badge}`.toLocaleLowerCase("vi").includes(qNorm)) ||
                ch.videos.some((v) => v.title.toLocaleLowerCase("vi").includes(qNorm)) ||
                ch.practiceExams.some((e) => e.title.toLocaleLowerCase("vi").includes(qNorm));
              if (!chapterMatchesSearch) return null;

              const isOpen = qNorm ? true : Boolean(openChapters[ch.chapterNumber]);
              const pct = ch.masteryPercent ?? 0;

              return (
                <div key={ch.chapterNumber} className="review-chapter-card">
                  <button
                    type="button"
                    className="review-chapter-head"
                    aria-expanded={isOpen}
                    onClick={() =>
                      setOpenChapters((prev) => ({
                        ...prev,
                        [ch.chapterNumber]: !prev[ch.chapterNumber],
                      }))
                    }
                  >
                    <div className="review-chapter-info">
                      <span className="review-chapter-num">Chương {ch.chapterNumber}</span>
                      <b>{typeof ch.title === "string" && (ch.title.includes("$") || ch.title.includes("\\")) ? <MathText>{ch.title}</MathText> : ch.title}</b>
                    </div>
                    <div className="review-chapter-right">
                      <div className="review-bkt-wrap" title="Mức độ nắm vững kiến thức">
                      <div className="review-bkt-track">
                        <div
                          className={`review-bkt-fill status-${ch.status}`}
                          style={{ width: `${ch.masteryPercent !== null ? Math.max(8, pct) : 0}%` }}
                        />
                      </div>
                      <small>
                        {ch.masteryPercent === null || ch.status === "not_started"
                          ? "Chưa luyện"
                          : ch.status === "strong"
                            ? `Đã vững ${ch.masteryPercent}%`
                            : `Đang ôn ${ch.masteryPercent}%`}
                      </small>
                    </div>
                    <span className="review-chevron">{isOpen ? "▴" : "▾"}</span>
                  </div>
                </button>

                {isOpen ? (
                  <div className="review-chapter-body">
                    <div className="review-chapter-outline" aria-label={`Sườn Chương ${ch.chapterNumber}`}>
                      <div>
                        <strong>📋 Sườn Chương {ch.chapterNumber} tóm tắt</strong>
                        <span>
                          {" · "}
                          {ch.masteryPercent === null || ch.status === "not_started"
                            ? "Chưa làm bài · Mục tiêu: Đạt >= 70% độ vững"
                            : `Độ vững hiện tại ${ch.masteryPercent}% · Mục tiêu >= 70%`}
                        </span>
                      </div>
                      <div className="review-chapter-outline-chips">
                        {ch.formulas.length > 0 ? (
                          <span className="review-chapter-outline-chip">📐 {ch.formulas.length} công thức cốt lõi</span>
                        ) : null}
                        {ch.videos.length > 0 ? (
                          <span className="review-chapter-outline-chip">🎬 {ch.videos.length} video</span>
                        ) : null}
                        {(ch.casioSkills ?? []).length > 0 ? (
                          <span className="review-chapter-outline-chip">🖩 {(ch.casioSkills ?? []).length} mẹo Casio</span>
                        ) : null}
                        {ch.practiceExams.length > 0 ? (
                          <span className="review-chapter-outline-chip">✍️ {ch.practiceExams.length} đề luyện</span>
                        ) : null}
                      </div>
                    </div>
                    {/* 1) Công thức chương */}
                    {ch.formulas.length > 0 ? (
                      <div className="review-subblock">
                        <h4>📐 Công thức trọng tâm ({ch.formulas.length})</h4>
                        <div className="review-formula-grid">
                          {ch.formulas.map((f) => {
                            const tm = formulaTierMeta(f.tier);
                            return (
                              <article key={f.slug} className="review-formula-card">
                                <div className="review-formula-head">
                                  <b>{typeof f.title === "string" && (f.title.includes("$") || f.title.includes("\\")) ? <MathText>{f.title}</MathText> : f.title}</b>
                                  <span className={`formula-tier-badge ${tm.className}`}>
                                    {tm.label}
                                  </span>
                                </div>
                                {f.locked ? (
                                  <button
                                    type="button"
                                    className="text-button"
                                    onClick={() =>
                                      openStudentPlusModal(
                                        "Công thức Giải nhanh & Tham số m thuộc Học Tốt Plus.",
                                      )
                                    }
                                  >
                                    ⚡ Mở công thức nâng cao với Plus
                                  </button>
                                ) : (
                                  <>
                                    <div className="review-formula-tex">
                                      <FormulaRowsTable rows={f.formulaRows} formulaTex={f.formulaTex} />
                                    </div>
                                    {f.tipTex ? (
                                      <p className="review-formula-tip">
                                        💡 <MathText>{f.tipTex}</MathText>
                                      </p>
                                    ) : null}
                                  </>
                                )}
                              </article>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}

                    {/* 1.5) Kỹ năng bấm máy Casio gắn với chương này (Điểm chạm 2) */}
                    {(ch.casioSkills ?? []).length > 0 ? (
                      <ChapterCasioSkillsBlock
                        skills={ch.casioSkills ?? []}
                        remainingFreeUnlocksToday={hub.casioHub?.remainingFreeUnlocksToday ?? 0}
                        accessCode={accessCode}
                        sessionToken={sessionToken}
                      />
                    ) : null}

                    {/* 2) Video bài giảng thuộc chương (giữ nút Thích / Lưu) */}
                    {ch.videos.length > 0 ? (
                      <div className="review-subblock">
                        <h4>🎬 Video bài giảng &amp; chữa bài ({ch.videos.length})</h4>
                        <div className="review-video-list">
                          {ch.videos.map((v) => (
                            <article key={v.id} className="review-video-row">
                              <button
                                type="button"
                                className="review-video-play"
                                onClick={() => setWatchingVideoId(v.id)}
                              >
                                <span className="review-video-icon">
                                  {v.completed ? "✓" : "▶"}
                                </span>
                                <div>
                                  <b>{typeof v.title === "string" && (v.title.includes("$") || v.title.includes("\\")) ? <MathText>{v.title}</MathText> : v.title}</b>
                                  <small>
                                    {v.lessonTitle || v.summary || "Video bài học"}
                                    {v.completed ? " · Đã xem xong" : v.watched ? " · Đã xem" : ""}
                                  </small>
                                </div>
                              </button>
                              <div className="review-video-marks">
                                <button
                                  type="button"
                                  className={v.liked ? "active" : ""}
                                  aria-pressed={v.liked}
                                  onClick={() =>
                                    toggleVideoMark.mutate({ videoId: v.id, liked: !v.liked })
                                  }
                                >
                                  ♥ {v.likeCount}
                                </button>
                                <button
                                  type="button"
                                  className={v.saved ? "active" : ""}
                                  aria-pressed={v.saved}
                                  onClick={() =>
                                    toggleVideoMark.mutate({ videoId: v.id, saved: !v.saved })
                                  }
                                >
                                  {v.saved ? "Đã lưu" : "Lưu"}
                                </button>
                              </div>
                            </article>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {/* 3) Luyện nhanh 5 / 15 câu trực tiếp từ ngân hàng chương + Đề chuyên đề chương (>=80% khớp chương) */}
                    {ch.bankQuestionCount > 0 || ch.practiceExams.length > 0 ? (
                      <div className="review-subblock">
                        <h4>📝 Luyện tập Chương {ch.chapterNumber}</h4>
                        {ch.bankQuestionCount > 0 ? (
                          <div className="chapter-quick-practice-row">
                            <button
                              type="button"
                              className="primary"
                              disabled={startChapterPractice.isPending}
                              onClick={() =>
                                startChapterPractice.mutate({
                                  grade: hub.studentGrade,
                                  chapterNo: ch.chapterNumber,
                                  count: 5,
                                })
                              }
                            >
                              {startChapterPractice.isPending
                                ? "Đang tạo đề…"
                                : `⚡ Luyện nhanh 5 câu chương này`}
                            </button>
                            {ch.bankQuestionCount >= 10 ? (
                              <button
                                type="button"
                                className="secondary"
                                disabled={startChapterPractice.isPending}
                                onClick={() =>
                                  startChapterPractice.mutate({
                                    grade: hub.studentGrade,
                                    chapterNo: ch.chapterNumber,
                                    count: 15,
                                  })
                                }
                              >
                                🎯 Đề 15 câu chương này
                              </button>
                            ) : null}
                            <span className="chapter-bank-hint">
                              100% câu Toán {hub.studentGrade} · Chương {ch.chapterNumber} ({ch.bankQuestionCount} câu sẵn có)
                            </span>
                          </div>
                        ) : null}
                        {ch.practiceExams.length > 0 ? (
                          <div className="review-exam-rows">
                            {ch.practiceExams.map((ex) => (
                              <article key={ex.libraryExamId} className="review-exam-row">
                                <div className="review-exam-copy">
                                  <b>{typeof ex.title === "string" && (ex.title.includes("$") || ex.title.includes("\\")) ? <MathText>{ex.title}</MathText> : ex.title}</b>
                                  <small>
                                    {[ex.examType, ex.schoolYear, `${ex.questionCount} câu`, ex.difficultyLabel]
                                      .filter(Boolean)
                                      .join(" · ")}
                                  </small>
                                </div>
                                <div className="review-exam-actions">
                                  <button
                                    type="button"
                                    className="secondary"
                                    onClick={() =>
                                      setChunkExam({ id: ex.libraryExamId, title: ex.title })
                                    }
                                  >
                                    Chặng 5 câu
                                  </button>
                                  <button
                                    type="button"
                                    className="primary"
                                    disabled={isStarting}
                                    onClick={() => startExam(ex.libraryExamId)}
                                  >
                                    Làm đề
                                  </button>
                                </div>
                              </article>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    {ch.formulas.length === 0 && (ch.casioSkills ?? []).length === 0 && ch.videos.length === 0 && ch.practiceExams.length === 0 && ch.bankQuestionCount === 0 ? (
                      <p className="review-empty-line">
                        Nội dung chương này đang được cập nhật thêm.
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
          </div>
        ) : null}
      </section>

      {/* KHỐI 3: 🧮 Phòng bấm máy & Video (mặc định thu gọn) */}
      <StudentCasioVideoHub
        studentGrade={hub.studentGrade}
        searchQuery={search}
        accessCode={accessCode}
        sessionToken={sessionToken}
        defaultCollapsed
      />
    </div>
  );
}
