import {
  blockadeSpan,
  isShutEvent,
  type CityData,
  type CityEvent,
  type CustomerView,
  type ParcelView,
  type Vec2,
} from "@taxiworld/shared";
import type { StampState } from "../game/garage.ts";
import { placeNames, type LandmarkMark } from "../game/landmarkMarks.ts";
import {
  cityFrame,
  followFrame,
  toFramePoint,
  type MapFrame,
  type MinimapMode,
} from "../game/minimapMode.ts";
import { insideDisc, routeOnMap } from "../game/minimapRoute.ts";
import { CUSTOMER_HEX } from "../render/models/people.ts";

const PIXELS_PER_METRE = 0.5;
const FOLLOW_VIEWS: Partial<Record<MinimapMode, { metres: number; size: number }>> = {
  small: { metres: 600, size: 256 },
  medium: { metres: 1000, size: 512 },
};
const FRAME_PADDING_CSS = 24;
const MAX_PIXEL_RATIO = 2;
const EDGE_MARGIN = 12;
const INK = "#1b1b1f";
const HUNTING = "#ffc21a";
const CARRYING = "#3be37a";
const GOLD = "#ffc21a";
const EVENT_RED = "#e5484d";
const EVENT_AMBER = "#f5a524";
const SHORTCUT_GOLD = "#ffd23f";
const SHORTCUT_DASH = [10, 7];
const SHORTCUT_STROKES = [
  [INK, 9],
  [SHORTCUT_GOLD, 5],
] as const;
const EVENT_DASH = 3;
const EVENT_END_WIDTH = 2;
const BACKGROUND = "#3c4456";
const SEE_THROUGH = "rgba(0, 0, 0, 0.1)";
const SEE_THROUGH_ROADS = 0.7;
const SMALL_CSS_PER_UNIT = 152 / 256;
const FOLLOW_GLYPH_CSS = 14;
const FRAME_GLYPH_CSS = 16;
const NAME_CSS = 11;
const NAME_GAP_CSS = 4;
const FRAME_MARKER_SCALE = 1.6;
const FRAME_SELF_SCALE = 2.2;
const SELF_LENGTH = 18;
const HALO_CSS = 2;
const ROAD_COLORS = {
  major: "#ffffff",
  minor: "#d6dbe6",
  service: "#aeb6c6",
  pedestrian: "#949db0",
};

export interface MinimapCab {
  x: number;
  y: number;
  bot: boolean;
}

export interface MinimapState {
  position: Vec2;
  heading: number;
  customers: readonly CustomerView[];
  stampCustomers: ReadonlySet<number>;
  parcels: readonly ParcelView[];
  destination: Vec2 | undefined;
  route: readonly Vec2[];
  cabs: readonly MinimapCab[];
  landmarks: readonly LandmarkMark[];
}

interface CssSize {
  width: number;
  height: number;
}

interface NamePlacement {
  marks: readonly LandmarkMark[];
  mode: MinimapMode;
  width: number;
  height: number;
  css: number;
  boxes: ReturnType<typeof placeNames>;
}

export class Minimap {
  readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly city: CityData;
  private readonly events: readonly CityEvent[];
  private readonly followLayer: HTMLCanvasElement;
  private readonly frameLayers = new Map<MinimapMode, HTMLCanvasElement>();
  private readonly observer: ResizeObserver | undefined;
  private size: CssSize = { width: 0, height: 0 };
  private namePlacement: NamePlacement | undefined;
  private current: MinimapMode = "small";
  private smallCss = SMALL_CSS_PER_UNIT;
  private followCss: number | undefined;
  private markerScale = 1;

