import { z } from "zod";

// ============================================================================
// Zod validation — shared by all API routes.
// Written against Zod v4-safe primitives only (no deprecated string formats).
// ============================================================================

const isoString = z.string().refine((v) => !Number.isNaN(Date.parse(v)), "תאריך לא תקין");
const optionalIso = isoString.nullable().optional();
const hexColor = z.string().regex(/^#[0-9a-fA-F]{3,8}$/, "צבע לא תקין");

export const registerSchema = z.object({
  email: z
    .string()
    .min(3)
    .max(255)
    .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "כתובת אימייל לא תקינה"),
  password: z.string().min(6, "הסיסמה חייבת להכיל לפחות 6 תווים").max(100),
  displayName: z.string().min(1, "נדרש שם").max(60),
});

export const loginSchema = z.object({
  email: z.string().min(3).max(255),
  password: z.string().min(1, "נדרשת סיסמה").max(100),
});

// ---------- Row schemas (sync push payload rows, no ownerKey) ----------

export const folderRowSchema = z.object({
  id: z.string().min(1).max(64),
  parentId: z.string().nullable(),
  name: z.string().min(1).max(120),
  color: hexColor,
  icon: z.string().max(16),
  sortOrder: z.number().int(),
  createdAt: isoString,
  updatedAt: isoString,
});

export const notebookRowSchema = z.object({
  id: z.string().min(1).max(64),
  folderId: z.string().nullable(),
  title: z.string().min(1).max(200),
  coverConfigJson: z.string().max(2000),
  defaultPaperType: z.enum(["blank", "ruled", "grid", "dotted", "cornell", "planner", "pdf"]),
  defaultPaperTint: z.enum(["white", "cream", "sepia", "midnight"]),
  direction: z.enum(["rtl", "ltr"]),
  pageSize: z.enum(["a4p", "a4l", "a5", "custom"]),
  pageWidth: z.number().int().min(200).max(4000),
  pageHeight: z.number().int().min(200).max(4000),
  isFavorite: z.boolean(),
  isTrashed: z.boolean(),
  trashedAt: optionalIso,
  createdAt: isoString,
  updatedAt: isoString,
});

export const pageRowSchema = z.object({
  id: z.string().min(1).max(64),
  notebookId: z.string().min(1).max(64),
  pageIndex: z.number().int().min(0),
  width: z.number().int().min(200).max(4000),
  height: z.number().int().min(200).max(4000),
  paperType: z.enum(["blank", "ruled", "grid", "dotted", "cornell", "planner", "pdf"]),
  paperTint: z.enum(["white", "cream", "sepia", "midnight"]),
  backgroundAssetId: z.string().nullable(),
  backgroundDataUrl: z.string().nullable(),
  pdfPageNumber: z.number().int().nullable(),
  isBookmarked: z.boolean(),
  thumbnailDataUrl: z.string().max(600_000),
  createdAt: isoString,
  updatedAt: isoString,
});

export const strokeRowSchema = z.object({
  id: z.string().min(1).max(64),
  pageId: z.string().min(1).max(64),
  toolType: z.enum(["ballpoint", "fountain", "pencil", "highlighter", "shape"]),
  color: z.string().max(32),
  width: z.number().min(0.1).max(80),
  opacity: z.number().min(0.05).max(1),
  blendMode: z.enum(["source-over", "multiply", "screen"]),
  pointsJson: z.string().min(2).max(400_000),
  bboxJson: z.string().min(2).max(500),
  shapeJson: z.string().nullable(),
  zIndex: z.number().int(),
  createdAt: isoString,
  updatedAt: isoString,
});

export const elementRowSchema = z.object({
  id: z.string().min(1).max(64),
  pageId: z.string().min(1).max(64),
  type: z.enum(["text", "image", "sticky", "latex"]),
  x: z.number(),
  y: z.number(),
  width: z.number().min(1).max(8000),
  height: z.number().min(1).max(8000),
  rotation: z.number(),
  contentJson: z.string().min(2).max(2_000_000),
  plainTextIndex: z.string().max(100_000),
  zIndex: z.number().int(),
  createdAt: isoString,
  updatedAt: isoString,
});

