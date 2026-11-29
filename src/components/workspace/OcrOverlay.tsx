"use client";

import { useMemo } from "react";
import katex from "katex";
import { Copy, FilePlus2, Loader2, Replace, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useOcrFlow } from "@/store/useOcrFlow";
import { useEditorStore } from "@/store/useEditorStore";
import { computePageRects } from "./CanvasStage";
import type { OcrBlock } from "@/services/aiClient";

// ============================================================================
// OcrOverlay — renders inside the camera-transformed DOM overlay (layer 3):
//  • scanning: a forest-green light bar sweeps the recognized area with a
//    "מזהה כתב יד..." pill.
//  • result: a floating editable OCR Result Card anchored above the area with
//    the three actions (replace / insert beside / copy). Both compensate the
//    camera scale so they keep a constant on-screen size.
// ============================================================================

function latexPreviewHtml(latex: string): string {
  try {
    return katex.renderToString(latex, { throwOnError: false, displayMode: false });
  } catch {
    return "";
  }
}

export function OcrOverlay() {
  const status = useOcrFlow((s) => s.status);
  const pageId = useOcrFlow((s) => s.pageId);
  const bounds = useOcrFlow((s) => s.bounds);
  const blocks = useOcrFlow((s) => s.blocks);
  const editable = useOcrFlow((s) => s.editable);
  const setBlockContent = useOcrFlow((s) => s.setBlockContent);
  const cancel = useOcrFlow((s) => s.cancel);
  const applyReplace = useOcrFlow((s) => s.applyReplace);
  const applyInsertBeside = useOcrFlow((s) => s.applyInsertBeside);
  const copyAll = useOcrFlow((s) => s.copyAll);

  const pages = useEditorStore((s) => s.pages);
  const zoom = useEditorStore((s) => s.zoomDisplay);

  const rects = useMemo(() => computePageRects(pages), [pages]);

  if (status === "idle" || !pageId || !bounds) return null;
  const pageIndex = pages.findIndex((p) => p.id === pageId);
  const rect = rects[pageIndex];
  if (!rect) return null;

  const left = rect.x + bounds.minX;
  const top = rect.y + bounds.minY;
  const width = Math.max(1, bounds.maxX - bounds.minX);
  const height = Math.max(1, bounds.maxY - bounds.minY);
  const inv = 1 / (zoom || 1);

  return (
    <>
      {status === "scanning" && (
        <div
          style={{
            position: "absolute",
            left,
            top,
            width,
            height,
            pointerEvents: "none",
            overflow: "hidden",
            borderRadius: 10,
            border: "1.5px solid rgba(61, 122, 96, 0.65)",
            background: "rgba(61, 122, 96, 0.06)",
          }}
          role="status"
          aria-label="מזהה כתב יד"
        >
          {/* Sweeping scan bar */}
          <div
            className="mv-ocr-scan-bar"
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              height: "30%",
              background:
                "linear-gradient(to bottom, rgba(61,122,96,0) 0%, rgba(61,122,96,0.4) 50%, rgba(61,122,96,0) 100%)",
            }}
          />
          <div
            style={{
              position: "absolute",
              top: 8 * inv,
              left: "50%",
              transform: `translateX(-50%) scale(${inv})`,
              transformOrigin: "top center",
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "5px 12px",
              borderRadius: 999,
              background: "var(--card)",
              border: "1px solid var(--border)",
              boxShadow: "0 6px 20px rgba(20,30,25,0.18)",
              fontSize: 12.5,
              fontWeight: 600,
              color: "var(--mv-forest)",
              whiteSpace: "nowrap",
            }}
          >
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            מזהה כתב יד…
          </div>
        </div>
      )}

      {status === "result" && (
        <div
          style={{
            position: "absolute",
            left: left + width / 2,
            top,
            transform: `translate(-50%, calc(-100% - 10px)) scale(${inv})`,
            transformOrigin: "bottom center",
            pointerEvents: "auto",
            width: 360,
            zIndex: 1200,
          }}
        >
          <OcrResultCard
            blocks={blocks}
            editable={editable}
            onEdit={setBlockContent}
            onCancel={cancel}
            onReplace={applyReplace}
            onInsertBeside={applyInsertBeside}
            onCopy={copyAll}
          />
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// OCR Result Card
// ---------------------------------------------------------------------------

function OcrResultCard({
  blocks,
  editable,
  onEdit,
  onCancel,
  onReplace,
  onInsertBeside,
  onCopy,
}: {
  blocks: OcrBlock[];
  editable: string[];
  onEdit: (index: number, value: string) => void;
  onCancel: () => void;
  onReplace: () => void;
  onInsertBeside: () => void;
  onCopy: () => void;
}) {
  const avgConfidence =
    blocks.length > 0 ? Math.round((blocks.reduce((s, b) => s + b.confidence, 0) / blocks.length) * 100) : 0;

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-label="תוצאות זיהוי כתב יד"
      className="overflow-hidden rounded-2xl border border-border bg-card shadow-[0_24px_60px_-12px_rgba(15,30,24,0.5)]"
    >
      <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <h3 className="text-[13.5px] font-bold">תוצאות זיהוי</h3>
          <span className="rounded-full bg-mv-forest-highlight px-2 py-0.5 text-[10.5px] font-semibold text-mv-forest" dir="ltr">
            {avgConfidence}%
          </span>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="סגור"
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>

      <div className="mv-scroll-none flex max-h-[38vh] flex-col gap-2.5 overflow-y-auto px-3.5 py-3">
        {blocks.map((b, i) => (
          <div key={i} className="flex flex-col gap-1">
            <div className="flex items-center gap-1.5 text-[10.5px] font-semibold text-muted-foreground">
              <span>{b.type === "latex" ? "נוסחה (LaTeX)" : "טקסט"}</span>
              <span dir="ltr">{`· ${b.language === "he" ? "עברית" : b.language === "en" ? "אנגלית" : "מעורב"}`}</span>
              <span dir="ltr">{`· ${Math.round(b.confidence * 100)}%`}</span>
            </div>
            <textarea
              dir="auto"
              value={editable[i] ?? b.content}
              onChange={(e) => onEdit(i, e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
              rows={Math.min(5, Math.max(1, Math.ceil((editable[i] ?? b.content).length / 42)))}
              aria-label={`בלוק ${i + 1}`}
              className="w-full resize-none rounded-xl border border-border bg-background px-2.5 py-2 text-[13px] leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            {b.type === "latex" && (
              <div
                dir="ltr"
                className="overflow-x-auto rounded-lg bg-muted px-2.5 py-1.5 text-[13px]"
                dangerouslySetInnerHTML={{ __html: latexPreviewHtml(editable[i] ?? b.content) }}
              />
            )}
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2 border-t border-border px-3.5 py-2.5">
        <Button
          type="button"
          size="sm"
          onClick={onReplace}
          className="h-9 flex-1 gap-1.5 bg-mv-forest text-[12.5px] font-semibold hover:bg-mv-forest-hover"
        >
          <Replace className="h-3.5 w-3.5" aria-hidden />
          החלף כתב בטקסט
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onInsertBeside}
          className="h-9 flex-1 gap-1.5 text-[12.5px]"
        >
          <FilePlus2 className="h-3.5 w-3.5" aria-hidden />
          הוסף לצד הכתב
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={onCopy}
          className="h-9 w-9 shrink-0 p-0"
          aria-label="העתק"
          title="העתק את כל הטקסט"
        >
          <Copy className="h-4 w-4" aria-hidden />
        </Button>
      </div>
    </div>
  );
}
