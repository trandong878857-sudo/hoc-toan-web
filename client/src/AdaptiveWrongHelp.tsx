import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import { MathText } from "./MathText";
import { openQuickAskWithContext } from "./quickAskDraft";
import { CasioGuideButton, CasioOpenButton, extractCasioKeysFromText } from "./CasioDrawer";
import { openStudentPlusModal } from "./StudentPlusModal";

// Gợi ý thích ứng dưới một câu làm sai (migration 0058 + nối submit):
// - đoán nhanh (RTE): khóa gợi ý, nhắc đọc lại đề làm tử tế;
// - sai thật: lý do phương án nhiễu (nếu đã sinh distractor), tóm tắt
//   công thức, nút Ôn nhanh 3 câu tương tự (chấm ở máy chủ) và nút
//   Hỏi Gia sư AI Socrates tối đa 4 lượt (lượt đầu Gia sư hỏi ngược,
//   không giải hộ ngay).

export type AdaptiveInfo = NonNullable<
  ApiResponse<typeof api, "submitQuiz">["results"][number]["adaptive"]
>;

const VI_DIACRITIC_RE = /[\u00C0-\u024F\u1E00-\u1EFF]/;
const MATH_FUNC_NAMES = new Set([
  "sin", "cos", "tan", "cot", "sec", "csc", "log", "ln", "lim", "max", "min", "mod", "exp", "det",
]);

/**
 * Chuẩn hóa chuỗi "Công thức cần nhớ" (`formulaSummaryTex`):
 * Nếu một dòng công thức bị AI/dữ liệu chỉ bọc `$` một phần
 * (vd: `u_n = u_1 + (n-1)d = 2 + 3(n-1) = 3n - 1 \quad $(n \in \mathbb{N}^*)$`)
 * hoặc để trần hoàn toàn mà không có từ tiếng Việt bên ngoài `\text{...}`,
 * tự động gộp và bọc trọn `$...$` để KaTeX vẽ liền mạch 100%.
 */
export function normalizeFormulaSummaryTex(raw: string): string {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return "";
  return trimmed
    .split("\n")
    .map((line) => {
      const s = line.trim();
      if (!s) return "";
      if (/^Mẹo\s*:/i.test(s)) return s;
      // Kiểm tra xem ngoài \text{...} có từ tiếng Việt hoặc từ chữ thường dài không
      const withoutTextCmd = s.replace(/\\text\{[^{}]*\}/g, "");
      if (VI_DIACRITIC_RE.test(withoutTextCmd)) return s;
      const withoutCommands = withoutTextCmd.replace(/\\[A-Za-z]+/g, " ");
      const plainWords = withoutCommands.match(/[A-Za-z]{2,}/g) ?? [];
      const hasProseWord = plainWords.some((w) => !MATH_FUNC_NAMES.has(w.toLowerCase()));
      if (hasProseWord) return s;
      // Là dòng công thức thuần nhưng thiếu dấu $ hoặc chỉ bọc $ một phần -> gộp thành 1 biểu thức $...$
      const hasMath = /[_^=\\]/.test(s);
      if (!hasMath) return s;
      const stripped = s.replace(/^\$\$?|\$\$?$/g, "").replace(/\$/g, "").trim();
      return stripped ? `$${stripped}$` : s;
    })
    .filter(Boolean)
    .join("\n");
}

type DrillResult = ApiResponse<typeof api, "adaptiveSubmitDrill">;
type SocraticTurn = ApiResponse<typeof api, "adaptiveSocraticTurn">;

type DrillItemLike = {
  questionId: number;
  variantId?: number;
  source?: "bank" | "ai_variant";
  promptTex: string;
  options: string[];
  difficultyLevel: number;
};

