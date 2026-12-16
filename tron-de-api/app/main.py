"""Điểm vào service: uvicorn app.main:app"""

from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .api import router
from .config import settings
from .core.docx_engine import ExamParseError
from . import storage

logging.basicConfig(
    level=logging.DEBUG if settings.debug else logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
log = logging.getLogger("trande")


async def _janitor() -> None:
    """Dọn job quá hạn mỗi 30 phút."""
    while True:
        try:
            n = storage.cleanup_expired()
            if n:
                log.info("Đã dọn %s job quá hạn", n)
        except Exception as e:  # noqa: BLE001
            log.warning("Lỗi dọn job: %s", e)
        await asyncio.sleep(1800)


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings.jobs_dir.mkdir(parents=True, exist_ok=True)
    task = asyncio.create_task(_janitor())
    log.info("%s v%s chạy tại %s:%s", settings.app_name, settings.version, settings.host, settings.port)
    try:
        yield
    finally:
        task.cancel()


app = FastAPI(
    title="Trộn Đề Trắc Nghiệm API",
    version=settings.version,
    description=(
        "Service trộn đề trắc nghiệm Word (.docx) chạy trên Debian 13.\n\n"
        "- Giữ nguyên 100% công thức (MathType/OMML), hình vẽ, font, tab dàn đáp án.\n"
        "- Trộn thứ tự câu, thứ tự phương án A-D, thứ tự ý a-d.\n"
        "- Xuất kèm bảng đáp án + bảng đối chiếu thứ tự câu.\n"
    ),
    lifespan=lifespan,
)

if settings.cors_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

app.include_router(router)


@app.exception_handler(ExamParseError)
async def _exam_error(request: Request, exc: ExamParseError):
    return JSONResponse(status_code=422, content={"detail": str(exc)})


@app.get("/", include_in_schema=False)
async def root():
    return {
        "service": settings.app_name,
        "version": settings.version,
        "docs": "/docs",
        "health": "/healthz",
    }
