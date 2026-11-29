"use client";

import { useMemo } from "react";
import { Folder, Home } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { FolderData, NotebookData } from "@/engine/types";
import { useLibraryStore } from "@/store/useLibraryStore";

interface MoveToFolderDialogProps {
  notebook: NotebookData | null;
  onClose: () => void;
}

/** Folder tree picker with up to 3 nesting levels, rendered inside a dialog. */
export function MoveToFolderDialog({ notebook, onClose }: MoveToFolderDialogProps) {
  const folders = useLibraryStore((s) => s.folders);
  const moveNotebook = useLibraryStore((s) => s.moveNotebook);

  const tree = useMemo(() => {
    const byParent = new Map<string | null, FolderData[]>();
    for (const f of folders) {
      const key = f.parentId ?? null;
      if (!byParent.has(key)) byParent.set(key, []);
      byParent.get(key)!.push(f);
    }
    return byParent;
  }, [folders]);

  if (!notebook) return null;

  const rows: Array<{ folder: FolderData | null; depth: number }> = [{ folder: null, depth: 0 }];
  const walk = (parentId: string | null, depth: number) => {
    const children = tree.get(parentId) ?? [];
    for (const child of children) {
      rows.push({ folder: child, depth });
      if (depth < 2) walk(child.id, depth + 1);
    }
  };
  walk(null, 1);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-start">העברת מחברת לתיקייה</DialogTitle>
          <DialogDescription className="text-start">
            לאן להעביר את "{notebook.title}"?
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-72 overflow-y-auto mv-scroll rounded-lg border border-border divide-y divide-border">
          {rows.map(({ folder, depth }) => {
            const active = (folder?.id ?? null) === (notebook.folderId ?? null);
            return (
              <button
                key={folder?.id ?? "root"}
                type="button"
                onClick={() => {
                  moveNotebook(notebook.id, folder?.id ?? null);
                  onClose();
                }}
                className={`flex w-full items-center gap-2.5 px-3 py-2.5 text-start text-[13.5px] transition-colors ${
                  active ? "bg-mv-forest-highlight text-mv-forest font-semibold" : "hover:bg-accent"
                }`}
                style={{ paddingInlineStart: `${12 + depth * 20}px` }}
              >
                {folder ? (
                  <span
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[13px]"
                    style={{ background: `${folder.color}22`, color: folder.color }}
                    aria-hidden
                  >
                    {folder.icon}
                  </span>
                ) : (
                  <Home className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                )}
                <span className="truncate">{folder ? folder.name : "הספרייה הראשית"}</span>
                {active && <span className="ms-auto text-[11.5px]">המיקום הנוכחי</span>}
              </button>
            );
          })}
        </div>
        <DialogFooter className="sm:justify-start">
          <Button variant="outline" onClick={onClose}>
            ביטול
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Inline menu item that opens the dialog for a given notebook. */
export function FolderTreePickerFooter() {
  return (
    <div className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
      <Folder className="h-3.5 w-3.5" aria-hidden />
      אפשר ליצור תיקיות מסרגל הצד
    </div>
  );
}
