import {
  Bone,
  Color,
  BufferGeometry,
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
  defaultPersona,
  EYE_COLORS,
  FACE_FEATURES,
  FACE_PRESETS,
  HAIR_COLORS,
  PERSONA_ITEMS,
  SKIN_ROWS,
  SKIN_TONES,
  type Persona,
  type PersonaItemId,
} from "@taxiworld/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PUMP_SECONDS } from "../carMotion.ts";
import { faceKeys, PersonaFigure, setKeys, skeletonFor, type FigureOptions } from "./figure.ts";
import { FACE_KINDS, materialKind, PersonaKit } from "./kit.ts";
import { FIXTURE_ATLAS, FIXTURE_SKINS, fixtureKit, twoToneKit } from "./testKit.ts";

const FULL: FigureOptions = { pose: "idle", detail: "full" };
const CAB: FigureOptions = { pose: "seated", detail: "cab" };

function dressed(): Persona {
  const persona = defaultPersona("male");
  persona.skin = 5;
  persona.hairColor = 8;
  persona.eyeColor = 3;
  persona.beardColor = 4;
  persona.wear.glasses = "glasses_rimmed_tortoise";
  persona.wear.beard = "beard_full";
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

function hex(color: string): string {
  return color.slice(1).toLowerCase();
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

  it("tints body and pieces from the persona", async () => {
    const persona = dressed();
    const { root } = await built(persona, FULL);
    expect(material(root, "skin").color.getHexString()).toBe(hex(SKIN_TONES[5]));
    expect(material(root, "eye").color.getHexString()).toBe(hex(EYE_COLORS[3]));
    expect(material(root, "brow").color.getHexString()).toBe(hex(HAIR_COLORS[8]));
    expect(material(root, "hair").color.getHexString()).toBe(hex(HAIR_COLORS[8]));
    expect(material(root, "mouth").color.getHexString()).toBe("5a1e1e");
  });

  it("rests every key but the presets", async () => {
    const persona = { ...dressed(), mouth: 2 };
    const { root } = await built(persona, FULL);
    const keyed = meshes(root).filter((mesh) => mesh.morphTargetDictionary);
    expect(keyed.length).toBeGreaterThan(0);
    for (const mesh of keyed) {
      const lit = Object.entries(mesh.morphTargetDictionary!)
        .filter(([, index]) => mesh.morphTargetInfluences![index] !== 0)
        .map(([name]) => name);
      expect(lit).toEqual(["mouth_small"]);
    }
  });

  it("maps the atlas on skin and pieces only", async () => {
    const { root } = await built(dressed(), FULL);
    await vi.waitFor(() => expect(material(root, "skin").map).toBe(FIXTURE_ATLAS));
    expect(material(root, "hair").map).toBe(FIXTURE_ATLAS);
    expect(material(root, "eye").map).toBeNull();
  });

  describe("when a file is missing", () => {
    it("skips the piece without throwing", async () => {
      const figure = await built(dressed(), FULL);
      const names = meshes(figure.root).map((mesh) => mesh.name);
      expect(names.filter((name) => name.includes(":piece"))).toEqual(["hair:piece"]);
    });

    it("warns once per file", async () => {
      const kit = fixtureKit();
      await built(dressed(), FULL, kit);
      await built(dressed(), FULL, kit);
      const warned = vi.mocked(console.warn).mock.calls.map(([message]) => String(message));
      expect(warned.filter((message) => message.includes("top_tshirt"))).toHaveLength(1);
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
        model: async (file) => (await fixture.model(file.startsWith("body") ? file : "hair_neat"))!,
        atlas: () => Promise.resolve(FIXTURE_ATLAS),
        skins: () => Promise.resolve(FIXTURE_ATLAS),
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
          "hair_neat",
          "beard_full",
          "top_tshirt",
          "glasses_rimmed",
        ]),
      );
      expect(requested).not.toEqual(
        expect.arrayContaining([expect.stringMatching(/^(bottom|shoes)_/)]),
      );
    });

    it("leaves the face parts out", async () => {
      const { root } = await built(dressed(), CAB);
      const kinds = meshes(root).map((mesh) => materialKind(mesh.material as Material));
      expect(kinds).toContain("skin");
      expect(kinds.filter((kind) => FACE_KINDS.has(kind))).toEqual([]);
    });

    it("loads and shows the rest at full detail", async () => {
      const requested: string[] = [];
      const figure = await built(dressed(), CAB, fixtureKit(requested));
      await figure.setDetail("full");
      const kinds = meshes(figure.root).map((mesh) => materialKind(mesh.material as Material));
      expect(kinds).toEqual(expect.arrayContaining(["eye", "brow", "mouth"]));
      expect(requested).toEqual(expect.arrayContaining(["bottom_jeans", "shoes_sneakers"]));
    });

    it("drops the face again back at cab", async () => {
      const figure = await built(dressed(), FULL);
      await figure.setDetail("cab");
      const kinds = meshes(figure.root).map((mesh) => materialKind(mesh.material as Material));
      expect(kinds.filter((kind) => FACE_KINDS.has(kind))).toEqual([]);
    });
  });

  describe("with materials", () => {
    it("shares one per kind and colour", async () => {
      const kit = fixtureKit();
      const first = await built(dressed(), FULL, kit);
      const second = await built(dressed(), CAB, kit);
      expect(material(second.root, "skin")).toBe(material(first.root, "skin"));
      expect(material(second.root, "hair")).toBe(material(first.root, "hair"));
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
      expect(material(root, "tint").color.getHexString()).toBe(hex(HAIR_COLORS[8]));
      expect(material(root, "detail").color.getHexString()).toBe("ffffff");
    });

    it("tints a beard by its own colour", async () => {
      const { root } = await built(dressed(), FULL, twoToneKit(["beard_full"]));
      expect(material(root, "tint").color.getHexString()).toBe(hex(HAIR_COLORS[4]));
      expect(material(root, "hair").color.getHexString()).toBe(hex(HAIR_COLORS[8]));
    });

    it("tints a clothing piece by its item", async () => {
      const { root } = await built(dressed(), FULL, twoToneKit(["top_tshirt"]));
      expect(material(root, "tint").color.getHexString()).toBe(
        hex(PERSONA_ITEMS.top_tshirt_blue.color!),
      );
      expect(material(root, "detail").color.getHexString()).toBe("ffffff");
    });

    it("keeps sibling items apart", async () => {
      const kit = twoToneKit(["top_tshirt"]);
      const red = dressed();
      red.wear.top = "top_tshirt_red";
      const first = await built(dressed(), FULL, kit);
      const second = await built(red, FULL, kit);
      expect(material(second.root, "tint").color.getHexString()).toBe(
        hex(PERSONA_ITEMS.top_tshirt_red.color!),
      );
      expect(material(second.root, "detail")).toBe(material(first.root, "detail"));
    });

    it("maps the atlas on both parts", async () => {
      const { root } = await built(dressed(), FULL, twoToneKit());
      await vi.waitFor(() => expect(material(root, "detail").map).toBe(FIXTURE_ATLAS));
      expect(material(root, "tint").map).toBe(FIXTURE_ATLAS);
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
      const figure = await built(dressed(), FULL, twoToneKit(["hair_neat", "bottom_jeans"]));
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
        skins: () => Promise.resolve(FIXTURE_ATLAS),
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

  describe("with a painted jacket", () => {
    function wearing(top: PersonaItemId): Persona {
      const persona = dressed();
      persona.wear.top = top;
      return persona;
    }

    async function skinMap(root: Object3D): Promise<NonNullable<MeshStandardMaterial["map"]>> {
      await vi.waitFor(() => expect(material(root, "tint").map).not.toBeNull());
      return material(root, "tint").map!;
    }

    it("loads the shared jacket model", async () => {
      const requested: string[] = [];
      await built(wearing("top_bomber_olive"), FULL, fixtureKit(requested));
      expect(requested).toContain("top_jacket");
      expect(requested).not.toContain("top_bomber");
    });

    it("maps its own row of the skin sheet", async () => {
      const { root } = await built(wearing("top_bomber_olive"), FULL, twoToneKit(["top_jacket"]));
      const map = await skinMap(root);
      expect(map.source).toBe(FIXTURE_SKINS.source);
      expect(map.repeat.toArray()).toEqual([1, 1 / SKIN_ROWS]);
      expect(map.offset.toArray()).toEqual([0, 1 / SKIN_ROWS]);
    });

    it("tints the skin by its item", async () => {
      const { root } = await built(wearing("top_bomber_olive"), FULL, twoToneKit(["top_jacket"]));
      expect(material(root, "tint").color.getHexString()).toBe(
        hex(PERSONA_ITEMS.top_bomber_olive.color!),
      );
    });

    it("gives another jacket another row", async () => {
      const kit = twoToneKit(["top_jacket"]);
      const bomber = await skinMap((await built(wearing("top_bomber_navy"), FULL, kit)).root);
      const blazer = await skinMap((await built(wearing("top_blazer_navy"), FULL, kit)).root);
      expect(blazer.offset.y).not.toBe(bomber.offset.y);
    });

    it("shares one row texture between colours", async () => {
      const kit = twoToneKit(["top_jacket"]);
      const olive = await skinMap((await built(wearing("top_bomber_olive"), FULL, kit)).root);
      const navy = await skinMap((await built(wearing("top_bomber_navy"), FULL, kit)).root);
      expect(navy).toBe(olive);
    });

    function compiled(root: Object3D): { second: string; fragment: string } {
      const shader = {
        uniforms: {} as Record<string, { value: Color }>,
        fragmentShader: "#include <common>\n#include <map_fragment>",
      };
      material(root, "tint").onBeforeCompile(shader as never, undefined as never);
      return {
        second: shader.uniforms.secondTint!.value.getHexString(),
        fragment: shader.fragmentShader,
      };
    }

    it("draws the marked areas in the item's second colour", async () => {
      const { root } = await built(wearing("top_oxford_red"), FULL, twoToneKit(["top_jacket"]));
      const { second, fragment } = compiled(root);
      expect(second).toBe(new Color(PERSONA_ITEMS.top_oxford_red.second!).getHexString());
      expect(fragment).toContain("mix( diffuseColor.rgb, secondTint, skinTexel.g )");
    });

    it("keeps the main colour on the rest", async () => {
      const { root } = await built(wearing("top_oxford_red"), FULL, twoToneKit(["top_jacket"]));
      expect(material(root, "tint").color.getHexString()).toBe(
        hex(PERSONA_ITEMS.top_oxford_red.color!),
      );
    });

    it("keeps items with different second colours apart", async () => {
      const kit = twoToneKit(["top_jacket"]);
      const navy = await built(wearing("top_oxford_navy"), FULL, kit);
      const green = await built(wearing("top_oxford_green"), FULL, kit);
      expect(compiled(green.root).second).not.toBe(compiled(navy.root).second);
    });

    describe("without a second colour", () => {
      it("draws the marked areas in the main colour", async () => {
        const { root } = await built(wearing("top_bomber_olive"), FULL, twoToneKit(["top_jacket"]));
        expect(compiled(root).second).toBe(material(root, "tint").color.getHexString());
      });
    });

    describe("when three.js drops the shader anchors", () => {
      it("fails loudly", async () => {
        const { root } = await built(wearing("top_bomber_olive"), FULL, twoToneKit(["top_jacket"]));
        const shader = { uniforms: {}, fragmentShader: "void main() {}" };
        expect(() =>
          material(root, "tint").onBeforeCompile(shader as never, undefined as never),
        ).toThrow("anchors");
      });
    });

    it("leaves the kit atlas on other pieces", async () => {
      const { root } = await built(wearing("top_bomber_olive"), FULL, twoToneKit(["top_jacket"]));
      await vi.waitFor(() => expect(material(root, "hair").map).toBe(FIXTURE_ATLAS));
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
      expect(meshes(second.root).map((mesh) => mesh.name)).toContain("hair:piece");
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
        skins: () => Promise.resolve(FIXTURE_ATLAS),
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
      expect(Math.abs(knee.y - bonePosition(figure, "hips").y)).toBeLessThan(0.05);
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
      return built(dressed(), { pose: "idle", detail: "full", idle });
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
      expect(Math.abs(lowestVertex(figure))).toBeLessThan(0.03);
      expect(bonePosition(figure, "hips").y).toBeLessThan(0.55);
    });

    it("moves sitting idle on the floor", async () => {
      const figure = await idling("floor_idle");
      expect(Math.abs(lowestVertex(figure))).toBeLessThan(0.03);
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

    function influence(figure: PersonaFigure, key: string): number {
      const skin = meshes(figure.root).find(
        (mesh) => materialKind(mesh.material as Material) === "skin",
      )!;
      return skin.morphTargetInfluences![skin.morphTargetDictionary![key]!]!;
    }

    it("raises the right fist above the head", async () => {
      const { figure, during } = await pumped(CAB);
      expect(during.y).toBeGreaterThan(bonePosition(figure, "head").y);
      expect(influence(figure, "fist_r")).toBe(1);
    });

    it("leaves the left hand on the wheel", async () => {
      const { figure } = await pumped(CAB);
      expect(
        bonePosition(figure, "hand_l").distanceTo(new Vector3(0.35, 0.42, -0.15)),
      ).toBeLessThan(0.01);
    });

    it("cheers only at full detail", async () => {
      expect(influence((await pumped(CAB)).figure, "cheer")).toBe(0);
      expect(influence((await pumped(FULL)).figure, "cheer")).toBe(1);
    });

    it("returns to the pose afterwards", async () => {
      const { figure, before } = await pumped(CAB);
      figure.update(PUMP_SECONDS);
      expect(bonePosition(figure, "hand_r").distanceTo(before)).toBeLessThan(1e-4);
      expect(influence(figure, "fist_r")).toBe(0);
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
        .filter(
          (mesh) =>
            mesh.name.startsWith("hair:") ||
            FACE_KINDS.has(materialKind(mesh.material as Material)),
        )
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

    it("carries hair and face parts along", async () => {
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

describe("faceKeys", () => {
  function presetMesh(): Mesh {
    const names = FACE_FEATURES.flatMap((feature) =>
      FACE_PRESETS[feature].slice(1).map((preset) => `${feature}_${preset}`),
    );
    const mesh = new Mesh(new BufferGeometry());
    mesh.morphTargetDictionary = Object.fromEntries(names.map((name, index) => [name, index]));
    mesh.morphTargetInfluences = names.map(() => 0.5);
    return mesh;
  }

  function lit(mesh: Mesh, feature: string): string[] {
    return Object.entries(mesh.morphTargetDictionary!)
      .filter(
        ([name, index]) =>
          name.startsWith(`${feature}_`) && mesh.morphTargetInfluences![index] === 1,
      )
      .map(([name]) => name);
  }

  it("sets one key per chosen preset", () => {
    for (const feature of FACE_FEATURES) {
      FACE_PRESETS[feature].forEach((preset, index) => {
        if (index === 0) return;
        const persona = { ...defaultPersona("male"), [feature]: index };
        const mesh = presetMesh();
        setKeys(mesh, faceKeys(persona));
        expect(lit(mesh, feature)).toEqual([`${feature}_${preset}`]);
        const others = mesh.morphTargetInfluences!.filter((value) => value !== 0 && value !== 1);
        expect(others).toEqual([]);
      });
    }
  });

  it("clears every key for the first preset", () => {
    const mesh = presetMesh();
    setKeys(mesh, faceKeys(defaultPersona("male")));
    expect(mesh.morphTargetInfluences!.every((value) => value === 0)).toBe(true);
  });

  it("ignores keys the mesh lacks", () => {
    const mesh = new Mesh(new BufferGeometry());
    mesh.morphTargetDictionary = { cheer: 0 };
    mesh.morphTargetInfluences = [0.3];
    setKeys(mesh, faceKeys({ ...defaultPersona("male"), eyes: 1 }));
    expect(mesh.morphTargetInfluences).toEqual([0.3]);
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
