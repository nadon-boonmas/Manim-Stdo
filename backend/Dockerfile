FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    MANIM_STUDIO_DATA_ROOT=/app/manim_studio_data

# System dependencies for Manim Community Edition, FFmpeg, Cairo/Pango, and Minimal LaTeX
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    libcairo2-dev \
    libpango1.0-dev \
    pkg-config \
    gcc \
    g++ \
    texlive-latex-base \
    texlive-latex-extra \
    texlive-fonts-recommended \
    dvisvgm \
    fontconfig \
    fonts-noto-core \
    fonts-thai-tlwg \
    && fc-cache -fv \
    && rm -rf /var/lib/apt/lists/*

# Create non-root user (UID 1000 for Hugging Face Spaces & container compatibility)
RUN useradd -m -u 1000 appuser

WORKDIR /app

COPY requirements.txt .
RUN pip install --upgrade pip && pip install -r requirements.txt

COPY app ./app

RUN mkdir -p /tmp/manim_studio_jobs /app/manim_studio_data && chown -R appuser:appuser /app /tmp/manim_studio_jobs

USER appuser

EXPOSE 8000

VOLUME ["/app/manim_studio_data"]

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
