// Test thanh toán SePay (migration 0052) trên DB giả lập (bun:sqlite :memory:).
// Mail thật được thay bằng mock.module("./standalone/mail") — ghi vào
// outbox trên globalThis thay vì gửi SMTP. Webhook HMAC dùng secret
// test qua biến môi trường SEPAY_WEBHOOK_SECRET (loadSepayWebhookSecret
// ưu tiên env). Chạy: bun test server/src/sepayActions.test.ts
import { describe, expect, mock, test } from "bun:test";
import { createHmac } from "node:crypto";

type MailMsg = { email: string; courseTitle: string; activationCode: string };

function outbox(): MailMsg[] {
  const g = globalThis as unknown as { __sepayTestOutbox?: MailMsg[] };
  g.__sepayTestOutbox ??= [];
  return g.__sepayTestOutbox;
}

// mock.module được Bun hoist lên trước mọi import nên actions.ts sẽ
// nhận bản mock này thay vì mail.ts thật.
mock.module("./standalone/mail", () => ({
  sendActivationCodeEmail: async (opts: { email: string; courseTitle: string; activationCode: string }) => {
    outbox().push({ email: opts.email, courseTitle: opts.courseTitle, activationCode: opts.activationCode });
    return { ok: true };
  },
  sendClassInviteEmail: async () => ({ ok: true }),
  sendLoginCodeEmail: async () => ({ ok: true }),
}));

import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { eq } from "drizzle-orm";
import * as schema from "./schema";
import { Actions, handleSepayWebhook } from "./actions";
import type { Ctx } from "./standalone/shim";

