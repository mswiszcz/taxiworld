import { ITEMS, PARCELS, PICKUP_RADIUS, hasEffect, speedOf, type ItemId } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { seededRandom } from "../test/fixtures.ts";
import { carrying, join, ofKind, park, run, send, setup } from "../test/simulation.ts";
import type { Cab } from "./cab.ts";
import { ParcelField, parcelTarget, rollItem, tierWeights } from "./items.ts";
import type { Simulation } from "./simulation.ts";

function use(sim: Simulation, cab: Cab, item: ItemId) {
  cab.item = item;
  sim.requestItem(cab.profile.id);
  return sim.step();
}

function rareShare(poorness: number): number {
  const random = seededRandom(9);
  const rare = new Set<ItemId>(["pigeonStrike", "doubleDecker"]);
  let count = 0;
  for (let i = 0; i < 4000; i++) if (rare.has(rollItem(random, poorness))) count++;
  return count / 4000;
}

describe("parcelTarget", () => {
  it("scales with cabs between 20 and 80", () => {
    expect([0, 50, 1000].map(parcelTarget)).toEqual([20, 40, 80]);
  });
});

describe("rollItem", () => {
  it("favours rare items for the poorest", () => {
    expect(rareShare(1)).toBeGreaterThan(0.3);
    expect(rareShare(0)).toBeLessThan(0.08);
  });

  it("keeps tier weights summing to one", () => {
    for (const poorness of [0, 0.3, 1]) {
      const weights = Object.values(tierWeights(poorness));
      expect(weights.reduce((sum, w) => sum + w, 0)).toBeCloseTo(1);
    }
  });
});

describe("ParcelField", () => {
  it("respawns a parcel 20 s after pickup", () => {
    const field = new ParcelField([[10, 10]], seededRandom());
    field.resize(1);
    expect(field.collect(10, 11, 5)).not.toBeNull();
    field.respawn(5 + PARCELS.respawnSeconds - 0.1);
    expect(field.views()).toEqual([]);
    field.respawn(5 + PARCELS.respawnSeconds);
    expect(field.views()).toEqual([{ id: 1, x: 10, y: 10 }]);
  });

  it("drops waiting parcels first when shrinking", () => {
    const field = new ParcelField([[10, 10]], seededRandom());
    field.resize(3);
    field.collect(10, 10, 0);
    field.resize(2);
    expect(field.views()).toHaveLength(2);
  });
});

describe("parcels in the world", () => {
  function driveOverParcel(sim: Simulation, cab: Cab) {
    const parcel = sim.parcels.parcels.find((p) => p.respawnAt === null)!;
    park(cab, parcel.position);
    return { parcel, events: sim.step() };
  }

  it("gives the driver an item", () => {
    const { sim } = setup();
    const cab = join(sim, "a");
    const { parcel, events } = driveOverParcel(sim, cab);
    expect(ofKind(events, "parcel")).toEqual([{ kind: "parcel", net: cab.net, item: cab.item }]);
    expect(sim.parcels.views().map((p) => p.id)).not.toContain(parcel.id);
  });

  it("holds only one item", () => {
    const { sim } = setup();
    const cab = join(sim, "a");
    cab.item = "turboTea";
    const { parcel, events } = driveOverParcel(sim, cab);
    expect(ofKind(events, "parcel")).toEqual([]);
    expect(cab.item).toBe("turboTea");
    expect(parcel.respawnAt).toBeNull();
  });
});

