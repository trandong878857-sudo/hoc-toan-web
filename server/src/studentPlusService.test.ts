import { describe, expect, it } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import {
  adminMarkStudentPlusOrderPaid,
  checkAndConsumeAiTurnQuota,
  checkAndConsumeSelfExamQuota,
  checkAndUnlockExplanationQuota,
  createStudentPlusOrder,
  ensureStudentPlusSchema,
  getStudentPlusStatus,
  grantStudentPlusDays,
  isOrderCodeTakenAcrossAllTables,
  tryFulfillSepayPgStudentPlusOrder,
  tryFulfillSepayStudentPlusOrder,
  updateStudentPlusSettings,
} from "./studentPlusService";

function makeTestDb() {
  const sqlite = new Database(":memory:");
  sqlite.exec(`
    CREATE TABLE students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT
    );
    CREATE TABLE courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE class_memberships (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending'
    );
    CREATE TABLE course_enrollments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL
    );
    CREATE TABLE orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_code TEXT
    );
    CREATE TABLE shuffle_credit_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_code TEXT NOT NULL UNIQUE
    );
    CREATE TABLE exam_share_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token TEXT NOT NULL
    );
  `);
  sqlite.exec(`INSERT INTO students (id, name, email) VALUES (1, 'Nguyễn Văn A', 'a@hocsinh.vn'), (2, 'Trần Thị B', 'b@hocsinh.vn')`);
  sqlite.exec(`INSERT INTO courses (id, owner_id, title) VALUES (10, 0, 'Toán 12 Owner'), (11, 5, 'Toán 12 GV ngoài')`);
  const db = drizzle(sqlite);
  ensureStudentPlusSchema(db);
  return { db, sqlite };
}

describe("studentPlusService — quota miễn phí theo ngày (giờ VN)", () => {
  it("chặn vượt quá free_exams_per_day (1 đề/ngày) và không trừ trùng khi mở lại cùng lời giải trong ngày", () => {
    const { db } = makeTestDb();
    const day1 = Date.UTC(2026, 11, 17, 5, 0, 0); // 12:00 giờ VN ngày 2026-12-17

    // 1 đề tự luyện miễn phí / ngày
    const e1 = checkAndConsumeSelfExamQuota(db, 1, day1);
    expect(e1.allowed).toBe(true);
    expect(e1.used).toBe(1);
    const e2 = checkAndConsumeSelfExamQuota(db, 1, day1);
    expect(e2.allowed).toBe(false);
    expect(e2.limit).toBe(1);

    // 3 lời giải miễn phí / ngày; mở lại câu đã mở không trừ lượt
    expect(checkAndUnlockExplanationQuota(db, 1, "library:101", day1).allowed).toBe(true);
    const repeat = checkAndUnlockExplanationQuota(db, 1, "library:101", day1);
    expect(repeat.allowed).toBe(true);
    expect(repeat.alreadyUnlocked).toBe(true);
    expect(repeat.used).toBe(1);

    expect(checkAndUnlockExplanationQuota(db, 1, "library:102", day1).allowed).toBe(true);
    expect(checkAndUnlockExplanationQuota(db, 1, "library:103", day1).allowed).toBe(true);
    const fourth = checkAndUnlockExplanationQuota(db, 1, "library:104", day1);
    expect(fourth.allowed).toBe(false);
    expect(fourth.limit).toBe(3);

    // 3 lượt AI miễn phí / ngày
    expect(checkAndConsumeAiTurnQuota(db, 1, day1).allowed).toBe(true);
    expect(checkAndConsumeAiTurnQuota(db, 1, day1).allowed).toBe(true);
    expect(checkAndConsumeAiTurnQuota(db, 1, day1).allowed).toBe(true);
    expect(checkAndConsumeAiTurnQuota(db, 1, day1).allowed).toBe(false);

    // Sang ngày hôm sau (VN) reset toàn bộ hạn mức
    const day2 = day1 + 86_400_000;
    expect(checkAndConsumeSelfExamQuota(db, 1, day2).allowed).toBe(true);
  });

  it("tắt billing_enabled -> toàn bộ học sinh hưởng free_global không bị chặn", () => {
    const { db } = makeTestDb();
    updateStudentPlusSettings(db, { billingEnabled: false });
    const status = getStudentPlusStatus(db, 1);
    expect(status.billingEnabled).toBe(false);
    expect(status.isPlus).toBe(true);
    expect(status.source).toBe("free_global");
  });

  it("học sinh đã approved lớp của Admin (owner_id = 0) tự động hưởng Plus miễn phí (enrolled_class)", () => {
    const { db, sqlite } = makeTestDb();
    // Lớp giáo viên ngoài (owner_id = 5) không kích hoạt miễn phí Plus của Admin
    sqlite.exec(`INSERT INTO class_memberships (course_id, student_id, status) VALUES (11, 2, 'approved')`);
    expect(getStudentPlusStatus(db, 2).isPlus).toBe(false);

    // Lớp của Admin (owner_id = 0) đã duyệt -> tự động Plus miễn phí
    sqlite.exec(`INSERT INTO class_memberships (course_id, student_id, status) VALUES (10, 1, 'approved')`);
    const st1 = getStudentPlusStatus(db, 1);
    expect(st1.isPlus).toBe(true);
    expect(st1.source).toBe("enrolled_class");
  });
});

