import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import { bayEdge, edgeLayout } from "../../facadeAtlas.ts";
import { shopSites, type ShopFrontage } from "./shopLayout.ts";

const ring: Vec2[] = [
  [0, 0],
  [12, 0],
  [12, 8],
  [0, 8],
];
const bay = (variant: number) => ({ variant, form: 0, awningReach: 1 });

describe("shopSites", () => {
  it("puts one site at the middle of each assigned bay", () => {
    const frontage: ShopFrontage = [bay(5), undefined, bay(9)];
    const sites = shopSites([{ id: 1, ring }], new Map([[1, [frontage]]]));
    const layout = edgeLayout(ring, 0);
    const middle = (k: number) => ((bayEdge(layout, k) + bayEdge(layout, k + 1)) / 2) * 12;
    expect(sites.map(({ position: [x, y] }) => [x, y])).toEqual([
      [expect.closeTo(middle(0)), 0],
      [expect.closeTo(middle(2)), 0],
    ]);
    expect(sites.map(({ variant }) => variant)).toEqual([5, 9]);
    for (const { width } of sites) expect(width).toBeCloseTo(layout.width);
  });

  it("faces each site out of the building", () => {
    const sites = shopSites(
      [{ id: 1, ring }],
      new Map([[1, [[bay(1)], [], [bay(2)], []] as ShopFrontage[]]]),
    );
    expect(sites.map(({ normal }) => normal)).toEqual([
      [0, -1],
      [0, 1],
    ]);
  });

  it("gives nothing for a frontage with no bays", () => {
    expect(shopSites([{ id: 1, ring }], new Map([[1, [[], [], [], []]]]))).toEqual([]);
  });

  it("gives nothing for a building without a plan", () => {
    expect(shopSites([{ id: 2, ring }], new Map())).toEqual([]);
  });

  it("gives nothing for a bay row with no shops assigned", () => {
    expect(shopSites([{ id: 1, ring }], new Map([[1, [[undefined, undefined]]]]))).toEqual([]);
  });
});
