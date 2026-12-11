import {
  BoxGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Texture,
  Vector3,
} from "three";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CollisionWorld,
  SMASHABLE_RADIUS,
  defaultPersona,
  encodePersona,
  type CityData,
  type CustomerView,
  type Persona,
  type Road,
  type SmashableProp,
} from "@taxiworld/shared";
import { DEFAULT_LOOK } from "../game/cabLook.ts";
import type { Pose } from "../net/interpolation.ts";
import { FIGURE_SCALE, PEOPLE_LIMIT } from "./crowd.ts";
import { LEAP_MAX, LEAP_MIN, LEAP_SECONDS } from "./crowdMood.ts";
import { kerbside } from "./kerbside.ts";
import { crowdMaterial } from "./models/crowdMaterial.ts";
import { CROWD_BODY, isModelLoaded, loadModelFile, modelNode } from "./models/library.ts";
import { trafficLook } from "./models/traffic.ts";
import { carModel } from "./models/testModels.ts";
import { FIXTURE_WHEELS, fixtureTrafficNode } from "./models/testTraffic.ts";
import { FIXTURE_ATLAS, fixtureKit } from "./persona/testKit.ts";
import { PROP_BODIES, PropGrid } from "./propHits.ts";
import type { ScatterItem } from "./scatter.ts";
import { ParkCrowd } from "./parkCrowd.ts";
import type { CrowdQuality } from "./quality.ts";
import { DrawnGround, RoadSink } from "./roadSink.ts";
import { WorldView, crowdFocusPoint, type CabPose, type WorldViewFrame } from "./worldView.ts";

vi.mock(import("./models/library.ts"), async (original) => ({
  ...(await original()),
  modelNode: vi.fn(),
  isModelLoaded: vi.fn(() => false),
  loadModelFile: vi.fn(() => Promise.resolve()),
}));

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
  return { id, x: 10 * id, y: 0, destination: 0, passenger: "regular", stops: 1 };
}

function frame(overrides: Partial<WorldViewFrame>): WorldViewFrame {
  return {
    time: 1,
    dt: 0.016,
    own: undefined,
    remotes: [],
    traffic: new Map(),
    customers: [],
    carrying: false,
    hiddenCustomers: new Set(),
    jumpers: [],
    parcels: [],
    ...overrides,
  };
}

const NO_STREET_PROPS = new PropGrid(
  [],
  () => 0,
  () => 1,
);

