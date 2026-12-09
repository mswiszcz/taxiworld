import { Quaternion, ShaderLib, Vector3, type WebGLProgramParametersWithUniforms } from "three";
import { describe, expect, it } from "vitest";
import { animalMaterial } from "./animalLayer.ts";
import {
  ANIMAL_BONES,
  BONE,
  BONE_TEXELS,
  BIRD_BONE,
  SPECIES_RIGS,
  assignAnimalSkin,
  solveLeg2Bone,
} from "./animalRig.ts";
import { buildAnimalClipBank, clipStrideDistance, evaluateClipMatrices } from "./animalClips.ts";
import type { Species } from "./budget.ts";

const ALL_SPECIES: Species[] = ["dog", "cat", "fox", "horse", "pigeon", "duck", "swan"];

function forwardKinematics2D(
  hip: readonly [number, number],
  kneeRest: readonly [number, number],
  footRest: readonly [number, number],
  upperDelta: number,
  lowerDelta: number,
) {
  const ux = kneeRest[0] - hip[0];
  const uy = kneeRest[1] - hip[1];
  const c1 = Math.cos(upperDelta);
  const s1 = Math.sin(upperDelta);
  const kneeX = hip[0] + ux * c1 - uy * s1;
  const kneeY = hip[1] + ux * s1 + uy * c1;

  const lx = footRest[0] - kneeRest[0];
  const ly = footRest[1] - kneeRest[1];
  const a2 = upperDelta + lowerDelta;
  const c2 = Math.cos(a2);
  const s2 = Math.sin(a2);
  const footX = kneeX + lx * c2 - ly * s2;
  const footY = kneeY + lx * s2 + ly * c2;
  return { kneeX, kneeY, footX, footY };
}

describe("solveLeg2Bone", () => {
  it("reaches target accurately while preserving anatomical bend side", () => {
    const hip: [number, number] = [0.38, 0.94];
    const knee: [number, number] = [0.4, 0.48];
    const foot: [number, number] = [0.39, 0.13];
    const target: [number, number] = [0.32, 0.3];

    const [fwdU, fwdL] = solveLeg2Bone(...hip, ...knee, ...foot, ...target, true);
    const fkFwd = forwardKinematics2D(hip, knee, foot, fwdU, fwdL);
    expect(fkFwd.footX).toBeCloseTo(target[0], 3);
    expect(fkFwd.footY).toBeCloseTo(target[1], 3);

    const [backU, backL] = solveLeg2Bone(...hip, ...knee, ...foot, ...target, false);
    const fkBack = forwardKinematics2D(hip, knee, foot, backU, backL);
    expect(fkBack.footX).toBeCloseTo(target[0], 3);
    expect(fkBack.footY).toBeCloseTo(target[1], 3);

    // Foreleg knee bends further forward (+X) than hock-backward solution
    expect(fkFwd.kneeX).toBeGreaterThan(fkBack.kneeX + 0.15);
  });

  it("clamps safely without NaN for out-of-reach or collapsed targets", () => {
    const leg = SPECIES_RIGS.dog.legs[0]!;
    for (const [tx, ty] of [
      [leg.foot[0] + 5, leg.foot[1] - 5],
      [leg.hip[0], leg.hip[1]],
      [leg.hip[0], leg.hip[1] + 2],
    ] as const) {
      const [u, l] = solveLeg2Bone(
        leg.hip[0],
        leg.hip[1],
        leg.knee[0],
        leg.knee[1],
        leg.foot[0],
        leg.foot[1],
        tx,
        ty,
        leg.kneeForward,
      );
      expect(Number.isFinite(u)).toBe(true);
      expect(Number.isFinite(l)).toBe(true);
    }
  });
});

