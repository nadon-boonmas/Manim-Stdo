import type {
  CancelResponse,
  JobStatusResponse,
  RenderCreateResponse,
  RenderRequest,
} from "../types/render";

const RAW_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.trim() || "http://localhost:8000";

export const API_BASE_URL = RAW_BASE_URL.replace(/\/+$/, "");

export class ApiError extends Error {
  public readonly status: number;
  public readonly isNetworkError: boolean;

  constructor(message: string, status = 0, isNetworkError = false) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.isNetworkError = isNetworkError;
  }
}

async function requestJson<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const url = `${API_BASE_URL}${path}`;
  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError(
      `Unable to reach the render backend at ${API_BASE_URL}. Ensure the server is running and accessible.`,
      0,
      true
    );
  }

  let data: unknown = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const detail =
      typeof data === "object" && data !== null && "detail" in data
        ? String((data as { detail: unknown }).detail)
        : `Request failed with HTTP ${response.status}`;
    throw new ApiError(detail, response.status, false);
  }

  return data as T;
}

export async function createRenderJob(
  payload: RenderRequest
): Promise<RenderCreateResponse> {
  return requestJson<RenderCreateResponse>("/api/render", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getRenderStatus(
  jobId: string
): Promise<JobStatusResponse> {
  return requestJson<JobStatusResponse>(
    `/api/render/${encodeURIComponent(jobId)}`,
    { method: "GET" }
  );
}

export async function cancelRenderJob(jobId: string): Promise<CancelResponse> {
  return requestJson<CancelResponse>(
    `/api/render/${encodeURIComponent(jobId)}`,
    { method: "DELETE" }
  );
}

export function getVideoStreamUrl(jobId: string): string {
  return `${API_BASE_URL}/api/render/${encodeURIComponent(jobId)}/video`;
}
