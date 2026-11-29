"use client";

import { useState } from "react";
import { KeyRound, Trash2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAppStore } from "@/store/useAppStore";
import { getStoredAiKey, storeAiKey } from "@/services/aiClient";
import { toast } from "sonner";

/**
 * Personal API-key settings — shown when the server has no AI configuration
 * (AI_NOT_CONFIGURED). The key is saved locally on the user's device and sent
 * with each AI request; nothing is stored on the server.
 */
export function AiKeyDialog() {
  const open = useAppStore((s) => s.aiSettingsOpen);
  const setOpen = useAppStore((s) => s.setAiSettingsOpen);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md" dir="rtl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-[15px]">
            <KeyRound className="h-4.5 w-4.5 text-mv-forest" aria-hidden />
            הגדרות AI — מפתח API אישי
          </DialogTitle>
          <DialogDescription className="text-[12.5px] leading-relaxed">
            כדי להשתמש בזיהוי כתב היד ובייפוי הדף יש להזין מפתח API תואם OpenAI (למשל OpenAI,
            Gemini בממשק התואם, או שרת מקומי). המפתח נשמר רק במכשיר שלכם ונשלח עם כל בקשה — הוא אינו
            מאוחסן בשרת.
          </DialogDescription>
        </DialogHeader>
        {/* KeyForm mounts fresh on every dialog open (Radix unmounts closed
            content), so its state initializes from storage without effects. */}
        <KeyForm onClose={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function KeyForm({ onClose }: { onClose: () => void }) {
  const [draft, setDraft] = useState(() => getStoredAiKey() ?? "");
  const [hasKey, setHasKey] = useState(() => !!getStoredAiKey());

  function save() {
    if (!draft.trim()) {
      toast.error("הזינו מפתח API כדי לשמור");
      return;
    }
    storeAiKey(draft);
    setHasKey(true);
    toast.success("מפתח ה-API נשמר במכשיר");
    onClose();
  }

  function clearKey() {
    storeAiKey(null);
    setDraft("");
    setHasKey(false);
    toast.success("המפתח נמחק מהמכשיר");
  }

  return (
    <>
      <div className="py-1">
        <Input
          dir="ltr"
          type="password"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="sk-..."
          aria-label="מפתח API"
          autoComplete="off"
          spellCheck={false}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
          }}
        />
        <p className="pt-2 text-[11px] leading-relaxed text-muted-foreground">
          {hasKey ? "קיים מפתח שמור במכשיר. הזנת מפתח חדש תחליף אותו." : "אין מפתח שמור עדיין."}
        </p>
      </div>

      <DialogFooter className="gap-2 sm:justify-between">
        {hasKey && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={clearKey}
            className="gap-1.5 text-destructive hover:text-destructive"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
            מחק מפתח
          </Button>
        )}
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            ביטול
          </Button>
          <Button type="button" size="sm" onClick={save} className="bg-mv-forest hover:bg-mv-forest-hover">
            שמור מפתח
          </Button>
        </div>
      </DialogFooter>
    </>
  );
}
