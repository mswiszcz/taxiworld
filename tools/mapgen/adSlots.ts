import {
  pointInPolygon,
  type AdSlot,
  type AdSlotKind,
  type Building,
  type CityData,
  type LatLon,
  type Road,
  type Vec2,
} from "@taxiworld/shared";
import { closestPointOnSegment, round1, signedArea } from "./geometry.ts";
import { hashUnit } from "./hash.ts";
import type { OsmElement } from "./osm.ts";
import { JUNCTION_CLEARANCE, alongRoad } from "./props.ts";
import {
  WALL_MIN_HEIGHT,
  createAdSlotCheck,
  createSegmentGrid,
  type AdCheckSite,
  type AdSlotCheck,
} from "./validate.ts";

type PlacedKind = Exclude<AdSlotKind, "wall">;

export interface AdvertisingNode {
  kind: PlacedKind;
  position: Vec2;
}

export interface AdSite extends AdCheckSite {
  buildings: Building[];
  solids: Vec2[][];
  advertising: AdvertisingNode[];
}

export type AdPlacement = Omit<AdSlot, "id">;

export type SlotHistory = Pick<CityData, "adSlots" | "nextAdSlotId">;

interface Ranked {
  slot: AdPlacement;
  rank: number;
}

const KIND_ORDER: AdSlotKind[] = ["billboard", "post", "wall"];
const MAX_SLOTS: Record<AdSlotKind, number> = { billboard: 160, post: 340, wall: 360 };
const SPACING: Record<AdSlotKind, number> = { billboard: 60, post: 28, wall: 44 };
const POST_BILLBOARD_GAP = 10;
const SLOT_MATCH_DISTANCE = 2;
const BILLBOARD_STEP = 25;
const BILLBOARD_SETBACK = 4;
const BILLBOARD_TURN = (35 * Math.PI) / 180;
const BILLBOARD_MAX_PUSH = 5;
const POST_ALONG = 12;
const POST_STEP = 26;
const POST_SETBACK = 2;
const JUNCTION_ARMS = 3;
const WALL_MIN_LENGTH = 8;
const WALL_ROAD_REACH = 25;
const WALL_ROAD_AHEAD = 5;

const ADVERTISING_KINDS = new Map<string, PlacedKind>([
  ["billboard", "billboard"],
  ["column", "post"],
  ["poster_box", "post"],
]);

const distance = (a: Vec2, b: Vec2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const roundVec = (p: Vec2): Vec2 => [round1(p[0]), round1(p[1])];
const roundAngle = (a: number): number =>
  Math.round(Math.atan2(Math.sin(a), Math.cos(a)) * 1000) / 1000;
const pointKey = ([x, y]: Vec2): number =>
  Math.imul(Math.round(x * 10), 73856093) ^ Math.imul(Math.round(y * 10), 19349663);
const candidate = (kind: AdSlotKind, position: Vec2, heading: number): AdPlacement => ({
  kind,
  position: roundVec(position),
  heading: roundAngle(heading),
});
const byPosition = (a: AdPlacement, b: AdPlacement): number =>
  a.position[0] - b.position[0] || a.position[1] - b.position[1];

export function advertisingNodes(
  elements: OsmElement[],
  project: (point: LatLon) => Vec2,
): AdvertisingNode[] {
  return elements.flatMap((element) => {
    const kind = ADVERTISING_KINDS.get(element.tags?.advertising ?? "");
    return element.type === "node" && kind ? [{ kind, position: project(element) }] : [];
  });
}

function nearestRoad(point: Vec2, roads: Road[]): { point: Vec2; road: Road; along: Vec2 } | null {
  let best: { point: Vec2; road: Road; along: Vec2; distance: number } | null = null;
  for (const road of roads) {
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1]!;
      const b = road.points[i]!;
      const closest = closestPointOnSegment(point, a, b);
      const gap = distance(point, closest);
      if (!best || gap < best.distance) {
        best = { point: closest, road, along: [b[0] - a[0], b[1] - a[1]], distance: gap };
      }
    }
  }
  return best;
}