  constructor(city: CityData, events: readonly CityEvent[]) {
    this.city = city;
    this.events = events;
    this.canvas = document.createElement("canvas");
    this.canvas.className = "minimap";
    this.canvas.setAttribute("role", "img");
    this.canvas.setAttribute("aria-label", "Minimap");
    this.context = this.canvas.getContext("2d")!;
    this.followLayer = this.cityLayer(this.followLayerFrame(), 1, true, 1);
    this.resize(FOLLOW_VIEWS.small!.size, FOLLOW_VIEWS.small!.size);
    this.observer =
      typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(() => this.onResize());
    this.observer?.observe(this.canvas);
  }

  dispose(): void {
    this.observer?.disconnect();
  }

  get mode(): MinimapMode {
    return this.current;
  }

  setMode(mode: MinimapMode): void {
    this.current = mode;
    const follow = FOLLOW_VIEWS[mode];
    if (follow) this.resize(follow.size, follow.size);
    this.onResize();
  }

  draw(state: MinimapState): void {
    const follow = FOLLOW_VIEWS[this.current];
    const scale = follow ? 1 : this.fitFrame();
    if (scale === undefined) return;
    const { context, canvas } = this;
    const width = canvas.width / scale;
    const height = canvas.height / scale;
    const css = follow ? this.measureFollow() : this.smallCss;
    this.markerScale = follow ? 1 : FRAME_MARKER_SCALE;
    const frame = follow
      ? followFrame(state.position, state.heading, follow.metres, width)
      : cityFrame(this.city.bounds, width, height, FRAME_PADDING_CSS / css);
    const toMap = (point: Vec2) => toFramePoint(frame, point);

    context.save();
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, width, height);
    if (follow) {
      context.beginPath();
      context.arc(width / 2, height / 2, width / 2, 0, Math.PI * 2);
      context.clip();
    }
    context.fillStyle = this.current === "overlay" ? SEE_THROUGH : BACKGROUND;
    context.fillRect(0, 0, width, height);
    if (follow) this.drawFollowLayer(frame.centre, follow.metres, width);
    else {
      context.globalAlpha = this.current === "overlay" ? SEE_THROUGH_ROADS : 1;
      context.drawImage(this.frameLayer(frame, scale), 0, 0, width, height);
      context.globalAlpha = 1;
    }

