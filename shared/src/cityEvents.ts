import type {
  BlockadeProp,
  CityData,
  CityEventKind,
  ManualEventSpawn,
  Road,
  ShortcutGate,
  SmashableKind,
  SmashableProp,
  Vec2,
} from "./city.ts";
import { blockadeConeProps, derivedSmashableProps } from "./derivedProps.ts";
import { dropoffPoints } from "./dropoff.ts";
import {
  blockadeSpan,
  distanceToSegment,
  insidePerimeter,
  isBlockade,
  segmentsCross,
} from "./perimeter.ts";
import { CollisionWorld, SMASHABLE_RADIUS } from "./physics.ts";
import { mulberry32 } from "./random.ts";
import { RoadGraph } from "./roadGraph.ts";

export type { CityEventKind };

const SHUT_EVENT_KINDS: ReadonlySet<CityEventKind> = new Set(["protest", "collapse"]);

export interface CityEvent {
  kind: CityEventKind;
  street: string | null;
  path: Vec2[];
  roadWidth: number;
  ends: [BlockadeProp, BlockadeProp];
  obstacles: SmashableProp[];
}

export interface CityEventsResponse {
  day: string;
  events: CityEvent[];
}

export const SHUT_SPAWN_KEEPOUT = 14;
export const SHUT_MAX_LENGTH = 28;

export const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function dayKey(at: Date): string {
  return at.toISOString().slice(0, 10);
}

export function isDayKey(value: string): boolean {
  if (!DAY_KEY_PATTERN.test(value)) return false;
  const at = Date.parse(value);
  return Number.isFinite(at) && dayKey(new Date(at)) === value;
}

export function isShutEvent(event: CityEvent): boolean {
  return SHUT_EVENT_KINDS.has(event.kind);
}

const JUNCTION_MARGIN = 10;
const SHUT_MIN_LENGTH = 20;
const ROADWORKS_MIN_LENGTH = 30;
const ROADWORKS_MAX_LENGTH = 70;
const ROADWORKS_MIN_WIDTH = 7;
const PERIMETER_MARGIN = 30;
const BLOCKADE_CLEARANCE = 30;
const SHORTCUT_GATE_KEEPOUT = 30;
const RAMP_CLEARANCE = 15;
const BRIDGE_CLEARANCE = 20;
const WATER_STEP = 1;
const SEAL_STEP = 0.5;
const SEAL_REACH = 14;
const SEAL_PROBE = 0.3;
const SEAL_OVERLAP = 1;
const SEAL_BACKING = 2.0;
const SEAL_BACKING_PROBE = 0.9;
const DROPOFF_CLEARANCE = 20;
const MAX_SPAWNS_PER_SHUT = 6;
const MAX_SPAWN_SHARE = 0.1;
const SNAP_SLACK = 1;
const DETOUR_LEAD = 12;
const MAX_DETOUR = 500;
const BARRIER_SPACING = 2.4;
const BARRIER_OFFSET = 0.4;
const TAPER_LENGTH = 6;
const TAPER_CONES = 4;
const OBSTACLE_SPAWN_CLEARANCE = 4;
const MIN_OBSTACLES = 8;
const EVENT_SPACING = 150;
const MAX_ATTEMPTS = 40;
const SPARE_DAY_BUILDS = 4;
const MIN_EVENTS = 2;
const MAX_EVENTS = 10;
const PATH_VERTEX_GAP = 0.5;

interface Track {
  road: Road;
  arcs: number[];
  total: number;
}

interface Span {
  track: Track;
  from: number;
  to: number;
}

interface Placement {
  track: Track;
  from: number;
  to: number;
  path: Vec2[];
  midpoint: Vec2;
  headings: [number, number];
}

interface Placed {
  placement: Placement;
  event: CityEvent;
}

interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function pickCityEvents(city: CityData, day: string): CityEvent[] {
  const random = mulberry32(hashText(`${city.id}:${day}`));
  const picker = new EventPicker(city, random);
  const cfg = city.eventSpawns;
  if (cfg?.mode === "manual") {
    const built = cfg.manual.map((spec) => picker.buildManual(spec));
    const limit = eventTarget(city.bounds);
    if (built.length <= limit) return built;
    for (let i = built.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [built[i], built[j]] = [built[j]!, built[i]!];
    }
    return built.slice(0, limit);
  }
  if (cfg?.manual.length) {
    for (const spec of cfg.manual) picker.addManual(spec);
  }
  return picker.pick();
}

