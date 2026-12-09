import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Texture,
  Vector3,
} from "three";
import { describe, expect, it, vi } from "vitest";
import {
  CAR_IDS,
  COSMETIC_IDS,
  COSMETICS,
  DEFAULT_PLATE_BG,
  DEFAULT_PLATE_BORDER,
  defaultPersona,
  fitsCar,
  partNode,
  type CarId,
  type PartSlot,
} from "@taxiworld/shared";
import { CHASE_FRAMINGS } from "../../game/framings.ts";
import { fitFraming } from "../chaseCamera.ts";
import { DEFAULT_LOOK, type CabLook } from "../../game/cabLook.ts";
import { DEFAULT_AXLES, wheelGround } from "../groundTilt.ts";
import {
  buildCar,
  discSides,
  glassMaterial,
  PARKED,
  plateColors,
  takeGlass,
  type CarRig,
} from "./car.ts";
import { modelNode } from "./library.ts";
import { bakeCabParts } from "./parts.ts";
import { carModel } from "./testModels.ts";
import { fixtureKit } from "../persona/testKit.ts";

vi.mock(import("./library.ts"), async (original) => ({
  ...(await original()),
  modelNode: vi.fn(),
}));

describe("textured cabs", () => {
  it("keeps the atlas through a paint swap and bake", () => {
    const root = new Group();
    const atlas = new Texture();
    const source = new MeshStandardMaterial({ name: "paint", map: atlas, color: "#ffffff" });
    const body = new Mesh(new BoxGeometry(1, 1, 1), source);
    body.name = "body";
    root.add(body, new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial()));
    vi.mocked(modelNode).mockReturnValueOnce(root);
    const color = "#cc2280";
    const rig = buildCar("cabbie", undefined, "plain", { ...DEFAULT_LOOK, paint: color });
    const mesh = rig.root.getObjectByName("body") as Mesh<BoxGeometry, MeshStandardMaterial>;
    expect(mesh.material.map).toBe(atlas);
    expect(mesh.material.color.getHexString()).toBe(color.slice(1));
    expect(source.color.getHexString()).toBe("ffffff");

    const baked = bakeCabParts(rig.root);
    const paint = baked.find((part) => part.map === atlas)!;
    expect(baked).toHaveLength(2);
    expect(paint.geometry.getAttribute("uv").count).toBe(
      paint.geometry.getAttribute("position").count,
    );
    const tint = paint.geometry.getAttribute("color");
    expect(new Color().fromBufferAttribute(tint, 0).getHexString()).toBe(color.slice(1));
    for (const part of baked) part.geometry.dispose();
    rig.dispose();
  });
});

function cab() {
  const root = new Group();
  const pane = new Mesh(new BoxGeometry(1, 1, 1), glassMaterial(undefined));
  pane.position.x = 2;
  const body = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ name: "paint" }));
  root.add(pane, body);
  return { root, pane, body };
}

describe("takeGlass", () => {
  it("lifts the panes out of the cab", () => {
    const { root, pane, body } = cab();
    takeGlass(root);
    expect(pane.parent).toBeNull();
    expect(body.parent).toBe(root);
  });

  it("keeps the panes where they sat", () => {
    const glass = takeGlass(cab().root)!;
    glass.computeBoundingBox();
    expect(glass.boundingBox!.min.x).toBeCloseTo(1.5);
  });

  it("leaves the shared pane geometry alone", () => {
    const { root, pane } = cab();
    takeGlass(root);
    pane.geometry.computeBoundingBox();
    expect(pane.geometry.boundingBox!.min.x).toBeCloseTo(-0.5);
  });

  describe("without glass", () => {
    it("returns nothing", () => {
      const { root, pane } = cab();
      pane.removeFromParent();
      expect(takeGlass(root)).toBeUndefined();
    });
  });
});

