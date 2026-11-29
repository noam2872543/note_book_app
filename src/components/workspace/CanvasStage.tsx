"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { WorkspaceEngine, type EngineCallbacks, type EnginePage } from "@/engine/inkEngine";
import { setEngineInstance } from "@/engine/engineAccess";
import type { BBox, ElementData } from "@/engine/types";
import { useEditorStore, setThumbnailGenerator } from "@/store/useEditorStore";
import { useAppStore } from "@/store/useAppStore";
import { ElementHost } from "./elements/ElementHost";
import { SelectionToolbar } from "./SelectionToolbar";
import { OcrOverlay } from "./OcrOverlay";
import { renderPageThumbnail } from "@/engine/thumbRenderer";

export function computePageRects(pages: Array<{ width: number; height: number }>): Array<{ x: number; y: number; width: number; height: number }> {
  const rects: Array<{ x: number; y: number; width: number; height: number }> = [];
  let y = 0;
  for (const page of pages) {
    rects.push({ x: 0, y, width: page.width, height: page.height });
    y += page.height + 28;
  }
  return rects;
}

function elementAtPoint(elements: ElementData[], px: number, py: number): ElementData | null {
  const sorted = [...elements].sort((a, b) => b.zIndex - a.zIndex);
  for (const el of sorted) {
    if (px >= el.x && px <= el.x + el.width && py >= el.y && py <= el.y + el.height) {
      return el;
    }
  }
  return null;
}

function unionWorldBBox(
  content: Record<string, { strokes: import("@/engine/types").StrokeData[]; elements: ElementData[] }>,
  pages: Array<{ id: string }>,
  rects: Array<{ x: number; y: number }>,
  strokeIds: string[],
  elementIds: string[]
): BBox | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pages.length; i += 1) {
    const page = pages[i];
    const rect = rects[i];
    const c = content[page.id];
    if (!c) continue;
    for (const s of c.strokes) {
      if (!strokeIds.includes(s.id)) continue;
      minX = Math.min(minX, rect.x + s.bbox.minX);
      minY = Math.min(minY, rect.y + s.bbox.minY);
      maxX = Math.max(maxX, rect.x + s.bbox.maxX);
      maxY = Math.max(maxY, rect.y + s.bbox.maxY);
    }
    for (const e of c.elements) {
      if (!elementIds.includes(e.id)) continue;
      minX = Math.min(minX, rect.x + e.x);
      minY = Math.min(minY, rect.y + e.y);
      maxX = Math.max(maxX, rect.x + e.x + e.width);
      maxY = Math.max(maxY, rect.y + e.y + e.height);
    }
  }
  if (!Number.isFinite(minX)) return null;
  return { minX, minY, maxX, maxY };
}

