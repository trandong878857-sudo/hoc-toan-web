#!/usr/bin/env bun
// Công cụ dòng lệnh MathType cho Debian 13 + LibreOffice:
//   bun run scripts/mathtype-cli.ts inspect  <input.docx>
//   bun run scripts/mathtype-cli.ts convert  <input.docx> [output.docx] [--pdf]
//   bun run scripts/mathtype-cli.ts tex2docx <input.tex>  [output.docx] [--title "..."] [--pdf]
//   bun run scripts/mathtype-cli.ts selftest [--out-dir <thư-mục>]

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import {
  convertDocxToMathtype,
  convertTexDocumentToMathtypeDocx,
  inspectDocxFormulas,
  unzipDocx,
} from "../server/src/docxMathtypeConvert";
import { extractMtefFromOle, validateMtefV5 } from "../server/src/mtef";
import { extractMtefFromWmf } from "../server/src/wmf";
import {
  probeMathtypeHostStatus,
  renderDocxToPdfViaLibreOffice,
} from "../server/src/standalone/mathtypeApi";

function printUsage(): void {
  console.log(`Cách dùng mathtype-docx (Debian 13 + LibreOffice + Equation.DSMT4):
  mathtype-docx inspect  <input.docx>
  mathtype-docx convert  <input.docx> [output.docx] [--pdf]
  mathtype-docx tex2docx <input.tex>  [output.docx] [--title "Tiêu đề"] [--pdf]
  mathtype-docx selftest [--out-dir /tmp/mathtype-selftest]`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const cmd = args[0] ?? "";
  if (!cmd || cmd === "-h" || cmd === "--help") {
    printUsage();
    process.exit(0);
  }

  if (cmd === "inspect") {
    const inPath = args[1];
    if (!inPath) {
      console.error("Lỗi: thiếu đường dẫn <input.docx>.");
      process.exit(1);
    }
    const raw = readFileSync(resolve(inPath));
    const stats = inspectDocxFormulas(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength));
    console.log(JSON.stringify({ file: resolve(inPath), ...stats }, null, 2));
    return;
  }

  if (cmd === "convert") {
    const positional = args.slice(1).filter((a) => !a.startsWith("--"));
    const wantPdf = args.includes("--pdf");
    const inPath = positional[0];
    if (!inPath) {
      console.error("Lỗi: thiếu đường dẫn <input.docx>.");
      process.exit(1);
    }
    const absIn = resolve(inPath);
    const defaultOut = join(
      dirname(absIn),
      `${basename(absIn).replace(/\.docx$/i, "")}-mathtype.docx`,
    );
    const absOut = resolve(positional[1] ?? defaultOut);
    const raw = readFileSync(absIn);
    const res = convertDocxToMathtype(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength));
    mkdirSync(dirname(absOut), { recursive: true });
    writeFileSync(absOut, res.docxBytes);

    let pdfPath: string | null = null;
    if (wantPdf) {
      const pdfBytes = await renderDocxToPdfViaLibreOffice(res.docxBytes);
      if (!pdfBytes) {
        console.error("Cảnh báo: LibreOffice không kết xuất được PDF.");
      } else {
        pdfPath = absOut.replace(/\.docx$/i, ".pdf");
        writeFileSync(pdfPath, pdfBytes);
      }
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          input: absIn,
          output: absOut,
          pdf: pdfPath,
          existingMathtypeCount: res.existingMathtypeCount,
          convertedOmmlCount: res.convertedOmmlCount,
          convertedTexCount: res.convertedTexCount,
          upgradedLegacyOleCount: res.upgradedLegacyOleCount,
          totalMathtypeCount: res.totalMathtypeCount,
          failedCount: res.failedCount,
        },
        null,
        2,
      ),
    );
    return;
  }

  if (cmd === "tex2docx") {
    const wantPdf = args.includes("--pdf");
    let title: string | undefined;
    const positional: string[] = [];
    for (let i = 1; i < args.length; i += 1) {
      const cur = args[i]!;
      if (cur === "--pdf") continue;
      if (cur === "--title") {
        title = args[i + 1];
        i += 1;
        continue;
      }
      positional.push(cur);
    }
    const inPath = positional[0];
    if (!inPath) {
      console.error("Lỗi: thiếu đường dẫn <input.tex>.");
      process.exit(1);
    }
    const absIn = resolve(inPath);
    const defaultOut = join(dirname(absIn), `${basename(absIn).replace(/\.tex$/i, "")}-mathtype.docx`);
    const absOut = resolve(positional[1] ?? defaultOut);
    const texSource = readFileSync(absIn, "utf-8");
    const built = convertTexDocumentToMathtypeDocx({ texSource, title });
    mkdirSync(dirname(absOut), { recursive: true });
    writeFileSync(absOut, built.docxBytes);

    let pdfPath: string | null = null;
    if (wantPdf) {
      const pdfBytes = await renderDocxToPdfViaLibreOffice(built.docxBytes);
      if (pdfBytes) {
        pdfPath = absOut.replace(/\.docx$/i, ".pdf");
        writeFileSync(pdfPath, pdfBytes);
      }
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          input: absIn,
          output: absOut,
          pdf: pdfPath,
          mathtypeCount: built.mathtypeCount,
          texFallbackCount: built.texFallbackCount,
        },
        null,
        2,
      ),
    );
    return;
  }

  if (cmd === "selftest") {
    let outDir = resolve("/tmp/mathtype-debian13-selftest");
    const outIdx = args.indexOf("--out-dir");
    if (outIdx >= 0 && args[outIdx + 1]) outDir = resolve(args[outIdx + 1]!);
    mkdirSync(outDir, { recursive: true });

    const sampleTex = [
      "Kiểm tra tự động hệ thống MathType (Equation.DSMT4) trên Debian 13 + LibreOffice:",
      "1. Phân số, căn bậc $n$, tổ hợp: $A = \\frac{x^2 - \\sqrt[3]{2x + 1}}{\\sqrt{x^2 + 4}} + \\binom{2n}{k}$.",
      "2. Tích phân, tổng, giới hạn: $$I = \\int_{0}^{\\pi/2} \\frac{\\sin x}{1 + \\cos^2 x}\\,dx + \\sum_{k=1}^{\\infty} \\frac{1}{k^2} = \\lim_{n \\to +\\infty} S_n$$",
      "3. Hệ phương trình & tuyển: $$\\heva{2x - y = 3 \\\\ x^2 + y^2 = 10} \\iff \\hoac{x = 2,\\; y = 1 \\\\ x = -\\frac{4}{5},\\; y = -\\frac{23}{5}}$$",
      "4. Ma trận, vector, cung, chữ Việt có dấu: $$\\det\\begin{pmatrix} 1 & \\lambda \\\\ -\\lambda & 1 \\end{pmatrix} = 1 + \\lambda^2, \\quad \\overrightarrow{AB} \\perp \\overrightarrow{CD}, \\quad \\widehat{AOB} = 60^\\circ, \\quad \\text{với mọi } x \\in \\mathbb{R}$$",
    ].join("\n\n");

    const built = convertTexDocumentToMathtypeDocx({
      texSource: sampleTex,
      title: "TỰ KIỂM TRA MATHTYPE (DEBIAN 13 + LIBREOFFICE)",
    });

    if (built.texFallbackCount > 0 || built.mathtypeCount < 5) {
      console.error("Selftest thất bại: còn công thức chưa chuyển được sang MathType.", built);
      process.exit(2);
    }

    const entries = unzipDocx(built.docxBytes);
    let verifiedOle = 0;
    let verifiedWmf = 0;
    for (const [name, bytes] of entries) {
      if (name.startsWith("word/embeddings/") && name.endsWith(".bin")) {
        const info = extractMtefFromOle(bytes);
        if (info.progId !== "Equation.DSMT4") {
          throw new Error(`ProgID sai tại ${name}: ${info.progId}`);
        }
        validateMtefV5(info.mtef);
        verifiedOle += 1;
      } else if (name.startsWith("word/media/") && name.endsWith(".wmf")) {
        const wmfInfo = extractMtefFromWmf(bytes);
        if (!wmfInfo) throw new Error(`Thiếu AppsMFCC MTEF trong ${name}`);
        validateMtefV5(wmfInfo.mtef);
        verifiedWmf += 1;
      }
    }

    const docxOut = join(outDir, "selftest-mathtype.docx");
    writeFileSync(docxOut, built.docxBytes);

    const host = await probeMathtypeHostStatus(true);
    let pdfOut: string | null = null;
    if (host.libreofficeAvailable) {
      const pdfBytes = await renderDocxToPdfViaLibreOffice(built.docxBytes);
      if (!pdfBytes) {
        throw new Error("LibreOffice có cài đặt nhưng không kết xuất được selftest-mathtype.docx sang PDF.");
      }
      pdfOut = join(outDir, "selftest-mathtype.pdf");
      writeFileSync(pdfOut, pdfBytes);
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          docxOut,
          pdfOut,
          mathtypeCount: built.mathtypeCount,
          verifiedOleStreams: verifiedOle,
          verifiedWmfStreams: verifiedWmf,
          host,
        },
        null,
        2,
      ),
    );
    return;
  }

  console.error(`Lệnh không hợp lệ: ${cmd}`);
  printUsage();
  process.exit(1);
}

void main();
