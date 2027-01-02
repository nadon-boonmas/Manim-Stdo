import { useEffect, useMemo, useRef, useState } from "react";
import { Terminal, Trash2 } from "lucide-react";
import { TRANSLATIONS, type Language } from "../i18n/translations";
import type { UiStatus } from "../types/render";

interface ConsolePanelProps {
  logs: string;
  errorMessage: string | null;
  lang: Language;
  status: UiStatus;
  onClear: () => void;
}

type ConsoleFilter = "all" | "info" | "warning" | "error" | "render";

export function ConsolePanel({
  logs,
  errorMessage,
  lang,
  status,
  onClear,
}: ConsolePanelProps) {
  const t = TRANSLATIONS[lang];
  const logBoxRef = useRef<HTMLPreElement | null>(null);
  const [filter, setFilter] = useState<ConsoleFilter>("render");
  const [autoScroll, setAutoScroll] = useState(true);

  const visibleLogs = useMemo(() => {
    if (filter === "all" || filter === "render") return logs;
    const matcher: Record<Exclude<ConsoleFilter, "all" | "render">, RegExp> = {
      info: /\bINFO\b|info:/i,
      warning: /\bWARN(?:ING)?\b|warning:/i,
      error: /\bERROR\b|\bTRACEBACK\b|\bEXCEPTION\b|failed/i,
    };
    return logs
      .split("\n")
      .filter((line) => matcher[filter].test(line))
      .join("\n");
  }, [filter, logs]);

  useEffect(() => {
    const el = logBoxRef.current;
    if (el && autoScroll) {
      el.scrollTop = el.scrollHeight;
    }
  }, [logs, errorMessage, visibleLogs, autoScroll]);

  const filters: { id: ConsoleFilter; label: string }[] = [
    { id: "all", label: t.consoleAll },
    { id: "info", label: "INFO" },
    { id: "warning", label: "WARNING" },
    { id: "error", label: "ERROR" },
    { id: "render", label: t.consoleRenderLog },
  ];

  const statusText = {
    ready: t.statusReady,
    queued: t.statusQueued,
    preparing: t.statusRendering,
    running: t.statusRendering,
    rendering: t.statusRendering,
    completed: t.statusCompleted,
    failed: t.statusFailed,
    cancelled: t.statusCancelled,
  }[status];

  return (
    <section className="panel console-panel">
      <div className="panel-header">
        <div className="panel-title">
          <Terminal size={16} className="accent-icon" />
          <span>{t.consoleTitle}</span>
          <span className={`console-execution-status status-${status}`}>{statusText}</span>
        </div>
        {(logs || errorMessage) && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClear}
            title={t.clearConsole}
          >
            <Trash2 size={14} />
            <span>{t.clearConsole}</span>
          </button>
        )}
      </div>
      {(status === "queued" || status === "rendering") && (
        <div className="console-progress-track" role="progressbar" aria-label={statusText} />
      )}

      {errorMessage && (
        <div className="console-error-banner" role="alert">
          {errorMessage}
        </div>
      )}

      <div className="console-toolbar">
        <div className="console-filters" role="tablist" aria-label={t.consoleCategories}>
          {filters.map((item) => (
            <button
              type="button"
              key={item.id}
              role="tab"
              aria-selected={filter === item.id}
              className={filter === item.id ? "is-active" : ""}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <label className="console-autoscroll">
          <input
            type="checkbox"
            checked={autoScroll}
            onChange={(event) => setAutoScroll(event.target.checked)}
          />
          <span>{t.consoleAutoScroll}</span>
        </label>
      </div>

      <pre ref={logBoxRef} className="console-output" role="log" aria-live="polite">
        {filter === "error" && errorMessage
          ? [visibleLogs, errorMessage].filter(Boolean).join("\n")
          : visibleLogs || t.consolePlaceholder}
      </pre>
    </section>
  );
}
