import {
  BASH,
  CAB_SEATS,
  CARS,
  CAR_WIDTH_SHARE,
  KAIJU_RADIUS_FACTOR,
  POACH,
  PICKUP_RADIUS,
  TICK_DT,
  TICK_RATE,
  TIPS,
  VIP,
  addEffect,
  type GameEvent,
} from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { buildTestCity, buildTestRuntime, regularCustomers } from "../test/fixtures.ts";
import {
  carrying,
  deliver,
  dropoffOf,
  join,
  ofKind,
  park,
  run,
  send,
  setup,
} from "../test/simulation.ts";
import type { Cab } from "./cab.ts";
import type { Leg } from "./customers.ts";
import { createCityRuntime, type Simulation } from "./simulation.ts";

function ram(
  sim: Simulation,
  attacker: Cab,
  victim: Cab,
  speed: number,
  boosted = true,
): GameEvent[] {
  park(victim, [0, 0]);
  park(attacker, [-4.3, 0]);
  attacker.car.vx = speed;
  attacker.boostAttackUntil = boosted ? sim.now + POACH.boostGraceSeconds : -Infinity;
  attacker.car.boosting = boosted;
  return sim.step();
}

function duel(attackerOverrides = {}) {
  const { sim } = setup();
  const victim = join(sim, "victim");
  const attacker = join(sim, "attacker", attackerOverrides);
  regularCustomers(sim);
  const fare = carrying(sim, victim);
  attacker.fare = null;
  attacker.item = null;
  victim.item = null;
  return { sim, attacker, victim, fare };
}

function vipDuel(aboardSeconds = 5, overrides: Parameters<typeof duel>[0] = {}) {
  const setup = duel(overrides);
  Object.assign(setup.fare, { passenger: "vip", aboardSeconds });
  return setup;
}

