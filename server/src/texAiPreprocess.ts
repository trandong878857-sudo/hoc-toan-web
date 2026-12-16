import { z } from "zod";
import { aiComplete } from "./actions";
import type { Ctx } from "./standalone/shim";
import { analyzeTexExam, extractTexExamCode, type TexAnalyzeResponse, type TexQuestionKind } from "./texShuffler";

export type TexAiPreprocessMode = "auto" | "solve_missing" | "full_normalize";

export interface TexAiPreprocessResult {
  analysis: TexAnalyzeResponse & {
    normalized_tex?: string;
    ai_solved_count: number;
    ai_solved_keys: Record<string, number[]>;
    ai_mode_used: "solve_missing" | "full_normalize";
    ai_remaining_quota: number | null;
  };
}

export type AiRunnerFn = <T>(opts: {
  prompt: string;
  schema: z.ZodType<T>;
  deadlineMs?: number;
  attemptTimeoutMs?: number;
}) => Promise<T>;

const SolveMissingSchema = z.object({
  items: z.array(z.object({ key: z.string(), answer: z.string(), hint: z.string().optional() })),
});

const FullNormalizeSchema = z.object({
  examCode: z.string().nullable().optional(),
  notes: z.array(z.string()).optional(),
  questions: z.array(
    z.object({
      kind: z.enum(["mcq", "truefalse", "short", "essay"]),
      stemTex: z.string(),
      optionsTex: z.array(z.string()).optional(),
      statementsTex: z.array(z.string()).optional(),
      answer: z.string().nullable().optional(),
      answerOrigin: z.enum(["from_source", "ai_solved", "none"]),
      aiHint: z.string().nullable().optional(),
    }),
  ),
});

const normMcq = (r?: string | null) =>
  (/^([A-D])\b/.exec((r ?? "").trim().toUpperCase()) ?? /\b([A-D])$/.exec((r ?? "").trim().toUpperCase()))?.[1] ?? null;

const normTf = (r?: string | null) => {
  const c: string[] = [];
  for (const ch of (r ?? "").toUpperCase()) {
    if ("ĐDT1".includes(ch)) c.push("Đ");
    else if ("SF0".includes(ch)) c.push("S");
  }
  return c.length === 4 ? c.join("") : null;
};

const normShort = (r?: string | null) => (r ?? "").trim().replace(/^\$+|\$+$/g, "").trim() || null;

function cleanOptPrefix(opt: string, isTf = false): string {
  const s = opt.trim().replace(/^\\True\b\s*/i, "").trim();
  return isTf
    ? s.replace(/^(?:\\textbf\{)?\s*\*?\s*[a-dA-D]\s*\*?\s*[.)]\s*\}?\s*/, "").trim()
    : s.replace(/^(?:\\textbf\{|\\underline\{)?\s*\*?\s*[A-D]\s*\*?\s*[.)]\s*\}?\s*/, "").trim();
}

function freezeGraphics(bodyTex: string) {
  const vault: string[] = [];
  const hints: string[] = [];
  const re = /\\begin\{(tikzpicture|tkzpicture)\}[\s\S]*?\\end\{\1\}|\\includegraphics(?:\[[^\]]*\])?\{[^}]+\}/g;
  const frozenTex = bodyTex.replace(re, (m) => {
    const i = vault.length;
    vault.push(m);
    hints.push(`%%HTGRAPH_${i}%%: ${m.replace(/\s+/g, " ").slice(0, 260)}`);
    return `%%HTGRAPH_${i}%%`;
  });
  return { frozenTex, vault, hints };
}

const restoreGraphics = (tex: string, vault: string[]) =>
  tex.replace(/%%\s*HTGRAPH_(\d+)\s*%%/g, (full, n) => vault[Number(n)] ?? full);

function splitPreamble(src: string) {
  const b = /\\begin\{document\}/i.exec(src);
  if (!b || b.index === undefined) return { preamble: null, body: src };
  let body = src.slice(b.index + b[0].length);
  const e = /\\end\{document\}/i.exec(body);
  if (e && e.index !== undefined) body = body.slice(0, e.index);
  return { preamble: src.slice(0, b.index).trim(), body: body.trim() };
}

