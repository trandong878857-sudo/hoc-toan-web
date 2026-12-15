// Cron hằng đêm: kiểm tra sức khỏe câu hỏi + hiệu chuẩn
// expected_time_ms/difficulty_level từ lượt làm thật.
//   bun run scripts/run-item-health.ts [--limit=500] [--dry-run]
// Chống chạy chồng bằng flock ở dòng cron; script chỉ ghi
// question_adaptive_meta qua runAdaptiveItemHealth.
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import * as schema from "../server/src/schema";
import { runAdaptiveItemHealth } from "../server/src/adaptive/itemHealthRun";

const limitArg = process.argv.find((arg) => arg.startsWith("--limit="));
const limit = limitArg ? Number(limitArg.split("=")[1]) : 500;
const dryRun = process.argv.includes("--dry-run");
const dbPath = process.env.APP_DB_PATH || "./app.db";
const sqlite = new Database(dbPath);
sqlite.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;");
const db = drizzle(sqlite, { schema });
try {
  const stats = await runAdaptiveItemHealth(db, { limit, dryRun });
  console.log(JSON.stringify({
    at: new Date().toISOString(),
    checked: stats.checked,
    flagged: stats.flagged,
    calibrated: stats.calibrated,
    updated: stats.updated,
    dryRun: stats.dryRun,
  }));
} finally {
  sqlite.close();
}
