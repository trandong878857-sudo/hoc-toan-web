import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { inflateRawSync } from "node:zlib";
import { ExamWordBuilder, inlineTextRuns, tikzTokenFor } from "./docx";
import { authorizeDocxShuffleWithDeps } from "./standalone/shuffleAuth";
import { analyzeTexExam, resolveTexJobFile, shuffleTexExam, shuffleTexExamAsync } from "./texShuffler";
import { compileTikzBlocksToPngMap } from "./tikzCompile";

function listZipEntries(zipBytes: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  const out = new Map<string, Uint8Array>();
  let eocd = -1;
  for (let i = zipBytes.length - 22; i >= Math.max(0, zipBytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return out;
  const cdCount = view.getUint16(eocd + 10, true);
  let pos = view.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  for (let i = 0; i < cdCount; i++) {
    if (view.getUint32(pos, true) !== 0x02014b50) break;
    const compMethod = view.getUint16(pos + 10, true);
    const compSize = view.getUint32(pos + 20, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);
    const name = dec.decode(zipBytes.subarray(pos + 46, pos + 46 + nameLen));
    const lNameLen = view.getUint16(localOffset + 26, true);
    const lExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const rawData = zipBytes.subarray(dataStart, dataStart + compSize);
    const content = compMethod === 8 ? new Uint8Array(inflateRawSync(rawData)) : rawData;
    out.set(name, content);
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

function hasBinary(cmd: string, arg = "--version"): boolean {
  const res = spawnSync(cmd, [arg], { stdio: "ignore" });
  return !res.error && res.status === 0;
}

describe("ĐỢT 4 — Kiểm thử 5 điểm cốt lõi", () => {
  test("1) authorizeDocxShuffle ưu tiên x-teacher-token trước cookie owner_session và trả isOwner: false", async () => {
    const req = new Request("http://localhost:3000/api/docx-shuffle/status", {
      headers: {
        cookie: "owner_session=valid-owner-cookie-token",
        "x-teacher-token": "teacher_session_token_valid_1234567890",
      },
    });
    const url = new URL(req.url);
    const actor = await authorizeDocxShuffleWithDeps(req, url, {
      findTeacherSessionByToken: async (tok) =>
        tok === "teacher_session_token_valid_1234567890"
          ? { teacherId: 42, expiresAt: new Date(Date.now() + 60_000) }
          : null,
      findTeacherById: async (id) =>
        id === 42 ? { id: 42, email: "gv.co.ban@school.edu.vn", status: "approved" } : null,
      isOwnerRequest: () => true,
    });
    expect(actor).toEqual({
      ok: true,
      isOwner: false,
      teacherId: 42,
      email: "gv.co.ban@school.edu.vn",
    });

    // Token giáo viên hết hạn phải trả 401, KHÔNG rơi về owner_session
    const expiredActor = await authorizeDocxShuffleWithDeps(req, url, {
      findTeacherSessionByToken: async () => ({ teacherId: 42, expiresAt: new Date(Date.now() - 1_000) }),
      findTeacherById: async () => ({ id: 42, email: "gv.co.ban@school.edu.vn", status: "approved" }),
      isOwnerRequest: () => true,
    });
    expect(expiredActor.ok).toBe(false);
    if (!expiredActor.ok) expect(expiredActor.status).toBe(401);
  });

  test("2) analyzeTexExam bắt đúng detected_exam_code === '709' từ tiêu đề có 'Mã đề gốc: 709'", () => {
    const tex = `\\documentclass{article}
\\begin{document}
SỞ GD&ĐT TÂY NINH – ĐỀ ÔN TẬP NHANH (Mã đề gốc: 709)
\\begin{ex}
Tính $1 + 1$:
\\choice{\\True $2$}{$3$}{$4$}{$5$}
\\end{ex}
\\end{document}`;
    const analyzed = analyzeTexExam(tex, "de-709.tex");
    expect(analyzed.detected_exam_code).toBe("709");
  });

  test("3) inlineTextRuns xử lý \\textbf và dấu ~ sạch sẽ, không sót lệnh hay non-breaking space lạ", () => {
    const xml = inlineTextRuns("Mệnh đề nào sau đây \\textbf{sai}? Nếu $x=y$ thì $t~x = t~y$");
    expect(xml).not.toContain("\\textbf");
    expect(xml).not.toContain("~");
    expect(xml).not.toContain("\u00a0");
    expect(xml).toContain("<w:b/>");
    expect(xml).toContain(">sai<");
    expect(xml).toContain("t x = t y");
  });

  test("4) ExamWordBuilder.buildDocument tạo bảng Header 2 cột chuẩn Sở/Trường IN HOA, Môn TOÁN 11 và khung Mã đề", () => {
    const builder = new ExamWordBuilder();
    const parts = builder.buildDocument(
      {
        title: "Đề kiểm tra",
        grade: "Lớp 11",
        durationMinutes: 90,
        versionCode: "101",
        province: "tây ninh",
        school: "thpt chuyên hoàng lê kha",
        examPeriodLabel: "KIỂM TRA HỌC KỲ I",
        schoolYear: "2026 – 2027",
      },
      [
        {
          title: "PHẦN I. TRẮC NGHIỆM",
          rows: [
            {
              questionType: "multiple_choice",
              promptTex: "Giá trị của $\\sin 30^\\circ$ là:",
              shownOptions: ["$\\frac{1}{2}$", "$1$", "$0$", "$\\frac{\\sqrt{3}}{2}$"],
              answerText: "A",
              explanationTex: "Vì $\\sin 30^\\circ = \\frac{1}{2}$. Chọn A.",
            },
          ],
        },
      ],
      false,
    );
    const docXml = parts.documentXml;
    expect(docXml).toContain("SỞ GIÁO DỤC VÀ ĐÀO TẠO TÂY NINH");
    expect(docXml).toContain("TRƯỜNG THPT CHUYÊN HOÀNG LÊ KHA");
    expect(docXml).toContain("KIỂM TRA HỌC KỲ I NĂM HỌC 2026 – 2027");
    expect(docXml).toContain("Môn: TOÁN 11");
    expect(docXml).toContain("NUMPAGES");
    expect(docXml).toContain("Mã đề: 101");
    expect(docXml).toContain("w:tcBorders");
  });

  test("5) shuffleTexExam giữ nguyên solutionTex từ \\loigiai{...} vào file Word đáp án và biên dịch TikZ khi có pdflatex + pdftoppm", async () => {
    const texWithSolutionAndTikz = `\\documentclass{article}
\\usepackage{tikz}
\\begin{document}
\\begin{ex}
Cho đoạn thẳng $AB$ minh họa như hình vẽ:
\\begin{tikzpicture}
  \\draw[thick] (0,0) -- (2,0);
\\end{tikzpicture}
Độ dài $AB$ bằng bao nhiêu?
\\choice
{\\True $2$}
{$3$}
{$4$}
{$5$}
\\loigiai{Quan sát hình vẽ ta thấy đoạn $AB$ nối từ $(0,0)$ đến $(2,0)$ nên độ dài bằng $2$. Chọn A.}
\\end{ex}
\\end{document}`;

    const canCompileTikz = hasBinary("pdflatex", "--version") && hasBinary("pdftoppm", "-v");
    const shuffled = canCompileTikz
      ? await shuffleTexExamAsync({
          texSource: texWithSolutionAndTikz,
          fileName: "de-co-loigiai-tikz.tex",
          numVersions: 1,
          examCodePrefix: "101",
          seed: 12345,
        })
      : shuffleTexExam({
          texSource: texWithSolutionAndTikz,
          fileName: "de-co-loigiai-tikz.tex",
          numVersions: 1,
          examCodePrefix: "101",
          seed: 12345,
        });

    expect(shuffled.results.length).toBe(1);
    const v = shuffled.results[0]!;
    expect(v.parts[0]?.questions[0]?.solutionTex).toContain("Quan sát hình vẽ ta thấy đoạn $AB$");

    const answerDocx = resolveTexJobFile(shuffled.job_id, `dapan-${v.exam_code}.docx`);
    expect(answerDocx).not.toBeNull();
    const answerEntries = listZipEntries(answerDocx!.data);
    const answerXml = new TextDecoder().decode(answerEntries.get("word/document.xml") ?? new Uint8Array());
    expect(answerXml).toContain("ĐÁP ÁN VÀ HƯỚNG DẪN GIẢI CHI TIẾT");
    expect(answerXml).toContain("Quan sát hình vẽ ta thấy đoạn");

    if (canCompileTikz) {
      const tikzMap = await compileTikzBlocksToPngMap([texWithSolutionAndTikz]);
      expect(tikzMap.size).toBeGreaterThanOrEqual(1);
      const examDocx = resolveTexJobFile(shuffled.job_id, `de-${v.exam_code}.docx`);
      expect(examDocx).not.toBeNull();
      const examEntries = listZipEntries(examDocx!.data);
      const pngNames = Array.from(examEntries.keys()).filter((k) => k.startsWith("word/media/") && k.endsWith(".png"));
      expect(pngNames.length).toBeGreaterThanOrEqual(1);
    } else {
      const tikzCode = "\\begin{tikzpicture}\n  \\draw[thick] (0,0) -- (2,0);\n\\end{tikzpicture}";
      const token = tikzTokenFor(tikzCode);
      const png1x1 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=";
      const builder = new ExamWordBuilder(new Map([[token, { dataBase64: png1x1, widthPx: 120, heightPx: 60 }]]));
      const built = builder.buildDocument(
        { title: "Test TikZ", grade: "11", durationMinutes: 45, versionCode: "101" },
        [
          {
            title: "PHẦN I",
            rows: [
              {
                questionType: "multiple_choice",
                promptTex: `Hình:\n${tikzCode}`,
                shownOptions: ["1", "2", "3", "4"],
                answerText: "A",
                explanationTex: "",
              },
            ],
          },
        ],
        false,
      );
      expect(built.tikzProvidedCount).toBe(1);
      expect(built.mediaParts.some((m) => m.name.endsWith(".png"))).toBe(true);
      expect(built.documentXml).not.toContain("[Chưa có hình]");
    }
  });
});