const TEST_SECRET = "sepay-test-secret-0123456789abcdef";

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function makeDb() {
  const sqlite = new Database(":memory:");
  sqlite.exec(`CREATE TABLE courses (id INTEGER PRIMARY KEY, owner_id INTEGER NOT NULL DEFAULT 0, title TEXT NOT NULL, grade TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', price_vnd INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'draft', class_code TEXT, auto_approve INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE orders (id INTEGER PRIMARY KEY, course_id INTEGER NOT NULL, learner_name TEXT NOT NULL, learner_email TEXT NOT NULL, amount_vnd INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', order_code TEXT, expires_at INTEGER, claimed_paid_at INTEGER, sepay_transaction_id TEXT, activation_code_id INTEGER, paid_via TEXT NOT NULL DEFAULT 'manual', created_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE UNIQUE INDEX orders_order_code_unique ON orders (order_code) WHERE order_code IS NOT NULL`);
  sqlite.exec(`CREATE TABLE activation_codes (id INTEGER PRIMARY KEY, course_id INTEGER NOT NULL, code_hash TEXT NOT NULL UNIQUE, code_plain TEXT NOT NULL, disabled INTEGER NOT NULL DEFAULT 0, used_by_student_id INTEGER, used_at INTEGER, created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE teacher_payment_instructions (teacher_id INTEGER PRIMARY KEY, payment_instructions TEXT NOT NULL DEFAULT '', bank_name TEXT NOT NULL DEFAULT '', bank_bin TEXT NOT NULL DEFAULT '', bank_account_number TEXT NOT NULL DEFAULT '', bank_account_holder TEXT NOT NULL DEFAULT '', updated_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE lessons (id INTEGER PRIMARY KEY, course_id INTEGER NOT NULL, title TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '', position INTEGER NOT NULL DEFAULT 0, duration_minutes INTEGER NOT NULL DEFAULT 0, video_blob_key TEXT, video_url TEXT, created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE questions (id INTEGER PRIMARY KEY, lesson_id INTEGER NOT NULL, prompt TEXT NOT NULL, option_a TEXT NOT NULL, option_b TEXT NOT NULL, option_c TEXT NOT NULL, option_d TEXT NOT NULL, correct_index INTEGER NOT NULL, explanation TEXT NOT NULL DEFAULT '', topic TEXT NOT NULL DEFAULT 'Chưa phân loại', position INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE sepay_webhook_logs (id INTEGER PRIMARY KEY, sepay_transaction_id TEXT NOT NULL UNIQUE, order_id INTEGER, status TEXT NOT NULL, amount INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', payload_json TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE students (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, class_name TEXT NOT NULL DEFAULT '',
    email TEXT, access_code_hash TEXT NOT NULL, password_hash TEXT, owner_id INTEGER NOT NULL DEFAULT 0,
    province TEXT NOT NULL DEFAULT '', ward TEXT NOT NULL DEFAULT '', school_name TEXT NOT NULL DEFAULT '',
    school_id INTEGER, grade TEXT NOT NULL DEFAULT '', latest_math_score REAL, purpose TEXT NOT NULL DEFAULT '',
    exam_interests TEXT NOT NULL DEFAULT '[]', profile_completed INTEGER NOT NULL DEFAULT 0,
    push_reminder_enabled INTEGER NOT NULL DEFAULT 1, push_reminder_time TEXT NOT NULL DEFAULT '19:00',
    push_exam_reminders INTEGER NOT NULL DEFAULT 1, push_announcements INTEGER NOT NULL DEFAULT 1,
    last_push_reminder_date TEXT, theme_mode TEXT NOT NULL DEFAULT 'light', recent_math_score REAL, recent_math_score_label TEXT NOT NULL DEFAULT '', academic_tier TEXT NOT NULL DEFAULT '', strong_domains_json TEXT NOT NULL DEFAULT '[]', weak_domains_json TEXT NOT NULL DEFAULT '[]', intake_completed INTEGER NOT NULL DEFAULT 0, intake_ai_note TEXT NOT NULL DEFAULT '', commitment_completed INTEGER NOT NULL DEFAULT 0, target_math_score REAL, current_algebra_code TEXT NOT NULL DEFAULT '', current_geometry_code TEXT NOT NULL DEFAULT '', progress_anchored_at INTEGER, upcoming_exam_kind TEXT NOT NULL DEFAULT '', upcoming_exam_date TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE student_sessions (
    id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL, token_hash TEXT NOT NULL,
    expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`CREATE TABLE site_compliance_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1), commerce_mode TEXT NOT NULL DEFAULT 'live',
    enable_student_plus_sales INTEGER NOT NULL DEFAULT 1, enable_teacher_plan_sales INTEGER NOT NULL DEFAULT 1,
    enable_course_sales INTEGER NOT NULL DEFAULT 1, entity_type TEXT NOT NULL DEFAULT 'Hộ kinh doanh',
    legal_name TEXT NOT NULL DEFAULT '', registration_number TEXT NOT NULL DEFAULT '', tax_code TEXT NOT NULL DEFAULT '',
    issue_date TEXT NOT NULL DEFAULT '', issued_by TEXT NOT NULL DEFAULT '', registered_address TEXT NOT NULL DEFAULT '',
    representative_name TEXT NOT NULL DEFAULT '', representative_title TEXT NOT NULL DEFAULT '',
    contact_phone TEXT NOT NULL DEFAULT '', contact_email TEXT NOT NULL DEFAULT '',
    hosting_disclosure TEXT NOT NULL DEFAULT '', bank_name TEXT NOT NULL DEFAULT '', bank_branch TEXT NOT NULL DEFAULT '',
    bank_account_number TEXT NOT NULL DEFAULT '', bank_account_holder TEXT NOT NULL DEFAULT '',
    bct_verified INTEGER NOT NULL DEFAULT 0, bct_profile_url TEXT NOT NULL DEFAULT '',
    bct_custom_html TEXT NOT NULL DEFAULT '', updated_at INTEGER NOT NULL DEFAULT 0)`);
  sqlite.exec(`INSERT INTO site_compliance_settings (id, commerce_mode) VALUES (1, 'live')`);
  return drizzle(sqlite, { schema });
}

type TestDb = ReturnType<typeof makeDb>;

function fakeCtx(db: TestDb, owner = false): Ctx {
  return {
    db: (() => db) as unknown as Ctx["db"],
    viewer: owner ? { isOwner: true } : undefined,
    invalidateQueries: () => {},
  } as unknown as Ctx;
}

async function addCourse(db: TestDb, id = 1, priceVnd = 399000) {
  await db.insert(schema.courses).values({ id, ownerId: 0, title: "TOÁN 12 THPT", grade: "12", priceVnd, status: "published" });
}

async function addBank(db: TestDb, patch: Partial<typeof schema.teacherPaymentInstructions.$inferInsert> = {}) {
  await db.insert(schema.teacherPaymentInstructions).values({
    teacherId: 0, paymentInstructions: "Chuyển khoản rồi chờ mã.",
    bankName: "Ngân hàng TMCP Ngoại thương Việt Nam", bankBin: "970436",
    bankAccountNumber: "0123456789", bankAccountHolder: "NGUYEN VAN A",
    ...patch,
  });
}

function resetOutbox() {
  (globalThis as unknown as { __sepayTestOutbox?: MailMsg[] }).__sepayTestOutbox = [];
  process.env.SEPAY_WEBHOOK_SECRET = TEST_SECRET;
}

function signWebhook(secret: string, timestamp: string, rawBody: string): string {
  return `sha256=${createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex")}`;
}

