import {
  ITEMS,
  PARCELS,
  PINBALL_EFFECT,
  POACH,
  TICK_DT,
  addEffect,
  hasEffect,
  speedOf,
  type ItemId,
} from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { buildTestCity, seededRandom } from "../test/fixtures.ts";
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
import { createCityRuntime, type Simulation } from "./simulation.ts";

function use(sim: Simulation, cab: Cab, item: ItemId) {
  cab.item = item;
  sim.requestItem(cab.profile.id);
  return sim.step();
}

function rareShare(poorness: number): number {
  const random = seededRandom(9);
  let count = 0;
  for (let i = 0; i < 4000; i++) if (ITEMS[rollItem(random, poorness)].tier === "rare") count++;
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

  it("can roll rc from rare street parcels", () => {
    const random = seededRandom(11);
    const rolled = new Set<ItemId>();
    for (let i = 0; i < 2000; i++) rolled.add(rollItem(random, 1));
    expect(rolled.has("rc")).toBe(true);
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

  describe("with Rocket Vault", () => {
    it("launches airborne, clears traffic, pays air tip, and slams on landing without poaching", () => {
      const { sim } = setup({}, [{ kind: "bin", position: [20, 0], heading: 0 }]);
      const cab = join(sim, "a");
      const rival = join(sim, "b");
      carrying(sim, cab);
      carrying(sim, rival);
      park(cab, [0, 0]);
      cab.car.vx = 14;
      const trafficCar = sim.traffic.cars[0]!;
      Object.assign(trafficCar, { knock: null });
      Object.assign(trafficCar.state, { x: 10, y: 0, z: 0, vx: 0, vy: 0, heading: 0 });

      use(sim, cab, "vault");
      expect(cab.car.airborne).toBe(true);
      expect(cab.car.vz).toBeGreaterThan(13);

      const events = [];
      let landed = false;
      for (let i = 0; i < 60; i++) {
        if (i === 12) park(rival, [cab.car.x + 6, cab.car.y]);
        const tickEvents = sim.step();
        events.push(...tickEvents);
        if (!cab.car.airborne) {
          landed = true;
          break;
        }
      }
      expect(landed).toBe(true);
      expect(trafficCar.knock).toBeNull();
      expect(ofKind(events, "tip").some((event) => event.tip === "air")).toBe(true);
      expect(ofKind(events, "shockwave")).toEqual([
        expect.objectContaining({
          net: cab.net,
          radius: ITEMS.vault.slamRadius,
          cause: "vault",
        }),
      ]);
      expect(ofKind(events, "propBroken")).toHaveLength(1);
      expect(ofKind(events, "poach")).toEqual([]);
      expect(rival.fare).not.toBeNull();
    });
  });

  describe("with Blue-Light Escort", () => {
    it("parts traffic ahead to the kerb and earns a Close Shave tip", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      carrying(sim, cab);
      const trafficCar = sim.traffic.cars.find((car) => !car.knock)!;
      trafficCar.speed = 10;
      const h = trafficCar.state.heading;
      const fx = Math.cos(h);
      const fy = Math.sin(h);
      const startPos: [number, number] = [
        trafficCar.state.x - fx * 18,
        trafficCar.state.y - fy * 18,
      ];
      park(cab, startPos, h);
      cab.car.vx = fx * 28;
      cab.car.vy = fy * 28;
      const initialX = trafficCar.state.x;
      const initialY = trafficCar.state.y;

      use(sim, cab, "escort");
      send(sim, "a", { throttle: 1 });
      const events = run(sim, 1.5);
      const lateralShift = Math.abs(
        -(trafficCar.state.x - initialX) * fy + (trafficCar.state.y - initialY) * fx,
      );
      expect(lateralShift).toBeGreaterThan(0.5);
      expect(trafficCar.speed).toBeLessThan(10);
      expect(ofKind(events, "tip").some((event) => event.tip === "nearMiss")).toBe(true);
    });
  });

  describe("with Pinball effect", () => {
    it("bounces off walls and traffic without breaking combo or scaring Nervous passengers, paying throttled tips", () => {
      const base = buildTestCity();
      const cityData = {
        ...base,
        buildings: [
          {
            height: 20,
            base: 0,
            footprint: [
              [12, -20],
              [32, -20],
              [32, 20],
              [12, 20],
            ] as [number, number][],
          },
        ],
      };
      const { sim } = setup({ city: { ...createCityRuntime("london", cityData), hotspots: [] } });
      const cab = join(sim, "a");
      const fare = carrying(sim, cab);
      fare.passenger = "nervous";
      fare.bonus = 20;
      cab.tips.pay("drift", sim.now);
      expect(cab.tips.currentCombo(sim.now)).toBe(1);

      park(cab, [8, 0]);
      cab.car.vx = 18;
      addEffect(cab.effects, "pinball", 7);
      send(sim, "a", { throttle: 1 });
      const wallEvents = run(sim, 0.35);
      expect(ofKind(wallEvents, "pinballBounce").length).toBeGreaterThanOrEqual(1);
      expect(ofKind(wallEvents, "scare")).toEqual([]);
      expect(fare.bonus).toBe(20);

      // Hit a traffic car on its lane and verify bounce, fling, preserved combo, and throttled tips
      const placeBehind = (target: (typeof sim.traffic.cars)[number], speed = 24) => {
        target.knock = null;
        const h = target.state.heading;
        park(cab, [target.state.x - Math.cos(h) * 4.2, target.state.y - Math.sin(h) * 4.2], h);
        cab.car.vx = Math.cos(h) * speed;
        cab.car.vy = Math.sin(h) * speed;
      };
      const trafficCar = sim.traffic.cars[0]!;
      placeBehind(trafficCar);
      const hitEvents = [];
      for (let i = 0; i < Math.ceil(PINBALL_EFFECT.tipCooldownSeconds / TICK_DT) + 2; i++) {
        hitEvents.push(...sim.step());
      }
      expect(trafficCar.knock).not.toBeNull();
      expect(cab.tips.currentCombo(sim.now)).toBeGreaterThanOrEqual(1);
      expect(ofKind(hitEvents, "scare")).toEqual([]);

      // Throttled tip test: two immediate bounces within cooldown only emit one pinballBounce
      placeBehind(sim.traffic.cars[1]!);
      const first = sim.step();
      expect(ofKind(first, "pinballBounce")).toHaveLength(1);
      placeBehind(sim.traffic.cars[2]!);
      const second = sim.step();
      expect(ofKind(second, "pinballBounce")).toHaveLength(0);
    });
  });

  describe("with Micro Cab", () => {
    it("applies the rc shrink effect for ITEMS.rc.seconds", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const events = use(sim, cab, "rc");
      expect(ofKind(events, "itemUsed")).toEqual([{ kind: "itemUsed", net: cab.net, item: "rc" }]);
      expect(hasEffect(cab.effects, "rc")).toBe(true);
      expect(cab.effects.find((e) => e.kind === "rc")?.remaining).toBeCloseTo(
        ITEMS.rc.seconds - TICK_DT,
        4,
      );
    });
  });

  describe("with Hydro-Hover", () => {
    it("skims across deep water without splashing and splashes once it expires", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const fare = carrying(sim, cab);
      park(cab, [150, 150]);
      cab.car.vx = 15;
      cab.effects.push({ kind: "hover", remaining: 0.3 });
      const timeBefore = fare.timeLeft;
      const hoveringEvents = run(sim, 0.2);
      expect(ofKind(hoveringEvents, "splash")).toEqual([]);
      expect(fare.timeLeft).toBeCloseTo(timeBefore - 0.2, 4);

      const expiredEvents = run(sim, 0.3);
      expect(ofKind(expiredEvents, "splash")).toHaveLength(1);
    });
  });

  describe("with Parachute Express", () => {
    it("completes dropoff at full speed within range, grants style bonus, and keeps item if too far", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const fare = carrying(sim, cab);
      const [dx, dy] = fare.destination.position;

      // Too far: item is preserved without wasted activation
      park(cab, [dx - ITEMS.parachute.dropoffRange - 30, dy]);
      cab.car.vx = 25;
      const farEvents = use(sim, cab, "parachute");
      expect(cab.item).toBe("parachute");
      expect(cab.fare).toBe(fare);
      expect(ofKind(farEvents, "parachute")).toEqual([]);

      // Inside range while moving fast: ejector drop completes fare and refills nitro
      park(cab, [dx - ITEMS.parachute.dropoffRange + 15, dy]);
      cab.car.vx = 25;
      cab.car.nitro = 0.2;
      const dropEvents = use(sim, cab, "parachute");
      expect(cab.item).toBeNull();
      expect(cab.fare).toBeNull();
      expect(cab.car.nitro).toBeGreaterThan(0.5);
      expect(ofKind(dropEvents, "parachute")).toEqual([
        expect.objectContaining({
          kind: "parachute",
          net: cab.net,
          mode: "drop",
          toX: dx,
          toY: dy,
        }),
      ]);
      expect(ofKind(dropEvents, "dropoff")).toEqual([
        expect.objectContaining({ net: cab.net, bonus: ITEMS.parachute.styleBonus }),
      ]);
    });

    it("airdrops a waiting customer (preferring VIP) into an empty moving cab", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const regular = waitingCustomer(sim, cab.net);
      const vip = sim.customers.spawnVipAt(
        [regular.position[0] + 15, regular.position[1]],
        cab.net,
        sim.now,
        5,
      )!;
      park(cab, [regular.position[0] - 10, regular.position[1]]);
      cab.car.vx = 20;

      const events = use(sim, cab, "parachute");
      expect(cab.fare?.customerId).toBe(vip.id);
      expect(cab.fare?.passenger).toBe("vip");
      expect(ofKind(events, "parachute")).toEqual([
        expect.objectContaining({ kind: "parachute", net: cab.net, mode: "pickup" }),
      ]);
      expect(ofKind(events, "pickup")).toHaveLength(1);
    });
  });

  describe("with Golden Hail", () => {
    it("spawns a 2x Surge VIP ahead when empty", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      park(cab, [0, 0], 0);
      const beforeIds = new Set(sim.customers.all.map((c) => c.id));

      const events = use(sim, cab, "goldenHail");
      const spawned = sim.customers.all.find((c) => !beforeIds.has(c.id));
      expect(spawned).toBeDefined();
      expect(spawned!.passenger).toBe("vip");
      expect(spawned!.surge).toBe(true);
      expect(spawned!.position[0]).toBeGreaterThan(10);
      expect(ofKind(events, "goldenFlare")).toEqual([
        expect.objectContaining({ kind: "goldenFlare", net: cab.net, upgraded: false }),
      ]);
    });

    it("upgrades an active fare to Golden Surge and flags the cab as VIP", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const fare = carrying(sim, cab);
      fare.passenger = "regular";
      expect(fare.surge).toBe(false);

      const events = use(sim, cab, "goldenHail");
      expect(fare.surge).toBe(true);
      expect(fare.golden).toBe(true);
      expect(sim.carView(cab).vip).toBe(true);
      expect(ofKind(events, "goldenFlare")).toEqual([
        expect.objectContaining({ kind: "goldenFlare", net: cab.net, upgraded: true }),
      ]);
    });
  });

  describe("with Midas Smash", () => {
    it("grants bonus Cab Coins and gold tips on prop smash & shakedown and drops trail coins for rivals", () => {
      const { sim } = setup({}, [{ kind: "bin", position: [12, 0], heading: 0 }]);
      const cab = join(sim, "a");
      const rival = join(sim, "b");
      carrying(sim, cab);
      park(cab, [8, 0], 0);
      park(rival, [-100, -100], 0);
      cab.car.vx = 25;
      use(sim, cab, "midas");

      const smashEvents = run(sim, 0.35);
      expect(ofKind(smashEvents, "propBroken")).toHaveLength(1);
      expect(ofKind(smashEvents, "midasCoins")).toContainEqual(
        expect.objectContaining({ net: cab.net, coins: ITEMS.midas.smashCoins }),
      );
      expect(cab.wallet).toBeGreaterThanOrEqual(ITEMS.midas.smashCoins);
      expect(cab.fare!.tips).toBeGreaterThanOrEqual(ITEMS.midas.goldTip);

      // Shakedown grants extra coins + gold tip
      const walletBefore = cab.wallet;
      const boostLeft = cab.car.nitro;
      expect(boostLeft).toBeGreaterThanOrEqual(0);
      park(cab, [0, 0], 0);
      park(rival, [3.2, 0], 0);
      cab.car.vx = 22;
      cab.car.nitro = 1;
      send(sim, "a", { throttle: 1, nitro: true });
      const shakedownEvents = run(sim, 0.2);
      expect(ofKind(shakedownEvents, "shakedown")).toEqual([
        expect.objectContaining({
          net: cab.net,
          victim: rival.net,
          money: POACH.shakedownMoney + ITEMS.midas.goldTip,
          coins: POACH.shakedownCoins + ITEMS.midas.shakedownCoins,
        }),
      ]);
      expect(cab.wallet).toBeGreaterThan(walletBefore + POACH.shakedownCoins);

      // Drive to spawn a Midas coin drop and let rival drive over it
      park(cab, [0, 0], 0);
      cab.car.vx = 20;
      cab.lastMidasDropAt = -Infinity;
      const rx = cab.car.x - 3;
      const ry = cab.car.y;
      sim.step();
      park(rival, [rx, ry], 0);
      const trailEvents = sim.step();
      expect(ofKind(trailEvents, "midasCoins")).toContainEqual(
        expect.objectContaining({ net: rival.net, coins: ITEMS.midas.trailCoins }),
      );
    });
  });

  describe("with Tube Warp", () => {
    it("teleports along the road network toward the active fare dropoff at speed", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const fare = carrying(sim, cab);
      const [dx, dy] = fare.destination.position;
      park(cab, [dx, dy > 0 ? -300 : 400], dy > 0 ? Math.PI / 2 : -Math.PI / 2);
      const startDist = Math.hypot(dx - cab.car.x, dy - cab.car.y);
      cab.car.nitro = 0.2;

      const events = use(sim, cab, "tubeWarp");
      const endDist = Math.hypot(dx - cab.car.x, dy - cab.car.y);
      expect(endDist).toBeLessThan(startDist - 100);
      expect(speedOf(cab.car)).toBeGreaterThan(20);
      expect(cab.car.nitro).toBeGreaterThan(0.5);
      const warps = ofKind(events, "tubeWarp");
      expect(warps).toHaveLength(1);
      expect(warps[0]!.net).toBe(cab.net);
      expect(Math.hypot(warps[0]!.toX - cab.car.x, warps[0]!.toY - cab.car.y)).toBeLessThan(3);
    });
  });

  describe("with Phantom Fleet", () => {
    it("intercepts a rival ram, protects the fare, and spins out the attacker", () => {
      const { sim } = setup();
      const victim = join(sim, "a");
      const attacker = join(sim, "b");
      const fare = carrying(sim, victim);
      fare.aboardSeconds = 10;
      park(victim, [0, 0], 0);
      use(sim, victim, "phantomFleet");

      park(attacker, [-3.4, 0], 0);
      attacker.car.vx = 25;
      attacker.car.nitro = 1;
      send(sim, "b", { throttle: 1, nitro: true });
      const events = run(sim, 0.25);

      expect(victim.fare).toBe(fare);
      expect(hasEffect(victim.effects, "phantomFleet")).toBe(false);
      expect(hasEffect(attacker.effects, "spin")).toBe(true);
      expect(ofKind(events, "phantomBurst")).toEqual([
        expect.objectContaining({ net: victim.net, attacker: attacker.net }),
      ]);
      expect(ofKind(events, "spun")).toContainEqual({
        kind: "spun",
        net: attacker.net,
        cause: "phantomFleet",
      });
    });

    it("sweeps roadside props with hologram wingmen", () => {
      const { sim } = setup({}, [
        {
          kind: "bin",
          position: [-ITEMS.phantomFleet.wingBack, ITEMS.phantomFleet.wingSide],
          heading: 0,
        },
      ]);
      const cab = join(sim, "a");
      carrying(sim, cab);
      park(cab, [0, 0], 0);
      const events = use(sim, cab, "phantomFleet");
      expect(ofKind(events, "propBroken")).toHaveLength(1);
    });
  });

  describe("with Drift Storm", () => {
    it("doubles drift charge rate, holds combo on traffic contact, and arcs lightning to nearby traffic", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      carrying(sim, cab);
      cab.tips.pay("drift", sim.now);
      expect(cab.tips.currentCombo(sim.now)).toBe(1);

      use(sim, cab, "driftStorm");
      const trafficCar = sim.traffic.cars[0]!;

      const steps = 3;
      const events = [];
      for (let i = 0; i < steps; i++) {
        park(cab, [trafficCar.state.x - 5, trafficCar.state.y - 5], 0);
        cab.car.vx = 22;
        cab.car.vy = -12;
        send(sim, "a", { throttle: 1, steer: 1, handbrake: true });
        events.push(...sim.step());
      }
      expect(cab.car.driftCharge).toBeCloseTo(steps * TICK_DT * ITEMS.driftStorm.chargeFactor, 5);
      expect(cab.tips.currentCombo(sim.now)).toBeGreaterThanOrEqual(1);
      expect(ofKind(events, "driftArc").length).toBeGreaterThanOrEqual(1);
    });
  });
});
