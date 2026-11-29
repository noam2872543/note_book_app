// ============================================================================
// MV (Modern Vellum) — shared domain types for the engine, stores, db and API.
// Pure types only — no runtime dependencies.
// ============================================================================

export type ThemeMode = "light" | "dark";

// ---------- Paper ----------
export type PaperType = "blank" | "ruled" | "grid" | "dotted" | "cornell" | "planner" | "pdf";
export type PaperTint = "white" | "cream" | "sepia" | "midnight";
export type Direction = "rtl" | "ltr";
export type PageSizeKind = "a4p" | "a4l" | "a5" | "custom";

// ---------- Tools ----------
export type ToolType =
  | "pen"
  | "highlighter"
  | "eraser"
  | "lasso"
  | "text"
  | "latex"
  | "media"
  | "shapes"
  | "laser"
  | "pan";
export type PenType = "ballpoint" | "fountain" | "pencil";
export type StrokeTool = PenType | "highlighter" | "shape";
export type ShapeKind = "line" | "arrow" | "rect" | "ellipse" | "triangle";
export type BlendMode = "source-over" | "multiply" | "screen";
export type EraserMode = "stroke" | "precision";

// ---------- Covers ----------
export type CoverStyle = "hardcover" | "spiral" | "stitched";
export type CoverTexture = "smooth" | "linen" | "leather" | "dots";
export type LabelStyle = "none" | "band" | "sticker";

export interface CoverConfig {
  color: string;
  texture: CoverTexture;
  emoji: string;
  coverStyle: CoverStyle;
  labelStyle: LabelStyle;
}

// ---------- Geometry ----------
export interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

// ---------- Notebook / Folder / Tag ----------
export interface FolderData {
  id: string;
  parentId: string | null;
  name: string;
  color: string;
  icon: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface NotebookData {
  id: string;
  folderId: string | null;
  title: string;
  cover: CoverConfig;
  defaultPaperType: PaperType;
  defaultPaperTint: PaperTint;
  direction: Direction;
  pageSize: PageSizeKind;
  pageWidth: number;
  pageHeight: number;
  isFavorite: boolean;
  isTrashed: boolean;
  trashedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TagData {
  id: string;
  name: string;
  color: string;
}

// ---------- Pages ----------
export interface PageData {
  id: string;
  notebookId: string;
  pageIndex: number;
  width: number;
  height: number;
  paperType: PaperType;
  paperTint: PaperTint;
  backgroundAssetId: string | null;
  backgroundDataUrl: string | null;
  pdfPageNumber: number | null;
  isBookmarked: boolean;
  thumbnailDataUrl: string;
  createdAt: string;
  updatedAt: string;
}

// ---------- Strokes ----------
export interface StrokeShape {
  kind: ShapeKind;
  closed: boolean;
}

export interface StrokeData {
  id: string;
  pageId: string;
  toolType: StrokeTool;
  color: string;
  width: number;
  opacity: number;
  blendMode: BlendMode;
  /** Compact points array: [x, y, pressure] triplets. */
  points: number[][];
  bbox: BBox;
  shape: StrokeShape | null;
  zIndex: number;
  createdAt: string;
  updatedAt: string;
}

// ---------- Elements (DOM overlay layer) ----------
export type ElementType = "text" | "image" | "sticky" | "latex";

export interface TextContent {
  type: "text";
  html: string;
  fontSize: number;
  color: string;
  align: "start" | "center" | "end";
  /** Beautifier styling (optional — plain text boxes omit these). */
  fontWeight?: number;
  backgroundColor?: string;
  borderColor?: string;
  borderSide?: "start" | "end" | "none";
  padding?: number;
  borderRadius?: number;
}

export interface ImageContent {
  type: "image";
  src: string;
  naturalWidth: number;
  naturalHeight: number;
}

export interface StickyContent {
  type: "sticky";
  text: string;
  color: string;
}

export interface LatexContent {
  type: "latex";
  latex: string;
  color: string;
}

export type ElementContent = TextContent | ImageContent | StickyContent | LatexContent;

export interface ElementData {
  id: string;
  pageId: string;
  type: ElementType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  content: ElementContent;
  plainTextIndex: string;
  zIndex: number;
  createdAt: string;
  updatedAt: string;
}

// ---------- Library / views ----------
export type LibraryViewKind = "grid" | "list";
export type LibraryFilter = "all" | "favorites" | "recent" | "trash";
export type LibrarySort = "updated" | "name" | "created";

export interface NotebookCardInfo {
  notebook: NotebookData;
  pageCount: number;
  tagIds: string[];
}

// ---------- Session ----------
export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
}

export type SyncStatus = "synced" | "syncing" | "local";

// ---------- Unified API envelope ----------
export interface ApiOk<T> {
  ok: true;
  data: T;
}
export interface ApiErr {
  ok: false;
  error: string;
}
export type ApiResponse<T> = ApiOk<T> | ApiErr;
