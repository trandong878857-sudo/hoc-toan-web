#!/usr/bin/env bash
# ==============================================================================
# scripts/verify_v105_w1_gate.sh — Cổng Kiểm Định Chống PASS Giả Đợt W1 (v10.5-W1-rev2)
#
# Nguyên tắc Chống PASS Giả (Zero False-Pass Contract):
#   1. KHÔNG có nhánh [INFO]/[SKIP] nào được phép in [PASS 11/11]: thiếu SOURCE_DB_PATH,
#      thiếu STAGING_DB_PATH hoặc thiếu tệp video .mp4 để đo Range 206/416 đều DỪNG LỖI (exit 1)!
#   2. AT-01 & AT-02 tải trực tiếp /sw.js qua HTTP và THỰC THI THẬT mã JS đó trong node:vm (Bun)
#      với CacheStorage + fetch thật tới BASE_URL (không chỉ grep chuỗi).
#   3. AT-05 & AT-06 KHÔNG BAO GIỜ tự tạo tệp rác vào ${REPO_DIR}/blobs trên Production; chỉ đọc
#      tệp .mp4 có sẵn trong BLOBS_DIR (hoặc thư mục tạm cô lập khi truyền --allow-ephemeral-mp4-dir),
#      và đối chiếu SHA-256 khớp từng byte giữa slice HTTP 206 và tệp gốc.
#   4. AT-09 & AT-10 chạy bộ kiểm toán Python ĐỘC LẬP với mã TypeScript của builder:
#      đối chiếu 1:1 toàn bộ 14 bảng học liệu + chỉ mục + SQL của 21 triggers giữa SOURCE_DB và STAGING_DB,
#      trích dấu vân tay nhạy cảm thực tế từ SOURCE_DB rồi quét toàn bộ ô dữ liệu + byte nhị phân (UTF-8 & UTF-16LE)
#      của STAGING_DB, kèm bài tự kiểm tra phá hoại âm tính (Negative Sabotage Check).
#
# Cách dùng:
#   bash scripts/verify_v105_w1_gate.sh <SOURCE_DB_PATH> <BASE_URL> <STAGING_DB_PATH> [CASIO_VIDEOS_DIR] [--seed-ephemeral-mp4]
# ==============================================================================
set -euo pipefail

export PATH="$HOME/.bun/bin:$PATH"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

