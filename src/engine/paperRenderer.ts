import type { Direction, PaperTint, PaperType } from "./types";
import { PAPER_TINTS } from "@/lib/constants";

// ============================================================================
// Procedural paper templates — pure canvas rendering at world coordinates.
// `pxScale` = zoom * devicePixelRatio; use it to keep line widths crisp
// (a "1px" line = 1 / pxScale world units).
// ============================================================================

export interface PaperRenderParams {
  ctx: CanvasRenderingContext2D;
  x: number;
  y: number;
  width: number;
  height: number;
  paperType: PaperType;
  tint: PaperTint;
  direction: Direction;
  pxScale: number;
  /** Pre-loaded background image (PDF page). */
  image?: HTMLImageElement | null;
}

export function renderPaperTemplate(params: PaperRenderParams): void {
  const { ctx, x, y, width, height, paperType, tint, direction, pxScale } = params;
  const colors = PAPER_TINTS[tint];

  // Paper fill
  ctx.save();
  ctx.fillStyle = colors.fill;
  ctx.fillRect(x, y, width, height);

  const lineColor = (alpha = 0.75) => colors.lines + Math.round(alpha * 255 - 1e-6).toString(16).padStart(2, "0");
  const crisp = (v: number) => v + 0.5 / pxScale; // device-pixel alignment
  const lw = (px: number) => px / pxScale;

  ctx.lineCap = "butt";

  switch (paperType) {
    case "blank":
      break;

    case "ruled": {
      ctx.strokeStyle = lineColor(0.8);
      ctx.lineWidth = lw(1);
      const step = 32;
      const startY = y + 80;
      ctx.beginPath();
      for (let wy = startY; wy <= y + height - 16; wy += step) {
        const cy = crisp(wy);
        ctx.moveTo(x + 14, cy);
        ctx.lineTo(x + width - 14, cy);
      }
      ctx.stroke();
      // Margin line on the binding side
      const marginX = direction === "rtl" ? x + width - 72 : x + 72;
      ctx.strokeStyle = "rgba(196, 100, 90, 0.35)";
      ctx.lineWidth = lw(1.4);
      ctx.beginPath();
      ctx.moveTo(crisp(marginX), y + 14);
      ctx.lineTo(crisp(marginX), y + height - 14);
      ctx.stroke();
      break;
    }

    case "grid": {
      const step = 28;
      const startX = x + 28;
      const startY = y + 28;
      ctx.beginPath();
      // Minor lines
      ctx.strokeStyle = lineColor(0.55);
      ctx.lineWidth = lw(0.75);
      for (let wx = startX; wx <= x + width - 8; wx += step) {
        const cx = crisp(wx);
        ctx.moveTo(cx, y + 8);
        ctx.lineTo(cx, y + height - 8);
      }
      for (let wy = startY; wy <= y + height - 8; wy += step) {
        const cy = crisp(wy);
        ctx.moveTo(x + 8, cy);
        ctx.lineTo(x + width - 8, cy);
      }
      ctx.stroke();
      // Major lines (every 5 cells)
      ctx.beginPath();
      ctx.strokeStyle = lineColor(0.95);
      ctx.lineWidth = lw(1.2);
      for (let wx = startX; wx <= x + width - 8; wx += step * 5) {
        const cx = crisp(wx);
        ctx.moveTo(cx, y + 8);
        ctx.lineTo(cx, y + height - 8);
      }
      for (let wy = startY; wy <= y + height - 8; wy += step * 5) {
        const cy = crisp(wy);
        ctx.moveTo(x + 8, cy);
        ctx.lineTo(x + width - 8, cy);
      }
      ctx.stroke();
      break;
    }

    case "dotted": {
      const step = 24;
      ctx.fillStyle = lineColor(0.9);
      const r = Math.max(1.3, 1.2 / pxScale);
      ctx.beginPath();
      for (let wx = x + 24; wx <= x + width - 12; wx += step) {
        for (let wy = y + 24; wy <= y + height - 12; wy += step) {
          ctx.moveTo(wx + r, wy);
          ctx.arc(wx, wy, r, 0, Math.PI * 2);
        }
      }
      ctx.fill();
      break;
    }

    case "cornell": {
      const headerH = 90;
      const summaryH = 140;
      const colX = direction === "rtl" ? x + width * 0.72 : x + 14;
      const colW = direction === "rtl" ? x + width - 14 - colX : x + width * 0.28 - 14 - x;
      // Main ruled area
      const step = 32;
      const startY = y + headerH + 26;
      ctx.strokeStyle = lineColor(0.8);
      ctx.lineWidth = lw(1);
      ctx.beginPath();
      for (let wy = startY; wy <= y + height - summaryH - 12; wy += step) {
        const cy = crisp(wy);
        ctx.moveTo(x + 14, cy);
        ctx.lineTo(x + width - 14, cy);
      }
      ctx.stroke();
      // Header divider
      ctx.strokeStyle = lineColor(1);
      ctx.lineWidth = lw(1.6);
      ctx.beginPath();
      const hy = crisp(y + headerH);
      ctx.moveTo(x + 14, hy);
      ctx.lineTo(x + width - 14, hy);
      ctx.stroke();
      // Keyword column divider
      const divX = direction === "rtl" ? x + width * 0.72 : x + width * 0.28;
      ctx.beginPath();
      const dx = crisp(divX);
      ctx.moveTo(dx, y + headerH);
      ctx.lineTo(dx, y + height - summaryH);
      ctx.stroke();
      // Summary divider
      const sy = crisp(y + height - summaryH);
      ctx.beginPath();
      ctx.moveTo(x + 14, sy);
      ctx.lineTo(x + width - 14, sy);
      ctx.stroke();
      // Summary ruled lines
      ctx.strokeStyle = lineColor(0.55);
      ctx.lineWidth = lw(1);
      ctx.beginPath();
      for (let wy = y + height - summaryH + 28; wy <= y + height - 12; wy += 32) {
        const cy = crisp(wy);
        ctx.moveTo(x + 14, cy);
        ctx.lineTo(x + width - 14, cy);
      }
      ctx.stroke();
      // Column hint text
      ctx.fillStyle = colors.lines + "88";
      ctx.font = `500 ${13 / 1}px var(--font-sans)`;
      ctx.textAlign = direction === "rtl" ? "right" : "left";
      ctx.textBaseline = "top";
      const label = "מילים מפתח";
      ctx.fillText(label, direction === "rtl" ? x + width - 26 : x + 26, y + headerH + 8);
      break;
    }

    case "planner": {
      const pad = 24;
      // Header: date line + weekday line
      ctx.strokeStyle = lineColor(1);
      ctx.lineWidth = lw(1.5);
      ctx.beginPath();
      const hy = crisp(y + pad + 30);
      ctx.moveTo(x + pad, hy);
      ctx.lineTo(x + width - pad, hy);
      ctx.stroke();
      const hy2 = crisp(y + pad + 54);
      ctx.beginPath();
      ctx.moveTo(x + pad, hy2);
      ctx.lineTo(x + width - pad, hy2);
      ctx.stroke();
      // Time column on the end side (left for RTL, right for LTR)
      const timeColW = 64;
      const timeX = direction === "rtl" ? x + pad : x + width - pad - timeColW;
      const notesX = direction === "rtl" ? x + pad + timeColW + 12 : x + pad;
      const notesW = width - pad * 2 - timeColW - 12;
      // Time column divider
      const divX = direction === "rtl" ? x + pad + timeColW + 6 : x + width - pad - timeColW - 6;
      ctx.beginPath();
      const dxv = crisp(divX);
      ctx.moveTo(dxv, y + pad + 78);
      ctx.lineTo(dxv, y + height - 170);
      ctx.stroke();
      // Hour rows
      ctx.fillStyle = colors.lines + "aa";
      ctx.font = "500 12px var(--font-sans)";
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      const rowH = 40;
      let rowY = y + pad + 78 + rowH;
      ctx.strokeStyle = lineColor(0.7);
      ctx.lineWidth = lw(1);
      ctx.beginPath();
      for (let h = 7; h <= 21; h += 1) {
        const cy = crisp(rowY);
        ctx.moveTo(notesX, cy);
        ctx.lineTo(notesX + notesW, cy);
        const label = `${String(h).padStart(2, "0")}:00`;
        ctx.fillText(label, timeX + timeColW / 2, cy - rowH / 2);
        rowY += rowH;
      }
      ctx.stroke();
      // Bottom section: three good things checklist
      const secY = y + height - 140;
      ctx.strokeStyle = lineColor(1);
      ctx.lineWidth = lw(1.5);
      ctx.beginPath();
      const sy = crisp(secY);
      ctx.moveTo(x + pad, sy);
      ctx.lineTo(x + width - pad, sy);
      ctx.stroke();
      ctx.fillStyle = colors.lines;
      ctx.textAlign = direction === "rtl" ? "right" : "left";
      ctx.font = "600 13px var(--font-sans)";
      ctx.fillText("שלושה דברים טובים שקרו היום", direction === "rtl" ? x + width - pad : x + pad, secY + 12);
      ctx.strokeStyle = lineColor(0.8);
      ctx.lineWidth = lw(1.2);
      ctx.beginPath();
      for (let i = 1; i <= 3; i += 1) {
        const cy = crisp(secY + 22 + i * 28);
        const boxX = direction === "rtl" ? x + width - pad - 16 : x + pad;
        ctx.rect(boxX, cy - 6, 12, 12);
        const lineStart = direction === "rtl" ? x + pad : x + pad + 26;
        const lineEnd = direction === "rtl" ? x + width - pad - 26 : x + width - pad;
        ctx.moveTo(lineStart, cy);
        ctx.lineTo(lineEnd, cy);
      }
      ctx.stroke();
      break;
    }

    case "pdf": {
      if (params.image && params.image.complete && params.image.naturalWidth > 0) {
        ctx.drawImage(params.image, x, y, width, height);
      }
      break;
    }

    default:
      break;
  }

  ctx.restore();
}

/** Paper line color for a given tint (used to keep UI chips in sync). */
export function paperLineColor(tint: PaperTint): string {
  return PAPER_TINTS[tint].lines;
}
