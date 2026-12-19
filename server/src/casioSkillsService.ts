// Dịch vụ "Bài tập nền bấm máy Casio SGK" (migration 0072) + seed 7 bài nền chuẩn SGK GDPT 2018.
// Đảm bảo migration SQLite hoàn toàn idempotent (PRAGMA table_info + CREATE TABLE IF NOT EXISTS).
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import type { SqliteLike } from "./libraryVisibilityMigration";

export const MIGRATION_0072_TAG = "0072_casio_skills";

export type DefaultCasioSkillSeed = {
  code: string;
  topic: string;
  badge: string;
  title: string;
  promptTex: string;
  steps580Tex: string;
  steps880Tex: string;
  keys580: string[];
  keys880: string[];
  expectedTex: string;
  tipTex: string;
  sortOrder: number;
};

/** 7 Bài tập nền bấm máy cốt lõi chuẩn SGK GDPT 2018 (tách rõ 2 chuyên đề Thống kê mẫu ghép nhóm). */
export const DEFAULT_CASIO_SKILL_SEEDS: ReadonlyArray<DefaultCasioSkillSeed> = [
  {
    code: "tk-trung-binh-phuong-sai",
    topic: "Thống kê 1 · Mẫu số liệu ghép nhóm",
    badge: "MENU 6 · 1-Variable",
    title: "Tính Số trung bình cộng, Phương sai & Độ lệch chuẩn",
    promptTex:
      "Cho bảng tần số ghép nhóm chiều cao (cm) gồm 3 nhóm $[150; 160)$ ($n_1=4$), $[160; 170)$ ($n_2=10$), $[170; 180)$ ($n_3=6$). Tính số trung bình $\\bar{x}$, phương sai $s^2$ và độ lệch chuẩn $s$.",
    steps580Tex:
      "Bước 1 (Bật cột tần số): SHIFT → MENU → ▼ → 3 (Thống kê) → 1 (Mở/On). Bước 2: MENU → 6 → 1 (1-Variable) → nhập giá trị đại diện $c_i = \\dfrac{a_i+b_i}{2}$ ($155, 165, 175$) vào cột $x$ và tần số $n_i$ ($4, 10, 6$) vào cột Freq → AC → OPTN → 2 (1-Variable Calc).",
    steps880Tex:
      "HOME → Statistics → 1-Variable → bấm TOOLS → Tần số bật (Frequency) → Mở (On) → nhập giá trị đại diện $c_i$ vào cột $x$ và tần số $n_i$ vào cột Freq → nhấn EXE xem các số đặc trưng.",
    keys580: ["shift", "menu", "cursor-down", "3", "1", "menu", "6", "1"],
    keys880: ["menu", "6", "1"],
    expectedTex:
      "$\\bar{x} = 166\\text{ cm}$, phương sai $s^2 = \\sigma_x^2 = 49$, độ lệch chuẩn $s = \\sigma_x = 7\\text{ cm}$.",
    tipTex:
      "Nhớ bật cột tần số trước khi nhập! Khi đọc kết quả theo SGK GDPT 2018, chọn dòng $\\sigma_x^2$ và $\\sigma_x$ (chia $n$ — không hiệu chỉnh), tránh nhầm với $s_x$ (chia $n-1$). Giá trị đại diện là $c_i = \\dfrac{a_i + b_i}{2}$.",
    sortOrder: 1,
  },
  {
    code: "tk-tu-phan-vi-mot-ghep-nhom",
    topic: "Thống kê 2 · Mẫu số liệu ghép nhóm",
    badge: "CALC · Công thức nội suy",
    title: "Tính Tứ phân vị $Q_1, Q_2, Q_3$, Khoảng $\\Delta_Q$ & Mốt $M_o$",
    promptTex:
      "Từ bảng ghép nhóm $[150; 160)$ ($n_1=4$), $[160; 170)$ ($n_2=10$), $[170; 180)$ ($n_3=6$) với cỡ mẫu $n=20$. Xác định nhóm chứa $Q_1, Q_2, Q_3$, tính $Q_1, Q_3$, khoảng tứ phân vị $\\Delta_Q = Q_3 - Q_1$ và mốt $M_o$.",
    steps580Tex:
      "Bước 1: Cộng nhanh tần số tích lũy ($4;\\; 14;\\; 20$) để tìm nhóm chứa $Q_k$ thỏa $C < \\dfrac{kn}{4} \\le C + n_m$. Bước 2: Ở chế độ tính thường (MENU → 1), nhập biểu thức $A + \\dfrac{B - C}{D}(E - A)$ rồi bấm CALC nhập $A = u_m$, $B = \\dfrac{kn}{4}$, $C = \\text{tần số tích lũy trước}$, $D = n_m$, $E = u_{m+1}$ để ra kết quả trong 10 giây.",
    steps880Tex:
      "HOME → Calculate → cộng nhanh tần số tích lũy xác định nhóm chứa $Q_k$ → nhập biểu thức $Q_k = u_m + \\dfrac{\\frac{kn}{4} - C}{n_m}(u_{m+1} - u_m)$ (hoặc dùng biến A, B, C, D và CALC) → nhấn EXE nhận ngay $Q_1, Q_2, Q_3$ và lấy $\\Delta_Q = Q_3 - Q_1$.",
    keys580: ["menu", "1", "fraction"],
    keys880: ["menu", "1", "fraction"],
    expectedTex:
      "Nhóm $[160; 170)$ chứa cả $Q_1, Q_2$: $Q_1 = 160 + \\dfrac{5 - 4}{10}\\cdot 10 = 161$; $Q_3 = 170 + \\dfrac{15 - 14}{6}\\cdot 10 = \\dfrac{515}{3} \\approx 171{,}67$; $\\Delta_Q \\approx 10{,}67$; $M_o = 160 + \\dfrac{10 - 4}{(10 - 4) + (10 - 6)}\\cdot 10 = 166$.",
    tipTex:
      "CẢNH BÁO QUAN TRỌNG: Tuyệt đối KHÔNG chép dòng Q1, Med, Q3 trong MENU 6 của máy cho bảng ghép nhóm vì máy tính theo mẫu rời rạc sẽ SAI! Luôn dùng công thức nội suy $Q_k = u_m + \\dfrac{\\frac{kn}{4} - C}{n_m}(u_{m+1} - u_m)$ kết hợp phím CALC.",
    sortOrder: 2,
  },
  {
    code: "he-phuong-trinh-menu-9",
    topic: "Đại số · Phương trình & Hệ PT",
    badge: "MENU 9 · Equation",
    title: "Giải nhanh hệ phương trình bậc nhất 2–3 ẩn",
    promptTex:
      "Giải hệ phương trình $\\begin{cases} 2x + 3y = 7 \\\\ x - y = 1 \\end{cases}$ và kiểm tra nghiệm $(x; y)$.",
    steps580Tex: "MENU → 9 → 1 → 2 → nhập lần lượt $2, 3, 7, 1, -1, 1$ → nhấn =",
    steps880Tex: "HOME → Equation → Hệ PT 2 ẩn → nhập hệ số $2, 3, 7, 1, -1, 1$ → nhấn EXE",
    keys580: ["menu", "9", "1", "2"],
    keys880: ["menu", "9", "1", "2"],
    expectedTex: "$x = 2,\\; y = 1$",
    tipTex: "Trong phòng thi trắc nghiệm, dùng MENU 9 giúp tránh nhầm dấu khi cộng đại số hoặc tìm hệ số đa thức.",
    sortOrder: 3,
  },
  {
    code: "table-gtln-gtnn-menu-8",
    topic: "Giải tích · Bảng giá trị Table",
    badge: "MENU 8 · Table",
    title: "Quét bảng Table tìm GTLN – GTNN của hàm số trên đoạn",
    promptTex:
      "Tìm giá trị lớn nhất và nhỏ nhất của hàm số $f(x) = x^3 - 3x + 1$ trên đoạn $[-2; 2]$ bằng bảng giá trị Table.",
    steps580Tex: "MENU → 8 → nhập $x^3 - 3x + 1$ → = → Start $= -2$, End $= 2$, Step $= 0{,}5$ → =",
    steps880Tex: "HOME → Table → nhập $f(x) = x^3 - 3x + 1$ → đặt miền $[-2; 2]$, bước $0{,}5$ → EXE",
    keys580: ["menu", "8", "input-x", "power", "3", "subtract", "3", "input-x", "add", "1", "equals"],
    keys880: ["menu", "8", "input-x", "power", "3", "subtract", "3", "input-x", "add", "1", "equals"],
    expectedTex:
      "$\\max_{[-2;2]} f(x) = 3$ (tại $x=-1$ hoặc $x=2$), $\\min_{[-2;2]} f(x) = -1$ (tại $x=1$ hoặc $x=-2$).",
    tipTex:
      "Mẹo chia bước nhảy: đặt $\\text{Step} = \\dfrac{\\text{End} - \\text{Start}}{20}$ để quét mượt toàn đoạn mà không tràn bộ nhớ bảng.",
    sortOrder: 4,
  },
  {
    code: "can-dao-ham-tich-phan",
    topic: "Giải tích · Căn thức, Đạo hàm & Tích phân",
    badge: "Tính biểu thức & Kiểm chứng",
    title: "Tính & kiểm chứng biểu thức Căn thức, Đạo hàm và Tích phân",
    promptTex:
      "Tính chính xác giá trị biểu thức $A = \\sqrt{3^2 + 4^2} + \\dfrac{15}{3}$ và đổi dạng phân số/thập phân bằng phím $S\\Leftrightarrow D$.",
    steps580Tex: "Bấm √ → 3 → x² → + → 4 → x² → → → + → a/b → 15 → ↓ → 3 → =",
    steps880Tex: "Bấm √ → 3 → x² → + → 4 → x² → → → + → phân số → 15 / 3 → EXE",
    keys580: ["sqrt", "3", "square", "add", "4", "square", "cursor-right", "add", "fraction", "1", "5", "cursor-down", "3", "equals"],
    keys880: ["sqrt", "3", "square", "add", "4", "square", "cursor-right", "add", "fraction", "1", "5", "cursor-down", "3", "equals"],
    expectedTex: "$A = 5 + 5 = 10$",
    tipTex:
      "Dùng phím $S\\Leftrightarrow D$ (580) hoặc FORMAT (880) để chuyển nhanh dạng căn thức/phân số sang thập phân; kiểm tra nguyên hàm bằng cách lấy đạo hàm tại $x = 2{,}1$ trừ hàm ban đầu.",
    sortOrder: 5,
  },
  {
    code: "vecto-oxyz-tich-co-huong",
    topic: "Hình học Oxyz · Vectơ",
    badge: "MENU 5 · Vector",
    title: "Tính tích có hướng Vectơ Oxyz tìm vectơ pháp tuyến",
    promptTex:
      "Cho hai vectơ $\\vec{a} = (1; 2; -1)$ và $\\vec{b} = (2; -1; 3)$. Dùng chế độ Vectơ (MENU 5) tính tích có hướng $[\\vec{a}, \\vec{b}]$.",
    steps580Tex:
      "MENU → 5 → 1 (Tạo VctA) → 3 (không gian 3 chiều) → nhập $(1; 2; -1)$ → OPTN → 1 → 2 (Tạo VctB) → nhập $(2; -1; 3)$ → AC → OPTN → 3 (VctA) → × → OPTN → 4 (VctB) → =",
    steps880Tex:
      "HOME → Vector → Define VctA (3D) & VctB (3D) → bấm TOOLS → Cross Product để tính tích có hướng → EXE.",
    keys580: ["menu", "5", "1", "3"],
    keys880: ["menu", "5", "1", "3"],
    expectedTex: "$[\\vec{a}, \\vec{b}] = (5; -5; -5)$",
    tipTex:
      "Kiểm tra nhanh vectơ pháp tuyến mặt phẳng $(ABC)$ bằng tích có hướng $[\\overrightarrow{AB}, \\overrightarrow{AC}]$ và tính khoảng cách/thể tích khối chóp bằng tích hỗn tạp.",
    sortOrder: 6,
  },
  {
    code: "mu-logarit-calc",
    topic: "Đại số · Mũ – Logarit",
    badge: "log□ · ln · CALC",
    title: "Rút gọn & tính giá trị biểu thức Mũ – Logarit bằng phím CALC",
    promptTex: "Tính nhanh giá trị $P = \\log_2 8 + \\log_3 81$ và rút gọn dạng chuẩn.",
    steps580Tex: "Bấm $\\log_\\square\\square$ → 2 → → → 8 → → → + → $\\log_\\square\\square$ → 3 → → → 81 → =",
    steps880Tex: "Bấm $\\log_\\square\\square$ → 2 → → → 8 → → → + → $\\log_\\square\\square$ → 3 → → → 81 → EXE",
    keys580: ["logn", "2", "cursor-right", "8", "cursor-right", "add", "logn", "3", "cursor-right", "8", "1", "equals"],
    keys880: ["logn", "2", "cursor-right", "8", "cursor-right", "add", "logn", "3", "cursor-right", "8", "1", "equals"],
    expectedTex: "$P = 3 + 4 = 7$",
    tipTex:
      "Với câu rút gọn biểu thức chứa ẩn $a, b > 0$, bấm CALC gán số thử (vd $a = 2{,}3,\\; b = 3{,}7$) cho đề bài rồi trừ từng đáp án A, B, C, D — đáp án cho kết quả $0$ là đúng.",
    sortOrder: 7,
  },
];

