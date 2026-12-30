import { useState } from "react";
import { Download, Film, Loader2, AlertTriangle } from "lucide-react";
import type { UiStatus } from "../types/render";

interface VideoPreviewProps {
  videoUrl: string | null;
  sceneName: string | null;
  status: UiStatus;
  errorMessage: string | null;
}

export function VideoPreview({
  videoUrl,
  sceneName,
  status,
  errorMessage,
}: VideoPreviewProps) {
  const [videoLoadError, setVideoLoadError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const handleDownload = async () => {
    if (!videoUrl) return;
    setDownloading(true);
    setVideoLoadError(null);
    try {
      const res = await fetch(videoUrl);
      if (!res.ok) {
        throw new Error(`Video file unavailable (HTTP ${res.status})`);
      }
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = `${sceneName || "manim_render"}.mp4`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (err) {
      setVideoLoadError(
        err instanceof Error
          ? err.message
          : "Failed to download the rendered MP4 file."
      );
    } finally {
      setDownloading(false);
    }
  };

  return (
    <section className="panel preview-panel">
      <div className="panel-header">
        <div className="panel-title">
          <Film size={16} className="accent-icon" />
          <span>Video Preview</span>
          {sceneName && status === "completed" && (
            <span className="scene-chip">{sceneName}.mp4</span>
          )}
        </div>
        {videoUrl && status === "completed" && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleDownload}
            disabled={downloading}
          >
            {downloading ? (
              <Loader2 size={14} className="spin" />
            ) : (
              <Download size={14} />
            )}
            <span>{downloading ? "Downloading..." : "Download MP4"}</span>
          </button>
        )}
      </div>

      <div className="preview-stage">
        {videoUrl && status === "completed" && !videoLoadError ? (
          <video
            key={videoUrl}
            className="video-player"
            src={videoUrl}
            controls
            playsInline
            preload="metadata"
            onError={() =>
              setVideoLoadError(
                "Video file could not be loaded. It may have expired or been deleted."
              )
            }
          />
        ) : videoLoadError ? (
          <div className="preview-placeholder error-state">
            <AlertTriangle size={28} />
            <p>{videoLoadError}</p>
          </div>
        ) : status === "queued" || status === "rendering" ? (
          <div className="preview-placeholder">
            <Loader2 size={32} className="spin accent-icon" />
            <p className="placeholder-title">
              {status === "queued"
                ? "Waiting in render queue..."
                : "Rendering Manim animation..."}
            </p>
            <p className="placeholder-subtitle">
              Complex 3D or LaTeX scenes can take several minutes. Progress is
              streamed to the console below.
            </p>
          </div>
        ) : status === "failed" && errorMessage ? (
          <div className="preview-placeholder error-state">
            <AlertTriangle size={28} />
            <p className="placeholder-title">Render Failed</p>
            <p className="placeholder-subtitle">{errorMessage}</p>
          </div>
        ) : (
          <div className="preview-placeholder">
            <Film size={32} className="muted-icon" />
            <p className="placeholder-title">No video rendered yet</p>
            <p className="placeholder-subtitle">
              Write your Manim scene on the left and click <strong>Run</strong>{" "}
              to render an MP4 preview.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
