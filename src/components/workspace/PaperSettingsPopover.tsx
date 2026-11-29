"use client";

import type { ReactNode } from "react";
import { BookOpenText } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { PaperTint, PaperType } from "@/engine/types";
import { PAPER_TINTS, PAPER_TYPE_OPTIONS } from "@/lib/constants";
import { useEditorStore } from "@/store/useEditorStore";
import { toast } from "sonner";

/** Template & tint switcher for the current page (and optionally new pages default). */
export function PaperSettingsMenu({ children }: { children: ReactNode }) {
  const activePageId = useEditorStore((s) => s.activePageId);
  const pages = useEditorStore((s) => s.pages);
  const notebook = useEditorStore((s) => s.notebook);
  const updatePageConfig = useEditorStore((s) => s.updatePageConfig);
  const activePage = pages.find((p) => p.id === activePageId);

  async function setTemplate(type: PaperType) {
    if (!activePage) return;
    await updatePageConfig(activePage.id, { paperType: type, updatedAt: new Date().toISOString() });
    toast.success("תבנית הדף עודכנה");
  }

  async function setTint(tint: PaperTint) {
    if (!activePage) return;
    await updatePageConfig(activePage.id, { paperTint: tint, updatedAt: new Date().toISOString() });
    toast.success("גוון הנייר עודכן");
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="flex items-center gap-1.5 text-[12px]">
          <BookOpenText className="h-3.5 w-3.5" aria-hidden />
          תבנית וגוון לעמוד הנוכחי
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <div className="px-1 pb-1 text-[11px] font-semibold text-muted-foreground">תבנית</div>
        {PAPER_TYPE_OPTIONS.map((opt) => (
          <DropdownMenuItem
            key={opt.id}
            onClick={() => void setTemplate(opt.id)}
            className={`gap-2 text-[13px] ${activePage?.paperType === opt.id ? "font-semibold text-mv-forest" : ""}`}
          >
            {opt.label}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <div className="px-1 pb-1 text-[11px] font-semibold text-muted-foreground">גוון נייר</div>
        <div className="grid grid-cols-4 gap-1.5 px-1.5 pb-1.5">
          {(Object.keys(PAPER_TINTS) as PaperTint[]).map((tint) => (
            <button
              key={tint}
              type="button"
              onClick={() => void setTint(tint)}
              aria-label={PAPER_TINTS[tint].label}
              aria-pressed={activePage?.paperTint === tint}
              className={`flex h-11 flex-col items-center justify-center gap-1 rounded-lg border transition-colors ${
                activePage?.paperTint === tint
                  ? "border-mv-forest bg-mv-forest-highlight"
                  : "border-border hover:bg-accent"
              }`}
            >
              <span
                className="h-5 w-7 rounded-sm border border-border"
                style={{ background: PAPER_TINTS[tint].fill }}
                aria-hidden
              />
              <span className="text-[9.5px] leading-none">{PAPER_TINTS[tint].label}</span>
            </button>
          ))}
        </div>
        <DropdownMenuSeparator />
        <p className="px-2 py-1 text-[11px] leading-relaxed text-muted-foreground">
          הגדרות ברירת המחדל של המחברת ניתן לשנות מעיצוב הכריכה בספרייה.
          {notebook ? "" : ""}
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
