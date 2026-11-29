import type { LayoutPlanItem } from "@/services/aiClient";

// ============================================================================
// Layout Sanitizer — client-side safety net applied before any AI layout is
// shown or committed. It estimates the real rendered height of every text box,
// pushes overlapping boxes down, keeps everything inside the page margins, and
// NEVER cuts or shrinks away a single word. When the content still overflows
// one page it reports `overflow: true` so the dialog can offer to continue on
// a new page or compact the spacing.
// ============================================================================

export interface SanitizedLayout {
  plan: LayoutPlanItem[];
  overflow: boolean;
}

export interface BlockText {
  id: string;
  text: string;
}

/** Estimated rendered height of a text box (line wrapping model). */
export function estimateBoxHeight(item: LayoutPlanItem, text: string): number {
  const pad = item.padding ?? 0;
  const innerW = Math.max(40, item.width - pad * 2);
  const charW = item.fontSize * 0.52; // average glyph advance for mixed Hebrew/Latin
  const textW = Math.max(1, text.length * charW);
  const lines = Math.max(1, Math.ceil(textW / innerW));
  return Math.ceil(lines * item.fontSize * 1.55 + pad * 2 + 8);
}

export function resolveLayoutCollisions(
  plan: LayoutPlanItem[],
  blocks: BlockText[],
  pageWidth: number,
  pageHeight: number,
  options?: { compact?: boolean }
): SanitizedLayout {
  const margin = 48;
  const gap = options?.compact ? 6 : 12;
  const textById = new Map(blocks.map((b) => [b.id, b.text]));

  const items = plan.map((item) => {
    const text = textById.get(item.elementId) ?? "";
    const height = estimateBoxHeight(item, text);
    // Clamp horizontally inside the page margins
    const width = Math.min(item.width, pageWidth - margin * 2);
    let x = item.x;
    if (x + width > pageWidth - margin) x = pageWidth - margin - width;
    if (x < margin) x = margin;
    return { ...item, x, width, estimatedHeight: height };
  });

  // Top-to-bottom pass — push down anything that overlaps its predecessor.
  items.sort((a, b) => a.y - b.y);
  let prevBottom = margin;
  for (const item of items) {
    let y = Math.max(item.y, margin);
    if (y < prevBottom + gap) y = prevBottom + gap;
    item.y = y;
    prevBottom = y + item.estimatedHeight;
  }

  const overflow = prevBottom > pageHeight - margin;
  return { plan: items, overflow };
}
