import type { Species } from "./budget.ts";

export const ANIMAL_BONES = 22;
export const BONE_TEXELS = 3;

export const BONE = {
  hips: 0,
  spine: 1,
  chest: 2,
  neck: 3,
  head: 4,
  tail0: 5,
  tail1: 6,
  tail2: 7,
  flUpper: 8,
  flLower: 9,
  flFoot: 10,
  frUpper: 11,
  frLower: 12,
  frFoot: 13,
  rlUpper: 14,
  rlLower: 15,
  rlFoot: 16,
  rrUpper: 17,
  rrLower: 18,
  rrFoot: 19,
  riderTorso: 20,
  riderPlume: 21,
} as const;

export const BIRD_BONE = {
  hips: 0,
  chest: 1,
  neck: 2,
  head: 3,
  tail: 4,
  wlIn: 5,
  wlOut: 6,
  wrIn: 7,
  wrOut: 8,
  legL: 9,
  legR: 10,
} as const;

export interface BoneDef {
  parent: number;
  head: readonly [number, number, number];
}

export interface LegRest {
  upperBone: number;
  lowerBone: number;
  footBone: number;
  kneeForward: boolean;
  hip: readonly [number, number, number];
  knee: readonly [number, number, number];
  foot: readonly [number, number, number];
}

export interface SpeciesRig {
  kind: "quadruped" | "bird";
  bones: readonly BoneDef[];
  legs: readonly LegRest[];
  strideLength: number;
  /** Offset added to rider thigh/torso vertical X separation if needed for skinning. */
  hasRider?: boolean;
}

function quadBones(cfg: {
  hips: [number, number, number];
  spine: [number, number, number];
  chest: [number, number, number];
  neck: [number, number, number];
  head: [number, number, number];
  tail: [[number, number, number], [number, number, number], [number, number, number]];
  fl: [[number, number, number], [number, number, number], [number, number, number]];
  fr: [[number, number, number], [number, number, number], [number, number, number]];
  rl: [[number, number, number], [number, number, number], [number, number, number]];
  rr: [[number, number, number], [number, number, number], [number, number, number]];
  riderTorso?: [number, number, number];
  riderPlume?: [number, number, number];
}): { bones: BoneDef[]; legs: LegRest[] } {
  const bones: BoneDef[] = [
    { parent: -1, head: cfg.hips },
    { parent: BONE.hips, head: cfg.spine },
    { parent: BONE.spine, head: cfg.chest },
    { parent: BONE.chest, head: cfg.neck },
    { parent: BONE.neck, head: cfg.head },
    { parent: BONE.hips, head: cfg.tail[0] },
    { parent: BONE.tail0, head: cfg.tail[1] },
    { parent: BONE.tail1, head: cfg.tail[2] },
    { parent: BONE.chest, head: cfg.fl[0] },
    { parent: BONE.flUpper, head: cfg.fl[1] },
    { parent: BONE.flLower, head: cfg.fl[2] },
    { parent: BONE.chest, head: cfg.fr[0] },
    { parent: BONE.frUpper, head: cfg.fr[1] },
    { parent: BONE.frLower, head: cfg.fr[2] },
    { parent: BONE.hips, head: cfg.rl[0] },
    { parent: BONE.rlUpper, head: cfg.rl[1] },
    { parent: BONE.rlLower, head: cfg.rl[2] },
    { parent: BONE.hips, head: cfg.rr[0] },
    { parent: BONE.rrUpper, head: cfg.rr[1] },
    { parent: BONE.rrLower, head: cfg.rr[2] },
    { parent: BONE.spine, head: cfg.riderTorso ?? cfg.spine },
    { parent: BONE.riderTorso, head: cfg.riderPlume ?? cfg.riderTorso ?? cfg.spine },
  ];
  const legs: LegRest[] = [
    {
      upperBone: BONE.flUpper,
      lowerBone: BONE.flLower,
      footBone: BONE.flFoot,
      kneeForward: Boolean(cfg.riderTorso),
      hip: cfg.fl[0],
      knee: cfg.fl[1],
      foot: cfg.fl[2],
    },
    {
      upperBone: BONE.frUpper,
      lowerBone: BONE.frLower,
      footBone: BONE.frFoot,
      kneeForward: Boolean(cfg.riderTorso),
      hip: cfg.fr[0],
      knee: cfg.fr[1],
      foot: cfg.fr[2],
    },
    {
      upperBone: BONE.rlUpper,
      lowerBone: BONE.rlLower,
      footBone: BONE.rlFoot,
      kneeForward: false,
      hip: cfg.rl[0],
      knee: cfg.rl[1],
      foot: cfg.rl[2],
    },
    {
      upperBone: BONE.rrUpper,
      lowerBone: BONE.rrLower,
      footBone: BONE.rrFoot,
      kneeForward: false,
      hip: cfg.rr[0],
      knee: cfg.rr[1],
      foot: cfg.rr[2],
    },
  ];
  return { bones, legs };
}

