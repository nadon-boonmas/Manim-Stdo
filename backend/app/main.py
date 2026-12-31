import logging
import re
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from .auth import (
    AuthConfigResponse,
    AuthSessionResponse,
    DevLoginRequest,
    GoogleLoginRequest,
    UserProfile,
    clear_session_cookie,
    create_session,
    get_current_user,
    set_session_cookie,
    verify_google_credential,
)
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

if settings.cors_origins.strip() == "*":
    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex=".*",
        allow_credentials=True,
        allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )
else:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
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


@app.get("/api/auth/config", response_model=AuthConfigResponse)
async def auth_config() -> AuthConfigResponse:
    return AuthConfigResponse(
        google_client_id=settings.google_client_id.strip(),
        dev_bypass_enabled=bool(settings.auth_dev_bypass and not settings.google_client_id.strip()),
        remember_days=settings.auth_remember_days,
    )


@app.post("/api/auth/google", response_model=AuthSessionResponse)
async def google_login(
    payload: GoogleLoginRequest,
    response: Response,
) -> AuthSessionResponse:
    user_info = verify_google_credential(
        payload.credential,
        settings.google_client_id.strip(),
    )
    token, profile, cookie_max_age = create_session(
        user_info=user_info,
        remember_me=payload.remember_me,
        settings=settings,
    )
    set_session_cookie(response, token, cookie_max_age, settings)
    return AuthSessionResponse(user=profile, token=token)


@app.post("/api/auth/dev-login", response_model=AuthSessionResponse)
async def dev_login(
    payload: DevLoginRequest,
    response: Response,
) -> AuthSessionResponse:
    if settings.google_client_id.strip() or not settings.auth_dev_bypass:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Dev login bypass is disabled.",
        )
    user_info = {
        "sub": "dev-local-user",
        "email": "dev@manim-studio.local",
        "name": "Developer (Local Test)",
        "picture": None,
        "is_dev_user": True,
    }
    token, profile, cookie_max_age = create_session(
        user_info=user_info,
        remember_me=payload.remember_me,
        settings=settings,
    )
    set_session_cookie(response, token, cookie_max_age, settings)
    return AuthSessionResponse(user=profile, token=token)


@app.get("/api/auth/me", response_model=UserProfile)
async def auth_me(current_user: UserProfile = Depends(get_current_user)) -> UserProfile:
    return current_user


@app.post("/api/auth/logout")
async def auth_logout(response: Response) -> dict:
    clear_session_cookie(response, settings)
    return {"status": "ok"}


@app.post(
    "/api/render",
    response_model=RenderCreateResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def create_render_job(
    payload: RenderRequest,
    _user: UserProfile = Depends(get_current_user),
) -> RenderCreateResponse:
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
async def get_render_status(
    job_id: str,
    _user: UserProfile = Depends(get_current_user),
) -> JobStatusResponse:
    _validate_job_id(job_id)
    job_status = job_manager.get_job_status(job_id)
    if job_status is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Render job not found or has expired.",
        )
    return job_status


@app.get("/api/render/{job_id}/video")
async def get_render_video(
    job_id: str,
    _user: UserProfile = Depends(get_current_user),
) -> FileResponse:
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
async def cancel_render_job(
    job_id: str,
    _user: UserProfile = Depends(get_current_user),
) -> CancelResponse:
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
