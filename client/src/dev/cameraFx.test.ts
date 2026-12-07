import { PerspectiveCamera } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Pose } from "../net/interpolation.ts";
import { selectQuality } from "../render/quality.ts";
import { stageFx, type FxContext } from "./cameraFx.ts";

const cab: Pose = { x: 0, y: 0, z: 0, heading: 0 } as Pose;

function contextFor(): FxContext {
  return {
    quality: selectQuality({ coarsePointer: false, memoryGb: 16, cores: 8 }),
    world: { groundHeight: () => 0 } as never,
    city: undefined as never,
    cab,
    camera: new PerspectiveCamera(),
    height: 0,
    time: 0,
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
});
