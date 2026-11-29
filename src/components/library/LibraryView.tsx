"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Search,
  Plus,
  LayoutGrid,
  List as ListIcon,
  ArrowUpDown,
  PanelRight,
  BookOpen,
  Star,
  Clock,
  Trash2,
  FolderOpen,
  FileUp,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Sidebar } from "./Sidebar";
import { NotebookCard } from "./NotebookCard";
import { CoverDesignerModal } from "./CoverDesignerModal";
import type { LibrarySort, NotebookData } from "@/engine/types";
import { pageCountText, relativeTime } from "@/lib/format";
import { useLibraryStore } from "@/store/useLibraryStore";
import { useAppStore } from "@/store/useAppStore";
import { toast } from "sonner";

const SORT_OPTIONS: { id: LibrarySort; label: string }[] = [
  { id: "updated", label: "עדכון אחרון" },
  { id: "name", label: "שם" },
  { id: "created", label: "תאריך יצירה" },
];

const EMPTY_TAGS: string[] = [];

function ListRow({ notebook }: { notebook: NotebookData }) {
  const openNotebook = useAppStore((s) => s.openNotebook);
  const tags = useLibraryStore((s) => s.tags);
  const notebookTagIds = useLibraryStore((s) => s.notebookTagIds[notebook.id] ?? EMPTY_TAGS);
  const pageCount = useLibraryStore((s) => s.pageCounts[notebook.id] ?? 0);
  const duplicateNotebook = useLibraryStore((s) => s.duplicateNotebook);
  const trashNotebook = useLibraryStore((s) => s.trashNotebook);
  const restoreNotebook = useLibraryStore((s) => s.restoreNotebook);
  const toggleFavorite = useLibraryStore((s) => s.toggleFavorite);
  const notebookTags = tags.filter((t) => notebookTagIds.includes(t.id));

  return (
    <div className="group flex items-center gap-3 rounded-xl border border-border bg-card p-3 transition-colors hover:border-mv-forest/40 hover:shadow-sm">
      <button
        type="button"
        onClick={() => !notebook.isTrashed && openNotebook(notebook.id)}
        className="flex min-w-0 flex-1 items-center gap-3 text-start"
        aria-label={`פתח את המחברת ${notebook.title}`}
      >
        <div className="w-11 shrink-0" style={{ perspective: "500px" }}>
          <div
            className={`transition-transform duration-300 ${notebook.isTrashed ? "opacity-60" : "group-hover:-translate-y-0.5"}`}
          >
            <div
              className="flex aspect-[3/4] items-center justify-center rounded-sm text-[16px]"
              style={{
                background: `linear-gradient(150deg, ${notebook.cover.color}, ${notebook.cover.color}cc 60%, #0002)`,
                boxShadow: "inset 0 1px 0 rgba(255,255,255,0.15), 0 2px 6px rgba(20,30,25,0.18)",
              }}
            >
              <span>{notebook.cover.emoji}</span>
            </div>
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-[15px] font-semibold">{notebook.title}</h3>
          </div>
          <p className="mt-0.5 text-[11.5px] text-muted-foreground">
            {pageCountText(pageCount)} · עודכן {relativeTime(notebook.updatedAt)}
          </p>
          {notebookTags.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">
              {notebookTags.map((t) => (
                <span
                  key={t.id}
                  className="rounded-full px-1.5 py-px text-[10.5px] font-medium"
                  style={{ background: `${t.color}25`, color: t.color }}
                >
                  {t.name}
                </span>
              ))}
            </div>
          )}
        </div>
      </button>
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => void toggleFavorite(notebook.id)}
          className="hidden h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent group-hover:flex"
          aria-label={notebook.isFavorite ? "הסר מהמועדפים" : "הוסף למועדפים"}
        >
          <Star
            className={`h-4 w-4 ${notebook.isFavorite ? "fill-mv-amber text-mv-amber" : ""}`}
            aria-hidden
          />
        </button>
        {notebook.isTrashed ? (
          <>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 text-[12px]"
              onClick={() => void restoreNotebook(notebook.id)}
            >
              שחזור
            </Button>
          </>
        ) : (
          <>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="hidden h-8 text-[12px] group-hover:inline-flex"
              onClick={() => void duplicateNotebook(notebook.id)}
            >
              שכפול
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="hidden h-8 text-[12px] text-destructive hover:text-destructive group-hover:inline-flex"
              onClick={() => void trashNotebook(notebook.id)}
            >
              מחיקה
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function EmptyState({
  icon: Icon,
  title,
  subtitle,
  action,
}: {
  icon: typeof BookOpen;
  title: string;
  subtitle: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-20 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-accent text-mv-forest">
        <Icon className="h-7 w-7" aria-hidden />
      </div>
      <h3 className="text-[16px] font-semibold">{title}</h3>
      <p className="max-w-xs text-[13px] leading-relaxed text-muted-foreground">{subtitle}</p>
      {action}
    </div>
  );
}

export function LibraryView() {
  const loaded = useLibraryStore((s) => s.loaded);
  const notebooks = useLibraryStore((s) => s.notebooks);
  const folders = useLibraryStore((s) => s.folders);
  const tags = useLibraryStore((s) => s.tags);
  const filter = useLibraryStore((s) => s.filter);
  const folderId = useLibraryStore((s) => s.folderId);
  const tagId = useLibraryStore((s) => s.tagId);
  const sort = useLibraryStore((s) => s.sort);
  const view = useLibraryStore((s) => s.view);
  const setSort = useLibraryStore((s) => s.setSort);
  const setView = useLibraryStore((s) => s.setView);
  const openDesigner = useLibraryStore((s) => s.openDesigner);
  const reload = useLibraryStore((s) => s.reload);
  const setCommandPaletteOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const openNotebook = useAppStore((s) => s.openNotebook);
  const [mobileSidebar, setMobileSidebar] = useState(false);
  const [importingPdf, setImportingPdf] = useState(false);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function importPdfAsNotebook(file: File) {
    setImportingPdf(true);
    const loader = toast.loading("מייבא PDF…");
    try {
      const { importPdfToPages } = await import("@/services/pdfImport");
      const drafts = await importPdfToPages(file, (done, total) => {
        toast.loading(`מייבא PDF… (${done}/${total} עמודים)`, { id: loader });
      });
      const repo = await import("@/db/repository");
      const title = file.name.replace(/\.pdf$/i, "");
      const palette = ["#1E3A2F", "#284D3E", "#7C583E", "#2F3E46", "#A24949"];
      const { notebook, page } = await repo.createNotebook({
        title,
        folderId: null,
        cover: {
          color: palette[Math.floor(Math.random() * palette.length)],
          texture: "linen",
          emoji: "📄",
          coverStyle: "hardcover",
          labelStyle: "sticker",
        },
        defaultPaperType: "pdf",
        defaultPaperTint: "white",
        direction: "rtl",
        pageSize: "a4p",
        pageWidth: drafts[0]?.width ?? 794,
        pageHeight: drafts[0]?.height ?? 1123,
      });
      await repo.addPages(notebook.id, drafts);
      if (drafts.length > 0) {
        await repo.deletePage(page.id);
      }
      await reload();
      toast.success("מחברת חדשה נוצרה מה-PDF", { id: loader, description: `${drafts.length} עמודים — ${title}` });
      openNotebook(notebook.id);
    } catch (err) {
      console.error("pdf import failed", err);
      toast.error("ייבוא ה-PDF נכשל", { id: loader });
    } finally {
      setImportingPdf(false);
    }
  }

  function triggerPdfImport() {
    if (importingPdf) return;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/pdf";
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) void importPdfAsNotebook(file);
    };
    input.click();
  }

  function triggerMvbookImport() {
    if (importingPdf) return;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".mvbook,application/json";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const loader = toast.loading("מייבא גיבוי .mvbook…");
      try {
        const { importMvbookFile } = await import("@/services/exporter");
        const notebookId = await importMvbookFile(file);
        await reload();
        if (notebookId) {
          toast.success("המחברת יובאה מהגיבוי", { id: loader });
          openNotebook(notebookId);
        } else {
          toast.success("הגיבוי יובא", { id: loader });
        }
      } catch (err) {
        console.error("mvbook import failed", err);
        toast.error(err instanceof Error && err.message ? err.message : "ייבוא הגיבוי נכשל", { id: loader });
      }
    };
    input.click();
  }

  const activeFolder = folders.find((f) => f.id === folderId) ?? null;
  const activeTag = tags.find((t) => t.id === tagId) ?? null;

  const filtered = useMemo(() => {
    let list = notebooks.filter((n) => (filter === "trash" ? n.isTrashed : !n.isTrashed));
    if (filter !== "trash") {
      if (folderId) list = list.filter((n) => n.folderId === folderId);
      if (tagId) {
        const tagMap = useLibraryStore.getState().notebookTagIds;
        list = list.filter((n) => (tagMap[n.id] ?? []).includes(tagId));
      }
      if (filter === "favorites") list = list.filter((n) => n.isFavorite);
    }
    switch (sort) {
      case "name":
        list = [...list].sort((a, b) => a.title.localeCompare(b.title, "he"));
        break;
      case "created":
        list = [...list].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
        break;
      default:
        list = [...list].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
    }
    if (filter === "recent") list = list.slice(0, 10);
    return list;
  }, [notebooks, filter, folderId, tagId, sort]);

  const title =
    filter === "trash"
      ? "סל מחזור"
      : filter === "favorites"
        ? "מועדפים"
        : filter === "recent"
          ? "אחרונים"
          : activeFolder
            ? activeFolder.name
            : activeTag
              ? `תגית: ${activeTag.name}`
              : "כל המחברות";

  return (
    <div className="flex h-screen w-full overflow-hidden bg-background">
      {/* Desktop sidebar */}
      <div className="hidden lg:flex">
        <Sidebar />
      </div>

      {/* Mobile sidebar */}
      <Sheet open={mobileSidebar} onOpenChange={setMobileSidebar}>
        <SheetContent side="right" className="w-[270px] p-0 border-border" dir="rtl">
          <SheetHeader className="sr-only">
            <SheetTitle>תפריט צד</SheetTitle>
          </SheetHeader>
          <Sidebar onCloseMobile={() => setMobileSidebar(false)} />
        </SheetContent>
      </Sheet>

      <main className="flex min-w-0 flex-1 flex-col">
        {/* Top header */}
        <header className="flex items-center gap-2 border-b border-border bg-background/80 px-4 py-3 backdrop-blur-md sm:px-6">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-9 w-9 lg:hidden"
            onClick={() => setMobileSidebar(true)}
            aria-label="פתח תפריט צד"
          >
            <PanelRight className="h-4.5 w-4.5" aria-hidden />
          </Button>

          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            className="flex h-9 w-9 shrink-0 items-center gap-2 rounded-lg border border-border bg-card px-3 text-[13px] text-muted-foreground transition-colors hover:bg-accent sm:w-64"
            aria-label="חיפוש מהיר (Ctrl+K)"
          >
            <Search className="h-4 w-4 shrink-0" aria-hidden />
            <span className="hidden sm:inline">חיפוש…</span>
            <span className="ms-auto hidden rounded border border-border px-1.5 py-0.5 text-[10.5px] sm:inline" dir="ltr">
              Ctrl K
            </span>
          </button>

          <div className="ms-auto flex items-center gap-2">
            <Select value={sort} onValueChange={(v) => setSort(v as LibrarySort)}>
              <SelectTrigger className="h-9 w-[130px] gap-1 border-border bg-card text-[12.5px]" aria-label="מיון">
                <ArrowUpDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SORT_OPTIONS.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="flex rounded-lg border border-border bg-card p-0.5" role="group" aria-label="תצוגה">
              <button
                type="button"
                onClick={() => setView("grid")}
                className={`flex h-8 w-9 items-center justify-center rounded-md transition-colors ${
                  view === "grid" ? "bg-mv-forest text-primary-foreground" : "text-muted-foreground hover:bg-accent"
                }`}
                aria-label="תצוגת מדף מחברות"
                aria-pressed={view === "grid"}
              >
                <LayoutGrid className="h-4 w-4" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => setView("list")}
                className={`flex h-8 w-9 items-center justify-center rounded-md transition-colors ${
                  view === "list" ? "bg-mv-forest text-primary-foreground" : "text-muted-foreground hover:bg-accent"
                }`}
                aria-label="תצוגת רשימה"
                aria-pressed={view === "list"}
              >
                <ListIcon className="h-4 w-4" aria-hidden />
              </button>
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={triggerMvbookImport}
              disabled={importingPdf}
              className="h-9 hidden gap-1.5 border-border px-3 text-[13px] md:inline-flex"
              aria-label="ייבוא קובץ גיבוי .mvbook"
              title="ייבוא גיבוי .mvbook"
            >
              <Upload className="h-4 w-4" aria-hidden />
              ייבוא גיבוי
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={triggerPdfImport}
              disabled={importingPdf}
              className="h-9 hidden gap-1.5 border-border px-3 text-[13px] sm:inline-flex"
              aria-label="ייבוא קובץ PDF כמחברת חדשה"
              title="ייבוא PDF כמחברת חדשה"
            >
              <FileUp className="h-4 w-4" aria-hidden />
              ייבוא PDF
            </Button>

            <Button
              type="button"
              onClick={() => openDesigner()}
              className="h-9 gap-1.5 bg-mv-forest px-3.5 text-[13px] font-semibold hover:bg-mv-forest-hover"
            >
              <Plus className="h-4 w-4" aria-hidden />
              מחברת חדשה
            </Button>
          </div>
        </header>

        {/* Content */}
        <div className="min-h-0 flex-1 overflow-y-auto mv-scroll">
          <div className="px-4 pb-14 pt-5 sm:px-6">
            <div className="mb-5 flex items-baseline gap-2.5">
              <h1 className="text-[26px] font-bold leading-tight tracking-tight">{title}</h1>
              {loaded && (
                <span className="text-[12.5px] text-muted-foreground">
                  {filtered.length > 0 ? `${filtered.length} מחברות` : ""}
                </span>
              )}
            </div>

            {!loaded ? (
              <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="animate-pulse space-y-3">
                    <div className="aspect-[3/4] rounded-xl bg-muted" />
                    <div className="h-4 w-3/4 rounded bg-muted" />
                    <div className="h-3 w-1/2 rounded bg-muted" />
                  </div>
                ))}
              </div>
            ) : filtered.length === 0 ? (
              filter === "trash" ? (
                <EmptyState
                  icon={Trash2}
                  title="סל המחזור ריק"
                  subtitle="מחברות שיימחקו יופיעו כאן, וניתן יהיה לשחזר אותן."
                />
              ) : filter === "favorites" ? (
                <EmptyState
                  icon={Star}
                  title="אין מחברות מועדפות"
                  subtitle="סמן מחברות בכוכב כדי לראות אותן כאן בלחיצה אחת."
                />
              ) : filter === "recent" ? (
                <EmptyState
                  icon={Clock}
                  title="אין פעילות אחרונה"
                  subtitle="המחברות שתערכו לאחרונה יופיעו כאן."
                />
              ) : activeFolder ? (
                <EmptyState
                  icon={FolderOpen}
                  title={`התיקייה "${activeFolder.name}" ריקה`}
                  subtitle="צור מחברת חדשה והיא תישמר כאן אוטומטית."
                  action={
                    <Button onClick={() => openDesigner()} className="mt-1 bg-mv-forest hover:bg-mv-forest-hover">
                      <Plus className="me-1.5 h-4 w-4" aria-hidden />
                      מחברת חדשה
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon={BookOpen}
                  title="המדף עוד ריק"
                  subtitle="צור את המחברת הראשונה שלך — בחר כריכה, נייר ותבנית, והתחילו לכתוב."
                  action={
                    <Button onClick={() => openDesigner()} className="mt-1 bg-mv-forest hover:bg-mv-forest-hover">
                      <Plus className="me-1.5 h-4 w-4" aria-hidden />
                      מחברת חדשה
                    </Button>
                  }
                />
              )
            ) : view === "grid" ? (
              <div className="grid grid-cols-2 gap-x-5 gap-y-7 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                {filtered.map((nb) => (
                  <NotebookCard key={nb.id} notebook={nb} />
                ))}
              </div>
            ) : (
              <div className="mx-auto flex max-w-3xl flex-col gap-2.5">
                {filtered.map((nb) => (
                  <ListRow key={nb.id} notebook={nb} />
                ))}
              </div>
            )}
          </div>
        </div>
      </main>

      <CoverDesignerModal />
    </div>
  );
}
