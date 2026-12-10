import fs from "node:fs";
import { describe, expect, it } from "vitest";
import type { CityData, Road } from "@taxiworld/shared";
import {
  CHAT_GAP,
  CrowdSpots,
  FIGURE_SCALE,
  FIGURE_WIDTH,
  GROUP_HALF_WIDTH,
  leashed,
  type CrowdSite,
  type CrowdSpot,
  type Point,
} from "./crowd.ts";
import { CLIP_STRIDE, GAIT_HOLD, gaitClip, nextGait, type Gait } from "./crowdMotion.ts";
import type { Mover } from "./crowdMood.ts";
import { faunaBudget } from "./fauna/budget.ts";
import { ZEBRA_LENGTH } from "./streetMarkings.ts";
import {
  HURRY_SPEED,
  JAYWALK_SHARE,
  MAX_FRAME,
  RECULL_DISTANCE,
  RUN_SHARE,
  Walkers,
  paceBand,
  paceOf,
  type Placement,
  type Walker,
} from "./walkers.ts";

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
const open: CrowdSite = {
  isFree: () => true,
  isObstructed: () => false,
  onAsphalt: () => false,
  heightAt: () => 0,
};
const DT = 0.1;

function parkedAt(x: number, y: number): Mover {
  return { x, y, vx: 0, vy: 0, heading: 0 };
}

