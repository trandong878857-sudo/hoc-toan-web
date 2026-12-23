import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import {
  createShowroomOrder,
  ensureCommercialShowroomSchema,
  getCourseCommercialWorkspace,
  getPublicShowroomCatalog,
  getShowroomInstantPreview,
} from "./commercialShowroomService";
import { saveSiteComplianceConfig } from "./complianceService";
import {
  cleanPublicExamTitle,
  resolveFallbackPreviewQuestionsForTarget,
} from "./showroomV2MigrationAndPreviews";

function buildLegacyDb() {
  process.env.SMTP_TEST_MODE = "1";
  const sqlite = new Database(":memory:");
  const db = drizzle(sqlite);

  sqlite.exec(`
    CREATE TABLE courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      grade TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price_vnd INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'draft',
      owner_id INTEGER NOT NULL DEFAULT 0,
      class_code TEXT,
      auto_approve INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE lessons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      position INTEGER NOT NULL DEFAULT 0,
      duration_minutes INTEGER NOT NULL DEFAULT 0,
      video_blob_key TEXT,
      video_url TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lesson_id INTEGER NOT NULL,
      prompt TEXT NOT NULL,
      option_a TEXT NOT NULL,
      option_b TEXT NOT NULL,
      option_c TEXT NOT NULL,
      option_d TEXT NOT NULL,
      correct_index INTEGER NOT NULL,
      explanation TEXT NOT NULL DEFAULT '',
      topic TEXT NOT NULL DEFAULT '',
      position INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      learner_name TEXT NOT NULL,
      learner_email TEXT NOT NULL,
      amount_vnd INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      order_code TEXT,
      expires_at INTEGER,
      claimed_paid_at INTEGER,
      sepay_transaction_id TEXT,
      activation_code_id INTEGER,
      paid_via TEXT NOT NULL DEFAULT 'sepay',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE site_content (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      visible INTEGER NOT NULL DEFAULT 1
    );
  `);

  return { sqlite, db };
}

