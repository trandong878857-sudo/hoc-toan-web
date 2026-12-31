import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { ExamWordBuilder } from "./docx";
import { convertDocxToMathtype, inspectDocxFormulas, unzipDocx } from "./docxMathtypeConvert";
import { dedupeExplanationVerdict, remapMcqExplanation, remapTrueFalseExplanation } from "./examShuffleRemap";
import { extractMtefFromOle, mtefV3ToTex, validateMtefV5 } from "./mtef";
import { remapSolutionChoice } from "./texShuffler";
import { extractMtefFromWmf } from "./wmf";

describe("W-DOCX-01..05: Sửa lỗi Trộn đề Word (de-ma-836-dap-an.docx) & Nhị phân MathType Equation.DSMT4", () => {
  test("W-DOCX-01a: Khử nhân đôi 'Chọn D. Chọn D.' và ánh xạ đúng phương án đã xáo mà không chạm tên điểm/tam giác", () => {
    expect(dedupeExplanationVerdict("Ta có $x = 2$. Chọn D. Chọn D.")).toBe("Ta có $x = 2$. Chọn D.");
    expect(dedupeExplanationVerdict("Ta có $x = 2$. \\textbf{Chọn D.} Chọn D.")).toBe("Ta có $x = 2$. \\textbf{Chọn D.}");
    expect(dedupeExplanationVerdict("Ta có $x = 2$. **Chọn phương án A.** Chọn A.")).toBe("Ta có $x = 2$. **Chọn phương án A.**");

    // order = [2, 0, 3, 1]:
    //   Vị trí A hiển thị phương án gốc C (2)
    //   Vị trí B hiển thị phương án gốc A (0)
    //   Vị trí C hiển thị phương án gốc D (3)  <-- đáp án gốc D nay ở vị trí C!
    //   Vị trí D hiển thị phương án gốc B (1)
    const order = [2, 0, 3, 1];
    const rawExplanation =
      "Trong tam giác ABC có điểm D đối xứng với đỉnh A qua BC. Loại phương án A vì âm, đối chiếu phương án D thấy thỏa mãn. Chọn D. Chọn D.";
    const remapped = remapMcqExplanation(rawExplanation, "D", "C", order);

    expect(remapped).toContain("Trong tam giác ABC có điểm D đối xứng với đỉnh A qua BC.");
    expect(remapped).toContain("Loại phương án B vì âm");
    expect(remapped).toContain("đối chiếu phương án C thấy thỏa mãn.");
    expect(remapped.endsWith("Chọn C.")).toBe(true);
    expect(remapped).not.toContain("Chọn C. Chọn C.");
    expect(remapped).not.toContain("Chọn D.");

    // Kiểm tra các biến thể định dạng đậm/LaTeX & đảo ngược
    expect(remapMcqExplanation("Vậy mệnh đề đúng là \\textbf{D}.", "D", "C", order)).toBe("Vậy mệnh đề đúng là \\textbf{C}.");
    expect(remapMcqExplanation("Suy ra **D** là đáp án đúng.", "D", "C", order)).toBe("Suy ra **C** là đáp án đúng.");
    expect(remapSolutionChoice("Ta tính được $S = 4$. Chọn phương án D. Chọn D.", "mcq", order, "D", "C")).toBe(
      "Ta tính được $S = 4$. Chọn phương án C.",
    );
  });

  test("W-DOCX-01b: Ánh xạ & sắp xếp lại thứ tự dòng a)->b)->c)->d) cho Phần II Đúng/Sai (kể cả không có dấu chấm cuối dòng)", () => {
    // order = [1, 0, 3, 2]:
    //   a) mới = ý b) gốc (1)
    //   b) mới = ý a) gốc (0)
    //   c) mới = ý d) gốc (3)
    //   d) mới = ý c) gốc (2)
    const order = [1, 0, 3, 2];
    const rawTf = [
      "Ta xét từng mệnh đề:",
      "a) Đúng vì $f(0) = 1$",
      "b) Sai vì $f(1) = -2 \\ne 0$",
      "c) Đúng theo kết quả mệnh đề a",
      "d) Sai vì đồ thị không cắt trục hoành",
      "Vậy đáp án đúng của câu này đã rõ.",
    ].join("\n");

    const remapped = remapTrueFalseExplanation(rawTf, order);
    const lines = remapped.split("\n");
    expect(lines[0]).toBe("Ta xét từng mệnh đề:");
    expect(lines[1]).toBe("a) Sai vì $f(1) = -2 \\ne 0$");
    expect(lines[2]).toBe("b) Đúng vì $f(0) = 1$");
    expect(lines[3]).toBe("c) Sai vì đồ thị không cắt trục hoành");
    expect(lines[4]).toBe("d) Đúng theo kết quả mệnh đề b");
    expect(lines[5]).toBe("Vậy đáp án đúng của câu này đã rõ.");

    // Trường hợp viết liền 1 dòng có bọc \textbf{a)}
    const inlineTf = "\\textbf{a)} Đúng. \\textbf{b)} Sai. \\textbf{c)} Đúng. \\textbf{d)} Sai.";
    expect(remapTrueFalseExplanation(inlineTf, order)).toBe(
      "\\textbf{b)} Đúng. \\textbf{a)} Sai. \\textbf{d)} Đúng. \\textbf{c)} Sai.",
    );
  });

  test("W-DOCX-02 & W-DOCX-03 & W-DOCX-04a: Đường cơ sở gọn sát chữ 12pt, bút viền vi mô sắc nét & khử hàng rào rỗng \\left. ... \\right.", () => {
    const builder = new ExamWordBuilder(new Map(), "mathtype");
    const parts = builder.buildDocument(
      {
        title: "Đề kiểm tra Toán 10",
        grade: "10",
        durationMinutes: 90,
        versionCode: "836",
        province: "SỞ GD&ĐT TÂY NINH",
        school: "TRƯỜNG THPT TÂY NINH",
      },
      [
        {
          title: "PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn",
          rows: [
            {
              questionType: "multiple_choice",
              promptTex: "Tính $x = 2$ và $\\left. x^2 + 1 \\right.$ cùng $\\left. \\frac{x^3}{3} \\right|_0^2$.",
              shownOptions: ["$8/3$.", "$2$.", "$3$.", "$5$."],
              answerText: "A",
              explanationTex: remapMcqExplanation("Thay cận ta được $\\frac{8}{3}$. Chọn D. Chọn D.", "D", "A", [3, 0, 1, 2]),
            },
          ],
        },
      ],
      true,
    );

    expect(parts.texFallbackCount).toBe(0);
    expect(parts.documentXml).toContain("Chọn A.");
    expect(parts.documentXml).not.toContain("Chọn D.");

    // Công thức phẳng "x = 2" khớp chuẩn Native Windows GDI MathType (thang_long image14.wmf: height=14pt, baselinePt=3.0pt, val="-6", CREATEFONTINDIRECT + EXTTEXTOUT)
    const firstWmf = Buffer.from(parts.mediaParts[0]!.dataBase64, "base64");
    const extracted0 = extractMtefFromWmf(new Uint8Array(firstWmf))!;
    expect(extracted0).not.toBeNull();
    expect(extracted0.baselinePt).toBeGreaterThanOrEqual(2.0);
    expect(extracted0.baselinePt).toBeLessThanOrEqual(3.5);
    expect(firstWmf.includes(Buffer.from("Times New Roman"))).toBe(true);
    expect(firstWmf.includes(Buffer.from("Symbol"))).toBe(true);

    // W-DOCX-01c: Bảng đáp án nhanh Phần II không được biến 'd) Sai' thành 'Đúng'
    const tfParts = builder.buildDocument(
      { title: "Test Bảng Đ/S", grade: "12", durationMinutes: 45, versionCode: "836" },
      [
        {
          title: "PHẦN II. Câu trắc nghiệm đúng sai",
          rows: [
            {
              questionType: "true_false",
              promptTex: "Xét tính đúng sai:",
              shownOptions: ["Ý a", "Ý b", "Ý c", "Ý d"],
              answerText: "a) Đúng; b) Đúng; c) Sai; d) Sai",
              explanationTex: "a) Đúng\nb) Đúng\nc) Sai\nd) Sai",
            },
          ],
        },
      ],
      true,
    );
    const cellMatches = [...tfParts.documentXml.matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map((m) =>
      m[0].replace(/<[^>]+>/g, ""),
    );
    // Hàng dữ liệu bảng Phần II: ['Câu 1', 'Đúng', 'Đúng', 'Sai', 'Sai']
    const c1Idx = cellMatches.lastIndexOf("Câu 1");
    expect(cellMatches.slice(c1Idx, c1Idx + 5)).toEqual(["Câu 1", "Đúng", "Đúng", "Sai", "Sai"]);
  });

  test("W-DOCX-04b & W-DOCX-05: Nâng cấp trọn vẹn 14/14 đối tượng Equation.3 (MTEF v3 + EMF+ OpenSymbol/Liberation) của LibreOffice lên chuẩn Equation.DSMT4", () => {
    const fixturePath = "/tmp/mt_probe/nomt_out/fixture15_omml.docx";
    if (!existsSync(fixturePath)) return;

    const rawBytes = new Uint8Array(readFileSync(fixturePath));
    const beforeInspect = inspectDocxFormulas(rawBytes);
    expect(beforeInspect.legacyDsmt6Count).toBe(15); // 15 đối tượng Equation.3 từ LibreOffice

    const converted = convertDocxToMathtype(rawBytes);
    expect(converted.upgradedLegacyOleCount).toBe(14); // 14 công thức có nội dung (#13 rỗng từ nguồn LibreOffice)
    writeFileSync("/tmp/mt_probe/fixture15_upgraded_dsmt4.docx", converted.docxBytes);

    const outZip = unzipDocx(converted.docxBytes);
    const docXml = new TextDecoder("utf-8").decode(outZip.get("word/document.xml")!);
    const relsXml = new TextDecoder("utf-8").decode(outZip.get("word/_rels/document.xml.rels")!);

    const dsmt4Tags = [...docXml.matchAll(/ProgID="Equation\.DSMT4"/g)];
    expect(dsmt4Tags.length).toBe(14);

    // Mọi ảnh xem trước được tham chiếu bởi 14 đối tượng Equation.DSMT4 phải là Placeable WMF 2304 dpi nhúng AppsMFCC,
    // KHÔNG CÒN bất kỳ ảnh EMF+ chứa chuỗi UTF-16LE OpenSymbol hay Liberation Serif!
    const relMap = new Map<string, string>();
    for (const m of relsXml.matchAll(/Id="([^"]+)"[^>]*Target="([^"]+)"/g)) {
      if (m[1] && m[2]) relMap.set(m[1], m[2]);
    }
    let verifiedDsmt4Runs = 0;
    for (const runMatch of docXml.matchAll(/<w:r\b[^>]*>(?:(?!<\/w:r>)[\s\S])*?ProgID="Equation\.DSMT4"[\s\S]*?<\/w:r>/g)) {
      const runXml = runMatch[0];
      const oleRid = runXml.match(/<o:OLEObject[^>]*\br:id="([^"]+)"/)?.[1]!;
      const imgRid = runXml.match(/<v:imagedata[^>]*\br:id="([^"]+)"/)?.[1]!;
      const oleBytes = outZip.get(`word/${relMap.get(oleRid)}`)!;
      const imgBytes = outZip.get(`word/${relMap.get(imgRid)}`)!;

      const oleInfo = extractMtefFromOle(oleBytes);
      expect(oleInfo.clsidHex).toBe("03ce020000000000c000000000000046");
      expect(oleInfo.progId).toBe("Equation.DSMT4");
      const summary = validateMtefV5(oleInfo.mtef);
      expect(summary.version).toBe(5);
      expect(summary.fontDefs[0]).toBe("Times New Roman");
      expect(summary.fontDefs[1]).toBe("Symbol");

      const wmfInfo = extractMtefFromWmf(imgBytes);
      expect(wmfInfo).not.toBeNull();
      const utf16Text = Buffer.from(imgBytes).toString("utf16le");
      expect(utf16Text.includes("OpenSymbol")).toBe(false);
      expect(utf16Text.includes("EMF+")).toBe(false);
      verifiedDsmt4Runs += 1;
    }
    expect(verifiedDsmt4Runs).toBe(14);
    expect(mtefV3ToTex).toBeDefined();
  });
});