function view(
  city: CityData = CITY,
  streetProps = NO_STREET_PROPS,
  streetItems: readonly ScatterItem[] = [],
  leashRate = 0,
  propBroken: (index: number) => boolean = () => false,
  crowdQuality?: CrowdQuality,
): WorldView {
  const collision = new CollisionWorld(city);
  return new WorldView(
    collision,
    new DrawnGround(collision, new RoadSink()),
    ROADS,
    leashRate,
    10,
    40,
    new Texture(),
    new Texture(),
    fixtureKit(),
    [],
    streetProps,
    city.areas,
    streetItems,
    propBroken,
    crowdQuality,
  );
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
  persona: encodePersona(defaultPersona("male")),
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

function isCrowdPerson(object: unknown): object is InstancedMesh {
  return (
    object instanceof InstancedMesh &&
    object.material === crowdMaterial &&
    (object.name === CROWD_BODY || object.name === "passenger")
  );
}

function figureScales(world: WorldView): Vector3[] {
  const scales: Vector3[] = [];
  const matrix = new Matrix4();
  world.root.traverse((object) => {
    if (!isCrowdPerson(object)) return;
    for (let i = 0; i < object.count; i++) {
      object.getMatrixAt(i, matrix);
      scales.push(new Vector3().setFromMatrixScale(matrix));
    }
  });
  return scales;
}

describe("WorldView figure size", () => {
  describe("with waiting customers and a jumper", () => {
    it("draws every figure at the crowd scale", () => {
      const world = view();
      world.update(
        frame({
          customers: [customer(1)],
          jumpers: [
            { id: 5, x: 3, y: 8, lift: 1, yaw: 0, mood: "leap", tint: "#ffffff", progress: 0.5 },
          ],
        }),
      );
      const scales = figureScales(world);
      expect(scales).toHaveLength(2);
      for (const scale of scales) {
        expect(scale.toArray()).toEqual([
          expect.closeTo(FIGURE_SCALE),
          expect.closeTo(FIGURE_SCALE),
          expect.closeTo(FIGURE_SCALE),
        ]);
      }
    });
  });
});

function farContactShades(world: WorldView, nearDistance: number): number[] {
  const shades: number[] = [];
  const matrix = new Matrix4();
  const at = new Vector3();
  world.root.traverse((object) => {
    if (!(object instanceof InstancedMesh) || Array.isArray(object.material)) return;
    const material = object.material as MeshBasicMaterial;
    if (
      typeof material.customProgramCacheKey !== "function" ||
      material.customProgramCacheKey() !== "contact-shadow"
    )
      return;
    for (let i = 0; i < object.count; i++) {
      object.getMatrixAt(i, matrix);
      at.setFromMatrixPosition(matrix);
      const distance = Math.hypot(at.x, -at.z);
      if (distance > nearDistance && distance <= 40)
        shades.push(object.getColorAt(i, new Color()).r);
    }
  });
  return shades;
}

describe("WorldView crowd contact shadows", () => {
  describe("when the crowd casts no shadow", () => {
    it("grounds far pedestrians on low profiles", () => {
      const world = view(CITY, NO_STREET_PROPS, [], 0, () => false, {
        limit: 40,
        nearDistance: 20,
        castShadow: false,
      });
      world.update(frame({ own: cab }));
      const shades = farContactShades(world, 20);
      expect(shades.length).toBeGreaterThan(0);
      expect(shades.some((shade) => shade > 1)).toBe(true);
    });

    it("grounds far pedestrians on phone profiles", () => {
      const world = view(CITY, NO_STREET_PROPS, [], 0, () => false, {
        limit: 75,
        nearDistance: 30,
        castShadow: false,
      });
      world.update(frame({ own: cab }));
      expect(farContactShades(world, 30).length).toBeGreaterThan(0);
    });
  });

  describe("when the crowd casts shadows", () => {
    it("skips far pedestrians", () => {
      const world = view(CITY, NO_STREET_PROPS, [], 0, () => false, {
        limit: 40,
        nearDistance: 20,
        castShadow: true,
      });
      world.update(frame({ own: cab }));
      expect(farContactShades(world, 20)).toEqual([]);
    });
  });
});

describe("WorldView passenger emblems", () => {
  const drifter: CustomerView = { ...customer(1), passenger: "drifter" };

  it("shows one emblem for a waiting non-regular customer only", () => {
    const world = view();
    world.update(frame({ customers: [drifter, customer(2)] }));
    expect(world.drawnEmblems).toEqual({ drifter: 1 });
    expect(world.drawnCustomerCues).toEqual({ rings: 2, markers: 1 });
  });

  it("replaces the generic pin with the type emblem for non-regular customers", () => {
    const world = view();
    world.update(frame({ customers: [drifter] }));
    expect(world.drawnEmblems).toEqual({ drifter: 1 });
    expect(world.drawnCustomerCues).toEqual({ rings: 1, markers: 0 });

    world.update(frame({ customers: [customer(2)] }));
    expect(world.drawnEmblems).toEqual({});
    expect(world.drawnCustomerCues).toEqual({ rings: 1, markers: 1 });
  });

  it("shows no emblem while carrying a fare", () => {
    const world = view();
    world.update(frame({ customers: [drifter, customer(2)], carrying: true }));
    expect(world.drawnEmblems).toEqual({});
  });

  it("shows no emblem for a customer already boarding", () => {
    const world = view();
    world.update(frame({ customers: [drifter], hiddenCustomers: new Set([1]) }));
    expect(world.drawnEmblems).toEqual({});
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

function figureFeet(world: WorldView, x: number, y: number, reach: number): number[] {
  const feet: number[] = [];
  const matrix = new Matrix4();
  const at = new Vector3();
  world.root.traverse((object) => {
    if (!isCrowdPerson(object)) return;
    for (let i = 0; i < object.count; i++) {
      object.getMatrixAt(i, matrix);
      at.setFromMatrixPosition(matrix);
      if (Math.hypot(at.x - x, -at.z - y) < reach) feet.push(at.y);
    }
  });
  return feet;
}

function bodiesAt(world: WorldView): Vector3[] {
  const bodies: Vector3[] = [];
  const matrix = new Matrix4();
  world.root.traverse((object) => {
    if (!isCrowdPerson(object)) return;
    for (let i = 0; i < object.count; i++) {
      object.getMatrixAt(i, matrix);
      const at = new Vector3().setFromMatrixPosition(matrix);
      if (at.y < 0.3) bodies.push(at);
    }
  });
  return bodies;
}

describe("WorldView street obstacles", () => {
  const LANES = [6.6, 7.6, 8.6, 9.6, -6.6, -7.6, -8.6, -9.6];
  const benches: ScatterItem[] = [];
  const bins: SmashableProp[] = [];
  for (let x = -90; x <= 90; x += 9) {
    const y = LANES[((x + 90) / 9) % LANES.length]!;
    if (((x + 90) / 9) % 2 === 0) benches.push({ kind: "bench", position: [x, y], heading: 0 });
    else bins.push({ kind: "bin", position: [x, y], heading: 0 });
  }
  const city: CityData = { ...CITY, props: bins };
  const grid = new PropGrid(
    benches,
    () => 0,
    () => 1,
  );
  const solids = [
    ...benches.map(({ position }) => ({ position, radius: PROP_BODIES.bench.hitRadius })),
    ...bins.map(({ position }) => ({ position, radius: SMASHABLE_RADIUS.bin })),
  ];

  function depth(at: Vector3): number {
    return Math.max(
      ...solids.map(
        ({ position, radius }) => radius - Math.hypot(at.x - position[0], -at.z - position[1]),
      ),
    );
  }

  describe("with a crowd walking for a minute", () => {
    it("keeps everyone out of every prop", () => {
      const world = view(city, grid);
      let seen = 0;
      let deepest = -Infinity;
      for (let step = 0; step < 600; step++) {
        world.update(frame({ time: step * 0.1, dt: 0.1, own: cab }));
        for (const body of bodiesAt(world)) {
          seen++;
          deepest = Math.max(deepest, depth(body));
        }
      }
      expect(seen).toBeGreaterThan(600);
      expect(deepest).toBeLessThanOrEqual(0);
    });
  });

  describe("with a prop on the kerb point", () => {
    it("stands the customer on the other kerb", () => {
      const stop = customer(2);
      const [kx, ky] = view().kerbPoint(stop);
      const blocked = new PropGrid(
        [{ kind: "bench", position: [kx, ky], heading: 0 }],
        () => 0,
        () => 1,
      );
      const [x, y] = view(CITY, blocked).kerbPoint(stop);
      expect([x, y]).toEqual([expect.closeTo(kx), expect.closeTo(-ky)]);
    });
  });

  describe("with props where a leap would land", () => {
    const DT = 1 / 60;

    it("lands the customer short of them", () => {
      const stop = customer(2);
      const [kx, ky] = view().kerbPoint(stop);
      const landings: SmashableProp[] = [3.4, -3.4].map((dy) => ({
        kind: "bin",
        position: [kx, ky + dy],
        heading: 0,
      }));
      const world = view({ ...CITY, props: landings });
      const traffic = (x: number) => new Map<number, Pose>([[7, { x, y: ky, z: 0, heading: 0 }]]);
      world.update(frame({ time: 1, dt: DT, customers: [stop], traffic: traffic(kx - 14) }));
      world.update(
        frame({ time: 1 + DT, dt: DT, customers: [stop], traffic: traffic(kx - 14 + 20 * DT) }),
      );
      world.update(frame({ time: 1 + DT + LEAP_SECONDS + 0.1, dt: DT, customers: [stop] }));
      const at = firstRingAt(world);
      const off = Math.hypot(at.x - kx, -at.z - ky);
      expect(off).toBeGreaterThanOrEqual(1);
      expect(off).toBeLessThan(3.4 - SMASHABLE_RADIUS.bin);
    });
  });
});

describe("WorldView traffic atlas", () => {
  beforeEach(() => {
    vi.mocked(modelNode).mockImplementation(fixtureTrafficNode);
  });

  afterEach(() => {
    vi.mocked(modelNode).mockReset();
  });

  const vehicleAtlas = new Texture();
  const packAtlas = new Texture();

  function world(): WorldView {
    const collision = new CollisionWorld(CITY);
    return new WorldView(
      collision,
      new DrawnGround(collision, new RoadSink()),
      ROADS,
      0,
      10,
      40,
      vehicleAtlas,
      packAtlas,
      fixtureKit(),
      [],
      NO_STREET_PROPS,
      [],
      [],
    );
  }

  function drawnAtlas(id: number): Texture | null {
    const view = world();
    view.update(frame({ traffic: new Map([[id, { x: 1, y: 0.5, z: 0, heading: 0 }]]) }));
    const drawn: InstancedMesh[] = [];
    view.root.traverse((object) => {
      if (object instanceof InstancedMesh && object.visible && object.castShadow)
        drawn.push(object);
    });
    const maps = drawn.filter((mesh) => mesh.count > 0).map((mesh) => mesh.material);
    return (maps[0] as MeshStandardMaterial | undefined)?.map ?? null;
  }

  describe("with a pack car", () => {
    it("draws it on the pack atlas", () => {
      expect(trafficLook(0).variant).toBe("sedan");
      expect(drawnAtlas(0)).toBe(packAtlas);
    });
  });

  describe("with a black cab", () => {
    it("draws it on the vehicle atlas", () => {
      expect(trafficLook(2).variant).toBe("blackcab");
      expect(drawnAtlas(2)).toBe(vehicleAtlas);
    });
  });
});

describe("WorldView traffic wheels", () => {
  const RANGE = 40;
  const EYE = new Vector3(0, 3, 0);
  const LENS = { fov: 65, height: 900 };
  const CARS = [0, 1, 2, 3, 4, 12, 14];

  beforeEach(() => {
    vi.mocked(modelNode).mockImplementation(fixtureTrafficNode);
  });

  afterEach(() => {
    vi.mocked(modelNode).mockReset();
  });

  function trafficAt(distance: number, ids = CARS): Map<number, Pose> {
    return new Map(ids.map((id) => [id, { x: distance, y: id, z: 0, heading: 0 }]));
  }

  function wheelMeshes(world: WorldView): InstancedMesh[] {
    const meshes: InstancedMesh[] = [];
    world.root.traverse((object) => {
      if (object instanceof InstancedMesh && object.name === "trafficWheels") meshes.push(object);
    });
    return meshes;
  }

  function hidden(world: WorldView): number {
    let count = 0;
    world.root.traverse((object) => {
      if (!(object instanceof InstancedMesh) || !object.visible) return;
      const flags = object.geometry.getAttribute("brake");
      for (let i = 0; i < object.count && flags; i++) if (flags.getX(i) >= 2) count++;
    });
    return count;
  }

  describe("with near cars of every variant", () => {
    it("draws wheels in one mesh per file", () => {
      const world = view();
      world.update(frame({ eye: EYE, lens: LENS, traffic: trafficAt(5) }));
      const counts = wheelMeshes(world).map((mesh) => mesh.count);
      const ours = CARS.filter((id) => ["blackcab", "bus"].includes(trafficLook(id).variant));
      expect(counts.sort((a, b) => a - b)).toEqual([
        ours.length * 4,
        (CARS.length - ours.length) * 4,
      ]);
      expect(hidden(world)).toBe(CARS.length);
    });
  });

  describe("when a car is knocked into the air", () => {
    it("hangs its wheels on the body", () => {
      const world = view();
      world.update(
        frame({ eye: EYE, lens: LENS, traffic: new Map([[0, { x: 6, y: 2, z: 2, heading: 1 }]]) }),
      );
      const body = new Matrix4();
      const wheel = new Matrix4();
      world.root.children
        .find(
          (child): child is InstancedMesh =>
            child instanceof InstancedMesh && child.visible && child.castShadow,
        )!
        .getMatrixAt(0, body);
      wheelMeshes(world)
        .find((mesh) => mesh.count > 0)!
        .getMatrixAt(0, wheel);
      const { front, radius, halfTrack } = FIXTURE_WHEELS;
      const expected = new Vector3(front, radius, -halfTrack).applyMatrix4(body);
      expect(new Vector3().setFromMatrixPosition(wheel).distanceTo(expected)).toBeCloseTo(0);
    });
  });

  describe("when cars are past the range", () => {
    it("keeps their baked wheels", () => {
      const world = view();
      world.update(frame({ eye: EYE, lens: LENS, traffic: trafficAt(RANGE + 30) }));
      expect(wheelMeshes(world).map((mesh) => mesh.visible)).toEqual([false, false]);
      expect(hidden(world)).toBe(0);
    });
  });

  describe("without an eye", () => {
    it("keeps baked wheels", () => {
      const world = view();
      world.update(frame({ traffic: trafficAt(5) }));
      expect(hidden(world)).toBe(0);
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
    const world = new WorldView(
      collision,
      new DrawnGround(collision, new RoadSink()),
      ROADS,
      0,
      10,
      40,
      new Texture(),
      new Texture(),
      fixtureKit(),
      [],
      NO_STREET_PROPS,
      [],
      [],
    );
    world.update(frame({ customers: [stop] }));
    const at = firstRingAt(world);
    expect(collision.insideBuilding(at.x, -at.z)).toBe(false);
  });
});

describe("WorldView rival drivers", () => {
  const EYE = new Vector3(0, 3, 8);
  const LENS = { fov: 65, height: 900 };
  const MALE = defaultPersona("male");

  function seatedCab(): Object3D {
    const model = new Group();
    const body = new Mesh(new BoxGeometry(4, 1, 1.9), new MeshStandardMaterial({ name: "paint" }));
    body.name = "body";
    const seat = new Object3D();
    seat.name = "driver_seat";
    seat.position.set(0.1, 1, 0.42);
    model.add(body, seat);
    return model;
  }

  function rival(net: number, persona: Persona = MALE): CabPose {
    return {
      net,
      x: net * 0.5,
      y: 0,
      z: 0,
      heading: 0,
      vx: 0,
      vy: 0,
      tier: "plain",
      effects: [],
      car: "cabbie",
      persona: encodePersona(persona),
      look: DEFAULT_LOOK,
    };
  }

  function draw(world: WorldView, remotes: CabPose[], eye = EYE): void {
    world.update(frame({ eye, lens: LENS, remotes }));
  }

  function drawn(world: WorldView): InstancedMesh[] {
    return world.root.children.filter(
      (child): child is InstancedMesh => child instanceof InstancedMesh && child.visible,
    );
  }

  function drivers(world: WorldView): InstancedMesh[] {
    return drawn(world).filter((mesh) => /^(body_base|hair)_/.test(mesh.geometry.name));
  }

  async function seated(remotes: CabPose[]): Promise<WorldView> {
    const world = view();
    draw(world, remotes);
    await vi.waitFor(() => {
      draw(world, remotes);
      expect(drivers(world)).toHaveLength(3);
    });
    return world;
  }

  function rivals(count: number): CabPose[] {
    return Array.from({ length: count }, (_, index) => rival(index + 1));
  }

  beforeEach(() => {
    vi.mocked(modelNode).mockImplementation((file) =>
      file === "cabbie" ? seatedCab() : undefined,
    );
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.mocked(modelNode).mockReset();
    vi.restoreAllMocks();
  });

  it("seats each rival's driver", async () => {
    const world = await seated(rivals(3));
    expect(drivers(world).map((mesh) => mesh.count)).toEqual([3, 3, 3]);
  });

  it("shares one batch across personas", async () => {
    const world = await seated([rival(1)]);
    const meshes = world.root.children.length;
    draw(world, [rival(1), rival(2, { ...defaultPersona("male"), skin: 6 })]);
    expect(world.root.children.length).toBe(meshes);
    expect(world.drawnCabs).toBe(2);
  });

  it("draws rival drivers on the character atlas, not the vehicle atlas", async () => {
    const world = await seated(rivals(1));
    const driverMeshes = drivers(world);
    expect(driverMeshes.length).toBeGreaterThan(0);
    for (const mesh of driverMeshes) {
      expect((mesh.material as MeshStandardMaterial).map).toBe(FIXTURE_ATLAS);
    }
  });

  it("draws 5 calls for 1 or 50 rivals", async () => {
    const world = await seated(rivals(1));
    expect(drawn(world)).toHaveLength(5);
    draw(world, rivals(50));
    expect(drawn(world)).toHaveLength(5);
    expect(drivers(world).map((mesh) => mesh.count)).toEqual([50, 50, 50]);
  });

  describe("when a rival is too small to see", () => {
    it("leaves its driver out", async () => {
      const world = await seated([rival(1)]);
      draw(world, [rival(1)], new Vector3(0, 3, 400));
      expect(drivers(world)).toEqual([]);
      expect(world.drawnCabs).toBe(1);
    });
  });

  describe("without a lens", () => {
    it("draws no drivers", () => {
      const world = view();
      world.update(frame({ eye: EYE, remotes: [rival(1)] }));
      expect(drivers(world)).toEqual([]);
    });
  });
});

describe("WorldView cheering", () => {
  const DT = 1 / 60;

  function cheered(cheering: boolean, hold = false): number[] {
    const world = view();
    const distances: number[] = [];
    world.onCheer = (_id, x, y, _z, distance) => {
      expect(distance).toBeCloseTo(Math.hypot(x - cab.x, y - cab.y), 6);
      distances.push(distance);
    };
    if (cheering) world.cheer(1);
    if (hold) world.holdCheer(true);
    for (let i = 0; i < 30; i++) world.update(frame({ time: 1 + i * DT, dt: DT, own: cab }));
    return distances;
  }

  describe("when the cab scores", () => {
    it("reports pedestrians in the cheer mood", () => {
      expect(cheered(true).length).toBeGreaterThan(0);
    });
  });

  describe("without a cheer", () => {
    it("reports nobody", () => {
      expect(cheered(false)).toEqual([]);
    });
  });

  describe("when the cheer is held for the shift end", () => {
    it("keeps every pedestrian cheering past the timed cheer", () => {
      const world = view();
      const ids: number[] = [];
      world.onCheer = (id) => ids.push(id);
      world.holdCheer(true);
      for (let i = 0; i < 240; i++) world.update(frame({ time: 1 + i * DT, dt: DT, own: cab }));
      expect(ids.length).toBeGreaterThan(0);
      world.holdCheer(false);
      const before = ids.length;
      for (let i = 240; i < 270; i++) world.update(frame({ time: 1 + i * DT, dt: DT, own: cab }));
      expect(ids.length).toBe(before);
    });
  });
});

describe("WorldView crowd beside buildings", () => {
  const block = (x0: number, y0: number, x1: number, y1: number) => ({
    height: 12,
    base: 0,
    footprint: [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ] as [number, number][],
  });

  describe("with a footway through an arcade", () => {
    const ARCADE = { x0: -30, x1: 30, y0: -20, y1: 20 };
    const city: CityData = {
      ...CITY,
      buildings: [block(ARCADE.x0, ARCADE.y0, ARCADE.x1, ARCADE.y1)],
    };

    it("puts no spot inside the building", () => {
      const spots = view(city).crowd.near(0, 0, 100, 10_000);
      const inside = spots.filter(
        ({ x, y }) => x > ARCADE.x0 && x < ARCADE.x1 && y > ARCADE.y0 && y < ARCADE.y1,
      );
      expect(spots.length).toBeGreaterThan(0);
      expect(inside).toEqual([]);
    });
  });

  describe("with a pavilion in a park", () => {
    const park: CityData["areas"][number] = {
      kind: "park",
      polygon: [
        [-80, 12],
        [80, 12],
        [80, 90],
        [-80, 90],
      ],
    };
    const city: CityData = { ...CITY, areas: [park], buildings: [block(-40, 20, 40, 80)] };

    it("puts no park person inside it", () => {
      const world = view(city);
      world.update(frame({ own: { ...cab, y: 50 } }));
      const bodies = figureFeet(world, 0, 50, 100).length;
      const inside = bodiesAt(world).filter(
        (body) => Math.abs(body.x) < 40 && -body.z > 20 && -body.z < 80,
      );
      expect(bodies).toBeGreaterThan(0);
      expect(inside).toEqual([]);
    });
  });

  describe("with a cab shoving people into a wall", () => {
    const FACE = 6.45;
    const city: CityData = { ...CITY, buildings: [block(-120, FACE, 120, 30)] };
    const CAB_Y = 5.5;

    it("hides them instead of snapping them back", () => {
      let under = 0;
      for (let x = -40; x <= 40; x += 2) {
        const world = view(city);
        world.update(frame({ own: { ...cab, x, y: CAB_Y } }));
        under += bodiesAt(world).filter(
          (body) => Math.abs(body.x - x) < 2.6 && Math.abs(-body.z - CAB_Y) < 1.4,
        ).length;
      }
      expect(under).toBe(0);
    });
  });
});

describe("WorldView dodging on a narrow pavement", () => {
  const FACADE = 7.8;
  const terrace = (sign: number) => ({
    height: 12,
    base: 0,
    footprint: [
      [-120, sign * FACADE],
      [120, sign * FACADE],
      [120, sign * 30],
      [-120, sign * 30],
    ] as [number, number][],
  });
  const city: CityData = { ...CITY, buildings: [terrace(1), terrace(-1)] };
  const parked = { ...cab, x: 0, y: -2 };
  const DT = 1 / 30;
  const CLEAR_OF_CAR = 4;

  function afterKerbRun(): { leapt: number; closest: number; nearestWall: number } {
    const world = view(city);
    let leapt = 0;
    let closest = Infinity;
    let nearestWall = Infinity;
    for (let step = 0; step * DT < 9; step++) {
      const x = -60 + step * DT * 16;
      const traffic = new Map<number, Pose>(x < 60 ? [[7, { x, y: 6, z: 0, heading: 0 }]] : []);
      world.update(frame({ time: 1 + step * DT, dt: DT, own: parked, traffic }));
      leapt += figureFeet(world, 0, 0, 40).filter((feet) => feet > 0.3).length;
      const bodies = bodiesAt(world).filter(
        (body) => Math.abs(body.x) < 40 && Math.abs(body.x - x) > CLEAR_OF_CAR,
      );
      for (let i = 0; i < bodies.length; i++) {
        nearestWall = Math.min(nearestWall, FACADE - Math.abs(bodies[i]!.z));
        for (let j = i + 1; j < bodies.length; j++) {
          closest = Math.min(closest, bodies[i]!.distanceTo(bodies[j]!));
        }
      }
    }
    return { leapt, closest, nearestWall };
  }

  let result: ReturnType<typeof afterKerbRun> | undefined;
  const kerbRun = () => (result ??= afterKerbRun());

  it("leaves nobody overlapping", () => {
    expect(kerbRun().leapt).toBeGreaterThan(0);
    expect(kerbRun().closest).toBeGreaterThanOrEqual(FIGURE_SCALE * 0.6);
  });

  it("pins nobody to the facade", () => {
    expect(kerbRun().nearestWall).toBeGreaterThan(0.45);
  });
});

describe("WorldView park crowd", () => {
  const park: CityData["areas"][number] = {
    kind: "park",
    polygon: [
      [-150, 12],
      [150, 12],
      [150, 290],
      [-150, 290],
    ],
  };
  const south = { ...park, polygon: park.polygon.map(([x, y]): [number, number] => [x, -y]) };
  const drawn = (areas: CityData["areas"]) => {
    const world = view({ ...CITY, areas });
    world.update(frame({ own: cab }));
    return world.drawnPeople;
  };

  describe("with a park beside the street", () => {
    it("adds park people to the street", () => {
      expect(drawn([park])).toBeGreaterThan(drawn([]) + 40);
    });
  });

  describe("with parks on both sides", () => {
    it("stays inside the people limit", () => {
      expect(drawn([park, south])).toBeLessThanOrEqual(PEOPLE_LIMIT);
    });
  });

  describe("with the cab parked on an occupied bench", () => {
    const open = { isFree: () => true, isObstructed: () => false, onRoad: () => false };
    const bench = Array.from({ length: 50 }, (_, k): ScatterItem => ({
      kind: "bench",
      position: [-100 + k * 4, 40],
      heading: 0,
    })).find((item) =>
      new ParkCrowd([park], [item], open)
        .near(item.position[0], 40, 3, 10, 0)
        .some((person) => person.activity === "bench"),
    )!;

    it("stands the pushed sitters up", () => {
      const world = view({ ...CITY, areas: [park] }, NO_STREET_PROPS, [bench]);
      world.update(frame({ own: { ...cab, x: bench.position[0], y: 40 } }));
      const heights = figureFeet(world, bench.position[0], 40, 4);
      expect(heights.length).toBeGreaterThan(0);
      expect(heights.every((y) => Math.abs(y) < 1e-6)).toBe(true);
    });
  });

  describe("with a bench a cab knocked down", () => {
    const open = { isFree: () => true, isObstructed: () => false, onRoad: () => false };
    const bench = Array.from({ length: 50 }, (_, k): ScatterItem => ({
      kind: "bench",
      position: [-100 + k * 4, 40],
      heading: 0,
    })).find((item) =>
      new ParkCrowd([park], [item], open)
        .near(item.position[0], 40, 3, 10, 0)
        .some((person) => person.activity === "bench"),
    )!;
    const feet = (broken: boolean) => {
      const world = view({ ...CITY, areas: [park] }, NO_STREET_PROPS, [bench], 0, () => broken);
      world.update(frame({ own: { ...cab, x: bench.position[0] + 30, y: 40 } }));
      return figureFeet(world, bench.position[0], 40, 1.5);
    };

    it("keeps its sitters seated while it stands", () => {
      expect(feet(false).some((y) => y > 0.05)).toBe(true);
    });

    it("walks its sitters off once it is gone", () => {
      const world = view({ ...CITY, areas: [park] }, NO_STREET_PROPS, [bench], 0, () => true);
      const own = { ...cab, x: bench.position[0] + 30, y: 40 };
      for (let step = 0; step < 40; step++) world.update(frame({ time: step * 0.1, dt: 0.1, own }));
      expect(figureFeet(world, bench.position[0], 40, 1.5)).toHaveLength(0);
      const ahead = figureFeet(world, bench.position[0] + 4.7, 40, 1.5);
      expect(ahead.length).toBeGreaterThan(0);
      expect(ahead.every((y) => Math.abs(y) < 1e-6)).toBe(true);
    });
  });

  describe("without a park", () => {
    it("draws only the street crowd", () => {
      expect(drawn([{ ...park, kind: "plaza" }])).toBe(drawn([]));
    });
  });
});

describe("WorldView leash owners", () => {
  const unheld = (world: WorldView) => {
    const bodies = bodiesAt(world);
    return world.leashOwners.filter(
      (owner, i) =>
        !bodies.some((body) => Math.hypot(body.x - owner.x, -body.z - owner.y) < 0.01) ||
        world.leashOwners.some(
          (other, j) => j < i && Math.hypot(other.x - owner.x, other.y - owner.y) < 0.01,
        ),
    );
  };

  describe("with the cab driving past the crowd", () => {
    it("lists only owners it drew", () => {
      const world = view(CITY, NO_STREET_PROPS, [], 1);
      let owners = 0;
      for (let step = 0; step < 120; step++) {
        const x = -100 + step * 2;
        world.update(frame({ time: step * 0.1, dt: 0.1, own: { ...cab, x, vx: 20 } }));
        owners += world.leashOwners.length;
        expect(unheld(world)).toEqual([]);
      }
      expect(owners).toBeGreaterThan(0);
    });
  });

  describe("with a cab shoving owners into a wall", () => {
    const FACE = 6.45;
    const wall = {
      height: 12,
      base: 0,
      footprint: [
        [-120, FACE],
        [120, FACE],
        [120, 30],
        [-120, 30],
      ] as [number, number][],
    };
    const city: CityData = { ...CITY, buildings: [wall] };

    it("drops the hidden ones", () => {
      for (let x = -40; x <= 40; x += 2) {
        const world = view(city, NO_STREET_PROPS, [], 1);
        world.update(frame({ own: { ...cab, x, y: 5.5 } }));
        expect(unheld(world)).toEqual([]);
      }
    });
  });

  describe("without dogs", () => {
    it("lists no owner", () => {
      const world = view();
      world.update(frame({ own: cab }));
      expect(world.leashOwners).toEqual([]);
    });
  });
});

describe("WorldView remote car models", () => {
  const remote = { ...cab, net: 2, car: "limo" as const };

  function cabMeshes(world: WorldView): InstancedMesh[] {
    const meshes: InstancedMesh[] = [];
    world.root.traverse((object) => {
      if (
        object instanceof InstancedMesh &&
        object.visible &&
        object.castShadow &&
        object.count > 0
      )
        meshes.push(object);
    });
    return meshes;
  }

  afterEach(() => {
    vi.mocked(modelNode).mockReset();
    vi.mocked(isModelLoaded).mockImplementation(() => false);
    vi.mocked(loadModelFile).mockImplementation(() => Promise.resolve());
  });

  it("rebuilds a remote cab from its model once loaded", async () => {
    const model = await carModel("limo");
    let loaded = false;
    let resolveLoad: (() => void) | undefined;
    vi.mocked(isModelLoaded).mockImplementation(() => loaded);
    vi.mocked(loadModelFile).mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveLoad = resolve;
        }),
    );
    vi.mocked(modelNode).mockImplementation((file) =>
      file === "limo" && loaded ? model : undefined,
    );
    vi.mocked(loadModelFile).mockClear();

    const world = view();
    world.update(frame({ remotes: [remote] }));
    expect(vi.mocked(loadModelFile)).toHaveBeenCalledOnce();
    expect(vi.mocked(loadModelFile)).toHaveBeenCalledWith("limo");
    expect(world.drawnCabs).toBe(1);
    const standIn = cabMeshes(world);
    expect(standIn.length).toBeGreaterThan(0);
    const standInGeometry = standIn[0]!.geometry;
    standInGeometry.computeBoundingBox();
    expect(standInGeometry.boundingBox!.max.x - standInGeometry.boundingBox!.min.x).toBeCloseTo(4);

    loaded = true;
    resolveLoad!();
    await Promise.resolve();
    await Promise.resolve();

    world.update(frame({ time: 2, remotes: [remote] }));
    expect(world.drawnCabs).toBe(1);
    const rebuilt = cabMeshes(world);
    expect(rebuilt.length).toBeGreaterThan(0);
    expect(rebuilt).not.toContain(standIn[0]);
    expect(rebuilt[0]!.geometry).not.toBe(standInGeometry);
    for (const mesh of standIn) expect(mesh.parent).toBeNull();
  });

  it("renders Juggernaut via the sculpted traffic bus layer with wheels and ads, then restores cab", () => {
    vi.mocked(modelNode).mockImplementation(fixtureTrafficNode);
    const world = view();
    const normalRemote = { ...cab, net: 2 };
    const juggernautRemote: CabPose = { ...normalRemote, effects: ["juggernaut"] };
    const trafficBus = world.root.getObjectByName("traffic:bus") as InstancedMesh;
    const busAdFrames = world.root.getObjectByName("bus_ad_frames") as InstancedMesh;
    const wheelCount = () => {
      let count = 0;
      world.root.traverse((object) => {
        if (object instanceof InstancedMesh && object.name === "trafficWheels")
          count += object.count;
      });
      return count;
    };

    world.update(frame({ remotes: [normalRemote] }));
    expect(world.drawnCabs).toBe(1);
    expect(trafficBus.count).toBe(0);

    // Step past the squash-out phase so the morph swaps into the sculpted double-decker
    for (let i = 1; i <= 15; i++) {
      world.update(frame({ time: i * (1 / 30), dt: 1 / 30, remotes: [juggernautRemote] }));
    }
    expect(world.drawnCabs).toBe(0);
    expect(trafficBus.count).toBe(1);
    expect(trafficBus.visible).toBe(true);
    expect(wheelCount()).toBe(4);
    expect(busAdFrames.count).toBe(2);
    expect(world.juggernautTagLift(juggernautRemote.net)).toBeGreaterThan(0.5);

    // Shares the single traffic:bus instanced mesh with AI traffic buses
    const aiBusId = 4;
    expect(trafficLook(aiBusId).variant).toBe("bus");
    world.update(
      frame({
        time: 16 * (1 / 30),
        dt: 1 / 30,
        remotes: [juggernautRemote],
        traffic: new Map([[aiBusId, { x: 15, y: 0, z: 0, heading: 0 }]]),
      }),
    );
    expect(trafficBus.count).toBe(2);
    expect(busAdFrames.count).toBe(4);

    // Wear off juggernaut and step back into cab form
    for (let i = 17; i <= 40; i++) {
      world.update(frame({ time: i * (1 / 30), dt: 1 / 30, remotes: [normalRemote] }));
    }
    expect(world.drawnCabs).toBe(1);
    expect(trafficBus.count).toBe(0);
    expect(trafficBus.visible).toBe(false);
  });

  it("renders two hologram wingmen on royalEscort mesh and renders road traps", () => {
    const world = view();
    const escortMesh = world.root.getObjectByName("royalEscort") as InstancedMesh;
    const slickMesh = world.root.getObjectByName("oilSlicks") as InstancedMesh;
    const springMesh = world.root.getObjectByName("rocketSprings") as InstancedMesh;
    expect(escortMesh).toBeDefined();
    expect(slickMesh).toBeDefined();
    expect(springMesh).toBeDefined();

    world.update(
      frame({
        remotes: [{ ...cab, net: 2, effects: ["royalEscort"] }],
        traps: [
          { id: 1, kind: "oilSlick", x: 10, y: 12 },
          { id: 2, kind: "rocketSpring", x: -8, y: 15 },
        ],
      }),
    );
    expect(escortMesh.count).toBe(2);
    expect(escortMesh.visible).toBe(true);
    expect(slickMesh.count).toBe(1);
    expect(springMesh.count).toBe(1);

    world.update(frame({ time: 2, remotes: [{ ...cab, net: 2, effects: [] }], traps: [] }));
    expect(escortMesh.count).toBe(0);
    expect(escortMesh.visible).toBe(false);
    expect(slickMesh.count).toBe(0);
    expect(springMesh.count).toBe(0);
  });

  it("orbits four 3D shields around an immune cab and hides them when immunity ends", () => {
    const world = view();
    const shields = world.root.getObjectByName("immuneShields") as InstancedMesh;
    const rings = world.root.getObjectByName("immuneRings") as InstancedMesh;
    expect(shields).toBeDefined();
    expect(rings).toBeDefined();

    world.update(frame({ time: 1, own: { ...cab, x: 5, y: 8, immune: true } }));
    expect(shields.count).toBe(4);
    expect(shields.visible).toBe(true);
    expect(rings.count).toBe(1);
    expect(rings.visible).toBe(true);

    const first = new Matrix4();
    const next = new Matrix4();
    shields.getMatrixAt(0, first);
    world.update(frame({ time: 2, own: { ...cab, x: 5, y: 8, immune: true } }));
    shields.getMatrixAt(0, next);
    const posA = new Vector3().setFromMatrixPosition(first);
    const posB = new Vector3().setFromMatrixPosition(next);
    expect(posA.distanceTo(posB)).toBeGreaterThan(1);

    world.update(frame({ time: 3, own: { ...cab, x: 5, y: 8, immune: false } }));
    expect(shields.count).toBe(0);
    expect(shields.visible).toBe(false);
    expect(rings.count).toBe(0);
    expect(rings.visible).toBe(false);
  });
});

describe("WorldView crowd focus", () => {
  it("shifts crowdFocusPoint along camera look direction and falls back cleanly", () => {
    const out = crowdFocusPoint({ x: 10, y: 20, heading: Math.PI / 2 }, { x: 0, z: -20 }, 25);
    expect(out.x).toBeCloseTo(35);
    expect(out.y).toBeCloseTo(20);

    const noEye = crowdFocusPoint({ x: 10, y: 20, heading: Math.PI / 2 }, undefined, 25);
    expect(noEye.x).toBeCloseTo(10);
    expect(noEye.y).toBeCloseTo(45);

    const zeroLead = crowdFocusPoint({ x: 10, y: 20, heading: 0 }, { x: 0, z: 0 }, 0);
    expect(zeroLead).toEqual({ x: 10, y: 20 });
  });

  it("prioritizes pedestrians ahead of the cab over those behind the camera", () => {
    const longStreet: CityData = {
      ...CITY,
      roads: [
        {
          kind: "major",
          width: 8,
          bridge: false,
          points: [
            [-90, 0],
            [90, 0],
          ],
        },
      ],
      buildings: [],
      areas: [],
    };
    const world = view(longStreet, NO_STREET_PROPS, [], 0, () => false, {
      limit: 6,
      nearDistance: 30,
      castShadow: false,
      radius: 45,
      focusLead: 25,
    });
    const eye = new Vector3(-15, 6, 0);
    world.update(frame({ eye, own: { ...cab, x: 0, y: 0, heading: 0 } }));

    const matrix = new Matrix4();
    const pos = new Vector3();
    const xs: number[] = [];
    world.root.traverse((object) => {
      if (!isCrowdPerson(object)) return;
      for (let i = 0; i < object.count; i++) {
        object.getMatrixAt(i, matrix);
        pos.setFromMatrixPosition(matrix);
        xs.push(pos.x);
      }
    });
    expect(xs.length).toBeGreaterThan(0);
    expect(xs.every((x) => x > 0)).toBe(true);
  });
});

describe("WorldView.hideUiForCapture", () => {
  it("hides customer rings, markers, emblems, and parcels during capture and restores prior visibility", () => {
    const world = view();
    const drifter: CustomerView = { ...customer(1), passenger: "drifter" };
    const regular = customer(2);
    world.update(
      frame({
        customers: [drifter, regular],
        parcels: [{ id: 1, x: 4, y: 0, item: "overdrive" }],
      }),
    );

    const isUiName = (name: string) =>
      name === "customerRings" ||
      name === "customerMarkers" ||
      name === "parcels" ||
      name === "parcelRings" ||
      name.startsWith("emblem:");

    const uiMeshes = () => {
      const names: string[] = [];
      world.root.traverse((obj) => {
        if (obj instanceof InstancedMesh && isUiName(obj.name) && obj.visible) {
          names.push(obj.name);
        }
      });
      return names.sort();
    };

    const visibleBefore = uiMeshes();
    expect(visibleBefore).toEqual([
      "customerMarkers",
      "customerRings",
      "emblem:drifter",
      "parcelRings",
      "parcels",
    ]);

    const restore = world.hideUiForCapture();
    expect(uiMeshes()).toEqual([]);

    restore();
    expect(uiMeshes()).toEqual(visibleBefore);
  });
});
