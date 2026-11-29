import type {
  CoverTexture,
  CoverStyle,
  LabelStyle,
  PageSizeKind,
  PaperTint,
  PaperType,
  ShapeKind,
} from "@/engine/types";

// ============================================================================
// MV design & product constants
// ============================================================================

export const APP_NAME = "MV";

/** Paper tints — independent of UI light/dark mode. */
export const PAPER_TINTS: Record<
  PaperTint,
  { fill: string; lines: string; defaultInk: string; label: string }
> = {
  white: { fill: "#FFFFFF", lines: "#D8E0E8", defaultInk: "#1B221F", label: "לבן נקי" },
  cream: { fill: "#FAF6EC", lines: "#DFD6C3", defaultInk: "#1B221F", label: "שמנת טבעית" },
  sepia: { fill: "#F2E9D8", lines: "#D5C7AE", defaultInk: "#3A2E20", label: "ספיה רכה" },
  midnight: { fill: "#1B1F1E", lines: "#2D3633", defaultInk: "#F0EDE6", label: "נייר לילה" },
};

export const PAPER_TYPE_OPTIONS: { id: PaperType; label: string }[] = [
  { id: "blank", label: "חלק" },
  { id: "ruled", label: "שורות" },
  { id: "grid", label: "משבצות מתמטיקה" },
  { id: "dotted", label: "נקודות" },
  { id: "cornell", label: "קורנל" },
  { id: "planner", label: "תכנון יומי" },
];

export const PAGE_SIZE_OPTIONS: { id: PageSizeKind; label: string; width: number; height: number }[] = [
  { id: "a4p", label: "A4 אנכי", width: 794, height: 1123 },
  { id: "a4l", label: "A4 אופקי", width: 1123, height: 794 },
  { id: "a5", label: "A5", width: 559, height: 794 },
  { id: "custom", label: "רוחב מותאם", width: 794, height: 1123 },
];

/** Quick ink colors (pen). */
export const INK_COLORS = ["#1B221F", "#1E3A2F", "#A24949", "#C4843F", "#5E6863"];

/** Highlighter colors. */
export const HIGHLIGHTER_COLORS = ["#FFE066", "#A8E6A3", "#FFB3C6", "#FFC48C", "#D0BFFF"];

/** Cover palette — 16 curated colors. */
export const COVER_PALETTE = [
  "#1E3A2F",
  "#284D3E",
  "#4D9476",
  "#3A5A40",
  "#5E6863",
  "#2F3E46",
  "#7C583E",
  "#8B6A4F",
  "#B3835E",
  "#C4843F",
  "#D9A75E",
  "#A24949",
  "#8C3B3B",
  "#6B4E71",
  "#D9C5B2",
  "#F2E9D8",
];

export const COVER_TEXTURES: { id: CoverTexture; label: string }[] = [
  { id: "smooth", label: "חלק" },
  { id: "linen", label: "בד פשתן" },
  { id: "leather", label: "עור מחוספס" },
  { id: "dots", label: "נקודות עדינות" },
];

export const COVER_STYLES: { id: CoverStyle; label: string }[] = [
  { id: "hardcover", label: "כריכה קשה קלאסית" },
  { id: "spiral", label: "ספירלה מתכתית" },
  { id: "stitched", label: "תפורה מינימליסטית" },
];

export const LABEL_STYLES: { id: LabelStyle; label: string }[] = [
  { id: "none", label: "ללא תווית" },
  { id: "band", label: "פס מרכזי" },
  { id: "sticker", label: "מדבקת נייר" },
];

export const EMOJI_CHOICES = [
  "📐", "🌿", "📚", "✏️", "🧪", "🎨", "🎵", "💡", "🧠", "🌱",
  "⭐", "🔥", "☕", "🧭", "🗓️", "🌙", "🏔️", "🌊", "🐾", "🎯",
  "📌", "🔬", "📝", "🍂", "🪴", "🎓", "🏆", "❤️", "🪶", "🧵",
];

export const STICKY_COLORS: { id: string; label: string; bg: string; ink: string }[] = [
  { id: "yellow", label: "צהוב פסטל", bg: "#FFF3B0", ink: "#4A3F1A" },
  { id: "mint", label: "ירוק מנטה", bg: "#C8EFD0", ink: "#1E3A2F" },
  { id: "pink", label: "ורוד רך", bg: "#FFD9E2", ink: "#5C2A38" },
  { id: "sky", label: "תכלת", bg: "#CFE8F5", ink: "#1F3A47" },
];

export const PEN_WIDTHS = [
  { id: "thin", label: "דק", value: 1.6 },
  { id: "medium", label: "בינוני", value: 2.6 },
  { id: "thick", label: "עבה", value: 4.2 },
] as const;

export const SHAPE_TOOLS: { id: ShapeKind; label: string }[] = [
  { id: "line", label: "קו ישר" },
  { id: "arrow", label: "חץ" },
  { id: "rect", label: "מלבן" },
  { id: "ellipse", label: "עיגול / אליפסה" },
  { id: "triangle", label: "משולש" },
];

export const DESK_COLORS = { light: "#E8E3D9", dark: "#0B0F0E" } as const;

export const LATEX_SHORTCUTS: { label: string; insert: string }[] = [
  { label: "שבר", insert: "\\frac{a}{b}" },
  { label: "שורש", insert: "\\sqrt{x}" },
  { label: "חזקה", insert: "x^{2}" },
  { label: "סכום", insert: "\\sum_{i=1}^{n}" },
  { label: "אינטגרל", insert: "\\int_{a}^{b}" },
  { label: "פאי", insert: "\\pi" },
  { label: "אלפא", insert: "\\alpha" },
  { label: "בטא", insert: "\\beta" },
  { label: "ממוצע", insert: "\\bar{x}" },
  { label: "וקטור", insert: "\\vec{v}" },
  { label: "מעלה מ-90", insert: "90^{\\circ}" },
  { label: "אינסוף", insert: "\\infty" },
];

/** Keyboard shortcuts list for the help modal. */
export const SHORTCUTS_HELP: { keys: string; description: string }[] = [
  { keys: "P", description: "עט כתיבה" },
  { keys: "H", description: "מרקר חכם" },
  { keys: "E", description: "מחק" },
  { keys: "L", description: "לאסו (בחירה)" },
  { keys: "T", description: "תיבת טקסט" },
  { keys: "M", description: "נוסחה (LaTeX)" },
  { keys: "S", description: "צורות גיאומטריות" },
  { keys: "Space + גרירה", description: "הזזת הדף" },
  { keys: "Ctrl+Z", description: "בטל פעולה" },
  { keys: "Ctrl+Shift+Z", description: "בצע שוב" },
  { keys: "Ctrl+K", description: "חיפוש גלובלי" },
  { keys: "Ctrl+0", description: "איפוס זום לרוחב הדף" },
  { keys: "F", description: "מצב פוקוס (הסתרת סרגלים)" },
  { keys: "?", description: "חלון עזרה — כל הקיצורים" },
  { keys: "Ctrl+V", description: "הדבקת תמונה מהלוח" },
  { keys: "Shift (בזמן ציור)", description: "יישור קו מרקר / צורה מדויקת" },
];

export const ZOOM_RANGE = { min: 0.3, max: 4 } as const;
