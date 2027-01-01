import { useEffect, useRef, useState } from "react";
import { Download, Film, Loader2, AlertTriangle, Maximize2, Pause, Play } from "lucide-react";
import { fetchAuthenticatedVideoBlob } from "../api/renderApi";
import { TRANSLATIONS, type Language } from "../i18n/translations";
import type { UiStatus } from "../types/render";

interface VideoPreviewProps {
  videoUrl: string | null;
  sceneName: string | null;
  status: UiStatus;
  errorMessage: string | null;
  lang: Language;
  onVideoBlobLoaded?: (blob: Blob) => void;
}

interface FullscreenVideoElement extends HTMLVideoElement {
  webkitEnterFullscreen?: () => void;
}

export function VideoPreview({
  videoUrl,
  sceneName,
  status,
  errorMessage,
  lang,
  onVideoBlobLoaded,
}: VideoPreviewProps) {
  const t = TRANSLATIONS[lang];
  const [videoBlobUrl, setVideoBlobUrl] = useState<string | null>(null);
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoLoadError, setVideoLoadError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    let active = true;
    let createdObjectUrl: string | null = null;

    if (!videoUrl || status !== "completed") {
      setVideoBlobUrl(null);
      setVideoLoadError(null);
      setVideoLoading(false);
      return;
    }

    if (videoUrl.startsWith("blob:")) {
      setVideoBlobUrl(videoUrl);
      setVideoLoadError(null);
      setVideoLoading(false);
      return;
    }

    setVideoLoading(true);
    setVideoLoadError(null);

    fetchAuthenticatedVideoBlob(videoUrl)
      .then((blob) => {
        if (!active) return;
        onVideoBlobLoaded?.(blob);
        createdObjectUrl = URL.createObjectURL(blob);
        setVideoBlobUrl(createdObjectUrl);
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
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [videoUrl, status, t.videoLoadError, onVideoBlobLoaded]);

  const togglePlayback = async () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      try {
        await video.play();
      } catch (err) {
        setVideoLoadError(
          err instanceof Error ? err.message : t.videoLoadError
        );
      }
    } else {
      video.pause();
    }
  };

  const enterFullscreen = async () => {
    const video = videoRef.current;
    if (!video) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (video.requestFullscreen) {
        await video.requestFullscreen();
      } else {
        const legacyVideo = video as FullscreenVideoElement;
        if (typeof legacyVideo.webkitEnterFullscreen === "function") {
          legacyVideo.webkitEnterFullscreen();
        } else {
          setVideoLoadError(t.fullscreenUnsupported);
        }
      }
    } catch (err) {
      setVideoLoadError(
        err instanceof Error ? err.message : t.videoLoadError
      );
    }
  };

  const handleDownload = async () => {
    if (!videoUrl && !videoBlobUrl) return;
    setDownloading(true);
    setVideoLoadError(null);
    try {
      let downloadHref = videoBlobUrl;
      let shouldRevoke = false;
      if (!downloadHref && videoUrl) {
        const blob = await fetchAuthenticatedVideoBlob(videoUrl);
        downloadHref = URL.createObjectURL(blob);
        shouldRevoke = true;
      }
      if (!downloadHref) return;
      const anchor = document.createElement("a");
      anchor.href = downloadHref;
      anchor.download = `${sceneName || "manim_render"}.mp4`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      if (shouldRevoke) {
        URL.revokeObjectURL(downloadHref);
      }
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
        {(videoUrl || videoBlobUrl) && status === "completed" && (
          <div className="preview-actions">
            <button type="button" className="icon-button" onClick={() => void togglePlayback()} aria-label={playing ? t.pauseVideo : t.playVideo} title={playing ? t.pauseVideo : t.playVideo}>
              {playing ? <Pause size={15} /> : <Play size={15} />}
            </button>
            <button type="button" className="icon-button" onClick={() => void enterFullscreen()} aria-label={t.fullscreen} title={t.fullscreen}>
              <Maximize2 size={15} />
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleDownload}
              disabled={downloading}
            >
              {downloading ? <Loader2 size={14} className="spin" /> : <Download size={14} />}
              <span>{downloading ? t.downloading : t.downloadMp4}</span>
            </button>
          </div>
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
            ref={videoRef}
            className="video-player"
            src={videoBlobUrl}
            controls
            playsInline
            preload="metadata"
            onError={() => setVideoLoadError(t.videoLoadError)}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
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
