import logging
import re
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from .config import get_settings
from .job_manager import JobManager, PayloadTooLargeError, QueueFullError
from .models import CancelResponse, JobStatusResponse, RenderCreateResponse, RenderRequest
from .scene_detector import SceneDetectionError

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)

settings = get_settings()
job_manager = JobManager(settings)
JOB_ID_PATTERN = re.compile(r"^[a-f0-9]{16}$")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await job_manager.startup()
    try:
        yield
    finally:
        await job_manager.shutdown()


app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)


def _validate_job_id(job_id: str) -> None:
    if not JOB_ID_PATTERN.match(job_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid job ID format.",
        )


@app.get("/health")
async def health_check() -> dict:
    return {
        "status": "ok",
        "max_concurrent_jobs": settings.max_concurrent_jobs,
        "render_timeout_seconds": settings.render_timeout_seconds,
        "job_ttl_seconds": settings.job_ttl_seconds,
    }


@app.post(
    "/api/render",
    response_model=RenderCreateResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def create_render_job(payload: RenderRequest) -> RenderCreateResponse:
    if not payload.code.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Python source code cannot be empty.",
        )

    try:
        job = job_manager.create_job(
            code=payload.code,
            quality=payload.quality,
            output_format=payload.output_format,
            scene_name=payload.scene_name,
        )
    except SceneDetectionError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc
    except PayloadTooLargeError as exc:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=str(exc),
        ) from exc
    except QueueFullError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
        ) from exc

    return RenderCreateResponse(
        job_id=job.job_id,
        status=job.status,
        scene_name=job.scene_name,
        queue_position=job_manager.get_queue_position(job.job_id),
    )


@app.get("/api/render/{job_id}", response_model=JobStatusResponse)
async def get_render_status(job_id: str) -> JobStatusResponse:
    _validate_job_id(job_id)
    job_status = job_manager.get_job_status(job_id)
    if job_status is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Render job not found or has expired.",
        )
    return job_status


@app.get("/api/render/{job_id}/video")
async def get_render_video(job_id: str) -> FileResponse:
    _validate_job_id(job_id)
    job_status = job_manager.get_job_status(job_id)
    if job_status is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Render job not found or has expired.",
        )
    if job_status.status != "completed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Video is not ready yet (current status: {job_status.status}).",
        )
    video_path = job_manager.get_video_path(job_id)
    if video_path is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Rendered video file was not found or has already expired.",
        )
    return FileResponse(
        path=video_path,
        media_type="video/mp4",
        filename=f"{job_status.scene_name}_{job_id[:8]}.mp4",
        headers={"Cache-Control": "no-store"},
    )


@app.delete("/api/render/{job_id}", response_model=CancelResponse)
async def cancel_render_job(job_id: str) -> CancelResponse:
    _validate_job_id(job_id)
    deleted = job_manager.cancel_and_delete_job(job_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Render job not found or already deleted.",
        )
    return CancelResponse(
        job_id=job_id,
        status="cancelled",
        message="Render job cancelled and temporary files deleted.",
    )
