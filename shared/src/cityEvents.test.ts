import { beforeAll, describe, expect, it } from "vitest";
import london from "../data/london.json" with { type: "json" };
import type { BlockadeProp, CityData, Road, Shortcut, ShortcutGate, Vec2 } from "./city.ts";
import {
  applyCityEvents,
  type CityEvent,
  dayKey,
  isDayKey,
  isShutEvent,
  pickCityEvents,
  SHUT_MAX_LENGTH,
  SHUT_SPAWN_KEEPOUT,
  trafficCuts,
} from "./cityEvents.ts";
import { dropoffPoints } from "./dropoff.ts";
import {
  blockadeSpan,
  distanceToSegment,
  insidePerimeter,
  isBlockade,
  segmentsCross,
} from "./perimeter.ts";
import { CollisionWorld, SMASHABLE_RADIUS } from "./physics.ts";
import { RoadGraph } from "./roadGraph.ts";

const ROUNDING = 0.1;
const DAY_MS = 86_400_000;
const FIRST_DAY = Date.UTC(2026, 11, 1);
const SETUP_TIMEOUT = 600_000;

interface Runtime {
  world: CollisionWorld;
  graph: RoadGraph;
  dropoffs: (Vec2 | null)[];
}

interface DayRun {
  day: string;
  events: CityEvent[];
  again: CityEvent[];
  city: CityData;
  runtime: Runtime;
}

function runtimeOf(city: CityData): Runtime {
  const world = new CollisionWorld(city);
  const graph = new RoadGraph(
    city.roads,
    (x, y, radius) => world.isBlocked(x, y, radius) || world.isInWater(x, y),
  );
  return { world, graph, dropoffs: dropoffPoints(city, world, graph) };
}

function consecutiveDays(count: number): string[] {
  return Array.from({ length: count }, (_, i) => dayKey(new Date(FIRST_DAY + i * DAY_MS)));
}

function pathLength(path: readonly Vec2[]): number {
  let length = 0;
  for (let i = 1; i < path.length; i++) {
    length += Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]);
  }
  return length;
}

function distanceToPath(point: Vec2, path: readonly Vec2[]): number {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    best = Math.min(best, distanceToSegment(point[0], point[1], path[i - 1]!, path[i]!));
  }
  return best;
}

function pointAt(path: readonly Vec2[], along: number): Vec2 {
  let walked = 0;
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1]!;
    const [bx, by] = path[i]!;
    const length = Math.hypot(bx - ax, by - ay);
    if (walked + length >= along || i === path.length - 1) {
      const t = length === 0 ? 0 : Math.min(1, Math.max(0, (along - walked) / length));
      return [ax + (bx - ax) * t, ay + (by - ay) * t];
    }
    walked += length;
  }
  return path[0]!;
}

function samples(path: readonly Vec2[], step: number): Vec2[] {
  const length = pathLength(path);
  const count = Math.max(1, Math.ceil(length / step));
  return Array.from({ length: count + 1 }, (_, i) => pointAt(path, (length * i) / count));
}

function arcOf(road: Road, point: Vec2): number {
  let best = Infinity;
  let arc = 0;
  let walked = 0;
  for (let i = 1; i < road.points.length; i++) {
    const a = road.points[i - 1]!;
    const b = road.points[i]!;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const distance = distanceToSegment(point[0], point[1], a, b);
    if (distance < best) {
      best = distance;
      arc = walked + along(point, a, b);
    }
    walked += length;
  }
  return arc;
}

function along(point: Vec2, a: Vec2, b: Vec2): number {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (length === 0) return 0;
  const t = ((point[0] - a[0]) * (b[0] - a[0]) + (point[1] - a[1]) * (b[1] - a[1])) / length;
  return Math.min(length, Math.max(0, t));
}

function hostOf(city: CityData, event: CityEvent): Road {
  const host = city.roads.find(
    (road) =>
      (road.kind === "major" || road.kind === "minor") &&
      !road.bridge &&
      road.width === event.roadWidth &&
      event.path.every((point) => distanceToPath(point, road.points) < ROUNDING),
  );
  if (!host) throw new Error(`no road under ${JSON.stringify(event.path)}`);
  return host;
}

