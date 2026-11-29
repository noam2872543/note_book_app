"use client";

import { renderPaperTemplate } from "@/engine/paperRenderer";
import { drawStroke, StrokeBuffer } from "@/engine/strokeRenderer";
import type { ElementData, NotebookData, PageData, StrokeData } from "@/engine/types";
import { STICKY_COLORS } from "@/lib/constants";
import { toast } from "sonner";

// ============================================================================
// High-fidelity export: PDF (jsPDF), PNG (2x), .mvbook backup (JSON) + import.
// ============================================================================

export interface PageContentPair {
  strokes: StrokeData[];
  elements: ElementData[];
}

function triggerDownload(blobOrUrl: Blob | string, filename: string): void {
  const url = typeof blobOrUrl === "string" ? blobOrUrl : URL.createObjectURL(blobOrUrl);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (typeof blobOrUrl !== "string") {
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Extracts plain text (with checkbox/bullet markers) from stored HTML. */
function htmlToLines(html: string): string[] {
  const text = html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<span class="mv-check"[^>]*data-checked="1"[^>]*><\/span>/gi, "[✓] ")
    .replace(/<span class="mv-check"[^>]*><\/span>/gi, "[ ] ")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/** Renders a latex element via html-to-image (fallback: mono text). */
async function renderLatexImage(latex: string, color: string): Promise<HTMLImageElement | null> {
  try {
    const katex = (await import("katex")).default;
    const html = katex.renderToString(latex, { throwOnError: false, displayMode: false });
    const host = document.createElement("div");
    host.style.cssText =
      "position:fixed;left:-10000px;top:0;padding:8px;background:transparent;color:" +
      color +
      ";font-size:28px;z-index:-1;";
    host.innerHTML = html;
    document.body.appendChild(host);
    try {
      const { toPng } = await import("html-to-image");
      const dataUrl = await toPng(host, { pixelRatio: 2, backgroundColor: "transparent" });
      return await loadImage(dataUrl);
    } finally {
      host.remove();
    }
  } catch {
    return null;
  }
}

/** Renders one full page (paper + ink + elements) to a canvas at `scale`. */
export async function renderPageToCanvas(
  page: PageData,
  content: PageContentPair,
  direction: "rtl" | "ltr",
  scale = 2
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(page.width * scale);
  canvas.height = Math.round(page.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");
  ctx.setTransform(scale, 0, 0, scale, 0, 0);

  // 1. Paper background (PDF background image or procedural template)
  if (page.paperType === "pdf" && page.backgroundDataUrl) {
    const img = await loadImage(page.backgroundDataUrl);
    if (img) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, page.width, page.height);
      ctx.drawImage(img, 0, 0, page.width, page.height);
    } else {
      renderPaperTemplate({
        ctx,
        x: 0,
        y: 0,
        width: page.width,
        height: page.height,
        paperType: "blank",
        tint: page.paperTint,
        direction,
        pxScale: scale,
      });
    }
  } else {
    renderPaperTemplate({
      ctx,
      x: 0,
      y: 0,
      width: page.width,
      height: page.height,
      paperType: page.paperType,
      tint: page.paperTint,
      direction,
      pxScale: scale,
    });
  }

  // 2. Ink layer (with optical blend modes) — same drawStroke as the live
  // editor (offscreen buffer included) so exported files are dot-free too.
  const strokeBuffer = new StrokeBuffer();
  for (const stroke of content.strokes) {
    drawStroke({ ctx, stroke, buffer: strokeBuffer });
  }

  // 3. Elements
  const latexCache = new Map<string, HTMLImageElement | null>();
  for (const el of content.elements) {
    if (el.content.type === "image") {
      const img = await loadImage(el.content.src);
      if (img) {
        const ratio = Math.min(el.width / img.naturalWidth, el.height / img.naturalHeight);
        const w = img.naturalWidth * ratio;
        const h = img.naturalHeight * ratio;
        ctx.drawImage(img, el.x + (el.width - w) / 2, el.y + (el.height - h) / 2, w, h);
      } else {
        ctx.fillStyle = "rgba(120,120,120,0.15)";
        ctx.fillRect(el.x, el.y, el.width, el.height);
      }
    } else if (el.content.type === "sticky") {
      const stickyColorId = el.content.color;
      const conf = STICKY_COLORS.find((c) => c.id === stickyColorId) ?? STICKY_COLORS[0];
      ctx.save();
      ctx.translate(el.x + el.width / 2, el.y + el.height / 2);
      ctx.rotate((el.rotation * Math.PI) / 180);
      ctx.translate(-el.width / 2, -el.height / 2);
      ctx.fillStyle = conf.bg;
      ctx.shadowColor = "rgba(20,30,25,0.18)";
      ctx.shadowBlur = 14;
      ctx.fillRect(0, 0, el.width, el.height);
      ctx.shadowBlur = 0;
      ctx.fillStyle = conf.ink;
      ctx.font = "14.5px var(--font-sans)";
      ctx.textBaseline = "top";
      ctx.textAlign = "right";
      const lines = wrapText(ctx, el.content.text || "", el.width - 24);
      let y = 12;
      for (const line of lines.slice(0, Math.floor(el.height / 22))) {
        ctx.fillText(line, el.width - 12, y);
        y += 21;
      }
      ctx.restore();
    } else if (el.content.type === "latex") {
      let img = latexCache.get(el.id) ?? (await renderLatexImage(el.content.latex, el.content.color));
      latexCache.set(el.id, img);
      ctx.save();
      ctx.translate(el.x + el.width / 2, el.y + el.height / 2);
      ctx.rotate((el.rotation * Math.PI) / 180);
      if (img) {
        ctx.drawImage(img, -el.width / 2, -el.height / 2, el.width, el.height);
      } else {
        ctx.fillStyle = el.content.color;
        ctx.font = "13px var(--font-mono)";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(el.content.latex, 0, 0);
      }
      ctx.restore();
    } else if (el.content.type === "text") {
      ctx.save();
      ctx.translate(el.x, el.y);
      ctx.rotate((el.rotation * Math.PI) / 180);
      // Beautifier styling: background wash + start/end accent border
      const tc = el.content;
      if (tc.backgroundColor && tc.backgroundColor !== "transparent") {
        ctx.fillStyle = tc.backgroundColor;
        const rad = tc.borderRadius ?? 0;
        if (rad > 0) {
          const r = Math.min(rad, el.width / 2, el.height / 2);
          ctx.beginPath();
          ctx.moveTo(r, 0);
          ctx.arcTo(el.width, 0, el.width, el.height, r);
          ctx.arcTo(el.width, el.height, 0, el.height, r);
          ctx.arcTo(0, el.height, 0, 0, r);
          ctx.arcTo(0, 0, el.width, 0, r);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillRect(0, 0, el.width, el.height);
        }
      }
      if (tc.borderSide && tc.borderSide !== "none" && tc.borderColor) {
        ctx.fillStyle = tc.borderColor;
        const bx = tc.borderSide === "start" ? el.width - 3 : 0;
        ctx.fillRect(bx, 0, 3, el.height);
      }
      ctx.fillStyle = tc.color;
      const weight = tc.fontWeight ?? 400;
      ctx.font = `${weight} ${tc.fontSize}px var(--font-sans)`;
      ctx.textBaseline = "top";
      ctx.textAlign = tc.align === "center" ? "center" : tc.align === "end" ? "left" : "right";
      const pad = tc.padding ?? 2;
      const anchorX = tc.align === "center" ? el.width / 2 : tc.align === "end" ? pad : el.width - pad;
      const lines = htmlToLines(tc.html);
      let y = pad;
      for (const line of lines) {
        const wrapped = wrapText(ctx, line, el.width - pad * 2);
        for (const w of wrapped) {
          ctx.fillText(w, anchorX, y);
          y += tc.fontSize * 1.5;
        }
      }
      ctx.restore();
    }
  }

  return canvas;
}

// ---------------------------------------------------------------------- PDF

export async function exportNotebookToPdf(
  notebook: NotebookData,
  pages: PageData[],
  content: Record<string, PageContentPair>,
  onProgress?: (done: number, total: number) => void
): Promise<void> {
  const { jsPDF } = await import("jspdf");
  let pdf: import("jspdf").jsPDF | null = null;
  const dir = notebook.direction;

  for (let i = 0; i < pages.length; i += 1) {
    const page = pages[i];
    const c = content[page.id] ?? { strokes: [], elements: [] };
    const canvas = await renderPageToCanvas(page, c, dir, 2);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    const orientation = page.width > page.height ? "landscape" : "portrait";
    if (!pdf) {
      pdf = new jsPDF({
        unit: "px",
        format: [page.width, page.height],
        orientation,
        compress: true,
      });
    } else {
      pdf.addPage([page.width, page.height], orientation);
    }
    pdf.addImage(dataUrl, "JPEG", 0, 0, page.width, page.height);
    onProgress?.(i + 1, pages.length);
  }

  if (!pdf) throw new Error("no pages");
  pdf.save(`${notebook.title || "notebook"}.pdf`);
}

// ---------------------------------------------------------------------- PNG

export async function exportPageToPng(
  page: PageData,
  content: PageContentPair,
  direction: "rtl" | "ltr"
): Promise<void> {
  const canvas = await renderPageToCanvas(page, content, direction, 2);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), "image/png"));
  if (!blob) throw new Error("png failed");
  triggerDownload(blob, `page-${page.pageIndex + 1}.png`);
}

