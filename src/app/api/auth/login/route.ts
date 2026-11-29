import { NextRequest, NextResponse } from "next/server";
import { compare } from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api/response";
import { loginSchema, firstZodError } from "@/lib/validation";
import { signToken, AUTH_COOKIE, AUTH_COOKIE_MAX_AGE } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return fail(firstZodError(parsed.error as z.ZodError));
    }
    const email = parsed.data.email.trim().toLowerCase();
    const user = await db.user.findUnique({ where: { email } });
    if (!user) {
      return fail("אימייל או סיסמה שגויים.", 401);
    }
    const valid = await compare(parsed.data.password, user.passwordHash);
    if (!valid) {
      return fail("אימייל או סיסמה שגויים.", 401);
    }

    const token = await signToken(user.id);
    const res = ok({
      user: { id: user.id, email: user.email, displayName: user.displayName },
    });
    res.cookies.set(AUTH_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: AUTH_COOKIE_MAX_AGE,
      path: "/",
    });
    return res;
  } catch (err) {
    console.error("login error:", err);
    return fail("הכניסה נכשלה. נסה שוב.", 500);
  }
}
