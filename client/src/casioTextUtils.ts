/**
 * K7-4: Tách helper xử lý chuỗi Casio nhỏ gọn khỏi CasioPracticeLab.tsx
 * để tránh kéo toàn bộ Phòng luyện bấm máy (~117 KiB) vào các gói dùng chung.
 */
export function stripCasioDisclaimerPrefix(raw: string): string {
  return String(raw ?? "")
    .trim()
    .replace(/^Cảnh\s+báo\s+giới\s+hạn\s*(?:\\?&|và)\s*miễn\s+trừ\s+sư\s+phạm\s*:\s*/i, "")
    .trim();
}
