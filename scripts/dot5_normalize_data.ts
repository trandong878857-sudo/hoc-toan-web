#!/usr/bin/env bun
// Đợt 5 (Nhân K5): Script chuẩn hóa dữ liệu SQLite an toàn (expand-only + bảng backup_dot5_*)
// Chạy trên server thật hoặc DB kiểm thử:
//   bun run scripts/dot5_normalize_data.ts --db /path/to/app.db
//   APP_DB_PATH=/app/app.db bun run scripts/dot5_normalize_data.ts

import { Database } from "bun:sqlite";
import { resolve } from "node:path";
import {
  auditAndDemoteBrokenTikzQuestionsDb,
  normalizeDot5ExamsDb,
  relinkChuyenDeQuestionsDot5Db,
} from "../server/src/policy/dot5DataHygiene";

function resolveDbPath(): string {
  const args = process.argv.slice(2);
  const idx = args.indexOf("--db");
  if (idx >= 0 && args[idx + 1]) return resolve(args[idx + 1]!);
  if (process.env.APP_DB_PATH?.trim()) return resolve(process.env.APP_DB_PATH.trim());
  return resolve(process.cwd(), "app.db");
}

const dbPath = resolveDbPath();
const sqlite = new Database(dbPath);
sqlite.exec("PRAGMA busy_timeout = 5000;");

const triggersBefore = (
  sqlite.query(`SELECT name FROM sqlite_master WHERE type = 'trigger' ORDER BY name`).all() as Array<{ name: string }>
).map((r) => r.name);

const relinkReport = relinkChuyenDeQuestionsDot5Db(sqlite);
const examReport = normalizeDot5ExamsDb(sqlite);
const tikzReport = auditAndDemoteBrokenTikzQuestionsDb(sqlite);

const triggersAfter = (
  sqlite.query(`SELECT name FROM sqlite_master WHERE type = 'trigger' ORDER BY name`).all() as Array<{ name: string }>
).map((r) => r.name);

const fkViolations = sqlite.query(`PRAGMA foreign_key_check`).all();

sqlite.close();

console.log(
  JSON.stringify(
    {
      dbPath,
      executedAtIso: new Date().toISOString(),
      triggersBeforeCount: triggersBefore.length,
      triggersAfterCount: triggersAfter.length,
      triggersPreserved: triggersBefore.length === triggersAfter.length && triggersBefore.every((t, i) => t === triggersAfter[i]),
      foreignKeyViolations: fkViolations.length,
      relinkReport,
      examReport,
      tikzReport,
    },
    null,
    2,
  ),
);
