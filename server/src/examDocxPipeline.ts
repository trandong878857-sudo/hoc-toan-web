// Đường ống lắp ráp tệp Word (.docx) thống nhất toàn hệ thống (Ma trận xuất đơn lẻ,
// Ma trận xuất gói .zip hàng loạt, Thư viện đề thi, và Trộn đề /tron-de):
//   1. Tự động gộp đề chung (sharedStemTex) vào promptTex (chống rớt bảng biểu / hình vẽ đề chung).
//   2. Biên dịch 100% khối TikZ (\begin{tikzpicture}...\end{tikzpicture}: bảng biến thiên tkz-tab,
//      đồ thị hàm số pgfplots, hình không gian 3D, trục số) sang PNG 300 DPI đã cắt viền trắng.
//   3. Tự động raster hoá dự phòng mọi SVG nội bộ (tikzToSvg) & tải ảnh đính kèm (data URI / HTTP),
//      cam kết KHÔNG BAO GIỜ để lọt chuỗi giữ chỗ W{token}/H{token} hay rId mồ côi vào document.xml.
//   4. Hỗ trợ nhúng Mã QR tra đáp án & Video giải hẹn giờ sau thu bài (B1) ngay trên Header đề Word.

import {
  emuFitSize,
  ExamWordBuilder,
  tikzPlaceholderParagraph,
  wordImageMissingNote,
  type ProvidedTikzImage,
  type WordDocumentMeta,
  type WordFormulaFormat,
  type WordPendingTikz,
  type WordQrVideoHeaderMeta,
  type WordSection,
} from "./docx";
import { zipDocx } from "./docxMathtypeConvert";
import { renderQrCodePng } from "./qrPngGenerator";
import { compileTikzBlocksToPngMap, rasterizeSvgFallbackToPng, readPngDimensions } from "./tikzCompile";

export interface FetchedExternalImageResult {
  ok: boolean;
  dataBase64?: string;
  widthPx?: number;
  heightPx?: number;
  ext?: string;
}

export interface UnifiedExamDocxOptions {
  meta: WordDocumentMeta;
  sections: WordSection[];
  includeAnswers: boolean;
  format?: WordFormulaFormat;
  clientProvidedTikz?: Map<string, ProvidedTikzImage>;
  qrVideoSolution?: {
    code: string;
    baseOrigin?: string;
    unlockLabel?: string;
  };
  fetchExternalImages?: (urls: string[]) => Promise<FetchedExternalImageResult[]>;
  rasterizeSvgOverride?: (svg: string) => Promise<{ ok: boolean; dataBase64?: string; widthPx?: number; heightPx?: number }>;
  rasterizeFormulaSvgsOverride?: (
    items: { token: string; svg: string }[],
  ) => Promise<{ token: string; ok: boolean; dataBase64?: string }[]>;
}

export interface UnifiedExamDocxResult {
  docxBytes: Uint8Array;
  docxBase64: string;
  mathtypeCount: number;
  ommlCount: number;
  texCount: number;
  texFallbackCount: number;
  ommlFallbackCount: number;
  tikzRenderedCount: number;
  pendingTikz: WordPendingTikz[];
  missingImages: string[];
  qrHeaderMeta?: WordQrVideoHeaderMeta;
}

/**
 * Gộp đề chung `sharedStemTex` vào đầu `promptTex` nếu câu hỏi có đề chung mà chưa nằm sẵn trong `promptTex`.
 */
export function mergePromptWithSharedStem(promptTex: string, sharedStemTex?: string | null): string {
  const stem = (sharedStemTex ?? "").trim();
  const prompt = promptTex ?? "";
  if (!stem) return prompt;
  if (prompt.includes(stem)) return prompt;
  return `${stem}\n\n${prompt}`;
}

function tryDecodeInlineDataUriImage(url: string): FetchedExternalImageResult | null {
  const m = url.trim().match(/^data:image\/(png|jpeg|jpg|gif|webp);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!m) return null;
  const rawExt = (m[1] ?? "png").toLowerCase();
  const ext = rawExt === "jpeg" ? "jpg" : rawExt;
  const b64 = (m[2] ?? "").replace(/\s+/g, "");
  const bytes = new Uint8Array(Buffer.from(b64, "base64"));
  const dims = ext === "png" ? readPngDimensions(bytes) : { widthPx: 480, heightPx: 320 };
  return {
    ok: true,
    dataBase64: b64,
    widthPx: dims.widthPx || 480,
    heightPx: dims.heightPx || 320,
    ext,
  };
}

