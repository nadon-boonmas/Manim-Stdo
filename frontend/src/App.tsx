import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  BookOpen,
  ChevronDown,
  Code2,
  FilePlus2,
  Film,
  FolderOpen,
  Languages,
  Loader2,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  PanelsTopLeft,
  Play,
  Save,
  Settings,
  Terminal,
  Sparkles,
  Square,
  UserRound,
} from "lucide-react";
import {
  ApiError,
  cancelRenderJob,
  clearClientToken,
  createRenderJob,
  createProject,
  fetchAuthenticatedVideoBlob,
  getAuthConfig,
  getCurrentUser,
  getProjectFile,
  getRenderStatus,
  getVideoStreamUrl,
  listProjectAssets,
  listProjectFiles,
  listProjects,
  logout,
  uploadProjectAsset,
  writeProjectFile,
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
import type { Project, ProjectAsset, ProjectFile } from "./types/project";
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
const WORKSPACE_DRAFT_STORAGE_KEY = "manim_studio_workspace_draft";
const RECENT_PROJECTS_STORAGE_KEY = "manim_studio_recent_projects";
const SIDEBAR_COLLAPSED_STORAGE_KEY = "manim_studio_sidebar_collapsed";
const POLL_INTERVAL_MS = 1500;

interface WorkspaceProject {
  id: string;
  name: string;
  code: string;
  updatedAt: string;
}

function isWorkspaceProject(value: unknown): value is WorkspaceProject {
  if (typeof value !== "object" || value === null) return false;
  const project = value as Record<string, unknown>;
  return (
    typeof project.id === "string" &&
    typeof project.name === "string" &&
    typeof project.code === "string" &&
    typeof project.updatedAt === "string"
  );
}

function loadWorkspaceDraft(): WorkspaceProject {
  try {
    const raw = localStorage.getItem(WORKSPACE_DRAFT_STORAGE_KEY);
    if (raw) {
      const saved: unknown = JSON.parse(raw);
      if (isWorkspaceProject(saved)) return saved;
    }
  } catch {
    // Ignore unavailable or malformed local workspace storage.
  }
  return {
    id: "starter-project",
    name: "Untitled Scene",
    code: CODE_TEMPLATES[0].code,
    updatedAt: new Date().toISOString(),
  };
}

function loadRecentProjects(): WorkspaceProject[] {
  try {
    const raw = localStorage.getItem(RECENT_PROJECTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter(isWorkspaceProject).slice(0, 5)
      : [];
  } catch {
    return [];
  }
}

function createProjectId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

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

  const [initialDraft] = useState(loadWorkspaceDraft);
  const [projectId, setProjectId] = useState(initialDraft.id);
  const [projectName, setProjectName] = useState(initialDraft.name);
  const [savedRevision, setSavedRevision] = useState({
    name: initialDraft.name,
    code: initialDraft.code,
  });
  const [saveState, setSaveState] = useState<"saving" | "saved" | "error">(
    "saved"
  );
  const [recentProjects, setRecentProjects] = useState(loadRecentProjects);
  const [serverProjects, setServerProjects] = useState<Project[]>([]);
  const [projectFiles, setProjectFiles] = useState<ProjectFile[]>([]);
  const [projectAssets, setProjectAssets] = useState<ProjectAsset[]>([]);
  const [activeProjectFile, setActiveProjectFile] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === "true"
  );
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const assetInputRef = useRef<HTMLInputElement | null>(null);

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
  const [code, setCode] = useState<string>(initialDraft.code);
  const [quality, setQuality] = useState<QualityPreset>("medium");
  const [outputFormat] = useState<OutputFormat>("mp4");
  const [activeView, setActiveView] = useState<
    "split" | "editor" | "preview" | "console" | "guide" | "settings"
  >("split");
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

  const isDirty =
    savedRevision.code !== code || savedRevision.name !== projectName;

  const saveWorkspace = useCallback(() => {
    const project: WorkspaceProject = {
      id: projectId,
      name: projectName.trim() || "Untitled Scene",
      code,
      updatedAt: new Date().toISOString(),
    };
    try {
      localStorage.setItem(WORKSPACE_DRAFT_STORAGE_KEY, JSON.stringify(project));
      const nextRecent = [
        project,
        ...loadRecentProjects().filter((item) => item.id !== project.id),
      ].slice(0, 5);
      localStorage.setItem(
        RECENT_PROJECTS_STORAGE_KEY,
        JSON.stringify(nextRecent)
      );
      setRecentProjects(nextRecent);
      setProjectName(project.name);
      setSavedRevision({ name: project.name, code: project.code });
      setSaveState("saved");
      const serverProject = serverProjects.find((item) => item.id === projectId);
      if (serverProject) {
        void writeProjectFile(
          projectId,
          activeProjectFile || serverProject.main_file,
          project.code
        )
          .catch(() => setSaveState("error"));
      }
    } catch {
      setSaveState("error");
    }
  }, [code, projectId, projectName, serverProjects, activeProjectFile]);

  useEffect(() => {
    setSaveState("saving");
    const timer = window.setTimeout(saveWorkspace, 650);
    return () => window.clearTimeout(timer);
  }, [saveWorkspace]);

  useEffect(() => {
    localStorage.setItem(
      SIDEBAR_COLLAPSED_STORAGE_KEY,
      String(sidebarCollapsed)
    );
  }, [sidebarCollapsed]);

  const handleCodeChange = (nextCode: string) => {
    setCode(nextCode);
    setSaveState("saving");
  };

  const handleNewProject = async () => {
    if (isDirty && !window.confirm(t.confirmNewProject)) return;
    if (isDirty) saveWorkspace();
    if (user) {
      try {
        const project = await createProject("Untitled Scene");
        setServerProjects((items) => [project, ...items]);
        const file = await getProjectFile(project.id, project.main_file);
        setProjectId(project.id);
        setProjectName(project.name);
        setCode(file.content);
        setSavedRevision({ name: project.name, code: file.content });
        setProjectFiles(await listProjectFiles(project.id));
        setProjectAssets(await listProjectAssets(project.id));
        setActiveProjectFile(project.main_file);
        setActiveView("editor");
        setSaveState("saved");
        return;
      } catch {
        setSaveState("error");
        return;
      }
    }
    const nextName = "Untitled Scene";
    const nextCode = "from manim import *\n\n\nclass NewScene(Scene):\n    def construct(self):\n        self.wait(1)\n";
    setProjectId(createProjectId());
    setProjectName(nextName);
    setCode(nextCode);
    setActiveProjectFile(null);
    setSavedRevision({ name: nextName, code: nextCode });
    setActiveView("editor");
    setSaveState("saving");
  };

  const handleOpenProject = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (isDirty && !window.confirm(t.confirmOpenProject)) return;
    if (isDirty) saveWorkspace();
    try {
      const nextCode = await file.text();
      const nextName = file.name.replace(/\.(py|txt)$/i, "") || "Untitled Scene";
      setProjectId(createProjectId());
      setProjectName(nextName);
      setCode(nextCode);
      setSavedRevision({ name: nextName, code: nextCode });
      setActiveView("editor");
      setSaveState("saving");
    } catch {
      window.alert(t.openProjectError);
    }
  };

  const handleLoadProject = (project: WorkspaceProject) => {
    if (isDirty) saveWorkspace();
    setProjectId(project.id);
    setProjectName(project.name);
    setCode(project.code);
    setActiveProjectFile(null);
    setSavedRevision({ name: project.name, code: project.code });
    setActiveView("editor");
  };

  const handleLoadServerProject = async (project: Project) => {
    if (isDirty) saveWorkspace();
    try {
      const file = await getProjectFile(project.id, project.main_file);
      setProjectId(project.id);
      setProjectName(project.name);
      setCode(file.content);
      setSavedRevision({ name: project.name, code: file.content });
      setProjectFiles(await listProjectFiles(project.id));
      setProjectAssets(await listProjectAssets(project.id));
      setActiveProjectFile(project.main_file);
      setActiveView("editor");
      setSaveState("saved");
    } catch (err) {
      setSaveState("error");
      if (err instanceof ApiError && err.status === 401) handleUnauthorized();
    }
  };

  const handleAssetUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !serverProjects.some((project) => project.id === projectId)) return;
    try {
      const asset = await uploadProjectAsset(projectId, file);
      setProjectAssets((items) => [asset, ...items.filter((item) => item.id !== asset.id)]);
    } catch (err) {
      if (err instanceof ApiError) window.alert(err.message);
    }
  };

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

  const handleVideoBlobLoaded = useCallback((blob: Blob) => {
    if (userRef.current && jobIdRef.current) {
      void saveVideoBlob(userRef.current.sub, jobIdRef.current, blob);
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

  useEffect(() => {
    if (!user) {
      setServerProjects([]);
      setProjectFiles([]);
      setProjectAssets([]);
      return;
    }
    void listProjects()
      .then(setServerProjects)
      .catch(() => setServerProjects([]));
  }, [user]);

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

        if (job.status === "cancelled") {
          setStatus("cancelled");
          setErrorMessage(null);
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

  const isRunning =
    status === "queued" ||
    status === "preparing" ||
    status === "running" ||
    status === "rendering";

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
        project_id: serverProjects.some((item) => item.id === projectId)
          ? projectId
          : undefined,
        main_file: serverProjects.find((item) => item.id === projectId)?.main_file,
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

  const handleRunRef = useRef(handleRun);
  handleRunRef.current = handleRun;

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        saveWorkspace();
      } else if (event.key === "Enter" && !isRunning) {
        event.preventDefault();
        void handleRunRef.current();
      }
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [isRunning, saveWorkspace]);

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
      if (isDirty && !window.confirm(t.confirmTemplateReplace)) return;
      if (isDirty) saveWorkspace();
      setActiveView("editor");
      setProjectName(lang === "th" ? found.labelTh : found.labelEn);
      handleCodeChange(found.code);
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
    <div
      className={`app-shell ${sidebarCollapsed ? "sidebar-collapsed" : ""} ${
        sidebarOpen ? "sidebar-open" : ""
      }`}
      data-accent={editorPreferences.accentTheme}
      data-active-view={activeView}
    >
      <aside className="workspace-sidebar" aria-label={t.projectNavigation}>
        <div className="sidebar-brand">
          <div className="brand-mark">
            <Sparkles size={18} />
          </div>
          <div className="brand-text">
            <h1>{t.appTitle}</h1>
            <span className="brand-subtitle">{t.appSubtitle}</span>
          </div>
          <button
            type="button"
            className="icon-button sidebar-collapse-button"
            onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
            aria-label={sidebarCollapsed ? t.expandSidebar : t.collapseSidebar}
            title={sidebarCollapsed ? t.expandSidebar : t.collapseSidebar}
          >
            {sidebarCollapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>
        </div>

        <div className="sidebar-project-actions">
          <button
            type="button"
            className="sidebar-action sidebar-action-primary"
            aria-label={t.newProject}
            title={t.newProject}
            onClick={() => {
              handleNewProject();
              setSidebarOpen(false);
            }}
          >
            <FilePlus2 size={17} />
            <span>{t.newProject}</span>
          </button>
          <button
            type="button"
            className="sidebar-action"
            aria-label={t.openProject}
            title={t.openProject}
            onClick={() => fileInputRef.current?.click()}
          >
            <FolderOpen size={17} />
            <span>{t.openProject}</span>
          </button>
          <input
            ref={fileInputRef}
            className="visually-hidden"
            type="file"
            accept=".py,.txt,text/x-python,text/plain"
            onChange={(event) => {
              void handleOpenProject(event);
              setSidebarOpen(false);
            }}
            aria-label={t.openProject}
          />
        </div>

        <div className="sidebar-section-heading">{t.recentProjects}</div>
        <nav className="recent-project-list" aria-label={t.recentProjects}>
          {serverProjects.length ? (
            serverProjects.map((project) => (
              <button
                type="button"
                key={project.id}
                className={`sidebar-link recent-project-link ${
                  project.id === projectId ? "is-current" : ""
                }`}
                aria-label={project.name}
                onClick={() => {
                  void handleLoadServerProject(project);
                  setSidebarOpen(false);
                }}
                title={project.name}
              >
                <Code2 size={16} />
                <span>{project.name}</span>
              </button>
            ))
          ) : recentProjects.length ? (
            recentProjects.map((project) => (
              <button
                type="button"
                key={project.id}
                className={`sidebar-link recent-project-link ${
                  project.id === projectId ? "is-current" : ""
                }`}
                aria-label={project.name}
                onClick={() => {
                  handleLoadProject(project);
                  setSidebarOpen(false);
                }}
                title={project.name}
              >
                <Code2 size={16} />
                <span>{project.name}</span>
              </button>
            ))
          ) : (
            <p className="sidebar-empty">{t.noRecentProjects}</p>
          )}
        </nav>

        {serverProjects.some((project) => project.id === projectId) && (
          <>
            <div className="sidebar-section-heading">Project Files</div>
            <nav className="recent-project-list" aria-label="Project files">
              {projectFiles.map((file) => (
                <button
                  type="button"
                  key={file.path}
                  className="sidebar-link recent-project-link"
                  onClick={() => {
                    void getProjectFile(projectId, file.path).then((result) => {
                      setCode(result.content);
                      setSavedRevision({ name: projectName, code: result.content });
                      setActiveProjectFile(file.path);
                      setActiveView("editor");
                    });
                  }}
                >
                  <Code2 size={16} />
                  <span>{file.path}</span>
                </button>
              ))}
            </nav>
            <div className="sidebar-section-heading">Assets</div>
            <button
              type="button"
              className="sidebar-action"
              onClick={() => assetInputRef.current?.click()}
            >
              <FilePlus2 size={16} />
              <span>Upload asset</span>
            </button>
            <input
              ref={assetInputRef}
              className="visually-hidden"
              type="file"
              onChange={(event) => void handleAssetUpload(event)}
            />
            <nav className="recent-project-list" aria-label="Project assets">
              {projectAssets.map((asset) => (
                <button
                  type="button"
                  key={asset.id}
                  className="sidebar-link recent-project-link"
                  title={asset.relative_path}
                  onClick={() => void navigator.clipboard?.writeText(asset.relative_path)}
                >
                  <FolderOpen size={16} />
                  <span>{asset.name}</span>
                </button>
              ))}
            </nav>
          </>
        )}

        <div className="sidebar-spacer" />
        <nav className="sidebar-main-nav" aria-label={t.projectNavigation}>
          <button
            type="button"
            className="sidebar-link"
            aria-label={t.guideButton}
            title={t.guideButton}
            onClick={() => {
              setActiveView("guide");
              setSidebarOpen(false);
            }}
          >
            <BookOpen size={17} />
            <span>{t.guideButton}</span>
          </button>
          <button
            type="button"
            className="sidebar-link"
            aria-label={t.settingsTitle}
            title={t.settingsTitle}
            onClick={() => {
              setActiveView("settings");
              setSidebarOpen(false);
            }}
          >
            <Settings size={17} />
            <span>{t.settingsTitle}</span>
          </button>
        </nav>
        <div className="sidebar-user">
          <button
            type="button"
            className="sidebar-link sidebar-profile-link"
            onClick={() => {
              setProfileOpen(true);
              setSidebarOpen(false);
            }}
            title={t.openProfileHint}
          >
            {user.picture ? (
              <img src={user.picture} alt="" className="user-avatar" referrerPolicy="no-referrer" />
            ) : (
              <span className="user-avatar user-avatar-fallback">
                {user.name.slice(0, 1).toUpperCase()}
              </span>
            )}
            <span className="sidebar-user-meta">
              <strong>{user.name}</strong>
              <small>{user.is_dev_user ? t.devBadge : t.profileTitle}</small>
            </span>
          </button>
          <button
            type="button"
            className="icon-button sidebar-logout"
            onClick={() => void handleLogout()}
            aria-label={t.logoutButton}
            title={t.logoutButton}
          >
            <LogOut size={16} />
          </button>
        </div>
      </aside>

      {sidebarOpen && (
        <button
          type="button"
          className="sidebar-mobile-backdrop"
          onClick={() => setSidebarOpen(false)}
          aria-label={t.close}
        />
      )}

      <header className="topbar">
        <div className="topbar-project">
          <button
            type="button"
            className="icon-button mobile-menu-button"
            onClick={() => setSidebarOpen((open) => !open)}
            aria-label={t.projectNavigation}
          >
            <Menu size={19} />
          </button>
          <div className="project-title-wrap">
            <input
              className="project-name-input"
              value={projectName}
              onChange={(event) => setProjectName(event.target.value)}
              aria-label={t.projectName}
              maxLength={80}
            />
            <span className={`save-indicator ${saveState}`} role="status">
              <span className="save-indicator-dot" />
              {saveState === "error"
                ? t.saveError
                : isDirty || saveState === "saving"
                  ? t.saving
                  : t.saved}
            </span>
          </div>
        </div>

        <nav className="workspace-tabs topbar-workspace-tabs" aria-label={t.workspaceNavigation}>
          <button
            type="button"
            className={`workspace-tab ${activeView === "split" ? "is-active" : ""}`}
            aria-pressed={activeView === "split"}
            onClick={() => setActiveView("split")}
            title={t.splitWorkspace}
          >
            <PanelsTopLeft size={15} />
            <span>{t.splitWorkspace}</span>
          </button>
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
          <button
            type="button"
            className={`workspace-tab ${activeView === "console" ? "is-active" : ""}`}
            aria-pressed={activeView === "console"}
            onClick={() => setActiveView("console")}
          >
            <Terminal size={15} />
            <span>{t.consoleTitle}</span>
          </button>
        </nav>

        <div className="topbar-controls">
          <label className="control-group template-control">
            <span>{t.templateLabel}</span>
            <span className="select-input-wrap">
              <select
                className="select-input"
                value={CODE_TEMPLATES.find((item) => item.code === code)?.id ?? ""}
                onChange={(event) => handleTemplateChange(event.target.value)}
                disabled={isRunning}
              >
                <option value="">{t.currentProject}</option>
                {CODE_TEMPLATES.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {lang === "th" ? tpl.labelTh : tpl.labelEn}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} aria-hidden="true" />
            </span>
          </label>
          <label className="control-group quality-control">
            <span>{t.qualityLabel}</span>
            <span className="select-input-wrap">
              <select
                className="select-input"
                value={quality}
                onChange={(event) => setQuality(event.target.value as QualityPreset)}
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
            className="icon-button console-toggle"
            onClick={() => setConsoleOpen((open) => !open)}
            aria-pressed={consoleOpen}
            aria-label={consoleOpen ? t.hideConsole : t.showConsole}
            title={consoleOpen ? t.hideConsole : t.showConsole}
          >
            <Terminal size={17} />
          </button>
          <StatusBadge
            status={status}
            lang={lang}
            queuePosition={queuePosition}
            elapsedSeconds={elapsedSeconds}
            progressPercent={progressPercent}
          />
          {!isRunning ? (
            <button type="button" className="btn btn-primary run-button" onClick={handleRun}>
              <Play size={15} fill="currentColor" />
              <span>{t.runButton}</span>
            </button>
          ) : (
            <button type="button" className="btn btn-danger run-button" onClick={handleStop}>
              <Square size={14} fill="currentColor" />
              <span>{t.stopButton}</span>
            </button>
          )}
          <button
            type="button"
            className="icon-button language-toggle"
            onClick={toggleLang}
            title="Switch Language / สลับภาษา"
            aria-label="Switch language"
          >
            <Languages size={16} />
            <span>{lang === "th" ? "TH" : "EN"}</span>
          </button>
          <button
            type="button"
            className="icon-button topbar-profile"
            onClick={() => setProfileOpen(true)}
            aria-label={t.openProfileHint}
            title={t.openProfileHint}
          >
            {user.picture ? (
              <img src={user.picture} alt="" className="user-avatar" referrerPolicy="no-referrer" />
            ) : (
              <UserRound size={17} />
            )}
          </button>
        </div>
      </header>

      <main className={`workspace workspace-${activeView}`} data-active-view={activeView}>
        <section className="panel editor-panel" hidden={activeView === "guide" || activeView === "settings"}>
          <div className="panel-header">
            <div className="panel-title">
              <Code2 size={16} className="accent-icon" />
              <span>{t.editorTitle}</span>
              <span className="panel-meta">{t.editorSubtitle}</span>
            </div>
            <div className="editor-panel-controls">
              <button
                type="button"
                className="icon-button font-size-control"
                onClick={() => setEditorPreferences((prefs) => ({ ...prefs, fontSize: Math.max(12, prefs.fontSize - 1) }))}
                disabled={editorPreferences.fontSize <= 12}
                aria-label={t.decreaseFontSize}
                title={t.decreaseFontSize}
              >−</button>
              <span className="font-size-label">{editorPreferences.fontSize}px</span>
              <button
                type="button"
                className="icon-button font-size-control"
                onClick={() => setEditorPreferences((prefs) => ({ ...prefs, fontSize: Math.min(22, prefs.fontSize + 1) }))}
                disabled={editorPreferences.fontSize >= 22}
                aria-label={t.increaseFontSize}
                title={t.increaseFontSize}
              >+</button>
              <button type="button" className="icon-button save-button" onClick={saveWorkspace} title={`${t.saveNow} (Ctrl+S)`} aria-label={t.saveNow}>
                <Save size={15} />
              </button>
            </div>
          </div>
          <div className="editor-body">
            <CodeEditor
              value={code}
              onChange={handleCodeChange}
              readOnly={isRunning}
              accentTheme={editorPreferences.accentTheme}
              fontSize={editorPreferences.fontSize}
              fontFamily={editorPreferences.fontFamily}
              wordWrap={editorPreferences.wordWrap}
              indentSize={editorPreferences.indentSize}
              isDirty={isDirty}
            />
          </div>
        </section>

        <div
          className={`right-column preview-workspace ${consoleOpen ? "" : "console-collapsed"}`}
          hidden={activeView === "guide" || activeView === "settings"}
        >
          <div className="preview-panel-wrap" hidden={activeView === "console"}>
            <VideoPreview
              videoUrl={videoUrl}
              sceneName={sceneName}
              status={status}
              errorMessage={errorMessage}
              lang={lang}
              onVideoBlobLoaded={handleVideoBlobLoaded}
            />
          </div>
          <div className="console-panel-wrap" hidden={!consoleOpen && activeView !== "console"}>
            <ConsolePanel
              logs={logs}
              errorMessage={errorMessage}
              lang={lang}
              status={status}
              onClear={() => {
                setLogs("");
                setErrorMessage(null);
                if (status === "failed") setStatus("ready");
              }}
            />
          </div>
        </div>

        <section className="panel full-page-panel" hidden={activeView !== "guide"}>
          <ManimGuidePage
            lang={lang}
            onClose={() => setActiveView("editor")}
            onUseCode={(nextCode) => {
              handleCodeChange(nextCode);
              setActiveView("editor");
            }}
          />
        </section>

        <section className="panel full-page-panel" hidden={activeView !== "settings"}>
          <SettingsPage
            lang={lang}
            value={editorPreferences}
            onChange={setEditorPreferences}
            onClose={() => setActiveView("editor")}
          />
        </section>
      </main>

      <nav className="mobile-workspace-nav" aria-label={t.workspaceNavigation}>
        <button type="button" className={activeView === "editor" || activeView === "split" ? "is-active" : ""} onClick={() => setActiveView("editor")}>
          <Code2 size={18} /><span>{t.editorWorkspace}</span>
        </button>
        <button type="button" className={activeView === "preview" ? "is-active" : ""} onClick={() => setActiveView("preview")}>
          <Film size={18} /><span>{t.previewWorkspace}</span>
        </button>
        <button type="button" className={activeView === "console" ? "is-active" : ""} onClick={() => setActiveView("console")}>
          <Terminal size={18} /><span>{t.consoleTitle}</span>
        </button>
      </nav>

      <ProfileHistoryDrawer
        open={profileOpen}
        user={user}
        lang={lang}
        history={history}
        onClose={() => setProfileOpen(false)}
        onLoadCode={(nextCode) => {
          handleCodeChange(nextCode);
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
          if (!window.confirm(t.confirmClearHistory)) return;
          void clearUserVideos(user.sub);
          setHistory(clearRenderHistory(user.sub));
        }}
      />
    </div>
  );
}

export default App;
