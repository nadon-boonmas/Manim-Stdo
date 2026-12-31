import { useCallback, useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Code2,
  Languages,
  Loader2,
  LogOut,
  Play,
  Sparkles,
  Square,
} from "lucide-react";
import {
  ApiError,
  cancelRenderJob,
  clearClientToken,
  createRenderJob,
  getAuthConfig,
  getCurrentUser,
  getRenderStatus,
  getVideoStreamUrl,
  logout,
} from "./api/renderApi";
import { CodeEditor } from "./components/CodeEditor";
import { ConsolePanel } from "./components/ConsolePanel";
import { LoginGate } from "./components/LoginGate";
import { ManimGuideDrawer } from "./components/ManimGuideDrawer";
import { StatusBadge } from "./components/StatusBadge";
import { VideoPreview } from "./components/VideoPreview";
import { CODE_TEMPLATES } from "./data/templates";
import { TRANSLATIONS, type Language } from "./i18n/translations";
import type { AuthConfig, UserProfile } from "./types/auth";
import type { OutputFormat, QualityPreset, UiStatus } from "./types/render";

const ACTIVE_JOB_STORAGE_KEY = "manim_studio_active_job_id";
const LANG_STORAGE_KEY = "manim_studio_lang";
const POLL_INTERVAL_MS = 1500;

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
  const [guideOpen, setGuideOpen] = useState(false);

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

  // Resume active job after page refresh if authenticated
  useEffect(() => {
    if (!user) return;
    const savedJobId = localStorage.getItem(ACTIVE_JOB_STORAGE_KEY);
    if (savedJobId) {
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

    stopPolling();
    setStatus("queued");
    setErrorMessage(null);
    setLogs(t.submittingLog);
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
      localStorage.setItem(ACTIVE_JOB_STORAGE_KEY, created.job_id);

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
    <div className="app-shell">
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

        <div className="topbar-controls">
          <label className="control-group">
            <span>{t.templateLabel}</span>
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
          </label>

          <label className="control-group">
            <span>{t.qualityLabel}</span>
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
          </label>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setGuideOpen(true)}
          >
            <BookOpen size={15} className="accent-icon" />
            <span>{t.guideButton}</span>
          </button>

          <StatusBadge
            status={status}
            lang={lang}
            queuePosition={queuePosition}
            elapsedSeconds={elapsedSeconds}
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

      <main className="workspace">
        <section className="panel editor-panel">
          <div className="panel-header">
            <div className="panel-title">
              <Code2 size={16} className="accent-icon" />
              <span>{t.editorTitle}</span>
            </div>
            <span className="panel-meta">{t.editorSubtitle}</span>
          </div>
          <div className="editor-body">
            <CodeEditor value={code} onChange={setCode} readOnly={isRunning} />
          </div>
        </section>

        <div className="right-column">
          <VideoPreview
            videoUrl={videoUrl}
            sceneName={sceneName}
            status={status}
            errorMessage={errorMessage}
            lang={lang}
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
      </main>

      <ManimGuideDrawer
        open={guideOpen}
        lang={lang}
        onClose={() => setGuideOpen(false)}
        onUseCode={(nextCode) => setCode(nextCode)}
      />
    </div>
  );
}

export default App;
