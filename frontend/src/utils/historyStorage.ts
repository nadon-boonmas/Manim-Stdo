import type { RenderHistoryItem } from "../types/history";

const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;
const MAX_HISTORY_ITEMS = 50;

function getStorageKey(userSub: string): string {
  return `manim_studio_history_${userSub}`;
}

export function loadRenderHistory(userSub: string): RenderHistoryItem[] {
  if (!userSub) return [];
  try {
    const raw = localStorage.getItem(getStorageKey(userSub));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RenderHistoryItem[];
    if (!Array.isArray(parsed)) return [];

    const now = Date.now();
    const valid = parsed.filter((item) => {
      const exp = Date.parse(item.expiresAt);
      return !Number.isNaN(exp) && exp > now;
    });

    if (valid.length !== parsed.length) {
      localStorage.setItem(getStorageKey(userSub), JSON.stringify(valid));
    }

    return valid;
  } catch {
    return [];
  }
}

export function upsertRenderHistoryItem(
  userSub: string,
  entry: Omit<RenderHistoryItem, "createdAt" | "expiresAt"> & {
    createdAt?: string;
    expiresAt?: string;
  }
): RenderHistoryItem[] {
  if (!userSub) return [];
  const current = loadRenderHistory(userSub);
  const existingIdx = current.findIndex((item) => item.id === entry.id);

  const now = new Date();
  const createdAt =
    existingIdx >= 0
      ? current[existingIdx].createdAt
      : entry.createdAt || now.toISOString();
  const expiresAt =
    entry.expiresAt ||
    new Date(Date.parse(createdAt) + THREE_DAYS_MS).toISOString();

  const updatedItem: RenderHistoryItem = {
    ...entry,
    createdAt,
    expiresAt,
  };

  let next: RenderHistoryItem[];
  if (existingIdx >= 0) {
    next = [...current];
    next[existingIdx] = updatedItem;
  } else {
    next = [updatedItem, ...current].slice(0, MAX_HISTORY_ITEMS);
  }

  try {
    localStorage.setItem(getStorageKey(userSub), JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }

  return next;
}

export function removeRenderHistoryItem(
  userSub: string,
  id: string
): RenderHistoryItem[] {
  const current = loadRenderHistory(userSub);
  const next = current.filter((item) => item.id !== id);
  try {
    localStorage.setItem(getStorageKey(userSub), JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function clearRenderHistory(userSub: string): RenderHistoryItem[] {
  if (!userSub) return [];
  try {
    localStorage.removeItem(getStorageKey(userSub));
  } catch {
    // Ignore storage errors
  }
  return [];
}
