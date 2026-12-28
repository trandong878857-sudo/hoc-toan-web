// Cây học tập (mục 4 lộ trình) — hiện trong trang khóa học của học sinh.
// Một đường dọc duy nhất qua 6 trạm chương, cắm cờ mốc thi trên đường.
// KHÔNG khóa bài, KHÔNG điểm XP/huy hiệu/bảng xếp hạng, KHÔNG rẽ nhánh
// theo trình độ, KHÔNG hiện 6 nguyên lý học tập (chuẩn thiết kế bên trong).
// Tiến độ chỉ tính từ dữ liệu thật: bài đã luyện (quizAttempts) + bài có
// video (lesson.hasVideo). Video bài học trong khóa KHÔNG có tracking đã
// xem nên nút bài chỉ hiện "Có video"/"Chưa có video", không hiện "Đã xem".
import { useMemo } from "react";
import {
  CHAPTERS,
  currentSchoolWeek,
  formatDateRange,
  MILESTONES,
  weekPlan,
  type GradeCode,
} from "./schoolYear";
import { countdownLabel, daysUntil, EXAM_COUNTDOWN_ENTRIES } from "./examDates";

export type TreeLesson = {
  id: number;
  title: string;
  summary: string;
  position: number;
  hasVideo: boolean;
};

export type TreeQuizAttempt = {
  lessonId: number;
  score: number;
  total: number;
  createdAt: string;
};

export type TreeStation = {
  chapter: number;
  name: string;
  lessons: TreeLesson[];
};

export type TreeFlag = {
  id: string;
  name: string;
  dateText: string;
  daysLeft: number;
  afterChapter: number;
  tentative?: boolean;
};

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"];

export function chapterRoman(chapter: number): string {
  return ROMAN[chapter - 1] ?? String(chapter);
}

// "C3 · B9" — mã bài hiển thị trên nút bài.
export function lessonCodeLabel(chapter: number, lesson: number): string {
  return `C${chapter} · B${lesson}`;
}

// Bỏ tiền tố "C3 · B9 " ở đầu tiêu đề để nút bài gọn ("Phần 1",
// "Phương sai và độ lệch chuẩn"). Không khớp mẫu thì giữ nguyên tiêu đề.
export function lessonDisplayTitle(title: string): string {
  return title.replace(/^C\d+\s*·\s*B\d+\s*/, "");
}

// Chương chứa bài số `lesson` theo PPCT của khối.
export function chapterOfLesson(grade: GradeCode, lesson: number): number | null {
  const chapters = CHAPTERS[grade] ?? {};
  for (const [key, info] of Object.entries(chapters)) {
    if (info.lessons.some((item) => item.n === lesson)) return Number(key);
  }
  return null;
}

// Mã bài của một bài trong khóa: ưu tiên summary ("Mã bài 12.9 · ..."),
// fallback tiêu đề ("C3 · B9 Phần 1"). Không đọc được thì null.
export function parseLessonCode(
  title: string,
  summary: string,
  grade: GradeCode,
): { chapter: number; lesson: number } | null {
  const fromSummary = /Mã bài\s*\d+\.(\d+)/.exec(summary ?? "");
  if (fromSummary) {
    const lesson = Number(fromSummary[1]);
    const chapter = chapterOfLesson(grade, lesson);
    if (chapter !== null) return { chapter, lesson };
  }
  const fromTitle = /C(\d+)\s*·\s*B(\d+)/.exec(title ?? "");
  if (fromTitle) return { chapter: Number(fromTitle[1]), lesson: Number(fromTitle[2]) };
  return null;
}

// Gom bài của khóa theo chương, theo đúng thứ tự position. Bài không đọc
// được mã thì gom cuối cây vào trạm "Bài khác" (chỉ để không mất bài).
export function groupCourseLessons(lessons: TreeLesson[], grade: GradeCode): TreeStation[] {
  const sorted = [...lessons].sort((a, b) => a.position - b.position || a.id - b.id);
  const stations: TreeStation[] = [];
  const unknown: TreeLesson[] = [];
  for (const lesson of sorted) {
    const code = parseLessonCode(lesson.title, lesson.summary, grade);
    if (!code) { unknown.push(lesson); continue; }
    let station = stations.find((item) => item.chapter === code.chapter);
    if (!station) {
      station = { chapter: code.chapter, name: CHAPTERS[grade]?.[code.chapter]?.name ?? `Chương ${code.chapter}`, lessons: [] };
      stations.push(station);
    }
    station.lessons.push(lesson);
  }
  stations.sort((a, b) => a.chapter - b.chapter);
  if (unknown.length) stations.push({ chapter: 0, name: "Bài khác", lessons: unknown });
  return stations;
}