function billboard(face: Vec2, normal: number, check: AdSlotCheck): AdPlacement | null {
  for (const turn of [-BILLBOARD_TURN, BILLBOARD_TURN, 0]) {
    for (let back = 0; back <= BILLBOARD_MAX_PUSH; back++) {
      const position: Vec2 = [face[0] - back * Math.cos(normal), face[1] - back * Math.sin(normal)];
      const slot = candidate("billboard", position, normal + turn);
      if (check(slot) === null) return slot;
    }
  }
  return null;
}

function osmCandidates(site: AdSite, check: AdSlotCheck): AdPlacement[] {
  return site.advertising.flatMap(({ kind, position }) => {
    const road = nearestRoad(position, site.roads);
    if (!road) return [];
    const gap = distance(position, road.point);
    const heading =
      gap > 0.01
        ? Math.atan2(road.point[1] - position[1], road.point[0] - position[0])
        : Math.atan2(road.along[0], -road.along[1]);
    if (kind === "post") return [candidate(kind, position, heading)];
    const setback = road.road.width / 2 + BILLBOARD_SETBACK;
    const face: Vec2 = [
      road.point[0] - setback * Math.cos(heading),
      road.point[1] - setback * Math.sin(heading),
    ];
    return billboard(face, heading, check) ?? [];
  });
}

const endKey = (p: Vec2): string => `${p[0]},${p[1]}`;

function endCounts(roads: Road[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const road of roads) {
    for (const end of [road.points[0]!, road.points[road.points.length - 1]!]) {
      counts.set(endKey(end), (counts.get(endKey(end)) ?? 0) + 1);
    }
  }
  return counts;
}

function billboardRoadChains(roads: Road[], counts: Map<string, number>): Road[] {
  const pieces = roads.filter(
    (r) => !r.bridge && (r.kind === "major" || (r.kind === "minor" && r.width >= 10)),
  );
  const byEnd = new Map<string, Road[]>();
  for (const piece of pieces) {
    for (const end of [piece.points[0]!, piece.points[piece.points.length - 1]!]) {
      byEnd.set(endKey(end), [...(byEnd.get(endKey(end)) ?? []), piece]);
    }
  }
  const linked = (road: Road, at: Vec2): Road | undefined =>
    counts.get(endKey(at)) === 2
      ? byEnd.get(endKey(at))?.find((other) => other !== road && other.width === road.width)
      : undefined;
  const from = (road: Road, at: Vec2): Vec2[] =>
    endKey(road.points[0]!) === endKey(at) ? road.points : [...road.points].reverse();
  const used = new Set<Road>();
  const chains: Road[] = [];
  for (const piece of pieces) {
    if (used.has(piece)) continue;
    let head = piece;
    let start = piece.points[0]!;
    for (let step = 0; step < pieces.length; step++) {
      const previous = linked(head, start);
      if (!previous || previous === piece) break;
      head = previous;
      start = from(previous, start)[previous.points.length - 1]!;
    }
    const points: Vec2[] = [];
    let road: Road | undefined = head;
    let at = start;
    while (road && !used.has(road)) {
      used.add(road);
      const line = from(road, at);
      points.push(...(points.length > 0 ? line.slice(1) : line));
      at = line[line.length - 1]!;
      road = linked(road, at);
    }
    chains.push({ ...head, points });
  }
  return chains;
}

function sideOffset(point: Vec2, angle: number, left: number): Vec2 {
  return [point[0] - left * Math.sin(angle), point[1] + left * Math.cos(angle)];
}

function billboardCandidates(site: AdSite, check: AdSlotCheck): Ranked[] {
  const counts = endCounts(site.roads);
  const ends = [...counts].flatMap(([key, count]) =>
    count === 2 ? [] : [key.split(",").map(Number) as Vec2],
  );
  const candidates: Ranked[] = [];
  for (const road of billboardRoadChains(site.roads, counts)) {
    alongRoad(road.points, BILLBOARD_STEP, (point, angle) => {
      if (ends.some((end) => distance(end, point) < JUNCTION_CLEARANCE)) return;
      const rank = hashUnit(pointKey(point), 2);
      const preferred = hashUnit(pointKey(point), 1) < 0.5 ? 1 : -1;
      for (const [side, fallback] of [
        [preferred, 0],
        [-preferred, 1],
      ] as const) {
        const face = sideOffset(point, angle, side * (road.width / 2 + BILLBOARD_SETBACK));
        const slot = billboard(face, angle - (side * Math.PI) / 2, check);
        if (slot) candidates.push({ slot, rank: rank + fallback });
      }
    });
  }
  return candidates;
}