export function normalizeCasioSkillCode(raw: string): string {
  return String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function parseCasioSkillCodes(raw: string | ReadonlyArray<string> | null | undefined): string[] {
  if (!raw) return [];
  let list: unknown[];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (!Array.isArray(parsed)) return [];
      list = parsed;
    } catch {
      return [];
    }
  } else {
    return [];
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    if (typeof item !== "string") continue;
    const clean = normalizeCasioSkillCode(item);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export function serializeCasioSkillCodes(codes: ReadonlyArray<string>): string {
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of codes) {
    const norm = normalizeCasioSkillCode(item);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      clean.push(norm);
    }
  }
  return JSON.stringify(clean.slice(0, 20));
}

function tableExists(sqlite: SqliteLike, tableName: string): boolean {
  const row = sqlite
    .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1")
    .get(tableName) as { name?: string } | null;
  return Boolean(row?.name);
}

function recordMigration0072IfNeeded(sqlite: SqliteLike, drizzleDir: string): boolean {
  if (!tableExists(sqlite, "__drizzle_migrations")) return false;
  const sqlPath = join(drizzleDir, `${MIGRATION_0072_TAG}.sql`);
  const journalPath = join(drizzleDir, "meta", "_journal.json");
  if (!existsSync(sqlPath) || !existsSync(journalPath)) return false;
  const sqlText = readFileSync(sqlPath, "utf8");
  const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
    entries?: Array<{ tag?: string; when?: number }>;
  };
  const entry = journal.entries?.find((e) => e.tag === MIGRATION_0072_TAG);
  if (!entry || typeof entry.when !== "number") return false;
  const hash = createHash("sha256").update(sqlText).digest("hex");
  const existing = sqlite
    .query("SELECT hash FROM `__drizzle_migrations` WHERE hash = ? LIMIT 1")
    .get(hash) as { hash?: string } | null;
  if (existing?.hash) return false;
  sqlite
    .prepare("INSERT INTO `__drizzle_migrations` (hash, created_at) VALUES (?, ?)")
    .run(hash, entry.when);
  return true;
}

