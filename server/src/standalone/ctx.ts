// Ctx cho server Bun độc lập — thay Ctx của Space.
//   db                 = drizzle/bun-sqlite trên app.db (bản copy)
//   blobs              = client filesystem local (giữ nguyên key + bố cục)
//   viewer             = session owner (kind:"local", isOwner:true) khi request
//                        có cookie hợp lệ — auth owner thật (Bước 3); không
//                        session thì undefined (khách, isOwner=false). Mọi
//                        check ctx.viewer?.isOwner trong actions.ts được
//                        GIỮ NGUYÊN nên khách chỉ thấy dữ liệu công khai.
//   executePrivileged  = gọi trực tiếp handler trong PrivilegedHandlers
//                        (cùng process), có validate args/response bằng zod.
//   inference.complete = stub ném lỗi (2 chỗ dùng nó trong actions.ts đã
//                        được thay bằng aiComplete() trực tiếp).
//   agent.spawnTask    = stub { ok: false } (SMTP thật làm ở bước sau).
//   tool / emit        = stub (app không dùng).
//   invalidateQueries  = no-op (client đã tự invalidate sau mutation).
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import * as schema from "../schema";
import { PrivilegedHandlers } from "../privileged";
import { createBlobClient, loadMediaSecret } from "./blobs";
import { ensureLibraryOwnerApprovedMigration } from "../libraryVisibilityMigration";
import { ensureCasioSkillsMigration } from "../casioSkillsService";
import { ensureContractV99Schema } from "../policy/kernelGates";
import type {
  Ctx,
  PrivilegedContract,
  PrivilegedRequest,
  PrivilegedResponse,
  SpaceDbAccessor,
  Viewer,
} from "./shim";

export interface StandaloneRuntime {
  readonly standaloneDir: string;
  readonly appDbPath: string;
  readonly blobsDir: string;
  readonly sqlite: Database;
  readonly db: ReturnType<typeof drizzle<typeof schema>>;
  readonly blobs: ReturnType<typeof createBlobClient>;
  close(): void;
}

let runtime: StandaloneRuntime | null = null;