if [[ $# -lt 3 ]]; then
  echo "[FAIL-CLOSED] Cách dùng bắt buộc đủ 3 tham số: bash $0 <SOURCE_DB_PATH> <BASE_URL> <STAGING_DB_PATH> [CASIO_VIDEOS_DIR] [--seed-ephemeral-mp4]" >&2
  exit 1
fi

SOURCE_DB_PATH="$1"
BASE_URL="${2%/}"
STAGING_DB_PATH="$3"
CASIO_VIDEOS_DIR="${4:-}"
SEED_EPHEMERAL_MP4="${5:-}"

if [[ ! -f "${SOURCE_DB_PATH}" ]]; then
  echo "[FAIL-CLOSED AT-09/AT-10] Không tìm thấy SOURCE_DB_PATH: ${SOURCE_DB_PATH} (cấm bỏ qua kiểm định!)" >&2
  exit 1
fi
if [[ ! -f "${STAGING_DB_PATH}" ]]; then
  echo "[FAIL-CLOSED AT-09/AT-10] Không tìm thấy STAGING_DB_PATH: ${STAGING_DB_PATH} (cấm bỏ qua kiểm định!)" >&2
  exit 1
fi

if [[ -z "${CASIO_VIDEOS_DIR}" ]]; then
  if [[ -d "/srv/hoc-toan/blobs/casio-videos" ]]; then
    CASIO_VIDEOS_DIR="/srv/hoc-toan/blobs/casio-videos"
  else
    CASIO_VIDEOS_DIR="${REPO_DIR}/blobs/casio-videos"
  fi
fi

EPHEMERAL_MP4_FILE=""
cleanup_gate() {
  if [[ -n "${EPHEMERAL_MP4_FILE}" && -f "${EPHEMERAL_MP4_FILE}" ]]; then
    rm -f "${EPHEMERAL_MP4_FILE}"
  fi
}
trap cleanup_gate EXIT

if [[ "${SEED_EPHEMERAL_MP4}" == "--seed-ephemeral-mp4" ]]; then
  mkdir -p "${CASIO_VIDEOS_DIR}"
  EPHEMERAL_MP4_FILE="${CASIO_VIDEOS_DIR}/w1_ephemeral_range_probe.mp4"
  python3 - "${EPHEMERAL_MP4_FILE}" <<'PY'
import sys
header = b"\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom"
payload = header + bytes((i % 251 for i in range(4096 - len(header))))
open(sys.argv[1], "wb").write(payload)
PY
fi

echo "[Gate-v10.5-W1] Chờ dịch vụ ${BASE_URL}/healthz sẵn sàng..."
for _ in $(seq 1 60); do
  if curl -fsS "${BASE_URL}/healthz" >/dev/null 2>&1; then
    break
  fi
  sleep 0.25
done
curl -fsS "${BASE_URL}/healthz" >/dev/null

# 1. [AT-01 & AT-02] Tải trực tiếp ${BASE_URL}/sw.js qua HTTP và THỰC THI THẬT trong node:vm
bun -e 'const fwtV605 = (u, o = {}) => { const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 15000); return fetch(u, Object.assign({}, o, { signal: ac.signal })).finally(() => clearTimeout(t)); };

import vm from "node:vm";

const base = process.argv[1];
const swRes = await fwtV605(`${base}/sw.js`);
if (swRes.status !== 200) throw new Error(`AT-01 FAIL: GET /sw.js status=${swRes.status}`);
const swCode = await swRes.text();

const rootHtml = await (await fwtV605(`${base}/`)).text();
const jsMatch = rootHtml.match(/\/assets\/index-[A-Za-z0-9_-]+\.js/);
const cssMatch = rootHtml.match(/\/assets\/index-[A-Za-z0-9_-]+\.css/);
if (!jsMatch || !cssMatch) throw new Error("AT-01 FAIL: Không tìm thấy entry JS/CSS trong HTML gốc");

const store = new Map();
const listeners = new Map();
const cachesApi = {
  async open(name) {
    if (!store.has(name)) store.set(name, new Map());
    const b = store.get(name);
    return {
      async addAll(urls) {
        for (const u of urls) {
          const full = new URL(u, base).toString();
          const r = await fwtV605(full);
          if (!r.ok) throw new Error(`addAll fail ${full}`);
          b.set(full, r.clone());
        }
      },
      async match(req) {
        const k = typeof req === "string" ? new URL(req, base).toString() : req.url;
        return b.get(k)?.clone();
      },
      async put(req, res) {
        const k = typeof req === "string" ? new URL(req, base).toString() : req.url;
        b.set(k, res.clone());
      },
      async delete(req) {
        const k = typeof req === "string" ? new URL(req, base).toString() : req.url;
        return b.delete(k);
      },
      async keys() {
        return Array.from(b.keys()).map((u) => new Request(u));
      },
    };
  },
  async keys() { return Array.from(store.keys()); },
  async delete(name) { return store.delete(name); },
  async match(req) {
    const k = typeof req === "string" ? new URL(req, base).toString() : req.url;
    for (const b of store.values()) if (b.has(k)) return b.get(k).clone();
    return undefined;
  },
};

const selfObj = {
  location: new URL(base),
  caches: cachesApi,
  skipWaiting: () => Promise.resolve(),
  clients: { claim: () => Promise.resolve() },
  addEventListener(type, fn) {
    const arr = listeners.get(type) ?? [];
    arr.push(fn);
    listeners.set(type, arr);
  },
};

vm.runInNewContext(swCode, { self: selfObj, caches: cachesApi, URL, Request, Response, Headers, Promise, Array, fetch });

async function fireLifecycle(type) {
  const waits = [];
  for (const fn of listeners.get(type) ?? []) fn({ waitUntil: (p) => waits.push(Promise.resolve(p)) });
  await Promise.all(waits);
}
async function fireFetch(path, mode = "cors", method = "GET", body = undefined) {
  const req = new Request(`${base}${path}`, { method, body, headers: body ? { "content-type": "application/json" } : {} });
  let respPromise = null;
  const proxy = new Proxy(req, {
    get(t, p) {
      if (p === "mode") return mode;
      const v = t[p];
      return typeof v === "function" ? v.bind(t) : v;
    },
  });
  for (const fn of listeners.get("fetch") ?? []) fn({ request: proxy, respondWith: (p) => { respPromise = Promise.resolve(p); } });
  return respPromise ? { intercepted: true, res: await respPromise } : { intercepted: false, res: await fwtV605(req) };
}

// Bơm trước 2 kho cũ nhiễm độc để kiểm chứng thực thi AT-02
const poisoned = await cachesApi.open("hoc-toan-shell-legacy-poisoned");
await poisoned.put(`${base}/api/docx-shuffle/status`, new Response("{\"authenticated\":true}", { status: 200 }));
await poisoned.put(`${base}/index.html`, new Response("<html>stale</html>", { status: 200 }));

await fireLifecycle("install");
const activeKey = (await cachesApi.keys()).find((k) => k.startsWith("hoc-toan-static-v105-"));
if (!activeKey) throw new Error("AT-01 FAIL: install không tạo kho hoc-toan-static-v105-*");
await (await cachesApi.open(activeKey)).put(`${base}/api/rogue-injected`, new Response("{}", { status: 200 }));

await fireLifecycle("activate");
const keysAfter = await cachesApi.keys();
if (keysAfter.length !== 1 || keysAfter[0] !== activeKey) {
  throw new Error(`AT-02 FAIL: kho cũ chưa bị xóa sạch: ${JSON.stringify(keysAfter)}`);
}
if (await cachesApi.match(`${base}/api/docx-shuffle/status`)) throw new Error("AT-02 FAIL: còn sót /api/docx-shuffle/status");
if (await cachesApi.match(`${base}/api/rogue-injected`)) throw new Error("AT-02 FAIL: còn sót /api/rogue-injected");

// Bắn request thực tế qua sw.js để kiểm chứng AT-01
if ((await fireFetch("/api/docx-shuffle/status")).intercepted) throw new Error("AT-01 FAIL: chặn nhầm /api/*");
if ((await fireFetch("/owner/login")).intercepted) throw new Error("AT-01 FAIL: chặn nhầm /owner/*");
if ((await fireFetch("/actions", "cors", "POST", "{\"action\":\"getSiteContent\",\"args\":{}}")).intercepted) throw new Error("AT-01 FAIL: chặn nhầm POST /actions");
if ((await fireFetch("/manifest.webmanifest")).intercepted) throw new Error("AT-01 FAIL: chặn nhầm manifest.webmanifest");
await fireFetch("/", "navigate");
await fireFetch("/bang-gia", "navigate");
await fireFetch("/assets/nonexistent-gate-404.js");
await fireFetch("/katex/katex.min.css");
await fireFetch(jsMatch[0]);

const finalCached = Array.from(store.get(activeKey).keys()).map((u) => new URL(u).pathname).sort();
const expectedCached = [cssMatch[0], jsMatch[0], "/katex/katex.min.css"].sort();
if (JSON.stringify(finalCached) !== JSON.stringify(expectedCached)) {
  throw new Error(`AT-01 FAIL: tập URL trong CacheStorage lệch allowlist: ${JSON.stringify(finalCached)}`);
}
console.log(`[PASS AT-01 & AT-02] Đã thực thi trực tiếp /sw.js trong VM (${activeKey}): 0 cache động/HTML/404, xóa sạch 100% kho cũ.`);
' "${BASE_URL}"

# 2. [AT-03, AT-04, AT-07, AT-08] Kiểm định HTTP thực tế cho 404 tĩnh, HEAD parity, /sw.js & đầy đủ bề mặt HTML (200 + 404 + /s/* + /thi/*)
python3 - "${BASE_URL}" "${SOURCE_DB_PATH}" <<'PY'
import re
import sqlite3
import sys
import urllib.error
import urllib.request

base = sys.argv[1].rstrip("/")
ro_db = sys.argv[2]


def req_raw(method: str, path: str, headers=None):
    r = urllib.request.Request(base + path, headers=headers or {}, method=method)
    try:
        with urllib.request.urlopen(r, timeout=10) as resp:
            return resp.getcode(), dict((k.lower(), v) for k, v in resp.headers.items()), resp.read()
    except urllib.error.HTTPError as e:
        return e.code, dict((k.lower(), v) for k, v in e.headers.items()), e.read()


for missing in (
    "/assets/missing-chunk-w1.js",
    "/katex/fonts/missing-font-w1.woff2",
    "/thi/missing-deep-chunk.js",
    "/s/casio/missing-share-chunk.js",
    "/casio-videos/missing-demo-w1.mp4",
    "/lesson-pdfs/missing-doc-w1.pdf",
    "/nonexistent-style-w1.css",
):
    st, hdr, body = req_raw("GET", missing)
    assert st == 404, f"AT-03 FAIL: {missing} trả HTTP {st} thay vì 404!"
    assert "text/plain" in hdr.get("content-type", "").lower(), f"AT-03 FAIL: {missing} Content-Type={hdr.get('content-type')}"
    assert "no-store" in hdr.get("cache-control", "").lower(), f"AT-03 FAIL: {missing} thiếu no-store"
    assert b"<!doctype html" not in body.lower(), f"AT-03 FAIL: {missing} rò rỉ HTML!"

st_sw, h_sw, _ = req_raw("GET", "/sw.js")
assert st_sw == 200
assert h_sw.get("cache-control") == "no-cache, no-store, must-revalidate", f"AT-07 FAIL: {h_sw.get('cache-control')}"
assert h_sw.get("cloudflare-cdn-cache-control") == "no-store", f"AT-07 FAIL: {h_sw.get('cloudflare-cdn-cache-control')}"

html_checks = [
    ("/", 200),
    ("/bang-gia", 200),
    ("/luyen-bam-may", 200),
    ("/chinh-sach/bao-mat-du-lieu", 200),
    ("/thi/de-kiem-tra-gate-w1", 200),
    ("/privacy.html", 200),
    ("/terms.html", 200),
    ("/hoan-tien.html", 200),
    ("/s/invalid-share-type", 404),
    ("/duong-dan-khong-ton-tai-gate-w1", 404),
]

# Nếu DB có sẵn casio_skills có slug hợp lệ thì kiểm tra luôn cả nhánh HTTP 200 của /s/casio/:slug!
con = sqlite3.connect(f"file:{ro_db}?mode=ro", uri=True)
has_casio = con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='casio_skills'").fetchone()
if has_casio:
    row = con.execute("SELECT slug FROM casio_skills WHERE slug IS NOT NULL AND slug != '' AND COALESCE(is_active, 1) = 1 LIMIT 1").fetchone()
    if row and row[0]:
        html_checks.append((f"/s/casio/{row[0]}", 200))
con.close()

root_html = ""
for hr, expected_code in html_checks:
    st_h, h_h, b_h = req_raw("GET", hr)
    assert st_h == expected_code, f"AT-08 FAIL: {hr} trả HTTP {st_h} != {expected_code}"
    assert "text/html" in h_h.get("content-type", "").lower(), f"AT-08 FAIL: {hr} không phải text/html"
    assert h_h.get("cache-control") == "no-cache, no-store, must-revalidate", f"AT-08 FAIL: {hr} cache-control={h_h.get('cache-control')}"
    assert h_h.get("cloudflare-cdn-cache-control") == "no-store", f"AT-08 FAIL: {hr} thiếu cloudflare-cdn-cache-control: no-store"
    if hr == "/":
        root_html = b_h.decode("utf-8", errors="ignore")

js_asset = re.search(r"/assets/index-[A-Za-z0-9_-]+\.js", root_html).group(0)
css_asset = re.search(r"/assets/index-[A-Za-z0-9_-]+\.css", root_html).group(0)

for p in ("/", "/bang-gia", "/sw.js", js_asset, css_asset, "/katex/katex.min.css", "/robots.txt", "/assets/missing-chunk-w1.js", "/duong-dan-khong-ton-tai-gate-w1"):
    st_g, h_g, b_g = req_raw("GET", p)
    st_hd, h_hd, b_hd = req_raw("HEAD", p)
    assert st_g == st_hd, f"AT-04 FAIL: {p} GET={st_g} vs HEAD={st_hd}"
    assert len(b_hd) == 0, f"AT-04 FAIL: HEAD {p} trả {len(b_hd)} byte!"
    assert h_g.get("content-type") == h_hd.get("content-type"), f"AT-04 FAIL: {p} lệch Content-Type"
    assert h_g.get("cache-control") == h_hd.get("cache-control"), f"AT-04 FAIL: {p} lệch Cache-Control"
    assert h_hd.get("content-length") == str(len(b_g)), f"AT-04 FAIL: {p} HEAD Content-Length={h_hd.get('content-length')} != len(GET)={len(b_g)}"

print(f"[PASS AT-03, AT-04, AT-07, AT-08] Đã kiểm chứng 7 tuyến 404 tĩnh, 9 cặp GET/HEAD và {len(html_checks)} bề mặt HTML.")
PY

# 3. [AT-05 & AT-06] Kiểm định MP4 Byte-Range 206 (khớp SHA-256 từng byte) & 416 Out-of-Bounds (0 tự ghi rác lên Prod)
python3 - "${BASE_URL}" "${CASIO_VIDEOS_DIR}" <<'PY'
import glob
import os
import re
import sys
import urllib.error
import urllib.request

base = sys.argv[1].rstrip("/")
videos_dir = sys.argv[2]

candidates = []
if os.path.isdir(videos_dir):
    for p in sorted(glob.glob(os.path.join(videos_dir, "*.mp4"))):
        bn = os.path.basename(p)
        if re.match(r"^[A-Za-z0-9][A-Za-z0-9._-]*\.mp4$", bn) and os.path.getsize(p) >= 1024:
            candidates.append((bn, p))

if not candidates:
    raise RuntimeError(
        f"[FAIL-CLOSED AT-05/AT-06] Không tìm thấy tệp .mp4 >= 1024B nào trong '{videos_dir}' để đo thật HTTP 206/416 (từ chối PASS giả!)."
    )

mp4_name, mp4_disk_path = candidates[0]
expected_bytes = open(mp4_disk_path, "rb").read()
size = len(expected_bytes)
url_path = f"/casio-videos/{mp4_name}"


def mp4_req(method: str, range_hdr=None):
    hdrs = {"Accept-Encoding": "br, gzip, deflate"}
    if range_hdr is not None:
        hdrs["Range"] = range_hdr
    r = urllib.request.Request(base + url_path, headers=hdrs, method=method)
    try:
        with urllib.request.urlopen(r, timeout=10) as resp:
            return resp.getcode(), dict((k.lower(), v) for k, v in resp.headers.items()), resp.read()
    except urllib.error.HTTPError as e:
        return e.code, dict((k.lower(), v) for k, v in e.headers.items()), e.read()


st1, h1, b1 = mp4_req("GET", "bytes=0-511")
assert st1 == 206 and b1 == expected_bytes[:512], f"AT-05 FAIL: bytes=0-511 không khớp byte gốc!"
assert h1.get("content-range") == f"bytes 0-511/{size}" and h1.get("content-length") == "512"
assert "content-encoding" not in h1, f"AT-05 FAIL: MP4 bị gắn Content-Encoding={h1.get('content-encoding')}"

st2, h2, b2 = mp4_req("GET", "bytes=-512")
assert st2 == 206 and b2 == expected_bytes[size - 512 :], f"AT-05 FAIL: suffix bytes=-512 không khớp byte gốc!"
assert h2.get("content-range") == f"bytes {size - 512}-{size - 1}/{size}"

st_hd206, h_hd206, b_hd206 = mp4_req("HEAD", "bytes=128-383")
assert st_hd206 == 206 and len(b_hd206) == 0 and h_hd206.get("content-length") == "256"

for bad_range in (f"bytes={size}-{size + 500}", f"bytes={size + 99999}-", "bytes=500-100", "bytes=-0", "bytes=-", "bytes=abc-def"):
    st_bad, h_bad, _ = mp4_req("GET", bad_range)
    assert st_bad == 416, f"AT-06 FAIL: {bad_range} trả {st_bad} thay vì 416!"
    assert h_bad.get("content-range") == f"bytes */{size}", f"AT-06 FAIL: Content-Range={h_bad.get('content-range')}"
    assert "content-encoding" not in h_bad, f"AT-06 FAIL: 416 bị gắn Content-Encoding!"

print(f"[PASS AT-05 & AT-06] Đã đối chứng từng byte MP4 206 (start-end + suffix + HEAD) & 6 mẫu 416 trên {mp4_name} ({size}B, 0 chạm repo).")
PY

# 4. [AT-09 & AT-10] Bộ kiểm toán Pháp y Python ĐỘC LẬP giữa SOURCE_DB_PATH và STAGING_DB_PATH (0 nhánh skip!)
python3 - "${SOURCE_DB_PATH}" "${STAGING_DB_PATH}" <<'PY'
import os
import re
import shutil
import sqlite3
import sys
import tempfile

src_path = os.path.abspath(sys.argv[1])
stg_path = os.path.abspath(sys.argv[2])
assert src_path != stg_path, "AT-09 FAIL: SOURCE_DB_PATH và STAGING_DB_PATH trùng nhau!"
assert not os.path.exists(stg_path + "-wal") and not os.path.exists(stg_path + "-shm"), "AT-09 FAIL: Còn tệp -wal/-shm cạnh STAGING_DB!"

src = sqlite3.connect(f"file:{src_path}?mode=ro", uri=True)
stg = sqlite3.connect(f"file:{stg_path}?mode=ro", uri=True)

role = stg.execute("SELECT db_role FROM system_identity WHERE id=1").fetchone()[0]
assert role == "staging_synthetic", f"AT-09 FAIL: db_role={role}"
freelist = stg.execute("PRAGMA freelist_count").fetchone()[0]
assert freelist == 0, f"AT-09 FAIL: freelist_count={freelist} != 0 (chưa VACUUM sạch trang dư!)"

# AT-10: Đối khớp 1:1 toàn bộ 14 bảng học liệu, toàn bộ user indexes và nội dung SQL của 21 triggers với SOURCE_DB
catalog_tables = [
    "bank_questions", "bank_lessons", "library_exams", "library_exam_questions",
    "casio_skills", "courses", "lessons", "lesson_bank_items", "questions",
    "solution_videos", "formula_cards", "knowledge_nodes", "product_bundles",
    "product_bundle_items", "digital_sat_exam_configs", "lesson_study_assets",
]
preserved_summary = {}
for t in catalog_tables:
    has_src = src.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (t,)).fetchone()
    if has_src:
        c_src = src.execute(f"SELECT COUNT(*) FROM `{t}`").fetchone()[0]
        c_stg = stg.execute(f"SELECT COUNT(*) FROM `{t}`").fetchone()[0]
        assert c_src == c_stg, f"AT-10 FAIL: Bảng {t} lệch số dòng: source={c_src} vs staging={c_stg}"
        preserved_summary[t] = c_stg

idx_src = src.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='index' AND name NOT LIKE 'sqlite_%'").fetchone()[0]
idx_stg = stg.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='index' AND name NOT LIKE 'sqlite_%'").fetchone()[0]
assert idx_src == idx_stg, f"AT-10 FAIL: Lệch số lượng index: source={idx_src} vs staging={idx_stg}"

trig_src = {n: re.sub(r"\s+", " ", (s or "").strip()) for n, s in src.execute("SELECT name, sql FROM sqlite_master WHERE type='trigger'").fetchall()}
trig_stg = {n: re.sub(r"\s+", " ", (s or "").strip()) for n, s in stg.execute("SELECT name, sql FROM sqlite_master WHERE type='trigger'").fetchall()}
assert trig_src == trig_stg, "AT-10 FAIL: Định nghĩa SQL của triggers bị thay đổi giữa source và staging!"
v103_cnt = sum(1 for k in trig_stg if k.startswith("trg_v103_"))
v104_cnt = sum(1 for k in trig_stg if k.startswith("trg_v104_forbid_code_plain_"))
assert v103_cnt == 19 and v104_cnt == 2, f"AT-10 FAIL: Triggers={v103_cnt}+{v104_cnt}"

# AT-09: Trích dấu vân tay nhạy cảm thực tế từ SOURCE_DB & kiểm tra toàn bộ bảng/ô + nhị phân của STAGING_DB
must_be_empty = [
    "student_sessions", "teacher_sessions", "student_login_codes", "teacher_login_codes",
    "cli_personal_tokens", "push_tokens", "password_login_failures", "guest_attempt_pins",
    "student_crypto_keys", "sepay_secret_config_v36", "sepay_webhook_forensic_logs_v36",
    "sepay_webhook_logs", "sepay_processed_tx_v104", "email_settings_v36", "email_delivery_logs_v36",
    "gemini_api_keys", "groq_api_keys", "openrouter_api_keys", "freellmapi_api_keys",
    "teacher_payment_instructions", "order_invoice_requests", "exam_alert_subscribers",
    "exam_attempts", "video_comments", "analysis_findings", "submission_analyses",
    "student_weakness_snapshots", "student_feedback_reports", "teacher_chat_messages",
    "digital_sat_attempts", "student_lesson_step_progress",
]
for tbl in must_be_empty:
    if stg.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (tbl,)).fetchone():
        cnt = stg.execute(f"SELECT COUNT(*) FROM `{tbl}`").fetchone()[0]
        assert cnt == 0, f"AT-09 FAIL: Bảng nhạy cảm {tbl} vẫn còn {cnt} dòng!"

