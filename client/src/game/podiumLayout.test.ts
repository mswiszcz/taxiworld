import { describe, expect, it } from "vitest";
import { PODIUM_SLOTS, podiumCameraFrame, podiumDisplayOrder } from "./podiumLayout.ts";

describe("podiumLayout", () => {
  it("orders 1, 2, or 3 winners into visual #2 · #1 · #3 podium slots", () => {
    expect(podiumDisplayOrder([])).toEqual([]);
    expect(podiumDisplayOrder(["first"])).toEqual([{ entry: "first", rank: 1 }]);
    expect(podiumDisplayOrder(["first", "second"])).toEqual([
      { entry: "second", rank: 2 },
      { entry: "first", rank: 1 },
    ]);
    expect(podiumDisplayOrder(["first", "second", "third"])).toEqual([
      { entry: "second", rank: 2 },
      { entry: "first", rank: 1 },
      { entry: "third", rank: 3 },
    ]);
  });

  it("places #1 plinth highest and at center ahead of #2 and #3", () => {
    const [first, second, third] = PODIUM_SLOTS;
    expect(first.rank).toBe(1);
    expect(first.x).toBe(0);
    expect(first.height).toBeGreaterThan(second.height);
    expect(second.height).toBeGreaterThan(third.height);
    expect(second.x).toBeLessThan(0);
    expect(third.x).toBeGreaterThan(0);
  });

  it("computes responsive podium camera framing for desktop, mobile landscape, and portrait", () => {
    const desktop = podiumCameraFrame(1280, 720);
    const landscape = podiumCameraFrame(844, 390);
    const portrait = podiumCameraFrame(390, 844);

    expect(desktop.fov).toBe(40);
    expect(landscape.fov).toBe(42);
    expect(landscape.position[2]).toBeGreaterThan(desktop.position[2]);
    expect(portrait.fov).toBe(44);
    expect(portrait.position[2]).toBeGreaterThan(landscape.position[2]);
  });
});
