import { Color } from "three";
import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import type { Plot, SlicePlots } from "../plots.ts";
import type { Quad } from "../quads.ts";
import { corniceQuads, steppedCornice } from "./cornice.ts";
import { CORNICE } from "./ledges.ts";

const ring: Vec2[] = [
  [0, 0],
  [40, 0],
  [40, 12],
  [0, 12],
];
const BASE = 14;
const TOP = BASE + 1.05;
const plot = (course: number, spans: Plot["spans"], seed: number): Plot => ({
  look: { wall: "#C8553D", windows: 0, roof: "#5A6272", course },
  spans,
  seed,
});
const plan: SlicePlots = {
  plots: [plot(0, [[[0, 0.5]], [], [], []], 1), plot(1, [[[0.5, 1]], [[0, 1]], [], []], 2)],
  joints: [{ edge: 0, at: 0.5 }],
};
const quads = corniceQuads(
  ring,
  [[[0, 1]], [[0, 1]], [], []],
  BASE,
  CORNICE,
  { color: new Color("#F6EBD2") },
  plan,
);
const points = ({ corners }: Quad) => corners.map(([x, h, z]) => ({ x, y: -z, h }));
const raised = quads.filter((quad) => points(quad).some(({ h }) => h > TOP + 1e-6));

describe("steppedCornice", () => {
  it("raises the top by the step", () => {
    const step = steppedCornice(CORNICE, 0.6);
    expect(Math.max(...step.map(([, rise]) => rise))).toBeCloseTo(1.65, 9);
    expect(step.slice(0, CORNICE.length - 1)).toEqual(CORNICE.slice(0, -1));
  });
});

describe("corniceQuads", () => {
  it("raises only the stepped plot", () => {
    expect(raised.length).toBeGreaterThan(0);
    for (const quad of raised)
      for (const { x } of points(quad)) expect(x).toBeGreaterThan(20 - 1e-6);
  });

  it("caps the step at the joint", () => {
    const cap = raised.filter((quad) => points(quad).every(({ x }) => Math.abs(x - 20) < 1e-6));
    expect(cap.length).toBeGreaterThan(0);
  });

  it("mitres the step round the corner", () => {
    const mitre = raised
      .flatMap(points)
      .filter(({ x, y, h }) => x > 40 && y < 0 && Math.abs(x - 40 + y) < 1e-6 && h > TOP + 1e-6);
    expect(mitre.length).toBeGreaterThan(0);
    const corner = raised.filter((quad) =>
      points(quad).every(({ x, y }) => Math.abs(x - 40) < 1e-6 && y < 1e-6),
    );
    expect(corner.filter((quad) => points(quad).some(({ y }) => y < -0.01))).toEqual([]);
  });

  it("keeps the level plot at the plain cornice height", () => {
    const level = quads.filter(
      (quad) =>
        points(quad).every(({ x }) => x < 20 + 1e-6) && points(quad).some(({ x }) => x < 20 - 1e-6),
    );
    expect(Math.max(...level.flatMap(points).map(({ h }) => h))).toBeCloseTo(TOP, 9);
  });
});
