"use client";

import { useMemo, useState } from "react";
import {
  BookOpen,
  Star,
  Clock,
  Trash2,
  Moon,
  Sun,
  ChevronDown,
  ChevronLeft,
  FolderPlus,
  Folder,
  FolderOpen,
  Pencil,
  Trash,
  Check,
  LogOut,
  LogIn,
  CloudCheck,
  RefreshCcw,
  HardDrive,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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
import type { FolderData, LibraryFilter } from "@/engine/types";
import { COVER_PALETTE } from "@/lib/constants";
import { useLibraryStore } from "@/store/useLibraryStore";
import { useAppStore } from "@/store/useAppStore";
import { syncEngine } from "@/services/sync";
import { toast } from "sonner";

// ============================================================================
// Folder tree
// ============================================================================

function FolderRow({
  folder,
  depth,
  childCount,
  onNewChild,
}: {
  folder: FolderData;
  depth: number;
  childCount: number;
  onNewChild: (parentId: string) => void;
}) {
  const folders = useLibraryStore((s) => s.folders);
  const notebookTagIds = useLibraryStore((s) => s.notebookTagIds);
  const notebooks = useLibraryStore((s) => s.notebooks);
  const pageCounts = useLibraryStore((s) => s.pageCounts);
  const activeFolderId = useLibraryStore((s) => s.folderId);
  const setFolder = useLibraryStore((s) => s.setFolder);
  const renameFolder = useLibraryStore((s) => s.renameFolder);
  const deleteFolder = useLibraryStore((s) => s.deleteFolder);
  const createFolder = useLibraryStore((s) => s.createFolder);

  const [expanded, setExpanded] = useState(depth === 0);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(folder.name);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [colorOpen, setColorOpen] = useState(false);
  const [color, setColor] = useState(folder.color);

  const children = useMemo(() => folders.filter((f) => f.parentId === folder.id), [folders, folder.id]);
  const nbCount = useMemo(
    () => notebooks.filter((n) => n.folderId === folder.id && !n.isTrashed).length,
    [notebooks, folder.id]
  );

  const active = activeFolderId === folder.id;

  return (
    <div>
      <div
        className={`group/frow flex items-center gap-1 rounded-md px-1.5 py-1 text-[13px] transition-colors ${
          active ? "bg-mv-forest-highlight text-mv-forest font-semibold" : "hover:bg-accent"
        }`}
        style={{ paddingInlineStart: `${6 + depth * 14}px` }}
      >
        {children.length > 0 ? (
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-border/60"
            aria-label={expanded ? "כווץ תיקייה" : "הרחב תיקייה"}
            aria-expanded={expanded}
          >
            {expanded ? <ChevronDown className="h-3.5 w-3.5" aria-hidden /> : <ChevronLeft className="h-3.5 w-3.5" aria-hidden />}
          </button>
        ) : (
          <span className="w-5 shrink-0" aria-hidden />
        )}
        <button
          type="button"
          onClick={() => setFolder(folder.id)}
          className="flex min-w-0 flex-1 items-center gap-1.5 py-0.5 text-start"
          aria-current={active ? "page" : undefined}
        >
          {expanded ? (
            <FolderOpen className="h-4 w-4 shrink-0" style={{ color: folder.color }} aria-hidden />
          ) : (
            <Folder className="h-4 w-4 shrink-0" style={{ color: folder.color }} aria-hidden />
          )}
          {renaming ? (
            <form
              className="flex min-w-0 flex-1 items-center gap-1"
              onSubmit={async (e) => {
                e.preventDefault();
                await renameFolder(folder.id, name);
                setRenaming(false);
              }}
            >
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                onBlur={async () => {
                  await renameFolder(folder.id, name);
                  setRenaming(false);
                }}
                autoFocus
                className="h-6 px-1.5 text-[12.5px]"
              />
            </form>
          ) : (
            <span className="truncate">{folder.name}</span>
          )}
          <span className="ms-auto shrink-0 text-[11px] text-muted-foreground">{nbCount > 0 ? nbCount : ""}</span>
        </button>

        <span className="flex shrink-0 items-center opacity-0 transition-opacity group-hover/frow:opacity-100 focus-within:opacity-100">
          <button
            type="button"
            onClick={() => setRenaming(true)}
            className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-border/60"
            aria-label={`שנה שם לתיקייה ${folder.name}`}
          >
            <Pencil className="h-3 w-3" aria-hidden />
          </button>
          <Popover open={colorOpen} onOpenChange={setColorOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                onClick={() => setColor(folder.color)}
                className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-border/60"
                aria-label={`שנה צבע לתיקייה ${folder.name}`}
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: folder.color }} aria-hidden />
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-56 p-2" align="start">
              <div className="mb-1.5 text-[12px] font-semibold text-muted-foreground">צבע התיקייה</div>
              <div className="grid grid-cols-8 gap-1.5">
                {COVER_PALETTE.slice(0, 16).map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`בחר צבע ${c}`}
                    onClick={async () => {
                      setColor(c);
                      const repo = await import("@/db/repository");
                      await repo.updateFolder(folder.id, { color: c });
                      await useLibraryStore.getState().reload();
                      setColorOpen(false);
                    }}
                    className={`flex h-5 w-5 items-center justify-center rounded-full border-2 transition-transform hover:scale-110 ${
                      color === c ? "border-foreground" : "border-transparent"
                    }`}
                    style={{ background: c }}
                  >
                    {color === c && <Check className="h-3 w-3 text-white mix-blend-difference" aria-hidden />}
                  </button>
                ))}
              </div>
            </PopoverContent>
          </Popover>
          {depth < 2 && (
            <button
              type="button"
              onClick={() => onNewChild(folder.id)}
              className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-border/60"
              aria-label={`צור תיקיית משנה בתוך ${folder.name}`}
            >
              <FolderPlus className="h-3 w-3" aria-hidden />
            </button>
          )}
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
            aria-label={`מחק את התיקייה ${folder.name}`}
          >
            <Trash className="h-3 w-3" aria-hidden />
          </button>
        </span>
      </div>

      {expanded && children.length > 0 && (
        <div>
          {children.map((child) => (
            <FolderRow key={child.id} folder={child} depth={depth + 1} childCount={0} onNewChild={onNewChild} />
          ))}
        </div>
      )}

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-start">למחוק את התיקייה "{folder.name}"?</AlertDialogTitle>
            <AlertDialogDescription className="text-start">
              המחברות שבתוכה לא יימחקו — הן יועברו לספרייה הראשית.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:justify-start">
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => void deleteFolder(folder.id)}
            >
              מחיקת התיקייה
            </AlertDialogAction>
            <AlertDialogCancel>ביטול</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ============================================================================