class EventPicker {
  private readonly world: CollisionWorld;
  private readonly graph: RoadGraph;
  private readonly dropoffs: (Vec2 | null)[];
  private readonly snaps: (number | undefined)[];
  private readonly blockedCache = new Map<string, boolean>();
  private readonly blockades: BlockadeProp[];
  private readonly ramps: Vec2[];
  private readonly bridgePoints: Vec2[];
  private readonly shortcutGates: Vec2[];
  private readonly shutSpans: Span[];
  private readonly roadworksSpans: Span[];
  private readonly spawnBudget: number;
  private readonly target: number;
  private readonly placed: Placed[] = [];
  private dayBuilds = 0;

  constructor(
    private readonly city: CityData,
    private readonly random: () => number,
  ) {
    this.world = new CollisionWorld(city);
    this.graph = new RoadGraph(city.roads, this.baseBlocked);
    this.dropoffs = dropoffPoints(city, this.world, this.graph);
    this.snaps = city.spawnPoints.map(([x, y]) => this.graph.snap(x, y)?.distance);
    this.blockades = city.props.filter(isBlockade);
    this.ramps = city.props.filter((prop) => prop.kind === "ramp").map((prop) => prop.position);
    this.bridgePoints = city.roads.filter((road) => road.bridge).flatMap((road) => road.points);
    this.shortcutGates = (city.shortcuts ?? []).flatMap(({ gates }) =>
      [gates[0]!, gates.at(-1)!].map(gateMidpoint),
    );
    this.spawnBudget = Math.floor(city.spawnPoints.length * MAX_SPAWN_SHARE);
    this.target = eventTarget(city.bounds);
    const spans = candidateSpans(city.roads);
    this.shutSpans = spans.filter((span) => span.to - span.from >= SHUT_MIN_LENGTH);
    this.roadworksSpans = spans.filter(
      (span) =>
        span.to - span.from >= ROADWORKS_MIN_LENGTH && span.track.road.width >= ROADWORKS_MIN_WIDTH,
    );
  }

  pick(): CityEvent[] {
    const shutCount = Math.ceil(this.target / 2);
    const roadworksCount = this.target - shutCount;
    const manualShut = this.shutPlaced().length;
    const manualRoadworks = this.placed.length - manualShut;
    for (let n = manualShut; n < shutCount; n++) {
      const kind: CityEventKind = this.shutPlaced().length % 2 === 0 ? "protest" : "collapse";
      this.place(() => this.shutCandidate(kind));
    }
    for (let n = manualRoadworks; n < roadworksCount; n++) {
      this.place(() => this.roadworksCandidate());
    }
    return this.placed.map(({ event }) => event);
  }

  buildManual(spec: ManualEventSpawn): CityEvent {
    const halfLen = spec.length / 2;
    const cos = Math.cos(spec.heading);
    const sin = Math.sin(spec.heading);
    const start: Vec2 = [
      roundTenth(spec.position[0] - cos * halfLen),
      roundTenth(spec.position[1] - sin * halfLen),
    ];
    const end: Vec2 = [
      roundTenth(spec.position[0] + cos * halfLen),
      roundTenth(spec.position[1] + sin * halfLen),
    ];
    const path: Vec2[] = [start, end];
    const heading = roundHeading(spec.heading);
    if (spec.kind === "roadworks") {
      const side = this.random() < 0.5 ? 1 : -1;
      return {
        kind: "roadworks",
        street: spec.street ?? null,
        path,
        roadWidth: spec.roadWidth,
        ends: [
          blockadeAt(start, heading, spec.roadWidth),
          blockadeAt(end, heading, spec.roadWidth),
        ],
        obstacles: this.roadworksObstacles(path, spec.roadWidth / 2, side),
      };
    }
    const first =
      this.sealAt(start, heading, spec.roadWidth / 2) ??
      blockadeAt(start, heading, spec.roadWidth + SEAL_OVERLAP);
    const last =
      this.sealAt(end, heading, spec.roadWidth / 2) ??
      blockadeAt(end, heading, spec.roadWidth + SEAL_OVERLAP);
    return {
      kind: spec.kind,
      street: spec.street ?? null,
      path,
      roadWidth: spec.roadWidth,
      ends: [first, last],
      obstacles: [],
    };
  }

