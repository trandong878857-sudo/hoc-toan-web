// Kiểm cây học tập — đối chiếu dữ liệu thật khóa 18 ngày 10/12/2026:
// 20 bài (B1–B8, B9 tách đôi Phần 1/Phần 2, B10–B19), chỉ 2 bài B9 có
// video; tuần 14 HK1 học C3 · B9–B10; CK1 (28/12) còn 18 ngày, V-ACT đợt 1
// còn 108 ngày, tốt nghiệp còn 183 ngày.
import { describe, expect, it } from "bun:test";
import {
  bestAttempt,
  chapterOfLesson,
  chapterRoman,
  courseGradeCode,
  currentLessonCodes,
  groupCourseLessons,
  lessonDisplayTitle,
  parseLessonCode,
  treeFlags,
  treeProgress,
  type TreeLesson,
  type TreeQuizAttempt,
} from "./LearningTree";

const SAMPLE: TreeLesson[] = [
  { id: 12, title: "C1 · B1 Tính đơn điệu và cực trị của hàm số", summary: "Mã bài 12.1 · Chương I", position: 1, hasVideo: false },
  { id: 13, title: "C1 · B2 Giá trị lớn nhất và giá trị nhỏ nhất của hàm số", summary: "Mã bài 12.2 · Chương I", position: 2, hasVideo: false },
  { id: 14, title: "C1 · B3 Đường tiệm cận của đồ thị hàm số", summary: "Mã bài 12.3 · Chương I", position: 3, hasVideo: false },
  { id: 15, title: "C1 · B4 Khảo sát sự biến thiên và vẽ đồ thị của hàm số", summary: "Mã bài 12.4 · Chương I", position: 4, hasVideo: false },
  { id: 16, title: "C1 · B5 Ứng dụng đạo hàm để giải quyết một số vấn đề liên quan đến thực tiễn", summary: "Mã bài 12.5 · Chương I", position: 5, hasVideo: false },
  { id: 17, title: "C2 · B6 Vectơ trong không gian", summary: "Mã bài 12.6 · Chương II", position: 6, hasVideo: false },
  { id: 18, title: "C2 · B7 Hệ trục tọa độ trong không gian", summary: "Mã bài 12.7 · Chương II", position: 7, hasVideo: false },
  { id: 19, title: "C2 · B8 Biểu thức tọa độ của các phép toán vectơ", summary: "Mã bài 12.8 · Chương II", position: 8, hasVideo: false },
  { id: 43, title: "C3 · B9 Phần 1", summary: "Mã bài 12.9 · Chương III", position: 9, hasVideo: true },
  { id: 44, title: "C3 · B9 Phần 2", summary: "Mã bài 12.9 · Chương III", position: 10, hasVideo: true },
  { id: 45, title: "C3 · B10 Phương sai và độ lệch chuẩn", summary: "Mã bài 12.10 · Chương III", position: 11, hasVideo: false },
  { id: 46, title: "C4 · B11 Nguyên hàm", summary: "Mã bài 12.11 · Chương IV", position: 12, hasVideo: false },
  { id: 47, title: "C4 · B12 Tích phân", summary: "Mã bài 12.12 · Chương IV", position: 13, hasVideo: false },
  { id: 48, title: "C4 · B13 Ứng dụng hình học của tích phân", summary: "Mã bài 12.13 · Chương IV", position: 14, hasVideo: false },
  { id: 49, title: "C5 · B14 Phương trình mặt phẳng", summary: "Mã bài 12.14 · Chương V", position: 15, hasVideo: false },
  { id: 50, title: "C5 · B15 Phương trình đường thẳng trong không gian", summary: "Mã bài 12.15 · Chương V", position: 16, hasVideo: false },
  { id: 51, title: "C5 · B16 Công thức tính góc trong không gian", summary: "Mã bài 12.16 · Chương V", position: 17, hasVideo: false },
  { id: 52, title: "C5 · B17 Phương trình mặt cầu", summary: "Mã bài 12.17 · Chương V", position: 18, hasVideo: false },
  { id: 53, title: "C6 · B18 Xác suất có điều kiện", summary: "Mã bài 12.18 · Chương VI", position: 19, hasVideo: false },
  { id: 54, title: "C6 · B19 Công thức xác suất toàn phần và công thức Bayes", summary: "Mã bài 12.19 · Chương VI", position: 20, hasVideo: false },
];

describe("parseLessonCode", () => {
  it("ưu tiên summary Mã bài 12.9 → C3 · B9", () => {
    expect(parseLessonCode("C3 · B9 Phần 1", "Mã bài 12.9 · Chương III", "12")).toEqual({ chapter: 3, lesson: 9 });
  });
  it("fallback tiêu đề khi summary trống", () => {
    expect(parseLessonCode("C4 · B11 Nguyên hàm", "", "12")).toEqual({ chapter: 4, lesson: 11 });
  });
  it("không đọc được thì null", () => {
    expect(parseLessonCode("Bài ôn tập", "", "12")).toBeNull();
  });
});

describe("chapterOfLesson", () => {
  it("B9 → C3, B19 → C6, B99 → null", () => {
    expect(chapterOfLesson("12", 9)).toBe(3);
    expect(chapterOfLesson("12", 19)).toBe(6);
    expect(chapterOfLesson("12", 99)).toBeNull();
  });
});

