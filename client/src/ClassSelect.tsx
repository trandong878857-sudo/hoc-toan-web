import { useEffect, useRef, useState } from "react";

// Các lớp cơ bản dùng chung toàn app — khớp thẻ lớp ở luồng chào mừng
// giáo viên mới (ONBOARDING_CLASS_PRESETS) và sổ xuống "Khối lớp" khi tạo
// khóa học. Lớp 10/11/12 tận dụng kho ngân hàng theo khối; ba lớp ôn thi
// gợi ý toàn bộ kho ngân hàng.
export const BASIC_CLASS_PRESETS = [
  "Lớp 10",
  "Lớp 11",
  "Lớp 12",
  "Ôn thi tốt nghiệp THPT",
  "Ôn thi đại học",
  "Ôn thi V-ACT",
] as const;

// Giá trị đại diện cho mục "Khác (tự nhập)" trong sổ chọn lớp: khi giá trị
// đang chọn là hằng này, form hiện thêm ô nhập tên lớp tự do và giá trị
// thật lấy từ ô đó.
export const OTHER_CLASS_VALUE = "__other_class__";
export const OTHER_CLASS_LABEL = "Khác (tự nhập)";

// Lớp cơ bản gắn với đúng một khối của kho ngân hàng (để gợi ý bài).
export function bankGradeForClass(value: string): string | null {
  return value === "Lớp 10" || value === "Lớp 11" || value === "Lớp 12" ? value : null;
}

// Lớp ôn thi: gợi ý bài từ toàn bộ kho ngân hàng, không chốt một khối.
export function isExamPrepClass(value: string): boolean {
  return value === "Ôn thi tốt nghiệp THPT" || value === "Ôn thi đại học" || value === "Ôn thi V-ACT";
}

// Gộp danh sách lớp cho sổ chọn: các lớp cơ bản trước, rồi các lớp đã đăng
// ký của phạm vi (lớp của các khóa học, do máy chủ tính), rồi giá trị hiện
// tại nếu chưa nằm trong danh sách (bài học / hồ sơ cũ gõ tay trước đây —
// giữ nguyên làm mục đang chọn, không ép đổi).
export function mergeClassOptions(registered: readonly string[], current?: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (raw: string | undefined) => {
    const value = (raw ?? "").trim();
    if (value && !seen.has(value)) { seen.add(value); out.push(value); }
  };
  for (const preset of BASIC_CLASS_PRESETS) push(preset);
  for (const item of registered) push(item);
  push(current);
  return out;
}

// Sổ chọn lớp dùng chung (cùng họ với FilterSelect ở bộ lọc học sinh):
// bấm thì xổ danh sách, mục đang chọn có dấu tick, chọn là áp ngay, bấm
// ra ngoài hoặc Escape thì đóng, các mục là nút bấm thật nên dùng được
// bằng bàn phím. `includeOther` thêm mục "Khác (tự nhập)" ở cuối — khi
// được chọn, giá trị trả về là OTHER_CLASS_VALUE để form hiện ô tự nhập.
export function ClassSelect({ value, options, onChange, ariaLabel, includeOther = false, disabled = false }: {
  value: string;
  options: string[];
  onChange: (value: string) => void;
  ariaLabel: string;
  includeOther?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => { if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false); };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => { document.removeEventListener("pointerdown", onPointerDown); document.removeEventListener("keydown", onKeyDown); };
  }, [open ]);
  const items: { value: string; label: string }[] = options.map((option) => ({ value: option, label: option }));
  if (includeOther) items.push({ value: OTHER_CLASS_VALUE, label: OTHER_CLASS_LABEL });
  // Giá trị hiện tại không nằm trong danh sách (lớp cũ gõ tay): vẫn hiện
  // nguyên làm mục đang chọn ở đầu sổ, không mất, không ép đổi.
  if (value && value !== OTHER_CLASS_VALUE && !items.some((item) => item.value === value)) {
    items.unshift({ value, label: value });
  }
  const selectedLabel = value === OTHER_CLASS_VALUE ? OTHER_CLASS_LABEL : (items.find((item) => item.value === value)?.label ?? "Chọn lớp");
  return <div className="filter-select class-select" ref={rootRef}>
    <button type="button" className={`filter-select-button${open ? " open" : ""}`} aria-haspopup="listbox" aria-expanded={open} aria-label={`${ariaLabel}: đang chọn ${selectedLabel} — bấm để mở sổ chọn lớp`} onClick={() => setOpen((current) => !current)} disabled={disabled}>
      <span className="filter-select-value">{selectedLabel}</span>
      <span className="filter-select-chevron" aria-hidden="true">{open ? "▴" : "▾"}</span>
    </button>
    {open ? <ul className="filter-select-menu" role="listbox" aria-label={ariaLabel}>
      {items.map((item) => <li key={item.value} role="presentation">
        <button type="button" role="option" aria-selected={item.value === value} className={`filter-select-option${item.value === value ? " selected" : ""}`} onClick={() => { onChange(item.value); setOpen(false); }}>
          <span>{item.label}</span>
          {item.value === value ? <span className="filter-select-tick" aria-hidden="true">✓</span> : null}
        </button>
      </li>)}
    </ul> : null}
  </div>;
}
