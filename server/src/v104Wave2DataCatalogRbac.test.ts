// ==============================================================================
// Hợp đồng Khắc phục v10.4-W2 — Bộ Test Thực Chứng 14 Ca (KT-W2-01 .. KT-W2-14)
// Phạm vi Đợt 2: Dữ liệu đơn nguồn, Taxonomy, Catalog 39k/7d, Course/Video counts & RBAC
//                (14 mục: ADM-01, 02, 04, 07, 10; GV-02, 03, 04, 05; HS-01, 02, 03, 08, 09 + ADM-13 data archive)
//                Ranh giới tầng file: 0 chạm client/*.tsx, 0 chạm *.css, 0 chạm Mobile APK.
// ==============================================================================
import { describe, expect, mock, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

mock.module("./standalone/mail", () => ({
  sendActivationCodeEmail: async () => ({ ok: true }),
  sendClassInviteEmail: async () => ({ ok: true }),
  sendLoginCodeEmail: async () => ({ ok: true }),
}));

import * as schema from "./schema";
import { Actions } from "./actions";
import { createMigratedTestDb } from "./testDb";
import type { Ctx } from "./standalone/shim";
import {
  canonicalExamTypeGroup as serverCanonicalExamTypeGroup,
  inferLegacyExamGroupFromTitleForRemediation,
} from "./uxExperienceRound2Service";
import {
  classifyRpcHttpStatusV104,
  remediateWave2DataDb,
} from "./policy/w2DataAndCatalog";
import {
  createShowroomOrder,
  ensureCommercialShowroomSchema,
  getPublicShowroomCatalog,
} from "./commercialShowroomService";
import { saveSiteComplianceConfig } from "./complianceService";
import { ensureV34SchemaAndHygiene, handleOwnerCmsApiV35 } from "./sepayV34Extensions";
import {
  ensureStudentPlusSchema,
  getStudentPlusStatus,
} from "./studentPlusService";
import {
  ensureShuffleSchema,
  getOrInitTeacherShuffleWallet,
} from "./shuffleService";
import { seedFormulaCards } from "./adaptive/formulaService";

function makeCtxForTest(
  db: ReturnType<typeof createMigratedTestDb>["db"],
  opts: { isOwner?: boolean } = {},
): Ctx {
  return {
    db: (() => db) as unknown as Ctx["db"],
    viewer: opts.isOwner ? { isOwner: true } : undefined,
    invalidateQueries: () => {},
  } as unknown as Ctx;
}

function sha256Hex(raw: string): string {
  return createHash("sha256").update(raw, "utf8").digest("hex");
}

async function seedApprovedTeacherWithSession(
  db: ReturnType<typeof createMigratedTestDb>["db"],
  email = "gv-ngoai-w2@example.com",
): Promise<{ teacherId: number; teacherToken: string }> {
  const token = `tok_gv_w2_${Math.random().toString(36).slice(2, 12)}_${Date.now()}`;
  const [inserted] = await db
    .insert(schema.teachers)
    .values({
      name: "Thầy Nguyễn Văn Minh",
      email,
      phone: "0912345678",
      subject: "Toán",
      province: "Tây Ninh",
      school: "THPT Gò Dầu",
      passwordHash: "pbkdf2$dummy",
      status: "approved",
    })
    .returning({ id: schema.teachers.id });
  await db.insert(schema.teacherSessions).values({
    teacherId: inserted!.id,
    tokenHash: sha256Hex(token),
    sessionEpoch: 1,
    expiresAt: new Date(Date.now() + 7 * 86_400_000),
  });
  return { teacherId: inserted!.id, teacherToken: token };
}

describe("Hợp đồng v10.4-W2 — Dữ liệu Đơn nguồn, Taxonomy, Catalog 39k/7d, Bộ đếm 3 nơi & RBAC (KT-W2-01 -> KT-W2-14)", () => {
  test("KT-W2-01 (ADM-01 / P0): Phân loại runtime chỉ dựa vào exam_type (không đoán từ title), công cụ offline bóc nhiễu 'Trường THPT' & Admin đổi nhãn/khối/ghim hàng loạt qua bulkUpdateLibraryExams", async () => {
    // Đối chiếu client/src/examTypeTaxonomy.ts đã đồng bộ quy tắc B5 strict exam_type-only
    const clientTaxSrc = readFileSync(
      join(import.meta.dir, "..", "..", "client", "src", "examTypeTaxonomy.ts"),
      "utf8",
    );
    expect(clientTaxSrc).toContain("detectStrictGroupFromExamType");
    expect(clientTaxSrc).toContain("unclassified");

    // 1) Runtime canonicalExamTypeGroup CHỈ đọc exam_type (exam_type rỗng -> 'unclassified', không đoán từ tiêu đề)
    const runtimeCases: Array<{ title: string; examType: string; expected: string }> = [
      {
        title: "Đề kiểm tra cuối kỳ 1 Toán 12 Trường THPT Nguyễn Thượng Hiền 2026-2027",
        examType: "",
        expected: "unclassified",
      },
      {
        title: "Đề kiểm tra GK1 Toán 11 Trường THCS và THPT Đinh Thiện Lý",
        examType: "",
        expected: "unclassified",
      },
      {
        title: "Đề thi GHK2 Toán 10 THPT Chuyên Lê Hồng Phong",
        examType: "",
        expected: "unclassified",
      },
      {
        title: "Đề kiểm tra CK2 Toán 11 Trường THPT Gia Định",
        examType: "Cuối học kỳ II",
        expected: "HK2",
      },
      {
        title: "Đề thi thử Tốt nghiệp THPT 2027 lần 1 Sở GD&ĐT Nghệ An",
        examType: "Thi thử Tốt nghiệp THPT",
        expected: "THPT",
      },
      {
        title: "Đề thi thử ĐGNL chuyên biệt Toán H-SCA 2027 ĐHSP TP.HCM",
        examType: "ĐGNL chuyên biệt (H-SCA)",
        expected: "HSCA",
      },
    ];
    for (const c of runtimeCases) {
      expect(serverCanonicalExamTypeGroup(c.title, c.examType)).toBe(c.expected as any);
    }

    // 2) Công cụ offline remediation vẫn bóc nhiễu 'Trường THPT' sạch sẽ
    expect(inferLegacyExamGroupFromTitleForRemediation("Đề kiểm tra cuối kỳ 1 Toán 12 Trường THPT Nguyễn Thượng Hiền 2026-2027", "")).toBe("HK1");
    expect(inferLegacyExamGroupFromTitleForRemediation("Đề kiểm tra GK1 Toán 11 Trường THCS và THPT Đinh Thiện Lý", "")).toBe("GK1");
    expect(inferLegacyExamGroupFromTitleForRemediation("Đề thi GHK2 Toán 10 THPT Chuyên Lê Hồng Phong", "")).toBe("GK2");

    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
    const [e1] = await db
      .insert(schema.libraryExams)
      .values({
        ownerId: 0,
        title: "Đề CK1 Toán 11 Trường THPT Trưng Vương",
        examType: "Thi thử Tốt nghiệp THPT",
        school: "THPT Trưng Vương",
        province: "TP.HCM",
        schoolYear: "2026-2027",
        status: "published",
        visibility: "public",
        ownerApproved: 1,
      })
      .returning({ id: schema.libraryExams.id });

    const ownerCtx = makeCtxForTest(db, { isOwner: true });

    // Admin đổi lại nhãn hàng loạt bằng mã TERM:HK1 + đổi khối 11 + bật ghim mặt tiền
    const rType = await Actions.bulkUpdateLibraryExams.handler(ownerCtx, {
      action: "set_exam_type",
      ids: [e1!.id],
      targetExamType: "TERM:HK1",
    });
    expect(rType.changed).toBe(1);

    const rGrade = await Actions.bulkUpdateLibraryExams.handler(ownerCtx, {
      action: "set_grade",
      ids: [e1!.id],
      targetGrade: "11",
    });
    expect(rGrade.changed).toBe(1);

    const rPin = await Actions.bulkUpdateLibraryExams.handler(ownerCtx, {
      action: "set_showcase_pin",
      ids: [e1!.id],
      showcasePinned: true,
    });
    expect(rPin.changed).toBe(1);

    const updated = sqlite
      .query(`SELECT exam_type, inferred_term, inferred_grade, showcase_pinned FROM library_exams WHERE id = ?`)
      .get(e1!.id) as { exam_type: string; inferred_term: string; inferred_grade: string; showcase_pinned: number };
    expect(updated.exam_type).toBe("Cuối học kỳ I");
    expect(updated.inferred_term).toBe("HK1");
    expect(updated.inferred_grade).toBe("11");
    expect(updated.showcase_pinned).toBe(1);
  });

  test("KT-W2-02 (ADM-02 / P0): Thống nhất đơn nguồn Vé Học & Thi Thử 39.000đ / 7 ngày giữa /bang-gia (StudentPlus) và Showroom (tự nâng cấp bản 14 ngày cũ & tương thích ngược mã plus14)", async () => {
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
    ensureStudentPlusSchema(db);
    ensureCommercialShowroomSchema(db);

    // Giả lập DB cũ trên Production đang lưu chuỗi JSON mặc định cũ plus14 = 14 ngày / 39.000đ
    const legacyPackagesJson = JSON.stringify([
      {
        id: "plus14",
        label: "Gói Khởi Động 14 Ngày",
        days: 14,
        amountVnd: 39_000,
        badge: "Học thử tiết kiệm",
        enabled: true,
        tier: "exam_only",
      },
      {
        id: "plus30",
        label: "Gói Tăng Tốc 30 Ngày",
        days: 30,
        amountVnd: 79_000,
        badge: "Phổ biến nhất",
        enabled: true,
        tier: "self_paced_plus",
      },
    ]);
    sqlite.query(`UPDATE student_plus_settings SET packages_json = ? WHERE id = 1`).run(legacyPackagesJson);

    // Khởi chạy lại ensureStudentPlusSchema -> tự động đồng bộ về 7 ngày / 39.000đ
    ensureStudentPlusSchema(db);

    const plusStatus = getStudentPlusStatus(db, null);
    expect(plusStatus.packages[0]!.days).toBe(7);
    expect(plusStatus.packages[0]!.amountVnd).toBe(39_000);
    expect(plusStatus.packages.some((p) => p.days === 14 && p.amountVnd === 39_000)).toBe(false);

    const showroom = getPublicShowroomCatalog(db, {});
    if (showroom.tripwireCard) {
      expect(showroom.tripwireCard.priceVnd).toBe(39_000);
    }

    // Khách cũ gửi alias packageId = 'plus14' qua RPC createStudentPlusOrder vẫn đặt được gói 7 ngày / 39.000đ không lỗi
    saveSiteComplianceConfig(db, {
      commerceMode: "live",
      enableStudentPlusSales: true,
      legalName: "HỘ KINH DOANH HỌC GÌ HỌC ĐI",
      registrationNumber: "41Q8045123",
      taxCode: "8765432109",
      registeredAddress: "TP.HCM",
      representativeName: "Trần Vương Lập Đông",
      contactPhone: "0909123456",
      contactEmail: "hotro@hocgihocdi.online",
      bankBin: "970422",
      bankName: "MBBank",
      bankAccountNumber: "0909123456",
      bankAccountHolder: "TRAN DONG",
    });
    const reg = await Actions.registerStudent.handler(makeCtxForTest(db), {
      name: "Học Sinh Plus",
      email: "hsplus-w2@test.vn",
      password: "Password123!",
      grade: "12",
      province: "Tây Ninh",
      schoolName: "THPT Gò Dầu",
    });

    const legacyAliasOrd = await Actions.createStudentPlusOrder.handler(makeCtxForTest(db), {
      sessionToken: reg.sessionToken,
      packageId: "plus14",
    });
    expect(legacyAliasOrd.durationDays).toBe(7);
    expect(legacyAliasOrd.amountVnd).toBe(39_000);
  });

  test("KT-W2-03 (ADM-04 / P1): Gọt sạch đuôi tên tệp thô (.docx/.doc/.tex/.pdf/_cleaned) và tự suy luận khối 10/11/12 kèm sổ kiểm toán w2_library_exam_relabel_audit", async () => {
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
    const [rawExam] = await db
      .insert(schema.libraryExams)
      .values({
        ownerId: 0,
        title: "De_kiem_tra_GK1_Toan_11_THPT_Bui_Thi_Xuan_2026_cleaned.docx",
        examType: "Thi thử Tốt nghiệp THPT",
        school: "THPT Bùi Thị Xuân",
        province: "TP.HCM",
        schoolYear: "2026-2027",
        status: "published",
        visibility: "public",
        ownerApproved: 1,
      })
      .returning({ id: schema.libraryExams.id });

    const rep = remediateWave2DataDb(sqlite as any);
    expect(rep.adm04_cleanedRawFileExamTitlesCount).toBeGreaterThanOrEqual(1);
    expect(rep.adm01_relabeledSemesterExamsCount).toBeGreaterThanOrEqual(1);
    expect(rep.adm04_inferredMissingExamGradesCount).toBeGreaterThanOrEqual(1);

    const row = sqlite
      .query(`SELECT title, exam_type, inferred_grade FROM library_exams WHERE id = ?`)
      .get(rawExam!.id) as { title: string; exam_type: string; inferred_grade: string };
    expect(row.title).not.toMatch(/\.docx|_cleaned/i);
    expect(row.exam_type).toBe("Giữa học kỳ I");
    expect(row.inferred_grade).toBe("11");

    const auditCount = (
      sqlite.query(`SELECT COUNT(*) AS c FROM w2_library_exam_relabel_audit WHERE exam_id = ?`).get(rawExam!.id) as { c: number }
    ).c;
    expect(auditCount).toBe(1);
  });

  test("KT-W2-04 (ADM-07 / P1): Đồng bộ 2 chiều cấu hình ngân hàng Owner trên cả 3 cổng Admin (saveComplianceConfig <-> savePaymentInstructions <-> Studio CMS save-bank) & mã VietQR", async () => {
    const { db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
    ensureCommercialShowroomSchema(db);
    ensureV34SchemaAndHygiene(db);

    const ownerCtx = makeCtxForTest(db, { isOwner: true });

    // Cổng 1: Lưu từ tab Pháp lý & Thương mại (saveComplianceConfig)
    await Actions.saveComplianceConfig.handler(ownerCtx, {
      commerceMode: "live",
      enableCourseSales: true,
      legalName: "HỘ KINH DOANH HỌC GÌ HỌC ĐI",
      registrationNumber: "41Q8045123",
      taxCode: "8765432109",
      registeredAddress: "TP.HCM",
      representativeName: "Trần Vương Lập Đông",
      contactPhone: "0909123456",
      contactEmail: "hotro@hocgihocdi.online",
      bankBin: "970436",
      bankName: "Vietcombank",
      bankAccountNumber: "1029384756",
      bankAccountHolder: "TRAN DONG VCB",
    });

    // Cổng 2: Lưu từ Sovereign Studio CMS (/api/docx-shuffle/admin/cms/save-bank — trước đây gõ sai bảng teacher_bank_settings!)
    const saveBankUrl = "http://127.0.0.1:3000/api/docx-shuffle/admin/cms/save-sepay-secrets";
    const cmsResp = await handleOwnerCmsApiV35(
      new Request(saveBankUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          bank: {
            bankBin: "970416",
            bankName: "ACB",
            accountNumber: "8888999966",
            accountHolder: "TRAN DONG ACB",
          },
        }),
      }),
      new URL(saveBankUrl),
      "/api/docx-shuffle/admin/cms/save-sepay-secrets",
      db,
      tmpdir(),
    );
    expect(cmsResp.status).toBe(200);

    const pubComp1 = await Actions.getPublicComplianceConfig.handler(makeCtxForTest(db), {});
    expect(pubComp1.bankBin).toBe("970416");
    expect(pubComp1.bankAccountNumber).toBe("8888999966");

    // Cổng 3: Lưu từ savePaymentInstructions -> cập nhật ngược lại sang site_compliance_settings
    await Actions.savePaymentInstructions.handler(ownerCtx, {
      paymentInstructions: "Quét VietQR tự động 24/7",
      bankBin: "970422",
      bankName: "MBBank",
      accountNumber: "5566778899",
      accountHolder: "TRAN DONG MB",
    });

    const pubComp2 = await Actions.getPublicComplianceConfig.handler(makeCtxForTest(db), {});
    expect(pubComp2.bankBin).toBe("970422");
    expect(pubComp2.bankAccountNumber).toBe("5566778899");

    await db.insert(schema.courses).values({
      id: 91,
      ownerId: 0,
      title: "Gói Đề Kiểm Chứng Ngân Hàng",
      grade: "12",
      priceVnd: 39_000,
      status: "published",
    });
    const ord = createShowroomOrder(db, {
      targetKind: "course",
      targetId: 91,
      tier: "basic",
      learnerName: "Em Kiểm Chứng",
      learnerEmail: "bankcheck@test.vn",
      buyerGrade: "12",
    });
    expect(ord.bank.accountNumber).toBe("5566778899");
    expect(ord.qrPayload ?? "").toContain("5566778899");
  });

  test("KT-W2-05 (ADM-10 / P1): Bộ lọc Hộp thư Góp ý & Báo lỗi đẩy xuống SQL có chỉ mục (< 80ms), nhận đủ alias rút gọn và trần phân trang G2", async () => {
    const { db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
    const reg = await Actions.registerStudent.handler(makeCtxForTest(db), {
      name: "Em Góp Ý",
      email: "gopy-w2@test.vn",
      password: "Password123!",
      grade: "12",
      province: "Tây Ninh",
      schoolName: "THPT Gò Dầu",
    });

    await db.insert(schema.studentFeedbackReports).values([
      {
        studentId: reg.student.id,
        category: "tex_display",
        targetKind: "bank_question",
        targetId: 101,
        message: "Công thức căn bậc hai bị vỡ dòng trên màn nhỏ",
        status: "open",
        createdAt: 1_790_000_010_000,
      },
      {
        studentId: reg.student.id,
        category: "wrong_answer",
        targetKind: "library_question",
        targetId: 202,
        message: "Đáp án câu 12 phải là B thay vì C",
        status: "open",
        createdAt: 1_790_000_020_000,
      },
      {
        studentId: reg.student.id,
        category: "other",
        targetKind: "app",
        targetId: null,
        message: "Em muốn hỏi mã giảm giá voucher chuyển khoản học phí",
        status: "open",
        createdAt: 1_790_000_030_000,
      },
    ]);

    const ownerCtx = makeCtxForTest(db, { isOwner: true });
    const t0 = performance.now();
    const latexRes = await Actions.listStudentFeedback.handler(ownerCtx, {
      status: "all",
      category: "latex",
      limit: 50,
      offset: 0,
    });
    const elapsedMs = performance.now() - t0;
    expect(elapsedMs).toBeLessThan(80);
    expect(latexRes.totalCount).toBe(1);
    expect(latexRes.reports[0]!.category).toBe("tex_display");

    const promoRes = await Actions.listStudentFeedback.handler(ownerCtx, {
      status: "all",
      category: "promo",
      limit: 50,
      offset: 0,
    });
    expect(promoRes.totalCount).toBe(1);
    expect(promoRes.reports[0]!.message).toContain("voucher");
  });

  test("KT-W2-06 (GV-02 / P1): Giáo viên ngoài gọi listMyClasses trả 200 OK (lớp của chính GV) & gọi listStudentInsights trả lỗi phân quyền chuẩn HTTP 403 (không rơi vào HTTP 500)", async () => {
    const { db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
    const { teacherId, teacherToken } = await seedApprovedTeacherWithSession(db, "gv-lop@example.com");

    await db.insert(schema.courses).values({
      id: 301,
      ownerId: teacherId,
      title: "Lớp Toán 11 Thầy Minh",
      grade: "11",
      priceVnd: 0,
      status: "published",
      classCode: "MINH11",
    });

    const myClasses = await Actions.listMyClasses.handler(makeCtxForTest(db), { teacherToken });
    expect(myClasses.classes.length).toBe(1);
    expect(myClasses.classes[0]!.title).toBe("Lớp Toán 11 Thầy Minh");

    let caughtErr: unknown = null;
    try {
      await Actions.listStudentInsights.handler(makeCtxForTest(db), { teacherToken });
    } catch (err) {
      caughtErr = err;
    }
    expect(caughtErr).not.toBeNull();
    expect(classifyRpcHttpStatusV104(caughtErr)).toBe(403);
  });

  test("KT-W2-07 (GV-03 / P1): Giáo viên ngoài gọi getTeacherOnboarding trả 200 OK với thông tin trường/lớp của chính GV thay vì bị chặn requireOwner", async () => {
    const { db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
    const { teacherId, teacherToken } = await seedApprovedTeacherWithSession(db, "gv-onboard@example.com");

    await db.insert(schema.courses).values({
      id: 302,
      ownerId: teacherId,
      title: "12A1 Chuyên Toán",
      grade: "12",
      priceVnd: 0,
      status: "published",
    });

    const ob = await Actions.getTeacherOnboarding.handler(makeCtxForTest(db), { teacherToken });
    expect(ob.fullName).toBe("Thầy Nguyễn Văn Minh");
    expect(ob.school).toBe("THPT Gò Dầu");
    expect(ob.classes).toContain("12A1 Chuyên Toán");
    expect(ob.completed).toBe(true);
  });

  test("KT-W2-08 (GV-04 / P2): Xóa nghịch lý remainingFreeUnlocksToday > 0 nhưng lockAdvancedCasio: true trên cả getStudentReviewHub và listCasioSkills", async () => {
    const { db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
    ensureStudentPlusSchema(db);
    const { teacherToken } = await seedApprovedTeacherWithSession(db, "gv-casio@example.com");

    const casioGv = await Actions.listCasioSkills.handler(makeCtxForTest(db), { teacherToken });
    expect(casioGv.remainingFreeUnlocksToday).toBeGreaterThan(0);
    expect(casioGv.lockAdvancedCasio).toBe(false);

    const reg = await Actions.registerStudent.handler(makeCtxForTest(db), {
      name: "Em Ôn Tập Casio",
      email: "casiohs-w2@test.vn",
      password: "Password123!",
      grade: "12",
      province: "Tây Ninh",
      schoolName: "THPT Gò Dầu",
    });

    const casioStu = await Actions.listCasioSkills.handler(makeCtxForTest(db), {
      sessionToken: reg.sessionToken,
    });
    if (casioStu.remainingFreeUnlocksToday > 0) {
      expect(casioStu.lockAdvancedCasio).toBe(false);
    }

    const reviewHub = await Actions.getStudentReviewHub.handler(makeCtxForTest(db), {
      sessionToken: reg.sessionToken,
    });
    if (reviewHub.casioHub.remainingFreeUnlocksToday > 0) {
      expect(reviewHub.casioHub.lockAdvancedCasio).toBe(false);
    }
  });

  test("KT-W2-09 (GV-05 / P1): Cấp đúng 3 lượt trộn đề miễn phí (freeCreditsOnSignup) idempotent 1 lần duy nhất kể cả khi ví 0 lượt được khởi tạo sớm trước bước xác thực", async () => {
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
    ensureShuffleSchema(db);
    const { teacherId } = await seedApprovedTeacherWithSession(db, "gv-shuffle-3luot@example.com");

    // Giả lập dòng ví 0 lượt đã tồn tại sớm nhưng chưa được đánh dấu free_grant_claimed / initial_free_grant_applied
    sqlite
      .query(
        `INSERT INTO teacher_shuffle_wallets (teacher_id, credits, total_purchased, free_grant_claimed, initial_free_grant_applied, updated_at)
         VALUES (?, 0, 0, 0, 0, ?)`,
      )
      .run(teacherId, Date.now());

    const w1 = getOrInitTeacherShuffleWallet(db, {
      teacherId,
      email: "gv-shuffle-3luot@example.com",
    });
    expect(w1.credits).toBe(3);

    // Gọi lần 2 không bao giờ cộng trùng lần nữa
    const w2 = getOrInitTeacherShuffleWallet(db, {
      teacherId,
      email: "gv-shuffle-3luot@example.com",
    });
    expect(w2.credits).toBe(3);
  });

  test("KT-W2-10 (HS-01 / P1): Số đề Thi thử TN THPT / V-ACT / H-SCA trên Mặt tiền (getSiteContent.stats) khớp 1:1 với Thư viện đề sau khi lọc sạch đề học kỳ trường THPT", async () => {
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });

    await db.insert(schema.libraryExams).values([
      {
        ownerId: 0,
        title: "Đề thi thử Tốt nghiệp THPT 2027 Sở GD&ĐT Hà Nội",
        examType: "Thi thử Tốt nghiệp THPT",
        school: "Sở GD&ĐT Hà Nội",
        province: "Hà Nội",
        schoolYear: "2026-2027",
        status: "published",
        visibility: "public",
        ownerApproved: 1,
      },
      {
        ownerId: 0,
        title: "Đề kiểm tra CK1 Toán 12 Trường THPT Lê Quý Đôn",
        examType: "Thi thử Tốt nghiệp THPT",
        school: "THPT Lê Quý Đôn",
        province: "TP.HCM",
        schoolYear: "2026-2027",
        status: "published",
        visibility: "public",
        ownerApproved: 1,
      },
      {
        ownerId: 0,
        title: "Đề thi thử ĐGNL ĐHQG TP.HCM V-ACT Đợt 1 2027",
        examType: "ĐGNL V-ACT",
        school: "ĐHQG TP.HCM",
        province: "TP.HCM",
        schoolYear: "2026-2027",
        status: "published",
        visibility: "public",
        ownerApproved: 1,
      },
      {
        ownerId: 0,
        title: "Đề thi đánh giá năng lực chuyên biệt H-SCA ĐHSP TP.HCM",
        examType: "ĐGNL H-SCA",
        school: "ĐHSP TP.HCM",
        province: "TP.HCM",
        schoolYear: "2026-2027",
        status: "published",
        visibility: "public",
        ownerApproved: 1,
      },
    ]);

    remediateWave2DataDb(sqlite as any);

    const site = await Actions.getSiteContent.handler(makeCtxForTest(db), {});
    expect(site.stats.examCount).toBe(4);
    expect(site.stats.graduationExamCount).toBe(1);
    expect(site.stats.vactExamCount).toBe(1);
    expect(site.stats.hscaExamCount).toBe(1);

    const libAll = await Actions.listExamLibrary.handler(makeCtxForTest(db), {
      includePastTerms: true,
      limit: 100,
    });
    expect(libAll.totalExams).toBe(site.stats.examCount);

    const libThpt = await Actions.listExamLibrary.handler(makeCtxForTest(db), {
      examType: "TERM:THPT",
      includePastTerms: true,
      limit: 100,
    });
    expect(libThpt.totalExams).toBe(site.stats.graduationExamCount);
  });

  test("KT-W2-11 (HS-02 & ADM-13 / P1): Tách đề GK1 khỏi Course 22, lưu trữ có hoàn tác khóa v1 trùng vào course_archive_audit_w2, và đồng bộ bộ đếm Bài/Câu > 0 giữa Admin == Mặt tiền == HS", async () => {
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
    ensureCommercialShowroomSchema(db);
    ensureV34SchemaAndHygiene(db);

    // ensureCommercialShowroomSchema đã seed kệ Showroom chuẩn (Kho Trường & Sở tn_7plus + Khóa Toán 12 KNTT sgk_12);
    // chèn thêm 1 khóa Seed v1 cũ trùng lặp (id = 901, storefront_shelf = 'none', 0 học viên) như trên Production
    await db.insert(schema.courses).values({
      id: 901,
      ownerId: 0,
      title: "Khóa Toán 12 Seed V1 Trùng Lặp Cũ",
      grade: "12",
      priceVnd: 199_000,
      status: "published",
    });
    sqlite.exec(`UPDATE courses SET storefront_shelf = 'none' WHERE id = 901`);

    const tnCourse = sqlite
      .query(`SELECT id FROM courses WHERE owner_id = 0 AND product_kind = 'exam_pack' AND target_segment = 'tn_7plus' LIMIT 1`)
      .get() as { id: number };
    const sgk12Course = sqlite
      .query(`SELECT id FROM courses WHERE owner_id = 0 AND target_segment = 'sgk_12' LIMIT 1`)
      .get() as { id: number };

    const [exThpt, exGk1] = await db
      .insert(schema.libraryExams)
      .values([
        {
          ownerId: 0,
          title: "DĐGVT 01 — Đề thi thử TN THPT 2027 Sở Hà Tĩnh",
          examType: "Thi thử Tốt nghiệp THPT",
          school: "Sở GD&ĐT Hà Tĩnh",
          province: "Hà Tĩnh",
          schoolYear: "2026-2027",
          status: "published",
          visibility: "public",
          ownerApproved: 1,
        },
        {
          ownerId: 0,
          title: "Đề kiểm tra Giữa HK1 (GK1) Toán 12 THPT Chuyên Trần Đại Nghĩa",
          examType: "Thi thử Tốt nghiệp THPT",
          school: "THPT Chuyên Trần Đại Nghĩa",
          province: "TP.HCM",
          schoolYear: "2026-2027",
          status: "published",
          visibility: "public",
          ownerApproved: 1,
        },
      ])
      .returning({ id: schema.libraryExams.id });

    sqlite.exec(`
      INSERT INTO course_exam_items (course_id, slot_number, variant_role, library_exam_id, title_override, duration_minutes, created_at, updated_at)
      VALUES
        (${tnCourse.id}, 1, 'original', ${exThpt!.id}, 'Đề thi thử TN THPT Sở Hà Tĩnh', 90, 1790000000000, 1790000000000),
        (${tnCourse.id}, 2, 'original', ${exGk1!.id}, 'Đề kiểm tra GK1 Toán 12 Trần Đại Nghĩa', 90, 1790000000000, 1790000000000);
    `);

    const rep = remediateWave2DataDb(sqlite as any);
    expect(rep.hs02_unlinkedSemesterExamsFromCourse22).toBe(1);
    expect(rep.adm13_archivedDuplicateV1Courses.map((c) => c.courseId)).toContain(901);

    const wsGuest = await Actions.getWorkspace.handler(makeCtxForTest(db), {});
    expect(wsGuest.courses.map((c) => c.id)).not.toContain(901);
    for (const c of wsGuest.courses) {
      expect(c.lessonCount).toBeGreaterThan(0);
      expect(c.questionCount).toBeGreaterThan(0);
    }

    const wsSgk12 = wsGuest.courses.find((c) => c.id === sgk12Course.id)!;
    expect(wsSgk12.lessonCount).toBe(32);

    const detailSgk12 = await Actions.getCourse.handler(makeCtxForTest(db), { id: sgk12Course.id });
    expect(detailSgk12.lessons.length).toBe(wsSgk12.lessonCount);

    const bootUrl = "http://127.0.0.1:3000/api/docx-shuffle/admin/cms/bootstrap";
    const bootResp = await handleOwnerCmsApiV35(
      new Request(bootUrl),
      new URL(bootUrl),
      "/api/docx-shuffle/admin/cms/bootstrap",
      db,
      tmpdir(),
    );
    expect(bootResp.status).toBe(200);
    const bootJson = (await bootResp.json()) as { courses: Array<{ id: number; lessonCount: number; questionCount?: number }> };
    const adminSgk12 = bootJson.courses.find((c) => c.id === sgk12Course.id)!;
    expect(adminSgk12.lessonCount).toBe(wsSgk12.lessonCount);
    expect(bootJson.courses.map((c) => c.id)).not.toContain(901);
  });

  test("KT-W2-12 (HS-03 / P1): Bộ đếm Video công khai đơn nguồn khớp 100% giữa getSiteContent, listSolutionVideos và getStudentMissions (loại bỏ Casio trỏ video_id mồ côi)", async () => {
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });

    const [vid1] = await db
      .insert(schema.solutionVideos)
      .values({
        ownerId: 0,
        title: "Chữa câu Cực trị hàm số bậc ba",
        kind: "solution",
        visibility: "public",
        videoUrl: "https://hocgihocdi.online/media/demo1.mp4",
      })
      .returning({ id: schema.solutionVideos.id });

    sqlite
      .query(
        `INSERT INTO casio_skills (code, skill_code, grade, topic, title, video_id, video_url, calculators_json, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1790000000000, 1790000000000)`,
      )
      .run(
        "CASIO_OK_1",
        "CASIO_OK_1",
        12,
        "Hàm số",
        "Bấm cực trị nhanh",
        vid1!.id,
        "",
        JSON.stringify({
          fx580vnx: { videoUrl: "https://cdn/580.mp4" },
          fx880btg: { videoUrl: "https://cdn/880.mp4" },
        }),
      );
    sqlite
      .query(
        `INSERT INTO casio_skills (code, skill_code, grade, topic, title, video_id, video_url, calculators_json, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1790000000000, 1790000000000)`,
      )
      .run("CASIO_ORPHAN", "CASIO_ORPHAN", 12, "Logarit", "Link mồ côi", 999999, "", "{}");

    const reg = await Actions.registerStudent.handler(makeCtxForTest(db), {
      name: "Em Xem Video",
      email: "videohs@test.vn",
      password: "Password123!",
      grade: "12",
      province: "Tây Ninh",
      schoolName: "THPT Gò Dầu",
    });

    const site = await Actions.getSiteContent.handler(makeCtxForTest(db), {});
    const libVid = await Actions.listSolutionVideos.handler(makeCtxForTest(db), {});
    const missions = await Actions.getStudentMissions.handler(makeCtxForTest(db), {
      sessionToken: reg.sessionToken,
    });

    expect(site.stats.videoCount).toBe(3); // 1 solution video + 2 valid Casio clips (orphan skipped!)
    expect(libVid.totalVideoCount).toBe(site.stats.videoCount);
    expect(missions.totalVideos).toBe(site.stats.videoCount);
  });

  test("KT-W2-13 (HS-08 / P2): getPreExamFormulaDrill({}) không truyền token/examId/libraryExamId tự suy luận bộ thẻ công thức mặc định (200 OK, không văng 500)", async () => {
    const { db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
    seedFormulaCards(db);

    const drill = await Actions.getPreExamFormulaDrill.handler(makeCtxForTest(db), {});
    expect(drill.cards.length).toBeGreaterThanOrEqual(3);
    expect(["thpt_graduation", "lesson_periodic", "vact_dgnl"]).toContain(drill.mode);
  });

  test("KT-W2-14 (HS-09 / P1): loginStudentWithPassword trả đầy đủ hồ sơ (grade, ownerId, province, schoolName, commitmentCompleted) không làm rỗng khối lớp sau đăng nhập", async () => {
    const { db } = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });

    await Actions.registerStudent.handler(makeCtxForTest(db), {
      name: "Lê Minh Khôi",
      email: "minhkhoi11@test.vn",
      password: "KhoiPassword11!",
      grade: "11",
      province: "Tây Ninh",
      schoolName: "THPT Quang Trung",
    });

    const loggedIn = await Actions.loginStudentWithPassword.handler(makeCtxForTest(db), {
      email: "minhkhoi11@test.vn",
      password: "KhoiPassword11!",
    });

    expect(loggedIn.student.grade).toBe("11");
    expect(loggedIn.student.ownerId).toBe(0);
    expect(loggedIn.student.province).toBe("Tây Ninh");
    expect(loggedIn.student.schoolName).toBe("THPT Quang Trung");
    expect(typeof loggedIn.student.commitmentCompleted).toBe("boolean");
    expect(typeof loggedIn.student.profileCompleted).toBe("boolean");
  });
});
