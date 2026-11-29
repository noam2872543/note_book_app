"use client";

import { create } from "zustand";
import type { ElementData, ElementContent, StrokeData } from "@/engine/types";
import { beautifyInkPage, type InkBeautifyStats } from "@/engine/inkBeautifier";
import { estimateBoxHeight, resolveLayoutCollisions } from "@/engine/layoutSanitizer";
import { rasterizeStrokesForAI } from "@/engine/inkSnapshot";
import { computeBBox } from "@/db/rows";
import { useEditorStore, nextZIndex, type EditorOp } from "@/store/useEditorStore";
import { useAppStore } from "@/store/useAppStore";
import {
  AiNotConfiguredError,
  requestBeautify,
  requestOcr,
  type BeautifyPlan,
  type BeautifyStyle,
  type LayoutPlanItem,
  type OcrBlock,
} from "@/services/aiClient";
import { toast } from "sonner";

// ============================================================================
// Page Beautifier flow — drives the dialog, the before/after preview and the
// single atomic BeautifyPageCommand.
//
// VERBATIM INTEGRITY GUARD (mode B): the AI only returns layout instructions
// keyed by elementId. The applied content always comes from the in-memory
// element object — words can never change, disappear or be added.
// ============================================================================

export type BeautifyMode = "keep-ink" | "full-redesign";
export type BeautifyPhase = "setup" | "preview";

export interface OcrConfirmBlock {
  block: OcrBlock;
  content: string;
  confirmed: boolean;
}

interface PendingChange {
  pageId: string;
  ops: EditorOp[];
  undoOps: EditorOp[];
  label: string;
}

interface BeautifyFlowState {
  open: boolean;
  mode: BeautifyMode;
  style: BeautifyStyle;
  phase: BeautifyPhase;
  busy: boolean;
  /** Preview is currently applied live on the page (without history). */
  previewApplied: boolean;
  /** "Show source" is held — the original state is temporarily restored. */
  showingSource: boolean;
  pending: PendingChange | null;
  stats: InkBeautifyStats | null;
  overflow: boolean;
  /** Mode B: ink detected on the page → OCR blocks awaiting confirmation. */
  ocrBlocks: OcrConfirmBlock[] | null;
  ocrBounds: { minX: number; minY: number; maxX: number; maxY: number } | null;
  ocrStrokeIds: string[];

  openDialog: () => void;
  closeDialog: () => void;
  setMode: (mode: BeautifyMode) => void;
  setStyle: (style: BeautifyStyle) => void;
  toggleOcrBlock: (index: number) => void;
  setOcrBlockContent: (index: number, value: string) => void;
  skipOcr: () => void;
  /** Generates the plan and applies it live as a preview (no history). */
  runPreview: (opts?: { compact?: boolean }) => Promise<void>;
  holdSource: (held: boolean) => void;
  commit: () => void;
  cancel: () => void;
}

function htmlToPlainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function snapshotUndoOps(
  strokes: StrokeData[],
  elements: ElementData[],
  newElementIds: string[],
  newStrokeIds: string[]
): EditorOp[] {
  return [
    ...newElementIds.map((id) => ({ type: "element.del" as const, id })),
    ...newStrokeIds.map((id) => ({ type: "stroke.del" as const, id })),
    ...strokes.map((s) => ({ type: "stroke.put" as const, stroke: s })),
    ...elements.map((e) => ({ type: "element.put" as const, element: e })),
  ];
}

/** Applies a LayoutPlanItem's style to an existing element — content text is
 *  taken from the IN-MEMORY element, never from the AI response. */
function styleElement(el: ElementData, item: LayoutPlanItem, text: string): ElementData {
  if (el.type === "text" && el.content.type === "text") {
    const content: ElementContent = {
      ...el.content,
      fontSize: item.fontSize,
      fontWeight: item.fontWeight,
      color: item.textColor,
      align: item.align,
      backgroundColor: item.backgroundColor,
      borderColor: item.borderColor,
      borderSide: item.borderSide,
      padding: item.padding,
      borderRadius: item.borderRadius,
    };
    return {
      ...el,
      x: item.x,
      y: item.y,
      width: item.width,
      height: estimateBoxHeight(item, text),
      content,
      updatedAt: new Date().toISOString(),
    };
  }
  if (el.type === "latex" && el.content.type === "latex") {
    return {
      ...el,
      x: item.x,
      y: item.y,
      width: Math.max(item.width, 120),
      content: { ...el.content, color: item.textColor },
      updatedAt: new Date().toISOString(),
    };
  }
  return { ...el, x: item.x, y: item.y, width: item.width, updatedAt: new Date().toISOString() };
}

