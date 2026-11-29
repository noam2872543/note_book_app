import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api/response";
import { getSessionUserId } from "@/lib/auth";
import { pagesBatchCreateSchema, firstZodError } from "@/lib/validation";
import { randomUUID } from "crypto";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params): Promise<NextResponse> {
  try {
    const userId = await getSessionUserId();
    if (!userId) return fail("לא מחובר", 401);
    const { id } = await params;
    const notebook = await db.notebook.findFirst({ where: { id, userId } });
    if (!notebook) return fail("מחברת לא נמצאה", 404);

    const parsed = pagesBatchCreateSchema.safeParse(await req.json());
    if (!parsed.success) return fail(firstZodError(parsed.error as z.ZodError));
    const { pages, atIndex } = parsed.data;

    const existingPages = await db.page.findMany({
      where: { notebookId: id },
      orderBy: { pageIndex: "asc" },
      select: { id: true, pageIndex: true },
    });

    const insertAt =
      atIndex !== undefined ? Math.min(Math.max(atIndex, 0), existingPages.length) : existingPages.length;

    // Shift existing pages after the insertion point.
    const toShift = existingPages.filter((p) => p.pageIndex >= insertAt);
    if (toShift.length > 0) {
      await Promise.all(
        toShift.map((p) =>
          db.page.update({
            where: { id: p.id },
            data: { pageIndex: { increment: pages.length }, updatedAt: new Date() },
          })
        )
      );
    }

    const now = new Date();
    const created: Array<{
      id: string;
      notebookId: string;
      pageIndex: number;
      width: number;
      height: number;
      paperType: string;
      paperTint: string;
      backgroundAssetId: string | null;
      backgroundDataUrl: string | null;
      pdfPageNumber: number | null;
      isBookmarked: boolean;
      thumbnailDataUrl: string;
      createdAt: string;
      updatedAt: string;
    }> = [];
    for (let i = 0; i < pages.length; i += 1) {
      const p = pages[i];
      const page = await db.page.create({
        data: {
          id: p.id ?? randomUUID(),
          notebookId: id,
          pageIndex: insertAt + i,
          width: p.width ?? notebook.pageWidth,
          height: p.height ?? notebook.pageHeight,
          paperType: p.paperType ?? notebook.defaultPaperType,
          paperTint: p.paperTint ?? notebook.defaultPaperTint,
          backgroundAssetId: p.backgroundAssetId ?? null,
          backgroundDataUrl: p.backgroundDataUrl ?? null,
          pdfPageNumber: p.pdfPageNumber ?? null,
          createdAt: now,
          updatedAt: now,
        },
      });
      created.push({
        id: page.id,
        notebookId: page.notebookId,
        pageIndex: page.pageIndex,
        width: page.width,
        height: page.height,
        paperType: page.paperType,
        paperTint: page.paperTint,
        backgroundAssetId: page.backgroundAssetId,
        backgroundDataUrl: page.backgroundDataUrl,
        pdfPageNumber: page.pdfPageNumber,
        isBookmarked: page.isBookmarked,
        thumbnailDataUrl: page.thumbnailDataUrl,
        createdAt: page.createdAt.toISOString(),
        updatedAt: page.updatedAt.toISOString(),
      });
    }

    await db.notebook.update({ where: { id }, data: { updatedAt: now } });
    return ok({ pages: created });
  } catch (err) {
    console.error("page create error:", err);
    return fail("הוספת העמוד נכשלה", 500);
  }
}
