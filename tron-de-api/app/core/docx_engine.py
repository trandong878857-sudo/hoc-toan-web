"""Engine trộn đề trắc nghiệm trên file .docx (thuần Python, chạy được trên Debian 13).

Nguyên tắc cốt lõi: KHÔNG sinh lại nội dung từ text.
Mọi thứ được thao tác trực tiếp trên cây XML của Word (w:p, w:r, OMML, ảnh, tab stop...)
nên công thức MathType/OfficeMath, hình vẽ, font, canh lề, tab dàn 4 cột đáp án
đều được giữ nguyên 100% sau khi trộn.
"""

from __future__ import annotations

import copy
import io
import random
import re
import unicodedata
from dataclasses import dataclass, field
from typing import Any, Optional

from docx import Document
from docx.oxml.ns import qn
from lxml import etree

# --------------------------------------------------------------------------
# Hằng số / regex
# --------------------------------------------------------------------------
LETTERS_MCQ = "ABCD"
LETTERS_SUB = "abcd"

ROMAN = {"I": 1, "II": 2, "III": 3, "IV": 4, "1": 1, "2": 2, "3": 3, "4": 4, "A": 1, "B": 2, "C": 3, "D": 4}
PART_LABEL = {1: "I", 2: "II", 3: "III", 4: "IV"}

PART_RE = re.compile(r"^PHAN\s+(IV|III|II|I|[1-4])\b")
ALT_PART_RE = re.compile(
    r"^(IV|III|II|I|[A-D])\s*[.)]\s*"
    r"(TRAC\s+NGHIEM|DUNG\s*[-–—]?\s*SAI|TRA\s+LOI\s+NGAN|TU\s+LUAN)\b"
)
OPT_RAW_RE = re.compile(r"^\s*\*?\s*[A-D]\s*\*?\s*[.)]\s*\*?")
SUB_RAW_RE = re.compile(r"^\s*\*?\s*[a-dA-D]\s*\*?\s*[.)]\s*\*?")
ANSWER_RE = re.compile(r"^(DAP\s*SO|DAP\s*AN|TRA\s*LOI|KEY)\s*[:：]|^CHON\s+([A-D])\b")
SOLUTION_RE = re.compile(r"^LOI\s+GIAI\s*[:：]?")
TAIL_KEY_RE = re.compile(
    r"^(?:BANG\s+DAP\s+AN|DAP\s+AN(?:\s+VA\s+THANG\s+DIEM|\s+DE\s+GOC|\s+THAM\s+KHAO)?)\s*$"
)
END_MARKER_RE = re.compile(r"^[-–—=_*\s]*(HET|THE\s+END)\b[-–—=_*\s.!]*$")
PART_SUBHEADER_RE = re.compile(
    r"^(MOI\s+CAU\s+HOI|THI\s+SINH\s+TRA\s+LOI|HOC\s+SINH\s+TRA\s+LOI|TRONG\s+MOI\s+Y)\b"
)
CAU_PREFIX_RE = re.compile(
    r"^(\s*(?:Câu\s+hỏi|Câu|Cau|Bài|Bai|Question)\s+)(\d+)(\s*(?:\([^)]*\))?\s*[.:/)\-–—])",
    flags=re.IGNORECASE,
)
EXAM_CODE_INLINE_RE = re.compile(
    r"(mã\s*đề(?:\s+(?:thi|gốc|goc|chính\s*thức|chinh\s*thuc|minh\s*họa|minh\s*hoa|tham\s*khảo|tham\s*khao|mẫu|mau|số|so))*(?:\s*[:：=\-]\s*(?=[A-Za-z0-9]{1,10}(?![^\W_]|[\u0300-\u036f]))|\s+(?=[A-Za-z]{0,4}\d[A-Za-z0-9]{0,7}(?![^\W_]|[\u0300-\u036f]))))([A-Za-z0-9]{1,12})(?![^\W_]|[\u0300-\u036f])",
    flags=re.IGNORECASE,
)

W_P = qn("w:p")
W_T = qn("w:t")
W_R = qn("w:r")
W_PPR = qn("w:pPr")
W_RPR = qn("w:rPr")
W_NUMPR = qn("w:numPr")
W_NUMID = qn("w:numId")
W_TAB = qn("w:tab")
W_TBL = qn("w:tbl")
W_SECTPR = qn("w:sectPr")
W_COLOR = qn("w:color")
W_U = qn("w:u")
W_HIGHLIGHT = qn("w:highlight")
W_SHD = qn("w:shd")
W_B = qn("w:b")
W_I = qn("w:i")
W_FILL = qn("w:fill")
W_VAL = qn("w:val")
W_DRAWING = qn("w:drawing")
W_OBJECT = qn("w:object")
W_PICT = qn("w:pict")

M_NS = "{ht" + "tp://schemas.openxmlformats.org/officeDocument/2006/math}"
M_OMATH = M_NS + "oMath"
M_OMATHPARA = M_NS + "oMathPara"
M_T = M_NS + "t"

RED_COLORS = {"FF0000", "C00000", "E1001A", "CC0000", "EE0000"}


class ExamParseError(ValueError):
    """File không nhận dạng được cấu trúc đề."""


# --------------------------------------------------------------------------
# Tiện ích text, preview công thức/hình & XML span
# --------------------------------------------------------------------------
def _strip_accents(s: str) -> str:
    s = s.replace("đ", "d").replace("Đ", "D")
    s = unicodedata.normalize("NFD", s)
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return s.upper()


def para_text(p) -> str:
    """Text thuần của 1 đoạn (chỉ lấy w:t, bỏ qua OMML m:t)."""
    return "".join(t.text or "" for t in p.iter(W_T))


def _omml_readable(el) -> str:
    """Rút gọn công thức OMML thành chuỗi đọc được để hiển thị xem trước trên web."""
    txt = "".join(t.text or "" for t in el.iter(M_T)).strip()
    return f"[{txt}]" if txt else "[Công thức]"


def preview_nodes_text(nodes: list) -> tuple[str, int, int]:
    """Trích xuất chuỗi xem trước có chèn vị trí [Công thức] / [Hình vẽ], kèm (formula_count, image_count)."""
    parts: list[str] = []
    formulas = 0
    images = 0

    def walk(node) -> None:
        nonlocal formulas, images
        tag = node.tag
        if tag == W_T:
            if node.text:
                parts.append(node.text)
            return
        if tag == W_TAB:
            parts.append(" ")
            return
        if tag in (M_OMATH, M_OMATHPARA):
            formulas += 1
            parts.append(_omml_readable(node))
            return
        if tag == W_OBJECT:
            formulas += 1
            parts.append("[Công thức]")
            return
        if tag == W_DRAWING:
            images += 1
            parts.append(" [Hình minh họa] ")
            return
        if tag == W_PICT:
            # MathType đôi khi xuất w:pict rời không bọc w:object, hoặc hình VML
            formulas += 1
            parts.append("[Công thức]")
            return
        for ch in node:
            walk(ch)

    for n in nodes:
        walk(n)
    text = re.sub(r"[ \t]+", " ", "".join(parts)).strip()
    return text, formulas, images