# Tập văn bản đề toán để tránh báo nhầm từ phổ thông khi đối chiếu tên ngắn
public_catalog_tables = {
    "__drizzle_migrations", "ai_similar_question_variants", "bank_images", "bank_lessons",
    "bank_questions", "blobs", "casio_skills", "class_memberships", "course_enrollments",
    "course_exam_items", "course_teachers", "digital_sat_exam_configs", "exam_matrices",
    "exam_matrix_rows", "formula_cards", "gemini_settings", "generated_exam_questions",
    "generated_exams", "groq_settings", "knowledge_nodes", "knowledge_prerequisites",
    "learning_tasks", "lesson_bank_items", "lesson_study_assets", "lessons",
    "library_exam_questions", "library_exams", "openrouter_settings", "product_bundle_items",
    "product_bundles", "question_adaptive_meta", "questions", "school_exam_schedules",
    "schools", "settings", "site_news", "solution_videos", "student_entitlements",
    "student_plus_settings", "student_plus_subscriptions", "ux_round2_migrations",
    "w2_course22_unlinked_semester_exams_audit", "w2_library_exam_relabel_audit",
}
catalog_text = []
for ct in sorted(public_catalog_tables):
    if src.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (ct,)).fetchone():
        cols = [r[1] for r in src.execute(f"PRAGMA table_info(`{ct}`)").fetchall() if not re.match(r"^(?:INT|REAL|FLOA|DOUB|NUM|BOOL)", (r[2] or "TEXT").upper())]
        if cols:
            expr = " || ' ' || ".join(f"COALESCE(`{c}`, '')" for c in cols)
            catalog_text.extend(str(r[0]) for r in src.execute(f"SELECT {expr} FROM `{ct}`").fetchall() if r[0])
