import { PerspectiveCamera, Texture } from "three";
import { describe, expect, it } from "vitest";
import { FIGURE_HEIGHT } from "../crowd.ts";
import { CHEER_CAP, CHEER_COOLDOWN, CHEER_RANGE, CHEER_SECONDS, CheerPops } from "./cheerPops.ts";

const STEP = 1 / 60;

function pops(reducedMotion = false): CheerPops {
  return new CheerPops(new Texture(), reducedMotion);
}

function run(cheers: CheerPops, seconds: number): void {
  const eye = new PerspectiveCamera().position;
  for (let t = 0; t < seconds - 1e-9; t += STEP) cheers.update(STEP, eye);
}

describe("CheerPops", () => {
  describe("without cheering pedestrians", () => {
    it("draws nothing", () => {
      expect(pops().points.visible).toBe(false);
    });
  });

  describe("when a pedestrian is in range", () => {
    it("pops over them", () => {
      const cheers = pops();
      expect(cheers.offer(1, 0, 0, 0, CHEER_RANGE - 1)).toBe(true);
      expect(cheers.points.visible).toBe(true);
      run(cheers, STEP);
      expect(cheers.count).toBe(1);
    });

    it("pops once per cheer, not every frame", () => {
      const cheers = pops();
      cheers.offer(1, 0, 0, 0, 5);
      expect(cheers.offer(1, 0, 0, 0, 5)).toBe(false);
      run(cheers, CHEER_SECONDS + STEP);
      expect(cheers.offer(1, 0, 0, 0, 5)).toBe(false);
    });

    it("pops again for a later cheer", () => {
      const cheers = pops();
      cheers.offer(1, 0, 0, 0, 5);
      run(cheers, CHEER_COOLDOWN + STEP);
      expect(cheers.offer(1, 0, 0, 0, 5)).toBe(true);
    });
  });

  describe("when the pedestrian walks on while popping", () => {
    it("follows them", () => {
      const cheers = pops();
      cheers.offer(1, 0, 0, 0, 5);
      run(cheers, STEP);
      cheers.offer(1, 2, 3, 0, 5);
      run(cheers, STEP);
      const position = cheers.points.geometry.getAttribute("position");
      expect([position.getX(0), position.getZ(0)]).toEqual([2, -3]);
    });
  });

  describe("over the tallest figure", () => {
    it("clears the head from the start", () => {
      const cheers = pops();
      cheers.offer(1, 0, 0, 0, 5);
      run(cheers, STEP);
      const position = cheers.points.geometry.getAttribute("position");
      expect(position.getY(0) - 0.55 / 2).toBeGreaterThan(FIGURE_HEIGHT);
    });
  });

  describe("at the edge of the range", () => {
    it("pops just inside and not at the limit", () => {
      const cheers = pops();
      expect(cheers.offer(1, 0, 0, 0, CHEER_RANGE - 0.01)).toBe(true);
      expect(cheers.offer(2, 0, 0, 0, CHEER_RANGE)).toBe(false);
    });
  });

  describe("when a pedestrian is out of range", () => {
    it("does not pop", () => {
      const cheers = pops();
      expect(cheers.offer(1, 0, 0, 0, CHEER_RANGE + 0.1)).toBe(false);
      expect(cheers.points.visible).toBe(false);
    });
  });

  describe("when more pedestrians cheer than the cap", () => {
    it("keeps at most the cap alive", () => {
      const cheers = pops();
      const taken = Array.from({ length: CHEER_CAP + 5 }, (_, id) =>
        cheers.offer(id, id, 0, 0, 5),
      ).filter(Boolean);
      run(cheers, STEP);
      expect(taken).toHaveLength(CHEER_CAP);
      expect(cheers.count).toBe(CHEER_CAP);
    });

    it("frees slots as pops expire", () => {
      const cheers = pops();
      for (let id = 0; id < CHEER_CAP; id++) cheers.offer(id, 0, 0, 0, 5);
      run(cheers, CHEER_SECONDS + STEP);
      expect(cheers.offer(100, 0, 0, 0, 5)).toBe(true);
    });
  });

  describe("with reduced motion", () => {
    it("still marks the pedestrian for the same time", () => {
      const cheers = pops(true);
      cheers.offer(1, 0, 0, 0, 5);
      run(cheers, CHEER_SECONDS / 2);
      expect(cheers.count).toBe(1);
      run(cheers, CHEER_SECONDS);
      expect(cheers.count).toBe(0);
    });

    it("does not rise", () => {
      const cheers = pops(true);
      cheers.offer(1, 0, 0, 0, 5);
      run(cheers, STEP);
      const start = cheers.points.geometry.getAttribute("position").getY(0);
      run(cheers, 0.2);
      expect(cheers.points.geometry.getAttribute("position").getY(0)).toBe(start);
    });
  });
});