def question_preview_info(q: "Question") -> dict:
    """Tổng hợp nội dung đề dẫn, số công thức, hình vẽ và bảng cho giao diện xem trước."""
    lines: list[str] = []
    total_formulas = 0
    total_images = 0
    total_tables = 0
    opt_paras = {id(g.para) for g in q.groups}
    sub_paras = {id(s.para) for s in q.subs}

    solution_ids = {id(x) for x in getattr(q, "solution_paras", [])}
    for el in q.items:
        if q.answer_para is not None and el is q.answer_para:
            continue
        if id(el) in solution_ids:
            continue
        if id(el) in opt_paras or id(el) in sub_paras:
            _, f_cnt, i_cnt = preview_nodes_text([el])
            total_formulas += f_cnt
            total_images += i_cnt
            continue
        if el.tag == W_TBL:
            total_tables += 1
            lines.append("[Bảng số liệu]")
            _, f_cnt, i_cnt = preview_nodes_text([el])
            total_formulas += f_cnt
            total_images += i_cnt
        elif el.tag == W_P:
            txt, f_cnt, i_cnt = preview_nodes_text([el])
            total_formulas += f_cnt
            total_images += i_cnt
            if txt:
                lines.append(txt)

    stem_preview = "\n".join(lines).strip()
    return {
        "stem": stem_preview[:600],
        "formula_count": total_formulas,
        "image_count": total_images,
        "table_count": total_tables,
    }


def _norm(p) -> str:
    return _strip_accents(para_text(p)).strip()


def _num_id(p) -> Optional[str]:
    """Lấy numId của danh sách tự động Word (w:numPr) nếu có."""
    ppr = p.find(W_PPR)
    if ppr is None:
        return None
    num_pr = ppr.find(W_NUMPR)
    if num_pr is None:
        return None
    num_id = num_pr.find(W_NUMID)
    return num_id.get(W_VAL) if num_id is not None else "0"


def _replace_wt_span(container, start: int, end: int, replacement: str) -> bool:
    """Thay thế chuỗi ký tự ở khoảng [start, end) trên các thẻ w:t mà giữ nguyên định dạng."""
    t_nodes = list(container.iter(W_T))
    pos = 0
    replaced_first = False
    for t in t_nodes:
        txt = t.text or ""
        n = len(txt)
        t_start, t_end = pos, pos + n
        pos = t_end
        if t_end <= start or t_start >= end:
            continue
        local_s = max(0, start - t_start)
        local_e = min(n, end - t_start)
        if not replaced_first:
            t.text = txt[:local_s] + replacement + txt[local_e:]
            replaced_first = True
        else:
            t.text = txt[:local_s] + txt[local_e:]
    return replaced_first


# --------------------------------------------------------------------------
# Mô hình dữ liệu
# --------------------------------------------------------------------------
@dataclass
class Seg:
    """Một phương án trong dòng đáp án (A. ... / B. ...)."""

    nodes: list
    label: str = ""
    text: str = ""
    marked: bool = False
    label_bold: bool = False
    label_italic: bool = False
    starred: bool = False


@dataclass
class OptGroup:
    """Một đoạn văn chứa các phương án, ngăn cách nhau bằng ký tự tab."""

    para: Any
    segs: list = field(default_factory=list)
    sep: Any = None


@dataclass
class SubItem:
    """Một ý a) b) c) d) của câu đúng/sai."""

    para: Any
    label: str = ""
    text: str = ""
    marked: bool = False
    label_bold: bool = False
    label_italic: bool = False
    starred: bool = False


@dataclass
class Question:
    kind: str
    items: list = field(default_factory=list)
    stem: list = field(default_factory=list)
    groups: list = field(default_factory=list)
    subs: list = field(default_factory=list)
    answer_para: Any = None
    solution_paras: list = field(default_factory=list)
    inline_answer: str = ""
    orig_index: int = 0
    global_index: int = 0
    answer: str = ""
    perm: list = field(default_factory=list)

    @property
    def options(self) -> list:
        out = []
        for g in self.groups:
            out.extend(g.segs)
        return out


@dataclass
class Part:
    number: int
    header: list = field(default_factory=list)
    questions: list = field(default_factory=list)
    kind: Optional[str] = None
    tail_answers: dict = field(default_factory=dict)


@dataclass
class BodySeg:
    kind: str                 # 'raw' | 'part' | 'tail_key'
    el: Any = None
    part: Optional[Part] = None


# --------------------------------------------------------------------------
# Tách run theo tab & nhận diện dấu đáp án
# --------------------------------------------------------------------------
def _split_run_by_tab(run) -> list:
    """Tách 1 w:r có lẫn w:tab thành nhiều mảnh ('run' | 'tab')."""
    children = [c for c in run if c.tag != W_RPR]
    if not any(c.tag == W_TAB for c in children):
        return [("run", run)]

    def make(elems):
        r = copy.deepcopy(run)
        for ch in list(r):
            if ch.tag != W_RPR:
                r.remove(ch)
        for e in elems:
            r.append(copy.deepcopy(e))
        return r

    out, bucket = [], []
    for c in children:
        if c.tag == W_TAB:
            if bucket:
                out.append(("run", make(bucket)))
                bucket = []
            out.append(("tab", make([c])))
        else:
            bucket.append(c)
    if bucket:
        out.append(("run", make(bucket)))
    return out


def _is_accent_color(hex_val) -> bool:
    """Mọi màu chữ nổi bật (đỏ/xanh dương/xanh lá/cam/tím...) đều là dấu đáp án."""
    v = (hex_val or "").strip().lstrip("#").upper()
    if len(v) != 6:
        return False
    try:
        r, g, b = int(v[0:2], 16), int(v[2:4], 16), int(v[4:6], 16)
    except ValueError:
        return False
    return max(r, g, b) >= 85 and (max(r, g, b) - min(r, g, b)) >= 35