describe("body frame", () => {
  const tail = new Vector3(-2, 0.5, 0);

  function tailHeight(slope: number): number {
    const rig = buildCar("cabbie", undefined);
    const ground = wheelGround((x) => slope * x, 0, 0, 0, 0, DEFAULT_AXLES);
    for (let i = 0; i < 60; i++) rig.update(1 / 30, { ...PARKED, ground });
    rig.root.updateMatrixWorld(true);
    const height = tail.clone().applyMatrix4(rig.body.matrixWorld).y;
    rig.dispose();
    return height;
  }

  it("follows the ground tilt", () => {
    expect(tailHeight(0)).toBeCloseTo(0.5);
    expect(tailHeight(0.25)).toBeLessThan(0.5 - 0.3);
  });
});

describe("cab builds", () => {
  function named<T extends Object3D>(node: T, name: string): T {
    node.name = name;
    return node;
  }

  function occluded(geometry: BoxGeometry): BoxGeometry {
    const count = geometry.getAttribute("position").count;
    geometry.setAttribute("_ao", new BufferAttribute(new Float32Array(count).fill(0.4), 1));
    return geometry;
  }

  function kitCab() {
    const root = new Group();
    const paint = new MeshStandardMaterial({ name: "paint_#FFD22E" });
    const trim = new MeshStandardMaterial({ name: "trim" });
    root.add(named(new Mesh(occluded(new BoxGeometry()), paint), "body"));
    root.add(named(new Mesh(occluded(new BoxGeometry()), trim), "hood_0"));
    root.add(named(new Mesh(occluded(new BoxGeometry()), trim), "hood_1"));
    root.add(named(new Mesh(occluded(new BoxGeometry()), trim), "spoiler_0"));
    root.add(named(new Mesh(occluded(new BoxGeometry()), paint), "skirts_0"));
    root.add(named(new Mesh(occluded(new BoxGeometry()), paint), "skirts_1"));
    const wheel = named(new Group(), "wheel_fl");
    for (const variant of [0, 1, 2]) {
      const rim = new MeshStandardMaterial({ name: "rim" });
      wheel.add(named(new Mesh(occluded(new BoxGeometry()), rim), `rims_${variant}_fl`));
    }
    root.add(wheel);
    const glass = new MeshStandardMaterial({ name: "glass" });
    const lamp = new MeshStandardMaterial({ name: "light_reverse" });
    root.add(new Mesh(new BoxGeometry(), glass), named(new Mesh(new BoxGeometry(), lamp), "lamp"));
    vi.mocked(modelNode).mockReturnValueOnce(root);
    return root;
  }

  function build(parts: Partial<CabLook["parts"]>, look: Partial<CabLook> = {}) {
    kitCab();
    return buildCar("cabbie", undefined, "plain", {
      ...DEFAULT_LOOK,
      ...look,
      parts: { ...DEFAULT_LOOK.parts, ...parts },
    });
  }

  it("keeps only the equipped variant", () => {
    const rig = build({ hood: 1 });
    expect(rig.root.getObjectByName("hood_1")).toBeDefined();
    expect(rig.root.getObjectByName("hood_0")).toBeUndefined();
    rig.dispose();
  });

  describe("with an empty slot variant", () => {
    it("drops every node of the slot", () => {
      const rig = build({ spoiler: 2 });
      expect(rig.root.getObjectByName("spoiler_0")).toBeUndefined();
      rig.dispose();
    });
  });

  it("keeps the stock kit by default", () => {
    const rig = build({});
    expect(rig.root.getObjectByName("hood_0")).toBeDefined();
    expect(rig.root.getObjectByName("rims_0_fl")).toBeDefined();
    expect(rig.root.getObjectByName("rims_1_fl")).toBeUndefined();
    rig.dispose();
  });

  it("grows the rims for low-profile tyres", () => {
    const rig = build({ rims: 2, tyres: 1 });
    const rim = rig.root.getObjectByName("rims_2_fl")!;
    expect(rim.scale.x).toBeGreaterThan(1);
    expect(rim.scale.z).toBe(1);
    rig.dispose();
  });

  it("merges a part into the body", () => {
    const rig = build({ skirts: 1 });
    const body = rig.root.getObjectByName("body") as Mesh;
    expect(body.geometry.getAttribute("position").count).toBe(48);
    expect(rig.root.getObjectByName("skirts_1")).toBeUndefined();
    rig.dispose();
  });

  describe("with a part unlike its host", () => {
    it("keeps the part as its own mesh", () => {
      const root = kitCab();
      (root.getObjectByName("skirts_1") as Mesh).geometry.deleteAttribute("_ao");
      const rig = buildCar("cabbie", undefined, "plain", {
        ...DEFAULT_LOOK,
        parts: { ...DEFAULT_LOOK.parts, skirts: 1 },
      });
      const body = rig.root.getObjectByName("body") as Mesh;
      expect(rig.root.getObjectByName("skirts_1")).toBeDefined();
      expect(body.geometry.getAttribute("position").count).toBe(24);
      rig.dispose();
    });
  });

  it("tints the glass", () => {
    const rig = build({}, { windowTint: "#050608" });
    const panes: Mesh[] = [];
    rig.root.traverse((node) => {
      if (node instanceof Mesh && node.material.name === "glass") panes.push(node);
    });
    expect(panes[0]!.material).toBe(glassMaterial("#050608"));
    expect(glassMaterial("#050608")).not.toBe(glassMaterial(undefined));
    rig.dispose();
  });

  describe("with baked ambient occlusion", () => {
    function shaded(rig: ReturnType<typeof build>): Mesh<BoxGeometry, MeshStandardMaterial>[] {
      const meshes: Mesh<BoxGeometry, MeshStandardMaterial>[] = [];
      rig.root.traverse((node) => {
        if (node instanceof Mesh && node.material.name !== "glass") meshes.push(node);
      });
      return meshes;
    }

    it("gives every part variant the attribute", () => {
      for (const parts of [{}, { hood: 1, skirts: 1, rims: 2, spoiler: 2 }]) {
        const rig = build(parts);
        for (const mesh of shaded(rig)) {
          expect(mesh.geometry.getAttribute("ao").count).toBe(
            mesh.geometry.getAttribute("position").count,
          );
          expect(mesh.material.defines?.USE_VERTEX_AO).toBeDefined();
        }
        rig.dispose();
      }
    });

    it("carries the bake through a part merge", () => {
      const rig = build({ skirts: 1 });
      const body = rig.root.getObjectByName("body") as Mesh;
      const ao = body.geometry.getAttribute("ao");
      expect(ao.count).toBe(48);
      expect(Array.from({ length: ao.count }, (_, i) => ao.getX(i))).toEqual(
        Array(48).fill(expect.closeTo(0.4)),
      );
      rig.dispose();
    });

    it("leaves unbaked geometry unoccluded", () => {
      const rig = build({});
      const lamp = rig.root.getObjectByName("lamp") as Mesh;
      expect(lamp.geometry.getAttribute("ao").getX(0)).toBe(1);
      rig.dispose();
    });

    it("keeps the glass out of it", () => {
      const rig = build({});
      let glass: Mesh | undefined;
      rig.root.traverse((node) => {
        if (node instanceof Mesh && node.material.name === "glass") glass = node;
      });
      expect((glass!.material as MeshStandardMaterial).defines?.USE_VERTEX_AO).toBeUndefined();
      rig.dispose();
    });

    it("reaches the remote bake", () => {
      const rig = build({ skirts: 1 });
      const [part] = bakeCabParts(rig.root);
      const ao = part!.geometry.getAttribute("ao");
      expect(ao.count).toBe(part!.geometry.getAttribute("position").count);
      expect(Math.min(...ao.array)).toBeCloseTo(0.4);
      expect(Math.max(...ao.array)).toBe(1);
      part!.geometry.dispose();
      rig.dispose();
    });
  });

  it("lights the reverse lamp when reversing", () => {
    const rig = build({});
    const lamp = rig.root.getObjectByName("lamp") as Mesh<BoxGeometry, MeshStandardMaterial>;
    rig.update(1 / 30, { ...PARKED, reversing: true });
    expect(lamp.material.emissiveIntensity).toBeGreaterThan(0);
    rig.update(1 / 30, PARKED);
    expect(lamp.material.emissiveIntensity).toBe(0);
    rig.dispose();
  });
});

