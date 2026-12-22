import { describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import * as schema from "./schema";
import { Actions, handleSepayWebhook } from "./actions";
import { createMigratedTestDb } from "./testDb";
import {
  buildRobotsTxt,
  buildSitemapXml,
  clearSitemapCache,
  injectRouteSeoHtml,
  resolveRouteSeoMeta,
} from "./seoService";
import { getOrInitTeacherShuffleWallet } from "./shuffleService";
import {
  reconcilePendingOrdersWithSepayApi,
  resetSepayReconcileThrottle,
} from "./sepayReconcile";
import { deliverMail } from "./standalone/mail";
import type { Ctx } from "./standalone/shim";

const TEST_SECRET = "phase2-sepay-secret-0123456789abcdef";

function makeDb() {
  const { sqlite, db } = createMigratedTestDb({ foreignKeys: false });
  sqlite.exec("DELETE FROM teacher_payment_instructions");
  sqlite.exec(
    "UPDATE site_compliance_settings SET commerce_mode = 'live', enable_student_plus_sales = 1, enable_course_sales = 1 WHERE id = 1",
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

describe("Giai đoạn 2: Voucher/Đại sứ GV, SEO, Xem thử 5 câu, Failover Mail & Đối soát bù SePay", () => {
  test("1. Mã giảm giá % + fixed_vnd + chặn vượt max_uses + thưởng lượt trộn đề cho Đại sứ GV khi đơn paid", async () => {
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

    // Tạo giáo viên đại sứ trong bảng teachers
    const [teacher] = await db
      .insert(schema.teachers)
      .values({
        name: "Thầy Đông Đại Sứ",
        email: "thaydong.affiliate@example.com",
        status: "approved",
      })
      .returning();
    expect(teacher).toBeDefined();

    // Tạo mã % gắn Đại sứ GV: giảm 20%, maxUses = 1, thưởng 5 lượt trộn đề / đơn paid
    await Actions.savePromoCodeAdmin.handler(ownerCtx, {
      code: "THAYDONG20",
      label: "Ưu đãi thầy Đông giảm 20%",
      discountKind: "percent",
      discountValue: 20,
      applicableScopes: "student_plus",
      maxUses: 1,
      maxUsesPerEmail: 2,
      affiliateTeacherId: teacher!.id,
      rewardTeacherCredits: 5,
      rewardCommissionPercent: 10,
      enabled: true,
    });

    // Tạo mã fixed_vnd kiểm tra khóa sàn VietQR >= 10.000đ
    await Actions.savePromoCodeAdmin.handler(ownerCtx, {
      code: "GIAM35K",
      label: "Giảm thẳng 35.000đ",
      discountKind: "fixed_vnd",
      discountValue: 35_000,
      applicableScopes: "student_plus",
      enabled: true,
    });

    // Kiểm tra mã % trên gói 119.000đ (plus150): 20% = 23.800 -> làm tròn 23.000đ -> còn 96.000đ
    const vPct = await Actions.validatePromoCode.handler(fakeCtx(db), {
      code: "thaydong20",
      scope: "student_plus",
      packageId: "plus150",
      buyerEmail: "hs.promo1@example.com",
    });
    expect(vPct.valid).toBe(true);
    expect(vPct.originalAmountVnd).toBe(119_000);
    expect(vPct.discountAmountVnd).toBe(23_000);
    expect(vPct.finalAmountVnd).toBe(96_000);

    // Kiểm tra mã fixed_vnd 35k trên gói 39k (plus14): phải khóa sàn 10.000đ!
    const vFixed = await Actions.validatePromoCode.handler(fakeCtx(db), {
      code: "GIAM35K",
      scope: "student_plus",
      packageId: "plus14",
    });
    expect(vFixed.valid).toBe(true);
    expect(vFixed.finalAmountVnd).toBe(10_000);
    expect(vFixed.discountAmountVnd).toBe(29_000);

    // Tạo đơn thật với mã THAYDONG20 -> số tiền VietQR đúng 96.000đ
    const order = await Actions.createGuestOrMemberPlusOrder.handler(fakeCtx(db), {
      packageId: "plus150",
      learnerName: "Học Sinh Áp Mã",
      learnerEmail: "hs.promo1@example.com",
      guestGrade: "12",
      promoCode: "THAYDONG20",
    });
    expect(order.amountVnd).toBe(96_000);
    expect(order.discountAmountVnd).toBe(23_000);
    expect(order.promoCode).toBe("THAYDONG20");

    // Khi đơn còn pending, mã chưa bị trừ maxUses
    const stillValidPending = await Actions.validatePromoCode.handler(fakeCtx(db), {
      code: "THAYDONG20",
      scope: "student_plus",
      packageId: "plus150",
      buyerEmail: "hs.khac@example.com",
    });
    expect(stillValidPending.valid).toBe(true);

    // SePay báo paid 96.000đ -> kích hoạt gói + cộng 5 lượt trộn đề vào ví thầy Đông
    const wh = await sendSepayWebhook(fakeCtx(db), {
      id: 77001,
      gateway: "MBBank",
      transactionDate: "2026-12-22 10:00:00",
      accountNumber: "0987654321",
      subAccount: "",
      code: order.orderCode,
      content: `Chuyen khoan ${order.orderCode}`,
      transferType: "in",
      description: "",
      transferAmount: 96_000,
      accumulated: 0,
      referenceCode: "REF77001",
    });
    expect(wh.body.message).toBe("fulfilled");

    // Kiểm tra ví thầy Đông nhận đúng +5 lượt trộn đề
    const wallet = getOrInitTeacherShuffleWallet(db, { teacherId: teacher!.id, email: teacher!.email });
    expect(wallet.credits).toBe(5);

    // Sau khi paid, maxUses = 1 đã chạm trần -> chặn đơn mới
    const blockedAfterMax = await Actions.validatePromoCode.handler(fakeCtx(db), {
      code: "THAYDONG20",
      scope: "student_plus",
      packageId: "plus150",
      buyerEmail: "hs.thu2@example.com",
    });
    expect(blockedAfterMax.valid).toBe(false);

    // Thống kê Admin hiển thị đúng 1 đơn paid, doanh thu 96.000đ và 5 lượt đã thưởng
    const overview = await Actions.listPromoCodesAdmin.handler(ownerCtx, {});
    const row = overview.promos.find((p) => p.code === "THAYDONG20");
    expect(row?.paidOrdersCount).toBe(1);
    expect(row?.totalRevenueVnd).toBe(96_000);
    expect(row?.totalRewardedCredits).toBe(5);
    expect(row?.totalCommissionVnd).toBe(9_000); // floor(96000*10%/1000)*1000
  });

  test("2. SEO Google tự động: robots.txt, sitemap.xml chuẩn XML và injectRouteSeoHtml có OG + JSON-LD", async () => {
    const { db } = makeDb();
    clearSitemapCache();

    await db.insert(schema.courses).values({
      id: 101,
      ownerId: 0,
      title: "Bộ 20 Đề Thi Thử Toán 12",
      grade: "12",
      priceVnd: 99_000,
      status: "published",
    });
    await db.insert(schema.libraryExams).values({
      id: 202,
      ownerId: 0,
      title: "Đề Thi Thử TN THPT 2027 — Tây Ninh",
      schoolYear: "2026-2027",
      province: "Tây Ninh",
      school: "THPT Chuyên Hoàng Lê Kha",
      examType: "tn_thpt",
      status: "published",
      visibility: "public",
      ownerApproved: 1,
    });

    const robots = buildRobotsTxt("https://hocgihocdi.online");
    expect(robots).toContain("Allow: /bang-gia");
    expect(robots).toContain("Disallow: /casio-proxy/");
    expect(robots).toContain("Sitemap: https://hocgihocdi.online/sitemap.xml");

    const xml = buildSitemapXml(db, "https://hocgihocdi.online");
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain("<loc>https://hocgihocdi.online/bang-gia</loc>");
    expect(xml).toContain("<loc>https://hocgihocdi.online/?course=101</loc>");
    expect(xml).toContain("<loc>https://hocgihocdi.online/?library=1&amp;exam=202</loc>");

    const meta = resolveRouteSeoMeta(db, "/bang-gia", "https://hocgihocdi.online");
    expect(meta).not.toBeNull();
    const baseHtml = "<!doctype html><html><head><title>App</title></head><body></body></html>";
    const injected = injectRouteSeoHtml(baseHtml, meta!);
    expect(injected).toContain('property="og:title"');
    expect(injected).toContain('rel="canonical" href="https://hocgihocdi.online/bang-gia"');
    expect(injected).toContain('type="application/ld+json"');
    expect(injected).toContain("AggregateOffer");
  });

  test("3. getCourseOrPackPreview chỉ trả tối đa 5 câu đầu và cắt sạch câu 6+ cùng lời giải câu 6+", async () => {
    const { db } = makeDb();

    const [course] = await db
      .insert(schema.courses)
      .values({
        ownerId: 0,
        title: "Bộ Đề Luyện Thi Toán 12 Trả Phí",
        grade: "Lớp 12",
        priceVnd: 149_000,
        status: "published",
      })
      .returning();
    const [lesson] = await db
      .insert(schema.lessons)
      .values({
        courseId: course!.id,
        title: "Đề số 1",
        summary: "Đề luyện tập tổng hợp",
        position: 1,
      })
      .returning();

    for (let i = 1; i <= 12; i++) {
      await db.insert(schema.questions).values({
        lessonId: lesson!.id,
        prompt: `Câu hỏi số ${i}: Tính giá trị của $2x + ${i}$ tại $x = 1$.`,
        optionA: `${2 + i}`,
        optionB: `${3 + i}`,
        optionC: `${4 + i}`,
        optionD: `${5 + i}`,
        correctIndex: 0,
        explanation: `BI_MAT_LOI_GIAI_CAU_${i}`,
        topic: "Đại số",
        position: i,
      });
    }

    const preview = await Actions.getCourseOrPackPreview.handler(fakeCtx(db), {
      courseId: course!.id,
    });
    expect(preview.totalQuestions).toBe(12);
    expect(preview.questions).toHaveLength(5);
    const serialized = JSON.stringify(preview);
    expect(serialized).toContain("BI_MAT_LOI_GIAI_CAU_5");
    expect(serialized).not.toContain("BI_MAT_LOI_GIAI_CAU_6");
    expect(serialized).not.toContain("BI_MAT_LOI_GIAI_CAU_12");
  });

  test("4. Chuỗi gửi mail 3 tầng failover: Tầng 1 (Resend 429) -> Tầng 2 (Brevo OK); cả 1 & 2 lỗi -> Tầng 3 (SMTP OK)", async () => {
    const prevEnv = {
      SMTP_TEST_MODE: process.env.SMTP_TEST_MODE,
      RESEND_API_KEY: process.env.RESEND_API_KEY,
      BREVO_API_KEY: process.env.BREVO_API_KEY,
      MAIL_FROM: process.env.MAIL_FROM,
    };
    try {
      process.env.SMTP_TEST_MODE = "0";
      process.env.RESEND_API_KEY = "re_test_key";
      process.env.BREVO_API_KEY = "xkeysib_test_key";
      process.env.MAIL_FROM = "Học Gì Học Đi <noreply@mail.hocgihocdi.online>";

      // Case A: Resend trả 429 -> tự động chuyển sang Brevo thành công
      const callsA: string[] = [];
      const resA = await deliverMail({
        to: "student@example.com",
        subject: "Test Failover A",
        text: "Hello",
        html: "<p>Hello</p>",
        logLabel: "test-a",
        fetchFn: (async (url: string | URL | Request) => {
          const u = String(url);
          callsA.push(u);
          if (u.includes("resend.com")) return new Response("rate limit", { status: 429 });
          if (u.includes("brevo.com")) return new Response(JSON.stringify({ messageId: "b-1" }), { status: 201 });
          return new Response("unexpected", { status: 500 });
        }) as typeof fetch,
      });
      expect(resA.ok).toBe(true);
      expect(resA.provider).toBe("brevo");
      expect(callsA.length).toBe(2);

      // Case B: Cả Resend và Brevo đều lỗi -> rơi xuống Tầng 3 (SMTP) thành công
      let smtpSentTo = "";
      const resB = await deliverMail({
        to: "student2@example.com",
        subject: "Test Failover B",
        text: "Hello 2",
        html: "<p>Hello 2</p>",
        logLabel: "test-b",
        fetchFn: (async () => new Response("server down", { status: 503 })) as unknown as typeof fetch,
        smtpSendFn: async (msg) => {
          smtpSentTo = msg.to;
        },
      });
      expect(resB.ok).toBe(true);
      expect(resB.provider).toBe("smtp");
      expect(smtpSentTo).toBe("student2@example.com");
    } finally {
      process.env.SMTP_TEST_MODE = prevEnv.SMTP_TEST_MODE;
      process.env.RESEND_API_KEY = prevEnv.RESEND_API_KEY;
      process.env.BREVO_API_KEY = prevEnv.BREVO_API_KEY;
      process.env.MAIL_FROM = prevEnv.MAIL_FROM;
    }
  });

  test("5. SePay Catch-up Poller khớp bù đơn bị lỡ webhook và tuyệt đối không cộng đúp", async () => {
    const { db } = makeDb();
    const ownerCtx = fakeCtx(db, true);
    resetSepayReconcileThrottle();

    await Actions.saveComplianceConfig.handler(ownerCtx, {
      commerceMode: "live",
      enableStudentPlusSales: true,
      bankBin: "970422",
      bankName: "MB Bank",
      bankAccountNumber: "0987654321",
      bankAccountHolder: "HKD HOC GI HOC DI",
    });

    // Tạo đơn Plus bị lỡ webhook (trạng thái vẫn là pending)
    const order = await Actions.createGuestOrMemberPlusOrder.handler(fakeCtx(db), {
      packageId: "plus14",
      learnerName: "Học Sinh Mất Điện",
      learnerEmail: "matdien@example.com",
      guestGrade: "12",
    });
    expect(order.status).toBe("pending");

    const mockSepayApiFetch = (async () =>
      new Response(
        JSON.stringify({
          status: 200,
          transactions: [
            {
              id: 88001,
              bank_brand_name: "MBBank",
              account_number: "0987654321",
              transaction_date: "2026-12-22 11:00:00",
              amount_in: "39000.00",
              amount_out: "0.00",
              transaction_content: `Thanh toan don ${order.orderCode}`,
              reference_number: "FT88001",
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      )) as unknown as typeof fetch;

    // Lần 1: kéo bù thành công 1 đơn
    const run1 = await reconcilePendingOrdersWithSepayApi(fakeCtx(db), {
      apiToken: "sepay-read-token-test",
      fetchFn: mockSepayApiFetch,
      bypassThrottle: true,
    });
    expect(run1.ran).toBe(true);
    expect(run1.fulfilledCount).toBe(1);

    // Xác nhận đơn đã thành paid & claim được session
    const claimed = await Actions.claimPaidCheckoutSession.handler(fakeCtx(db), {
      orderType: "student_plus",
      orderCode: order.orderCode,
      checkoutClaimToken: order.checkoutClaimToken!,
    });
    expect(claimed.paid).toBe(true);
    expect(claimed.sessionToken).toBeTruthy();

    // Lần 2: không còn đơn pending -> không gọi ra SePay nữa (0 network call)
    let calledAgain = false;
    const run2 = await reconcilePendingOrdersWithSepayApi(fakeCtx(db), {
      apiToken: "sepay-read-token-test",
      fetchFn: (async () => {
        calledAgain = true;
        return new Response("{}", { status: 200 });
      }) as unknown as typeof fetch,
      bypassThrottle: true,
    });
    expect(run2.ran).toBe(false);
    expect(run2.reason).toBe("no_pending_orders");
    expect(calledAgain).toBe(false);

    // Kể cả webhook thật đến muộn sau khi poller đã khớp bù -> trả duplicate, tuyệt đối không cộng đúp!
    const lateWebhook = await sendSepayWebhook(fakeCtx(db), {
      id: 88001,
      gateway: "MBBank",
      transactionDate: "2026-12-22 11:00:00",
      accountNumber: "0987654321",
      subAccount: "",
      code: order.orderCode,
      content: `Thanh toan don ${order.orderCode}`,
      transferType: "in",
      description: "",
      transferAmount: 39_000,
      accumulated: 0,
      referenceCode: "FT88001",
    });
    expect(lateWebhook.body.message).toBe("duplicate");
  });
});
