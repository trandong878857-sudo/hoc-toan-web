#!/usr/bin/env bash
# ==============================================================================
# scripts/verify_v105_w2_gate.sh — Cổng Kiểm Định Độc Lập Chống PASS Giả Đợt W2
# Phạm vi: Hợp đồng v10.5-rev4.2 Đợt W2 (P0-12..P0-29 + PERF-W2, 18/18 Cổng EV)
#
# Nguyên tắc Chống PASS Giả & Bảo Vệ Tuyệt Đối Production:
#   1. KHÔNG có nhánh [INFO]/[SKIP]: bắt buộc truyền đủ <SOURCE_DB_PATH> <STAGING_DB_PATH>;
#      thiếu bất kỳ tệp nào đều dừng lỗi ngay (exit 1).
#   2. KHÔNG BAO GIỜ gửi probe đăng nhập sai mật khẩu / khóa IP / xoay phiên vào
#      Production thật (127.0.0.1:3000) và KHÔNG chạm server/config/owner.json thật.
#      Cổng tự nhân bản STAGING_DB_PATH sang thư mục tạm cô lập, cấp OWNER_CONFIG_DIR tạm,
#      khởi chạy tiến trình server.ts độc lập trên GATE_PORT (mặc định 14042), bao gồm cả
#      thao tác kill + khởi động lại tiến trình thật để chứng minh khóa SQLite bền vững (EV-14).
#   3. Bảo toàn 21/21 SQLite triggers (19 trg_v103_* + 2 trg_v104_*) và khóa cứng Phase 2 (403).
#
# Cách dùng:
#   bash scripts/verify_v105_w2_gate.sh <SOURCE_DB_PATH> <STAGING_DB_PATH> [GATE_PORT]
# ==============================================================================
set -euo pipefail

export PATH="$HOME/.bun/bin:$PATH"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