describe("studentPlusService — cộng dồn ngày Plus & SePay Webhook/IPN", () => {
  it("cộng dồn ngày Plus không làm mất ngày cũ còn lại", () => {
    const { db } = makeTestDb();
    const t0 = Date.UTC(2026, 11, 17, 5, 0, 0);
    const first = grantStudentPlusDays(db, { studentId: 1, deltaDays: 14, countAsPurchase: true, nowMs: t0 });
    expect(first.expiresAt).toBe(t0 + 14 * 86_400_000);

    // Sau 4 ngày mua thêm 150 ngày -> hạn mới = t0 + 14d + 150d = t0 + 164d
    const t1 = t0 + 4 * 86_400_000;
    const second = grantStudentPlusDays(db, { studentId: 1, deltaDays: 150, countAsPurchase: true, nowMs: t1 });
    expect(second.expiresAt).toBe(t0 + 164 * 86_400_000);
    expect(second.totalDaysPurchased).toBe(164);

    const status = getStudentPlusStatus(db, 1, t1);
    expect(status.isPlus).toBe(true);
    expect(status.source).toBe("subscription");
    expect(status.expiresAt).toBe(t0 + 164 * 86_400_000);
  });

  it("tạo đơn HT..., kiểm tra chéo 3 bảng, xử lý SePay Webhook (sai TK / thiếu tiền / đủ tiền / trùng lặp)", () => {
    const { db, sqlite } = makeTestDb();
    sqlite.exec(`INSERT INTO orders (order_code) VALUES ('HTEXISTING01')`);
    sqlite.exec(`INSERT INTO shuffle_credit_orders (order_code) VALUES ('HTEXISTING02')`);
    expect(isOrderCodeTakenAcrossAllTables(db, "HTEXISTING01")).toBe(true);
    expect(isOrderCodeTakenAcrossAllTables(db, "HTEXISTING02")).toBe(true);

    const created = createStudentPlusOrder(db, {
      studentId: 1,
      studentEmail: "a@hocsinh.vn",
      studentName: "Nguyễn Văn A",
      packageId: "plus14",
      bankBin: "970436",
      bankName: "Vietcombank",
      bankAccountNumber: "0123456789",
      bankAccountHolder: "NGUYEN VAN ADMIN",
      sepayConfigured: true,
    });
    expect(created.orderCode.startsWith("HT")).toBe(true);
    expect(created.orderCode.length).toBe(12);
    expect(created.amountVnd).toBe(39_000);
    expect(isOrderCodeTakenAcrossAllTables(db, created.orderCode)).toBe(true);

    // Sai tài khoản nhận
    const wrongAcc = tryFulfillSepayStudentPlusOrder(db, {
      orderCode: created.orderCode,
      txId: "tx-1",
      transferAmount: 39_000,
      incomingAccountNumber: "9999999999",
      ownerBankAccountNumber: "0123456789",
    });
    expect(wrongAcc.matched).toBe(true);
    expect(wrongAcc.logStatus).toBe("wrong_account");
    expect(getStudentPlusStatus(db, 1).isPlus).toBe(false);

    // Chuyển thiếu (20k / 39k)
    const underpaid = tryFulfillSepayStudentPlusOrder(db, {
      orderCode: created.orderCode,
      txId: "tx-2",
      transferAmount: 20_000,
      incomingAccountNumber: "0123456789",
      ownerBankAccountNumber: "0123456789",
    });
    expect(underpaid.logStatus).toBe("underpaid");
    expect(getStudentPlusStatus(db, 1).isPlus).toBe(false);

    // Chuyển nốt 19k -> đủ 39k -> tự kích hoạt +14 ngày Plus
    const fulfilled = tryFulfillSepayStudentPlusOrder(db, {
      orderCode: created.orderCode,
      txId: "tx-3",
      transferAmount: 19_000,
      incomingAccountNumber: "0123456789",
      ownerBankAccountNumber: "0123456789",
    });
    expect(fulfilled.logStatus).toBe("fulfilled");
    const afterPaid = getStudentPlusStatus(db, 1);
    expect(afterPaid.isPlus).toBe(true);
    expect(afterPaid.source).toBe("subscription");

    // Gửi lặp webhook -> duplicate, không cộng ngày lần 2
    const dup = tryFulfillSepayStudentPlusOrder(db, {
      orderCode: created.orderCode,
      txId: "tx-4",
      transferAmount: 39_000,
      incomingAccountNumber: "0123456789",
      ownerBankAccountNumber: "0123456789",
    });
    expect(dup.logStatus).toBe("duplicate");
    expect(getStudentPlusStatus(db, 1).expiresAt).toBe(afterPaid.expiresAt);
  });

  it("xử lý SePay PG IPN và duyệt tay thủ công an toàn (idempotent)", () => {
    const { db } = makeTestDb();
    const ord = createStudentPlusOrder(db, {
      studentId: 2,
      studentEmail: "b@hocsinh.vn",
      studentName: "Trần Thị B",
      packageId: "plus150",
      bankBin: "970436",
      bankName: "Vietcombank",
      bankAccountNumber: "0123456789",
      bankAccountHolder: "NGUYEN VAN ADMIN",
      sepayConfigured: true,
    });
    const ipn = tryFulfillSepayPgStudentPlusOrder(db, {
      orderCode: ord.orderCode,
      txId: "pg-1",
      paidAmountVnd: 119_000,
    });
    expect(ipn.logStatus).toBe("fulfilled");
    expect(getStudentPlusStatus(db, 2).isPlus).toBe(true);

    // Gọi adminMarkStudentPlusOrderPaid lại trên đơn đã paid -> không cộng trùng
    const manualAgain = adminMarkStudentPlusOrderPaid(db, ord.orderCode);
    expect(manualAgain.daysAdded).toBe(0);
  });
});
