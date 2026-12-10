import { mulberry32 } from "@taxiworld/shared";
import { InstancedBufferAttribute, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { AIR_MAX_LIFE, AirStripes, type AirEmitState } from "./airStripes.ts";

const STEP = 1 / 60;
const BASE_POSE = { x: 0, y: 0, z: 4, heading: 0 };
const BASE_STATE: AirEmitState = {
  active: true,
  airTime: -1,
  boost: false,
  groundHeight: 0,
  reachAlong: 1,
  reachAcross: 1,
  bodyScale: 1,
  doubleDecker: false,
};

function readParticles(air: AirStripes) {
  const mat = air.mesh.instanceMatrix.array;
  const meta = (air.mesh.geometry.getAttribute("aMeta") as InstancedBufferAttribute).array;
  const fill = (air.mesh.geometry.getAttribute("aFill") as InstancedBufferAttribute).array;
  const items: {
    x: number;
    y: number;
    z: number;
    kind: number;
    r: number;
    g: number;
    b: number;
  }[] = [];
  for (let i = 0; i < air.count; i++) {
    items.push({
      x: mat[i * 16 + 12]!,
      y: mat[i * 16 + 13]!,
      z: mat[i * 16 + 14]!,
      kind: meta[i * 4 + 1]!,
      r: fill[i * 3]!,
      g: fill[i * 3 + 1]!,
      b: fill[i * 3 + 2]!,
    });
  }
  return items;
}

describe("AirStripes", () => {
  it("stays idle and invisible when grounded", () => {
    const air = new AirStripes(56, 1, mulberry32(1), false);
    const eye = new Vector3(0, 6, 12);
    for (let i = 0; i < 20; i++) {
      air.update({ ...BASE_POSE, x: i * 0.4, z: 0 }, { ...BASE_STATE, active: false }, STEP, eye);
    }
    expect(air.count).toBe(0);
    expect(air.mesh.visible).toBe(false);
    air.dispose();
  });

  it("emits comic stripes and particles around and below the car, clamped above ground", () => {
    const air = new AirStripes(56, 1, mulberry32(2), false);
    const eye = new Vector3(0, 8, 16);
    const groundHeight = 2;
    const poseZ = 3.2;

    for (let i = 0; i < 24; i++) {
      air.update(
        { ...BASE_POSE, x: i * 0.4, z: poseZ },
        { ...BASE_STATE, groundHeight, airTime: (i + 1) * STEP },
        STEP,
        eye,
      );
    }

    const items = readParticles(air);
    expect(items.length).toBeGreaterThan(10);
    expect(air.mesh.visible).toBe(true);

    const stripes = items.filter((p) => p.kind === 0);
    const comicBits = items.filter((p) => p.kind > 0);
    expect(stripes.length).toBeGreaterThan(0);
    expect(comicBits.length).toBeGreaterThan(0);

    const around = items.filter((p) => p.y > poseZ);
    const below = items.filter((p) => p.y < poseZ);
    expect(around.length).toBeGreaterThan(0);
    expect(below.length).toBeGreaterThan(0);
    for (const p of items) {
      expect(p.y).toBeGreaterThanOrEqual(groundHeight + 0.13);
    }
    air.dispose();
  });

  it("scales spatial spread with cab reach and body scale", () => {
    const run = (reachAlong: number, reachAcross: number, bodyScale: number) => {
      const air = new AirStripes(56, 1, mulberry32(3), false);
      const eye = new Vector3(0, 8, 16);
      for (let i = 0; i < 18; i++) {
        air.update(
          { ...BASE_POSE, x: i * 0.4 },
          { ...BASE_STATE, reachAlong, reachAcross, bodyScale, airTime: (i + 1) * STEP },
          STEP,
          eye,
        );
      }
      const maxSpreadZ = Math.max(...readParticles(air).map((p) => Math.abs(p.z)));
      air.dispose();
      return maxSpreadZ;
    };

    expect(run(1.6, 1.5, 1.2)).toBeGreaterThan(run(0.7, 0.7, 0.9));
  });

  it("ramps density and adds gold accents during boosted or extended airtime", () => {
    const normal = new AirStripes(80, 1, mulberry32(4), false);
    const boosted = new AirStripes(80, 1, mulberry32(4), false);
    const eye = new Vector3(0, 8, 16);

    for (let i = 0; i < 12; i++) {
      const pose = { ...BASE_POSE, x: i * 0.4 };
      normal.update(pose, { ...BASE_STATE, boost: false, airTime: 0.1 + i * STEP }, STEP, eye);
      boosted.update(pose, { ...BASE_STATE, boost: true, airTime: 0.1 + i * STEP }, STEP, eye);
    }

    expect(boosted.count).toBeGreaterThan(normal.count);
    const goldCount = readParticles(boosted).filter((p) => p.r > 0.9 && p.b < 0.2).length;
    expect(goldCount).toBeGreaterThan(0);
    normal.dispose();
    boosted.dispose();
  });

  it("emits fewer particles under reduced motion", () => {
    const full = new AirStripes(56, 1, mulberry32(5), false);
    const calm = new AirStripes(56, 1, mulberry32(5), true);
    const eye = new Vector3(0, 8, 16);

    for (let i = 0; i < 14; i++) {
      const pose = { ...BASE_POSE, x: i * 0.4 };
      const state = { ...BASE_STATE, airTime: (i + 1) * STEP };
      full.update(pose, state, STEP, eye);
      calm.update(pose, state, STEP, eye);
    }

    expect(calm.count).toBeGreaterThan(0);
    expect(calm.count).toBeLessThan(full.count);
    full.dispose();
    calm.dispose();
  });

  it("never exceeds capacity and expires cleanly after landing", () => {
    const cap = 22;
    const air = new AirStripes(cap, 1, mulberry32(6), false);
    const eye = new Vector3(0, 8, 16);
    let x = 0;

    for (let i = 0; i < 40; i++) {
      x += 0.5;
      air.update(
        { ...BASE_POSE, x },
        { ...BASE_STATE, boost: true, airTime: (i + 1) * STEP },
        STEP,
        eye,
      );
      expect(air.count).toBeLessThanOrEqual(cap);
    }
    expect(air.count).toBe(cap);

    for (let t = 0; t <= AIR_MAX_LIFE + STEP; t += STEP) {
      x += 0.5;
      air.update({ ...BASE_POSE, x, z: 0 }, { ...BASE_STATE, active: false }, STEP, eye);
    }

    expect(air.count).toBe(0);
    expect(air.mesh.visible).toBe(false);
    air.dispose();
  });

  it("clears immediately on teleported() and expire()", () => {
    const air = new AirStripes(34, 1, mulberry32(7), false);
    const eye = new Vector3(0, 8, 16);
    for (let i = 0; i < 15; i++) {
      air.update(
        { ...BASE_POSE, x: i * 0.4 },
        { ...BASE_STATE, airTime: (i + 1) * STEP },
        STEP,
        eye,
      );
    }
    expect(air.count).toBeGreaterThan(0);
    air.teleported();
    expect(air.count).toBe(0);
    expect(air.mesh.visible).toBe(false);

    for (let i = 0; i < 15; i++) {
      air.update(
        { ...BASE_POSE, x: 200 + i * 0.4 },
        { ...BASE_STATE, airTime: (i + 1) * STEP },
        STEP,
        eye,
      );
    }
    expect(air.count).toBeGreaterThan(0);
    air.expire();
    expect(air.count).toBe(0);
    expect(air.mesh.visible).toBe(false);
    air.dispose();
  });
});