def _rpr_is_marked(rpr) -> bool:
    if rpr is None:
        return False
    c = rpr.find(W_COLOR)
    if c is not None and _is_accent_color(c.get(W_VAL)):
        return True
    shd = rpr.find(W_SHD)
    if shd is not None:
        fill = (shd.get(W_FILL) or "").strip().upper()
        if fill and fill not in {"AUTO", "FFFFFF", "000000"}:
            return True
    u = rpr.find(W_U)
    if u is not None and (u.get(W_VAL) or "single") not in {"none", "nil"}:
        return True
    h = rpr.find(W_HIGHLIGHT)
    if h is not None and (h.get(W_VAL) or "none") != "none":
        return True
    return False


def _strip_rpr_mark(rpr) -> None:
    if rpr is None:
        return
    u = rpr.find(W_U)
    if u is not None:
        rpr.remove(u)
    h = rpr.find(W_HIGHLIGHT)
    if h is not None:
        rpr.remove(h)
    c = rpr.find(W_COLOR)
    if c is not None and _is_accent_color(c.get(W_VAL)):
        rpr.remove(c)
    shd = rpr.find(W_SHD)
    if shd is not None:
        fill = (shd.get(W_FILL) or "").strip().upper()
        if fill and fill not in {"AUTO", "FFFFFF", "000000"}:
            rpr.remove(shd)


def _label_runs(nodes: list, pattern: str = r"^\s*(?:\*\s*)?[A-Da-d](?:\s*\*)?(?:\s*[.)](?:\s*\*)?)?") -> list:
    """Trả về danh sách w:r nằm trong phạm vi nhãn đầu phương án (A. / a))."""
    runs = []
    for node in nodes:
        if node.tag == W_R:
            runs.append(node)
        else:
            runs.extend(node.findall(".//" + W_R))
    full = "".join("".join(t.text or "" for t in r.iter(W_T)) for r in runs)
    m = re.match(pattern, full)
    if not m:
        return []
    end = m.end()
    out = []
    pos = 0
    for r in runs:
        txt = "".join(t.text or "" for t in r.iter(W_T))
        r_start, r_end = pos, pos + len(txt)
        pos = r_end
        if txt and r_start < end:
            out.append(r)
        if pos >= end:
            break
    return out


def _is_marked(nodes: list, *, label_only_fallback_all: bool = False) -> bool:
    """Kiểm tra phương án/mệnh đề có được đánh dấu đáp án đúng không."""
    lbl_runs = _label_runs(nodes)
    if any(_rpr_is_marked(r.find(W_RPR)) for r in lbl_runs):
        return True

    if label_only_fallback_all:
        text_runs = [
            r
            for n in nodes
            for r in ([n] if n.tag == W_R else n.findall(".//" + W_R))
            if "".join(t.text or "" for t in r.iter(W_T)).strip()
        ]
        return bool(text_runs) and all(_rpr_is_marked(r.find(W_RPR)) for r in text_runs)

    for node in nodes:
        for rpr in node.iter(W_RPR):
            if _rpr_is_marked(rpr):
                return True
    return False


def _strip_mark(nodes: list, *, label_priority: bool = False) -> None:
    """Bóc dấu đáp án đúng (gạch chân / chữ đỏ / highlight) khỏi phương án."""
    if label_priority:
        lbl_runs = _label_runs(nodes)
        lbl_marked = [r for r in lbl_runs if _rpr_is_marked(r.find(W_RPR))]
        if lbl_marked:
            for r in lbl_runs:
                _strip_rpr_mark(r.find(W_RPR))
            return

    for node in nodes:
        for rpr in list(node.iter(W_RPR)):
            _strip_rpr_mark(rpr)


def _rpr_flag(rpr, tag) -> bool:
    if rpr is None:
        return False
    el = rpr.find(tag)
    if el is None:
        return False
    return (el.get(W_VAL) or "true").lower() not in {"false", "0", "off", "none"}


def _label_bold_italic(nodes: list) -> tuple[bool, bool]:
    runs = _label_runs(nodes)
    return (
        any(_rpr_flag(r.find(W_RPR), W_B) for r in runs),
        any(_rpr_flag(r.find(W_RPR), W_I) for r in runs),
    )


def _strip_star(nodes: list) -> None:
    for node in nodes:
        for t in node.iter(W_T):
            if t.text and "*" in t.text:
                t.text = t.text.replace("*", "", 1)


def _set_label_flag(nodes: list, tag, on: bool, *, all_runs: bool = False) -> None:
    if all_runs:
        runs = []
        for node in nodes:
            if node.tag == W_R:
                runs.append(node)
            else:
                runs.extend(node.findall(".//" + W_R))
    else:
        runs = _label_runs(nodes)
    for r in runs:
        rpr = r.find(W_RPR)
        if rpr is None:
            if not on:
                continue
            rpr = etree.Element(W_RPR)
            r.insert(0, rpr)
        el = rpr.find(tag)
        if on and el is None:
            rpr.append(etree.Element(tag))
        elif not on and el is not None:
            rpr.remove(el)


def _parse_option_para(p) -> OptGroup:
    segs_nodes: list[list] = []
    cur: list = []
    sep = None
    for ch in list(p):
        if ch.tag == W_PPR:
            continue
        if ch.tag == W_R:
            parts = _split_run_by_tab(ch)
        elif ch.tag == W_TAB:
            parts = [("tab", ch)]
        else:
            parts = [("run", ch)]
        for kind, el in parts:
            if kind == "tab":
                segs_nodes.append(cur)
                cur = []
                if sep is None:
                    sep = el
            else:
                cur.append(el)
    segs_nodes.append(cur)

    group = OptGroup(para=p, sep=sep)
    for nodes in segs_nodes:
        if not nodes:
            continue
        raw_text = "".join(t.text or "" for n in nodes for t in n.iter(W_T))
        prev_text, f_cnt, i_cnt = preview_nodes_text(nodes)
        if not raw_text.strip() and not f_cnt and not i_cnt:
            if group.segs:
                group.segs[-1].nodes.extend(nodes)
            continue
        m = re.match(r"^\s*\*?\s*([A-D])\s*\*?\s*[.)]\s*\*?", raw_text)
        body = re.sub(r"^\s*\*?\s*[A-D]\s*\*?\s*[.)]\s*\*?\s*", "", prev_text).strip()
        if not body and f_cnt:
            body = "[Công thức]"
        lb, li = _label_bold_italic(nodes)
        group.segs.append(
            Seg(
                nodes=nodes,
                label=m.group(1) if m else "",
                text=body,
                marked=_is_marked(nodes),
                label_bold=lb,
                label_italic=li,
                starred=bool(m) and "*" in raw_text[: m.end()],
            )
        )
    return group


