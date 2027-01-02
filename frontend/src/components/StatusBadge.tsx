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
  progressPercent?: number;
}

export function StatusBadge({
  status,
  lang,
  queuePosition,
  elapsedSeconds,
  progressPercent = 0,
}: StatusBadgeProps) {
  const t = TRANSLATIONS[lang];

  const statusMeta: Record<UiStatus, { label: string; className: string }> = {
    ready: { label: t.statusReady, className: "status-ready" },
    queued: { label: t.statusQueued, className: "status-queued" },
    preparing: { label: t.statusRendering, className: "status-rendering" },
    running: { label: t.statusRendering, className: "status-rendering" },
    rendering: { label: t.statusRendering, className: "status-rendering" },
    completed: { label: t.statusCompleted, className: "status-completed" },
    failed: { label: t.statusFailed, className: "status-failed" },
    cancelled: { label: t.statusCancelled, className: "status-failed" },
  };

  const meta = statusMeta[status];

  const renderIcon = () => {
    switch (status) {
      case "ready":
        return <Sparkles size={14} />;
      case "queued":
        return <Clock size={14} />;
      case "preparing":
      case "running":
      case "rendering":
        return <Loader2 size={14} className="spin" />;
      case "completed":
        return <CheckCircle2 size={14} />;
      case "failed":
        return <XCircle size={14} />;
      case "cancelled":
        return <XCircle size={14} />;
    }
  };

  let extra = "";
  if (status === "queued" && queuePosition && queuePosition > 0) {
    extra = ` (#${queuePosition})`;
  } else if (status === "rendering" || status === "preparing" || status === "running") {
    extra = ` • ${progressPercent}%${
      elapsedSeconds !== null && elapsedSeconds !== undefined
        ? ` • ${elapsedSeconds.toFixed(1)}s`
        : ""
    }`;
  } else if (
    status === "completed" &&
    elapsedSeconds !== null &&
    elapsedSeconds !== undefined
  ) {
    extra = ` • ${elapsedSeconds.toFixed(1)}s`;
  }

  return (
    <span
      className={`status-badge ${meta.className}`}
      role="status"
      title={
        status === "rendering"
          ? `${t.renderProgressLabel}: ${progressPercent}%`
          : undefined
      }
    >
      {renderIcon()}
      <span>
        {meta.label}
        {extra}
      </span>
    </span>
  );
}
