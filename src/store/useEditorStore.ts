"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  BBox,
  ElementData,
  NotebookData,
  PageData,
  PenType,
  ShapeKind,
  StrokeData,
  ToolType,
  EraserMode,
  ElementContent,
} from "@/engine/types";
import * as repo from "@/db/repository";
import { useAppStore } from "@/store/useAppStore";
import { toast } from "sonner";
import {
  DEFAULT_HIGHLIGHTER_QUICK_COLORS,
  DEFAULT_PEN_QUICK_COLORS,
  normalizeHex,
} from "@/constants/colorPalettes";

// ============================================================================
// History — primitive ops (Command Pattern). Each op is data, so undo/redo
// is symmetric and persistence is explicit. Max 100 entries per page.
// ============================================================================

export type EditorOp =
  | { type: "stroke.put"; stroke: StrokeData }
  | { type: "stroke.del"; id: string }
  | { type: "element.put"; element: ElementData }
  | { type: "element.del"; id: string };

export interface HistoryEntry {
  pageId: string;
  ops: EditorOp[];
  undoOps: EditorOp[];
  label: string;
}

export interface PageContent {
  strokes: StrokeData[];
  elements: ElementData[];
}

export type ViewMode = "vertical" | "single" | "spread";

export interface LatexEditorState {
  open: boolean;
  editingId: string | null;
  initialLatex: string;
  /** Insert position when creating (world coords on a page). */
  target: { pageId: string; x: number; y: number } | null;
}

interface SelectionState {
  strokeIds: string[];
  elementIds: string[];
}

interface EditorStore {
  loading: boolean;
  loaded: boolean;
  notebook: NotebookData | null;
  pages: PageData[];
  content: Record<string, PageContent>;
  contentVersion: number;
  activePageId: string | null;

  undoStacks: Record<string, HistoryEntry[]>;
  redoStacks: Record<string, HistoryEntry[]>;

  // Tool state
  tool: ToolType;
  penType: PenType;
  color: string;
  strokeWidth: number;
  opacity: number;
  highlighterColor: string;
  eraserMode: EraserMode;
  eraserSize: number;
  shapeKind: ShapeKind;
  stylusOnly: boolean;

  // Pro Color Studio — per-tool quick palettes + recents/favorites (persisted)
  penQuickColors: string[];
  highlighterQuickColors: string[];
  recentColors: string[];
  favoriteColors: string[];
  /** Replace a quick-bar slot (by index) or rotate the newest color in. */
  assignQuickColor: (tool: "pen" | "highlighter", index: number | null, hex: string) => void;
  addRecentColor: (hex: string) => void;
  toggleFavoriteColor: (hex: string) => void;

  // View state
  viewMode: ViewMode;
  drawerOpen: boolean;
  focusMode: boolean;
  zoomDisplay: number;

  // Selection
  selection: SelectionState | null;
  selectionBox: BBox | null;
  transformSnapshot: {
    strokes: Array<{ id: string; points: number[][]; bbox: BBox }>;
    elements: Array<{ id: string; x: number; y: number; width: number; height: number; rotation: number }>;
  } | null;

  latexEditor: LatexEditorState;
  exportOpen: boolean;
  editingElementId: string | null;
  setEditingElementId: (id: string | null) => void;

  // --- lifecycle ---
  open: (notebookId: string) => Promise<void>;
  close: () => void;

  // --- navigation ---
  setActivePage: (pageId: string) => void;
  gotoPage: (index: number) => void;
  nextPage: () => void;
  prevPage: () => void;

  // --- history ---
  pushHistory: (entry: HistoryEntry) => void;
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;

  // --- strokes ---
  commitStroke: (stroke: StrokeData) => void;
  snapStrokeToShape: (original: StrokeData, snapped: StrokeData) => void;
  eraseStrokesBatch: (strokes: StrokeData[]) => void;
  eraseSplitBatch: (removals: string[], additions: StrokeData[]) => void;
  /** Atomic ConvertInkToTextCommand — removes the handwriting strokes and
   *  inserts the recognized text/latex elements in ONE undoable step. */
  convertInkToText: (strokeIds: string[], elements: ElementData[], mode: "replace" | "beside") => void;
  /** Generic page-level op application (BeautifyPageCommand): applies ops,
   *  optionally pushing a single atomic history entry for them. */
  applyPageOps: (pageId: string, ops: EditorOp[], history?: { undoOps: EditorOp[]; label: string }) => void;

  // --- elements ---
  createElement: (pageId: string, type: ElementData["type"], x: number, y: number, content: ElementContent) => ElementData;
  updateElementLive: (element: ElementData) => void;
  pushElementHistory: (before: ElementData, after: ElementData, label: string) => void;
  deleteElementsBatch: (ids: string[]) => void;

  // --- selection ---
  setSelection: (sel: SelectionState | null) => void;
  setSelectionBox: (box: BBox | null) => void;
  beginSelectionTransform: () => void;
  liveMoveSelection: (dx: number, dy: number) => void;
  liveScaleSelection: (cx: number, cy: number, sx: number, sy: number) => void;
  liveRotateSelection: (cx: number, cy: number, angleDelta: number) => void;
  endSelectionTransform: (label: string) => void;
  applyColorToSelection: (color: string) => void;
  duplicateSelection: () => void;
  deleteSelection: () => void;
  copySelection: () => void;
  cutSelection: () => void;
  pasteClipboard: (pageId: string, x: number, y: number) => void;

