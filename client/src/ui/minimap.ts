import {
  blockadeSpan,
  isBlockade,
  isShutEvent,
  type BusPortalView,
  type CityData,
  type CityEvent,
  type CustomerView,
  type FugitiveView,
  type HotPotatoCarrierView,
  ITEM_COLORS,
  type ItemId,
  type ParcelView,
  type SirenPickupView,
  type Vec2,
} from "@taxiworld/shared";
import {
  customerMarkerShape,
  minimapColors,
  passengerDotColor,
  type CustomerMarkerShape,
} from "../game/colorblind.ts";
import { placeNames, type LandmarkMark } from "../game/landmarkMarks.ts";
import {
  boundsOnFrame,
  cityFrame,
  DEFAULT_MINIMAP_MODE,
  depthScale,
  followFrame,
  groundRow,
  NORTH_UP,
  northAngle,
  toFramePoint,
  type MapFrame,
  type MinimapMode,
} from "../game/minimapMode.ts";
import { FLAG_GLYPH, insideDisc, pinFlag, routeOnMap } from "../game/minimapRoute.ts";
import { PASSENGER_HEX } from "../render/models/people.ts";

const PIXELS_PER_METRE = 0.5;
const FOLLOW_VIEWS: Partial<Record<MinimapMode, { metres: number; size: number }>> = {
  mini: { metres: 600, size: 256 },
  standard: { metres: 1000, size: 512 },
  overlay: { metres: 1200, size: 768 },
};
const FRAME_PADDING_CSS = 24;
const MAX_PIXEL_RATIO = 2;
const EDGE_MARGIN = 12;
const FLAG_RIM = 4;
const HAZE = "rgba(24, 28, 40, 0.85)";
const FADE = "rgba(0, 0, 0, 1)";
const HAZE_DEPTH = 0.42;
const INK = "#1b1b1f";
const HUNTING = "#ffc21a";
const GOLD = "#ffc21a";
const SHORTCUT_GOLD = "#ffd23f";
const SHORTCUT_DASH = [10, 7];
const SHORTCUT_STROKES = [
  [INK, 9],
  [SHORTCUT_GOLD, 5],
] as const;
const EVENT_DASH = 3;
const EVENT_END_WIDTH = 2;
const BACKGROUND = "#3c4456";
const OFF_MAP = "#262b37";
const OFF_MAP_STRIPE = "#4a5368";
const SEE_THROUGH_STRIPE = "rgba(24, 28, 40, 0.3)";
const HATCH_TILE = 16;
const HATCH_WIDTH = 5;
const NORTH_PROPERTY = "--minimap-north";
const STRIP = 2;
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
  net?: number;
  x: number;
  y: number;
  bot: boolean;
}

