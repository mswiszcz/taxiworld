import {
  COINS,
  INTEREST_RADIUS,
  TICK_DT,
  WALLET,
  type CoinSite,
  type Vec2,
} from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { seededRandom } from "../test/fixtures.ts";
import { join, ofKind, park, run, setup } from "../test/simulation.ts";
import type { Cab } from "./cab.ts";
import { CoinField, coinTarget, siteWeight, type CoinGroup } from "./coins.ts";
import { SnapshotFrame } from "./snapshots.ts";
import type { Simulation } from "./simulation.ts";

const RADIUS = 2;

function trail(index: number, [x, y]: Vec2, count = 5, kind: CoinSite["kind"] = "major"): CoinSite {
  const coins = Array.from({ length: count }, (_, i) => ({ x: x + i * COINS.spacing, y, z: 1 }));
  return { index, kind, anchor: [x, y], heading: 0, coins, reach: (count - 1) * COINS.spacing };
}

function collector(net: number, x: number, y: number, z = 0) {
  return { net, car: { x, y, z }, radius: RADIUS };
}

function fieldWith(...sites: CoinSite[]): CoinField {
  const field = new CoinField(sites, [], seededRandom());
  field.resize(sites.length, []);
  return field;
}

function sweep(field: CoinField, net: number, site: CoinSite, from: number, gap = 0.2) {
  return site.coins.flatMap((coin, i) =>
    field.collect(collector(net, coin.x, coin.y), from + i * gap),
  );
}

describe("coinTarget", () => {
  it("scales with cabs between 30 and 120", () => {
    expect([0, 20, 100, 1000].map(coinTarget)).toEqual([30, 46, 110, 120]);
  });
});

describe("siteWeight", () => {
  it("favours rings over main over side roads", () => {
    const weights = (["ramp", "major", "minor"] as const).map((kind) =>
      siteWeight(trail(0, [0, 0], 5, kind), []),
    );
    expect(weights).toEqual([3, 2, 1]);
  });

  it("triples sites near a hotspot", () => {
    const site = trail(0, [0, 0]);
    expect(siteWeight(site, [[COINS.hotspotRadius - 1, 0]])).toBe(6);
    expect(siteWeight(site, [[COINS.hotspotRadius + 1, 0]])).toBe(2);
  });
});

describe("CoinField", () => {
  it("collects only coins in reach", () => {
    const field = fieldWith(trail(0, [0, 0]));
    expect(field.collect(collector(1, 0, RADIUS + COINS.reach + 0.1), 0)).toEqual([]);
    expect(field.collect(collector(1, 0, 1), 0)).toEqual([{ site: 0, coin: 0, bonus: false }]);
  });

  it("ignores coins far below a flying cab", () => {
    const field = fieldWith(trail(0, [0, 0]));
    expect(field.collect(collector(1, 0, 0, 3), 0)).toEqual([]);
  });

  it("respawns a coin 25 s after pickup", () => {
    const field = fieldWith(trail(0, [0, 0]));
    field.collect(collector(1, 0, 0), 5);
    field.respawn(5 + COINS.respawnSeconds - 0.1);
    expect(field.views()[0]!.mask).toBe(0b11110);
    field.respawn(5 + COINS.respawnSeconds);
    expect(field.views()[0]!.mask).toBe(0b11111);
  });

  it("hides a fully collected group", () => {
    const site = trail(0, [0, 0]);
    const field = fieldWith(site);
    sweep(field, 1, site, 0);
    expect(field.views()).toEqual([]);
  });

  describe("trail bonus", () => {
    it("pays on the last coin of a clean run", () => {
      const site = trail(0, [0, 0]);
      const bonuses = sweep(fieldWith(site), 1, site, 0).map((pickup) => pickup.bonus);
      expect(bonuses).toEqual([false, false, false, false, true]);
    });

    it("pays a ring collected in one tick", () => {
      const ring = trail(0, [0, 0], 3, "ramp");
      ring.coins = ring.coins.map((coin) => ({ ...coin, x: 0 }));
      expect(
        fieldWith(ring)
          .collect(collector(1, 0, 0), 0)
          .at(-1)!.bonus,
      ).toBe(true);
    });

    describe("when the run stalls over 2 s", () => {
      it("pays nothing", () => {
        const site = trail(0, [0, 0]);
        const pickups = sweep(fieldWith(site), 1, site, 0, COINS.trailGapSeconds + 0.1);
        expect(pickups.some((pickup) => pickup.bonus)).toBe(false);
      });
    });

    describe("when a rival took a coin", () => {
      it("pays nobody", () => {
        const site = trail(0, [0, 0]);
        const field = fieldWith(site);
        field.collect(collector(2, site.coins[2]!.x, 0), 0);
        expect(sweep(field, 1, site, 0.1).some((pickup) => pickup.bonus)).toBe(false);
      });
    });

    describe("when the trail was already broken", () => {
      it("pays nothing after a respawn gap", () => {
        const site = trail(0, [0, 0]);
        const field = fieldWith(site);
        field.collect(collector(1, site.coins[4]!.x, 0), 0);
        const pickups = sweep(field, 1, site, 10);
        expect(pickups.some((pickup) => pickup.bonus)).toBe(false);
      });
    });
  });

  describe("resize", () => {
    it("never activates a site twice", () => {
      const sites = [0, 1, 2].map((i) => trail(i, [i * 100, 0]));
      const field = new CoinField(sites, [], seededRandom());
      field.resize(10, []);
      expect(field.groups.map((group) => group.site.index).sort()).toEqual([0, 1, 2]);
    });

    it("prefers hotspot sites", () => {
      const sites = Array.from({ length: 40 }, (_, i) => trail(i, [i * 100, 0]));
      const field = new CoinField(sites, [[0, 0]], seededRandom());
      let near = 0;
      for (let round = 0; round < 200; round++) {
        field.resize(1, []);
        if (field.groups[0]!.site.anchor[0] <= COINS.hotspotRadius) near++;
        field.resize(0, []);
      }
      expect(near / 200).toBeGreaterThan(2 * (3 / 40));
    });

    it("retires groups out of sight first", () => {
      const sites = [trail(0, [0, 0]), trail(1, [1000, 0])];
      const field = fieldWith(...sites);
      field.resize(1, [[1000, 0]]);
      expect(field.groups.map((group: CoinGroup) => group.site.index)).toEqual([1]);
    });
  });
});

