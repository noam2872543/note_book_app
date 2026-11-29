"use client";

import type { OcrBlock, OcrResponse } from "@/app/api/ai/ocr/route";

// ============================================================================
// Client-side AI service — talks to /api/ai/* and manages the user's personal
// API key (stored locally, lightly obfuscated — the user chooses to save it).
// ============================================================================

export class AiNotConfiguredError extends Error {
  code = "AI_NOT_CONFIGURED";
  constructor(message: string) {
    super(message);
    this.name = "AiNotConfiguredError";
  }
}

export class AiRequestError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "AiRequestError";
    this.code = code;
  }
}

const AI_KEY_STORAGE = "mv-ai-api-key";

export function getStoredAiKey(): string | null {
  try {
    const raw = localStorage.getItem(AI_KEY_STORAGE);
    if (!raw) return null;
    return atob(raw);
  } catch {
    return null;
  }
}

export function storeAiKey(key: string | null): void {
  try {
    if (key && key.trim()) {
      localStorage.setItem(AI_KEY_STORAGE, btoa(key.trim()));
    } else {
      localStorage.removeItem(AI_KEY_STORAGE);
    }
  } catch {
    // storage unavailable
  }
}

interface AiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: string;
  code?: string;
}

async function aiFetch<T>(path: string, payload: object): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...payload, apiKey: getStoredAiKey() }),
  });
  let envelope: AiEnvelope<T>;
  try {
    envelope = (await res.json()) as AiEnvelope<T>;
  } catch {
    throw new AiRequestError("AI_BAD_RESPONSE", "תשובת השרת אינה תקינה — נסו שוב");
  }
  if (!envelope.ok) {
    const code = envelope.code ?? "AI_UNKNOWN";
    const message = envelope.error ?? "שגיאה בקריאה לשירות ה-AI";
    if (code === "AI_NOT_CONFIGURED") throw new AiNotConfiguredError(message);
    throw new AiRequestError(code, message);
  }
  return envelope.data as T;
}

// ---------------------------------------------------------------------------
// OCR
// ---------------------------------------------------------------------------

export type OcrMode = "auto" | "hebrew" | "english" | "math";

export interface OcrRequestPayload {
  imageBase64: string;
  mode: OcrMode;
}

export async function requestOcr(payload: OcrRequestPayload): Promise<OcrResponse> {
  return aiFetch<OcrResponse>("/api/ai/ocr", payload);
}

// ---------------------------------------------------------------------------
// Page Beautifier — Verbatim Integrity Guard: the server only ever returns
// layout/style instructions keyed by element id. The original words never
// leave the page object and are never replaced.
// ---------------------------------------------------------------------------

export type BeautifyStyle = "academic" | "cornell" | "minimal" | "cards";

export interface BeautifyBlock {
  id: string;
  type: "text" | "latex";
  text: string;
  currentBbox: { x: number; y: number; w: number; h: number };
}

export interface LayoutPlanItem {
  elementId: string;
  role: "title" | "heading" | "subheading" | "body" | "bullet_list" | "callout" | "formula" | "sticky";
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

export interface BeautifyPlan {
  layoutPlan: LayoutPlanItem[];
  dividers: LayoutDivider[];
}

export interface BeautifyRequestPayload {
  pageWidth: number;
  pageHeight: number;
  direction: "rtl" | "ltr";
  style: BeautifyStyle;
  blocks: BeautifyBlock[];
}

export async function requestBeautify(payload: BeautifyRequestPayload): Promise<BeautifyPlan> {
  return aiFetch<BeautifyPlan>("/api/ai/beautify", payload);
}

export type { OcrBlock, OcrResponse };