  addManual(spec: ManualEventSpawn): void {
    const event = this.buildManual(spec);
    const heading = roundHeading(spec.heading);
    const placement: Placement = {
      track: {
        road: { kind: "major", width: spec.roadWidth, bridge: false, points: event.path },
        arcs: [0, spec.length],
        total: spec.length,
      },
      from: 0,
      to: spec.length,
      path: event.path,
      midpoint: [...spec.position],
      headings: [heading, heading],
    };
    this.placed.push({ placement, event });
  }

  private place(candidate: () => Placed | null | undefined): void {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const placed = candidate();
      if (placed === undefined) return;
      if (placed === null) continue;
      this.placed.push(placed);
      return;
    }
  }

  private shutCandidate(kind: CityEventKind): Placed | null | undefined {
    if (this.dayBuilds >= this.target + SPARE_DAY_BUILDS) return undefined;
    const placement = this.draw(this.shutSpans, SHUT_MIN_LENGTH, SHUT_MAX_LENGTH);
    if (!placement) return placement;
    const first = this.seal(placement.path[0]!, placement.headings[0], placement.track);
    const last = this.seal(placement.path.at(-1)!, placement.headings[1], placement.track);
    if (!first || !last) return null;
    const event: CityEvent = {
      kind,
      street: placement.track.road.name ?? null,
      path: placement.path,
      roadWidth: placement.track.road.width,
      ends: [first, last],
      obstacles: [],
    };
    if (
      this.dropoffs.some(
        (point) => point && distanceToPath(...point, event.path) < DROPOFF_CLEARANCE,
      )
    ) {
      return null;
    }
    const placed = { placement, event };
    const shut = [...this.shutPlaced(), placed];
    const removed = this.removedSpawns(shut.map(({ event }) => event));
    if (removed.count > this.spawnBudget || removed.byLast > MAX_SPAWNS_PER_SHUT) return null;
    return this.keepsCityOpen(shut) ? placed : null;
  }

  private roadworksCandidate(): Placed | null | undefined {
    const placement = this.draw(this.roadworksSpans, ROADWORKS_MIN_LENGTH, ROADWORKS_MAX_LENGTH);
    if (!placement) return placement;
    const side = this.random() < 0.5 ? 1 : -1;
    const obstacles = this.roadworksObstacles(placement.path, placement.track.road.width / 2, side);
    if (obstacles.length < MIN_OBSTACLES) return null;
    const width = placement.track.road.width;
    return {
      placement,
      event: {
        kind: "roadworks",
        street: placement.track.road.name ?? null,
        path: placement.path,
        roadWidth: width,
        ends: [
          blockadeAt(placement.path[0]!, placement.headings[0], width),
          blockadeAt(placement.path.at(-1)!, placement.headings[1], width),
        ],
        obstacles,
      },
    };
  }

  private draw(
    spans: readonly Span[],
    minLength: number,
    maxLength: number,
  ): Placement | null | undefined {
    if (spans.length === 0) return undefined;
    const span = spans[Math.floor(this.random() * spans.length)]!;
    const room = span.to - span.from;
    const length = minLength + this.random() * (Math.min(maxLength, room) - minLength);
    const from = span.from + this.random() * (room - length);
    const placement = placementOf(span.track, from, from + length);
    return this.fitsSite(placement) ? placement : null;
  }

  private fitsSite({ path, midpoint }: Placement): boolean {
    const { bounds } = this.city;
    const excluded = (this.city.eventSpawns?.exclude ?? []).some(
      ({ position, radius }) =>
        Math.hypot(midpoint[0] - position[0], midpoint[1] - position[1]) <= radius ||
        distanceToPath(position[0], position[1], path) <= radius,
    );
    if (excluded) return false;
    return (
      path.every(([x, y]) => insidePerimeter(bounds, x, y, PERIMETER_MARGIN)) &&
      this.placed.every(
        ({ placement }) =>
          Math.hypot(placement.midpoint[0] - midpoint[0], placement.midpoint[1] - midpoint[1]) >=
          EVENT_SPACING,
      ) &&
      this.blockades.every(
        (blockade) => pathToSegment(path, ...blockadeSpan(blockade)) >= BLOCKADE_CLEARANCE,
      ) &&
      this.ramps.every((point) => distanceToPath(...point, path) >= RAMP_CLEARANCE) &&
      this.bridgePoints.every((point) => distanceToPath(...point, path) >= BRIDGE_CLEARANCE) &&
      this.shortcutGates.every((gate) => distanceToPath(...gate, path) >= SHORTCUT_GATE_KEEPOUT) &&
      !samplePath(path, WATER_STEP).some(([x, y]) => this.world.isInWater(x, y))
    );
  }

  private seal(point: Vec2, heading: number, track: Track): BlockadeProp | null {
    return this.sealAt(point, heading, track.road.width / 2);
  }

  private sealAt(point: Vec2, heading: number, half: number): BlockadeProp | null {
    const left = this.wallDistance(point, heading + Math.PI / 2, half);
    const right = this.wallDistance(point, heading - Math.PI / 2, half);
    if (left === null || right === null) return null;
    const shift = (left - right) / 2;
    const centre: Vec2 = [
      point[0] - Math.sin(heading) * shift,
      point[1] + Math.cos(heading) * shift,
    ];
    return blockadeAt(centre, heading, left + right + SEAL_OVERLAP);
  }

  private wallDistance(point: Vec2, direction: number, start: number): number | null {
    const dx = Math.cos(direction);
    const dy = Math.sin(direction);
    for (let distance = start; distance <= start + SEAL_REACH; distance += SEAL_STEP) {
      if (this.world.isBlocked(point[0] + dx * distance, point[1] + dy * distance, SEAL_PROBE)) {
        for (let extra = SEAL_STEP; extra <= SEAL_BACKING + 1e-9; extra += SEAL_STEP) {
          const bx = point[0] + dx * (distance + extra);
          const by = point[1] + dy * (distance + extra);
          if (
            !this.world.isBlocked(bx, by, SEAL_BACKING_PROBE) &&
            !this.world.insideBuilding(bx, by)
          ) {
            return null;
          }
        }
        return distance;
      }
    }
    return null;
  }

  private shutPlaced(): Placed[] {
    return this.placed.filter(({ event }) => isShutEvent(event));
  }

  private removedSpawns(shut: readonly CityEvent[]): { count: number; byLast: number } {
    const last = shut.at(-1)!;
    let count = 0;
    let byLast = 0;
    for (const [x, y] of this.city.spawnPoints) {
      if (shut.some((event) => distanceToPath(x, y, event.path) < SHUT_SPAWN_KEEPOUT)) count++;
      if (distanceToPath(x, y, last.path) < SHUT_SPAWN_KEEPOUT) byLast++;
    }
    return { count, byLast };
  }

  private keepsCityOpen(shut: readonly Placed[]): boolean {
    this.dayBuilds++;
    const events = shut.map(({ event }) => event);
    const day = applyCityEvents(this.city, events);
    const closures = new CollisionWorld({
      bounds: day.bounds,
      buildings: [],
      areas: [],
      roads: [],
      props: events.flatMap((event) => event.ends),
    });
    const graph = new RoadGraph(
      day.roads,
      (x, y, radius) => this.baseBlocked(x, y, radius) || closures.isBlocked(x, y, radius),
    );
    if (!this.keepsSpawnsRouted(graph, events)) return false;
    if (shut.some(({ placement }) => detourLength(graph, placement) > MAX_DETOUR)) return false;
    return this.keepsDropoffs(dropoffPoints(day, new CollisionWorld(day), graph));
  }

  private keepsSpawnsRouted(graph: RoadGraph, shut: readonly CityEvent[]): boolean {
    return this.city.spawnPoints.every(([x, y], index) => {
      const base = this.snaps[index];
      if (base === undefined) return true;
      if (shut.some((event) => distanceToPath(x, y, event.path) < SHUT_SPAWN_KEEPOUT)) return true;
      const snap = graph.snap(x, y);
      return snap !== undefined && snap.distance <= base + SNAP_SLACK;
    });
  }

  private keepsDropoffs(dropoffs: readonly (Vec2 | null)[]): boolean {
    return this.dropoffs.every((point, index) => point === null || dropoffs[index] !== null);
  }

  private roadworksObstacles(path: readonly Vec2[], half: number, side: number): SmashableProp[] {
    const length = pathLength(path);
    const obstacles: SmashableProp[] = [];
    const add = (kind: SmashableKind, along: number, offset: number, turn: number) => {
      const { point, heading } = pointAlong(path, along);
      const normal = heading + Math.PI / 2;
      obstacles.push({
        kind,
        position: roundPoint([
          point[0] + Math.cos(normal) * offset * side,
          point[1] + Math.sin(normal) * offset * side,
        ]),
        heading: roundHeading(heading + turn),
      });
    };
    const taper = Math.min(TAPER_LENGTH, length * 0.25);
    for (let along = taper; along <= length - taper; along += BARRIER_SPACING) {
      add("barrier", along, BARRIER_OFFSET, Math.PI / 2);
    }
    for (let cone = 0; cone < TAPER_CONES; cone++) {
      const t = cone / (TAPER_CONES - 1);
      const offset = half - (half - BARRIER_OFFSET) * t;
      add("cone", taper * t, offset, 0);
      add("cone", length - taper * t, offset, 0);
    }
    add("barrier", length / 3, half / 2, 0);
    add("barrier", (length * 2) / 3, half / 2, 0);
    return obstacles.filter(
      ({ kind, position: [x, y] }) =>
        !this.world.isBlocked(x, y, SMASHABLE_RADIUS[kind]) &&
        this.city.spawnPoints.every(
          ([sx, sy]) => Math.hypot(sx - x, sy - y) >= OBSTACLE_SPAWN_CLEARANCE,
        ),
    );
  }

  private readonly baseBlocked = (x: number, y: number, radius: number): boolean => {
    const key = `${x},${y},${radius}`;
    let blocked = this.blockedCache.get(key);
    if (blocked === undefined) {
      blocked = this.world.isBlocked(x, y, radius) || this.world.isInWater(x, y);
      this.blockedCache.set(key, blocked);
    }
    return blocked;
  };
}