describe("bakeCabParts", () => {
  describe("with a decal-space map", () => {
    it("bakes it onto the first UV set", () => {
      const geometry = new BoxGeometry();
      const decal = geometry.getAttribute("uv").clone();
      for (let i = 0; i < decal.count; i++) decal.setX(i, 0.25);
      geometry.setAttribute("uv1", decal);
      const map = new Texture();
      map.channel = 1;
      const root = new Group().add(new Mesh(geometry, new MeshStandardMaterial({ map })));
      const [part] = bakeCabParts(root);
      expect(part!.map).toBe(map);
      expect(part!.geometry.getAttribute("uv").getX(0)).toBe(0.25);
      part!.geometry.dispose();
    });
  });
});

describe("seated driver", () => {
  function seatedCab(): Object3D {
    const root = new Group();
    const body = new Mesh(new BoxGeometry(4, 1, 1.9), new MeshStandardMaterial({ name: "paint" }));
    body.name = "body";
    const seat = new Object3D();
    seat.name = "driver_seat";
    seat.position.set(0.1, 1, 0.42);
    root.add(body, seat);
    vi.mocked(modelNode).mockReturnValueOnce(root);
    return root;
  }

  function seated() {
    seatedCab();
    return buildCar("cabbie", { persona: defaultPersona("male"), kit: fixtureKit() });
  }

  function handHeight(rig: ReturnType<typeof buildCar>): number {
    rig.root.updateMatrixWorld(true);
    return rig.driver!.root.getObjectByName("hand_r")!.getWorldPosition(new Vector3()).y;
  }

  it("sits the persona on the driver seat", () => {
    const rig = seated();
    expect(rig.driver!.root.parent?.name).toBe("driver_seat");
    rig.dispose();
  });

  it("leaves the baked cab without a driver", () => {
    seatedCab();
    const rig = buildCar("cabbie", undefined, "plain", DEFAULT_LOOK, "baked");
    expect(rig.driver).toBeUndefined();
    expect(rig.root.getObjectByName("driver_seat")!.children).toEqual([]);
    expect(rig.driverSeat).toBeDefined();
    rig.dispose();
  });

  it("pumps the fist on celebrate", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const rig = seated();
    await rig.driver!.ready;
    const resting = handHeight(rig);
    rig.celebrate();
    rig.update(0.5, PARKED);
    expect(handHeight(rig)).toBeGreaterThan(resting + 0.3);
    rig.dispose();
    vi.restoreAllMocks();
  });
});

