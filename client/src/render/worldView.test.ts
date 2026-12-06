import { InstancedMesh, Matrix4, MeshBasicMaterial, Vector3 } from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { CollisionWorld, type CityData, type CustomerView, type Road } from "@taxiworld/shared";
import { DEFAULT_LOOK } from "../game/cabLook.ts";
import type { Pose } from "../net/interpolation.ts";
import { LEAP_MAX, LEAP_MIN, LEAP_SECONDS } from "./crowdMood.ts";
import { kerbside } from "./kerbside.ts";
import { WorldView, type CabPose, type WorldViewFrame } from "./worldView.ts";

const ROADS: Road[] = [
  {
    kind: "major",
    width: 10,
    bridge: false,
    points: [
      [-100, 0],
      [100, 0],
    ],
  },
];

const CITY: CityData = {
  id: "test",
  name: "Test",
  attribution: "",
  origin: { lat: 0, lon: 0 },
  bounds: { minX: -300, minY: -300, maxX: 300, maxY: 300 },
  roads: ROADS,
  buildings: [],
  areas: [],
  landmarks: [],
  spawnPoints: [],
  terrain: { cellSize: 1, cols: 1, rows: 1, minX: 0, minY: 0, waterLevel: -1, heights: "AAA=" },
  props: [],
  perimeter: [],
  adSlots: [],
};

function fakeContext(): CanvasRenderingContext2D {
  const context: unknown = new Proxy(
    {},
    {
      get: () => () => context,
      set: () => true,
    },
  );
  return context as CanvasRenderingContext2D;
}

beforeAll(() => {
  vi.stubGlobal("document", {
    createElement: () => ({ width: 0, height: 0, getContext: fakeContext }),
  });
});

afterAll(() => {
  vi.unstubAllGlobals();
});

function customer(id: number): CustomerView {
  return { id, x: 10 * id, y: 0, color: "green", destination: 0, passenger: "regular", stops: 1 };
}

function frame(overrides: Partial<WorldViewFrame>): WorldViewFrame {
  return {
    time: 1,
    dt: 0.016,
    own: undefined,
    remotes: [],
    traffic: new Map(),
    customers: [],
    stampCustomers: new Set(),
    carrying: false,
    hiddenCustomers: new Set(),
    jumpers: [],
    parcels: [],
    slicks: [],
    pigeons: [],
    ...overrides,
  };
}

function view(): WorldView {
  return new WorldView(new CollisionWorld(CITY), ROADS, 0, 10, []);
}

const cab: CabPose = {
  net: 1,
  x: 0,
  y: 0,
  z: 0,
  heading: 0,
  vx: 0,
  vy: 0,
  tier: "plain",
  effects: [],
  car: "cabbie",
  driver: "ruby",
  look: DEFAULT_LOOK,
};

describe("WorldView customers", () => {
  describe("without a fare", () => {
    it("rings and flags every waiting customer", () => {
      const world = view();
      world.update(frame({ customers: [customer(1), customer(2), customer(3)] }));
      expect(world.drawnCustomerCues).toEqual({ rings: 3, markers: 3 });
    });

    it("skips customers already boarding", () => {
      const world = view();
      world.update(frame({ customers: [customer(1), customer(2)], hiddenCustomers: new Set([2]) }));
      expect(world.drawnCustomerCues).toEqual({ rings: 1, markers: 1 });
    });
  });

  describe("with a fare", () => {
    it("hides every ring and flag", () => {
      const world = view();
      world.update(frame({ customers: [customer(1), customer(2), customer(3)], carrying: true }));
      expect(world.drawnCustomerCues).toEqual({ rings: 0, markers: 0 });
    });

    it("still draws the customers as people", () => {
      const world = view();
      world.update(frame({ customers: [customer(1), customer(2)], carrying: true }));
      expect(world.drawnPeople).toBeGreaterThanOrEqual(2);
    });
  });
});

describe("WorldView passenger emblems", () => {
  const thrill: CustomerView = { ...customer(1), passenger: "thrill" };

  it("shows one emblem for a waiting non-regular customer only", () => {
    const world = view();
    world.update(frame({ customers: [thrill, customer(2)] }));
    expect(world.drawnEmblems).toEqual({ thrill: 1 });
  });

  it("shows no emblem while carrying a fare", () => {
    const world = view();
    world.update(frame({ customers: [thrill, customer(2)], carrying: true }));
    expect(world.drawnEmblems).toEqual({});
  });

  it("shows no emblem for a customer already boarding", () => {
    const world = view();
    world.update(frame({ customers: [thrill], hiddenCustomers: new Set([1]) }));
    expect(world.drawnEmblems).toEqual({});
  });

  it("shows a stamp badge when stamp is due", () => {
    const world = view();
    world.update(frame({ customers: [customer(1)], stampCustomers: new Set([1]) }));
    expect(world.drawnEmblems).toEqual({ stamp: 1 });
  });

  it("shows no stamp badge when not in set", () => {
    const world = view();
    world.update(frame({ customers: [customer(1)], stampCustomers: new Set([2]) }));
    expect(world.drawnEmblems).toEqual({});
  });

  it("shows both emblem and stamp badge", () => {
    const world = view();
    world.update(frame({ customers: [thrill], stampCustomers: new Set([1]) }));
    expect(world.drawnEmblems).toEqual({ thrill: 1, stamp: 1 });
  });

  it("shows a VIP emblem over a rival VIP cab", () => {
    const world = view();
    world.update(frame({ own: cab, remotes: [{ ...cab, net: 2, vip: true }] }));
    expect(world.drawnEmblems).toEqual({ vip: 1 });
  });

  it("shows no emblem over the own VIP cab", () => {
    const world = view();
    world.update(frame({ own: { ...cab, vip: true } }));
    expect(world.drawnEmblems).toEqual({});
  });
});

