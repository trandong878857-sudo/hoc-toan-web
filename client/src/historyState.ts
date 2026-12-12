// Entry lịch sử cho trang chi tiết (AUD-39/AUD-40): mỗi lần mở chi tiết
// (đề thư viện, khóa học của học sinh, khóa học của giáo viên, đề đã tạo)
// thì pushState một entry mang state.detail riêng — URL hiển thị không
// đổi nhưng nút Back của trình duyệt đi ngược đúng từng trang thay vì
// thoát khỏi app, và F5 tải lại vẫn mở lại đúng chi tiết vì history.state
// còn nguyên sau khi tải lại trang.
export type HistoryDetailKind = "library-exam" | "learner-course" | "course" | "generated-exam";
export type HistoryDetail = { kind: HistoryDetailKind; id: number; lessonId?: number | null };

export function readHistoryDetail(state?: unknown): HistoryDetail | null {
  try {
    const raw = state !== undefined ? state : window.history.state;
    if (!raw || typeof raw !== "object") return null;
    const detail = (raw as { detail?: unknown }).detail;
    if (!detail || typeof detail !== "object") return null;
    const d = detail as { kind?: unknown; id?: unknown; lessonId?: unknown };
    if ((d.kind === "library-exam" || d.kind === "learner-course" || d.kind === "course" || d.kind === "generated-exam") && typeof d.id === "number") {
      return { kind: d.kind, id: d.id, lessonId: typeof d.lessonId === "number" ? d.lessonId : null };
    }
    return null;
  } catch { return null; }
}

export function pushHistoryDetail(detail: HistoryDetail): void {
  try {
    const current = readHistoryDetail();
    if (current && current.kind === detail.kind && current.id === detail.id && (current.lessonId ?? null) === (detail.lessonId ?? null)) return;
    const prev = window.history.state && typeof window.history.state === "object" ? (window.history.state as Record<string, unknown>) : {};
    window.history.pushState({ ...prev, detail }, "");
  } catch { /* Trình duyệt chặn thì chỉ giữ trong phiên. */ }
}

// Đóng chi tiết đang mở: nếu entry hiện tại chính là entry chi tiết thì
// đi Back để lịch sử khớp (Back tiếp sẽ về đúng trang trước đó); nếu
// không (vd vào thẳng bằng F5 rồi state đã khác) thì trả false để caller
// tự đóng bằng setState như trước.
export function closeHistoryDetail(detail: HistoryDetail): boolean {
  try {
    const current = readHistoryDetail();
    if (current && current.kind === detail.kind && current.id === detail.id) { window.history.back(); return true; }
    return false;
  } catch { return false; }
}