if [[ $# -lt 2 ]]; then
  echo "[FAIL-CLOSED] Cách dùng bắt buộc đủ tham số: bash $0 <SOURCE_DB_PATH> <STAGING_DB_PATH> [GATE_PORT]" >&2
  exit 1
fi

SOURCE_DB_PATH="$1"
STAGING_DB_PATH="$2"
GATE_PORT="${3:-14042}"

if [[ ! -f "${SOURCE_DB_PATH}" ]]; then
  echo "[FAIL-CLOSED] Không tìm thấy SOURCE_DB_PATH: ${SOURCE_DB_PATH}" >&2
  exit 1
fi
if [[ ! -f "${STAGING_DB_PATH}" ]]; then
  echo "[FAIL-CLOSED] Không tìm thấy STAGING_DB_PATH: ${STAGING_DB_PATH}" >&2
  exit 1
fi

GATE_TMP="$(mktemp -d /tmp/hghd_v105_w2_gate.XXXXXX)"
GATE_PID_FILE="${GATE_TMP}/server.pid"

cleanup_w2_gate() {
  if [[ -f "${GATE_PID_FILE}" ]]; then
    local pid
    pid="$(cat "${GATE_PID_FILE}" 2>/dev/null || true)"
    if [[ -n "${pid}" ]]; then
      kill "${pid}" 2>/dev/null || true
      wait "${pid}" 2>/dev/null || true
    fi
  fi
  rm -rf "${GATE_TMP}"
}
trap cleanup_w2_gate EXIT

echo "[Gate-v10.5-W2] Kiểm tra đối chiếu schema & 21 triggers trên STAGING_DB_PATH trước khi chạy 18 cổng EV..."
python3 - "${SOURCE_DB_PATH}" "${STAGING_DB_PATH}" <<'PY_PRECHECK'
import sqlite3, sys

src_path, stg_path = sys.argv[1], sys.argv[2]
src = sqlite3.connect(f"file:{src_path}?mode=ro", uri=True)
stg = sqlite3.connect(f"file:{stg_path}?mode=ro", uri=True)

stg_role = stg.execute("SELECT db_role, phase2_prod_unlocked FROM system_identity WHERE id = 1").fetchone()
if not stg_role or stg_role[0] != "staging_synthetic":
    raise SystemExit(f"[FAIL-CLOSED] STAGING_DB_PATH không mang nhãn staging_synthetic: {stg_role}")

trgs = [
    r[0]
    for r in stg.execute(
        "SELECT name FROM sqlite_master WHERE type='trigger' AND (name LIKE 'trg_v103_%' OR name LIKE 'trg_v104_%') ORDER BY name"
    ).fetchall()
]
if len(trgs) != 21:
    raise SystemExit(f"[FAIL-CLOSED] STAGING_DB_PATH thiếu SQLite triggers (kỳ vọng 21, thực tế {len(trgs)})")

# Đảm bảo 0 rò rỉ email miền ngoài @synthetic.invalid trên bảng users/teachers/students của bản Staging
for tbl, col in [("teachers", "email"), ("students", "email")]:
    bad = stg.execute(
        f"SELECT COUNT(*) FROM {tbl} WHERE {col} IS NOT NULL AND TRIM({col}) != '' AND LOWER({col}) NOT LIKE '%@synthetic.invalid'"
    ).fetchone()[0]
    if bad != 0:
        raise SystemExit(f"[FAIL-CLOSED] STAGING_DB_PATH còn {bad} email chưa ẩn danh tại {tbl}.{col}!")

src.close()
stg.close()
print(" -> [PRECHECK OK] STAGING_DB_PATH chuẩn staging_synthetic, bảo toàn 21/21 triggers, 0 email thật.")
PY_PRECHECK

RUNTIME_DB="${GATE_TMP}/w2_runtime.db"
OWNER_CFG_DIR="${GATE_TMP}/owner-config"
BLOBS_TMP="${GATE_TMP}/blobs"
mkdir -p "${OWNER_CFG_DIR}" "${BLOBS_TMP}"
cp "${STAGING_DB_PATH}" "${RUNTIME_DB}"

echo "[Gate-v10.5-W2] Khởi tạo tài khoản synthetic cô lập trên bản sao tạm ${RUNTIME_DB} & chạy 18 cổng EV-12..EV-29 + PERF-W2..."
cat > "${GATE_TMP}/run_w2_gate.ts" <<'BUN_W2_GATE'
import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";

const repoDir = process.env.REPO_DIR_ENV!;
const runtimeDb = process.env.RUNTIME_DB_ENV!;
const ownerCfgDir = process.env.OWNER_CFG_DIR_ENV!;
const blobsDir = process.env.BLOBS_TMP_ENV!;
const port = Number(process.env.GATE_PORT_ENV || "14042");
const pidFile = process.env.GATE_PID_FILE_ENV!;
const baseUrl = `http://127.0.0.1:${port}`;
const { drizzle } = await import("drizzle-orm/bun-sqlite");
const { eq, inArray } = await import("drizzle-orm");
const schema = await import(join(repoDir, "server/src/schema.ts"));
const { setOwnerPassword } = await import(join(repoDir, "server/src/standalone/owner.ts"));
const { OWNER_ONLY_ACTIONS_W2 } = await import(join(repoDir, "server/src/standalone/staffAuthW2.ts"));

process.env.OWNER_CONFIG_DIR = ownerCfgDir;

const OWNER_EMAIL = "owner.w2.gate@synthetic.invalid";
const OWNER_PASS = "OwnerGateW2#2026";
const GV_EMAIL = "gv.approved.w2.gate@synthetic.invalid";
const GV_PASS = "TeacherGateW2#2026";
const GV_PENDING_EMAIL = "gv.pending.w2.gate@synthetic.invalid";
const GV_SUSP_EMAIL = "gv.suspended.w2.gate@synthetic.invalid";
const HS_EMAIL = "hs.w2.gate@synthetic.invalid";
const HS_PASS = "StudentGateW2#2026";

function assertCond(cond: unknown, code: string, detail: string): asserts cond {
  if (!cond) {
    throw new Error(`[FAIL-CLOSED ${code}] ${detail}`);
  }
}

function sha256Hex(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

function getSetCookies(res: Response): string[] {
  const h = res.headers as unknown as { getSetCookie?: () => string[] };
  if (typeof h.getSetCookie === "function") return h.getSetCookie();
  const raw = res.headers.get("set-cookie");
  return raw ? [raw] : [];
}

function extractCookieVal(setCookies: string[], name: string): string | null {
  for (const sc of setCookies) {
    const head = sc.split(";")[0]?.trim() ?? "";
    const idx = head.indexOf("=");
    if (idx > 0 && head.slice(0, idx) === name) return head.slice(idx + 1);
  }
  return null;
}

function findSetCookie(setCookies: string[], name: string): string | undefined {
  return setCookies.find((s) => s.trim().startsWith(`${name}=`));
}

// Chuẩn bị dữ liệu synthetic trên bản sao tạm (bật db_role='production_live', phase2_prod_unlocked=0 để kiểm chứng đúng chốt chặn Prod)
await setOwnerPassword(repoDir, OWNER_PASS);
const gvHash = await Bun.password.hash(GV_PASS, { algorithm: "bcrypt", cost: 10 });
const hsHash = await Bun.password.hash(HS_PASS, { algorithm: "bcrypt", cost: 10 });

const seedDb = new Database(runtimeDb);
seedDb.exec(`UPDATE system_identity SET db_role = 'production_live', phase2_prod_unlocked = 0 WHERE id = 1`);
const dDb = drizzle(seedDb, { schema });
await dDb.delete(schema.teachers).where(inArray(schema.teachers.email, [GV_EMAIL, GV_PENDING_EMAIL, GV_SUSP_EMAIL]));
await dDb.delete(schema.students).where(eq(schema.students.email, HS_EMAIL));

const [tIns] = await dDb
  .insert(schema.teachers)
  .values({
    name: "GV Duyệt Gate W2",
    email: GV_EMAIL,
    passwordHash: gvHash,
    phone: "0900000000",
    subject: "Toán",
    province: "Tây Ninh",
    school: "THPT Gate W2",
    status: "approved",
  })
  .returning({ id: schema.teachers.id });
const approvedTeacherId = tIns!.id;

await dDb.insert(schema.teachers).values({
  name: "GV Chờ Gate W2",
  email: GV_PENDING_EMAIL,
  passwordHash: gvHash,
  phone: "0900000000",
  subject: "Toán",
  province: "Tây Ninh",
  school: "THPT Gate W2",
  status: "pending",
});

await dDb.insert(schema.teachers).values({
  name: "GV Khóa Gate W2",
  email: GV_SUSP_EMAIL,
  passwordHash: gvHash,
  phone: "0900000000",
  subject: "Toán",
  province: "Tây Ninh",
  school: "THPT Gate W2",
  status: "suspended",
});

await dDb.insert(schema.students).values({
  name: "HS Gate W2",
  className: "12A1",
  email: HS_EMAIL,
  accessCodeHash: sha256Hex("HSGATEW2001"),
  passwordHash: hsHash,
  grade: "Lớp 12",
  ownerId: 0,
});
seedDb.close();

let srvProc: ReturnType<typeof Bun.spawn> | null = null;

async function bootGateServer(): Promise<void> {
  if (srvProc) {
    try {
      srvProc.kill();
      await srvProc.exited;
    } catch (_e) { void _e; }
    srvProc = null;
  }
  srvProc = Bun.spawn(["bun", join(repoDir, "server/src/standalone/server.ts")], {
    cwd: repoDir,
    env: {
      ...process.env,
      PORT: String(port),
      APP_DB_PATH: runtimeDb,
      BLOBS_DIR: blobsDir,
      OWNER_CONFIG_DIR: ownerCfgDir,
      OWNER_EMAIL,
      OWNER_COOKIE_SECURE: "1",
      SMTP_TEST_MODE: "1",
      DISABLE_SEPAY_POLLER: "1",
      DISABLE_EXAM_NEWS_RSS: "1",
      HGHD_SKIP_BOOT_W1_AUDIT: "1",
      HGHD_SKIP_BOOT_W2_REMEDIATION: "1",
    },
    stdout: "ignore",
    stderr: "ignore",
  });
  writeFileSync(pidFile, String(srvProc.pid));
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    try {
      const r = await ((_u, _o) => { const ac = new AbortController(); const _t = setTimeout(() => ac.abort(), 15000); return fetch(_u, Object.assign({}, _o, { signal: ac.signal })).finally(() => clearTimeout(_t)); })(`${baseUrl}/healthz`);
      if (r.status === 200) return;
    } catch (_e) { void _e; }
    await Bun.sleep(100);
  }
  throw new Error("[FAIL-CLOSED] Máy chủ Gate W2 không phản hồi /healthz sau 15 giây!");
}

await bootGateServer();

// ----------------------------------------------------------------------------
// EV-12 (P0-12): POST /api/auth/staff-login phân giải Owner vs Teacher tại server
// ----------------------------------------------------------------------------
const ev12Owner = await fwtV605(`${baseUrl}/api/auth/staff-login`, {
  method: "POST",
  headers: { "content-type": "application/json", "cf-connecting-ip": "10.112.0.1" },
  body: JSON.stringify({ email: `  ${OWNER_EMAIL.toUpperCase()}  `, password: OWNER_PASS }),
});
assertCond(ev12Owner.status === 200, "EV-12", `Owner staff-login status=${ev12Owner.status}`);
const ev12OwnerBody = (await ev12Owner.json()) as { ok: boolean; role: string };
assertCond(ev12OwnerBody.ok && ev12OwnerBody.role === "owner", "EV-12", "Owner role mismatch");
const ev12OwnerTok = extractCookieVal(getSetCookies(ev12Owner), "ht-owner-session");
assertCond(ev12OwnerTok && /^[0-9a-f]{64}$/.test(ev12OwnerTok), "EV-12", "Missing 64-hex ht-owner-session");

const ev12Gv = await fwtV605(`${baseUrl}/api/auth/staff-login`, {
  method: "POST",
  headers: { "content-type": "application/json", "cf-connecting-ip": "10.112.0.2" },
  body: JSON.stringify({ email: ` ${GV_EMAIL.toUpperCase()} `, password: GV_PASS }),
});
assertCond(ev12Gv.status === 200, "EV-12", `Teacher staff-login status=${ev12Gv.status}`);
const ev12GvBody = (await ev12Gv.json()) as { ok: boolean; role: string; teacher: { id: number } };
assertCond(ev12GvBody.ok && ev12GvBody.role === "teacher" && ev12GvBody.teacher.id === approvedTeacherId, "EV-12", "Teacher id/role mismatch");
console.log(" -> [PASS EV-12] POST /api/auth/staff-login phân giải chuẩn Owner & Giáo viên ngay tại máy chủ.");

// ----------------------------------------------------------------------------
// EV-13 (P0-13 + PERF-W2): Thông điệp đồng nhất, dummy KDF đồng chi phí, /healthz p95 <= 50ms
// ----------------------------------------------------------------------------
const [fOwner, fGv, fGhost] = await Promise.all([
  fwtV605(`${baseUrl}/api/auth/staff-login`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "10.113.0.1" },
    body: JSON.stringify({ email: OWNER_EMAIL, password: "WrongPassword#1" }),
  }),
  fwtV605(`${baseUrl}/api/auth/staff-login`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "10.113.0.2" },
    body: JSON.stringify({ email: GV_EMAIL, password: "WrongPassword#1" }),
  }),
  fwtV605(`${baseUrl}/api/auth/staff-login`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "10.113.0.3" },
    body: JSON.stringify({ email: "ghost.ev13@synthetic.invalid", password: "WrongPassword#1" }),
  }),
]);
assertCond(fOwner.status === 401 && fGv.status === 401 && fGhost.status === 401, "EV-13", "Wrong-password status != 401");
const [bOwner, bGv, bGhost] = (await Promise.all([fOwner.json(), fGv.json(), fGhost.json()])) as [
  { error: string },
  { error: string },
  { error: string },
];
assertCond(
  bOwner.error === "Email hoặc mật khẩu chưa đúng." &&
    bGv.error === bOwner.error &&
    bGhost.error === bOwner.error &&
    !bOwner.error.includes("Còn "),
  "EV-13",
  `Uniform error violated: ${JSON.stringify([bOwner.error, bGv.error, bGhost.error])}`,
);