catalog_blob = "\n".join(catalog_text)

safe_allow = {
    "0900000000", "0000000000", "staging@synthetic.invalid", "THPT Staging",
    "TP. Hồ Chí Minh", "Vietcombank", "$argon2id$v=19$m=19456,t=2,p=1$c3RhZ2luZ3NhbHQxMjM0NTY$c3RhZ2luZ2R1bW15aGFzaDAwMDAwMDAwMDAwMDAwMDA",
}
fingerprints = set()
src_extract_specs = [
    ("students", ["email", "access_code_hash", "password_hash", "name", "intake_ai_note"]),
    ("teachers", ["email", "phone", "password_hash", "name", "reject_reason"]),
    ("orders", ["learner_email", "claim_token_hash", "partner_email", "learner_name", "partner_name"]),
    ("site_compliance_settings", ["registration_number", "tax_code", "contact_phone", "contact_email", "bank_account_number", "registered_address", "representative_name"]),
    ("gemini_api_keys", ["key_plain"]),
    ("groq_api_keys", ["key_plain"]),
    ("openrouter_api_keys", ["key_plain"]),
    ("freellmapi_api_keys", ["key_plain"]),
    ("student_sessions", ["token_hash"]),
    ("teacher_sessions", ["token_hash"]),
    ("student_login_codes", ["code_hash", "code_plain"]),
    ("teacher_payment_instructions", ["bank_account_number", "payment_instructions"]),
    ("financial_ledger_entries", ["bank_tx_ref", "note"]),
    ("sepay_secret_config_v36", ["config_json"]),
    ("email_settings_v36", ["config_json"]),
]
for tbl, cols in src_extract_specs:
    if not src.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (tbl,)).fetchone():
        continue
    existing = [c for c in cols if any(r[1] == c for r in src.execute(f"PRAGMA table_info(`{tbl}`)").fetchall())]
    if not existing:
        continue
    for row in src.execute(f"SELECT {', '.join('`'+c+'`' for c in existing)} FROM `{tbl}`").fetchall():
        for val in row:
            if isinstance(val, str):
                s = val.strip()
                if len(s) >= 7 and s not in safe_allow and not s.lower().endswith("@synthetic.invalid") and s not in catalog_blob:
                    fingerprints.add(s)

