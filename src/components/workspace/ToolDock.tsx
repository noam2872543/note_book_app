"use client";

import { useRef, useState } from "react";
import {
  PenLine,
  Highlighter,
  Eraser,
  Lasso,
  Type,
  Sigma,
  ImagePlus,
  StickyNote,
  FileText,
  Minus,
  Square,
  Circle,
  ArrowUpRight,
  Triangle,
  MousePointer2,
  Hand,
  Zap,
  PenTool,
  Droplet,
  Pen,
  Palette,
  Sparkles,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { PenType, ShapeKind, StrokeData, ToolType } from "@/engine/types";
import { PEN_WIDTHS, SHAPE_TOOLS } from "@/lib/constants";
import { useEditorStore } from "@/store/useEditorStore";
import { useAppStore } from "@/store/useAppStore";
import { insertImageElement } from "@/services/media";
import { importPdfToPages } from "@/services/pdfImport";
import { ColorStudioPopover } from "./ColorStudioPopover";
import { useOcrFlow } from "@/store/useOcrFlow";
import * as repo from "@/db/repository";
import { toast } from "sonner";

const PEN_TYPE_META: Record<PenType, { label: string; icon: typeof Pen }> = {
  ballpoint: { label: "עט כדורי", icon: Pen },
  fountain: { label: "עט נובע", icon: PenTool },
  pencil: { label: "עיפרון", icon: PenLine },
};

export function ToolDock() {
  const tool = useEditorStore((s) => s.tool);
  const setTool = useEditorStore((s) => s.setTool);
  const penType = useEditorStore((s) => s.penType);
  const setPenType = useEditorStore((s) => s.setPenType);
  const color = useEditorStore((s) => s.color);
  const setColor = useEditorStore((s) => s.setColor);
  const highlighterColor = useEditorStore((s) => s.highlighterColor);
  const setHighlighterColor = useEditorStore((s) => s.setHighlighterColor);
  const strokeWidth = useEditorStore((s) => s.strokeWidth);
  const setStrokeWidth = useEditorStore((s) => s.setStrokeWidth);
  const opacity = useEditorStore((s) => s.opacity);
  const setOpacity = useEditorStore((s) => s.setOpacity);
  const eraserMode = useEditorStore((s) => s.eraserMode);
  const setEraserMode = useEditorStore((s) => s.setEraserMode);
  const eraserSize = useEditorStore((s) => s.eraserSize);
  const setEraserSize = useEditorStore((s) => s.setEraserSize);
  const shapeKind = useEditorStore((s) => s.shapeKind);
  const setShapeKind = useEditorStore((s) => s.setShapeKind);
  const stylusOnly = useEditorStore((s) => s.stylusOnly);
  const setStylusOnly = useEditorStore((s) => s.setStylusOnly);
  const activePageId = useEditorStore((s) => s.activePageId);

  const [dockPos, setDockPos] = useState<"top" | "bottom">(() => {
    try {
      return localStorage.getItem("mv-dock-pos") === "bottom" ? "bottom" : "top";
    } catch {
      return "top";
    }
  });
  const [dragY, setDragY] = useState<number | null>(null);
  const dockRef = useRef<HTMLDivElement | null>(null);
  const dragState = useRef<{ startY: number } | null>(null);

  const [penPopover, setPenPopover] = useState(false);
  const [eraserPopover, setEraserPopover] = useState(false);
  const [shapePopover, setShapePopover] = useState(false);
  const [inkPopover, setInkPopover] = useState(false);
  const [colorStudioOpen, setColorStudioOpen] = useState(false);
  const [assignSlot, setAssignSlot] = useState<number | null>(null);
  const [studioSession, setStudioSession] = useState(0);
  const colorStudioAnchorRef = useRef<HTMLButtonElement | null>(null);
  const PenIcon = PEN_TYPE_META[penType].icon;

  function startDrag(e: React.PointerEvent) {
    if ((e.target as HTMLElement).closest("button, [role='menuitem'], input")) return;
    dragState.current = { startY: e.clientY };
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  }

  function moveDrag(e: React.PointerEvent) {
    if (!dragState.current) return;
    setDragY(e.clientY);
  }

  function endDrag(e: React.PointerEvent) {
    if (!dragState.current) return;
    const mid = window.innerHeight / 2;
    const next: "top" | "bottom" = e.clientY < mid ? "top" : "bottom";
    setDockPos(next);
    localStorage.setItem("mv-dock-pos", next);
    dragState.current = null;
    setDragY(null);
  }

  const isHighlighter = tool === "highlighter";
  // Per-tool quick palettes — switching pen ↔ highlighter swaps the 6 circles.
  const penQuickColors = useEditorStore((s) => s.penQuickColors);
  const highlighterQuickColors = useEditorStore((s) => s.highlighterQuickColors);
  const quickColors = isHighlighter ? highlighterQuickColors : penQuickColors;
  const activeColor = isHighlighter ? highlighterColor : color;

  function applyQuickColor(c: string) {
    const store = useEditorStore.getState();
    if (isHighlighter) store.setHighlighterColor(c);
    else store.setColor(c);
    store.addRecentColor(c);
  }

  function openColorStudio(slot: number | null) {
    setAssignSlot(slot);
    setStudioSession((s) => s + 1);
    setColorStudioOpen(true);
  }

  /** AI handwriting recognition — selection first, otherwise the whole page. */
  function startHandwritingOcr() {
    const store = useEditorStore.getState();
    const pageId = store.activePageId;
    if (!pageId) return;
    const content = store.content[pageId];
    if (!content) return;
    const selectedIds = (store.selection?.strokeIds ?? []).filter((id) =>
      content.strokes.some((s: StrokeData) => s.id === id && s.toolType !== "highlighter")
    );
    const ids =
      selectedIds.length > 0
        ? selectedIds
        : content.strokes.filter((s) => s.toolType !== "highlighter").map((s) => s.id);
    if (ids.length === 0) {
      toast("אין כתב יד לזיהוי", { description: "ציירו טקסט בעט ואז לחצו על זיהוי הכתב" });
      return;
    }
    void useOcrFlow.getState().start({ pageId, strokeIds: ids });
  }

  const toolBtn = (t: ToolType, label: string, icon: React.ReactNode, onClick?: () => void) => (
    <button
      type="button"
      onClick={() => (onClick ? onClick() : setTool(t))}
      aria-label={label}
      aria-pressed={tool === t}
      title={label}
      className={`flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl transition-all ${
        tool === t
          ? "bg-mv-forest text-primary-foreground shadow-sm"
          : "text-muted-foreground hover:bg-accent hover:text-foreground"
      }`}
    >
      {icon}
    </button>
  );

  async function handleImagePick() {
    if (!activePageId) return;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (file) {
        await insertImageElement(file, activePageId, 397, 200);
        toast.success("התמונה נוספה לעמוד");
      }
    };
    input.click();
  }

  function handlePdfImport() {
    const notebookId = useEditorStore.getState().notebook?.id;
    if (!notebookId) return;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/pdf";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const loader = toast.loading("מייבא PDF…");
      try {
        const drafts = await importPdfToPages(file, (done, total) => {
          toast.loading(`מייבא PDF… (${done}/${total} עמודים)`, { id: loader });
        });
        const pages = await repo.addPages(notebookId, drafts);
        if (pages.length > 0) {
          await useEditorStore.getState().open(notebookId);
          useEditorStore.setState({ activePageId: pages[0].id });
        }
        toast.success("קובץ ה-PDF יובא בהצלחה", { id: loader, description: `${drafts.length} עמודים הוספו למחברת` });
      } catch (err) {
        console.error("pdf import failed", err);
        toast.error("ייבוא ה-PDF נכשל", { id: loader, description: "נסה קובץ אחר או ודא שהקובץ תקין" });
      }
    };
    input.click();
  }

  // 48px TopBar + 12px breathing room; fixed positioning keeps `dragY`
  // (client coordinates) valid without offset math.
  const dockStyle: React.CSSProperties =
    dragY !== null
      ? { top: Math.max(64, Math.min(window.innerHeight - 88, dragY - 26)), bottom: "auto" }
      : dockPos === "top"
        ? { top: 60, bottom: "auto" }
        : { top: "auto", bottom: 16 };

  return (
    // Positioning-only wrapper. dir="ltr" + physical `left-1/2 -translate-x-1/2`
    // is immune to the RTL logical-property pitfall (inset-inline-start maps to
    // `right`, and left+right both set collapses an abs-positioned box to 0 width).
    // NEVER set left/right/translate inline here — that was the collapse bug.
    <div
      dir="ltr"
      className="fixed left-1/2 z-40 w-max max-w-[96vw] -translate-x-1/2 touch-pan-x"
      style={dockStyle}
      onPointerDown={startDrag}
      onPointerMove={moveDrag}
      onPointerUp={endDrag}
    >
      <div
        dir="rtl"
        className="mv-scroll-none pointer-events-auto flex w-max max-w-full flex-row flex-nowrap items-center gap-1.5 overflow-x-auto rounded-2xl border border-border bg-card/95 px-3 py-2 shadow-lg backdrop-blur-md"
        style={{ cursor: dragY !== null ? "grabbing" : "grab" }}
        role="toolbar"
        aria-label="סרגל הכלים"
      >
        {/* Pen with subtype popover */}
        <Popover open={penPopover} onOpenChange={setPenPopover}>
          <PopoverTrigger asChild>
            <button
              type="button"
              onClick={() => {
                if (tool === "pen") setPenPopover(true);
                else setTool("pen");
              }}
              aria-label={`עט כתיבה — ${PEN_TYPE_META[penType].label}`}
              aria-pressed={tool === "pen"}
              title="עט כתיבה (P) — לחיצה נוספת לבחירת סוג העט"
              className={`flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl transition-all ${
                tool === "pen"
                  ? "bg-mv-forest text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
            >
              <PenIcon className="h-4.5 w-4.5" aria-hidden />
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-44 p-1.5" side={dockPos === "top" ? "bottom" : "top"}>
            <div className="px-1.5 pb-1 text-[11.5px] font-semibold text-muted-foreground">סוג העט</div>
            {(Object.keys(PEN_TYPE_META) as PenType[]).map((pt) => {
              const meta = PEN_TYPE_META[pt];
              const Icon = meta.icon;
              return (
                <button
                  key={pt}
                  type="button"
                  onClick={() => {
                    setPenType(pt);
                    setPenPopover(false);
                  }}
                  className={`flex w-full items-center gap-2 rounded-lg px-2 py-2 text-[13px] transition-colors ${
                    penType === pt ? "bg-mv-forest-highlight font-semibold text-mv-forest" : "hover:bg-accent"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden />
                  {meta.label}
                </button>
              );
            })}
          </PopoverContent>
        </Popover>

        {toolBtn("highlighter", "מרקר חכם (H)", <Highlighter className="h-4.5 w-4.5" aria-hidden />)}
        {toolBtn("eraser", "מחק (E)", <Eraser className="h-4.5 w-4.5" aria-hidden />)}
        {toolBtn("lasso", "לאסו — בחירה, הזזה והעתקה (L)", <Lasso className="h-4.5 w-4.5" aria-hidden />)}
        {toolBtn("text", "תיבת טקסט (T)", <Type className="h-4.5 w-4.5" aria-hidden />)}
        {toolBtn("latex", "נוסחאות — LaTeX (M)", <Sigma className="h-4.5 w-4.5" aria-hidden />)}

        {/* Media (image / sticky) */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="הוספת מדיה — תמונה או פתקית"
              title="הוספת מדיה"
              aria-pressed={tool === "media"}
              className={`flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl transition-all ${
                tool === "media"
                  ? "bg-mv-forest text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
            >
              <ImagePlus className="h-4.5 w-4.5" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="center" side={dockPos === "top" ? "bottom" : "top"}>
            <DropdownMenuLabel className="text-[12px]">הוספה לעמוד</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => void handleImagePick()}>
              <ImagePlus className="h-4 w-4" aria-hidden /> תמונה מהמכשיר
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                setTool("media");
                toast("בחר מקום לפתקית הדביקה", { description: "לחיצה על הדף תציב פתקית" });
              }}
            >
              <StickyNote className="h-4 w-4" aria-hidden /> פתקית דביקה
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handlePdfImport}>
              <FileText className="h-4 w-4" aria-hidden /> ייבוא PDF למחברת
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Shapes */}
        <Popover open={shapePopover} onOpenChange={setShapePopover}>
          <PopoverTrigger asChild>
            <button
              type="button"
              onClick={() => {
                if (tool === "shapes") setShapePopover(true);
                else setTool("shapes");
              }}
              aria-label="צורות גיאומטריות (S)"
              aria-pressed={tool === "shapes"}
              title="צורות גיאומטריות (S)"
              className={`flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl transition-all ${
                tool === "shapes"
                  ? "bg-mv-forest text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
            >
              {shapeKind === "line" && <Minus className="h-4.5 w-4.5" aria-hidden />}
              {shapeKind === "arrow" && <ArrowUpRight className="h-4.5 w-4.5" aria-hidden />}
              {shapeKind === "rect" && <Square className="h-4.5 w-4.5" aria-hidden />}
              {shapeKind === "ellipse" && <Circle className="h-4.5 w-4.5" aria-hidden />}
              {shapeKind === "triangle" && <Triangle className="h-4.5 w-4.5" aria-hidden />}
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-40 p-1.5" side={dockPos === "top" ? "bottom" : "top"}>
            <div className="px-1.5 pb-1 text-[11.5px] font-semibold text-muted-foreground">בחר צורה</div>
            {SHAPE_TOOLS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setShapeKind(s.id);
                  setShapePopover(false);
                }}
                className={`flex w-full items-center gap-2 rounded-lg px-2 py-2 text-[13px] transition-colors ${
                  shapeKind === s.id ? "bg-mv-forest-highlight font-semibold text-mv-forest" : "hover:bg-accent"
                }`}
              >
                {s.id === "line" && <Minus className="h-4 w-4" aria-hidden />}
                {s.id === "arrow" && <ArrowUpRight className="h-4 w-4" aria-hidden />}
                {s.id === "rect" && <Square className="h-4 w-4" aria-hidden />}
                {s.id === "ellipse" && <Circle className="h-4 w-4" aria-hidden />}
                {s.id === "triangle" && <Triangle className="h-4 w-4" aria-hidden />}
                {s.label}
              </button>
            ))}
            <p className="px-2 pt-1.5 text-[10.5px] leading-relaxed text-muted-foreground">
              טיפ: מציירים ביד חופשית ומחכים חצי שנייה — הקו הופך לצורה מושלמת
            </p>
          </PopoverContent>
        </Popover>

        {toolBtn("laser", "מצביע לייזר", <Zap className="h-4.5 w-4.5" aria-hidden />)}
        {toolBtn("pan", "כלי יד — גרירת הדף", <Hand className="h-4.5 w-4.5" aria-hidden />)}

        <div className="h-6 w-px shrink-0 bg-border" aria-hidden />

        {/* Quick colors — fixed 26px circles with a constant 10px gap so the
            active ring (ring-2 + ring-offset-2) can never touch its neighbor.
            Double-click a circle to replace that slot via the Color Studio. */}
        <div className="flex shrink-0 items-center gap-2.5 px-1">
          {quickColors.map((c, i) => (
            <button
              key={`${c}-${i}`}
              type="button"
              aria-label={`צבע ${c}`}
              aria-pressed={activeColor === c}
              title="לחיצה — בחירה · לחיצה כפולה — החלפת העיגול"
              onClick={() => applyQuickColor(c)}
              onDoubleClick={() => openColorStudio(i)}
              className={`h-[26px] w-[26px] shrink-0 cursor-pointer rounded-full transition-[box-shadow] hover:brightness-110 ${
                activeColor === c
                  ? "ring-2 ring-white ring-offset-2 ring-offset-[#17201D]"
                  : "ring-0"
              }`}
              style={{ background: c }}
            />
          ))}
          <button
            ref={colorStudioAnchorRef}
            type="button"
            onClick={() => openColorStudio(null)}
            aria-label="סטודיו צבעים"
            title="סטודיו צבעים — 40+ צבעים, בורר חופשי ודוגם צבע"
            className="flex h-[30px] w-[30px] shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <Palette className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <div className="h-6 w-px shrink-0 bg-border" aria-hidden />

        {/* Quick widths */}
        <div className="flex shrink-0 items-center gap-0.5">
          {PEN_WIDTHS.map((w) => (
            <button
              key={w.id}
              type="button"
              aria-label={`עובי ${w.label}`}
              aria-pressed={strokeWidth === w.value}
              title={`עובי ${w.label}`}
              onClick={() => setStrokeWidth(w.value)}
              className={`flex h-9 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl transition-all ${
                strokeWidth === w.value
                  ? "bg-mv-forest-highlight text-mv-forest"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
            >
              <span
                className="block rounded-full bg-current"
                style={{ width: 16, height: Math.min(7, w.value + 1) }}
                aria-hidden
              />
            </button>
          ))}
        </div>

        {/* Ink settings (opacity + stylus-only) */}
        <Popover open={inkPopover} onOpenChange={setInkPopover}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label="הגדרות דיו"
              title="שקיפות, עובי מדויק ודחיית כף יד"
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl text-muted-foreground transition-all hover:bg-accent hover:text-foreground"
            >
              <Droplet className="h-4.5 w-4.5" aria-hidden />
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-64 p-3" side={dockPos === "top" ? "bottom" : "top"}>
            <div className="flex items-center justify-between pb-1">
              <Label className="text-[12.5px]">שקיפות</Label>
              <span className="text-[11.5px] text-muted-foreground">{Math.round(opacity * 100)}%</span>
            </div>
            <Slider
              value={[Math.round(opacity * 100)]}
              min={10}
              max={100}
              step={5}
              onValueChange={([v]) => setOpacity(v / 100)}
              aria-label="שקיפות"
            />
            <div className="mt-3 flex items-center justify-between pb-1">
              <Label className="text-[12.5px]">עובי מדויק</Label>
              <span className="text-[11.5px] text-muted-foreground">{strokeWidth.toFixed(1)}px</span>
            </div>
            <Slider
              value={[strokeWidth]}
              min={0.5}
              max={12}
              step={0.1}
              onValueChange={([v]) => setStrokeWidth(Math.round(v * 10) / 10)}
              aria-label="עובי מדויק"
            />
            <div className="mt-3 flex items-center justify-between rounded-lg border border-border px-2 py-1.5">
              <div>
                <div className="text-[12.5px] font-medium">מצב עט בלבד</div>
                <div className="text-[10.5px] text-muted-foreground">דחיית כף יד — מגע לא מצייר</div>
              </div>
              <Switch checked={stylusOnly} onCheckedChange={setStylusOnly} aria-label="מצב עט בלבד" />
            </div>
          </PopoverContent>
        </Popover>

        {/* Eraser settings trigger shown when eraser active */}
        <Popover open={eraserPopover} onOpenChange={setEraserPopover}>
          <PopoverTrigger asChild>
            <button
              type="button"
              onClick={() => setEraserPopover(true)}
              className={`flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl transition-all ${
                tool === "eraser"
                  ? "bg-mv-forest text-primary-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
              aria-label="הגדרות מחק"
              title="הגדרות מחק — לחיצה שנייה על המחק פותחת גם"
            >
              <MousePointer2 className="h-4 w-4" aria-hidden />
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-60 p-3" side={dockPos === "top" ? "bottom" : "top"}>
            <div className="pb-1 text-[12.5px] font-semibold">מצב מחיקה</div>
            <div className="grid grid-cols-2 gap-1.5 pb-2">
              <button
                type="button"
                onClick={() => setEraserMode("stroke")}
                className={`rounded-lg border py-2 text-[12px] transition-colors ${
                  eraserMode === "stroke"
                    ? "border-mv-forest bg-mv-forest-highlight font-semibold text-mv-forest"
                    : "border-border hover:bg-accent"
                }`}
              >
                מחק קו שלם
              </button>
              <button
                type="button"
                onClick={() => setEraserMode("precision")}
                className={`rounded-lg border py-2 text-[12px] transition-colors ${
                  eraserMode === "precision"
                    ? "border-mv-forest bg-mv-forest-highlight font-semibold text-mv-forest"
                    : "border-border hover:bg-accent"
                }`}
              >
                מחק חלקי מדויק
              </button>
            </div>
            <div className="flex items-center justify-between pb-1">
              <Label className="text-[12.5px]">גודל המחק</Label>
              <span className="text-[11.5px] text-muted-foreground">{eraserSize}px</span>
            </div>
            <Slider
              value={[eraserSize]}
              min={6}
              max={60}
              step={2}
              onValueChange={([v]) => setEraserSize(v)}
              aria-label="גודל מחק"
            />
          </PopoverContent>
        </Popover>
        {/* AI handwriting recognition */}
        <div className="h-6 w-px shrink-0 bg-border" aria-hidden />
        <button
          type="button"
          onClick={startHandwritingOcr}
          aria-label="זיהוי כתב AI"
          title="זיהוי כתב AI — המרת כתב יד לטקסט (בחירה או כל העמוד)"
          className="flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-xl px-2 text-muted-foreground transition-all hover:bg-accent hover:text-foreground"
        >
          <Sparkles className="h-4 w-4" aria-hidden />
          <span className="text-[11px] font-bold leading-none" dir="ltr">
            אA
          </span>
        </button>
      </div>
      {colorStudioOpen && (
        <ColorStudioPopover
          key={`${isHighlighter ? "hl" : "pen"}-${studioSession}`}
          anchorRef={colorStudioAnchorRef}
          open={colorStudioOpen}
          onClose={() => setColorStudioOpen(false)}
          assignSlot={assignSlot}
          tool={isHighlighter ? "highlighter" : "pen"}
          dockPos={dockPos}
        />
      )}
    </div>
  );
}
