import { Group, InstancedMesh, Matrix4, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import type { CityData, CollisionWorld, Road, Vec2 } from "@taxiworld/shared";
import { CrowdSpots } from "../crowd.ts";
import type { Mover } from "../crowdMood.ts";
import { DrawnGround, RoadSink } from "../roadSink.ts";
import { Fauna } from "./fauna.ts";

vi.mock("../assets.ts", () => ({ loadModel: () => Promise.resolve(new Group()) }));

const SLOPE = 1;
const ground = (x: number, y: number) => SLOPE * (x + y);

const hillside = {
  isBlocked: () => false,
  isInWater: () => false,
  insideBuilding: () => false,
  keepOutside: (x: number, y: number, _radius: number, out: { x: number; y: number }) => {
    out.x = x;
    out.y = y;
    return out;
  },
  groundHeight: ground,
  groundAt: (x: number, y: number) => ({
    height: ground(x, y),
    gx: SLOPE,
    gy: SLOPE,
    onDeck: false,
  }),
} as unknown as CollisionWorld;

const STREET: Road = {
  kind: "major",
  width: 10,
  bridge: false,
  points: [
    [-100, 0],
    [100, 0],
  ],
};

const PARK: CityData["areas"][number] = {
  kind: "park",
  polygon: [
    [-60, 20],
    [60, 20],
    [60, 80],
    [-60, 80],
  ],
};

const TREES: Vec2[] = Array.from({ length: 40 }, (_, k): Vec2 => [
  -50 + (k % 10) * 11,
  30 + Math.floor(k / 10) * 12,
]);

const city = { roads: [STREET], areas: [PARK], landmarks: [] } as unknown as CityData;
const cab: Mover = { x: 0, y: 0, vx: 0, vy: 0, heading: 0 };

async function animals(world: CollisionWorld = hillside): Promise<Fauna> {
  const crowd = new CrowdSpots([STREET], {
    isFree: () => true,
    isObstructed: () => false,
    heightAt: () => 0,
  });
  const fauna = new Fauna({
    city,
    world,
    ground: new DrawnGround(world, new RoadSink()),
    crowd,
    waterLevel: () => 0,
    trees: TREES,
    quality: "desktop",
  });
  await Promise.resolve();
  return fauna;
}

function placed(fauna: Fauna, species: string): Vector3[] {
  const mesh = fauna.root.getObjectByName(species) as InstancedMesh;
  const matrix = new Matrix4();
  return Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, matrix);
    return new Vector3().setFromMatrixPosition(matrix);
  });
}

describe("Fauna on a hillside", () => {
  it("stands dogs on the ground under them", async () => {
    const fauna = await animals();
    let dogs = 0;
    for (let time = 0; time < 20; time += 0.5) {
      fauna.update(time, cab, new Vector3(), [cab]);
      for (const at of placed(fauna, "dog")) {
        dogs += 1;
        expect(Math.abs(at.y - ground(at.x, -at.z))).toBeLessThan(0.2);
      }
    }
    expect(dogs).toBeGreaterThan(0);
  });

  it("climbs squirrels only up the trees", async () => {
    const fauna = await animals();
    let climbing = 0;
    for (let time = 0; time < 30; time += 0.25) {
      fauna.update(time, cab, new Vector3(), [cab]);
      for (const at of placed(fauna, "squirrel")) {
        const x = at.x;
        const y = -at.z;
        const lift = at.y - ground(x, y);
        if (lift < 0.2) continue;
        climbing += 1;
        const trunk = Math.min(...TREES.map(([tx, ty]) => Math.hypot(tx - x, ty - y)));
        expect(trunk).toBeLessThan(0.6);
      }
    }
    expect(climbing).toBeGreaterThan(0);
  });
});

describe("Fauna beside a terrace", () => {
  const FACE = 7;
  const terrace = {
    ...hillside,
    insideBuilding: (_x: number, y: number) => Math.abs(y) > FACE,
    groundHeight: () => 0,
    groundAt: () => ({ height: 0, gx: 0, gy: 0, onDeck: false }),
  } as unknown as CollisionWorld;

  it("keeps cats and foxes out of the building", async () => {
    const fauna = await animals(terrace);
    let seen = 0;
    for (let time = 0; time < 10; time += 0.5) {
      fauna.update(time, cab, new Vector3(), [cab]);
      for (const species of ["cat", "fox"]) {
        for (const at of placed(fauna, species)) {
          seen += 1;
          expect(Math.abs(at.z)).toBeLessThanOrEqual(FACE);
        }
      }
    }
    expect(placed(fauna, "cat").length).toBeGreaterThan(0);
    expect(seen).toBeGreaterThan(0);
  });
});
