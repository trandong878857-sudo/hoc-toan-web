// Cụm HTTP API chuyển đổi & kết xuất công thức MathType (Equation.DSMT4) trên Debian 13:
//   GET  /api/mathtype/status       -> Kiểm tra engine Equation.DSMT4, LibreOffice & bộ 23 font MathType 6.9d
//   POST /api/mathtype/inspect      -> Đếm công thức MathType / Word Equation (OMML) / TeX ($...$) trong file .docx
//   POST /api/mathtype/convert-docx -> Chuyển mọi công thức OMML & TeX trong .docx bất kỳ sang MathType thật (+ tuỳ chọn PDF qua LibreOffice)
//   POST /api/mathtype/tex-to-docx  -> Dựng file Word (.docx) chứa công thức MathType trực tiếp từ nguồn LaTeX (.tex)
//
// Xác thực linh hoạt cho cả Giao diện Web lẫn kết nối Server-to-Server:
//   - Cookie phiên Owner hoặc header `x-teacher-token` / `?teacherToken=` của Giáo viên đã duyệt, HOẶC
//   - Header `X-API-Key` (hoặc `Authorization: Bearer <key>`) khớp biến môi trường `MATHTYPE_API_KEY` (hoặc `TRONDE_API_KEY`).

import { spawn } from "node:child_process";
import { timingSafeEqual } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { convertDocToDocxIfNeeded } from "../docConvert";
import {
  convertDocxToMathtype,
  convertTexDocumentToMathtypeDocx,
  inspectDocxFormulas,
} from "../docxMathtypeConvert";

const MATHTYPE_API_KEY = (process.env.MATHTYPE_API_KEY ?? process.env.TRONDE_API_KEY ?? "").trim();
const MAX_UPLOAD_BYTES = 35 * 1024 * 1024; // 35 MB

const EXPECTED_MATHTYPE_FONTS = [
  "MT Extra",
  "Symbol Tiger",
  "Euclid",
  "Euclid Symbol",
  "Euclid Extra",
  "Euclid Math One",
  "Euclid Math Two",
  "Euclid Fraktur",
];

function jsonRes(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...(extraHeaders ?? {}) },
  });
}

function safeCompareSecret(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, "utf-8");
  const b = Buffer.from(expected, "utf-8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function hasValidMathtypeApiKey(req: Request): boolean {
  if (!MATHTYPE_API_KEY) return false;
  const xKey = (req.headers.get("x-api-key") ?? "").trim();
  if (xKey && safeCompareSecret(xKey, MATHTYPE_API_KEY)) return true;
  const auth = (req.headers.get("authorization") ?? "").trim();
  if (auth.toLowerCase().startsWith("bearer ")) {
    const token = auth.slice(7).trim();
    if (token && safeCompareSecret(token, MATHTYPE_API_KEY)) return true;
  }
  return false;
}

interface HostEnvStatus {
  checkedAt: number;
  libreofficeAvailable: boolean;
  libreofficeVersion: string;
  mathtypeFontsInstalled: boolean;
  installedFontFamilies: string[];
  missingFontFamilies: string[];
}

let cachedHostStatus: HostEnvStatus | null = null;

async function runCmdCapture(cmd: string[], timeoutMs = 8000, keepHome = false): Promise<{ code: number; stdout: string }> {
  const bin = cmd[0];
  if (!bin) return { code: -1, stdout: "" };
  return new Promise((resolve) => {
    try {
      const homeDir = keepHome && process.env.HOME ? process.env.HOME : "/tmp";
      const child = spawn(bin, cmd.slice(1), {
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, HOME: homeDir, TMPDIR: "/tmp" },
      });
      const chunks: Buffer[] = [];
      let settled = false;
      const finish = (code: number, stdout: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ code, stdout: stdout.trim() });
      };
      const timer = setTimeout(() => {
        try {
          child.kill("SIGKILL");
        } catch {
          // ignore
        }
        finish(-1, "");
      }, timeoutMs);
      child.stdout?.on("data", (d: Buffer) => chunks.push(Buffer.from(d)));
      child.on("error", () => finish(-1, ""));
      child.on("close", (code) => finish(code ?? -1, Buffer.concat(chunks).toString("utf-8")));
    } catch {
      resolve({ code: -1, stdout: "" });
    }
  });
}

