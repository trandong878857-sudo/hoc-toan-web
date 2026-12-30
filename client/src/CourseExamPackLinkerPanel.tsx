import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { MathText } from "./MathText";
import { toast } from "./Toast";

type ProductKind = "tripwire_pack" | "exam_pack" | "course_2tier";
type StorefrontShelf = "none" | "tripwire" | "exam_10_10" | "sgk_sbt";
type TargetSegment =
  | "tn_7plus"
  | "tn_85plus"
  | "vact_20"
  | "hsca_10_10"
  | "dgnl_vact_hsca"
  | "sat_math"
  | "sgk_10"
  | "sgk_11"
  | "sgk_12";

interface StudioExamCandidate {
  id: number;
  sourceKind: "generated" | "library";
  title: string;
  grade: string;
  subtitle: string;
  questionCount: number;
  durationMinutes: number;
}

interface StudioSolutionVideoOption {
  id: number;
  title: string;
  kind: string;
  videoUrl: string;
  bankQuestionId: number | null;
}

interface StudioSlotSummary {
  slotNumber: number;
  original: {
    itemId: number;
    sourceKind: "generated" | "library";
    examId: number;
    title: string;
    durationMinutes: number;
    isFreePreview: boolean;
    shareToken: string | null;
    questionCount: number;
    videoBoundCount: number;
    hardQuestionCount: number;
    hardVideoBoundCount: number;
  } | null;
  twin: {
    itemId: number;
    sourceKind: "generated" | "library";
    examId: number;
    title: string;
    durationMinutes: number;
    shareToken: string | null;
    questionCount: number;
    videoBoundCount: number;
  } | null;
}

interface ExamSlotQuestionVideoRow {
  position: number;
  bankQuestionId: number | null;
  libraryQuestionId: number | null;
  parentQuestionId: number | null;
  questionType: string;
  level: number;
  lesson: string;
  promptTex: string;
  answerTex: string;
  hasCasioGuide: boolean;
  hasSolutionVideo: boolean;
  inheritedFromParent: boolean;
  videoId: number | null;
  videoTitle: string | null;
  videoUrl: string | null;
}

