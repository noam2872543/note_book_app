"use client";

import { localDb, enqueueSync } from "./localDb";
import type { SyncQueueRow } from "./rows";
import {
  computeBBox,
  elementToRow,
  folderToRow,
  notebookToRow,
  nowIso,
  pageToRow,
  plainTextOfContent,
  rowToElement,
  rowToFolder,
  rowToNotebook,
  rowToPage,
  rowToStroke,
  strokeToRow,
  type SyncTableName,
} from "./rows";
import type {
  ElementData,
  FolderData,
  NotebookData,
  PageData,
  StrokeData,
  TagData,
} from "@/engine/types";
import { useAppStore } from "@/store/useAppStore";
import { syncEngine } from "@/services/sync";

// ============================================================================
// Repository — the single data-mutation gateway over Dexie + sync queue.
// Every write: update IndexedDB immediately, then enqueue for server sync
// (guests keep everything local).
// ============================================================================

function ownerKey(): string {
  const user = useAppStore.getState().user;
  return user ? user.id : "guest";
}

function isGuest(): boolean {
  return !useAppStore.getState().user;
}

async function putRow<T extends { id: string }>(
  table: { put: (row: T) => Promise<unknown> },
  tableName: SyncTableName,
  row: T
): Promise<void> {
  await table.put(row);
  if (!isGuest()) {
    await enqueueSync(ownerKey(), tableName, row.id, "upsert", row);
    syncEngine.recomputeStatus();
  }
}

async function deleteRow(tableName: SyncTableName, id: string): Promise<void> {
  switch (tableName) {
    case "folders":
      await localDb.folders.delete(id);
      break;
    case "notebooks":
      await localDb.notebooks.delete(id);
      break;
    case "pages":
      await localDb.pages.delete(id);
      break;
    case "strokes":
      await localDb.strokes.delete(id);
      break;
    case "elements":
      await localDb.elements.delete(id);
      break;
    case "tags":
      await localDb.tags.delete(id);
      break;
    case "notebookTags":
      await localDb.notebookTags.delete(id.split(":") as [string, string]);
      break;
    default:
      break;
  }
  if (!isGuest()) {
    await enqueueSync(ownerKey(), tableName, id, "delete", null);
    syncEngine.recomputeStatus();
  }
}

function uid(): string {
  return crypto.randomUUID();
}

// ============================================================================
// Library queries
// ============================================================================

export interface LibrarySnapshot {
  notebooks: NotebookData[];
  folders: FolderData[];
  tags: TagData[];
  notebookTagIds: Record<string, string[]>;
  pageCounts: Record<string, number>;
}

export async function loadLibrary(): Promise<LibrarySnapshot> {
  const ok = ownerKey();
  const [notebookRows, folderRows, tagRows, ntRows, pageRows] = await Promise.all([
    localDb.notebooks.where("ownerKey").equals(ok).toArray(),
    localDb.folders.where("ownerKey").equals(ok).toArray(),
    localDb.tags.where("ownerKey").equals(ok).toArray(),
    localDb.notebookTags.where("ownerKey").equals(ok).toArray(),
    localDb.pages.where("ownerKey").equals(ok).toArray(),
  ]);

  const pageCounts: Record<string, number> = {};
  for (const p of pageRows) {
    pageCounts[p.notebookId] = (pageCounts[p.notebookId] ?? 0) + 1;
  }
  const notebookTagIds: Record<string, string[]> = {};
  for (const nt of ntRows) {
    if (!notebookTagIds[nt.notebookId]) notebookTagIds[nt.notebookId] = [];
    notebookTagIds[nt.notebookId].push(nt.tagId);
  }

  notebookRows.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  folderRows.sort((a, b) => a.sortOrder - b.sortOrder || (a.name < b.name ? -1 : 1));

  return {
    notebooks: notebookRows.map(rowToNotebook),
    folders: folderRows.map(rowToFolder),
    tags: tagRows.map((t) => ({ id: t.id, name: t.name, color: t.color })),
    notebookTagIds,
    pageCounts,
  };
}

// ============================================================================
// Folders
// ============================================================================