describe("cabin", () => {
  function pane(material: string, corners: number[][]): Mesh {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(corners.flat()), 3));
    return new Mesh(geometry, new MeshStandardMaterial({ name: material }));
  }

  it("furnishes the interior it repaints", () => {
    const root = new Group();
    const seat = new Object3D();
    seat.name = "driver_seat";
    seat.position.set(0.1, 1, 0.42);
    root.add(
      seat,
      pane("glass", [
        [0.72, 1.2, -0.87],
        [0.42, 2.02, -0.87],
        [0.42, 2.02, 0.87],
      ]),
      pane("glass", [
        [-1.62, 1.2, 0.87],
        [-1.44, 2.02, 0.87],
        [-1.44, 2.02, -0.87],
      ]),
      pane("interior", [
        [-1.62, 0.95, -0.87],
        [0.72, 1.49, 0.87],
        [0.72, 0.95, 0.87],
      ]),
    );
    vi.mocked(modelNode).mockReturnValueOnce(root);
    const rig = buildCar("cabbie", undefined);
    expect(rig.root.getObjectByName("passenger_seat")).toBeDefined();
    expect(rig.passengerSeats).toHaveLength(3);
    rig.dispose();
  });
});

describe("three-wheeled cabs", () => {
  function wheel(name: string, x: number, y: number, z: number): Mesh {
    const mesh = new Mesh(
      new BoxGeometry(0.44, 0.44, 0.18),
      new MeshStandardMaterial({ name: "rim" }),
    );
    mesh.name = name;
    mesh.position.set(x, y, z);
    return mesh;
  }

  function trike(): CarRig {
    const model = new Group();
    const body = new Mesh(
      new BoxGeometry(2.8, 1, 1.4),
      new MeshStandardMaterial({ name: "paint" }),
    );
    body.name = "body";
    const steer = new Group();
    steer.name = "steer_fl";
    steer.position.set(1, 0.22, 0);
    steer.add(wheel("wheel_fl", 0, 0, 0));
    model.add(
      body,
      steer,
      wheel("wheel_rl", -0.85, 0.22, -0.56),
      wheel("wheel_rr", -0.85, 0.22, 0.56),
    );
    vi.mocked(modelNode).mockReturnValueOnce(model);
    return buildCar("tuktuk", undefined);
  }

  it("takes its axles from three wheels", () => {
    const rig = trike();
    expect(rig.axles).toEqual({ front: 1, rear: -0.85, halfTrack: 0.56 });
    rig.dispose();
  });

  it("steers the single front wheel", () => {
    const rig = trike();
    rig.update(0.5, { ...PARKED, steer: 1 });
    expect(rig.root.getObjectByName("steer_fl")!.rotation.y).toBeGreaterThan(0.1);
    rig.dispose();
  });

  it("spins all three wheels", () => {
    const rig = trike();
    rig.update(0.1, { ...PARKED, forward: 10 });
    for (const name of ["wheel_fl", "wheel_rl", "wheel_rr"]) {
      expect(rig.root.getObjectByName(name)!.rotation.z).toBeLessThan(0);
    }
    rig.dispose();
  });
});

