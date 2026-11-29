import { computeBBox } from "@/db/rows";
import type { BBox, ElementData, StrokeData } from "./types";

// ============================================================================
// Ink Beautifier — pure client-side geometric cleanup of handwritten pages
// (works fully offline). Mode A of the Page Beautifier:
//   1. Line clustering   — group strokes into words, words into text lines.
//   2. De-skew           — linear regression per line; rotate by -theta so
//                          slanted lines become perfectly straight (1°–18°).
//   3. Baseline & margin snap — uniform line pitch, aligned start margin,
//                          gentle height normalization (±20%).
//   4. Element grid      — text/latex/image boxes aligned without overlapping.
// The stroke data (points) is transformed — words are never altered.
// ============================================================================

export interface InkBeautifyStats {
  lines: number;
  deskewedLines: number;
  snappedLines: number;
  movedElements: number;
}

export interface InkBeautifyResult {
  strokes: StrokeData[];
  elements: ElementData[];
  stats: InkBeautifyStats;
}

interface Word {
  strokes: StrokeData[];
  bbox: BBox;
}

interface Line {
  words: Word[];
  strokes: StrokeData[];
  bbox: BBox;
  centerY: number;
}

const DEG = Math.PI / 180;

function unionBBox(a: BBox, b: BBox): BBox {
  return {
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
  };
}

function inflate(b: BBox, dx: number, dy: number): BBox {
  return { minX: b.minX - dx, minY: b.minY - dy, maxX: b.maxX + dx, maxY: b.maxY + dy };
}

function overlap1D(aMin: number, aMax: number, bMin: number, bMax: number): number {
  return Math.max(0, Math.min(aMax, bMax) - Math.max(aMin, bMin));
}

// ---------------------------------------------------------------------------
// 1. Word + line clustering
// ---------------------------------------------------------------------------

function clusterWords(strokes: StrokeData[]): Word[] {
  const sorted = [...strokes].sort((a, b) => a.bbox.minX - b.bbox.minX);
  const words: Word[] = [];
  const used = new Set<string>();
  for (const stroke of sorted) {
    if (used.has(stroke.id)) continue;
    const word: Word = { strokes: [stroke], bbox: { ...stroke.bbox } };
    used.add(stroke.id);
    // Grow: any stroke whose inflated bbox touches the word bbox joins it.
    let grew = true;
    while (grew) {
      grew = false;
      for (const other of sorted) {
        if (used.has(other.id)) continue;
        const touch = inflate(word.bbox, 18, 4);
        if (
          other.bbox.minX <= touch.maxX &&
          other.bbox.maxX >= touch.minX &&
          overlap1D(other.bbox.minY, other.bbox.maxY, word.bbox.minY, word.bbox.maxY) >
            0.3 * Math.min(other.bbox.maxY - other.bbox.minY, word.bbox.maxY - word.bbox.minY)
        ) {
          word.strokes.push(other);
          word.bbox = unionBBox(word.bbox, other.bbox);
          used.add(other.id);
          grew = true;
        }
      }
    }
    words.push(word);
  }
  return words;
}

function clusterLines(words: Word[]): Line[] {
  const sorted = [...words].sort((a, b) => (a.bbox.minY + a.bbox.maxY) / 2 - (b.bbox.minY + b.bbox.maxY) / 2);
  const lines: Line[] = [];
  for (const word of sorted) {
    const wordH = Math.max(1, word.bbox.maxY - word.bbox.minY);
    const wordCy = (word.bbox.minY + word.bbox.maxY) / 2;
    let best: Line | null = null;
    let bestDist = Infinity;
    for (const line of lines) {
      const lineH = Math.max(1, line.bbox.maxY - line.bbox.minY);
      const ov = overlap1D(word.bbox.minY, word.bbox.maxY, line.bbox.minY, line.bbox.maxY);
      const enough = ov > 0.35 * Math.min(wordH, lineH);
      const dist = Math.abs(wordCy - line.centerY);
      if (enough && dist < bestDist) {
        best = line;
        bestDist = dist;
      }
    }
    if (best) {
      best.words.push(word);
      best.strokes.push(...word.strokes);
      best.bbox = unionBBox(best.bbox, word.bbox);
      best.centerY =
        best.words.reduce((s, w) => s + (w.bbox.minY + w.bbox.maxY) / 2, 0) / best.words.length;
    } else {
      lines.push({
        words: [word],
        strokes: [...word.strokes],
        bbox: { ...word.bbox },
        centerY: wordCy,
      });
    }
  }
  lines.sort((a, b) => a.centerY - b.centerY);
  return lines;
}

// ---------------------------------------------------------------------------
// 2. De-skew (linear regression over stroke centers, rotate by -theta)
// ---------------------------------------------------------------------------

