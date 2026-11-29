import type { BBox, ElementData, EraserMode, PenType, ShapeKind, StrokeData, StrokeShape, ToolType } from "./types";
import { Camera, type WorldRect } from "./camera";
import { renderPaperTemplate } from "./paperRenderer";
import { drawStroke, StrokeBuffer } from "./strokeRenderer";
import {
  HOLD_TO_SNAP_MS,
  recognizeShape,
  shapeFromDrag,
} from "./shapeRecognizer";
import {
  bboxesIntersect,
  circleSegmentIntersections,
  inflateBBox,
  pointInPolygon,
  pointToPolylineDistance,
} from "./geometry";
import { computeBBox } from "@/db/rows";
import { DESK_COLORS, ZOOM_RANGE } from "@/lib/constants";

// ============================================================================
// WorkspaceEngine — the synchronized 4-layer canvas engine.
// Layer 0 bgCanvas (paper) / Layer 1 inkCanvas (committed strokes) /
// Layer 2 liveCanvas (active stroke, lasso, laser) / Layer 3 DOM overlay
// (managed by React; the engine only drives its camera transform).
//
// No React dependencies: state flows in through config callbacks, mutations
// flow out through engine callbacks.
// ============================================================================

export interface ToolStateSnapshot {
  tool: ToolType;
  penType: PenType;
  color: string;
  strokeWidth: number;
  opacity: number;
  highlighterColor: string;
  eraserMode: EraserMode;
  eraserSize: number;
  shapeKind: ShapeKind;
  stylusOnly: boolean;
}

export interface EnginePage {
  id: string;
  width: number;
  height: number;
  paperType: string;
  paperTint: string;
  backgroundDataUrl: string | null;
  direction: "rtl" | "ltr";
}

export interface EngineCallbacks {
  getToolState: () => ToolStateSnapshot;
  getPages: () => EnginePage[];
  getPageContent: (pageId: string) => { strokes: StrokeData[]; elements: ElementData[] } | undefined;
  onCommitStroke: (stroke: StrokeData) => void;
  onSnapStroke: (original: StrokeData, snapped: StrokeData) => void;
  onEraseStrokes: (strokes: StrokeData[]) => void;
  onEraseSplit: (removals: string[], additions: StrokeData[]) => void;
  onCreateTextAt: (pageId: string, x: number, y: number) => void;
  onOpenLatexAt: (pageId: string, x: number, y: number) => void;
  onCreateStickyAt: (pageId: string, x: number, y: number) => void;
  onSelectionDone: (strokeIds: string[], elementIds: string[]) => void;
  onElementTap: (worldX: number, worldY: number, isDoubleTap: boolean) => void;
  onClearSelection: () => void;
  onBeginTransform: () => void;
  onLiveMove: (dx: number, dy: number) => void;
  onLiveScale: (cx: number, cy: number, sx: number, sy: number) => void;
  onLiveRotate: (cx: number, cy: number, dAngle: number) => void;
  onEndTransform: (label: string) => void;
  onZoomChange: (zoom: number) => void;
  onActivePageChange: (pageId: string) => void;
  onPasteAt: (pageId: string, x: number, y: number) => void;
  getTheme: () => "light" | "dark";
}

type PointerMode =
  | "idle"
  | "drawing"
  | "erasing"
  | "lassoing"
  | "moving"
  | "scaling"
  | "rotating"
  | "shaping"
  | "laser"
  | "panning"
  | "pinching";

interface LaserPoint {
  x: number;
  y: number;
  pageId: string;
  t: number;
}

export const PAGE_GAP = 28;
const LASER_FADE_MS = 1500;
const HANDLE_HIT_PX = 18;

export class WorkspaceEngine {
  readonly camera = new Camera();
  private dpr = Math.min(typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1, 3);
  private container: HTMLElement;
  private bg: HTMLCanvasElement;
  private ink: HTMLCanvasElement;
  private live: HTMLCanvasElement;
  private overlay: HTMLElement;
  private bgCtx: CanvasRenderingContext2D;
  private inkCtx: CanvasRenderingContext2D;
  private liveCtx: CanvasRenderingContext2D;
  private cb: EngineCallbacks;

  private rafId: number | null = null;
  private dirty = { bg: true, ink: true, live: true };
  private destroyed = false;

  pageRects: WorldRect[] = [];
  private bgImages = new Map<string, HTMLImageElement>();

  /** Reusable offscreen buffer — variable-width / translucent strokes render
   *  at full opacity inside it and composite in one piece, so transparent ink
   *  can never develop dark "beads" at segment joints. */
  private strokeBuffer = new StrokeBuffer();

  // ---- pointer state ----
  private mode: PointerMode = "idle";
  private pointers = new Map<number, { x: number; y: number }>();
  private activePointerId: number | null = null;
  private spaceDown = false;
  private lastPenTime = 0;

  // drawing
  private currentStroke: StrokeData | null = null;
  private currentPointerType: string = "mouse";
  private simPressure = 0.5;
  private lastPointTime = 0;
  private shiftHeld = false;
  private snapTimer: ReturnType<typeof setTimeout> | null = null;
  private snappedShape: {
    anchor: [number, number];
    baseVec: [number, number];
    shape: { kind: ShapeKind; closed: boolean };
    points: number[][];
    originalPoints: number[][];
    pageId: string;
  } | null = null;
  private straightenEligibleSince: number | null = null;

  // eraser
  private erasedStrokes: StrokeData[] = [];
  private erasedRemovals: Set<string> = new Set();
  private erasedAdditions: StrokeData[] = [];
  private eraseAccum = 0;

  // lasso
  private lassoPath: number[][] = [];
  private selectionBox: BBox | null = null;

  // transform
  private transformStart: { x: number; y: number } | null = null;
  private scaleAnchor: [number, number] | null = null;
  private rotateStartAngle = 0;
  private moveStartBox: BBox | null = null;

  // shapes
  private shapeDragStart: { x: number; y: number; pageId: string } | null = null;

  // laser
  private laserPoints: LaserPoint[] = [];
  private laserLoopActive = false;

  // pan
  private panStart: { x: number; y: number; camX: number; camY: number } | null = null;

  // pinch
  private pinchStart: { dist: number; zoom: number; cx: number; cy: number; camX: number; camY: number } | null = null;

  // hover cursor
  private hoverPos: { x: number; y: number } | null = null;

  constructor(
    container: HTMLElement,
    bg: HTMLCanvasElement,
    ink: HTMLCanvasElement,
    live: HTMLCanvasElement,
    overlay: HTMLElement,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.bg = bg;
    this.ink = ink;
    this.live = live;
    this.overlay = overlay;
    this.cb = callbacks;
    this.bgCtx = bg.getContext("2d")!;
    this.inkCtx = ink.getContext("2d")!;
    this.liveCtx = live.getContext("2d")!;

    this.camera.onChange = () => this.onCameraChanged();

    this.attachListeners();
    this.resize();
    this.relayout();
  }

  // ------------------------------------------------------------------ public
  destroy(): void {
    this.destroyed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.detachListeners();
    this.bgImages.clear();
  }

  resize(): void {
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    for (const canvas of [this.bg, this.ink, this.live]) {
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      canvas.width = Math.floor(w * this.dpr);
      canvas.height = Math.floor(h * this.dpr);
    }
    this.camera.setViewport(w, h);
    this.markAllDirty();
  }

