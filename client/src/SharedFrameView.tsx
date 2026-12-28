import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { openCasioDrawer, sendCasioHighlight, setActiveCasioShareContext, type CasioModel } from "./CasioDrawer";
import { CasioKeyStrip, CasioStepsChips } from "./CasioSkillReferenceCard";
import { stripCasioDisclaimerPrefix } from "./CasioPracticeLab";
import { FormulaRowsTable } from "./FormulaHandbook";
import { MathText } from "./MathText";
import { ShareFrameButton, type ShareFrameKind } from "./ShareFrameButton";
import { openStudentPlusModal } from "./StudentPlusModal";
import { type ParsedSharedFrameRoute as SharedRouteWithCourse } from "./sharedFrameRoute";
import { toast } from "./Toast";

interface PublicSharedCoursePayload {
  found: true;
  id: number;
  slug: string;
  canonicalPath: string;
  title: string;
  grade: string;
  description: string;
  audienceText: string;
  badgeText: string;
  productKind: string;
  targetSegment: string;
  priceVnd: number;
  listPriceVnd: number;
  syllabus: Array<{
    kind: "exam" | "lesson";
    position: number;
    title: string;
    isFreePreview: boolean;
    locked: boolean;
    previewToken: string | null;
    durationMinutes: number;
  }>;
  freePreviewCount: number;
  totalItemCount: number;
}

