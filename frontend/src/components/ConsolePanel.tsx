import { useEffect, useRef } from "react";
import { Terminal, Trash2 } from "lucide-react";
import { TRANSLATIONS, type Language } from "../i18n/translations";

interface ConsolePanelProps {
  logs: string;
  errorMessage: string | null;
  lang: Language;
  onClear: () => void;
}

export function ConsolePanel({
  logs,
  errorMessage,
  lang,
  onClear,
}: ConsolePanelProps) {
  const t = TRANSLATIONS[lang];
  const logBoxRef = useRef<HTMLPreElement | null>(null);

  useEffect(() => {
    const el = logBoxRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [logs, errorMessage]);

  return (
    <section className="panel console-panel">
      <div className="panel-header">
        <div className="panel-title">
          <Terminal size={16} className="accent-icon" />
          <span>{t.consoleTitle}</span>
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

      {errorMessage && (
        <div className="console-error-banner" role="alert">
          {errorMessage}
        </div>
      )}

      <pre ref={logBoxRef} className="console-output">
        {logs || t.consolePlaceholder}
      </pre>
    </section>
  );
}