describe("groupCourseLessons", () => {
  it("20 bài mẫu gom thành 6 trạm chương, đúng thứ tự", () => {
    const stations = groupCourseLessons(SAMPLE, "12");
    expect(stations.map((s) => s.chapter)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(stations.map((s) => s.lessons.length)).toEqual([5, 3, 3, 3, 4, 2]);
    expect(stations[2]!.lessons.map((l) => l.id)).toEqual([43, 44, 45]);
    expect(stations[0]!.name).toBe("Ứng dụng đạo hàm để khảo sát và vẽ đồ thị hàm số");
  });
  it("bài không đọc được mã gom cuối vào trạm Bài khác", () => {
    const extra: TreeLesson = { id: 99, title: "Bài ôn tập", summary: "", position: 21, hasVideo: false };
    const stations = groupCourseLessons([...SAMPLE, extra], "12");
    expect(stations[stations.length - 1]!.chapter).toBe(0);
    expect(stations[stations.length - 1]!.lessons.map((l) => l.id)).toEqual([99]);
  });
});

describe("currentLessonCodes", () => {
  it("10/12/2026 tuần 14 HK1 → bài 12.9, 12.10", () => {
    expect(currentLessonCodes("12", new Date(2026, 11, 10))).toEqual(["12.9", "12.10"]);
  });
  it("ngoài năm học → []", () => {
    expect(currentLessonCodes("12", new Date(2026, 7, 1))).toEqual([]);
  });
});

describe("bestAttempt", () => {
  const attempts: TreeQuizAttempt[] = [
    { lessonId: 43, score: 3, total: 5, createdAt: "2026-12-10T08:00:00.000Z" },
    { lessonId: 43, score: 5, total: 5, createdAt: "2026-12-10T09:00:00.000Z" },
    { lessonId: 43, score: 4, total: 5, createdAt: "2026-12-10T10:00:00.000Z" },
  ];
  it("lấy lần điểm cao nhất", () => {
    expect(bestAttempt(attempts, 43)?.score).toBe(5);
  });
  it("bài chưa luyện → null", () => {
    expect(bestAttempt(attempts, 44)).toBeNull();
  });
});

describe("treeProgress", () => {
  it("2 bài đã luyện, 2 bài có video trên 20 bài", () => {
    const attempts: TreeQuizAttempt[] = [
      { lessonId: 43, score: 5, total: 5, createdAt: "2026-12-10T09:00:00.000Z" },
      { lessonId: 44, score: 4, total: 5, createdAt: "2026-12-10T09:00:00.000Z" },
      { lessonId: 43, score: 3, total: 5, createdAt: "2026-12-10T08:00:00.000Z" },
    ];
    expect(treeProgress(SAMPLE, attempts)).toEqual({ total: 20, practiced: 2, withVideo: 2 });
  });
});

describe("treeFlags", () => {
  it("10/12/2026: CK1 sau C3, GK2 sau C4, V-ACT 1 + CK2 + tốt nghiệp cuối cây; GK1 đã qua nên vắng", () => {
    const flags = treeFlags("12", new Date(2026, 11, 10));
    expect(flags.map((f) => f.id)).toEqual(["ck1", "gk2", "vact-1", "ck2", "tot-nghiep"]);
    expect(flags[0]!.afterChapter).toBe(3);
    expect(flags[0]!.daysLeft).toBe(18);
    expect(flags[1]!.afterChapter).toBe(4);
    expect(flags[2]!.afterChapter).toBe(6);
    expect(flags[2]!.daysLeft).toBe(108);
    expect(flags[3]!.afterChapter).toBe(6);
    expect(flags[4]!.afterChapter).toBe(6);
    expect(flags[4]!.tentative).toBe(true);
    expect(flags[4]!.dateText).toBe("11–12/06/2027");
    expect(flags[4]!.daysLeft).toBe(183);
  });
  it("sau tốt nghiệp 2027 thì hết cờ", () => {
    expect(treeFlags("12", new Date(2027, 5, 13))).toEqual([]);
  });
});

describe("courseGradeCode", () => {
  it("suy từ ô lớp/khối", () => {
    expect(courseGradeCode("Lớp 12", [])).toBe("12");
  });
  it("fallback từ summary bài đầu tiên", () => {
    expect(courseGradeCode("", SAMPLE)).toBe("12");
  });
  it("không suy được → null", () => {
    expect(courseGradeCode("", [])).toBeNull();
  });
});

describe("lessonDisplayTitle", () => {
  it("bỏ tiền tố C3 · B9", () => {
    expect(lessonDisplayTitle("C3 · B9 Phần 1")).toBe("Phần 1");
    expect(lessonDisplayTitle("C1 · B1 Tính đơn điệu và cực trị của hàm số")).toBe("Tính đơn điệu và cực trị của hàm số");
    expect(lessonDisplayTitle("Bài ôn tập")).toBe("Bài ôn tập");
  });
});

describe("chapterRoman", () => {
  it("3 → III, 6 → VI", () => {
    expect(chapterRoman(3)).toBe("III");
    expect(chapterRoman(6)).toBe("VI");
  });
});