function DrillQuestion({ drill, accessCode, sessionToken }: {
  drill: DrillItemLike;
  accessCode?: string;
  sessionToken?: string;
}) {
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState<number | null>(null);
  const [result, setResult] = useState<DrillResult | null>(null);
  const startedAt = useRef(Date.now());
  const submit = useMutation({
    mutationFn: () => api.adaptiveSubmitDrill({
      accessCode, sessionToken,
      questionId: drill.questionId,
      variantId: drill.variantId,
      selectedIndex: picked ?? 0,
      timeSpentMs: Date.now() - startedAt.current,
    }),
    onSuccess: (data) => {
      setResult(data);
      void queryClient.invalidateQueries({ queryKey: ["adaptive-mastery"] });
    },
  });
  const radioName = drill.variantId ? `drill-var-${drill.variantId}` : `drill-${drill.questionId}`;
  return <fieldset className={`adaptive-drill-question${result ? (result.correct ? " correct" : " wrong") : ""}`}>
    <legend><small>{drill.source === "ai_variant" ? "✨ Biến thể AI · " : ""}Mức {drill.difficultyLevel}</small></legend>
    <MathText>{drill.promptTex}</MathText>
    <div className="generated-options">
      {drill.options.map((option, index) => <label key={index}>
        <input
          type="radio"
          name={radioName}
          checked={picked === index}
          disabled={Boolean(result)}
          onChange={() => setPicked(index)}
          aria-label={`Chọn đáp án ${String.fromCharCode(65 + index)} cho câu ôn nhanh`}
        />
        <span><b>{String.fromCharCode(65 + index)}.</b> <MathText>{option}</MathText></span>
      </label>)}
    </div>
    {result ? <div className="explanation">
      {result.isRapidGuess && !result.correct ? <>
        <b>Chưa đúng</b>
        <p>Em trả lời nhanh bất thường nên lượt này chưa tính vào mức vững, đáp án và lời giải đang khóa — em đọc lại đề rồi làm lại tử tế nhé.</p>
      </> : <>
        <b>{result.correct ? "Chính xác" : `Đáp án đúng: ${result.answerTex}`}</b>
        {result.explanationTex ? <MathText className="explanation-text">{result.explanationTex}</MathText> : null}
      </>}
    </div> : <button
      type="button" className="secondary"
      disabled={picked === null || submit.isPending}
      onClick={() => submit.mutate()}
    >{submit.isPending ? "Đang chấm…" : "Kiểm tra"}</button>}
    {submit.error ? <p className="error">{String(submit.error)}</p> : null}
  </fieldset>;
}

function SocraticBox({ questionSource, questionId, selectedOption, accessCode, sessionToken }: {
  questionSource: "bank" | "library" | "lesson";
  questionId: number;
  selectedOption?: string;
  accessCode?: string;
  sessionToken?: string;
}) {
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [messages, setMessages] = useState<{ role: "tutor" | "student"; text: string }[]>([]);
  const [reply, setReply] = useState("");
  const [canContinue, setCanContinue] = useState(true);
  const [turn, setTurn] = useState(0);
  const send = useMutation({
    mutationFn: (studentReply?: string) => api.adaptiveSocraticTurn({
      accessCode, sessionToken, questionSource, questionId,
      sessionId: sessionId ?? undefined,
      selectedOption,
      studentReply,
    }),
    onSuccess: (data: SocraticTurn, studentReply) => {
      setSessionId(data.sessionId);
      setTurn(data.turn);
      setCanContinue(data.canContinue);
      setMessages((current) => [
        ...current,
        ...(studentReply ? [{ role: "student" as const, text: studentReply }] : []),
        { role: "tutor" as const, text: data.reply },
      ]);
      setReply("");
    },
  });
  if (!messages.length && !send.isPending && !send.error) {
    return <button type="button" className="secondary" onClick={() => send.mutate(undefined)}>
      Hỏi Gia sư AI
    </button>;
  }
  return <div className="adaptive-socratic" aria-label="Gia sư AI hỏi ngược">
    <b>Gia sư AI{turn ? ` · lượt ${turn}/4` : ""}</b>
    {messages.map((message, index) => <div
      key={index}
      className={message.role === "tutor" ? "adaptive-socratic-tutor" : "adaptive-socratic-student"}
    >
      <span>{message.role === "tutor" ? "Gia sư" : "Em"}</span>
      <MathText>{message.text}</MathText>
    </div>)}
    {send.isPending ? <p className="gate-note">Gia sư đang nghĩ…</p> : null}
    {send.error ? <div className="adaptive-quota-err">
      <p className="error">{String(send.error)}</p>
      {/Plus|hết .* lượt/i.test(String(send.error)) ? (
        <button type="button" className="primary" onClick={() => openStudentPlusModal(String(send.error))}>
          ⚡ Nâng cấp Học Tốt Plus
        </button>
      ) : null}
    </div> : null}
    {canContinue && messages.length ? <form onSubmit={(event) => {
      event.preventDefault();
      if (reply.trim()) send.mutate(reply.trim());
    }}>
      <label className="field">
        <span>Em trả lời Gia sư</span>
        <textarea
          value={reply} onChange={(event) => setReply(event.target.value)}
          rows={2} maxLength={2000}
          placeholder="Viết suy nghĩ của em: em đã làm thế nào, vướng ở đâu?"
          aria-label="Trả lời Gia sư AI"
        />
      </label>
      <button type="submit" className="primary" disabled={send.isPending || !reply.trim()}>
        Gửi cho Gia sư
      </button>
    </form> : messages.length ? <p className="gate-note">
      Phiên hỏi ngược đã kết thúc (tối đa 4 lượt) — em xem lời giải rồi ôn nhanh 3 câu tương tự nhé.
    </p> : null}
  </div>;
}