function firstRingAt(world: WorldView): Vector3 {
  let ring: InstancedMesh | undefined;
  world.root.traverse((object) => {
    const material = object instanceof InstancedMesh ? object.material : undefined;
    if (material instanceof MeshBasicMaterial && material.opacity === 0.75)
      ring = object as InstancedMesh;
  });
  const matrix = new Matrix4();
  ring!.getMatrixAt(0, matrix);
  return new Vector3().setFromMatrixPosition(matrix);
}

describe("WorldView customer ring", () => {
  it("stands at the kerbside point", () => {
    const world = view();
    const stop = customer(2);
    world.update(frame({ customers: [stop] }));
    const at = firstRingAt(world);
    const [x, y] = world.kerbPoint(stop);
    expect(at.x).toBeCloseTo(x);
    expect(at.z).toBeCloseTo(-y);
  });

  describe("when the customer leaps out of a car's path", () => {
    const DT = 1 / 60;

    function trafficAt(x: number, y: number): Map<number, Pose> {
      return new Map([[7, { x, y, z: 0, heading: 0 }]]);
    }

    it("moves the ring off the kerb with the customer", () => {
      const world = view();
      const stop = customer(2);
      const [kx, ky] = world.kerbPoint(stop);
      world.update(frame({ time: 1, dt: DT, customers: [stop], traffic: trafficAt(kx - 14, ky) }));
      world.update(
        frame({
          time: 1 + DT,
          dt: DT,
          customers: [stop],
          traffic: trafficAt(kx - 14 + 20 * DT, ky),
        }),
      );
      world.update(frame({ time: 1 + DT + LEAP_SECONDS + 0.1, dt: DT, customers: [stop] }));
      const at = firstRingAt(world);
      const off = Math.hypot(at.x - kx, -at.z - ky);
      expect(off).toBeGreaterThanOrEqual(LEAP_MIN);
      expect(off).toBeLessThanOrEqual(LEAP_MAX);
    });
  });
});

describe("WorldView.kerbPoint", () => {
  it("is the kerbside point of the stop", () => {
    const world = view();
    const stop = customer(2);
    const expected = kerbside([stop.x, stop.y], ROADS, () => true, stop.id);
    const [x, y] = world.kerbPoint(stop);
    expect(x).toBeCloseTo(expected[0]);
    expect(y).toBeCloseTo(expected[1]);
    expect(Math.abs(y)).toBeGreaterThan(5);
  });

  it("stays the same between calls", () => {
    const world = view();
    expect(world.kerbPoint(customer(2))).toBe(world.kerbPoint(customer(2)));
  });
});

describe("WorldView traffic", () => {
  function drawnTraffic(pose: Pose): Vector3 {
    const world = view();
    const counts = new Map<InstancedMesh, number>();
    world.update(frame({ own: cab }));
    world.root.traverse((object) => {
      if (object instanceof InstancedMesh) counts.set(object, object.count);
    });
    world.update(frame({ own: cab, traffic: new Map([[7, pose]]) }));
    const drawn = [...counts].find(([mesh, before]) => mesh.castShadow && mesh.count > before)?.[0];
    const matrix = new Matrix4();
    drawn!.getMatrixAt(0, matrix);
    return new Vector3().setFromMatrixPosition(matrix);
  }

  describe("when a car overlaps the own cab", () => {
    it("draws it outside the cab", () => {
      const at = drawnTraffic({ x: 1, y: 0.5, z: 0, heading: 0 });
      const clear = Math.abs(at.x) >= 2.2 || Math.abs(at.z) >= 1.05;
      expect(clear).toBe(true);
      expect(-at.z / at.x).toBeCloseTo(0.5);
    });
  });

  describe("when a car is knocked into the air", () => {
    it("draws it where the server put it", () => {
      const at = drawnTraffic({ x: 1, y: 0.5, z: 2, heading: 0 });
      expect([at.x, -at.z]).toEqual([1, 0.5]);
    });
  });

  describe("when a car is pushed aside", () => {
    it("moves its threat out of the cab", () => {
      const world = view();
      world.update(
        frame({ own: cab, traffic: new Map([[7, { x: 1, y: 0.5, z: 0, heading: 0 }]]) }),
      );
      const threat = world.carThreats.at(-1)!;
      expect(Math.abs(threat.x) >= 2.2 || Math.abs(threat.y) >= 1.05).toBe(true);
    });
  });
});

describe("WorldView customers inside a building", () => {
  it("draws a customer standing in a footprint outside it", () => {
    const stop = customer(2);
    const [kx, ky] = view().kerbPoint(stop);
    const collision = new CollisionWorld({
      ...CITY,
      buildings: [
        {
          height: 20,
          base: 0,
          footprint: [
            [kx - 30, ky - 30],
            [kx + 30, ky - 30],
            [kx + 30, ky + 30],
            [kx - 30, ky + 30],
          ],
        },
      ],
    });
    const world = new WorldView(collision, ROADS, 0, 10, []);
    world.update(frame({ customers: [stop] }));
    const at = firstRingAt(world);
    expect(collision.insideBuilding(at.x, -at.z)).toBe(false);
  });
});
