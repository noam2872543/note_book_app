import type {
  ElementRow,
  FolderRow,
  NotebookRow,
  NotebookTagRow,
  PageRow,
  StrokeRow,
  TagRow,
} from "@/db/rows";
import type { SessionUser, SyncStatus } from "@/engine/types";
import type { ApiResponse } from "@/engine/types";

// ============================================================================
// Client-side API layer — unified { ok, data | error } envelope over fetch.
// ============================================================================

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      ...(init?.body && !(init.body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
      ...init?.headers,
    },
    credentials: "same-origin",
  });
  let payload: ApiResponse<T> | null = null;
  try {
    payload = (await res.json()) as ApiResponse<T>;
  } catch {
    // Non-JSON response
  }
  if (!res.ok || !payload || payload.ok !== true) {
    const message = payload && payload.ok === false ? payload.error : `שגיאת רשת (${res.status})`;
    throw new ApiError(message, res.status);
  }
  return payload.data;
}

// ---------- Auth ----------

export const authApi = {
  register: (email: string, password: string, displayName: string) =>
    apiFetch<{ user: SessionUser }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, displayName }),
    }),
  login: (email: string, password: string) =>
    apiFetch<{ user: SessionUser }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  logout: () => apiFetch<{ loggedOut: boolean }>("/api/auth/logout", { method: "POST" }),
  me: () => apiFetch<{ user: SessionUser }>("/api/auth/me"),
};

// ---------- Sync ----------

export interface SyncPushChange {
  table: string;
  op: "upsert" | "delete";
  recordId: string;
  row?: unknown;
}

export const syncApi = {
  push: (changes: SyncPushChange[]) =>
    apiFetch<{ applied: number; skipped: number; serverTime: string }>("/api/sync/push", {
      method: "POST",
      body: JSON.stringify({ changes }),
    }),
  pull: (since: string | null) =>
    apiFetch<SyncPullPayload>(`/api/sync/pull${since ? `?since=${encodeURIComponent(since)}` : ""}`),
};

export type NoOwner<T> = Omit<T, "ownerKey">;

export interface SyncPullPayload {
  serverTime: string;
  folders: NoOwner<FolderRow>[];
  notebooks: NoOwner<NotebookRow>[];
  pages: NoOwner<PageRow>[];
  strokes: NoOwner<StrokeRow>[];
  elements: NoOwner<ElementRow>[];
  tags: NoOwner<TagRow>[];
  notebookTags: NoOwner<NotebookTagRow>[];
}

// ---------- Search ----------

export interface SearchPayload {
  notebooks: Array<{
    id: string;
    title: string;
    coverConfigJson: string;
    pageCount: number;
    updatedAt: string;
  }>;
  folders: Array<{ id: string; name: string; color: string; icon: string }>;
  tags: Array<{ id: string; name: string; color: string }>;
  content: Array<{
    elementId: string;
    elementType: string;
    notebookId: string;
    notebookTitle: string;
    pageId: string;
    pageIndex: number;
    snippet: string;
  }>;
}

export const searchApi = {
  search: (q: string) =>
    apiFetch<SearchPayload>(`/api/search?q=${encodeURIComponent(q)}`),
};

// ---------- Assets ----------

export const assetsApi = {
  upload: async (file: Blob, filename: string) => {
    const form = new FormData();
    form.append("file", file, filename);
    return apiFetch<{ id: string; url: string; mime: string; size: number }>(
      "/api/assets/upload",
      { method: "POST", body: form }
    );
  },
};

export type { SyncStatus };
