import { describe, expect, it } from "vitest";
import { quadGeometry } from "../buildings/quads.ts";
import { chimneyPots, potQuads, type ChimneyTop } from "./pots.ts";

const stack = (overrides: Partial<ChimneyTop> = {}): ChimneyTop => ({
  at: [10, 20],
  angle: 0,
  size: [0.9, 0.6],
  top: 15,
  ...overrides,
});

describe("chimneyPots", () => {
  it("gives nothing for no stacks", () => {
    expect(chimneyPots([])).toEqual([]);
  });

  it("puts two pots on a standard stack", () => {
    expect(chimneyPots([stack()])).toHaveLength(2);
  });

  it("puts one pot on a narrow stack", () => {
    expect(chimneyPots([stack({ size: [0.3, 0.3] })])).toHaveLength(1);
  });

  it("caps a wide stack at four pots", () => {
    expect(chimneyPots([stack({ size: [2.5, 0.6] })])).toHaveLength(4);
  });

  it("centres the pots on the stack", () => {
    const [x, , z] = chimneyPots([stack({ size: [1.4, 0.6] })])
      .map(({ position }) => position)
      .reduce((sum, p) => [sum[0] + p[0] / 3, 0, sum[2] + p[2] / 3], [0, 0, 0]);
    expect(x).toBeCloseTo(10);
    expect(z).toBeCloseTo(-20);
  });

  it("sinks each pot into the cap", () => {
    for (const { position } of chimneyPots([stack()])) expect(position[1]).toBeCloseTo(14.97);
  });

  it("maps plan y to negative three.js z", () => {
    const [left, right] = chimneyPots([stack()]);
    expect(left!.position).toEqual([expect.closeTo(9.775), expect.any(Number), -20]);
    expect(right!.position[0]).toBeCloseTo(10.225);
  });

  describe("with a rotated stack", () => {
    const pots = chimneyPots([stack({ angle: Math.PI / 2 })]);

    it("lines the pots up along the angle", () => {
      expect(pots.map(({ position }) => position[0])).toEqual([
        expect.closeTo(10),
        expect.closeTo(10),
      ]);
      expect(pots.map(({ position }) => position[2])).toEqual([
        expect.closeTo(-19.775),
        expect.closeTo(-20.225),
      ]);
    });

    it("turns each pot by the angle", () => {
      expect(pots.map(({ yaw }) => yaw)).toEqual([Math.PI / 2, Math.PI / 2]);
    });
  });
});

describe("potQuads", () => {
  const [pot] = chimneyPots([stack()]);
  const quads = potQuads(pot!);
  const corners = quads.flatMap(({ corners }) => corners);
  const heights = corners.map(([, h]) => h);

  it("draws four sides, eight triangles", () => {
    expect(quads).toHaveLength(4);
  });

  it("stands from the sunk foot 0.5 m up", () => {
    expect(Math.min(...heights)).toBeCloseTo(14.97);
    expect(Math.max(...heights)).toBeCloseTo(15.47);
  });

  it("narrows towards the lip", () => {
    const reach = (h: number) =>
      Math.max(
        ...corners
          .filter(([, y]) => Math.abs(y - h) < 1e-6)
          .map(([x, , z]) => Math.hypot(x - pot!.position[0], z - pot!.position[2])),
      );
    expect(reach(15.47)).toBeLessThan(reach(14.97));
  });

  it("faces every side outwards", () => {
    const geometry = quadGeometry(quads)!;
    const position = geometry.getAttribute("position");
    const normal = geometry.getAttribute("normal");
    for (let i = 0; i < position.count; i++) {
      const out = [position.getX(i) - pot!.position[0], position.getZ(i) - pot!.position[2]];
      expect(normal.getX(i) * out[0]! + normal.getZ(i) * out[1]!).toBeGreaterThan(0);
    }
  });
});
