"""CLI: trộn đề ngay trên server mà không cần HTTP.

    python -m app.cli analyze "de-goc.docx"
    python -m app.cli shuffle "de-goc.docx" -n 4 --seed 2025 -o out --code 101
"""

from __future__ import annotations

import argparse
import json
import random
import re
import sys
from pathlib import Path

from .core.answer_key import build_answer_key, build_mapping_csv
from .core.docx_engine import parse_docx, para_text, shuffle_docx


def _cmd_analyze(path: Path) -> int:
    _doc, segments, _ = parse_docx(path.read_bytes())
    total = 0
    for seg in segments:
        if not seg.part:
            continue
        p = seg.part
        total += len(p.questions)
        print(f"PHẦN {p.number} ({p.kind}): {len(p.questions)} câu")
        for q in p.questions:
            stem = para_text(q.stem[0]).strip()[:90] if q.stem else ""
            print(f"  {q.orig_index:>2}. {stem}")
            for opt in q.options:
                print(f"        {opt.label}. {opt.text[:70]}")
            for sub in q.subs:
                print(f"        {sub.label}) {sub.text[:70]}")
            if q.answer_para is not None:
                print(f"        => {para_text(q.answer_para).strip()}")
    print(f"\nTổng: {total} câu")
    return 0


def _code(prefix: str, i: int) -> str:
    m = re.match(r"^(.*?)(\d+)$", prefix)
    if m:
        head, num = m.group(1), m.group(2)
        return f"{head}{int(num) + i:0{len(num)}d}"
    return f"{prefix}{i + 1:02d}"


def _cmd_shuffle(args) -> int:
    data = Path(args.file).read_bytes()
    ak = json.loads(args.answer_key) if args.answer_key else None
    only = [int(x) for x in args.parts.split(",")] if args.parts else None
    base = args.seed if args.seed is not None else random.SystemRandom().randrange(1, 2 ** 31 - 1)

    outdir = Path(args.out)
    outdir.mkdir(parents=True, exist_ok=True)

    for i in range(args.num):
        code = _code(args.code, i) if (args.num > 1 or args.code) else None
        out, report = shuffle_docx(
            data,
            seed=base + i,
            shuffle_questions=not args.no_questions,
            shuffle_options=not args.no_options,
            shuffle_statements=not args.no_options,
            shuffle_parts=only,
            answer_key=ak,
            exam_code=code,
            title=args.title,
            strip_marks=not args.keep_marks,
        )
        suffix = code or "tron"
        (outdir / f"de-{suffix}.docx").write_bytes(out)
        (outdir / f"dapan-{suffix}.docx").write_bytes(
            build_answer_key(report, title=f"BẢNG ĐÁP ÁN - MÃ ĐỀ {code}" if code else "BẢNG ĐÁP ÁN")
        )
        (outdir / f"doichieu-{suffix}.csv").write_text(build_mapping_csv(report), encoding="utf-8-sig")
        print(f"✔ mã đề {code or '-'}: {report['total_questions']} câu (seed {report['seed']})")

    print(f"Xong. File nằm trong: {outdir.resolve()}")
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="tron-de", description="Trộn đề trắc nghiệm .docx")
    sub = ap.add_subparsers(dest="cmd", required=True)

    a = sub.add_parser("analyze", help="Xem cấu trúc đề")
    a.add_argument("file")

    s = sub.add_parser("shuffle", help="Trộn đề")
    s.add_argument("file")
    s.add_argument("-n", "--num", type=int, default=1, help="Số mã đề")
    s.add_argument("--seed", type=int, default=None, help="Seed để tái lập kết quả")
    s.add_argument("-o", "--out", default="output", help="Thư mục xuất")
    s.add_argument("--code", default="101", help="Mã đề bắt đầu (101, A01...)")
    s.add_argument("--title", default=None, help="Tiêu đề in ở đầu đề")
    s.add_argument("--no-questions", action="store_true", help="Không trộn thứ tự câu")
    s.add_argument("--no-options", action="store_true", help="Không trộn phương án")
    s.add_argument("--parts", default=None, help="Chỉ trộn các phần, ví dụ 1,2")
    s.add_argument("--answer-key", default=None, help='JSON: {"I":["A","B"]}')
    s.add_argument("--keep-marks", action="store_true", help="Giữ dấu đáp án trong đề in")

    args = ap.parse_args(argv)
    return _cmd_analyze(Path(args.file)) if args.cmd == "analyze" else _cmd_shuffle(args)


if __name__ == "__main__":
    sys.exit(main())