export function CanvasStage() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const bgRef = useRef<HTMLCanvasElement | null>(null);
  const inkRef = useRef<HTMLCanvasElement | null>(null);
  const liveRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<WorkspaceEngine | null>(null);

  const notebook = useEditorStore((s) => s.notebook);
  const pages = useEditorStore((s) => s.pages);
  const content = useEditorStore((s) => s.content);
  const contentVersion = useEditorStore((s) => s.contentVersion);
  const selection = useEditorStore((s) => s.selection);
  const selectionBox = useEditorStore((s) => s.selectionBox);
  const editingElementId = useEditorStore((s) => s.editingElementId);

  const activePageId = useEditorStore((s) => s.activePageId);
  const theme = useAppStore((s) => s.theme);
  const viewMode = useEditorStore((s) => s.viewMode);

  const rects = useMemo(() => computePageRects(pages), [pages]);

  // ------------------------------------------------------------------ engine
  useEffect(() => {
    const container = containerRef.current;
    const bg = bgRef.current;
    const ink = inkRef.current;
    const live = liveRef.current;
    const overlay = overlayRef.current;
    if (!container || !bg || !ink || !live || !overlay) return;

    let lastTap: { t: number; x: number; y: number } | null = null;

    const enginePages = (): EnginePage[] => {
      const nb = useEditorStore.getState().notebook;
      const dir = nb?.direction ?? "rtl";
      return useEditorStore.getState().pages.map((p) => ({
        id: p.id,
        width: p.width,
        height: p.height,
        paperType: p.paperType,
        paperTint: p.paperTint,
        backgroundDataUrl: p.backgroundDataUrl,
        direction: dir,
      }));
    };

    const callbacks: EngineCallbacks = {
      getToolState: () => {
        const s = useEditorStore.getState();
        return {
          tool: s.tool,
          penType: s.penType,
          color: s.color,
          strokeWidth: s.strokeWidth,
          opacity: s.opacity,
          highlighterColor: s.highlighterColor,
          eraserMode: s.eraserMode,
          eraserSize: s.eraserSize,
          shapeKind: s.shapeKind,
          stylusOnly: s.stylusOnly,
        };
      },
      getPages: enginePages,
      getPageContent: (pageId) => useEditorStore.getState().content[pageId],
      onCommitStroke: (stroke) => useEditorStore.getState().commitStroke(stroke),
      onSnapStroke: (original, snapped) => useEditorStore.getState().snapStrokeToShape(original, snapped),
      onEraseStrokes: (strokes) => useEditorStore.getState().eraseStrokesBatch(strokes),
      onEraseSplit: (removals, additions) => useEditorStore.getState().eraseSplitBatch(removals, additions),
      onCreateTextAt: (pageId, x, y) => {
        const state = useEditorStore.getState();
        const c = state.content[pageId];
        if (c) {
          const hit = elementAtPoint(c.elements, x, y);
          if (hit && hit.type === "text") {
            state.setSelection({ strokeIds: [], elementIds: [hit.id] });
            useEditorStore.setState({ editingElementId: hit.id });
            return;
          }
        }
        const el = state.createElement(pageId, "text", x - 20, y - 18, {
          type: "text",
          html: "",
          fontSize: 18,
          color: "#1B221F",
          align: "start",
        });
        useEditorStore.setState({ editingElementId: el.id });
        state.setTool("text");
      },
      onOpenLatexAt: (pageId, x, y) => {
        const state = useEditorStore.getState();
        const c = state.content[pageId];
        if (c) {
          const hit = elementAtPoint(c.elements, x, y);
          if (hit && hit.type === "latex") {
            state.setLatexEditor({
              open: true,
              editingId: hit.id,
              initialLatex: hit.content.type === "latex" ? hit.content.latex : "",
              target: null,
            });
            return;
          }
        }
        state.setLatexEditor({
          open: true,
          editingId: null,
          initialLatex: "",
          target: { pageId, x: x - 120, y: y - 30 },
        });
      },
      onCreateStickyAt: (pageId, x, y) => {
        useEditorStore.getState().createElement(pageId, "sticky", x - 100, y - 100, {
          type: "sticky",
          text: "",
          color: "yellow",
        });
      },
      onSelectionDone: (strokeIds, elementIds) => {
        const state = useEditorStore.getState();
        state.setSelection({ strokeIds, elementIds });
        const box = unionWorldBBox(
          state.content,
          state.pages,
          computePageRects(state.pages),
          strokeIds,
          elementIds
        );
        if (box) {
          state.setSelectionBox(box);
          engineRef.current?.setSelectionBox(box);
        }
      },
      onElementTap: (worldX, worldY, isDoubleTap) => {
        const state = useEditorStore.getState();
        const rects = computePageRects(state.pages);
        for (let i = 0; i < state.pages.length; i += 1) {
          const r = rects[i];
          if (worldX < r.x || worldX > r.x + r.width || worldY < r.y || worldY > r.y + r.height) continue;
          const c = state.content[state.pages[i].id];
          if (c) {
            const hit = elementAtPoint(c.elements, worldX - r.x, worldY - r.y);
            if (hit) {
              if (isDoubleTap && (hit.type === "text" || hit.type === "sticky")) {
                state.setSelection({ strokeIds: [], elementIds: [hit.id] });
                const box = unionWorldBBox(state.content, state.pages, rects, [], [hit.id]);
                if (box) {
                  state.setSelectionBox(box);
                  engineRef.current?.setSelectionBox(box);
                }
                useEditorStore.setState({ editingElementId: hit.id });
                return;
              }
              if (isDoubleTap && hit.type === "latex") {
                state.setLatexEditor({
                  open: true,
                  editingId: hit.id,
                  initialLatex: hit.content.type === "latex" ? hit.content.latex : "",
                  target: null,
                });
                return;
              }
              state.setSelection({ strokeIds: [], elementIds: [hit.id] });
              const box = unionWorldBBox(state.content, state.pages, rects, [], [hit.id]);
              if (box) {
                state.setSelectionBox(box);
                engineRef.current?.setSelectionBox(box);
              }
              return;
            }
          }
          break;
        }
        state.setSelection(null);
        engineRef.current?.setSelectionBox(null);
      },
      onClearSelection: () => {
        useEditorStore.getState().setSelection(null);
        engineRef.current?.setSelectionBox(null);
      },
      onBeginTransform: () => useEditorStore.getState().beginSelectionTransform(),
      onLiveMove: (dx, dy) => useEditorStore.getState().liveMoveSelection(dx, dy),
      onLiveScale: (cx, cy, sx, sy) => useEditorStore.getState().liveScaleSelection(cx, cy, sx, sy),
      onLiveRotate: (cx, cy, dAngle) => useEditorStore.getState().liveRotateSelection(cx, cy, dAngle),
      onEndTransform: (label) => useEditorStore.getState().endSelectionTransform(label),
      onZoomChange: (zoom) => useEditorStore.getState().setZoomDisplay(zoom),
      onActivePageChange: (pageId) => {
        const state = useEditorStore.getState();
        if (state.activePageId !== pageId) {
          state.setActivePage(pageId);
        }
      },
      onPasteAt: (pageId, x, y) => useEditorStore.getState().pasteClipboard(pageId, x, y),
      getTheme: () => useAppStore.getState().theme,
    };

    const engine = new WorkspaceEngine(container, bg, ink, live, overlay, callbacks);
    engineRef.current = engine;
    setEngineInstance(engine);

    // Initial fit for the active page once the engine is up
    const initialPageId = useEditorStore.getState().activePageId;
    if (initialPageId) {
      window.setTimeout(() => engine.focusPage(initialPageId, "fit"), 60);
    }

    const ro = new ResizeObserver(() => engine.resize());
    ro.observe(container);

    return () => {
      ro.disconnect();
      engine.destroy();
      engineRef.current = null;
      setEngineInstance(null);
    };
  }, []);

  // React → engine reactions
  useEffect(() => {
    engineRef.current?.relayout();
  }, [pages]);

  useEffect(() => {
    engineRef.current?.inkDirty();
  }, [contentVersion]);

  useEffect(() => {
    engineRef.current?.bgDirty();
  }, [theme]);

  useEffect(() => {
    engineRef.current?.setSelectionBox(selection ? selectionBox : null);
  }, [selection, selectionBox]);

  // Thumbnail generator registration
  useEffect(() => {
    setThumbnailGenerator((pageId) => {
      const state = useEditorStore.getState();
      const page = state.pages.find((p) => p.id === pageId);
      const c = state.content[pageId];
      if (!page || !c) return;
      try {
        const dataUrl = renderPageThumbnail(page, c, state.notebook?.direction ?? "rtl");
        void state.updatePageConfig(pageId, { thumbnailDataUrl: dataUrl });
      } catch {
        // thumbnails are best-effort
      }
    });
    return () => setThumbnailGenerator(null);
  }, []);

  // Page navigation effect (single page mode)
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !activePageId) return;
    if (viewMode === "single") {
      engine.focusPage(activePageId, "center");
    }
  }, [activePageId, viewMode]);

  const overlayStyle: React.CSSProperties = {
    pointerEvents: "none",
  };

  return (
    <div className="absolute inset-0 overflow-hidden" style={{ touchAction: "none" }} ref={containerRef}>
      <canvas ref={bgRef} className="absolute inset-0" style={{ zIndex: 1 }} aria-hidden />
      <canvas ref={inkRef} className="absolute inset-0" style={{ zIndex: 2 }} aria-hidden />
      <canvas ref={liveRef} className="absolute inset-0" style={{ zIndex: 3 }} aria-hidden />
      <div
        ref={overlayRef}
        className="absolute inset-0"
        style={{ zIndex: 4, transformOrigin: "0 0", ...overlayStyle }}
      >
        {pages.map((page, i) => {
          const rect = rects[i];
          if (!rect) return null;
          const c = content[page.id];
          return (
            <div
              key={page.id}
              style={{
                position: "absolute",
                left: rect.x,
                top: rect.y,
                width: page.width,
                height: page.height,
                // page-clip-container: DOM elements (text / images / stickies)
                // are cut exactly at the paper border. The paper shadow itself
                // lives on the bg canvas layer below, so it stays soft and full.
                overflow: "hidden",
              }}
            >
              {(c?.elements ?? []).map((el) => (
                <ElementHost key={el.id} element={el} editing={editingElementId === el.id} />
              ))}
            </div>
          );
        })}
        {selection && selectionBox && <SelectionToolbar box={selectionBox} />}
        <OcrOverlay />
      </div>
      <span className="sr-only" aria-live="polite">
        {notebook ? `עורך מחברת ${notebook.title}` : ""}
      </span>
    </div>
  );
}