function deskewLine(line: Line): boolean {
  const cx = (line.bbox.minX + line.bbox.maxX) / 2;
  const cy = line.centerY;
  // Least squares over sample points: stroke centers when there are many
  // strokes, otherwise the raw polyline points (a single-stroke line still
  // carries the slant signal in its points).
  let n = 0;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  const addPoint = (px: number, py: number, w: number) => {
    n += w;
    sx += px * w;
    sy += py * w;
    sxx += px * px * w;
    sxy += px * py * w;
  };
  if (line.strokes.length >= 2) {
    for (const s of line.strokes) {
      const w = Math.max(1, s.points.length);
      addPoint((s.bbox.minX + s.bbox.maxX) / 2, (s.bbox.minY + s.bbox.maxY) / 2, w);
    }
  } else {
    for (const s of line.strokes) {
      const step = Math.max(1, Math.floor(s.points.length / 24));
      for (let i = 0; i < s.points.length; i += step) {
        addPoint(s.points[i][0], s.points[i][1], 1);
      }
    }
  }
  if (n < 4) return false;
  const denom = n * sxx - sx * sx;
  if (Math.abs(denom) < 1e-6) return false;
  const slope = (n * sxy - sx * sy) / denom;
  const theta = Math.atan(slope);
  const deg = Math.abs(theta) / DEG;
  if (deg < 1 || deg > 18) return false; // already straight, or not really a text line
  const cos = Math.cos(-theta);
  const sin = Math.sin(-theta);
  for (const s of line.strokes) {
    for (const p of s.points) {
      const dx = p[0] - cx;
      const dy = p[1] - cy;
      p[0] = cx + dx * cos - dy * sin;
      p[1] = cy + dx * sin + dy * cos;
    }
  }
  line.bbox = line.strokes.reduce((acc, s) => unionBBox(acc, s.bbox), { ...line.strokes[0].bbox });
  return true;
}

// ---------------------------------------------------------------------------
// 3. Baseline & margin snap
// ---------------------------------------------------------------------------

interface SnapResult {
  snappedLines: number;
}

function snapLines(page: { width: number; height: number; direction: "rtl" | "ltr" }, lines: Line[]): SnapResult {
  if (lines.length === 0) return { snappedLines: 0 };
  const margin = 72;
  const endX = page.width - margin;

  // Per-line geometry after de-skew (recomputed from points)
  const lineInfo = lines.map((line) => {
    let minY = Infinity;
    let maxY = -Infinity;
    let minX = Infinity;
    let maxX = -Infinity;
    for (const s of line.strokes) {
      for (const p of s.points) {
        if (p[1] < minY) minY = p[1];
        if (p[1] > maxY) maxY = p[1];
        if (p[0] < minX) minX = p[0];
        if (p[0] > maxX) maxX = p[0];
      }
    }
    return { minY, maxY, minX, maxX, h: Math.max(1, maxY - minY) };
  });

  // Uniform pitch: derive from the median gap, clamped to a sane band.
  const gaps: number[] = [];
  for (let i = 1; i < lineInfo.length; i += 1) {
    gaps.push(lineInfo[i].maxY - lineInfo[i - 1].maxY);
  }
  gaps.sort((a, b) => a - b);
  const medianGap = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 32;
  const pitch = Math.min(48, Math.max(24, medianGap || 32));

  // Height normalization reference (median height)
  const heights = lineInfo.map((i) => i.h).sort((a, b) => a - b);
  const medianH = heights[Math.floor(heights.length / 2)] || 24;

  // Dominant start edge (RTL: right side, LTR: left side)
  const starts = lineInfo.map((i) => (page.direction === "rtl" ? i.maxX : i.minX));
  starts.sort((a, b) => a - b);
  const dominantStart = starts[Math.floor(starts.length / 2)];
  const targetStart = page.direction === "rtl" ? Math.min(dominantStart, endX) : Math.max(dominantStart, margin);

  let snapped = 0;
  let prevBaseline = lineInfo[0].maxY;
  for (let i = 0; i < lines.length; i += 1) {
    const info = lineInfo[i];
    const line = lines[i];

    // Vertical: keep the first baseline, quantize following gaps to the pitch
    // (paragraph breaks — gaps ≥ 1.6×pitch — round to two pitches).
    let targetBaseline = info.maxY;
    if (i > 0) {
      const gap = info.maxY - prevBaseline;
      const units = Math.max(1, Math.round(gap / pitch));
      targetBaseline = prevBaseline + units * pitch;
    }
    // Clamp inside the page margins
    targetBaseline = Math.min(page.height - margin, Math.max(margin + info.h, targetBaseline));

    // Horizontal: snap the start edge to the dominant margin
    const currentStart = page.direction === "rtl" ? info.maxX : info.minX;
    let dx = targetStart - currentStart;
    if (page.direction === "rtl") {
      // Keep the far (left) edge of the line on the paper
      if (info.minX + dx < margin - 40) dx = Math.max(dx, margin - 40 - info.minX);
    } else {
      if (info.maxX + dx > endX + 40) dx = Math.min(dx, endX + 40 - info.maxX);
    }
    const dy = targetBaseline - info.maxY;

    // Height normalization (±20% toward the median) — skip a clearly bigger title line.
    let scale = 1;
    const isTitle = i === 0 && info.h > medianH * 1.4;
    if (!isTitle && medianH > 4) {
      const raw = medianH / info.h;
      scale = Math.min(1.2, Math.max(0.8, raw));
    }

    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5 || Math.abs(scale - 1) > 0.01) {
      snapped += 1;
      const cx = (info.minX + info.maxX) / 2;
      const cy = (info.minY + info.maxY) / 2;
      for (const s of line.strokes) {
        for (const p of s.points) {
          p[0] = cx + (p[0] - cx) * scale + dx;
          p[1] = cy + (p[1] - cy) * scale + dy;
        }
        s.bbox = computeBBox(s.points, s.width / 2 + 2);
        s.updatedAt = new Date().toISOString();
      }
    }
    prevBaseline = targetBaseline;
  }
  return { snappedLines: snapped };
}

