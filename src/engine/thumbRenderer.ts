import { renderPaperTemplate } from "./paperRenderer";
import { drawStroke, StrokeBuffer } from "./strokeRenderer";
import type { ElementData, PageData, StrokeData } from "./types";
import { STICKY_COLORS } from "@/lib/constants";

// ============================================================================
// Thumbnail renderer — small raster snapshot of a page for the page drawer.
// ============================================================================

const THUMB_WIDTH = 132;

export function renderPageThumbnail(
  page: PageData,
  content: { strokes: StrokeData[]; elements: ElementData[] },
  direction: "rtl" | "ltr"
): string {
  const scale = THUMB_WIDTH / page.width;
  const thumbH = Math.round(page.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = THUMB_WIDTH * 2;
  canvas.height = thumbH * 2;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const s = scale * 2;
  ctx.setTransform(s, 0, 0, s, 0, 0);

  renderPaperTemplate({
    ctx,
    x: 0,
    y: 0,
    width: page.width,
    height: page.height,
    paperType: page.paperType,
    tint: page.paperTint,
    direction,
    pxScale: s,
  });

  const strokeBuffer = new StrokeBuffer();
  for (const stroke of content.strokes) {
    drawStroke({ ctx, stroke, buffer: strokeBuffer });
  }

  for (const el of content.elements) {
    if (el.content.type === "sticky") {
      const stickyColorId = el.content.color;
      const conf = STICKY_COLORS.find((c) => c.id === stickyColorId) ?? STICKY_COLORS[0];
      ctx.fillStyle = conf.bg;
      ctx.fillRect(el.x, el.y, el.width, el.height);
    } else if (el.content.type === "latex") {
      ctx.fillStyle = el.content.color;
      ctx.globalAlpha = 0.5;
      ctx.fillRect(el.x + el.width * 0.1, el.y + el.height * 0.3, el.width * 0.8, el.height * 0.4);
      ctx.globalAlpha = 1;
    } else if (el.content.type === "image") {
      ctx.fillStyle = "rgba(120,120,120,0.18)";
      ctx.fillRect(el.x, el.y, el.width, el.height);
    }
    // Text thumbnails: draw a couple of light gray placeholder lines
    if (el.content.type === "text") {
      ctx.strokeStyle = "rgba(90,100,95,0.5)";
      ctx.lineWidth = Math.max(1, el.content.fontSize * 0.07);
      const lines = Math.max(1, Math.min(4, Math.round(el.height / (el.content.fontSize * 1.5))));
      for (let i = 0; i < lines; i += 1) {
        const y = el.y + el.content.fontSize * (1 + i * 1.5);
        ctx.beginPath();
        ctx.moveTo(el.x + 2, y);
        ctx.lineTo(el.x + el.width * 0.9 - (i === lines - 1 ? el.width * 0.35 : 0), y);
        ctx.stroke();
      }
    }
  }

  return canvas.toDataURL("image/jpeg", 0.72);
}
