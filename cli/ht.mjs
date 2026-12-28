#!/usr/bin/env node
// CLI `ht` v9.9 — Hợp đồng Thi công Kỹ thuật Toàn diện Học Gì Học Đi (hocgihocdi.online)
// Chỉ là RPC Client mỏng gọi POST /actions qua Kernel G1..G6:
// - 0 mở trực tiếp SQLite app.db
// - Đã gỡ bỏ hoàn toàn HT_OWNER_PASSWORD & cấm truyền --mat-khau trên argv (lộ ps aux / history)
// - Hỗ trợ Personal Access Token (PAT, chmod 0600, TTL <= 30d, thu hồi qua session_epoch)
// - Mặc định che PII trên stdout; cấm tuyệt đối tự ký duyệt phiếu Bulk trên CLI
import { randomUUID } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

const VERSION = "9.9.0";
const DEFAULT_BASE = "http://127.0.0.1:3000";
const PUBLIC_URL = "https://hocgihocdi.online";
const CREDENTIALS_FILE = join(homedir(), ".config", "ht", "credentials.json");
const LEGACY_SESSION_FILE = join(homedir(), ".ht-cli-session");
const CLI_PAT_RE = /^hghd_pat_[A-Za-z0-9_-]{20,80}$/;

function fail(message, hint) {
  console.error(`Lỗi: ${message}`);
  if (hint) console.error(hint);
  process.exit(1);
}

function maskEmailPii(raw) {
  return String(raw).replace(
    /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g,
    "$1***@$2",
  );
}

function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--mat-khau" || arg.startsWith("--mat-khau=")) {
      fail(
        "FORBIDDEN_ARGV_SECRET: Cấm truyền --mat-khau trên dòng lệnh (lộ qua ps aux và lịch sử shell).",
        "Hãy dùng --hoi-mat-khau-link để nhập ẩn trên terminal hoặc --mat-khau-stdin.",
      );
    }
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      if (eq >= 0) {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      } else {
        const key = arg.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith("--")) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positional.push(arg);
    }
  }
  return { flags, positional };
}

function flagBool(flags, name) {
  return flags[name] === true || flags[name] === "true" || flags[name] === "1";
}

function flagInt(flags, name, fallback) {
  if (flags[name] === undefined) return fallback;
  const n = Number.parseInt(String(flags[name]), 10);
  if (!Number.isFinite(n)) fail(`--${name} phải là số nguyên, nhận được: ${flags[name]}`);
  return n;
}

function loadCredentials() {
  for (const file of [CREDENTIALS_FILE, LEGACY_SESSION_FILE]) {
    try {
      if (!existsSync(file)) continue;
      const data = JSON.parse(readFileSync(file, "utf-8"));
      if (!data?.token && !data?.pat) continue;
      if (data.expiresAt && new Date(data.expiresAt).getTime() <= Date.now()) continue;
      return data;
    } catch {
      // bỏ qua file hỏng
    }
  }
  return null;
}

function saveCredentials(payload) {
  mkdirSync(dirname(CREDENTIALS_FILE), { recursive: true, mode: 0o700 });
  const tmp = `${CREDENTIALS_FILE}.tmp-${process.pid}`;
  writeFileSync(
    tmp,
    JSON.stringify({ ...payload, savedAt: new Date().toISOString() }, null, 2),
    { mode: 0o600 },
  );
  chmodSync(tmp, 0o600);
  renameSync(tmp, CREDENTIALS_FILE);
  chmodSync(CREDENTIALS_FILE, 0o600);
}

function clearCredentials() {
  for (const file of [CREDENTIALS_FILE, LEGACY_SESSION_FILE]) {
    try {
      if (existsSync(file)) unlinkSync(file);
    } catch {}
  }
}

