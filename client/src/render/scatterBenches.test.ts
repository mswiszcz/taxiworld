import type { Road, Vec2 } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import type { ShopSite } from "./buildings/decor/shopLayout.ts";
import { distanceToSegment } from "./cityMath.ts";
import {
  BENCH_HALF_DEPTH,
  BENCH_HALF_LENGTH,
  WALK_CLEAR,
  scatterStreetLife,
  type ScatterCity,
  type ScatterItem,
} from "./scatter.ts";
import { emptyScatterCity, openWorld } from "./scatterWorlds.ts";
import type { ZebraCrossing } from "./streetMarkings.ts";

const HALF_ROAD = 6;
const avenue: Road = {
  kind: "major",
  width: HALF_ROAD * 2,
  bridge: false,
  points: [
    [0, 0],
    [600, 0],
  ],
};

const terrace = (front: number): ScatterCity => ({
  ...emptyScatterCity,
  roads: [avenue],
  buildings: [
    {
      height: 10,
      base: 0,
      footprint: [
        [0, front],
        [8000, front],
        [8000, front + 10],
        [0, front + 10],
      ],
    },
  ],
});

const benchesOf = (items: readonly ScatterItem[]) => items.filter(({ kind }) => kind === "bench");
const northBenches = (items: readonly ScatterItem[]) =>
  benchesOf(items).filter(({ position }) => position[1] > 0);

const seat = ({ position: [x, y], heading }: ScatterItem): [Vec2, Vec2] => {
  const dx = Math.sin(heading) * BENCH_HALF_LENGTH;
  const dy = -Math.cos(heading) * BENCH_HALF_LENGTH;
  return [
    [x - dx, y - dy],
    [x + dx, y + dy],
  ];
};

const seatGap = (bench: ScatterItem, [x, y]: Vec2): number =>
  distanceToSegment(x, y, ...seat(bench));

