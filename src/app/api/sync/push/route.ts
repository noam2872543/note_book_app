import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api/response";
import { getSessionUserId } from "@/lib/auth";
import {
  syncPushSchema,
  firstZodError,
  folderRowSchema,
  notebookRowSchema,
  pageRowSchema,
  strokeRowSchema,
  elementRowSchema,
  tagRowSchema,
  notebookTagRowSchema,
} from "@/lib/validation";

export const runtime = "nodejs";

interface AppliedResult {
  applied: number;
  skipped: number;
  serverTime: string;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = await getSessionUserId();
    if (!userId) return fail("לא מחובר", 401);

    const parsed = syncPushSchema.safeParse(await req.json());
    if (!parsed.success) return fail(firstZodError(parsed.error as z.ZodError));
    const changes = parsed.data.changes;

    // Pre-fetch ownership sets for validation.
    const [ownedFolders, ownedNotebooks, ownedPages, ownedTags] = await Promise.all([
      db.folder.findMany({ where: { userId }, select: { id: true } }),
      db.notebook.findMany({ where: { userId }, select: { id: true } }),
      db.page.findMany({ where: { notebook: { userId } }, select: { id: true } }),
      db.tag.findMany({ where: { userId }, select: { id: true } }),
    ]);
    const folderIds = new Set(ownedFolders.map((f) => f.id));
    const notebookIds = new Set(ownedNotebooks.map((n) => n.id));
    const pageIds = new Set(ownedPages.map((p) => p.id));
    const tagIds = new Set(ownedTags.map((t) => t.id));

    let applied = 0;
    let skipped = 0;