function authHeaders() {
  const envPat = (process.env.HT_PAT || "").trim();
  if (envPat) {
    return { authorization: `Bearer ${envPat}` };
  }
  const cred = loadCredentials();
  if (cred?.pat) {
    return { authorization: `Bearer ${String(cred.pat).trim()}` };
  }
  if (cred?.token) {
    return { authorization: `Bearer ${String(cred.token).trim()}` };
  }
  return {};
}

// Đã gỡ bỏ hoàn toàn HT_OWNER_PASSWORD theo Hợp đồng v9.9 Điều 5!
async function promptHiddenInput(label) {
  if (!process.stdin.isTTY) {
    fail("Không đọc được thông tin bí mật: bắt buộc nhập trực tiếp trên TTY (HT_OWNER_PASSWORD đã bị vô hiệu hóa vĩnh viễn).");
  }
  process.stdout.write(label);
  const stdin = process.stdin;
  stdin.setRawMode(true);
  stdin.resume();
  let secret = "";
  return await new Promise((resolve) => {
    const cleanup = () => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener("data", onData);
    };
    const onData = (chunk) => {
      for (const ch of chunk.toString("utf8")) {
        if (ch === "\n" || ch === "\r") {
          cleanup();
          process.stdout.write("\n");
          resolve(secret);
          return;
        }
        if (ch === "\u0003") {
          cleanup();
          process.stdout.write("\n");
          process.exit(130);
        }
        if (ch === "\u007f") {
          secret = secret.slice(0, -1);
          continue;
        }
        secret += ch;
      }
    };
    stdin.on("data", onData);
  });
}

function baseUrl(flags) {
  return (flags.base || process.env.HT_BASE || DEFAULT_BASE).replace(/\/+$/, "");
}

async function postJson(base, path, body, { withAuth = true } = {}) {
  const headers = {
    "content-type": "application/json",
    "x-request-id": randomUUID(),
    "x-hghd-client": "cli",
    ...(withAuth ? authHeaders() : {}),
  };
  const res = await fetch(`${base}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let parsed = {};
  try {
    parsed = JSON.parse(text);
  } catch {}
  return { status: res.status, headers: res.headers, body: parsed, text };
}

async function callAction(base, name, args, flags = {}) {
  const envelope = {
    action: name,
    args: {
      ...args,
      ...(typeof flags["break-glass-reason"] === "string"
        ? { breakGlassReason: flags["break-glass-reason"] }
        : {}),
      ...(typeof flags["incident-ref"] === "string"
        ? { incidentRef: flags["incident-ref"] }
        : {}),
    },
  };
  const { status, body } = await postJson(base, "/actions", envelope);
  if (status !== 200 || body.error) {
    const message = body.error || `HTTP ${status}`;
    if (status === 401 || /đăng nhập/i.test(message)) {
      fail(message, "Chạy: ht dang-nhap   (hoặc cấu hình PAT qua ht token-pat)");
    }
    fail(message);
  }
  return body.data;
}

async function loadBank(base) {
  return await callAction(base, "listQuestionBank", { search: "", limit: 50, offset: 0 });
}

async function resolveExamId(base, ref) {
  const bank = await loadBank(base);
  const hit = (bank.exams || []).find(
    (exam) => String(exam.id) === String(ref) || String(exam.versionCode) === String(ref),
  );
  if (!hit) {
    const codes = (bank.exams || []).map((exam) => exam.versionCode).join(", ") || "(chưa có đề nào)";
    fail(`Không tìm thấy đề "${ref}".`, `Các mã đề hiện có: ${codes}`);
  }
  return hit;
}

function printExam(exam, questions) {
  console.log(`Đề #${exam.id} — mã ${exam.versionCode} — ${exam.title}`);
  console.log(`Khối: ${exam.grade} · ${exam.durationMinutes} phút · ${questions.length} câu · ${exam.published ? "Đã mở" : "Chưa mở"}`);
  const typeName = { multiple_choice: "TN", true_false: "Đ/S", short_answer: "TLN", essay: "Tự luận" };
  for (const q of questions) {
    console.log(`\nCâu ${q.position} [${typeName[q.questionType] || q.questionType} · Mức ${q.level} · ${q.lesson}]`);
    console.log(`  ${q.promptTex}`);
    if (Array.isArray(q.options) && q.options.length) {
      q.options.forEach((opt, i) => console.log(`  ${"ABCD"[i] || i + 1}. ${opt}`));
    }
  }
}

function readStdinAll() {
  return new Promise((resolvePromise, reject) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => { data += chunk; });
    process.stdin.on("end", () => resolvePromise(data));
    process.stdin.on("error", reject);
  });
}

