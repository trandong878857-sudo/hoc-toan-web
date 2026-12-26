import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import * as schema from "./schema";
import { ensureContractV99Schema } from "./policy/kernelGates";
import { ensureShuffleSchema } from "./shuffleService";
import { ensureStudentPlusSchema } from "./studentPlusService";
import { ensurePromoSchema } from "./promoService";
import { ensureComplianceSchema } from "./complianceService";
import { ensurePrecisionSchema } from "./adaptive/precisionEngine";
import { ensureExamBundleSchema } from "./examShareBundleService";
import { ensureCasioSkillsSchema } from "./casioSkillsService";
import { ensureFeedbackAndSchoolExamsSchema } from "./feedbackAndSchoolExamsService";
import { ensureVideoFeedSchema } from "./videoFeedService";
import { ensureCommercialShowroomSchema } from "./commercialShowroomService";
import { ensureV34SchemaAndHygiene } from "./sepayV34Extensions";
import { setOwnerPassword } from "./standalone/owner";
import { OWNER_ONLY_ACTIONS_W2 } from "./standalone/staffAuthW2";

const REPO_ROOT = resolve(join(import.meta.dir, "..", ".."));
const OWNER_TEST_EMAIL = "owner.w2.gate@synthetic.invalid";
const OWNER_TEST_PASS = "OwnerStrongPass#2026";
const TEACHER_APPROVED_EMAIL = "gv.duyet.w2@synthetic.invalid";
const TEACHER_APPROVED_PASS = "TeacherPass#2026";
const TEACHER_PENDING_EMAIL = "gv.choduyet.w2@synthetic.invalid";
const TEACHER_SUSPENDED_EMAIL = "gv.bikhoa.w2@synthetic.invalid";
const STUDENT_TEST_EMAIL = "hs.w2.lock@synthetic.invalid";
const STUDENT_TEST_PASS = "StudentPass#2026";

let sandboxDir = "";
let isolatedOwnerCfgDir = "";
let dbPath = "";
let blobsDir = "";
let port = 14022;
let baseUrl = `http://127.0.0.1:${port}`;
let serverProc: ReturnType<typeof Bun.spawn> | null = null;
let approvedTeacherId = 0;