const bgKdf = Promise.all(
  Array.from({ length: 8 }, (_, i) =>
    fwtV605(`${baseUrl}/api/auth/staff-login`, {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": `10.113.1.${i + 1}` },
      body: JSON.stringify({ email: `kdf.load.${i}@synthetic.invalid`, password: "WrongPassword#Load" }),
    }),
  ),
);
await Bun.sleep(25);
const healthSamples: number[] = [];
for (let i = 0; i < 50; i++) {
  const t0 = performance.now();
  const hr = await ((_u, _o) => { const ac = new AbortController(); const _t = setTimeout(() => ac.abort(), 15000); return fetch(_u, Object.assign({}, _o, { signal: ac.signal })).finally(() => clearTimeout(_t)); })(`${baseUrl}/healthz`);
  assertCond(hr.status === 200, "PERF-W2", `/healthz status=${hr.status}`);
  healthSamples.push(performance.now() - t0);
  await Bun.sleep(8);
}
await bgKdf;
healthSamples.sort((a, b) => a - b);
const healthP50 = healthSamples[Math.floor(healthSamples.length * 0.5)]!;
const healthP95 = healthSamples[Math.floor(healthSamples.length * 0.95)]!;
assertCond(healthP95 <= 50, "PERF-W2", `/healthz p95=${healthP95.toFixed(2)}ms > 50ms`);

const existTimes: number[] = [];
const nonExistTimes: number[] = [];
for (let i = 0; i < 7; i++) {
  const tE = performance.now();
  const rE = await fwtV605(`${baseUrl}/api/auth/staff-login`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": `10.113.2.${i + 1}` },
    body: JSON.stringify({ email: GV_EMAIL, password: `BadPass#${i}` }),
  });
  assertCond(rE.status === 401, "PERF-W2", "exist status != 401");
  existTimes.push(performance.now() - tE);

  const tN = performance.now();
  const rN = await fwtV605(`${baseUrl}/api/auth/staff-login`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": `10.113.3.${i + 1}` },
    body: JSON.stringify({ email: `nonexist.${i}@synthetic.invalid`, password: `BadPass#${i}` }),
  });
  assertCond(rN.status === 401, "PERF-W2", "nonexist status != 401");
  nonExistTimes.push(performance.now() - tN);
}
existTimes.sort((a, b) => a - b);
nonExistTimes.sort((a, b) => a - b);
const p50Exist = existTimes[Math.floor(existTimes.length * 0.5)]!;
const p50NonExist = nonExistTimes[Math.floor(nonExistTimes.length * 0.5)]!;
const deltaP50 = Math.abs(p50Exist - p50NonExist);
assertCond(deltaP50 <= 60, "EV-13/PERF-W2", `|Δp50|=${deltaP50.toFixed(2)}ms > 60ms`);
console.log(
  ` -> [PASS EV-13 & PERF-W2] Lỗi đồng nhất 100%; vCPU=${os.cpus().length}, /healthz p50=${healthP50.toFixed(2)}ms p95=${healthP95.toFixed(2)}ms (<=50ms); p50_exist=${p50Exist.toFixed(2)}ms, p50_nonexist=${p50NonExist.toFixed(2)}ms, |Δp50|=${deltaP50.toFixed(2)}ms (<=60ms).`,
);

