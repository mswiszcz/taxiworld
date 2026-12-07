import { describe, expect, it } from "vitest";
import { Occluders, chaseView, inView } from "./view.ts";

const cab = { x: 0, y: 0, heading: 0 };
const view = chaseView(cab);
const wall = (x: number, y0: number, y1: number): [number, number][] => [
  [x, y0],
  [x + 4, y0],
  [x + 4, y1],
  [x, y1],
];

describe("inView", () => {
  it("accepts a person ahead of the cab", () => {
    expect(inView(view, 20, 0, 1)).toBe(true);
  });

  it("rejects a person behind the camera", () => {
    expect(inView(view, -30, 0, 1)).toBe(false);
  });

  it("rejects a person far beside the road", () => {
    expect(inView(view, 10, 40, 1)).toBe(false);
  });

  it("rejects beyond the view range", () => {
    expect(inView(view, 90, 0, 1)).toBe(false);
  });

  it("follows the cab heading", () => {
    const north = chaseView({ x: 0, y: 0, heading: Math.PI / 2 });
    expect(inView(north, 0, 20, 1)).toBe(true);
    expect(inView(north, 20, 0, 1)).toBe(false);
  });

  it("rejects points far above the frame", () => {
    expect(inView(view, 8, 0, 60)).toBe(false);
  });
});

describe("Occluders", () => {
  it("blocks a sight line that crosses a footprint", () => {
    expect(new Occluders([wall(10, -5, 5)]).blocks(0, 0, 30, 0)).toBe(true);
  });

  it("lets a clear sight line through", () => {
    expect(new Occluders([wall(10, 5, 15)]).blocks(0, 0, 30, 0)).toBe(false);
  });

  it("does not block a target in front of the wall", () => {
    expect(new Occluders([wall(10, -5, 5)]).blocks(0, 0, 8, 0)).toBe(false);
  });

  it("finds footprints far from the origin cell", () => {
    expect(new Occluders([wall(1000, -5, 5)]).blocks(990, 0, 1020, 0)).toBe(true);
  });

  it("blocks nothing without footprints", () => {
    expect(new Occluders([]).blocks(0, 0, 30, 0)).toBe(false);
  });
});