def _sub_item(p) -> SubItem:
    raw_text = para_text(p)
    prev_text, _, _ = preview_nodes_text([p])
    m = re.match(r"^\s*\*?\s*([a-dA-D])\s*\*?\s*[.)]\s*\*?", raw_text)
    lb, li = _label_bold_italic([p])
    return SubItem(
        para=p,
        label=m.group(1).lower() if m else "",
        text=re.sub(r"^\s*\*?\s*[a-dA-D]\s*\*?\s*[.)]\s*\*?\s*", "", prev_text).strip(),
        marked=_is_marked([p], label_only_fallback_all=True),
        label_bold=lb,
        label_italic=li,
        starred=bool(m) and "*" in raw_text[: m.end()],
    )


def _detect_kind(raw_text: str) -> str:
    if OPT_RAW_RE.match(raw_text):
        return "mcq"
    if re.match(r"^\s*\*?\s*[a-d]\s*\*?\s*[.)]", raw_text):
        return "truefalse"
    if ANSWER_RE.match(_strip_accents(raw_text).strip()):
        return "short"
    return "mcq"


def _kind_from_header(norm_text: str) -> Optional[str]:
    if "TU LUAN" in norm_text:
        return "essay"
    if "DUNG SAI" in norm_text or "DUNG - SAI" in norm_text:
        return "truefalse"
    if "TRA LOI NGAN" in norm_text or "DIEN DAP AN" in norm_text or "DIEN KHUYET" in norm_text:
        return "short"
    if "NHIEU PHUONG AN" in norm_text or "TRAC NGHIEM" in norm_text:
        return "mcq"
    return None


# --------------------------------------------------------------------------
# Đọc / tách cấu trúc
# --------------------------------------------------------------------------
def _table_rows(tbl) -> list[list[str]]:
    rows = []
    for tr in tbl.iter(qn("w:tr")):
        cells = []
        for tc in tr.findall(qn("w:tc")):
            cells.append("".join(t.text or "" for t in tc.iter(W_T)).strip())
        if cells:
            rows.append(cells)
    return rows


def _parse_tail_answers(tail_els: list) -> dict:
    """Đọc BẢNG ĐÁP ÁN cuối đề: bảng ngang 2 hàng, bảng dọc, dòng chữ 1.A 2.B 3-C."""
    mcq: dict[int, str] = {}
    tf: dict[int, str] = {}
    short: dict[int, str] = {}
    texts: list[str] = []
    for el in tail_els:
        if el.tag == W_TBL:
            rows = _table_rows(el)
            for ri, row in enumerate(rows):
                nums = []
                for c in row:
                    m = re.search(r"(\d+)", c)
                    nums.append(int(m.group(1)) if m and re.fullmatch(r"(?i)(câu|cau)?\s*\d+", c.strip()) else None)
                # bảng ngang: hàng số câu, hàng sau là đáp án
                if sum(1 for n in nums if n) >= 2 and ri + 1 < len(rows):
                    nxt = rows[ri + 1]
                    for ci, n in enumerate(nums):
                        if n and ci < len(nxt):
                            v = nxt[ci].strip().upper()
                            if re.fullmatch(r"[A-D]", v):
                                mcq[n] = v
                            elif re.fullmatch(r"[ĐDSF]{4}", v):
                                tf[n] = "".join("Đ" if ch in "ĐD" else "S" for ch in v)
                            elif re.fullmatch(r"-?\d+(?:[.,]\d+)?", v):
                                short[n] = v
                    continue
                # bảng dọc: 1 | A  hoặc  Câu | a | b | c | d
                if row:
                    m0 = re.fullmatch(r"(?i)(?:câu|cau)?\s*(\d+)", row[0].strip())
                    if m0:
                        n = int(m0.group(1))
                        rest = [c.strip() for c in row[1:] if c.strip()]
                        if len(rest) >= 4 and all(re.fullmatch(r"[ĐDSF]", c.upper()) for c in rest[:4]):
                            tf[n] = "".join("Đ" if c.upper() in ("Đ", "D") else "S" for c in rest[:4])
                        elif rest and re.fullmatch(r"[A-D]", rest[0].upper()):
                            mcq[n] = rest[0].upper()
                        elif rest and re.fullmatch(r"-?\d+(?:[.,]\d+)?", rest[0]):
                            short[n] = rest[0]
            texts.extend(" ".join(r) for r in rows)
        elif el.tag == W_P:
            texts.append(para_text(el).strip())
    for txt in texts:
        if not txt or TAIL_KEY_RE.match(_strip_accents(txt).strip()):
            continue
        for m in re.finditer(
            r"(?i)(?:Câu|Cau)\s*(\d{1,3})\s*[:：.\-]?\s*([ĐDSF]{4}|[A-D]|-?\d+(?:[.,]\d+)?)(?![^\W_]|[\u0300-\u036f])",
            txt,
        ):
            n = int(m.group(1))
            val = m.group(2).strip()
            up = val.upper()
            if re.fullmatch(r"[ĐDSF]{4}", up):
                tf.setdefault(n, "".join("Đ" if ch in "ĐD" else "S" for ch in up))
            elif re.fullmatch(r"[A-D]", up):
                mcq.setdefault(n, up)
            elif re.fullmatch(r"-?\d+(?:[.,]\d+)?", val):
                short.setdefault(n, val)
        for m in re.finditer(r"(\d+)\s*[.\-:：)\]]\s*([ĐDSF]{4})(?![^\W_]|[\u0300-\u036f])", txt.upper()):
            tf.setdefault(int(m.group(1)), "".join("Đ" if ch in "ĐD" else "S" for ch in m.group(2)))
        for m in re.finditer(r"(\d+)\s*[.\-:：)\]]\s*([A-D])(?![^\W_]|[\u0300-\u036f])", txt):
            mcq.setdefault(int(m.group(1)), m.group(2))
        for m in re.finditer(r"\b(\d{1,2})([A-D])\b", txt):
            mcq.setdefault(int(m.group(1)), m.group(2))
    return {"mcq": mcq, "truefalse": tf, "short": short}


