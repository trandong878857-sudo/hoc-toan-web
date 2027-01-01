import { MathText } from "./MathText"; export type StemGroup = { stem: string; start: number; end: number };
export function stemGroupsByIndex<T>(items: readonly T[], stemOf: (item: T) => string): Map<number, StemGroup> { const byIndex = new Map<number, StemGroup>();
  let index = 0; while (index < items.length) { const stem = (stemOf(items[index] as T) ?? "").trim(); if (!stem) { index += 1; continue; }
    let end = index; while (end + 1 < items.length && (stemOf(items[end + 1] as T) ?? "").trim() === stem) end += 1;
    const group: StemGroup = { stem, start: index, end }; for (let i = index; i <= end; i += 1) byIndex.set(i, group); index = end + 1; }
  return byIndex; }
export function stemGroupStarts<T>(items: readonly T[], stemOf: (item: T) => string): Map<number, StemGroup> { const starts = new Map<number, StemGroup>();
  for (const [index, group] of stemGroupsByIndex(items, stemOf)) { if (group.start === index) starts.set(index, group); }
  return starts; }
export function SharedStemBlock({ stem, start, end, label }: { stem: string; start?: number; end?: number; label?: string }) { if (!stem.trim()) return null;
  return <div className="shared-stem">
    {typeof start === "number" && typeof end === "number" ? start === end
        ? <p className="shared-stem-title">Dựa vào thông tin dưới đây để trả lời câu hỏi {start}</p>
        : <p className="shared-stem-title">Dựa vào thông tin dưới đây để trả lời các câu hỏi từ {start} đến {end}</p>
      : label ? <p className="shared-stem-title">{label}</p> : null}
    <MathText>{stem}</MathText>
  </div>; }
