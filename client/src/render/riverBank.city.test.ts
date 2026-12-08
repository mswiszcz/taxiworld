import { expect, it } from "vitest";
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import {
  bridgeSpans,
  CARS,
  CollisionWorld,
  createCarState,
  DECK_STEP,
  distanceToSegment,
  IDLE_INPUT,
  openShore,
  PARAPET_CLEARANCE,
  SHORE_PARAPET,
  stepCar,
  throughRiver,
  type CityId,
  type Vec2,
} from "@taxiworld/shared";
import { loadScene, type CityScene } from "./buildings/checkCity.ts";
import { buildCityGeometry, WATER_LIFT, type CityGeometry } from "./cityGeometry.ts";
import { pointInsideRing } from "./river.ts";
import { waterfrontGeometry } from "./waterfrontGeometry.ts";

type RiverCity = CityScene & { world: CollisionWorld; geometry: CityGeometry };

const riverCities = new Map<CityId, RiverCity>();

function riverCity(id: CityId): RiverCity {
  let built = riverCities.get(id);
  if (!built) {
    const { city, surface } = loadScene(id);
    const world = new CollisionWorld(city);
    const geometry = buildCityGeometry(city, { ...surface, waterfront: world.waterfront });
    built = { city, surface, world, geometry };
    riverCities.set(id, built);
  }
  return built;
}

it.each([
  ["london", [[377, 270]], [164.12667, -561.79407]],
  ["london-westminster", [[229.4, -325.4]], [-12.36, -207.10963]],
  [
    "london-covent-garden",
    [
      [300.222338, -306.478095],
      [483.874644, -187.441892],
    ],
    undefined,
  ],
] as const)(
  "%s keeps paving joined to the bank",
  (id, dry, road) => {
    const {
      city,
      surface,
      world,
      geometry: { banks, bankPaving, roads, parapetRuns },
    } = riverCity(id);
    const river = throughRiver(city.areas, city.bounds)!;
    expect(banks).toBeDefined();
    expect(bankPaving).toBeDefined();
    const paving = bankPaving!.getAttribute("position");
    const index = bankPaving!.index!;
    const p = new Vector3();
    const q = new Vector3();
    const r = new Vector3();
    const midpoint = new Vector3();
    const footprints = new Set<string>();
    let checked = 0;
    for (let i = 0; i < index.count; i += 3) {
      p.fromBufferAttribute(paving, index.getX(i));
      q.fromBufferAttribute(paving, index.getX(i + 1));
      r.fromBufferAttribute(paving, index.getX(i + 2));
      const key = [p, q, r]
        .map(({ x, z }) => `${x},${z}`)
        .sort()
        .join("/");
      expect(footprints.has(key)).toBe(false);
      footprints.add(key);
      midpoint
        .copy(p)
        .add(q)
        .add(r)
        .multiplyScalar(1 / 3);
      expect(pointInsideRing(river.polygon, midpoint.x, -midpoint.z)).toBe(false);
      const floor = world.groundAt(midpoint.x, -midpoint.z, midpoint.y);
      if (floor.onDeck) continue;
      expect(floor.height).toBeGreaterThanOrEqual(midpoint.y - 0.046);
      const bank = { height: 0, gx: 0, gy: 0 };
      expect(world.waterfront?.sample(midpoint.x, -midpoint.z, bank)).toBe(true);
      expect(midpoint.y - bank.height).toBeCloseTo(0.045, 3);
      checked++;
    }
    expect(checked).toBeGreaterThan(500);

    const material = new MeshBasicMaterial({ side: DoubleSide });
    const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));
    const pavement = new Mesh(bankPaving, material);
    for (const [x, y] of dry) {
      ray.ray.origin.set(x, 200, -y);
      expect(ray.intersectObject(pavement), `${x}, ${y}`).not.toHaveLength(0);
    }
    if (road) {
      ray.ray.origin.set(road[0], 200, -road[1]);
      expect(ray.intersectObject(new Mesh(roads, material))).not.toHaveLength(0);
      expect(ray.intersectObject(pavement)).toHaveLength(0);
    }
    material.dispose();

    const level = surface.waterLevel(river.polygon) + WATER_LIFT;
    const edges = world.waterfront!.edges;
    const { minX, minY, maxX, maxY } = city.bounds;
    const wall = banks!.getAttribute("position");
    for (let i = 0; i < wall.count; i++) {
      const x = wall.getX(i);
      const y = -wall.getZ(i);
      if (Math.min(x - minX, maxX - x, y - minY, maxY - y) < 0.6) continue;
      if (pointInsideRing(river.polygon, x, y)) continue;
      const nearest = Math.min(...edges.map(({ a, b }) => distanceToSegment(x, y, a, b)));
      expect(nearest, `${x}, ${y}`).toBeLessThan(0.06);
    }
    const bank = { height: 0, gx: 0, gy: 0 };
    for (const { a, b, topA } of parapetRuns) {
      world.waterfront!.sample(a[0], a[1], bank);
      expect(topA).toBeCloseTo(Math.max(level + 0.2, bank.height + 0.045) + SHORE_PARAPET, 1);
      const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25);
      for (let k = 0; k <= steps; k++) {
        const x = a[0] + ((b[0] - a[0]) * k) / steps;
        const y = a[1] + ((b[1] - a[1]) * k) / steps;
        const floor = world.groundAt(x, y, -Infinity).height;
        const reach = floor + SHORE_PARAPET + PARAPET_CLEARANCE - DECK_STEP - 1e-6;
        expect(world.groundAt(x, y, reach).onDeck, `${x}, ${y}`).toBe(false);
      }
    }
    const plain = waterfrontGeometry(world.waterfront!, level, surface.surfaceHeight, {
      spans: bridgeSpans(
        city.roads.filter((r) => r.bridge),
        surface.terrainHeight,
      ),
      style: "plain",
    }).banks!;
    const before = edges.length * 4;
    expect(banks!.index!.count / 3 - before).toBeLessThanOrEqual(25_000);
    expect(plain.index!.count / 3 - before).toBeLessThanOrEqual(10_000);
    plain.dispose();
  },
  60_000,
);