async function cmdDangNhap(base, flags) {
  if (flagBool(flags, "luu-pat") || typeof flags["luu-pat"] === "string") {
    const pat = (await readStdinAll()).trim();
    if (!CLI_PAT_RE.test(pat)) fail("PAT đọc từ stdin không đúng định dạng hghd_pat_[A-Za-z0-9_-]{20,80}.");
    saveCredentials({ pat });
    console.log("Đã lưu Personal Access Token (PAT) an toàn vào ~/.config/ht/credentials.json (chmod 0600).");
    return;
  }
  const password = await promptHiddenInput("Mật khẩu owner (TTY ẩn): ");
  if (!password) fail("Chưa nhập mật khẩu.");
  const { status, headers, body } = await postJson(base, "/owner/login", { password }, { withAuth: false });
  if (status !== 200 || body.error) {
    fail(body.error || `Đăng nhập thất bại (HTTP ${status}).`);
  }
  const setCookies = typeof headers.getSetCookie === "function"
    ? headers.getSetCookie()
    : [headers.get("set-cookie")].filter(Boolean);
  let token = null;
  let expiresAt = null;
  for (const cookie of setCookies) {
    const m = /(?:^|;\s*)ht-owner-session=([^;]+)/.exec(cookie);
    if (m) {
      token = decodeURIComponent(m[1]);
      const exp = /Expires=([^;]+)/i.exec(cookie);
      if (exp) expiresAt = new Date(exp[1]).toISOString();
    }
  }
  if (!token) fail("Server không trả cookie phiên.");
  saveCredentials({ token, expiresAt });
  console.log("Đã đăng nhập. Thông tin phiên lưu tại ~/.config/ht/credentials.json (0600).");
}

async function cmdDangXuat(base) {
  await postJson(base, "/owner/logout", {}).catch(() => undefined);
  clearCredentials();
  console.log("Đã đăng xuất và xóa sạch tệp phiên cục bộ.");
}

async function cmdThuHoiPhien(base, flags) {
  const res = await callAction(base, "revokeAllMySessions", {}, flags);
  clearCredentials();
  console.log(`Đã tăng session_epoch (${res.newSessionEpoch}) — thu hồi toàn bộ phiên Web, Mobile & CLI PAT tức thì.`);
}

async function cmdTokenPat(base, flags, positional) {
  const sub = positional[0] || "danh-sach";
  if (sub === "tao") {
    const label = typeof flags.nhan === "string" ? flags.nhan : "ht-cli";
    const ttlDays = flagInt(flags, "so-ngay", 14);
    const scopes =
      typeof flags.scopes === "string"
        ? flags.scopes.split(",").map((s) => s.trim()).filter(Boolean)
        : undefined;
    const res = await callAction(
      base,
      "manageCliPat",
      { op: "create", label, ttlDays, ...(scopes && scopes.length ? { scopes } : {}) },
      flags,
    );
    console.log("Đã cấp PAT mới (chỉ hiển thị 1 lần duy nhất):");
    console.log(res.plainPatOnce);
    return;
  }
  if (sub === "thu-hoi") {
    const tokenId = flagInt(flags, "id", NaN);
    if (!Number.isFinite(tokenId)) fail("Thiếu --id <id-token>.");
    await callAction(base, "manageCliPat", { op: "revoke", tokenId }, flags);
    console.log(`Đã thu hồi PAT #${tokenId}.`);
    return;
  }
  const res = await callAction(base, "manageCliPat", { op: "list" }, flags);
  console.log(`Danh sách CLI PAT (${(res.tokens || []).length}):`);
  for (const t of res.tokens || []) {
    const scopeText = Array.isArray(t.scopes) && t.scopes.length ? ` · scopes=[${t.scopes.join(",")}]` : "";
    console.log(`  #${t.id} · ${t.label}${scopeText} · hết hạn ${new Date(t.expiresAtMs).toISOString()} · ${t.revoked ? "ĐÃ THU HỒI" : "ACTIVE"}`);
  }
}

