"""REST API: trộn đề, tiền xử lý cấu trúc, xem trước PDF và tải kết quả."""

from __future__ import annotations

import asyncio
import io
import json
import os
import random
import re
import shutil
import subprocess
import tempfile
import time
import zipfile
from collections import defaultdict, deque
from pathlib import Path
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse

from .config import settings
from .core.answer_key import build_answer_key, build_mapping_csv
from .core.docx_engine import (
    ExamParseError,
    collect_answers,
    detect_document_exam_code,
    parse_docx,
    question_preview_info,
    shuffle_docx,
)
from . import storage

router = APIRouter()

_hits: dict[str, deque] = {}
_hits_lock = asyncio.Lock()
_pdf_sem = asyncio.Semaphore(max(1, min(4, settings.workers)))
_pdf_job_locks: dict[str, asyncio.Lock] = {}
_LOOPBACK_HOSTS = {"127.0.0.1", "::1", "localhost", "testclient"}


def _find_soffice() -> Optional[str]:
    return shutil.which("libreoffice") or shutil.which("soffice")


def _resolve_actor_id(request: Request) -> str:
    tid = (request.headers.get("x-teacher-id") or "").strip()
    if tid:
        return tid[:64]
    ck = (request.headers.get("x-client-key") or "").strip()
    if ck:
        return f"client:{ck[:64]}"
    host = (request.client.host if request.client else "unknown") or "unknown"
    return f"host:{host}"


def _resolve_rate_bucket(request: Request) -> str:
    host = (request.client.host if request.client else "unknown") or "unknown"
    if host in _LOOPBACK_HOSTS:
        tid = (request.headers.get("x-teacher-id") or "").strip()
        ck = (request.headers.get("x-client-key") or "").strip()
        xff = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
        if tid or ck or xff:
            return f"{tid or '-'}:{ck or xff}"
    return host


async def _rate_limit(request: Request) -> None:
    if settings.rate_limit_per_min <= 0:
        return
    bucket = _resolve_rate_bucket(request)
    now = time.time()
    async with _hits_lock:
        if len(_hits) > 2048:
            stale = [k for k, dq in _hits.items() if not dq or now - dq[-1] > 60]
            for k in stale:
                _hits.pop(k, None)
        q = _hits.get(bucket)
        if q is None:
            q = deque()
            _hits[bucket] = q
        while q and now - q[0] > 60:
            q.popleft()
        if len(q) >= settings.rate_limit_per_min:
            raise HTTPException(status_code=429, detail="Quá nhiều yêu cầu, vui lòng thử lại sau ít giây.")
        q.append(now)


async def _auth(
    request: Request,
    x_api_key: Annotated[Optional[str], Header(alias="X-API-Key")] = None,
    authorization: Annotated[Optional[str], Header(alias="Authorization")] = None,
) -> None:
    if "api_key" in request.query_params:
        raise HTTPException(status_code=400, detail="Không truyền api_key trên URL query; chỉ dùng header X-API-Key.")
    bearer = ""
    if authorization and authorization.lower().startswith("bearer "):
        bearer = authorization[7:].strip()
    key = (x_api_key or bearer or "").strip()
    if settings.api_keys:
        if key not in settings.api_keys:
            raise HTTPException(status_code=401, detail="API key không hợp lệ. Truyền header X-API-Key.")
        return
    host = (request.client.host if request.client else "") or ""
    if not settings.allow_public_unauth and host not in _LOOPBACK_HOSTS:
        raise HTTPException(status_code=401, detail="Dịch vụ yêu cầu cấu hình TRONDE_API_KEYS cho truy cập ngoài loopback.")


guard = [Depends(_rate_limit), Depends(_auth)]

MAX_BYTES = settings.max_upload_mb * 1024 * 1024
OLE2_CFBF_MAGIC = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"