function webhookPayload(patch: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 1001, gateway: "Vietcombank", transactionDate: "2026-12-10 19:30:00",
    accountNumber: "0123456789", subAccount: "", code: null,
    content: "Chuyen khoan mua khoa", transferType: "in", description: "",
    transferAmount: 399000, accumulated: 0, referenceCode: "REF1001",
    ...patch,
  };
}

async function callWebhook(ctx: Ctx, payload: Record<string, unknown>, opts: { secret?: string; timestamp?: string } = {}) {
  const rawBody = JSON.stringify(payload);
  const timestamp = opts.timestamp ?? String(Math.floor(Date.now() / 1000));
  const signature = opts.secret === undefined ? null : signWebhook(opts.secret, timestamp, rawBody);
  return handleSepayWebhook(ctx, rawBody, signature, timestamp);
}

describe("placeOrder", () => {
  test("tạo đơn có mã HT + 10 ký tự, hạn 24h, QR VietQR đúng định dạng", async () => {
    resetOutbox();
    const db = makeDb();
    await addCourse(db);
    await addBank(db);
    const result = await Actions.placeOrder.handler(fakeCtx(db), { courseId: 1, learnerName: "Em Học Sinh", learnerEmail: "em@example.com" });
    expect(result.orderCode).toMatch(/^HT[A-Z2-9]{10}$/);
    expect(result.amountVnd).toBe(399000);
    expect(result.status).toBe("pending");
    expect(result.expiresAt).not.toBeNull();
    expect(new Date(result.expiresAt!).getTime() - Date.now()).toBeGreaterThan(23 * 3600 * 1000);
    expect(result.bank?.accountNumber).toBe("0123456789");
    expect(result.bank?.bankBin).toBe("970436");
    // QR chứa đúng BIN + STK + số tiền + mã đơn (VietQR field 38/54/62).
    expect(result.qrPayload).toContain("970436");
    expect(result.qrPayload).toContain("0123456789");
    expect(result.qrPayload).toContain("5406399000");
    expect(result.qrPayload).toContain(result.orderCode);
  });

  test("chưa đăng ký ngân hàng thì không có QR nhưng vẫn tạo đơn", async () => {
    resetOutbox();
    const db = makeDb();
    await addCourse(db);
    const result = await Actions.placeOrder.handler(fakeCtx(db), { courseId: 1, learnerName: "Em Học Sinh", learnerEmail: "em@example.com" });
    expect(result.qrPayload).toBeNull();
    expect(result.bank).toBeNull();
    expect(result.orderCode).toMatch(/^HT/);
  });

  test("đơn chờ cũ còn hạn thì dùng lại, không tạo đơn mới", async () => {
    resetOutbox();
    const db = makeDb();
    await addCourse(db);
    await addBank(db);
    const first = await Actions.placeOrder.handler(fakeCtx(db), { courseId: 1, learnerName: "Em Học Sinh", learnerEmail: "Em@Example.com" });
    const second = await Actions.placeOrder.handler(fakeCtx(db), { courseId: 1, learnerName: "Em Học Sinh", learnerEmail: "em@example.com" });
    expect(second.orderId).toBe(first.orderId);
    expect(second.orderCode).toBe(first.orderCode);
    const rows = await db.select().from(schema.orders);
    expect(rows.length).toBe(1);
  });

  test("học sinh đã đăng nhập bằng session thì dùng họ tên + email trong hồ sơ", async () => {
    resetOutbox();
    const db = makeDb();
    await addCourse(db);
    await addBank(db);
    await db.insert(schema.students).values({ id: 1, name: "Học Sinh A", className: "12A1", email: "hs-a@example.com", accessCodeHash: "hash-1" });
    await db.insert(schema.studentSessions).values({ studentId: 1, tokenHash: await sha256Hex("session-token-student-1-abcdef"), expiresAt: new Date(Date.now() + 86400000) });
    const result = await Actions.placeOrder.handler(fakeCtx(db), { courseId: 1, sessionToken: "session-token-student-1-abcdef" });
    expect(result.learnerEmail).toBe("hs-a@example.com");
    const [order] = await db.select().from(schema.orders);
    expect(order?.learnerName).toBe("Học Sinh A");
  });

  test("đơn đã trả rồi thì trả lại mã kích hoạt thay vì tạo đơn mới", async () => {
    resetOutbox();
    const db = makeDb();
    await addCourse(db);
    await addBank(db);
    const placed = await Actions.placeOrder.handler(fakeCtx(db), { courseId: 1, learnerName: "Em Học Sinh", learnerEmail: "em@example.com" });
    await Actions.markOrderPaid.handler(fakeCtx(db, true), { id: placed.orderId });
    const again = await Actions.placeOrder.handler(fakeCtx(db), { courseId: 1, learnerName: "Em Học Sinh", learnerEmail: "em@example.com" });
    expect(again.status).toBe("paid");
    expect(again.activationCode).toMatch(/^HT-/);
    const rows = await db.select().from(schema.orders);
    expect(rows.length).toBe(1);
  });
});

