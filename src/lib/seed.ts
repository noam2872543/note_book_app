import { localDb, setMeta, getMeta } from "@/db/localDb";
import {
  computeBBox,
  plainTextOfContent,
  type ElementRow,
  type FolderRow,
  type NotebookRow,
  type NotebookTagRow,
  type PageRow,
  type StrokeRow,
  type TagRow,
} from "@/db/rows";
import type { ElementData, StrokeData } from "@/engine/types";

// ============================================================================
// Demo content — two rich, ready-to-use notebooks created once per owner
// (guest or a brand-new registered account).
// ============================================================================

function uid(): string {
  return crypto.randomUUID();
}

let t0 = Date.now() - 1000 * 60 * 42; // "edited 42 minutes ago"
function tick(): string {
  t0 += 37;
  return new Date(t0).toISOString();
}

function makeStroke(
  pageId: string,
  toolType: StrokeData["toolType"],
  color: string,
  width: number,
  points: number[][],
  extra: Partial<StrokeData> = {}
): StrokeRow {
  const stroke: StrokeData = {
    id: uid(),
    pageId,
    toolType,
    color,
    width,
    opacity: extra.opacity ?? 1,
    blendMode: extra.blendMode ?? "source-over",
    points,
    bbox: computeBBox(points, width / 2 + 2),
    shape: extra.shape ?? null,
    zIndex: extra.zIndex ?? 0,
    createdAt: tick(),
    updatedAt: tick(),
  };
  return {
    id: stroke.id,
    ownerKey: "",
    pageId: stroke.pageId,
    toolType: stroke.toolType,
    color: stroke.color,
    width: stroke.width,
    opacity: stroke.opacity,
    blendMode: stroke.blendMode,
    pointsJson: JSON.stringify(stroke.points),
    bboxJson: JSON.stringify(stroke.bbox),
    shapeJson: stroke.shape ? JSON.stringify(stroke.shape) : null,
    zIndex: stroke.zIndex,
    createdAt: stroke.createdAt,
    updatedAt: stroke.updatedAt,
  };
}

function circlePoints(cx: number, cy: number, r: number, n = 72): number[][] {
  const pts: number[][] = [];
  for (let i = 0; i <= n; i += 1) {
    const angle = (i / n) * Math.PI * 2;
    pts.push([cx + r * Math.cos(angle), cy + r * Math.sin(angle), 0.5]);
  }
  return pts;
}

function ellipsePoints(cx: number, cy: number, rx: number, ry: number, n = 72): number[][] {
  const pts: number[][] = [];
  for (let i = 0; i <= n; i += 1) {
    const angle = (i / n) * Math.PI * 2;
    pts.push([cx + rx * Math.cos(angle), cy + ry * Math.sin(angle), 0.5]);
  }
  return pts;
}

function wavePoints(x0: number, y0: number, length: number, amplitude: number, n = 60): number[][] {
  const pts: number[][] = [];
  for (let i = 0; i <= n; i += 1) {
    const t = i / n;
    pts.push([x0 + length * t, y0 + Math.sin(t * Math.PI * 4) * amplitude, 0.45 + 0.2 * Math.sin(t * 3)]);
  }
  return pts;
}

