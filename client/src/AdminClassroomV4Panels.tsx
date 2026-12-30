// Bảng Quản trị Đối xứng 1–1 Admin Studio V4.0:
// - Tab 4: Cây Chương/Chủ đề -> Bài học (Ngăn 1 SGK + Công tắc Chuyên đề / Ngăn 2 Dạng thực chiến LĐ)
//          + Trình sửa Khuôn Tự luận 3 Chốt Bước 1–1 + Gói câu hỏi bắt buộc 4 dạng + Sổ tay Công thức 48 trang
//          + Kiểm duyệt tự động chuẩn KNTT (chặn cột tần số tích lũy cf & thiếu đáp án) + Xem thử như Học sinh.
// - Tab 8: Danh sách Học sinh theo từng khóa + Lọc học sinh trễ >= 3 buổi + Công tắc Chế độ Thanh toán App (Store-Safe)
//          + Hộp thư Báo lỗi Đề/Đáp án 1 chạm sửa ngay.

import { useEffect, useState } from "react";
import { LessonStudyPlayer } from "./LessonStudyPlayer";
import { toast } from "./Toast";

async function adminV4Fetch(path: string, init?: RequestInit): Promise<any> {
  const res = await fetch(`/api/docx-shuffle/admin/cms/${path}`, {
    credentials: "include",
    headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
    ...init,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.error) {
    throw new Error(json?.error || `Lỗi Admin V4 (${res.status})`);
  }
  return json;
}

// ============================================================================
// 1. TAB 4: TRÌNH SOẠN THẢO ĐỐI XỨNG 1–1 TOÀN BỘ 8 KHÓA HỌC & SỔ TAY CÔNG THỨC
// ============================================================================
export function AdminTab4CurriculumStudioV4({ courses }: { courses: Array<{ id: number; title: string; grade: string; productKind: string }> }) {
  const [selectedCourseId, setSelectedCourseId] = useState<number>(() => courses[0]?.id ?? 0);
  const [tree, setTree] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [editingBp, setEditingBp] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);
  const [previewLessonId, setPreviewLessonId] = useState<number | null>(null);
  const [editingFormula, setEditingFormula] = useState<any | null>(null);

  useEffect(() => {
    if (!selectedCourseId && courses[0]?.id) {
      setSelectedCourseId(courses[0].id);
    }
  }, [courses, selectedCourseId]);

  const loadTree = async (cid: number) => {
    if (!cid) return;
    setLoading(true);
    try {
      const data = await adminV4Fetch(`v4-course-tree?courseId=${cid}`);
      setTree(data);
    } catch (err: any) {
      toast.fromError(err, "Không tải được cây học liệu V4");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedCourseId > 0) {
      setEditingBp(null);
      setPreviewLessonId(null);
      void loadTree(selectedCourseId);
    }
  }, [selectedCourseId]);

  const handleSaveBlueprint = async (publish: boolean) => {
    if (!editingBp || saving) return;
    setSaving(true);
    try {
      await adminV4Fetch("v4-upsert-lesson", {
        method: "POST",
        body: JSON.stringify({
          ...editingBp,
          courseId: selectedCourseId,
          publish,
        }),
      });
      toast.success(
        publish ? "Đã kiểm duyệt KNTT (0 cf) & Xuất bản bài học!" : "Đã lưu bản nháp bài học!",
      );
      setEditingBp(null);
      await loadTree(selectedCourseId);
    } catch (err: any) {
      toast.fromError(err, "Chặn xuất bản do chưa đạt kiểm duyệt KNTT");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveFormulaCard = async () => {
    if (!editingFormula || saving) return;
    setSaving(true);
    try {
      await adminV4Fetch("v4-upsert-formula", {
        method: "POST",
        body: JSON.stringify(editingFormula),
      });
      toast.success("Đã cập nhật Thẻ Sổ tay Công thức chuẩn KNTT!");
      setEditingFormula(null);
      await loadTree(selectedCourseId);
    } catch (err: any) {
      toast.fromError(err, "Không lưu được thẻ công thức");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div
        style={{
          padding: 14,
          borderRadius: 14,
          background: "#f0fdf4",
          border: "1.5px solid #86efac",
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
        }}
      >
        <label style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 13.5 }}>
          <b>📚 Chọn Khóa học chỉnh sửa đối xứng 1–1 (Đủ 8 khóa):</b>
          <select
            value={selectedCourseId}
            onChange={(e) => setSelectedCourseId(Number(e.target.value))}
            style={{ minWidth: 310, fontWeight: 800, padding: "7px 10px", borderRadius: 9 }}
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                #{c.id} · {c.title} ({c.grade})
              </option>
            ))}
          </select>
        </label>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="secondary"
            onClick={() => setPreviewLessonId(previewLessonId !== null ? null : (tree?.blueprints?.[0]?.lessonId ?? 0))}
          >
            👁 {previewLessonId !== null ? "Đóng Xem thử Học sinh" : "Xem thử Phòng Focus Mode"}
          </button>
          <button
            type="button"
            className="primary"
            onClick={() => {
              const firstChapter = tree?.chapters?.[0]?.chapterCode || `CH_CUSTOM_${selectedCourseId}`;
              setEditingBp({
                lessonId: 0,
                lessonCode: `C${selectedCourseId}_L${(tree?.blueprints?.length ?? 0) + 1}_${Date.now().toString().slice(-4)}`,
                chapterCode: firstChapter,
                position: (tree?.blueprints?.length ?? 0) + 1,
                title: "",
                tier1SgkSummary: "",
                isElectiveChuyenDe: false,
                videoUrl: "",
                pdfOnePageUrl: "",
                formulaCardCodes: ["CD4_KSHS"],
                dangList: [{ code: "D1", title: "Dạng 1: Trọng tâm tính toán thực chiến", focusNote: "" }],
                scaffoldEssayTemplates: [
                  {
                    templateCode: "TPL_G12_CUBIC_EXTREMA",
                    title: "Bài tập Tự luận 3 Chốt Bước & Đổi số 1–1",
                    dangLabel: "Dạng trọng tâm",
                    generatorKind: "cubic_extrema",
                    deductionWarnings: ["Ghi rõ tập xác định D = R trước khi đạo hàm."],
                  },
                ],
                mandatoryPack: [],
              });
            }}
          >
            + Thêm Bài học V4 (Ngăn 1 + Ngăn 2)
          </button>
        </div>
      </div>

      {/* Chế độ Xem thử trực tiếp Phòng học Focus Mode ngay trong Admin */}
      {previewLessonId !== null ? (
        <div style={{ border: "2px solid #0b6b4f", borderRadius: 16, padding: 12, background: "#f8fafc" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <strong style={{ color: "#065f46" }}>
              👁 Chế độ Xem thử 1–1 giao diện Học sinh (Khóa #{selectedCourseId})
            </strong>
            <button type="button" className="secondary" onClick={() => setPreviewLessonId(null)}>
              ✕ Thu gọn Xem thử
            </button>
          </div>
          <LessonStudyPlayer
            courseId={selectedCourseId}
            initialLessonId={previewLessonId || undefined}
            ownerPreview
          />
        </div>
      ) : null}

      {/* Hộp chỉnh sửa chi tiết 1–1 Bài học (Ngăn 1 SGK + Công tắc Chuyên đề + Ngăn 2 Dạng + Khuôn 1-1 + Gói câu hỏi) */}
      {editingBp ? (
        <div
          style={{
            border: "2px solid #0d9488",
            borderRadius: 16,
            padding: 16,
            background: "#ffffff",
            display: "grid",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <strong style={{ fontSize: 15 }}>
              ✏️ Chỉnh sửa 1–1 Bài học `{editingBp.lessonCode}` (Tự động chặn cột `cf` & câu thiếu đáp án)
            </strong>
            <button type="button" className="secondary" onClick={() => setEditingBp(null)}>
              Hủy
            </button>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
            <label style={{ display: "grid", gap: 4, fontSize: 12.5 }}>
              <b>Tên bài học hiển thị *</b>
              <input
                value={editingBp.title}
                onChange={(e) => setEditingBp({ ...editingBp, title: e.target.value })}
                placeholder="VD: Bài 1. Tính đơn điệu và cực trị của hàm số"
              />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 12.5 }}>
              <b>Mã Chương / Chặng</b>
              <input
                value={editingBp.chapterCode}
                onChange={(e) => setEditingBp({ ...editingBp, chapterCode: e.target.value })}
              />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 12.5 }}>
              <b>Thứ tự bài</b>
              <input
                type="number"
                value={editingBp.position}
                onChange={(e) => setEditingBp({ ...editingBp, position: Number(e.target.value) })}
              />
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, paddingTop: 18 }}>
              <input
                type="checkbox"
                checked={Boolean(editingBp.isElectiveChuyenDe)}
                onChange={(e) => setEditingBp({ ...editingBp, isElectiveChuyenDe: e.target.checked })}
              />
              <b>Thuộc cụm 3 Chuyên đề học tập (Cho phép HS tắt tính %)</b>
            </label>
          </div>

          <label style={{ display: "grid", gap: 4, fontSize: 12.5 }}>
            <b>Tóm tắt cốt lõi Ngăn 1 (SGK Kết nối tri thức — hỗ trợ LaTeX $...$)</b>
            <textarea
              rows={2}
              value={editingBp.tier1SgkSummary}
              onChange={(e) => setEditingBp({ ...editingBp, tier1SgkSummary: e.target.value })}
            />
          </label>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10 }}>
            <label style={{ display: "grid", gap: 4, fontSize: 12.5 }}>
              <b>Link Video Bài giảng Bước 1 (MP4 / Drive / YouTube)</b>
              <input
                value={editingBp.videoUrl ?? ""}
                onChange={(e) => setEditingBp({ ...editingBp, videoUrl: e.target.value })}
                placeholder="https://..."
              />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 12.5 }}>
              <b>Link Phiếu PDF Tóm tắt 1 trang A4</b>
              <input
                value={editingBp.pdfOnePageUrl ?? ""}
                onChange={(e) => setEditingBp({ ...editingBp, pdfOnePageUrl: e.target.value })}
                placeholder="/study-sheets/... hoặc link PDF"
              />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 12.5 }}>
              <b>Mã Thẻ Sổ tay Công thức gắn kèm (phân cách dấu phẩy)</b>
              <input
                value={(editingBp.formulaCardCodes ?? []).join(", ")}
                onChange={(e) =>
                  setEditingBp({
                    ...editingBp,
                    formulaCardCodes: e.target.value
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean),
                  })
                }
                placeholder="CD4_KSHS, CD11_CONG_THUC_GIAI_NHANH"
              />
            </label>
          </div>

          {/* Danh sách Dạng thực chiến Ngăn 2 */}
          <div style={{ padding: 12, borderRadius: 12, background: "#f8fafc", border: "1px solid #e2e8f0", display: "grid", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <b style={{ fontSize: 13 }}>🔥 Các Dạng toán thực chiến Ngăn 2 ({(editingBp.dangList ?? []).length} dạng)</b>
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  setEditingBp({
                    ...editingBp,
                    dangList: [
                      ...(editingBp.dangList ?? []),
                      { code: `D${(editingBp.dangList?.length ?? 0) + 1}`, title: "", focusNote: "" },
                    ],
                  })
                }
              >
                + Thêm Dạng
              </button>
            </div>
            {(editingBp.dangList ?? []).map((d: any, idx: number) => (
              <div key={idx} style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 8 }}>
                <input
                  value={d.title}
                  onChange={(e) => {
                    const next = [...editingBp.dangList];
                    next[idx] = { ...d, title: e.target.value };
                    setEditingBp({ ...editingBp, dangList: next });
                  }}
                  placeholder="Tên dạng (VD: Dạng 1: Cực trị hàm bậc ba)"
                />
                <input
                  value={d.focusNote}
                  onChange={(e) => {
                    const next = [...editingBp.dangList];
                    next[idx] = { ...d, focusNote: e.target.value };
                    setEditingBp({ ...editingBp, dangList: next });
                  }}
                  placeholder="Chốt phương pháp / lưu ý bẫy"
                />
                <button
                  type="button"
                  className="secondary"
                  onClick={() =>
                    setEditingBp({
                      ...editingBp,
                      dangList: editingBp.dangList.filter((_: any, j: number) => j !== idx),
                    })
                  }
                >
                  Xóa
                </button>
              </div>
            ))}
          </div>

          {/* Gói câu hỏi bắt buộc 4 dạng */}
          <div style={{ padding: 12, borderRadius: 12, background: "#f8fafc", border: "1px solid #e2e8f0", display: "grid", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <b style={{ fontSize: 13 }}>
                ✅ Gói Câu hỏi Bắt buộc qua bài ({(editingBp.mandatoryPack ?? []).length} câu — Chặn xuất bản nếu dính `cf` hoặc thiếu đáp án)
              </b>
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  setEditingBp({
                    ...editingBp,
                    mandatoryPack: [
                      ...(editingBp.mandatoryPack ?? []),
                      {
                        code: `Q_${Date.now().toString().slice(-4)}`,
                        questionType: "short_answer",
                        level: 2,
                        dangLabel: editingBp.dangList?.[0]?.title || "Dạng 1",
                        promptTex: "",
                        options: [],
                        answerTex: "",
                        explanationTex: "",
                      },
                    ],
                  })
                }
              >
                + Thêm Câu hỏi vào Gói bắt buộc
              </button>
            </div>
            {(editingBp.mandatoryPack ?? []).map((q: any, idx: number) => (
              <div key={idx} style={{ padding: 10, borderRadius: 10, background: "#fff", border: "1px solid #cbd5e1", display: "grid", gap: 6 }}>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <b>Câu #{idx + 1}</b>
                  <select
                    value={q.questionType}
                    onChange={(e) => {
                      const next = [...editingBp.mandatoryPack];
                      next[idx] = { ...q, questionType: e.target.value };
                      setEditingBp({ ...editingBp, mandatoryPack: next });
                    }}
                  >
                    <option value="multiple_choice">Trắc nghiệm 4 lựa chọn</option>
                    <option value="true_false">Đúng / Sai 4 mệnh đề</option>
                    <option value="short_answer">Trả lời ngắn</option>
                    <option value="essay">Tự luận chốt bước</option>
                  </select>
                  <input
                    value={q.answerTex}
                    onChange={(e) => {
                      const next = [...editingBp.mandatoryPack];
                      next[idx] = { ...q, answerTex: e.target.value };
                      setEditingBp({ ...editingBp, mandatoryPack: next });
                    }}
                    placeholder="Đáp án đúng * (VD: A hoặc Đ,Đ,S,Đ hoặc 0,41)"
                    style={{ flex: 1, minWidth: 180 }}
                  />
                  <button
                    type="button"
                    className="secondary"
                    onClick={() =>
                      setEditingBp({
                        ...editingBp,
                        mandatoryPack: editingBp.mandatoryPack.filter((_: any, j: number) => j !== idx),
                      })
                    }
                  >
                    Xóa câu
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={q.promptTex}
                  onChange={(e) => {
                    const next = [...editingBp.mandatoryPack];
                    next[idx] = { ...q, promptTex: e.target.value };
                    setEditingBp({ ...editingBp, mandatoryPack: next });
                  }}
                  placeholder="Nội dung đề bài TeX..."
                />
              </div>
            ))}
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" className="secondary" disabled={saving} onClick={() => void handleSaveBlueprint(false)}>
              Lưu nháp
            </button>
            <button type="button" className="primary" disabled={saving} onClick={() => void handleSaveBlueprint(true)}>
              {saving ? "Đang kiểm duyệt..." : "✓ Kiểm duyệt KNTT & Xuất bản 1–1"}
            </button>
          </div>
        </div>
      ) : null}

      {/* Cây Chương / Chặng & Bài học hiện tại của Khóa */}
      {loading ? (
        <div>Đang tải cây học liệu V4...</div>
      ) : tree ? (
        <div style={{ display: "grid", gap: 12 }}>
          {(tree.chapters ?? []).map((ch: any) => {
            const chLessons = (tree.blueprints ?? []).filter((b: any) => b.chapterCode === ch.chapterCode);
            return (
              <section
                key={ch.chapterCode}
                style={{
                  border: "1px solid #cbd5e1",
                  borderRadius: 14,
                  padding: 14,
                  background: ch.isElectiveChuyenDe ? "#fffbeb" : "#ffffff",
                  display: "grid",
                  gap: 10,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, flexWrap: "wrap" }}>
                  <div>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 800,
                        padding: "2px 8px",
                        borderRadius: 999,
                        background: ch.alwaysEnabledForGraduation ? "#dcfce7" : ch.isElectiveChuyenDe ? "#fef3c7" : "#e0f2fe",
                        color: ch.alwaysEnabledForGraduation ? "#166534" : ch.isElectiveChuyenDe ? "#92400e" : "#075985",
                      }}
                    >
                      {ch.stageLabel} {ch.alwaysEnabledForGraduation ? "· Luôn bật cho TN THPT" : ch.isElectiveChuyenDe ? "· Có công tắc bật/tắt % Chuyên đề" : ""}
                    </span>
                    <h4 style={{ margin: "4px 0 2px", fontSize: 15 }}>{ch.title}</h4>
                    <small style={{ color: "#64748b" }}>{ch.summary}</small>
                  </div>
                  <small style={{ fontWeight: 700, color: "#0b6b4f" }}>{ch.weeklyDayPattern}</small>
                </div>

                <div style={{ display: "grid", gap: 8 }}>
                  {chLessons.map((bp: any) => (
                    <div
                      key={bp.lessonCode}
                      style={{
                        padding: "10px 12px",
                        borderRadius: 11,
                        background: "#f8fafc",
                        border: "1px solid #e2e8f0",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 10,
                        flexWrap: "wrap",
                      }}
                    >
                      <div style={{ display: "grid", gap: 2 }}>
                        <strong style={{ fontSize: 13.5 }}>
                          #{bp.position} · {bp.title}
                        </strong>
                        <small style={{ color: "#475569" }}>
                          Ngăn 2: {(bp.dangList ?? []).length} dạng thực chiến · Gói bắt buộc: {(bp.mandatoryPack ?? []).length} câu · Tự luận 3 bước: {(bp.scaffoldEssayTemplates ?? []).length} khuôn · Công thức: {(bp.formulaCardCodes ?? []).join(", ") || "Mặc định"}
                        </small>
                      </div>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => setPreviewLessonId(bp.lessonId || 1)}
                          style={{ fontSize: 12 }}
                        >
                          👁 Xem thử
                        </button>
                        <button
                          type="button"
                          className="primary"
                          onClick={() => setEditingBp(bp)}
                          style={{ fontSize: 12 }}
                        >
                          ✏️ Sửa 1–1
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}

          {/* Quản trị 1–1 Cuốn Sổ tay Công thức 48 trang (12 Chủ đề) */}
          <details style={{ border: "1px solid #cbd5e1", borderRadius: 14, padding: 14, background: "#ffffff" }}>
            <summary style={{ cursor: "pointer", fontWeight: 800, fontSize: 14, color: "#065f46" }}>
              📐 Quản trị 1–1 Sổ tay Công thức 48 trang ({(tree.allFormulaCards ?? []).length} Chủ đề chuẩn KNTT)
            </summary>
            <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
              {editingFormula ? (
                <div style={{ padding: 12, border: "2px solid #0b6b4f", borderRadius: 12, display: "grid", gap: 8 }}>
                  <strong>Sửa thẻ công thức `{editingFormula.topicCode}`</strong>
                  <input
                    value={editingFormula.title}
                    onChange={(e) => setEditingFormula({ ...editingFormula, title: e.target.value })}
                    placeholder="Tiêu đề chủ đề công thức"
                  />
                  <input
                    value={editingFormula.casioTipTex}
                    onChange={(e) => setEditingFormula({ ...editingFormula, casioTipTex: e.target.value })}
                    placeholder="Mẹo bấm Casio nhanh"
                  />
                  <input
                    value={editingFormula.fastTrickNote}
                    onChange={(e) => setEditingFormula({ ...editingFormula, fastTrickNote: e.target.value })}
                    placeholder="Lưu ý tránh bẫy mất 0,25đ"
                  />
                  <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                    <button type="button" className="secondary" onClick={() => setEditingFormula(null)}>
                      Đóng
                    </button>
                    <button type="button" className="primary" onClick={() => void handleSaveFormulaCard()}>
                      Lưu Thẻ Công thức
                    </button>
                  </div>
                </div>
              ) : null}

              {(tree.allFormulaCards ?? []).map((fc: any) => (
                <div
                  key={fc.topicCode}
                  style={{
                    padding: "8px 12px",
                    borderRadius: 10,
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <div>
                    <strong style={{ fontSize: 13 }}>{fc.title}</strong>
                    <div style={{ fontSize: 11.5, color: "#64748b" }}>
                      {(fc.formulasTex ?? []).length} cụm công thức · {fc.gradeScope}
                    </div>
                  </div>
                  <button type="button" className="secondary" onClick={() => setEditingFormula(fc)} style={{ fontSize: 12 }}>
                    Sửa thẻ
                  </button>
                </div>
              ))}
            </div>
          </details>
        </div>
      ) : null}
    </div>
  );
}

// ============================================================================
// 2. TAB 8: DANH SÁCH HỌC SINH THEO KHÓA (LỌC TRỄ >= 3 BUỔI) + HỘP THƯ BÁO LỖI CÂU HỎI + CHẾ ĐỘ STORE-SAFE
// ============================================================================
export function AdminTab8RosterAndErrorInboxV4({ courses }: { courses: Array<{ id: number; title: string }> }) {
  const [filterCourseId, setFilterCourseId] = useState<number>(0);
  const [onlyLateGte3, setOnlyLateGte3] = useState(false);
  const [data, setData] = useState<any>(null);
  const [payCfg, setPayCfg] = useState<{ storeSafeMode: boolean; returningStudentDiscountPct: number }>({
    storeSafeMode: false,
    returningStudentDiscountPct: 15,
  });
  const [quickFixReport, setQuickFixReport] = useState<any | null>(null);

  const loadAll = async () => {
    try {
      const [inboxRes, payRes] = await Promise.all([
        adminV4Fetch(
          `v4-roster-inbox?courseId=${filterCourseId}&onlyLateGte3=${onlyLateGte3 ? "1" : "0"}`,
        ),
        adminV4Fetch("v4-payment-mode"),
      ]);
      setData(inboxRes);
      if (payRes) setPayCfg(payRes);
    } catch (err: any) {
      toast.fromError(err, "Không tải được danh sách học sinh & hộp thư báo lỗi");
    }
  };

  useEffect(() => {
    void loadAll();
  }, [filterCourseId, onlyLateGte3]);

  const handleToggleStoreSafe = async (nextSafe: boolean) => {
    try {
      const saved = await adminV4Fetch("v4-payment-mode", {
        method: "POST",
        body: JSON.stringify({ ...payCfg, storeSafeMode: nextSafe }),
      });
      setPayCfg(saved);
      toast.success(
        nextSafe
          ? "Đã bật Chế độ Duyệt Store (Ẩn QR trực tiếp trên App Android/iOS, đồng bộ tự động qua Email)"
          : "Đã bật Chế độ Thanh toán VietQR trực tiếp ngay trên giao diện",
      );
    } catch (err: any) {
      toast.fromError(err, "Không đổi được chế độ thanh toán");
    }
  };

  const handleResolveError = async (reportId: number, status: "fixed" | "dismissed") => {
    try {
      await adminV4Fetch("v4-resolve-error", {
        method: "POST",
        body: JSON.stringify({
          reportId,
          status,
          updatedPromptTex: quickFixReport?.id === reportId ? quickFixReport.updatedPromptTex : undefined,
          updatedAnswerTex: quickFixReport?.id === reportId ? quickFixReport.updatedAnswerTex : undefined,
          adminReply:
            status === "fixed"
              ? "Thầy đã kiểm tra và cập nhật chuẩn đáp án/đề bài. Cảm ơn em!"
              : "Đề và đáp án câu này đã chuẩn xác theo SGK Kết nối tri thức.",
        }),
      });
      toast.success(status === "fixed" ? "Đã sửa câu hỏi & đóng báo lỗi!" : "Đã phản hồi và đóng báo lỗi!");
      setQuickFixReport(null);
      await loadAll();
    } catch (err: any) {
      toast.fromError(err, "Không xử lý được báo lỗi");
    }
  };

  return (
    <div style={{ display: "grid", gap: 16, marginTop: 14 }}>
      {/* Công tắc Chế độ Thanh toán Đa nền tảng (Android / iOS Store-Safe vs Direct VietQR) */}
      <section style={{ padding: 14, borderRadius: 14, border: "1.5px solid #cbd5e1", background: "#f8fafc", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <div>
          <strong style={{ fontSize: 14 }}>
            💳 Chế độ Hiển thị Thanh toán trên App Di động (Android CH Play & iOS App Store 3.1.1)
          </strong>
          <div style={{ fontSize: 12.5, color: "#475569" }}>
            Khi bật Chế độ Store-Safe: App ẩn mã QR tiền trực tiếp để vượt kiểm duyệt Apple/Google, học sinh mở khóa qua Web sẽ tự bật khóa ngay theo Email.
          </div>
        </div>
        <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 800, cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={payCfg.storeSafeMode}
            onChange={(e) => void handleToggleStoreSafe(e.target.checked)}
          />
          <span>{payCfg.storeSafeMode ? "Đang bật Store-Safe (Chuẩn App Store / CH Play)" : "Đang mở VietQR trực tiếp"}</span>
        </label>
      </section>

      {/* HỘP THƯ BÁO LỖI ĐỀ / ĐÁP ÁN TỪ PHÒNG HỌC FOCUS MODE */}
      <section style={{ padding: 14, borderRadius: 14, border: "1.5px solid #fca5a5", background: "#fff1f2", display: "grid", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <strong style={{ fontSize: 14.5, color: "#991b1b" }}>
            ⚑ Hộp thư Học sinh Báo lỗi Đề / Đáp án ({data?.openReportCount ?? 0} báo lỗi đang chờ xử lý)
          </strong>
          <button type="button" className="secondary" onClick={() => void loadAll()} style={{ fontSize: 12 }}>
            ↻ Làm mới
          </button>
        </div>

        {(data?.reports ?? []).length === 0 ? (
          <div style={{ fontSize: 13, color: "#475569" }}>Hiện không có báo lỗi câu hỏi nào tồn đọng.</div>
        ) : (
          <div style={{ display: "grid", gap: 8 }}>
            {(data?.reports ?? []).slice(0, 20).map((rep: any) => (
              <div
                key={rep.id}
                style={{
                  padding: 12,
                  borderRadius: 11,
                  background: "#ffffff",
                  border: "1px solid #fecdd3",
                  display: "grid",
                  gap: 6,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 800, color: rep.status === "open" ? "#dc2626" : "#059669" }}>
                    #{rep.id} · [{rep.status === "open" ? "CHỜ XỬ LÝ" : "ĐÃ XỬ LÝ"}] · Khóa #{rep.courseId} · Câu {rep.questionCode || `#${rep.questionId}`} ({rep.reasonCode})
                  </span>
                  <small style={{ color: "#64748b" }}>{rep.studentEmail || "Học sinh trong lớp"}</small>
                </div>
                <div style={{ fontSize: 13, color: "#0f172a" }}>
                  <b>Ghi chú HS:</b> {rep.note}
                </div>
                {rep.promptSnapshotTex ? (
                  <div style={{ fontSize: 12, color: "#475569", background: "#f8fafc", padding: 8, borderRadius: 8 }}>
                    {rep.promptSnapshotTex}
                  </div>
                ) : null}

                {quickFixReport?.id === rep.id ? (
                  <div style={{ display: "grid", gap: 6, padding: 8, background: "#f0fdf4", borderRadius: 8 }}>
                    <textarea
                      rows={2}
                      value={quickFixReport.updatedPromptTex}
                      onChange={(e) => setQuickFixReport({ ...quickFixReport, updatedPromptTex: e.target.value })}
                      placeholder="Sửa nhanh đề bài TeX (nếu là câu trong ngân hàng)..."
                    />
                    <input
                      value={quickFixReport.updatedAnswerTex}
                      onChange={(e) => setQuickFixReport({ ...quickFixReport, updatedAnswerTex: e.target.value })}
                      placeholder="Đáp án đúng mới (VD: A hoặc 0,41)"
                    />
                    <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                      <button type="button" className="secondary" onClick={() => setQuickFixReport(null)}>
                        Hủy
                      </button>
                      <button type="button" className="primary" onClick={() => void handleResolveError(rep.id, "fixed")}>
                        ✓ Lưu bản sửa & Đóng báo lỗi
                      </button>
                    </div>
                  </div>
                ) : rep.status === "open" ? (
                  <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() =>
                        setQuickFixReport({
                          id: rep.id,
                          updatedPromptTex: rep.promptSnapshotTex || "",
                          updatedAnswerTex: "",
                        })
                      }
                      style={{ fontSize: 12 }}
                    >
                      ✏️ Sửa nhanh đề/đáp án
                    </button>
                    <button
                      type="button"
                      className="primary"
                      onClick={() => void handleResolveError(rep.id, "fixed")}
                      style={{ fontSize: 12 }}
                    >
                      ✓ Đánh dấu Đã sửa
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => void handleResolveError(rep.id, "dismissed")}
                      style={{ fontSize: 12 }}
                    >
                      Đề đã chuẩn (Bỏ qua)
                    </button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* DANH SÁCH HỌC SINH THEO TỪNG KHÓA & BỘ LỌC TRỄ >= 3 BUỔI */}
      <section style={{ padding: 14, borderRadius: 14, border: "1.5px solid #cbd5e1", background: "#ffffff", display: "grid", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <strong style={{ fontSize: 14.5 }}>
            👩‍🎓 Tiến độ Học sinh theo Khóa ({data?.roster?.length ?? 0} HS · {data?.criticalLateStudentCount ?? 0} em trễ &ge; 3 buổi)
          </strong>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <select
              value={filterCourseId}
              onChange={(e) => setFilterCourseId(Number(e.target.value))}
              style={{ padding: "6px 10px", borderRadius: 8 }}
            >
              <option value={0}>Tất cả 8 khóa học</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.id} · {c.title}
                </option>
              ))}
            </select>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 800, color: "#b45309", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={onlyLateGte3}
                onChange={(e) => setOnlyLateGte3(e.target.checked)}
              />
              <span>⚠ Chỉ hiện học sinh trễ &ge; 3 buổi</span>
            </label>
          </div>
        </div>

        {(data?.roster ?? []).length === 0 ? (
          <div style={{ fontSize: 13, color: "#64748b" }}>
            {onlyLateGte3 ? "Tuyệt vời — không có học sinh nào trễ từ 3 buổi trở lên!" : "Chưa có học sinh ghi danh trong bộ lọc này."}
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
              <thead>
                <tr style={{ background: "#f8fafc", textAlign: "left" }}>
                  <th style={{ padding: 8, borderBottom: "1px solid #e2e8f0" }}>Học sinh</th>
                  <th style={{ padding: 8, borderBottom: "1px solid #e2e8f0" }}>Khóa học</th>
                  <th style={{ padding: 8, borderBottom: "1px solid #e2e8f0" }}>Chuyên đề trường</th>
                  <th style={{ padding: 8, borderBottom: "1px solid #e2e8f0" }}>Số buổi hoàn thành</th>
                  <th style={{ padding: 8, borderBottom: "1px solid #e2e8f0" }}>Trạng thái nhịp 3 buổi/tuần</th>
                </tr>
              </thead>
              <tbody>
                {(data?.roster ?? []).map((st: any, idx: number) => (
                  <tr key={`${st.studentId}-${st.courseId}-${idx}`} style={{ borderBottom: "1px solid #f1f5f9" }}>
                    <td style={{ padding: 8 }}>
                      <b>{st.studentName}</b>
                      <div style={{ color: "#64748b", fontSize: 11.5 }}>{st.studentEmail}</div>
                    </td>
                    <td style={{ padding: 8 }}>{st.courseTitle}</td>
                    <td style={{ padding: 8 }}>{st.includeChuyenDe ? "Có học SCĐ" : "Đã tắt SCĐ"}</td>
                    <td style={{ padding: 8, fontWeight: 700 }}>
                      {st.completedSessions} / {st.expectedSessions} buổi
                    </td>
                    <td style={{ padding: 8 }}>
                      {st.isLateCritical ? (
                        <span style={{ color: "#dc2626", fontWeight: 800 }}>
                          ⚠ Trễ {st.missedSessions} buổi (Cần nhắc học)
                        </span>
                      ) : st.missedSessions > 0 ? (
                        <span style={{ color: "#d97706", fontWeight: 700 }}>Chậm {st.missedSessions} buổi</span>
                      ) : (
                        <span style={{ color: "#059669", fontWeight: 700 }}>✓ Đúng tiến độ vượt trường</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
