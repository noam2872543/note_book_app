"use client";

import { useState } from "react";
import { FileText, Image as ImageIcon, Package, Loader2, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { useEditorStore } from "@/store/useEditorStore";
import {
  exportNotebookToMvbook,
  exportNotebookToPdf,
  exportPageToPng,
} from "@/services/exporter";
import { toast } from "sonner";

type ExportKind = "pdf" | "png" | "mvbook";

const OPTIONS: Array<{ id: ExportKind; label: string; description: string; icon: typeof FileText }> = [
  {
    id: "pdf",
    label: "PDF של כל המחברת",
    description: "כל העמודים בקובץ אחד, מוכן להדפסה ולשיתוף",
    icon: FileText,
  },
  {
    id: "png",
    label: "PNG של העמוד הנוכחי",
    description: "תמונה חדה ברזולוציה כפולה",
    icon: ImageIcon,
  },
  {
    id: "mvbook",
    label: "גיבוי .mvbook",
    description: "קובץ JSON מלא שניתן לייבא בכל מכשיר",
    icon: Package,
  },
];

export function ExportDialog() {
  const exportOpen = useEditorStore((s) => s.exportOpen);
  const setExportOpen = useEditorStore((s) => s.setExportOpen);
  const notebook = useEditorStore((s) => s.notebook);
  const pages = useEditorStore((s) => s.pages);
  const content = useEditorStore((s) => s.content);
  const activePageId = useEditorStore((s) => s.activePageId);

  const [kind, setKind] = useState<ExportKind>("pdf");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);

  if (!exportOpen || !notebook) return null;

  const activePage = pages.find((p) => p.id === activePageId) ?? null;

  async function run() {
    if (busy) return;
    setBusy(true);
    setProgress(0);
    try {
      if (kind === "pdf") {
        await exportNotebookToPdf(notebook!, pages, content, (done, total) => {
          setProgress(Math.round((done / total) * 100));
        });
        toast.success("ה-PDF יוצא בהצלחה", { description: `${notebook!.title}.pdf` });
      } else if (kind === "png" && activePage) {
        await exportPageToPng(
          activePage,
          content[activePage.id] ?? { strokes: [], elements: [] },
          notebook!.direction
        );
        toast.success("התמונה יוצאה בהצלחה");
      } else if (kind === "mvbook") {
        await exportNotebookToMvbook(notebook!, pages, content);
        toast.success("גיבוי ה-.mvbook נוצר", { description: `${notebook!.title}.mvbook` });
      }
      setExportOpen(false);
    } catch (err) {
      console.error("export failed", err);
      toast.error("הייצוא נכשל", { description: "נסה שוב" });
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && setExportOpen(false)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-start">ייצוא ושיתוף</DialogTitle>
          <DialogDescription className="text-start">
            {notebook.title} · {pages.length} עמודים
          </DialogDescription>
        </DialogHeader>

        <div role="radiogroup" aria-label="בחר פורמט ייצוא" className="flex flex-col gap-2">
          {OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const selected = kind === opt.id;
            const disabled = opt.id === "png" && !activePage;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={disabled || busy}
                onClick={() => setKind(opt.id)}
                className={`flex items-start gap-3 rounded-xl border p-3 text-start transition-colors ${
                  selected
                    ? "border-mv-forest bg-mv-forest-highlight"
                    : "border-border hover:bg-accent"
                } ${disabled ? "opacity-50" : ""}`}
              >
                <span
                  className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                    selected ? "bg-mv-forest text-primary-foreground" : "bg-accent text-foreground"
                  }`}
                  aria-hidden
                >
                  <Icon className="h-4.5 w-4.5" />
                </span>
                <span className="min-w-0">
                  <span className={`block text-[14px] font-semibold ${selected ? "text-mv-forest" : ""}`}>
                    {opt.label}
                  </span>
                  <span className="block text-[12px] leading-relaxed text-muted-foreground">
                    {opt.description}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {progress !== null && (
          <div className="flex items-center gap-3">
            <Progress value={progress} className="h-2 flex-1" aria-label="התקדמות ייצוא" />
            <span className="text-[12px] text-muted-foreground" dir="ltr">
              {progress}%
            </span>
          </div>
        )}

        <DialogFooter className="flex-row-reverse gap-2 sm:justify-start">
          <Button onClick={run} disabled={busy} className="min-w-32 font-semibold">
            {busy ? (
              <Loader2 className="me-2 h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <Download className="me-2 h-4 w-4" aria-hidden />
            )}
            {busy ? "מייצא…" : "ייצוא"}
          </Button>
          <Button variant="outline" onClick={() => setExportOpen(false)} disabled={busy}>
            ביטול
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
