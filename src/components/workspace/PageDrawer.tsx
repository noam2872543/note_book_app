"use client";

import { useState } from "react";
import { Plus, Copy, Trash2, Bookmark, FilePlus2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { PaperType } from "@/engine/types";
import { PAPER_TYPE_OPTIONS } from "@/lib/constants";
import { useEditorStore } from "@/store/useEditorStore";
import { toast } from "sonner";

export function PageDrawer() {
  const drawerOpen = useEditorStore((s) => s.drawerOpen);
  const pages = useEditorStore((s) => s.pages);
  const activePageId = useEditorStore((s) => s.activePageId);
  const setActivePage = useEditorStore((s) => s.setActivePage);
  const duplicatePageAction = useEditorStore((s) => s.duplicatePageAction);
  const deletePageAction = useEditorStore((s) => s.deletePageAction);
  const reorderPagesAction = useEditorStore((s) => s.reorderPagesAction);
  const addPage = useEditorStore((s) => s.addPage);
  const updatePageConfig = useEditorStore((s) => s.updatePageConfig);

  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  if (!drawerOpen) return null;

  async function handleDrop(targetIndex: number) {
    if (!dragId) return;
    const ids = pages.map((p) => p.id);
    const from = ids.indexOf(dragId);
    if (from === -1 || from === targetIndex) {
      setDragId(null);
      setDragOverIndex(null);
      return;
    }
    ids.splice(from, 1);
    ids.splice(targetIndex, 0, dragId);
    setDragId(null);
    setDragOverIndex(null);
    await reorderPagesAction(ids);
  }

  async function addPageWithTemplate(type?: PaperType) {
    const page = await addPage(type ? { paperType: type } : undefined);
    if (page) toast.success("עמוד חדש נוסף");
  }

  return (
    <aside
      className="absolute end-0 top-0 z-[650] flex h-full w-[220px] flex-col border-s border-border bg-card/97 backdrop-blur-md"
      aria-label="מגירת עמודים"
    >
      <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
        <span className="text-[12.5px] font-bold tracking-tight">עמודים</span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="הוסף עמוד חדש">
              <Plus className="h-4 w-4" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuLabel className="text-[12px]">עמוד חדש עם תבנית</DropdownMenuLabel>
            {PAPER_TYPE_OPTIONS.map((opt) => (
              <DropdownMenuItem key={opt.id} onClick={() => void addPageWithTemplate(opt.id)}>
                <FilePlus2 className="h-4 w-4" aria-hidden /> {opt.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto mv-scroll p-2">
        {pages.map((page, index) => (
          <div
            key={page.id}
            draggable
            onDragStart={() => setDragId(page.id)}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverIndex(index);
            }}
            onDrop={() => void handleDrop(index)}
            onDragEnd={() => {
              setDragId(null);
              setDragOverIndex(null);
            }}
            className={`group relative mb-2 cursor-pointer rounded-lg border transition-all ${
              page.id === activePageId
                ? "border-mv-forest ring-2 ring-mv-forest/30"
                : "border-border hover:border-mv-forest/40"
            } ${dragId === page.id ? "opacity-40" : ""} ${dragOverIndex === index && dragId !== page.id ? "border-t-2 border-t-mv-forest" : ""}`}
            onClick={() => setActivePage(page.id)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter") setActivePage(page.id);
            }}
            aria-label={`עמוד ${index + 1}`}
            aria-current={page.id === activePageId ? "true" : undefined}
          >
            <div className="relative aspect-[3/4] w-full overflow-hidden rounded-md bg-white">
              {page.thumbnailDataUrl ? (
                <img
                  src={page.thumbnailDataUrl}
                  alt={`תצוגה מוקטנת של עמוד ${index + 1}`}
                  className="h-full w-full object-cover"
                  draggable={false}
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-secondary text-[10.5px] text-muted-foreground">
                  תצוגה מקדימה
                </div>
              )}
              <span
                className="absolute bottom-1 end-1 rounded-md bg-background/85 px-1.5 py-0.5 text-[10px] font-semibold text-foreground"
                aria-hidden
              >
                {index + 1}
              </span>
              {page.isBookmarked && (
                <Bookmark className="absolute top-1 end-1 h-4 w-4 fill-mv-amber text-mv-amber" aria-hidden />
              )}
            </div>

            {/* Hover actions */}
            <div className="absolute inset-x-0 top-0 flex justify-center gap-0.5 p-1 opacity-0 transition-opacity group-hover:opacity-100">
              <button
                type="button"
                className="flex h-6 w-6 items-center justify-center rounded-md bg-background/90 text-foreground shadow-sm hover:bg-accent"
                aria-label="סמן עמוד בסימנייה"
                title={page.isBookmarked ? "הסר סימנייה" : "הוסף סימנייה"}
                onClick={(e) => {
                  e.stopPropagation();
                  void updatePageConfig(page.id, { isBookmarked: !page.isBookmarked });
                }}
              >
                <Bookmark className={`h-3.5 w-3.5 ${page.isBookmarked ? "fill-mv-amber text-mv-amber" : ""}`} aria-hidden />
              </button>
              <button
                type="button"
                className="flex h-6 w-6 items-center justify-center rounded-md bg-background/90 text-foreground shadow-sm hover:bg-accent"
                aria-label="שכפל עמוד"
                title="שכפל עמוד"
                onClick={(e) => {
                  e.stopPropagation();
                  void duplicatePageAction(page.id);
                }}
              >
                <Copy className="h-3.5 w-3.5" aria-hidden />
              </button>
              {pages.length > 1 && (
                <button
                  type="button"
                  className="flex h-6 w-6 items-center justify-center rounded-md bg-background/90 text-destructive shadow-sm hover:bg-destructive/10"
                  aria-label="מחק עמוד"
                  title="מחק עמוד"
                  onClick={(e) => {
                    e.stopPropagation();
                    setConfirmDeleteId(page.id);
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {confirmDeleteId && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/70 p-4 backdrop-blur-sm">
          <div className="rounded-xl border border-border bg-card p-4 text-center mv-card-shadow">
            <p className="text-[13px] font-semibold">למחוק את העמוד?</p>
            <p className="mt-1 text-[12px] text-muted-foreground">כל התוכן שבו יימחק.</p>
            <div className="mt-3 flex justify-center gap-2">
              <Button
                size="sm"
                variant="destructive"
                onClick={() => {
                  const id = confirmDeleteId;
                  setConfirmDeleteId(null);
                  if (id) void deletePageAction(id);
                }}
              >
                מחיקה
              </Button>
              <Button size="sm" variant="outline" onClick={() => setConfirmDeleteId(null)}>
                ביטול
              </Button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