// ------------------------------------------------------------------ .mvbook

export interface MvbookFile {
  format: "mvbook";
  version: 1;
  exportedAt: string;
  notebook: {
    title: string;
    cover: NotebookData["cover"];
    defaultPaperType: NotebookData["defaultPaperType"];
    defaultPaperTint: NotebookData["defaultPaperTint"];
    direction: NotebookData["direction"];
    pageSize: NotebookData["pageSize"];
    pageWidth: number;
    pageHeight: number;
  };
  pages: Array<{
    width: number;
    height: number;
    paperType: PageData["paperType"];
    paperTint: PageData["paperTint"];
    backgroundDataUrl: string | null;
    pdfPageNumber: number | null;
    isBookmarked: boolean;
    strokes: StrokeData[];
    elements: ElementData[];
  }>;
}

export async function exportNotebookToMvbook(
  notebook: NotebookData,
  pages: PageData[],
  content: Record<string, PageContentPair>
): Promise<void> {
  const file: MvbookFile = {
    format: "mvbook",
    version: 1,
    exportedAt: new Date().toISOString(),
    notebook: {
      title: notebook.title,
      cover: notebook.cover,
      defaultPaperType: notebook.defaultPaperType,
      defaultPaperTint: notebook.defaultPaperTint,
      direction: notebook.direction,
      pageSize: notebook.pageSize,
      pageWidth: notebook.pageWidth,
      pageHeight: notebook.pageHeight,
    },
    pages: pages.map((p) => ({
      width: p.width,
      height: p.height,
      paperType: p.paperType,
      paperTint: p.paperTint,
      backgroundDataUrl: p.backgroundDataUrl,
      pdfPageNumber: p.pdfPageNumber,
      isBookmarked: p.isBookmarked,
      strokes: (content[p.id]?.strokes ?? []).map((s) => ({ ...s, points: s.points.map((pt) => [...pt]) })),
      elements: (content[p.id]?.elements ?? []).map((e) => structuredClone(e)),
    })),
  };
  const blob = new Blob([JSON.stringify(file)], { type: "application/json" });
  triggerDownload(blob, `${notebook.title || "notebook"}.mvbook`);
}

