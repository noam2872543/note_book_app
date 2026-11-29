"use client";

import { useEffect, useRef } from "react";
import type { ElementData } from "@/engine/types";
import { useEditorStore } from "@/store/useEditorStore";

/**
 * Rich text box — contentEditable with dir=auto so each paragraph aligns by
 * its own language. Checkboxes are non-editable spans toggled by clicks.
 */
export function TextElement({ element, editing }: { element: ElementData; editing: boolean }) {
  const content = element.content.type === "text" ? element.content : null;
  const ref = useRef<HTMLDivElement | null>(null);
  const beforeRef = useRef<ElementData | null>(null);

  useEffect(() => {
    if (editing) {
      beforeRef.current = structuredClone(element);
      const el = ref.current;
      if (el) {
        // Defer past the current pointer/mouse event sequence so the
        // browser's default focus-stealing doesn't immediately blur us.
        window.setTimeout(() => {
          if (document.activeElement !== el) {
            el.focus();
            const range = document.createRange();
            range.selectNodeContents(el);
            range.collapse(false);
            const sel = window.getSelection();
            sel?.removeAllRanges();
            sel?.addRange(range);
          }
        }, 0);
      }
    } else if (beforeRef.current) {
      const before = beforeRef.current;
      beforeRef.current = null;
      const store = useEditorStore.getState();
      const current = store.content[element.pageId]?.elements.find((e) => e.id === element.id);
      if (current && JSON.stringify(before.content) !== JSON.stringify(current.content)) {
        store.pushElementHistory(before, structuredClone(current), "עריכת טקסט");
      }
      store.setEditingElementId(null);
    }
  }, [editing]);

  return (
    <div
      ref={ref}
      className="mv-text-content"
      dir="auto"
      contentEditable={editing}
      suppressContentEditableWarning
      data-placeholder="הקלד טקסט…"
      style={{
        fontSize: content?.fontSize ?? 18,
        fontWeight: content?.fontWeight,
        color: content?.color ?? "#1B221F",
        textAlign:
          content?.align === "start" ? "start" : content?.align === "end" ? "end" : "center",
        width: "100%",
        height: "100%",
        overflow: "hidden",
        outline: editing ? "1.5px dashed rgba(30,58,47,0.4)" : "none",
        outlineOffset: 4,
        borderRadius: content?.borderRadius ?? 4,
        padding: content?.padding ?? 2,
        background: content?.backgroundColor && content.backgroundColor !== "transparent" ? content.backgroundColor : editing ? "rgba(255,255,255,0.04)" : "transparent",
        borderInlineStart:
          content?.borderSide === "start" && content.borderColor
            ? `3px solid ${content.borderColor}`
            : undefined,
        borderInlineEnd:
          content?.borderSide === "end" && content.borderColor
            ? `3px solid ${content.borderColor}`
            : undefined,
        cursor: editing ? "text" : "inherit",
      }}
      onInput={() => {
        const el = ref.current;
        if (!el) return;
        const store = useEditorStore.getState();
        const current = store.content[element.pageId]?.elements.find((e) => e.id === element.id);
        if (!current || current.content.type !== "text") return;
        const updated: ElementData = {
          ...current,
          content: { ...current.content, html: el.innerHTML },
          updatedAt: new Date().toISOString(),
        };
        store.updateElementLive(updated);
      }}
      onBlur={() => {
        useEditorStore.getState().setEditingElementId(null);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          (e.target as HTMLElement).blur();
        }
        e.stopPropagation();
      }}
      onClick={(e) => {
        // Toggle interactive checkboxes
        const target = e.target as HTMLElement;
        const check = target.closest(".mv-check") as HTMLElement | null;
        if (check) {
          e.preventDefault();
          const next = check.getAttribute("data-checked") === "1" ? "0" : "1";
          check.setAttribute("data-checked", next);
          const el = ref.current;
          if (el) {
            const store = useEditorStore.getState();
            const current = store.content[element.pageId]?.elements.find((en) => en.id === element.id);
            if (current && current.content.type === "text") {
              store.updateElementLive({
                ...current,
                content: { ...current.content, html: el.innerHTML },
                updatedAt: new Date().toISOString(),
              });
            }
          }
        }
      }}
      dangerouslySetInnerHTML={{ __html: content?.html ?? "" }}
    />
  );
}