  // --- pages ---
  addPage: (opts?: { paperType?: PageData["paperType"]; paperTint?: PageData["paperTint"]; atIndex?: number }) => Promise<PageData | null>;
  duplicatePageAction: (pageId: string) => Promise<void>;
  deletePageAction: (pageId: string) => Promise<void>;
  reorderPagesAction: (pageIdsInOrder: string[]) => Promise<void>;
  updatePageConfig: (pageId: string, patch: Partial<PageData>) => Promise<void>;

  // --- tool / view setters ---
  setTool: (tool: ToolType) => void;
  setPenType: (pen: PenType) => void;
  setColor: (color: string) => void;
  setStrokeWidth: (width: number) => void;
  setOpacity: (opacity: number) => void;
  setHighlighterColor: (color: string) => void;
  setEraserMode: (mode: EraserMode) => void;
  setEraserSize: (size: number) => void;
  setShapeKind: (kind: ShapeKind) => void;
  setStylusOnly: (on: boolean) => void;
  setViewMode: (mode: ViewMode) => void;
  setDrawerOpen: (open: boolean) => void;
  setFocusMode: (on: boolean) => void;
  setZoomDisplay: (zoom: number) => void;
  setLatexEditor: (state: LatexEditorState) => void;
  setExportOpen: (open: boolean) => void;
}

// --------------------------------------------------------------------------
// Thumbnail + persistence plumbing (module-level so both store & engine use)
// --------------------------------------------------------------------------

type ThumbGenerator = (pageId: string) => void;
let thumbnailGenerator: ThumbGenerator | null = null;
export function setThumbnailGenerator(fn: ThumbGenerator | null) {
  thumbnailGenerator = fn;
}

const thumbTimers = new Map<string, ReturnType<typeof setTimeout>>();
export function scheduleThumbnail(pageId: string) {
  const existing = thumbTimers.get(pageId);
  if (existing) clearTimeout(existing);
  thumbTimers.set(
    pageId,
    setTimeout(() => {
      thumbTimers.delete(pageId);
      thumbnailGenerator?.(pageId);
    }, 900)
  );
}

let touchTimer: ReturnType<typeof setTimeout> | null = null;
function touchNotebookDebounced(notebookId: string) {
  if (touchTimer) clearTimeout(touchTimer);
  touchTimer = setTimeout(() => {
    touchTimer = null;
    void repo.touchNotebook(notebookId);
  }, 1200);
}

const elementSaveTimers = new Map<string, ReturnType<typeof setTimeout>>();
function scheduleElementSave(element: ElementData) {
  const existing = elementSaveTimers.get(element.id);
  if (existing) clearTimeout(existing);
  elementSaveTimers.set(
    element.id,
    setTimeout(() => {
      elementSaveTimers.delete(element.id);
      void repo.saveElement(element);
    }, 350)
  );
}

function flushElementSaves() {
  for (const timer of elementSaveTimers.values()) clearTimeout(timer);
  elementSaveTimers.clear();
}

export function nextZIndex(content: PageContent | undefined): number {
  if (!content) return 1;
  let max = 0;
  for (const s of content.strokes) max = Math.max(max, s.zIndex);
  for (const e of content.elements) max = Math.max(max, e.zIndex);
  return max + 1;
}

// --------------------------------------------------------------------------

