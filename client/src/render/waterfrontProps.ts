import { shoreChains, type Vec2 } from "@taxiworld/shared";
import { hash2 } from "./cityMath.ts";
import type { ParapetRun } from "./waterfrontGeometry.ts";

export interface WaterfrontProp {
  kind: "embankment_lamp" | "pier";
  position: Vec2;
  base: number;
  heading: number;
}

export interface WaterfrontPropOptions {
  lampSpacing: number;
  density: number;
  waterLevel: number;
  seed: number;
}

const COPING_MIDDLE = 0.24;
const RIVER_FACE = 0.4;
const LAMP_END_CLEARANCE = 2;
const PIER_END_CLEARANCE = 20;
const PIER_STRETCH = 20;
const PIER_STEP = 10;
const PIER_TURN = (5 * Math.PI) / 180;
const PIER_GAP = 150;
const PIER_LIFT = 0.9;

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

export function waterfrontProps(
  runs: readonly ParapetRun[],
  { lampSpacing, density, waterLevel, seed }: WaterfrontPropOptions,
): WaterfrontProp[] {
  const chains = shoreChains(runs).map(measure);
  const lamps = chains.flatMap((chain) => lampsAlong(chain, lampSpacing / density));
  return [...lamps, ...piers(chains, pierCount(density), waterLevel, seed)];
}

function pierCount(density: number): number {
  if (density >= 1) return 3;
  if (density >= 0.5) return 2;
  return 0;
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

function lampsAlong(chain: Chain, spacing: number): WaterfrontProp[] {
  if (!(spacing > 0) || chain.total < spacing) return [];
  const count = Math.floor((chain.total - LAMP_END_CLEARANCE - spacing / 2) / spacing) + 1;
  return Array.from({ length: Math.max(0, count) }, (_, k) => {
    const station = stationAt(chain, spacing / 2 + k * spacing);
    return {
      kind: "embankment_lamp",
      position: riverward(station, COPING_MIDDLE),
      base: station.top,
      heading: awayFromLand(station.run),
    };
  });
}

function straight(chain: Chain, from: number, to: number): boolean {
  const { nx, ny } = stationAt(chain, from).run;
  return chain.runs.every((run, k) => {
    const start = chain.starts[k]!;
    if (start >= to || start + chain.lengths[k]! <= from) return true;
    const turn = Math.atan2(nx * run.ny - ny * run.nx, nx * run.nx + ny * run.ny);
    return Math.abs(turn) < PIER_TURN;
  });
}

function piers(
  chains: readonly Chain[],
  wanted: number,
  waterLevel: number,
  seed: number,
): WaterfrontProp[] {
  if (wanted === 0) return [];
  const candidates: { prop: WaterfrontProp; rank: number }[] = [];
  for (const chain of chains) {
    const first = PIER_END_CLEARANCE + PIER_STRETCH / 2;
    const count = Math.floor((chain.total - 2 * first) / PIER_STEP) + 1;
    for (let k = 0; k < count; k++) {
      const s = first + k * PIER_STEP;
      if (!straight(chain, s - PIER_STRETCH / 2, s + PIER_STRETCH / 2)) continue;
      const station = stationAt(chain, s);
      const [x, y] = station.shore;
      candidates.push({
        rank: hash2(Math.round(x), Math.round(y), seed),
        prop: {
          kind: "pier",
          position: riverward(station, RIVER_FACE),
          base: waterLevel + PIER_LIFT,
          heading: awayFromLand(station.run),
        },
      });
    }
  }
  const picked: WaterfrontProp[] = [];
  for (const { prop } of candidates.sort((p, q) => p.rank - q.rank)) {
    if (picked.length === wanted) break;
    const clear = picked.every(
      ({ position }) =>
        Math.hypot(position[0] - prop.position[0], position[1] - prop.position[1]) >= PIER_GAP,
    );
    if (clear) picked.push(prop);
  }
  return picked;
}
