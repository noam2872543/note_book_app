import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api/response";
import { getSessionUserId } from "@/lib/auth";

export const runtime = "nodejs";

/** Global search: notebooks by title, folders by name, tags, and text content
 *  written inside text boxes / sticky notes / LaTeX formulas (plainTextIndex). */
export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = await getSessionUserId();
    if (!userId) return fail("לא מחובר", 401);

    const q = (req.nextUrl.searchParams.get("q") || "").trim();
    if (q.length < 2) {
      return ok({ notebooks: [], folders: [], tags: [], content: [] });
    }

    const [notebooks, folders, tags, content] = await Promise.all([
      db.notebook.findMany({
        where: { userId, isTrashed: false, title: { contains: q } },
        select: {
          id: true,
          title: true,
          coverConfigJson: true,
          updatedAt: true,
          _count: { select: { pages: true } },
        },
        take: 20,
      }),
      db.folder.findMany({
        where: { userId, name: { contains: q } },
        select: { id: true, name: true, color: true, icon: true },
        take: 10,
      }),
      db.tag.findMany({
        where: { userId, name: { contains: q } },
        select: { id: true, name: true, color: true },
        take: 10,
      }),
      db.element.findMany({
        where: {
          plainTextIndex: { contains: q },
          page: { notebook: { userId, isTrashed: false } },
        },
        select: {
          id: true,
          type: true,
          plainTextIndex: true,
          pageId: true,
          page: {
            select: {
              pageIndex: true,
              notebookId: true,
              notebook: { select: { title: true } },
            },
          },
        },
        take: 50,
      }),
    ]);

    return ok({
      notebooks: notebooks.map((n) => ({
        id: n.id,
        title: n.title,
        coverConfigJson: n.coverConfigJson,
        pageCount: n._count.pages,
        updatedAt: n.updatedAt.toISOString(),
      })),
      folders,
      tags,
      content: content.map((c) => {
        const text = c.plainTextIndex;
        const idx = text.indexOf(q);
        const start = Math.max(0, idx - 30);
        const snippet =
          (start > 0 ? "…" : "") + text.slice(start, start + 90) + (start + 90 < text.length ? "…" : "");
        return {
          elementId: c.id,
          elementType: c.type,
          notebookId: c.page.notebookId,
          notebookTitle: c.page.notebook.title,
          pageId: c.pageId,
          pageIndex: c.page.pageIndex,
          snippet,
        };
      }),
    });
  } catch (err) {
    console.error("search error:", err);
    return fail("החיפוש נכשל", 500);
  }
}