// Mã bài của tuần hiện tại trên trường theo PPCT, vd ["12.9"]. Ngoài năm
// học hoặc tuần không học bài mới thì [].
export function currentLessonCodes(grade: GradeCode, date: Date = new Date()): string[] {
  const week = currentSchoolWeek(date);
  if (!week) return [];
  const plan = weekPlan(grade, week.semester, week.week);
  if (!plan || plan.chapter === null) return [];
  return plan.lessons.map((item) => item.code);
}

// Lần làm tốt nhất của một bài (điểm cao nhất; hòa thì lần mới nhất).
// Không có lần làm nào thì null.
export function bestAttempt(
  attempts: TreeQuizAttempt[],
  lessonId: number,
): TreeQuizAttempt | null {
  let best: TreeQuizAttempt | null = null;
  for (const attempt of attempts) {
    if (attempt.lessonId !== lessonId) continue;
    if (!best || attempt.score > best.score
      || (attempt.score === best.score && attempt.createdAt >= best.createdAt)) best = attempt;
  }
  return best;
}

export function treeProgress(
  lessons: TreeLesson[],
  attempts: TreeQuizAttempt[],
): { total: number; practiced: number; withVideo: number } {
  const practicedIds = new Set(attempts.map((attempt) => attempt.lessonId));
  return {
    total: lessons.length,
    practiced: lessons.filter((lesson) => practicedIds.has(lesson.id)).length,
    withVideo: lessons.filter((lesson) => lesson.hasVideo).length,
  };
}

// Khối của khóa, suy từ ô lớp/khối ("Lớp 12") rồi fallback từ mã bài trong
// summary của bài đầu tiên ("Mã bài 12.9"). Không suy được thì null —
// lúc đó không vẽ cây (không đoán khối).
export function courseGradeCode(
  courseGrade: string,
  lessons: TreeLesson[],
): GradeCode | null {
  const fromGrade = /(10|11|12)/.exec(courseGrade ?? "");
  if (fromGrade) return fromGrade[1] as GradeCode;
  for (const lesson of lessons) {
    const match = /Mã bài\s*(10|11|12)\./.exec(lesson.summary ?? "");
    if (match) return match[1] as GradeCode;
  }
  return null;
}

// Cờ mốc thi cắm trên đường: CK1 sau C3, GK2 sau C4, V-ACT đợt 1 + CK2 +
// tốt nghiệp (dự kiến) sau C6 ở cuối cây — đúng vị trí PPCT của khối 12.
// Chỉ hiện mốc chưa qua (so với ngày `date`); mốc đã qua (vd GK1) bỏ qua.
// Vị trí cắm cờ sau C3/C4 là riêng của khối 12; khối khác thì các mốc
// kiểm tra của trường cắm ở cuối cây.
export function treeFlags(grade: GradeCode, date: Date = new Date()): TreeFlag[] {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const lastChapter = Math.max(0, ...Object.keys(CHAPTERS[grade] ?? {}).map(Number));
  const after: Record<string, number> = grade === "12" ? { ck1: 3, gk2: 4 } : {};
  const flags: (TreeFlag & { end: Date })[] = [];
  for (const milestone of MILESTONES[grade] ?? []) {
    if (milestone.id !== "ck1" && milestone.id !== "gk2" && milestone.id !== "ck2") continue;
    const end = new Date(milestone.end.getFullYear(), milestone.end.getMonth(), milestone.end.getDate());
    if (day > end) continue;
    flags.push({
      id: milestone.id,
      name: milestone.name,
      dateText: formatDateRange(milestone.start, milestone.end),
      daysLeft: daysUntil(milestone.start, date),
      afterChapter: after[milestone.id] ?? lastChapter,
      end,
    });
  }
  const vact1 = EXAM_COUNTDOWN_ENTRIES.find((entry) => entry.id === "vact-1");
  if (vact1?.examDate) {
    const end = new Date(vact1.examDate.getFullYear(), vact1.examDate.getMonth(), vact1.examDate.getDate());
    if (day <= end) {
      flags.push({
        id: "vact-1",
        name: "V-ACT 2027 — Đợt 1",
        dateText: vact1.examDate.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" }),
        daysLeft: daysUntil(vact1.examDate, date),
        afterChapter: lastChapter,
        end,
      });
    }
  }
  const graduation = EXAM_COUNTDOWN_ENTRIES.find((entry) => entry.id === "tot-nghiep");
  if (graduation?.examDate) {
    // Thi 2 ngày 11–12/06: cờ còn hiện tới hết ngày thi thứ hai.
    const end = new Date(graduation.examDate.getFullYear(), graduation.examDate.getMonth(), graduation.examDate.getDate() + 1);
    if (day <= end) {
      flags.push({
        id: "tot-nghiep",
        name: "Thi tốt nghiệp THPT 2027",
        dateText: graduation.dateText ?? graduation.examDate.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" }),
        daysLeft: daysUntil(graduation.examDate, date),
        afterChapter: lastChapter,
        tentative: true,
        end,
      });
    }
  }
  flags.sort((a, b) => a.afterChapter - b.afterChapter || a.daysLeft - b.daysLeft);
  return flags.map(({ end: _end, ...flag }) => flag);
}

