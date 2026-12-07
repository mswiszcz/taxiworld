import { describe, expect, it } from "vitest";
import type { Road } from "@taxiworld/shared";
import {
  CrowdSpots,
  FIGURE_SCALE,
  FIGURE_WIDTH,
  GROUP_HALF_WIDTH,
  MEMBER_GAP,
  leashed,
  type CrowdSite,
} from "./crowd.ts";
import type { Mover } from "./crowdMood.ts";
import { faunaBudget } from "./fauna/budget.ts";
import { ZEBRA_LENGTH } from "./streetMarkings.ts";
import { HURRY_SPEED, JAYWALK_SHARE, Walkers, type Placement, type Walker } from "./walkers.ts";

function road(points: [number, number][]): Road {
  return { kind: "major", width: 10, bridge: false, points };
}

const CROSSROADS = [
  road([
    [-200, 0],
    [0, 0],
    [200, 0],
  ]),
  road([
    [0, -200],
    [0, 0],
    [0, 200],
  ]),
];
const open: CrowdSite = { isFree: () => true, isObstructed: () => false, heightAt: () => 0 };
const DT = 0.1;

function parkedAt(x: number, y: number): Mover {
  return { x, y, vx: 0, vy: 0, heading: 0 };
}

function onCarriageway(x: number, y: number): boolean {
  return Math.abs(y) < 5 || Math.abs(x) < 5;
}

interface Run {
  crowd: CrowdSpots;
  walkers: Walkers;
}

function run(
  seconds: number,
  visit: (walker: Walker, placement: Placement, run: Run) => void,
  options: { site?: CrowdSite; threats?: (time: number) => Mover[]; leashRate?: number } = {},
): Run {
  const crowd = new CrowdSpots(CROSSROADS, options.site ?? open, { density: 2 });
  const walkers = new Walkers(crowd, 400, 100_000, options.leashRate ?? 0);
  const placement: Placement = { x: 0, y: 0, yaw: 0 };
  for (let step = 0; step * DT < seconds; step++) {
    walkers.update(0, 0, DT, options.threats?.(step * DT) ?? []);
    for (const walker of walkers.active) {
      for (let k = 0; k < walker.spot.members.length; k++) {
        visit(walker, walkers.place(walker, k, placement), { crowd, walkers });
      }
    }
  }
  return { crowd, walkers };
}

function alongCrossing(crowd: CrowdSpots, walker: Walker, at: Placement): number {
  const segment = crowd.segment(walker.lane.segment);
  const centre = crowd.point(walker.lane.segment, walker.crossAt, 0, { x: 0, y: 0 });
  return Math.abs((at.x - centre.x) * segment.tx + (at.y - centre.y) * segment.ty);
}

function crossingStarts(seconds: number): boolean[] {
  const last = new Map<Walker, string>();
  const zebras: boolean[] = [];
  run(seconds, (walker) => {
    if (last.get(walker) !== "cross" && walker.phase === "cross") {
      zebras.push(
        walker.lane.crossings.some((zebra) => Math.abs(zebra - walker.crossAt) <= ZEBRA_LENGTH / 2),
      );
    }
    last.set(walker, walker.phase);
  });
  return zebras;
}

