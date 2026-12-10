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
import { PASSENGER_HEIGHT, PASSENGER_HIP, PASSENGER_SHOULDER } from "../crowd.ts";
import { RIG_BONES, rigJoints } from "./crowdRig.ts";
import {
  CROWD_BODY,
  CROWD_BOTTOMS,
  CROWD_FACES,
  CROWD_HEADWEAR,
  CROWD_PARTS,
  CROWD_TOPS,
} from "./library.ts";
import {
  BOTTOM_HEX,
  HEADWEAR_HEX,
  NATURAL_HAIR,
  PEDESTRIAN_VARIANTS,
  TOP_HEX,
  ZONE,
  crowdOutfit,
  dressedPerson,
  skinnedFigure,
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
  return geometry.getIndex()!.count / 3;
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

function values(geometry: BufferGeometry, name: string): number[] {
  return Array.from(geometry.getAttribute(name).array).map(
    (value) => Math.round(value * 1e4) / 1e4,
  );
}

const BONES = [
  ["hips", [0, 1, 0]],
  ["upper_arm_l", [0, 1.4, -0.2]],
  ["shin_r", [0, 0.5, 0.1]],
] as const;
const CORNERS = [
  [0, 1.4, -0.2],
  [0, 1.2, -0.3],
  [0, 1.3, -0.1],
] as const;

function rigged(weights: readonly (readonly [string, number, string, number])[]) {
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
  geometry.setAttribute("position", new Float32BufferAttribute(CORNERS.flat(), 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(CORNERS.length * 2, 2));
  geometry.setAttribute(
    "skinIndex",
    new Uint16BufferAttribute(
      weights.flatMap(([first, , second]) => [names.indexOf(first), names.indexOf(second), 0, 0]),
      4,
    ),
  );
  geometry.setAttribute(
    "skinWeight",
    new Float32BufferAttribute(
      weights.flatMap(([, share, , rest]) => [share, rest, 0, 0]),
      4,
    ),
  );
  const mesh = new SkinnedMesh(geometry, new MeshStandardMaterial({ name: "top" }));
  mesh.position.set(0, 0.5, 0);
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(skeleton);
  return root;
}

const LEG_BONES = ["hips", "thigh_l", "thigh_r", "shin_l", "shin_r"];

function legged(
  corners: readonly (readonly [number, number, number])[],
  bones: readonly string[],
  zone = "bottom",
) {
  const root = new Group();
  const skeleton = new Skeleton(
    LEG_BONES.map((name) => {
      const bone = new Bone();
      bone.name = name;
      root.add(bone);
      return bone;
    }),
  );
  root.updateMatrixWorld(true);
  skeleton.calculateInverses();
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(corners.flat(), 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(corners.length * 2, 2));
  geometry.setAttribute(
    "skinIndex",
    new Uint16BufferAttribute(
      bones.flatMap((bone) => [LEG_BONES.indexOf(bone), 0, 0, 0]),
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
  const mesh = new SkinnedMesh(geometry, new MeshStandardMaterial({ name: zone }));
  root.add(mesh);
  mesh.bind(skeleton);
  return root;
}

const column = (name: string) => RIG_BONES.indexOf(name);

describe("skinnedFigure", () => {
  const rigid = [
    ["hips", 1, "hips", 0],
    ["hips", 1, "hips", 0],
    ["hips", 1, "hips", 0],
  ] as const;

  describe("with a mesh placed under the figure", () => {
    it("stores the vertices where they stand", () => {
      expect(box(skinnedFigure(rigged(rigid), 0)).max.y).toBeCloseTo(1.9);
    });

    it("marks the vertices with their zone", () => {
      expect(values(skinnedFigure(rigged(rigid), 0), "zone")).toEqual([
        ZONE.top,
        ZONE.top,
        ZONE.top,
      ]);
    });

    it("keeps the triangle", () => {
      expect(triangles(skinnedFigure(rigged(rigid), 0))).toBe(1);
    });

    it("assigns ground-contact AO from foot to waist", () => {
      const root = legged(
        [
          [0, 0, 0],
          [0, 0.325, 0],
          [0, 1.0, 0],
        ],
        ["hips", "hips", "hips"],
      );
      const ao = values(skinnedFigure(root, 0), "ao");
      expect(ao[0]).toBeCloseTo(0.78);
      expect(ao[1]).toBeCloseTo(0.89);
      expect(ao[2]).toBeCloseTo(1.0);
    });
  });

  describe("with a vertex held by two bones", () => {
    const shared = [["shin_r", 0.25, "upper_arm_l", 0.75], rigid[0], rigid[0]] as const;

    it("puts the stronger bone first", () => {
      const skin = values(skinnedFigure(rigged(shared), 0), "skin").slice(0, 4);
      expect(skin).toEqual([column("upper_arm_l"), column("shin_r"), 0.75, 0.25]);
    });

    it("gives a rigid vertex all its weight", () => {
      const skin = values(skinnedFigure(rigged(shared), 0), "skin").slice(4, 8);
      expect(skin.slice(2)).toEqual([1, 0]);
    });
  });

  describe("with the third figure of the crowd", () => {
    it("points at that figure's bone columns", () => {
      const skin = values(skinnedFigure(rigged(rigid), 2), "skin");
      expect(skin[0]).toBe(2 * RIG_BONES.length + column("hips"));
    });
  });

  describe("with a skirt across both legs", () => {
    const panels = [
      [0, 0.9, -0.1],
      [0, 0.6, -0.1],
      [0, 0.6, 0],
      [0, 0.6, 0],
      [0, 0.9, 0.1],
      [0, 0.9, -0.1],
    ] as const;
    const sides = ["shin_l", "shin_l", "shin_l", "shin_r", "shin_r", "shin_r"];
    function pack() {
      const root = legged(panels.slice(0, 3), sides.slice(0, 3), "pack");
      for (const mesh of legged(panels, sides).children.filter((c) => c instanceof SkinnedMesh)) {
        root.add(mesh);
      }
      return skinnedFigure(root, 0);
    }

    it("tints only its garments", () => {
      expect(values(pack(), "zone")).toEqual([
        ...new Array<number>(3).fill(ZONE.detail),
        ...new Array<number>(6).fill(ZONE.bottom),
      ]);
    });

    it("keeps the authored weights", () => {
      const skin = values(pack(), "skin");
      expect([skin.slice(3 * 4, 4 * 4), skin.slice(6 * 4, 7 * 4)]).toEqual([
        [column("shin_l"), column("shin_l"), 1, 0],
        [column("shin_r"), column("shin_r"), 1, 0],
      ]);
    });
  });

  describe.each(CROWD_PARTS)("with the shipped %s", (name) => {
    it("loads with every crowd rig bone", async () => {
      expect(rigJoints(await shipped(name))).toHaveLength(RIG_BONES.length);
    });

    it("keeps every triangle", async () => {
      const root = await shipped(name);
      expect(triangles(skinnedFigure(root, 0))).toBe(shippedTriangles(root));
    });

    it("rests its hips just above the seat", async () => {
      const hips = rigJoints(await shipped(name))![RIG_BONES.indexOf("hips")]!.y;
      expect(hips).toBeGreaterThan(PASSENGER_HIP);
      expect(hips).toBeLessThan(PASSENGER_HIP + 0.1);
    });

    it("has shoulders above the bench back", async () => {
      const joints = rigJoints(await shipped(name))!;
      const left = joints[column("upper_arm_l")]!;
      expect(left.y).toBeGreaterThanOrEqual(PASSENGER_SHOULDER);
      expect(left.z).toBeLessThan(0);
      expect(joints[column("upper_arm_r")]!.z).toBeGreaterThan(0);
    });

    it("carries baked vertex colours and AO", async () => {
      const geometry = skinnedFigure(await shipped(name), 0);
      const colors = values(geometry, "color");
      const ao = values(geometry, "ao");
      expect(colors.length).toBe(geometry.getAttribute("position").count * 3);
      expect(colors.every((v) => v >= 0 && v <= 1)).toBe(true);
      expect(ao.every((v) => v >= 0.5 && v <= 1)).toBe(true);
    });

    it("holds no vertex with more than two bones", async () => {
      const root = await shipped(name);
      root.traverse((object) => {
        if (!(object instanceof SkinnedMesh)) return;
        const weights = object.geometry.getAttribute("skinWeight");
        for (let vertex = 0; vertex < weights.count; vertex++) {
          expect(weights.getZ(vertex) + weights.getW(vertex)).toBe(0);
        }
      });
    });

    it("shares its skeleton with the far part", async () => {
      const far = rigJoints(await shipped(`${name}_far`))!;
      const near = rigJoints(await shipped(name))!;
      expect(far.map((joint) => joint.toArray())).toEqual(near.map((joint) => joint.toArray()));
    });
  });

  describe.each(CROWD_BOTTOMS)("with the shipped bottom %s", (bottom) => {
    it("keeps both legs on their own bones", async () => {
      const skin = values(skinnedFigure(await shipped(bottom), 0), "skin");
      for (const bone of ["thigh_l", "thigh_r", "shin_l", "shin_r"]) {
        const own = skin.filter((value, at) => at % 4 === 0 && value === column(bone));
        expect(own.length).toBeGreaterThan(3);
      }
    });

    it("stands flat on the ground", async () => {
      const { min } = box(skinnedFigure(await shipped(bottom), 0));
      expect(min.y).toBeCloseTo(0, 2);
    });
  });

  describe.each(CROWD_HEADWEAR)("with shipped headwear %s", (headwear) => {
    it("fits under the cab roof line above the body", async () => {
      const { max } = box(skinnedFigure(await shipped(headwear), 0));
      expect(max.y).toBeLessThanOrEqual(PASSENGER_HEIGHT + 0.005);
      expect(max.y).toBeGreaterThan(1.6);
    });
  });

  it("covers all modular outfits and maps pickup showcase to backpack + jeans + spiky", () => {
    expect(PEDESTRIAN_VARIANTS).toBe(
      CROWD_TOPS.length * CROWD_BOTTOMS.length * CROWD_HEADWEAR.length,
    );
    expect(crowdOutfit(2)).toEqual({
      top: "ped_top_backpack",
      bottom: "ped_bottom_jeans",
      headwear: "ped_head_spiky",
    });
    expect(CROWD_PARTS).toContain(CROWD_BODY);
  });
});

describe("dressedPerson", () => {
  const hex = (colour: string) => new Color(colour).getHex();
  const looks = Array.from({ length: 400 }, (_, look) => look);
  const people = looks.map((look) => dressedPerson(look));
  const apart = (a: number, b: number) =>
    Math.hypot(...[16, 8, 0].map((shift) => ((a >> shift) & 255) - ((b >> shift) & 255)));

  it("dresses one person the same every time", () => {
    expect(dressedPerson(417)).toEqual(dressedPerson(417));
  });

  it("picks every zone from the palettes", () => {
    for (const person of people) {
      expect(SKIN_TONES.map(hex)).toContain(person.skin);
      expect(NATURAL_HAIR.map(hex)).toContain(person.hair);
      expect(TOP_HEX.map(hex)).toContain(person.top);
      expect(BOTTOM_HEX.map(hex)).toContain(person.bottom);
      expect(HEADWEAR_HEX.map(hex)).toContain(person.headwear);
    }
  });

  it("never dresses the top in the skin's colour", () => {
    expect(Math.min(...people.map(({ skin, top }) => apart(skin, top)))).toBeGreaterThan(55);
  });

  it("never dresses the bottom in the skin's colour", () => {
    expect(Math.min(...people.map(({ skin, bottom }) => apart(skin, bottom)))).toBeGreaterThan(55);
  });

  it("never matches the top to the bottom", () => {
    expect(Math.min(...people.map(({ top, bottom }) => apart(top, bottom)))).toBeGreaterThan(25);
  });

  it("still wears every top of the palette", () => {
    expect(new Set(people.map(({ top }) => top)).size).toBe(TOP_HEX.length);
  });

  it("varies neighbours in every zone", () => {
    for (const zone of ["skin", "hair", "top", "bottom", "headwear"] as const) {
      expect(new Set(people.map((person) => person[zone])).size).toBeGreaterThanOrEqual(5);
    }
    expect(new Set(people.map((person) => person.face)).size).toBe(CROWD_FACES.length);
  });

  it("mixes the zones independently", () => {
    const pairs = new Set(people.map(({ skin, hair }) => `${skin}:${hair}`));
    expect(pairs.size).toBeGreaterThan(24);
  });
});
