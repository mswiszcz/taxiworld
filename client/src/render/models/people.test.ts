import { readFileSync } from "node:fs";
import {
  Bone,
  Box3,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  MeshStandardMaterial,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  type Object3D,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { describe, expect, it } from "vitest";
import { SKIN_TONES } from "@taxiworld/shared";
import { PASSENGER_HEIGHT, PASSENGER_SHOULDER } from "../passengers.ts";
import { CROWD_FIGURES } from "./library.ts";
import {
  BOTTOM_HEX,
  NATURAL_HAIR,
  TOP_HEX,
  ZONE,
  cutFigure,
  dressedPerson,
  wholeFigure,
  type FigureParts,
} from "./people.ts";

async function shipped(name: string): Promise<Object3D> {
  const bytes = readFileSync(new URL(`../../../public/models/${name}.glb`, import.meta.url));
  const gltf = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    "",
  );
  return gltf.scene;
}

function triangles(geometry: BufferGeometry): number {
  return geometry.getAttribute("position").count / 3;
}

function shippedTriangles(root: Object3D): number {
  let total = 0;
  root.traverse((object) => {
    if (object instanceof SkinnedMesh) total += object.geometry.index!.count / 3;
  });
  return total;
}

function box(geometry: BufferGeometry): Box3 {
  geometry.computeBoundingBox();
  return geometry.boundingBox!;
}

function limbs(parts: FigureParts): BufferGeometry[] {
  return [parts.armLeft, parts.armRight, parts.legLeft, parts.legRight];
}

const BONES = [
  ["hips", [0, 1, 0]],
  ["upper_arm_l", [0, 1.4, -0.2]],
  ["hand_l", [0, 1.1, -0.5]],
  ["upper_arm_r", [0, 1.4, 0.2]],
  ["hand_r", [0, 1.1, 0.5]],
  ["thigh_l", [0, 0.9, -0.1]],
  ["thigh_r", [0, 0.9, 0.1]],
  ["shin_l", [0, 0.5, -0.1]],
  ["shin_r", [0, 0.5, 0.1]],
] as const;

function rigged(corners: readonly (readonly [number, number, number])[], bones: readonly string[]) {
  const root = new Group();
  const skeleton = new Skeleton(
    BONES.map(([name, at]) => {
      const bone = new Bone();
      bone.name = name;
      bone.position.fromArray(at);
      root.add(bone);
      return bone;
    }),
  );
  root.updateMatrixWorld(true);
  skeleton.calculateInverses();
  const names = BONES.map(([name]) => name as string);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(corners.flat(), 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(corners.length * 2, 2));
  geometry.setAttribute(
    "skinIndex",
    new Uint16BufferAttribute(
      bones.flatMap((bone) => [names.indexOf(bone), 0, 0, 0]),
      4,
    ),
  );
  geometry.setAttribute(
    "skinWeight",
    new Float32BufferAttribute(
      bones.flatMap(() => [1, 0, 0, 0]),
      4,
    ),
  );
  const mesh = new SkinnedMesh(geometry, new MeshStandardMaterial({ name: "top" }));
  root.add(mesh);
  mesh.bind(skeleton);
  return root;
}