describe("getCourse bankConfigured", () => {
  test("chưa đăng ký ngân hàng → bankConfigured false; đủ BIN + STK → true; thiếu BIN → false", async () => {
    resetOutbox();
    const db = makeDb();
    await addCourse(db);
    const noBank = await Actions.getCourse.handler(fakeCtx(db), { id: 1 });
    expect(noBank.bankConfigured).toBe(false);
    expect(noBank.locked).toBe(true); // khách vãng lai, khóa có giá
    expect(noBank.requiresActivation).toBe(true);
    await addBank(db);
    const withBank = await Actions.getCourse.handler(fakeCtx(db), { id: 1 });
    expect(withBank.bankConfigured).toBe(true);
    // Thiếu BIN thì vẫn chưa đủ dựng QR → false.
    await db.update(schema.teacherPaymentInstructions).set({ bankBin: "" }).where(eq(schema.teacherPaymentInstructions.teacherId, 0));
    const noBin = await Actions.getCourse.handler(fakeCtx(db), { id: 1 });
    expect(noBin.bankConfigured).toBe(false);
  });
});

describe("markOrderClaimedPaid", () => {
  test("ghi nhận đã chuyển khoản; email sai thì từ chối; đơn hết hạn thì từ chối", async () => {
    resetOutbox();
    const db = makeDb();
    await addCourse(db);
    await addBank(db);
    const placed = await Actions.placeOrder.handler(fakeCtx(db), { courseId: 1, learnerName: "Em Học Sinh", learnerEmail: "em@example.com" });
    await expect(Actions.markOrderClaimedPaid.handler(fakeCtx(db), { orderId: placed.orderId, learnerEmail: "nguoi-khac@example.com" }))
      .rejects.toThrow("Email không khớp");
    const claimed = await Actions.markOrderClaimedPaid.handler(fakeCtx(db), { orderId: placed.orderId, learnerEmail: "em@example.com" });
    expect(claimed.ok).toBe(true);
    expect(claimed.claimedPaidAt).not.toBeNull();
    const [order] = await db.select().from(schema.orders);
    expect(order?.status).toBe("pending"); // vẫn chờ — chưa cấp mã
    expect(order?.activationCodeId).toBeNull();
    // Hết hạn 24h: tua expires_at về quá khứ rồi bấm lại.
    await db.update(schema.orders).set({ expiresAt: new Date(Date.now() - 1000), claimedPaidAt: null }).where(eq(schema.orders.id, placed.orderId));
    await expect(Actions.markOrderClaimedPaid.handler(fakeCtx(db), { orderId: placed.orderId, learnerEmail: "em@example.com" }))
      .rejects.toThrow("hết hạn");
  });
});