export function CourseExamPackLinkerPanel({ courseId }: { courseId: number }) {
  const queryClient = useQueryClient();
  const [examSearch, setExamSearch] = useState("");
  const [pickingSlot, setPickingSlot] = useState<{
    slotNumber: number;
    variantRole: "original" | "twin";
  } | null>(null);
  const [pickSourceKind, setPickSourceKind] = useState<"generated" | "library">("generated");
  const [pickedExamId, setPickedExamId] = useState<number>(0);
  const [pickedDuration, setPickedDuration] = useState<number>(90);
  const [pickedFreePreview, setPickedFreePreview] = useState<boolean>(false);

  const [activeVideoDrawer, setActiveVideoDrawer] = useState<{
    slotNumber: number;
    variantRole: "original" | "twin";
    sourceKind: "generated" | "library";
    examId: number;
    title: string;
  } | null>(null);
  const [onlyHardQuestions, setOnlyHardQuestions] = useState<boolean>(false);
  const [bindingQuestionPos, setBindingQuestionPos] = useState<number | null>(null);
  const [selectedVideoId, setSelectedVideoId] = useState<number>(0);
  const [customVideoUrl, setCustomVideoUrl] = useState<string>("");
  const [customVideoTitle, setCustomVideoTitle] = useState<string>("");

  const studioQuery = useQuery({
    queryKey: ["course-exam-pack-studio", courseId],
    queryFn: () => api.getCourseExamPackStudio({ courseId }),
  });

  const studio = studioQuery.data as
    | {
        course: {
          id: number;
          title: string;
          grade: string;
          status: "draft" | "published";
          productKind: ProductKind;
          targetSegment: TargetSegment;
          storefrontShelf: StorefrontShelf;
          priceVnd: number;
          listPriceVnd: number;
          advancedPriceVnd: number;
          duoPriceVnd: number;
          badgeText: string;
        };
        recommendedSlotCount: number;
        slots: StudioSlotSummary[];
        generatedExams: StudioExamCandidate[];
        libraryExams: StudioExamCandidate[];
        solutionVideos: StudioSolutionVideoOption[];
      }
    | undefined;

  const slotQuestionsQuery = useQuery({
    queryKey: [
      "exam-slot-questions-admin",
      activeVideoDrawer?.sourceKind ?? "",
      activeVideoDrawer?.examId ?? 0,
    ],
    queryFn: () =>
      api.getExamSlotQuestionsAdmin({
        sourceKind: activeVideoDrawer!.sourceKind,
        examId: activeVideoDrawer!.examId,
      }),
    enabled: Boolean(activeVideoDrawer),
  });

  const saveMeta = useMutation({
    mutationFn: (patch: {
      productKind: ProductKind;
      storefrontShelf: StorefrontShelf;
      targetSegment: TargetSegment;
      status?: "draft" | "published";
    }) => {
      if (!studio) throw new Error("Đang tải dữ liệu gói đề.");
      return api.saveShowroomCourseMeta({
        courseId,
        status: patch.status ?? studio.course.status,
        productKind: patch.productKind,
        targetSegment: patch.targetSegment,
        storefrontShelf: patch.storefrontShelf,
        storefrontOrder: 1,
        badgeText: studio.course.badgeText,
        listPriceVnd: studio.course.listPriceVnd || studio.course.priceVnd,
        priceVnd: studio.course.priceVnd,
        advancedPriceVnd: studio.course.advancedPriceVnd,
        earlyUpgradeDiffVnd: 150_000,
        lateUpgradeDiffVnd: 179_000,
        earlyUpgradeDays: 14,
        duoPriceVnd: studio.course.duoPriceVnd,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["course-exam-pack-studio", courseId] });
      await queryClient.invalidateQueries({ queryKey: ["showroom-catalog"] });
      await queryClient.invalidateQueries({ queryKey: ["workspace"] });
      toast.success("Đã cập nhật cấu hình gói & kệ Showroom");
    },
    onError: (err) => toast.fromError(err, "Không lưu được cấu hình gói"),
  });

  const linkSlot = useMutation({
    mutationFn: (payload: {
      slotNumber: number;
      variantRole: "original" | "twin";
      sourceKind: "generated" | "library";
      examId: number;
      durationMinutes: number;
      isFreePreview: boolean;
    }) => {
      const seg = studio?.course.targetSegment ?? "tn_7plus";
      const flavor: "tn_thpt" | "dgnl" | "hsca" | "sat_math" =
        seg === "sat_math"
          ? "sat_math"
          : seg === "hsca_10_10"
            ? "hsca"
            : seg === "vact_20" || seg === "dgnl_vact_hsca"
              ? "dgnl"
              : "tn_thpt";
      return api.linkExamToShowroomSlot({
        courseId,
        slotNumber: payload.slotNumber,
        variantRole: payload.variantRole,
        sourceKind: payload.sourceKind,
        examId: payload.examId,
        durationMinutes: payload.durationMinutes,
        examFlavor: flavor,
        isFreePreview: payload.isFreePreview,
      });
    },
    onSuccess: async () => {
      setPickingSlot(null);
      setPickedExamId(0);
      await queryClient.invalidateQueries({ queryKey: ["course-exam-pack-studio", courseId] });
      await queryClient.invalidateQueries({ queryKey: ["showroom-catalog"] });
      toast.success("Đã gắn đề vào Slot & cấp đường dẫn thi trực tuyến");
    },
    onError: (err) => toast.fromError(err, "Không gắn được đề vào Slot"),
  });

  const unlinkSlot = useMutation({
    mutationFn: (payload: { slotNumber: number; variantRole: "original" | "twin" }) =>
      api.unlinkExamFromShowroomSlot({
        courseId,
        slotNumber: payload.slotNumber,
        variantRole: payload.variantRole,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["course-exam-pack-studio", courseId] });
      await queryClient.invalidateQueries({ queryKey: ["showroom-catalog"] });
      toast.success("Đã gỡ đề khỏi Slot");
    },
    onError: (err) => toast.fromError(err, "Không gỡ được đề khỏi Slot"),
  });

  const cloneTwin = useMutation({
    mutationFn: (payload: { sourceGeneratedExamId: number; slotNumber: number; title: string }) => {
      const seg = studio?.course.targetSegment ?? "tn_7plus";
      const flavor: "tn_thpt" | "dgnl" | "hsca" | "sat_math" =
        seg === "sat_math"
          ? "sat_math"
          : seg === "hsca_10_10"
            ? "hsca"
            : seg === "vact_20" || seg === "dgnl_vact_hsca"
              ? "dgnl"
              : "tn_thpt";
      return api.cloneExamWithNumberSwap({
        sourceGeneratedExamId: payload.sourceGeneratedExamId,
        targetTitle: `${payload.title} — Đề tương tự đổi số 1–1`,
        examFlavor: flavor,
        autoLinkCourseId: courseId,
        slotNumber: payload.slotNumber,
        approveImmediately: true,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["course-exam-pack-studio", courseId] });
      await queryClient.invalidateQueries({ queryKey: ["showroom-catalog"] });
      toast.success(
        "Đã nhân bản Đề đổi số 1–1 thành công",
        "Toàn bộ câu hỏi đổi số tự động kế thừa video chữa từ câu gốc qua khóa parent_question_id.",
      );
    },
    onError: (err) => toast.fromError(err, "Chưa nhân bản tự động được đề đổi số"),
  });

  const bindVideo = useMutation({
    mutationFn: (payload: {
      bankQuestionId: number | null;
      libraryQuestionId: number | null;
      solutionVideoId?: number | null;
      videoTitle?: string;
      videoUrl?: string;
      clearVideo?: boolean;
    }) =>
      api.bindExamQuestionVideoAdmin(payload),
    onSuccess: async () => {
      setBindingQuestionPos(null);
      setSelectedVideoId(0);
      setCustomVideoUrl("");
      setCustomVideoTitle("");
      await queryClient.invalidateQueries({ queryKey: ["exam-slot-questions-admin"] });
      await queryClient.invalidateQueries({ queryKey: ["course-exam-pack-studio", courseId] });
      await queryClient.invalidateQueries({ queryKey: ["question-bank"] });
      toast.success(
        "Đã cập nhật video giải gắn trực tiếp vào câu hỏi",
        "Mọi đề thi và đề đổi số 1–1 dùng chung câu hỏi này đều tự động có video.",
      );
    },
    onError: (err) => toast.fromError(err, "Không gắn được video cho câu hỏi"),
  });

  const filteredCandidates = useMemo(() => {
    if (!studio) return [];
    const pool = pickSourceKind === "generated" ? studio.generatedExams : studio.libraryExams;
    const q = examSearch.trim().toLocaleLowerCase("vi");
    if (!q) return pool;
    return pool.filter((item) =>
      `${item.title} ${item.subtitle} ${item.grade}`.toLocaleLowerCase("vi").includes(q),
    );
  }, [studio, pickSourceKind, examSearch]);

  if (studioQuery.isPending) {
    return <div className="loading">Đang mở trạm đấu nối bộ đề &amp; Video câu hỏi…</div>;
  }
  if (studioQuery.error || !studio) {
    return <p className="error">Không tải được cấu hình gói đề: {String(studioQuery.error)}</p>;
  }

  const slotQuestions = ((slotQuestionsQuery.data as { questions?: ExamSlotQuestionVideoRow[] } | undefined)
    ?.questions ?? []).filter((q) => (!onlyHardQuestions ? true : q.level >= 3));

  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 10 }}>
      {/* Khung giải thích kiến trúc Question-Centric & cấu hình nhanh loại Gói */}
      <div
        className="data-panel"
        style={{
          padding: "16px 18px",
          borderRadius: 14,
          border: "1px solid var(--border)",
          background: "var(--surface)",
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 10, alignItems: "center" }}>
          <div>
            <strong style={{ fontSize: "1.02rem" }}>
              🎯 Trạm Đấu Nối Bộ Đề Thực Chiến ({studio.slots.length} slot, tối đa 500) &amp; Video Theo Từng Câu Hỏi
            </strong>
            <p className="form-note" style={{ margin: "4px 0 0" }}>
              Kiến trúc chuẩn không nhập trùng dữ liệu: mỗi câu hỏi lưu TeX, đáp án, mã bấm Casio và{" "}
              <b>Video bài giải đúng 1 lần trên Ngân hàng câu hỏi</b>. Khi thầy gắn đề vào Slot hoặc bấm nhân bản{" "}
              <b>Đề đổi số 1–1</b>, toàn bộ video tự động đi theo câu hỏi sang phòng thi của học sinh.
            </p>
          </div>
          <button
            type="button"
            className={studio.course.status === "published" ? "secondary" : "primary"}
            disabled={saveMeta.isPending}
            onClick={() =>
              saveMeta.mutate({
                productKind: studio.course.productKind,
                storefrontShelf:
                  studio.course.storefrontShelf === "none"
                    ? studio.course.productKind === "tripwire_pack"
                      ? "tripwire"
                      : studio.course.productKind === "exam_pack"
                        ? "exam_10_10"
                        : "sgk_sbt"
                    : studio.course.storefrontShelf,
                targetSegment: (studio.course.targetSegment as TargetSegment) || "tn_7plus",
                status: studio.course.status === "published" ? "draft" : "published",
              })
            }
          >
            {studio.course.status === "published" ? "Đang hiển thị trên kệ (Chuyển về Nháp)" : "🌐 Xuất bản lên kệ Showroom ngay"}
          </button>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }}>
          <label className="library-field">
            <span>Kiểu sản phẩm khóa này</span>
            <select
              value={studio.course.productKind}
              onChange={(e) => {
                const nextKind = e.target.value as ProductKind;
                const nextShelf: StorefrontShelf =
                  nextKind === "tripwire_pack"
                    ? "tripwire"
                    : nextKind === "exam_pack"
                      ? "exam_10_10"
                      : "sgk_sbt";
                saveMeta.mutate({
                  productKind: nextKind,
                  storefrontShelf: nextShelf,
                  targetSegment: (studio.course.targetSegment as TargetSegment) || "tn_7plus",
                });
              }}
            >
              <option value="exam_pack">Gói luyện đề (Chỉ luyện đề + Video câu khó)</option>
              <option value="tripwire_pack">Gói mồi khởi động 2+2 đề (39k khấu trừ 100%)</option>
              <option value="course_2tier">Khóa bài giảng 2 tầng (Cơ bản SGK &amp; Nâng cao SBT)</option>
            </select>
          </label>

          <label className="library-field">
            <span>Kệ trưng bày Mặt tiền Showroom</span>
            <select
              value={studio.course.storefrontShelf}
              onChange={(e) =>
                saveMeta.mutate({
                  productKind: studio.course.productKind,
                  storefrontShelf: e.target.value as StorefrontShelf,
                  targetSegment: (studio.course.targetSegment as TargetSegment) || "tn_7plus",
                })
              }
            >
              <option value="exam_10_10">Kệ luyện đề thực chiến</option>
              <option value="tripwire">Kệ Bậc 1 — Vé Khởi Động 39.000đ</option>
              <option value="sgk_sbt">Kệ Bậc 3 — Khóa Học 2 Tầng SGK / SBT</option>
              <option value="none">Ẩn khỏi Showroom (Chỉ dùng nội bộ lớp)</option>
            </select>
          </label>

          <label className="library-field">
            <span>Phân khúc kỳ thi mục tiêu</span>
            <select
              value={studio.course.targetSegment}
              onChange={(e) =>
                saveMeta.mutate({
                  productKind: studio.course.productKind,
                  storefrontShelf: studio.course.storefrontShelf,
                  targetSegment: e.target.value as TargetSegment,
                })
              }
            >
              <option value="tn_7plus">Tốt nghiệp THPT Chắc điểm 7+</option>
              <option value="tn_85plus">Tốt nghiệp THPT Bứt phá 8.5+</option>
              <option value="vact_20">ĐGNL V-ACT ĐHQG TP.HCM (Trọn bộ 20 đề thật)</option>
              <option value="hsca_10_10">ĐGNL Chuyên biệt H-SCA ĐHSP TP.HCM (20 đề)</option>
              <option value="dgnl_vact_hsca">ĐGNL (Cũ / Gộp)</option>
              <option value="sat_math">Digital SAT Math</option>
              <option value="sgk_12">SGK &amp; SBT Toán 12</option>
              <option value="sgk_11">SGK &amp; SBT Toán 11</option>
              <option value="sgk_10">SGK &amp; SBT Toán 10</option>
            </select>
          </label>
        </div>
      </div>

      {/* Hộp thoại chọn đề vào Slot */}
      {pickingSlot ? (
        <div
          className="data-panel"
          style={{
            padding: 16,
            borderRadius: 14,
            border: "2px solid #2563eb",
            background: "var(--surface)",
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <strong>
              Chọn {pickingSlot.variantRole === "original" ? "Đề chuẩn gốc" : "Đề tương tự đổi số 1–1"} cho Cặp đề #
              {String(pickingSlot.slotNumber).padStart(2, "0")}
            </strong>
            <button type="button" className="text-button" onClick={() => setPickingSlot(null)}>
              Đóng ×
            </button>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button
              type="button"
              className={pickSourceKind === "generated" ? "primary" : "secondary"}
              onClick={() => {
                setPickSourceKind("generated");
                setPickedExamId(0);
              }}
            >
              Đề đã sinh từ Ma trận ({studio.generatedExams.length})
            </button>
            <button
              type="button"
              className={pickSourceKind === "library" ? "primary" : "secondary"}
              onClick={() => {
                setPickSourceKind("library");
                setPickedExamId(0);
              }}
            >
              Thư viện đề thi ({studio.libraryExams.length})
            </button>
            <input
              type="search"
              value={examSearch}
              onChange={(e) => setExamSearch(e.target.value)}
              placeholder="Gõ tên đề, trường hoặc khối lớp để lọc nhanh…"
              style={{ flex: "1 1 240px", padding: "8px 12px", borderRadius: 8, border: "1px solid var(--border)" }}
            />
          </div>

          <select
            size={Math.min(7, Math.max(3, filteredCandidates.length))}
            value={pickedExamId || ""}
            onChange={(e) => {
              const id = Number(e.target.value);
              setPickedExamId(id);
              const found = filteredCandidates.find((c) => c.id === id);
              if (found) setPickedDuration(found.durationMinutes || 90);
            }}
            style={{ width: "100%", padding: 8, borderRadius: 10, border: "1px solid var(--border)" }}
          >
            {filteredCandidates.map((c) => (
              <option key={`${c.sourceKind}-${c.id}`} value={c.id}>
                {c.title} ({c.subtitle})
              </option>
            ))}
          </select>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "center" }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.88rem" }}>
              <span>Thời gian làm bài (phút):</span>
              <input
                type="number"
                min={15}
                max={180}
                value={pickedDuration}
                onChange={(e) => setPickedDuration(Number(e.target.value || 90))}
                style={{ width: 80, padding: "5px 8px", borderRadius: 7, border: "1px solid var(--border)" }}
              />
            </label>
            {pickingSlot.variantRole === "original" ? (
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.88rem" }}>
                <input
                  type="checkbox"
                  checked={pickedFreePreview}
                  onChange={(e) => setPickedFreePreview(e.target.checked)}
                />
                <span>Cho phép khách xem thử miễn phí đề này trên Showroom</span>
              </label>
            ) : null}
            <button
              type="button"
              className="primary"
              disabled={!pickedExamId || linkSlot.isPending}
              onClick={() =>
                linkSlot.mutate({
                  slotNumber: pickingSlot.slotNumber,
                  variantRole: pickingSlot.variantRole,
                  sourceKind: pickSourceKind,
                  examId: pickedExamId,
                  durationMinutes: pickedDuration,
                  isFreePreview: pickedFreePreview,
                })
              }
            >
              {linkSlot.isPending ? "Đang gắn đề…" : "✓ Xác nhận gắn vào Slot"}
            </button>
          </div>
        </div>
      ) : null}

      {/* Ngăn kéo gắn Video bài giải cho từng câu hỏi của đề đang chọn */}
      {activeVideoDrawer ? (
        <div
          className="data-panel"
          style={{
            padding: 16,
            borderRadius: 14,
            border: "2px solid #059669",
            background: "var(--surface)",
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <div>
              <strong>
                🎬 Đấu nối Video từng câu hỏi — Slot #{String(activeVideoDrawer.slotNumber).padStart(2, "0")}:{" "}
                {typeof activeVideoDrawer.title === "string" && (activeVideoDrawer.title.includes("$") || activeVideoDrawer.title.includes("\\")) ? <MathText>{activeVideoDrawer.title}</MathText> : activeVideoDrawer.title}
              </strong>
              <p className="form-note" style={{ margin: "2px 0 0" }}>
                Gắn video cho câu nào thì video đó lưu thẳng vào câu hỏi gốc và tự động kế thừa sang câu tương ứng ở Đề đổi số 1–1.
              </p>
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: "0.84rem" }}>
                <input
                  type="checkbox"
                  checked={onlyHardQuestions}
                  onChange={(e) => setOnlyHardQuestions(e.target.checked)}
                />
                <span>Chỉ hiện câu chốt điểm (Mức 3–4)</span>
              </label>
              <button type="button" className="secondary" onClick={() => setActiveVideoDrawer(null)}>
                Đóng ngăn video
              </button>
            </div>
          </div>

          {slotQuestionsQuery.isPending ? (
            <div className="loading">Đang tải danh sách câu hỏi và trạng thái video…</div>
          ) : slotQuestions.length === 0 ? (
            <p className="form-note">Không có câu hỏi nào khớp bộ lọc mức độ hiện tại.</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 460, overflowY: "auto", paddingRight: 4 }}>
              {slotQuestions.map((q) => {
                const isEditing = bindingQuestionPos === q.position;
                return (
                  <div
                    key={q.position}
                    style={{
                      border: "1px solid var(--border)",
                      borderRadius: 11,
                      padding: "10px 12px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                    }}
                  >
                    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 10, alignItems: "flex-start" }}>
                      <div style={{ flex: "1 1 360px", minWidth: 0 }}>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginBottom: 4 }}>
                          <b>Câu {q.position}</b>
                          <span className="library-chip">M{q.level}</span>
                          {q.lesson ? <span className="library-chip">{q.lesson}</span> : null}
                          {q.hasCasioGuide ? <span className="library-chip">🧮 Có mã Casio</span> : null}
                          {q.hasSolutionVideo ? (
                            <span className="bank-video-cell-pill has-video">
                              🎬 {q.inheritedFromParent ? "Kế thừa video câu gốc" : q.videoTitle || "Đã gắn video"}
                            </span>
                          ) : (
                            <span className="library-chip">Chưa gắn video</span>
                          )}
                        </div>
                        <div style={{ fontSize: "0.9rem", lineHeight: 1.45 }}>
                          <MathText>{q.promptTex.slice(0, 260)}</MathText>
                        </div>
                      </div>

                      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        {q.videoUrl ? (
                          <a
                            href={q.videoUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="secondary"
                            style={{ padding: "6px 10px", borderRadius: 8, fontSize: "0.8rem", textDecoration: "none" }}
                          >
                            ▶ Mở thử
                          </a>
                        ) : null}
                        <button
                          type="button"
                          className={isEditing ? "primary" : "secondary"}
                          onClick={() => {
                            setBindingQuestionPos(isEditing ? null : q.position);
                            setSelectedVideoId(q.videoId ?? 0);
                            setCustomVideoUrl(q.videoUrl ?? "");
                            setCustomVideoTitle(q.videoTitle ?? `Video chữa Câu ${q.position} - ${activeVideoDrawer.title}`);
                          }}
                        >
                          {q.hasSolutionVideo ? "Đổi / Gỡ video" : "＋ Đấu nối video"}
                        </button>
                      </div>
                    </div>

                    {isEditing ? (
                      <div
                        style={{
                          padding: 10,
                          borderRadius: 9,
                          background: "color-mix(in srgb, var(--border) 28%, transparent)",
                          display: "grid",
                          gap: 8,
                        }}
                      >
                        <label style={{ display: "grid", gap: 4, fontSize: "0.82rem", fontWeight: 700 }}>
                          <span>Cách 1: Chọn từ Kho video hiện có ({studio.solutionVideos.length} video)</span>
                          <select
                            value={selectedVideoId || ""}
                            onChange={(e) => {
                              const vid = Number(e.target.value);
                              setSelectedVideoId(vid);
                              const found = studio.solutionVideos.find((v) => v.id === vid);
                              if (found) {
                                setCustomVideoTitle(found.title);
                                setCustomVideoUrl(found.videoUrl);
                              }
                            }}
                            style={{ padding: "7px 10px", borderRadius: 8, border: "1px solid var(--border)" }}
                          >
                            <option value="">— Chọn video trong kho hoặc dán link ở Cách 2 —</option>
                            {studio.solutionVideos.map((v) => (
                              <option key={v.id} value={v.id}>
                                #{v.id} · {v.title} {v.bankQuestionId ? `(đang gắn câu #${v.bankQuestionId})` : ""}
                              </option>
                            ))}
                          </select>
                        </label>

                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>
                          <label style={{ display: "grid", gap: 4, fontSize: "0.82rem", fontWeight: 700 }}>
                            <span>Tiêu đề video hiển thị cho học sinh</span>
                            <input
                              value={customVideoTitle}
                              onChange={(e) => setCustomVideoTitle(e.target.value)}
                              placeholder="VD: Chữa nhanh câu cực trị hàm hợp 30 giây"
                              style={{ padding: "7px 10px", borderRadius: 8, border: "1px solid var(--border)" }}
                            />
                          </label>
                          <label style={{ display: "grid", gap: 4, fontSize: "0.82rem", fontWeight: 700 }}>
                            <span>Cách 2: Đường dẫn URL video (MP4 / YouTube / Blob)</span>
                            <input
                              value={customVideoUrl}
                              onChange={(e) => setCustomVideoUrl(e.target.value)}
                              placeholder="https://... hoặc /blobs/..."
                              style={{ padding: "7px 10px", borderRadius: 8, border: "1px solid var(--border)" }}
                            />
                          </label>
                        </div>

                        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                          <button
                            type="button"
                            className="primary"
                            disabled={bindVideo.isPending || (!selectedVideoId && !customVideoUrl.trim())}
                            onClick={() =>
                              bindVideo.mutate({
                                bankQuestionId: q.bankQuestionId,
                                libraryQuestionId: q.libraryQuestionId,
                                solutionVideoId: selectedVideoId || null,
                                videoTitle: customVideoTitle,
                                videoUrl: customVideoUrl,
                              })
                            }
                          >
                            {bindVideo.isPending ? "Đang lưu…" : "✓ Lưu video cho câu hỏi này"}
                          </button>
                          {q.hasSolutionVideo ? (
                            <button
                              type="button"
                              className="danger"
                              disabled={bindVideo.isPending}
                              onClick={() =>
                                bindVideo.mutate({
                                  bankQuestionId: q.bankQuestionId,
                                  libraryQuestionId: q.libraryQuestionId,
                                  clearVideo: true,
                                })
                              }
                            >
                              Gỡ video
                            </button>
                          ) : null}
                          <button type="button" className="secondary" onClick={() => setBindingQuestionPos(null)}>
                            Hủy
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* Danh sách 10 Cặp Đề (Đề gốc + Video câu khó + Đề tương tự đổi số 1–1) */}
      <div style={{ display: "grid", gap: 10 }}>
        {studio.slots.map((slot) => (
          <article
            key={slot.slotNumber}
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
              gap: 12,
              padding: "14px 16px",
              borderRadius: 14,
              border: "1px solid var(--border)",
              background: "var(--surface)",
            }}
          >
            {/* Vế 1: Đề chuẩn gốc & Video từng câu */}
            <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 8 }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                  <span style={{ fontSize: "0.75rem", fontWeight: 850, color: "#2563eb", textTransform: "uppercase" }}>
                    Cặp #{String(slot.slotNumber).padStart(2, "0")} · Đề chuẩn gốc
                  </span>
                  {slot.original?.isFreePreview ? (
                    <span className="library-chip strong">Mở xem thử miễn phí</span>
                  ) : null}
                </div>
                {slot.original ? (
                  <>
                    <div style={{ fontWeight: 800, fontSize: "0.96rem" }}>{slot.original.title}</div>
                    <small style={{ color: "var(--dim)", display: "block", marginTop: 2 }}>
                      {slot.original.questionCount} câu · {slot.original.durationMinutes} phút ·{" "}
                      <b style={{ color: slot.original.videoBoundCount > 0 ? "#059669" : "inherit" }}>
                        🎬 {slot.original.videoBoundCount}/{slot.original.questionCount} câu có video
                      </b>{" "}
                      (câu M3–M4: {slot.original.hardVideoBoundCount}/{slot.original.hardQuestionCount})
                    </small>
                  </>
                ) : (
                  <div style={{ color: "var(--dim)", fontSize: "0.88rem" }}>Chưa chọn đề chuẩn gốc cho Slot này.</div>
                )}
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                <button
                  type="button"
                  className={slot.original ? "secondary" : "primary"}
                  onClick={() => {
                    setPickingSlot({ slotNumber: slot.slotNumber, variantRole: "original" });
                    setPickedFreePreview(slot.slotNumber === 1);
                  }}
                >
                  {slot.original ? "Đổi đề gốc" : "＋ Chọn đề gốc"}
                </button>
                {slot.original ? (
                  <>
                    <button
                      type="button"
                      className="primary"
                      onClick={() =>
                        setActiveVideoDrawer({
                          slotNumber: slot.slotNumber,
                          variantRole: "original",
                          sourceKind: slot.original!.sourceKind,
                          examId: slot.original!.examId,
                          title: slot.original!.title,
                        })
                      }
                    >
                      🎬 Video từng câu ({slot.original.videoBoundCount})
                    </button>
                    {slot.original.shareToken ? (
                      <a
                        className="secondary"
                        href={`/?exam=${encodeURIComponent(slot.original.shareToken)}`}
                        target="_blank"
                        rel="noreferrer"
                        style={{ padding: "7px 11px", borderRadius: 8, textDecoration: "none", fontSize: "0.83rem" }}
                      >
                        Thi thử ↗
                      </a>
                    ) : null}
                    <button
                      type="button"
                      className="text-button muted"
                      onClick={() => unlinkSlot.mutate({ slotNumber: slot.slotNumber, variantRole: "original" })}
                    >
                      Gỡ
                    </button>
                  </>
                ) : null}
              </div>
            </div>

            {/* Vế 2: Đề tương tự đổi số 1–1 */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: 8,
                paddingLeft: 12,
                borderLeft: "1px solid color-mix(in srgb, var(--border) 75%, transparent)",
              }}
            >
              <div>
                <span style={{ fontSize: "0.75rem", fontWeight: 850, color: "#059669", textTransform: "uppercase" }}>
                  Cặp #{String(slot.slotNumber).padStart(2, "0")}B · Đề tương tự đổi số 1–1
                </span>
                {slot.twin ? (
                  <>
                    <div style={{ fontWeight: 800, fontSize: "0.96rem", marginTop: 4 }}>{slot.twin.title}</div>
                    <small style={{ color: "var(--dim)", display: "block", marginTop: 2 }}>
                      {slot.twin.questionCount} câu · {slot.twin.durationMinutes} phút ·{" "}
                      <b style={{ color: "#059669" }}>
                        🎬 Kế thừa/gắn {slot.twin.videoBoundCount}/{slot.twin.questionCount} video
                      </b>
                    </small>
                  </>
                ) : (
                  <div style={{ color: "var(--dim)", fontSize: "0.88rem", marginTop: 4 }}>
                    Chưa gắn đề đổi số 1–1 (có thể nhờ AI nhân bản từ đề gốc hoặc chọn sẵn từ kho).
                  </div>
                )}
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {slot.original?.sourceKind === "generated" ? (
                  <button
                    type="button"
                    className={slot.twin ? "secondary" : "primary"}
                    disabled={cloneTwin.isPending}
                    onClick={() =>
                      cloneTwin.mutate({
                        sourceGeneratedExamId: slot.original!.examId,
                        slotNumber: slot.slotNumber,
                        title: slot.original!.title,
                      })
                    }
                  >
                    {cloneTwin.isPending ? "AI đang đổi số 1–1…" : "✨ AI Nhân bản đổi số 1–1"}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setPickingSlot({ slotNumber: slot.slotNumber, variantRole: "twin" });
                    setPickedFreePreview(false);
                  }}
                >
                  {slot.twin ? "Đổi đề 1–1" : "＋ Chọn đề có sẵn"}
                </button>
                {slot.twin ? (
                  <>
                    {slot.twin.shareToken ? (
                      <a
                        className="secondary"
                        href={`/?exam=${encodeURIComponent(slot.twin.shareToken)}`}
                        target="_blank"
                        rel="noreferrer"
                        style={{ padding: "7px 11px", borderRadius: 8, textDecoration: "none", fontSize: "0.83rem" }}
                      >
                        Thi thử ↗
                      </a>
                    ) : null}
                    <button
                      type="button"
                      className="text-button muted"
                      onClick={() => unlinkSlot.mutate({ slotNumber: slot.slotNumber, variantRole: "twin" })}
                    >
                      Gỡ
                    </button>
                  </>
                ) : null}
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
