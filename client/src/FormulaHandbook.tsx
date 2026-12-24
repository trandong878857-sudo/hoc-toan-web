import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type FormulaHandbookCard, type PreExamFormulaDrillCard } from "./api";
import { MathText } from "./MathText";
import { PreExamFormulaGate, formulaTierMeta } from "./PreExamFormulaGate";
import { ShareFrameButton } from "./ShareFrameButton";
import { openStudentPlusModal } from "./StudentPlusModal";
import { formatActionError } from "./Toast";

export interface FormulaDisplayRow {
  label: string;
  tex: string;
}

export function FormulaRowsTable({
  rows,
  formulaTex,
}: {
  rows?: FormulaDisplayRow[];
  formulaTex: string;
}) {
  const effectiveRows: FormulaDisplayRow[] =
    rows && rows.length > 0 ? rows : formulaTex ? [{ label: "", tex: formulaTex }] : [];
  if (effectiveRows.length === 0) return null;
  return (
    <div className="formula-rows-table">
      {effectiveRows.map((row, idx) => (
        <div key={idx} className="formula-row">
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
  );
}

type FilterChipKey = "all" | "10" | "11" | "12" | "fast_trick" | "param_m";

const FILTER_CHIPS: { key: FilterChipKey; label: string }[] = [
  { key: "all", label: "Tất cả" },
  { key: "10", label: "Lớp 10" },
  { key: "11", label: "Lớp 11" },
  { key: "12", label: "Lớp 12" },
  { key: "fast_trick", label: "⚡ Giải nhanh 9+" },
  { key: "param_m", label: "🎯 Tham số m · V-ACT" },
];

function stripVietnameseTones(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

function statusMeta(status: FormulaHandbookCard["status"]): { label: string; className: string } {
  if (status === "mastered") return { label: "Nhớ vững", className: "formula-status-mastered" };
  if (status === "fading") return { label: "Sắp quên", className: "formula-status-fading" };
  return { label: "Cần ôn", className: "formula-status-review" };
}

function toDrillCard(card: FormulaHandbookCard): PreExamFormulaDrillCard {
  return {
    slug: card.slug,
    knowledgeCode: card.knowledgeCode,
    grade: card.grade,
    tier: card.tier,
    title: card.title,
    quizPromptTex: card.quizPromptTex,
    shuffledOptions: card.shuffledOptions,
  };
}

export function FormulaHandbook({
  sessionToken,
  accessCode,
}: {
  sessionToken?: string;
  accessCode?: string;
}) {
  const queryClient = useQueryClient();
  const [chip, setChip] = useState<FilterChipKey>("all");
  const [search, setSearch] = useState("");
  const [practiceCards, setPracticeCards] = useState<PreExamFormulaDrillCard[] | null>(null);

  const handbook = useQuery({
    queryKey: ["formula-handbook", sessionToken ?? "", accessCode ?? ""],
    queryFn: () =>
      api.listFormulaHandbook({
        sessionToken: sessionToken || undefined,
        accessCode: accessCode || undefined,
      }),
    retry: false,
  });

  const allCards = handbook.data?.cards ?? [];

  const counts = useMemo(() => {
    let mastered = 0;
    let fading = 0;
    let needReview = 0;
    for (const c of allCards) {
      if (c.status === "mastered") mastered++;
      else if (c.status === "fading") fading++;
      else needReview++;
    }
    return { mastered, fading, needReview };
  }, [allCards]);

  const filtered = useMemo(() => {
    const q = stripVietnameseTones(search.trim());
    return allCards.filter((card) => {
      if (chip === "10" || chip === "11" || chip === "12") {
        if (card.grade !== chip) return false;
      } else if (chip === "fast_trick") {
        if (card.tier !== "fast_trick") return false;
      } else if (chip === "param_m") {
        if (card.tier !== "param_m" && card.grade !== "V-ACT") return false;
      }
      if (!q) return true;
      const hay = stripVietnameseTones(`${card.title} ${card.knowledgeCode} ${card.formulaTex} ${card.tipTex} lop ${card.grade}`);
      return hay.includes(q);
    });
  }, [allCards, chip, search]);

  const startQuickDrill = () => {
    const unlockedFiltered = filtered.filter((c) => !c.locked);
    const pool = unlockedFiltered.length > 0 ? unlockedFiltered : allCards.filter((c) => !c.locked);
    if (!pool.length) {
      openStudentPlusModal("Các công thức Giải nhanh 9+ & Tham số m nằm trong gói Học Tốt Plus.");
      return;
    }
    // Ưu tiên thẻ "Sắp quên" / "Cần ôn" có độ nhớ hiệu dụng thấp nhất
    const sorted = [...pool].sort((a, b) => {
      const rank = (s: FormulaHandbookCard["status"]) => (s === "fading" ? 0 : s === "need_review" ? 1 : 2);
      const rDiff = rank(a.status) - rank(b.status);
      if (rDiff !== 0) return rDiff;
      return a.pEffective - b.pEffective;
    });
    setPracticeCards(sorted.slice(0, 6).map(toDrillCard));
  };

  const closePractice = () => {
    setPracticeCards(null);
    void queryClient.invalidateQueries({ queryKey: ["formula-handbook"] });
  };

  if (practiceCards) {
    return (
      <section className="formula-handbook-drill-wrap">
        <PreExamFormulaGate
          mode="self-practice"
          cardsOverride={practiceCards}
          sessionToken={sessionToken}
          accessCode={accessCode}
          onComplete={closePractice}
          onSkip={closePractice}
        />
      </section>
    );
  }

  return (
    <div className="formula-handbook">
      <section className="data-panel formula-handbook-hero">
        <div className="formula-handbook-head">
          <div>
            <h2>Sổ tay công thức</h2>
            <p className="formula-handbook-sub">
              {allCards.length} công thức trọng tâm — tự ghi nhớ mức thuộc để khảo lại đúng lúc sắp quên.
            </p>
          </div>
          <button
            type="button"
            className="primary formula-handbook-cta"
            disabled={allCards.length === 0}
            onClick={startQuickDrill}
          >
            ⚡ Khảo nhanh 6 công thức sắp quên
          </button>
        </div>

        <div className="formula-handbook-stats" aria-label="Tình trạng ghi nhớ">
          <span className="formula-stat-pill">
            <i className="formula-status-dot formula-status-mastered" aria-hidden="true" />
            Nhớ vững: <b>{counts.mastered}</b>
          </span>
          <span className="formula-stat-pill">
            <i className="formula-status-dot formula-status-fading" aria-hidden="true" />
            Sắp quên: <b>{counts.fading}</b>
          </span>
          <span className="formula-stat-pill">
            <i className="formula-status-dot formula-status-review" aria-hidden="true" />
            Cần ôn: <b>{counts.needReview}</b>
          </span>
        </div>

        <div className="formula-handbook-controls">
          <div className="formula-handbook-chips" role="tablist" aria-label="Lọc công thức theo nhóm">
            {FILTER_CHIPS.map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={chip === item.key}
                className={`formula-chip${chip === item.key ? " active" : ""}`}
                onClick={() => setChip(item.key)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <input
            type="search"
            className="formula-handbook-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm công thức, chương, mẹo nhớ…"
            aria-label="Tìm công thức"
          />
        </div>
      </section>

      {handbook.isPending ? (
        <div className="loading">Đang mở sổ tay công thức…</div>
      ) : handbook.error ? (
        <section className="data-panel">
          <p className="error">{formatActionError(handbook.error)}</p>
        </section>
      ) : filtered.length === 0 ? (
        <section className="data-panel">
          <p className="form-note">Không tìm thấy công thức phù hợp — em thử đổi bộ lọc hoặc xóa từ khóa nhé.</p>
        </section>
      ) : (
        <div className="formula-handbook-grid">
          {filtered.map((card) => {
            const tier = formulaTierMeta(card.tier);
            const st = statusMeta(card.status);
            return (
              <article key={card.slug} className="formula-card">
                <div className="formula-card-top">
                  <div className="formula-card-badges">
                    <span className={`formula-tier-badge ${tier.className}`}>{tier.label}</span>
                    <span className="formula-grade-badge">
                      {card.grade === "V-ACT" ? "V-ACT" : `Lớp ${card.grade}`}
                    </span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span className={`formula-status-tag ${st.className}`} title={`Độ nhớ: ${Math.round(card.pEffective * 100)}%`}>
                      <i className={`formula-status-dot ${st.className}`} aria-hidden="true" />
                      {st.label}
                    </span>
                    <ShareFrameButton
                      type="kien-thuc"
                      slug={card.slug}
                      title={card.title}
                      subtitle={card.grade === "V-ACT" ? "V-ACT" : `Lớp ${card.grade}`}
                      stemTex={card.quizPromptTex || card.title}
                      compact
                    />
                  </div>
                </div>
                <h3 className="formula-card-title">{typeof card.title === "string" && (card.title.includes("$") || card.title.includes("\\")) ? <MathText>{card.title}</MathText> : card.title}</h3>
                {card.locked ? (
                  <div className="formula-card-locked">
                    <span>🔒 Công thức {card.tier === "param_m" ? "Tham số m" : "Giải nhanh 9+"} dành cho Học Tốt Plus</span>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() =>
                        openStudentPlusModal(
                          "Mở khóa toàn bộ công thức Giải nhanh 9+, Tham số m & V-ACT trong Sổ tay với Học Tốt Plus.",
                        )
                      }
                    >
                      ⚡ Mở khóa với Plus
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="formula-card-math">
                      <FormulaRowsTable rows={card.formulaRows} formulaTex={card.formulaTex} />
                    </div>
                    {card.tipTex ? (
                      <div className="formula-tip-strip formula-tip-compact">
                        <strong>💡 Mẹo nhớ:</strong>{" "}
                        <MathText>{card.tipTex}</MathText>
                      </div>
                    ) : null}
                  </>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
