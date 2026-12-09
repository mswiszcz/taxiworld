import {
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  type MeshStandardMaterial,
  type Object3D,
} from "three";
import {
  CLOTHING_COLORS,
  HAIR_COLORS,
  SKIN_TONES,
  defaultPersona,
  type Persona,
} from "@taxiworld/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ZONE_NEUTRAL } from "./kit.ts";
import { bakeSeated, RivalDrivers } from "./rivals.ts";
import { FIXTURE_ATLAS, fixtureKit, packKit, twoToneKit } from "./testKit.ts";

const SEAT = new Matrix4().makeTranslation(4, 1, -2);

function rival(skin: number, hairColor: number, topColor = 0): Persona {
  return { ...defaultPersona("male"), skin, hairColor, topColor };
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
  expected = 3,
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
      expect(drawn(parent)).toHaveLength(3);
      expect(drawn(parent).map((mesh) => mesh.count)).toEqual([count, count, count]);
    }
  });

  it("tints skin and hair from the palettes with compensated neutral material", async () => {
    const { parent } = await loaded([rival(6, 9), rival(1, 4)]);
    expect(colorOf(parent, "body_base_male", 0)).toBe(SKIN_TONES[6]);
    expect(colorOf(parent, "body_base_male", 1)).toBe(SKIN_TONES[1]);
    expect(colorOf(parent, "hair_m_01", 0)).toBe(HAIR_COLORS[9]);
    expect(colorOf(parent, "hair_m_01", 1)).toBe(HAIR_COLORS[4]);

    const hair = layers(parent).find((layer) => layer.geometry.name === "hair_m_01")!;
    const mat = hair.material as MeshStandardMaterial;
    expect(mat.map).toBe(FIXTURE_ATLAS);
    expect(mat.color.getHexString()).toBe(new Color().setScalar(1 / ZONE_NEUTRAL).getHexString());

    const bodyDetail = layers(parent).find(
      (layer) => layer.geometry.name === "body_base_male:detail",
    )!;
    expect(bodyDetail.instanceColor).toBeNull();
    expect((bodyDetail.material as MeshStandardMaterial).color.getHexString()).toBe("ffffff");
    expect((bodyDetail.material as MeshStandardMaterial).map).toBe(FIXTURE_ATLAS);
  });

  it("bakes the driver seated at the seat", async () => {
    const { parent } = await loaded([rival(0, 0)]);
    const body = layers(parent).find((layer) => layer.geometry.name === "body_base_male")!;
    body.geometry.computeBoundingBox();
    const box = body.geometry.boundingBox!;
    expect(box.max.y).toBeGreaterThan(0.85);
    expect(box.max.y).toBeLessThan(1);
    expect(box.max.x).toBeGreaterThan(0.12);

    const topParts = await bakeSeated(packKit(), "male", "top_casual");
    const topSkin = topParts.find((part) => part.bucket === "skin")!;
    topSkin.geometry.computeBoundingBox();
    expect(topSkin.geometry.boundingBox!.max.x).toBeGreaterThan(0.35);
    for (const part of topParts) part.geometry.dispose();
  });

  it("bakes each layer once", async () => {
    const requested: string[] = [];
    const parent = new Group();
    const rivals = new RivalDrivers(parent, fixtureKit(requested));
    const personas = [rival(0, 0), rival(3, 5)];
    frame(rivals, personas);
    await vi.waitFor(() => expect(layers(parent)).toHaveLength(3));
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

  it("skips hair when a rival wears a hat with hidesHair and tints topColor", async () => {
    const hatted: Persona = {
      ...rival(2, 4, 9),
      wear: { ...defaultPersona("male").wear, hat: "hat_cap_01" },
    };
    const requested: string[] = [];
    const parent = new Group();
    const rivals = new RivalDrivers(parent, packKit(requested));
    frame(rivals, [hatted]);
    await vi.waitFor(() =>
      expect(layers(parent).some((layer) => layer.geometry.name === "top_casual")).toBe(true),
    );
    frame(rivals, [hatted]);
    expect(requested).toContain("hat_cap_01");
    expect(requested).not.toContain("hair_m_01");
    expect(layers(parent).some((layer) => layer.geometry.name.startsWith("hat_cap_01"))).toBe(true);
    expect(colorOf(parent, "top_casual", 0)).toBe(CLOTHING_COLORS[9]);
  });

  describe("with a two-material piece", () => {
    const twoTone = (personas: Persona[]) => loaded(personas, twoToneKit(), 4);

    it("adds one untinted detail layer", async () => {
      const { parent } = await twoTone([rival(0, 2)]);
      const names = layers(parent).map((layer) => layer.geometry.name);
      expect(names.sort()).toEqual([
        "body_base_male",
        "body_base_male:detail",
        "hair_m_01",
        "hair_m_01:detail",
      ]);
      const detail = layers(parent).find((layer) => layer.geometry.name === "hair_m_01:detail")!;
      expect(detail.instanceColor).toBeNull();
      expect(colorOf(parent, "hair_m_01", 0)).toBe(HAIR_COLORS[2]);
    });

    it("keeps four meshes as rivals grow", async () => {
      const { parent, rivals } = await twoTone([rival(0, 0)]);
      for (const count of [1, 5, 50]) {
        frame(
          rivals,
          Array.from({ length: count }, (_, index) => rival(index % 8, index % 10)),
        );
        expect(drawn(parent).map((mesh) => mesh.count)).toEqual([count, count, count, count]);
      }
    });

    it("frees all parts on dispose", async () => {
      const { parent, rivals } = await twoTone([rival(0, 0)]);
      const disposed = vi.fn();
      for (const layer of layers(parent)) layer.geometry.addEventListener("dispose", disposed);
      rivals.dispose();
      expect(layers(parent)).toEqual([]);
      expect(disposed).toHaveBeenCalledTimes(4);
    });
  });

  it("removes every layer on dispose", async () => {
    const { parent, rivals } = await loaded([rival(0, 0)]);
    rivals.dispose();
    expect(layers(parent)).toEqual([]);
  });
});
