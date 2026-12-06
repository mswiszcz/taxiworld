import {
  NERVOUS,
  POACH,
  PICKUP_RADIUS,
  TICK_DT,
  TIPS,
  VIP,
  baseFare,
  type GameEvent,
} from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { buildTestCity, regularCustomers } from "../test/fixtures.ts";
import { carrying, join, ofKind, park, run, setup } from "../test/simulation.ts";
import type { Cab } from "./cab.ts";
import { tierColor, type Leg } from "./customers.ts";
import type { Simulation } from "./simulation.ts";

function ram(sim: Simulation, attacker: Cab, victim: Cab, speed: number): GameEvent[] {
  park(victim, [0, 0]);
  park(attacker, [-4.3, 0]);
  attacker.car.vx = speed;
  return sim.step();
}

function duel(attackerOverrides = {}) {
  const { sim } = setup();
  const victim = join(sim, "victim");
  const attacker = join(sim, "attacker", attackerOverrides);
  regularCustomers(sim);
  const fare = carrying(sim, victim);
  attacker.fare = null;
  return { sim, attacker, victim, fare };
}

describe("poaching", () => {
  describe("with a hard ram", () => {
    it("steals the passenger", () => {
      const { sim, attacker, victim } = duel();
      const [poach] = ofKind(ram(sim, attacker, victim, 15), "poach");
      expect(poach).toEqual({
        kind: "poach",
        net: attacker.net,
        victim: victim.net,
        customerId: expect.any(Number),
        tip: TIPS.poach.amount,
        bounty: 0,
        cause: "ram",
      });
      expect(victim.fare).toBeNull();
      expect(attacker.stats.poaches).toBe(1);
    });

    it("drops them 4 m from the carrier", () => {
      const { sim, attacker, victim } = duel();
      const [poach] = ofKind(ram(sim, attacker, victim, 15), "poach");
      const customer = sim.customers.all.find((c) => c.id === poach!.customerId)!;
      const gap = Math.hypot(
        customer.position[0] - victim.car.x,
        customer.position[1] - victim.car.y,
      );
      expect(gap).toBeCloseTo(POACH.jumpOutDistance, 0);
    });

    it("keeps destination and fare time", () => {
      const { sim, attacker, victim, fare } = duel();
      const timeLeft = fare.timeLeft;
      const [poach] = ofKind(ram(sim, attacker, victim, 15), "poach");
      const customer = sim.customers.all.find((c) => c.id === poach!.customerId)!;
      expect(customer.destination).toBe(fare.destination);
      expect(customer.carried).toEqual({ timeLimit: fare.timeLimit, timeLeft });
    });

    it("pays the poach tip times the combo", () => {
      const { sim, attacker, victim } = duel();
      attacker.tips.pay("nearMiss", sim.now);
      const [poach] = ofKind(ram(sim, attacker, victim, 15), "poach");
      expect(poach!.tip).toBe(TIPS.poach.amount * 1.25);
      expect(attacker.money).toBe(TIPS.poach.amount * 1.25);
    });

    it("costs the carrier tips and combo", () => {
      const { sim, attacker, victim, fare } = duel();
      fare.tips = 4;
      victim.streak = 4;
      victim.tips.pay("nearMiss", sim.now);
      ram(sim, attacker, victim, 15);
      expect(victim.tips.pay("drift", sim.now).combo).toBe(1);
      expect(victim.streak).toBe(2);
    });
  });

  describe("with a gentle bump", () => {
    it("keeps the passenger aboard", () => {
      const { sim, attacker, victim } = duel();
      expect(ofKind(ram(sim, attacker, victim, POACH.minClosingSpeed - 3), "poach")).toEqual([]);
      expect(victim.fare).not.toBeNull();
    });
  });

  describe("when the attacker drives a double-decker", () => {
    it("poaches at any speed", () => {
      const { sim, attacker, victim } = duel();
      attacker.effects.push({ kind: "doubleDecker", remaining: 3 });
      expect(ofKind(ram(sim, attacker, victim, 3), "poach")).toHaveLength(1);
    });
  });

  describe("when the carrier is protected", () => {
    it("spares a fresh pickup", () => {
      const { sim, attacker, victim, fare } = duel();
      fare.aboardSeconds = POACH.pickupImmunitySeconds - 0.5;
      expect(ofKind(ram(sim, attacker, victim, 15), "poach")).toEqual([]);
    });

    it("spares a shielded carrier", () => {
      const { sim, attacker, victim } = duel();
      victim.effects.push({ kind: "shield", remaining: 3 });
      expect(ofKind(ram(sim, attacker, victim, 15), "poach")).toEqual([]);
    });

    it("spares a recently poached carrier", () => {
      const { sim, attacker, victim } = duel();
      ram(sim, attacker, victim, 15);
      carrying(sim, victim);
      expect(ofKind(ram(sim, attacker, victim, 15), "poach")).toEqual([]);
      run(sim, POACH.victimCooldownSeconds);
      victim.fare = null;
      carrying(sim, victim);
      expect(ofKind(ram(sim, attacker, victim, 15), "poach")).toHaveLength(1);
    });
  });

  describe("after a poach", () => {
    it("reserves the passenger for 1.5 s", () => {
      const { sim, attacker, victim } = duel();
      const rival = join(sim, "rival");
      const [poach] = ofKind(ram(sim, attacker, victim, 15), "poach");
      const customer = sim.customers.all.find((c) => c.id === poach!.customerId)!;
      park(attacker, [300, 300]);
      park(victim, [-300, 300]);
      rival.fare = null;
      park(rival, [customer.position[0], customer.position[1] + PICKUP_RADIUS - 1]);
      expect(ofKind(run(sim, POACH.prioritySeconds - 0.2), "pickup")).toEqual([]);
      expect(ofKind(run(sim, 0.4), "pickup")).toEqual([
        { kind: "pickup", net: rival.net, customerId: customer.id, passenger: "regular", stops: 1 },
      ]);
    });

    it("lets the attacker pick up first", () => {
      const { sim, attacker, victim } = duel();
      const [poach] = ofKind(ram(sim, attacker, victim, 15), "poach");
      const customer = sim.customers.all.find((c) => c.id === poach!.customerId)!;
      park(attacker, [customer.position[0] + 2, customer.position[1]]);
      sim.step();
      expect(attacker.fare?.customerId).toBe(customer.id);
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
      const { sim, attacker, victim } = duel({ bot: true });
      attacker.lastPoachAt = sim.now - POACH.botCooldownSeconds + 5;
      expect(ofKind(ram(sim, attacker, victim, 15), "poach")).toEqual([]);
      attacker.lastPoachAt = sim.now - POACH.botCooldownSeconds;
      expect(ofKind(ram(sim, attacker, victim, 15), "poach")).toHaveLength(1);
    });
  });

  describe("with a VIP aboard", () => {
    function vipDuel(aboardSeconds = 5) {
      const setup = duel();
      Object.assign(setup.fare, { passenger: "vip", aboardSeconds });
      return setup;
    }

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
      ["regular", POACH.pickupImmunitySeconds, 1],
    ] as const)("protects a %s %s s after pickup %i times", (passenger, aboard, poaches) => {
      const { sim, attacker, victim, fare } = duel();
      Object.assign(fare, { passenger, aboardSeconds: aboard });
      expect(ofKind(ram(sim, attacker, victim, 15), "poach")).toHaveLength(poaches);
    });

    it("lets a pigeon strike after the short immunity", () => {
      const { sim, attacker, victim } = vipDuel(VIP.pickupImmunitySeconds + 0.5);
      sim.pigeonStrike(attacker, victim);
      expect(victim.fare).toBeNull();
    });

    it("still respects a shield", () => {
      const { sim, attacker, victim } = vipDuel();
      victim.effects.push({ kind: "shield", remaining: 3 });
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

  describe("when the passenger jumps out", () => {
    function jumpOut(passenger: "nervous" | "impatient" | "group", later: Leg[] = []) {
      const setup = duel();
      Object.assign(setup.fare, { passenger, later, bonus: 0.5 });
      const [poach] = ofKind(ram(setup.sim, setup.attacker, setup.victim, 15), "poach");
      const customer = setup.sim.customers.all.find((c) => c.id === poach!.customerId)!;
      park(setup.attacker, [customer.position[0] + 2, customer.position[1]]);
      setup.sim.step();
      return { ...setup, customer };
    }

    it("keeps a group's unpaid legs", () => {
      const leg: Leg = {
        destination: buildTestCity().landmarks[1]!,
        destinationIndex: 1,
        distance: 600,
      };
      const { customer, fare, attacker } = jumpOut("group", [leg]);
      expect(customer).toMatchObject({
        passenger: "group",
        later: [leg],
        color: tierColor(fare.distance + 600),
      });
      expect(attacker.fare).toMatchObject({ passenger: "group", stops: 2, later: [leg] });
    });

    it("calms a nervous rider afresh", () => {
      const { attacker, fare } = jumpOut("nervous");
      expect(attacker.fare).toMatchObject({
        passenger: "nervous",
        bonus: Math.round(baseFare(fare.distance) * NERVOUS.calmShare * 100) / 100,
      });
    });

    it("keeps a rushed rider's clock", () => {
      const { attacker, fare } = jumpOut("impatient");
      expect(attacker.fare).toMatchObject({
        passenger: "impatient",
        timeLimit: fare.timeLimit,
      });
      expect(attacker.fare!.timeLeft).toBeCloseTo(fare.timeLeft - TICK_DT);
    });
  });

  describe("when the attacker carries a thrill-seeker", () => {
    it("pays the plain poach tip", () => {
      const { sim, attacker, victim } = duel();
      attacker.fare = { ...victim.fare!, passenger: "thrill" };
      const [poach] = ofKind(ram(sim, attacker, victim, 15), "poach");
      expect(poach!.tip).toBe(TIPS.poach.amount);
      expect(attacker.stats.tipMoney).toBe(TIPS.poach.amount);
    });
  });
});