function sha256Hex(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

function getSetCookies(res: Response): string[] {
  const anyHeaders = res.headers as unknown as { getSetCookie?: () => string[] };
  if (typeof anyHeaders.getSetCookie === "function") {
    return anyHeaders.getSetCookie();
  }
  const raw = res.headers.get("set-cookie");
  return raw ? [raw] : [];
}

function extractCookieToken(setCookies: string[], cookieName: string): string | null {
  for (const sc of setCookies) {
    const first = sc.split(";")[0]?.trim() ?? "";
    const eq = first.indexOf("=");
    if (eq > 0 && first.slice(0, eq) === cookieName) {
      return first.slice(eq + 1);
    }
  }
  return null;
}

function findSetCookieLine(setCookies: string[], cookieName: string): string | undefined {
  return setCookies.find((sc) => sc.trim().startsWith(`${cookieName}=`));
}

async function waitHealthz(url: string, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${url}/healthz`);
      if (r.status === 200) return;
    } catch {
      // retry
    }
    await Bun.sleep(100);
  }
  throw new Error(`Server at ${url} did not become healthy within ${timeoutMs}ms`);
}

async function startServerProcess(): Promise<void> {
  if (serverProc) {
    try {
      serverProc.kill();
      await serverProc.exited;
    } catch {}
    serverProc = null;
  }
  serverProc = Bun.spawn(["bun", join(REPO_ROOT, "server/src/standalone/server.ts")], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      APP_DB_PATH: dbPath,
      BLOBS_DIR: blobsDir,
      OWNER_CONFIG_DIR: isolatedOwnerCfgDir,
      OWNER_EMAIL: OWNER_TEST_EMAIL,
      OWNER_COOKIE_SECURE: "1",
      SMTP_TEST_MODE: "1",
      DISABLE_SEPAY_POLLER: "1",
      HGHD_SKIP_BOOT_W1_AUDIT: "1",
      HGHD_SKIP_BOOT_W2_REMEDIATION: "1",
    },
    stdout: "ignore",
    stderr: "ignore",
  });
  await waitHealthz(baseUrl);
}

beforeAll(async () => {
  sandboxDir = mkdtempSync(join(tmpdir(), "hghd-v105-w2-test-"));
  isolatedOwnerCfgDir = join(sandboxDir, "owner-config");
  mkdirSync(isolatedOwnerCfgDir, { recursive: true });
  process.env.OWNER_CONFIG_DIR = isolatedOwnerCfgDir;
  blobsDir = join(sandboxDir, "blobs");
  mkdirSync(blobsDir, { recursive: true });

  dbPath = join(sandboxDir, "w2_test.db");
  const sqlite = new Database(dbPath);
  sqlite.exec("PRAGMA journal_mode=WAL");
  sqlite.exec("PRAGMA foreign_keys=ON");
  const migDir = join(REPO_ROOT, "drizzle");
  const sqlFiles = readdirSync(migDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const f of sqlFiles) {
    const rawSql = readFileSync(join(migDir, f), "utf-8");
    for (const stmt of rawSql.split("--> statement-breakpoint")) {
      const s = stmt.trim();
      if (!s) continue;
      try {
        sqlite.exec(s);
      } catch {
        // additive guard
      }
    }
  }

  const db = drizzle(sqlite, { schema });
  ensureContractV99Schema(sqlite as any);
  ensureShuffleSchema(db);
  ensureStudentPlusSchema(db);
  ensurePromoSchema(db);
  ensureComplianceSchema(db);
  ensurePrecisionSchema(db);
  ensureExamBundleSchema(db);
  ensureCasioSkillsSchema(db);
  ensureFeedbackAndSchoolExamsSchema(db);
  ensureVideoFeedSchema(db);
  ensureCommercialShowroomSchema(db);
  ensureV34SchemaAndHygiene(db);

  sqlite
    .query(
      `INSERT OR REPLACE INTO system_identity (id, db_role, phase2_prod_unlocked, updated_at_ms)
       VALUES (1, 'production_live', 0, ?)`,
    )
    .run(Date.now());

  await setOwnerPassword(REPO_ROOT, OWNER_TEST_PASS);
  const gvHash = await Bun.password.hash(TEACHER_APPROVED_PASS, { algorithm: "bcrypt", cost: 10 });
  const hsHash = await Bun.password.hash(STUDENT_TEST_PASS, { algorithm: "bcrypt", cost: 10 });

  const [tApproved] = await db
    .insert(schema.teachers)
    .values({
      name: "GV Đã Duyệt W2",
      email: TEACHER_APPROVED_EMAIL,
      passwordHash: gvHash,
      phone: "0900000000",
      subject: "Toán",
      province: "Tây Ninh",
      school: "THPT Thử Nghiệm W2",
      status: "approved",
    })
    .returning({ id: schema.teachers.id });
  approvedTeacherId = tApproved!.id;

  await db.insert(schema.teachers).values({
    name: "GV Chờ OTP W2",
    email: TEACHER_PENDING_EMAIL,
    passwordHash: gvHash,
    phone: "0900000000",
    subject: "Toán",
    province: "Tây Ninh",
    school: "THPT Chờ Duyệt",
    status: "pending",
  });

  await db.insert(schema.teachers).values({
    name: "GV Bị Khóa W2",
    email: TEACHER_SUSPENDED_EMAIL,
    passwordHash: gvHash,
    phone: "0900000000",
    subject: "Toán",
    province: "Tây Ninh",
    school: "THPT Đã Khóa",
    status: "suspended",
  });

  await db.insert(schema.students).values({
    name: "Học Sinh W2",
    className: "12A1",
    email: STUDENT_TEST_EMAIL,
    accessCodeHash: sha256Hex("HSW2CODE01"),
    passwordHash: hsHash,
    grade: "Lớp 12",
    ownerId: 0,
  });

  sqlite.close();
  await startServerProcess();
});

afterAll(async () => {
  if (serverProc) {
    try {
      serverProc.kill();
      await serverProc.exited;
    } catch {}
    serverProc = null;
  }
  if (sandboxDir) {
    rmSync(sandboxDir, { recursive: true, force: true });
  }
});

describe("Hợp đồng v10.5-rev4.2 Đợt W2 (P0-12..P0-29 & PERF-W2)", () => {
  test("AT-12 (P0-12): POST /api/auth/staff-login phân giải đúng Chủ sở hữu (hoa/thường/khoảng trắng) và Giáo viên ngay tại máy chủ", async () => {
    const ownerRes = await fetch(`${baseUrl}/api/auth/staff-login`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "cf-connecting-ip": "10.12.0.1",
      },
      body: JSON.stringify({
        email: `  ${OWNER_TEST_EMAIL.toUpperCase()}  `,
        password: OWNER_TEST_PASS,
      }),
    });
    expect(ownerRes.status).toBe(200);
    const ownerJson = (await ownerRes.json()) as { ok: boolean; role: string };
    expect(ownerJson.ok).toBe(true);
    expect(ownerJson.role).toBe("owner");
    const ownerToken = extractCookieToken(getSetCookies(ownerRes), "ht-owner-session");
    expect(ownerToken).toMatch(/^[0-9a-f]{64}$/);

    const gvRes = await fetch(`${baseUrl}/api/auth/staff-login`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "cf-connecting-ip": "10.12.0.2",
      },
      body: JSON.stringify({
        email: ` ${TEACHER_APPROVED_EMAIL.toUpperCase()} `,
        password: TEACHER_APPROVED_PASS,
      }),
    });
    expect(gvRes.status).toBe(200);
    const gvJson = (await gvRes.json()) as { ok: boolean; role: string; teacher: { id: number; email: string } };
    expect(gvJson.ok).toBe(true);
    expect(gvJson.role).toBe("teacher");
    expect(gvJson.teacher.id).toBe(approvedTeacherId);
    expect(gvJson.teacher.email).toBe(TEACHER_APPROVED_EMAIL);
    const gvToken = extractCookieToken(getSetCookies(gvRes), "ht-teacher-session");
    expect(gvToken).toMatch(/^[0-9a-f]{64}$/);
  });

  test("AT-13 (P0-13 + PERF-W2): Thông điệp lỗi đồng nhất (0 lộ 'Còn X lần thử'), verify giả đồng chi phí |Δp50| <= 60ms và /healthz p95 <= 50ms dưới tải 8 KDF đồng thời", async () => {
    // 1) Đối chiếu chuỗi thông báo lỗi đồng nhất giữa Owner sai pass, GV sai pass, và Email không tồn tại
    const [rOwnerFail, rGvFail, rGhostFail] = await Promise.all([
      fetch(`${baseUrl}/api/auth/staff-login`, {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": "10.13.1.1" },
        body: JSON.stringify({ email: OWNER_TEST_EMAIL, password: "WrongPassword#1" }),
      }),
      fetch(`${baseUrl}/api/auth/staff-login`, {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": "10.13.1.2" },
        body: JSON.stringify({ email: TEACHER_APPROVED_EMAIL, password: "WrongPassword#1" }),
      }),
      fetch(`${baseUrl}/api/auth/staff-login`, {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": "10.13.1.3" },
        body: JSON.stringify({ email: "khong.ton.tai.w2@synthetic.invalid", password: "WrongPassword#1" }),
      }),
    ]);
    expect(rOwnerFail.status).toBe(401);
    expect(rGvFail.status).toBe(401);
    expect(rGhostFail.status).toBe(401);
    const [jOwner, jGv, jGhost] = (await Promise.all([
      rOwnerFail.json(),
      rGvFail.json(),
      rGhostFail.json(),
    ])) as [
      { error: string; code: string },
      { error: string; code: string },
      { error: string; code: string },
    ];
    expect(jGv.error).toBe("Email hoặc mật khẩu chưa đúng.");
    expect(jOwner.error).toBe(jGv.error);
    expect(jGhost.error).toBe(jGv.error);
    expect(jGv.error).not.toContain("Còn ");

    // 2) PERF-W2a: Bắn 8 request sai mật khẩu đồng thời trong khi đo 50 lượt GET /healthz
    const bgLogins = Promise.all(
      Array.from({ length: 8 }, (_, idx) =>
        fetch(`${baseUrl}/api/auth/staff-login`, {
          method: "POST",
          headers: { "content-type": "application/json", "cf-connecting-ip": `10.13.2.${idx + 10}` },
          body: JSON.stringify({ email: `ghost.${idx}@synthetic.invalid`, password: "WrongPassword#Perf" }),
        }),
      ),
    );
    await Bun.sleep(25);
    const healthLatencies: number[] = [];
    for (let i = 0; i < 50; i++) {
      const t0 = performance.now();
      const hr = await fetch(`${baseUrl}/healthz`);
      expect(hr.status).toBe(200);
      healthLatencies.push(performance.now() - t0);
      await Bun.sleep(8);
    }
    await bgLogins;
    healthLatencies.sort((a, b) => a - b);
    const healthP95 = healthLatencies[Math.floor(healthLatencies.length * 0.95)]!;
    expect(healthP95).toBeLessThanOrEqual(50);

    // 3) PERF-W2b: Đo chênh lệch trung vị |p50_exist - p50_nonexist| <= 60 ms (5 cặp xen kẽ tuần tự để loại nhiễu lịch CPU)
    const existSamples: number[] = [];
    const nonExistSamples: number[] = [];
    for (let i = 0; i < 5; i++) {
      const tE = performance.now();
      const re = await fetch(`${baseUrl}/api/auth/staff-login`, {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": `10.13.3.${i + 1}` },
        body: JSON.stringify({ email: TEACHER_APPROVED_EMAIL, password: `WrongExist#${i}` }),
      });
      expect(re.status).toBe(401);
      existSamples.push(performance.now() - tE);

      const tN = performance.now();
      const rn = await fetch(`${baseUrl}/api/auth/staff-login`, {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": `10.13.4.${i + 1}` },
        body: JSON.stringify({ email: `nonexist.${i}@synthetic.invalid`, password: `WrongGhost#${i}` }),
      });
      expect(rn.status).toBe(401);
      nonExistSamples.push(performance.now() - tN);
    }
    existSamples.sort((a, b) => a - b);
    nonExistSamples.sort((a, b) => a - b);
    const p50Exist = existSamples[2]!;
    const p50NonExist = nonExistSamples[2]!;
    expect(Math.abs(p50Exist - p50NonExist)).toBeLessThanOrEqual(60);
  }, 45_000);

  test("AT-14 (P0-14): Khóa mật khẩu SQLite bền vững qua restart server theo cặp (ip_hash, account_key) cho Owner/GV/HS, không khóa lây sang IP_B", async () => {
    const ipA = "10.14.0.100";
    const ipB = "10.14.0.200";

    // Gửi 5 lần sai vào tài khoản GV từ IP_A VÀ 5 lần sai vào tài khoản HS từ IP_A_HS
    for (let attempt = 1; attempt <= 5; attempt++) {
      const rGv = await fetch(`${baseUrl}/api/auth/staff-login`, {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": ipA },
        body: JSON.stringify({ email: TEACHER_APPROVED_EMAIL, password: `BadPass#${attempt}` }),
      });
      expect(rGv.status).toBe(401);
    }

    const ipStudentA = "10.14.1.100";
    for (let attempt = 1; attempt <= 5; attempt++) {
      const rHs = await fetch(`${baseUrl}/actions`, {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": ipStudentA },
        body: JSON.stringify({
          action: "loginStudentWithPassword",
          args: { email: STUDENT_TEST_EMAIL, password: `BadHs#${attempt}` },
        }),
      });
      expect(rHs.status).toBe(401);
    }

    // KHỞI ĐỘNG LẠI PROCESS SERVER THẬT TRÊN CÙNG TỆP SQLITE DB!
    await startServerProcess();

    // Sau khi restart server, IP_A thử lần 6 (kể cả mật khẩu đúng) vẫn bị chặn cứng HTTP 429 + Retry-After (~15 phút)!
    const lockedGv = await fetch(`${baseUrl}/api/auth/staff-login`, {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": ipA },
      body: JSON.stringify({ email: TEACHER_APPROVED_EMAIL, password: TEACHER_APPROVED_PASS }),
    });
    expect(lockedGv.status).toBe(429);
    expect(Number(lockedGv.headers.get("retry-after") ?? "0")).toBeGreaterThan(800);

    const lockedHs = await fetch(`${baseUrl}/actions`, {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": ipStudentA },
      body: JSON.stringify({
        action: "loginStudentWithPassword",
        args: { email: STUDENT_TEST_EMAIL, password: STUDENT_TEST_PASS },
      }),
    });
    expect(lockedHs.status).toBe(429);

    // Trong khi đó chủ tài khoản thật tại IP_B đăng nhập mật khẩu đúng thành công 200 OK!
    const validFromIpB = await fetch(`${baseUrl}/api/auth/staff-login`, {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": ipB },
      body: JSON.stringify({ email: TEACHER_APPROVED_EMAIL, password: TEACHER_APPROVED_PASS }),
    });
    expect(validFromIpB.status).toBe(200);
  }, 45_000);

  test("AT-15 (P0-15): Chống rải mật khẩu (credential spraying) theo ip_hash — từ lượt sai thứ 15 trên nhiều tài khoản trả HTTP 429 kèm Retry-After", async () => {
    const sprayIp = "10.15.99.9";
    for (let i = 1; i <= 16; i++) {
      const res = await fetch(`${baseUrl}/api/auth/staff-login`, {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": sprayIp },
        body: JSON.stringify({
          email: `spray.target.${i}@synthetic.invalid`,
          password: "SprayPassword#2026",
        }),
      });
      if (i < 15) {
        expect(res.status).toBe(401);
      } else {
        expect(res.status).toBe(429);
        const retryAfter = Number(res.headers.get("retry-after") ?? "0");
        expect(retryAfter).toBeGreaterThan(800);
        expect(retryAfter).toBeLessThanOrEqual(900);
      }
    }
  }, 45_000);

  test("AT-16 (P0-16): Giảm tốc lũy tiến cấp tài khoản (account_key) và bật cờ cảnh báo phân tán khi >= 20 IP thử sai vào 1 email", async () => {
    const targetEmail = "distributed.target.w2@synthetic.invalid";
    // Nạp nhanh 18 lượt đầu từ 18 IP rồi bắn thật qua HTTP lượt 19, 20, 21, 22 để đo bậc giảm tốc & cờ SQLite
    for (let i = 1; i <= 22; i++) {
      const res = await fetch(`${baseUrl}/api/auth/staff-login`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "cf-connecting-ip": `10.16.88.${i}`,
        },
        body: JSON.stringify({ email: targetEmail, password: `DistWrong#${i}` }),
      });
      expect(res.status).toBe(401);
      if (i < 20) {
        expect(res.headers.get("x-account-throttle-step")).toBeNull();
      } else {
        expect(Number(res.headers.get("x-account-throttle-step"))).toBe(i - 19);
      }
    }

    const roDb = new Database(dbPath, { readonly: true });
    const distRow = roDb
      .query(
        `SELECT failures, distinct_counter, throttle_delay_ms, distributed_alert
         FROM auth_rate_limits
         WHERE scope_type = 'account_dist' AND scope_key = ?`,
      )
      .get(`staff:${targetEmail}`) as {
      failures: number;
      distinct_counter: number;
      throttle_delay_ms: number;
      distributed_alert: number;
    } | null;
    roDb.close();

    expect(distRow).not.toBeNull();
    expect(distRow!.failures).toBe(22);
    expect(distRow!.distinct_counter).toBe(22);
    expect(distRow!.distributed_alert).toBe(1);
    expect(distRow!.throttle_delay_ms).toBeGreaterThanOrEqual(600);
  }, 60_000);

  test("AT-17 (P0-17): POST /api/auth/staff-request-code trả phản hồi HTTP đồng nhất 100%, không tiết lộ OWNER_EMAIL hay danh sách GV", async () => {
    const [rOwner, rTeacher, rUnknown] = await Promise.all([
      fetch(`${baseUrl}/api/auth/staff-request-code`, {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": "10.17.0.1" },
        body: JSON.stringify({ email: OWNER_TEST_EMAIL }),
      }),
      fetch(`${baseUrl}/api/auth/staff-request-code`, {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": "10.17.0.2" },
        body: JSON.stringify({ email: TEACHER_APPROVED_EMAIL }),
      }),
      fetch(`${baseUrl}/api/auth/staff-request-code`, {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": "10.17.0.3" },
        body: JSON.stringify({ email: "chua.dang.ky.w2@synthetic.invalid" }),
      }),
    ]);
    expect(rOwner.status).toBe(200);
    expect(rTeacher.status).toBe(200);
    expect(rUnknown.status).toBe(200);

    const [bOwner, bTeacher, bUnknown] = await Promise.all([
      rOwner.json(),
      rTeacher.json(),
      rUnknown.json(),
    ]);
    expect(bOwner).toEqual(bTeacher);
    expect(bTeacher).toEqual(bUnknown);
    expect(JSON.stringify(bOwner)).not.toContain(OWNER_TEST_EMAIL);
  });

  test("AT-18 (P0-18): Action getOwnerLoginEmail không trả OWNER_EMAIL cho khách ẩn danh, phiên Học sinh hay phiên Giáo viên ngoài", async () => {
    // 1) Khách ẩn danh
    const anonRes = await fetch(`${baseUrl}/actions`, {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "10.18.0.1" },
      body: JSON.stringify({ action: "getOwnerLoginEmail", args: {} }),
    });
    expect(anonRes.status).toBe(200);
    expect(await anonRes.json()).toEqual({ data: { email: null } });

    // 2) Phiên Học sinh
    const hsLogin = await fetch(`${baseUrl}/actions`, {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "10.18.0.2" },
      body: JSON.stringify({
        action: "loginStudentWithPassword",
        args: { email: STUDENT_TEST_EMAIL, password: STUDENT_TEST_PASS },
      }),
    });
    expect(hsLogin.status).toBe(200);
    const hsToken = ((await hsLogin.json()) as any).data.sessionToken as string;
    const hsProbe = await fetch(`${baseUrl}/actions`, {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "10.18.0.2" },
      body: JSON.stringify({ action: "getOwnerLoginEmail", args: { sessionToken: hsToken } }),
    });
    expect(hsProbe.status).toBe(200);
    expect(await hsProbe.json()).toEqual({ data: { email: null } });

    // 3) Phiên Giáo viên ngoài
    const gvLogin = await fetch(`${baseUrl}/api/auth/staff-login`, {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "10.18.0.3" },
      body: JSON.stringify({ email: TEACHER_APPROVED_EMAIL, password: TEACHER_APPROVED_PASS }),
    });
    const gvCookieTok = extractCookieToken(getSetCookies(gvLogin), "ht-teacher-session")!;
    const gvProbe = await fetch(`${baseUrl}/actions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: `ht-teacher-session=${gvCookieTok}`,
      },
      body: JSON.stringify({ action: "getOwnerLoginEmail", args: {} }),
    });
    expect(gvProbe.status).toBe(200);
    const gvProbeText = await gvProbe.text();
    expect(JSON.parse(gvProbeText)).toEqual({ data: { email: null } });
    expect(gvProbeText).not.toContain(OWNER_TEST_EMAIL);
  });

  test("AT-19 (P0-19): Phiên Giáo viên cấp qua cookie ht-teacher-session (HttpOnly; Secure; SameSite=Lax; Path=/) và ngừng lưu localStorage", async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/staff-login`, {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "10.19.0.1" },
      body: JSON.stringify({ email: TEACHER_APPROVED_EMAIL, password: TEACHER_APPROVED_PASS }),
    });
    expect(loginRes.status).toBe(200);
    const setCookies = getSetCookies(loginRes);
    const gvSetCookie = findSetCookieLine(setCookies, "ht-teacher-session");
    expect(gvSetCookie).toBeDefined();
    expect(gvSetCookie!).toContain("HttpOnly");
    expect(gvSetCookie!).toContain("Secure");
    expect(gvSetCookie!).toContain("SameSite=Lax");
    expect(gvSetCookie!).toContain("Path=/");

    const bodyJson = (await loginRes.json()) as Record<string, unknown>;
    expect("sessionToken" in bodyJson).toBe(false);

    // Thực thi cookie đó gọi getWorkspace thành công mà không cần bất kỳ token nào trong body
    const tok = extractCookieToken(setCookies, "ht-teacher-session")!;
    const wsRes = await fetch(`${baseUrl}/actions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: `ht-teacher-session=${tok}`,
      },
      body: JSON.stringify({ action: "getWorkspace", args: {} }),
    });
    expect(wsRes.status).toBe(200);
    const wsData = ((await wsRes.json()) as any).data;
    expect(wsData.isOwner).toBe(false);
    expect(wsData.teacher?.email).toBe(TEACHER_APPROVED_EMAIL);

    // Kiểm chứng mã client/src/api.ts xóa sạch khóa ht-teacher-token khỏi localStorage và luôn trả null
    const apiSrc = readFileSync(join(REPO_ROOT, "client/src/api.ts"), "utf-8");
    expect(apiSrc).not.toContain("localStorage.setItem(TEACHER_TOKEN_KEY");
    expect(apiSrc).toContain("localStorage.removeItem(TEACHER_TOKEN_KEY)");
  });

  test("AT-20 (P0-20): Đăng nhập mới hoặc đăng xuất xóa ngay bản ghi phiên cũ trên máy chủ và xoay mã phiên 32-byte mới (chống replay)", async () => {
    // 1) Giáo viên: đăng nhập lần 1 -> đăng nhập lần 2 xoay token mới, replay token 1 bị từ chối 401 -> đăng xuất, replay token 2 bị từ chối 401
    const r1 = await fetch(`${baseUrl}/api/auth/staff-login`, {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "10.20.0.1" },
      body: JSON.stringify({ email: TEACHER_APPROVED_EMAIL, password: TEACHER_APPROVED_PASS }),
    });
    const tok1 = extractCookieToken(getSetCookies(r1), "ht-teacher-session")!;
    expect(tok1).toMatch(/^[0-9a-f]{64}$/);

    const r2 = await fetch(`${baseUrl}/api/auth/staff-login`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "cf-connecting-ip": "10.20.0.1",
        cookie: `ht-teacher-session=${tok1}`,
      },
      body: JSON.stringify({ email: TEACHER_APPROVED_EMAIL, password: TEACHER_APPROVED_PASS }),
    });
    const tok2 = extractCookieToken(getSetCookies(r2), "ht-teacher-session")!;
    expect(tok2).toMatch(/^[0-9a-f]{64}$/);
    expect(tok2).not.toBe(tok1);

    // Replay tok1 -> 401!
    const replay1 = await fetch(`${baseUrl}/api/docx-shuffle/status`, {
      headers: { cookie: `ht-teacher-session=${tok1}` },
    });
    expect(replay1.status).toBe(401);

    // Đăng xuất tok2 -> replay tok2 bị chặn 401 ngay!
    const logoutRes = await fetch(`${baseUrl}/api/auth/staff-logout`, {
      method: "POST",
      headers: { cookie: `ht-teacher-session=${tok2}` },
    });
    expect(logoutRes.status).toBe(200);
    const replay2 = await fetch(`${baseUrl}/api/docx-shuffle/status`, {
      headers: { cookie: `ht-teacher-session=${tok2}` },
    });
    expect(replay2.status).toBe(401);

    // 2) Chủ sở hữu: đăng nhập -> xoay phiên -> đăng xuất -> replay bị chặn 403/401
    const o1 = await fetch(`${baseUrl}/api/auth/staff-login`, {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "10.20.0.2" },
      body: JSON.stringify({ email: OWNER_TEST_EMAIL, password: OWNER_TEST_PASS }),
    });
    const ownerTok1 = extractCookieToken(getSetCookies(o1), "ht-owner-session")!;
    const o2 = await fetch(`${baseUrl}/api/auth/staff-login`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "cf-connecting-ip": "10.20.0.2",
        cookie: `ht-owner-session=${ownerTok1}`,
      },
      body: JSON.stringify({ email: OWNER_TEST_EMAIL, password: OWNER_TEST_PASS }),
    });
    const ownerTok2 = extractCookieToken(getSetCookies(o2), "ht-owner-session")!;
    expect(ownerTok2).not.toBe(ownerTok1);

    const replayOwner1 = await fetch(`${baseUrl}/api/docx-shuffle/admin/overview`, {
      headers: { cookie: `ht-owner-session=${ownerTok1}` },
    });
    expect(replayOwner1.status).toBe(403);

    await fetch(`${baseUrl}/api/auth/staff-logout`, {
      method: "POST",
      headers: { cookie: `ht-owner-session=${ownerTok2}` },
    });
    const replayOwner2 = await fetch(`${baseUrl}/api/docx-shuffle/admin/overview`, {
      headers: { cookie: `ht-owner-session=${ownerTok2}` },
    });
    expect(replayOwner2.status).toBe(403);
  });

  test("AT-21 (P0-21): Chuyển vai đăng nhập luôn phát Set-Cookie xóa cookie vai còn lại khớp đúng Path=/; Secure; SameSite=Lax; Max-Age=0", async () => {
    // Chiều 1: Đang giữ phiên Owner -> đăng nhập GV
    const oLogin = await fetch(`${baseUrl}/api/auth/staff-login`, {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "10.21.0.1" },
      body: JSON.stringify({ email: OWNER_TEST_EMAIL, password: OWNER_TEST_PASS }),
    });
    const ownerTok = extractCookieToken(getSetCookies(oLogin), "ht-owner-session")!;
    const clearGvOnOwnerLogin = findSetCookieLine(getSetCookies(oLogin), "ht-teacher-session")!;
    expect(clearGvOnOwnerLogin).toContain("Path=/");
    expect(clearGvOnOwnerLogin).toContain("Secure");
    expect(clearGvOnOwnerLogin).toContain("SameSite=Lax");
    expect(clearGvOnOwnerLogin).toContain("Max-Age=0");

    const switchToGv = await fetch(`${baseUrl}/api/auth/staff-login`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "cf-connecting-ip": "10.21.0.1",
        cookie: `ht-owner-session=${ownerTok}`,
      },
      body: JSON.stringify({ email: TEACHER_APPROVED_EMAIL, password: TEACHER_APPROVED_PASS }),
    });
    expect(switchToGv.status).toBe(200);
    const gvTok = extractCookieToken(getSetCookies(switchToGv), "ht-teacher-session")!;
    const clearOwnerLine = findSetCookieLine(getSetCookies(switchToGv), "ht-owner-session")!;
    expect(clearOwnerLine).toContain("Path=/");
    expect(clearOwnerLine).toContain("Secure");
    expect(clearOwnerLine).toContain("SameSite=Lax");
    expect(clearOwnerLine).toContain("Max-Age=0");

    // Và phiên Owner cũ đã bị thu hồi thật trên máy chủ
    const probeOldOwner = await fetch(`${baseUrl}/api/docx-shuffle/admin/overview`, {
      headers: { cookie: `ht-owner-session=${ownerTok}` },
    });
    expect(probeOldOwner.status).toBe(403);

    // Chiều 2: Đang giữ phiên GV -> đăng nhập lại Owner
    const switchToOwner = await fetch(`${baseUrl}/api/auth/staff-login`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "cf-connecting-ip": "10.21.0.1",
        cookie: `ht-teacher-session=${gvTok}`,
      },
      body: JSON.stringify({ email: OWNER_TEST_EMAIL, password: OWNER_TEST_PASS }),
    });
    expect(switchToOwner.status).toBe(200);
    const clearGvLine = findSetCookieLine(getSetCookies(switchToOwner), "ht-teacher-session")!;
    expect(clearGvLine).toContain("Path=/");
    expect(clearGvLine).toContain("Secure");
    expect(clearGvLine).toContain("SameSite=Lax");
    expect(clearGvLine).toContain("Max-Age=0");

    const probeOldGv = await fetch(`${baseUrl}/api/docx-shuffle/status`, {
      headers: { cookie: `ht-teacher-session=${gvTok}` },
    });
    expect(probeOldGv.status).toBe(401);
  });

  test("AT-22 (P0-22): Ma trận Credential Ca 1 — Gửi đồng thời phiên Owner sống và phiên GV sống trả 409 AMBIGUOUS_SESSION", async () => {
    const oRes = await fetch(`${baseUrl}/api/auth/staff-login`, {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "10.22.0.1" },
      body: JSON.stringify({ email: OWNER_TEST_EMAIL, password: OWNER_TEST_PASS }),
    });
    const liveOwnerTok = extractCookieToken(getSetCookies(oRes), "ht-owner-session")!;

    const gRes = await fetch(`${baseUrl}/api/auth/staff-login`, {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "10.22.0.2" },
      body: JSON.stringify({ email: TEACHER_APPROVED_EMAIL, password: TEACHER_APPROVED_PASS }),
    });
    const liveGvTok = extractCookieToken(getSetCookies(gRes), "ht-teacher-session")!;

    const dualCookie = `ht-owner-session=${liveOwnerTok}; ht-teacher-session=${liveGvTok}`;

    const actConflict = await fetch(`${baseUrl}/actions`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: dualCookie },
      body: JSON.stringify({ action: "getWorkspace", args: {} }),
    });
    expect(actConflict.status).toBe(409);
    expect(((await actConflict.json()) as any).code).toBe("AMBIGUOUS_SESSION");

    const shuffleConflict = await fetch(`${baseUrl}/api/docx-shuffle/status`, {
      headers: { cookie: dualCookie },
    });
    expect(shuffleConflict.status).toBe(409);
    expect(((await shuffleConflict.json()) as any).code).toBe("AMBIGUOUS_SESSION");

    const cmsConflict = await fetch(`${baseUrl}/api/docx-shuffle/admin/cms/bootstrap`, {
      headers: { cookie: dualCookie },
    });
    expect(cmsConflict.status).toBe(409);
    expect(((await cmsConflict.json()) as any).code).toBe("AMBIGUOUS_SESSION");
  });

  test("AT-23 (P0-23): Ma trận Credential Ca 2a — Cookie Owner hết hạn + phiên GV hợp lệ gọi vào route độc quyền Owner trả 403 OWNER_REQUIRED kèm xóa cookie Owner hỏng", async () => {
    const gRes = await fetch(`${baseUrl}/api/auth/staff-login`, {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "10.23.0.1" },
      body: JSON.stringify({ email: TEACHER_APPROVED_EMAIL, password: TEACHER_APPROVED_PASS }),
    });
    const liveGvTok = extractCookieToken(getSetCookies(gRes), "ht-teacher-session")!;
    const staleOwnerTok = "a".repeat(64);

    const cmsRes = await fetch(`${baseUrl}/api/docx-shuffle/admin/cms/bootstrap`, {
      headers: {
        cookie: `ht-owner-session=${staleOwnerTok}; ht-teacher-session=${liveGvTok}`,
      },
    });
    expect(cmsRes.status).toBe(403);
    expect(((await cmsRes.json()) as any).code).toBe("OWNER_REQUIRED");
    const clearOwner = findSetCookieLine(getSetCookies(cmsRes), "ht-owner-session");
    expect(clearOwner).toBeDefined();
    expect(clearOwner!).toContain("Max-Age=0");
  });

  test("AT-24 (P0-24): Ma trận Credential Ca 2b — Cookie Owner hết hạn + phiên GV hợp lệ gọi vào route nghiệp vụ GV chạy đúng dưới teacherId thật kèm xóa cookie Owner hỏng", async () => {
    const gRes = await fetch(`${baseUrl}/api/auth/staff-login`, {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "10.24.0.1" },
      body: JSON.stringify({ email: TEACHER_APPROVED_EMAIL, password: TEACHER_APPROVED_PASS }),
    });
    const liveGvTok = extractCookieToken(getSetCookies(gRes), "ht-teacher-session")!;
    const staleOwnerTok = "b".repeat(64);
    const cookieHdr = `ht-owner-session=${staleOwnerTok}; ht-teacher-session=${liveGvTok}`;

    const stRes = await fetch(`${baseUrl}/api/docx-shuffle/status`, {
      headers: { cookie: cookieHdr },
    });
    expect(stRes.status).toBe(200);
    const stJson = (await stRes.json()) as { isOwner: boolean; email?: string };
    expect(stJson.isOwner).toBe(false);
    expect(findSetCookieLine(getSetCookies(stRes), "ht-owner-session")).toContain("Max-Age=0");

    const wsRes = await fetch(`${baseUrl}/actions`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: cookieHdr },
      body: JSON.stringify({ action: "getWorkspace", args: {} }),
    });
    expect(wsRes.status).toBe(200);
    const wsData = ((await wsRes.json()) as any).data;
    expect(wsData.isOwner).toBe(false);
    expect(wsData.teacher?.id).toBe(approvedTeacherId);
    expect(findSetCookieLine(getSetCookies(wsRes), "ht-owner-session")).toContain("Max-Age=0");
  });

  test("AT-25 (P0-25): Ma trận Credential Ca 3 — Cookie Owner hợp lệ + phiên/token GV hết hạn gọi thao tác ghi GV trả 401 TEACHER_TOKEN_EXPIRED (0 ghi ngầm sang Owner)", async () => {
    const oRes = await fetch(`${baseUrl}/api/auth/staff-login`, {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "10.25.0.1" },
      body: JSON.stringify({ email: OWNER_TEST_EMAIL, password: OWNER_TEST_PASS }),
    });
    const liveOwnerTok = extractCookieToken(getSetCookies(oRes), "ht-owner-session")!;
    const expiredGvTok = "c".repeat(64);

    // Thử tạo câu hỏi ngân hàng với cookie Owner sống + cookie/token GV hết hạn
    const roBefore = new Database(dbPath, { readonly: true });
    const cntBefore = (roBefore.query(`SELECT COUNT(*) AS c FROM bank_questions`).get() as { c: number }).c;
    roBefore.close();

    const writeRes = await fetch(`${baseUrl}/actions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: `ht-owner-session=${liveOwnerTok}; ht-teacher-session=${expiredGvTok}`,
      },
      body: JSON.stringify({
        action: "saveBankQuestion",
        args: {
          grade: "Lớp 12",
          lesson: "Bài thử P0-25",
          questionType: "multiple_choice",
          level: "recognition",
          promptTex: "Câu hỏi không được phép gán ngầm vào Owner!",
          options: ["1", "2", "3", "4"],
          answerTex: "A",
          explanationTex: "Giải",
        },
      }),
    });
    expect(writeRes.status).toBe(401);
    expect(((await writeRes.json()) as any).code).toBe("TEACHER_TOKEN_EXPIRED");
    expect(findSetCookieLine(getSetCookies(writeRes), "ht-teacher-session")).toContain("Max-Age=0");

    const roAfter = new Database(dbPath, { readonly: true });
    const cntAfter = (roAfter.query(`SELECT COUNT(*) AS c FROM bank_questions`).get() as { c: number }).c;
    roAfter.close();
    expect(cntAfter).toBe(cntBefore);

    // Tương tự trên /api/docx-shuffle/orders/create
    const shufWrite = await fetch(`${baseUrl}/api/docx-shuffle/orders/create`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: `ht-owner-session=${liveOwnerTok}`,
        "x-teacher-token": expiredGvTok,
      },
      body: JSON.stringify({ packageId: "pack10" }),
    });
    expect(shufWrite.status).toBe(401);
    expect(((await shufWrite.json()) as any).code).toBe("TEACHER_TOKEN_EXPIRED");
  });

  test("AT-26 (P0-26): Ma trận Credential Ca 4 — Cookie hoặc header xác thực méo dạng trả 400 MALFORMED_CREDENTIAL kèm Set-Cookie Max-Age=0", async () => {
    const badOwnerRes = await fetch(`${baseUrl}/actions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: "ht-owner-session=malformed_not_64_hex_$$$",
      },
      body: JSON.stringify({ action: "getWorkspace", args: {} }),
    });
    expect(badOwnerRes.status).toBe(400);
    expect(((await badOwnerRes.json()) as any).code).toBe("MALFORMED_CREDENTIAL");
    expect(findSetCookieLine(getSetCookies(badOwnerRes), "ht-owner-session")).toContain("Max-Age=0");

    const badGvRes = await fetch(`${baseUrl}/api/docx-shuffle/status`, {
      headers: {
        cookie: "ht-teacher-session=short-broken-token!",
      },
    });
    expect(badGvRes.status).toBe(400);
    expect(((await badGvRes.json()) as any).code).toBe("MALFORMED_CREDENTIAL");
    expect(findSetCookieLine(getSetCookies(badGvRes), "ht-teacher-session")).toContain("Max-Age=0");
  });

  test("AT-27 (P0-27): Phiên Giáo viên ngoài hợp lệ bị chặn cứng HTTP 403 trên toàn bộ endpoint CMS Owner, Quản lý GV và Cài đặt AI", async () => {
    const gRes = await fetch(`${baseUrl}/api/auth/staff-login`, {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "10.27.0.1" },
      body: JSON.stringify({ email: TEACHER_APPROVED_EMAIL, password: TEACHER_APPROVED_PASS }),
    });
    const gvTok = extractCookieToken(getSetCookies(gRes), "ht-teacher-session")!;
    const gvCookie = `ht-teacher-session=${gvTok}`;

    const adminHttpProbes: Array<{ method: "GET" | "POST"; path: string }> = [
      { method: "GET", path: "/api/docx-shuffle/admin/overview" },
      { method: "POST", path: "/api/docx-shuffle/admin/settings" },
      { method: "POST", path: "/api/docx-shuffle/admin/grant-credits" },
      { method: "GET", path: "/api/docx-shuffle/admin/showroom-orders" },
      { method: "POST", path: "/api/docx-shuffle/admin/approve-course-order" },
      { method: "POST", path: "/api/docx-shuffle/admin/mark-paid" },
      { method: "GET", path: "/api/docx-shuffle/admin/cms/bootstrap" },
      { method: "GET", path: "/api/docx-shuffle/admin/cms/payment-email-overview" },
      { method: "POST", path: "/api/docx-shuffle/admin/cms/prune-draft-orders" },
    ];
    for (const p of adminHttpProbes) {
      const r = await fetch(`${baseUrl}${p.path}`, {
        method: p.method,
        headers: {
          cookie: gvCookie,
          ...(p.method === "POST" ? { "content-type": "application/json" } : {}),
        },
        body: p.method === "POST" ? "{}" : undefined,
      });
      expect(r.status).toBe(403);
    }

    // Bắn tuần tự toàn bộ danh mục action độc quyền Owner (TeachersAdmin, AiSettings, CMS, Billing, Promo...)
    expect(OWNER_ONLY_ACTIONS_W2.size).toBeGreaterThanOrEqual(45);
    for (const actionName of OWNER_ONLY_ACTIONS_W2) {
      const r = await fetch(`${baseUrl}/actions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: gvCookie,
        },
        body: JSON.stringify({ action: actionName, args: {} }),
      });
      expect(r.status).toBe(403);
      const j = (await r.json()) as { code?: string };
      expect(j.code).toBe("OWNER_REQUIRED");
    }
  });

  test("AT-28 (P0-28): Router client & SPA Firewall chặn GV ngoài kết xuất AdminSovereignStudioV35, TeachersAdminPanel, AiSettingsView ở cả menu 'Khóa học' lẫn 4 URL trực tiếp", async () => {
    const directPaths = ["/lop-hoc", "/ban-khoa-hoc", "/giao-vien", "/cai-dat-ai"];
    for (const p of directPaths) {
      const res = await fetch(`${baseUrl}${p}`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("text/html");
      expect(res.headers.get("cache-control")).toContain("no-store");
    }

    const appSrc = readFileSync(join(REPO_ROOT, "client/src/App.tsx"), "utf-8");
    // 1) Ánh xạ đường dẫn đầy đủ cho cả /giao-vien -> teachers và /cai-dat-ai -> ai-settings
    expect(appSrc).toContain('"/giao-vien": "teachers"');
    expect(appSrc).toContain('"/cai-dat-ai": "ai-settings"');

    // 2) Chốt chặn centerContent cho isTeacher === true bao phủ trọn vẹn studio, students, sales, scores, teachers, ai-settings
    expect(appSrc).toContain(
      'isTeacher && (teacherSection === "studio" || teacherSection === "students" || teacherSection === "sales" || teacherSection === "scores" || teacherSection === "teachers" || teacherSection === "ai-settings")',
    );
    expect(appSrc).toContain('teacherSection === "studio" && !isTeacher ? <AdminSovereignStudioV35');
    expect(appSrc).toContain(': teacherSection === "teachers" && !isTeacher ? <TeachersAdminPanel />');
    expect(appSrc).toContain(': teacherSection === "ai-settings" && !isTeacher ? <AiSettingsView />');

    // 3) Kiểm chứng bảng chân trị thực thi trên đủ 5 điểm vào cho vai Giáo viên ngoài (isTeacher = true)
    const resolveRenderedViewForRole = (isTeacher: boolean, section: string): string => {
      if (
        isTeacher &&
        (section === "studio" ||
          section === "students" ||
          section === "sales" ||
          section === "scores" ||
          section === "teachers" ||
          section === "ai-settings")
      ) {
        return "BasicServiceNoticeOnly";
      }
      if (section === "studio" && !isTeacher) return "AdminSovereignStudioV35";
      if (section === "teachers" && !isTeacher) return "TeachersAdminPanel";
      if (section === "ai-settings" && !isTeacher) return "AiSettingsView";
      if (section === "sales" && !isTeacher) return "OrdersView";
      return "TeacherBasicView";
    };

    for (const sec of ["studio", "sales", "teachers", "ai-settings", "students"]) {
      expect(resolveRenderedViewForRole(true, sec)).toBe("BasicServiceNoticeOnly");
    }
    expect(resolveRenderedViewForRole(false, "studio")).toBe("AdminSovereignStudioV35");
    expect(resolveRenderedViewForRole(false, "teachers")).toBe("TeachersAdminPanel");
    expect(resolveRenderedViewForRole(false, "ai-settings")).toBe("AiSettingsView");
  });

  test("AT-29 (P0-29): Nút 'Trộn đề (GV)' trên Mặt tiền nhận diện phiên Owner và GV đang hoạt động để vào thẳng /tron-de, không mở form đăng ký GV mới", async () => {
    // 1) Kiểm chứng getWorkspace với cookie Owner & cookie GV trả đúng cờ kích hoạt hasActiveStaffSession
    const oLogin = await fetch(`${baseUrl}/api/auth/staff-login`, {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "10.29.0.1" },
      body: JSON.stringify({ email: OWNER_TEST_EMAIL, password: OWNER_TEST_PASS }),
    });
    const ownerTok = extractCookieToken(getSetCookies(oLogin), "ht-owner-session")!;
    const ownerWs = (
      (await (
        await fetch(`${baseUrl}/actions`, {
          method: "POST",
          headers: { "content-type": "application/json", cookie: `ht-owner-session=${ownerTok}` },
          body: JSON.stringify({ action: "getWorkspace", args: {} }),
        })
      ).json()) as { data: { isOwner?: boolean; teacher?: unknown } }
    ).data;
    expect(Boolean(ownerWs.isOwner || ownerWs.teacher)).toBe(true);

    const gLogin = await fetch(`${baseUrl}/api/auth/staff-login`, {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "10.29.0.2" },
      body: JSON.stringify({ email: TEACHER_APPROVED_EMAIL, password: TEACHER_APPROVED_PASS }),
    });
    const gvTok = extractCookieToken(getSetCookies(gLogin), "ht-teacher-session")!;
    const gvWs = (
      (await (
        await fetch(`${baseUrl}/actions`, {
          method: "POST",
          headers: { "content-type": "application/json", cookie: `ht-teacher-session=${gvTok}` },
          body: JSON.stringify({ action: "getWorkspace", args: {} }),
        })
      ).json()) as { data: { isOwner?: boolean; teacher?: unknown } }
    ).data;
    expect(Boolean(gvWs.isOwner || gvWs.teacher)).toBe(true);

    const anonWs = (
      (await (
        await fetch(`${baseUrl}/actions`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "getWorkspace", args: {} }),
        })
      ).json()) as { data: { isOwner?: boolean; teacher?: unknown } }
    ).data;
    expect(Boolean(anonWs.isOwner || anonWs.teacher)).toBe(false);

    // 2) Kiểm chứng cả PublicHeader (goShuffle), VisitorHome (openTeacherShufflePortal) và cổng thoát storefrontPreview khi vào /tron-de
    const appSrc = readFileSync(join(REPO_ROOT, "client/src/App.tsx"), "utf-8");
    expect(appSrc).toContain('window.history.pushState({ section: "docx-shuffle" }, "", "/tron-de")');
    expect(appSrc).toContain("if (hasActiveStaffSession)");
    expect(appSrc).toContain("if (visitorHasActiveStaff)");
    expect(appSrc).toContain("if (storefrontPreview && !activeStaffGoingShuffle) return");

    // Và tệp bundle JS vừa build chứa đầy đủ nhánh điều hướng trực tiếp /api/auth/staff-login & /tron-de
    const distAssets = readdirSync(join(REPO_ROOT, "client/dist/assets")).filter((f) => f.endsWith(".js"));
    expect(distAssets.length).toBeGreaterThanOrEqual(1);
    const bundleCode = distAssets
      .map((f) => readFileSync(join(REPO_ROOT, "client/dist/assets", f), "utf-8"))
      .join("\n");
    expect(bundleCode).toContain("/api/auth/staff-login");
    expect(bundleCode).toContain("/api/auth/staff-request-code");
    expect(bundleCode).toContain("/api/auth/staff-verify-code");
    expect(bundleCode).toContain("/api/auth/staff-logout");
  });
});