function creepingAt(x: number, y: number): Mover {
  return { x, y, vx: 1, vy: 0, heading: 0 };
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
  options: {
    site?: CrowdSite;
    threats?: (time: number) => Mover[];
    leashRate?: number;
    radius?: number;
  } = {},
): Run {
  const crowd = new CrowdSpots(CROSSROADS, options.site ?? open, { density: 2 });
  const walkers = new Walkers(crowd, options.radius ?? 400, 100_000, options.leashRate ?? 0);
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

function grid(lines: number, gap: number): Road[] {
  const cuts = Array.from({ length: lines }, (_, k) => (k - (lines - 1) / 2) * gap);
  const end = cuts.at(-1)! + gap / 2;
  return cuts.flatMap((c) => [
    road([[-end, c], ...cuts.map((k): [number, number] => [k, c]), [end, c]]),
    road([[c, -end], ...cuts.map((k): [number, number] => [c, k]), [c, end]]),
  ]);
}

function crossingChoices(seconds: number): boolean[] {
  const walkers = new Walkers(
    new CrowdSpots(grid(16, 100), open, { density: 1, share: 1 }),
    1000,
    100_000,
    0,
  );
  const last = new Map<Walker, boolean>();
  const zebras: boolean[] = [];
  for (let step = 0; step * DT < seconds; step++) {
    walkers.update(0, 0, DT, []);
    for (const walker of walkers.active) {
      if (!last.get(walker) && walker.heading) {
        zebras.push(
          walker.lane.crossings.some(
            (zebra) => Math.abs(zebra - walker.crossAt) <= ZEBRA_LENGTH / 2,
          ),
        );
      }
      last.set(walker, walker.heading);
    }
  }
  return zebras;
}

function acrossSpeed(crowd: CrowdSpots, walker: Walker, from: Point, to: Point): number {
  const { tx, ty } = crowd.segment(walker.lane.segment);
  return Math.abs((to.y - from.y) * tx - (to.x - from.x) * ty) / DT;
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
      run(120, (walker, at, { crowd }) => {
        if (walker.spot.members.length > 1) return;
        const before = previous.get(walker);
        if (before && before.phase === "cross" && walker.phase === "cross") {
          speeds.cross!.push(acrossSpeed(crowd, walker, before, at));
        }
        if (before && before.phase === "walk" && walker.phase === "walk" && walker.pace < 3) {
          speeds.walk!.push(Math.hypot(at.x - before.x, at.y - before.y) / DT);
        }
        previous.set(walker, { ...at, phase: walker.phase });
      });
      const top = (list: number[]) => Math.max(...list);
      expect(top(speeds.cross!)).toBeCloseTo(HURRY_SPEED, 1);
      expect(top(speeds.walk!)).toBeLessThan(HURRY_SPEED);
    });

    it("hurries across when a car is coming", () => {
      const previous = new Map<Walker, Placement & { phase: string }>();
      const crossing: number[] = [];
      run(
        240,
        (walker, at, { crowd }) => {
          const before = previous.get(walker);
          if (walker.spot.members.length > 1) return;
          if (before && before.phase === "cross" && walker.phase === "cross") {
            crossing.push(acrossSpeed(crowd, walker, before, at));
          }
          previous.set(walker, { ...at, phase: walker.phase });
        },
        {
          threats: (time) => {
            const t = time % 10;
            if (t < 8) return [];
            return [{ x: 0, y: -25 + 10 * (t - 8), vx: 0, vy: 10, heading: Math.PI / 2 }];
          },
        },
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
    it("jaywalks about one in forty", () => {
      const starts = crossingChoices(5);
      const share = starts.filter((zebra) => !zebra).length / starts.length;
      expect(starts.length).toBeGreaterThan(700);
      expect(share).toBeGreaterThan(JAYWALK_SHARE * 0.6);
      expect(share).toBeLessThan(JAYWALK_SHARE * 1.4);
    }, 20_000);
  });

  describe("when a car is near a crossing", () => {
    const zebras = [
      creepingAt(8.5, 0),
      creepingAt(-8.5, 0),
      creepingAt(0, 8.5),
      creepingAt(0, -8.5),
    ];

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
        { threats: () => zebras, radius: 40 },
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
        { threats: (time) => (time < 100 ? zebras : []), radius: 40 },
      );
      expect(crossedAfter).toBeGreaterThan(0);
    });
  });

  describe("when a fast car is far off", () => {
    const south = { x: 0, y: -45, vx: 0, vy: 12, heading: Math.PI / 2 };

    it("waits for it to pass", () => {
      const crossedAt = new Set<string>();
      run(
        200,
        (walker, _at, { crowd }) => {
          if (walker.phase !== "cross") return;
          const centre = crowd.point(walker.lane.segment, walker.crossAt, 0, { x: 0, y: 0 });
          crossedAt.add(centre.y < -2 && Math.abs(centre.x) < 2 ? "south" : "elsewhere");
        },
        { threats: () => [south], radius: 40 },
      );
      expect([...crossedAt]).toEqual(["elsewhere"]);
    });
  });

  describe("when the road is empty", () => {
    it("looks both ways before crossing", () => {
      const waits = new Map<Walker, number>();
      const looked: number[] = [];
      run(120, (walker) => {
        if (walker.spot.members.length > 1) return;
        if (walker.phase === "wait") waits.set(walker, (waits.get(walker) ?? 0) + DT);
        else if (waits.has(walker)) {
          looked.push(waits.get(walker)!);
          waits.delete(walker);
        }
      });
      expect(looked.length).toBeGreaterThan(0);
      expect(Math.min(...looked)).toBeGreaterThanOrEqual(1.5);
    });
  });

  describe("when a parked car is near a crossing", () => {
    const parked = [parkedAt(8.5, 0), parkedAt(-8.5, 0), parkedAt(0, 8.5), parkedAt(0, -8.5)];

    function waiting(threats: Mover[]): { seconds: number; crossedNearCar: number } {
      let seconds = 0;
      let crossedNearCar = 0;
      run(
        200,
        (walker, _at, { crowd }) => {
          if (walker.phase === "wait") seconds += DT / walker.spot.members.length;
          if (walker.phase !== "cross") return;
          const centre = crowd.point(walker.lane.segment, walker.crossAt, 0, { x: 0, y: 0 });
          if (Math.hypot(centre.x, centre.y) < 20) crossedNearCar += 1;
        },
        { threats: () => threats, radius: 40 },
      );
      return { seconds, crossedNearCar };
    }

    it("does not hold a queue", () => {
      const held = waiting(parked);
      expect(held.crossedNearCar).toBeGreaterThan(0);
      expect(held.seconds).toBeLessThan(waiting([]).seconds * 1.25);
    });
  });

  describe("when a narrow pavement queues", () => {
    const FACADE = 7.7;
    const narrow: CrowdSite = {
      ...open,
      isFree: (x, y) => Math.min(Math.abs(x), Math.abs(y)) < FACADE - 0.5,
    };
    const traffic = [
      creepingAt(8.5, 0),
      creepingAt(-8.5, 0),
      creepingAt(0, 8.5),
      creepingAt(0, -8.5),
    ];

    function zebraOf(walker: Walker): string {
      const { segment, side, crossings } = walker.lane;
      const zebra = crossings.reduce((best, s) =>
        Math.abs(s - walker.crossAt) < Math.abs(best - walker.crossAt) ? s : best,
      );
      if (Math.abs(zebra - walker.crossAt) > ZEBRA_LENGTH) return "mid-block";
      return `${segment}:${side}:${zebra}`;
    }

    function count(lines: Map<string, number>, line: string): void {
      lines.set(line, (lines.get(line) ?? 0) + 1);
    }

    function queue() {
      const crowd = new CrowdSpots(CROSSROADS, narrow, { density: 2 });
      const walkers = new Walkers(crowd, 40, 100_000, 0);
      const placement: Placement = { x: 0, y: 0, yaw: 0 };
      const before = new Map<Walker, string>();
      let waiting = 0;
      let deepest = 0;
      let closest = Infinity;
      let heading = 0;
      for (let step = 0; step * DT < 800; step++) {
        walkers.update(0, 0, DT, traffic);
        const placed: Point[] = [];
        const headed = new Map<string, number>();
        for (const walker of walkers.active) {
          for (let k = 0; k < walker.spot.members.length; k++) {
            const at = walkers.place(walker, k, placement);
            placed.push({ x: at.x, y: at.y });
          }
          const arrived = walker.phase === "wait" && before.get(walker) !== "wait";
          before.set(walker, walker.phase);
          const zebra = zebraOf(walker);
          if (zebra === "mid-block") continue;
          if (walker.heading && walker.phase !== "cross") count(headed, zebra);
          if (walker.phase !== "wait") continue;
          if (arrived) {
            waiting += 1;
            const { side, out } = walker.lane;
            deepest = Math.max(deepest, Math.abs(side * out + walker.shift) - 5);
          }
        }
        heading = Math.max(heading, ...headed.values());
        for (let i = 0; i < placed.length; i++) {
          for (let j = i + 1; j < placed.length; j++) {
            const gap = Math.hypot(placed[i]!.x - placed[j]!.x, placed[i]!.y - placed[j]!.y);
            closest = Math.min(closest, gap);
          }
        }
      }
      return { waiting, deepest, closest, heading };
    }

    const result = queue();

    it("stands the queue near the kerb", () => {
      expect(result.waiting).toBeGreaterThan(0);
      expect(result.deepest).toBeLessThan(1.2);
    });

    it("overlaps nobody in the queue", () => {
      expect(result.closest).toBeGreaterThanOrEqual(FIGURE_WIDTH * FIGURE_SCALE);
    });

    it("lets two groups queue at most", () => {
      expect(result.heading).toBeLessThanOrEqual(2);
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
        if (walker.spot.members.length !== 2) return;
        const still = walker.phase === "pause" ? (paused.get(walker) ?? 0) + DT : 0;
        paused.set(walker, still);
        if (still > DT && previous.has(walker)) {
          drift = Math.max(drift, Math.abs(walker.travelled - previous.get(walker)!));
        }
        if (still >= 1) gait = Math.max(gait, walker.stepping);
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

    it("never stops a lone walker mid-walk", () => {
      const before = new Map<Walker, string>();
      let alone = 0;
      let stopped = 0;
      run(60, (walker) => {
        if (walker.spot.members.length > 1) return;
        alone += 1;
        if (walker.phase === "pause" && before.get(walker) === "walk") stopped += 1;
        before.set(walker, walker.phase);
      });
      expect(alone).toBeGreaterThan(0);
      expect(stopped).toBe(0);
    });

    it("turns a paused pair face to face and spreads them apart", () => {
      let facing = 0;
      let spread = 0;
      pairs((walker, first, second) => {
        if (walker.phase !== "pause" || walker.spot.members.length !== 2) return;
        const toSecond = Math.atan2(second.y - first.y, second.x - first.x);
        expect(Math.cos(first.yaw - toSecond)).toBeCloseTo(1);
        expect(Math.cos(second.yaw - toSecond)).toBeCloseTo(-1);
        if (walker.stepping < 0.01) {
          expect(Math.hypot(second.x - first.x, second.y - first.y)).toBeCloseTo(CHAT_GAP, 2);
          spread += 1;
        }
        facing += 1;
      });
      expect(facing).toBeGreaterThan(0);
      expect(spread).toBeGreaterThan(0);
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
        if (members.length === 3 && walker.phase === "pause" && walker.stepping < 0.01) {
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
          expect(Math.hypot(to.x - from.x, to.y - from.y)).toBeCloseTo(CHAT_GAP, 2);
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

class Staged extends CrowdSpots {
  staged: CrowdSpot[] = [];

  override near(): CrowdSpot[] {
    return this.staged;
  }
}

const STREET = [
  road([
    [0, 0],
    [40, 0],
  ]),
];
const HZ = 1 / 60;

function staged(depth: number): Staged {
  return new Staged(STREET, open, { depth });
}

function spotAt(crowd: CrowdSpots, id: number, s: number, size: number, band = 0): CrowdSpot {
  const at = crowd.point(0, s, crowd.laneOut(0, band), { x: 0, y: 0 });
  const members = Array.from({ length: size }, (_, k) => ({
    id: id + k,
    variant: 0,
    look: 0,
    phase: k,
  }));
  return { id, x: at.x, y: at.y, z: 0, segment: 0, side: 1, band, s, members };
}

function idWith(test: (id: number) => boolean): number {
  for (let id = 4; id < 400_000; id += 4) if (test(id)) return id;
  throw new Error("no id");
}

const BODY = FIGURE_WIDTH * FIGURE_SCALE;

function bodies(walkers: Walkers, walker: Walker): Placement[] {
  return walker.spot.members.map((_, k) => walkers.place(walker, k, { x: 0, y: 0, yaw: 0 }));
}

function gaps(walkers: Walkers): number {
  const units = [...walkers.active].sort((a, b) => a.x - b.x);
  const placed = units.map((unit) => bodies(walkers, unit));
  let least = Infinity;
  for (let i = 0; i < units.length; i++) {
    const a = units[i]!;
    for (let j = i + 1; j < units.length && units[j]!.x - a.x <= 4; j++) {
      if (Math.abs(a.y - units[j]!.y) > 4) continue;
      for (const one of placed[i]!) {
        for (const two of placed[j]!) {
          least = Math.min(least, Math.hypot(one.x - two.x, one.y - two.y) - BODY);
        }
      }
    }
  }
  return least;
}

function simulate(
  walkers: Walkers,
  seconds: number,
  visit: (walkers: readonly Walker[], time: number) => void = () => {},
  dt = HZ,
): number {
  let least = Infinity;
  for (let step = 0; step * dt < seconds; step++) {
    walkers.update(0, 0, dt, []);
    least = Math.min(least, gaps(walkers));
    visit(walkers.active, step * dt);
  }
  return least;
}

const RATE = 0.5;
const RUNNER = idWith((id) => paceBand(id, 1) === "run" && !leashed(id, RATE));
const STANDING = idWith((id) => leashed(id, RATE) && id !== RUNNER);
const TRIO = idWith((id) => !leashed(id, RATE) && id !== RUNNER);
const OTHER_TRIO = idWith((id) => !leashed(id, RATE) && id !== RUNNER && id !== TRIO);

function encounters(depth: number): {
  least: number;
  longest: number;
  met: number;
  passed: number;
} {
  const crowd = staged(depth);
  crowd.staged = [spotAt(crowd, RUNNER, 8, 1), spotAt(crowd, STANDING, 20, 3)];
  const walkers = new Walkers(crowd, 400, 1000, RATE);
  let close = 0;
  let longest = 0;
  let met = 0;
  let passed = 0;
  let side = 0;
  const least = simulate(walkers, 60, (active) => {
    const runner = active.find((w) => w.spot.id === RUNNER)!;
    const group = active.find((w) => w.spot.id === STANDING)!;
    const gap = Math.hypot(runner.x - group.x, runner.y - group.y) - runner.radius - group.radius;
    close = gap < 0.5 ? close + HZ : 0;
    if (close === HZ) met += 1;
    longest = Math.max(longest, close);
    const now = Math.sign(runner.s - group.s);
    if (side !== 0 && now !== side) passed += 1;
    side = now;
  });
  return { least, longest, met, passed };
}

describe("paceBand", () => {
  const ids = Array.from({ length: 1000 }, (_, k) => (k + 1) * 4);

  it("sends about one single in ten running", () => {
    const share = ids.filter((id) => paceBand(id, 1) === "run").length / ids.length;
    expect(share).toBeGreaterThan(RUN_SHARE * 0.8);
    expect(share).toBeLessThan(RUN_SHARE * 1.2);
  });

  it("uses all four bands for singles", () => {
    const bands = new Set(ids.map((id) => paceBand(id, 1)));
    expect([...bands].sort()).toEqual(["brisk", "run", "stroll", "walk"]);
  });

  describe("with a group", () => {
    it.each([2, 3])("never runs or hurries %i", (size) => {
      const bands = new Set(ids.map((id) => paceBand(id, size)));
      expect([...bands].sort()).toEqual(["stroll", "walk"]);
    });
  });
});

describe("paceOf", () => {
  const ids = Array.from({ length: 1000 }, (_, k) => (k + 1) * 4);
  it("spreads ten walkers of a street", () => {
    let spread = 0;
    for (let start = 0; start + 10 <= ids.length; start += 10) {
      const paces = ids
        .slice(start, start + 10)
        .map((id, k) => paceOf(id, 1 + (k % 3)))
        .filter((pace) => pace < 3);
      if (Math.max(...paces) >= 1.8 * Math.min(...paces)) spread += 1;
    }
    expect(spread / (ids.length / 10)).toBeGreaterThan(0.9);
  });
});

describe("Walkers in motion", () => {
  describe("with every pace band", () => {
    it("steps every member by the stride of their own clip", () => {
      const before = new Map<Walker, { cycles: number[]; travelled: number; gait: Gait }>();
      const gaits = new Set<Gait>();
      let slip = 0;
      run(90, (walker) => {
        const last = before.get(walker);
        if (last && last.gait === walker.gait && walker.travelled > last.travelled) {
          gaits.add(walker.gait);
          walker.spot.members.forEach((member, k) => {
            const covered =
              (walker.cycles[k]! - last.cycles[k]!) * CLIP_STRIDE[gaitClip(walker.gait, member)];
            slip = Math.max(slip, Math.abs(covered - (walker.travelled - last.travelled)));
          });
        }
        before.set(walker, {
          cycles: [...walker.cycles],
          travelled: walker.travelled,
          gait: walker.gait,
        });
      });
      expect([...gaits].sort()).toEqual(["brisk", "run", "stroll", "walk"]);
      expect(slip).toBeLessThan(1e-9);
    });

    it("holds the phase while standing", () => {
      const before = new Map<Walker, { cycles: number; phase: string }>();
      let standing = 0;
      let drift = 0;
      run(60, (walker) => {
        const last = before.get(walker);
        if (last?.phase === "pause" && walker.phase === "pause") {
          standing += 1;
          drift = Math.max(drift, Math.abs(walker.cycles[0]! - last.cycles));
        }
        before.set(walker, { cycles: walker.cycles[0]!, phase: walker.phase });
      });
      expect(standing).toBeGreaterThan(1000);
      expect(drift).toBe(0);
    });
  });

  describe("with a group walking", () => {
    it("moves its members as one", () => {
      const crowd = new CrowdSpots(CROSSROADS, open, { density: 2 });
      const walkers = new Walkers(crowd, 400, 100_000, 0);
      const last = new Map<number, Point>();
      const at: Placement = { x: 0, y: 0, yaw: 0 };
      let shared = 0;
      let drift = 0;
      for (let step = 0; step < 600; step++) {
        walkers.update(0, 0, DT, []);
        for (const walker of walkers.active) {
          const { members } = walker.spot;
          for (let k = 0; k < members.length; k++) {
            walkers.place(walker, k, at);
            const before = last.get(members[k]!.id);
            const steady = walker.phase === "walk" && walker.stepping > 0.999;
            if (before && steady && members.length > 1) {
              const dx = at.x - before.x - walker.vx * DT;
              const dy = at.y - before.y - walker.vy * DT;
              drift = Math.max(drift, Math.hypot(dx, dy));
              shared += 1;
            }
            if (steady) last.set(members[k]!.id, { x: at.x, y: at.y });
            else last.delete(members[k]!.id);
          }
        }
      }
      expect(shared).toBeGreaterThan(1000);
      expect(drift).toBeLessThan(1e-3);
    });
  });

  describe("with a busy crossroads", () => {
    it("never overlaps two units", () => {
      const crowd = new CrowdSpots(CROSSROADS, open, { density: 2 });
      const walkers = new Walkers(crowd, 120, 400, 0.14);
      expect(simulate(walkers, 60)).toBeGreaterThanOrEqual(0);
    });

    it("never overlaps at the longest frame", () => {
      const crowd = new CrowdSpots(CROSSROADS, open, { density: 3 });
      const walkers = new Walkers(crowd, 120, 600, 0.14);
      expect(simulate(walkers, 120, undefined, MAX_FRAME)).toBeGreaterThanOrEqual(0);
    });

    it("replays the same crowd", () => {
      const trace = () => {
        const crowd = new CrowdSpots(CROSSROADS, open, { density: 2 });
        const walkers = new Walkers(crowd, 120, 400, 0.14);
        const points: number[] = [];
        for (let step = 0; step * HZ < 20; step++) {
          walkers.update(0, 0, HZ, []);
          for (const walker of walkers.active) points.push(walker.x, walker.y);
        }
        return points;
      };
      expect(trace()).toEqual(trace());
    });
  });

  describe("when a runner meets a standing group", () => {
    it("never touches it on a narrow pavement", () => {
      const { least, met } = encounters(0);
      expect(met).toBeGreaterThan(0);
      expect(least).toBeGreaterThanOrEqual(0);
    });

    it("gives up within 10 s on a narrow one", () => {
      expect(encounters(0).longest).toBeLessThan(10);
    });

    it("goes round it on a wide pavement", () => {
      const { least, passed } = encounters(3.5);
      expect(passed).toBeGreaterThan(0);
      expect(least).toBeGreaterThanOrEqual(0);
    });
  });

  describe("when two groups of three meet", () => {
    function meet(depth: number): { least: number; passed: number; moved: number } {
      const crowd = staged(depth);
      crowd.staged = [spotAt(crowd, TRIO, 6, 3), spotAt(crowd, OTHER_TRIO, 34, 3)];
      const walkers = new Walkers(crowd, 400, 1000, RATE);
      let side = 0;
      let passed = 0;
      const least = simulate(walkers, 60, ([a, b]) => {
        const now = Math.sign(a!.s - b!.s);
        if (side !== 0 && now !== side) passed += 1;
        side = now;
      });
      return { least, passed, moved: Math.min(...walkers.active.map((w) => w.travelled)) };
    }

    it("passes side by side when there is room", () => {
      const { least, passed } = meet(3.5);
      expect(least).toBeGreaterThanOrEqual(0);
      expect(passed).toBeGreaterThan(0);
    });

    it("never overlaps on a narrow pavement", () => {
      const { least, moved } = meet(0);
      expect(least).toBeGreaterThanOrEqual(0);
      expect(least).toBeLessThan(0.5);
      expect(moved).toBeGreaterThan(20);
    });
  });

  describe("when a spot lies inside another unit", () => {
    it("does not spawn it", () => {
      const crowd = staged(0);
      crowd.staged = [spotAt(crowd, TRIO, 20, 3), spotAt(crowd, RUNNER, 20.5, 1)];
      const walkers = new Walkers(crowd, 400, 1000, RATE);
      walkers.update(0, 0, HZ, []);
      expect(walkers.active.map((w) => w.spot.id)).toEqual([TRIO]);
    });
  });

  describe("with the school city", () => {
    it("runs with nobody on its plazas", () => {
      const school = JSON.parse(
        fs.readFileSync(new URL("../../../shared/data/school.json", import.meta.url), "utf8"),
      ) as CityData;
      const walkers = new Walkers(new CrowdSpots(school.roads, open), 400, 160, 0.14);
      expect(simulate(walkers, 5)).toBe(Infinity);
      expect(walkers.active).toHaveLength(0);
    });
  });
});

describe("Walkers landing", () => {
  describe("when the kerb band is blocked", () => {
    const blocked = (x: number, y: number) =>
      Math.abs(x) > 5 && Math.abs(x) < 30 && Math.abs(y) > 6.35 && Math.abs(y) < 6.85;
    const site: CrowdSite = { ...open, isFree: (x, y) => !blocked(x, y) };

    it("lands on a band it can walk", () => {
      const crowd = new CrowdSpots(CROSSROADS, site, { density: 2 });
      const walkers = new Walkers(crowd, 40, 100_000, 0);
      const crossing = new Set<Walker>();
      let landed = 0;
      let inside = 0;
      for (let step = 0; step * DT < 120; step++) {
        walkers.update(0, 0, DT, []);
        for (const walker of walkers.active) {
          if (walker.phase === "cross") {
            crossing.add(walker);
            continue;
          }
          if (crossing.delete(walker) && walker.lane.segment < 2) landed += 1;
          if (walker.lane.segment < 2 && blocked(walker.x, walker.y)) inside += 1;
        }
      }
      expect(landed).toBeGreaterThan(0);
      expect(inside).toBe(0);
    });
  });
});

describe("Walkers gait", () => {
  it("settles a wobble across a threshold", () => {
    let gait: Gait = "walk";
    let held = 0;
    let changes = 0;
    for (let step = 0; step * HZ < 60; step++) {
      held += HZ;
      const next = nextGait(gait, held, 1.55 * (1 + 0.06 * Math.sin(step * HZ * 7)));
      if (next !== gait) {
        changes += 1;
        gait = next;
        held = 0;
      }
    }
    expect(changes).toBeLessThanOrEqual(1);
  });

  describe("with a busy crossroads", () => {
    interface Change {
      gait: Gait;
      at: number;
      previous?: Gait;
      since?: number;
    }
    let flips = 0;
    let total = 0;
    let units = 0;

    function measure(): void {
      if (units > 0) return;
      const crowd = new CrowdSpots(CROSSROADS, open, { density: 2 });
      const walkers = new Walkers(crowd, 120, 400, 0.14);
      const last = new Map<Walker, Change>();
      for (let step = 0; step * HZ < 60; step++) {
        walkers.update(0, 0, HZ, []);
        for (const walker of walkers.active) {
          const seen = last.get(walker);
          const at = step * HZ;
          if (!seen) last.set(walker, { gait: walker.gait, at });
          else if (seen.gait !== walker.gait) {
            total += 1;
            if (seen.previous === walker.gait && at - seen.since! < 2 * GAIT_HOLD) flips += 1;
            last.set(walker, { gait: walker.gait, at, previous: seen.gait, since: seen.at });
          }
        }
      }
      units = last.size;
    }

    it("changes gait under 3 times a minute", () => {
      measure();
      expect(total / units).toBeLessThan(3);
    });

    it("never flips back within a second", () => {
      measure();
      expect(flips).toBe(0);
    });
  });
});

describe("Walkers spawning", () => {
  const roads = [
    road([
      [-600, 0],
      [600, 0],
    ]),
    road([
      [0, -200],
      [0, 200],
    ]),
    road([
      [200, -200],
      [200, 200],
    ]),
    road([
      [-200, -200],
      [-200, 200],
    ]),
  ];
  const radius = 100;

  function drive(
    speed: number,
    dt: number,
    visit: (walkers: Walkers, x: number, fresh: readonly Walker[]) => void,
  ): void {
    const walkers = new Walkers(new CrowdSpots(roads, open, { density: 1 }), radius, 160, 0.14);
    const seen = new Set<Walker>();
    const fresh: Walker[] = [];
    for (let x = -400; x <= 300; x += speed * dt) {
      walkers.update(x, 3, dt, []);
      fresh.length = 0;
      for (const walker of walkers.active) {
        if (!seen.has(walker)) fresh.push(walker);
        seen.add(walker);
      }
      visit(walkers, x, fresh);
    }
  }

  describe("with the cab driving at 10 m/s", () => {
    it("brings people in at the edge only", () => {
      let anchor = Infinity;
      let previous = Infinity;
      let spawned = 0;
      let inside = 0;
      drive(10, HZ, (_walkers, x, fresh) => {
        if (Math.abs(x - anchor) >= RECULL_DISTANCE) {
          previous = anchor;
          anchor = x;
        }
        if (previous === Infinity) return;
        for (const walker of fresh) {
          spawned += 1;
          if (Math.hypot(walker.spot.x - previous, walker.spot.y - 3) <= radius) inside += 1;
        }
      });
      expect(spawned).toBeGreaterThan(100);
      expect(inside).toBe(0);
    });
  });

  describe("with the cab driving at 40 m/s", () => {
    function counts(speed: number, dt: number): Map<number, number> {
      const found = new Map<number, number>();
      let next = -300;
      drive(speed, dt, (walkers, x) => {
        if (x < next) return;
        const near = walkers.active.filter((w) => Math.hypot(w.x - x, w.y - 3) <= radius);
        found.set(next, near.length);
        next += 20;
      });
      return found;
    }

    it("keeps the street as full as at 10 m/s", () => {
      const slow = counts(10, HZ);
      const fast = counts(40, 0.13);
      expect(slow.size).toBeGreaterThan(25);
      for (const [at, count] of slow) expect(fast.get(at)).toBeGreaterThanOrEqual(0.8 * count);
    });
  });
});

describe("Walkers after a long frame", () => {
  it("moves nobody into another or the road", () => {
    const walkers = new Walkers(new CrowdSpots(CROSSROADS, open, { density: 2 }), 120, 400, 0.14);
    simulate(walkers, 10);
    const before = walkers.active.map((walker) => walker.travelled);
    walkers.update(0, 0, 2, []);
    expect(gaps(walkers)).toBeGreaterThanOrEqual(0);
    walkers.active.forEach((walker, k) => {
      expect(walker.travelled - before[k]!).toBeLessThanOrEqual(5 * MAX_FRAME);
      if (walker.phase === "cross") return;
      for (const at of bodies(walkers, walker)) expect(onCarriageway(at.x, at.y)).toBe(false);
    });
  });
});
