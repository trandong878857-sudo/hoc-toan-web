import type { ReactNode } from "react";
import { EXAM_COUNTDOWN_ENTRIES, countdownLabel, daysUntil, formatExamDate } from "./examDates";

// Mục "Kỳ thi sắp tới" trên mặt tiền: 1 thẻ/kỳ thi, gọn, ít chữ.
// Số ngày đếm ngược tính động lúc render theo ngày hiện tại.
export default function ExamCountdown({ titleNode, nameNodes }: { titleNode?: ReactNode; nameNodes?: ReactNode[] } = {}) {
  return <section className="exam-countdown" aria-label="Kỳ thi sắp tới">
    <h2>{titleNode ?? "Kỳ thi sắp tới"}</h2>
    <div className="exam-countdown-grid">
      {EXAM_COUNTDOWN_ENTRIES.map((entry, index) => {
        const days = entry.examDate ? daysUntil(entry.examDate) : null;
        return <article key={entry.id} className="exam-countdown-card">
          <b>{nameNodes?.[index] ?? entry.name}</b>
          <span className="exam-countdown-date">
            {entry.dateText ?? (entry.examDate ? formatExamDate(entry.examDate) : "")}
            {entry.tentative ? " (dự kiến)" : ""}
          </span>
          {days !== null
            ? <span className="exam-countdown-days">{countdownLabel(days)}</span>
            : <span className="exam-countdown-days muted">Dự kiến tháng 4–5/2027</span>}
          {entry.registration ? <span className="exam-countdown-reg">{entry.registration}</span> : null}
          <a href={entry.infoUrl} target="_blank" rel="noreferrer">{entry.infoLabel} →</a>
        </article>;
      })}
    </div>
  </section>;
}