describe("assignAnimalSkin", () => {
  it("produces normalized valid 2-bone weights and monotonic descending leg progression", () => {
    const out: [number, number, number, number] = [0, 0, 0, 0];
    for (const species of ALL_SPECIES) {
      const rig = SPECIES_RIGS[species];
      const parts =
        rig.kind === "bird"
          ? ["body", "head", "tail", "wing_l", "wing_r"]
          : ["body", "head", "tail", "leg_fl", "leg_fr", "leg_rl", "leg_rr"];

      for (const part of parts) {
        for (const [x, y, z] of [
          [0, 0.2, 0],
          [0.25, 0.5, -0.15],
          [-0.35, 0.9, 0.2],
        ] as const) {
          assignAnimalSkin(species, part, x, y, z, out);
          expect(Number.isInteger(out[0]) && out[0] >= 0 && out[0] < ANIMAL_BONES).toBe(true);
          expect(Number.isInteger(out[1]) && out[1] >= 0 && out[1] < ANIMAL_BONES).toBe(true);
          expect(out[2] + out[3]).toBeCloseTo(1, 5);
          expect(out[2]).toBeGreaterThanOrEqual(0);
          expect(out[3]).toBeGreaterThanOrEqual(0);
        }
      }

      if (rig.kind === "quadruped") {
        // Guards against descending edge0 > edge1 inversion bug in blend3 / smoothstep
        const legParts = ["leg_fl", "leg_fr", "leg_rl", "leg_rr"] as const;
        for (let i = 0; i < rig.legs.length; i++) {
          const leg = rig.legs[i]!;
          const part = legParts[i]!;
          const atHip = [...assignAnimalSkin(species, part, leg.hip[0], leg.hip[1], leg.hip[2])];
          const atKnee = [
            ...assignAnimalSkin(species, part, leg.knee[0], leg.knee[1], leg.knee[2]),
          ];
          const atFoot = [
            ...assignAnimalSkin(species, part, leg.foot[0], leg.foot[1], leg.foot[2]),
          ];
          expect(atHip[0]).toBe(leg.upperBone);
          expect(atHip[2]).toBeGreaterThan(0.9);
          expect(atKnee[0] === leg.lowerBone || atKnee[1] === leg.lowerBone).toBe(true);
          expect(atFoot[1]).toBe(leg.footBone);
          expect(atFoot[3]).toBeGreaterThan(0.9);
        }
      }
    }

    // Pigeon lower legs below ankle threshold must transfer to foot bones rather than stay pinned to hips
    const pFoot = assignAnimalSkin("pigeon", "body", -0.01, 0.04, -0.036);
    expect(pFoot[1]).toBe(BIRD_BONE.legL);
    expect(pFoot[3]).toBeGreaterThan(0.9);
  });
});

