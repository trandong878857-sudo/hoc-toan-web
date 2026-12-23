import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { sql } from "drizzle-orm";
import {
  annotateActivationCodeMeta,
  ensureOfflineClassGrantSchema,
  generateFormattedActivationCode,
  getActivationCodeMetaMap,
  grantCourseToOfflineEmailsAdmin,
  listOfflineCourseGrantsAdmin,
  parseBulkStudentEmailsInput,
  reconcilePendingOfflineEmailGrantsForStudent,
  redeemUniversalActivationCodeSql,
  revokeOfflineCourseGrantAdmin,
} from "./offlineClassGrantService";

function setupTestDb() {
  const sqlite = new Database(":memory:");
  const db = drizzle(sqlite);

  db.run(sql`
    CREATE TABLE courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      grade TEXT NOT NULL DEFAULT 'Lớp 12',
      price_vnd INTEGER NOT NULL DEFAULT 299000,
      status TEXT NOT NULL DEFAULT 'published'
    )
  `);
  db.run(sql`
    CREATE TABLE students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      class_name TEXT NOT NULL DEFAULT '12',
      email TEXT,
      access_code_hash TEXT NOT NULL DEFAULT 'h',
      owner_id INTEGER NOT NULL DEFAULT 0,
      grade TEXT NOT NULL DEFAULT '12',
      created_at INTEGER NOT NULL DEFAULT 0
    )
  `);
  db.run(sql`
    CREATE TABLE student_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      token_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL DEFAULT 0,
      device_hint TEXT NOT NULL DEFAULT '',
      last_seen_at INTEGER NOT NULL DEFAULT 0
    )
  `);
  db.run(sql`
    CREATE TABLE course_enrollments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL,
      activation_code_id INTEGER,
      created_at INTEGER NOT NULL DEFAULT 0,
      enrolled_tier TEXT NOT NULL DEFAULT 'basic',
      paid_amount_vnd INTEGER NOT NULL DEFAULT 0,
      basic_enrolled_at INTEGER,
      upgraded_at INTEGER
    )
  `);
  db.run(sql`
    CREATE TABLE class_memberships (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL DEFAULT 0
    )
  `);
  db.run(sql`
    CREATE TABLE activation_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      code_hash TEXT NOT NULL UNIQUE,
      code_plain TEXT NOT NULL,
      disabled INTEGER NOT NULL DEFAULT 0,
      used_by_student_id INTEGER,
      used_at INTEGER,
      created_at INTEGER NOT NULL DEFAULT 0
    )
  `);
  db.run(sql`
    CREATE TABLE orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      order_code TEXT NOT NULL,
      amount_vnd INTEGER NOT NULL,
      status TEXT NOT NULL
    )
  `);

  db.run(
    sql`INSERT INTO courses (id, owner_id, title, grade, price_vnd, status) VALUES (10, 0, 'Trọn Bộ 20 Đề ĐGNL V-ACT 2027 + 134 Video', 'Lớp 12 · V-ACT', 299000, 'published')`,
  );
  db.run(
    sql`INSERT INTO courses (id, owner_id, title, grade, price_vnd, status) VALUES (11, 0, 'Bộ 10+10 Đề Toán Chuyên Biệt H-SCA ĐHSP', 'Lớp 12 · H-SCA', 249000, 'published')`,
  );
  db.run(
    sql`INSERT INTO students (id, name, email, grade) VALUES (1, 'Nguyễn Minh Khôi', 'minhkhoi@gmail.com', '12')`,
  );

  ensureOfflineClassGrantSchema(db);
  return { sqlite, db };
}

