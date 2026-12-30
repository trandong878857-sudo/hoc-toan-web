// Chuyển đổi tự động file Word cũ .doc (Word 97–2003, định dạng OLE2 CFBF)
// sang .docx bằng LibreOffice headless (`soffice --headless --convert-to docx`)
// để các luồng Trộn đề Word và Chuyển đổi MathType xử lý thống nhất trên .docx.

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const OLE2_CFBF_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1] as const;

export function isLegacyDocBytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength < OLE2_CFBF_MAGIC.length) return false;
  for (let i = 0; i < OLE2_CFBF_MAGIC.length; i++) {
    if (bytes[i] !== OLE2_CFBF_MAGIC[i]) return false;
  }
  return true;
}

export function isLegacyDocFile(bytes: Uint8Array, fileName: string): boolean {
  const lower = (fileName || "").trim().toLowerCase();
  if (lower.endsWith(".doc")) return true;
  return isLegacyDocBytes(bytes);
}

function toDocxFileName(fileName: string): string {
  const trimmed = (fileName || "").trim();
  if (!trimmed) return "de-goc.docx";
  if (/\.docx$/i.test(trimmed)) return trimmed;
  if (/\.doc$/i.test(trimmed)) return `${trimmed.slice(0, -4)}.docx`;
  return `${trimmed}.docx`;
}

/**
 * Nếu file đầu vào là `.doc` (theo đuôi tên file hoặc 8 byte magic OLE2 CFBF),
 * tự động nâng cấp sang `.docx` qua LibreOffice headless trong thư mục tạm cô lập
 * (timeout 45 giây) rồi dọn sạch thư mục tạm.
 */
export async function convertDocToDocxIfNeeded(
  bytes: Uint8Array,
  fileName: string,
): Promise<{ bytes: Uint8Array; fileName: string }> {
  if (!isLegacyDocFile(bytes, fileName)) {
    return { bytes, fileName };
  }

  // Nếu file thực tế đã là ZIP/OOXML (.docx bị đổi đuôi nhầm thành .doc), chỉ chuẩn hóa tên file
  if (bytes.byteLength >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b) {
    return { bytes, fileName: toDocxFileName(fileName) };
  }

  const tmpDir = mkdtempSync(join(tmpdir(), "hoc-toan-doc2docx-"));
  const profileTmp = join(tmpDir, "profile");
  const inputPath = join(tmpDir, "input.doc");
  const outputPath = join(tmpDir, "input.docx");

  try {
    writeFileSync(inputPath, bytes);
    // Khóa cứng MathTypeToMath=false & MathToMathType=false để LibreOffice trên Linux
    // KHÔNG biến đối tượng MathType gốc trong file .doc thành StarMath (OpenSymbol/Liberation + lệch dòng)!
    const loUserDir = join(profileTmp, "user");
    mkdirSync(loUserDir, { recursive: true });
    writeFileSync(
      join(loUserDir, "registrymodifications.xcu"),
      `<?xml version="1.0" encoding="UTF-8"?><oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema"><item oor:path="/org.openoffice.Office.Common/Filter/Microsoft/Import"><prop oor:name="MathTypeToMath" oor:op="fuse"><value>false</value></prop></item><item oor:path="/org.openoffice.Office.Common/Filter/Microsoft/Export"><prop oor:name="MathToMathType" oor:op="fuse"><value>false</value></prop></item></oor:items>`,
      "utf-8",
    );
    const profileUrl = `file://${profileTmp.replace(/\\/g, "/")}`;
    const result = await new Promise<{ code: number; stderr: string }>((resolve) => {
      try {
        const child = spawn(
          "soffice",
          [
            "--headless",
            `-env:UserInstallation=${profileUrl}`,
            "--nologo",
            "--nolockcheck",
            "--norestore",
            "--convert-to",
            "docx",
            "--outdir",
            tmpDir,
            inputPath,
          ],
          {
            stdio: ["ignore", "ignore", "pipe"],
            env: {
              ...process.env,
              HOME: tmpDir,
              TMPDIR: tmpDir,
            },
          },
        );
        const errChunks: Buffer[] = [];
        let settled = false;
        const done = (code: number) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve({ code, stderr: Buffer.concat(errChunks).toString("utf-8").trim() });
        };
        const timer = setTimeout(() => {
          try {
            child.kill("SIGKILL");
          } catch {
            // ignore
          }
          done(-1);
        }, 45_000);
        child.stderr?.on("data", (d: Buffer) => errChunks.push(Buffer.from(d)));
        child.on("error", (err) => {
          errChunks.push(Buffer.from(String(err?.message ?? err)));
          done(-1);
        });
        child.on("close", (code) => done(code ?? -1));
      } catch (err) {
        resolve({ code: -1, stderr: err instanceof Error ? err.message : String(err) });
      }
    });

    if (result.code !== 0 || !existsSync(outputPath)) {
      const detail = result.stderr ? ` (${result.stderr.slice(0, 180)})` : "";
      throw new Error(
        `Không chuyển đổi được tệp Word cũ (.doc) sang .docx qua LibreOffice${detail}. Vui lòng mở tệp bằng Word chọn Save As .docx hoặc kiểm tra dịch vụ LibreOffice trên máy chủ.`,
      );
    }

    const outBuf = readFileSync(outputPath);
    if (outBuf.byteLength < 4 || outBuf[0] !== 0x50 || outBuf[1] !== 0x4b) {
      throw new Error("Tệp .docx sinh ra từ LibreOffice không hợp lệ.");
    }

    return {
      bytes: new Uint8Array(outBuf.buffer, outBuf.byteOffset, outBuf.byteLength),
      fileName: toDocxFileName(fileName),
    };
  } finally {
    try {
      rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}