describe("using items", () => {
  it("announces and spends the item", () => {
    const { sim } = setup();
    const cab = join(sim, "a");
    park(cab, [-300, 300]);
    expect(ofKind(use(sim, cab, "brollyShield"), "itemUsed")).toEqual([
      { kind: "itemUsed", net: cab.net, item: "brollyShield" },
    ]);
    expect(cab.item).toBeNull();
    expect(cab.effects).toEqual([
      { kind: "shield", remaining: expect.closeTo(ITEMS.brollyShield.seconds, 1) },
    ]);
  });

  describe("with Turbo Tea", () => {
    it("breaks the normal top speed", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      park(cab, [-300, 0]);
      cab.car.vx = cab.spec.maxSpeed;
      send(sim, "a", { throttle: 1 });
      use(sim, cab, "turboTea");
      run(sim, 1);
      expect(speedOf(cab.car)).toBeGreaterThan(cab.spec.maxSpeed + 1);
    });

    it("wears off after 2.5 s", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      use(sim, cab, "turboTea");
      run(sim, ITEMS.turboTea.seconds);
      expect(hasEffect(cab.effects, "turbo")).toBe(false);
    });
  });

  describe("with an Oil Slick", () => {
    function slickAhead(shielded: boolean) {
      const { sim } = setup();
      const dropper = join(sim, "a");
      const victim = join(sim, "b");
      park(dropper, [0, 0]);
      park(victim, [-300, 0]);
      use(sim, dropper, "oilSlick");
      const slick = sim.items.slicks[0]!;
      if (shielded) victim.effects.push({ kind: "shield", remaining: 5 });
      park(victim, [slick.position[0] - 6, slick.position[1]]);
      victim.car.vx = 15;
      return { sim, victim, events: run(sim, 0.5) };
    }

    it("drops a slick behind the car", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      park(cab, [0, 0]);
      use(sim, cab, "oilSlick");
      expect(sim.items.slicks[0]!.position[0]).toBeLessThan(-ITEMS.oilSlick.radius);
    });

    it("spins out a car driving over it", () => {
      const { victim, events } = slickAhead(false);
      expect(ofKind(events, "spun")).toEqual([{ kind: "spun", net: victim.net, cause: "slick" }]);
      expect(hasEffect(victim.effects, "spin")).toBe(true);
      expect(hasEffect(victim.effects, "slick")).toBe(true);
    });

    it("cannot spin a shielded car", () => {
      const { events } = slickAhead(true);
      expect(ofKind(events, "spun")).toEqual([]);
    });

    it("dries up after 15 s", () => {
      const { sim } = setup();
      use(sim, join(sim, "a"), "oilSlick");
      run(sim, ITEMS.oilSlick.lifetime);
      expect(sim.items.slicks).toEqual([]);
    });
  });

  describe("with a Hail Horn", () => {
    it("walks the nearest customer over", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const customer = sim.customers.all[0]!;
      park(cab, [customer.position[0], customer.position[1] + 40]);
      const before = customer.position[1];
      use(sim, cab, "hailHorn");
      run(sim, 1);
      expect(customer.position[1]).toBeGreaterThan(before + 3);
    });

    it("triples the pickup radius", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      cab.effects.push({ kind: "horn", remaining: 2 });
      const customer = sim.customers.all[0]!;
      park(cab, [customer.position[0], customer.position[1] + PICKUP_RADIUS * 2.5]);
      sim.step();
      expect(cab.fare?.customerId).toBe(customer.id);
    });
  });

  describe("with a Pea-Souper", () => {
    it("fogs rivals within 80 m only", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const near = join(sim, "b");
      const far = join(sim, "c");
      park(cab, [0, 0]);
      park(near, [60, 0]);
      park(far, [0, 200]);
      use(sim, cab, "peaSouper");
      expect([cab, near, far].map((c) => hasEffect(c.effects, "fog"))).toEqual([
        false,
        true,
        false,
      ]);
    });
  });

  describe("with a Pigeon Strike", () => {
    function strike(targetSetup: (sim: Simulation, target: Cab) => void) {
      const { sim } = setup();
      const owner = join(sim, "a");
      const target = join(sim, "b");
      owner.fare = null;
      targetSetup(sim, target);
      park(owner, [-300, 0]);
      park(target, [-200, 0]);
      const events = use(sim, owner, "pigeonStrike");
      events.push(...run(sim, 3));
      return { owner, target, events };
    }

    it("spins the target and drops their fare", () => {
      const { owner, target, events } = strike((sim, target) => carrying(sim, target));
      expect(ofKind(events, "spun")).toEqual([{ kind: "spun", net: target.net, cause: "pigeon" }]);
      expect(ofKind(events, "poach")).toEqual([
        expect.objectContaining({ net: owner.net, victim: target.net, cause: "pigeon" }),
      ]);
      expect(target.fare).toBeNull();
    });

    it("is blocked by a shield", () => {
      const { events, target } = strike((sim, target) => {
        carrying(sim, target);
        target.effects.push({ kind: "shield", remaining: 6 });
      });
      expect(ofKind(events, "spun")).toEqual([]);
      expect(target.fare).not.toBeNull();
    });

    describe("without a rival ahead", () => {
      it("keeps the item", () => {
        const { sim } = setup();
        const owner = join(sim, "a");
        park(owner, [0, 0], Math.PI);
        park(join(sim, "b"), [100, 0]);
        expect(ofKind(use(sim, owner, "pigeonStrike"), "itemUsed")).toEqual([]);
        expect(owner.item).toBe("pigeonStrike");
      });
    });
  });

  describe("with a Double-Decker", () => {
    it("shrugs off a ram", () => {
      const { sim } = setup();
      const bus = join(sim, "a");
      const rammer = join(sim, "b");
      park(bus, [0, 0]);
      use(sim, bus, "doubleDecker");
      park(rammer, [-4.3, 0]);
      rammer.car.vx = 20;
      sim.step();
      expect(bus.car.x).toBe(0);
      expect(rammer.car.vx).toBeLessThan(0);
    });
  });
});