describe("discSides", () => {
  it("shows a side wheel's blur outside", () => {
    expect(discSides(0.8)).toEqual([1]);
    expect(discSides(-0.8)).toEqual([-1]);
  });

  describe("with a centred wheel", () => {
    it("shows the blur on both sides", () => {
      expect(discSides(0)).toEqual([1, -1]);
    });
  });
});

const STOCK_CABS: readonly CarId[] = ["cabbie", "roadster", "cruiser", "hatch"];

function partNames(root: Object3D): string[] {
  const names: string[] = [];
  root.traverse((node) => {
    if (partNode(node.name)) names.push(node.name);
  });
  return names;
}

function fitted(parts: Partial<Record<PartSlot, number>>): CabLook {
  return { ...DEFAULT_LOOK, parts: { ...DEFAULT_LOOK.parts, ...parts } };
}

describe("kit on a non-Hackney cab", () => {
  async function built(id: CarId, look: CabLook): Promise<string[]> {
    vi.mocked(modelNode).mockReturnValueOnce(await carModel(id));
    const rig = buildCar(id, undefined, "plain", look);
    const names = partNames(rig.root);
    rig.dispose();
    return names;
  }

  describe("with Wire Wheels", () => {
    it("keeps only the wire rims", async () => {
      const rims = (await built("roadster", fitted({ rims: 3 }))).filter((n) => /^rims/.test(n));
      expect(rims.sort()).toEqual(["rims_3_fl", "rims_3_fr", "rims_3_rl", "rims_3_rr"]);
    });
  });

  describe("with Spoiler Delete", () => {
    it("keeps no spoiler", async () => {
      const names = await built("roadster", fitted({ spoiler: 2 }));
      expect(names.filter((n) => n.startsWith("spoiler"))).toEqual([]);
    });
  });

  describe("with the stock kit", () => {
    it("keeps only variant 0", async () => {
      const names = await built("pickup", DEFAULT_LOOK);
      expect(names.length).toBeGreaterThan(0);
      expect(names.every((n) => partNode(n)![1] === 0)).toBe(true);
    });
  });

  describe("with universal body-kit parts on a non-cabbie car", () => {
    it("fits front bumper, roof scoop and mesh rims on the roadster", async () => {
      const names = await built(
        "roadster",
        fitted({ frontBumper: 2, roofScoop: 1, rims: 5, exhaust: 3 }),
      );
      expect(names).toContain("rims_5_fl");
      expect(names).not.toContain("frontBumper_0");
    });

    it("applies slammed stance drop, negative wheel camber, rim paint and caliper tint", async () => {
      vi.mocked(modelNode).mockReturnValueOnce(await carModel("roadster"));
      const rig = buildCar("roadster", undefined, "plain", {
        ...fitted({ tyres: 3 }),
        rimPaint: "#ffd23f",
        caliper: "#22d3ee",
        finish: "chameleon",
      });
      const wheel = rig.root.getObjectByName("wheel_fl")!;
      expect(Math.abs(wheel.rotation.x)).toBeGreaterThan(0.05);
      const chassis = rig.root.getObjectByName("chassis")!;
      expect(chassis.position.y).toBeLessThan(0.55);

      const materials: MeshStandardMaterial[] = [];
      rig.root.traverse((obj) => {
        if (obj instanceof Mesh && obj.material instanceof MeshStandardMaterial) {
          materials.push(obj.material);
        }
      });
      expect(materials.some((m) => m.name.startsWith("caliper_"))).toBe(true);
      expect(materials.some((m) => m.color.getHexString() === "ffd23f")).toBe(true);
      expect(materials.some((m) => m.customProgramCacheKey?.() === "chameleon_v1")).toBe(true);
      rig.dispose();
    });
  });

  describe("with the tuk-tuk", () => {
    it("keeps three rims", async () => {
      const rims = (await built("tuktuk", fitted({ rims: 2 }))).filter((n) => /^rims/.test(n));
      expect(rims.sort()).toEqual(["rims_2_fl", "rims_2_rl", "rims_2_rr"]);
    });
  });
});

