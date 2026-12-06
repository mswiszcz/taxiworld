import { describe, expect, it } from "vitest";
import {
  SHOT_FOV,
  driverFraming,
  framedAim,
  glideFrame,
  glidePoint,
  glideVia,
  headYaw,
  shotSide,
} from "./driverShot.ts";

const EYE = { x: 40, y: -12, z: 3 };

function side(heading: number, point: { x: number; y: number }): number {
  const rightX = Math.sin(heading);
  const rightY = -Math.cos(heading);
  return (point.x - EYE.x) * rightX + (point.y - EYE.y) * rightY;
}

function ahead(heading: number, point: { x: number; y: number }): number {
  return (point.x - EYE.x) * Math.cos(heading) + (point.y - EYE.y) * Math.sin(heading);
}

describe("driverFraming", () => {
  const headings = [0, 0.9, Math.PI / 2, 2.6, -1.3];

  it("stands outside the driver's window", () => {
    for (const heading of headings) {
      const { position } = driverFraming(EYE, heading, 1);
      expect(side(heading, position)).toBeGreaterThan(2);
    }
  });

  it("stands a little ahead of the driver", () => {
    for (const heading of headings) {
      const { position, head: target } = driverFraming(EYE, heading, 1);
      expect(ahead(heading, position)).toBeGreaterThan(ahead(heading, target) + 0.5);
    }
  });

  it("keeps 2.4 to 2.8 m from the head", () => {
    const { position, head: target } = driverFraming(EYE, 0.9, 1);
    const distance = Math.hypot(
      position.x - target.x,
      position.y - target.y,
      position.z - target.z,
    );
    expect(distance).toBeGreaterThan(2.4);
    expect(distance).toBeLessThan(2.8);
  });

  it("looks at the driver's head", () => {
    for (const heading of headings) {
      const { head: target } = driverFraming(EYE, heading, 1);
      expect(Math.abs(side(heading, target))).toBeLessThan(1e-9);
      expect(Math.abs(target.z - EYE.z)).toBeLessThan(0.3);
    }
  });

  it("stays near eye height", () => {
    expect(Math.abs(driverFraming(EYE, 0, 1).position.z - EYE.z)).toBeLessThan(0.3);
  });

  describe("with the passenger side", () => {
    it("stands across the cab", () => {
      for (const heading of headings) {
        const { position, head } = driverFraming(EYE, heading, -1);
        expect(side(heading, position)).toBeLessThan(-2);
        expect(Math.abs(side(heading, head))).toBeLessThan(1e-9);
      }
    });
  });

  it("follows the cab", () => {
    const moved = { x: EYE.x + 5, y: EYE.y - 3, z: EYE.z + 1 };
    const before = driverFraming(EYE, 0.4, 1).position;
    const after = driverFraming(moved, 0.4, 1).position;
    expect(after.x - before.x).toBeCloseTo(5);
    expect(after.y - before.y).toBeCloseTo(-3);
    expect(after.z - before.z).toBeCloseTo(1);
  });
});

describe("framedAim", () => {
  const camera = { x: 0, y: 0, z: 2 };
  const head = { x: 0, y: 2.5, z: 1.8 };

  function across(aspect: number): number {
    const aim = framedAim(camera, head, aspect);
    const cross = aim.x * head.y - aim.y * head.x;
    const turn = Math.atan2(cross, aim.x * head.x + aim.y * head.y);
    const halfWidth = Math.tan(((SHOT_FOV / 2) * Math.PI) / 180) * aspect;
    return 0.5 - Math.tan(turn) / halfWidth / 2;
  }

  it("puts the driver left of the card", () => {
    expect(across(16 / 9)).toBeCloseTo(0.185, 6);
  });

  describe("with a wide phone screen", () => {
    it("keeps the same place across", () => {
      expect(across(844 / 390)).toBeCloseTo(0.185, 6);
    });
  });

  it("aims at the driver's height", () => {
    expect(framedAim(camera, head, 16 / 9).z).toBe(1.8);
  });
});

describe("shotSide", () => {
  it("prefers the driver's window", () => {
    expect(shotSide(1, 1)).toBe(1);
    expect(shotSide(0.8, 1)).toBe(1);
  });

  describe("with a wall at the driver's side", () => {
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
    expect(glideFrame(0, false)).toEqual({ blend: 0, turn: 0, arrived: false });
  });

  it("ends exactly on the shot", () => {
    const frame = glideFrame(1.4, false);
    expect(frame).toEqual({ blend: 1, turn: 1, arrived: true });
  });

  it("eases in and out", () => {
    const early = glideFrame(0.1, false).blend;
    const middle = glideFrame(0.6, false).blend - glideFrame(0.5, false).blend;
    expect(early).toBeLessThan(0.1 / 1.4);
    expect(middle).toBeGreaterThan(0.1 / 1.4);
  });

  it("turns the driver late in the glide", () => {
    expect(glideFrame(0.8, false).turn).toBe(0);
    expect(glideFrame(1.15, false).turn).toBeGreaterThan(0);
    expect(glideFrame(1.15, false).turn).toBeLessThan(1);
  });

  describe("with reduced motion", () => {
    it("cuts straight to the shot", () => {
      expect(glideFrame(0, true)).toEqual({ blend: 1, turn: 1, arrived: true });
    });
  });
});

describe("glidePoint", () => {
  const from = { x: -6, y: 0, z: 4 };
  const to = { x: 1.5, y: -2.2, z: 1.8 };
  const window = { x: 0, y: -1.6, z: 1.9 };

  it("starts and ends exactly on the poses", () => {
    const via = glideVia(from, to, window, false);
    expect(glidePoint(from, via, to, 0)).toEqual(from);
    expect(glidePoint(from, via, to, 1)).toEqual(to);
  });

  describe("with a chase camera", () => {
    it("rises over the cab", () => {
      const middle = glidePoint(from, glideVia(from, to, window, false), to, 0.5);
      expect(middle.z).toBeGreaterThan((from.z + to.z) / 2 + 1);
    });
  });

  describe("with a camera inside the cab", () => {
    it("leaves through the window", () => {
      const eye = { x: 0, y: 0, z: 1.9 };
      const early = glidePoint(eye, glideVia(eye, to, window, true), to, 0.15);
      expect(Math.abs(early.y)).toBeGreaterThan(Math.abs(early.x) * 4);
    });
  });
});

describe("headYaw", () => {
  it("faces ahead with the camera ahead", () => {
    expect(headYaw(3, 0)).toBeCloseTo(0, 12);
  });

  it("turns towards the window side", () => {
    const yaw = headYaw(1.3, 2.2);
    expect(Math.cos(yaw)).toBeCloseTo(1.3 / Math.hypot(1.3, 2.2));
    expect(-Math.sin(yaw)).toBeCloseTo(2.2 / Math.hypot(1.3, 2.2));
  });

  describe("with the camera behind", () => {
    it("stops short of twisting round", () => {
      expect(Math.abs(headYaw(-2, 0.5))).toBeLessThan(1.3);
      expect(Math.abs(headYaw(-2, -0.5))).toBeLessThan(1.3);
      expect(Math.sign(headYaw(-2, 0.5))).toBe(-1);
    });
  });
});
