// Mục mốc năm học + nhắc ôn trước kiểm tra (mục 1 lộ trình) — hiện ở đầu
// trang Tổng quan của học sinh sau khi đăng nhập. Gọn, ít chữ: 3 thẻ —
// mốc kiểm tra sắp tới (ưu tiên lịch riêng theo trường + nhãn Nước rút
// khi còn ≤ 14 ngày), bài tuần này (dạy song song các phân môn), và gợi ý ôn.
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import {
  CHAPTERS,
  currentSchoolWeek,
  formatDateRange,
  groupLessonsByChapter,
  lessonsForExamPeriod,
  lessonsUpTo,
  milestoneDaysLeft,
  nextMilestone,
  summaryCoversLesson,
  weekPlan,
  type ExamMilestoneId,
  type GradeCode,
} from "./schoolYear";

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase();
}

function examMatchesMilestone(examType: string, id: ExamMilestoneId): boolean {
  const norm = normalizeText(examType);
  if (id === "gk1") return /giua\s*(hoc\s*)?ky\s*(i|1)\b|\bgk\s*1\b/.test(norm);
  if (id === "ck1") return /(cuoi\s*)?(hoc\s*)?ky\s*(i|1)\b|\b(ck|hk)\s*1\b/.test(norm) && !/giua/.test(norm);
  if (id === "gk2") return /giua\s*(hoc\s*)?ky\s*(ii|2)\b|\bgk\s*2\b/.test(norm);
  return /(cuoi\s*)?(hoc\s*)?ky\s*(ii|2)\b|\b(ck|hk)\s*2\b|cuoi\s*nam/.test(norm) && !/giua/.test(norm);
}

function periodForMilestone(id: ExamMilestoneId): "GK1" | "HK1" | "GK2" | "HK2" {
  if (id === "gk1") return "GK1";
  if (id === "ck1") return "HK1";
  if (id === "gk2") return "GK2";
  return "HK2";
}

