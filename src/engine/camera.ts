// ============================================================================
// Camera — pan/zoom for the synchronized canvas layers.
// screen = world * zoom + pan; all values in CSS pixels.
// ============================================================================

export interface CameraTarget {
  x: number;
  y: number;
  zoom: number;
}

export interface WorldRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

export class Camera {
  x = 0;
  y = 0;
  zoom = 1;
  minZoom = 0.3;
  maxZoom = 4;
  viewportWidth = 0;
  viewportHeight = 0;
  contentWidth = 0;
  contentHeight = 0;
  onChange: (() => void) | null = null;

  private animId: number | null = null;

  screenToWorld(sx: number, sy: number): { x: number; y: number } {
    return { x: (sx - this.x) / this.zoom, y: (sy - this.y) / this.zoom };
  }

  worldToScreen(wx: number, wy: number): { x: number; y: number } {
    return { x: wx * this.zoom + this.x, y: wy * this.zoom + this.y };
  }

  setViewport(width: number, height: number): void {
    this.viewportWidth = width;
    this.viewportHeight = height;
    this.clampPan();
  }

  setContentSize(width: number, height: number): void {
    this.contentWidth = width;
    this.contentHeight = height;
    this.clampPan();
  }

  /** Keeps at least 80px of content visible on each axis. */
  clampPan(): void {
    if (this.viewportWidth <= 0 || this.viewportHeight <= 0) return;
    const scaledW = this.contentWidth * this.zoom;
    const scaledH = this.contentHeight * this.zoom;
    const margin = 80;
    if (scaledW <= this.viewportWidth) {
      this.x = (this.viewportWidth - scaledW) / 2;
    } else {
      this.x = Math.min(Math.max(this.x, this.viewportWidth - scaledW - margin), margin);
    }
    if (scaledH <= this.viewportHeight) {
      this.y = (this.viewportHeight - scaledH) / 2;
    } else {
      this.y = Math.min(Math.max(this.y, this.viewportHeight - scaledH - margin), margin);
    }
  }

  panBy(dx: number, dy: number): void {
    this.x += dx;
    this.y += dy;
    this.clampPan();
    this.notify();
  }

  zoomAt(sx: number, sy: number, factor: number): void {
    const world = this.screenToWorld(sx, sy);
    const nextZoom = Math.min(this.maxZoom, Math.max(this.minZoom, this.zoom * factor));
    this.zoom = nextZoom;
    this.x = sx - world.x * nextZoom;
    this.y = sy - world.y * nextZoom;
    this.clampPan();
    this.notify();
  }

  setZoom(zoom: number, focus?: { sx: number; sy: number }): void {
    if (focus) {
      this.zoomAt(focus.sx, focus.sy, zoom / this.zoom);
    } else {
      const cx = this.viewportWidth / 2;
      const cy = this.viewportHeight / 2;
      this.zoomAt(cx, cy, zoom / this.zoom);
    }
  }

  /** Fits the given page width to the viewport (Ctrl+0). Tall pages top-align. */
  fitPageWidth(page: WorldRect): void {
    const zoom = this.clampZoom(this.viewportWidth / page.width);
    const scaledH = page.height * zoom;
    const target: CameraTarget = {
      zoom,
      x: (this.viewportWidth - page.width * zoom) / 2,
      y: scaledH > this.viewportHeight ? 0 : (this.viewportHeight - scaledH) / 2,
    };
    this.animateTo(target, 260);
  }

  /** Centers the given rect with a bit of padding; used for page navigation. */
  centerRect(rect: WorldRect, padding = 48): void {
    const zoom = this.clampZoom(
      Math.min(
        this.maxZoom,
        Math.max(this.minZoom, Math.min((this.viewportWidth - padding * 2) / rect.width, (this.viewportHeight - padding * 2) / rect.height))
      )
    );
    const target: CameraTarget = {
      zoom,
      x: (this.viewportWidth - rect.width * zoom) / 2,
      y: (this.viewportHeight - rect.height * zoom) / 2,
    };
    this.animateTo(target, 320);
  }

  clampZoom(zoom: number): number {
    return Math.min(this.maxZoom, Math.max(this.minZoom, zoom));
  }

  animateTo(target: CameraTarget, durationMs = 280): void {
    if (this.animId !== null) cancelAnimationFrame(this.animId);
    const from: CameraTarget = { x: this.x, y: this.y, zoom: this.zoom };
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const e = easeOutCubic(t);
      this.x = from.x + (target.x - from.x) * e;
      this.y = from.y + (target.y - from.y) * e;
      this.zoom = from.zoom + (target.zoom - from.zoom) * e;
      this.notify();
      if (t < 1) {
        this.animId = requestAnimationFrame(step);
      } else {
        this.animId = null;
        this.clampPan();
      }
    };
    this.animId = requestAnimationFrame(step);
  }

  cancelAnimation(): void {
    if (this.animId !== null) {
      cancelAnimationFrame(this.animId);
      this.animId = null;
    }
  }

  private notify(): void {
    if (this.onChange) this.onChange();
  }
}
