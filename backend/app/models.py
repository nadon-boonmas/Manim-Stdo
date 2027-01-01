from typing import Literal, Optional
from pydantic import BaseModel, Field

QualityPreset = Literal["low", "medium", "high"]
OutputFormat = Literal["mp4"]
JobStatus = Literal["queued", "rendering", "completed", "failed"]


class RenderRequest(BaseModel):
    code: str = Field(..., min_length=1, description="Manim Python source code")
    quality: QualityPreset = Field(default="medium", description="Render quality preset")
    output_format: OutputFormat = Field(default="mp4", description="Output video format")
    scene_name: Optional[str] = Field(
        default=None,
        max_length=128,
        description="Optional Scene class name. Auto-detected if omitted.",
    )


class RenderCreateResponse(BaseModel):
    job_id: str
    status: JobStatus
    scene_name: str
    queue_position: int


class JobStatusResponse(BaseModel):
    job_id: str
    status: JobStatus
    scene_name: str
    quality: QualityPreset
    output_format: OutputFormat
    queue_position: int
    created_at: float
    started_at: Optional[float] = None
    finished_at: Optional[float] = None
    expires_at: Optional[float] = None
    elapsed_seconds: Optional[float] = None
    progress_percent: int = 0
    logs: str = ""
    error: Optional[str] = None
    video_url: Optional[str] = None


class CancelResponse(BaseModel):
    job_id: str
    status: str
    message: str
