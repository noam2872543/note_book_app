"use client";

import katex from "katex";
import { useEffect, useRef } from "react";
import type { ElementData } from "@/engine/types";
import { useEditorStore } from "@/store/useEditorStore";

/** LaTeX formula rendered with KaTeX; auto-grows to fit the formula size. */
export function LatexElement({ element }: { element: ElementData; editing: boolean }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const latex = element.content.type === "latex" ? element.content.latex : "";
  const color = element.content.type === "latex" ? element.content.color : "#1B221F";

  let html = "";
  try {
    html = katex.renderToString(latex, {
      throwOnError: false,
      displayMode: false,
    });
  } catch {
    html = `<span style="color:#A24949">${latex}</span>`;
  }

  // Auto-size: grow the element box when the rendered formula overflows.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const kat = host.querySelector(".katex") as HTMLElement | null;
    if (!kat) return;
    const needsW = kat.scrollWidth + 20;
    const needsH = kat.scrollHeight + 14;
    if (needsW > element.width || needsH > element.height) {
      const store = useEditorStore.getState();
      const current = store.content[element.pageId]?.elements.find((e) => e.id === element.id);
      if (current && current.type === "latex") {
        store.updateElementLive({
          ...current,
          width: Math.max(current.width, needsW),
          height: Math.max(current.height, needsH),
          updatedAt: new Date().toISOString(),
        });
      }
    }
  }, [latex]);

  return (
    <div
      ref={hostRef}
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color,
        overflow: "visible",
      }}
      dir="ltr"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
