// Đề chung (shared stem) — một đề bài chung nuôi nhiều câu (vd đề ĐGNL:
// "Cho hàm số $y = x^3 + x^2 + mx + 1$." nuôi Câu 72–74). Mỗi câu mang
// đề chung của nó trong trường sharedStemTex (rỗng = câu đứng một mình);
// các trang hiển thị gom các câu LIÊN TIẾP cùng đề chung thành một nhóm
// và hiện đề chung MỘT lần, kèm tiêu đề tự tạo theo số câu trong nhóm.
// Dòng tiêu đề gốc "Dựa vào… từ X đến Y" không lưu trong DB (mang số thứ
// tự của đề thi) nên renderer tạo lại từ số câu hiển thị.
import { MathText } from "./MathText";

export type StemGroup = { stem: string; start: number; end: number };

// Trả về Map từ chỉ số MỖI câu trong nhóm → thông tin nhóm (các câu liên
// tiếp có cùng đề chung khác rỗng). Câu không có đề chung không có trong
// Map. Dùng khi chỉ render một câu (chế độ 1 câu/1 màn): câu giữa nhóm
// vẫn hiện đề chung của nhóm nó.
export function stemGroupsByIndex<T>(items: readonly T[], stemOf: (item: T) => string): Map<number, StemGroup> {
  const byIndex = new Map<number, StemGroup>();
  let index = 0;
  while (index < items.length) {
    const stem = (stemOf(items[index] as T) ?? "").trim();
    if (!stem) { index += 1; continue; }
    let end = index;
    while (end + 1 < items.length && (stemOf(items[end + 1] as T) ?? "").trim() === stem) end += 1;
    const group: StemGroup = { stem, start: index, end };
    for (let i = index; i <= end; i += 1) byIndex.set(i, group);
    index = end + 1;
  }
  return byIndex;
}

// Trả về Map từ chỉ số câu ĐẦU nhóm → thông tin nhóm. Dùng khi render
// toàn bộ danh sách: đề chung chỉ hiện một lần trước câu đầu nhóm.
export function stemGroupStarts<T>(items: readonly T[], stemOf: (item: T) => string): Map<number, StemGroup> {
  const starts = new Map<number, StemGroup>();
  for (const [index, group] of stemGroupsByIndex(items, stemOf)) {
    if (group.start === index) starts.set(index, group);
  }
  return starts;
}

// Khối đề chung: tiêu đề tự tạo theo số câu hiển thị + nội dung đề chung.
// start/end là số câu HIỂN THỊ (vd 72–74). Không truyền start/end thì
// chỉ hiện nội dung đề chung, kèm nhãn gọn (dùng cho trang xem 1 câu —
// không biết nhóm rộng bao nhiêu).
export function SharedStemBlock({ stem, start, end, label }: { stem: string; start?: number; end?: number; label?: string }) {
  if (!stem.trim()) return null;
  return <div className="shared-stem">
    {typeof start === "number" && typeof end === "number"
      ? start === end
        // Nhóm chỉ còn 1 câu (vd đề đã xáo trộn thứ tự) — tiêu đề số ít.
        ? <p className="shared-stem-title">Dựa vào thông tin dưới đây để trả lời câu hỏi {start}</p>
        : <p className="shared-stem-title">Dựa vào thông tin dưới đây để trả lời các câu hỏi từ {start} đến {end}</p>
      : label ? <p className="shared-stem-title">{label}</p> : null}
    <MathText>{stem}</MathText>
  </div>;
}
