import { describe, expect, it } from "vitest";
import { PointIndex, countVisible } from "./count.ts";
import { Occluders, chaseView } from "./view.ts";

const view = chaseView({ x: 0, y: 0, heading: 0 });
const clear = new Occluders([]);
const people = [
  { x: 15, y: 2, z: 1 },
  { x: 25, y: -3, z: 1 },
  { x: -20, y: 0, z: 1 },
];

describe("countVisible", () => {
  it("counts only the points inside the frustum", () => {
    expect(countVisible(view, clear, people)).toBe(2);
  });

  it("drops points behind a building", () => {
    const wall = new Occluders([
      [
        [18, -8],
        [22, -8],
        [22, 8],
        [18, 8],
      ],
    ]);
    expect(countVisible(view, wall, people)).toBe(1);
  });

  it("counts nothing when facing a wall", () => {
    const wall = new Occluders([
      [
        [-4, -20],
        [-2, -20],
        [-2, 20],
        [-4, 20],
      ],
    ]);
    const facing = chaseView({ x: 0, y: 0, heading: Math.PI });
    expect(countVisible(facing, wall, people)).toBe(0);
  });

  it("counts nothing for an empty street", () => {
    expect(countVisible(view, clear, [])).toBe(0);
  });
});

describe("PointIndex", () => {
  it("returns the points around a centre", () => {
    const index = new PointIndex([...people, { x: 500, y: 500, z: 1 }]);
    expect(index.near(0, 0, 40)).toHaveLength(3);
  });

  it("finds nothing in an empty area", () => {
    expect(new PointIndex(people).near(900, 900, 40)).toEqual([]);
  });
});
