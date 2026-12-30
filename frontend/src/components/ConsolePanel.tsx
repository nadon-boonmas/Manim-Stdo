import { useEffect, useRef } from "react";
import { Terminal, Trash2 } from "lucide-react";

interface ConsolePanelProps {
  logs: string;
  errorMessage: string | null;
  onClear: () => void;
}

export function ConsolePanel({
  logs,
  errorMessage,
  onClear,
}: ConsolePanelProps) {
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
          <span>Console</span>
        </div>
        {(logs || errorMessage) && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClear}
            title="Clear console"
          >
            <Trash2 size={14} />
            <span>Clear</span>
          </button>
        )}
      </div>

      {errorMessage && (
        <div className="console-error-banner" role="alert">
          {errorMessage}
        </div>
      )}

      <pre ref={logBoxRef} className="console-output">
        {logs || "Console output will appear here when you run a render..."}
      </pre>
    </section>
  );
}