const KIT_SLOTS: readonly PartSlot[] = ["rims", "spoiler", "exhaust"];
const SPOILER_DELETE = "2";

describe("plates", () => {
  describe("with the rear plate above the front", () => {
    for (const id of CAR_IDS) {
      describe(`with the ${id}`, () => {
        it("fills the texture on each plate", async () => {
          vi.mocked(modelNode).mockReturnValueOnce(await carModel(id));
          const rig = buildCar(id, undefined);
          const sides: Record<"front" | "rear", [number, number][]> = { front: [], rear: [] };
          rig.root.traverse((node) => {
            if (
              !(node instanceof Mesh) ||
              (node.material as MeshStandardMaterial).name !== "plate"
            ) {
              return;
            }
            const position = node.geometry.getAttribute("position");
            const uv = node.geometry.getAttribute("uv");
            for (let i = 0; i < position.count; i++) {
              sides[position.getX(i) > 0 ? "front" : "rear"].push([uv.getX(i), uv.getY(i)]);
            }
          });
          for (const corners of Object.values(sides)) {
            const u = corners.map(([x]) => x);
            const v = corners.map(([, y]) => y);
            expect([Math.min(...u), Math.max(...u)]).toEqual([0, 1]);
            expect([Math.min(...v), Math.max(...v)]).toEqual([0, 1]);
          }
          rig.dispose();
        });
      });
    }
  });

  describe("plateColors", () => {
    it("defaults to cream background, dark border, and dark text", () => {
      expect(plateColors({ plateBg: undefined, plateBorder: undefined })).toEqual({
        bg: DEFAULT_PLATE_BG,
        border: DEFAULT_PLATE_BORDER,
        text: "#1b1b1f",
      });
    });

    it("uses light text on dark backgrounds and dark text on bright backgrounds", () => {
      expect(plateColors({ plateBg: "#15171c", plateBorder: "#f5c518" })).toEqual({
        bg: "#15171c",
        border: "#f5c518",
        text: "#f5f7fa",
      });
      expect(plateColors({ plateBg: "#f5c518", plateBorder: "#2563eb" })).toEqual({
        bg: "#f5c518",
        border: "#2563eb",
        text: "#1b1b1f",
      });
    });
  });
});

