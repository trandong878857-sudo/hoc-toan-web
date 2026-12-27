// W6-1 (R41-050..052): Tách các control chọn Tỉnh/Trường nhẹ khỏi ExamLibrary.tsx (2.100 dòng)
// để ExamLibrary có thể code-split gọn khi không mở Thư viện đề.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { api, ApiResponse } from "./api";

type LibraryList = ApiResponse<typeof api, "listExamLibrary">;

function foldVi(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

export function schoolOptionsFor(list: LibraryList, province: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (raw: string) => {
    const value = raw.trim();
    if (value && !seen.has(value)) {
      seen.add(value);
      out.push(value);
    }
  };
  if (province) for (const item of list.catalogSchools) if (item.province === province) push(item.school);
  for (const item of list.facets.schools) if (!province || item.province === province) push(item.school);
  return out.sort((a, b) => a.localeCompare(b, "vi"));
}

export function catalogSchoolNames(list: LibraryList): Set<string> {
  return new Set(list.catalogSchools.map((item) => item.school));
}

export const DEFAULT_PROVINCE = "Tây Ninh";

export function ProvinceSelect({
  list,
  value,
  onChange,
  ariaLabel,
}: {
  list: LibraryList;
  value: string;
  onChange: (next: string) => void;
  ariaLabel: string;
}) {
  const options = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    const push = (raw: string) => {
      const item = raw.trim();
      if (item && !seen.has(item)) {
        seen.add(item);
        out.push(item);
      }
    };
    push(DEFAULT_PROVINCE);
    for (const item of list.allProvinces) push(item);
    for (const item of list.facets.provinces) push(item);
    push(value);
    return out;
  }, [list, value]);
  return (
    <select aria-label={ariaLabel} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">— Chọn tỉnh / thành phố —</option>
      {options.map((item) => (
        <option key={item} value={item}>
          {item}
        </option>
      ))}
    </select>
  );
}

const SCHOOL_COMBO_LIMIT = 15;

export function SchoolCombobox({
  value,
  onChange,
  options,
  ariaLabel,
  placeholder,
}: {
  value: string;
  onChange: (next: string) => void;
  options: string[];
  ariaLabel: string;
  placeholder: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);
  if (!options.length) {
    return (
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
      />
    );
  }
  const query = value.trim();
  const matches = !query || options.includes(value) ? options : options.filter((item) => foldVi(item).includes(foldVi(query)));
  const shown = matches.slice(0, SCHOOL_COMBO_LIMIT);
  return (
    <div className="school-combo" data-vn-ime ref={rootRef}>
      <input
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
      />
      {open ? (
        <ul className="school-combo-menu" id={listId} role="listbox" aria-label={ariaLabel}>
          {shown.map((item) => (
            <li key={item} role="presentation">
              <button
                type="button"
                role="option"
                aria-selected={item === value}
                className={`school-combo-option${item === value ? " selected" : ""}`}
                onClick={() => {
                  onChange(item);
                  setOpen(false);
                }}
              >
                <span>{item}</span>
                {item === value ? (
                  <span className="school-combo-tick" aria-hidden="true">
                    ✓
                  </span>
                ) : null}
              </button>
            </li>
          ))}
          {matches.length > shown.length ? (
            <li className="school-combo-hint" role="presentation">
              Còn {matches.length - shown.length} trường nữa — gõ thêm vài chữ để thu hẹp danh sách.
            </li>
          ) : null}
          {!matches.length ? (
            <li className="school-combo-hint" role="presentation">
              Không có trường nào khớp phần đã gõ — cứ giữ tên trường đã gõ, app vẫn nhận.
            </li>
          ) : null}
          <li role="presentation">
            <button type="button" className="school-combo-option other" onClick={() => setOpen(false)}>
              Khác (tự nhập) — dùng tên trường đã gõ ở trên
            </button>
          </li>
        </ul>
      ) : null}
    </div>
  );
}
