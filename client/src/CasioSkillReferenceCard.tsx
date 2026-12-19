import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import { openCasioDrawer, sendCasioHighlight, useCasioEnabled, type CasioModel } from "./CasioDrawer";
import { MathText } from "./MathText";
import { toast } from "./Toast";

export type CasioSkillItem = ApiResponse<typeof api, "listCasioSkills">["skills"][number];

export interface CasioSkillPrefillQuestion {
  id: number;
  grade: string;
  lesson: string;
  promptTex: string;
  answerTex: string;
  explanationTex?: string;
}

export function useCasioSkillsCatalog(opts?: { storefrontOnly?: boolean; teacherToken?: string; enabled?: boolean }) {
  const storefrontOnly = Boolean(opts?.storefrontOnly);
  const teacherToken = opts?.teacherToken;
  return useQuery({
    queryKey: ["casio-skills", storefrontOnly ? "storefront" : "all", teacherToken ? "teacher" : "public"],
    queryFn: () =>
      api.listCasioSkills({
        storefrontOnly: storefrontOnly || undefined,
        teacherToken: teacherToken || undefined,
      }),
    staleTime: 60_000,
    enabled: opts?.enabled ?? true,
  });
}

function resolveSkillKeys(skill: CasioSkillItem, model: CasioModel): string[] {
  if (model === "880" && skill.keys880.length > 0) return skill.keys880;
  if (skill.keys580.length > 0) return skill.keys580;
  return skill.keys880;
}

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

/**
 * Thẻ tham chiếu nhỏ đặt dưới lời giải bài thi/luyện tập khi câu hỏi được gắn 1 hoặc nhiều Bài tập nền bấm máy.
 * Bấm vào mở ngay khung xem tại chỗ (modal) không rời trang, kèm nút hướng dẫn bấm máy và video ngắn (nếu có).
 */
