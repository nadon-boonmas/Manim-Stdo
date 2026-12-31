import type { QualityPreset } from "./render";

export type HistoryStatus = "completed" | "failed" | "cancelled" | "rendering";

export interface RenderHistoryItem {
  id: string;
  sceneName: string;
  code: string;
  quality: QualityPreset;
  status: HistoryStatus;
  elapsedSeconds: number | null;
  errorMessage?: string | null;
  createdAt: string;
  expiresAt: string;
}
