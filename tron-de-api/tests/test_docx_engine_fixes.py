"""Kiểm thử nghiệm thu Hạng mục 1 & 4 cho tron-de-api/app/core/docx_engine.py."""

from __future__ import annotations

import io
import sys
import unittest
from pathlib import Path

from docx import Document
from docx.shared import RGBColor

# Đảm bảo import được app.core.docx_engine dù chạy từ thư mục nào
ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.core.docx_engine import (  # noqa: E402
    W_B,
    W_COLOR,
    W_HIGHLIGHT,
    W_P,
    W_RPR,
    W_TBL,
    W_U,
    collect_answers,
    detect_document_exam_code,
    para_text,
    parse_docx,
    shuffle_docx,
)


def _build_comprehensive_test_docx() -> bytes:
    """Tạo file .docx kiểm thử toàn diện:
    - Tiêu đề chứa 'SỞ GD&ĐT TÂY NINH — ĐỀ ÔN TẬP NHANH (Mã đề gốc: 709)'
    - PHẦN I (5 câu MCQ):
      + Câu 1: đáp án trong 'Lời giải: ... Chọn A.' (có nhắc 'chọn B' ở giữa để kiểm lấy 'Chọn' cuối cùng)
      + Câu 2: phương án B tô màu xanh dương (#0070C0)
      + Câu 3: phương án C in đậm tương phản 1/4
      + Câu 4: phương án *D. đánh dấu sao
      + Câu 5: đáp án nằm ở bảng <w:tbl> BẢNG ĐÁP ÁN cuối đề (chỉ số 5 -> B)
    - PHẦN II (1 câu Đúng/Sai, đánh số nối tiếp toàn đề = Câu 6):
      + Đáp án nằm ở cuối đề dạng 'Câu 6: ĐSĐS' (test fallback global_index = 6)
    - PHẦN III (2 câu Trả lời ngắn, đánh số nối tiếp toàn đề = Câu 7, Câu 8):
      + Câu 7: đáp án nằm trong khối 'Lời giải: ... Vậy: -0,25.'
      + Câu 8: đáp án nằm ở cuối đề dạng 'Câu 8: 42' (test fallback global_index = 8)
    """
    doc = Document()
    doc.add_paragraph("SỞ GD&ĐT TÂY NINH — ĐỀ ÔN TẬP NHANH (Mã đề gốc: 709)")

    doc.add_paragraph("PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn.")

    # Câu 1: Lời giải có Chọn A cuối cùng
    doc.add_paragraph("Câu 1. Tập xác định của hàm đa thức là gì?")
    doc.add_paragraph("A. R\tB. (0; +oo)\tC. (-oo; 0)\tD. R \\ {0}")
    doc.add_paragraph("Lời giải: Không chọn B vì hàm đa thức xác định với mọi x thuộc R. Chọn A.")

    # Câu 2: Màu xanh dương (#0070C0) ở phương án B
    doc.add_paragraph("Câu 2. Đạo hàm của x^2 là?")
    p2 = doc.add_paragraph()
    p2.add_run("A. x\t")
    r2b = p2.add_run("B. 2x")
    r2b.font.color.rgb = RGBColor(0x00, 0x70, 0xC0)
    p2.add_run("\tC. 2\tD. x^3")

    # Câu 3: In đậm tương phản 1/4 ở phương án C
    doc.add_paragraph("Câu 3. Giá trị của 3^2 là?")
    p3 = doc.add_paragraph()
    p3.add_run("A. 6\tB. 8\t")
    r3c_lbl = p3.add_run("C. ")
    r3c_lbl.bold = True
    r3c_body = p3.add_run("9")
    r3c_body.bold = True
    p3.add_run("\tD. 12")

    # Câu 4: Dấu *D.
    doc.add_paragraph("Câu 4. Nghiệm của x - 5 = 0 là?")
    doc.add_paragraph("A. 1\tB. 2\tC. 3\t*D. 5")

    # Câu 5: Đáp án chỉ nằm ở bảng BẢNG ĐÁP ÁN cuối đề
    doc.add_paragraph("Câu 5. Tổng 4 + 6 bằng?")
    doc.add_paragraph("A. 8\tB. 10\tC. 11\tD. 12")

    # PHẦN II: Đúng / Sai (global_index = 6)
    doc.add_paragraph("PHẦN II. Câu trắc nghiệm đúng sai.")
    doc.add_paragraph("Câu 6. Xét hàm số f(x) = x^2 - 1:")
    doc.add_paragraph("a) f(0) = -1")
    doc.add_paragraph("b) f(1) = 2")
    doc.add_paragraph("c) Đồ thị là parabol")
    doc.add_paragraph("d) f(-1) = 5")

    # PHẦN III: Trả lời ngắn (global_index = 7, 8)
    doc.add_paragraph("PHẦN III. Câu trắc nghiệm trả lời ngắn.")
    doc.add_paragraph("Câu 7. Giải 4x + 1 = 0.")
    doc.add_paragraph("Lời giải: Ta có 4x = -1 nên x = -0,25. Vậy: -0,25.")
    doc.add_paragraph("Câu 8. Tính 6 * 7.")

    # BẢNG ĐÁP ÁN cuối đề (gồm <w:tbl> và đoạn text)
    doc.add_paragraph("BẢNG ĐÁP ÁN")
    tbl = doc.add_table(rows=2, cols=5)
    for idx in range(5):
        tbl.cell(0, idx).text = f"Câu {idx + 1}"
    for idx, ans in enumerate(["A", "B", "C", "D", "B"]):
        tbl.cell(1, idx).text = ans
    doc.add_paragraph("Câu 6: ĐSĐS")
    doc.add_paragraph("Câu 8: 42")

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


