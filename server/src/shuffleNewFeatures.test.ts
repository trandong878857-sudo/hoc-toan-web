import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/bun-sqlite";
import * as schema from "./schema";
import {
  adminAdjustTeacherCredits,
  adminMarkShuffleOrderPaid,
  canonicalEmailForFreeGrant,
  createShuffleCreditOrder,
  getOrInitTeacherShuffleWallet,
  getShuffleBillingSettings,
  isDisposableEmailDomain,
  tryFulfillSepayShuffleOrder,
  unlockShuffleJobForDownload,
  updateShuffleBillingSettings,
} from "./shuffleService";
import { analyzeTexExam, normalizeVietnameseTexForPreview, resolveTexJobFile, shuffleTexExam } from "./texShuffler";

function makeTestDb() {
  const sqlite = new Database(":memory:");
  return drizzle(sqlite, { schema });
}

describe("shuffleService: chống tạo tài khoản ảo nhận Free, ví lượt & SePay", () => {
  test("chuẩn hóa Gmail bỏ dấu chấm và hậu tố +alias", () => {
    expect(canonicalEmailForFreeGrant("Thay.Dong.Toan+free99@gmail.com")).toBe("thaydongtoan@gmail.com");
    expect(canonicalEmailForFreeGrant("giao.vien+1@googlemail.com")).toBe("giaovien@gmail.com");
    expect(canonicalEmailForFreeGrant("gv.toan+test@thpthlk.edu.vn")).toBe("gv.toan@thpthlk.edu.vn");
  });

  test("chặn domain email rác 10 phút nhận gói Free nhưng cho phép email thật", () => {
    expect(isDisposableEmailDomain("clone1@mailinator.com")).toBe(true);
    expect(isDisposableEmailDomain("clone2@sub.yopmail.com")).toBe(true);
    expect(isDisposableEmailDomain("thaydong@gmail.com")).toBe(false);
    expect(isDisposableEmailDomain("gv@hlk.edu.vn")).toBe(false);
  });

  test("cấp 3 lượt Free cho tài khoản thật đầu tiên và chặn Gmail alias / temp-mail / vượt trần thiết bị", () => {
    const db = makeTestDb();

    // 1. Giáo viên thật đầu tiên -> nhận 3 lượt Free
    const w1 = getOrInitTeacherShuffleWallet(db, {
      teacherId: 1,
      email: "thay.dong@gmail.com",
      ipHash: "ip_school_1",
      deviceFp: "dev_1",
    });
    expect(w1.credits).toBe(3);
    expect(w1.freeGrantClaimed).toBe(true);

    // 2. Cố lách bằng Gmail alias (thaydong+acc2@gmail.com) -> 0 lượt Free
    const wAlias = getOrInitTeacherShuffleWallet(db, {
      teacherId: 2,
      email: "thaydong+acc2@gmail.com",
      ipHash: "ip_other",
      deviceFp: "dev_other",
    });
    expect(wAlias.credits).toBe(0);
    expect(wAlias.freeGrantClaimed).toBe(false);

    // 3. Cố lách bằng email rác 10 phút -> 0 lượt Free
    const wTemp = getOrInitTeacherShuffleWallet(db, {
      teacherId: 3,
      email: "user123@10minutemail.com",
      ipHash: "ip_temp",
      deviceFp: "dev_temp",
    });
    expect(wTemp.credits).toBe(0);

    // 4. Tài khoản thật thứ 2 trên cùng thiết bị/IP -> vẫn được (trần mặc định = 2)
    const w2 = getOrInitTeacherShuffleWallet(db, {
      teacherId: 4,
      email: "cogaotoan@gmail.com",
      ipHash: "ip_school_1",
      deviceFp: "dev_1",
    });
    expect(w2.credits).toBe(3);

    // 5. Tài khoản thứ 3 trên cùng thiết bị/IP trong 30 ngày -> vẫn đăng ký được nhưng 0 lượt Free
    const w3 = getOrInitTeacherShuffleWallet(db, {
      teacherId: 5,
      email: "nickthu3@gmail.com",
      ipHash: "ip_school_1",
      deviceFp: "dev_1",
    });
    expect(w3.credits).toBe(0);
  });

  test("mỗi Job chỉ trừ 1 lượt khi tải, tải lại không trừ thêm, hết lượt báo needPayment, Admin tắt thu phí thì miễn phí", () => {
    const db = makeTestDb();
    updateShuffleBillingSettings(db, { freeCreditsOnSignup: 1, billingEnabled: true });

    const w = getOrInitTeacherShuffleWallet(db, { teacherId: 10, email: "gv10@gmail.com" });
    expect(w.credits).toBe(1);

    // Lần 1 tải Job A -> trừ 1 lượt (còn 0)
    const u1 = unlockShuffleJobForDownload(db, {
      isOwner: false,
      teacherId: 10,
      email: "gv10@gmail.com",
      jobKey: "docx:1111222233334444",
    });
    expect(u1.unlocked).toBe(true);
    expect(u1.charged).toBe(1);
    expect(u1.creditsRemaining).toBe(0);

    // Tải lại chính Job A (ví dụ tải thêm bảng đáp án hoặc CSV) -> không trừ thêm lượt
    const u1Again = unlockShuffleJobForDownload(db, {
      isOwner: false,
      teacherId: 10,
      email: "gv10@gmail.com",
      jobKey: "docx:1111222233334444",
    });
    expect(u1Again.unlocked).toBe(true);
    expect(u1Again.charged).toBe(0);

    // Mở khóa Job B mới khi đã hết lượt -> bị chặn yêu cầu nạp VietQR
    const u2Blocked = unlockShuffleJobForDownload(db, {
      isOwner: false,
      teacherId: 10,
      email: "gv10@gmail.com",
      jobKey: "docx:5555666677778888",
    });
    expect(u2Blocked.unlocked).toBe(false);
    expect(u2Blocked.needPayment).toBe(true);

    // Khi Admin tắt thu phí toàn hệ thống -> Job B tải miễn phí ngay
    updateShuffleBillingSettings(db, { billingEnabled: false });
    const u2Free = unlockShuffleJobForDownload(db, {
      isOwner: false,
      teacherId: 10,
      email: "gv10@gmail.com",
      jobKey: "docx:5555666677778888",
    });
    expect(u2Free.unlocked).toBe(true);
    expect(u2Free.needPayment).toBe(false);
  });

  test("tạo đơn VietQR 10.000đ/10 lượt và tự động cộng lượt qua webhook SePay (kể cả chuyển làm 2 lần)", () => {
    const db = makeTestDb();
    updateShuffleBillingSettings(db, { freeCreditsOnSignup: 0, billingEnabled: true });
    getOrInitTeacherShuffleWallet(db, { teacherId: 20, email: "gv20@gmail.com" });

    const order = createShuffleCreditOrder(db, {
      teacherId: 20,
      teacherEmail: "gv20@gmail.com",
      packageId: "pack10",
      bankBin: "970436",
      bankName: "Vietcombank",
      bankAccountNumber: "0123456789",
      bankAccountHolder: "TRAN DONG",
      sepayConfigured: true,
    });
    expect(order.amountVnd).toBe(10_000);
    expect(order.credits).toBe(10);
    expect(order.orderCode.startsWith("HT")).toBe(true);
    expect(order.qrPayload).not.toBeNull();

    // Chuyển thiếu (4.000đ / 10.000đ) -> underpaid, chưa cộng lượt
    const step1 = tryFulfillSepayShuffleOrder(db, {
      orderCode: order.orderCode,
      txId: "tx_1001",
      transferAmount: 4_000,
      incomingAccountNumber: "0123456789",
      ownerBankAccountNumber: "0123456789",
    });
    expect(step1.matched).toBe(true);
    expect(step1.logStatus).toBe("underpaid");
    expect(getOrInitTeacherShuffleWallet(db, { teacherId: 20, email: "gv20@gmail.com" }).credits).toBe(0);

    // Chuyển bù thêm 6.000đ -> đủ 10.000đ -> fulfilled, ví lên 10 lượt
    const step2 = tryFulfillSepayShuffleOrder(db, {
      orderCode: order.orderCode,
      txId: "tx_1002",
      transferAmount: 6_000,
      incomingAccountNumber: "0123456789",
      ownerBankAccountNumber: "0123456789",
    });
    expect(step2.matched).toBe(true);
    expect(step2.logStatus).toBe("fulfilled");
    expect(getOrInitTeacherShuffleWallet(db, { teacherId: 20, email: "gv20@gmail.com" }).credits).toBe(10);

    // Admin cộng thêm lượt thủ công và duyệt đơn thủ công
    const afterAdmin = adminAdjustTeacherCredits(db, { teacherId: 20, teacherEmail: "gv20@gmail.com", delta: 5 });
    expect(afterAdmin.credits).toBe(15);

    const order2 = createShuffleCreditOrder(db, {
      teacherId: 20,
      teacherEmail: "gv20@gmail.com",
      packageId: "pack30",
      bankBin: "970436",
      bankName: "Vietcombank",
      bankAccountNumber: "0123456789",
      bankAccountHolder: "TRAN DONG",
      sepayConfigured: false,
    });
    const manualRes = adminMarkShuffleOrderPaid(db, order2.orderCode);
    expect(manualRes.creditsAdded).toBe(30);
    expect(getOrInitTeacherShuffleWallet(db, { teacherId: 20, email: "gv20@gmail.com" }).credits).toBe(45);
    expect(getShuffleBillingSettings(db).packages.length).toBeGreaterThanOrEqual(3);
  });
});