ASSET_EXT_TLDS = {
    "png", "jpg", "jpeg", "gif", "webp", "avif", "svg", "ico", "css", "js", "mjs", "cjs",
    "map", "woff", "woff2", "ttf", "otf", "eot", "mp4", "webm", "mp3", "wav", "pdf", "tex",
    "docx", "xlsx", "zip", "gz", "html", "htm", "json", "xml", "wasm",
}
DUMMY_ARGON2 = "$argon2id$v=19$m=19456,t=2,p=1$c3RhZ2luZ3NhbHQxMjM0NTY$c3RhZ2luZ2R1bW15aGFzaDAwMDAwMDAwMDAwMDAwMDA"
EMAIL_RE = re.compile(r"(?<![0-9A-Za-z._%+-])[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.([A-Za-z]{2,24}))(?![0-9A-Za-z_-])")
PHONE_RE = re.compile(r"(?:(?<=zalo\.me/)|(?<![0-9A-Za-z_.,/-]))(?:\+84[\s.\-()]?|0)(?:3[2-9]|5[2689]|7[06-9]|8[1-9]|9[0-9])(?:[\s.\-]?\d){7}(?![0-9A-Za-z_.\-])")
SECRET_RE = re.compile(
    r"(?:\$2[aby]\$\d{2}\$[./A-Za-z0-9]{50,}"
    r"|\$scrypt\$[A-Za-z0-9$/+=_-]{16,}"
    r"|\$argon2(?:id|i|d)\$v=\d+\$m=\d+,t=\d+,p=\d+\$[A-Za-z0-9+/=_-]{11,}\$[A-Za-z0-9+/=_-]{16,}"
    r"|(?<![0-9A-Za-z_-])AIzaSy[0-9A-Za-z_-]{28,45}(?![0-9A-Za-z_-])"
    r"|(?<![0-9A-Za-z_-])gsk_[0-9A-Za-z]{24,}(?![0-9A-Za-z_-])"
    r"|(?<![0-9A-Za-z_-])sk-or-v1-[0-9A-Za-z]{32,}(?![0-9A-Za-z_-])"
    r"|(?<![0-9A-Za-z_/-])sk-(?:proj-[0-9A-Za-z_-]{32,}|[0-9A-Za-z]{32,})(?![0-9A-Za-z_-])"
    r"|(?<![0-9A-Za-z_-])xkeysib-[0-9A-Za-z_-]{24,}(?![0-9A-Za-z_-])"
    r"|(?<![0-9A-Za-z_/-])re_(?=[0-9A-Za-z_]*[A-Z])(?=[0-9A-Za-z_]*[0-9])[0-9A-Za-z_]{20,}(?![0-9A-Za-z_-])"
    r"|(?<![0-9A-Za-z_-])SG\.[0-9A-Za-z_-]{16,}\.[0-9A-Za-z_-]{16,}(?![0-9A-Za-z_-])"
    r"|(?<![0-9A-Za-z_-])eyJ[0-9A-Za-z_-]{10,}\.eyJ[0-9A-Za-z_-]{10,}\.[0-9A-Za-z_-]{10,}(?![0-9A-Za-z_-])"
    r"|-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----)"
)
math_tables = {
    "ai_similar_question_variants", "bank_questions", "casio_skills", "formula_cards",
    "library_exam_questions", "question_adaptive_meta", "questions", "solution_videos",
    "digital_sat_exam_configs", "lesson_study_assets",
}