class TestDocxEngineFixes(unittest.TestCase):
    def test_exam_code_detection_and_replacement_variants(self):
        variants = [
            ("SỞ GD&ĐT TÂY NINH — ĐỀ ÔN TẬP NHANH (Mã đề gốc: 709)", "709", "Mã đề gốc: 101"),
            ("Mã đề chính thức: 102", "102", "Mã đề chính thức: 101"),
            ("Mã đề số: 205", "205", "Mã đề số: 101"),
            ("Mã đề minh họa: 301", "301", "Mã đề minh họa: 101"),
            ("Mã đề 408", "408", "Mã đề 101"),
        ]
        for header_text, expected_code, expected_replaced in variants:
            doc = Document()
            doc.add_paragraph(header_text)
            doc.add_paragraph("PHẦN I. Trắc nghiệm")
            doc.add_paragraph("Câu 1. Test?")
            doc.add_paragraph("*A. 1\tB. 2\tC. 3\tD. 4")
            buf = io.BytesIO()
            doc.save(buf)
            raw = buf.getvalue()

            parsed_doc, segs, _ = parse_docx(raw)
            self.assertEqual(detect_document_exam_code(parsed_doc, segs), expected_code)

            out_bytes, _rep = shuffle_docx(raw, seed=42, exam_code="101", strip_marks=True)
            out_doc = Document(io.BytesIO(out_bytes))
            all_text = "\n".join(p.text for p in out_doc.paragraphs)
            self.assertIn(expected_replaced, all_text)
            self.assertNotIn("101ốc", all_text)

    def test_non_code_vietnamese_words_not_captured(self):
        doc = Document()
        doc.add_paragraph("Đề kiểm tra (Mã đề gốc chưa gắn của trường)")
        doc.add_paragraph("PHẦN I. Trắc nghiệm")
        doc.add_paragraph("Câu 1. Test?")
        doc.add_paragraph("*A. 1\tB. 2\tC. 3\tD. 4")
        buf = io.BytesIO()
        doc.save(buf)
        parsed_doc, segs, _ = parse_docx(buf.getvalue())
        self.assertIsNone(detect_document_exam_code(parsed_doc, segs))

    def test_all_answer_sources_and_full_strip_marks(self):
        raw = _build_comprehensive_test_docx()
        parsed_doc, segs, _ = parse_docx(raw)
        self.assertEqual(detect_document_exam_code(parsed_doc, segs), "709")

        parts = [s.part for s in segs if s.part]
        self.assertEqual(len(parts), 3)
        for p in parts:
            collect_answers(p, None)

        # PHẦN I: đủ 5/5 đáp án (Lời giải Chọn A, xanh dương B, đậm 1/4 C, *D., bảng cuối đề B)
        self.assertEqual([q.answer for q in parts[0].questions], ["A", "B", "C", "D", "B"])
        # PHẦN II: tra được theo global_index = 6
        self.assertEqual([q.answer for q in parts[1].questions], ["ĐSĐS"])
        # PHẦN III: Câu 7 từ 'Lời giải: ... Vậy: -0,25.', Câu 8 từ 'Câu 8: 42' (global_index = 8)
        self.assertEqual([q.answer for q in parts[2].questions], ["-0,25", "42"])

        # Trộn với strip_marks=True và exam_code="101"
        out_bytes, report = shuffle_docx(
            raw,
            seed=2026,
            exam_code="101",
            shuffle_questions=True,
            shuffle_options=True,
            strip_marks=True,
        )
        self.assertEqual(report["total_questions"], 8)
        self.assertEqual(report["exam_code"], "101")

        out_doc = Document(io.BytesIO(out_bytes))
        body = out_doc.element.body
        body_text = "\n".join(para_text(p) for p in body.iter(W_P))

        # Mã đề gốc: 709 -> Mã đề gốc: 101
        self.assertIn("Mã đề gốc: 101", body_text)
        self.assertNotIn("Mã đề gốc: 709", body_text)

        # Bóc sạch Lời giải, BẢNG ĐÁP ÁN, bảng <w:tbl> cuối đề và dấu * trước đáp án
        self.assertNotIn("Lời giải:", body_text)
        self.assertNotIn("BẢNG ĐÁP ÁN", body_text)
        self.assertEqual(len(list(body.iter(W_TBL))), 0)
        self.assertNotRegex(body_text, r"\*[A-D]\.")

        # Bóc sạch màu xanh dương, gạch chân, highlight và in đậm tương phản 1/4 ở các dòng phương án
        for p in body.iter(W_P):
            txt = para_text(p)
            if txt.startswith("A."):
                for rpr in p.iter(W_RPR):
                    self.assertIsNone(rpr.find(W_COLOR))
                    self.assertIsNone(rpr.find(W_U))
                    self.assertIsNone(rpr.find(W_HIGHLIGHT))
                    self.assertIsNone(rpr.find(W_B))

    def test_compact_tail_answers_1A_2B_3C(self):
        doc = Document()
        doc.add_paragraph("PHẦN I. Trắc nghiệm")
        doc.add_paragraph("Câu 1. Một?")
        doc.add_paragraph("A. 1\tB. 2\tC. 3\tD. 4")
        doc.add_paragraph("Câu 2. Hai?")
        doc.add_paragraph("A. 1\tB. 2\tC. 3\tD. 4")
        doc.add_paragraph("Câu 3. Ba?")
        doc.add_paragraph("A. 1\tB. 2\tC. 3\tD. 4")
        doc.add_paragraph("BẢNG ĐÁP ÁN")
        doc.add_paragraph("1A 2B 3C")
        buf = io.BytesIO()
        doc.save(buf)

        _d, segs, _ = parse_docx(buf.getvalue())
        parts = [s.part for s in segs if s.part]
        collect_answers(parts[0], None)
        self.assertEqual([q.answer for q in parts[0].questions], ["A", "B", "C"])


    def test_shuffled_loigiai_remapped_when_preserved(self):
        doc = Document()
        doc.add_paragraph("PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn.")
        doc.add_paragraph("Câu 1. Cho tam giác ABC vuông tại A. Giá trị x là:")
        p1 = doc.add_paragraph()
        p1.add_run("A. 1\tB. 2\tC. 3\t")
        rc = p1.add_run("D. 4")
        rc.underline = True
        doc.add_paragraph("Lời giải: Trong tam giác ABC vuông tại A, loại phương án A. Chọn D. Chọn D.")

        doc.add_paragraph("PHẦN II. Câu trắc nghiệm đúng sai.")
        doc.add_paragraph("Câu 1. Xét hàm số f(x):")
        pa = doc.add_paragraph(); ra = pa.add_run("a) Ý gốc a đúng"); ra.underline = True
        doc.add_paragraph("b) Ý gốc b sai")
        pc = doc.add_paragraph(); rc2 = pc.add_run("c) Ý gốc c đúng"); rc2.underline = True
        doc.add_paragraph("d) Ý gốc d sai")
        doc.add_paragraph("Lời giải:\na) Đúng vì ý gốc a.\nb) Sai vì ý gốc b.\nc) Đúng vì ý gốc c.\nd) Sai vì ý gốc d.")

        buf = io.BytesIO()
        doc.save(buf)
        raw_bytes = buf.getvalue()

        for code, seed in [("836", 101), ("837", 202), ("838", 303)]:
            out_bytes, report = shuffle_docx(
                raw_bytes,
                exam_code=code,
                seed=seed,
                shuffle_questions=True,
                shuffle_options=True,
                shuffle_statements=True,
                strip_marks=False,
            )
            vdoc = Document(io.BytesIO(out_bytes))
            full_text = "\n".join(par.text for par in vdoc.paragraphs)
            p1_ans = report["parts"][0]["questions"][0]["answer"]
            self.assertIn(f"Chọn {p1_ans}.", full_text)
            self.assertNotIn(f"Chọn {p1_ans}. Chọn {p1_ans}.", full_text)
            self.assertIn("tam giác ABC vuông tại A", full_text)

            p2_ans = report["parts"][1]["questions"][0]["answer"]
            tf_flags = [ch for ch in p2_ans if ch in ("Đ", "S")]
            self.assertEqual(len(tf_flags), 4)
            for idx, lbl in enumerate(["a", "b", "c", "d"]):
                expected_word = "Đúng" if tf_flags[idx] == "Đ" else "Sai"
                self.assertIn(f"{lbl}) {expected_word}", full_text)


if __name__ == "__main__":
    unittest.main()