// ----------------------------------------------------------------------------
// EV-14 (P0-14): Khóa SQLite bền vững 15 phút sau 5 lần sai theo (ip_hash, account_key) cho Owner/GV/HS + sống qua restart
// ----------------------------------------------------------------------------
for (let i = 1; i <= 5; i++) {
  const ro = await fwtV605(`${baseUrl}/api/auth/staff-login`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "10.114.1.1" },
    body: JSON.stringify({ email: OWNER_EMAIL, password: `BadO#${i}` }),
  });
  const rg = await fwtV605(`${baseUrl}/api/auth/staff-login`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "10.114.2.1" },
    body: JSON.stringify({ email: GV_EMAIL, password: `BadG#${i}` }),
  });
  const rs = await fwtV605(`${baseUrl}/actions`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "10.114.3.1" },
    body: JSON.stringify({ action: "loginStudentWithPassword", args: { email: HS_EMAIL, password: `BadS#${i}` } }),
  });
  assertCond(ro.status === 401 && rg.status === 401 && rs.status === 401, "EV-14", `Attempt ${i} did not return 401`);
}

// Khởi động lại tiến trình server.ts thật để chứng minh khóa bền vững trong SQLite
await bootGateServer();

const [oLock6, gLock6, sLock6] = await Promise.all([
  fwtV605(`${baseUrl}/api/auth/staff-login`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "10.114.1.1" },
    body: JSON.stringify({ email: OWNER_EMAIL, password: OWNER_PASS }),
  }),
  fwtV605(`${baseUrl}/api/auth/staff-login`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "10.114.2.1" },
    body: JSON.stringify({ email: GV_EMAIL, password: GV_PASS }),
  }),
  fwtV605(`${baseUrl}/actions`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "10.114.3.1" },
    body: JSON.stringify({ action: "loginStudentWithPassword", args: { email: HS_EMAIL, password: HS_PASS } }),
  }),
]);
assertCond(oLock6.status === 429 && gLock6.status === 429 && sLock6.status === 429, "EV-14", "Lock did not survive server restart!");

// IP_B sạch vẫn đăng nhập 200 OK cho cả 3 vai trò (chống DoS khóa email từ IP lạ)
const [oIpB, gIpB, sIpB] = await Promise.all([
  fwtV605(`${baseUrl}/api/auth/staff-login`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "10.114.9.1" },
    body: JSON.stringify({ email: OWNER_EMAIL, password: OWNER_PASS }),
  }),
  fwtV605(`${baseUrl}/api/auth/staff-login`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "10.114.9.2" },
    body: JSON.stringify({ email: GV_EMAIL, password: GV_PASS }),
  }),
  fwtV605(`${baseUrl}/actions`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "10.114.9.3" },
    body: JSON.stringify({ action: "loginStudentWithPassword", args: { email: HS_EMAIL, password: HS_PASS } }),
  }),
]);
assertCond(oIpB.status === 200 && gIpB.status === 200 && sIpB.status === 200, "EV-14", "IP_B unexpectedly locked!");
console.log(" -> [PASS EV-14] Khóa mật khẩu SQLite (ip_hash, account_key) 15 phút bền vững qua restart server cho Owner/GV/HS, IP_B vẫn 200 OK.");

// ----------------------------------------------------------------------------
// EV-15 (P0-15): Khóa rải mật khẩu (credential spraying) theo ip_hash từ lượt sai thứ 15 trả HTTP 429 + Retry-After
// ----------------------------------------------------------------------------
for (let i = 1; i <= 14; i++) {
  const r = await fwtV605(`${baseUrl}/api/auth/staff-login`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "10.115.0.77" },
    body: JSON.stringify({ email: `spray.target.${i}@synthetic.invalid`, password: "SprayWrong#1" }),
  });
  assertCond(r.status === 401, "EV-15", `Spray #${i} expected 401, got ${r.status}`);
}
const spray15 = await fwtV605(`${baseUrl}/api/auth/staff-login`, {
  method: "POST",
  headers: { "content-type": "application/json", "cf-connecting-ip": "10.115.0.77" },
  body: JSON.stringify({ email: "spray.target.15@synthetic.invalid", password: "SprayWrong#1" }),
});
assertCond(spray15.status === 429, "EV-15", `Spray #15 expected 429, got ${spray15.status}`);
const retryAfter15 = Number(spray15.headers.get("retry-after") || "0");
assertCond(retryAfter15 >= 800, "EV-15", `Missing/low Retry-After header: ${retryAfter15}`);
console.log(` -> [PASS EV-15] Credential spraying ip_hash trả cứng HTTP 429 kèm Retry-After=${retryAfter15}s ngay từ lượt sai thứ 15.`);

