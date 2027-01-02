import { safeParseJsonV605, recordHandledCatchV605 } from "../runtimeSafetyV605";
import { existsSync, readFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto"; import { join } from "node:path"; import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite"; import * as schema from "../schema"; import { PrivilegedHandlers } from "../privileged";
import { createBlobClient, loadMediaSecret } from "./blobs"; import { ensureLibraryOwnerApprovedMigration } from "../libraryVisibilityMigration";
import { ensureCasioSkillsMigration } from "../casioSkillsService"; import { ensureContractV99Schema } from "../policy/kernelGates";
import { wrapSqliteTurboV60 } from "../systemTurboKernelV60"; import type { Ctx, PrivilegedContract, PrivilegedRequest, PrivilegedResponse, SpaceDbAccessor,
  Viewer, } from "./shim"; export interface StandaloneRuntime { readonly standaloneDir: string; readonly appDbPath: string; readonly blobsDir: string;
  readonly sqlite: Database; readonly db: ReturnType<typeof drizzle<typeof schema>>; readonly blobs: ReturnType<typeof createBlobClient>; close(): void; }
let runtime: StandaloneRuntime | null = null; export function initRuntime(standaloneDir: string): StandaloneRuntime { if (runtime) return runtime;
  const appDbPath = process.env.APP_DB_PATH?.trim() || join(standaloneDir, "app.db");
  const blobsDir = process.env.BLOBS_DIR?.trim() || join(standaloneDir, "blobs"); const sqlite = new Database(appDbPath);
  sqlite.exec("PRAGMA journal_mode=WAL"); sqlite.exec("PRAGMA busy_timeout=5000"); sqlite.exec("PRAGMA foreign_keys=ON");
  sqlite.exec("PRAGMA secure_delete=ON");
  try {
    const hasStudents = Boolean(sqlite.query("SELECT 1 FROM sqlite_master WHERE type='table' AND name='students' LIMIT 1").get());
    const journalPath = join(standaloneDir, "drizzle", "meta", "_journal.json");
    if (!hasStudents && existsSync(journalPath)) {
      sqlite.exec("PRAGMA foreign_keys=OFF");
      sqlite.exec("CREATE TABLE IF NOT EXISTS `__drizzle_migrations` (id INTEGER PRIMARY KEY AUTOINCREMENT, hash text NOT NULL, created_at numeric)");
      const journal = safeParseJsonV605(readFileSync(journalPath, "utf8")) as { entries?: Array<{ tag: string; when: number }> };
      const alterRe = /^ALTER\s+TABLE\s+[`"']?([A-Za-z_][A-Za-z0-9_]*)[`"']?\s+ADD\s+COLUMN\s+[`"']?([A-Za-z_][A-Za-z0-9_]*)[`"']?\b/i;
      for (const ent of journal.entries ?? []) {
        const sqlFile = join(standaloneDir, "drizzle", `${ent.tag}.sql`);
        if (!existsSync(sqlFile)) continue;
        const rawSql = readFileSync(sqlFile, "utf8");
        const h = createHash("sha256").update(rawSql).digest("hex");
        if (sqlite.query("SELECT 1 FROM `__drizzle_migrations` WHERE hash = ? LIMIT 1").get(h)) continue;
        const stmts = rawSql.split("--> statement-breakpoint").flatMap((ch) => ch.split("\n").filter((ln) => !ln.trim().startsWith("--")).join("\n").split(";")).map((x) => x.trim()).filter(Boolean);
        for (const st of stmts) {
          const m = alterRe.exec(st);
          if (m) {
            const cols = sqlite.query(`PRAGMA table_info(\`${m[1]}\`)`).all() as Array<{ name: string }>;
            if (cols.some((c) => c.name === m[2])) continue;
          }
          try { sqlite.exec(st); } catch (e) { if (!(m && e instanceof Error && /duplicate column/i.test(e.message))) { /* keep going on optional legacy table */ } }
        }
        try { sqlite.prepare("INSERT INTO `__drizzle_migrations` (hash, created_at) VALUES (?, ?)").run(h, ent.when); } catch (_errV605) { recordHandledCatchV605(_errV605); }
      }
      sqlite.exec("PRAGMA foreign_keys=ON");
    }
  } catch (_errV605) { recordHandledCatchV605(_errV605); }
  wrapSqliteTurboV60(sqlite); try { ensureContractV99Schema(sqlite as any); } catch (_errV605) { recordHandledCatchV605(_errV605); }
  try { sqlite.exec("ALTER TABLE bank_questions ADD COLUMN audit_count INTEGER NOT NULL DEFAULT 2"); } catch (_errV605) { recordHandledCatchV605(_errV605); }
  try { sqlite.exec("ALTER TABLE library_exams ADD COLUMN showcase_pinned INTEGER NOT NULL DEFAULT 0"); } catch (_errV605) { recordHandledCatchV605(_errV605); }
  try { sqlite.exec("ALTER TABLE teachers ADD COLUMN province TEXT NOT NULL DEFAULT ''"); } catch (_errV605) { recordHandledCatchV605(_errV605); }
  try { sqlite.exec(`
      CREATE TABLE IF NOT EXISTS formula_cards (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug TEXT NOT NULL UNIQUE,
        knowledge_code TEXT NOT NULL,
        grade TEXT NOT NULL,
        tier TEXT NOT NULL,
        source_book TEXT NOT NULL,
        title TEXT NOT NULL,
        formula_tex TEXT NOT NULL,
        tip_tex TEXT NOT NULL,
        quiz_prompt_tex TEXT NOT NULL,
        quiz_options_json TEXT NOT NULL,
        correct_index INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      )
    `); } catch (_errV605) { recordHandledCatchV605(_errV605); }
  try { sqlite.exec(`
      CREATE TABLE IF NOT EXISTS student_formula_mastery (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        card_slug TEXT NOT NULL,
        p_mastery REAL NOT NULL DEFAULT 0.2,
        half_life_days REAL NOT NULL DEFAULT 7,
        last_practiced_at INTEGER,
        streak_correct INTEGER NOT NULL DEFAULT 0,
        streak_wrong INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      )
    `); sqlite.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS student_formula_mastery_student_slug_unique
      ON student_formula_mastery(student_id, card_slug)
    `); } catch (_errV605) { recordHandledCatchV605(_errV605); }
  try { sqlite.exec("ALTER TABLE exam_share_links ADD COLUMN formula_gate_mode TEXT NOT NULL DEFAULT 'recommended'"); } catch (_errV605) { recordHandledCatchV605(_errV605); }
  try { ensureLibraryOwnerApprovedMigration(sqlite, join(standaloneDir, "drizzle")); } catch (_errV605) { recordHandledCatchV605(_errV605); }
  try { ensureCasioSkillsMigration(sqlite, join(standaloneDir, "drizzle")); } catch (_errV605) { recordHandledCatchV605(_errV605); }
  const db = drizzle(sqlite, { schema }); const mediaSecret = loadMediaSecret(standaloneDir);
  if (!process.env.MEDIA_STREAM_SECRET?.trim() && mediaSecret.length >= 16) { process.env.MEDIA_STREAM_SECRET = mediaSecret; }
  const blobs = createBlobClient({ dir: blobsDir, secret: mediaSecret, }); runtime = { standaloneDir, appDbPath, blobsDir, sqlite, db, blobs, close() {
      blobs.close(); sqlite.close(); runtime = null; }, }; return runtime; }
const privilegedByName = new Map(PrivilegedHandlers.entries.map((entry) => [entry.contract.name, entry]),);
async function executePrivileged<C extends PrivilegedContract>(contract: C, args: PrivilegedRequest<C>,): Promise<PrivilegedResponse<C>> {
  const entry = privilegedByName.get(contract.name); if (!entry) { throw new Error(`unknown privileged contract: ${contract.name}`); }
  const parsed = contract.request.safeParse(args); if (!parsed.success) { throw new Error(
      `invalid privileged args for ${contract.name}: ${parsed.error.message}`,); }
  const result = await entry.handler(parsed.data); const checked = contract.response.safeParse(result); if (!checked.success) { throw new Error(
      `invalid privileged response for ${contract.name}: ${checked.error.message}`,); }
  return checked.data as PrivilegedResponse<C>; }
export function makeCtx(rt: StandaloneRuntime, viewer?: Viewer): Ctx { const dbAccessor = (() => rt.db) as unknown as SpaceDbAccessor; return {
    slug: "h-c-to-n-online", invocationId: randomUUID(), spaceDir: rt.standaloneDir, db: dbAccessor, viewer, blobs: rt.blobs,
    executePrivileged: executePrivileged as Ctx["executePrivileged"], agent: { async spawnTask(_message, _options) { console.warn(
          "[agent-stub] spawnTask chua co SMTP — tra { ok: false } (buoc sau).",); return { ok: false, error: "SMTP chua cau hinh (buoc sau)" }; },
      async send(_taskId, _message) { return { ok: false, error: "agent chua co (buoc sau)" }; }, async status(_taskId) {
        return { ok: true, status: "not_found" }; }, }, inference: { async complete(_prompt, _options) { throw new Error(
          "inference.complete khong co san o ban standalone — dung aiComplete() trong actions.ts.",); }, }, tool: { web_search: undefined, weather: undefined,
      finance: undefined, sports: undefined, }, emit: () => {}, invalidateQueries: () => {}, }; }
