import {
  CheckCircle2,
  Clock,
  Loader2,
  Sparkles,
  XCircle,
} from "lucide-react";
import type { UiStatus } from "../types/render";

interface StatusBadgeProps {
  status: UiStatus;
  queuePosition?: number;
  elapsedSeconds?: number | null;
}

const STATUS_META: Record<
  UiStatus,
  { label: string; className: string }
> = {
  ready: { label: "Ready", className: "status-ready" },
  queued: { label: "Queued", className: "status-queued" },
  rendering: { label: "Rendering", className: "status-rendering" },
  completed: { label: "Completed", className: "status-completed" },
  failed: { label: "Failed", className: "status-failed" },
};

export function StatusBadge({
  status,
  queuePosition,
  elapsedSeconds,
}: StatusBadgeProps) {
  const meta = STATUS_META[status];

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