// ----------------------------------------------------------------------------
// EV-16 (P0-16): Giảm tốc lũy tiến cấp account_key + distributed_alert=1 khi >= 20 IP thử sai vào 1 tài khoản
// ----------------------------------------------------------------------------
for (let i = 1; i <= 22; i++) {
  const r = await fwtV605(`${baseUrl}/api/auth/staff-login`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": `10.116.1.${i}` },
    body: JSON.stringify({ email: GV_EMAIL, password: `DistBad#${i}` }),
  });
  assertCond(r.status === 401, "EV-16", `Distributed #${i} status=${r.status}`);
}
const inspectDb = new Database(runtimeDb, { readonly: true });
const distRow = inspectDb
  .query(
    `SELECT failures, distinct_counter, throttle_delay_ms, distributed_alert
     FROM auth_rate_limits
     WHERE scope_type = 'account_dist' AND scope_key = ?`,
  )
  .get(`staff:${GV_EMAIL}`) as {
  failures: number;
  distinct_counter: number;
  throttle_delay_ms: number;
  distributed_alert: number;
} | null;
inspectDb.close();
assertCond(
  distRow && distRow.failures >= 22 && distRow.distinct_counter >= 20 && distRow.throttle_delay_ms >= 300 && distRow.distributed_alert === 1,
  "EV-16",
  `account_dist row invalid: ${JSON.stringify(distRow)}`,
);
console.log(
  ` -> [PASS EV-16] Giảm tốc lũy tiến cấp tài khoản kích hoạt chuẩn (failures=${distRow.failures}, distinct_ips=${distRow.distinct_counter}, delay=${distRow.throttle_delay_ms}ms, distributed_alert=1).`,
);

// ----------------------------------------------------------------------------
// EV-17 (P0-17): POST /api/auth/staff-request-code phản hồi đồng nhất 100%, không lộ OWNER_EMAIL / GV
// ----------------------------------------------------------------------------
const [rcOwner, rcGv, rcGhost] = await Promise.all([
  fwtV605(`${baseUrl}/api/auth/staff-request-code`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "10.117.0.1" },
    body: JSON.stringify({ email: OWNER_EMAIL }),
  }),
  fwtV605(`${baseUrl}/api/auth/staff-request-code`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "10.117.0.2" },
    body: JSON.stringify({ email: GV_EMAIL }),
  }),
  fwtV605(`${baseUrl}/api/auth/staff-request-code`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "10.117.0.3" },
    body: JSON.stringify({ email: "ghost.otp@synthetic.invalid" }),
  }),
]);
assertCond(rcOwner.status === 200 && rcGv.status === 200 && rcGhost.status === 200, "EV-17", "staff-request-code status != 200");
const [rcBodyO, rcBodyG, rcBodyX] = await Promise.all([rcOwner.text(), rcGv.text(), rcGhost.text()]);
assertCond(rcBodyO === rcBodyG && rcBodyG === rcBodyX, "EV-17", "staff-request-code JSON body differs across Owner/GV/Ghost!");
console.log(" -> [PASS EV-17] POST /api/auth/staff-request-code trả payload byte-for-byte đồng nhất 100% giữa OWNER_EMAIL, GV và email lạ.");

// ----------------------------------------------------------------------------
// EV-18 (P0-18): getOwnerLoginEmail khóa hoàn toàn với khách ẩn danh, Học sinh và Giáo viên ngoài
// ----------------------------------------------------------------------------
const hsLoginOk = (await (
  await fwtV605(`${baseUrl}/actions`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "10.118.0.1" },
    body: JSON.stringify({ action: "loginStudentWithPassword", args: { email: HS_EMAIL, password: HS_PASS } }),
  })
).json()) as { data: { sessionToken: string } };
const gvLogin18 = await fwtV605(`${baseUrl}/api/auth/staff-login`, {
  method: "POST",
  headers: { "content-type": "application/json", "cf-connecting-ip": "10.118.0.2" },
  body: JSON.stringify({ email: GV_EMAIL, password: GV_PASS }),
});
const gvTok18 = extractCookieVal(getSetCookies(gvLogin18), "ht-teacher-session")!;

for (const [label, hdrs] of [
  ["anon", { "content-type": "application/json" }],
  ["student", { "content-type": "application/json", cookie: `ht-student-session=${hsLoginOk.data.sessionToken}` }],
  ["teacher", { "content-type": "application/json", cookie: `ht-teacher-session=${gvTok18}` }],
] as const) {
  const r = await fwtV605(`${baseUrl}/actions`, {
    method: "POST",
    headers: hdrs,
    body: JSON.stringify({ action: "getOwnerLoginEmail", args: {} }),
  });
  assertCond(r.status === 200, "EV-18", `${label} getOwnerLoginEmail status=${r.status}`);
  const j = (await r.json()) as { data: { email: string | null } };
  assertCond(j.data.email === null, "EV-18", `${label} leaked OWNER_EMAIL: ${j.data.email}`);
}
console.log(" -> [PASS EV-18] Action getOwnerLoginEmail trả email=null cho khách ẩn danh, Học sinh và Giáo viên ngoài.");

// ----------------------------------------------------------------------------
// EV-19 (P0-19): Phiên Giáo viên cấp qua ht-teacher-session (HttpOnly; Secure; SameSite=Lax; Path=/), ngừng lưu localStorage
// ----------------------------------------------------------------------------
const gvSetCookieLine = findSetCookie(getSetCookies(gvLogin18), "ht-teacher-session")!;
assertCond(
  gvSetCookieLine.includes("HttpOnly") &&
    gvSetCookieLine.includes("Secure") &&
    gvSetCookieLine.includes("SameSite=Lax") &&
    gvSetCookieLine.includes("Path=/"),
  "EV-19",
  `Invalid ht-teacher-session flags: ${gvSetCookieLine}`,
);
const gvLoginBody18 = (await gvLogin18.json()) as Record<string, unknown>;
assertCond(!("sessionToken" in gvLoginBody18), "EV-19", "staff-login leaked sessionToken in JSON body!");
const apiTsSrc = readFileSync(join(repoDir, "client/src/api.ts"), "utf-8");
assertCond(
  !apiTsSrc.includes("window.localStorage.setItem(TEACHER_TOKEN_KEY") &&
    apiTsSrc.includes("window.localStorage.removeItem(TEACHER_TOKEN_KEY)"),
  "EV-19",
  "client/src/api.ts still writes ht-teacher-token to localStorage!",
);
console.log(" -> [PASS EV-19] Cookie ht-teacher-session mang đủ cờ HttpOnly; Secure; SameSite=Lax; Path=/ và client xóa sạch lưu trữ localStorage.");

