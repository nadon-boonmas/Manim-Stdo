import { useCallback, useEffect, useRef, useState } from "react";
import { Code2, Play, Square, Sparkles } from "lucide-react";
import {
  ApiError,
  cancelRenderJob,
  createRenderJob,
  getRenderStatus,
  getVideoStreamUrl,
} from "./api/renderApi";
import { CodeEditor } from "./components/CodeEditor";
import { ConsolePanel } from "./components/ConsolePanel";
import { StatusBadge } from "./components/StatusBadge";
import { VideoPreview } from "./components/VideoPreview";
import { CODE_TEMPLATES } from "./data/templates";
import type { OutputFormat, QualityPreset, UiStatus } from "./types/render";

const ACTIVE_JOB_STORAGE_KEY = "manim_studio_active_job_id";
const POLL_INTERVAL_MS = 1500;

export function App() {
  const [code, setCode] = useState<string>(CODE_TEMPLATES[0].code);
  const [quality, setQuality] = useState<QualityPreset>("medium");
  const [outputFormat] = useState<OutputFormat>("mp4");

  const [status, setStatus] = useState<UiStatus>("ready");
  const [jobId, setJobId] = useState<string | null>(null);
  const [sceneName, setSceneName] = useState<string | null>(null);
  const [queuePosition, setQueuePosition] = useState<number>(0);
  const [elapsedSeconds, setElapsedSeconds] = useState<number | null>(null);
  const [logs, setLogs] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);

  const pollTimerRef = useRef<number | null>(null);
  const isMountedRef = useRef(true);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const pollJob = useCallback(
    async (targetJobId: string) => {
      if (!isMountedRef.current) return;
      try {
        const job = await getRenderStatus(targetJobId);
        if (!isMountedRef.current) return;

        setSceneName(job.scene_name);
        setQueuePosition(job.queue_position);
        setElapsedSeconds(job.elapsed_seconds);
        setLogs(job.logs);

        if (job.status === "completed") {
          setStatus("completed");
          setErrorMessage(null);
          setVideoUrl(getVideoStreamUrl(job.job_id));
          localStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
          stopPolling();
          return;
        }

        if (job.status === "failed") {
          setStatus("failed");
          setErrorMessage(job.error || "Manim render failed.");
          localStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
          stopPolling();
          return;
        }

        setStatus(job.status);
        pollTimerRef.current = window.setTimeout(
          () => void pollJob(targetJobId),
          POLL_INTERVAL_MS
        );
      } catch (err) {
        if (!isMountedRef.current) return;
        stopPolling();
        localStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
        setStatus("failed");
        if (err instanceof ApiError) {
          setErrorMessage(err.message);
        } else {
          setErrorMessage("Unexpected error while checking render status.");
        }
      }
    },
    [stopPolling]
  );

  // Resume active job after page refresh if one was running
  useEffect(() => {
    isMountedRef.current = true;
    const savedJobId = localStorage.getItem(ACTIVE_JOB_STORAGE_KEY);
    if (savedJobId) {
      setJobId(savedJobId);
      setStatus("queued");
      void pollJob(savedJobId);
    }
    return () => {
      isMountedRef.current = false;
      stopPolling();
    };
  }, [pollJob, stopPolling]);

  const isRunning = status === "queued" || status === "rendering";

  const handleRun = async () => {
    if (!code.trim()) {
      setStatus("failed");
      setErrorMessage("Python source code cannot be empty.");
      return;
    }

    stopPolling();
    setStatus("queued");
    setErrorMessage(null);
    setLogs("Submitting render job to Manim Studio backend...\n");
    setVideoUrl(null);
    setElapsedSeconds(null);
    setQueuePosition(0);

    try {
      const created = await createRenderJob({
        code,
        quality,
        output_format: outputFormat,
      });

      setJobId(created.job_id);
      setSceneName(created.scene_name);
      setQueuePosition(created.queue_position);
      setStatus(created.status);
      localStorage.setItem(ACTIVE_JOB_STORAGE_KEY, created.job_id);

      pollTimerRef.current = window.setTimeout(
        () => void pollJob(created.job_id),
        500
      );
    } catch (err) {
      localStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
      setStatus("failed");
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
        setLogs((prev) => `${prev}\n[Error] ${err.message}\n`);
      } else {
        setErrorMessage("Failed to submit render job.");
      }
    }
  };

  const handleCancel = async () => {
    if (!jobId) return;
    stopPolling();
    localStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
    try {
      await cancelRenderJob(jobId);
      setLogs((prev) => `${prev}\n[Manim Studio] Render cancelled by user.\n`);
      setStatus("ready");
      setErrorMessage(null);
      setJobId(null);
      setQueuePosition(0);
    } catch (err) {
      setStatus("failed");
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : "Failed to cancel the render job."
      );
    }
  };

  const handleTemplateChange = (templateId: string) => {
    const found = CODE_TEMPLATES.find((t) => t.id === templateId);
    if (found) {
      setCode(found.code);
    }
  };

  const handleClearConsole = () => {
    setLogs("");
    if (status === "failed") {
      setErrorMessage(null);
      setStatus("ready");
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <Sparkles size={18} />
          </div>
          <div className="brand-text">
            <h1>Manim Studio</h1>
            <span className="brand-subtitle">Stateless Math Animation</span>
          </div>
        </div>

        <div className="topbar-controls">
          <StatusBadge
            status={status}
            queuePosition={queuePosition}
            elapsedSeconds={elapsedSeconds}
          />

          <label className="control-select-wrap" aria-label="Render quality">
            <span className="control-label">Quality</span>
            <select
              className="control-select"
              value={quality}
              onChange={(e) => setQuality(e.target.value as QualityPreset)}
              disabled={isRunning}
            >
              <option value="low">Low (480p15)</option>
              <option value="medium">Medium (720p30)</option>
              <option value="high">High (1080p60)</option>
            </select>
          </label>

          {isRunning ? (
            <button
              type="button"
              className="btn btn-danger"
              onClick={handleCancel}
            >
              <Square size={15} />
              <span>Cancel</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleRun}
            >
              <Play size={15} />
              <span>Run</span>
            </button>
          )}
        </div>
      </header>

      <main className="workspace">
        <section className="panel editor-panel">
          <div className="panel-header">
            <div className="panel-title">
              <Code2 size={16} className="accent-icon" />
              <span>scene.py</span>
            </div>

            <div className="template-bar">
              <span className="template-label">Template:</span>
              <select
                className="control-select control-select-sm"
                defaultValue="basic-2d"
                onChange={(e) => handleTemplateChange(e.target.value)}
                disabled={isRunning}
                aria-label="Load Manim template"
              >
                {CODE_TEMPLATES.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="editor-container">
            <CodeEditor value={code} onChange={setCode} readOnly={isRunning} />
          </div>
        </section>

        <div className="right-column">
          <VideoPreview
            videoUrl={videoUrl}
            sceneName={sceneName}
            status={status}
            errorMessage={errorMessage}
          />
          <ConsolePanel
            logs={logs}
            errorMessage={errorMessage}
            onClear={handleClearConsole}
          />
        </div>
      </main>
    </div>
  );
}

export default App;