/**
 * Migration idempotent lúc khởi động server cho bảng `casio_skills` và cột `bank_questions.casio_skill_codes`.
 * An toàn 100% với production SQLite: kiểm tra PRAGMA table_info trước khi ALTER TABLE, chỉ seed khi bảng trống.
 */
export function ensureCasioSkillsMigration(sqlite: SqliteLike, drizzleDir?: string): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS \`casio_skills\` (
      \`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
      \`code\` text NOT NULL UNIQUE,
      \`topic\` text DEFAULT '' NOT NULL,
      \`badge\` text DEFAULT '' NOT NULL,
      \`title\` text NOT NULL,
      \`anchor_question_id\` integer,
      \`prompt_tex\` text DEFAULT '' NOT NULL,
      \`steps_580_tex\` text DEFAULT '' NOT NULL,
      \`steps_880_tex\` text DEFAULT '' NOT NULL,
      \`keys_580_json\` text DEFAULT '[]' NOT NULL,
      \`keys_880_json\` text DEFAULT '[]' NOT NULL,
      \`expected_tex\` text DEFAULT '' NOT NULL,
      \`tip_tex\` text DEFAULT '' NOT NULL,
      \`video_id\` integer,
      \`show_on_storefront\` integer DEFAULT 0 NOT NULL,
      \`sort_order\` integer DEFAULT 0 NOT NULL,
      \`created_by_teacher_id\` integer,
      \`updated_at\` integer NOT NULL
    )
  `);
  sqlite.exec(
    "CREATE INDEX IF NOT EXISTS `casio_skills_storefront_idx` ON `casio_skills` (`show_on_storefront`, `sort_order`)",
  );

  if (tableExists(sqlite, "bank_questions")) {
    const cols = sqlite.query("PRAGMA table_info(`bank_questions`)").all() as Array<{ name?: string }>;
    if (!cols.some((c) => c.name === "casio_skill_codes")) {
      try {
        sqlite.exec("ALTER TABLE `bank_questions` ADD COLUMN `casio_skill_codes` text DEFAULT '[]' NOT NULL");
      } catch (err) {
        if (!(err instanceof Error && /duplicate column name/i.test(err.message))) {
          throw err;
        }
      }
    }
  }

  // Chỉ seed 7 Bài tập nền SGK cốt lõi khi bảng casio_skills đang hoàn toàn trống
  const rowCount = sqlite.query("SELECT COUNT(*) AS c FROM `casio_skills`").get() as { c?: number } | null;
  if ((rowCount?.c ?? 0) === 0) {
    const now = Date.now();
    const stmt = sqlite.prepare(`
      INSERT OR IGNORE INTO \`casio_skills\` (
        code, topic, badge, title, anchor_question_id, prompt_tex,
        steps_580_tex, steps_880_tex, keys_580_json, keys_880_json,
        expected_tex, tip_tex, video_id, show_on_storefront, sort_order,
        created_by_teacher_id, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const s of DEFAULT_CASIO_SKILL_SEEDS) {
      stmt.run(
        s.code,
        s.topic,
        s.badge,
        s.title,
        null,
        s.promptTex,
        s.steps580Tex,
        s.steps880Tex,
        JSON.stringify(s.keys580),
        JSON.stringify(s.keys880),
        s.expectedTex,
        s.tipTex,
        null,
        1,
        s.sortOrder,
        0,
        now,
      );
    }
  }

  if (drizzleDir) {
    recordMigration0072IfNeeded(sqlite, drizzleDir);
  }
}

const initializedCasioSkillDbs = new WeakSet<object>();

/**
 * Đảm bảo bảng casio_skills, cột bank_questions.casio_skill_codes và 7 seed SGK tồn tại
 * trên mọi instance Drizzle DB (kể cả unit test in-memory).
 */
export function ensureCasioSkillsSchema(db: unknown): void {
  if (!db || typeof db !== "object") return;
  if (initializedCasioSkillDbs.has(db)) return;
  initializedCasioSkillDbs.add(db);
  const d = db as {
    run?: (q: ReturnType<typeof sql>) => unknown;
    all?: <T = Record<string, unknown>>(q: ReturnType<typeof sql>) => T[];
    $client?: SqliteLike;
  };
  if (d.$client && typeof d.$client.exec === "function" && typeof d.$client.query === "function") {
    try {
      ensureCasioSkillsMigration(d.$client);
      return;
    } catch {
      // Fallback sang drizzle run bên dưới
    }
  }
  if (typeof d.run !== "function" || typeof d.all !== "function") return;
  try {
    d.run(sql`
      CREATE TABLE IF NOT EXISTS casio_skills (
        id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
        code TEXT NOT NULL UNIQUE,
        topic TEXT NOT NULL DEFAULT '',
        badge TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL,
        anchor_question_id INTEGER,
        prompt_tex TEXT NOT NULL DEFAULT '',
        steps_580_tex TEXT NOT NULL DEFAULT '',
        steps_880_tex TEXT NOT NULL DEFAULT '',
        keys_580_json TEXT NOT NULL DEFAULT '[]',
        keys_880_json TEXT NOT NULL DEFAULT '[]',
        expected_tex TEXT NOT NULL DEFAULT '',
        tip_tex TEXT NOT NULL DEFAULT '',
        video_id INTEGER,
        show_on_storefront INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_by_teacher_id INTEGER,
        updated_at INTEGER NOT NULL
      )
    `);
    const cols = d.all<{ name?: string }>(sql`PRAGMA table_info(bank_questions)`) ?? [];
    if (cols.length > 0 && !cols.some((c) => c.name === "casio_skill_codes")) {
      try {
        d.run(sql`ALTER TABLE bank_questions ADD COLUMN casio_skill_codes TEXT NOT NULL DEFAULT '[]'`);
      } catch {
        // ignore duplicate column
      }
    }
    const cntRows = d.all<{ c?: number }>(sql`SELECT COUNT(*) AS c FROM casio_skills`) ?? [];
    if ((cntRows[0]?.c ?? 0) === 0) {
      const now = Date.now();
      for (const s of DEFAULT_CASIO_SKILL_SEEDS) {
        d.run(sql`
          INSERT OR IGNORE INTO casio_skills (
            code, topic, badge, title, anchor_question_id, prompt_tex,
            steps_580_tex, steps_880_tex, keys_580_json, keys_880_json,
            expected_tex, tip_tex, video_id, show_on_storefront, sort_order,
            created_by_teacher_id, updated_at
          ) VALUES (
            ${s.code}, ${s.topic}, ${s.badge}, ${s.title}, ${null}, ${s.promptTex},
            ${s.steps580Tex}, ${s.steps880Tex}, ${JSON.stringify(s.keys580)}, ${JSON.stringify(s.keys880)},
            ${s.expectedTex}, ${s.tipTex}, ${null}, ${1}, ${s.sortOrder}, ${0}, ${now}
          )
        `);
      }
    }
  } catch {
    // Migration additive an toàn
  }
}
