import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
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
    expect(sites.map(({ position: [x, y] }) => [+x.toFixed(6), y])).toEqual([
      [2.2, 0],
      [9.8, 0],
    ]);
    expect(sites.map(({ variant }) => variant)).toEqual([5, 9]);
    expect(sites.map(({ width }) => +width.toFixed(6))).toEqual([3.8, 3.8]);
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