  relayout(): void {
    const pages = this.cb.getPages();
    const rects: WorldRect[] = [];
    let y = 0;
    let maxW = 0;
    for (const page of pages) {
      rects.push({ x: 0, y, width: page.width, height: page.height });
      y += page.height + PAGE_GAP;
      maxW = Math.max(maxW, page.width);
    }
    this.pageRects = rects;
    this.camera.setContentSize(maxW, Math.max(0, y - PAGE_GAP));
    this.loadBgImages(pages);
    this.markAllDirty();
  }

  markAllDirty(): void {
    this.dirty = { bg: true, ink: true, live: true };
    this.scheduleRender();
  }

  inkDirty(): void {
    this.dirty.ink = true;
    this.scheduleRender();
  }

  bgDirty(): void {
    this.dirty.bg = true;
    this.scheduleRender();
  }

  liveDirty(): void {
    this.dirty.live = true;
    this.scheduleRender();
  }

  setSelectionBox(box: BBox | null): void {
    this.selectionBox = box;
    this.liveDirty();
  }

  /**
   * Eyedropper support — reads the composited pixel (paper + ink + live) at
   * client coordinates and returns it as a #RRGGBB hex string.
   */
  samplePixelAtClient(clientX: number, clientY: number): string | null {
    const r = this.rect;
    const x = Math.round((clientX - r.left) * this.dpr);
    const y = Math.round((clientY - r.top) * this.dpr);
    if (x < 0 || y < 0 || x >= this.ink.width || y >= this.ink.height) return null;
    const c = document.createElement("canvas");
    c.width = 1;
    c.height = 1;
    const cx = c.getContext("2d", { willReadFrequently: true });
    if (!cx) return null;
    cx.drawImage(this.bg, x, y, 1, 1, 0, 0, 1, 1);
    cx.drawImage(this.ink, x, y, 1, 1, 0, 0, 1, 1);
    cx.drawImage(this.live, x, y, 1, 1, 0, 0, 1, 1);
    const d = cx.getImageData(0, 0, 1, 1).data;
    if (d[3] === 0) return null;
    const toHex = (n: number): string => n.toString(16).padStart(2, "0");
    return `#${toHex(d[0])}${toHex(d[1])}${toHex(d[2])}`.toUpperCase();
  }

  /** Fits the given page into view (Ctrl+0 / page navigation). */
  focusPage(pageId: string, mode: "fit" | "center" = "center"): void {
    const index = this.cb.getPages().findIndex((p) => p.id === pageId);
    const rect = this.pageRects[index];
    if (!rect) return;
    if (mode === "fit") {
      const zoom = this.camera.clampZoom(this.camera.viewportWidth / (rect.width + 80));
      const scaledH = rect.height * zoom;
      const y = scaledH > this.camera.viewportHeight ? 0 : (this.camera.viewportHeight - scaledH) / 2;
      this.camera.animateTo(
        { zoom, x: (this.camera.viewportWidth - rect.width * zoom) / 2, y },
        320
      );
    } else {
      this.camera.centerRect(rect);
    }
  }

  fitWidthActivePage(): void {
    const pages = this.cb.getPages();
    const rect = this.pageRects[pages.findIndex((p) => p.id === this.activePageUnderCenter())] ?? this.pageRects[0];
    if (rect) this.focusPageOfRect(rect, "fit");
  }

  private focusPageOfRect(rect: WorldRect, mode: "fit" | "center"): void {
    if (mode === "fit") {
      const zoom = this.camera.clampZoom(this.camera.viewportWidth / (rect.width + 60));
      const scaledH = rect.height * zoom;
      // Tall pages: top-align instead of centering (keeps the page top visible)
      const y = scaledH > this.camera.viewportHeight ? 0 : (this.camera.viewportHeight - scaledH) / 2;
      this.camera.animateTo(
        {
          zoom,
          x: (this.camera.viewportWidth - rect.width * zoom) / 2,
          y,
        },
        280
      );
    } else {
      this.camera.centerRect(rect);
    }
  }

  setSpaceDown(down: boolean): void {
    this.spaceDown = down;
  }

  setShiftHeld(held: boolean): void {
    this.shiftHeld = held;
  }

  activePageUnderCenter(): string | null {
    const pages = this.cb.getPages();
    if (pages.length === 0) return null;
    const cx = this.camera.viewportWidth / 2;
    const cy = this.camera.viewportHeight / 2;
    const world = this.camera.screenToWorld(cx, cy);
    for (let i = 0; i < this.pageRects.length; i += 1) {
      const r = this.pageRects[i];
      if (world.x >= r.x && world.x <= r.x + r.width && world.y >= r.y && world.y <= r.y + r.height) {
        return pages[i].id;
      }
    }
    // nearest page by vertical distance
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < this.pageRects.length; i += 1) {
      const r = this.pageRects[i];
      const d = world.y < r.y ? r.y - world.y : world.y > r.y + r.height ? world.y - (r.y + r.height) : 0;
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return pages[best]?.id ?? null;
  }

  // ------------------------------------------------------------------ private
  private attachListeners(): void {
    this.live.addEventListener("pointerdown", this.onPointerDown);
    window.addEventListener("pointermove", this.onPointerMove, { passive: false });
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("pointercancel", this.onPointerUp);
    this.container.addEventListener("wheel", this.onWheel, { passive: false });
  }

  private detachListeners(): void {
    this.live.removeEventListener("pointerdown", this.onPointerDown);
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("pointerup", this.onPointerUp);
    window.removeEventListener("pointercancel", this.onPointerUp);
    this.container.removeEventListener("wheel", this.onWheel);
  }

  private onCameraChanged(): void {
    this.markAllDirty();
    this.cb.onZoomChange(this.camera.zoom);
    const activeId = this.activePageUnderCenter();
    if (activeId) this.cb.onActivePageChange(activeId);
  }

  private loadBgImages(pages: EnginePage[]): void {
    for (const page of pages) {
      if (page.paperType === "pdf" && page.backgroundDataUrl && !this.bgImages.has(page.id)) {
        const img = new Image();
        img.onload = () => this.bgDirty();
        img.src = page.backgroundDataUrl;
        this.bgImages.set(page.id, img);
      }
    }
  }

