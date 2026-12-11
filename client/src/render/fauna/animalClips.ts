import {
  DataTexture,
  Euler,
  FloatType,
  Matrix4,
  NearestFilter,
  Quaternion,
  RGBAFormat,
  Vector3,
} from "three";
import type { Species } from "./budget.ts";
import {
  ANIMAL_BONES,
  BIRD_BONE,
  BONE,
  BONE_TEXELS,
  SPECIES_RIGS,
  solveLeg2Bone,
} from "./animalRig.ts";

export type AnimalClipName =
  | "idle"
  | "walk"
  | "run"
  | "sit"
  | "sniff"
  | "excited"
  | "trot"
  | "rear"
  | "peck"
  | "fly"
  | "glide"
  | "dabble";

export interface ClipSpec {
  name: AnimalClipName;
  startRow: number;
  frames: number;
  duration: number;
  loop: boolean;
}

export interface ClipSample {
  row0: number;
  row1: number;
  frac: number;
}

export interface AnimalClipBank {
  texture: DataTexture;
  clip(species: Species, name: AnimalClipName): ClipSpec;
  sample(species: Species, name: AnimalClipName, timeSeconds: number): ClipSample;
  sampleNormalized(species: Species, name: AnimalClipName, phase01: number): ClipSample;
  dispose(): void;
}

const FRAMES = 24;
const CLIP_DEFS: Record<Species, { name: AnimalClipName; duration: number; loop: boolean }[]> = {
  dog: [
    { name: "idle", duration: 2.4, loop: true },
    { name: "walk", duration: 0.72, loop: true },
    { name: "run", duration: 0.46, loop: true },
    { name: "sit", duration: 1.8, loop: true },
    { name: "sniff", duration: 0.9, loop: true },
    { name: "excited", duration: 1.35, loop: true },
  ],
  cat: [
    { name: "idle", duration: 2.6, loop: true },
    { name: "sit", duration: 2.8, loop: true },
    { name: "walk", duration: 0.78, loop: true },
    { name: "run", duration: 0.44, loop: true },
  ],
  fox: [
    { name: "idle", duration: 2.5, loop: true },
    { name: "walk", duration: 0.68, loop: true },
    { name: "run", duration: 0.46, loop: true },
  ],
  horse: [
    { name: "idle", duration: 3.0, loop: true },
    { name: "walk", duration: 1.05, loop: true },
    { name: "trot", duration: 0.68, loop: true },
    { name: "rear", duration: 1.4, loop: false },
  ],
  pigeon: [
    { name: "idle", duration: 2.2, loop: true },
    { name: "walk", duration: 0.45, loop: true },
    { name: "peck", duration: 1.4, loop: true },
    { name: "fly", duration: 0.32, loop: true },
    { name: "glide", duration: 1.6, loop: true },
  ],
  duck: [
    { name: "idle", duration: 2.4, loop: true },
    { name: "dabble", duration: 1.6, loop: false },
    { name: "fly", duration: 0.36, loop: true },
  ],
  swan: [
    { name: "idle", duration: 3.2, loop: true },
    { name: "fly", duration: 0.54, loop: true },
  ],
};

export function speciesClips(species: Species): readonly AnimalClipName[] {
  return CLIP_DEFS[species].map((def) => def.name);
}

interface PoseInput {
  hipOffset: Vector3;
  rot: Euler[];
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const span = edge1 - edge0;
  if (Math.abs(span) < 1e-5) return x >= edge0 ? 1 : 0;
  const t = clamp((x - edge0) / span, 0, 1);
  return t * t * (3 - 2 * t);
}

function createPoseInput(): PoseInput {
  return {
    hipOffset: new Vector3(),
    rot: Array.from({ length: ANIMAL_BONES }, () => new Euler(0, 0, 0, "ZYX")),
  };
}

function resetPoseInput(p: PoseInput): void {
  p.hipOffset.set(0, 0, 0);
  for (const r of p.rot) r.set(0, 0, 0, "ZYX");
}

function footTrajectory(
  phase01: number,
  duty: number,
  stride: number,
  liftHeight: number,
  restFootX: number,
  groundY: number,
  stepShiftX = 0,
): { x: number; y: number; footPitchOffset: number } {
  const p = ((phase01 % 1) + 1) % 1;
  const center = restFootX + stepShiftX;
  if (p < duty) {
    const s = p / duty;
    // Planted stance moves backward relative to body velocity (from +stride/2 to -stride/2)
    const x = center + (0.5 - s) * stride;
    const toeEase = smoothstep(0.72, 1.0, s);
    return { x, y: groundY, footPitchOffset: 0.05 * (1 - s) - 0.14 * toeEase };
  }
  const s = (p - duty) / Math.max(1e-4, 1 - duty);
  const swingX = smoothstep(0, 1, s) + 0.06 * Math.sin(Math.PI * s);
  const x = center + (swingX - 0.5) * stride;
  const arc = Math.sin(Math.PI * Math.pow(s, 0.82));
  const y = groundY + liftHeight * arc;
  const footPitchOffset = -0.45 * Math.sin(Math.PI * s) + 0.16 * smoothstep(0.75, 1.0, s);
  return { x, y, footPitchOffset };
}

