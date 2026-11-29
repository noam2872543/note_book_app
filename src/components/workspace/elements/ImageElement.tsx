"use client";

import type { ElementData } from "@/engine/types";

/** Image element with preserve-aspect default rendering. */
export function ImageElement({ element, editing }: { element: ElementData; editing: boolean }) {
  if (element.content.type !== "image") return null;
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        overflow: "hidden",
        borderRadius: 4,
        boxShadow: "0 4px 14px rgba(20,30,25,0.14)",
        background: "rgba(127,127,127,0.08)",
        outline: editing ? "1.5px dashed rgba(30,58,47,0.4)" : "none",
        outlineOffset: 3,
      }}
    >
      <img
        src={element.content.src}
        alt=""
        draggable={false}
        style={{ width: "100%", height: "100%", objectFit: "contain", display: "block", userSelect: "none" }}
      />
    </div>
  );
}
