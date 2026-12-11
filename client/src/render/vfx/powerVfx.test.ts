import { Group, InstancedMesh, Matrix4, Vector3 } from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ITEMS, RC_VISUAL_SCALE, type EffectKind } from "@taxiworld/shared";
import { Particles } from "../particles.ts";
import { PowerVfx, type PowerCabInput } from "./powerVfx.ts";

function fakeContext(): CanvasRenderingContext2D {
  const context: unknown = new Proxy(
    {},
    {
      get: () => () => context,
      set: () => true,
    },
  );
  return context as CanvasRenderingContext2D;
}

beforeAll(() => {
  vi.stubGlobal("document", {
    createElement: () => ({ width: 0, height: 0, getContext: fakeContext }),
  });
});

afterAll(() => {
  vi.unstubAllGlobals();
});

const NORMAL_MORPH = { busVisible: false, scaleXZ: 1, scaleY: 1 };

function cab(overrides: Partial<PowerCabInput> = {}): PowerCabInput {
  return {
    net: 1,
    x: 0,
    y: 0,
    z: 0,
    heading: 0,
    vx: 0,
    vy: 0,
    effects: [],
    ...overrides,
  };
}

function makePowerVfx(reducedMotion = false) {
  const root = new Group();
  const particles = new Particles();
  const vfx = new PowerVfx(root, () => 0, particles, reducedMotion);
  const mesh = (name: string) => root.getObjectByName(name) as InstancedMesh;
  return { root, particles, vfx, mesh };
}

function runCab(
  vfx: PowerVfx,
  input: PowerCabInput,
  time: number,
  dt = 1 / 60,
  morph = NORMAL_MORPH,
) {
  vfx.begin();
  vfx.drawCab(input, input.heading, morph, time, dt);
  vfx.end();
}

