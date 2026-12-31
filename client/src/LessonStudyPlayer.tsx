import { AdaptiveCourseGrowthBannerV5, CourseDiagnosticModalV5 } from "./ClassroomV5AdaptiveComponents";
import { PinchZoomVideoBox } from "./PinchZoomVideoBox";
import { openCasioDrawer } from "./CasioDrawer";
import { closeHistoryDetail, pushHistoryDetail, readHistoryDetail } from "./historyState";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { MathText } from "./MathText";
import {
  FocusControlDrawerV4,
  FocusModeTopBarV4,
  FormulaHandbookDrawerV4,
  QuestionReportIssueButtonV4,
  ScaffoldedEssayThreeStepsCardV4,
} from "./ClassroomV4Widgets";
import "./lesson-study-player.css";

export type LessonTier = "sgk" | "sbt";

export interface SceneTimelineItem {
  scene: number;
  label: string;
  startSec: number;
  endSec: number;
  durationSec: number;
}

export interface QuickAskPrefillPayload {
  contextKind: string;
  contextId: number;
  contextLabel: string;
  promptText: string;
}

export interface LessonStudyApiAdapter {
  getLessonStudyRoom: (input: any) => Promise<any>;
  recordLessonStudyMedia: (input: any) => Promise<any>;
  submitLessonQuickCheck: (input: any) => Promise<any>;
  submitLessonExerciseAttempt: (input: any) => Promise<any>;
  getLessonTwinExercise: (input: any) => Promise<any>;
}

export interface LessonStudyPlayerProps {
  courseId: number;
  initialLessonId?: number | null;
  bankLessonId?: number | null;
  accessCode?: string;
  sessionToken?: string;
  ownerPreview?: boolean;
  api?: LessonStudyApiAdapter;
  /** Truyền component <MathText /> (Ae) của hệ thống để render KaTeX + TikZ + Bảng biến thiên */
  renderMath?: (tex: string) => React.ReactNode;
  /** Slot gắn thanh Hỏi Gia sư AI ngay tại khung hình video (xx) nếu có */
  renderVideoStepTutor?: (args: {
    videoContainerRef: React.RefObject<HTMLDivElement | null>;
    lessonId: number;
  }) => React.ReactNode;
  /** Callback mở tab Hỏi liền (QuickAsk check_one_question) kèm ngữ cảnh bài tập đang làm */
  onOpenQuickAsk?: (prefill: QuickAskPrefillPayload) => void;
  /** Callback mở modal nâng cấp Ngăn 2 (SBT) trên Web khi không ở chế độ duyệt Store */
  onRequestTierUpgrade?: () => void;
  /** Cờ ẩn nút thanh toán ngoài khi chạy trong shell Mobile / chế độ review Store */
  hideExternalUpgradeCta?: boolean;
  /** Đồng bộ bài học đang chọn ra ngoài CourseLearnerView */
  onActiveLessonChange?: (lessonId: number) => void;
  /** Thoát Phòng học Focus Mode về Sảnh Trên lớp */
  onExitFocusMode?: () => void;
  /** Mở miễn phí Bài 1 cho học sinh học thử từ Vùng 2 Sảnh Trên lớp */
  freeTrialFirstLesson?: boolean;
  /** Khối lớp đã cá nhân hóa của học sinh (10 / 11 / 12) */
  studentGrade?: string;
  /** Chuyển nhanh sang Phòng 20 Đề / Đổi mục tiêu Vé 7 ngày mà không nhân đôi Phòng học */
  onOpenExamSlotsView?: () => void;
}

async function defaultRpcCall(action: string, input: Record<string, any>): Promise<any> {
  const res = await fetch("/actions", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
    body: JSON.stringify({ action, args: input }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.error) {
    throw new Error(json?.error?.message || json?.error || `Lỗi gọi ${action} (${res.status})`);
  }
  return json?.data !== undefined ? json.data : json;
}

const DEFAULT_API: LessonStudyApiAdapter = {
  getLessonStudyRoom: (input) => defaultRpcCall("getLessonStudyRoom", input),
  recordLessonStudyMedia: (input) => defaultRpcCall("recordLessonStudyMedia", input),
  submitLessonQuickCheck: (input) => defaultRpcCall("submitLessonQuickCheck", input),
  submitLessonExerciseAttempt: (input) => defaultRpcCall("submitLessonExerciseAttempt", input),
  getLessonTwinExercise: (input) => defaultRpcCall("getLessonTwinExercise", input),
};

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

export function splitCompoundDisplayFormulaTex(rawTex: string): string[] {
  const clean = String(rawTex ?? "").trim();
  if (!clean) return [];
  const stripped = clean
    .replace(/^\$\$([\s\S]+)\$\$$/, "$1")
    .replace(/^\$([^$]+)\$$/, "$1")
    .trim();
  const parts = stripped
    .split(/;\s*\\q?quad\s*/g)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length > 1) return parts;
  return [clean];
}

export function resolveEmbedVideoUrl(rawUrl: string): { kind: "iframe" | "video"; url: string } {
  const trimmed = String(rawUrl ?? "").trim();
  if (!trimmed) return { kind: "video", url: "" };
  const driveDirectMatch =
    trimmed.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{20,64})/i) ||
    trimmed.match(/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([A-Za-z0-9_-]{20,64})/i);
  if (driveDirectMatch?.[1]) {
    return { kind: "video", url: `/api/media/drive-mp4/${driveDirectMatch[1]}` };
  }
  try {
    const parsed = new URL(trimmed, typeof window !== "undefined" ? window.location.origin : "https://hocgihocdi.online");
    if (parsed.hostname === "youtu.be") {
      const id = parsed.pathname.split("/").filter(Boolean)[0];
      if (id) return { kind: "iframe", url: `https://www.youtube.com/embed/${id}` };
    }
    if (parsed.hostname.includes("youtube.com")) {
      const id = parsed.searchParams.get("v");
      if (id) return { kind: "iframe", url: `https://www.youtube.com/embed/${id}` };
    }
    if (parsed.hostname.includes("vimeo.com")) {
      const id = parsed.pathname.split("/").filter(Boolean)[0];
      if (id && /^\d+$/.test(id)) return { kind: "iframe", url: `https://player.vimeo.com/video/${id}` };
    }
  } catch {
    // relative path /lesson-videos/... or /api/media/drive-mp4/...
  }
  return { kind: "video", url: trimmed };
}

function FallbackMathRenderer({ tex }: { tex: string }) {
  const html = useMemo(() => {
    const w = typeof window !== "undefined" ? (window as any) : null;
    if (!tex) return "";
    if (w?.katex?.renderToString) {
      return String(tex)
        .replace(/\$\$([\s\S]+?)\$\$/g, (_, expr) => {
          try {
            return w.katex.renderToString(expr, { displayMode: true, throwOnError: false });
          } catch {
            return expr;
          }
        })
        .replace(/\$([^$\n]+?)\$/g, (_, expr) => {
          try {
            return w.katex.renderToString(expr, { displayMode: false, throwOnError: false });
          } catch {
            return expr;
          }
        });
    }
    return "";
  }, [tex]);

  if (html) {
    return <span className="tex-content" dangerouslySetInnerHTML={{ __html: html }} />;
  }
  return <span className="tex-content" style={{ whiteSpace: "pre-wrap" }}>{tex}</span>;
}

