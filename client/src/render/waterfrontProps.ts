import { SHORE_PARAPET, shoreChains, type Vec2 } from "@taxiworld/shared";
import { hash2 } from "./cityMath.ts";
import { pointInsideRing } from "./river.ts";
import type { ScatterItem } from "./scatter.ts";
import type { ParapetRun } from "./waterfrontGeometry.ts";

export interface WaterfrontProp {
  kind: "pier" | "boat_sail";
  position: Vec2;
  base: number;
  heading: number;
}

export interface WaterfrontPropOptions {
  lampSpacing: number;
  density: number;
  piers: number;
  waterLevel: number;
  seed: number;
  river: readonly Vec2[];
  groundAt: (x: number, y: number) => number;
  blocked: (x: number, y: number) => boolean;
  streetLamps: readonly Vec2[];
}

export interface WaterfrontLayout {
  lamps: ScatterItem[];
  standing: WaterfrontProp[];
}

const COPING_MIDDLE = 0.24;
const LAMP_END_CLEARANCE = 2;
const LAMP_INLAND = 1;
const LAMP_DIP = 1;
const LAMP_WALL_CLEARANCE = 0.9;
const STREET_LAMP_CLEARANCE = 4;
const PIER_LENGTH = 8;
const PIER_STRETCH = 24;
const PIER_END_CLEARANCE = 20;
const PIER_STEP = 4;
const PIER_TURN = (5 * Math.PI) / 180;
const PIER_LEVEL = 0.3;
const PIER_GAP = 150;
const PIER_LAMP_CLEARANCE = 3;
const BOAT_OUT = 5;
const BOAT_SIDE = 4;
const BOAT_HALF_LENGTH = 3;
const WALL_CLEARANCE = 3;

interface Chain {
  runs: readonly ParapetRun[];
  starts: number[];
  lengths: number[];
  total: number;
}

interface Station {
  run: ParapetRun;
  shore: Vec2;
  top: number;
}

interface Water {
  runs: readonly ParapetRun[];
  river: readonly Vec2[];
}

interface PierSite {
  pier: WaterfrontProp;
  rank: number;
}

export function waterfrontProps(
  runs: readonly ParapetRun[],
  {
    lampSpacing,
    density,
    piers,
    waterLevel,
    seed,
    river,
    groundAt,
    blocked,
    streetLamps,
  }: WaterfrontPropOptions,
): WaterfrontLayout {
  const chains = shoreChains(runs).map(measure);
  const water = { runs, river };
  const sites = pickPiers(chains, piers, seed, water);
  const lamps = chains
    .flatMap((chain) => lampsAlong(chain, lampSpacing / density, groundAt))
    .filter(
      ({ position: [x, y] }) =>
        sites.every(({ pier }) => !beside(pier, [x, y])) &&
        clearOfWalls(water, [x, y], LAMP_WALL_CLEARANCE) &&
        !blocked(x, y) &&
        streetLamps.every(([lx, ly]) => Math.hypot(lx - x, ly - y) >= STREET_LAMP_CLEARANCE),
    );
  return {
    lamps,
    standing: [
      ...sites.map(({ pier }) => pier),
      ...sites.flatMap((site) => mooredBoat(site, water, waterLevel)),
    ],
  };
}

function measure(runs: readonly ParapetRun[]): Chain {
  const lengths = runs.map(({ a, b }) => Math.hypot(b[0] - a[0], b[1] - a[1]));
  const starts: number[] = [];
  let total = 0;
  for (const length of lengths) {
    starts.push(total);
    total += length;
  }
  return { runs, starts, lengths, total };
}

function stationAt({ runs, starts, lengths }: Chain, s: number): Station {
  let k = 0;
  while (k + 1 < runs.length && starts[k + 1]! <= s) k++;
  const run = runs[k]!;
  const t = lengths[k]! > 0 ? Math.min(1, Math.max(0, (s - starts[k]!) / lengths[k]!)) : 0;
  return {
    run,
    shore: [run.a[0] + (run.b[0] - run.a[0]) * t, run.a[1] + (run.b[1] - run.a[1]) * t],
    top: run.topA + (run.topB - run.topA) * t,
  };
}

const riverward = ({ shore, run }: Station, out: number): Vec2 => [
  shore[0] - run.nx * out,
  shore[1] - run.ny * out,
];

const awayFromLand = ({ nx, ny }: ParapetRun): number => Math.atan2(-ny, -nx);

function lampsAlong(
  chain: Chain,
  spacing: number,
  groundAt: (x: number, y: number) => number,
): ScatterItem[] {
  if (!(spacing > 0) || chain.total < spacing) return [];
  const count = Math.floor((chain.total - LAMP_END_CLEARANCE - spacing / 2) / spacing) + 1;
  return Array.from({ length: Math.max(0, count) }, (_, k) => spacing / 2 + k * spacing).flatMap(
    (s): ScatterItem[] => {
      const station = stationAt(chain, s);
      const position = riverward(station, -LAMP_INLAND);
      const wallBase = station.top - SHORE_PARAPET;
      if (groundAt(position[0], position[1]) < wallBase - LAMP_DIP) return [];
      return [{ kind: "lamp_post", position, heading: awayFromLand(station.run) }];
    },
  );
}