function pointAlong(points: Vec2[], target: number): { point: Vec2; angle: number } | null {
  let travelled = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const length = distance(a, b);
    if (travelled + length >= target && length > 0) {
      const t = (target - travelled) / length;
      return {
        point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
        angle: Math.atan2(b[1] - a[1], b[0] - a[0]),
      };
    }
    travelled += length;
  }
  return null;
}

function postCandidates(site: AdSite): Ranked[] {
  const arms = new Map<string, { road: Road; outward: Vec2[] }[]>();
  for (const road of site.roads) {
    if (road.kind !== "major" && road.kind !== "minor") continue;
    for (const outward of [road.points, [...road.points].reverse()]) {
      const key = endKey(outward[0]!);
      const list = arms.get(key);
      if (list) list.push({ road, outward });
      else arms.set(key, [{ road, outward }]);
    }
  }
  const candidates: Ranked[] = [];
  for (const junction of arms.values()) {
    if (junction.length < JUNCTION_ARMS) continue;
    for (const { road, outward } of junction) {
      const at = pointAlong(outward, POST_ALONG);
      if (!at) continue;
      const side = hashUnit(pointKey(at.point), 3) < 0.5 ? 1 : -1;
      const position = sideOffset(at.point, at.angle, side * (road.width / 2 + POST_SETBACK));
      const slot = candidate("post", position, at.angle);
      candidates.push({ slot, rank: hashUnit(pointKey(slot.position), 4) });
    }
  }
  return candidates;
}

function roadsidePostCandidates(site: AdSite): Ranked[] {
  const counts = endCounts(site.roads);
  const ends = [...counts].flatMap(([key, count]) =>
    count === 2 ? [] : [key.split(",").map(Number) as Vec2],
  );
  const candidates: Ranked[] = [];
  for (const road of site.roads) {
    if (road.bridge) continue;
    if (road.kind !== "major" && !(road.kind === "minor" && road.width >= 9)) continue;
    alongRoad(road.points, POST_STEP, (point, angle) => {
      if (ends.some((end) => distance(end, point) < JUNCTION_CLEARANCE)) return;
      const side = hashUnit(pointKey(point), 6) < 0.5 ? 1 : -1;
      for (const [sign, fallback] of [
        [side, 0],
        [-side, 1],
      ] as const) {
        const position = sideOffset(point, angle, sign * (road.width / 2 + POST_SETBACK));
        const slot = candidate("post", position, angle);
        candidates.push({ slot, rank: hashUnit(pointKey(position), 7) + fallback });
      }
    });
  }
  return candidates;
}

function roadAhead(
  segmentsNear: ReturnType<typeof createSegmentGrid>,
  mid: Vec2,
  normal: Vec2,
): boolean {
  return segmentsNear(mid).some(({ a, b }) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const fx = a[0] - mid[0];
    const fy = a[1] - mid[1];
    const qa = dx * dx + dy * dy;
    const qb = 2 * (fx * dx + fy * dy);
    const qc = fx * fx + fy * fy - WALL_ROAD_REACH * WALL_ROAD_REACH;
    const disc = qb * qb - 4 * qa * qc;
    if (qa === 0 || disc < 0) return false;
    const root = Math.sqrt(disc);
    const t0 = Math.max(0, (-qb - root) / (2 * qa));
    const t1 = Math.min(1, (-qb + root) / (2 * qa));
    if (t0 > t1) return false;
    const ahead = (t: number): number => (fx + dx * t) * normal[0] + (fy + dy * t) * normal[1];
    return Math.max(ahead(t0), ahead(t1)) > WALL_ROAD_AHEAD;
  });
}

