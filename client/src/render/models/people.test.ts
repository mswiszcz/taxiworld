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
  Triangle,
  Uint16BufferAttribute,
  Vector3,
  type Object3D,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { describe, expect, it } from "vitest";
import { SKIN_TONES } from "@taxiworld/shared";
import { PASSENGER_HEIGHT, PASSENGER_HIP, PASSENGER_SHOULDER } from "../crowd.ts";
import { RIG_BONES, rigJoints } from "./crowdRig.ts";
import { CROWD_FIGURES } from "./library.ts";
import { CROWD_FACES } from "./crowdFaces.ts";
import {
  BOTTOM_HEX,
  NATURAL_HAIR,
  TOP_HEX,
  ZONE,
  crowdFace,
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

    it("hangs it between the two thighs", () => {
      const skin = values(skinnedFigure(legged(panels, sides), 0), "skin");
      for (let vertex = 0; vertex < 6; vertex++) {
        expect(skin.slice(vertex * 4, vertex * 4 + 4)).toEqual([
          column("thigh_l"),
          column("thigh_r"),
          0.5,
          0.5,
        ]);
      }
    });
  });

  describe("with a skirt in one shell with the legs", () => {
    const legs = [
      [0, 0.9, -0.1],
      [0, 0.5, -0.1],
      [0.1, 0.5, -0.1],
      [0, 0.5, -0.1],
      [0.1, 0.5, -0.1],
      [0, 0.1, -0.1],
      [0, 0.9, 0.1],
      [0, 0.5, 0.1],
      [0.1, 0.5, 0.1],
      [0, 0.5, 0.1],
      [0.1, 0.5, 0.1],
      [0, 0.1, 0.1],
    ] as const;
    const legBones = [
      ...["thigh_l", "thigh_l", "thigh_l", "shin_l", "shin_l", "shin_l"],
      ...["thigh_r", "thigh_r", "thigh_r", "shin_r", "shin_r", "shin_r"],
    ];
    const skirt = [
      [0, 0.9, -0.1],
      [0, 0.5, -0.1],
      [0, 0.9, 0.1],
      [0, 0.9, 0.1],
      [0, 0.5, -0.1],
      [0, 0.5, 0.1],
    ] as const;
    const skirtBones = ["thigh_l", "thigh_l", "thigh_l", "thigh_r", "thigh_r", "thigh_r"];

    function shell() {
      const root = legged(legs, legBones, "skin");
      for (const mesh of legged(skirt, skirtBones).children.filter(
        (c) => c instanceof SkinnedMesh,
      )) {
        root.add(mesh);
      }
      return values(skinnedFigure(root, 0), "skin");
    }

    it("keeps each leg on its own bone", () => {
      const skin = shell();
      expect([skin[3 * 4], skin[9 * 4]]).toEqual([column("shin_l"), column("shin_r")]);
    });

    it("hangs the skirt between the thighs", () => {
      expect(shell().slice(12 * 4, 13 * 4)).toEqual([
        column("thigh_l"),
        column("thigh_r"),
        0.5,
        0.5,
      ]);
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

    it("leaves each leg on its own bone", () => {
      const skin = values(skinnedFigure(legged(tubes, sides), 0), "skin");
      expect([skin[0], skin[12]]).toEqual([column("shin_l"), column("shin_r")]);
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

    it("swings it with the leg it reaches down", () => {
      const skin = values(skinnedFigure(legged([...thigh, ...shin], bones), 0), "skin");
      expect(skin.slice(0, 4)).toEqual([column("thigh_l"), column("thigh_l"), 1, 0]);
    });

    it("hangs it between the thighs when it floats", () => {
      const skin = values(skinnedFigure(legged([...thigh, ...apart], bones), 0), "skin");
      expect(skin.slice(0, 4)).toEqual([column("thigh_l"), column("thigh_r"), 0.5, 0.5]);
    });
  });

  describe.each(CROWD_FIGURES)("with the shipped %s", (name) => {
    it("keeps every triangle", async () => {
      const root = await shipped(name);
      expect(triangles(skinnedFigure(root, 0))).toBe(shippedTriangles(root));
    });

    it("keeps both legs on their own bones", async () => {
      const skin = values(skinnedFigure(await shipped(name), 0), "skin");
      for (const bone of ["thigh_l", "thigh_r", "shin_l", "shin_r"]) {
        const own = skin.filter((value, at) => at % 4 === 0 && value === column(bone));
        expect(own.length).toBeGreaterThan(5);
      }
    });

    it("rests its hips just above the seat", async () => {
      const hips = rigJoints(await shipped(name))![RIG_BONES.indexOf("hips")]!.y;
      expect(hips).toBeGreaterThan(PASSENGER_HIP);
      expect(hips).toBeLessThan(PASSENGER_HIP + 0.1);
    });

    it("stands on the ground under the roof line", async () => {
      const { min, max } = box(skinnedFigure(await shipped(name), 0));
      expect(min.y).toBeCloseTo(0, 1);
      expect(max.y).toBeGreaterThan(1.6);
      expect(max.y).toBeLessThanOrEqual(PASSENGER_HEIGHT + 0.005);
    });

    it("has shoulders above the bench back", async () => {
      const joints = rigJoints(await shipped(name))!;
      const left = joints[column("upper_arm_l")]!;
      expect(left.y).toBeGreaterThanOrEqual(PASSENGER_SHOULDER);
      expect(left.z).toBeLessThan(0);
      expect(joints[column("upper_arm_r")]!.z).toBeGreaterThan(0);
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

    it("shares its skeleton with the far figure", async () => {
      const far = rigJoints(await shipped(`${name}_far`))!;
      const near = rigJoints(await shipped(name))!;
      expect(far.map((joint) => joint.toArray())).toEqual(near.map((joint) => joint.toArray()));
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

  describe("without colours of its own", () => {
    const people = looks.map((look) => dressedPerson(look, undefined));
    const apart = (a: number, b: number) =>
      Math.hypot(...[16, 8, 0].map((shift) => ((a >> shift) & 255) - ((b >> shift) & 255)));

    it("never dresses the top in the skin's colour", () => {
      expect(Math.min(...people.map(({ skin, top }) => apart(skin, top)))).toBeGreaterThan(55);
    });

    it("never dresses the bottom in the skin's colour", () => {
      expect(Math.min(...people.map(({ skin, bottom }) => apart(skin, bottom)))).toBeGreaterThan(
        55,
      );
    });

    it("never matches the top to the bottom", () => {
      expect(Math.min(...people.map(({ top, bottom }) => apart(top, bottom)))).toBeGreaterThan(25);
    });

    it("still wears every top of the palette", () => {
      expect(new Set(people.map(({ top }) => top)).size).toBe(TOP_HEX.length);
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

const LOOKS = Array.from({ length: 1024 }, (_, look) => look);
const faceOf = (packed: number) => packed % CROWD_FACES.faces;
const facialHairOf = (packed: number) => Math.floor(packed / CROWD_FACES.faces) - 1;
const MALE = CROWD_FIGURES.flatMap((name, variant) => (name.endsWith("_man") ? [variant] : []));
const FEMALE = CROWD_FIGURES.flatMap((name, variant) => (name.endsWith("_man") ? [] : [variant]));

describe("crowdFace", () => {
  it("is stable for a look", () => {
    expect(LOOKS.map((look) => crowdFace(2, look))).toEqual(
      LOOKS.map((look) => crowdFace(2, look)),
    );
  });

  it("does not depend on the figure", () => {
    const faces = CROWD_FIGURES.map((_, variant) =>
      LOOKS.map((look) => faceOf(crowdFace(variant, look))),
    );
    for (const other of faces) expect(other).toEqual(faces[0]);
  });

  it("spreads the looks over every face", () => {
    const counts = new Array<number>(CROWD_FACES.faces).fill(0);
    for (const look of LOOKS) counts[faceOf(crowdFace(0, look))]!++;
    const fair = LOOKS.length / CROWD_FACES.faces;
    expect(Math.min(...counts)).toBeGreaterThan(0);
    expect(Math.max(...counts)).toBeLessThanOrEqual(2 * fair);
  });

  describe("with copies of one figure", () => {
    it("gives neighbours different faces", () => {
      const faces = new Set(LOOKS.slice(0, 16).map((look) => faceOf(crowdFace(0, look))));
      expect(faces.size).toBeGreaterThanOrEqual(8);
    });
  });

  describe("with a female figure", () => {
    it("never adds facial hair", () => {
      for (const variant of FEMALE) {
        for (const look of LOOKS) expect(facialHairOf(crowdFace(variant, look))).toBe(-1);
      }
    });
  });

  describe("with a male figure", () => {
    it("adds every facial hair to some", () => {
      for (const variant of MALE) {
        const kinds = new Set(LOOKS.map((look) => facialHairOf(crowdFace(variant, look))));
        expect(kinds.size).toBe(CROWD_FACES.facialHair + 1);
      }
    });
  });
});

const HEAD_BONES = ["hips", "head"];
const EYE_SPREADS = [0.17, 0.21];

function headed(corners: readonly (readonly [number, number, number])[], zone: string) {
  const root = new Group();
  const skeleton = new Skeleton(
    HEAD_BONES.map((name) => {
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
      corners.flatMap(() => [1, 0, 0, 0]),
      4,
    ),
  );
  geometry.setAttribute(
    "skinWeight",
    new Float32BufferAttribute(
      corners.flatMap(() => [1, 0, 0, 0]),
      4,
    ),
  );
  const mesh = new SkinnedMesh(geometry, new MeshStandardMaterial({ name: zone }));
  root.add(mesh);
  mesh.bind(skeleton);
  return mesh;
}

describe("skinnedFigure face map", () => {
  const front = [
    [0.1, 1.5, -0.1],
    [0.1, 1.7, 0],
    [0.1, 1.5, 0.1],
  ] as const;
  const back = front.map(([x, y, z]) => [-x, y, -z] as const);

  function mapped(...meshes: SkinnedMesh[]): number[] {
    const root = new Group();
    for (const mesh of meshes) root.add(mesh.parent!);
    return values(skinnedFigure(root, 0), "faceMap");
  }

  describe("with skin on the front of the head", () => {
    it("marks it for the face", () => {
      const map = mapped(headed(front, "skin"), headed(back, "skin"));
      expect([map[2], map[5], map[8]]).toEqual([1, 1, 1]);
    });

    it("paints the back of the head plain", () => {
      const map = mapped(headed(front, "skin"), headed(back, "skin"));
      expect([map[11], map[14], map[17]]).toEqual([0.5, 0.5, 0.5]);
    });

    it("centres the face on the head", () => {
      const map = mapped(headed(front, "skin"), headed(back, "skin"));
      expect(map[3]).toBeCloseTo(0.5);
    });
  });

  describe("with hair over the forehead", () => {
    it("keeps the hair out of the face", () => {
      const hair = front.map(([x, y, z]) => [x + 0.01, y + 0.05, z] as const);
      const map = mapped(headed(front, "skin"), headed(back, "skin"), headed(hair, "hair"));
      expect([map[20], map[23], map[26]]).toEqual([0, 0, 0]);
    });
  });

  describe("with painted marks on the face", () => {
    it("paints over them", () => {
      const marks = front.map(([x, y, z]) => [x, y - 0.02, z * 0.5] as const);
      const map = mapped(headed(front, "skin"), headed(back, "skin"), headed(marks, "detail"));
      expect(Math.min(map[20]!, map[23]!, map[26]!)).toBeGreaterThan(0);
    });
  });

  describe("with sunglasses pushed up on the hair", () => {
    it("keeps them out of the face", () => {
      const glasses = front.map(([x, y, z]) => [x, y + 0.3, z * 0.5] as const);
      const map = mapped(headed(front, "skin"), headed(back, "skin"), headed(glasses, "detail"));
      expect([map[20], map[23], map[26]]).toEqual([0, 0, 0]);
    });
  });

  describe("with wide cheeks beside a narrow face", () => {
    const quad = (a: Corner, b: Corner, c: Corner, d: Corner) => [a, b, c, a, c, d];
    const cheeks = (side: number): Corner[] =>
      quad(
        [0.1, 1.4, side * 0.04],
        [0.1, 1.6, side * 0.04],
        [-0.05, 1.6, side * 0.14],
        [-0.05, 1.4, side * 0.14],
      );
    const face = quad([0.1, 1.4, -0.04], [0.1, 1.6, -0.04], [0.1, 1.6, 0.04], [0.1, 1.4, 0.04]);
    const shell = () =>
      skinnedFigure(
        [face, cheeks(-1), cheeks(1), face.map(([, y, z]) => [-0.3, y, z] as Corner)].reduce(
          (root, corners) => root.add(headed(corners, "skin").parent!),
          new Group(),
        ),
        0,
      );

    it("puts both eyes on the narrow face", () => {
      const geometry = shell();
      for (const spread of EYE_SPREADS) {
        for (const [z] of eyes(geometry, spread)) expect(Math.abs(z)).toBeLessThan(0.04);
      }
    });

    it("keeps the face off the cheeks", () => {
      const map = values(shell(), "faceMap");
      expect(map.filter((_, at) => at % 3 === 2).slice(6, 18)).toEqual(new Array(12).fill(0.5));
    });
  });

  describe.each(CROWD_FIGURES)("with the shipped %s", (name) => {
    const built = shipped(name).then((root) => ({
      centre: rigJoints(root)![column("head")]!.z,
      geometry: skinnedFigure(root, 0),
    }));

    it("puts both eyes on the front", async () => {
      const { geometry } = await built;
      for (const spread of EYE_SPREADS) {
        for (const [z, y] of eyes(geometry, spread)) {
          expect(frontmost(geometry, z, y)).toBeGreaterThanOrEqual(Math.cos((35 * Math.PI) / 180));
        }
      }
    });

    it("centres the eyes on the head", async () => {
      const { centre, geometry } = await built;
      const [left, right] = eyes(geometry, EYE_SPREADS[0]!).map(([z]) => z);
      expect(Math.abs((left! + right!) / 2 - centre)).toBeLessThan(0.1 * faceWidth(geometry));
    });
  });
});

type Corner = readonly [number, number, number];

function faceRect(geometry: BufferGeometry) {
  const position = geometry.getAttribute("position");
  const face = geometry.getAttribute("faceMap");
  const across = (axis: "z" | "y", read: "getX" | "getY") => {
    const value = axis === "z" ? "getZ" : "getY";
    const first = 0;
    let other = 1;
    while (Math.abs(position[value](other) - position[value](first)) < 1e-3) other++;
    const scale =
      (position[value](first) - position[value](other)) / (face[read](other) - face[read](first));
    return { start: position[value](first) + face[read](first) * scale, scale };
  };
  return { z: across("z", "getX"), y: across("y", "getY") };
}

function faceWidth(geometry: BufferGeometry): number {
  return faceRect(geometry).z.scale;
}

function eyes(geometry: BufferGeometry, spread: number): [number, number][] {
  const { z, y } = faceRect(geometry);
  const height = y.start - CROWD_FACES.eyeLine * y.scale;
  return [0.5 - spread, 0.5 + spread].map((u) => [z.start - u * z.scale, height]);
}

function frontmost(geometry: BufferGeometry, z: number, y: number): number {
  const position = geometry.getAttribute("position");
  const skin = geometry.getAttribute("skin");
  const index = geometry.getIndex()!;
  const head = column("head");
  const at = (vertex: number) => new Vector3().fromBufferAttribute(position, vertex);
  const centre = new Vector3();
  let corners = 0;
  for (let k = 0; k < index.count; k++) {
    if (skin.getX(index.getX(k)) !== head) continue;
    centre.add(at(index.getX(k)));
    corners++;
  }
  centre.divideScalar(corners);
  let best = { depth: -Infinity, facing: -1 };
  for (let k = 0; k < index.count; k += 3) {
    const vertices = [0, 1, 2].map((j) => index.getX(k + j));
    if (!vertices.every((vertex) => skin.getX(vertex) === head)) continue;
    const [a, b, c] = vertices.map(at) as [Vector3, Vector3, Vector3];
    const flat = new Triangle(
      new Vector3(0, a.y, a.z),
      new Vector3(0, b.y, b.z),
      new Vector3(0, c.y, c.z),
    );
    const weights = flat.getBarycoord(new Vector3(0, y, z), new Vector3());
    if (!weights || Math.min(weights.x, weights.y, weights.z) < -1e-9) continue;
    const depth = a.x * weights.x + b.x * weights.y + c.x * weights.z;
    if (depth <= best.depth) continue;
    const normal = new Triangle(a, b, c).getNormal(new Vector3());
    const middle = a.clone().add(b).add(c).divideScalar(3).sub(centre);
    best = { depth, facing: normal.x * (Math.sign(normal.dot(middle)) || 1) };
  }
  return best.facing;
}
