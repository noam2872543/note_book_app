// ============================================================================
// MV Pro Color Studio — curated ink palettes (40+ colors in 5 categories).
// Every color carries a Hebrew name for tooltips and quick recognition.
// ============================================================================

export interface PaletteColor {
  nameHe: string;
  hex: string;
}

export interface ColorCategory {
  id: "classic" | "pastel" | "neon" | "earth" | "night";
  nameHe: string;
  description: string;
  colors: PaletteColor[];
}

export const COLOR_CATEGORIES: ColorCategory[] = [
  {
    id: "classic",
    nameHe: "קלאסי ללימודים",
    description: "צבעי דיו יומיומיים",
    colors: [
      { nameHe: "שחור פחם", hex: "#1B221F" },
      { nameHe: "כחול עט", hex: "#1D4ED8" },
      { nameHe: "טורקיז עמוק", hex: "#0F766E" },
      { nameHe: "ירוק יער", hex: "#1E3A2F" },
      { nameHe: "אדום מורה", hex: "#B91C1C" },
      { nameHe: "סגול שזיף", hex: "#7E22CE" },
      { nameHe: "חום עור", hex: "#7C583E" },
      { nameHe: "אפור גרפיט", hex: "#4B5563" },
    ],
  },
  {
    id: "pastel",
    nameHe: "פסטל רגוע",
    description: "אידיאלי למרקרים",
    colors: [
      { nameHe: "צהוב חמאה", hex: "#FEF08A" },
      { nameHe: "מנטה", hex: "#BBF7D0" },
      { nameHe: "ורוד פודרה", hex: "#FBCFE8" },
      { nameHe: "תכלת שמיים", hex: "#BAE6FD" },
      { nameHe: "אפרסק", hex: "#FED7AA" },
      { nameHe: "לבנדר", hex: "#DDD6FE" },
      { nameHe: "פיסטוק", hex: "#D9F99D" },
      { nameHe: "אבן רכה", hex: "#E7E5E4" },
    ],
  },
  {
    id: "neon",
    nameHe: "ניאון והדגשה",
    description: "צבעים בולטים",
    colors: [
      { nameHe: "צהוב זוהר", hex: "#FACC15" },
      { nameHe: "ירוק ניאון", hex: "#4ADE80" },
      { nameHe: "ורוד פוקסיה", hex: "#F43F5E" },
      { nameHe: "ציאן חשמלי", hex: "#06B6D4" },
      { nameHe: "כתום אש", hex: "#FB923C" },
      { nameHe: "סגול חי", hex: "#A855F7" },
      { nameHe: "מג'נטה", hex: "#EC4899" },
      { nameHe: "ליים", hex: "#84CC16" },
    ],
  },
  {
    id: "earth",
    nameHe: "טבע ואדמה — פלטת MV",
    description: "ירוק יער, עור חם, חמרה וחול",
    colors: [
      { nameHe: "אורן עמוק", hex: "#1E3A2F" },
      { nameHe: "מרווה", hex: "#4D7C5F" },
      { nameHe: "זית", hex: "#656D4A" },
      { nameHe: "ענבר", hex: "#B45309" },
      { nameHe: "חמרה", hex: "#9A3412" },
      { nameHe: "עור חם", hex: "#7C583E" },
      { nameHe: "חרדל", hex: "#A16207" },
      { nameHe: "בורדו יין", hex: "#881337" },
    ],
  },
  {
    id: "night",
    nameHe: "דיו לנייר לילה",
    description: "בהירים וזוהרים לרקע כהה",
    colors: [
      { nameHe: "לבן שמנת", hex: "#F8FAFC" },
      { nameHe: "צהוב ירח", hex: "#FDE047" },
      { nameHe: "תכלת קרח", hex: "#67E8F9" },
      { nameHe: "ירוק לילה", hex: "#86EFAC" },
      { nameHe: "סלמון בהיר", hex: "#FDA4AF" },
      { nameHe: "סגול ערפל", hex: "#C4B5FD" },
      { nameHe: "זהב חם", hex: "#FDBA74" },
      { nameHe: "כסף בהיר", hex: "#CBD5E1" },
    ],
  },
];

/** Hebrew name lookup for any hex in the curated palettes. */
export const COLOR_NAMES: Record<string, string> = Object.fromEntries(
  COLOR_CATEGORIES.flatMap((c) => c.colors.map((col) => [col.hex.toUpperCase(), col.nameHe]))
);

export function colorName(hex: string): string {
  return COLOR_NAMES[hex.toUpperCase()] ?? hex.toUpperCase();
}

/** Default quick-bar colors — separate sets per tool. */
export const DEFAULT_PEN_QUICK_COLORS = [
  "#1B221F",
  "#1D4ED8",
  "#0F766E",
  "#1E3A2F",
  "#B91C1C",
  "#7E22CE",
];

export const DEFAULT_HIGHLIGHTER_QUICK_COLORS = [
  "#FFE066",
  "#A8E6A3",
  "#FFB3C6",
  "#BAE6FD",
  "#FFC48C",
  "#D0BFFF",
];

// ---------------------------------------------------------------------------
// Color conversion helpers (HSV <-> HEX) for the custom picker
// ---------------------------------------------------------------------------

export function hsvToHex(h: number, s: number, v: number): string {
  const hh = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = v - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hh < 60) [r, g, b] = [c, x, 0];
  else if (hh < 120) [r, g, b] = [x, c, 0];
  else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c];
  else if (hh < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toHex = (n: number): string =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export function hexToHsv(hex: string): { h: number; s: number; v: number } | null {
  const m = hex.replace("#", "");
  const full =
    m.length === 3
      ? m
          .split("")
          .map((ch) => ch + ch)
          .join("")
      : m.slice(0, 6);
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

export function isValidHex(hex: string): boolean {
  return /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(hex.trim());
}

export function normalizeHex(hex: string): string {
  const m = hex.trim().replace("#", "");
  const full =
    m.length === 3
      ? m
          .split("")
          .map((ch) => ch + ch)
          .join("")
      : m;
  return `#${full.slice(0, 6)}`.toUpperCase();
}