export interface MinimapState {
  position: Vec2;
  heading: number;
  customers: readonly CustomerView[];
  parcels: readonly ParcelView[];
  destination: Vec2 | undefined;
  route: readonly Vec2[];
  routed: boolean;
  cabs: readonly MinimapCab[];
  landmarks: readonly LandmarkMark[];
  liveEvent?:
    | {
        position: Vec2;
        sites?: readonly Vec2[];
        radius: number;
        color: string;
        sirens?: readonly SirenPickupView[];
        fugitives?: readonly FugitiveView[];
        hotPotatoes?: readonly HotPotatoCarrierView[];
        busPortals?: readonly BusPortalView[];
        tourHubs?: readonly Vec2[];
        tourStops?: readonly { position: Vec2; count: number }[];
        hideSiteZones?: boolean;
      }
    | undefined;
  chaosOrb?: { position: Vec2; color: string; live: boolean } | undefined;
  revengeNet?: number | undefined;
  routeOpacity?: number;
  time?: number;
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

interface CachedFollowLayer {
  bounds: CityData["bounds"];
  areas: CityData["areas"];
  roads: CityData["roads"];
  shortcuts: CityData["shortcuts"];
  eventsKey: string;
  colorblind: boolean;
  canvas: HTMLCanvasElement;
}

const FOLLOW_CACHE_LIMIT = 2;
const followLayerCache: CachedFollowLayer[] = [];

function eventsKeyOf(events: readonly CityEvent[]): string {
  return events.map((event) => `${event.kind}:${event.street}:${event.path.length}`).join("|");
}

function getCachedFollowLayer(
  city: CityData,
  events: readonly CityEvent[],
  colorblind: boolean,
): HTMLCanvasElement | undefined {
  const key = eventsKeyOf(events);
  const index = followLayerCache.findIndex(
    (entry) =>
      entry.bounds === city.bounds &&
      entry.areas === city.areas &&
      entry.roads === city.roads &&
      entry.shortcuts === city.shortcuts &&
      entry.eventsKey === key &&
      entry.colorblind === colorblind,
  );
  if (index < 0) return undefined;
  const [hit] = followLayerCache.splice(index, 1);
  followLayerCache.push(hit!);
  return hit!.canvas;
}

function setCachedFollowLayer(
  city: CityData,
  events: readonly CityEvent[],
  colorblind: boolean,
  canvas: HTMLCanvasElement,
): void {
  if (typeof HTMLCanvasElement !== "function" || !(canvas instanceof HTMLCanvasElement)) return;
  followLayerCache.push({
    bounds: city.bounds,
    areas: city.areas,
    roads: city.roads,
    shortcuts: city.shortcuts,
    eventsKey: eventsKeyOf(events),
    colorblind,
    canvas,
  });
  while (followLayerCache.length > FOLLOW_CACHE_LIMIT) followLayerCache.shift();
}

export class Minimap {
  readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly city: CityData;
  private readonly events: readonly CityEvent[];
  private followLayer: HTMLCanvasElement;
  private readonly ground: HTMLCanvasElement;
  private readonly groundContext: CanvasRenderingContext2D;
  private readonly frameLayers = new Map<MinimapMode, HTMLCanvasElement>();
  private readonly observer: ResizeObserver | undefined;
  private size: CssSize = { width: 0, height: 0 };
  private namePlacement: NamePlacement | undefined;
  private current: MinimapMode = DEFAULT_MINIMAP_MODE;
  private colorblind = false;
  private smallCss = SMALL_CSS_PER_UNIT;
  private followCss: number | undefined;
  private markerScale = 1;
  private north = "";
  private layout: { scale: number; size: number; layout: GroundLayout } | undefined;
  private haze: { size: number; seeThrough: boolean; fill: CanvasGradient } | undefined;
  private seeThroughRoads: HTMLCanvasElement | undefined;
  private readonly hatches = new Map<string, CanvasPattern | null>();

  constructor(
    city: CityData,
    events: readonly CityEvent[],
    initialMode: MinimapMode = DEFAULT_MINIMAP_MODE,
    colorblind = false,
  ) {
    this.city = city;
    this.events = events;
    this.current = initialMode;
    this.colorblind = colorblind;
    this.canvas = document.createElement("canvas");
    this.canvas.className = "minimap";
    this.canvas.setAttribute("role", "img");
    this.canvas.setAttribute("aria-label", "Minimap");
    this.context = this.canvas.getContext("2d")!;
    this.followLayer = this.loadFollowLayer();
    this.ground = document.createElement("canvas");
    this.groundContext = this.ground.getContext("2d")!;
    const follow = FOLLOW_VIEWS[initialMode] ?? FOLLOW_VIEWS.mini!;
    this.resize(follow.size, follow.size);
    this.observer =
      typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(() => this.onResize());
    this.observer?.observe(this.canvas);
  }

  private loadFollowLayer(): HTMLCanvasElement {
    const cached = getCachedFollowLayer(this.city, this.events, this.colorblind);
    if (cached) return cached;
    const built = this.cityLayer(this.followLayerFrame(), 1, true, 1);
    setCachedFollowLayer(this.city, this.events, this.colorblind, built);
    return built;
  }