function makeScratch() {
  return {
    pose: createPoseInput(),
    localQ: Array.from({ length: ANIMAL_BONES }, () => new Quaternion()),
    localM: Array.from({ length: ANIMAL_BONES }, () => new Matrix4()),
    worldM: Array.from({ length: ANIMAL_BONES }, () => new Matrix4()),
    skinM: Array.from({ length: ANIMAL_BONES }, () => new Matrix4()),
    invParentM: new Matrix4(),
    offset: new Vector3(),
    scale: new Vector3(1, 1, 1),
    targetWorld: new Vector3(),
    targetLocal: new Vector3(),
    parentEuler: new Euler(0, 0, 0, "ZYX"),
    parentQuat: new Quaternion(),
    invRest: new Matrix4(),
  };
}

const SCRATCH = makeScratch();

function buildSpineChain(species: Species, s: ReturnType<typeof makeScratch>): void {
  const rig = SPECIES_RIGS[species];
  for (let b = 0; b < rig.bones.length; b++) {
    const def = rig.bones[b]!;
    if (def.parent < 0) {
      s.offset.set(
        def.head[0] + s.pose.hipOffset.x,
        def.head[1] + s.pose.hipOffset.y,
        def.head[2] + s.pose.hipOffset.z,
      );
    } else {
      const ph = rig.bones[def.parent]!.head;
      s.offset.set(def.head[0] - ph[0], def.head[1] - ph[1], def.head[2] - ph[2]);
    }
    s.localQ[b]!.setFromEuler(s.pose.rot[b]!);
    s.localM[b]!.compose(s.offset, s.localQ[b]!, s.scale);
    if (def.parent < 0) {
      s.worldM[b]!.copy(s.localM[b]!);
    } else {
      s.worldM[b]!.multiplyMatrices(s.worldM[def.parent]!, s.localM[b]!);
    }
  }
}

function applyLegIK(
  species: Species,
  s: ReturnType<typeof makeScratch>,
  legTargets: readonly { x: number; y: number; footPitchOffset: number; roll?: number }[],
): void {
  const rig = SPECIES_RIGS[species];
  for (let i = 0; i < rig.legs.length; i++) {
    const leg = rig.legs[i]!;
    const target = legTargets[i];
    if (!target) continue;
    const parentIdx = leg.upperBone <= BONE.frFoot ? BONE.chest : BONE.hips;
    const parentHead = rig.bones[parentIdx]!.head;
    const parentWorld = s.worldM[parentIdx]!;
    s.invParentM.copy(parentWorld).invert();
    s.targetWorld.set(target.x, target.y, leg.foot[2]);
    s.targetLocal.copy(s.targetWorld).applyMatrix4(s.invParentM);
    s.targetLocal.x += parentHead[0];
    s.targetLocal.y += parentHead[1];

    const [upperDelta, lowerDelta] = solveLeg2Bone(
      leg.hip[0],
      leg.hip[1],
      leg.knee[0],
      leg.knee[1],
      leg.foot[0],
      leg.foot[1],
      s.targetLocal.x,
      s.targetLocal.y,
      leg.kneeForward,
    );

    parentWorld.decompose(s.offset, s.parentQuat, s.scale);
    s.parentEuler.setFromQuaternion(s.parentQuat, "ZYX");
    const footLevel = -(s.parentEuler.z + upperDelta + lowerDelta) + target.footPitchOffset;

    s.pose.rot[leg.upperBone]!.set(target.roll ?? 0, 0, upperDelta, "ZYX");
    s.pose.rot[leg.lowerBone]!.set(0, 0, lowerDelta, "ZYX");
    s.pose.rot[leg.footBone]!.set(0, 0, footLevel, "ZYX");
  }
}

function finalizeSkinMatrices(species: Species, s: ReturnType<typeof makeScratch>): Matrix4[] {
  const rig = SPECIES_RIGS[species];
  for (let b = 0; b < rig.bones.length; b++) {
    const def = rig.bones[b]!;
    if (def.parent < 0) {
      s.offset.set(
        def.head[0] + s.pose.hipOffset.x,
        def.head[1] + s.pose.hipOffset.y,
        def.head[2] + s.pose.hipOffset.z,
      );
    } else {
      const ph = rig.bones[def.parent]!.head;
      s.offset.set(def.head[0] - ph[0], def.head[1] - ph[1], def.head[2] - ph[2]);
    }
    s.localQ[b]!.setFromEuler(s.pose.rot[b]!);
    s.localM[b]!.compose(s.offset, s.localQ[b]!, s.scale);
    if (def.parent < 0) {
      s.worldM[b]!.copy(s.localM[b]!);
    } else {
      s.worldM[b]!.multiplyMatrices(s.worldM[def.parent]!, s.localM[b]!);
    }
    s.invRest.makeTranslation(-def.head[0], -def.head[1], -def.head[2]);
    s.skinM[b]!.multiplyMatrices(s.worldM[b]!, s.invRest);
  }
  for (let b = rig.bones.length; b < ANIMAL_BONES; b++) {
    s.skinM[b]!.identity();
  }
  return s.skinM;
}

