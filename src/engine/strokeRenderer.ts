import type { StrokeData } from "./types";

// ============================================================================
// Stroke rendering — ballpoint / fountain / pencil / highlighter / shapes.
// All drawing happens in world coordinates (the caller sets the CTM).
//
// TRANSPARENCY CORRECTNESS (the "dark dots" fix):
// The old engine stroked every segment separately with globalAlpha < 1, so
// each round cap overlapped the next segment and the alpha compounded
// (1-(1-0.55)^2 = 0.80) producing dark beads along the line. Two root fixes:
//   (a) Uniform-width ink (ballpoint, highlighter, shapes) is traced as ONE
//       continuous path and stroked exactly ONCE — a single stroke() call can
//       never double-blend alpha at internal joints.
//   (b) Variable-width ink (fountain, pencil) is drawn into a reusable
//       offscreen stroke buffer at FULL opacity (overlaps are invisible at
//       alpha 1.0) and composited onto the target in one drawImage() carrying
//       the stroke opacity/blend — the Offscreen Stroke Compositing Buffer.
// drawStroke() is shared by the live layer, the committed ink layer, page
// thumbnails and PNG/PDF export, so the artifact cannot appear anywhere.
// ============================================================================

const patternCache = new WeakMap<CanvasRenderingContext2D, Map<string, CanvasPattern | null>>();

/** Builds (and caches) a grainy graphite pattern for the pencil, per color. */
function getPencilPattern(ctx: CanvasRenderingContext2D, color: string): CanvasPattern | null {
  let byColor = patternCache.get(ctx);
  if (!byColor) {
    byColor = new Map();
    patternCache.set(ctx, byColor);
  }
  const cached = byColor.get(color);
  if (cached !== undefined) return cached;

  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const cx = c.getContext("2d");
  if (!cx) {
    byColor.set(color, null);
    return null;
  }
  cx.clearRect(0, 0, 64, 64);
  for (let i = 0; i < 1100; i += 1) {
    const x = Math.random() * 64;
    const y = Math.random() * 64;
    const a = 0.08 + Math.random() * 0.45;
    const size = 0.6 + Math.random() * 1.3;
    cx.fillStyle = withAlpha(color, a);
    cx.fillRect(x, y, size, size);
  }
  const pattern = ctx.createPattern(c, "repeat");
  byColor.set(color, pattern);
  return pattern;
}

function withAlpha(hex: string, alpha: number): string {
  const m = hex.replace("#", "");
  const full = m.length === 3 ? m.split("").map((ch) => ch + ch).join("") : m.slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  return `rgba(${r},${g},${b},${alpha})`;
}

/** Smooths a path through points using quadratic curves between midpoints. */
function traceSmoothPath(ctx: CanvasRenderingContext2D, pts: number[][]): void {
  if (pts.length === 0) return;
  if (pts.length === 1) {
    const [x, y] = pts[0];
    ctx.moveTo(x, y);
    ctx.lineTo(x + 0.01, y);
    return;
  }
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i += 1) {
    const xc = (pts[i][0] + pts[i + 1][0]) / 2;
    const yc = (pts[i][1] + pts[i + 1][1]) / 2;
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], xc, yc);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last[0], last[1]);
}

// ---------------------------------------------------------------------------
// Offscreen Stroke Compositing Buffer
// ---------------------------------------------------------------------------

/**
 * Reusable offscreen canvas (kept for the engine's lifetime — never
 * re-allocated per frame) that renders one stroke at full opacity and
 * composites it onto the target with the stroke's real opacity/blend mode.
 * The buffer is sized to the stroke's on-screen bounding box, so compositing
 * stays cheap even when the viewport is huge.
 */
export class StrokeBuffer {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;

  private ensure(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
    if (!this.canvas) {
      if (typeof document === "undefined") return null;
      this.canvas = document.createElement("canvas");
      this.ctx = this.canvas.getContext("2d");
    }
    if (!this.ctx || !this.canvas) return null;
    return { canvas: this.canvas, ctx: this.ctx };
  }

  /** Returns the buffer context (creating it if needed) — used so pencil
   *  grain patterns are created on the context that actually paints them. */
  context(): CanvasRenderingContext2D | null {
    const e = this.ensure();
    return e ? e.ctx : null;
  }

