import { NextRequest, NextResponse } from "next/server";
import { hash } from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api/response";
import { registerSchema, firstZodError } from "@/lib/validation";
import { signToken, AUTH_COOKIE, AUTH_COOKIE_MAX_AGE } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const body = await req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return fail(firstZodError(parsed.error as z.ZodError));
    }
    const { email, password, displayName } = parsed.data;
    const normalizedEmail = email.trim().toLowerCase();

    const existing = await db.user.findUnique({ where: { email: normalizedEmail } });
    if (existing) {
      return fail("כבר קיים חשבון עם האימייל הזה. נסה להתחבר.", 409);
    }

    const passwordHash = await hash(password, 10);
    const user = await db.user.create({
      data: { email: normalizedEmail, passwordHash, displayName: displayName.trim() },
      select: { id: true, email: true, displayName: true },
    });

    const token = await signToken(user.id);
    const res = ok({ user });
    res.cookies.set(AUTH_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: AUTH_COOKIE_MAX_AGE,
      path: "/",
    });
    return res;
  } catch (err) {
    console.error("register error:", err);
    return fail("ההרשמה נכשלה. נסה שוב.", 500);
  }
}
