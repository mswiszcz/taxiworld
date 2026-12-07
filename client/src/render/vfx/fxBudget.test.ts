import { describe, expect, it } from "vitest";
import {
  allocate,
  coverageScale,
  FX_PRIORITY,
  lodShare,
  projectedShare,
  type FxCategory,
  type FxCost,
  type FxDemand,
  type FxGrant,
} from "./fxBudget.ts";

const LIMITS = { calls: 3, triangles: 1000 };

function demand(category: FxCategory, over: Partial<FxDemand> = {}): FxDemand {
  return { category, calls: 1, triangles: 400, growth: 0, ...over };
}

function grantsFor(demands: FxDemand[], limits = LIMITS): FxGrant[] {
  const grants = demands.map(() => ({ shown: false, triangles: 0 }));
  allocate(limits, demands, grants);
  return grants;
}

describe("allocate", () => {
  describe("with room for everything", () => {
    it("shows every demand in full", () => {
      const grants = grantsFor([demand("drift"), demand("boost")]);
      expect(grants).toEqual([
        { shown: true, triangles: 400 },
        { shown: true, triangles: 400 },
      ]);
    });
  });

  describe("with room for one call", () => {
    const tight = { calls: 1, triangles: 10_000 };
    const pairs = FX_PRIORITY.flatMap((high, i) =>
      FX_PRIORITY.slice(i + 1).map((low) => [high, low] as const),
    );

    it.each(pairs)("keeps %s over %s", (high, low) => {
      const [first, second] = grantsFor([demand(low), demand(high)], tight);
      expect(first?.shown).toBe(false);
      expect(second?.shown).toBe(true);
    });
  });

  describe("with listing order against priority", () => {
    it("still serves the higher priority first", () => {
      const grants = grantsFor([demand("ambient"), demand("pickup")], { calls: 1, triangles: 500 });
      expect(grants.map((grant) => grant.shown)).toEqual([false, true]);
    });
  });

  describe("with the same priority twice", () => {
    it("serves the earlier demand first", () => {
      const grants = grantsFor([demand("drift"), demand("drift")], { calls: 1, triangles: 500 });
      expect(grants.map((grant) => grant.shown)).toEqual([true, false]);
    });
  });

  describe("with a demand that cannot shrink", () => {
    it("hides it when the triangles run out", () => {
      const grants = grantsFor([demand("boost", { triangles: 800 }), demand("drift")]);
      expect(grants.map((grant) => grant.shown)).toEqual([true, false]);
    });

    it("still counts what a refused one draws", () => {
      const grants = grantsFor([
        demand("boost", { triangles: 900 }),
        demand("drift", { triangles: 500 }),
        demand("ambient", { calls: 0, triangles: 0, growth: 80 }),
      ]);
      expect(grants.map((grant) => grant.shown)).toEqual([true, false, true]);
      expect(grants[2]?.triangles).toBe(0);
    });
  });

  describe("with a demand that can shrink", () => {
    it("grants what is left", () => {
      const grants = grantsFor([
        demand("boost", { triangles: 700 }),
        demand("drift", { triangles: 600, growth: 100 }),
      ]);
      expect(grants[1]).toEqual({ shown: true, triangles: 300 });
    });

    it("offers growth room when nothing is short", () => {
      const grants = grantsFor([demand("drift", { triangles: 200, growth: 100 })]);
      expect(grants[0]?.triangles).toBe(300);
    });

    it("spares a fixed demand of lower priority", () => {
      const grants = grantsFor([
        demand("drift", { calls: 0, triangles: 0, growth: 5000 }),
        demand("ambient", { triangles: 400 }),
      ]);
      expect(grants[1]?.shown).toBe(true);
      expect(grants[0]?.triangles).toBe(600);
    });

    it("lets the higher priority grow first", () => {
      const grants = grantsFor([
        demand("ambient", { calls: 0, triangles: 0, growth: 800 }),
        demand("drift", { calls: 0, triangles: 0, growth: 800 }),
      ]);
      expect(grants.map((grant) => grant.triangles)).toEqual([200, 800]);
    });

    it("serves the listed rank first", () => {
      const grants = grantsFor([
        demand("drift", { calls: 0, triangles: 0, growth: 5000 }),
        demand("drift", { calls: 0, triangles: 0, growth: 300 }),
      ]);
      expect(grants.map((grant) => grant.triangles)).toEqual([1000, 0]);
    });

    it("grants nothing with no triangles left", () => {
      const grants = grantsFor([
        demand("boost", { triangles: 1000 }),
        demand("drift", { triangles: 50, growth: 50 }),
      ]);
      expect(grants[1]).toEqual({ shown: true, triangles: 0 });
    });
  });

  describe("with an idle demand", () => {
    it("refuses it when no call is left to start", () => {
      const grants = grantsFor([
        demand("boost", { calls: 3 }),
        demand("drift", { calls: 0, triangles: 0 }),
      ]);
      expect(grants[1]?.shown).toBe(false);
    });

    it("asks for the calls it needs, not one", () => {
      const grants = grantsFor(
        [demand("boost", { calls: 1 }), demand("drift", { calls: 0, triangles: 0, need: 3 })],
        { calls: 3, triangles: 1000 },
      );
      expect(grants[1]?.shown).toBe(false);
    });

    it("shows it without using the budget", () => {
      const idle = demand("drift", { calls: 0, triangles: 0 });
      const grants = grantsFor([idle, demand("ambient", { calls: 3, triangles: 1000 })]);
      expect(grants.map((grant) => grant.shown)).toEqual([true, true]);
    });

    it("lets an idle growing pool start", () => {
      const grants = grantsFor([demand("drift", { calls: 0, triangles: 0, growth: 200 })]);
      expect(grants[0]).toEqual({ shown: true, triangles: 200 });
    });
  });

  describe("with delivery over the limit", () => {
    const none = { calls: 0, triangles: 0 };

    it("never drops it", () => {
      const grants = grantsFor([demand("delivery", { calls: 5, triangles: 5000 })], none);
      expect(grants[0]).toEqual({ shown: true, triangles: 5000 });
    });

    it("leaves nothing for the rest", () => {
      const grants = grantsFor(
        [demand("delivery", { calls: 5, triangles: 5000 }), demand("pickup", { triangles: 1 })],
        none,
      );
      expect(grants[1]?.shown).toBe(false);
    });
  });

  describe("with an empty budget", () => {
    it("hides every effect but delivery", () => {
      const grants = grantsFor(
        FX_PRIORITY.map((category) => demand(category)),
        { calls: 0, triangles: 0 },
      );
      expect(grants.map((grant) => grant.shown)).toEqual([true, false, false, false, false]);
    });
  });
});