def parse_docx(source) -> tuple[Any, list, list]:
    """Trả về (document, segments, trailer)."""
    try:
        doc = Document(io.BytesIO(source) if isinstance(source, (bytes, bytearray)) else source)
    except Exception as e:  # noqa: BLE001
        raise ExamParseError(f"Không mở được file .docx: {e}") from e
    body = doc.element.body

    segments: list[BodySeg] = []
    trailer: list = []
    part: Optional[Part] = None
    part_num_id: Optional[str] = None
    q: Optional[Question] = None
    last_q: Optional[Question] = None
    in_tail = False
    tail_els: list = []
    in_solution = False

    for el in list(body):
        if el.tag == W_SECTPR:
            trailer.append(el)
            continue

        if el.tag not in (W_P, W_TBL):
            if in_tail:
                tail_els.append(el)
                segments.append(BodySeg("tail_key", el=el))
            elif q is not None:
                q.items.append(el)
            elif part is not None:
                part.header.append(el)
            else:
                segments.append(BodySeg("raw", el=el))
            continue

        if el.tag == W_TBL:
            if in_tail:
                tail_els.append(el)
                segments.append(BodySeg("tail_key", el=el))
            elif in_solution and (q is not None or last_q is not None):
                tgt = q if q is not None else last_q
                tgt.items.append(el)
                tgt.solution_paras.append(el)
            elif q is not None:
                q.items.append(el)
            elif last_q is not None and part is not None:
                last_q.items.append(el)
            elif part is not None:
                part.header.append(el)
            else:
                segments.append(BodySeg("raw", el=el))
            continue

        raw = para_text(el).strip()
        text = _norm(el)

        if part is not None and text and END_MARKER_RE.match(text):
            part = None
            part_num_id = None
            q = None
            last_q = None
            segments.append(BodySeg("raw", el=el))
            continue

        if in_tail:
            tail_els.append(el)
            segments.append(BodySeg("tail_key", el=el))
            continue

        has_questions = any(seg.part and seg.part.questions for seg in segments)
        if has_questions and text and TAIL_KEY_RE.match(text):
            in_tail = True
            in_solution = False
            tail_els.append(el)
            segments.append(BodySeg("tail_key", el=el))
            q = None
            last_q = None
            continue

        m = PART_RE.match(text) or ALT_PART_RE.match(text)
        if m:
            num = ROMAN.get(m.group(1).upper(), 0)
            part = Part(number=num, kind=_kind_from_header(text))
            part_num_id = None
            part.header.append(el)
            segments.append(BodySeg("part", part=part))
            q = None
            last_q = None
            in_solution = False
            continue

        if part is None:
            if CAU_PREFIX_RE.match(raw):
                # PHẦN I ngầm định: đề 15p/45p không ghi tiêu đề phần
                part = Part(number=1, kind=None)
                part_num_id = None
                segments.append(BodySeg("part", part=part))
            else:
                segments.append(BodySeg("raw", el=el))
                continue

        if not text:
            nid = _num_id(el)
            if nid is not None and (part_num_id is None or nid == part_num_id):
                if part_num_id is None:
                    part_num_id = nid
                q = Question(kind=part.kind or "mcq")
                part.questions.append(q)
                q.stem.append(el)
                q.items.append(el)
                last_q = q
            elif q is not None:
                q.items.append(el)
            elif last_q is not None:
                last_q.items.append(el)
            else:
                part.header.append(el)
            continue

        if not part.questions and PART_SUBHEADER_RE.match(text) and not CAU_PREFIX_RE.match(raw) and _num_id(el) is None:
            part.header.append(el)
            continue

        if part.kind is None:
            part.kind = _detect_kind(raw)

        explicit_q_here = bool(CAU_PREFIX_RE.match(raw))
        if in_solution and not explicit_q_here:
            tgt = q if q is not None else last_q
            if tgt is not None:
                tgt.items.append(el)
                tgt.solution_paras.append(el)
                continue
        if explicit_q_here:
            in_solution = False

        if SOLUTION_RE.match(text) and (q is not None or last_q is not None):
            tgt = q if q is not None else last_q
            tgt.items.append(el)
            tgt.solution_paras.append(el)
            in_solution = True
            continue

        if ANSWER_RE.match(text) and part.kind in ("mcq", "truefalse", "short", "essay"):
            if q is None and last_q is None:
                q = Question(kind=part.kind or "mcq")
                part.questions.append(q)
            tgt = q if q is not None else last_q
            tgt.answer_para = el
            tgt.inline_answer = raw
            tgt.items.append(el)
            last_q = tgt
            if part.kind in ("short", "essay"):
                q = None
            continue

        if part.kind == "mcq" and OPT_RAW_RE.match(raw):
            if q is None:
                q = Question(kind="mcq")
                part.questions.append(q)
            q.groups.append(_parse_option_para(el))
            q.items.append(el)
            last_q = q
            continue

        if part.kind == "truefalse" and SUB_RAW_RE.match(raw) and not CAU_PREFIX_RE.match(raw):
            if q is None:
                q = Question(kind="truefalse")
                part.questions.append(q)
            q.subs.append(_sub_item(el))
            q.items.append(el)
            last_q = q
            continue

        nid = _num_id(el)
        explicit_new_q = bool(CAU_PREFIX_RE.match(raw))
        if nid is not None:
            if part_num_id is None:
                part_num_id = nid
            if nid == part_num_id:
                explicit_new_q = True

        need_new = q is None or explicit_new_q
        if not need_new and q.kind in ("mcq", "truefalse") and (q.groups or q.subs):
            need_new = True

        if (
            explicit_new_q
            and q is not None
            and len(part.questions) == 1
            and not q.groups
            and not q.subs
            and q.answer_para is None
            and all(not CAU_PREFIX_RE.match(para_text(sp).strip()) and _num_id(sp) is None for sp in q.stem)
        ):
            part.header.extend(q.items)
            part.questions.clear()
            q = None
            need_new = True

        if need_new:
            q = Question(kind=part.kind or "mcq")
            part.questions.append(q)
        q.stem.append(el)
        q.items.append(el)
        last_q = q

    global_counter = 0
    for seg in segments:
        if seg.part:
            for i, qq in enumerate(seg.part.questions, start=1):
                global_counter += 1
                qq.orig_index = i
                qq.global_index = global_counter
    if tail_els:
        tail = _parse_tail_answers(tail_els)
        for seg in segments:
            if seg.part and seg.part.kind in tail:
                seg.part.tail_answers = dict(tail[seg.part.kind])

    return doc, segments, trailer


# --------------------------------------------------------------------------
# Gán nhãn phương án & đánh lại số thứ tự câu
# --------------------------------------------------------------------------
def _set_label(nodes: list, letter: str) -> None:
    for node in nodes:
        for t in node.iter(W_T):
            txt = t.text or ""
            m = re.search(r"[A-Za-z]", txt)
            if m:
                t.text = txt[: m.start()] + letter + txt[m.end():]
                return


def _renumber_question_prefix(q: Question, new_index: int) -> None:
    if not q.stem:
        return
    p = q.stem[0]
    full = para_text(p)
    m = CAU_PREFIX_RE.match(full)
    if m:
        _replace_wt_span(p, m.start(2), m.end(2), str(new_index))


