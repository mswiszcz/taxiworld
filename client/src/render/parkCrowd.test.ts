import { describe, expect, it } from "vitest";
import { pointInPolygon, type Area } from "@taxiworld/shared";
import { CHAT_GAP } from "./crowd.ts";
import {
  BENCH_LIFT,
  STRAY_PACE,
  STRAY_REACH,
  Strays,
  DANCE_AREA,
  LOOP_INSET,
  ParkCrowd,
  type ParkActivity,
  type ParkPerson,
  type ParkSite,
} from "./parkCrowd.ts";
import type { ScatterItem } from "./scatter.ts";

function square(kind: Area["kind"], x0: number, y0: number, size: number): Area {
  return {
    kind,
    polygon: [
      [x0, y0],
      [x0 + size, y0],
      [x0 + size, y0 + size],
      [x0, y0 + size],
    ],
  };
}

const open: ParkSite = { isFree: () => true, isObstructed: () => false, onRoad: () => false };
const PARK = square("park", 0, 0, 200);
const BENCH: ScatterItem = { kind: "bench", position: [100, 6], heading: Math.PI / 2 };
const SLIDE: ScatterItem = { kind: "play_slide", position: [60, 140], heading: 0 };
const everyone = { lawnKeep: 0.6, benchKeep: 1 };

function census(crowd: ParkCrowd, time = 0): ParkPerson[] {
  return crowd.near(100, 100, 400, 100_000, time).map((person) => ({ ...person }));
}

function activities(people: readonly ParkPerson[]): Set<ParkActivity> {
  return new Set(people.map((person) => person.activity));
}