function evaluateQuadruped(species: Species, clip: AnimalClipName, phase01: number): Matrix4[] {
  const s = SCRATCH;
  const p = s.pose;
  resetPoseInput(p);
  const rig = SPECIES_RIGS[species];
  const tau = Math.PI * 2;
  const t = ((phase01 % 1) + 1) % 1;
  const height = rig.bones[BONE.hips]!.head[1];
  const isHorse = species === "horse";
  const isCat = species === "cat";
  const isFox = species === "fox";

  if (clip === "idle") {
    const breath = Math.sin(tau * t);
    const glance = Math.sin(tau * t + 0.8);
    p.hipOffset.set(0, height * 0.012 * breath, 0);
    p.rot[BONE.spine]!.set(0, 0, -0.02 * breath);
    p.rot[BONE.chest]!.set(0, 0.025 * glance, 0.03 * breath);
    p.rot[BONE.neck]!.set(0.03 * glance, 0.14 * Math.sin(tau * t), -0.06 + 0.05 * breath);
    p.rot[BONE.head]!.set(-0.04 * glance, 0.18 * glance, 0.08 * Math.sin(tau * t * 2));
    const swish = Math.sin(tau * t * (isHorse ? 2 : 3));
    p.rot[BONE.tail0]!.set(
      0,
      (isHorse ? 0.18 : 0.25) * swish,
      isHorse ? -0.08 : 0.1 + 0.05 * breath,
    );
    p.rot[BONE.tail1]!.set(
      0,
      (isHorse ? 0.22 : 0.35) * Math.sin(tau * t * (isHorse ? 2 : 3) - 0.8),
      0,
    );
    p.rot[BONE.tail2]!.set(
      0,
      (isHorse ? 0.26 : 0.42) * Math.sin(tau * t * (isHorse ? 2 : 3) - 1.5),
      0,
    );
    if (isHorse) {
      p.rot[BONE.riderTorso]!.set(0, 0.05 * glance, -0.03 * breath);
      p.rot[BONE.riderPlume]!.set(0, 0.12 * Math.sin(tau * t + 0.4), 0.06 * Math.sin(tau * t));
    }
    buildSpineChain(species, s);
    applyLegIK(
      species,
      s,
      rig.legs.map((l) => ({ x: l.foot[0], y: l.foot[1], footPitchOffset: 0 })),
    );
    return finalizeSkinMatrices(species, s);
  }

  if (clip === "sit") {
    const drop = isCat ? -0.155 : -0.195;
    p.hipOffset.set(-height * 0.08, drop, 0);
    p.rot[BONE.hips]!.set(0, 0, isCat ? 0.62 : 0.56);
    p.rot[BONE.spine]!.set(0, 0, -0.06);
    p.rot[BONE.chest]!.set(0, 0.04 * Math.sin(tau * t), -0.08);
    p.rot[BONE.neck]!.set(0.05 * Math.sin(tau * t), 0.18 * Math.sin(tau * t), -0.18);
    p.rot[BONE.head]!.set(-0.08 * Math.sin(tau * t), 0.16 * Math.cos(tau * t), -0.2);

    if (isCat) {
      // Traveling S-wave doorstep tail with tip flick
      const flick = Math.pow(Math.max(0, Math.sin(tau * t + 0.7)), 6);
      p.rot[BONE.tail0]!.set(0, 0.32 * Math.sin(tau * t), -0.48 + 0.14 * flick);
      p.rot[BONE.tail1]!.set(0, 0.48 * Math.sin(tau * t - 0.9), 0.2 + 0.18 * flick);
      p.rot[BONE.tail2]!.set(0, 0.62 * Math.sin(tau * t - 1.8), 0.28 + 0.22 * flick);
    } else {
      const wag = Math.sin(tau * t * 3);
      p.rot[BONE.tail0]!.set(0, 0.42 * wag, -0.35);
      p.rot[BONE.tail1]!.set(0, 0.48 * Math.sin(tau * t * 3 - 0.7), 0.16);
      p.rot[BONE.tail2]!.set(0, 0.55 * Math.sin(tau * t * 3 - 1.4), 0.18);
    }

    buildSpineChain(species, s);
    // Front legs planted straight under raised chest; hind legs folded forward neatly along ground
    const hindFwd = isCat ? 0.13 : 0.17;
    const foreFwd = isCat ? 0.04 : 0.05;
    applyLegIK(species, s, [
      { x: rig.legs[0]!.foot[0] + foreFwd, y: rig.legs[0]!.foot[1], footPitchOffset: 0 },
      { x: rig.legs[1]!.foot[0] + foreFwd, y: rig.legs[1]!.foot[1], footPitchOffset: 0 },
      { x: rig.legs[2]!.foot[0] + hindFwd, y: rig.legs[2]!.foot[1] + 0.01, footPitchOffset: 0.04 },
      { x: rig.legs[3]!.foot[0] + hindFwd, y: rig.legs[3]!.foot[1] + 0.01, footPitchOffset: 0.04 },
    ]);
    return finalizeSkinMatrices(species, s);
  }

  if (clip === "rear") {
    // Smooth 0->1->0 rearing curve over phase01: hind legs anchored while forehand & rider rise
    const env = Math.sin(Math.PI * t);
    const kick = Math.sin(tau * t * 2.5);
    p.hipOffset.set(-0.08 * env, -0.14 * env, 0);
    p.rot[BONE.hips]!.set(0, 0, 0.48 * env);
    p.rot[BONE.spine]!.set(0, 0, 0.14 * env);
    p.rot[BONE.chest]!.set(0, 0.04 * env * kick, 0.12 * env);
    p.rot[BONE.neck]!.set(0, 0.08 * env * Math.sin(tau * t), -0.24 * env);
    p.rot[BONE.head]!.set(0, -0.06 * env, -0.2 * env);
    p.rot[BONE.tail0]!.set(0, 0, -0.28 * env);
    p.rot[BONE.tail1]!.set(0, 0.14 * kick * env, -0.18 * env);
    p.rot[BONE.tail2]!.set(0, 0.22 * kick * env, -0.1 * env);
    // Cavalry rider leans forward in balance over withers rather than tipping backward
    p.rot[BONE.riderTorso]!.set(0, 0, -0.58 * env);
    p.rot[BONE.riderPlume]!.set(0, 0.15 * kick * env, -0.28 * env);

    buildSpineChain(species, s);
    // Hind hooves stay planted on ground via 2-bone IK (flexing hocks deeply)
    const hindTargets = [rig.legs[2]!, rig.legs[3]!].map((l) => ({
      x: l.foot[0] - 0.05 * env,
      y: l.foot[1],
      footPitchOffset: 0,
    }));
    const flRestX = rig.legs[0]!.foot[0];
    const flRestY = rig.legs[0]!.foot[1];
    // Forelegs rise with chest and paw/tuck dynamically while env ramps up
    const flLift = 0.62 * env + 0.12 * env * Math.max(0, kick);
    const frLift = 0.52 * env + 0.12 * env * Math.max(0, -kick);
    applyLegIK(species, s, [
      {
        x: flRestX - 0.16 * env - 0.12 * env * kick,
        y: flRestY + flLift,
        footPitchOffset: -0.75 * env,
      },
      {
        x: flRestX - 0.08 * env + 0.12 * env * kick,
        y: flRestY + frLift,
        footPitchOffset: -0.65 * env,
      },
      hindTargets[0]!,
      hindTargets[1]!,
    ]);
    return finalizeSkinMatrices(species, s);
  }

  if (clip === "excited") {
    // Natural double-bark + alert stance: anticipation crouch -> upward bark nod -> attentive tail wag
    const pulse = (center: number, width: number) => Math.exp(-Math.pow((t - center) / width, 2));
    const bark = Math.min(1, pulse(0.18, 0.075) + 0.9 * pulse(0.44, 0.08));
    const dip = Math.min(1, pulse(0.1, 0.06) + 0.8 * pulse(0.36, 0.06));
    const sway = Math.sin(tau * t);
    const wag = Math.sin(tau * t * 3);
    p.hipOffset.set(0, height * (-0.025 - 0.025 * dip + 0.015 * bark), 0);
    p.rot[BONE.hips]!.set(0, 0, -0.04 * dip + 0.03 * bark);
    p.rot[BONE.spine]!.set(0, 0, -0.03 * dip + 0.04 * bark);
    p.rot[BONE.chest]!.set(0, 0.03 * sway, -0.04 * dip + 0.08 * bark);
    p.rot[BONE.neck]!.set(0, 0.06 * sway, -0.06 * dip + 0.14 * bark);
    p.rot[BONE.head]!.set(0.07 * sway, 0.08 * sway, -0.05 * dip + 0.18 * bark);
    p.rot[BONE.tail0]!.set(0.06 * wag, 0.32 * wag, 0.28 + 0.06 * bark);
    p.rot[BONE.tail1]!.set(0, 0.38 * Math.sin(tau * t * 3 - 0.65), 0.14);
    p.rot[BONE.tail2]!.set(0, 0.44 * Math.sin(tau * t * 3 - 1.3), 0.1);
    buildSpineChain(species, s);
    applyLegIK(species, s, [
      {
        x: rig.legs[0]!.foot[0] + 0.02 * bark,
        y: rig.legs[0]!.foot[1] + 0.02 * bark,
        footPitchOffset: -0.1 * bark,
      },
      { x: rig.legs[1]!.foot[0], y: rig.legs[1]!.foot[1], footPitchOffset: 0 },
      { x: rig.legs[2]!.foot[0], y: rig.legs[2]!.foot[1], footPitchOffset: 0 },
      { x: rig.legs[3]!.foot[0], y: rig.legs[3]!.foot[1], footPitchOffset: 0 },
    ]);
    return finalizeSkinMatrices(species, s);
  }

  if (clip === "run") {
    // 4-beat rotary bounding gallop with spine flexion/extension + airborne phase
    const phaseJump = Math.sin(tau * t);
    const bounce = height * (-0.03 + 0.12 * Math.sin(tau * t - 0.4));
    const spineFlex = 0.24 * Math.sin(tau * t + 0.5);
    p.hipOffset.set(0, bounce, 0);
    p.rot[BONE.hips]!.set(0, 0, spineFlex * 0.9);
    p.rot[BONE.spine]!.set(0, 0, -spineFlex * 1.15);
    p.rot[BONE.chest]!.set(0, 0.04 * Math.sin(tau * t), -spineFlex * 0.85);
    // Head stays nearly horizontal for target fixation
    p.rot[BONE.neck]!.set(0, 0, spineFlex * 0.75);
    p.rot[BONE.head]!.set(0, 0, 0.25 * spineFlex);
    p.rot[BONE.tail0]!.set(0, 0.14 * Math.sin(tau * t), -0.18 - 0.15 * spineFlex);
    p.rot[BONE.tail1]!.set(0, 0.2 * Math.sin(tau * t - 0.6), -0.12 * phaseJump);
    p.rot[BONE.tail2]!.set(0, 0.24 * Math.sin(tau * t - 1.2), -0.14 * phaseJump);
    buildSpineChain(species, s);

    const stride = rig.strideLength * 0.46;
    const lift = height * 0.24;
    const phases = [t + 0.08, t + 0.22, t + 0.54, t + 0.68];
    const targets = rig.legs.map((leg, idx) =>
      footTrajectory(phases[idx]!, 0.34, stride, lift, leg.foot[0], leg.foot[1]),
    );
    applyLegIK(species, s, targets);
    return finalizeSkinMatrices(species, s);
  }

  if (clip === "sniff") {
    // Slow prowling sniff walk with nose hovering near ground
    const stepBob = Math.sin(tau * t * 2);
    const sniffSweep = Math.sin(tau * t * 2);
    p.hipOffset.set(0, height * (-0.025 + 0.02 * stepBob), 0);
    p.rot[BONE.hips]!.set(0.05 * Math.sin(tau * t), 0, -0.03);
    p.rot[BONE.spine]!.set(0, 0.06 * Math.sin(tau * t), -0.06);
    p.rot[BONE.chest]!.set(0, 0.08 * Math.sin(tau * t), -0.14);
    p.rot[BONE.neck]!.set(
      0.08 * sniffSweep,
      0.22 * sniffSweep,
      -0.58 + 0.06 * Math.sin(tau * t * 4),
    );
    p.rot[BONE.head]!.set(
      0.06 * sniffSweep,
      0.16 * sniffSweep,
      -0.25 - 0.08 * Math.sin(tau * t * 4),
    );
    p.rot[BONE.tail0]!.set(0, 0.22 * Math.sin(tau * t * 2), 0.12);
    p.rot[BONE.tail1]!.set(0, 0.28 * Math.sin(tau * t * 2 - 0.7), 0.08);
    p.rot[BONE.tail2]!.set(0, 0.34 * Math.sin(tau * t * 2 - 1.4), 0.06);
    buildSpineChain(species, s);
    const phases = [t + 0.25, t + 0.75, t, t + 0.5];
    const stride = rig.strideLength * 0.36;
    const lift = height * 0.16;
    applyLegIK(
      species,
      s,
      rig.legs.map((leg, i) =>
        footTrajectory(phases[i]!, 0.66, stride, lift, leg.foot[0], leg.foot[1]),
      ),
    );
    return finalizeSkinMatrices(species, s);
  }

  // Default: "walk" or "trot"
  const isTrot = clip === "trot";
  const bob = Math.sin(tau * t * 2);
  const lateralRoll = Math.sin(tau * t);
  const bobAmp = isTrot ? height * 0.045 : height * 0.022;
  p.hipOffset.set(0, -height * 0.025 + bobAmp * (isTrot ? Math.abs(bob) : bob), 0);
  p.rot[BONE.hips]!.set((isCat ? 0.065 : 0.04) * lateralRoll, 0.04 * lateralRoll, 0.025 * bob);
  p.rot[BONE.spine]!.set(0, -0.05 * lateralRoll, -0.045 * bob);
  p.rot[BONE.chest]!.set(-0.04 * lateralRoll, 0.05 * lateralRoll, 0.03 * bob);

  if (isHorse) {
    // Classic 2-beat equine walk head-nod vs crisp steady carriage at trot
    p.rot[BONE.neck]!.set(0, 0.04 * lateralRoll, (isTrot ? -0.04 : -0.1) * bob - 0.04);
    p.rot[BONE.head]!.set(0, 0.03 * lateralRoll, (isTrot ? 0.03 : 0.08) * bob);
    p.rot[BONE.riderTorso]!.set(0, 0, -0.06 * bob - (isTrot ? 0.08 : 0.02));
    p.rot[BONE.riderPlume]!.set(0, 0.08 * lateralRoll, -0.14 * Math.sin(tau * t * 2 - 0.6));
  } else if (isCat || isFox) {
    // Feline/vulpine shoulder glide with stabilized head
    p.rot[BONE.neck]!.set(0, -0.04 * lateralRoll, -0.04 * bob);
    p.rot[BONE.head]!.set(0, -0.03 * lateralRoll, 0.05 * bob);
  } else {
    p.rot[BONE.neck]!.set(0, 0.05 * lateralRoll, -0.05 * bob);
    p.rot[BONE.head]!.set(0, 0.04 * lateralRoll, 0.06 * bob);
  }

  const tailFreq = isHorse ? 1 : 2;
  p.rot[BONE.tail0]!.set(
    0,
    (isHorse ? 0.14 : 0.24) * Math.sin(tau * t * tailFreq),
    isHorse ? -0.05 : 0.08 + 0.04 * bob,
  );
  p.rot[BONE.tail1]!.set(0, (isHorse ? 0.18 : 0.34) * Math.sin(tau * t * tailFreq - 0.7), 0);
  p.rot[BONE.tail2]!.set(0, (isHorse ? 0.22 : 0.42) * Math.sin(tau * t * tailFreq - 1.4), 0);

  buildSpineChain(species, s);

  const legPhases = isTrot ? [t, t + 0.5, t + 0.5, t] : [t + 0.25, t + 0.75, t, t + 0.5];
  const duty = isTrot ? 0.52 : 0.62;
  const stride = rig.strideLength * (isHorse ? (isTrot ? 0.42 : 0.34) : 0.38);
  const lift = height * (isTrot ? 0.22 : isHorse ? 0.16 : 0.14);
  const shift = isCat ? 0.015 : 0;
  applyLegIK(
    species,
    s,
    rig.legs.map((leg, idx) =>
      footTrajectory(legPhases[idx]!, duty, stride, lift, leg.foot[0], leg.foot[1], shift),
    ),
  );
  return finalizeSkinMatrices(species, s);
}

