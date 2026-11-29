// ============================================================================
// Server-side AI provider abstraction (z-ai-web-dev-sdk primary, with a
// flexible OpenAI-compatible path for personal API keys / other providers).
//
// Configuration resolution order:
//   1. User-supplied key (from the in-app AI settings) → OpenAI-compatible
//      endpoint at AI_BASE_URL (or the provider default base).
//   2. Server env: AI_API_KEY / OPENAI_API_KEY / GEMINI_API_KEY (+ AI_BASE_URL).
//   3. Fallback: z-ai-web-dev-sdk (system .z-ai-config).
// When nothing is configured we throw AiError("AI_NOT_CONFIGURED") so the UI
// can offer the personal-key dialog instead of crashing.
// ============================================================================

export type AiProviderKind = "zai" | "openai-compatible";

export class AiError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "AiError";
    this.code = code;
  }
}

interface ResolvedConfig {
  provider: AiProviderKind;
  apiKey?: string;
  baseUrl?: string;
  visionModel: string;
  textModel: string;
}

const GEMINI_OPENAI_BASE = "https://generativelanguage.googleapis.com/v1beta/openai";
const OPENAI_BASE = "https://api.openai.com/v1";

export function resolveAiConfig(userApiKey?: string | null): ResolvedConfig {
  const userKey = userApiKey?.trim();
  const envBaseUrl = (process.env.AI_BASE_URL || "").trim();
  const visionModel = (process.env.AI_VISION_MODEL || "").trim();
  const textModel = (process.env.AI_TEXT_MODEL || "").trim();

  if (userKey) {
    return {
      provider: "openai-compatible",
      apiKey: userKey,
      baseUrl: envBaseUrl || OPENAI_BASE,
      visionModel: visionModel || "gpt-4o-mini",
      textModel: textModel || "gpt-4o-mini",
    };
  }

  const aiKey = (process.env.AI_API_KEY || "").trim();
  const openaiKey = (process.env.OPENAI_API_KEY || "").trim();
  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (aiKey || openaiKey || geminiKey) {
    const gemini = !aiKey && !openaiKey && !!geminiKey;
    return {
      provider: "openai-compatible",
      apiKey: aiKey || openaiKey || geminiKey,
      baseUrl: envBaseUrl || (gemini ? GEMINI_OPENAI_BASE : OPENAI_BASE),
      visionModel: visionModel || (gemini ? "gemini-2.0-flash" : "gpt-4o-mini"),
      textModel: textModel || (gemini ? "gemini-2.0-flash" : "gpt-4o-mini"),
    };
  }

  // z-ai-web-dev-sdk — reads /etc/.z-ai-config (or project/home config).
  return {
    provider: "zai",
    visionModel: visionModel || "glm-4v",
    textModel: textModel || "glm-4.6",
  };
}

// ---------------------------------------------------------------------------
// z-ai-web-dev-sdk instance (created once, cached)
// ---------------------------------------------------------------------------

let zaiPromise: Promise<import("z-ai-web-dev-sdk").default | null> | null = null;

async function getZai(): Promise<import("z-ai-web-dev-sdk").default> {
  if (!zaiPromise) {
    zaiPromise = (async () => {
      const ZAI = (await import("z-ai-web-dev-sdk")).default;
      return ZAI.create();
    })().catch(() => null);
  }
  const zai = await zaiPromise;
  if (!zai) {
    throw new AiError(
      "AI_NOT_CONFIGURED",
      "שירות ה-AI אינו מוגדר בשרת — הזינו מפתח API אישי בהגדרות כדי להשתמש בכלי החכמים"
    );
  }
  return zai;
}

// ---------------------------------------------------------------------------
// JSON extraction — the model is instructed to answer with strict JSON, but we
// defensively strip markdown fences and grab the outermost braces.
// ---------------------------------------------------------------------------

export function extractJson<T>(raw: string): T {
  let text = raw.trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) text = fence[1].trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new AiError("AI_BAD_JSON", "תשובת ה-AI לא הכילה JSON תקין — נסו שוב");
  }
  try {
    return JSON.parse(text.slice(start, end + 1)) as T;
  } catch {
    throw new AiError("AI_BAD_JSON", "תשובת ה-AI לא הכילה JSON תקין — נסו שוב");
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface VisionJsonRequest {
  system: string;
  prompt: string;
  imageDataUrl: string;
  userApiKey?: string | null;
  temperature?: number;
}

export interface TextJsonRequest {
  system: string;
  prompt: string;
  userApiKey?: string | null;
  temperature?: number;
}

type VisionContentItem =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

/** Runs a multimodal (vision) completion and parses the JSON answer. */
export async function runVisionJson<T>(req: VisionJsonRequest): Promise<T> {
  const cfg = resolveAiConfig(req.userApiKey);
  const temperature = req.temperature ?? 0.1;
  let content: string | undefined;

  if (cfg.provider === "zai") {
    const zai = await getZai();
    const res = await zai.chat.completions.createVision({
      model: cfg.visionModel,
      messages: [
        { role: "system", content: req.system },
        {
          role: "user",
          content: [
            { type: "text", text: req.prompt },
            { type: "image_url", image_url: { url: req.imageDataUrl } },
          ],
        },
      ],
      thinking: { type: "disabled" },
    });
    content = res?.choices?.[0]?.message?.content;
  } else {
    const body = {
      model: cfg.visionModel,
      temperature,
      messages: [
        { role: "system", content: req.system },
        {
          role: "user",
          content: [
            { type: "text", text: req.prompt },
            { type: "image_url", image_url: { url: req.imageDataUrl } },
          ] as VisionContentItem[],
        },
      ],
    };
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new AiError(
        "AI_REQUEST_FAILED",
        `קריאת ה-AI נכשלה (${res.status})${detail ? `: ${detail.slice(0, 200)}` : ""}`
      );
    }
    const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    content = json.choices?.[0]?.message?.content;
  }

  if (!content) throw new AiError("AI_EMPTY_RESPONSE", "ה-AI לא החזיר תוכן — נסו שוב");
  return extractJson<T>(content);
}

/** Runs a text-only completion and parses the JSON answer. */
export async function runTextJson<T>(req: TextJsonRequest): Promise<T> {
  const cfg = resolveAiConfig(req.userApiKey);
  const temperature = req.temperature ?? 0.2;
  let content: string | undefined;

  if (cfg.provider === "zai") {
    const zai = await getZai();
    const res = await zai.chat.completions.create({
      model: cfg.textModel,
      messages: [
        { role: "system", content: req.system },
        { role: "user", content: req.prompt },
      ],
      thinking: { type: "disabled" },
      temperature,
    });
    content = res?.choices?.[0]?.message?.content;
  } else {
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.textModel,
        temperature,
        messages: [
          { role: "system", content: req.system },
          { role: "user", content: req.prompt },
        ],
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new AiError(
        "AI_REQUEST_FAILED",
        `קריאת ה-AI נכשלה (${res.status})${detail ? `: ${detail.slice(0, 200)}` : ""}`
      );
    }
    const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    content = json.choices?.[0]?.message?.content;
  }

  if (!content) throw new AiError("AI_EMPTY_RESPONSE", "ה-AI לא החזיר תוכן — נסו שוב");
  return extractJson<T>(content);
}
