import type { Road } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { samplePoses } from "./poses.ts";

const road = (overrides: Partial<Road> = {}): Road => ({
  kind: "major",
  width: 10,
  bridge: false,
  points: [
    [0, 0],
    [100, 0],
  ],
  ...overrides,
});

describe("samplePoses", () => {
  it("drives both directions on the left lane", () => {
    const poses = samplePoses([road()], 50);
    const east = poses.filter((pose) => pose.heading === 0);
    const west = poses.filter((pose) => Math.abs(pose.heading) > 3);
    expect(east.length).toBe(2);
    expect(west.length).toBe(2);
    expect(east.every((pose) => pose.y > 0)).toBe(true);
    expect(west.every((pose) => pose.y < 0)).toBe(true);
  });

  it("spaces poses along the road", () => {
    const xs = samplePoses([road()], 25)
      .filter((pose) => pose.heading === 0)
      .map((pose) => pose.x);
    expect(xs).toEqual([12.5, 37.5, 62.5, 87.5]);
  });

  it("drives one way roads only forward", () => {
    const poses = samplePoses([road({ oneway: true })], 50);
    expect(poses.every((pose) => pose.heading === 0)).toBe(true);
  });

  it("skips bridges and minor roads", () => {
    expect(samplePoses([road({ bridge: true }), road({ kind: "minor" })], 10)).toEqual([]);
  });

  it("skips empty and zero length roads", () => {
    const flat = road({
      points: [
        [5, 5],
        [5, 5],
      ],
    });
    expect(samplePoses([road({ points: [] }), flat], 10)).toEqual([]);
  });

  it("gives a short dead end one pose per direction", () => {
    const stub = road({
      points: [
        [0, 0],
        [8, 0],
      ],
    });
    expect(samplePoses([stub], 20)).toHaveLength(2);
  });

  it("follows the bends of a polyline", () => {
    const bent = road({
      points: [
        [0, 0],
        [50, 0],
        [50, 50],
      ],
    });
    const headings = samplePoses([bent], 50)
      .map((pose) => pose.heading)
      .filter((heading) => heading > 0 && heading < 3);
    expect(headings[0]).toBeCloseTo(Math.PI / 2);
  });
});