let bundledFontsBootstrapped = false;

async function ensureBundledRepoFontsRegistered(): Promise<void> {
  if (bundledFontsBootstrapped || process.platform === "win32") return;
  bundledFontsBootstrapped = true;
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    const repoFontsDir = resolve(here, "../../../scripts/mathtype-fonts");
    if (!existsSync(repoFontsDir)) return;
    const ttfNames = readdirSync(repoFontsDir).filter((n) => n.toLowerCase().endsWith(".ttf"));
    if (ttfNames.length < 8) return;
    if (existsSync("/usr/local/share/fonts/mathtype/mtextra.ttf")) return;

    const homeBase = process.env.HOME && process.env.HOME !== "/" ? process.env.HOME : "/tmp";
    const userFontDir = join(homeBase, ".local/share/fonts/mathtype");
    const fontConfDir = join(homeBase, ".config/fontconfig/conf.d");
    mkdirSync(userFontDir, { recursive: true });
    mkdirSync(fontConfDir, { recursive: true });
    for (const name of ttfNames) {
      const dst = join(userFontDir, name);
      if (!existsSync(dst)) copyFileSync(join(repoFontsDir, name), dst);
    }
    const confPath = join(fontConfDir, "65-mathtype.conf");
    if (!existsSync(confPath)) {
      writeFileSync(
        confPath,
        `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd"><fontconfig><dir>${userFontDir}</dir><alias binding="same"><family>Symbol</family><prefer><family>Symbol Tiger</family><family>Euclid Symbol</family></prefer></alias><alias binding="same"><family>MT Extra</family><prefer><family>MT Extra</family><family>Mt Extra Tiger</family></prefer></alias><alias binding="same"><family>Times New Roman</family><prefer><family>Liberation Serif</family></prefer></alias></fontconfig>`,
        "utf-8",
      );
    }
    await runCmdCapture(["fc-cache", "-f", userFontDir], 8000, true);
  } catch {
    // non-fatal best effort inside container/host
  }
}

export async function probeMathtypeHostStatus(forceRefresh = false): Promise<HostEnvStatus> {
  await ensureBundledRepoFontsRegistered();
  if (!forceRefresh && cachedHostStatus && Date.now() - cachedHostStatus.checkedAt < 60_000) {
    return cachedHostStatus;
  }
  const [loRes, fcRes] = await Promise.all([
    runCmdCapture(["soffice", "--version"], 6000, false),
    runCmdCapture(["fc-list", ":", "family"], 6000, true),
  ]);
  const libreofficeAvailable = loRes.code === 0 && loRes.stdout.length > 0;
  const libreofficeVersion = libreofficeAvailable ? (loRes.stdout.split(/\r?\n/)[0] ?? "").trim() : "";

  const fcLower = fcRes.stdout.toLowerCase();
  const installedFontFamilies: string[] = [];
  const missingFontFamilies: string[] = [];
  for (const fam of EXPECTED_MATHTYPE_FONTS) {
    if (fcLower.includes(fam.toLowerCase())) {
      installedFontFamilies.push(fam);
    } else {
      missingFontFamilies.push(fam);
    }
  }

  cachedHostStatus = {
    checkedAt: Date.now(),
    libreofficeAvailable,
    libreofficeVersion,
    mathtypeFontsInstalled: installedFontFamilies.includes("MT Extra") && installedFontFamilies.length >= 6,
    installedFontFamilies,
    missingFontFamilies,
  };
  return cachedHostStatus;
}

/**
 * Kết xuất tệp .docx sang .pdf qua LibreOffice Writer headless trên Debian 13
 * với profile cô lập tạm thời trong /tmp để tránh khoá profile khi chạy song song.
 */
