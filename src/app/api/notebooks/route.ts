import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api/response";
import { getSessionUserId } from "@/lib/auth";
import { notebookCreateSchema, firstZodError } from "@/lib/validation";
import { randomUUID } from "crypto";

export const runtime = "nodejs";

export async function GET(): Promise<NextResponse> {
  try {
    const userId = await getSessionUserId();
    if (!userId) return fail("לא מחובר", 401);
    const notebooks = await db.notebook.findMany({
      where: { userId },
      include: { _count: { select: { pages: true } }, tags: { select: { tagId: true } } },
      orderBy: { updatedAt: "desc" },
    });
    return ok({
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
        pageCount: n._count.pages,
        tagIds: n.tags.map((t) => t.tagId),
      })),
    });
  } catch (err) {
    console.error("notebooks list error:", err);
    return fail("טעינת המחברות נכשלה", 500);
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = await getSessionUserId();
    if (!userId) return fail("לא מחובר", 401);
    const parsed = notebookCreateSchema.safeParse(await req.json());
    if (!parsed.success) return fail(firstZodError(parsed.error as z.ZodError));
    const data = parsed.data;

    if (data.folderId) {
      const folder = await db.folder.findFirst({ where: { id: data.folderId, userId } });
      if (!folder) return fail("התיקייה לא נמצאה", 404);
    }

    const now = new Date();
    const notebook = await db.notebook.create({
      data: {
        id: data.id ?? randomUUID(),
        userId,
        folderId: data.folderId ?? null,
        title: data.title,
        coverConfigJson: data.coverConfigJson ?? "{}",
        defaultPaperType: data.defaultPaperType ?? "ruled",
        defaultPaperTint: data.defaultPaperTint ?? "cream",
        direction: data.direction ?? "rtl",
        pageSize: data.pageSize ?? "a4p",
        pageWidth: data.pageWidth ?? 794,
        pageHeight: data.pageHeight ?? 1123,
        createdAt: now,
        updatedAt: now,
        pages: {
          create: {
            id: randomUUID(),
            pageIndex: 0,
            width: data.pageWidth ?? 794,
            height: data.pageHeight ?? 1123,
            paperType: data.defaultPaperType ?? "ruled",
            paperTint: data.defaultPaperTint ?? "cream",
            createdAt: now,
            updatedAt: now,
          },
        },
      },
    });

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
        trashedAt: null,
        createdAt: notebook.createdAt.toISOString(),
        updatedAt: notebook.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    console.error("notebook create error:", err);
    return fail("יצירת המחברת נכשלה", 500);
  }
}
