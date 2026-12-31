import { useEffect, useState } from "react";
import { Download, Film, Loader2, AlertTriangle } from "lucide-react";
import { fetchAuthenticatedVideoBlob } from "../api/renderApi";
import { TRANSLATIONS, type Language } from "../i18n/translations";
import type { UiStatus } from "../types/render";

interface VideoPreviewProps {
  videoUrl: string | null;
  sceneName: string | null;
  status: UiStatus;
  errorMessage: string | null;
  lang: Language;
}

export function VideoPreview({
  videoUrl,
  sceneName,
  status,
  errorMessage,
  lang,
}: VideoPreviewProps) {
  const t = TRANSLATIONS[lang];
  const [videoBlobUrl, setVideoBlobUrl] = useState<string | null>(null);
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoLoadError, setVideoLoadError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    if (!videoUrl || status !== "completed") {
      setVideoBlobUrl(null);
      setVideoLoadError(null);
      setVideoLoading(false);
      return;
    }

    setVideoLoading(true);
    setVideoLoadError(null);

    fetchAuthenticatedVideoBlob(videoUrl)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setVideoBlobUrl(objectUrl);
      })
      .catch((err) => {
        if (!active) return;
        setVideoLoadError(
          err instanceof Error ? err.message : t.videoLoadError
        );
      })
      .finally(() => {
        if (active) setVideoLoading(false);
      });

    return () => {
      active = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [videoUrl, status, t.videoLoadError]);

  const handleDownload = async () => {
    if (!videoUrl) return;
    setDownloading(true);
    setVideoLoadError(null);
    try {
      const blob = await fetchAuthenticatedVideoBlob(videoUrl);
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
        err instanceof Error ? err.message : t.downloadError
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
          <span>{t.previewTitle}</span>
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
            <span>{downloading ? t.downloading : t.downloadMp4}</span>
          </button>
        )}
      </div>

      <div className="preview-stage">
        {videoLoading ? (
          <div className="preview-placeholder">
            <Loader2 size={32} className="spin accent-icon" />
            <p className="placeholder-title">{t.loadingVideo}</p>
          </div>
        ) : videoBlobUrl && status === "completed" && !videoLoadError ? (
          <video
            key={videoBlobUrl}
            className="video-player"
            src={videoBlobUrl}
            controls
            playsInline
            preload="metadata"
            onError={() => setVideoLoadError(t.videoLoadError)}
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
              {status === "queued" ? t.queueWaiting : t.renderingTitle}
            </p>
            <p className="placeholder-subtitle">{t.renderingSubtitle}</p>
          </div>
        ) : status === "failed" && errorMessage ? (
          <div className="preview-placeholder error-state">
            <AlertTriangle size={28} />
            <p className="placeholder-title">{t.renderFailedTitle}</p>
            <p className="placeholder-subtitle">{errorMessage}</p>
          </div>
        ) : (
          <div className="preview-placeholder">
            <Film size={32} className="muted-icon" />
            <p className="placeholder-title">{t.noVideoTitle}</p>
            <p className="placeholder-subtitle">
              {t.noVideoSubtitlePrefix} <strong>{t.runButton}</strong>{" "}
              {t.noVideoSubtitleSuffix}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
