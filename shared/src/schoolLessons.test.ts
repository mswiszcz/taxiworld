import { describe, expect, it } from "vitest";
import schoolLevel from "../data/school.json" with { type: "json" };
import type { CityData, RampProp, SmashableProp, Vec2 } from "./city.ts";
import { DEEP_WATER_M2, TICK_DT } from "./constants.ts";
import { distanceToSegment, insidePerimeter } from "./perimeter.ts";
import {
  CollisionWorld,
  IDLE_INPUT,
  SMASHABLE_RADIUS,
  createCarState,
  forwardSpeedOf,
  pointInPolygon,
  stepCar,
  type CarState,
  type DriveInput,
} from "./physics.ts";
import { CARS, CAR_IDS, type CarSpec } from "./roster.ts";
import {
  SCHOOL,
  advanceLessonRun,
  isPossibleScore,
  lessonTarget,
  startLessonRun,
  starsFor,
  type Lesson,
  type LessonEvent,
  type LessonRun,
} from "./school.ts";
import { FARE_STREETS, JUMP_COURSE, LESSONS, LESSON_ORDER } from "./schoolLessons.ts";
import { throughRiver } from "./waterfront.ts";

const level = schoolLevel as unknown as CityData;
const slalom = LESSONS["drift-slalom"];
const jump = LESSONS["bridge-jump"];
const fares = LESSONS["three-fares"];

type Driver = (car: CarState, run: LessonRun, spec: CarSpec, tick: number) => DriveInput;

interface Outcome {
  run: LessonRun;
  events: LessonEvent[];
  smashed: number[];
}

function drive(lesson: Lesson, spec: CarSpec, driver: Driver): Outcome {
  const world = new CollisionWorld(level);
  const car = createCarState(lesson.start.position, lesson.start.heading, world);
  const run = startLessonRun(lesson);
  const events: LessonEvent[] = [];
  const smashed: number[] = [];
  for (let tick = 0; !run.done && tick < (lesson.timeLimit + 1) / TICK_DT; tick++) {
    const previous = { x: car.x, y: car.y };
    const result = stepCar(car, driver(car, run, spec, tick), spec, world, TICK_DT);
    smashed.push(...result.smashed);
    const event = advanceLessonRun(run, previous, car, result, TICK_DT);
    if (event) events.push(event);
  }
  return { run, events, smashed };
}

function headingError(car: CarState, target: Vec2): number {
  const error = Math.atan2(target[1] - car.y, target[0] - car.x) - car.heading;
  return Math.atan2(Math.sin(error), Math.cos(error));
}

function clampSteer(value: number): number {
  return Math.max(-1, Math.min(1, value));
}

function coursePoints(lesson: Lesson): Vec2[] {
  if (lesson.kind === "slalom") return lesson.gates.flatMap((gate) => [gate.left, gate.right]);
  if (lesson.kind === "jump") return [lesson.lip];
  return lesson.fares.flatMap((fare) => [fare.pickup, fare.dropoff]);
}

function distanceToFootprint([x, y]: Vec2, footprint: Vec2[]): number {
  if (pointInPolygon(x, y, footprint)) return 0;
  return Math.min(
    ...footprint.map((a, i) => distanceToSegment(x, y, a, footprint[(i + 1) % footprint.length]!)),
  );
}

const COURSE_CLEARANCE = 6;
const PATH_STEP = 0.5;

function rampTail(ramp: RampProp): Vec2 {
  return [
    ramp.position[0] - (Math.cos(ramp.heading) * ramp.length) / 2,
    ramp.position[1] - (Math.sin(ramp.heading) * ramp.length) / 2,
  ];
}

function distanceToPath(polygon: Vec2[], path: readonly Vec2[]): number {
  let nearest = Infinity;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1]!, path[i]!];
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / PATH_STEP));
    for (let k = 0; k <= steps; k++) {
      const point: Vec2 = [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps];
      nearest = Math.min(nearest, distanceToFootprint(point, polygon));
    }
    for (const [x, y] of polygon) nearest = Math.min(nearest, distanceToSegment(x, y, a, b));
  }
  return nearest;
}

function rampLip(ramp: RampProp): Vec2 {
  return [
    ramp.position[0] + (Math.cos(ramp.heading) * ramp.length) / 2,
    ramp.position[1] + (Math.sin(ramp.heading) * ramp.length) / 2,
  ];
}

function polygonArea(polygon: Vec2[]): number {
  const twice = polygon.reduce((sum, [x, y], i) => {
    const [u, v] = polygon[(i + 1) % polygon.length]!;
    return sum + x * v - y * u;
  }, 0);
  return Math.abs(twice) / 2;
}

