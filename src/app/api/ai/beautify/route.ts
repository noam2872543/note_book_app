import { NextRequest, NextResponse } from "next/server";
import { AiError, runTextJson } from "@/server/services/aiProvider";

// ============================================================================
// POST /api/ai/beautify — AI Page Beautifier (full redesign mode).
//
// VERBATIM INTEGRITY GUARD: the client sends only { id, type, text, bbox } per
// block and the model may return ONLY layout & style instructions keyed by
// elementId — it is structurally impossible for a word to be changed, deleted
// or added, because the original content is applied from the in-memory object
// and never taken from the AI response.
// ============================================================================

export type BeautifyRole =
  | "title"
  | "heading"
  | "subheading"
  | "body"
  | "bullet_list"
  | "callout"
  | "formula"
  | "sticky";

export interface LayoutPlanItem {
  elementId: string;
  role: BeautifyRole;
  x: number;
  y: number;
  width: number;
  fontSize: number;
  fontWeight: number;
  textColor: string;
  backgroundColor: string;
  borderSide: "start" | "end" | "none";
  borderColor: string;
  padding: number;
  borderRadius: number;
  align: "start" | "center" | "end";
}

export interface LayoutDivider {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width: number;
}

export interface BeautifyPlanResponse {
  layoutPlan: LayoutPlanItem[];
  dividers: LayoutDivider[];
}

const STYLE_SPECS: Record<string, string> = {
  academic:
    "סגנון Academic Clean — סיכום לימודי נקי: כותרת ראשית גדולה, כותרות משנה בירוק יער #1E3A2F, גוף בגודל אחיד, תיבות הדגשה ברקע #E6EFEA עם פתח בצד ההתחלה, נוסחאות ממורכזות.",
  cornell:
    "שיטת קורנל מסודרת — עמודת מילות מפתח בצד (כ-25% מהרוחב), גוף מרכזי רחב, פס מפריד אנכי עדין, סיכום בתחתית.",
  minimal:
    "מינימליסטי מודרני MV — המון אוויר, ריווח נדיב, טיפוגרפיה עדינה, קווים מפרידים דקים, ללא רקעים כהים.",
  cards:
    "כרטיסיות נושאים Visual Cards — כל נושא בכרטיס מוקף מסגרת מעוגלת ברקע פסטלי עדין עם כותרת פנימית מודגשת.",
};

const SYSTEM_PROMPT = `אתה מנוע פריסת דפים (Page Layout Engine) למחברת דיגיטלית.
הכלל החשוב ביותר — נעילת מילים מוחלטת: אתה מחזיר אך ורק הוראות פריסה ועיצוב לפי מזהה אלמנט (elementId).
אסור לך להחזיר טקסט חדש, לשנות מילים, למחוק או להוסיף תוכן — התוכן נשאר בדיוק כפי שהוא.
ענה אך ורק ב-JSON תקין לפי הסכמה הבאה בדיוק, ללא טקסט נלווה:
{
  "layoutPlan": [
    {
      "elementId": "el_123",
      "role": "title | heading | subheading | body | bullet_list | callout | formula | sticky",
      "x": 64, "y": 110, "width": 666,
      "fontSize": 22, "fontWeight": 700,
      "textColor": "#1E3A2F", "backgroundColor": "#E6EFEA",
      "borderSide": "start", "borderColor": "#1E3A2F",
      "padding": 14, "borderRadius": 12,
      "align": "start"
    }
  ],
  "dividers": [ { "x1": 64, "y1": 156, "x2": 730, "y2": 156, "color": "#D9C5B2", "width": 1.5 } ]
}
דרישות פריסה:
- כל elementId שקיבלת חייב להופיע בדיוק פעם אחת. אין להמציא מזהים חדשים.
- ההיררכיה: הבלוק הראשון/הגדול ביותר הוא הכותרת (title), אחריו כותרות משנה, ואז גוף.
- פריסה ללא חפיפות: תיבות לא חופפות זו לזו ואינן חורגות מגבולות הדף.
- נוסחאות (type=latex) תמורכזנה (align=center) בתפקיד formula.
- רעיונות חשובים קצרים יכולים לקבל תפקיד callout עם רקע בהיר ומסגרת התחלה.
- אל תיצור dividers חופפים לתיבות. עד 4 קווים מפרידים.`;

interface BlockDto {
  id: string;
  type: "text" | "latex";
  text: string;
  currentBbox: { x: number; y: number; w: number; h: number };
}

interface BeautifyRequestBody {
  pageWidth?: number;
  pageHeight?: number;
  direction?: string;
  style?: string;
  blocks?: BlockDto[];
  apiKey?: string | null;
}

const ROLES: BeautifyRole[] = ["title", "heading", "subheading", "body", "bullet_list", "callout", "formula", "sticky"];
const HEX_RE = /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/;

