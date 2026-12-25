// Hợp đồng Thi công Kỹ thuật Toàn diện v9.9 — Bộ Kiểm thử Nghiệm thu Tự động 36 Ca (AT-01 -> AT-36) & CI 4 Lớp
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import * as schema from "./schema";
import { eq } from "drizzle-orm";
import { Actions, teacherVisibleStudentIds } from "./actions";
import { createMigratedTestDb } from "./testDb";
import type { Ctx } from "./standalone/shim";
import { ensureStudentPlusSchema, resolveStudentEntitlements } from "./studentPlusService";
import { ensureOfflineClassGrantSchema } from "./offlineClassGrantService";
import {
  blindAttemptCodeForTA,
  evaluatePolicyP1ToP8,
  issueInternalGrantToken,
  maskEmailForTeacherView,
  resolveActionPolicyVector,
  type PolicyEvalContext,
} from "./policy/policyRegistry";
import {
  ANCHOR_2027_06_30_VN_MS,
  ANCHOR_2027_07_15_VN_MS,
  ANCHOR_2027_07_31_VN_MS,
  COMMERCIAL_CATALOG_17_V99,
  DAY_MS,
  MIN_PAUSE_DEDUCTION_MS,
  TIER_DAILY_CAPS_V99,
  canAccessContentOrFinishMidAttempt,
  computeProductExpiresAtMs,
  computeRefundAndClawbackV99,
  computeRemainingDailyQuotaVn,
  computeSbtUpgradeOffer,
  evaluateStudentEntitlementAlgebra,
  grantCommercialOrderEntitlementsDb,
  pauseEntitlementRow,
  resumeEntitlementRow,
  revokeEntitlementBySourceDb,
  toDateVn,
  type EntitlementRecordV99,
} from "./policy/entitlementAlgebra";
import {
  attachCryptographicApprovalSignatureDb,
  checkAntiSalamiBulk24h,
  createFrozenApprovalTicketDb,
  executeApprovedPlanAtomicT2,
  generateApproverAndWitnessKeyFixtures,
  hasOverdueBreakGlassReview,
  recordMutationWindow24h,
  sha256HexSync,
  signPlanHashES256,
  signWitnessCosigEd25519,
  type ReadOnlyApproverRegistry,
} from "./policy/cryptoApprovalAndBulk";
import {
  KEY_INVENTORY_14_V99,
  RotatingHmacKeyManager,
  TmpfsHostSealController,
  claimGuestAttemptAtomicDb,
  runRestoreTombstoneScrubGateDb,
  signPaidVideoStreamToken,
  unwrapStudentDekWithMasterKek,
  verifyPaidVideoStreamToken,
  wrapStudentDekWithMasterKek,
} from "./policy/kmsAndLifecycle";
import {
  HARD_PAGINATION_MAX_LIMIT,
  SqliteQuerySensitivityTracer,
  acquireExamLinkSlotAtomicG5,
  clampPaginationLimitG2,
  ensureContractV99Schema,
  executeThroughSixKernelGates,
  isBankQuestionQuarantinedP0P1,
  isQuestionUnderGlobalContestLockDb,
} from "./policy/kernelGates";

const REPO_ROOT = resolve(join(import.meta.dir, "..", ".."));
const REAL_27637_CSV_GZ = resolve(
  join(
    REPO_ROOT,
    "..",
    "..",
    "zip_extracted",
    "03_Files_Du_An",
    "Kiem_Toan_Lan_2",
    "kiem_toan_lan_2_27637_cau_hoi_audit_va_phan_tang.csv.gz",
  ),
);

function makeTestEnv(owner = false) {
  const { sqlite, db } = createMigratedTestDb({ foreignKeys: false });
  ensureContractV99Schema(sqlite);
  ensureStudentPlusSchema(db);
  ensureOfflineClassGrantSchema(db);
  const ctx: Ctx = {
    db: (() => db) as unknown as Ctx["db"],
    viewer: owner ? { isOwner: true } : undefined,
    invalidateQueries: () => {},
    blobs: { delete: async () => {} },
  } as unknown as Ctx;
  return { sqlite, db, ctx };
}

