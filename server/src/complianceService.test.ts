import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import * as schema from "./schema";
import {
  assertCompliancePaymentAllowed,
  ensureComplianceSchema,
  getSiteComplianceConfig,
  HIDDEN_PAYMENT_BLOCK_MESSAGE,
  REVIEW_PAYMENT_BLOCK_MESSAGE,
  sanitizeBctCustomHtml,
  saveSiteComplianceConfig,
} from "./complianceService";

function makeDb() {
  const sqlite = new Database(":memory:");
  return drizzle(sqlite, { schema });
}

describe("complianceService", () => {
  test("khởi tạo mặc định ở chế độ review và chưa xác thực BCT", () => {
    const db = makeDb();
    ensureComplianceSchema(db);
    const cfg = getSiteComplianceConfig(db);
    expect(cfg.commerceMode).toBe("review");
    expect(cfg.bctVerified).toBe(false);
    expect(cfg.enableStudentPlusSales).toBe(true);
    expect(cfg.enableTeacherPlanSales).toBe(true);
    expect(cfg.enableCourseSales).toBe(true);
    expect(cfg.hostingDisclosure).toContain("Cloudflare");
  });

  test("chặn tạo thanh toán ở chế độ review và hidden, mở ở live theo từng công tắc con", () => {
    const db = makeDb();
    ensureComplianceSchema(db);

    expect(() => assertCompliancePaymentAllowed(db, "student_plus")).toThrow(REVIEW_PAYMENT_BLOCK_MESSAGE);
    expect(() => assertCompliancePaymentAllowed(db, "teacher_plan")).toThrow(REVIEW_PAYMENT_BLOCK_MESSAGE);
    expect(() => assertCompliancePaymentAllowed(db, "course")).toThrow(REVIEW_PAYMENT_BLOCK_MESSAGE);

    saveSiteComplianceConfig(db, { commerceMode: "hidden" });
    expect(() => assertCompliancePaymentAllowed(db, "student_plus")).toThrow(HIDDEN_PAYMENT_BLOCK_MESSAGE);

    saveSiteComplianceConfig(db, {
      commerceMode: "live",
      enableStudentPlusSales: true,
      enableTeacherPlanSales: false,
      enableCourseSales: false,
    });
    expect(assertCompliancePaymentAllowed(db, "student_plus").commerceMode).toBe("live");
    expect(() => assertCompliancePaymentAllowed(db, "teacher_plan")).toThrow("tạm dừng mở bán");
    expect(() => assertCompliancePaymentAllowed(db, "course")).toThrow("tạm dừng mở bán");
  });

  test("không bật bctVerified khi thiếu link online.gov.vn hợp lệ và lọc sạch script trong bctCustomHtml", () => {
    const db = makeDb();
    ensureComplianceSchema(db);

    const bad = saveSiteComplianceConfig(db, {
      bctVerified: true,
      bctProfileUrl: "https://example.com/fake-bct",
      bctCustomHtml: `<a href="https://evil.test" onclick="alert(1)"><img src="https://evil.test/x.png" onerror="alert(2)" /></a><script>alert(3)</script>`,
    });
    expect(bad.bctVerified).toBe(false);
    expect(bad.bctProfileUrl).toBe("");
    expect(bad.bctCustomHtml).toBe("");

    const goodHtml = sanitizeBctCustomHtml(
      `<a href="http://online.gov.vn/Home/WebDetails/123456" target="_blank" onclick="bad()"><img src="http://online.gov.vn/Content/EndUser/LogoCCDVSaleNoti/logoSaleNoti.png" alt="BCT" onerror="bad()" /></a><script>x()</script>`,
    );
    expect(goodHtml).toContain("http://online.gov.vn/Home/WebDetails/123456");
    expect(goodHtml).not.toContain("<script");
    expect(goodHtml).not.toContain("onclick");
    expect(goodHtml).not.toContain("onerror");

    const good = saveSiteComplianceConfig(db, {
      bctVerified: true,
      bctProfileUrl: "http://online.gov.vn/Home/WebDetails/123456",
      bctCustomHtml: goodHtml,
    });
    expect(good.bctVerified).toBe(true);
    expect(good.bctProfileUrl).toBe("http://online.gov.vn/Home/WebDetails/123456");
    expect(good.bctCustomHtml).toContain("online.gov.vn");
  });
});
