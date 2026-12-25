// Script đối chứng tự động v10.3: Chạy kiểm định 2 môi trường độc lập (production_live vs staging_synthetic)
// và xuất biên bản JSON có dấu băm SHA-256 làm bằng chứng nghiệm thu hợp đồng.
// Chạy: bun run scripts/run-staging-synthetic-proof.ts
import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { Actions } from "../server/src/actions";
import { createMigratedTestDb } from "../server/src/testDb";
import { ensureContractV99Schema } from "../server/src/policy/kernelGates";
import {
  FROZEN_METRICS_V103,
  PHASE2_GATED_ACTIONS_11,
  assertStagingSyntheticIsolationDb,
  evaluatePhase2RuntimeUnlockStatus,
  executeWithRollbackSafeAuditDb,
  routeSepayIncomingWithSuspenseQuarantineDb,
  runMandatoryObligationCronTickDb,
} from "../server/src/policy/phase2IsolationV103";

async function main() {
  const drizzleDir = join(import.meta.dir, "..", "drizzle");
  const sqlFiles = readdirSync(drizzleDir).filter((f) => f.endsWith(".sql")).sort();

  // 1) MÔI TRƯỜNG PRODUCTION_LIVE (Mặc định tắt cứng Phase 2)
  const prod = createMigratedTestDb({ foreignKeys: false, dbRole: "production_live" });
  ensureContractV99Schema(prod.sqlite);

  const prodTriggers = prod.sqlite
    .query(`SELECT name FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'trg_v103_%' ORDER BY name`)
    .all() as Array<{ name: string }>;

  const prodGates = prod.sqlite
    .query(`SELECT gate_code, status, dossier_ref FROM phase2_readiness_gates ORDER BY gate_code`)
    .all() as Array<{ gate_code: string; status: string; dossier_ref: string | null }>;

  const prodStatus = evaluatePhase2RuntimeUnlockStatus(prod.sqlite, { envAllowProdPhase2: "1" }); // Thử tiêm lỗi env=1 vẫn bị chặn!

  prod.sqlite
    .query(`INSERT INTO courses (id, title, grade, description, price_vnd, owner_id, created_at, updated_at) VALUES (20, 'GV Ngoài 77', '12', '', 0, 77, 1800000000, 1800000000)`)
    .run();

  let zeroDongBlocked = false;
  try {
    executeWithRollbackSafeAuditDb(
      prod.sqlite,
      { actorKey: "probe:prod", actionName: "PROBE_ZERO_DONG_ORDER", resourceRef: "orders" },
      () => {
        prod.sqlite
          .query(`INSERT INTO orders (course_id, learner_name, learner_email, amount_vnd, status, order_code, created_at, updated_at) VALUES (20, 'HS', 'a@b.vn', 0, 'paid', 'HT-0', 1800000000, 1800000000)`)
          .run();
      },
    );
  } catch {
    zeroDongBlocked = true;
  }

  const auditPersisted = (
    prod.sqlite.query(`SELECT COUNT(*) AS c FROM audit_outbox WHERE decision = 'DENIED_TRIGGER_ROLLBACK'`).all()[0] as { c: number }
  ).c;

  const cronObligation = runMandatoryObligationCronTickDb(prod.sqlite, { nowMs: Date.now() });
  const suspenseCheck = routeSepayIncomingWithSuspenseQuarantineDb(prod.sqlite, {
    sepayTxId: "SEPAY-PROBE-SUSPENSE-1",
    orderCodeRaw: "HTEXT77",
    transferAmountVnd: 199_000,
    targetCourseOwnerId: 77,
  });

  // 2) MÔI TRƯỜNG STAGING_SYNTHETIC (Chỉ dữ liệu giả @synthetic.invalid, 0 khóa SePay thật)
  const stg = createMigratedTestDb({ foreignKeys: false, dbRole: "staging_synthetic" });
  ensureContractV99Schema(stg.sqlite);
  stg.sqlite
    .query(`INSERT INTO teachers (id, name, email, status, created_at, updated_at) VALUES (88, 'GV Demo Synthetic', 'teacher88@synthetic.invalid', 'approved', 1800000000, 1800000000)`)
    .run();
  stg.sqlite
    .query(`INSERT INTO students (id, name, class_name, email, access_code_hash, owner_id, created_at) VALUES (501, 'HS Demo Synthetic', '12A1', 'student501@synthetic.invalid', 'h', 0, 1800000000)`)
    .run();
  assertStagingSyntheticIsolationDb(stg.sqlite, {});
  const stgStatus = evaluatePhase2RuntimeUnlockStatus(stg.sqlite);
  const stgCtx: any = { db: () => stg.db, viewer: { isOwner: true }, invalidateQueries: () => {} };
  const stgPayout = await Actions.settleTeacherMarketplacePayout.handler(stgCtx, {
    targetTeacherId: 88,
    amountVnd: 1_200_000,
    periodCode: "STAGING-SYNTHETIC-2027-01",
  });

  const allActionNames = Object.keys(Actions);
  const report = {
    contractVersion: "v10.3",
    executedAtIso: new Date().toISOString(),
    runtime: `Bun ${Bun.version} (${process.platform}/${process.arch})`,
    frozenMetricsCheck: {
      sqlMigrationCount: sqlFiles.length,
      expectedSqlMigrationCount: FROZEN_METRICS_V103.migrationsTotalV103,
      latestMigration: sqlFiles[sqlFiles.length - 1],
      totalActionsInRepo: allActionNames.length,
      phase2GatedActionsCount: PHASE2_GATED_ACTIONS_11.size,
      productionActiveActionsCount: allActionNames.filter((n) => !PHASE2_GATED_ACTIONS_11.has(n)).length,
    },
    productionLiveVerification: {
      dbRole: prodStatus.dbRole,
      envFaultInjected: "HGHD_ALLOW_PROD_PHASE2=1",
      unlocked: prodStatus.unlocked,
      reasonCode: prodStatus.reasonCode,
      verifiedLegalGates: `${prodStatus.verifiedGatesCount}/${prodGates.length}`,
      allGatesUnverifiedByDefault: prodGates.every((g) => g.status === "UNVERIFIED" && g.dossier_ref === null),
      sqliteTriggersInstalled: prodTriggers.length,
      zeroDongExternalOrderBlocked: zeroDongBlocked,
      outOfBandAuditRowsAfterRollback: auditPersisted,
      mandatoryCronTickAlive: typeof cronObligation.erasedExpiredPendingStudents === 'number',
      sepayExternalOrderQuarantineOutcome: suspenseCheck.outcome,
    },
    stagingSyntheticVerification: {
      dbRole: stgStatus.dbRole,
      unlocked: stgStatus.unlocked,
      reasonCode: stgStatus.reasonCode,
      syntheticPayoutSettledOk: stgPayout.ok,
      syntheticLedgerId: stgPayout.ledgerId,
    },
  };

  const payload = JSON.stringify(report, null, 2);
  const digest = createHash("sha256").update(payload).digest("hex");
  console.log(payload);
  console.log(`PROOF_REPORT_SHA256=${digest}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
