import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { fail } from "@/lib/api/response";
import { getSessionUserId } from "@/lib/auth";
import { readFile } from "fs/promises";
import path from "path";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params): Promise<NextResponse> {
  try {
    const userId = await getSessionUserId();
    if (!userId) return fail("לא מחובר", 401);
    const { id } = await params;

    const asset = await db.asset.findFirst({ where: { id, userId } });
    if (!asset) return fail("הקובץ לא נמצא", 404);

    const filePath = path.join(process.cwd(), "uploads", userId, id);
    let buffer: Buffer;
    try {
      buffer = await readFile(filePath);
    } catch {
      return fail("הקובץ לא נמצא בדיסק", 404);
    }

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": asset.mime,
        "Cache-Control": "private, max-age=31536000, immutable",
      },
    });
  } catch (err) {
    console.error("asset get error:", err);
    return fail("שליפת הקובץ נכשלה", 500);
  }
}
