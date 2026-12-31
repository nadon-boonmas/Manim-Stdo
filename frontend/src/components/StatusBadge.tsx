import {
  CheckCircle2,
  Clock,
  Loader2,
  Sparkles,
  XCircle,
} from "lucide-react";
import { TRANSLATIONS, type Language } from "../i18n/translations";
import type { UiStatus } from "../types/render";

interface StatusBadgeProps {
  status: UiStatus;
  lang: Language;
  queuePosition?: number;
  elapsedSeconds?: number | null;
}

export function StatusBadge({
  status,
  lang,
  queuePosition,
  elapsedSeconds,
}: StatusBadgeProps) {
  const t = TRANSLATIONS[lang];

  const statusMeta: Record<UiStatus, { label: string; className: string }> = {
    ready: { label: t.statusReady, className: "status-ready" },
    queued: { label: t.statusQueued, className: "status-queued" },
    rendering: { label: t.statusRendering, className: "status-rendering" },
    completed: { label: t.statusCompleted, className: "status-completed" },
    failed: { label: t.statusFailed, className: "status-failed" },
  };

  const meta = statusMeta[status];

  const renderIcon = () => {
    switch (status) {
      case "ready":
        return <Sparkles size={14} />;
      case "queued":
        return <Clock size={14} />;
      case "rendering":
        return <Loader2 size={14} className="spin" />;
      case "completed":
        return <CheckCircle2 size={14} />;
      case "failed":
        return <XCircle size={14} />;
    }
  };

  let extra = "";
  if (status === "queued" && queuePosition && queuePosition > 0) {
    extra = ` (#${queuePosition})`;
  } else if (
    (status === "rendering" || status === "completed") &&
    elapsedSeconds !== null &&
    elapsedSeconds !== undefined
  ) {
    extra = ` • ${elapsedSeconds.toFixed(1)}s`;
  }

  return (
    <span className={`status-badge ${meta.className}`} role="status">
      {renderIcon()}
      <span>
        {meta.label}
        {extra}
      </span>
    </span>
  );
}