export async function importMvbookFile(file: File): Promise<string | null> {
  const repo = await import("@/db/repository");
  let parsed: MvbookFile;
  try {
    parsed = JSON.parse(await file.text()) as MvbookFile;
  } catch {
    throw new Error("קובץ .mvbook לא תקין");
  }
  if (parsed?.format !== "mvbook" || !Array.isArray(parsed.pages)) {
    throw new Error("קובץ .mvbook לא תקין");
  }
  const nb = parsed.notebook;
  const { notebook } = await repo.createNotebook({
    title: `${nb?.title ?? "מחברת מיובאת"} (ייבוא)`,
    folderId: null,
    cover: nb?.cover ?? {
      color: "#1E3A2F",
      texture: "linen",
      emoji: "📖",
      coverStyle: "hardcover",
      labelStyle: "sticker",
    },
    defaultPaperType: nb?.defaultPaperType ?? "ruled",
    defaultPaperTint: nb?.defaultPaperTint ?? "cream",
    direction: nb?.direction ?? "rtl",
    pageSize: nb?.pageSize ?? "a4p",
    pageWidth: nb?.pageWidth ?? parsed.pages[0]?.width ?? 794,
    pageHeight: nb?.pageHeight ?? parsed.pages[0]?.height ?? 1123,
  });
  // Remove the auto-created blank first page when there are real pages
  const drafts = parsed.pages.map((p) => ({
    width: p.width,
    height: p.height,
    paperType: p.paperType,
    paperTint: p.paperTint,
    backgroundDataUrl: p.backgroundDataUrl,
    pdfPageNumber: p.pdfPageNumber,
  }));
  const created = drafts.length > 0 ? await repo.addPages(notebook.id, drafts) : [];
  if (created.length > 0) {
    const content = await repo.loadNotebookContent(notebook.id);
    const blank = content?.pages.find((p) => !created.some((c) => c.id === p.id));
    if (blank) await repo.deletePage(blank.id);
  }

  // Restore strokes & elements with fresh ids
  const now = new Date().toISOString();
  for (let i = 0; i < parsed.pages.length && i < created.length; i += 1) {
    const src = parsed.pages[i];
    const targetPageId = created[i].id;
    const strokes: StrokeData[] = (src.strokes ?? []).map((s) => ({
      ...s,
      id: crypto.randomUUID(),
      pageId: targetPageId,
      points: s.points.map((p) => [...p]),
      createdAt: now,
      updatedAt: now,
    }));
    const elements: ElementData[] = (src.elements ?? []).map((e) => ({
      ...structuredClone(e),
      id: crypto.randomUUID(),
      pageId: targetPageId,
      createdAt: now,
      updatedAt: now,
    }));
    await repo.saveStrokes(strokes);
    for (const element of elements) {
      await repo.saveElement(element);
    }
  }
  return notebook.id;
}
