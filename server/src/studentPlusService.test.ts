import { describe, expect, it } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import {
  adminMarkStudentPlusOrderPaid,
  checkAndConsumeAiTurnQuota,
  checkAndConsumeSelfExamQuota,
  checkAndOpenDeepQuestionQuota,
  checkAndUnlockExplanationQuota,
  createStudentPlusOrder,
  ensureStudentPlusSchema,
  getOrCreateStepTutorSession,
  getStudentPlusStatus,
  grantStudentPlusDays,
  isOrderCodeTakenAcrossAllTables,
  markStepTutorSessionUnderstood,
  saveStepTutorSession,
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

  it("hạn mức Trợ giảng Hỏi sâu tính theo từng câu/video, không trừ thêm lượt trong cùng câu, và báo NEED_PLUS_UPGRADE", () => {
    const { db } = makeTestDb();
    const now = Date.now();

    // Tài khoản miễn phí: mặc định 1 câu/ngày
    const open1 = checkAndOpenDeepQuestionQuota(db, 1, "bank:101", now);
    expect(open1.allowed).toBe(true);
    expect(open1.alreadyOpened).toBe(false);
    expect(open1.used).toBe(1);

    // Hỏi tiếp lượt 2, 3 trong CÙNG câu bank:101 -> KHÔNG trừ sang câu mới
    const reopen1 = checkAndOpenDeepQuestionQuota(db, 1, "bank:101", now);
    expect(reopen1.allowed).toBe(true);
    expect(reopen1.alreadyOpened).toBe(true);
    expect(reopen1.used).toBe(1);

    // Chuyển sang câu/video thứ 2 trong ngày -> chặn và báo NEED_PLUS_UPGRADE
    const open2 = checkAndOpenDeepQuestionQuota(db, 1, "video:12", now);
    expect(open2.allowed).toBe(false);
    expect(open2.reason).toBe("NEED_PLUS_UPGRADE");

    // Nâng cấp Plus -> mở ngay câu thứ 2 (hạn mức 25 câu/ngày)
    grantStudentPlusDays(db, { studentId: 1, deltaDays: 14, nowMs: now });
    const open2Plus = checkAndOpenDeepQuestionQuota(db, 1, "video:12", now);
    expect(open2Plus.allowed).toBe(true);
    expect(open2Plus.used).toBe(2);
    expect(open2Plus.limit).toBe(25);

    // Lưu phiên hỏi sâu, tăng off_topic_strikes và đánh dấu Đã hiểu
    const sess = getOrCreateStepTutorSession(db, {
      studentId: 1,
      targetKind: "video",
      targetId: 12,
      videoTimestampSec: 95,
    });
    saveStepTutorSession(db, {
      sessionId: sess.id,
      studentId: 1,
      messages: [
        { role: "student", text: "Sao đặt u = x?", at: now },
        { role: "tutor", text: "Vì đạo hàm của x đơn giản hơn.", onTopic: true, at: now + 10 },
      ],
      offTopicStrikes: 0,
      lockedUntil: null,
    });
    markStepTutorSessionUnderstood(db, { sessionId: sess.id, studentId: 1 });
    const reloaded = getOrCreateStepTutorSession(db, {
      studentId: 1,
      targetKind: "video",
      targetId: 12,
      sessionId: sess.id,
    });
    expect(reloaded.understood).toBe(true);
    expect(reloaded.messages.length).toBe(2);
    expect(reloaded.videoTimestampSec).toBe(95);
  });
});