export async function createFolder(name: string, parentId: string | null, color = "#7C583E"): Promise<FolderData> {
  const folder: FolderData = {
    id: uid(),
    parentId,
    name,
    color,
    icon: "📁",
    sortOrder: Date.now() % 1000000,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  await putRow(localDb.folders, "folders", folderToRow(folder, ownerKey()));
  return folder;
}

export async function updateFolder(
  id: string,
  patch: Partial<Pick<FolderData, "name" | "color" | "icon" | "parentId" | "sortOrder">>
): Promise<void> {
  const row = await localDb.folders.get(id);
  if (!row) return;
  const updated = { ...row, ...patch, updatedAt: nowIso() };
  await putRow(localDb.folders, "folders", updated);
}

export async function deleteFolder(id: string): Promise<void> {
  const ok = ownerKey();
  // Detach notebooks (server uses SetNull as well)
  const notebooks = await localDb.notebooks.where("ownerKey").equals(ok).toArray();
  const toDetach = notebooks.filter((n) => n.folderId === id);
  for (const n of toDetach) {
    await putRow(localDb.notebooks, "notebooks", { ...n, folderId: null, updatedAt: nowIso() });
  }
  // Delete child folders recursively
  const folders = await localDb.folders.where("ownerKey").equals(ok).toArray();
  const childIds = folders.filter((f) => f.parentId === id).map((f) => f.id);
  for (const childId of childIds) {
    await deleteFolder(childId);
  }
  await deleteRow("folders", id);
}

// ============================================================================
// Notebooks
// ============================================================================

export interface CreateNotebookInput {
  title: string;
  folderId: string | null;
  cover: NotebookData["cover"];
  defaultPaperType: NotebookData["defaultPaperType"];
  defaultPaperTint: NotebookData["defaultPaperTint"];
  direction: NotebookData["direction"];
  pageSize: NotebookData["pageSize"];
  pageWidth: number;
  pageHeight: number;
}

export async function createNotebook(input: CreateNotebookInput): Promise<{ notebook: NotebookData; page: PageData }> {
  const ts = nowIso();
  const notebook: NotebookData = {
    id: uid(),
    folderId: input.folderId,
    title: input.title,
    cover: input.cover,
    defaultPaperType: input.defaultPaperType,
    defaultPaperTint: input.defaultPaperTint,
    direction: input.direction,
    pageSize: input.pageSize,
    pageWidth: input.pageWidth,
    pageHeight: input.pageHeight,
    isFavorite: false,
    isTrashed: false,
    trashedAt: null,
    createdAt: ts,
    updatedAt: ts,
  };
  const page: PageData = {
    id: uid(),
    notebookId: notebook.id,
    pageIndex: 0,
    width: input.pageWidth,
    height: input.pageHeight,
    paperType: input.defaultPaperType,
    paperTint: input.defaultPaperTint,
    backgroundAssetId: null,
    backgroundDataUrl: null,
    pdfPageNumber: null,
    isBookmarked: false,
    thumbnailDataUrl: "",
    createdAt: ts,
    updatedAt: ts,
  };
  await putRow(localDb.notebooks, "notebooks", notebookToRow(notebook, ownerKey()));
  await putRow(localDb.pages, "pages", pageToRow(page, ownerKey()));
  return { notebook, page };
}

export async function updateNotebook(
  id: string,
  patch: Partial<Omit<NotebookData, "id" | "createdAt">>
): Promise<void> {
  const row = await localDb.notebooks.get(id);
  if (!row) return;
  const current = rowToNotebook(row);
  const updated: NotebookData = { ...current, ...patch, id: current.id, createdAt: current.createdAt };
  await putRow(localDb.notebooks, "notebooks", notebookToRow(updated, ownerKey()));
}

export async function touchNotebook(id: string): Promise<void> {
  await updateNotebook(id, { updatedAt: nowIso() });
}

export async function duplicateNotebook(id: string): Promise<NotebookData | null> {
  const ok = ownerKey();
  const nbRow = await localDb.notebooks.get(id);
  if (!nbRow) return null;
  const nb = rowToNotebook(nbRow);
  const ts = nowIso();
  const newId = uid();
  const copy: NotebookData = {
    ...nb,
    id: newId,
    title: `${nb.title} (עותק)`,
    isFavorite: false,
    createdAt: ts,
    updatedAt: ts,
  };
  const pages = await localDb.pages.where("notebookId").equals(id).toArray();
  const pageIdMap = new Map<string, string>();
  const newPages: PageData[] = pages.map((p) => {
    const np: PageData = {
      ...rowToPage(p),
      id: uid(),
      notebookId: newId,
      updatedAt: ts,
      createdAt: ts,
    };
    pageIdMap.set(p.id, np.id);
    return np;
  });
  const allStrokes: StrokeData[] = [];
  const allElements: ElementData[] = [];
  for (const p of pages) {
    const strokes = await localDb.strokes.where("pageId").equals(p.id).toArray();
    for (const s of strokes) {
      allStrokes.push({ ...rowToStroke(s), id: uid(), pageId: pageIdMap.get(p.id)!, createdAt: ts, updatedAt: ts });
    }
    const elements = await localDb.elements.where("pageId").equals(p.id).toArray();
    for (const e of elements) {
      allElements.push({ ...rowToElement(e), id: uid(), pageId: pageIdMap.get(p.id)!, createdAt: ts, updatedAt: ts });
    }
  }

  await localDb.notebooks.put(notebookToRow(copy, ok));
  await localDb.pages.bulkPut(newPages.map((p) => pageToRow(p, ok)));
  await localDb.strokes.bulkPut(allStrokes.map((s) => strokeToRow(s, ok)));
  await localDb.elements.bulkPut(allElements.map((e) => elementToRow(e, ok)));
  if (!isGuest()) {
    const okKey = ownerKey();
    await localDb.syncQueue.bulkAdd([
      { ownerKey: okKey, table: "notebooks", recordId: copy.id, op: "upsert", payloadJson: JSON.stringify(notebookToRow(copy, okKey)), enqueuedAt: Date.now() },
      ...newPages.map((p) => ({
        ownerKey: okKey, table: "pages" as const, recordId: p.id, op: "upsert" as const,
        payloadJson: JSON.stringify(pageToRow(p, okKey)), enqueuedAt: Date.now(),
      })),
      ...allStrokes.map((s) => ({
        ownerKey: okKey, table: "strokes" as const, recordId: s.id, op: "upsert" as const,
        payloadJson: JSON.stringify(strokeToRow(s, okKey)), enqueuedAt: Date.now(),
      })),
      ...allElements.map((e) => ({
        ownerKey: okKey, table: "elements" as const, recordId: e.id, op: "upsert" as const,
        payloadJson: JSON.stringify(elementToRow(e, okKey)), enqueuedAt: Date.now(),
      })),
    ]);
    syncEngine.recomputeStatus();
  }
  return copy;
}

export async function deleteNotebookForever(id: string): Promise<void> {
  const pages = await localDb.pages.where("notebookId").equals(id).toArray();
  const pageIds = pages.map((p) => p.id);
  const strokeIds: string[] = [];
  const elementIds: string[] = [];
  for (const pageId of pageIds) {
    const s = await localDb.strokes.where("pageId").equals(pageId).toArray();
    strokeIds.push(...s.map((r) => r.id));
    const e = await localDb.elements.where("pageId").equals(pageId).toArray();
    elementIds.push(...e.map((r) => r.id));
  }
  await localDb.strokes.bulkDelete(strokeIds);
  await localDb.elements.bulkDelete(elementIds);
  await localDb.pages.bulkDelete(pageIds);
  const nts = await localDb.notebookTags.where("notebookId").equals(id).toArray();
  await localDb.notebookTags.bulkDelete(nts.map((nt) => [nt.notebookId, nt.tagId] as [string, string]));
  await localDb.notebooks.delete(id);

  if (!isGuest()) {
    const okKey = ownerKey();
    const ops: SyncQueueRow[] = [];
    for (const sid of strokeIds) {
      ops.push({ ownerKey: okKey, table: "strokes", recordId: sid, op: "delete", payloadJson: "null", enqueuedAt: Date.now() });
    }
    for (const eid of elementIds) {
      ops.push({ ownerKey: okKey, table: "elements", recordId: eid, op: "delete", payloadJson: "null", enqueuedAt: Date.now() });
    }
    for (const pid of pageIds) {
      ops.push({ ownerKey: okKey, table: "pages", recordId: pid, op: "delete", payloadJson: "null", enqueuedAt: Date.now() });
    }
    for (const nt of nts) {
      ops.push({ ownerKey: okKey, table: "notebookTags", recordId: `${nt.notebookId}:${nt.tagId}`, op: "delete", payloadJson: "null", enqueuedAt: Date.now() });
    }
    ops.push({ ownerKey: okKey, table: "notebooks", recordId: id, op: "delete", payloadJson: "null", enqueuedAt: Date.now() });
    await localDb.syncQueue.bulkAdd(ops);
    syncEngine.recomputeStatus();
  }
}

// ============================================================================
// Pages
// ============================================================================

export interface PageDraft {
  width?: number;
  height?: number;
  paperType?: PageData["paperType"];
  paperTint?: PageData["paperTint"];
  backgroundDataUrl?: string | null;
  pdfPageNumber?: number | null;
}

export async function addPages(notebookId: string, drafts: PageDraft[], atIndex?: number): Promise<PageData[]> {
  const nbRow = await localDb.notebooks.get(notebookId);
  if (!nbRow) return [];
  const nb = rowToNotebook(nbRow);
  const existing = await localDb.pages.where("notebookId").equals(notebookId).toArray();
  existing.sort((a, b) => a.pageIndex - b.pageIndex);
  const insertAt = atIndex !== undefined ? Math.min(Math.max(atIndex, 0), existing.length) : existing.length;
  const ts = nowIso();
  const created: PageData[] = drafts.map((d, i) => ({
    id: uid(),
    notebookId,
    pageIndex: insertAt + i,
    width: d.width ?? nb.pageWidth,
    height: d.height ?? nb.pageHeight,
    paperType: d.paperType ?? nb.defaultPaperType,
    paperTint: d.paperTint ?? nb.defaultPaperTint,
    backgroundAssetId: null,
    backgroundDataUrl: d.backgroundDataUrl ?? null,
    pdfPageNumber: d.pdfPageNumber ?? null,
    isBookmarked: false,
    thumbnailDataUrl: "",
    createdAt: ts,
    updatedAt: ts,
  }));

  const shifted = existing.filter((p) => p.pageIndex >= insertAt);
  for (const p of shifted) {
    const np = { ...p, pageIndex: p.pageIndex + drafts.length, updatedAt: ts };
    await putRow(localDb.pages, "pages", np);
  }
  const okKey = ownerKey();
  await localDb.pages.bulkPut(created.map((p) => pageToRow(p, okKey)));
  if (!isGuest()) {
    await localDb.syncQueue.bulkAdd(
      created.map((p) => ({
        ownerKey: okKey,
        table: "pages" as const,
        recordId: p.id,
        op: "upsert" as const,
        payloadJson: JSON.stringify(pageToRow(p, okKey)),
        enqueuedAt: Date.now(),
      }))
    );
    syncEngine.recomputeStatus();
  }
  await touchNotebook(notebookId);
  return created;
}

export async function updatePage(id: string, patch: Partial<Omit<PageData, "id" | "notebookId" | "pageIndex" | "createdAt">>): Promise<void> {
  const row = await localDb.pages.get(id);
  if (!row) return;
  const current = rowToPage(row);
  const updated: PageData = { ...current, ...patch, id: current.id, notebookId: current.notebookId, pageIndex: current.pageIndex, createdAt: current.createdAt };
  await putRow(localDb.pages, "pages", pageToRow(updated, ownerKey()));
}

export async function reorderPages(notebookId: string, pageIds: string[]): Promise<void> {
  const ts = nowIso();
  for (let i = 0; i < pageIds.length; i += 1) {
    const row = await localDb.pages.get(pageIds[i]);
    if (!row || row.notebookId !== notebookId) continue;
    await putRow(localDb.pages, "pages", { ...row, pageIndex: i, updatedAt: ts });
  }
  await touchNotebook(notebookId);
}

export async function deletePage(pageId: string): Promise<void> {
  const row = await localDb.pages.get(pageId);
  if (!row) return;
  const strokeIds = (await localDb.strokes.where("pageId").equals(pageId).toArray()).map((s) => s.id);
  const elementIds = (await localDb.elements.where("pageId").equals(pageId).toArray()).map((e) => e.id);
  await localDb.strokes.bulkDelete(strokeIds);
  await localDb.elements.bulkDelete(elementIds);
  await localDb.pages.delete(pageId);
  // normalize indexes
  const remaining = (await localDb.pages.where("notebookId").equals(row.notebookId).toArray()).sort(
    (a, b) => a.pageIndex - b.pageIndex
  );
  for (let i = 0; i < remaining.length; i += 1) {
    if (remaining[i].pageIndex !== i) {
      await putRow(localDb.pages, "pages", { ...remaining[i], pageIndex: i, updatedAt: nowIso() });
    }
  }
  if (!isGuest()) {
    const okKey = ownerKey();
    await localDb.syncQueue.bulkAdd([
      ...strokeIds.map((sid) => ({ ownerKey: okKey, table: "strokes" as const, recordId: sid, op: "delete" as const, payloadJson: "null", enqueuedAt: Date.now() })),
      ...elementIds.map((eid) => ({ ownerKey: okKey, table: "elements" as const, recordId: eid, op: "delete" as const, payloadJson: "null", enqueuedAt: Date.now() })),
      { ownerKey: okKey, table: "pages", recordId: pageId, op: "delete" as const, payloadJson: "null", enqueuedAt: Date.now() },
    ]);
    syncEngine.recomputeStatus();
  }
  await touchNotebook(row.notebookId);
}

export async function duplicatePage(pageId: string): Promise<PageData | null> {
  const ok = ownerKey();
  const row = await localDb.pages.get(pageId);
  if (!row) return null;
  const page = rowToPage(row);
  const ts = nowIso();
  const newPage: PageData = { ...page, id: uid(), updatedAt: ts, createdAt: ts, pageIndex: page.pageIndex + 1 };
  const siblings = (await localDb.pages.where("notebookId").equals(page.notebookId).toArray()).sort(
    (a, b) => a.pageIndex - b.pageIndex
  );
  for (const p of siblings.filter((p) => p.pageIndex > page.pageIndex)) {
    await putRow(localDb.pages, "pages", { ...p, pageIndex: p.pageIndex + 1, updatedAt: ts });
  }
  const strokes = (await localDb.strokes.where("pageId").equals(pageId).toArray()).map((s) => ({
    ...rowToStroke(s),
    id: uid(),
    pageId: newPage.id,
    createdAt: ts,
    updatedAt: ts,
  }));
  const elements = (await localDb.elements.where("pageId").equals(pageId).toArray()).map((e) => ({
    ...rowToElement(e),
    id: uid(),
    pageId: newPage.id,
    createdAt: ts,
    updatedAt: ts,
  }));
  await localDb.pages.put(pageToRow(newPage, ok));
  await localDb.strokes.bulkPut(strokes.map((s) => strokeToRow(s, ok)));
  await localDb.elements.bulkPut(elements.map((e) => elementToRow(e, ok)));
  if (!isGuest()) {
    const okKey = ok;
    await localDb.syncQueue.bulkAdd([
      { ownerKey: okKey, table: "pages", recordId: newPage.id, op: "upsert", payloadJson: JSON.stringify(pageToRow(newPage, okKey)), enqueuedAt: Date.now() },
      ...strokes.map((s) => ({ ownerKey: okKey, table: "strokes" as const, recordId: s.id, op: "upsert" as const, payloadJson: JSON.stringify(strokeToRow(s, okKey)), enqueuedAt: Date.now() })),
      ...elements.map((e) => ({ ownerKey: okKey, table: "elements" as const, recordId: e.id, op: "upsert" as const, payloadJson: JSON.stringify(elementToRow(e, okKey)), enqueuedAt: Date.now() })),
    ]);
    syncEngine.recomputeStatus();
  }
  await touchNotebook(page.notebookId);
  return newPage;
}

// ============================================================================
// Notebook content (editor)
// ============================================================================

export interface NotebookContent {
  notebook: NotebookData;
  pages: PageData[];
  strokes: Record<string, StrokeData[]>;
  elements: Record<string, ElementData[]>;
}

export async function loadNotebookContent(notebookId: string): Promise<NotebookContent | null> {
  const ok = ownerKey();
  const nbRow = await localDb.notebooks.get(notebookId);
  if (!nbRow) return null;
  const notebook = rowToNotebook(nbRow);
  const pageRows = (await localDb.pages.where("notebookId").equals(notebookId).toArray()).sort(
    (a, b) => a.pageIndex - b.pageIndex
  );
  const pages = pageRows.map(rowToPage);
  const strokes: Record<string, StrokeData[]> = {};
  const elements: Record<string, ElementData[]> = {};
  for (const p of pages) {
    strokes[p.id] = [];
    elements[p.id] = [];
  }
  for (const p of pageRows) {
    const sRows = await localDb.strokes.where("pageId").equals(p.id).toArray();
    strokes[p.id] = sRows
      .map(rowToStroke)
      .sort((a, b) => a.zIndex - b.zIndex || (a.createdAt < b.createdAt ? -1 : 1));
    const eRows = await localDb.elements.where("pageId").equals(p.id).toArray();
    elements[p.id] = eRows
      .map(rowToElement)
      .sort((a, b) => a.zIndex - b.zIndex || (a.createdAt < b.createdAt ? -1 : 1));
  }
  return { notebook, pages, strokes, elements };
}

// ============================================================================
// Strokes & elements (editor commits)
// ============================================================================

export async function saveStroke(stroke: StrokeData): Promise<void> {
  await putRow(localDb.strokes, "strokes", strokeToRow(stroke, ownerKey()));
}

export async function saveStrokes(list: StrokeData[]): Promise<void> {
  const okKey = ownerKey();
  await localDb.strokes.bulkPut(list.map((s) => strokeToRow(s, okKey)));
  if (!isGuest()) {
    await localDb.syncQueue.bulkAdd(
      list.map((s) => ({
        ownerKey: okKey,
        table: "strokes" as const,
        recordId: s.id,
        op: "upsert" as const,
        payloadJson: JSON.stringify(strokeToRow(s, okKey)),
        enqueuedAt: Date.now(),
      }))
    );
    syncEngine.recomputeStatus();
  }
}

export async function deleteStrokes(ids: string[]): Promise<void> {
  await localDb.strokes.bulkDelete(ids);
  if (!isGuest()) {
    const okKey = ownerKey();
    await localDb.syncQueue.bulkAdd(
      ids.map((id) => ({
        ownerKey: okKey,
        table: "strokes" as const,
        recordId: id,
        op: "delete" as const,
        payloadJson: "null",
        enqueuedAt: Date.now(),
      }))
    );
    syncEngine.recomputeStatus();
  }
}

export async function saveElement(element: ElementData): Promise<void> {
  const row = elementToRow({ ...element, plainTextIndex: plainTextOfContent(element.content) }, ownerKey());
  await putRow(localDb.elements, "elements", row);
}

export async function deleteElements(ids: string[]): Promise<void> {
  await localDb.elements.bulkDelete(ids);
  if (!isGuest()) {
    const okKey = ownerKey();
    await localDb.syncQueue.bulkAdd(
      ids.map((id) => ({
        ownerKey: okKey,
        table: "elements" as const,
        recordId: id,
        op: "delete" as const,
        payloadJson: "null",
        enqueuedAt: Date.now(),
      }))
    );
    syncEngine.recomputeStatus();
  }
}

// ============================================================================
// Tags
// ============================================================================

export async function createTag(name: string, color: string): Promise<TagData> {
  const tag: TagData = { id: uid(), name, color };
  await putRow(localDb.tags, "tags", { ...tag, ownerKey: ownerKey() });
  return tag;
}

export async function deleteTag(id: string): Promise<void> {
  const nts = await localDb.notebookTags.where("tagId").equals(id).toArray();
  await localDb.notebookTags.bulkDelete(nts.map((nt) => [nt.notebookId, nt.tagId] as [string, string]));
  if (!isGuest()) {
    const okKey = ownerKey();
    await localDb.syncQueue.bulkAdd(
      nts.map((nt) => ({
        ownerKey: okKey,
        table: "notebookTags" as const,
        recordId: `${nt.notebookId}:${nt.tagId}`,
        op: "delete" as const,
        payloadJson: "null",
        enqueuedAt: Date.now(),
      }))
    );
  }
  await deleteRow("tags", id);
}

export async function setNotebookTag(notebookId: string, tagId: string, on: boolean): Promise<void> {
  const key = `${notebookId}:${tagId}`;
  if (on) {
    const exists = await localDb.notebookTags.get([notebookId, tagId]);
    if (!exists) {
      const row = { notebookId, tagId, ownerKey: ownerKey() };
      await localDb.notebookTags.put(row);
      if (!isGuest()) {
        await enqueueSync(ownerKey(), "notebookTags", key, "upsert", { notebookId, tagId });
        syncEngine.recomputeStatus();
      }
    }
  } else {
    await localDb.notebookTags.delete([notebookId, tagId]);
    if (!isGuest()) {
      await enqueueSync(ownerKey(), "notebookTags", key, "delete", null);
      syncEngine.recomputeStatus();
    }
  }
  await touchNotebook(notebookId);
}

/** Prepares stroke bbox on creation (used by the engine before save). */
export { computeBBox };
