"use client";

import { useState } from "react";
import {
  Star,
  Pencil,
  MoreVertical,
  Copy,
  FolderInput,
  Tags,
  Trash2,
  RotateCcw,
  Plus,
  Check,
  FileDown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { CoverBook } from "./CoverBook";
import { MoveToFolderDialog } from "./MoveToFolderDialog";
import type { NotebookData } from "@/engine/types";
import { pageCountText, relativeTime } from "@/lib/format";
import { useLibraryStore } from "@/store/useLibraryStore";
import { useAppStore } from "@/store/useAppStore";

const EMPTY_TAG_IDS: string[] = [];

function TagAssignPopover({ notebookId }: { notebookId: string }) {
  const tags = useLibraryStore((s) => s.tags);
  const notebookTagIds = useLibraryStore((s) => s.notebookTagIds[notebookId] ?? EMPTY_TAG_IDS);
  const toggleNotebookTag = useLibraryStore((s) => s.toggleNotebookTag);
  const createTag = useLibraryStore((s) => s.createTag);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <PopoverContent className="w-64 p-2" align="start">
      <div className="px-1.5 pb-1.5 text-[12px] font-semibold text-muted-foreground">תיוג המחברת</div>
      <div className="max-h-44 overflow-y-auto mv-scroll">
        {tags.length === 0 && (
          <p className="px-1.5 py-2 text-[12px] text-muted-foreground">אין תגיות עדיין — צור אחת למטה</p>
        )}
        {tags.map((tag) => {
          const on = notebookTagIds.includes(tag.id);
          return (
            <button
              key={tag.id}
              type="button"
              onClick={() => void toggleNotebookTag(notebookId, tag.id, !on)}
              className="flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-[13px] hover:bg-accent"
            >
              <span
                className="inline-block h-3 w-3 shrink-0 rounded-full border"
                style={{ background: on ? tag.color : "transparent", borderColor: tag.color }}
                aria-hidden
              />
              <span className="truncate">{tag.name}</span>
              {on && <Check className="ms-auto h-3.5 w-3.5 text-mv-forest" aria-hidden />}
            </button>
          );
        })}
      </div>
      <form
        className="mt-1.5 flex gap-1.5 border-t border-border pt-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!newName.trim() || busy) return;
          setBusy(true);
          try {
            const palette = ["#1E3A2F", "#7C583E", "#C4843F", "#A24949", "#5E6863", "#6B4E71"];
            await createTag(newName, palette[Math.floor(Math.random() * palette.length)]);
            setNewName("");
          } finally {
            setBusy(false);
          }
        }}
      >
        <Input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="תגית חדשה…"
          className="h-8 text-[13px]"
        />
        <Button type="submit" size="icon" variant="outline" className="h-8 w-8 shrink-0" aria-label="הוסף תגית">
          <Plus className="h-3.5 w-3.5" aria-hidden />
        </Button>
      </form>
    </PopoverContent>
  );
}

