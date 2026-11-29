"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Pipette, Plus, Star } from "lucide-react";
import {
  COLOR_CATEGORIES,
  colorName,
  hexToHsv,
  hsvToHex,
  isValidHex,
  normalizeHex,
} from "@/constants/colorPalettes";
import { useEditorStore } from "@/store/useEditorStore";
import { getEngineInstance } from "@/engine/engineAccess";

interface ColorStudioPopoverProps {
  anchorRef: React.RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  /** When set, picking a color replaces this quick-bar slot and closes. */
  assignSlot: number | null;
  tool: "pen" | "highlighter";
  dockPos: "top" | "bottom";
}

type Tab = "palettes" | "custom";

const POPOVER_WIDTH = 310;

export function ColorStudioPopover({ anchorRef, open, onClose, assignSlot, tool, dockPos }: ColorStudioPopoverProps) {
  const [tab, setTab] = useState<Tab>("palettes");
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [hexDraft, setHexDraft] = useState("");
  const [sampling, setSampling] = useState(false);
  const samplingRef = useRef(false);
  useEffect(() => {
    samplingRef.current = sampling;
  }, [sampling]);

  const color = useEditorStore((s) => s.color);
  const highlighterColor = useEditorStore((s) => s.highlighterColor);
  const recentColors = useEditorStore((s) => s.recentColors);
  const favoriteColors = useEditorStore((s) => s.favoriteColors);

  const popRef = useRef<HTMLDivElement | null>(null);
  const activeColor = tool === "pen" ? color : highlighterColor;

  const [hsv, setHsv] = useState<{ h: number; s: number; v: number }>(() => hexToHsv(activeColor) ?? { h: 150, s: 0.6, v: 0.3 });

  // Note: the parent remounts this component (key) on every open, so all
  // internal state (tab, hex draft, hsv) initializes fresh from the props.

  // Fixed positioning from the anchor's bounding rect (immune to the dock's
  // overflow-x-auto clipping — rendered in a portal above everything).
  useEffect(() => {
    if (!open) return;
    const anchorEl = anchorRef.current;
    if (!anchorEl) return;
    const compute = () => {
      const r = anchorEl.getBoundingClientRect();
      const estHeight = 470;
      const margin = 8;
      let left = r.left + r.width / 2 - POPOVER_WIDTH / 2;
      left = Math.max(margin, Math.min(window.innerWidth - POPOVER_WIDTH - margin, left));
      let top: number;
      if (dockPos === "top" && r.bottom + estHeight + 12 >= window.innerHeight) {
        top = Math.max(margin, r.top - estHeight - 10);
      } else if (dockPos === "bottom") {
        top = Math.max(margin, r.top - estHeight - 10);
      } else {
        top = r.bottom + 10;
      }
      setPos({ top, left });
    };
    compute();
    window.addEventListener("resize", compute);
    return () => window.removeEventListener("resize", compute);
  }, [open, anchorRef, dockPos]);

  // Close on outside press / Escape (unless page-sampling mode is active).
  useEffect(() => {
    if (!open) return;
    const anchorEl = anchorRef.current;
    const onPointerDown = (e: PointerEvent) => {
      if (samplingRef.current) return;
      const target = e.target as Node;
      if (popRef.current?.contains(target)) return;
      if (anchorEl?.contains(target)) return;
      onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, anchorRef, onClose]);

  function applyColor(rawHex: string) {
    const normalized = normalizeHex(rawHex);
    const store = useEditorStore.getState();
    if (tool === "pen") store.setColor(normalized);
    else store.setHighlighterColor(normalized);
    store.addRecentColor(normalized);
    setHexDraft(normalized);
    if (assignSlot !== null) {
      store.assignQuickColor(tool, assignSlot, normalized);
      onClose();
    }
  }

  // Page-sampling eyedropper fallback (Firefox / Safari): the next pointer
  // press on the canvas is intercepted in the capture phase (so the engine
  // never starts a stroke) and its composited pixel is read.
  useEffect(() => {
    if (!sampling) return;
    const prevCursor = document.body.style.cursor;
    document.body.style.cursor = "crosshair";
    const handler = (e: PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const engine = getEngineInstance();
      const hex = engine?.samplePixelAtClient(e.clientX, e.clientY);
      setSampling(false);
      if (hex) applyColor(hex);
    };
    window.addEventListener("pointerdown", handler, true);
    return () => {
      document.body.style.cursor = prevCursor;
      window.removeEventListener("pointerdown", handler, true);
    };
  }, [sampling]);

  if (!open || !pos || typeof document === "undefined") return null;

  function commitHsv(next: { h: number; s: number; v: number }) {
    setHsv(next);
    applyColor(hsvToHex(next.h, next.s, next.v));
  }

  function commitHexDraft() {
    if (isValidHex(hexDraft)) {
      const normalized = normalizeHex(hexDraft);
      setHsv(hexToHsv(normalized) ?? hsv);
      applyColor(normalized);
    } else {
      setHexDraft(activeColor);
    }
  }

  async function startEyedropper() {
    const EyeDropperApi = (window as unknown as { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper;
    if (EyeDropperApi) {
      try {
        const result = await new EyeDropperApi().open();
        applyColor(result.sRGBHex);
        return;
      } catch {
        return; // user cancelled the native picker
      }
    }
    setSampling(true);
  }

  const saveToQuickBar = () => {
    useEditorStore.getState().assignQuickColor(tool, null, activeColor);
  };

  const circleBtn =
    "h-6 w-6 shrink-0 cursor-pointer rounded-full border border-black/10 transition-transform hover:scale-115";

  return createPortal(
    <div
      ref={popRef}
      dir="rtl"
      role="dialog"
      aria-label="סטודיו צבעים"
      className="fixed z-[1200] overflow-hidden rounded-2xl border border-border bg-card shadow-[0_24px_60px_-12px_rgba(15,30,24,0.5)]"
      style={{ top: pos.top, left: pos.left, width: POPOVER_WIDTH }}
    >
      {/* Header + tabs */}
      <div className="border-b border-border px-3 pt-3 pb-2">
        <div className="flex items-center justify-between gap-2 pb-2">
          <h3 className="text-[13.5px] font-bold">סטודיו צבעים</h3>
          <span className="rounded-full bg-mv-forest-highlight px-2 py-0.5 text-[10.5px] font-semibold text-mv-forest">
            {tool === "pen" ? "עט" : "מרקר"}
          </span>
        </div>
        {assignSlot !== null && (
          <p className="pb-1.5 text-[11px] leading-snug text-muted-foreground">
            בחרו צבע — הוא יחליף את העיגול שנבחר בסרגל המהיר
          </p>
        )}
        <div className="flex gap-1 rounded-xl bg-muted p-0.5" role="tablist" aria-label="טאבים בסטודיו הצבעים">
          {(
            [
              { id: "palettes" as Tab, label: "פלטות צבעים" },
              { id: "custom" as Tab, label: "צבע מותאם אישית" },
            ]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`flex-1 cursor-pointer rounded-lg px-2 py-1.5 text-[12px] font-semibold transition-colors ${
                tab === t.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="max-h-[min(62vh,520px)] overflow-y-auto px-3 py-3">
        {tab === "palettes" ? (
          <div className="flex flex-col gap-4">
            {favoriteColors.length > 0 && (
              <section>
                <h4 className="pb-1.5 text-[11px] font-bold text-muted-foreground">מועדפים</h4>
                <div className="flex flex-wrap items-center gap-1.5">
                  {favoriteColors.map((c) => (
                    <button
                      key={c}
                      type="button"
                      title={colorName(c)}
                      aria-label={`צבע ${colorName(c)}`}
                      onClick={() => applyColor(c)}
                      className={circleBtn}
                      style={{ background: c }}
                    />
                  ))}
                </div>
              </section>
            )}

            {COLOR_CATEGORIES.map((cat) => (
              <section key={cat.id}>
                <h4 className="pb-0.5 text-[12px] font-bold">
                  {cat.nameHe}
                  <span className="pr-1.5 text-[10.5px] font-normal text-muted-foreground">{cat.description}</span>
                </h4>
                <div className="grid grid-cols-8 gap-1.5 pt-1.5">
                  {cat.colors.map((c) => (
                    <button
                      key={`${cat.id}-${c.hex}`}
                      type="button"
                      title={`${c.nameHe} · ${c.hex}`}
                      aria-label={`צבע ${c.nameHe}`}
                      aria-pressed={activeColor.toUpperCase() === c.hex.toUpperCase()}
                      onClick={() => applyColor(c.hex)}
                      className={`h-6 w-6 cursor-pointer rounded-full border border-black/10 transition-transform hover:scale-115 ${
                        activeColor.toUpperCase() === c.hex.toUpperCase()
                          ? "ring-2 ring-mv-forest ring-offset-1 ring-offset-card"
                          : ""
                      }`}
                      style={{ background: c.hex }}
                    />
                  ))}
                </div>
              </section>
            ))}

            <section className="border-t border-border pt-3">
              <h4 className="pb-1.5 text-[11px] font-bold text-muted-foreground">צבעים אחרונים</h4>
              {recentColors.length === 0 ? (
                <p className="pb-2 text-[11px] text-muted-foreground">עדיין אין צבעים אחרונים — בחרו צבע כדי להתחיל</p>
              ) : (
                <div className="flex items-center gap-1.5 pb-2">
                  {recentColors.map((c) => {
                    const isFav = favoriteColors.includes(c);
                    return (
                      <span key={c} className="relative">
                        <button
                          type="button"
                          title={colorName(c)}
                          aria-label={`צבע אחרון ${colorName(c)}`}
                          onClick={() => applyColor(c)}
                          className={circleBtn}
                          style={{ background: c }}
                        />
                        <button
                          type="button"
                          aria-label={isFav ? "הסר מהמועדפים" : "הוסף למועדפים"}
                          onClick={() => useEditorStore.getState().toggleFavoriteColor(c)}
                          className={`absolute -top-1 -left-1 flex h-3.5 w-3.5 cursor-pointer items-center justify-center rounded-full border border-border bg-card ${
                            isFav ? "text-amber-500" : "text-muted-foreground/50"
                          }`}
                        >
                          <Star className="h-2.5 w-2.5" fill={isFav ? "currentColor" : "none"} aria-hidden />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}
              <button
                type="button"
                onClick={saveToQuickBar}
                className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-mv-forest/40 py-2 text-[12px] font-semibold text-mv-foreground transition-colors hover:bg-mv-forest-highlight"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden />
                שמור צבע לסרגל המהיר
              </button>
            </section>
          </div>
        ) : (
          <div className="flex flex-col gap-3.5">
            {/* 2D Saturation / Value area */}
            <div>
              <SaturationValuePicker hsv={hsv} onChange={(s, v) => commitHsv({ h: hsv.h, s, v })} />
            </div>

            {/* Hue slider */}
            <div>
              <label className="pb-1 block text-[11px] font-semibold text-muted-foreground" htmlFor="mv-hue-slider">
                גוון (Hue)
              </label>
              <HueSlider hue={hsv.h} onChange={(h) => commitHsv({ h, s: hsv.s, v: hsv.v })} />
            </div>

            {/* HEX input + eyedropper */}
            <div className="flex items-center gap-2">
              <span
                className="h-9 w-9 shrink-0 rounded-lg border border-border"
                style={{ background: activeColor }}
                aria-hidden
              />
              <div className="flex-1">
                <label className="pb-0.5 block text-[11px] font-semibold text-muted-foreground" htmlFor="mv-hex-input">
                  קוד צבע HEX
                </label>
                <input
                  id="mv-hex-input"
                  dir="ltr"
                  value={hexDraft}
                  onChange={(e) => setHexDraft(e.target.value)}
                  onBlur={commitHexDraft}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitHexDraft();
                  }}
                  maxLength={7}
                  spellCheck={false}
                  aria-label="קוד צבע HEX"
                  className="h-8 w-full rounded-lg border border-border bg-background px-2 font-mono text-[12.5px] outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
              <button
                type="button"
                onClick={() => void startEyedropper()}
                title="דגימת צבע מהדף"
                aria-label="דגימת צבע מהדף"
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <Pipette className="h-4 w-4" aria-hidden />
              </button>
            </div>

            <p className="rounded-lg bg-muted px-2.5 py-2 text-[10.5px] leading-relaxed text-muted-foreground">
              {sampling
                ? "מצב דגימה פעיל — לחצו על הדף כדי לקחת את הצבע מהנקודה"
                : "הצבע שנבחר מוחל מיד על הדיו ונשמר אחרי רענון."}
            </p>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

// ---------------------------------------------------------------------------
// Saturation / Value 2D picker
// ---------------------------------------------------------------------------

function SaturationValuePicker({
  hsv,
  onChange,
}: {
  hsv: { h: number; s: number; v: number };
  onChange: (s: number, v: number) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  const pick = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const s = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const v = Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height));
    onChange(s, v);
  };

  return (
    <div
      ref={ref}
      className="relative h-36 w-full cursor-crosshair touch-none rounded-xl border border-black/10"
      style={{
        background: `linear-gradient(to top, #000, rgba(0,0,0,0)), linear-gradient(to right, #fff, hsl(${hsv.h},100%,50%))`,
      }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        pick(e);
      }}
      onPointerMove={(e) => {
        if (e.buttons > 0) pick(e);
      }}
      role="slider"
      aria-label="רוויה ובהירות"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(hsv.v * 100)}
      aria-valuetext={`רוויה ${Math.round(hsv.s * 100)}%, בהירות ${Math.round(hsv.v * 100)}%`}
    >
      <span
        className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-md"
        style={{
          left: `${hsv.s * 100}%`,
          top: `${(1 - hsv.v) * 100}%`,
          background: hsvToHex(hsv.h, hsv.s, hsv.v),
        }}
        aria-hidden
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Hue slider
// ---------------------------------------------------------------------------

function HueSlider({ hue, onChange }: { hue: number; onChange: (h: number) => void }) {
  const ref = useRef<HTMLDivElement | null>(null);

  const pick = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const h = Math.min(359.9, Math.max(0, ((e.clientX - r.left) / r.width) * 360));
    onChange(h);
  };

  return (
    <div
      ref={ref}
      id="mv-hue-slider"
      className="relative h-4 w-full cursor-ew-resize touch-none rounded-full border border-black/10"
      style={{
        background: "linear-gradient(to right, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)",
      }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        pick(e);
      }}
      onPointerMove={(e) => {
        if (e.buttons > 0) pick(e);
      }}
      role="slider"
      aria-label="גוון צבע"
      aria-valuemin={0}
      aria-valuemax={360}
      aria-valuenow={Math.round(hue)}
    >
      <span
        className="pointer-events-none absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-md"
        style={{ left: `${(hue / 360) * 100}%`, background: `hsl(${hue},100%,50%)` }}
        aria-hidden
      />
    </div>
  );
}