function evaluateBird(species: Species, clip: AnimalClipName, phase01: number): Matrix4[] {
  const s = SCRATCH;
  const p = s.pose;
  resetPoseInput(p);
  const t = ((phase01 % 1) + 1) % 1;
  const tau = Math.PI * 2;
  const isPigeon = species === "pigeon";
  const isDuck = species === "duck";
  const isSwan = species === "swan";

  // Folded rest pose for grounded wings (about local X: -left side folds DOWN, +right side folds DOWN)
  const foldAngle = isPigeon ? 1.24 : isDuck ? 1.22 : 1.24;
  const setFoldedWings = (sweep = 0) => {
    p.rot[BIRD_BONE.wlIn]!.set(-foldAngle, sweep, 0.06);
    p.rot[BIRD_BONE.wlOut]!.set(0.14, 0.15, 0);
    p.rot[BIRD_BONE.wrIn]!.set(foldAngle, -sweep, 0.06);
    p.rot[BIRD_BONE.wrOut]!.set(-0.14, -0.15, 0);
  };

  if (clip === "idle") {
    const breath = Math.sin(tau * t);
    // Quick snap-and-hold avian head glance on pigeon/duck; graceful S-sway on swan
    const glance = isSwan ? Math.sin(tau * t) * 0.18 : Math.tanh(4 * Math.sin(tau * t)) * 0.22;
    p.hipOffset.set(0, (isPigeon ? 0.004 : 0.014) * breath, 0);
    p.rot[BIRD_BONE.chest]!.set(0, 0, 0.04 * breath);
    p.rot[BIRD_BONE.neck]!.set(
      0.04 * glance,
      glance * (isSwan ? 0.6 : 0.8),
      0.1 * breath * (isSwan ? 1.5 : 0.4),
    );
    p.rot[BIRD_BONE.head]!.set(-0.03 * glance, glance * 0.9, -0.06 * breath);
    p.rot[BIRD_BONE.tail]!.set(0, 0.08 * Math.sin(tau * t * 2), 0.06 * breath);
    setFoldedWings(0.05);
    buildSpineChain(species, s);
    return finalizeSkinMatrices(species, s);
  }

  if (clip === "walk") {
    // Signature pigeon head-bob walk + stepping pink legs
    const step = Math.sin(tau * t);
    const headThrust = Math.pow(Math.max(0, Math.sin(tau * t * 2 - 0.5)), 2);
    p.hipOffset.set(0, 0.01 * Math.abs(step), 0);
    p.rot[BIRD_BONE.hips]!.set(0.05 * step, 0, -0.04);
    p.rot[BIRD_BONE.chest]!.set(-0.04 * step, 0, 0.04 * Math.sin(tau * t * 2));
    p.rot[BIRD_BONE.neck]!.set(0, 0, -0.34 * headThrust + 0.12);
    p.rot[BIRD_BONE.head]!.set(0, 0, 0.32 * headThrust - 0.08);
    p.rot[BIRD_BONE.tail]!.set(0, 0.08 * step, 0.06);
    p.rot[BIRD_BONE.legL]!.set(0, 0, 0.42 * step);
    p.rot[BIRD_BONE.legR]!.set(0, 0, -0.42 * step);
    setFoldedWings(0.04);
    buildSpineChain(species, s);
    return finalizeSkinMatrices(species, s);
  }

  if (clip === "peck") {
    // Multi-tap pavement peck then alert look up
    const tap =
      Math.exp(-Math.pow((t - 0.25) / 0.07, 2)) + 0.85 * Math.exp(-Math.pow((t - 0.45) / 0.07, 2));
    const look = smoothstep(0.58, 0.72, t) * (1 - smoothstep(0.85, 0.98, t));
    p.rot[BIRD_BONE.chest]!.set(0, 0, -0.36 * tap + 0.08 * look);
    p.rot[BIRD_BONE.neck]!.set(0, 0.22 * look, -0.58 * tap + 0.18 * look);
    p.rot[BIRD_BONE.head]!.set(0, 0.25 * look, -0.35 * tap - 0.12 * look);
    p.rot[BIRD_BONE.tail]!.set(0, 0, 0.34 * tap);
    setFoldedWings(0.04);
    buildSpineChain(species, s);
    return finalizeSkinMatrices(species, s);
  }

  if (clip === "dabble") {
    // Duck tails-up dabbling (0->1 curve driven cleanly by age/1.6)
    const dip = Math.sin(Math.PI * t);
    const shake = t > 0.75 ? Math.sin((t - 0.75) * 40) * 0.25 : 0;
    p.hipOffset.set(0, -0.05 * dip, 0);
    p.rot[BIRD_BONE.hips]!.set(0, 0, -0.95 * dip);
    p.rot[BIRD_BONE.chest]!.set(0, 0, -0.22 * dip);
    p.rot[BIRD_BONE.neck]!.set(0, shake, -0.25 * dip);
    p.rot[BIRD_BONE.head]!.set(0, shake * 1.4, 0.15 * dip);
    p.rot[BIRD_BONE.tail]!.set(0, 0.22 * Math.sin(tau * t * 3), 0.35 * dip);
    setFoldedWings(-0.08 * dip);
    buildSpineChain(species, s);
    return finalizeSkinMatrices(species, s);
  }

  if (clip === "glide") {
    const soar = Math.sin(tau * t);
    p.hipOffset.set(0, 0.018 * soar, 0);
    p.rot[BIRD_BONE.chest]!.set(0, 0, -0.04 * soar);
    p.rot[BIRD_BONE.neck]!.set(0, 0, -0.08);
    p.rot[BIRD_BONE.head]!.set(0, 0.06 * soar, 0.06);
    p.rot[BIRD_BONE.tail]!.set(0, 0, 0.05);
    p.rot[BIRD_BONE.wlIn]!.set(0.22 + 0.05 * soar, 0.08, 0.04);
    p.rot[BIRD_BONE.wlOut]!.set(0.12 - 0.04 * soar, 0.12, 0);
    p.rot[BIRD_BONE.wrIn]!.set(-0.22 - 0.05 * soar, -0.08, 0.04);
    p.rot[BIRD_BONE.wrOut]!.set(-0.12 + 0.04 * soar, -0.12, 0);
    p.rot[BIRD_BONE.legL]!.set(0, 0, -1.22);
    p.rot[BIRD_BONE.legR]!.set(0, 0, -1.22);
    buildSpineChain(species, s);
    return finalizeSkinMatrices(species, s);
  }

  // "fly": figure-8 2-segment wingbeat (full downstroke + folded-wrist upstroke + tucked feet)
  const flapPhase = tau * t;
  const stroke = Math.cos(flapPhase); // +1 top of stroke -> -1 bottom power stroke
  const downstrokeWeight = Math.max(0, -Math.sin(flapPhase));
  const upstrokeFold = Math.max(0, Math.sin(flapPhase));
  const innerFlap = isSwan ? 0.72 * stroke + 0.08 : 0.88 * stroke + 0.06;
  const outerLag = -0.35 * Math.sin(flapPhase) - 0.65 * upstrokeFold;
  const fwdSweep = 0.28 * downstrokeWeight - 0.22 * upstrokeFold;

  p.hipOffset.set(0, (isSwan ? 0.06 : 0.024) * -stroke, 0);
  p.rot[BIRD_BONE.hips]!.set(0, 0, 0.06 * stroke);
  p.rot[BIRD_BONE.chest]!.set(0, 0, -0.08 * stroke);
  p.rot[BIRD_BONE.neck]!.set(0, 0, -0.12 - 0.05 * stroke);
  p.rot[BIRD_BONE.head]!.set(0, 0, 0.1 + 0.06 * stroke);
  p.rot[BIRD_BONE.tail]!.set(0, 0, 0.12 * stroke);
  p.rot[BIRD_BONE.wlIn]!.set(innerFlap, fwdSweep, 0);
  p.rot[BIRD_BONE.wlOut]!.set(outerLag, 0.12 * upstrokeFold, 0);
  p.rot[BIRD_BONE.wrIn]!.set(-innerFlap, -fwdSweep, 0);
  p.rot[BIRD_BONE.wrOut]!.set(-outerLag, -0.12 * upstrokeFold, 0);
  p.rot[BIRD_BONE.legL]!.set(0, 0, -1.22);
  p.rot[BIRD_BONE.legR]!.set(0, 0, -1.22);
  buildSpineChain(species, s);
  return finalizeSkinMatrices(species, s);
}