def _convert_doc_to_docx_sync(data: bytes) -> bytes:
    """Nâng cấp file Word 97–2003 (.doc / OLE2 CFBF) sang .docx bằng LibreOffice headless."""
    soffice = _find_soffice()
    if not soffice:
        raise RuntimeError("Máy chủ chưa cài LibreOffice (soffice) để chuyển đổi tệp .doc.")
    with tempfile.TemporaryDirectory(prefix="tronde_doc2docx_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        lo_prof = tmp_path / "profile"
        lo_user_dir = lo_prof / "user"
        lo_user_dir.mkdir(parents=True, exist_ok=True)
        (lo_user_dir / "registrymodifications.xcu").write_text(
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema">'
            '<item oor:path="/org.openoffice.Office.Common/Filter/Microsoft/Import">'
            '<prop oor:name="MathTypeToMath" oor:op="fuse"><value>false</value></prop></item>'
            '<item oor:path="/org.openoffice.Office.Common/Filter/Microsoft/Export">'
            '<prop oor:name="MathToMathType" oor:op="fuse"><value>false</value></prop></item>'
            '</oor:items>',
            encoding="utf-8",
        )
        in_path = tmp_path / "input.doc"
        out_path = tmp_path / "input.docx"
        in_path.write_bytes(data)
        cmd = [
            soffice,
            "--headless",
            f"-env:UserInstallation=file://{lo_prof}",
            "--nologo",
            "--nolockcheck",
            "--norestore",
            "--convert-to",
            "docx",
            "--outdir",
            str(tmp_path),
            str(in_path),
        ]
        env = {**os.environ, "HOME": str(tmp_path), "TMPDIR": str(tmp_path)}
        proc = subprocess.run(cmd, env=env, capture_output=True, text=True, timeout=45, check=False)
        if proc.returncode != 0 or not out_path.is_file():
            err_msg = (proc.stderr or proc.stdout or "").strip()[:200]
            raise RuntimeError(f"LibreOffice lỗi chuyển .doc -> .docx (mã {proc.returncode}): {err_msg}")
        return out_path.read_bytes()


async def _read_upload(file: UploadFile) -> bytes:
    if not file.filename:
        raise HTTPException(status_code=400, detail="Thiếu file Word (.doc, .docx)")
    lower_name = file.filename.lower()
    if not (lower_name.endswith(".docx") or lower_name.endswith(".doc")):
        raise HTTPException(status_code=400, detail="Chỉ nhận file Word (.doc hoặc .docx).")
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="File rỗng.")
    if len(data) > MAX_BYTES:
        raise HTTPException(
            status_code=413, detail=f"File quá lớn (giới hạn {settings.max_upload_mb}MB)."
        )
    is_legacy_doc = lower_name.endswith(".doc") or data[:8] == OLE2_CFBF_MAGIC or data[:4] == b"\xd0\xcf\x11\xe0"
    if is_legacy_doc and data[:2] != b"PK":
        try:
            data = await asyncio.to_thread(_convert_doc_to_docx_sync, data)
        except Exception as e:  # noqa: BLE001
            raise HTTPException(
                status_code=422,
                detail=f"Không chuyển đổi được file .doc sang .docx: {e}",
            )
    if data[:2] != b"PK":
        raise HTTPException(status_code=400, detail="File không phải Word (.doc, .docx) hợp lệ.")
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            infos = z.infolist()
            if len(infos) > 1500:
                raise HTTPException(status_code=413, detail="File .docx chứa quá nhiều mục bên trong.")
            max_uncomp = max(96 * 1024 * 1024, MAX_BYTES * 4)
            total_uncomp = 0
            for inf in infos:
                if inf.file_size > 64 * 1024 * 1024 or total_uncomp + inf.file_size > max_uncomp:
                    raise HTTPException(status_code=413, detail="Dung lượng giải nén của file .docx vượt ngưỡng an toàn (chống Zip-Bomb).")
                total_uncomp += inf.file_size
            if "word/document.xml" not in z.namelist():
                raise HTTPException(status_code=400, detail="File .docx thiếu nội dung word/document.xml.")
    except zipfile.BadZipFile:
        raise HTTPException(status_code=400, detail="File .docx bị hỏng.")
    return data


def _parse_answer_key(raw: Optional[str]) -> Optional[dict]:
    if not raw or not raw.strip():
        return None
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        raise HTTPException(
            status_code=400,
            detail='answer_key phải là JSON, ví dụ: {"I":["A","B","C"],"II":["ĐSĐS"],"III":["2"]}',
        )
    if not isinstance(data, dict):
        raise HTTPException(status_code=400, detail="answer_key phải là object JSON theo từng phần.")
    return data


