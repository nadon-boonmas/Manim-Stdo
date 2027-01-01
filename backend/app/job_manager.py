import asyncio
import logging
import re
import shutil
import time
import uuid
from dataclasses import dataclass, field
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

logger = logging.getLogger("manim_studio.jobs")


class QueueFullError(RuntimeError):
    """Raised when the render queue has reached max_queue_size."""


class PayloadTooLargeError(ValueError):
    """Raised when submitted Python code exceeds max_code_bytes."""


@dataclass
class RenderJob:
    job_id: str
    code: str
    scene_name: str
    quality: QualityPreset
    output_format: OutputFormat
    job_dir: Path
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
            overall = int(
                (completed_animations / total) * 100
            )
            self.progress_percent = min(99, overall)


class JobManager:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.jobs: dict[str, RenderJob] = {}
        self.queue: asyncio.Queue[str] = asyncio.Queue()
        self.pending_order: list[str] = []
        self._worker_tasks: list[asyncio.Task[None]] = []
        self._cleanup_task: Optional[asyncio.Task[None]] = None
        self._use_unshare_net: bool = False

    async def startup(self) -> None:
        # Clean up any orphaned temporary directories from a previous run/crash
        if self.settings.temp_root.exists():
            shutil.rmtree(self.settings.temp_root, ignore_errors=True)
        self.settings.temp_root.mkdir(parents=True, exist_ok=True)

        if self.settings.sandbox_disable_network:
            self._use_unshare_net = check_unshare_net_supported()
            if self._use_unshare_net:
                logger.info("Sandbox network isolation enabled via `unshare --net`.")
            else:
                logger.warning(
                    "`unshare --net` is not available in this container; continuing with env/rlimit/workdir isolation."
                )

        for i in range(self.settings.max_concurrent_jobs):
            task = asyncio.create_task(self._worker_loop(), name=f"render-worker-{i}")
            self._worker_tasks.append(task)

        self._cleanup_task = asyncio.create_task(self._cleanup_loop(), name="ttl-cleanup")

    async def shutdown(self) -> None:
        for job in list(self.jobs.values()):
            job.cancel_event.set()
        for task in self._worker_tasks:
            task.cancel()
        if self._cleanup_task:
            self._cleanup_task.cancel()
        shutil.rmtree(self.settings.temp_root, ignore_errors=True)

    def create_job(
        self,
        *,
        code: str,
        quality: QualityPreset,
        output_format: OutputFormat,
        scene_name: Optional[str],
    ) -> RenderJob:
        code_bytes = len(code.encode("utf-8"))
        if code_bytes > self.settings.max_code_bytes:
            raise PayloadTooLargeError(
                f"Source code exceeds maximum allowed size of {self.settings.max_code_bytes} bytes."
            )

        active_count = sum(
            1 for j in self.jobs.values() if j.status in ("queued", "rendering")
        )
        if active_count >= self.settings.max_queue_size:
            raise QueueFullError(
                f"Render queue is full ({self.settings.max_queue_size} active/queued jobs). Please try again shortly."
            )

        detected_scene = detect_scene_name(code, scene_name)
        job_id = uuid.uuid4().hex[:16]
        job_dir = self.settings.temp_root / job_id
        job_dir.mkdir(parents=True, exist_ok=True)

        job = RenderJob(
            job_id=job_id,
            code=code,
            scene_name=detected_scene,
            quality=quality,
            output_format=output_format,
            job_dir=job_dir,
            estimated_animation_count=estimate_scene_animation_count(
                code, detected_scene
            ),
        )
        self.jobs[job_id] = job
        self.pending_order.append(job_id)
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

    def get_job_status(self, job_id: str) -> Optional[JobStatusResponse]:
        job = self.jobs.get(job_id)
        if not job:
            return None

        now = time.time()
        elapsed: Optional[float] = None
        if job.started_at is not None:
            end = job.finished_at if job.finished_at is not None else now
            elapsed = round(max(0.0, end - job.started_at), 2)

        video_url: Optional[str] = None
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

    def get_video_path(self, job_id: str) -> Optional[Path]:
        job = self.jobs.get(job_id)
        if not job or job.status != "completed" or not job.output_path:
            return None
        if not job.output_path.exists():
            return None
        return job.output_path

    def cancel_and_delete_job(self, job_id: str) -> bool:
        job = self.jobs.get(job_id)
        if not job:
            return False

        job.cancel_event.set()
        if job_id in self.pending_order:
            self.pending_order.remove(job_id)

        shutil.rmtree(job.job_dir, ignore_errors=True)
        self.jobs.pop(job_id, None)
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

                job.status = "rendering"
                job.started_at = time.time()
                job.append_log(
                    f"[Manim Studio] Starting render for scene '{job.scene_name}' (quality={job.quality})...\n",
                    self.settings.max_log_chars,
                )

                try:
                    output_path = await run_manim_sandbox(
                        job_dir=job.job_dir,
                        code=job.code,
                        scene_name=job.scene_name,
                        quality=job.quality,
                        settings=self.settings,
                        use_unshare_net=self._use_unshare_net,
                        on_log=lambda chunk: job.append_log(chunk, self.settings.max_log_chars),
                        cancel_event=job.cancel_event,
                    )
                    if job.job_id in self.jobs:
                        job.output_path = output_path
                        job.status = "completed"
                        job.progress_percent = 100
                        job.finished_at = time.time()
                        job.expires_at = job.finished_at + self.settings.job_ttl_seconds
                        job.append_log(
                            "\n[Manim Studio] Render completed successfully.\n",
                            self.settings.max_log_chars,
                        )
                except asyncio.CancelledError:
                    if job.job_id in self.jobs:
                        job.status = "failed"
                        job.error = "Render process was cancelled."
                        job.finished_at = time.time()
                        job.expires_at = job.finished_at + 60
                except TimeoutError as exc:
                    if job.job_id in self.jobs:
                        job.status = "failed"
                        job.error = str(exc)
                        job.finished_at = time.time()
                        job.expires_at = job.finished_at + self.settings.job_ttl_seconds
                        job.append_log(f"\n[Manim Studio] {exc}\n", self.settings.max_log_chars)
                        shutil.rmtree(job.job_dir / "media", ignore_errors=True)
                except Exception as exc:
                    if job.job_id in self.jobs:
                        job.status = "failed"
                        job.error = str(exc)
                        job.finished_at = time.time()
                        job.expires_at = job.finished_at + self.settings.job_ttl_seconds
                        job.append_log(f"\n[Manim Studio] Error: {exc}\n", self.settings.max_log_chars)
                        shutil.rmtree(job.job_dir / "media", ignore_errors=True)
            finally:
                self.queue.task_done()

    async def _cleanup_loop(self) -> None:
        while True:
            await asyncio.sleep(60)
            now = time.time()
            expired_ids = [
                job_id
                for job_id, job in list(self.jobs.items())
                if job.expires_at is not None and now >= job.expires_at
            ]
            for job_id in expired_ids:
                job = self.jobs.pop(job_id, None)
                if job:
                    shutil.rmtree(job.job_dir, ignore_errors=True)
                    logger.info("Cleaned up expired job %s", job_id)
