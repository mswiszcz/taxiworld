import { describe, expect, it } from "vitest";
import {
  SHOT_FOV,
  carFraming,
  framedAim,
  glideFrame,
  glidePoint,
  glideVia,
  shotSide,
} from "./carShot.ts";

const CENTRE = { x: 40, y: -12, z: 2 };

function side(heading: number, point: { x: number; y: number }): number {
  const rightX = Math.sin(heading);
  const rightY = -Math.cos(heading);
  return (point.x - CENTRE.x) * rightX + (point.y - CENTRE.y) * rightY;
}

function ahead(heading: number, point: { x: number; y: number }): number {
  return (point.x - CENTRE.x) * Math.cos(heading) + (point.y - CENTRE.y) * Math.sin(heading);
}

describe("carFraming", () => {
  const headings = [0, 0.9, Math.PI / 2, 2.6, -1.3];

  it("stands ahead and out to the side of the car", () => {
    for (const heading of headings) {
      const { position } = carFraming(CENTRE, heading, 1);
      expect(side(heading, position)).toBeGreaterThan(4);
      expect(ahead(heading, position)).toBeGreaterThan(3);
    }
  });

  it("keeps a hero distance from the car centre", () => {
    const { position, focus } = carFraming(CENTRE, 0.9, 1);
    const distance = Math.hypot(position.x - focus.x, position.y - focus.y);
    expect(distance).toBeGreaterThan(5.4);
    expect(distance).toBeLessThan(6);
  });

  it("frames the whole car centre", () => {
    for (const heading of headings) {
      const { focus } = carFraming(CENTRE, heading, 1);
      expect(Math.abs(side(heading, focus))).toBeLessThan(1e-9);
      expect(Math.abs(ahead(heading, focus))).toBeLessThan(1e-9);
    }
  });

  it("stays low, near bonnet height", () => {
    const { position, focus } = carFraming(CENTRE, 0, 1);
    expect(position.z - CENTRE.z).toBeLessThan(1.2);
    expect(focus.z).toBeGreaterThan(position.z - 0.3);
    expect(focus.z).toBeLessThan(position.z + 0.3);
  });

  describe("with the passenger side", () => {
    it("stands across the car", () => {
      for (const heading of headings) {
        const { position } = carFraming(CENTRE, heading, -1);
        expect(side(heading, position)).toBeLessThan(-4);
      }
    });
  });

  it("follows the car", () => {
    const moved = { x: CENTRE.x + 5, y: CENTRE.y - 3, z: CENTRE.z + 1 };
    const before = carFraming(CENTRE, 0.4, 1).position;
    const after = carFraming(moved, 0.4, 1).position;
    expect(after.x - before.x).toBeCloseTo(5);
    expect(after.y - before.y).toBeCloseTo(-3);
    expect(after.z - before.z).toBeCloseTo(1);
  });
});

describe("framedAim", () => {
  const camera = { x: 0, y: 0, z: 1 };
  const focus = { x: 0, y: 5.7, z: 0.85 };

  function across(aspect: number): number {
    const aim = framedAim(camera, focus, aspect);
    const cross = aim.x * focus.y - aim.y * focus.x;
    const turn = Math.atan2(cross, aim.x * focus.x + aim.y * focus.y);
    const halfWidth = Math.tan(((SHOT_FOV / 2) * Math.PI) / 180) * aspect;
    return 0.5 - Math.tan(turn) / halfWidth / 2;
  }

  it("puts the car left of centre", () => {
    expect(across(16 / 9)).toBeCloseTo(0.35, 6);
  });

  describe("with a wide phone screen", () => {
    it("keeps the same place across", () => {
      expect(across(844 / 390)).toBeCloseTo(0.35, 6);
    });
  });

  it("aims at the car's height", () => {
    expect(framedAim(camera, focus, 16 / 9).z).toBe(0.85);
  });
});

describe("shotSide", () => {
  it("prefers the driver's side", () => {
    expect(shotSide(1, 1)).toBe(1);
    expect(shotSide(0.8, 1)).toBe(1);
  });

  describe("with a wall on that side", () => {
    it("crosses to the passenger side", () => {
      expect(shotSide(0.3, 0.9)).toBe(-1);
    });
  });

  describe("with walls on both sides", () => {
    it("keeps the clearer one", () => {
      expect(shotSide(0.4, 0.3)).toBe(1);
    });
  });
});

describe("glideFrame", () => {
  it("starts on the current camera", () => {
    expect(glideFrame(0, false, true)).toEqual({ blend: 0, arrived: false });
  });

  it("lands fast, in under a second", () => {
    expect(glideFrame(0.9, false, true)).toEqual({ blend: 1, arrived: true });
    expect(glideFrame(0.5, false, true).arrived).toBe(false);
  });

  it("waits for the car to stop", () => {
    expect(glideFrame(1.2, false, false).arrived).toBe(false);
    expect(glideFrame(1.2, false, true).arrived).toBe(true);
  });

  describe("with reduced motion", () => {
    it("cuts straight to the shot", () => {
      expect(glideFrame(0, true, false)).toEqual({ blend: 1, arrived: true });
    });
  });
});

describe("glidePoint", () => {
  const from = { x: -9, y: 0, z: 3.2 };
  const to = { x: 3.4, y: -4.6, z: 0.95 };
  const window = { x: 0, y: -1.6, z: 1.1 };

  it("starts and ends exactly on the poses", () => {
    const via = glideVia(from, to, window, false, 0, 1);
    expect(glidePoint(from, via, to, 0)).toEqual(from);
    expect(glidePoint(from, via, to, 1)).toEqual(to);
  });

  describe("with a chase camera", () => {
    it("sweeps low around the side", () => {
      const via = glideVia(from, to, window, false, 0, 1);
      const middle = glidePoint(from, via, to, 0.5);
      expect(middle.z).toBeLessThan((from.z + to.z) / 2);
      expect(Math.abs(middle.y)).toBeGreaterThan(Math.abs((from.y + to.y) / 2));
    });
  });

  describe("with a camera inside the cab", () => {
    it("leaves through the window", () => {
      const eye = { x: 0, y: 0, z: 1.9 };
      const early = glidePoint(eye, glideVia(eye, to, window, true, 0, 1), to, 0.15);
      expect(Math.abs(early.y)).toBeGreaterThan(Math.abs(early.x) * 4);
    });
  });
});
