# Manim Studio

Browser-based studio for writing Python code with **Manim Community Edition**, rendering MP4 animations in an isolated backend sandbox, previewing in the browser, and downloading the output. Google Sign-In/JWT sessions protect the render API; project drafts and recent projects are stored locally, while render history and cached videos expire after three days. The backend uses temporary job storage rather than a permanent database.

---

## Architecture

```
[Frontend: React + Vite + CodeMirror 6 (GitHub Pages)]
        │  Google Sign-In / JWT session
        │  POST /api/render
        │  GET  /api/render/{job_id}
        │  GET  /api/render/{job_id}/video
        │  DELETE /api/render/{job_id}
        ▼
[Backend: FastAPI + Uvicorn (Docker / Python Host)]
        │
        ▼
[Job Manager (Queue = 1 active job, TTL = 60 min)]
        │
        ▼
[Isolated Subprocess Sandbox]
  - Clean env (no host secrets)
  - OS resource limits (RLIMIT_AS, RLIMIT_FSIZE, RLIMIT_CPU)
  - Network disabled via `unshare --net` (when host permits)
  - Dedicated temp dir `/tmp/manim_studio_jobs/{job_id}`
  - Timeout up to 3600s (1 hour) for complex 3D scenes
```

Render history is held in browser storage, with video blobs cached in IndexedDB for up to three days. Project drafts and the recent-project list are saved locally in the browser.

### Project Structure

- `frontend/` — React, TypeScript, Vite, CodeMirror 6, Lucide Icons, Responsive Dark Theme (Deep Green accent)
- `backend/` — FastAPI, Uvicorn, Manim Community Edition, FFmpeg, Minimal LaTeX (`texlive` + `dvisvgm`)
- `.github/workflows/deploy-pages.yml` — Automated GitHub Pages deployment for `frontend/`

---

## Local Development

### 1. Backend

Prerequisites: Python 3.12+, `ffmpeg`, Cairo/Pango dev headers, and (for `MathTex`/`Tex`) LaTeX (`texlive-latex-base`, `texlive-latex-extra`, `dvisvgm`).

```bash
cd backend
cp .env.example .env
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Or run with Docker:

```bash
cd backend
docker build -t manim-studio-backend .
docker run --rm -p 8000:8000 --env-file .env.example manim-studio-backend
```

### 2. Frontend

```bash
cd frontend
cp .env.example .env
# Edit .env if your backend is not at http://localhost:8000
npm install
npm run dev
```

---

## Deployment (Frontend & Backend Separate)

### Frontend → GitHub Pages

1. Go to your GitHub repository **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Go to **Settings → Secrets and variables → Actions → Variables** and add:
   - `VITE_API_BASE_URL` = your deployed backend URL (e.g. `https://your-space.hf.space` or `https://your-api.up.railway.app`) — **no trailing slash**.
3. Push to `main`. The workflow `.github/workflows/deploy-pages.yml` builds `frontend/` and publishes it to GitHub Pages.

### Backend → Docker Hosting

Deploy `backend/Dockerfile` to a container host:
- Set `CORS_ORIGINS` to your GitHub Pages origin (e.g. `https://nadon-boonmas.github.io`).
- Adjust `RENDER_TIMEOUT_SECONDS` (default `3600`), `JOB_TTL_SECONDS` (default `3600`), and `SANDBOX_MEMORY_LIMIT_MB` (default `4096`) as needed.

---

## Free Tier Hosting Limitations (Honest Assessment)

Manim (especially `ThreeDScene` and `MathTex`/LaTeX) is CPU- and memory-intensive, and long-running renders (up to 1 hour) hit real constraints on free hosting tiers:

1. **Render.com Free Tier (512 MB RAM, sleeps after 15 min inactivity):**
   - **Not suitable for 3D or LaTeX renders.** 512 MB RAM will OOM during FFmpeg/Cairo/LaTeX rendering, and free web services spin down or hit request/background limits.
2. **Hugging Face Spaces (Free Docker Space: 2 vCPU, 16 GB RAM, 50 GB disk):**
   - **Best Free Tier option** for Docker + Manim + LaTeX + 3D scenes. Note that Spaces sleep after 48 hours of inactivity and require exposing port `7860` (`PORT=7860` env var, supported by our `Dockerfile`).
3. **Railway / Fly.io Free/Trial Tiers:**
   - Trial credits are limited and default RAM (256–512 MB) must be scaled up for 3D scenes.
4. **Container `unshare --net` restriction:**
   - Some managed container runtimes block `CAP_SYS_ADMIN` / user namespaces, which prevents `unshare --net` inside the container. When blocked, the backend logs a warning and continues enforcing all other sandbox layers (clean env, `RLIMIT_AS`/`RLIMIT_FSIZE`/`RLIMIT_CPU`, isolated per-job directory, and process-group kill).