def _parse_parts(raw: Optional[str]) -> Optional[list]:
    if not raw or raw.strip().lower() in {"", "all", "tatca", "tất cả"}:
        return None
    out = []
    for x in re.split(r"[,;\s]+", raw.strip()):
        if not x:
            continue
        if not x.isdigit():
            raise HTTPException(status_code=400, detail="shuffle_parts phải là danh sách số phần, ví dụ: 1,2")
        out.append(int(x))
    return out or None


def _code_for(prefix: str, index: int) -> str:
    if not prefix:
        return str(100 + index + 1)
    m = re.match(r"^(.*?)(\d+)$", prefix)
    if m:
        head, num = m.group(1), m.group(2)
        width = len(num)
        return f"{head}{int(num) + index:0{width}d}"
    return f"{prefix}{index + 1:02d}"


def _job_files_url(job_id: str, name: str) -> str:
    return f"/api/v1/jobs/{job_id}/files/{name}"


def _job_preview_url(job_id: str, docx_name: str) -> str:
    pdf_name = Path(docx_name).with_suffix(".pdf").name
    return f"/api/v1/jobs/{job_id}/preview/{pdf_name}"


def _convert_docx_to_pdf_sync(docx_path: Path, out_pdf_path: Path) -> None:
    soffice = _find_soffice()
    if not soffice:
        raise FileNotFoundError("Máy chủ chưa cài LibreOffice (soffice).")
    with tempfile.TemporaryDirectory(prefix="tronde_lo_") as lo_prof:
        cmd = [
            soffice,
            f"-env:UserInstallation=file://{lo_prof}",
            "--headless",
            "--convert-to",
            "pdf",
            str(docx_path),
            "--outdir",
            str(out_pdf_path.parent),
        ]
        env = {**os.environ, "HOME": "/tmp", "TMPDIR": "/tmp"}
        proc = subprocess.run(cmd, env=env, capture_output=True, text=True, timeout=45, check=False)
        if proc.returncode != 0 or not out_pdf_path.is_file():
            raise RuntimeError(f"LibreOffice lỗi chuyển PDF (mã {proc.returncode}): {proc.stderr[:200]}")


# ----------------------------------------------------------------------------
# Endpoint
# ----------------------------------------------------------------------------
@router.get("/healthz", tags=["Hệ thống"])
async def healthz():
    return {
        "status": "ok",
        "engine": settings.engine,
        "version": settings.version,
        "pdf_preview": bool(_find_soffice()),
        "time": int(time.time()),
    }


@router.get("/api/v1/info", tags=["Hệ thống"])
async def info():
    return {
        "name": settings.app_name,
        "version": settings.version,
        "engine": settings.engine,
        "pdf_preview": bool(_find_soffice()),
        "auth_required": bool(settings.api_keys),
        "max_upload_mb": settings.max_upload_mb,
        "max_versions": settings.max_versions,
        "job_ttl_hours": settings.job_ttl_hours,
        "endpoints": [
            "POST /api/v1/analyze",
            "POST /api/v1/shuffle",
            "GET  /api/v1/jobs/{job_id}",
            "GET  /api/v1/jobs/{job_id}/files/{name}",
            "GET  /api/v1/jobs/{job_id}/preview/{name}",
            "DELETE /api/v1/jobs/{job_id}",
            "GET  /healthz",
        ],
    }


