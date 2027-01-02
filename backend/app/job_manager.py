import asyncio
import logging
import re
import shutil
import time
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from .config import Settings
from .models import JobStatus, JobStatusResponse, OutputFormat, QualityPreset
from .sandbox import check_unshare_net_supported, run_manim_sandbox
from .scene_detector import (
    SceneDetectionError,
    detect_scene_name,
    estimate_scene_animation_count,
)
from .storage import PersistentStore

logger = logging.getLogger("manim_studio.jobs")


class QueueFullError(RuntimeError):
    """Raised when the render queue has reached max_queue_size."""


class PayloadTooLargeError(ValueError):
    """Raised when submitted Python code exceeds max_code_bytes."""


@dataclass
class RenderJob:
    job_id: str
    owner_sub: str
    code: str
    scene_name: str
    quality: QualityPreset
    output_format: OutputFormat
    job_dir: Path
    project_id: Optional[str] = None
    main_file: str = "main.py"
    status: JobStatus = "queued"
    created_at: float = field(default_factory=time.time)
    started_at: Optional[float] = None
    finished_at: Optional[float] = None
    expires_at: Optional[float] = None
    progress_percent: int = 0
    estimated_animation_count: int = 0
    logs: str = ""
    error: Optional[str] = None
    output_path: Optional[Path] = None
    cancel_event: asyncio.Event = field(default_factory=asyncio.Event)
    worker_id: Optional[str] = None

    def append_log(self, chunk: str, max_chars: int) -> None:
        self.logs = (self.logs + chunk)[-max_chars:]
        steps = re.findall(
            r"Animation\s+(\d+)\s*:[^\r\n]*?\b(\d{1,3})%",
            self.logs,
        )
        if steps:
            animation_index, animation_percent = map(int, steps[-1])
            completed_animations = animation_index + animation_percent / 100
            observed_animation_count = animation_index + 1
            if (
                self.estimated_animation_count > 0
                and observed_animation_count <= self.estimated_animation_count
            ):
                total = self.estimated_animation_count
            else:
                reserve = max(1, self.estimated_animation_count // 2)
                total = observed_animation_count + reserve
            self.progress_percent = min(99, int(completed_animations / total * 100))


class JobManager:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.settings.data_root.mkdir(parents=True, exist_ok=True)
        self.store = PersistentStore(
            self.settings.data_root / "database" / "manim_studio.sqlite3"
        )
        self.jobs: dict[str, RenderJob] = {}
        self.queue: asyncio.Queue[str] = asyncio.Queue()
        self.pending_order: list[str] = []
        self._worker_tasks: list[asyncio.Task[None]] = []
        self._cleanup_task: Optional[asyncio.Task[None]] = None
        self._use_unshare_net = False

    async def startup(self) -> None:
        self.settings.temp_root.mkdir(parents=True, exist_ok=True)
        self.settings.data_root.mkdir(parents=True, exist_ok=True)

        if self.settings.sandbox_disable_network:
            self._use_unshare_net = check_unshare_net_supported()

        # Recover jobs persisted before an application restart.
        rows = self.store.fetchall(
            "SELECT * FROM render_jobs WHERE status IN ('queued','preparing','running') "
            "ORDER BY created_at ASC"
        )
        for row in rows:
            job_id = str(row["job_id"])
            job_dir = self.settings.temp_root / job_id
            job_dir.mkdir(parents=True, exist_ok=True)
            job = RenderJob(
                job_id=job_id,
                owner_sub=str(row["owner_sub"]),
                code=str(row["code"]),
                scene_name=str(row["scene_name"]),
                quality=row["quality"],
                output_format=row["output_format"],
                job_dir=job_dir,
                project_id=row["project_id"],
                main_file=str(row["main_file"]),
                status="queued",
                created_at=float(row["created_at"]),
                started_at=None,
                finished_at=None,
                progress_percent=0,
                estimated_animation_count=int(row["estimated_animation_count"]),
                logs=str(row["logs"]),
                worker_id=None,
            )
            self.jobs[job_id] = job
            self.pending_order.append(job_id)
            self.store.execute(
                "UPDATE render_jobs SET status='queued', started_at=NULL, "
                "progress_percent=0, worker_id=NULL, updated_at=? WHERE job_id=?",
                (time.time(), job_id),
            )
            self.queue.put_nowait(job_id)

        for i in range(self.settings.max_concurrent_jobs):
            task = asyncio.create_task(
                self._worker_loop(),
                name=f"render-worker-{i}",
            )
            self._worker_tasks.append(task)
        self._cleanup_task = asyncio.create_task(
            self._cleanup_loop(),
            name="render-job-cleanup",
        )

    async def shutdown(self) -> None:
        for job in list(self.jobs.values()):
            if job.status in ("queued", "preparing", "running"):
                job.cancel_event.set()
        for task in self._worker_tasks:
            task.cancel()
        if self._cleanup_task:
            self._cleanup_task.cancel()

    def create_job(
        self,
        *,
        owner_sub: str,
        code: str,
        quality: QualityPreset,
        output_format: OutputFormat,
        scene_name: Optional[str],
        project_id: Optional[str] = None,
        main_file: str = "main.py",
    ) -> RenderJob:
        code_bytes = len(code.encode("utf-8"))
        if code_bytes > self.settings.max_code_bytes:
            raise PayloadTooLargeError(
                f"Source code exceeds maximum allowed size of {self.settings.max_code_bytes} bytes."
            )

        active_count = sum(
            1
            for job in self.jobs.values()
            if job.status in ("queued", "preparing", "running")
        )
        if active_count >= self.settings.max_queue_size:
            raise QueueFullError(
                f"Render queue is full ({self.settings.max_queue_size} active/queued jobs)."
            )

        detected_scene = detect_scene_name(code, scene_name)
        job_id = uuid.uuid4().hex[:16]
        job_dir = self.settings.temp_root / job_id
        job_dir.mkdir(parents=True, exist_ok=True)
        (job_dir / "main.py").parent.mkdir(parents=True, exist_ok=True)
        estimated = estimate_scene_animation_count(code, detected_scene)
        now = time.time()

        job = RenderJob(
            job_id=job_id,
            owner_sub=owner_sub,
            code=code,
            scene_name=detected_scene,
            quality=quality,
            output_format=output_format,
            job_dir=job_dir,
            project_id=project_id,
            main_file=main_file,
            estimated_animation_count=estimated,
            created_at=now,
        )
        self.jobs[job_id] = job
        self.pending_order.append(job_id)

        self.store.execute(
            """
            INSERT INTO render_jobs (
                job_id, owner_sub, project_id, main_file, scene_name, code,
                quality, output_format, status, queue_position,
                progress_percent, estimated_animation_count, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?, 0, ?, ?, ?)
            """,
            (
                job_id,
                owner_sub,
                project_id,
                main_file,
                detected_scene,
                code,
                quality,
                output_format,
                len(self.pending_order),
                estimated,
                now,
                now,
            ),
        )
        self.queue.put_nowait(job_id)
        return job

    def get_queue_position(self, job_id: str) -> int:
        job = self.jobs.get(job_id)
        if not job or job.status != "queued":
            return 0
        try:
            return self.pending_order.index(job_id) + 1
        except ValueError:
            return 1

    def _update_job(self, job: RenderJob, **fields: object) -> None:
        allowed = {
            "status",
            "queue_position",
            "progress_percent",
            "started_at",
            "finished_at",
            "expires_at",
            "elapsed_seconds",
            "output_path",
            "error",
            "logs",
            "worker_id",
        }
        assignments = []
        values = []
        for key, value in fields.items():
            if key not in allowed:
                continue
            if key == "output_path":
                value = str(value) if value is not None else None
            assignments.append(f"{key}=?")
            values.append(value)
        if not assignments:
            return
        assignments.append("updated_at=?")
        values.extend((time.time(), job.job_id))
        self.store.execute(
            f"UPDATE render_jobs SET {', '.join(assignments)} WHERE job_id=?",
            values,
        )

    def get_job_status(self, job_id: str, owner_sub: Optional[str] = None) -> Optional[JobStatusResponse]:
        row = self.store.fetchone(
            "SELECT * FROM render_jobs WHERE job_id=?",
            (job_id,),
        )
        if row is None:
            job = self.jobs.get(job_id)
            if job is None:
                return None
            row_owner = job.owner_sub
        else:
            row_owner = str(row["owner_sub"])
        if owner_sub is not None and row_owner != owner_sub:
            return None

        job = self.jobs.get(job_id)
        if job is not None:
            now = time.time()
            elapsed = None
            if job.started_at is not None:
                elapsed = round(max(0.0, (job.finished_at or now) - job.started_at), 2)
            video_url = None
            if job.status == "completed" and job.output_path and job.output_path.exists():
                video_url = f"/api/render/{job.job_id}/video"
            return JobStatusResponse(
                job_id=job.job_id,
                status=job.status,
                scene_name=job.scene_name,
                quality=job.quality,
                output_format=job.output_format,
                queue_position=self.get_queue_position(job.job_id),
                created_at=job.created_at,
                started_at=job.started_at,
                finished_at=job.finished_at,
                expires_at=job.expires_at,
                elapsed_seconds=elapsed,
                progress_percent=job.progress_percent,
                logs=job.logs,
                error=job.error,
                video_url=video_url,
            )

        now = time.time()
        elapsed = None
        if row["started_at"] is not None:
            elapsed = round(
                max(0.0, (row["finished_at"] or now) - row["started_at"]),
                2,
            )
        output_path = row["output_path"]
        video_url = (
            f"/api/render/{job_id}/video"
            if row["status"] == "completed" and output_path and Path(output_path).exists()
            else None
        )
        return JobStatusResponse(
            job_id=str(row["job_id"]),
            status=row["status"],
            scene_name=str(row["scene_name"]),
            quality=row["quality"],
            output_format=row["output_format"],
            queue_position=int(row["queue_position"]),
            created_at=float(row["created_at"]),
            started_at=row["started_at"],
            finished_at=row["finished_at"],
            expires_at=row["expires_at"],
            elapsed_seconds=elapsed,
            progress_percent=int(row["progress_percent"]),
            logs=str(row["logs"]),
            error=row["error"],
            video_url=video_url,
        )

    def list_jobs(self, owner_sub: str, project_id: Optional[str] = None) -> list[JobStatusResponse]:
        if project_id:
            rows = self.store.fetchall(
                "SELECT job_id FROM render_jobs WHERE owner_sub=? AND project_id=? "
                "ORDER BY created_at DESC",
                (owner_sub, project_id),
            )
        else:
            rows = self.store.fetchall(
                "SELECT job_id FROM render_jobs WHERE owner_sub=? "
                "ORDER BY created_at DESC",
                (owner_sub,),
            )
        jobs = []
        for row in rows:
            status = self.get_job_status(str(row["job_id"]), owner_sub)
            if status is not None:
                jobs.append(status)
        return jobs

    def get_video_path(self, job_id: str, owner_sub: Optional[str] = None) -> Optional[Path]:
        status = self.get_job_status(job_id, owner_sub)
        if status is None or status.status != "completed":
            return None
        row = self.store.fetchone(
            "SELECT output_path FROM render_jobs WHERE job_id=?",
            (job_id,),
        )
        if row is None or not row["output_path"]:
            return None
        path = Path(str(row["output_path"]))
        return path if path.is_file() else None

    def cancel_job(self, job_id: str, owner_sub: Optional[str] = None) -> bool:
        status = self.get_job_status(job_id, owner_sub)
        if status is None or status.status not in ("queued", "preparing", "running"):
            return False
        job = self.jobs.get(job_id)
        if job is not None:
            job.cancel_event.set()
            if job.status in ("queued", "preparing", "running"):
                job.status = "cancelled"
                job.finished_at = time.time()
                job.error = None
        now = time.time()
        self.store.execute(
            "UPDATE render_jobs SET status='cancelled', finished_at=?, "
            "progress_percent=progress_percent, worker_id=NULL, updated_at=? WHERE job_id=?",
            (now, now, job_id),
        )
        if job_id in self.pending_order:
            self.pending_order.remove(job_id)
        return True

    async def _worker_loop(self) -> None:
        while True:
            job_id = await self.queue.get()
            try:
                job = self.jobs.get(job_id)
                if not job or job.cancel_event.is_set():
                    continue
                if job_id in self.pending_order:
                    self.pending_order.remove(job_id)

                job.status = "preparing"
                job.worker_id = asyncio.current_task().get_name() if asyncio.current_task() else None
                job.started_at = time.time()
                job.append_log(
                    f"[Manim Studio] Preparing project render for scene '{job.scene_name}' "
                    f"(quality={job.quality})...\n",
                    self.settings.max_log_chars,
                )
                self._update_job(
                    job,
                    status="preparing",
                    started_at=job.started_at,
                    logs=job.logs,
                    worker_id=job.worker_id,
                )

                if job.project_id:
                    self._hydrate_project_job(job)
                else:
                    (job.job_dir / "main.py").write_text(job.code, encoding="utf-8")

                job.status = "running"
                self._update_job(job, status="running", logs=job.logs)
                job.append_log(
                    "[Manim Studio] Starting Manim process...\n",
                    self.settings.max_log_chars,
                )

                output_path = await run_manim_sandbox(
                    job_dir=job.job_dir,
                    source_file=job.job_dir / job.main_file,
                    scene_name=job.scene_name,
                    quality=job.quality,
                    settings=self.settings,
                    use_unshare_net=self._use_unshare_net,
                    on_log=lambda chunk: self._append_worker_log(job, chunk),
                    cancel_event=job.cancel_event,
                )

                if job.project_id:
                    output_dir = (
                        self.settings.data_root
                        / "projects"
                        / job.project_id
                        / "renders"
                        / job.job_id
                    )
                else:
                    output_dir = self.settings.data_root / "jobs" / job.job_id
                output_dir.mkdir(parents=True, exist_ok=True)
                persistent_output = output_dir / "output.mp4"
                shutil.copy2(output_path, persistent_output)

                job.output_path = persistent_output
                job.status = "completed"
                job.progress_percent = 100
                job.finished_at = time.time()
                job.expires_at = job.finished_at + (30 * 24 * 60 * 60)
                job.append_log(
                    "\n[Manim Studio] Render completed successfully.\n",
                    self.settings.max_log_chars,
                )
                elapsed = round(job.finished_at - (job.started_at or job.finished_at), 2)
                self._update_job(
                    job,
                    status="completed",
                    finished_at=job.finished_at,
                    expires_at=job.expires_at,
                    elapsed_seconds=elapsed,
                    progress_percent=100,
                    output_path=persistent_output,
                    logs=job.logs,
                    worker_id=None,
                )
            except asyncio.CancelledError:
                if job := self.jobs.get(job_id):
                    if job.status not in ("completed", "cancelled"):
                        job.status = "cancelled"
                        job.finished_at = time.time()
                        self._update_job(
                            job,
                            status="cancelled",
                            finished_at=job.finished_at,
                            worker_id=None,
                        )
                raise
            except TimeoutError as exc:
                if job := self.jobs.get(job_id):
                    job.status = "failed"
                    job.error = str(exc)
                    job.finished_at = time.time()
                    job.append_log(f"\n[Manim Studio] {exc}\n", self.settings.max_log_chars)
                    self._update_job(
                        job,
                        status="failed",
                        finished_at=job.finished_at,
                        elapsed_seconds=round(job.finished_at - (job.started_at or job.finished_at), 2),
                        error=job.error,
                        logs=job.logs,
                        worker_id=None,
                    )
            except Exception as exc:
                if job := self.jobs.get(job_id):
                    job.status = "failed"
                    job.error = str(exc)
                    job.finished_at = time.time()
                    job.append_log(
                        f"\n[Manim Studio] Error: {exc}\n",
                        self.settings.max_log_chars,
                    )
                    self._update_job(
                        job,
                        status="failed",
                        finished_at=job.finished_at,
                        elapsed_seconds=round(job.finished_at - (job.started_at or job.finished_at), 2),
                        error=job.error,
                        logs=job.logs,
                        worker_id=None,
                    )
            finally:
                self.queue.task_done()

    def _append_worker_log(self, job: RenderJob, chunk: str) -> None:
        job.append_log(chunk, self.settings.max_log_chars)
        self._update_job(job, logs=job.logs, progress_percent=job.progress_percent)

    def _hydrate_project_job(self, job: RenderJob) -> None:
        assert job.project_id is not None
        project_dir = self.settings.data_root / "projects" / job.project_id
        if not project_dir.exists():
            raise FileNotFoundError("Project files are missing.")

        for source in project_dir.rglob("*"):
            if not source.is_file():
                continue
            if "renders" in source.relative_to(project_dir).parts:
                continue
            relative = source.relative_to(project_dir)
            target = job.job_dir / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, target)

        source_file = job.job_dir / job.main_file
        if not source_file.is_file():
            raise FileNotFoundError(f"Main file '{job.main_file}' was not found in the project.")
        if job.main_file == "main.py":
            job.code = source_file.read_text(encoding="utf-8")

    async def _cleanup_loop(self) -> None:
        while True:
            await asyncio.sleep(300)
