import { describe, expect, it } from "vitest";
import type { Road } from "@taxiworld/shared";
import type { ShopSite } from "./buildings/decor/shopLayout.ts";
import { SHOP_VARIANTS, shopTrade, type Trade } from "./facades.ts";
import {
  scatterStreetLife,
  type Keepout,
  type ScatterCity,
  type ScatterItem,
  type ScatterWorld,
} from "./scatter.ts";
import type { ZebraCrossing } from "./streetMarkings.ts";

const open: ScatterWorld = { isFree: () => true };
const empty: ScatterCity = {
  roads: [],
  areas: [],
  buildings: [],
  props: [],
  landmarks: [],
  spawnPoints: [],
};
const NEW_KINDS = ["cafe_set", "parasol", "a_board", "crate_stack", "barrel", "flower_cart"];
const dressing = (items: ScatterItem[]) => items.filter((item) => NEW_KINDS.includes(item.kind));
const kindsOf = (items: ScatterItem[]) => new Set(items.map((item) => item.kind));

const KERB = 6;
const street: Road = {
  kind: "service",
  width: 2 * KERB,
  bridge: false,
  points: [
    [-400, 0],
    [400, 0],
  ],
};
const variantOf = (trade: Trade) =>
  Array.from({ length: SHOP_VARIANTS }, (_, i) => i).find((i) => shopTrade(i) === trade)!;

const shopAt = (x: number, depth: number, variant: number): ShopSite => ({
  position: [x, KERB + depth],
  normal: [0, -1],
  width: 4,
  variant,
});

const run = (
  shops: ShopSite[],
  extra: Partial<ScatterCity> = {},
  options: { keepouts?: Keepout[]; crossings?: ZebraCrossing[]; world?: ScatterWorld } = {},
) =>
  scatterStreetLife(
    { ...empty, roads: [street], ...extra },
    options.world ?? open,
    1,
    options.keepouts ?? [],
    options.crossings ?? [],
    shops,
  );

const along = Array.from({ length: 60 }, (_, k) => -300 + k * 10.3);
const firstDressed = (trade: Trade, depth: number) => {
  for (const x of along) {
    const shop = shopAt(x, depth, variantOf(trade));
    const items = dressing(run([shop]));
    if (items.length > 0) return { shop, items };
  }
  return undefined;
};

describe("shop dressing by trade", () => {
  it("sets out tables and a parasol for a café", () => {
    const { items } = firstDressed("cafe", 7)!;
    expect(kindsOf(items)).toContain("cafe_set");
    expect(kindsOf(items)).toContain("parasol");
    expect(kindsOf(items)).toContain("a_board");
  });

  it("stacks crates and a barrel for a deli", () => {
    const { items } = firstDressed("deli", 7)!;
    expect(kindsOf(items)).toContain("crate_stack");
    expect(kindsOf(items)).toContain("barrel");
  });

  it("parks a flower cart for a florist", () => {
    const { items } = firstDressed("florist", 7)!;
    expect(kindsOf(items)).toContain("flower_cart");
  });

  it("gives any other trade only an A-board", () => {
    const { items } = firstDressed("other", 7)!;
    expect([...kindsOf(items)]).toEqual(["a_board"]);
  });

  it("treats an unknown shop identity as an ordinary shop", () => {
    const x = along.find((at) => dressing(run([shopAt(at, 7, 999)])).length > 0)!;
    expect([...kindsOf(dressing(run([shopAt(x, 7, 999)])))]).toEqual(["a_board"]);
  });

  it("is the same on every run", () => {
    const { shop, items } = firstDressed("cafe", 7)!;
    expect(dressing(run([shop]))).toEqual(items);
  });
});