function birdBones(cfg: {
  hips: [number, number, number];
  chest: [number, number, number];
  neck: [number, number, number];
  head: [number, number, number];
  tail: [number, number, number];
  wlIn: [number, number, number];
  wlOut: [number, number, number];
  wrIn: [number, number, number];
  wrOut: [number, number, number];
  legL: [number, number, number];
  legR: [number, number, number];
}): BoneDef[] {
  const list: BoneDef[] = Array.from({ length: ANIMAL_BONES }, () => ({
    parent: -1,
    head: cfg.hips,
  }));
  list[BIRD_BONE.hips] = { parent: -1, head: cfg.hips };
  list[BIRD_BONE.chest] = { parent: BIRD_BONE.hips, head: cfg.chest };
  list[BIRD_BONE.neck] = { parent: BIRD_BONE.chest, head: cfg.neck };
  list[BIRD_BONE.head] = { parent: BIRD_BONE.neck, head: cfg.head };
  list[BIRD_BONE.tail] = { parent: BIRD_BONE.hips, head: cfg.tail };
  list[BIRD_BONE.wlIn] = { parent: BIRD_BONE.chest, head: cfg.wlIn };
  list[BIRD_BONE.wlOut] = { parent: BIRD_BONE.wlIn, head: cfg.wlOut };
  list[BIRD_BONE.wrIn] = { parent: BIRD_BONE.chest, head: cfg.wrIn };
  list[BIRD_BONE.wrOut] = { parent: BIRD_BONE.wrIn, head: cfg.wrOut };
  list[BIRD_BONE.legL] = { parent: BIRD_BONE.hips, head: cfg.legL };
  list[BIRD_BONE.legR] = { parent: BIRD_BONE.hips, head: cfg.legR };
  return list;
}

const dogRig = quadBones({
  hips: [-0.18, 0.48, 0],
  spine: [0, 0.47, 0],
  chest: [0.18, 0.5, 0],
  neck: [0.28, 0.57, 0],
  head: [0.36, 0.68, 0],
  tail: [
    [-0.29, 0.51, 0],
    [-0.36, 0.62, 0],
    [-0.42, 0.72, 0],
  ],
  fl: [
    [0.18, 0.38, -0.078],
    [0.165, 0.225, -0.078],
    [0.19, 0.05, -0.078],
  ],
  fr: [
    [0.18, 0.38, 0.078],
    [0.165, 0.225, 0.078],
    [0.19, 0.05, 0.078],
  ],
  rl: [
    [-0.2, 0.39, -0.078],
    [-0.24, 0.18, -0.078],
    [-0.2, 0.05, -0.078],
  ],
  rr: [
    [-0.2, 0.39, 0.078],
    [-0.24, 0.18, 0.078],
    [-0.2, 0.05, 0.078],
  ],
});