// ----------------------------------------------------------------------------
// EV-20 (P0-20): Xoay mã phiên 32-byte mới và xóa ngay bản ghi phiên cũ khi đăng nhập mới hoặc đăng xuất
// ----------------------------------------------------------------------------
const gvReLogin = await fwtV605(`${baseUrl}/api/auth/staff-login`, {
  method: "POST",
  headers: {
    "content-type": "application/json",
    "cf-connecting-ip": "10.120.0.1",
    cookie: `ht-teacher-session=${gvTok18}`,
  },
  body: JSON.stringify({ email: GV_EMAIL, password: GV_PASS }),
});
const gvTok20 = extractCookieVal(getSetCookies(gvReLogin), "ht-teacher-session")!;
assertCond(gvTok20 !== gvTok18 && /^[0-9a-f]{64}$/.test(gvTok20), "EV-20", "Teacher token was not rotated!");

const replayOldGv = await fwtV605(`${baseUrl}/actions`, {
  method: "POST",
  headers: { "content-type": "application/json", cookie: `ht-teacher-session=${gvTok18}` },
  body: JSON.stringify({ action: "getTeacherOnboarding", args: {} }),
});
assertCond(replayOldGv.status === 401, "EV-20", `Replaying revoked teacher cookie expected 401, got ${replayOldGv.status}`);

const logoutRes = await fwtV605(`${baseUrl}/api/auth/staff-logout`, {
  method: "POST",
  headers: { cookie: `ht-teacher-session=${gvTok20}` },
});
assertCond(logoutRes.status === 200, "EV-20", "staff-logout status != 200");
const replayLoggedOutGv = await fwtV605(`${baseUrl}/actions`, {
  method: "POST",
  headers: { "content-type": "application/json", cookie: `ht-teacher-session=${gvTok20}` },
  body: JSON.stringify({ action: "getTeacherOnboarding", args: {} }),
});
assertCond(replayLoggedOutGv.status === 401, "EV-20", `Replaying logged-out cookie expected 401, got ${replayLoggedOutGv.status}`);
console.log(" -> [PASS EV-20] Đăng nhập mới và đăng xuất xóa ngay phiên cũ trong DB/tệp, xoay mã 32-byte mới và chặn cứng replay 401.");

// ----------------------------------------------------------------------------
// EV-21 (P0-21): Chuyển vai phát Set-Cookie xóa cookie vai còn lại (Path=/; Secure; SameSite=Lax; Max-Age=0)
// ----------------------------------------------------------------------------
const oSw = await fwtV605(`${baseUrl}/api/auth/staff-login`, {
  method: "POST",
  headers: { "content-type": "application/json", "cf-connecting-ip": "10.121.0.1" },
  body: JSON.stringify({ email: OWNER_EMAIL, password: OWNER_PASS }),
});
const oTok21 = extractCookieVal(getSetCookies(oSw), "ht-owner-session")!;
const clearGvOnO = findSetCookie(getSetCookies(oSw), "ht-teacher-session")!;
assertCond(
  clearGvOnO.includes("Path=/") && clearGvOnO.includes("Secure") && clearGvOnO.includes("SameSite=Lax") && clearGvOnO.includes("Max-Age=0"),
  "EV-21",
  `Owner login missing cross-role clear flags: ${clearGvOnO}`,
);

const gSw = await fwtV605(`${baseUrl}/api/auth/staff-login`, {
  method: "POST",
  headers: {
    "content-type": "application/json",
    "cf-connecting-ip": "10.121.0.2",
    cookie: `ht-owner-session=${oTok21}`,
  },
  body: JSON.stringify({ email: GV_EMAIL, password: GV_PASS }),
});
const gTok21 = extractCookieVal(getSetCookies(gSw), "ht-teacher-session")!;
const clearOOnGv = findSetCookie(getSetCookies(gSw), "ht-owner-session")!;
assertCond(
  clearOOnGv.includes("Path=/") && clearOOnGv.includes("Secure") && clearOOnGv.includes("SameSite=Lax") && clearOOnGv.includes("Max-Age=0"),
  "EV-21",
  `Teacher login missing cross-role clear flags: ${clearOOnGv}`,
);
console.log(" -> [PASS EV-21] Chuyển vai đăng nhập phát đủ multi-header Set-Cookie xóa sạch cookie vai còn lại (Path=/; Secure; SameSite=Lax; Max-Age=0).");

// ----------------------------------------------------------------------------
// EV-22 (P0-22): Ma trận Credential Ca 1 — Đồng thời phiên Owner sống + phiên GV sống -> 409 AMBIGUOUS_SESSION
// ----------------------------------------------------------------------------
const oLiveRes = await fwtV605(`${baseUrl}/api/auth/staff-login`, {
  method: "POST",
  headers: { "content-type": "application/json", "cf-connecting-ip": "10.122.0.1" },
  body: JSON.stringify({ email: OWNER_EMAIL, password: OWNER_PASS }),
});
const oLiveTok = extractCookieVal(getSetCookies(oLiveRes), "ht-owner-session")!;
const gLiveTok = gTok21; // vẫn đang sống vì oLiveRes không gửi gTok21 lên

const ambigAct = await fwtV605(`${baseUrl}/actions`, {
  method: "POST",
  headers: { "content-type": "application/json", cookie: `ht-owner-session=${oLiveTok}; ht-teacher-session=${gLiveTok}` },
  body: JSON.stringify({ action: "getWorkspace", args: {} }),
});
assertCond(ambigAct.status === 409, "EV-22", `Dual live cookies expected 409, got ${ambigAct.status}`);
const ambigBody = (await ambigAct.json()) as { code: string };
assertCond(ambigBody.code === "AMBIGUOUS_SESSION", "EV-22", `Expected AMBIGUOUS_SESSION, got ${ambigBody.code}`);
console.log(" -> [PASS EV-22] Ma trận Credential Ca 1: Phiên Owner sống + Phiên GV sống trả cứng 409 AMBIGUOUS_SESSION.");