@router.post("/api/v1/analyze", dependencies=guard, tags=["Đề thi"])
async def analyze(file: Annotated[UploadFile, File(description="File .docx cần phân tích")]):
    """Tiền xử lý file .docx: nhận diện cấu trúc phần, câu hỏi, công thức/hình, mã đề gốc và kiểm tra đáp án."""
    data = await _read_upload(file)
    try:
        doc, segments, _trailer = parse_docx(data)
    except ExamParseError as e:
        raise HTTPException(status_code=422, detail=str(e))
    except Exception as e:  # noqa: BLE001
        raise HTTPException(status_code=422, detail=f"Không đọc được file: {e}")

    detected_code = detect_document_exam_code(doc, segments)
    parts = []
    warnings: list[str] = []
    answer_summary: dict[str, dict[str, int]] = {}
    total_formulas = 0
    total_images = 0

    for seg in segments:
        if not seg.part:
            continue
        p = seg.part
        collect_answers(p, None)
        part_key = {1: "I", 2: "II", 3: "III", 4: "IV"}.get(p.number, str(p.number))
        q_list = []
        missing_indices: list[int] = []
        bad_opt_indices: list[int] = []

        for q in p.questions:
            pinfo = question_preview_info(q)
            total_formulas += pinfo["formula_count"]
            total_images += pinfo["image_count"]
            if p.kind in ("mcq", "truefalse", "short") and not q.answer:
                missing_indices.append(q.orig_index)
            if p.kind == "mcq" and len(q.options) != 4:
                bad_opt_indices.append(q.orig_index)
            if p.kind == "truefalse" and len(q.subs) != 4:
                bad_opt_indices.append(q.orig_index)

            q_list.append(
                {
                    "index": q.orig_index,
                    "stem": pinfo["stem"],
                    "formula_count": pinfo["formula_count"],
                    "image_count": pinfo["image_count"],
                    "table_count": pinfo["table_count"],
                    "options": [s.text for s in q.options],
                    "statements": [s.text for s in q.subs],
                    "answer": q.answer or None,
                }
            )

        detected_cnt = sum(1 for q in p.questions if q.answer)
        answer_summary[part_key] = {"detected": detected_cnt, "total": len(p.questions)}
        if missing_indices and p.kind != "essay":
            joined = ", ".join(f"Câu {idx}" for idx in missing_indices[:6])
            more = f" (+{len(missing_indices) - 6} câu)" if len(missing_indices) > 6 else ""
            warnings.append(f"Phần {part_key}: còn {len(missing_indices)} câu chưa nhận diện được đáp án ({joined}{more}).")
        if bad_opt_indices:
            joined = ", ".join(f"Câu {idx}" for idx in bad_opt_indices[:6])
            warnings.append(f"Phần {part_key}: phát hiện câu không đủ 4 phương án/mệnh đề ({joined}).")

        parts.append(
            {
                "part": part_key,
                "kind": p.kind,
                "count": len(p.questions),
                "detected_answers": detected_cnt,
                "questions": q_list,
            }
        )

    if not parts:
        raise HTTPException(
            status_code=422,
            detail="Không tìm thấy cấu trúc đề (cần tiêu đề PHẦN I/II/III).",
        )
    return {
        "source": file.filename,
        "size": len(data),
        "detected_exam_code": detected_code,
        "total_questions": sum(p["count"] for p in parts),
        "total_formulas": total_formulas,
        "total_images": total_images,
        "answer_summary": answer_summary,
        "warnings": warnings,
        "parts": parts,
    }


