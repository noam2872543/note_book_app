import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api/response";
import { getSessionUserId } from "@/lib/auth";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";

export const runtime = "nodejs";

const ALLOWED_MIMES = new Set(["image/webp", "image/png", "image/jpeg", "image/gif"]);
const MAX_SIZE = 8 * 1024 * 1024; // 8MB

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = await getSessionUserId();
    if (!userId) return fail("לא מחובר", 401);

    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return fail("לא נשלח קובץ");
    }
    if (file.size > MAX_SIZE) {
      return fail("הקובץ גדול מדי (מקסימום 8MB)", 413);
    }
    const mime = file.type || "application/octet-stream";
    if (!ALLOWED_MIMES.has(mime)) {
      return fail("פורמט קובץ לא נתמך. ניתן להעלות תמונות בלבד.", 415);
    }

    const assetId = randomUUID();
    const dir = path.join(process.cwd(), "uploads", userId);
    await mkdir(dir, { recursive: true });
    const buffer = Buffer.from(await file.arrayBuffer());
    await writeFile(path.join(dir, assetId), buffer);

    await db.asset.create({
      data: { id: assetId, userId, mime, size: file.size },
    });

    return ok({ id: assetId, url: `/api/assets/${assetId}`, mime, size: file.size });
  } catch (err) {
    console.error("asset upload error:", err);
    return fail("העלאת הקובץ נכשלה", 500);
  }
}
