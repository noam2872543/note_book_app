import Dexie, { type Table } from "dexie";
import type {
  AssetRow,
  ElementRow,
  FolderRow,
  MetaRow,
  NotebookRow,
  NotebookTagRow,
  PageRow,
  StrokeRow,
  SyncQueueRow,
  SyncTableName,
  TagRow,
} from "./rows";

// ============================================================================
// Local IndexedDB mirror (Dexie) — offline-first storage.
// Every record carries `ownerKey` ("guest" or a server user id) so local
// sessions never mix.
// ============================================================================

export class MVLocalDB extends Dexie {
  folders!: Table<FolderRow, string>;
  notebooks!: Table<NotebookRow, string>;
  pages!: Table<PageRow, string>;
  strokes!: Table<StrokeRow, string>;
  elements!: Table<ElementRow, string>;
  tags!: Table<TagRow, string>;
  notebookTags!: Table<NotebookTagRow, [string, string]>;
  assets!: Table<AssetRow, string>;
  meta!: Table<MetaRow, string>;
  syncQueue!: Table<SyncQueueRow, number>;

  constructor() {
    super("mv-modern-vellum");
    this.version(1).stores({
      folders: "id, ownerKey, parentId, updatedAt",
      notebooks: "id, ownerKey, folderId, isTrashed, isFavorite, updatedAt, title",
      pages: "id, ownerKey, notebookId, pageIndex, updatedAt",
      strokes: "id, ownerKey, pageId, updatedAt",
      elements: "id, ownerKey, pageId, updatedAt, plainTextIndex",
      tags: "id, ownerKey, name",
      notebookTags: "[notebookId+tagId], notebookId, tagId, ownerKey",
      assets: "id, ownerKey",
      meta: "key",
      syncQueue: "++id, ownerKey, table, recordId",
    });
  }
}

export const localDb = new MVLocalDB();

export async function getMeta(key: string): Promise<string | null> {
  const row = await localDb.meta.get(key);
  return row ? row.value : null;
}

export async function setMeta(key: string, value: string): Promise<void> {
  await localDb.meta.put({ key, value });
}

export async function enqueueSync(
  ownerKey: string,
  table: SyncTableName,
  recordId: string,
  op: "upsert" | "delete",
  payload: unknown
): Promise<void> {
  await localDb.syncQueue.add({
    ownerKey,
    table,
    recordId,
    op,
    payloadJson: JSON.stringify(payload),
    enqueuedAt: Date.now(),
  });
}
