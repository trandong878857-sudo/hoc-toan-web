import { describe, expect, mock, test } from "bun:test";
import { createHmac } from "node:crypto";

mock.module("./standalone/mail", () => ({
  sendActivationCodeEmail: async () => ({ ok: true }),
  sendClassInviteEmail: async () => ({ ok: true }),
  sendLoginCodeEmail: async () => ({ ok: true }),
}));

import * as schema from "./schema";
import { Actions, handleSepayWebhook } from "./actions";
import { createMigratedTestDb } from "./testDb";
import {
  currentSchoolYear,
  getStudentPlusSubscription,
  grantStudentPlusDays,
  previewTierUpgrade,
  updateStudentPlusSettings,
} from "./studentPlusService";
import type { Ctx } from "./standalone/shim";

const TEST_SECRET = "tier-fast-checkout-secret-0123456789";

function makeDb() {
  const { sqlite, db } = createMigratedTestDb({ foreignKeys: false });
  sqlite.exec("DELETE FROM teacher_payment_instructions");
  sqlite.exec(
    "UPDATE site_compliance_settings SET commerce_mode = 'live', enable_student_plus_sales = 1, enable_course_sales = 1, bank_bin = '', bank_name = '', bank_account_number = '', bank_account_holder = '' WHERE id = 1",
  );
  process.env.SEPAY_WEBHOOK_SECRET = TEST_SECRET;
  return { sqlite, db };
}

type TestDb = ReturnType<typeof makeDb>["db"];

function fakeCtx(db: TestDb, owner = false): Ctx {
  return {
    db: (() => db) as unknown as Ctx["db"],
    viewer: owner ? { isOwner: true } : undefined,
    invalidateQueries: () => {},
  } as unknown as Ctx;
}

function signWebhook(secret: string, timestamp: string, rawBody: string): string {
  return `sha256=${createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex")}`;
}

async function sendSepayWebhook(ctx: Ctx, payload: Record<string, unknown>) {
  const rawBody = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = signWebhook(TEST_SECRET, timestamp, rawBody);
  return handleSepayWebhook(ctx, rawBody, signature, timestamp);
}