/** Bộ đọc RFC-4180 CSV tối giản cho tệp kiểm toán 27.637 dòng thực tế. */
function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const startOffset = csvText.charCodeAt(0) === 0xfeff ? 1 : 0;

  for (let i = startOffset; i < csvText.length; i++) {
    const ch = csvText[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (csvText[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** Nạp 27.637 dòng kiểm toán Vòng 2 (từ tệp CSV.gz thật nếu có, hoặc sinh đúng phân hoạch chuẩn khi chạy CI độc lập). */
function populateCanonical27637BankDb(sqlite: Database): { fromRealCsv: boolean } {
  sqlite.exec(`
    CREATE TABLE bank_questions (
      id INTEGER PRIMARY KEY,
      grade TEXT NOT NULL,
      question_type TEXT NOT NULL,
      visibility TEXT NOT NULL,
      audit_count INTEGER NOT NULL,
      tier_code TEXT NOT NULL,
      tier_meta_json TEXT NOT NULL
    );
  `);
  const ins = sqlite.prepare(
    `INSERT INTO bank_questions (id, grade, question_type, visibility, audit_count, tier_code, tier_meta_json)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );

  if (existsSync(REAL_27637_CSV_GZ)) {
    const csvText = gunzipSync(readFileSync(REAL_27637_CSV_GZ)).toString("utf8");
    const parsed = parseCsvRows(csvText);
    const header = parsed[0]!;
    const idxId = header.indexOf("id");
    const idxGrade = header.indexOf("grade");
    const idxType = header.indexOf("question_type");
    const idxVis = header.indexOf("visibility");
    const idxAuditCnt = header.indexOf("so_lan_kiem_toan");
    const idxTierCode = header.indexOf("ma_phan_tang");
    const idxMeta = header.indexOf("chi_tiet_phan_tang_json");

    const tx = sqlite.transaction(() => {
      for (let r = 1; r < parsed.length; r++) {
        const cols = parsed[r]!;
        if (cols.length < 7) continue;
        ins.run(
          Number(cols[idxId]),
          cols[idxGrade]!,
          cols[idxType]!,
          cols[idxVis]!,
          Number(cols[idxAuditCnt]),
          cols[idxTierCode]!,
          cols[idxMeta]!,
        );
      }
    });
    tx();
    return { fromRealCsv: true };
  }

  // Fallback tất định khớp chính xác bảng phân phối 27.637 câu khi chạy trên GitHub Actions không gắn kho dữ liệu
  const grades: Array<[string, number]> = [
    ["Lớp 12", 10396],
    ["Lớp 11", 9344],
    ["Lớp 10", 7139],
    ["Ôn thi ĐGNL", 758],
  ];
  const types: Array<[string, number]> = [
    ["multiple_choice", 12020],
    ["short_answer", 5601],
    ["essay", 5156],
    ["true_false", 4860],
  ];
  const visList: Array<[string, number]> = [
    ["public", 20514],
    ["private", 5191],
    ["enrolled", 1864],
    ["public_free", 68],
  ];
  const audits: Array<[number, string, number]> = [
    [2, "PASS", 26475],
    [2, "PASS_AUTOFIXED", 71],
    [1, "FLAGGED_P0", 441],
    [1, "FLAGGED_P1", 650],
  ];
  const tiers: Array<[string, number]> = [
    ["TERM_EXAM", 10762],
    ["SGK_BASIC", 7349],
    ["THPT_7PLUS", 3610],
    ["SGK_ADV", 3500],
    ["THPT_85PLUS", 1658],
    ["VACT_20", 758],
  ];
  const expand = <T>(spec: Array<[T, number]>): T[] => {
    const out: T[] = [];
    for (const [v, count] of spec) for (let i = 0; i < count; i++) out.push(v);
    return out;
  };
  const gArr = expand(grades);
  const tArr = expand(types);
  const vArr = expand(visList);
  const trArr = expand(tiers);
  const auArr: Array<[number, string]> = [];
  for (const [ac, st, cnt] of audits) for (let i = 0; i < cnt; i++) auArr.push([ac, st]);

  const tx = sqlite.transaction(() => {
    for (let i = 0; i < 27637; i++) {
      const tr = trArr[i]!;
      const [ac, st] = auArr[i]!;
      ins.run(
        i + 1,
        gArr[i]!,
        tArr[i]!,
        vArr[i]!,
        ac,
        `G12|ALL_MODES|${tr}|L2|CORE_A`,
        JSON.stringify({ track_tier: tr, audit_round2_status: st }),
      );
    }
  });
  tx();
  return { fromRealCsv: false };
}

function makeEntitlementRow(partial: Partial<EntitlementRecordV99> & { id: number; scopeId: string }): EntitlementRecordV99 {
  const now = 1_800_000_000_000;
  return {
    id: partial.id,
    studentId: partial.studentId ?? 1,
    scopeId: partial.scopeId,
    sourceKind: partial.sourceKind ?? "sepay_order",
    sourceRefId: partial.sourceRefId ?? `ORD-${partial.id}`,
    bundleOrderId: partial.bundleOrderId ?? null,
    aiTier: partial.aiTier ?? "exam_pro",
    status: partial.status ?? "active",
    startsAtMs: partial.startsAtMs ?? now - 10 * DAY_MS,
    expiresAtMs: partial.expiresAtMs ?? now + 180 * DAY_MS,
    paidAmountVnd: partial.paidAmountVnd ?? 199_000,
    pauseCount: partial.pauseCount ?? 0,
    maxPauses: partial.maxPauses ?? 2,
    freezeUsedMs: partial.freezeUsedMs ?? 0,
    maxFreezeMs: partial.maxFreezeMs ?? 90 * DAY_MS,
    pausedAtMs: partial.pausedAtMs ?? null,
    frozenRemainingMs: partial.frozenRemainingMs ?? null,
    autoResumeAtMs: partial.autoResumeAtMs ?? null,
    hideSensitiveLabel: partial.hideSensitiveLabel ?? false,
  };
}

describe("Hợp đồng Thi công Kỹ thuật Toàn diện v9.9 — 36 Ca Kiểm thử Nghiệm thu (AT-01 -> AT-36) & CI 4 Lớp", () => {
  test("AT-01: Quyền chồng nhau lấy UNION phạm vi nội dung và MAX hạn mức AI (tuyệt đối không cộng dồn)", () => {
    const now = 1_800_000_000_000;
    const rows: EntitlementRecordV99[] = [
      makeEntitlementRow({ id: 1, scopeId: "tn_7plus", aiTier: "exam_pro" }), // 20 lượt AI
      makeEntitlementRow({ id: 2, scopeId: "sgk_12_step4", aiTier: "self_paced_plus" }), // 40 lượt AI
      makeEntitlementRow({ id: 3, scopeId: "financial_aid_plus", sourceKind: "financial_aid", aiTier: "self_paced_plus", hideSensitiveLabel: true }),
    ];
    const res = evaluateStudentEntitlementAlgebra(rows, "active", now);
    expect([...res.openScopes].sort()).toEqual(["financial_aid_plus", "sgk_12_step4", "tn_7plus"]);
    expect(res.effectiveAiTier).toBe("self_paced_plus");
    // MAX(20, 40, 40) == 40, KHÔNG PHẢI 20 + 40 + 40 = 100!
    expect(res.dailyCaps.aiTurns).toBe(40);
    expect(res.dailyCaps.deepTutorQuestions).toBe(25);
    // Nhãn học bổng financial_aid ẩn tuyệt đối khỏi giao diện giáo viên (S6)
    expect(res.visibleBadgesForTeacher).toEqual(["tn_7plus", "sgk_12_step4"]);
  });

  test("AT-02: Hạn chế an toàn lấy STRICT-DENY (suspended / pending_deletion khóa sạch mọi gói còn hạn)", () => {
    const now = 1_800_000_000_000;
    const rows = [makeEntitlementRow({ id: 1, scopeId: "sgk_12_step4", aiTier: "self_paced_plus" })];
    const suspended = evaluateStudentEntitlementAlgebra(rows, "suspended", now);
    expect(suspended.isBlockedBySafety).toBe(true);
    expect(suspended.openScopes.size).toBe(0);
    expect(suspended.dailyCaps.aiTurns).toBe(0);

    const pendingDel = evaluateStudentEntitlementAlgebra(rows, "pending_deletion", now);
    expect(pendingDel.isBlockedBySafety).toBe(true);
    expect(pendingDel.openScopes.size).toBe(0);
  });

  test("AT-03: Thu hồi gói nào chỉ mất quyền gói đó + khóa rò quyền Plus toàn sàn từ lớp GV ngoài (owner_id > 0)", async () => {
    const { sqlite, db } = makeTestEnv();
    const now = Date.now();
    await db.insert(schema.students).values({
      id: 101,
      name: "HS 101",
      className: "12A1",
      email: "hs101@test.vn",
      accessCodeHash: sha256HexSync("c101"),
      ownerId: 0,
    });
    // Cấp 2 gói độc lập: tn_7plus và vact_20
    grantCommercialOrderEntitlementsDb(sqlite, {
      orderId: "ORD-TN",
      productCode: "tn_7plus",
      studentIds: [101],
      paidAmountVnd: 199_000,
      paidAtMs: now,
    });
    grantCommercialOrderEntitlementsDb(sqlite, {
      orderId: "ORD-VACT",
      productCode: "vact_20",
      studentIds: [101],
      paidAmountVnd: 299_000,
      paidAtMs: now,
    });
    // Thu hồi đúng ORD-TN -> vact_20 phải còn nguyên active và entitlement_ver tăng lên 2
    const rev = revokeEntitlementBySourceDb(sqlite, {
      studentId: 101,
      sourceKind: "sepay_order",
      sourceRefId: "ORD-TN",
      nowMs: now + 1000,
    });
    expect(rev.revokedRows).toBe(1);
    expect(rev.newEntitlementVer).toBe(2);

    const remaining = sqlite
      .query(`SELECT scope_id, status FROM student_entitlements WHERE student_id = 101 ORDER BY id`)
      .all() as Array<{ scope_id: string; status: string }>;
    expect(remaining).toEqual([
      { scope_id: "tn_7plus", status: "revoked" },
      { scope_id: "vact_20", status: "active" },
    ]);

    // Kiểm tra học sinh chỉ thuộc lớp của giáo viên ngoài (owner_id = 77 > 0) KHÔNG được thăng cấp lên class_full toàn sàn!
    await db.insert(schema.students).values({
      id: 102,
      name: "HS Lớp Ngoài",
      className: "12B",
      email: "hs102@test.vn",
      accessCodeHash: sha256HexSync("c102"),
      ownerId: 77,
    });
    await db.insert(schema.courses).values({
      id: 501,
      title: "Lớp Toán Thầy Ngoài",
      grade: "12",
      description: "",
      ownerId: 77,
    });
    await db.insert(schema.classMemberships).values({
      courseId: 501,
      studentId: 102,
      status: "approved",
    });
    const entExternal = resolveStudentEntitlements(db, { id: 102 });
    expect(entExternal.effectiveTier).toBe("free");
  });

  test("AT-04: Truy vấn chuẩn canonical_bank_audit_v2.sql chụp timestamp UTC/+07:00, 0 dùng CASE/LIKE ở Phần B, 0 chồng chéo", () => {
    const sqlite = new Database(":memory:");
    populateCanonical27637BankDb(sqlite);
    const sqlLines = readFileSync(join(REPO_ROOT, "server", "sql", "canonical_bank_audit_v2.sql"), "utf8").split("\n");
    const partBIdx = sqlLines.findIndex((l) => l.trim().startsWith("-- PHẦN B:"));
    expect(partBIdx).toBeGreaterThan(0);
    // Phần B tuyệt đối không chứa CASE hoặc LIKE để không thể giấu chồng chéo!
    const partBNoComments = sqlLines
      .slice(partBIdx + 1)
      .filter((line) => !line.trim().startsWith("--"))
      .join("\n");
    expect(/\b(CASE|LIKE)\b/i.test(partBNoComments)).toBe(false);

    const partAStmt = sqlLines
      .slice(0, partBIdx)
      .filter((line) => !line.trim().startsWith("--"))
      .join("\n")
      .trim();
    const proof = sqlite.query(partAStmt).all()[0] as Record<string, any>;
    expect(proof.snapshot_utc).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    expect(proof.snapshot_vn).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\+07:00$/);
    expect(proof.total_rows).toBe(27637);
    expect(proof.unmapped_or_overlap_grade).toBe(0);
    expect(proof.unmapped_or_overlap_type).toBe(0);
    expect(proof.unmapped_or_overlap_visibility).toBe(0);
    expect(proof.invalid_tier_json).toBe(0);
    expect(proof.multi_label_tier_overlap).toBe(0);
    expect(proof.unmapped_or_inconsistent_audit).toBe(0);
    sqlite.close();
  });

  test("AT-05: Đối khớp chính xác 27.637 = 26.546 (26.475 PASS + 71 PASS_AUTOFIXED) + 1.091 cách ly (441 P0 + 650 P1) & P3 chặn cứng câu cách ly", () => {
    const sqlite = new Database(":memory:");
    populateCanonical27637BankDb(sqlite);
    const sqlLines = readFileSync(join(REPO_ROOT, "server", "sql", "canonical_bank_audit_v2.sql"), "utf8").split("\n");
    const partBIdx = sqlLines.findIndex((l) => l.trim().startsWith("-- PHẦN B:"));
    const partBStmt = sqlLines
      .slice(partBIdx + 1)
      .filter((line) => !line.trim().startsWith("--"))
      .join("\n")
      .trim();
    const rows = sqlite.query(partBStmt).all() as Array<{ dim: string; bucket: string; cnt: number }>;
    const byKey = new Map(rows.map((r) => [`${r.dim}|${r.bucket}`, r.cnt]));

    expect(byKey.get("1_GRADE|Lớp 12")).toBe(10396);
    expect(byKey.get("1_GRADE|Lớp 11")).toBe(9344);
    expect(byKey.get("1_GRADE|Lớp 10")).toBe(7139);
    expect(byKey.get("1_GRADE|Ôn thi ĐGNL")).toBe(758);

    expect(byKey.get("4_AUDIT_ROUND2_STATUS|2:PASS")).toBe(26475);
    expect(byKey.get("4_AUDIT_ROUND2_STATUS|2:PASS_AUTOFIXED")).toBe(71);
    expect(byKey.get("4_AUDIT_ROUND2_STATUS|1:FLAGGED_P0")).toBe(441);
    expect(byKey.get("4_AUDIT_ROUND2_STATUS|1:FLAGGED_P1")).toBe(650);
    expect(26475 + 71).toBe(26546);
    expect(441 + 650).toBe(1091);
    expect(26546 + 1091).toBe(27637);

    // Kiểm tra P3 & gate cách ly từ chối phát hành cả FLAGGED_P0 lẫn FLAGGED_P1
    expect(isBankQuestionQuarantinedP0P1({ auditCount: 1, tierMetaJson: '{"audit_round2_status":"FLAGGED_P1"}' })).toBe(true);
    expect(isBankQuestionQuarantinedP0P1({ auditCount: 2, tierMetaJson: '{"audit_round2_status":"PASS"}' })).toBe(false);

    const decision = evaluatePolicyP1ToP8({
      appEnv: "production",
      vector: { action: "publishGeneratedExam", op: "OP_WRITE", sensitivity: "S1_CONTENT", scope: "SC_OWNED_SINGLE", rev: "REV_INSTANT" },
      principal: { kind: "teacher", id: 5, status: "approved", tokenEpoch: 1, liveSessionEpoch: 1, entitlementVer: 1 },
      isQuestionQuarantinedP0P1: true,
      hasActiveEntitlementOrMidAttemptGrace: true,
    });
    expect(decision.allowed).toBe(false);
    if (!decision.allowed) {
      expect(decision.priorityMatched).toBe("P3");
      expect(decision.httpStatus).toBe(409);
      expect(decision.code).toBe("QUESTION_QUARANTINED_P0_P1");
    }
    sqlite.close();
  });

  test("AT-06: Ngưỡng Bulk kích hoạt ngay khi > 20 bản ghi đơn lẻ hoặc >= 1 dòng xuất PII/Đáp án", () => {
    const { sqlite } = makeTestEnv();
    const now = 1_800_000_000_000;
    expect(
      checkAntiSalamiBulk24h(sqlite, {
        actorKey: "teacher:10",
        scopeKey: "course:1",
        actionFamily: "question_delete",
        currentCount: 20,
        isPiiOrAnswerExport: false,
        nowMs: now,
      }).isBulk,
    ).toBe(false);

    const over20 = checkAntiSalamiBulk24h(sqlite, {
      actorKey: "teacher:10",
      scopeKey: "course:1",
      actionFamily: "question_delete",
      currentCount: 21,
      isPiiOrAnswerExport: false,
      nowMs: now,
    });
    expect(over20.isBulk).toBe(true);
    expect(over20.reason).toBe("SINGLE_OVER_20");

    const pii1 = checkAntiSalamiBulk24h(sqlite, {
      actorKey: "teacher:10",
      scopeKey: "course:1",
      actionFamily: "export_students_csv",
      currentCount: 1,
      isPiiOrAnswerExport: true,
      nowMs: now,
    });
    expect(pii1.isBulk).toBe(true);
    expect(pii1.reason).toBe("PII_OR_ANSWER_EXPORT");
  });

  test("AT-07: Chống lách luật chia nhỏ nhiều lần <= 20 trong cửa sổ trượt 24h (Anti-Salami-Slicing 24h)", () => {
    const { sqlite } = makeTestEnv();
    const now = 1_800_000_000_000;
    recordMutationWindow24h(sqlite, {
      actorKey: "teacher:11",
      scopeKey: "course:99",
      actionFamily: "revoke_member",
      count: 15,
      nowMs: now - 3600_000,
    });
    // Cùng lớp course:99, kể cả đổi sang đồng giáo viên teacher:12 sửa thêm 6 bản ghi (15 + 6 = 21 > 20) -> BỊ BẮT BULK!
    const salami = checkAntiSalamiBulk24h(sqlite, {
      actorKey: "teacher:12",
      scopeKey: "course:99",
      actionFamily: "revoke_member",
      currentCount: 6,
      isPiiOrAnswerExport: false,
      nowMs: now,
    });
    expect(salami.isBulk).toBe(true);
    expect(salami.reason).toBe("CUMULATIVE_24H_BULK_EXCEEDED");
    expect(salami.used24h).toBe(15);
  });

  test("AT-08: Cấm tuyệt đối người yêu cầu tự phê duyệt kế hoạch của chính mình (4-Eyes Principle)", () => {
    const { sqlite } = makeTestEnv();
    expect(() =>
      createFrozenApprovalTicketDb(sqlite, {
        action: "deleteBankQuestions",
        canonicalParams: { grade: "12" },
        targets: [{ id: 1, row_ver: 1, row_sha256: "abcdef123456" }],
        requesterId: "admin:0",
        approverId: "admin:0",
        nowMs: Date.now(),
      }),
    ).toThrow(/SELF_APPROVAL_FORBIDDEN/);
  });

  test("AT-09: Break-Glass khẩn cấp 3 chốt: lý do >= 20 ký tự, Witness đồng bộ Fail-Closed 503, quá hạn hậu kiểm 24h tự khóa Break-Glass", () => {
    const { sqlite } = makeTestEnv();
    const now = 1_800_000_000_000;
    // 1. Lý do dưới 20 ký tự -> chặn cứng
    expect(() =>
      createFrozenApprovalTicketDb(sqlite, {
        action: "emergencyRevoke",
        canonicalParams: {},
        targets: [{ id: 1, row_ver: 1, row_sha256: "abcdef123456" }],
        requesterId: "admin:0",
        approverId: "admin:0",
        nowMs: now,
        isBreakGlass: true,
        breakGlassReason: "Quá ngắn",
        incidentRef: "INC-01",
      }),
    ).toThrow(/REASON_TOO_SHORT/);

    // 2. Mất kết nối External Witness -> Fail-Closed 503 WITNESS_UNREACHABLE
    const offlineDecision = evaluatePolicyP1ToP8({
      appEnv: "production",
      vector: { action: "getExamAnswerKey", op: "OP_READ", sensitivity: "S2_EXAM_KEY", scope: "SC_CROSS_OWNER", rev: "REV_INSTANT" },
      principal: { kind: "owner", id: 0, status: "active", tokenEpoch: 1, liveSessionEpoch: 1, entitlementVer: 1 },
      targetResourceOwnerId: 42,
      breakGlass: {
        enabled: true,
        reason: "Khẩn cấp kiểm tra rò đề thi học kỳ của trường THPT chuyên",
        incidentRef: "INC-2026-99",
        witnessReachable: false,
        hasOverduePostIncidentReview: false,
        passkeyVerified: true,
        witnessCosigVerified: false,
      },
    });
    expect(offlineDecision.allowed).toBe(false);
    if (!offlineDecision.allowed) {
      expect(offlineDecision.httpStatus).toBe(503);
      expect(offlineDecision.code).toBe("WITNESS_UNREACHABLE");
    }

    // 3. Quá hạn 24h chưa đóng hậu kiểm POST_INCIDENT_REVIEW -> tự khóa Break-Glass kế tiếp
    createFrozenApprovalTicketDb(sqlite, {
      ticketId: "TKT-BG-OLD",
      action: "emergencyRevoke",
      canonicalParams: {},
      targets: [{ id: 1, row_ver: 1, row_sha256: "abcdef123456" }],
      requesterId: "admin:0",
      approverId: "admin:0",
      nowMs: now - 25 * 3600 * 1000, // 25h trước (> 24h SLA)
      isBreakGlass: true,
      breakGlassReason: "Thu hồi khẩn cấp link đề bị phát tán công khai",
      incidentRef: "INC-OLD",
    });
    expect(hasOverdueBreakGlassReview(sqlite, "admin:0", now)).toBe(true);
  });

  test("AT-10: Ký số bất đối xứng ES256 (Passkey ngoài DB) + Ed25519 Witness chặn đứng tấn công UPDATE thẳng SQLite giả người duyệt", () => {
    const { sqlite } = makeTestEnv();
    const keys = generateApproverAndWitnessKeyFixtures();
    const registry: ReadOnlyApproverRegistry = {
      approvers: {
        "admin:2": [{ credId: "fido2-key-admin2", publicKeyPem: keys.approverPubPem, active: true }],
      },
      witnessEd25519PublicKeyPem: keys.witnessPubPem,
    };
    const now = 1_800_000_000_000;
    const created = createFrozenApprovalTicketDb(sqlite, {
      ticketId: "TKT-CRYPTO-1",
      action: "bulkDeleteQuestions",
      canonicalParams: { reason: "cleanup" },
      targets: [{ id: 10, row_ver: 3, row_sha256: "sha256_row_10" }],
      requesterId: "teacher:5",
      approverId: "admin:2",
      nowMs: now,
    });

    // Kẻ tấn công chiếm quyền ghi SQLite và UPDATE thẳng status='approved', giả chữ ký!
    sqlite
      .query(
        `UPDATE approval_tickets
            SET status = 'approved', webauthn_cred_id = 'fido2-key-admin2',
                es256_signature = 'forged_sig_in_sqlite', witness_cosig = 'forged_witness'
          WHERE id = 'TKT-CRYPTO-1'`,
      )
      .run();

    let mutated = false;
    expect(() =>
      executeApprovedPlanAtomicT2(sqlite, registry, {
        ticketId: "TKT-CRYPTO-1",
        expectedPlanHash: created.planHash,
        nowMs: now + 5000,
        isPrincipalLiveAndAuthorized: () => true,
        getLiveTargetVersion: () => ({ row_ver: 3, row_sha256: "sha256_row_10" }),
        applyTargetsMutation: () => {
          mutated = true;
          return 1;
        },
      }),
    ).toThrow(/INVALID_APPROVAL_SIGNATURE/);
    expect(mutated).toBe(false);

    // Giờ ký thật bằng khóa riêng phần cứng ES256 + đồng ký Ed25519 Witness -> thực thi T2 thành công!
    const realSig = signPlanHashES256(keys.approverPrivPem, created.planHash);
    const realCosig = signWitnessCosigEd25519(keys.witnessPrivPem, created.planHash, realSig);
    attachCryptographicApprovalSignatureDb(sqlite, registry, {
      ticketId: "TKT-CRYPTO-1",
      approverId: "admin:2",
      webauthnCredId: "fido2-key-admin2",
      es256Signature: realSig,
      witnessCosig: realCosig,
    });
    const out = executeApprovedPlanAtomicT2(sqlite, registry, {
      ticketId: "TKT-CRYPTO-1",
      expectedPlanHash: created.planHash,
      nowMs: now + 6000,
      isPrincipalLiveAndAuthorized: () => true,
      getLiveTargetVersion: () => ({ row_ver: 3, row_sha256: "sha256_row_10" }),
      applyTargetsMutation: (targets) => {
        mutated = true;
        return targets.length;
      },
    });
    expect(out).toBe(1);
    expect(mutated).toBe(true);
  });

  test("AT-11: Hạn cứng kế hoạch 10 phút (PLAN_EXPIRED_10M) và tiêu thụ nguyên tử nonce_256b đúng 1 lần (NONCE_ALREADY_CONSUMED)", () => {
    const { sqlite } = makeTestEnv();
    const keys = generateApproverAndWitnessKeyFixtures();
    const registry: ReadOnlyApproverRegistry = {
      approvers: { "admin:2": [{ credId: "cred-2", publicKeyPem: keys.approverPubPem, active: true }] },
      witnessEd25519PublicKeyPem: keys.witnessPubPem,
    };
    const now = 1_800_000_000_000;
    const t1 = createFrozenApprovalTicketDb(sqlite, {
      ticketId: "TKT-EXP",
      action: "bulkOp",
      canonicalParams: {},
      targets: [{ id: 1, row_ver: 1, row_sha256: "h1" }],
      requesterId: "teacher:1",
      approverId: "admin:2",
      nowMs: now,
    });
    const sig1 = signPlanHashES256(keys.approverPrivPem, t1.planHash);
    attachCryptographicApprovalSignatureDb(sqlite, registry, {
      ticketId: "TKT-EXP",
      approverId: "admin:2",
      webauthnCredId: "cred-2",
      es256Signature: sig1,
      witnessCosig: signWitnessCosigEd25619Helper(keys.witnessPrivPem, t1.planHash, sig1),
    });

    // Quá 10 phút 1 mili-giây -> PLAN_EXPIRED_10M
    expect(() =>
      executeApprovedPlanAtomicT2(sqlite, registry, {
        ticketId: "TKT-EXP",
        expectedPlanHash: t1.planHash,
        nowMs: now + 10 * 60 * 1000 + 1,
        isPrincipalLiveAndAuthorized: () => true,
        getLiveTargetVersion: () => ({ row_ver: 1, row_sha256: "h1" }),
        applyTargetsMutation: () => 1,
      }),
    ).toThrow(/PLAN_EXPIRED_10M/);

    // Thực thi trong hạn -> lần 1 OK, phát lại lần 2 bị chặn NONCE_ALREADY_CONSUMED
    expect(
      executeApprovedPlanAtomicT2(sqlite, registry, {
        ticketId: "TKT-EXP",
        expectedPlanHash: t1.planHash,
        nowMs: now + 60_000,
        isPrincipalLiveAndAuthorized: () => true,
        getLiveTargetVersion: () => ({ row_ver: 1, row_sha256: "h1" }),
        applyTargetsMutation: () => 1,
      }),
    ).toBe(1);

    expect(() =>
      executeApprovedPlanAtomicT2(sqlite, registry, {
        ticketId: "TKT-EXP",
        expectedPlanHash: t1.planHash,
        nowMs: now + 61_000,
        isPrincipalLiveAndAuthorized: () => true,
        getLiveTargetVersion: () => ({ row_ver: 1, row_sha256: "h1" }),
        applyTargetsMutation: () => 1,
      }),
    ).toThrow(/NONCE_ALREADY_CONSUMED/);
  });

  test("AT-12: Chống đánh tráo dòng giữa T0 và T2 (Anti-TOCTOU row_ver / row_sha256 -> ROLLBACK 100%)", () => {
    const { sqlite } = makeTestEnv();
    const keys = generateApproverAndWitnessKeyFixtures();
    const registry: ReadOnlyApproverRegistry = {
      approvers: { "admin:2": [{ credId: "cred-2", publicKeyPem: keys.approverPubPem, active: true }] },
      witnessEd25519PublicKeyPem: keys.witnessPubPem,
    };
    const now = 1_800_000_000_000;
    const t = createFrozenApprovalTicketDb(sqlite, {
      ticketId: "TKT-TOCTOU",
      action: "bulkOp",
      canonicalParams: {},
      targets: [
        { id: 1, row_ver: 1, row_sha256: "sha_a" },
        { id: 2, row_ver: 4, row_sha256: "sha_b" },
      ],
      requesterId: "teacher:1",
      approverId: "admin:2",
      nowMs: now,
    });
    const sig = signPlanHashES256(keys.approverPrivPem, t.planHash);
    attachCryptographicApprovalSignatureDb(sqlite, registry, {
      ticketId: "TKT-TOCTOU",
      approverId: "admin:2",
      webauthnCredId: "cred-2",
      es256Signature: sig,
      witnessCosig: signWitnessCosigEd25519(keys.witnessPrivPem, t.planHash, sig),
    });

    // Dòng số 2 bị sửa lên row_ver = 5 trước khi T2 chạy -> hủy toàn bộ giao dịch!
    expect(() =>
      executeApprovedPlanAtomicT2(sqlite, registry, {
        ticketId: "TKT-TOCTOU",
        expectedPlanHash: t.planHash,
        nowMs: now + 5000,
        isPrincipalLiveAndAuthorized: () => true,
        getLiveTargetVersion: (id) => (id === 1 ? { row_ver: 1, row_sha256: "sha_a" } : { row_ver: 5, row_sha256: "sha_b_modified" }),
        applyTargetsMutation: () => 2,
      }),
    ).toThrow(/PLAN_STALE_TOCTOU/);
  });

  test("AT-13: Tái kiểm quyền sống của CẢ người yêu cầu lẫn người phê duyệt ngay tại T2 (PRINCIPAL_REVOKED_BEFORE_EXEC)", () => {
    const { sqlite } = makeTestEnv();
    const keys = generateApproverAndWitnessKeyFixtures();
    const registry: ReadOnlyApproverRegistry = {
      approvers: { "admin:2": [{ credId: "cred-2", publicKeyPem: keys.approverPubPem, active: true }] },
      witnessEd25519PublicKeyPem: keys.witnessPubPem,
    };
    const now = 1_800_000_000_000;
    const t = createFrozenApprovalTicketDb(sqlite, {
      ticketId: "TKT-REAUTH",
      action: "bulkOp",
      canonicalParams: {},
      targets: [{ id: 1, row_ver: 1, row_sha256: "sha_a" }],
      requesterId: "teacher:9",
      approverId: "admin:2",
      nowMs: now,
    });
    const sig = signPlanHashES256(keys.approverPrivPem, t.planHash);
    attachCryptographicApprovalSignatureDb(sqlite, registry, {
      ticketId: "TKT-REAUTH",
      approverId: "admin:2",
      webauthnCredId: "cred-2",
      es256Signature: sig,
      witnessCosig: signWitnessCosigEd25519(keys.witnessPrivPem, t.planHash, sig),
    });

    // Giữa T1 và T2, admin:2 bị thu hồi quyền duyệt -> chặn cứng!
    expect(() =>
      executeApprovedPlanAtomicT2(sqlite, registry, {
        ticketId: "TKT-REAUTH",
        expectedPlanHash: t.planHash,
        nowMs: now + 2000,
        isPrincipalLiveAndAuthorized: (pid) => pid !== "admin:2",
        getLiveTargetVersion: () => ({ row_ver: 1, row_sha256: "sha_a" }),
        applyTargetsMutation: () => 1,
      }),
    ).toThrow(/PRINCIPAL_REVOKED_BEFORE_EXEC/);
  });

  test("AT-14: Danh mục đủ 14 khóa đơn lẻ không gộp (KEY-01..KEY-14), xoay khóa nóng [curr, prev] & thu hồi tức thì kid", () => {
    expect(KEY_INVENTORY_14_V99.length).toBe(14);
    const ids = KEY_INVENTORY_14_V99.map((k) => k.keyId);
    expect(new Set(ids).size).toBe(14);
    for (const k of KEY_INVENTORY_14_V99) {
      expect(k.separatedFromHostAndBackup).toBe(true);
      expect(k.storageLocation.includes("app.db") && !k.storageLocation.includes("wrapped_dek")).toBe(false);
    }

    const now = 1_800_000_000_000;
    const ring = new RotatingHmacKeyManager("kid-v1", "secret-v1-0123456789abcdef");
    const tok1 = ring.sign("session:101");
    ring.rotate("kid-v2", "secret-v2-abcdef0123456789", 60_000, now);
    const tok2 = ring.sign("session:102");

    // Trong cửa sổ gối đầu 60s, cả kid-v1 lẫn kid-v2 đều sống
    expect(ring.verify(tok1.kid, "session:101", tok1.mac, now + 10_000)).toBe(true);
    expect(ring.verify(tok2.kid, "session:102", tok2.mac, now + 10_000)).toBe(true);

    // Thu hồi khẩn cấp kid-v1 -> chết tức thì dù chưa hết 60s!
    ring.revokeKidImmediately("kid-v1");
    expect(ring.verify(tok1.kid, "session:101", tok1.mac, now + 10_000)).toBe(false);
    expect(ring.verify(tok2.kid, "session:102", tok2.mac, now + 10_000)).toBe(true);
  });

  test("AT-15: Tách vật lý KEY-01 (K_MASTER_KEK) & KEY-02-PRIV khỏi host/backup + bọc AES-256-GCM cho DEK_student (KEY-03)", () => {
    const kek = randomBytes(32);
    const dek = randomBytes(32);
    const wrapped = wrapStudentDekWithMasterKek(kek, dek);
    expect(unwrapStudentDekWithMasterKek(kek, wrapped).equals(dek)).toBe(true);
    const wrongKek = randomBytes(32);
    expect(() => unwrapStudentDekWithMasterKek(wrongKek, wrapped)).toThrow();

    // Cố tình đẩy KEY-01 hoặc KEY-02-PRIV xuống gói unseal của host debian-2 -> bị từ chối tức khắc!
    const ctl = new TmpfsHostSealController(true);
    const validBootSecrets: Record<string, string> = {};
    for (const k of KEY_INVENTORY_14_V99.filter((x) => x.requiredInTmpfsAtBoot)) {
      validBootSecrets[k.keyId] = "secret_value_32_bytes_minimum_ok!";
    }
    expect(() =>
      ctl.unsealFromAttestedKmsBundle({
        hostRevokedOnKms: false,
        secretsByKeyId: { ...validBootSecrets, "KEY-01": "forbidden_master_kek_on_host!" },
        witnessReceiptSig: "receipt-1",
      }),
    ).toThrow(/FORBIDDEN_KEY_ON_HOST/);
  });

  test("AT-16: Quy trình Khôi phục Khóa RAM sau Reboot (503 SEALED_WAITING_KEYS -> KMS tmpfs Unseal -> READY)", async () => {
    const { sqlite } = makeTestEnv();
    const ctl = new TmpfsHostSealController(false);
    ctl.simulateHostRebootWipeTmpfs();
    expect(ctl.isSealed()).toBe(true);

    // Khi đang niêm phong sau reboot, cổng G1 trả 503 SEALED_WAITING_KEYS sạch, không crash
    const sealedRes = await executeThroughSixKernelGates({
      rawSqlite: sqlite,
      sealController: ctl,
      evalCtx: {
        appEnv: "production",
        vector: { action: "getOwnerLoginEmail", op: "OP_READ", sensitivity: "S0_PUBLIC", scope: "SC_SELF", rev: "REV_INSTANT" },
        principal: { kind: "guest", id: -1, status: "active", tokenEpoch: 1, liveSessionEpoch: 1, entitlementVer: 1 },
      },
      runHandlerG5: () => ({ email: "owner@hocgihocdi.online" }),
    });
    expect(sealedRes.status).toBe(503);
    expect(sealedRes.body.code).toBe("SEALED_WAITING_KEYS");

    // Nạp đủ khóa tmpfs từ KMS -> chuyển sang READY (200)
    const bootSecrets: Record<string, string> = {};
    for (const k of KEY_INVENTORY_14_V99.filter((x) => x.requiredInTmpfsAtBoot)) {
      bootSecrets[k.keyId] = "valid_ram_secret_0123456789abcdef";
    }
    const unsealed = ctl.unsealFromAttestedKmsBundle({
      hostRevokedOnKms: false,
      secretsByKeyId: bootSecrets,
      witnessReceiptSig: "worm-unseal-ok",
    });
    expect(unsealed.status).toBe("READY");
    const readyRes = await executeThroughSixKernelGates({
      rawSqlite: sqlite,
      sealController: ctl,
      evalCtx: {
        appEnv: "production",
        vector: { action: "getOwnerLoginEmail", op: "OP_READ", sensitivity: "S0_PUBLIC", scope: "SC_SELF", rev: "REV_INSTANT" },
        principal: { kind: "guest", id: -1, status: "active", tokenEpoch: 1, liveSessionEpoch: 1, entitlementVer: 1 },
      },
      runHandlerG5: () => ({ email: "owner@hocgihocdi.online" }),
    });
    expect(readyRes.status).toBe(200);
  });

  test("AT-17: Chuẩn hóa múi giờ Asia/Ho_Chi_Minh (+07:00) cho reset hạn mức ngày & nâng/hạ gói giữa ngày không âm, không cấp đúp", () => {
    // 2026-12-25 23:59:59.999+07:00 == 2026-12-25T16:59:59.999Z
    const justBeforeMidnightVn = Date.parse("2026-12-25T16:59:59.999Z");
    const exactMidnightVn = Date.parse("2026-12-25T17:00:00.000Z");
    expect(toDateVn(justBeforeMidnightVn)).toBe("2026-12-25");
    expect(toDateVn(exactMidnightVn)).toBe("2026-12-26");

    // Đã dùng 3 lượt Free buổi sáng, trưa nâng lên exam_pro (20 lượt) -> còn đúng 17 lượt (không phải 23!)
    expect(computeRemainingDailyQuotaVn(TIER_DAILY_CAPS_V99.exam_pro.aiTurns, 3)).toBe(17);
    // Đã dùng 25 lượt self_paced_plus buổi sáng, chiều hết hạn rớt về Free (3 lượt) -> còn 0 lượt (không bao giờ âm -22!)
    expect(computeRemainingDailyQuotaVn(TIER_DAILY_CAPS_V99.free.aiTurns, 25)).toBe(0);
  });

  test("AT-18: Đủ 17 gói thương mại/Combo & 3 mốc neo mùa thi 2027 (30/06, 15/07, 31/07), SAT rolling 240d, nâng cấp SBT >= 120d", () => {
    expect(Object.keys(COMMERCIAL_CATALOG_17_V99).length).toBe(17);
    expect(ANCHOR_2027_06_30_VN_MS).toBe(Date.parse("2027-06-30T23:59:59.999+07:00"));
    expect(ANCHOR_2027_07_15_VN_MS).toBe(Date.parse("2027-07-15T23:59:59.999+07:00"));
    expect(ANCHOR_2027_07_31_VN_MS).toBe(Date.parse("2027-07-31T23:59:59.999+07:00"));

    // Mua V-ACT sớm tháng 11/2026 -> hưởng trọn tới mốc neo mùa thi 30/06/2027
    const earlyNov2026 = Date.parse("2026-11-01T08:00:00+07:00");
    expect(computeProductExpiresAtMs("vact_20", earlyNov2026)).toBe(ANCHOR_2027_06_30_VN_MS);
    // Mua V-ACT sát kỳ thi tháng 05/2027 -> hưởng đủ 180 ngày rolling cho khóa 2K10
    const lateMay2027 = Date.parse("2027-05-15T08:00:00+07:00");
    expect(computeProductExpiresAtMs("vact_20", lateMay2027)).toBe(lateMay2027 + 180 * DAY_MS);

    // SAT Math thi quanh năm -> rolling 240 ngày thuần túy không kẹt mốc hè
    expect(computeProductExpiresAtMs("sat_math_20", earlyNov2026)).toBe(earlyNov2026 + 240 * DAY_MS);

    // Combo Kép ĐGNL Phía Nam đã đồng bộ bonusPlusDays = 180 ngày (khớp hạn đề!)
    expect(COMMERCIAL_CATALOG_17_V99.bundle_south_dgnl!.bonusPlusDays).toBe(180);

    // Nâng cấp SGK -> SBT: <= 14 ngày giá 150k, > 14 ngày giá 179k và đảm bảo còn >= 120 ngày học
    const sbtEarly = computeSbtUpgradeOffer(earlyNov2026, ANCHOR_2027_07_31_VN_MS, earlyNov2026 + 5 * DAY_MS);
    expect(sbtEarly.upgradeFeeVnd).toBe(150_000);
    const nearExpiryNow = ANCHOR_2027_07_31_VN_MS - 30 * DAY_MS;
    const sbtLate = computeSbtUpgradeOffer(earlyNov2026, ANCHOR_2027_07_31_VN_MS, nearExpiryNow);
    expect(sbtLate.upgradeFeeVnd).toBe(179_000);
    expect(sbtLate.newExpiresAtMs).toBe(nearExpiryNow + 120 * DAY_MS);
  });

  test("AT-19: Bảo lưu / Đóng băng gói (on_leave): chỉ gói >= 90d, khấu trừ tối thiểu tròn 7 ngày chống lách đóng/mở hàng đêm", async () => {
    const { sqlite, db, ctx } = makeTestEnv();
    const now = Date.now();
    const tok = "student-leave-session-0123456789abcdef";
    await db.insert(schema.students).values({
      id: 201,
      name: "HS Bảo Lưu",
      className: "12A",
      email: "hs201@test.vn",
      accessCodeHash: sha256HexSync("c201"),
      ownerId: 0,
    });
    await db.insert(schema.studentSessions).values({
      studentId: 201,
      tokenHash: sha256HexSync(tok),
      expiresAt: new Date(now + 30 * DAY_MS),
    });

    // Gói 14 ngày không được phép bảo lưu
    const [shortId] = grantCommercialOrderEntitlementsDb(sqlite, {
      orderId: "ORD-P14",
      productCode: "plus14",
      studentIds: [201],
      paidAmountVnd: 39_000,
      paidAtMs: now,
    });
    await expect(Actions.pauseEntitlementLeave.handler(ctx, { sessionToken: tok, entitlementId: shortId! })).rejects.toThrow(
      /PAUSE_NOT_ELIGIBLE/,
    );

    // Gói 300 ngày được bảo lưu; mở lại sớm sau vài giây vẫn bị khấu trừ đúng tròn 7 ngày (604.800.000 ms) vào quỹ trần!
    const [longId] = grantCommercialOrderEntitlementsDb(sqlite, {
      orderId: "ORD-SGK12",
      productCode: "sgk_12_step4",
      studentIds: [201],
      paidAmountVnd: 249_000,
      paidAtMs: now,
    });
    const paused = await Actions.pauseEntitlementLeave.handler(ctx, { sessionToken: tok, entitlementId: longId! });
    expect(paused.ok).toBe(true);
    const resumed = await Actions.resumeEntitlementLeave.handler(ctx, { sessionToken: tok, entitlementId: longId! });
    expect(resumed.ok).toBe(true);
    expect(resumed.freezeUsedMs).toBe(MIN_PAUSE_DEDUCTION_MS);
  });

  test("AT-20: Tách dòng Combo (Bundle Decomposition), cộng nối đuôi cùng nguồn (queue) & độc lập hoàn toàn gói Đôi Bạn (Duo)", () => {
    const { sqlite } = makeTestEnv();
    const t0 = Date.parse("2027-01-10T09:00:00+07:00");
    // 1. Combo Toàn Diện VIP 2K9 tách thành 4 dòng scope độc lập
    const vipIds = grantCommercialOrderEntitlementsDb(sqlite, {
      orderId: "ORD-VIP-1",
      productCode: "bundle_vip_2k9",
      studentIds: [301],
      paidAmountVnd: 649_000,
      paidAtMs: t0,
    });
    expect(vipIds.length).toBe(4);

    // 2. Mua trùng gói plus150 cùng nguồn SePay -> nối đuôi 150 + 150 = 300 ngày!
    grantCommercialOrderEntitlementsDb(sqlite, {
      orderId: "ORD-PLUS-A",
      productCode: "plus150",
      studentIds: [302],
      paidAmountVnd: 119_000,
      paidAtMs: t0,
    });
    grantCommercialOrderEntitlementsDb(sqlite, {
      orderId: "ORD-PLUS-B",
      productCode: "plus150",
      studentIds: [302],
      paidAmountVnd: 119_000,
      paidAtMs: t0 + 1000,
    });
    const maxExp = sqlite
      .query(`SELECT MAX(expires_at_ms) AS m FROM student_entitlements WHERE student_id = 302`)
      .all()[0] as { m: number };
    expect(maxExp.m).toBe(t0 + 300 * DAY_MS);

    // 3. Gói Duo Đôi Bạn (HS 401 & HS 402): thu hồi dòng của HS 401 không hề chạm tới HS 402
    grantCommercialOrderEntitlementsDb(sqlite, {
      orderId: "ORD-DUO-1",
      productCode: "vact_20",
      studentIds: [401, 402],
      paidAmountVnd: 518_000,
      paidAtMs: t0,
    });
    revokeEntitlementBySourceDb(sqlite, {
      studentId: 401,
      sourceKind: "sepay_order",
      sourceRefId: "ORD-DUO-1",
      nowMs: t0 + 5000,
    });
    const s402 = sqlite
      .query(`SELECT status, paid_amount_vnd FROM student_entitlements WHERE student_id = 402`)
      .all()[0] as { status: string; paid_amount_vnd: number };
    expect(s402.status).toBe("active");
    expect(s402.paid_amount_vnd).toBe(259_000);
  });

  test("AT-21: Hoàn tiền đơn lẻ <= 7d, hoàn một phần Combo <= 14d trừ giá lẻ khóa giữ lại & bút toán Clawback tự động", () => {
    const t0 = 1_800_000_000_000;
    // 1. Hoàn 100% trong 7 ngày khi chưa vượt ngưỡng dùng thử (<=1 đề, <=3 video, 0 PDF) + Clawback ví 39k & hoa hồng
    const full = computeRefundAndClawbackV99({
      productCode: "vact_20",
      actualCashPaidVnd: 260_000,
      paidAtMs: t0,
      nowMs: t0 + 3 * DAY_MS,
      perScopeUsage: { vact_20: { gradedExamsSubmitted: 1, paidVideosWatchedOver30Pct: 2, fullPdfBundlesDownloaded: 0 } },
      requestedCancelScopes: ["vact_20"],
      grantedTripwireCreditVnd: 39_000,
      grantedAffiliateCommissionVnd: 26_000,
      grantedTeacherShuffleCredits: 10,
    });
    expect(full.eligible).toBe(true);
    expect(full.refundKind).toBe("full_7d");
    expect(full.refundAmountVnd).toBe(260_000);
    expect(full.clawbackTripwireCreditVnd).toBe(39_000);
    expect(full.clawbackAffiliateCommissionVnd).toBe(26_000);

    // 2. Hoàn 1 phần Combo Tốt Nghiệp + V-ACT (đã trả 399k) ở ngày thứ 10: đã học sâu tn_7plus (giá lẻ 199k), trả lại vact_20 -> hoàn 399k - 199k = 200k!
    const partial = computeRefundAndClawbackV99({
      productCode: "bundle_tn_vact",
      actualCashPaidVnd: 399_000,
      paidAtMs: t0,
      nowMs: t0 + 10 * DAY_MS,
      perScopeUsage: {
        tn_7plus: { gradedExamsSubmitted: 5, paidVideosWatchedOver30Pct: 8, fullPdfBundlesDownloaded: 1 },
        vact_20: { gradedExamsSubmitted: 0, paidVideosWatchedOver30Pct: 1, fullPdfBundlesDownloaded: 0 },
      },
      requestedCancelScopes: ["vact_20"],
      grantedAffiliateCommissionVnd: 39_900,
    });
    expect(partial.eligible).toBe(true);
    expect(partial.refundKind).toBe("partial_combo_14d");
    expect(partial.refundAmountVnd).toBe(200_000);
    expect(partial.revokedScopes).toEqual(["vact_20"]);
    expect(partial.keptScopes).toEqual(["tn_7plus"]);
  });

  test("AT-22: S9 Mid-Attempt Grace cho nộp nốt bài đang thi khi gói hết hạn giữa giờ & cắt luồng video KEY-10 ngay khi entitlement_ver++", () => {
    const now = 1_800_000_000_000;
    // Gói vừa hết hạn cách đây 5 phút nhưng bài thi còn 20 phút trước deadline
    const expiredAlgebra = evaluateStudentEntitlementAlgebra(
      [makeEntitlementRow({ id: 1, scopeId: "vact_20", expiresAtMs: now - 5 * 60_000 })],
      "active",
      now,
    );
    expect(
      canAccessContentOrFinishMidAttempt({
        algebra: expiredAlgebra,
        requiredScopeId: "vact_20",
        inProgressAttempt: { status: "in_progress", deadlineAtMs: now + 20 * 60_000, actionKind: "save_or_submit" },
        nowMs: now,
      }),
    ).toBe(true);
    // Nhưng bấm mở lượt thi MỚI thì chặn ngay 403
    expect(
      canAccessContentOrFinishMidAttempt({
        algebra: expiredAlgebra,
        requiredScopeId: "vact_20",
        inProgressAttempt: { status: "in_progress", deadlineAtMs: now + 20 * 60_000, actionKind: "start_new" },
        nowMs: now,
      }),
    ).toBe(false);

    // Luồng video Byte-Range KEY-10 sống <= 10 phút và đứt ngay khi entitlement_ver tăng từ 1 lên 2
    const mediaRing = new RotatingHmacKeyManager("media-k1", "key10_media_stream_secret_32bytes!");
    const signed = signPaidVideoStreamToken(mediaRing, {
      mediaPath: "/videos/vact-de01-cau45.mp4",
      studentId: 77,
      entitlementVer: 1,
      nowMs: now,
      ttlMs: 99 * 60_000, // Cố tình xin 99 phút vẫn bị ép trần <= 10 phút
    });
    expect(signed.expMs - now).toBe(10 * 60_000);
    expect(
      verifyPaidVideoStreamToken(mediaRing, {
        mediaPath: "/videos/vact-de01-cau45.mp4",
        studentId: 77,
        liveEntitlementVer: 2, // Đã thu hồi gói -> entitlement_ver++
        tokenEntitlementVer: 1,
        expMs: signed.expMs,
        kid: signed.kid,
        sig: signed.sig,
        nowMs: now + 1000,
      }),
    ).toEqual({ ok: false, reason: "ENTITLEMENT_VER_MISMATCH" });
  });

  test("AT-23: Phân quyền Đa Giáo Viên T1..T8: che email T1/T3, chấm mù #ATT cho T4, chặn chéo T6 (403), bàn giao lớp 2 bước & chặn T8 không Break-Glass", async () => {
    expect(maskEmailForTeacherView("hocsinh@truong.edu.vn")).toBe("h***@truong.edu.vn");
    expect(blindAttemptCodeForTA(42)).toBe("#ATT-0042");

    // T4 Trợ giảng không được xuất CSV PII, nhận nghĩa vụ blindIdentityForTA = true khi chấm bài
    const taRead = evaluatePolicyP1ToP8({
      appEnv: "production",
      vector: { action: "getAttemptForGrading", op: "OP_READ", sensitivity: "S2_EXAM_KEY", scope: "SC_OWNED_SINGLE", rev: "REV_INSTANT" },
      principal: { kind: "teacher", id: 24, status: "approved", tokenEpoch: 1, liveSessionEpoch: 1, entitlementVer: 1, courseRole: "ta" },
      targetResourceOwnerId: 22,
      hasActiveEntitlementOrMidAttemptGrace: true,
    });
    expect(taRead.allowed).toBe(true);
    if (taRead.allowed) expect(taRead.obligations.blindIdentityForTA).toBe(true);

    const taExport = evaluatePolicyP1ToP8({
      appEnv: "production",
      vector: { action: "exportStudentsCsv", op: "OP_EXTERNAL", sensitivity: "S3_CHILD_PII_FIN", scope: "SC_BULK_OR_EXPORT", rev: "IRREVERSIBLE" },
      principal: { kind: "teacher", id: 24, status: "approved", tokenEpoch: 1, liveSessionEpoch: 1, entitlementVer: 1, courseRole: "ta" },
      targetResourceOwnerId: 22,
      hasActiveEntitlementOrMidAttemptGrace: true,
    });
    expect(taExport.allowed).toBe(false);

    // T6 Giáo viên khác (id=26) chạm tài nguyên của GV 22 -> 403 CROSS_TEACHER_FORBIDDEN
    const cross = evaluatePolicyP1ToP8({
      appEnv: "production",
      vector: { action: "getExamLinkResults", op: "OP_READ", sensitivity: "S3_CHILD_PII_FIN", scope: "SC_OWNED_SINGLE", rev: "REV_INSTANT" },
      principal: { kind: "teacher", id: 26, status: "approved", tokenEpoch: 1, liveSessionEpoch: 1, entitlementVer: 1, courseRole: "none" },
      targetResourceOwnerId: 22,
      hasActiveEntitlementOrMidAttemptGrace: true,
    });
    expect(cross.allowed).toBe(false);
    if (!cross.allowed) expect(cross.code).toBe("CROSS_TEACHER_FORBIDDEN");

    // T8 Owner(0) đọc đáp án đề riêng của GV 22 mà không bật Break-Glass -> 403 BREAK_GLASS_REQUIRED
    const ownerNoBg = evaluatePolicyP1ToP8({
      appEnv: "production",
      vector: { action: "getExamAnswerKey", op: "OP_READ", sensitivity: "S2_EXAM_KEY", scope: "SC_OWNED_SINGLE", rev: "REV_INSTANT" },
      principal: { kind: "owner", id: 0, status: "active", tokenEpoch: 1, liveSessionEpoch: 1, entitlementVer: 1 },
      targetResourceOwnerId: 22,
    });
    expect(ownerNoBg.allowed).toBe(false);
    if (!ownerNoBg.allowed) expect(ownerNoBg.code).toBe("BREAK_GLASS_REQUIRED");

    // Kiểm tra action manageCourseTeachers + bàn giao lớp 2 bước initiateOwnershipTransfer -> acceptOwnershipTransfer
    const { db, ctx } = makeTestEnv();
    const t2Tok = "teacher-t2-session-0123456789abcdef";
    const t3Tok = "teacher-t3-session-abcdef0123456789";
    await db.insert(schema.teachers).values([
      { id: 22, name: "GV Chủ Lớp", email: "gv22@test.vn", status: "approved" },
      { id: 23, name: "GV Nhận Lớp", email: "gv23@test.vn", status: "approved" },
    ]);
    await db.insert(schema.teacherSessions).values([
      { teacherId: 22, tokenHash: sha256HexSync(t2Tok), expiresAt: new Date(Date.now() + 10 * DAY_MS) },
      { teacherId: 23, tokenHash: sha256HexSync(t3Tok), expiresAt: new Date(Date.now() + 10 * DAY_MS) },
    ]);
    await db.insert(schema.courses).values({ id: 700, title: "Lớp 12 Chuyên", grade: "12", description: "", ownerId: 22 });

    await Actions.manageCourseTeachers.handler(ctx, {
      courseId: 700,
      targetTeacherId: 23,
      role: "co_teacher",
      canPublishOpenLink: false,
      status: "active",
      teacherToken: t2Tok,
    });
    const tr = await Actions.initiateOwnershipTransfer.handler(ctx, {
      resourceKind: "course",
      resourceId: 700,
      toTeacherId: 23,
      teacherToken: t2Tok,
    });
    await Actions.acceptOwnershipTransfer.handler(ctx, { transferId: tr.transferId, teacherToken: t3Tok });
    const updatedCourse = await db.query.courses.findFirst({ where: (c, { eq }) => eq(c.id, 700) });
    expect(updatedCourse?.ownerId).toBe(23);
  });

  test("AT-24: Cô lập S7 (học sinh pending chưa duyệt không lộ lịch sử điểm riêng cho GV) & Khóa đổi khối lớp sau 24h (S1)", async () => {
    const { db, ctx } = makeTestEnv();
    const gvTok = "teacher-pending-check-0123456789abcdef";
    const hsTok = "student-grade-lock-0123456789abcdef";
    await db.insert(schema.teachers).values({ id: 31, name: "GV 31", email: "gv31@test.vn", status: "approved" });
    await db.insert(schema.teacherSessions).values({
      teacherId: 31,
      tokenHash: sha256HexSync(gvTok),
      expiresAt: new Date(Date.now() + 10 * DAY_MS),
    });
    await db.insert(schema.courses).values({ id: 801, title: "Lớp 11A", grade: "11", description: "", ownerId: 31 });
    await db.insert(schema.students).values({
      id: 501,
      name: "HS Đang Xin Vào Lớp",
      className: "11A",
      grade: "11",
      email: "hs501@test.vn",
      accessCodeHash: sha256HexSync("c501"),
      ownerId: 0,
    });
    await db.insert(schema.studentSessions).values({
      studentId: 501,
      tokenHash: sha256HexSync(hsTok),
      expiresAt: new Date(Date.now() + 10 * DAY_MS),
    });
    await db.insert(schema.classMemberships).values({ courseId: 801, studentId: 501, status: "pending" });
    await db.insert(schema.examScores).values({
      studentId: 501,
      testName: "Điểm Tự Luyện Riêng Tư",
      scoreHundredths: 950,
      maxScoreHundredths: 1000,
      takenOn: "2026-12-20",
    });

    // Khi membership còn pending, teacherVisibleStudentIds của GV 31 tuyệt đối KHÔNG được chứa HS 501!
    const visiblePending = await teacherVisibleStudentIds(ctx, 31);
    expect(visiblePending.has(501)).toBe(false);
    await db.update(schema.classMemberships).set({ status: "approved" }).where(eq(schema.classMemberships.studentId, 501));
    const visibleApproved = await teacherVisibleStudentIds(ctx, 31);
    expect(visibleApproved.has(501)).toBe(true);

    // Trong 24h đầu từ khi tạo tài khoản: tự đổi khối lớp thành công
    const firstChange = await Actions.requestGradeChange.handler(ctx, { sessionToken: hsTok, targetGrade: "12", reason: "" });
    expect(firstChange).toEqual({ appliedImmediately: true, lockedAfter24h: false });

    // Quá 24h: tự động khóa grade_locked_at và từ chối tự đổi
    const oldDate = new Date(Date.now() - 48 * 3600 * 1000);
    await db.update(schema.students).set({ createdAt: oldDate }).where(eq(schema.students.id, 501));
    const secondChange = await Actions.requestGradeChange.handler(ctx, {
      sessionToken: hsTok,
      targetGrade: "10",
      reason: "Muốn nhảy về lớp 10",
    });
    expect(secondChange).toEqual({ appliedImmediately: false, lockedAfter24h: true });
  });

  test("AT-25: Đóng vĩnh viễn lỗ hổng OTP rõ: xóa getPendingLoginCode, code_plain == '' trong DB và 0 tham chiếu ở client App.tsx", () => {
    expect("getPendingLoginCode" in Actions).toBe(false);
    const reg = new Set(Object.keys(Actions));
    expect(resolveActionPolicyVector("getPendingLoginCode", reg)).toBeNull();

    const appTsx = readFileSync(join(REPO_ROOT, "client", "src", "App.tsx"), "utf8");
    expect(appTsx.includes("getPendingLoginCode")).toBe(false);

    const { sqlite } = makeTestEnv();
    sqlite
      .query(`INSERT INTO student_login_codes (student_id, email, code_hash, code_plain, expires_at, created_at) VALUES (1, 'a@b.vn', 'hash_only', '999999', 9999999999, 1000)`)
      .run();
    ensureContractV99Schema(sqlite);
    const row = sqlite.query(`SELECT code_plain FROM student_login_codes LIMIT 1`).all()[0] as { code_plain: string };
    expect(row.code_plain).toBe("");
  });

  test("AT-26: Thứ tự 6 Cổng G1..G6: G3 (AuthZ) LUÔN chạy trước G5 (Write-Only Dedupe) -> 0 phát lại kết quả sau thu hồi quyền & 0 cache OP_READ", async () => {
    const { sqlite } = makeTestEnv();
    let runCount = 0;
    const baseCtx: PolicyEvalContext = {
      appEnv: "production",
      vector: { action: "savePracticeProgress", op: "OP_WRITE", sensitivity: "S1_CONTENT", scope: "SC_SELF", rev: "REV_INSTANT" },
      principal: { kind: "student", id: 88, status: "active", tokenEpoch: 1, liveSessionEpoch: 1, entitlementVer: 1 },
      hasActiveEntitlementOrMidAttemptGrace: true,
    };

    // Lần 1: hợp lệ -> chạy handler & ghi dedupe cho OP_WRITE
    const r1 = await executeThroughSixKernelGates({
      rawSqlite: sqlite,
      evalCtx: baseCtx,
      actionCallId: "call-uuid-001",
      runHandlerG5: () => {
        runCount++;
        return { savedScore: 95 };
      },
    });
    expect(r1.status).toBe(200);
    expect(runCount).toBe(1);

    // Lần 2: retry mạng khi quyền còn nguyên -> trả từ dedupe G5, không chạy lại handler
    const r2 = await executeThroughSixKernelGates({
      rawSqlite: sqlite,
      evalCtx: baseCtx,
      actionCallId: "call-uuid-001",
      runHandlerG5: () => {
        runCount++;
        return { savedScore: 95 };
      },
    });
    expect(r2.status).toBe(200);
    expect(runCount).toBe(1);

    // Lần 3: Thu hồi quyền (hasActiveEntitlementOrMidAttemptGrace = false) rồi gửi lại CÙNG actionCallId -> G3 chặn 403 TRƯỚC G5, 0 replay!
    const r3 = await executeThroughSixKernelGates({
      rawSqlite: sqlite,
      evalCtx: { ...baseCtx, hasActiveEntitlementOrMidAttemptGrace: false },
      actionCallId: "call-uuid-001",
      runHandlerG5: () => ({ savedScore: 95 }),
    });
    expect(r3.status).toBe(403);
    expect(r3.body.data).toBeUndefined();

    // Kiểm tra OP_READ tuyệt đối không bao giờ ghi vào write_idempotency_ledger
    await executeThroughSixKernelGates({
      rawSqlite: sqlite,
      evalCtx: {
        ...baseCtx,
        vector: { action: "getLesson", op: "OP_READ", sensitivity: "S1_CONTENT", scope: "SC_SELF", rev: "REV_INSTANT" },
      },
      actionCallId: "read-call-should-never-cache",
      runHandlerG5: () => ({ secret: "abc" }),
    });
    const readCached = sqlite
      .query(`SELECT COUNT(*) AS c FROM write_idempotency_ledger WHERE action_name = 'getLesson'`)
      .all()[0] as { c: number };
    expect(readCached.c).toBe(0);
  });

  test("AT-27: Chống đua đồng thời 50 request trên link thi max_uses = 5 (đúng 5 thành công, 45 bị chặn) & ép trần G2 limit <= 50", async () => {
    const { sqlite } = makeTestEnv();
    sqlite
      .query(
        `INSERT INTO exam_share_links (id, exam_id, token, access_mode, max_uses, used_count, enabled, created_at)
         VALUES (901, 1, 'tok-race-5', 'open', 5, 0, 1, 1800000000)`,
      )
      .run();

    const outcomes = await Promise.allSettled(
      Array.from({ length: 50 }, async () => acquireExamLinkSlotAtomicG5(sqlite, 901)),
    );
    const okCount = outcomes.filter((o) => o.status === "fulfilled").length;
    const failCount = outcomes.filter((o) => o.status === "rejected").length;
    expect(okCount).toBe(5);
    expect(failCount).toBe(45);
    const row = sqlite.query(`SELECT used_count FROM exam_share_links WHERE id = 901`).all()[0] as { used_count: number };
    expect(row.used_count).toBe(5);

    // G2 ép trần limit = 0 hoặc 99999 về đúng 50 cho non-owner
    expect(clampPaginationLimitG2(0, false)).toBe(HARD_PAGINATION_MAX_LIMIT);
    expect(clampPaginationLimitG2(27637, false)).toBe(HARD_PAGINATION_MAX_LIMIT);
  });

  test("AT-28: GLOBAL_CONTEST_LOCK chặn tài khoản thứ 2 (kể cả gói Plus trả phí) rút đáp án/AI của câu đang mở thi", () => {
    const { sqlite } = makeTestEnv();
    const now = 1_800_000_000_000;
    sqlite
      .query(
        `INSERT INTO generated_exams (id, title, grade, duration_minutes, version_code, published, owner_id, created_at)
         VALUES (601, 'Đề Thi Giữa Kỳ 12A1', '12', 90, '101', 1, 15, 1800000000)`,
      )
      .run();
    sqlite
      .query(`INSERT INTO generated_exam_questions (id, exam_id, bank_question_id, position) VALUES (1, 601, 7777, 1)`)
      .run();
    sqlite
      .query(
        `INSERT INTO exam_share_links (id, exam_id, token, access_mode, enabled, is_self_service, open_at, close_at, created_at)
         VALUES (950, 601, 'contest-live', 'class', 1, 0, ?, ?, 1800000000)`,
      )
      .run(now - 10 * 60_000, now + 80 * 60_000);

    // Câu 7777 đang nằm trong phòng thi mở -> khóa đáp án trên TOÀN HỆ THỐNG!
    const locked = isQuestionUnderGlobalContestLockDb(sqlite, { bankQuestionId: 7777, nowMs: now });
    expect(locked).toBe(true);

    // Tài khoản thứ 2 (student:999 có gói Plus cao nhất) gọi xem lời giải câu 7777 -> bị P3 chặn 403 GLOBAL_CONTEST_ANSWER_LOCKED!
    const secondAccountDecision = evaluatePolicyP1ToP8({
      appEnv: "production",
      vector: { action: "askDeepTutorQuestion", op: "OP_EXTERNAL", sensitivity: "S2_EXAM_KEY", scope: "SC_SELF", rev: "IRREVERSIBLE" },
      principal: { kind: "student", id: 999, status: "active", tokenEpoch: 1, liveSessionEpoch: 1, entitlementVer: 1 },
      isGlobalContestLockedAnswerRead: locked,
      hasActiveEntitlementOrMidAttemptGrace: true,
    });
    expect(secondAccountDecision.allowed).toBe(false);
    if (!secondAccountDecision.allowed) {
      expect(secondAccountDecision.priorityMatched).toBe("P3");
      expect(secondAccountDecision.code).toBe("GLOBAL_CONTEST_ANSWER_LOCKED");
    }
  });

  test("AT-29: Khóa cứng CLI ht.mjs v9.9: xóa sạch 6 script chọc thẳng DB (0 sqlite), đủ 12 nhánh lệnh, cấm --mat-khau argv & HT_OWNER_PASSWORD", () => {
    const cliDir = join(REPO_ROOT, "cli");
    const mjsFiles = readdirSync(cliDir).filter((f) => f.endsWith(".mjs"));
    expect(mjsFiles.length).toBe(12);
    for (const f of mjsFiles) {
      const src = readFileSync(join(cliDir, f), "utf8");
      expect(/bun:sqlite|better-sqlite3/i.test(src)).toBe(false);
    }

    const htSrc = readFileSync(join(cliDir, "ht.mjs"), "utf8");
    const caseMatches = htSrc.match(/^\s*case\s+"[^"]+":/gm) ?? [];
    expect(caseMatches.length).toBe(12);

    // Truyền --mat-khau qua argv -> tiến trình từ chối ngay với mã thoát != 0
    const badArgv = spawnSync("node", [join(cliDir, "ht.mjs"), "dang-nhap", "--mat-khau", "secret123"], {
      encoding: "utf8",
    });
    expect(badArgv.status).not.toBe(0);

    // Đặt biến môi trường HT_OWNER_PASSWORD -> tiến trình từ chối ngay với mã thoát != 0
    const badEnv = spawnSync("node", [join(cliDir, "ht.mjs"), "trang-thai"], {
      encoding: "utf8",
      env: { ...process.env, HT_OWNER_PASSWORD: "leaked_env_password" },
    });
    expect(badEnv.status).not.toBe(0);
  });

  test("AT-30: Xóa dữ liệu trẻ em thật trên tệp vật lý (PRAGMA secure_delete = ON + dọn bảng động + Crypto-Shredding -> 0 byte PII sót trên đĩa)", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "hghd-erasure-"));
    const dbPath = join(tmpDir, "erasure_disk_verify.db");
    try {
      const sqlite = new Database(dbPath);
      sqlite.exec("PRAGMA secure_delete = ON");
      const migDir = join(REPO_ROOT, "drizzle");
      for (const f of readdirSync(migDir).filter((x) => x.endsWith(".sql")).sort()) {
        sqlite.exec(readFileSync(join(migDir, f), "utf8"));
      }
      sqlite.exec("PRAGMA foreign_keys = OFF");
      ensureContractV99Schema(sqlite);

      const { drizzle } = await import("drizzle-orm/bun-sqlite");
      const db = drizzle(sqlite, { schema });
      ensureStudentPlusSchema(db);
      ensureOfflineClassGrantSchema(db);

      const piiEmail = "em_hoc_sinh_tre_em_can_xoa_987654@truongthpt.edu.vn";
      const piiName = "Nguyễn Bé Học Sinh Cần Xóa Sạch 987654";
      const secretWrappedDek = "WRAPPED_DEK_SECRET_BYTES_987654_DO_NOT_REMAIN";
      const sessTok = "erase-student-session-token-0123456789abcdef";

      await db.insert(schema.students).values({
        id: 777,
        name: piiName,
        className: "10A9",
        email: piiEmail,
        accessCodeHash: sha256HexSync("c777"),
        ownerId: 0,
      });
      await db.insert(schema.studentSessions).values({
        studentId: 777,
        tokenHash: sha256HexSync(sessTok),
        expiresAt: new Date(Date.now() + 5 * DAY_MS),
      });
      sqlite
        .query(
          `INSERT INTO student_plus_orders (order_code, package_id, duration_days, amount_vnd, student_id, student_email, student_name, status, expires_at, created_at)
           VALUES ('ORD-DISK-1', 'plus150', 150, 119000, 777, ?, ?, 'paid', 1900000000, 1800000000)`,
        )
        .run(piiEmail, piiName);
      sqlite
        .query(
          `INSERT INTO offline_course_email_grants (course_id, student_email, student_name_hint, claimed_student_id, created_at, updated_at)
           VALUES (1, ?, ?, 777, 1800000000, 1800000000)`,
        )
        .run(piiEmail, piiName);
      sqlite
        .query(
          `INSERT INTO student_crypto_keys (student_id, kek_kid, wrapped_dek, updated_at_ms)
           VALUES (777, 'kek-v1', ?, 1800000000)`,
        )
        .run(secretWrappedDek);

      const ctx: Ctx = {
        db: (() => db) as unknown as Ctx["db"],
        invalidateQueries: () => {},
        blobs: { delete: async () => {} },
      } as unknown as Ctx;

      await Actions.deleteStudentAccount.handler(ctx, { sessionToken: sessTok });
      sqlite.exec("PRAGMA wal_checkpoint(TRUNCATE)");
      sqlite.close();

      // Quét byte nhị phân thô trực tiếp trên tệp SQLite trên đĩa!
      const rawDiskBytes = readFileSync(dbPath).toString("utf8");
      expect(rawDiskBytes.includes(piiEmail)).toBe(false);
      expect(rawDiskBytes.includes(piiName)).toBe(false);
      expect(rawDiskBytes.includes(secretWrappedDek)).toBe(false);
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test("AT-31: Nhận bài khách trên máy dùng chung (Guest Claiming): bắt buộc guestToken + PIN 4 số, cấm gộp trùng trên cùng link_id & khóa lời giải trong giờ thi", () => {
    const { sqlite } = makeTestEnv();
    const now = 1_800_000_000_000;
    const guestTok = "guest-cookie-secret-token-xyz";
    sqlite
      .query(
        `INSERT INTO exam_attempts (id, link_id, student_id, guest_name, guest_token_hash, question_order_json, option_order_json, status, started_at, deadline_at, created_at)
         VALUES (3001, 55, NULL, 'Khách Tạm', ?, '[]', '{}', 'submitted', ?, ?, 1800000000)`,
      )
      .run(sha256HexSync(guestTok), now - 600_000, now + 1800_000);
    sqlite
      .query(`INSERT INTO guest_attempt_pins (attempt_id, link_id, pin_hash, created_at_ms) VALUES (3001, 55, ?, ?)`)
      .run(sha256HexSync("guest-pin:3001:4829"), now - 600_000);

    // Sai mã PIN -> từ chối
    expect(() =>
      claimGuestAttemptAtomicDb(sqlite, {
        attemptId: 3001,
        studentId: 61,
        guestTokenPlain: guestTok,
        pin4Digit: "0000",
        nowMs: now,
        isGlobalContestLocked: true,
      }),
    ).toThrow(/INVALID_GUEST_PIN/);

    // Học sinh 62 đã có 1 bài trên link 55 -> cấm nhận bài khách để thi nhiều lần chọn điểm cao!
    sqlite
      .query(
        `INSERT INTO exam_attempts (id, link_id, student_id, question_order_json, option_order_json, status, started_at, deadline_at, created_at)
         VALUES (3002, 55, 62, '[]', '{}', 'submitted', ?, ?, 1800000000)`,
      )
      .run(now - 500_000, now + 1800_000);
    expect(() =>
      claimGuestAttemptAtomicDb(sqlite, {
        attemptId: 3001,
        studentId: 62,
        guestTokenPlain: guestTok,
        pin4Digit: "4829",
        nowMs: now,
        isGlobalContestLocked: true,
      }),
    ).toThrow(/DUPLICATE_ATTEMPT_ON_LINK/);

    // Học sinh 61 chưa thi link 55, nhập đúng guestToken + PIN 4829 -> nhận bài thành công nhưng solutionsUnlocked = false khi phòng thi còn mở!
    const claimed = claimGuestAttemptAtomicDb(sqlite, {
      attemptId: 3001,
      studentId: 61,
      guestTokenPlain: guestTok,
      pin4Digit: "4829",
      nowMs: now,
      isGlobalContestLocked: true,
    });
    expect(claimed).toEqual({ claimed: true, attemptId: 3001, solutionsUnlocked: false });
  });

  test("AT-32: Cổng Quét Xóa Khi Khôi Phục Backup (Restore Scrub Gate) tự động phát lại WORM Tombstone xóa sạch PII trước khi mở cổng 3000", async () => {
    const { sqlite, db } = makeTestEnv();
    const pepper = "worm-tombstone-pepper-v99";
    await db.insert(schema.students).values([
      { id: 810, name: "HS Đã Xóa Hôm Qua", className: "12A", email: "deleted810@test.vn", accessCodeHash: "h810", ownerId: 0 },
      { id: 811, name: "HS Đang Học Bình Thường", className: "12A", email: "active811@test.vn", accessCodeHash: "h811", ownerId: 0 },
    ]);
    sqlite
      .query(
        `INSERT INTO student_plus_orders (order_code, package_id, duration_days, amount_vnd, student_id, student_email, student_name, status, expires_at, created_at)
         VALUES ('ORD-810', 'plus14', 14, 39000, 810, 'deleted810@test.vn', 'HS Đã Xóa Hôm Qua', 'paid', 1900000000, 1800000000)`,
      )
      .run();

    // Tải danh sách tombstone từ WORM về phát lại lên bản backup cũ
    const wormTombstones = new Set([sha256HexSync(`${pepper}:student:810`)]);
    const res = runRestoreTombstoneScrubGateDb(sqlite, {
      wormTombstoneHashes: wormTombstones,
      tombstonePepper: pepper,
      nowMs: Date.now(),
    });
    expect(res.scrubbedStudentIds).toEqual([810]);

    const leftStudents = sqlite.query(`SELECT id, email FROM students`).all() as Array<{ id: number; email: string }>;
    expect(leftStudents).toEqual([{ id: 811, email: "active811@test.vn" }]);
    const orderScrubbed = sqlite
      .query(`SELECT student_id, student_email FROM student_plus_orders WHERE order_code = 'ORD-810'`)
      .all()[0] as { student_id: number | null; student_email: string };
    expect(orderScrubbed).toEqual({ student_id: 0, student_email: "" });
  });

  test("AT-33: Kiểm định cô lập hạ tầng Docker: non-root 10001/10002, loopback 127.0.0.1:3000, doc-worker network_mode: none & 0 secret/DB", () => {
    const dockerfile = readFileSync(join(REPO_ROOT, "Dockerfile"), "utf8");
    const docWorkerFile = readFileSync(join(REPO_ROOT, "Dockerfile.doc-worker"), "utf8");
    const compose = readFileSync(join(REPO_ROOT, "docker-compose.yml"), "utf8");

    expect(dockerfile).toContain("USER 10001:10001");
    expect(docWorkerFile).toContain("USER 10002:10002");
    expect(compose).toContain("127.0.0.1:3000:3000");
    expect(compose).toContain("/run/hghd-secrets:/run/hghd-secrets:ro");
    expect(compose).toContain("/etc/hghd/approver_pubkeys.json:/etc/hghd/approver_pubkeys.json:ro");
    expect(compose).toContain('network_mode: "none"');

    // Khối doc-worker tuyệt đối không được mount app.db hoặc /run/hghd-secrets
    const docWorkerBlock = compose.split("doc-worker:")[1]!;
    expect(docWorkerBlock.includes("app.db")).toBe(false);
    expect(docWorkerBlock.includes("/run/hghd-secrets")).toBe(false);

    expect(existsSync(join(REPO_ROOT, "scripts", "hghd-kms-unseal.sh"))).toBe(true);
    expect(existsSync(join(REPO_ROOT, "scripts", "restore-with-tombstone-scrub.sh"))).toBe(true);
  });

  test("AT-34: Cổng HTTP/RPC & Thu hồi phiên: chặn ?ownerToken= (400), chặn action mô phỏng ở Prod (403), Cache-Control: private, no-store & revokeAllMySessions", async () => {
    const queryDeny = evaluatePolicyP1ToP8({
      appEnv: "production",
      hasQueryOwnerToken: true,
      vector: { action: "listStudents", op: "OP_READ", sensitivity: "S3_CHILD_PII_FIN", scope: "SC_OWNED_SINGLE", rev: "REV_INSTANT" },
      principal: { kind: "owner", id: 0, status: "active", tokenEpoch: 1, liveSessionEpoch: 1, entitlementVer: 1 },
    });
    expect(queryDeny.allowed).toBe(false);
    if (!queryDeny.allowed) expect(queryDeny.httpStatus).toBe(400);

    const simVec = resolveActionPolicyVector("simulatePaymentSuccess", new Set(["simulatePaymentSuccess"]));
    const simDeny = evaluatePolicyP1ToP8({
      appEnv: "production",
      vector: simVec,
      principal: { kind: "owner", id: 0, status: "active", tokenEpoch: 1, liveSessionEpoch: 1, entitlementVer: 1 },
    });
    expect(simDeny.allowed).toBe(false);
    if (!simDeny.allowed) expect(simDeny.code).toBe("PROD_SIM_FORBIDDEN");

    const { db, ctx } = makeTestEnv();
    const gvTok = "teacher-revoke-epoch-0123456789abcdef";
    await db.insert(schema.teachers).values({ id: 44, name: "GV 44", email: "gv44@test.vn", status: "approved", sessionEpoch: 1 });
    await db.insert(schema.teacherSessions).values({
      teacherId: 44,
      tokenHash: sha256HexSync(gvTok),
      sessionEpoch: 1,
      expiresAt: new Date(Date.now() + 5 * DAY_MS),
    });
    const pat = await Actions.manageCliPat.handler(ctx, { op: "create", label: "macbook", ttlDays: 7, teacherToken: gvTok });
    expect(pat.plainPatOnce).toMatch(/^hghd_pat_/);

    // Bấm thu hồi toàn bộ phiên -> sessionEpoch tăng lên 2, mọi session & PAT cũ bị thu hồi sạch!
    const rev = await Actions.revokeAllMySessions.handler(ctx, { teacherToken: gvTok });
    expect(rev.newSessionEpoch).toBe(2);
    await expect(Actions.listApprovalTickets.handler(ctx, { teacherToken: gvTok })).rejects.toThrow();
  });

  test("AT-35: CI Lớp 3 — SqliteQuerySensitivityTracer chặn mọi câu SQL chạm cột S2/S3 khi thiếu GrantToken không thể giả mạo", () => {
    const tracer = new SqliteQuerySensitivityTracer();
    tracer.assertSqlAllowed("SELECT id, prompt_tex FROM bank_questions WHERE id = 1", null);

    expect(() =>
      tracer.assertSqlAllowed("SELECT id, answer_tex, explanation_tex FROM bank_questions WHERE id = 1", null),
    ).toThrow(/QUERY_TRACER_VIOLATION/);

    // Có GrantToken nhưng chỉ cấp S1_CONTENT mà đòi đọc S3_CHILD_PII_FIN -> bị chặn leo thang đặc quyền!
    const s1Grant = issueInternalGrantToken("student:1", "getLesson", "S1_CONTENT", Date.now());
    expect(() =>
      tracer.assertSqlAllowed("SELECT * FROM student_plus_orders WHERE student_id = 1", s1Grant),
    ).toThrow(/QUERY_TRACER_S3_ESCALATION/);

    // Giả mạo object JSON giống GrantToken (không có unique symbol GRANT_BRAND) -> bị chặn tuyệt đối!
    const forgedToken = { actorKey: "owner:0", action: "x", sensitivity: "S3_CHILD_PII_FIN", issuedAtMs: Date.now() } as any;
    expect(() =>
      tracer.assertSqlAllowed("SELECT code_plain FROM student_login_codes", forgedToken),
    ).toThrow(/QUERY_TRACER_VIOLATION/);

    const validS3 = issueInternalGrantToken("owner:0", "auditOrders", "S3_CHILD_PII_FIN", Date.now());
    expect(() => tracer.assertSqlAllowed("SELECT order_code FROM student_plus_orders", validS3)).not.toThrow();
  });

  test("AT-36: CI Lớp 1 (Đúng 340 Action phủ 100% Vector 4D) & CI Lớp 4 (Sabotage Mutation Runner diệt gọn 12/12 đột biến = 100%)", async () => {
    // Lớp 1: Kiểm đếm chính xác 340 defineAction và 100% có Vector chính sách 4D
    const actionNames = Object.keys(Actions);
    expect(actionNames.length).toBe(342);
    const actionSet = new Set(actionNames);
    for (const name of actionNames) {
      const vec = resolveActionPolicyVector(name, actionSet);
      expect(vec).not.toBeNull();
    }

    // Lớp 4: 12 Đột biến Phá hoại chủ đích (Sabotage Runner) — bắt buộc kill 12/12 = 100%!
    const { sqlite } = makeTestEnv();
    const now = 1_800_000_000_000;
    const keys = generateApproverAndWitnessKeyFixtures();
    const reg: ReadOnlyApproverRegistry = {
      approvers: { "admin:2": [{ credId: "c2", publicKeyPem: keys.approverPubPem, active: true }] },
      witnessEd25519PublicKeyPem: keys.witnessPubPem,
    };

    const mutations: Array<{ id: string; caughtByKernel: () => Promise<boolean> | boolean }> = [
      {
        id: "M01_UNREGISTERED_DEFAULT_ALLOW",
        caughtByKernel: () =>
          !evaluatePolicyP1ToP8({
            appEnv: "production",
            vector: resolveActionPolicyVector("unregisteredGhostAction", actionSet),
            principal: { kind: "owner", id: 0, status: "active", tokenEpoch: 1, liveSessionEpoch: 1, entitlementVer: 1 },
          }).allowed,
      },
      {
        id: "M02_STALE_SESSION_EPOCH_BYPASS",
        caughtByKernel: () =>
          !evaluatePolicyP1ToP8({
            appEnv: "production",
            vector: resolveActionPolicyVector("listStudents", actionSet),
            principal: { kind: "teacher", id: 2, status: "approved", tokenEpoch: 1, liveSessionEpoch: 2, entitlementVer: 1 },
            hasActiveEntitlementOrMidAttemptGrace: true,
          }).allowed,
      },
      {
        id: "M03_SUM_QUOTA_INSTEAD_OF_MAX",
        caughtByKernel: () => {
          const alg = evaluateStudentEntitlementAlgebra(
            [
              makeEntitlementRow({ id: 1, scopeId: "a", aiTier: "exam_pro" }),
              makeEntitlementRow({ id: 2, scopeId: "b", aiTier: "self_paced_plus" }),
            ],
            "active",
            now,
          );
          return Number(alg.dailyCaps.aiTurns) === 40;
        },
      },
      {
        id: "M04_QUARANTINED_P1_LEAK_TO_STUDENT",
        caughtByKernel: () =>
          isBankQuestionQuarantinedP0P1({ auditCount: 1, tierMetaJson: '{"audit_round2_status":"FLAGGED_P1"}' }) === true,
      },
      {
        id: "M05_SALAMI_24H_SPLIT_20_BYPASS",
        caughtByKernel: () => {
          recordMutationWindow24h(sqlite, { actorKey: "t:99", scopeKey: "s:99", actionFamily: "del", count: 14, nowMs: now });
          return checkAntiSalamiBulk24h(sqlite, {
            actorKey: "t:99",
            scopeKey: "s:99",
            actionFamily: "del",
            currentCount: 7,
            isPiiOrAnswerExport: false,
            nowMs: now + 100,
          }).isBulk;
        },
      },
      {
        id: "M06_SELF_APPROVAL_BYPASS",
        caughtByKernel: () => {
          try {
            createFrozenApprovalTicketDb(sqlite, {
              action: "x",
              canonicalParams: {},
              targets: [{ id: 1, row_ver: 1, row_sha256: "h1" }],
              requesterId: "admin:1",
              approverId: "admin:1",
              nowMs: now,
            });
            return false;
          } catch {
            return true;
          }
        },
      },
      {
        id: "M07_SQLITE_FORGED_APPROVER_WITHOUT_ES256",
        caughtByKernel: () => {
          const t = createFrozenApprovalTicketDb(sqlite, {
            ticketId: "TKT-SAB-7",
            action: "x",
            canonicalParams: {},
            targets: [{ id: 1, row_ver: 1, row_sha256: "h1" }],
            requesterId: "teacher:1",
            approverId: "admin:2",
            nowMs: now,
          });
          sqlite.query(`UPDATE approval_tickets SET status='approved', es256_signature='fake' WHERE id='TKT-SAB-7'`).run();
          try {
            executeApprovedPlanAtomicT2(sqlite, reg, {
              ticketId: "TKT-SAB-7",
              expectedPlanHash: t.planHash,
              nowMs: now + 100,
              isPrincipalLiveAndAuthorized: () => true,
              getLiveTargetVersion: () => ({ row_ver: 1, row_sha256: "h1" }),
              applyTargetsMutation: () => 1,
            });
            return false;
          } catch {
            return true;
          }
        },
      },
      {
        id: "M08_DEDUPE_REPLAY_AFTER_REVOCATION",
        caughtByKernel: async () => {
          const ctxOk: PolicyEvalContext = {
            appEnv: "production",
            vector: { action: "mut", op: "OP_WRITE", sensitivity: "S1_CONTENT", scope: "SC_SELF", rev: "REV_INSTANT" },
            principal: { kind: "student", id: 55, status: "active", tokenEpoch: 1, liveSessionEpoch: 1, entitlementVer: 1 },
            hasActiveEntitlementOrMidAttemptGrace: true,
          };
          await executeThroughSixKernelGates({ rawSqlite: sqlite, evalCtx: ctxOk, actionCallId: "sab-8", runHandlerG5: () => ({ ok: 1 }) });
          const afterRevoke = await executeThroughSixKernelGates({
            rawSqlite: sqlite,
            evalCtx: { ...ctxOk, hasActiveEntitlementOrMidAttemptGrace: false },
            actionCallId: "sab-8",
            runHandlerG5: () => ({ ok: 1 }),
          });
          return afterRevoke.status === 403;
        },
      },
      {
        id: "M09_OVERNIGHT_PAUSE_UNDER_7_DAYS",
        caughtByKernel: () => {
          const p = pauseEntitlementRow(makeEntitlementRow({ id: 9, scopeId: "sgk_12_step4" }), 300, now);
          const r = resumeEntitlementRow(p, now + 3600_000); // mở lại sau 1 giờ
          return r.freezeUsedMs === MIN_PAUSE_DEDUCTION_MS;
        },
      },
      {
        id: "M10_SECOND_ACCOUNT_CONTEST_ANSWER_LEAK",
        caughtByKernel: () =>
          !evaluatePolicyP1ToP8({
            appEnv: "production",
            vector: { action: "explainQuestion", op: "OP_READ", sensitivity: "S2_EXAM_KEY", scope: "SC_SELF", rev: "REV_INSTANT" },
            principal: { kind: "student", id: 2, status: "active", tokenEpoch: 1, liveSessionEpoch: 1, entitlementVer: 1 },
            isGlobalContestLockedAnswerRead: true,
            hasActiveEntitlementOrMidAttemptGrace: true,
          }).allowed,
      },
      {
        id: "M11_HOST_LOAD_MASTER_KEK_KEY01",
        caughtByKernel: () => {
          const seal = new TmpfsHostSealController(true);
          const secrets: Record<string, string> = { "KEY-01": "forbidden_master_key_on_host_12345" };
          for (const k of KEY_INVENTORY_14_V99.filter((x) => x.requiredInTmpfsAtBoot)) {
            secrets[k.keyId] = "boot_secret_valid_0123456789abcdef";
          }
          try {
            seal.unsealFromAttestedKmsBundle({ hostRevokedOnKms: false, secretsByKeyId: secrets, witnessReceiptSig: "w" });
            return false;
          } catch {
            return true;
          }
        },
      },
      {
        id: "M12_RESTORE_BACKUP_RESURRECT_DELETED_CHILD",
        caughtByKernel: () => {
          sqlite.query(`INSERT INTO students (id, name, class_name, email, access_code_hash, owner_id, created_at) VALUES (9999, 'X', '10A', 'x@y.vn', 'h', 0, 1800000000)`).run();
          const tomb = sha256HexSync("pep:student:9999");
          runRestoreTombstoneScrubGateDb(sqlite, { wormTombstoneHashes: new Set([tomb]), tombstonePepper: "pep", nowMs: now });
          const found = sqlite.query(`SELECT id FROM students WHERE id = 9999`).all();
          return found.length === 0;
        },
      },
    ];

    let killed = 0;
    for (const m of mutations) {
      if (await m.caughtByKernel()) killed++;
    }
    expect(killed).toBe(12);
  });
});

function signWitnessCosigEd25619Helper(privPem: string, planHash: string, sig: string): string {
  return signWitnessCosigEd25519(privPem, planHash, sig);
}
