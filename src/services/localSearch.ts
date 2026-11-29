"use client";

import { localDb } from "@/db/localDb";
import { rowToNotebook } from "@/db/rows";
import type { NotebookData } from "@/engine/types";
import { useAppStore } from "@/store/useAppStore";

// ============================================================================
// Local (IndexedDB) global search — instant, offline-capable. Mirrors the
// /api/search contract for guest/local use.
// ============================================================================

export interface LocalSearchResults {
  notebooks: Array<{ notebook: NotebookData; pageCount: number }>;
  folders: Array<{ id: string; name: string; color: string; icon: string }>;
  tags: Array<{ id: string; name: string; color: string }>;
  content: Array<{
    elementId: string;
    elementType: string;
    notebookId: string;
    notebookTitle: string;
    pageId: string;
    pageIndex: number;
    snippet: string;
  }>;
}

export async function localSearch(query: string): Promise<LocalSearchResults> {
  const q = query.trim().toLowerCase();
  const empty: LocalSearchResults = { notebooks: [], folders: [], tags: [], content: [] };
  if (q.length < 2) return empty;

  const user = useAppStore.getState().user;
  const ownerKey = user ? user.id : "guest";

  const [notebookRows, folderRows, tagRows, elementRows, pageRows] = await Promise.all([
    localDb.notebooks.where("ownerKey").equals(ownerKey).toArray(),
    localDb.folders.where("ownerKey").equals(ownerKey).toArray(),
    localDb.tags.where("ownerKey").equals(ownerKey).toArray(),
    localDb.elements.where("ownerKey").equals(ownerKey).toArray(),
    localDb.pages.where("ownerKey").equals(ownerKey).toArray(),
  ]);

  const notebooks = notebookRows
    .map(rowToNotebook)
    .filter((n) => !n.isTrashed && n.title.toLowerCase().includes(q))
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
    .slice(0, 12);

  const pageCounts: Record<string, number> = {};
  for (const p of pageRows) pageCounts[p.notebookId] = (pageCounts[p.notebookId] ?? 0) + 1;

  const notebookById = new Map(notebookRows.map((n) => [n.id, n]));
  const pageById = new Map(pageRows.map((p) => [p.id, p]));

  const content: LocalSearchResults["content"] = [];
  const notebookTitleCache = new Map<string, string>();
  for (const el of elementRows) {
    if (!el.plainTextIndex) continue;
    const idx = el.plainTextIndex.toLowerCase().indexOf(q);
    if (idx === -1) continue;
    const page = pageById.get(el.pageId);
    if (!page) continue;
    const nbRow = notebookById.get(page.notebookId);
    if (!nbRow || nbRow.isTrashed) continue;
    let notebookTitle = notebookTitleCache.get(nbRow.id);
    if (notebookTitle === undefined) {
      notebookTitle = rowToNotebook(nbRow).title;
      notebookTitleCache.set(nbRow.id, notebookTitle);
    }
    const start = Math.max(0, idx - 28);
    const snippet =
      (start > 0 ? "…" : "") +
      el.plainTextIndex.slice(start, start + 86) +
      (start + 86 < el.plainTextIndex.length ? "…" : "");
    content.push({
      elementId: el.id,
      elementType: el.type,
      notebookId: nbRow.id,
      notebookTitle,
      pageId: page.id,
      pageIndex: page.pageIndex,
      snippet,
    });
    if (content.length >= 24) break;
  }

  return {
    notebooks: notebooks.map((n) => ({ notebook: n, pageCount: pageCounts[n.id] ?? 0 })),
    folders: folderRows
      .filter((f) => f.name.toLowerCase().includes(q))
      .slice(0, 8)
      .map((f) => ({ id: f.id, name: f.name, color: f.color, icon: f.icon })),
    tags: tagRows
      .filter((t) => t.name.toLowerCase().includes(q))
      .slice(0, 8)
      .map((t) => ({ id: t.id, name: t.name, color: t.color })),
    content,
  };
}
