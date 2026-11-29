import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api/response";
import { getSessionUserId } from "@/lib/auth";
import { reorderSchema, firstZodError } from "@/lib/validation";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params): Promise<NextResponse> {
  try {
    const userId = await getSessionUserId();
    if (!userId) return fail("לא מחובר", 401);
    const { id } = await params;
    const notebook = await db.notebook.findFirst({ where: { id, userId } });
    if (!notebook) return fail("מחברת לא נמצאה", 404);

    const parsed = reorderSchema.safeParse(await req.json());
    if (!parsed.success) return fail(firstZodError(parsed.error as z.ZodError));
    const { pageIds } = parsed.data;

    const pages = await db.page.findMany({ where: { notebookId: id } });
    const pageIdSet = new Set(pages.map((p) => p.id));
    for (const pageId of pageIds) {
      if (!pageIdSet.has(pageId)) return fail("רשימת העמודים לא תקינה", 400);
    }

    const now = new Date();
    for (let i = 0; i < pageIds.length; i += 1) {
      await db.page.update({
        where: { id: pageIds[i] },
        data: { pageIndex: i, updatedAt: now },
      });
    }
    await db.notebook.update({ where: { id }, data: { updatedAt: now } });
    return ok({ reordered: true });
  } catch (err) {
    console.error("pages reorder error:", err);
    return fail("סידור העמודים נכשל", 500);
  }
}
