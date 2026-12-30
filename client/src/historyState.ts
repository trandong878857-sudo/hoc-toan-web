// Quản lý lịch sử trình duyệt thống nhất (SPA History Stack V4.3.2):
// Mọi màn hình con trên Web (Phòng học Focus Mode, Phòng đề, Hộp Thanh toán VietQR,
// Ngăn kéo Mục lục / Công thức, Chi tiết đề / khóa học) đều ghi 1 bước vào history.pushState
// để người dùng CHỈ CẦN dùng duy nhất nút Quay lại (<) của trình duyệt / vuốt cạnh trái iOS
// là lùi chính xác từng bước về màn hình trước đó mà không bị văng khỏi ứng dụng.

export type HistoryDetailKind =
  | "library-exam"
  | "learner-course"
  | "course"
  | "generated-exam"
  | "student-embedded-course"
  | "student-checkout-modal"
  | "student-focus-sublayer";

export type HistoryDetail = {
  kind: HistoryDetailKind;
  id: number;
  lessonId?: number | null;
  subKey?: string;
};

export function readHistoryDetail(state?: unknown): HistoryDetail | null {
  try {
    const raw = state !== undefined ? state : window.history.state;
    if (!raw || typeof raw !== "object") return null;
    const detail = (raw as { detail?: unknown }).detail;
    if (!detail || typeof detail !== "object") return null;
    const d = detail as { kind?: unknown; id?: unknown; lessonId?: unknown; subKey?: unknown };
    const validKinds: HistoryDetailKind[] = [
      "library-exam",
      "learner-course",
      "course",
      "generated-exam",
      "student-embedded-course",
      "student-checkout-modal",
      "student-focus-sublayer",
    ];
    if (validKinds.includes(d.kind as HistoryDetailKind) && typeof d.id === "number") {
      return {
        kind: d.kind as HistoryDetailKind,
        id: d.id,
        lessonId: typeof d.lessonId === "number" ? d.lessonId : null,
        subKey: typeof d.subKey === "string" ? d.subKey : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function pushHistoryDetail(detail: HistoryDetail): void {
  try {
    const current = readHistoryDetail();
    if (
      current &&
      current.kind === detail.kind &&
      current.id === detail.id &&
      (current.lessonId ?? null) === (detail.lessonId ?? null) &&
      (current.subKey ?? "") === (detail.subKey ?? "")
    ) {
      return;
    }
    const prev =
      window.history.state && typeof window.history.state === "object"
        ? (window.history.state as Record<string, unknown>)
        : {};
    window.history.pushState({ ...prev, detail }, "");
  } catch {
    /* Trình duyệt chặn thì giữ trong phiên */
  }
}

export function closeHistoryDetail(detail: HistoryDetail): boolean {
  try {
    const current = readHistoryDetail();
    if (
      current &&
      current.kind === detail.kind &&
      current.id === detail.id &&
      (!detail.subKey || current.subKey === detail.subKey)
    ) {
      window.history.back();
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