describe("kit nodes in the real models", () => {
  for (const id of CAR_IDS) {
    describe(`with the ${id}`, async () => {
      const names = partNames(await carModel(id));
      for (const item of COSMETIC_IDS) {
        const { kind, value } = COSMETICS[item];
        if (!KIT_SLOTS.includes(kind as PartSlot) || !fitsCar(item, id)) continue;
        if (kind === "spoiler" && value === SPOILER_DELETE) continue;
        it(`fits ${item}`, () => {
          expect(names.some((name) => name.startsWith(`${kind}_${value}`))).toBe(true);
        });
      }
    });
  }
});

describe("real car models", () => {
  for (const id of STOCK_CABS) {
    describe(`with the stock ${id}`, () => {
      it("keeps today's chase framing", async () => {
        vi.mocked(modelNode).mockReturnValueOnce(await carModel(id));
        const rig = buildCar(id, undefined);
        for (const framing of Object.values(CHASE_FRAMINGS)) {
          expect(fitFraming(framing, rig.height)).toEqual({
            framing,
            pivotHeight: 1.5,
            raise: 2.2,
          });
        }
        rig.dispose();
      });
    });
  }

  describe("with the van", () => {
    it("pulls the chase camera back", async () => {
      vi.mocked(modelNode).mockReturnValueOnce(await carModel("icecream"));
      const rig = buildCar("icecream", undefined);
      const { distance } = fitFraming(CHASE_FRAMINGS.close, rig.height).framing;
      expect(distance).toBeGreaterThan(CHASE_FRAMINGS.close.distance * 1.15);
      rig.dispose();
    });
  });

  describe("with the tuk-tuk", () => {
    it("steers its front wheel", async () => {
      vi.mocked(modelNode).mockReturnValueOnce(await carModel("tuktuk"));
      const rig = buildCar("tuktuk", undefined);
      rig.update(0.5, { ...PARKED, steer: 1 });
      const steer = rig.root.getObjectByName("steer_fl")!;
      expect(steer.rotation.y).toBeGreaterThan(0.1);
      expect(steer.getObjectByName("wheel_fl")).toBeDefined();
      rig.dispose();
    });
  });

  for (const id of CAR_IDS) {
    describe(`with the ${id}`, () => {
      it("has three passenger seats", async () => {
        vi.mocked(modelNode).mockReturnValueOnce(await carModel(id));
        const rig = buildCar(id, undefined, "plain", DEFAULT_LOOK);
        expect(rig.passengerSeats).toHaveLength(3);
        rig.dispose();
      });

      it("shows a seated rider", async () => {
        vi.mocked(modelNode).mockReturnValueOnce(await carModel(id));
        const rig = buildCar(id, undefined, "plain", DEFAULT_LOOK);
        rig.seat([{ customerId: 3, tint: "#ffd23f" }]);
        expect(riderCount(rig)).toBe(1);
        rig.dispose();
      });

      it("shows a seated group", async () => {
        vi.mocked(modelNode).mockReturnValueOnce(await carModel(id));
        const rig = buildCar(id, undefined, "plain", DEFAULT_LOOK);
        rig.seat(GROUP_RIDERS);
        rig.seat(GROUP_RIDERS.slice(0, 2));
        expect(riderCount(rig)).toBe(2);
        rig.dispose();
      });
    });
  }
});

const GROUP_RIDERS = [3, 4, 5].map((customerId) => ({ customerId, tint: "#ffd23f" }));

function riderCount(rig: CarRig): number {
  let count = 0;
  rig.root.traverse((object) => {
    if (object.name === "passenger") count++;
  });
  return count;
}