export function applyCityEvents(city: CityData, events: readonly CityEvent[]): CityData {
  const shut = events.filter(isShutEvent);
  const withEvents: CityData = {
    ...city,
    props: [
      ...city.props,
      ...shut.flatMap((event) => event.ends),
      ...events.flatMap((event) => event.obstacles),
    ],
    spawnPoints: city.spawnPoints.filter(
      ([x, y]) => !shut.some((event) => distanceToPath(x, y, event.path) < SHUT_SPAWN_KEEPOUT),
    ),
  };
  return {
    ...withEvents,
    props: [
      ...withEvents.props,
      ...shut.flatMap((event) => event.ends.flatMap(blockadeConeProps)),
      ...derivedSmashableProps(withEvents),
    ],
  };
}

function hashText(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  }
  return hash >>> 0;
}

function eventTarget(bounds: CityData["bounds"]): number {
  const areaKm2 = ((bounds.maxX - bounds.minX) * (bounds.maxY - bounds.minY)) / 1e6;
  return Math.min(MAX_EVENTS, Math.max(MIN_EVENTS, Math.round(2 + areaKm2 * 1.65)));
}

function trackOf(road: Road): Track {
  const arcs = [0];
  for (let i = 1; i < road.points.length; i++) {
    const [ax, ay] = road.points[i - 1]!;
    const [bx, by] = road.points[i]!;
    arcs.push(arcs[i - 1]! + Math.hypot(bx - ax, by - ay));
  }
  return { road, arcs, total: arcs.at(-1)! };
}