export async function renderDocxToPdfViaLibreOffice(docxBytes: Uint8Array): Promise<Uint8Array | null> {
  await ensureBundledRepoFontsRegistered();
  const workDir = mkdtempSync(join(tmpdir(), "hoc-toan-mt-lo-"));
  const profileDir = join(workDir, "profile");
  const inPath = join(workDir, "document.docx");
  const outPath = join(workDir, "document.pdf");
  try {
    writeFileSync(inPath, docxBytes);
    const loCode = await new Promise<number>((resolve) => {
      try {
        const child = spawn(
          "soffice",
          [
            `-env:UserInstallation=file://${profileDir}`,
            "--headless",
            "--nologo",
            "--nolockcheck",
            "--norestore",
            "--convert-to",
            "pdf",
            "--outdir",
            workDir,
            inPath,
          ],
          {
            stdio: ["ignore", "ignore", "pipe"],
            env: {
              ...process.env,
              HOME: "/tmp",
              TMPDIR: "/tmp",
              ...(process.env.HOME ? { XDG_DATA_HOME: `${process.env.HOME}/.local/share` } : {}),
            },
          },
        );
        let settled = false;
        const done = (c: number) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(c);
        };
        const timer = setTimeout(() => {
          try {
            child.kill("SIGKILL");
          } catch {
            // ignore
          }
          done(-1);
        }, 45_000);
        child.on("error", () => done(-1));
        child.on("close", (c) => done(c ?? -1));
      } catch {
        resolve(-1);
      }
    });
    if (loCode !== 0) return null;
    const pdfBuf = readFileSync(outPath);
    return pdfBuf.byteLength > 0 ? new Uint8Array(pdfBuf.buffer, pdfBuf.byteOffset, pdfBuf.byteLength) : null;
  } catch {
    return null;
  } finally {
    try {
      rmSync(workDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

function sanitizeOutputStem(rawName: string, fallback = "tai-lieu"): string {
  const base = basename(rawName || fallback).replace(/\.docx$/i, "").replace(/\.tex$/i, "");
  const cleaned = base.replace(/[^\p{L}\p{N}._-]+/gu, "-").replace(/^-+|-+$/g, "");
  return cleaned || fallback;
}

function asciiDispositionFilename(stem: string, ext: string): string {
  const ascii = stem
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${ascii || "tai-lieu"}${ext}`;
}

function parseBoolFlag(val: unknown, defaultValue: boolean): boolean {
  if (typeof val === "boolean") return val;
  if (typeof val === "string") {
    const v = val.trim().toLowerCase();
    if (v === "1" || v === "true" || v === "yes") return true;
    if (v === "0" || v === "false" || v === "no") return false;
  }
  return defaultValue;
}

async function extractDocxInputFromRequest(req: Request, url: URL): Promise<{
  docxBytes: Uint8Array;
  filename: string;
  convertOmml: boolean;
  convertTex: boolean;
  upgradeLegacyDsmt6: boolean;
  renderPdf: boolean;
}> {
  const ct = (req.headers.get("content-type") ?? "").toLowerCase();
  let convertOmml = parseBoolFlag(url.searchParams.get("convert_omml"), true);
  let convertTex = parseBoolFlag(url.searchParams.get("convert_tex"), true);
  let upgradeLegacyDsmt6 = parseBoolFlag(url.searchParams.get("upgrade_legacy"), true);
  let renderPdf = parseBoolFlag(url.searchParams.get("pdf") ?? url.searchParams.get("render_pdf"), false);

  if (ct.includes("multipart/form-data")) {
    const form = await req.formData();
    const fileEntry = form.get("file");
    if (!(fileEntry instanceof Blob)) {
      throw new Error("Thiếu trường `file` (.docx) trong multipart/form-data.");
    }
    if (fileEntry.size > MAX_UPLOAD_BYTES) {
      throw new Error("Tệp .docx vượt quá giới hạn 35 MB.");
    }
    const rawBuf = new Uint8Array(await fileEntry.arrayBuffer());
    const rawName = typeof (fileEntry as File).name === "string" && (fileEntry as File).name
      ? (fileEntry as File).name
      : "de-toan.docx";
    const converted = await convertDocToDocxIfNeeded(rawBuf, rawName);
    if (form.has("convert_omml")) convertOmml = parseBoolFlag(String(form.get("convert_omml")), true);
    if (form.has("convert_tex")) convertTex = parseBoolFlag(String(form.get("convert_tex")), true);
    if (form.has("upgrade_legacy")) upgradeLegacyDsmt6 = parseBoolFlag(String(form.get("upgrade_legacy")), true);
    if (form.has("render_pdf")) renderPdf = parseBoolFlag(String(form.get("render_pdf")), false);
    return {
      docxBytes: converted.bytes,
      filename: converted.fileName,
      convertOmml,
      convertTex,
      upgradeLegacyDsmt6,
      renderPdf,
    };
  }

  if (ct.includes("application/json")) {
    const body = (await req.json()) as Record<string, unknown>;
    const b64 = typeof body.docxBase64 === "string" ? body.docxBase64.trim() : "";
    if (!b64) throw new Error("Thiếu trường `docxBase64` trong JSON body.");
    const rawBuf = Buffer.from(b64, "base64");
    if (rawBuf.byteLength > MAX_UPLOAD_BYTES) {
      throw new Error("Tệp .docx vượt quá giới hạn 35 MB.");
    }
    const rawName = typeof body.filename === "string" && body.filename.trim() ? body.filename.trim() : "de-toan.docx";
    const converted = await convertDocToDocxIfNeeded(
      new Uint8Array(rawBuf.buffer, rawBuf.byteOffset, rawBuf.byteLength),
      rawName,
    );
    if (body.convertOmml !== undefined) convertOmml = parseBoolFlag(body.convertOmml, true);
    if (body.convertTex !== undefined) convertTex = parseBoolFlag(body.convertTex, true);
    if (body.upgradeLegacyDsmt6 !== undefined) upgradeLegacyDsmt6 = parseBoolFlag(body.upgradeLegacyDsmt6, true);
    if (body.renderPdf !== undefined) renderPdf = parseBoolFlag(body.renderPdf, false);
    return {
      docxBytes: converted.bytes,
      filename: converted.fileName,
      convertOmml,
      convertTex,
      upgradeLegacyDsmt6,
      renderPdf,
    };
  }

  const arr = await req.arrayBuffer();
  if (!arr.byteLength) throw new Error("Body rỗng — hãy gửi tệp .docx dạng multipart, JSON docxBase64 hoặc binary.");
  if (arr.byteLength > MAX_UPLOAD_BYTES) throw new Error("Tệp .docx vượt quá giới hạn 35 MB.");
  const rawName = url.searchParams.get("filename") ?? "de-toan.docx";
  const converted = await convertDocToDocxIfNeeded(new Uint8Array(arr), rawName);
  return {
    docxBytes: converted.bytes,
    filename: converted.fileName,
    convertOmml,
    convertTex,
    upgradeLegacyDsmt6,
    renderPdf,
  };
}

export async function handleMathtypeApi(
  req: Request,
  url: URL,
  pathname: string,
  authorizeSession: (req: Request, url: URL) => Promise<boolean>,
): Promise<Response> {
  const authorized = hasValidMathtypeApiKey(req) || (await authorizeSession(req, url));
  if (!authorized) {
    return jsonRes(
      { error: "Unauthorized — cần phiên đăng nhập Giáo viên/Owner hoặc header X-API-Key hợp lệ." },
      401,
    );
  }

  try {
    if (req.method === "GET" && pathname === "/api/mathtype/status") {
      const refresh = url.searchParams.get("refresh") === "1";
      const host = await probeMathtypeHostStatus(refresh);
      return jsonRes({
        ok: true,
        engine: "Equation.DSMT4",
        clsid: "{0002CE03-0000-0000-C000-000000000046}",
        mtefVersion: 5,
        wmfPreview: true,
        libreofficeAvailable: host.libreofficeAvailable,
        libreofficeVersion: host.libreofficeVersion,
        mathtypeFontsInstalled: host.mathtypeFontsInstalled,
        installedFontFamilies: host.installedFontFamilies,
        missingFontFamilies: host.missingFontFamilies,
      });
    }

    if (req.method === "POST" && pathname === "/api/mathtype/inspect") {
      const { docxBytes, filename } = await extractDocxInputFromRequest(req, url);
      const stats = inspectDocxFormulas(docxBytes);
      return jsonRes({ ok: true, filename, ...stats });
    }

    if (req.method === "POST" && pathname === "/api/mathtype/convert-docx") {
      const input = await extractDocxInputFromRequest(req, url);
      const result = convertDocxToMathtype(input.docxBytes, {
        convertOmml: input.convertOmml,
        convertTex: input.convertTex,
        upgradeLegacyDsmt6: input.upgradeLegacyDsmt6,
      });

      const stem = sanitizeOutputStem(input.filename, "de-toan");
      const outFilename = stem.endsWith("-mathtype") ? `${stem}.docx` : `${stem}-mathtype.docx`;
      const wantsBinary =
        url.searchParams.get("download") === "1" ||
        (req.headers.get("accept") ?? "").includes("application/vnd.openxmlformats-officedocument.wordprocessingml.document");

      if (wantsBinary) {
        const asciiName = asciiDispositionFilename(stem.endsWith("-mathtype") ? stem : `${stem}-mathtype`, ".docx");
        return new Response(result.docxBytes as any, {
          status: 200,
          headers: {
            "content-type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "content-disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(outFilename)}`,
            "x-mathtype-existing": String(result.existingMathtypeCount),
            "x-mathtype-converted-omml": String(result.convertedOmmlCount),
            "x-mathtype-converted-tex": String(result.convertedTexCount),
            "x-mathtype-upgraded-legacy": String(result.upgradedLegacyOleCount),
            "x-mathtype-total": String(result.totalMathtypeCount),
            "x-mathtype-failed": String(result.failedCount),
          },
        });
      }

      let pdfBase64: string | undefined;
      if (input.renderPdf) {
        const pdfBytes = await renderDocxToPdfViaLibreOffice(result.docxBytes);
        if (pdfBytes) pdfBase64 = Buffer.from(pdfBytes).toString("base64");
      }

      return jsonRes({
        ok: true,
        filename: outFilename,
        docxBase64: Buffer.from(result.docxBytes).toString("base64"),
        pdfBase64,
        existingMathtypeCount: result.existingMathtypeCount,
        convertedOmmlCount: result.convertedOmmlCount,
        convertedTexCount: result.convertedTexCount,
        upgradedLegacyOleCount: result.upgradedLegacyOleCount,
        totalMathtypeCount: result.totalMathtypeCount,
        failedCount: result.failedCount,
      });
    }

    if (req.method === "POST" && pathname === "/api/mathtype/tex-to-docx") {
      const ct = (req.headers.get("content-type") ?? "").toLowerCase();
      let texSource = "";
      let title: string | undefined;
      let rawFilename = url.searchParams.get("filename") ?? "tai-lieu-mathtype.docx";
      let renderPdf = parseBoolFlag(url.searchParams.get("pdf") ?? url.searchParams.get("render_pdf"), false);

      if (ct.includes("application/json")) {
        const body = (await req.json()) as Record<string, unknown>;
        texSource = typeof body.tex === "string" ? body.tex : "";
        if (typeof body.title === "string" && body.title.trim()) title = body.title.trim();
        if (typeof body.filename === "string" && body.filename.trim()) rawFilename = body.filename.trim();
        if (body.renderPdf !== undefined) renderPdf = parseBoolFlag(body.renderPdf, false);
      } else {
        texSource = await req.text();
        const qTitle = url.searchParams.get("title");
        if (qTitle?.trim()) title = qTitle.trim();
      }

      if (!texSource.trim()) {
        return jsonRes({ error: "Nội dung `tex` trống." }, 400);
      }

      const built = convertTexDocumentToMathtypeDocx({ texSource, title });
      const stem = sanitizeOutputStem(rawFilename, "tai-lieu-mathtype");
      const outFilename = `${stem}.docx`;
      const wantsBinary =
        url.searchParams.get("download") === "1" ||
        (req.headers.get("accept") ?? "").includes("application/vnd.openxmlformats-officedocument.wordprocessingml.document");

      if (wantsBinary) {
        const asciiName = asciiDispositionFilename(stem, ".docx");
        return new Response(built.docxBytes as any, {
          status: 200,
          headers: {
            "content-type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "content-disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(outFilename)}`,
            "x-mathtype-total": String(built.mathtypeCount),
            "x-mathtype-failed": String(built.texFallbackCount),
          },
        });
      }

      let pdfBase64: string | undefined;
      if (renderPdf) {
        const pdfBytes = await renderDocxToPdfViaLibreOffice(built.docxBytes);
        if (pdfBytes) pdfBase64 = Buffer.from(pdfBytes).toString("base64");
      }

      return jsonRes({
        ok: true,
        filename: outFilename,
        docxBase64: Buffer.from(built.docxBytes).toString("base64"),
        pdfBase64,
        mathtypeCount: built.mathtypeCount,
        texFallbackCount: built.texFallbackCount,
      });
    }

    return jsonRes({ error: "Not found" }, 404);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Lỗi xử lý MathType API";
    return jsonRes({ error: msg }, 400);
  }
}
