"use client";

import { useState } from "react";
import { Copy, Scissors, Palette, CopyPlus, Trash2, Type } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { BBox } from "@/engine/types";
import { INK_COLORS } from "@/lib/constants";
import { useEditorStore } from "@/store/useEditorStore";
import { useOcrFlow } from "@/store/useOcrFlow";

/**
 * Floating action bar above the lasso selection. Rendered inside the world
 * overlay with inverse-scale compensation so it keeps a constant screen size.
 */
export function SelectionToolbar({ box }: { box: BBox }) {
  const zoom = useEditorStore((s) => s.zoomDisplay);
  const applyColorToSelection = useEditorStore((s) => s.applyColorToSelection);
  const duplicateSelection = useEditorStore((s) => s.duplicateSelection);
  const copySelection = useEditorStore((s) => s.copySelection);
  const cutSelection = useEditorStore((s) => s.cutSelection);
  const deleteSelection = useEditorStore((s) => s.deleteSelection);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const centerX = (box.minX + box.maxX) / 2;

  const btn =
    "flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground";

  /** AI OCR directly from the lasso selection. */
  function convertSelectionToText() {
    const store = useEditorStore.getState();
    const pageId = store.activePageId;
    const strokeIds = store.selection?.strokeIds ?? [];
    if (!pageId || strokeIds.length === 0) return;
    void useOcrFlow.getState().start({ pageId, strokeIds });
  }

  return (
    <div
      style={{
        position: "absolute",
        left: centerX,
        top: box.minY - 6,
        transform: `translate(-50%, -100%) scale(${1 / zoom})`,
        transformOrigin: "bottom center",
        pointerEvents: "auto",
        display: "flex",
        gap: 2,
        padding: "4px 6px",
        borderRadius: 14,
        background: "var(--card)",
        border: "1px solid var(--border)",
        boxShadow: "0 8px 24px rgba(20,30,25,0.16)",
        zIndex: 1000,
      }}
      role="toolbar"
      aria-label="פעולות על הבחירה"
    >
      <Popover open={paletteOpen} onOpenChange={setPaletteOpen}>
        <PopoverTrigger asChild>
          <button type="button" className={btn} aria-label="שנה צבע">
            <Palette className="h-4 w-4" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-56 p-2" side="top">
          <div className="mb-1.5 text-[12px] font-semibold text-muted-foreground">צבע לבחירה</div>
          <div className="grid grid-cols-5 gap-1.5">
            {[...INK_COLORS, "#FFE066", "#A8E6A3", "#FFB3C6", "#D0BFFF", "#C4843F"].map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`צבע ${c}`}
                onClick={() => {
                  applyColorToSelection(c);
                  setPaletteOpen(false);
                }}
                className="h-7 w-7 rounded-full border border-border transition-transform hover:scale-110"
                style={{ background: c }}
              />
            ))}
          </div>
        </PopoverContent>
      </Popover>
      <button type="button" className={btn} onClick={duplicateSelection} aria-label="שכפל בחירה">
        <CopyPlus className="h-4 w-4" aria-hidden />
      </button>
      <button
        type="button"
        className={`${btn} hover:bg-mv-forest-highlight hover:text-mv-forest`}
        onClick={convertSelectionToText}
        aria-label="המר לטקסט (זיהוי כתב AI)"
        title="המר לטקסט — זיהוי כתב AI"
      >
        <Type className="h-4 w-4" aria-hidden />
      </button>
      <button type="button" className={btn} onClick={copySelection} aria-label="העתק">
        <Copy className="h-4 w-4" aria-hidden />
      </button>
      <button type="button" className={btn} onClick={cutSelection} aria-label="גזור">
        <Scissors className="h-4 w-4" aria-hidden />
      </button>
      <span className="mx-1 w-px self-stretch bg-border" aria-hidden />
      <button
        type="button"
        className={`${btn} hover:bg-destructive/10 hover:text-destructive`}
        onClick={deleteSelection}
        aria-label="מחק בחירה"
      >
        <Trash2 className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}
