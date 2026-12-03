import { describe, expect, it } from "vitest";
import { CollisionWorld, type SmashableProp } from "@taxiworld/shared";
import { PropMirror } from "./propMirror.ts";

const bins: SmashableProp[] = [0, 10, 20].map((x) => ({
  kind: "bin",
  position: [x, 0],
  heading: 0,
}));

function setup() {
  const world = new CollisionWorld({
    bounds: { minX: -100, minY: -100, maxX: 100, maxY: 100 },
    buildings: [],
    areas: [],
    roads: [],
    props: bins,
  });
  return { world, mirror: new PropMirror(world) };
}

describe("PropMirror", () => {
  it("hides props the server broke", () => {
    const { mirror } = setup();
    mirror.broke(1);
    expect(mirror.changes()).toEqual({ hidden: [1], shown: [] });
  });

  it("shows props the server restored", () => {
    const { mirror } = setup();
    mirror.broke(1);
    mirror.changes();
    mirror.restored(1);
    expect(mirror.changes()).toEqual({ hidden: [], shown: [1] });
  });

  it("reports each change once", () => {
    const { mirror } = setup();
    mirror.broke(2);
    mirror.changes();
    expect(mirror.changes()).toEqual({ hidden: [], shown: [] });
  });

  it("keeps broken props out of physics", () => {
    const { world, mirror } = setup();
    mirror.broke(0);
    expect(world.smashAt(0, 0, 0, 2, [])).toEqual([]);
  });

  it("picks up props smashed by prediction", () => {
    const { world, mirror } = setup();
    world.smashAt(10, 0, 0, 2, []);
    expect(mirror.changes().hidden).toEqual([1]);
  });

  describe("when resetting to the join set", () => {
    it("replaces the broken set", () => {
      const { world, mirror } = setup();
      mirror.broke(0);
      mirror.changes();
      mirror.reset([2]);
      expect([...world.brokenProps]).toEqual([2]);
      expect(mirror.changes()).toEqual({ hidden: [2], shown: [0] });
    });
  });
});