describe("Showroom V2 — La bàn 10-11-12, Vé 39k chọn rõ 5 kỳ thi, tách 20 Đề V-ACT & 10+10 Đề H-SCA", () => {
  test("1. Tự động tách kệ đề thành đúng 5 thẻ: TN 7+, TN 8.5+, 20 Đề V-ACT (299k, 20 gốc + 0 đổi số), 10+10 Đề H-SCA (249k) và SAT Math", () => {
    const { db } = buildLegacyDb();
    ensureCommercialShowroomSchema(db);

    const cat = getPublicShowroomCatalog(db, { ownerPreview: false });
    expect(cat.examPacks.length).toBe(5);

    const segments = cat.examPacks.map((p) => p.targetSegment);
    expect(segments).toEqual(["tn_7plus", "tn_85plus", "vact_20", "hsca_10_10", "sat_math"]);

    const vact = cat.examPacks.find((p) => p.targetSegment === "vact_20")!;
    expect(vact.title).toContain("20 Đề ĐGNL V-ACT");
    expect(vact.priceVnd).toBe(299_000);
    expect(vact.duoPriceVnd).toBe(518_000);
    expect(vact.originalExamCount).toBe(20);
    expect(vact.twinExamCount).toBe(0);

    const hsca = cat.examPacks.find((p) => p.targetSegment === "hsca_10_10")!;
    expect(hsca.title).toContain("10+10 Đề Toán Chuyên Biệt H-SCA");
    expect(hsca.priceVnd).toBe(249_000);
    expect(hsca.duoPriceVnd).toBe(418_000);
    expect(hsca.originalExamCount).toBe(10);
    expect(hsca.twinExamCount).toBe(10);
  });

  test("2. Kệ Khóa học SGK & SBT 12-11-10 hiển thị đúng số lượng video thật (32, 54, 44) — không còn bất kỳ thẻ nào báo 0 bài", () => {
    const { db } = buildLegacyDb();
    ensureCommercialShowroomSchema(db);

    const cat = getPublicShowroomCatalog(db, { ownerPreview: false });
    expect(cat.twoTierCourses.length).toBe(3);

    const c12 = cat.twoTierCourses.find((c) => c.targetSegment === "sgk_12")!;
    const c11 = cat.twoTierCourses.find((c) => c.targetSegment === "sgk_11")!;
    const c10 = cat.twoTierCourses.find((c) => c.targetSegment === "sgk_10")!;

    expect(c12.lessonCount).toBeGreaterThanOrEqual(32);
    expect(c11.lessonCount).toBeGreaterThanOrEqual(54);
    expect(c10.lessonCount).toBeGreaterThanOrEqual(44);
  });

  test("3. Đủ 4 gói Combo lộ trình, có Combo Kép ĐGNL Phía Nam (20 Đề V-ACT + 10+10 Đề H-SCA = 449.000đ)", () => {
    const { db } = buildLegacyDb();
    ensureCommercialShowroomSchema(db);

    const cat = getPublicShowroomCatalog(db, { ownerPreview: false });
    expect(cat.bundles.length).toBe(4);
    const dgnlCombo = cat.bundles.find((b) => b.slug === "combo-kep-dgnl-vact-hsca");
    expect(dgnlCombo).toBeDefined();
    expect(dgnlCombo!.priceVnd).toBe(449_000);
    expect(dgnlCombo!.listPriceVnd).toBe(548_000);
    expect(dgnlCombo!.items.length).toBe(2);
  });

  test("4. Học thử tức thì (InstantPreview) trả đúng câu hỏi chuyên biệt cho từng mục tiêu (V-ACT Logic/Số liệu, H-SCA 4 phần, SAT, SGK) & lưu tripwireTarget khi đặt Vé 39k", () => {
    const { sqlite, db } = buildLegacyDb();
    ensureCommercialShowroomSchema(db);
    saveSiteComplianceConfig(db, {
      commerceMode: "live",
      enableCourseSales: true,
      bankBin: "970422",
      bankName: "MBBank",
      bankAccountNumber: "0000000000",
      bankAccountHolder: "NGUYEN VAN A",
    });

    const cat = getPublicShowroomCatalog(db, { ownerPreview: false });
    const tw = cat.tripwireCard!;
    const vact = cat.examPacks.find((p) => p.targetSegment === "vact_20")!;
    const hsca = cat.examPacks.find((p) => p.targetSegment === "hsca_10_10")!;

    const prevVact = getShowroomInstantPreview(db, vact.id);
    expect(prevVact.previewQuestions.length).toBeGreaterThanOrEqual(2);
    expect(prevVact.previewQuestions[0]!.promptTex).toContain("Logic V-ACT");

    const prevHsca = getShowroomInstantPreview(db, hsca.id);
    expect(prevHsca.previewQuestions[0]!.promptTex).toContain("H-SCA");

    const prevTwHsca = getShowroomInstantPreview(db, tw.id, "hsca");
    expect(prevTwHsca.previewQuestions[0]!.promptTex).toContain("H-SCA");

    const ord = createShowroomOrder(db, {
      targetKind: "course",
      targetId: tw.id,
      learnerName: "Nguyễn Minh Khôi",
      learnerEmail: "khoi2k9@gmail.com",
      buyerGrade: "12",
      tripwireTarget: "vact",
    });
    const row = sqlite
      .query("SELECT tripwire_target FROM orders WHERE id = ?")
      .get(ord.orderId) as { tripwire_target: string };
    expect(row.tripwire_target).toBe("vact");

    const wsVact = getCourseCommercialWorkspace(db, {
      courseId: vact.id,
      studentId: null,
      isOwner: true,
    });
    expect(wsVact.targetSegment).toBe("vact_20");
  });

  test("5. Toàn bộ tiêu đề, mô tả và câu hỏi mẫu sạch 100% ký hiệu Sigma & từ ngữ nội bộ, chuẩn hóa tên đề miễn phí", () => {
    const { db } = buildLegacyDb();
    ensureCommercialShowroomSchema(db);
    const cat = getPublicShowroomCatalog(db, { ownerPreview: true });

    const allTexts: string[] = [];
    if (cat.tripwireCard) {
      allTexts.push(cat.tripwireCard.title, cat.tripwireCard.description, cat.tripwireCard.badgeText);
    }
    for (const c of [...cat.examPacks, ...cat.twoTierCourses]) {
      allTexts.push(c.title, c.description, c.badgeText);
    }
    for (const b of cat.bundles) {
      allTexts.push(b.title, b.subtitle, b.badgeText);
    }
    for (const k of ["tn", "vact", "hsca", "sat", "sgk"]) {
      for (const q of resolveFallbackPreviewQuestionsForTarget(k)) {
        allTexts.push(q.promptTex, q.explanationTex, ...q.options);
      }
    }

    const joined = allTexts.join("\n");
    expect(joined.includes("∑")).toBe(false);
    expect(joined.includes("Σ")).toBe(false);
    expect(joined.includes("\\sum")).toBe(false);
    expect(joined.includes("Phá Băng Niềm Tin")).toBe(false);
    expect(joined.includes("bảo vệ bản quyền")).toBe(false);

    expect(
      cleanPublicExamTitle("GK1 Toán 10 — THPT Tây Ninh — chưa rõ năm — chưa rõ mã"),
    ).toBe("GK1 Toán 10 — THPT Tây Ninh");
  });
});