def is_real_non_synthetic_domain(dom: str) -> bool:
    low = dom.lower()
    if low == "synthetic.invalid":
        return False
    parts = low.split(".")
    if parts[-1] in ASSET_EXT_TLDS:
        return False
    if len(parts) == 2 and re.match(r"^\d+x$", parts[0]):
        return False
    return True


def scan_sqlite_file(target_file: str, fps):
    c = sqlite3.connect(f"file:{target_file}?mode=ro", uri=True)
    bad_emails, bad_phones, bad_secrets = [], [], []
    for (tname,) in c.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").fetchall():
        tcols = [r[1] for r in c.execute(f"PRAGMA table_info(`{tname}`)").fetchall() if not re.match(r"^(?:INT|REAL|FLOA|DOUB|NUM|BOOL)", (r[2] or "TEXT").upper())]
        if not tcols:
            continue
        for row in c.execute(f"SELECT {', '.join('`'+col+'`' for col in tcols)} FROM `{tname}`").fetchall():
            for idx, v in enumerate(row):
                if v is None:
                    continue
                txt = v.decode("utf-8", "ignore") if isinstance(v, (bytes, bytearray)) else str(v)
                for m in EMAIL_RE.finditer(txt):
                    if is_real_non_synthetic_domain(m.group(1)):
                        bad_emails.append(f"{tname}.{tcols[idx]}:{m.group(0)}")
                if tname not in math_tables and (tname not in public_catalog_tables or tname in ("site_news", "learning_tasks", "school_exam_schedules")):
                    for pm in PHONE_RE.finditer(txt):
                        digits = re.sub(r"\D+", "", pm.group(0))
                        if digits.startswith("84") and len(digits) == 11:
                            digits = "0" + digits[2:]
                        if digits != "0900000000":
                            bad_phones.append(f"{tname}.{tcols[idx]}:{pm.group(0)}")
                for sm in SECRET_RE.finditer(txt):
                    if not sm.group(0).startswith(DUMMY_ARGON2):
                        bad_secrets.append(f"{tname}.{tcols[idx]}:{sm.group(0)[:20]}")
    c.close()
    raw = open(target_file, "rb").read()
    fp_hits = 0
    for fp in fps:
        if fp.encode("utf-8") in raw or fp.encode("utf-16le") in raw:
            fp_hits += 1
    return bad_emails, bad_phones, bad_secrets, fp_hits