describe("cutFigure", () => {
  describe("with a triangle split between two bones", () => {
    const corners = [
      [0, 1.4, -0.2],
      [0, 1.2, -0.3],
      [0, 1.3, -0.1],
    ] as const;

    it("gives it to the bone with most weight", () => {
      const parts = cutFigure(rigged(corners, ["upper_arm_l", "upper_arm_l", "hips"]));
      expect(triangles(parts.armLeft)).toBe(1);
      expect(triangles(parts.body)).toBe(0);
    });

    it("leaves a trunk triangle on the body", () => {
      const parts = cutFigure(rigged(corners, ["hips", "hips", "upper_arm_l"]));
      expect(triangles(parts.body)).toBe(1);
      expect(limbs(parts).map(triangles)).toEqual([0, 0, 0, 0]);
    });

    it("sorts leg bones into the legs", () => {
      const parts = cutFigure(rigged(corners, ["shin_r", "shin_r", "shin_r"]));
      expect(limbs(parts).map(triangles)).toEqual([0, 0, 0, 1]);
    });

    it("stores a limb around its joint", () => {
      const parts = cutFigure(rigged(corners, ["shin_l", "shin_l", "shin_l"]));
      expect(parts.hipLeft.toArray()).toEqual([0, 0.9, -0.1]);
      expect(box(parts.legLeft).max.y).toBeCloseTo(1.4 - 0.9);
    });

    it("marks the vertices with their zone", () => {
      const parts = cutFigure(rigged(corners, ["hips", "hips", "hips"]));
      expect(Array.from(parts.body.getAttribute("zone").array)).toEqual([
        ZONE.top,
        ZONE.top,
        ZONE.top,
      ]);
    });
  });

  describe("with an arm held out to the side", () => {
    const along = [
      [0, 1.4, -0.2],
      [0, 1.25, -0.35],
      [0, 1.1, -0.5],
    ] as const;

    it("hangs it beside the body", () => {
      const parts = cutFigure(rigged(along, ["upper_arm_l", "upper_arm_l", "upper_arm_l"]));
      const { min, max } = box(parts.armLeft);
      expect(min.y).toBeLessThan(-0.4);
      expect(max.z - min.z).toBeLessThan(0.1);
    });

    it("keeps it on its own side", () => {
      const parts = cutFigure(rigged(along, ["upper_arm_l", "upper_arm_l", "upper_arm_l"]));
      expect(box(parts.armLeft).min.z).toBeLessThan(0);
      expect(box(parts.armLeft).max.z).toBeLessThanOrEqual(1e-6);
    });
  });

  describe("with a skirt joining both legs", () => {
    const panels = [
      [0, 0.9, -0.1],
      [0, 0.6, -0.1],
      [0, 0.6, 0],
      [0, 0.6, 0],
      [0, 0.9, 0.1],
      [0, 0.9, -0.1],
    ] as const;
    const sides = ["shin_l", "shin_l", "shin_l", "shin_r", "shin_r", "shin_r"];

    it("keeps it on the body", () => {
      const parts = cutFigure(rigged(panels, sides));
      expect(triangles(parts.body)).toBe(2);
      expect(limbs(parts).map(triangles)).toEqual([0, 0, 0, 0]);
    });
  });

  describe("with legs that only meet at a point", () => {
    const tubes = [
      [0, 0.9, 0],
      [0, 0.6, -0.1],
      [0, 0.6, -0.05],
      [0, 0.9, 0],
      [0, 0.6, 0.1],
      [0, 0.6, 0.05],
    ] as const;
    const sides = ["shin_l", "shin_l", "shin_l", "shin_r", "shin_r", "shin_r"];

    it("swings each leg on its own", () => {
      expect(limbs(cutFigure(rigged(tubes, sides))).map(triangles)).toEqual([0, 0, 1, 1]);
    });
  });

  describe("with a thigh patch", () => {
    const thigh = [
      [0, 0.9, -0.1],
      [0, 0.7, -0.1],
      [0.1, 0.7, -0.1],
    ] as const;
    const shin = [
      [0, 0.7, -0.1],
      [0.1, 0.7, -0.1],
      [0, 0.4, -0.1],
    ] as const;
    const apart = shin.map(([x, y, z]) => [x, y - 0.1, z] as const);
    const bones = ["thigh_l", "thigh_l", "thigh_l", "shin_l", "shin_l", "shin_l"];

    it("swings it when it reaches the shin", () => {
      const parts = cutFigure(rigged([...thigh, ...shin], bones));
      expect(triangles(parts.legLeft)).toBe(2);
    });

    it("leaves it on the body when it floats", () => {
      const parts = cutFigure(rigged([...thigh, ...apart], bones));
      expect(triangles(parts.legLeft)).toBe(1);
      expect(triangles(parts.body)).toBe(1);
    });
  });

  describe.each(CROWD_FIGURES)("with the shipped %s", (name) => {
    it("keeps every triangle", async () => {
      const root = await shipped(name);
      const parts = cutFigure(root);
      const cut = [parts.body, ...limbs(parts)].reduce((sum, part) => sum + triangles(part), 0);
      expect(cut).toBe(shippedTriangles(root));
    });

    it("cuts two arms and two legs", async () => {
      const parts = cutFigure(await shipped(name));
      for (const limb of limbs(parts)) expect(triangles(limb)).toBeGreaterThan(10);
    });

    it("stands on the ground under the roof line", async () => {
      const { min, max } = box(wholeFigure(cutFigure(await shipped(name))));
      expect(min.y).toBeCloseTo(0, 1);
      expect(max.y).toBeGreaterThan(1.6);
      expect(max.y).toBeLessThanOrEqual(PASSENGER_HEIGHT + 0.005);
    });

    it("has shoulders above the bench back", async () => {
      const parts = cutFigure(await shipped(name));
      expect(parts.shoulderLeft.y).toBeGreaterThanOrEqual(PASSENGER_SHOULDER);
      expect(parts.shoulderLeft.z).toBeLessThan(0);
      expect(parts.shoulderRight.z).toBeGreaterThan(0);
    });

    it("draws the far figure whole", async () => {
      const root = await shipped(`${name}_far`);
      expect(triangles(wholeFigure(cutFigure(root)))).toBe(shippedTriangles(root));
    });
  });
});

