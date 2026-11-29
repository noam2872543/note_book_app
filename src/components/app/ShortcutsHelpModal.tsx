"use client";

import { Keyboard } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SHORTCUTS_HELP } from "@/lib/constants";
import { useAppStore } from "@/store/useAppStore";

/** Help window (?) listing every keyboard shortcut. */
export function ShortcutsHelpModal() {
  const open = useAppStore((s) => s.helpOpen);
  const setOpen = useAppStore((s) => s.setHelpOpen);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-start">
            <Keyboard className="h-5 w-5 text-mv-forest" aria-hidden />
            קיצורי מקלדת
          </DialogTitle>
          <DialogDescription className="text-start">
            כל הקיצורים שמזרזים את העבודה בסטודיו הכתיבה
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[55vh] overflow-y-auto mv-scroll">
          <table className="w-full text-[13px]">
            <tbody className="divide-y divide-border">
              {SHORTCUTS_HELP.map((s) => (
                <tr key={s.keys} className="hover:bg-accent/50">
                  <td className="py-2 pe-3 align-middle">
                    <kbd
                      className="inline-block rounded-md border border-border bg-secondary px-2 py-0.5 font-mono text-[11.5px] font-semibold"
                      dir="ltr"
                    >
                      {s.keys}
                    </kbd>
                  </td>
                  <td className="py-2 text-muted-foreground">{s.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DialogContent>
    </Dialog>
  );
}