function steady({ runs, starts, lengths }: Chain, from: number, to: number): boolean {
  const turns: number[] = [];
  const tops: number[] = [];
  const reference = runs.find((_, k) => starts[k]! + lengths[k]! > from) ?? runs[0]!;
  runs.forEach((run, k) => {
    const start = starts[k]!;
    const length = lengths[k]!;
    if (start >= to || start + length <= from || length === 0) return;
    turns.push(
      Math.atan2(
        reference.nx * run.ny - reference.ny * run.nx,
        reference.nx * run.nx + reference.ny * run.ny,
      ),
    );
    for (const at of [Math.max(from, start), Math.min(to, start + length)]) {
      tops.push(run.topA + ((run.topB - run.topA) * (at - start)) / length);
    }
  });
  return (
    Math.max(...turns) - Math.min(...turns) < PIER_TURN &&
    Math.max(...tops) - Math.min(...tops) < PIER_LEVEL
  );
}

function pierCandidates(chain: Chain, seed: number, water: Water): PierSite[] {
  const first = PIER_END_CLEARANCE + PIER_STRETCH / 2;
  const count = Math.floor((chain.total - 2 * first) / PIER_STEP) + 1;
  return Array.from({ length: Math.max(0, count) }, (_, k) => first + k * PIER_STEP).flatMap(
    (s): PierSite[] => {
      if (!steady(chain, s - PIER_STRETCH / 2, s + PIER_STRETCH / 2)) return [];
      const station = stationAt(chain, s);
      const position = riverward(station, COPING_MIDDLE);
      const pier: WaterfrontProp = {
        kind: "pier",
        position,
        base: station.top,
        heading: awayFromLand(station.run),
      };
      const deck = [along(pier, PIER_LENGTH / 2, 0), along(pier, PIER_LENGTH, 0)];
      const over = water.river.length < 3 || deck.every((point) => inRiver(water, point));
      if (!over || !deck.every((point) => clearOfWalls(water, point))) return [];
      return [{ rank: hash2(Math.round(position[0]), Math.round(position[1]), seed), pier }];
    },
  );
}

function pickPiers(
  chains: readonly Chain[],
  wanted: number,
  seed: number,
  water: Water,
): PierSite[] {
  if (wanted <= 0) return [];
  const candidates = chains
    .flatMap((chain) => pierCandidates(chain, seed, water))
    .sort((p, q) => p.rank - q.rank);
  const picked: PierSite[] = [];
  for (const candidate of candidates) {
    if (picked.length === wanted) break;
    const [x, y] = candidate.pier.position;
    if (
      picked.every(
        ({
          pier: {
            position: [px, py],
          },
        }) => Math.hypot(px - x, py - y) >= PIER_GAP,
      )
    ) {
      picked.push(candidate);
    }
  }
  return picked;
}

function along({ position, heading }: WaterfrontProp, out: number, side: number): Vec2 {
  const dx = Math.cos(heading);
  const dy = Math.sin(heading);
  return [position[0] + dx * out - dy * side, position[1] + dy * out + dx * side];
}

function beside(pier: WaterfrontProp, [x, y]: Vec2): boolean {
  const dx = Math.cos(pier.heading);
  const dy = Math.sin(pier.heading);
  const ox = x - pier.position[0];
  const oy = y - pier.position[1];
  const t = Math.min(PIER_LENGTH, Math.max(0, ox * dx + oy * dy));
  return Math.hypot(ox - dx * t, oy - dy * t) < PIER_LAMP_CLEARANCE;
}

const inRiver = ({ river }: Water, [x, y]: Vec2): boolean => pointInsideRing(river, x, y);

function clearOfWalls({ runs }: Water, [x, y]: Vec2, clearance = WALL_CLEARANCE): boolean {
  return runs.every(({ a, b }) => {
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const lengthSq = ex * ex + ey * ey;
    const t =
      lengthSq > 0 ? Math.min(1, Math.max(0, ((x - a[0]) * ex + (y - a[1]) * ey) / lengthSq)) : 0;
    return Math.hypot(x - (a[0] + ex * t), y - (a[1] + ey * t)) >= clearance;
  });
}

function mooredBoat({ pier, rank }: PierSite, water: Water, waterLevel: number): WaterfrontProp[] {
  const first = Math.floor(rank * 2 ** 16) % 2 === 0 ? 1 : -1;
  for (const side of [first, -first]) {
    const boat: WaterfrontProp = {
      kind: "boat_sail",
      position: along(pier, PIER_LENGTH + BOAT_OUT, side * BOAT_SIDE),
      base: waterLevel,
      heading: pier.heading + (side * Math.PI) / 2,
    };
    const hull = [-BOAT_HALF_LENGTH, 0, BOAT_HALF_LENGTH].map((out) => along(boat, out, 0));
    if (hull.every((point) => inRiver(water, point) && clearOfWalls(water, point))) return [boat];
  }
  return [];
}