function makeElement(data: ElementData): ElementRow {
  return {
    id: data.id,
    ownerKey: "",
    pageId: data.pageId,
    type: data.type,
    x: data.x,
    y: data.y,
    width: data.width,
    height: data.height,
    rotation: data.rotation,
    contentJson: JSON.stringify(data.content),
    plainTextIndex: data.plainTextIndex || plainTextOfContent(data.content),
    zIndex: data.zIndex,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

function makePage(
  notebookId: string,
  pageIndex: number,
  width: number,
  height: number,
  paperType: string,
  paperTint: string,
  extra: Partial<PageRow> = {}
): PageRow {
  const ts = tick();
  return {
    id: uid(),
    ownerKey: "",
    notebookId,
    pageIndex,
    width,
    height,
    paperType,
    paperTint,
    backgroundAssetId: null,
    backgroundDataUrl: null,
    pdfPageNumber: null,
    isBookmarked: false,
    thumbnailDataUrl: "",
    createdAt: ts,
    updatedAt: ts,
    ...extra,
  };
}

export interface SeedOutcome {
  notebookIds: string[];
  folderId: string | null;
  tagIds: string[];
}

/** Creates the demo library once per owner. Returns the created notebook ids. */
export async function ensureDemoContent(ownerKey: string): Promise<SeedOutcome | null> {
  const metaKey = `seeded:${ownerKey}`;
  if (await getMeta(metaKey)) return null;

  const rows: {
    folders: FolderRow[];
    notebooks: NotebookRow[];
    pages: PageRow[];
    strokes: StrokeRow[];
    elements: ElementRow[];
    tags: TagRow[];
    notebookTags: NotebookTagRow[];
  } = { folders: [], notebooks: [], pages: [], strokes: [], elements: [], tags: [], notebookTags: [] };

  // ---------- Folder + tags ----------
  const folderId = uid();
  rows.folders.push({
    id: folderId,
    ownerKey,
    parentId: null,
    name: "לימודים",
    color: "#1E3A2F",
    icon: "📐",
    sortOrder: 1,
    createdAt: tick(),
    updatedAt: tick(),
  });

  const tagMath = uid();
  const tagPlan = uid();
  rows.tags.push({ id: tagMath, ownerKey, name: "מתמטיקה", color: "#1E3A2F" });
  rows.tags.push({ id: tagPlan, ownerKey, name: "תכנון", color: "#C4843F" });

  // ================= Notebook 1: מתמטיקה ופיזיקה 📐 =================
  const nb1 = uid();
  const created1 = tick();
  rows.notebooks.push({
    id: nb1,
    ownerKey,
    folderId,
    title: "מתמטיקה ופיזיקה 📐",
    coverConfigJson: JSON.stringify({
      color: "#1E3A2F",
      texture: "linen",
      emoji: "📐",
      coverStyle: "hardcover",
      labelStyle: "band",
    }),
    defaultPaperType: "grid",
    defaultPaperTint: "cream",
    direction: "rtl",
    pageSize: "a4p",
    pageWidth: 794,
    pageHeight: 1123,
    isFavorite: true,
    isTrashed: false,
    trashedAt: null,
    createdAt: created1,
    updatedAt: tick(),
  });
  rows.notebookTags.push({ notebookId: nb1, tagId: tagMath, ownerKey });

  const p1 = makePage(nb1, 0, 794, 1123, "grid", "cream");
  const p2 = makePage(nb1, 1, 794, 1123, "grid", "cream");
  const p3 = makePage(nb1, 2, 794, 1123, "ruled", "cream", { isBookmarked: true });
  rows.pages.push(p1, p2, p3);

  // Page 1: title, formula, shapes, highlighter, fountain wave
  rows.elements.push(
    makeElement({
      id: uid(),
      pageId: p1.id,
      type: "text",
      x: 197,
      y: 96,
      width: 400,
      height: 60,
      rotation: 0,
      zIndex: 1,
      createdAt: tick(),
      updatedAt: tick(),
      content: {
        type: "text",
        html: "<div><b>המשוואה הריבועית</b></div>",
        fontSize: 26,
        color: "#1E3A2F",
        align: "start",
      },
      plainTextIndex: "המשוואה הריבועית",
    })
  );
  rows.elements.push(
    makeElement({
      id: uid(),
      pageId: p1.id,
      type: "latex",
      x: 187,
      y: 208,
      width: 420,
      height: 90,
      rotation: 0,
      zIndex: 2,
      createdAt: tick(),
      updatedAt: tick(),
      content: {
        type: "latex",
        latex: "x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}",
        color: "#1B221F",
      },
      plainTextIndex: "x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}",
    })
  );

  // Highlighter band (smart optical blend)
  rows.strokes.push(
    makeStroke(p1.id, "highlighter", "#FFE066", 26, [[217, 150, 0.5], [577, 150, 0.5]], {
      opacity: 0.35,
      blendMode: "multiply",
      zIndex: 3,
    })
  );
  // Perfect circle (shape stroke)
  rows.strokes.push(
    makeStroke(p1.id, "shape", "#1E3A2F", 3, circlePoints(590, 520, 118), {
      shape: { kind: "ellipse", closed: true },
      zIndex: 4,
    })
  );
  // Triangle
  rows.strokes.push(
    makeStroke(
      p1.id,
      "shape",
      "#7C583E",
      3,
      [
        [150, 460, 0.5],
        [290, 620, 0.5],
        [150, 620, 0.5],
        [150, 460, 0.5],
      ],
      { shape: { kind: "triangle", closed: true }, zIndex: 5 }
    )
  );
  // Arrow
  rows.strokes.push(
    makeStroke(p1.id, "shape", "#A24949", 3, [[150, 760, 0.5], [420, 700, 0.5]], {
      shape: { kind: "arrow", closed: false },
      zIndex: 6,
    })
  );
  // Fountain-pen wave sample
  rows.strokes.push(
    makeStroke(p1.id, "fountain", "#1B221F", 3.4, wavePoints(160, 900, 480, 26), { zIndex: 7 })
  );
  // Pencil light line
  rows.strokes.push(
    makeStroke(p1.id, "pencil", "#5E6863", 2.6, wavePoints(160, 1010, 480, 10), { zIndex: 8 })
  );

  // Page 2: exercise checklist text
  rows.elements.push(
    makeElement({
      id: uid(),
      pageId: p2.id,
      type: "text",
      x: 197,
      y: 110,
      width: 400,
      height: 50,
      rotation: 0,
      zIndex: 1,
      createdAt: tick(),
      updatedAt: tick(),
      content: {
        type: "text",
        html: "<div><b>תרגילים להיום</b></div>",
        fontSize: 24,
        color: "#1B221F",
        align: "start",
      },
      plainTextIndex: "תרגילים להיום",
    })
  );
  rows.strokes.push(
    makeStroke(
      p2.id,
      "ballpoint",
      "#1E3A2F",
      2.6,
      [
        [250, 210, 0.5],
        [280, 260, 0.62],
        [330, 220, 0.55],
        [370, 268, 0.6],
        [420, 230, 0.52],
      ],
      { zIndex: 1 }
    )
  );
  rows.strokes.push(
    makeStroke(p1.id, "shape", "#C4843F", 2.2, ellipsePoints(600, 900, 60, 36), {
      shape: { kind: "ellipse", closed: true },
      zIndex: 9,
    })
  );

  // ================= Notebook 2: רעיונות ותכנון יומי 🌿 =================
  const nb2 = uid();
  const created2 = tick();
  rows.notebooks.push({
    id: nb2,
    ownerKey,
    folderId: null,
    title: "רעיונות ותכנון יומי 🌿",
    coverConfigJson: JSON.stringify({
      color: "#7C583E",
      texture: "leather",
      emoji: "🌿",
      coverStyle: "stitched",
      labelStyle: "sticker",
    }),
    defaultPaperType: "dotted",
    defaultPaperTint: "cream",
    direction: "rtl",
    pageSize: "a4p",
    pageWidth: 794,
    pageHeight: 1123,
    isFavorite: false,
    isTrashed: false,
    trashedAt: null,
    createdAt: created2,
    updatedAt: tick(),
  });
  rows.notebookTags.push({ notebookId: nb2, tagId: tagPlan, ownerKey });

  const q1 = makePage(nb2, 0, 794, 1123, "dotted", "cream");
  const q2 = makePage(nb2, 1, 794, 1123, "planner", "cream");
  const q3 = makePage(nb2, 2, 794, 1123, "dotted", "sepia");
  rows.pages.push(q1, q2, q3);

  // Page 1: interactive checklist + sticky note
  rows.elements.push(
    makeElement({
      id: uid(),
      pageId: q1.id,
      type: "text",
      x: 187,
      y: 130,
      width: 420,
      height: 190,
      rotation: 0,
      zIndex: 1,
      createdAt: tick(),
      updatedAt: tick(),
      content: {
        type: "text",
        html: '<div><b>מטלות להיום</b></div><ul><li><span class="mv-check" data-checked="1" contenteditable="false"></span>כתיבה של 10 דקות בבוקר</li><li><span class="mv-check" data-checked="0" contenteditable="false"></span>סיכום שיעור מתמטיקה</li><li><span class="mv-check" data-checked="0" contenteditable="false"></span>30 דקות הליכה בחוץ</li></ul>',
        fontSize: 18,
        color: "#1B221F",
        align: "start",
      },
      plainTextIndex:
        "מטלות להיום כתיבה של 10 דקות בבוקר סיכום שיעור מתמטיקה 30 דקות הליכה בחוץ",
    })
  );
  rows.elements.push(
    makeElement({
      id: uid(),
      pageId: q1.id,
      type: "sticky",
      x: 470,
      y: 420,
      width: 220,
      height: 210,
      rotation: -2.5,
      zIndex: 2,
      createdAt: tick(),
      updatedAt: tick(),
      content: {
        type: "sticky",
        text: "💡 רעיון: לתעד כל ערב שלושה דברים טובים שקרו היום",
        color: "mint",
      },
      plainTextIndex: "רעיון: לתעד כל ערב שלושה דברים טובים שקרו היום",
    })
  );
  rows.strokes.push(
    makeStroke(q1.id, "highlighter", "#A8E6A3", 24, [[160, 96, 0.5], [420, 96, 0.5]], {
      opacity: 0.35,
      blendMode: "multiply",
      zIndex: 3,
    })
  );
  rows.strokes.push(
    makeStroke(
      q1.id,
      "ballpoint",
      "#1B221F",
      2.4,
      [
        [180, 720, 0.5],
        [230, 780, 0.55],
        [300, 740, 0.5],
        [360, 800, 0.58],
        [430, 760, 0.5],
      ],
      { zIndex: 4 }
    )
  );

  await Promise.all([
    rows.folders.length ? localDb.folders.bulkPut(rows.folders.map((r) => ({ ...r, ownerKey }))) : null,
    localDb.notebooks.bulkPut(rows.notebooks.map((r) => ({ ...r, ownerKey }))),
    localDb.pages.bulkPut(rows.pages.map((r) => ({ ...r, ownerKey }))),
    localDb.strokes.bulkPut(rows.strokes.map((r) => ({ ...r, ownerKey }))),
    localDb.elements.bulkPut(rows.elements.map((r) => ({ ...r, ownerKey }))),
    localDb.tags.bulkPut(rows.tags.map((r) => ({ ...r, ownerKey }))),
    localDb.notebookTags.bulkPut(rows.notebookTags.map((r) => ({ ...r, ownerKey }))),
  ]);

  await setMeta(metaKey, new Date().toISOString());
  return { notebookIds: [nb1, nb2], folderId, tagIds: [tagMath, tagPlan] };
}

/** Pushes an entire local guest library up to a (new) server account. */
export async function migrateGuestDataToUser(userId: string): Promise<number> {
  const guestRows = await Promise.all([
    localDb.folders.where("ownerKey").equals("guest").toArray(),
    localDb.notebooks.where("ownerKey").equals("guest").toArray(),
    localDb.pages.where("ownerKey").equals("guest").toArray(),
    localDb.strokes.where("ownerKey").equals("guest").toArray(),
    localDb.elements.where("ownerKey").equals("guest").toArray(),
    localDb.tags.where("ownerKey").equals("guest").toArray(),
    localDb.notebookTags.where("ownerKey").equals("guest").toArray(),
  ]);
  const [folders, notebooks, pages, strokes, elements, tags, notebookTags] = guestRows;

  const ownedNotebookIds = new Set(notebooks.map((n) => n.id));
  const ownedPageIds = new Set(pages.map((p) => p.id));

  const changes: Array<{ table: string; op: "upsert"; recordId: string; row: unknown }> = [];
  for (const f of folders) {
    const { ownerKey: _ok, ...row } = f;
    changes.push({ table: "folders", op: "upsert", recordId: f.id, row });
  }
  for (const n of notebooks) {
    const { ownerKey: _ok, ...row } = n;
    changes.push({ table: "notebooks", op: "upsert", recordId: n.id, row });
  }
  for (const p of pages) {
    if (!ownedNotebookIds.has(p.notebookId)) continue;
    const { ownerKey: _ok, ...row } = p;
    changes.push({ table: "pages", op: "upsert", recordId: p.id, row });
  }
  for (const s of strokes) {
    if (!ownedPageIds.has(s.pageId)) continue;
    const { ownerKey: _ok, ...row } = s;
    changes.push({ table: "strokes", op: "upsert", recordId: s.id, row });
  }
  for (const e of elements) {
    if (!ownedPageIds.has(e.pageId)) continue;
    const { ownerKey: _ok, ...row } = e;
    changes.push({ table: "elements", op: "upsert", recordId: e.id, row });
  }
  for (const t of tags) {
    const { ownerKey: _ok, ...row } = t;
    changes.push({ table: "tags", op: "upsert", recordId: t.id, row });
  }
  for (const nt of notebookTags) {
    if (!ownedNotebookIds.has(nt.notebookId)) continue;
    changes.push({
      table: "notebookTags",
      op: "upsert",
      recordId: `${nt.notebookId}:${nt.tagId}`,
      row: { notebookId: nt.notebookId, tagId: nt.tagId },
    });
  }

  if (changes.length === 0) return 0;

  // Push in batches of 500
  for (let i = 0; i < changes.length; i += 500) {
    const batch = changes.slice(i, i + 500);
    const { syncApi } = await import("@/services/api");
    await syncApi.push(batch);
  }

  // Copy the guest rows locally under the new owner key.
  await Promise.all([
    localDb.folders.bulkPut(folders.map((r) => ({ ...r, ownerKey: userId }))),
    localDb.notebooks.bulkPut(notebooks.map((r) => ({ ...r, ownerKey: userId }))),
    localDb.pages.bulkPut(pages.map((r) => ({ ...r, ownerKey: userId }))),
    localDb.strokes.bulkPut(strokes.map((r) => ({ ...r, ownerKey: userId }))),
    localDb.elements.bulkPut(elements.map((r) => ({ ...r, ownerKey: userId }))),
    localDb.tags.bulkPut(tags.map((r) => ({ ...r, ownerKey: userId }))),
    localDb.notebookTags.bulkPut(notebookTags.map((r) => ({ ...r, ownerKey: userId }))),
  ]);
  await setMeta(`seeded:${userId}`, new Date().toISOString());
  return changes.length;
}
