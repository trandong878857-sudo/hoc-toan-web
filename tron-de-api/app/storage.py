"""Lưu trữ job: mỗi job 1 thư mục riêng trong data/jobs/<job_id>/."""

from __future__ import annotations

import json
import re
import shutil
import time
import uuid
from pathlib import Path
from typing import Any, Optional

from .config import settings

_VALID_JOB_ID = re.compile(r"^[0-9a-f]{16}$")


def _now() -> float:
    return time.time()


def new_id() -> str:
    return uuid.uuid4().hex[:16]


def _is_valid_job_id(job_id: str) -> bool:
    return bool(job_id and _VALID_JOB_ID.fullmatch(job_id))


def job_dir(job_id: str) -> Path:
    if not _is_valid_job_id(job_id):
        raise ValueError("job_id không hợp lệ")
    return settings.jobs_dir / job_id


def create_job(*, filename: str, source: bytes, options: dict, owner_id: str = "anonymous") -> dict:
    jid = new_id()
    d = job_dir(jid)
    (d / "files").mkdir(parents=True, exist_ok=True)
    src = d / "source.docx"
    src.write_bytes(source)
    meta = {
        "job_id": jid,
        "owner_id": owner_id,
        "created_at": _now(),
        "created_at_iso": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "source_name": filename,
        "source_size": len(source),
        "options": options,
        "status": "processing",
        "files": [],
        "results": [],
        "error": None,
    }
    _write_meta(jid, meta)
    return meta


def _write_meta(job_id: str, meta: dict) -> None:
    d = job_dir(job_id)
    d.mkdir(parents=True, exist_ok=True)
    (d / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")


def update_meta(job_id: str, **kw) -> dict:
    meta = get_job(job_id) or {"job_id": job_id}
    meta.update(kw)
    _write_meta(job_id, meta)
    return meta


def add_file(job_id: str, name: str, data: bytes, *, kind: str) -> dict:
    d = job_dir(job_id) / "files"
    d.mkdir(parents=True, exist_ok=True)
    safe = Path(name).name
    path = d / safe
    path.write_bytes(data)
    info = {"name": safe, "kind": kind, "size": len(data)}
    meta = get_job(job_id) or {}
    files = meta.get("files", [])
    files = [f for f in files if f["name"] != safe] + [info]
    meta["files"] = files
    _write_meta(job_id, meta)
    return info


def get_job(job_id: str) -> Optional[dict]:
    if not _is_valid_job_id(job_id):
        return None
    p = job_dir(job_id) / "meta.json"
    if not p.exists():
        return None
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return None


def file_path(job_id: str, name: str) -> Optional[Path]:
    if not _is_valid_job_id(job_id) or not name:
        return None
    safe = Path(name).name
    if safe in ("", ".", ".."):
        return None
    p = job_dir(job_id) / "files" / safe
    return p if p.is_file() else None


def source_path(job_id: str) -> Optional[Path]:
    if not _is_valid_job_id(job_id):
        return None
    p = job_dir(job_id) / "source.docx"
    return p if p.is_file() else None


def delete_job(job_id: str) -> bool:
    if not _is_valid_job_id(job_id):
        return False
    d = job_dir(job_id)
    if d.exists():
        shutil.rmtree(d, ignore_errors=True)
        return True
    return False


def register_existing_file(job_id: str, name: str, *, kind: str) -> Optional[dict]:
    p = file_path(job_id, name)
    if not p:
        return None
    info = {"name": p.name, "kind": kind, "size": p.stat().st_size}
    meta = get_job(job_id) or {}
    files = [f for f in meta.get("files", []) if f.get("name") != p.name] + [info]
    meta["files"] = files
    _write_meta(job_id, meta)
    return info


def can_access_job(meta: Optional[dict], actor_id: str) -> bool:
    if not meta:
        return False
    if actor_id == "owner":
        return True
    job_owner = str(meta.get("owner_id") or "anonymous")
    return job_owner == actor_id


def list_jobs(limit: int = 50, *, actor_id: str = "owner") -> list[dict]:
    out = []
    for d in sorted(settings.jobs_dir.glob("*"), key=lambda p: p.stat().st_mtime, reverse=True):
        if not _is_valid_job_id(d.name):
            continue
        meta = get_job(d.name)
        if meta and can_access_job(meta, actor_id):
            out.append(meta)
        if len(out) >= limit:
            break
    return out


def cleanup_expired() -> int:
    """Xoá job quá hạn (giờ). Trả về số job đã xoá."""
    ttl = settings.job_ttl_hours * 3600
    removed = 0
    cutoff = _now() - ttl
    for d in settings.jobs_dir.glob("*"):
        try:
            if d.is_dir() and _is_valid_job_id(d.name) and d.stat().st_mtime < cutoff:
                shutil.rmtree(d, ignore_errors=True)
                removed += 1
        except OSError:
            continue
    return removed
