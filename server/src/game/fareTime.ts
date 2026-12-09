import type { RoadGraph, Vec2 } from "@taxiworld/shared";

export const FARE_TIME = {
  cruiseSpeed: 12.5,
  overheadSeconds: 7.5,
  detourFactor: 1.35,
  extra: 0.1,
};

function gap(a: Vec2, b: Vec2): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

export function routeLength(graph: RoadGraph, from: Vec2, to: Vec2): number {
  const path = graph.path(from, to);
  if (!path) return gap(from, to) * FARE_TIME.detourFactor;
  let length = gap(from, path[0]!) + gap(path.at(-1)!, to);
  for (let i = 1; i < path.length; i++) length += gap(path[i - 1]!, path[i]!);
  return length;
}

export function expectedDriveSeconds(length: number): number {
  return length / FARE_TIME.cruiseSpeed + FARE_TIME.overheadSeconds;
}

export function fareTimeLimit(graph: RoadGraph, from: Vec2, to: Vec2): number {
  return (1 + FARE_TIME.extra) * expectedDriveSeconds(routeLength(graph, from, to));
}

export class FareTimes {
  private readonly limits: Float64Array;

  constructor(
    private readonly graph: RoadGraph,
    private readonly stops: readonly Vec2[],
    private readonly dropoffs: readonly (Vec2 | null)[],
  ) {
    this.limits = new Float64Array(stops.length * dropoffs.length).fill(NaN);
  }

  limit(stopIndex: number, destinationIndex: number): number {
    const key = stopIndex * this.dropoffs.length + destinationIndex;
    let limit = this.limits[key]!;
    if (Number.isNaN(limit)) {
      limit = fareTimeLimit(this.graph, this.stops[stopIndex]!, this.dropoffs[destinationIndex]!);
      this.limits[key] = limit;
    }
    return limit;
  }
}