function junctionArcs(city: CityData, host: Road): number[] {
  const total = pathLength(host.points);
  const arcs = [0, total];
  const half = host.width / 2;
  for (const other of city.roads) {
    if (other === host) continue;
    let walked = 0;
    for (let i = 1; i < host.points.length; i++) {
      const a = host.points[i - 1]!;
      const b = host.points[i]!;
      for (const vertex of other.points) {
        if (distanceToSegment(vertex[0], vertex[1], a, b) <= half) {
          arcs.push(walked + along(vertex, a, b));
        }
      }
      for (let j = 1; j < other.points.length; j++) {
        const c = other.points[j - 1]!;
        const d = other.points[j]!;
        if (!segmentsCross(a, b, c, d)) continue;
        const area = (p: Vec2) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
        const t = area(c) / (area(c) - area(d));
        arcs.push(walked + along([c[0] + (d[0] - c[0]) * t, c[1] + (d[1] - c[1]) * t], a, b));
      }
      walked += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
  }
  return arcs;
}

function stretchArcs(host: Road, event: CityEvent): [number, number] {
  const first = arcOf(host, event.path[0]!);
  const last = arcOf(host, event.path.at(-1)!);
  return [Math.min(first, last), Math.max(first, last)];
}

function routeLength(graph: RoadGraph, host: Road, [from, to]: [number, number]): number {
  const total = pathLength(host.points);
  const before = pointAt(host.points, Math.max(0, from - 12));
  const after = pointAt(host.points, Math.min(total, to + 12));
  const route = graph.path(before, after);
  return route ? pathLength(route) : Infinity;
}

function removedBy(city: CityData, event: CityEvent): number {
  return city.spawnPoints.filter((point) => distanceToPath(point, event.path) < SHUT_SPAWN_KEEPOUT)
    .length;
}

function nearestSegment(point: Vec2, path: readonly Vec2[]): [Vec2, Vec2] {
  let best = Infinity;
  let nearest: [Vec2, Vec2] = [path[0]!, path[1]!];
  for (let i = 1; i < path.length; i++) {
    const distance = distanceToSegment(point[0], point[1], path[i - 1]!, path[i]!);
    if (distance < best) {
      best = distance;
      nearest = [path[i - 1]!, path[i]!];
    }
  }
  return nearest;
}

function segmentsNear(point: Vec2, path: readonly Vec2[]): [Vec2, Vec2][] {
  const segments = path.slice(1).map((b, i): [Vec2, Vec2] => [path[i]!, b]);
  const distances = segments.map(([a, b]) => distanceToSegment(point[0], point[1], a, b));
  const nearest = Math.min(...distances);
  return segments.filter((_, i) => distances[i]! <= nearest + 0.5);
}

function offsetOf(point: Vec2, path: readonly Vec2[]): number {
  const [a, b] = nearestSegment(point, path);
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return ((b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0])) / length;
}

function sideOf(point: Vec2, path: readonly Vec2[]): number {
  let best = Infinity;
  let side = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const distance = distanceToSegment(point[0], point[1], a, b);
    if (distance < best) {
      best = distance;
      side = (b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0]);
    }
  }
  return side;
}

function sealProbes(end: BlockadeProp): Vec2[] {
  const [a, b] = blockadeSpan(end);
  const ux = (b[0] - a[0]) / end.width;
  const uy = (b[1] - a[1]) / end.width;
  const reach = end.width / 2 + 1.5;
  const probes: Vec2[] = [];
  for (let t = -reach; t <= reach + 1e-9; t += 0.5) {
    probes.push([end.position[0] + ux * t, end.position[1] + uy * t]);
  }
  return probes;
}

function midpoint(event: CityEvent): Vec2 {
  return pointAt(event.path, pathLength(event.path) / 2);
}

function stretchKey(event: CityEvent): string {
  return `${event.kind}:${JSON.stringify(event.path)}`;
}

const londonCity = london as unknown as CityData;

const CITIES = [{ city: londonCity, days: 5, events: 6, shut: 3, share: 0.9 }];

