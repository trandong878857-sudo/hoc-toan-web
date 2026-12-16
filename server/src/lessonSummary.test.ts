// Kiểm dòng tóm tắt chương/bài (lessonSummaryOfExam) trên dữ liệu thật:
// dump tươi 09/12 (699 đề, mã bài qua bank link) — chạy: bun test server/src/lessonSummary.test.ts
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { lessonSummaryOfExam } from "./actions";

type Dump = {
  perExam: { examId: number; lesson: string; c: number }[];
  catalog: { title: string; grade: string }[];
  exams: { id: number; title: string; examType: string }[];
};

const DUMP_PATH = "/home/hatch/workspace/goals/word-to-tex-v2/lesson-coverage-dump.json";
const HAS_DUMP = existsSync(DUMP_PATH);
const dump = (HAS_DUMP
  ? JSON.parse(readFileSync(DUMP_PATH, "utf8"))
  : { perExam: [], catalog: [], exams: [] }) as Dump;
const gradeByTitle = new Map(dump.catalog.map((r) => [r.title, r.grade]));
const titleByExam = new Map(dump.exams.map((e) => [e.id, e.title]));
const typeByExam = new Map(dump.exams.map((e) => [e.id, e.examType]));
const lessonsByExam = new Map<number, { grade: string; lesson: string; count: number }[]>();
for (const row of dump.perExam) {
  const grade = gradeByTitle.get(row.lesson);
  if (!grade) continue;
  const list = lessonsByExam.get(row.examId) ?? [];
  list.push({ grade, lesson: row.lesson, count: row.c });
  lessonsByExam.set(row.examId, list);
}

function shapeOf(s: string | null): string {
  if (s === null) return "null";
  if (/^C\d+ · B\d+$/.test(s)) return "single";
  if (/^C\d+ · B\d+–B\d+$/.test(s)) return "range1ch";
  if (/^C\d+ · B\d+(, B\d+)+$/.test(s)) return "multi1ch";
  if (/^C\d+–C\d+$/.test(s)) return "multich";
  return "dgnl";
}

describe.skipIf(!HAS_DUMP)("lessonSummaryOfExam trên dữ liệu thật 09/12", () => {
  test("phân bố khớp đo đếm Python độc lập", () => {
    const counts = new Map<string, number>();
    for (const exam of dump.exams) {
      const s = lessonSummaryOfExam(lessonsByExam.get(exam.id) ?? [], exam.title, exam.examType);
      const shape = shapeOf(s);
      counts.set(shape, (counts.get(shape) ?? 0) + 1);
    }
    expect(counts.get("single")).toBe(255);
    expect(counts.get("range1ch")).toBe(102);
    expect(counts.get("multi1ch")).toBe(13);
    expect(counts.get("multich")).toBe(196);
    // Chính sách 09/12: 20 đề V-ACT không hiện dòng nữa (trước đây hiện
    // nhãn phần) nên dgnl về 0, null tăng 113 -> 133.
    expect(counts.get("dgnl") ?? 0).toBe(0);
    expect(counts.get("null")).toBe(133);
    // 699 - 133 null = 566 đề hiện được dòng (trong đó 5 nhờ fallback tên đề).
    expect([...counts.values()].reduce((a, b) => a + b, 0)).toBe(699);
  });

  test("ví dụ thật: đề rèn theo bài TAP 1 C5 Bài 4", () => {
    // Bank: Bài 12 (7 câu), 13 (3), 14 (6) — cùng Chương V.
    expect(lessonSummaryOfExam(lessonsByExam.get(182) ?? [], titleByExam.get(182) ?? "", typeByExam.get(182) ?? "")).toBe("C5 · B12–B14");
  });

  test("ví dụ thật: đề rèn CK2 Made 01 — lõi C6–C9 (loại 1 câu vectơ lạc)", () => {
    expect(lessonSummaryOfExam(lessonsByExam.get(63) ?? [], titleByExam.get(63) ?? "", typeByExam.get(63) ?? "")).toBe("C6–C9");
  });

  test("ví dụ thật: đề GK1 Toán 11 DE 01", () => {
    const s = lessonSummaryOfExam(lessonsByExam.get(266) ?? [], titleByExam.get(266) ?? "", typeByExam.get(266) ?? "");
    expect(s).toBe("C1–C4");
  });

  test("ví dụ thật: đề HSG Bộ 07 (chỉ thư viện, không link bank) -> null", () => {
    expect(lessonSummaryOfExam(lessonsByExam.get(642) ?? [], titleByExam.get(642) ?? "", typeByExam.get(642) ?? "")).toBeNull();
  });

  test("chính sách trống: đề V-ACT lần 1 -> null (trước đây hiện nhãn phần)", () => {
    expect(lessonSummaryOfExam(lessonsByExam.get(3) ?? [], titleByExam.get(3) ?? "", typeByExam.get(3) ?? "")).toBeNull();
  });

  test("chính sách trống: đề thi thử tốt nghiệp có mã bài vẫn null", () => {
    const lessons = [{ grade: "Lớp 12", lesson: "Bài 1: Sự đồng biến, nghịch biến của hàm số", count: 5 }];
    expect(lessonSummaryOfExam(lessons, "HSG Toán 12 — Đề ôn thi tốt nghiệp nâng cao 01", "Thi thử tốt nghiệp THPT")).toBeNull();
  });

  test("chính sách trống: đề GK1 cùng mã bài vẫn hiện", () => {
    const lessons = [{ grade: "Lớp 12", lesson: "Bài 1: Sự đồng biến, nghịch biến của hàm số", count: 5 }];
    expect(lessonSummaryOfExam(lessons, "GK1 TOAN 12 - DE 01", "GK1")).toBe("C1 · B1");
  });

  test("fallback tên đề: TAP 1 C4 Bài 5 Đề 02 (không link bank)", () => {
    expect(lessonSummaryOfExam([], titleByExam.get(199) ?? "", typeByExam.get(199) ?? "")).toBe("C4 · B5");
  });

  test("fallback tên đề: Bài 12.1 -> C1 · B1", () => {
    expect(lessonSummaryOfExam([], "3 QUYỂN CÂU HỎI TCM 2025 — Bài 12.1: Biến thiên và cực trị của hàm số", "Ôn tập")).toBe("C1 · B1");
  });
});
