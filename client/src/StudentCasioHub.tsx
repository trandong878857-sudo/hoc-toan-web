import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import {
  openCasioDrawer,
  sendCasioHighlight,
  setActiveCasioShareContext,
  useCasioEnabled,
  type CasioModel,
} from "./CasioDrawer";
import { stripCasioDisclaimerPrefix } from "./CasioPracticeLab";
import {
  buildCasioCalculators,
  CasioStepsChips,
  useCasioSkillsCatalog,
  type CasioSkillItem,
} from "./CasioSkillReferenceCard";
import { MathText } from "./MathText";
import { ShareFrameButton } from "./ShareFrameButton";
import { StudentFeedbackButton } from "./StudentFeedbackModal";
import { openStudentPlusModal } from "./StudentPlusModal";
import { toast } from "./Toast";

const PREFERRED_MODEL_KEY = "ht-preferred-casio-model";

export function getPreferredCasioModel(): CasioModel {
  try {
    const raw = window.localStorage.getItem(PREFERRED_MODEL_KEY);
    if (raw === "880") return "880";
  } catch {
    // ignore
  }
  return "580";
}

export function setPreferredCasioModel(model: CasioModel): void {
  try {
    window.localStorage.setItem(PREFERRED_MODEL_KEY, model);
  } catch {
    // ignore
  }
}

type ReviewChapterCasioSkill =
  ApiResponse<typeof api, "getStudentReviewHub">["chapters"][number]["casioSkills"][number];

function youtubeEmbedUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname.includes("youtu.be")) {
      const id = u.pathname.replace(/^\/+/, "").split("/")[0];
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }
    if (u.hostname.includes("youtube.com")) {
      const v = u.searchParams.get("v");
      if (v) return `https://www.youtube.com/embed/${v}`;
      if (u.pathname.startsWith("/embed/")) return url;
    }
  } catch {
    return null;
  }
  return null;
}

function tierBadgeMeta(tier: "storefront" | "free_member" | "plus"): {
  label: string;
  className: string;
} {
  if (tier === "storefront") return { label: "Mở công khai", className: "casio-tier-storefront" };
  if (tier === "plus") return { label: "⚡ Thực chiến Plus", className: "casio-tier-plus" };
  return { label: "Nền SGK", className: "casio-tier-free" };
}