/** Khởi tạo (một lần) DB + blobs cho process server. */
export function initRuntime(standaloneDir: string): StandaloneRuntime {
  if (runtime) return runtime;
  const appDbPath = process.env.APP_DB_PATH?.trim() || join(standaloneDir, "app.db");
  const blobsDir = process.env.BLOBS_DIR?.trim() || join(standaloneDir, "blobs");
  const sqlite = new Database(appDbPath);
  sqlite.exec("PRAGMA journal_mode=WAL");
  // Chờ tối đa 5 giây khi DB đang bận ghi (cron/backup/ghi đồng
  // thời) thay vì lỗi SQLITE_BUSY ngay — bảo vệ ghi sự kiện
  // thích ứng và mọi ghi khác trên cùng app.db.
  sqlite.exec("PRAGMA busy_timeout=5000");
  sqlite.exec("PRAGMA foreign_keys=ON");
  sqlite.exec("PRAGMA secure_delete=ON");
  try { ensureContractV99Schema(sqlite as any); } catch { /* additive v9.9 guard */ }
  try {
    sqlite.exec("ALTER TABLE bank_questions ADD COLUMN audit_count INTEGER NOT NULL DEFAULT 2");
  } catch {
    // Cột audit_count đã tồn tại trên Production app.db
  }
  try {
    sqlite.exec("ALTER TABLE library_exams ADD COLUMN showcase_pinned INTEGER NOT NULL DEFAULT 0");
  } catch {
    // Cột showcase_pinned đã tồn tại
  }
  try {
    sqlite.exec("ALTER TABLE teachers ADD COLUMN province TEXT NOT NULL DEFAULT ''");
  } catch {
    // Cột province đã tồn tại trong bảng teachers
  }
  try {
    sqlite.exec(`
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
    `);
  } catch {
    // Bảng formula_cards đã tồn tại
  }
  try {
    sqlite.exec(`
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
    `);
    sqlite.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS student_formula_mastery_student_slug_unique
      ON student_formula_mastery(student_id, card_slug)
    `);
  } catch {
    // Bảng student_formula_mastery đã tồn tại
  }
  try {
    sqlite.exec("ALTER TABLE exam_share_links ADD COLUMN formula_gate_mode TEXT NOT NULL DEFAULT 'recommended'");
  } catch {
    // Cột formula_gate_mode đã tồn tại trong bảng exam_share_links
  }
  try {
    ensureLibraryOwnerApprovedMigration(sqlite, join(standaloneDir, "drizzle"));
  } catch {
    // Migration additive an toàn cho library_exams.owner_approved
  }
  try {
    ensureCasioSkillsMigration(sqlite, join(standaloneDir, "drizzle"));
  } catch {
    // Migration additive an toàn cho casio_skills & bank_questions.casio_skill_codes
  }
  const db = drizzle(sqlite, { schema });
  const mediaSecret = loadMediaSecret(standaloneDir);
  if (!process.env.MEDIA_STREAM_SECRET?.trim() && mediaSecret.length >= 16) {
    process.env.MEDIA_STREAM_SECRET = mediaSecret;
  }
  const blobs = createBlobClient({
    dir: blobsDir,
    secret: mediaSecret,
  });
  runtime = {
    standaloneDir,
    appDbPath,
    blobsDir,
    sqlite,
    db,
    blobs,
    close() {
      blobs.close();
      sqlite.close();
      runtime = null;
    },
  };
  return runtime;
}

const privilegedByName = new Map(
  PrivilegedHandlers.entries.map((entry) => [entry.contract.name, entry]),
);

/** Gọi trực tiếp handler privileged trong cùng process (có validate zod). */
async function executePrivileged<C extends PrivilegedContract>(
  contract: C,
  args: PrivilegedRequest<C>,
): Promise<PrivilegedResponse<C>> {
  const entry = privilegedByName.get(contract.name);
  if (!entry) {
    throw new Error(`unknown privileged contract: ${contract.name}`);
  }
  const parsed = contract.request.safeParse(args);
  if (!parsed.success) {
    throw new Error(
      `invalid privileged args for ${contract.name}: ${parsed.error.message}`,
    );
  }
  const result = await entry.handler(parsed.data);
  const checked = contract.response.safeParse(result);
  if (!checked.success) {
    throw new Error(
      `invalid privileged response for ${contract.name}: ${checked.error.message}`,
    );
  }
  return checked.data as PrivilegedResponse<C>;
}

/** Dựng một Ctx mới cho mỗi lần gọi action. */
export function makeCtx(rt: StandaloneRuntime, viewer?: Viewer): Ctx {
  const dbAccessor = (() => rt.db) as unknown as SpaceDbAccessor;
  return {
    slug: "h-c-to-n-online",
    invocationId: randomUUID(),
    spaceDir: rt.standaloneDir,
    db: dbAccessor,
    viewer, // session owner (Bước 3) hoặc undefined (khách)
    blobs: rt.blobs,
    executePrivileged: executePrivileged as Ctx["executePrivileged"],
    agent: {
      async spawnTask(_message, _options) {
        console.warn(
          "[agent-stub] spawnTask chua co SMTP — tra { ok: false } (buoc sau).",
        );
        return { ok: false, error: "SMTP chua cau hinh (buoc sau)" };
      },
      async send(_taskId, _message) {
        return { ok: false, error: "agent chua co (buoc sau)" };
      },
      async status(_taskId) {
        return { ok: true, status: "not_found" };
      },
    },
    inference: {
      async complete(_prompt, _options) {
        // 2 chỗ dùng inference.complete đã đổi sang aiComplete() trực tiếp
        // trong actions.ts; nếu chỗ nào còn gọi tới đây thì đó là lỗi code.
        throw new Error(
          "inference.complete khong co san o ban standalone — dung aiComplete() trong actions.ts.",
        );
      },
    },
    tool: {
      web_search: undefined,
      weather: undefined,
      finance: undefined,
      sports: undefined,
    },
    emit: () => {},
    invalidateQueries: () => {},
  };
}