for (const target of CITIES) {
  const { city } = target;

  describe(`pickCityEvents on ${city.id}`, () => {
    let base: Runtime;
    let runs: DayRun[];
    const events = () => runs.flatMap((run) => run.events.map((event) => ({ run, event })));
    const shut = () => events().filter(({ event }) => isShutEvent(event));
    const roadworks = () => events().filter(({ event }) => event.kind === "roadworks");

    beforeAll(() => {
      base = runtimeOf(city);
      runs = consecutiveDays(target.days).map((day) => {
        const events = pickCityEvents(city, day);
        const today = applyCityEvents(city, events);
        return {
          day,
          events,
          again: pickCityEvents(city, day),
          city: today,
          runtime: runtimeOf(today),
        };
      });
    }, SETUP_TIMEOUT);

    it("gives the same list for the same day", () => {
      for (const run of runs) expect(run.again).toEqual(run.events);
    });

    it("uses major and minor roads off bridges", () => {
      for (const { event } of events()) {
        expect(["major", "minor"]).toContain(hostOf(city, event).kind);
      }
    });

    it("keeps stretch lengths in range", () => {
      for (const { event } of shut()) {
        expect(pathLength(event.path)).toBeGreaterThanOrEqual(20 - ROUNDING);
        expect(pathLength(event.path)).toBeLessThanOrEqual(SHUT_MAX_LENGTH + ROUNDING);
      }
      for (const { event } of roadworks()) {
        expect(pathLength(event.path)).toBeGreaterThanOrEqual(30 - ROUNDING);
        expect(pathLength(event.path)).toBeLessThanOrEqual(70 + ROUNDING);
        expect(event.roadWidth).toBeGreaterThanOrEqual(7);
      }
    });

    it("keeps 10 m clear of every junction", () => {
      for (const { event } of events()) {
        const host = hostOf(city, event);
        const [from, to] = stretchArcs(host, event);
        for (const junction of junctionArcs(city, host)) {
          const gap = junction < from ? from - junction : junction - to;
          expect(gap, `${event.street} at ${junction}`).toBeGreaterThanOrEqual(10 - ROUNDING);
        }
      }
    });

    it("keeps clear of the edge, props and water", () => {
      const bridgePoints = city.roads.filter((road) => road.bridge).flatMap((road) => road.points);
      for (const { event } of events()) {
        for (const [x, y] of event.path) expect(insidePerimeter(city.bounds, x, y, 30)).toBe(true);
        const points = samples(event.path, 0.25);
        for (const prop of city.props) {
          if (isBlockade(prop)) {
            const [a, b] = blockadeSpan(prop);
            const near = Math.min(...points.map(([x, y]) => distanceToSegment(x, y, a, b)));
            expect(near).toBeGreaterThanOrEqual(30 - ROUNDING);
          } else if (prop.kind === "ramp") {
            expect(distanceToPath(prop.position, event.path)).toBeGreaterThanOrEqual(15);
          }
        }
        for (const point of bridgePoints) {
          expect(distanceToPath(point, event.path)).toBeGreaterThanOrEqual(20);
        }
        for (const [x, y] of samples(event.path, 0.5)) {
          expect(base.world.isInWater(x, y)).toBe(false);
        }
      }
    });

    it("spaces stretch midpoints 150 m apart", () => {
      for (const run of runs) {
        const middles = run.events.map(midpoint);
        middles.forEach((a, i) =>
          middles.slice(i + 1).forEach((b) => {
            expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThanOrEqual(150 - 0.5);
          }),
        );
      }
    });

    it("seals both ends of every shut stretch", () => {
      for (const { run, event } of shut()) {
        const { world } = run.runtime;
        for (const end of event.ends) {
          for (const [x, y] of sealProbes(end)) {
            const sealed = world.isBlocked(x, y, 0.9) || world.insideBuilding(x, y);
            expect(sealed, `${event.street} ${x},${y}`).toBe(true);
          }
        }
      }
    });

    it("keeps drop-offs 20 m from shut stretches", () => {
      for (const { event } of shut()) {
        for (const point of base.dropoffs) {
          if (point) expect(distanceToPath(point, event.path)).toBeGreaterThanOrEqual(20);
        }
      }
    });

    it("keeps remaining spawn points on the road network", () => {
      for (const run of runs) {
        const closed = run.events.filter(isShutEvent);
        city.spawnPoints.forEach((point, index) => {
          if (closed.some((event) => distanceToPath(point, event.path) < SHUT_SPAWN_KEEPOUT))
            return;
          const before = base.graph.snap(...point);
          if (!before) return;
          const after = run.runtime.graph.snap(...point);
          expect(after, `${run.day} spawn ${index}`).toBeDefined();
          expect(after!.distance).toBeLessThanOrEqual(before.distance + 1);
        });
      }
    });

    it("keeps every landmark drop-off", () => {
      for (const run of runs) {
        base.dropoffs.forEach((point, index) => {
          if (point) expect(run.runtime.dropoffs[index], `${run.day} ${index}`).not.toBeNull();
        });
      }
    });

    it("bounds the detour around a shut stretch", () => {
      for (const { run, event } of shut()) {
        const host = hostOf(city, event);
        const detour = routeLength(run.runtime.graph, host, stretchArcs(host, event));
        expect(detour, `${run.day} ${event.street}`).toBeLessThanOrEqual(500);
      }
    });

    it("caps removed spawn points", () => {
      for (const run of runs) {
        const closed = run.events.filter(isShutEvent);
        for (const event of closed) expect(removedBy(city, event)).toBeLessThanOrEqual(6);
        const removed = city.spawnPoints.length - run.city.spawnPoints.length;
        expect(removed).toBeLessThanOrEqual(city.spawnPoints.length * 0.1);
      }
    });

    it("lays roadworks on one half of the road", () => {
      for (const { event } of roadworks()) {
        expect(event.obstacles.length).toBeGreaterThanOrEqual(8);
        const sides = event.obstacles.map(({ position }) =>
          Math.sign(sideOf(position, event.path)),
        );
        expect(new Set(sides).size, `${event.street}`).toBe(1);
        expect(sides[0]).not.toBe(0);
        for (const { kind, position } of event.obstacles) {
          expect(base.world.isBlocked(...position, SMASHABLE_RADIUS[kind])).toBe(false);
        }
      }
    });

    it("lines the roadworks fence along the road", () => {
      for (const { event } of roadworks()) {
        const fence = event.obstacles.filter(
          ({ kind, position }) =>
            kind === "barrier" && Math.abs(Math.abs(offsetOf(position, event.path)) - 0.4) < 0.2,
        );
        expect(fence.length, `${event.street}`).toBeGreaterThan(0);
        for (const { position, heading } of fence) {
          const skew = Math.min(
            ...segmentsNear(position, event.path).map(([a, b]) =>
              Math.abs(Math.cos(heading - Math.atan2(b[1] - a[1], b[0] - a[0]))),
            ),
          );
          expect(skew, `${event.street}`).toBeLessThan(0.01);
        }
      }
    });

    it("keeps base prop indices", () => {
      for (const run of runs) {
        expect(run.city.props.slice(0, city.props.length)).toEqual(city.props);
      }
    });

    it("changes the city from day to day", () => {
      const pairs = runs.slice(1).map((run, i) => {
        const yesterday = new Set(runs[i]!.events.map(stretchKey));
        return run.events.some((event) => !yesterday.has(stretchKey(event)));
      });
      expect(pairs.filter(Boolean).length).toBeGreaterThanOrEqual(pairs.length * 0.8);
    });

    it("fills most days", () => {
      const full = runs.filter(
        (run) =>
          run.events.length >= target.events &&
          run.events.filter(isShutEvent).length >= target.shut,
      );
      expect(full.length).toBeGreaterThanOrEqual(runs.length * target.share);
    });
  });
}

