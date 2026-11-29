"use client";

import { useEffect, useMemo, useState } from "react";
import { Sparkles, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { CoverBook } from "./CoverBook";
import type { CoverConfig, Direction, PageSizeKind, PaperType, PaperTint } from "@/engine/types";
import {
  COVER_PALETTE,
  COVER_STYLES,
  COVER_TEXTURES,
  EMOJI_CHOICES,
  LABEL_STYLES,
  PAGE_SIZE_OPTIONS,
  PAPER_TINTS,
  PAPER_TYPE_OPTIONS,
} from "@/lib/constants";
import { paperDimensions } from "@/lib/format";
import { useLibraryStore } from "@/store/useLibraryStore";
import { useAppStore } from "@/store/useAppStore";
import { toast } from "sonner";

interface DesignState {
  title: string;
  folderId: string | null;
  cover: CoverConfig;
  paperType: PaperType;
  paperTint: PaperTint;
  direction: Direction;
  pageSize: PageSizeKind;
  customWidth: number;
}

export function CoverDesignerModal() {
  const designer = useLibraryStore((s) => s.designer);
  const closeDesigner = useLibraryStore((s) => s.closeDesigner);
  const notebooks = useLibraryStore((s) => s.notebooks);
  const folders = useLibraryStore((s) => s.folders);
  const createNotebook = useLibraryStore((s) => s.createNotebook);
  const reload = useLibraryStore((s) => s.reload);
  const openNotebook = useAppStore((s) => s.openNotebook);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<DesignState | null>(null);

  const editing = useMemo(
    () => (designer.editingId ? notebooks.find((n) => n.id === designer.editingId) ?? null : null),
    [designer.editingId, notebooks]
  );

  useEffect(() => {
    if (!designer.open) return;
    if (editing) {
      setState({
        title: editing.title,
        folderId: editing.folderId,
        cover: { ...editing.cover },
        paperType: editing.defaultPaperType,
        paperTint: editing.defaultPaperTint,
        direction: editing.direction,
        pageSize: editing.pageSize,
        customWidth: editing.pageSize === "custom" ? editing.pageWidth : 794,
      });
    } else {
      setState({
        title: "",
        folderId: useLibraryStore.getState().folderId,
        cover: {
          color: COVER_PALETTE[Math.floor(Math.random() * 6)],
          texture: "linen",
          emoji: "🌿",
          coverStyle: "hardcover",
          labelStyle: "band",
        },
        paperType: "ruled",
        paperTint: "cream",
        direction: "rtl",
        pageSize: "a4p",
        customWidth: 794,
      });
    }
  }, [designer.open, editing]);

  if (!designer.open || !state) return null;

  const dims = paperDimensions(state.pageSize, state.customWidth);

  async function submit() {
    if (!state) return;
    const title = state.title.trim();
    if (!title) {
      toast.error("נא לתת שם למחברת");
      return;
    }
    setBusy(true);
    try {
      if (editing) {
        const repo = await import("@/db/repository");
        await repo.updateNotebook(editing.id, {
          title,
          folderId: state.folderId,
          cover: state.cover,
          defaultPaperType: state.paperType,
          defaultPaperTint: state.paperTint,
          direction: state.direction,
          pageSize: state.pageSize,
          pageWidth: dims.width,
          pageHeight: dims.height,
          updatedAt: new Date().toISOString(),
        });
        await reload();
        toast.success("הכריכה עודכנה");
        closeDesigner();
      } else {
        const id = await createNotebook({
          title,
          folderId: state.folderId,
          cover: state.cover,
          defaultPaperType: state.paperType,
          defaultPaperTint: state.paperTint,
          direction: state.direction,
          pageSize: state.pageSize,
          pageWidth: dims.width,
          pageHeight: dims.height,
        });
        if (id) {
          closeDesigner();
          openNotebook(id);
          toast.success("המחברת נוצרה", { description: title });
        }
      }
    } catch (err) {
      console.error(err);
      toast.error("משהו השתבש, נסה שוב");
    } finally {
      setBusy(false);
    }
  }

  const patch = (p: Partial<DesignState>) => setState((s) => (s ? { ...s, ...p } : s));
  const patchCover = (p: Partial<CoverConfig>) =>
    setState((s) => (s ? { ...s, cover: { ...s.cover, ...p } } : s));

  return (
    <Dialog open onOpenChange={(open) => !open && closeDesigner()}>
      <DialogContent className="max-w-[780px] max-h-[92vh] overflow-y-auto mv-scroll p-0" dir="rtl">
        <DialogHeader className="px-6 pt-5 pb-0">
          <DialogTitle className="text-start text-[19px]">
            {editing ? "עריכת כריכה והגדרות" : "עיצוב מחברת חדשה"}
          </DialogTitle>
        </DialogHeader>

        <div className="grid gap-6 p-6 md:grid-cols-2">
          {/* Live 3D preview */}
          <div className="order-1 flex flex-col items-center justify-center rounded-xl bg-gradient-to-b from-secondary/60 to-secondary/20 border border-border p-6">
            <div className="w-48 sm:w-56">
              <CoverBook
                cover={state.cover}
                title={state.title}
                dir={state.direction}
                depth={26}
                angle={-8}
                className="w-full"
                style={{ filter: "drop-shadow(0 22px 30px rgba(20,30,25,0.25))" }}
              />
            </div>
            <p className="mt-5 text-[11.5px] text-muted-foreground">
              {PAGE_SIZE_OPTIONS.find((p) => p.id === state.pageSize)?.label} ·{" "}
              {PAPER_TINTS[state.paperTint].label}
            </p>
          </div>

          {/* Controls */}
          <div className="order-2 min-w-0">
            <Tabs defaultValue="cover" dir="rtl">
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="cover" className="text-[13px]">
                  כריכה
                </TabsTrigger>
                <TabsTrigger value="paper" className="text-[13px]">
                  נייר וברירות מחדל
                </TabsTrigger>
              </TabsList>

              <TabsContent value="cover" className="mt-4 space-y-4">
                <div className="grid gap-1.5">
                  <Label htmlFor="nb-title" className="text-[13px]">
                    שם המחברת
                  </Label>
                  <Input
                    id="nb-title"
                    value={state.title}
                    onChange={(e) => patch({ title: e.target.value })}
                    placeholder="לדוגמה: מתמטיקה ופיזיקה"
                    className="h-10"
                    maxLength={60}
                  />
                </div>

                <div className="grid gap-1.5">
                  <Label className="text-[13px]">תיקייה</Label>
                  <Select
                    value={state.folderId ?? "root"}
                    onValueChange={(v) => patch({ folderId: v === "root" ? null : v })}
                  >
                    <SelectTrigger className="h-10 w-full text-[13px]">
                      <SelectValue placeholder="בחר תיקייה" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="root">הספרייה הראשית</SelectItem>
                      {folders.map((f) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.icon} {f.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid gap-1.5">
                  <Label className="text-[13px]">צבע כריכה</Label>
                  <div className="grid grid-cols-8 gap-1.5">
                    {COVER_PALETTE.map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={`צבע ${c}`}
                        onClick={() => patchCover({ color: c })}
                        className={`h-7 w-7 rounded-full border-2 transition-transform hover:scale-110 ${
                          state.cover.color === c ? "border-foreground" : "border-transparent"
                        }`}
                        style={{ background: c }}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="color"
                      value={state.cover.color}
                      onChange={(e) => patchCover({ color: e.target.value })}
                      className="mv-color-input h-7 w-9"
                      aria-label="בורר צבע חופשי"
                    />
                    <span className="text-[12px] text-muted-foreground">צבע חופשי</span>
                  </div>
                </div>

                <div className="grid gap-1.5">
                  <Label className="text-[13px]">טקסטורה</Label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {COVER_TEXTURES.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => patchCover({ texture: t.id })}
                        className={`rounded-lg border px-1 py-1.5 text-[11.5px] transition-colors ${
                          state.cover.texture === t.id
                            ? "border-mv-forest bg-mv-forest-highlight text-mv-forest font-semibold"
                            : "border-border hover:bg-accent"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-1.5">
                  <Label className="text-[13px]">אמוג'י / אייקון מרכזי</Label>
                  <div className="grid max-h-28 grid-cols-10 gap-1 overflow-y-auto mv-scroll rounded-lg border border-border p-1.5">
                    {EMOJI_CHOICES.map((e) => (
                      <button
                        key={e}
                        type="button"
                        onClick={() => patchCover({ emoji: e })}
                        className={`flex h-7 items-center justify-center rounded-md text-[15px] transition-colors ${
                          state.cover.emoji === e ? "bg-mv-forest-highlight" : "hover:bg-accent"
                        }`}
                        aria-label={`בחר אמוג'י ${e}`}
                      >
                        {e}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="grid gap-1.5">
                    <Label className="text-[13px]">סגנון כריכה</Label>
                    <Select value={state.cover.coverStyle} onValueChange={(v) => patchCover({ coverStyle: v as CoverConfig["coverStyle"] })}>
                      <SelectTrigger className="h-9 w-full text-[12.5px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {COVER_STYLES.map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {s.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-1.5">
                    <Label className="text-[13px]">תווית כותרת</Label>
                    <Select value={state.cover.labelStyle} onValueChange={(v) => patchCover({ labelStyle: v as CoverConfig["labelStyle"] })}>
                      <SelectTrigger className="h-9 w-full text-[12.5px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {LABEL_STYLES.map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {s.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="paper" className="mt-4 space-y-4">
                <div className="grid gap-1.5">
                  <Label className="text-[13px]">תבנית דף התחלתית</Label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {PAPER_TYPE_OPTIONS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => patch({ paperType: p.id })}
                        className={`rounded-lg border px-1 py-2 text-[11.5px] transition-colors ${
                          state.paperType === p.id
                            ? "border-mv-forest bg-mv-forest-highlight text-mv-forest font-semibold"
                            : "border-border hover:bg-accent"
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-1.5">
                  <Label className="text-[13px]">גוון נייר</Label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(Object.keys(PAPER_TINTS) as PaperTint[]).map((tint) => (
                      <button
                        key={tint}
                        type="button"
                        onClick={() => patch({ paperTint: tint })}
                        className={`flex flex-col items-center gap-1.5 rounded-lg border p-2 transition-colors ${
                          state.paperTint === tint
                            ? "border-mv-forest bg-mv-forest-highlight"
                            : "border-border hover:bg-accent"
                        }`}
                        aria-pressed={state.paperTint === tint}
                      >
                        <span
                          className="h-7 w-7 rounded-md border border-border"
                          style={{ background: PAPER_TINTS[tint].fill }}
                          aria-hidden
                        />
                        <span className="text-[10.5px] leading-none">{PAPER_TINTS[tint].label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="grid gap-1.5">
                    <Label className="text-[13px]">כיוון מחברת</Label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(["rtl", "ltr"] as Direction[]).map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => patch({ direction: d })}
                          className={`rounded-lg border py-2 text-[12px] transition-colors ${
                            state.direction === d
                              ? "border-mv-forest bg-mv-forest-highlight text-mv-forest font-semibold"
                              : "border-border hover:bg-accent"
                          }`}
                        >
                          {d === "rtl" ? "עברית ↔ ימין לשמאל" : "אנגלית ↔ שמאל לימין"}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid gap-1.5">
                    <Label className="text-[13px]">גודל דף</Label>
                    <Select value={state.pageSize} onValueChange={(v) => patch({ pageSize: v as PageSizeKind })}>
                      <SelectTrigger className="h-9 w-full text-[12.5px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PAGE_SIZE_OPTIONS.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {state.pageSize === "custom" && (
                  <div className="grid gap-2">
                    <div className="flex items-center justify-between">
                      <Label className="text-[13px]">רוחב מותאם</Label>
                      <span className="text-[12px] text-muted-foreground">
                        {dims.width} × {dims.height}px
                      </span>
                    </div>
                    <Slider
                      value={[state.customWidth]}
                      min={400}
                      max={1600}
                      step={10}
                      onValueChange={([v]) => patch({ customWidth: v })}
                      aria-label="רוחב דף מותאם"
                    />
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </div>
        </div>

        <DialogFooter className="flex-row-reverse items-center gap-2 border-t border-border px-6 py-4 sm:justify-start">
          <Button onClick={submit} disabled={busy} className="min-w-40 font-semibold">
            {busy ? (
              <Loader2 className="me-2 h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <Sparkles className="me-2 h-4 w-4" aria-hidden />
            )}
            {editing ? "שמור שינויים" : "צור מחברת ופתח"}
          </Button>
          <Button variant="outline" onClick={closeDesigner} disabled={busy}>
            ביטול
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
