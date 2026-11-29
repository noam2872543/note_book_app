import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api/response";
import { getSessionUserId } from "@/lib/auth";
import { folderPatchSchema, firstZodError } from "@/lib/validation";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Params): Promise<NextResponse> {
  try {
    const userId = await getSessionUserId();
    if (!userId) return fail("לא מחובר", 401);
    const { id } = await params;
    const existing = await db.folder.findFirst({ where: { id, userId } });
    if (!existing) return fail("תיקייה לא נמצאה", 404);

    const parsed = folderPatchSchema.safeParse(await req.json());
    if (!parsed.success) return fail(firstZodError(parsed.error as z.ZodError));
    const data = parsed.data;

    if (data.parentId) {
      if (data.parentId === id) return fail("לא ניתן להעביר תיקייה לתוך עצמה", 400);
      const parent = await db.folder.findFirst({ where: { id: data.parentId, userId } });
      if (!parent) return fail("תיקיית הורה לא נמצאה", 404);
    }

    const folder = await db.folder.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.color !== undefined ? { color: data.color } : {}),
        ...(data.icon !== undefined ? { icon: data.icon } : {}),
        ...(data.parentId !== undefined ? { parentId: data.parentId } : {}),
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
        updatedAt: new Date(),
      },
    });
    return ok({
      folder: {
        id: folder.id,
        parentId: folder.parentId,
        name: folder.name,
        color: folder.color,
        icon: folder.icon,
        sortOrder: folder.sortOrder,
        createdAt: folder.createdAt.toISOString(),
        updatedAt: folder.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    console.error("folder patch error:", err);
    return fail("עדכון התיקייה נכשל", 500);
  }
}

export async function DELETE(_req: NextRequest, { params }: Params): Promise<NextResponse> {
  try {
    const userId = await getSessionUserId();
    if (!userId) return fail("לא מחובר", 401);
    const { id } = await params;
    const existing = await db.folder.findFirst({ where: { id, userId } });
    if (!existing) return fail("תיקייה לא נמצאה", 404);

    // Notebooks inside are detached (folderId -> null) via onDelete: SetNull.
    await db.folder.delete({ where: { id } });
    return ok({ deleted: true });
  } catch (err) {
    console.error("folder delete error:", err);
    return fail("מחיקת התיקייה נכשלה", 500);
  }
}