describe("with a refused entry that is still drawn", () => {
  it("is charged, so lower ones lose its calls", () => {
    const grants = grantsFor(
      [demand("boost", { calls: 2, triangles: 10 }), demand("drift", { calls: 1, triangles: 10 })],
      { calls: 2, triangles: 1000 },
    );
    expect(grants[1]?.shown).toBe(false);
  });
});

describe("what is left over", () => {
  const leftOver = (demands: FxDemand[], limits = LIMITS): FxCost => {
    const spare = { calls: -1, triangles: -1 };
    allocate(
      limits,
      demands,
      demands.map(() => ({ shown: false, triangles: 0 })),
      spare,
    );
    return spare;
  };

  it("is the whole limit with nothing drawn", () => {
    expect(leftOver([])).toEqual({ calls: 3, triangles: 1000 });
  });

  it("is what every live demand leaves", () => {
    const spare = leftOver([demand("boost", { calls: 2 }), demand("ambient", { calls: 0 })]);
    expect(spare).toEqual({ calls: 1, triangles: 200 });
  });

  it("never goes below zero", () => {
    expect(leftOver([demand("delivery", { calls: 9, triangles: 9000 })])).toEqual({
      calls: 0,
      triangles: 0,
    });
  });

  it("is what growth has not taken", () => {
    const spare = leftOver([demand("drift", { calls: 0, triangles: 0, growth: 300 })]);
    expect(spare.triangles).toBe(700);
  });
});

describe("lodShare", () => {
  const bands = [
    { within: 30, share: 1 },
    { within: 60, share: 0.5 },
  ];

  it("gives full detail up close", () => {
    expect(lodShare(10, bands)).toBe(1);
  });

  it("includes the edge of a band", () => {
    expect(lodShare(30, bands)).toBe(1);
  });

  it("thins in the next band", () => {
    expect(lodShare(45, bands)).toBe(0.5);
  });

  it("drops out beyond the last band", () => {
    expect(lodShare(61, bands)).toBe(0);
  });

  it("drops out without bands", () => {
    expect(lodShare(0, [])).toBe(0);
  });
});

describe("projectedShare", () => {
  const tanHalf = Math.tan((50 * Math.PI) / 360);

  it("shrinks with the square of distance", () => {
    const near = projectedShare(1, 5, tanHalf, 1.6);
    const far = projectedShare(1, 10, tanHalf, 1.6);
    expect(near / far).toBeCloseTo(4);
  });

  it("covers the view when the disc fills it", () => {
    const distance = 2;
    const radius = Math.sqrt((1.6 * (2 * distance * tanHalf) ** 2) / Math.PI);
    expect(projectedShare(radius, distance, tanHalf, 1.6)).toBeCloseTo(1);
  });

  it("covers everything when at the eye", () => {
    expect(projectedShare(0.5, 0, tanHalf, 1.6)).toBe(1);
  });
});

describe("coverageScale", () => {
  it("leaves clumps alone under the cap", () => {
    expect(coverageScale(0.2, 0.3)).toBe(1);
  });

  it("brings the area down to the cap", () => {
    const scale = coverageScale(0.6, 0.3);
    expect(scale * scale * 0.6).toBeCloseTo(0.3);
  });

  it("copes with nothing covered", () => {
    expect(coverageScale(0, 0.3)).toBe(1);
  });
});