function gateAt([x, y]: Vec2): ShortcutGate {
  return { left: [x - 5, y], right: [x + 5, y] };
}

function shortcutWith(gates: ShortcutGate[]): Shortcut {
  return {
    id: "test-dash",
    name: "Test Dash",
    path: [gates[0]!.left, gates.at(-1)!.right],
    gates,
    maxSeconds: 60,
  };
}

describe("pickCityEvents past a shortcut", () => {
  const days = consecutiveDays(5);
  const farGate = gateAt([-5000, -5000]);

  it(
    "keeps closures and roadworks 30 m from an end gate",
    () => {
      const site = midpoint(pickCityEvents(londonCity, days[0]!).find(isShutEvent)!);
      const city = { ...londonCity, shortcuts: [shortcutWith([gateAt(site), farGate])] };
      for (const day of days) {
        for (const event of pickCityEvents(city, day)) {
          expect(distanceToPath(site, event.path), `${day} ${event.street}`).toBeGreaterThanOrEqual(
            30,
          );
        }
      }
    },
    SETUP_TIMEOUT,
  );

  it(
    "ignores checkpoint gates when placing events",
    () => {
      const day = days[0]!;
      const site = midpoint(pickCityEvents(londonCity, day).find(isShutEvent)!);
      const city = {
        ...londonCity,
        shortcuts: [
          ...(londonCity.shortcuts ?? []),
          shortcutWith([farGate, gateAt(site), farGate]),
        ],
      };
      expect(pickCityEvents(city, day)).toEqual(pickCityEvents(londonCity, day));
    },
    SETUP_TIMEOUT,
  );
});

const STREET: CityData = {
  id: "test",
  name: "Test",
  attribution: "",
  origin: { lat: 0, lon: 0 },
  bounds: { minX: -500, minY: -500, maxX: 500, maxY: 500 },
  roads: [],
  buildings: [],
  areas: [],
  landmarks: [],
  spawnPoints: [
    [0, 5],
    [0, 40],
  ],
  terrain: { cellSize: 1, cols: 0, rows: 0, minX: 0, minY: 0, waterLevel: 0, heights: "" },
  props: [{ kind: "bin", position: [100, 100], heading: 0 }],
  perimeter: [],
  adSlots: [],
};

