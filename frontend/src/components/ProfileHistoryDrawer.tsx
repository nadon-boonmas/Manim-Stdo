import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Code2,
  Download,
  Film,
  History,
  Loader2,
  Play,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { TRANSLATIONS, type Language } from "../i18n/translations";
import type { UserProfile } from "../types/auth";
import type { HistoryStatus, RenderHistoryItem } from "../types/history";
import { getVideoBlob } from "../utils/videoStorage";

interface ProfileHistoryDrawerProps {
  open: boolean;
  user: UserProfile;
  lang: Language;
  history: RenderHistoryItem[];
  onClose: () => void;
  onLoadCode: (code: string) => void;
  onPlayVideo: (item: RenderHistoryItem) => Promise<void>;
  onDownloadVideo: (item: RenderHistoryItem) => Promise<void>;
  onDeleteItem: (id: string) => void;
  onClearAll: () => void;
}

export function ProfileHistoryDrawer({
  open,
  user,
  lang,
  history,
  onClose,
  onLoadCode,
  onPlayVideo,
  onDownloadVideo,
  onDeleteItem,
  onClearAll,
}: ProfileHistoryDrawerProps) {
  const [cachedVideoIds, setCachedVideoIds] = useState<Record<string, boolean>>(
    {}
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;

    const checkCachedVideos = async () => {
      const results: Record<string, boolean> = {};
      await Promise.all(
        history
          .filter((item) => item.status === "completed")
          .map(async (item) => {
            const blob = await getVideoBlob(user.sub, item.id);
            results[item.id] = blob !== null;
          })
      );
      if (active) {
        setCachedVideoIds(results);
      }
    };

    void checkCachedVideos();
    return () => {
      active = false;
    };
  }, [open, history, user.sub]);

  if (!open) return null;

  const t = TRANSLATIONS[lang];
  const locale = lang === "th" ? "th-TH" : "en-US";

  const formatDateTime = (iso: string) => {
    const ms = Date.parse(iso);
    if (Number.isNaN(ms)) return iso;
    return new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(ms));
  };

  const renderStatusPill = (status: HistoryStatus) => {
    switch (status) {
      case "completed":
        return (
          <span className="status-badge status-completed">
            <CheckCircle2 size={12} />
            <span>{t.statusCompleted}</span>
          </span>
        );
      case "failed":
        return (
          <span className="status-badge status-failed">
            <XCircle size={12} />
            <span>{t.statusFailed}</span>
          </span>
        );
      case "cancelled":
        return (
          <span className="status-badge status-ready">
            <Clock size={12} />
            <span>{t.historyCancelled}</span>
          </span>
        );
      case "rendering":
        return (
          <span className="status-badge status-rendering">
            <Loader2 size={12} className="spin" />
            <span>{t.statusRendering}</span>
          </span>
        );
    }
  };

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t.profileTitle}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="guide-drawer">
        <div className="guide-drawer-header">
          <div className="guide-header-title">
            <History size={18} className="accent-icon" />
            <div>
              <h2>{t.profileTitle}</h2>
              <p>{t.profileSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label={t.close}
          >
            <X size={16} />
          </button>
        </div>

        <div className="guide-drawer-body">
          {/* Profile Summary Card */}
          <section className="profile-summary-card">
            <div className="profile-summary-top">
              {user.picture ? (
                <img
                  src={user.picture}
                  alt={user.name}
                  className="profile-avatar-lg"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="profile-avatar-lg user-avatar-fallback">
                  {user.name.slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="profile-identity">
                <h3>{user.name}</h3>
                <p>{user.email}</p>
                <div className="profile-badges">
                  <span className="session-pill">
                    <ShieldCheck size={13} className="accent-icon" />
                    <span>
                      {user.remember_me ? t.rememberedBadge : t.sessionBadge}
                    </span>
                  </span>
                  {user.is_dev_user && (
                    <span className="session-pill">{t.devBadge}</span>
                  )}
                </div>
              </div>
            </div>
            <div className="profile-expiry-row">
              <span>{t.sessionExpiresLabel}</span>
              <strong>{formatDateTime(user.expires_at)}</strong>
            </div>
          </section>

          {/* 3-Day History Header */}
          <div className="history-section-header">
            <h3>
              {t.historySectionTitle} ({history.length})
            </h3>
            {history.length > 0 && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={onClearAll}
              >
                <Trash2 size={13} />
                <span>{t.clearHistory}</span>
              </button>
            )}
          </div>

          {/* History List */}
          {history.length === 0 ? (
            <div className="history-empty-card">
              <History size={28} className="muted-icon" />
              <p className="placeholder-title">{t.historyEmpty}</p>
              <p className="placeholder-subtitle">{t.historyEmptyHint}</p>
            </div>
          ) : (
            <div className="history-list">
              {history.map((item) => {
                const hasCachedVideo = cachedVideoIds[item.id] === true;
                const isBusy = busyId === item.id;

                return (
                  <article key={item.id} className="history-card">
                    <div className="history-card-top">
                      <div className="history-title-group">
                        <span className="history-scene-name">
                          {item.sceneName || "Scene"}
                        </span>
                        <span className="history-meta">
                          {formatDateTime(item.createdAt)} • {item.quality}
                          {item.elapsedSeconds !== null
                            ? ` • ${item.elapsedSeconds.toFixed(1)}s`
                            : ""}
                        </span>
                        {item.status === "completed" && hasCachedVideo && (
                          <span className="history-video-tag">
                            <Film size={11} />
                            <span>{t.videoSavedBadge}</span>
                          </span>
                        )}
                      </div>
                      {renderStatusPill(item.status)}
                    </div>

                    <pre className="history-code-preview">
                      <code>
                        {item.code.split("\n").slice(0, 4).join("\n")}
                        {item.code.split("\n").length > 4 ? "\n..." : ""}
                      </code>
                    </pre>

                    <div className="history-card-actions">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => onDeleteItem(item.id)}
                        disabled={isBusy}
                      >
                        <Trash2 size={13} />
                        <span>{t.deleteItem}</span>
                      </button>

                      {item.status === "completed" && (
                        <>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyId(item.id);
                              try {
                                await onDownloadVideo(item);
                              } finally {
                                setBusyId(null);
                              }
                            }}
                          >
                            {isBusy ? (
                              <Loader2 size={13} className="spin" />
                            ) : (
                              <Download size={13} />
                            )}
                            <span>{t.downloadMp4}</span>
                          </button>

                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyId(item.id);
                              try {
                                await onPlayVideo(item);
                                onClose();
                              } finally {
                                setBusyId(null);
                              }
                            }}
                          >
                            <Play size={13} />
                            <span>{t.playVideo}</span>
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={isBusy}
                        onClick={() => {
                          onLoadCode(item.code);
                          onClose();
                        }}
                      >
                        <Code2 size={13} />
                        <span>{t.loadIntoEditor}</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