export function LessonStudyPlayer({
  courseId,
  initialLessonId,
  bankLessonId,
  accessCode,
  sessionToken,
  ownerPreview,
  api = DEFAULT_API,
  renderMath,
  renderVideoStepTutor,
  onOpenQuickAsk,
  onRequestTierUpgrade,
  hideExternalUpgradeCta = false,
  onActiveLessonChange,
  onExitFocusMode,
  freeTrialFirstLesson = false,
  studentGrade,
  onOpenExamSlotsView,
}: LessonStudyPlayerProps) {
  const [activeLessonId, setActiveLessonId] = useState<number | undefined>(
    initialLessonId ? Number(initialLessonId) : undefined
  );
  const [tier, setTier] = useState<LessonTier>("sgk");
  const [activeStep, setActiveStep] = useState<1 | 2 | 3 | 4>(1);
  const [formulaDrawerOpen, setFormulaDrawerOpen] = useState(false);
  const [controlDrawerOpen, setControlDrawerOpen] = useState(false);
  const [v4Override, setV4Override] = useState<any>(null);
  // V5.1 (#7): Mặc định mở cột mục lục bên trái trên Laptop (>= 1024px) và tự thu gọn trên màn hình nhỏ (< 1024px)
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true
  );
  const [onePageSheetModalOpenV51, setOnePageSheetModalOpenV51] = useState<boolean>(false);
  const [tripwireTargetNonceV51, setTripwireTargetNonceV51] = useState<number>(0);
  const [switchingTripwireTargetV51, setSwitchingTripwireTargetV51] = useState<boolean>(false);
  const [step3SubMode, setStep3SubMode] = useState<"exercises" | "essay3step">("exercises");
  const [showDangNotes, setShowDangNotes] = useState<boolean>(false);

  const [room, setRoom] = useState<any | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const requestSeqRef = useRef<number>(0);
  const loadedKeyRef = useRef<string>("");
  const desiredStepAfterFetchRef = useRef<1 | 2 | 3 | 4 | null>(null);

  // Step 1 video & PDF state
  const videoContainerRef = useRef<HTMLDivElement | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const [currentSec, setCurrentSec] = useState<number>(0);
  const [_playbackRate, setPlaybackRate] = useState<number>(1);
  const [showInlineFormulas, setShowInlineFormulas] = useState<boolean>(false);
  const [videoLoadError, setVideoLoadError] = useState<boolean>(false);
  const [videoRetryNonce, setVideoRetryNonce] = useState<number>(0);
  const [selectedRelatedVideoUrl, setSelectedRelatedVideoUrl] = useState<string | null>(null);
  const [diagModalOpenV5, setDiagModalOpenV5] = useState(false);
  const [diagModalModeV5, setDiagModalModeV5] = useState<"full" | "mini6">("full");
  const autoPromptedDiagCoursesRef = useRef<Set<number>>(new Set());
  const reported80Ref = useRef<boolean>(false);
  const lastSavedSecRef = useRef<number>(0);

  // Step 2 Quick Check state
  const [qcSelections, setQcSelections] = useState<Record<string, number>>({});
  const [qcResult, setQcResult] = useState<any | null>(null);
  const [qcSubmitting, setQcSubmitting] = useState<boolean>(false);

  // Step 3 SGK Exercises state
  const [exFilter, setExFilter] = useState<"all" | "core" | "application" | "retry">("all");
  const [activeQuestionId, setActiveQuestionId] = useState<number | null>(null);
  const [mcDraft, setMcDraft] = useState<Record<number, number>>({});
  const [tfDraft, setTfDraft] = useState<Record<number, Array<boolean | null>>>({});
  const [shortDraft, setShortDraft] = useState<Record<number, string>>({});
  const [essayRubricDraft, setEssayRubricDraft] = useState<
    Record<number, "matched" | "partial" | "need_help">
  >({});
  const [essayFinalDraft, setEssayFinalDraft] = useState<Record<number, string>>({});
  const [hintOpenMap, setHintOpenMap] = useState<Record<number, boolean>>({});
  const [exFeedbackMap, setExFeedbackMap] = useState<Record<number, any>>({});
  const [exSubmittingId, setExSubmittingId] = useState<number | null>(null);

  // Inline Solution Video & Casio 580/880 & Twin 1-1 state
  const [openSolutionVideoForId, setOpenSolutionVideoForId] = useState<number | null>(null);
  const [casioDrawerOpen, setCasioDrawerOpen] = useState<boolean>(false);
  const [casioModel, _setCasioModel] = useState<"580" | "880">("580");
  const [twinMap, setTwinMap] = useState<Record<number, any>>({});
  const [twinLoadingForId, setTwinLoadingForId] = useState<number | null>(null);
  const [twinFeedbackMap, setTwinFeedbackMap] = useState<Record<number, any>>({});

  const selectStep = (nextStep: 1 | 2 | 3 | 4) => {
    desiredStepAfterFetchRef.current = null;
    setActiveStep(nextStep);
  };

  const MathOut = (tex: string | null | undefined) => {
    const clean = String(tex ?? "");
    if (!clean) return null;
    return renderMath ? renderMath(clean) : <FallbackMathRenderer tex={clean} />;
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(min-width: 1024px)");
    const onResizeMq = (ev: MediaQueryListEvent) => {
      setSidebarOpen(ev.matches);
    };
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", onResizeMq);
      return () => mq.removeEventListener("change", onResizeMq);
    }
    return undefined;
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onTwChanged = () => {
      loadedKeyRef.current = "";
      setActiveLessonId(undefined);
      setTripwireTargetNonceV51((n) => n + 1);
    };
    window.addEventListener("ht-tripwire-target-changed", onTwChanged);
    return () => window.removeEventListener("ht-tripwire-target-changed", onTwChanged);
  }, []);

  useEffect(() => {
    if (initialLessonId && Number(initialLessonId) !== activeLessonId) {
      setActiveLessonId(Number(initialLessonId));
    }
  }, [initialLessonId]);

  const fetchRoom = async (opts?: { keepStep?: boolean; targetLessonId?: number; targetTier?: LessonTier }) => {
    const reqSeq = ++requestSeqRef.current;
    const reqLessonId = opts?.targetLessonId ?? activeLessonId;
    const reqTier = opts?.targetTier ?? tier;
    setLoading(true);
    setErrorMsg("");
    try {
      const data = await api.getLessonStudyRoom({
        courseId,
        lessonId: reqLessonId,
        bankLessonId: bankLessonId ?? undefined,
        tier: reqTier,
        accessCode,
        sessionToken,
        ownerPreview,
        freeTrialFirstLesson,
        studentGrade,
      });
      if (reqSeq !== requestSeqRef.current) return;
      const resolvedLid = data?.lessonMeta?.lessonId ? Number(data.lessonMeta.lessonId) : reqLessonId;
      loadedKeyRef.current = `${courseId}:${resolvedLid ?? ""}:${reqTier}:${accessCode ?? ""}:${sessionToken ?? ""}`;
      setRoom(data);
      const effCid = Number(data?.effectiveCourseId ?? courseId ?? 0);
      if (
        effCid > 0 &&
        data?.v5Adaptive?.needsDiagnosticGate &&
        !ownerPreview &&
        !freeTrialFirstLesson &&
        !autoPromptedDiagCoursesRef.current.has(effCid)
      ) {
        autoPromptedDiagCoursesRef.current.add(effCid);
        setDiagModalModeV5("full");
        setDiagModalOpenV5(true);
      }
      if (data?.lessonMeta?.lessonId && Number(data.lessonMeta.lessonId) !== activeLessonId) {
        setActiveLessonId(Number(data.lessonMeta.lessonId));
        onActiveLessonChange?.(Number(data.lessonMeta.lessonId));
      }
      reported80Ref.current = Boolean(data?.step1Lecture?.videoCompleted);
      setCurrentSec(Number(data?.step1Lecture?.resumeSec ?? 0));
      setVideoLoadError(false);
      setVideoRetryNonce(0);

      // Initialize Quick Check saved selections
      const initQc: Record<string, number> = {};
      for (const c of data?.step2QuickCheck?.cards ?? []) {
        if (typeof c.selectedIndex === "number" && c.selectedIndex >= 0) {
          initQc[c.id] = c.selectedIndex;
        }
      }
      setQcSelections(initQc);
      setQcResult(null);

      // Select first exercise in tray
      const firstEx = data?.step3Exercises?.items?.[0];
      setActiveQuestionId(firstEx ? Number(firstEx.questionId) : null);
      setSelectedRelatedVideoUrl(null);
      setStep3SubMode("exercises");
      if (desiredStepAfterFetchRef.current !== null) {
        const nextStep = desiredStepAfterFetchRef.current;
        desiredStepAfterFetchRef.current = null;
        setActiveStep(nextStep);
      } else if (!opts?.keepStep) {
        setActiveStep(1);
      }
    } catch (err: any) {
      if (reqSeq !== requestSeqRef.current) return;
      setErrorMsg(err?.message || "Chưa tải được dữ liệu Phòng học 4 bước.");
    } finally {
      if (reqSeq === requestSeqRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    const key = `${courseId}:${activeLessonId ?? ""}:${tier}:${accessCode ?? ""}:${sessionToken ?? ""}:${tripwireTargetNonceV51}`;
    if (loadedKeyRef.current === key && room) return;
    void fetchRoom({ keepStep: false });
  }, [courseId, activeLessonId, tier, accessCode, sessionToken, tripwireTargetNonceV51]);

  // Group syllabus items by chapter
  const groupedSyllabus = useMemo(() => {
    const groups: Array<{ chapterTitle: string; lessons: any[] }> = [];
    for (const item of room?.syllabus ?? []) {
      const ch = String(item.chapterTitle || "Lộ trình bài học");
      const last = groups[groups.length - 1];
      if (last && last.chapterTitle === ch) {
        last.lessons.push(item);
      } else {
        groups.push({ chapterTitle: ch, lessons: [item] });
      }
    }
    return groups;
  }, [room?.syllabus]);

  // K3-3: Sườn Chương tóm tắt tự tổng hợp từ dữ liệu bài học hiện có trong chương đang xem
  const activeChapterOutline = useMemo(() => {
    if (!groupedSyllabus.length) return null;
    const activeLid = Number(room?.lessonMeta?.lessonId ?? activeLessonId ?? 0);
    const activeChapterTitle = String(room?.lessonMeta?.chapterTitle ?? "").trim();
    const matched =
      groupedSyllabus.find((g) => g.lessons.some((l: any) => Number(l.lessonId) === activeLid)) ??
      (activeChapterTitle
        ? groupedSyllabus.find((g) => g.chapterTitle === activeChapterTitle)
        : undefined) ??
      groupedSyllabus[0];
    if (!matched) return null;
    const completedCount = matched.lessons.filter((l: any) => Boolean(l.lessonCompleted)).length;
    const totalExercises = matched.lessons.reduce(
      (sum: number, l: any) => sum + Number(l.exercisesTotalCount ?? 0),
      0,
    );
    const formulaCount = Number(room?.step1Lecture?.onePageSheet?.keyFormulasTex?.length ?? 0);
    return {
      chapterTitle: matched.chapterTitle,
      lessons: matched.lessons,
      totalLessons: matched.lessons.length,
      completedCount,
      totalExercises,
      formulaCount,
    };
  }, [groupedSyllabus, room?.lessonMeta?.lessonId, room?.lessonMeta?.chapterTitle, room?.step1Lecture?.onePageSheet?.keyFormulasTex, activeLessonId]);

  // Active scene detection on video playback
  const sceneTimeline: SceneTimelineItem[] = useMemo(() => {
    const s1Obj = room?.step1Lecture;
    const activeUrl = selectedRelatedVideoUrl || s1Obj?.videoUrl || "";
    if (activeUrl && Array.isArray(s1Obj?.partVideos)) {
      const hitPart = s1Obj.partVideos.find((pv: any) => pv.videoUrl === activeUrl);
      if (hitPart && Array.isArray(hitPart.sceneTimeline) && hitPart.sceneTimeline.length > 0) {
        return hitPart.sceneTimeline;
      }
    }
    if (activeUrl && Array.isArray(s1Obj?.relatedVideos)) {
      const hitRel = s1Obj.relatedVideos.find((rv: any) => rv.videoUrl === activeUrl);
      if (hitRel && Array.isArray(hitRel.sceneTimeline) && hitRel.sceneTimeline.length > 0) {
        return hitRel.sceneTimeline;
      }
    }
    return s1Obj?.sceneTimeline ?? [];
  }, [room?.step1Lecture, selectedRelatedVideoUrl]);
  const currentSceneNumber = useMemo(() => {
    for (let i = sceneTimeline.length - 1; i >= 0; i--) {
      const item = sceneTimeline[i];
      if (item && currentSec >= item.startSec - 0.3) {
        return item.scene;
      }
    }
    return sceneTimeline[0]?.scene ?? null;
  }, [sceneTimeline, currentSec]);

  const handleSeekScene = (startSec: number) => {
    setCurrentSec(startSec);
    const v = videoElRef.current;
    if (v) {
      try {
        v.currentTime = startSec;
        void v.play();
      } catch {
        // ignore autoplay restriction
      }
    }
  };

  const handleChangeSpeed = (rate: number) => {
    setPlaybackRate(rate);
    if (videoElRef.current) {
      videoElRef.current.playbackRate = rate;
    }
  };

  const handleVideoTimeUpdate = () => {
    const v = videoElRef.current;
    if (!v || !Number.isFinite(v.currentTime)) return;
    const nowSec = v.currentTime;
    setCurrentSec(nowSec);

    const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : Number(room?.step1Lecture?.durationSec || 0);
    const pct = dur > 0 ? Math.min(100, Math.round((nowSec / dur) * 100)) : 0;

    if (pct >= 80 && !reported80Ref.current && room?.lessonMeta?.lessonId) {
      reported80Ref.current = true;
      void api
        .recordLessonStudyMedia({
          courseId,
          lessonId: room.lessonMeta.lessonId,
          bankLessonId: room.lessonMeta.bankLessonId,
          tier,
          eventKind: "video_progress",
          currentTimeSec: nowSec,
          watchedPct: pct,
          accessCode,
          sessionToken,
        })
        .then((res) => {
          setRoom((prev: any) =>
            prev
              ? {
                  ...prev,
                  step1Lecture: { ...prev.step1Lecture, videoCompleted: true, maxWatchedPct: res.maxWatchedPct },
                  step4Summary: {
                    ...prev.step4Summary,
                    masteryPct: res.masteryPct,
                    lessonCompleted: res.lessonCompleted,
                  },
                }
              : prev
          );
        })
        .catch(() => {});
    } else if (Math.abs(nowSec - lastSavedSecRef.current) >= 25 && room?.lessonMeta?.lessonId) {
      lastSavedSecRef.current = nowSec;
      void api
        .recordLessonStudyMedia({
          courseId,
          lessonId: room.lessonMeta.lessonId,
          bankLessonId: room.lessonMeta.bankLessonId,
          tier,
          eventKind: "video_progress",
          currentTimeSec: nowSec,
          watchedPct: pct,
          accessCode,
          sessionToken,
        })
        .catch(() => {});
    }
  };

  const handleOpenOnePagePdf = (url: string) => {
    if (!url) return;
    if (typeof window !== "undefined") {
      window.open(url, "_blank", "noopener,noreferrer");
    }
    if (room?.lessonMeta?.lessonId) {
      void api
        .recordLessonStudyMedia({
          courseId,
          lessonId: room.lessonMeta.lessonId,
          bankLessonId: room.lessonMeta.bankLessonId,
          tier,
          eventKind: "pdf_open",
          accessCode,
          sessionToken,
        })
        .then(() => {
          setRoom((prev: any) =>
            prev
              ? {
                  ...prev,
                  step1Lecture: {
                    ...prev.step1Lecture,
                    onePageSheet: { ...prev.step1Lecture.onePageSheet, pdfOpened: true },
                  },
                }
              : prev
          );
        })
        .catch(() => {});
    }
  };

  const handleSubmitQuickCheck = async () => {
    if (!room?.lessonMeta?.lessonId) return;
    setQcSubmitting(true);
    try {
      const res = await api.submitLessonQuickCheck({
        courseId,
        lessonId: room.lessonMeta.lessonId,
        bankLessonId: room.lessonMeta.bankLessonId,
        tier,
        answers: qcSelections,
        accessCode,
        sessionToken,
      });
      setQcResult(res);
      setRoom((prev: any) =>
        prev
          ? {
              ...prev,
              step2QuickCheck: {
                ...prev.step2QuickCheck,
                score: Math.max(prev.step2QuickCheck.score, res.score),
                passed: res.bestPassed,
                attempted: true,
              },
              step4Summary: {
                ...prev.step4Summary,
                masteryPct: res.masteryPct,
                lessonCompleted: res.lessonCompleted,
              },
            }
          : prev
      );
    } catch (err: any) {
      setErrorMsg(err?.message || "Chưa nộp được bài chốt nhanh lý thuyết.");
    } finally {
      setQcSubmitting(false);
    }
  };

  const essayModeEnabled = (v4Override ?? room?.v4)?.enableEssayMode !== false;

  useEffect(() => {
    if (!essayModeEnabled && step3SubMode === "essay3step") {
      setStep3SubMode("exercises");
    }
  }, [essayModeEnabled, step3SubMode]);

  // [V5.0.1-FIX-REACT-310] Đặt cố định trên toàn bộ nhánh early return để bảo toàn thứ tự Hook React 100% giữa mọi lần render
  useEffect(() => {
    const onPop = () => {
      const cur = readHistoryDetail();
      if (controlDrawerOpen && cur?.subKey !== "drawer") setControlDrawerOpen(false);
      if (formulaDrawerOpen && cur?.subKey !== "formula") setFormulaDrawerOpen(false);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [controlDrawerOpen, formulaDrawerOpen]);

  const filteredExercises = useMemo(() => {
    const rawItems: any[] = room?.step3Exercises?.items ?? [];
    const items = essayModeEnabled
      ? rawItems
      : rawItems.filter((i) => String(i?.questionType || "") !== "essay");
    if (exFilter === "core") return items.filter((i) => i.roleTag === "core");
    if (exFilter === "application") return items.filter((i) => i.roleTag === "application");
    if (exFilter === "retry") {
      return items.filter((i) => {
        const st = exFeedbackMap[i.questionId]?.status ?? i.attemptState?.status;
        return st === "wrong" || st === "peeked";
      });
    }
    return items;
  }, [room?.step3Exercises?.items, exFilter, exFeedbackMap, essayModeEnabled]);

  const activeExercise = useMemo(() => {
    const all: any[] = room?.step3Exercises?.items ?? [];
    return (
      filteredExercises.find((e) => Number(e.questionId) === Number(activeQuestionId)) ??
      filteredExercises[0] ??
      all[0] ??
      null
    );
  }, [filteredExercises, room?.step3Exercises?.items, activeQuestionId]);

  const submitExercise = async (
    exercise: any,
    actionKind: "submit" | "peek_solution",
    opts?: { isTwin?: boolean; baseQuestionId?: number }
  ) => {
    if (!room?.lessonMeta?.lessonId || !exercise) return;
    const qId = Number(exercise.questionId);
    setExSubmittingId(qId);
    try {
      const answerPayload =
        actionKind === "submit"
          ? {
              choiceIndex: mcDraft[qId],
              tfChoices: tfDraft[qId],
              shortText: shortDraft[qId],
              essaySelfCheck: essayRubricDraft[qId] ?? "matched",
              essayFinalValue: essayFinalDraft[qId],
            }
          : undefined;

      const res = await api.submitLessonExerciseAttempt({
        courseId,
        lessonId: room.lessonMeta.lessonId,
        bankLessonId: room.lessonMeta.bankLessonId,
        tier,
        questionId: qId,
        sourceKind: exercise.sourceKind,
        isTwin: opts?.isTwin,
        baseQuestionId: opts?.baseQuestionId,
        actionKind,
        answer: answerPayload,
        accessCode,
        sessionToken,
      });

      if (opts?.isTwin && opts.baseQuestionId) {
        setTwinFeedbackMap((prev) => ({ ...prev, [opts.baseQuestionId!]: res }));
        if (res.correct) {
          setExFeedbackMap((prev) => ({
            ...prev,
            [opts.baseQuestionId!]: {
              ...(prev[opts.baseQuestionId!] ?? {}),
              status: "twin_verified",
              promptTwinToLockMastery: false,
            },
          }));
        }
      } else {
        setExFeedbackMap((prev) => ({ ...prev, [qId]: res }));
      }

      setRoom((prev: any) => {
        if (!prev) return prev;
        const trackId = Number(res.trackQuestionId);
        const updatedItems = (prev.step3Exercises?.items ?? []).map((it: any) =>
          Number(it.questionId) === trackId
            ? {
                ...it,
                attemptState: {
                  ...it.attemptState,
                  status: res.status,
                  credit: res.credit,
                },
                explanationTex: res.explanationTex || it.explanationTex,
                correctAnswerDisplay: res.correctAnswerDisplay || it.correctAnswerDisplay,
              }
            : it
        );
        return {
          ...prev,
          step3Exercises: {
            ...prev.step3Exercises,
            items: updatedItems,
            solvedCount: res.progress.exercisesSolvedCount,
            twinSolvedCount: res.progress.twinSolvedCount,
            peekedPendingTwinCount: res.progress.peekedPendingTwinCount,
          },
          step4Summary: {
            ...prev.step4Summary,
            masteryPct: res.progress.masteryPct,
            lessonCompleted: res.progress.lessonCompleted,
          },
        };
      });
    } catch (err: any) {
      setErrorMsg(err?.message || "Chưa chấm được bài tập này.");
    } finally {
      setExSubmittingId(null);
    }
  };

  const handleLoadTwin = async (baseExercise: any) => {
    const baseId = Number(baseExercise.questionId);
    setTwinLoadingForId(baseId);
    try {
      const existingTwinId = twinMap[baseId]?.twinExercise?.questionId;
      const trayIds = (room?.step3Exercises?.items ?? []).map((i: any) => Number(i.questionId));
      const excludeIds = existingTwinId ? [...trayIds, Number(existingTwinId)] : trayIds;
      const res = await api.getLessonTwinExercise({
        courseId,
        lessonId: room?.lessonMeta?.lessonId,
        questionId: baseId,
        excludeIds,
        accessCode,
        sessionToken,
      });
      setTwinMap((prev) => ({ ...prev, [baseId]: res }));
      setTwinFeedbackMap((prev) => {
        const copy = { ...prev };
        delete copy[baseId];
        return copy;
      });
    } catch (err: any) {
      setErrorMsg(err?.message || "Chưa rút được câu tương tự đổi số 1–1.");
    } finally {
      setTwinLoadingForId(null);
    }
  };

  const triggerQuickAskForExercise = (exercise: any, fb?: any) => {
    const payload: QuickAskPrefillPayload = fb?.quickAskPrefill ?? {
      contextKind: "bank_question",
      contextId: Number(exercise.questionId),
      contextLabel: `${exercise.sgkBadge} (#${exercise.questionId})`,
      promptText: `Em đang làm ${exercise.sgkBadge}: "${String(exercise.promptTex ?? "").slice(
        0,
        140
      )}...". Nhờ Gia sư AI dò nháp từng bước và chỉ chỗ dễ mắc bẫy giúp em ạ!`,
    };
    if (onOpenQuickAsk) {
      onOpenQuickAsk(payload);
      return;
    }
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.setItem("ht-quick-ask-prefill", JSON.stringify(payload));
        window.dispatchEvent(new CustomEvent("ht-open-quick-ask", { detail: payload }));
      } catch {
        // ignore storage restrictions
      }
    }
  };

  if (loading && !room) {
    return (
      <div className="lsp-root lsp-focus-mode-v4" role="status" aria-live="polite">
        {onExitFocusMode ? (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "8px 12px", borderRadius: 12, background: "#0f241d", color: "#f8fafc" }}>
            <button
              type="button"
              onClick={onExitFocusMode}
              style={{ height: 34, padding: "0 12px", borderRadius: 9, border: "1px solid rgba(255,255,255,0.22)", background: "rgba(255,255,255,0.12)", color: "#fff", fontWeight: 800, fontSize: 12.5, cursor: "pointer" }}
            >
              ← Quay lại Sảnh Trên lớp
            </button>
            <span style={{ fontSize: 12.5, fontWeight: 700, opacity: 0.9 }}>Phòng học Focus Mode</span>
          </div>
        ) : null}
        <div className="lsp-card" style={{ marginTop: 10 }}>
          <strong>Đang mở Phòng học 4 bước…</strong>
          <span>Đang đồng bộ video phân cảnh, sổ tay công thức và khay bài tập thích ứng.</span>
        </div>
      </div>
    );
  }

  if (errorMsg && !room) {
    return (
      <div className="lsp-root lsp-focus-mode-v4" role="alert">
        <div className="lsp-card" style={{ display: "grid", gap: 10 }}>
          <strong>Chưa tải được dữ liệu Phòng học Focus Mode</strong>
          <p className="error" style={{ margin: 0 }}>{errorMsg}</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button type="button" className="primary" onClick={() => void fetchRoom()}>
              🔄 Tải lại Phòng học
            </button>
            {onExitFocusMode ? (
              <button type="button" className="secondary" onClick={onExitFocusMode}>
                ← Quay lại Sảnh Trên lớp
              </button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  if (!room || room.locked) {
    return (
      <div className="lsp-root lsp-focus-mode-v4" role="region" aria-label="Thông báo quyền truy cập Phòng học Focus Mode">
        <div className="lsp-card" style={{ display: "grid", gap: 12, padding: 18 }}>
          <strong style={{ fontSize: 16 }}>
            {room?.locked ? "🔒 Khóa học này cần mở khóa để học trọn bộ" : "Đang đồng bộ dữ liệu Phòng học Focus Mode"}
          </strong>
          <span style={{ fontSize: 14, color: "var(--lsp-muted, #475569)", lineHeight: 1.55 }}>
            {room?.message ||
              "Phiên học của khóa này chưa được kích hoạt hoặc vừa hết hạn. Em có thể bấm kiểm tra lại quyền mở khóa hoặc quay về Sảnh Trên lớp."}
          </span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {onExitFocusMode ? (
              <button type="button" className="secondary" onClick={onExitFocusMode}>
                ← Quay lại Sảnh Trên lớp
              </button>
            ) : null}
            <button type="button" className="secondary" onClick={() => void fetchRoom()}>
              🔄 Kiểm tra lại quyền mở khóa
            </button>
            {!hideExternalUpgradeCta && onRequestTierUpgrade ? (
              <button type="button" className="primary" onClick={onRequestTierUpgrade}>
                🔓 Mở khóa khóa học này
              </button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  const meta = room.lessonMeta;
  const s1 = room.step1Lecture;
  const s2 = room.step2QuickCheck;
  const s3 = room.step3Exercises;
  const s4 = room.step4Summary;
  const effectiveStep1VideoUrl = selectedRelatedVideoUrl || s1?.videoUrl || "";
  const embedVideo = effectiveStep1VideoUrl ? resolveEmbedVideoUrl(effectiveStep1VideoUrl) : null;

  const renderInteractiveQuestionBody = (
    ex: any,
    feedback: any,
    opts?: { isTwin?: boolean; baseQuestionId?: number }
  ) => {
    const qId = Number(ex.questionId);
    const qType = String(ex.questionType || "multiple_choice");
    const status = feedback?.status ?? ex.attemptState?.status ?? "unattempted";
    const explanationTex = feedback?.explanationTex ?? ex.explanationTex;
    const correctAnswerDisplay = feedback?.correctAnswerDisplay ?? ex.correctAnswerDisplay;
    const diagnosis = feedback?.diagnosis ?? ex.attemptState?.lastDiagnosis;
    const isBusy = exSubmittingId === qId;

    const canSubmit =
      qType === "multiple_choice"
        ? typeof mcDraft[qId] === "number"
        : qType === "true_false"
        ? (tfDraft[qId] ?? []).filter((v) => typeof v === "boolean").length >=
          Math.min(4, Math.max(1, (ex.options ?? []).length || 4))
        : qType === "short_answer"
        ? Boolean((shortDraft[qId] ?? "").trim())
        : true;

    return (
      <>
        {ex.sharedStemTex ? (
          <div className="lsp-callout" style={{ background: "var(--lsp-surface-alt)" }}>
            {MathOut(ex.sharedStemTex)}
          </div>
        ) : null}

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
          <div style={{ fontSize: "0.98rem", lineHeight: 1.65, flex: 1 }}>{MathOut(ex.promptTex)}</div>
          <QuestionReportIssueButtonV4
            courseId={courseId}
            lessonId={Number(room?.lessonMeta?.lessonId ?? activeLessonId ?? 0)}
            questionId={Number(ex.questionId ?? 0)}
            questionCode={String(ex.code ?? ex.sgkBadge ?? "")}
            promptSnapshotTex={String(ex.promptTex ?? "")}
            accessCode={accessCode}
            sessionToken={sessionToken}
          />
        </div>

        {/* 1. MULTIPLE CHOICE */}
        {qType === "multiple_choice" && (
          <div className="lsp-option-list" role="radiogroup" aria-label="Chọn 1 đáp án đúng">
            {(ex.options ?? []).map((optTex: string, idx: number) => {
              const letter = String.fromCharCode(65 + idx);
              const selected = mcDraft[qId] === idx;
              const isRight = correctAnswerDisplay === letter;
              const isWrongChosen = Boolean(correctAnswerDisplay) && selected && !isRight;
              return (
                <button
                  key={idx}
                  type="button"
                  className={`lsp-option-btn${selected ? " is-selected" : ""}${
                    isRight ? " is-right" : ""
                  }${isWrongChosen ? " is-wrong-choice" : ""}`}
                  onClick={() => setMcDraft((p) => ({ ...p, [qId]: idx }))}
                >
                  <span className="lsp-option-letter">{letter}</span>
                  <span style={{ flex: 1 }}>{MathOut(optTex)}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* 2. TRUE / FALSE 4 MỆNH ĐỀ */}
        {qType === "true_false" && (
          <div className="lsp-tf-grid">
            {(ex.options ?? []).map((stmtTex: string, idx: number) => {
              const label = String.fromCharCode(97 + idx);
              const currentVal = tfDraft[qId]?.[idx] ?? null;
              const stmtFb = feedback?.statementResults?.[idx];
              return (
                <div key={idx} className="lsp-tf-row">
                  <div>
                    <strong>{label}) </strong>
                    {MathOut(stmtTex)}
                    {stmtFb && !stmtFb.correct && stmtFb.diagnosis ? (
                      <div style={{ marginTop: 4, fontSize: "0.81rem", color: "var(--lsp-err)" }}>
                        ↳ {MathOut(stmtFb.diagnosis)}
                      </div>
                    ) : null}
                  </div>
                  <div className="lsp-tf-toggle-pair">
                    <button
                      type="button"
                      className={`lsp-tf-btn${currentVal === true ? " is-true-active" : ""}`}
                      onClick={() =>
                        setTfDraft((p) => {
                          const arr = [...(p[qId] ?? [null, null, null, null])];
                          arr[idx] = true;
                          return { ...p, [qId]: arr };
                        })
                      }
                    >
                      Đúng
                    </button>
                    <button
                      type="button"
                      className={`lsp-tf-btn${currentVal === false ? " is-false-active" : ""}`}
                      onClick={() =>
                        setTfDraft((p) => {
                          const arr = [...(p[qId] ?? [null, null, null, null])];
                          arr[idx] = false;
                          return { ...p, [qId]: arr };
                        })
                      }
                    >
                      Sai
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* 3. SHORT ANSWER (TRẢ LỜI NGẮN — HỖ TRỢ DẤU PHẨY & DẤU CHẤM) */}
        {qType === "short_answer" && (
          <div className="lsp-short-wrap">
            <input
              type="text"
              inputMode="decimal"
              className="lsp-short-input"
              placeholder="Nhập đáp số (VD: -0,375 hoặc 1403)"
              value={shortDraft[qId] ?? ""}
              onChange={(e) => setShortDraft((p) => ({ ...p, [qId]: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && canSubmit && !isBusy) {
                  void submitExercise(ex, "submit", opts);
                }
              }}
            />
            <div className="lsp-keypad-mini" aria-label="Phím nhanh ký hiệu số">
              {["-", ",", "/"].map((sym) => (
                <button
                  key={sym}
                  type="button"
                  className="lsp-key-btn"
                  onClick={() =>
                    setShortDraft((p) => ({ ...p, [qId]: `${p[qId] ?? ""}${sym}` }))
                  }
                >
                  {sym}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 4. ESSAY (TỰ LUẬN SGK CHỐT ĐÁP SỐ / TỰ ĐỐI CHIẾU RUBRIC + HỎI AI) */}
        {qType === "essay" && (
          <div style={{ display: "grid", gap: 10 }}>
            <input
              type="text"
              className="lsp-short-input"
              placeholder="Đáp số cuối cùng trên giấy nháp (nếu là bài tính toán)"
              value={essayFinalDraft[qId] ?? ""}
              onChange={(e) => setEssayFinalDraft((p) => ({ ...p, [qId]: e.target.value }))}
            />
            <div className="lsp-chip-group" role="group" aria-label="Tự đánh giá bài làm tự luận">
              {(
                [
                  { key: "matched", label: "✓ Đã trình bày ra nháp & khớp hướng" },
                  { key: "partial", label: "~ Đúng ý chính nhưng còn lấn cấn" },
                  { key: "need_help", label: "? Cần xem bài giải mẫu & hỏi AI" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  className={`lsp-filter-chip${
                    (essayRubricDraft[qId] ?? "matched") === opt.key ? " is-active" : ""
                  }`}
                  onClick={() => setEssayRubricDraft((p) => ({ ...p, [qId]: opt.key }))}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* PROGRESSIVE 1-LINE HINT */}
        {hintOpenMap[qId] && ex.hintTex ? (
          <div className="lsp-callout lsp-callout-hint">
            <strong>💡 Gợi ý mở hướng: </strong>
            {MathOut(ex.hintTex)}
          </div>
        ) : null}

        {/* PRIMARY ACTION TOOLBAR */}
        <div className="lsp-toolbar">
          <button
            type="button"
            className="primary"
            disabled={!canSubmit || isBusy}
            onClick={() => void submitExercise(ex, "submit", opts)}
          >
            {isBusy
              ? "Đang chấm…"
              : qType === "essay"
              ? "Chốt bước làm & đối chiếu lời giải mẫu"
              : "Chấm bài ngay"}
          </button>

          {ex.hintTex ? (
            <button
              type="button"
              className="secondary"
              onClick={() => setHintOpenMap((p) => ({ ...p, [qId]: !p[qId] }))}
            >
              {hintOpenMap[qId] ? "Ẩn gợi ý" : "💡 Gợi ý 1 dòng"}
            </button>
          ) : null}

          {ex.casioSkill ? (
            <button
              type="button"
              className="secondary"
              onClick={() => setCasioDrawerOpen((o) => !o)}
            >
              🖩 {casioDrawerOpen ? "Đóng máy Casio" : `Bấm máy Casio (${ex.casioSkill.code})`}
            </button>
          ) : null}

          {!explanationTex && !opts?.isTwin ? (
            <button
              type="button"
              className="secondary"
              disabled={isBusy}
              onClick={() => void submitExercise(ex, "peek_solution", opts)}
              title="Xem lời giải trước khi tự làm đúng sẽ cần làm thêm 1 câu đổi số 1–1 để tính 100% điểm vững"
            >
              📖 Mở lời giải mẫu
            </button>
          ) : null}

          <button
            type="button"
            className="secondary"
            onClick={() => triggerQuickAskForExercise(ex, feedback)}
          >
            💬 Chụp nháp hỏi Gia sư AI câu này
          </button>
        </div>

        {/* FEEDBACK & DIAGNOSIS & FULL SOLUTION */}
        {(feedback || status !== "unattempted") && (
          <div style={{ display: "grid", gap: 10 }}>
            {feedback?.actionKind === "submit" ? (
              <div
                className={`lsp-callout ${
                  feedback.correct ? "lsp-callout-ok" : "lsp-callout-err"
                }`}
              >
                <strong>
                  {feedback.correct
                    ? "✓ Chính xác! Em đã nắm chắc bước giải của bài này."
                    : `✗ Chưa chính xác — Đáp án chuẩn: ${correctAnswerDisplay}`}
                </strong>
                {diagnosis ? <div style={{ marginTop: 6 }}>{MathOut(diagnosis)}</div> : null}
              </div>
            ) : correctAnswerDisplay ? (
              <div className="lsp-callout lsp-callout-warn">
                <strong>Đáp án chuẩn: </strong>
                {MathOut(correctAnswerDisplay)}
              </div>
            ) : null}

            {(feedback?.promptTwinToLockMastery || status === "peeked") && !opts?.isTwin ? (
              <div className="lsp-callout lsp-callout-warn">
                <strong>🔄 Khóa chắc 100% điểm vững: </strong>
                Em đã mở xem lời giải mẫu trước khi tự giải đúng. Hãy bấm{" "}
                <b>Làm câu tương tự đổi số 1–1</b> bên dưới và tự làm đúng để hệ thống nâng mức vững
                câu này lên 100% nhé!
              </div>
            ) : null}

            {explanationTex ? (
              <div className="lsp-solution-box">
                <div style={{ fontWeight: 800, marginBottom: 6 }}>
                  📘 Lời giải chi tiết & Bảng biến thiên / Hình vẽ chuẩn:
                </div>
                {MathOut(explanationTex)}
              </div>
            ) : null}

            {!opts?.isTwin ? (
              <div className="lsp-toolbar">
                {ex.hasTwin ? (
                  <button
                    type="button"
                    className="primary"
                    disabled={twinLoadingForId === qId}
                    onClick={() => void handleLoadTwin(ex)}
                  >
                    {twinLoadingForId === qId
                      ? "Đang sinh câu đổi số…"
                      : twinMap[qId]
                      ? "🔄 Đổi sang câu tương tự 1–1 khác"
                      : "🔄 Làm câu tương tự đổi số 1–1"}
                  </button>
                ) : null}

                {ex.solutionVideo ? (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() =>
                      setOpenSolutionVideoForId((cur) => (cur === qId ? null : qId))
                    }
                  >
                    🎬{" "}
                    {openSolutionVideoForId === qId
                      ? "Ẩn video thầy chữa câu này"
                      : "Xem video thầy chữa câu này"}
                  </button>
                ) : null}
              </div>
            ) : null}

            {!opts?.isTwin && openSolutionVideoForId === qId && ex.solutionVideo ? (
              <div className="lsp-video-frame" style={{ marginTop: 4 }}>
                <video
                  controls
                  playsInline
                  preload="metadata"
                  src={resolveEmbedVideoUrl(String(ex.solutionVideo.videoUrl ?? "")).url}
                />
              </div>
            ) : null}
          </div>
        )}
      </>
    );
  };

  const hasAttemptedExercises = Boolean(
    (s3?.solvedCount ?? 0) > 0 ||
      (s3?.items ?? []).some((item: any) => {
        const st = exFeedbackMap[item.questionId]?.status ?? item.attemptState?.status ?? "unattempted";
        return st !== "unattempted";
      }),
  );
  const hasAttemptedLesson = Boolean(
    s1?.videoCompleted ||
      Number(s1?.maxWatchedPct ?? 0) > 0 ||
      s2?.attempted ||
      Boolean(qcResult) ||
      hasAttemptedExercises ||
      s4?.lessonCompleted,
  );

  const v4Data = v4Override ?? room?.v4 ?? null;
  const focusNextActionLabel =
    activeStep === 1
      ? "Việc tiếp theo: Chốt lý thuyết (Bước 2)"
      : activeStep === 2
        ? essayModeEnabled
          ? "Việc tiếp theo: Bài tập & Tự luận 3 bước (Bước 3)"
          : "Việc tiếp theo: Khay bài tập trắc nghiệm (Bước 3)"
        : activeStep === 3
          ? "Việc tiếp theo: Tổng kết qua bài (Bước 4)"
          : s4?.nextLesson
            ? `Qua bài kế: ${s4.nextLesson.title}`
            : "Ôn lại Gói bài tập";

  const triggerFocusNextAction = () => {
    if (activeStep === 1) selectStep(2);
    else if (activeStep === 2) selectStep(3);
    else if (activeStep === 3) selectStep(4);
    else if (s4?.nextLesson) {
      desiredStepAfterFetchRef.current = 1;
      setActiveLessonId(Number(s4.nextLesson.lessonId));
      setActiveStep(1);
    } else {
      selectStep(3);
    }
  };

  void activeChapterOutline;
  const totalSyllabusCount = (room.syllabus ?? []).length;
  const completedSyllabusCount = (room.syllabus ?? []).filter((x: any) => x.lessonCompleted).length;

  return (
    <div className="lsp-root lsp-focus-mode-v4" aria-label="Phòng học Focus Mode chuẩn SGK Kết nối tri thức">
      <FocusModeTopBarV4
        courseTitle={String(meta?.chapterTitle || meta?.gradeLabel || "Phòng học Focus Mode")}
        lessonTitle={String(meta?.displayTitle || meta?.title || "")}
        activeStep={activeStep}
        masteryPct={hasAttemptedLesson ? Number(s4?.masteryPct ?? 0) : 0}
        lessonCompleted={Boolean(s4?.lessonCompleted)}
        nextActionLabel={focusNextActionLabel}
        onTriggerNextAction={triggerFocusNextAction}
        syllabusOpen={controlDrawerOpen}
        onToggleSyllabus={() => {
          setControlDrawerOpen(true);
          pushHistoryDetail({ kind: "student-focus-sublayer", id: courseId, subKey: "drawer" });
        }}
        onOpenFormulaDrawer={() => {
          setFormulaDrawerOpen(true);
          pushHistoryDetail({ kind: "student-focus-sublayer", id: courseId, subKey: "formula" });
        }}
        onExitFocusMode={onExitFocusMode}
        onOpenExamSlotsView={onOpenExamSlotsView}
        isFreeTrialFirstLesson={Boolean(freeTrialFirstLesson || room?.isFreeTrialFirstLesson)}
        onRequestUnlockCourse={!hideExternalUpgradeCta ? onRequestTierUpgrade : undefined}
        v4Data={v4Data}
        courseId={courseId}
        accessCode={accessCode}
        sessionToken={sessionToken}
        onChuyenDeToggled={(nextV4) => setV4Override(nextV4)}
      />

      <FocusControlDrawerV4
        open={controlDrawerOpen}
        onClose={() => {
          if (!closeHistoryDetail({ kind: "student-focus-sublayer", id: courseId, subKey: "drawer" })) {
            setControlDrawerOpen(false);
          }
        }}
        meta={meta}
        tier={tier}
        enrolledTier={room?.enrolledTier}
        onSelectTier={(nextTier) => setTier(nextTier)}
        masteryPct={Number(s4?.masteryPct ?? 0)}
        lessonCompleted={Boolean(s4?.lessonCompleted)}
        hasAttemptedLesson={hasAttemptedLesson}
        groupedSyllabus={groupedSyllabus}
        totalLessons={totalSyllabusCount}
        completedLessons={completedSyllabusCount}
        activeLessonId={Number(meta?.lessonId ?? activeLessonId ?? 0)}
        onSelectLesson={(lid) => {
          desiredStepAfterFetchRef.current = 1;
          setActiveLessonId(lid);
        }}
        onOpenFormulaDrawer={() => setFormulaDrawerOpen(true)}
        hasOnePagePdf={true}
        onOpenOnePagePdf={() => setOnePageSheetModalOpenV51(true)}
        onOpenCasioInline={() => {
          openCasioDrawer({ model: casioModel });
        }}
        desktopPinnedSyllabus={sidebarOpen}
        onToggleDesktopPin={() => setSidebarOpen((o) => !o)}
        isFreeTrialFirstLesson={Boolean(freeTrialFirstLesson || room?.isFreeTrialFirstLesson)}
        onRequestUnlockCourse={!hideExternalUpgradeCta ? onRequestTierUpgrade : undefined}
        onOpenExamSlotsView={onOpenExamSlotsView}
        v4Data={v4Data}
        courseId={courseId}
        accessCode={accessCode}
        sessionToken={sessionToken}
        onChuyenDeToggled={(nextV4) => setV4Override(nextV4)}
      />

      <FormulaHandbookDrawerV4
        open={formulaDrawerOpen}
        onClose={() => setFormulaDrawerOpen(false)}
        contextualCards={v4Data?.contextualFormulaCards ?? []}
        allCards={v4Data?.allFormulaCards ?? []}
      />

      {Number(room?.effectiveCourseId ?? courseId ?? 0) > 0 && !ownerPreview ? (
        <AdaptiveCourseGrowthBannerV5
          courseId={Number(room?.effectiveCourseId ?? courseId)}
          courseTitle={meta?.chapterTitle || meta?.gradeLabel}
          v5Data={room?.v5Adaptive}
          accessCode={accessCode}
          sessionToken={sessionToken}
          isFreeTrial={Boolean(freeTrialFirstLesson || room?.isFreeTrialFirstLesson)}
          completedLessonsCount={completedSyllabusCount}
          totalLessonsCount={totalSyllabusCount}
          onOpenExamSlotsView={onOpenExamSlotsView}
          onOpenDiagnostic={(m) => {
            setDiagModalModeV5(m);
            setDiagModalOpenV5(true);
          }}
          onSelectLessonId={(lid) => {
            if (lid > 0) {
              desiredStepAfterFetchRef.current = 1;
              setActiveLessonId(lid);
            }
          }}
          onSeekVideoSec={(sec) => {
            setActiveStep(1);
            handleSeekScene(sec);
          }}
          onSetVideoSpeed={(spd) => {
            setActiveStep(1);
            handleChangeSpeed(spd);
          }}
          onRefreshRoom={() => void fetchRoom({ keepStep: true })}
        />
      ) : null}

      <CourseDiagnosticModalV5
        open={diagModalOpenV5}
        courseId={Number(room?.effectiveCourseId ?? courseId ?? 0)}
        courseTitle={meta?.chapterTitle || meta?.title}
        mode={diagModalModeV5}
        accessCode={accessCode}
        sessionToken={sessionToken}
        onClose={() => setDiagModalOpenV5(false)}
        onCompletedAndSelectTopic={({ lessonId: targetLid }) => {
          if (targetLid && Number(targetLid) > 0 && Number(targetLid) !== Number(activeLessonId)) {
            desiredStepAfterFetchRef.current = 1;
            setActiveLessonId(Number(targetLid));
          } else {
            void fetchRoom({ keepStep: true });
          }
        }}
      />

      <div className={`lsp-workspace${!sidebarOpen ? " is-sidebar-collapsed" : ""}`}>
        {/* OPTIONAL DESKTOP PINNED SYLLABUS (NEVER AUTO-EXPANDED ON PHONE) */}
        {sidebarOpen && (
          <aside className="lsp-syllabus lsp-hide-on-phone" aria-label="Mục lục chương và bài học">
            <div className="lsp-syllabus-head">
              <h3>Lộ trình {meta?.gradeLabel}</h3>
              <small style={{ color: "var(--lsp-muted)", fontWeight: 700 }}>
                {completedSyllabusCount}/{totalSyllabusCount} bài đạt
              </small>
            </div>
            {groupedSyllabus.map((grp, gIdx) => (
              <div key={gIdx} className="lsp-chapter-group">
                <div className="lsp-chapter-label">
                  {typeof grp.chapterTitle === "string" && (grp.chapterTitle.includes("$") || grp.chapterTitle.includes("\\"))
                    ? <MathText>{grp.chapterTitle}</MathText>
                    : grp.chapterTitle}
                </div>
                {grp.lessons.map((les: any) => {
                  const isActive = Number(les.lessonId) === Number(meta?.lessonId);
                  return (
                    <button
                      key={les.lessonId}
                      type="button"
                      className={`lsp-lesson-item${isActive ? " is-active" : ""}${les.lessonCompleted ? " is-done" : ""}`}
                      onClick={() => {
                        desiredStepAfterFetchRef.current = 1;
                        setActiveLessonId(Number(les.lessonId));
                      }}
                    >
                      <span className="lsp-lesson-num">
                        {les.lessonCompleted ? "✓" : String(les.orderIndex).padStart(2, "0")}
                      </span>
                      <span className="lsp-lesson-meta">
                        <strong>
                          {typeof les.title === "string" && (les.title.includes("$") || les.title.includes("\\"))
                            ? <MathText>{les.title}</MathText>
                            : les.title}
                        </strong>
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
          </aside>
        )}

        {/* RIGHT 4-STEP STAGE — VIDEO APPEARS IMMEDIATELY ABOVE THE FOLD */}
        <div className="lsp-stage">
          {room?.redirectedFromTripwire ? (
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 6,
                padding: "5px 10px",
                marginBottom: 6,
                borderRadius: 10,
                background: "#eff6ff",
                border: "1px solid #bfdbfe",
                fontSize: 11.5,
              }}
              aria-label="Chọn 1 trong 7 khóa học của Vé 7 ngày"
            >
              <strong style={{ color: "#1e40af" }}>🎫 Vé 7 ngày (chọn 1/7 khóa đồng bộ Lý thuyết &amp; Bộ đề):</strong>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                {(
                  [
                    { key: "tn", label: "TN THPT", match: /tốt nghiệp|thpt/i },
                    { key: "vact", label: "V-ACT", match: /v-?act|đhqg/i },
                    { key: "hsca", label: "H-SCA", match: /h-?sca|sư phạm/i },
                    { key: "sat", label: "Digital SAT", match: /sat/i },
                    { key: "toan_12", label: "Toán 12", match: /toán 12|lớp 12/i },
                    { key: "toan_11", label: "Toán 11", match: /toán 11|lớp 11/i },
                    { key: "toan_10", label: "Toán 10", match: /toán 10|lớp 10/i },
                  ] as const
                ).map((item) => {
                  const curCourseHay = `${v4Data?.courseTitle ?? ""} ${meta?.gradeLabel ?? ""}`;
                  const isActiveTarget =
                    item.key === "toan_12"
                      ? /lớp 12/i.test(String(meta?.gradeLabel ?? "")) && !/tốt nghiệp|thpt|v-?act|h-?sca|sat/i.test(String(v4Data?.courseTitle ?? ""))
                      : item.match.test(curCourseHay);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      disabled={switchingTripwireTargetV51}
                      onClick={async () => {
                        setSwitchingTripwireTargetV51(true);
                        try {
                          await fetch("/actions", {
                            method: "POST",
                            credentials: "same-origin",
                            headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
                            body: JSON.stringify({
                              action: "setStudentTripwireTarget",
                              args: { target: item.key, accessCode, sessionToken },
                            }),
                          });
                          window.dispatchEvent(new CustomEvent("ht-tripwire-target-changed", { detail: { target: item.key } }));
                        } finally {
                          setSwitchingTripwireTargetV51(false);
                        }
                      }}
                      style={{
                        padding: "2px 8px",
                        borderRadius: 999,
                        border: isActiveTarget ? "1.5px solid #1d4ed8" : "1px solid #cbd5e1",
                        background: isActiveTarget ? "#1d4ed8" : "#ffffff",
                        color: isActiveTarget ? "#ffffff" : "#334155",
                        fontWeight: 800,
                        fontSize: 11,
                        cursor: "pointer",
                      }}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <nav className="lsp-compact-stepper" role="tablist" aria-label="4 bước học tập tuần tự" style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <button
              type="button"
              role="tab"
              data-step="1"
              aria-selected={activeStep === 1}
              className={`lsp-compact-step-btn${activeStep === 1 ? " is-active" : ""}${s1?.videoCompleted ? " is-done" : ""}`}
              onClick={() => selectStep(1)}
            >
              <span>{s1?.videoCompleted ? "✓" : "1."}</span>
              <span>Video Lý thuyết</span>
            </button>

            <span aria-hidden="true" style={{ color: "#64748b", fontWeight: 900, fontSize: 12, flexShrink: 0 }}>→</span>

            <button
              type="button"
              role="tab"
              data-step="2"
              aria-selected={activeStep === 2}
              className={`lsp-compact-step-btn${activeStep === 2 ? " is-active" : ""}${s2?.passed ? " is-done" : ""}`}
              onClick={() => selectStep(2)}
            >
              <span>{s2?.passed ? "✓" : "2."}</span>
              <span>Khảo Lý thuyết</span>
            </button>

            <span aria-hidden="true" style={{ color: "#64748b", fontWeight: 900, fontSize: 12, flexShrink: 0 }}>→</span>

            <button
              type="button"
              role="tab"
              data-step="3"
              aria-selected={activeStep === 3}
              className={`lsp-compact-step-btn${activeStep === 3 ? " is-active" : ""}${
                s3?.totalCount > 0 && s3.solvedCount >= Math.ceil(s3.totalCount * 0.7) ? " is-done" : ""
              }`}
              onClick={() => selectStep(3)}
            >
              <span>
                {s3?.totalCount > 0 && s3.solvedCount >= Math.ceil(s3.totalCount * 0.7) ? "✓" : "3."}
              </span>
              <span>Bài tập{s3?.totalCount ? ` (${s3.totalCount})` : ""}</span>
            </button>

            <span aria-hidden="true" style={{ color: "#64748b", fontWeight: 900, fontSize: 12, flexShrink: 0 }}>→</span>

            <button
              type="button"
              role="tab"
              data-step="4"
              aria-selected={activeStep === 4}
              className={`lsp-compact-step-btn${activeStep === 4 ? " is-active" : ""}${s4?.lessonCompleted ? " is-done" : ""}`}
              onClick={() => selectStep(4)}
            >
              <span>{s4?.lessonCompleted ? "✓" : "4."}</span>
              <span>Qua bài{hasAttemptedLesson ? ` · ${s4?.masteryPct ?? 0}%` : ""}</span>
            </button>
          </nav>

          {errorMsg ? <p className="error">{errorMsg}</p> : null}

          {/* ==================== BƯỚC 1: VIDEO PHÂN CẢNH & PHIẾU PDF 1 TRANG ==================== */}
          {activeStep === 1 && (
            <section className="lsp-card" data-step-panel="1" aria-label="Bước 1: Video bài giảng phân cảnh và Phiếu PDF 1 trang">
              <div className="lsp-video-frame" ref={videoContainerRef}>
                {embedVideo ? (
                  embedVideo.kind === "iframe" ? (
                    <iframe
                      src={embedVideo.url}
                      title={meta?.title}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  ) : (
                    <PinchZoomVideoBox style={{ width: "100%", height: "100%" }}>
                      <video
                        key={`${embedVideo.url}#${videoRetryNonce}`}
                        ref={videoElRef}
                        controls
                        playsInline
                        preload="metadata"
                        src={
                          videoRetryNonce > 0
                            ? `${embedVideo.url}${embedVideo.url.includes("?") ? "&" : "?"}retry=${videoRetryNonce}`
                            : embedVideo.url
                        }
                        onLoadedMetadata={() => {
                          setVideoLoadError(false);
                          const v = videoElRef.current;
                          if (v && s1?.resumeSec > 5 && s1.resumeSec < (v.duration || 99999) - 10) {
                            v.currentTime = s1.resumeSec;
                          }
                        }}
                        onError={() => setVideoLoadError(true)}
                        onTimeUpdate={handleVideoTimeUpdate}
                      >
                        Trình duyệt không hỗ trợ phát video trực tiếp.
                      </video>
                      {videoLoadError ? (
                        <div
                          style={{
                            position: "absolute",
                            inset: 0,
                            background: "rgba(11, 17, 32, 0.88)",
                            color: "#f8fafc",
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 10,
                            padding: 18,
                            textAlign: "center",
                          }}
                        >
                          <strong>Kết nối phát video đang chập chờn trên mạng hiện tại</strong>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
                            <button
                              type="button"
                              className="primary"
                              onClick={() => {
                                setVideoLoadError(false);
                                setVideoRetryNonce((n) => n + 1);
                              }}
                            >
                              ↻ Tải lại nguồn phát video
                            </button>
                            <button
                              type="button"
                              className="secondary"
                              onClick={() => setShowInlineFormulas(true)}
                            >
                              📐 Mở ngay công thức bài này
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </PinchZoomVideoBox>
                  )
                ) : (
                  <div
                    style={{
                      height: "100%",
                      color: "#e2e8f0",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 8,
                      padding: 24,
                    }}
                  >
                    <strong>Video bài giảng đang được đồng bộ</strong>
                    <span style={{ fontSize: "0.86rem", opacity: 0.8 }}>
                      Em có thể xem Phiếu công thức 1 trang bên dưới và chuyển thẳng sang Bước 2.
                    </span>
                  </div>
                )}
              </div>

              {Array.isArray(s1?.relatedVideos) && s1.relatedVideos.length > 1 ? (
                <div
                  style={{
                    display: "flex",
                    gap: 6,
                    overflowX: "auto",
                    paddingBottom: 2,
                    WebkitOverflowScrolling: "touch",
                  }}
                  aria-label="Chọn video bài giảng và ví dụ chữa mẫu"
                >
                  {s1.relatedVideos.map((rv: any, idx: number) => {
                    const isCur =
                      (selectedRelatedVideoUrl && selectedRelatedVideoUrl === rv.videoUrl) ||
                      (!selectedRelatedVideoUrl && idx === 0);
                    return (
                      <button
                        key={rv.id ?? idx}
                        type="button"
                        onClick={() => {
                          setVideoLoadError(false);
                          setSelectedRelatedVideoUrl(String(rv.videoUrl));
                        }}
                        style={{
                          flex: "0 0 auto",
                          padding: "5px 10px",
                          borderRadius: 999,
                          fontSize: 12,
                          fontWeight: 700,
                          border: isCur ? "1.5px solid #0b6b4f" : "1px solid #cbd5e1",
                          background: isCur ? "#ecfdf5" : "#ffffff",
                          color: isCur ? "#065f46" : "#334155",
                          cursor: "pointer",
                          maxWidth: 260,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                        title={rv.title}
                      >
                        🎬 {/^Phần\s*\d+\s*\/\s*\d+/i.test(String(rv.title ?? "")) ? rv.title : `Video ${idx + 1}: ${rv.title}`}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {embedVideo?.kind === "video" && (
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, padding: "2px 2px 0" }}>
                  <small style={{ color: "var(--lsp-muted)", fontWeight: 700 }}>
                    {s1?.videoCompleted
                      ? "✓ Đã ghi nhận hoàn thành video bài giảng"
                      : `Đã xem tối đa ${s1?.maxWatchedPct ?? 0}% (đạt 80% tự tích xanh · chỉnh tốc độ ngay trên khung video)`}
                  </small>
                </div>
              )}

              {/* Slot Hỏi Gia sư AI ngay tại khung hình video */}
              {s1?.videoUrl && meta?.lessonId && renderVideoStepTutor
                ? renderVideoStepTutor({
                    videoContainerRef,
                    lessonId: Number(meta.lessonId),
                  })
                : null}

              {/* Thanh mốc phân cảnh (sceneTimeline) */}
              {sceneTimeline.length > 0 && (
                <div className="lsp-scenes-box">
                  <div className="lsp-scenes-head">
                    <span>🎬 Mốc phân cảnh bài giảng (bấm để tua thẳng tới phần cần xem)</span>
                    <small>{sceneTimeline.length} phần</small>
                  </div>
                  <div className="lsp-scenes-grid">
                    {sceneTimeline.map((sc) => {
                      const isCur = currentSceneNumber === sc.scene;
                      return (
                        <button
                          key={sc.scene}
                          type="button"
                          className={`lsp-scene-chip${isCur ? " is-current" : ""}`}
                          onClick={() => handleSeekScene(sc.startSec)}
                        >
                          <span className="lsp-scene-time">{formatClock(sc.startSec)}</span>
                          <span>{sc.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Phiếu Tóm Tắt 1 Trang A4 (Bấm vào thẻ hoặc nút đều mở ngay Cửa sổ A4 tương tác + In PDF ở 100% bài học!) */}
              <div
                className="lsp-pdf-box"
                role="button"
                tabIndex={0}
                onClick={() => setOnePageSheetModalOpenV51(true)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setOnePageSheetModalOpenV51(true);
                  }
                }}
                style={{ cursor: "pointer" }}
              >
                <div className="lsp-pdf-row">
                  <div>
                    <strong style={{ display: "block", fontSize: "0.96rem", color: "#065f46" }}>
                      📄 Phiếu Tóm Tắt Công Thức &amp; Sơ Đồ Giải Nhanh (1 Trang A4)
                    </strong>
                    <span style={{ fontSize: "0.83rem", color: "var(--lsp-muted)" }}>
                      Bấm để mở ngay trang A4 tổng hợp định lý, công thức &amp; in ra giấy / lưu PDF đối chiếu khi làm bài.
                    </span>
                  </div>
                  <div className="lsp-toolbar" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="primary"
                      onClick={() => setOnePageSheetModalOpenV51(true)}
                    >
                      📄 Mở Phiếu Tóm Tắt 1 Trang A4
                    </button>
                    {s1?.onePageSheet?.available && s1?.onePageSheet?.pdfUrl ? (
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => handleOpenOnePagePdf(s1.onePageSheet.pdfUrl)}
                      >
                        ⬇ Tải PDF gốc
                      </button>
                    ) : null}
                    {(s1?.onePageSheet?.keyFormulasTex?.length ?? 0) > 0 ? (
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => setShowInlineFormulas((v) => !v)}
                      >
                        {showInlineFormulas
                          ? "Thu gọn tại chỗ"
                          : `Xem nhanh (${s1.onePageSheet.keyFormulasTex.length})`}
                      </button>
                    ) : null}
                  </div>
                </div>

                {showInlineFormulas && (s1?.onePageSheet?.keyFormulasTex?.length ?? 0) > 0 && (
                  <div className="lsp-formula-list">
                    {s1.onePageSheet.keyFormulasTex
                      .flatMap((fTex: string) => splitCompoundDisplayFormulaTex(fTex))
                      .map((subTex: string, idx: number) => (
                        <div key={idx} className="lsp-formula-item">
                          {MathOut(subTex.includes("$") ? subTex : `$$${subTex}$$`)}
                        </div>
                      ))}
                  </div>
                )}
              </div>

              <div className="lsp-toolbar" style={{ justifyContent: "flex-end" }}>
                <button
                  type="button"
                  className="primary"
                  onClick={() => selectStep(s2?.total > 0 ? 2 : 3)}
                >
                  Tiếp tục sang Bước {s2?.total > 0 ? "2: Khảo Lý thuyết →" : "3: Luyện Bài tập →"}
                </button>
              </div>
            </section>
          )}

          {/* ==================== BƯỚC 2: KHẢO LÝ THUYẾT (ĐỊNH NGHĨA & ĐIỀU KIỆN CÔNG THỨC) ==================== */}
          {activeStep === 2 && (
            <section className="lsp-card" data-step-panel="2" aria-label="Bước 2: Khảo Lý thuyết và điều kiện công thức">
              <div>
                <h3 style={{ margin: "0 0 4px" }}>⚡ Bước 2: Khảo Lý Thuyết &amp; Điều Kiện Công Thức</h3>
                <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--lsp-muted)" }}>
                  Khảo nhanh định lý, điều kiện xác định và bẫy công thức cốt lõi (không phải bài tập tính toán dài — bài tập thực hành nằm ở Bước 3).
                </p>
              </div>

              {(s2?.cards?.length ?? 0) === 0 ? (
                <div className="lsp-callout lsp-callout-ok">
                  Bài học này chuyển thẳng vào thực hành trên khay bài tập SGK.
                </div>
              ) : (
                (s2.cards as any[]).map((card, cIdx) => {
                  const resItem = qcResult?.results?.find((r: any) => r.id === card.id);
                  const revealedCorrectIdx =
                    typeof resItem?.correctIndex === "number"
                      ? resItem.correctIndex
                      : typeof card.correctIndex === "number"
                      ? card.correctIndex
                      : null;
                  const tip = resItem?.tipTex ?? card.tipTex;
                  const formula = resItem?.formulaTex ?? card.formulaTex;

                  return (
                    <div
                      key={card.id}
                      className={`lsp-q-card${
                        resItem ? (resItem.correct ? " is-correct" : " is-wrong") : ""
                      }`}
                    >
                      <div style={{ fontWeight: 800 }}>
                        Câu chốt {cIdx + 1}/{s2.cards.length}:{" "}
                        <span style={{ fontWeight: 500 }}>{MathOut(card.promptTex)}</span>
                      </div>
                      <div className="lsp-option-list">
                        {(card.options ?? []).map((opt: string, oIdx: number) => {
                          const selected = qcSelections[card.id] === oIdx;
                          const isRight =
                            revealedCorrectIdx !== null && revealedCorrectIdx === oIdx;
                          const isWrong =
                            revealedCorrectIdx !== null && selected && !isRight;
                          return (
                            <button
                              key={oIdx}
                              type="button"
                              className={`lsp-option-btn${selected ? " is-selected" : ""}${
                                isRight ? " is-right" : ""
                              }${isWrong ? " is-wrong-choice" : ""}`}
                              onClick={() =>
                                setQcSelections((prev) => ({ ...prev, [card.id]: oIdx }))
                              }
                            >
                              <span className="lsp-option-letter">
                                {String.fromCharCode(65 + oIdx)}
                              </span>
                              <span style={{ flex: 1 }}>{MathOut(opt)}</span>
                            </button>
                          );
                        })}
                      </div>

                      {revealedCorrectIdx !== null && (tip || formula) ? (
                        <div className="lsp-callout lsp-callout-hint">
                          {formula ? (
                            <div style={{ marginBottom: 4 }}>
                              <strong>Công thức gốc: </strong>
                              {MathOut(formula.includes("$") ? formula : `$${formula}$`)}
                            </div>
                          ) : null}
                          {tip ? (
                            <div>
                              <strong>💡 Mẹo nhớ tránh bẫy: </strong>
                              {MathOut(tip)}
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}

              <div className="lsp-toolbar" style={{ justifyContent: "space-between" }}>
                <button type="button" className="secondary" onClick={() => selectStep(1)}>
                  ← Quay lại Video & Phiếu PDF
                </button>
                <div className="lsp-toolbar">
                  {(s2?.cards?.length ?? 0) > 0 && (
                    <button
                      type="button"
                      className="primary"
                      disabled={
                        qcSubmitting ||
                        Object.keys(qcSelections).length < (s2?.cards?.length ?? 0)
                      }
                      onClick={() => void handleSubmitQuickCheck()}
                    >
                      {qcSubmitting ? "Đang chấm…" : "Chấm chốt lý thuyết"}
                    </button>
                  )}
                  <button
                    type="button"
                    className={s2?.passed || qcResult?.passed ? "primary" : "secondary"}
                    onClick={() => selectStep(3)}
                  >
                    Sang Bước 3: Luyện Bài tập →
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* ==================== BƯỚC 3: KHAY BÀI TẬP SGK & ĐỔI SỐ 1-1 ==================== */}
          {activeStep === 3 && (
            <section className="lsp-card" data-step-panel="3" aria-label="Bước 3: Khay bài tập SGK chấm tự động và đổi số 1-1">
              <div className="lsp-ex-filter-row">
                <div style={{ display: "grid", gap: 6 }}>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                    <h3 style={{ margin: 0 }}>
                      ✍️ Bài Tập {tier === "sbt" ? "Mức 2: Thực chiến" : "Mức 1: Cơ bản"}
                    </h3>
                    <div
                      role="group"
                      aria-label="Chọn Mức 1 Cơ bản hoặc Mức 2 Thực chiến"
                      style={{
                        display: "inline-flex",
                        gap: 4,
                        padding: 3,
                        borderRadius: 10,
                        background: "#f1f5f9",
                        border: "1px solid #cbd5e1",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setTier("sgk")}
                        style={{
                          padding: "4px 10px",
                          borderRadius: 7,
                          border: "none",
                          background: tier === "sgk" ? "#0b6b4f" : "transparent",
                          color: tier === "sgk" ? "#ffffff" : "#334155",
                          fontWeight: 800,
                          fontSize: 12,
                          cursor: "pointer",
                        }}
                      >
                        📘 Mức 1: Cơ bản
                      </button>
                      <button
                        type="button"
                        onClick={() => setTier("sbt")}
                        style={{
                          padding: "4px 10px",
                          borderRadius: 7,
                          border: "none",
                          background: tier === "sbt" ? "#0b6b4f" : "transparent",
                          color: tier === "sbt" ? "#ffffff" : "#334155",
                          fontWeight: 800,
                          fontSize: 12,
                          cursor: "pointer",
                        }}
                      >
                        🔥 Mức 2: Thực chiến
                      </button>
                    </div>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => openCasioDrawer({ model: casioModel })}
                      style={{ padding: "4px 10px", fontSize: 12, fontWeight: 800 }}
                    >
                      🖩 Mở Casio nổi
                    </button>
                  </div>
                  <small style={{ color: "var(--lsp-muted)" }}>
                    {s3?.tierProvenanceLabel
                      ? `🎯 Nguồn câu hỏi: ${s3.tierProvenanceLabel} · `
                      : ""}
                    Tự làm đúng hoặc khóa lại bằng <b>Câu tương tự đổi số 1–1</b> để đạt ≥ 70% độ vững qua bài.
                  </small>
                </div>

                <div className="lsp-chip-group" role="tablist" aria-label="Lọc bài tập">
                  {(
                    [
                      { key: "all", label: `Tất cả (${s3?.items?.length ?? 0})` },
                      { key: "core", label: "Cốt lõi SGK" },
                      { key: "application", label: "Vận dụng" },
                      { key: "retry", label: "Cần làm lại / Khóa 1–1" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      className={`lsp-filter-chip${exFilter === f.key ? " is-active" : ""}`}
                      onClick={() => setExFilter(f.key)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Nút thu gọn Phương pháp dạng bài (không chiếm chỗ trên điện thoại) */}
              {(v4Data?.activeBlueprint?.dangList?.length ?? 0) > 0 ? (
                <div>
                  <button
                    type="button"
                    className="secondary"
                    style={{ fontSize: 12, padding: "5px 11px", fontWeight: 700 }}
                    onClick={() => setShowDangNotes((v) => !v)}
                  >
                    💡 {showDangNotes ? "Ẩn tóm tắt phương pháp" : `Xem phương pháp ${v4Data.activeBlueprint.dangList.length} dạng bài`}
                  </button>
                  {showDangNotes ? (
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                        gap: 8,
                        marginTop: 8,
                      }}
                    >
                      {v4Data.activeBlueprint.dangList.map((d: any) => (
                        <div
                          key={d.code}
                          style={{
                            padding: "9px 12px",
                            borderRadius: 11,
                            background: "#f8fafc",
                            border: "1px solid #cbd5e1",
                            fontSize: 12.5,
                          }}
                        >
                          <strong style={{ color: "#0b6b4f", display: "block" }}>{MathOut(d.title)}</strong>
                          {d.focusNote ? <span style={{ color: "#475569" }}>{MathOut(d.focusNote)}</span> : null}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Dải chọn câu hỏi + Tab Tự luận 3 Chốt Bước (ẩn hoàn toàn khi enableEssayMode = false ở Toán 12 & Gói Thi) */}
              {filteredExercises.length > 0 || (essayModeEnabled && (v4Data?.activeEssayTwins?.length ?? 0) > 0) ? (
                <div className="lsp-ex-number-strip">
                  {filteredExercises.map((item: any, idx: number) => {
                    const st =
                      exFeedbackMap[item.questionId]?.status ??
                      item.attemptState?.status ??
                      "unattempted";
                    const isCur =
                      step3SubMode === "exercises" &&
                      Number(activeExercise?.questionId) === Number(item.questionId);
                    const icon =
                      st === "correct" || st === "twin_verified"
                        ? "✓"
                        : st === "peeked"
                        ? "🔄"
                        : st === "wrong"
                        ? "!"
                        : `${idx + 1}`;
                    return (
                      <button
                        key={item.questionId}
                        type="button"
                        className={`lsp-ex-pill st-${st}${isCur ? " is-current" : ""}`}
                        onClick={() => {
                          setStep3SubMode("exercises");
                          setActiveQuestionId(Number(item.questionId));
                        }}
                      >
                        <span>{icon}</span>
                        <span>{item.sgkBadge.split("·")[0].trim()}</span>
                      </button>
                    );
                  })}
                  {essayModeEnabled && (v4Data?.activeEssayTwins?.length ?? 0) > 0 ? (
                    <button
                      type="button"
                      className={`lsp-ex-pill${step3SubMode === "essay3step" ? " is-current" : ""}`}
                      onClick={() => setStep3SubMode("essay3step")}
                    >
                      <span>✍️</span>
                      <span>Tự luận 3 bước</span>
                    </button>
                  ) : null}
                </div>
              ) : (
                <div className="lsp-callout" style={{ background: "var(--lsp-surface-alt)" }}>
                  Không có bài tập nào trong bộ lọc này.
                </div>
              )}

              {/* Khu Tự luận 3 Chốt Bước — chỉ mở khi khóa bật enableEssayMode và chọn tab Tự luận 3 bước */}
              {essayModeEnabled &&
                step3SubMode === "essay3step" &&
                (v4Data?.activeEssayTwins ?? []).map((tw: any) => (
                  <ScaffoldedEssayThreeStepsCardV4
                    key={tw.templateCode}
                    initialTwin={tw}
                    courseId={courseId}
                    lessonId={Number(meta?.lessonId ?? activeLessonId ?? 0)}
                    accessCode={accessCode}
                    sessionToken={sessionToken}
                  />
                ))}

              {/* Active Exercise Workspace */}
              {step3SubMode === "exercises" && activeExercise && (
                <div className="lsp-q-card">
                  <div className="lsp-badges-row">
                    <span className="lsp-badge lsp-badge-sgk">📘 {activeExercise.sgkBadge}</span>
                    <span className="lsp-badge">
                      {activeExercise.questionType === "multiple_choice"
                        ? "Trắc nghiệm 4 phương án"
                        : activeExercise.questionType === "true_false"
                        ? "Đúng / Sai 4 mệnh đề"
                        : activeExercise.questionType === "short_answer"
                        ? "Trả lời ngắn điền đáp số"
                        : "Tự luận chốt bước"}
                    </span>
                    <span className="lsp-badge">
                      {activeExercise.roleTag === "core" ? "Mức cốt lõi" : "Mức vận dụng"}
                    </span>
                    {activeExercise.isFreeSbtSample ? (
                      <span className="lsp-badge" style={{ color: "var(--lsp-ok)" }}>
                        Mở thử miễn phí Ngăn SBT
                      </span>
                    ) : null}
                    {activeExercise.casioSkill ? (
                      <span className="lsp-badge lsp-badge-casio">
                        🖩 Casio {activeExercise.casioSkill.code}
                      </span>
                    ) : null}
                  </div>

                  {renderInteractiveQuestionBody(
                    activeExercise,
                    exFeedbackMap[activeExercise.questionId]
                  )}

                  {/* INLINE 1-1 TWIN EXERCISE CARD */}
                  {twinMap[activeExercise.questionId]?.twinExercise && (
                    <div className="lsp-twin-box">
                      <div className="lsp-badges-row" style={{ justifyContent: "space-between" }}>
                        <span className="lsp-badge lsp-badge-sgk">
                          🔄 {twinMap[activeExercise.questionId].matchBadge}
                        </span>
                        <button
                          type="button"
                          className="secondary"
                          style={{ padding: "4px 10px", fontSize: "0.78rem" }}
                          onClick={() =>
                            setTwinMap((prev) => {
                              const next = { ...prev };
                              delete next[activeExercise.questionId];
                              return next;
                            })
                          }
                        >
                          Thu gọn câu đổi số
                        </button>
                      </div>
                      {renderInteractiveQuestionBody(
                        twinMap[activeExercise.questionId].twinExercise,
                        twinFeedbackMap[activeExercise.questionId],
                        {
                          isTwin: true,
                          baseQuestionId: Number(activeExercise.questionId),
                        }
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* V5.1 (#6): Đã thay khung Casio tĩnh dưới đáy bằng CasioDrawer nổi kéo-thả linh hoạt toàn màn hình */}
              {tier === "sbt" && Number(s3?.lockedAdvancedCount ?? 0) > 0 && (
                <div className="lsp-callout lsp-callout-warn">
                  <strong>
                    Mức 2: Thực chiến còn {s3.lockedAdvancedCount} câu hỏi phân loại nâng cao của bài học này.
                  </strong>
                  <div style={{ marginTop: 4 }}>
                    Tài khoản hiện đang ở Gói Mức 1 Cơ bản (giữ nguyên 100% tiến độ đã học khi nâng cấp).
                    {!hideExternalUpgradeCta && onRequestTierUpgrade ? (
                      <div style={{ marginTop: 8 }}>
                        <button
                          type="button"
                          className="primary"
                          onClick={onRequestTierUpgrade}
                        >
                          Mở khóa trọn bộ Mức 2: Thực chiến cả năm
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              )}

              <div className="lsp-toolbar" style={{ justifyContent: "space-between" }}>
                <button type="button" className="secondary" onClick={() => selectStep(2)}>
                  ← Quay lại Bước 2
                </button>
                <button type="button" className="primary" onClick={() => selectStep(4)}>
                  Xem Tổng kết Độ vững & Qua bài →
                </button>
              </div>
            </section>
          )}

          {/* ==================== BƯỚC 4: TỔNG KẾT ĐỘ VỮNG & QUA BÀI ==================== */}
          {activeStep === 4 && (
            <section className="lsp-card" data-step-panel="4" aria-label="Bước 4: Tổng kết độ vững bài học">
              <div
                className={`lsp-callout ${
                  s4?.lessonCompleted ? "lsp-callout-ok" : "lsp-callout-warn"
                }`}
              >
                <h3 style={{ margin: "0 0 6px" }}>
                  {s4?.lessonCompleted
                    ? `🎉 Chúc mừng! Em đã đạt chuẩn qua bài (${s4.masteryPct}% >= 70%)`
                    : !hasAttemptedLesson
                      ? "Chưa làm bài — Hãy hoàn thành các bước trên để đạt chuẩn >= 70% qua bài"
                      : `Độ vững hiện tại: ${s4?.masteryPct ?? 0}% — Cần đạt từ 70% để tích xanh qua bài`}
                </h3>
                <p style={{ margin: 0 }}>
                  {s4?.lessonCompleted
                    ? "Bài học đã được đánh dấu hoàn thành trên lộ trình chương. Em có thể chuyển ngay sang bài kế tiếp hoặc thử sức thêm ở Ngăn 2 (Sách bài tập)."
                    : "Em hãy hoàn thành nốt các câu bài tập SGK ở Bước 3 (hoặc bấm Làm câu tương tự đổi số 1–1 với những câu vừa xem giải mẫu) để vượt mốc 70% nhé."}
                </p>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                  gap: 12,
                }}
              >
                <div className="lsp-q-card">
                  <small style={{ color: "var(--lsp-muted)", fontWeight: 700 }}>
                    TRỤ CỘT 1 · VIDEO & PHIẾU 1 TRANG
                  </small>
                  <strong style={{ fontSize: "1.1rem" }}>
                    {s1?.videoCompleted
                      ? "✓ Đã xem trọn trọng tâm"
                      : Number(s1?.maxWatchedPct ?? 0) > 0
                        ? `Đã xem ${s1.maxWatchedPct}%`
                        : "Chưa xem video"}
                  </strong>
                  <small>
                    {s1?.onePageSheet?.pdfOpened
                      ? "Đã mở Phiếu tóm tắt PDF 1 trang"
                      : "Nên tải Phiếu PDF 1 trang ở Bước 1 để ôn trước khi thi"}
                  </small>
                </div>

                <div className="lsp-q-card">
                  <small style={{ color: "var(--lsp-muted)", fontWeight: 700 }}>
                    TRỤ CỘT 2 · CHỐT NHANH LÝ THUYẾT
                  </small>
                  <strong style={{ fontSize: "1.1rem" }}>
                    {(s2?.total ?? 0) === 0
                      ? "Không có câu chốt bắt buộc"
                      : s2?.passed
                        ? `✓ Đạt ${s2.score}/${s2.total} câu`
                        : s2?.attempted || Boolean(qcResult)
                          ? `Đang đạt ${s2?.score ?? 0}/${s2?.total ?? 0} câu`
                          : `Chưa làm bài (${s2.total} câu)`}
                  </strong>
                  <small>Kiểm tra điều kiện áp dụng công thức cốt lõi</small>
                </div>

                <div className="lsp-q-card">
                  <small style={{ color: "var(--lsp-muted)", fontWeight: 700 }}>
                    TRỤ CỘT 3 · BÀI TẬP SGK & ĐỔI SỐ 1–1
                  </small>
                  <strong style={{ fontSize: "1.1rem" }}>
                    {(s3?.totalCount ?? 0) === 0
                      ? "Đang cập nhật bài tập"
                      : !hasAttemptedExercises
                        ? `Chưa làm bài (${s3.totalCount} bài)`
                        : `${s3?.solvedCount ?? 0}/${s3?.totalCount ?? 0} bài tự giải vững`}
                  </strong>
                  <small>
                    {s3?.twinSolvedCount > 0
                      ? `Đã khóa chắc ${s3.twinSolvedCount} câu bằng Đổi số 1–1`
                      : s3?.peekedPendingTwinCount > 0
                      ? `Còn ${s3.peekedPendingTwinCount} câu xem giải mẫu chờ khóa Đổi số 1–1`
                      : essayModeEnabled
                        ? "Chấm tự động cả 4 dạng câu hỏi"
                        : "Chấm tự động 3 dạng trắc nghiệm chuẩn thi"}
                  </small>
                </div>
              </div>

              <div className="lsp-toolbar" style={{ justifyContent: "space-between" }}>
                <button type="button" className="secondary" onClick={() => selectStep(3)}>
                  ← Quay lại Khay bài tập SGK
                </button>
                <div className="lsp-toolbar">
                  {tier === "sgk" && (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => {
                        desiredStepAfterFetchRef.current = 3;
                        setTier("sbt");
                        setActiveStep(3);
                      }}
                    >
                      🔥 Luyện tiếp Mức 2: Thực chiến
                    </button>
                  )}
                  {s4?.nextLesson ? (
                    <button
                      type="button"
                      className="primary"
                      onClick={() => {
                        desiredStepAfterFetchRef.current = 1;
                        setActiveLessonId(Number(s4.nextLesson.lessonId));
                        setActiveStep(1);
                      }}
                    >
                      Qua bài tiếp theo: {s4.nextLesson.title} →
                    </button>
                  ) : null}
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
      {/* MODAL PHIẾU TÓM TẮT CÔNG THỨC & SƠ ĐỒ GIẢI NHANH 1 TRANG A4 (MỞ TỨC THÌ + IN PDF CHUẨN A4) */}
      {onePageSheetModalOpenV51 ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Phiếu Tóm Tắt Công Thức 1 Trang A4"
          onClick={() => setOnePageSheetModalOpenV51(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 2250,
            background: "rgba(15, 23, 42, 0.68)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 12,
            overflowY: "auto",
          }}
        >
          <article
            onClick={(e) => e.stopPropagation()}
            className="hghd-onepage-a4-sheet"
            style={{
              width: "min(820px, 100%)",
              maxHeight: "90dvh",
              overflowY: "auto",
              background: "#ffffff",
              color: "#0f172a",
              borderRadius: 16,
              border: "2px solid #0b6b4f",
              boxShadow: "0 24px 64px rgba(15, 23, 42, 0.35)",
              padding: "18px 22px",
              display: "grid",
              gap: 14,
            }}
          >
            <header
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: 10,
                paddingBottom: 10,
                borderBottom: "2px solid #0b6b4f",
              }}
            >
              <div>
                <div style={{ fontSize: 11.5, fontWeight: 900, color: "#0b6b4f", letterSpacing: 0.4 }}>
                  HỌC GÌ HỌC ĐI · PHIẾU TÓM TẮT CÔNG THỨC &amp; SƠ ĐỒ GIẢI NHANH (1 TRANG A4)
                </div>
                <h3 style={{ margin: "4px 0 2px", fontSize: 18 }}>
                  {meta?.displayTitle || meta?.title || "Tóm tắt công thức trọng tâm"}
                </h3>
                <small style={{ color: "#475569", fontWeight: 700 }}>
                  {meta?.gradeLabel}
                  {meta?.chapterTitle ? ` · ${String(meta.chapterTitle).replace(/\$|\\/g, "")}` : ""}
                </small>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="primary"
                  onClick={() => {
                    if (room?.lessonMeta?.lessonId) {
                      void api
                        .recordLessonStudyMedia({
                          courseId,
                          lessonId: room.lessonMeta.lessonId,
                          bankLessonId: room.lessonMeta.bankLessonId,
                          tier,
                          eventKind: "pdf_open",
                          accessCode,
                          sessionToken,
                        })
                        .catch(() => {});
                    }
                    window.print();
                  }}
                >
                  🖨️ In / Lưu PDF A4
                </button>
                {s1?.onePageSheet?.available && s1?.onePageSheet?.pdfUrl ? (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => handleOpenOnePagePdf(s1.onePageSheet.pdfUrl)}
                  >
                    ⬇ Mở tệp PDF gốc
                  </button>
                ) : null}
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setOnePageSheetModalOpenV51(false)}
                >
                  ✕ Đóng
                </button>
              </div>
            </header>

            {meta?.summary ? (
              <div style={{ padding: "10px 13px", borderRadius: 11, background: "#f0fdf4", border: "1px solid #86efac", fontSize: 13.5 }}>
                <strong style={{ color: "#065f46" }}>🎯 Tóm tắt trọng tâm bài học: </strong>
                <span>{MathOut(meta.summary)}</span>
              </div>
            ) : null}

            <div style={{ display: "grid", gap: 8 }}>
              <strong style={{ fontSize: 14, color: "#0f172a" }}>📐 Hệ thống Công thức &amp; Định lý cốt lõi cần thuộc:</strong>
              {(s1?.onePageSheet?.keyFormulasTex ?? []).length > 0 ? (
                (s1.onePageSheet.keyFormulasTex as string[])
                  .flatMap((fTex: string) => splitCompoundDisplayFormulaTex(fTex))
                  .map((subTex: string, idx: number) => (
                    <div
                      key={idx}
                      style={{
                        padding: "10px 14px",
                        borderRadius: 11,
                        background: "#f8fafc",
                        border: "1px solid #cbd5e1",
                      }}
                    >
                      {MathOut(subTex.includes("$") ? subTex : `$$${subTex}$$`)}
                    </div>
                  ))
              ) : (v4Data?.contextualFormulaCards?.length ?? 0) > 0 ? (
                (v4Data.contextualFormulaCards as any[]).slice(0, 6).map((fc: any, idx: number) => (
                  <div
                    key={fc.id ?? idx}
                    style={{
                      padding: "10px 14px",
                      borderRadius: 11,
                      background: "#f8fafc",
                      border: "1px solid #cbd5e1",
                    }}
                  >
                    <strong style={{ display: "block", color: "#0b6b4f", marginBottom: 4 }}>{fc.title}</strong>
                    {fc.formulaTex ? MathOut(fc.formulaTex.includes("$") ? fc.formulaTex : `$$${fc.formulaTex}$$`) : null}
                  </div>
                ))
              ) : (
                (s2?.cards ?? []).map((c: any, idx: number) => (
                  <div
                    key={c.id ?? idx}
                    style={{
                      padding: "10px 14px",
                      borderRadius: 11,
                      background: "#f8fafc",
                      border: "1px solid #cbd5e1",
                    }}
                  >
                    {MathOut(c.promptTex)}
                  </div>
                ))
              )}
            </div>

            {(v4Data?.activeBlueprint?.dangList?.length ?? 0) > 0 ? (
              <div style={{ display: "grid", gap: 8 }}>
                <strong style={{ fontSize: 14, color: "#0f172a" }}>🧭 Sơ đồ Dạng bài &amp; Phản xạ Giải nhanh:</strong>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>
                  {v4Data.activeBlueprint.dangList.map((d: any) => (
                    <div
                      key={d.code}
                      style={{
                        padding: "9px 12px",
                        borderRadius: 10,
                        background: "#fffbeb",
                        border: "1px solid #fde68a",
                        fontSize: 12.5,
                      }}
                    >
                      <strong style={{ color: "#92400e", display: "block" }}>{MathOut(d.title)}</strong>
                      {d.focusNote ? <span>{MathOut(d.focusNote)}</span> : null}
                    </div>
                  ))}
                </div>
              </div>
            ) : sceneTimeline.length > 0 ? (
              <div style={{ display: "grid", gap: 6 }}>
                <strong style={{ fontSize: 14, color: "#0f172a" }}>🎬 Các mốc kiến thức trong bài giảng:</strong>
                {sceneTimeline.map((sc) => (
                  <div key={sc.scene} style={{ fontSize: 13, color: "#334155" }}>
                    • <b>{formatClock(sc.startSec)}</b>: {sc.label}
                  </div>
                ))}
              </div>
            ) : null}
          </article>
        </div>
      ) : null}

      <div className="ht-floating-kb-dock is-enabled" aria-label="Thanh công cụ nhanh sát mép trên bàn phím">
        <span style={{ fontSize: 12, fontWeight: 700, color: "#065f46" }}>
          ⌨ Đang nhập đáp án · Bước {activeStep}/4
        </span>
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" className="secondary" onClick={() => setFormulaDrawerOpen(true)} style={{ fontSize: 12, padding: "4px 9px" }}>
            📐 Công thức
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => (document.activeElement as HTMLElement | null)?.blur?.()}
            style={{ fontSize: 12, padding: "4px 9px" }}
          >
            Ẩn phím ✕
          </button>
        </div>
      </div>
    </div>
  );
}

export default LessonStudyPlayer;
