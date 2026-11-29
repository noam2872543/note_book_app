"use client";

import { useEffect, useRef } from "react";
import type { ElementData } from "@/engine/types";
import { useEditorStore } from "@/store/useEditorStore";
import { STICKY_COLORS } from "@/lib/constants";

/** Sticky note — pastel paper square with folded corner, editable on double-click. */
export function StickyElement({ element, editing }: { element: ElementData; editing: boolean }) {
  const content = element.content.type === "sticky" ? element.content : null;
  const ref = useRef<HTMLDivElement | null>(null);
  const beforeRef = useRef<ElementData | null>(null);

  useEffect(() => {
    if (editing) {
      beforeRef.current = structuredClone(element);
      const el = ref.current;
      if (el) {
        window.setTimeout(() => {
          if (document.activeElement !== el) el.focus();
        }, 0);
      }
    } else if (beforeRef.current) {
      const before = beforeRef.current;
      beforeRef.current = null;
      const store = useEditorStore.getState();
      const current = store.content[element.pageId]?.elements.find((e) => e.id === element.id);
      if (current && JSON.stringify(before.content) !== JSON.stringify(current.content)) {
        store.pushElementHistory(before, structuredClone(current), "עריכת פתקית");
      }
      store.setEditingElementId(null);
    }
  }, [editing]);

  const conf = STICKY_COLORS.find((c) => c.id === (content?.color ?? "yellow")) ?? STICKY_COLORS[0];

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        background: `linear-gradient(160deg, ${conf.bg}, ${conf.bg}e8 70%, ${conf.bg})`,
        borderRadius: 3,
        boxShadow: "0 8px 18px rgba(20,30,25,0.18)",
        position: "relative",
        outline: editing ? "1.5px dashed rgba(30,58,47,0.45)" : "none",
        outlineOffset: 3,
        padding: 14,
        overflow: "hidden",
      }}
    >
      {/* Folded corner */}
      <div
        style={{
          position: "absolute",
          bottom: 0,
          insetInlineEnd: 0,
          width: 26,
          height: 26,
          background: "rgba(0,0,0,0.07)",
          clipPath: "polygon(100% 0, 0 100%, 100% 100%)",
        }}
        aria-hidden
      />
      <div
        ref={ref}
        className="mv-text-content"
        dir="auto"
        contentEditable={editing}
        suppressContentEditableWarning
        data-placeholder="פתקית…"
        style={{
          color: conf.ink,
          fontSize: 14.5,
          lineHeight: 1.45,
          height: "100%",
          cursor: editing ? "text" : "inherit",
          outline: "none",
          overflow: "hidden",
          wordBreak: "break-word",
        }}
        onInput={() => {
          const el = ref.current;
          if (!el) return;
          const store = useEditorStore.getState();
          const current = store.content[element.pageId]?.elements.find((e) => e.id === element.id);
          if (!current || current.content.type !== "sticky") return;
          store.updateElementLive({
            ...current,
            content: { ...current.content, text: el.innerText },
            updatedAt: new Date().toISOString(),
          });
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
      >
        {content?.text ?? ""}
      </div>
    </div>
  );
}
