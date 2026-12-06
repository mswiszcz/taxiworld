import { expect, it } from "vitest";
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import {
  CARS,
  CollisionWorld,
  createCarState,
  IDLE_INPUT,
  stepCar,
  throughRiver,
} from "@taxiworld/shared";
import { loadScene } from "./buildings/checkCity.ts";
import { buildCityGeometry, WATER_LIFT } from "./cityGeometry.ts";
import { pointInsideRing } from "./river.ts";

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
    const { city, surface } = loadScene(id);
    const world = new CollisionWorld(city);
    const river = throughRiver(city.areas, city.bounds)!;
    const { banks, bankPaving, roads } = buildCityGeometry(city, {
      ...surface,
      waterfront: world.waterfront,
    });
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

    const wall = banks!.getAttribute("position");
    for (let i = 0; i < wall.count; i += 3) {
      const x = wall.getX(i);
      const y = -wall.getZ(i);
      const ground = { height: 0, gx: 0, gy: 0 };
      if (!world.waterfront?.sample(x, y, ground)) continue;
      const level = surface.waterLevel(river.polygon) + WATER_LIFT;
      expect(wall.getY(i)).toBeLessThan(level);
      expect(wall.getY(i + 1), `${x}, ${y}`).toBeCloseTo(
        Math.max(level + 0.2, ground.height + 0.045),
        2,
      );
    }
    banks!.dispose();
    bankPaving!.dispose();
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