describe("getBankSettings / savePaymentInstructions", () => {
  test("lưu và đọc lại thông tin ngân hàng; BIN sai thì từ chối", async () => {
    resetOutbox();
    const db = makeDb();
    await addCourse(db);
    const ctx = fakeCtx(db, true);
    await Actions.savePaymentInstructions.handler(ctx, {
      paymentInstructions: "Chuyển khoản rồi chờ mã.",
      bankName: "Ngân hàng TMCP Quân đội", bankBin: "970422",
      accountNumber: " 0123 456 789 ", accountHolder: "NGUYEN VAN A",
    });
    const settings = await Actions.getBankSettings.handler(ctx, {});
    expect(settings.bankBin).toBe("970422");
    expect(settings.accountNumber).toBe("0123456789"); // khoảng trắng đã bỏ
    expect(settings.sepayConfigured).toBe(true); // env test secret đang bật
    expect(settings.webhookUrl).toMatch(/\/sepay-webhook$/);
    expect(settings.banks.length).toBeGreaterThan(5);
    await expect(Actions.savePaymentInstructions.handler(ctx, { paymentInstructions: "", bankBin: "123" }))
      .rejects.toThrow("6 chữ số");
    // Số tài khoản mà chưa có BIN (cả mới lẫn đã lưu) thì từ chối — thử
    // trên DB mới chưa lưu ngân hàng lần nào.
    const freshDb = makeDb();
    await addCourse(freshDb);
    await expect(Actions.savePaymentInstructions.handler(fakeCtx(freshDb, true), { paymentInstructions: "", accountNumber: "0123456789" }))
      .rejects.toThrow("mã BIN");
  });
});

describe("markOrderPaid", () => {
  test("xác nhận tay cấp mã + gửi mail; bấm lại không tạo mã mới", async () => {
    resetOutbox();
    const db = makeDb();
    await addCourse(db);
    await addBank(db);
    const placed = await Actions.placeOrder.handler(fakeCtx(db), { courseId: 1, learnerName: "Em Học Sinh", learnerEmail: "em@example.com" });
    const first = await Actions.markOrderPaid.handler(fakeCtx(db, true), { id: placed.orderId });
    expect(first.activationCode).toMatch(/^HT-/);
    expect(outbox().length).toBe(1);
    expect(outbox()[0]?.email).toBe("em@example.com");
    expect(outbox()[0]?.activationCode).toBe(first.activationCode ?? undefined);
    const second = await Actions.markOrderPaid.handler(fakeCtx(db, true), { id: placed.orderId });
    expect(second.activationCode).toBe(first.activationCode);
    expect(outbox().length).toBe(1);
    const codes = await db.select().from(schema.activationCodes);
    expect(codes.length).toBe(1);
    const [order] = await db.select().from(schema.orders);
    expect(order?.paidVia).toBe("manual");
  });
});