def _reorder_option_groups(q: Question, order: list) -> None:
    segs = q.options
    counts = [len(g.segs) for g in q.groups]
    flat = [segs[i] for i in order]
    pos = 0
    for g, c in zip(q.groups, counts):
        group_segs = flat[pos: pos + c]
        p = g.para
        ppr = p.find(W_PPR)
        for ch in list(p):
            if ch is not ppr:
                p.remove(ch)
        for i, seg in enumerate(group_segs):
            if i and g.sep is not None:
                p.append(copy.deepcopy(g.sep))
            for node in seg.nodes:
                p.append(node)
        for i, seg in enumerate(group_segs):
            _set_label(seg.nodes, LETTERS_MCQ[pos + i])
        g.segs = group_segs
        pos += c


def _reorder_subs(q: Question, order: list) -> None:
    subs = q.subs
    idxs = [q.items.index(s.para) for s in subs]
    first, last = min(idxs), max(idxs)
    head, mid, tail = q.items[:first], q.items[first: last + 1], q.items[last + 1:]

    chunks: list[list] = []
    sub_set = {id(s.para) for s in subs}
    for el in mid:
        if id(el) in sub_set:
            chunks.append([el])
        elif chunks:
            chunks[-1].append(el)
        else:
            head.append(el)

    new_subs = [subs[i] for i in order]
    new_chunks = [chunks[i] for i in order]
    q.items = head + [el for ch in new_chunks for el in ch] + tail
    q.subs = new_subs
    for i, s in enumerate(new_subs):
        _set_label([s.para], LETTERS_SUB[i])
        s.label = LETTERS_SUB[i]


# --------------------------------------------------------------------------
# Đáp án
# --------------------------------------------------------------------------
def _norm_truth(s: str) -> list:
    out = []
    for c in (s or "").upper():
        if c in ("Đ", "D", "T", "1"):
            out.append("Đ")
        elif c in ("S", "F", "0"):
            out.append("S")
    return out


def _clean_short_answer(raw: str) -> str:
    txt = re.sub(
        r"^\s*(Đáp\s*số|Đáp\s*án|Trả\s*lời|Dap\s*so|Dap\s*an)\s*[:：]\s*",
        "",
        raw,
        flags=re.IGNORECASE,
    ).strip()
    txt = re.sub(r"[.;\s]+$", "", txt).strip()
    return txt


def _inline_mcq_answer(raw: str) -> str:
    txt = (raw or "").strip()
    matches = re.findall(r"(?i)chọn\s+(?:đáp\s*án\s+)?\(?([A-D])\)?(?![^\W_]|[\u0300-\u036f])", txt)
    if matches:
        return matches[-1].upper()
    matches2 = re.findall(
        r"(?i)(?:đáp\s*án|đáp\s*số|key)\s*[:：]?\s*\(?([A-D])\)?(?![^\W_]|[\u0300-\u036f])",
        txt,
    )
    return matches2[-1].upper() if matches2 else ""


def _inline_tf_answer(raw: str) -> str:
    txt = raw or ""
    pairs = re.findall(r"(?i)\b[a-d]\s*[.)]\s*(Đ|S|D|F)\b", txt)
    if len(pairs) == 4:
        return "".join("Đ" if c.upper() in ("Đ", "D") else "S" for c in pairs)
    vals = _norm_truth(re.sub(r"(?i)^.*?(?:đáp\s*án|key)\s*[:：]", "", txt))
    return "".join(vals) if len(vals) == 4 else ""


def _inline_short_answer(raw: str) -> str:
    txt = (raw or "").strip()
    if not txt:
        return ""
    matches = re.findall(
        r"(?i)(?:Đáp\s*số|Đáp\s*án|Dap\s*so|Dap\s*an|Key|Vậy)\s*[:：]?\s*([^\n.;]+)",
        txt,
    )
    if matches:
        cand = _clean_short_answer(matches[-1])
        if cand:
            return cand
    return ""


def _question_answer_text(q: Question) -> str:
    chunks: list[str] = []
    if q.inline_answer:
        chunks.append(q.inline_answer.strip())
    if q.answer_para is not None:
        atxt = para_text(q.answer_para).strip()
        if atxt and atxt not in chunks:
            chunks.append(atxt)
    for sp in q.solution_paras:
        if sp.tag == W_P:
            stxt = para_text(sp).strip()
            if stxt:
                chunks.append(stxt)
        else:
            for p in sp.iter(W_P):
                stxt = para_text(p).strip()
                if stxt:
                    chunks.append(stxt)
    return "\n".join(chunks)


def _lookup_tail_answer(part: Part, q: Question, fallback_idx: int) -> str:
    local_idx = q.orig_index or fallback_idx
    val = part.tail_answers.get(local_idx, "")
    if not val and q.global_index:
        val = part.tail_answers.get(q.global_index, "")
    return val


def collect_answers(part: Part, answer_key: Optional[list] = None) -> None:
    """Thu thập đáp án gốc cho từng câu trong Part (từ answer_key hoặc dấu trong file)."""
    if part.kind == "mcq":
        for i, q in enumerate(part.questions):
            ans = ""
            if answer_key and i < len(answer_key) and answer_key[i]:
                ans = str(answer_key[i]).strip().upper()[:1]
            else:
                lbl_marked = [
                    s.label
                    for s in q.options
                    if any(_rpr_is_marked(r.find(W_RPR)) for r in _label_runs(s.nodes))
                ]
                if len(lbl_marked) == 1:
                    ans = lbl_marked[0]
                else:
                    marked = [s.label for s in q.options if s.marked]
                    if len(marked) == 1:
                        ans = marked[0]
                if not ans:
                    starred = [s.label for s in q.options if s.starred]
                    if len(starred) == 1:
                        ans = starred[0]
                if not ans:
                    ans_text = _question_answer_text(q)
                    if ans_text:
                        ans = _inline_mcq_answer(ans_text)
                if not ans and len(q.options) == 4:
                    bold = [s.label for s in q.options if s.label_bold]
                    italic = [s.label for s in q.options if s.label_italic]
                    if len(bold) == 1:
                        ans = bold[0]
                    elif len(italic) == 1:
                        ans = italic[0]
                if not ans:
                    ans = _lookup_tail_answer(part, q, i + 1)
            q.answer = ans

    elif part.kind == "truefalse":
        has_inline_marks = any(s.marked for q in part.questions for s in q.subs)
        for i, q in enumerate(part.questions):
            ans = ""
            ans_text = _question_answer_text(q)
            if answer_key and i < len(answer_key) and answer_key[i]:
                vals = _norm_truth(str(answer_key[i]))
                ans = "".join(vals) if vals else str(answer_key[i]).strip().upper()
            elif ans_text and _inline_tf_answer(ans_text):
                ans = _inline_tf_answer(ans_text)
            elif any(s.starred for s in q.subs):
                ans = "".join("Đ" if (s.starred or s.marked) else "S" for s in q.subs)
            elif has_inline_marks and q.subs:
                ans = "".join("Đ" if s.marked else "S" for s in q.subs)
            if not ans:
                ans = _lookup_tail_answer(part, q, i + 1)
            q.answer = ans

    else:
        for i, q in enumerate(part.questions):
            txt = ""
            if answer_key and i < len(answer_key) and answer_key[i]:
                txt = _clean_short_answer(str(answer_key[i]))
            if not txt and q.answer_para is not None:
                txt = _clean_short_answer(para_text(q.answer_para))
            if not txt:
                ans_text = _question_answer_text(q)
                if ans_text:
                    txt = _inline_short_answer(ans_text)
            if not txt:
                txt = _lookup_tail_answer(part, q, i + 1)
            q.answer = txt


