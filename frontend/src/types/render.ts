export type QualityPreset = "low" | "medium" | "high";
export type OutputFormat = "mp4";
export type UiStatus =
  | "ready"
  | "queued"
  | "preparing"
  | "running"
  | "rendering"
  | "completed"
  | "failed"
  | "cancelled";

export interface RenderRequest {
  code: string;
  quality: QualityPreset;
  output_format: OutputFormat;
  scene_name?: string;
  project_id?: string;
  main_file?: string;
}

export interface RenderCreateResponse {
  job_id: string;
  status: "queued" | "preparing" | "running" | "rendering" | "completed" | "failed" | "cancelled";
  scene_name: string;
  queue_position: number;
}

export interface JobStatusResponse {
  job_id: string;
  status: "queued" | "preparing" | "running" | "rendering" | "completed" | "failed" | "cancelled";
  scene_name: string;
  quality: QualityPreset;
  output_format: OutputFormat;
  queue_position: number;
  created_at: number;
  started_at: number | null;
  finished_at: number | null;
  expires_at: number | null;
  elapsed_seconds: number | null;
  progress_percent: number;
  logs: string;
  error: string | null;
  video_url: string | null;
}

export interface CancelResponse {
  job_id: string;
  status: string;
  message: string;
}