export const useEditorStore = create<EditorStore>()(
  persist(
    (set, get) => {
  function applyOps(pageId: string, ops: EditorOp[], options?: { persist?: boolean }): void {
    const state = get();
    const content = state.content[pageId];
    if (!content) return;
    const strokesById = new Map(content.strokes.map((s) => [s.id, s]));
    const elementsById = new Map(content.elements.map((e) => [e.id, e]));
    const strokePuts: StrokeData[] = [];
    const strokeDels: string[] = [];
    const elementPuts: ElementData[] = [];
    const elementDels: string[] = [];

    for (const op of ops) {
      switch (op.type) {
        case "stroke.put":
          strokesById.set(op.stroke.id, op.stroke);
          strokePuts.push(op.stroke);
          break;
        case "stroke.del":
          strokesById.delete(op.id);
          strokeDels.push(op.id);
          break;
        case "element.put":
          elementsById.set(op.element.id, op.element);
          elementPuts.push(op.element);
          break;
        case "element.del":
          elementsById.delete(op.id);
          elementDels.push(op.id);
          break;
        default:
          break;
      }
    }

    const strokes = [...strokesById.values()].sort((a, b) => a.zIndex - b.zIndex);
    const elements = [...elementsById.values()].sort((a, b) => a.zIndex - b.zIndex);

    set({
      content: { ...state.content, [pageId]: { strokes, elements } },
      contentVersion: state.contentVersion + 1,
    });

    if (options?.persist !== false) {
      const nbId = get().notebook?.id;
      if (nbId) touchNotebookDebounced(nbId);
      if (strokePuts.length) void repo.saveStrokes(strokePuts);
      if (strokeDels.length) void repo.deleteStrokes(strokeDels);
      if (elementPuts.length) for (const el of elementPuts) scheduleElementSave(el);
      if (elementDels.length) void repo.deleteElements(elementDels);
      scheduleThumbnail(pageId);
    }
  }

  return {
    loading: false,
    loaded: false,
    notebook: null,
    pages: [],
    content: {},
    contentVersion: 0,
    activePageId: null,

    undoStacks: {},
    redoStacks: {},

    tool: "pen",
    penType: "ballpoint",
    color: "#1B221F",
    strokeWidth: 2.6,
    opacity: 1,
    highlighterColor: "#FFE066",
    eraserMode: "stroke",
    eraserSize: 14,
    shapeKind: "line",
    stylusOnly: false,

    penQuickColors: DEFAULT_PEN_QUICK_COLORS,
    highlighterQuickColors: DEFAULT_HIGHLIGHTER_QUICK_COLORS,
    recentColors: [],
    favoriteColors: [],

    assignQuickColor: (tool, index, hex) => {
      const key = tool === "pen" ? "penQuickColors" : "highlighterQuickColors";
      const normalized = normalizeHex(hex);
      const list = [...get()[key]];
      if (index !== null && index >= 0 && index < list.length) {
        list[index] = normalized;
      } else {
        // Rotate: newest color first, de-duplicated, capped at 6 slots.
        const rotated = [normalized, ...list.filter((c) => c !== normalized)].slice(0, 6);
        set({ [key]: rotated } as Partial<EditorStore>);
        return;
      }
      set({ [key]: list } as Partial<EditorStore>);
    },

    addRecentColor: (hex) => {
      const normalized = normalizeHex(hex);
      const next = [normalized, ...get().recentColors.filter((c) => c !== normalized)].slice(0, 8);
      set({ recentColors: next });
    },

    toggleFavoriteColor: (hex) => {
      const normalized = normalizeHex(hex);
      const favs = get().favoriteColors;
      if (favs.includes(normalized)) {
        set({ favoriteColors: favs.filter((c) => c !== normalized) });
      } else {
        set({ favoriteColors: [normalized, ...favs].slice(0, 12) });
      }
    },

    viewMode: "vertical",
    drawerOpen: false,
    focusMode: false,
    zoomDisplay: 1,

    selection: null,
    selectionBox: null,
    transformSnapshot: null,

    latexEditor: { open: false, editingId: null, initialLatex: "", target: null },
    exportOpen: false,
    editingElementId: null,

    setEditingElementId: (id) => set({ editingElementId: id }),

    // ------------------------------------------------------------- lifecycle
    open: async (notebookId) => {
      set({ loading: true, loaded: false, notebook: null, pages: [], content: {}, activePageId: null, selection: null, selectionBox: null, undoStacks: {}, redoStacks: {} });
      const data = await repo.loadNotebookContent(notebookId);
      if (!data) {
        set({ loading: false });
        toast.error("המחברת לא נמצאה");
        useAppStore.getState().closeNotebook();
        return;
      }
      const content: Record<string, PageContent> = {};
      for (const page of data.pages) {
        content[page.id] = {
          strokes: data.strokes[page.id] ?? [],
          elements: data.elements[page.id] ?? [],
        };
      }
      // Generate drawer thumbnails for all pages (debounced, staggered)
      for (const page of data.pages) {
        scheduleThumbnail(page.id);
      }
      const jump = useAppStore.getState().consumeJumpTarget();
      const activePageId = jump && content[jump.pageId] ? jump.pageId : data.pages[0]?.id ?? null;
      set({
        loading: false,
        loaded: true,
        notebook: data.notebook,
        pages: data.pages,
        content,
        activePageId,
      });
    },

    close: () => {
      flushElementSaves();
      set({
        loaded: false,
        notebook: null,
        pages: [],
        content: {},
        activePageId: null,
        selection: null,
        selectionBox: null,
        undoStacks: {},
        redoStacks: {},
        transformSnapshot: null,
        focusMode: false,
        drawerOpen: false,
        latexEditor: { open: false, editingId: null, initialLatex: "", target: null },
        editingElementId: null,
      });
    },

    // ------------------------------------------------------------ navigation
    setActivePage: (pageId) => {
      if (get().content[pageId]) set({ activePageId: pageId });
    },

    gotoPage: (index) => {
      const pages = get().pages;
      if (index < 0 || index >= pages.length) return;
      set({ activePageId: pages[index].id });
    },

    nextPage: () => get().gotoPage((get().activePageId ? get().pages.findIndex((p) => p.id === get().activePageId) : 0) + 1),
    prevPage: () => get().gotoPage((get().activePageId ? get().pages.findIndex((p) => p.id === get().activePageId) : 1) - 1),

    // --------------------------------------------------------------- history
    pushHistory: (entry) => {
      const undoStacks = { ...get().undoStacks };
      const stack = [...(undoStacks[entry.pageId] ?? [])];
      stack.push(entry);
      while (stack.length > 100) stack.shift();
      undoStacks[entry.pageId] = stack;
      set({ undoStacks, redoStacks: { ...get().redoStacks, [entry.pageId]: [] } });
    },

    undo: () => {
      const state = get();
      const pageId = state.activePageId;
      if (!pageId) return;
      const stack = state.undoStacks[pageId] ?? [];
      if (stack.length === 0) return;
      const entry = stack[stack.length - 1];
      applyOps(pageId, entry.undoOps);
      const undoStacks = { ...state.undoStacks, [pageId]: stack.slice(0, -1) };
      const redoStacks = { ...state.redoStacks, [pageId]: [...(state.redoStacks[pageId] ?? []), entry] };
      set({ undoStacks, redoStacks, selection: null, selectionBox: null });
    },

    redo: () => {
      const state = get();
      const pageId = state.activePageId;
      if (!pageId) return;
      const stack = state.redoStacks[pageId] ?? [];
      if (stack.length === 0) return;
      const entry = stack[stack.length - 1];
      applyOps(pageId, entry.ops);
      const redoStacks = { ...state.redoStacks, [pageId]: stack.slice(0, -1) };
      const undoStacks = { ...state.undoStacks, [pageId]: [...(state.undoStacks[pageId] ?? []), entry] };
      set({ undoStacks, redoStacks, selection: null, selectionBox: null });
    },

    canUndo: () => {
      const pageId = get().activePageId;
      return !!pageId && (get().undoStacks[pageId]?.length ?? 0) > 0;
    },
    canRedo: () => {
      const pageId = get().activePageId;
      return !!pageId && (get().redoStacks[pageId]?.length ?? 0) > 0;
    },

    // --------------------------------------------------------------- strokes
    commitStroke: (stroke) => {
      const pageId = stroke.pageId;
      applyOps(pageId, [{ type: "stroke.put", stroke }]);
      get().pushHistory({
        pageId,
        ops: [{ type: "stroke.put", stroke }],
        undoOps: [{ type: "stroke.del", id: stroke.id }],
        label: "ציור",
      });
    },

    snapStrokeToShape: (original, snapped) => {
      const pageId = original.pageId;
      applyOps(pageId, [
        { type: "stroke.del", id: original.id },
        { type: "stroke.put", stroke: snapped },
      ]);
      get().pushHistory({
        pageId,
        ops: [
          { type: "stroke.del", id: original.id },
          { type: "stroke.put", stroke: snapped },
        ],
        undoOps: [
          { type: "stroke.del", id: snapped.id },
          { type: "stroke.put", stroke: original },
        ],
        label: "צורה חכמה",
      });
    },

    eraseStrokesBatch: (strokes) => {
      if (strokes.length === 0) return;
      const pageId = strokes[0].pageId;
      const ops: EditorOp[] = strokes.map((s) => ({ type: "stroke.del" as const, id: s.id }));
      applyOps(pageId, ops);
      get().pushHistory({
        pageId,
        ops,
        undoOps: strokes.map((s) => ({ type: "stroke.put" as const, stroke: s })),
        label: "מחיקת קווים",
      });
    },

    eraseSplitBatch: (removals, additions) => {
      if (removals.length === 0 && additions.length === 0) return;
      const state = get();
      const pageId = state.activePageId;
      if (!pageId) return;
      const beforeStrokes: StrokeData[] = [];
      for (const id of removals) {
        const s = state.content[pageId]?.strokes.find((st) => st.id === id);
        if (s) beforeStrokes.push(s);
      }
      const ops: EditorOp[] = [
        ...removals.map((id) => ({ type: "stroke.del" as const, id })),
        ...additions.map((s) => ({ type: "stroke.put" as const, stroke: s })),
      ];
      applyOps(pageId, ops);
      get().pushHistory({
        pageId,
        ops,
        undoOps: [
          ...additions.map((s) => ({ type: "stroke.del" as const, id: s.id })),
          ...beforeStrokes.map((s) => ({ type: "stroke.put" as const, stroke: s })),
        ],
        label: "מחיקה חלקית",
      });
    },

    convertInkToText: (strokeIds, elements, mode) => {
      if (elements.length === 0) return;
      const pageId = elements[0].pageId;
      const state = get();
      const content = state.content[pageId];
      if (!content) return;
      const removedStrokes =
        mode === "replace" ? content.strokes.filter((s) => strokeIds.includes(s.id)) : [];
      // ONE history entry: stroke removals + element insertions together, so
      // a single Ctrl+Z restores the original handwriting instantly.
      const ops: EditorOp[] = [
        ...removedStrokes.map((s) => ({ type: "stroke.del" as const, id: s.id })),
        ...elements.map((el) => ({ type: "element.put" as const, element: el })),
      ];
      const undoOps: EditorOp[] = [
        ...elements.map((el) => ({ type: "element.del" as const, id: el.id })),
        ...removedStrokes.map((s) => ({ type: "stroke.put" as const, stroke: s })),
      ];
      applyOps(pageId, ops);
      get().pushHistory({ pageId, ops, undoOps, label: "המרה לטקסט (AI)" });
      set({ selection: null, selectionBox: null });
    },

    applyPageOps: (pageId, ops, history) => {
      if (ops.length === 0) return;
      applyOps(pageId, ops);
      if (history) {
        get().pushHistory({ pageId, ops, undoOps: history.undoOps, label: history.label });
      }
    },

    // -------------------------------------------------------------- elements
    createElement: (pageId, type, x, y, contentData) => {
      const state = get();
      const z = nextZIndex(state.content[pageId]);
      const now = new Date().toISOString();
      const defaults: Record<string, { width: number; height: number; content: ElementContent }> = {
        text: { width: 260, height: 64, content: { type: "text", html: "", fontSize: 18, color: "#1B221F", align: "start" } },
        image: { width: 260, height: 180, content: { type: "image", src: "", naturalWidth: 0, naturalHeight: 0 } },
        sticky: { width: 200, height: 200, content: { type: "sticky", text: "", color: "yellow" } },
        latex: { width: 260, height: 72, content: { type: "latex", latex: "x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}", color: "#1B221F" } },
      };
      const conf = defaults[type];
      const element: ElementData = {
        id: crypto.randomUUID(),
        pageId,
        type,
        x,
        y,
        width: conf.width,
        height: conf.height,
        rotation: 0,
        content: type === "text" && contentData?.type === "text" ? contentData : contentData ?? conf.content,
        plainTextIndex: "",
        zIndex: z,
        createdAt: now,
        updatedAt: now,
      };
      applyOps(pageId, [{ type: "element.put", element }]);
      get().pushHistory({
        pageId,
        ops: [{ type: "element.put", element }],
        undoOps: [{ type: "element.del", id: element.id }],
        label: "הוספת אלמנט",
      });
      return element;
    },

    updateElementLive: (element) => {
      const pageId = element.pageId;
      applyOps(pageId, [{ type: "element.put", element }], { persist: false });
      scheduleElementSave(element);
      scheduleThumbnail(pageId);
      const nbId = get().notebook?.id;
      if (nbId) touchNotebookDebounced(nbId);
    },

    pushElementHistory: (before, after, label) => {
      const pageId = after.pageId;
      get().pushHistory({
        pageId,
        ops: [{ type: "element.put", element: after }],
        undoOps: [{ type: "element.put", element: before }],
        label,
      });
    },

    deleteElementsBatch: (ids) => {
      const state = get();
      const pageId = state.activePageId;
      if (!pageId || ids.length === 0) return;
      const removed = (state.content[pageId]?.elements ?? []).filter((e) => ids.includes(e.id));
      if (removed.length === 0) return;
      const ops: EditorOp[] = ids.map((id) => ({ type: "element.del" as const, id }));
      applyOps(pageId, ops);
      get().pushHistory({
        pageId,
        ops,
        undoOps: removed.map((e) => ({ type: "element.put" as const, element: e })),
        label: "מחיקת אלמנט",
      });
      if (state.selection) {
        set({
          selection: null,
          selectionBox: null,
        });
      }
    },

    // ------------------------------------------------------------- selection
    setSelection: (sel) => {
      set({ selection: sel, selectionBox: null, transformSnapshot: null });
    },

    setSelectionBox: (box) => set({ selectionBox: box }),

    beginSelectionTransform: () => {
      const state = get();
      if (!state.selection) return;
      const pageId = state.activePageId;
      if (!pageId) return;
      const content = state.content[pageId];
      const strokes = (content?.strokes ?? [])
        .filter((s) => state.selection!.strokeIds.includes(s.id))
        .map((s) => ({ id: s.id, points: s.points.map((p) => [...p]), bbox: { ...s.bbox } }));
      const elements = (content?.elements ?? [])
        .filter((e) => state.selection!.elementIds.includes(e.id))
        .map((e) => ({ id: e.id, x: e.x, y: e.y, width: e.width, height: e.height, rotation: e.rotation }));
      set({ transformSnapshot: { strokes, elements } });
    },

    liveMoveSelection: (dx, dy) => {
      const state = get();
      if (!state.selection) return;
      const pageId = state.activePageId;
      const content = pageId ? state.content[pageId] : null;
      if (!pageId || !content) return;
      for (const s of content.strokes) {
        if (!state.selection.strokeIds.includes(s.id)) continue;
        for (const p of s.points) {
          p[0] += dx;
          p[1] += dy;
        }
        s.bbox.minX += dx;
        s.bbox.maxX += dx;
        s.bbox.minY += dy;
        s.bbox.maxY += dy;
        s.updatedAt = new Date().toISOString();
      }
      for (const e of content.elements) {
        if (!state.selection.elementIds.includes(e.id)) continue;
        e.x += dx;
        e.y += dy;
        e.updatedAt = new Date().toISOString();
      }
      if (state.selectionBox) {
        set({
          contentVersion: state.contentVersion + 1,
          selectionBox: {
            minX: state.selectionBox.minX + dx,
            minY: state.selectionBox.minY + dy,
            maxX: state.selectionBox.maxX + dx,
            maxY: state.selectionBox.maxY + dy,
          },
        });
      } else {
        set({ contentVersion: state.contentVersion + 1 });
      }
    },

    liveScaleSelection: (cx, cy, sx, sy) => {
      const state = get();
      if (!state.selection) return;
      const pageId = state.activePageId;
      const content = pageId ? state.content[pageId] : null;
      if (!pageId || !content) return;
      const scalePoint = (p: number[]) => {
        p[0] = cx + (p[0] - cx) * sx;
        p[1] = cy + (p[1] - cy) * sy;
      };
      for (const s of content.strokes) {
        if (!state.selection.strokeIds.includes(s.id)) continue;
        for (const p of s.points) scalePoint(p);
        s.bbox.minX = cx + (s.bbox.minX - cx) * sx;
        s.bbox.maxX = cx + (s.bbox.maxX - cx) * sx;
        s.bbox.minY = cy + (s.bbox.minY - cy) * sy;
        s.bbox.maxY = cy + (s.bbox.maxY - cy) * sy;
        s.updatedAt = new Date().toISOString();
      }
      for (const e of content.elements) {
        if (!state.selection.elementIds.includes(e.id)) continue;
        e.x = cx + (e.x - cx) * sx;
        e.y = cy + (e.y - cy) * sy;
        e.width = Math.max(12, e.width * sx);
        e.height = Math.max(12, e.height * sy);
        if (e.content.type === "text") {
          e.content.fontSize = Math.max(8, Math.min(96, e.content.fontSize * Math.sqrt(Math.abs(sx * sy))));
        }
        e.updatedAt = new Date().toISOString();
      }
      if (state.selectionBox) {
        const b = state.selectionBox;
        set({
          contentVersion: state.contentVersion + 1,
          selectionBox: {
            minX: cx + (b.minX - cx) * sx,
            minY: cy + (b.minY - cy) * sy,
            maxX: cx + (b.maxX - cx) * sx,
            maxY: cy + (b.maxY - cy) * sy,
          },
        });
      } else {
        set({ contentVersion: state.contentVersion + 1 });
      }
    },

    liveRotateSelection: (cx, cy, angleDelta) => {
      const state = get();
      if (!state.selection) return;
      const pageId = state.activePageId;
      const content = pageId ? state.content[pageId] : null;
      if (!pageId || !content) return;
      const cos = Math.cos(angleDelta);
      const sin = Math.sin(angleDelta);
      const rotate = (px: number, py: number): [number, number] => {
        const dx = px - cx;
        const dy = py - cy;
        return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
      };
      for (const s of content.strokes) {
        if (!state.selection.strokeIds.includes(s.id)) continue;
        for (const p of s.points) {
          const [nx, ny] = rotate(p[0], p[1]);
          p[0] = nx;
          p[1] = ny;
        }
        const c1 = rotate(s.bbox.minX, s.bbox.minY);
        const c2 = rotate(s.bbox.maxX, s.bbox.maxY);
        s.bbox = {
          minX: Math.min(c1[0], c2[0]),
          minY: Math.min(c1[1], c2[1]),
          maxX: Math.max(c1[0], c2[0]),
          maxY: Math.max(c1[1], c2[1]),
        };
        s.updatedAt = new Date().toISOString();
      }
      for (const e of content.elements) {
        if (!state.selection.elementIds.includes(e.id)) continue;
        const [nx, ny] = rotate(e.x + e.width / 2, e.y + e.height / 2);
        e.x = nx - e.width / 2;
        e.y = ny - e.height / 2;
        e.rotation = (e.rotation + (angleDelta * 180) / Math.PI + 360) % 360;
        e.updatedAt = new Date().toISOString();
      }
      set({ contentVersion: state.contentVersion + 1 });
    },

    endSelectionTransform: (label) => {
      const state = get();
      if (!state.selection || !state.transformSnapshot) {
        set({ transformSnapshot: null });
        return;
      }
      const pageId = state.activePageId;
      const content = pageId ? state.content[pageId] : null;
      if (!pageId || !content) {
        set({ transformSnapshot: null });
        return;
      }
      const before = state.transformSnapshot;
      const undoOps: EditorOp[] = [];
      const ops: EditorOp[] = [];

      for (const snap of before.strokes) {
        const current = content.strokes.find((s) => s.id === snap.id);
        if (!current) continue;
        undoOps.push({
          type: "stroke.put",
          stroke: { ...current, points: snap.points, bbox: snap.bbox, updatedAt: current.updatedAt },
        });
        ops.push({ type: "stroke.put", stroke: current });
      }
      for (const snap of before.elements) {
        const current = content.elements.find((e) => e.id === snap.id);
        if (!current) continue;
        undoOps.push({
          type: "element.put",
          element: { ...current, x: snap.x, y: snap.y, width: snap.width, height: snap.height, rotation: snap.rotation, updatedAt: current.updatedAt },
        });
        ops.push({ type: "element.put", element: current });
      }

      // Persist final states
      const nbId = state.notebook?.id;
      if (nbId) touchNotebookDebounced(nbId);
      const changedStrokes = ops
        .map((op) => (op.type === "stroke.put" ? op.stroke : null))
        .filter((s): s is StrokeData => !!s);
      if (changedStrokes.length) void repo.saveStrokes(changedStrokes);
      for (const op of ops) {
        if (op.type === "element.put") void repo.saveElement(op.element);
      }
      scheduleThumbnail(pageId);

      if (undoOps.length > 0) {
        get().pushHistory({ pageId, ops, undoOps, label });
      }
      set({ transformSnapshot: null });
    },

    applyColorToSelection: (color) => {
      const state = get();
      if (!state.selection) return;
      const pageId = state.activePageId;
      const content = pageId ? state.content[pageId] : null;
      if (!pageId || !content) return;
      const ops: EditorOp[] = [];
      const undoOps: EditorOp[] = [];
      for (const s of content.strokes) {
        if (!state.selection.strokeIds.includes(s.id)) continue;
        undoOps.push({ type: "stroke.put", stroke: { ...s } });
        s.color = color;
        s.updatedAt = new Date().toISOString();
        ops.push({ type: "stroke.put", stroke: { ...s } });
      }
      for (const e of content.elements) {
        if (!state.selection.elementIds.includes(e.id)) continue;
        undoOps.push({ type: "element.put", element: { ...e } });
        if (e.content.type === "text" || e.content.type === "sticky" || e.content.type === "latex") {
          e.content.color = color;
        }
        e.updatedAt = new Date().toISOString();
        ops.push({ type: "element.put", element: { ...e } });
      }
      applyOps(pageId, ops);
      get().pushHistory({ pageId, ops, undoOps, label: "שינוי צבע" });
    },

    duplicateSelection: () => {
      const state = get();
      if (!state.selection) return;
      const pageId = state.activePageId;
      const content = pageId ? state.content[pageId] : null;
      if (!pageId || !content) return;
      const now = new Date().toISOString();
      const newStrokeIds: string[] = [];
      const newElementIds: string[] = [];
      const ops: EditorOp[] = [];
      for (const s of content.strokes) {
        if (!state.selection.strokeIds.includes(s.id)) continue;
        const copy: StrokeData = { ...s, id: crypto.randomUUID(), points: s.points.map((p) => [p[0] + 16, p[1] + 16, p[2]]), createdAt: now, updatedAt: now };
        newStrokeIds.push(copy.id);
        ops.push({ type: "stroke.put", stroke: copy });
      }
      for (const e of content.elements) {
        if (!state.selection.elementIds.includes(e.id)) continue;
        const copy: ElementData = { ...e, id: crypto.randomUUID(), x: e.x + 16, y: e.y + 16, createdAt: now, updatedAt: now };
        newElementIds.push(copy.id);
        ops.push({ type: "element.put", element: copy });
      }
      if (ops.length === 0) return;
      applyOps(pageId, ops);
      get().pushHistory({
        pageId,
        ops,
        undoOps: [
          ...newStrokeIds.map((id) => ({ type: "stroke.del" as const, id })),
          ...newElementIds.map((id) => ({ type: "element.del" as const, id })),
        ],
        label: "שכפול",
      });
      set({ selection: { strokeIds: newStrokeIds, elementIds: newElementIds } });
    },

    deleteSelection: () => {
      const state = get();
      if (!state.selection) return;
      const pageId = state.activePageId;
      const content = pageId ? state.content[pageId] : null;
      if (!pageId || !content) return;
      const removedStrokes = content.strokes.filter((s) => state.selection!.strokeIds.includes(s.id));
      const removedElements = content.elements.filter((e) => state.selection!.elementIds.includes(e.id));
      const ops: EditorOp[] = [
        ...removedStrokes.map((s) => ({ type: "stroke.del" as const, id: s.id })),
        ...removedElements.map((e) => ({ type: "element.del" as const, id: e.id })),
      ];
      if (ops.length === 0) return;
      applyOps(pageId, ops);
      get().pushHistory({
        pageId,
        ops,
        undoOps: [
          ...removedStrokes.map((s) => ({ type: "stroke.put" as const, stroke: s })),
          ...removedElements.map((e) => ({ type: "element.put" as const, element: e })),
        ],
        label: "מחיקת בחירה",
      });
      set({ selection: null, selectionBox: null });
    },

    copySelection: () => {
      const state = get();
      if (!state.selection) return;
      const pageId = state.activePageId;
      const content = pageId ? state.content[pageId] : null;
      if (!pageId || !content) return;
      const strokes = content.strokes.filter((s) => state.selection!.strokeIds.includes(s.id));
      const elements = content.elements.filter((e) => state.selection!.elementIds.includes(e.id));
      if (strokes.length === 0 && elements.length === 0) return;
      useAppStore.getState().setClipboard({
        strokes: strokes.map((s) => structuredClone(s)),
        elements: elements.map((e) => structuredClone(e)),
      });
      toast.success("הבחירה הועתקה");
    },

    cutSelection: () => {
      get().copySelection();
      get().deleteSelection();
    },

    pasteClipboard: (pageId, x, y) => {
      const clipboard = useAppStore.getState().clipboard;
      if (!clipboard || (clipboard.strokes.length === 0 && clipboard.elements.length === 0)) return;
      const content = get().content[pageId];
      if (!content) return;
      // Paste centered on (x, y)
      let minX = Infinity;
      let minY = Infinity;
      for (const s of clipboard.strokes) {
        for (const p of s.points) {
          if (p[0] < minX) minX = p[0];
          if (p[1] < minY) minY = p[1];
        }
      }
      for (const e of clipboard.elements) {
        if (e.x < minX) minX = e.x;
        if (e.y < minY) minY = e.y;
      }
      const dx = x - (Number.isFinite(minX) ? minX : x);
      const dy = y - (Number.isFinite(minY) ? minY : y);
      const now = new Date().toISOString();
      const ops: EditorOp[] = [];
      const newStrokeIds: string[] = [];
      const newElementIds: string[] = [];
      for (const s of clipboard.strokes) {
        const copy: StrokeData = {
          ...structuredClone(s),
          id: crypto.randomUUID(),
          pageId,
          points: s.points.map((p) => [p[0] + dx, p[1] + dy, p[2]]),
          createdAt: now,
          updatedAt: now,
        };
        newStrokeIds.push(copy.id);
        ops.push({ type: "stroke.put", stroke: copy });
      }
      for (const e of clipboard.elements) {
        const copy: ElementData = {
          ...structuredClone(e),
          id: crypto.randomUUID(),
          pageId,
          x: e.x + dx,
          y: e.y + dy,
          createdAt: now,
          updatedAt: now,
        };
        newElementIds.push(copy.id);
        ops.push({ type: "element.put", element: copy });
      }
      applyOps(pageId, ops);
      get().pushHistory({
        pageId,
        ops,
        undoOps: [
          ...newStrokeIds.map((id) => ({ type: "stroke.del" as const, id })),
          ...newElementIds.map((id) => ({ type: "element.del" as const, id })),
        ],
        label: "הדבקה",
      });
      toast.success("הודבק לעמוד");
    },

    // ----------------------------------------------------------------- pages
    addPage: async (opts) => {
      const nb = get().notebook;
      if (!nb) return null;
      const created = await repo.addPages(nb.id, [
        { paperType: opts?.paperType ?? nb.defaultPaperType, paperTint: opts?.paperTint ?? nb.defaultPaperTint },
      ], opts?.atIndex);
      if (created.length === 0) return null;
      const page = created[0];
      const content = { ...get().content, [page.id]: { strokes: [], elements: [] } };
      const pages = [...get().pages];
      pages.splice(page.pageIndex, 0, page);
      set({
        pages,
        content,
        activePageId: page.id,
        contentVersion: get().contentVersion + 1,
      });
      return page;
    },

    duplicatePageAction: async (pageId) => {
      const nb = get().notebook;
      if (!nb) return;
      const copy = await repo.duplicatePage(pageId);
      if (!copy) return;
      await get().open(nb.id);
      set({ activePageId: copy.id });
      toast.success("העמוד שוכפל");
    },

    deletePageAction: async (pageId) => {
      const nb = get().notebook;
      if (!nb) return;
      await repo.deletePage(pageId);
      await get().open(nb.id);
      toast.success("העמוד נמחק");
    },

    reorderPagesAction: async (pageIdsInOrder) => {
      const nb = get().notebook;
      if (!nb) return;
      await repo.reorderPages(nb.id, pageIdsInOrder);
      await get().open(nb.id);
    },

    updatePageConfig: async (pageId, patch) => {
      await repo.updatePage(pageId, patch);
      const pages = get().pages.map((p) => (p.id === pageId ? { ...p, ...patch } : p));
      set({ pages, contentVersion: get().contentVersion + 1 });
      const nb = get().notebook;
      if (nb) touchNotebookDebounced(nb.id);
    },

    // ---------------------------------------------------------- setters
    setTool: (tool) => set({ tool, selection: tool === "lasso" ? get().selection : null }),
    setPenType: (penType) => set({ penType, tool: "pen" }),
    setColor: (color) => set({ color }),
    setStrokeWidth: (strokeWidth) => set({ strokeWidth }),
    setOpacity: (opacity) => set({ opacity }),
    setHighlighterColor: (highlighterColor) => set({ highlighterColor }),
    setEraserMode: (eraserMode) => set({ eraserMode }),
    setEraserSize: (eraserSize) => set({ eraserSize }),
    setShapeKind: (shapeKind) => set({ shapeKind, tool: "shapes" }),
    setStylusOnly: (stylusOnly) => set({ stylusOnly }),
    setViewMode: (viewMode) => set({ viewMode }),
    setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
    setFocusMode: (focusMode) => set({ focusMode }),
    setZoomDisplay: (zoomDisplay) => set({ zoomDisplay }),
    setLatexEditor: (latexEditor) => set({ latexEditor }),
    setExportOpen: (exportOpen) => set({ exportOpen }),
  };
},
    {
      name: "mv-color-studio",
      partialize: (s) => ({
        penQuickColors: s.penQuickColors,
        highlighterQuickColors: s.highlighterQuickColors,
        recentColors: s.recentColors,
        favoriteColors: s.favoriteColors,
      }),
    }
  )
);
