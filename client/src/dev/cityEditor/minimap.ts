import type { CityData, Vec2 } from "@taxiworld/shared";
import { el, setText } from "../../ui/dom.ts";
import type { CameraParams } from "../cameraParams.ts";
import { EditorState, isBasePropExcluded } from "./state.ts";
import { EDITOR_LAYERS, type EditorLayer } from "./types.ts";

export type EditorMinimapMode = "follow" | "full";

export interface MinimapViewport {
  centerX: number;
  centerY: number;
  metresPerPixel: number;
  size: number;
}

const MIN_ZOOM_METRES = 120;
const DEFAULT_ZOOM_METRES = 450;
const MAP_CSS_SIZE = 240;
const BASE_CACHE_SIZE = 1024;
const BASE_CACHE_PAD = 24;
const MINIMAP_THROTTLE_MS = 33;

const LAYER_COLOR: Record<EditorLayer, string> = Object.fromEntries(
  EDITOR_LAYERS.map((entry) => [entry.id, entry.color]),
) as Record<EditorLayer, string>;

export function computeMinimapViewport(
  bounds: CityData["bounds"],
  mode: EditorMinimapMode,
  cameraPos: Vec2,
  zoomMetres: number,
  size: number,
  padding = 10,
): MinimapViewport {
  const spanX = Math.max(100, bounds.maxX - bounds.minX);
  const spanY = Math.max(100, bounds.maxY - bounds.minY);
  const maxSpan = Math.max(spanX, spanY);

  if (mode === "full") {
    const usable = Math.max(1, size - 2 * padding);
    return {
      centerX: (bounds.minX + bounds.maxX) / 2,
      centerY: (bounds.minY + bounds.maxY) / 2,
      metresPerPixel: maxSpan / usable,
      size,
    };
  }

  const clampedZoom = Math.max(MIN_ZOOM_METRES, Math.min(maxSpan, zoomMetres));
  return {
    centerX: cameraPos[0],
    centerY: cameraPos[1],
    metresPerPixel: clampedZoom / Math.max(1, size),
    size,
  };
}

export function worldToMinimap(vp: MinimapViewport, point: Vec2): Vec2 {
  return [
    vp.size / 2 + (point[0] - vp.centerX) / vp.metresPerPixel,
    vp.size / 2 - (point[1] - vp.centerY) / vp.metresPerPixel,
  ];
}

export function minimapToWorld(vp: MinimapViewport, pixel: Vec2): Vec2 {
  return [
    vp.centerX + (pixel[0] - vp.size / 2) * vp.metresPerPixel,
    vp.centerY - (pixel[1] - vp.size / 2) * vp.metresPerPixel,
  ];
}

export interface EditorMinimapCallbacks {
  onTeleport: (x: number, y: number) => void;
  onClose: () => void;
}

export class EditorMinimap {
  readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly modeBtn: HTMLButtonElement;
  private readonly zoomEl: HTMLElement;
  private readonly closeBtn: HTMLButtonElement;

  private mode: EditorMinimapMode = "follow";
  private zoomMetres = DEFAULT_ZOOM_METRES;
  private visible = true;
  private lastDrawAt = -Infinity;
  private lastCameraParams: CameraParams | null = null;
  private lastSelectionPos: Vec2 | undefined;

  private baseCanvas: HTMLCanvasElement | null = null;
  private baseViewport: MinimapViewport | null = null;
  private baseCityRef: CityData | null = null;
  private pointerDragging = false;

  constructor(
    private readonly state: EditorState,
    private readonly callbacks: EditorMinimapCallbacks,
  ) {
    this.modeBtn = el(
      "button",
      { type: "button", class: "ce-btn ce-minimap-btn", title: "Toggle Follow / Full City view" },
      "Follow",
    ) as HTMLButtonElement;
    this.zoomEl = el("span", { class: "ce-minimap-zoom" }, `${this.zoomMetres}m`);
    this.closeBtn = el(
      "button",
      { type: "button", class: "ce-btn ce-minimap-btn", title: "Hide minimap [M]" },
      "×",
    ) as HTMLButtonElement;

    this.canvas = document.createElement("canvas");
    this.canvas.className = "ce-minimap-canvas";
    this.canvas.setAttribute("aria-label", "City Editor Minimap");
    const context = this.canvas.getContext("2d");
    if (!context) {
      throw new Error("Could not acquire 2D context for City Editor minimap.");
    }
    this.ctx = context;

    this.root = el(
      "section",
      { class: "ce-panel ce-minimap", "aria-label": "Minimap" },
      el(
        "div",
        { class: "ce-minimap-header" },
        el("span", { class: "ce-minimap-title" }, "MAP"),
        this.modeBtn,
        this.zoomEl,
        this.closeBtn,
      ),
      this.canvas,
    );

    this.resizeCanvas();
    this.bindEvents();
  }