export function CasioSkillReferenceStrip({
  skillCodes,
  compact = false,
}: {
  skillCodes?: string[];
  compact?: boolean;
}) {
  const casioVisible = useCasioEnabled();
  const normalized = useMemo(
    () => (skillCodes ?? []).map((c) => c.trim().toLowerCase()).filter(Boolean),
    [skillCodes],
  );
  const catalog = useCasioSkillsCatalog({ enabled: normalized.length > 0 && casioVisible });
  const [activeCode, setActiveCode] = useState<string | null>(null);
  const [model, setModel] = useState<CasioModel>("580");

  const matchedSkills = useMemo(() => {
    const all = catalog.data?.skills ?? [];
    if (!all.length || !normalized.length) return [];
    const byCode = new Map(all.map((s) => [s.code, s]));
    return normalized.map((code) => byCode.get(code)).filter((item): item is CasioSkillItem => Boolean(item));
  }, [catalog.data?.skills, normalized]);

  if (!casioVisible || !normalized.length || !matchedSkills.length) return null;

  const activeSkill = activeCode ? matchedSkills.find((s) => s.code === activeCode) ?? null : null;

  return (
    <>
      <div className={`casio-ref-strip${compact ? " compact" : ""}`} role="region" aria-label="Cách bấm máy nhanh dạng này">
        <span className="casio-ref-strip-label">🧮 Cách bấm máy nhanh dạng này:</span>
        <div className="casio-ref-strip-links">
          {matchedSkills.map((skill) => (
            <button
              key={skill.code}
              type="button"
              className="casio-ref-chip"
              onClick={() => setActiveCode(skill.code)}
            >
              <span>{skill.title}</span>
              <span aria-hidden="true">→</span>
            </button>
          ))}
        </div>
      </div>

      {activeSkill ? (
        <div
          className="casio-ref-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Hướng dẫn bấm máy: ${activeSkill.title}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveCode(null);
          }}
        >
          <div className="casio-ref-modal">
            <div className="casio-ref-modal-head">
              <div>
                <div className="casio-lab-card-head" style={{ marginBottom: 4 }}>
                  <span className="library-chip strong">{activeSkill.topic}</span>
                  {activeSkill.badge ? <span className="library-chip">{activeSkill.badge}</span> : null}
                </div>
                <h3><MathText>{activeSkill.title}</MathText></h3>
              </div>
              <button
                type="button"
                className="secondary"
                aria-label="Đóng hướng dẫn bấm máy"
                onClick={() => setActiveCode(null)}
              >
                Đóng ✕
              </button>
            </div>

            <div className="casio-ref-modal-body">
              <div className="casio-ref-section">
                <span className="casio-ref-section-label">Bài tập nền chuẩn SGK</span>
                <div className="casio-lab-prompt">
                  <MathText>{activeSkill.promptTex}</MathText>
                </div>
              </div>

              <div className="casio-ref-model-bar">
                <span className="casio-ref-section-label" style={{ margin: 0 }}>Đời máy đang dùng:</span>
                <div className="casio-model-tabs" role="tablist" aria-label="Chọn đời máy Casio">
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
              </div>

              <div className="casio-ref-section">
                <span className="casio-ref-section-label">
                  Thao tác {model === "580" ? "Casio fx-580VN X" : "Casio fx-880BTG"}
                </span>
                <div className="casio-lab-steps">
                  <MathText>
                    {model === "580"
                      ? activeSkill.steps580Tex || activeSkill.steps880Tex
                      : activeSkill.steps880Tex || activeSkill.steps580Tex}
                  </MathText>
                </div>
              </div>

              {activeSkill.expectedTex ? (
                <div className="casio-lab-answer">
                  <b>Đáp số:</b> <MathText>{activeSkill.expectedTex}</MathText>
                </div>
              ) : null}

              {activeSkill.tipTex ? (
                <div className="casio-ref-tip">
                  <b>💡 Mẹo nhớ &amp; Lưu ý SGK:</b> <MathText>{activeSkill.tipTex}</MathText>
                </div>
              ) : null}

              {activeSkill.videoUrl ? (() => {
                const yt = youtubeEmbedUrl(activeSkill.videoUrl);
                return (
                  <div className="casio-ref-section">
                    <span className="casio-ref-section-label">
                      🎬 Video bấm máy ngắn{activeSkill.videoTitle ? ` · ${activeSkill.videoTitle}` : ""}
                    </span>
                    {yt ? (
                      <iframe
                        src={yt}
                        title={activeSkill.videoTitle ?? activeSkill.title}
                        className="casio-ref-video-frame"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    ) : (
                      <video
                        src={activeSkill.videoUrl}
                        controls
                        playsInline
                        preload="metadata"
                        className="casio-ref-video-el"
                      />
                    )}
                  </div>
                );
              })() : null}
            </div>

            <div className="casio-ref-modal-foot">
              <button
                type="button"
                className="primary"
                onClick={() => {
                  const keys = resolveSkillKeys(activeSkill, model);
                  if (keys.length > 0) {
                    sendCasioHighlight(keys, { model, label: activeSkill.title });
                  } else {
                    openCasioDrawer({ model });
                  }
                }}
              >
                ✨ Hướng dẫn bấm máy
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => openCasioDrawer({ model })}
              >
                🧮 Mở máy tính
              </button>
              <button type="button" className="text-button" onClick={() => setActiveCode(null)}>
                Quay lại bài làm
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

/**
 * Giao diện quản trị "Bài tập nền bấm máy" đặt trong Ngân hàng câu hỏi.
 * Giáo viên thường tạo/sửa bài nội bộ để gắn cho câu hỏi của mình; CHỈ Admin được bật hiển thị ngoài Mặt tiền.
 */
export function CasioSkillsManagerPanel({
  teacherToken,
  prefillQuestion,
  onClearPrefill,
  videos = [],
}: {
  teacherToken?: string;
  prefillQuestion?: CasioSkillPrefillQuestion | null;
  onClearPrefill?: () => void;
  videos?: Array<{ id: number; title: string }>;
}) {
  const queryClient = useQueryClient();
  const list = useCasioSkillsCatalog({ teacherToken });
  const isOwner = Boolean(list.data?.isOwner);
  const viewerTeacherId = list.data?.viewerTeacherId ?? null;
  const skills = list.data?.skills ?? [];

  const [editingId, setEditingId] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const [code, setCode] = useState("");
  const [topic, setTopic] = useState("");
  const [badge, setBadge] = useState("");
  const [title, setTitle] = useState("");
  const [anchorQuestionId, setAnchorQuestionId] = useState<number | null>(null);
  const [promptTex, setPromptTex] = useState("");
  const [steps580Tex, setSteps580Tex] = useState("");
  const [steps880Tex, setSteps880Tex] = useState("");
  const [keys580Raw, setKeys580Raw] = useState("");
  const [keys880Raw, setKeys880Raw] = useState("");
  const [expectedTex, setExpectedTex] = useState("");
  const [tipTex, setTipTex] = useState("");
  const [videoId, setVideoId] = useState<number | null>(null);
  const [showOnStorefront, setShowOnStorefront] = useState(false);
  const [sortOrder, setSortOrder] = useState(100);

  const resetForm = () => {
    setEditingId(null);
    setCode("");
    setTopic("");
    setBadge("");
    setTitle("");
    setAnchorQuestionId(null);
    setPromptTex("");
    setSteps580Tex("");
    setSteps880Tex("");
    setKeys580Raw("");
    setKeys880Raw("");
    setExpectedTex("");
    setTipTex("");
    setVideoId(null);
    setShowOnStorefront(false);
    setSortOrder(100);
    setPreviewOpen(false);
  };

  useEffect(() => {
    if (!prefillQuestion) return;
    resetForm();
    setAnchorQuestionId(prefillQuestion.id);
    setTopic(`${prefillQuestion.grade} · ${prefillQuestion.lesson}`);
    setTitle(`Bài mẫu bấm máy: ${prefillQuestion.lesson}`);
    setPromptTex(prefillQuestion.promptTex);
    setExpectedTex(prefillQuestion.answerTex || "");
    setTipTex("");
    setFormOpen(true);
    onClearPrefill?.();
  }, [prefillQuestion, onClearPrefill]);

  const openEdit = (skill: CasioSkillItem) => {
    setEditingId(skill.id);
    setCode(skill.code);
    setTopic(skill.topic);
    setBadge(skill.badge);
    setTitle(skill.title);
    setAnchorQuestionId(skill.anchorQuestionId);
    setPromptTex(skill.promptTex);
    setSteps580Tex(skill.steps580Tex);
    setSteps880Tex(skill.steps880Tex);
    setKeys580Raw(skill.keys580.join(", "));
    setKeys880Raw(skill.keys880.join(", "));
    setExpectedTex(skill.expectedTex);
    setTipTex(skill.tipTex);
    setVideoId(skill.videoId);
    setShowOnStorefront(skill.showOnStorefront);
    setSortOrder(skill.sortOrder);
    setFormOpen(true);
  };

  const canManageSkill = (skill: CasioSkillItem): boolean => {
    if (isOwner) return true;
    if (skill.showOnStorefront) return false;
    return viewerTeacherId !== null && skill.createdByTeacherId === viewerTeacherId;
  };

  const parseKeyCsv = (raw: string): string[] =>
    raw
      .split(/[\s,;]+/)
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);

  const saveMut = useMutation({
    mutationFn: () =>
      api.saveCasioSkill({
        id: editingId ?? undefined,
        code: code.trim() || undefined,
        topic: topic.trim(),
        badge: badge.trim(),
        title: title.trim(),
        anchorQuestionId,
        promptTex: promptTex.trim(),
        steps580Tex: steps580Tex.trim(),
        steps880Tex: steps880Tex.trim(),
        keys580: parseKeyCsv(keys580Raw),
        keys880: parseKeyCsv(keys880Raw),
        expectedTex: expectedTex.trim(),
        tipTex: tipTex.trim(),
        videoId,
        showOnStorefront: isOwner ? showOnStorefront : false,
        sortOrder: isOwner ? sortOrder : undefined,
        teacherToken,
      }),
    onSuccess: () => {
      toast.success(editingId ? "Đã cập nhật bài tập nền bấm máy." : "Đã tạo bài tập nền bấm máy mới.");
      setFormOpen(false);
      resetForm();
      void queryClient.invalidateQueries({ queryKey: ["casio-skills"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });

  const toggleStorefrontMut = useMutation({
    mutationFn: (skill: CasioSkillItem) =>
      api.saveCasioSkill({
        id: skill.id,
        code: skill.code,
        topic: skill.topic,
        badge: skill.badge,
        title: skill.title,
        anchorQuestionId: skill.anchorQuestionId,
        promptTex: skill.promptTex,
        steps580Tex: skill.steps580Tex,
        steps880Tex: skill.steps880Tex,
        keys580: skill.keys580,
        keys880: skill.keys880,
        expectedTex: skill.expectedTex,
        tipTex: skill.tipTex,
        videoId: skill.videoId,
        showOnStorefront: !skill.showOnStorefront,
        sortOrder: skill.sortOrder,
        teacherToken,
      }),
    onSuccess: (_res, skill) => {
      toast.success(
        !skill.showOnStorefront
          ? `Đã đưa "${skill.title}" lên Phòng bấm máy ngoài Mặt tiền.`
          : `Đã ẩn "${skill.title}" khỏi Mặt tiền.`,
      );
      void queryClient.invalidateQueries({ queryKey: ["casio-skills"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) => api.deleteCasioSkill({ id, teacherToken }),
    onSuccess: () => {
      toast.success("Đã xóa bài tập nền bấm máy.");
      void queryClient.invalidateQueries({ queryKey: ["casio-skills"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });

  return (
    <div className="casio-skills-manager">
      <div className="casio-skills-manager-head">
        <div>
          <h2 style={{ margin: 0 }}>🧮 Bài tập nền bấm máy SGK ({skills.length})</h2>
          <p className="form-note" style={{ margin: "4px 0 0" }}>
            Soạn 1 bài tập nền chuẩn SGK tại đây rồi gán hàng loạt cho hàng nghìn câu hỏi cùng dạng trong Ngân hàng.
            {isOwner
              ? " Bạn là Quản trị viên: có thể chọn bài hiển thị ở Phòng bấm máy ngoài Mặt tiền."
              : " Thầy/cô có thể tạo bài nền dùng cho lớp của mình; quyền đưa lên Mặt tiền chỉ dành cho Quản trị viên."}
          </p>
        </div>
        <button
          type="button"
          className="primary"
          onClick={() => {
            resetForm();
            setFormOpen(true);
          }}
        >
          + Thêm bài tập nền bấm máy
        </button>
      </div>

      {formOpen ? (
        <form
          className="data-panel casio-skill-form"
          onSubmit={(e) => {
            e.preventDefault();
            saveMut.mutate();
          }}
        >
          <div className="row-actions" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <h3 style={{ margin: 0 }}>{editingId ? "Sửa bài tập nền bấm máy" : "Tạo bài tập nền bấm máy mới"}</h3>
            <div className="row-actions">
              <button
                type="button"
                className="secondary"
                onClick={() => setPreviewOpen((v) => !v)}
              >
                {previewOpen ? "Ẩn xem trước công thức" : "👁 Xem trước công thức"}
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setFormOpen(false);
                  resetForm();
                }}
              >
                Đóng
              </button>
            </div>
          </div>

          {anchorQuestionId ? (
            <div className="casio-skill-anchor-note">
              <span>📌 Đang liên kết với câu hỏi ngân hàng <b>#{anchorQuestionId}</b></span>
              <button type="button" className="text-button" onClick={() => setAnchorQuestionId(null)}>
                Gỡ liên kết câu mẫu
              </button>
            </div>
          ) : null}

          <div className="casio-skill-form-grid">
            <label className="field">
              <span>Tiêu đề bài tập nền *</span>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                placeholder="Vd: Tìm tứ phân vị Q1, Q2, Q3 và Mốt mẫu ghép nhóm"
              />
            </label>
            <label className="field">
              <span>Chuyên đề *</span>
              <input
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                required
                placeholder="Vd: Chuyên đề 3 · Thống kê mẫu ghép nhóm (SGK 11–12)"
              />
            </label>
            <label className="field">
              <span>Nhãn thao tác ngắn</span>
              <input
                value={badge}
                onChange={(e) => setBadge(e.target.value)}
                placeholder="Vd: MENU 6 · Statistics hoặc CALC · Công thức SGK"
              />
            </label>
            <label className="field">
              <span>Mã định danh (không dấu, tự sinh nếu để trống)</span>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Vd: tk-trung-binh-phuong-sai"
              />
            </label>
          </div>

          <label className="field">
            <span>Đề bài tập nền SGK (hỗ trợ LaTeX $...$) *</span>
            <textarea
              rows={3}
              required
              value={promptTex}
              onChange={(e) => setPromptTex(e.target.value)}
              placeholder="Nhập đề bài mẫu chuẩn SGK để học sinh thực hành trực tiếp trên máy tính..."
            />
          </label>

          <div className="casio-skill-form-grid">
            <label className="field">
              <span>Hướng dẫn bấm Casio fx-580VN X</span>
              <textarea
                rows={3}
                value={steps580Tex}
                onChange={(e) => setSteps580Tex(e.target.value)}
                placeholder="Vd: SHIFT → MENU → ▼ → 3 → 1 (Bật tần số). Sau đó MENU → 6 → 1..."
              />
            </label>
            <label className="field">
              <span>Hướng dẫn bấm Casio fx-880BTG</span>
              <textarea
                rows={3}
                value={steps880Tex}
                onChange={(e) => setSteps880Tex(e.target.value)}
                placeholder="Vd: HOME → Statistics → 1-Variable → TOOLS → Tần số bật (On)..."
              />
            </label>
          </div>

          <div className="casio-skill-form-grid">
            <label className="field">
              <span>Chuỗi phím sáng đèn fx-580 (cách nhau dấu phẩy)</span>
              <input
                value={keys580Raw}
                onChange={(e) => setKeys580Raw(e.target.value)}
                placeholder="shift, menu, cursor-down, 3, 1, menu, 6, 1"
              />
            </label>
            <label className="field">
              <span>Chuỗi phím sáng đèn fx-880 (cách nhau dấu phẩy)</span>
              <input
                value={keys880Raw}
                onChange={(e) => setKeys880Raw(e.target.value)}
                placeholder="menu, 6, 1"
              />
            </label>
          </div>

          <div className="casio-skill-form-grid">
            <label className="field">
              <span>Đáp số đối chiếu (hỗ trợ LaTeX)</span>
              <textarea
                rows={2}
                value={expectedTex}
                onChange={(e) => setExpectedTex(e.target.value)}
                placeholder="Vd: $x = 2,\\; y = 1$"
              />
            </label>
            <label className="field">
              <span>Mẹo nhớ &amp; Lưu ý tránh bẫy SGK (hỗ trợ LaTeX)</span>
              <textarea
                rows={2}
                value={tipTex}
                onChange={(e) => setTipTex(e.target.value)}
                placeholder="Vd: Nhớ phân biệt $\\sigma_x$ với $s_x$, hoặc không chép Q1/Med/Q3 từ MENU 6 cho bảng ghép nhóm..."
              />
            </label>
          </div>

          <div className="casio-skill-form-grid">
            <label className="field">
              <span>Video hướng dẫn ngắn từ Kho video (tuỳ chọn)</span>
              <select
                value={videoId ?? ""}
                onChange={(e) => setVideoId(e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">— Không gắn video —</option>
                {videos.map((v) => (
                  <option key={v.id} value={v.id}>
                    #{v.id} · {v.title}
                  </option>
                ))}
              </select>
            </label>

            {isOwner ? (
              <div className="casio-skill-owner-box">
                <label className="checkbox-inline" style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={showOnStorefront}
                    onChange={(e) => setShowOnStorefront(e.target.checked)}
                  />
                  <span>Hiện ở Phòng bấm máy ngoài Mặt tiền</span>
                </label>
                <label className="field" style={{ marginTop: 8 }}>
                  <span>Thứ tự hiển thị (nhỏ lên trước)</span>
                  <input
                    type="number"
                    min={0}
                    max={9999}
                    value={sortOrder}
                    onChange={(e) => setSortOrder(Math.max(0, Number(e.target.value) || 0))}
                  />
                </label>
              </div>
            ) : null}
          </div>

          {previewOpen ? (
            <div className="casio-skill-preview">
              <b>Xem trước hiển thị công thức:</b>
              <div className="casio-lab-prompt" style={{ marginTop: 6 }}>
                <MathText>{promptTex || "(Chưa nhập đề bài)"}</MathText>
              </div>
              {steps580Tex ? (
                <p className="casio-lab-steps">
                  <b>fx-580VN X:</b> <MathText>{steps580Tex}</MathText>
                </p>
              ) : null}
              {steps880Tex ? (
                <p className="casio-lab-steps">
                  <b>fx-880BTG:</b> <MathText>{steps880Tex}</MathText>
                </p>
              ) : null}
              {expectedTex ? (
                <div className="casio-lab-answer">
                  <b>Đáp số:</b> <MathText>{expectedTex}</MathText>
                </div>
              ) : null}
              {tipTex ? (
                <p className="form-note" style={{ marginTop: 6 }}>
                  💡 <MathText>{tipTex}</MathText>
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="row-actions" style={{ marginTop: 10 }}>
            <button type="submit" className="primary" disabled={saveMut.isPending}>
              {saveMut.isPending ? "Đang lưu…" : editingId ? "Lưu thay đổi" : "Lưu bài tập nền"}
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setFormOpen(false);
                resetForm();
              }}
            >
              Hủy
            </button>
          </div>
        </form>
      ) : null}

      {list.isLoading ? (
        <p className="form-note">Đang tải danh sách bài tập nền bấm máy…</p>
      ) : skills.length === 0 ? (
        <p className="form-note">Chưa có bài tập nền nào. Bấm "+ Thêm bài tập nền bấm máy" để tạo bài đầu tiên.</p>
      ) : (
        <div className="casio-skills-admin-grid">
          {skills.map((skill) => {
            const editable = canManageSkill(skill);
            return (
              <article key={skill.id} className={`casio-skill-admin-card${skill.showOnStorefront ? " is-storefront" : ""}`}>
                <div className="casio-skill-admin-top">
                  <div className="casio-lab-card-head" style={{ marginBottom: 0 }}>
                    <span className={`library-chip${skill.showOnStorefront ? " strong" : ""}`}>
                      {skill.showOnStorefront ? `🏠 Mặt tiền (#${skill.sortOrder})` : "📚 Kho nội bộ"}
                    </span>
                    <span className="library-chip">{skill.topic}</span>
                    {skill.badge ? <span className="library-chip">{skill.badge}</span> : null}
                    <span className="library-chip">🔗 {skill.linkedQuestionCount} câu tham chiếu</span>
                  </div>
                  <code className="casio-skill-code">{skill.code}</code>
                </div>

                <h3 style={{ margin: "6px 0 4px" }}><MathText>{skill.title}</MathText></h3>
                <div className="casio-lab-prompt">
                  <MathText>{skill.promptTex}</MathText>
                </div>
                {skill.steps580Tex ? (
                  <p className="casio-lab-steps" style={{ margin: "4px 0" }}>
                    <b>fx-580VN X:</b> <MathText>{skill.steps580Tex}</MathText>
                  </p>
                ) : null}
                {skill.tipTex ? (
                  <p className="form-note" style={{ margin: "4px 0" }}>
                    💡 <MathText>{skill.tipTex}</MathText>
                  </p>
                ) : null}

                <div className="row-actions" style={{ marginTop: 8, flexWrap: "wrap" }}>
                  {isOwner ? (
                    <button
                      type="button"
                      className="secondary"
                      disabled={toggleStorefrontMut.isPending}
                      onClick={() => toggleStorefrontMut.mutate(skill)}
                    >
                      {skill.showOnStorefront ? "Ẩn khỏi Mặt tiền" : "🏠 Đưa lên Mặt tiền"}
                    </button>
                  ) : null}
                  {editable ? (
                    <>
                      <button type="button" className="secondary" onClick={() => openEdit(skill)}>
                        Sửa
                      </button>
                      <button
                        type="button"
                        className="text-button danger"
                        disabled={deleteMut.isPending}
                        onClick={() => {
                          if (window.confirm(`Xóa bài tập nền "${skill.title}"? Các câu hỏi trong ngân hàng sẽ giữ nguyên nội dung, chỉ ngừng hiển thị tham chiếu mã này.`)) {
                            deleteMut.mutate(skill.id);
                          }
                        }}
                      >
                        Xóa
                      </button>
                    </>
                  ) : (
                    <span className="form-note">Bài chuẩn chung (chỉ Admin chỉnh sửa)</span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