function StudentCasioSkillCard({
  skill,
  preferredModel,
  remainingFreeUnlocksToday,
  unlockingCode,
  onUnlockToday,
}: {
  skill: CasioSkillItem;
  preferredModel: CasioModel;
  remainingFreeUnlocksToday: number;
  unlockingCode: string | null;
  onUnlockToday: (code: string) => void;
}) {
  const [model, setModel] = useState<CasioModel>(preferredModel);
  const [showDetail, setShowDetail] = useState(false);

  useEffect(() => {
    setModel(preferredModel);
  }, [preferredModel]);

  const calcs = useMemo(() => buildCasioCalculators(skill), [skill]);
  const video580Url = calcs.fx580vnx?.videoUrl ?? null;
  const video880Url = calcs.fx880btg?.videoUrl ?? null;
  const steps580 = calcs.fx580vnx?.stepsTex || skill.steps580Tex || "";
  const steps880 = calcs.fx880btg?.stepsTex || skill.steps880Tex || "";
  const keys580 = calcs.fx580vnx?.keys?.length ? calcs.fx580vnx.keys : skill.keys580;
  const keys880 = calcs.fx880btg?.keys?.length ? calcs.fx880btg.keys : skill.keys880;

  const activeUrl = model === "580" ? (video580Url || video880Url) : (video880Url || video580Url);
  const activeSteps = model === "580" ? (steps580 || steps880) : (steps880 || steps580);
  const activeKeys = model === "580" ? (keys580.length ? keys580 : keys880) : (keys880.length ? keys880 : keys580);
  const yt = activeUrl ? youtubeEmbedUrl(activeUrl) : null;
  const tierMeta = tierBadgeMeta(skill.accessTier);
  const isBusyUnlock = unlockingCode === skill.code;

  return (
    <article className={`casio-twin-video-card${skill.locked ? " is-locked" : ""}`}>
      <div className="casio-twin-video-head">
        <div className="casio-lab-card-head" style={{ marginBottom: 0 }}>
          {skill.grade > 0 ? <span className="library-chip strong">Toán {skill.grade}</span> : null}
          <span className={`library-chip ${tierMeta.className}`}>{tierMeta.label}</span>
          {skill.badge ? <span className="library-chip">{typeof skill.badge === "string" && (skill.badge.includes("$") || skill.badge.includes("\\")) ? <MathText>{skill.badge}</MathText> : skill.badge}</span> : null}
          {skill.unlockedToday ? <span className="library-chip ok">✓ Đã mở hôm nay</span> : null}
        </div>
        {!skill.locked ? (
          <div className="casio-model-tabs" role="tablist" aria-label={`Chọn đời máy cho ${skill.title}`}>
            <button
              type="button"
              role="tab"
              aria-selected={model === "580"}
              className={model === "580" ? "active" : ""}
              onClick={() => setModel("580")}
            >
              fx-580VN X
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={model === "880"}
              className={model === "880" ? "active" : ""}
              onClick={() => setModel("880")}
            >
              fx-880BTG
            </button>
          </div>
        ) : null}
      </div>

      <h4 className="casio-twin-video-title">
        <MathText>{skill.title}</MathText>
      </h4>

      {skill.locked ? (
        <div className="casio-locked-card-body">
          {skill.promptTex ? (
            <div className="casio-lab-prompt">
              <b>Đề bài mẫu:</b> <MathText>{skill.promptTex}</MathText>
            </div>
          ) : null}
          {skill.previewStepTex ? (
            <div className="casio-preview-step-box">
              <b>Bước 1 định hướng:</b> <MathText>{skill.previewStepTex}</MathText>
            </div>
          ) : null}
          <div className="casio-lock-cta-box">
            <p className="form-note" style={{ margin: 0 }}>
              Chuyên đề Thực chiến phòng thi gồm video dọc 9:16 cho cả 2 đời máy 580 &amp; 880, chuỗi phím bấm đầy đủ và đèn dẫn phím trực tiếp.
            </p>
            <div className="row-actions" style={{ flexWrap: "wrap", marginTop: 8 }}>
              {remainingFreeUnlocksToday > 0 ? (
                <button
                  type="button"
                  className="primary"
                  disabled={Boolean(unlockingCode)}
                  onClick={() => onUnlockToday(skill.code)}
                >
                  {isBusyUnlock
                    ? "Đang mở khóa…"
                    : `⚡ Mở miễn phí bài này (còn ${remainingFreeUnlocksToday} lượt hôm nay)`}
                </button>
              ) : null}
              <button
                type="button"
                className={remainingFreeUnlocksToday > 0 ? "secondary" : "primary"}
                onClick={() =>
                  openStudentPlusModal(
                    "Nâng cấp Học Tốt Plus để mở trọn bộ chuyên đề bấm máy Thực chiến 580 & 880 không giới hạn.",
                  )
                }
              >
                Nâng cấp Học Tốt Plus — Mở trọn kho Thực chiến
              </button>
              <ShareFrameButton
                type="casio"
                slug={skill.code}
                calc={model}
                title={skill.title}
                subtitle={skill.topic}
                stemTex={skill.promptTex}
                compact
              />
            </div>
          </div>
        </div>
      ) : (
        <>
          {activeUrl ? (
            <div className="casio-twin-video-player">
              {yt ? (
                <iframe
                  key={`${skill.code}-${model}`}
                  src={yt}
                  title={`${skill.title} (${model === "580" ? "fx-580VN X" : "fx-880BTG"})`}
                  className="casio-lab-video"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <video
                  key={`${skill.code}-${model}`}
                  src={activeUrl}
                  controls
                  playsInline
                  preload="metadata"
                  className="casio-lab-video"
                />
              )}
            </div>
          ) : null}

          {skill.promptTex ? (
            <div className="casio-lab-prompt" style={{ marginTop: 6 }}>
              <b>Đề bài mẫu:</b> <MathText>{skill.promptTex}</MathText>
            </div>
          ) : null}

          {activeSteps ? (
            <CasioStepsChips label={model === "580" ? "fx-580VN X" : "fx-880BTG"} stepsTex={activeSteps} />
          ) : null}

          {skill.certaintyLevel === "heuristic_warning" && (skill.disclaimerTex || skill.disclaimerShort) ? (
            <div className="casio-lab-disclaimer" role="alert">
              <b>⚠️ Cảnh báo giới hạn của phép bấm dò:</b>{" "}
              <MathText>{stripCasioDisclaimerPrefix(skill.disclaimerTex || skill.disclaimerShort || "")}</MathText>
            </div>
          ) : null}

          {showDetail ? (
            <>
              {skill.expectedTex ? (
                <div className="casio-lab-answer">
                  <b>Đáp số:</b> <MathText>{skill.expectedTex}</MathText>
                </div>
              ) : null}
              {skill.tipTex ? (
                <div className="casio-lab-tip">
                  💡 <MathText>{skill.tipTex}</MathText>
                </div>
              ) : null}
            </>
          ) : null}

          <div className="row-actions" style={{ marginTop: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="primary"
              onClick={() => {
                setActiveCasioShareContext({ slug: skill.code, title: skill.title });
                if (activeKeys.length > 0) {
                  sendCasioHighlight(activeKeys, { model, label: skill.title });
                } else {
                  openCasioDrawer({ model });
                }
              }}
            >
              ✨ Bấm thử với đèn dẫn phím
            </button>
            {(skill.expectedTex || skill.tipTex) ? (
              <button
                type="button"
                className="secondary"
                onClick={() => setShowDetail((v) => !v)}
              >
                {showDetail ? "Ẩn đáp số & mẹo" : "Xem đáp số & mẹo"}
              </button>
            ) : null}
            <ShareFrameButton
              type="casio"
              slug={skill.code}
              calc={model}
              title={skill.title}
              subtitle={skill.topic}
              stemTex={skill.promptTex}
              compact
            />
            <StudentFeedbackButton
              targetKind="casio_skill"
              targetId={skill.id}
              contextLabel={`Bài hướng dẫn bấm máy: ${skill.title}`}
            />
          </div>
        </>
      )}
    </article>
  );
}

/**
 * Khối "🧮 Phòng bấm máy & Video" đặt trong bản đồ tổng quan 3 mục của tab Ôn tập.
 * Mặc định thu gọn khi học sinh vừa mở tab Ôn tập; bấm tiêu đề để xổ chi tiết.
 */
export function StudentCasioVideoHub({
  studentGrade,
  searchQuery,
  accessCode,
  sessionToken,
  defaultCollapsed = true,
}: {
  studentGrade: "10" | "11" | "12";
  searchQuery: string;
  accessCode?: string;
  sessionToken?: string;
  defaultCollapsed?: boolean;
}) {
  const casioVisible = useCasioEnabled();
  const queryClient = useQueryClient();
  const [gradeFilter, setGradeFilter] = useState<"all" | "10" | "11" | "12">(studentGrade);
  const [preferredModel, setPreferredModelState] = useState<CasioModel>(() => getPreferredCasioModel());
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const [expandedAll, setExpandedAll] = useState(false);

  useEffect(() => {
    setGradeFilter(studentGrade);
  }, [studentGrade]);

  const catalog = useCasioSkillsCatalog({
    storefrontOnly: false,
    sessionToken: sessionToken || undefined,
    accessCode: accessCode || undefined,
    enabled: casioVisible,
  });

  const unlockMut = useMutation({
    mutationFn: (code: string) =>
      api.unlockCasioSkillForToday({
        code,
        sessionToken: sessionToken || undefined,
        accessCode: accessCode || undefined,
      }),
    onSuccess: (res) => {
      toast.success(
        "Đã mở khóa chuyên đề hôm nay",
        res.remaining > 0
          ? `Em còn ${res.remaining} lượt mở khóa miễn phí chuyên đề thực chiến hôm nay.`
          : "Video 580/880 và đèn dẫn phím đã sẵn sàng ngay trên thẻ này.",
      );
      void queryClient.invalidateQueries({ queryKey: ["casio-skills"] });
      void queryClient.invalidateQueries({ queryKey: ["student-review-hub"] });
      void queryClient.invalidateQueries({ queryKey: ["student-plus-status"] });
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : "Chưa mở khóa được chuyên đề.";
      if (/Plus|hết/i.test(msg)) {
        openStudentPlusModal(msg);
      } else {
        toast.error("Chưa mở khóa được", msg);
      }
    },
  });

  const handleModelChange = (next: CasioModel) => {
    setPreferredModelState(next);
    setPreferredCasioModel(next);
  };

  const allSkills = catalog.data?.skills ?? [];
  const qNorm = searchQuery.trim().toLocaleLowerCase("vi");

  const filteredSkills = useMemo(() => {
    return allSkills.filter((skill) => {
      if (!qNorm && gradeFilter !== "all" && skill.grade !== Number(gradeFilter)) {
        return false;
      }
      if (!qNorm) return true;
      const hay = `${skill.title} ${skill.topic} ${skill.badge} ${skill.chapterTitle} ${skill.lessonTitle} ${skill.promptTex} lớp ${skill.grade}`
        .toLocaleLowerCase("vi");
      return hay.includes(qNorm);
    });
  }, [allSkills, gradeFilter, qNorm]);

  if (!casioVisible) return null;

  const isExpanded = Boolean(qNorm) || !collapsed;
  const visibleSkills =
    qNorm || expandedAll ? filteredSkills : filteredSkills.slice(0, 4);
  const remainingUnlocks = catalog.data?.remainingFreeUnlocksToday ?? 0;

  return (
    <section className="data-panel review-section-card student-casio-hub-card">
      <button
        type="button"
        className="review-overview-toggle"
        aria-expanded={isExpanded}
        onClick={() => setCollapsed((v) => !v)}
      >
        <div className="review-overview-copy">
          <h2>🧮 Phòng bấm máy &amp; Video</h2>
          <span>
            {allSkills.length > 0
              ? `${allSkills.length} bài hướng dẫn 2 đời máy 580 & 880 · Chọn đúng máy em đang dùng`
              : "Hướng dẫn bấm máy 2 đời máy 580 & 880 kèm video minh họa"}
          </span>
        </div>
        <span className="review-overview-arrow" aria-hidden="true">
          {isExpanded ? "▴" : "▾"}
        </span>
      </button>

      {isExpanded ? (
        <>
          <div className="student-casio-hub-controls" style={{ marginTop: 10 }}>
            <div className="casio-model-tabs" role="tablist" aria-label="Chọn đời máy cầm tay">
              <button
                type="button"
                role="tab"
                aria-selected={preferredModel === "580"}
                className={preferredModel === "580" ? "active" : ""}
                onClick={() => handleModelChange("580")}
              >
                fx-580VN X
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={preferredModel === "880"}
                className={preferredModel === "880" ? "active" : ""}
                onClick={() => handleModelChange("880")}
              >
                fx-880BTG
              </button>
            </div>
          </div>

          <div className="student-casio-grade-bar" role="tablist" aria-label="Lọc bài hướng dẫn bấm máy theo khối">
            {(
              [
                { key: "10", label: "Toán 10" },
                { key: "11", label: "Toán 11" },
                { key: "12", label: "Toán 12" },
                { key: "all", label: `Tất cả (${allSkills.length})` },
              ] as const
            ).map((chip) => {
              const active = gradeFilter === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`formula-chip${active ? " active" : ""}`}
                  onClick={() => {
                    setGradeFilter(chip.key);
                    setExpandedAll(false);
                  }}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>

          {catalog.isPending ? (
            <p className="loading">Đang tải danh sách bài bấm máy…</p>
          ) : visibleSkills.length === 0 ? (
            <p className="review-empty-line">
              Không tìm thấy bài hướng dẫn bấm máy phù hợp với bộ lọc hiện tại.
            </p>
          ) : (
            <>
              <div className="casio-twin-video-grid">
                {visibleSkills.map((skill) => (
                  <StudentCasioSkillCard
                    key={skill.code}
                    skill={skill}
                    preferredModel={preferredModel}
                    remainingFreeUnlocksToday={remainingUnlocks}
                    unlockingCode={unlockMut.isPending ? (unlockMut.variables ?? null) : null}
                    onUnlockToday={(code) => unlockMut.mutate(code)}
                  />
                ))}
              </div>

              {!qNorm && filteredSkills.length > 4 ? (
                <div className="review-other-schools-row" style={{ marginTop: 10 }}>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setExpandedAll((v) => !v)}
                  >
                    {expandedAll
                      ? "Thu gọn bớt"
                      : `Xem tất cả bài bấm máy ${gradeFilter === "all" ? "cả 3 khối" : `khối ${gradeFilter}`} (${filteredSkills.length} bài)`}
                  </button>
                </div>
              ) : null}
            </>
          )}
        </>
      ) : null}
    </section>
  );
}

/**
 * Điểm chạm 2: Tiểu mục "🧮 Kỹ năng bấm máy chương này" nằm giữa Công thức trọng tâm và Video bài giảng trong mỗi Chương SGK.
 */
export function ChapterCasioSkillsBlock({
  skills,
  remainingFreeUnlocksToday,
  accessCode,
  sessionToken,
}: {
  skills: ReviewChapterCasioSkill[];
  remainingFreeUnlocksToday: number;
  accessCode?: string;
  sessionToken?: string;
}) {
  const casioVisible = useCasioEnabled();
  const queryClient = useQueryClient();
  const [model, setModel] = useState<CasioModel>(() => getPreferredCasioModel());
  const [openVideoCode, setOpenVideoCode] = useState<string | null>(null);

  const unlockMut = useMutation({
    mutationFn: (code: string) =>
      api.unlockCasioSkillForToday({
        code,
        sessionToken: sessionToken || undefined,
        accessCode: accessCode || undefined,
      }),
    onSuccess: () => {
      toast.success("Đã mở khóa bài hướng dẫn bấm máy hôm nay");
      void queryClient.invalidateQueries({ queryKey: ["student-review-hub"] });
      void queryClient.invalidateQueries({ queryKey: ["casio-skills"] });
      void queryClient.invalidateQueries({ queryKey: ["student-plus-status"] });
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : "Chưa mở khóa được chuyên đề.";
      if (/Plus|hết/i.test(msg)) openStudentPlusModal(msg);
      else toast.error("Chưa mở khóa được", msg);
    },
  });

  if (!casioVisible || skills.length === 0) return null;

  return (
    <div className="review-subblock">
      <div className="chapter-casio-head">
        <h4>🧮 Hướng dẫn bấm máy chương này ({skills.length})</h4>
        <div className="casio-model-tabs" role="tablist" aria-label="Chọn đời máy cầm tay">
          {(["580", "880"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={model === m}
              className={model === m ? "active" : ""}
              onClick={() => {
                setModel(m);
                setPreferredCasioModel(m);
              }}
            >
              {m === "580" ? "580VN X" : "880BTG"}
            </button>
          ))}
        </div>
      </div>
      <div className="chapter-casio-list">
        {skills.map((s) => {
          const steps = model === "580" ? (s.steps580Tex || s.steps880Tex) : (s.steps880Tex || s.steps580Tex);
          const keys = model === "580" ? (s.keys580.length ? s.keys580 : s.keys880) : (s.keys880.length ? s.keys880 : s.keys580);
          const videoUrl = model === "580" ? (s.video580Url || s.video880Url) : (s.video880Url || s.video580Url);
          const videoOpen = openVideoCode === s.code;
          return (
            <article key={s.code} className="chapter-casio-item">
              <div className="chapter-casio-item-top">
                <b><MathText>{s.title}</MathText></b>
                <ShareFrameButton
                  type="casio"
                  slug={s.code}
                  calc={model}
                  title={s.title}
                  subtitle={s.topic}
                  stemTex={s.promptTex}
                  compact
                />
              </div>
              {s.locked ? (
                <div className="chapter-casio-locked">
                  {s.previewStepTex ? (
                    <p className="form-note" style={{ margin: "4px 0" }}>
                      <b>Bước 1 định hướng:</b> <MathText>{s.previewStepTex}</MathText>
                    </p>
                  ) : null}
                  <div className="row-actions" style={{ flexWrap: "wrap", marginTop: 6 }}>
                    {remainingFreeUnlocksToday > 0 ? (
                      <button
                        type="button"
                        className="primary"
                        disabled={unlockMut.isPending}
                        onClick={() => unlockMut.mutate(s.code)}
                      >
                        ⚡ Mở miễn phí bài này (còn {remainingFreeUnlocksToday} lượt hôm nay)
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="secondary"
                      onClick={() =>
                        openStudentPlusModal("Nâng cấp Học Tốt Plus để mở trọn bộ hướng dẫn bấm máy Thực chiến.")
                      }
                    >
                      Mở với Học Tốt Plus
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {steps ? (
                    <CasioStepsChips label={model === "580" ? "fx-580VN X" : "fx-880BTG"} stepsTex={steps} />
                  ) : null}
                  {videoOpen && videoUrl ? (
                    <div className="casio-twin-video-player" style={{ marginTop: 6 }}>
                      <video
                        key={`${s.code}-${model}`}
                        src={videoUrl}
                        controls
                        playsInline
                        preload="metadata"
                        className="casio-lab-video"
                      />
                    </div>
                  ) : null}
                  <div className="row-actions" style={{ marginTop: 6, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="primary"
                      onClick={() => {
                        setActiveCasioShareContext({ slug: s.code, title: s.title });
                        if (keys.length > 0) sendCasioHighlight(keys, { model, label: s.title });
                        else openCasioDrawer({ model });
                      }}
                    >
                      ✨ Bấm thử {model}
                    </button>
                    {videoUrl ? (
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => setOpenVideoCode(videoOpen ? null : s.code)}
                      >
                        {videoOpen ? "Ẩn video" : "▶ Xem video 9:16"}
                      </button>
                    ) : null}
                  </div>
                </>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Điểm chạm 3: Modal tra cứu nhanh Video mẫu & Đèn dẫn phím bật ngay từ thanh đầu Ngăn kéo Máy tính
 * mà không rời trang hay làm mất trạng thái bài tập học sinh đang làm.
 */
export function CasioDrawerVideoModal({
  open,
  activeModel,
  onSelectModel,
  onClose,
}: {
  open: boolean;
  activeModel: CasioModel;
  onSelectModel: (m: CasioModel) => void;
  onClose: () => void;
}) {
  const [keyword, setKeyword] = useState("");
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const studentSession =
    typeof window !== "undefined" ? window.localStorage.getItem("ht-student-session") ?? "" : "";
  const studentCode =
    typeof window !== "undefined" ? window.localStorage.getItem("ht-student-code") ?? "" : "";

  const catalog = useCasioSkillsCatalog({
    storefrontOnly: false,
    sessionToken: studentSession || undefined,
    accessCode: studentCode || undefined,
    enabled: open,
  });

  const unlockMut = useMutation({
    mutationFn: (code: string) =>
      api.unlockCasioSkillForToday({
        code,
        sessionToken: studentSession || undefined,
        accessCode: studentCode || undefined,
      }),
    onSuccess: () => {
      toast.success("Đã mở khóa chuyên đề hôm nay");
      void queryClient.invalidateQueries({ queryKey: ["casio-skills"] });
      void queryClient.invalidateQueries({ queryKey: ["student-review-hub"] });
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : "Chưa mở khóa được.";
      if (/Plus|hết/i.test(msg)) openStudentPlusModal(msg);
      else toast.error("Chưa mở khóa được", msg);
    },
  });

  const skills = catalog.data?.skills ?? [];
  const filtered = useMemo(() => {
    const q = keyword.trim().toLocaleLowerCase("vi");
    if (!q) return skills;
    return skills.filter((s) =>
      `${s.title} ${s.topic} ${s.badge} ${s.chapterTitle} ${s.promptTex} lớp ${s.grade}`
        .toLocaleLowerCase("vi")
        .includes(q),
    );
  }, [skills, keyword]);

  if (!open) return null;

  const activeSkill =
    (selectedCode ? filtered.find((s) => s.code === selectedCode) : null) ?? filtered[0] ?? null;
  const calcs = activeSkill ? buildCasioCalculators(activeSkill) : null;
  const activeVideoUrl = calcs
    ? activeModel === "580"
      ? calcs.fx580vnx?.videoUrl || calcs.fx880btg?.videoUrl || null
      : calcs.fx880btg?.videoUrl || calcs.fx580vnx?.videoUrl || null
    : null;
  const activeSteps = activeSkill
    ? activeModel === "580"
      ? calcs?.fx580vnx?.stepsTex || activeSkill.steps580Tex || activeSkill.steps880Tex
      : calcs?.fx880btg?.stepsTex || activeSkill.steps880Tex || activeSkill.steps580Tex
    : "";
  const activeKeys = activeSkill
    ? activeModel === "580"
      ? calcs?.fx580vnx?.keys?.length
        ? calcs.fx580vnx.keys
        : activeSkill.keys580
      : calcs?.fx880btg?.keys?.length
        ? calcs.fx880btg.keys
        : activeSkill.keys880
    : [];
  const remainingUnlocks = catalog.data?.remainingFreeUnlocksToday ?? 0;

  return (
    <div
      className="casio-ref-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Tra cứu nhanh Video mẫu & Hướng dẫn bấm máy"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="casio-ref-modal casio-drawer-video-modal">
        <div className="casio-ref-modal-head">
          <div>
            <h3>🎬 Video mẫu &amp; Hướng dẫn bấm máy</h3>
            <p className="form-note" style={{ margin: "2px 0 0" }}>
              Tra cứu nhanh ngay khi đang làm bài — không làm mất đáp án em đã chọn.
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {activeSkill ? (
              <ShareFrameButton
                type="casio"
                slug={activeSkill.code}
                calc={activeModel}
                title={activeSkill.title}
                subtitle={activeSkill.topic}
                stemTex={activeSkill.promptTex}
                compact
              />
            ) : null}
            <button type="button" className="secondary" onClick={onClose}>
              Đóng ✕
            </button>
          </div>
        </div>

        <div className="casio-ref-modal-body">
          <div className="casio-drawer-modal-search">
            <input
              type="search"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Gõ từ khóa: tích phân, tiệm cận, phương sai, mặt phẳng, đạo hàm…"
              aria-label="Lọc nhanh bài hướng dẫn bấm máy"
            />
            <div className="casio-model-tabs" role="tablist">
              {(["580", "880"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={activeModel === m}
                  className={activeModel === m ? "active" : ""}
                  onClick={() => {
                    onSelectModel(m);
                    setPreferredCasioModel(m);
                  }}
                >
                  {m === "580" ? "fx-580VN X" : "fx-880BTG"}
                </button>
              ))}
            </div>
          </div>

          {catalog.isPending ? (
            <p className="loading">Đang tải danh sách video mẫu…</p>
          ) : filtered.length === 0 ? (
            <p className="form-note">Không có bài hướng dẫn nào khớp từ khóa "{keyword}".</p>
          ) : (
            <div className="casio-drawer-modal-split">
              <div className="casio-drawer-modal-list" role="listbox" aria-label="Danh sách bài hướng dẫn bấm máy">
                {filtered.map((s) => {
                  const selected = activeSkill?.code === s.code;
                  return (
                    <button
                      key={s.code}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      className={`casio-drawer-modal-item${selected ? " is-active" : ""}`}
                      onClick={() => setSelectedCode(s.code)}
                    >
                      <span className="casio-drawer-modal-item-title">{typeof s.title === "string" && (s.title.includes("$") || s.title.includes("\\")) ? <MathText>{s.title}</MathText> : s.title}</span>
                      <small>
                        {s.grade > 0 ? `Toán ${s.grade} · ` : ""}
                        {s.locked ? (s.lockReason === "plus_required" ? "🔒 Plus" : "🔒 Đăng nhập") : "✓ Mở sẵn"}
                      </small>
                    </button>
                  );
                })}
              </div>

              {activeSkill ? (
                <div className="casio-drawer-modal-detail">
                  <h4><MathText>{activeSkill.title}</MathText></h4>
                  {activeSkill.promptTex ? (
                    <div className="casio-lab-prompt">
                      <MathText>{activeSkill.promptTex}</MathText>
                    </div>
                  ) : null}

                  {activeSkill.locked ? (
                    <div className="casio-lock-cta-box">
                      {activeSkill.previewStepTex ? (
                        <p className="form-note" style={{ margin: "0 0 8px" }}>
                          <b>Bước 1 định hướng:</b> <MathText>{activeSkill.previewStepTex}</MathText>
                        </p>
                      ) : null}
                      {activeSkill.lockReason === "login_required" ? (
                        <button
                          type="button"
                          className="primary"
                          onClick={() => window.location.assign("/?auth=login")}
                        >
                          Đăng nhập miễn phí để mở video &amp; đèn dẫn phím
                        </button>
                      ) : (
                        <div className="row-actions" style={{ flexWrap: "wrap" }}>
                          {remainingUnlocks > 0 && (studentSession || studentCode) ? (
                            <button
                              type="button"
                              className="primary"
                              disabled={unlockMut.isPending}
                              onClick={() => unlockMut.mutate(activeSkill.code)}
                            >
                              ⚡ Mở miễn phí bài này (còn {remainingUnlocks} lượt hôm nay)
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="secondary"
                            onClick={() => {
                              onClose();
                              openStudentPlusModal("Mở trọn bộ hướng dẫn bấm máy Thực chiến 580 & 880 với Học Tốt Plus.");
                            }}
                          >
                            Nâng cấp Học Tốt Plus
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      {activeVideoUrl ? (
                        <div className="casio-twin-video-player">
                          <video
                            key={`${activeSkill.code}-${activeModel}`}
                            src={activeVideoUrl}
                            controls
                            playsInline
                            preload="metadata"
                            className="casio-lab-video"
                          />
                        </div>
                      ) : null}
                      {activeSteps ? (
                        <CasioStepsChips
                          label={activeModel === "580" ? "fx-580VN X" : "fx-880BTG"}
                          stepsTex={activeSteps}
                        />
                      ) : null}
                      <div className="row-actions" style={{ marginTop: 8 }}>
                        <button
                          type="button"
                          className="primary"
                          onClick={() => {
                            setActiveCasioShareContext({ slug: activeSkill.code, title: activeSkill.title });
                            if (activeKeys.length > 0) {
                              sendCasioHighlight(activeKeys, { model: activeModel, label: activeSkill.title });
                            } else {
                              openCasioDrawer({ model: activeModel });
                            }
                            onClose();
                          }}
                        >
                          ✨ Bật đèn dẫn phím trên máy {activeModel}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
