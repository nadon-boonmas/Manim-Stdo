import { useCallback, useEffect, useRef, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  Code2,
  Film,
  Languages,
  Loader2,
  LogOut,
  Play,
  Settings,
  Sparkles,
  Square,
} from "lucide-react";
import {
  ApiError,
  cancelRenderJob,
  clearClientToken,
  createRenderJob,
  fetchAuthenticatedVideoBlob,
  getAuthConfig,
  getCurrentUser,
  getRenderStatus,
  getVideoStreamUrl,
  logout,
} from "./api/renderApi";
import { CodeEditor } from "./components/CodeEditor";
import { ConsolePanel } from "./components/ConsolePanel";
import { LoginGate } from "./components/LoginGate";
import { ManimGuidePage } from "./components/ManimGuidePage";
import { ProfileHistoryDrawer } from "./components/ProfileHistoryDrawer";
import { SettingsPage } from "./components/SettingsPage";
import { StatusBadge } from "./components/StatusBadge";
import { VideoPreview } from "./components/VideoPreview";
import { CODE_TEMPLATES } from "./data/templates";
import { TRANSLATIONS, type Language } from "./i18n/translations";
import type { AuthConfig, UserProfile } from "./types/auth";
import {
  DEFAULT_EDITOR_PREFERENCES,
  type AccentTheme,
  type CodeFontFamily,
  type EditorPreferences,
  type IndentSize,
} from "./types/editor";
import type { RenderHistoryItem } from "./types/history";
import type { OutputFormat, QualityPreset, UiStatus } from "./types/render";
import {
  clearRenderHistory,
  loadRenderHistory,
  removeRenderHistoryItem,
  upsertRenderHistoryItem,
} from "./utils/historyStorage";
import {
  clearUserVideos,
  deleteVideoBlob,
  getVideoBlob,
  pruneExpiredVideos,
  saveVideoBlob,
} from "./utils/videoStorage";

const ACTIVE_JOB_STORAGE_KEY = "manim_studio_active_job_id";
const LANG_STORAGE_KEY = "manim_studio_lang";
const EDITOR_PREFERENCES_STORAGE_KEY = "manim_studio_editor_preferences";
const POLL_INTERVAL_MS = 1500;

function loadEditorPreferences(): EditorPreferences {
  const raw = localStorage.getItem(EDITOR_PREFERENCES_STORAGE_KEY);
  if (!raw) return DEFAULT_EDITOR_PREFERENCES;
  try {
    const saved: unknown = JSON.parse(raw);
    if (typeof saved !== "object" || saved === null) {
      return DEFAULT_EDITOR_PREFERENCES;
    }
    const data = saved as Record<string, unknown>;
    const accentTheme: AccentTheme =
      data.accentTheme === "blue" ||
      data.accentTheme === "violet" ||
      data.accentTheme === "amber"
        ? data.accentTheme
        : "emerald";
    const fontFamily: CodeFontFamily =
      data.fontFamily === "fira" || data.fontFamily === "system"
        ? data.fontFamily
        : "jetbrains";
    const indentSize: IndentSize =
      data.indentSize === 2 || data.indentSize === 8 ? data.indentSize : 4;
    const fontSize =
      typeof data.fontSize === "number" && Number.isFinite(data.fontSize)
        ? Math.min(22, Math.max(12, Math.round(data.fontSize)))
        : DEFAULT_EDITOR_PREFERENCES.fontSize;
    return {
      accentTheme,
      fontFamily,
      indentSize,
      fontSize,
      wordWrap: data.wordWrap === true,
    };
  } catch {
    return DEFAULT_EDITOR_PREFERENCES;
  }
}