const catRig = quadBones({
  hips: [-0.14, 0.34, 0],
  spine: [0, 0.35, 0],
  chest: [0.14, 0.35, 0],
  neck: [0.21, 0.4, 0],
  head: [0.26, 0.48, 0],
  tail: [
    [-0.21, 0.35, 0],
    [-0.3, 0.47, 0],
    [-0.37, 0.61, 0],
  ],
  fl: [
    [0.15, 0.27, -0.048],
    [0.145, 0.15, -0.048],
    [0.16, 0.035, -0.048],
  ],
  fr: [
    [0.15, 0.27, 0.048],
    [0.145, 0.15, 0.048],
    [0.16, 0.035, 0.048],
  ],
  rl: [
    [-0.15, 0.28, -0.048],
    [-0.18, 0.13, -0.048],
    [-0.15, 0.035, -0.048],
  ],
  rr: [
    [-0.15, 0.28, 0.048],
    [-0.18, 0.13, 0.048],
    [-0.15, 0.035, 0.048],
  ],
});

const foxRig = quadBones({
  hips: [-0.19, 0.45, 0],
  spine: [0, 0.46, 0],
  chest: [0.19, 0.47, 0],
  neck: [0.28, 0.55, 0],
  head: [0.36, 0.65, 0],
  tail: [
    [-0.28, 0.47, 0],
    [-0.48, 0.46, 0],
    [-0.67, 0.41, 0],
  ],
  fl: [
    [0.2, 0.38, -0.062],
    [0.19, 0.225, -0.062],
    [0.21, 0.045, -0.062],
  ],
  fr: [
    [0.2, 0.38, 0.062],
    [0.19, 0.225, 0.062],
    [0.21, 0.045, 0.062],
  ],
  rl: [
    [-0.2, 0.39, -0.062],
    [-0.24, 0.18, -0.062],
    [-0.2, 0.045, -0.062],
  ],
  rr: [
    [-0.2, 0.39, 0.062],
    [-0.24, 0.18, 0.062],
    [-0.2, 0.045, 0.062],
  ],
});

const horseRig = quadBones({
  hips: [-0.5, 1.18, 0],
  spine: [-0.08, 1.14, 0],
  chest: [0.36, 1.16, 0],
  neck: [0.48, 1.24, 0],
  head: [0.7, 1.86, 0],
  tail: [
    [-0.78, 1.3, 0],
    [-0.98, 1.05, 0],
    [-1.03, 0.68, 0],
  ],
  fl: [
    [0.38, 0.94, -0.16],
    [0.4, 0.48, -0.16],
    [0.39, 0.13, -0.16],
  ],
  fr: [
    [0.38, 0.94, 0.16],
    [0.4, 0.48, 0.16],
    [0.39, 0.13, 0.16],
  ],
  rl: [
    [-0.52, 1.0, -0.16],
    [-0.67, 0.54, -0.16],
    [-0.62, 0.14, -0.16],
  ],
  rr: [
    [-0.52, 1.0, 0.16],
    [-0.67, 0.54, 0.16],
    [-0.62, 0.14, 0.16],
  ],
  riderTorso: [-0.04, 1.4, 0],
  riderPlume: [-0.04, 2.48, 0],
});