function TreeFlagView({ flag }: { flag: TreeFlag }) {
  return (
    <div className="learning-tree-flag">
      <span aria-hidden="true">⚑</span>
      <div>
        <b>{flag.name}</b>
        <small>{flag.dateText}{flag.tentative ? " (dự kiến)" : ""} · {countdownLabel(flag.daysLeft)}</small>
      </div>
    </div>
  );
}

export default function LearningTree({
  lessons,
  quizAttempts,
  grade,
  activeLessonId,
  onSelectLesson,
}: {
  lessons: TreeLesson[];
  quizAttempts: TreeQuizAttempt[];
  grade: GradeCode;
  activeLessonId: number | null;
  onSelectLesson: (lessonId: number) => void;
}) {
  const stations = useMemo(() => groupCourseLessons(lessons, grade), [lessons, grade]);
  const currentCodes = useMemo(() => new Set(currentLessonCodes(grade)), [grade]);
  const flags = useMemo(() => treeFlags(grade), [grade]);
  const progress = useMemo(() => treeProgress(lessons, quizAttempts), [lessons, quizAttempts]);
  const percent = progress.total ? Math.round((progress.practiced / progress.total) * 100) : 0;
  const renderedChapters = new Set(stations.map((station) => station.chapter));
  const leftoverFlags = flags.filter((flag) => !renderedChapters.has(flag.afterChapter));

  return (
    <section className="learning-tree" aria-label="Cây học tập">
      <div className="learning-tree-head">
        <h2>Cây học tập</h2>
        <p>
          {progress.total > 0
            ? `Đã luyện ${progress.practiced}/${progress.total} bài${progress.withVideo > 0 ? ` · ${progress.withVideo}/${progress.total} bài có video` : ""}`
            : "Lộ trình bài học đang được đồng bộ"}
        </p>
      </div>
      <div className="learning-tree-bar" role="img" aria-label={`Đã luyện ${progress.practiced} trên ${progress.total} bài`}>
        <span style={{ width: `${percent}%` }} />
      </div>
      <ol className="learning-tree-path">
        {stations.map((station) => (
          <li key={station.chapter} className="learning-tree-station">
            <div className="learning-tree-chapter">
              <span className="learning-tree-chapter-num">{station.chapter === 0 ? "Bài khác" : `Chương ${chapterRoman(station.chapter)}`}</span>
              <h3>{station.name}</h3>
              <small>{station.lessons.length} bài</small>
            </div>
            <ol className="learning-tree-lessons">
              {station.lessons.map((lesson) => {
                const code = parseLessonCode(lesson.title, lesson.summary, grade);
                const isCurrent = code ? currentCodes.has(`${grade}.${code.lesson}`) : false;
                const best = bestAttempt(quizAttempts, lesson.id);
                return (
                  <li key={lesson.id}>
                    <button
                      type="button"
                      className={`learning-tree-lesson${activeLessonId === lesson.id ? " active" : ""}${isCurrent ? " current" : ""}`}
                      onClick={() => onSelectLesson(lesson.id)}
                    >
                      <span className="learning-tree-code">{code ? lessonCodeLabel(code.chapter, code.lesson) : "Bài học"}</span>
                      <span className="learning-tree-lesson-body">
                        <b>{lessonDisplayTitle(lesson.title)}</b>
                        <small>
                          {lesson.hasVideo ? "▶ Có video" : "Bài học & tự luyện"}
                          {best && best.total > 0 ? ` · ✓ Đã luyện · đúng ${best.score}/${best.total}` : " · Chưa làm bài"}
                        </small>
                        {isCurrent ? <em className="learning-tree-now">Đang học trên trường</em> : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
            {flags.filter((flag) => flag.afterChapter === station.chapter).map((flag) => (
              <TreeFlagView key={flag.id} flag={flag} />
            ))}
          </li>
        ))}
        {leftoverFlags.length ? (
          <li className="learning-tree-station">
            {leftoverFlags.map((flag) => (
              <TreeFlagView key={flag.id} flag={flag} />
            ))}
          </li>
        ) : null}
      </ol>
    </section>
  );
}