export function buildQrVideoHeaderMeta(opts: {
  code: string;
  baseOrigin?: string;
  unlockLabel?: string;
}): WordQrVideoHeaderMeta {
  const origin = (opts.baseOrigin ?? "https://hocgihocdi.online").replace(/\/+$/, "");
  const fullUrl = `${origin}/s/${encodeURIComponent(opts.code)}`;
  const shortHost = origin.replace(/^https?:\/\//i, "");
  const qr = renderQrCodePng(fullUrl, 6, 3);
  return {
    code: opts.code,
    shortUrl: `${shortHost}/s/${opts.code}`,
    unlockLabel: opts.unlockLabel?.trim() || "Quét xem Video giải sau thu bài",
    qrPngBase64: Buffer.from(qr.pngBytes).toString("base64"),
    widthPx: qr.widthPx,
    heightPx: qr.heightPx,
  };
}

/**
 * Lắp ráp trọn vẹn một file Word (.docx) chuẩn MathType Equation.DSMT4 + Hình vẽ 300 DPI + QR hẹn giờ (tùy chọn).
 */
export async function assembleUnifiedExamDocx(opts: UnifiedExamDocxOptions): Promise<UnifiedExamDocxResult> {
  const formulaFormat: WordFormulaFormat = opts.format ?? "mathtype";
  const allTexStrings: string[] = [];
  for (const sec of opts.sections) {
    for (const row of sec.rows) {
      allTexStrings.push(row.promptTex, ...row.shownOptions);
      if (opts.includeAnswers && row.explanationTex) {
        allTexStrings.push(row.explanationTex);
      }
    }
  }

  // 1. Biên dịch mọi khối TikZ trên máy chủ (bảng biến thiên tkz-tab, đồ thị pgfplots, hình không gian 3D)
  const serverCompiledTikz = await compileTikzBlocksToPngMap(allTexStrings);
  const mergedTikz = new Map<string, ProvidedTikzImage>();
  if (opts.clientProvidedTikz) {
    for (const [k, v] of opts.clientProvidedTikz) {
      if (v.dataBase64 && v.widthPx > 0 && v.heightPx > 0) mergedTikz.set(k, v);
    }
  }
  // Ưu tiên bản PNG 300 DPI cắt viền chuẩn từ pdflatex trên server
  for (const [k, v] of serverCompiledTikz) {
    mergedTikz.set(k, v);
  }

  // 2. Chuẩn bị ô Mã QR Video giải hẹn giờ trên Header (nếu bật)
  let qrHeaderMeta = opts.meta.qrVideoHeader;
  if (!qrHeaderMeta && opts.qrVideoSolution?.code) {
    qrHeaderMeta = buildQrVideoHeaderMeta(opts.qrVideoSolution);
  }
  const effectiveMeta: WordDocumentMeta = qrHeaderMeta
    ? { ...opts.meta, qrVideoHeader: qrHeaderMeta }
    : opts.meta;

  const builder = new ExamWordBuilder(mergedTikz, formulaFormat);
  const parts = builder.buildDocument(effectiveMeta, opts.sections, opts.includeAnswers);

  let documentXml = parts.documentXml;
  const imageTargets = new Map<string, string>();
  const extraMediaParts: { name: string; dataBase64: string }[] = [];
  const missingImages: string[] = [];

  // 3. Giải quyết ảnh đính kèm ![alt](url) (Data URI hoặc tải qua callback)
  if (parts.images.length) {
    const inlineDecoded = parts.images.map((img) => tryDecodeInlineDataUriImage(img.url));
    const needRemoteUrls: string[] = [];
    const needRemoteIndices: number[] = [];
    inlineDecoded.forEach((dec, idx) => {
      if (!dec) {
        needRemoteUrls.push(parts.images[idx]!.url);
        needRemoteIndices.push(idx);
      }
    });

    const remoteResults =
      needRemoteUrls.length && opts.fetchExternalImages
        ? await opts.fetchExternalImages(needRemoteUrls)
        : [];

    const finalResults: (FetchedExternalImageResult | undefined)[] = inlineDecoded.map((d) => d ?? undefined);
    needRemoteIndices.forEach((origIdx, rIdx) => {
      finalResults[origIdx] = remoteResults[rIdx];
    });

    parts.images.forEach((image, index) => {
      const res = finalResults[index];
      if (res?.ok && res.dataBase64 && (res.widthPx ?? 0) > 0 && (res.heightPx ?? 0) > 0) {
        const ext = res.ext || "png";
        const { cx, cy } = emuFitSize(res.widthPx!, res.heightPx!);
        documentXml = documentXml.split(`W${image.token}`).join(String(cx)).split(`H${image.token}`).join(String(cy));
        imageTargets.set(image.token, `media/${image.token}.${ext}`);
        extraMediaParts.push({ name: `word/media/${image.token}.${ext}`, dataBase64: res.dataBase64 });
      } else {
        documentXml = documentXml.split(image.paragraphXml).join(wordImageMissingNote(image.alt));
        missingImages.push(image.alt.trim() ? image.alt.trim() : image.url);
      }
    });
  }

  // 4. Giải quyết mọi hình TikZ dự phòng (parts.tikzImages từ tikzToSvg nếu pdflatex không xử lý khối đó)
  let tikzRenderedCount = parts.tikzProvidedCount;
  const pendingTikz: WordPendingTikz[] = [...parts.pendingTikz];
  if (parts.tikzImages.length) {
    const rasterized = await Promise.all(
      parts.tikzImages.map(async (tikz) => {
        if (opts.rasterizeSvgOverride) {
          const r = await opts.rasterizeSvgOverride(tikz.svg);
          if (r.ok && r.dataBase64 && (r.widthPx ?? 0) > 0 && (r.heightPx ?? 0) > 0) {
            return { dataBase64: r.dataBase64, widthPx: r.widthPx!, heightPx: r.heightPx!, dpi: 96 };
          }
        }
        return rasterizeSvgFallbackToPng(tikz.svg);
      }),
    );

    parts.tikzImages.forEach((tikz, index) => {
      const res = rasterized[index];
      if (res && res.dataBase64 && res.widthPx > 0 && res.heightPx > 0) {
        const { cx, cy } = emuFitSize(res.widthPx, res.heightPx, res.dpi);
        documentXml = documentXml.split(`W${tikz.token}`).join(String(cx)).split(`H${tikz.token}`).join(String(cy));
        imageTargets.set(tikz.token, `media/${tikz.token}.png`);
        extraMediaParts.push({ name: `word/media/${tikz.token}.png`, dataBase64: res.dataBase64 });
        tikzRenderedCount += 1;
      } else {
        documentXml = documentXml.split(tikz.paragraphXml).join(tikzPlaceholderParagraph());
        if (!pendingTikz.some((item) => item.token === tikz.token)) {
          pendingTikz.push({ token: tikz.token, code: tikz.code });
        }
      }
    });
  }

  // 5. Giải quyết formulaPreviews cũ (nếu có)
  let ommlFallbackCount = 0;
  if (parts.formulaPreviews.length) {
    const batchResults = opts.rasterizeFormulaSvgsOverride
      ? await opts.rasterizeFormulaSvgsOverride(
          parts.formulaPreviews.map((p) => ({ token: p.token, svg: p.svg })),
        )
      : [];
    const byToken = new Map(batchResults.map((r) => [r.token, r]));
    for (const preview of parts.formulaPreviews) {
      const res = byToken.get(preview.token);
      if (res?.ok && res.dataBase64) {
        imageTargets.set(preview.token, `media/${preview.token}.png`);
        extraMediaParts.push({ name: `word/media/${preview.token}.png`, dataBase64: res.dataBase64 });
      } else {
        for (const occurrence of preview.occurrences) {
          documentXml = documentXml.split(occurrence.xml).join(`<m:oMath>${occurrence.omml}</m:oMath>`);
          ommlFallbackCount += 1;
        }
      }
    }
  }

  const mathtypeCount = Math.max(0, parts.mathtypeCount - ommlFallbackCount);
  const enc = new TextEncoder();
  const zipEntries = new Map<string, Uint8Array>([
    ["[Content_Types].xml", enc.encode(parts.contentTypesXml)],
    ["_rels/.rels", enc.encode(parts.rootRelsXml)],
    ["word/document.xml", enc.encode(documentXml)],
    ["word/_rels/document.xml.rels", enc.encode(parts.relsXmlFor(imageTargets))],
    ["word/styles.xml", enc.encode(parts.stylesXml)],
  ]);

  for (const emb of parts.embeddings) {
    zipEntries.set(emb.name, new Uint8Array(Buffer.from(emb.dataBase64, "base64")));
  }
  for (const med of parts.mediaParts) {
    zipEntries.set(med.name, new Uint8Array(Buffer.from(med.dataBase64, "base64")));
  }
  for (const med of extraMediaParts) {
    zipEntries.set(med.name, new Uint8Array(Buffer.from(med.dataBase64, "base64")));
  }

  const docxBytes = zipDocx(zipEntries);
  return {
    docxBytes,
    docxBase64: Buffer.from(docxBytes).toString("base64"),
    mathtypeCount,
    ommlCount: parts.ommlCount,
    texCount: parts.texCount,
    texFallbackCount: parts.texFallbackCount,
    ommlFallbackCount,
    tikzRenderedCount,
    pendingTikz,
    missingImages,
    qrHeaderMeta,
  };
}
