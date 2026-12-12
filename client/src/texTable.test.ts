// TeX tabular parser tests - real V-ACT fixtures.
// The 3 blocks live in ./texTable.fixtures.txt (byte-exact copies of the
// tabular blocks in /tmp/vact-tables.txt: library_exam_questions exam_id=3,
// positions 65, 69, 79). The live-file test re-reads that file when it
// exists and runs the same assertions, so a re-extraction from the DB
// stays covered.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  findTabularBlocks,
  parseColumnSpec,
  parseTabularBlock,
  parseTabularText,
  stripLayoutCommands,
  type TexTable,
} from "./texTable";

const FIXTURE_TEXT = readFileSync(new URL("./texTable.fixtures.txt", import.meta.url), "utf-8");
const EMBEDDED_BLOCKS: string[] = FIXTURE_TEXT.split("\n%===TEX-TABLE-FIXTURE-BOUNDARY===%\n")
  .map((s) => s.trim())
  .filter(Boolean);

function allCellText(table: TexTable): string[] {
  return table.rows.flatMap((row) => row.cells.map((c) => c.content));
}

function assertNoRawTex(table: TexTable) {
  const banned = ["\\hline", "\\multirow", "\\multicolumn", "\\parbox", "\\cline", "\\begin{center}", "\\end{center}", "\\small", "\\centering"];
  for (const content of allCellText(table)) {
    for (const token of banned) {
      expect(content, `cell content must not contain ${token}: ${content}`).not.toContain(token);
    }
  }
  expect(table.warnings).toEqual([]);
}

// Independent grid check: place every cell's colspan/rowspan on a grid and
// assert each row fills exactly `columns` cells with no overlap and no gap
// (this is what the rowspan bookkeeping is for).
function assertGridFills(table: TexTable) {
  const occupiedUntil: number[] = new Array<number>(table.columns).fill(-1);
  table.rows.forEach((row, r) => {
    let col = 0;
    let covered = 0;
    for (const cell of row.cells) {
      while (col < table.columns && (occupiedUntil[col] ?? -1) >= r) {
        col += 1;
        covered += 1;
      }
      expect(col + cell.colspan, `row ${r + 1} overflows`).toBeLessThanOrEqual(table.columns);
      for (let k = 0; k < cell.colspan; k += 1) {
        expect((occupiedUntil[col + k] ?? -1) >= r, `row ${r + 1} col ${col + k} overlap`).toBe(false);
        if (cell.rowspan > 1) occupiedUntil[col + k] = r + cell.rowspan - 1;
      }
      col += cell.colspan;
      covered += cell.colspan;
    }
    while (col < table.columns && (occupiedUntil[col] ?? -1) >= r) {
      col += 1;
      covered += 1;
    }
    expect(covered, `row ${r + 1} must fill all ${table.columns} columns`).toBe(table.columns);
  });
}

