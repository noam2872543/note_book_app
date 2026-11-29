import { NextResponse } from "next/server";

/** Unified success envelope: { ok: true, data }. */
export function ok<T>(data: T, init?: ResponseInit): NextResponse {
  return NextResponse.json({ ok: true as const, data }, init);
}

/** Unified failure envelope: { ok: false, error }. */
export function fail(error: string, status = 400): NextResponse {
  return NextResponse.json({ ok: false as const, error }, { status });
}
