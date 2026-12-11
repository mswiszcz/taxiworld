import {
  DRIFT_BOOST,
  DRIFTER,
  GROUP,
  MENACE,
  SPEED_BONUS,
  TICK_DT,
  TIPS,
  baseFare,
  hasEffect,
  type GameEvent,
  type PassengerKind,
  type Prop,
  type Vec2,
} from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { buildTestCity, buildTestRuntime } from "../test/fixtures.ts";
import {
  deliver,
  join,
  ofKind,
  park,
  run,
  send,
  setup,
  waitingCustomer,
} from "../test/simulation.ts";
import type { Cab } from "./cab.ts";
import type { Leg } from "./customers.ts";
import { fareTimeLimit } from "./fareTime.ts";
import { roundCents } from "./fares.ts";
import { type Simulation } from "./simulation.ts";
import { eventVisible } from "./snapshots.ts";

const runtime = buildTestRuntime();
const { landmarks } = buildTestCity();
const bin: Prop = { kind: "bin", position: [-250, 0], heading: 0 };

function gap([ax, ay]: Vec2, [bx, by]: Vec2): number {
  return Math.hypot(ax - bx, ay - by);
}

function board(sim: Simulation, cab: Cab, passenger: PassengerKind, later: Leg[] = []) {
  const customer = waitingCustomer(sim, cab.net);
  Object.assign(customer, { passenger, later });
  park(cab, [customer.position[0] + 3, customer.position[1]]);
  const events = sim.step();
  return { customer, fare: cab.fare!, events };
}

function regularTimer(position: Vec2, destinationIndex: number): number {
  return fareTimeLimit(runtime.graph, position, runtime.dropoffs[destinationIndex]!);
}