function handEvent(kind: CityEvent["kind"]): CityEvent {
  return {
    kind,
    street: "High Street",
    path: [
      [-10, 0],
      [10, 0],
    ],
    roadWidth: 8,
    ends: [
      { kind: "blockade", position: [-10, 0], heading: 0, width: 9 },
      { kind: "blockade", position: [10, 0], heading: 0, width: 9 },
    ],
    obstacles: kind === "roadworks" ? [{ kind: "cone", position: [0, 2], heading: 0 }] : [],
  };
}

describe("applyCityEvents", () => {
  it("keeps the city props for no events", () => {
    const applied = applyCityEvents(STREET, []);
    expect(applied.props).toEqual(STREET.props);
    expect(applied.spawnPoints).toEqual(STREET.spawnPoints);
  });

  it("appends shut ends, then obstacles, then derived cones", () => {
    const protest = handEvent("protest");
    const works = handEvent("roadworks");
    const props = applyCityEvents(STREET, [works, protest]).props;
    expect(props.slice(0, 4)).toEqual([...STREET.props, ...protest.ends, ...works.obstacles]);
    expect(props.slice(4).map((prop) => prop.kind)).toEqual([
      "cone",
      "cone",
      "cone",
      "cone",
      "cone",
      "cone",
    ]);
  });

  it("removes spawn points near a shut path", () => {
    expect(applyCityEvents(STREET, [handEvent("collapse")]).spawnPoints).toEqual([[0, 40]]);
  });

  it("keeps spawn points near roadworks", () => {
    expect(applyCityEvents(STREET, [handEvent("roadworks")]).spawnPoints).toEqual(
      STREET.spawnPoints,
    );
  });
});

describe("trafficCuts", () => {
  it("returns only roadworks ends", () => {
    const works = handEvent("roadworks");
    expect(trafficCuts([handEvent("protest"), works])).toEqual(works.ends);
  });
});

describe("isDayKey", () => {
  it("accepts a real UTC day", () => {
    expect(isDayKey("2026-12-06")).toBe(true);
  });

  describe("with a day that does not exist", () => {
    it.each(["2026-02-30", "2026-02-31", "2026-13-01"])("refuses %s", (value) => {
      expect(isDayKey(value)).toBe(false);
    });
  });

  describe("with a malformed day", () => {
    it.each(["6 Dec 2026", "2026-12-6", "2026-12-06T00:00:00Z", ""])("refuses %j", (value) => {
      expect(isDayKey(value)).toBe(false);
    });
  });
});

describe("manual eventSpawns", () => {
  it("supports manual-only roadworks, protest, and collapse events", () => {
    const manualCity: CityData = {
      ...STREET,
      eventSpawns: {
        mode: "manual",
        manual: [
          {
            editorId: "ev-1",
            kind: "roadworks",
            position: [0, 0],
            heading: 0,
            length: 30,
            roadWidth: 8,
            street: "Test Ave",
          },
          {
            editorId: "ev-2",
            kind: "protest",
            position: [120, 0],
            heading: Math.PI / 2,
            length: 20,
            roadWidth: 8,
          },
        ],
      },
    };
    const events = pickCityEvents(manualCity, "2026-12-11");
    expect(events).toHaveLength(2);
    expect(events[0]!.kind).toBe("roadworks");
    expect(events[0]!.street).toBe("Test Ave");
    expect(events[0]!.obstacles.length).toBeGreaterThan(0);
    expect(events[1]!.kind).toBe("protest");
    expect(events[1]!.ends).toHaveLength(2);
  });

  it("merges manual events and excludes procedural candidates inside exclusion zones", () => {
    const roadCity: CityData = {
      ...STREET,
      roads: [
        {
          kind: "major",
          width: 10,
          bridge: false,
          name: "Long Road",
          points: [
            [-400, 0],
            [400, 0],
          ],
        },
      ],
      eventSpawns: {
        mode: "merge",
        manual: [
          {
            editorId: "ev-m",
            kind: "collapse",
            position: [0, 100],
            heading: 0,
            length: 22,
            roadWidth: 8,
          },
        ],
        exclude: [{ position: [0, 0], radius: 450 }],
      },
    };
    const events = pickCityEvents(roadCity, "2026-12-11");
    expect(events).toHaveLength(1);
    expect(events[0]!.kind).toBe("collapse");
  });
});
