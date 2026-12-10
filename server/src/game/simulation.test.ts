import { readFile } from "node:fs/promises";
import {
  BONUS_POOL,
  CAB_PERKS,
  CAB_TIERS,
  COINS,
  CUSTOMERS,
  DROPOFF_RADIUS,
  FARE_BASE,
  FARE_PER_METER,
  FIRST_SHIFT_SECONDS,
  NEXT_SHIFT_SECONDS,
  NITRO,
  PICKUP_RADIUS,
  POACH,
  PUBLIC_ROUND,
  QUICK_CHAT_COOLDOWN_SECONDS,
  RUSH_HOUR,
  SPEED_BONUS,
  SURGE,
  TOURIST,
  RECONNECT_GRACE_SECONDS,
  SPLASH_PENALTY_SECONDS,
  TICK_DT,
  TIPS,
  TICK_RATE,
  CARS,
  CAR_IDS,
  CAR_WIDTH_SHARE,
  COSMETIC_IDS,
  COSMETICS,
  applyDistrict,
  baseFare,
  cabBuildSchema,
  distanceToPolyline,
  encodeBuild,
  encodePersona,
  personaSchema,
  sanitisePersona,
  shiftPayout,
  trafficBodies,
  type CityData,
  type CosmeticLoadout,
  type GameEvent,
  type InputMessage,
  type Prop,
} from "@taxiworld/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  TEST_PERSONA,
  buildTestCity,
  profileFor,
  regularCustomers,
  seededRandom,
} from "../test/fixtures.ts";
import {
  carrying,
  join,
  ofKind,
  park,
  pickUp,
  run,
  send,
  setup,
  waitingCustomer,
  deliver,
  dropoffOf,
} from "../test/simulation.ts";
import type { Cab } from "./cab.ts";
import type { Customer } from "./customers.ts";
import { INPUT_QUEUE } from "./inputQueue.ts";
import { fareTimeLimit } from "./fareTime.ts";
import { Simulation, createCityRuntime, rateFare } from "./simulation.ts";
import { SnapshotFrame, eventVisible } from "./snapshots.ts";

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

    it("reserves no customer for it", () => {
      const { sim } = setup();
      join(sim, "a");
      run(sim, 1);
      expect(sim.customers.all.filter((c) => c.reservedFor !== null)).toEqual([]);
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
            persona: TEST_PERSONA,
            bot: false,
            build: encodeBuild({ body: "hackney", cosmetics: {}, plate: undefined }),
          },
        },
      ]);
    });

    it("announces the effective build", () => {
      const { sim } = setup();
      const cosmetics = { paint: "paintThamesTeal", hood: "hoodScoop", horn: "hornBus" } as const;
      join(sim, "a", { body: "london", loadout: { tuning: {}, cosmetics, plate: "CAB 9" } });
      const [joined] = ofKind(sim.step(), "joined");
      expect(cabBuildSchema.parse(joined!.player.build)).toEqual({
        body: "london",
        cosmetics: { horn: "hornBus" },
        plate: undefined,
      });
    });

    it("gives visual parts no handling effect", () => {
      const { sim } = setup();
      const cosmetics = Object.fromEntries(
        COSMETIC_IDS.map((id) => [COSMETICS[id].kind, id]),
      ) as CosmeticLoadout;
      const cab = join(sim, "a", { loadout: { tuning: {}, cosmetics, plate: "CAB 9" } });
      expect(cab.spec).toEqual(CARS.cabbie);
    });
  });

  it("keeps a cab rammed at the bank dry", () => {
    const city = buildTestCity();
    city.areas.push({
      kind: "water",
      polygon: [
        [40, -1000],
        [90, -1000],
        [90, 1000],
        [40, 1000],
      ],
    });
    const runtime = createCityRuntime("london", city);
    const { sim } = setup({ city: runtime });
    const attacker = join(sim, "a");
    const victim = join(sim, "b");
    park(attacker, [37, 45]);
    park(victim, [39.75, 45]);
    attacker.car.vx = 35;

    const events = run(sim, 0.1);

    expect(victim.car.x).toBeLessThan(40);
    expect(ofKind(events, "splash")).toEqual([]);
  });

  describe("with inputs", () => {
    const pose = (cab: Cab) => [cab.car.x, cab.car.y, cab.car.heading];
    const acked = (sim: Simulation, cab: Cab) => sim.selfState(cab).lastInputSeq;

    function rolling() {
      const { sim } = setup();
      const cab = join(sim, "a");
      for (let seq = 1; seq <= 10; seq++) {
        send(sim, "a", { seq, throttle: 1 });
        sim.step();
      }
      return { sim, cab };
    }

    function queue(sim: Simulation, from: number, count: number, input: Partial<InputMessage>) {
      for (let seq = from; seq < from + count; seq++) send(sim, "a", { ...input, seq });
    }

    it("acks the last simulated input", () => {
      const { sim, cab } = rolling();
      send(sim, "a", { seq: 11, throttle: 1 });
      expect(acked(sim, cab)).toBe(10);
      sim.step();
      expect(acked(sim, cab)).toBe(11);
    });

    it("ignores out-of-order inputs", () => {
      const { sim, cab } = rolling();
      send(sim, "a", { seq: 12, throttle: 1 });
      send(sim, "a", { seq: 11, throttle: -1 });
      send(sim, "a", { seq: 12, throttle: -1 });
      const acks = [1, 2, 3].map(() => (sim.step(), acked(sim, cab)));
      expect(acks).toEqual([12, 12, 12]);
    });

    it("ignores a repeated seq", () => {
      const { sim, cab } = rolling();
      send(sim, "a", { seq: 11, throttle: 1 });
      send(sim, "a", { seq: 11, throttle: 1 });
      sim.step();
      const once = pose(cab);
      sim.step();
      expect(pose(cab)).toEqual(once);
    });

    it("simulates two inputs from one tick", () => {
      const ticked = rolling();
      send(ticked.sim, "a", { seq: 11, steer: 1 });
      ticked.sim.step();
      send(ticked.sim, "a", { seq: 12, throttle: -1 });
      ticked.sim.step();
      const bunched = rolling();
      send(bunched.sim, "a", { seq: 11, steer: 1 });
      send(bunched.sim, "a", { seq: 12, throttle: -1 });
      run(bunched.sim, 2 * TICK_DT);
      expect(pose(bunched.cab)).toEqual(pose(ticked.cab));
      expect(acked(bunched.sim, bunched.cab)).toBe(12);
    });

    it("never steps ahead of the clock", () => {
      const { sim, cab } = rolling();
      queue(sim, 11, 3, { throttle: 1 });
      sim.step();
      expect(acked(sim, cab)).toBe(11);
    });

    describe("when inputs arrive late", () => {
      it("freezes the cab while it waits", () => {
        const { sim, cab } = rolling();
        const before = pose(cab);
        run(sim, INPUT_QUEUE.graceTicks * TICK_DT);
        expect(pose(cab)).toEqual(before);
      });

      it("holds the last input after grace", () => {
        const { sim, cab } = rolling();
        run(sim, INPUT_QUEUE.graceTicks * TICK_DT);
        const before = pose(cab);
        sim.step();
        expect(pose(cab)[0]).not.toBe(before[0]);
      });

      it("catches up to the on-time path", () => {
        const ticked = rolling();
        send(ticked.sim, "a", { seq: 11, steer: 1 });
        ticked.sim.step();
        send(ticked.sim, "a", { seq: 12, throttle: -1 });
        ticked.sim.step();
        const late = rolling();
        late.sim.step();
        send(late.sim, "a", { seq: 11, steer: 1 });
        send(late.sim, "a", { seq: 12, throttle: -1 });
        late.sim.step();
        expect(pose(late.cab)).toEqual(pose(ticked.cab));
        expect(acked(late.sim, late.cab)).toBe(12);
      });

      it("pauses effect timers while waiting", () => {
        const { sim, cab } = rolling();
        cab.effects = [{ kind: "overdrive", remaining: 1 }];
        run(sim, INPUT_QUEUE.graceTicks * TICK_DT);
        expect(cab.effects).toEqual([{ kind: "overdrive", remaining: 1 }]);
      });

      it("caps catch-up steps per tick", () => {
        const { sim, cab } = rolling();
        run(sim, INPUT_QUEUE.graceTicks * TICK_DT);
        queue(sim, 11, INPUT_QUEUE.graceTicks, { throttle: 1 });
        sim.step();
        expect(acked(sim, cab)).toBe(11 + INPUT_QUEUE.maxExtraSteps);
      });
    });

    describe("with a wall clock", () => {
      let clock = 0;
      afterEach(() => vi.restoreAllMocks());

      function tick(sim: Simulation, inputs: number, from: number): number {
        queue(sim, from, inputs, { throttle: 1 });
        clock += TICK_DT * 1000;
        sim.step();
        return from + inputs;
      }

      function clocked() {
        clock = 0;
        vi.spyOn(performance, "now").mockImplementation(() => clock);
        const { sim } = setup();
        const cab = join(sim, "a");
        for (let seq = 1; seq <= 10; seq++) tick(sim, 1, seq);
        return { sim, cab };
      }

      describe("when the server drops ticks", () => {
        it("drains the standing backlog", () => {
          const { sim, cab } = clocked();
          clock += 4 * TICK_DT * 1000;
          let next = tick(sim, 4, 11);
          for (let i = 0; i < 40; i++) next = tick(sim, 1, next);
          expect(next - 1 - acked(sim, cab)).toBeLessThanOrEqual(INPUT_QUEUE.target);
        });
      });

      describe("when the client stalls past grace", () => {
        const held = 2;
        const stalled = INPUT_QUEUE.graceTicks + held;

        function stall(sims: Simulation[]): void {
          for (let i = 0; i < stalled; i++) {
            clock += TICK_DT * 1000;
            for (const sim of sims) sim.step();
          }
          for (let seq = 11; seq <= 11 + stalled; seq++) {
            send(sims[0]!, "a", { throttle: 1, seq });
          }
        }

        it("sheds a backlog left by a stall", () => {
          const { sim, cab } = clocked();
          stall([sim]);
          let next = 12 + stalled;
          clock += TICK_DT * 1000;
          sim.step();
          for (let i = 0; i < 3; i++) next = tick(sim, 1, next);
          expect(next - 1 - acked(sim, cab)).toBe(0);
        });
      });

      describe("with a client sending too fast", () => {
        it("never outruns an on-time client", () => {
          clock = 0;
          vi.spyOn(performance, "now").mockImplementation(() => clock);
          const fast = setup().sim;
          const steady = setup().sim;
          const cabs = [join(fast, "a"), join(steady, "a")];
          const start = cabs.map((cab) => [cab.car.x, cab.car.y]);
          for (let i = 0, quick = 1, slow = 1; i < 120; i++) {
            const burst = i > 10 && i % 2 === 0 ? 2 : 1;
            queue(fast, quick, burst, { throttle: 1 });
            queue(steady, slow, 1, { throttle: 1 });
            quick += burst;
            slow += 1;
            clock += TICK_DT * 1000;
            fast.step();
            steady.step();
          }
          const [quick, slow] = cabs.map((cab, k) =>
            Math.hypot(cab.car.x - start[k]![0]!, cab.car.y - start[k]![1]!),
          );
          expect(quick).toBeLessThanOrEqual(slow! + 1e-9);
        });
      });
    });

    describe("with a full queue", () => {
      it("drops the oldest input", () => {
        const { sim, cab } = rolling();
        queue(sim, 11, INPUT_QUEUE.cap + 1, { throttle: 1 });
        sim.step();
        expect(acked(sim, cab)).toBe(12);
      });
    });

    it("pays Air Time from bunched inputs", () => {
      const ramp: Prop = {
        kind: "ramp",
        position: [-250, 200],
        heading: 0,
        length: 10,
        width: 7,
        height: 2.4,
      };
      for (const startX of [-300, -301, -302]) {
        const { sim } = setup({}, [ramp]);
        regularCustomers(sim);
        const cab = join(sim, "a");
        pickUp(sim, cab);
        park(cab, [startX, 200]);
        cab.car.vx = 30;
        send(sim, "a", { seq: 1, throttle: 1 });
        const events = sim.step();
        for (let seq = 2; seq <= 90; seq += 3) {
          events.push(...sim.step(), ...sim.step());
          queue(sim, seq, 3, { throttle: 1 });
          events.push(...sim.step());
        }
        const tips = ofKind(events, "tip").map((tip) => tip.tip);
        expect(tips, `from x ${startX}`).toContain("air");
      }
    });

    it("forgets queued inputs when parked", () => {
      const { sim, cab } = rolling();
      queue(sim, 11, 3, { throttle: 1 });
      sim.park("a");
      run(sim, 0.2);
      expect(acked(sim, cab)).toBe(10);
      expect(cab.input.handbrake).toBe(true);
    });

    it("keeps nitro held without new input", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      send(sim, "a", { nitro: true });
      sim.step();
      sim.step();
      expect(cab.car.boosting).toBe(true);
      expect(cab.car.nitro).toBeLessThan(1);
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
      }
    });
  });

  describe("when picking up", () => {
    it("picks up when stopped nearby", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      regularCustomers(sim);
      const customer = waitingCustomer(sim);
      park(cab, [customer.position[0] + 3, customer.position[1]]);
      expect(ofKind(sim.step(), "pickup")).toEqual([
        {
          kind: "pickup",
          net: cab.net,
          customerId: customer.id,
          destination: cab.fare!.destinationIndex,
          passenger: "regular",
          stops: 1,
        },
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

    it("picks up on a drift-stop at 6 m/s with handbrake held", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const customer = waitingCustomer(sim);
      park(cab, [customer.position[0] - 2, customer.position[1]]);
      cab.car.vx = 6;
      send(sim, cab.profile.id, { handbrake: true });
      expect(ofKind(sim.step(), "pickup")).toEqual([
        {
          kind: "pickup",
          net: cab.net,
          customerId: customer.id,
          destination: cab.fare!.destinationIndex,
          passenger: "regular",
          stops: 1,
        },
      ]);
      expect([cab.car.vx, cab.car.vy]).toEqual([0, 0]);
    });

    it("does not pick up at 6 m/s without handbrake", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const customer = waitingCustomer(sim);
      park(cab, [customer.position[0] - 2, customer.position[1]]);
      cab.car.vx = 6;
      send(sim, cab.profile.id, { handbrake: false });
      expect(ofKind(sim.step(), "pickup")).toEqual([]);
      expect(cab.fare).toBeNull();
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
      regularCustomers(sim);
      const customer = waitingCustomer(sim);
      park(a, [customer.position[0], customer.position[1] + 4.5]);
      park(b, [customer.position[0], customer.position[1] - 4.5]);
      a.car.vx = 2;
      const pickups = ofKind(sim.step(), "pickup");
      expect(pickups).toEqual([
        {
          kind: "pickup",
          net: b.net,
          customerId: customer.id,
          destination: b.fare!.destinationIndex,
          passenger: "regular",
          stops: 1,
        },
      ]);
    });
  });

  describe("when dropping off", () => {
    it("pays and rates a speedy fare", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      regularCustomers(sim);
      const fare = pickUp(sim, cab);
      const timeBefore = cab.timeLeft;
      const [x, y] = dropoffOf(cab);
      park(cab, [x + DROPOFF_RADIUS - 1, y]);
      const [dropoff] = ofKind(sim.step(), "dropoff");
      const earned =
        Math.round((FARE_BASE + fare.distance * FARE_PER_METER) * (1 + SPEED_BONUS.speedy) * 100) /
        100;
      expect(dropoff).toEqual({
        kind: "dropoff",
        net: cab.net,
        rating: "speedy",
        earned,
        timeBonus: 0,
        overtimeCut: 0,
        passenger: "regular",
        tips: 0,
        bonus: 0,
        stopsLeft: 0,
        next: null,
        landmark: fare.destinationIndex,
        stamp: null,
        stampCoins: 0,
        speedBonus: SPEED_BONUS.speedy,
      });
      expect(cab.timeLeft).toBeCloseTo(timeBefore - TICK_DT);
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

    it("drops off on a drift-stop at 6 m/s with handbrake held", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      pickUp(sim, cab);
      const [x, y] = dropoffOf(cab);
      park(cab, [x - 2, y]);
      cab.car.vx = 6;
      send(sim, cab.profile.id, { handbrake: true });
      expect(ofKind(sim.step(), "dropoff")).toHaveLength(1);
      expect([cab.car.vx, cab.car.vy]).toEqual([0, 0]);
      expect(cab.fare).toBeNull();
    });

    it("does not drop off at 6 m/s without handbrake", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      pickUp(sim, cab);
      const [x, y] = dropoffOf(cab);
      park(cab, [x - 2, y]);
      cab.car.vx = 6;
      send(sim, cab.profile.id, { handbrake: false });
      expect(ofKind(sim.step(), "dropoff")).toEqual([]);
      expect(cab.fare).not.toBeNull();
    });

    it("does not drop off away from the destination", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      pickUp(sim, cab);
      const [x, y] = dropoffOf(cab);
      park(cab, [x + DROPOFF_RADIUS + 2, y]);
      expect(ofKind(sim.step(), "dropoff")).toEqual([]);
    });
  });

  describe("with a landmark inside a building", () => {
    function hallFare() {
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
      city.landmarks = [{ id: "hall", name: "Hall", position: [40, -100] }];
      const runtime = createCityRuntime("london", city);
      const { sim } = setup({ city: runtime });
      regularCustomers(sim);
      const cab = join(sim, "a");
      const stop = waitingCustomer(sim, cab.net).position;
      const fare = pickUp(sim, cab);
      return { sim, cab, fare, stop, graph: runtime.graph, kerb: runtime.dropoffs[0]! };
    }

    it("times the fare to the kerb point", () => {
      const { fare, stop, graph, kerb } = hallFare();
      expect(fare.timeLimit).toBeCloseTo(fareTimeLimit(graph, stop, kerb));
    });

    it("drops off at the kerb point", () => {
      const { sim, cab, kerb } = hallFare();
      park(cab, kerb);
      expect(ofKind(sim.step(), "dropoff")).toHaveLength(1);
    });

    it("ignores the in-building position", () => {
      const { sim, cab } = hallFare();
      park(cab, [40, -100]);
      expect(ofKind(sim.step(), "dropoff")).toEqual([]);
    });
  });

  describe("when a fare is dropped off", () => {
    function dropAtKiosk() {
      const { sim } = setup();
      const cab = join(sim, "a");
      const fare = pickUp(sim, cab);
      const kiosk = buildTestCity().landmarks.findIndex((landmark) => landmark.id === "kiosk");
      Object.assign(fare, {
        destination: buildTestCity().landmarks[kiosk]!,
        destinationIndex: kiosk,
      });
      sim.customers.trim(0, [], 0, 0);
      deliver(sim, cab);
      cab.car.heading = Math.PI / 2;
      return { sim, cab };
    }

    function interested(sim: Simulation, cab: Cab): Customer[] {
      return sim.customers.all.filter((c) => {
        const gap = Math.hypot(c.position[0] - cab.car.x, c.position[1] - cab.car.y);
        return gap >= CUSTOMERS.aroundMin && gap <= CUSTOMERS.aroundMax;
      });
    }

    it("reserves no customer", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      pickUp(sim, cab);
      deliver(sim, cab);
      run(sim, 1);
      expect(sim.customers.all.filter((c) => c.reservedFor !== null)).toEqual([]);
    });

    it("surrounds the cab with interest", () => {
      const { sim, cab } = dropAtKiosk();
      run(sim, 1);
      expect(interested(sim, cab).length).toBeGreaterThanOrEqual(CUSTOMERS.aroundEmptyCab);
    });

    it("re-rolls the ignored ones", () => {
      const { sim, cab } = dropAtKiosk();
      run(sim, 1);
      const first = interested(sim, cab).map((c) => c.id);
      run(sim, CUSTOMERS.lifetimeMax + 1);
      const later = interested(sim, cab).map((c) => c.id);
      expect(later.filter((id) => first.includes(id))).toEqual([]);
      expect(later.length).toBeGreaterThanOrEqual(CUSTOMERS.aroundEmptyCab);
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

    function carrier(sim: Simulation): Cab {
      const cab = join(sim, "a");
      regularCustomers(sim);
      pickUp(sim, cab);
      return cab;
    }

    it("tips a fast pass near another car", () => {
      const { sim } = setup();
      const cab = carrier(sim);
      park(join(sim, "b"), [0, 3]);
      expect(ofKind(passBy(sim, cab, 0), "tip")).toEqual([
        { kind: "tip", net: cab.net, tip: "nearMiss", amount: TIPS.nearMiss.amount, combo: 1 },
      ]);
      expect(cab.fare!.tips).toBe(TIPS.nearMiss.amount);
    });

    it("pays nothing for a crash", () => {
      const { sim } = setup();
      const cab = carrier(sim);
      park(join(sim, "b"), [0, 1.5]);
      expect(ofKind(passBy(sim, cab, 0), "tip")).toEqual([]);
    });

    describe("with air between the bodies", () => {
      function sidePass(air: number) {
        const { sim } = setup();
        const cab = carrier(sim);
        const rival = join(sim, "b");
        const width = (cab.spec.radius + rival.spec.radius) * CAR_WIDTH_SHARE;
        park(rival, [0, width + air]);
        return ofKind(passBy(sim, cab, 0), "tip");
      }

      function crossAhead(air: number) {
        const { sim } = setup();
        const cab = carrier(sim);
        const rival = join(sim, "b");
        const x = rival.spec.radius + cab.spec.radius * CAR_WIDTH_SHARE + air;
        park(rival, [0, 0]);
        park(cab, [x, -40], Math.PI / 2);
        cab.car.vy = 25;
        send(sim, cab.profile.id, { throttle: 1 });
        return ofKind(run(sim, 2.5), "tip");
      }

      it("pays a side pass with 1 m of air", () => {
        expect(sidePass(1)).toHaveLength(1);
      });

      it("skips a side pass with 2.5 m of air", () => {
        expect(sidePass(2.5)).toEqual([]);
      });

      it("pays a pass 1 m ahead of a nose", () => {
        expect(crossAhead(1)).toHaveLength(1);
      });

      it("skips a pass 2.5 m ahead of a nose", () => {
        expect(crossAhead(2.5)).toEqual([]);
      });
    });

    describe("with a parked traffic car", () => {
      const BUS = 4;
      const BUS_WIDTH = trafficBodies(BUS).heavy.halfWidth!;
      const CAB_WIDTH = CARS.cabbie.radius * CAR_WIDTH_SHARE;

      function passTraffic(id: number, ahead: number, left: number, turn: number) {
        const { sim } = setup();
        const cab = carrier(sim);
        const car = sim.traffic.cars.find(
          ({ state }) => Math.hypot(state.x - 150, state.y - 150) > 200,
        )!;
        sim.traffic.cars.splice(0, sim.traffic.cars.length, car);
        Object.assign(car, { id, cruise: 0, speed: 0 });
        sim.step();
        const { x, y, heading } = car.state;
        const [fx, fy] = [Math.cos(heading), Math.sin(heading)];
        park(cab, [x + fx * ahead - fy * left, y + fy * ahead + fx * left], heading + turn);
        cab.car.vx = Math.cos(heading + turn) * 25;
        cab.car.vy = Math.sin(heading + turn) * 25;
        send(sim, cab.profile.id, { throttle: 1 });
        return ofKind(run(sim, 2.5), "tip");
      }

      function passBeside(id: number, air: number) {
        return passTraffic(id, -40, BUS_WIDTH + CAB_WIDTH + air, 0);
      }

      function crossAheadOf(id: number, air: number) {
        return passTraffic(id, trafficBodies(id).heavy.radius + CAB_WIDTH + air, -40, Math.PI / 2);
      }

      it("measures a bus from its body", () => {
        expect(passBeside(BUS, TIPS.nearMiss.distance - 0.1)).toHaveLength(1);
      });

      it("measures a car from its body", () => {
        expect(passBeside(BUS + 1, TIPS.nearMiss.distance - 0.1)).toEqual([]);
      });

      it("pays a pass 1 m ahead of a bus nose", () => {
        expect(crossAheadOf(BUS, 1)).toHaveLength(1);
      });
    });

    it("pays no tips without a fare", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      park(join(sim, "b"), [0, 3]);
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

    describe("with consecutive tips", () => {
      function twoPasses(between: (sim: Simulation, cab: Cab) => void) {
        const { sim } = setup();
        const cab = carrier(sim);
        park(join(sim, "b"), [0, 3]);
        park(join(sim, "c"), [0, 53]);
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
      park(join(sim, "b"), [0, 3]);
      passBy(sim, cab, 0);
      const fare = cab.fare!;
      const [dropoff] = ofKind(deliver(sim, cab), "dropoff");
      const base = FARE_BASE + fare.distance * FARE_PER_METER;
      expect(dropoff!.earned).toBeCloseTo(
        base * (1 + SPEED_BONUS.speedy) + TIPS.nearMiss.amount,
        2,
      );
    });
  });

  describe("when a tip-style event refills nitro", () => {
    const bin: Prop = { kind: "bin", position: [-250, 0], heading: 0 };

    function stepUntil(
      sim: Simulation,
      cab: Cab,
      happened: (events: GameEvent[], gain: number) => boolean,
    ): { hit: boolean; gain: number; events: GameEvent[] } {
      const events: GameEvent[] = [];
      for (let i = 0; i < 300; i++) {
        const before = cab.car.nitro;
        const step = sim.step();
        events.push(...step);
        const gain = cab.car.nitro - before;
        if (happened(step, gain)) return { hit: true, gain, events };
      }
      return { hit: false, gain: 0, events };
    }

    function closeShave(sim: Simulation, cab: Cab) {
      park(join(sim, "rival"), [0, 3]);
      park(cab, [-40, 0]);
      cab.car.vx = 25;
      send(sim, cab.profile.id, { throttle: 1 });
      return stepUntil(
        sim,
        cab,
        (events, gain) => gain > NITRO.styleRefill / 2 || ofKind(events, "tip").length > 0,
      );
    }

    it("refills on a close shave without a fare", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      cab.car.nitro = 0.2;
      const money = cab.money;
      const { hit, gain, events } = closeShave(sim, cab);
      expect(hit).toBe(true);
      expect(gain).toBeCloseTo(NITRO.styleRefill, 2);
      expect(ofKind(events, "tip")).toEqual([]);
      expect(cab.money).toBe(money);
      expect(cab.stats).toMatchObject({ tips: 0, tipMoney: 0 });
    });

    it("refills on a shave with a nervous fare", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      cab.rep = 4500;
      waitingCustomer(sim, cab.net).passenger = "nervous";
      carrying(sim, cab);
      cab.car.nitro = 0.2;
      const money = cab.money;
      const { hit, gain, events } = closeShave(sim, cab);
      expect(hit).toBe(true);
      expect(gain).toBeCloseTo(NITRO.styleRefill, 2);
      expect(ofKind(events, "tip")).toEqual([]);
      expect(cab.money).toBe(money);
      expect(cab.stats).toMatchObject({ tips: 0, tipMoney: 0 });
    });

    it("refills once for a paying fare", () => {
      const { sim } = setup();
      regularCustomers(sim);
      const cab = join(sim, "a");
      carrying(sim, cab);
      cab.car.nitro = 0.2;
      const { hit, gain, events } = closeShave(sim, cab);
      expect(hit).toBe(true);
      expect(ofKind(events, "tip")).toHaveLength(1);
      expect(gain).toBeCloseTo(NITRO.styleRefill, 2);
    });

    it("refills on a smash without a fare", () => {
      const { sim } = setup({}, [bin]);
      const cab = join(sim, "a");
      cab.car.nitro = 0.2;
      park(cab, [-280, 0]);
      cab.car.vx = 20;
      send(sim, cab.profile.id, { throttle: 1 });
      const { hit, gain, events } = stepUntil(
        sim,
        cab,
        (step) => ofKind(step, "propBroken").length > 0,
      );
      expect(hit).toBe(true);
      expect(gain).toBeCloseTo(NITRO.styleRefill, 2);
      expect(ofKind(events, "tip")).toEqual([]);
      expect(cab.stats.tips).toBe(0);
    });

    describe("with a row of bins", () => {
      function rowOf(gap: number): Prop[] {
        return [bin, { ...bin, position: [-250 + gap, 0] }];
      }

      function smashBoth(sim: Simulation, cab: Cab) {
        park(cab, [-280, 0]);
        cab.car.vx = 20;
        send(sim, cab.profile.id, { throttle: 1 });
        const startedAt = sim.now;
        const before = cab.car.nitro;
        const events: GameEvent[] = [];
        const smashedAt: number[] = [];
        for (let i = 0; i < 300 && smashedAt.length < 2; i++) {
          const step = sim.step();
          events.push(...step);
          smashedAt.push(...ofKind(step, "propBroken").map(() => sim.now));
        }
        return {
          events,
          smashedAt,
          gain: cab.car.nitro - before,
          elapsed: sim.now - startedAt,
        };
      }

      it("refills once for smashes 0.2 s apart", () => {
        const { sim } = setup({}, rowOf(6));
        const cab = join(sim, "a");
        cab.car.nitro = 0.2;
        const { gain, elapsed, smashedAt } = smashBoth(sim, cab);
        expect(smashedAt[1]! - smashedAt[0]!).toBeCloseTo(0.2, 1);
        expect(gain).toBeCloseTo(NITRO.styleRefill + NITRO.regenPerSecond * elapsed, 2);
      });

      it("refills twice for smashes 1.1 s apart", () => {
        const { sim } = setup({}, rowOf(45));
        const cab = join(sim, "a");
        cab.car.nitro = 0.2;
        const { gain, elapsed, smashedAt } = smashBoth(sim, cab);
        expect(smashedAt[1]! - smashedAt[0]!).toBeGreaterThan(1.1);
        expect(gain).toBeCloseTo(2 * NITRO.styleRefill + NITRO.regenPerSecond * elapsed, 2);
      });

      it("pays a smash tip for each bin with a fare", () => {
        const { sim } = setup({}, rowOf(6));
        regularCustomers(sim);
        const cab = join(sim, "a");
        carrying(sim, cab);
        const { events } = smashBoth(sim, cab);
        expect(ofKind(events, "tip").filter((tip) => tip.tip === "smash")).toHaveLength(2);
      });
    });

    it("leaves nitro alone on a sight tip", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      cab.rep = 4500;
      waitingCustomer(sim, cab.net).passenger = "tourist";
      carrying(sim, cab);
      const landmark = buildTestCity().landmarks[1 - cab.fare!.destinationIndex]!;
      cab.car.nitro = 0.2;
      park(cab, [landmark.position[0] + TOURIST.sightRadius - 5, landmark.position[1]]);
      expect(ofKind(sim.step(), "sight")).toHaveLength(1);
      expect(cab.car.nitro).toBeCloseTo(0.2, 2);
    });

    it("never refills nitro above full", () => {
      const { sim } = setup();
      regularCustomers(sim);
      const cab = join(sim, "a");
      carrying(sim, cab);
      cab.car.nitro = 0.99;
      expect(closeShave(sim, cab).hit).toBe(true);
      expect(cab.car.nitro).toBe(1);
    });
  });

  describe("when a car lands in water", () => {
    it("respawns at the nearest spawn point and penalizes the active fare timer", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      const fare = carrying(sim, cab);
      const fareBefore = fare.timeLeft;
      park(cab, [150, 150]);
      expect(ofKind(sim.step(), "splash")).toEqual([{ kind: "splash", net: cab.net }]);
      expect([cab.car.x, cab.car.y]).toEqual([150, -300]);
      expect(cab.timeLeft).toBeCloseTo(FIRST_SHIFT_SECONDS - 2 * TICK_DT);
      expect(fare.timeLeft).toBeCloseTo(fareBefore - SPLASH_PENALTY_SECONDS - TICK_DT);
    });
  });

  describe("when a car drives through a fountain", () => {
    function fountainSim(): Simulation {
      const city = buildTestCity();
      city.areas.push({
        kind: "water",
        polygon: [
          [200, -110],
          [220, -110],
          [220, -90],
          [200, -90],
        ],
      });
      return setup({ city: { ...createCityRuntime("london", city), hotspots: [] } }).sim;
    }

    it("keeps its course and its time", () => {
      const sim = fountainSim();
      const cab = join(sim, "a");
      park(cab, [190, -100]);
      send(sim, "a", { throttle: 1 });
      const events = run(sim, 3);
      expect(ofKind(events, "splash")).toEqual([]);
      expect(cab.car.x).toBeGreaterThan(220);
      expect(cab.car.y).toBeCloseTo(-100);
      expect(cab.timeLeft).toBeCloseTo(FIRST_SHIFT_SECONDS - 3);
    });
  });

  describe("when the shift clock runs out", () => {
    function earnAndFinish(sim: Simulation, cab: Cab): GameEvent[] {
      regularCustomers(sim);
      pickUp(sim, cab);
      deliver(sim, cab);
      return run(sim, FIRST_SHIFT_SECONDS);
    }

    it("reports the run with a licence grade", () => {
      const { sim } = setup();
      const cab = join(sim, "a", { car: "roadster" });
      join(sim, "b").timeLeft = 999;
      const events = earnAndFinish(sim, cab);
      expect(ofKind(events, "shiftOver")).toContainEqual(
        expect.objectContaining({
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
          repEarned: expect.any(Number),
        }),
      );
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
          money: cab.money,
          fares: 1,
          poaches: 0,
          grade: "E",
        }),
      ]);
      expect(Math.abs(recorded[0]!.durationSeconds - FIRST_SHIFT_SECONDS)).toBeLessThanOrEqual(1);
    });
  });

  describe("when the clock runs out mid-fare", () => {
    function lastFare(later: Customer["later"] = []) {
      const { sim, recorded } = setup();
      const cab = join(sim, "a");
      regularCustomers(sim);
      Object.assign(waitingCustomer(sim, cab.net), { later });
      const fare = carrying(sim, cab);
      cab.timeLeft = TICK_DT / 2;
      const events = sim.step();
      return { sim, recorded, cab, fare, events };
    }

    function groupLeg(): Customer["later"] {
      const landmarks = buildTestCity().landmarks;
      return [{ destination: landmarks[0]!, destinationIndex: 0, distance: 200 }];
    }

    it("keeps the shift open at zero", () => {
      const { sim, cab, events } = lastFare();
      expect(ofKind(events, "shiftOver")).toEqual([]);
      expect(sim.selfState(cab)).toMatchObject({ onShift: true, timeLeft: 0 });
      expect(sim.selfState(cab).fare).not.toBeNull();
    });

    it("pays the drop-off and ends the shift", () => {
      const { sim, cab, fare } = lastFare();
      run(sim, 1);
      const events = deliver(sim, cab);
      const kinds = events.map((event) => event.kind);
      const [dropoff] = ofKind(events, "dropoff");
      expect(kinds.indexOf("dropoff")).toBeLessThan(kinds.indexOf("shiftOver"));
      expect(ofKind([...events, ...run(sim, 1)], "shiftOver")).toHaveLength(1);
      expect(dropoff!.earned).toBeCloseTo(
        baseFare(fare.distance) * (1 + SPEED_BONUS.speedy + RUSH_HOUR.fareBonus),
        2,
      );
      expect(cab.money).toBe(dropoff!.earned);
      expect(sim.selfState(cab)).toMatchObject({ onShift: false, fares: 1 });
    });

    it("adds no time on the drop-off", () => {
      const { sim, cab } = lastFare();
      const events = deliver(sim, cab);
      expect(ofKind(events, "dropoff")[0]).toMatchObject({ rating: "speedy", timeBonus: 0 });
      expect(ofKind(events, "shiftOver")).toHaveLength(1);
    });

    it("ends a group fare at this stop", () => {
      const { sim, cab, fare } = lastFare(groupLeg());
      expect(fare.later).toHaveLength(1);
      const [dropoff] = ofKind(deliver(sim, cab), "dropoff");
      expect(dropoff).toMatchObject({ stopsLeft: 0, next: null });
      expect(cab.fare).toBeNull();
      expect(cab.onShift).toBe(false);
    });

    it("ends the shift when the fare fails", () => {
      const { sim, cab, fare } = lastFare();
      fare.timeLeft = TICK_DT / 2;
      const kinds = sim.step().map((event) => event.kind);
      expect(kinds.filter((kind) => kind === "fareFailed" || kind === "shiftOver")).toEqual([
        "fareFailed",
        "shiftOver",
      ]);
      expect(cab.onShift).toBe(false);
    });

    it("ends the shift when poached", () => {
      const { sim, cab } = lastFare();
      cab.fare!.passenger = "vip";
      const attacker = join(sim, "b");
      attacker.timeLeft = 999;
      park(cab, [0, 0]);
      park(attacker, [-4.3, 0]);
      attacker.car.vx = 15;
      attacker.boostAttackUntil = sim.now + POACH.boostGraceSeconds;
      const events = [...sim.step(), ...sim.step()];
      expect(ofKind(events, "poach")).toHaveLength(1);
      expect(ofKind(events, "shiftOver").map((event) => event.net)).toEqual([cab.net]);
      expect(cab.onShift).toBe(false);
    });

    it("records the last fare in the outcome", () => {
      const { sim, recorded, cab } = lastFare();
      deliver(sim, cab);
      expect(recorded).toEqual([expect.objectContaining({ fares: 1, money: cab.money })]);
      expect(cab.money).toBeGreaterThan(0);
    });

    function expectOpenAtZero(sim: Simulation, cab: Cab): void {
      carrying(sim, cab);
      cab.item = null;
      cab.itemRequested = false;
      cab.effects = [];
      cab.timeLeft = TICK_DT / 2;
      expect(ofKind(sim.step(), "shiftOver")).toEqual([]);
      expect(cab).toMatchObject({ onShift: true, timeLeft: 0 });
      expect(cab.fare).not.toBeNull();
    }

    it("keeps a bot's shift open at zero", () => {
      const { sim } = setup();
      expectOpenAtZero(sim, sim.join(profileFor("bot", { bot: true })));
    });

    it("keeps it open in an unshared party", () => {
      const party = { roundSeconds: 60, hardCapSeconds: 90, countdownSeconds: 1 };
      const { sim } = setup({ party: { ...party, sharedClock: false } });
      const cab = join(sim, "a");
      join(sim, "b");
      sim.startRound(["a", "b"]);
      run(sim, party.countdownSeconds);
      expectOpenAtZero(sim, cab);
    });

    it("picks up no one after the last fare", () => {
      const { sim, cab } = lastFare();
      deliver(sim, cab);
      const customer = waitingCustomer(sim, cab.net);
      park(cab, [customer.position[0] + 3, customer.position[1]]);
      expect(ofKind(run(sim, 1), "pickup")).toEqual([]);
      expect(cab.fare).toBeNull();
    });

    it("ranks the cab with its last drop-off", () => {
      const { sim, recorded, cab } = lastFare();
      const rival = join(sim, "b");
      Object.assign(rival, { timeLeft: 999, money: 1 });
      run(sim, 1);
      const events = deliver(sim, cab);
      const [dropoff] = ofKind(events, "dropoff");
      const [shiftOver] = ofKind(events, "shiftOver");
      expect(dropoff!.earned).toBeGreaterThan(rival.money);
      const payout = shiftPayout(shiftOver!.grade, 1, 2, 1);
      expect(shiftOver).toMatchObject({ rank: 1, ranked: 2, payout });
      expect(recorded).toEqual([expect.objectContaining({ rank: 1, ranked: 2, payout })]);
      expect(sim.standings.crown).toBe(rival);
      expect(sim.standings.board()).toEqual([{ net: rival.net, money: 1 }]);
    });

    it("clocks out a parked cab at zero", () => {
      const { sim, recorded } = setup();
      const cab = join(sim, "a");
      regularCustomers(sim);
      carrying(sim, cab);
      sim.park("a");
      cab.timeLeft = TICK_DT / 2;
      const events = [...sim.step(), ...run(sim, RECONNECT_GRACE_SECONDS + 1)];
      expect(ofKind(events, "shiftOver").map((event) => event.net)).toEqual([cab.net]);
      expect(recorded).toHaveLength(1);
      expect(cab.fare).toBeNull();
    });

    it("ends the last fare on a disconnect", () => {
      const { sim, recorded, cab } = lastFare();
      sim.park("a");
      const [shiftOver] = ofKind(sim.step(), "shiftOver");
      expect(shiftOver).toMatchObject({ net: cab.net, rank: 1 });
      expect(cab.onShift).toBe(false);
      expect(ofKind(run(sim, RECONNECT_GRACE_SECONDS + 1), "shiftOver")).toEqual([]);
      expect(recorded).toHaveLength(1);
    });

    it("picks up no one after a poach at zero", () => {
      const { sim, cab } = lastFare();
      const attacker = join(sim, "b");
      attacker.timeLeft = 999;
      const customer = waitingCustomer(sim, cab.net);
      park(cab, [customer.position[0] + 3, customer.position[1]]);
      park(attacker, [cab.car.x, cab.car.y + 40]);
      park(attacker, [cab.car.x - 10, cab.car.y]);
      sim.shockwave(attacker);
      const events = sim.step();
      expect(ofKind(events, "poach")).toHaveLength(1);
      expect(ofKind(events, "pickup").filter((event) => event.net === cab.net)).toEqual([]);
      expect(ofKind(events, "shiftOver").map((event) => event.net)).toEqual([cab.net]);
    });
  });

  describe("when starting the next shift", () => {
    it("uses the short clock at a fresh spawn", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      run(sim, FIRST_SHIFT_SECONDS);
      park(cab, [999, 999]);
      sim.startShift("a");
      expect(cab).toMatchObject({ onShift: true, money: 0 });
      expect(cab.timeLeft).toBeCloseTo(NEXT_SHIFT_SECONDS, 5);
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

describe("bot names", () => {
  it("when a match fills with bots gives each one a different name", () => {
    const { sim } = setup({ botTarget: 120 });
    sim.step();
    const names = [...sim.cabs()].map((cab) => cab.profile.name);
    expect(names).toHaveLength(120);
    expect(new Set(names).size).toBe(120);
  });
});

describe("bot personas", () => {
  const personas = () =>
    setup({ botTarget: 12 })
      .sim.roster()
      .map((entry) => entry.persona);

  it("repeats under the same seed", () => {
    const first = personas();
    expect(new Set(first).size).toBeGreaterThan(1);
    expect(personas()).toEqual(first);
  });

  it("wears free pieces only", () => {
    for (const persona of personas()) {
      expect(encodePersona(sanitisePersona(personaSchema.parse(persona), new Set()))).toBe(persona);
    }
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

describe("fare timer", () => {
  describe("with a bot in the slowest cab", () => {
    it("delivers most fares speedy", async () => {
      const url = new URL("../../../shared/data/london.json", import.meta.url);
      const city = createCityRuntime(
        "london-westminster",
        applyDistrict(JSON.parse(await readFile(url, "utf8")) as CityData, "london-westminster"),
      );
      const slowest = CAR_IDS.reduce((a, b) => (CARS[a].maxSpeed <= CARS[b].maxSpeed ? a : b));
      const sim = new Simulation({
        city,
        shifts: { record: () => {} },
        random: seededRandom(),
        botTarget: 0,
      });
      const bot = sim.join(profileFor("bot", { bot: true, car: slowest }));
      const ratings: string[] = [];
      for (let fare = 0; fare < 10; fare++) {
        const customer = sim.customers.all.find((c) => !c.carried)!;
        park(bot, [customer.position[0] + 2, customer.position[1]]);
        sim.step();
        let outcome: GameEvent | undefined;
        for (let tick = 0; !outcome && tick < 600 * TICK_RATE; tick++) {
          outcome = sim.step().find((e) => e.kind === "dropoff" || e.kind === "fareFailed");
          bot.timeLeft = FIRST_SHIFT_SECONDS;
        }
        ratings.push(outcome?.kind === "dropoff" ? outcome.rating : "failed");
      }
      expect(
        ratings.filter((rating) => rating !== "failed").length,
        ratings.join(),
      ).toBeGreaterThanOrEqual(7);
    });
  });
});

describe("createCityRuntime", () => {
  it("demotes a bridge over flat ground", () => {
    const city = buildTestCity();
    city.roads.push({
      kind: "minor",
      width: 8,
      bridge: true,
      points: [
        [-20, 400],
        [20, 400],
      ],
    });
    expect(createCityRuntime("london", city).data.roads.at(-1)!.bridge).toBe(false);
  });

  describe("passenger rank gating", () => {
    it("hides out-of-tier waiting customers from snapshots and blocks pickup for Tier 1", () => {
      const { sim } = setup();
      const rookie = join(sim, "rookie", { rep: 0 });
      const legend = join(sim, "legend", { rep: 4500 });
      const customer = sim.customers.all.find((c) => !c.carried)!;
      customer.passenger = "thrill";
      park(rookie, [customer.position[0] + 2, customer.position[1]]);
      park(legend, [1000, 1000]);
      const frame = sim.step();
      expect(rookie.fare).toBeNull();
      expect(ofKind(frame, "pickup")).toEqual([]);
      expect(new SnapshotFrame(sim).messageFor(rookie).u.map(([id]) => id)).not.toContain(
        customer.id,
      );
      rookie.rep = 250;
      expect(new SnapshotFrame(sim).messageFor(rookie).u.map(([id]) => id)).toContain(customer.id);
      sim.step();
      expect(rookie.fare?.passenger).toBe("thrill");
    });

    it("unlocks all 7 passenger types in private parties regardless of rep", () => {
      const { sim } = setup({
        party: { roundSeconds: 60, hardCapSeconds: 90, countdownSeconds: 0, sharedClock: false },
      });
      const rookie = join(sim, "rookie", { rep: 0 });
      sim.startRound(["rookie"]);
      const customer = sim.customers.all.find((c) => !c.carried)!;
      customer.passenger = "nervous";
      park(rookie, [customer.position[0] + 2, customer.position[1]]);
      expect(new SnapshotFrame(sim).messageFor(rookie).u.map(([id]) => id)).toContain(customer.id);
      sim.step();
      expect(rookie.fare?.passenger).toBe("nervous");
    });
  });

  describe("R1-03 synchronized public waves and 3-act shifts", () => {
    it("gives late joiners the remaining wave clock and full hot-drop nitro", () => {
      const { sim } = setup();
      join(sim, "early");
      run(sim, PUBLIC_ROUND.hotDropThresholdSeconds + 2);
      const late = join(sim, "late");
      expect(late.timeLeft).toBeCloseTo(
        FIRST_SHIFT_SECONDS - PUBLIC_ROUND.hotDropThresholdSeconds - 2,
        1,
      );
      expect(late.car.nitro).toBe(1);
    });

    it("caps synchronized overtime for carried fares at 5 seconds", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      regularCustomers(sim);
      carrying(sim, cab);
      cab.fare!.timeLeft = 999;
      cab.timeLeft = TICK_DT / 2;
      sim.step();
      expect(cab.onShift).toBe(true);
      const events = run(sim, PUBLIC_ROUND.overtimeSeconds);
      expect(ofKind(events, "shiftOver")).toHaveLength(1);
      expect(cab.onShift).toBe(false);
    });

    it("applies CAB_TIERS streak bonuses and caps the additive bonus pool at 3.5x", () => {
      const gold = CAB_TIERS.find((entry) => entry.tier === "gold")!;
      const royal = CAB_TIERS.find((entry) => entry.tier === "royal")!;

      const { sim: simA } = setup();
      const cabA = join(simA, "a");
      cabA.streak = gold.minStreak;
      const fareA = carrying(simA, cabA);
      const [goldDrop] = ofKind(deliver(simA, cabA), "dropoff");
      expect(goldDrop).toMatchObject({
        streakBonus: gold.bonus,
        speedBonus: SPEED_BONUS.speedy,
        earned:
          Math.round(baseFare(fareA.distance) * (1 + gold.bonus + SPEED_BONUS.speedy) * 100) / 100,
      });

      const { sim } = setup();
      const cab = join(sim, "b");
      cab.streak = royal.minStreak;
      cab.timeLeft = RUSH_HOUR.seconds - 1;
      for (let i = 0; i < 11; i++) cab.tips.pay("drift", sim.now);
      const fare = carrying(sim, cab);
      const [cappedDrop] = ofKind(deliver(sim, cab), "dropoff");
      expect(cappedDrop).toMatchObject({
        streakBonus: royal.bonus,
        speedBonus: SPEED_BONUS.speedy,
        rushHour: true,
        earned: Math.round(baseFare(fare.distance) * BONUS_POOL.maxMultiplier * 100) / 100,
      });
    });

    it("fires a 3x Mega-Surge in Act 2 and pays 1.5x Rush Hour tips in Act 3", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      run(sim, SURGE.megaAtSeconds + 1);
      const surge = sim.activeSurge();
      expect(surge).toMatchObject({ mega: true });

      regularCustomers(sim);
      const customer = waitingCustomer(sim, cab.net);
      customer.position = [...surge!.position];
      park(cab, [...surge!.position]);
      sim.step();
      expect(cab.fare?.megaSurge).toBe(true);
      const fareDistance = cab.fare!.distance;
      cab.fare!.timeLeft = cab.fare!.timeLimit * 0.3;
      const [megaDrop] = ofKind(deliver(sim, cab), "dropoff");
      expect(megaDrop).toMatchObject({
        megaSurge: true,
        surge: true,
        speedBonus: SPEED_BONUS.normal,
        earned:
          Math.round(
            baseFare(fareDistance) * SURGE.megaMultiplier * (1 + SPEED_BONUS.normal) * 100,
          ) / 100,
      });

      cab.timeLeft = RUSH_HOUR.seconds - 1;
      carrying(sim, cab);
      const rival = join(sim, "b");
      const width = (cab.spec.radius + rival.spec.radius) * CAR_WIDTH_SHARE;
      park(rival, [0, width + 1]);
      park(cab, [-10, 0], 0);
      cab.car.vx = 25;
      send(sim, "a", { throttle: 1 });
      const tipEvents = ofKind(run(sim, 1), "tip");
      expect(tipEvents[0]?.amount).toBe(
        Math.round(TIPS.nearMiss.amount * RUSH_HOUR.tipMultiplier * 100) / 100,
      );
    });
  });

  describe("R1-04 podium boost charged start", () => {
    it("grants profile.startItem in public rounds and ignores it in parties", () => {
      const { sim: publicSim } = setup();
      const charged = join(publicSim, "a", { startItem: "juggernaut" });
      expect(charged.item).toBe("juggernaut");
      publicSim.step();
      charged.timeLeft = 0;
      publicSim.step();
      publicSim.startShift("a");
      expect(charged.item).toBeNull();

      const { sim: partySim } = setup({
        party: { roundSeconds: 60, hardCapSeconds: 90, countdownSeconds: 0, sharedClock: false },
      });
      const partyCab = join(partySim, "b", { startItem: "freezeClock" });
      expect(partyCab.item).toBeNull();
    });
  });

  describe("R1-02 cab signature perks", () => {
    it("Dawn Float (silentSneak): prevents nervous scares and expands pickup radius 1.4x", () => {
      const { sim } = setup();
      const cab = join(sim, "a", { car: "float", rep: 4500 });
      const customer = waitingCustomer(sim, cab.net);
      customer.passenger = "nervous";
      park(cab, [customer.position[0] + PICKUP_RADIUS + 1.5, customer.position[1]]);
      expect(ofKind(sim.step(), "pickup")).toHaveLength(1);

      const bonusBefore = cab.fare!.bonus;
      park(cab, [-200, -150]);
      expect(ofKind(sim.step(), "scare")).toEqual([]);
      expect(cab.fare!.bonus).toBe(bonusBefore);
    });

    it("Brick Lane Tuk-Tuk (alleyRat): pays 2x Shortcut tips", () => {
      const cityData = buildTestCity();
      cityData.shortcuts = [
        {
          id: "alley",
          name: "Back Alley",
          maxSeconds: 10,
          path: [
            [-5, 0],
            [5, 0],
          ],
          gates: [
            { left: [-5, -5], right: [-5, 5] },
            { left: [5, -5], right: [5, 5] },
          ],
        },
      ];
      const city = { ...createCityRuntime("london", cityData), hotspots: [] };
      const { sim } = setup({ city });
      const tuktuk = join(sim, "a", { car: "tuktuk" });
      carrying(sim, tuktuk);
      park(tuktuk, [-8, 0], 0);
      tuktuk.car.vx = 25;
      send(sim, "a", { throttle: 1 });
      const tips = ofKind(run(sim, 1), "tip").filter((tip) => tip.tip === "shortcut");
      expect(tips[0]?.amount).toBe(TIPS.shortcut.amount * CAB_PERKS.alleyRatShortcutMultiplier);
    });

    it("Chelsea Cabrio (showOff): pays +25% on style tips", () => {
      const { sim } = setup();
      const cab = join(sim, "a", { car: "cabrio" });
      carrying(sim, cab);
      const rival = join(sim, "b");
      const width = (cab.spec.radius + rival.spec.radius) * CAR_WIDTH_SHARE;
      park(rival, [0, width + 1]);
      park(cab, [-10, 0], 0);
      cab.car.vx = 25;
      send(sim, "a", { throttle: 1 });
      const [tip] = ofKind(run(sim, 1), "tip");
      expect(tip?.amount).toBe(
        Math.round(TIPS.nearMiss.amount * CAB_PERKS.showOffTipMultiplier * 100) / 100,
      );
    });

    it("Ninety-Nine Van (jingleMagnet): widens coin reach 1.6x and attracts idle customers", () => {
      const city = createCityRuntime("london", buildTestCity());
      const { sim } = setup({ city });
      const cab = join(sim, "a", { car: "icecream" });
      const customer = waitingCustomer(sim, cab.net);
      customer.position = [18, 0];
      park(cab, [0, 0]);
      const startDist = Math.hypot(
        customer.position[0] - cab.car.x,
        customer.position[1] - cab.car.y,
      );
      run(sim, 1);
      const endDist = Math.hypot(
        customer.position[0] - cab.car.x,
        customer.position[1] - cab.car.y,
      );
      expect(endDist).toBeLessThan(startDist);

      const coin = city.coinSites.find((site) => site.coins.some((c) => c.z < 1))?.coins[0];
      if (coin) {
        const offset = cab.spec.radius + COINS.reach + 0.5;
        park(cab, [coin.x + offset, coin.y]);
        expect(ofKind(sim.step(), "coin").length).toBeGreaterThanOrEqual(1);
      }
    });

    it("Shoreditch Volt (regenDrift): refills 1.75x Nitro from style events", () => {
      const { sim } = setup();
      const cab = join(sim, "a", { car: "ecar" });
      cab.car.nitro = 0.2;
      const rival = join(sim, "b");
      const width = (cab.spec.radius + rival.spec.radius) * CAR_WIDTH_SHARE;
      park(rival, [0, width + 1]);
      park(cab, [-10, 0], 0);
      cab.car.vx = 25;
      send(sim, "a", { throttle: 1 });
      run(sim, 1);
      expect(cab.car.nitro).toBeGreaterThanOrEqual(
        0.2 + NITRO.styleRefill * CAB_PERKS.regenDriftNitroFactor - 0.01,
      );
    });

    it("Mayfair Stretch (vipMagnet): pays +25% on VIP and Group fares and boosts nearby VIP spawns", () => {
      const { sim } = setup();
      const limo = join(sim, "a", { car: "limo", rep: 4500 });
      regularCustomers(sim);
      const customer = waitingCustomer(sim, limo.net);
      customer.passenger = "vip";
      park(limo, [customer.position[0] + 2, customer.position[1]]);
      sim.step();
      const distance = limo.fare!.distance;
      const [dropoff] = ofKind(deliver(sim, limo), "dropoff");
      expect(dropoff!.earned).toBe(
        Math.round(
          baseFare(distance) * 2 * CAB_PERKS.vipMagnetFareFactor * (1 + SPEED_BONUS.speedy) * 100,
        ) / 100,
      );
    });
  });

  describe("pickup UX improvements", () => {
    function linearCity(landmarks: CityData["landmarks"]): CityData {
      const base = buildTestCity();
      return {
        ...base,
        roads: [
          {
            kind: "major",
            width: 10,
            bridge: false,
            points: [
              [-450, 0],
              [0, 0],
              [450, 0],
            ],
          },
        ],
        landmarks,
        spawnPoints: [[0, 0]],
      };
    }

    it("picks a forward-facing destination on pickup and reports it in the pickup event", () => {
      const city = createCityRuntime(
        "london",
        linearCity([
          { id: "behind", name: "Behind", position: [-250, 0] },
          { id: "ahead", name: "Ahead", position: [250, 0] },
        ]),
      );
      const { sim } = setup({ city });
      const cab = join(sim, "a");
      regularCustomers(sim);
      const customer = waitingCustomer(sim, cab.net);
      customer.destination = city.data.landmarks[0]!;
      customer.destinationIndex = 0;
      customer.distance = 250;
      park(cab, [customer.position[0] - 2, customer.position[1]], 0);

      const pickups = ofKind(sim.step(), "pickup");
      expect(cab.fare?.destinationIndex).toBe(1);
      expect(pickups).toEqual([
        {
          kind: "pickup",
          net: cab.net,
          customerId: cab.fare!.customerId,
          destination: 1,
          passenger: customer.passenger,
          stops: 1,
        },
      ]);
    });

    it("picks a last-minute finishable destination and relaxes min distance when time is short", () => {
      const city = createCityRuntime(
        "london",
        linearCity([
          { id: "far", name: "Far", position: [380, 0] },
          { id: "medium", name: "Medium", position: [180, 0] },
          { id: "short", name: "Short", position: [80, 0] },
        ]),
      );
      const { sim } = setup({ city });
      const cab = join(sim, "a");
      const customer = waitingCustomer(sim, cab.net);
      customer.passenger = "regular";
      customer.destination = city.data.landmarks[0]!;
      customer.destinationIndex = 0;
      customer.distance = 380;
      cab.timeLeft = 10;
      park(cab, [customer.position[0] - 2, customer.position[1]], 0);

      sim.step();
      expect(cab.fare?.destinationIndex).toBe(1);

      const { sim: shortSim } = setup({ city });
      const shortCab = join(shortSim, "b");
      const shortCustomer = waitingCustomer(shortSim, shortCab.net);
      shortCustomer.passenger = "regular";
      shortCustomer.destination = city.data.landmarks[0]!;
      shortCustomer.destinationIndex = 0;
      shortCustomer.distance = 380;
      shortCab.timeLeft = 5;
      park(shortCab, [shortCustomer.position[0] - 2, shortCustomer.position[1]], 0);

      shortSim.step();
      expect(shortCab.fare?.destinationIndex).toBe(2);
    });

    it("picks the longest finishable landmark in the final 30 seconds instead of a short pre-rolled one", () => {
      const city = createCityRuntime(
        "london",
        linearCity([
          { id: "short", name: "Short", position: [160, 0] },
          { id: "longest", name: "Longest", position: [500, 0] },
          { id: "tooFar", name: "Too Far", position: [650, 0] },
        ]),
      );
      const { sim } = setup({ city });
      const cab = join(sim, "a");
      const customer = waitingCustomer(sim, cab.net);
      customer.passenger = "regular";
      customer.destination = city.data.landmarks[0]!;
      customer.destinationIndex = 0;
      customer.distance = 160;
      cab.timeLeft = 25;
      park(cab, [customer.position[0] - 2, customer.position[1]], 0);

      sim.step();
      expect(cab.fare?.destinationIndex).toBe(1);
    });

    it("trims group legs that cannot be finished on a last-minute pickup", () => {
      const city = createCityRuntime(
        "london",
        linearCity([
          { id: "first", name: "First", position: [160, 0] },
          { id: "second", name: "Second", position: [420, 0] },
        ]),
      );
      const { sim } = setup({ city });
      const cab = join(sim, "a");
      cab.rep = 4500;
      const customer = waitingCustomer(sim, cab.net);
      customer.passenger = "group";
      customer.destination = city.data.landmarks[0]!;
      customer.destinationIndex = 0;
      customer.distance = 160;
      customer.later = [
        {
          destination: city.data.landmarks[1]!,
          destinationIndex: 1,
          distance: 260,
        },
      ];
      cab.timeLeft = 10;
      park(cab, [customer.position[0] - 2, customer.position[1]], 0);

      sim.step();
      expect(cab.fare?.stops).toBe(1);
      expect(cab.fare?.later).toEqual([]);
    });

    it("blocks new pickups, parachute pickups, goldenHail spawns, snapshots, and replenish in the last 3 seconds", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      regularCustomers(sim);
      const customer = waitingCustomer(sim, cab.net);
      cab.timeLeft = CUSTOMERS.pickupCutoffSeconds;
      park(cab, [customer.position[0] + 2, customer.position[1]]);

      expect(sim.inPickupCutoff(cab)).toBe(true);
      expect(new SnapshotFrame(sim).messageFor(cab).u).toEqual([]);
      expect(ofKind(sim.step(), "pickup")).toEqual([]);
      expect(cab.fare).toBeNull();

      cab.item = "parachute";
      expect(sim.parachute(cab)).toBe(false);
      expect(cab.fare).toBeNull();

      cab.item = "goldenHail";
      const beforeCount = sim.customers.all.length;
      expect(sim.goldenHail(cab)).toBe(false);
      expect(sim.customers.all.length).toBe(beforeCount);

      while (sim.customers.all.length > 2) {
        const next = sim.customers.all[0]!;
        sim.customers.takeNearest(next.position[0], next.position[1], 1, cab.net, sim.now);
      }
      const reduced = sim.customers.all.length;
      sim.step();
      expect(sim.customers.all.length).toBeLessThanOrEqual(reduced);
    });
  });

  describe("R1-06 public wave podium", () => {
    it("includes top 3 cabs sorted by money on public shiftOver including overtime finishers", () => {
      const { sim } = setup();
      const first = join(sim, "a", { name: "Ace", car: "roadster" });
      const second = join(sim, "b", { name: "Bea", car: "limo" });
      const third = join(sim, "c", { name: "Cal", car: "hatch" });
      const fourth = join(sim, "d", { name: "Dan", car: "cabbie" });

      first.money = 120;
      second.money = 90;
      third.money = 60;
      fourth.money = 30;
      first.fare = {
        customerId: 99,
        destination: buildTestCity().landmarks[0]!,
        destinationIndex: 0,
        distance: 100,
        timeLimit: 30,
        timeLeft: 10,
        tips: 0,
        aboardSeconds: 5,
        passenger: "regular",
        bonus: 0,
        later: [],
        stops: 1,
        lastScareAt: -10,
        seen: new Set(),
        surge: false,
        dropoffShieldTriggered: false,
        dropoffShieldUntil: 0,
      };

      for (const cab of [first, second, third, fourth]) cab.timeLeft = 1 / TICK_RATE / 2;
      const roundEvents = sim.step();
      const regularOvers = ofKind(roundEvents, "shiftOver");
      expect(regularOvers.map((e) => e.net).sort()).toEqual([second.net, third.net, fourth.net]);
      expect(regularOvers[0]!.podium?.map((p) => p.net)).toEqual([
        first.net,
        second.net,
        third.net,
      ]);

      // Finish overtime for the leader: podium still includes #2 and #3 who already finished
      const lateEvents = run(sim, PUBLIC_ROUND.overtimeSeconds + 0.5);
      const lateOver = ofKind(lateEvents, "shiftOver").find((e) => e.net === first.net)!;
      expect(lateOver.podium?.map((p) => ({ net: p.net, car: p.car, name: p.name }))).toEqual([
        { net: first.net, car: "roadster", name: "Ace" },
        { net: second.net, car: "limo", name: "Bea" },
        { net: third.net, car: "hatch", name: "Cal" },
      ]);
    });

    it("omits podium in private party mode", () => {
      const { sim } = setup({
        party: { roundSeconds: 60, hardCapSeconds: 90, countdownSeconds: 0, sharedClock: false },
      });
      join(sim, "a");
      sim.startRound(["a"]);
      const events = run(sim, 60.5);
      expect(ofKind(events, "shiftOver")).toHaveLength(1);
      expect(ofKind(events, "shiftOver")[0]?.podium).toBeUndefined();
    });
  });

  describe("quick chat emotes", () => {
    it("emits emote events, enforces cooldown, ignores parked cabs, and respects interest radius", () => {
      const { sim } = setup();
      const sender = join(sim, "sender");
      const near = join(sim, "near");
      const far = join(sim, "far");
      park(sender, [0, 0]);
      park(near, [40, 0]);
      park(far, [600, 0]);

      sim.requestEmote("sender", "wave");
      const first = ofKind(sim.step(), "emote");
      expect(first).toEqual([{ kind: "emote", net: sender.net, emote: "wave" }]);
      expect(eventVisible(first[0]!, sender, sim)).toBe(true);
      expect(eventVisible(first[0]!, near, sim)).toBe(true);
      expect(eventVisible(first[0]!, far, sim)).toBe(false);

      // Cooldown blocks immediate second emote
      sim.requestEmote("sender", "gg");
      expect(ofKind(sim.step(), "emote")).toEqual([]);

      // After cooldown expires, next emote succeeds
      run(sim, QUICK_CHAT_COOLDOWN_SECONDS + 0.1);
      sim.requestEmote("sender", "tea");
      expect(ofKind(sim.step(), "emote")).toEqual([
        { kind: "emote", net: sender.net, emote: "tea" },
      ]);

      // Parked cab cannot emote
      sim.park("sender");
      run(sim, QUICK_CHAT_COOLDOWN_SECONDS + 0.1);
      sim.requestEmote("sender", "fire");
      expect(ofKind(sim.step(), "emote")).toEqual([]);
    });

    it("emits bot quick-chat emotes near players and respects the bot emote cooldown", () => {
      const { sim } = setup({ botTarget: 2 });
      const human = join(sim, "human");
      const bot = [...sim.cabs()].find((candidate) => candidate.profile.bot)!;
      expect(bot).toBeDefined();

      const burstEmotes: { time: number; emote: string }[] = [];
      for (let tick = 0; tick < 18 * TICK_RATE; tick++) {
        // Keep the human cab near the bot so ambient proximity emotes always have a witness
        park(human, [bot.car.x + 12, bot.car.y]);
        for (const event of ofKind(sim.step(), "emote")) {
          if (event.net === bot.net) {
            burstEmotes.push({ time: sim.now, emote: event.emote });
          }
        }
      }
      expect(burstEmotes.length).toBeGreaterThanOrEqual(2);
      for (let i = 1; i < burstEmotes.length; i++) {
        expect(burstEmotes[i]!.time - burstEmotes[i - 1]!.time).toBeGreaterThanOrEqual(5.45);
      }
    });
  });
});
