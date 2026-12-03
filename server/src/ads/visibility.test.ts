import type { AdSlot } from "@taxiworld/shared";
import { describe, expect, it, vi } from "vitest";
import { adVisible, type SightCheck, type Viewer } from "./visibility.ts";

const clear: SightCheck = () => false;
const blocked: SightCheck = () => true;

const DEG = Math.PI / 180;

function billboard(): AdSlot {
  return { id: 1, kind: "billboard", position: [0, 0], heading: 0 };
}

function post(): AdSlot {
  return { id: 2, kind: "post", position: [0, 0], heading: 0 };
}

function wall(): AdSlot {
  return { id: 3, kind: "wall", position: [0, 0], heading: 0 };
}

function viewerAt(x: number, y: number, heading: number): Viewer {
  return { x, y, heading };
}

describe("adVisible", () => {
  describe("when a billboard faces east", () => {
    const slot = billboard();

    it("shows to a cab 50 m east heading west", () => {
      expect(adVisible(slot, viewerAt(50.5, 0, Math.PI), clear)).toBe(true);
    });

    it("hides beyond the 120 m view distance", () => {
      expect(adVisible(slot, viewerAt(121.5, 0, Math.PI), clear)).toBe(false);
    });

    it("shows just inside 120 m view distance", () => {
      expect(adVisible(slot, viewerAt(119.5, 0, Math.PI), clear)).toBe(true);
    });

    it("hides a cab behind it heading west", () => {
      expect(adVisible(slot, viewerAt(-50, 0, Math.PI), clear)).toBe(false);
    });

    it("shows to a cab behind facing it", () => {
      expect(adVisible(slot, viewerAt(-50.5, 0, 0), clear)).toBe(true);
    });

    it("checks sight line to the back face", () => {
      const sightBlocked = vi.fn<SightCheck>(() => false);
      adVisible(slot, viewerAt(-50.5, 0, 0), sightBlocked);
      expect(sightBlocked).toHaveBeenCalledWith(-50.5, 0, -0.5, 0);
    });

    it("hides a cab 75° off the face normal", () => {
      const viewer = viewerAt(0.5 + 50 * Math.cos(75 * DEG), 50 * Math.sin(75 * DEG), 255 * DEG);
      expect(adVisible(slot, viewer, clear)).toBe(false);
    });

    it("shows a cab 65° off the face normal", () => {
      const viewer = viewerAt(0.5 + 50 * Math.cos(65 * DEG), 50 * Math.sin(65 * DEG), 245 * DEG);
      expect(adVisible(slot, viewer, clear)).toBe(true);
    });

    it("hides a cab heading away from it", () => {
      expect(adVisible(slot, viewerAt(50.5, 0, 0), clear)).toBe(false);
    });

    it("shows at 55° heading error", () => {
      expect(adVisible(slot, viewerAt(50.5, 0, Math.PI + 55 * DEG), clear)).toBe(true);
    });

    it("hides at 65° heading error", () => {
      expect(adVisible(slot, viewerAt(50.5, 0, Math.PI + 65 * DEG), clear)).toBe(false);
    });

    it("hides a cab whose sight line is blocked", () => {
      expect(adVisible(slot, viewerAt(50.5, 0, Math.PI), blocked)).toBe(false);
    });

    it("hides a cab standing on the face point", () => {
      expect(adVisible(slot, viewerAt(0.5, 0, Math.PI), clear)).toBe(false);
    });

    it("checks sight line to the face", () => {
      const sightBlocked = vi.fn<SightCheck>(() => false);
      adVisible(slot, viewerAt(50.5, 0, Math.PI), sightBlocked);
      expect(sightBlocked).toHaveBeenCalledWith(50.5, 0, 0.5, 0);
    });

    it("skips the sight check when out of range", () => {
      const sightBlocked = vi.fn<SightCheck>(() => false);
      adVisible(slot, viewerAt(121.5, 0, Math.PI), sightBlocked);
      expect(sightBlocked).not.toHaveBeenCalled();
    });
  });

  describe("when a post stands at the origin", () => {
    const slot = post();

    it("shows to a cab viewing it from behind", () => {
      expect(adVisible(slot, viewerAt(-10, 0, 0), clear)).toBe(true);
    });

    it("hides beyond the 30 m view distance", () => {
      expect(adVisible(slot, viewerAt(31, 0, Math.PI), clear)).toBe(false);
    });

    it("shows just inside the 30 m view distance", () => {
      expect(adVisible(slot, viewerAt(29, 0, Math.PI), clear)).toBe(true);
    });

    it("hides a cab standing on the post", () => {
      expect(adVisible(slot, viewerAt(0, 0, 0), clear)).toBe(false);
    });
  });

  describe("when a wall faces east", () => {
    const slot = wall();

    it("shows at 79 m from the face", () => {
      expect(adVisible(slot, viewerAt(79.5, 0, Math.PI), clear)).toBe(true);
    });

    it("hides at 81 m from the face", () => {
      expect(adVisible(slot, viewerAt(81.5, 0, Math.PI), clear)).toBe(false);
    });

    it("hides from a cab behind the wall", () => {
      expect(adVisible(slot, viewerAt(-10, 0, 0), clear)).toBe(false);
    });
  });
});