function SharedCoursePreviewView({
  slug,
  onNavigate,
}: {
  slug: string;
  onNavigate: (path: string) => void;
}) {
  const query = useQuery({
    queryKey: ["shared-course-preview-w7", slug],
    retry: false,
    queryFn: async () => {
      const res = await fetch(`/api/public/share-course/${encodeURIComponent(slug)}`, {
        headers: { "x-requested-with": "XMLHttpRequest" },
      });
      if (!res.ok) return null;
      return (await res.json()) as PublicSharedCoursePayload;
    },
  });

  if (query.isPending) {
    return (
      <section className="shared-frame-shell">
        <div className="shared-frame-card">
          <p className="loading">Đang mở thông tin khóa học chia sẻ…</p>
        </div>
      </section>
    );
  }

  const course = query.data;
  if (query.error || !course || !course.found) {
    return (
      <section className="shared-frame-shell">
        <div className="shared-frame-card shared-frame-notfound">
          <span className="library-chip">Liên kết khóa học</span>
          <h1>Không tìm thấy khóa học này</h1>
          <p className="form-note">
            Khóa học có thể đang ở trạng thái bản nháp, riêng tư hoặc đã lưu trữ.
          </p>
          <div className="row-actions" style={{ marginTop: 14 }}>
            <button type="button" className="primary" onClick={() => onNavigate("/")}>
              Về trang chủ Học Gì Học Đi
            </button>
          </div>
        </div>
      </section>
    );
  }

  const copyShareUrl = () => {
    const url = `${window.location.origin}${course.canonicalPath}`;
    try {
      void navigator.clipboard?.writeText(url);
      toast.success("Đã sao chép link khóa học", url);
    } catch {
      toast.info("Link khóa học", url);
    }
  };

  return (
    <section className="shared-frame-shell">
      <div className="shared-frame-card" style={{ display: "grid", gap: 14 }}>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
            <span className="library-chip strong">{course.grade}</span>
            {course.badgeText ? <span className="library-chip">{course.badgeText}</span> : null}
            <span className="library-chip">
              {course.freePreviewCount > 0 ? `${course.freePreviewCount} mục học thử miễn phí` : "Xem trước mục lục"}
            </span>
          </div>
          <button type="button" className="secondary" onClick={copyShareUrl}>
            🔗 Sao chép link chia sẻ
          </button>
        </div>

        <h1 style={{ margin: 0, fontSize: "clamp(1.35rem, 3vw, 1.85rem)", lineHeight: 1.3 }}>{course.title}</h1>
        {course.audienceText ? <p style={{ margin: 0, fontWeight: 600 }}>🎯 {course.audienceText}</p> : null}
        {course.description ? <p className="form-note" style={{ margin: 0, lineHeight: 1.6 }}>{course.description}</p> : null}

        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", paddingTop: 6 }}>
          {course.priceVnd > 0 ? (
            <strong style={{ fontSize: "1.25rem", color: "var(--accent)" }}>
              {course.priceVnd.toLocaleString("vi-VN")}đ
            </strong>
          ) : (
            <strong style={{ fontSize: "1.15rem", color: "#059669" }}>Miễn phí</strong>
          )}
          {course.listPriceVnd > course.priceVnd ? (
            <span style={{ textDecoration: "line-through", opacity: 0.6 }}>
              {course.listPriceVnd.toLocaleString("vi-VN")}đ
            </span>
          ) : null}
          <button type="button" className="primary" onClick={() => onNavigate("/?courses=1")}>
            Xem trên Mặt tiền khóa học →
          </button>
        </div>

        <div style={{ borderTop: "1px solid var(--border)", paddingTop: 12, display: "grid", gap: 8 }}>
          <h2 style={{ margin: 0, fontSize: "1.05rem" }}>
            Nội dung khóa học ({course.totalItemCount} mục)
          </h2>
          {course.syllabus.length === 0 ? (
            <p className="form-note">Mục lục khóa học đang được cập nhật.</p>
          ) : (
            <div style={{ display: "grid", gap: 8 }}>
              {course.syllabus.map((item) => (
                <div
                  key={`${item.kind}-${item.position}-${item.title}`}
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8,
                    padding: "10px 12px",
                    borderRadius: 10,
                    border: "1px solid var(--border)",
                    background: item.isFreePreview ? "color-mix(in srgb, #10b981 8%, var(--surface))" : "var(--surface)",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <b>
                      {item.position}. {item.title}
                    </b>
                    <div style={{ fontSize: "0.82rem", color: "var(--dim)" }}>
                      {item.kind === "exam" ? "Đề luyện" : "Bài giảng"} · {item.durationMinutes} phút
                    </div>
                  </div>
                  {item.isFreePreview ? (
                    item.previewToken ? (
                      <a className="primary" href={`/thi/${encodeURIComponent(item.previewToken)}`}>
                        ✨ Học thử miễn phí
                      </a>
                    ) : (
                      <span className="library-chip strong">✨ Mục học thử miễn phí</span>
                    )
                  ) : (
                    <span className="library-chip">🔒 Mở khóa để học</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

const RETURN_TO_STORAGE_KEY = "ht-share-return-to";
const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];
const STATEMENT_LETTERS = ["a", "b", "c", "d", "e", "f"];

/** Cắt bỏ tiền tố nhãn phương án lặp sẵn trong dữ liệu (`A. `, `C) `, `a) `) trước khi ghép nhãn hiển thị. */
export function stripChoiceLabelPrefix(raw: string, questionType?: string | null): string {
  let out = String(raw ?? "").trim();
  const re =
    questionType === "true_false"
      ? /^(?:\*\*)?\s*[a-fA-F]\s*[\.\):]\s*(?:\*\*)?\s*/
      : /^(?:\*\*)?\s*[A-F]\s*[\.\):]\s*(?:\*\*)?\s*/;
  let guard = 0;
  while (guard < 3 && re.test(out)) {
    const next = out.replace(re, "").trim();
    if (!next || next === out) break;
    out = next;
    guard += 1;
  }
  return out;
}

export interface ParsedSharedFrameRoute {
  type: ShareFrameKind;
  slug: string;
  calc?: CasioModel;
}

export function parseSharedFrameRoute(pathname: string, search = ""): ParsedSharedFrameRoute | null {
  const clean = pathname.replace(/\/+$/, "");
  const m = /^\/s\/(casio|cau-hoi|kien-thuc)\/([^/?#]+)$/.exec(clean);
  if (!m) return null;
  let slug = m[2] ?? "";
  try {
    slug = decodeURIComponent(slug);
  } catch {
    return null;
  }
  if (!slug.trim()) return null;
  let calc: CasioModel | undefined;
  try {
    const params = new URLSearchParams(search);
    const rawCalc = params.get("calc");
    if (rawCalc === "580" || rawCalc === "880") calc = rawCalc;
  } catch {
    // ignore
  }
  return { type: m[1] as ShareFrameKind, slug: slug.trim(), calc };
}

export function saveShareReturnTo(path: string): void {
  try {
    if (path.startsWith("/s/")) {
      window.sessionStorage.setItem(RETURN_TO_STORAGE_KEY, path);
    }
  } catch {
    // ignore
  }
}

export function consumeShareReturnTo(): string | null {
  try {
    const fromQuery = new URLSearchParams(window.location.search).get("returnTo");
    const saved = fromQuery || window.sessionStorage.getItem(RETURN_TO_STORAGE_KEY);
    if (saved && saved.startsWith("/s/")) {
      window.sessionStorage.removeItem(RETURN_TO_STORAGE_KEY);
      return saved;
    }
  } catch {
    // ignore
  }
  return null;
}

const QUESTION_TYPE_LABELS: Record<string, string> = {
  multiple_choice: "Trắc nghiệm",
  true_false: "Đúng / Sai",
  short_answer: "Trả lời ngắn",
  essay: "Tự luận",
};

export function SharedFrameView({
  route,
  studentSession,
  studentCode,
  onNavigate,
}: {
  route: SharedRouteWithCourse;
  studentSession?: string;
  studentCode?: string;
  onNavigate: (path: string) => void;
}) {
  if (route.type === "khoa-hoc") {
    return <SharedCoursePreviewView slug={route.slug} onNavigate={onNavigate} />;
  }
  return (
    <SharedContentFrameInner
      route={{ type: route.type as ShareFrameKind, slug: route.slug, calc: route.calc }}
      studentSession={studentSession}
      studentCode={studentCode}
      onNavigate={onNavigate}
    />
  );
}

function SharedContentFrameInner({
  route,
  studentSession,
  studentCode,
  onNavigate,
}: {
  route: { type: ShareFrameKind; slug: string; calc?: CasioModel };
  studentSession?: string;
  studentCode?: string;
  onNavigate: (path: string) => void;
}) {
  const [activeCalc, setActiveCalc] = useState<CasioModel>(route.calc ?? "580");

  useEffect(() => {
    if (route.calc) setActiveCalc(route.calc);
  }, [route.calc]);

  const query = useQuery({
    queryKey: [
      "shared-frame",
      route.type,
      route.slug,
      route.calc ?? "",
      studentSession ?? "",
      studentCode ?? "",
    ],
    queryFn: () =>
      api.getSharedFrame({
        type: route.type,
        slug: route.slug,
        calc: route.calc,
        sessionToken: studentSession || undefined,
        accessCode: studentCode || undefined,
      }),
    retry: false,
  });

  const data = query.data;

  useEffect(() => {
    if (data && data.found && !route.calc) {
      setActiveCalc(data.activeCalc);
    }
    if (data && data.found && (data.type === "casio" || data.casioSkillCode)) {
      setActiveCasioShareContext({
        slug: data.casioSkillCode || data.slug,
        title: data.title,
      });
    }
  }, [data, route.calc]);

  if (query.isPending) {
    return (
      <section className="shared-frame-shell">
        <div className="shared-frame-card">
          <p className="loading">Đang mở nội dung chia sẻ…</p>
        </div>
      </section>
    );
  }

  if (query.error || !data || !data.found) {
    return (
      <section className="shared-frame-shell">
        <div className="shared-frame-card shared-frame-notfound">
          <span className="library-chip">Liên kết chia sẻ</span>
          <h1>Không tìm thấy nội dung này</h1>
          <p className="form-note">
            {data && !data.found
              ? data.reason
              : "Liên kết có thể bị sai ký tự hoặc thuộc đề nội bộ chưa duyệt công khai."}
          </p>
          <div className="row-actions" style={{ marginTop: 14 }}>
            <button type="button" className="primary" onClick={() => onNavigate("/")}>
              Về trang chủ Học Gì Học Đi
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => window.location.assign("/?library=1")}
            >
              Xem Thư viện đề chuẩn
            </button>
          </div>
        </div>
      </section>
    );
  }

  const hasCasioData = Boolean(
    data.steps580 ||
      data.steps880 ||
      (data.keys580 && data.keys580.length > 0) ||
      (data.keys880 && data.keys880.length > 0) ||
      data.videoUrl580 ||
      data.videoUrl880,
  );
  const currentSteps = activeCalc === "880" ? data.steps880 || data.steps580 || "" : data.steps580 || data.steps880 || "";
  const currentKeys =
    activeCalc === "880"
      ? data.keys880?.length
        ? data.keys880
        : data.keys580 ?? []
      : data.keys580?.length
        ? data.keys580
        : data.keys880 ?? [];
  const currentVideoUrl =
    activeCalc === "880" ? data.videoUrl880 || data.videoUrl580 || "" : data.videoUrl580 || data.videoUrl880 || "";

  const handleLoginToUnlock = () => {
    const returnPath = `/s/${data.type}/${encodeURIComponent(data.slug)}${activeCalc ? `?calc=${activeCalc}` : ""}`;
    saveShareReturnTo(returnPath);
    window.location.assign(`/?auth=login&returnTo=${encodeURIComponent(returnPath)}`);
  };

  const handlePaidUnlock = () => {
    if (data.viewerRole === "guest") {
      handleLoginToUnlock();
      return;
    }
    openStudentPlusModal(
      "Mở khóa trọn bộ lời giải vận dụng cao, kỹ năng bấm máy Casio 580/880 và video bài giải với Học Tốt Plus.",
    );
  };

  const handlePracticeMore = () => {
    if (studentSession || studentCode) {
      window.location.assign("/hoc");
    } else {
      window.location.assign("/?library=1");
    }
  };

  const typeLabel =
    data.type === "casio"
      ? "Kỹ năng bấm máy Casio"
      : data.type === "cau-hoi"
        ? "Câu hỏi bài tập"
        : "Khung kiến thức";

  return (
    <section className="shared-frame-shell">
      <div className="shared-frame-topbar">
        <button type="button" className="secondary" onClick={() => onNavigate("/")}>
          ← Trang chủ
        </button>
        <div className="shared-frame-topbar-right">
          {data.type === "casio" ? (
            <button
              type="button"
              className="secondary"
              onClick={() => onNavigate("/luyen-bam-may")}
            >
              Phòng bấm máy
            </button>
          ) : null}
          <ShareFrameButton
            type={data.type}
            slug={data.slug}
            calc={data.type === "casio" || hasCasioData ? activeCalc : undefined}
            title={data.title}
            subtitle={[data.grade, data.topicName].filter(Boolean).join(" · ")}
            stemTex={data.stem}
            label="Chia sẻ"
          />
        </div>
      </div>

      <article className="shared-frame-card">
        {/* Nửa trên: Đề bài luôn hiển thị rõ nét 100% để học sinh cùng trao đổi hỏi bài */}
        <div className="shared-frame-meta">
          <span className="library-chip strong">{typeLabel}</span>
          {data.grade ? <span className="library-chip">{data.grade}</span> : null}
          {data.topicName ? <span className="library-chip">{data.topicName}</span> : null}
          {data.badge ? <span className="library-chip">{typeof data.badge === "string" && (data.badge.includes("$") || data.badge.includes("\\")) ? <MathText>{data.badge}</MathText> : data.badge}</span> : null}
          {data.questionType ? (
            <span className="library-chip">{QUESTION_TYPE_LABELS[data.questionType] ?? data.questionType}</span>
          ) : null}
        </div>

        <h1 className="shared-frame-title">
          <MathText>{data.title}</MathText>
        </h1>

        {data.sharedStemTex ? (
          <div className="shared-frame-shared-stem">
            <MathText>{data.sharedStemTex}</MathText>
          </div>
        ) : null}

        {data.stem ? (
          <div className="shared-frame-stem">
            <MathText>{data.stem}</MathText>
          </div>
        ) : null}

        {data.choices.length > 0 ? (
          <div className="shared-frame-choices">
            {data.choices.map((choice, idx) => {
              const prefix =
                data.questionType === "true_false"
                  ? `${STATEMENT_LETTERS[idx] ?? idx + 1})`
                  : `${OPTION_LETTERS[idx] ?? idx + 1}.`;
              const cleanChoice = stripChoiceLabelPrefix(choice, data.questionType);
              return (
                <div key={idx} className="shared-frame-choice">
                  <strong>{prefix}</strong>
                  <div className="shared-frame-choice-body">
                    <MathText>{cleanChoice}</MathText>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}

        {/* Nửa dưới: Mở khóa hoàn toàn hoặc Khung khóa 3 tầng tinh tế */}
        {data.unlocked ? (
          <div className="shared-frame-unlocked">
            {data.correctAnswer ? (
              <div className="shared-frame-answer-box">
                <strong>Đáp án:</strong>{" "}
                <MathText>{data.correctAnswer}</MathText>
              </div>
            ) : null}

            {data.solution ? (
              <div className="shared-frame-solution-box">
                <h2>{data.type === "kien-thuc" ? "Công thức & Trọng tâm" : "Lời giải & Mẹo làm bài"}</h2>
                <MathText>{data.solution}</MathText>
              </div>
            ) : null}

            {data.formulaCards && data.formulaCards.length > 0 ? (
              <div className="shared-frame-formulas">
                {data.formulaCards.map((fc) => (
                  <div key={fc.slug} className="shared-frame-formula-item">
                    <h3>{typeof fc.title === "string" && (fc.title.includes("$") || fc.title.includes("\\")) ? <MathText>{fc.title}</MathText> : fc.title}</h3>
                    <FormulaRowsTable formulaTex={fc.formulaTex} />
                    {fc.tipTex ? (
                      <div className="formula-tip-strip formula-tip-compact" style={{ marginTop: 8 }}>
                        <strong>💡 Mẹo nhớ:</strong> <MathText>{fc.tipTex}</MathText>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}

            {hasCasioData ? (
              <div className="shared-frame-casio-box">
                <div className="shared-frame-casio-head">
                  <h2>Hướng dẫn bấm máy Casio</h2>
                  <div className="casio-lab-model-switch" role="tablist" aria-label="Chọn đời máy Casio">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeCalc === "580"}
                      className={activeCalc === "580" ? "active" : ""}
                      onClick={() => setActiveCalc("580")}
                    >
                      fx-580VN X
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeCalc === "880"}
                      className={activeCalc === "880" ? "active" : ""}
                      onClick={() => setActiveCalc("880")}
                    >
                      fx-880BTG
                    </button>
                  </div>
                </div>

                {currentSteps ? (
                  <CasioStepsChips
                    label={`Thao tác ${activeCalc === "880" ? "fx-880BTG" : "fx-580VN X"}`}
                    stepsTex={currentSteps}
                  />
                ) : null}

                {currentKeys.length > 0 ? (
                  <CasioKeyStrip
                    keys={currentKeys}
                    activeModel={activeCalc === "880" ? "fx880btg" : "fx580vnx"}
                  />
                ) : null}

                {data.warningNote ? (
                  <div className="casio-lab-disclaimer" role="alert" style={{ marginTop: 10 }}>
                    <b>⚠️ Cảnh báo giới hạn của phép bấm dò:</b>{" "}
                    <MathText>{stripCasioDisclaimerPrefix(data.warningNote)}</MathText>
                  </div>
                ) : null}

                {currentVideoUrl ? (
                  <div className="shared-frame-video-wrap">
                    <SharedFrameCasioVideo
                      key={`${data.slug}-${activeCalc}`}
                      src={currentVideoUrl}
                      title={data.title}
                    />
                  </div>
                ) : null}

                <div className="row-actions" style={{ marginTop: 12 }}>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => openCasioDrawer({ model: activeCalc })}
                  >
                    🧮 Mở máy tính {activeCalc === "880" ? "fx-880BTG" : "fx-580VN X"}
                  </button>
                  {currentKeys.length > 0 ? (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() =>
                        sendCasioHighlight(currentKeys, {
                          model: activeCalc,
                          label: data.title,
                        })
                      }
                    >
                      ✨ Hướng dẫn bấm máy
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div className="shared-frame-footer-cta">
              <div>
                <strong>Muốn làm chủ chắc dạng toán này?</strong>
                <p>Hệ thống tự chọn thêm câu cùng chuyên đề và ghi nhớ lỗi sai để ôn đúng trọng tâm.</p>
              </div>
              <button type="button" className="primary" onClick={handlePracticeMore}>
                Luyện tiếp 5 câu tương tự trên Học Gì Học Đi →
              </button>
            </div>
          </div>
        ) : (
          <div className="shared-frame-locked-wrap">
            {data.teaserLine ? (
              <div className="shared-frame-teaser">
                <strong>Gợi mở ban đầu:</strong> <MathText>{data.teaserLine}</MathText>
              </div>
            ) : null}

            <div className="shared-frame-lock-panel" role="region" aria-label="Nội dung cần mở khóa">
              <div className="shared-frame-blur-placeholder" aria-hidden="true">
                <div className="shared-frame-skeleton-line w-80" />
                <div className="shared-frame-skeleton-line w-95" />
                <div className="shared-frame-skeleton-line w-65" />
              </div>
              <div className="shared-frame-lock-overlay">
                <div className="shared-frame-lock-badge">
                  {data.requiredTier === "paid" ? "🔒 Học Tốt Plus" : "🔒 Tài khoản miễn phí"}
                </div>
                <p>
                  {data.requiredTier === "paid"
                    ? "Trọn bộ lời giải chi tiết, mẹo bấm máy Casio 580/880 và video hướng dẫn dành cho gói Học Tốt Plus."
                    : "Đăng nhập miễn phí trong 15 giây để mở trọn lời giải chi tiết, công thức và hướng dẫn bấm máy Casio."}
                </p>
                {data.requiredTier === "paid" ? (
                  <button type="button" className="primary" onClick={handlePaidUnlock}>
                    Mở khóa lời giải &amp; máy tính với Học Tốt Plus
                  </button>
                ) : (
                  <button type="button" className="primary" onClick={handleLoginToUnlock}>
                    Đăng nhập miễn phí để xem trọn lời giải &amp; bấm máy
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </article>
    </section>
  );
}

const SHARED_VIDEO_SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

function SharedFrameCasioVideo({ src, title }: { src: string; title: string }) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [speed, setSpeed] = useState<number>(1);
  const [retryCount, setRetryCount] = useState<number>(0);
  const [failed, setFailed] = useState<boolean>(false);

  const effectiveSrc = useMemo(() => {
    if (retryCount === 0) return src;
    const sep = src.includes("?") ? "&" : "?";
    return `${src}${sep}_retry=${retryCount}`;
  }, [src, retryCount]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = speed;
  }, [speed, retryCount]);

  const handleFullscreen = () => {
    const vid = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    const wrap = wrapRef.current;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => undefined);
      return;
    }
    if (wrap && typeof wrap.requestFullscreen === "function") {
      void wrap.requestFullscreen().catch(() => {
        if (vid && typeof vid.requestFullscreen === "function") {
          void vid.requestFullscreen().catch(() => vid.webkitEnterFullscreen?.());
        } else {
          vid?.webkitEnterFullscreen?.();
        }
      });
    } else if (vid && typeof vid.requestFullscreen === "function") {
      void vid.requestFullscreen().catch(() => vid.webkitEnterFullscreen?.());
    } else {
      vid?.webkitEnterFullscreen?.();
    }
  };

  return (
    <div ref={wrapRef} className="casio-lab-video-shell">
      {failed ? (
        <div className="video-error-box" role="alert">
          <b>Không tải được video mẫu lúc này</b>
          <span>Kiểm tra kết nối mạng rồi bấm thử tải lại.</span>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setFailed(false);
              setRetryCount((n) => n + 1);
            }}
          >
            ↻ Tải lại video
          </button>
        </div>
      ) : (
        <video
          key={effectiveSrc}
          ref={videoRef}
          src={effectiveSrc}
          aria-label={title}
          controls
          playsInline
          preload="metadata"
          className="casio-lab-video"
          onLoadedMetadata={() => {
            setFailed(false);
            if (videoRef.current) videoRef.current.playbackRate = speed;
          }}
          onError={() => setFailed(true)}
        />
      )}
      <div className="casio-lab-video-controls">
        <div className="video-speed-group" role="group" aria-label="Tốc độ phát video">
          {SHARED_VIDEO_SPEEDS.map((r) => (
            <button
              key={r}
              type="button"
              className={`video-speed-chip${speed === r ? " active" : ""}`}
              onClick={() => setSpeed(r)}
            >
              {r}×
            </button>
          ))}
        </div>
        <button
          type="button"
          className="secondary video-fullscreen-btn"
          onClick={handleFullscreen}
        >
          ⛶ Toàn màn hình
        </button>
      </div>
    </div>
  );
}