  /**
   * Renders `stroke` opaquely into the buffer using the target's current
   * transform, then composites it onto `target` in a single drawImage().
   * The target's active clip (page bounds) is preserved because save/restore
   * keeps the device-space clip region intact.
   */
  composite(
    target: CanvasRenderingContext2D,
    stroke: StrokeData,
    alpha: number,
    drawOpaque: (bctx: CanvasRenderingContext2D) => void
  ): void {
    const e = this.ensure();
    if (!e) {
      // No offscreen support (SSR edge case) — fall back to a direct draw.
      target.save();
      target.globalAlpha = alpha;
      drawOpaque(target);
      target.restore();
      return;
    }
    const m = target.getTransform();
    const scale = Math.abs(m.a) || 1;

    // Stroke bbox in device pixels (+ margin for width/round caps).
    const pad = stroke.width * scale + 6;
    const bx0 = stroke.bbox.minX * m.a + m.e - pad;
    const by0 = stroke.bbox.minY * m.a + m.f - pad;
    const bx1 = stroke.bbox.maxX * m.a + m.e + pad;
    const by1 = stroke.bbox.maxY * m.a + m.f + pad;
    const x0 = Math.floor(bx0);
    const y0 = Math.floor(by0);
    const w = Math.max(1, Math.min(4096, Math.ceil(bx1) - x0));
    const h = Math.max(1, Math.min(4096, Math.ceil(by1) - y0));

    if (e.canvas.width !== w || e.canvas.height !== h) {
      e.canvas.width = w;
      e.canvas.height = h;
    }
    e.ctx.setTransform(1, 0, 0, 1, 0, 0);
    e.ctx.clearRect(0, 0, w, h);
    // Same world transform as the target, shifted so the bbox lands at 0,0.
    e.ctx.setTransform(m.a, m.b, m.c, m.d, m.e - x0, m.f - y0);
    e.ctx.globalAlpha = 1;
    e.ctx.globalCompositeOperation = "source-over";
    drawOpaque(e.ctx);

    target.save();
    target.setTransform(1, 0, 0, 1, 0, 0);
    target.globalAlpha = alpha;
    target.globalCompositeOperation = stroke.blendMode || "source-over";
    target.drawImage(e.canvas, x0, y0);
    target.restore();
  }
}

// ---------------------------------------------------------------------------
// Geometry renderers — each draws ONE stroke at the caller's alpha/blend
// ---------------------------------------------------------------------------

function ballpointDot(ctx: CanvasRenderingContext2D, stroke: StrokeData): void {
  const p = stroke.points[0];
  ctx.fillStyle = stroke.color;
  ctx.beginPath();
  ctx.arc(p[0], p[1], Math.max(0.4, stroke.width * 0.5), 0, Math.PI * 2);
  ctx.fill();
}

/** Solution (a): one continuous path, one stroke() — for opacity < 100%. */
function drawBallpointSinglePath(ctx: CanvasRenderingContext2D, stroke: StrokeData): void {
  const pts = stroke.points;
  ctx.strokeStyle = stroke.color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (pts.length === 1) {
    ballpointDot(ctx, stroke);
    return;
  }
  // Mean EMA width keeps the pressure feel without per-segment alpha seams.
  let w = stroke.width * (0.85 + 0.3 * (pts[0][2] ?? 0.5));
  let acc = w;
  for (let i = 1; i < pts.length; i += 1) {
    const p = pts[i][2] ?? 0.5;
    w = w + (stroke.width * (0.85 + 0.3 * p) - w) * 0.55;
    acc += w;
  }
  ctx.lineWidth = Math.max(0.4, acc / Math.max(1, pts.length - 1));
  ctx.beginPath();
  traceSmoothPath(ctx, pts);
  ctx.stroke();
}

/** Fully-opaque ballpoint: per-segment pressure widths (safe at alpha 1). */
function drawBallpointSegments(ctx: CanvasRenderingContext2D, stroke: StrokeData): void {
  const pts = stroke.points;
  ctx.strokeStyle = stroke.color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (pts.length === 1) {
    ballpointDot(ctx, stroke);
    return;
  }
  let prevW = stroke.width * (0.85 + 0.3 * (pts[0][2] ?? 0.5));
  for (let i = 1; i < pts.length; i += 1) {
    const p = pts[i][2] ?? 0.5;
    const targetW = stroke.width * (0.85 + 0.3 * p);
    const w = prevW + (targetW - prevW) * 0.55; // light EMA to avoid jitter
    prevW = w;
    ctx.lineWidth = w;
    ctx.beginPath();
    if (i === 1) {
      ctx.moveTo(pts[0][0], pts[0][1]);
    } else {
      const mid0 = [(pts[i - 2][0] + pts[i - 1][0]) / 2, (pts[i - 2][1] + pts[i - 1][1]) / 2];
      ctx.moveTo(mid0[0], mid0[1]);
    }
    const mid1 = [(pts[i - 1][0] + pts[i][0]) / 2, (pts[i - 1][1] + pts[i][1]) / 2];
    ctx.quadraticCurveTo(pts[i - 1][0], pts[i - 1][1], mid1[0], mid1[1]);
    ctx.stroke();
  }
}