describe("ParkCrowd", () => {
  describe("with a park", () => {
    const crowd = new ParkCrowd([PARK], [BENCH, SLIDE], open, everyone);
    const people = census(crowd);

    it("fills the park with every activity", () => {
      expect([...activities(people)].sort()).toEqual(
        ["bench", "chat", "dance", "exercise", "jog", "lawn", "play", "stroll"].sort(),
      );
    });

    it("keeps everyone inside the park", () => {
      expect(people.every((p) => pointInPolygon(p.x, p.y, PARK.polygon))).toBe(true);
    });

    it("returns the same people every time", () => {
      expect(census(crowd)).toEqual(people);
    });

    it("seats bench sitters on the bench", () => {
      const sitters = people.filter((p) => p.activity === "bench");
      const [bx, by] = BENCH.position;
      const fx = Math.cos(BENCH.heading);
      const fy = Math.sin(BENCH.heading);
      const ahead = sitters.map((p) => (p.x - bx) * fx + (p.y - by) * fy);
      const along = sitters.map((p) => (p.x - bx) * fy - (p.y - by) * fx);
      expect(sitters).toHaveLength(2);
      expect(ahead.every((d) => d < 0 && d > -0.45)).toBe(true);
      expect(along.every((d) => Math.abs(d) < 1.1)).toBe(true);
      expect(Math.abs(along[0]! - along[1]!)).toBeGreaterThan(0.8);
      expect(sitters.every((p) => p.yaw === BENCH.heading)).toBe(true);
      expect(sitters.every((p) => p.lift === BENCH_LIFT)).toBe(true);
    });

    it("names each sitter's bench by its place in the item list", () => {
      const second = new ParkCrowd([PARK], [SLIDE, BENCH], open, everyone);
      const seats = census(second)
        .filter((p) => p.activity === "bench")
        .map((p) => p.seat);
      expect(seats).toEqual([1, 1]);
    });

    it("gives nobody else a bench", () => {
      const others = people.filter((p) => p.activity !== "bench");
      expect(others.every((p) => p.seat === undefined)).toBe(true);
    });

    it("sits lawn people on the grass", () => {
      const lawn = people.filter((p) => p.activity === "lawn");
      expect(lawn.every((p) => p.lift === 0)).toBe(true);
    });

    it("leaves everyone who exercises alone", () => {
      const alone = people.filter((p) => p.activity === "exercise");
      const nearest = alone.map((p) =>
        Math.min(...people.filter((o) => o !== p).map((o) => Math.hypot(o.x - p.x, o.y - p.y))),
      );
      expect(alone.length).toBeGreaterThan(0);
      expect(Math.min(...nearest)).toBeGreaterThan(1.5);
    });

    it("gathers one group of dancers round a centre", () => {
      const dancers = people.filter((p) => p.activity === "dance");
      const cx = dancers.reduce((sum, p) => sum + p.x, 0) / dancers.length;
      const cy = dancers.reduce((sum, p) => sum + p.y, 0) / dancers.length;
      expect(dancers.length).toBeGreaterThanOrEqual(2);
      expect(dancers.length).toBeLessThanOrEqual(4);
      for (const p of dancers) {
        expect(Math.hypot(p.x - cx, p.y - cy)).toBeLessThan(2);
        expect(Math.cos(p.yaw) * (cx - p.x) + Math.sin(p.yaw) * (cy - p.y)).toBeGreaterThan(0);
      }
    });

    it("turns chatting groups to each other", () => {
      const chat = people.filter((p) => p.activity === "chat");
      const facing = chat.filter((p) =>
        chat.some(
          (other) =>
            other !== p &&
            Math.hypot(other.x - p.x, other.y - p.y) < 2 &&
            Math.cos(Math.atan2(other.y - p.y, other.x - p.x) - p.yaw) > 0.3,
        ),
      );
      const nearest = Math.min(
        ...chat.map((p) =>
          Math.min(...chat.filter((o) => o !== p).map((o) => Math.hypot(o.x - p.x, o.y - p.y))),
        ),
      );
      expect(chat.length).toBeGreaterThan(0);
      expect(facing).toHaveLength(chat.length);
      expect(nearest).toBeGreaterThanOrEqual(CHAT_GAP - 0.01);
    });

    it("walks strollers round the edge path", () => {
      const strollers = people.filter((p) => p.activity === "stroll" || p.activity === "jog");
      for (const p of strollers) {
        const edge = Math.min(p.x, p.y, 200 - p.x, 200 - p.y);
        expect(Math.abs(edge - LOOP_INSET)).toBeLessThan(2.5);
      }
    });

    it("moves strollers over time", () => {
      const later = new Map(census(crowd, 10).map((p) => [p.id, p]));
      for (const p of people.filter((p) => p.activity === "stroll" || p.activity === "jog")) {
        const moved = Math.hypot(later.get(p.id)!.x - p.x, later.get(p.id)!.y - p.y);
        expect(moved).toBeGreaterThan(p.activity === "jog" ? 12 : 3);
      }
    });

    describe("while they go round the path's corners", () => {
      const STEP = 0.05;
      const walking = (time: number) =>
        new Map(
          census(crowd, time)
            .filter((p) => p.activity === "stroll" || p.activity === "jog")
            .map((p) => [p.id, p]),
        );
      let farthest = 0;
      let backwards = 0;
      let before = walking(0);
      for (let step = 1; step * STEP <= 120; step++) {
        const now = walking(step * STEP);
        for (const [id, p] of now) {
          const was = before.get(id)!;
          farthest = Math.max(farthest, Math.hypot(p.x - was.x, p.y - was.y));
          if (p.cycles <= was.cycles) backwards += 1;
        }
        before = now;
      }

      it("never jumps a stroller along", () => {
        expect(farthest).toBeLessThan(0.35);
      });

      it("always strides forwards", () => {
        expect(backwards).toBe(0);
      });
    });

    it("gives everyone a distinct id", () => {
      expect(new Set(people.map((p) => p.id)).size).toBe(people.length);
    });

    it("hands out the nearest people first", () => {
      const nearest = crowd.near(100, 100, 400, 10, 0);
      const cut = Math.max(...nearest.map((p) => Math.hypot(p.x - 100, p.y - 100)));
      const closer = people.filter((p) => Math.hypot(p.x - 100, p.y - 100) < cut);
      expect(nearest).toHaveLength(10);
      expect(closer.length).toBeLessThanOrEqual(10);
    });
  });

  describe("with a park too small to dance in", () => {
    const side = Math.sqrt(DANCE_AREA) - 1;
    const crowd = new ParkCrowd([square("park", 0, 0, side)], [], open, everyone);

    it("has no dancers", () => {
      expect(census(crowd).some((p) => p.activity === "dance")).toBe(false);
    });
  });

  describe("with several parks", () => {
    const parks = [0, 1, 2].map((k) => square("park", k * 300, 0, 200));
    const people = new ParkCrowd(parks, [], open, everyone)
      .near(400, 100, 2000, 100_000, 0)
      .filter((p) => p.activity === "dance");

    it("dances in one place per park", () => {
      for (const [k] of parks.entries()) {
        const here = people.filter((p) => p.x > k * 300 && p.x < k * 300 + 200);
        expect(here.length).toBeGreaterThanOrEqual(2);
        expect(here.length).toBeLessThanOrEqual(4);
      }
    });
  });

  describe("with a large park", () => {
    it("keeps the default lawn people per square", () => {
      const lawn = census(new ParkCrowd([square("park", 0, 0, 400)], [], open)).filter(
        (p) => p.activity !== "stroll" && p.activity !== "jog",
      );
      const inner = (400 - 2 * (LOOP_INSET + 2.5)) ** 2;
      const perThousand = (lawn.length / inner) * 1000;
      expect(perThousand).toBeGreaterThan(2);
      expect(perThousand).toBeLessThan(8);
    });
  });

  describe("with water, buildings and hedges", () => {
    const pond = (x: number, y: number) => x > 40 && x < 160 && y > 40 && y < 160;
    const hedge = (_x: number, y: number) => y < 30;
    const road = (x: number) => x > 180;
    const crowd = new ParkCrowd(
      [PARK],
      [BENCH, SLIDE],
      {
        isFree: (x, y) => !pond(x, y),
        isObstructed: hedge,
        onRoad: road,
      },
      everyone,
    );
    const people = [0, 7, 40].flatMap((time) => census(crowd, time));

    it("keeps resting people out of them", () => {
      const resting = people.filter(
        (p) => p.activity !== "bench" && p.activity !== "stroll" && p.activity !== "jog",
      );
      expect(resting.length).toBeGreaterThan(0);
      expect(resting.some((p) => pond(p.x, p.y) || hedge(p.x, p.y) || road(p.x))).toBe(false);
    });

    it("turns strollers back before them", () => {
      const walking = people.filter((p) => p.activity === "stroll" || p.activity === "jog");
      expect(walking.length).toBeGreaterThan(0);
      expect(walking.some((p) => p.y < 30 - 2 || p.x > 180 + 2 || pond(p.x, p.y))).toBe(false);
    });
  });

  describe("without parks", () => {
    const crowd = new ParkCrowd(
      [square("plaza", 0, 0, 200), square("water", 300, 0, 200)],
      [BENCH, SLIDE],
      open,
      everyone,
    );

    it("puts nobody in plazas or water", () => {
      expect(census(crowd)).toEqual([]);
    });
  });

  describe("with a park too small for a path", () => {
    const crowd = new ParkCrowd([square("park", 0, 0, 14)], [], open, everyone);

    it("has no strollers", () => {
      expect(census(crowd)).toEqual([]);
    });
  });
});