describe("Cách 1 (Ô Dán Email Cả Lớp Học Thêm) & Mã Kích Hoạt Riêng Lẻ", () => {
  test("1. Bộ tách Email hàng loạt hiểu đủ định dạng Excel 2 cột, Zalo, dấu phẩy và khử trùng lặp", () => {
    const raw = `
      STT\tHọ và tên\tEmail
      1. Nguyễn Minh Khôi\tMinhKhoi@gmail.com
      2) Trần Bảo Ngọc - baongoc.12a2@gmail.com
      Lê Hoàng <lehoang2k9@edu.vn>
      minhkhoi@gmail.com
      a@test.vn, b@test.vn; token-loi-khong-co-a-cong
    `;
    const res = parseBulkStudentEmailsInput(raw);
    expect(res.entries.map((e) => e.email)).toEqual([
      "minhkhoi@gmail.com",
      "baongoc.12a2@gmail.com",
      "lehoang2k9@edu.vn",
      "a@test.vn",
      "b@test.vn",
    ]);
    expect(res.entries[0]?.nameHint).toBe("Nguyễn Minh Khôi");
    expect(res.entries[1]?.nameHint).toBe("Trần Bảo Ngọc");
    expect(res.entries[2]?.nameHint).toBe("Lê Hoàng");
    expect(res.duplicateCount).toBe(1);
    expect(res.invalidTokens).toEqual(["token-loi-khong-co-a-cong"]);
  });

  test("2. Dán Email cả lớp: tài khoản đã có mở ngay 0đ (0 đơn ảo SePay), email mới tự mở ngay khoảnh khắc đăng ký/đăng nhập", () => {
    const { db } = setupTestDb();

    const grantRes = grantCourseToOfflineEmailsAdmin(db, {
      courseId: 10,
      classGroupLabel: "Lớp V-ACT Offline Tối T3-T5",
      grantedTier: "advanced",
      bonusPlusDays: 90,
      rawEmailsText: `
        Nguyễn Minh Khôi - minhkhoi@gmail.com
        Trần Bảo Ngọc\tbaongoc@gmail.com
      `,
    });

    expect(grantRes.totalValid).toBe(2);
    expect(grantRes.activatedImmediatelyCount).toBe(1);
    expect(grantRes.waitingFirstLoginCount).toBe(1);

    // Sổ kế toán đơn hàng SePay phải sạch tuyệt đối (0 đơn ảo)
    const orderCount = db.all<{ cnt: number }>(sql`SELECT COUNT(*) AS cnt FROM orders`)[0]?.cnt ?? 0;
    expect(orderCount).toBe(0);

    // Minh Khôi (đã có tài khoản) được mở full tier 'advanced' ngay lập tức
    const khoiEnr = db.all<{ enrolled_tier: string; paid_amount_vnd: number; grant_source: string; class_group_label: string }>(
      sql`SELECT enrolled_tier, paid_amount_vnd, grant_source, class_group_label FROM course_enrollments WHERE student_id = 1 AND course_id = 10`,
    )[0];
    expect(khoiEnr?.enrolled_tier).toBe("advanced");
    expect(khoiEnr?.paid_amount_vnd).toBe(0);
    expect(khoiEnr?.grant_source).toBe("offline_class");
    expect(khoiEnr?.class_group_label).toBe("Lớp V-ACT Offline Tối T3-T5");

    // Tối đó Bảo Ngọc mới lên web đăng ký tài khoản bằng baongoc@gmail.com -> tự động mở khóa ngay!
    db.run(sql`INSERT INTO students (id, name, email, grade) VALUES (2, 'Trần Bảo Ngọc', 'baongoc@gmail.com', '12')`);
    const rec = reconcilePendingOfflineEmailGrantsForStudent(db, {
      studentId: 2,
      email: "BaoNgoc@gmail.com",
    });
    expect(rec.activatedCourseIds).toEqual([10]);

    const ngocEnr = db.all<{ enrolled_tier: string; grant_source: string }>(
      sql`SELECT enrolled_tier, grant_source FROM course_enrollments WHERE student_id = 2 AND course_id = 10`,
    )[0];
    expect(ngocEnr?.enrolled_tier).toBe("advanced");
    expect(ngocEnr?.grant_source).toBe("offline_class");

    const listed = listOfflineCourseGrantsAdmin(db, 10);
    expect(listed.summary.totalActive).toBe(2);
    expect(listed.summary.claimedCount).toBe(2);
    expect(listed.summary.waitingFirstLoginCount).toBe(0);
  });

  test("3. Thu hồi quyền 1 chạm khi học sinh nghỉ lớp học thêm (nhưng bảo vệ tuyệt đối gói học sinh đã mua tiền thật)", () => {
    const { db } = setupTestDb();

    grantCourseToOfflineEmailsAdmin(db, {
      courseId: 10,
      classGroupLabel: "Lớp V-ACT Chiều CN",
      rawEmailsText: "minhkhoi@gmail.com",
    });
    const list1 = listOfflineCourseGrantsAdmin(db, 10);
    expect(list1.grants.length).toBe(1);

    const rev = revokeOfflineCourseGrantAdmin(db, {
      courseId: 10,
      grantId: list1.grants[0]!.id,
    });
    expect(rev.enrollmentRemoved).toBe(true);

    const leftAfterRevoke = db.all<{ id: number }>(
      sql`SELECT id FROM course_enrollments WHERE student_id = 1 AND course_id = 10`,
    );
    expect(leftAfterRevoke.length).toBe(0);

    // Nếu học sinh đã mua gói 11 bằng tiền thật (paid_amount_vnd = 249000), thu hồi lớp offline KHÔNG được xóa gói mua thật
    db.run(
      sql`INSERT INTO course_enrollments (student_id, course_id, enrolled_tier, paid_amount_vnd, grant_source) VALUES (1, 11, 'advanced', 249000, 'purchase_or_code')`,
    );
    grantCourseToOfflineEmailsAdmin(db, {
      courseId: 11,
      rawEmailsText: "minhkhoi@gmail.com",
    });
    const list11 = listOfflineCourseGrantsAdmin(db, 11);
    const revPaid = revokeOfflineCourseGrantAdmin(db, {
      courseId: 11,
      grantId: list11.grants[0]!.id,
    });
    expect(revPaid.enrollmentRemoved).toBe(false);
    const stillPaid = db.all<{ paid_amount_vnd: number }>(
      sql`SELECT paid_amount_vnd FROM course_enrollments WHERE student_id = 1 AND course_id = 11`,
    );
    expect(stillPaid.length).toBe(1);
    expect(stillPaid[0]?.paid_amount_vnd).toBe(249000);
  });

  test("4. Mã kích hoạt riêng lẻ có ghi chú học sinh & đổi mã vạn năng 1 bước ngay ngoài Mặt tiền Showroom", () => {
    const { db } = setupTestDb();

    const gen1 = generateFormattedActivationCode();
    db.run(
      sql`INSERT INTO activation_codes (id, course_id, code_hash, code_plain, created_at) VALUES (101, 10, ${gen1.codeHash}, ${gen1.plain}, ${Date.now()})`,
    );
    annotateActivationCodeMeta(db, 101, {
      recipientNote: "Em Gia Huy 12A1 - đóng phí lẻ",
      grantedTier: "advanced",
    });

    const metaMap = getActivationCodeMetaMap(db, 10);
    expect(metaMap.get(101)?.recipientNote).toBe("Em Gia Huy 12A1 - đóng phí lẻ");
    expect(metaMap.get(101)?.grantedTier).toBe("advanced");

    // Gia Huy chưa từng có tài khoản, vào Mặt tiền bấm "🔑 Nhập mã kích hoạt" + điền email mới -> tự tạo tài khoản + cấp sessionToken + mở thẳng gói 20 Đề V-ACT!
    const redeemed = redeemUniversalActivationCodeSql(db, {
      code: gen1.plain.toLowerCase().replace(/-/g, " "),
      learnerName: "Phạm Gia Huy",
      learnerEmail: "giahuy12a1@gmail.com",
      buyerGrade: "12",
    });

    expect(redeemed.ok).toBe(true);
    expect(redeemed.courseId).toBe(10);
    expect(redeemed.grantedTier).toBe("advanced");
    expect(typeof redeemed.issuedSessionToken).toBe("string");
    expect((redeemed.issuedSessionToken ?? "").length).toBeGreaterThan(30);
    expect(redeemed.requiresLoginForExistingEmail).toBe(false);

    // Dùng lại mã đó lần 2 phải chặn ngay
    expect(() =>
      redeemUniversalActivationCodeSql(db, {
        code: gen1.plain,
        authenticatedStudentId: 1,
      }),
    ).toThrow(/đã được sử dụng/);

    // Trường hợp tài khoản cũ chưa đăng nhập mà nhập mã + email cũ -> mở khóa đúng tài khoản nhưng KHÔNG lộ sessionToken
    const gen2 = generateFormattedActivationCode();
    db.run(
      sql`INSERT INTO activation_codes (id, course_id, code_hash, code_plain, created_at) VALUES (102, 11, ${gen2.codeHash}, ${gen2.plain}, ${Date.now()})`,
    );
    const redeemedExisting = redeemUniversalActivationCodeSql(db, {
      code: gen2.plain,
      learnerEmail: "minhkhoi@gmail.com",
    });
    expect(redeemedExisting.courseId).toBe(11);
    expect(redeemedExisting.studentId).toBe(1);
    expect(redeemedExisting.issuedSessionToken).toBeNull();
    expect(redeemedExisting.requiresLoginForExistingEmail).toBe(true);
  });
});