    for (const change of changes) {
      try {
        if (change.op === "delete") {
          switch (change.table) {
            case "folders":
              if (folderIds.has(change.recordId)) {
                await db.folder.deleteMany({ where: { id: change.recordId, userId } });
                folderIds.delete(change.recordId);
                applied += 1;
              } else skipped += 1;
              break;
            case "notebooks":
              if (notebookIds.has(change.recordId)) {
                await db.notebook.deleteMany({ where: { id: change.recordId, userId } });
                notebookIds.delete(change.recordId);
                applied += 1;
              } else skipped += 1;
              break;
            case "pages":
              if (pageIds.has(change.recordId)) {
                await db.page.deleteMany({
                  where: { id: change.recordId, notebook: { userId } },
                });
                pageIds.delete(change.recordId);
                applied += 1;
              } else skipped += 1;
              break;
            case "strokes":
              await db.stroke.deleteMany({
                where: { id: change.recordId, page: { notebook: { userId } } },
              });
              applied += 1;
              break;
            case "elements":
              await db.element.deleteMany({
                where: { id: change.recordId, page: { notebook: { userId } } },
              });
              applied += 1;
              break;
            case "tags":
              if (tagIds.has(change.recordId)) {
                await db.tag.deleteMany({ where: { id: change.recordId, userId } });
                tagIds.delete(change.recordId);
                applied += 1;
              } else skipped += 1;
              break;
            case "notebookTags": {
              const [notebookId, tagId] = change.recordId.split(":");
              if (notebookId && tagId && notebookIds.has(notebookId) && tagIds.has(tagId)) {
                await db.notebookTag.deleteMany({
                  where: { notebookId, tagId, notebook: { userId } },
                });
                applied += 1;
              } else skipped += 1;
              break;
            }
            default:
              skipped += 1;
          }
          continue;
        }

        // upsert
        switch (change.table) {
          case "folders": {
            const row = folderRowSchema.safeParse(change.row);
            if (!row.success) {
              skipped += 1;
              break;
            }
            if (row.data.parentId && !folderIds.has(row.data.parentId)) {
              row.data.parentId = null;
            }
            const existing = await db.folder.findUnique({ where: { id: row.data.id } });
            if (existing && existing.userId !== userId) {
              skipped += 1;
              break;
            }
            if (
              existing &&
              new Date(existing.updatedAt).getTime() >= new Date(row.data.updatedAt).getTime()
            ) {
              skipped += 1;
              break;
            }
            const data = {
              id: row.data.id,
              userId,
              parentId: row.data.parentId,
              name: row.data.name,
              color: row.data.color,
              icon: row.data.icon,
              sortOrder: row.data.sortOrder,
              createdAt: new Date(row.data.createdAt),
              updatedAt: new Date(row.data.updatedAt),
            };
            await db.folder.upsert({
              where: { id: row.data.id },
              create: data,
              update: { ...data, id: undefined as unknown as string },
            });
            folderIds.add(row.data.id);
            applied += 1;
            break;
          }
          case "notebooks": {
            const row = notebookRowSchema.safeParse(change.row);
            if (!row.success) {
              skipped += 1;
              break;
            }
            if (row.data.folderId && !folderIds.has(row.data.folderId)) {
              row.data.folderId = null;
            }
            const existing = await db.notebook.findUnique({ where: { id: row.data.id } });
            if (existing && existing.userId !== userId) {
              skipped += 1;
              break;
            }
            if (
              existing &&
              new Date(existing.updatedAt).getTime() >= new Date(row.data.updatedAt).getTime()
            ) {
              skipped += 1;
              break;
            }
            const data = {
              userId,
              folderId: row.data.folderId,
              title: row.data.title,
              coverConfigJson: row.data.coverConfigJson,
              defaultPaperType: row.data.defaultPaperType,
              defaultPaperTint: row.data.defaultPaperTint,
              direction: row.data.direction,
              pageSize: row.data.pageSize,
              pageWidth: row.data.pageWidth,
              pageHeight: row.data.pageHeight,
              isFavorite: row.data.isFavorite,
              isTrashed: row.data.isTrashed,
              trashedAt: row.data.trashedAt ? new Date(row.data.trashedAt) : null,
              createdAt: new Date(row.data.createdAt),
              updatedAt: new Date(row.data.updatedAt),
            };
            await db.notebook.upsert({
              where: { id: row.data.id },
              create: { ...data, id: row.data.id },
              update: { ...data, id: undefined as unknown as string },
            });
            notebookIds.add(row.data.id);
            applied += 1;
            break;
          }
          case "pages": {
            const row = pageRowSchema.safeParse(change.row);
            if (!row.success || !notebookIds.has(row.data.notebookId)) {
              skipped += 1;
              break;
            }
            const existing = await db.page.findUnique({ where: { id: row.data.id } });
            if (existing && !notebookIds.has(existing.notebookId)) {
              skipped += 1;
              break;
            }
            if (
              existing &&
              new Date(existing.updatedAt).getTime() >= new Date(row.data.updatedAt).getTime()
            ) {
              skipped += 1;
              break;
            }
            const data = {
              notebookId: row.data.notebookId,
              pageIndex: row.data.pageIndex,
              width: row.data.width,
              height: row.data.height,
              paperType: row.data.paperType,
              paperTint: row.data.paperTint,
              backgroundAssetId: row.data.backgroundAssetId,
              backgroundDataUrl: row.data.backgroundDataUrl,
              pdfPageNumber: row.data.pdfPageNumber,
              isBookmarked: row.data.isBookmarked,
              thumbnailDataUrl: row.data.thumbnailDataUrl,
              createdAt: new Date(row.data.createdAt),
              updatedAt: new Date(row.data.updatedAt),
            };
            await db.page.upsert({
              where: { id: row.data.id },
              create: { ...data, id: row.data.id },
              update: { ...data, id: undefined as unknown as string },
            });
            pageIds.add(row.data.id);
            applied += 1;
            break;
          }
          case "strokes": {
            const row = strokeRowSchema.safeParse(change.row);
            if (!row.success || !pageIds.has(row.data.pageId)) {
              skipped += 1;
              break;
            }
            const existing = await db.stroke.findUnique({ where: { id: row.data.id } });
            if (existing && !pageIds.has(existing.pageId)) {
              skipped += 1;
              break;
            }
            if (
              existing &&
              new Date(existing.updatedAt).getTime() >= new Date(row.data.updatedAt).getTime()
            ) {
              skipped += 1;
              break;
            }
            const data = {
              pageId: row.data.pageId,
              toolType: row.data.toolType,
              color: row.data.color,
              width: row.data.width,
              opacity: row.data.opacity,
              blendMode: row.data.blendMode,
              pointsJson: row.data.pointsJson,
              bboxJson: row.data.bboxJson,
              shapeJson: row.data.shapeJson,
              zIndex: row.data.zIndex,
              createdAt: new Date(row.data.createdAt),
              updatedAt: new Date(row.data.updatedAt),
            };
            await db.stroke.upsert({
              where: { id: row.data.id },
              create: { ...data, id: row.data.id },
              update: { ...data, id: undefined as unknown as string },
            });
            applied += 1;
            break;
          }
          case "elements": {
            const row = elementRowSchema.safeParse(change.row);
            if (!row.success || !pageIds.has(row.data.pageId)) {
              skipped += 1;
              break;
            }
            const existing = await db.element.findUnique({ where: { id: row.data.id } });
            if (existing && !pageIds.has(existing.pageId)) {
              skipped += 1;
              break;
            }
            if (
              existing &&
              new Date(existing.updatedAt).getTime() >= new Date(row.data.updatedAt).getTime()
            ) {
              skipped += 1;
              break;
            }
            const data = {
              pageId: row.data.pageId,
              type: row.data.type,
              x: row.data.x,
              y: row.data.y,
              width: row.data.width,
              height: row.data.height,
              rotation: row.data.rotation,
              contentJson: row.data.contentJson,
              plainTextIndex: row.data.plainTextIndex,
              zIndex: row.data.zIndex,
              createdAt: new Date(row.data.createdAt),
              updatedAt: new Date(row.data.updatedAt),
            };
            await db.element.upsert({
              where: { id: row.data.id },
              create: { ...data, id: row.data.id },
              update: { ...data, id: undefined as unknown as string },
            });
            applied += 1;
            break;
          }
          case "tags": {
            const row = tagRowSchema.safeParse(change.row);
            if (!row.success) {
              skipped += 1;
              break;
            }
            const data = {
              userId,
              name: row.data.name,
              color: row.data.color,
            };
            await db.tag.upsert({
              where: { id: row.data.id },
              create: { ...data, id: row.data.id },
              update: data,
            });
            tagIds.add(row.data.id);
            applied += 1;
            break;
          }
          case "notebookTags": {
            const row = notebookTagRowSchema.safeParse(change.row);
            if (!row.success || !notebookIds.has(row.data.notebookId) || !tagIds.has(row.data.tagId)) {
              skipped += 1;
              break;
            }
            await db.notebookTag.upsert({
              where: { notebookId_tagId: { notebookId: row.data.notebookId, tagId: row.data.tagId } },
              create: row.data,
              update: {},
            });
            applied += 1;
            break;
          }
          default:
            skipped += 1;
        }
      } catch (changeErr) {
        console.error("sync change error:", changeErr);
        skipped += 1;
      }
    }

    const result: AppliedResult = {
      applied,
      skipped,
      serverTime: new Date().toISOString(),
    };
    return ok(result);
  } catch (err) {
    console.error("sync push error:", err);
    return fail("הסנכרון נכשל", 500);
  }
}
