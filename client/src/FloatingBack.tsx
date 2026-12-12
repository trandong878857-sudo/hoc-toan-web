// ===== Nút quay lại nổi (floating back button) =====
// Nút "← Quay lại" ở các trang dài (chi tiết đề, khóa học, cổng đăng
// nhập) neo cố định ở góc dưới-trái khi cuộn trang, thay cho nút nằm
// trong luồng nội dung vốn trôi mất khi cuộn xuống. Khi trang không
// cuộn ~1,5 giây, nút thu lại thành vòng tròn 44px chỉ còn mũi tên
// "←" và mờ xuống (opacity 0,45 — xem theme.css) để chữ nội dung
// bên dưới vẫn đọc được; đang cuộn (hoặc rê chuột / focus) thì nở
// lại thành pill đầy đủ nhãn, rõ 100%. Riêng màn hẹp (≤1100px) nút
// KHÔNG tự nở thành pill khi cuộn — bản pill rộng từng đè lên dòng
// meta "BÀI 1 · LỚP 12 · TOÁN 12 THPT" trong trang bài học (ảnh
// Alpha 10/12 21:02) — chỉ chạm/rê/focus mới nở (xem theme.css).
//
// Lưu ý: phần tử cuộn thật của app là [data-generated-space-root],
// window không bao giờ cuộn, nên phải nghe scroll trên phần tử đó
// (window chỉ là dự phòng).
import { Children, useEffect, useState, type ReactNode } from "react";

function useScrollActivity(idleMs = 1500): boolean {
  const [scrolling, setScrolling] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      setScrolling(true);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setScrolling(false), idleMs);
    };
    const scroller = document.querySelector<HTMLElement>("[data-generated-space-root]");
    const target: HTMLElement | Window = scroller ?? window;
    target.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      target.removeEventListener("scroll", onScroll);
      if (timer) clearTimeout(timer);
    };
  }, [idleMs]);
  return scrolling;
}

export function FloatingBackButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  const scrolling = useScrollActivity();
  // Mọi nơi dùng đều truyền chuỗi bắt đầu bằng "← " (có chỗ truyền
  // dạng ["← ", "..."] nên phải gộp qua Children.toArray trước).
  // Tách mũi tên ra span riêng, nhãn ra span riêng để CSS thu gọn
  // được khi idle; giữ nguyên toàn bộ chữ làm aria-label để trình
  // đọc màn hình vẫn đọc đủ khi nhãn đang ẩn.
  const text = Children.toArray(children).join("");
  const hasArrow = text.startsWith("←");
  const label = hasArrow ? text.slice(1).trimStart() : text;
  return (
    <button
      type="button"
      className={`floating-back${scrolling ? "" : " is-idle"}`}
      onClick={onClick}
      aria-label={text || undefined}
    >
      {hasArrow ? (
        <span className="floating-back-arrow" aria-hidden="true">←</span>
      ) : null}
      <span className="floating-back-label">{label}</span>
    </button>
  );
}
