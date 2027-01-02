import logging
import re
import mimetypes
import shutil
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from fastapi import Depends, FastAPI, File, HTTPException, Response, UploadFile, status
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
from .models import (
    AssetResponse,
    CancelResponse,
    JobStatusResponse,
    ProjectCreateRequest,
    ProjectFileResponse,
    ProjectFileWriteRequest,
    ProjectResponse,
    ProjectUpdateRequest,
    RenderCreateResponse,
    RenderRequest,
)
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


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _safe_relative_path(relative_path: str) -> Path:
    value = relative_path.replace("\\", "/").strip("/")
    if not value:
        raise HTTPException(status_code=400, detail="File path cannot be empty.")
    path = Path(value)
    if path.is_absolute() or ".." in path.parts or "." in path.parts:
        raise HTTPException(status_code=400, detail="Invalid file path.")
    return path


def _project_directory(project_id: str) -> Path:
    if not re.fullmatch(r"[a-f0-9]{32}", project_id):
        raise HTTPException(status_code=400, detail="Invalid project ID.")
    directory = settings.data_root / "projects" / project_id
    directory.mkdir(parents=True, exist_ok=True)
    return directory


def _get_owned_project(project_id: str, owner_sub: str) -> dict:
    row = job_manager.store.fetchone(
        "SELECT * FROM projects WHERE id=? AND owner_sub=?",
        (project_id, owner_sub),
    )
    if row is None:
        raise HTTPException(status_code=404, detail="Project not found.")
    return dict(row)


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
    user: UserProfile = Depends(get_current_user),
) -> RenderCreateResponse:
    code = payload.code
    project_id = payload.project_id
    main_file = payload.main_file or "main.py"

    if project_id:
        project = _get_owned_project(project_id, user.sub)
        main_file = payload.main_file or str(project["main_file"])
        relative = _safe_relative_path(main_file)
        source = _project_directory(project_id) / relative
        if not source.is_file():
            raise HTTPException(status_code=404, detail="Main Python file not found.")
        code = source.read_text(encoding="utf-8")

    if not code.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Python source code cannot be empty.",
        )

    try:
        job = job_manager.create_job(
            owner_sub=user.sub,
            code=code,
            quality=payload.quality,
            output_format=payload.output_format,
            scene_name=payload.scene_name,
            project_id=project_id,
            main_file=main_file,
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


@app.get("/api/render/history", response_model=list[JobStatusResponse])
async def render_history(
    project_id: Optional[str] = None,
    user: UserProfile = Depends(get_current_user),
) -> list[JobStatusResponse]:
    if project_id:
        _get_owned_project(project_id, user.sub)
    return job_manager.list_jobs(user.sub, project_id)


@app.get("/api/render/{job_id}", response_model=JobStatusResponse)
async def get_render_status(
    job_id: str,
    user: UserProfile = Depends(get_current_user),
) -> JobStatusResponse:
    _validate_job_id(job_id)
    job_status = job_manager.get_job_status(job_id, user.sub)
    if job_status is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Render job not found or has expired.",
        )
    return job_status


@app.get("/api/render/{job_id}/video")
async def get_render_video(
    job_id: str,
    user: UserProfile = Depends(get_current_user),
) -> FileResponse:
    _validate_job_id(job_id)
    job_status = job_manager.get_job_status(job_id, user.sub)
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
    video_path = job_manager.get_video_path(job_id, user.sub)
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
    user: UserProfile = Depends(get_current_user),
) -> CancelResponse:
    _validate_job_id(job_id)
    deleted = job_manager.cancel_job(job_id, user.sub)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Render job not found or already deleted.",
        )
    return CancelResponse(
        job_id=job_id,
        status="cancelled",
        message="Render job cancelled.",
    )