function boxOf(points: readonly Vec2[], margin: number): Box {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return {
    minX: Math.min(...xs) - margin,
    minY: Math.min(...ys) - margin,
    maxX: Math.max(...xs) + margin,
    maxY: Math.max(...ys) + margin,
  };
}

function boxesOverlap(a: Box, b: Box): boolean {
  return a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;
}

function candidateSpans(roads: readonly Road[]): Span[] {
  const boxes = roads.map((road) => boxOf(road.points, 0));
  return roads.flatMap((road, index) => {
    if ((road.kind !== "major" && road.kind !== "minor") || road.bridge) return [];
    const track = trackOf(road);
    const reach = boxOf(road.points, road.width / 2);
    const junctions = [0, track.total];
    roads.forEach((other, otherIndex) => {
      if (otherIndex === index || !boxesOverlap(reach, boxes[otherIndex]!)) return;
      junctions.push(...touchArcs(track, other));
    });
    junctions.sort((a, b) => a - b);
    const spans: Span[] = [];
    for (let i = 1; i < junctions.length; i++) {
      const from = junctions[i - 1]! + JUNCTION_MARGIN;
      const to = junctions[i]! - JUNCTION_MARGIN;
      if (to - from >= SHUT_MIN_LENGTH) spans.push({ track, from, to });
    }
    return spans;
  });
}

function touchArcs(track: Track, other: Road): number[] {
  const { points } = track.road;
  const half = track.road.width / 2;
  const arcs: number[] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    for (const vertex of other.points) {
      if (distanceToSegment(vertex[0], vertex[1], a, b) <= half) {
        arcs.push(track.arcs[i - 1]! + projection(vertex, a, b));
      }
    }
    for (let j = 1; j < other.points.length; j++) {
      const c = other.points[j - 1]!;
      const d = other.points[j]!;
      if (segmentsCross(a, b, c, d)) arcs.push(track.arcs[i - 1]! + crossing(a, b, c, d));
    }
  }
  return arcs;
}

