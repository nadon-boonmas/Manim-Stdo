import type {
  AuthConfig,
  AuthSessionResponse,
  UserProfile,
} from "../types/auth";
import type {
  CancelResponse,
  JobStatusResponse,
  RenderCreateResponse,
  RenderRequest,
} from "../types/render";
import type {
  Project,
  ProjectAsset,
  ProjectFile,
} from "../types/project";

const RAW_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.trim() || "http://localhost:8000";

export const API_BASE_URL = RAW_BASE_URL.replace(/\/+$/, "");

const TOKEN_STORAGE_KEY = "manim_studio_auth_token";
const TOKEN_EXPIRES_KEY = "manim_studio_auth_expires_at";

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

export function saveClientToken(
  token: string,
  rememberMe: boolean,
  expiresAt: string
): void {
  clearClientToken();
  if (rememberMe) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
    localStorage.setItem(TOKEN_EXPIRES_KEY, expiresAt);
  } else {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    sessionStorage.setItem(TOKEN_EXPIRES_KEY, expiresAt);
  }
}

export function clearClientToken(): void {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(TOKEN_EXPIRES_KEY);
  sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  sessionStorage.removeItem(TOKEN_EXPIRES_KEY);
}

export function getClientToken(): string | null {
  const checkStorage = (storage: Storage): string | null => {
    const token = storage.getItem(TOKEN_STORAGE_KEY);
    const expiresAt = storage.getItem(TOKEN_EXPIRES_KEY);
    if (!token) return null;
    if (expiresAt) {
      const expMs = Date.parse(expiresAt);
      if (!Number.isNaN(expMs) && Date.now() > expMs) {
        storage.removeItem(TOKEN_STORAGE_KEY);
        storage.removeItem(TOKEN_EXPIRES_KEY);
        return null;
      }
    }
    return token;
  };

  return checkStorage(sessionStorage) || checkStorage(localStorage);
}

function buildAuthHeaders(extra?: HeadersInit): HeadersInit {
  const token = getClientToken();
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(extra ?? {}),
  };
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
      credentials: "include",
      headers: buildAuthHeaders({
        "Content-Type": "application/json",
        ...(options?.headers ?? {}),
      }),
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

export async function getAuthConfig(): Promise<AuthConfig> {
  return requestJson<AuthConfig>("/api/auth/config", { method: "GET" });
}

export async function loginWithGoogle(
  credential: string,
  rememberMe: boolean
): Promise<AuthSessionResponse> {
  const res = await requestJson<AuthSessionResponse>("/api/auth/google", {
    method: "POST",
    body: JSON.stringify({ credential, remember_me: rememberMe }),
  });
  saveClientToken(res.token, res.user.remember_me, res.user.expires_at);
  return res;
}

export async function loginWithDevBypass(
  rememberMe: boolean
): Promise<AuthSessionResponse> {
  const res = await requestJson<AuthSessionResponse>("/api/auth/dev-login", {
    method: "POST",
    body: JSON.stringify({ remember_me: rememberMe }),
  });
  saveClientToken(res.token, res.user.remember_me, res.user.expires_at);
  return res;
}

export async function getCurrentUser(): Promise<UserProfile> {
  return requestJson<UserProfile>("/api/auth/me", { method: "GET" });
}

export async function logout(): Promise<void> {
  try {
    await requestJson<{ status: string }>("/api/auth/logout", {
      method: "POST",
    });
  } finally {
    clearClientToken();
  }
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

export async function fetchAuthenticatedVideoBlob(
  videoUrl: string
): Promise<Blob> {
  const res = await fetch(videoUrl, {
    method: "GET",
    credentials: "include",
    headers: buildAuthHeaders(),
  });
  if (!res.ok) {
    throw new ApiError(`Video file unavailable (HTTP ${res.status})`, res.status);
  }
  return res.blob();
}

export async function listProjects(): Promise<Project[]> {
  return requestJson<Project[]>("/api/projects", { method: "GET" });
}

export async function createProject(
  name: string,
  description = ""
): Promise<Project> {
  return requestJson<Project>("/api/projects", {
    method: "POST",
    body: JSON.stringify({ name, description }),
  });
}

export async function updateProject(
  projectId: string,
  payload: { name?: string; description?: string; main_file?: string }
): Promise<Project> {
  return requestJson<Project>(`/api/projects/${encodeURIComponent(projectId)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function deleteProject(projectId: string): Promise<void> {
  await requestJson<{ status: string }>(
    `/api/projects/${encodeURIComponent(projectId)}`,
    { method: "DELETE" }
  );
}

export async function listProjectFiles(
  projectId: string
): Promise<ProjectFile[]> {
  return requestJson<ProjectFile[]>(
    `/api/projects/${encodeURIComponent(projectId)}/files`,
    { method: "GET" }
  );
}

export async function getProjectFile(
  projectId: string,
  path: string
): Promise<{ path: string; content: string; is_main: boolean }> {
  return requestJson(
    `/api/projects/${encodeURIComponent(projectId)}/files/content?path=${encodeURIComponent(path)}`,
    { method: "GET" }
  );
}

export async function writeProjectFile(
  projectId: string,
  path: string,
  content: string
): Promise<ProjectFile> {
  return requestJson<ProjectFile>(
    `/api/projects/${encodeURIComponent(projectId)}/files`,
    {
      method: "PUT",
      body: JSON.stringify({ path, content }),
    }
  );
}

export async function deleteProjectFile(
  projectId: string,
  path: string
): Promise<void> {
  await requestJson<{ status: string }>(
    `/api/projects/${encodeURIComponent(projectId)}/files?path=${encodeURIComponent(path)}`,
    { method: "DELETE" }
  );
}

export async function listProjectAssets(
  projectId: string
): Promise<ProjectAsset[]> {
  return requestJson<ProjectAsset[]>(
    `/api/projects/${encodeURIComponent(projectId)}/assets`,
    { method: "GET" }
  );
}

export async function uploadProjectAsset(
  projectId: string,
  file: File,
  folder = "other"
): Promise<ProjectAsset> {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch(
    `${API_BASE_URL}/api/projects/${encodeURIComponent(projectId)}/assets?folder=${encodeURIComponent(folder)}`,
    {
      method: "POST",
      credentials: "include",
      headers: buildAuthHeaders(),
      body: form,
    }
  );
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const detail =
      typeof data === "object" && data !== null && "detail" in data
        ? String((data as { detail: unknown }).detail)
        : `Asset upload failed (HTTP ${response.status})`;
    throw new ApiError(detail, response.status, false);
  }
  return data as ProjectAsset;
}

export async function deleteProjectAsset(
  projectId: string,
  path: string
): Promise<void> {
  await requestJson<{ status: string }>(
    `/api/projects/${encodeURIComponent(projectId)}/assets?path=${encodeURIComponent(path)}`,
    { method: "DELETE" }
  );
}

export async function listRenderHistory(
  projectId?: string
): Promise<JobStatusResponse[]> {
  const suffix = projectId
    ? `?project_id=${encodeURIComponent(projectId)}`
    : "";
  return requestJson<JobStatusResponse[]>(`/api/render/history${suffix}`, {
    method: "GET",
  });
}
