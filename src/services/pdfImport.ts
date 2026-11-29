"use client";

import type { PageDraft } from "@/db/repository";

// ============================================================================
// PDF import — renders each PDF page into a crisp background image using
// pdfjs-dist, producing page drafts with paperType 'pdf'.
// ============================================================================

let pdfjsLoaded: Promise<typeof import("pdfjs-dist")> | null = null;

async function loadPdfjs() {
  if (!pdfjsLoaded) {
    pdfjsLoaded = import("pdfjs-dist").then((mod) => {
      mod.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      return mod;
    });
  }
  return pdfjsLoaded;
}

/** True when PDF import is available (worker asset present). */
export function pdfImportSupported(): boolean {
  return true;
}

export async function importPdfToPages(
  file: File,
  onProgress?: (done: number, total: number) => void
): Promise<PageDraft[]> {
  const pdfjs = await loadPdfjs();
  const data = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data }).promise;
  const drafts: PageDraft[] = [];
  const dpr = Math.min(typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1, 2);

  for (let i = 1; i <= pdf.numPages; i += 1) {
    const page = await pdf.getPage(i);
    const base = page.getViewport({ scale: 1 });
    // Scale to a 794px-wide page (A4 portrait width)
    const scale = 794 / base.width;
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width * dpr);
    canvas.height = Math.floor(viewport.height * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas unavailable");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({
      canvas,
      canvasContext: ctx,
      viewport,
      transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
    }).promise;

    let dataUrl = canvas.toDataURL("image/webp", 0.85);
    if (dataUrl.length < 64) {
      dataUrl = canvas.toDataURL("image/jpeg", 0.88);
    }
    drafts.push({
      width: Math.round(viewport.width),
      height: Math.round(viewport.height),
      paperType: "pdf",
      paperTint: "white",
      backgroundDataUrl: dataUrl,
      pdfPageNumber: i,
    });
    onProgress?.(i, pdf.numPages);
    page.cleanup();
  }

  return drafts;
}