function drawFountain(ctx: CanvasRenderingContext2D, stroke: StrokeData): void {
  const pts = stroke.points;
  if (pts.length < 2) {
    if (pts.length === 1) {
      ctx.fillStyle = stroke.color;
      ctx.beginPath();
      ctx.arc(pts[0][0], pts[0][1], stroke.width / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }
  // Build dynamic polygon: offset points along normals by radius(pressure)
  const baseR = stroke.width / 2;
  const n = pts.length;
  const taperLen = Math.max(2, Math.min(5, Math.floor(n * 0.18)));
  const radiusAt = (i: number): number => {
    const p = pts[i][2] ?? 0.5;
    let r = baseR * (0.55 + 0.9 * p);
    const startT = Math.min(1, i / taperLen);
    const endT = Math.min(1, (n - 1 - i) / taperLen);
    r *= 0.15 + 0.85 * Math.min(startT, endT);
    return Math.max(r, baseR * 0.08);
  };
  const right: Array<[number, number]> = [];
  const left: Array<[number, number]> = [];
  for (let i = 0; i < n; i += 1) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(n - 1, i + 1)];
    let dx = next[0] - prev[0];
    let dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    const r = radiusAt(i);
    right.push([pts[i][0] - dy * r, pts[i][1] + dx * r]);
    left.push([pts[i][0] + dy * r, pts[i][1] - dx * r]);
  }
  ctx.fillStyle = stroke.color;
  ctx.beginPath();
  ctx.moveTo(right[0][0], right[0][1]);
  for (let i = 1; i < n; i += 1) ctx.lineTo(right[i][0], right[i][1]);
  for (let i = n - 1; i >= 0; i -= 1) ctx.lineTo(left[i][0], left[i][1]);
  ctx.closePath();
  ctx.fill();
}

function drawPencil(ctx: CanvasRenderingContext2D, stroke: StrokeData, pattern: CanvasPattern | null): void {
  const pts = stroke.points;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (pattern) {
    ctx.strokeStyle = pattern;
  } else {
    ctx.strokeStyle = withAlpha(stroke.color, 0.55);
  }
  if (pts.length === 1) {
    ctx.lineWidth = stroke.width;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    ctx.lineTo(pts[0][0] + 0.01, pts[0][1]);
    ctx.stroke();
    return;
  }
  for (let i = 1; i < pts.length; i += 1) {
    ctx.lineWidth = stroke.width * (0.8 + 0.4 * (pts[i][2] ?? 0.5));
    ctx.beginPath();
    if (i === 1) {
      ctx.moveTo(pts[0][0], pts[0][1]);
    } else {
      const mid0 = [(pts[i - 2][0] + pts[i - 1][0]) / 2, (pts[i - 2][1] + pts[i - 1][1]) / 2];
      ctx.moveTo(mid0[0], mid0[1]);
    }
    const mid1 = [(pts[i - 1][0] + pts[i][0]) / 2, (pts[i - 1][1] + pts[i][1]) / 2];
    ctx.quadraticCurveTo(pts[i - 1][0], pts[i - 1][1], mid1[0], mid1[1]);
    ctx.stroke();
  }
}

function drawHighlighter(ctx: CanvasRenderingContext2D, stroke: StrokeData): void {
  const pts = stroke.points;
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = stroke.width;
  ctx.lineCap = "butt";
  ctx.lineJoin = "round";
  ctx.beginPath();
  if (pts.length === 1) {
    ctx.moveTo(pts[0][0], pts[0][1]);
    ctx.lineTo(pts[0][0] + 0.5, pts[0][1]);
  } else {
    traceSmoothPath(ctx, pts);
  }
  ctx.stroke();
}

