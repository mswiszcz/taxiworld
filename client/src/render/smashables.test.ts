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

function model(): Group {
  return new Group().add(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
}

const models = new Map(KINDS.map((kind) => [SMASHABLE_MODELS[kind].model, model()]));
const materials = {
  atlas: new MeshBasicMaterial(),
  pack: new MeshBasicMaterial(),
  vertex: new MeshBasicMaterial(),
};
const world = { hasSmashable: () => true, groundHeight: () => 0 };

function scaleAt(smashables: Smashables, kindOrder: number): number {
  const matrix = new Matrix4();
  (smashables.root.children[kindOrder] as InstancedMesh).getMatrixAt(0, matrix);
  return new Vector3().setFromMatrixScale(matrix).x;
}

describe("SMASHABLE_MODELS", () => {
  it("gives every smashable kind a loaded model", () => {
    for (const kind of KINDS) expect(CITY_MODELS).toContain(SMASHABLE_MODELS[kind].model);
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

  it("paints cones and barriers like the closure kit", () => {
    const smashables = new Smashables(props, world, models, materials, false);
    const byMaterial = smashables.root.children.map((child) => (child as InstancedMesh).material);
    expect(byMaterial.filter((material) => material === materials.vertex)).toHaveLength(2);
  });

  it("paints bins with the pack atlas", () => {
    const smashables = new Smashables(props, world, models, materials, false);
    expect((smashables.root.children[0] as InstancedMesh).material).toBe(materials.pack);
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