  setColorblind(on: boolean): void {
    if (this.colorblind === on) return;
    this.colorblind = on;
    this.followLayer = this.loadFollowLayer();
    this.frameLayers.clear();
    this.seeThroughRoads = undefined;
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
    this.pointNorth(northAngle(frame));
    if (follow) {
      const seeThrough = this.current === "overlay";
      context.beginPath();
      context.arc(width / 2, height / 2, width / 2, 0, Math.PI * 2);
      context.clip();
      context.globalAlpha = seeThrough ? SEE_THROUGH_ROADS : 1;
      this.drawGround(frame, seeThrough);
      context.globalAlpha = 1;
      this.hatchOffMap(frame, width, height, seeThrough ? SEE_THROUGH_STRIPE : OFF_MAP_STRIPE);
      this.drawHaze(width, height, seeThrough);
    } else {
      this.drawOffMap(frame, width, height);
      context.drawImage(this.frameLayer(frame, scale), 0, 0, width, height);
    }

    if (this.current !== "mini" && this.current !== "standard") {
      this.landmarks(frame, state.landmarks, css, !follow);
    }
    if (state.liveEvent) {
      const ev = state.liveEvent;
      if (!ev.hideSiteZones) {
        const sites = ev.sites && ev.sites.length > 0 ? ev.sites : [ev.position];
        for (const site of sites) {
          this.liveEventZone(
            toMap(site),
            (ev.radius / frame.metresPerPixel) * depthScale(frame, site),
            ev.color,
            state.time ?? 0,
          );
        }
      }
      if (ev.tourStops && ev.tourStops.length > 0) {
        for (const stop of ev.tourStops) {
          this.tourHubMarker(toMap(stop.position), state.time ?? 0, stop.count);
        }
      } else if (ev.tourHubs) {
        for (const hub of ev.tourHubs) {
          this.tourHubMarker(toMap(hub), state.time ?? 0);
        }
      }
      if (ev.busPortals) {
        for (const portal of ev.busPortals) {
          this.busPortalMarker(toMap([portal.x, portal.y]), state.time ?? 0);
        }
      }
      if (ev.sirens) {
        for (const siren of ev.sirens) {
          this.sirenMarker(toMap([siren.x, siren.y]), state.time ?? 0);
        }
      }
      if (ev.fugitives) {
        const list =
          follow && ev.fugitives.length > 3
            ? (() => {
                const inside: FugitiveView[] = [];
                const outside: { f: FugitiveView; dist: number }[] = [];
                for (const f of ev.fugitives) {
                  if (insideDisc(frame, toMap([f.x, f.y]), EDGE_MARGIN)) {
                    inside.push(f);
                  } else {
                    outside.push({
                      f,
                      dist: Math.hypot(f.x - state.position[0], f.y - state.position[1]),
                    });
                  }
                }
                outside.sort((a, b) => a.dist - b.dist);
                return [...inside, ...outside.slice(0, 3).map((e) => e.f)];
              })()
            : ev.fugitives;
        for (const fugitive of list) {
          this.fugitiveMarker(toMap([fugitive.x, fugitive.y]), state.time ?? 0);
        }
      }
      if (ev.hotPotatoes) {
        for (const hp of ev.hotPotatoes) {
          this.hotPotatoMarker(
            toMap([hp.x, hp.y]),
            hp.passes,
            hp.item === "briefcase" ? "#f59e0b" : "#ff5722",
            state.time ?? 0,
          );
        }
      }
    }
    if (state.chaosOrb) {
      this.chaosOrbMarker(
        toMap(state.chaosOrb.position),
        state.chaosOrb.color,
        state.chaosOrb.live,
        state.time ?? 0,
      );
    }
    const palette = minimapColors(this.colorblind);
    for (const parcel of state.parcels) this.parcel(toMap([parcel.x, parcel.y]), parcel.item);
    for (const cab of state.cabs) {
      const revenge = state.revengeNet !== undefined && cab.net === state.revengeNet;
      const point = toMap([cab.x, cab.y]);
      const radius = (revenge ? 6 : cab.bot ? 3 : 4) * depthScale(frame, [cab.x, cab.y]);
      this.dot(
        point,
        radius,
        revenge ? palette.revenge : cab.bot ? "rgba(255,255,255,0.5)" : "#ffffff",
        revenge,
        revenge ? GOLD : INK,
      );
      if (revenge && this.colorblind) this.targetRing(point, radius + 3);
    }
    for (const customer of state.customers) {
      const point = toMap([customer.x, customer.y]);
      const radius = 5 * depthScale(frame, [customer.x, customer.y]);
      const color = passengerDotColor(
        customer.passenger,
        PASSENGER_HEX[customer.passenger],
        this.colorblind,
      );
      const outlineColor =
        customer.role === "robber"
          ? "#ef4444"
          : customer.role === "hotPotato"
            ? "#ff5722"
            : customer.role === "tourist"
              ? "#06b6d4"
              : customer.role === "eventVip"
                ? GOLD
                : INK;
      if (this.colorblind) {
        this.shapedMarker(
          point,
          radius,
          color,
          customerMarkerShape(customer.passenger),
          outlineColor,
        );
      } else {
        this.dot(point, radius, color, true, outlineColor);
      }
    }
    const waypoints =
      state.route.length > 0 ? state.route : state.destination ? [state.destination] : [];
    if (waypoints.length > 0) {
      const route = routeOnMap(frame, state.position, waypoints, follow ? EDGE_MARGIN : undefined);
      const routeOpacity = Math.min(1, Math.max(0, state.routeOpacity ?? 1));
      if (state.routed && routeOpacity > 0.01) {
        this.route(route.points, state.destination ? palette.carrying : HUNTING, routeOpacity);
      }
      if (state.destination) {
        this.flag(follow ? pinFlag(frame, route.flag, FLAG_GLYPH.corners, FLAG_RIM) : route.flag);
      }
    }
    if (!follow) this.halo(toMap(state.position), css);
    this.self(
      toMap(state.position),
      state.heading - Math.atan2(frame.facing[1], frame.facing[0]) + Math.PI / 2,
      follow ? 1 : FRAME_SELF_SCALE,
    );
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
      if (this.current === "mini" && this.followCss !== this.smallCss) {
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

  private pointNorth(angle: number): void {
    const value = `${angle.toFixed(3)}rad`;
    if (value === this.north) return;
    this.north = value;
    this.canvas.parentElement?.style.setProperty(NORTH_PROPERTY, value);
  }

  private drawOffMap(frame: MapFrame, width: number, height: number): void {
    const { context } = this;
    const { bounds } = this.city;
    const [left, top] = toFramePoint(frame, [bounds.minX, bounds.maxY]);
    const [right, bottom] = toFramePoint(frame, [bounds.maxX, bounds.minY]);
    context.fillStyle = OFF_MAP;
    context.fillRect(0, 0, width, height);
    context.fillStyle = BACKGROUND;
    context.fillRect(left, top, right - left, bottom - top);
    this.hatchOffMap(frame, width, height, OFF_MAP_STRIPE);
  }

  private hatchOffMap(frame: MapFrame, width: number, height: number, stripe: string): void {
    const { context } = this;
    context.beginPath();
    context.rect(0, 0, width, height);
    boundsOnFrame(frame, this.city.bounds).forEach(([x, y], i) =>
      i === 0 ? context.moveTo(x, y) : context.lineTo(x, y),
    );
    context.closePath();
    context.fillStyle = this.hatch(stripe) ?? stripe;
    context.fill("evenodd");
  }

  private hatch(stripe: string): CanvasPattern | null {
    if (!this.hatches.has(stripe)) {
      const tile = document.createElement("canvas");
      tile.width = HATCH_TILE;
      tile.height = HATCH_TILE;
      const paint = tile.getContext("2d")!;
      paint.strokeStyle = stripe;
      paint.lineWidth = HATCH_WIDTH;
      paint.beginPath();
      for (const shift of [-HATCH_TILE, 0, HATCH_TILE]) {
        paint.moveTo(shift, HATCH_TILE);
        paint.lineTo(shift + HATCH_TILE, 0);
      }
      paint.stroke();
      this.hatches.set(stripe, this.context.createPattern(tile, "repeat"));
    }
    return this.hatches.get(stripe) ?? null;
  }

  private drawGround(frame: MapFrame, seeThrough: boolean): void {
    const { strips, side, ahead, behind, across, along } = this.groundLayout(frame);
    if (this.ground.width !== across || this.ground.height !== along) {
      this.ground.width = across;
      this.ground.height = along;
    }
    const cabX = across / 2;
    const cabY = ahead * PIXELS_PER_METRE;
    this.paintGround(frame, cabX, cabY, Math.hypot(Math.max(ahead, behind), side), seeThrough);
    for (const strip of strips) {
      this.context.drawImage(
        this.ground,
        cabX - (strip.metres / 2) * PIXELS_PER_METRE,
        cabY - strip.top * PIXELS_PER_METRE,
        strip.metres * PIXELS_PER_METRE,
        (strip.top - strip.bottom) * PIXELS_PER_METRE,
        strip.left,
        strip.row,
        strip.width,
        STRIP,
      );
    }
  }

  private drawHaze(width: number, height: number, seeThrough: boolean): void {
    const { context } = this;
    if (this.haze?.size !== height || this.haze.seeThrough !== seeThrough) {
      const fill = context.createLinearGradient(0, 0, 0, height * HAZE_DEPTH);
      fill.addColorStop(0, seeThrough ? FADE : HAZE);
      fill.addColorStop(1, "rgba(24, 28, 40, 0)");
      this.haze = { size: height, seeThrough, fill };
    }
    context.fillStyle = this.haze.fill;
    if (seeThrough) context.globalCompositeOperation = "destination-out";
    context.fillRect(0, 0, width, height * HAZE_DEPTH);
    context.globalCompositeOperation = "source-over";
  }

  private groundLayout(frame: MapFrame): GroundLayout {
    const cached = this.layout;
    if (cached && cached.scale === frame.metresPerPixel && cached.size === frame.width) {
      return cached.layout;
    }
    const layout = groundLayout(frame);
    this.layout = { scale: frame.metresPerPixel, size: frame.width, layout };
    return layout;
  }

  private paintGround(
    frame: MapFrame,
    cabX: number,
    cabY: number,
    reach: number,
    seeThrough: boolean,
  ): void {
    const context = this.groundContext;
    const layer = seeThrough ? this.seeThroughLayer() : this.followLayer;
    const { bounds } = this.city;
    const [x, y] = frame.centre;
    const [cos, sin] = frame.facing;
    const offsetX = (bounds.minX - x) * PIXELS_PER_METRE;
    const offsetY = (bounds.maxY - y) * PIXELS_PER_METRE;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, this.ground.width, this.ground.height);
    if (!seeThrough) {
      context.fillStyle = OFF_MAP;
      context.fillRect(0, 0, this.ground.width, this.ground.height);
    }
    context.setTransform(
      sin,
      -cos,
      cos,
      sin,
      cabX + sin * offsetX - cos * offsetY,
      cabY - cos * offsetX - sin * offsetY,
    );
    const left = Math.max(0, Math.floor(-offsetX - reach * PIXELS_PER_METRE));
    const top = Math.max(0, Math.floor(offsetY - reach * PIXELS_PER_METRE));
    const right = Math.min(layer.width, Math.ceil(-offsetX + reach * PIXELS_PER_METRE));
    const bottom = Math.min(layer.height, Math.ceil(offsetY + reach * PIXELS_PER_METRE));
    if (right <= left || bottom <= top) return;
    const w = right - left;
    const h = bottom - top;
    if (!seeThrough) {
      context.fillStyle = BACKGROUND;
      context.fillRect(left, top, w, h);
    }
    context.drawImage(layer, left, top, w, h, left, top, w, h);
  }

  private seeThroughLayer(): HTMLCanvasElement {
    this.seeThroughRoads ??= this.cityLayer(this.followLayerFrame(), 1, false, 1);
    return this.seeThroughRoads;
  }

  private frameLayer(frame: MapFrame, scale: number): HTMLCanvasElement {
    const cached = this.frameLayers.get(this.current);
    if (cached) return cached;
    const layer = this.cityLayer(frame, scale, true, FRAME_MARKER_SCALE);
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
      facing: NORTH_UP,
      tilt: 0,
      depth: Infinity,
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
    this.strokePermanentClosures(context, frame, markerScale);
    this.strokeEvents(context, frame, markerScale);
    this.strokeShortcuts(context, frame, markerScale);
    return canvas;
  }

  private strokePermanentClosures(
    context: CanvasRenderingContext2D,
    frame: MapFrame,
    markerScale: number,
  ): void {
    const project = (point: Vec2) => toFramePoint(frame, point);
    const eventKeys = new Set(
      this.events
        .filter(isShutEvent)
        .flatMap((event) =>
          event.ends.map((b) => `${b.position[0]},${b.position[1]},${b.heading},${b.width}`),
        ),
    );
    const permanent = (this.city.props ?? [])
      .filter(isBlockade)
      .filter((b) => !eventKeys.has(`${b.position[0]},${b.position[1]},${b.heading},${b.width}`));
    if (permanent.length === 0 && (this.city.closureRibbons?.length ?? 0) === 0) return;

    context.setLineDash([]);
    context.lineCap = "round";
    if ((this.city.closureRibbons?.length ?? 0) > 0) {
      context.strokeStyle = INK;
      context.lineWidth = Math.max(2.2, 2.5 * markerScale);
      for (const line of this.city.closureRibbons ?? []) {
        context.beginPath();
        for (const point of line) context.lineTo(...project(point));
        context.stroke();
      }
      context.strokeStyle = GOLD;
      context.lineWidth = Math.max(1.2, 1.5 * markerScale);
      for (const line of this.city.closureRibbons ?? []) {
        context.beginPath();
        for (const point of line) context.lineTo(...project(point));
        context.stroke();
      }
    }
    for (const blockade of permanent) {
      const span = blockadeSpan(blockade);
      context.strokeStyle = INK;
      context.lineWidth = (EVENT_END_WIDTH + 1.5) * markerScale;
      context.beginPath();
      for (const point of span) context.lineTo(...project(point));
      context.stroke();
      context.strokeStyle = GOLD;
      context.lineWidth = EVENT_END_WIDTH * markerScale;
      context.beginPath();
      for (const point of span) context.lineTo(...project(point));
      context.stroke();
    }
  }

  private strokeEvents(
    context: CanvasRenderingContext2D,
    frame: MapFrame,
    markerScale: number,
  ): void {
    const project = (point: Vec2) => toFramePoint(frame, point);
    const palette = minimapColors(this.colorblind);
    for (const event of this.events) {
      const shut = isShutEvent(event);
      const eventWidth = Math.max(1.5, event.roadWidth / frame.metresPerPixel);
      context.strokeStyle = shut ? palette.eventShut : palette.eventRoadworks;
      context.lineWidth = eventWidth;
      context.lineCap = shut ? "round" : "butt";
      context.setLineDash(shut ? [] : [EVENT_DASH * markerScale, EVENT_DASH * markerScale]);
      context.beginPath();
      for (const point of event.path) context.lineTo(...project(point));
      context.stroke();
      if (shut && this.colorblind) {
        context.strokeStyle = "#ffffff";
        context.lineWidth = Math.max(1.5, eventWidth * 0.35);
        context.lineCap = "butt";
        context.setLineDash([2 * markerScale, 5 * markerScale]);
        context.beginPath();
        for (const point of event.path) context.lineTo(...project(point));
        context.stroke();
        context.strokeStyle = palette.eventShut;
      }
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
    shown.forEach((mark, i) =>
      this.glyph(anchors[i]!, (glyphCss / css) * depthScale(frame, mark.position)),
    );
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

  private glyph([x, y]: Vec2, size: number): void {
    const { context } = this;
    context.save();
    context.translate(x, y);
    context.scale(size / 2, size / 2);
    context.lineJoin = "round";
    context.fillStyle = INK;
    context.beginPath();
    context.arc(0, 0, 1, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = "#ffffff";
    context.beginPath();
    context.arc(0, 0, 0.6, 0, Math.PI * 2);
    context.lineWidth = 0.3;
    context.stroke();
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

  private liveEventZone(point: Vec2, radius: number, color: string, time: number): void {
    const { context } = this;
    const pulse = 1 + Math.sin(time * 4) * 0.08;
    const r = Math.max(8, radius * pulse);
    context.save();
    context.beginPath();
    context.arc(point[0], point[1], r, 0, Math.PI * 2);
    context.globalAlpha = 0.16;
    context.fillStyle = color;
    context.fill();
    context.globalAlpha = 1;
    context.lineWidth = 2.5;
    context.setLineDash([5, 4]);
    context.strokeStyle = color;
    context.stroke();
    context.setLineDash([]);
    context.restore();
  }

  private sirenMarker(point: Vec2, time: number): void {
    const flip = Math.floor(time * 8) % 2 === 0;
    const fill = flip ? "#2563eb" : "#ef4444";
    const pulse = 1 + Math.sin(time * 7) * 0.14;
    const size = 5.5 * pulse;
    this.marker(point, this.markerScale, (context) => {
      context.save();
      context.beginPath();
      context.arc(0, 0, size, 0, Math.PI * 2);
      context.fillStyle = fill;
      context.fill();
      context.lineWidth = 2;
      context.strokeStyle = "#ffffff";
      context.stroke();
      context.restore();
    });
  }

  private fugitiveMarker(point: Vec2, time: number): void {
    const flash = Math.floor(time * 8) % 2 === 0;
    const pulse = 1 + Math.sin(time * 8) * 0.2;
    this.marker(point, this.markerScale, (context) => {
      context.save();
      context.beginPath();
      context.arc(0, 0, 9.5 * pulse, 0, Math.PI * 2);
      context.strokeStyle = flash ? "#ef4444" : GOLD;
      context.lineWidth = 2.2;
      context.stroke();
      context.beginPath();
      context.arc(0, 0, 5.5, 0, Math.PI * 2);
      context.fillStyle = "#ef4444";
      context.fill();
      context.lineWidth = 2;
      context.strokeStyle = GOLD;
      context.stroke();
      context.restore();
    });
  }

  private hotPotatoMarker(point: Vec2, passes: number, color: string, time: number): void {
    const rate = 6 + passes * 1.2;
    const flash = Math.floor(time * rate) % 2 === 0;
    const pulse = 1 + Math.sin(time * rate) * 0.24;
    this.marker(point, this.markerScale, (context) => {
      context.save();
      context.beginPath();
      context.arc(0, 0, 10.5 * pulse, 0, Math.PI * 2);
      context.strokeStyle = flash ? color : GOLD;
      context.lineWidth = 2.5;
      context.stroke();
      context.beginPath();
      context.arc(0, 0, 6, 0, Math.PI * 2);
      context.fillStyle = color;
      context.fill();
      context.lineWidth = 2;
      context.strokeStyle = "#ffffff";
      context.stroke();
      context.restore();
    });
  }

  private busPortalMarker(point: Vec2, time: number): void {
    const pulse = 1 + Math.sin(time * 6) * 0.14;
    const size = 6.5 * pulse;
    this.marker(point, this.markerScale, (context) => {
      context.save();
      context.fillStyle = "#ef4444";
      context.strokeStyle = "#ffffff";
      context.lineWidth = 2;
      context.beginPath();
      context.rect(-size, -size * 0.72, size * 2, size * 1.44);
      context.fill();
      context.stroke();
      context.restore();
    });
  }

  private tourHubMarker(point: Vec2, time: number, count?: number): void {
    const pulse = 1 + Math.sin(time * 4.5) * 0.16;
    this.marker(point, this.markerScale, (context) => {
      context.save();
      context.beginPath();
      context.arc(0, 0, 11.5 * pulse, 0, Math.PI * 2);
      context.strokeStyle = GOLD;
      context.lineWidth = 2.6;
      context.stroke();
      context.beginPath();
      context.arc(0, 0, 7.5, 0, Math.PI * 2);
      context.fillStyle = "#ef4444";
      context.fill();
      context.lineWidth = 2;
      context.strokeStyle = GOLD;
      context.stroke();
      if (count !== undefined && count > 0) {
        context.fillStyle = "#ffffff";
        context.font = "800 9px system-ui, sans-serif";
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillText(String(count), 0, 0.5);
      }
      context.restore();
    });
  }

  private chaosOrbMarker(point: Vec2, color: string, live: boolean, time: number): void {
    const pulse = 1 + Math.sin(time * 6) * 0.16;
    const size = (live ? 9 : 7) * pulse;
    this.marker(point, this.markerScale, (context) => {
      context.save();
      context.rotate(Math.PI / 4);
      context.fillStyle = color;
      context.strokeStyle = "#ffffff";
      context.lineWidth = 2.5;
      context.beginPath();
      context.rect(-size / 2, -size / 2, size, size);
      context.fill();
      context.stroke();
      context.restore();
    });
  }

  private dot(
    point: Vec2,
    radius: number,
    color: string,
    outline = false,
    outlineColor = INK,
  ): void {
    this.marker(point, this.markerScale, (context) => {
      context.fillStyle = color;
      context.beginPath();
      context.arc(0, 0, radius, 0, Math.PI * 2);
      context.fill();
      if (!outline) return;
      context.lineWidth = 2;
      context.strokeStyle = outlineColor;
      context.stroke();
    });
  }

  private shapedMarker(
    point: Vec2,
    radius: number,
    color: string,
    shape: CustomerMarkerShape,
    outlineColor: string,
  ): void {
    this.marker(point, this.markerScale, (context) => {
      context.fillStyle = color;
      context.beginPath();
      if (shape === "circle") {
        context.arc(0, 0, radius, 0, Math.PI * 2);
      } else if (shape === "triangle") {
        context.moveTo(0, -radius * 1.25);
        context.lineTo(radius * 1.15, radius * 0.95);
        context.lineTo(-radius * 1.15, radius * 0.95);
        context.closePath();
      } else if (shape === "diamond") {
        context.moveTo(0, -radius * 1.25);
        context.lineTo(radius * 1.25, 0);
        context.lineTo(0, radius * 1.25);
        context.lineTo(-radius * 1.25, 0);
        context.closePath();
      } else {
        context.rect(-radius * 0.9, -radius * 0.9, radius * 1.8, radius * 1.8);
      }
      context.fill();
      context.lineWidth = 2;
      context.strokeStyle = outlineColor;
      context.stroke();
    });
  }

  private targetRing(point: Vec2, radius: number): void {
    this.marker(point, this.markerScale, (context) => {
      context.beginPath();
      context.arc(0, 0, radius, 0, Math.PI * 2);
      context.lineWidth = 1.8;
      context.strokeStyle = "#ffffff";
      context.stroke();
    });
  }

  private route(points: readonly Vec2[], fill: string, opacity = 1): void {
    const { context } = this;
    if (opacity < 1) {
      context.save();
      context.globalAlpha =
        (typeof context.globalAlpha === "number" ? context.globalAlpha : 1) * opacity;
    }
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
    if (opacity < 1) context.restore();
  }

  private flag(point: Vec2): void {
    this.marker(point, this.markerScale, (context) => {
      const { cell, pole, cloth } = FLAG_GLYPH;
      context.fillStyle = INK;
      context.fillRect(...pole);
      context.fillRect(...cloth);
      for (let row = 0; row < 3; row++) {
        for (let column = 0; column < 4; column++) {
          context.fillStyle = (row + column) % 2 === 0 ? "#ffffff" : INK;
          context.fillRect(cloth[0] + 1 + column * cell, cloth[1] + 1 + row * cell, cell, cell);
        }
      }
    });
  }

  private parcel(point: Vec2, item: ItemId): void {
    this.marker(point, this.markerScale, (context) => {
      context.fillStyle = ITEM_COLORS[item];
      context.fillRect(-3, -3, 6, 6);
      context.fillStyle = "#ffffff";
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

interface GroundStrip {
  row: number;
  left: number;
  width: number;
  top: number;
  bottom: number;
  metres: number;
}

interface GroundLayout {
  strips: GroundStrip[];
  side: number;
  ahead: number;
  behind: number;
  across: number;
  along: number;
}

function groundLayout(frame: MapFrame): GroundLayout {
  const strips = groundStrips(frame);
  const side = Math.max(...strips.map((strip) => strip.metres / 2));
  const ahead = strips[0]!.top;
  const behind = -strips.at(-1)!.bottom;
  return {
    strips,
    side,
    ahead,
    behind,
    across: Math.ceil(2 * side * PIXELS_PER_METRE),
    along: Math.ceil((ahead + behind) * PIXELS_PER_METRE),
  };
}

function groundStrips(frame: MapFrame): GroundStrip[] {
  const radius = frame.width / 2;
  const strips: GroundStrip[] = [];
  for (let row = 0; row < frame.height; row += STRIP) {
    const nearest = Math.min(Math.abs(row - radius), Math.abs(row + STRIP - radius));
    const inside = row < radius && row + STRIP > radius ? 0 : nearest;
    const half = Math.min(radius, Math.sqrt(radius * radius - inside * inside) + 1);
    const width = 2 * half;
    strips.push({
      row,
      left: radius - half,
      width,
      top: groundRow(frame, row).forward,
      bottom: groundRow(frame, row + STRIP).forward,
      metres: width * frame.metresPerPixel * groundRow(frame, row + STRIP / 2).stretch,
    });
  }
  return strips;
}