describe("poaching", () => {
  describe("with a hard ram", () => {
    it("instantly transfers the passenger into an empty attacker cab", () => {
      const { sim, attacker, victim, fare } = vipDuel();
      const timeLeft = fare.timeLeft;
      const [poach] = ofKind(ram(sim, attacker, victim, 15), "poach");
      expect(poach).toEqual({
        kind: "poach",
        net: attacker.net,
        victim: victim.net,
        customerId: fare.customerId,
        tip: TIPS.poach.amount,
        bounty: 0,
        cause: "ram",
        instant: true,
      });
      expect(victim.fare).toBeNull();
      expect(attacker.fare).toMatchObject({
        customerId: fare.customerId,
        destination: fare.destination,
        timeLimit: fare.timeLimit,
      });
      expect(attacker.fare!.timeLeft).toBeCloseTo(timeLeft - TICK_DT);
      expect(attacker.stats.poaches).toBe(1);
    });

    it("pays the poach tip times the combo", () => {
      const { sim, attacker, victim } = vipDuel();
      attacker.tips.pay("nearMiss", sim.now);
      const [poach] = ofKind(ram(sim, attacker, victim, 15), "poach");
      expect(poach!.tip).toBe(TIPS.poach.amount * 1.25);
      expect(attacker.money).toBe(TIPS.poach.amount * 1.25);
    });

    it("costs the carrier tips and combo", () => {
      const { sim, attacker, victim, fare } = vipDuel();
      fare.tips = 4;
      victim.streak = 4;
      victim.tips.pay("nearMiss", sim.now);
      ram(sim, attacker, victim, 15);
      expect(victim.tips.pay("drift", sim.now).combo).toBe(1);
      expect(victim.streak).toBe(2);
    });

    it("pays a revenge bounty when the victim poaches back within the window", () => {
      const { sim, attacker, victim } = vipDuel();
      ram(sim, attacker, victim, 15);
      expect(sim.selfState(victim).revengeTarget).toBe(attacker.net);
      run(sim, POACH.pairPhaseSeconds + TICK_DT);
      attacker.fare!.aboardSeconds = POACH.pickupImmunitySeconds + 1;
      const [revengePoach] = ofKind(ram(sim, victim, attacker, 15), "poach");
      expect(revengePoach).toMatchObject({
        net: victim.net,
        victim: attacker.net,
        bounty: POACH.crownBounty,
        revenge: POACH.revengeBounty,
        instant: true,
      });
      expect(victim.money).toBe(TIPS.poach.amount + POACH.crownBounty + POACH.revengeBounty);
      expect(sim.selfState(victim).revengeTarget).toBeUndefined();
    });
  });

  describe("when released onto the street (busy attacker)", () => {
    function fillSeats(sim: Simulation, cab: Cab) {
      const active = carrying(sim, cab);
      cab.fareQueue.push({ ...active, customerId: active.customerId + 100 });
      cab.fareQueue.push({ ...active, customerId: active.customerId + 101 });
    }

    it("drops them 4 m from the carrier when the attacker's seats are full", () => {
      const { sim, attacker, victim } = vipDuel();
      fillSeats(sim, attacker);
      const [poach] = ofKind(ram(sim, attacker, victim, 15), "poach");
      const customer = sim.customers.all.find((c) => c.id === poach!.customerId)!;
      const gap = Math.hypot(customer.position[0], customer.position[1]);
      expect(gap).toBeCloseTo(POACH.jumpOutDistance, 0);
    });

    it("keeps destination and fare time when attacker has all seats full", () => {
      const { sim, attacker, victim, fare } = vipDuel();
      fillSeats(sim, attacker);
      const timeLeft = fare.timeLeft;
      const [poach] = ofKind(ram(sim, attacker, victim, 15), "poach");
      expect(poach!.instant).toBeUndefined();
      const customer = sim.customers.all.find((c) => c.id === poach!.customerId)!;
      expect(customer.destination).toBe(fare.destination);
      expect(customer.carried).toEqual({ timeLimit: fare.timeLimit, timeLeft });
    });

    it("reserves the released passenger for 1.5 s before another rival can claim them", () => {
      const { sim, attacker, victim } = vipDuel();
      const rival = join(sim, "rival");
      fillSeats(sim, attacker);
      const [poach] = ofKind(ram(sim, attacker, victim, 15), "poach");
      const customer = sim.customers.all.find((c) => c.id === poach!.customerId)!;
      park(victim, [-300, 300]);
      park(attacker, [-300, -300]);
      rival.fare = null;
      park(rival, [customer.position[0], customer.position[1] + PICKUP_RADIUS - 1]);
      expect(ofKind(run(sim, POACH.prioritySeconds - 0.2), "pickup")).toEqual([]);
      expect(ofKind(run(sim, 0.4), "pickup")).toEqual([
        {
          kind: "pickup",
          net: rival.net,
          customerId: customer.id,
          destination: rival.fare!.destinationIndex,
          passenger: "vip",
          stops: 1,
        },
      ]);
    });

    it("lets a full attacker pick up first after emptying their cab", () => {
      const { sim, attacker, victim } = vipDuel();
      fillSeats(sim, attacker);
      const [poach] = ofKind(ram(sim, attacker, victim, 15), "poach");
      const customer = sim.customers.all.find((c) => c.id === poach!.customerId)!;
      attacker.fare = null;
      attacker.fareQueue = [];
      park(attacker, [customer.position[0] + 2, customer.position[1]]);
      sim.step();
      expect((attacker.fare as { customerId: number } | null)?.customerId).toBe(customer.id);
    });
  });

  describe("with a gentle bump", () => {
    it("keeps the passenger aboard", () => {
      const { sim, attacker, victim } = duel();
      expect(ofKind(ram(sim, attacker, victim, POACH.minClosingSpeed - 3), "poach")).toEqual([]);
      expect(victim.fare).not.toBeNull();
    });
  });

  describe("when the attacker drives a juggernaut", () => {
    it("poaches at any speed", () => {
      const { sim, attacker, victim } = vipDuel();
      attacker.effects.push({ kind: "juggernaut", remaining: 3 });
      expect(ofKind(ram(sim, attacker, victim, 3), "poach")).toHaveLength(1);
    });
  });

  describe("when the carrier is protected", () => {
    it("spares a fresh pickup", () => {
      const { sim, attacker, victim, fare } = duel();
      fare.aboardSeconds = POACH.pickupImmunitySeconds - 0.5;
      expect(ofKind(ram(sim, attacker, victim, 15), "poach")).toEqual([]);
      expect(victim.fare).not.toBeNull();
    });

    it("spares a juggernaut carrier", () => {
      const { sim, attacker, victim } = vipDuel();
      victim.effects.push({ kind: "juggernaut", remaining: 3 });
      const events = ram(sim, attacker, victim, 15);
      expect(ofKind(events, "poach")).toEqual([]);
      expect(ofKind(events, "bashShove")).toEqual([]);
    });

    it("spares a recently poached carrier", () => {
      const { sim, attacker, victim } = vipDuel();
      expect(ofKind(ram(sim, attacker, victim, 15), "poach")).toHaveLength(1);
      const next = carrying(sim, victim);
      next.passenger = "vip";
      next.aboardSeconds = 5;
      expect(ofKind(ram(sim, attacker, victim, 15), "poach")).toEqual([]);
      run(sim, POACH.victimCooldownSeconds);
      victim.fare = null;
      const after = carrying(sim, victim);
      after.passenger = "vip";
      after.aboardSeconds = 5;
      expect(ofKind(ram(sim, attacker, victim, 15), "poach")).toHaveLength(1);
    });
  });

  describe("when the carrier wears the crown", () => {
    it("pays the bounty", () => {
      const { sim, attacker, victim } = duel();
      victim.money = 50;
      sim.step();
      const [poach] = ofKind(ram(sim, attacker, victim, 15), "poach");
      expect(poach!.bounty).toBe(POACH.crownBounty);
      expect(attacker.money).toBe(TIPS.poach.amount + POACH.crownBounty);
    });
  });

  describe("when the attacker is a bot", () => {
    it("poaches at most once per 30 s", () => {
      const { sim, attacker, victim } = vipDuel(5, { bot: true });
      attacker.lastPoachAt = sim.now - POACH.botCooldownSeconds + 5;
      expect(ofKind(ram(sim, attacker, victim, 15), "poach")).toEqual([]);
      attacker.lastPoachAt = sim.now - POACH.botCooldownSeconds;
      expect(ofKind(ram(sim, attacker, victim, 15), "poach")).toHaveLength(1);
    });
  });

  describe("with a VIP aboard", () => {
    const softRam = POACH.minClosingSpeed * 0.6;

    it("falls to a softer ram", () => {
      const { sim, attacker, victim } = vipDuel();
      expect(ofKind(ram(sim, attacker, victim, softRam), "poach")).toHaveLength(1);
    });

    it("keeps a regular aboard at that speed", () => {
      const { sim, attacker, victim } = duel();
      expect(ofKind(ram(sim, attacker, victim, softRam), "poach")).toEqual([]);
    });

    it.each([
      ["vip", VIP.pickupImmunitySeconds - 0.1, 0],
      ["vip", VIP.pickupImmunitySeconds, 1],
      ["regular", POACH.pickupImmunitySeconds - 0.1, 0],
      ["regular", POACH.pickupImmunitySeconds, 0],
    ] as const)("poaches a %s aboard %s s %i times", (passenger, aboard, poaches) => {
      const { sim, attacker, victim, fare } = duel();
      Object.assign(fare, { passenger, aboardSeconds: aboard });
      expect(ofKind(ram(sim, attacker, victim, 15), "poach")).toHaveLength(poaches);
    });

    it("still respects juggernaut immunity", () => {
      const { sim, attacker, victim } = vipDuel();
      victim.effects.push({ kind: "juggernaut", remaining: 3 });
      expect(ofKind(ram(sim, attacker, victim, 15), "poach")).toEqual([]);
    });

    it("shows the VIP on the cab", () => {
      const { sim, victim, attacker } = vipDuel();
      expect(sim.carView(victim).vip).toBe(true);
      ram(sim, attacker, victim, 15);
      expect(sim.carView(victim).vip).toBe(false);
    });

    it("hides it for a regular", () => {
      const { sim, victim } = duel();
      expect(sim.carView(victim).vip).toBe(false);
    });
  });

  describe("when the passenger transfers via instant yoink", () => {
    function yoink(passenger: "drifter" | "impatient" | "group", later: Leg[] = []) {
      const setup = duel();
      Object.assign(setup.fare, { passenger, later, stops: 1 + later.length, bonus: 0.5 });
      setup.victim.money = 50;
      setup.sim.step();
      ram(setup.sim, setup.attacker, setup.victim, 15);
      return setup;
    }

    it("keeps a group's unpaid legs", () => {
      const leg: Leg = {
        destination: buildTestCity().landmarks[1]!,
        destinationIndex: 1,
        distance: 600,
      };
      const { attacker } = yoink("group", [leg]);
      expect(attacker.fare).toMatchObject({ passenger: "group", stops: 2, later: [leg] });
    });

    it("resets bonus afresh when yoinking a drifter", () => {
      const { attacker } = yoink("drifter");
      expect(attacker.fare).toMatchObject({
        passenger: "drifter",
        bonus: 0,
      });
    });

    it("keeps a rushed rider's clock", () => {
      const { attacker, fare } = yoink("impatient");
      expect(attacker.fare).toMatchObject({
        passenger: "impatient",
        timeLimit: fare.timeLimit,
      });
      expect(attacker.fare!.timeLeft).toBeCloseTo(fare.timeLeft - TICK_DT);
    });

    it("also keeps unpaid legs when released onto the street by a full attacker", () => {
      const leg: Leg = {
        destination: buildTestCity().landmarks[1]!,
        destinationIndex: 1,
        distance: 600,
      };
      const { sim, attacker, victim, fare } = duel();
      Object.assign(fare, { passenger: "group", later: [leg] });
      victim.money = 100;
      sim.step();
      const active = carrying(sim, attacker);
      attacker.fareQueue.push({ ...active, customerId: active.customerId + 100 });
      attacker.fareQueue.push({ ...active, customerId: active.customerId + 101 });
      const [poach] = ofKind(ram(sim, attacker, victim, 15), "poach");
      const released = sim.customers.all.find((c) => c.id === poach!.customerId)!;
      expect(released).toMatchObject({
        passenger: "group",
        later: [leg],
      });
    });
  });

  describe("with boost-only poaching and Bash shoves", () => {
    it("never poaches or shoves on an unboosted ram", () => {
      const { sim, attacker, victim } = vipDuel();
      const events = ram(sim, attacker, victim, 15, false);
      expect(ofKind(events, "poach")).toEqual([]);
      expect(ofKind(events, "bashShove")).toEqual([]);
      expect(victim.fare).not.toBeNull();
    });

    it("does not farm money or emit bashShove when boost-ramming a regular cab", () => {
      const { sim, attacker, victim, fare } = duel();
      fare.tips = 4;
      victim.streak = 4;
      victim.tips.pay("nearMiss", sim.now);
      const events = ram(sim, attacker, victim, 15);
      expect(ofKind(events, "poach")).toEqual([]);
      expect(ofKind(events, "bashShove")).toEqual([]);
      expect(attacker.money).toBe(0);
      expect(attacker.wallet).toBe(0);
      expect(victim.fare?.customerId).toBe(fare.customerId);
      expect(victim.fare?.tips).toBe(4);
      expect(victim.streak).toBe(4);
      expect(victim.tips.pay("drift", sim.now).combo).toBeGreaterThan(1);
    });

    it("shows immune and boosting on the car view", () => {
      const { sim, attacker, victim, fare } = duel();
      fare.aboardSeconds = POACH.pickupImmunitySeconds - 0.5;
      attacker.boostAttackUntil = sim.now + POACH.boostGraceSeconds;
      expect(sim.carView(victim).immune).toBe(true);
      expect(sim.carView(attacker).boosting).toBe(true);
      fare.aboardSeconds = POACH.pickupImmunitySeconds + 1;
      expect(sim.carView(victim).immune).toBe(false);
    });
  });

  describe("when the attacker carries a non-VIP rider", () => {
    it("pays the plain poach tip", () => {
      const { sim, attacker, victim } = vipDuel();
      attacker.fare = { ...victim.fare!, passenger: "menace" };
      const [poach] = ofKind(ram(sim, attacker, victim, 15), "poach");
      expect(poach!.tip).toBe(TIPS.poach.amount);
      expect(attacker.stats.tipMoney).toBe(TIPS.poach.amount);
    });
  });

  describe("with Big Tex (Battering Ram)", () => {
    it("poaches crowns at 9.5 m/s where normal cabs fail", () => {
      const { sim: normalSim, attacker: normalAttacker, victim: normalVictim } = duel();
      normalVictim.money = 100;
      normalSim.step();
      expect(ofKind(ram(normalSim, normalAttacker, normalVictim, 9.5), "poach")).toEqual([]);
      expect(ofKind(ram(normalSim, normalAttacker, normalVictim, 9.5), "bashShove")).toEqual([]);

      const { sim } = setup();
      const victim = join(sim, "v");
      const attacker = join(sim, "a", { car: "pickup" });
      regularCustomers(sim);
      carrying(sim, victim);
      victim.fare!.aboardSeconds = POACH.pickupImmunitySeconds + 1;
      victim.money = 100;
      sim.step();
      expect(ofKind(ram(sim, attacker, victim, 9.5), "poach")).toHaveLength(1);
    });
  });

  describe("with the 100m drop-off approach shield", () => {
    it("activates a 3s shield within 100m of the dropoff, blocks poaches/shoves/zaps, and triggers once per leg", () => {
      const { sim, attacker, victim, fare } = vipDuel();
      const [dx, dy] = dropoffOf(victim);
      park(victim, [dx - (POACH.dropoffShieldRadius - 10), dy]);
      sim.step();

      expect(fare.dropoffShieldTriggered).toBe(true);
      expect(sim.carView(victim).immune).toBe(true);

      // Ram poach is blocked
      park(attacker, [victim.car.x - 4.3, victim.car.y]);
      attacker.car.vx = 15;
      attacker.boostAttackUntil = sim.now + POACH.boostGraceSeconds;
      attacker.car.boosting = true;
      const ramEvents = sim.step();
      expect(ofKind(ramEvents, "poach")).toEqual([]);
      expect(ofKind(ramEvents, "bashShove")).toEqual([]);
      expect(victim.fare).not.toBeNull();

      // Drift Storm arc zap is blocked during the shield
      addEffect(attacker.effects, "driftStorm", 5);
      attacker.car.drifting = true;
      park(attacker, [victim.car.x - 5, victim.car.y]);
      expect(ofKind(sim.step(), "driftArc")).toEqual([]);

      // Explicit Bash shove on regular fare is also blocked during the shield
      fare.passenger = "regular";
      attacker.effects = [];
      park(attacker, [victim.car.x - 4.3, victim.car.y]);
      attacker.car.vx = 15;
      sim.requestBash(attacker.profile.id);
      const bashEvents = run(sim, 0.25);
      expect(ofKind(bashEvents, "bashShove")).toEqual([]);

      // Leaving and re-entering 100m after the 3s shield expires does not re-trigger
      fare.passenger = "vip";
      run(sim, POACH.dropoffShieldSeconds);
      expect(sim.carView(victim).immune).toBe(false);
      park(victim, [dx - (POACH.dropoffShieldRadius + 50), dy]);
      sim.step();
      park(victim, [dx - (POACH.dropoffShieldRadius - 10), dy]);
      sim.step();
      expect(sim.carView(victim).immune).toBe(false);

      // Now vulnerable to poach
      expect(ofKind(ram(sim, attacker, victim, 15), "poach")).toHaveLength(1);
    });

    it("resets the 100m shield for the next leg of a group fare", () => {
      const runtime = buildTestRuntime();
      const { landmarks } = buildTestCity();
      const { sim } = setup();
      const victim = join(sim, "victim");
      victim.rep = 4500;
      regularCustomers(sim);
      const customer = sim.customers.all.find((c) => !c.carried)!;
      const next = 1 - customer.destinationIndex;
      const from = runtime.dropoffs[customer.destinationIndex]!;
      const to = runtime.dropoffs[next]!;
      Object.assign(customer, {
        passenger: "group",
        later: [
          {
            destination: landmarks[next]!,
            destinationIndex: next,
            distance: Math.hypot(to[0] - from[0], to[1] - from[1]),
          },
        ],
      });
      park(victim, [customer.position[0] + 2, customer.position[1]]);
      sim.step();

      // Trigger shield on leg 1, then complete leg 1
      const [dx1, dy1] = dropoffOf(victim);
      park(victim, [dx1 - 50, dy1]);
      sim.step();
      expect(sim.carView(victim).immune).toBe(true);
      park(victim, [dx1, dy1]);
      sim.step();

      // Leg 2 starts unshielded until approaching leg 2's drop-off
      expect(victim.fare?.destinationIndex).toBe(next);
      expect(victim.fare?.dropoffShieldTriggered).toBe(false);
      const [dx2, dy2] = dropoffOf(victim);
      park(victim, [dx2 - (POACH.dropoffShieldRadius - 10), dy2]);
      sim.step();
      expect(victim.fare?.dropoffShieldTriggered).toBe(true);
      expect(sim.carView(victim).immune).toBe(true);
    });
  });

  describe("with plow-through momentum and pair-phasing", () => {
    it("preserves a light attacker's forward speed when yoinking a stopped heavy cab", () => {
      const { sim } = setup();
      const victim = join(sim, "victim", { car: "pickup" });
      const attacker = join(sim, "attacker", { car: "hatch" });
      regularCustomers(sim);
      const fare = carrying(sim, victim);
      Object.assign(fare, { passenger: "vip", aboardSeconds: 5 });
      attacker.fare = null;

      const [poach] = ofKind(ram(sim, attacker, victim, 36), "poach");
      expect(poach?.instant).toBe(true);
      expect(attacker.car.vx).toBeGreaterThanOrEqual(36 * POACH.attackerSpeedRetain - 1);
      expect(Math.abs(victim.car.vy)).toBeGreaterThan(5);

      // Next tick stays phased through the victim instead of re-colliding to a halt
      const vxAfterPoach = attacker.car.vx;
      sim.step();
      expect(attacker.car.vx).toBeGreaterThan(vxAfterPoach * 0.8);
    });

    it("poaches a VIP on a high-speed parallel boost sideswipe", () => {
      const { sim, attacker, victim } = vipDuel();
      park(victim, [0, 0]);
      victim.car.vx = 10;
      park(attacker, [0, -1.9]);
      attacker.car.vx = 35;
      attacker.car.vy = 0.5;
      attacker.boostAttackUntil = sim.now + POACH.boostGraceSeconds;
      attacker.car.boosting = true;
      const [poach] = ofKind(sim.step(), "poach");
      expect(poach?.instant).toBe(true);
    });
  });

  describe("with 3-seat queued poach stacking", () => {
    it("stacks a yoinked VIP into an empty back seat and promotes on dropoff", () => {
      const { sim, attacker, victim, fare: vipFare } = vipDuel();
      const regular = carrying(sim, attacker);
      attacker.tips.pay("drift", sim.now);

      const [poach] = ofKind(ram(sim, attacker, victim, 15), "poach");
      expect(poach).toMatchObject({ instant: true, queued: true, customerId: vipFare.customerId });
      expect(attacker.fare?.customerId).toBe(regular.customerId);
      expect(attacker.fareQueue).toHaveLength(1);
      expect(attacker.fareQueue[0]?.customerId).toBe(vipFare.customerId);
      expect(sim.carView(attacker).vip).toBe(true);
      expect(sim.selfState(attacker).queued).toEqual([
        { destination: vipFare.destinationIndex, passenger: "vip", stops: 1 },
      ]);

      // Queued VIP timer stays paused while active regular fare ticks down
      const queuedTimeBefore = attacker.fareQueue[0]!.timeLeft;
      run(sim, 1);
      expect(attacker.fareQueue[0]!.timeLeft).toBe(queuedTimeBefore);
      expect(attacker.fareQueue[0]!.aboardSeconds).toBeGreaterThan(0.9);

      // Delivering the active regular fare promotes the VIP, keeps combo, and sets stopsLeft = 1
      const [dropoff] = ofKind(deliver(sim, attacker), "dropoff");
      expect(dropoff).toMatchObject({
        stopsLeft: 1,
        next: vipFare.destinationIndex,
      });
      expect((attacker.fare as { customerId: number } | null)?.customerId).toBe(vipFare.customerId);
      expect(attacker.fareQueue).toEqual([]);
      expect(attacker.stats.fares).toBe(1);
      expect(attacker.tips.currentCombo(sim.now)).toBeGreaterThan(1);
    });

    it("only steals the queued VIP from a stacked victim, leaving their regular fare aboard", () => {
      const { sim, attacker, victim, fare: vipFare } = vipDuel();
      const victimRegular = carrying(sim, attacker);
      // Give victim [regular (active), vip (queued)]
      victim.fare = victimRegular;
      victim.fareQueue = [{ ...vipFare, aboardSeconds: 5 }];
      attacker.fare = null;

      const [poach] = ofKind(ram(sim, attacker, victim, 15), "poach");
      expect(poach).toMatchObject({ instant: true, customerId: vipFare.customerId });
      expect(victim.fare?.customerId).toBe(victimRegular.customerId);
      expect(victim.fareQueue).toEqual([]);
      expect((attacker.fare as { customerId: number } | null)?.customerId).toBe(vipFare.customerId);
    });

    it("caps stacked poaches at CAB_SEATS seats", () => {
      const { sim, attacker, victim } = vipDuel();
      const first = carrying(sim, attacker);
      attacker.fareQueue.push({ ...first, customerId: first.customerId + 10 });
      expect(CAB_SEATS).toBe(3);

      // Seat 3 fits via instant yoink
      const [poach3] = ofKind(ram(sim, attacker, victim, 15), "poach");
      expect(poach3).toMatchObject({ instant: true, queued: true });
      expect(attacker.fareQueue).toHaveLength(2);
    });
  });

  describe("with swept collision and takedown selection", () => {
    it("catches a high-speed pass-through with zero endpoint overlap", () => {
      const { sim } = setup();
      const victim = join(sim, "victim", { car: "tuktuk" });
      const attacker = join(sim, "attacker", { car: "tuktuk" });
      regularCustomers(sim);
      const fare = carrying(sim, victim);
      Object.assign(fare, { passenger: "vip", aboardSeconds: 5 });
      attacker.fare = null;

      addEffect(attacker.effects, "hyper", 2);
      addEffect(victim.effects, "hyper", 2);
      park(victim, [1.8, 0], Math.PI);
      victim.car.vx = -111;
      park(attacker, [-1.8, 0], 0);
      attacker.car.vx = 111;
      attacker.boostAttackUntil = sim.now + POACH.boostGraceSeconds;
      attacker.car.boosting = true;
      const [poach] = ofKind(sim.step(), "poach");
      expect(poach).toMatchObject({ net: attacker.net, victim: victim.net, instant: true });
      expect(victim.fare).toBeNull();
    });

    it("catches a multi-step InputQueue catch-up tunnel past the victim", () => {
      const { sim, attacker, victim } = vipDuel();
      send(sim, attacker.profile.id, { throttle: 1, nitro: true });
      sim.step();
      sim.step();
      sim.step();

      park(victim, [0, 0], Math.PI / 2);
      park(attacker, [-4.5, 0], 0);
      attacker.car.vx = 55;
      attacker.car.nitro = 1;
      for (let i = 0; i < 3; i++) {
        send(sim, attacker.profile.id, { throttle: 1, nitro: true });
      }
      const [poach] = ofKind(sim.step(), "poach");
      expect(poach).toMatchObject({ net: attacker.net, victim: victim.net, instant: true });
    });

    it("does not phantom-collide on a 0-step input grace tick", () => {
      const { sim, attacker, victim } = vipDuel();
      park(attacker, [-10, 0]);
      send(sim, attacker.profile.id, { throttle: 1, nitro: true });
      sim.step();

      park(attacker, [-5, 0]);
      attacker.car.vx = 250;
      park(victim, [-10, 0]);
      const events = sim.step();
      expect(ofKind(events, "poach")).toEqual([]);
      expect(attacker.car.x).toBe(-5);
    });

    it("does not sweep-collide across the city on a splash teleport", () => {
      const { sim, attacker, victim } = vipDuel();
      park(victim, [150, -100]);
      park(attacker, [150, 99], Math.PI / 2);
      attacker.car.vy = 60;
      attacker.boostAttackUntil = sim.now + POACH.boostGraceSeconds;
      attacker.car.boosting = true;
      const events = sim.step();
      expect(ofKind(events, "splash")).toHaveLength(1);
      expect(ofKind(events, "poach")).toEqual([]);
      expect(ofKind(events, "bashShove")).toEqual([]);
    });

    it("poaches a fleeing crown cab on a high-speed boost tail-chase", () => {
      const { sim, attacker, victim } = duel();
      victim.money = 100;
      sim.step();
      park(victim, [0, 0]);
      victim.car.vx = 45;
      park(attacker, [-4.4, 0]);
      attacker.car.vx = 54;
      attacker.boostAttackUntil = sim.now + POACH.boostGraceSeconds;
      attacker.car.boosting = true;
      const [poach] = ofKind(sim.step(), "poach");
      expect(poach).toMatchObject({
        net: attacker.net,
        victim: victim.net,
        bounty: POACH.crownBounty,
      });
    });

    it("lets a slow Juggernaut beat a faster boosting VIP carrier head-on", () => {
      const { sim, attacker, victim } = vipDuel();
      addEffect(attacker.effects, "juggernaut", 5);
      park(attacker, [-4.3, 0], 0);
      attacker.car.vx = 6;
      park(victim, [0, 0], Math.PI);
      victim.car.vx = -15;
      victim.boostAttackUntil = sim.now + POACH.boostGraceSeconds;
      victim.car.boosting = true;
      const [poach] = ofKind(sim.step(), "poach");
      expect(poach).toMatchObject({ net: attacker.net, victim: victim.net });
    });

    it("lets a human boost-attacker beat a boosting bot on poach cooldown", () => {
      const { sim } = setup({ botTarget: 2 });
      const human = join(sim, "human");
      const bot = [...sim.cabs()].find((cab) => cab.profile.bot)!;
      regularCustomers(sim);
      const fare = carrying(sim, bot);
      Object.assign(fare, { passenger: "vip", aboardSeconds: 5 });
      bot.lastPoachAt = sim.now;
      bot.boostAttackUntil = sim.now + POACH.boostGraceSeconds;
      bot.car.boosting = true;
      park(bot, [0, 0], Math.PI);
      bot.car.vx = -20;

      park(human, [-4.3, 0], 0);
      human.car.vx = 18;
      human.boostAttackUntil = sim.now + POACH.boostGraceSeconds;
      human.car.boosting = true;
      const [poach] = ofKind(sim.step(), "poach");
      expect(poach).toMatchObject({ net: human.net, victim: bot.net });
    });

    it("connects with Kaiju expanded radius beyond normal spec radius", () => {
      const { sim, attacker, victim } = vipDuel();
      addEffect(attacker.effects, "kaiju", 5);
      const kaijuRadius = attacker.spec.radius * KAIJU_RADIUS_FACTOR;
      const sideGap = (kaijuRadius + victim.spec.radius) * CAR_WIDTH_SHARE - 0.15;
      park(victim, [0, 0], 0);
      park(attacker, [0, -sideGap], 0);
      attacker.car.vx = 25;
      attacker.car.vy = 2;
      const [poach] = ofKind(sim.step(), "poach");
      expect(poach).toMatchObject({ net: attacker.net, victim: victim.net });
    });

    it("grants attackHitboxSlack only to boost attacks within 0.25 m", () => {
      const side = (CARS.cabbie.radius + CARS.cabbie.radius) * CAR_WIDTH_SHARE;
      const nearMissSide = side + 0.2;

      const { sim: boostSim, attacker: bAtt, victim: bVic } = vipDuel();
      park(bVic, [0, 0], 0);
      park(bAtt, [0, -nearMissSide], 0);
      bAtt.car.vx = 25;
      bAtt.boostAttackUntil = boostSim.now + POACH.boostGraceSeconds;
      bAtt.car.boosting = true;
      expect(ofKind(boostSim.step(), "poach")).toHaveLength(1);

      const { sim: plainSim, attacker: pAtt, victim: pVic } = vipDuel();
      park(pVic, [0, 0], 0);
      park(pAtt, [0, -nearMissSide], 0);
      pAtt.car.vx = 25;
      expect(ofKind(plainSim.step(), "poach")).toEqual([]);

      const { sim: farSim, attacker: fAtt, victim: fVic } = vipDuel();
      park(fVic, [0, 0], 0);
      park(fAtt, [0, -(side + 1.0)], 0);
      fAtt.car.vx = 25;
      fAtt.boostAttackUntil = farSim.now + POACH.boostGraceSeconds;
      fAtt.car.boosting = true;
      expect(ofKind(farSim.step(), "poach")).toEqual([]);
    });

    it("resolves multi-cab pileups in chronological contact order regardless of join order", () => {
      const { sim } = setup();
      const bystander = join(sim, "bystander", { car: "tuktuk" });
      const victim = join(sim, "victim", { car: "tuktuk" });
      const attacker = join(sim, "attacker", { car: "tuktuk" });
      regularCustomers(sim);
      const fare = carrying(sim, victim);
      Object.assign(fare, { passenger: "vip", aboardSeconds: 5 });
      attacker.fare = null;

      send(sim, attacker.profile.id, { throttle: 1, nitro: true });
      sim.step();
      sim.step();
      sim.step();

      addEffect(attacker.effects, "hyper", 2);
      park(attacker, [-6, 0], 0);
      attacker.car.vx = 111;
      attacker.car.nitro = 1;
      park(victim, [-2, 0], Math.PI / 2);
      park(bystander, [2, 0], Math.PI / 2);
      for (let i = 0; i < 3; i++) {
        send(sim, attacker.profile.id, { throttle: 1, nitro: true });
      }

      const [poach] = ofKind(sim.step(), "poach");
      expect(poach).toMatchObject({ net: attacker.net, victim: victim.net });
    });
  });

  describe("with server lag-compensated viewTick boost-rams", () => {
    it("poaches a moving victim at their viewTick pose, shoves them, and starts pair-phasing", () => {
      const { sim, attacker, victim } = vipDuel();
      park(victim, [0, 0], 0);
      victim.car.vx = 45;
      run(sim, 3 * TICK_DT);
      const targetTick = sim.tick;
      const victimSpotX = victim.car.x;
      run(sim, 4 * TICK_DT);

      const victimPreVx = victim.car.vx;
      park(attacker, [victimSpotX, -4.0], Math.PI / 2);
      attacker.car.vy = 25;
      attacker.car.nitro = 1;
      send(sim, attacker.profile.id, { throttle: 1, nitro: true, viewTick: targetTick });
      const [poach] = ofKind(sim.step(), "poach");
      expect(poach).toMatchObject({ net: attacker.net, victim: victim.net, instant: true });
      expect(Math.abs(victim.car.vx - victimPreVx)).toBeGreaterThan(3);

      park(attacker, [victim.car.x, victim.car.y - 1.5], Math.PI / 2);
      attacker.car.vy = 25;
      sim.step();
      expect(attacker.car.vy).toBeGreaterThan(20);
    });

    it("clamps viewTick to maxLagCompSeconds", () => {
      const { sim, attacker, victim } = vipDuel();
      park(victim, [0, 0], 0);
      victim.car.vx = 40;
      run(sim, 2 * TICK_DT);
      const staleTick = sim.tick;
      const staleX = victim.car.x;
      run(sim, (POACH.maxLagCompSeconds + 0.15) * TICK_RATE * TICK_DT);

      park(attacker, [staleX, -4.5], Math.PI / 2);
      attacker.car.vy = 25;
      attacker.car.nitro = 1;
      send(sim, attacker.profile.id, { throttle: 1, nitro: true, viewTick: staleTick });
      expect(ofKind(sim.step(), "poach")).toEqual([]);
    });

    it("blocks lag-compensated hits through a building wall", () => {
      const base = buildTestCity();
      const walled = createCityRuntime("london", {
        ...base,
        buildings: [
          {
            footprint: [
              [-1, -20],
              [1, -20],
              [1, 20],
              [-1, 20],
            ],
            base: 0,
            height: 10,
          },
        ],
      });
      const { sim } = setup({ city: walled });
      const victim = join(sim, "victim");
      const attacker = join(sim, "attacker");
      regularCustomers(sim);
      const fare = carrying(sim, victim);
      Object.assign(fare, { passenger: "vip", aboardSeconds: 5 });
      attacker.fare = null;

      park(victim, [-2.5, 0], 0);
      run(sim, 2 * TICK_DT);
      const viewTick = sim.tick;
      park(victim, [-2.5, 100], 0);
      run(sim, 2 * TICK_DT);

      park(attacker, [2.5, -2], Math.PI / 2);
      attacker.car.vy = 20;
      attacker.car.nitro = 1;
      send(sim, attacker.profile.id, { throttle: 1, nitro: true, viewTick });
      expect(ofKind(sim.step(), "poach")).toEqual([]);
    });

    it("skips lag compensation when the victim splashed since viewTick or attacker is unboosted", () => {
      const { sim, attacker, victim } = vipDuel();
      park(victim, [150, 99], Math.PI / 2);
      victim.car.vy = 40;
      run(sim, 2 * TICK_DT);
      const viewTick = sim.tick;
      park(victim, [150, 150], Math.PI / 2);
      run(sim, 2 * TICK_DT);

      park(attacker, [150, 98], Math.PI / 2);
      attacker.car.vy = 25;
      attacker.car.nitro = 1;
      send(sim, attacker.profile.id, { throttle: 1, nitro: true, viewTick });
      expect(ofKind(sim.step(), "poach")).toEqual([]);

      const { sim: sim2, attacker: a2, victim: v2 } = vipDuel();
      park(v2, [0, 0], 0);
      v2.car.vx = 30;
      run(sim2, 2 * TICK_DT);
      const vt2 = sim2.tick;
      const vx2 = v2.car.x;
      run(sim2, 3 * TICK_DT);

      park(a2, [vx2, -4.5], Math.PI / 2);
      a2.car.vy = 25;
      send(sim2, a2.profile.id, { throttle: 1, nitro: false, viewTick: vt2 });
      expect(ofKind(sim2.step(), "poach")).toEqual([]);
    });
  });

  describe("with the dedicated Bash / Yoink button", () => {
    it("is free of nitro cost, lunges into a VIP rival to yoink them, and enforces 3 s cooldown", () => {
      const { sim, attacker, victim, fare } = vipDuel();
      park(victim, [0, 0], 0);
      victim.car.vx = 22;
      park(attacker, [0, -6.5], 0);
      attacker.car.vx = 22;
      attacker.car.nitro = 0;

      sim.requestBash(attacker.profile.id);
      const bashEvents: GameEvent[] = [];
      const poachEvents: GameEvent[] = [];
      for (let i = 0; i < 12; i++) {
        const events = sim.step();
        bashEvents.push(...ofKind(events, "bash"));
        poachEvents.push(...ofKind(events, "poach"));
      }

      expect(bashEvents).toHaveLength(1);
      expect(bashEvents[0]).toMatchObject({ net: attacker.net, target: victim.net });
      expect(poachEvents).toHaveLength(1);
      expect(poachEvents[0]).toMatchObject({
        net: attacker.net,
        victim: victim.net,
        customerId: fare.customerId,
        instant: true,
      });
      expect(attacker.car.nitro).toBeGreaterThan(0);
      expect(sim.selfState(attacker).bashCooldown).toBeGreaterThan(2);

      // Immediate second bash within 3 s cooldown is ignored.
      sim.requestBash(attacker.profile.id);
      expect(ofKind(sim.step(), "bash")).toEqual([]);
    });

    it("rejects stationary or < 20 mph Bash requests without triggering cooldown", () => {
      const { sim, attacker, victim } = duel();
      park(victim, [6, 0], 0);
      park(attacker, [0, 0], 0);
      attacker.car.vx = BASH.minSpeed - 0.5;

      sim.requestBash(attacker.profile.id);
      expect(ofKind(sim.step(), "bash")).toEqual([]);
      expect(sim.selfState(attacker).bashCooldown).toBeUndefined();

      attacker.car.vx = BASH.minSpeed;
      sim.requestBash(attacker.profile.id);
      expect(ofKind(sim.step(), "bash")).toHaveLength(1);
      expect(sim.selfState(attacker).bashCooldown).toBeGreaterThan(2);
    });

    it("shoves a regular cab hard and airborne without paying money or coins", () => {
      const { sim, attacker, victim, fare } = duel();
      fare.tips = 4;
      victim.streak = 4;
      park(victim, [10, 0], 0);
      victim.car.vx = 18;
      park(attacker, [0, 0], 0);
      attacker.car.vx = 20;
      attacker.car.nitro = 0;

      sim.requestBash(attacker.profile.id);
      const events: GameEvent[] = [];
      let peakVz = -Infinity;
      let peakSpeed = 0;
      let sawAirborne = false;
      for (let i = 0; i < 14; i++) {
        events.push(...sim.step());
        peakVz = Math.max(peakVz, victim.car.vz);
        peakSpeed = Math.max(peakSpeed, Math.hypot(victim.car.vx, victim.car.vy));
        sawAirborne ||= victim.car.airborne;
      }
      expect(ofKind(events, "bash")).toHaveLength(1);
      expect(ofKind(events, "bashShove")).toEqual([
        { kind: "bashShove", net: attacker.net, victim: victim.net },
      ]);
      expect(attacker.money).toBe(0);
      expect(attacker.wallet).toBe(0);
      expect(victim.fare?.customerId).toBe(fare.customerId);
      expect(victim.streak).toBe(4);
      expect(sawAirborne).toBe(true);
      expect(peakVz).toBeGreaterThanOrEqual(BASH.victimHopVz - 1);
      expect(peakSpeed).toBeGreaterThan(22);
    });

    it("cools down on a whiff when victim physically dodges out of range", () => {
      const { sim, attacker, victim } = vipDuel();
      park(victim, [40, 0], 0);
      park(attacker, [0, 0], 0);
      attacker.car.vx = BASH.minSpeed + 5;
      attacker.car.nitro = 0;

      sim.requestBash(attacker.profile.id);
      const events = sim.step();
      expect(ofKind(events, "bash")).toHaveLength(1);
      expect(ofKind(events, "poach")).toEqual([]);
      expect(sim.selfState(attacker).bashCooldown).toBeGreaterThan(2);

      // Allowed again after 3 s cooldown even at 0 nitro.
      run(sim, BASH.cooldownSeconds + TICK_DT);
      attacker.car.vx = BASH.minSpeed + 5;
      sim.requestBash(attacker.profile.id);
      expect(ofKind(sim.step(), "bash")).toHaveLength(1);
    });

    it("resolves simultaneous Mutual Bash into a Clash where neither driver loses their VIP", () => {
      const { sim } = setup();
      const red = join(sim, "red");
      const blue = join(sim, "blue");
      regularCustomers(sim);
      const redFare = carrying(sim, red);
      Object.assign(redFare, { passenger: "vip", aboardSeconds: 5 });
      const blueFare = carrying(sim, blue);
      Object.assign(blueFare, { passenger: "vip", aboardSeconds: 5 });

      park(red, [-5, 0], 0);
      red.car.vx = 20;
      red.car.nitro = 1;
      park(blue, [5, 0], Math.PI);
      blue.car.vx = -20;
      blue.car.nitro = 1;

      sim.requestBash(red.profile.id);
      sim.requestBash(blue.profile.id);
      const clashes: GameEvent[] = [];
      const poaches: GameEvent[] = [];
      for (let i = 0; i < 10; i++) {
        const events = sim.step();
        clashes.push(...ofKind(events, "bashClash"));
        poaches.push(...ofKind(events, "poach"));
      }

      expect(clashes).toHaveLength(1);
      expect(poaches).toEqual([]);
      expect(red.fare?.customerId).toBe(redFare.customerId);
      expect(blue.fare?.customerId).toBe(blueFare.customerId);
      expect(red.car.vx).toBeLessThan(-5);
      expect(blue.car.vx).toBeGreaterThan(5);
    });
  });
});
