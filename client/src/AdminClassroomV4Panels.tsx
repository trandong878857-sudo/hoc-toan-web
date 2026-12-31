// Trạm Thiết Kế Khóa Học & Quản Trị Học Viên Đối Xứng 1–1 V4.1 ("Muse làm gì – Admin chỉnh được cái đó")
// - Quản trị 1–1 Cây Chương/Chặng (Thêm / Sửa / Xóa / Đổi thứ tự ↑↓ / Bật tắt % Chuyên đề SCĐ / Luôn mở cho TN THPT).
// - Quản trị 1–1 Bài học 3 Ngăn:
//    + Ngăn 1: Tóm tắt SGK LaTeX (có xem trước), Link Video, Mốc phân cảnh phút:giây, Link PDF A4, Công thức cốt lõi bài, Cờ Học thử miễn phí.
//    + Ngăn 2: Thêm / Sửa / Xóa / Đổi thứ tự các Dạng toán thực chiến & lưu ý bẫy mất điểm.
//    + Ngăn 3: Gói câu hỏi bắt buộc đủ 4 định dạng (sửa đủ Đề bài, 4 phương án A/B/C/D hoặc a/b/c/d, Đáp án, Lời giải, Video chữa)
//              + Bộ Tìm & Rút/Thay câu hỏi trực tiếp từ Ngân hàng 27.717 câu (lọc tách riêng SGK / TN THPT / V-ACT / H-SCA / Digital SAT)
//              + Trình sửa Khuôn Tự luận 3 Chốt Bước & Đổi số 0đ API (9 bộ sinh tự động + Tự soạn khuôn 3 bước tùy chỉnh).
// - Quản trị 1–1 Cuốn Sổ tay Công thức 48 trang (Thêm / Sửa / Xóa chủ đề & sửa từng dòng công thức LaTeX).
// - Quản trị 1–1 Học viên, Cấp quyền theo Email, Lọc trễ >= 3 buổi, Công tắc Store-Safe, % Ưu đãi học viên cũ & Hộp thư Báo lỗi hợp nhất 1 chạm.

import { useEffect, useMemo, useState } from "react";
import { LessonStudyPlayer } from "./LessonStudyPlayer";
import { MathText } from "./MathText";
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