_collect_answers = collect_answers



_PY_DUP_VERDICT_RE = re.compile(
    r"((?:Chọn|chọn)\s+(?:(?:phương\s+án|đáp\s+án|câu|ý)\s+)?([A-D])\s*\.)\s+"
    r"(?:Chọn|chọn)\s+(?:(?:phương\s+án|đáp\s+án|câu|ý)\s+)?\2\s*\.?",
)
_PY_MCQ_VERDICT_RE = re.compile(
    r"(\b(?:Chọn|chọn)(?:\s+(?:phương\s+án|đáp\s+án|câu|ý))?\s+|"
    r"\b(?:Đáp\s+án|đáp\s+án|Phương\s+án|phương\s+án)(?:\s+đúng)?(?:\s+là|\s*[:：])?\s+|"
    r"\b(?:mệnh\s+đề|khẳng\s+định)\s+(?:đúng|sai)\s+là\s+)([A-D])(?![0-9A-Za-zÀ-ỹ])"
)
_PY_TF_HEAD_RE = re.compile(
    r"(^|(?:[.:：;!\n])\s*)((?:[-+•]\s+)?(?:[Ýý]\s+|[Mm]ệnh\s+đề\s+)?)([a-dA-D])(\s*\))"
)


def _remap_preserved_solution_nodes(q: Question) -> None:
    """Cập nhật chữ cái đáp án trong dòng Đáp án & đoạn Lời giải giữ lại khi strip_marks=False."""
    if not q.perm:
        return
    targets = []
    if q.answer_para is not None and q.answer_para in q.items:
        targets.append(q.answer_para)
    for sp in getattr(q, "solution_paras", []):
        if sp in q.items:
            targets.append(sp)
    if not targets:
        return

    if q.kind == "mcq":
        def _map_ltr(ltr: str) -> str:
            idx = LETTERS_MCQ.find(ltr.upper())
            if idx < 0 or idx not in q.perm:
                return ltr
            return LETTERS_MCQ[q.perm.index(idx)]

        for p in targets:
            full = para_text(p)
            if not full:
                continue
            for dm in reversed(list(_PY_DUP_VERDICT_RE.finditer(full))):
                _replace_wt_span(p, dm.start(), dm.end(), dm.group(1))
            full = para_text(p)
            for m in reversed(list(_PY_MCQ_VERDICT_RE.finditer(full))):
                new_l = _map_ltr(m.group(2))
                if new_l != m.group(2):
                    _replace_wt_span(p, m.start(2), m.end(2), new_l)
    elif q.kind == "truefalse":
        def _map_sub(ch: str) -> str:
            idx = LETTERS_SUB.find(ch.lower())
            if idx < 0 or idx not in q.perm:
                return ch
            mapped = LETTERS_SUB[q.perm.index(idx)]
            return mapped if ch.islower() else mapped.upper()

        for p in targets:
            full = para_text(p)
            if not full:
                continue
            for m in reversed(list(_PY_TF_HEAD_RE.finditer(full))):
                new_c = _map_sub(m.group(3))
                if new_c != m.group(3):
                    _replace_wt_span(p, m.start(3), m.end(3), new_c)


def _remap_answer(q: Question) -> str:
    if q.kind == "mcq":
        if not q.answer or not q.perm:
            return q.answer
        if q.answer not in LETTERS_MCQ:
            return q.answer
        orig = LETTERS_MCQ.index(q.answer)
        if orig >= len(q.perm):
            return q.answer
        return LETTERS_MCQ[q.perm.index(orig)]

    if q.kind == "truefalse":
        vals = _norm_truth(q.answer)
        if q.perm and len(vals) == len(q.perm):
            return "".join(vals[i] for i in q.perm)
        return q.answer

    return q.answer


# --------------------------------------------------------------------------
# Phát hiện & Cập nhật Mã đề ở khung tiêu đề / Header / Footer
# --------------------------------------------------------------------------
def detect_document_exam_code(doc, segments: list[BodySeg]) -> Optional[str]:
    """Đọc mã đề hiện có trong khung tiêu đề đầu đề hoặc Header/Footer (nếu có)."""
    for seg in segments:
        if seg.kind == "part":
            break
        if seg.el is not None:
            for p in seg.el.iter(W_P):
                m = EXAM_CODE_INLINE_RE.search(para_text(p))
                if m:
                    return m.group(2)

    for section in doc.sections:
        for hf in (section.header, section.footer, section.first_page_header, section.first_page_footer):
            if hf is None:
                continue
            for p in hf._element.iter(W_P):
                m = EXAM_CODE_INLINE_RE.search(para_text(p))
                if m:
                    return m.group(2)
    return None


def _replace_exam_code_in_element(root_el, exam_code: str) -> int:
    count = 0
    for p in root_el.iter(W_P):
        full = para_text(p)
        if not full:
            continue
        matches = list(EXAM_CODE_INLINE_RE.finditer(full))
        for m in reversed(matches):
            if _replace_wt_span(p, m.start(2), m.end(2), str(exam_code)):
                count += 1
    return count


def _sync_document_exam_code(doc, segments: list[BodySeg], exam_code: str) -> bool:
    found_in_top_body = False
    for seg in segments:
        if seg.kind == "part":
            break
        if seg.el is not None and _replace_exam_code_in_element(seg.el, exam_code) > 0:
            found_in_top_body = True

    seen_parts = set()
    for section in doc.sections:
        for hf in (
            section.header,
            section.footer,
            section.first_page_header,
            section.first_page_footer,
            section.even_page_header,
            section.even_page_footer,
        ):
            if hf is None:
                continue
            el = hf._element
            if id(el) in seen_parts:
                continue
            seen_parts.add(id(el))
            _replace_exam_code_in_element(el, exam_code)

    return found_in_top_body


