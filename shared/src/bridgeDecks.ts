import type { BridgeSpan, BridgeStation } from "./physics.ts";

export interface Deck {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  halfWidth: number;
  ha: number;
  hb: number;
}

export function decksOf(span: BridgeSpan): Deck[] {
  const lines = [span.stations, ...span.abutments];
  return lines.flatMap((line) =>
    line.slice(1).map((b, k): Deck => {
      const a = line[k]!;
      return {
        ax: (a.left[0] + a.right[0]) / 2,
        ay: (a.left[1] + a.right[1]) / 2,
        bx: (b.left[0] + b.right[0]) / 2,
        by: (b.left[1] + b.right[1]) / 2,
        halfWidth: Math.max(halfWidthOf(a), halfWidthOf(b)),
        ha: a.height,
        hb: b.height,
      };
    }),
  );
}

function halfWidthOf(station: BridgeStation): number {
  return Math.hypot(station.right[0] - station.left[0], station.right[1] - station.left[1]) / 2;
}