function checkAllTables(blocks: string[], label: string) {
  describe(label, () => {
    const tables = blocks.map((b) => {
      const found = findTabularBlocks(b);
      expect(found).toHaveLength(1);
      const table = parseTabularBlock(found[0]!);
      expect(table).not.toBeNull();
      return table!;
    });

    test("table 1 (employment stats): 6 cols, 6 rows, multirow + multicolumn header", () => {
      const t = tables[0]!;
      expect(t.columns).toBe(6);
      expect(t.rows).toHaveLength(6);
      const head = t.rows[0]!.cells;
      expect(head).toHaveLength(4);
      expect(head[0]).toMatchObject({ content: "**STT**", rowspan: 2, colspan: 1 });
      expect(head[1]).toMatchObject({ content: "**Lĩnh vực việc làm**", rowspan: 2, colspan: 1 });
      expect(head[2]).toMatchObject({ content: "**Khóa tốt nghiệp 2018**", rowspan: 1, colspan: 2 });
      expect(head[3]).toMatchObject({ content: "**Khóa tốt nghiệp 2019**", rowspan: 1, colspan: 2 });
      // Row 2: the two empty placeholders under the rowspan cells are
      // dropped, so only the 4 sub-header cells remain.
      expect(t.rows[1]!.cells.map((c) => c.content)).toEqual(["**Nữ**", "**Nam**", "**Nữ**", "**Nam**"]);
      expect(t.rows[2]!.cells.map((c) => c.content)).toEqual(["1", "Giảng dạy", "25", "45", "25", "65"]);
      expect(t.rows[5]!.cells.map((c) => c.content)).toEqual(["4", "Bảo hiểm", "12", "100", "3", "5"]);
      assertNoRawTex(t);
      assertGridFills(t);
    });

    test("table 2 (fruit prices): 8 cols, 9 rows, parbox + empty cells", () => {
      const t = tables[1]!;
      expect(t.columns).toBe(8);
      expect(t.rows).toHaveLength(9);
      const head = t.rows[0]!.cells;
      expect(head).toHaveLength(5);
      expect(head[0]).toMatchObject({ content: "**Loại**", rowspan: 2, colspan: 1 });
      expect(head[1]).toMatchObject({ content: "**Ngày thứ nhất**", colspan: 2 });
      expect(head[4]).toMatchObject({ content: "**Giá bán trung bình (đồng/kg)**", rowspan: 2, colspan: 1 });
      // Row 2: parbox unwrapped, \centering stripped, placeholders dropped.
      expect(t.rows[1]!.cells.map((c) => c.content)).toEqual([
        "**Số lượng (kg)**", "**Giá bán (đồng/kg)**",
        "**Số lượng (kg)**", "**Giá bán (đồng/kg)**",
        "**Số lượng (kg)**", "**Giá bán (đồng/kg)**",
      ]);
      // Cam row keeps its empty cell (day-2 quantity is blank in source).
      expect(t.rows[2]!.cells.map((c) => c.content)).toEqual(["Cam", "10", "40.000", "", "10.000", "20", "25.000", "20.000"]);
      expect(t.rows[8]!.cells.map((c) => c.content)).toEqual(["Mít", "25", "45.000", "", "", "25", "42.000", "42.500"]);
      assertNoRawTex(t);
      assertGridFills(t);
    });

    test("table 3 (stomata density): 3 cols, 5 rows, math + bold in cells", () => {
      const t = tables[2]!;
      expect(t.columns).toBe(3);
      expect(t.rows).toHaveLength(5);
      expect(t.rows[0]!.cells.map((c) => c.content)).toEqual([
        "**Cây**", "**Bề mặt lá**", "Mật độ khí khổng (khí khổng/mm$^2$)",
      ]);
      // The third header cell is a whole-cell **bold** span wrapping math:
      // the markers are stripped and carried as a bold flag (MathText
      // cannot render bold around $...$ — its math splitter breaks the
      // markers). The other two keep their markers (no math inside).
      expect(t.rows[0]!.cells.map((c) => c.bold)).toEqual([false, false, true]);
      expect(t.rows[1]!.cells[0]).toMatchObject({ content: "**Cây X**", rowspan: 2, colspan: 1 });
      expect(t.rows[1]!.cells.map((c) => c.content)).toEqual(["**Cây X**", "Mặt trên", "50"]);
      // Row 3: placeholder under the Cây X rowspan is dropped.
      expect(t.rows[2]!.cells.map((c) => c.content)).toEqual(["Mặt dưới", "350"]);
      expect(t.rows[3]!.cells[0]).toMatchObject({ content: "**Cây Y**", rowspan: 2, colspan: 1 });
      expect(t.rows[4]!.cells.map((c) => c.content)).toEqual(["Mặt dưới", "80"]);
      assertNoRawTex(t);
      assertGridFills(t);
    });
  });
}

checkAllTables(EMBEDDED_BLOCKS, "bundled V-ACT fixtures");

describe("live fixture file /tmp/vact-tables.txt", () => {
  test("re-extracts the same 3 tables (skipped when the file is absent)", async () => {
    const file = Bun.file("/tmp/vact-tables.txt");
    if (!(await file.exists())) {
      console.log("live fixture file absent - bundled fixtures still cover the tables");
      return;
    }
    const text = await file.text();
    const blocks = findTabularBlocks(text);
    expect(blocks).toHaveLength(3);
    // The question for table 3 also carries a TikZ bar chart before the
    // table - the tabular finder must not be confused by it.
    expect(text).toContain("\\begin{tikzpicture}");
    const tables = blocks.map((b) => parseTabularBlock(b)!);
    expect(tables.map((t) => [t.columns, t.rows.length])).toEqual([[6, 6], [8, 9], [3, 5]]);
    for (const t of tables) {
      assertNoRawTex(t);
      assertGridFills(t);
    }
  });
});