# --------------------------------------------------------------------------
# API chính
# --------------------------------------------------------------------------
def shuffle_docx(
    source,
    *,
    seed: Optional[int] = None,
    shuffle_questions: bool = True,
    shuffle_options: bool = True,
    shuffle_statements: bool = True,
    pair_statements: bool = False,
    shuffle_parts: Optional[list] = None,
    answer_key: Optional[dict] = None,
    exam_code: Optional[str] = None,
    title: Optional[str] = None,
    strip_marks: bool = True,
) -> tuple[bytes, dict]:
    """Trộn đề. Trả về (bytes .docx mới, report dict)."""
    if seed is None:
        seed = random.SystemRandom().randrange(1, 2 ** 31 - 1)
    rnd = random.Random(seed)

    doc, segments, trailer = parse_docx(source)
    parts = [s.part for s in segments if s.part]
    if not parts or not any(p.questions for p in parts):
        raise ExamParseError(
            "Không tìm thấy cấu trúc đề. Cần có tiêu đề 'PHẦN I/II/III' và các phương án "
            "A. B. C. D. (hoặc a) b) c) d) / Đáp số:)."
        )

    only = set(int(x) for x in shuffle_parts) if shuffle_parts else None
    report_parts = []

    for part in parts:
        key = PART_LABEL.get(part.number, str(part.number))
        ak = (answer_key or {}).get(key) or (answer_key or {}).get(str(part.number))
        collect_answers(part, ak)

        if strip_marks:
            for q in part.questions:
                had_mark = bool(q.inline_answer)
                if q.kind == "mcq":
                    for seg in q.options:
                        if seg.marked and (not ak or seg.label == q.answer):
                            _strip_mark(seg.nodes)
                            seg.marked = False
                            had_mark = True
                        if seg.starred:
                            _strip_star(seg.nodes)
                            seg.starred = False
                            had_mark = True
                    if len(q.options) == 4:
                        for attr, tag in (("label_bold", W_B), ("label_italic", W_I)):
                            flags = [getattr(seg, attr) for seg in q.options]
                            if sum(flags) == 1 or sum(flags) == 3:
                                majority = sum(flags) >= 2
                                for seg in q.options:
                                    _set_label_flag(seg.nodes, tag, majority, all_runs=not majority)
                                    setattr(seg, attr, majority)
                                had_mark = True
                    if had_mark and q.groups:
                        _reorder_option_groups(q, list(range(len(q.options))))
                elif q.kind == "truefalse":
                    for s in q.subs:
                        if s.marked:
                            _strip_mark([s.para], label_priority=True)
                            s.marked = False
                        if s.starred:
                            _strip_star([s.para])
                            s.starred = False
                if q.answer_para is not None and q.answer_para in q.items:
                    q.items.remove(q.answer_para)
                for sp in list(q.solution_paras):
                    if sp in q.items:
                        q.items.remove(sp)

        # Quy tắc khóa cứng: Phần Tự luận luôn giữ nguyên thứ tự gốc (không trộn)
        if part.kind == "essay":
            do_all = False
        else:
            do_all = only is None or part.number in only

        for q in part.questions:
            if q.kind == "mcq" and q.groups and shuffle_options and do_all:
                n = len(q.options)
                order = list(range(n))
                rnd.shuffle(order)
                q.perm = order
                _reorder_option_groups(q, order)
                if not strip_marks:
                    _remap_preserved_solution_nodes(q)
            elif q.kind == "truefalse" and q.subs and shuffle_statements and do_all:
                n = len(q.subs)
                if pair_statements and n == 4:
                    first_pair = [0, 1]
                    second_pair = [2, 3]
                    rnd.shuffle(first_pair)
                    rnd.shuffle(second_pair)
                    order = first_pair + second_pair
                else:
                    order = list(range(n))
                    rnd.shuffle(order)
                q.perm = order
                _reorder_subs(q, order)
                if not strip_marks:
                    _remap_preserved_solution_nodes(q)

        order = list(range(len(part.questions)))
        if shuffle_questions and do_all and len(order) > 1:
            rnd.shuffle(order)
        part.questions = [part.questions[i] for i in order]

        for new_idx, q in enumerate(part.questions, start=1):
            _renumber_question_prefix(q, new_idx)

        questions_rep = []
        for i, q in enumerate(part.questions):
            pinfo = question_preview_info(q)
            questions_rep.append(
                {
                    "index": i + 1,
                    "orig_index": q.orig_index,
                    "stem": pinfo["stem"],
                    "formula_count": pinfo["formula_count"],
                    "image_count": pinfo["image_count"],
                    "table_count": pinfo["table_count"],
                    "answer": _remap_answer(q),
                    "answer_original": q.answer,
                    "perm": q.perm,
                    "options": [s.text for s in q.options] if q.kind == "mcq" else [s.text for s in q.subs],
                }
            )

        report_parts.append(
            {
                "part": key,
                "kind": part.kind,
                "count": len(part.questions),
                "questions": questions_rep,
            }
        )

    found_top_code = False
    if exam_code:
        found_top_code = _sync_document_exam_code(doc, segments, exam_code)

    body = doc.element.body
    for el in list(body):
        body.remove(el)
    for seg in segments:
        if seg.kind == "part":
            for h in seg.part.header:
                body.append(h)
            for q in seg.part.questions:
                for el in q.items:
                    body.append(el)
        elif seg.kind == "tail_key" and strip_marks:
            continue
        else:
            body.append(seg.el)
    for el in trailer:
        body.append(el)

    if title or (exam_code and not found_top_code):
        _prepend_header(
            doc,
            exam_code=exam_code if (exam_code and not found_top_code) else None,
            title=title,
        )

    buf = io.BytesIO()
    doc.save(buf)

    report = {
        "seed": seed,
        "exam_code": exam_code,
        "parts": report_parts,
        "total_questions": sum(p["count"] for p in report_parts),
    }
    return buf.getvalue(), report


def _prepend_header(doc, *, exam_code: Optional[str], title: Optional[str]) -> None:
    first = doc.paragraphs[0]._p if doc.paragraphs else None

    def add(text, size):
        p = doc.add_paragraph()
        p.alignment = 1
        run = p.add_run(text)
        run.bold = True
        run.font.name = "Times New Roman"
        rpr = run._element.get_or_add_rPr()
        sz = etree.SubElement(rpr, qn("w:sz"))
        sz.set(W_VAL, str(size))
        szcs = etree.SubElement(rpr, qn("w:szCs"))
        szcs.set(W_VAL, str(size))
        if first is not None:
            first.addprevious(p._p)
        return p

    if title:
        add(title, 28)
    if exam_code:
        add(f"MÃ ĐỀ: {exam_code}", 26)