describe("coins in the world", () => {
  function trailNear(sim: Simulation): CoinGroup {
    return sim.coins.groups.find((group) => group.site.kind !== "ramp")!;
  }

  function driveThrough(sim: Simulation, cab: Cab, group: CoinGroup) {
    return group.site.coins.flatMap((coin) => {
      park(cab, [coin.x, coin.y]);
      return sim.step();
    });
  }

  it("pays Cab Coins into the shift wallet", () => {
    const { sim } = setup();
    const cab = join(sim, "ann");
    const coin = trailNear(sim).site.coins[0]!;
    park(cab, [coin.x, coin.y]);
    const events = sim.step();
    expect(ofKind(events, "coin")).toEqual([
      expect.objectContaining({ net: cab.net, amount: WALLET.coin }),
    ]);
    expect(sim.selfState(cab)).toMatchObject({ wallet: WALLET.coin, money: 0 });
  });

  it("pays a trail bonus for the whole trail", () => {
    const { sim } = setup();
    const cab = join(sim, "ann");
    const group = trailNear(sim);
    park(cab, [5000, 5000]);
    sim.step();
    const events = driveThrough(sim, cab, group);
    expect(ofKind(events, "coinTrail")).toEqual([
      { kind: "coinTrail", net: cab.net, site: group.site.index, amount: WALLET.trailBonus },
    ]);
    expect(cab.wallet).toBe(group.site.coins.length * WALLET.coin + WALLET.trailBonus);
    expect(cab.stats.coins).toBe(cab.wallet);
    expect(cab.money).toBe(0);
  });

  it("restores collected coins after 25 s", () => {
    const { sim } = setup();
    const cab = join(sim, "ann");
    const group = trailNear(sim);
    driveThrough(sim, cab, group);
    park(cab, [5000, 5000]);
    run(sim, COINS.respawnSeconds + TICK_DT);
    expect(group.respawnAt.every((at) => at === null)).toBe(true);
  });

  describe("without a shift", () => {
    it("leaves coins alone", () => {
      const { sim } = setup();
      const cab = join(sim, "ann");
      cab.onShift = false;
      const coin = trailNear(sim).site.coins[0]!;
      park(cab, [coin.x, coin.y]);
      expect(ofKind(sim.step(), "coin")).toEqual([]);
    });
  });

  describe("when parked by a disconnect", () => {
    it("leaves coins alone", () => {
      const { sim } = setup();
      const cab = join(sim, "ann");
      sim.park("ann");
      const coin = trailNear(sim).site.coins[0]!;
      park(cab, [coin.x, coin.y]);
      expect(ofKind(sim.step(), "coin")).toEqual([]);
    });
  });

  describe("snapshots", () => {
    it("send coin groups within 250 m", () => {
      const { sim } = setup();
      const cab = join(sim, "ann");
      const group = trailNear(sim);
      park(cab, group.site.anchor);
      const near = new SnapshotFrame(sim).messageFor(cab).m;
      expect(near).toContainEqual([group.site.index, (1 << group.site.coins.length) - 1]);
      park(cab, [group.site.anchor[0] + INTEREST_RADIUS + 300, group.site.anchor[1]]);
      const far = new SnapshotFrame(sim).messageFor(cab).m;
      expect(far.map(([site]) => site)).not.toContain(group.site.index);
    });
  });
});
