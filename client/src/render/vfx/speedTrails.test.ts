import { COSMETICS } from "@taxiworld/shared";
import { Color, ShaderMaterial, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { SpeedTrails, trailGradient, trailHeight } from "./speedTrails.ts";

const POINTS = 24;
const STEP = 1 / 60;
const EYE = new Vector3(-20, 8, 0);
const BLUE = trailGradient(undefined, true);
const TAIL = 0.7;

interface Run {
  reach: number;
  airborne?: boolean;
  seconds: number;
  speed?: number;
  slot?: number;
  boost?: boolean;
}

function drive(
  trails: SpeedTrails,
  { reach, airborne = false, seconds, speed = 30, slot = 0, boost = false }: Run,
) {
  const base = new Vector3();
  for (let t = 0; t < seconds; t += STEP) {
    base.x += speed * STEP;
    trails.feed(slot, base, TAIL, airborne, reach, BLUE, boost);
    trails.update(EYE, STEP);
  }
  return base;
}

function pair(trails: SpeedTrails, slot: number, point: number): [Vector3, Vector3] {
  const position = trails.mesh.geometry.getAttribute("position");
  const first = (slot * POINTS + point) * 2;
  return [
    new Vector3().fromBufferAttribute(position, first),
    new Vector3().fromBufferAttribute(position, first + 1),
  ];
}

function centre(trails: SpeedTrails, slot: number, point: number): Vector3 {
  const [a, b] = pair(trails, slot, point);
  return a.add(b).multiplyScalar(0.5);
}

function widthAt(trails: SpeedTrails, slot: number, point: number): number {
  const [a, b] = pair(trails, slot, point);
  return a.distanceTo(b);
}

function lengthOf(trails: SpeedTrails, slot: number): number {
  let length = 0;
  for (let i = 1; i < POINTS; i++)
    length += centre(trails, slot, i).distanceTo(centre(trails, slot, i - 1));
  return length;
}

function colourAt(trails: SpeedTrails, slot: number, point: number): Color {
  return new Color().fromBufferAttribute(
    trails.mesh.geometry.getAttribute("color"),
    (slot * POINTS + point) * 2,
  );
}

describe("SpeedTrails", () => {
  describe("without an earned reach", () => {
    it("stays hidden", () => {
      const trails = new SpeedTrails(2, false);
      drive(trails, { reach: 0, seconds: 1 });
      expect(trails.mesh.visible).toBe(false);
    });
  });

  describe("when the cab is not moving", () => {
    it("stays hidden for want of a ribbon", () => {
      const trails = new SpeedTrails(1, false);
      drive(trails, { reach: 10, seconds: 1, speed: 0 });
      expect(trails.mesh.visible).toBe(false);
    });
  });

  describe("with an earned reach", () => {
    it("shows the ribbon", () => {
      const trails = new SpeedTrails(2, false);
      drive(trails, { reach: 10, seconds: 1 });
      expect(trails.mesh.visible).toBe(true);
    });

    it("never grows past 10 m", () => {
      const trails = new SpeedTrails(1, false);
      drive(trails, { reach: 99, seconds: 2 });
      expect(lengthOf(trails, 0)).toBeLessThanOrEqual(10.001);
      expect(lengthOf(trails, 0)).toBeGreaterThan(8);
    });

    it("stays under a short reach", () => {
      const trails = new SpeedTrails(1, false);
      drive(trails, { reach: 4, seconds: 2 });
      expect(lengthOf(trails, 0)).toBeLessThanOrEqual(4.001);
      expect(lengthOf(trails, 0)).toBeGreaterThan(2.5);
    });

    it("tapers from 0.35 m at the head to nothing at the tail", () => {
      const trails = new SpeedTrails(1, true);
      drive(trails, { reach: 10, seconds: 2 });
      expect(widthAt(trails, 0, 0)).toBeCloseTo(0.7, 1);
      expect(widthAt(trails, 0, POINTS - 1)).toBeLessThan(0.1);
      expect(widthAt(trails, 0, 8)).toBeLessThan(widthAt(trails, 0, 2));
    });

    it("blends the gradient from head to tail", () => {
      const trails = new SpeedTrails(1, true);
      drive(trails, { reach: 10, seconds: 2 });
      const head = colourAt(trails, 0, 0);
      const tail = colourAt(trails, 0, POINTS - 1);
      expect(head.b).toBeGreaterThan(tail.b);
      expect(head.g).toBeGreaterThan(tail.g);
      expect(tail.r).toBeGreaterThan(tail.g);
    });

    it("interpolates the tail tip smoothly across small reach changes", () => {
      const trails = new SpeedTrails(1, true);
      drive(trails, { reach: 5.1, seconds: 1 });
      const lenA = lengthOf(trails, 0);
      const trailsB = new SpeedTrails(1, true);
      drive(trailsB, { reach: 5.25, seconds: 1 });
      const lenB = lengthOf(trailsB, 0);
      expect(lenB - lenA).toBeCloseTo(0.15, 2);
    });

    it("writes uv and shader uniforms for translucent plasma glow", () => {
      const trails = new SpeedTrails(1, false);
      drive(trails, { reach: 8, seconds: 1, boost: true });
      const mat = trails.mesh.material as ShaderMaterial;
      expect(mat).toBeInstanceOf(ShaderMaterial);
      expect(mat.transparent).toBe(true);
      expect(mat.depthWrite).toBe(false);
      expect(mat.uniforms.uTime?.value).toBeGreaterThan(0.9);
      expect(mat.uniforms.uMotion?.value).toBe(1);
      const uv = trails.mesh.geometry.getAttribute("uv");
      expect(uv.getX(0)).toBeCloseTo(0, 4);
      expect(uv.getY(0)).toBe(0);
      expect(uv.getY(1)).toBe(1);
      expect(uv.getX((POINTS - 1) * 2)).toBeCloseTo(1, 4);
    });

    it("shrinks away when the reach is lost", () => {
      const trails = new SpeedTrails(1, false);
      drive(trails, { reach: 10, seconds: 1 });
      drive(trails, { reach: 0, seconds: 2 });
      expect(trails.mesh.visible).toBe(false);
    });
  });

  describe("when grounded", () => {
    it("hugs the ground at 0.15 m", () => {
      const trails = new SpeedTrails(1, false);
      drive(trails, { reach: 10, seconds: 1 });
      expect(centre(trails, 0, 0).y).toBeCloseTo(0.15, 2);
    });
  });

  describe("when airborne", () => {
    it("rides at tail height", () => {
      const trails = new SpeedTrails(1, false);
      drive(trails, { reach: 10, seconds: 1, airborne: true });
      expect(centre(trails, 0, 0).y).toBeCloseTo(TAIL, 2);
    });

    it("keeps the height it left the ground at, forming an arc", () => {
      const trails = new SpeedTrails(1, false);
      drive(trails, { reach: 10, seconds: 1 });
      drive(trails, { reach: 10, seconds: 0.1, airborne: true });
      expect(centre(trails, 0, 0).y).toBeGreaterThan(centre(trails, 0, POINTS - 1).y + 0.2);
    });
  });

  describe("when released and fed again far away", () => {
    it("draws no stretch to the old place", () => {
      const trails = new SpeedTrails(1, false);
      drive(trails, { reach: 10, seconds: 1 });
      trails.release(0);
      trails.feed(0, new Vector3(5000, 0, 0), TAIL, false, 10, BLUE);
      trails.update(EYE, STEP);
      expect(lengthOf(trails, 0)).toBe(0);
    });

    it("starts on the ground whatever the ribbon did before", () => {
      const trails = new SpeedTrails(1, false);
      drive(trails, { reach: 10, seconds: 1, airborne: true });
      trails.release(0);
      drive(trails, { reach: 10, seconds: 0.1 });
      expect(centre(trails, 0, 0).y).toBeCloseTo(0.15, 1);
    });
  });

  describe("when a ribbon runs out in the air and returns on the ground", () => {
    it("starts at ground height, without a hop", () => {
      const trails = new SpeedTrails(1, false);
      drive(trails, { reach: 10, seconds: 1, airborne: true });
      for (let i = 0; i < 90; i++) trails.update(EYE, STEP);
      drive(trails, { reach: 10, seconds: 0.1 });
      expect(centre(trails, 0, 0).y).toBeCloseTo(0.15, 1);
    });
  });

  describe("with several ribbons", () => {
    it("draws them all in one mesh", () => {
      const trails = new SpeedTrails(8, false);
      drive(trails, { reach: 10, seconds: 1, slot: 0 });
      drive(trails, { reach: 10, seconds: 1, slot: 7 });
      expect(trails.mesh.geometry.getAttribute("position").count).toBe(8 * POINTS * 2);
      expect(lengthOf(trails, 7)).toBeGreaterThan(5);
    });

    it("clears a released ribbon", () => {
      const trails = new SpeedTrails(2, false);
      drive(trails, { reach: 10, seconds: 1, slot: 1 });
      trails.release(1);
      trails.update(EYE, STEP);
      expect(lengthOf(trails, 1)).toBe(0);
      expect(trails.mesh.visible).toBe(false);
    });
  });

  describe("with motion preference", () => {
    const widthAfterIdle = (reducedMotion: boolean, idleFrames: number): number => {
      const trails = new SpeedTrails(1, reducedMotion);
      for (let i = 0; i < idleFrames; i++) trails.update(EYE, STEP);
      drive(trails, { reach: 10, seconds: 1 });
      return widthAt(trails, 0, 6);
    };

    it("ripples the width when motion is allowed", () => {
      expect(Math.abs(widthAfterIdle(false, 0) - widthAfterIdle(false, 24))).toBeGreaterThan(0.01);
    });

    it("holds the width steady under reduced motion", () => {
      expect(widthAfterIdle(true, 0)).toBeCloseTo(widthAfterIdle(true, 24), 6);
    });
  });
});

describe("trailHeight", () => {
  it("lies on the ground when grounded", () => {
    expect(trailHeight(0.7, 1)).toBeCloseTo(0.15);
  });

  it("keeps the tail height when airborne", () => {
    expect(trailHeight(0.7, 0)).toBeCloseTo(0.7);
  });
});

describe("trailGradient", () => {
  const trailCosmetics = Object.values(COSMETICS).filter((cosmetic) => cosmetic.kind === "trail");

  it.each(trailCosmetics.map((cosmetic) => [cosmetic.id, cosmetic.value]))(
    "ramps %s from light through itself to dark",
    (_id, value) => {
      const [head, middle, tail] = trailGradient(value, true).map((stop) => new Color(stop));
      const brightness = (c: Color) => c.r + c.g + c.b;
      expect(middle!.getHexString()).toBe(value!.slice(1).toLowerCase());
      expect(brightness(head!)).toBeGreaterThan(brightness(middle!));
      expect(brightness(tail!)).toBeLessThan(brightness(middle!));
    },
  );

  it("has the same look fast or boosting with a cosmetic", () => {
    expect(trailGradient("#ff3df0", true)).toEqual(trailGradient("#ff3df0", false));
  });

  it("gives every colour its own gradient even past a crowd of others", () => {
    const hexes = Array.from(
      { length: 80 },
      (_, i) => `#${(i * 3 + 16).toString(16).padStart(2, "0")}40ff`,
    );
    for (const hex of hexes)
      expect(new Color(trailGradient(hex, false)[1]).getHexString()).toBe(hex.slice(1));
  });

  it("falls back to the default for an unknown colour", () => {
    expect(trailGradient("nonsense", true)).toEqual(trailGradient(undefined, true));
  });

  it("uses a different default for boosting than for fast driving", () => {
    expect(trailGradient(undefined, true)).not.toEqual(trailGradient(undefined, false));
  });
});