const water = level.areas.filter((area) => area.kind === "water");

describe("school lessons on the school level", () => {
  describe.each(LESSON_ORDER.map((lesson) => [lesson.name, lesson] as const))(
    "with %s",
    (_, lesson) => {
      const points = [lesson.start.position, ...coursePoints(lesson)];

      it("keeps every point inside the walls", () => {
        for (const [x, y] of points) {
          expect(insidePerimeter(level.bounds, x, y), `${x},${y}`).toBe(true);
        }
      });

      it("keeps every point clear of buildings", () => {
        for (const point of points) {
          for (const { footprint } of level.buildings) {
            expect(distanceToFootprint(point, footprint), `${point}`).toBeGreaterThanOrEqual(3);
          }
        }
      });

      it("has increasing, possible thresholds", () => {
        const [one, two, three] = lesson.thresholds;
        expect(one).toBeLessThan(two);
        expect(two).toBeLessThan(three);
        expect(lesson.thresholds.every((score) => isPossibleScore(lesson, score))).toBe(true);
      });
    },
  );

  it("keeps cones and fare spots out of water", () => {
    const world = new CollisionWorld(level);
    const spots = [...coursePoints(slalom), ...coursePoints(fares)];
    expect(spots.filter(([x, y]) => world.isInWater(x, y))).toEqual([]);
  });

  describe("with plazas around the courses", () => {
    const plazas = level.areas.filter((area) => area.kind === "plaza");
    const ramp = level.props.find((prop): prop is RampProp => prop.kind === "ramp")!;
    const strips = [
      ...level.roads.map((road) => ({ path: road.points, half: road.width / 2 })),
      ...water.map((area) => ({ path: [...area.polygon, area.polygon[0]!], half: 0 })),
      { path: [rampTail(ramp), rampLip(ramp)], half: ramp.width / 2 },
    ];

    it("keeps decor 6 m clear of every course", () => {
      const tooClose = strips.flatMap(({ path, half }) =>
        plazas
          .map((plaza) => distanceToPath(plaza.polygon, path) - half)
          .filter((gap) => gap < COURSE_CLEARANCE - 0.01),
      );
      expect(tooClose).toEqual([]);
    });

    it("lines no road with kerbside decor", () => {
      expect(level.roads.filter((road) => road.kind !== "service")).toEqual([]);
    });
  });

  it("has the jump ramp at the lesson's lip", () => {
    const ramps = level.props.filter((prop): prop is RampProp => prop.kind === "ramp");
    const ramp = ramps.find((candidate) => {
      const [x, y] = rampLip(candidate);
      return Math.hypot(x - jump.lip[0], y - jump.lip[1]) <= 0.5;
    });
    expect(ramp?.heading).toBe(jump.direction);
  });

  describe("with the water channel", () => {
    it("is shallow", () => {
      expect(water).not.toEqual([]);
      for (const { polygon } of water) expect(polygonArea(polygon)).toBeLessThan(DEEP_WATER_M2);
    });

    it("touches no edge of the level", () => {
      const { minX, minY, maxX, maxY } = level.bounds;
      for (const [x, y] of water.flatMap((area) => area.polygon)) {
        expect(Math.min(x - minX, maxX - x, y - minY, maxY - y)).toBeGreaterThan(1);
      }
      expect(throughRiver(level.areas, level.bounds)).toBeUndefined();
    });
  });
});

const jumpDriver =
  (throttle: number, dashTick: number | null): Driver =>
  (_car, _run, _spec, tick) => ({ ...IDLE_INPUT, throttle, dash: tick === dashTick });

function jumpScore(spec: CarSpec, throttle: number, dashTick: number | null = null): number {
  return drive(jump, spec, jumpDriver(throttle, dashTick)).run.score ?? 0;
}

function bestDashScore(spec: CarSpec): number {
  let best = 0;
  for (let tick = 0; tick < 4 / TICK_DT; tick++) best = Math.max(best, jumpScore(spec, 1, tick));
  return best;
}

describe("Bridge Jump driven with real physics", () => {
  describe.each(CAR_IDS)("with the %s", (id) => {
    const spec = CARS[id];

    it("launches and lands at full throttle", () => {
      const { events } = drive(jump, spec, jumpDriver(1, null));
      expect(events).toEqual(["launch", "landed"]);
    });

    it("earns two stars at full throttle", () => {
      expect(starsFor(jump, jumpScore(spec, 1))).toBe(2);
    });

    it("earns three stars with a timed dash", () => {
      expect(starsFor(jump, bestDashScore(spec))).toBe(3);
    });

    it("falls short at half throttle", () => {
      expect(starsFor(jump, jumpScore(spec, 0.5))).toBe(0);
    });
  });
});

