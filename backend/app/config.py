from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Manim Studio API"
    temp_root: Path = Path("/tmp/manim_studio_jobs")
    data_root: Path = Path("./manim_studio_data")

    # Execution & queue limits
    render_timeout_seconds: int = 3600  # 1 hour default for complex 3D scenes
    job_ttl_seconds: int = 3600         # 1 hour retention after finish before auto-delete
    max_concurrent_jobs: int = 1
    max_queue_size: int = 5
    max_code_bytes: int = 65536         # 64 KB
    max_log_chars: int = 32000

    # Sandbox resource limits
    sandbox_memory_limit_mb: int = 4096
    sandbox_max_file_size_mb: int = 512
    sandbox_disable_network: bool = True

    # CORS
    cors_origins: str = "*"

    # Authentication (Google OAuth + 3-day Remember Me)
    google_client_id: str = ""
    auth_secret_key: str = ""
    auth_cookie_name: str = "manim_studio_session"
    auth_remember_days: int = 3
    auth_session_hours: int = 12
    auth_cookie_secure: bool = False
    auth_dev_bypass: bool = True

    @property
    def cors_origin_list(self) -> list[str]:
        raw = self.cors_origins.strip()
        if raw == "*":
            return ["*"]
        return [o.strip() for o in raw.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