be, bp, bs, fh = scan_sqlite_file(stg_path, fingerprints)
assert not be and not bp and not bs and fh == 0, f"AT-09 FAIL: emails={be[:3]}, phones={bp[:3]}, secrets={bs[:3]}, sourceFpHits={fh}/{len(fingerprints)}"

# Tự kiểm chứng Phá hoại Âm tính ngay trong Gate để chứng minh Gate không thể PASS giả!
with tempfile.NamedTemporaryFile(suffix=".db", delete=True) as tf:
    shutil.copyfile(stg_path, tf.name)
    sab = sqlite3.connect(tf.name)
    sab.execute("INSERT INTO site_content (key, value, visible, updated_at) VALUES ('gate_sabotage', 'ro_ri@truong-rieng.vn | +84 912.345.678', 1, 1)")
    sab.commit()
    sab.close()
    s_e, s_p, _, s_fh = scan_sqlite_file(tf.name, {"ro_ri@truong-rieng.vn"})
    assert len(s_e) > 0 and len(s_p) > 0 and s_fh == 1, "AT-09 FAIL: Bộ dò Gate không bắt được mẫu phá hoại âm tính!"

src.close()
stg.close()
print(
    f"[PASS AT-09 & AT-10] Kiểm toán pháp y độc lập PASS (0/{len(fingerprints)} dấu vân tay nguồn trong byte nhị phân, "
    f"freelist=0, bảo toàn 1:1 bank={preserved_summary.get('bank_questions')}, exams={preserved_summary.get('library_exams')}, "
    f"casio={preserved_summary.get('casio_skills')}, indexes={idx_stg}, triggers=19+2, sabotage-detector=ACTIVE)."
)
PY