export const useBeautifyFlow = create<BeautifyFlowState>((set, get) => ({
  open: false,
  mode: "keep-ink",
  style: "academic",
  phase: "setup",
  busy: false,
  previewApplied: false,
  showingSource: false,
  pending: null,
  stats: null,
  overflow: false,
  ocrBlocks: null,
  ocrBounds: null,
  ocrStrokeIds: [],

  openDialog: () => {
    const store = useEditorStore.getState();
    if (!store.activePageId) return;
    if (store.selection) store.setSelection(null);
    set({
      open: true,
      mode: "keep-ink",
      phase: "setup",
      previewApplied: false,
      showingSource: false,
      pending: null,
      stats: null,
      overflow: false,
      ocrBlocks: null,
      ocrBounds: null,
      ocrStrokeIds: [],
    });
  },

  closeDialog: () => {
    get().cancel();
    set({ open: false });
  },

  setMode: (mode) => {
    if (get().previewApplied) get().cancel();
    set({ mode, ocrBlocks: null, overflow: false });
  },

  setStyle: (style) => set({ style }),

  toggleOcrBlock: (index) => {
    const blocks = get().ocrBlocks;
    if (!blocks?.[index]) return;
    const next = blocks.map((b, i) => (i === index ? { ...b, confirmed: !b.confirmed } : b));
    set({ ocrBlocks: next });
  },

  setOcrBlockContent: (index, value) => {
    const blocks = get().ocrBlocks;
    if (!blocks?.[index]) return;
    const next = blocks.map((b, i) => (i === index ? { ...b, content: value } : b));
    set({ ocrBlocks: next });
  },

  skipOcr: () => set({ ocrBlocks: null, ocrBounds: null, ocrStrokeIds: [] }),

  runPreview: async (opts) => {
    const store = useEditorStore.getState();
    const pageId = store.activePageId;
    if (!pageId) return;
    const content = store.content[pageId];
    const page = store.pages.find((p) => p.id === pageId);
    if (!content || !page) return;
    const direction = store.notebook?.direction ?? "rtl";
    const flow = get();
    set({ busy: true, overflow: false });

    try {
      // ---------------- Mode A: keep the original handwriting ----------------
      if (flow.mode === "keep-ink") {
        const result = beautifyInkPage({ width: page.width, height: page.height, direction }, content.strokes, content.elements);
        const ops: EditorOp[] = [
          ...result.strokes.map((s) => ({ type: "stroke.put" as const, stroke: s })),
          ...result.elements.map((e) => ({ type: "element.put" as const, element: e })),
        ];
        const undoOps: EditorOp[] = [
          ...content.strokes.map((s) => ({ type: "stroke.put" as const, stroke: s })),
          ...content.elements.map((e) => ({ type: "element.put" as const, element: e })),
        ];
        useEditorStore.getState().applyPageOps(pageId, ops);
        set({
          phase: "preview",
          previewApplied: true,
          busy: false,
          stats: result.stats,
          pending: { pageId, ops, undoOps, label: "ייפוי דף — סידור כתב יד" },
        });
        return;
      }

      // ---------------- Mode B: full AI redesign ----------------
      // 1. Ink on the page → run OCR first and ask for a quick confirmation.
      const inkStrokes = content.strokes.filter((s) => s.toolType !== "highlighter" && s.toolType !== "shape");
      if (inkStrokes.length > 0 && !flow.ocrBlocks) {
        const snapshot = rasterizeStrokesForAI(inkStrokes);
        if (snapshot) {
          const ocr = await requestOcr({ imageBase64: snapshot.dataUrl, mode: "auto" });
          if (ocr.blocks.length > 0) {
            set({
              busy: false,
              ocrBlocks: ocr.blocks.map((b) => ({ block: b, content: b.content, confirmed: true })),
              ocrBounds: snapshot.bbox,
              ocrStrokeIds: inkStrokes.map((s) => s.id),
            });
            return; // user confirms blocks, then presses preview again
          }
        }
      }

      // 2. Collect blocks: existing text/latex elements + confirmed OCR blocks.
      const existingTextElements = content.elements.filter(
        (e) => e.type === "text" || e.type === "latex"
      );
      const confirmedOcr = (flow.ocrBlocks ?? []).filter((b) => b.confirmed && b.content.trim());
      const blocks: Array<{ id: string; type: "text" | "latex"; text: string; currentBbox: { x: number; y: number; w: number; h: number } }> = [
        ...existingTextElements.map((e) => ({
          id: e.id,
          type: (e.type === "latex" ? "latex" : "text") as "text" | "latex",
          text:
            e.type === "latex" && e.content.type === "latex"
              ? e.content.latex
              : e.type === "text" && e.content.type === "text"
                ? htmlToPlainText(e.content.html)
                : "",
          currentBbox: { x: e.x, y: e.y, w: e.width, h: e.height },
        })),
        ...confirmedOcr.map((b, i) => ({
          id: `ocr-${i}`,
          type: b.block.type,
          text: b.content,
          currentBbox: {
            x: (flow.ocrBounds?.minX ?? 0) + b.block.relativeBbox.x * ((flow.ocrBounds?.maxX ?? 1) - (flow.ocrBounds?.minX ?? 0)),
            y: (flow.ocrBounds?.minY ?? 0) + b.block.relativeBbox.y * ((flow.ocrBounds?.maxY ?? 1) - (flow.ocrBounds?.minY ?? 0)),
            w: Math.max(120, b.block.relativeBbox.w * ((flow.ocrBounds?.maxX ?? 1) - (flow.ocrBounds?.minX ?? 1))),
            h: Math.max(30, b.block.relativeBbox.h * ((flow.ocrBounds?.maxY ?? 1) - (flow.ocrBounds?.minY ?? 1))),
          },
        })),
      ];
      if (blocks.length === 0) {
        set({ busy: false });
        toast("אין תוכן טקסטואלי לעצב", {
          description: "הוסיפו טקסט או כתבו בעט ואז בחרו בזיהוי הכתב",
        });
        return;
      }

      // 3. AI layout plan (layout instructions only — words are locked).
      const plan: BeautifyPlan = await requestBeautify({
        pageWidth: page.width,
        pageHeight: page.height,
        direction,
        style: flow.style,
        blocks,
      });
      const sanitized = resolveLayoutCollisions(
        plan.layoutPlan,
        blocks.map((b) => ({ id: b.id, text: b.text })),
        page.width,
        page.height,
        { compact: opts?.compact }
      );

      // 4. Build atomic ops — element content comes ONLY from memory.
      const now = new Date().toISOString();
      const ops: EditorOp[] = [];
      const newElementIds: string[] = [];
      const newStrokeIds: string[] = [];
      let z = nextZIndex(content);

      for (const item of sanitized.plan) {
        if (item.elementId.startsWith("ocr-")) {
          const idx = Number(item.elementId.slice(4));
          const ocrBlock = confirmedOcr[idx];
          if (!ocrBlock) continue;
          const text = ocrBlock.content;
          const elId = crypto.randomUUID();
          newElementIds.push(elId);
          if (ocrBlock.block.type === "latex") {
            const el: ElementData = {
              id: elId,
              pageId,
              type: "latex",
              x: item.x,
              y: item.y,
              width: Math.max(item.width, 120),
              height: Math.max(48, estimateBoxHeight(item, text)),
              rotation: 0,
              content: { type: "latex", latex: text, color: item.textColor },
              plainTextIndex: "",
              zIndex: z++,
              createdAt: now,
              updatedAt: now,
            };
            ops.push({ type: "element.put", element: el });
          } else {
            const el: ElementData = {
              id: elId,
              pageId,
              type: "text",
              x: item.x,
              y: item.y,
              width: item.width,
              height: estimateBoxHeight(item, text),
              rotation: 0,
              content: {
                type: "text",
                html: escapeHtml(text).replace(/\n/g, "<br>"),
                fontSize: item.fontSize,
                fontWeight: item.fontWeight,
                color: item.textColor,
                align: item.align,
                backgroundColor: item.backgroundColor,
                borderColor: item.borderColor,
                borderSide: item.borderSide,
                padding: item.padding,
                borderRadius: item.borderRadius,
              },
              plainTextIndex: "",
              zIndex: z++,
              createdAt: now,
              updatedAt: now,
            };
            ops.push({ type: "element.put", element: el });
          }
        } else {
          const existing = content.elements.find((e) => e.id === item.elementId);
          if (!existing) continue;
          const text =
            existing.type === "latex" && existing.content.type === "latex"
              ? existing.content.latex
              : existing.type === "text" && existing.content.type === "text"
                ? htmlToPlainText(existing.content.html)
                : "";
          ops.push({ type: "element.put", element: styleElement(existing, item, text) });
        }
      }

      // Dividers → clean line strokes
      for (const d of plan.dividers) {
        const strokeId = crypto.randomUUID();
        newStrokeIds.push(strokeId);
        const points = [
          [d.x1, d.y1],
          [d.x2, d.y2],
        ];
        const stroke: StrokeData = {
          id: strokeId,
          pageId,
          toolType: "shape",
          color: d.color,
          width: d.width,
          opacity: 1,
          blendMode: "source-over",
          points,
          bbox: computeBBox(points, d.width + 2),
          shape: { kind: "line", closed: false },
          zIndex: z++,
          createdAt: now,
          updatedAt: now,
        };
        ops.push({ type: "stroke.put", stroke });
      }

      // Converted handwriting is removed (it became styled text above).
      const removedInk =
        confirmedOcr.length > 0 ? content.strokes.filter((s) => flow.ocrStrokeIds.includes(s.id)) : [];
      for (const s of removedInk) {
        ops.push({ type: "stroke.del", id: s.id });
      }

      if (ops.length === 0) {
        set({ busy: false });
        toast("לא בוצעו שינויים — אין על מה להחיל את העיצוב");
        return;
      }

      const undoOps = snapshotUndoOps(content.strokes, content.elements, newElementIds, newStrokeIds);
      useEditorStore.getState().applyPageOps(pageId, ops);
      set({
        phase: "preview",
        previewApplied: true,
        busy: false,
        overflow: sanitized.overflow,
        pending: { pageId, ops, undoOps, label: "ייפוי דף — עיצוב מחדש" },
      });
    } catch (err) {
      set({ busy: false });
      if (err instanceof AiNotConfiguredError) {
        useAppStore.getState().setAiSettingsOpen(true);
        toast.error("נדרש מפתח API", { description: "הזינו מפתח אישי כדי להשתמש בעיצוב החכם" });
        return;
      }
      toast.error("ייפוי הדף נכשל", { description: err instanceof Error ? err.message : "נסו שוב" });
    }
  },

  holdSource: (held) => {
    const flow = get();
    if (!flow.previewApplied || !flow.pending) return;
    if (held && !flow.showingSource) {
      useEditorStore.getState().applyPageOps(flow.pending.pageId, flow.pending.undoOps);
      set({ showingSource: true });
    } else if (!held && flow.showingSource) {
      useEditorStore.getState().applyPageOps(flow.pending.pageId, flow.pending.ops);
      set({ showingSource: false });
    }
  },

  commit: () => {
    const flow = get();
    if (!flow.pending) {
      set({ open: false });
      return;
    }
    // The preview is already applied live — registering the SAME ops+undoOps
    // as one history entry makes Ctrl+Z revert the whole beautify at once.
    useEditorStore.getState().pushHistory({
      pageId: flow.pending.pageId,
      ops: flow.pending.ops,
      undoOps: flow.pending.undoOps,
      label: flow.pending.label,
    });
    toast.success("הדף עוצב בהצלחה", { description: "Ctrl+Z מבטל את כל הייפוי בפעולה אחת" });
    set({
      open: false,
      phase: "setup",
      previewApplied: false,
      showingSource: false,
      pending: null,
      stats: null,
      overflow: false,
      ocrBlocks: null,
      ocrBounds: null,
      ocrStrokeIds: [],
    });
  },

  cancel: () => {
    const flow = get();
    if (flow.previewApplied && flow.pending) {
      // Revert the live preview back to the original content.
      useEditorStore.getState().applyPageOps(flow.pending.pageId, flow.pending.undoOps);
    }
    set({
      phase: "setup",
      previewApplied: false,
      showingSource: false,
      pending: null,
      stats: null,
      overflow: false,
      busy: false,
    });
  },
}));