/** Ground travel distance (metres) covered per full cycle so planted stance feet match movement with zero slip. */
export function clipStrideDistance(species: Species, clip: AnimalClipName): number {
  const base = SPECIES_RIGS[species].strideLength;
  switch (clip) {
    case "run":
      return (base * 0.46) / 0.34;
    case "trot":
      return (base * 0.42) / 0.52;
    case "sniff":
      return (base * 0.36) / 0.66;
    case "walk":
      if (species === "horse") return (base * 0.34) / 0.62;
      if (species === "pigeon") return base;
      return (base * 0.38) / 0.62;
    default:
      return base;
  }
}

/** Evaluates full 22-bone skinning matrices for a `(species, clip, phase01)` pose. */
export function evaluateClipMatrices(
  species: Species,
  clip: AnimalClipName,
  phase01: number,
): Matrix4[] {
  const rig = SPECIES_RIGS[species];
  return rig.kind === "bird"
    ? evaluateBird(species, clip, phase01)
    : evaluateQuadruped(species, clip, phase01);
}

export function buildAnimalClipBank(): AnimalClipBank {
  const defs = Object.entries(CLIP_DEFS) as [
    Species,
    { name: AnimalClipName; duration: number; loop: boolean }[],
  ][];
  const totalRows = defs.reduce((sum, [, list]) => sum + list.length * FRAMES, 0);
  const width = ANIMAL_BONES * BONE_TEXELS;
  const data = new Float32Array(width * totalRows * 4);
  const specs = new Map<Species, Map<AnimalClipName, ClipSpec>>();

  let row = 0;
  for (const [species, list] of defs) {
    const byName = new Map<AnimalClipName, ClipSpec>();
    for (const def of list) {
      const startRow = row;
      byName.set(def.name, {
        name: def.name,
        startRow,
        frames: FRAMES,
        duration: def.duration,
        loop: def.loop,
      });
      for (let f = 0; f < FRAMES; f++) {
        const phase = def.loop ? f / FRAMES : f / Math.max(1, FRAMES - 1);
        const matrices = evaluateClipMatrices(species, def.name, phase);
        const rowOffset = (startRow + f) * width * 4;
        for (let b = 0; b < ANIMAL_BONES; b++) {
          const e = matrices[b]!.elements;
          const base = rowOffset + b * BONE_TEXELS * 4;
          data[base] = e[0]!;
          data[base + 1] = e[4]!;
          data[base + 2] = e[8]!;
          data[base + 3] = e[12]!;
          data[base + 4] = e[1]!;
          data[base + 5] = e[5]!;
          data[base + 6] = e[9]!;
          data[base + 7] = e[13]!;
          data[base + 8] = e[2]!;
          data[base + 9] = e[6]!;
          data[base + 10] = e[10]!;
          data[base + 11] = e[14]!;
        }
      }
      row += FRAMES;
    }
    specs.set(species, byName);
  }

  const texture = new DataTexture(data, width, totalRows, RGBAFormat, FloatType);
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  const resolve = (species: Species, name: AnimalClipName): ClipSpec => {
    const map = specs.get(species)!;
    return map.get(name) ?? map.get("idle")!;
  };

  const sampleNormalized = (
    species: Species,
    name: AnimalClipName,
    phase01: number,
  ): ClipSample => {
    const spec = resolve(species, name);
    if (spec.loop) {
      const p = ((phase01 % 1) + 1) % 1;
      const scaled = p * spec.frames;
      const f0 = Math.floor(scaled) % spec.frames;
      const f1 = (f0 + 1) % spec.frames;
      return {
        row0: spec.startRow + f0,
        row1: spec.startRow + f1,
        frac: scaled - Math.floor(scaled),
      };
    }
    const p = clamp(phase01, 0, 1);
    const scaled = p * (spec.frames - 1);
    const f0 = Math.min(spec.frames - 1, Math.floor(scaled));
    const f1 = Math.min(spec.frames - 1, f0 + 1);
    return {
      row0: spec.startRow + f0,
      row1: spec.startRow + f1,
      frac: scaled - f0,
    };
  };

  return {
    texture,
    clip: resolve,
    sample: (species, name, timeSeconds) => {
      const spec = resolve(species, name);
      return sampleNormalized(species, name, timeSeconds / Math.max(1e-4, spec.duration));
    },
    sampleNormalized,
    dispose: () => texture.dispose(),
  };
}

let sharedBank: AnimalClipBank | undefined;

export function getAnimalClipBank(): AnimalClipBank {
  if (!sharedBank) sharedBank = buildAnimalClipBank();
  return sharedBank;
}
