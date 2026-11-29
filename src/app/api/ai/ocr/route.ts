import { NextRequest, NextResponse } from "next/server";
import { AiError, runVisionJson } from "@/server/services/aiProvider";

// ============================================================================
// POST /api/ai/ocr — AI Handwriting recognition (Hebrew / English / Math→LaTeX)
// Body: { imageBase64, mode, apiKey? }
// ============================================================================

export interface OcrBlock {
  type: "text" | "latex";
  content: string;
  language: "he" | "en" | "mixed";
  confidence: number;
  relativeBbox: { x: number; y: number; w: number; h: number };
}

export interface OcrResponse {
  blocks: OcrBlock[];
}

const SYSTEM_PROMPT = `אתה מנוע מדויק לזיהוי כתב יד (OCR) בעברית, באנגלית ובנוסחאות מתמטיות.
כללי ברזל:
1. תמלל מילה במילה בדיוק כפי שכתוב בכתב היד — בעברית או באנגלית.
2. אל תתקן שגיאות כתיב ואל תשנה ניסוח, סדר או תוכן. אם מילה לא ברורה — נסה את הקריאה הסבירה ביותר והמשך.
3. נוסחאות מתמטיות תמלל ל-LaTeX תקני (טקסט מתמטי בלבד, בליטרל אחד).
4. ענה אך ורק ב-JSON תקין ללא טקסט נלווה, לפי הסכמה הבאה בדיוק:
{"blocks":[{"type":"text","content":"...","language":"he","confidence":0.97,"relativeBbox":{"x":0.1,"y":0.2,"w":0.8,"h":0.06}}]}
- type: "text" לטקסט רגיל, "latex" לנוסחה מתמטית.
- language: "he" | "en" | "mixed".
- confidence: מספר בין 0 ל-1.
- relativeBbox: מיקום הבלוק יחסית לתמונה (0..1), כאשר x,y הם הפינה השמאלית-עליונה.`;

const MODE_GUIDANCE: Record<string, string> = {
  auto: "זהה אוטומטית את שפת הכתב (עברית או אנגלית) ואת נוסחאות מתמטיות אם קיימות.",
  hebrew: "הכתב הוא בעברית — תמלל בעברית. מילים לועזיות תעתיק כפי שהן.",
  english: "הכתב הוא באנגלית — תמלל באנגלית.",
  math: "הכתב מכיל נוסחאות מתמטיות — תמלל כל בלוק נוסחה ל-LaTeX תקני ומדויק.",
};

interface OcrRequestBody {
  imageBase64?: string;
  mode?: string;
  apiKey?: string | null;
}

function aiFail(err: unknown): NextResponse {
  if (err instanceof AiError) {
    const status = err.code === "AI_NOT_CONFIGURED" ? 200 : 502;
    return NextResponse.json({ ok: false, error: err.message, code: err.code }, { status });
  }
  console.error("[api/ai/ocr] unexpected error:", err);
  return NextResponse.json(
    { ok: false, error: "שגיאה בלתי צפויה בזיהוי הכתב — נסו שוב", code: "AI_UNKNOWN" },
    { status: 500 }
  );
}

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

/** Server-side sanitization — never trust the model output blindly. */
function sanitizeOcrResponse(raw: unknown): OcrResponse {
  const blocksRaw = (raw as { blocks?: unknown })?.blocks;
  if (!Array.isArray(blocksRaw)) {
    throw new AiError("AI_BAD_JSON", "תשובת הזיהוי לא הכילה בלוקים — נסו שוב");
  }
  const blocks: OcrBlock[] = [];
  for (const b of blocksRaw) {
    const block = b as Partial<OcrBlock> & { relativeBbox?: Partial<OcrBlock["relativeBbox"]> };
    if (block.type !== "text" && block.type !== "latex") continue;
    const content = typeof block.content === "string" ? block.content.trim() : "";
    if (!content) continue;
    const bb: Partial<OcrBlock["relativeBbox"]> = block.relativeBbox ?? {};
    blocks.push({
      type: block.type,
      content,
      language: block.language === "he" || block.language === "en" || block.language === "mixed" ? block.language : "he",
      confidence: typeof block.confidence === "number" ? clamp01(block.confidence) : 0.5,
      relativeBbox: {
        x: clamp01(typeof bb.x === "number" ? bb.x : 0),
        y: clamp01(typeof bb.y === "number" ? bb.y : 0),
        w: clamp01(typeof bb.w === "number" ? bb.w : 1),
        h: clamp01(typeof bb.h === "number" ? bb.h : 1),
      },
    });
  }
  return { blocks };
}

export async function POST(req: NextRequest) {
  let body: OcrRequestBody;
  try {
    body = (await req.json()) as OcrRequestBody;
  } catch {
    return NextResponse.json({ ok: false, error: "גוף הבקשה אינו JSON תקין" }, { status: 400 });
  }

  const rawImage = typeof body.imageBase64 === "string" ? body.imageBase64 : "";
  if (!rawImage) {
    return NextResponse.json({ ok: false, error: "חסרה תמונה לזיהוי" }, { status: 400 });
  }
  const imageDataUrl = rawImage.startsWith("data:") ? rawImage : `data:image/png;base64,${rawImage}`;
  const mode = body.mode && body.mode in MODE_GUIDANCE ? body.mode : "auto";

  try {
    const raw = await runVisionJson<unknown>({
      system: SYSTEM_PROMPT,
      prompt: `${MODE_GUIDANCE[mode]}\nתמלל את כל הכתוב בתמונה.`,
      imageDataUrl,
      userApiKey: body.apiKey ?? null,
      temperature: 0.1,
    });
    const sanitized = sanitizeOcrResponse(raw);
    return NextResponse.json({ ok: true, data: sanitized });
  } catch (err) {
    return aiFail(err);
  }
}