function clampNum(n: unknown, min: number, max: number, fallback: number): number {
  return typeof n === "number" && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function sanitizeColor(c: unknown, fallback: string): string {
  return typeof c === "string" && HEX_RE.test(c) ? c : fallback;
}

function aiFail(err: unknown): NextResponse {
  if (err instanceof AiError) {
    const status = err.code === "AI_NOT_CONFIGURED" ? 200 : 502;
    return NextResponse.json({ ok: false, error: err.message, code: err.code }, { status });
  }
  console.error("[api/ai/beautify] unexpected error:", err);
  return NextResponse.json(
    { ok: false, error: "שגיאה בלתי צפויה בעיצוב הדף — נסו שוב", code: "AI_UNKNOWN" },
    { status: 500 }
  );
}

/** Verbatim Integrity Guard — accept layout entries ONLY for known ids and
 *  clamp every number into the page. Text is never part of this response. */
function sanitizePlan(raw: unknown, blocks: BlockDto[], pageWidth: number, pageHeight: number): BeautifyPlanResponse {
  const validIds = new Set(blocks.map((b) => b.id));
  const source = raw as { layoutPlan?: unknown; dividers?: unknown };
  if (!Array.isArray(source?.layoutPlan)) {
    throw new AiError("AI_BAD_JSON", "תשובת העיצוב לא הכילה תוכנית פריסה — נסו שוב");
  }
  const layoutPlan: LayoutPlanItem[] = [];
  for (const entry of source.layoutPlan) {
    const e = entry as Partial<LayoutPlanItem>;
    if (typeof e.elementId !== "string" || !validIds.has(e.elementId)) continue;
    if (layoutPlan.some((p) => p.elementId === e.elementId)) continue; // one entry per id
    const role: BeautifyRole = ROLES.includes(e.role as BeautifyRole) ? (e.role as BeautifyRole) : "body";
    layoutPlan.push({
      elementId: e.elementId,
      role,
      x: clampNum(e.x, 24, pageWidth - 120, 64),
      y: clampNum(e.y, 24, pageHeight - 80, 96),
      width: clampNum(e.width, 160, pageWidth - 48, Math.round(pageWidth * 0.84)),
      fontSize: clampNum(e.fontSize, 10, 48, 16),
      fontWeight: clampNum(e.fontWeight, 400, 800, 400),
      textColor: sanitizeColor(e.textColor, "#1B221F"),
      backgroundColor: sanitizeColor(e.backgroundColor, "transparent"),
      borderSide: e.borderSide === "start" || e.borderSide === "end" ? e.borderSide : "none",
      borderColor: sanitizeColor(e.borderColor, "#1E3A2F"),
      padding: clampNum(e.padding, 0, 40, 10),
      borderRadius: clampNum(e.borderRadius, 0, 32, 10),
      align: e.align === "center" || e.align === "end" ? e.align : "start",
    });
  }
  const dividers: LayoutDivider[] = [];
  if (Array.isArray(source?.dividers)) {
    for (const d of source.dividers.slice(0, 4)) {
      const dd = d as Partial<LayoutDivider>;
      dividers.push({
        x1: clampNum(dd.x1, 0, pageWidth, 64),
        y1: clampNum(dd.y1, 0, pageHeight, 0),
        x2: clampNum(dd.x2, 0, pageWidth, pageWidth - 64),
        y2: clampNum(dd.y2, 0, pageHeight, 0),
        color: sanitizeColor(dd.color, "#D9C5B2"),
        width: clampNum(dd.width, 0.5, 4, 1.5),
      });
    }
  }
  return { layoutPlan, dividers };
}

export async function POST(req: NextRequest) {
  let body: BeautifyRequestBody;
  try {
    body = (await req.json()) as BeautifyRequestBody;
  } catch {
    return NextResponse.json({ ok: false, error: "גוף הבקשה אינו JSON תקין" }, { status: 400 });
  }

  const pageWidth = clampNum(body.pageWidth, 200, 4000, 794);
  const pageHeight = clampNum(body.pageHeight, 200, 5000, 1123);
  const direction = body.direction === "ltr" ? "ltr" : "rtl";
  const style = body.style && body.style in STYLE_SPECS ? body.style : "academic";
  const blocks = Array.isArray(body.blocks) ? body.blocks.filter((b) => b && typeof b.id === "string") : [];
  if (blocks.length === 0) {
    return NextResponse.json({ ok: false, error: "אין בלוקים לעצב בדף" }, { status: 400 });
  }

  const prompt = [
    `מידות הדף: ${pageWidth}x${pageHeight}, כיוון: ${direction}.`,
    STYLE_SPECS[style],
    `פלטת המחברת: ירוק יער #1E3A2F, הדגשה #E6EFEA, דיו #1B221F, קו מפריד #D9C5B2.`,
    "הבלוקים שיש לפרוס (התוכן נעול — החזר רק פריסה לפי elementId):",
    JSON.stringify(
      blocks.map((b) => ({ id: b.id, type: b.type, text: b.text.slice(0, 160), currentBbox: b.currentBbox }))
    ),
  ].join("\n");

  try {
    const raw = await runTextJson<unknown>({
      system: SYSTEM_PROMPT,
      prompt,
      userApiKey: body.apiKey ?? null,
      temperature: 0.2,
    });
    const plan = sanitizePlan(raw, blocks, pageWidth, pageHeight);
    if (plan.layoutPlan.length === 0) {
      throw new AiError("AI_BAD_JSON", "תוכנית הפריסה שהתקבלה ריקה — נסו שוב");
    }
    return NextResponse.json({ ok: true, data: plan });
  } catch (err) {
    return aiFail(err);
  }
}
