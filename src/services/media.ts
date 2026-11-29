"use client";

import type { ElementData } from "@/engine/types";
import { useEditorStore } from "@/store/useEditorStore";
import { useAppStore } from "@/store/useAppStore";
import { assetsApi } from "./api";
import { toast } from "sonner";

/** Compresses an image to max 2048px on the long edge (WebP 0.85). */
export async function compressImageFile(
  file: Blob
): Promise<{ dataUrl: string; width: number; height: number }> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("קובץ תמונה לא תקין"));
      el.src = bitmapUrl;
    });
    const long = Math.max(img.naturalWidth, img.naturalHeight);
    const scale = long > 2048 ? 2048 / long : 1;
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas unavailable");
    ctx.drawImage(img, 0, 0, w, h);
    let dataUrl = canvas.toDataURL("image/webp", 0.85);
    if (dataUrl.length < 32) {
      dataUrl = canvas.toDataURL("image/jpeg", 0.88);
    }
    return { dataUrl, width: w, height: h };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [meta, base64] = dataUrl.split(",");
  const mime = meta.match(/data:(.*?);/)?.[1] ?? "image/webp";
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/** Inserts an image element centered near a point on a page. */
export async function insertImageElement(
  file: Blob,
  pageId: string,
  x: number,
  y: number
): Promise<ElementData | null> {
  const store = useEditorStore.getState();
  const content = store.content[pageId];
  if (!content) return null;
  try {
    const { dataUrl, width, height } = await compressImageFile(file);
    let src = dataUrl;
    const user = useAppStore.getState().user;
    if (user) {
      try {
        const res = await assetsApi.upload(dataUrlToBlob(dataUrl), "image.webp");
        src = res.url;
      } catch {
        // Offline or upload failure — keep the local data URL
        src = dataUrl;
      }
    }
    const maxW = 420;
    const scale = Math.min(1, maxW / width, 560 / height);
    const elW = Math.max(40, width * scale);
    const elH = Math.max(40, height * scale);
    const el = store.createElement(pageId, "image", x - elW / 2, y - elH / 2, {
      type: "image",
      src,
      naturalWidth: width,
      naturalHeight: height,
    });
    const patched: ElementData = { ...el, width: elW, height: elH };
    store.updateElementLive(patched);
    return patched;
  } catch (err) {
    console.error("image insert failed", err);
    toast.error("הוספת התמונה נכשלה");
    return null;
  }
}
