import {
  GROUP,
  NERVOUS,
  TICK_DT,
  TIME_BONUS,
  TIPS,
  TOURIST,
  baseFare,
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
import { createCityRuntime, type Simulation } from "./simulation.ts";
import { eventVisible } from "./snapshots.ts";

const runtime = buildTestRuntime();
const { landmarks } = buildTestCity();
const ramp: Prop = {
  kind: "ramp",
  position: [-250, 200],
  heading: 0,
  length: 10,
  width: 7,
  height: 2.4,
};
const bin: Prop = { kind: "bin", position: [-250, 0], heading: 0 };
const PARTY = { roundSeconds: 30, hardCapSeconds: 60, countdownSeconds: 1, sharedClock: false };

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

function passBy(sim: Simulation, cab: Cab): GameEvent[] {
  park(join(sim, "b"), [0, 6]);
  park(cab, [-40, 0]);
  cab.car.vx = 25;
  send(sim, cab.profile.id, { throttle: 1 });
  return run(sim, 2.5);
}

function otherLandmark(cab: Cab): number {
  return 1 - cab.fare!.destinationIndex;
}

describe("passengers", () => {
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
        earned: roundCents(baseFare(fare.distance) * 2.5 + 2.2),
        tips: 2.2,
        bonus: 0,
      });
    });
  });

  describe("with a thrill-seeker", () => {
    it("doubles a tip everywhere", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const { fare } = board(sim, cab, "thrill");
      const [tip] = ofKind(passBy(sim, cab), "tip");
      const doubled = TIPS.nearMiss.amount * 2;
      expect(tip).toMatchObject({ tip: "nearMiss", amount: doubled });
      expect(fare.tips).toBe(doubled);
      expect(cab.stats.tipMoney).toBe(doubled);
      const [dropoff] = ofKind(deliver(sim, cab), "dropoff");
      expect(dropoff!.earned).toBe(roundCents(baseFare(fare.distance) + doubled));
    });
  });

  describe("with a nervous passenger", () => {
    function nervous(props: Prop[] = [], city = buildTestRuntime([], props)) {
      const { sim } = setup({ city });
      const cab = join(sim, "a");
      const { fare } = board(sim, cab, "nervous");
      park(cab, [-200, -150]);
      sim.step();
      return { sim, cab, fare, full: roundCents(baseFare(fare.distance)) };
    }

    const quarter = (fare: { distance: number }) =>
      roundCents(baseFare(fare.distance) * NERVOUS.scareShare);

    it("stretches the timer to 1.2", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const { customer, fare } = board(sim, cab, "nervous");
      const regular = regularTimer(customer.position, customer.destinationIndex);
      expect(fare.timeLimit).toBeCloseTo(regular * 1.2);
    });

    it("starts the calm bonus at the base fare", () => {
      const { sim, cab, fare, full } = nervous();
      expect(fare.bonus).toBe(full);
      expect(sim.selfState(cab).fare).toMatchObject({ passenger: "nervous", bonus: full });
    });

    it("pays no stunt tip", () => {
      const { sim, cab } = nervous();
      const quiet = setup();
      const empty = join(quiet.sim, "a");
      board(quiet.sim, empty, "regular");
      empty.fare = null;
      park(empty, [-200, -150]);
      quiet.sim.step();
      expect(ofKind(passBy(sim, cab), "tip")).toEqual([]);
      passBy(quiet.sim, empty);
      expect(cab.car.nitro).toBe(empty.car.nitro);
      expect(cab.stats.tips).toBe(0);
      expect(cab.tips.pay("drift", sim.now).combo).toBe(1);
    });

    it("pays no smash tip", () => {
      const { sim, cab } = nervous([bin]);
      park(cab, [-280, 0]);
      cab.car.vx = 20;
      send(sim, cab.profile.id, { throttle: 1 });
      const events = run(sim, 2);
      expect(ofKind(events, "propBroken")).toHaveLength(1);
      expect(ofKind(events, "tip")).toEqual([]);
      expect(cab.tips.pay("drift", sim.now).combo).toBe(1);
    });

    describe("when scared", () => {
      function walled() {
        const city = buildTestCity();
        city.buildings = [
          {
            height: 20,
            base: 0,
            footprint: [
              [20, -120],
              [60, -120],
              [60, -80],
              [20, -80],
            ],
          },
        ];
        return { ...createCityRuntime("london", city), hotspots: [] };
      }

      function partyNervous() {
        const { sim } = setup({ city: walled(), party: PARTY });
        const cab = join(sim, "a");
        join(sim, "b");
        sim.startRound(["a", "b"]);
        run(sim, PARTY.countdownSeconds + 0.5);
        const { fare } = board(sim, cab, "nervous");
        return { sim, cab, fare, full: roundCents(baseFare(fare.distance)) };
      }

      const sources: [string, () => { sim: Simulation; cab: Cab; events: () => GameEvent[] }][] = [
        [
          "traffic",
          () => {
            const setup = nervous();
            return {
              ...setup,
              events: () => {
                const { state } = setup.sim.traffic.cars[0]!;
                park(setup.cab, [state.x, state.y]);
                return setup.sim.step();
              },
            };
          },
        ],
        [
          "a wall",
          () => {
            const setup = nervous([], walled());
            return {
              ...setup,
              events: () => {
                park(setup.cab, [10, -100]);
                setup.cab.car.vx = 20;
                return run(setup.sim, 1);
              },
            };
          },
        ],
        [
          "a splash",
          () => {
            const setup = nervous();
            return {
              ...setup,
              events: () => {
                park(setup.cab, [150, 150]);
                return setup.sim.step();
              },
            };
          },
        ],
        [
          "a long landing",
          () => {
            const setup = nervous([ramp]);
            return {
              ...setup,
              events: () => {
                park(setup.cab, [-300, 200]);
                setup.cab.car.vx = 30;
                send(setup.sim, setup.cab.profile.id, { throttle: 1 });
                return run(setup.sim, 3);
              },
            };
          },
        ],
      ];

      it.each(sources)("loses a quarter to %s", (_, scene) => {
        const { cab, events } = scene();
        const full = cab.fare!.bonus;
        const scares = ofKind(events(), "scare");
        const left = roundCents(full - quarter(cab.fare!));
        expect(scares).toEqual([{ kind: "scare", net: cab.net, bonus: left }]);
        expect(cab.fare!.bonus).toBe(left);
      });

      it("does not scare when another cab bumps you", () => {
        const { sim, cab, fare, full } = nervous();
        park(join(sim, "b"), [cab.car.x + 3, cab.car.y]);
        const events = sim.step();
        expect(ofKind(events, "scare")).toEqual([]);
        expect(fare.bonus).toBe(full);
      });

      it("does not replay a wall hit after the cab is benched", () => {
        const { sim, cab, fare, full } = partyNervous();
        park(cab, [10, -100]);
        cab.car.vx = 20;
        send(sim, cab.profile.id, { throttle: 1 });
        expect(ofKind(run(sim, 1), "scare")).toHaveLength(1);
        const calm = fare.bonus;
        cab.timeLeft = 0.001;
        const benching = sim.step();
        expect(ofKind(benching, "shiftOver")).toHaveLength(1);
        expect(ofKind(run(sim, 5), "scare")).toEqual([]);
        expect(fare.bonus).toBe(calm);
        expect(calm).toBeLessThan(full);
      });

      it("counts two scares within 1.5 s once", () => {
        const { sim, cab, full, fare } = nervous();
        const splash = () => {
          park(cab, [150, 150]);
          return sim.step();
        };
        const events = [...splash(), ...run(sim, 0.5), ...splash()];
        expect(ofKind(events, "scare")).toHaveLength(1);
        run(sim, NERVOUS.scareCooldownSeconds);
        expect(ofKind(splash(), "scare")).toHaveLength(1);
        expect(fare.bonus).toBe(roundCents(roundCents(full - quarter(fare)) - quarter(fare)));
      });

      it("floors the bonus at 0 and goes quiet", () => {
        const { sim, cab, fare } = nervous();
        fare.bonus = 0.01;
        park(cab, [150, 150]);
        expect(ofKind(sim.step(), "scare")).toEqual([{ kind: "scare", net: cab.net, bonus: 0 }]);
        run(sim, NERVOUS.scareCooldownSeconds);
        park(cab, [150, 150]);
        expect(ofKind(sim.step(), "scare")).toEqual([]);
      });
    });

    it("pays double for a clean ride", () => {
      const { sim, cab, fare, full } = nervous();
      const [dropoff] = ofKind(deliver(sim, cab), "dropoff");
      expect(dropoff).toMatchObject({
        passenger: "nervous",
        earned: roundCents(baseFare(fare.distance) + full),
        bonus: full,
      });
    });
  });

  describe("with a tourist", () => {
    function tourist() {
      const { sim } = setup();
      const cab = join(sim, "a");
      const { fare, customer } = board(sim, cab, "tourist");
      return { sim, cab, fare, customer };
    }

    function visit(sim: Simulation, cab: Cab, landmark: number, vx = 0): GameEvent[] {
      const [x, y] = landmarks[landmark]!.position;
      park(cab, [x + TOURIST.sightRadius - 5, y]);
      cab.car.vx = vx;
      return sim.step();
    }

    it("stretches the timer to 1.6", () => {
      const { customer, fare } = tourist();
      const regular = regularTimer(customer.position, customer.destinationIndex);
      expect(fare.timeLimit).toBeCloseTo(regular * 1.6);
    });

    it("pays a landmark passed once", () => {
      const { sim, cab, fare } = tourist();
      const other = otherLandmark(cab);
      expect(ofKind(visit(sim, cab, other), "sight")).toEqual([
        { kind: "sight", net: cab.net, landmark: other, amount: TOURIST.sightTip, bonus: 4 },
      ]);
      expect(ofKind(visit(sim, cab, other), "sight")).toEqual([]);
      expect(fare.bonus).toBe(TOURIST.sightTip);
    });

    it("never pays the destination", () => {
      const { sim, cab } = tourist();
      expect(ofKind(visit(sim, cab, cab.fare!.destinationIndex, 10), "sight")).toEqual([]);
    });

    it("skips a landmark in view at pickup", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const customer = waitingCustomer(sim, cab.net);
      const other = 1 - customer.destinationIndex;
      const [x, y] = landmarks[other]!.position;
      customer.position = [x + 20, y];
      const { events } = board(sim, cab, "tourist");
      expect(cab.fare!.seen.has(other)).toBe(true);
      expect([...events, ...visit(sim, cab, other)].filter((e) => e.kind === "sight")).toEqual([]);
    });

    it("pays sightseeing at the drop-off", () => {
      const { sim, cab, fare } = tourist();
      visit(sim, cab, otherLandmark(cab));
      const [dropoff] = ofKind(deliver(sim, cab), "dropoff");
      expect(dropoff).toMatchObject({
        earned: roundCents(baseFare(fare.distance) + TOURIST.sightTip),
        bonus: TOURIST.sightTip,
      });
    });

    it("loses sightseeing on a failed fare", () => {
      const { sim, cab, fare } = tourist();
      visit(sim, cab, otherLandmark(cab));
      fare.timeLeft = TICK_DT / 2;
      park(cab, [-200, -150]);
      expect(ofKind(sim.step(), "fareFailed")).toHaveLength(1);
      expect(cab.money).toBe(0);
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
        earned: roundCents(baseFare(first.distance) + 1.5),
        timeBonus: TIME_BONUS.speedy * GROUP.timeBonusFactor,
        overtimeCut: 0,
        passenger: "group",
        tips: 1.5,
        bonus: 0,
        stopsLeft: 1,
        next: leg.destinationIndex,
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
        earned: roundCents(baseFare(leg.distance) + bonus),
        timeBonus: TIME_BONUS.speedy * GROUP.timeBonusFactor,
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
        { kind: "pickup", net: cab.net, customerId: fare.customerId, passenger: "vip", stops: 1 },
      ]);
      const [dropoff] = ofKind(deliver(sim, cab), "dropoff");
      expect(dropoff).toMatchObject({
        passenger: "vip",
        earned: roundCents(baseFare(fare.distance) * 2),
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
      { kind: "scare", net: 0, bonus: 1 },
      { kind: "sight", net: 0, landmark: 0, amount: 4, bonus: 4 },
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
        overtimeCut: 0,
        passenger: "regular",
        tips: 0,
        bonus: 0,
        stopsLeft: 0,
        next: null,
      };
      expect(eventVisible(event, b, sim)).toBe(true);
    });
  });
});