async function runSolveMissingOnly(
  base: TexAnalyzeResponse,
  runAi: AiRunnerFn,
  remainingQuota: number | null,
): Promise<TexAiPreprocessResult> {
  const missing: { key: string; block: string }[] = [];
  for (const p of base.parts) {
    if (p.kind === "essay") continue;
    for (const q of p.questions) {
      const ok = p.kind === "mcq" ? normMcq(q.answer) : p.kind === "truefalse" ? normTf(q.answer) : normShort(q.answer);
      if (ok) {
        q.answer_source = q.answer_source ?? "detected";
        continue;
      }
      const key = `${p.part}:${q.index}`;
      const stem = (q.rawStemTex || q.stem).slice(0, 2800);
      const opts =
        p.kind === "mcq"
          ? (q.rawOptionsTex?.length ? q.rawOptionsTex : q.options).map((o, i) => `  ${"ABCD"[i]}. ${o}`).join("\n")
          : p.kind === "truefalse"
            ? (q.rawStatementsTex?.length ? q.rawStatementsTex : q.statements).map((s, i) => `  ${"abcd"[i]}) ${s}`).join("\n")
            : "";
      missing.push({
        key,
        block: `[KEY=${key} | LOAI=${p.kind}]\nĐề dẫn:\n${stem}${opts ? `\nPhương án:\n${opts}` : ""}`,
      });
    }
  }
  if (!missing.length) {
    return {
      analysis: {
        ...base,
        ai_solved_count: 0,
        ai_solved_keys: {},
        ai_mode_used: "solve_missing",
        ai_remaining_quota: remainingQuota,
      },
    };
  }
  const solved = new Map<string, { answer: string; hint: string }>();
  for (let i = 0; i < missing.length; i += 12) {
    const chunk = missing.slice(i, i + 12);
    const res = await runAi({
      schema: SolveMissingSchema,
      deadlineMs: 75_000,
      attemptTimeoutMs: 32_000,
      prompt: [
        "Bạn là chuyên gia giải đề Toán THPT Việt Nam. Giải các câu LaTeX đang thiếu đáp án dưới đây và trả về JSON.",
        '- LOAI=mcq: `answer` là 1 chữ in hoa "A", "B", "C" hoặc "D".',
        '- LOAI=truefalse: `answer` là đúng 4 ký tự "Đ" hoặc "S" ứng với a,b,c,d (ví dụ "ĐSĐS").',
        '- LOAI=short: `answer` là đáp số ngắn chuẩn phiếu tô (ví dụ "-0,25", "12"), không bọc dấu $.',
        "- `hint`: tóm tắt phép tính cốt lõi 1 dòng ngắn (<=140 ký tự) để giáo viên kiểm tra.",
        "",
        chunk.map((c) => c.block).join("\n\n===\n\n"),
      ].join("\n"),
    });
    for (const it of res.items ?? []) solved.set(it.key.trim(), { answer: it.answer.trim(), hint: (it.hint ?? "").trim() });
  }
  let aiSolvedCount = 0;
  const aiSolvedKeys: Record<string, number[]> = {};
  const warn: string[] = [];
  for (const p of base.parts) {
    let det = 0;
    const rem: number[] = [];
    for (const q of p.questions) {
      const hit = solved.get(`${p.part}:${q.index}`);
      if (hit) {
        const v = p.kind === "mcq" ? normMcq(hit.answer) : p.kind === "truefalse" ? normTf(hit.answer) : normShort(hit.answer);
        if (v) {
          q.answer = v;
          q.answer_source = "ai_suggested";
          q.ai_hint = hit.hint || "AI tự giải gợi ý — vui lòng kiểm tra lại.";
          aiSolvedCount += 1;
          (aiSolvedKeys[p.part] ??= []).push(q.index);
        }
      }
      if (q.answer) det += 1;
      else if (p.kind !== "essay") rem.push(q.index);
    }
    p.detected_answers = det;
    base.answer_summary[p.part] = { detected: det, total: p.count };
    if (rem.length) warn.push(`Phần ${p.part}: còn ${rem.length} câu chưa có đáp án (${rem.map((n) => `Câu ${n}`).join(", ")}).`);
  }
  if (aiSolvedCount > 0) {
    warn.unshift(
      `🤖 AI đã giải gợi ý ${aiSolvedCount} câu khuyết đáp án (viền cam). Giáo viên vui lòng kiểm tra và tích xác nhận trước khi trộn.`,
    );
  }
  return {
    analysis: {
      ...base,
      warnings: [...warn, ...(base.warnings ?? []).filter((w) => !w.includes("chưa nhận diện được đáp án"))],
      ai_solved_count: aiSolvedCount,
      ai_solved_keys: aiSolvedKeys,
      ai_mode_used: "solve_missing",
      ai_remaining_quota: remainingQuota,
    },
  };
}