it.each([
  ["london", 424.2089415160685, -466.38052457506876, 1.3742470566660083],
  ["london-westminster", 277.4528524843294, 56.44290364486745, 0.9608725347350664],
  ["london-covent-garden", 208.40766740724058, -443.18209917177575, 4.331692644134206],
] as const)(
  "%s keeps wall corrections dry",
  (id, x, y, heading) => {
    const { city } = loadScene(id);
    const world = new CollisionWorld(city);
    const car = createCarState([x, y], heading, world);
    car.airborne = true;
    car.z += 4;
    car.vx = 50 * Math.cos(heading);
    car.vy = 50 * Math.sin(heading);
    expect(world.isSubmerged(car.x, car.y, car.z)).toBe(false);
    stepCar(car, IDLE_INPUT, CARS.cabbie, world, 1 / 30);
    expect(world.isSubmerged(car.x, car.y, car.z)).toBe(false);
  },
  60_000,
);

it.each([
  ["london", true],
  ["london-westminster", true],
  ["london-covent-garden", false],
] as const)(
  "%s lets a car through every gap",
  (id, bridged) => {
    const { city, surface } = loadScene(id);
    const world = new CollisionWorld(city);
    const waterfront = world.waterfront!;
    const bank = { height: 0, gx: 0, gy: 0 };
    const open = openShore(
      waterfront.edges,
      bridgeSpans(
        city.roads.filter((r) => r.bridge),
        surface.terrainHeight,
      ),
      (x, y) => (waterfront.sample(x, y, bank) ? bank.height : surface.surfaceHeight(x, y)),
    ).filter((edge) => edge.open);
    expect(open.length > 0).toBe(bridged);
    const crossable = ([x, y]: Vec2, nx: number, ny: number): boolean => {
      const deck = world.groundAt(x, y, Infinity);
      const heights = [
        world.groundAt(x, y, -Infinity).height,
        ...(deck.onDeck ? [deck.height] : []),
      ];
      return heights.some((z) => {
        const car = createCarState([x - nx * 0.25, y - ny * 0.25]);
        car.z = z;
        return !world.resolveShore(car, x + nx * 0.25, y + ny * 0.25, CARS.cabbie.radius);
      });
    };
    const through = open.flatMap(({ a, b, nx, ny }) => {
      const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.05);
      return Array.from({ length: steps + 1 }, (_, k): Vec2 => [
        a[0] + ((b[0] - a[0]) * k) / steps,
        a[1] + ((b[1] - a[1]) * k) / steps,
      ]).filter((point) => crossable(point, nx, ny));
    });
    for (const { a, b, nx, ny } of open) {
      const middle: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (crossable(middle, nx, ny)) continue;
      const margin = Math.min(...through.map(([x, y]) => Math.hypot(x - middle[0], y - middle[1])));
      expect(margin, `${middle[0]}, ${middle[1]}`).toBeLessThanOrEqual(0.6);
    }
  },
  60_000,
);

it.each(["london", "london-westminster", "london-covent-garden"] as const)(
  "%s keeps the wall top level with the land",
  (id) => {
    const {
      city,
      surface,
      world,
      geometry: { parapetRuns },
    } = riverCity(id);
    const waterfront = world.waterfront!;
    const spans = bridgeSpans(
      city.roads.filter((r) => r.bridge),
      surface.terrainHeight,
    );
    const bank = { height: 0, gx: 0, gy: 0 };
    const grade = (x: number, y: number): number =>
      waterfront.sample(x, y, bank) ? bank.height : surface.surfaceHeight(x, y);
    const open = openShore(waterfront.edges, spans, grade).filter((edge) => edge.open);
    const nearOpen = ([x, y]: Vec2): boolean =>
      open.some(({ a, b }) => distanceToSegment(x, y, a, b) <= 8.5);
    const sunk = parapetRuns.flatMap(({ a, b, nx, ny, topA, topB }) =>
      (
        [
          [a, topA],
          [b, topB],
        ] as const
      ).filter(
        ([[x, y], top]) =>
          top - SHORE_PARAPET < grade(x + nx * 1.5, y + ny * 1.5) - 3 && !nearOpen([x, y]),
      ),
    );
    expect(sunk.map(([[x, y]]) => `${x.toFixed(1)}, ${y.toFixed(1)}`)).toEqual([]);
  },
  60_000,
);
