import { shoreChains, type Vec2 } from "@taxiworld/shared";
import type { ParapetRun } from "./waterfrontGeometry.ts";

export interface WaterfrontProp {
  kind: "embankment_lamp";
  position: Vec2;
  base: number;
  heading: number;
}

export interface WaterfrontPropOptions {
  lampSpacing: number;
  density: number;
}

const COPING_MIDDLE = 0.24;
const LAMP_END_CLEARANCE = 2;
const NOTCH_REACH = 9;
const NOTCH_DEPTH = 1;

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
  { lampSpacing, density }: WaterfrontPropOptions,
): WaterfrontProp[] {
  return shoreChains(runs)
    .map(measure)
    .flatMap((chain) => lampsAlong(chain, lampSpacing / density));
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

function inNotch(chain: Chain, s: number, top: number): boolean {
  const from = Math.max(0, s - NOTCH_REACH);
  const to = Math.min(chain.total, s + NOTCH_REACH);
  const ends = [from, to].map((at) => stationAt(chain, at).top);
  const lowest = Math.min(
    top,
    ...ends,
    ...chain.starts.filter((at) => at > from && at < to).map((at) => stationAt(chain, at).top),
  );
  return top < Math.max(...ends) - NOTCH_DEPTH && lowest < Math.min(...ends) - NOTCH_DEPTH;
}

function lampsAlong(chain: Chain, spacing: number): WaterfrontProp[] {
  if (!(spacing > 0) || chain.total < spacing) return [];
  const count = Math.floor((chain.total - LAMP_END_CLEARANCE - spacing / 2) / spacing) + 1;
  return Array.from({ length: Math.max(0, count) }, (_, k) => spacing / 2 + k * spacing).flatMap(
    (s): WaterfrontProp[] => {
      const station = stationAt(chain, s);
      if (inNotch(chain, s, station.top)) return [];
      return [
        {
          kind: "embankment_lamp",
          position: riverward(station, COPING_MIDDLE),
          base: station.top,
          heading: awayFromLand(station.run),
        },
      ];
    },
  );
}