export const SPECIES_RIGS: Record<Species, SpeciesRig> = {
  dog: { kind: "quadruped", ...dogRig, strideLength: 0.72 },
  cat: { kind: "quadruped", ...catRig, strideLength: 0.52 },
  fox: { kind: "quadruped", ...foxRig, strideLength: 0.74 },
  horse: { kind: "quadruped", ...horseRig, strideLength: 1.85, hasRider: true },
  pigeon: {
    kind: "bird",
    bones: birdBones({
      hips: [-0.04, 0.19, 0],
      chest: [0.05, 0.22, 0],
      neck: [0.11, 0.25, 0],
      head: [0.15, 0.29, 0],
      tail: [-0.15, 0.17, 0],
      wlIn: [0.03, 0.24, -0.085],
      wlOut: [0.01, 0.24, -0.165],
      wrIn: [0.03, 0.24, 0.085],
      wrOut: [0.01, 0.24, 0.165],
      legL: [-0.01, 0.13, -0.036],
      legR: [-0.01, 0.13, 0.036],
    }),
    legs: [],
    strideLength: 0.26,
  },
  duck: {
    kind: "bird",
    bones: birdBones({
      hips: [-0.04, 0.08, 0],
      chest: [0.08, 0.1, 0],
      neck: [0.18, 0.15, 0],
      head: [0.22, 0.28, 0],
      tail: [-0.22, 0.11, 0],
      wlIn: [0.02, 0.12, -0.12],
      wlOut: [-0.02, 0.12, -0.22],
      wrIn: [0.02, 0.12, 0.12],
      wrOut: [-0.02, 0.12, 0.22],
      legL: [0, 0.05, -0.04],
      legR: [0, 0.05, 0.04],
    }),
    legs: [],
    strideLength: 0.35,
  },
  swan: {
    kind: "bird",
    bones: birdBones({
      hips: [-0.08, 0.11, 0],
      chest: [0.14, 0.14, 0],
      neck: [0.3, 0.2, 0],
      head: [0.42, 0.56, 0],
      tail: [-0.42, 0.16, 0],
      wlIn: [0.05, 0.2, -0.14],
      wlOut: [-0.02, 0.2, -0.29],
      wrIn: [0.05, 0.2, 0.14],
      wrOut: [-0.02, 0.2, 0.29],
      legL: [0, 0.05, -0.06],
      legR: [0, 0.05, 0.06],
    }),
    legs: [],
    strideLength: 0.6,
  },
};

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const span = edge1 - edge0;
  if (Math.abs(span) < 1e-5) return x >= edge0 ? 1 : 0;
  const t = clamp((x - edge0) / span, 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Analytic 2-bone sagittal IK solver in the X-Y plane (+X forward, +Y up).
 * Returns world Z-rotation deltas `(upperDelta, lowerDelta)` relative to the rest segment vectors.
 * When `kneeForward` is true (forelegs), the knee bends forward (+X) relative to hip->target;
 * when false (hindlegs), the hock bends backward (-X).
 */
export function solveLeg2Bone(
  hipX: number,
  hipY: number,
  kneeRestX: number,
  kneeRestY: number,
  footRestX: number,
  footRestY: number,
  targetX: number,
  targetY: number,
  kneeForward: boolean,
): [number, number] {
  const u1x = kneeRestX - hipX;
  const u1y = kneeRestY - hipY;
  const u2x = footRestX - kneeRestX;
  const u2y = footRestY - kneeRestY;
  const L1 = Math.hypot(u1x, u1y);
  const L2 = Math.hypot(u2x, u2y);
  if (L1 < 1e-5 || L2 < 1e-5) return [0, 0];

  const restA1 = Math.atan2(u1y, u1x);
  const restA2 = Math.atan2(u2y, u2x);

  const dx = targetX - hipX;
  const dy = targetY - hipY;
  const rawD = Math.hypot(dx, dy);
  const minD = Math.abs(L1 - L2) + 1e-4;
  const maxD = (L1 + L2) * 0.996;
  const d = clamp(rawD, minD, maxD);
  const base = rawD > 1e-5 ? Math.atan2(dy, dx) : -Math.PI * 0.5;

  const cosAlpha = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const cosBeta = clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1);
  const alpha = Math.acos(cosAlpha);
  const beta = Math.acos(cosBeta);

  const bend = Math.PI - beta;
  const worldA1 = kneeForward ? base + alpha : base - alpha;
  const worldA2 = kneeForward ? worldA1 - bend : worldA1 + bend;

  const upperDelta = worldA1 - restA1;
  const lowerDelta = worldA2 - restA2 - upperDelta;
  return [upperDelta, lowerDelta];
}

