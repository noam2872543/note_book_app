"use client";

import { useMemo, useState } from "react";
import katex from "katex";
import { Sigma } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { LATEX_SHORTCUTS } from "@/lib/constants";
import { useEditorStore } from "@/store/useEditorStore";

/** LaTeX formula editor with live KaTeX preview and common shortcuts. */
export function LatexEditorModal() {
  const latexEditor = useEditorStore((s) => s.latexEditor);
  if (!latexEditor.open) return null;
  return (
    <LatexEditorInner
      key={latexEditor.editingId ?? latexEditor.target?.pageId ?? "new"}
      editingId={latexEditor.editingId}
      target={latexEditor.target}
      initialLatex={latexEditor.initialLatex}
    />
  );
}

function LatexEditorInner({
  editingId,
  target,
  initialLatex,
}: {
  editingId: string | null;
  target: { pageId: string; x: number; y: number } | null;
  initialLatex: string;
}) {
  const setLatexEditor = useEditorStore((s) => s.setLatexEditor);
  const createElement = useEditorStore((s) => s.createElement);
  const updateElementLive = useEditorStore((s) => s.updateElementLive);
  const pushElementHistory = useEditorStore((s) => s.pushElementHistory);

  const [latex, setLatex] = useState(initialLatex);

  const { previewHtml, error } = useMemo(() => {
    if (!latex.trim()) return { previewHtml: "", error: null as string | null };
    try {
      return {
        previewHtml: katex.renderToString(latex, { throwOnError: true, displayMode: false }),
        error: null,
      };
    } catch {
      return {
        previewHtml: katex.renderToString(latex, { throwOnError: false, displayMode: false }),
        error: "הנוסחה לא שלמה — בדוק את התחביר",
      };
    }
  }, [latex]);

  function close() {
    setLatexEditor({ open: false, editingId: null, initialLatex: "", target: null });
  }

  function insertAtCursor(snippet: string) {
    const el = document.getElementById("mv-latex-input") as HTMLTextAreaElement | null;
    if (!el) {
      setLatex((l) => l + snippet);
      return;
    }
    const start = el.selectionStart ?? latex.length;
    const end = el.selectionEnd ?? latex.length;
    const next = latex.slice(0, start) + snippet + latex.slice(end);
    setLatex(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  }

  function submit() {
    if (!latex.trim()) return;
    const state = useEditorStore.getState();
    if (editingId) {
      const existing = Object.values(state.content)
        .flatMap((c) => c.elements)
        .find((e) => e.id === editingId);
      if (existing && existing.content.type === "latex") {
        const before = structuredClone(existing);
        const after = {
          ...existing,
          content: { ...existing.content, latex },
          updatedAt: new Date().toISOString(),
        };
        updateElementLive(after);
        pushElementHistory(before, structuredClone(after), "עריכת נוסחה");
        toast.success("הנוסחה עודכנה");
      }
    } else if (target) {
      createElement(target.pageId, "latex", target.x, target.y, {
        type: "latex",
        latex,
        color: "#1B221F",
      });
      toast.success("הנוסחה נוספה לעמוד");
    }
    close();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-w-lg" dir="ltr">
        <DialogHeader dir="rtl">
          <DialogTitle className="flex items-center gap-2 text-start text-[17px]">
            <Sigma className="h-4.5 w-4.5 text-mv-forest" aria-hidden />
            {editingId ? "עריכת נוסחה" : "נוסחה חדשה (LaTeX)"}
          </DialogTitle>
        </DialogHeader>

        <div className="flex flex-wrap gap-1.5" dir="rtl">
          {LATEX_SHORTCUTS.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => insertAtCursor(s.insert)}
              className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-[12px] transition-colors hover:bg-accent"
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="mv-latex-input" className="text-[13px]" dir="rtl">
            נוסחה
          </Label>
          <Textarea
            id="mv-latex-input"
            value={latex}
            onChange={(e) => setLatex(e.target.value)}
            placeholder="x = \frac{-b \pm \sqrt{b^2-4ac}}{2a}"
            className="min-h-24 font-mono text-[13.5px] leading-relaxed"
            dir="ltr"
            autoFocus
          />
        </div>

        <div className="grid gap-1.5">
          <span className="text-[13px] font-medium" dir="rtl">
            תצוגה מקדימה
          </span>
          <div className="flex min-h-20 items-center justify-center rounded-xl border border-border bg-secondary/50 p-4 text-[17px]">
            {previewHtml ? (
              <div dir="ltr" dangerouslySetInnerHTML={{ __html: previewHtml }} />
            ) : (
              <span className="text-[12px] text-muted-foreground" dir="rtl">
                התצוגה המקדימה תופיע כאן
              </span>
            )}
          </div>
          {error && (
            <p role="alert" className="text-[12px] text-destructive" dir="rtl">
              {error}
            </p>
          )}
        </div>

        <DialogFooter className="flex-row-reverse gap-2 sm:justify-start" dir="rtl">
          <Button onClick={submit} disabled={!latex.trim()} className="font-semibold">
            <Sigma className="me-1.5 h-4 w-4" aria-hidden />
            {editingId ? "עדכון נוסחה" : "הוספה לעמוד"}
          </Button>
          <Button variant="outline" onClick={close}>
            ביטול
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