export function AdaptiveWrongHelp({ questionSource, questionId, selectedOption, adaptive, accessCode, sessionToken }: {
  questionSource?: "bank" | "library" | "lesson";
  questionId: number;
  selectedOption?: string;
  adaptive?: AdaptiveInfo;
  accessCode?: string;
  sessionToken?: string;
}) {
  const [drillOpen, setDrillOpen] = useState(false);
  const [similarOpen, setSimilarOpen] = useState(false);
  const [similarItems, setSimilarItems] = useState<DrillItemLike[]>([]);
  const [similarMeta, setSimilarMeta] = useState<{ allowAiSimilarGen: boolean; effectiveTier: string; notice?: string } | null>(null);
  const resolvedSource: "bank" | "library" | "lesson" = questionSource ?? adaptive?.questionSource ?? "bank";
  const loadSimilar = useMutation({
    mutationFn: (mode: "bank_first" | "ai_variant") =>
      api.getSelfPracticeSimilarQuestions({
        accessCode,
        sessionToken,
        sourceKind: resolvedSource,
        questionId,
        count: mode === "ai_variant" ? 1 : 5,
        mode,
        excludeVariantIds: similarItems.filter((i) => i.variantId).map((i) => i.variantId!),
      }),
    onSuccess: (res, mode) => {
      setSimilarOpen(true);
      setSimilarMeta({
        allowAiSimilarGen: res.allowAiSimilarGen,
        effectiveTier: res.effectiveTier,
        notice: res.notice,
      });
      if (mode === "ai_variant") {
        setSimilarItems((prev) => [...prev, ...res.items]);
      } else {
        setSimilarItems(res.items);
      }
    },
  });
  if (!adaptive || (!accessCode && !sessionToken)) {
    return <div className="adaptive-help" role="note">
      <b>Ôn nhanh câu tương tự và Hỏi Gia sư AI</b>
      <span>Hai nút này chỉ hiện khi đăng nhập tài khoản học sinh, nộp bài và làm sai câu này. Xem bằng giáo viên/admin hoặc chưa đăng nhập sẽ không thấy.</span>
    </div>;
  }
  if (adaptive.isRapidGuess) {
    return <div className="adaptive-help adaptive-rapid" role="note">
      <b>Em trả lời câu này nhanh bất thường</b>
      <span>Lượt này chưa tính vào mức vững, đáp án và lời giải đang khóa — em đọc lại đề rồi làm lại tử tế nhé.</span>
    </div>;
  }
  const diagExtra = adaptive.diagnosis as (typeof adaptive.diagnosis & { summary?: string }) | null;
  const prerequisiteLabel = (adaptive as AdaptiveInfo & { prerequisiteLabel?: string }).prerequisiteLabel;
  return <div className="adaptive-help">
    {adaptive.diagnosis ? <div className="adaptive-distractor adaptive-diagnosis">
      <b><MathText>{adaptive.diagnosis.title}</MathText></b>
      <MathText>{adaptive.diagnosis.reason}</MathText>
      {diagExtra?.summary ? <span><MathText>{diagExtra.summary}</MathText></span> : null}
      {adaptive.diagnosis.wrongStatements.length ? <ul>
        {adaptive.diagnosis.wrongStatements.map((item) => <li key={item.index}>
          <b>{item.letter})</b> em chọn {item.submitted}, đúng là {item.expected}
        </li>)}
      </ul> : null}
      {adaptive.diagnosis.misconception
        ? <span>Lỗi thường gặp: <MathText>{adaptive.diagnosis.misconception}</MathText></span>
        : null}
      {adaptive.diagnosis.hint
        ? <span>Gợi ý sửa: <MathText>{adaptive.diagnosis.hint}</MathText></span>
        : null}
      {prerequisiteLabel
        ? <span>Kiến thức nền liên quan: <MathText>{prerequisiteLabel}</MathText></span>
        : null}
    </div> : adaptive.distractorReason ? <div className="adaptive-distractor">
      <b>Vì sao phương án {adaptive.distractorReason.option} dễ nhầm?</b>
      <MathText>{adaptive.distractorReason.reason}</MathText>
      {adaptive.distractorReason.misconception
        ? <span>Lỗi thường gặp: <MathText>{adaptive.distractorReason.misconception}</MathText></span>
        : null}
    </div> : null}
    {adaptive.formulaSummaryTex ? (() => {
      const raw = adaptive.formulaSummaryTex.trim();
      const tipMatch = raw.match(/\nMẹo:\s*([\s\S]+)$/i);
      const mainFormula = normalizeFormulaSummaryTex(tipMatch ? raw.slice(0, tipMatch.index).trim() : raw);
      const tipText = (tipMatch?.[1] ?? "").trim();
      return <div className="adaptive-formula">
        <b>Công thức cần nhớ</b>
        <MathText>{mainFormula}</MathText>
        {tipText ? <div className="adaptive-formula-tip">
          <span>💡 Mẹo tránh bẫy:</span> <MathText>{tipText}</MathText>
        </div> : null}
      </div>;
    })() : null}
    <div className="row-actions">
      <button
        type="button"
        className="secondary"
        aria-expanded={similarOpen}
        disabled={loadSimilar.isPending}
        onClick={() => {
          if (similarOpen && similarItems.length > 0) {
            setSimilarOpen(false);
          } else {
            loadSimilar.mutate("bank_first");
          }
        }}
      >
        {loadSimilar.isPending
          ? "Đang tìm 5 câu tương tự…"
          : similarOpen
            ? "Đóng 5 câu tương tự"
            : "🔁 Luyện 5 câu tương tự dạng này"}
      </button>
      {adaptive.drill.length ? <button
        type="button" className="secondary" aria-expanded={drillOpen}
        onClick={() => setDrillOpen((value) => !value)}
      >{drillOpen ? "Đóng ôn nhanh" : `Ôn nhanh ${adaptive.drill.length} câu`}</button> : null}
      <button
        type="button"
        className="secondary"
        onClick={() => {
          const summaryParts: string[] = [];
          if (adaptive.diagnosis?.title) summaryParts.push(adaptive.diagnosis.title);
          if (adaptive.diagnosis?.misconception) summaryParts.push(`Lỗi thường gặp: ${adaptive.diagnosis.misconception}`);
          else if (adaptive.distractorReason?.reason) summaryParts.push(adaptive.distractorReason.reason);
          if (adaptive.formulaSummaryTex) summaryParts.push(`Công thức liên quan: ${adaptive.formulaSummaryTex.slice(0, 300)}`);
          openQuickAskWithContext({
            promptText: `Em đang làm sai câu #${questionId} và muốn hỏi sâu hơn: ${summaryParts.join(". ")}. Thầy giảng chậm từng bước giúp em nhé!`,
            contextKind: questionSource ?? adaptive.questionSource,
            contextId: questionId,
            contextLabel: `Câu hỏi #${questionId} (vừa làm sai)`,
          });
        }}
      >
        💬 Hỏi sâu ở Hỏi liền →
      </button>
      <CasioOpenButton compact />
      {(() => {
        const hintBlob = [
          adaptive.diagnosis?.reason,
          adaptive.diagnosis?.hint,
          adaptive.formulaSummaryTex,
        ]
          .filter(Boolean)
          .join("\n");
        const casioKeys = extractCasioKeysFromText(hintBlob);
        return casioKeys.length > 0 ? (
          <CasioGuideButton keys={casioKeys} guideTitle={`Câu #${questionId}`} />
        ) : null;
      })()}
    </div>
    {similarOpen ? <div className="adaptive-drill">
      {similarItems.length > 0 ? similarItems.map((item, idx) => <DrillQuestion
        key={item.variantId ? `var-${item.variantId}` : `bank-${item.questionId}-${idx}`}
        drill={item}
        accessCode={accessCode}
        sessionToken={sessionToken}
      />) : <p className="gate-note">Chưa tìm thấy thêm câu trắc nghiệm tương tự chưa làm trong kho — em thử tạo biến thể AI nhé.</p>}
      {similarMeta?.notice ? <p className="gate-note">{similarMeta.notice}</p> : null}
      {loadSimilar.error ? <p className="error">{String(loadSimilar.error)}</p> : null}
      <div className="row-actions" style={{ marginTop: 8 }}>
        {similarMeta?.allowAiSimilarGen ? (
          <button
            type="button"
            className="secondary"
            disabled={loadSimilar.isPending}
            onClick={() => loadSimilar.mutate("ai_variant")}
          >
            {loadSimilar.isPending ? "AI đang tạo biến thể…" : "✨ Tạo biến thể mới tương tự câu này"}
          </button>
        ) : (
          <button
            type="button"
            className="text-button"
            onClick={() =>
              openStudentPlusModal(
                "Nâng lên gói Luyện đề Pro để mở Video bài giải & bấm máy 580/880 + AI tạo biến thể mới tương tự câu này.",
              )
            }
          >
            🎬 Xem video giải &amp; bấm máy 580/880 + AI tạo biến thể → Nâng lên Luyện đề Pro
          </button>
        )}
      </div>
    </div> : null}
    {drillOpen ? <div className="adaptive-drill">
      {adaptive.drill.map((drill) => <DrillQuestion
        key={drill.questionId} drill={drill}
        accessCode={accessCode} sessionToken={sessionToken}
      />)}
    </div> : null}
    <SocraticBox
      questionSource={questionSource ?? adaptive.questionSource} questionId={questionId}
      selectedOption={selectedOption ?? adaptive.selectedOption ?? undefined}
      accessCode={accessCode} sessionToken={sessionToken}
    />
  </div>;
}