describe("Strays", () => {
  const walk = (strays: Strays, gone: boolean, seconds: number) => {
    let last = strays.step(7, gone, 0.1);
    for (let step = 1; step * 0.1 < seconds; step++) last = strays.step(7, gone, 0.1);
    return last;
  };

  describe("while the bench stands", () => {
    it("leaves the sitter seated", () => {
      expect(new Strays().step(7, false, 0.1)).toBeUndefined();
    });
  });

  describe("when the bench is knocked down", () => {
    it("walks the sitter off at walking pace", () => {
      const stray = walk(new Strays(), true, 2)!;
      expect(stray.away).toBeCloseTo(2 * STRAY_PACE);
      expect(stray.outward).toBe(true);
    });

    it("turns them back at the end of their reach", () => {
      const strays = new Strays();
      let farthest = 0;
      for (let step = 0; step < 600; step++)
        farthest = Math.max(farthest, strays.step(7, true, 0.1)!.away);
      expect(farthest).toBeLessThan(STRAY_REACH + STRAY_PACE * 0.1 + 1e-9);
    });

    it("keeps them off the seat while it is gone", () => {
      const strays = new Strays();
      walk(strays, true, 5);
      let nearest = Infinity;
      for (let step = 0; step < 600; step++)
        nearest = Math.min(nearest, strays.step(7, true, 0.1)!.away);
      expect(nearest).toBeGreaterThan(2);
    });
  });

  describe("when the bench is back", () => {
    it("walks the sitter back and seats them", () => {
      const strays = new Strays();
      walk(strays, true, 4);
      expect(strays.step(7, false, 0.1)!.outward).toBe(false);
      expect(walk(strays, false, 6)).toBeUndefined();
    });
  });
});