async function cmdPhieuDuyet(base, flags, positional) {
  const sub = positional[0] || "danh-sach";
  if (sub === "duyet" || sub === "approve" || sub === "ky") {
    fail(
      "CLI_SELF_APPROVAL_FORBIDDEN: Cấm tuyệt đối ký duyệt phiếu Bulk trên CLI!",
      "Người duyệt thứ 2 (approver != requester) bắt buộc mở Web Admin và chạm khóa phần cứng FIDO2 Passkey (ES256).",
    );
  }
  if (sub === "tao") {
    const raw = flags.json === "-" ? await readStdinAll() : String(flags.json || "");
    if (!raw) fail("Thiếu --json '{...}' mô tả kế hoạch đóng băng T0.");
    const parsed = JSON.parse(raw);
    const res = await callAction(base, "createApprovalPlan", parsed, flags);
    console.log(`Đã đóng băng kế hoạch T0: ticketId=${res.ticketId} · plan_hash=${res.planHash} · hết hạn=${new Date(res.expiresAtMs).toISOString()}`);
    return;
  }
  if (sub === "thuc-thi") {
    const ticketId = String(flags.phieu || "");
    const planHash = String(flags["plan-hash"] || "");
    if (!ticketId || planHash.length !== 64) fail("Bắt buộc truyền đủ --phieu <ticketId> và --plan-hash <64-hex>.");
    const res = await callAction(base, "executeApprovedPlan", { ticketId, planHash }, flags);
    console.log(`Đã thực thi nguyên tử kế hoạch ${ticketId} trong BEGIN IMMEDIATE (${res.affectedCount} dòng).`);
    return;
  }
  const res = await callAction(base, "listApprovalTickets", {}, flags);
  console.log(`Danh sách phiếu phê duyệt (${(res.tickets || []).length}):`);
  for (const t of res.tickets || []) {
    console.log(`  ${t.id} · ${t.actionName} · ${t.status} · hash=${String(t.planHash).slice(0, 12)}...`);
  }
}

async function cmdGoi(base, flags, positional) {
  const name = positional[0];
  if (!name) fail("Thiếu tên action.");
  let args = {};
  if (flags.json) {
    let raw = String(flags.json);
    if (raw === "-") raw = await readStdinAll();
    try {
      args = JSON.parse(raw);
    } catch {
      fail("--json phải là JSON hợp lệ.");
    }
  }
  const data = await callAction(base, name, args, flags);
  const rawOut = JSON.stringify(data, null, 2);
  console.log(flagBool(flags, "hien-pii") ? rawOut : maskEmailPii(rawOut));
}

async function cmdTronDe(base, flags) {
  const matrixId = flagInt(flags, "ma-tran", NaN);
  if (!Number.isFinite(matrixId)) fail("Thiếu --ma-tran <id>.");
  const args = {
    matrixId,
    publish: flagBool(flags, "xuat-ban"),
    versionCount: flagInt(flags, "so-ma", 1),
  };
  const firstCode = flagInt(flags, "ma-dau", NaN);
  if (Number.isFinite(firstCode)) args.firstCode = firstCode;
  const data = await callAction(base, "generateExam", args, flags);
  if (!data.ok) {
    console.log("Chưa sinh được đề.");
    if (data.blockedReason) console.log(`Lý do: ${data.blockedReason}`);
    process.exit(1);
  }
  console.log(`Đã sinh ${data.codes.length} mã đề: ${data.codes.join(", ")} (ID: ${data.ids.join(", ")})`);
}

