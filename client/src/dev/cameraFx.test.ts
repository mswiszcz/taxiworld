import { Mesh, PerspectiveCamera } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Pose } from "../net/interpolation.ts";
import { selectQuality } from "../render/quality.ts";
import { stageFx, type FxContext } from "./cameraFx.ts";

const cab: Pose = { x: 0, y: 0, z: 0, heading: 0 } as Pose;

function contextFor(over: Partial<FxContext> = {}): FxContext {
  return {
    quality: selectQuality({ coarsePointer: false, memoryGb: 16, cores: 8 }),
    world: { groundHeight: () => 0, isInWater: () => false } as never,
    ground: {
      height: () => 0,
      at: (_x: number, _y: number, _z: number, out: never) => out,
    } as never,
    city: undefined as never,
    cab,
    car: "cabbie",
    exhaust: 0,
    camera: new PerspectiveCamera(),
    height: 0,
    time: 0,
    cheer: () => undefined,
    water: () => 0,
    ...over,
  };
}

describe("stageFx", () => {
  beforeEach(() => {
    const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => context }) });
  });

  afterEach(() => vi.unstubAllGlobals());

  describe("with the scrape stage", () => {
    it("shows a burst of sparks", () => {
      const staged = stageFx("scrape", contextFor());
      expect(staged.count()).toBeGreaterThan(0);
      staged.dispose();
    });
  });

  describe("with the clash stage", () => {
    it("shows a burst of sparks", () => {
      const staged = stageFx("clash", contextFor());
      expect(staged.count()).toBeGreaterThan(0);
      staged.dispose();
    });
  });

  describe("with the splash stage", () => {
    it("needs the cab in water", () => {
      expect(() => stageFx("splash", contextFor())).toThrow("shot=water");
    });

    it("rings the water surface and lifts puffs", () => {
      const world = { groundHeight: () => -3, isInWater: () => true } as never;
      const staged = stageFx("splash", contextFor({ world }));
      expect(staged.count()).toBeGreaterThan(1);
      staged.dispose();
    });
  });

  describe.each(["brake", "launch"] as const)("with the %s stage", (fx) => {
    it("lays tyre marks", () => {
      const staged = stageFx(fx, contextFor());
      let marks = 0;
      staged.root.traverse((child) => {
        if (child instanceof Mesh && child.visible && child.name === "skids") {
          marks = child.geometry.drawRange.count;
        }
      });
      expect(marks).toBeGreaterThan(0);
      staged.dispose();
    });
  });

  describe("with the cheer stage", () => {
    it("pops a star for each cheering pedestrian", () => {
      const cheer: FxContext["cheer"] = (onCheer) => {
        onCheer(1, 3, 0, 0, 5);
        onCheer(2, 6, 0, 0, 8);
      };
      const staged = stageFx("cheer", contextFor({ cheer }));
      expect(staged.count()).toBe(2);
      staged.dispose();
    });
  });

  describe("with the air stage", () => {
    it("emits airtime comic stripes and particles", () => {
      const staged = stageFx("air", contextFor({ cab: { ...cab, z: 3.6 } }));
      expect(staged.count()).toBeGreaterThan(0);
      staged.dispose();
    });
  });
});
