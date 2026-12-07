import { describe, expect, it } from "vitest";
import { projectLatLon, solidFootprint, type LandmarkSolid } from "./landmarkSolids.ts";

describe("projectLatLon", () => {
  const origin = { lat: 51.5, lon: -0.1 };
  const at = (metresNorth: number) => ({
    lat: origin.lat + metresNorth / 111_195.08,
    lon: origin.lon,
  });

  it("maps the origin to zero", () => {
    expect(projectLatLon(origin, origin)).toEqual([0, 0]);
  });

  it("maps north to positive y", () => {
    expect(projectLatLon(origin, at(100))[1]).toBeCloseTo(100, 3);
  });
});

const solid: LandmarkSolid = {
  landmark: "church",
  at: { lat: 0, lon: 0 },
  heading: 180,
  min: [-10, -1],
  max: [0, 3],
  height: 12,
};
const project = () => [100, 50] as [number, number];
const area = (ring: [number, number][]) =>
  ring.reduce((sum, [x0, y0], i) => {
    const [x1, y1] = ring[(i + 1) % ring.length]!;
    return sum + x0 * y1 - x1 * y0;
  }, 0) / 2;

describe("solidFootprint", () => {
  const ring = solidFootprint(solid, project);

  it("turns the box to the heading", () => {
    const ys = ring.map((p) => p[1]);
    const xs = ring.map((p) => p[0]);
    expect(Math.min(...xs)).toBeCloseTo(100);
    expect(Math.max(...xs)).toBeCloseTo(110);
    expect(Math.min(...ys)).toBeCloseTo(47);
    expect(Math.max(...ys)).toBeCloseTo(51);
  });

  it("winds counter-clockwise", () => {
    expect(area(ring)).toBeCloseTo(40);
  });
});

describe("solidFootprint with a quarter turn", () => {
  it("swings the box to the north", () => {
    const ring = solidFootprint({ ...solid, heading: 90 }, project);
    const xs = ring.map((p) => p[0]);
    const ys = ring.map((p) => p[1]);
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([expect.closeTo(97), expect.closeTo(101)]);
    expect([Math.min(...ys), Math.max(...ys)]).toEqual([expect.closeTo(40), expect.closeTo(50)]);
  });
});