@router.post("/api/v1/shuffle", dependencies=guard, tags=["Đề thi"])
async def shuffle(
    request: Request,
    file: Annotated[UploadFile, File(description="File .docx đề gốc")],
    num_versions: Annotated[int, Form(ge=1, description="Số mã đề cần tạo")] = 1,
    seed: Annotated[Optional[int], Form(description="Seed để tái lập kết quả")] = None,
    shuffle_questions: Annotated[bool, Form(description="Trộn thứ tự câu")] = True,
    shuffle_options: Annotated[bool, Form(description="Trộn thứ tự phương án A-D")] = True,
    shuffle_statements: Annotated[bool, Form(description="Trộn thứ tự ý a-d (phần đúng/sai)")] = True,
    pair_statements: Annotated[bool, Form(description="Giữ cặp logic (a,b) và (c,d) khi trộn Phần II")] = False,
    shuffle_parts: Annotated[Optional[str], Form(description="Chỉ trộn các phần này, ví dụ: 1,2")] = None,
    answer_key: Annotated[Optional[str], Form(description='JSON đáp án: {"I":["A","B"],"II":["ĐSĐS"]}')] = None,
    exam_code: Annotated[Optional[str], Form(description="Tiền tố mã đề, ví dụ 101 hoặc A01")] = None,
    title: Annotated[Optional[str], Form(description="Tiêu đề in ở đầu đề")] = None,
    make_answer_key: Annotated[bool, Form(description="Xuất kèm bảng đáp án")] = True,
    strip_marks: Annotated[bool, Form(description="Bóc dấu đáp án (gạch chân/chữ đỏ/Đáp số) khỏi đề in")] = True,
    make_zip: Annotated[bool, Form(description="Đóng gói tất cả kết quả thành 1 file zip")] = True,
):
    """Trộn đề: tạo N mã đề + bảng đáp án, giữ nguyên 100% công thức và hình ảnh."""
    data = await _read_upload(file)
    if num_versions > settings.max_versions:
        raise HTTPException(status_code=400, detail=f"Tối đa {settings.max_versions} mã đề mỗi lần.")
    ak = _parse_answer_key(answer_key)
    only = _parse_parts(shuffle_parts)

    base_seed = seed if seed is not None else random.SystemRandom().randrange(1, 2 ** 31 - 1)
    has_pdf = bool(_find_soffice())

    job = storage.create_job(
        filename=file.filename,
        source=data,
        owner_id=_resolve_actor_id(request),
        options={
            "num_versions": num_versions,
            "seed": base_seed,
            "shuffle_questions": shuffle_questions,
            "shuffle_options": shuffle_options,
            "shuffle_statements": shuffle_statements,
            "pair_statements": pair_statements,
            "shuffle_parts": only,
            "has_answer_key": bool(ak),
            "exam_code": exam_code,
            "title": title,
            "strip_marks": strip_marks,
        },
    )
    jid = job["job_id"]

    try:
        results = []
        bundle: list[tuple[str, bytes]] = []
        for i in range(num_versions):
            code = _code_for(exam_code or "101", i) if num_versions > 1 or exam_code else None
            out, report = await asyncio.to_thread(
                shuffle_docx,
                data,
                seed=base_seed + i,
                shuffle_questions=shuffle_questions,
                shuffle_options=shuffle_options,
                shuffle_statements=shuffle_statements,
                pair_statements=pair_statements,
                shuffle_parts=only,
                answer_key=ak,
                exam_code=code,
                title=title,
                strip_marks=strip_marks,
            )
            suffix = code or "tron"
            docx_name = f"de-{suffix}.docx"
            storage.add_file(jid, docx_name, out, kind="exam")
            bundle.append((docx_name, out))

            key_name = None
            if make_answer_key:
                key_bytes = build_answer_key(report, title=f"BẢNG ĐÁP ÁN - MÃ ĐỀ {code}" if code else "BẢNG ĐÁP ÁN")
                key_name = f"dapan-{suffix}.docx"
                storage.add_file(jid, key_name, key_bytes, kind="answer_key")
                bundle.append((key_name, key_bytes))

            csv_bytes = build_mapping_csv(report).encode("utf-8-sig")
            csv_name = f"doichieu-{suffix}.csv"
            storage.add_file(jid, csv_name, csv_bytes, kind="mapping")
            bundle.append((csv_name, csv_bytes))

            results.append(
                {
                    "exam_code": code,
                    "seed": report["seed"],
                    "total_questions": report["total_questions"],
                    "files": {
                        "exam": _job_files_url(jid, docx_name),
                        "answer_key": _job_files_url(jid, key_name) if key_name else None,
                        "mapping_csv": _job_files_url(jid, csv_name),
                        "exam_pdf_preview": _job_preview_url(jid, docx_name) if has_pdf else None,
                        "answer_key_pdf_preview": _job_preview_url(jid, key_name) if (has_pdf and key_name) else None,
                    },
                    "parts": report["parts"],
                }
            )

        report_json = json.dumps(
            {"job_id": jid, "seed": base_seed, "results": results}, ensure_ascii=False, indent=2
        ).encode("utf-8")
        storage.add_file(jid, "report.json", report_json, kind="report")

        zip_url = None
        if make_zip:
            buf = io.BytesIO()
            with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
                for name, payload in bundle:
                    z.writestr(name, payload)
                z.writestr("report.json", report_json)
            zip_name = f"tron-de-{jid}.zip"
            storage.add_file(jid, zip_name, buf.getvalue(), kind="bundle")
            zip_url = _job_files_url(jid, zip_name)

        storage.update_meta(jid, status="done", results=results, zip=zip_url, seed=base_seed)
        return {
            "job_id": jid,
            "status": "done",
            "seed": base_seed,
            "count": num_versions,
            "pdf_preview_available": has_pdf,
            "zip": zip_url,
            "results": results,
            "job": _job_files_url(jid, "report.json"),
        }

    except ExamParseError as e:
        storage.update_meta(jid, status="failed", error=str(e))
        raise HTTPException(status_code=422, detail=str(e))
    except HTTPException:
        raise
    except Exception as e:  # noqa: BLE001
        storage.update_meta(jid, status="failed", error=f"{type(e).__name__}: {e}")
        raise HTTPException(status_code=500, detail=f"Lỗi xử lý: {type(e).__name__}: {e}")


