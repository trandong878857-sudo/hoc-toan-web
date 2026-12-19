import type { ReactNode } from "react";
import { countdownLabel, daysUntil, formatExamDate } from "./examDates";
import {
  DEFAULT_DYNAMIC_EXAM_CARDS,
  parseIsoExamDate,
  type DynamicExamCard,
} from "./SiteBlocks";

// Mục "Kỳ thi sắp tới" trên mặt tiền: đọc danh sách động từ site_blocks (examCardsJson),
// fallback về 4 kỳ thi 2027 mặc định. Số ngày đếm ngược tính động lúc render theo ngày hiện tại.
export default function ExamCountdown({
  titleNode,
  cards,
  editable = false,
}: {
  titleNode?: ReactNode;
  cards?: DynamicExamCard[];
  editable?: boolean;
} = {}) {
  const source = cards && cards.length > 0 ? cards : DEFAULT_DYNAMIC_EXAM_CARDS;
  const displayCards = editable ? source : source.filter((c) => c.visible !== false);

  return (
    <section className="exam-countdown" aria-label="Kỳ thi sắp tới">
      <h2>{titleNode ?? "Kỳ thi sắp tới"}</h2>
      <div className="exam-countdown-grid">
        {displayCards.map((entry) => {
          const parsedDate = parseIsoExamDate(entry.examDate);
          const days = parsedDate ? daysUntil(parsedDate) : null;
          const dateDisplay =
            entry.dateText.trim() || (parsedDate ? formatExamDate(parsedDate) : "");
          const safeUrl = /^https?:\/\//i.test(entry.infoUrl.trim()) ? entry.infoUrl.trim() : "";

          return (
            <article
              key={entry.id}
              className={`exam-countdown-card${editable && !entry.visible ? " is-hidden-card" : ""}`}
            >
              <b>
                {entry.name}
                {editable && !entry.visible ? (
                  <small className="exam-card-hidden-badge"> (đang ẩn)</small>
                ) : null}
              </b>
              {dateDisplay ? (
                <span className="exam-countdown-date">
                  {dateDisplay}
                  {entry.tentative ? " (dự kiến)" : ""}
                </span>
              ) : null}
              {days !== null ? (
                <span className="exam-countdown-days">{countdownLabel(days)}</span>
              ) : (
                <span className="exam-countdown-days muted">
                  {entry.dateText.trim() || "Đang chờ lịch chính thức"}
                </span>
              )}
              {entry.registration ? (
                <span className="exam-countdown-reg">{entry.registration}</span>
              ) : null}
              {safeUrl ? (
                <a href={safeUrl} target="_blank" rel="noreferrer">
                  {entry.infoLabel.trim() || "Xem thông tin chính thức"} →
                </a>
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}
