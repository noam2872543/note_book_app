"use client";

import { useEffect, useState } from "react";
import {
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  SquareCheck,
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  Trash2,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ElementData } from "@/engine/types";
import { INK_COLORS } from "@/lib/constants";
import { useEditorStore } from "@/store/useEditorStore";

/**
 * Formatting toolbar shown while a text element is being edited.
 * Uses document.execCommand for rich text + store updates for box props.
 */
export function TextToolbar() {
  const editingElementId = useEditorStore((s) => s.editingElementId);
  const content = useEditorStore((s) => s.content);
  const activePageId = useEditorStore((s) => s.activePageId);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const element =
    editingElementId && activePageId
      ? content[activePageId]?.elements.find((e) => e.id === editingElementId) ?? null
      : null;

  if (!element || (element.type !== "text" && element.type !== "sticky")) return null;
  const isText = element.type === "text";

  const domEditor = (): HTMLElement | null =>
    document.querySelector(`[data-element-id="${element!.id}"] .mv-text-content`);

  const syncFromDom = () => {
    const dom = domEditor();
    if (!dom || !element) return;
    const store = useEditorStore.getState();
    const current = store.content[element.pageId]?.elements.find((e) => e.id === element.id);
    if (!current) return;
    if (current.content.type === "text") {
      store.updateElementLive({ ...current, content: { ...current.content, html: dom.innerHTML } });
    } else if (current.content.type === "sticky") {
      store.updateElementLive({ ...current, content: { ...current.content, text: dom.innerText } });
    }
  };

  const exec = (command: string, value?: string) => {
    document.execCommand(command, false, value);
    syncFromDom();
  };

  const updateElement = (patch: (el: ElementData) => ElementData) => {
    const store = useEditorStore.getState();
    const current = store.content[element!.pageId]?.elements.find((e) => e.id === element!.id);
    if (current) store.updateElementLive(patch(current));
  };

  const fontSize = element.content.type === "text" ? element.content.fontSize : 14.5;
  const align = element.content.type === "text" ? element.content.align : "start";
  const textColor = element.content.type === "text" ? element.content.color : "#1B221F";

  const btn =
    "flex h-8 min-w-8 px-1.5 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground";

  return (
    <div
      className="absolute start-1/2 top-3 z-[900] -translate-x-1/2 rtl:translate-x-1/2"
      style={{ transform: "translateX(50%)" }}
      role="toolbar"
      aria-label="עיצוב טקסט"
    >
      <div
        className="flex items-center gap-0.5 rounded-2xl border border-border bg-card px-1.5 py-1"
        style={{ boxShadow: "0 8px 24px rgba(20,30,25,0.14)" }}
      >
        {isText && (
          <>
            <button type="button" className={btn} onClick={() => exec("bold")} aria-label="מודגש">
              <Bold className="h-4 w-4" aria-hidden />
            </button>
            <button type="button" className={btn} onClick={() => exec("italic")} aria-label="נטוי">
              <Italic className="h-4 w-4" aria-hidden />
            </button>
            <button type="button" className={btn} onClick={() => exec("underline")} aria-label="קו תחתון">
              <Underline className="h-4 w-4" aria-hidden />
            </button>
            <span className="mx-0.5 w-px self-stretch bg-border" aria-hidden />
            <button
              type="button"
              className={btn}
              onClick={() => exec("insertUnorderedList")}
              aria-label="רשימת תבליטים"
            >
              <List className="h-4 w-4" aria-hidden />
            </button>
            <button
              type="button"
              className={btn}
              onClick={() => exec("insertOrderedList")}
              aria-label="רשימה ממוספרת"
            >
              <ListOrdered className="h-4 w-4" aria-hidden />
            </button>
            <button
              type="button"
              className={btn}
              onClick={() =>
                exec(
                  "insertHTML",
                  '<span class="mv-check" data-checked="0" contenteditable="false"></span>&nbsp;'
                )
              }
              aria-label="הוסף צ׳קבוקס"
            >
              <SquareCheck className="h-4 w-4" aria-hidden />
            </button>
            <span className="mx-0.5 w-px self-stretch bg-border" aria-hidden />
            <Popover open={paletteOpen} onOpenChange={setPaletteOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className={btn}
                  aria-label="צבע טקסט"
                  onClick={() => setPaletteOpen(true)}
                >
                  <span
                    className="h-4 w-4 rounded-full border border-border"
                    style={{ background: textColor }}
                    aria-hidden
                  />
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-52 p-2" side="bottom">
                <div className="mb-1.5 text-[12px] font-semibold text-muted-foreground">צבע הטקסט</div>
                <div className="grid grid-cols-5 gap-1.5">
                  {INK_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`צבע ${c}`}
                      onClick={() => {
                        exec("foreColor", c);
                        updateElement((el) =>
                          el.content.type === "text"
                            ? { ...el, content: { ...el.content, color: c } }
                            : el
                        );
                        setPaletteOpen(false);
                      }}
                      className="h-6 w-6 rounded-full border border-border transition-transform hover:scale-110"
                      style={{ background: c }}
                    />
                  ))}
                </div>
              </PopoverContent>
            </Popover>
            <Select
              value={String(Math.round(fontSize))}
              onValueChange={(v) => {
                const size = Number(v);
                updateElement((el) =>
                  el.content.type === "text" ? { ...el, content: { ...el.content, fontSize: size } } : el
                );
                domEditor()?.focus();
              }}
            >
              <SelectTrigger className="h-8 w-[62px] border-0 bg-transparent text-[12.5px] shadow-none focus:ring-0" aria-label="גודל גופן">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[12, 14, 16, 18, 20, 24, 32, 48].map((s) => (
                  <SelectItem key={s} value={String(s)}>
                    {s}px
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="mx-0.5 w-px self-stretch bg-border" aria-hidden />
            {(["start", "center", "end"] as const).map((a) => (
              <button
                key={a}
                type="button"
                className={`${btn} ${align === a ? "bg-accent text-foreground" : ""}`}
                onClick={() => {
                  updateElement((el) =>
                    el.content.type === "text" ? { ...el, content: { ...el.content, align: a } } : el
                  );
                  domEditor()?.focus();
                }}
                aria-label={`יישור ${a === "start" ? "להתחלה" : a === "center" ? "למרכז" : "לסוף"}`}
                aria-pressed={align === a}
              >
                {a === "start" && <AlignStartVertical className="h-4 w-4" aria-hidden />}
                {a === "center" && <AlignCenterVertical className="h-4 w-4" aria-hidden />}
                {a === "end" && <AlignEndVertical className="h-4 w-4" aria-hidden />}
              </button>
            ))}
            <span className="mx-0.5 w-px self-stretch bg-border" aria-hidden />
          </>
        )}
        <button
          type="button"
          className={`${btn} hover:bg-destructive/10 hover:text-destructive`}
          onClick={() => {
            useEditorStore.getState().setEditingElementId(null);
            useEditorStore.getState().deleteElementsBatch([element.id]);
          }}
          aria-label="מחק תיבת טקסט"
        >
          <Trash2 className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}
