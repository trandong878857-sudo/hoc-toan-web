"""Sinh file bảng đáp án (.docx) + bảng đối chiếu thứ tự câu."""

from __future__ import annotations

import io
from typing import Any

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Cm, Pt


def _setup(doc: Document) -> None:
    style = doc.styles["Normal"]
    style.font.name = "Times New Roman"
    style.font.size = Pt(12)


def _title(doc: Document, text: str, size: int = 16) -> None:
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = p.add_run(text)
    run.bold = True
    run.font.name = "Times New Roman"
    run.font.size = Pt(size)


def _table(doc: Document, rows: list[list[str]], widths: list[float] | None = None):
    if not rows:
        return None
    t = doc.add_table(rows=len(rows), cols=len(rows[0]))
    t.style = "Table Grid"
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, row in enumerate(rows):
        for j, val in enumerate(row):
            cell = t.cell(i, j)
            cell.text = ""
            p = cell.paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            run = p.add_run(str(val))
            run.font.name = "Times New Roman"
            run.font.size = Pt(12)
            if i == 0:
                run.bold = True
    if widths:
        for j, w in enumerate(widths):
            for row in t.rows:
                row.cells[j].width = Cm(w)
    return t


def build_answer_key(report: dict, *, title: str = "BẢNG ĐÁP ÁN") -> bytes:
    """Tạo file .docx bảng đáp án từ report của engine."""
    doc = Document()
    _setup(doc)

    _title(doc, title.upper())
    code = report.get("exam_code")
    if code:
        _title(doc, f"MÃ ĐỀ: {code}", size=13)

    parts = {p["part"]: p for p in report.get("parts", [])}

    # ---------------- PHẦN I ----------------
    p1 = parts.get("I")
    if p1 and p1.get("questions"):
        doc.add_paragraph()
        _title(doc, "PHẦN I. Trắc nghiệm nhiều phương án lựa chọn", size=13)
        qs = p1["questions"]
        header = ["Câu"] + [str(q["index"]) for q in qs]
        answers = ["Đáp án"] + [(q["answer"] or "-") for q in qs]
        _table(doc, [header, answers])

    # ---------------- PHẦN II ----------------
    p2 = parts.get("II")
    if p2 and p2.get("questions"):
        doc.add_paragraph()
        _title(doc, "PHẦN II. Trắc nghiệm đúng sai", size=13)
        rows = [["Câu", "a)", "b)", "c)", "d)", "Câu gốc"]]
        for q in p2["questions"]:
            ans = q["answer"] or ""
            rows.append(
                [
                    str(q["index"]),
                    ans[0] if len(ans) > 0 else "-",
                    ans[1] if len(ans) > 1 else "-",
                    ans[2] if len(ans) > 2 else "-",
                    ans[3] if len(ans) > 3 else "-",
                    str(q["orig_index"]),
                ]
            )
        _table(doc, rows, widths=[1.6, 1.4, 1.4, 1.4, 1.4, 2.0])

    # ---------------- PHẦN III ----------------
    p3 = parts.get("III")
    if p3 and p3.get("questions"):
        doc.add_paragraph()
        _title(doc, "PHẦN III. Trả lời ngắn", size=13)
        rows = [["Câu", "Đáp số", "Câu gốc"]]
        for q in p3["questions"]:
            rows.append([str(q["index"]), q["answer"] or "-", str(q["orig_index"])])
        _table(doc, rows, widths=[2.0, 6.0, 3.0])

    # ---------------- ĐỐI CHIẾU THỨ TỰ ----------------
    doc.add_page_break()
    _title(doc, "BẢNG ĐỐI CHIẾU THỨ TỰ CÂU", size=13)
    doc.add_paragraph()
    rows = [["Phần", "Câu mới", "Câu gốc"]]
    for key in ("I", "II", "III"):
        p = parts.get(key)
        if not p:
            continue
        for q in p["questions"]:
            rows.append([key, str(q["index"]), str(q["orig_index"])])
    _table(doc, rows, widths=[2.5, 3.0, 3.0])

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def build_mapping_csv(report: dict) -> str:
    """Bảng đối chiếu dạng CSV (dễ mở bằng Excel)."""
    lines = ["phan,cau_moi,cau_goc,dap_an,dap_an_goc,thu_tu_phuong_an"]
    for p in report.get("parts", []):
        for q in p["questions"]:
            perm = "-".join(str(x + 1) for x in q.get("perm", []))
            lines.append(
                f"{p['part']},{q['index']},{q['orig_index']},{q.get('answer','')},{q.get('answer_original','')},{perm}"
            )
    return "\n".join(lines) + "\n"