describe("benches beside a street", () => {
  describe("with a wide pavement", () => {
    const front = 15;
    const benches = northBenches(scatterStreetLife(terrace(front), openWorld));

    it("places some", () => {
      expect(benches.length).toBeGreaterThan(5);
    });

    it("lines each up with the kerb", () => {
      for (const { heading } of benches) expect(Math.abs(Math.sin(heading))).toBeCloseTo(1);
    });

    it("leaves a clear walk to the kerb", () => {
      for (const { position } of benches) {
        expect(position[1] - HALF_ROAD - BENCH_HALF_DEPTH).toBeGreaterThanOrEqual(WALK_CLEAR);
      }
    });

    it("turns each to face the street", () => {
      for (const { heading } of benches) expect(Math.sin(heading)).toBeCloseTo(-1);
    });

    it("backs each onto the wall", () => {
      for (const { position } of benches) {
        expect(front - position[1] - BENCH_HALF_DEPTH).toBeLessThanOrEqual(0.4);
      }
    });
  });

  describe("with a kerbside bench row", () => {
    const benches = northBenches(scatterStreetLife(terrace(15), openWorld));
    const kerbRow = benches.filter(({ position }) => Math.abs((position[0] - 14) % 36) < 0.01);

    it("moves it back to the wall", () => {
      expect(kerbRow.length).toBeGreaterThan(0);
      for (const { position } of kerbRow) expect(position[1]).toBeCloseTo(14.4, 1);
    });
  });

  describe("when the world keeps props off the wall", () => {
    const front = 15;
    const walled = { isFree: (_x: number, y: number, r: number) => Math.abs(front - y) >= r };
    const benches = northBenches(scatterStreetLife(terrace(front), walled));

    it("still backs benches onto it", () => {
      expect(benches.length).toBeGreaterThan(5);
      for (const { position } of benches) expect(position[1]).toBeCloseTo(14.4, 1);
    });
  });

  describe("without a wall behind the pavement", () => {
    it("places none", () => {
      const open = { ...emptyScatterCity, roads: [avenue] };
      const benches = northBenches(scatterStreetLife(open, openWorld));
      expect(benches.filter(({ position }) => position[1] < HALF_ROAD + 6)).toEqual([]);
    });
  });

  describe("with a pavement too narrow to sit on", () => {
    it("places none", () => {
      expect(northBenches(scatterStreetLife(terrace(9.5), openWorld))).toEqual([]);
    });
  });

  describe("with doorways along the wall", () => {
    const doors = Array.from({ length: 60 }, (_, k): Vec2 => [5 + k * 10, 15]);
    const plain = northBenches(scatterStreetLife(terrace(15), openWorld));
    const withDoors = northBenches(
      scatterStreetLife(terrace(15), openWorld, 1, [], [], [], true, doors),
    );
    const blocking = (benches: ScatterItem[]) =>
      benches.filter((bench) => doors.some((door) => seatGap(bench, door) < 1.6));

    it("would otherwise block some", () => {
      expect(blocking(plain).length).toBeGreaterThan(0);
    });

    it("keeps every bench out of them", () => {
      expect(blocking(withDoors)).toEqual([]);
    });
  });

  describe("with shopfronts along the wall", () => {
    const shops: ShopSite[] = Array.from({ length: 50 }, (_, k) => ({
      position: [10 + k * 12, 15],
      normal: [0, -1],
      width: 10,
      variant: 0,
    }));
    const benches = northBenches(
      scatterStreetLife(terrace(15), openWorld, 1, [], [], shops, false),
    );

    it("sets no bench in front of a shop", () => {
      for (const bench of benches) {
        for (const shop of shops) {
          const [a, b] = seat(bench);
          const inFront = [a, b].some(
            ([x, y]) => Math.abs(x - shop.position[0]) < shop.width / 2 && 15 - y < 3,
          );
          expect(inFront).toBe(false);
        }
      }
    });
  });

  describe("with zebra crossings", () => {
    const crossings: ZebraCrossing[] = Array.from({ length: 75 }, (_, k) => ({
      centre: [4 + k * 8, 0],
      tangent: [1, 0],
      kerbs: [-HALF_ROAD, HALF_ROAD],
      bridge: false,
    }));
    const landings = crossings.flatMap(({ centre }): Vec2[] => [
      [centre[0], HALF_ROAD + 1.5],
      [centre[0], -HALF_ROAD - 1.5],
    ]);
    const landingBenches = (items: ScatterItem[]) =>
      benchesOf(items).filter((bench) => landings.some((spot) => seatGap(bench, spot) < 2.4));

    it("keeps every landing clear", () => {
      const items = scatterStreetLife(terrace(15), openWorld, 1, [], crossings, [], false);
      expect(landingBenches(items)).toEqual([]);
    });
  });

  describe("at corners", () => {
    const crossStreets: Road[] = Array.from({ length: 8 }, (_, k) => ({
      ...avenue,
      kind: "minor",
      width: 10,
      points: [
        [22 + k * 72, -60],
        [22 + k * 72, 60],
      ],
    }));
    const blocks = crossStreets.slice(0, -1).flatMap(({ points }) => {
      const x = points[0]![0];
      return [1, -1].map((side) => ({
        height: 10,
        base: 0,
        footprint: [
          [x + 11, side * 12],
          [x + 61, side * 12],
          [x + 61, side * 60],
          [x + 11, side * 60],
        ] as Vec2[],
      }));
    });
    const benches = benchesOf(
      scatterStreetLife(
        { ...emptyScatterCity, roads: [avenue, ...crossStreets], buildings: blocks },
        openWorld,
      ),
    );
    const gap = (road: Road, [x, y]: Vec2) =>
      distanceToSegment(x, y, road.points[0]!, road.points[1]!) - road.width / 2;
    const crossGap = (position: Vec2) => Math.min(...crossStreets.map((r) => gap(r, position)));

    it("still places benches along both", () => {
      expect(benches.some(({ position }) => gap(avenue, position) < 6)).toBe(true);
      expect(benches.some(({ position }) => crossGap(position) < 6)).toBe(true);
    });

    it("keeps every corner clear", () => {
      for (const { position } of benches) {
        expect(Math.max(gap(avenue, position), crossGap(position))).toBeGreaterThan(6);
      }
    });
  });

  describe("with bus stops", () => {
    const long: Road = {
      ...avenue,
      points: [
        [0, 0],
        [8000, 0],
      ],
    };
    const items = scatterStreetLife({ ...terrace(15), roads: [long] }, openWorld);
    const stops = items.filter(({ kind }) => kind === "bus_stop");

    it("keeps the boarding zone clear", () => {
      expect(stops.length).toBeGreaterThan(0);
      for (const bench of benchesOf(items)) {
        for (const { position } of stops) {
          expect(
            Math.hypot(position[0] - bench.position[0], position[1] - bench.position[1]),
          ).toBeGreaterThanOrEqual(7);
        }
      }
    });
  });
});
