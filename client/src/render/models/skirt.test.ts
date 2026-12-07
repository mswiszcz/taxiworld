import { readFileSync } from "node:fs";
import { Matrix4, Ray, Vector3, type BufferGeometry } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { beforeAll, describe, expect, it } from "vitest";
import { CLIP_NAMES, layoutClips, type ClipName } from "../crowdMotion.ts";
import { BONE_TEXELS, RIG_BONES, bakeBones, rigJoints, sampleClips } from "./crowdRig.ts";
import { ZONE, skinnedFigure } from "./people.ts";

const POKE = 0.005;
const STRETCH = 1.5;
const SEAM = 0.001;
const WELD = 1e-4;
const LEG_AXES: Readonly<Record<string, string>> = {
  thigh_l: "shin_l",
  thigh_r: "shin_r",
  shin_l: "foot_l",
  shin_r: "foot_r",
};

async function load(name: string) {
  const bytes = readFileSync(new URL(`../../../public/models/${name}.glb`, import.meta.url));
  return new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    "",
  );
}

interface Frame {
  bones: Matrix4[];
  posed: Vector3[];
}

function frames(texels: Float32Array, rows: readonly number[], geometry: BufferGeometry): Frame[] {
  const position = geometry.getAttribute("position");
  const skin = geometry.getAttribute("skin");
  return rows.map((row) => {
    const bones = RIG_BONES.map((_, bone) => {
      const at = (row * RIG_BONES.length + bone) * BONE_TEXELS * 4;
      const m = texels.subarray(at, at + 12);
      return new Matrix4().set(...([...m, 0, 0, 0, 1] as Parameters<Matrix4["set"]>));
    });
    const posed = Array.from({ length: position.count }, (_, vertex) => {
      const rest = new Vector3().fromBufferAttribute(position, vertex);
      const point = rest
        .clone()
        .applyMatrix4(bones[skin.getX(vertex)]!)
        .multiplyScalar(skin.getZ(vertex));
      if (skin.getW(vertex) > 0) {
        point.addScaledVector(rest.applyMatrix4(bones[skin.getY(vertex)]!), skin.getW(vertex));
      }
      return point;
    });
    return { bones, posed };
  });
}

function triangles(geometry: BufferGeometry, zone: number): number[][] {
  const index = geometry.getIndex()!;
  const zones = geometry.getAttribute("zone");
  const found: number[][] = [];
  for (let k = 0; k < index.count; k += 3) {
    const corners = [index.getX(k), index.getX(k + 1), index.getX(k + 2)];
    if (zones.getX(corners[0]!) === zone) found.push(corners);
  }
  return found;
}

function outside(
  { bones, posed }: Frame,
  joints: readonly Vector3[],
  geometry: BufferGeometry,
  skirt: readonly number[][],
): number {
  const skin = geometry.getAttribute("skin");
  const legs = new Set(triangles(geometry, ZONE.skin).flat());
  const hit = new Vector3();
  let worst = 0;
  for (const vertex of legs) {
    const bone = skin.getX(vertex);
    const tail = LEG_AXES[RIG_BONES[bone]!];
    if (!tail || skin.getZ(vertex) < 0.5) continue;
    const start = joints[bone]!.clone().applyMatrix4(bones[bone]!);
    const axis = joints[RIG_BONES.indexOf(tail)]!.clone().applyMatrix4(bones[bone]!).sub(start);
    const point = posed[vertex]!;
    const along = Math.min(1, Math.max(0, point.clone().sub(start).dot(axis) / axis.lengthSq()));
    const from = start.addScaledVector(axis, along);
    const reach = point.distanceTo(from);
    if (reach < 1e-6) continue;
    const ray = new Ray(from, point.clone().sub(from).normalize());
    for (const [a, b, c] of skirt as readonly [number, number, number][]) {
      if (ray.intersectTriangle(posed[a]!, posed[b]!, posed[c]!, false, hit)) {
        worst = Math.max(worst, reach - hit.distanceTo(from));
      }
    }
  }
  return worst;
}

function stretched({ posed }: Frame, rest: readonly Vector3[], skirt: readonly number[][]) {
  let worst = 0;
  for (const [a, b, c] of skirt as readonly [number, number, number][]) {
    for (const [p, q] of [
      [a!, b!],
      [b!, c!],
      [c!, a!],
    ] as const) {
      const length = rest[p]!.distanceTo(rest[q]!);
      if (length > WELD) worst = Math.max(worst, posed[p]!.distanceTo(posed[q]!) / length);
    }
  }
  return worst;
}

function opened({ posed }: Frame, rest: readonly Vector3[], skirt: readonly number[][]) {
  const corners = [...new Set(skirt.flat())];
  let worst = 0;
  for (const p of corners) {
    for (const q of corners) {
      if (p < q && rest[p]!.distanceTo(rest[q]!) < WELD) {
        worst = Math.max(worst, posed[p]!.distanceTo(posed[q]!));
      }
    }
  }
  return worst;
}

describe("ped_casual_woman's skirt", () => {
  let geometry: BufferGeometry;
  let joints: Vector3[];
  let rest: Vector3[];
  let skirt: number[][];
  const posed = new Map<ClipName, Frame[]>();

  beforeAll(async () => {
    const anims = await load("crowd_anims");
    const figure = (await load("ped_casual_woman")).scene;
    const sampled = sampleClips(anims.scene, anims.animations);
    const table = layoutClips(
      sampled.clips.map(({ name, seconds, frames }) => ({ name, seconds, frames: frames.length })),
    );
    joints = rigJoints(figure)!;
    geometry = skinnedFigure(figure, 0);
    const position = geometry.getAttribute("position");
    rest = Array.from({ length: position.count }, (_, k) =>
      new Vector3().fromBufferAttribute(position, k),
    );
    skirt = triangles(geometry, ZONE.bottom);
    const texels = bakeBones(sampled.rest, sampled.clips, [joints], table);
    for (const clip of CLIP_NAMES) {
      const { start, frames: count } = table.clips[clip];
      const rows = Array.from({ length: count }, (_, frame) => start + frame);
      posed.set(clip, frames(texels, rows, geometry));
    }
  }, 60_000);

  describe.each(CLIP_NAMES)("when playing %s", (clip) => {
    it("keeps every leg inside the skirt", () => {
      const worst = Math.max(...posed.get(clip)!.map((f) => outside(f, joints, geometry, skirt)));
      expect(worst).toBeLessThan(POKE);
    });

    it("stretches no skirt edge past 1.5x", () => {
      const worst = Math.max(...posed.get(clip)!.map((f) => stretched(f, rest, skirt)));
      expect(worst).toBeLessThan(STRETCH);
    });

    it("keeps the skirt's seams shut", () => {
      const worst = Math.max(...posed.get(clip)!.map((f) => opened(f, rest, skirt)));
      expect(worst).toBeLessThan(SEAM);
    });
  });
});