describe("buildAnimalClipBank & pose invariants", () => {
  it("packs finite clip rows at expected DataTexture dimensions and samples cleanly", () => {
    const bank = buildAnimalClipBank();
    try {
      expect(bank.texture.image.width).toBe(ANIMAL_BONES * BONE_TEXELS);
      const totalRows = bank.texture.image.height;
      expect(totalRows).toBeGreaterThan(0);
      expect(totalRows % 24).toBe(0);

      const data = bank.texture.image.data as Float32Array;
      for (let i = 0; i < data.length; i++) {
        expect(Number.isFinite(data[i]!)).toBe(true);
      }

      const fallback = bank.clip("dog", "fly");
      expect(fallback.name).toBe("idle");

      const sample = bank.sampleNormalized("horse", "rear", 0.5);
      expect(sample.row0).toBeGreaterThanOrEqual(0);
      expect(sample.row1).toBeLessThan(totalRows);
      expect(sample.frac).toBeGreaterThanOrEqual(0);
      expect(sample.frac).toBeLessThan(1);
    } finally {
      bank.dispose();
    }
  });

  it("keeps quadruped feet on/above ground, folds grounded wings, and counter-pitches rearing rider", () => {
    const tmp = new Vector3();

    // Quadruped walk/sit/rear floor contact & lift
    for (const [species, clip] of [
      ["dog", "walk"],
      ["dog", "sit"],
      ["dog", "excited"],
      ["cat", "sit"],
      ["fox", "walk"],
      ["horse", "walk"],
      ["horse", "trot"],
      ["horse", "rear"],
    ] as const) {
      let minSoleY = Infinity;
      for (let f = 0; f < 12; f++) {
        const mats = evaluateClipMatrices(species, clip, f / 12);
        for (const leg of SPECIES_RIGS[species].legs) {
          tmp.set(leg.foot[0], leg.foot[1], leg.foot[2]).applyMatrix4(mats[leg.footBone]!);
          minSoleY = Math.min(minSoleY, tmp.y - leg.foot[1]);
        }
      }
      expect(minSoleY).toBeGreaterThan(-0.015);
      expect(clipStrideDistance(species, clip)).toBeGreaterThan(0);
    }

    // Pigeon idle wing fold vs spread flight wingbeat
    const outer = SPECIES_RIGS.pigeon.bones[BIRD_BONE.wlOut]!.head;
    const idleZ = Math.abs(
      tmp
        .set(outer[0], outer[1], outer[2] - 0.14)
        .applyMatrix4(evaluateClipMatrices("pigeon", "idle", 0)[BIRD_BONE.wlOut]!).z,
    );
    const flyZ = Math.abs(
      tmp
        .set(outer[0], outer[1], outer[2] - 0.14)
        .applyMatrix4(evaluateClipMatrices("pigeon", "fly", 0.25)[BIRD_BONE.wlOut]!).z,
    );
    expect(idleZ).toBeLessThan(flyZ * 0.7);

    // Horse rearing: horse pitches strongly upward while rider leans forward to balance
    const rearMats = evaluateClipMatrices("horse", "rear", 0.5);
    const q = new Quaternion();
    const chestWorldZ = new Vector3(1, 0, 0)
      .applyQuaternion(q.setFromRotationMatrix(rearMats[BONE.chest]!))
      .normalize().y;
    const riderWorldUpY = new Vector3(0, 1, 0)
      .applyQuaternion(q.setFromRotationMatrix(rearMats[BONE.riderTorso]!))
      .normalize().y;
    expect(chestWorldZ).toBeGreaterThan(0.5);
    expect(riderWorldUpY).toBeGreaterThan(0.95);
  });

  it("keeps dog excited barking animation unhurried and smooth frame-to-frame", () => {
    const bank = buildAnimalClipBank();
    try {
      const spec = bank.clip("dog", "excited");
      expect(spec.duration).toBeGreaterThanOrEqual(1.0);
      const qPrev = new Quaternion();
      const qCur = new Quaternion();
      let maxDelta = 0;
      const frames = spec.frames;
      for (let f = 0; f < frames; f++) {
        const cur = evaluateClipMatrices("dog", "excited", f / frames);
        const prev = evaluateClipMatrices("dog", "excited", ((f - 1 + frames) % frames) / frames);
        for (const bone of [BONE.chest, BONE.head, BONE.flUpper]) {
          qPrev.setFromRotationMatrix(prev[bone]!);
          qCur.setFromRotationMatrix(cur[bone]!);
          maxDelta = Math.max(maxDelta, qPrev.angleTo(qCur));
        }
      }
      expect(maxDelta).toBeLessThan(0.22);
    } finally {
      bank.dispose();
    }
  });

  it("declares all custom shader attributes/uniforms and preserves begin_vertex in animalMaterial", () => {
    const bank = buildAnimalClipBank();
    const material = animalMaterial(null, bank.texture);
    try {
      const shader = {
        defines: {},
        uniforms: {},
        vertexShader: ShaderLib.standard.vertexShader,
        fragmentShader: ShaderLib.standard.fragmentShader,
      } as WebGLProgramParametersWithUniforms;
      material.onBeforeCompile(shader, {} as never);

      expect(shader.uniforms.animalBones?.value).toBe(bank.texture);
      for (const decl of [
        "attribute float tint;",
        "attribute vec4 skin;",
        "attribute vec4 motion;",
        "attribute vec4 pose;",
        "uniform highp sampler2D animalBones;",
      ]) {
        expect(shader.vertexShader).toContain(decl);
      }
      expect(shader.vertexShader).toContain("#include <begin_vertex>");
      expect(shader.vertexShader.lastIndexOf("animalKeyed(")).toBeGreaterThan(
        shader.vertexShader.indexOf("#include <begin_vertex>"),
      );
    } finally {
      material.dispose();
      bank.dispose();
    }
  });
});
