import {
  BoxGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector3,
} from "three";
import { describe, expect, it } from "vitest";
import { SMASHABLE_RADIUS, type Prop, type SmashableKind } from "@taxiworld/shared";
import { CITY_MODELS } from "./cityView.ts";
import { SMASHABLE_MODELS, Smashables, setInstanceMatrix } from "./smashables.ts";

const KINDS = Object.keys(SMASHABLE_RADIUS) as SmashableKind[];
const MODEL_KINDS = Object.keys(SMASHABLE_MODELS) as (keyof typeof SMASHABLE_MODELS)[];

function model(): Group {
  return new Group().add(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
}

const models = new Map(MODEL_KINDS.map((kind) => [SMASHABLE_MODELS[kind].model, model()]));
const materials = {
  atlas: new MeshBasicMaterial(),
  pack: new MeshBasicMaterial(),
  plain: new MeshBasicMaterial(),
  sign: new MeshBasicMaterial(),
  roadEndSign: new MeshBasicMaterial(),
};
const world = { hasSmashable: () => true, groundHeight: () => 0 };

function scaleAt(smashables: Smashables, kindOrder: number): number {
  const matrix = new Matrix4();
  (smashables.root.children[kindOrder] as InstancedMesh).getMatrixAt(0, matrix);
  return new Vector3().setFromMatrixScale(matrix).x;
}

describe("SMASHABLE_MODELS", () => {
  it("gives every loaded smashable kind a model and covers every kind", () => {
    for (const kind of MODEL_KINDS) expect(CITY_MODELS).toContain(SMASHABLE_MODELS[kind].model);
    expect(KINDS).toContain("bump_sign");
    expect(KINDS).toContain("road_end_sign");
    expect(MODEL_KINDS).not.toContain("bump_sign");
    expect(MODEL_KINDS).not.toContain("road_end_sign");
  });
});

describe("Smashables", () => {
  const props: Prop[] = [
    { kind: "bin", position: [0, 0], heading: 0 },
    { kind: "cone", position: [10, 0], heading: 0 },
    { kind: "barrier", position: [20, 0], heading: 1 },
  ];

  for (const [index, kind] of [
    [0, "bin"],
    [1, "cone"],
    [2, "barrier"],
  ] as const) {
    describe(`with a ${kind}`, () => {
      const smashables = new Smashables(props, world, models, materials, false);

      it("hides it when broken and shows it when restored", () => {
        expect(scaleAt(smashables, index)).toBeCloseTo(1);
        smashables.setBroken(index, true);
        expect(scaleAt(smashables, index)).toBe(0);
        smashables.setBroken(index, false);
        expect(scaleAt(smashables, index)).toBeCloseTo(1);
      });
    });
  }

  it("paints bins, cones and barriers from the pack", () => {
    const smashables = new Smashables(props, world, models, materials, false);
    const byMaterial = smashables.root.children.map((child) => (child as InstancedMesh).material);
    expect(byMaterial).toEqual([materials.pack, materials.pack, materials.pack]);
  });

  describe("with a bump sign", () => {
    const signProps: Prop[] = [{ kind: "bump_sign", position: [0, 0], heading: 0 }];
    const smashables = new Smashables(signProps, world, models, materials, false);

    it("renders a plain body and a textured face", () => {
      expect(smashables.root.children).toHaveLength(2);
      expect(smashables.root.children.map((child) => (child as InstancedMesh).material)).toEqual([
        materials.plain,
        materials.sign,
      ]);
    });

    it("hides both parts when broken and shows them when restored", () => {
      smashables.setBroken(0, true);
      expect(scaleAt(smashables, 0)).toBe(0);
      expect(scaleAt(smashables, 1)).toBe(0);
      smashables.setBroken(0, false);
      expect(scaleAt(smashables, 0)).toBeCloseTo(1);
      expect(scaleAt(smashables, 1)).toBeCloseTo(1);
    });
  });

  describe("with a road end warning sign", () => {
    const signProps: Prop[] = [{ kind: "road_end_sign", position: [0, 0], heading: 0 }];
    const smashables = new Smashables(signProps, world, models, materials, false);

    it("renders a plain body and the road-end sign texture", () => {
      expect(smashables.root.children).toHaveLength(2);
      expect(smashables.root.children.map((child) => (child as InstancedMesh).material)).toEqual([
        materials.plain,
        materials.roadEndSign,
      ]);
    });
  });
});

describe("setInstanceMatrix", () => {
  describe("when one prop slot changes", () => {
    it("uploads only that instance", () => {
      const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 10);
      setInstanceMatrix(mesh, 3, new Matrix4().makeScale(0, 0, 0));
      expect(mesh.instanceMatrix.updateRanges).toEqual([{ start: 48, count: 16 }]);
      expect(mesh.instanceMatrix.version).toBe(1);
    });
  });
});
