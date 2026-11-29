"use client";

import { create } from "zustand";
import type { BBox, ElementData, StrokeData } from "@/engine/types";
import { rasterizeStrokesForAI } from "@/engine/inkSnapshot";
import { useEditorStore, nextZIndex } from "@/store/useEditorStore";
import { useAppStore } from "@/store/useAppStore";
import { AiNotConfiguredError, requestOcr, type OcrBlock } from "@/services/aiClient";
import { toast } from "sonner";

// ============================================================================
// AI Handwriting OCR flow — a small dedicated store driving the scan overlay,
// the floating result card and the atomic ConvertInkToText undo command.
// ============================================================================

export type OcrStatus = "idle" | "scanning" | "result";

interface OcrFlowState {
  status: OcrStatus;
  pageId: string | null;
  /** Snapshot crop bounds in page coordinates (padding included). */
  bounds: BBox | null;
  strokeIds: string[];
  blocks: OcrBlock[];
  /** User-editable content per block (kept in sync with the card). */
  editable: string[];

  start: (scope: { pageId: string; strokeIds: string[] }) => Promise<void>;
  setBlockContent: (index: number, value: string) => void;
  cancel: () => void;
  applyReplace: () => void;
  applyInsertBeside: () => void;
  copyAll: () => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Builds the text / latex elements for the recognized blocks, positioned at
 *  the exact coordinates of the original handwriting (relativeBbox mapped
 *  through the snapshot bounds). */
function buildElements(
  pageId: string,
  bounds: BBox,
  blocks: OcrBlock[],
  editable: string[],
  strokeIds: string[],
  mode: "replace" | "beside"
): ElementData[] {
  const state = useEditorStore.getState();
  const content = state.content[pageId];
  if (!content) return [];
  const sourceStrokes = content.strokes.filter((s: StrokeData) => strokeIds.includes(s.id));
  const inkColor = sourceStrokes[0]?.color ?? "#1B221F";
  const page = state.pages.find((p) => p.id === pageId);
  const pageWidth = page?.width ?? 794;
  const boundsW = Math.max(1, bounds.maxX - bounds.minX);
  const boundsH = Math.max(1, bounds.maxY - bounds.minY);
  const now = new Date().toISOString();
  let z = nextZIndex(content);

  return blocks.map((b, i) => {
    const text = (editable[i] ?? b.content).trim();
    if (!text) return null;
    const x0 = bounds.minX + b.relativeBbox.x * boundsW;
    const y0 = bounds.minY + b.relativeBbox.y * boundsH;
    const w0 = Math.max(130, Math.min(pageWidth - 40, b.relativeBbox.w * boundsW));
    const h0 = Math.max(30, b.relativeBbox.h * boundsH);
    let x = x0;
    let y = y0;
    if (mode === "beside") {
      // Prefer the free space to the side; fall back to below the ink.
      if (x0 + w0 + 18 + w0 <= pageWidth - 16) {
        x = x0 + w0 + 18;
      } else {
        x = x0;
        y = y0 + h0 + 14;
      }
    }
    const base = {
      id: crypto.randomUUID(),
      pageId,
      rotation: 0,
      plainTextIndex: "",
      zIndex: z++,
      createdAt: now,
      updatedAt: now,
    };
    if (b.type === "latex") {
      const element: ElementData = {
        ...base,
        type: "latex",
        x,
        y,
        width: Math.max(w0, 120),
        height: Math.max(h0, 52),
        content: { type: "latex", latex: text, color: inkColor },
      };
      return element;
    }
    const fontSize = Math.max(12, Math.min(42, Math.round(h0 * 0.62) || 18));
    const element: ElementData = {
      ...base,
      type: "text",
      x,
      y,
      width: w0,
      height: Math.max(h0, fontSize * 1.6),
      content: {
        type: "text",
        html: escapeHtml(text).replace(/\n/g, "<br>"),
        fontSize,
        color: inkColor,
        align: "start",
      },
    };
    return element;
  }).filter((el): el is ElementData => el !== null);
}

export const useOcrFlow = create<OcrFlowState>((set, get) => ({
  status: "idle",
  pageId: null,
  bounds: null,
  strokeIds: [],
  blocks: [],
  editable: [],

  start: async ({ pageId, strokeIds }) => {
    const content = useEditorStore.getState().content[pageId];
    if (!content) return;
    const strokes = content.strokes.filter((s: StrokeData) => strokeIds.includes(s.id));
    if (strokes.length === 0) {
      toast("אין כתב יד לזיהוי", { description: "ציירו משהו בעט לפני השימוש בזיהוי הכתב" });
      return;
    }
    // Clean raster: white background, pen ink only, high contrast.
    const snapshot = rasterizeStrokesForAI(strokes);
    if (!snapshot) {
      toast.error("לא ניתן להכין תמונה לזיהוי");
      return;
    }
    set({
      status: "scanning",
      pageId,
      bounds: snapshot.bbox,
      strokeIds,
      blocks: [],
      editable: [],
    });
    try {
      const result = await requestOcr({ imageBase64: snapshot.dataUrl, mode: "auto" });
      if (get().status !== "scanning") return; // cancelled mid-flight
      if (result.blocks.length === 0) {
        toast("לא זוהה טקסט", { description: "נסו לכתוב גדול וברור יותר" });
        set({ status: "idle", bounds: null, pageId: null, strokeIds: [] });
        return;
      }
      set({
        status: "result",
        blocks: result.blocks,
        editable: result.blocks.map((b) => b.content),
      });
    } catch (err) {
      set({ status: "idle", bounds: null, pageId: null, strokeIds: [] });
      if (err instanceof AiNotConfiguredError) {
        useAppStore.getState().setAiSettingsOpen(true);
        toast.error("נדרש מפתח API", { description: "הזינו מפתח אישי כדי להשתמש בזיהוי כתב היד" });
        return;
      }
      toast.error("זיהוי הכתב נכשל", {
        description: err instanceof Error ? err.message : "נסו שוב",
      });
    }
  },

  setBlockContent: (index, value) => {
    const editable = [...get().editable];
    editable[index] = value;
    set({ editable });
  },

  cancel: () => {
    set({ status: "idle", bounds: null, pageId: null, strokeIds: [], blocks: [], editable: [] });
  },

  applyReplace: () => apply("replace"),
  applyInsertBeside: () => apply("beside"),

  copyAll: () => {
    const { blocks, editable } = get();
    const text = blocks.map((b, i) => (editable[i] ?? b.content).trim()).filter(Boolean).join("\n");
    void navigator.clipboard?.writeText(text);
    toast.success("הטקסט הועתק ללוח");
  },
}));

function apply(mode: "replace" | "beside"): void {
  const flow = useOcrFlow.getState();
  const pageId = flow.pageId;
  if (!pageId || !flow.bounds) return;
  const elements = buildElements(pageId, flow.bounds, flow.blocks, flow.editable, flow.strokeIds, mode);
  if (elements.length === 0) {
    toast.error("אין תוכן להחלה — ערכו לפחות בלוק אחד");
    return;
  }
  useEditorStore.getState().convertInkToText(flow.strokeIds, elements, mode);
  useOcrFlow.setState({ status: "idle", bounds: null, pageId: null, strokeIds: [], blocks: [], editable: [] });
  toast.success(mode === "replace" ? "הכתב הוחלף בטקסט" : "הטקסט נוסף לצד הכתב", {
    description: "Ctrl+Z מחזיר את כתב היד המקורי",
  });
}
