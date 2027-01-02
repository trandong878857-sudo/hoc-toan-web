"""Cấu hình service (đọc từ biến môi trường / file .env)."""

from __future__ import annotations

import os
from pathlib import Path


def _bool(name: str, default: bool) -> bool:
    v = os.getenv(name)
    if v is None:
        return default
    return v.strip().lower() in {"1", "true", "yes", "on"}


class Settings:
    """Toàn bộ cấu hình của service."""

    app_name = "Trộn Đề API"
    version = "1.2.0"
    engine = "docx-xml-shuffle/1.2"

    host: str = os.getenv("TRONDE_HOST", "0.0.0.0")
    port: int = int(os.getenv("TRONDE_PORT", "8000"))
    workers: int = int(os.getenv("TRONDE_WORKERS", "2"))

    # thư mục lưu job (file gốc + file kết quả)
    data_dir: Path = Path(os.getenv("TRONDE_DATA_DIR", "./data"))

    # giới hạn upload (mặc định 32MB)
    max_upload_mb: int = int(os.getenv("TRONDE_MAX_UPLOAD_MB", "32"))

    # thời gian sống của 1 job (giờ)
    job_ttl_hours: int = int(os.getenv("TRONDE_JOB_TTL_HOURS", "24"))

    # API key: danh sách phân tách bằng dấu phẩy. Rỗng = không cần xác thực.
    api_keys: list[str] = [k.strip() for k in os.getenv("TRONDE_API_KEYS", "").split(",") if k.strip()]

    # số request / phút / IP
    rate_limit_per_min: int = int(os.getenv("TRONDE_RATE_LIMIT", "120"))

    # số đề tối đa 1 lần gọi
    max_versions: int = int(os.getenv("TRONDE_MAX_VERSIONS", "50"))

    cors_origins: list[str] = [o.strip() for o in os.getenv("TRONDE_CORS", "https://hocgihocdi.online,https://www.hocgihocdi.online,http://127.0.0.1:3000,http://localhost:3000").split(",") if o.strip()]
    allow_public_unauth: bool = _bool("TRONDE_ALLOW_PUBLIC_UNAUTH", False)

    debug: bool = _bool("TRONDE_DEBUG", False)

    @property
    def jobs_dir(self) -> Path:
        d = self.data_dir / "jobs"
        d.mkdir(parents=True, exist_ok=True)
        return d


settings = Settings()