interface FareStyle {
  brakeShare: number;
  brakeMargin: number;
  cornerSlowdown: number;
  dash: boolean;
}

const MEDIOCRE: FareStyle = { brakeShare: 0.5, brakeMargin: 3, cornerSlowdown: 0.3, dash: false };
const EXPERT: FareStyle = { brakeShare: 0.9, brakeMargin: 1.5, cornerSlowdown: 0.5, dash: true };

const fareDriver =
  (style: FareStyle): Driver =>
  (car, run, spec) => {
    const target = lessonTarget(run);
    if (!target) return IDLE_INPUT;
    const error = headingError(car, target);
    const distance = Math.hypot(target[0] - car.x, target[1] - car.y);
    const stopping = Math.sqrt(
      2 * style.brakeShare * spec.braking * Math.max(0, distance - style.brakeMargin),
    );
    const wanted =
      Math.min(spec.maxSpeed, stopping) * Math.max(style.cornerSlowdown, Math.cos(error));
    const forward = forwardSpeedOf(car);
    const throttle = forward < wanted ? 1 : forward > wanted + 1 && forward > 0.5 ? -1 : 0;
    return {
      ...IDLE_INPUT,
      throttle,
      steer: clampSteer(2 * error),
      dash: style.dash && distance > 50 && Math.abs(error) < 0.1,
    };
  };

describe("Three Fares driven with real physics", () => {
  describe.each(CAR_IDS)("with the %s", (id) => {
    it("gives a plain driver two stars", () => {
      const { run } = drive(fares, CARS[id], fareDriver(MEDIOCRE));
      expect(starsFor(fares, run.score ?? -1)).toBe(2);
    });

    it("gives a sharp driver three stars", () => {
      const { run } = drive(fares, CARS[id], fareDriver(EXPERT));
      expect(starsFor(fares, run.score ?? -1)).toBe(3);
    });
  });
});

const centreLine: Driver = (car) => ({
  ...IDLE_INPUT,
  throttle: 1,
  steer: clampSteer(2 * headingError(car, [car.x + 20, slalom.start.position[1]])),
});

const DRIFT_SPEED = 26;

const drifter: Driver = (car, run) => {
  const target = lessonTarget(run);
  if (!target) return IDLE_INPUT;
  const error = headingError(car, target);
  const speed = Math.hypot(car.vx, car.vy);
  return {
    ...IDLE_INPUT,
    throttle: speed > DRIFT_SPEED ? 0 : 1,
    steer: clampSteer(1.5 * error),
    handbrake: Math.abs(error) > 0.1 && speed > 12,
  };
};

describe("Drift Slalom driven with real physics", () => {
  describe.each(CAR_IDS)("with the %s", (id) => {
    it("scores nothing driving straight", () => {
      const { run, events } = drive(slalom, CARS[id], centreLine);
      expect(events.filter((event) => event === "gateMiss")).toHaveLength(9);
      expect(events.at(-1)).toBe("finished");
      expect(run.score).toBe(0);
    });

    it("earns a star with a scripted drift", () => {
      const { run } = drive(slalom, CARS[id], drifter);
      expect(starsFor(slalom, run.score ?? 0)).toBeGreaterThanOrEqual(1);
    });
  });

  it("weaves gates left and right", () => {
    const [, lineY] = slalom.start.position;
    const offsets = slalom.gates.map((gate) => (gate.left[1] + gate.right[1]) / 2 - lineY);
    expect(offsets.every((offset, i) => Math.sign(offset) === (i % 2 === 0 ? 1 : -1))).toBe(true);
    for (const gate of slalom.gates) {
      const width = Math.hypot(gate.left[0] - gate.right[0], gate.left[1] - gate.right[1]);
      expect(width).toBeGreaterThanOrEqual(8);
      expect(width).toBeLessThanOrEqual(10);
    }
  });
});

const smashables = level.props.filter(
  (prop): prop is SmashableProp => prop.kind !== "ramp" && prop.kind !== "blockade",
);
const reach = (prop: SmashableProp) => SMASHABLE_RADIUS[prop.kind];
const where = (prop: SmashableProp) => `${prop.kind} at ${prop.position}`;
const LANDING_CENTRE_HALF = 4;
const RUN_UP_HALF = 12;
const NEAR_COURSE = 18;
const CAR_REACH = Math.max(...CAR_IDS.map((id) => CARS[id].radius));

function along([x, y]: Vec2, from: Vec2, direction: number): { along: number; across: number } {
  const [dx, dy] = [x - from[0], y - from[1]];
  return {
    along: dx * Math.cos(direction) + dy * Math.sin(direction),
    across: -dx * Math.sin(direction) + dy * Math.cos(direction),
  };
}