describe("shop dressing on the pavement", () => {
  it("keeps two metres of pavement to walk beside the kerb", () => {
    for (const trade of ["cafe", "deli", "florist", "other"] as const) {
      const { items } = firstDressed(trade, 7)!;
      for (const { position } of items) expect(position[1] - KERB).toBeGreaterThanOrEqual(2);
    }
  });

  it("leaves the middle of the bay, where the door is, clear", () => {
    for (const trade of ["cafe", "deli", "florist", "other"] as const) {
      const { shop, items } = firstDressed(trade, 7)!;
      for (const { position } of items) {
        expect(Math.abs(position[0] - shop.position[0])).toBeGreaterThan(1);
      }
    }
  });

  it("turns each piece to face the street", () => {
    const { items } = firstDressed("cafe", 7)!;
    for (const { heading } of items) expect(Math.sin(heading)).toBeCloseTo(-1, 5);
  });

  it("drops to a plainer set where the pavement is shallower", () => {
    const count = (items: ScatterItem[], kind: string) =>
      items.filter((item) => item.kind === kind).length;
    const deep = firstDressed("cafe", 7)!.items;
    const middle = firstDressed("cafe", 3.4)!.items;
    const shallow = firstDressed("cafe", 2.9)!.items;
    expect(count(deep, "cafe_set")).toBe(2);
    expect(count(middle, "cafe_set")).toBe(1);
    expect(count(shallow, "cafe_set")).toBe(0);
    expect(count(shallow, "a_board")).toBe(1);
  });

  it("dresses nothing on a pavement too narrow to walk past", () => {
    for (const trade of ["cafe", "deli", "florist", "other"] as const) {
      expect(firstDressed(trade, 2.4)).toBeUndefined();
    }
  });

  it("dresses nothing where there are no shops", () => {
    expect(dressing(run([]))).toEqual([]);
  });

  it("places a cluster whole or not at all", () => {
    for (const x of along) {
      const shop = shopAt(x, 7, variantOf("cafe"));
      const found = dressing(run([shop]));
      if (found.length === 0) continue;
      const blocker = found.find((item) => item.kind === "parasol")?.position;
      if (!blocker) continue;
      const blocked = dressing(run([shop], {}, { keepouts: [{ position: blocker, radius: 0.5 }] }));
      const tables = blocked.filter((item) => item.kind === "cafe_set").length;
      const parasols = blocked.filter((item) => item.kind === "parasol").length;
      expect(tables).toBe(parasols);
      expect(blocked.length).toBeLessThan(found.length);
    }
  });

  it("keeps clear of a junction", () => {
    const crossing: Road = {
      kind: "service",
      width: 8,
      bridge: false,
      points: [
        [0, -200],
        [0, 200],
      ],
    };
    for (const x of along.filter((at) => Math.abs(at) < 40)) {
      const items = dressing(run([shopAt(x, 7, variantOf("cafe"))], { roads: [street, crossing] }));
      for (const { position } of items)
        expect(Math.hypot(position[0], position[1])).toBeGreaterThan(7);
    }
  });

  it("keeps a zebra's landing clear, unless it is on a bridge", () => {
    const landing = (bridge: boolean): ZebraCrossing => ({
      centre: [0, 0],
      tangent: [1, 0],
      kerbs: [-KERB, KERB],
      bridge,
    });
    const nearLanding = (items: ScatterItem[]) =>
      items.filter(({ position }) => Math.hypot(position[0], position[1] - (KERB + 1.5)) < 2.4);
    let blockedSomewhere = false;
    for (let x = -3.2; x < 3.2; x += 0.17) {
      const shop = shopAt(x, 3.2, variantOf("other"));
      const guarded = dressing(run([shop], {}, { crossings: [landing(false)] }));
      const free = dressing(run([shop], {}, { crossings: [landing(true)] }));
      expect(nearLanding(guarded)).toEqual([]);
      if (nearLanding(free).length > 0) blockedSomewhere = true;
    }
    expect(blockedSomewhere).toBe(true);
  });

  it("stays off a hail kerb that a keepout marks", () => {
    const { shop, items } = firstDressed("cafe", 7)!;
    const [x, y] = items[0]!.position;
    const marked = dressing(run([shop], {}, { keepouts: [{ position: [x, y], radius: 1 }] }));
    for (const { position } of marked) {
      expect(Math.hypot(position[0] - x, position[1] - y)).toBeGreaterThanOrEqual(1);
    }
  });
});
