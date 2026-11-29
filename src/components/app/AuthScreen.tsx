"use client";

import { useState } from "react";
import { Loader2, LogIn, PenLine, UserPlus, Sparkles, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { SessionUser } from "@/engine/types";
import { useAppStore } from "@/store/useAppStore";

interface AuthScreenProps {
  onAuthenticated: (user: SessionUser) => void;
}

function HeroBook({
  color,
  emoji,
  className,
  delay,
}: {
  color: string;
  emoji: string;
  className: string;
  delay: string;
}) {
  return (
    <div
      className={`absolute flex items-center justify-center rounded-lg ${className}`}
      style={{
        background: `linear-gradient(150deg, ${color}, ${color}dd 55%, #00000033)`,
        boxShadow: "0 24px 48px rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.18)",
        border: "1px solid rgba(255,255,255,0.14)",
        animation: `mv-float 7s ease-in-out ${delay} infinite`,
      }}
      aria-hidden
    >
      <span className="text-2xl select-none" style={{ filter: "drop-shadow(0 2px 6px rgba(0,0,0,0.3))" }}>
        {emoji}
      </span>
    </div>
  );
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [guestBusy, setGuestBusy] = useState(false);
  const enterGuest = useAppStore((s) => s.enterGuest);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password || (mode === "register" && !displayName.trim())) {
      setError("נא למלא את כל השדות");
      return;
    }
    setBusy(true);
    try {
      const { authApi } = await import("@/services/api");
      const res =
        mode === "login"
          ? await authApi.login(trimmedEmail, password)
          : await authApi.register(trimmedEmail, password, displayName.trim());
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "משהו השתבש, נסה שוב");
    } finally {
      setBusy(false);
    }
  }

  async function startGuest() {
    if (guestBusy) return;
    setGuestBusy(true);
    setError(null);
    try {
      await enterGuest();
    } catch (err) {
      console.error("guest start failed", err);
      setError("הכניסה המקומית נכשלה, נסה לרענן את הדף");
      setGuestBusy(false);
    }
  }

  return (
    <div className="h-screen w-full overflow-y-auto mv-scroll bg-background">
      <style>{`
        @keyframes mv-float { 0%,100% { transform: translateY(0) rotate(var(--r,0deg)); } 50% { transform: translateY(-14px) rotate(var(--r,0deg)); } }
      `}</style>
      <div className="min-h-full grid lg:grid-cols-[1.05fr_1fr]">
        {/* Hero panel */}
        <aside className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-mv-forest p-12 text-primary-foreground">
          <div
            className="absolute inset-0 opacity-[0.13]"
            style={{
              backgroundImage:
                "radial-gradient(rgba(255,255,255,0.5) 1px, transparent 1.6px)",
              backgroundSize: "22px 22px",
            }}
            aria-hidden
          />
          <div
            className="absolute -top-32 -end-32 h-96 w-96 rounded-full"
            style={{ background: "radial-gradient(circle, rgba(230,239,234,0.14), transparent 70%)" }}
            aria-hidden
          />
          <header className="relative flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-foreground/10 border border-primary-foreground/15">
              <PenLine className="h-5 w-5" aria-hidden />
            </div>
            <div>
              <div className="text-xl font-extrabold tracking-tight">MV</div>
              <div className="text-[11.5px] text-primary-foreground/60">Modern Vellum</div>
            </div>
          </header>
          <div className="relative">
            <div className="pointer-events-none relative mx-auto h-64 w-full max-w-md">
              <HeroBook color="#1E3A2F" emoji="📐" className="start-[8%] top-6 h-28 w-24" delay="0s" />
              <HeroBook color="#7C583E" emoji="🌿" className="start-[38%] top-0 h-32 w-28" delay="1.2s" />
              <HeroBook color="#C4843F" emoji="📚" className="start-[70%] top-10 h-28 w-24" delay="2.1s" />
            </div>
            <h1 className="mt-6 text-center text-3xl font-bold leading-snug">
              מחברות עם תחושת דיו אמיתית
            </h1>
            <p className="mt-3 text-center text-[15px] leading-relaxed text-primary-foreground/70 max-w-md mx-auto">
              כתיבה חלקה בעט כדורי, נובע ועיפרון. מרקר אופטי ששומר על חדות הכתב, נוסחאות מתמטיות,
              וארגון חכם בתיקיות ותגיות — הכל נשמר אוטומטית וזמין גם אופליין.
            </p>
          </div>
          <footer className="relative flex items-center gap-2 text-[12.5px] text-primary-foreground/55">
            <ShieldCheck className="h-4 w-4" aria-hidden />
            <span>הנתונים שלך נשמרים במחשב שלך, ובחשבון — מוצפנים ומאובטחים</span>
          </footer>
        </aside>

        {/* Form panel */}
        <main className="flex items-center justify-center p-6 sm:p-10">
          <div className="w-full max-w-[420px]">
            <div className="mb-6 flex items-center gap-3 lg:hidden">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-mv-forest text-primary-foreground">
                <PenLine className="h-5 w-5" aria-hidden />
              </div>
              <div>
                <div className="text-lg font-extrabold">MV</div>
                <div className="text-[11.5px] text-muted-foreground">Modern Vellum</div>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card p-6 sm:p-8 mv-card-shadow">
              <h2 className="text-[26px] font-bold tracking-tight">ברוך הבא לסטודיו הכתיבה</h2>
              <p className="mt-1.5 text-[13px] text-muted-foreground">
                התחבר כדי לסנכרן את המחברות בין המכשירים, או התחל מיד במצב מקומי.
              </p>

              <Tabs
                value={mode}
                onValueChange={(v) => {
                  setMode(v as "login" | "register");
                  setError(null);
                }}
                className="mt-6"
              >
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="login" className="text-[13px]">
                    <LogIn className="me-1.5 h-4 w-4" aria-hidden />
                    כניסה
                  </TabsTrigger>
                  <TabsTrigger value="register" className="text-[13px]">
                    <UserPlus className="me-1.5 h-4 w-4" aria-hidden />
                    הרשמה
                  </TabsTrigger>
                </TabsList>
                <TabsContent value="login" className="mt-5">
                  <form onSubmit={submit} className="grid gap-4" noValidate>
                    <div className="grid gap-1.5">
                      <Label htmlFor="auth-email" className="text-[13px]">
                        אימייל
                      </Label>
                      <Input
                        id="auth-email"
                        type="email"
                        dir="ltr"
                        autoComplete="email"
                        placeholder="you@example.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="h-11 text-start"
                      />
                    </div>
                    <div className="grid gap-1.5">
                      <Label htmlFor="auth-password" className="text-[13px]">
                        סיסמה
                      </Label>
                      <Input
                        id="auth-password"
                        type="password"
                        dir="ltr"
                        autoComplete="current-password"
                        placeholder="••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="h-11 text-start"
                      />
                    </div>
                    {error && (
                      <p role="alert" className="text-[13px] text-destructive rounded-lg bg-destructive/8 px-3 py-2">
                        {error}
                      </p>
                    )}
                    <Button type="submit" disabled={busy} className="h-11 w-full text-[14px] font-semibold">
                      {busy ? <Loader2 className="me-2 h-4 w-4 animate-spin" aria-hidden /> : null}
                      כניסה לחשבון
                    </Button>
                  </form>
                </TabsContent>
                <TabsContent value="register" className="mt-5">
                  <form onSubmit={submit} className="grid gap-4" noValidate>
                    <div className="grid gap-1.5">
                      <Label htmlFor="auth-name" className="text-[13px]">
                        שם מלא
                      </Label>
                      <Input
                        id="auth-name"
                        type="text"
                        autoComplete="name"
                        placeholder="לדוגמה: דנה לוי"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        className="h-11"
                      />
                    </div>
                    <div className="grid gap-1.5">
                      <Label htmlFor="auth-email-2" className="text-[13px]">
                        אימייל
                      </Label>
                      <Input
                        id="auth-email-2"
                        type="email"
                        dir="ltr"
                        autoComplete="email"
                        placeholder="you@example.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="h-11 text-start"
                      />
                    </div>
                    <div className="grid gap-1.5">
                      <Label htmlFor="auth-password-2" className="text-[13px]">
                        סיסמה (6 תווים לפחות)
                      </Label>
                      <Input
                        id="auth-password-2"
                        type="password"
                        dir="ltr"
                        autoComplete="new-password"
                        placeholder="••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="h-11 text-start"
                      />
                    </div>
                    {error && (
                      <p role="alert" className="text-[13px] text-destructive rounded-lg bg-destructive/8 px-3 py-2">
                        {error}
                      </p>
                    )}
                    <Button type="submit" disabled={busy} className="h-11 w-full text-[14px] font-semibold">
                      {busy ? <Loader2 className="me-2 h-4 w-4 animate-spin" aria-hidden /> : null}
                      יצירת חשבון
                    </Button>
                  </form>
                </TabsContent>
              </Tabs>

              <div className="my-5 flex items-center gap-3" aria-hidden>
                <div className="h-px flex-1 bg-border" />
                <span className="text-[11.5px] text-muted-foreground">או</span>
                <div className="h-px flex-1 bg-border" />
              </div>

              <Button
                type="button"
                variant="outline"
                onClick={startGuest}
                disabled={guestBusy}
                className="h-12 w-full border-mv-amber/45 bg-mv-amber/8 text-[14.5px] font-semibold hover:bg-mv-amber/15 hover:text-foreground"
              >
                {guestBusy ? (
                  <Loader2 className="me-2 h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <Sparkles className="me-2 h-4 w-4 text-mv-amber" aria-hidden />
                )}
                התחל מיד ללא הרשמה (מצב מקומי)
              </Button>
              <p className="mt-2.5 text-center text-[11.5px] leading-relaxed text-muted-foreground">
                הכל נשמר מיד על המכשיר שלך. אפשר לסנכרן לחשבון בכל רגע בהמשך.
              </p>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