describe("texShuffler: tiền xử lý & trộn đề LaTeX đa định dạng (ex_test + tự do)", () => {
  const SAMPLE_EX_TEST = `
\\documentclass[12pt,a4paper]{article}
\\usepackage[utf8]{vietnam}
\\usepackage{ex_test}
% Mã đề: 405
\\begin{document}
\\section*{PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn.}
\\begin{ex}
\\immini{Cho hàm số $y = f(x)$ có hệ $\\heva{x &= 1 \\\\ y &= 2}$. Tính $x + y$.}{\\begin{tikzpicture}\\draw (0,0)--(1,1);\\end{tikzpicture}}
\\choice
  {$1$}
  {\\True $3$}
  {$4$}
  {$5$}
\\loigiai{Ta có $1 + 2 = 3$.}
\\end{ex}

\\begin{ex}
Đạo hàm của hàm số $y = x^2$ là
\\choice
  {\\True $2x$}
  {$x$}
  {$x^3$}
  {$2$}
\\end{ex}

\\section*{PHẦN II. Câu trắc nghiệm đúng sai.}
\\begin{ex}
Xét hàm số $f(x) = x^2 - 4x + 3$:
\\choiceTF
  {\\True $f(0) = 3$}
  {$f(1) = 2$}
  {$f(2) = 1$}
  {\\True Đỉnh parabol có hoành độ $x = 2$}
\\end{ex}

\\section*{PHẦN III. Câu trắc nghiệm trả lời ngắn.}
\\begin{ex}
Tìm nghiệm âm của phương trình $4x + 1 = 0$.
\\shortans{$-0{,}25$}
\\end{ex}
\\end{document}
`;

  test("nhận diện đầy đủ cấu trúc ex_test (\\True, \\choiceTF, \\shortans, \\immini, \\heva, TikZ)", () => {
    const res = analyzeTexExam(SAMPLE_EX_TEST, "de-ex-test.tex");
    expect(res.detected_exam_code).toBe("405");
    expect(res.has_ex_test).toBe(true);
    expect(res.total_questions).toBe(4);
    expect(res.total_images).toBe(1);
    expect(res.warnings.length).toBe(0);

    expect(res.parts.map((p) => [p.part, p.kind, p.count])).toEqual([
      ["I", "mcq", 2],
      ["II", "truefalse", 1],
      ["III", "short", 1],
    ]);
    expect(res.parts[0]?.questions.map((q) => q.answer)).toEqual(["B", "A"]);
    expect(res.parts[1]?.questions[0]?.answer).toBe("ĐSSĐ");
    expect(res.parts[2]?.questions[0]?.answer).toBe("-0,25");
    expect(res.parts[0]?.questions[0]?.stem).toContain("\\begin{cases}");
    expect(res.parts[0]?.questions[0]?.stem).toContain("\\begin{tikzpicture}");
  });

  test("trộn đề .tex giữ cặp (a,b)-(c,d), ẩn \\True / \\shortans / \\loigiai trên đề in và xuất đủ .tex + .docx + .zip", () => {
    const shuffled = shuffleTexExam({
      texSource: SAMPLE_EX_TEST,
      fileName: "de-ex-test.tex",
      numVersions: 2,
      seed: 2026,
      examCodePrefix: "201",
      pairStatements: true,
      stripMarks: true,
    });

    expect(shuffled.count).toBe(2);
    expect(shuffled.results.map((r) => r.exam_code)).toEqual(["201", "202"]);

    for (const ver of shuffled.results) {
      const tfPerm = ver.parts[1]?.questions[0]?.perm ?? [];
      expect(new Set(tfPerm.slice(0, 2))).toEqual(new Set([0, 1]));
      expect(new Set(tfPerm.slice(2, 4))).toEqual(new Set([2, 3]));
    }

    const tex201 = resolveTexJobFile(shuffled.job_id, "de-201.tex");
    expect(tex201).not.toBeNull();
    const texStr = new TextDecoder().decode(tex201?.data);
    expect(texStr).not.toContain("\\True");
    expect(texStr).not.toContain("\\shortans");
    expect(texStr).not.toContain("\\loigiai");
    expect(texStr).toContain("201");

    const docx201 = resolveTexJobFile(shuffled.job_id, "de-201.docx");
    expect(docx201).not.toBeNull();
    expect(docx201?.data[0]).toBe(0x50); // 'P'
    expect(docx201?.data[1]).toBe(0x4b); // 'K'

    const zipName = shuffled.zip.split("/").pop() ?? "";
    const zipFile = resolveTexJobFile(shuffled.job_id, zipName);
    expect(zipFile).not.toBeNull();
    expect(zipFile?.data[0]).toBe(0x50);
  });

  test("nhận diện LaTeX tự do (Câu 1., tasks, Đáp số:) và chuẩn hóa macro Việt Nam", () => {
    const freeTex = `
PHẦN I. Trắc nghiệm
Câu 1. Tính $1 + 1$:
\\begin{tasks}(4)
\\task $1$
\\task \\True $2$
\\task $3$
\\task $4$
\\end{tasks}

PHẦN III. Trả lời ngắn
Câu 1. Tính $5^2$.
Đáp số: 25.
`;
    const res = analyzeTexExam(freeTex, "free.tex");
    expect(res.total_questions).toBe(2);
    expect(res.parts[0]?.questions[0]?.answer).toBe("B");
    expect(res.parts[1]?.questions[0]?.answer).toBe("25");
    expect(normalizeVietnameseTexForPreview("\\hoac{x=1 \\\\ x=2}")).toContain("\\left[\\begin{aligned}");
  });

  test("shuffleParts: [] giữ nguyên thứ tự gốc khi bỏ chọn tất cả các phần", () => {
    const shuffled = shuffleTexExam({
      texSource: SAMPLE_EX_TEST,
      fileName: "de-ex-test.tex",
      numVersions: 1,
      seed: 2026,
      shuffleParts: [],
    });
    const ver = shuffled.results[0];
    expect(ver?.parts[0]?.questions.map((q) => q.answer)).toEqual(["B", "A"]);
    expect(ver?.parts[0]?.questions[0]?.perm).toEqual([0, 1, 2, 3]);
    expect(ver?.parts[1]?.questions[0]?.perm).toEqual([0, 1, 2, 3]);
  });

  test("updateShuffleBillingSettings lưu và đọc đúng sepayAutoEnabled, courseSalesEnabled và paidMaxVersions", () => {
    const db = makeTestDb();
    updateShuffleBillingSettings(db, { sepayAutoEnabled: false, courseSalesEnabled: false, paidMaxVersions: 30 });
    const settings = getShuffleBillingSettings(db);
    expect(settings.sepayAutoEnabled).toBe(false);
    expect(settings.courseSalesEnabled).toBe(false);
    expect(settings.paidMaxVersions).toBe(30);
  });
});
