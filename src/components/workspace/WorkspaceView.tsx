"use client";

import { useEffect } from "react";
import { Loader2 } from "lucide-react";
import "katex/dist/katex.min.css";
import { TopBar } from "./TopBar";
import { ToolDock } from "./ToolDock";
import { PageDrawer } from "./PageDrawer";
import { CanvasStage } from "./CanvasStage";
import { TextToolbar } from "./TextToolbar";
import { LatexEditorModal } from "./LatexEditorModal";
import { AiKeyDialog } from "./AiKeyDialog";
import { BeautifyDialog } from "./BeautifyDialog";
import { getEngineInstance } from "@/engine/engineAccess";
import { useEditorStore } from "@/store/useEditorStore";
import { useAppStore } from "@/store/useAppStore";
import { insertImageElement } from "@/services/media";
import { toast } from "sonner";

export function WorkspaceView() {
  const openNotebookId = useAppStore((s) => s.openNotebookId);
  const loading = useEditorStore((s) => s.loading);
  const loaded = useEditorStore((s) => s.loaded);
  const focusMode = useEditorStore((s) => s.focusMode);

  // Open / close the notebook document
  useEffect(() => {
    if (openNotebookId) {
      void useEditorStore.getState().open(openNotebookId);
    }
    return () => {
      useEditorStore.getState().close();
    };
  }, [openNotebookId]);

  // Global keyboard shortcuts (editor scope)
  useEffect(() => {
    const isTyping = (target: EventTarget | null): boolean => {
      const el = target as HTMLElement | null;
      if (!el) return false;
      return (
        el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const store = useEditorStore.getState();
      const engine = getEngineInstance();

      if (e.key === " " && !isTyping(e.target)) {
        e.preventDefault();
        engine?.setSpaceDown(true);
        return;
      }
      if (e.key === "Shift") {
        engine?.setShiftHeld(true);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) store.redo();
        else store.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        store.redo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "0") {
        e.preventDefault();
        engine?.fitWidthActivePage();
        return;
      }
      if (isTyping(e.target)) return;

      switch (e.key.toLowerCase()) {
        case "p":
          store.setTool("pen");
          break;
        case "h":
          store.setTool("highlighter");
          break;
        case "e":
          store.setTool("eraser");
          break;
        case "l":
          store.setTool("lasso");
          break;
        case "t":
          store.setTool("text");
          break;
        case "m":
          store.setTool("latex");
          toast("בחר מקום לנוסחה", { description: "לחיצה על הדף תפתח את עורך הנוסחאות" });
          break;
        case "s":
          store.setTool("shapes");
          break;
        case "f":
          store.setFocusMode(!store.focusMode);
          break;
        case "delete":
        case "backspace":
          if (store.selection) {
            e.preventDefault();
            store.deleteSelection();
          }
          break;
        case "escape":
          if (store.focusMode) store.setFocusMode(false);
          else if (store.selection) store.setSelection(null);
          break;
        default:
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const engine = getEngineInstance();
      if (e.key === " ") engine?.setSpaceDown(false);
      if (e.key === "Shift") engine?.setShiftHeld(false);
    };

    const onPaste = async (e: ClipboardEvent) => {
      const store = useEditorStore.getState();
      if (!store.activePageId) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          e.preventDefault();
          const file = item.getAsFile();
          if (!file) return;
          const engine = getEngineInstance();
          const cam = engine?.camera;
          const center = cam
            ? cam.screenToWorld(cam.viewportWidth / 2, cam.viewportHeight / 2)
            : { x: 397, y: 300 };
          const rects = engine?.pageRects ?? [];
          const page = store.pages.find((p) => p.id === store.activePageId);
          const index = store.pages.findIndex((p) => p.id === store.activePageId);
          const rect = rects[index];
          if (page && rect) {
            await insertImageElement(file, page.id, center.x - rect.x, center.y - rect.y);
            toast.success("התמונה הודבקה בעמוד");
          }
          return;
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("paste", onPaste);
    };
  }, []);

  if (loading || (!loaded && openNotebookId)) {
    return (
      <div className="flex h-screen w-full flex-col items-center justify-center gap-4 bg-desk">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden />
        <p className="text-[13px] text-muted-foreground">פותח את המחברת…</p>
      </div>
    );
  }

  if (!openNotebookId) return null;

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-desk">
      {!focusMode && <TopBar />}
      <div className="relative min-h-0 flex-1">
        <CanvasStage />
        {!focusMode && <ToolDock />}
        {!focusMode && <PageDrawer />}
        <TextToolbar />
      </div>
      <LatexEditorModal />
      <AiKeyDialog />
      <BeautifyDialog />
    </div>
  );
}