  isVisible(): boolean {
    return this.visible;
  }

  setVisible(next: boolean): void {
    this.visible = next;
    this.root.hidden = !next;
    if (next && this.lastCameraParams) {
      this.draw(this.lastCameraParams, this.lastSelectionPos, true);
    }
  }

  invalidateBase(): void {
    this.baseCanvas = null;
    this.baseViewport = null;
    this.baseCityRef = null;
  }

  draw(cameraParams: CameraParams, selectionPos: Vec2 | undefined, force = false): void {
    this.lastCameraParams = cameraParams;
    this.lastSelectionPos = selectionPos;
    if (!this.visible) return;

    const now = performance.now();
    if (!force && now - this.lastDrawAt < MINIMAP_THROTTLE_MS) return;
    this.lastDrawAt = now;

    this.ensureBaseCanvas();
    const city = this.state.baseCity;
    const vp = computeMinimapViewport(
      city.bounds,
      this.mode,
      [cameraParams.x, cameraParams.y],
      this.zoomMetres,
      MAP_CSS_SIZE,
    );

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetPx = Math.round(MAP_CSS_SIZE * dpr);
    if (this.canvas.width !== targetPx || this.canvas.height !== targetPx) {
      this.canvas.width = targetPx;
      this.canvas.height = targetPx;
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#111827";
    ctx.fillRect(0, 0, MAP_CSS_SIZE, MAP_CSS_SIZE);

    if (this.baseCanvas && this.baseViewport) {
      const topLeft = minimapToWorld(this.baseViewport, [0, 0]);
      const botRight = minimapToWorld(this.baseViewport, [BASE_CACHE_SIZE, BASE_CACHE_SIZE]);
      const [dx0, dy0] = worldToMinimap(vp, topLeft);
      const [dx1, dy1] = worldToMinimap(vp, botRight);
      ctx.drawImage(
        this.baseCanvas,
        0,
        0,
        BASE_CACHE_SIZE,
        BASE_CACHE_SIZE,
        dx0,
        dy0,
        dx1 - dx0,
        dy1 - dy0,
      );
    }

    this.drawLandmarks(ctx, vp, city.landmarks);
    this.drawEditorLayers(ctx, vp);

    if (selectionPos) {
      const [sx, sy] = worldToMinimap(vp, selectionPos);
      ctx.beginPath();
      ctx.arc(sx, sy, 6.5, 0, Math.PI * 2);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx, sy, 8.5, 0, Math.PI * 2);
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    this.drawCameraIndicator(ctx, vp, cameraParams);
    this.drawNorthBadge(ctx);
    ctx.restore();
  }

  dispose(): void {
    this.pointerDragging = false;
    this.invalidateBase();
    this.root.remove();
  }

  private resizeCanvas(): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(MAP_CSS_SIZE * dpr);
    this.canvas.height = Math.round(MAP_CSS_SIZE * dpr);
  }

  private maxCitySpan(): number {
    const b = this.state.baseCity.bounds;
    return Math.max(100, b.maxX - b.minX, b.maxY - b.minY);
  }

  private updateHeader(): void {
    setText(this.modeBtn, this.mode === "full" ? "Full" : "Follow");
    this.modeBtn.setAttribute("aria-pressed", String(this.mode === "full"));
    setText(this.zoomEl, this.mode === "full" ? "Full" : `${Math.round(this.zoomMetres)}m`);
  }

