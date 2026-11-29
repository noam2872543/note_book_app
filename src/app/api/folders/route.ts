import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api/response";
import { getSessionUserId } from "@/lib/auth";
import { folderCreateSchema, firstZodError } from "@/lib/validation";
import { randomUUID } from "crypto";

export const runtime = "nodejs";

export async function GET(): Promise<NextResponse> {
  const userId = await getSessionUserId();
  if (!userId) return fail("לא מחובר", 401);
  const folders = await db.folder.findMany({
    where: { userId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  return ok({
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
  });
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = await getSessionUserId();
    if (!userId) return fail("לא מחובר", 401);
    const parsed = folderCreateSchema.safeParse(await req.json());
    if (!parsed.success) return fail(firstZodError(parsed.error as z.ZodError));

    const data = parsed.data;
    if (data.parentId) {
      const parent = await db.folder.findFirst({
        where: { id: data.parentId, userId },
      });
      if (!parent) return fail("תיקיית הורה לא נמצאה", 404);
      // Depth limit: up to 3 levels
      let depth = 1;
      let cursor = parent.parentId;
      while (cursor && depth < 5) {
        const up: { parentId: string | null } | null = await db.folder.findUnique({
          where: { id: cursor },
          select: { parentId: true },
        });
        if (!up) break;
        depth += 1;
        cursor = up.parentId;
      }
      if (depth >= 3) return fail("מותרות עד 3 רמות תיקיות בלבד", 400);
    }

    const folder = await db.folder.create({
      data: {
        id: data.id ?? randomUUID(),
        userId,
        parentId: data.parentId ?? null,
        name: data.name,
        color: data.color ?? "#7C583E",
        icon: data.icon ?? "📁",
        sortOrder: data.sortOrder ?? Date.now() % 100000,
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
    console.error("folder create error:", err);
    return fail("יצירת התיקייה נכשלה", 500);
  }
}
