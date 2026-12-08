import { Group, InstancedMesh, LineSegments, Matrix4, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import type { CityData, CollisionWorld, Road, Vec2 } from "@taxiworld/shared";
import type { Mover } from "../crowdMood.ts";
import { DrawnGround, RoadSink } from "../roadSink.ts";
import { Fauna, type LeashOwner } from "./fauna.ts";

vi.mock("../assets.ts", () => ({ loadModel: () => Promise.resolve(new Group()) }));

const SLOPE = 1;
const LEAD_MAX = 2.5;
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

const owner = (x: number, y: number, overrides: Partial<LeashOwner> = {}): LeashOwner => ({
  id: Math.round(x * 100 + y),
  phase: 0,
  x,
  y,
  yaw: 0,
  mood: "idle",
  ...overrides,
});

const STROLLERS = [owner(-20, 6), owner(-5, -6), owner(12, 6), owner(30, -6)];

async function animals(
  world: CollisionWorld = hillside,
  owners: { leashOwners: readonly LeashOwner[] } = { leashOwners: STROLLERS },
): Promise<Fauna> {
  const fauna = new Fauna({
    city,
    world,
    ground: new DrawnGround(world, new RoadSink()),
    owners,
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

function leads(fauna: Fauna): [Vector3, Vector3][] {
  const lines = fauna.root.children.find((child) => child instanceof LineSegments)!;
  const positions = lines.geometry.getAttribute("position");
  const count = lines.visible ? lines.geometry.drawRange.count : 0;
  return Array.from({ length: count / 2 }, (_, i): [Vector3, Vector3] => [
    new Vector3().fromBufferAttribute(positions, i * 2),
    new Vector3().fromBufferAttribute(positions, i * 2 + 1),
  ]);
}

describe("Fauna leash dogs", () => {
  const flat = {
    ...hillside,
    groundHeight: () => 0,
    groundAt: () => ({ height: 0, gx: 0, gy: 0, onDeck: false }),
  } as unknown as CollisionWorld;

  it("walks one dog per drawn owner", async () => {
    const fauna = await animals(flat);
    fauna.update(1, cab, new Vector3(), [cab]);
    expect(placed(fauna, "dog").filter((at) => Math.abs(at.z) < 9)).toHaveLength(4);
    expect(leads(fauna)).toHaveLength(4);
  });

  it("holds every lead in the owner's hand", async () => {
    const fauna = await animals(flat);
    fauna.update(1, cab, new Vector3(), [cab]);
    for (const [hand] of leads(fauna)) {
      const nearest = Math.min(...STROLLERS.map((o) => Math.hypot(hand.x - o.x, -hand.z - o.y)));
      expect(nearest).toBeLessThan(0.6);
    }
  });

  describe("without a drawn owner", () => {
    it("draws no dog and no lead", async () => {
      const fauna = await animals(flat, { leashOwners: [] });
      fauna.update(1, cab, new Vector3(), [cab]);
      expect(placed(fauna, "dog").filter((at) => Math.abs(at.z) < 9)).toEqual([]);
      expect(leads(fauna)).toEqual([]);
    });
  });

  describe("when the owner is hidden", () => {
    it("takes the dog away with them", async () => {
      const shown = { leashOwners: [owner(4, 6)] };
      const fauna = await animals(flat, shown);
      fauna.update(1, cab, new Vector3(), [cab]);
      shown.leashOwners = [];
      fauna.update(2, cab, new Vector3(), [cab]);
      expect(placed(fauna, "dog").filter((at) => Math.abs(at.z) < 9)).toEqual([]);
      expect(leads(fauna)).toEqual([]);
    });
  });

  describe("with the owner past the fauna radius", () => {
    it("draws no dog", async () => {
      const fauna = await animals(flat, { leashOwners: [owner(150, 6)] });
      fauna.update(1, cab, new Vector3(), [cab]);
      expect(leads(fauna)).toEqual([]);
    });
  });

  describe("when the owner dodges away", () => {
    const shoving = {
      ...flat,
      keepOutside: (x: number, y: number, _radius: number, out: { x: number; y: number }) => {
        out.x = x;
        out.y = y + 6;
        return out;
      },
    } as unknown as CollisionWorld;

    it("keeps the lead under its length", async () => {
      const dodger = owner(3, 6, { mood: "scatter" });
      const fauna = await animals(shoving, { leashOwners: [dodger] });
      for (let time = 0; time < 3; time += 0.1) {
        dodger.x = 3 + time * 4;
        dodger.yaw = time;
        fauna.update(time, cab, new Vector3(), [cab]);
        const [lead] = leads(fauna);
        expect(lead).toBeDefined();
        expect(lead![0].distanceTo(lead![1])).toBeLessThanOrEqual(LEAD_MAX);
      }
    });
  });
});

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
