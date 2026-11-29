import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api/response";
import { getSessionUserId } from "@/lib/auth";

export const runtime = "nodejs";

/**
 * Pull all of the user's data for local reconciliation.
 * Accepts `since` (ISO timestamp) per the API contract; the response contains
 * every row owned by the user so the client can apply Last-Write-Wins merges
 * and detect remote deletions.
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = await getSessionUserId();
    if (!userId) return fail("לא מחובר", 401);

    const sinceParam = req.nextUrl.searchParams.get("since");

    const [folders, notebooks, pages, strokes, elements, tags, notebookTags] = await Promise.all([
      db.folder.findMany({ where: { userId } }),
      db.notebook.findMany({ where: { userId } }),
      db.page.findMany({
        where: { notebook: { userId } },
        orderBy: { pageIndex: "asc" },
      }),
      db.stroke.findMany({
        where: { page: { notebook: { userId } } },
      }),
      db.element.findMany({
        where: { page: { notebook: { userId } } },
      }),
      db.tag.findMany({ where: { userId } }),
      db.notebookTag.findMany({
        where: { notebook: { userId } },
      }),
    ]);

    return ok({
      since: sinceParam,
      serverTime: new Date().toISOString(),
      folders: folders.map((f) => ({
        id: f.id,
        parentId: f.parentId,
        name: f.name,
        color: f.color,
        icon: f.icon,
        sortOrder: f.sortOrder,
        createdAt: f.createdAt.toISOString(),
        updatedAt: f.updatedAt.toISOString(),
      })),
      notebooks: notebooks.map((n) => ({
        id: n.id,
        folderId: n.folderId,
        title: n.title,
        coverConfigJson: n.coverConfigJson,
        defaultPaperType: n.defaultPaperType,
        defaultPaperTint: n.defaultPaperTint,
        direction: n.direction,
        pageSize: n.pageSize,
        pageWidth: n.pageWidth,
        pageHeight: n.pageHeight,
        isFavorite: n.isFavorite,
        isTrashed: n.isTrashed,
        trashedAt: n.trashedAt ? n.trashedAt.toISOString() : null,
        createdAt: n.createdAt.toISOString(),
        updatedAt: n.updatedAt.toISOString(),
      })),
      pages: pages.map((p) => ({
        id: p.id,
        notebookId: p.notebookId,
        pageIndex: p.pageIndex,
        width: p.width,
        height: p.height,
        paperType: p.paperType,
        paperTint: p.paperTint,
        backgroundAssetId: p.backgroundAssetId,
        backgroundDataUrl: p.backgroundDataUrl,
        pdfPageNumber: p.pdfPageNumber,
        isBookmarked: p.isBookmarked,
        thumbnailDataUrl: p.thumbnailDataUrl,
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
      })),
      strokes: strokes.map((s) => ({
        id: s.id,
        pageId: s.pageId,
        toolType: s.toolType,
        color: s.color,
        width: s.width,
        opacity: s.opacity,
        blendMode: s.blendMode,
        pointsJson: s.pointsJson,
        bboxJson: s.bboxJson,
        shapeJson: s.shapeJson,
        zIndex: s.zIndex,
        createdAt: s.createdAt.toISOString(),
        updatedAt: s.updatedAt.toISOString(),
      })),
      elements: elements.map((e) => ({
        id: e.id,
        pageId: e.pageId,
        type: e.type,
        x: e.x,
        y: e.y,
        width: e.width,
        height: e.height,
        rotation: e.rotation,
        contentJson: e.contentJson,
        plainTextIndex: e.plainTextIndex,
        zIndex: e.zIndex,
        createdAt: e.createdAt.toISOString(),
        updatedAt: e.updatedAt.toISOString(),
      })),
      tags: tags.map((t) => ({ id: t.id, name: t.name, color: t.color })),
      notebookTags: notebookTags.map((nt) => ({
        notebookId: nt.notebookId,
        tagId: nt.tagId,
      })),
    });
  } catch (err) {
    console.error("sync pull error:", err);
    return fail("משיכת הנתונים נכשלה", 500);
  }
}