// ---------------------------------------------------------------------------
// 4. Elements — align to the margin grid, push below ink when overlapping
// ---------------------------------------------------------------------------

function alignElements(
  page: { width: number; height: number; direction: "rtl" | "ltr" },
  elements: ElementData[],
  inkBands: Array<{ minX: number; maxX: number; minY: number; maxY: number }>
): ElementData[] {
  const margin = 72;
  const endX = page.width - margin;
  let moved = 0;
  const result = elements.map((el) => {
    let { x, y } = el;
    const next = { ...el, content: structuredClone(el.content) };
    // Snap x to the margin when already close to it
    if (page.direction === "rtl") {
      const rightEdge = x + el.width;
      if (Math.abs(rightEdge - endX) < 48) x = endX - el.width;
      next.x = Math.min(Math.max(x, margin - 30), endX - Math.min(el.width, 100));
    } else {
      if (Math.abs(x - margin) < 48) x = margin;
      next.x = Math.min(Math.max(x, margin - 30), endX - Math.min(el.width, 100));
    }
    // Vertical: never overlap an ink band — but only when the element also
    // overlaps it horizontally (a side column must not push content down).
    for (const band of inkBands) {
      const xOverlap = Math.min(next.x + el.width, band.maxX) - Math.max(next.x, band.minX);
      if (xOverlap <= 0) continue;
      if (overlap1D(y, y + el.height, band.minY, band.maxY) > 0) {
        y = band.maxY + 12;
      }
    }
    if (Math.abs(next.x - el.x) > 0.5 || Math.abs(y - el.y) > 0.5) {
      moved += 1;
      next.y = y;
      next.updatedAt = new Date().toISOString();
    }
    return next;
  });
  void moved;
  return result;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function beautifyInkPage(
  page: { width: number; height: number; direction: "rtl" | "ltr" },
  strokes: StrokeData[],
  elements: ElementData[]
): InkBeautifyResult {
  // Deep-copy strokes — the originals must stay untouched for undo.
  const inkStrokes = strokes
    .filter((s) => s.toolType !== "shape")
    .map((s) => ({ ...s, points: s.points.map((p) => [...p] as number[]), bbox: { ...s.bbox } }));
  const shapeStrokes = strokes.filter((s) => s.toolType === "shape");

  if (inkStrokes.length === 0) {
    return { strokes, elements, stats: { lines: 0, deskewedLines: 0, snappedLines: 0, movedElements: 0 } };
  }

  const words = clusterWords(inkStrokes);
  const lines = clusterLines(words);
  let deskewed = 0;
  for (const line of lines) {
    if (deskewLine(line)) deskewed += 1;
  }
  const { snappedLines } = snapLines(page, lines);

  // Recompute bboxes for every moved stroke
  for (const s of inkStrokes) {
    s.bbox = computeBBox(s.points, s.width / 2 + 2);
  }

  // Ink bands (post-transform) for element alignment
  const inkBands = lines.map((line) => {
    let minY = Infinity;
    let maxY = -Infinity;
    let minX = Infinity;
    let maxX = -Infinity;
    for (const s of line.strokes) {
      minY = Math.min(minY, s.bbox.minY);
      maxY = Math.max(maxY, s.bbox.maxY);
      minX = Math.min(minX, s.bbox.minX);
      maxX = Math.max(maxX, s.bbox.maxX);
    }
    return { minX, maxX, minY, maxY };
  });

  const alignedElements = alignElements(page, elements, inkBands);
  const movedElements = alignedElements.filter(
    (el, i) => el !== elements[i] && (el.x !== elements[i].x || el.y !== elements[i].y)
  ).length;

  return {
    strokes: [...inkStrokes, ...shapeStrokes],
    elements: alignedElements,
    stats: {
      lines: lines.length,
      deskewedLines: deskewed,
      snappedLines,
      movedElements,
    },
  };
}
