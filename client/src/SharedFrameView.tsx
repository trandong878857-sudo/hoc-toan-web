import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { openCasioDrawer, sendCasioHighlight, setActiveCasioShareContext, type CasioModel } from "./CasioDrawer";
import { CasioKeyStrip, CasioStepsChips } from "./CasioSkillReferenceCard";
import { stripCasioDisclaimerPrefix } from "./CasioPracticeLab";
import { FormulaRowsTable } from "./FormulaHandbook";
import { MathText } from "./MathText";
import { ShareFrameButton, type ShareFrameKind } from "./ShareFrameButton";
import { openStudentPlusModal } from "./StudentPlusModal";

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
  route: ParsedSharedFrameRoute;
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
                    <video
                      key={`${data.slug}-${activeCalc}`}
                      src={currentVideoUrl}
                      controls
                      playsInline
                      preload="metadata"
                      className="casio-lab-video"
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