describe("PowerVfx Batch 1 parcel powers", () => {
  it("renders a roof horseshoe beacon and three inward-contracting magnet rings spanning coinRadius", () => {
    const { vfx, mesh } = makePowerVfx();
    runCab(vfx, cab({ effects: ["magnet"] }), 1);
    const beacons = mesh("magnetBeacons");
    const waves = mesh("magnetWaves");
    expect(beacons.count).toBe(1);
    expect(waves.count).toBe(3);

    const matrix = new Matrix4();
    const scale = new Vector3();
    const radii: number[] = [];
    for (let i = 0; i < 3; i++) {
      waves.getMatrixAt(i, matrix);
      scale.setFromMatrixScale(matrix);
      radii.push(scale.x);
    }
    expect(Math.max(...radii)).toBeGreaterThan(ITEMS.magnet.coinRadius * 0.45);
    expect(Math.max(...radii)).toBeLessThanOrEqual(ITEMS.magnet.coinRadius);

    // Clearing effects hides both layers.
    runCab(vfx, cab({ effects: [] }), 2);
    expect(beacons.count).toBe(0);
    expect(waves.count).toBe(0);
    vfx.dispose();
  });

  it("emits streaming gold dust particles and twinkling 3D glints for midas, calm under reducedMotion", () => {
    const live = makePowerVfx(false);
    runCab(live.vfx, cab({ vx: 20, effects: ["midas"] }), 1, 0.1);
    live.particles.update(0.016);
    expect(live.mesh("midasGlints").count).toBeGreaterThan(8);
    expect(live.mesh("midasGlows").count).toBe(1);
    expect(live.particles.count).toBeGreaterThan(0);
    live.vfx.dispose();

    const calm = makePowerVfx(true);
    runCab(calm.vfx, cab({ vx: 20, effects: ["midas"] }), 1, 0.1);
    calm.particles.update(0.016);
    expect(calm.mesh("midasGlints").count).toBeGreaterThan(8);
    expect(calm.particles.count).toBe(0);
    calm.vfx.dispose();
  });

  it("draws twin rear Tesla arcs and electric cage bolts for driftStorm", () => {
    const { vfx, mesh } = makePowerVfx();
    runCab(vfx, cab({ vx: 15, vy: 8, effects: ["driftStorm"] }), 1);
    expect(mesh("driftArcs").count).toBe(6);

    runCab(vfx, cab({ effects: [] }), 2);
    expect(mesh("driftArcs").count).toBe(0);
    vfx.dispose();
  });

  it("trails 3D hologram afterimage ghosts behind an overdrive cab along its actual path", () => {
    const { vfx, mesh } = makePowerVfx();
    for (let step = 0; step <= 10; step++) {
      const t = step * 0.03;
      runCab(vfx, cab({ x: step * 1.2, y: 0, vx: 40, effects: ["overdrive"] }), t, 0.03);
    }
    const ghosts = mesh("overdriveGhosts");
    expect(ghosts.count).toBe(3);

    const m = new Matrix4();
    const pos = new Vector3();
    const xs: number[] = [];
    for (let i = 0; i < 3; i++) {
      ghosts.getMatrixAt(i, m);
      pos.setFromMatrixPosition(m);
      xs.push(pos.x);
    }
    // Each echo trails progressively further behind the cab at x = 12.
    expect(xs[0]!).toBeLessThan(12);
    expect(xs[1]!).toBeLessThan(xs[0]!);
    expect(xs[2]!).toBeLessThan(xs[1]!);
    vfx.dispose();
  });

  it("renders tubeExpress nose cone and rails, royalEscort wingmen/prow/pennants, and rc antenna/waves", () => {
    const { vfx, mesh } = makePowerVfx();

    runCab(vfx, cab({ effects: ["tubeExpress"] }), 1);
    expect(mesh("tubeNoses").count).toBe(1);
    expect(mesh("tubeRails").count).toBe(1);

    runCab(vfx, cab({ effects: ["royalEscort"] }), 2);
    expect(mesh("royalEscort").count).toBe(2);
    expect(mesh("escortProws").count).toBe(2);
    expect(mesh("escortPennants").count).toBe(2);
    expect(mesh("tubeNoses").count).toBe(0);

    runCab(vfx, cab({ effects: ["rc"] }), 3, 1 / 60, {
      busVisible: false,
      scaleXZ: RC_VISUAL_SCALE,
      scaleY: RC_VISUAL_SCALE,
    });
    expect(mesh("rcAntennas").count).toBe(1);
    expect(mesh("rcWaves").count).toBe(3);
    // Waves radiate high above the 0.5x shrunken roof for visibility.
    const m = new Matrix4();
    mesh("rcWaves").getMatrixAt(0, m);
    const wavePos = new Vector3().setFromMatrixPosition(m);
    expect(wavePos.y).toBeGreaterThan(2.2);

    const none: EffectKind[] = [];
    runCab(vfx, cab({ effects: none }), 4);
    expect(mesh("rcAntennas").count).toBe(0);
    expect(mesh("rcWaves").count).toBe(0);

    runCab(vfx, cab({ effects: ["superBumper"] }), 5);
    expect(mesh("superBumpers").count).toBe(1);

    runCab(vfx, cab({ vx: 18, effects: ["oily"] }), 6);
    expect(mesh("superBumpers").count).toBe(0);
    expect(mesh("oilyDrops").count).toBe(16);

    runCab(vfx, cab({ effects: none }), 7);
    expect(mesh("oilyDrops").count).toBe(0);
    vfx.dispose();
  });

  it("renders road traps with coiled springs, upward arrows, oil spills, and bubbles", () => {
    const { vfx, mesh } = makePowerVfx();
    vfx.begin();
    vfx.drawTraps(
      [
        { id: 1, kind: "oilSlick", x: 10, y: 12 },
        { id: 2, kind: "rocketSpring", x: -8, y: 15 },
      ],
      1.5,
    );
    vfx.end();

    expect(mesh("oilSlicks").count).toBe(1);
    expect(mesh("oilBubbles").count).toBeGreaterThanOrEqual(2);
    expect(mesh("rocketSprings").count).toBe(1);
    expect(mesh("springArrows").count).toBe(1);

    vfx.begin();
    vfx.drawTraps([], 2);
    vfx.end();
    expect(mesh("oilSlicks").count).toBe(0);
    expect(mesh("oilBubbles").count).toBe(0);
    expect(mesh("rocketSprings").count).toBe(0);
    expect(mesh("springArrows").count).toBe(0);
    vfx.dispose();
  });

  it("renders Chaos Orb powers (soapy, pinball, sirenPlow, hyper/hyperGrip, lowGrav) and keeps kaiju uncluttered", () => {
    const { vfx, mesh } = makePowerVfx();

    runCab(vfx, cab({ effects: ["soapy"] }), 1);
    expect(mesh("soapyBubbles").count).toBeGreaterThanOrEqual(5);

    runCab(vfx, cab({ effects: ["pinball"] }), 2);
    expect(mesh("pinballBumpers").count).toBe(4);
    expect(mesh("soapyBubbles").count).toBe(0);

    runCab(vfx, cab({ effects: ["sirenPlow"] }), 3);
    expect(mesh("sirenWedges").count).toBe(1);
    expect(mesh("sirenStrobes").count).toBe(2);

    runCab(vfx, cab({ effects: ["hyper"] }), 4);
    expect(mesh("hyperWings").count).toBe(2);

    runCab(vfx, cab({ effects: ["hyperGrip"] }), 5);
    expect(mesh("hyperWings").count).toBe(3);

    runCab(vfx, cab({ effects: ["lowGrav"] }), 6);
    expect(mesh("lowGravRocks").count).toBe(6);

    // Kaiju relies on 1.85x cab enlargement with no extra ring or mesh clutter.
    runCab(vfx, cab({ effects: ["kaiju"] }), 7);
    expect(mesh("lowGravRocks").count).toBe(0);
    expect(mesh("pinballBumpers").count).toBe(0);
    expect(mesh("hyperWings").count).toBe(0);
    vfx.dispose();
  });
});
