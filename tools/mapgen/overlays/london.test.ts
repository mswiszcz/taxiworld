import {
  CARS,
  CollisionWorld,
  IDLE_INPUT,
  RoadGraph,
  createCarState,
  crossesGate,
  stepCar,
  type CityData,
  type Shortcut,
  type ShortcutGate,
  type Vec2,
} from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import london from "../../../shared/data/london.json" with { type: "json" };
import { polylineLength } from "../geometry.ts";

const city = london as CityData;
const world = new CollisionWorld(city);
const spec = CARS.cabbie;
const DT = 1 / 30;
const RUN_IN = 12;
const TIME_LIMIT = 120;

interface Run {
  seconds: number;
  splashed: boolean;
  smashed: number;
}

const wrap = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));
const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

function along(path: readonly Vec2[], s: number): Vec2 {
  let left = s;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1]!, path[i]!];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (left <= length || i === path.length - 1) {
      const t = clamp(left / length, 0, 1);
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    left -= length;
  }
  return path.at(-1)!;
}

function headingAt(path: readonly Vec2[], s: number): number {
  const [a, b] = [along(path, s - 1), along(path, s + 1)];
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
}

function progressOf(path: readonly Vec2[], [x, y]: Vec2, from: number): number {
  let best = from;
  let bestDistance = Infinity;
  for (let s = from; s <= from + 20; s += 0.5) {
    const [px, py] = along(path, s);
    const distance = Math.hypot(px - x, py - y);
    if (distance < bestDistance) [best, bestDistance] = [s, distance];
  }
  return best;
}

function cornerAhead(path: readonly Vec2[], s: number, reach: number): number {
  const now = headingAt(path, s);
  let sharpest = 0;
  for (let d = 2; d <= reach; d += 2) {
    sharpest = Math.max(sharpest, Math.abs(wrap(headingAt(path, s + d) - now)));
  }
  return sharpest;
}

const MPH_TO_MPS = 1 / 2.236936;

interface DriveOptions {
  cruise?: number;
  place?: CollisionWorld;
  nitro?: boolean;
}

function drive(
  path: readonly Vec2[],
  gates: readonly ShortcutGate[],
  { cruise, place = world, nitro = false }: DriveOptions = {},
): Run {
  const [a, b] = path;
  const heading = Math.atan2(b![1] - a![1], b![0] - a![0]);
  const start: Vec2 = [a![0] - Math.cos(heading) * RUN_IN, a![1] - Math.sin(heading) * RUN_IN];
  const lead: Vec2[] = [start, ...path];
  const car = createCarState(start, heading, place);
  let progress = 0;
  let next = 0;
  let startedAt = 0;
  let smashed = 0;
  for (let t = 0; t < TIME_LIMIT; t += DT) {
    const speed = Math.hypot(car.vx, car.vy);
    progress = progressOf(lead, [car.x, car.y], progress);
    const target = along(lead, progress + 4 + speed * 0.3);
    const steer = clamp(
      3 * wrap(Math.atan2(target[1] - car.y, target[0] - car.x) - car.heading),
      -1,
      1,
    );
    const limit =
      cruise ??
      (nitro
        ? 90 * MPH_TO_MPS
        : clamp(spec.maxSpeed * (1 - cornerAhead(lead, progress, 8 + speed)), 9, 40));
    const throttle = speed < limit ? 1 : speed > limit + 2 ? -1 : 0;
    const previous = { x: car.x, y: car.y };
    const result = stepCar(
      car,
      { ...IDLE_INPUT, throttle, steer, nitro: nitro && speed < limit },
      spec,
      place,
      DT,
    );
    if (result.splashed) return { seconds: Infinity, splashed: true, smashed };
    if (next > 0) smashed += result.smashed.length;
    if (crossesGate(previous, car, gates[next]!)) {
      if (next === 0) startedAt = t;
      next++;
      if (next === gates.length) return { seconds: t - startedAt, splashed: false, smashed };
    }
  }
  return { seconds: Infinity, splashed: false, smashed };
}

function steerOff(path: readonly Vec2[], checkpoint: ShortcutGate, steer: number): boolean {
  const at: Vec2 = [
    (checkpoint.left[0] + checkpoint.right[0]) / 2,
    (checkpoint.left[1] + checkpoint.right[1]) / 2,
  ];
  const [a, b] = path;
  const car = createCarState(at, Math.atan2(b![1] - a![1], b![0] - a![0]), world);
  for (let t = 0; t < 4; t += DT) {
    const result = stepCar(car, { ...IDLE_INPUT, throttle: 1, steer }, spec, world, DT);
    if (result.splashed) return true;
  }
  return false;
}

const shortcuts = city.shortcuts ?? [];
const graph = new RoadGraph(
  city.roads,
  (x, y, radius) => world.isBlocked(x, y, radius) || world.isInWater(x, y),
);

