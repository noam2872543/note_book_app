"use client";

import { useEffect, useState } from "react";
import {
  BookOpen,
  Folder,
  Tags,
  FileText,
  Plus,
  Search,
  CornerDownLeft,
} from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { useAppStore } from "@/store/useAppStore";
import { useLibraryStore } from "@/store/useLibraryStore";
import { localSearch, type LocalSearchResults } from "@/services/localSearch";
import { pageCountText } from "@/lib/format";

export function CommandPalette() {
  const open = useAppStore((s) => s.commandPaletteOpen);
  const setOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const openNotebook = useAppStore((s) => s.openNotebook);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LocalSearchResults | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setResults(null);
      return;
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await localSearch(query);
        if (!cancelled) setResults(res);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, open]);

  const hasResults =
    results &&
    (results.notebooks.length > 0 ||
      results.folders.length > 0 ||
      results.tags.length > 0 ||
      results.content.length > 0);

  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      title="חיפוש גלובלי"
      description="חיפוש במחברות, תיקיות, תגיות וטקסטים"
      className="max-w-[560px]"
    >
      <CommandInput
        value={query}
        onValueChange={setQuery}
        placeholder="חפש מחברות, תיקיות, תגיות או טקסט בתוך עמודים…"
      />
      <CommandList className="mv-scroll max-h-[380px]">
        <CommandEmpty className="py-10 text-center text-[13px] text-muted-foreground">
          {searching ? "מחפש…" : `לא נמצאו תוצאות עבור "${query}"`}
        </CommandEmpty>

        <CommandGroup heading="פעולות מהירות">
          <CommandItem
            onSelect={() => {
              setOpen(false);
              useLibraryStore.getState().openDesigner();
            }}
          >
            <Plus className="h-4 w-4" aria-hidden />
            <span>יצירת מחברת חדשה</span>
          </CommandItem>
        </CommandGroup>

        {results && results.notebooks.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="מחברות">
              {results.notebooks.map(({ notebook, pageCount }) => (
                <CommandItem
                  key={notebook.id}
                  value={`nb ${notebook.title}`}
                  onSelect={() => {
                    setOpen(false);
                    openNotebook(notebook.id);
                  }}
                >
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[13px]"
                    style={{
                      background: `linear-gradient(150deg, ${notebook.cover.color}, ${notebook.cover.color}bb)`,
                    }}
                    aria-hidden
                  >
                    {notebook.cover.emoji}
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-[13.5px] font-medium">{notebook.title}</span>
                    <span className="text-[11px] text-muted-foreground">{pageCountText(pageCount)}</span>
                  </span>
                  <CornerDownLeft className="ms-auto h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {results && results.folders.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="תיקיות">
              {results.folders.map((f) => (
                <CommandItem
                  key={f.id}
                  value={`folder ${f.name}`}
                  onSelect={() => {
                    setOpen(false);
                    useAppStore.getState().setView("library");
                    useLibraryStore.getState().setFolder(f.id);
                  }}
                >
                  <Folder className="h-4 w-4" style={{ color: f.color }} aria-hidden />
                  <span className="text-[13.5px]">{f.name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {results && results.tags.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="תגיות">
              {results.tags.map((t) => (
                <CommandItem
                  key={t.id}
                  value={`tag ${t.name}`}
                  onSelect={() => {
                    setOpen(false);
                    useAppStore.getState().setView("library");
                    useLibraryStore.getState().setTag(t.id);
                  }}
                >
                  <Tags className="h-4 w-4" style={{ color: t.color }} aria-hidden />
                  <span className="text-[13.5px]">{t.name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {results && results.content.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="טקסט שנכתב בעמודים">
              {results.content.map((c) => (
                <CommandItem
                  key={c.elementId}
                  value={`content ${c.snippet} ${c.notebookTitle}`}
                  onSelect={() => {
                    setOpen(false);
                    openNotebook(c.notebookId, c.pageId);
                  }}
                >
                  {c.elementType === "latex" ? (
                    <Search className="h-4 w-4 text-mv-forest" aria-hidden />
                  ) : (
                    <FileText className="h-4 w-4 text-mv-forest" aria-hidden />
                  )}
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-[12.5px] leading-snug">{c.snippet}</span>
                    <span className="text-[11px] text-muted-foreground">
                      {c.notebookTitle} · עמוד {c.pageIndex + 1}
                    </span>
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {results && !hasResults && query.trim().length < 2 && (
          <div className="flex items-center justify-center gap-2 py-8 text-[12.5px] text-muted-foreground">
            <BookOpen className="h-4 w-4" aria-hidden />
            הקלד לפחות שתי אותיות כדי לחפש בכל המחברות
          </div>
        )}
      </CommandList>
    </CommandDialog>
  );
}
