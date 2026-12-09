import { ITEMS, PARCELS, hasEffect, speedOf, type ItemId } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { seededRandom } from "../test/fixtures.ts";
import {
  carrying,
  join,
  ofKind,
  park,
  run,
  send,
  setup,
  waitingCustomer,
} from "../test/simulation.ts";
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
  const rare = new Set<ItemId>(["juggernaut", "freezeClock"]);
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
    expect(rareShare(0)).toBeLessThan(0.15);
  });

  it("keeps tier weights summing to one", () => {
    for (const poorness of [0, 0.3, 1]) {
      const weights = Object.values(tierWeights(poorness));
      expect(weights.reduce((sum, w) => sum + w, 0)).toBeCloseTo(1);
    }
  });
});

describe("ParcelField", () => {
  it("respawns a parcel 20 s after pickup with a rolled item", () => {
    const field = new ParcelField([[10, 10]], seededRandom());
    field.resize(1);
    const [view] = field.views();
    expect(view).toMatchObject({ id: 1, x: 10, y: 10 });
    expect(view!.item).toBe(field.parcels[0]!.item);
    expect(field.collect(10, 11, 5)).not.toBeNull();
    field.respawn(5 + PARCELS.respawnSeconds - 0.1);
    expect(field.views()).toEqual([]);
    field.respawn(5 + PARCELS.respawnSeconds);
    expect(field.views()).toHaveLength(1);
    expect(field.views()[0]).toMatchObject({ id: 1, x: 10, y: 10 });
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
    const item = parcel.item;
    park(cab, parcel.position);
    return { parcel, item, events: sim.step() };
  }

  it("gives the driver the parcel's own item", () => {
    const { sim } = setup();
    const cab = join(sim, "a");
    const { parcel, item, events } = driveOverParcel(sim, cab);
    expect(cab.item).toBe(item);
    expect(ofKind(events, "parcel")).toEqual([{ kind: "parcel", net: cab.net, item }]);
    expect(sim.parcels.views().map((p) => p.id)).not.toContain(parcel.id);
  });

  it("holds only one item", () => {
    const { sim } = setup();
    const cab = join(sim, "a");
    cab.item = "magnet";
    const { parcel, events } = driveOverParcel(sim, cab);
    expect(ofKind(events, "parcel")).toEqual([]);
    expect(cab.item).toBe("magnet");
    expect(parcel.respawnAt).toBeNull();
  });
});

describe("using items", () => {
  it("announces and spends the item", () => {
    const { sim } = setup();
    const cab = join(sim, "a");
    park(cab, [-300, 300]);
    expect(ofKind(use(sim, cab, "juggernaut"), "itemUsed")).toEqual([
      { kind: "itemUsed", net: cab.net, item: "juggernaut" },
    ]);
    expect(cab.item).toBeNull();
    expect(cab.effects).toEqual([
      { kind: "juggernaut", remaining: expect.closeTo(ITEMS.juggernaut.seconds, 1) },
    ]);
  });

  describe("with Overdrive Ghost", () => {
    it("breaks the normal top speed", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      park(cab, [-300, 0]);
      cab.car.vx = cab.spec.maxSpeed;
      send(sim, "a", { throttle: 1 });
      use(sim, cab, "overdrive");
      run(sim, 1);
      expect(speedOf(cab.car)).toBeGreaterThan(cab.spec.maxSpeed + 1);
    });

    it("holds nitro full while active", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      use(sim, cab, "overdrive");
      cab.car.nitro = 0;
      run(sim, 0.5);
      expect(cab.car.nitro).toBe(1);
    });

    it("wears off after its seconds", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      use(sim, cab, "overdrive");
      run(sim, ITEMS.overdrive.seconds);
      expect(hasEffect(cab.effects, "overdrive")).toBe(false);
    });
  });

  describe("with Fare & Coin Magnet", () => {
    it("picks up at speed from the magnet radius", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      cab.effects.push({ kind: "magnet", remaining: 5 });
      const customer = waitingCustomer(sim, cab.net);
      park(cab, [customer.position[0] + ITEMS.magnet.fareRadius - 2, customer.position[1]]);
      cab.car.vx = -20;
      sim.step();
      expect(cab.fare?.customerId).toBe(customer.id);
    });

    it("does not pick up beyond the magnet radius", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      cab.effects.push({ kind: "magnet", remaining: 5 });
      const customer = waitingCustomer(sim, cab.net);
      park(cab, [customer.position[0] + ITEMS.magnet.fareRadius + 5, customer.position[1]]);
      sim.step();
      expect(cab.fare).toBeNull();
    });
  });

  describe("with Shockwave Blast", () => {
    function blast(victimEffect?: Cab["effects"][number]) {
      const { sim } = setup();
      const owner = join(sim, "a");
      const victim = join(sim, "b");
      carrying(sim, victim);
      if (victimEffect) victim.effects.push(victimEffect);
      park(owner, [0, 0]);
      park(victim, [20, 0]);
      const events = use(sim, owner, "shockwave");
      return { owner, victim, events };
    }

    it("emits a shockwave and poaches a rival in radius", () => {
      const { owner, victim, events } = blast();
      expect(ofKind(events, "shockwave")).toEqual([
        { kind: "shockwave", net: owner.net, x: owner.car.x, y: owner.car.y, radius: 35 },
      ]);
      expect(ofKind(events, "poach")).toEqual([
        expect.objectContaining({ net: owner.net, victim: victim.net, cause: "shockwave" }),
      ]);
      expect(victim.fare).toBeNull();
      expect(victim.car.vx).toBeGreaterThan(0);
    });

    it("cannot poach a juggernaut rival", () => {
      const { victim } = blast({ kind: "juggernaut", remaining: 5 });
      expect(victim.fare).not.toBeNull();
    });
  });

  describe("with Freeze Clock", () => {
    it("pauses the fare clock while the synchronized round clock keeps ticking", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      carrying(sim, cab);
      const shiftLeft = cab.timeLeft;
      const fareLeft = cab.fare!.timeLeft;
      cab.effects.push({ kind: "freezeClock", remaining: 3 });
      run(sim, 1);
      expect(cab.timeLeft).toBeCloseTo(shiftLeft - 1, 5);
      expect(cab.fare!.timeLeft).toBeCloseTo(fareLeft, 5);
    });

    it("clocks run again after it wears off", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      cab.effects.push({ kind: "freezeClock", remaining: 0.1 });
      run(sim, 0.5);
      const left = cab.timeLeft;
      run(sim, 0.5);
      expect(cab.timeLeft).toBeLessThan(left);
    });
  });

  describe("with Juggernaut Bus", () => {
    it("shrugs off a ram", () => {
      const { sim } = setup();
      const bus = join(sim, "a");
      const rammer = join(sim, "b");
      park(bus, [0, 0]);
      use(sim, bus, "juggernaut");
      park(rammer, [-4.3, 0]);
      rammer.car.vx = 20;
      sim.step();
      expect(bus.car.x).toBe(0);
      expect(rammer.car.vx).toBeLessThan(0);
    });
  });
});