function roadRoute(from: Vec2, to: Vec2): number {
  const [start, goal] = [graph.snap(...from)!, graph.snap(...to)!];
  return start.distance + polylineLength(graph.path(from, to)!) + goal.distance;
}
const byId = (id: string): Shortcut => shortcuts.find((shortcut) => shortcut.id === id)!;

describe("London shortcuts", () => {
  it("has the ten set pieces", () => {
    expect(shortcuts.map((shortcut) => shortcut.id)).toEqual([
      "jubilee-leap",
      "temple-leap",
      "mall-leap",
      "birdcage-cut",
      "duck-island-leap",
      "horse-guards-arch",
      "somerset-court",
      "beadle-run",
      "embankment-steps",
      "chinatown-gate",
    ]);
  });

  describe.each(shortcuts.map((shortcut) => [shortcut.id, shortcut] as const))(
    "with %s",
    (_, shortcut) => {
      const expectClean = (run: Run): void => {
        expect(run.splashed).toBe(false);
        expect(run.seconds).toBeLessThanOrEqual(shortcut.maxSeconds);
        if (shortcut.noSmash) expect(run.smashed).toBe(0);
      };

      it("beats maxSeconds forwards", () => {
        expectClean(
          drive(shortcut.path, shortcut.gates, {
            nitro: Boolean(shortcut.jump || shortcut.oneWay),
          }),
        );
      });

      if (!shortcut.oneWay) {
        it("beats maxSeconds backwards", () => {
          expectClean(
            drive([...shortcut.path].reverse(), [...shortcut.gates].reverse(), {
              nitro: Boolean(shortcut.jump),
            }),
          );
        });
      }

      it("is shorter than the road route", () => {
        const route = roadRoute(shortcut.path[0]!, shortcut.path.at(-1)!);
        expect(polylineLength(shortcut.path)).toBeLessThan(route);
      });
    },
  );

  describe.each(["jubilee-leap", "temple-leap", "mall-leap", "duck-island-leap"])(
    "when jumping %s",
    (id) => {
      const shortcut = byId(id);

      it("clears the water at 90 mph forwards without splashing", () => {
        const run = drive(shortcut.path, shortcut.gates, {
          cruise: 90 * MPH_TO_MPS,
          nitro: true,
        });
        expect(run.splashed).toBe(false);
        expect(run.seconds).toBeLessThanOrEqual(shortcut.maxSeconds);
      });

      it("splashes forwards when entered slowly at 60 mph", () => {
        const run = drive(shortcut.path, shortcut.gates, {
          cruise: 60 * MPH_TO_MPS,
        });
        expect(run.splashed).toBe(true);
      });

      if (!shortcut.oneWay) {
        it("clears the water at 90 mph backwards without splashing", () => {
          const run = drive([...shortcut.path].reverse(), [...shortcut.gates].reverse(), {
            cruise: 90 * MPH_TO_MPS,
            nitro: true,
          });
          expect(run.splashed).toBe(false);
          expect(run.seconds).toBeLessThanOrEqual(shortcut.maxSeconds);
        });

        it("splashes backwards when entered slowly at 60 mph", () => {
          const run = drive([...shortcut.path].reverse(), [...shortcut.gates].reverse(), {
            cruise: 60 * MPH_TO_MPS,
          });
          expect(run.splashed).toBe(true);
        });
      }
    },
  );

  describe.each(["birdcage-cut"])("when steering off %s", (id) => {
    const shortcut = byId(id);
    const middle = shortcut.gates[1]!;
    const deck = shortcut.path.slice(2, 5);

    it.each([1, -1])("splashes with steer %d", (steer) => {
      expect(steerOff(deck, middle, steer)).toBe(true);
    });
  });

  it("removes the two procedural park ramps along The Mall", () => {
    const removed: Vec2[] = [
      [-777.2, -351.1],
      [-737.2, -321.1],
    ];
    const ramps = city.props.filter((prop) => prop.kind === "ramp");
    for (const spot of removed) {
      expect(
        ramps.some((r) => Math.hypot(r.position[0] - spot[0], r.position[1] - spot[1]) < 15),
      ).toBe(false);
    }
  });

  describe("when driving straight down chinatown-gate", () => {
    const { path, gates } = byId("chinatown-gate");
    const straight = [path[0]!, path.at(-1)!];
    const ends = [gates[0]!, gates.at(-1)!];

    it.each([6, 15, spec.maxSpeed])("smashes the slalom at %d m/s", (cruise) => {
      const run = (line: Vec2[], gates: ShortcutGate[]): number =>
        drive(line, gates, { cruise, place: new CollisionWorld(city) }).smashed;
      expect(run(straight, ends)).toBeGreaterThanOrEqual(2);
      expect(run([...straight].reverse(), [...ends].reverse())).toBeGreaterThanOrEqual(2);
    });
  });
});