def _require_job_access(request: Request, job_id: str) -> dict:
    meta = storage.get_job(job_id)
    if not meta:
        raise HTTPException(status_code=404, detail="Không tìm thấy job.")
    actor = _resolve_actor_id(request)
    if not storage.can_access_job(meta, actor):
        raise HTTPException(status_code=403, detail="Bạn không có quyền truy cập job của giáo viên khác.")
    return meta


@router.get("/api/v1/jobs", dependencies=guard, tags=["Job"])
async def list_jobs(request: Request, limit: int = 50):
    return {"jobs": storage.list_jobs(limit=min(limit, 200), actor_id=_resolve_actor_id(request))}


@router.get("/api/v1/jobs/{job_id}", dependencies=guard, tags=["Job"])
async def get_job(request: Request, job_id: str):
    return _require_job_access(request, job_id)


@router.get("/api/v1/jobs/{job_id}/preview/{name}", dependencies=guard, tags=["Job"])
async def preview_pdf(request: Request, job_id: str, name: str):
    """Xuất và cache bản xem trước PDF từ file .docx trong job để hiển thị trực tiếp trên trình duyệt."""
    _require_job_access(request, job_id)
    safe_stem = Path(name).stem
    if not safe_stem or safe_stem in (".", ".."):
        raise HTTPException(status_code=404, detail="Tên file không hợp lệ.")
    docx_path = storage.file_path(job_id, f"{safe_stem}.docx")
    if not docx_path:
        raise HTTPException(status_code=404, detail="Không tìm thấy file .docx gốc của job.")
    if not _find_soffice():
        raise HTTPException(status_code=501, detail="Máy chủ chưa cài LibreOffice để tạo bản xem trước PDF.")

    pdf_name = f"{safe_stem}.pdf"
    cached = storage.file_path(job_id, pdf_name)
    if not cached:
        out_pdf = docx_path.parent / pdf_name
        lock_key = f"{job_id}:{pdf_name}"
        file_lock = _pdf_job_locks.setdefault(lock_key, asyncio.Lock())
        try:
            async with file_lock:
                cached = storage.file_path(job_id, pdf_name)
                if not cached:
                    async with _pdf_sem:
                        try:
                            await asyncio.to_thread(_convert_docx_to_pdf_sync, docx_path, out_pdf)
                        except Exception as e:  # noqa: BLE001
                            raise HTTPException(status_code=500, detail=f"Không tạo được bản xem trước PDF: {e}")
                    storage.register_existing_file(job_id, pdf_name, kind="pdf_preview")
                    cached = out_pdf
        finally:
            if not file_lock.locked():
                _pdf_job_locks.pop(lock_key, None)

    return FileResponse(
        cached,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="{pdf_name}"'},
    )


@router.get("/api/v1/jobs/{job_id}/files/{name}", dependencies=guard, tags=["Job"])
async def download(request: Request, job_id: str, name: str):
    _require_job_access(request, job_id)
    path = storage.file_path(job_id, name)
    if not path:
        raise HTTPException(status_code=404, detail="Không tìm thấy file.")
    media = (
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        if path.suffix == ".docx"
        else "application/zip"
        if path.suffix == ".zip"
        else "application/pdf"
        if path.suffix == ".pdf"
        else "text/csv; charset=utf-8"
        if path.suffix == ".csv"
        else "application/json"
    )
    return FileResponse(path, media_type=media, filename=path.name)


@router.delete("/api/v1/jobs/{job_id}", dependencies=guard, tags=["Job"])
async def delete_job(request: Request, job_id: str):
    _require_job_access(request, job_id)
    ok = storage.delete_job(job_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Không tìm thấy job.")
    return {"deleted": job_id}
