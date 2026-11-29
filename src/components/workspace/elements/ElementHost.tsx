"use client";

import { useEffect, useRef } from "react";
import type { ElementData } from "@/engine/types";
import { useEditorStore } from "@/store/useEditorStore";
import { TextElement } from "./TextElement";
import { ImageElement } from "./ImageElement";
import { StickyElement } from "./StickyElement";
import { LatexElement } from "./LatexElement";

/**
 * ElementHost — positions an element inside the DOM overlay (layer 3) and
 * delegates to the concrete renderer. Pointer events pass through to the
 * canvas except while an element is being edited.
 */
export function ElementHost({ element, editing }: { element: ElementData; editing: boolean }) {
  return (
    <div
      style={{
        position: "absolute",
        left: element.x,
        top: element.y,
        width: element.width,
        height: element.height,
        transform: element.rotation ? `rotate(${element.rotation}deg)` : undefined,
        transformOrigin: "center center",
        pointerEvents: editing ? "auto" : "none",
        zIndex: element.zIndex,
      }}
      data-element-id={element.id}
    >
      {element.type === "text" && <TextElement element={element} editing={editing} />}
      {element.type === "image" && <ImageElement element={element} editing={editing} />}
      {element.type === "sticky" && <StickyElement element={element} editing={editing} />}
      {element.type === "latex" && <LatexElement element={element} editing={editing} />}
    </div>
  );
}

/** Shared hook: element content blur → history entry. */
export function useElementHistoryCapture(element: ElementData, enabled: boolean) {
  const beforeRef = useRef<ElementData | null>(null);
  useEffect(() => {
    if (enabled) {
      beforeRef.current = structuredClone(element);
    }
  }, [enabled]);
  return {
    commit: () => {
      const before = beforeRef.current;
      const store = useEditorStore.getState();
      const current = store.content[element.pageId]?.elements.find((e) => e.id === element.id);
      if (before && current && before.content !== current.content) {
        store.pushElementHistory(before, structuredClone(current), "עריכת טקסט");
      }
      beforeRef.current = null;
      store.setEditingElementId(null);
    },
  };
}