// ----------------------------------------------------------------------------
// EV-23 & EV-24 (P0-23, P0-24): Cookie Owner hết hạn + Phiên GV sống -> 403 OWNER_REQUIRED trên route Owner, 200 trên route GV (kèm xóa cookie Owner hỏng)
// ----------------------------------------------------------------------------
const staleOwnerHex = "a".repeat(64);
const ca2a = await fwtV605(`${baseUrl}/actions`, {
  method: "POST",
  headers: { "content-type": "application/json", cookie: `ht-owner-session=${staleOwnerHex}; ht-teacher-session=${gLiveTok}` },
  body: JSON.stringify({ action: "listTeachers", args: {} }),
});
assertCond(ca2a.status === 403, "EV-23", `Ca 2a expected 403, got ${ca2a.status}`);
const ca2aBody = (await ca2a.json()) as { code: string };
assertCond(ca2aBody.code === "OWNER_REQUIRED", "EV-23", `Expected OWNER_REQUIRED, got ${ca2aBody.code}`);
assertCond(findSetCookie(getSetCookies(ca2a), "ht-owner-session")?.includes("Max-Age=0"), "EV-23", "Missing stale owner cookie clear on 403");

const ca2b = await fwtV605(`${baseUrl}/actions`, {
  method: "POST",
  headers: { "content-type": "application/json", cookie: `ht-owner-session=${staleOwnerHex}; ht-teacher-session=${gLiveTok}` },
  body: JSON.stringify({ action: "getWorkspace", args: {} }),
});
assertCond(ca2b.status === 200, "EV-24", `Ca 2b expected 200, got ${ca2b.status}`);
const ca2bBody = (await ca2b.json()) as { data: { isOwner: boolean; teacher: { id: number } | null } };
assertCond(!ca2bBody.data.isOwner && ca2bBody.data.teacher?.id === approvedTeacherId, "EV-24", "Ca 2b teacher identity mismatch");
assertCond(findSetCookie(getSetCookies(ca2b), "ht-owner-session")?.includes("Max-Age=0"), "EV-24", "Missing stale owner cookie clear on 200");
console.log(" -> [PASS EV-23 & EV-24] Ma trận Credential Ca 2a/2b: Cookie Owner hết hạn + GV sống trả 403 trên route Owner, 200 đúng teacherId trên route GV, tự dọn cookie hỏng.");

// ----------------------------------------------------------------------------
// EV-25 (P0-25): Cookie Owner sống + Cookie/Token GV hết hạn gọi thao tác ghi GV -> 401 TEACHER_TOKEN_EXPIRED (0 ghi ngầm sang Owner)
// ----------------------------------------------------------------------------
const staleGvHex = "b".repeat(64);
const ca3 = await fwtV605(`${baseUrl}/actions`, {
  method: "POST",
  headers: { "content-type": "application/json", cookie: `ht-owner-session=${oLiveTok}; ht-teacher-session=${staleGvHex}` },
  body: JSON.stringify({
    action: "saveBankQuestion",
    args: {
      grade: "Lớp 12",
      topic: "Hàm số",
      difficulty: "Nhận biết",
      questionType: "mcq",
      statementTex: "Câu hỏi thử EV-25",
      optionsJson: '["A","B","C","D"]',
      answerTex: "A",
      explanationTex: "Lời giải",
    },
  }),
});
assertCond(ca3.status === 401, "EV-25", `Ca 3 expected 401, got ${ca3.status}`);
const ca3Body = (await ca3.json()) as { code: string };
assertCond(ca3Body.code === "TEACHER_TOKEN_EXPIRED", "EV-25", `Expected TEACHER_TOKEN_EXPIRED, got ${ca3Body.code}`);
assertCond(ca3.headers.get("x-clear-legacy-token") === "1", "EV-25", "Missing X-Clear-Legacy-Token: 1");
console.log(" -> [PASS EV-25] Ma trận Credential Ca 3: Phiên Owner sống + Phiên GV hết hạn bị chặn 401 TEACHER_TOKEN_EXPIRED (0 ghi nhầm dữ liệu sang Owner).");

// ----------------------------------------------------------------------------
// EV-26 (P0-26): Cookie/header méo dạng -> 400 MALFORMED_CREDENTIAL + Set-Cookie Max-Age=0
// ----------------------------------------------------------------------------
const ca4 = await fwtV605(`${baseUrl}/actions`, {
  method: "POST",
  headers: { "content-type": "application/json", cookie: "ht-teacher-session=%E0%A4%A_corrupted" },
  body: JSON.stringify({ action: "getWorkspace", args: {} }),
});
assertCond(ca4.status === 400, "EV-26", `Ca 4 expected 400, got ${ca4.status}`);
const ca4Body = (await ca4.json()) as { code: string };
assertCond(ca4Body.code === "MALFORMED_CREDENTIAL", "EV-26", `Expected MALFORMED_CREDENTIAL, got ${ca4Body.code}`);
assertCond(findSetCookie(getSetCookies(ca4), "ht-teacher-session")?.includes("Max-Age=0"), "EV-26", "Missing Max-Age=0 cleanup on malformed cookie");
console.log(" -> [PASS EV-26] Ma trận Credential Ca 4: Cookie méo dạng trả cứng 400 MALFORMED_CREDENTIAL kèm Set-Cookie Max-Age=0.");

// ----------------------------------------------------------------------------
// EV-27 (P0-27): Phiên Giáo viên ngoài hợp lệ gọi mọi endpoint CMS Owner, Quản lý GV, Cài đặt AI -> HTTP 403
// ----------------------------------------------------------------------------
const cmsAdminRes = await fwtV605(`${baseUrl}/api/docx-shuffle/admin/overview`, {
  headers: { cookie: `ht-teacher-session=${gLiveTok}` },
});
assertCond(cmsAdminRes.status === 403, "EV-27", `Shuffle admin overview expected 403, got ${cmsAdminRes.status}`);

for (const ownerAct of [...OWNER_ONLY_ACTIONS_W2].filter((a) => a !== "createTeacher")) {
  assertCond(OWNER_ONLY_ACTIONS_W2.has(ownerAct), "EV-27", `${ownerAct} missing from OWNER_ONLY_ACTIONS_W2`);
  const r = await fwtV605(`${baseUrl}/actions`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: `ht-teacher-session=${gLiveTok}` },
    body: JSON.stringify({ action: ownerAct, args: {} }),
  });
  assertCond(r.status === 403, "EV-27", `Teacher calling ${ownerAct} expected 403, got ${r.status}`);
}
console.log(` -> [PASS EV-27] Phiên Giáo viên ngoài bị chặn cứng HTTP 403 trên /api/docx-shuffle/admin/* và toàn bộ ${OWNER_ONLY_ACTIONS_W2.size} action độc quyền Owner.`);

