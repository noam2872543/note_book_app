"use client";

import { localDb, getMeta, setMeta } from "@/db/localDb";
import type {
  ElementRow,
  FolderRow,
  NotebookRow,
  NotebookTagRow,
  PageRow,
  StrokeRow,
  TagRow,
} from "@/db/rows";
import type { Table } from "dexie";
import { useAppStore } from "@/store/useAppStore";
import { syncApi, type SyncPullPayload, type SyncPushChange } from "./api";

// ============================================================================
// Background sync engine: drains the local sync queue to the server in
// batches every 2 seconds, performs full pulls with Last-Write-Wins merge,
// and keeps the sync status indicator up to date.
// ============================================================================

class SyncEngine {
  private timerId: ReturnType<typeof setInterval> | null = null;
  private flushing = false;
  private pulling = false;

  start() {
    this.stop();
    this.recomputeStatus();
    if (typeof window !== "undefined") {
      window.addEventListener("online", this.handleOnlineChange);
      window.addEventListener("offline", this.handleOnlineChange);
      this.timerId = setInterval(() => {
        void this.tick();
      }, 2000);
      void this.tick();
    }
  }

  stop() {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("online", this.handleOnlineChange);
      window.removeEventListener("offline", this.handleOnlineChange);
    }
  }

  private handleOnlineChange = () => {
    this.recomputeStatus();
    if (navigator.onLine) void this.tick();
  };

  recomputeStatus() {
    const { user, setSyncStatus } = useAppStore.getState();
    if (!user || !navigator.onLine) {
      setSyncStatus("local");
      return;
    }
    void localDb.syncQueue
      .where("ownerKey")
      .equals(user.id)
      .count()
      .then((pending) => {
        const { syncStatus } = useAppStore.getState();
        if (pending > 0 && syncStatus === "synced") setSyncStatus("syncing");
        if (pending === 0 && syncStatus !== "syncing") setSyncStatus("synced");
        if (pending === 0) setSyncStatus("synced");
      });
  }

  private async tick(): Promise<void> {
    const { user, setSyncStatus } = useAppStore.getState();
    if (!user || !navigator.onLine || this.flushing) return;
    const pending = await localDb.syncQueue.where("ownerKey").equals(user.id).count();
    if (pending > 0) {
      setSyncStatus("syncing");
      await this.flush();
    } else {
      setSyncStatus("synced");
    }
  }

  async flush(): Promise<void> {
    const { user } = useAppStore.getState();
    if (!user || this.flushing) return;
    this.flushing = true;
    try {
      for (;;) {
        if (!navigator.onLine) break;
        const batch = await localDb.syncQueue
          .where("ownerKey")
          .equals(user.id)
          .limit(200)
          .toArray();
        if (batch.length === 0) break;
        const changes: SyncPushChange[] = batch.map((entry) => ({
          table: entry.table,
          op: entry.op,
          recordId: entry.recordId,
          row: entry.op === "upsert" ? (JSON.parse(entry.payloadJson) as unknown) : undefined,
        }));
        await syncApi.push(changes);
        const ids = batch
          .map((entry) => entry.id)
          .filter((id): id is number => typeof id === "number");
        await localDb.syncQueue.bulkDelete(ids);
      }
      await setMeta(`lastSyncedAt:${user.id}`, new Date().toISOString());
      useAppStore.getState().setSyncStatus("synced");
    } catch (err) {
      // Keep the queue — will retry on the next tick. Indicate local-only.
      useAppStore.getState().setSyncStatus("local");
      console.warn("sync flush deferred:", err);
    } finally {
      this.flushing = false;
    }
  }

  /** Full pull + LWW reconciliation into Dexie. Detects remote deletions. */
  async fullPull(): Promise<void> {
    const { user } = useAppStore.getState();
    if (!user || this.pulling) return;
    this.pulling = true;
    try {
      const since = await getMeta(`lastSyncedAt:${user.id}`);
      const payload = await syncApi.pull(since);
      await this.reconcile(user.id, payload);
      await setMeta(`lastSyncedAt:${user.id}`, payload.serverTime);
    } catch (err) {
      console.warn("sync pull deferred:", err);
    } finally {
      this.pulling = false;
    }
  }

  private async reconcile(ownerKey: string, payload: SyncPullPayload): Promise<void> {
    const pendingRows = await localDb.syncQueue.where("ownerKey").equals(ownerKey).toArray();
    const pendingKeys = new Set(pendingRows.map((p) => `${p.table}:${p.recordId}`));

    // --- Tables with updatedAt ---
    await this.reconcileTable(ownerKey, "folders", localDb.folders as Table<FolderRow, string>, payload.folders, pendingKeys);
    await this.reconcileTable(ownerKey, "notebooks", localDb.notebooks as Table<NotebookRow, string>, payload.notebooks, pendingKeys);
    await this.reconcileTable(ownerKey, "pages", localDb.pages as Table<PageRow, string>, payload.pages, pendingKeys);
    await this.reconcileTable(ownerKey, "strokes", localDb.strokes as Table<StrokeRow, string>, payload.strokes, pendingKeys);
    await this.reconcileTable(ownerKey, "elements", localDb.elements as Table<ElementRow, string>, payload.elements, pendingKeys);

    // --- Tags (no updatedAt — set reconciliation) ---
    const remoteTags: TagRow[] = payload.tags.map((t) => ({ ...t, ownerKey }));
    const remoteTagIds = new Set(remoteTags.map((t) => t.id));
    const localTags = await localDb.tags.where("ownerKey").equals(ownerKey).toArray();
    for (const lt of localTags) {
      if (!remoteTagIds.has(lt.id) && !pendingKeys.has(`tags:${lt.id}`)) {
        await localDb.tags.delete(lt.id);
      }
    }
    await localDb.tags.bulkPut(remoteTags);

    // --- NotebookTags (composite id) ---
    const remoteNT: NotebookTagRow[] = payload.notebookTags.map((nt) => ({ ...nt, ownerKey }));
    const remoteNTKeys = new Set(remoteNT.map((nt) => `${nt.notebookId}:${nt.tagId}`));
    const localNT = await localDb.notebookTags.where("ownerKey").equals(ownerKey).toArray();
    for (const nt of localNT) {
      if (!remoteNTKeys.has(`${nt.notebookId}:${nt.tagId}`)) {
        await localDb.notebookTags.delete([nt.notebookId, nt.tagId]);
      }
    }
    await localDb.notebookTags.bulkPut(remoteNT);
  }

  private async reconcileTable<T extends { id: string; updatedAt?: string }>(
    ownerKey: string,
    tableName: string,
    table: Table<T, string>,
    remoteRows: Array<Omit<T, "ownerKey">>,
    pendingKeys: Set<string>
  ): Promise<void> {
    const remote = new Map(remoteRows.map((r) => [r.id, r]));
    const local = await table.where("ownerKey").equals(ownerKey).toArray();
    const localById = new Map(local.map((l) => [l.id, l]));

    for (const l of local) {
      if (remote.has(l.id)) continue;
      if (pendingKeys.has(`${tableName}:${l.id}`)) continue;
      await table.delete(l.id);
    }
    for (const r of remote.values()) {
      const l = localById.get(r.id);
      if (l && l.updatedAt && r.updatedAt) {
        if (new Date(l.updatedAt).getTime() >= new Date(r.updatedAt).getTime()) continue;
      }
      await table.put({ ...r, ownerKey } as unknown as T);
    }
  }
}

export const syncEngine = new SyncEngine();
