// Mục mốc năm học + nhắc ôn trước kiểm tra (mục 1 lộ trình) — hiện ở đầu
// trang Tổng quan của học sinh sau khi đăng nhập. Gọn, ít chữ (nguyên tắc
// giao diện của Alpha): 3 thẻ — mốc kiểm tra sắp tới, bài tuần này,
// gợi ý ôn. Khối lấy từ Hồ sơ; chưa có khối thì chỉ hiện mốc chung +
// nhắc bổ sung khối, không tự đoán khối.
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import {
  CHAPTERS,
  currentSchoolWeek,
  formatDateRange,
  groupLessonsByChapter,
  lessonsUpTo,
  milestoneDaysLeft,
  nextMilestone,
  summaryCoversLesson,
  weekPlan,
  type GradeCode,
} from "./schoolYear";

export default function StudentMilestones({
  grade,
  accessCode,
  sessionToken,
  onOpenExam,
  onEditProfile,
}: {
  grade: string;
  accessCode?: string;
  sessionToken?: string;
  onOpenExam: (id: number) => void;
  onEditProfile: () => void;
}) {
  const gradeCode: GradeCode | null = grade === "10" || grade === "11" || grade === "12" ? grade : null;
  const today = new Date();
  const week = currentSchoolWeek(today);
  const milestone = nextMilestone(gradeCode, today);
  const plan = gradeCode && week ? weekPlan(gradeCode, week.semester, week.week) : null;
  const review = gradeCode && week ? lessonsUpTo(gradeCode, week.semester, week.week) : [];

  // Tải thư viện 1 lần (chung cache với tab Thư viện khi chưa lọc) để tìm
  // đề rèn theo bài tuần này — chỉ khi có khối + tuần này có bài mới.
  const creds = { accessCode: accessCode || undefined, sessionToken: sessionToken || undefined };
  const hasCreds = Boolean(accessCode || sessionToken);
  const list = useQuery({
    queryKey: ["exam-library", "student", accessCode, sessionToken, "", "", "", "", ""],
    queryFn: () => api.listExamLibrary({ ...creds, examType: "Rèn luyện theo bài", includePastTerms: true, limit: 1000 }),
    enabled: hasCreds && Boolean(gradeCode && week && plan && plan.lessons.length > 0),
    retry: false,
  });

  // Đề rèn luyện theo bài tuần này: loại "Rèn luyện theo bài", đúng khối,
  // dòng chương/bài bao phủ 1 bài trong tuần. Mới cập nhật nhất lên trước.
  const drill = useMemo(() => {
    if (!gradeCode || !plan || plan.lessons.length === 0) return [];
    const exams = list.data?.exams ?? [];
    return exams
      .filter((exam) => exam.examType === "Rèn luyện theo bài" && exam.grade === gradeCode && exam.lessonSummary
        && plan.lessons.some((item) => summaryCoversLesson(exam.lessonSummary, exam.grade, item.code)))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [list.data, gradeCode, plan]);

  const milestoneOngoing = milestone ? today >= milestone.start && today <= milestone.end : false;
  const reviewGroups = groupLessonsByChapter(review);

  return (
    <section className="exam-countdown student-milestones" aria-label="Mốc năm học và bài đang học">
      <h2>Năm học 2026–2027</h2>
      <div className="exam-countdown-grid student-milestones-grid">
        <div className="exam-countdown-card">
          <b>Kiểm tra sắp tới</b>
          {milestone ? (
            <>
              <span>{milestone.name}</span>
              <span className="exam-countdown-date">{formatDateRange(milestone.start, milestone.end)}</span>
              {milestoneOngoing ? (
                <span className="exam-countdown-days muted">Đang diễn ra</span>
              ) : (
                <span className="exam-countdown-days">Còn {milestoneDaysLeft(milestone, today)} ngày</span>
              )}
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
            <span className="exam-countdown-days muted">Ngoài năm học (07/09/2026 – 15/05/2027).</span>
          ) : plan && plan.chapter !== null ? (
            <>
              <span className="exam-countdown-date">Tuần {week.week} · Học kỳ {week.semester === 1 ? "I" : "II"}</span>
              <span><b>{groupLessonsByChapter(plan.lessons)[0]?.label}</b></span>
              <span className="student-milestones-note">{CHAPTERS[gradeCode][plan.chapter]?.name}{plan.note ? ` — ${plan.note}` : ""}</span>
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
          ) : review.length === 0 ? (
            <span>Mới bắt đầu năm học — chưa có bài nào để ôn.</span>
          ) : (
            <>
              <span className="student-milestones-lessons">{reviewGroups.map((g) => g.label).join(" · ")}</span>
              <span className="student-milestones-note">{review.length} bài đã học tới tuần này.</span>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
