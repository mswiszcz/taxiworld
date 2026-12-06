import { Color, Group, InstancedMesh, Matrix4, type Object3D } from "three";
import { defaultPersona, HAIR_COLORS, SKIN_TONES, type Persona } from "@taxiworld/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { skinnedMeshes } from "./figure.ts";
import { bakeSeated, RivalDrivers } from "./rivals.ts";
import { fixtureKit, twoToneKit } from "./testKit.ts";

const SEAT = new Matrix4().makeTranslation(4, 1, -2);

function rival(skin: number, hairColor: number): Persona {
  return { ...defaultPersona("male"), skin, hairColor };
}

function layers(parent: Object3D): InstancedMesh[] {
  return parent.children.filter((child) => child instanceof InstancedMesh);
}

function drawn(parent: Object3D): InstancedMesh[] {
  return layers(parent).filter((mesh) => mesh.visible);
}

function frame(rivals: RivalDrivers, personas: Persona[]): void {
  rivals.begin();
  for (const persona of personas) rivals.add(persona, SEAT);
  rivals.end();
}

async function loaded(
  personas: Persona[],
  kit = fixtureKit(),
  expected = 2,
): Promise<{ parent: Group; rivals: RivalDrivers }> {
  const parent = new Group();
  const rivals = new RivalDrivers(parent, kit);
  frame(rivals, personas);
  await vi.waitFor(() => expect(layers(parent)).toHaveLength(expected));
  frame(rivals, personas);
  return { parent, rivals };
}

function colorOf(parent: Object3D, name: string, index: number): string {
  const mesh = layers(parent).find((layer) => layer.geometry.name === name)!;
  return `#${mesh.getColorAt(index, new Color()).getHexString()}`;
}

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("RivalDrivers", () => {
  it("draws nothing before the kit loads", () => {
    const parent = new Group();
    frame(new RivalDrivers(parent, fixtureKit()), [rival(0, 0)]);
    expect(drawn(parent)).toEqual([]);
  });

  it("keeps meshes constant as rivals grow", async () => {
    const { parent, rivals } = await loaded([rival(0, 0)]);
    for (const count of [1, 5, 50]) {
      frame(
        rivals,
        Array.from({ length: count }, (_, index) => rival(index % 8, index % 10)),
      );
      expect(drawn(parent)).toHaveLength(2);
      expect(drawn(parent).map((mesh) => mesh.count)).toEqual([count, count]);
    }
  });

  it("tints skin and hair from the palettes", async () => {
    const { parent } = await loaded([rival(6, 9), rival(1, 4)]);
    expect(colorOf(parent, "body_base_male", 0)).toBe(SKIN_TONES[6]);
    expect(colorOf(parent, "body_base_male", 1)).toBe(SKIN_TONES[1]);
    expect(colorOf(parent, "hair_neat", 0)).toBe(HAIR_COLORS[9]);
    expect(colorOf(parent, "hair_neat", 1)).toBe(HAIR_COLORS[4]);
  });

  it("bakes the driver seated at the seat", async () => {
    const { parent } = await loaded([rival(0, 0)]);
    const body = layers(parent).find((layer) => layer.geometry.name === "body_base_male")!;
    body.geometry.computeBoundingBox();
    const box = body.geometry.boundingBox!;
    expect(box.max.y).toBeGreaterThan(0.85);
    expect(box.max.y).toBeLessThan(1);
    expect(box.max.x).toBeGreaterThan(0.4);
  });

  it("bakes without the file's shape keys", async () => {
    const kit = fixtureKit();
    const source = (await kit.model("body_base_male"))!;
    const keyed = skinnedMeshes(source).filter((mesh) => mesh.morphTargetInfluences);
    const saved = keyed.map((mesh) => mesh.morphTargetInfluences!);
    const baked = async (weight: number) => {
      keyed.forEach((mesh, index) => {
        mesh.morphTargetInfluences = saved[index]!.map(() => weight);
      });
      return (await bakeSeated(kit, "male"))[0]!.geometry.getAttribute("position").array;
    };
    const lit = await baked(1);
    const rest = await baked(0);
    keyed.forEach((mesh, index) => (mesh.morphTargetInfluences = saved[index]));
    expect(keyed.length).toBeGreaterThan(0);
    expect(lit).toEqual(rest);
  });

  it("bakes each layer once", async () => {
    const requested: string[] = [];
    const parent = new Group();
    const rivals = new RivalDrivers(parent, fixtureKit(requested));
    const personas = [rival(0, 0), rival(3, 5)];
    frame(rivals, personas);
    await vi.waitFor(() => expect(layers(parent)).toHaveLength(2));
    const baked = requested.length;
    for (let i = 0; i < 3; i++) frame(rivals, personas);
    expect(requested).toHaveLength(baked);
  });

  it("hides a layer nobody uses this frame", async () => {
    const { parent, rivals } = await loaded([rival(0, 0)]);
    frame(rivals, []);
    expect(drawn(parent)).toEqual([]);
  });

  it("skips a body whose file is missing", async () => {
    const parent = new Group();
    const rivals = new RivalDrivers(parent, fixtureKit());
    frame(rivals, [defaultPersona("female")]);
    await vi.waitFor(() => expect(console.warn).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
    frame(rivals, [defaultPersona("female")]);
    expect(layers(parent)).toEqual([]);
  });

  describe("with a two-material piece", () => {
    const twoTone = (personas: Persona[]) => loaded(personas, twoToneKit(), 3);

    it("adds one untinted detail layer", async () => {
      const { parent } = await twoTone([rival(0, 2)]);
      const names = layers(parent).map((layer) => layer.geometry.name);
      expect(names.sort()).toEqual(["body_base_male", "hair_neat", "hair_neat:detail"]);
      const detail = layers(parent).find((layer) => layer.geometry.name === "hair_neat:detail")!;
      expect(detail.instanceColor).toBeNull();
      expect(colorOf(parent, "hair_neat", 0)).toBe(HAIR_COLORS[2]);
    });

    it("keeps three meshes as rivals grow", async () => {
      const { parent, rivals } = await twoTone([rival(0, 0)]);
      for (const count of [1, 5, 50]) {
        frame(
          rivals,
          Array.from({ length: count }, (_, index) => rival(index % 8, index % 10)),
        );
        expect(drawn(parent).map((mesh) => mesh.count)).toEqual([count, count, count]);
      }
    });

    it("frees both parts on dispose", async () => {
      const { parent, rivals } = await twoTone([rival(0, 0)]);
      const disposed = vi.fn();
      for (const layer of layers(parent)) layer.geometry.addEventListener("dispose", disposed);
      rivals.dispose();
      expect(layers(parent)).toEqual([]);
      expect(disposed).toHaveBeenCalledTimes(3);
    });
  });

  it("removes every layer on dispose", async () => {
    const { parent, rivals } = await loaded([rival(0, 0)]);
    rivals.dispose();
    expect(layers(parent)).toEqual([]);
  });
});
