import { CourseDiagnosticModalV5 } from "./ClassroomV5AdaptiveComponents";
import { shouldShowInAppBackButton } from "./nativeApp";
// Hệ thống Giao diện Phòng học Focus Mode V4.0, Ngăn kéo Sổ tay Công thức 48 trang,
// Tự luận 3 Chốt Bước 0đ API (Sinh Song sinh Đổi số 1–1 theo Seed), Nút Báo đề/đáp án sai
// và Sảnh Trên lớp 2 Vùng (Mở cho cả học sinh mới 0 khóa lẫn học sinh đã mua >= 1 khóa).

import React, { useEffect, useState } from "react";
import { MathText } from "./MathText";
import { CasioOpenButton, openCasioDrawer } from "./CasioDrawer";

async function callV4Rpc(action: string, args: Record<string, any>): Promise<any> {
  const res = await fetch("/actions", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
    body: JSON.stringify({ action, args }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.error) {
    throw new Error(json?.error?.message || json?.error || `Không gọi được ${action}`);
  }
  return json?.data !== undefined ? json.data : json;
}

const fmtVnd = (n: number) => `${Math.max(0, Math.round(n)).toLocaleString("vi-VN")}đ`;

// ============================================================================
// 1. THANH ĐỈNH 48PX FOCUS MODE + 1 NÚT VIỆC CẦN LÀM TIẾP THEO + CÔNG TẮC CHUYÊN ĐỀ
// ============================================================================
function splitCompoundFormulaTexForDrawer(rawTex: string): string[] {
  const clean = String(rawTex ?? "").trim();
  if (!clean) return [];
  const parts = clean
    .split(/;\s*\\q?quad\s*/g)
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length > 1 ? parts : [clean];
}

function TwoLineMenuIconSvg({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <line x1="4" y1="8.5" x2="20" y2="8.5" />
      <line x1="4" y1="15.5" x2="20" y2="15.5" />
    </svg>
  );
}

export function FocusModeTopBarV4({
  courseTitle,
  lessonTitle,
  activeStep,
  masteryPct = 0,
  lessonCompleted = false,
  onToggleSyllabus,
  onOpenFormulaDrawer,
  onExitFocusMode,
  onRequestUnlockCourse,
  onOpenExamSlotsView,
  isFreeTrialFirstLesson,
  tripwireWalletCreditVnd,
}: {
  courseTitle: string;
  lessonTitle: string;
  activeStep: 1 | 2 | 3 | 4;
  nextActionLabel?: string;
  onTriggerNextAction?: () => void;
  syllabusOpen?: boolean;
  masteryPct?: number;
  lessonCompleted?: boolean;
  onToggleSyllabus: () => void;
  onOpenFormulaDrawer: () => void;
  onExitFocusMode?: () => void;
  onRequestUnlockCourse?: () => void;
  onOpenExamSlotsView?: () => void;
  isFreeTrialFirstLesson?: boolean;
  tripwireWalletCreditVnd?: number;
  v4Data?: any;
  courseId?: number;
  accessCode?: string;
  sessionToken?: string;
  onChuyenDeToggled?: (nextPayload: any) => void;
}) {
  return (
    <header
      aria-label="Thanh điều hướng Phòng học Focus Mode V4.2"
      style={{
        height: 46,
        minHeight: 46,
        maxHeight: 46,
        padding: "0 10px",
        borderRadius: 13,
        background: "#0f241d",
        color: "#f8fafc",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
        flexWrap: "nowrap",
        boxSizing: "border-box",
        boxShadow: "0 4px 14px rgba(15, 36, 29, 0.16)",
      }}
    >
      {/* TRÁI: Trên trình duyệt Web thống nhất dùng nút Quay lại (<) của hệ thống/trình duyệt; chỉ hiện nút nội bộ khi chạy App/PWA không thanh trình duyệt */}
      {onExitFocusMode && (shouldShowInAppBackButton() || (typeof window !== "undefined" && window.history.length <= 2)) ? (
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
        {(
          <button
            type="button"
            onClick={onExitFocusMode}
            style={{
              height: 32,
              background: "rgba(255,255,255,0.11)",
              color: "#f8fafc",
              border: "1px solid rgba(255,255,255,0.2)",
              borderRadius: 9,
              padding: "0 10px",
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
              whiteSpace: "nowrap",
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            ← Sảnh
          </button>
        )}
      </div>
      ) : null}

      {/* GIỮA: Tên bài học 1 dòng gọn — bấm mở nhanh Menu chọn bài */}
      <button
        type="button"
        onClick={onToggleSyllabus}
        title={`${courseTitle} · ${lessonTitle} (Bấm để mở mục lục & cài đặt phòng học)`}
        style={{
          flex: "1 1 auto",
          minWidth: 0,
          background: "transparent",
          border: "none",
          color: "#f8fafc",
          padding: "4px 6px",
          cursor: "pointer",
          textAlign: "left",
          display: "flex",
          alignItems: "center",
          gap: 6,
          overflow: "hidden",
        }}
      >
        <span
          style={{
            fontSize: 11,
            fontWeight: 800,
            color: "#a7f3d0",
            background: "rgba(16,185,129,0.2)",
            padding: "2px 7px",
            borderRadius: 999,
            whiteSpace: "nowrap",
            flexShrink: 0,
          }}
        >
          B{activeStep}/4
        </span>
        <span
          style={{
            fontSize: 13,
            fontWeight: 800,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {lessonTitle || courseTitle}
        </span>
      </button>

      {/* PHẢI: Casio nhanh + Nút Menu Hai Gạch (=) góc trên phải */}
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
        {isFreeTrialFirstLesson && onRequestUnlockCourse ? (
          <button
            type="button"
            onClick={onRequestUnlockCourse}
            style={{
              height: 32,
              background: "#fef3c7",
              color: "#92400e",
              border: "1px solid #fcd34d",
              borderRadius: 9,
              padding: "0 9px",
              fontSize: 11.5,
              fontWeight: 800,
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            🔓 Mở khóa
          </button>
        ) : null}
        {onOpenExamSlotsView ? (
          <button
            type="button"
            onClick={onOpenExamSlotsView}
            style={{
              height: 32,
              background: "rgba(16,185,129,0.2)",
              color: "#a7f3d0",
              border: "1px solid rgba(110,231,183,0.35)",
              borderRadius: 9,
              padding: "0 9px",
              fontSize: 11.5,
              fontWeight: 800,
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            📝 Phòng đề
          </button>
        ) : null}
        <button
          type="button"
          className="lsp-hide-on-phone"
          onClick={onOpenFormulaDrawer}
          style={{
            height: 32,
            background: "#ecfdf5",
            color: "#065f46",
            border: "1px solid #6ee7b7",
            borderRadius: 9,
            padding: "0 10px",
            fontSize: 12,
            fontWeight: 800,
            cursor: "pointer",
            whiteSpace: "nowrap",
          }}
        >
          📐 Sổ tay
        </button>
        {tripwireWalletCreditVnd && tripwireWalletCreditVnd > 0 ? (
          <span
            className="lsp-hide-on-phone"
            style={{
              background: "#fef3c7",
              color: "#92400e",
              borderRadius: 999,
              padding: "3px 8px",
              fontSize: 11,
              fontWeight: 800,
              whiteSpace: "nowrap",
            }}
          >
            Ví -{fmtVnd(tripwireWalletCreditVnd)}
          </span>
        ) : null}
        <CasioOpenButton compact label="Casio" />
        <button
          type="button"
          onClick={onToggleSyllabus}
          aria-label="Mở menu điều khiển và mục lục bài học"
          title="Mục lục bài học, Sổ tay công thức & Tùy chọn phòng học"
          style={{
            width: 36,
            height: 34,
            borderRadius: 10,
            background: "rgba(255,255,255,0.14)",
            color: "#ffffff",
            border: "1px solid rgba(255,255,255,0.28)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            position: "relative",
            flexShrink: 0,
          }}
        >
          <TwoLineMenuIconSvg size={18} />
          <span
            aria-hidden="true"
            style={{
              position: "absolute",
              top: 4,
              right: 4,
              width: 6,
              height: 6,
              borderRadius: 999,
              background: lessonCompleted ? "#10b981" : masteryPct > 0 ? "#fbbf24" : "#6ee7b7",
            }}
          />
        </button>
      </div>
    </header>
  );
}

// ============================================================================
// 1B. NGĂN TRƯỢT ĐIỀU KHIỂN PHÒNG HỌC ("=" MENU GÓC TRÊN PHẢI — GỌN SẠCH TRÊN ĐIỆN THOẠI)
// ============================================================================
export function FocusControlDrawerV4({
  open,
  onClose,
  meta,
  tier,
  enrolledTier: _enrolledTier,
  onSelectTier,
  masteryPct,
  lessonCompleted,
  hasAttemptedLesson,
  groupedSyllabus,
  totalLessons,
  completedLessons,
  activeLessonId,
  onSelectLesson,
  onOpenFormulaDrawer,
  onOpenOnePagePdf,
  hasOnePagePdf: _hasOnePagePdf,
  onOpenCasioInline,
  desktopPinnedSyllabus,
  onToggleDesktopPin,
  isFreeTrialFirstLesson,
  onRequestUnlockCourse,
  onOpenExamSlotsView,
  v4Data,
  courseId,
  accessCode,
  sessionToken,
  onChuyenDeToggled,
}: {
  open: boolean;
  onClose: () => void;
  meta: any;
  tier: "sgk" | "sbt";
  enrolledTier?: string;
  onSelectTier: (t: "sgk" | "sbt") => void;
  masteryPct: number;
  lessonCompleted: boolean;
  hasAttemptedLesson: boolean;
  groupedSyllabus: Array<{ chapterTitle: string; lessons: any[] }>;
  totalLessons: number;
  completedLessons: number;
  activeLessonId?: number;
  onSelectLesson: (lessonId: number) => void;
  onOpenFormulaDrawer: () => void;
  onOpenOnePagePdf?: () => void;
  hasOnePagePdf?: boolean;
  onOpenCasioInline?: () => void;
  desktopPinnedSyllabus?: boolean;
  onToggleDesktopPin?: () => void;
  isFreeTrialFirstLesson?: boolean;
  onRequestUnlockCourse?: () => void;
  onOpenExamSlotsView?: () => void;
  v4Data?: any;
  courseId: number;
  accessCode?: string;
  sessionToken?: string;
  onChuyenDeToggled?: (nextPayload: any) => void;
}) {
  const [togglingCd, setTogglingCd] = useState(false);
  const [expandedChapters, setExpandedChapters] = useState<Record<number, boolean>>({});

  useEffect(() => {
    if (!open) return;
    const init: Record<number, boolean> = {};
    groupedSyllabus.forEach((grp, idx) => {
      if (grp.lessons.some((l: any) => Number(l.lessonId) === Number(activeLessonId))) {
        init[idx] = true;
      }
    });
    if (Object.keys(init).length === 0) init[0] = true;
    setExpandedChapters(init);
  }, [open, activeLessonId, groupedSyllabus.length]);

  if (!open) return null;

  const handleToggleChuyenDe = async () => {
    if (!v4Data || togglingCd) return;
    setTogglingCd(true);
    try {
      const updated = await callV4Rpc("toggleCourseChuyenDeV4", {
        courseId,
        includeChuyenDe: !v4Data.includeChuyenDe,
        accessCode,
        sessionToken,
      });
      onChuyenDeToggled?.(updated);
    } catch {
      // ignore
    } finally {
      setTogglingCd(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ngăn điều khiển và mục lục phòng học"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1320,
        background: "rgba(15, 23, 42, 0.52)",
        display: "flex",
        justifyContent: "flex-end",
      }}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(400px, 92vw)",
          height: "100%",
          background: "#ffffff",
          color: "#0f172a",
          display: "flex",
          flexDirection: "column",
          boxShadow: "-14px 0 38px rgba(15, 23, 42, 0.28)",
        }}
      >
        {/* ĐẦU NGĂN KÉO */}
        <div
          style={{
            padding: "14px 16px",
            background: "#0f241d",
            color: "#f8fafc",
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11.5, color: "#a7f3d0", fontWeight: 700 }}>
              {meta?.gradeLabel}
              {meta?.chapterTitle ? ` · ${meta.chapterTitle.replace(/\$|\\/g, "")}` : ""}
              {meta?.sgkPages ? ` · SGK tr.${meta.sgkPages}` : ""}
            </div>
            <strong style={{ display: "block", fontSize: 14.5, lineHeight: 1.35, marginTop: 2 }}>
              {meta?.displayTitle || meta?.title || "Điều khiển phòng học"}
            </strong>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: "rgba(255,255,255,0.14)",
              color: "#fff",
              border: "1px solid rgba(255,255,255,0.24)",
              borderRadius: 9,
              padding: "5px 10px",
              fontSize: 12.5,
              fontWeight: 800,
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            ✕ Đóng
          </button>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "14px 15px 24px", display: "grid", gap: 14, alignContent: "start" }}>
          {/* KHU 1: ĐỘ VỮNG BÀI HỌC & MỞ KHÓA */}
          <div
            style={{
              padding: "11px 13px",
              borderRadius: 12,
              background: lessonCompleted ? "#ecfdf5" : "#f8fafc",
              border: `1px solid ${lessonCompleted ? "#6ee7b7" : "#e2e8f0"}`,
              display: "grid",
              gap: 7,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12.5, fontWeight: 800 }}>
              <span style={{ color: lessonCompleted ? "#047857" : "#1e293b" }}>
                {lessonCompleted
                  ? `✓ Đã đạt chuẩn qua bài (${masteryPct}%)`
                  : !hasAttemptedLesson
                    ? "Tiến độ bài này: Chưa làm bài"
                    : `Độ vững bài này: ${masteryPct}%`}
              </span>
              <small style={{ color: "#64748b" }}>Mục tiêu &ge; 70%</small>
            </div>
            <div style={{ height: 7, borderRadius: 999, background: "#e2e8f0", overflow: "hidden" }}>
              <div
                style={{
                  height: "100%",
                  width: `${hasAttemptedLesson ? Math.min(100, masteryPct) : 0}%`,
                  background: lessonCompleted ? "#059669" : "#0b6b4f",
                  borderRadius: 999,
                }}
              />
            </div>
            {isFreeTrialFirstLesson && onRequestUnlockCourse ? (
              <button
                type="button"
                className="primary"
                onClick={() => {
                  onClose();
                  onRequestUnlockCourse();
                }}
                style={{ marginTop: 4, width: "100%", justifyContent: "center", fontSize: 13 }}
              >
                🔓 Mở trọn khóa học này
              </button>
            ) : null}
            {onOpenExamSlotsView ? (
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  onClose();
                  onOpenExamSlotsView();
                }}
                style={{ marginTop: 2, width: "100%", justifyContent: "center", fontSize: 12.5, fontWeight: 800 }}
              >
                📝 Chuyển sang Phòng 20 Đề thực chiến / Đổi mục tiêu Vé
              </button>
            ) : null}
          </div>

          {/* KHU 2: CÔNG CỤ TRA CỨU NHANH */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFormulaDrawer();
              }}
              style={{
                padding: "10px 11px",
                borderRadius: 12,
                background: "#ecfdf5",
                border: "1px solid #6ee7b7",
                color: "#065f46",
                fontWeight: 800,
                fontSize: 12.5,
                cursor: "pointer",
                textAlign: "left",
              }}
            >
              📐 Sổ tay Công thức
              <span style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#047857", marginTop: 2 }}>
                Tra nhanh 12 chủ đề
              </span>
            </button>

            {onOpenOnePagePdf ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenOnePagePdf();
                }}
                style={{
                  padding: "10px 11px",
                  borderRadius: 12,
                  background: "#eff6ff",
                  border: "1px solid #bfdbfe",
                  color: "#1e40af",
                  fontWeight: 800,
                  fontSize: 12.5,
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                📄 Phiếu Tóm Tắt A4
                <span style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#2563eb", marginTop: 2 }}>
                  In / xem 1 trang
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  if (onOpenCasioInline) onOpenCasioInline();
                  else openCasioDrawer();
                }}
                style={{
                  padding: "10px 11px",
                  borderRadius: 12,
                  background: "#f8fafc",
                  border: "1px solid #cbd5e1",
                  color: "#0f172a",
                  fontWeight: 800,
                  fontSize: 12.5,
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                🖩 Bàn máy Casio
                <span style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#475569", marginTop: 2 }}>
                  fx-580VN X &amp; fx-880
                </span>
              </button>
            )}
          </div>

          {/* KHU 3: CHUYỂN MỨC 1: CƠ BẢN / MỨC 2: THỰC CHIẾN & CÔNG TẮC CHUYÊN ĐỀ */}
          <div style={{ display: "grid", gap: 8 }}>
            <div style={{ fontSize: 11.5, fontWeight: 800, color: "#64748b", textTransform: "uppercase" }}>
              Chế độ bài tập &amp; lộ trình
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, padding: 4, borderRadius: 11, background: "#f1f5f9" }}>
              <button
                type="button"
                onClick={() => {
                  onSelectTier("sgk");
                  onClose();
                }}
                style={{
                  padding: "8px 10px",
                  borderRadius: 8,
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
                onClick={() => {
                  onSelectTier("sbt");
                  onClose();
                }}
                style={{
                  padding: "8px 10px",
                  borderRadius: 8,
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

            {v4Data?.hasElectiveChuyenDe ? (
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  padding: "9px 11px",
                  borderRadius: 10,
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  fontSize: 12.5,
                  cursor: "pointer",
                }}
              >
                <span style={{ fontWeight: 700, color: "#1e293b" }}>
                  Lớp em có học 3 Chuyên đề trên trường
                  <small style={{ display: "block", fontWeight: 500, color: "#64748b" }}>
                    Tắt sẽ không tính Chuyên đề vào % hoàn thành ({v4Data.countableLessonCount}/{v4Data.totalLessonCount} bài)
                  </small>
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(v4Data.includeChuyenDe)}
                  disabled={togglingCd}
                  onChange={() => void handleToggleChuyenDe()}
                />
              </label>
            ) : null}

            {onToggleDesktopPin ? (
              <button
                type="button"
                className="lsp-hide-on-phone secondary"
                onClick={() => {
                  onToggleDesktopPin();
                  onClose();
                }}
                style={{ fontSize: 12, justifyContent: "center" }}
              >
                {desktopPinnedSyllabus ? "Ẩn cột mục lục bên trái màn hình" : "📌 Ghim cột mục lục bên trái (Màn hình rộng)"}
              </button>
            ) : null}
          </div>

          {/* KHU 4: MỤC LỤC CHƯƠNG & BÀI HỌC TOÀN KHÓA (ACCORDION GỌN) */}
          <div style={{ display: "grid", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 11.5, fontWeight: 800, color: "#64748b", textTransform: "uppercase" }}>
                Mục lục khóa học
              </span>
              <small style={{ fontSize: 12, fontWeight: 800, color: "#0b6b4f" }}>
                {completedLessons}/{totalLessons} bài đạt
              </small>
            </div>

            {groupedSyllabus.map((grp, gIdx) => {
              const isExpanded = Boolean(expandedChapters[gIdx]);
              const doneInGrp = grp.lessons.filter((l: any) => l.lessonCompleted).length;
              return (
                <div
                  key={gIdx}
                  style={{
                    border: "1px solid #e2e8f0",
                    borderRadius: 12,
                    overflow: "hidden",
                    background: "#ffffff",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setExpandedChapters((p) => ({ ...p, [gIdx]: !isExpanded }))}
                    style={{
                      width: "100%",
                      padding: "10px 12px",
                      background: isExpanded ? "#f0fdf4" : "#f8fafc",
                      border: "none",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    <strong style={{ fontSize: 12.5, color: "#0f172a", lineHeight: 1.35 }}>
                      {typeof grp.chapterTitle === "string" && (grp.chapterTitle.includes("$") || grp.chapterTitle.includes("\\"))
                        ? <MathText>{grp.chapterTitle}</MathText>
                        : grp.chapterTitle}
                    </strong>
                    <span style={{ fontSize: 11.5, fontWeight: 800, color: "#0b6b4f", whiteSpace: "nowrap" }}>
                      {doneInGrp}/{grp.lessons.length} {isExpanded ? "▾" : "▸"}
                    </span>
                  </button>

                  {isExpanded ? (
                    <div style={{ padding: "6px 8px", display: "grid", gap: 4 }}>
                      {grp.lessons.map((les: any) => {
                        const isCur = Number(les.lessonId) === Number(activeLessonId);
                        return (
                          <button
                            key={les.lessonId}
                            type="button"
                            onClick={() => {
                              onSelectLesson(Number(les.lessonId));
                              onClose();
                            }}
                            style={{
                              width: "100%",
                              textAlign: "left",
                              display: "flex",
                              alignItems: "center",
                              gap: 9,
                              padding: "8px 10px",
                              borderRadius: 9,
                              border: `1px solid ${isCur ? "#0b6b4f" : "transparent"}`,
                              background: isCur ? "#ecfdf5" : "transparent",
                              color: "#0f172a",
                              cursor: "pointer",
                            }}
                          >
                            <span
                              style={{
                                width: 24,
                                height: 24,
                                borderRadius: 999,
                                background: les.lessonCompleted ? "#059669" : isCur ? "#0b6b4f" : "#f1f5f9",
                                color: les.lessonCompleted || isCur ? "#ffffff" : "#334155",
                                fontSize: 11.5,
                                fontWeight: 800,
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                flexShrink: 0,
                              }}
                            >
                              {les.lessonCompleted ? "✓" : String(les.orderIndex).padStart(2, "0")}
                            </span>
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ fontSize: 12.5, fontWeight: isCur ? 800 : 650, lineHeight: 1.32 }}>
                                {typeof les.title === "string" && (les.title.includes("$") || les.title.includes("\\"))
                                  ? <MathText>{les.title}</MathText>
                                  : les.title}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </aside>
    </div>
  );
}

// ============================================================================
// 2. NGĂN KÉO TRƯỢT SỔ TAY CÔNG THỨC 48 TRANG (12 CHỦ ĐỀ CHUẨN KNTT)
// ============================================================================
export function FormulaHandbookDrawerV4({
  open,
  onClose,
  contextualCards = [],
  allCards = [],
}: {
  open: boolean;
  onClose: () => void;
  contextualCards?: any[];
  allCards?: any[];
}) {
  const [mode, setMode] = useState<"context" | "all">("context");
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (open && contextualCards.length === 0 && allCards.length > 0) {
      setMode("all");
    }
  }, [open, contextualCards.length, allCards.length]);

  if (!open) return null;

  const baseList = mode === "context" && contextualCards.length > 0 ? contextualCards : allCards;
  const kw = search.trim().toLowerCase();
  const filtered = kw
    ? baseList.filter(
        (c) =>
          String(c.title ?? "").toLowerCase().includes(kw) ||
          String(c.subtitle ?? "").toLowerCase().includes(kw) ||
          JSON.stringify(c.formulasTex ?? []).toLowerCase().includes(kw),
      )
    : baseList;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ngăn kéo Sổ tay Công thức 2027"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1350,
        background: "rgba(15, 23, 42, 0.48)",
        display: "flex",
        justifyContent: "flex-end",
      }}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(520px, 94vw)",
          height: "100%",
          background: "#ffffff",
          color: "#0f172a",
          display: "flex",
          flexDirection: "column",
          boxShadow: "-12px 0 36px rgba(15, 23, 42, 0.25)",
        }}
      >
        <div
          style={{
            padding: "14px 16px",
            borderBottom: "1px solid #e2e8f0",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            background: "#f8fafc",
          }}
        >
          <div>
            <strong style={{ fontSize: 15.5, color: "#065f46" }}>
              📐 Sổ tay Công thức Toán THPT 2027 (Chuẩn KNTT)
            </strong>
            <div style={{ fontSize: 12, color: "#475569" }}>
              Tra nhanh đúng bài đang làm · Tuyệt đối không dùng cột tích lũy cf cũ
            </div>
          </div>
          <button type="button" className="secondary" onClick={onClose}>
            ✕ Đóng
          </button>
        </div>

        <div style={{ padding: "10px 16px", borderBottom: "1px solid #e2e8f0", display: "grid", gap: 8 }}>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className={mode === "context" ? "primary" : "secondary"}
              onClick={() => setMode("context")}
              style={{ flex: 1, fontSize: 12.5 }}
            >
              🎯 Công thức bài này ({contextualCards.length || allCards.slice(0, 2).length})
            </button>
            <button
              type="button"
              className={mode === "all" ? "primary" : "secondary"}
              onClick={() => setMode("all")}
              style={{ flex: 1, fontSize: 12.5 }}
            >
              📚 Đủ 12 Chủ đề ({allCards.length})
            </button>
          </div>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm nhanh: tiệm cận xiên, tứ phân vị, Bayes, Dijkstra, chỏm cầu..."
            style={{ width: "100%", padding: "8px 12px", borderRadius: 9, border: "1px solid #cbd5e1", fontSize: 16 }}
          />
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: 16, display: "grid", gap: 14, alignContent: "start" }}>
          {filtered.map((card) => (
            <article
              key={card.topicCode}
              style={{
                border: "1px solid #cbd5e1",
                borderRadius: 14,
                padding: 14,
                background: "#ffffff",
                display: "grid",
                gap: 10,
              }}
            >
              <div>
                <span
                  style={{
                    display: "inline-block",
                    fontSize: 11,
                    fontWeight: 800,
                    color: "#065f46",
                    background: "#d1fae5",
                    padding: "2px 8px",
                    borderRadius: 999,
                    marginBottom: 4,
                  }}
                >
                  {card.gradeScope}
                </span>
                <h3 style={{ margin: 0, fontSize: 14.5, color: "#0f172a" }}>{card.title}</h3>
                {card.subtitle ? <small style={{ color: "#64748b" }}>{card.subtitle}</small> : null}
              </div>

              <div style={{ display: "grid", gap: 8, minWidth: 0 }}>
                {(card.formulasTex ?? []).map((f: any, idx: number) => (
                  <div
                    key={idx}
                    style={{
                      padding: "8px 10px",
                      borderRadius: 10,
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      minWidth: 0,
                      maxWidth: "100%",
                      overflowX: "auto",
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                      {f.label}
                    </div>
                    {splitCompoundFormulaTexForDrawer(String(f.tex ?? "")).map((subTex, sIdx) => (
                      <div key={sIdx} style={{ maxWidth: "100%", overflowX: "auto" }}>
                        <MathText>{subTex.includes("$") ? subTex : `$$${subTex}$$`}</MathText>
                      </div>
                    ))}
                    {f.note ? (
                      <div style={{ fontSize: 11.5, color: "#047857", marginTop: 4 }}>💡 {f.note}</div>
                    ) : null}
                  </div>
                ))}
              </div>

              {card.casioTipTex ? (
                <div
                  style={{
                    padding: "8px 10px",
                    borderRadius: 10,
                    background: "#eff6ff",
                    border: "1px solid #bfdbfe",
                    fontSize: 12.5,
                    color: "#1e3a8a",
                  }}
                >
                  <b>🧮 Bấm nhanh Casio:</b> <MathText>{String(card.casioTipTex)}</MathText>
                </div>
              ) : null}

              {card.fastTrickNote ? (
                <div
                  style={{
                    padding: "8px 10px",
                    borderRadius: 10,
                    background: "#fffbeb",
                    border: "1px solid #fde68a",
                    fontSize: 12.5,
                    color: "#92400e",
                  }}
                >
                  <b>⚡ Mẹo tránh bẫy mất 0,25đ:</b> <MathText>{String(card.fastTrickNote)}</MathText>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      </aside>
    </div>
  );
}

// ============================================================================
// 3. KHUNG TỰ LUẬN 3 CHỐT BƯỚC 0Đ API + SINH SONG SINH ĐỔI SỐ 1–1 THEO SEED
// ============================================================================
export function ScaffoldedEssayThreeStepsCardV4({
  initialTwin,
  courseId,
  lessonId,
  accessCode,
  sessionToken,
}: {
  initialTwin: any;
  courseId: number;
  lessonId: number;
  accessCode?: string;
  sessionToken?: string;
}) {
  const [twin, setTwin] = useState<any>(initialTwin);
  const [inputs, setInputs] = useState<Record<number, string>>({ 1: "", 2: "", 3: "" });
  const [passedMap, setPassedMap] = useState<Record<number, boolean>>({ 1: false, 2: false, 3: false });
  const [hintsMap, setHintsMap] = useState<Record<number, string | null>>({ 1: null, 2: null, 3: null });
  const [feedbackMap, setFeedbackMap] = useState<Record<number, string>>({});
  const [busyStep, setBusyStep] = useState<number | null>(null);
  const [swapping, setSwapping] = useState(false);

  useEffect(() => {
    setTwin(initialTwin);
    setInputs({ 1: "", 2: "", 3: "" });
    setPassedMap({ 1: false, 2: false, 3: false });
    setHintsMap({ 1: null, 2: null, 3: null });
    setFeedbackMap({});
  }, [initialTwin?.templateCode]);

  if (!twin) return null;

  const allCompleted = passedMap[1] && passedMap[2] && passedMap[3];

  const handleCheckStep = async (stepIndex: 1 | 2 | 3) => {
    setBusyStep(stepIndex);
    try {
      const res = await callV4Rpc("submitEssayScaffoldStepV4", {
        courseId,
        lessonId,
        templateCode: twin.templateCode,
        seed: twin.seed,
        stepIndex,
        studentInput: inputs[stepIndex] ?? "",
        accessCode,
        sessionToken,
      });
      setPassedMap((p) => ({ ...p, [stepIndex]: Boolean(res.passed) }));
      setFeedbackMap((p) => ({ ...p, [stepIndex]: String(res.feedbackText ?? "") }));
      setHintsMap((p) => ({ ...p, [stepIndex]: res.stepHintTex ?? null }));
    } catch (err: any) {
      setFeedbackMap((p) => ({ ...p, [stepIndex]: err?.message || "Không chấm được bước này." }));
    } finally {
      setBusyStep(null);
    }
  };

  const handleSpawnNewTwin = async () => {
    setSwapping(true);
    try {
      const nextSeed = Number(twin.seed || 1) + 1;
      const nextTwin = await callV4Rpc("getDynamicEssayTwinV4", {
        templateCode: twin.templateCode,
        seed: nextSeed,
      });
      setTwin(nextTwin);
      setInputs({ 1: "", 2: "", 3: "" });
      setPassedMap({ 1: false, 2: false, 3: false });
      setHintsMap({ 1: null, 2: null, 3: null });
      setFeedbackMap({});
    } finally {
      setSwapping(false);
    }
  };

  return (
    <section
      aria-label="Bài tập Tự luận 3 Chốt Bước & Đổi số 1-1"
      style={{
        border: "2px solid #0b6b4f",
        borderRadius: 16,
        padding: 16,
        background: "#f0fdf4",
        display: "grid",
        gap: 12,
        marginBottom: 14,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
        <div>
          <span
            style={{
              display: "inline-block",
              padding: "2px 9px",
              borderRadius: 999,
              background: "#0b6b4f",
              color: "#ffffff",
              fontSize: 11.5,
              fontWeight: 800,
              marginBottom: 4,
            }}
          >
            ✍️ Tự luận Chốt 3 Bước Trên Giấy Nháp · Đề #{twin.seed}
          </span>
          <h4 style={{ margin: 0, fontSize: 15, color: "#0f172a" }}><MathText>{String(twin.title ?? "")}</MathText></h4>
          <small style={{ color: "#047857", fontWeight: 700 }}><MathText>{String(twin.dangLabel ?? "")}</MathText></small>
        </div>
        <button
          type="button"
          className="secondary"
          disabled={swapping}
          onClick={() => void handleSpawnNewTwin()}
          style={{ fontSize: 12.5, fontWeight: 800 }}
        >
          🔄 {swapping ? "Đang sinh số mới..." : "Đổi số 1–1 câu tương tự mới"}
        </button>
      </div>

      <div style={{ padding: 12, borderRadius: 12, background: "#ffffff", border: "1px solid #bbf7d0" }}>
        <MathText>{twin.promptTex}</MathText>
      </div>

      <div style={{ display: "grid", gap: 10 }}>
        {(twin.steps ?? []).map((st: any) => {
          const idx = st.stepIndex as 1 | 2 | 3;
          const isPassed = Boolean(passedMap[idx]);
          const isLocked = idx > 1 && !passedMap[idx - 1];
          return (
            <div
              key={idx}
              style={{
                padding: 12,
                borderRadius: 12,
                background: isPassed ? "#ecfdf5" : isLocked ? "#f8fafc" : "#ffffff",
                border: `1.5px solid ${isPassed ? "#10b981" : "#cbd5e1"}`,
                opacity: isLocked ? 0.65 : 1,
                display: "grid",
                gap: 6,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <strong style={{ fontSize: 13.5, color: "#0f172a", lineHeight: 1.5 }}>
                  {isPassed ? "✅ " : "⬜ "}
                  <MathText>{String(st.promptLabel ?? "")}</MathText>
                </strong>
                {isPassed ? (
                  <span style={{ fontSize: 12, fontWeight: 800, color: "#059669" }}>Đã khớp nháp</span>
                ) : null}
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <input
                  type="text"
                  inputMode="decimal"
                  disabled={isLocked || isPassed}
                  value={inputs[idx] ?? ""}
                  onChange={(e) => setInputs((p) => ({ ...p, [idx]: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !isLocked && !isPassed) {
                      void handleCheckStep(idx);
                    }
                  }}
                  placeholder={st.placeholder}
                  style={{
                    flex: "1 1 200px",
                    padding: "9px 12px",
                    borderRadius: 10,
                    border: "1px solid #94a3b8",
                    fontSize: 16,
                  }}
                />
                {!isPassed ? (
                  <button
                    type="button"
                    className="primary"
                    disabled={isLocked || busyStep === idx}
                    onClick={() => void handleCheckStep(idx)}
                  >
                    {busyStep === idx ? "Đang chấm..." : `Chốt Bước ${idx}`}
                  </button>
                ) : null}
              </div>

              {feedbackMap[idx] ? (
                <div style={{ fontSize: 12.5, fontWeight: 700, color: isPassed ? "#047857" : "#b45309" }}>
                  {feedbackMap[idx]}
                </div>
              ) : null}

              {!isPassed && hintsMap[idx] ? (
                <div
                  style={{
                    padding: "8px 10px",
                    borderRadius: 9,
                    background: "#fffbeb",
                    border: "1px solid #fde68a",
                    fontSize: 12.5,
                    color: "#92400e",
                  }}
                >
                  <b>💡 Gợi ý dẫn dắt riêng Bước {idx}:</b> <MathText>{hintsMap[idx] || ""}</MathText>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {allCompleted ? (
        <div
          style={{
            padding: 14,
            borderRadius: 12,
            background: "#ffffff",
            border: "2px solid #10b981",
            display: "grid",
            gap: 8,
          }}
        >
          <strong style={{ color: "#047857", fontSize: 14.5 }}>
            🏆 Hoàn tất cả 3 bước! Đối chiếu Bài trình bày mẫu 10/10đ & Barem tránh mất 0,25đ:
          </strong>
          <MathText>{twin.fullModelSolutionTex}</MathText>
          {(twin.deductionWarnings ?? []).length > 0 ? (
            <div
              style={{
                padding: "8px 10px",
                borderRadius: 10,
                background: "#fef2f2",
                border: "1px solid #fecaca",
                fontSize: 12.5,
                color: "#991b1b",
              }}
            >
              <b>⚠️ Lưu ý barem trừ 0,25đ trên giấy thi:</b>
              <ul style={{ margin: "4px 0 0 18px", padding: 0 }}>
                {twin.deductionWarnings.map((w: string, i: number) => (
                  <li key={i}><MathText>{String(w)}</MathText></li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

// ============================================================================
// 4. NÚT "⚑ BÁO ĐỀ/ĐÁP ÁN SAI" GẮN TRÊN MỌI THẺ CÂU HỎI -> ĐẨY THẲNG VỀ ADMIN
// ============================================================================
export function QuestionReportIssueButtonV4({
  courseId,
  lessonId,
  questionId,
  questionCode,
  promptSnapshotTex,
  accessCode,
  sessionToken,
}: {
  courseId: number;
  lessonId: number;
  questionId?: number;
  questionCode?: string;
  promptSnapshotTex?: string;
  accessCode?: string;
  sessionToken?: string;
}) {
  const [open, setOpen] = useState(false);
  const [reasonCode, setReasonCode] = useState("wrong_answer");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [sentMsg, setSentMsg] = useState("");

  const handleSubmit = async () => {
    setSending(true);
    try {
      const res = await callV4Rpc("reportQuestionErrorV4", {
        courseId,
        lessonId,
        questionId: Number(questionId ?? 0),
        questionCode: questionCode ?? "",
        reasonCode,
        note,
        promptSnapshotTex,
        accessCode,
        sessionToken,
      });
      setSentMsg(res?.message || "Đã gửi báo lỗi tới Admin!");
      setTimeout(() => {
        setOpen(false);
        setSentMsg("");
        setNote("");
      }, 1500);
    } catch (err: any) {
      setSentMsg(err?.message || "Không gửi được báo lỗi.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div style={{ display: "inline-block", position: "relative" }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Báo đề hoặc đáp án câu này có vấn đề"
        style={{
          background: "transparent",
          border: "1px solid #cbd5e1",
          borderRadius: 999,
          padding: "3px 9px",
          fontSize: 11.5,
          fontWeight: 700,
          color: "#64748b",
          cursor: "pointer",
        }}
      >
        ⚑ Báo đề/đáp án sai
      </button>

      {open ? (
        <div
          style={{
            marginTop: 6,
            padding: 12,
            borderRadius: 12,
            background: "#ffffff",
            border: "1.5px solid #cbd5e1",
            boxShadow: "0 10px 25px rgba(15,23,42,0.14)",
            display: "grid",
            gap: 8,
            minWidth: 270,
            zIndex: 40,
          }}
        >
          <strong style={{ fontSize: 12.5, color: "#0f172a" }}>
            ⚑ Gửi báo lỗi câu này thẳng về Hộp thư Thầy Đông
          </strong>
          <select
            value={reasonCode}
            onChange={(e) => setReasonCode(e.target.value)}
            style={{ padding: "6px 8px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13 }}
          >
            <option value="wrong_answer">Đáp án chấm chưa đúng</option>
            <option value="typo_tex">Lỗi công thức / thiếu dữ kiện đề</option>
            <option value="legacy_cf">Bảng thống kê còn cột cf sách cũ</option>
            <option value="unclear_solution">Lời giải khó hiểu, cần giải thích thêm</option>
          </select>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ghi chú thêm (VD: đáp án đúng phải là 41/100)..."
            style={{ padding: "7px 10px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 16 }}
          />
          {sentMsg ? (
            <div style={{ fontSize: 12, fontWeight: 700, color: "#059669" }}>{sentMsg}</div>
          ) : (
            <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
              <button type="button" className="secondary" onClick={() => setOpen(false)} style={{ fontSize: 12 }}>
                Đóng
              </button>
              <button
                type="button"
                className="primary"
                disabled={sending}
                onClick={() => void handleSubmit()}
                style={{ fontSize: 12 }}
              >
                {sending ? "Đang gửi..." : "Gửi báo lỗi"}
              </button>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

// ============================================================================
// 5. SẢNH "TRÊN LỚP" 2 VÙNG THỐNG NHẤT (HIỆN ĐẦY ĐỦ KHÓA CHO CẢ HỌC SINH MỚI & CŨ)
// ============================================================================
export function TwoZoneClassroomLobbyV4({
  accessCode,
  sessionToken,
  studentGrade,
  enrolledCourseIds,
  onOpenCourseStudy,
  onOpenCourseTrialLesson1,
  onOpenCourseCheckout,
  isNativeShell = false,
  onBackupOrderClaimed,
}: {
  accessCode?: string;
  sessionToken?: string;
  studentGrade?: string | null;
  enrolledCourseIds: number[];
  onOpenCourseStudy: (courseId: number) => void;
  onOpenCourseTrialLesson1?: (courseId: number) => void;
  onOpenCourseCheckout?: (courseId: number, cardMeta?: any) => void;
  isNativeShell?: boolean;
  onBackupOrderClaimed?: () => void;
}) {
  const [lobby, setLobby] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [backupOrderCode, setBackupOrderCode] = useState("");
  const [claiming, setClaiming] = useState(false);
  const [claimMsg, setClaimMsg] = useState("");
  const [diagModal, setDiagModal] = useState<{ courseId: number; title: string; mode: "full" | "mini6"; isTrialZone2?: boolean } | null>(null);

  useEffect(() => {
    const onRefresh = () => setRefreshNonce((n) => n + 1);
    window.addEventListener("ht-v4-lobby-refresh", onRefresh);
    return () => window.removeEventListener("ht-v4-lobby-refresh", onRefresh);
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    callV4Rpc("getClassroomLobbyV4", {
      accessCode,
      sessionToken,
      studentGrade: studentGrade ?? undefined,
      enrolledCourseIds,
    })
      .then((res) => {
        if (alive) setLobby(res);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [accessCode, sessionToken, studentGrade ?? "", enrolledCourseIds.join(","), refreshNonce]);

  const handleClaimBackupOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!backupOrderCode.trim() || claiming) return;
    setClaiming(true);
    setClaimMsg("");
    try {
      const res = await callV4Rpc("claimPaidOrderByBackupCodeV4", {
        orderCode: backupOrderCode.trim(),
        accessCode,
        sessionToken,
      });
      setClaimMsg(`✓ Đã mở khóa thành công "${res.courseTitle}"!`);
      setBackupOrderCode("");
      onBackupOrderClaimed?.();
    } catch (err: any) {
      setClaimMsg(err?.message || "Mã đơn chưa khớp.");
    } finally {
      setClaiming(false);
    }
  };

  if (loading && !lobby) {
    return null;
  }

  const zone1 = lobby?.zone1ActiveCourses ?? [];
  const zone2 = lobby?.zone2DiscoverCourses ?? [];
  const hideDirectPrices = Boolean(isNativeShell && lobby?.storeSafeMode);

  return (
    <div style={{ display: "grid", gap: 18, marginTop: 8 }}>
      {/* VÙNG 1: KHÓA ĐANG THEO HỌC (MỞ SẴN MẶC ĐỊNH — VÀO THẲNG FOCUS MODE 1 CHẠM) */}
      {zone1.length > 0 ? (
        <section
          className="data-panel"
          aria-label="Vùng 1: Phòng học các khóa đã mở của em"
          style={{ border: "2px solid #0b6b4f", background: "#f0fdf4" }}
        >
          <div className="panel-head">
            <div>
              <h2 style={{ color: "#065f46" }}>🎯 Phòng học đã mở của em ({zone1.length} khóa)</h2>
              <span>Bấm vào khóa để vào thẳng Phòng học Focus Mode (không qua trang giới thiệu).</span>
            </div>
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(270px, 1fr))",
              gap: 12,
              marginTop: 10,
            }}
          >
            {zone1.map((c: any) => (
              <article
                key={c.courseId}
                style={{
                  background: "#ffffff",
                  border: "1.5px solid #86efac",
                  borderRadius: 14,
                  padding: 14,
                  display: "grid",
                  gap: 8,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "center" }}>
                  <span
                    style={{
                      fontSize: 11.5,
                      fontWeight: 800,
                      padding: "2px 8px",
                      borderRadius: 999,
                      background: "#dcfce7",
                      color: "#166534",
                    }}
                  >
                    {c.grade} · Đã kích hoạt
                  </span>
                  <small style={{ color: "#047857", fontWeight: 700 }}>{c.weeklyScheduleLabel}</small>
                </div>
                <strong style={{ fontSize: 15, color: "#0f172a" }}>{c.title}</strong>
                {c.tier2IntegratedLabel ? (
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: "#0f766e" }}>
                    ✨ {c.tier2IntegratedLabel}
                  </div>
                ) : null}
                {c.v5AdaptiveSummary?.isPaused ? (
                  <div style={{ fontSize: 11.5, fontWeight: 800, color: "#1d4ed8", background: "#eff6ff", padding: "4px 8px", borderRadius: 8 }}>
                    ⏸ Đang bảo lưu tạm thời (tự cộng bù hạn dùng)
                  </div>
                ) : null}
                {c.v5AdaptiveSummary?.hasDiagnostic ? (
                  <div
                    style={{
                      padding: "6px 9px",
                      borderRadius: 9,
                      background: "#ecfdf5",
                      border: "1px solid #a7f3d0",
                      fontSize: 12,
                      color: "#065f46",
                      display: "grid",
                      gap: 2,
                    }}
                  >
                    <b>
                      📈 Đầu khóa: {c.v5AdaptiveSummary.baselineScore10}đ ➔ Hiện tại: {c.v5AdaptiveSummary.currentProjectedScore10}đ (
                      {c.v5AdaptiveSummary.deltaScore10 >= 0 ? `+${c.v5AdaptiveSummary.deltaScore10}` : c.v5AdaptiveSummary.deltaScore10}đ)
                    </b>
                    <span>
                      🔴 {c.v5AdaptiveSummary.redCount} Đỏ · 🟡 {c.v5AdaptiveSummary.amberCount} Vàng · 🟢 {c.v5AdaptiveSummary.greenCount} Xanh
                    </span>
                  </div>
                ) : c.productKind !== "tripwire_pack" ? (
                  <div
                    style={{
                      padding: "5px 9px",
                      borderRadius: 9,
                      background: "#fffbeb",
                      border: "1px solid #fde68a",
                      fontSize: 11.5,
                      color: "#92400e",
                      fontWeight: 700,
                    }}
                  >
                    🎯 Chưa làm Bài Test Chẩn Đoán Đầu Khóa — bấm Test để hệ thống xếp lộ trình tăng điểm
                  </div>
                ) : null}
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => onOpenCourseStudy(c.courseId)}
                    style={{ flex: "1 1 165px", justifyContent: "center" }}
                  >
                    Vào Phòng học Focus Mode →
                  </button>
                  {c.productKind !== "tripwire_pack" ? (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() =>
                        setDiagModal({
                          courseId: c.courseId,
                          title: c.title,
                          mode: "full",
                        })
                      }
                      style={{ fontSize: 12, fontWeight: 800 }}
                      title="Làm Bài Test Chẩn Đoán bao phủ 100% chủ đề của khóa học"
                    >
                      🎯 {c.v5AdaptiveSummary?.hasDiagnostic ? "Test lại" : "Test Đầu Khóa"}
                    </button>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {/* VÙNG 2: KHÁM PHÁ & ĐĂNG KÝ KHÓA MỚI (HIỆN CHO CẢ HỌC SINH MỚI 0 KHÓA & HỌC SINH ĐÃ MUA >= 1 KHÓA) */}
      {zone2.length > 0 ? (
        <section className="data-panel" aria-label="Vùng 2: Khám phá & mở thêm khóa học khác">
          <div className="panel-head">
            <div>
              <h2>
                {lobby?.isReturningBuyer
                  ? `🚀 Lộ trình ${lobby?.personalizedAudienceLabel ? `${lobby.personalizedAudienceLabel} ` : ""}mở thêm cho em (Ưu đãi Học viên cũ -${lobby.returningStudentDiscountPct}%)`
                  : lobby?.personalizedAudienceLabel
                    ? `🎯 Lộ trình dành riêng cho Học sinh ${lobby.personalizedAudienceLabel} — Học thử Bài 1 miễn phí`
                    : "🌟 Chọn Lộ trình Khóa học hoặc Học thử ngay Bài 1 miễn phí"}
              </h2>
              <span>
                {hideDirectPrices
                  ? "Em bấm Học thử Bài 1 miễn phí ngay trên App; khóa đăng ký qua Email sẽ tự động mở đồng bộ tức thì."
                  : "Thanh toán tự mở khóa tự động ngay theo Email tài khoản + gửi biên lai Magic Link về Gmail."}
              </span>
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(285px, 1fr))",
              gap: 14,
              marginTop: 12,
            }}
          >
            {zone2.map((c: any) => (
              <article
                key={c.courseId}
                style={{
                  border: "1px solid #cbd5e1",
                  borderRadius: 15,
                  padding: 15,
                  background: "#ffffff",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: 10,
                }}
              >
                <div style={{ display: "grid", gap: 6 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span
                      style={{
                        fontSize: 11.5,
                        fontWeight: 800,
                        padding: "2px 8px",
                        borderRadius: 999,
                        background: "#f1f5f9",
                        color: "#334155",
                      }}
                    >
                      {c.grade}
                    </span>
                    {c.returningDiscountPct > 0 && !hideDirectPrices ? (
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 800,
                          padding: "2px 8px",
                          borderRadius: 999,
                          background: "#fef3c7",
                          color: "#92400e",
                        }}
                      >
                        🎁 Học viên cũ -{c.returningDiscountPct}%
                      </span>
                    ) : c.badgeText ? (
                      <span style={{ fontSize: 11.5, fontWeight: 700, color: "#0b6b4f" }}>{c.badgeText}</span>
                    ) : null}
                  </div>

                  <strong style={{ fontSize: 15, color: "#0f172a", lineHeight: 1.35 }}>{c.title}</strong>
                  {c.tier2IntegratedLabel ? (
                    <span style={{ fontSize: 11.5, fontWeight: 800, color: "#0f766e", background: "#f0fdfa", padding: "3px 8px", borderRadius: 8 }}>
                      ✨ {c.tier2IntegratedLabel}
                    </span>
                  ) : null}

                  {/* Thẻ tóm tắt khóa 4 dòng đọc hiểu trong 5 giây */}
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: "#475569", display: "grid", gap: 3 }}>
                    {(c.summaryFourLines ?? []).map((ln: string, idx: number) => (
                      <li key={idx}>{ln}</li>
                    ))}
                  </ul>
                </div>

                <div style={{ display: "grid", gap: 8, paddingTop: 6, borderTop: "1px dashed #e2e8f0" }}>
                  {!hideDirectPrices ? (
                    <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
                      <div>
                        <strong style={{ fontSize: 17, color: "#0b6b4f" }}>{fmtVnd(c.returningPriceVnd)}</strong>
                        {c.listPriceVnd > c.returningPriceVnd ? (
                          <small style={{ marginLeft: 6, textDecoration: "line-through", color: "#94a3b8" }}>
                            {fmtVnd(c.listPriceVnd)}
                          </small>
                        ) : null}
                      </div>
                      <small style={{ color: "#64748b" }}>{c.weeklyScheduleLabel}</small>
                    </div>
                  ) : null}

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() =>
                        onOpenCourseTrialLesson1
                          ? onOpenCourseTrialLesson1(c.courseId)
                          : onOpenCourseStudy(c.courseId)
                      }
                      style={{ flex: 1, fontSize: 12.5, fontWeight: 700 }}
                    >
                      ▶ Học thử Bài 1
                    </button>
                    {c.productKind !== "tripwire_pack" ? (
                      <button
                        type="button"
                        className="secondary"
                        onClick={() =>
                          setDiagModal({
                            courseId: c.courseId,
                            title: c.title,
                            mode: "mini6",
                            isTrialZone2: true,
                          })
                        }
                        style={{ flex: 1, fontSize: 12, fontWeight: 800, borderColor: "#0f766e", color: "#0f766e" }}
                      >
                        🎯 Mini-Test 6 câu
                      </button>
                    ) : null}
                    {!hideDirectPrices ? (
                      <button
                        type="button"
                        className="primary"
                        onClick={() =>
                          onOpenCourseCheckout
                            ? onOpenCourseCheckout(c.courseId, c)
                            : onOpenCourseStudy(c.courseId)
                        }
                        style={{ flex: 1, fontSize: 12.5, fontWeight: 800 }}
                      >
                        Đăng ký mở khóa
                      </button>
                    ) : null}
                  </div>
                </div>
              </article>
            ))}
          </div>

          {/* Ô dự phòng khi phụ huynh chuyển khoản ghi nhầm Email khác với Email đăng nhập của con */}
          {(accessCode || sessionToken) ? (
            <form
              onSubmit={(e) => void handleClaimBackupOrder(e)}
              style={{
                marginTop: 14,
                padding: 12,
                borderRadius: 12,
                background: "#f8fafc",
                border: "1px solid #e2e8f0",
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span style={{ fontSize: 12.5, color: "#334155", fontWeight: 700 }}>
                🔑 Phụ huynh thanh toán nhầm Email khác? Nhập Mã đơn dự phòng trong biên lai để mở ngay:
              </span>
              <input
                type="text"
                value={backupOrderCode}
                onChange={(e) => setBackupOrderCode(e.target.value.toUpperCase())}
                placeholder="VD: HGHD8899"
                style={{ padding: "7px 10px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 15, minWidth: 160 }}
              />
              <button type="submit" className="secondary" disabled={claiming || !backupOrderCode.trim()}>
                {claiming ? "Đang kiểm tra..." : "Nhận khóa theo Mã đơn"}
              </button>
              {claimMsg ? (
                <span style={{ fontSize: 12.5, fontWeight: 700, color: claimMsg.startsWith("✓") ? "#059669" : "#dc2626" }}>
                  {claimMsg}
                </span>
              ) : null}
            </form>
          ) : null}
        </section>
      ) : null}
      {diagModal ? (
        <CourseDiagnosticModalV5
          open={Boolean(diagModal)}
          courseId={diagModal.courseId}
          courseTitle={diagModal.title}
          mode={diagModal.mode}
          accessCode={accessCode}
          sessionToken={sessionToken}
          onClose={() => setDiagModal(null)}
          onCompletedAndSelectTopic={() => {
            setRefreshNonce((n) => n + 1);
            if (diagModal.isTrialZone2) {
              if (onOpenCourseTrialLesson1) onOpenCourseTrialLesson1(diagModal.courseId);
              else onOpenCourseStudy(diagModal.courseId);
            } else {
              onOpenCourseStudy(diagModal.courseId);
            }
          }}
        />
      ) : null}
    </div>
  );
}