export const tagRowSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(60),
  color: hexColor,
});

export const notebookTagRowSchema = z.object({
  notebookId: z.string().min(1).max(64),
  tagId: z.string().min(1).max(64),
});

// ---------- Sync ----------

export const syncChangeSchema = z.object({
  table: z.enum([
    "folders",
    "notebooks",
    "pages",
    "strokes",
    "elements",
    "tags",
    "notebookTags",
  ]),
  op: z.enum(["upsert", "delete"]),
  recordId: z.string().min(1).max(140),
  row: z.unknown().optional(),
});

export const syncPushSchema = z.object({
  changes: z.array(syncChangeSchema).max(1000),
});

// ---------- CRUD ----------

export const folderCreateSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  name: z.string().min(1).max(120),
  color: hexColor.optional(),
  icon: z.string().max(16).optional(),
  parentId: z.string().nullable().optional(),
  sortOrder: z.number().int().optional(),
});

export const folderPatchSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  color: hexColor.optional(),
  icon: z.string().max(16).optional(),
  parentId: z.string().nullable().optional(),
  sortOrder: z.number().int().optional(),
});

export const notebookCreateSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  title: z.string().min(1).max(200),
  coverConfigJson: z.string().max(2000).optional(),
  defaultPaperType: notebookRowSchema.shape.defaultPaperType.optional(),
  defaultPaperTint: notebookRowSchema.shape.defaultPaperTint.optional(),
  direction: notebookRowSchema.shape.direction.optional(),
  pageSize: notebookRowSchema.shape.pageSize.optional(),
  pageWidth: z.number().int().min(200).max(4000).optional(),
  pageHeight: z.number().int().min(200).max(4000).optional(),
  folderId: z.string().nullable().optional(),
});

export const notebookPatchSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  coverConfigJson: z.string().max(2000).optional(),
  folderId: z.string().nullable().optional(),
  isFavorite: z.boolean().optional(),
  isTrashed: z.boolean().optional(),
  defaultPaperType: notebookRowSchema.shape.defaultPaperType.optional(),
  defaultPaperTint: notebookRowSchema.shape.defaultPaperTint.optional(),
  direction: notebookRowSchema.shape.direction.optional(),
  pageSize: notebookRowSchema.shape.pageSize.optional(),
  pageWidth: z.number().int().min(200).max(4000).optional(),
  pageHeight: z.number().int().min(200).max(4000).optional(),
  updatedAt: optionalIso,
});

export const pageCreateSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  width: z.number().int().min(200).max(4000).optional(),
  height: z.number().int().min(200).max(4000).optional(),
  paperType: notebookRowSchema.shape.defaultPaperType.optional(),
  paperTint: notebookRowSchema.shape.defaultPaperTint.optional(),
  backgroundAssetId: z.string().nullable().optional(),
  backgroundDataUrl: z.string().nullable().optional(),
  pdfPageNumber: z.number().int().nullable().optional(),
});

export const pagesBatchCreateSchema = z.object({
  pages: z.array(pageCreateSchema).min(1).max(300),
  atIndex: z.number().int().min(0).optional(),
});

export const pagePatchSchema = z.object({
  paperType: notebookRowSchema.shape.defaultPaperType.optional(),
  paperTint: notebookRowSchema.shape.defaultPaperTint.optional(),
  isBookmarked: z.boolean().optional(),
  thumbnailDataUrl: z.string().max(600_000).optional(),
  backgroundAssetId: z.string().nullable().optional(),
  backgroundDataUrl: z.string().nullable().optional(),
  pdfPageNumber: z.number().int().nullable().optional(),
  updatedAt: optionalIso,
});

export const reorderSchema = z.object({
  pageIds: z.array(z.string().min(1).max(64)).min(1).max(1000),
});

export function firstZodError(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "קלט לא תקין";
  return issue.message || "קלט לא תקין";
}