@app.get("/api/projects", response_model=list[ProjectResponse])
async def list_projects(user: UserProfile = Depends(get_current_user)) -> list[ProjectResponse]:
    rows = job_manager.store.fetchall(
        "SELECT * FROM projects WHERE owner_sub=? ORDER BY updated_at DESC",
        (user.sub,),
    )
    return [
        ProjectResponse(
            id=row["id"],
            name=row["name"],
            description=row["description"],
            main_file=row["main_file"],
            created_at=row["created_at"],
            updated_at=row["updated_at"],
        )
        for row in rows
    ]


@app.post("/api/projects", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
async def create_project(
    payload: ProjectCreateRequest,
    user: UserProfile = Depends(get_current_user),
) -> ProjectResponse:
    project_id = uuid.uuid4().hex
    now = _utc_now()
    directory = _project_directory(project_id)
    (directory / "main.py").write_text(
        'from manim import *\n\n\nclass MainScene(Scene):\n'
        '    def construct(self):\n'
        '        self.play(Create(Circle()))\n'
        '        self.wait()\n',
        encoding="utf-8",
    )
    (directory / "assets").mkdir(parents=True, exist_ok=True)
    (directory / "renders").mkdir(parents=True, exist_ok=True)

    job_manager.store.execute(
        """
        INSERT INTO projects (
            id, owner_sub, name, description, main_file, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'main.py', ?, ?)
        """,
        (
            project_id,
            user.sub,
            payload.name,
            payload.description or "",
            now,
            now,
        ),
    )
    job_manager.store.execute(
        "INSERT INTO project_files(project_id, relative_path, content, updated_at) "
        "VALUES (?, 'main.py', ?, ?)",
        (
            project_id,
            (directory / "main.py").read_text(encoding="utf-8"),
            now,
        ),
    )
    return ProjectResponse(
        id=project_id,
        name=payload.name,
        description=payload.description or "",
        main_file="main.py",
        created_at=now,
        updated_at=now,
    )


@app.get("/api/projects/{project_id}", response_model=ProjectResponse)
async def get_project(
    project_id: str,
    user: UserProfile = Depends(get_current_user),
) -> ProjectResponse:
    row = _get_owned_project(project_id, user.sub)
    return ProjectResponse(
        id=row["id"],
        name=row["name"],
        description=row["description"],
        main_file=row["main_file"],
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )


@app.patch("/api/projects/{project_id}", response_model=ProjectResponse)
async def update_project(
    project_id: str,
    payload: ProjectUpdateRequest,
    user: UserProfile = Depends(get_current_user),
) -> ProjectResponse:
    row = _get_owned_project(project_id, user.sub)
    name = payload.name if payload.name is not None else row["name"]
    description = payload.description if payload.description is not None else row["description"]
    main_file = payload.main_file if payload.main_file is not None else row["main_file"]
    relative = _safe_relative_path(main_file)
    source = _project_directory(project_id) / relative
    if not source.is_file():
        raise HTTPException(status_code=404, detail="Main file not found.")
    now = _utc_now()
    job_manager.store.execute(
        "UPDATE projects SET name=?, description=?, main_file=?, updated_at=? WHERE id=?",
        (name, description, main_file, now, project_id),
    )
    return ProjectResponse(
        id=project_id,
        name=name,
        description=description,
        main_file=main_file,
        created_at=row["created_at"],
        updated_at=now,
    )


@app.delete("/api/projects/{project_id}")
async def delete_project(
    project_id: str,
    user: UserProfile = Depends(get_current_user),
) -> dict:
    _get_owned_project(project_id, user.sub)
    job_manager.store.execute("DELETE FROM projects WHERE id=?", (project_id,))
    shutil.rmtree(settings.data_root / "projects" / project_id, ignore_errors=True)
    return {"status": "deleted", "project_id": project_id}


@app.get("/api/projects/{project_id}/files", response_model=list[ProjectFileResponse])
async def list_project_files(
    project_id: str,
    user: UserProfile = Depends(get_current_user),
) -> list[ProjectFileResponse]:
    project = _get_owned_project(project_id, user.sub)
    directory = _project_directory(project_id)
    files: list[ProjectFileResponse] = []
    for source in sorted(directory.rglob("*"), key=lambda item: str(item.relative_to(directory))):
        if not source.is_file():
            continue
        relative = source.relative_to(directory)
        if "renders" in relative.parts:
            continue
        if relative.parts and relative.parts[0] == "assets":
            continue
        files.append(
            ProjectFileResponse(
                path=relative.as_posix(),
                name=source.name,
                size=source.stat().st_size,
                is_main=relative.as_posix() == project["main_file"],
            )
        )
    return files


@app.get("/api/projects/{project_id}/files/content")
async def get_project_file(
    project_id: str,
    path: str,
    user: UserProfile = Depends(get_current_user),
) -> dict:
    project = _get_owned_project(project_id, user.sub)
    relative = _safe_relative_path(path)
    source = _project_directory(project_id) / relative
    if not source.is_file():
        raise HTTPException(status_code=404, detail="File not found.")
    if source.stat().st_size > 2_000_000:
        raise HTTPException(status_code=413, detail="File is too large.")
    try:
        content = source.read_text(encoding="utf-8")
    except UnicodeDecodeError as exc:
        raise HTTPException(status_code=415, detail="This file is not a text file.") from exc
    return {
        "path": relative.as_posix(),
        "content": content,
        "is_main": relative.as_posix() == project["main_file"],
    }


@app.put("/api/projects/{project_id}/files", response_model=ProjectFileResponse)
async def write_project_file(
    project_id: str,
    payload: ProjectFileWriteRequest,
    user: UserProfile = Depends(get_current_user),
) -> ProjectFileResponse:
    project = _get_owned_project(project_id, user.sub)
    relative = _safe_relative_path(payload.path)
    if relative.suffix.lower() not in ("", ".py", ".txt", ".md", ".json", ".yaml", ".yml"):
        raise HTTPException(status_code=400, detail="Only text source files can be edited.")
    source = _project_directory(project_id) / relative
    if "assets" in relative.parts or "renders" in relative.parts:
        raise HTTPException(status_code=400, detail="Use the asset or render API for this path.")
    source.parent.mkdir(parents=True, exist_ok=True)
    source.write_text(payload.content, encoding="utf-8")
    now = _utc_now()
    job_manager.store.execute(
        """
        INSERT INTO project_files(project_id, relative_path, content, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(project_id, relative_path)
        DO UPDATE SET content=excluded.content, updated_at=excluded.updated_at
        """,
        (project_id, relative.as_posix(), payload.content, now),
    )
    job_manager.store.execute(
        "UPDATE projects SET updated_at=? WHERE id=?",
        (now, project_id),
    )
    return ProjectFileResponse(
        path=relative.as_posix(),
        name=source.name,
        size=source.stat().st_size,
        is_main=relative.as_posix() == project["main_file"],
    )


@app.delete("/api/projects/{project_id}/files")
async def delete_project_file(
    project_id: str,
    path: str,
    user: UserProfile = Depends(get_current_user),
) -> dict:
    project = _get_owned_project(project_id, user.sub)
    relative = _safe_relative_path(path)
    if relative.as_posix() == project["main_file"]:
        raise HTTPException(status_code=409, detail="Cannot delete the current main file.")
    source = _project_directory(project_id) / relative
    if not source.is_file():
        raise HTTPException(status_code=404, detail="File not found.")
    source.unlink()
    job_manager.store.execute(
        "DELETE FROM project_files WHERE project_id=? AND relative_path=?",
        (project_id, relative.as_posix()),
    )
    return {"status": "deleted", "path": relative.as_posix()}


@app.patch("/api/projects/{project_id}/files")
async def rename_project_file(
    project_id: str,
    path: str,
    new_path: str,
    user: UserProfile = Depends(get_current_user),
) -> dict:
    project = _get_owned_project(project_id, user.sub)
    relative = _safe_relative_path(path)
    destination_relative = _safe_relative_path(new_path)
    source = _project_directory(project_id) / relative
    destination = _project_directory(project_id) / destination_relative
    if not source.is_file():
        raise HTTPException(status_code=404, detail="File not found.")
    if relative.as_posix() == project["main_file"]:
        raise HTTPException(status_code=409, detail="Rename the main file through project settings.")
    destination.parent.mkdir(parents=True, exist_ok=True)
    source.rename(destination)
    job_manager.store.execute(
        "UPDATE project_files SET relative_path=? WHERE project_id=? AND relative_path=?",
        (destination_relative.as_posix(), project_id, relative.as_posix()),
    )
    return {"status": "renamed", "path": destination_relative.as_posix()}


ASSET_CATEGORY_EXTENSIONS = {
    "images": {".png", ".jpg", ".jpeg", ".svg", ".gif", ".webp"},
    "fonts": {".ttf", ".otf", ".woff", ".woff2"},
    "audio": {".mp3", ".wav", ".ogg", ".flac", ".m4a"},
    "video": {".mp4", ".mov", ".webm"},
}
MAX_ASSET_BYTES = 100 * 1024 * 1024


def _asset_category(filename: str) -> str:
    suffix = Path(filename).suffix.lower()
    for category, extensions in ASSET_CATEGORY_EXTENSIONS.items():
        if suffix in extensions:
            return category
    return "other"


@app.get("/api/projects/{project_id}/assets", response_model=list[AssetResponse])
async def list_assets(
    project_id: str,
    user: UserProfile = Depends(get_current_user),
) -> list[AssetResponse]:
    _get_owned_project(project_id, user.sub)
    rows = job_manager.store.fetchall(
        "SELECT * FROM assets WHERE project_id=? ORDER BY created_at DESC",
        (project_id,),
    )
    return [
        AssetResponse(
            id=row["id"],
            project_id=row["project_id"],
            name=row["name"],
            category=row["category"],
            relative_path=row["relative_path"],
            size=row["size"],
            mime_type=row["mime_type"],
            created_at=row["created_at"],
        )
        for row in rows
    ]


@app.post("/api/projects/{project_id}/assets", response_model=AssetResponse)
async def upload_asset(
    project_id: str,
    file: UploadFile = File(...),
    folder: str = "other",
    user: UserProfile = Depends(get_current_user),
) -> AssetResponse:
    _get_owned_project(project_id, user.sub)
    original_name = Path(file.filename or "unnamed").name
    if original_name in ("", ".", ".."):
        raise HTTPException(status_code=400, detail="Invalid filename.")
    category = _asset_category(original_name)
    if folder not in ASSET_CATEGORY_EXTENSIONS and folder != "other":
        folder = "other"
    category_folder = folder if folder != "other" else category
    relative = Path("assets") / category_folder / original_name
    target = _project_directory(project_id) / relative
    target.parent.mkdir(parents=True, exist_ok=True)

    size = 0
    with target.open("wb") as output:
        while True:
            chunk = await file.read(1024 * 1024)
            if not chunk:
                break
            size += len(chunk)
            if size > MAX_ASSET_BYTES:
                output.close()
                target.unlink(missing_ok=True)
                raise HTTPException(status_code=413, detail="Asset exceeds the 100 MB limit.")
            output.write(chunk)

    asset_id = uuid.uuid4().hex
    now = _utc_now()
    mime_type = file.content_type or mimetypes.guess_type(original_name)[0] or "application/octet-stream"
    job_manager.store.execute(
        """
        INSERT INTO assets (
            id, project_id, name, category, relative_path, size, mime_type, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(project_id, relative_path)
        DO UPDATE SET name=excluded.name, size=excluded.size,
                      mime_type=excluded.mime_type
        """,
        (
            asset_id,
            project_id,
            original_name,
            category_folder,
            relative.as_posix(),
            size,
            mime_type,
            now,
        ),
    )
    job_manager.store.execute(
        "UPDATE projects SET updated_at=? WHERE id=?",
        (now, project_id),
    )
    row = job_manager.store.fetchone(
        "SELECT * FROM assets WHERE project_id=? AND relative_path=?",
        (project_id, relative.as_posix()),
    )
    return AssetResponse(
        id=row["id"],
        project_id=row["project_id"],
        name=row["name"],
        category=row["category"],
        relative_path=row["relative_path"],
        size=row["size"],
        mime_type=row["mime_type"],
        created_at=row["created_at"],
    )


@app.delete("/api/projects/{project_id}/assets")
async def delete_asset(
    project_id: str,
    path: str,
    user: UserProfile = Depends(get_current_user),
) -> dict:
    _get_owned_project(project_id, user.sub)
    relative = _safe_relative_path(path)
    if relative.parts and relative.parts[0] != "assets":
        raise HTTPException(status_code=400, detail="Invalid asset path.")
    source = _project_directory(project_id) / relative
    if not source.is_file():
        raise HTTPException(status_code=404, detail="Asset not found.")
    source.unlink()
    job_manager.store.execute(
        "DELETE FROM assets WHERE project_id=? AND relative_path=?",
        (project_id, relative.as_posix()),
    )
    return {"status": "deleted", "path": relative.as_posix()}


@app.get("/api/projects/{project_id}/assets/download")
async def download_asset(
    project_id: str,
    path: str,
    user: UserProfile = Depends(get_current_user),
) -> FileResponse:
    _get_owned_project(project_id, user.sub)
    relative = _safe_relative_path(path)
    if not relative.parts or relative.parts[0] != "assets":
        raise HTTPException(status_code=400, detail="Invalid asset path.")
    source = _project_directory(project_id) / relative
    if not source.is_file():
        raise HTTPException(status_code=404, detail="Asset not found.")
    return FileResponse(
        path=source,
        filename=source.name,
        media_type=mimetypes.guess_type(source.name)[0] or "application/octet-stream",
        headers={"Cache-Control": "no-store"},
    )


@app.patch("/api/projects/{project_id}/assets")
async def rename_asset(
    project_id: str,
    path: str,
    new_name: str,
    user: UserProfile = Depends(get_current_user),
) -> AssetResponse:
    _get_owned_project(project_id, user.sub)
    relative = _safe_relative_path(path)
    if not relative.parts or relative.parts[0] != "assets":
        raise HTTPException(status_code=400, detail="Invalid asset path.")
    safe_name = Path(new_name).name
    if not safe_name or safe_name in (".", ".."):
        raise HTTPException(status_code=400, detail="Invalid asset name.")
    source = _project_directory(project_id) / relative
    if not source.is_file():
        raise HTTPException(status_code=404, detail="Asset not found.")
    destination_relative = relative.parent / safe_name
    destination = _project_directory(project_id) / destination_relative
    source.rename(destination)
    category = _asset_category(safe_name)
    mime_type = mimetypes.guess_type(safe_name)[0] or "application/octet-stream"
    now = _utc_now()
    job_manager.store.execute(
        "UPDATE assets SET name=?, category=?, relative_path=?, mime_type=? "
        "WHERE project_id=? AND relative_path=?",
        (
            safe_name,
            destination_relative.parent.name,
            destination_relative.as_posix(),
            mime_type,
            project_id,
            relative.as_posix(),
        ),
    )
    row = job_manager.store.fetchone(
        "SELECT * FROM assets WHERE project_id=? AND relative_path=?",
        (project_id, destination_relative.as_posix()),
    )
    if row is None:
        raise HTTPException(status_code=500, detail="Asset metadata update failed.")
    return AssetResponse(
        id=row["id"],
        project_id=row["project_id"],
        name=row["name"],
        category=row["category"],
        relative_path=row["relative_path"],
        size=row["size"],
        mime_type=row["mime_type"],
        created_at=row["created_at"],
    )
