import type { ShapeKind, StrokeShape } from "./types";
import { rdpSimplify } from "./geometry";

// ============================================================================
// Hold-to-Snap smart shape recognition (450ms dwell) + manual shape helpers.
// ============================================================================

export interface RecognizedShape {
  kind: ShapeKind;
  closed: boolean;
  points: number[][];
}

/** Samples an ellipse outline into polyline points. */
export function sampleEllipse(cx: number, cy: number, rx: number, ry: number, n = 64): number[][] {
  const pts: number[][] = [];
  for (let i = 0; i <= n; i += 1) {
    const angle = (i / n) * Math.PI * 2;
    pts.push([cx + rx * Math.cos(angle), cy + ry * Math.sin(angle), 0.5]);
  }
  return pts;
}

export function sampleRect(minX: number, minY: number, maxX: number, maxY: number): number[][] {
  return [
    [minX, minY, 0.5],
    [maxX, minY, 0.5],
    [maxX, maxY, 0.5],
    [minX, maxY, 0.5],
    [minX, minY, 0.5],
  ];
}

export function sampleLine(x1: number, y1: number, x2: number, y2: number): number[][] {
  return [
    [x1, y1, 0.5],
    [x2, y2, 0.5],
  ];
}

function bboxOf(points: number[][]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p[0] < minX) minX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] > maxY) maxY = p[1];
  }
  return { minX, minY, maxX, maxY };
}

/**
 * Recognizes a finished freehand stroke as a perfect geometric shape.
 * Returns null when the stroke doesn't resemble any supported shape.
 */
export function recognizeShape(points: number[][]): RecognizedShape | null {
  if (points.length < 6) return null;
  const first = points[0];
  const last = points[points.length - 1];
  const bbox = bboxOf(points);
  const diag = Math.hypot(bbox.maxX - bbox.minX, bbox.maxY - bbox.minY);
  if (diag < 24) return null;

  // --- 1. Straight line? Max deviation from the start→end line < 8% of length
  const len = Math.hypot(last[0] - first[0], last[1] - first[1]);
  if (len > 30) {
    let maxDev = 0;
    for (const p of points) {
      const nx = last[0] - first[0];
      const ny = last[1] - first[1];
      const denom = len || 1;
      const d = Math.abs((p[0] - first[0]) * ny - (p[1] - first[1]) * nx) / denom;
      if (d > maxDev) maxDev = d;
    }
    if (maxDev < len * 0.08) {
      return { kind: "line", closed: false, points: sampleLine(first[0], first[1], last[0], last[1]) };
    }
  }

  // --- 2. Closed shape? start-end distance < 20% of bbox diagonal
  const startEnd = Math.hypot(last[0] - first[0], last[1] - first[1]);
  if (startEnd > diag * 0.2) return null;

  // Simplify with RDP
  const simplified = rdpSimplify(points, diag * 0.06);
  const unique: number[][] = [];
  for (const p of simplified) {
    const prev = unique[unique.length - 1];
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > diag * 0.04) {
      unique.push(p);
    }
  }

  // --- 3 vertices → triangle
  if (unique.length === 3) {
    return {
      kind: "triangle",
      closed: true,
      points: [...unique, unique[0]],
    };
  }

  // --- 4 vertices → rectangle
  if (unique.length === 4) {
    const { minX, minY, maxX, maxY } = bboxOf(unique);
    return { kind: "rect", closed: true, points: sampleRect(minX, minY, maxX, maxY) };
  }

  // --- >=5 vertices + low radius variance → ellipse / circle
  if (unique.length >= 5) {
    const cx = (bbox.minX + bbox.maxX) / 2;
    const cy = (bbox.minY + bbox.maxY) / 2;
    const radii = points.map((p) => Math.hypot(p[0] - cx, p[1] - cy));
    const meanR = radii.reduce((s, r) => s + r, 0) / radii.length;
    if (meanR < 8) return null;
    const variance = radii.reduce((s, r) => s + (r - meanR) ** 2, 0) / radii.length;
    const stdDev = Math.sqrt(variance);
    if (stdDev < meanR * 0.14) {
      const rx = (bbox.maxX - bbox.minX) / 2;
      const ry = (bbox.maxY - bbox.minY) / 2;
      return { kind: "ellipse", closed: true, points: sampleEllipse(cx, cy, rx, ry) };
    }
  }

  return null;
}

/** True while the pointer is dwelling still (no >4px movement) — engine drives the timer. */
export const HOLD_TO_SNAP_MS = 450;

export interface ShapeDragParams {
  kind: ShapeKind;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  shift: boolean;
}

/** Live preview points for the manual shape tool. */
export function shapeFromDrag({ kind, ax, ay, bx, by, shift }: ShapeDragParams): {
  points: number[][];
  closed: boolean;
} {
  if (shift) {
    const dx = bx - ax;
    const dy = by - ay;
    if (kind === "line" || kind === "arrow") {
      // Snap to 45° increments
      const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      const len = Math.hypot(dx, dy);
      bx = ax + Math.cos(angle) * len;
      by = ay + Math.sin(angle) * len;
    } else {
      // Square / circle constraint
      const size = Math.max(Math.abs(dx), Math.abs(dy));
      bx = ax + Math.sign(dx || 1) * size;
      by = ay + Math.sign(dy || 1) * size;
    }
  }
  switch (kind) {
    case "line":
      return { points: sampleLine(ax, ay, bx, by), closed: false };
    case "arrow":
      return { points: sampleLine(ax, ay, bx, by), closed: false };
    case "rect": {
      const minX = Math.min(ax, bx);
      const maxX = Math.max(ax, bx);
      const minY = Math.min(ay, by);
      const maxY = Math.max(ay, by);
      return { points: sampleRect(minX, minY, maxX, maxY), closed: true };
    }
    case "ellipse": {
      const cx = (ax + bx) / 2;
      const cy = (ay + by) / 2;
      return {
        points: sampleEllipse(cx, cy, Math.abs(bx - ax) / 2, Math.abs(by - ay) / 2),
        closed: true,
      };
    }
    case "triangle": {
      const minX = Math.min(ax, bx);
      const maxX = Math.max(ax, bx);
      const maxY = Math.max(ay, by);
      const topX = (minX + maxX) / 2;
      return {
        points: [
          [topX, ay, 0.5],
          [minX, maxY, 0.5],
          [maxX, maxY, 0.5],
          [topX, ay, 0.5],
        ],
        closed: true,
      };
    }
    default:
      return { points: sampleLine(ax, ay, bx, by), closed: false };
  }
}

/** Shape kind metadata for rendering arrowheads etc. */
export function shapeMeta(kind: ShapeKind, closed: boolean): StrokeShape {
  return { kind, closed };
}