function blend3(
  val: number,
  p0: number,
  p1: number,
  p2: number,
  b0: number,
  b1: number,
  b2: number,
  out: [number, number, number, number],
): void {
  const d01 = p1 - p0;
  const dir01 = d01 >= 0 ? 1 : -1;
  const mid01 = 0.5 * (p0 + p1);
  const span01 = Math.max(0.008, Math.abs(d01) * 0.4);
  const a =
    Math.abs(d01) < 1e-5 ? 1 : smoothstep(mid01 - dir01 * span01, mid01 + dir01 * span01, val);

  const d12 = p2 - p1;
  const dir12 = d12 >= 0 ? 1 : -1;
  const mid12 = 0.5 * (p1 + p2);
  const span12 = Math.max(0.008, Math.abs(d12) * 0.4);
  const b =
    Math.abs(d12) < 1e-5 ? 0 : smoothstep(mid12 - dir12 * span12, mid12 + dir12 * span12, val);

  const w0 = clamp(1 - a, 0, 1);
  const w2 = clamp(b, 0, 1);
  const w1 = Math.max(0, 1 - w0 - w2);
  if (w0 >= w2) {
    const s = w0 + w1;
    out[0] = b0;
    out[1] = b1;
    out[2] = s > 1e-5 ? w0 / s : 0;
    out[3] = s > 1e-5 ? w1 / s : 1;
  } else {
    const s = w1 + w2;
    out[0] = b1;
    out[1] = b2;
    out[2] = s > 1e-5 ? w1 / s : 1;
    out[3] = s > 1e-5 ? w2 / s : 0;
  }
}

function legPartIndex(suffix: string): number | undefined {
  switch (suffix) {
    case "leg_fl":
      return 0;
    case "leg_fr":
      return 1;
    case "leg_rl":
      return 2;
    case "leg_rr":
      return 3;
    default:
      return undefined;
  }
}

/**
 * Assigns smooth 2-bone skin weights `[bone0, bone1, weight0, weight1]` (`weight0 + weight1 === 1`)
 * for any vertex `(x, y, z)` in animal root space (`animals.glb` coordinates: +X fwd, +Y up, -Z left).
 */
export function assignAnimalSkin(
  species: Species,
  partSuffix: string,
  x: number,
  y: number,
  z: number,
  out: [number, number, number, number] = [0, 0, 1, 0],
): [number, number, number, number] {
  const rig = SPECIES_RIGS[species];
  if (rig.kind === "bird") {
    return assignBirdSkin(species, partSuffix, x, y, z, out);
  }

  const bones = rig.bones;
  if (partSuffix === "body") {
    if (rig.hasRider) {
      // Leather reins bridging rider hands (riderTorso) to horse bit (head)
      if (x > 0.36 && y > 1.38) {
        const t = clamp((x - 0.44) / 0.62, 0, 1);
        out[0] = BONE.riderTorso;
        out[1] = BONE.head;
        out[2] = 1 - t;
        out[3] = t;
        return out;
      }
      // Rider body, helmet, legs & boots above barrel or outside saddle flanks
      const isRider = y > 1.475 || (y > 0.88 && Math.abs(z) > 0.258 && x > -0.15 && x < 0.38);
      if (isRider) {
        if (x < -0.09 && y > 1.92) {
          const t = smoothstep(-0.09, -0.22, x);
          out[0] = BONE.riderTorso;
          out[1] = BONE.riderPlume;
          out[2] = 1 - t;
          out[3] = t;
          return out;
        }
        out[0] = BONE.riderTorso;
        out[1] = BONE.riderTorso;
        out[2] = 1;
        out[3] = 0;
        return out;
      }
    }
    blend3(
      x,
      bones[BONE.hips]!.head[0],
      bones[BONE.spine]!.head[0],
      bones[BONE.chest]!.head[0],
      BONE.hips,
      BONE.spine,
      BONE.chest,
      out,
    );
    return out;
  }

  if (partSuffix === "head") {
    const neck = bones[BONE.neck]!.head;
    const head = bones[BONE.head]!.head;
    const vx = head[0] - neck[0];
    const vy = head[1] - neck[1];
    const lenSq = Math.max(1e-5, vx * vx + vy * vy);
    const proj = ((x - neck[0]) * vx + (y - neck[1]) * vy) / lenSq;
    const t = smoothstep(0.2, 0.85, proj);
    out[0] = BONE.neck;
    out[1] = BONE.head;
    out[2] = 1 - t;
    out[3] = t;
    return out;
  }

  if (partSuffix === "tail") {
    const t0 = bones[BONE.tail0]!.head;
    const t2 = bones[BONE.tail2]!.head;
    const len = Math.max(0.05, Math.hypot(t2[0] - t0[0], t2[1] - t0[1]));
    const d = Math.hypot(x - t0[0], y - t0[1]) / len;
    blend3(d, 0, 0.5, 1.0, BONE.tail0, BONE.tail1, BONE.tail2, out);
    return out;
  }

  const legIdx = legPartIndex(partSuffix);
  if (legIdx !== undefined) {
    const leg = rig.legs[legIdx]!;
    blend3(
      y,
      leg.hip[1],
      leg.knee[1],
      leg.foot[1],
      leg.upperBone,
      leg.lowerBone,
      leg.footBone,
      out,
    );
    return out;
  }

  out[0] = BONE.hips;
  out[1] = BONE.hips;
  out[2] = 1;
  out[3] = 0;
  return out;
}