describe("listOrders", () => {
  test("trả mã đơn, hạn, kênh thanh toán và mã kích hoạt đã cấp", async () => {
    resetOutbox();
    const db = makeDb();
    await addCourse(db);
    await addBank(db);
    const placed = await Actions.placeOrder.handler(fakeCtx(db), { courseId: 1, learnerName: "Em Học Sinh", learnerEmail: "em@example.com" });
    await Actions.markOrderPaid.handler(fakeCtx(db, true), { id: placed.orderId });
    const list = await Actions.listOrders.handler(fakeCtx(db, true), {});
    expect(list.orders.length).toBe(1);
    expect(list.orders[0]?.orderCode).toBe(placed.orderCode);
    expect(list.orders[0]?.paidVia).toBe("manual");
    expect(list.orders[0]?.activationCode).toMatch(/^HT-/);
  });
});

describe("handleSepayWebhook", () => {
  test("chữ ký sai thì 401; thiếu secret thì 503 (fail closed)", async () => {
    resetOutbox();
    const db = makeDb();
    await addCourse(db);
    await addBank(db);
    const placed = await Actions.placeOrder.handler(fakeCtx(db), { courseId: 1, learnerName: "Em Học Sinh", learnerEmail: "em@example.com" });
    const payload = webhookPayload({ content: `Chuyen khoan ${placed.orderCode}` });
    const bad = await callWebhook(fakeCtx(db), payload, { secret: "sai-secret" });
    expect(bad.status).toBe(401);
    delete process.env.SEPAY_WEBHOOK_SECRET;
    const unconfigured = await callWebhook(fakeCtx(db), payload, { secret: TEST_SECRET });
    process.env.SEPAY_WEBHOOK_SECRET = TEST_SECRET;
    expect(unconfigured.status).toBe(503);
    const [order] = await db.select().from(schema.orders);
    expect(order?.status).toBe("pending");
  });

  test("webhook hợp lệ khớp mã + đủ tiền → cấp mã, gửi mail, ghi log fulfilled", async () => {
    resetOutbox();
    const db = makeDb();
    await addCourse(db);
    await addBank(db);
    const placed = await Actions.placeOrder.handler(fakeCtx(db), { courseId: 1, learnerName: "Em Học Sinh", learnerEmail: "em@example.com" });
    const payload = webhookPayload({ content: `Mua khoa ${placed.orderCode} cam on` });
    const result = await callWebhook(fakeCtx(db), payload, { secret: TEST_SECRET });
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ success: true, message: "fulfilled" });
    const [order] = await db.select().from(schema.orders);
    expect(order?.status).toBe("paid");
    expect(order?.paidVia).toBe("sepay");
    expect(order?.sepayTransactionId).toBe("1001");
    expect(outbox().length).toBe(1);
    expect(outbox()[0]?.activationCode).toMatch(/^HT-/);
    const [log] = await db.select().from(schema.sepayWebhookLogs);
    expect(log?.status).toBe("fulfilled");
    expect(log?.orderId).toBe(placed.orderId);
  });

  test("gửi lại cùng giao dịch thì duplicate — không tạo mã thứ hai", async () => {
    resetOutbox();
    const db = makeDb();
    await addCourse(db);
    await addBank(db);
    const placed = await Actions.placeOrder.handler(fakeCtx(db), { courseId: 1, learnerName: "Em Học Sinh", learnerEmail: "em@example.com" });
    const payload = webhookPayload({ content: `Mua khoa ${placed.orderCode}` });
    await callWebhook(fakeCtx(db), payload, { secret: TEST_SECRET });
    const replay = await callWebhook(fakeCtx(db), payload, { secret: TEST_SECRET });
    expect(replay.status).toBe(200);
    expect(replay.body).toEqual({ success: true, message: "duplicate" });
    expect(outbox().length).toBe(1);
    const codes = await db.select().from(schema.activationCodes);
    expect(codes.length).toBe(1);
    const logs = await db.select().from(schema.sepayWebhookLogs);
    expect(logs.length).toBe(1); // cùng giao dịch chỉ có 1 dòng log
  });

  test("thiếu tiền thì underpaid, đơn vẫn chờ; chuyển thêm đủ thì kích hoạt", async () => {
    resetOutbox();
    const db = makeDb();
    await addCourse(db);
    await addBank(db);
    const placed = await Actions.placeOrder.handler(fakeCtx(db), { courseId: 1, learnerName: "Em Học Sinh", learnerEmail: "em@example.com" });
    const first = await callWebhook(fakeCtx(db), webhookPayload({ id: 2001, transferAmount: 200000, content: `Mua khoa ${placed.orderCode}` }), { secret: TEST_SECRET });
    expect(first.body).toEqual({ success: true, message: "underpaid" });
    const [pending] = await db.select().from(schema.orders);
    expect(pending?.status).toBe("pending");
    expect(outbox().length).toBe(0);
    const second = await callWebhook(fakeCtx(db), webhookPayload({ id: 2002, transferAmount: 199000, content: `Mua khoa ${placed.orderCode} lan 2` }), { secret: TEST_SECRET });
    expect(second.body).toEqual({ success: true, message: "fulfilled" });
    const [paid] = await db.select().from(schema.orders);
    expect(paid?.status).toBe("paid");
    expect(outbox().length).toBe(1);
  });

  test("tiền vào sai tài khoản thì wrong_account; tiền ra thì bỏ qua; không có mã đơn thì no_match", async () => {
    resetOutbox();
    const db = makeDb();
    await addCourse(db);
    await addBank(db);
    const placed = await Actions.placeOrder.handler(fakeCtx(db), { courseId: 1, learnerName: "Em Học Sinh", learnerEmail: "em@example.com" });
    const wrongAccount = await callWebhook(fakeCtx(db), webhookPayload({ id: 3001, accountNumber: "9999999999", content: `Mua khoa ${placed.orderCode}` }), { secret: TEST_SECRET });
    expect(wrongAccount.body).toEqual({ success: true, message: "wrong_account" });
    const out = await callWebhook(fakeCtx(db), webhookPayload({ id: 3002, transferType: "out", content: `Mua khoa ${placed.orderCode}` }), { secret: TEST_SECRET });
    expect(out.body).toEqual({ success: true, message: "ignored" });
    const noMatch = await callWebhook(fakeCtx(db), webhookPayload({ id: 3003, content: "Chuyen tien khong ghi ma" }), { secret: TEST_SECRET });
    expect(noMatch.body).toEqual({ success: true, message: "no_match" });
    const [order] = await db.select().from(schema.orders);
    expect(order?.status).toBe("pending");
    expect(outbox().length).toBe(0);
  });

  test("đơn hết hạn 24h thì expired — không cấp mã", async () => {
    resetOutbox();
    const db = makeDb();
    await addCourse(db);
    await addBank(db);
    const placed = await Actions.placeOrder.handler(fakeCtx(db), { courseId: 1, learnerName: "Em Học Sinh", learnerEmail: "em@example.com" });
    await db.update(schema.orders).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(schema.orders.id, placed.orderId));
    const result = await callWebhook(fakeCtx(db), webhookPayload({ content: `Mua khoa ${placed.orderCode}` }), { secret: TEST_SECRET });
    expect(result.body).toEqual({ success: true, message: "expired" });
    const [order] = await db.select().from(schema.orders);
    expect(order?.status).toBe("pending");
    expect(outbox().length).toBe(0);
  });

  test("mã đơn trong trường code của SePay cũng khớp (không chỉ nội dung)", async () => {
    resetOutbox();
    const db = makeDb();
    await addCourse(db);
    await addBank(db);
    const placed = await Actions.placeOrder.handler(fakeCtx(db), { courseId: 1, learnerName: "Em Học Sinh", learnerEmail: "em@example.com" });
    const result = await callWebhook(fakeCtx(db), webhookPayload({ code: placed.orderCode, content: "Noi dung khong co ma" }), { secret: TEST_SECRET });
    expect(result.body).toEqual({ success: true, message: "fulfilled" });
  });
});