describe("dressedPerson", () => {
  const hex = (colour: string) => new Color(colour).getHex();
  const looks = Array.from({ length: 400 }, (_, look) => look);
  const own = { skin: "#fdb56d", hair: "#ba245d", top: "#f2dde5", bottom: "#483f41" };
  const worn = {
    skin: hex(own.skin),
    hair: hex(own.hair),
    top: hex(own.top),
    bottom: hex(own.bottom),
  };

  it("dresses one person the same every time", () => {
    expect(dressedPerson(417, own)).toEqual(dressedPerson(417, own));
  });

  describe("with the figure's own colours", () => {
    const people = looks.map((look) => dressedPerson(look, own));
    const originals = people.filter((person) => person.top === worn.top);

    it("wears them about half the time", () => {
      expect(originals.length).toBeGreaterThan(160);
      expect(originals.length).toBeLessThan(240);
    });

    it("wears all four of them together", () => {
      for (const person of originals) expect(person).toEqual(worn);
    });

    it("picks the other looks from the palettes", () => {
      for (const person of people.filter((other) => other.top !== worn.top)) {
        expect(SKIN_TONES.map(hex)).toContain(person.skin);
        expect(NATURAL_HAIR.map(hex)).toContain(person.hair);
        expect(TOP_HEX.map(hex)).toContain(person.top);
        expect(BOTTOM_HEX.map(hex)).toContain(person.bottom);
      }
    });
  });

  describe("with a figure that has no hair zone", () => {
    it("gives its own look a natural hair colour", () => {
      const bald = { skin: own.skin, top: own.top, bottom: own.bottom };
      for (const person of looks.map((look) => dressedPerson(look, bald))) {
        expect(NATURAL_HAIR.map(hex)).toContain(person.hair);
      }
    });
  });

  describe("without own colours", () => {
    const people = looks.map((look) => dressedPerson(look, undefined));

    it("always picks from the palettes", () => {
      for (const person of people) expect(TOP_HEX.map(hex)).toContain(person.top);
    });

    it("varies neighbours in every zone", () => {
      for (const zone of ["skin", "hair", "top", "bottom"] as const) {
        expect(new Set(people.map((person) => person[zone])).size).toBeGreaterThanOrEqual(5);
      }
    });

    it("mixes the zones independently", () => {
      const pairs = new Set(people.map(({ skin, hair }) => `${skin}:${hair}`));
      expect(pairs.size).toBeGreaterThan(24);
    });
  });
});

describe("wholeFigure", () => {
  it("puts the limbs back on their joints", () => {
    const parts = cutFigure(
      rigged(
        [
          [0, 0.9, -0.1],
          [0, 0.5, -0.1],
          [0.1, 0.5, -0.1],
        ],
        ["shin_l", "shin_l", "shin_l"],
      ),
    );
    const { min, max } = box(wholeFigure(parts));
    expect(min.y).toBeCloseTo(0.5);
    expect(min.z).toBeCloseTo(-0.1);
    expect(max.y).toBeCloseTo(0.9);
  });
});