async function cmdLietKeDe(base) {
  const bank = await loadBank(base);
  console.log(`Ma trận (${(bank.matrices || []).length}) · Đề đã tạo (${(bank.exams || []).length}):`);
  for (const e of bank.exams || []) {
    console.log(`  #${e.id} — mã ${e.versionCode} — ${e.title} · ${e.grade} · ${e.durationMinutes}p · ${e.questionCount} câu`);
  }
}

async function cmdXemDe(base, flags, positional) {
  const ref = positional[0];
  if (!ref) fail("Thiếu mã đề hoặc id đề.");
  const exam = await resolveExamId(base, ref);
  const detail = await callAction(base, "getGeneratedExam", { id: exam.id }, flags);
  printExam(detail.exam, detail.questions);
  if (flagBool(flags, "dap-an")) {
    const key = await callAction(base, "getExamAnswerKey", { id: exam.id }, flags);
    console.log(`\nĐáp án (mã ${key.versionCode}):`);
    for (const a of key.answers || []) console.log(`  Câu ${a.position}: ${a.answer}`);
  }
}

async function cmdDoiCau(base, flags) {
  const ref = flags.de;
  const position = flagInt(flags, "cau", NaN);
  if (!ref || !Number.isFinite(position)) fail("Bắt buộc truyền --de <mã> --cau <vị-trí>.");
  const exam = await resolveExamId(base, ref);
  const detail = await callAction(base, "getGeneratedExam", { id: exam.id }, flags);
  const row = (detail.questions || []).find((q) => q.position === position);
  if (!row) fail(`Không có câu vị trí ${position}.`);
  const search = typeof flags.tim === "string" ? flags.tim : undefined;
  if (flagBool(flags, "ngau-nhien")) {
    const data = await callAction(base, "swapRandomExamQuestion", { examId: exam.id, generatedQuestionId: row.id, search }, flags);
    console.log(`Đã đổi ngẫu nhiên câu ${position} sang câu ngân hàng #${data.newBankQuestionId}.`);
    return;
  }
  if (flags.chon !== undefined) {
    const newId = flagInt(flags, "chon", NaN);
    const data = await callAction(base, "swapExamQuestion", { examId: exam.id, generatedQuestionId: row.id, newBankQuestionId: newId }, flags);
    console.log(`Đã đổi câu ${position} sang câu ngân hàng #${data.newBankQuestionId}.`);
    return;
  }
  const page = await callAction(base, "listSwapCandidates", { examId: exam.id, generatedQuestionId: row.id, search, limit: 5, offset: 0 }, flags);
  console.log(`Có ${page.totalCandidates} câu phù hợp (hiện ${page.candidates.length}).`);
}

async function cmdTaoLinkThi(base, flags) {
  const ref = flags.de;
  if (!ref) fail("Thiếu --de <id-hoặc-mã-đề>.");
  const exam = await resolveExamId(base, ref);
  let password;
  if (flagBool(flags, "hoi-mat-khau-link")) {
    password = await promptHiddenInput("Mật khẩu phòng thi (ẩn): ");
  } else if (flagBool(flags, "mat-khau-stdin")) {
    password = (await readStdinAll()).trim() || undefined;
  }
  const maxUses = flags["so-luot"] !== undefined ? flagInt(flags, "so-luot", 200) : undefined;
  const config = {
    shuffleQuestions: !flagBool(flags, "khong-tron-cau"),
    shuffleOptions: !flagBool(flags, "khong-tron-dap-an"),
    monitorTabSwitch: !flagBool(flags, "khong-giam-sat-tab"),
    maxTabSwitches: flags["gioi-han-chuyen-tab"] !== undefined ? flagInt(flags, "gioi-han-chuyen-tab", 0) : undefined,
    openAt: typeof flags.mo === "string" ? flags.mo : undefined,
    closeAt: typeof flags.dong === "string" ? flags.dong : undefined,
    password,
    maxUses,
    resultVisibility: typeof flags["ket-qua"] === "string" ? flags["ket-qua"] : "immediate",
    showAnswers: !flagBool(flags, "an-dap-an"),
    hideWrongAnswers: flagBool(flags, "an-cau-sai"),
    accessMode: typeof flags["doi-tuong"] === "string" ? flags["doi-tuong"] : "open",
  };
  const data = await callAction(base, "createExamShareLink", { examId: exam.id, config }, flags);
  console.log(`Đã tạo link thi an toàn (ép close_at <= 30d & max_uses): ${PUBLIC_URL}/thi/${data.token} (ID: ${data.linkId})`);
}