function distanceToLine([x, y]: Vec2, path: readonly Vec2[]): number {
  let nearest = Infinity;
  for (let i = 1; i < path.length; i++) {
    nearest = Math.min(nearest, distanceToSegment(x, y, path[i - 1]!, path[i]!));
  }
  return nearest;
}

const landingEnd = JUMP_COURSE.channel.far + 100;
const fareLines: Vec2[][] = [
  ...FARE_STREETS.ys.map((y): Vec2[] => [
    [FARE_STREETS.xs[0], y],
    [FARE_STREETS.xs.at(-1)!, y],
  ]),
  ...FARE_STREETS.xs.map((x): Vec2[] => [
    [x, FARE_STREETS.ys[0]],
    [x, FARE_STREETS.ys.at(-1)!],
  ]),
];
const coursePaths: Record<Lesson["kind"], Vec2[][]> = {
  slalom: [[slalom.start.position, slalom.gates.at(-1)!.left]],
  jump: [
    [
      jump.start.position,
      [
        jump.lip[0] + Math.cos(jump.direction) * landingEnd,
        jump.lip[1] + Math.sin(jump.direction) * landingEnd,
      ],
    ],
  ],
  fares: fareLines,
};

describe("with smashable props on the level", () => {
  it.each(LESSON_ORDER.map((lesson) => [lesson.name, lesson.kind] as const))(
    "puts a handful beside %s",
    (_, kind) => {
      const near = smashables.filter((prop) =>
        coursePaths[kind].some((path) => distanceToLine(prop.position, path) <= NEAR_COURSE),
      );
      expect(near.length).toBeGreaterThanOrEqual(3);
    },
  );

  it("keeps them on open ground", () => {
    const world = new CollisionWorld(level);
    const blocked = smashables.filter(
      ({ position: [x, y] }) =>
        world.isInWater(x, y) || world.insideBuilding(x, y) || !insidePerimeter(level.bounds, x, y),
    );
    expect(blocked.map(where)).toEqual([]);
  });

  it("keeps them out of the slalom gates", () => {
    const inGates = smashables.filter((prop) =>
      slalom.gates.some(
        (gate) =>
          distanceToSegment(prop.position[0], prop.position[1], gate.left, gate.right) <
          reach(prop) + CAR_REACH,
      ),
    );
    expect(inGates.map(where)).toEqual([]);
  });

  it("keeps them off the run-up and ramp", () => {
    const onRunUp = smashables.filter((prop) => {
      const at = along(prop.position, jump.lip, jump.direction);
      const start = along(jump.start.position, jump.lip, jump.direction).along;
      return at.along >= start && at.along <= 0 && Math.abs(at.across) < RUN_UP_HALF + reach(prop);
    });
    expect(onRunUp.map(where)).toEqual([]);
  });

  it("keeps the landing centre clear", () => {
    const onLanding = smashables.filter((prop) => {
      const at = along(prop.position, jump.lip, jump.direction);
      return (
        at.along >= JUMP_COURSE.channel.far &&
        at.along <= landingEnd &&
        Math.abs(at.across) < LANDING_CENTRE_HALF + reach(prop)
      );
    });
    expect(onLanding.map(where)).toEqual([]);
  });

  it("keeps them out of the fare rings", () => {
    const spots = coursePoints(fares);
    const inRings = smashables.filter((prop) =>
      spots.some(
        ([x, y]) =>
          Math.hypot(prop.position[0] - x, prop.position[1] - y) <
          SCHOOL.ringRadius + reach(prop) + CAR_REACH,
      ),
    );
    expect(inRings.map(where)).toEqual([]);
  });

  it("keeps fare centre lines clear", () => {
    const onLines = smashables.filter((prop) =>
      fareLines.some((line) => distanceToLine(prop.position, line) < reach(prop) + CAR_REACH),
    );
    expect(onLines.map(where)).toEqual([]);
  });

  describe.each(CAR_IDS)("with the %s on a scripted run", (id) => {
    const spec = CARS[id];
    const runs: [string, Lesson, Driver][] = [
      ["full-throttle jump", jump, jumpDriver(1, null)],
      ["half-throttle jump", jump, jumpDriver(0.5, null)],
      ["plain fares", fares, fareDriver(MEDIOCRE)],
      ["sharp fares", fares, fareDriver(EXPERT)],
      ["straight slalom", slalom, centreLine],
      ["drift slalom", slalom, drifter],
    ];

    it.each(runs)("smashes nothing on the %s", (_, lesson, driver) => {
      expect(drive(lesson, spec, driver).smashed).toEqual([]);
    });
  });
});