describe("parser details", () => {
  test("stripLayoutCommands removes center/small/footnotesize/noindent", () => {
    const input = "A\\begin{center}B\\centering C\\small D\\footnotesize E\\normalsize F\\large G\\Large H\\noindent I\\end{center}J";
    // Spaces between the commands are kept - only the commands go away.
    expect(stripLayoutCommands(input)).toBe("AB C D E F G H IJ");
    // The real-world form: \begin{center} on its own line, followed by
    // a newline (no word boundary after the closing brace).
    expect(stripLayoutCommands("before\n\\begin{center}\n\\begin{tabular}")).toBe("before\n\n\\begin{tabular}");
    expect(stripLayoutCommands("x\\end{center}\n")).toBe("x\n");
    // A longer command name must not be cut short (\smallish stays).
    expect(stripLayoutCommands("\\smallish")).toBe("\\smallish");
  });

  test("stripLayoutCommands removes \\vspace and \\hspace (with braced length)", () => {
    // Seen in the wild in solutions (Q20: \vspace{0.3cm}, Q40: \vspace{0.5cm}).
    expect(stripLayoutCommands("A\\vspace{0.3cm}B")).toBe("AB");
    expect(stripLayoutCommands("A\\vspace*{0.5cm}B")).toBe("AB");
    expect(stripLayoutCommands("A\\hspace{1cm}B")).toBe("AB");
    expect(stripLayoutCommands("A\\vspace B")).toBe("A\\vspace B");
  });

  test("whole-cell **bold** wrapping math is unwrapped with a bold flag", () => {
    const table = parseTabularText("\\begin{tabular}{|l|}\\hline\n**Mật độ (mm$^2$)**\\\\\n\\hline\n\\end{tabular}")!;
    expect(table.rows[0]!.cells[0]).toMatchObject({ content: "Mật độ (mm$^2$)", bold: true });
    // No math inside: the markers stay (MathText renders those fine).
    const plain = parseTabularText("\\begin{tabular}{|l|}\\hline\n**Cây X**\\\\\n\\hline\n\\end{tabular}")!;
    expect(plain.rows[0]!.cells[0]).toMatchObject({ content: "**Cây X**", bold: false });
    // Several bold spans in one cell: left alone.
    const multi = parseTabularText("\\begin{tabular}{|l|}\\hline\n**A** and **B$^2$**\\\\\n\\hline\n\\end{tabular}")!;
    expect(multi.rows[0]!.cells[0]).toMatchObject({ content: "**A** and **B$^2$**", bold: false });
  });

  test("column spec: c/l/r, pipes, p{...}", () => {
    expect(parseColumnSpec("|c|l|c|c|c|c|")).toEqual(["center", "left", "center", "center", "center", "center"]);
    expect(parseColumnSpec("|l|p{3cm}|r|")).toEqual(["left", "left", "right"]);
    expect(parseColumnSpec("@{}llr@{}")).toEqual(["left", "left", "right"]);
  });

  test("column spec: *{n}{spec} repeats the inner spec (CK1 Đề 01 #16)", () => {
    expect(parseColumnSpec("|*{10}{c|}")).toEqual(new Array(10).fill("center"));
    expect(parseColumnSpec("|c|*{3}{c|}|")).toEqual(["center", "center", "center", "center"]);
    expect(parseColumnSpec("|*{2}{cc}|")).toEqual(["center", "center", "center", "center"]);
    expect(parseColumnSpec("|*{2}{l}*{2}{r}|")).toEqual(["left", "left", "right", "right"]);
  });

  test("20-number data table with |*{10}{c|}: all 10 columns, both rows full", () => {
    const table = parseTabularText(
      "\\begin{tabular}{|*{10}{c|}}\n\\hline\n$0$ & $340$ & $70$ & $140$ & $200$ & $180$ & $210$ & $150$ & $100$ & $130$ \\\\\n\\hline\n$140$ & $180$ & $190$ & $160$ & $290$ & $50$ & $220$ & $180$ & $200$ & $210$ \\\\\n\\hline\n\\end{tabular}",
    );
    expect(table).not.toBeNull();
    expect(table!.columns).toBe(10);
    expect(table!.rows).toHaveLength(2);
    expect(table!.rows[0]!.cells.map((c) => c.content)).toEqual(["$0$", "$340$", "$70$", "$140$", "$200$", "$180$", "$210$", "$150$", "$100$", "$130$"]);
    expect(table!.rows[1]!.cells.map((c) => c.content)).toEqual(["$140$", "$180$", "$190$", "$160$", "$290$", "$50$", "$220$", "$180$", "$200$", "$210$"]);
    expect(table!.warnings).toEqual([]);
    assertGridFills(table!);
  });

  test("\\\\ row ends and multicolumn alignment", () => {
    const table = parseTabularText("\\begin{tabular}{|l|c|r|}\\hline A & B & C \\\\ D & \\multicolumn{2}{r|}{E} \\\\ \\hline \\end{tabular}");
    expect(table).not.toBeNull();
    expect(table!.columns).toBe(3);
    expect(table!.rows).toHaveLength(2);
    expect(table!.rows[0]!.cells.map((c) => c.content)).toEqual(["A", "B", "C"]);
    expect(table!.rows[1]!.cells).toHaveLength(2);
    expect(table!.rows[1]!.cells[1]).toMatchObject({ content: "E", colspan: 2, align: "right" });
  });

  test("nested tabular inside a cell renders as plain text, no recursion", () => {
    const table = parseTabularText("\\begin{tabular}{|l|l|}\\hline Outer & \\begin{tabular}{|c|}\\hline inner \\\\ \\hline \\end{tabular} \\\\ \\hline \\end{tabular}");
    expect(table).not.toBeNull();
    expect(table!.rows).toHaveLength(1);
    expect(table!.rows[0]!.cells.map((c) => c.content)).toEqual(["Outer", "inner"]);
    assertGridFills(table!);
  });

  test("no tabular -> null", () => {
    expect(parseTabularText("just some text with $x^2$ and **bold**")).toBeNull();
    expect(findTabularBlocks("no tables here")).toEqual([]);
  });

  test("short rows without rowspan placeholders keep their cells", () => {
    const table = parseTabularText("\\begin{tabular}{|c|c|c|c|}\\hline \\multirow{2}{*}{A} & B & C & D \\\\ E \\\\ \\hline \\end{tabular}");
    expect(table).not.toBeNull();
    expect(table!.rows).toHaveLength(2);
    // Row 2 lists only "E" (no empty placeholder under the rowspan): the
    // positional pass would drop it, so the parser retries at the next
    // free column and the cell survives.
    expect(table!.rows[1]!.cells.map((c) => c.content)).toEqual(["E"]);
    expect(table!.warnings).toEqual([]);
  });
});

