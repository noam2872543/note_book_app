import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api/response";
import { getSessionUserId } from "@/lib/auth";
import { notebookPatchSchema, firstZodError } from "@/lib/validation";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params): Promise<NextResponse> {
  try {
    const userId = await getSessionUserId();
    if (!userId) return fail("לא מחובר", 401);
    const { id } = await params;
    const notebook = await db.notebook.findFirst({
      where: { id, userId },
      include: {
        pages: { orderBy: { pageIndex: "asc" } },
        tags: { select: { tagId: true } },
      },
    });
    if (!notebook) return fail("מחברת לא נמצאה", 404);
    return ok({
      notebook: {
        id: notebook.id,
        folderId: notebook.folderId,
        title: notebook.title,
        coverConfigJson: notebook.coverConfigJson,
        defaultPaperType: notebook.defaultPaperType,
        defaultPaperTint: notebook.defaultPaperTint,
        direction: notebook.direction,
        pageSize: notebook.pageSize,
        pageWidth: notebook.pageWidth,
        pageHeight: notebook.pageHeight,
        isFavorite: notebook.isFavorite,
        isTrashed: notebook.isTrashed,
        trashedAt: notebook.trashedAt ? notebook.trashedAt.toISOString() : null,
        createdAt: notebook.createdAt.toISOString(),
        updatedAt: notebook.updatedAt.toISOString(),
        tagIds: notebook.tags.map((t) => t.tagId),
        pages: notebook.pages.map((p) => ({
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
      },
    });
  } catch (err) {
    console.error("notebook get error:", err);
    return fail("טעינת המחברת נכשלה", 500);
  }
}

export async function PATCH(req: NextRequest, { params }: Params): Promise<NextResponse> {
  try {
    const userId = await getSessionUserId();
    if (!userId) return fail("לא מחובר", 401);
    const { id } = await params;
    const existing = await db.notebook.findFirst({ where: { id, userId } });
    if (!existing) return fail("מחברת לא נמצאה", 404);

    const parsed = notebookPatchSchema.safeParse(await req.json());
    if (!parsed.success) return fail(firstZodError(parsed.error as z.ZodError));
    const data = parsed.data;

    if (data.folderId) {
      const folder = await db.folder.findFirst({ where: { id: data.folderId, userId } });
      if (!folder) return fail("התיקייה לא נמצאה", 404);
    }

    const updatedAt = data.updatedAt ? new Date(data.updatedAt) : new Date();
    if (updatedAt.getTime() >= new Date(existing.updatedAt).getTime()) {
      await db.notebook.update({
        where: { id },
        data: {
          ...(data.title !== undefined ? { title: data.title } : {}),
          ...(data.coverConfigJson !== undefined ? { coverConfigJson: data.coverConfigJson } : {}),
          ...(data.folderId !== undefined ? { folderId: data.folderId } : {}),
          ...(data.isFavorite !== undefined ? { isFavorite: data.isFavorite } : {}),
          ...(data.isTrashed !== undefined ? { isTrashed: data.isTrashed } : {}),
          ...(data.defaultPaperType !== undefined
            ? { defaultPaperType: data.defaultPaperType }
            : {}),
          ...(data.defaultPaperTint !== undefined ? { defaultPaperTint: data.defaultPaperTint } : {}),
          ...(data.direction !== undefined ? { direction: data.direction } : {}),
          ...(data.pageSize !== undefined ? { pageSize: data.pageSize } : {}),
          ...(data.pageWidth !== undefined ? { pageWidth: data.pageWidth } : {}),
          ...(data.pageHeight !== undefined ? { pageHeight: data.pageHeight } : {}),
          updatedAt,
        },
      });
    }

    return ok({ updated: true });
  } catch (err) {
    console.error("notebook patch error:", err);
    return fail("עדכון המחברת נכשל", 500);
  }
}

export async function DELETE(_req: NextRequest, { params }: Params): Promise<NextResponse> {
  try {
    const userId = await getSessionUserId();
    if (!userId) return fail("לא מחובר", 401);
    const { id } = await params;
    const existing = await db.notebook.findFirst({ where: { id, userId } });
    if (!existing) return fail("מחברת לא נמצאה", 404);
    // Cascades to pages, strokes, elements and notebook tags.
    await db.notebook.delete({ where: { id } });
    return ok({ deleted: true });
  } catch (err) {
    console.error("notebook delete error:", err);
    return fail("מחיקת המחברת נכשלה", 500);
  }
}
