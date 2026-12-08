import { Texture, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LESSONS, startLessonRun, type CollisionWorld } from "@taxiworld/shared";
import { LessonMarkers } from "./lessonMarkers.ts";

const world = { groundHeight: () => 0 } as unknown as CollisionWorld;
const view = {
  x: 0,
  y: 0,
  z: 0,
  time: 0,
  dt: 0.016,
  viewer: new Vector3(0, 3, 10),
  mountHeading: undefined,
};

describe("LessonMarkers drop-off label", () => {
  let drawn: string[];

  beforeEach(() => {
    drawn = [];
    const context = new Proxy(
      {},
      {
        get: (_, name) =>
          name === "fillText" ? (text: string) => drawn.push(text) : () => ({ addColorStop() {} }),
      },
    );
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => context }) });
  });

  afterEach(() => vi.unstubAllGlobals());

  describe("when a passenger is on board", () => {
    it("reads DROP-OFF once", () => {
      const run = startLessonRun(LESSONS["three-fares"]);
      run.step = 1;
      new LessonMarkers(
        { height: (x, y) => world.groundHeight(x, y) },
        new Map(),
        new Texture(),
        false,
      ).update(run, view);
      expect(drawn.filter((text) => text.includes("DROP-OFF"))).toHaveLength(1);
    });
  });
});