describe("Walkers", () => {
  describe("with a crossroads", () => {
    it("keeps pavement walkers off the road", () => {
      let checked = 0;
      let onRoad = 0;
      run(150, (walker, at) => {
        if (walker.phase === "cross") return;
        checked += 1;
        if (onCarriageway(at.x, at.y)) onRoad += 1;
      });
      expect(checked).toBeGreaterThan(10_000);
      expect(onRoad).toBe(0);
    });

    it("crosses straight inside the crossing", () => {
      let crossing = 0;
      let astray = 0;
      run(150, (walker, at, { crowd }) => {
        if (walker.phase !== "cross") return;
        crossing += 1;
        if (alongCrossing(crowd, walker, at) > GROUP_HALF_WIDTH + 1e-6) astray += 1;
      });
      expect(crossing).toBeGreaterThan(100);
      expect(astray).toBe(0);
    });

    it("keeps people walking most of the time", () => {
      let walking = 0;
      let total = 0;
      run(120, (walker) => {
        total += 1;
        if (walker.phase === "walk" || walker.phase === "cross") walking += 1;
      });
      expect(walking / total).toBeGreaterThan(0.4);
    });

    it("hurries across the road", () => {
      const previous = new Map<Walker, Placement & { phase: string }>();
      const speeds: Record<string, number[]> = { walk: [], cross: [] };
      run(120, (walker, at) => {
        if (walker.spot.members.length > 1) return;
        const before = previous.get(walker);
        if (before && before.phase === walker.phase && walker.phase in speeds) {
          speeds[walker.phase]!.push(Math.hypot(at.x - before.x, at.y - before.y) / DT);
        }
        previous.set(walker, { ...at, phase: walker.phase });
      });
      const top = (list: number[]) => Math.max(...list);
      expect(top(speeds.cross!)).toBeCloseTo(HURRY_SPEED, 1);
      expect(top(speeds.walk!)).toBeLessThan(HURRY_SPEED * 0.8);
    });

    it("hurries across when a car is coming", () => {
      const previous = new Map<Walker, Placement & { phase: string }>();
      const crossing: number[] = [];
      run(
        60,
        (walker, at) => {
          const before = previous.get(walker);
          if (walker.spot.members.length > 1) return;
          if (before && before.phase === "cross" && walker.phase === "cross") {
            crossing.push(Math.hypot(at.x - before.x, at.y - before.y) / DT);
          }
          previous.set(walker, { ...at, phase: walker.phase });
        },
        { threats: (time) => [{ x: 0, y: -40 + 5 * time, vx: 0, vy: 5, heading: Math.PI / 2 }] },
      );
      expect(Math.max(...crossing)).toBeCloseTo(2 * HURRY_SPEED, 1);
    });

    it("replays the same paths", () => {
      const trace = () => {
        const points: number[] = [];
        run(30, (_walker, at) => points.push(at.x, at.y));
        return points;
      };
      expect(trace()).toEqual(trace());
    });
  });

  describe("with many crossings", () => {
    it("jaywalks about one in twenty", () => {
      const starts = crossingStarts(900);
      const share = starts.filter((zebra) => !zebra).length / starts.length;
      expect(starts.length).toBeGreaterThan(2000);
      expect(share).toBeGreaterThan(JAYWALK_SHARE * 0.6);
      expect(share).toBeLessThan(JAYWALK_SHARE * 1.4);
    });
  });

  describe("when a car is near a crossing", () => {
    const zebras = [parkedAt(8.5, 0), parkedAt(-8.5, 0), parkedAt(0, 8.5), parkedAt(0, -8.5)];

    it("waits at the kerb", () => {
      let waiting = 0;
      let crossedNearCar = 0;
      run(
        200,
        (walker, _at, { crowd }) => {
          if (walker.phase === "wait") waiting += 1;
          if (walker.phase !== "cross") return;
          const centre = crowd.point(walker.lane.segment, walker.crossAt, 0, { x: 0, y: 0 });
          if (Math.hypot(centre.x, centre.y) < 20) crossedNearCar += 1;
        },
        { threats: () => zebras },
      );
      expect(waiting).toBeGreaterThan(0);
      expect(crossedNearCar).toBe(0);
    });

    it("crosses once the car leaves", () => {
      let crossedAfter = 0;
      run(
        200,
        (walker, _at, { crowd }) => {
          if (walker.phase !== "cross") return;
          const centre = crowd.point(walker.lane.segment, walker.crossAt, 0, { x: 0, y: 0 });
          if (Math.hypot(centre.x, centre.y) < 20) crossedAfter += 1;
        },
        { threats: (time) => (time < 100 ? zebras : []) },
      );
      expect(crossedAfter).toBeGreaterThan(0);
    });
  });

  describe("with stride tracking", () => {
    it("strides as far as it walks", () => {
      const previous = new Map<Walker, { x: number; y: number; travelled: number }>();
      let mismatch = 0;
      run(60, (walker) => {
        const before = previous.get(walker);
        if (before && (walker.phase === "walk" || walker.phase === "cross")) {
          const ground = Math.hypot(walker.x - before.x, walker.y - before.y);
          mismatch = Math.max(mismatch, Math.abs(walker.travelled - before.travelled - ground));
        }
        previous.set(walker, { x: walker.x, y: walker.y, travelled: walker.travelled });
      });
      expect(mismatch).toBeLessThan(0.05);
    });

    it("stops striding while paused", () => {
      const previous = new Map<Walker, number>();
      const paused = new Map<Walker, number>();
      let drift = 0;
      let gait = 0;
      run(60, (walker) => {
        if (walker.spot.members.length > 1) return;
        const still = walker.phase === "pause" ? (paused.get(walker) ?? 0) + DT : 0;
        paused.set(walker, still);
        if (still > DT && previous.has(walker)) {
          drift = Math.max(drift, Math.abs(walker.travelled - previous.get(walker)!));
        }
        if (still >= 1) gait = Math.max(gait, walker.gait);
        previous.set(walker, walker.travelled);
      });
      expect(drift).toBe(0);
      expect(gait).toBeLessThan(0.05);
    });
  });

  describe("with a group", () => {
    function pairs(visit: (walker: Walker, first: Placement, second: Placement) => void): void {
      let first: Placement | undefined;
      let owner: Walker | undefined;
      run(30, (walker, at) => {
        if (owner === walker && first) visit(walker, first, at);
        owner = walker;
        first = { ...at };
      });
    }

    it("keeps neighbours a body apart", () => {
      let nearest = Infinity;
      pairs((_, first, second) => {
        nearest = Math.min(nearest, Math.hypot(second.x - first.x, second.y - first.y));
      });
      expect(nearest).toBeGreaterThan(FIGURE_WIDTH * FIGURE_SCALE);
    });

    it("turns a paused pair face to face", () => {
      let facing = 0;
      pairs((walker, first, second) => {
        if (walker.phase !== "pause" || walker.spot.members.length !== 2) return;
        const toSecond = Math.atan2(second.y - first.y, second.x - first.x);
        expect(Math.cos(first.yaw - toSecond)).toBeCloseTo(1);
        expect(Math.cos(second.yaw - toSecond)).toBeCloseTo(-1);
        facing += 1;
      });
      expect(facing).toBeGreaterThan(0);
    });
  });

  describe("when a group of three has stopped", () => {
    function huddles(): Placement[][] {
      const found: Placement[][] = [];
      let members: Placement[] = [];
      run(40, (walker, at) => {
        if (walker.spot.members.length !== 3) return;
        if (members.length === 3) members = [];
        members.push({ ...at });
        if (members.length === 3 && walker.phase === "pause" && walker.gait < 0.01) {
          found.push(members);
        }
      });
      return found;
    }

    it("stands them in a triangle", () => {
      const groups = huddles();
      expect(groups.length).toBeGreaterThan(0);
      for (const group of groups) {
        group.forEach((from, member) => {
          const to = group[(member + 1) % 3]!;
          expect(Math.hypot(to.x - from.x, to.y - from.y)).toBeCloseTo(MEMBER_GAP, 2);
        });
      }
    });

    it("turns each of them to the middle", () => {
      for (const group of huddles()) {
        const x = (group[0]!.x + group[1]!.x + group[2]!.x) / 3;
        const y = (group[0]!.y + group[1]!.y + group[2]!.y) / 3;
        for (const member of group) {
          const inward = Math.atan2(y - member.y, x - member.x);
          expect(Math.cos(member.yaw - inward)).toBeCloseTo(1);
        }
      }
    });

    it("keeps them off the carriageway", () => {
      for (const group of huddles()) {
        for (const member of group) expect(onCarriageway(member.x, member.y)).toBe(false);
      }
    });
  });

  describe("when a walker is held", () => {
    it("stands still until released", () => {
      const crowd = new CrowdSpots(CROSSROADS, open, { density: 2 });
      const walkers = new Walkers(crowd, 400, 100_000, 0);
      walkers.update(0, 0, DT, []);
      for (let step = 0; step < 50; step++) walkers.update(0, 0, DT, []);
      const walker = walkers.active.find((w) => w.phase === "walk")!;
      walkers.hold(walker, 1);
      const start = walker.travelled;
      for (let step = 0; step < 9; step++) walkers.update(0, 0, DT, []);
      expect(walker.travelled).toBe(start);
    });
  });

  describe("when buildings line the pavement", () => {
    it("walks around them", () => {
      const inside = (x: number, y: number) => x > 40 && x < 90 && y > 7 && y < 20;
      let visits = 0;
      let indoors = 0;
      run(
        150,
        (_walker, at) => {
          visits += 1;
          if (inside(at.x, at.y)) indoors += 1;
        },
        { site: { ...open, isFree: (x, y) => !inside(x, y) } },
      );
      expect(visits).toBeGreaterThan(0);
      expect(indoors).toBe(0);
    });
  });

  describe.each(["desktop", "phone", "low"] as const)("on the %s tier", (tier) => {
    const { leashRate } = faunaBudget(tier);

    it("tethers exactly the groups with a dog", () => {
      const seen = new Map<number, { tethered: boolean; start: number; moved: boolean }>();
      run(
        60,
        (walker) => {
          const entry = seen.get(walker.spot.id) ?? {
            tethered: leashed(walker.spot.id, leashRate),
            start: walker.s,
            moved: false,
          };
          if (Math.abs(walker.s - entry.start) > 0.01) entry.moved = true;
          seen.set(walker.spot.id, entry);
        },
        { leashRate },
      );
      const groups = [...seen.values()];
      expect(groups.some((g) => g.tethered)).toBe(true);
      expect(groups.filter((g) => g.tethered).every((g) => !g.moved)).toBe(true);
      expect(groups.filter((g) => !g.tethered).every((g) => g.moved)).toBe(true);
    });
  });
});
