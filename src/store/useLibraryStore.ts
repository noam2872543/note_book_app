"use client";

import { create } from "zustand";
import type {
  CoverConfig,
  LibraryFilter,
  LibrarySort,
  LibraryViewKind,
  NotebookData,
  PageSizeKind,
  PaperType,
  PaperTint,
} from "@/engine/types";
import * as repo from "@/db/repository";
import { useAppStore } from "@/store/useAppStore";
import { toast } from "sonner";

export interface CoverDesignerState {
  open: boolean;
  /** null = create new notebook; otherwise edit this notebook's cover & defaults. */
  editingId: string | null;
}

interface LibraryStore {
  loaded: boolean;
  notebooks: NotebookData[];
  folders: repo.LibrarySnapshot["folders"];
  tags: repo.LibrarySnapshot["tags"];
  notebookTagIds: Record<string, string[]>;
  pageCounts: Record<string, number>;

  filter: LibraryFilter;
  folderId: string | null;
  tagId: string | null;
  sort: LibrarySort;
  view: LibraryViewKind;
  sidebarOpen: boolean;
  designer: CoverDesignerState;

  reload: () => Promise<void>;
  setFilter: (filter: LibraryFilter) => void;
  setFolder: (folderId: string | null) => void;
  setTag: (tagId: string | null) => void;
  setSort: (sort: LibrarySort) => void;
  setView: (view: LibraryViewKind) => void;
  setSidebarOpen: (open: boolean) => void;
  openDesigner: (editingId?: string) => void;
  closeDesigner: () => void;

  createFolder: (name: string, parentId: string | null) => Promise<void>;
  renameFolder: (id: string, name: string) => Promise<void>;
  deleteFolder: (id: string) => Promise<void>;

  toggleFavorite: (id: string) => Promise<void>;
  moveNotebook: (id: string, folderId: string | null) => Promise<void>;
  trashNotebook: (id: string) => Promise<void>;
  restoreNotebook: (id: string) => Promise<void>;
  deleteNotebookForever: (id: string) => Promise<void>;
  duplicateNotebook: (id: string) => Promise<void>;

  createTag: (name: string, color: string) => Promise<void>;
  deleteTag: (id: string) => Promise<void>;
  toggleNotebookTag: (notebookId: string, tagId: string, on: boolean) => Promise<void>;

  createNotebook: (input: {
    title: string;
    folderId: string | null;
    cover: CoverConfig;
    defaultPaperType: PaperType;
    defaultPaperTint: PaperTint;
    direction: "rtl" | "ltr";
    pageSize: PageSizeKind;
    pageWidth: number;
    pageHeight: number;
  }) => Promise<string | null>;
}

export const useLibraryStore = create<LibraryStore>((set, get) => ({
  loaded: false,
  notebooks: [],
  folders: [],
  tags: [],
  notebookTagIds: {},
  pageCounts: {},

  filter: "all",
  folderId: null,
  tagId: null,
  sort: "updated",
  view: "grid",
  sidebarOpen: false,
  designer: { open: false, editingId: null },

  reload: async () => {
    const snap = await repo.loadLibrary();
    set({ ...snap, loaded: true });
  },

  setFilter: (filter) => set({ filter, folderId: null, tagId: null }),
  setFolder: (folderId) => set({ folderId, filter: "all", tagId: null }),
  setTag: (tagId) => set({ tagId, filter: "all", folderId: null }),
  setSort: (sort) => set({ sort }),
  setView: (view) => set({ view }),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  openDesigner: (editingId) => set({ designer: { open: true, editingId: editingId ?? null } }),
  closeDesigner: () => set({ designer: { open: false, editingId: null } }),

  createFolder: async (name, parentId) => {
    if (!name.trim()) return;
    await repo.createFolder(name.trim(), parentId);
    await get().reload();
    toast.success("התיקייה נוצרה");
  },

  renameFolder: async (id, name) => {
    if (!name.trim()) return;
    await repo.updateFolder(id, { name: name.trim() });
    await get().reload();
  },

  deleteFolder: async (id) => {
    await repo.deleteFolder(id);
    if (get().folderId === id) set({ folderId: null });
    await get().reload();
    toast.success("התיקייה נמחקה", { description: "המחברות שבתוכה הועברו לספרייה הראשית" });
  },

  toggleFavorite: async (id) => {
    const nb = get().notebooks.find((n) => n.id === id);
    if (!nb) return;
    await repo.updateNotebook(id, { isFavorite: !nb.isFavorite, updatedAt: new Date().toISOString() });
    await get().reload();
  },

  moveNotebook: async (id, folderId) => {
    await repo.updateNotebook(id, { folderId, updatedAt: new Date().toISOString() });
    await get().reload();
    const folderName = folderId ? get().folders.find((f) => f.id === folderId)?.name : null;
    toast.success(folderName ? `המחברת הועברה לתיקייה "${folderName}"` : "המחברת הועברה לספרייה הראשית");
  },

  trashNotebook: async (id) => {
    await repo.updateNotebook(id, {
      isTrashed: true,
      trashedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    await get().reload();
    toast.success("המחברת הועברה לסל המחזור");
  },

  restoreNotebook: async (id) => {
    await repo.updateNotebook(id, { isTrashed: false, trashedAt: null, updatedAt: new Date().toISOString() });
    await get().reload();
    toast.success("המחברת שוחזרה");
  },

  deleteNotebookForever: async (id) => {
    await repo.deleteNotebookForever(id);
    await get().reload();
    toast.success("המחברת נמחקה לצמיתות");
  },

  duplicateNotebook: async (id) => {
    const copy = await repo.duplicateNotebook(id);
    await get().reload();
    if (copy) {
      toast.success("המחברת שוכפלה", { description: copy.title });
    }
  },

  createTag: async (name, color) => {
    if (!name.trim()) return;
    await repo.createTag(name.trim(), color);
    await get().reload();
    toast.success("התגית נוצרה");
  },

  deleteTag: async (id) => {
    await repo.deleteTag(id);
    if (get().tagId === id) set({ tagId: null });
    await get().reload();
    toast.success("התגית נמחקה");
  },

  toggleNotebookTag: async (notebookId, tagId, on) => {
    await repo.setNotebookTag(notebookId, tagId, on);
    await get().reload();
  },

  createNotebook: async (input) => {
    try {
      const { notebook, page } = await repo.createNotebook(input);
      await get().reload();
      useAppStore.getState().setCommandPaletteOpen(false);
      return notebook.id;
    } catch (err) {
      console.error("create notebook failed", err);
      toast.error("יצירת המחברת נכשלה");
      return null;
    }
  },
}));