export function App() {
  const [lang, setLang] = useState<Language>(() => {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    return saved === "en" ? "en" : "th";
  });
  const t = TRANSLATIONS[lang];

  useEffect(() => {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
    document.documentElement.lang = lang;
  }, [lang]);

  const toggleLang = useCallback(() => {
    setLang((prev) => (prev === "th" ? "en" : "th"));
  }, []);

  // Auth state
  const [authLoading, setAuthLoading] = useState(true);
  const [authConfig, setAuthConfig] = useState<AuthConfig>({
    google_client_id: "",
    dev_bypass_enabled: false,
    remember_days: 3,
  });
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  // Studio state
  const [code, setCode] = useState<string>(CODE_TEMPLATES[0].code);
  const [quality, setQuality] = useState<QualityPreset>("medium");
  const [outputFormat] = useState<OutputFormat>("mp4");
  const [activeView, setActiveView] = useState<
    "editor" | "preview" | "guide" | "settings"
  >("editor");
  const [editorPreferences, setEditorPreferences] =
    useState<EditorPreferences>(loadEditorPreferences);
  const [profileOpen, setProfileOpen] = useState(false);
  const [history, setHistory] = useState<RenderHistoryItem[]>([]);

  useEffect(() => {
    localStorage.setItem(
      EDITOR_PREFERENCES_STORAGE_KEY,
      JSON.stringify(editorPreferences)
    );
  }, [editorPreferences]);

  const [status, setStatus] = useState<UiStatus>("ready");
  const [jobId, setJobId] = useState<string | null>(null);
  const [sceneName, setSceneName] = useState<string | null>(null);
  const [queuePosition, setQueuePosition] = useState<number>(0);
  const [elapsedSeconds, setElapsedSeconds] = useState<number | null>(null);
  const [progressPercent, setProgressPercent] = useState(0);
  const [logs, setLogs] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);

  const pollTimerRef = useRef<number | null>(null);
  const isMountedRef = useRef(true);
  const codeRef = useRef(code);
  codeRef.current = code;
  const qualityRef = useRef(quality);
  qualityRef.current = quality;
  const userRef = useRef(user);
  userRef.current = user;
  const jobIdRef = useRef(jobId);
  jobIdRef.current = jobId;
  const historyBlobUrlRef = useRef<string | null>(null);

  const revokeHistoryBlobUrl = useCallback(() => {
    if (historyBlobUrlRef.current) {
      URL.revokeObjectURL(historyBlobUrlRef.current);
      historyBlobUrlRef.current = null;
    }
  }, []);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const handleUnauthorized = useCallback(() => {
    stopPolling();
    clearClientToken();
    setUser(null);
    setAuthError(t.sessionExpired);
  }, [stopPolling, t.sessionExpired]);

  // Bootstrap auth config & existing session
  useEffect(() => {
    isMountedRef.current = true;

    const initAuth = async () => {
      try {
        const cfg = await getAuthConfig();
        if (!isMountedRef.current) return;
        setAuthConfig(cfg);
      } catch {
        // Fallback if backend isn't reachable yet
      }

      try {
        const profile = await getCurrentUser();
        if (!isMountedRef.current) return;
        setUser(profile);
        setAuthError(null);
      } catch (err) {
        if (!isMountedRef.current) return;
        setUser(null);
        if (err instanceof ApiError && err.isNetworkError) {
          setAuthError(err.message);
        }
      } finally {
        if (isMountedRef.current) {
          setAuthLoading(false);
        }
      }
    };

    void initAuth();

    return () => {
      isMountedRef.current = false;
      stopPolling();
    };
  }, [stopPolling]);

  const pollJob = useCallback(
    async (targetJobId: string) => {
      if (!isMountedRef.current) return;
      try {
        const job = await getRenderStatus(targetJobId);
        if (!isMountedRef.current) return;

        setSceneName(job.scene_name);
        setQueuePosition(job.queue_position);
        setElapsedSeconds(job.elapsed_seconds);
        setProgressPercent(job.progress_percent);
        setLogs(job.logs);

        if (job.status === "completed") {
          setStatus("completed");
          setErrorMessage(null);
          setVideoUrl(getVideoStreamUrl(job.job_id));
          localStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
          if (userRef.current) {
            setHistory(
              upsertRenderHistoryItem(userRef.current.sub, {
                id: job.job_id,
                sceneName: job.scene_name,
                code: codeRef.current,
                quality: qualityRef.current,
                status: "completed",
                elapsedSeconds: job.elapsed_seconds,
                errorMessage: null,
              })
            );
          }
          stopPolling();
          return;
        }

        if (job.status === "failed") {
          setStatus("failed");
          setErrorMessage(job.error || "Manim render failed.");
          localStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
          if (userRef.current) {
            setHistory(
              upsertRenderHistoryItem(userRef.current.sub, {
                id: job.job_id,
                sceneName: job.scene_name,
                code: codeRef.current,
                quality: qualityRef.current,
                status: "failed",
                elapsedSeconds: job.elapsed_seconds,
                errorMessage: job.error || "Manim render failed.",
              })
            );
          }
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
        if (err instanceof ApiError && err.status === 401) {
          handleUnauthorized();
          return;
        }
        setStatus("failed");
        if (err instanceof ApiError) {
          setErrorMessage(err.message);
        } else {
          setErrorMessage(t.unexpectedStatusError);
        }
      }
    },
    [handleUnauthorized, stopPolling, t.unexpectedStatusError]
  );

  // Load 3-day history & resume active job after page refresh if authenticated
  useEffect(() => {
    if (!user) {
      setHistory([]);
      return;
    }
    void pruneExpiredVideos();
    setHistory(loadRenderHistory(user.sub));
    const savedJobId = localStorage.getItem(ACTIVE_JOB_STORAGE_KEY);
    if (savedJobId) {
      setActiveView("preview");
      setJobId(savedJobId);
      setStatus("queued");
      void pollJob(savedJobId);
    }
  }, [user, pollJob]);

  const isRunning = status === "queued" || status === "rendering";

  const handleRun = async () => {
    if (!code.trim()) {
      setStatus("failed");
      setErrorMessage(t.emptyCodeError);
      return;
    }

    setActiveView("preview");
    stopPolling();
    setStatus("queued");
    setErrorMessage(null);
    setLogs(t.submittingLog);
    setVideoUrl(null);
    setElapsedSeconds(null);
    setProgressPercent(0);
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
      localStorage.setItem(ACTIVE_JOB_STORAGE_KEY, created.job_id);

      if (user) {
        setHistory(
          upsertRenderHistoryItem(user.sub, {
            id: created.job_id,
            sceneName: created.scene_name,
            code,
            quality,
            status: "rendering",
            elapsedSeconds: null,
          })
        );
      }

      void pollJob(created.job_id);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleUnauthorized();
        return;
      }
      setStatus("failed");
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Failed to submit render job.");
      }
    }
  };

  const handleStop = async () => {
    stopPolling();
    const targetId = jobId;
    localStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);

    if (!targetId) {
      setStatus("ready");
      return;
    }

    setLogs((prev) => `${prev}${t.cancellingLog}`);

    try {
      await cancelRenderJob(targetId);
      setStatus("ready");
      setJobId(null);
      setQueuePosition(0);
      setErrorMessage(null);
      setLogs((prev) => `${prev}${t.cancelledLog}`);
      if (user) {
        setHistory(
          upsertRenderHistoryItem(user.sub, {
            id: targetId,
            sceneName: sceneName || "Scene",
            code,
            quality,
            status: "cancelled",
            elapsedSeconds,
          })
        );
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleUnauthorized();
        return;
      }
      setStatus("failed");
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage(t.unexpectedCancelError);
      }
    }
  };

  const handleTemplateChange = (templateId: string) => {
    const found = CODE_TEMPLATES.find((item) => item.id === templateId);
    if (found) {
      setActiveView("editor");
      setCode(found.code);
    }
  };

  const handleLogout = async () => {
    stopPolling();
    localStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
    await logout();
    setUser(null);
    setAuthError(null);
    setStatus("ready");
    setVideoUrl(null);
    setLogs("");
  };

  if (authLoading) {
    return (
      <div className="login-shell">
        <div className="auth-loading-card">
          <Loader2 size={28} className="spin accent-icon" />
          <p>{t.checkingSession}</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginGate
        authConfig={authConfig}
        lang={lang}
        onToggleLang={toggleLang}
        initialError={authError}
        onAuthenticated={(loggedInUser) => {
          setUser(loggedInUser);
          setAuthError(null);
        }}
      />
    );
  }

  return (
    <div className="app-shell" data-accent={editorPreferences.accentTheme}>
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <Sparkles size={18} />
          </div>
          <div className="brand-text">
            <h1>{t.appTitle}</h1>
            <span className="brand-subtitle">{t.appSubtitle}</span>
          </div>
        </div>

        <nav className="workspace-tabs" aria-label={t.workspaceNavigation}>
          <button
            type="button"
            className={`workspace-tab ${activeView === "editor" ? "is-active" : ""}`}
            aria-pressed={activeView === "editor"}
            onClick={() => setActiveView("editor")}
          >
            <Code2 size={15} />
            <span>{t.editorWorkspace}</span>
          </button>
          <button
            type="button"
            className={`workspace-tab ${activeView === "preview" ? "is-active" : ""}`}
            aria-pressed={activeView === "preview"}
            onClick={() => setActiveView("preview")}
          >
            <Film size={15} />
            <span>{t.previewWorkspace}</span>
          </button>
        </nav>

        <div className="topbar-controls">
          <label className="control-group">
            <span>{t.templateLabel}</span>
            <span className="select-input-wrap">
              <select
                className="select-input"
                defaultValue={CODE_TEMPLATES[0].id}
                onChange={(e) => handleTemplateChange(e.target.value)}
                disabled={isRunning}
              >
                {CODE_TEMPLATES.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {lang === "th" ? tpl.labelTh : tpl.labelEn}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} aria-hidden="true" />
            </span>
          </label>

          <label className="control-group">
            <span>{t.qualityLabel}</span>
            <span className="select-input-wrap">
              <select
                className="select-input"
                value={quality}
                onChange={(e) => setQuality(e.target.value as QualityPreset)}
                disabled={isRunning}
              >
                <option value="low">{t.qualityLow}</option>
                <option value="medium">{t.qualityMedium}</option>
                <option value="high">{t.qualityHigh}</option>
              </select>
              <ChevronDown size={14} aria-hidden="true" />
            </span>
          </label>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setActiveView("guide")}
          >
            <BookOpen size={15} className="accent-icon" />
            <span>{t.guideButton}</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setActiveView("settings")}
            title={t.settingsTitle}
            aria-label={t.settingsTitle}
          >
            <Settings size={15} />
          </button>

          <StatusBadge
            status={status}
            lang={lang}
            queuePosition={queuePosition}
            elapsedSeconds={elapsedSeconds}
            progressPercent={progressPercent}
          />

          {!isRunning ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleRun}
            >
              <Play size={15} fill="currentColor" />
              <span>{t.runButton}</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-danger"
              onClick={handleStop}
            >
              <Square size={14} fill="currentColor" />
              <span>{t.stopButton}</span>
            </button>
          )}

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={toggleLang}
            title="Switch Language / สลับภาษา"
          >
            <Languages size={14} />
            <span>{lang === "th" ? "TH" : "EN"}</span>
          </button>

          <div className="user-pill">
            <button
              type="button"
              className="user-pill-trigger"
              onClick={() => setProfileOpen(true)}
              title={t.openProfileHint}
            >
              {user.picture ? (
                <img
                  src={user.picture}
                  alt={user.name}
                  className="user-avatar"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="user-avatar user-avatar-fallback">
                  {user.name.slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="user-meta">
                <span className="user-name">{user.name}</span>
                <span className="user-session-tag">
                  {user.is_dev_user ? `${t.devBadge} • ` : ""}
                  {user.remember_me ? t.rememberedBadge : t.sessionBadge}
                </span>
              </div>
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void handleLogout()}
              title={t.logoutButton}
              aria-label={t.logoutButton}
            >
              <LogOut size={14} />
            </button>
          </div>
        </div>
      </header>

      <main className={`workspace workspace-${activeView}`}>
        <section
          className="panel editor-panel"
          hidden={activeView !== "editor"}
        >
          <div className="panel-header">
            <div className="panel-title">
              <Code2 size={16} className="accent-icon" />
              <span>{t.editorTitle}</span>
            </div>
            <span className="panel-meta">{t.editorSubtitle}</span>
          </div>
          <div className="editor-body">
            <CodeEditor
              value={code}
              onChange={setCode}
              readOnly={isRunning}
              accentTheme={editorPreferences.accentTheme}
              fontSize={editorPreferences.fontSize}
              fontFamily={editorPreferences.fontFamily}
              wordWrap={editorPreferences.wordWrap}
              indentSize={editorPreferences.indentSize}
            />
          </div>
        </section>

        <div
          className="right-column preview-workspace"
          hidden={activeView !== "preview"}
        >
          <VideoPreview
            videoUrl={videoUrl}
            sceneName={sceneName}
            status={status}
            errorMessage={errorMessage}
            lang={lang}
            onVideoBlobLoaded={(blob) => {
              if (userRef.current && jobIdRef.current) {
                void saveVideoBlob(userRef.current.sub, jobIdRef.current, blob);
              }
            }}
          />
          <ConsolePanel
            logs={logs}
            errorMessage={errorMessage}
            lang={lang}
            onClear={() => {
              setLogs("");
              setErrorMessage(null);
              if (status === "failed") setStatus("ready");
            }}
          />
        </div>

        <section className="panel full-page-panel" hidden={activeView !== "guide"}>
          <ManimGuidePage
            lang={lang}
            onClose={() => setActiveView("editor")}
            onUseCode={(nextCode) => {
              setCode(nextCode);
              setActiveView("editor");
            }}
          />
        </section>

        <section
          className="panel full-page-panel"
          hidden={activeView !== "settings"}
        >
          <SettingsPage
            lang={lang}
            value={editorPreferences}
            onChange={setEditorPreferences}
            onClose={() => setActiveView("editor")}
          />
        </section>
      </main>

      <ProfileHistoryDrawer
        open={profileOpen}
        user={user}
        lang={lang}
        history={history}
        onClose={() => setProfileOpen(false)}
        onLoadCode={(nextCode) => {
          setCode(nextCode);
          setActiveView("editor");
        }}
        onPlayVideo={async (item) => {
          let blob = await getVideoBlob(user.sub, item.id);
          if (!blob) {
            try {
              blob = await fetchAuthenticatedVideoBlob(
                getVideoStreamUrl(item.id)
              );
              await saveVideoBlob(user.sub, item.id, blob);
            } catch {
              setStatus("failed");
              setErrorMessage(t.videoLoadError);
              setVideoUrl(null);
              return;
            }
          }
          revokeHistoryBlobUrl();
          const objUrl = URL.createObjectURL(blob);
          historyBlobUrlRef.current = objUrl;
          setSceneName(item.sceneName);
          setStatus("completed");
          setErrorMessage(null);
          setVideoUrl(objUrl);
          setActiveView("preview");
        }}
        onDownloadVideo={async (item) => {
          let blob = await getVideoBlob(user.sub, item.id);
          if (!blob) {
            try {
              blob = await fetchAuthenticatedVideoBlob(
                getVideoStreamUrl(item.id)
              );
              await saveVideoBlob(user.sub, item.id, blob);
            } catch {
              setStatus("failed");
              setErrorMessage(t.videoLoadError);
              return;
            }
          }
          const objUrl = URL.createObjectURL(blob);
          const anchor = document.createElement("a");
          anchor.href = objUrl;
          anchor.download = `${item.sceneName || "manim_render"}.mp4`;
          document.body.appendChild(anchor);
          anchor.click();
          anchor.remove();
          URL.revokeObjectURL(objUrl);
        }}
        onDeleteItem={(id) => {
          void deleteVideoBlob(user.sub, id);
          setHistory(removeRenderHistoryItem(user.sub, id));
        }}
        onClearAll={() => {
          void clearUserVideos(user.sub);
          setHistory(clearRenderHistory(user.sub));
        }}
      />
    </div>
  );
}

export default App;