export default function StudentMilestones({
  grade,
  schoolName,
  accessCode,
  sessionToken,
  onOpenExam,
  onEditProfile,
}: {
  grade: string;
  schoolName?: string;
  accessCode?: string;
  sessionToken?: string;
  onOpenExam: (id: number) => void;
  onEditProfile: () => void;
}) {
  const gradeCode: GradeCode | null = grade === "10" || grade === "11" || grade === "12" ? grade : null;
  const today = new Date();
  const week = currentSchoolWeek(today);
  const milestone = nextMilestone(gradeCode, today, schoolName);
  const plan = gradeCode && week ? weekPlan(gradeCode, week.semester, week.week) : null;
  const review = gradeCode && week ? lessonsUpTo(gradeCode, week.semester, week.week) : [];

  const daysLeft = milestone ? milestoneDaysLeft(milestone, today) : null;
  const milestoneOngoing = milestone ? today >= milestone.start && today <= milestone.end : false;
  const isSprint = Boolean(milestone && (milestoneOngoing || (daysLeft !== null && daysLeft <= 14)));

  // Tải thư viện 1 lần để vừa tìm đề rèn theo bài tuần này vừa ưu tiên gợi ý
  // đề đúng kỳ kiểm tra khi bước vào chặng nước rút (≤ 14 ngày).
  const creds = { accessCode: accessCode || undefined, sessionToken: sessionToken || undefined };
  const hasCreds = Boolean(accessCode || sessionToken);
  const list = useQuery({
    queryKey: ["exam-library", "student-milestones", accessCode, sessionToken],
    queryFn: () => api.listExamLibrary({ ...creds, includePastTerms: true, limit: 1000 }),
    enabled: hasCreds && Boolean(gradeCode && (isSprint || (week && plan && plan.lessons.length > 0))),
    retry: false,
  });

  // Đề rèn luyện theo bài tuần này (dạy song song nhiều phân môn).
  const drill = useMemo(() => {
    if (!gradeCode || !plan || plan.lessons.length === 0) return [];
    const exams = list.data?.exams ?? [];
    return exams
      .filter((exam) => exam.examType === "Rèn luyện theo bài" && exam.grade === gradeCode && exam.lessonSummary
        && plan.lessons.some((item) => summaryCoversLesson(exam.lessonSummary, exam.grade, item.code)))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [list.data, gradeCode, plan]);

  // Đề đúng kỳ kiểm tra sắp tới — ưu tiên đề cùng trường của học sinh khi nước rút.
  const sprintExams = useMemo(() => {
    if (!gradeCode || !milestone) return [];
    const exams = list.data?.exams ?? [];
    const schoolNeedle = schoolName ? normalizeText(schoolName) : "";
    return exams
      .filter((exam) => exam.grade === gradeCode && examMatchesMilestone(exam.examType, milestone.id))
      .sort((a, b) => {
        if (schoolNeedle) {
          const aMatch = a.school && normalizeText(a.school).includes(schoolNeedle) ? 1 : 0;
          const bMatch = b.school && normalizeText(b.school).includes(schoolNeedle) ? 1 : 0;
          if (aMatch !== bMatch) return bMatch - aMatch;
        }
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [list.data, gradeCode, milestone, schoolName]);

  const planGroups = plan ? groupLessonsByChapter(plan.lessons) : [];
  const planChapterNames = gradeCode && plan
    ? plan.chapters.map((c) => CHAPTERS[gradeCode][c]?.name).filter(Boolean)
    : [];
  const reviewLessons = isSprint && gradeCode && milestone
    ? lessonsForExamPeriod(gradeCode, periodForMilestone(milestone.id))
    : review;
  const reviewGroups = groupLessonsByChapter(reviewLessons);

  return (
    <section className="exam-countdown student-milestones" aria-label="Mốc năm học và bài đang học">
      <h2>Năm học 2026–2027</h2>
      <div className="exam-countdown-grid student-milestones-grid">
        <div className={`exam-countdown-card${isSprint ? " milestone-sprint-card" : ""}`}>
          <div className="milestone-card-head">
            <b>Kiểm tra sắp tới</b>
            {isSprint ? <span className="milestone-sprint-badge">Nước rút ôn thi</span> : null}
          </div>
          {milestone ? (
            <>
              <span>{milestone.name}{milestone.schoolOverride ? ` · ${milestone.schoolOverride}` : ""}</span>
              <span className="exam-countdown-date">{formatDateRange(milestone.start, milestone.end)}</span>
              {milestoneOngoing ? (
                <span className="exam-countdown-days muted">Đang diễn ra</span>
              ) : (
                <span className="exam-countdown-days">Còn {daysLeft} ngày</span>
              )}
              {milestone.note ? (
                <span className="milestone-school-note">{milestone.note}</span>
              ) : null}
              {isSprint && sprintExams.length > 0 ? (
                <button type="button" className="primary" onClick={() => onOpenExam(sprintExams[0]!.id)}>
                  Luyện đề {milestone.name} · {sprintExams.length} đề →
                </button>
              ) : null}
              <span className="student-milestones-note">Kiểm tra thường xuyên: 3 lần/học kỳ (không có ngày cố định).</span>
            </>
          ) : (
            <span className="exam-countdown-days muted">Đã hết các mốc kiểm tra của năm học này.</span>
          )}
        </div>

        <div className="exam-countdown-card">
          <b>Tuần này trên trường</b>
          {!gradeCode ? (
            <>
              <span>Chưa lưu khối lớp nên chưa biết tuần này em học bài nào.</span>
              <button type="button" className="secondary" onClick={onEditProfile}>Bổ sung khối trong Hồ sơ →</button>
            </>
          ) : !week ? (
            <span className="exam-countdown-days muted">Ngoài năm học (07/09/2026 – 22/05/2027).</span>
          ) : plan && plan.lessons.length > 0 ? (
            <>
              <span className="exam-countdown-date">Tuần {week.week} · Học kỳ {week.semester === 1 ? "I" : "II"}</span>
              <span><b>{planGroups.map((g) => g.label).join(" · ")}</b></span>
              <span className="student-milestones-note">
                {planChapterNames.join(" · ")}
                {plan.note ? ` — ${plan.note}` : ""}
              </span>
              {drill.length > 0 ? (
                <button type="button" className="primary" onClick={() => onOpenExam(drill[0]!.id)}>
                  Luyện bài này · {drill.length} đề →
                </button>
              ) : list.isPending ? (
                <span className="student-milestones-note">Đang tìm đề rèn bài này…</span>
              ) : (
                <span className="student-milestones-note">Chưa có đề rèn bài này trong thư viện.</span>
              )}
            </>
          ) : (
            <>
              <span className="exam-countdown-date">Tuần {week.week} · Học kỳ {week.semester === 1 ? "I" : "II"}</span>
              <span>{plan?.note ?? "Tuần này không học bài mới."}</span>
            </>
          )}
        </div>

        <div className="exam-countdown-card">
          <b>{milestone ? `Ôn cho ${milestone.name}` : "Các bài đã học"}</b>
          {!gradeCode ? (
            <span>Bổ sung khối lớp trong Hồ sơ học tập để xem gợi ý ôn.</span>
          ) : reviewLessons.length === 0 ? (
            <span>Mới bắt đầu năm học — chưa có bài nào để ôn.</span>
          ) : (
            <>
              <span className="student-milestones-lessons">{reviewGroups.map((g) => g.label).join(" · ")}</span>
              <span className="student-milestones-note">
                {isSprint && milestone
                  ? `${reviewLessons.length} bài trọng tâm ${milestone.name} (không gồm Chuyên đề).`
                  : `${reviewLessons.length} bài đã học tới tuần này.`}
              </span>
              {!isSprint && sprintExams.length > 0 && milestone ? (
                <button type="button" className="secondary" onClick={() => onOpenExam(sprintExams[0]!.id)}>
                  Xem đề {milestone.name} · {sprintExams.length} đề →
                </button>
              ) : null}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
