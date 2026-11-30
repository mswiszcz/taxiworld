import {
  CUSTOMERS,
  CUSTOMER_TIERS,
  DROPOFF_RADIUS,
  FARE_BASE,
  FARE_PER_METER,
  FIRST_SHIFT_SECONDS,
  NEXT_SHIFT_SECONDS,
  SPLASH_PENALTY_SECONDS,
  TICK_DT,
  TIME_BONUS,
  TIPS,
  type CarId,
  type GameEvent,
} from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { buildTestCity, seededRandom } from "../test/fixtures.ts";
import {
  join,
  ofKind,
  park,
  pickUp,
  run,
  send,
  setup,
  waitingCustomer,
} from "../test/simulation.ts";
import type { Cab } from "./cab.ts";
import type { Customer } from "./customers.ts";
import { distanceToPolyline } from "./roadNetwork.ts";
import { GUIDED_CUSTOMER_SECONDS, Simulation, fareTimeLimit, rateFare } from "./simulation.ts";

function deliver(sim: Simulation, cab: Cab): GameEvent[] {
  park(cab, cab.fare!.destination.position);
  return sim.step();
}

describe("Simulation", () => {
  describe("when a player joins", () => {
    it("starts on shift with the long clock", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      expect(sim.selfState(cab)).toMatchObject({ onShift: true, timeLeft: FIRST_SHIFT_SECONDS });
    });

    it("spawns at a spawn point", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      expect(buildTestCity().spawnPoints).toContainEqual([cab.car.x, cab.car.y]);
    });

    it("faces along the nearest road", () => {
      const { sim } = setup();
      expect(join(sim, "a").car.heading).toBe(0);
    });

    it("puts a customer within 150 m", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const nearest = Math.min(
        ...sim.customers.all.map((c) =>
          Math.hypot(c.position[0] - cab.car.x, c.position[1] - cab.car.y),
        ),
      );
      expect(nearest).toBeLessThanOrEqual(CUSTOMERS.firstCustomerRadius);
    });

    it("starts with no fare in reach", () => {
      for (let seed = 1; seed <= 40; seed++) {
        const { sim } = setup({ random: seededRandom(seed) });
        join(sim, "a");
        expect(ofKind(sim.step(), "pickup"), `seed ${seed}`).toEqual([]);
      }
    });

    it("announces the roster entry", () => {
      const { sim } = setup();
      const cab = join(sim, "a", { car: "hatch" });
      expect(ofKind(sim.step(), "joined")).toEqual([
        {
          kind: "joined",
          net: cab.net,
          player: {
            net: cab.net,
            name: "A",
            car: "hatch",
            driver: "ruby",
            bot: false,
            cosmetics: {},
          },
        },
      ]);
    });
  });

  describe("with inputs", () => {
    it("ignores out-of-order inputs", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      send(sim, "a", { throttle: 1 });
      const latest = cab.lastInputSeq;
      sim.applyInput("a", { ...cab.input, t: "input", seq: latest - 1, throttle: 0 });
      sim.step();
      expect(sim.selfState(cab).lastInputSeq).toBe(latest);
      expect(Math.hypot(cab.car.vx, cab.car.vy)).toBeGreaterThan(0);
    });

    it("applies a hop only once per input", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      send(sim, "a", { hop: true });
      sim.step();
      expect(cab.car.z).toBeGreaterThan(0);
      run(sim, 1);
      expect(cab.car.z).toBe(0);
      run(sim, 1);
      expect(cab.car.z).toBe(0);
    });
  });

  describe("customers", () => {
    it("sends customers at least 150 m away", () => {
      const { sim } = setup();
      const landmarks = buildTestCity().landmarks;
      for (const customer of sim.customers.all) {
        const [x, y] = landmarks[customer.destinationIndex]!.position;
        const distance = Math.hypot(x - customer.position[0], y - customer.position[1]);
        expect(distance).toBeGreaterThanOrEqual(CUSTOMERS.minFareDistance);
        const tier = CUSTOMER_TIERS.find((t) => distance <= t.maxDistance)!;
        expect(customer.color).toBe(tier.color);
      }
    });
  });

  describe("when picking up", () => {
    it("picks up when stopped nearby", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const customer = waitingCustomer(sim);
      park(cab, [customer.position[0] + 3, customer.position[1]]);
      expect(ofKind(sim.step(), "pickup")).toEqual([
        { kind: "pickup", net: cab.net, customerId: customer.id },
      ]);
      expect(sim.customers.all).not.toContain(customer);
      expect(sim.selfState(cab).fare).toMatchObject({ customerId: customer.id, tips: 0 });
    });

    it("ignores customers while moving", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const customer = waitingCustomer(sim);
      park(cab, [customer.position[0] - 2, customer.position[1]]);
      cab.car.vx = 5;
      expect(ofKind(sim.step(), "pickup")).toEqual([]);
    });

    it("ignores customers out of radius", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const customer = waitingCustomer(sim);
      park(cab, [customer.position[0], customer.position[1] + 12]);
      expect(ofKind(sim.step(), "pickup")).toEqual([]);
    });

    it("ignores customers after the shift", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      cab.onShift = false;
      park(cab, waitingCustomer(sim).position);
      expect(ofKind(sim.step(), "pickup")).toEqual([]);
    });

    it("gives a tie to the slower car", () => {
      const { sim } = setup();
      const a = join(sim, "a");
      const b = join(sim, "b", { car: "hatch" });
      const customer = waitingCustomer(sim);
      park(a, [customer.position[0], customer.position[1] + 4.5]);
      park(b, [customer.position[0], customer.position[1] - 4.5]);
      a.car.vx = 2;
      const pickups = ofKind(sim.step(), "pickup");
      expect(pickups).toEqual([{ kind: "pickup", net: b.net, customerId: customer.id }]);
    });

    it("sets the fare timer from distance", () => {
      const { sim } = setup();
      const fare = pickUp(sim, join(sim, "a"));
      expect(fare.timeLimit).toBeCloseTo(fare.distance / 8 + 12);
    });
  });

  describe("when dropping off", () => {
    it("pays and rates a speedy fare", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const fare = pickUp(sim, cab);
      const timeBefore = cab.timeLeft;
      park(cab, [fare.destination.position[0] + DROPOFF_RADIUS - 1, fare.destination.position[1]]);
      const [dropoff] = ofKind(sim.step(), "dropoff");
      const earned = Math.round((FARE_BASE + fare.distance * FARE_PER_METER) * 100) / 100;
      expect(dropoff).toEqual({
        kind: "dropoff",
        net: cab.net,
        rating: "speedy",
        earned,
        timeBonus: TIME_BONUS.speedy,
      });
      expect(cab.timeLeft).toBeCloseTo(timeBefore + TIME_BONUS.speedy - TICK_DT);
      expect(sim.selfState(cab)).toMatchObject({ money: earned, fares: 1, fare: null });
    });

    it("rates a late fare as slow", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const fare = pickUp(sim, cab);
      fare.timeLeft = fare.timeLimit * 0.05;
      const [dropoff] = ofKind(deliver(sim, cab), "dropoff");
      expect(dropoff).toMatchObject({ rating: "slow", timeBonus: 0 });
    });

    it("does not drop off away from the destination", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const fare = pickUp(sim, cab);
      park(cab, [fare.destination.position[0] + DROPOFF_RADIUS + 2, fare.destination.position[1]]);
      expect(ofKind(sim.step(), "dropoff")).toEqual([]);
    });
  });

  describe("with a guided customer", () => {
    function guided(sim: Simulation, cab: Cab): Customer | undefined {
      return sim.customers.all.find((c) => c.reservedFor === cab.net);
    }

    it("reserves it for the new cab", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const customer = guided(sim, cab)!;
      const [x, y] = customer.position;
      expect(Math.hypot(x - cab.car.x, y - cab.car.y)).toBeLessThanOrEqual(150);
    });

    it("keeps it from others for 30 s", () => {
      const { sim } = setup();
      const customer = guided(sim, join(sim, "a"))!;
      const other = join(sim, "b");
      park(other, [customer.position[0] + 3, customer.position[1]]);
      expect(ofKind(run(sim, GUIDED_CUSTOMER_SECONDS - 1), "pickup")).toEqual([]);
      expect(ofKind(run(sim, 2), "pickup")).toEqual([
        { kind: "pickup", net: other.net, customerId: customer.id },
      ]);
    });

    it("gives bots none", () => {
      const { sim } = setup();
      expect(guided(sim, join(sim, "bot", { bot: true }))).toBeUndefined();
    });
  });

  describe("when dropping off far from customers", () => {
    function dropAtKiosk(bot: boolean) {
      const { sim } = setup();
      const cab = join(sim, "a", { bot });
      const fare = pickUp(sim, cab);
      const kiosk = buildTestCity().landmarks.findIndex((landmark) => landmark.id === "kiosk");
      Object.assign(fare, {
        destination: buildTestCity().landmarks[kiosk]!,
        destinationIndex: kiosk,
      });
      sim.customers.trim(0, [], 0, 0);
      for (let i = 0; i < 20; i++) {
        sim.customers.release({
          destination: fare.destination,
          destinationIndex: kiosk,
          distance: 400,
          carried: { timeLimit: 40, timeLeft: 40 },
          position: [-390, -300],
          reservedFor: 999,
          reservedUntil: 0,
        });
      }
      deliver(sim, cab);
      const gap = (c: Customer) => Math.hypot(c.position[0] - cab.car.x, c.position[1] - cab.car.y);
      const nearest = [...sim.customers.all].sort((a, b) => gap(a) - gap(b))[0]!;
      return { cab, nearest, distance: gap(nearest) };
    }

    it("puts a customer near a human cab", () => {
      expect(dropAtKiosk(false).distance).toBeLessThanOrEqual(CUSTOMERS.firstCustomerRadius);
    });

    it("reserves it for that cab", () => {
      const { cab, nearest } = dropAtKiosk(false);
      expect(nearest.reservedFor).toBe(cab.net);
    });

    it("leaves bots to search", () => {
      expect(dropAtKiosk(true).distance).toBeGreaterThan(CUSTOMERS.firstCustomerRadius);
    });
  });

  describe("when the fare timer expires", () => {
    it("fails the fare and loses the customer", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const fare = pickUp(sim, cab);
      fare.timeLeft = TICK_DT / 2;
      expect(ofKind(sim.step(), "fareFailed")).toEqual([{ kind: "fareFailed", net: cab.net }]);
      expect(cab.fare).toBeNull();
      expect(sim.customers.all.map((c) => c.id)).not.toContain(fare.customerId);
    });
  });

  describe("streak tiers", () => {
    it("climbs to chrome after two good fares", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      for (let i = 0; i < 2; i++) {
        pickUp(sim, cab);
        deliver(sim, cab);
      }
      expect(sim.selfState(cab)).toMatchObject({ streak: 2, tier: "chrome" });
      expect(sim.carView(cab).tier).toBe("chrome");
    });

    it("drops a tier on a failed fare", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      cab.streak = 5;
      pickUp(sim, cab).timeLeft = TICK_DT / 2;
      sim.step();
      expect(sim.selfState(cab)).toMatchObject({ streak: 2, tier: "chrome" });
    });

    it("drops a tier on a slow fare", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      cab.streak = 7;
      const fare = pickUp(sim, cab);
      fare.timeLeft = fare.timeLimit * 0.1;
      deliver(sim, cab);
      expect(sim.selfState(cab).tier).toBe("gold");
    });
  });

  describe("tips", () => {
    function passBy(sim: Simulation, cab: Cab, y: number): GameEvent[] {
      park(cab, [-40, y]);
      cab.car.vx = 25;
      send(sim, cab.profile.id, { throttle: 1 });
      return run(sim, 2.5);
    }

    function carrier(sim: Simulation, car: CarId = "cabbie"): Cab {
      const cab = join(sim, "a", { car });
      pickUp(sim, cab);
      return cab;
    }

    it("tips a fast pass near another car", () => {
      const { sim } = setup();
      const cab = carrier(sim);
      park(join(sim, "b"), [0, 6]);
      expect(ofKind(passBy(sim, cab, 0), "tip")).toEqual([
        { kind: "tip", net: cab.net, tip: "nearMiss", amount: TIPS.nearMiss.amount, combo: 1 },
      ]);
      expect(cab.fare!.tips).toBe(TIPS.nearMiss.amount);
    });

    it("pays nothing for a crash", () => {
      const { sim } = setup();
      const cab = carrier(sim);
      park(join(sim, "b"), [0, 2]);
      expect(ofKind(passBy(sim, cab, 0), "tip")).toEqual([]);
    });

    it("pays no tips without a fare", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      park(join(sim, "b"), [0, 6]);
      expect(ofKind(passBy(sim, cab, 0), "tip")).toEqual([]);
    });

    it("tips a held drift when it ends", () => {
      const { sim } = setup();
      const cab = carrier(sim);
      park(cab, [0, 0]);
      send(sim, "a", { throttle: 1 });
      run(sim, 2.5);
      send(sim, "a", { throttle: 1, steer: 1, handbrake: true });
      expect(ofKind(run(sim, 2), "tip").map((tip) => tip.tip)).toEqual(["drift"]);
    });

    it("tips a hop over another car", () => {
      const { sim } = setup();
      const cab = carrier(sim, "hatch");
      park(join(sim, "b", { car: "hatch" }), [0, 0]);
      park(cab, [-11, 0]);
      cab.car.vx = 30;
      send(sim, "a", { hop: true });
      expect(ofKind(run(sim, 1), "tip").map((tip) => tip.tip)).toEqual(["hop"]);
    });

    it("pays no hop on open ground", () => {
      const { sim } = setup();
      carrier(sim);
      send(sim, "a", { hop: true });
      expect(ofKind(run(sim, 1.5), "tip")).toEqual([]);
    });

    describe("with consecutive tips", () => {
      function twoPasses(between: (sim: Simulation, cab: Cab) => void) {
        const { sim } = setup();
        const cab = carrier(sim);
        park(join(sim, "b"), [0, 6]);
        park(join(sim, "c"), [0, 56]);
        passBy(sim, cab, 0);
        between(sim, cab);
        return ofKind(passBy(sim, cab, 50), "tip");
      }

      it("raises the combo multiplier", () => {
        const [second] = twoPasses(() => undefined);
        expect(second).toMatchObject({ combo: 2, amount: TIPS.nearMiss.amount * 1.25 });
      });

      it("resets after hitting traffic", () => {
        const [second] = twoPasses((sim, cab) => {
          const { state } = sim.traffic.cars[0]!;
          park(cab, [state.x, state.y]);
          sim.step();
        });
        expect(second).toMatchObject({ combo: 1 });
      });

      it("resets after a splash", () => {
        const [second] = twoPasses((sim, cab) => {
          park(cab, [150, 150]);
          sim.step();
        });
        expect(second).toMatchObject({ combo: 1 });
      });
    });

    it("adds tips to the dropoff payment", () => {
      const { sim } = setup();
      const cab = carrier(sim);
      park(join(sim, "b"), [0, 6]);
      passBy(sim, cab, 0);
      const fare = cab.fare!;
      const [dropoff] = ofKind(deliver(sim, cab), "dropoff");
      const base = FARE_BASE + fare.distance * FARE_PER_METER;
      expect(dropoff!.earned).toBeCloseTo(base + TIPS.nearMiss.amount, 2);
    });
  });

  describe("when a car lands in water", () => {
    it("respawns at the nearest spawn point", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      park(cab, [150, 150]);
      expect(ofKind(sim.step(), "splash")).toEqual([{ kind: "splash", net: cab.net }]);
      expect([cab.car.x, cab.car.y]).toEqual([150, -300]);
      expect(cab.timeLeft).toBeCloseTo(FIRST_SHIFT_SECONDS - SPLASH_PENALTY_SECONDS - TICK_DT);
    });
  });

  describe("when the shift clock runs out", () => {
    function earnAndFinish(sim: Simulation, cab: Cab): GameEvent[] {
      pickUp(sim, cab);
      deliver(sim, cab);
      return run(sim, FIRST_SHIFT_SECONDS + TIME_BONUS.speedy);
    }

    it("reports the run with a licence grade", () => {
      const { sim } = setup();
      const cab = join(sim, "a", { car: "roadster" });
      join(sim, "b").timeLeft = 999;
      const events = earnAndFinish(sim, cab);
      expect(ofKind(events, "shiftOver")).toContainEqual({
        kind: "shiftOver",
        net: cab.net,
        money: cab.money,
        fares: 1,
        poaches: 0,
        rank: 1,
        ranked: 2,
        grade: "E",
        payout: expect.any(Number),
        walletEarned: 0,
      });
      expect(sim.selfState(cab)).toMatchObject({ onShift: false, fare: null });
    });

    it("records an account's shift", () => {
      const { sim, recorded } = setup();
      const cab = join(sim, "a", { car: "roadster" });
      earnAndFinish(sim, cab);
      expect(recorded).toEqual([
        expect.objectContaining({
          ownerId: "a",
          city: "london",
          car: "roadster",
          driver: "ruby",
          money: cab.money,
          fares: 1,
          poaches: 0,
          grade: "E",
        }),
      ]);
      expect(
        Math.abs(recorded[0]!.durationSeconds - (FIRST_SHIFT_SECONDS + TIME_BONUS.speedy)),
      ).toBeLessThanOrEqual(1);
    });
  });

  describe("when starting the next shift", () => {
    it("uses the short clock at a fresh spawn", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      run(sim, FIRST_SHIFT_SECONDS);
      park(cab, [999, 999]);
      sim.startShift("a");
      expect(cab).toMatchObject({ onShift: true, timeLeft: NEXT_SHIFT_SECONDS, money: 0 });
      expect(buildTestCity().spawnPoints).toContainEqual([cab.car.x, cab.car.y]);
    });

    it("is ignored while on shift", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      sim.startShift("a");
      expect(cab.timeLeft).toBe(FIRST_SHIFT_SECONDS);
    });
  });

  describe("traffic", () => {
    it("stays on traffic roads while driving", () => {
      const { sim } = setup();
      const lanes = buildTestCity().roads.filter((r) => r.kind === "major" || r.kind === "minor");
      const start = sim.traffic.snapshot();
      for (let i = 0; i < 100; i++) {
        run(sim, 1);
        for (const car of sim.traffic.snapshot()) {
          const offRoad = Math.min(
            ...lanes.map((road) => distanceToPolyline(car.x, car.y, road.points) - road.width / 2),
          );
          expect(offRoad).toBeLessThanOrEqual(0);
        }
      }
      const moved = sim.traffic
        .snapshot()
        .filter((car, i) => car.x !== start[i]!.x || car.y !== start[i]!.y);
      expect(moved).toHaveLength(start.length);
    });
  });
});

describe("rateFare", () => {
  it("is speedy above 50% time left", () => {
    expect(rateFare(5.1, 10)).toBe("speedy");
  });

  it("is normal above 20% time left", () => {
    expect(rateFare(5, 10)).toBe("normal");
    expect(rateFare(2.1, 10)).toBe("normal");
  });

  it("is slow at 20% time left or less", () => {
    expect(rateFare(2, 10)).toBe("slow");
  });
});

describe("fareTimeLimit", () => {
  it("allows 8 m/s plus 12 s", () => {
    expect(fareTimeLimit(120)).toBe(27);
  });
});