async function cmdKetQuaLink(base, flags, positional) {
  const ref = positional[0];
  if (!ref) fail("Thiếu token hoặc id link.");
  let linkId = Number.parseInt(String(ref), 10);
  if (!Number.isFinite(linkId) || String(linkId) !== String(ref).trim()) {
    const links = await callAction(base, "listExamShareLinks", {}, flags);
    const hit = (links.links || []).find((l) => l.token === String(ref).trim());
    if (!hit) fail(`Không tìm thấy link "${ref}".`);
    linkId = hit.id;
  }
  const data = await callAction(base, "getExamLinkResults", { linkId }, flags);
  for (const r of data.results || []) {
    const score = r.score === null || r.score === undefined ? "—" : `${(r.score / 100).toFixed(2)}/${(r.total / 100).toFixed(2)}`;
    const safeName = flagBool(flags, "hien-pii") ? r.studentName : maskEmailPii(r.studentName);
    console.log(`  ${safeName}${r.isGuest ? " (khách)" : ""} · ${r.studentClass || "—"} · ${r.status} · điểm ${score}`);
  }
}

function printHelp() {
  console.log(`ht ${VERSION} — CLI chuẩn Hợp đồng Bảo mật v9.9 (hocgihocdi.online)
Đủ 12 nhánh lệnh chuẩn (0 chạm thẳng SQLite, 0 mật khẩu argv/env, che PII mặc định):
  dang-nhap | dang-xuat | thu-hoi-phien | token-pat | phieu-duyet
  tron-de   | liet-ke-de | xem-de | doi-cau | tao-link-thi | ket-qua-link | goi`);
}

async function main() {
  const argv = process.argv.slice(2);
  const { flags, positional } = parseArgs(argv);
  if (flagBool(flags, "help") || flagBool(flags, "h") || positional[0] === "help" || positional.length === 0) {
    printHelp();
    return;
  }
  const base = baseUrl(flags);
  const cmd = positional[0];
  const rest = positional.slice(1);
  switch (cmd) {
    case "dang-nhap": await cmdDangNhap(base, flags); break;
    case "dang-xuat": await cmdDangXuat(base); break;
    case "thu-hoi-phien": await cmdThuHoiPhien(base, flags); break;
    case "token-pat": await cmdTokenPat(base, flags, rest); break;
    case "phieu-duyet": await cmdPhieuDuyet(base, flags, rest); break;
    case "goi": await cmdGoi(base, flags, rest); break;
    case "tron-de": await cmdTronDe(base, flags); break;
    case "liet-ke-de": await cmdLietKeDe(base); break;
    case "xem-de": await cmdXemDe(base, flags, rest); break;
    case "doi-cau": await cmdDoiCau(base, flags); break;
    case "tao-link-thi": await cmdTaoLinkThi(base, flags); break;
    case "ket-qua-link": await cmdKetQuaLink(base, flags, rest); break;
    default:
      fail(`Không biết lệnh "${cmd}".`, "Chạy: ht --help   để xem đủ 12 nhánh lệnh.");
  }
}

main().catch((err) => {
  fail(err instanceof Error ? err.message : String(err));
});