describe("parseTabularText — math trong ô bảng không tách hàng (CD01 Q99/Q109/Q126)", () => {
  test("\\\\ trong $...$ aligned không tách hàng; ô giữ nguyên aligned (Q109)", () => {
    const table = parseTabularText(
      "\\begin{tabular}{|l|l|}\\hline\n**Y** & **Giai** \\\\ \\hline\n" +
      "a) D & $A=\\left\\{-2;-1\\right\\}$ \\\\ \\hline\n" +
      "b) S & $x^{2}+x-2=0\\Leftrightarrow \\left[\\begin{aligned} x=1 \\\\ x=-2 \\end{aligned}\\right.$ text. \\\\ \\hline\n" +
      "c) D & Text c. \\\\ \\hline\n" +
      "\\end{tabular}",
    );
    expect(table).not.toBeNull();
    expect(table!.rows).toHaveLength(4);
    const cellB = table!.rows[2]!.cells[1]!.content;
    expect(cellB).toContain("\\begin{aligned}");
    expect(cellB).toContain("\\end{aligned}");
    expect(cellB).toContain("x=-2");
    expect(cellB).not.toContain("\\hline");
    expect(table!.rows[3]!.cells[0]!.content).toContain("c)");
    assertGridFills(table!);
    assertNoRawTex(table!);
  });

  test("\\left\\{...\\right.$ không làm lệch đếm ngoặc, các hàng sau còn nguyên (Q99)", () => {
    const table = parseTabularText(
      "\\begin{tabular}{|l|l|}\\hline\n**Y** & **Giai** \\\\ \\hline\n" +
      "a) D & Text $a=m+1$ here. \\\\ \\hline\n" +
      "b) S & $\\Leftrightarrow \\left\\{\\begin{aligned} a\\ne 0 \\\\ \\Delta >0 \\end{aligned}\\right.$ text. \\\\ \\hline\n" +
      "c) D & Text c. \\\\ \\hline\n" +
      "d) D & Text d. \\\\ \\hline\n" +
      "\\end{tabular}",
    );
    expect(table).not.toBeNull();
    expect(table!.rows).toHaveLength(5);
    expect(table!.rows[2]!.cells[0]!.content).toContain("b)");
    expect(table!.rows[3]!.cells[0]!.content).toContain("c)");
    expect(table!.rows[4]!.cells[0]!.content).toContain("d)");
    expect(allCellText(table!).join(" ")).not.toContain("\\hline");
    assertGridFills(table!);
    assertNoRawTex(table!);
  });

  test("& trong aligned không tách ô", () => {
    const table = parseTabularText(
      "\\begin{tabular}{|l|l|}\\hline\nA & $\\begin{aligned} x &= 1 \\\\ y &= 2 \\end{aligned}$ \\\\ \\hline\n\\end{tabular}",
    );
    expect(table).not.toBeNull();
    expect(table!.rows).toHaveLength(1);
    expect(table!.rows[0]!.cells).toHaveLength(2);
    expect(table!.rows[0]!.cells[1]!.content).toContain("x &= 1");
    expect(table!.rows[0]!.cells[1]!.content).toContain("y &= 2");
    // Bare aligned without $...$ is protected the same way.
    const bare = parseTabularText(
      "\\begin{tabular}{|l|l|}\\hline\nA & \\begin{aligned} x &= 1 \\\\ y &= 2 \\end{aligned} \\\\ \\hline\n\\end{tabular}",
    );
    expect(bare).not.toBeNull();
    expect(bare!.rows).toHaveLength(1);
    expect(bare!.rows[0]!.cells).toHaveLength(2);
    expect(bare!.rows[0]!.cells[1]!.content).toContain("x &= 1");
  });

  test("\\newline trong ô thành ngắt dòng \\\\, không rò chữ thô (Q99/Q100/Q126)", () => {
    const table = parseTabularText(
      "\\begin{tabular}{|l|l|}\\hline\n**Y** & **Giai** \\\\ \\hline\n" +
      "a) D & Text one \\newline text two. \\\\ \\hline\n" +
      "d) S & Line one \\newline line two \\newline line three. \\\\ \\hline\n" +
      "\\end{tabular}",
    );
    expect(table).not.toBeNull();
    expect(table!.rows).toHaveLength(3);
    expect(allCellText(table!).join(" ")).not.toContain("\\newline");
    expect(table!.rows[1]!.cells[1]!.content).toContain("Text one \\\\ text two.");
    expect(table!.rows[2]!.cells[1]!.content).toContain("Line one \\\\ line two \\\\ line three.");
  });

  test("$ không đóng không nuốt phần còn lại của bảng", () => {
    const table = parseTabularText(
      "\\begin{tabular}{|l|l|}\\hline\nA & price $5 and text \\\\ \\hline\nB & next row \\\\ \\hline\n\\end{tabular}",
    );
    expect(table).not.toBeNull();
    expect(table!.rows).toHaveLength(2);
    expect(table!.rows[0]!.cells.map((c) => c.content)).toEqual(["A", "price $5 and text"]);
    expect(table!.rows[1]!.cells.map((c) => c.content)).toEqual(["B", "next row"]);
  });
});
