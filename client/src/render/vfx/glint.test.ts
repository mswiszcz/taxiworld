import { describe, expect, it } from "vitest";
import { Points } from "three";
import { GLINT_SHARE, Glints, glintPhase, glintScale } from "./glint.ts";

describe("glintPhase", () => {
  it("is stable for a coin", () => {
    expect(glintPhase(3, 5, GLINT_SHARE)).toBe(glintPhase(3, 5, GLINT_SHARE));
  });

  it("picks about one coin in six", () => {
    let picked = 0;
    for (let site = 0; site < 100; site++) {
      for (let coin = 0; coin < 20; coin++) {
        if (glintPhase(site, coin, GLINT_SHARE) !== undefined) picked++;
      }
    }
    expect(picked / 2000).toBeGreaterThan(0.12);
    expect(picked / 2000).toBeLessThan(0.22);
  });

  describe("without a share", () => {
    it("picks nothing", () => {
      for (let coin = 0; coin < 200; coin++) expect(glintPhase(1, coin, 0)).toBeUndefined();
    });
  });

  it("gives phases inside a cycle", () => {
    for (let coin = 0; coin < 200; coin++) {
      const phase = glintPhase(2, coin, 1)!;
      expect(phase).toBeGreaterThanOrEqual(0);
      expect(phase).toBeLessThan(1);
    }
  });
});

describe("glintScale", () => {
  it("twinkles from nothing to full and back", () => {
    const scales = Array.from({ length: 200 }, (_, step) => glintScale(step * 0.02, 0, false));
    expect(Math.max(...scales)).toBeGreaterThan(0.95);
    expect(Math.min(...scales)).toBe(0);
    expect(scales.every((scale) => scale >= 0 && scale <= 1)).toBe(true);
  });

  it("is dark for most of the cycle", () => {
    const dark = Array.from({ length: 100 }, (_, step) => glintScale(step * 0.018, 0.2, false));
    expect(dark.filter((scale) => scale === 0).length).toBeGreaterThan(55);
  });

  describe("with reduced motion", () => {
    it("holds one size at any time", () => {
      const sizes = new Set([0, 0.4, 1.1, 9].map((time) => glintScale(time, 0.5, true)));
      expect(sizes.size).toBe(1);
      expect([...sizes][0]).toBeGreaterThan(0);
    });
  });
});

describe("Glints", () => {
  const drawn = (glints: Glints) => (glints.root.children[0] as Points).geometry.drawRange.count;

  it("draws only glints that are lit", () => {
    const glints = new Glints(false);
    glints.begin();
    glints.push(0, 0, 0, 0, 0.27);
    glints.push(0, 0, 0, 0, 1.2);
    glints.end();
    expect(drawn(glints)).toBe(1);
  });

  describe("with no glint lit", () => {
    it("hides the cloud", () => {
      const glints = new Glints(false);
      glints.begin();
      glints.push(0, 0, 0, 0, 1.2);
      glints.end();
      expect((glints.root.children[0] as Points).visible).toBe(false);
    });
  });
});
