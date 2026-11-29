import { drawStroke, StrokeBuffer } from "./strokeRenderer";
import type { BBox, StrokeData } from "./types";

// ============================================================================
// Clean Ink Rasterizer — prepares a handwriting image that is maximally
// readable for AI OCR:
//   • pure white background (no notebook lines, no grid, no UI)
//   • pen ink only — highlighter strokes are skipped (they add noise)
//   • bright ink colors are darkened to #111111 for maximum contrast
//   • high resolution (2x, capped at 2048px) with a safety padding
// The returned bbox is in page coordinates so OCR results can be mapped back
// to the exact spot of the original handwriting.
// ============================================================================

export interface InkSnapshotOptions {
  /** Safety padding around the ink bounding box (page units). Default 32. */
  padding?: number;
  /** Raster scale. Default 2. */
  scale?: number;
  /** Maximum output dimension in pixels. Default 2048. */
  maxDimension?: number;
}

export interface InkSnapshot {
  dataUrl: string;
  /** Crop region in page coordinates (includes padding). */
  bbox: BBox;
  width: number;
  height: number;
}

/** Relative luminance of a hex color (0 = black, 1 = white). */
function luminance(hex: string): number {
  const m = hex.replace("#", "");
  const full =
    m.length === 3
      ? m
          .split("")
          .map((ch) => ch + ch)
          .join("")
      : m.slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/** Builds an OCR-optimized copy of a stroke: full opacity, dark color,
 *  source-over blending. */
function toOcrStroke(stroke: StrokeData): StrokeData {
  const bright = luminance(stroke.color) > 0.55;
  return {
    ...stroke,
    color: bright ? "#111111" : stroke.color,
    opacity: 1,
    blendMode: "source-over",
    width: Math.max(stroke.width, 1.6),
  };
}

/**
 * Rasterizes the given strokes onto a clean white canvas for AI recognition.
 * Returns null when there is nothing to rasterize.
 */
export function rasterizeStrokesForAI(
  strokes: StrokeData[],
  options?: InkSnapshotOptions
): InkSnapshot | null {
  // Highlighter strokes are translucent decorations — skip them for OCR.
  const inkStrokes = strokes.filter((s) => s.toolType !== "highlighter");
  if (inkStrokes.length === 0) return null;

  const padding = options?.padding ?? 32;
  const baseScale = options?.scale ?? 2;
  const maxDimension = options?.maxDimension ?? 2048;

  // 1. Union bounding box of all ink (with stroke width margin)
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of inkStrokes) {
    const margin = s.width / 2 + 2;
    minX = Math.min(minX, s.bbox.minX - margin);
    minY = Math.min(minY, s.bbox.minY - margin);
    maxX = Math.max(maxX, s.bbox.maxX + margin);
    maxY = Math.max(maxY, s.bbox.maxY + margin);
  }
  if (!Number.isFinite(minX)) return null;

  const bbox: BBox = {
    minX: minX - padding,
    minY: minY - padding,
    maxX: maxX + padding,
    maxY: maxY + padding,
  };
  const worldW = Math.max(1, bbox.maxX - bbox.minX);
  const worldH = Math.max(1, bbox.maxY - bbox.minY);

  // 2. High-res canvas (2x, capped)
  const scale = Math.min(baseScale, maxDimension / Math.max(worldW, worldH));
  const outW = Math.max(1, Math.round(worldW * scale));
  const outH = Math.max(1, Math.round(worldH * scale));
  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // 3. Pure white background — no notebook lines, no grid
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, outW, outH);

  // 4. Pen ink only, contrast-maximized
  ctx.setTransform(scale, 0, 0, scale, -bbox.minX * scale, -bbox.minY * scale);
  const buffer = new StrokeBuffer();
  for (const s of inkStrokes) {
    drawStroke({ ctx, stroke: toOcrStroke(s), buffer });
  }

  return {
    dataUrl: canvas.toDataURL("image/png"),
    bbox,
    width: outW,
    height: outH,
  };
}