function wallCandidates(site: AdSite, check: AdSlotCheck): Ranked[] {
  const segmentsNear = createSegmentGrid(
    site.roads.filter((r) => r.kind === "major" || r.kind === "minor"),
    () => WALL_ROAD_REACH,
  );
  const candidates: Ranked[] = [];
  for (const building of site.buildings) {
    if (building.height < WALL_MIN_HEIGHT) continue;
    const ring = building.footprint;
    const [cx, cy] = ring.reduce(
      ([x, y], [px, py]): Vec2 => [x + px / ring.length, y + py / ring.length],
      [0, 0],
    );
    if (site.solids.some((solid) => pointInPolygon(cx, cy, solid))) continue;
    const winding = signedArea(ring) > 0 ? 1 : -1;
    const party = new Set(building.party ?? []);
    let best: { slot: AdPlacement; length: number } | null = null;
    for (let i = 0; i < ring.length; i++) {
      if (party.has(i)) continue;
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      const length = distance(a, b);
      if (length < WALL_MIN_LENGTH || (best && length <= best.length)) continue;
      const normal: Vec2 = [
        (winding * (b[1] - a[1])) / length,
        (-winding * (b[0] - a[0])) / length,
      ];
      const mid: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (!roadAhead(segmentsNear, mid, normal)) continue;
      const slot = candidate("wall", mid, Math.atan2(normal[1], normal[0]));
      if (check(slot) === null) best = { slot, length };
    }
    if (best) candidates.push({ slot: best.slot, rank: hashUnit(pointKey(best.slot.position), 5) });
  }
  return candidates;
}

const byRank = (a: Ranked, b: Ranked): number => a.rank - b.rank || byPosition(a.slot, b.slot);
const ranked = (candidates: Ranked[]): AdPlacement[] =>
  candidates.sort(byRank).map((candidate) => candidate.slot);

export function generateAdSlots(site: AdSite, previous: readonly AdSlot[] = []): AdPlacement[] {
  const check = createAdSlotCheck(site);
  const chosen: AdPlacement[] = [];
  const fits = (slot: AdPlacement): boolean => {
    const same = chosen.filter((c) => c.kind === slot.kind);
    if (same.length >= MAX_SLOTS[slot.kind]) return false;
    if (same.some((c) => distance(c.position, slot.position) < SPACING[slot.kind])) return false;
    const crossKind =
      slot.kind === "post" ? "billboard" : slot.kind === "billboard" ? "post" : null;
    if (
      chosen.some(
        (c) => c.kind === crossKind && distance(c.position, slot.position) < POST_BILLBOARD_GAP,
      )
    ) {
      return false;
    }
    return check(slot) === null;
  };
  const ordered = [
    ...osmCandidates(site, check).sort(byPosition),
    ...previous
      .filter(({ kind }) => kind !== "wall")
      .map(({ kind, position, heading }) => ({ kind, position, heading })),
    ...ranked(billboardCandidates(site, check)),
    ...ranked(postCandidates(site)),
    ...ranked(roadsidePostCandidates(site)),
    ...ranked(wallCandidates(site, check)),
  ];
  for (const slot of ordered) if (fits(slot)) chosen.push(slot);
  return KIND_ORDER.flatMap((kind) => chosen.filter((c) => c.kind === kind).sort(byPosition));
}

export function assignSlotIds(
  placements: readonly AdPlacement[],
  history: SlotHistory = { adSlots: [] },
): { adSlots: AdSlot[]; nextAdSlotId: number } {
  const matches = placements
    .flatMap((placement, index) =>
      history.adSlots
        .filter((old) => old.kind === placement.kind)
        .map((old) => ({ index, id: old.id, gap: distance(old.position, placement.position) })),
    )
    .filter((match) => match.gap <= SLOT_MATCH_DISTANCE)
    .sort((a, b) => a.gap - b.gap);
  const kept = new Map<number, number>();
  const claimed = new Set<number>();
  for (const { index, id } of matches) {
    if (kept.has(index) || claimed.has(id)) continue;
    kept.set(index, id);
    claimed.add(id);
  }
  let nextAdSlotId =
    history.nextAdSlotId ?? Math.max(-1, ...history.adSlots.map((slot) => slot.id)) + 1;
  const adSlots = placements.map((placement, index) => ({
    id: kept.get(index) ?? nextAdSlotId++,
    ...placement,
  }));
  return { adSlots, nextAdSlotId };
}