    this.landmarks(frame, state.landmarks, css, !follow);
    for (const parcel of state.parcels) this.parcel(toMap([parcel.x, parcel.y]));
    for (const cab of state.cabs) {
      this.dot(
        toMap([cab.x, cab.y]),
        cab.bot ? 3 : 4,
        cab.bot ? "rgba(255,255,255,0.5)" : "#ffffff",
      );
    }
    for (const customer of state.customers) {
      const point = toMap([customer.x, customer.y]);
      this.dot(point, 5, CUSTOMER_HEX[customer.color], true);
      if (state.stampCustomers.has(customer.id)) this.ring(point);
    }
    const waypoints =
      state.route.length > 0 ? state.route : state.destination ? [state.destination] : [];
    if (waypoints.length > 0) {
      const route = routeOnMap(frame, state.position, waypoints, follow ? EDGE_MARGIN : undefined);
      this.route(route.points, state.destination ? CARRYING : HUNTING);
      if (state.destination) this.flag(route.flag);
    }
    if (!follow) this.halo(toMap(state.position), css);
    this.self(toMap(state.position), state.heading, follow ? 1 : FRAME_SELF_SCALE);
    context.restore();
  }

  private resize(width: number, height: number): void {
    if (this.canvas.width === width && this.canvas.height === height) return;
    this.canvas.width = width;
    this.canvas.height = height;
    this.frameLayers.clear();
  }

  private onResize(): void {
    this.size = { width: this.canvas.clientWidth, height: this.canvas.clientHeight };
    this.followCss = undefined;
  }

  private cssSize(): CssSize {
    if (this.observer) return this.size;
    return { width: this.canvas.clientWidth, height: this.canvas.clientHeight };
  }

  private measureFollow(): number {
    const { width } = this.cssSize();
    if (this.followCss === undefined && width > 0) {
      this.followCss = width / this.canvas.width;
      if (this.current === "small" && this.followCss !== this.smallCss) {
        this.smallCss = this.followCss;
        this.frameLayers.clear();
      }
    }
    return this.followCss ?? this.smallCss;
  }

  private fitFrame(): number | undefined {
    const { width, height } = this.cssSize();
    if (width === 0 || height === 0) return undefined;
    const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    this.resize(Math.round(width * ratio), Math.round(height * ratio));
    return this.smallCss * ratio;
  }

  private drawFollowLayer(centre: Vec2, metres: number, size: number): void {
    const { bounds } = this.city;
    const sourceSize = metres * PIXELS_PER_METRE;
    this.context.drawImage(
      this.followLayer,
      (centre[0] - bounds.minX) * PIXELS_PER_METRE - sourceSize / 2,
      (bounds.maxY - centre[1]) * PIXELS_PER_METRE - sourceSize / 2,
      sourceSize,
      sourceSize,
      0,
      0,
      size,
      size,
    );
  }

  private frameLayer(frame: MapFrame, scale: number): HTMLCanvasElement {
    const cached = this.frameLayers.get(this.current);
    if (cached) return cached;
    const layer = this.cityLayer(frame, scale, this.current !== "overlay", FRAME_MARKER_SCALE);
    this.frameLayers.set(this.current, layer);
    return layer;
  }

  private followLayerFrame(): MapFrame {
    const { bounds } = this.city;
    const width = Math.ceil((bounds.maxX - bounds.minX) * PIXELS_PER_METRE);
    const height = Math.ceil((bounds.maxY - bounds.minY) * PIXELS_PER_METRE);
    return {
      centre: [
        bounds.minX + width / PIXELS_PER_METRE / 2,
        bounds.maxY - height / PIXELS_PER_METRE / 2,
      ],
      metresPerPixel: 1 / PIXELS_PER_METRE,
      width,
      height,
    };
  }

  private cityLayer(
    frame: MapFrame,
    scale: number,
    areas: boolean,
    markerScale: number,
  ): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(frame.width * scale);
    canvas.height = Math.round(frame.height * scale);
    const context = canvas.getContext("2d")!;
    context.scale(scale, scale);
    const project = (point: Vec2) => toFramePoint(frame, point);
    const fillPolygon = (polygon: Vec2[], color: string) => {
      context.fillStyle = color;
      context.beginPath();
      for (const point of polygon) context.lineTo(...project(point));
      context.fill();
    };
    if (areas) {
      for (const area of this.city.areas.filter((a) => a.kind !== "water")) {
        fillPolygon(area.polygon, area.kind === "park" ? "#5fb85a" : "#58607a");
      }
      for (const area of this.city.areas.filter((a) => a.kind === "water")) {
        fillPolygon(area.polygon, "#3fa9f5");
      }
    }
    context.lineCap = "round";
    context.lineJoin = "round";
    for (const road of this.city.roads) {
      context.strokeStyle = ROAD_COLORS[road.kind];
      context.lineWidth = Math.max(1.5, road.width / frame.metresPerPixel);
      context.beginPath();
      for (const point of road.points) context.lineTo(...project(point));
      context.stroke();
    }
    this.strokeEvents(context, frame, markerScale);
    this.strokeShortcuts(context, frame, markerScale);
    return canvas;
  }

  private strokeEvents(
    context: CanvasRenderingContext2D,
    frame: MapFrame,
    markerScale: number,
  ): void {
    const project = (point: Vec2) => toFramePoint(frame, point);
    for (const event of this.events) {
      const shut = isShutEvent(event);
      context.strokeStyle = shut ? EVENT_RED : EVENT_AMBER;
      context.lineWidth = Math.max(1.5, event.roadWidth / frame.metresPerPixel);
      context.lineCap = shut ? "round" : "butt";
      context.setLineDash(shut ? [] : [EVENT_DASH * markerScale, EVENT_DASH * markerScale]);
      context.beginPath();
      for (const point of event.path) context.lineTo(...project(point));
      context.stroke();
      context.setLineDash([]);
      if (!shut) continue;
      context.lineCap = "round";
      context.lineWidth = EVENT_END_WIDTH * markerScale;
      for (const end of event.ends) {
        context.beginPath();
        for (const point of blockadeSpan(end)) context.lineTo(...project(point));
        context.stroke();
      }
    }
  }

  private strokeShortcuts(
    context: CanvasRenderingContext2D,
    frame: MapFrame,
    markerScale: number,
  ): void {
    const project = (point: Vec2) => toFramePoint(frame, point);
    context.lineCap = "butt";
    for (const shortcut of this.city.shortcuts ?? []) {
      context.setLineDash(SHORTCUT_DASH.map((length) => length * markerScale));
      for (const [color, width] of SHORTCUT_STROKES) {
        context.strokeStyle = color;
        context.lineWidth = width * markerScale;
        context.beginPath();
        for (const point of shortcut.path) context.lineTo(...project(point));
        context.stroke();
      }
      context.setLineDash([]);
    }
  }

  private landmarks(
    frame: MapFrame,
    marks: readonly LandmarkMark[],
    css: number,
    named: boolean,
  ): void {
    const { context } = this;
    const shown = named
      ? marks
      : marks.filter((mark) => insideDisc(frame, toFramePoint(frame, mark.position), EDGE_MARGIN));
    const anchors = shown.map((mark) => toFramePoint(frame, mark.position));
    const glyphCss = named ? FRAME_GLYPH_CSS : FOLLOW_GLYPH_CSS;
    shown.forEach((mark, i) => this.glyph(anchors[i]!, mark.state, glyphCss / css));
    if (!named) return;
    const nameSize = NAME_CSS / css;
    context.font = `700 ${nameSize}px system-ui, sans-serif`;
    context.textAlign = "left";
    context.textBaseline = "middle";
    context.lineJoin = "round";
    context.lineWidth = 3 / css;
    context.strokeStyle = INK;
    context.fillStyle = "#ffffff";
    const boxes = this.placedNames(frame, css, marks, anchors, (glyphCss / 2 + NAME_GAP_CSS) / css);
    boxes.forEach((box, i) => {
      if (!box) return;
      const name = marks[i]!.name;
      const middle = box.y + box.height / 2;
      context.strokeText(name, box.x, middle);
      context.fillText(name, box.x, middle);
    });
  }

  private placedNames(
    frame: MapFrame,
    css: number,
    marks: readonly LandmarkMark[],
    anchors: readonly Vec2[],
    gap: number,
  ): NamePlacement["boxes"] {
    const cached = this.namePlacement;
    if (
      cached &&
      cached.marks === marks &&
      cached.mode === this.current &&
      cached.css === css &&
      cached.width === frame.width &&
      cached.height === frame.height
    ) {
      return cached.boxes;
    }
    const { context } = this;
    const boxes = placeNames(
      marks.map((mark, i) => ({
        anchor: anchors[i]!,
        width: context.measureText(mark.name).width,
      })),
      frame,
      gap,
      NAME_CSS / css,
    );
    this.namePlacement = {
      marks,
      mode: this.current,
      width: frame.width,
      height: frame.height,
      css,
      boxes,
    };
    return boxes;
  }

  private glyph([x, y]: Vec2, state: StampState, size: number): void {
    const { context } = this;
    context.save();
    context.translate(x, y);
    context.scale(size / 2, size / 2);
    context.lineJoin = "round";
    if (state === "gold") {
      context.beginPath();
      for (let i = 0; i < 10; i++) {
        const radius = i % 2 === 0 ? 1.1 : 0.48;
        const angle = -Math.PI / 2 + (i * Math.PI) / 5;
        context.lineTo(radius * Math.cos(angle), radius * Math.sin(angle) + 0.08);
      }
      context.closePath();
      context.lineWidth = 0.36;
      context.strokeStyle = INK;
      context.stroke();
      context.fillStyle = GOLD;
      context.fill();
    } else {
      context.fillStyle = INK;
      context.beginPath();
      context.arc(0, 0, 1, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "#ffffff";
      context.strokeStyle = "#ffffff";
      context.beginPath();
      if (state === "stamped") {
        context.arc(0, 0, 0.74, 0, Math.PI * 2);
        context.fill();
      } else {
        context.arc(0, 0, 0.6, 0, Math.PI * 2);
        context.lineWidth = 0.3;
        context.stroke();
      }
    }
    context.restore();
  }

  private halo([x, y]: Vec2, css: number): void {
    const { context } = this;
    const radius = (SELF_LENGTH * FRAME_SELF_SCALE * 1.5) / 2;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.lineWidth = (HALO_CSS + 2) / css;
    context.strokeStyle = INK;
    context.stroke();
    context.lineWidth = HALO_CSS / css;
    context.strokeStyle = "#ffffff";
    context.stroke();
  }

  private marker(
    [x, y]: Vec2,
    scale: number,
    paint: (context: CanvasRenderingContext2D) => void,
  ): void {
    const { context } = this;
    context.save();
    context.translate(x, y);
    context.scale(scale, scale);
    paint(context);
    context.restore();
  }

  private dot(point: Vec2, radius: number, color: string, outline = false): void {
    this.marker(point, this.markerScale, (context) => {
      context.fillStyle = color;
      context.beginPath();
      context.arc(0, 0, radius, 0, Math.PI * 2);
      context.fill();
      if (!outline) return;
      context.lineWidth = 2;
      context.strokeStyle = INK;
      context.stroke();
    });
  }

  private ring(point: Vec2): void {
    this.marker(point, this.markerScale, (context) => {
      context.beginPath();
      context.arc(0, 0, 10, 0, Math.PI * 2);
      context.lineWidth = 7;
      context.strokeStyle = INK;
      context.stroke();
      context.lineWidth = 4;
      context.strokeStyle = "#ffffff";
      context.stroke();
    });
  }

  private route(points: readonly Vec2[], fill: string): void {
    const { context } = this;
    context.lineCap = "round";
    context.lineJoin = "round";
    for (const [width, stroke] of [
      [9, INK],
      [5, fill],
    ] as const) {
      context.lineWidth = width * this.markerScale;
      context.strokeStyle = stroke;
      context.beginPath();
      for (const point of points) context.lineTo(...point);
      context.stroke();
    }
  }

  private flag(point: Vec2): void {
    this.marker(point, this.markerScale, (context) => {
      const cell = 4;
      context.fillStyle = INK;
      context.fillRect(-1.5, -20, 3, 21);
      context.fillRect(0, -21, cell * 4 + 2, cell * 3 + 2);
      for (let row = 0; row < 3; row++) {
        for (let column = 0; column < 4; column++) {
          context.fillStyle = (row + column) % 2 === 0 ? "#ffffff" : INK;
          context.fillRect(1 + column * cell, -20 + row * cell, cell, cell);
        }
      }
    });
  }

  private parcel(point: Vec2): void {
    this.marker(point, this.markerScale, (context) => {
      context.fillStyle = "#d7263d";
      context.fillRect(-3, -3, 6, 6);
      context.fillStyle = "#ffd23f";
      context.fillRect(-0.75, -3, 1.5, 6);
    });
  }

  private self(point: Vec2, heading: number, scale: number): void {
    this.marker(point, scale, (context) => {
      context.rotate(-heading);
      context.fillStyle = "#ff3d3d";
      context.strokeStyle = "#ffffff";
      context.lineWidth = 2.5;
      context.beginPath();
      context.moveTo(11, 0);
      context.lineTo(-7, 8);
      context.lineTo(-3, 0);
      context.lineTo(-7, -8);
      context.closePath();
      context.stroke();
      context.fill();
    });
  }
}
