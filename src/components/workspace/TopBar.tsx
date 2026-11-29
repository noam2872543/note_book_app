"use client";

import { useState } from "react";
import {
  ChevronRight,
  ChevronLeft,
  Plus,
  Undo2,
  Redo2,
  Search,
  Focus,
  Library,
  PanelRight,
  ChevronDown,
  Share2,
  WandSparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PaperSettingsMenu } from "./PaperSettingsPopover";
import { getEngineInstance } from "@/engine/engineAccess";
import { ExportDialog } from "./ExportDialog";
import { useEditorStore } from "@/store/useEditorStore";
import { useAppStore } from "@/store/useAppStore";
import { useBeautifyFlow } from "@/store/useBeautifyFlow";
import { PAPER_TINTS } from "@/lib/constants";

export function TopBar() {
  const notebook = useEditorStore((s) => s.notebook);
  const pages = useEditorStore((s) => s.pages);
  const activePageId = useEditorStore((s) => s.activePageId);
  const zoomDisplay = useEditorStore((s) => s.zoomDisplay);
  const viewMode = useEditorStore((s) => s.viewMode);
  const setViewMode = useEditorStore((s) => s.setViewMode);
  const focusMode = useEditorStore((s) => s.focusMode);
  const setFocusMode = useEditorStore((s) => s.setFocusMode);
  const drawerOpen = useEditorStore((s) => s.drawerOpen);
  const setDrawerOpen = useEditorStore((s) => s.setDrawerOpen);
  const setExportOpen = useEditorStore((s) => s.setExportOpen);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const nextPage = useEditorStore((s) => s.nextPage);
  const prevPage = useEditorStore((s) => s.prevPage);
  const addPage = useEditorStore((s) => s.addPage);
  const updatePageConfig = useEditorStore((s) => s.updatePageConfig);
  const closeNotebook = useAppStore((s) => s.closeNotebook);
  const setCommandPaletteOpen = useAppStore((s) => s.setCommandPaletteOpen);

  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const canUndo = useEditorStore((s) =>
    s.activePageId ? (s.undoStacks[s.activePageId]?.length ?? 0) > 0 : false
  );
  const canRedo = useEditorStore((s) =>
    s.activePageId ? (s.redoStacks[s.activePageId]?.length ?? 0) > 0 : false
  );

  if (!notebook) return null;

  const activeIndex = pages.findIndex((p) => p.id === activePageId);
  const activePage = activeIndex >= 0 ? pages[activeIndex] : null;

  async function commitTitle() {
    if (titleDraft !== null && titleDraft.trim() && titleDraft !== notebook!.title) {
      const repo = await import("@/db/repository");
      await repo.updateNotebook(notebook!.id, { title: titleDraft.trim(), updatedAt: new Date().toISOString() });
      useEditorStore.setState({ notebook: { ...notebook!, title: titleDraft.trim() } });
    }
    setTitleDraft(null);
  }

  return (
    <header
      className="relative z-[600] flex h-12 shrink-0 items-center gap-1.5 border-b border-border bg-background/75 px-2.5 backdrop-blur-md"
      style={{ paddingInline: 10 }}
    >
      {/* Start: back, title, drawer */}
      <div className="flex min-w-0 flex-1 items-center gap-1">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-9 w-9 shrink-0"
          onClick={closeNotebook}
          aria-label="חזרה לספרייה"
        >
          <Library className="h-4.5 w-4.5" aria-hidden />
        </Button>
        {titleDraft === null ? (
          <h1
            className="max-w-56 truncate text-[14.5px] font-semibold sm:max-w-72"
            title="לחיצה כפולה לעריכת השם"
            onDoubleClick={() => setTitleDraft(notebook.title)}
            tabIndex={0}
          >
            {notebook.title}
          </h1>
        ) : (
          <input
            autoFocus
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === "Enter") void commitTitle();
              if (e.key === "Escape") setTitleDraft(null);
            }}
            className="h-8 w-56 rounded-md border border-border bg-card px-2 text-[14px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-72"
            aria-label="שם המחברת"
            maxLength={60}
          />
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={`h-9 w-9 shrink-0 ${drawerOpen ? "bg-accent" : ""}`}
          onClick={() => setDrawerOpen(!drawerOpen)}
          aria-label="מגירת עמודים"
          aria-pressed={drawerOpen}
        >
          <PanelRight className="h-4.5 w-4.5" aria-hidden />
        </Button>
      </div>

      {/* Center: page navigation */}
      <div className="flex shrink-0 items-center gap-0.5">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-9 w-9"
          onClick={prevPage}
          disabled={activeIndex <= 0}
          aria-label="עמוד קודם"
        >
          <ChevronRight className="h-4.5 w-4.5" aria-hidden />
        </Button>
        <span className="min-w-24 text-center text-[12.5px] font-medium text-muted-foreground" dir="ltr">
          {activeIndex >= 0 ? `${activeIndex + 1} / ${pages.length}` : "—"}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-9 w-9"
          onClick={nextPage}
          disabled={activeIndex >= pages.length - 1}
          aria-label="עמוד הבא"
        >
          <ChevronLeft className="h-4.5 w-4.5" aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-9 w-9"
          onClick={() => void addPage()}
          aria-label="הוסף עמוד"
        >
          <Plus className="h-4.5 w-4.5" aria-hidden />
        </Button>
      </div>

      {/* End: actions */}
      <div className="flex min-w-0 flex-1 items-center justify-end gap-0.5">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-9 w-9"
          onClick={undo}
          disabled={!canUndo}
          aria-label="בטל (Ctrl+Z)"
        >
          <Undo2 className="h-4.5 w-4.5" aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-9 w-9"
          onClick={redo}
          disabled={!canRedo}
          aria-label="בצע שוב (Ctrl+Shift+Z)"
        >
          <Redo2 className="h-4.5 w-4.5" aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-9 min-w-14 px-2 text-[12px] font-medium"
          onClick={() => getEngineInstance()?.fitWidthActivePage()}
          aria-label="איפוס זום"
          title="איפוס זום (Ctrl+0)"
          dir="ltr"
        >
          {Math.round(zoomDisplay * 100)}%
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="hidden h-9 w-9 sm:inline-flex"
          onClick={() => setCommandPaletteOpen(true)}
          aria-label="חיפוש (Ctrl+K)"
        >
          <Search className="h-4.5 w-4.5" aria-hidden />
        </Button>

        <PaperSettingsMenu>
          <Button type="button" variant="ghost" size="sm" className="h-9 gap-1 px-2 text-[12.5px]" aria-label="הגדרות נייר">
            <span
              className="h-4 w-4 rounded-sm border border-border"
              style={{
                background: activePage ? PAPER_TINTS[activePage.paperTint].fill : "#FAF6EC",
              }}
              aria-hidden
            />
            <ChevronDown className="h-3.5 w-3.5" aria-hidden />
          </Button>
        </PaperSettingsMenu>

        {/* AI Page Beautifier — 100% word-preserving layout cleanup */}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-9 gap-1.5 px-2 text-[12.5px] font-semibold text-mv-forest hover:bg-mv-forest-highlight hover:text-mv-forest"
          onClick={() => useBeautifyFlow.getState().openDialog()}
          aria-label="ייפוי דף"
          title="ייפוי דף — סידור ועיצוב הדף ללא שינוי המילים"
        >
          <WandSparkles className="h-4 w-4" aria-hidden />
          <span className="hidden md:inline">ייפוי דף</span>
        </Button>

        {/* View mode */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="sm" className="h-9 gap-1 px-2 text-[12.5px]" aria-label="מצב תצוגה">
              {viewMode === "vertical" ? "גלילה" : "עמוד-עמוד"}
              <ChevronDown className="h-3.5 w-3.5" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel className="text-[12px]">מצב תצוגה</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => setViewMode("vertical")}>
              גלילה אנכית רציפה
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setViewMode("single")}>
              דפדוף דף-דף
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={`h-9 w-9 ${focusMode ? "bg-accent" : ""}`}
          onClick={() => setFocusMode(!focusMode)}
          aria-label="מצב פוקוס (F)"
          aria-pressed={focusMode}
        >
          <Focus className="h-4.5 w-4.5" aria-hidden />
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-9 w-9"
          onClick={() => setExportOpen(true)}
          aria-label="ייצוא ושיתוף"
          title="ייצוא ושיתוף"
        >
          <Share2 className="h-4.5 w-4.5" aria-hidden />
        </Button>
      </div>
      <ExportDialog />
    </header>
  );
}