export function NotebookCard({ notebook }: { notebook: NotebookData }) {
  const pageCount = useLibraryStore((s) => s.pageCounts[notebook.id] ?? 0);
  const openDesigner = useLibraryStore((s) => s.openDesigner);
  const toggleFavorite = useLibraryStore((s) => s.toggleFavorite);
  const duplicateNotebook = useLibraryStore((s) => s.duplicateNotebook);
  const trashNotebook = useLibraryStore((s) => s.trashNotebook);
  const restoreNotebook = useLibraryStore((s) => s.restoreNotebook);
  const deleteNotebookForever = useLibraryStore((s) => s.deleteNotebookForever);
  const openNotebook = useAppStore((s) => s.openNotebook);

  const [menuOpen, setMenuOpen] = useState(false);
  const [tagPopover, setTagPopover] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [exporting, setExporting] = useState(false);
  const trashed = notebook.isTrashed;

  async function exportNotebookPdf() {
    if (exporting) return;
    setExporting(true);
    const loader = toast.loading("מייצא PDF…");
    try {
      const repo = await import("@/db/repository");
      const data = await repo.loadNotebookContent(notebook.id);
      if (!data) throw new Error("not found");
      const { exportNotebookToPdf } = await import("@/services/exporter");
      await exportNotebookToPdf(data.notebook, data.pages, {
        ...Object.fromEntries(
          data.pages.map((p) => [p.id, { strokes: data.strokes[p.id] ?? [], elements: data.elements[p.id] ?? [] }])
        ),
      });
      toast.success("ה-PDF יוצא בהצלחה", { id: loader, description: data.notebook.title });
    } catch (err) {
      console.error("export failed", err);
      toast.error("הייצוא נכשל", { id: loader });
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="group relative">
      <button
        type="button"
        className="block w-full text-start focus:outline-none"
        onClick={() => !trashed && openNotebook(notebook.id)}
        aria-label={`פתח את המחברת ${notebook.title}`}
      >
        <div
          className={`relative transition-all duration-300 ease-out ${
            trashed ? "opacity-60 saturate-50" : "group-hover:-translate-y-1.5"
          }`}
          style={{ perspective: "1100px" }}
        >
          <CoverBook
            cover={notebook.cover}
            title={notebook.title}
            dir={notebook.direction}
            depth={18}
            angle={-7}
            className="w-full transition-[filter] duration-300 group-hover:drop-shadow-[0_18px_28px_rgba(20,30,25,0.22)]"
          />
        </div>
      </button>

      {/* Hover quick actions */}
      <div
        className={`absolute top-2 end-2 z-10 flex gap-1 transition-all duration-200 ${
          menuOpen || tagPopover ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"
        } ${trashed ? "hidden" : ""}`}
      >
        <button
          type="button"
          onClick={() => void toggleFavorite(notebook.id)}
          className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card/90 backdrop-blur transition-colors hover:bg-accent mv-card-shadow"
          aria-label={notebook.isFavorite ? "הסר מהמועדפים" : "הוסף למועדפים"}
        >
          <Star
            className={`h-4 w-4 ${notebook.isFavorite ? "fill-mv-amber text-mv-amber" : "text-muted-foreground"}`}
            aria-hidden
          />
        </button>
        <button
          type="button"
          onClick={() => openDesigner(notebook.id)}
          className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card/90 backdrop-blur transition-colors hover:bg-accent mv-card-shadow"
          aria-label="עריכת כריכה"
        >
          <Pencil className="h-4 w-4 text-muted-foreground" aria-hidden />
        </button>
        <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card/90 backdrop-blur transition-colors hover:bg-accent mv-card-shadow"
              aria-label="פעולות נוספות"
            >
              <MoreVertical className="h-4 w-4 text-muted-foreground" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onClick={() => void duplicateNotebook(notebook.id)}>
              <Copy className="h-4 w-4" aria-hidden /> שכפול מחברת
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={(e) => e.preventDefault()} onClick={() => setTagPopover(true)}>
              <Tags className="h-4 w-4" aria-hidden /> תיוג…
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={(e) => e.preventDefault()} onClick={() => setMoveOpen(true)}>
              <FolderInput className="h-4 w-4" aria-hidden /> העברה לתיקייה…
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => void exportNotebookPdf()}>
              <FileDown className="h-4 w-4" aria-hidden /> ייצוא PDF
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onClick={() => void trashNotebook(notebook.id)}
            >
              <Trash2 className="h-4 w-4" aria-hidden /> מחיקה (לסל המחזור)
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Tag popover */}
      <Popover open={tagPopover} onOpenChange={setTagPopover}>
        <PopoverTrigger asChild>
          <span className="absolute top-2 end-2 h-8 w-8 opacity-0" aria-hidden />
        </PopoverTrigger>
        <TagAssignPopover notebookId={notebook.id} />
      </Popover>

      {/* Trash actions */}
      {trashed && (
        <div className="absolute top-2 end-2 z-10 flex gap-1">
          <button
            type="button"
            onClick={() => void restoreNotebook(notebook.id)}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card/90 backdrop-blur transition-colors hover:bg-accent mv-card-shadow"
            aria-label="שחזור מחברת"
          >
            <RotateCcw className="h-4 w-4 text-mv-forest" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card/90 backdrop-blur transition-colors hover:bg-destructive/10 mv-card-shadow"
            aria-label="מחיקה לצמיתות"
          >
            <Trash2 className="h-4 w-4 text-destructive" aria-hidden />
          </button>
        </div>
      )}

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-start">למחוק את המחברת לצמיתות?</AlertDialogTitle>
            <AlertDialogDescription className="text-start">
              "{notebook.title}" וכל עמודיה יימחקו לצמיתות ולא ניתן יהיה לשחזר אותם.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:justify-start">
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => void deleteNotebookForever(notebook.id)}
            >
              מחיקה לצמיתות
            </AlertDialogAction>
            <AlertDialogCancel>ביטול</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <MoveToFolderDialogWrapper notebook={moveOpen ? notebook : null} onClose={() => setMoveOpen(false)} />

      {/* Meta */}
      <div className="mt-3 px-0.5">
        <h3 className="line-clamp-2 min-h-[2.4em] text-[15px] font-semibold leading-snug">{notebook.title}</h3>
        <p className="mt-0.5 text-[11.5px] font-normal text-muted-foreground">
          {pageCountText(pageCount)} · עודכן {relativeTime(notebook.updatedAt)}
        </p>
      </div>
    </div>
  );
}

function MoveToFolderDialogWrapper({
  notebook,
  onClose,
}: {
  notebook: NotebookData | null;
  onClose: () => void;
}) {
  if (!notebook) return null;
  return <MoveToFolderDialog notebook={notebook} onClose={onClose} />;
}
