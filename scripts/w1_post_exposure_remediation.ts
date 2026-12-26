#!/usr/bin/env bun
// ==============================================================================
// scripts/w1_post_exposure_remediation.ts — Runbook Thực thi Hậu quả INC-02 & INC-03 (v10.4-W1)
// Cách dùng:
//   bun run scripts/w1_post_exposure_remediation.ts [duong_dan_app.db] [--dry-run | --apply]
// ==============================================================================
import { Database } from "bun:sqlite";
import { auditAndRemediatePostExposureW1Db } from "../server/src/policy/approvedBankSql";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run") && !args.includes("--apply");
const dbArg = args.find((a) => !a.startsWith("--"));
const dbPath = dbArg || process.env.APP_DB_PATH || "/srv/hoc-toan/app.db";

const sqlite = new Database(dbPath);
sqlite.exec("PRAGMA busy_timeout = 5000");
sqlite.exec("PRAGMA secure_delete = ON");

const report = auditAndRemediatePostExposureW1Db(sqlite as any, { dryRun });

// Hậu kiểm định bất biến v10.3 + v10.4-W1
const v103Triggers = Number(
  (sqlite.query(`SELECT COUNT(*) AS c FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'trg_v103_%'`).all()[0] as any)?.c ?? 0,
);
const v104Triggers = Number(
  (sqlite.query(`SELECT COUNT(*) AS c FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'trg_v104_%'`).all()[0] as any)?.c ?? 0,
);
const remActPlain = Number(
  (sqlite.query(`SELECT COUNT(*) AS c FROM activation_codes WHERE code_plain IS NOT NULL AND code_plain != ''`).all()[0] as any)?.c ?? 0,
);

sqlite.close();

const summary = {
  ok: dryRun ? true : remActPlain === 0 && v104Triggers === 2,
  dbPath,
  ...report,
  invariantsAfterRun: {
    remainingActivationCodePlain: remActPlain,
    v103Phase2TriggersCount: v103Triggers,
    v104CodePlainLockTriggersCount: v104Triggers,
  },
};

console.log(JSON.stringify(summary, null, 2));
if (!summary.ok) {
  process.exit(1);
}
