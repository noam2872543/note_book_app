"use client";

import { useState } from "react";
import {
  WandSparkles,
  PenLine,
  LayoutTemplate,
  ShieldCheck,
  Eye,
  EyeOff,
  X,
  Loader2,
  AlertTriangle,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useBeautifyFlow } from "@/store/useBeautifyFlow";
import type { BeautifyStyle } from "@/services/aiClient";
import katex from "katex";

// ============================================================================
// Page Beautifier dialog (460px). Iron rule, enforced in code: words are never
// changed, deleted or added — only arranged and styled.
// ============================================================================

const STYLES: Array<{ id: BeautifyStyle; label: string; desc: string; accent: string }> = [
  { id: "academic", label: "סיכום לימודי נקי", desc: "Academic Clean", accent: "#1E3A2F" },
  { id: "cornell", label: "שיטת קורנל מסודרת", desc: "Cornell Pro", accent: "#4D7C5F" },
  { id: "minimal", label: "מינימליסטי מודרני", desc: "MV Minimal", accent: "#5E6863" },
  { id: "cards", label: "כרטיסיות נושאים", desc: "Visual Cards", accent: "#B45309" },
];

function latexPreviewHtml(latex: string): string {
  try {
    return katex.renderToString(latex, { throwOnError: false, displayMode: false });
  } catch {
    return "";
  }
}

