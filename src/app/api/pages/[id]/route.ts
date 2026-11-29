import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api/response";
import { getSessionUserId } from "@/lib/auth";
import { pagePatchSchema, firstZodError } from "@/lib/validation";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

async function ownedPage(pageId: string, userId: string) {
  return db.page.findFirst({
    where: { id: pageId, notebook: { userId } },
  });
}

export async function PATCH(req: NextRequest, { params }: Params): Promise<NextResponse> {
  try {
    const userId = await getSessionUserId();
    if (!userId) return fail("לא מחובר", 401);
    const { id } = await params;
    const page = await ownedPage(id, userId);
    if (!page) return fail("עמוד לא נמצא", 404);

    const parsed = pagePatchSchema.safeParse(await req.json());
    if (!parsed.success) return fail(firstZodError(parsed.error as z.ZodError));
    const data = parsed.data;
    const updatedAt = data.updatedAt ? new Date(data.updatedAt) : new Date();
    if (updatedAt.getTime() >= new Date(page.updatedAt).getTime()) {
      await db.page.update({
        where: { id },
        data: {
          ...(data.paperType !== undefined ? { paperType: data.paperType } : {}),
          ...(data.paperTint !== undefined ? { paperTint: data.paperTint } : {}),
          ...(data.isBookmarked !== undefined ? { isBookmarked: data.isBookmarked } : {}),
          ...(data.thumbnailDataUrl !== undefined
            ? { thumbnailDataUrl: data.thumbnailDataUrl }
            : {}),
          ...(data.backgroundAssetId !== undefined
            ? { backgroundAssetId: data.backgroundAssetId }
            : {}),
          ...(data.backgroundDataUrl !== undefined
            ? { backgroundDataUrl: data.backgroundDataUrl }
            : {}),
          ...(data.pdfPageNumber !== undefined ? { pdfPageNumber: data.pdfPageNumber } : {}),
          updatedAt,
        },
      });
      await db.notebook.update({
        where: { id: page.notebookId },
        data: { updatedAt },
      });
    }
    return ok({ updated: true });
  } catch (err) {
    console.error("page patch error:", err);
    return fail("עדכון העמוד נכשל", 500);
  }
}

export async function DELETE(_req: NextRequest, { params }: Params): Promise<NextResponse> {
  try {
    const userId = await getSessionUserId();
    if (!userId) return fail("לא מחובר", 401);
    const { id } = await params;
    const page = await ownedPage(id, userId);
    if (!page) return fail("עמוד לא נמצא", 404);

    await db.page.delete({ where: { id } });

    // Normalize remaining indexes.
    const remaining = await db.page.findMany({
      where: { notebookId: page.notebookId },
      orderBy: { pageIndex: "asc" },
      select: { id: true },
    });
    const now = new Date();
    for (let i = 0; i < remaining.length; i += 1) {
      await db.page.update({ where: { id: remaining[i].id }, data: { pageIndex: i } });
    }
    await db.notebook.update({ where: { id: page.notebookId }, data: { updatedAt: now } });
    return ok({ deleted: true });
  } catch (err) {
    console.error("page delete error:", err);
    return fail("מחיקת העמוד נכשלה", 500);
  }
}