function projection(point: Vec2, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy);
  if (length === 0) return 0;
  const along = ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / length;
  return Math.max(0, Math.min(length, along));
}

function crossing(a: Vec2, b: Vec2, c: Vec2, d: Vec2): number {
  const rx = b[0] - a[0];
  const ry = b[1] - a[1];
  const sx = d[0] - c[0];
  const sy = d[1] - c[1];
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / (rx * sy - ry * sx);
  return t * Math.hypot(rx, ry);
}

function trackPoint(track: Track, along: number): { point: Vec2; heading: number } {
  const { points } = track.road;
  let i = 1;
  while (i < points.length - 1 && track.arcs[i]! < along) i++;
  const a = points[i - 1]!;
  const b = points[i]!;
  const length = track.arcs[i]! - track.arcs[i - 1]!;
  const t = length === 0 ? 0 : (along - track.arcs[i - 1]!) / length;
  return {
    point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
    heading: Math.atan2(b[1] - a[1], b[0] - a[0]),
  };
}

function placementOf(track: Track, from: number, to: number): Placement {
  const start = trackPoint(track, from);
  const end = trackPoint(track, to);
  const inner = track.road.points.filter(
    (_, i) => track.arcs[i]! > from + PATH_VERTEX_GAP && track.arcs[i]! < to - PATH_VERTEX_GAP,
  );
  return {
    track,
    from,
    to,
    path: [start.point, ...inner, end.point].map(roundPoint),
    midpoint: trackPoint(track, (from + to) / 2).point,
    headings: [roundHeading(start.heading), roundHeading(end.heading)],
  };
}

function blockadeAt(position: Vec2, heading: number, width: number): BlockadeProp {
  return { kind: "blockade", position: roundPoint(position), heading, width: roundTenth(width) };
}

function detourLength(graph: RoadGraph, placement: Placement): number {
  const { track, from, to } = placement;
  const before = trackPoint(track, Math.max(0, from - DETOUR_LEAD)).point;
  const after = trackPoint(track, Math.min(track.total, to + DETOUR_LEAD)).point;
  const route = graph.path(before, after);
  return route ? pathLength(route) : Infinity;
}

function pathLength(path: readonly Vec2[]): number {
  let length = 0;
  for (let i = 1; i < path.length; i++) {
    length += Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]);
  }
  return length;
}

function pointAlong(path: readonly Vec2[], along: number): { point: Vec2; heading: number } {
  let walked = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (walked + length >= along || i === path.length - 1) {
      const t = length === 0 ? 0 : Math.max(0, Math.min(1, (along - walked) / length));
      return {
        point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
        heading: Math.atan2(b[1] - a[1], b[0] - a[0]),
      };
    }
    walked += length;
  }
  return { point: path[0]!, heading: 0 };
}

function samplePath(path: readonly Vec2[], step: number): Vec2[] {
  const length = pathLength(path);
  const count = Math.max(1, Math.ceil(length / step));
  return Array.from({ length: count + 1 }, (_, i) => pointAlong(path, (length * i) / count).point);
}

function pathToSegment(path: readonly Vec2[], a: Vec2, b: Vec2): number {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const c = path[i - 1]!;
    const d = path[i]!;
    if (segmentsCross(a, b, c, d)) return 0;
    best = Math.min(
      best,
      distanceToSegment(a[0], a[1], c, d),
      distanceToSegment(b[0], b[1], c, d),
      distanceToSegment(c[0], c[1], a, b),
      distanceToSegment(d[0], d[1], a, b),
    );
  }
  return best;
}

function roundTenth(value: number): number {
  return Math.round(value * 10) / 10;
}

function roundPoint([x, y]: Vec2): Vec2 {
  return [roundTenth(x), roundTenth(y)];
}

function gateMidpoint({ left, right }: ShortcutGate): Vec2 {
  return [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2];
}

function roundHeading(heading: number): number {
  return Math.round(heading * 1000) / 1000;
}

function distanceToPath(x: number, y: number, path: readonly Vec2[]): number {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    best = Math.min(best, distanceToSegment(x, y, path[i - 1]!, path[i]!));
  }
  return best;
}

export function trafficCuts(events: readonly CityEvent[]): BlockadeProp[] {
  return events.filter((event) => event.kind === "roadworks").flatMap((event) => event.ends);
}
