"use client";

import { useCallback, useEffect, useState } from "react";
import { PenLine, Loader2, Upload, CloudOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { SessionUser } from "@/engine/types";
import { useAppStore } from "@/store/useAppStore";
import { getMeta } from "@/db/localDb";
import { syncEngine } from "@/services/sync";
import { AuthScreen } from "@/components/app/AuthScreen";
import { LibraryView } from "@/components/library/LibraryView";
import { WorkspaceView } from "@/components/workspace/WorkspaceView";
import { CommandPalette } from "@/components/palette/CommandPalette";
import { ShortcutsHelpModal } from "@/components/app/ShortcutsHelpModal";
import { toast } from "sonner";

function BootSplash() {
  return (
    <div className="h-screen w-full flex flex-col items-center justify-center gap-4 bg-background">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-mv-forest text-primary-foreground mv-card-shadow">
        <PenLine className="h-7 w-7" aria-hidden />
      </div>
      <div className="text-lg font-extrabold tracking-tight">MV</div>
      <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden />
    </div>
  );
}

export function MVApp() {
  const booted = useAppStore((s) => s.booted);
  const view = useAppStore((s) => s.view);
  const [migrateUser, setMigrateUser] = useState<SessionUser | null>(null);
  const [migrating, setMigrating] = useState(false);

  // ---------- Boot sequence ----------
  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Sync theme store with the pre-hydration script choice
      try {
        const saved = localStorage.getItem("mv-theme");
        if (saved === "dark" || saved === "light") {
          useAppStore.getState().setTheme(saved, false);
        }
      } catch {
        // storage unavailable
      }

      try {
        const { authApi } = await import("@/services/api");
        const { user } = await authApi.me();
        if (cancelled) return;
        useAppStore.getState().setUser(user);
        syncEngine.start();
        await syncEngine.fullPull();
        // Brand-new account with no data yet? Give it the demo library.
        const seeded = await getMeta(`seeded:${user.id}`);
        if (!seeded) {
          const { localDb } = await import("@/db/localDb");
          const count = await localDb.notebooks.where("ownerKey").equals(user.id).count();
          if (count === 0) {
            const { ensureDemoContent } = await import("@/lib/seed");
            await ensureDemoContent(user.id);
          } else {
            const { setMeta } = await import("@/db/localDb");
            await setMeta(`seeded:${user.id}`, new Date().toISOString());
          }
        }
        if (!cancelled) useAppStore.getState().setView("library");
      } catch {
        // Not logged in — check for an existing guest session
        if (cancelled) return;
        try {
          const guestStarted = await getMeta("guestStarted");
          if (guestStarted) {
            useAppStore.getState().setGuestActive(true);
            useAppStore.getState().setView("library");
          }
        } catch {
          // stay on auth screen
        }
      } finally {
        if (!cancelled) useAppStore.getState().setBooted(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Global shortcuts: Ctrl+K command palette, ? help (when not typing)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        useAppStore.getState().setCommandPaletteOpen(!useAppStore.getState().commandPaletteOpen);
      } else if (e.key === "?" && !typing) {
        e.preventDefault();
        useAppStore.getState().setHelpOpen(true);
      } else if (e.key === "Escape") {
        if (useAppStore.getState().commandPaletteOpen) {
          useAppStore.getState().setCommandPaletteOpen(false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleAuthenticated = useCallback((user: SessionUser) => {
    const store = useAppStore.getState();
    store.setUser(user);
    syncEngine.start();
    if (store.guestActive) {
      // A guest with local content just logged in — offer account migration.
      setMigrateUser(user);
    } else {
      (async () => {
        await syncEngine.fullPull();
        const seeded = await getMeta(`seeded:${user.id}`);
        if (!seeded) {
          const { localDb } = await import("@/db/localDb");
          const count = await localDb.notebooks.where("ownerKey").equals(user.id).count();
          if (count === 0) {
            const { ensureDemoContent } = await import("@/lib/seed");
            await ensureDemoContent(user.id);
          }
        }
        useAppStore.getState().setView("library");
      })();
    }
  }, []);

  const confirmMigration = useCallback(async () => {
    if (!migrateUser || migrating) return;
    setMigrating(true);
    try {
      const { migrateGuestDataToUser } = await import("@/lib/seed");
      const count = await migrateGuestDataToUser(migrateUser.id);
      await syncEngine.flush();
      useAppStore.getState().setGuestActive(false);
      useAppStore.getState().setView("library");
      toast.success("המחברות המקומיות הועלו לחשבון בהצלחה", { description: `${count} פריטים סונכרנו` });
    } catch (err) {
      console.error("migration failed", err);
      toast.error("העלאת המחברות נכשלה", { description: "אפשר לנסות שוב מאוחר יותר" });
      useAppStore.getState().setView("library");
    } finally {
      setMigrating(false);
      setMigrateUser(null);
    }
  }, [migrateUser, migrating]);

  const skipMigration = useCallback(() => {
    if (migrating) return;
    (async () => {
      await syncEngine.fullPull();
      useAppStore.getState().setGuestActive(false);
      useAppStore.getState().setView("library");
    })();
    setMigrateUser(null);
  }, [migrating]);

  if (!booted) {
    return <BootSplash />;
  }

  return (
    <>
      {view === "auth" ? (
        <AuthScreen onAuthenticated={handleAuthenticated} />
      ) : view === "library" ? (
        <LibraryView />
      ) : (
        <WorkspaceView />
      )}
      <CommandPalette />
      <ShortcutsHelpModal />

      <Dialog open={migrateUser !== null} onOpenChange={(open) => !open && skipMigration()}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-start">
              <Upload className="h-5 w-5 text-mv-forest" aria-hidden />
              העלאת המחברות המקומיות לחשבון?
            </DialogTitle>
            <DialogDescription className="text-start leading-relaxed">
              מצאנו מחברות שנוצרו במצב אורח. אפשר להעלות אותן לחשבון
              {" "}
              <span dir="ltr" className="font-medium">{migrateUser?.email}</span>
              {" "}
              כדי שיסונכרנו בין כל המכשירים.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:justify-start">
            <Button onClick={confirmMigration} disabled={migrating} className="font-semibold">
              {migrating ? <Loader2 className="me-2 h-4 w-4 animate-spin" aria-hidden /> : null}
              כן, העלה לחשבון
            </Button>
            <Button variant="outline" onClick={skipMigration} disabled={migrating}>
              <CloudOff className="me-2 h-4 w-4" aria-hidden />
              לא כרגע
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