describe("passengers", () => {
  describe("open availability", () => {
    it("lets a T1 rookie with 0 rep see and pick up any passenger kind", () => {
      const { sim } = setup();
      const rookie = join(sim, "rookie");
      expect(rookie.rep).toBe(0);
      const { fare } = board(sim, rookie, "drifter");
      expect(fare.passenger).toBe("drifter");
    });
  });

  describe("when in a hurry", () => {
    it("cuts the timer to 0.7", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const { customer, fare } = board(sim, cab, "impatient");
      const regular = regularTimer(customer.position, customer.destinationIndex);
      expect(fare.timeLimit).toBeCloseTo(regular * 0.7);
    });

    it("pays 2.5 times the base plus tips", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const { fare } = board(sim, cab, "impatient");
      fare.tips = 2.2;
      const [dropoff] = ofKind(deliver(sim, cab), "dropoff");
      expect(dropoff).toMatchObject({
        passenger: "impatient",
        earned: roundCents(baseFare(fare.distance) * 2.5 * (1 + SPEED_BONUS.speedy) + 2.2),
        tips: 2.2,
        bonus: 0,
        speedBonus: SPEED_BONUS.speedy,
      });
    });
  });

  describe("with Wrecking Crew", () => {
    function menace(props: Prop[] = []) {
      const city = buildTestRuntime([], props);
      const { sim } = setup({ city });
      const cab = join(sim, "a");
      const { customer, fare } = board(sim, cab, "menace");
      return { sim, cab, customer, fare };
    }

    it("stretches the timer to 1.1", () => {
      const { customer, fare } = menace();
      const regular = regularTimer(customer.position, customer.destinationIndex);
      expect(fare.timeLimit).toBeCloseTo(regular * 1.1);
    });

    it("keeps combo on traffic hits, pays wreck bonus, refills nitro, and flings cars harder", () => {
      const { sim, cab, fare } = menace();
      cab.tips.pay("drift", sim.now);
      cab.car.nitro = 0.2;
      const trafficCar = sim.traffic.cars[0]!;
      park(cab, [trafficCar.state.x - 1, trafficCar.state.y]);
      cab.car.heading = 0;
      cab.car.vx = 28;
      const events = sim.step();
      const wrecks = ofKind(events, "wreck");
      expect(wrecks).toEqual([
        {
          kind: "wreck",
          net: cab.net,
          amount: MENACE.knockMoney,
          bonus: MENACE.knockMoney,
          combo: 2,
        },
      ]);
      expect(fare.bonus).toBe(MENACE.knockMoney);
      expect(cab.tips.currentCombo(sim.now)).toBe(2);
      expect(cab.car.nitro).toBeCloseTo(0.2 + MENACE.knockNitroRefill, 2);
      expect(Math.hypot(trafficCar.state.vx, trafficCar.state.vy)).toBeGreaterThan(15);

      // Same traffic car stays on 1.0 s cooldown before paying again
      park(cab, [trafficCar.state.x - 1, trafficCar.state.y]);
      cab.car.vx = 28;
      expect(ofKind(sim.step(), "wreck")).toEqual([]);
    });

    it("pays 3x smash tips and adds wreck bonus at drop-off", () => {
      const { sim, cab, fare } = menace([bin]);
      park(cab, [-280, 0]);
      cab.car.vx = 20;
      send(sim, cab.profile.id, { throttle: 1 });
      const events = run(sim, 2);
      const smashTips = ofKind(events, "tip").filter((t) => t.tip === "smash");
      expect(smashTips).toHaveLength(1);
      expect(smashTips[0]!.amount).toBe(roundCents(TIPS.smash.amount * MENACE.smashTipMultiplier));

      fare.bonus = 6;
      const [dropoff] = ofKind(deliver(sim, cab), "dropoff");
      expect(dropoff).toMatchObject({
        passenger: "menace",
        bonus: 6,
        earned: roundCents(baseFare(fare.distance) * (1 + SPEED_BONUS.speedy) + fare.tips + 6),
      });
    });
  });

  describe("with Drift Sensei", () => {
    it("stretches the timer to 1.1 and stacks +20% fare on each drift mini-turbo release", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const { customer, fare } = board(sim, cab, "drifter");
      const regular = regularTimer(customer.position, customer.destinationIndex);
      expect(fare.timeLimit).toBeCloseTo(regular * 1.1);

      park(cab, [-200, -150]);
      cab.car.heading = 0;
      cab.car.vx = 28;
      send(sim, cab.profile.id, { throttle: 1, steer: 0.45, handbrake: true });
      run(sim, 1.0);
      expect(cab.car.driftCharge).toBeGreaterThanOrEqual(DRIFT_BOOST.tier1Seconds);
      // Releases drift and triggers Tier-1 mini-turbo
      send(sim, cab.profile.id, { throttle: 1, steer: 0, handbrake: false });
      const releaseEvents = run(sim, 1.0);
      const stacks = ofKind(releaseEvents, "driftStack");
      expect(stacks).toEqual([
        {
          kind: "driftStack",
          net: cab.net,
          stacks: 1,
          bonus: roundCents(baseFare(fare.distance) * DRIFTER.fareBonusPerRelease),
        },
      ]);

      const [dropoff] = ofKind(deliver(sim, cab), "dropoff");
      expect(dropoff).toMatchObject({
        passenger: "drifter",
        bonus: stacks[0]!.bonus,
      });
    });

    it("applies rear-spark soapy slip to a rival cab within 6 m behind", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const rival = join(sim, "b");
      board(sim, cab, "drifter");

      park(cab, [-200, -150]);
      cab.car.heading = 0;
      cab.car.vx = 28;
      send(sim, cab.profile.id, { throttle: 1, steer: 0.45, handbrake: true });
      run(sim, 1.0);
      expect(cab.car.driftCharge).toBeGreaterThanOrEqual(DRIFT_BOOST.tier1Seconds);
      send(sim, cab.profile.id, { throttle: 1, steer: 0, handbrake: false });
      let sparked = false;
      for (let i = 0; i < 40; i++) {
        park(rival, [
          cab.car.x - Math.cos(cab.car.heading) * 3,
          cab.car.y - Math.sin(cab.car.heading) * 3,
        ]);
        const events = sim.step();
        if (ofKind(events, "driftStack").length > 0) {
          sparked = true;
          break;
        }
      }
      expect(sparked).toBe(true);
      expect(hasEffect(rival.effects, "soapy")).toBe(true);
    });
  });

  describe("with a group", () => {
    function group() {
      const { sim } = setup();
      const cab = join(sim, "a");
      const customer = waitingCustomer(sim, cab.net);
      const next = 1 - customer.destinationIndex;
      const from = runtime.dropoffs[customer.destinationIndex]!;
      const to = runtime.dropoffs[next]!;
      const leg: Leg = {
        destination: landmarks[next]!,
        destinationIndex: next,
        distance: gap(from, to),
      };
      const { fare } = board(sim, cab, "group", [leg]);
      const first = { distance: fare.distance, index: fare.destinationIndex };
      return { sim, cab, fare, leg, first, from, to };
    }

    it("pays leg one and heads on", () => {
      const { sim, cab, fare, leg, first, from, to } = group();
      expect(sim.selfState(cab).fare).toMatchObject({ passenger: "group", stopsLeft: 1 });
      fare.tips = 1.5;
      cab.tips.pay("drift", sim.now);
      const [dropoff] = ofKind(deliver(sim, cab), "dropoff");
      expect(dropoff).toEqual({
        kind: "dropoff",
        net: cab.net,
        rating: "speedy",
        earned: roundCents(baseFare(first.distance) * (1 + SPEED_BONUS.speedy) + 1.5),
        timeBonus: 0,
        passenger: "group",
        tips: 1.5,
        bonus: 0,
        stopsLeft: 1,
        next: leg.destinationIndex,
        landmark: first.index,
        speedBonus: SPEED_BONUS.speedy,
      });
      expect(cab.fare).toBe(fare);
      const limit = fareTimeLimit(runtime.graph, from, to);
      expect(fare).toMatchObject({ destinationIndex: leg.destinationIndex, tips: 0, bonus: 0 });
      expect(fare.timeLimit).toBeCloseTo(limit);
      expect(fare.timeLeft).toBeCloseTo(limit - TICK_DT);
      expect(sim.selfState(cab).fare).toMatchObject({ passenger: "group", stopsLeft: 0 });
      expect(cab.stats).toMatchObject({ fares: 0, speedy: 1 });
      expect(cab.tips.pay("drift", sim.now).combo).toBe(2);
    });

    it("pays the group bonus at the last stop", () => {
      const { sim, cab, leg } = group();
      deliver(sim, cab);
      const [last] = ofKind(deliver(sim, cab), "dropoff");
      const bonus = GROUP.bonusPerStop * 2;
      expect(last).toMatchObject({
        earned: roundCents(baseFare(leg.distance) * (1 + SPEED_BONUS.speedy) + bonus),
        timeBonus: 0,
        bonus,
        stopsLeft: 0,
        next: null,
      });
      expect(cab.fare).toBeNull();
      expect(cab.stats).toMatchObject({ fares: 1, speedy: 2 });
    });

    it("loses the rest when leg two fails", () => {
      const { sim, cab, fare } = group();
      const [first] = ofKind(deliver(sim, cab), "dropoff");
      fare.timeLeft = TICK_DT / 2;
      park(cab, [-200, -150]);
      expect(ofKind(sim.step(), "fareFailed")).toHaveLength(1);
      expect(cab.fare).toBeNull();
      expect(cab.money).toBe(first!.earned);
      expect(cab.stats.fares).toBe(0);
    });
  });

  describe("with a VIP", () => {
    it("pays double", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const { fare, events } = board(sim, cab, "vip");
      expect(ofKind(events, "pickup")).toEqual([
        {
          kind: "pickup",
          net: cab.net,
          customerId: fare.customerId,
          destination: fare.destinationIndex,
          passenger: "vip",
          stops: 1,
        },
      ]);
      const [dropoff] = ofKind(deliver(sim, cab), "dropoff");
      expect(dropoff).toMatchObject({
        passenger: "vip",
        earned: roundCents(baseFare(fare.distance) * 2 * (1 + SPEED_BONUS.speedy)),
      });
    });
  });

  describe("events", () => {
    function pair() {
      const { sim } = setup();
      const a = join(sim, "a");
      const b = join(sim, "b");
      park(a, [0, -300]);
      park(b, [20, -300]);
      return { sim, a, b };
    }

    it.each([
      { kind: "wreck", net: 0, amount: 3, bonus: 3, combo: 1 },
      { kind: "driftStack", net: 0, stacks: 1, bonus: 3 },
    ] as const)("keeps $kind to its own player", (template) => {
      const { sim, a, b } = pair();
      const event = { ...template, net: a.net };
      expect(eventVisible(event, a, sim)).toBe(true);
      expect(eventVisible(event, b, sim)).toBe(false);
    });

    it("still shows a drop-off nearby", () => {
      const { sim, a, b } = pair();
      const event: GameEvent = {
        kind: "dropoff",
        net: a.net,
        rating: "speedy",
        earned: 10,
        timeBonus: 7.5,
        passenger: "regular",
        tips: 0,
        bonus: 0,
        stopsLeft: 0,
        next: null,
        landmark: 0,
      };
      expect(eventVisible(event, b, sim)).toBe(true);
    });
  });
});