function assignBirdSkin(
  species: Species,
  partSuffix: string,
  x: number,
  y: number,
  z: number,
  out: [number, number, number, number],
): [number, number, number, number] {
  const bones = SPECIES_RIGS[species].bones;
  if (partSuffix === "wing_l" || partSuffix === "wing_r") {
    const innerBone = partSuffix === "wing_l" ? BIRD_BONE.wlIn : BIRD_BONE.wrIn;
    const outerBone = partSuffix === "wing_l" ? BIRD_BONE.wlOut : BIRD_BONE.wrOut;
    const innerZ = Math.abs(bones[innerBone]!.head[2]);
    const outerZ = Math.abs(bones[outerBone]!.head[2]);
    const t = smoothstep(innerZ + 0.015, outerZ + 0.04, Math.abs(z));
    out[0] = innerBone;
    out[1] = outerBone;
    out[2] = 1 - t;
    out[3] = t;
    return out;
  }
  if (partSuffix === "head") {
    const neck = bones[BIRD_BONE.neck]!.head;
    const head = bones[BIRD_BONE.head]!.head;
    const vx = head[0] - neck[0];
    const vy = head[1] - neck[1];
    const lenSq = Math.max(1e-5, vx * vx + vy * vy);
    const proj = ((x - neck[0]) * vx + (y - neck[1]) * vy) / lenSq;
    const t = smoothstep(0.15, 0.75, proj);
    out[0] = BIRD_BONE.neck;
    out[1] = BIRD_BONE.head;
    out[2] = 1 - t;
    out[3] = t;
    return out;
  }
  if (partSuffix === "tail") {
    out[0] = BIRD_BONE.tail;
    out[1] = BIRD_BONE.hips;
    out[2] = 1;
    out[3] = 0;
    return out;
  }
  // Bird body
  if (species === "pigeon" && y < 0.14) {
    const t = smoothstep(0.14, 0.115, y);
    const legBone = z < 0 ? BIRD_BONE.legL : BIRD_BONE.legR;
    out[0] = BIRD_BONE.hips;
    out[1] = legBone;
    out[2] = 1 - t;
    out[3] = t;
    return out;
  }
  const hipX = bones[BIRD_BONE.hips]!.head[0];
  const tailX = bones[BIRD_BONE.tail]!.head[0];
  if (x < hipX - 0.04) {
    const t = smoothstep(hipX - 0.04, tailX, x);
    out[0] = BIRD_BONE.hips;
    out[1] = BIRD_BONE.tail;
    out[2] = 1 - t;
    out[3] = t;
    return out;
  }
  const chestX = bones[BIRD_BONE.chest]!.head[0];
  const t = smoothstep(hipX, chestX, x);
  out[0] = BIRD_BONE.hips;
  out[1] = BIRD_BONE.chest;
  out[2] = 1 - t;
  out[3] = t;
  return out;
}