describe("Module 1-4: VietQR 1 bước, 4 tầng quyền lợi, câu tương tự & nhảy tầng Pro-rata", () => {
  test("1. Đồng bộ 2 chiều ngân hàng Owner (saveComplianceConfig <-> savePaymentInstructions) sinh được qrPayload hợp lệ", async () => {
    const { db } = makeDb();
    const ownerCtx = fakeCtx(db, true);

    // (a) Lưu ở BillingAdminCenter (saveComplianceConfig) -> tự đồng bộ sang teacher_payment_instructions(0)
    await Actions.saveComplianceConfig.handler(ownerCtx, {
      commerceMode: "live",
      enableStudentPlusSales: true,
      bankBin: "970422",
      bankName: "MB Bank",
      bankAccountNumber: "0987654321",
      bankAccountHolder: "HKD HOC GI HOC DI",
    });

    const bankViaSettings = await Actions.getBankSettings.handler(ownerCtx, {});
    expect(bankViaSettings.bankBin).toBe("970422");
    expect(bankViaSettings.accountNumber).toBe("0987654321");

    // Tạo đơn Plus phải sinh được qrPayload hợp lệ chứa BIN + STK
    const order1 = await Actions.createGuestOrMemberPlusOrder.handler(fakeCtx(db), {
      packageId: "plus14",
      learnerName: "Nguyễn Minh An",
      learnerEmail: "minhan1@example.com",
      guestGrade: "12",
    });
    expect(order1.qrPayload).not.toBeNull();
    expect(order1.qrPayload).toContain("970422");
    expect(order1.qrPayload).toContain("0987654321");
    expect(order1.qrPayload).toContain(order1.orderCode);

    // (b) Lưu ngược từ savePaymentInstructions (teacherId = 0) -> tự đồng bộ sang site_compliance_settings
    await Actions.savePaymentInstructions.handler(ownerCtx, {
      paymentInstructions: "Chuyển khoản theo mã đơn",
      bankBin: "970436",
      bankName: "Vietcombank",
      accountNumber: "1122334455",
      accountHolder: "TRAN DONG",
    });

    const comp = await Actions.getPublicComplianceConfig.handler(fakeCtx(db), {});
    expect(comp.bankBin).toBe("970436");
    expect(comp.bankName).toBe("Vietcombank");
    expect(comp.bankAccountNumber).toBe("1122334455");
  });

  test("2. Khách chưa đăng nhập tạo đơn exam_only -> SePay webhook -> tự tạo tài khoản exam_only -> claimPaidCheckoutSession cấp sessionToken", async () => {
    const { db } = makeDb();
    const ownerCtx = fakeCtx(db, true);

    await Actions.saveComplianceConfig.handler(ownerCtx, {
      commerceMode: "live",
      enableStudentPlusSales: true,
      bankBin: "970422",
      bankName: "MB Bank",
      bankAccountNumber: "0987654321",
      bankAccountHolder: "HKD HOC GI HOC DI",
    });

    // Thêm gói Tầng 1: exam_only
    updateStudentPlusSettings(db, {
      packages: [
        { id: "exam_only_30", label: "Gói Luyện Đề Thuần", days: 30, amountVnd: 29_000, badge: "Tập trung", enabled: true, tier: "exam_only" },
        { id: "plus14", label: "Vé Nước Rút", days: 14, amountVnd: 39_000, badge: "", enabled: true, tier: "exam_pro" },
        { id: "plus150", label: "Gói Học Kỳ Plus", days: 150, amountVnd: 119_000, badge: "", enabled: true, tier: "self_paced_plus" },
      ],
    });

    const order = await Actions.createGuestOrMemberPlusOrder.handler(fakeCtx(db), {
      packageId: "exam_only_30",
      learnerName: "Khách Luyện Đề",
      learnerEmail: "khachmoi.exam@example.com",
      guestGrade: "11",
    });
    expect(order.qrPayload).not.toBeNull();
    expect(order.checkoutClaimToken).toBeTruthy();
    expect(order.emailExistedAtCreate).toBe(false);
    expect(order.packageTier).toBe("exam_only");

    // Giả lập SePay webhook chuyển đủ 29.000đ
    const wh = await sendSepayWebhook(fakeCtx(db), {
      id: 9001,
      gateway: "MBBank",
      transactionDate: "2026-12-20 10:00:00",
      accountNumber: "0987654321",
      subAccount: "",
      code: order.orderCode,
      content: `Thanh toan ${order.orderCode}`,
      transferType: "in",
      description: "",
      transferAmount: 29_000,
      accumulated: 0,
      referenceCode: "REF9001",
    });
    expect(wh.status).toBe(200);
    expect(wh.body.message).toBe("fulfilled");

    // Claim phiên đăng nhập 1 lần (Trường hợp A — email mới tạo)
    const claimed = await Actions.claimPaidCheckoutSession.handler(fakeCtx(db), {
      orderType: "student_plus",
      orderCode: order.orderCode,
      checkoutClaimToken: order.checkoutClaimToken!,
    });
    expect(claimed.paid).toBe(true);
    expect(claimed.requiresAuthVerification).toBe(false);
    expect(claimed.sessionToken).toBeTruthy();

    // 4. Đăng nhập bằng sessionToken vừa cấp nhận entitlements exam_only tắt hoàn toàn 2 cổng chặn mandatory
    const dash = await Actions.getStudentDashboardBySession.handler(fakeCtx(db), {
      sessionToken: claimed.sessionToken!,
    });
    expect(dash.profile.grade).toBe("11");
    expect(dash.profile.effectiveTier).toBe("exam_only");
    expect(dash.profile.learningMode).toBe("exam_only");
    expect(dash.profile.entitlements?.skipMandatoryCommitment).toBe(true);
    expect(dash.profile.entitlements?.skipMandatoryExamDate).toBe(true);
    expect(dash.profile.entitlements?.showTodayTab).toBe(false);
    expect(dash.profile.entitlements?.allowSimilarBankDrill).toBe(true);
    expect(dash.profile.entitlements?.allowAiSimilarGen).toBe(false);
  });

  test("3. Chống Account Takeover: khách gõ email tài khoản ĐÃ TỒN TẠI -> gói vẫn cộng nhưng claimPaidCheckoutSession từ chối cấp sessionToken", async () => {
    const { db } = makeDb();
    const ownerCtx = fakeCtx(db, true);
    await Actions.saveComplianceConfig.handler(ownerCtx, {
      commerceMode: "live",
      enableStudentPlusSales: true,
      bankBin: "970422",
      bankName: "MB Bank",
      bankAccountNumber: "0987654321",
      bankAccountHolder: "HKD HOC GI HOC DI",
    });

    // Tạo sẵn học sinh đã tồn tại trong DB
    const [existingStudent] = await db
      .insert(schema.students)
      .values({
        name: "Học Sinh Cũ",
        className: "12A1",
        email: "existing.user@example.com",
        accessCodeHash: "hash-existing-user",
        grade: "12",
        ownerId: 0,
      })
      .returning();
    expect(existingStudent).toBeDefined();

    // Người lạ chưa đăng nhập đặt đơn bằng email của tài khoản cũ
    const order = await Actions.createGuestOrMemberPlusOrder.handler(fakeCtx(db), {
      packageId: "plus14",
      learnerName: "Người Đặt Hộ",
      learnerEmail: "existing.user@example.com",
      guestGrade: "12",
    });
    expect(order.emailExistedAtCreate).toBe(true);
    expect(order.checkoutClaimToken).toBeTruthy();

    const wh = await sendSepayWebhook(fakeCtx(db), {
      id: 9002,
      gateway: "MBBank",
      transactionDate: "2026-12-20 10:05:00",
      accountNumber: "0987654321",
      subAccount: "",
      code: order.orderCode,
      content: `Chuyen khoan ${order.orderCode}`,
      transferType: "in",
      description: "",
      transferAmount: 39_000,
      accumulated: 0,
      referenceCode: "REF9002",
    });
    expect(wh.body.message).toBe("fulfilled");

    // Gói đã cộng vào đúng tài khoản cũ
    const sub = getStudentPlusSubscription(db, existingStudent!.id);
    expect(sub).not.toBeNull();
    expect(sub!.expiresAt).toBeGreaterThan(Date.now());

    // Nhưng claimPaidCheckoutSession TUYỆT ĐỐI KHÔNG cấp sessionToken trực tiếp
    const claimed = await Actions.claimPaidCheckoutSession.handler(fakeCtx(db), {
      orderType: "student_plus",
      orderCode: order.orderCode,
      checkoutClaimToken: order.checkoutClaimToken!,
    });
    expect(claimed.paid).toBe(true);
    expect(claimed.requiresAuthVerification).toBe(true);
    expect(claimed.sessionToken).toBeUndefined();
  });

  test("5. Sửa lỗi .limit(500): findAdaptiveDrill và getSelfPracticeSimilarQuestions trả đủ câu Toán 12 nằm sau dòng thứ 500", async () => {
    const { db } = makeDb();

    // Tạo học sinh + phiên
    const [stu] = await db
      .insert(schema.students)
      .values({
        name: "Học Sinh Lớp 12",
        className: "12A2",
        email: "hs12.drill@example.com",
        accessCodeHash: "hash-hs12-drill",
        grade: "12",
        ownerId: 0,
      })
      .returning();
    const sessionToken = "session-token-hs12-drill-0123456789abcdef";
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sessionToken));
    const tokenHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    await db.insert(schema.studentSessions).values({
      studentId: stu!.id,
      tokenHash,
      expiresAt: new Date(Date.now() + 86_400_000),
    });

    // Chèn 510 dòng question_adaptive_meta của Lớp 10 trước (vượt mốc 500 cũ)
    const metaBatch10: Array<typeof schema.questionAdaptiveMeta.$inferInsert> = [];
    for (let i = 1; i <= 510; i++) {
      metaBatch10.push({
        questionSource: "bank",
        questionId: 10_000 + i,
        knowledgeCodesJson: JSON.stringify(["10.1"]),
        difficultyLevel: 1,
        healthStatus: "ok",
      });
    }
    await db.insert(schema.questionAdaptiveMeta).values(metaBatch10);

    // Chèn 7 câu Ngân hàng Lớp 12 Bài 9 + meta nằm ở vị trí > 510
    const insertedBankIds: number[] = [];
    for (let i = 1; i <= 7; i++) {
      const [bq] = await db
        .insert(schema.bankQuestions)
        .values({
          ownerId: 0,
          grade: "Lớp 12",
          lesson: "Bài 9: Khoảng biến thiên và khoảng tứ phân vị",
          questionType: "multiple_choice",
          level: i <= 4 ? 1 : 2,
          promptTex: `Câu Toán 12 mẫu số ${i}: Tính giá trị $f(${i}) = ${i}x + 1$ tại $x=2$.`,
          optionsJson: JSON.stringify([`${2 * i + 1}`, `${2 * i}`, `${i + 2}`, `${3 * i}`]),
          answerTex: "A",
          explanationTex: `Thay $x=2$ ta được $f(${i}) = ${2 * i + 1}$.`,
          status: "approved",
          visibility: "public",
        })
        .returning();
      insertedBankIds.push(bq!.id);
      await db.insert(schema.questionAdaptiveMeta).values({
        questionSource: "bank",
        questionId: bq!.id,
        knowledgeCodesJson: JSON.stringify(["12.9"]),
        difficultyLevel: bq!.level,
        healthStatus: "ok",
      });
    }

    const wrongQuestionId = insertedBankIds[6]!; // Câu mức 2 làm sai

    // (a) adaptiveRecordAttempt -> findAdaptiveDrill phải trả đủ 3 câu Toán 12 (trước đây trả [] do .limit(500))
    const attemptRes = await Actions.adaptiveRecordAttempt.handler(fakeCtx(db), {
      sessionToken,
      sourceType: "exam",
      questionSource: "bank",
      questionId: wrongQuestionId,
      knowledgeCode: "12.9",
      selectedOption: "B",
      isCorrect: false,
      timeSpentMs: 18_000,
      answerChanges: 0,
      hintsUsed: 0,
    });
    expect(attemptRes.drill.length).toBeGreaterThanOrEqual(3);
    expect(attemptRes.drill.every((d) => d.questionId !== wrongQuestionId)).toBe(true);

    // (b) getSelfPracticeSimilarQuestions trả đủ 5 câu tương tự Toán 12
    const similarRes = await Actions.getSelfPracticeSimilarQuestions.handler(fakeCtx(db), {
      sessionToken,
      sourceKind: "bank",
      questionId: wrongQuestionId,
      count: 5,
      mode: "bank_first",
    });
    expect(similarRes.bankCount).toBe(5);
    expect(similarRes.items).toHaveLength(5);
    expect(similarRes.items.every((item) => item.questionId !== wrongQuestionId)).toBe(true);
  });

  test("6. previewTierUpgrade tính đúng credit 100% trong 48h đầu, Pro-rata sau 48h, sàn >= 10.000đ và cảnh báo nước rút", async () => {
    const { db } = makeDb();
    updateStudentPlusSettings(db, {
      packages: [
        { id: "exam_only_30", label: "Gói Luyện Đề Thuần", days: 30, amountVnd: 29_000, badge: "", enabled: true, tier: "exam_only" },
        { id: "plus14", label: "Gói Luyện Đề Pro", days: 30, amountVnd: 39_000, badge: "", enabled: true, tier: "exam_pro" },
        { id: "plus150", label: "Gói Học Kỳ Plus", days: 150, amountVnd: 119_000, badge: "", enabled: true, tier: "self_paced_plus" },
      ],
    });

    const baseNow = Date.parse("2026-10-01T08:00:00+07:00");
    const [stu] = await db
      .insert(schema.students)
      .values({
        name: "Học Sinh Nhảy Tầng",
        className: "12A3",
        email: "upgrade@example.com",
        accessCodeHash: "hash-upgrade",
        grade: "12",
        upcomingExamDate: "2026-10-10", // còn 9 ngày (< 14 ngày -> sprintWarning)
        ownerId: 0,
      })
      .returning();

    // Học sinh vừa mua gói exam_only 29.000đ / 30 ngày tại baseNow
    grantStudentPlusDays(db, {
      studentId: stu!.id,
      deltaDays: 30,
      countAsPurchase: true,
      activeTier: "exam_only",
      paidAmountVnd: 29_000,
      durationDays: 30,
      schoolYear: currentSchoolYear(baseNow),
      nowMs: baseNow,
    });

    // (a) Trong 48 giờ đầu (+12h) và nộp <= 3 đề -> khấu trừ 100% = 29.000đ
    const preview48h = previewTierUpgrade(db, {
      studentId: stu!.id,
      targetPackageId: "plus14", // 39.000đ
      nowMs: baseNow + 12 * 3600_000,
    });
    expect(preview48h.allowed).toBe(true);
    expect(preview48h.creditRule).toBe("full_48h");
    expect(preview48h.creditVnd).toBe(29_000);
    expect(preview48h.payableVnd).toBe(10_000); // 39k - 29k = 10k (>= sàn 10.000đ)

    // (b) Sau 48 giờ (đã dùng 15/30 ngày -> còn 50%) -> Pro-rata = floor(29000 * 0.5 / 1000) * 1000 = 14.000đ
    const previewProRata = previewTierUpgrade(db, {
      studentId: stu!.id,
      targetPackageId: "plus150", // 119.000đ, 150 ngày
      nowMs: baseNow + 15 * 86_400_000,
    });
    expect(previewProRata.allowed).toBe(true);
    expect(previewProRata.creditRule).toBe("pro_rata");
    expect(previewProRata.creditVnd).toBe(14_000);
    expect(previewProRata.payableVnd).toBe(105_000);

    // (c) Cảnh báo nước rút khi còn < 14 ngày tới ngày thi và nâng lên gói dài hạn >= 150 ngày
    const previewSprint = previewTierUpgrade(db, {
      studentId: stu!.id,
      targetPackageId: "plus150",
      nowMs: baseNow + 24 * 3600_000, // 2026-10-02, cách 2026-10-10 chỉ 8 ngày
    });
    expect(previewSprint.sprintWarning).toBe(true);

    // (d) Không cho hạ tầng hoặc mua tự động class_full
    const previewClass = previewTierUpgrade(db, {
      studentId: stu!.id,
      targetPackageId: "class_full",
      nowMs: baseNow + 24 * 3600_000,
    });
    expect(previewClass.allowed).toBe(false);
    expect(previewClass.requiresClassCode).toBe(true);
  });
});
