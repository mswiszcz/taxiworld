import {
  Bone,
  Color,
  Matrix4,
  Mesh,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  Vector3,
  type Material,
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
import { PUMP_SECONDS } from "../carMotion.ts";
import { PersonaFigure, skeletonFor, type FigureOptions } from "./figure.ts";
import { PersonaKit, ZONE_NEUTRAL, materialKind } from "./kit.ts";
import { FIXTURE_ATLAS, fixtureKit, packKit, twoToneKit } from "./testKit.ts";

const FULL: FigureOptions = { pose: "idle", detail: "full" };
const CAB: FigureOptions = { pose: "seated", detail: "cab" };

function dressed(): Persona {
  const persona = defaultPersona("male");
  persona.skin = 5;
  persona.hairColor = 8;
  persona.beardColor = 4;
  persona.topColor = 3;
  persona.bottomColor = 6;
  persona.wear.glasses = "glasses_01";
  persona.wear.beard = "beard_01";
  return persona;
}

function meshes(root: Object3D): Mesh[] {
  const found: Mesh[] = [];
  root.traverse((node) => {
    if (node instanceof Mesh) found.push(node);
  });
  return found;
}

function material(root: Object3D, kind: string): MeshStandardMaterial {
  const mesh = meshes(root).find((each) => materialKind(each.material as Material) === kind);
  if (!mesh) throw new Error(`no ${kind} mesh`);
  return mesh.material as MeshStandardMaterial;
}

function slotMaterial(root: Object3D, slot: string, kind = "tint"): MeshStandardMaterial {
  const mesh = meshes(root).find(
    (each) => each.name.startsWith(`${slot}:`) && materialKind(each.material as Material) === kind,
  );
  if (!mesh) throw new Error(`no ${slot}:${kind} mesh`);
  return mesh.material as MeshStandardMaterial;
}

function compensated(color: string): string {
  return new Color(color).multiplyScalar(1 / ZONE_NEUTRAL).getHexString();
}

function bonePosition(figure: PersonaFigure, name: string): Vector3 {
  figure.root.updateMatrixWorld(true);
  return figure.root.getObjectByName(name)!.getWorldPosition(new Vector3());
}

async function built(
  persona: Persona,
  options: FigureOptions,
  kit: PersonaKit = fixtureKit(),
): Promise<PersonaFigure> {
  const figure = new PersonaFigure(persona, options, kit);
  await figure.ready;
  return figure;
}

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("PersonaFigure", () => {
  it("returns an empty root at once", () => {
    const figure = new PersonaFigure(dressed(), FULL, fixtureKit());
    expect(figure.root.children).toHaveLength(0);
  });

  it("binds pieces to the body skeleton", async () => {
    const figure = await built(dressed(), FULL);
    const skinned = meshes(figure.root).filter((mesh) => mesh instanceof SkinnedMesh);
    const skin = skinned.find((mesh) => materialKind(mesh.material as Material) === "skin");
    const hair = skinned.find((mesh) => mesh.name.startsWith("hair:"));
    expect(hair!.skeleton.bones.length).toBeGreaterThan(0);
    expect(skin!.skeleton.bones).toEqual(expect.arrayContaining(hair!.skeleton.bones));
  });

  it("tints skin, detail, and slots from the persona", async () => {
    const { root } = await built(dressed(), FULL, packKit());
    expect(material(root, "skin").color.getHexString()).toBe(compensated(SKIN_TONES[5]!));
    expect(material(root, "detail").color.getHexString()).toBe("ffffff");
    expect(slotMaterial(root, "hair").color.getHexString()).toBe(compensated(HAIR_COLORS[8]!));
    expect(slotMaterial(root, "beard").color.getHexString()).toBe(compensated(HAIR_COLORS[4]!));
    expect(slotMaterial(root, "top").color.getHexString()).toBe(compensated(CLOTHING_COLORS[3]!));
    expect(slotMaterial(root, "bottom").color.getHexString()).toBe(
      compensated(CLOTHING_COLORS[6]!),
    );
  });

  it("maps the character atlas across skin, detail, and pieces", async () => {
    const { root } = await built(dressed(), FULL);
    await vi.waitFor(() => expect(material(root, "skin").map).toBe(FIXTURE_ATLAS));
    expect(material(root, "detail").map).toBe(FIXTURE_ATLAS);
    expect(slotMaterial(root, "hair").map).toBe(FIXTURE_ATLAS);
  });

  it("skips loading and drawing hair when a hat hides hair", async () => {
    const requested: string[] = [];
    const hatted = dressed();
    hatted.wear.hat = "hat_cap_01";
    const { root } = await built(hatted, FULL, packKit(requested));
    expect(requested).toContain("hat_cap_01");
    expect(requested).not.toContain("hair_m_01");
    expect(meshes(root).some((mesh) => mesh.name.startsWith("hat:"))).toBe(true);
    expect(meshes(root).some((mesh) => mesh.name.startsWith("hair:"))).toBe(false);
  });

  describe("when a file is missing", () => {
    it("skips the piece without throwing", async () => {
      const figure = await built(dressed(), FULL);
      const attached = meshes(figure.root)
        .map((mesh) => mesh.name)
        .filter((name) => name.includes(":"));
      expect(attached.every((name) => name.startsWith("hair:"))).toBe(true);
      expect(attached.length).toBeGreaterThan(0);
    });

    it("warns once per file", async () => {
      const kit = fixtureKit();
      await built(dressed(), FULL, kit);
      await built(dressed(), FULL, kit);
      const warned = vi.mocked(console.warn).mock.calls.map(([message]) => String(message));
      expect(warned.filter((message) => message.includes("top_casual"))).toHaveLength(1);
    });

    it("draws nothing without a body", async () => {
      const figure = await built(defaultPersona("female"), FULL);
      expect(figure.root.children).toHaveLength(0);
    });

    it("is not complete", async () => {
      expect((await built(dressed(), FULL)).complete).toBe(false);
    });
  });

  describe("when every file loads", () => {
    it("is complete", async () => {
      const fixture = fixtureKit();
      const kit = new PersonaKit({
        model: async (file) =>
          (await fixture.model(
            file.startsWith("body") || file === "crowd_anims" ? file : "hair_m_01",
          ))!,
        atlas: () => Promise.resolve(FIXTURE_ATLAS),
      });
      expect((await built(dressed(), FULL, kit)).complete).toBe(true);
    });
  });

  describe("with cab detail", () => {
    it("never loads bottom or shoes", async () => {
      const requested: string[] = [];
      await built(dressed(), CAB, fixtureKit(requested));
      expect(requested).toEqual(
        expect.arrayContaining([
          "body_base_male",
          "hair_m_01",
          "beard_01",
          "top_casual",
          "glasses_01",
        ]),
      );
      expect(requested).not.toEqual(
        expect.arrayContaining([expect.stringMatching(/^(bottom|shoes)_/)]),
      );
    });

    it("loads and shows the rest at full detail", async () => {
      const requested: string[] = [];
      const figure = await built(dressed(), CAB, fixtureKit(requested));
      await figure.setDetail("full");
      expect(requested).toEqual(expect.arrayContaining(["bottom_casual", "shoes_sneakers"]));
    });
  });

  describe("with materials", () => {
    it("shares one per kind and colour", async () => {
      const kit = fixtureKit();
      const first = await built(dressed(), FULL, kit);
      const second = await built(dressed(), CAB, kit);
      expect(material(second.root, "skin")).toBe(material(first.root, "skin"));
      expect(slotMaterial(second.root, "hair")).toBe(slotMaterial(first.root, "hair"));
    });

    it("keeps different colours apart", async () => {
      const kit = fixtureKit();
      const pale = dressed();
      pale.skin = 0;
      const first = await built(dressed(), FULL, kit);
      const second = await built(pale, FULL, kit);
      expect(material(second.root, "skin")).not.toBe(material(first.root, "skin"));
    });
  });

  describe("with a two-material piece", () => {
    function parts(root: Object3D, slot: string): SkinnedMesh[] {
      return meshes(root).filter(
        (mesh): mesh is SkinnedMesh =>
          mesh instanceof SkinnedMesh && mesh.name.startsWith(`${slot}:`),
      );
    }

    it("tints the tint part only", async () => {
      const { root } = await built(dressed(), FULL, twoToneKit());
      expect(slotMaterial(root, "hair", "tint").color.getHexString()).toBe(
        compensated(HAIR_COLORS[8]!),
      );
      expect(slotMaterial(root, "hair", "detail").color.getHexString()).toBe("ffffff");
    });

    it("tints a beard by its own colour", async () => {
      const { root } = await built(dressed(), FULL, twoToneKit(["beard_01"]));
      expect(slotMaterial(root, "beard", "tint").color.getHexString()).toBe(
        compensated(HAIR_COLORS[4]!),
      );
      expect(slotMaterial(root, "hair", "tint").color.getHexString()).toBe(
        compensated(HAIR_COLORS[8]!),
      );
    });

    it("tints clothing pieces from topColor and bottomColor", async () => {
      const { root } = await built(dressed(), FULL, twoToneKit(["top_casual", "bottom_casual"]));
      expect(slotMaterial(root, "top", "tint").color.getHexString()).toBe(
        compensated(CLOTHING_COLORS[3]!),
      );
      expect(slotMaterial(root, "bottom", "tint").color.getHexString()).toBe(
        compensated(CLOTHING_COLORS[6]!),
      );
      expect(slotMaterial(root, "top", "detail").color.getHexString()).toBe("ffffff");
    });

    it("maps the atlas on both parts", async () => {
      const { root } = await built(dressed(), FULL, twoToneKit());
      await vi.waitFor(() => expect(slotMaterial(root, "hair", "detail").map).toBe(FIXTURE_ATLAS));
      expect(slotMaterial(root, "hair", "tint").map).toBe(FIXTURE_ATLAS);
    });

    it("binds both parts to the body skeleton", async () => {
      const { root } = await built(dressed(), FULL, twoToneKit());
      const skin = meshes(root).find((mesh) => materialKind(mesh.material as Material) === "skin");
      const hair = parts(root, "hair");
      expect(hair).toHaveLength(2);
      const bones = (skin as SkinnedMesh).skeleton.bones;
      for (const mesh of hair) expect(bones).toEqual(expect.arrayContaining(mesh.skeleton.bones));
    });

    it("hides and shows both with detail", async () => {
      const figure = await built(dressed(), FULL, twoToneKit(["hair_m_01", "bottom_casual"]));
      expect(parts(figure.root, "bottom")).toHaveLength(2);
      await figure.setDetail("cab");
      expect(parts(figure.root, "bottom")).toEqual([]);
      await figure.setDetail("full");
      expect(parts(figure.root, "bottom")).toHaveLength(2);
    });

    it("attaches neither part after dispose", async () => {
      const twoTone = twoToneKit();
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      const kit = new PersonaKit({
        model: async (file) => {
          if (file !== "body_base_male") await held;
          const scene = await twoTone.model(file);
          if (!scene) throw new Error(`404 ${file}`);
          return scene;
        },
        atlas: () => Promise.resolve(FIXTURE_ATLAS),
      });
      const figure = new PersonaFigure(dressed(), FULL, kit);
      await vi.waitFor(() => expect(figure.root.children).toHaveLength(1));
      const body = figure.root.children[0]!;
      figure.dispose();
      release();
      await figure.ready;
      expect(parts(body, "hair")).toEqual([]);
    });
  });

  describe("when disposed", () => {
    it("empties its root", async () => {
      const figure = await built(dressed(), FULL);
      figure.dispose();
      expect(figure.root.children).toHaveLength(0);
    });

    it("leaves the kit usable", async () => {
      const kit = fixtureKit();
      const first = await built(dressed(), FULL, kit);
      const disposed = vi.fn();
      for (const mesh of meshes(first.root)) mesh.geometry.addEventListener("dispose", disposed);
      first.dispose();
      const second = await built(dressed(), FULL, kit);
      expect(disposed).not.toHaveBeenCalled();
      expect(meshes(second.root).some((mesh) => mesh.name.startsWith("hair:"))).toBe(true);
    });

    it("ignores files that load later", async () => {
      const figure = new PersonaFigure(dressed(), FULL, fixtureKit());
      figure.dispose();
      await figure.ready;
      expect(figure.root.children).toHaveLength(0);
    });

    it("attaches no piece loaded after it", async () => {
      const fixture = fixtureKit();
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      const kit = new PersonaKit({
        model: async (file) => {
          if (file !== "body_base_male") await held;
          const scene = await fixture.model(file);
          if (!scene) throw new Error(`404 ${file}`);
          return scene;
        },
        atlas: () => Promise.resolve(FIXTURE_ATLAS),
      });
      const figure = new PersonaFigure(dressed(), FULL, kit);
      await vi.waitFor(() => expect(figure.root.children).toHaveLength(1));
      const body = figure.root.children[0]!;
      const pieces = () => meshes(body).filter((mesh) => mesh.name.includes(":"));
      figure.dispose();
      release();
      await figure.ready;
      expect(pieces()).toEqual([]);
    });
  });

  describe("when seated", () => {
    it("sinks the hips under the seat", async () => {
      const figure = await built(dressed(), CAB);
      const hips = bonePosition(figure, "hips");
      expect(Math.hypot(hips.x, hips.z)).toBeLessThan(1e-3);
      expect(hips.y).toBeCloseTo(-0.06, 3);
    });

    it("holds the wheel with both hands", async () => {
      const figure = await built(dressed(), CAB);
      const left = bonePosition(figure, "hand_l");
      const right = bonePosition(figure, "hand_r");
      expect(left.distanceTo(new Vector3(0.35, 0.42, -0.15))).toBeLessThan(0.01);
      expect(right.distanceTo(new Vector3(0.35, 0.42, 0.15))).toBeLessThan(0.01);
    });

    it("puts the knees ahead of the hips", async () => {
      const figure = await built(dressed(), CAB);
      const knee = bonePosition(figure, "shin_l");
      expect(knee.x).toBeGreaterThan(0.3);
      expect(Math.abs(knee.y - bonePosition(figure, "hips").y)).toBeLessThan(0.08);
    });
  });

  describe("when idling", () => {
    function lowestVertex(figure: PersonaFigure): number {
      figure.root.updateMatrixWorld(true);
      const vertex = new Vector3();
      let lowest = Infinity;
      for (const mesh of meshes(figure.root).filter((each) => each instanceof SkinnedMesh)) {
        const count = mesh.geometry.getAttribute("position").count;
        for (let index = 0; index < count; index++) {
          mesh.getVertexPosition(index, vertex).applyMatrix4(mesh.matrixWorld);
          lowest = Math.min(lowest, vertex.y);
        }
      }
      return lowest;
    }

    async function idling(idle: "idle_a" | "floor_idle" | "floor_pose"): Promise<PersonaFigure> {
      return built(dressed(), { pose: "idle", detail: "full", idle }, packKit());
    }

    it("keeps the feet on the ground breathing", async () => {
      const figure = await idling("idle_a");
      expect(Math.abs(lowestVertex(figure))).toBeLessThan(0.02);
      expect(bonePosition(figure, "hips").y).toBeGreaterThan(0.7);
    });

    it("moves as it breathes", async () => {
      const figure = await idling("idle_a");
      const chest = bonePosition(figure, "chest");
      let moved = 0;
      for (let step = 0; step < 16; step++) {
        figure.update(0.25);
        moved = Math.max(moved, bonePosition(figure, "chest").distanceTo(chest));
      }
      expect(moved).toBeGreaterThan(0.002);
    });

    it("sits on the floor in the floor pose", async () => {
      const figure = await idling("floor_pose");
      expect(Math.abs(lowestVertex(figure))).toBeLessThan(0.08);
      expect(bonePosition(figure, "hips").y).toBeLessThan(0.55);
    });

    it("moves sitting idle on the floor", async () => {
      const figure = await idling("floor_idle");
      expect(Math.abs(lowestVertex(figure))).toBeLessThan(0.08);
      const head = bonePosition(figure, "head");
      let moved = 0;
      for (let step = 0; step < 44; step++) {
        figure.update(0.25);
        moved = Math.max(moved, bonePosition(figure, "head").distanceTo(head));
      }
      expect(moved).toBeGreaterThan(0.005);
    });
  });

  describe("when celebrating", () => {
    async function pumped(options: FigureOptions) {
      const figure = await built(dressed(), options);
      const before = bonePosition(figure, "hand_r");
      figure.celebrate();
      figure.update(0.5);
      return { figure, before, during: bonePosition(figure, "hand_r") };
    }

    it("raises the right fist above the head", async () => {
      const { figure, during } = await pumped(CAB);
      expect(during.y).toBeGreaterThan(bonePosition(figure, "head").y);
    });

    it("leaves the left hand on the wheel", async () => {
      const { figure } = await pumped(CAB);
      expect(
        bonePosition(figure, "hand_l").distanceTo(new Vector3(0.35, 0.42, -0.15)),
      ).toBeLessThan(0.01);
    });

    it("returns to the pose afterwards", async () => {
      const { figure, before } = await pumped(CAB);
      figure.update(PUMP_SECONDS);
      expect(bonePosition(figure, "hand_r").distanceTo(before)).toBeLessThan(1e-4);
    });
  });

  describe("when looking", () => {
    const LEFT = new Vector3(1, 0.7, -2);

    function headTurn(figure: PersonaFigure): Quaternion {
      figure.root.updateMatrixWorld(true);
      return figure.root.getObjectByName("head")!.getWorldQuaternion(new Quaternion());
    }

    function facing(figure: PersonaFigure, rest: Quaternion): Vector3 {
      const turn = headTurn(figure).multiply(rest.clone().invert());
      return new Vector3(1, 0, 0).applyQuaternion(turn);
    }

    function headParts(figure: PersonaFigure): Vector3[] {
      figure.root.updateMatrixWorld(true);
      const head = bonePosition(figure, "head");
      const vertex = new Vector3();
      return meshes(figure.root)
        .filter((mesh) => mesh.name.startsWith("hair:"))
        .flatMap((mesh) => {
          const count = mesh.geometry.getAttribute("position").count;
          return Array.from({ length: count }, (_, index) =>
            (mesh as SkinnedMesh)
              .getVertexPosition(index, vertex)
              .applyMatrix4(mesh.matrixWorld)
              .sub(head)
              .clone(),
          );
        });
    }

    async function looking() {
      const figure = await built(dressed(), { pose: "seated", detail: "full" });
      return { figure, rest: headTurn(figure) };
    }

    it("turns the head toward the point", async () => {
      const { figure, rest } = await looking();
      figure.look(LEFT, 1);
      const ahead = facing(figure, rest);
      expect(ahead.z).toBeLessThan(-0.8);
      expect(Math.abs(ahead.y)).toBeLessThan(0.05);
    });

    it("turns part way with the amount", async () => {
      const { figure, rest } = await looking();
      figure.look(LEFT, 0.5);
      const half = Math.atan2(-facing(figure, rest).z, facing(figure, rest).x);
      figure.look(LEFT, 1);
      const full = Math.atan2(-facing(figure, rest).z, facing(figure, rest).x);
      expect(half).toBeCloseTo(full / 2, 3);
    });

    it("carries hair parts along", async () => {
      const { figure } = await looking();
      const before = headParts(figure);
      figure.look(LEFT, 1);
      const after = headParts(figure);
      expect(before.length).toBeGreaterThan(0);
      after.forEach((point, index) =>
        expect(point.length()).toBeCloseTo(before[index]!.length(), 4),
      );
      expect(after[0]!.distanceTo(before[0]!)).toBeGreaterThan(0.01);
    });

    it("leaves the chest where it sat", async () => {
      const { figure } = await looking();
      const chest = bonePosition(figure, "chest");
      figure.look(LEFT, 1);
      expect(bonePosition(figure, "chest").distanceTo(chest)).toBeLessThan(1e-9);
    });

    it("holds the turn through a fist pump", async () => {
      const { figure, rest } = await looking();
      figure.look(LEFT, 1);
      figure.celebrate();
      figure.update(0.5);
      expect(facing(figure, rest).z).toBeLessThan(-0.8);
    });

    it("faces ahead again on lookAhead", async () => {
      const { figure, rest } = await looking();
      const before = headParts(figure);
      figure.look(LEFT, 1);
      figure.lookAhead();
      expect(facing(figure, rest).distanceTo(new Vector3(1, 0, 0))).toBeLessThan(1e-6);
      headParts(figure).forEach((point, index) =>
        expect(point.distanceTo(before[index]!)).toBeLessThan(1e-6),
      );
    });
  });
});

describe("skeletonFor", () => {
  function skeleton(names: string[], shift = 0): Skeleton {
    const bones = names.map((name) => Object.assign(new Bone(), { name }));
    return new Skeleton(
      bones,
      names.map((_, index) => new Matrix4().makeTranslation(0, index + shift, 0)),
    );
  }

  it("reuses the body skeleton for the same rest pose", () => {
    const body = skeleton(["root", "hips", "head"]);
    expect(skeletonFor(skeleton(["root", "hips", "head"]), body)).toBe(body);
  });

  it("remaps by name when the rest pose differs", () => {
    const body = skeleton(["root", "hips", "head"]);
    const piece = skeleton(["head", "root", "hips"], 0.5);
    const bound = skeletonFor(piece, body)!;
    expect(bound).not.toBe(body);
    expect(bound.bones).toEqual([body.bones[2], body.bones[0], body.bones[1]]);
    expect(bound.boneInverses).toBe(piece.boneInverses);
  });

  it("refuses a piece with an unknown bone", () => {
    const body = skeleton(["root", "hips", "head"]);
    expect(skeletonFor(skeleton(["root", "tail"], 0.5), body)).toBeUndefined();
  });
});