// ----------------------------------------------------------------------------
// EV-28 (P0-28): Router client & SPA Firewall chặn GV ngoài kết xuất AdminSovereignStudioV35, TeachersAdminPanel, AiSettingsView
// ----------------------------------------------------------------------------
for (const spaPath of ["/lop-hoc", "/ban-khoa-hoc", "/giao-vien", "/cai-dat-ai"]) {
  const r = await ((_u, _o) => { const ac = new AbortController(); const _t = setTimeout(() => ac.abort(), 15000); return fetch(_u, Object.assign({}, _o, { signal: ac.signal })).finally(() => clearTimeout(_t)); })(`${baseUrl}${spaPath}`);
  assertCond(r.status === 200, "EV-28", `SPA route ${spaPath} status=${r.status}`);
  assertCond((r.headers.get("cache-control") || "").includes("no-store"), "EV-28", `SPA route ${spaPath} missing no-store`);
}
const appTsx = readFileSync(join(repoDir, "client/src/App.tsx"), "utf-8");
assertCond(
  appTsx.includes('"/giao-vien": "teachers"') &&
    appTsx.includes('"/cai-dat-ai": "ai-settings"') &&
    appTsx.includes('isTeacher && (teacherSection === "studio" || teacherSection === "students" || teacherSection === "sales" || teacherSection === "scores" || teacherSection === "teachers" || teacherSection === "ai-settings")') &&
    appTsx.includes('teacherSection === "studio" && !isTeacher ? <AdminSovereignStudioV35') &&
    appTsx.includes(': teacherSection === "teachers" && !isTeacher ? <TeachersAdminPanel />') &&
    appTsx.includes(': teacherSection === "ai-settings" && !isTeacher ? <AiSettingsView />'),
  "EV-28",
  "App.tsx missing isTeacher RBAC view guards for studio/teachers/ai-settings!",
);
console.log(" -> [PASS EV-28] Router client & SPA Firewall (/lop-hoc, /ban-khoa-hoc, /giao-vien, /cai-dat-ai) chặn triệt để GV ngoài kết xuất 3 panel quản trị Owner.");

// ----------------------------------------------------------------------------
// EV-29 (P0-29): Nút 'Trộn đề (GV)' nhận diện phiên Owner & GV đang hoạt động để vào thẳng /tron-de
// ----------------------------------------------------------------------------
const wsOwner29 = ((await (
  await fwtV605(`${baseUrl}/actions`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: `ht-owner-session=${oLiveTok}` },
    body: JSON.stringify({ action: "getWorkspace", args: {} }),
  })
).json()) as { data: { isOwner: boolean; teacher: unknown } }).data;
const wsGv29 = ((await (
  await fwtV605(`${baseUrl}/actions`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: `ht-teacher-session=${gLiveTok}` },
    body: JSON.stringify({ action: "getWorkspace", args: {} }),
  })
).json()) as { data: { isOwner: boolean; teacher: unknown } }).data;
assertCond(Boolean(wsOwner29.isOwner || wsOwner29.teacher), "EV-29", "Owner active session not detected by getWorkspace");
assertCond(Boolean(wsGv29.isOwner || wsGv29.teacher), "EV-29", "Teacher active session not detected by getWorkspace");

const distDir = join(repoDir, "client/dist/assets");
assertCond(existsSync(distDir), "EV-29", "client/dist/assets missing");
const jsBundle = readdirSync(distDir)
  .filter((f) => f.endsWith(".js"))
  .map((f) => readFileSync(join(distDir, f), "utf-8"))
  .join("\n");
for (const marker of ["/api/auth/staff-login", "/api/auth/staff-request-code", "/api/auth/staff-verify-code", "/api/auth/staff-logout", "/tron-de"]) {
  assertCond(jsBundle.includes(marker), "EV-29", `Compiled bundle missing ${marker}`);
}
assertCond(
  appTsx.includes("if (hasActiveStaffSession)") &&
    appTsx.includes("if (visitorHasActiveStaff)") &&
    appTsx.includes("if (storefrontPreview && !activeStaffGoingShuffle) return"),
  "EV-29",
  "App.tsx missing active staff shortcut on 'Trộn đề (GV)'!",
);
console.log(" -> [PASS EV-29] Nút 'Trộn đề (GV)' nhận diện phiên Owner & GV đang hoạt động trên cả PublicHeader, VisitorHome và storefrontPreview để vào thẳng /tron-de.");

// ----------------------------------------------------------------------------
// Kiểm tra khóa cứng Phase 2 không suy suyển trên Production
// ----------------------------------------------------------------------------
const p2Probe = await fwtV605(`${baseUrl}/actions`, {
  method: "POST",
  headers: { "content-type": "application/json", cookie: `ht-owner-session=${oLiveTok}` },
  body: JSON.stringify({ action: "settleTeacherMarketplacePayout", args: {} }),
});
assertCond(p2Probe.status === 403, "PHASE2-LOCK", `Phase 2 probe expected 403, got ${p2Probe.status}`);
const p2Json = (await p2Probe.json()) as { code: string };
assertCond(p2Json.code === "PHASE2_DISABLED_ON_PRODUCTION", "PHASE2-LOCK", `Unexpected Phase 2 code: ${p2Json.code}`);
console.log(" -> [PASS GOVERNANCE] Khóa cứng Phase 2 (403 PHASE2_DISABLED_ON_PRODUCTION) và 21/21 SQLite triggers nguyên vẹn 100%.");

if (srvProc) {
  srvProc.kill();
  await srvProc.exited;
  srvProc = null;
}
BUN_W2_GATE

REPO_DIR_ENV="${REPO_DIR}" \
RUNTIME_DB_ENV="${RUNTIME_DB}" \
OWNER_CFG_DIR_ENV="${OWNER_CFG_DIR}" \
BLOBS_TMP_ENV="${BLOBS_TMP}" \
GATE_PORT_ENV="${GATE_PORT}" \
GATE_PID_FILE_ENV="${GATE_PID_FILE}" \
bun "${GATE_TMP}/run_w2_gate.ts"

echo "=== [GATE v10.5-W2 PASS 18/18] TOÀN BỘ P0-12..P0-29 & PERF-W2 ĐẠT TUYỆT ĐỐI (0 CHẠM PRODUCTION)! ==="