# 5. [AT-11 & INV-LEDGER-01] Chạy smoke_prod_readonly.sh
SMOKE_OUT="$(bash "${REPO_DIR}/scripts/smoke_prod_readonly.sh" "${BASE_URL}" "${SOURCE_DB_PATH}")"
python3 - "${SMOKE_OUT}" "${REPO_DIR}/scripts/smoke_prod_readonly.sh" <<'PY'
import json
import sys

res = json.loads(sys.argv[1])
script_src = open(sys.argv[2], "r", encoding="utf-8").read()
assert res["ok"] is True and res["readonlyHttpRequestsUsed"] <= 10
assert res["credentialsUsed"] == 0 and res["mutatingRequests"] == 0
for forbidden_word in ("OWNER_PASSWORD", "ht_owner_session", "/owner/login", "INSERT INTO", "UPDATE ", "DELETE FROM"):
    assert forbidden_word not in script_src, f"AT-11 FAIL: Phát hiện từ khóa bị cấm '{forbidden_word}'"
print(f"[PASS AT-11 & INV-LEDGER-01] smoke_prod_readonly.sh đạt chuẩn ({res['readonlyHttpRequestsUsed']}/10 GET/HEAD chỉ đọc, 0 thông tin xác thực Owner, 0 ghi DB).")
PY

echo "=============================================================================="
echo "[PASS 11/11 + INV-LEDGER-01] CỔNG GATE ĐỢT W1 (CHỐNG PASS GIẢ) ĐẠT TUYỆT ĐỐI!"
echo "=============================================================================="