// Sidebar
// ============================================================================

const FILTER_ITEMS: { id: LibraryFilter; label: string; icon: typeof BookOpen }[] = [
  { id: "all", label: "כל המחברות", icon: BookOpen },
  { id: "favorites", label: "מועדפים", icon: Star },
  { id: "recent", label: "אחרונים", icon: Clock },
  { id: "trash", label: "סל מחזור", icon: Trash2 },
];

export function Sidebar({ onCloseMobile }: { onCloseMobile?: () => void }) {
  const filter = useLibraryStore((s) => s.filter);
  const folderId = useLibraryStore((s) => s.folderId);
  const tagId = useLibraryStore((s) => s.tagId);
  const setFilter = useLibraryStore((s) => s.setFilter);
  const setFolder = useLibraryStore((s) => s.setFolder);
  const setTag = useLibraryStore((s) => s.setTag);
  const folders = useLibraryStore((s) => s.folders);
  const tags = useLibraryStore((s) => s.tags);
  const notebooks = useLibraryStore((s) => s.notebooks);
  const pageCounts = useLibraryStore((s) => s.pageCounts);
  const tagMap = useLibraryStore((s) => s.notebookTagIds);
  const createFolder = useLibraryStore((s) => s.createFolder);
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const user = useAppStore((s) => s.user);
  const guestActive = useAppStore((s) => s.guestActive);
  const syncStatus = useAppStore((s) => s.syncStatus);
  const logout = useAppStore((s) => s.logout);
  const setView = useAppStore((s) => s.setView);

  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [manualSyncing, setManualSyncing] = useState(false);

  const rootFolders = useMemo(() => folders.filter((f) => !f.parentId), [folders]);
  const favoriteCount = notebooks.filter((n) => n.isFavorite && !n.isTrashed).length;
  const trashCount = notebooks.filter((n) => n.isTrashed).length;
  const activeTag = tags.find((t) => t.id === tagId);

  const counts: Partial<Record<LibraryFilter, number>> = {
    all: notebooks.filter((n) => !n.isTrashed).length,
    favorites: favoriteCount,
    trash: trashCount,
  };

  async function manualSync() {
    if (!user || manualSyncing) return;
    setManualSyncing(true);
    try {
      await syncEngine.fullPull();
      await syncEngine.flush();
      await useLibraryStore.getState().reload();
      toast.success("הנתונים סונכרנו");
    } catch {
      toast.error("הסנכרון נכשל — ננסה שוב אוטומטית");
    } finally {
      setManualSyncing(false);
    }
  }

  return (
    <aside className="flex h-full w-[260px] shrink-0 flex-col border-e border-border bg-sidebar text-sidebar-foreground">
      {/* Logo */}
      <div className="flex items-center gap-2.5 px-4 pb-3 pt-4">
        <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-mv-forest text-primary-foreground">
          <BookOpen className="h-4.5 w-4.5" aria-hidden />
          <span
            className="absolute -bottom-0.5 -end-0.5 h-2.5 w-2.5 rounded-sm rounded-tl-sm bg-mv-leather"
            aria-hidden
          />
        </div>
        <div className="min-w-0">
          <div className="text-[15px] font-extrabold tracking-tight">MV</div>
          <div className="text-[10.5px] text-muted-foreground">Modern Vellum</div>
        </div>
        <button
          type="button"
          onClick={toggleTheme}
          className="ms-auto flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-accent"
          aria-label={theme === "dark" ? "עבור למצב בהיר" : "עבור למצב כהה"}
        >
          {theme === "dark" ? <Sun className="h-4 w-4" aria-hidden /> : <Moon className="h-4 w-4" aria-hidden />}
        </button>
      </div>

      {/* Quick access */}
      <nav aria-label="גישה מהירה" className="px-2">
        {FILTER_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = id === filter && !folderId && !tagId;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setFilter(id);
                onCloseMobile?.();
              }}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors ${
                active ? "bg-mv-forest text-primary-foreground" : "hover:bg-accent"
              }`}
              aria-current={active ? "page" : undefined}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden />
              <span>{label}</span>
              {counts[id] !== undefined && counts[id]! > 0 && (
                <span
                  className={`ms-auto rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold ${
                    active ? "bg-primary-foreground/20" : "bg-border/70 text-muted-foreground"
                  }`}
                >
                  {counts[id]}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="mx-4 my-3 h-px bg-sidebar-border" aria-hidden />

      {/* Folder tree */}
      <div className="min-h-0 flex-1 overflow-y-auto mv-scroll px-2">
        <div className="flex items-center justify-between px-1.5 pb-1">
          <span className="text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">תיקיות</span>
          <button
            type="button"
            onClick={() => setCreatingFolder(true)}
            className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            aria-label="תיקייה חדשה"
          >
            <FolderPlus className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>

        {creatingFolder && (
          <form
            className="mb-1.5"
            onSubmit={async (e) => {
              e.preventDefault();
              if (newFolderName.trim()) {
                await createFolder(newFolderName, null);
              }
              setNewFolderName("");
              setCreatingFolder(false);
            }}
          >
            <Input
              autoFocus
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onBlur={() => {
                if (newFolderName.trim()) {
                  void createFolder(newFolderName, null);
                }
                setNewFolderName("");
                setCreatingFolder(false);
              }}
              placeholder="שם התיקייה…"
              className="h-8 text-[12.5px]"
            />
          </form>
        )}

        {rootFolders.length === 0 && !creatingFolder && (
          <p className="px-1.5 py-1 text-[12px] text-muted-foreground">אין תיקיות עדיין</p>
        )}

        <button
          type="button"
          onClick={() => {
            setFolder(null);
            onCloseMobile?.();
          }}
          className={`mb-0.5 flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-[13px] transition-colors ${
            filter === "all" && !folderId && !tagId ? "text-muted-foreground" : folderId === null && !tagId ? "font-semibold text-foreground" : "hover:bg-accent"
          }`}
        >
          <span className="text-[12px] text-muted-foreground">ספרייה ראשית</span>
        </button>

        {rootFolders.map((folder) => (
          <FolderRow
            key={folder.id}
            folder={folder}
            depth={0}
            childCount={0}
            onNewChild={async (parentId) => {
              await createFolder("תיקייה חדשה", parentId);
            }}
          />
        ))}

        {/* Tags */}
        <div className="mt-4">
          <div className="px-1.5 pb-1.5 text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">
            תגיות
          </div>
          {tags.length === 0 && (
            <p className="px-1.5 text-[12px] text-muted-foreground">אפשר לתייג מחברות מתפריט הפעולות שלהן</p>
          )}
          <div className="flex flex-wrap gap-1.5 px-1.5">
            {tags.map((tag) => {
              const active = tagId === tag.id;
              const count = notebooks.filter(
                (n) => !n.isTrashed && (tagMap[n.id] ?? []).includes(tag.id)
              ).length;
              return (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => {
                    setTag(active ? null : tag.id);
                    onCloseMobile?.();
                  }}
                  className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] transition-colors ${
                    active
                      ? "border-transparent text-primary-foreground"
                      : "border-border bg-card text-foreground hover:bg-accent"
                  }`}
                  style={active ? { background: tag.color } : undefined}
                  aria-pressed={active}
                >
                  <span className="h-2 w-2 rounded-full" style={{ background: active ? "rgba(255,255,255,0.85)" : tag.color }} aria-hidden />
                  {tag.name}
                  {count > 0 && <span className="opacity-70">{count}</span>}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Sync indicator */}
      <div className="border-t border-sidebar-border px-3 py-2">
        <button
          type="button"
          onClick={() => void manualSync()}
          disabled={!user || manualSyncing}
          className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-[12px] text-muted-foreground transition-colors hover:bg-accent disabled:cursor-default"
          aria-label="סנכרון ידני"
        >
          <span className="relative flex h-2 w-2 shrink-0">
            <span
              className={`h-2 w-2 rounded-full ${
                syncStatus === "synced" ? "bg-mv-forest-hover" : syncStatus === "syncing" ? "bg-mv-amber" : "bg-muted-foreground"
              }`}
              aria-hidden
            />
            {syncStatus === "syncing" && (
              <span className="absolute inset-0 animate-ping rounded-full bg-mv-amber/60" aria-hidden />
            )}
          </span>
          {syncStatus === "synced" && (
            <span className="flex items-center gap-1">
              מסונכרן <CloudCheck className="h-3.5 w-3.5" aria-hidden />
            </span>
          )}
          {syncStatus === "syncing" && (
            <span className="flex items-center gap-1">
              מסנכרן…
              {manualSyncing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              ) : (
                <RefreshCcw className="h-3.5 w-3.5" aria-hidden />
              )}
            </span>
          )}
          {syncStatus === "local" && (
            <span className="flex items-center gap-1">
              שמור מקומית <HardDrive className="h-3.5 w-3.5" aria-hidden />
            </span>
          )}
        </button>
      </div>

      {/* User card */}
      <div className="border-t border-sidebar-border p-3">
        <div className="flex items-center gap-2.5">
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[14px] font-bold text-primary-foreground"
            style={{ background: user ? "#284D3E" : "#8B6A4F" }}
            aria-hidden
          >
            {user ? user.displayName.slice(0, 1).toUpperCase() : "א"}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-semibold">{user ? user.displayName : "אורח מקומי"}</div>
            <div className="truncate text-[11px] text-muted-foreground">
              {user ? user.email : "הנתונים נשמרים במכשיר הזה"}
            </div>
          </div>
          {user ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0"
              onClick={async () => {
                await logout();
                await useLibraryStore.getState().reload();
              }}
              aria-label="התנתקות"
            >
              <LogOut className="h-4 w-4" aria-hidden />
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 shrink-0 gap-1 px-2 text-[12px]"
              onClick={() => setView("auth")}
              aria-label="התחברות לחשבון"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden />
              התחבר
            </Button>
          )}
        </div>
      </div>
    </aside>
  );
}