function fmtMmSs(sec: number): string {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function parseMmSs(raw: string): number {
  const s = String(raw ?? "").trim();
  if (/^\d+$/.test(s)) return Number(s);
  const parts = s.split(":").map((x) => Number(x.trim()) || 0);
  if (parts.length === 2) return parts[0]! * 60 + parts[1]!;
  if (parts.length === 3) return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!;
  return 0;
}

const GENERATOR_KIND_LABELS: Record<string, string> = {
  cubic_extrema: "Tự động Đổi số: Cực trị & GTLN–GTNN Hàm bậc ba",
  kntt_grouped_iqr: "Tự động Đổi số: Khoảng tứ phân vị ΔQ bảng 2 dòng KNTT (0 cf)",
  bayes_conditional: "Tự động Đổi số: Xác suất toàn phần & Công thức Bayes",
  dijkstra_shortest_path: "Tự động Đổi số: Đồ thị đường đi ngắn nhất Dijkstra",
  oxyz_plane_dist: "Tự động Đổi số: Khoảng cách & Mặt cầu tiếp xúc mặt phẳng Oxyz",
  trig_root_count: "Tự động Đổi số: Đếm nghiệm Phương trình Lượng giác",
  geometry_dihedral: "Tự động Đổi số: Khoảng cách & Góc nhị diện Hình chóp",
  linear_opt_profit: "Tự động Đổi số: Tối ưu lợi nhuận Quy hoạch tuyến tính",
  sat_desmos_vertex: "Tự động Đổi số: Digital SAT Quadratic Vertex & Desmos",
  custom_static: "✍️ Tự soạn Khuôn 3 Chốt Bước tùy chỉnh 1–1 (Admin tự nhập đề & 3 bước)",
};

export interface StudioCourseOptionV4 {
  id: number;
  title: string;
  grade: string;
  productKind: string;
  priceVnd?: number;
  targetSegment?: string;
}

// ============================================================================
// 1. TRẠM THIẾT KẾ KHÓA HỌC ĐỐI XỨNG 1–1 (GIÁO TRÌNH 3 NGĂN & SỔ TAY 48 TRANG)
// ============================================================================
export function AdminTab4CurriculumStudioV4({
  courses,
  selectedCourseIdProp,
  onSelectedCourseChange,
  hideCourseSelectorBar = false,
}: {
  courses: StudioCourseOptionV4[];
  selectedCourseIdProp?: number;
  onSelectedCourseChange?: (courseId: number) => void;
  hideCourseSelectorBar?: boolean;
}) {
  const [showInternalZeroVnd, setShowInternalZeroVnd] = useState(false);

  const visibleCourses = useMemo(() => {
    const commercial = courses
      .filter(
        (c) =>
          (Number(c.priceVnd ?? 1) > 0 || c.productKind === "tripwire_pack") &&
          !/lớp\s*kt\s*0512/i.test(c.title),
      )
      .sort((a, b) => {
        const aTw = a.productKind === "tripwire_pack" ? 1 : 0;
        const bTw = b.productKind === "tripwire_pack" ? 1 : 0;
        if (aTw !== bTw) return aTw - bTw;
        return a.id - b.id;
      });
    if (showInternalZeroVnd || commercial.length === 0) return courses;
    return commercial;
  }, [courses, showInternalZeroVnd]);

  const [selectedCourseId, setSelectedCourseId] = useState<number>(() => {
    if (selectedCourseIdProp) return selectedCourseIdProp;
    const contentFirst = visibleCourses.find((c) => c.productKind !== "tripwire_pack");
    return contentFirst?.id || visibleCourses[0]?.id || courses[0]?.id || 0;
  });

  // [V5.1] Bảng Click Chọn / Bỏ Chọn / Xem Thử / Thay Thế trực tiếp từng Video & Câu Hỏi của Phòng học Focus Mode
  const [liveSelectorLessonId, setLiveSelectorLessonId] = useState<number | null>(null);
  const [liveRoomData, setLiveRoomData] = useState<any | null>(null);
  const [liveRoomLoading, setLiveRoomLoading] = useState(false);
  const [liveReplaceTarget, setLiveReplaceTarget] = useState<{
    kind: "video" | "question";
    itemKey: string;
    tier: "sgk" | "sbt";
    mode: "replace" | "append";
  } | null>(null);
  const [liveCandidateQuery, setLiveCandidateQuery] = useState("");
  const [liveCandidates, setLiveCandidates] = useState<any[]>([]);
  const [liveCandidateLoading, setLiveCandidateLoading] = useState(false);
  const [livePreviewQuestion, setLivePreviewQuestion] = useState<any | null>(null);
  const [tree, setTree] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [editingChapter, setEditingChapter] = useState<any | null>(null);
  const [editingBp, setEditingBp] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);
  const [previewLessonId, setPreviewLessonId] = useState<number | null>(null);
  const [editingFormula, setEditingFormula] = useState<any | null>(null);

  // Bộ Tìm & Rút/Thay câu hỏi trực tiếp từ Ngân hàng 27.717 câu
  const [bankPickerOpen, setBankPickerOpen] = useState(false);
  const [replacePackIdx, setReplacePackIdx] = useState<number | null>(null);
  const [bankTrack, setBankTrack] = useState<"all" | "sgk" | "tn_thpt" | "vact" | "hsca" | "sat">("all");
  const [bankGrade, setBankGrade] = useState("all");
  const [bankQType, setBankQType] = useState("all");
  const [bankQuery, setBankQuery] = useState("");
  const [bankResults, setBankResults] = useState<any[]>([]);
  const [bankSearching, setBankSearching] = useState(false);

  // [V5.0] Kho Video Trực Quan Xem Thử + Bảng Gắn Video Hàng Loạt + Hoàn Tác 1 Chạm
  const [videoPickerOpen, setVideoPickerOpen] = useState(false);
  const [videoPickerTargetPartIdx, setVideoPickerTargetPartIdx] = useState<number | null>(null);
  const [videoCatalogQuery, setVideoCatalogQuery] = useState("");
  const [videoCatalogItems, setVideoCatalogItems] = useState<any[]>([]);
  const [videoCatalogLoading, setVideoCatalogLoading] = useState(false);
  const [inlinePreviewVideoUrl, setInlinePreviewVideoUrl] = useState<string | null>(null);

  const [bulkMapperOpen, setBulkMapperOpen] = useState(false);
  const [bulkBindings, setBulkBindings] = useState<Record<string, string>>({});
  const [bulkSaving, setBulkSaving] = useState(false);

  const [undoDrawerOpen, setUndoDrawerOpen] = useState(false);
  const [undoSnapshots, setUndoSnapshots] = useState<any[]>([]);
  const [restoringSnapId, setRestoringSnapId] = useState<number | null>(null);

  const searchVideoCatalogV5 = async (qOverride?: string) => {
    setVideoCatalogLoading(true);
    try {
      const qVal = (qOverride ?? videoCatalogQuery).trim();
      const res = await adminV4Fetch(`v5-video-catalog?q=${encodeURIComponent(qVal)}&limit=50`);
      setVideoCatalogItems(Array.isArray(res?.videos) ? res.videos : []);
    } catch (err: any) {
      toast.fromError(err, "Không tải được danh mục Kho Video");
    } finally {
      setVideoCatalogLoading(false);
    }
  };

  const loadUndoSnapshotsV5 = async () => {
    if (!selectedCourseId) return;
    try {
      const res = await adminV4Fetch(`v5-undo-snapshots?courseId=${selectedCourseId}`);
      setUndoSnapshots(Array.isArray(res?.snapshots) ? res.snapshots : []);
    } catch (err: any) {
      toast.fromError(err, "Không tải được lịch sử hoàn tác");
    }
  };

  const handleRestoreSnapshotV5 = async (snapshotId: number) => {
    setRestoringSnapId(snapshotId);
    try {
      await adminV4Fetch("v5-restore-snapshot", {
        method: "POST",
        body: JSON.stringify({ snapshotId }),
      });
      toast.success("Đã hoàn tác 1 chạm thành công!", "Toàn bộ cây bài học & video của khóa đã khôi phục về mốc đã chọn.");
      await loadTree(selectedCourseId);
      await loadUndoSnapshotsV5();
    } catch (err: any) {
      toast.fromError(err, "Chưa hoàn tác được");
    } finally {
      setRestoringSnapId(null);
    }
  };

  const handleOpenBulkMapper = () => {
    const map: Record<string, string> = {};
    for (const bp of tree?.blueprints ?? []) {
      map[bp.lessonCode] = String(bp.videoUrl ?? "");
    }
    setBulkBindings(map);
    setBulkMapperOpen((v) => !v);
  };

  const handleSaveBulkMapper = async () => {
    if (!selectedCourseId || bulkSaving) return;
    setBulkSaving(true);
    try {
      const bindings = Object.entries(bulkBindings).map(([lessonCode, videoUrl]) => ({
        lessonCode,
        videoUrl: String(videoUrl ?? "").trim(),
      }));
      const res = await adminV4Fetch("v5-bulk-bind-videos", {
        method: "POST",
        body: JSON.stringify({ courseId: selectedCourseId, bindings }),
      });
      toast.success(
        `Đã gắn video hàng loạt cho ${res.updatedCount} bài/chủ đề!`,
        "Hệ thống đã tự động chụp mốc Hoàn tác 1 chạm an toàn.",
      );
      setBulkMapperOpen(false);
      await loadTree(selectedCourseId);
    } catch (err: any) {
      toast.fromError(err, "Không lưu được bảng gắn video hàng loạt");
    } finally {
      setBulkSaving(false);
    }
  };

  useEffect(() => {
    if (selectedCourseIdProp && selectedCourseIdProp !== selectedCourseId) {
      setSelectedCourseId(selectedCourseIdProp);
    }
  }, [selectedCourseIdProp]);

  useEffect(() => {
    if (visibleCourses.length > 0 && !visibleCourses.some((c) => c.id === selectedCourseId)) {
      const nextId = visibleCourses[0]!.id;
      setSelectedCourseId(nextId);
      onSelectedCourseChange?.(nextId);
    }
  }, [visibleCourses, selectedCourseId]);

  const selectCourse = (cid: number) => {
    setSelectedCourseId(cid);
    onSelectedCourseChange?.(cid);
  };

  const loadLiveRoomItemsV51 = async (cid: number, lid: number) => {
    if (!cid || !lid) return;
    setLiveRoomLoading(true);
    try {
      const res = await adminV4Fetch(`v5-live-room-items?courseId=${cid}&lessonId=${lid}`);
      setLiveRoomData(res);
    } catch (err: any) {
      toast.fromError(err, "Không tải được danh sách Video & Câu hỏi trực tiếp của phòng học");
    } finally {
      setLiveRoomLoading(false);
    }
  };

  const toggleLiveRoomItemV51 = async (params: {
    lessonId: number;
    blueprintId?: number;
    itemKind: "video" | "question";
    itemKey: string;
    isSelected: boolean;
    refId?: number;
    tier?: "sgk" | "sbt";
    position?: number;
    titleSnapshot?: string;
    urlOverride?: string;
  }) => {
    try {
      await adminV4Fetch("v5-set-room-binding", {
        method: "POST",
        body: JSON.stringify({
          courseId: selectedCourseId,
          ...params,
        }),
      });
      toast.success(
        params.isSelected
          ? "✓ Đã BẬT hiển thị mục này trong Phòng học Focus Mode!"
          : "Đã BỎ CHỌN (ẩn ngay mục này khỏi Phòng học Focus Mode của học sinh)!",
      );
      await loadLiveRoomItemsV51(selectedCourseId, params.lessonId);
    } catch (err: any) {
      toast.fromError(err, "Chưa cập nhật được lựa chọn phòng học");
    }
  };

  const searchLiveCandidatesV51 = async (kind: "video" | "question", qVal: string) => {
    setLiveCandidateLoading(true);
    try {
      const res = await adminV4Fetch(
        `v5-bank-candidates?kind=${kind}&q=${encodeURIComponent(qVal.trim())}&limit=20`,
      );
      setLiveCandidates(Array.isArray(res?.items) ? res.items : []);
    } catch (err: any) {
      toast.fromError(err, "Không tra cứu được kho học liệu");
    } finally {
      setLiveCandidateLoading(false);
    }
  };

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
      setEditingChapter(null);
      setPreviewLessonId(null);
      void loadTree(selectedCourseId);
    }
  }, [selectedCourseId]);

  const runBankSearch = async () => {
    setBankSearching(true);
    try {
      const params = new URLSearchParams({
        grade: bankGrade,
        examTrack: bankTrack,
        questionType: bankQType,
        q: bankQuery.trim(),
        limit: "25",
      });
      const res = await adminV4Fetch(`v4-search-bank?${params.toString()}`);
      setBankResults(res.items ?? []);
    } catch (err: any) {
      toast.fromError(err, "Không tìm được câu hỏi trong Ngân hàng");
    } finally {
      setBankSearching(false);
    }
  };

  useEffect(() => {
    if (bankPickerOpen) {
      void runBankSearch();
    }
  }, [bankPickerOpen, bankTrack, bankGrade, bankQType]);

  const handleToggleEssayMode = async () => {
    if (!selectedCourseId || saving) return;
    const currentEnabled = tree?.enableEssayMode !== false;
    const nextEnabled = !currentEnabled;
    setSaving(true);
    try {
      await adminV4Fetch("v4-toggle-essay-mode", {
        method: "POST",
        body: JSON.stringify({
          courseId: selectedCourseId,
          enableEssayMode: nextEnabled,
        }),
      });
      toast.success(
        nextEnabled
          ? "Đã BẬT Tự luận 3 bước cho khóa học này!"
          : "Đã TẮT Tự luận (chuyển khóa học sang 100% Trắc nghiệm khách quan)!",
      );
      await loadTree(selectedCourseId);
    } catch (err: any) {
      toast.fromError(err, "Không đổi được chế độ Tự luận của khóa học");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveChapter = async () => {
    if (!editingChapter || saving) return;
    setSaving(true);
    try {
      await adminV4Fetch("v4-upsert-chapter", {
        method: "POST",
        body: JSON.stringify({ ...editingChapter, courseId: selectedCourseId }),
      });
      toast.success("Đã lưu Chương / Chặng vào cấu trúc khóa học!");
      setEditingChapter(null);
      await loadTree(selectedCourseId);
    } catch (err: any) {
      toast.fromError(err, "Không lưu được Chương / Chặng");
    } finally {
      setSaving(false);
    }
  };

  const handleReorderChapter = async (chapterCode: string, direction: "up" | "down") => {
    try {
      await adminV4Fetch("v4-reorder-chapter", {
        method: "POST",
        body: JSON.stringify({ courseId: selectedCourseId, chapterCode, direction }),
      });
      await loadTree(selectedCourseId);
    } catch (err: any) {
      toast.fromError(err, "Không đổi được thứ tự chương");
    }
  };

  const handleDeleteChapter = async (ch: any) => {
    if (!window.confirm(`Xóa Chương "${ch.title}"? (Chỉ xóa được khi chương không còn bài học)`)) return;
    try {
      await adminV4Fetch("v4-delete-chapter", {
        method: "POST",
        body: JSON.stringify({ courseId: selectedCourseId, chapterCode: ch.chapterCode }),
      });
      toast.success("Đã xóa Chương!");
      await loadTree(selectedCourseId);
    } catch (err: any) {
      toast.fromError(err, "Chưa xóa được Chương");
    }
  };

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
        publish
          ? "Đã kiểm duyệt KNTT (0 cf) & Xuất bản đồng bộ 1–1 ra Phòng học Học sinh!"
          : "Đã lưu bản nháp bài học!",
      );
      setEditingBp(null);
      await loadTree(selectedCourseId);
    } catch (err: any) {
      toast.fromError(err, "Chặn xuất bản do chưa đạt kiểm duyệt KNTT");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLesson = async (bp: any) => {
    if (!window.confirm(`Xóa bài học "${bp.title}" khỏi khóa học này?`)) return;
    try {
      await adminV4Fetch("v4-delete-lesson", {
        method: "POST",
        body: JSON.stringify({ courseId: selectedCourseId, lessonCode: bp.lessonCode }),
      });
      toast.success("Đã xóa bài học!");
      await loadTree(selectedCourseId);
    } catch (err: any) {
      toast.fromError(err, "Không xóa được bài học");
    }
  };

  const handleReorderLesson = async (lessonCode: string, direction: "up" | "down") => {
    try {
      await adminV4Fetch("v4-reorder-lesson", {
        method: "POST",
        body: JSON.stringify({ courseId: selectedCourseId, lessonCode, direction }),
      });
      await loadTree(selectedCourseId);
    } catch (err: any) {
      toast.fromError(err, "Không đổi được thứ tự bài học");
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

  const handleDeleteFormulaCard = async (topicCode: string, title: string) => {
    if (!window.confirm(`Xóa thẻ công thức "${title}" khỏi Sổ tay 48 trang?`)) return;
    try {
      await adminV4Fetch("v4-delete-formula", {
        method: "POST",
        body: JSON.stringify({ topicCode }),
      });
      toast.success("Đã xóa thẻ công thức!");
      if (editingFormula?.topicCode === topicCode) setEditingFormula(null);
      await loadTree(selectedCourseId);
    } catch (err: any) {
      toast.fromError(err, "Không xóa được thẻ công thức");
    }
  };

  const openLessonEditor = (bp: any) => {
    setEditingBp({
      ...bp,
      isFreePreview: Boolean(bp.isFreePreview ?? bp.position === 1),
      sceneTimeline: Array.isArray(bp.sceneTimeline) ? bp.sceneTimeline : [],
      partVideos: Array.isArray(bp.partVideos) ? bp.partVideos : [],
      keyFormulasTex: Array.isArray(bp.keyFormulasTex) ? bp.keyFormulasTex : [],
      dangList: Array.isArray(bp.dangList) ? bp.dangList : [],
      mandatoryPack: (Array.isArray(bp.mandatoryPack) ? bp.mandatoryPack : []).map((q: any) => ({
        ...q,
        options:
          q.questionType === "multiple_choice" || q.questionType === "true_false"
            ? [0, 1, 2, 3].map((i) => String(q.options?.[i] ?? ""))
            : [],
        explanationTex: String(q.explanationTex ?? ""),
        videoUrl: String(q.videoUrl ?? ""),
        level: Number(q.level ?? 2),
      })),
      scaffoldEssayTemplates: Array.isArray(bp.scaffoldEssayTemplates) ? bp.scaffoldEssayTemplates : [],
    });
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {/* Thanh chọn khóa học & thao tác tạo Chương / Bài / Xem thử Focus Mode */}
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
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {!hideCourseSelectorBar ? (
            <label style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 13.5 }}>
              <b>📚 Khóa học đang thiết kế đối xứng 1–1:</b>
              <select
                value={selectedCourseId}
                onChange={(e) => selectCourse(Number(e.target.value))}
                style={{ minWidth: 310, fontWeight: 800, padding: "7px 10px", borderRadius: 9 }}
              >
                {visibleCourses.map((c) => (
                  <option key={c.id} value={c.id}>
                    #{c.id} · {c.title} ({c.grade})
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <strong style={{ fontSize: 14, color: "#065f46" }}>
              📐 Cấu trúc Chương · Bài học 3 Ngăn · Kho Video Đa Phần &amp; Sổ tay 48 trang
            </strong>
          )}
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", fontSize: 12, color: "#166534" }}>
            <span>
              Đang có <b>{tree?.chapters?.length ?? 0}</b> Chương/Chặng · <b>{tree?.totalLessonCount ?? 0}</b> Bài học 3 Ngăn ·{" "}
              <b>{tree?.allFormulaCards?.length ?? 12}</b> Chủ đề Sổ tay 48 trang
            </span>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer", opacity: 0.85 }}>
              <input
                type="checkbox"
                checked={showInternalZeroVnd}
                onChange={(e) => setShowInternalZeroVnd(e.target.checked)}
              />
              <span>Hiện cả lớp nháp nội bộ 0đ</span>
            </label>
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            className="secondary"
            disabled={saving || !tree}
            onClick={() => void handleToggleEssayMode()}
            title="Bật Tự luận 3 bước (Lớp 10/11) hoặc Tắt 100% sang Trắc nghiệm khách quan (Lớp 12, TN THPT, V-ACT, H-SCA, Digital SAT)"
            style={{
              borderColor: tree?.enableEssayMode !== false ? "#059669" : "#2563eb",
              background: tree?.enableEssayMode !== false ? "#ecfdf5" : "#eff6ff",
              color: tree?.enableEssayMode !== false ? "#065f46" : "#1d4ed8",
              fontWeight: 800,
            }}
          >
            {tree?.enableEssayMode !== false
              ? "✍️ Tự luận 3 bước: ĐANG BẬT"
              : "🎯 Chế độ thi: 100% TRẮC NGHIỆM (0% Tự luận)"}
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() =>
              setPreviewLessonId(previewLessonId !== null ? null : (tree?.blueprints?.[0]?.lessonId ?? 0))
            }
          >
            👁 {previewLessonId !== null ? "Đóng Xem thử Focus Mode" : "Xem thử Focus Mode V4"}
          </button>
          <button
            type="button"
            className="secondary"
            onClick={handleOpenBulkMapper}
            style={{ fontWeight: 800, color: "#0f766e", borderColor: "#5eead4" }}
          >
            🎬 Bảng Gắn Video Hàng Loạt
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              const next = !undoDrawerOpen;
              setUndoDrawerOpen(next);
              if (next) void loadUndoSnapshotsV5();
            }}
            style={{ fontWeight: 700 }}
          >
            ↺ Hoàn tác 1 chạm
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() =>
              setEditingChapter({
                chapterCode: "",
                position: (tree?.chapters?.length ?? 0) + 1,
                stageLabel: `Chương ${(tree?.chapters?.length ?? 0) + 1}`,
                title: "",
                summary: "",
                weeklyDayPattern: "Thứ 2 · Thứ 4 · Thứ 6 (3 buổi/tuần)",
                isElectiveChuyenDe: false,
                alwaysEnabledForGraduation: false,
                formulaTopicCodes: ["CD4_KSHS"],
              })
            }
          >
            + Thêm Chương / Chặng
          </button>
          <button
            type="button"
            className="primary"
            onClick={() => {
              const firstChapter = tree?.chapters?.[0]?.chapterCode || `C${selectedCourseId}_CH1`;
              openLessonEditor({
                lessonId: 0,
                lessonCode: `C${selectedCourseId}_L${(tree?.blueprints?.length ?? 0) + 1}_${Date.now().toString().slice(-4)}`,
                chapterCode: firstChapter,
                position: (tree?.blueprints?.length ?? 0) + 1,
                title: "",
                tier1SgkSummary: "",
                isElectiveChuyenDe: false,
                isFreePreview: (tree?.blueprints?.length ?? 0) === 0,
                videoUrl: "",
                pdfOnePageUrl: "",
                sceneTimeline: [],
                keyFormulasTex: [],
                formulaCardCodes: ["CD4_KSHS"],
                dangList: [{ code: "D1", title: "Dạng 1: Trọng tâm tính toán thực chiến", focusNote: "" }],
                scaffoldEssayTemplates: [
                  {
                    templateCode: "TPL_G12_CUBIC_EXTREMA",
                    title: "Bài tập Tự luận 3 Chốt Bước & Đổi số 1–1",
                    dangLabel: "Dạng trọng tâm",
                    generatorKind: "cubic_extrema",
                    deductionWarnings: ["Ghi rõ tập xác định D trước khi biến đổi hoặc đạo hàm."],
                  },
                ],
                mandatoryPack: [],
              });
            }}
          >
            + Thêm Bài học 3 Ngăn
          </button>
        </div>
      </div>

      {undoDrawerOpen ? (
        <div style={{ padding: 14, borderRadius: 14, background: "#fffbeb", border: "1.5px solid #fcd34d", display: "grid", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <strong style={{ color: "#92400e", fontSize: 13.5 }}>
              ↺ Lịch sử Hoàn tác 1 chạm (Tự động lưu trước mỗi lần sửa bài hoặc gắn video hàng loạt)
            </strong>
            <button type="button" className="secondary" onClick={() => setUndoDrawerOpen(false)} style={{ fontSize: 12 }}>
              Đóng
            </button>
          </div>
          {undoSnapshots.length === 0 ? (
            <span style={{ fontSize: 12.5, color: "#78350f" }}>Chưa có bản ghi thay đổi nào cho khóa này.</span>
          ) : (
            <div style={{ display: "grid", gap: 6 }}>
              {undoSnapshots.map((sn) => (
                <div
                  key={sn.id}
                  style={{
                    padding: "8px 10px",
                    borderRadius: 10,
                    background: "#ffffff",
                    border: "1px solid #fde68a",
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8,
                    fontSize: 12.5,
                  }}
                >
                  <span>
                    <b>#{sn.id} · {sn.summaryLabel}</b>{" "}
                    <small style={{ color: "#64748b" }}>
                      ({new Date(sn.createdAt).toLocaleString("vi-VN")}) {sn.restored ? "· ✓ Đã khôi phục" : ""}
                    </small>
                  </span>
                  <button
                    type="button"
                    className="secondary"
                    disabled={restoringSnapId === sn.id}
                    onClick={() => void handleRestoreSnapshotV5(sn.id)}
                    style={{ fontSize: 12, fontWeight: 800 }}
                  >
                    {restoringSnapId === sn.id ? "Đang khôi phục…" : "↺ Khôi phục mốc này"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {bulkMapperOpen ? (
        <div style={{ padding: 14, borderRadius: 14, background: "#f0fdfa", border: "1.5px solid #2dd4bf", display: "grid", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <div>
              <strong style={{ color: "#0f766e", fontSize: 14 }}>
                🎬 Bảng Gắn &amp; Kiểm Tra Video Hàng Loạt Trên 1 Màn Hình ({(tree?.blueprints ?? []).length} bài/chủ đề)
              </strong>
              <div style={{ fontSize: 12, color: "#334155" }}>
                Dán nhanh link MP4 / Google Drive cho toàn bộ khóa học rồi bấm Lưu 1 lần (không cần mở lẻ từng bài).
              </div>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="secondary" onClick={() => setBulkMapperOpen(false)}>
                Đóng
              </button>
              <button type="button" className="primary" disabled={bulkSaving} onClick={() => void handleSaveBulkMapper()}>
                {bulkSaving ? "Đang lưu đồng loạt…" : "✓ Lưu toàn bộ bảng Video"}
              </button>
            </div>
          </div>
          <div style={{ display: "grid", gap: 6, maxHeight: 360, overflowY: "auto" }}>
            {(tree?.blueprints ?? []).map((bp: any) => (
              <div
                key={bp.lessonCode}
                style={{
                  display: "grid",
                  gridTemplateColumns: "minmax(200px, 1.1fr) minmax(240px, 1.8fr) auto",
                  gap: 8,
                  alignItems: "center",
                  padding: "6px 8px",
                  borderRadius: 8,
                  background: "#ffffff",
                  border: "1px solid #ccfbf1",
                  fontSize: 12.5,
                }}
              >
                <div style={{ fontWeight: 700, color: "#0f172a" }}>
                  #{bp.position} · {bp.title}
                  {Array.isArray(bp.partVideos) && bp.partVideos.length > 1 ? (
                    <span style={{ marginLeft: 6, fontSize: 11, color: "#0f766e" }}>
                      ({bp.partVideos.length} video phần)
                    </span>
                  ) : null}
                </div>
                <input
                  value={bulkBindings[bp.lessonCode] ?? ""}
                  onChange={(e) => setBulkBindings((prev) => ({ ...prev, [bp.lessonCode]: e.target.value }))}
                  placeholder="Link MP4 hoặc https://drive.google.com/file/d/..."
                />
                {bulkBindings[bp.lessonCode] ? (
                  <button
                    type="button"
                    className="secondary"
                    style={{ fontSize: 11.5, padding: "4px 8px" }}
                    onClick={() => {
                      const raw = bulkBindings[bp.lessonCode] || "";
                      const dm = /drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,})/.exec(raw);
                      setInlinePreviewVideoUrl(dm?.[1] ? `/api/media/drive-mp4/${dm[1]}` : raw);
                    }}
                  >
                    ▶ Xem thử
                  </button>
                ) : (
                  <span style={{ fontSize: 11, color: "#94a3b8" }}>Chưa gắn</span>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Chế độ Xem thử trực tiếp Phòng học Focus Mode V4 thật */}
      {previewLessonId !== null ? (
        <div style={{ border: "2px solid #0b6b4f", borderRadius: 16, padding: 12, background: "#f8fafc" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <strong style={{ color: "#065f46" }}>
              👁 Phòng học Focus Mode V4 thật của Học sinh (Khóa #{selectedCourseId} — đối xứng 1–1 với mọi chỉnh sửa vừa lưu)
            </strong>
            <button type="button" className="secondary" onClick={() => setPreviewLessonId(null)}>
              ✕ Đóng Xem thử
            </button>
          </div>
          <LessonStudyPlayer
            courseId={selectedCourseId}
            initialLessonId={previewLessonId || undefined}
            ownerPreview
            renderMath={(tex) => <MathText>{tex}</MathText>}
          />
        </div>
      ) : null}

      {/* Hộp Thêm / Sửa Chương hoặc Chặng 1–1 */}
      {editingChapter ? (
        <div
          style={{
            border: "2px solid #2563eb",
            borderRadius: 16,
            padding: 16,
            background: "#ffffff",
            display: "grid",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <strong style={{ fontSize: 15, color: "#1e40af" }}>
              📂 {editingChapter.chapterCode ? `Sửa Chương / Chặng (${editingChapter.chapterCode})` : "Thêm Chương / Chặng Mới"}
            </strong>
            <button type="button" className="secondary" onClick={() => setEditingChapter(null)}>
              Hủy
            </button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }}>
            <label style={{ display: "grid", gap: 4, fontSize: 12.5 }}>
              <b>Nhãn Chặng / Chương (VD: Chương 1 · SGK Toán 12)</b>
              <input
                value={editingChapter.stageLabel ?? ""}
                onChange={(e) => setEditingChapter({ ...editingChapter, stageLabel: e.target.value })}
              />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 12.5 }}>
              <b>Tên Chương / Chủ đề lớn *</b>
              <input
                value={editingChapter.title ?? ""}
                onChange={(e) => setEditingChapter({ ...editingChapter, title: e.target.value })}
                placeholder="VD: Chương 1. Ứng dụng đạo hàm để khảo sát hàm số"
              />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 12.5 }}>
              <b>Nhịp học khuyến nghị</b>
              <input
                value={editingChapter.weeklyDayPattern ?? ""}
                onChange={(e) => setEditingChapter({ ...editingChapter, weeklyDayPattern: e.target.value })}
                placeholder="Thứ 2 · Thứ 4 · Thứ 6 (3 buổi/tuần)"
              />
            </label>
          </div>
          <label style={{ display: "grid", gap: 4, fontSize: 12.5 }}>
            <b>Mô tả ngắn của Chương / Chặng</b>
            <textarea
              rows={2}
              value={editingChapter.summary ?? ""}
              onChange={(e) => setEditingChapter({ ...editingChapter, summary: e.target.value })}
            />
          </label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 16, fontSize: 12.5 }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={Boolean(editingChapter.isElectiveChuyenDe)}
                onChange={(e) => setEditingChapter({ ...editingChapter, isElectiveChuyenDe: e.target.checked })}
              />
              <b>Cụm Chuyên đề học tập tự chọn (HS không học SCĐ ở trường được phép tắt khỏi mẫu số %)</b>
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={Boolean(editingChapter.alwaysEnabledForGraduation)}
                onChange={(e) =>
                  setEditingChapter({ ...editingChapter, alwaysEnabledForGraduation: e.target.checked })
                }
              />
              <b>Bắt buộc luôn mở khóa cho TN THPT (như Chủ đề 9 Đồ thị &amp; Dijkstra)</b>
            </label>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" className="secondary" onClick={() => setEditingChapter(null)}>
              Đóng
            </button>
            <button type="button" className="primary" disabled={saving} onClick={() => void handleSaveChapter()}>
              {saving ? "Đang lưu..." : "✓ Lưu Chương / Chặng"}
            </button>
          </div>
        </div>
      ) : null}

      {/* Hộp chỉnh sửa toàn diện 1–1 Bài học 3 Ngăn */}
      {editingBp ? (
        <div
          style={{
            border: "2px solid #0d9488",
            borderRadius: 16,
            padding: 16,
            background: "#ffffff",
            display: "grid",
            gap: 14,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <strong style={{ fontSize: 15, color: "#0f766e" }}>
              ✏️ Thiết kế Đối xứng 1–1 Bài học `{editingBp.lessonCode}` (Chặn tự động cột `cf` &amp; câu thiếu đáp án)
            </strong>
            <button type="button" className="secondary" onClick={() => setEditingBp(null)}>
              Đóng khung sửa
            </button>
          </div>

          {/* Thông tin cơ bản & Chọn Chương */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }}>
            <label style={{ display: "grid", gap: 4, fontSize: 12.5 }}>
              <b>Tên bài học hiển thị *</b>
              <input
                value={editingBp.title}
                onChange={(e) => setEditingBp({ ...editingBp, title: e.target.value })}
                placeholder="VD: Bài 1. Tính đơn điệu và cực trị của hàm số"
              />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 12.5 }}>
              <b>Thuộc Chương / Chặng</b>
              <select
                value={editingBp.chapterCode}
                onChange={(e) => setEditingBp({ ...editingBp, chapterCode: e.target.value })}
              >
                {(tree?.chapters ?? []).map((ch: any) => (
                  <option key={ch.chapterCode} value={ch.chapterCode}>
                    {ch.title} ({ch.chapterCode})
                  </option>
                ))}
                {!(tree?.chapters ?? []).some((c: any) => c.chapterCode === editingBp.chapterCode) ? (
                  <option value={editingBp.chapterCode}>{editingBp.chapterCode}</option>
                ) : null}
              </select>
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 12.5 }}>
              <b>Thứ tự bài</b>
              <input
                type="number"
                value={editingBp.position}
                onChange={(e) => setEditingBp({ ...editingBp, position: Number(e.target.value) })}
              />
            </label>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 18, fontSize: 12.5 }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={Boolean(editingBp.isFreePreview)}
                onChange={(e) => setEditingBp({ ...editingBp, isFreePreview: e.target.checked })}
              />
              <b style={{ color: "#059669" }}>🎁 Cho phép Học sinh Học thử miễn phí trọn vẹn bài này</b>
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={Boolean(editingBp.isElectiveChuyenDe)}
                onChange={(e) => setEditingBp({ ...editingBp, isElectiveChuyenDe: e.target.checked })}
              />
              <b>Thuộc Chuyên đề học tập tự chọn (Cho phép HS tắt tính %)</b>
            </label>
          </div>

          {/* NGĂN 1: TRỌNG TÂM SGK · VIDEO · MỐC PHÂN CẢNH · PDF 1 TRANG · CÔNG THỨC BÀI */}
          <div style={{ padding: 12, borderRadius: 12, background: "#f0fdf4", border: "1px solid #bbf7d0", display: "grid", gap: 10 }}>
            <strong style={{ fontSize: 13.5, color: "#065f46" }}>
              📘 NGĂN 1 — Trọng tâm SGK · Video Bài giảng · Mốc phân cảnh &amp; Phiếu Tóm tắt 1 trang A4
            </strong>
            <label style={{ display: "grid", gap: 4, fontSize: 12.5 }}>
              <b>Tóm tắt lý thuyết cốt lõi SGK Kết nối tri thức (hỗ trợ LaTeX $...$)</b>
              <textarea
                rows={3}
                value={editingBp.tier1SgkSummary}
                onChange={(e) => setEditingBp({ ...editingBp, tier1SgkSummary: e.target.value })}
              />
            </label>
            {editingBp.tier1SgkSummary?.trim() ? (
              <div style={{ padding: 8, borderRadius: 8, background: "#fff", border: "1px dashed #86efac", fontSize: 12.5 }}>
                <b style={{ color: "#15803d" }}>Xem trước công thức Ngăn 1: </b>
                <MathText>{editingBp.tier1SgkSummary}</MathText>
              </div>
            ) : null}

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 10 }}>
              <div style={{ display: "grid", gap: 4, fontSize: 12.5 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <b>Link Video Bài giảng chính (MP4 / Google Drive)</b>
                  <div style={{ display: "flex", gap: 4 }}>
                    <button
                      type="button"
                      className="secondary"
                      style={{ fontSize: 11.5, padding: "2px 8px", fontWeight: 800, color: "#065f46" }}
                      onClick={() => {
                        setVideoPickerTargetPartIdx(null);
                        setVideoPickerOpen(true);
                        void searchVideoCatalogV5("");
                      }}
                    >
                      🎬 Chọn từ Kho Video
                    </button>
                    {editingBp.videoUrl ? (
                      <button
                        type="button"
                        className="secondary"
                        style={{ fontSize: 11.5, padding: "2px 8px" }}
                        onClick={() => {
                          const raw = String(editingBp.videoUrl ?? "");
                          const dm = /drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,})/.exec(raw);
                          setInlinePreviewVideoUrl(dm?.[1] ? `/api/media/drive-mp4/${dm[1]}` : raw);
                        }}
                      >
                        ▶ Xem thử
                      </button>
                    ) : null}
                  </div>
                </div>
                <input
                  value={editingBp.videoUrl ?? ""}
                  onChange={(e) => setEditingBp({ ...editingBp, videoUrl: e.target.value })}
                  placeholder="/lesson-videos/... hoặc https://drive.google.com/file/d/..."
                />
              </div>
              <label style={{ display: "grid", gap: 4, fontSize: 12.5 }}>
                <b>Link Phiếu PDF Tóm tắt 1 trang A4</b>
                <input
                  value={editingBp.pdfOnePageUrl ?? ""}
                  onChange={(e) => setEditingBp({ ...editingBp, pdfOnePageUrl: e.target.value })}
                  placeholder="/lesson-pdfs/... hoặc https://..."
                />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 12.5 }}>
                <b>Mã Thẻ Sổ tay Công thức gắn ngữ cảnh (phân cách dấu phẩy)</b>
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

            {/* [V5.0] Danh sách Video Đa Phần cho Chủ đề nặng (1, 2, 3+ video/chủ đề) */}
            <div style={{ padding: 10, borderRadius: 10, background: "#ffffff", border: "1px solid #86efac", display: "grid", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                <b style={{ fontSize: 12.5, color: "#065f46" }}>
                  🎞️ Chuỗi Video Đa Phần của Chủ đề ({(editingBp.partVideos ?? []).length} phần — dùng khi 1 chủ đề tách 2–3 video)
                </b>
                <button
                  type="button"
                  className="secondary"
                  style={{ fontSize: 12 }}
                  onClick={() => {
                    const cur = Array.isArray(editingBp.partVideos) ? editingBp.partVideos : [];
                    const nextIdx = cur.length + 1;
                    setEditingBp({
                      ...editingBp,
                      partVideos: [
                        ...cur,
                        {
                          partIndex: nextIdx,
                          totalParts: nextIdx,
                          videoCode: `${editingBp.lessonCode}_P${nextIdx}`,
                          title: `Phần ${nextIdx}: Trọng tâm thực chiến`,
                          videoUrl: "",
                          durationSec: 210,
                          sceneTimeline: [],
                        },
                      ],
                    });
                  }}
                >
                  + Thêm Video Phần {(editingBp.partVideos ?? []).length + 1}
                </button>
              </div>
              {(editingBp.partVideos ?? []).map((pv: any, pIdx: number) => (
                <div
                  key={pIdx}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "minmax(150px, 1fr) minmax(200px, 1.5fr) auto",
                    gap: 6,
                    alignItems: "center",
                    fontSize: 12,
                  }}
                >
                  <input
                    value={pv.title ?? ""}
                    onChange={(e) => {
                      const next = [...editingBp.partVideos];
                      next[pIdx] = { ...pv, title: e.target.value };
                      setEditingBp({ ...editingBp, partVideos: next });
                    }}
                    placeholder={`Tiêu đề Phần ${pIdx + 1}`}
                  />
                  <input
                    value={pv.videoUrl ?? ""}
                    onChange={(e) => {
                      const next = [...editingBp.partVideos];
                      next[pIdx] = { ...pv, videoUrl: e.target.value };
                      setEditingBp({
                        ...editingBp,
                        partVideos: next,
                        videoUrl: pIdx === 0 && e.target.value ? e.target.value : editingBp.videoUrl,
                      });
                    }}
                    placeholder="Link MP4 / Google Drive của phần này"
                  />
                  <div style={{ display: "flex", gap: 4 }}>
                    <button
                      type="button"
                      className="secondary"
                      style={{ fontSize: 11.5, padding: "4px 8px" }}
                      onClick={() => {
                        setVideoPickerTargetPartIdx(pIdx);
                        setVideoPickerOpen(true);
                        void searchVideoCatalogV5("");
                      }}
                    >
                      🎬 Kho
                    </button>
                    {pv.videoUrl ? (
                      <button
                        type="button"
                        className="secondary"
                        style={{ fontSize: 11.5, padding: "4px 8px" }}
                        onClick={() => {
                          const raw = String(pv.videoUrl ?? "");
                          const dm = /drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,})/.exec(raw);
                          setInlinePreviewVideoUrl(dm?.[1] ? `/api/media/drive-mp4/${dm[1]}` : raw);
                        }}
                      >
                        ▶
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="secondary"
                      style={{ fontSize: 11.5, padding: "4px 8px", color: "#dc2626" }}
                      onClick={() =>
                        setEditingBp({
                          ...editingBp,
                          partVideos: editingBp.partVideos.filter((_: any, j: number) => j !== pIdx),
                        })
                      }
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {videoPickerOpen ? (
              <div style={{ padding: 12, borderRadius: 12, background: "#f8fafc", border: "2px solid #0f766e", display: "grid", gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <strong style={{ color: "#0f766e", fontSize: 13 }}>
                    🎬 Kho Video Lý Thuyết Chưng Cất &amp; Chữa Bài Có Xem Thử Trực Quan
                  </strong>
                  <button type="button" className="secondary" style={{ fontSize: 12 }} onClick={() => setVideoPickerOpen(false)}>
                    Đóng kho
                  </button>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <input
                    value={videoCatalogQuery}
                    onChange={(e) => setVideoCatalogQuery(e.target.value)}
                    placeholder="Gõ tìm tên chủ đề (VD: Dijkstra, Bayes, Thống kê, Oxyz, V-ACT, SAT…)"
                    style={{ flex: 1 }}
                  />
                  <button type="button" className="primary" onClick={() => void searchVideoCatalogV5()}>
                    Tìm
                  </button>
                </div>
                {videoCatalogLoading ? (
                  <span style={{ fontSize: 12.5 }}>Đang tải Kho Video…</span>
                ) : (
                  <div style={{ display: "grid", gap: 6, maxHeight: 260, overflowY: "auto" }}>
                    {videoCatalogItems.map((vid) => (
                      <div
                        key={vid.key}
                        style={{
                          padding: "7px 10px",
                          borderRadius: 8,
                          background: "#ffffff",
                          border: "1px solid #cbd5e1",
                          display: "flex",
                          flexWrap: "wrap",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 8,
                          fontSize: 12,
                        }}
                      >
                        <div style={{ flex: "1 1 220px" }}>
                          <b>{vid.title}</b>{" "}
                          <small style={{ color: "#64748b" }}>
                            (Lớp {vid.grade}{vid.durationSec ? ` · ${Math.round(vid.durationSec)}s` : ""}{vid.sceneCount ? ` · ${vid.sceneCount} mốc` : ""})
                          </small>
                        </div>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button
                            type="button"
                            className="secondary"
                            style={{ fontSize: 11.5, padding: "3px 8px" }}
                            onClick={() => setInlinePreviewVideoUrl(vid.previewUrl)}
                          >
                            ▶ Xem thử
                          </button>
                          <button
                            type="button"
                            className="primary"
                            style={{ fontSize: 11.5, padding: "3px 10px" }}
                            onClick={() => {
                              if (videoPickerTargetPartIdx !== null && Array.isArray(editingBp.partVideos)) {
                                const next = [...editingBp.partVideos];
                                const curP = next[videoPickerTargetPartIdx] ?? {};
                                next[videoPickerTargetPartIdx] = {
                                  ...curP,
                                  title: curP.title || vid.title,
                                  videoUrl: vid.rawUrl,
                                  durationSec: vid.durationSec || curP.durationSec || 210,
                                  sceneTimeline:
                                    Array.isArray(vid.sceneTimeline) && vid.sceneTimeline.length > 0
                                      ? vid.sceneTimeline
                                      : curP.sceneTimeline ?? [],
                                };
                                setEditingBp({
                                  ...editingBp,
                                  partVideos: next,
                                  videoUrl: videoPickerTargetPartIdx === 0 ? vid.rawUrl : editingBp.videoUrl,
                                });
                              } else {
                                setEditingBp({
                                  ...editingBp,
                                  videoUrl: vid.rawUrl,
                                  sceneTimeline:
                                    Array.isArray(vid.sceneTimeline) && vid.sceneTimeline.length > 0
                                      ? vid.sceneTimeline
                                      : editingBp.sceneTimeline,
                                });
                              }
                              setVideoPickerOpen(false);
                              toast.success("Đã gắn Video chuẩn từ kho!");
                            }}
                          >
                            ✓ Chọn gắn
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}

            {/* Mốc phân cảnh Video */}
            <div style={{ display: "grid", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                <b style={{ fontSize: 12.5 }}>🎬 Mốc phân cảnh bài giảng ({(editingBp.sceneTimeline ?? []).length} mốc)</b>
                <button
                  type="button"
                  className="secondary"
                  style={{ fontSize: 12 }}
                  onClick={() => {
                    const cur = editingBp.sceneTimeline ?? [];
                    const prevEnd = cur.length > 0 ? Number(cur[cur.length - 1]?.endSec ?? 0) : 0;
                    setEditingBp({
                      ...editingBp,
                      sceneTimeline: [
                        ...cur,
                        {
                          scene: cur.length + 1,
                          label: `Phân cảnh ${cur.length + 1}`,
                          startSec: prevEnd,
                          endSec: prevEnd + 120,
                          durationSec: 120,
                        },
                      ],
                    });
                  }}
                >
                  + Thêm mốc phân cảnh
                </button>
              </div>
              {(editingBp.sceneTimeline ?? []).map((sc: any, idx: number) => (
                <div key={idx} style={{ display: "grid", gridTemplateColumns: "90px 90px 1fr auto", gap: 6, alignItems: "center" }}>
                  <input
                    defaultValue={fmtMmSs(sc.startSec)}
                    onBlur={(e) => {
                      const next = [...editingBp.sceneTimeline];
                      const startSec = parseMmSs(e.target.value);
                      next[idx] = { ...sc, startSec, durationSec: Math.max(0, Number(sc.endSec ?? startSec) - startSec) };
                      setEditingBp({ ...editingBp, sceneTimeline: next });
                    }}
                    placeholder="00:00"
                    title="Thời điểm bắt đầu (phút:giây)"
                  />
                  <input
                    defaultValue={fmtMmSs(sc.endSec)}
                    onBlur={(e) => {
                      const next = [...editingBp.sceneTimeline];
                      const endSec = parseMmSs(e.target.value);
                      next[idx] = { ...sc, endSec, durationSec: Math.max(0, endSec - Number(sc.startSec ?? 0)) };
                      setEditingBp({ ...editingBp, sceneTimeline: next });
                    }}
                    placeholder="02:10"
                    title="Thời điểm kết thúc (phút:giây)"
                  />
                  <input
                    value={sc.label ?? ""}
                    onChange={(e) => {
                      const next = [...editingBp.sceneTimeline];
                      next[idx] = { ...sc, label: e.target.value };
                      setEditingBp({ ...editingBp, sceneTimeline: next });
                    }}
                    placeholder="Tên đoạn phân cảnh (VD: Tích vô hướng & Bấm máy Casio)"
                  />
                  <button
                    type="button"
                    className="secondary"
                    style={{ fontSize: 12 }}
                    onClick={() =>
                      setEditingBp({
                        ...editingBp,
                        sceneTimeline: editingBp.sceneTimeline.filter((_: any, j: number) => j !== idx),
                      })
                    }
                  >
                    Xóa
                  </button>
                </div>
              ))}
            </div>

            {/* Công thức cốt lõi hiển thị ngay dưới Video của bài */}
            <div style={{ display: "grid", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                <b style={{ fontSize: 12.5 }}>📄 Các dòng Công thức cốt lõi hiện dưới Video ({(editingBp.keyFormulasTex ?? []).length} dòng)</b>
                <button
                  type="button"
                  className="secondary"
                  style={{ fontSize: 12 }}
                  onClick={() =>
                    setEditingBp({
                      ...editingBp,
                      keyFormulasTex: [...(editingBp.keyFormulasTex ?? []), ""],
                    })
                  }
                >
                  + Thêm dòng công thức
                </button>
              </div>
              {(editingBp.keyFormulasTex ?? []).map((fTex: string, idx: number) => (
                <div key={idx} style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 6 }}>
                  <input
                    value={fTex}
                    onChange={(e) => {
                      const next = [...editingBp.keyFormulasTex];
                      next[idx] = e.target.value;
                      setEditingBp({ ...editingBp, keyFormulasTex: next });
                    }}
                    placeholder="Nhập công thức TeX (VD: \vec{a}\cdot\vec{b} = xx' + yy' + zz')"
                  />
                  <button
                    type="button"
                    className="secondary"
                    style={{ fontSize: 12 }}
                    onClick={() =>
                      setEditingBp({
                        ...editingBp,
                        keyFormulasTex: editingBp.keyFormulasTex.filter((_: any, j: number) => j !== idx),
                      })
                    }
                  >
                    Xóa
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* NGĂN 2: CÁC DẠNG TOÁN THỰC CHIẾN & BẪY MẤT ĐIỂM */}
          <div style={{ padding: 12, borderRadius: 12, background: "#fffbeb", border: "1px solid #fde68a", display: "grid", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
              <strong style={{ fontSize: 13.5, color: "#92400e" }}>
                🔥 NGĂN 2 — Các Dạng Toán Thực Chiến &amp; Mẹo Casio / Chống Bẫy ({(editingBp.dangList ?? []).length} dạng)
              </strong>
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
                + Thêm Dạng thực chiến
              </button>
            </div>
            {(editingBp.dangList ?? []).map((d: any, idx: number) => (
              <div key={idx} style={{ display: "grid", gridTemplateColumns: "1fr 1.2fr auto", gap: 8, alignItems: "center" }}>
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
                  placeholder="Phương pháp giải nhanh / Casio / Bẫy sai dấu"
                />
                <div style={{ display: "flex", gap: 4 }}>
                  {idx > 0 ? (
                    <button
                      type="button"
                      className="secondary"
                      style={{ padding: "4px 8px" }}
                      onClick={() => {
                        const next = [...editingBp.dangList];
                        [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                        setEditingBp({ ...editingBp, dangList: next });
                      }}
                    >
                      ↑
                    </button>
                  ) : null}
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
              </div>
            ))}
          </div>

          {/* NGĂN 3 PHẦN A: GÓI CÂU HỎI BẮT BUỘC ĐỦ 4 ĐỊNH DẠNG + RÚT TỪ NGÂN HÀNG 27.717 CÂU */}
          <div style={{ padding: 12, borderRadius: 12, background: "#f8fafc", border: "1px solid #cbd5e1", display: "grid", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <strong style={{ fontSize: 13.5, color: "#0f172a" }}>
                ✅ NGĂN 3A — Gói Câu hỏi Luyện tập 4 Định dạng ({(editingBp.mandatoryPack ?? []).length} câu)
              </strong>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="secondary"
                  style={{ borderColor: "#2563eb", color: "#1d4ed8", fontWeight: 800 }}
                  onClick={() => {
                    setReplacePackIdx(null);
                    setBankPickerOpen((v) => !v);
                  }}
                >
                  🔍 {bankPickerOpen ? "Đóng kho Ngân hàng" : "Tìm & Rút câu từ Ngân hàng 27.717 câu"}
                </button>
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
                          questionType: "multiple_choice",
                          level: 2,
                          dangLabel: editingBp.dangList?.[0]?.title || "Dạng 1",
                          promptTex: "",
                          options: ["", "", "", ""],
                          answerTex: "A",
                          explanationTex: "",
                          videoUrl: "",
                        },
                      ],
                    })
                  }
                >
                  + Tự soạn câu mới
                </button>
              </div>
            </div>

            {/* Hộp Tìm & Gắp câu trực tiếp từ Ngân hàng 27.717 câu */}
            {bankPickerOpen ? (
              <div style={{ padding: 12, borderRadius: 12, background: "#eff6ff", border: "1.5px solid #93c5fd", display: "grid", gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                  <strong style={{ fontSize: 13, color: "#1e3a8a" }}>
                    🔍 Kho Ngân hàng 27.717 câu {replacePackIdx !== null ? `(Đang chọn câu để THAY cho Câu #${replacePackIdx + 1})` : "(Bấm '+ Gắp vào bài' để chèn ngay)"}
                  </strong>
                  <button type="button" className="secondary" style={{ fontSize: 12 }} onClick={() => { setBankPickerOpen(false); setReplacePackIdx(null); }}>
                    Đóng
                  </button>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {(
                    [
                      ["all", "Tất cả kho"],
                      ["sgk", "📘 SGK 10–12"],
                      ["tn_thpt", "🎓 TN THPT"],
                      ["vact", "🧭 V-ACT"],
                      ["hsca", "🏛️ H-SCA (ĐHSP)"],
                      ["sat", "🌐 Digital SAT"],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      className={bankTrack === k ? "primary" : "secondary"}
                      style={{ fontSize: 11.5, padding: "4px 10px" }}
                      onClick={() => setBankTrack(k)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  <select value={bankGrade} onChange={(e) => setBankGrade(e.target.value)}>
                    <option value="all">Mọi khối</option>
                    <option value="Lớp 10">Lớp 10</option>
                    <option value="Lớp 11">Lớp 11</option>
                    <option value="Lớp 12">Lớp 12</option>
                    <option value="Ôn thi tốt nghiệp">Ôn thi tốt nghiệp</option>
                  </select>
                  <select value={bankQType} onChange={(e) => setBankQType(e.target.value)}>
                    <option value="all">Mọi định dạng</option>
                    <option value="multiple_choice">Trắc nghiệm 4 lựa chọn</option>
                    <option value="true_false">Đúng / Sai 4 ý</option>
                    <option value="short_answer">Trả lời ngắn</option>
                    <option value="essay">Tự luận</option>
                  </select>
                  <input
                    value={bankQuery}
                    onChange={(e) => setBankQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void runBankSearch();
                    }}
                    placeholder="Gõ tên bài, chủ đề, từ khóa TeX rồi bấm Tìm..."
                    style={{ flex: "1 1 220px" }}
                  />
                  <button type="button" className="primary" disabled={bankSearching} onClick={() => void runBankSearch()}>
                    {bankSearching ? "Đang tìm..." : "Tìm câu"}
                  </button>
                </div>
                <div style={{ maxHeight: 280, overflowY: "auto", display: "grid", gap: 6 }}>
                  {bankResults.map((bq) => (
                    <div
                      key={bq.bankQuestionId}
                      style={{
                        padding: "8px 10px",
                        borderRadius: 9,
                        background: "#fff",
                        border: "1px solid #bfdbfe",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        gap: 10,
                      }}
                    >
                      <div style={{ fontSize: 12.5, flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 800, color: "#1e40af", marginBottom: 2 }}>
                          #{bq.bankQuestionId} · {bq.grade} · {bq.lesson} · Mức {bq.level} · Đáp án: {bq.answerTex || "Tự luận"}
                          {bq.videoUrl ? " · 🎬 Có video giải" : ""}
                        </div>
                        <div style={{ color: "#0f172a" }}>
                          <MathText>{String(bq.promptTex ?? "").slice(0, 220)}</MathText>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="primary"
                        style={{ fontSize: 12, whiteSpace: "nowrap" }}
                        onClick={() => {
                          const formatted = {
                            code: `BQ_${bq.bankQuestionId}`,
                            bankQuestionId: bq.bankQuestionId,
                            questionType: bq.questionType,
                            level: bq.level,
                            dangLabel: editingBp.dangList?.[0]?.title || bq.lesson || "Dạng 1",
                            promptTex: bq.promptTex,
                            options:
                              bq.questionType === "multiple_choice" || bq.questionType === "true_false"
                                ? [0, 1, 2, 3].map((i) => String(bq.options?.[i] ?? ""))
                                : [],
                            answerTex: bq.answerTex || (bq.questionType === "essay" ? "Đối chiếu 3 bước" : ""),
                            explanationTex: bq.explanationTex || "",
                            videoUrl: bq.videoUrl || "",
                          };
                          const nextPack = [...(editingBp.mandatoryPack ?? [])];
                          if (replacePackIdx !== null && nextPack[replacePackIdx]) {
                            nextPack[replacePackIdx] = formatted;
                            toast.success(`Đã thay Câu #${replacePackIdx + 1} bằng câu #${bq.bankQuestionId}!`);
                            setReplacePackIdx(null);
                            setBankPickerOpen(false);
                          } else {
                            nextPack.push(formatted);
                            toast.success(`Đã gắp câu #${bq.bankQuestionId} vào bài học!`);
                          }
                          setEditingBp({ ...editingBp, mandatoryPack: nextPack });
                        }}
                      >
                        {replacePackIdx !== null ? "⇄ Thay vào câu này" : "+ Gắp vào bài"}
                      </button>
                    </div>
                  ))}
                  {!bankSearching && bankResults.length === 0 ? (
                    <div style={{ fontSize: 12.5, color: "#475569" }}>Không có câu hỏi khớp bộ lọc — thử đổi từ khóa hoặc chọn "Tất cả kho".</div>
                  ) : null}
                </div>
              </div>
            ) : null}

            {(editingBp.mandatoryPack ?? []).map((q: any, idx: number) => {
              const needsFourOptions = q.questionType === "multiple_choice" || q.questionType === "true_false";
              const opts4 = [0, 1, 2, 3].map((i) => String(q.options?.[i] ?? ""));
              return (
                <div
                  key={idx}
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    background: "#fff",
                    border: "1px solid #cbd5e1",
                    display: "grid",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    <b>
                      Câu #{idx + 1} {q.bankQuestionId ? `(Ngân hàng #${q.bankQuestionId})` : ""}
                    </b>
                    <select
                      value={q.questionType}
                      onChange={(e) => {
                        const qt = e.target.value;
                        const next = [...editingBp.mandatoryPack];
                        next[idx] = {
                          ...q,
                          questionType: qt,
                          options: qt === "multiple_choice" || qt === "true_false" ? opts4 : [],
                        };
                        setEditingBp({ ...editingBp, mandatoryPack: next });
                      }}
                    >
                      <option value="multiple_choice">Trắc nghiệm 4 lựa chọn (A/B/C/D)</option>
                      <option value="true_false">Đúng / Sai 4 mệnh đề (a/b/c/d)</option>
                      <option value="short_answer">Trả lời ngắn</option>
                      <option value="essay">Tự luận chốt bước</option>
                    </select>
                    <select
                      value={Number(q.level ?? 2)}
                      onChange={(e) => {
                        const next = [...editingBp.mandatoryPack];
                        next[idx] = { ...q, level: Number(e.target.value) };
                        setEditingBp({ ...editingBp, mandatoryPack: next });
                      }}
                    >
                      <option value={1}>Mức 1 · Nhận biết</option>
                      <option value={2}>Mức 2 · Thông hiểu</option>
                      <option value={3}>Mức 3 · Vận dụng</option>
                      <option value={4}>Mức 4 · Vận dụng cao</option>
                    </select>
                    <input
                      value={q.dangLabel ?? ""}
                      onChange={(e) => {
                        const next = [...editingBp.mandatoryPack];
                        next[idx] = { ...q, dangLabel: e.target.value };
                        setEditingBp({ ...editingBp, mandatoryPack: next });
                      }}
                      placeholder="Thuộc Dạng (VD: Dạng 1)"
                      style={{ width: 150 }}
                    />
                    <input
                      value={q.answerTex ?? ""}
                      onChange={(e) => {
                        const next = [...editingBp.mandatoryPack];
                        next[idx] = { ...q, answerTex: e.target.value };
                        setEditingBp({ ...editingBp, mandatoryPack: next });
                      }}
                      placeholder="Đáp án * (VD: A | Đ,Đ,S,Đ | 0,41)"
                      style={{ flex: 1, minWidth: 165 }}
                    />
                    <button
                      type="button"
                      className="secondary"
                      style={{ fontSize: 12 }}
                      onClick={() => {
                        setReplacePackIdx(idx);
                        setBankPickerOpen(true);
                      }}
                    >
                      ⇄ Đổi từ Ngân hàng
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      style={{ fontSize: 12, color: "#dc2626" }}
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
                    value={q.promptTex ?? ""}
                    onChange={(e) => {
                      const next = [...editingBp.mandatoryPack];
                      next[idx] = { ...q, promptTex: e.target.value };
                      setEditingBp({ ...editingBp, mandatoryPack: next });
                    }}
                    placeholder="Nội dung đề bài TeX ($...$)..."
                  />

                  {needsFourOptions ? (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 6 }}>
                      {opts4.map((optVal, oIdx) => {
                        const prefix =
                          q.questionType === "multiple_choice"
                            ? String.fromCharCode(65 + oIdx)
                            : `${String.fromCharCode(97 + oIdx)})`;
                        return (
                          <label key={oIdx} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                            <b>{prefix}</b>
                            <input
                              value={optVal}
                              onChange={(e) => {
                                const nextOpts = [...opts4];
                                nextOpts[oIdx] = e.target.value;
                                const next = [...editingBp.mandatoryPack];
                                next[idx] = { ...q, options: nextOpts };
                                setEditingBp({ ...editingBp, mandatoryPack: next });
                              }}
                              placeholder={`Nội dung ${prefix} *`}
                              style={{ flex: 1 }}
                            />
                          </label>
                        );
                      })}
                    </div>
                  ) : null}

                  <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 8 }}>
                    <textarea
                      rows={2}
                      value={q.explanationTex ?? ""}
                      onChange={(e) => {
                        const next = [...editingBp.mandatoryPack];
                        next[idx] = { ...q, explanationTex: e.target.value };
                        setEditingBp({ ...editingBp, mandatoryPack: next });
                      }}
                      placeholder="Lời giải chi tiết TeX (hiển thị sau khi học sinh nộp bài)..."
                    />
                    <input
                      value={q.videoUrl ?? ""}
                      onChange={(e) => {
                        const next = [...editingBp.mandatoryPack];
                        next[idx] = { ...q, videoUrl: e.target.value };
                        setEditingBp({ ...editingBp, mandatoryPack: next });
                      }}
                      placeholder="Link Video chữa riêng câu này (tùy chọn)"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* NGĂN 3 PHẦN B: KHUÔN TỰ LUẬN 3 CHỐT BƯỚC & ĐỔI SỐ 1–1 (0Đ API) */}
          <div style={{ padding: 12, borderRadius: 12, background: "#f5f3ff", border: "1px solid #ddd6fe", display: "grid", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <strong style={{ fontSize: 13.5, color: "#5b21b6" }}>
                ✍️ NGĂN 3B — Khuôn Tự luận 3 Chốt Bước trên nháp &amp; Đổi số 0đ API ({(editingBp.scaffoldEssayTemplates ?? []).length} khuôn)
              </strong>
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  setEditingBp({
                    ...editingBp,
                    scaffoldEssayTemplates: [
                      ...(editingBp.scaffoldEssayTemplates ?? []),
                      {
                        templateCode: `TPL_CUSTOM_${Date.now().toString().slice(-5)}`,
                        title: "Bài Tự luận 3 Chốt Bước mới",
                        dangLabel: editingBp.dangList?.[0]?.title || "Dạng trọng tâm",
                        generatorKind: "custom_static",
                        customPromptTex: "",
                        customSteps: [
                          { stepIndex: 1, promptLabel: "Bước 1: Tìm tập xác định / đạo hàm", placeholder: "Nhập kết quả Bước 1", expectedAnswer: "", hintTex: "" },
                          { stepIndex: 2, promptLabel: "Bước 2: Giải nghiệm trung gian", placeholder: "Nhập kết quả Bước 2", expectedAnswer: "", hintTex: "" },
                          { stepIndex: 3, promptLabel: "Bước 3: Chốt kết quả cuối cùng", placeholder: "Nhập đáp số cuối", expectedAnswer: "", hintTex: "" },
                        ],
                        customSolutionTex: "",
                        deductionWarnings: ["Ghi rõ điều kiện xác định và đơn vị trước khi kết luận."],
                      },
                    ],
                  })
                }
              >
                + Thêm Khuôn Tự luận 3 Bước
              </button>
            </div>

            {(editingBp.scaffoldEssayTemplates ?? []).map((tpl: any, tIdx: number) => {
              const isCustom = tpl.generatorKind === "custom_static" || (Array.isArray(tpl.customSteps) && tpl.customSteps.length > 0);
              const steps3 = [0, 1, 2].map((sIdx) => tpl.customSteps?.[sIdx] ?? {
                stepIndex: (sIdx + 1) as 1 | 2 | 3,
                promptLabel: `Bước ${sIdx + 1}:`,
                placeholder: `Kết quả bước ${sIdx + 1}`,
                expectedAnswer: "",
                hintTex: "",
              });
              return (
                <div key={tIdx} style={{ padding: 10, borderRadius: 10, background: "#fff", border: "1px solid #c4b5fd", display: "grid", gap: 8 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 8 }}>
                    <input
                      value={tpl.title ?? ""}
                      onChange={(e) => {
                        const next = [...editingBp.scaffoldEssayTemplates];
                        next[tIdx] = { ...tpl, title: e.target.value };
                        setEditingBp({ ...editingBp, scaffoldEssayTemplates: next });
                      }}
                      placeholder="Tiêu đề bài Tự luận 3 bước"
                    />
                    <select
                      value={tpl.generatorKind ?? "cubic_extrema"}
                      onChange={(e) => {
                        const nextKind = e.target.value;
                        const next = [...editingBp.scaffoldEssayTemplates];
                        next[tIdx] = {
                          ...tpl,
                          generatorKind: nextKind,
                          ...(nextKind === "custom_static" && !tpl.customSteps ? { customSteps: steps3 } : {}),
                        };
                        setEditingBp({ ...editingBp, scaffoldEssayTemplates: next });
                      }}
                    >
                      {Object.entries(GENERATOR_KIND_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                    <div style={{ display: "flex", gap: 6 }}>
                      <input
                        value={tpl.dangLabel ?? ""}
                        onChange={(e) => {
                          const next = [...editingBp.scaffoldEssayTemplates];
                          next[tIdx] = { ...tpl, dangLabel: e.target.value };
                          setEditingBp({ ...editingBp, scaffoldEssayTemplates: next });
                        }}
                        placeholder="Nhãn Dạng"
                        style={{ flex: 1 }}
                      />
                      <button
                        type="button"
                        className="secondary"
                        style={{ color: "#dc2626" }}
                        onClick={() =>
                          setEditingBp({
                            ...editingBp,
                            scaffoldEssayTemplates: editingBp.scaffoldEssayTemplates.filter((_: any, j: number) => j !== tIdx),
                          })
                        }
                      >
                        Xóa khuôn
                      </button>
                    </div>
                  </div>

                  {isCustom ? (
                    <div style={{ display: "grid", gap: 8 }}>
                      <textarea
                        rows={2}
                        value={tpl.customPromptTex ?? ""}
                        onChange={(e) => {
                          const next = [...editingBp.scaffoldEssayTemplates];
                          next[tIdx] = { ...tpl, customPromptTex: e.target.value };
                          setEditingBp({ ...editingBp, scaffoldEssayTemplates: next });
                        }}
                        placeholder="Đề bài Tự luận (TeX)..."
                      />
                      {steps3.map((st: any, sIdx: number) => (
                        <div key={sIdx} style={{ display: "grid", gridTemplateColumns: "1.4fr 0.8fr 1.2fr", gap: 6 }}>
                          <input
                            value={st.promptLabel ?? ""}
                            onChange={(e) => {
                              const nextSteps = [...steps3];
                              nextSteps[sIdx] = { ...st, stepIndex: sIdx + 1, promptLabel: e.target.value };
                              const next = [...editingBp.scaffoldEssayTemplates];
                              next[tIdx] = { ...tpl, customSteps: nextSteps };
                              setEditingBp({ ...editingBp, scaffoldEssayTemplates: next });
                            }}
                            placeholder={`Câu hỏi dẫn dắt Bước ${sIdx + 1}`}
                          />
                          <input
                            value={st.expectedAnswer ?? ""}
                            onChange={(e) => {
                              const nextSteps = [...steps3];
                              nextSteps[sIdx] = { ...st, stepIndex: sIdx + 1, expectedAnswer: e.target.value };
                              const next = [...editingBp.scaffoldEssayTemplates];
                              next[tIdx] = { ...tpl, customSteps: nextSteps };
                              setEditingBp({ ...editingBp, scaffoldEssayTemplates: next });
                            }}
                            placeholder={`Đáp số chốt Bước ${sIdx + 1} *`}
                          />
                          <input
                            value={st.hintTex ?? ""}
                            onChange={(e) => {
                              const nextSteps = [...steps3];
                              nextSteps[sIdx] = { ...st, stepIndex: sIdx + 1, hintTex: e.target.value };
                              const next = [...editingBp.scaffoldEssayTemplates];
                              next[tIdx] = { ...tpl, customSteps: nextSteps };
                              setEditingBp({ ...editingBp, scaffoldEssayTemplates: next });
                            }}
                            placeholder={`Gợi ý 1 dòng nếu HS nhầm ở Bước ${sIdx + 1}`}
                          />
                        </div>
                      ))}
                      <textarea
                        rows={2}
                        value={tpl.customSolutionTex ?? ""}
                        onChange={(e) => {
                          const next = [...editingBp.scaffoldEssayTemplates];
                          next[tIdx] = { ...tpl, customSolutionTex: e.target.value };
                          setEditingBp({ ...editingBp, scaffoldEssayTemplates: next });
                        }}
                        placeholder="Bài giải mẫu chuẩn 10/10đ hiện ra sau khi học sinh vượt đủ 3 chốt bước..."
                      />
                    </div>
                  ) : null}

                  <label style={{ display: "grid", gap: 3, fontSize: 12 }}>
                    <b>⚠️ Cảnh báo lỗi trừ điểm trình bày (mỗi dòng 1 cảnh báo)</b>
                    <textarea
                      rows={2}
                      value={(tpl.deductionWarnings ?? []).join("\n")}
                      onChange={(e) => {
                        const next = [...editingBp.scaffoldEssayTemplates];
                        next[tIdx] = {
                          ...tpl,
                          deductionWarnings: e.target.value
                            .split("\n")
                            .map((s) => s.trim())
                            .filter(Boolean),
                        };
                        setEditingBp({ ...editingBp, scaffoldEssayTemplates: next });
                      }}
                    />
                  </label>
                </div>
              );
            })}
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" className="secondary" disabled={saving} onClick={() => void handleSaveBlueprint(false)}>
              Lưu bản nháp
            </button>
            <button type="button" className="primary" disabled={saving} onClick={() => void handleSaveBlueprint(true)}>
              {saving ? "Đang kiểm duyệt..." : "✓ Kiểm duyệt KNTT & Xuất bản Đối xứng 1–1"}
            </button>
          </div>
        </div>
      ) : null}

      {/* Bảng Điều Phối 7 Khóa Học Mục Tiêu khi Admin chọn Vé Học & Thi Thử 7 Ngày (#21 tripwire_pack) */}
      {courses.find((c) => c.id === selectedCourseId)?.productKind === "tripwire_pack" ? (
        <div
          style={{
            padding: 16,
            borderRadius: 14,
            background: "linear-gradient(135deg, #eff6ff 0%, #f0fdf4 100%)",
            border: "2px solid #3b82f6",
            display: "grid",
            gap: 10,
          }}
        >
          <strong style={{ fontSize: 15, color: "#1e40af" }}>
            🎫 Vé Học &amp; Thi Thử 7 Ngày (39.000đ) là Vé Thông Hành Đa Mục Tiêu (Học viên tự chọn 1 trong 7 khóa gốc bên dưới · Trần 2+2 đề trải nghiệm)
          </strong>
          <span style={{ fontSize: 13, color: "#334155" }}>
            Vé 7 ngày không chứa bài học riêng lẻ (nên hiển thị 0 bài riêng), mà nối trực tiếp 1–1 sang 7 khóa học nội dung chuẩn của hệ thống. Bấm vào khóa học bất kỳ bên dưới để <b>chọn / bỏ chọn / thay thế từng Video &amp; Câu hỏi</b> của khóa đó:
          </span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {visibleCourses
              .filter((c) => c.productKind !== "tripwire_pack")
              .map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="primary"
                  style={{ fontSize: 12.5, background: "#1d4ed8" }}
                  onClick={() => selectCourse(c.id)}
                >
                  📚 Chỉnh sửa Khóa #{c.id}: {c.title} →
                </button>
              ))}
          </div>
        </div>
      ) : null}

      {/* Cây Chương / Chặng & Bài học hiện tại của Khóa */}
      {loading ? (
        <div>Đang tải cây học liệu V4...</div>
      ) : tree ? (
        <div style={{ display: "grid", gap: 12 }}>
          {(tree.chapters ?? []).map((ch: any, chIdx: number) => {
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
                      {ch.stageLabel}{" "}
                      {ch.alwaysEnabledForGraduation
                        ? "· Luôn mở bắt buộc"
                        : ch.isElectiveChuyenDe
                          ? "· Có công tắc bật/tắt % SCĐ"
                          : ""}
                    </span>
                    <h4 style={{ margin: "4px 0 2px", fontSize: 15 }}>
                      {ch.title} <small style={{ fontWeight: 600, color: "#64748b" }}>({chLessons.length} bài)</small>
                    </h4>
                    <small style={{ color: "#64748b" }}>{ch.summary}</small>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <small style={{ fontWeight: 700, color: "#0b6b4f", marginRight: 4 }}>{ch.weeklyDayPattern}</small>
                    {chIdx > 0 ? (
                      <button
                        type="button"
                        className="secondary"
                        style={{ fontSize: 12, padding: "4px 8px" }}
                        title="Đẩy Chương lên trên"
                        onClick={() => void handleReorderChapter(ch.chapterCode, "up")}
                      >
                        ↑
                      </button>
                    ) : null}
                    {chIdx + 1 < (tree.chapters ?? []).length ? (
                      <button
                        type="button"
                        className="secondary"
                        style={{ fontSize: 12, padding: "4px 8px" }}
                        title="Đẩy Chương xuống dưới"
                        onClick={() => void handleReorderChapter(ch.chapterCode, "down")}
                      >
                        ↓
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="secondary"
                      style={{ fontSize: 12 }}
                      onClick={() => setEditingChapter(ch)}
                    >
                      ✏️ Sửa Chương
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      style={{ fontSize: 12 }}
                      onClick={() =>
                        openLessonEditor({
                          lessonId: 0,
                          lessonCode: `C${selectedCourseId}_L${(tree?.blueprints?.length ?? 0) + 1}_${Date.now().toString().slice(-4)}`,
                          chapterCode: ch.chapterCode,
                          position: (tree?.blueprints?.length ?? 0) + 1,
                          title: "",
                          tier1SgkSummary: "",
                          isElectiveChuyenDe: Boolean(ch.isElectiveChuyenDe),
                          isFreePreview: false,
                          videoUrl: "",
                          pdfOnePageUrl: "",
                          sceneTimeline: [],
                          keyFormulasTex: [],
                          formulaCardCodes: ch.formulaTopicCodes?.length ? ch.formulaTopicCodes : ["CD4_KSHS"],
                          dangList: [{ code: "D1", title: "Dạng 1: Trọng tâm thực chiến", focusNote: "" }],
                          scaffoldEssayTemplates: [],
                          mandatoryPack: [],
                        })
                      }
                    >
                      + Thêm bài vào Chương
                    </button>
                    {chLessons.length === 0 ? (
                      <button
                        type="button"
                        className="secondary"
                        style={{ fontSize: 12, color: "#dc2626" }}
                        onClick={() => void handleDeleteChapter(ch)}
                      >
                        Xóa Chương
                      </button>
                    ) : null}
                  </div>
                </div>

                <div style={{ display: "grid", gap: 8 }}>
                  {chLessons.map((bp: any, bIdx: number) => (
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
                      <div style={{ display: "grid", gap: 2, flex: 1, minWidth: 220 }}>
                        <strong style={{ fontSize: 13.5 }}>
                          #{bp.position} · {bp.title}{" "}
                          {bp.isFreePreview ? (
                            <span style={{ fontSize: 11, color: "#059669", background: "#dcfce7", padding: "1px 7px", borderRadius: 999 }}>
                              🎁 Học thử miễn phí
                            </span>
                          ) : null}
                        </strong>
                        <small style={{ color: "#475569" }}>
                          {bp.videoUrl ? "🎬 Có Video" : "Chưa gắn Video"} ·{" "}
                          {(bp.sceneTimeline ?? []).length > 0 ? `${bp.sceneTimeline.length} mốc cảnh · ` : ""}
                          {bp.pdfOnePageUrl ? "📄 Có PDF A4 · " : ""}
                          Ngăn 2: <b>{(bp.dangList ?? []).length} dạng</b> · Ngăn 3:{" "}
                          <b>{(bp.mandatoryPack ?? []).length} câu</b> + <b>{(bp.scaffoldEssayTemplates ?? []).length} khuôn tự luận</b>
                        </small>
                      </div>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {bIdx > 0 ? (
                          <button
                            type="button"
                            className="secondary"
                            style={{ fontSize: 12, padding: "4px 8px" }}
                            onClick={() => void handleReorderLesson(bp.lessonCode, "up")}
                            title="Đẩy bài lên"
                          >
                            ↑
                          </button>
                        ) : null}
                        {bIdx + 1 < chLessons.length ? (
                          <button
                            type="button"
                            className="secondary"
                            style={{ fontSize: 12, padding: "4px 8px" }}
                            onClick={() => void handleReorderLesson(bp.lessonCode, "down")}
                            title="Đẩy bài xuống"
                          >
                            ↓
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => {
                            const lid = Number(bp.lessonId || 0);
                            if (!lid) {
                              toast.error("Bài nháp chưa có lessonId — hãy bấm Sửa 1–1 & Lưu trước.");
                              return;
                            }
                            if (liveSelectorLessonId === lid) {
                              setLiveSelectorLessonId(null);
                              setLiveReplaceTarget(null);
                            } else {
                              setLiveSelectorLessonId(lid);
                              setLiveReplaceTarget(null);
                              void loadLiveRoomItemsV51(selectedCourseId, lid);
                            }
                          }}
                          style={{
                            fontSize: 12,
                            fontWeight: 800,
                            borderColor: "#059669",
                            background: liveSelectorLessonId === Number(bp.lessonId) ? "#059669" : "#ecfdf5",
                            color: liveSelectorLessonId === Number(bp.lessonId) ? "#ffffff" : "#065f46",
                          }}
                        >
                          ☑️ {liveSelectorLessonId === Number(bp.lessonId) ? "Thu gọn Chọn Video/Câu" : "Chọn / Bỏ chọn Video & Câu"}
                        </button>
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => setPreviewLessonId(bp.lessonId || 1)}
                          style={{ fontSize: 12 }}
                        >
                          👁 Xem thử Phòng
                        </button>
                        <button
                          type="button"
                          className="primary"
                          onClick={() => openLessonEditor(bp)}
                          style={{ fontSize: 12 }}
                        >
                          ✏️ Sửa chi tiết
                        </button>
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => void handleDeleteLesson(bp)}
                          style={{ fontSize: 12, color: "#dc2626" }}
                        >
                          Xóa
                        </button>
                      </div>

                      {/* BẢNG CLICK CHỌN / BỎ CHỌN / XEM THỬ / THAY THẾ TRỰC TIẾP VIDEO & CÂU HỎI PHÒNG HỌC FOCUS MODE (V5.1) */}
                      {liveSelectorLessonId === Number(bp.lessonId) && Number(bp.lessonId) > 0 ? (
                        <div
                          style={{
                            flexBasis: "100%",
                            width: "100%",
                            marginTop: 8,
                            padding: 12,
                            borderRadius: 12,
                            background: "#ffffff",
                            border: "2px solid #10b981",
                            display: "grid",
                            gap: 10,
                          }}
                        >
                          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                            <strong style={{ color: "#065f46", fontSize: 13.5 }}>
                              ☑️ Danh sách Video &amp; Câu hỏi ĐANG HIỆN THỰC TẾ trong Phòng Focus Mode của Học sinh — Bỏ tích [✓] là ẩn ngay!
                            </strong>
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                              <button
                                type="button"
                                className="secondary"
                                style={{ fontSize: 11.5 }}
                                onClick={() => {
                                  setLiveReplaceTarget({
                                    kind: "video",
                                    itemKey: `extra_vid_${Date.now()}`,
                                    tier: "sgk",
                                    mode: "append",
                                  });
                                  setLiveCandidateQuery("");
                                  void searchLiveCandidatesV51("video", "");
                                }}
                              >
                                + Gắn thêm Video từ Kho
                              </button>
                              <button
                                type="button"
                                className="secondary"
                                style={{ fontSize: 11.5 }}
                                onClick={() => {
                                  setLiveReplaceTarget({
                                    kind: "question",
                                    itemKey: `extra_q_${Date.now()}`,
                                    tier: "sgk",
                                    mode: "append",
                                  });
                                  setLiveCandidateQuery("");
                                  void searchLiveCandidatesV51("question", "");
                                }}
                              >
                                + Gắn thêm Câu Mức 1
                              </button>
                              <button
                                type="button"
                                className="secondary"
                                style={{ fontSize: 11.5 }}
                                onClick={() => {
                                  setLiveReplaceTarget({
                                    kind: "question",
                                    itemKey: `extra_q_${Date.now()}`,
                                    tier: "sbt",
                                    mode: "append",
                                  });
                                  setLiveCandidateQuery("");
                                  void searchLiveCandidatesV51("question", "");
                                }}
                              >
                                + Gắn thêm Câu Mức 2
                              </button>
                            </div>
                          </div>

                          {liveRoomLoading ? (
                            <div style={{ fontSize: 12.5, color: "#64748b" }}>Đang đọc danh sách trực tiếp từ Phòng học...</div>
                          ) : liveRoomData ? (
                            <div style={{ display: "grid", gap: 10 }}>
                              {/* 1. DANH SÁCH VIDEO BƯỚC 1 */}
                              <div style={{ display: "grid", gap: 5 }}>
                                <div style={{ fontSize: 12, fontWeight: 800, color: "#0f766e" }}>
                                  🎬 Bước 1 · Video Lý thuyết ({(liveRoomData.videos ?? []).filter((v: any) => v.isSelected).length} đang bật)
                                </div>
                                {(liveRoomData.videos ?? []).map((v: any) => (
                                  <div
                                    key={v.itemKey}
                                    style={{
                                      display: "flex",
                                      flexWrap: "wrap",
                                      alignItems: "center",
                                      justifyContent: "space-between",
                                      gap: 8,
                                      padding: "6px 10px",
                                      borderRadius: 8,
                                      background: v.isSelected ? "#f0fdf4" : "#f1f5f9",
                                      border: `1px solid ${v.isSelected ? "#86efac" : "#cbd5e1"}`,
                                      opacity: v.isSelected ? 1 : 0.72,
                                      fontSize: 12.5,
                                    }}
                                  >
                                    <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", flex: 1, minWidth: 200 }}>
                                      <input
                                        type="checkbox"
                                        checked={Boolean(v.isSelected)}
                                        onChange={(e) =>
                                          void toggleLiveRoomItemV51({
                                            lessonId: Number(bp.lessonId),
                                            blueprintId: Number(bp.id ?? 0),
                                            itemKind: "video",
                                            itemKey: v.itemKey,
                                            isSelected: e.target.checked,
                                            refId: Number(v.refId ?? 0),
                                            position: Number(v.position ?? 1),
                                            titleSnapshot: v.title,
                                            urlOverride: v.videoUrl,
                                          })
                                        }
                                      />
                                      <span style={{ fontWeight: 700, textDecoration: v.isSelected ? "none" : "line-through" }}>
                                        {v.title}
                                      </span>
                                    </label>
                                    <div style={{ display: "flex", gap: 5 }}>
                                      {v.videoUrl ? (
                                        <button
                                          type="button"
                                          className="secondary"
                                          style={{ fontSize: 11, padding: "3px 8px" }}
                                          onClick={() => setInlinePreviewVideoUrl(v.videoUrl)}
                                        >
                                          ▶ Xem thử
                                        </button>
                                      ) : null}
                                      <button
                                        type="button"
                                        className="secondary"
                                        style={{ fontSize: 11, padding: "3px 8px" }}
                                        onClick={() => {
                                          setLiveReplaceTarget({
                                            kind: "video",
                                            itemKey: v.itemKey,
                                            tier: "sgk",
                                            mode: "replace",
                                          });
                                          setLiveCandidateQuery("");
                                          void searchLiveCandidatesV51("video", "");
                                        }}
                                      >
                                        🔄 Thay video khác
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>

                              {/* 2. DANH SÁCH CÂU HỎI MỨC 1: CƠ BẢN & MỨC 2: THỰC CHIẾN */}
                              {(
                                [
                                  { label: "📘 Bước 3 · Mức 1: Cơ bản", tier: "sgk" as const, list: liveRoomData.tier1Questions ?? [] },
                                  { label: "🔥 Bước 3 · Mức 2: Thực chiến", tier: "sbt" as const, list: liveRoomData.tier2Questions ?? [] },
                                ]
                              ).map((grp) => (
                                <div key={grp.tier} style={{ display: "grid", gap: 5 }}>
                                  <div style={{ fontSize: 12, fontWeight: 800, color: grp.tier === "sgk" ? "#1e40af" : "#9a3412" }}>
                                    {grp.label} ({grp.list.filter((q: any) => q.isSelected).length} câu đang bật)
                                  </div>
                                  {grp.list.map((q: any) => (
                                    <div
                                      key={`${grp.tier}_${q.itemKey}`}
                                      style={{
                                        display: "flex",
                                        flexWrap: "wrap",
                                        alignItems: "center",
                                        justifyContent: "space-between",
                                        gap: 8,
                                        padding: "6px 10px",
                                        borderRadius: 8,
                                        background: q.isSelected ? "#f8fafc" : "#f1f5f9",
                                        border: `1px solid ${q.isSelected ? "#cbd5e1" : "#e2e8f0"}`,
                                        opacity: q.isSelected ? 1 : 0.68,
                                        fontSize: 12,
                                      }}
                                    >
                                      <label style={{ display: "flex", alignItems: "flex-start", gap: 8, cursor: "pointer", flex: 1, minWidth: 220 }}>
                                        <input
                                          type="checkbox"
                                          checked={Boolean(q.isSelected)}
                                          style={{ marginTop: 3 }}
                                          onChange={(e) =>
                                            void toggleLiveRoomItemV51({
                                              lessonId: Number(bp.lessonId),
                                              blueprintId: Number(bp.id ?? 0),
                                              itemKind: "question",
                                              itemKey: q.itemKey,
                                              isSelected: e.target.checked,
                                              refId: Number(q.questionId ?? 0),
                                              tier: grp.tier,
                                              position: Number(q.position ?? 1),
                                              titleSnapshot: String(q.promptTex ?? "").slice(0, 140),
                                            })
                                          }
                                        />
                                        <span style={{ textDecoration: q.isSelected ? "none" : "line-through" }}>
                                          <b style={{ color: "#0b6b4f" }}>[{q.sgkBadge || `#${q.questionId}`}]</b>{" "}
                                          <MathText>{String(q.promptTex ?? "").slice(0, 150)}</MathText>
                                        </span>
                                      </label>
                                      <div style={{ display: "flex", gap: 5 }}>
                                        <button
                                          type="button"
                                          className="secondary"
                                          style={{ fontSize: 11, padding: "3px 8px" }}
                                          onClick={() => setLivePreviewQuestion(q)}
                                        >
                                          👁 Xem câu
                                        </button>
                                        <button
                                          type="button"
                                          className="secondary"
                                          style={{ fontSize: 11, padding: "3px 8px" }}
                                          onClick={() => {
                                            setLiveReplaceTarget({
                                              kind: "question",
                                              itemKey: q.itemKey,
                                              tier: grp.tier,
                                              mode: "replace",
                                            });
                                            setLiveCandidateQuery("");
                                            void searchLiveCandidatesV51("question", "");
                                          }}
                                        >
                                          🔄 Thay câu
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              ))}

                              {/* KHUNG TÌM & CHỌN TỪ KHO (HIỆN NHÃN O(1) "ĐANG CHỌN Ở KHÓA/BÀI...") */}
                              {liveReplaceTarget ? (
                                <div
                                  style={{
                                    padding: 10,
                                    borderRadius: 10,
                                    background: "#eff6ff",
                                    border: "1.5px solid #3b82f6",
                                    display: "grid",
                                    gap: 8,
                                  }}
                                >
                                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                    <strong style={{ color: "#1e40af", fontSize: 12.5 }}>
                                      🔎 {liveReplaceTarget.mode === "append" ? "Gắn thêm" : "Chọn mục thay thế"} ({liveReplaceTarget.kind === "video" ? "Kho Video MP4" : "Ngân hàng 27.717 Câu hỏi"})
                                    </strong>
                                    <button type="button" className="secondary" style={{ fontSize: 11 }} onClick={() => setLiveReplaceTarget(null)}>
                                      ✕ Đóng khung chọn
                                    </button>
                                  </div>
                                  <div style={{ display: "flex", gap: 6 }}>
                                    <input
                                      value={liveCandidateQuery}
                                      onChange={(e) => setLiveCandidateQuery(e.target.value)}
                                      placeholder={liveReplaceTarget.kind === "video" ? "Tìm tên video hoặc mã bài..." : "Tìm nội dung câu hỏi, chủ đề hoặc ID..."}
                                      style={{ flex: 1 }}
                                    />
                                    <button
                                      type="button"
                                      className="primary"
                                      style={{ fontSize: 12 }}
                                      onClick={() => void searchLiveCandidatesV51(liveReplaceTarget.kind, liveCandidateQuery)}
                                    >
                                      Tìm ngay
                                    </button>
                                  </div>
                                  {liveCandidateLoading ? (
                                    <small>Đang tra cứu O(1)...</small>
                                  ) : (
                                    <div style={{ display: "grid", gap: 5, maxHeight: 230, overflowY: "auto" }}>
                                      {liveCandidates.map((cand: any) => {
                                        const usedList: any[] = Array.isArray(cand.usedIn) ? cand.usedIn : [];
                                        return (
                                          <div
                                            key={cand.id}
                                            style={{
                                              padding: "6px 9px",
                                              borderRadius: 8,
                                              background: "#ffffff",
                                              border: "1px solid #bfdbfe",
                                              display: "flex",
                                              flexWrap: "wrap",
                                              alignItems: "center",
                                              justifyContent: "space-between",
                                              gap: 8,
                                              fontSize: 12,
                                            }}
                                          >
                                            <div style={{ flex: 1, minWidth: 210 }}>
                                              <div>
                                                <b>#{cand.id}</b> ·{" "}
                                                {liveReplaceTarget.kind === "video" ? (
                                                  <span>{cand.title}</span>
                                                ) : (
                                                  <MathText>{String(cand.promptTex ?? "").slice(0, 140)}</MathText>
                                                )}
                                              </div>
                                              <div style={{ marginTop: 2 }}>
                                                {usedList.length > 0 ? (
                                                  <span style={{ fontSize: 10.5, fontWeight: 800, color: "#065f46", background: "#dcfce7", padding: "1px 6px", borderRadius: 999 }}>
                                                    ✓ Đang chọn ở: {usedList.map((u) => `${u.courseTitle} (${u.lessonTitle})`).slice(0, 2).join(", ")}
                                                  </span>
                                                ) : (
                                                  <span style={{ fontSize: 10.5, fontWeight: 700, color: "#64748b", background: "#f1f5f9", padding: "1px 6px", borderRadius: 999 }}>
                                                    ○ Chưa gắn phòng học nào
                                                  </span>
                                                )}
                                              </div>
                                            </div>
                                            <button
                                              type="button"
                                              className="primary"
                                              style={{ fontSize: 11.5, padding: "4px 10px" }}
                                              onClick={async () => {
                                                await toggleLiveRoomItemV51({
                                                  lessonId: Number(bp.lessonId),
                                                  blueprintId: Number(bp.id ?? 0),
                                                  itemKind: liveReplaceTarget.kind,
                                                  itemKey: liveReplaceTarget.itemKey,
                                                  isSelected: true,
                                                  refId: Number(cand.id),
                                                  tier: liveReplaceTarget.tier,
                                                  titleSnapshot:
                                                    liveReplaceTarget.kind === "video"
                                                      ? String(cand.title ?? "")
                                                      : String(cand.promptTex ?? "").slice(0, 140),
                                                  urlOverride:
                                                    liveReplaceTarget.kind === "video" ? String(cand.videoUrl ?? "") : "",
                                                });
                                                setLiveReplaceTarget(null);
                                              }}
                                            >
                                              ✓ Chọn đưa vào Phòng học
                                            </button>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              ) : null}

                              {livePreviewQuestion ? (
                                <div style={{ padding: 10, borderRadius: 10, background: "#f8fafc", border: "1.5px solid #0b6b4f", fontSize: 12.5 }}>
                                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                                    <strong style={{ color: "#065f46" }}>👁 Xem trước câu hỏi #{livePreviewQuestion.questionId}</strong>
                                    <button type="button" className="secondary" style={{ fontSize: 11 }} onClick={() => setLivePreviewQuestion(null)}>
                                      Đóng
                                    </button>
                                  </div>
                                  <div><MathText>{String(livePreviewQuestion.promptTex ?? "")}</MathText></div>
                                  {Array.isArray(livePreviewQuestion.options) && livePreviewQuestion.options.length > 0 ? (
                                    <div style={{ display: "grid", gap: 4, marginTop: 6 }}>
                                      {livePreviewQuestion.options.map((o: string, idx: number) => (
                                        <div key={idx}>
                                          <b>{String.fromCharCode(65 + idx)}.</b> <MathText>{o}</MathText>
                                        </div>
                                      ))}
                                    </div>
                                  ) : null}
                                  {livePreviewQuestion.answerDisplay ? (
                                    <div style={{ marginTop: 6, fontWeight: 800, color: "#059669" }}>
                                      Đáp án chuẩn: {livePreviewQuestion.answerDisplay}
                                    </div>
                                  ) : null}
                                </div>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </section>
            );
          })}

          {/* Quản trị 1–1 Cuốn Sổ tay Công thức 48 trang (Sửa được từng dòng công thức LaTeX!) */}
          <details style={{ border: "1.5px solid #86efac", borderRadius: 14, padding: 14, background: "#ffffff" }}>
            <summary style={{ cursor: "pointer", fontWeight: 800, fontSize: 14, color: "#065f46" }}>
              📐 Quản trị 1–1 Sổ tay Công thức 48 trang ({(tree.allFormulaCards ?? []).length} Chủ đề — Sửa trực tiếp từng công thức LaTeX)
            </summary>
            <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  className="primary"
                  style={{ fontSize: 12 }}
                  onClick={() =>
                    setEditingFormula({
                      topicCode: `CD_${(tree.allFormulaCards?.length ?? 12) + 1}_MOI`,
                      topicNumber: (tree.allFormulaCards?.length ?? 12) + 1,
                      title: "",
                      subtitle: "",
                      gradeScope: "Lớp 10–11–12",
                      formulasTex: [{ label: "Công thức 1", tex: "", note: "" }],
                      casioTipTex: "",
                      fastTrickNote: "",
                    })
                  }
                >
                  + Thêm Chủ đề Công thức mới
                </button>
              </div>

              {editingFormula ? (
                <div style={{ padding: 14, border: "2px solid #0b6b4f", borderRadius: 12, background: "#f0fdf4", display: "grid", gap: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong>✏️ Chỉnh sửa 1–1 Thẻ Công thức `{editingFormula.topicCode}`</strong>
                    <button type="button" className="secondary" onClick={() => setEditingFormula(null)}>
                      Đóng
                    </button>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 8 }}>
                    <input
                      value={editingFormula.topicCode ?? ""}
                      onChange={(e) => setEditingFormula({ ...editingFormula, topicCode: e.target.value })}
                      placeholder="Mã thẻ (VD: CD4_KSHS)"
                    />
                    <input
                      type="number"
                      value={editingFormula.topicNumber ?? 1}
                      onChange={(e) => setEditingFormula({ ...editingFormula, topicNumber: Number(e.target.value) })}
                      placeholder="Số thứ tự"
                    />
                    <input
                      value={editingFormula.gradeScope ?? ""}
                      onChange={(e) => setEditingFormula({ ...editingFormula, gradeScope: e.target.value })}
                      placeholder="Phạm vi khối (VD: Lớp 12 & TN THPT)"
                    />
                  </div>
                  <input
                    value={editingFormula.title ?? ""}
                    onChange={(e) => setEditingFormula({ ...editingFormula, title: e.target.value })}
                    placeholder="Tiêu đề chủ đề công thức *"
                  />

                  <div style={{ display: "grid", gap: 6 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <b style={{ fontSize: 12.5 }}>Danh sách các dòng Công thức Toán LaTeX ({(editingFormula.formulasTex ?? []).length} mục)</b>
                      <button
                        type="button"
                        className="secondary"
                        style={{ fontSize: 12 }}
                        onClick={() =>
                          setEditingFormula({
                            ...editingFormula,
                            formulasTex: [...(editingFormula.formulasTex ?? []), { label: "", tex: "", note: "" }],
                          })
                        }
                      >
                        + Thêm dòng công thức
                      </button>
                    </div>
                    {(editingFormula.formulasTex ?? []).map((fRow: any, fIdx: number) => (
                      <div key={fIdx} style={{ padding: 8, borderRadius: 8, background: "#fff", border: "1px solid #cbd5e1", display: "grid", gap: 6 }}>
                        <div style={{ display: "grid", gridTemplateColumns: "0.9fr 1.6fr 1fr auto", gap: 6 }}>
                          <input
                            value={fRow.label ?? ""}
                            onChange={(e) => {
                              const next = [...editingFormula.formulasTex];
                              next[fIdx] = { ...fRow, label: e.target.value };
                              setEditingFormula({ ...editingFormula, formulasTex: next });
                            }}
                            placeholder="Tên công thức"
                          />
                          <input
                            value={fRow.tex ?? ""}
                            onChange={(e) => {
                              const next = [...editingFormula.formulasTex];
                              next[fIdx] = { ...fRow, tex: e.target.value };
                              setEditingFormula({ ...editingFormula, formulasTex: next });
                            }}
                            placeholder="Biểu thức LaTeX (VD: S = \frac{4}{3}Rh)"
                          />
                          <input
                            value={fRow.note ?? ""}
                            onChange={(e) => {
                              const next = [...editingFormula.formulasTex];
                              next[fIdx] = { ...fRow, note: e.target.value };
                              setEditingFormula({ ...editingFormula, formulasTex: next });
                            }}
                            placeholder="Ghi chú điều kiện"
                          />
                          <button
                            type="button"
                            className="secondary"
                            style={{ color: "#dc2626" }}
                            onClick={() =>
                              setEditingFormula({
                                ...editingFormula,
                                formulasTex: editingFormula.formulasTex.filter((_: any, j: number) => j !== fIdx),
                              })
                            }
                          >
                            Xóa
                          </button>
                        </div>
                        {fRow.tex?.trim() ? (
                          <div style={{ fontSize: 12, color: "#065f46" }}>
                            Xem trước: <MathText>{`$${fRow.tex}$`}</MathText>
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>

                  <input
                    value={editingFormula.casioTipTex ?? ""}
                    onChange={(e) => setEditingFormula({ ...editingFormula, casioTipTex: e.target.value })}
                    placeholder="Mẹo bấm Casio nhanh 580 / 880"
                  />
                  <input
                    value={editingFormula.fastTrickNote ?? ""}
                    onChange={(e) => setEditingFormula({ ...editingFormula, fastTrickNote: e.target.value })}
                    placeholder="Lưu ý tránh bẫy mất 0,25đ"
                  />
                  <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                    <button type="button" className="secondary" onClick={() => setEditingFormula(null)}>
                      Đóng
                    </button>
                    <button type="button" className="primary" disabled={saving} onClick={() => void handleSaveFormulaCard()}>
                      ✓ Lưu Thẻ Công thức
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
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <strong style={{ fontSize: 13 }}>
                      #{fc.topicNumber} · {fc.title} <small style={{ color: "#64748b" }}>({fc.topicCode})</small>
                    </strong>
                    <div style={{ fontSize: 11.5, color: "#64748b" }}>
                      {(fc.formulasTex ?? []).length} dòng công thức · {fc.gradeScope}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button type="button" className="secondary" onClick={() => setEditingFormula(fc)} style={{ fontSize: 12 }}>
                      ✏️ Sửa công thức
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => void handleDeleteFormulaCard(fc.topicCode, fc.title)}
                      style={{ fontSize: 12, color: "#dc2626" }}
                    >
                      Xóa
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </details>
        </div>
      ) : null}
      {inlinePreviewVideoUrl ? (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9800,
            background: "rgba(15,23,42,0.76)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
          onClick={() => setInlinePreviewVideoUrl(null)}
        >
          <div
            style={{
              width: "min(760px, 100%)",
              background: "#0f172a",
              borderRadius: 16,
              padding: 14,
              color: "#ffffff",
              display: "grid",
              gap: 10,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 14 }}>🎬 Xem thử trực tiếp Video bài giảng</strong>
              <button type="button" className="secondary" onClick={() => setInlinePreviewVideoUrl(null)}>
                Đóng ✕
              </button>
            </div>
            <video
              src={inlinePreviewVideoUrl}
              controls
              autoPlay
              playsInline
              style={{ width: "100%", maxHeight: "72dvh", borderRadius: 10, background: "#000" }}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ============================================================================
// 2. TRẠM HỌC VIÊN · CẤP QUYỀN · STORE-SAFE · % ƯU ĐÃI & HỘP THƯ BÁO LỖI HỢP NHẤT
// ============================================================================
export function AdminTab8RosterAndErrorInboxV4({ courses }: { courses: Array<{ id: number; title: string; priceVnd?: number }> }) {
  const [filterCourseId, setFilterCourseId] = useState<number>(0);
  const [onlyLateGte3, setOnlyLateGte3] = useState(false);
  const [data, setData] = useState<any>(null);
  const [payCfg, setPayCfg] = useState<{ storeSafeMode: boolean; returningStudentDiscountPct: number }>({
    storeSafeMode: false,
    returningStudentDiscountPct: 15,
  });
  const [discountInput, setDiscountInput] = useState<number>(15);
  const [quickFixReport, setQuickFixReport] = useState<any | null>(null);

  // Cấp quyền nhanh theo Email
  const [grantEmail, setGrantEmail] = useState("");
  const [grantName, setGrantName] = useState("");
  const [grantCourseId, setGrantCourseId] = useState<number>(() => courses.find((c) => Number(c.priceVnd ?? 1) > 0)?.id ?? courses[0]?.id ?? 0);
  const [busyGrant, setBusyGrant] = useState(false);

  const loadAll = async () => {
    try {
      const [inboxRes, payRes] = await Promise.all([
        adminV4Fetch(`v4-roster-inbox?courseId=${filterCourseId}&onlyLateGte3=${onlyLateGte3 ? "1" : "0"}`),
        adminV4Fetch("v4-payment-mode"),
      ]);
      setData(inboxRes);
      if (payRes) {
        setPayCfg(payRes);
        setDiscountInput(Number(payRes.returningStudentDiscountPct ?? 15));
      }
    } catch (err: any) {
      toast.fromError(err, "Không tải được danh sách học viên & hộp thư báo lỗi");
    }
  };

  useEffect(() => {
    void loadAll();
  }, [filterCourseId, onlyLateGte3]);

  const handleSavePaymentConfig = async (nextSafe: boolean, nextDiscountPct: number) => {
    try {
      const clampedPct = Math.min(80, Math.max(0, Math.round(nextDiscountPct)));
      const saved = await adminV4Fetch("v4-payment-mode", {
        method: "POST",
        body: JSON.stringify({ storeSafeMode: nextSafe, returningStudentDiscountPct: clampedPct }),
      });
      setPayCfg(saved);
      setDiscountInput(Number(saved.returningStudentDiscountPct ?? clampedPct));
      toast.success("Đã lưu cấu hình Chế độ Thanh toán & Ưu đãi học viên cũ đồng bộ toàn hệ thống!");
    } catch (err: any) {
      toast.fromError(err, "Không lưu được cấu hình thanh toán");
    }
  };

  const handleQuickGrantByEmail = async () => {
    if (!grantEmail.trim() || !grantCourseId || busyGrant) return;
    setBusyGrant(true);
    try {
      await adminV4Fetch("v4-manage-student", {
        method: "POST",
        body: JSON.stringify({
          action: "grant",
          email: grantEmail.trim(),
          studentName: grantName.trim(),
          courseId: grantCourseId,
        }),
      });
      toast.success(`Đã mở khóa học #${grantCourseId} cho ${grantEmail.trim()}!`);
      setGrantEmail("");
      setGrantName("");
      await loadAll();
    } catch (err: any) {
      toast.fromError(err, "Không cấp quyền được");
    } finally {
      setBusyGrant(false);
    }
  };

  const handleStudentRowAction = async (
    action: "revoke" | "toggle_chuyen_de" | "reset_progress",
    st: any,
  ) => {
    if (action === "revoke" && !window.confirm(`Thu hồi quyền truy cập khóa "${st.courseTitle}" của ${st.studentName}?`)) {
      return;
    }
    if (action === "reset_progress" && !window.confirm(`Đặt lại tiến độ bài học khóa "${st.courseTitle}" cho ${st.studentName}?`)) {
      return;
    }
    try {
      await adminV4Fetch("v4-manage-student", {
        method: "POST",
        body: JSON.stringify({
          action,
          studentId: st.studentId,
          courseId: st.courseId,
          includeChuyenDe: action === "toggle_chuyen_de" ? !st.includeChuyenDe : undefined,
        }),
      });
      toast.success("Đã cập nhật trạng thái học viên!");
      await loadAll();
    } catch (err: any) {
      toast.fromError(err, "Không cập nhật được học viên");
    }
  };

  const handleResolveError = async (rep: any, status: "fixed" | "dismissed") => {
    try {
      const isEditingThis = quickFixReport?.id === rep.id && quickFixReport?.sourceTable === rep.sourceTable;
      await adminV4Fetch("v4-resolve-error", {
        method: "POST",
        body: JSON.stringify({
          reportId: rep.id,
          sourceTable: rep.sourceTable ?? "v4",
          status,
          updatedPromptTex: isEditingThis ? quickFixReport.updatedPromptTex : undefined,
          updatedOptions: isEditingThis && quickFixReport.hasOptions ? quickFixReport.updatedOptions : undefined,
          updatedAnswerTex: isEditingThis ? quickFixReport.updatedAnswerTex : undefined,
          updatedExplanationTex: isEditingThis ? quickFixReport.updatedExplanationTex : undefined,
          updatedVideoUrl: isEditingThis ? quickFixReport.updatedVideoUrl : undefined,
          adminReply:
            isEditingThis && quickFixReport.adminReply?.trim()
              ? quickFixReport.adminReply.trim()
              : status === "fixed"
                ? "Thầy đã kiểm tra và cập nhật chuẩn đáp án/lời giải. Cảm ơn em!"
                : "Đề và đáp án câu này đã chuẩn xác theo SGK Kết nối tri thức.",
        }),
      });
      toast.success(
        status === "fixed"
          ? "Đã cập nhật đồng bộ câu hỏi (Ngân hàng + Đề + Bài học) & đóng báo lỗi!"
          : "Đã phản hồi và đóng báo lỗi!",
      );
      setQuickFixReport(null);
      await loadAll();
    } catch (err: any) {
      toast.fromError(err, "Không xử lý được báo lỗi");
    }
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {/* Công tắc Store-Safe & % Giảm giá Học viên cũ */}
      <section
        style={{
          padding: 14,
          borderRadius: 14,
          border: "1.5px solid #cbd5e1",
          background: "#f8fafc",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div style={{ flex: "1 1 300px" }}>
          <strong style={{ fontSize: 14 }}>
            💳 Chế độ Thanh toán Đa nền tảng (App Store / CH Play) &amp; Ưu đãi Học viên cũ
          </strong>
          <div style={{ fontSize: 12.5, color: "#475569" }}>
            Đồng bộ tự động mức giảm giá học viên cũ từ Vùng 2 Sảnh `Trên lớp` vào tới tận bảng nâng cấp trong Phòng học Focus Mode.
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 800 }}>
            <span>Ưu đãi HV cũ (%):</span>
            <input
              type="number"
              min={0}
              max={80}
              value={discountInput}
              onChange={(e) => setDiscountInput(Number(e.target.value))}
              style={{ width: 68, fontWeight: 800, textAlign: "center" }}
            />
            <button
              type="button"
              className="secondary"
              style={{ fontSize: 12, padding: "5px 9px" }}
              onClick={() => void handleSavePaymentConfig(payCfg.storeSafeMode, discountInput)}
            >
              Lưu %
            </button>
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 800, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={payCfg.storeSafeMode}
              onChange={(e) => void handleSavePaymentConfig(e.target.checked, discountInput)}
            />
            <span>{payCfg.storeSafeMode ? "Đang bật Store-Safe (Ẩn QR App)" : "Đang mở VietQR trực tiếp"}</span>
          </label>
        </div>
      </section>

      {/* HỘP THƯ HỢP NHẤT: BÁO LỖI CÂU HỎI TỪ PHÒNG HỌC + GÓP Ý TOÀN HỆ THỐNG */}
      <section style={{ padding: 14, borderRadius: 14, border: "1.5px solid #fca5a5", background: "#fff1f2", display: "grid", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <strong style={{ fontSize: 14.5, color: "#991b1b" }}>
            ⚑ Hộp thư Góp ý &amp; Báo lỗi Đề / Đáp án Hợp nhất ({data?.openReportCount ?? 0} mục đang chờ xử lý)
          </strong>
          <button type="button" className="secondary" onClick={() => void loadAll()} style={{ fontSize: 12 }}>
            ↻ Làm mới hộp thư
          </button>
        </div>

        {(data?.reports ?? []).length === 0 ? (
          <div style={{ fontSize: 13, color: "#475569" }}>Hiện không có báo lỗi câu hỏi hay góp ý nào tồn đọng.</div>
        ) : (
          <div style={{ display: "grid", gap: 8, maxHeight: 420, overflowY: "auto" }}>
            {(data?.reports ?? []).slice(0, 30).map((rep: any) => {
              const isEditingThis = quickFixReport?.id === rep.id && quickFixReport?.sourceTable === rep.sourceTable;
              return (
                <div
                  key={`${rep.sourceTable}-${rep.id}`}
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
                      [{rep.status === "open" ? "CHỜ XỬ LÝ" : "ĐÃ XỬ LÝ"}] ·{" "}
                      {rep.sourceTable === "feedback" ? "📩 Góp ý/Báo lỗi" : "⚑ Phòng Focus Mode"} ·{" "}
                      {rep.courseId ? `Khóa #${rep.courseId} · ` : ""}
                      {rep.questionCode || (rep.questionId ? `Câu #${rep.questionId}` : "Phản hồi")} ({rep.reasonCode})
                    </span>
                    <small style={{ color: "#64748b" }}>{rep.studentEmail || "Học sinh"}</small>
                  </div>
                  <div style={{ fontSize: 13, color: "#0f172a" }}>
                    <b>Nội dung HS báo:</b> {rep.note}
                  </div>
                  {rep.promptSnapshotTex ? (
                    <div style={{ fontSize: 12, color: "#475569", background: "#f8fafc", padding: 8, borderRadius: 8 }}>
                      <MathText>{rep.promptSnapshotTex}</MathText>
                    </div>
                  ) : null}

                  {isEditingThis ? (
                    <div style={{ display: "grid", gap: 8, padding: 10, background: "#f0fdf4", borderRadius: 8, border: "1px solid #86efac" }}>
                      <b style={{ fontSize: 12.5, color: "#065f46" }}>
                        ✏️ Sửa trực tiếp 1 chạm (Tự động cập nhật đồng bộ vào Ngân hàng + Đề thi + Bài học V4)
                      </b>
                      <textarea
                        rows={2}
                        value={quickFixReport.updatedPromptTex}
                        onChange={(e) => setQuickFixReport({ ...quickFixReport, updatedPromptTex: e.target.value })}
                        placeholder="Đề bài TeX..."
                      />
                      {quickFixReport.hasOptions ? (
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 6 }}>
                          {[0, 1, 2, 3].map((oIdx) => (
                            <input
                              key={oIdx}
                              value={quickFixReport.updatedOptions[oIdx] ?? ""}
                              onChange={(e) => {
                                const nextOpts = [...quickFixReport.updatedOptions];
                                nextOpts[oIdx] = e.target.value;
                                setQuickFixReport({ ...quickFixReport, updatedOptions: nextOpts });
                              }}
                              placeholder={`Phương án ${String.fromCharCode(65 + oIdx)}`}
                            />
                          ))}
                        </div>
                      ) : null}
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                        <input
                          value={quickFixReport.updatedAnswerTex}
                          onChange={(e) => setQuickFixReport({ ...quickFixReport, updatedAnswerTex: e.target.value })}
                          placeholder="Đáp án đúng (VD: A | Đ,Đ,S,Đ | 0,41)"
                        />
                        <input
                          value={quickFixReport.updatedVideoUrl}
                          onChange={(e) => setQuickFixReport({ ...quickFixReport, updatedVideoUrl: e.target.value })}
                          placeholder="Link Video chữa câu hỏi (tùy chọn)"
                        />
                      </div>
                      <textarea
                        rows={2}
                        value={quickFixReport.updatedExplanationTex}
                        onChange={(e) => setQuickFixReport({ ...quickFixReport, updatedExplanationTex: e.target.value })}
                        placeholder="Lời giải chi tiết TeX..."
                      />
                      <input
                        value={quickFixReport.adminReply}
                        onChange={(e) => setQuickFixReport({ ...quickFixReport, adminReply: e.target.value })}
                        placeholder="Lời nhắn phản hồi cho học sinh..."
                      />
                      <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                        <button type="button" className="secondary" onClick={() => setQuickFixReport(null)}>
                          Hủy
                        </button>
                        <button type="button" className="primary" onClick={() => void handleResolveError(rep, "fixed")}>
                          ✓ Lưu đồng bộ &amp; Đóng báo lỗi
                        </button>
                      </div>
                    </div>
                  ) : rep.status === "open" ? (
                    <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", flexWrap: "wrap" }}>
                      {rep.questionId > 0 ? (
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => {
                            const lq = rep.liveQuestion;
                            const hasOptions =
                              lq?.questionType === "multiple_choice" ||
                              lq?.questionType === "true_false" ||
                              (Array.isArray(lq?.options) && lq.options.length > 0);
                            setQuickFixReport({
                              id: rep.id,
                              sourceTable: rep.sourceTable ?? "v4",
                              hasOptions,
                              updatedPromptTex: lq?.promptTex ?? rep.promptSnapshotTex ?? "",
                              updatedOptions: [0, 1, 2, 3].map((i) => String(lq?.options?.[i] ?? "")),
                              updatedAnswerTex: lq?.answerTex ?? "",
                              updatedExplanationTex: lq?.explanationTex ?? "",
                              updatedVideoUrl: lq?.videoUrl ?? "",
                              adminReply: "Thầy đã kiểm tra và cập nhật chuẩn đáp án/lời giải. Cảm ơn em!",
                            });
                          }}
                          style={{ fontSize: 12 }}
                        >
                          ✏️ Sửa ngay đề / 4 phương án / đáp án / video
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="primary"
                        onClick={() => void handleResolveError(rep, "fixed")}
                        style={{ fontSize: 12 }}
                      >
                        ✓ Đánh dấu Đã xử lý
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => void handleResolveError(rep, "dismissed")}
                        style={{ fontSize: 12 }}
                      >
                        Đề đã chuẩn (Đóng)
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* DANH SÁCH HỌC VIÊN ĐỐI XỨNG 1–1 + CẤP QUYỀN NHANH + LỌC TRỄ >= 3 BUỔI */}
      <section style={{ padding: 14, borderRadius: 14, border: "1.5px solid #cbd5e1", background: "#ffffff", display: "grid", gap: 12 }}>
        {/* Thanh Cấp quyền nhanh 1 chạm theo Email */}
        <div style={{ padding: 10, borderRadius: 10, background: "#f0fdf4", border: "1px solid #bbf7d0", display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <b style={{ fontSize: 12.5, color: "#065f46" }}>⚡ Cấp quyền mở khóa 1 chạm:</b>
          <input
            value={grantEmail}
            onChange={(e) => setGrantEmail(e.target.value)}
            placeholder="Email học sinh *"
            style={{ flex: "1 1 180px" }}
          />
          <input
            value={grantName}
            onChange={(e) => setGrantName(e.target.value)}
            placeholder="Họ tên (tùy chọn)"
            style={{ flex: "0 1 150px" }}
          />
          <select
            value={grantCourseId}
            onChange={(e) => setGrantCourseId(Number(e.target.value))}
            style={{ flex: "1 1 220px" }}
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                #{c.id} · {c.title}
              </option>
            ))}
          </select>
          <button type="button" className="primary" disabled={busyGrant || !grantEmail.trim()} onClick={() => void handleQuickGrantByEmail()}>
            {busyGrant ? "Đang mở..." : "+ Mở khóa ngay"}
          </button>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <strong style={{ fontSize: 14.5 }}>
            👩‍🎓 Danh sách Học viên &amp; Tiến độ ({data?.roster?.length ?? 0} ghi danh · {data?.criticalLateStudentCount ?? 0} em trễ &ge; 3 buổi)
          </strong>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <select
              value={filterCourseId}
              onChange={(e) => setFilterCourseId(Number(e.target.value))}
              style={{ padding: "6px 10px", borderRadius: 8 }}
            >
              <option value={0}>Tất cả khóa học</option>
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
                  <th style={{ padding: 8, borderBottom: "1px solid #e2e8f0" }}>Chuyên đề SCĐ</th>
                  <th style={{ padding: 8, borderBottom: "1px solid #e2e8f0" }}>Tiến độ buổi</th>
                  <th style={{ padding: 8, borderBottom: "1px solid #e2e8f0" }}>Nhịp 3 buổi/tuần</th>
                  <th style={{ padding: 8, borderBottom: "1px solid #e2e8f0", textAlign: "right" }}>Thao tác 1–1</th>
                </tr>
              </thead>
              <tbody>
                {(data?.roster ?? []).map((st: any, idx: number) => (
                  <tr key={`${st.studentId}-${st.courseId}-${idx}`} style={{ borderBottom: "1px solid #f1f5f9" }}>
                    <td style={{ padding: 8 }}>
                      <b>{st.studentName}</b>
                      <div style={{ color: "#64748b", fontSize: 11.5 }}>{st.studentEmail}</div>
                      {st.diagnosticSummary?.hasDiagnostic ? (
                        <div style={{ fontSize: 11, fontWeight: 800, color: "#059669", marginTop: 2 }}>
                          📈 Test: {st.diagnosticSummary.baselineScore10}đ ➔ {st.diagnosticSummary.currentScore10}đ
                        </div>
                      ) : null}
                      {st.leaveStatus?.isPaused ? (
                        <div style={{ fontSize: 11, fontWeight: 800, color: "#1d4ed8", marginTop: 2 }}>
                          ⏸ Đang bảo lưu ({st.leaveStatus.requestedDays} ngày)
                        </div>
                      ) : null}
                    </td>
                    <td style={{ padding: 8 }}>{st.courseTitle}</td>
                    <td style={{ padding: 8 }}>
                      <button
                        type="button"
                        className="secondary"
                        style={{ fontSize: 11.5, padding: "3px 8px" }}
                        onClick={() => void handleStudentRowAction("toggle_chuyen_de", st)}
                        title="Bấm để bật/tắt tính % Chuyên đề trường cho học sinh này"
                      >
                        {st.includeChuyenDe ? "✓ Có học SCĐ" : "Đã tắt SCĐ"}
                      </button>
                    </td>
                    <td style={{ padding: 8, fontWeight: 700 }}>
                      {st.completedSessions} / {st.expectedSessions} buổi
                    </td>
                    <td style={{ padding: 8 }}>
                      {st.isLateCritical ? (
                        <span style={{ color: "#dc2626", fontWeight: 800 }}>
                          ⚠ Trễ {st.missedSessions} buổi
                        </span>
                      ) : st.missedSessions > 0 ? (
                        <span style={{ color: "#d97706", fontWeight: 700 }}>Chậm {st.missedSessions} buổi</span>
                      ) : (
                        <span style={{ color: "#059669", fontWeight: 700 }}>✓ Đúng tiến độ</span>
                      )}
                    </td>
                    <td style={{ padding: 8, textAlign: "right", whiteSpace: "nowrap" }}>
                      <button
                        type="button"
                        className="secondary"
                        style={{ fontSize: 11.5, padding: "3px 8px", marginRight: 6, color: "#1d4ed8" }}
                        onClick={async () => {
                          try {
                            const isPaused = Boolean(st.leaveStatus?.isPaused);
                            await adminV4Fetch("v5-student-leave", {
                              method: "POST",
                              body: JSON.stringify({
                                action: isPaused ? "resume" : "pause",
                                courseId: st.courseId,
                                studentId: st.studentId,
                                email: st.studentEmail,
                                days: 15,
                              }),
                            });
                            toast.success(
                              isPaused
                                ? `Đã mở học lại & cộng bù hạn cho ${st.studentName}!`
                                : `Đã bật bảo lưu 15 ngày cho ${st.studentName}!`,
                            );
                            await loadAll();
                          } catch (err: any) {
                            toast.fromError(err, "Chưa đổi được trạng thái bảo lưu");
                          }
                        }}
                      >
                        {st.leaveStatus?.isPaused ? "▶ Mở lại" : "⏸ Bảo lưu 15d"}
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        style={{ fontSize: 11.5, padding: "3px 8px", marginRight: 6 }}
                        onClick={() => void handleStudentRowAction("reset_progress", st)}
                      >
                        ↺ Reset bài
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        style={{ fontSize: 11.5, padding: "3px 8px", color: "#dc2626" }}
                        onClick={() => void handleStudentRowAction("revoke", st)}
                      >
                        Thu hồi
                      </button>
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