export async function aiPreprocessTexExam(opts: {
  ctx: Ctx;
  texSource: string;
  fileName?: string;
  mode?: TexAiPreprocessMode;
  remainingQuota?: number | null;
  aiRunner?: AiRunnerFn;
}): Promise<TexAiPreprocessResult> {
  const fileName = opts.fileName?.trim() || "de-goc.tex";
  const mode = opts.mode ?? "auto";
  const remainingQuota = opts.remainingQuota ?? null;
  const runAi: AiRunnerFn =
    opts.aiRunner ??
    ((o) =>
      aiComplete(opts.ctx, {
        prompt: o.prompt,
        schema: o.schema,
        deadlineMs: o.deadlineMs ?? 90_000,
        attemptTimeoutMs: o.attemptTimeoutMs ?? 35_000,
      }));

  if (mode !== "full_normalize") {
    try {
      const parsed = analyzeTexExam(opts.texSource, fileName);
      const hasStructuralIssue = (parsed.warnings ?? []).some(
        (w) =>
          w.includes("không đủ 4 phương án") ||
          w.includes("không đủ 4 mệnh đề") ||
          w.includes("chưa đủ 4 phương án") ||
          w.includes("ngữ liệu dùng chung") ||
          w.includes("gộp nhiều câu"),
      );
      const mustFullNormalize =
        hasStructuralIssue ||
        parsed.total_questions === 0 ||
        (parsed.total_questions <= 1 && opts.texSource.length > 350);
      if (parsed.total_questions > 0 && !mustFullNormalize) {
        return await runSolveMissingOnly(parsed, runAi, remainingQuota);
      }
    } catch {
      // nâng lên full_normalize khi đề lệch mẫu và code không tách được cấu trúc
    }
  }

  const { preamble, body } = splitPreamble(opts.texSource);
  const { frozenTex, vault, hints } = freezeGraphics(body);
  if (frozenTex.length > 180_000) {
    throw new Error("Nội dung văn bản LaTeX vượt quá giới hạn 180KB cho 1 lượt chuẩn hóa AI.");
  }

  const norm = await runAi({
    schema: FullNormalizeSchema,
    deadlineMs: 110_000,
    attemptTimeoutMs: 45_000,
    prompt: [
      "Bạn là chuyên gia chuẩn hóa đề Toán THPT Việt Nam lệch mẫu sang cấu trúc LaTeX chuẩn để trộn đề.",
      "Đọc mã nguồn đề lệch mẫu bên dưới (có thể chứa lời dẫn ngoài câu hỏi, ngữ liệu chung, đánh số lạ, đáp án đánh dấu bất quy tắc hoặc khuyết đáp án) và xuất JSON theo schema:",
      "1. Lọc bỏ tiêu đề hành chính/nội quy ngoài câu hỏi. Mã đề gốc (nếu có) ghi vào `examCode`.",
      "2. Nếu có đoạn văn/giả thiết dùng chung cho cụm câu, hãy chép giả thiết chung đó ghép vào đầu `stemTex` của từng câu phụ thuộc để khi trộn đảo vị trí câu nào cũng đủ dữ kiện, và báo 1 dòng vào `notes`.",
      "3. GIỮ NGUYÊN 100% công thức toán ($...$, \\[...\\], \\dfrac...) và GIỮ NGUYÊN CHÍNH XÁC từng thẻ `%%HTGRAPH_0%%`, `%%HTGRAPH_1%%` ở đúng câu/phương án chứa nó.",
      '4. `kind`: "mcq" (tách 4 phương án vào `optionsTex` KHÔNG kèm nhãn A./B./C./D.), "truefalse" (4 mệnh đề vào `statementsTex` KHÔNG kèm nhãn a)/b)/c)/d)), "short" (trả lời ngắn), "essay" (tự luận).',
      '5. Đáp án: nếu nguồn gốc ĐÃ CÓ dấu đáp án thì đặt `answerOrigin="from_source"`. Nếu câu KHÔNG CÓ đáp án (và khác essay) thì TỰ GIẢI cẩn thận, điền `answer` ("A".."D", "ĐSĐS", hoặc số "-0,25"), đặt `answerOrigin="ai_solved"` và ghi tóm tắt phép tính 1 dòng vào `aiHint`.',
      hints.length
        ? `\nTHÔNG TIN HÌNH ĐÓNG BĂNG (tham khảo khi giải toán, vẫn giữ thẻ %%HTGRAPH_k%% trong stemTex/optionsTex):\n${hints.join("\n")}`
        : "",
      "\nMÃ NGUỒN ĐỀ GỐC CẦN CHUẨN HÓA:\n" + frozenTex,
    ]
      .filter(Boolean)
      .join("\n"),
  });

  if (!norm.questions?.length) throw new Error("AI không tìm thấy câu hỏi Toán nào trong nội dung đã nhập.");

  const pre =
    preamble ||
    "\\documentclass[12pt,a4paper]{article}\n\\usepackage[utf8]{vietnam}\n\\usepackage{amsmath,amssymb,tikz,ex_test}";
  const buckets: Record<TexQuestionKind, typeof norm.questions> = { mcq: [], truefalse: [], short: [], essay: [] };
  for (const q of norm.questions) if (q.stemTex?.trim()) buckets[q.kind].push(q);

  const TITLES: Record<TexQuestionKind, string> = {
    mcq: "Câu trắc nghiệm nhiều phương án lựa chọn.",
    truefalse: "Câu trắc nghiệm đúng sai.",
    short: "Câu trắc nghiệm trả lời ngắn.",
    essay: "Tự luận.",
  };
  const ROMANS = ["I", "II", "III", "IV"];
  const lines: string[] = [pre];
  const resolvedExamCode = norm.examCode?.trim() || extractTexExamCode(opts.texSource);
  if (resolvedExamCode) lines.push(`% Mã đề: ${resolvedExamCode}`);
  lines.push("\\begin{document}");

  const meta: Record<string, { origin: "detected" | "ai_suggested" | null; hint: string | null }> = {};
  let pIdx = 0;
  for (const kind of ["mcq", "truefalse", "short", "essay"] as const) {
    const list = buckets[kind];
    if (!list.length) continue;
    const rom = ROMANS[pIdx] ?? String(pIdx + 1);
    pIdx += 1;
    lines.push("", `\\section*{PHẦN ${rom}. ${TITLES[kind]}}`);
    list.forEach((q, qi) => {
      const ans =
        kind === "mcq"
          ? normMcq(q.answer)
          : kind === "truefalse"
            ? normTf(q.answer)
            : kind === "short"
              ? normShort(q.answer)
              : null;
      const origin =
        !ans ? null : q.answerOrigin === "ai_solved" ? "ai_suggested" : q.answerOrigin === "from_source" ? "detected" : null;
      meta[`${rom}:${qi + 1}`] = { origin, hint: q.aiHint?.trim() || null };
      lines.push("\\begin{ex}", restoreGraphics(q.stemTex.trim(), vault));
      if (kind === "mcq") {
        const arr = (q.optionsTex ?? []).slice(0, 4);
        while (arr.length < 4) arr.push("");
        const ai = ans ? "ABCD".indexOf(ans) : -1;
        lines.push("\\choice");
        arr.forEach((o, oi) =>
          lines.push(`  {${oi === ai ? "\\True " : ""}${restoreGraphics(cleanOptPrefix(o, false), vault)}}`),
        );
      } else if (kind === "truefalse") {
        const arr = (q.statementsTex ?? []).slice(0, 4);
        while (arr.length < 4) arr.push("");
        lines.push("\\choiceTF");
        arr.forEach((s, si) =>
          lines.push(`  {${ans && ans[si] === "Đ" ? "\\True " : ""}${restoreGraphics(cleanOptPrefix(s, true), vault)}}`),
        );
      } else if (kind === "short") {
        lines.push(`\\shortans{${ans ?? ""}}`);
      }
      lines.push("\\end{ex}");
    });
  }
  lines.push("\\end{document}");
  const assembledTex = lines.join("\n");
  const parsed = analyzeTexExam(assembledTex, fileName);
  let aiSolvedCount = 0;
  const aiSolvedKeys: Record<string, number[]> = {};
  for (const p of parsed.parts) {
    for (const q of p.questions) {
      const m = meta[`${p.part}:${q.index}`];
      if (m) {
        q.answer_source = m.origin;
        q.ai_hint = m.hint;
        if (m.origin === "ai_suggested") {
          aiSolvedCount += 1;
          (aiSolvedKeys[p.part] ??= []).push(q.index);
        }
      }
    }
  }
  const extra = [
    `✨ AI đã chuẩn hóa đề lệch mẫu sang cấu trúc ex_test (${parsed.total_questions} câu, bảo toàn ${vault.length}/${vault.length} khối hình TikZ/ảnh).`,
  ];
  if (aiSolvedCount > 0) {
    extra.push(
      `🤖 AI đã tự giải gợi ý ${aiSolvedCount} câu khuyết đáp án (viền cam) — giáo viên bắt buộc kiểm tra và tích xác nhận trước khi trộn.`,
    );
  }
  for (const n of norm.notes ?? []) if (n?.trim()) extra.push(`📌 ${n.trim()}`);
  return {
    analysis: {
      ...parsed,
      warnings: [...extra, ...(parsed.warnings ?? [])],
      normalized_tex: assembledTex,
      ai_solved_count: aiSolvedCount,
      ai_solved_keys: aiSolvedKeys,
      ai_mode_used: "full_normalize",
      ai_remaining_quota: remainingQuota,
    },
  };
}