export function BeautifyDialog() {
  const open = useBeautifyFlow((s) => s.open);
  const mode = useBeautifyFlow((s) => s.mode);
  const style = useBeautifyFlow((s) => s.style);
  const phase = useBeautifyFlow((s) => s.phase);
  const busy = useBeautifyFlow((s) => s.busy);
  const showingSource = useBeautifyFlow((s) => s.showingSource);
  const stats = useBeautifyFlow((s) => s.stats);
  const overflow = useBeautifyFlow((s) => s.overflow);
  const ocrBlocks = useBeautifyFlow((s) => s.ocrBlocks);

  const closeDialog = useBeautifyFlow((s) => s.closeDialog);
  const setMode = useBeautifyFlow((s) => s.setMode);
  const setStyle = useBeautifyFlow((s) => s.setStyle);
  const toggleOcrBlock = useBeautifyFlow((s) => s.toggleOcrBlock);
  const setOcrBlockContent = useBeautifyFlow((s) => s.setOcrBlockContent);
  const skipOcr = useBeautifyFlow((s) => s.skipOcr);
  const runPreview = useBeautifyFlow((s) => s.runPreview);
  const holdSource = useBeautifyFlow((s) => s.holdSource);
  const commit = useBeautifyFlow((s) => s.commit);
  const cancel = useBeautifyFlow((s) => s.cancel);

  const [compact, setCompact] = useState(false);

  const inPreview = phase === "preview";

  return (
    <Dialog open={open} onOpenChange={(next) => !next && closeDialog()}>
      <DialogContent className="mv-scroll max-h-[88vh] overflow-y-auto sm:max-w-[460px]" dir="rtl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-[15px]">
            <WandSparkles className="h-4.5 w-4.5 text-mv-forest" aria-hidden />
            ייפוי דף
          </DialogTitle>
          <DialogDescription className="sr-only">
            סידור ועיצוב הדף תוך שמירה מלאה על המילים — ללא שינוי ניסוח
          </DialogDescription>
        </DialogHeader>

        {/* Trust tag — the iron rule */}
        <div className="flex items-center gap-2 rounded-xl border border-mv-forest/25 bg-mv-forest-highlight px-3 py-2">
          <ShieldCheck className="h-4 w-4 shrink-0 text-mv-forest" aria-hidden />
          <p className="text-[12px] font-semibold leading-snug text-mv-forest">
            שומר על 100% מהמילים שלך — ללא שינוי ניסוח
          </p>
        </div>

        {/* Mode selection */}
        <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="מצב עבודה">
          <ModeCard
            active={mode === "keep-ink"}
            onClick={() => setMode("keep-ink")}
            icon={<PenLine className="h-4.5 w-4.5" aria-hidden />}
            title="מצב א'"
            desc="סידור ויישור תוך שמירה על כתב היד שלי"
          />
          <ModeCard
            active={mode === "full-redesign"}
            onClick={() => setMode("full-redesign")}
            icon={<LayoutTemplate className="h-4.5 w-4.5" aria-hidden />}
            title="מצב ב'"
            desc="עיצוב מחדש מלא ומסודר (המרה לטקסט מעוצב)"
          />
        </div>
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          {mode === "keep-ink"
            ? "מיישר שורות עקומות, מצמיד לשורות הדף ומסדר רווחים ושוליים — בלי להמיר לפונט מחשב. פועל אופליין."
            : "הופך דף מבולגן לסיכום מסודר עם כותרות, מסגרות הדגשה, נוסחאות ורשימות מיושרות. כתב יד מזוהה ומומר לטקסט."}
        </p>

        {/* Style selection — mode B */}
        {mode === "full-redesign" && (
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="סגנון עיצוב">
            {STYLES.map((s) => (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={style === s.id}
                onClick={() => setStyle(s.id)}
                className={`cursor-pointer rounded-xl border p-2.5 text-start transition-all ${
                  style === s.id
                    ? "border-mv-forest bg-mv-forest-highlight shadow-sm"
                    : "border-border hover:bg-accent"
                }`}
              >
                <span className="block h-1.5 w-8 rounded-full" style={{ background: s.accent }} aria-hidden />
                <span className="block pt-1.5 text-[12.5px] font-bold">{s.label}</span>
                <span className="block text-[10.5px] text-muted-foreground" dir="ltr">
                  {s.desc}
                </span>
              </button>
            ))}
          </div>
        )}

        {/* OCR confirmation list (mode B with handwriting) */}
        {ocrBlocks && ocrBlocks.length > 0 && !inPreview && (
          <div className="rounded-xl border border-border">
            <div className="border-b border-border px-3 py-2">
              <p className="text-[12px] font-bold">זוהה כתב יד בדף — אשרו את הבלוקים להמרה</p>
              <p className="text-[10.5px] text-muted-foreground">הטקסט יומר לטקסט מעוצב; המקור נשמר לביטול מיידי</p>
            </div>
            <div className="mv-scroll-none flex max-h-40 flex-col gap-2 overflow-y-auto px-3 py-2.5">
              {ocrBlocks.map((b, i) => (
                <label key={i} className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    checked={b.confirmed}
                    onChange={() => toggleOcrBlock(i)}
                    aria-label={`אשר בלוק ${i + 1}`}
                    className="mt-1 h-4 w-4 cursor-pointer accent-[#1E3A2F]"
                  />
                  <div className="min-w-0 flex-1">
                    {b.block.type === "latex" ? (
                      <div
                        dir="ltr"
                        className="overflow-x-auto rounded-lg bg-muted px-2 py-1 text-[12px]"
                        dangerouslySetInnerHTML={{ __html: latexPreviewHtml(b.content) }}
                      />
                    ) : (
                      <input
                        dir="auto"
                        value={b.content}
                        onChange={(e) => setOcrBlockContent(i, e.target.value)}
                        aria-label={`תוכן בלוק ${i + 1}`}
                        className="w-full rounded-lg border border-border bg-background px-2 py-1 text-[12px] outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                    )}
                  </div>
                </label>
              ))}
            </div>
            <div className="flex justify-end border-t border-border px-3 py-2">
              <button
                type="button"
                onClick={skipOcr}
                className="cursor-pointer text-[11px] font-semibold text-muted-foreground underline-offset-2 hover:underline"
              >
                דלג על ההמרה — עצב רק אלמנטים קיימים
              </button>
            </div>
          </div>
        )}

        {/* Preview stats */}
        {inPreview && stats && mode === "keep-ink" && (
          <p className="rounded-lg bg-muted px-2.5 py-2 text-[11.5px] leading-relaxed" role="status">
            סודרו {stats.lines} שורות · יושרו {stats.deskewedLines} שורות עקומות · הוצמדו {stats.snappedLines}{" "}
            שורות לשוליים {stats.movedElements > 0 ? `· יושרו ${stats.movedElements} אלמנטים` : ""}
          </p>
        )}

        {inPreview && overflow && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
            <div className="text-[11.5px] leading-relaxed">
              <p className="font-semibold">התוכן חורג מגובה עמוד אחד — אף מילה לא תיחתך.</p>
              <button
                type="button"
                onClick={() => {
                  setCompact(true);
                  cancel();
                  void runPreview({ compact: true });
                }}
                className="cursor-pointer font-semibold text-mv-forest underline-offset-2 hover:underline"
              >
                דחוס מעט את הריווחים ונסה שוב
              </button>
              <span className="text-muted-foreground"> או בטלו והעבירו חלק מהתוכן לעמוד חדש.</span>
            </div>
          </div>
        )}

        {/* Footer actions */}
        <div className="flex items-center gap-2 pt-1">
          {!inPreview ? (
            <>
              <Button type="button" variant="outline" size="sm" onClick={closeDialog} className="h-9">
                ביטול
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => void runPreview({ compact })}
                disabled={busy}
                className="h-9 flex-1 gap-1.5 bg-mv-forest text-[12.5px] font-semibold hover:bg-mv-forest-hover"
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                ) : (
                  <Eye className="h-3.5 w-3.5" aria-hidden />
                )}
                {busy ? "מכין תצוגה…" : "הצג תצוגה מקדימה (לפני / אחרי)"}
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" size="sm" onClick={cancel} className="h-9 gap-1">
                <X className="h-3.5 w-3.5" aria-hidden />
                בטל
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 gap-1.5"
                onPointerDown={() => holdSource(true)}
                onPointerUp={() => holdSource(false)}
                onPointerLeave={() => holdSource(false)}
                aria-pressed={showingSource}
              >
                {showingSource ? (
                  <EyeOff className="h-3.5 w-3.5" aria-hidden />
                ) : (
                  <Eye className="h-3.5 w-3.5" aria-hidden />
                )}
                הצג מקור (החזקו)
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={commit}
                className="h-9 flex-1 bg-mv-forest text-[12.5px] font-semibold hover:bg-mv-forest-hover"
              >
                החל על הדף
              </Button>
            </>
          )}
        </div>
        <span className="sr-only" aria-live="polite">
          {inPreview ? "תצוגה מקדימה פעילה" : ""}
        </span>
      </DialogContent>
    </Dialog>
  );
}

function ModeCard({
  active,
  onClick,
  icon,
  title,
  desc,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  desc: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={`cursor-pointer rounded-xl border p-3 text-start transition-all ${
        active ? "border-mv-forest bg-mv-forest-highlight shadow-sm" : "border-border hover:bg-accent"
      }`}
    >
      <span
        className={`flex items-center gap-1.5 text-[12.5px] font-bold ${active ? "text-mv-forest" : ""}`}
      >
        {icon}
        {title}
      </span>
      <span className="block pt-1 text-[11px] leading-snug text-muted-foreground">{desc}</span>
    </button>
  );
}
