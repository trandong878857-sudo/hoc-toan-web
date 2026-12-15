// CLI quét/điền metadata thích ứng (tầng 1 thuần quy tắc).
//
//   bun run scripts/backfill-adaptive-meta.ts --dry-run
//   bun run scripts/backfill-adaptive-meta.ts --tier1-only
//   bun run scripts/backfill-adaptive-meta.ts --ai-limit=20
//
// DB mặc định: $APP_DB_PATH hoặc ./app.db (trong container là /app/app.db).
// Tầng 2 AI cần aiRouter + key trong app nên chạy qua action admin
// adaptiveBackfillMeta (requireOwner); CLI nhận --ai-limit để cùng một
// giao diện lệnh nhưng chỉ báo số câu còn thiếu distractor, không tự
// gọi AI ngoài app context. --force mới ghi đè dữ liệu hợp lệ đã có.
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import * as schema from "../server/src/schema";
import { runAdaptiveMetaBackfill } from "../server/src/adaptive/metaBackfill";

const args = new Set(process.argv.slice(2));
const aiLimitArg = process.argv.find((arg) => arg.startsWith("--ai-limit="));
const aiLimit = aiLimitArg ? Number(aiLimitArg.split("=")[1]) : 20;
const tier1Only = args.has("--tier1-only");
const dryRun = args.has("--dry-run");
const force = args.has("--force");
const dbPath = process.env.APP_DB_PATH || "./app.db";

const sqlite = new Database(dbPath);
sqlite.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;");
const db = drizzle(sqlite, { schema });
try {
  const stats = await runAdaptiveMetaBackfill(db, { dryRun, force, aiLimit: 0 });
  console.log(JSON.stringify({
    ...stats,
    aiLimitRequested: tier1Only ? 0 : aiLimit,
    aiNote: tier1Only || aiLimit <= 0
      ? "Chỉ chạy tầng 1."
      : "Tầng 2 AI chạy qua action adaptiveBackfillMeta (requireOwner) để dùng aiRouter/key trong app; CLI không gọi AI trực tiếp.",
  }, null, 2));
} finally {
  sqlite.close();
}