function drawShape(ctx: CanvasRenderingContext2D, stroke: StrokeData): void {
  const pts = stroke.points;
  if (pts.length < 2) return;
  const kind = stroke.shape?.kind ?? "line";
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = stroke.width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  if (kind === "ellipse" && stroke.shape?.closed) {
    // Draw a true ellipse through the sampled points' bbox
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      if (p[0] < minX) minX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] > maxY) maxY = p[1];
    }
    ctx.ellipse((minX + maxX) / 2, (minY + maxY) / 2, (maxX - minX) / 2, (maxY - minY) / 2, 0, 0, Math.PI * 2);
  } else {
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
    if (stroke.shape?.closed) ctx.closePath();
  }
  if (kind === "arrow") {
    // Arrowhead lives in the SAME path (one stroke() call — no alpha seam
    // where the head meets the shaft at <100% opacity).
    const p2 = pts[pts.length - 1];
    const p1 = pts[pts.length - 2];
    const angle = Math.atan2(p2[1] - p1[1], p2[0] - p1[0]);
    const headLen = Math.max(10, stroke.width * 3.4);
    const a1 = angle + Math.PI * 0.82;
    const a2 = angle - Math.PI * 0.82;
    ctx.moveTo(p2[0] + Math.cos(a1) * headLen, p2[1] + Math.sin(a1) * headLen);
    ctx.lineTo(p2[0], p2[1]);
    ctx.lineTo(p2[0] + Math.cos(a2) * headLen, p2[1] + Math.sin(a2) * headLen);
  }
  ctx.stroke();
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface StrokeRenderParams {
  ctx: CanvasRenderingContext2D;
  stroke: StrokeData;
  /** Offscreen compositing buffer — required for artifact-free variable-width
   *  ink (fountain/pencil). Engines pass their shared instance. */
  buffer?: StrokeBuffer | null;
}

/** Renders one committed or in-progress stroke onto a canvas layer. */
export function drawStroke({ ctx, stroke, buffer }: StrokeRenderParams): void {
  const blend = stroke.blendMode || "source-over";
  const transparent = stroke.opacity < 0.999 || blend !== "source-over";

  switch (stroke.toolType) {
    case "ballpoint": {
      if (transparent) {
        // (a) Single continuous path + single stroke() at the stroke's alpha.
        ctx.save();
        ctx.globalAlpha = stroke.opacity;
        ctx.globalCompositeOperation = blend;
        drawBallpointSinglePath(ctx, stroke);
        ctx.restore();
      } else {
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = blend;
        drawBallpointSegments(ctx, stroke);
        ctx.restore();
      }
      break;
    }
    case "fountain": {
      if (transparent && buffer) {
        // (b) Variable-width polygon → offscreen buffer at alpha 1.0.
        buffer.composite(ctx, stroke, stroke.opacity, (bctx) => drawFountain(bctx, stroke));
      } else {
        ctx.save();
        ctx.globalAlpha = stroke.opacity;
        ctx.globalCompositeOperation = blend;
        drawFountain(ctx, stroke);
        ctx.restore();
      }
      break;
    }
    case "pencil": {
      // Pressure/tilt modulated translucency — repeated strokes darken naturally.
      const drawCtx = buffer ? buffer.context() ?? ctx : ctx;
      const pattern = getPencilPattern(drawCtx, stroke.color);
      const avgP = stroke.points.reduce((s, p) => s + (p[2] ?? 0.5), 0) / Math.max(1, stroke.points.length);
      const alpha = pattern
        ? Math.min(1, stroke.opacity * (0.5 + 0.42 * avgP) * 1.35)
        : stroke.opacity;
      if (buffer) {
        // (b) The grain pattern is per-segment — always composite through the
        // buffer so overlapping grains never double-darken.
        buffer.composite(ctx, stroke, alpha, (bctx) =>
          drawPencil(bctx, stroke, getPencilPattern(bctx, stroke.color))
        );
      } else {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.globalCompositeOperation = blend;
        drawPencil(ctx, stroke, pattern);
        ctx.restore();
      }
      break;
    }
    case "highlighter": {
      // (a) Already one continuous path + one stroke().
      ctx.save();
      ctx.globalAlpha = stroke.opacity;
      ctx.globalCompositeOperation = blend === "screen" ? "screen" : "multiply";
      drawHighlighter(ctx, stroke);
      ctx.restore();
      break;
    }
    case "shape":
    default: {
      // (a) One path (arrowhead included) + one stroke().
      ctx.save();
      ctx.globalAlpha = stroke.opacity;
      ctx.globalCompositeOperation = blend;
      drawShape(ctx, stroke);
      ctx.restore();
      break;
    }
  }
}
