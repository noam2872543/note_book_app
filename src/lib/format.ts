import type { PaperType, PaperTint, PageSizeKind, CoverConfig } from "@/engine/types";

/** Hebrew relative time ("לפני 10 דקות"). */
export function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "";
  const diff = Date.now() - then;
  if (diff < 0) return "כרגע";
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "כרגע";
  if (minutes === 1) return "לפני דקה";
  if (minutes < 60) return `לפני ${minutes} דקות`;
  const hours = Math.floor(minutes / 60);
  if (hours === 1) return "לפני שעה";
  if (hours < 24) return `לפני ${hours} שעות`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "אתמול";
  if (days < 7) return `לפני ${days} ימים`;
  const d = new Date(then);
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear() !== new Date().getFullYear() ? `/${String(d.getFullYear()).slice(2)}` : "";
  return `${day}/${month}${year}`;
}

/** Hebrew page count ("14 עמודים"). */
export function pageCountText(count: number): string {
  if (count === 0) return "ללא עמודים";
  if (count === 1) return "עמוד אחד";
  if (count === 2) return "2 עמודים";
  return `${count} עמודים`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Darkens / lightens a hex color by mixing with black/white. */
export function shade(hex: string, percent: number): string {
  const m = hex.replace("#", "");
  const full = m.length === 3 ? m.split("").map((c) => c + c).join("") : m;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const target = percent < 0 ? 0 : 255;
  const amount = Math.abs(percent) / 100;
  const mix = (c: number) => Math.round(target + (c - target) * (1 - amount));
  return `#${[mix(r), mix(g), mix(b)].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

export function paperDimensions(pageSize: PageSizeKind, customWidth?: number): { width: number; height: number } {
  switch (pageSize) {
    case "a4p":
      return { width: 794, height: 1123 };
    case "a4l":
      return { width: 1123, height: 794 };
    case "a5":
      return { width: 559, height: 794 };
    case "custom": {
      const w = Math.round(clamp(customWidth ?? 794, 400, 1600));
      return { width: w, height: Math.round(w * 1.414) };
    }
    default:
      return { width: 794, height: 1123 };
  }
}

export function defaultCoverFor(paperType: PaperType, paperTint: PaperTint): CoverConfig {
  return {
    color: "#1E3A2F",
    texture: "linen",
    emoji: "🌿",
    coverStyle: "hardcover",
    labelStyle: "band",
  };
}