  // ------------------------------------------------------------------ render
  private scheduleRender(): void {
    if (this.rafId !== null || this.destroyed) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      this.render();
    });
  }

  private render(): void {
    if (this.destroyed) return;
    if (this.dirty.bg) this.renderBg();
    if (this.dirty.ink) this.renderInk();
    if (this.dirty.live) this.renderLive();
    this.dirty = { bg: false, ink: false, live: false };
    this.applyOverlayTransform();
    if (this.mode === "laser" || this.laserPoints.length > 0) {
      this.continueLaserLoop();
    }
  }

  private worldTransform(ctx: CanvasRenderingContext2D): void {
    const cam = this.camera;
    ctx.setTransform(this.dpr * cam.zoom, 0, 0, this.dpr * cam.zoom, cam.x * this.dpr, cam.y * this.dpr);
  }

  /** World-space clip rect whose screen edges land exactly on device-pixel
   *  boundaries (snapped inwards), so the clipped ink edge can never
   *  anti-alias a single pixel onto the desk or the paper shadow. */
  private paperClipRect(r: WorldRect): WorldRect {
    const cam = this.camera;
    const k = cam.zoom * this.dpr;
    if (!(k > 0)) return r;
    const snapIn = (edge: number, pan: number, roundUp: boolean): number => {
      const device = edge * k + pan * this.dpr;
      const snapped = roundUp ? Math.ceil(device) : Math.floor(device);
      return (snapped - pan * this.dpr) / k;
    };
    const x1 = snapIn(r.x, cam.x, true);
    const x2 = snapIn(r.x + r.width, cam.x, false);
    const y1 = snapIn(r.y, cam.y, true);
    const y2 = snapIn(r.y + r.height, cam.y, false);
    return { x: x1, y: y1, width: Math.max(0, x2 - x1), height: Math.max(0, y2 - y1) };
  }

  private visiblePageIndices(): number[] {
    const cam = this.camera;
    const tl = cam.screenToWorld(0, 0);
    const br = cam.screenToWorld(cam.viewportWidth, cam.viewportHeight);
    const result: number[] = [];
    for (let i = 0; i < this.pageRects.length; i += 1) {
      const r = this.pageRects[i];
      if (r.x + r.width < tl.x || r.x > br.x || r.y + r.height < tl.y || r.y > br.y) continue;
      result.push(i);
    }
    return result;
  }

  private renderBg(): void {
    const ctx = this.bgCtx;
    const w = this.camera.viewportWidth;
    const h = this.camera.viewportHeight;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = DESK_COLORS[this.cb.getTheme()];
    ctx.fillRect(0, 0, w, h);

    const pages = this.cb.getPages();
    const pxScale = this.camera.zoom * this.dpr;
    this.worldTransform(ctx);
    for (const i of this.visiblePageIndices()) {
      const page = pages[i];
      if (!page) continue;
      const r = this.pageRects[i];
      // Paper shadow
      ctx.save();
      ctx.shadowColor = "rgba(20, 30, 25, 0.13)";
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = "#000";
      ctx.fillRect(r.x, r.y, r.width, r.height);
      ctx.restore();
      // Paper
      renderPaperTemplate({
        ctx,
        x: r.x,
        y: r.y,
        width: r.width,
        height: r.height,
        paperType: page.paperType as never,
        tint: page.paperTint as never,
        direction: page.direction,
        pxScale,
        image: this.bgImages.get(page.id) ?? null,
      });
    }
  }

  private renderInk(): void {
    const ctx = this.inkCtx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.camera.viewportWidth, this.camera.viewportHeight);
    this.worldTransform(ctx);
    const pages = this.cb.getPages();
    const tl = this.camera.screenToWorld(0, 0);
    const br = this.camera.screenToWorld(this.camera.viewportWidth, this.camera.viewportHeight);
    const view = { minX: tl.x, minY: tl.y, maxX: br.x, maxY: br.y };
    for (const i of this.visiblePageIndices()) {
      const page = pages[i];
      const content = page ? this.cb.getPageContent(page.id) : undefined;
      if (!content) continue;
      const r = this.pageRects[i];
      // Page-bounded clipping: committed ink can never paint outside the paper
      // rect. The clip is applied AFTER worldTransform so it tracks pan/zoom.
      const clip = this.paperClipRect(r);
      ctx.save();
      ctx.beginPath();
      ctx.rect(clip.x, clip.y, clip.width, clip.height);
      ctx.clip();
      ctx.translate(r.x, r.y);
      for (const stroke of content.strokes) {
        if (!bboxesIntersect(stroke.bbox, view)) continue;
        drawStroke({ ctx, stroke, buffer: this.strokeBuffer });
      }
      ctx.restore();
    }
  }

  private renderLive(): void {
    const ctx = this.liveCtx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.camera.viewportWidth, this.camera.viewportHeight);

    // Eraser hover circle
    if (this.hoverPos && (this.cb.getToolState().tool === "eraser" || this.mode === "erasing")) {
      const zoom = this.camera.zoom;
      const radius = this.cb.getToolState().eraserSize / 2 / zoom;
      const world = this.camera.screenToWorld(this.hoverPos.x, this.hoverPos.y);
      this.worldTransform(ctx);
      ctx.save();
      ctx.strokeStyle = "rgba(162, 73, 73, 0.75)";
      ctx.lineWidth = 1 / zoom;
      ctx.setLineDash([4 / zoom, 3 / zoom]);
      ctx.beginPath();
      ctx.arc(world.x, world.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    if (this.mode === "drawing" && this.currentStroke) {
      this.worldTransform(ctx);
      const index = this.cb.getPages().findIndex((p) => p.id === this.currentStroke!.pageId);
      const r = this.pageRects[index];
      if (r) {
        // Clip the live stroke to the page rect — writing past the paper edge
        // is cut sharply on the border while the stroke data is preserved.
        const clip = this.paperClipRect(r);
        ctx.save();
        ctx.beginPath();
        ctx.rect(clip.x, clip.y, clip.width, clip.height);
        ctx.clip();
        ctx.translate(r.x, r.y);
        drawStroke({ ctx, stroke: this.currentStroke, buffer: this.strokeBuffer });
        ctx.restore();
      }
    }

    if (this.mode === "shaping" && this.shapeDragStart && this.hoverPos) {
      this.worldTransform(ctx);
      const toolState = this.cb.getToolState();
      const start = this.shapeDragStart;
      const shapePageIndex = this.cb.getPages().findIndex((p) => p.id === start.pageId);
      const shapePageRect = this.pageRects[shapePageIndex];
      if (shapePageRect) {
        const world = this.camera.screenToWorld(this.hoverPos.x, this.hoverPos.y);
        const { points, closed } = shapeFromDrag({
          kind: toolState.shapeKind,
          ax: start.x,
          ay: start.y,
          bx: world.x,
          by: world.y,
          shift: this.shiftHeld,
        });
        ctx.save();
        // Shapes are clipped to the page exactly like ink strokes.
        const shapeClip = this.paperClipRect(shapePageRect);
        ctx.beginPath();
        ctx.rect(shapeClip.x, shapeClip.y, shapeClip.width, shapeClip.height);
        ctx.clip();
        ctx.strokeStyle = toolState.tool === "highlighter" ? toolState.highlighterColor : toolState.color;
        ctx.lineWidth = toolState.strokeWidth;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(points[0][0], points[0][1]);
        for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i][0], points[i][1]);
        if (closed) ctx.closePath();
        ctx.stroke();
        if (toolState.shapeKind === "arrow") {
          const p2 = points[points.length - 1];
          const p1 = points[points.length - 2] ?? points[0];
          const angle = Math.atan2(p2[1] - p1[1], p2[0] - p1[0]);
          const headLen = Math.max(10, toolState.strokeWidth * 3.4);
          ctx.beginPath();
          ctx.moveTo(p2[0] + Math.cos(angle + Math.PI * 0.82) * headLen, p2[1] + Math.sin(angle + Math.PI * 0.82) * headLen);
          ctx.lineTo(p2[0], p2[1]);
          ctx.lineTo(p2[0] + Math.cos(angle - Math.PI * 0.82) * headLen, p2[1] + Math.sin(angle - Math.PI * 0.82) * headLen);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    if (this.mode === "lassoing" && this.lassoPath.length > 0) {
      this.worldTransform(ctx);
      ctx.save();
      ctx.strokeStyle = "#1E3A2F";
      ctx.lineWidth = 1.4 / this.camera.zoom;
      ctx.setLineDash([6 / this.camera.zoom, 4 / this.camera.zoom]);
      ctx.fillStyle = "rgba(30, 58, 47, 0.08)";
      ctx.beginPath();
      ctx.moveTo(this.lassoPath[0][0], this.lassoPath[0][1]);
      for (let i = 1; i < this.lassoPath.length; i += 1) ctx.lineTo(this.lassoPath[i][0], this.lassoPath[i][1]);
      if (this.lassoPath.length > 2) {
        ctx.closePath();
        ctx.fill();
      }
      ctx.stroke();
      ctx.restore();
    }

    // Laser trail
    if (this.laserPoints.length > 0) {
      this.worldTransform(ctx);
      const now = performance.now();
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (let i = 0; i + 1 < this.laserPoints.length; i += 1) {
        const a = this.laserPoints[i];
        const b = this.laserPoints[i + 1];
        const age = now - b.t;
        if (age > LASER_FADE_MS) continue;
        const alpha = Math.max(0, 1 - age / LASER_FADE_MS);
        ctx.strokeStyle = `rgba(200, 50, 50, ${alpha * 0.9})`;
        ctx.lineWidth = 5 * alpha + 1.5;
        ctx.shadowColor = "rgba(220, 60, 60, 0.8)";
        ctx.shadowBlur = 12 * alpha;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      const lastLaser = this.laserPoints[this.laserPoints.length - 1];
      const age = now - lastLaser.t;
      if (age <= LASER_FADE_MS) {
        const alpha = Math.max(0, 1 - age / LASER_FADE_MS);
        ctx.fillStyle = `rgba(230, 70, 70, ${alpha})`;
        ctx.shadowColor = "rgba(230, 70, 70, 0.9)";
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(lastLaser.x, lastLaser.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private applyOverlayTransform(): void {
    const cam = this.camera;
    this.overlay.style.transformOrigin = "0 0";
    this.overlay.style.transform = `translate3d(${cam.x}px, ${cam.y}px, 0) scale(${cam.zoom})`;
  }

  private continueLaserLoop(): void {
    if (this.laserLoopActive || this.destroyed) return;
    this.laserLoopActive = true;
    const step = () => {
      this.laserLoopActive = false;
      if (this.destroyed) return;
      const now = performance.now();
      this.laserPoints = this.laserPoints.filter((p) => now - p.t < LASER_FADE_MS);
      this.dirty.live = true;
      if (this.laserPoints.length > 0) {
        this.scheduleRender();
      }
    };
    requestAnimationFrame(step);
  }

  // ------------------------------------------------------------------ input
  private get rect(): DOMRect {
    return this.container.getBoundingClientRect();
  }

  private screenFromEvent(e: PointerEvent): { x: number; y: number } {
    const r = this.rect;
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private pageAtWorld(wx: number, wy: number): { pageIndex: number; rect: WorldRect } | null {
    for (let i = 0; i < this.pageRects.length; i += 1) {
      const r = this.pageRects[i];
      if (wx >= r.x && wx <= r.x + r.width && wy >= r.y && wy <= r.y + r.height) {
        return { pageIndex: i, rect: r };
      }
    }
    // Near-miss: within 80 world units of a page
    let best: { pageIndex: number; rect: WorldRect; dist: number } | null = null;
    for (let i = 0; i < this.pageRects.length; i += 1) {
      const r = this.pageRects[i];
      const dx = wx < r.x ? r.x - wx : wx > r.x + r.width ? wx - (r.x + r.width) : 0;
      const dy = wy < r.y ? r.y - wy : wy > r.y + r.height ? wy - (r.y + r.height) : 0;
      const d = Math.hypot(dx, dy);
      if (d < 80 && (!best || d < best.dist)) best = { pageIndex: i, rect: r, dist: d };
    }
    return best ? { pageIndex: best.pageIndex, rect: best.rect } : null;
  }

  /** Exact hit test — strictly inside the page rect. Ink, shapes and element
   *  placement must use this so nothing ever starts outside the paper. */
  private exactPageAtWorld(wx: number, wy: number): { pageIndex: number; rect: WorldRect } | null {
    for (let i = 0; i < this.pageRects.length; i += 1) {
      const r = this.pageRects[i];
      if (wx >= r.x && wx <= r.x + r.width && wy >= r.y && wy <= r.y + r.height) {
        return { pageIndex: i, rect: r };
      }
    }
    return null;
  }

  private handleHit(screenX: number, screenY: number): "nw" | "ne" | "sw" | "se" | "rotate" | "inside" | null {
    const box = this.selectionBox;
    if (!box) return null;
    const zoom = this.camera.zoom;
    const tol = HANDLE_HIT_PX / zoom;
    const world = this.camera.screenToWorld(screenX, screenY);
    const pos: Record<"nw" | "ne" | "sw" | "se" | "rotate", [number, number]> = {
      nw: [box.minX, box.minY],
      ne: [box.maxX, box.minY],
      sw: [box.minX, box.maxY],
      se: [box.maxX, box.maxY],
      rotate: [(box.minX + box.maxX) / 2, box.minY - 30 / zoom],
    };
    for (const key of ["nw", "ne", "sw", "se", "rotate"] as const) {
      const [hx, hy] = pos[key];
      if (Math.abs(world.x - hx) < tol && Math.abs(world.y - hy) < tol) return key;
    }
    if (world.x >= box.minX && world.x <= box.maxX && world.y >= box.minY && world.y <= box.maxY) {
      return "inside";
    }
    return null;
  }

  private onPointerDown = (e: PointerEvent): void => {
    const screen = this.screenFromEvent(e);
    const toolState = this.cb.getToolState();

    // Prevent the browser's default focus-stealing (mousedown fires after
    // pointerdown and would blur freshly-focused overlay elements).
    e.preventDefault();

    if (e.pointerType === "pen") {
      this.lastPenTime = performance.now();
    }

    const penSeenRecently = performance.now() - this.lastPenTime < 1500;
    const isTouch = e.pointerType === "touch";

    // Palm rejection: while the pen is actively drawing, ignore touch entirely;
    // otherwise touch never draws while a pen was seen (stylus-only or recently).
    if (isTouch && penSeenRecently) {
      if (this.mode === "drawing") return; // resting palm — ignore
      this.pointers.set(e.pointerId, screen);
      this.mode = "panning";
      this.activePointerId = e.pointerId;
      this.panStart = { x: screen.x, y: screen.y, camX: this.camera.x, camY: this.camera.y };
      return;
    }

    this.pointers.set(e.pointerId, screen);

    // Two pointers → pinch-to-zoom (touch)
    if (this.pointers.size === 2) {
      this.cancelActiveGesture(false);
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      this.pinchStart = {
        dist,
        zoom: this.camera.zoom,
        cx: (a.x + b.x) / 2,
        cy: (a.y + b.y) / 2,
        camX: this.camera.x,
        camY: this.camera.y,
      };
      this.mode = "pinching";
      return;
    }

    if (isTouch && toolState.stylusOnly) {
      this.mode = "panning";
      this.activePointerId = e.pointerId;
      this.panStart = { x: screen.x, y: screen.y, camX: this.camera.x, camY: this.camera.y };
      return;
    }

    // Middle mouse or space+drag or pan tool → pan
    if (e.button === 1 || this.spaceDown || toolState.tool === "pan") {
      this.mode = "panning";
      this.activePointerId = e.pointerId;
      this.panStart = { x: screen.x, y: screen.y, camX: this.camera.x, camY: this.camera.y };
      return;
    }

    const world = this.camera.screenToWorld(screen.x, screen.y);
    const pageHit = this.pageAtWorld(world.x, world.y);
    const pages = this.cb.getPages();
    const pageId = pageHit ? pages[pageHit.pageIndex]?.id ?? null : null;
    // Exact hit — ink, shapes and element placement never start outside the paper.
    const exactHit = this.exactPageAtWorld(world.x, world.y);
    this.activePointerId = e.pointerId;
    this.currentPointerType = e.pointerType;
    this.shiftHeld = e.shiftKey;

    // Tool dispatch
    switch (toolState.tool) {
      case "pen":
      case "highlighter": {
        if (!exactHit) {
          // Pressing the desk background never begins a stroke — pan instead.
          this.mode = "panning";
          this.panStart = { x: screen.x, y: screen.y, camX: this.camera.x, camY: this.camera.y };
          return;
        }
        const pageX = world.x - exactHit.rect.x;
        const pageY = world.y - exactHit.rect.y;
        if (pageX < 0 || pageX > exactHit.rect.width || pageY < 0 || pageY > exactHit.rect.height) {
          this.mode = "panning";
          this.panStart = { x: screen.x, y: screen.y, camX: this.camera.x, camY: this.camera.y };
          return;
        }
        this.beginStroke(pages[exactHit.pageIndex].id, pageX, pageY, e, toolState);
        this.mode = "drawing";
        break;
      }
      case "eraser": {
        this.mode = "erasing";
        this.erasedStrokes = [];
        this.erasedRemovals = new Set();
        this.erasedAdditions = [];
        this.eraseAccum = 0;
        this.eraseAt(world.x, world.y, toolState);
        break;
      }
      case "lasso": {
        const hit = this.handleHit(screen.x, screen.y);
        if (hit === "inside") {
          this.mode = "moving";
          this.transformStart = screen;
          this.cb.onBeginTransform();
        } else if (hit === "nw" || hit === "ne" || hit === "sw" || hit === "se") {
          const box = this.selectionBox!;
          this.mode = "scaling";
          this.scaleAnchor =
            hit === "nw" ? [box.maxX, box.maxY] : hit === "ne" ? [box.minX, box.maxY] : hit === "sw" ? [box.maxX, box.minY] : [box.minX, box.minY];
          this.transformStart = screen;
          this.moveStartBox = { ...box };
          this.cb.onBeginTransform();
        } else if (hit === "rotate") {
          const box = this.selectionBox!;
          const cx = (box.minX + box.maxX) / 2;
          const cy = (box.minY + box.maxY) / 2;
          this.mode = "rotating";
          this.rotateStartAngle = Math.atan2(world.y - cy, world.x - cx);
          this.cb.onBeginTransform();
        } else {
          this.mode = "lassoing";
          this.lassoPath = [[world.x, world.y]];
        }
        break;
      }
      case "shapes": {
        if (!exactHit) {
          this.mode = "panning";
          this.panStart = { x: screen.x, y: screen.y, camX: this.camera.x, camY: this.camera.y };
          return;
        }
        this.mode = "shaping";
        this.shapeDragStart = { x: world.x, y: world.y, pageId: pages[exactHit.pageIndex].id };
        break;
      }
      case "laser": {
        this.mode = "laser";
        if (pageHit && pageId) {
          this.laserPoints.push({ x: world.x, y: world.y, pageId, t: performance.now() });
        }
        break;
      }
      case "text": {
        if (exactHit) {
          this.cb.onCreateTextAt(pages[exactHit.pageIndex].id, world.x - exactHit.rect.x, world.y - exactHit.rect.y);
        }
        this.mode = "idle";
        break;
      }
      case "latex": {
        if (exactHit) {
          this.cb.onOpenLatexAt(pages[exactHit.pageIndex].id, world.x - exactHit.rect.x, world.y - exactHit.rect.y);
        }
        this.mode = "idle";
        break;
      }
      case "media": {
        // Sticky placement mode
        if (exactHit) {
          this.cb.onCreateStickyAt(pages[exactHit.pageIndex].id, world.x - exactHit.rect.x, world.y - exactHit.rect.y);
        }
        this.mode = "idle";
        break;
      }
      default: {
        this.mode = "panning";
        this.panStart = { x: screen.x, y: screen.y, camX: this.camera.x, camY: this.camera.y };
        break;
      }
    }
    this.liveDirty();
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.destroyed) return;
    const screen = this.screenFromEvent(e);
    if (this.pointers.has(e.pointerId)) {
      this.pointers.set(e.pointerId, screen);
    }
    this.hoverPos = screen;
    if (e.pointerType === "pen") this.lastPenTime = performance.now();

    // Pinch handling
    if (this.mode === "pinching" && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const s = this.pinchStart!;
      const factor = dist / s.dist;
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      this.camera.x = s.camX + (cx - s.cx);
      this.camera.y = s.camY + (cy - s.cy);
      this.camera.setZoom(s.zoom * factor);
      return;
    }

    if (this.mode === "panning" && this.panStart && (e.pointerId === this.activePointerId || this.activePointerId === null)) {
      // Direct pan from gesture start to avoid drift
      this.camera.x = this.panStart.camX + (this.panStart.x - screen.x);
      this.camera.y = this.panStart.camY + (this.panStart.y - screen.y);
      this.camera.clampPan();
      this.markAllDirty();
      return;
    }

    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;

    const world = this.camera.screenToWorld(screen.x, screen.y);
    const toolState = this.cb.getToolState();

    switch (this.mode) {
      case "drawing": {
        const events = (e.getCoalescedEvents?.() ?? [e]) as PointerEvent[];
        for (const ev of events) {
          const s = this.screenFromEvent(ev);
          const w = this.camera.screenToWorld(s.x, s.y);
          this.appendStrokePoint(w.x, w.y, ev);
        }
        this.liveDirty();
        break;
      }
      case "erasing": {
        const events = (e.getCoalescedEvents?.() ?? [e]) as PointerEvent[];
        for (const ev of events) {
          const s = this.screenFromEvent(ev);
          const w = this.camera.screenToWorld(s.x, s.y);
          this.eraseAt(w.x, w.y, toolState);
        }
        break;
      }
      case "lassoing": {
        const last = this.lassoPath[this.lassoPath.length - 1];
        if (!last || Math.hypot(world.x - last[0], world.y - last[1]) > 3 / this.camera.zoom) {
          this.lassoPath.push([world.x, world.y]);
        }
        this.liveDirty();
        break;
      }
      case "moving": {
        if (this.transformStart) {
          const dxScreen = screen.x - this.transformStart.x;
          const dyScreen = screen.y - this.transformStart.y;
          this.cb.onLiveMove(dxScreen / this.camera.zoom, dyScreen / this.camera.zoom);
          this.transformStart = screen;
        }
        break;
      }
      case "scaling": {
        if (this.transformStart && this.scaleAnchor && this.moveStartBox) {
          const startWorld = this.camera.screenToWorld(this.transformStart.x, this.transformStart.y);
          const box = this.moveStartBox;
          const [ax, ay] = this.scaleAnchor;
          const sx = (world.x - ax) / (startWorld.x - ax || 1);
          const sy = (world.y - ay) / (startWorld.y - ay || 1);
          const uniform = e.shiftKey ? Math.sign(sx) * Math.max(Math.abs(sx), Math.abs(sy)) : null;
          this.cb.onLiveScale(ax, ay, uniform ?? sx, uniform ?? sy);
          this.liveDirty();
        }
        break;
      }
      case "rotating": {
        const box = this.selectionBox;
        if (box) {
          const cx = (box.minX + box.maxX) / 2;
          const cy = (box.minY + box.maxY) / 2;
          const angle = Math.atan2(world.y - cy, world.x - cx);
          let delta = angle - this.rotateStartAngle;
          while (delta > Math.PI) delta -= Math.PI * 2;
          while (delta < -Math.PI) delta += Math.PI * 2;
          if (delta !== 0) {
            this.cb.onLiveRotate(cx, cy, delta);
            this.rotateStartAngle = angle;
            this.liveDirty();
          }
        }
        break;
      }
      case "shaping": {
        this.liveDirty();
        break;
      }
      case "laser": {
        this.laserPoints.push({ x: world.x, y: world.y, pageId: "", t: performance.now() });
        this.continueLaserLoop();
        this.liveDirty();
        break;
      }
      default:
        break;
    }

    if (toolState.tool === "eraser" && this.mode === "idle") {
      this.liveDirty();
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    this.pointers.delete(e.pointerId);

    if (this.mode === "pinching") {
      if (this.pointers.size < 2) {
        this.mode = "idle";
        this.pinchStart = null;
      }
      return;
    }

    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;

    switch (this.mode) {
      case "drawing": {
        this.finishStroke(e);
        break;
      }
      case "erasing": {
        this.finishErasing();
        break;
      }
      case "lassoing": {
        this.finishLasso();
        break;
      }
      case "moving": {
        this.cb.onEndTransform("הזזת בחירה");
        break;
      }
      case "scaling": {
        this.cb.onEndTransform("שינוי גודל בחירה");
        break;
      }
      case "rotating": {
        this.cb.onEndTransform("סיבוב בחירה");
        break;
      }
      case "shaping": {
        this.finishShape();
        break;
      }
      case "laser": {
        this.mode = "idle";
        this.continueLaserLoop();
        break;
      }
      case "panning": {
        this.panStart = null;
        this.mode = "idle";
        break;
      }
      default:
        break;
    }

    this.mode = "idle";
    this.activePointerId = null;
    this.snappedShape = null;
    this.straightenEligibleSince = null;
    if (this.snapTimer) {
      clearTimeout(this.snapTimer);
      this.snapTimer = null;
    }
    this.hoverPos = null;
    this.liveDirty();
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const rect = this.rect;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    if (e.ctrlKey || e.metaKey) {
      const factor = Math.exp(-e.deltaY * 0.0022);
      this.camera.zoomAt(sx, sy, factor);
    } else {
      this.camera.x -= e.deltaX;
      this.camera.y -= e.deltaY;
      this.camera.clampPan();
      this.markAllDirty();
      this.cb.onZoomChange(this.camera.zoom);
      const activeId = this.activePageUnderCenter();
      if (activeId) this.cb.onActivePageChange(activeId);
    }
  };

  private cancelActiveGesture(commit: boolean): void {
    if (this.mode === "drawing") {
      if (commit) this.finishStroke(null);
      else this.currentStroke = null;
    }
    this.mode = "idle";
    this.currentStroke = null;
    if (this.snapTimer) {
      clearTimeout(this.snapTimer);
      this.snapTimer = null;
    }
    this.snappedShape = null;
    this.liveDirty();
  }

  // ------------------------------------------------------------- stroke build
  private beginStroke(pageId: string, pageX: number, pageY: number, e: PointerEvent, toolState: ToolStateSnapshot): void {
    const isHighlighter = toolState.tool === "highlighter";
    const tint = this.cb.getPages().find((p) => p.id === pageId);
    const nowIso = new Date().toISOString();
    const pressure = this.pressureOf(e);
    const color = isHighlighter ? toolState.highlighterColor : toolState.color;
    const width = isHighlighter ? Math.max(14, toolState.strokeWidth * 5.5) : toolState.strokeWidth;
    this.currentStroke = {
      id: crypto.randomUUID(),
      pageId,
      toolType: isHighlighter ? "highlighter" : toolState.penType,
      color,
      width,
      opacity: isHighlighter ? (tint?.paperTint === "midnight" ? 0.28 : 0.35) : toolState.opacity,
      blendMode: isHighlighter ? (tint?.paperTint === "midnight" ? "screen" : "multiply") : "source-over",
      points: [[pageX, pageY, pressure]],
      bbox: { minX: pageX - width, minY: pageY - width, maxX: pageX + width, maxY: pageY + width },
      shape: null,
      zIndex: this.nextZ(),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.lastPointTime = e.timeStamp;
    this.simPressure = pressure;
    this.straightenEligibleSince = null;
    this.scheduleSnapTimer();
  }

  private nextZ(): number {
    const content = this.currentStroke?.pageId ? this.cb.getPageContent(this.currentStroke.pageId) : undefined;
    const pages = this.cb.getPages();
    let max = 0;
    for (const page of pages) {
      const c = this.cb.getPageContent(page.id);
      if (!c) continue;
      for (const s of c.strokes) max = Math.max(max, s.zIndex);
    }
    void content;
    return max + 1;
  }

  private pressureOf(e: PointerEvent): number {
    if (this.currentPointerType === "pen" && e.pressure > 0 && e.pressure !== 0.5) {
      return Math.min(1, Math.max(0.05, e.pressure));
    }
    // Simulated pressure from velocity for mouse / trackpad
    return this.simPressure;
  }

  private appendStrokePoint(worldX: number, worldY: number, e: PointerEvent): void {
    const stroke = this.currentStroke;
    if (!stroke) return;
    const pages = this.cb.getPages();
    const index = pages.findIndex((p) => p.id === stroke.pageId);
    const rect = this.pageRects[index];
    if (!rect) return;
    const pageX = worldX - rect.x;
    const pageY = worldY - rect.y;
    const last = stroke.points[stroke.points.length - 1];
    if (Math.hypot(pageX - last[0], pageY - last[1]) < 0.5) return;

    // Velocity-simulated pressure (EMA)
    const dt = Math.max(1, e.timeStamp - this.lastPointTime);
    this.lastPointTime = e.timeStamp;
    const dist = Math.hypot(pageX - last[0], pageY - last[1]);
    if (this.currentPointerType !== "pen") {
      const v = dist / dt; // px per ms
      const target = Math.min(0.9, Math.max(0.22, 0.78 - v * 0.55));
      this.simPressure = this.simPressure + (target - this.simPressure) * 0.25;
    }
    const pressure = this.currentPointerType === "pen" ? (e.pressure > 0 ? Math.min(1, e.pressure) : 0.5) : this.simPressure;

    stroke.points.push([pageX, pageY, pressure]);
    stroke.bbox = computeBBox(stroke.points, stroke.width / 2 + 2);

    // Highlighter smart straighten eligibility (near-horizontal + long + dwell)
    if (stroke.toolType === "highlighter") {
      const first = stroke.points[0];
      const dx = pageX - first[0];
      const dy = pageY - first[1];
      const len = Math.hypot(dx, dy);
      const angle = Math.abs(Math.atan2(dy, dx));
      const nearHorizontal = Math.min(angle, Math.PI - angle) < (12 * Math.PI) / 180;
      if (nearHorizontal && len > 60) {
        if (this.straightenEligibleSince === null) this.straightenEligibleSince = e.timeStamp;
      } else {
        this.straightenEligibleSince = null;
      }
    }

    if (this.snappedShape) {
      // Transform snapped shape (stretch + rotate around the anchor)
      this.transformSnappedShape(worldX, worldY);
      return;
    }
    // Hold-to-snap dwell tracking: movement > 4px (screen) resets the timer
    const screenDist = Math.hypot(pageX - last[0], pageY - last[1]) * this.camera.zoom;
    if (screenDist > 4) {
      this.scheduleSnapTimer();
    }
  }

  private scheduleSnapTimer(): void {
    if (this.snapTimer) clearTimeout(this.snapTimer);
    if (this.cb.getToolState().tool !== "pen") return;
    if (this.cb.getToolState().penType === "pencil") return; // graphite stays freehand
    this.snapTimer = setTimeout(() => {
      this.snapTimer = null;
      const stroke = this.currentStroke;
      if (this.mode !== "drawing" || !stroke || this.snappedShape) return;
      const recognized = recognizeShape(stroke.points);
      if (!recognized) return;
      const snapped: StrokeData = {
        ...stroke,
        points: recognized.points,
        shape: { kind: recognized.kind, closed: recognized.closed },
        bbox: computeBBox(recognized.points, stroke.width / 2 + 2),
      };
      // Remember anchor = first point; base vector = start→far corner for drag-stretch
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of recognized.points) {
        if (p[0] < minX) minX = p[0];
        if (p[1] < minY) minY = p[1];
        if (p[0] > maxX) maxX = p[0];
        if (p[1] > maxY) maxY = p[1];
      }
      const first = stroke.points[0];
      const anchor: [number, number] = [first[0], first[1]];
      const baseVec: [number, number] = [(minX + maxX) / 2 - anchor[0], (minY + maxY) / 2 - anchor[1]];
      this.snappedShape = {
        anchor,
        baseVec,
        shape: { kind: recognized.kind, closed: recognized.closed },
        points: recognized.points,
        originalPoints: stroke.points.map((p) => [...p]),
        pageId: stroke.pageId,
      };
      stroke.points = recognized.points;
      stroke.shape = { kind: recognized.kind, closed: recognized.closed };
      stroke.bbox = computeBBox(recognized.points, stroke.width / 2 + 2);
      this.liveDirty();
    }, HOLD_TO_SNAP_MS);
  }

  private transformSnappedShape(worldX: number, worldY: number): void {
    const stroke = this.currentStroke;
    const snap = this.snappedShape;
    if (!stroke || !snap) return;
    const pages = this.cb.getPages();
    const index = pages.findIndex((p) => p.id === stroke.pageId);
    const rect = this.pageRects[index];
    if (!rect) return;
    const px = worldX - rect.x;
    const py = worldY - rect.y;
    const [ax, ay] = snap.anchor;
    const [bx, by] = snap.baseVec;
    const vx = px - ax;
    const vy = py - ay;
    const baseLen = Math.hypot(bx, by) || 1;
    const scale = Math.max(0.15, Math.hypot(vx, vy) / baseLen);
    const angle = Math.atan2(vy, vx) - Math.atan2(by, bx);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const transform = (x: number, y: number): [number, number] => {
      const dx = x - ax;
      const dy = y - ay;
      const rx = dx * cos - dy * sin;
      const ry = dx * sin + dy * cos;
      return [ax + rx * scale, ay + ry * scale];
    };
    stroke.points = snap.points.map((p) => {
      const [nx, ny] = transform(p[0], p[1]);
      return [nx, ny, p[2]] as number[];
    });
    stroke.bbox = computeBBox(stroke.points, stroke.width / 2 + 2);
  }

  private finishStroke(e: PointerEvent | null): void {
    const stroke = this.currentStroke;
    if (!stroke) return;
    this.currentStroke = null;
    if (this.snapTimer) {
      clearTimeout(this.snapTimer);
      this.snapTimer = null;
    }

    if (stroke.points.length < 2) {
      // Dot
      stroke.points.push([stroke.points[0][0] + 0.01, stroke.points[0][1], stroke.points[0][2]]);
    }

    if (this.snappedShape) {
      const snap = this.snappedShape;
      const original: StrokeData = {
        ...stroke,
        id: stroke.id,
        points: snap.originalPoints,
        shape: null,
        bbox: computeBBox(snap.originalPoints, stroke.width / 2 + 2),
      };
      const snapped: StrokeData = {
        ...stroke,
        points: stroke.points,
        shape: snap.shape,
        bbox: computeBBox(stroke.points, stroke.width / 2 + 2),
      };
      this.snappedShape = null;
      this.cb.onSnapStroke(original, snapped);
      return;
    }

    // Highlighter smart straighten
    if (stroke.toolType === "highlighter") {
      const first = stroke.points[0];
      const last = stroke.points[stroke.points.length - 1];
      const len = Math.hypot(last[0] - first[0], last[1] - first[1]);
      const angleDeviation = Math.abs(Math.atan2(last[1] - first[1], last[0] - first[0]));
      const nearHorizontal = Math.min(angleDeviation, Math.PI - angleDeviation) < (12 * Math.PI) / 180;
      const waited =
        this.straightenEligibleSince !== null && e !== null && e.timeStamp - this.straightenEligibleSince >= 300;
      if ((this.shiftHeld || (nearHorizontal && len > 60 && waited)) && len > 40) {
        stroke.points = [
          [first[0], first[1], first[2]],
          [last[0], first[1], last[2]],
        ];
        stroke.bbox = computeBBox(stroke.points, stroke.width / 2 + 2);
      }
    }

    this.cb.onCommitStroke(stroke);
  }

  // ----------------------------------------------------------------- erasing
  private eraseAt(worldX: number, worldY: number, toolState: ToolStateSnapshot): void {
    const pages = this.cb.getPages();
    const zoom = this.camera.zoom;
    const radius = toolState.eraserSize / 2 / zoom;
    for (let i = 0; i < this.pageRects.length; i += 1) {
      const r = this.pageRects[i];
      if (worldX < r.x - radius || worldX > r.x + r.width + radius) continue;
      if (worldY < r.y - radius || worldY > r.y + r.height + radius) continue;
      const page = pages[i];
      const content = this.cb.getPageContent(page.id);
      if (!content) continue;
      const px = worldX - r.x;
      const py = worldY - r.y;

      if (toolState.eraserMode === "stroke") {
        const hit: StrokeData[] = [];
        const eraserBox = {
          minX: px - radius,
          minY: py - radius,
          maxX: px + radius,
          maxY: py + radius,
        };
        for (const s of content.strokes) {
          if (this.erasedStrokes.some((es) => es.id === s.id)) continue;
          if (!bboxesIntersect(eraserBox, inflateBBox(s.bbox, s.width / 2))) continue;
          if (pointToPolylineDistance(px, py, s.points) <= radius + s.width / 2) {
            hit.push(s);
          }
        }
        if (hit.length > 0) {
          this.erasedStrokes.push(...hit);
          this.cb.onEraseStrokes(hit);
        }
      } else {
        // Precision segment eraser — split strokes at exact circle intersections
        for (const s of content.strokes) {
          if (this.erasedRemovals.has(s.id)) continue;
          if (!bboxesIntersect({ minX: px - radius, minY: py - radius, maxX: px + radius, maxY: py + radius }, inflateBBox(s.bbox, s.width / 2))) continue;
          const pieces = splitStrokeByCircle(s, px, py, radius);
          if (pieces !== null) {
            this.erasedRemovals.add(s.id);
            this.erasedAdditions.push(...pieces);
            this.eraseAccum += 1;
          }
        }
        if (this.eraseAccum >= 1) {
          // Apply splits immediately (batched history per drag via eraseSplitBatch)
          const removals = [...this.erasedRemovals];
          const additions = [...this.erasedAdditions];
          this.erasedRemovals = new Set();
          this.erasedAdditions = [];
          this.eraseAccum = 0;
          this.cb.onEraseSplit(removals, additions);
        }
      }
    }
  }

  private finishErasing(): void {
    if (this.erasedStrokes.length > 0) {
      this.erasedStrokes = [];
    }
    if (this.erasedRemovals.size > 0 || this.erasedAdditions.length > 0) {
      const removals = [...this.erasedRemovals];
      const additions = [...this.erasedAdditions];
      this.erasedRemovals = new Set();
      this.erasedAdditions = [];
      this.cb.onEraseSplit(removals, additions);
    }
  }

  // ------------------------------------------------------------------- lasso
  private lastTapInfo: { t: number; x: number; y: number } | null = null;

  /** A tiny lasso (or single point) = a tap: select element / edit / clear. */
  private handleTap(point: number[] | null): void {
    if (!point) {
      this.cb.onClearSelection();
      return;
    }
    const now = performance.now();
    const prev = this.lastTapInfo;
    const isDoubleTap =
      prev !== null && now - prev.t < 400 && Math.hypot(point[0] - prev.x, point[1] - prev.y) < 24;
    this.lastTapInfo = { t: now, x: point[0], y: point[1] };
    this.cb.onElementTap(point[0], point[1], isDoubleTap);
  }

  private finishLasso(): void {
    const path = this.lassoPath;
    this.lassoPath = [];
    if (path.length < 3) {
      this.handleTap(path.length === 1 ? path[0] : null);
      return;
    }
    // Tiny loop = a click → element tap / clear selection
    let len = 0;
    for (let i = 1; i < path.length; i += 1) len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    if (len < 10) {
      this.handleTap(path[0]);
      return;
    }

    const pages = this.cb.getPages();
    const strokeIds: string[] = [];
    const elementIds: string[] = [];
    const boxes: BBox[] = [];

    for (let i = 0; i < this.pageRects.length; i += 1) {
      const r = this.pageRects[i];
      // Rough page/polygon overlap test
      const corners: number[][] = [
        [r.x, r.y],
        [r.x + r.width, r.y],
        [r.x, r.y + r.height],
        [r.x + r.width, r.y + r.height],
      ];
      const pageOverlaps =
        corners.some((c) => pointInPolygon(c[0], c[1], path)) ||
        path.some((p) => p[0] >= r.x && p[0] <= r.x + r.width && p[1] >= r.y && p[1] <= r.y + r.height);
      if (!pageOverlaps) continue;
      const content = this.cb.getPageContent(pages[i].id);
      if (!content) continue;
      for (const s of content.strokes) {
        if (s.points.some((p) => pointInPolygon(r.x + p[0], r.y + p[1], path))) {
          strokeIds.push(s.id);
          boxes.push({ minX: r.x + s.bbox.minX, minY: r.y + s.bbox.minY, maxX: r.x + s.bbox.maxX, maxY: r.y + s.bbox.maxY });
        }
      }
      for (const el of content.elements) {
        const cx = r.x + el.x + el.width / 2;
        const cy = r.y + el.y + el.height / 2;
        if (pointInPolygon(cx, cy, path)) {
          elementIds.push(el.id);
          boxes.push({ minX: r.x + el.x, minY: r.y + el.y, maxX: r.x + el.x + el.width, maxY: r.y + el.y + el.height });
        }
      }
    }

    if (strokeIds.length === 0 && elementIds.length === 0) {
      this.cb.onClearSelection();
      return;
    }
    this.cb.onSelectionDone(strokeIds, elementIds);
  }

  private finishShape(): void {
    const toolState = this.cb.getToolState();
    const start = this.shapeDragStart;
    this.shapeDragStart = null;
    if (!start || !this.hoverPos) return;
    const world = this.camera.screenToWorld(this.hoverPos.x, this.hoverPos.y);
    const dx = Math.hypot(world.x - start.x, world.y - start.y);
    if (dx < 4) return;
    const pages = this.cb.getPages();
    // Prefer the page the shape started on (exact hit was enforced at pointer-down).
    const startIndex = pages.findIndex((p) => p.id === start.pageId);
    const hit =
      startIndex >= 0
        ? { pageIndex: startIndex, rect: this.pageRects[startIndex] }
        : this.pageAtWorld(start.x, start.y) ?? this.pageAtWorld(world.x, world.y);
    if (!hit) return;
    const pageId = pages[hit.pageIndex].id;
    const { points, closed } = shapeFromDrag({
      kind: toolState.shapeKind,
      ax: start.x - hit.rect.x,
      ay: start.y - hit.rect.y,
      bx: world.x - hit.rect.x,
      by: world.y - hit.rect.y,
      shift: this.shiftHeld,
    });
    const nowIso = new Date().toISOString();
    const stroke: StrokeData = {
      id: crypto.randomUUID(),
      pageId,
      toolType: "shape",
      color: toolState.color,
      width: toolState.strokeWidth,
      opacity: toolState.opacity,
      blendMode: "source-over",
      points,
      bbox: computeBBox(points, toolState.strokeWidth + 4),
      shape: { kind: toolState.shapeKind, closed },
      zIndex: this.nextZ(),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.cb.onCommitStroke(stroke);
  }
}

// ---------------------------------------------------------------------------
// Precision eraser stroke splitting (circle × segment intersections)
// ---------------------------------------------------------------------------

/** Splits a stroke by an eraser circle. Returns replacement pieces or null
 *  when the circle doesn't cut the stroke. */
function splitStrokeByCircle(stroke: StrokeData, cx: number, cy: number, r: number): StrokeData[] | null {
  const pts = stroke.points;
  const inside = (p: number[]): boolean => Math.hypot(p[0] - cx, p[1] - cy) < r;
  if (pts.every((p) => !inside(p))) {
    // Circle may still cross between points — check segments
    let crosses = false;
    for (let i = 0; i + 1 < pts.length; i += 1) {
      if (circleSegmentIntersections(cx, cy, r, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]).length > 0) {
        crosses = true;
        break;
      }
    }
    if (!crosses) return null;
  }

  const pieces: number[][][] = [];
  let current: number[][] = [];
  const pushPiece = () => {
    if (current.length >= 2) pieces.push(current);
    current = [];
  };

  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i];
    const pInside = inside(p);
    if (!pInside) {
      current.push(p);
    } else {
      // Entering the circle: connect from previous outside point
      if (current.length > 0 && i > 0) {
        const prev = pts[i - 1];
        const ts = circleSegmentIntersections(cx, cy, r, prev[0], prev[1], p[0], p[1]);
        if (ts.length > 0) {
          const t = ts[ts.length - 1];
          current.push([prev[0] + (p[0] - prev[0]) * t, prev[1] + (p[1] - prev[1]) * t, p[2]]);
        }
        pushPiece();
      }
      // Skip interior points; exit handled on the next outside point
      const next = pts[i + 1];
      if (next && !inside(next)) {
        const ts = circleSegmentIntersections(cx, cy, r, p[0], p[1], next[0], next[1]);
        if (ts.length > 0) {
          const t = ts[0];
          current = [[p[0] + (next[0] - p[0]) * t, p[1] + (next[1] - p[1]) * t, next[2]]];
        }
      }
    }
  }
  pushPiece();

  if (pieces.length === 0) return []; // fully erased
  const now = new Date().toISOString();
  return pieces.map((points) => ({
    ...stroke,
    id: crypto.randomUUID(),
    points,
    bbox: computeBBox(points, stroke.width / 2 + 2),
    createdAt: now,
    updatedAt: now,
  }));
}

export type { WorldRect };