  private bindEvents(): void {
    this.modeBtn.addEventListener("click", () => {
      this.mode = this.mode === "follow" ? "full" : "follow";
      this.updateHeader();
      if (this.lastCameraParams) {
        this.draw(this.lastCameraParams, this.lastSelectionPos, true);
      }
    });

    this.closeBtn.addEventListener("click", () => this.callbacks.onClose());

    const teleportFromPointer = (event: PointerEvent): void => {
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const px = ((event.clientX - rect.left) / rect.width) * MAP_CSS_SIZE;
      const py = ((event.clientY - rect.top) / rect.height) * MAP_CSS_SIZE;
      const camPos: Vec2 = this.lastCameraParams
        ? [this.lastCameraParams.x, this.lastCameraParams.y]
        : [0, 0];
      const vp = computeMinimapViewport(
        this.state.baseCity.bounds,
        this.mode,
        camPos,
        this.zoomMetres,
        MAP_CSS_SIZE,
      );
      const [wx, wy] = minimapToWorld(vp, [px, py]);
      this.callbacks.onTeleport(wx, wy);
      if (this.lastCameraParams) {
        this.draw({ ...this.lastCameraParams, x: wx, y: wy }, this.lastSelectionPos, true);
      }
    };

    this.canvas.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      this.pointerDragging = true;
      this.canvas.setPointerCapture(event.pointerId);
      teleportFromPointer(event);
    });
    this.canvas.addEventListener("pointermove", (event) => {
      if (!this.pointerDragging) return;
      teleportFromPointer(event);
    });
    const endDrag = (event: PointerEvent): void => {
      if (!this.pointerDragging) return;
      this.pointerDragging = false;
      if (this.canvas.hasPointerCapture(event.pointerId)) {
        this.canvas.releasePointerCapture(event.pointerId);
      }
    };
    this.canvas.addEventListener("pointerup", endDrag);
    this.canvas.addEventListener("pointercancel", endDrag);

    this.canvas.addEventListener(
      "wheel",
      (event) => {
        event.preventDefault();
        const maxSpan = this.maxCitySpan();
        const factor = event.deltaY > 0 ? 1.18 : 1 / 1.18;
        if (this.mode === "full" && event.deltaY < 0) {
          this.mode = "follow";
          this.zoomMetres = Math.max(MIN_ZOOM_METRES, Math.min(maxSpan, maxSpan * 0.75));
        } else {
          this.zoomMetres = Math.max(MIN_ZOOM_METRES, Math.min(maxSpan, this.zoomMetres * factor));
        }
        this.updateHeader();
        if (this.lastCameraParams) {
          this.draw(this.lastCameraParams, this.lastSelectionPos, true);
        }
      },
      { passive: false },
    );
  }

  private ensureBaseCanvas(): void {
    const city = this.state.baseCity;
    if (this.baseCanvas && this.baseViewport && this.baseCityRef === city) return;

    const canvas = document.createElement("canvas");
    canvas.width = BASE_CACHE_SIZE;
    canvas.height = BASE_CACHE_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const span = this.maxCitySpan();
    const vp = computeMinimapViewport(
      city.bounds,
      "full",
      [0, 0],
      span,
      BASE_CACHE_SIZE,
      BASE_CACHE_PAD,
    );

    ctx.fillStyle = "#111827";
    ctx.fillRect(0, 0, BASE_CACHE_SIZE, BASE_CACHE_SIZE);

    // City bounds frame
    const [bx0, by0] = worldToMinimap(vp, [city.bounds.minX, city.bounds.maxY]);
    const [bx1, by1] = worldToMinimap(vp, [city.bounds.maxX, city.bounds.minY]);
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(bx0, by0, bx1 - bx0, by1 - by0);
    ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
    ctx.lineWidth = 2;
    ctx.strokeRect(bx0, by0, bx1 - bx0, by1 - by0);

    // Areas (parks, plazas, water)
    const areaFill: Record<string, string> = {
      park: "#1d4d35",
      plaza: "#334155",
      water: "#1d4ed8",
    };
    for (const kindOrder of ["park", "plaza", "water"] as const) {
      ctx.fillStyle = areaFill[kindOrder]!;
      for (const area of city.areas) {
        if (area.kind !== kindOrder || area.polygon.length < 3) continue;
        ctx.beginPath();
        area.polygon.forEach((pt, idx) => {
          const [px, py] = worldToMinimap(vp, pt);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.fill();
      }
    }

    // Buildings
    ctx.fillStyle = "rgba(148, 163, 184, 0.22)";
    for (const building of city.buildings) {
      if (building.footprint.length < 3) continue;
      ctx.beginPath();
      building.footprint.forEach((pt, idx) => {
        const [px, py] = worldToMinimap(vp, pt);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fill();
    }

    // Roads (pedestrian -> service -> minor -> major -> bridges on top)
    const roadColor: Record<string, string> = {
      pedestrian: "#64748b",
      service: "#94a3b8",
      minor: "#cbd5e1",
      major: "#f1f5f9",
    };
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const kindOrder of ["pedestrian", "service", "minor", "major"] as const) {
      ctx.strokeStyle = roadColor[kindOrder]!;
      for (const road of city.roads) {
        if (road.bridge || road.kind !== kindOrder || road.points.length < 2) continue;
        ctx.lineWidth = Math.max(1.5, road.width / vp.metresPerPixel);
        ctx.beginPath();
        road.points.forEach((pt, idx) => {
          const [px, py] = worldToMinimap(vp, pt);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      }
    }

    // Base bridges in cyan highlight
    for (const road of city.roads) {
      if (!road.bridge || road.points.length < 2) continue;
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = Math.max(3, (road.width + 1.5) / vp.metresPerPixel);
      ctx.beginPath();
      road.points.forEach((pt, idx) => {
        const [px, py] = worldToMinimap(vp, pt);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    // Landmark pins on base canvas
    ctx.fillStyle = "#fde047";
    for (const landmark of city.landmarks) {
      const [px, py] = worldToMinimap(vp, landmark.position);
      ctx.beginPath();
      ctx.arc(px, py, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    this.baseCanvas = canvas;
    this.baseViewport = vp;
    this.baseCityRef = city;
  }

  private drawLandmarks(
    ctx: CanvasRenderingContext2D,
    vp: MinimapViewport,
    landmarks: CityData["landmarks"],
  ): void {
    const placed: Vec2[] = [];
    ctx.font = "600 10px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";

    for (const lm of landmarks) {
      const [px, py] = worldToMinimap(vp, lm.position);
      if (px < 14 || px > MAP_CSS_SIZE - 14 || py < 18 || py > MAP_CSS_SIZE - 8) continue;

      ctx.fillStyle = "#fde047";
      ctx.beginPath();
      ctx.arc(px, py, 2.5, 0, Math.PI * 2);
      ctx.fill();

      if (placed.some(([ox, oy]) => Math.abs(px - ox) < 54 && Math.abs(py - oy) < 13)) {
        continue;
      }
      placed.push([px, py]);
      const label = lm.name.length > 16 ? `${lm.name.slice(0, 15)}…` : lm.name;
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "rgba(15, 23, 42, 0.9)";
      ctx.strokeText(label, px, py - 4);
      ctx.fillStyle = "#fef08a";
      ctx.fillText(label, px, py - 4);
    }
  }

  private drawEditorLayers(ctx: CanvasRenderingContext2D, vp: MinimapViewport): void {
    const visible = this.state.visibleLayers;
    const edits = this.state.edits;
    const dot = (pos: Vec2, color: string, radius = 2.5): void => {
      const [px, py] = worldToMinimap(vp, pos);
      if (px < -6 || px > MAP_CSS_SIZE + 6 || py < -6 || py > MAP_CSS_SIZE + 6) return;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fill();
    };

    const showRamps = visible.has("ramps");
    const showBumps = visible.has("bumps");
    if (showRamps || showBumps) {
      for (const prop of this.state.baseCity.props) {
        if (prop.editorId || prop.kind !== "ramp" || isBasePropExcluded(prop, edits)) continue;
        const isBump = prop.style === "bump";
        if (isBump && showBumps) dot(prop.position, LAYER_COLOR.bumps, 2.5);
        if (!isBump && showRamps) dot(prop.position, LAYER_COLOR.ramps, 3);
      }
      for (const prop of edits.addProps) {
        if (prop.kind !== "ramp") continue;
        const isBump = prop.style === "bump";
        if (isBump && showBumps) dot(prop.position, LAYER_COLOR.bumps, 2.8);
        if (!isBump && showRamps) dot(prop.position, LAYER_COLOR.ramps, 3.2);
      }
    }

    if (visible.has("bridges")) {
      ctx.strokeStyle = LAYER_COLOR.bridges;
      ctx.lineWidth = 2.5;
      for (const bridge of edits.addBridges) {
        if (bridge.points.length < 2) continue;
        ctx.beginPath();
        bridge.points.forEach((pt, idx) => {
          const [px, py] = worldToMinimap(vp, pt);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      }
    }

    if (visible.has("props")) {
      for (const prop of edits.addProps) {
        if (prop.kind !== "ramp") dot(prop.position, LAYER_COLOR.props, 2.5);
      }
    }

    if (visible.has("streetProps")) {
      for (const item of edits.streetProps.add) {
        dot(item.position, LAYER_COLOR.streetProps, 2.2);
      }
    }

    if (visible.has("streetExclusions")) {
      ctx.strokeStyle = LAYER_COLOR.streetExclusions;
      ctx.fillStyle = "rgba(248, 113, 113, 0.2)";
      ctx.lineWidth = 1.2;
      for (const zone of edits.streetProps.exclude) {
        const [px, py] = worldToMinimap(vp, zone.position);
        const r = Math.max(2.5, zone.radius / vp.metresPerPixel);
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    if (visible.has("podium")) {
      const podiumPos = edits.podium?.position ?? this.state.baseCity.podium?.position;
      if (podiumPos) {
        const [px, py] = worldToMinimap(vp, podiumPos);
        ctx.fillStyle = LAYER_COLOR.podium;
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px, py - 5);
        ctx.lineTo(px + 5, py);
        ctx.lineTo(px, py + 5);
        ctx.lineTo(px - 5, py);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    if (visible.has("orbs")) {
      for (const orb of edits.orbSpawns) dot(orb.position, LAYER_COLOR.orbs, 3);
    }
    if (visible.has("coins")) {
      for (const coin of edits.coinSpawns.manual) dot(coin.position, LAYER_COLOR.coins, 2.5);
    }
    if (visible.has("parcels")) {
      for (const parcel of edits.parcelSpawns.manual)
        dot(parcel.position, LAYER_COLOR.parcels, 2.5);
    }
    if (visible.has("events")) {
      ctx.strokeStyle = LAYER_COLOR.events;
      ctx.lineWidth = 2.5;
      for (const ev of edits.eventSpawns.manual) {
        const dx = Math.cos(ev.heading) * (ev.length / 2);
        const dy = Math.sin(ev.heading) * (ev.length / 2);
        const [x0, y0] = worldToMinimap(vp, [ev.position[0] - dx, ev.position[1] - dy]);
        const [x1, y1] = worldToMinimap(vp, [ev.position[0] + dx, ev.position[1] + dy]);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
    }
  }

  private drawCameraIndicator(
    ctx: CanvasRenderingContext2D,
    vp: MinimapViewport,
    cameraParams: CameraParams,
  ): void {
    const [cx, cy] = worldToMinimap(vp, [cameraParams.x, cameraParams.y]);
    const canvasAngle = -(cameraParams.yaw * Math.PI) / 180;
    const halfFov = Math.max(0.22, Math.min(1.05, ((cameraParams.fov * Math.PI) / 180) * 0.6));

    // View cone wedge
    ctx.fillStyle = "rgba(56, 189, 248, 0.25)";
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, 24, canvasAngle - halfFov, canvasAngle + halfFov);
    ctx.closePath();
    ctx.fill();

    // Forward heading line
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(canvasAngle) * 11, cy + Math.sin(canvasAngle) * 11);
    ctx.stroke();

    // Camera center dot
    ctx.fillStyle = "#38bdf8";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  private drawNorthBadge(ctx: CanvasRenderingContext2D): void {
    const x = MAP_CSS_SIZE / 2;
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.beginPath();
    ctx.arc(x, 11, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "700 9px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("N", x, 11.5);
  }
}
