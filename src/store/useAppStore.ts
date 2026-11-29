"use client";

import { create } from "zustand";
import type {
  ElementData,
  SessionUser,
  StrokeData,
  SyncStatus,
  ThemeMode,
} from "@/engine/types";
import { setMeta } from "@/db/localDb";

export type AppView = "auth" | "library" | "editor";

export interface JumpTarget {
  notebookId: string;
  pageId: string;
}

interface AppStore {
  booted: boolean;
  theme: ThemeMode;
  user: SessionUser | null;
  guestActive: boolean;
  view: AppView;
  openNotebookId: string | null;
  jumpTarget: JumpTarget | null;
  syncStatus: SyncStatus;
  commandPaletteOpen: boolean;
  helpOpen: boolean;
  aiSettingsOpen: boolean;
  clipboard: { strokes: StrokeData[]; elements: ElementData[] } | null;

  setBooted: (booted: boolean) => void;
  setTheme: (theme: ThemeMode, apply?: boolean) => void;
  toggleTheme: () => void;
  setUser: (user: SessionUser | null) => void;
  setGuestActive: (active: boolean) => void;
  enterGuest: () => Promise<void>;
  logout: () => Promise<void>;
  setView: (view: AppView) => void;
  openNotebook: (notebookId: string, pageId?: string) => void;
  closeNotebook: () => void;
  consumeJumpTarget: () => JumpTarget | null;
  setSyncStatus: (status: SyncStatus) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setHelpOpen: (open: boolean) => void;
  setAiSettingsOpen: (open: boolean) => void;
  setClipboard: (clipboard: AppStore["clipboard"]) => void;
}

export function currentOwnerKey(): string {
  const state = useAppStore.getState();
  return state.user ? state.user.id : "guest";
}

function applyThemeToDom(theme: ThemeMode) {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-theme", theme);
  document.documentElement.classList.toggle("dark", theme === "dark");
  try {
    localStorage.setItem("mv-theme", theme);
  } catch {
    // storage unavailable
  }
}

export const useAppStore = create<AppStore>((set, get) => ({
  booted: false,
  theme: "light",
  user: null,
  guestActive: false,
  view: "auth",
  openNotebookId: null,
  jumpTarget: null,
  syncStatus: "local",
  commandPaletteOpen: false,
  helpOpen: false,
  aiSettingsOpen: false,
  clipboard: null,

  setBooted: (booted) => set({ booted }),

  setTheme: (theme, apply = true) => {
    if (apply) applyThemeToDom(theme);
    set({ theme });
  },

  toggleTheme: () => {
    const next: ThemeMode = get().theme === "dark" ? "light" : "dark";
    applyThemeToDom(next);
    set({ theme: next });
  },

  setUser: (user) => set({ user }),

  setGuestActive: (guestActive) => set({ guestActive }),

  enterGuest: async () => {
    await setMeta("guestStarted", new Date().toISOString());
    const { ensureDemoContent } = await import("@/lib/seed");
    await ensureDemoContent("guest");
    set({ guestActive: true, view: "library" });
  },

  logout: async () => {
    const { authApi } = await import("@/services/api");
    try {
      await authApi.logout();
    } catch {
      // network hiccup — clear locally anyway
    }
    set({
      user: null,
      guestActive: false,
      view: "auth",
      openNotebookId: null,
      syncStatus: "local",
    });
  },

  setView: (view) => set({ view }),

  openNotebook: (notebookId, pageId) =>
    set({
      view: "editor",
      openNotebookId: notebookId,
      jumpTarget: pageId ? { notebookId, pageId } : get().jumpTarget,
    }),

  closeNotebook: () => set({ view: "library", openNotebookId: null, jumpTarget: null }),

  consumeJumpTarget: () => {
    const target = get().jumpTarget;
    if (target) set({ jumpTarget: null });
    return target;
  },

  setSyncStatus: (syncStatus) => set({ syncStatus }),

  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  setHelpOpen: (open) => set({ helpOpen: open }),
  setAiSettingsOpen: (open) => set({ aiSettingsOpen: open }),
  setClipboard: (clipboard) => set({ clipboard }),
}));
