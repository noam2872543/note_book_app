import type {
  BBox,
  CoverConfig,
  ElementContent,
  ElementData,
  FolderData,
  NotebookData,
  PageData,
  StrokeData,
  StrokeShape,
} from "@/engine/types";

// ============================================================================
// Wire-format rows — 1:1 with the server (Prisma) records plus `ownerKey`
// for local namespace separation between guest data and server accounts.
// ============================================================================

export type SyncTableName =
  | "folders"
  | "notebooks"
  | "pages"
  | "strokes"
  | "elements"
  | "tags"
  | "notebookTags";

export interface FolderRow {
  id: string;
  ownerKey: string;
  parentId: string | null;
  name: string;
  color: string;
  icon: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface NotebookRow {
  id: string;
  ownerKey: string;
  folderId: string | null;
  title: string;
  coverConfigJson: string;
  defaultPaperType: string;
  defaultPaperTint: string;
  direction: string;
  pageSize: string;
  pageWidth: number;
  pageHeight: number;
  isFavorite: boolean;
  isTrashed: boolean;
  trashedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PageRow {
  id: string;
  ownerKey: string;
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
}

export interface StrokeRow {
  id: string;
  ownerKey: string;
  pageId: string;
  toolType: string;
  color: string;
  width: number;
  opacity: number;
  blendMode: string;
  pointsJson: string;
  bboxJson: string;
  shapeJson: string | null;
  zIndex: number;
  createdAt: string;
  updatedAt: string;
}

export interface ElementRow {
  id: string;
  ownerKey: string;
  pageId: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  contentJson: string;
  plainTextIndex: string;
  zIndex: number;
  createdAt: string;
  updatedAt: string;
}

export interface TagRow {
  id: string;
  ownerKey: string;
  name: string;
  color: string;
}

export interface NotebookTagRow {
  notebookId: string;
  tagId: string;
  ownerKey: string;
}

export interface AssetRow {
  id: string;
  ownerKey: string;
  mime: string;
  dataUrl: string;
}

export interface MetaRow {
  key: string;
  value: string;
}

export interface SyncQueueRow {
  id?: number;
  ownerKey: string;
  table: SyncTableName;
  recordId: string;
  op: "upsert" | "delete";
  payloadJson: string;
  enqueuedAt: number;
}

// ============================================================================
// Converters: rows <-> domain objects
// ============================================================================

export const DEFAULT_COVER: CoverConfig = {
  color: "#1E3A2F",
  texture: "linen",
  emoji: "🌿",
  coverStyle: "hardcover",
  labelStyle: "band",
};

export function nowIso(): string {
  return new Date().toISOString();
}

export function rowToFolder(row: FolderRow): FolderData {
  return {
    id: row.id,
    parentId: row.parentId,
    name: row.name,
    color: row.color,
    icon: row.icon,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function folderToRow(data: FolderData, ownerKey: string): FolderRow {
  return {
    id: data.id,
    ownerKey,
    parentId: data.parentId,
    name: data.name,
    color: data.color,
    icon: data.icon,
    sortOrder: data.sortOrder,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

export function rowToNotebook(row: NotebookRow): NotebookData {
  let cover: CoverConfig = { ...DEFAULT_COVER };
  try {
    const parsed = JSON.parse(row.coverConfigJson) as Partial<CoverConfig>;
    if (parsed && typeof parsed === "object") {
      cover = { ...DEFAULT_COVER, ...parsed } as CoverConfig;
    }
  } catch {
    // keep default cover
  }
  return {
    id: row.id,
    folderId: row.folderId,
    title: row.title,
    cover,
    defaultPaperType: row.defaultPaperType as NotebookData["defaultPaperType"],
    defaultPaperTint: row.defaultPaperTint as NotebookData["defaultPaperTint"],
    direction: row.direction as NotebookData["direction"],
    pageSize: row.pageSize as NotebookData["pageSize"],
    pageWidth: row.pageWidth,
    pageHeight: row.pageHeight,
    isFavorite: row.isFavorite,
    isTrashed: row.isTrashed,
    trashedAt: row.trashedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function notebookToRow(data: NotebookData, ownerKey: string): NotebookRow {
  return {
    id: data.id,
    ownerKey,
    folderId: data.folderId,
    title: data.title,
    coverConfigJson: JSON.stringify(data.cover),
    defaultPaperType: data.defaultPaperType,
    defaultPaperTint: data.defaultPaperTint,
    direction: data.direction,
    pageSize: data.pageSize,
    pageWidth: data.pageWidth,
    pageHeight: data.pageHeight,
    isFavorite: data.isFavorite,
    isTrashed: data.isTrashed,
    trashedAt: data.trashedAt,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

export function rowToPage(row: PageRow): PageData {
  return {
    id: row.id,
    notebookId: row.notebookId,
    pageIndex: row.pageIndex,
    width: row.width,
    height: row.height,
    paperType: row.paperType as PageData["paperType"],
    paperTint: row.paperTint as PageData["paperTint"],
    backgroundAssetId: row.backgroundAssetId,
    backgroundDataUrl: row.backgroundDataUrl,
    pdfPageNumber: row.pdfPageNumber,
    isBookmarked: row.isBookmarked,
    thumbnailDataUrl: row.thumbnailDataUrl,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function pageToRow(data: PageData, ownerKey: string): PageRow {
  return {
    id: data.id,
    ownerKey,
    notebookId: data.notebookId,
    pageIndex: data.pageIndex,
    width: data.width,
    height: data.height,
    paperType: data.paperType,
    paperTint: data.paperTint,
    backgroundAssetId: data.backgroundAssetId,
    backgroundDataUrl: data.backgroundDataUrl,
    pdfPageNumber: data.pdfPageNumber,
    isBookmarked: data.isBookmarked,
    thumbnailDataUrl: data.thumbnailDataUrl,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

export function computeBBox(points: number[][], pad: number): BBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of points) {
    if (pt[0] < minX) minX = pt[0];
    if (pt[1] < minY) minY = pt[1];
    if (pt[0] > maxX) maxX = pt[0];
    if (pt[1] > maxY) maxY = pt[1];
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  }
  return {
    minX: minX - pad,
    minY: minY - pad,
    maxX: maxX + pad,
    maxY: maxY + pad,
  };
}

export function rowToStroke(row: StrokeRow): StrokeData {
  let points: number[][] = [];
  try {
    points = JSON.parse(row.pointsJson) as number[][];
  } catch {
    points = [];
  }
  let bbox: BBox = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  try {
    bbox = JSON.parse(row.bboxJson) as BBox;
  } catch {
    bbox = computeBBox(points, row.width / 2 + 2);
  }
  let shape: StrokeShape | null = null;
  if (row.shapeJson) {
    try {
      shape = JSON.parse(row.shapeJson) as StrokeShape;
    } catch {
      shape = null;
    }
  }
  return {
    id: row.id,
    pageId: row.pageId,
    toolType: row.toolType as StrokeData["toolType"],
    color: row.color,
    width: row.width,
    opacity: row.opacity,
    blendMode: row.blendMode as StrokeData["blendMode"],
    points,
    bbox,
    shape,
    zIndex: row.zIndex,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function strokeToRow(data: StrokeData, ownerKey: string): StrokeRow {
  return {
    id: data.id,
    ownerKey,
    pageId: data.pageId,
    toolType: data.toolType,
    color: data.color,
    width: data.width,
    opacity: data.opacity,
    blendMode: data.blendMode,
    pointsJson: JSON.stringify(data.points),
    bboxJson: JSON.stringify(data.bbox),
    shapeJson: data.shape ? JSON.stringify(data.shape) : null,
    zIndex: data.zIndex,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

export function plainTextOfContent(content: ElementContent): string {
  switch (content.type) {
    case "text": {
      const stripped = content.html
        .replace(/<br\s*\/?>/gi, " ")
        .replace(/<\/(p|div|li|h[1-6])>/gi, " ")
        .replace(/<[^>]*>/g, "");
      const decoded = stripped
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'");
      return decoded.replace(/\s+/g, " ").trim();
    }
    case "sticky":
      return content.text.replace(/\s+/g, " ").trim();
    case "latex":
      return content.latex.replace(/\s+/g, " ").trim();
    case "image":
      return "";
    default:
      return "";
  }
}

export function elementToRow(data: ElementData, ownerKey: string): ElementRow {
  return {
    id: data.id,
    ownerKey,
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

export function rowToElement(row: ElementRow): ElementData {
  let content: ElementContent = { type: "text", html: "", fontSize: 16, color: "#1B221F", align: "start" };
  try {
    const parsed = JSON.parse(row.contentJson) as ElementContent;
    if (parsed && typeof parsed === "object" && parsed.type) {
      content = parsed;
    }
  } catch {
    // keep fallback content
  }
  return {
    id: row.id,
    pageId: row.pageId,
    type: row.type as ElementData["type"],
    x: row.x,
    y: row.y,
    width: row.width,
    height: row.height,
    rotation: row.rotation,
    content,
    plainTextIndex: row.plainTextIndex,
    zIndex: row.zIndex,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
