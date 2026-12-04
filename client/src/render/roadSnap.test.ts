import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { pointInPolygon, type CityData, type Road } from "@taxiworld/shared";
import { snapRoadEndpoints } from "./roadSnap.ts";

describe("snapRoadEndpoints", () => {
  it("snaps a dangling minor or service endpoint onto a nearby perpendicular road and splits it", () => {
    const main: Road = {
      kind: "major",
      width: 8,
      bridge: false,
      points: [
        [0, 0],
        [100, 0],
      ],
    };
    const side: Road = {
      kind: "service",
      width: 5,
      bridge: false,
      points: [
        [50, 40],
        [50, 5.5], // 1.5m outside main road edge (half=4 + 1.5 = 5.5)
      ],
    };
    const snapped = snapRoadEndpoints([main, side]);
    expect(snapped[1]!.points.at(-1)).toEqual([50, 0]);
    expect(snapped[0]!.points).toEqual([
      [0, 0],
      [50, 0],
      [100, 0],
    ]);
  });

  it("does not snap parallel side-by-side roads sideways or across buildings", () => {
    const a: Road = {
      kind: "major",
      width: 7,
      bridge: false,
      points: [
        [0, 0],
        [80, 0],
      ],
    };
    const parallel: Road = {
      kind: "service",
      width: 5,
      bridge: false,
      points: [
        [0, 6],
        [80, 6],
      ],
    };
    const unblocked = snapRoadEndpoints([a, parallel]);
    expect(unblocked[1]!.points).toEqual(parallel.points);

    const wall: [number, number][] = [
      [48, 1],
      [52, 1],
      [52, 5],
      [48, 5],
    ];
    const side: Road = {
      kind: "service",
      width: 5,
      bridge: false,
      points: [
        [50, 40],
        [50, 5.5],
      ],
    };
    const blocked = snapRoadEndpoints([a, side], (x, y) => pointInPolygon(x, y, wall));
    expect(blocked[1]!.points).toEqual(side.points);
  });

  it("connects forward-approaching disconnected smaller street endpoints in london", () => {
    const london = JSON.parse(
      fs.readFileSync(new URL("../../../shared/data/london.json", import.meta.url), "utf8"),
    ) as CityData;
    const before = countDangling(london.roads);
    const snapped = snapRoadEndpoints(london.roads);
    const after = countDangling(snapped);
    expect(before).toBeGreaterThan(50);
    expect(after).toBeLessThan(before);
  });
});

function countDangling(roads: readonly Road[]): number {
  const drivable = roads.filter((r) => !r.bridge && r.kind !== "pedestrian");
  const counts = new Map<string, number>();
  for (const r of drivable) {
    for (const p of r.points)
      counts.set(`${p[0]},${p[1]}`, (counts.get(`${p[0]},${p[1]}`) ?? 0) + 1);
  }
  let n = 0;
  for (const r of drivable) {
    if (r.kind !== "minor" && r.kind !== "service") continue;
    for (const ep of [r.points[0]!, r.points.at(-1)!]) {
      if ((counts.get(`${ep[0]},${ep[1]}`) ?? 0) > 1) continue;
      let best = Infinity;
      for (const o of drivable) {
        if (o === r) continue;
        for (let i = 1; i < o.points.length; i++) {
          const a = o.points[i - 1]!;
          const b = o.points[i]!;
          const dx = b[0] - a[0];
          const dy = b[1] - a[1];
          const l2 = dx * dx + dy * dy;
          const t =
            l2 > 0 ? Math.max(0, Math.min(1, ((ep[0] - a[0]) * dx + (ep[1] - a[1]) * dy) / l2)) : 0;
          best = Math.min(
            best,
            Math.hypot(ep[0] - (a[0] + dx * t), ep[1] - (a[1] + dy * t)) - o.width / 2,
          );
        }
      }
      if (best > 0.05 && best < 3.5) n++;
    }
  }
  return n;
}
