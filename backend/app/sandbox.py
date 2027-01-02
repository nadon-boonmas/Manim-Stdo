import asyncio
import logging
import os
import resource
import shutil
import signal
import subprocess
import sys
from pathlib import Path
from typing import Callable, Optional

from .config import Settings
from .models import QualityPreset

logger = logging.getLogger("manim_studio.sandbox")

QUALITY_FLAG_MAP: dict[QualityPreset, str] = {
    "low": "-ql",
    "medium": "-qm",
    "high": "-qh",
}


def check_unshare_net_supported() -> bool:
    """Probe whether `unshare --net` is permitted in the current container/OS."""
    if shutil.which("unshare") is None:
        return False
    try:
        res = subprocess.run(
            ["unshare", "--net", "true"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=3,
            check=False,
        )
        return res.returncode == 0
    except Exception:
        return False


def build_clean_env(job_dir: Path) -> dict[str, str]:
    """Build a minimal environment for the render subprocess without host secrets."""
    safe_path = os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin")
    job_tmp = str(job_dir / "tmp")
    Path(job_tmp).mkdir(parents=True, exist_ok=True)
    return {
        "PATH": safe_path,
        "HOME": str(job_dir),
        "TMPDIR": job_tmp,
        "TEMP": job_tmp,
        "TMP": job_tmp,
        "MPLCONFIGDIR": job_tmp,
        "XDG_CACHE_HOME": job_tmp,
        "XDG_CONFIG_HOME": job_tmp,
        "LC_ALL": "C.UTF-8",
        "LANG": "C.UTF-8",
        "PYTHONDONTWRITEBYTECODE": "1",
        "NO_COLOR": "1",
        "TERM": "dumb",
    }


def make_preexec_fn(settings: Settings) -> Callable[[], None]:
    """Create a preexec_fn that starts a new session and applies OS resource limits."""
    max_fsize = settings.sandbox_max_file_size_mb * 1024 * 1024
    max_cpu = settings.render_timeout_seconds
    max_as = (
        settings.sandbox_memory_limit_mb * 1024 * 1024
        if settings.sandbox_memory_limit_mb > 0
        else 0
    )

    def _apply_limits() -> None:
        os.setsid()
        resource.setrlimit(resource.RLIMIT_FSIZE, (max_fsize, max_fsize))
        resource.setrlimit(resource.RLIMIT_CPU, (max_cpu, max_cpu))
        if max_as > 0:
            try:
                resource.setrlimit(resource.RLIMIT_AS, (max_as, max_as))
            except (ValueError, OSError):
                pass

    return _apply_limits


def find_rendered_mp4(media_dir: Path) -> Optional[Path]:
    """Locate the final rendered MP4 file, ignoring Manim partial_movie_files."""
    videos_dir = media_dir / "videos"
    if not videos_dir.exists():
        return None
    candidates: list[Path] = []
    for path in videos_dir.rglob("*.mp4"):
        if "partial_movie_files" in path.parts:
            continue
        candidates.append(path)
    if not candidates:
        return None
    candidates.sort(key=lambda p: p.stat().st_mtime, reverse=True)
    return candidates[0]


async def run_manim_sandbox(
    *,
    job_dir: Path,
    source_file: Path,
    scene_name: str,
    quality: QualityPreset,
    settings: Settings,
    use_unshare_net: bool,
    on_log: Callable[[str], None],
    cancel_event: asyncio.Event,
) -> Path:
    """Execute Manim in an isolated subprocess and return the final output.mp4 path."""
    media_dir = job_dir / "media"
    output_file = job_dir / "output.mp4"
    scene_file = source_file.resolve()
    if not scene_file.is_file():
        raise FileNotFoundError(f"Source file '{source_file.name}' was not found.")
    media_dir.mkdir(parents=True, exist_ok=True)

    quality_flag = QUALITY_FLAG_MAP[quality]
    cmd = [
        sys.executable,
        "-m",
        "manim",
        "render",
        quality_flag,
        "--format",
        "mp4",
        "--media_dir",
        str(media_dir),
        "--disable_caching",
        str(scene_file),
        scene_name,
    ]
    if use_unshare_net:
        cmd = ["unshare", "--net", "--", *cmd]

    env = build_clean_env(job_dir)
    preexec_fn = make_preexec_fn(settings)

    process = await asyncio.create_subprocess_exec(
        *cmd,
        cwd=str(job_dir),
        env=env,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT,
        preexec_fn=preexec_fn,
    )

    async def _read_stream() -> None:
        assert process.stdout is not None
        while True:
            chunk = await process.stdout.read(2048)
            if not chunk:
                break
            text = chunk.decode("utf-8", errors="replace").replace("\r", "\n")
            on_log(text)

    async def _watch_cancel() -> None:
        await cancel_event.wait()
        if process.returncode is None:
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass

    reader_task = asyncio.create_task(_read_stream())
    cancel_task = asyncio.create_task(_watch_cancel())

    try:
        try:
            await asyncio.wait_for(
                process.wait(),
                timeout=settings.render_timeout_seconds,
            )
        except asyncio.TimeoutError:
            if process.returncode is None:
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                await process.wait()
            raise TimeoutError(
                f"Render timed out after {settings.render_timeout_seconds} seconds."
            )
    finally:
        cancel_task.cancel()
        try:
            await reader_task
        except Exception:
            pass

    if cancel_event.is_set():
        raise asyncio.CancelledError("Render was cancelled by user.")

    if process.returncode != 0:
        raise RuntimeError(
            f"Manim exited with status code {process.returncode}. Check the console logs for details."
        )

    rendered_mp4 = find_rendered_mp4(media_dir)
    if rendered_mp4 is None or not rendered_mp4.exists():
        raise FileNotFoundError(
            "Manim finished without producing an MP4 file. Ensure your Scene's construct() method plays at least one animation or wait()."
        )

    shutil.move(str(rendered_mp4), str(output_file))

    # Clean up intermediate media/source files immediately to save disk space
    shutil.rmtree(media_dir, ignore_errors=True)
    shutil.rmtree(job_dir / "tmp", ignore_errors=True)
    if scene_file.exists():
        scene_file.unlink(missing_ok=True)

    return output_file
