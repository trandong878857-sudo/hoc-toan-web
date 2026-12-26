#!/usr/bin/env bun
// ==============================================================================
// scripts/w2_data_remediation.ts — Thực thi Chuẩn hóa Dữ liệu & Lưu trữ Khóa Seed v1 (v10.4-W2)
// Cách dùng:
//   bun run scripts/w2_data_remediation.ts [duong_dan_app.db] [--dry-run | --apply]
// ==============================================================================
import { Database } from "bun:sqlite";
import { remediateWave2DataDb } from "../server/src/policy/w2DataAndCatalog";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run") && !args.includes("--apply");
const dbArg = args.find((a) => !a.startsWith("--"));
const dbPath = dbArg || process.env.APP_DB_PATH || "/srv/hoc-toan/app.db";

const sqlite = new Database(dbPath);
sqlite.exec("PRAGMA busy_timeout = 5000");

const report = remediateWave2DataDb(sqlite as any, { dryRun });

// Hậu kiểm định bất biến v10.3 + v10.4-W1 không bị suy suyển
const v103Triggers = Number(
  (sqlite.query(`SELECT COUNT(*) AS c FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'trg_v103_%'`).all()[0] as any)?.c ?? 0,
);
const v104Triggers = Number(
  (sqlite.query(`SELECT COUNT(*) AS c FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'trg_v104_%'`).all()[0] as any)?.c ?? 0,
);
const hasActTable =
  sqlite.query(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'activation_codes' LIMIT 1`).all().length > 0;
const remActPlain = hasActTable
  ? Number(
      (sqlite.query(`SELECT COUNT(*) AS c FROM activation_codes WHERE code_plain IS NOT NULL AND code_plain != ''`).all()[0] as any)?.c ?? 0,
    )
  : 0;

sqlite.close();

const summary = {
  ok: remActPlain === 0 && (v104Triggers === 2 || dryRun),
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
