import {
  PARTY,
  RECONNECT_GRACE_SECONDS,
  TICK_RATE,
  TIME_BONUS,
  WALLET,
  type ServerMessage,
} from "@taxiworld/shared";
import { describe, expect, it, vi } from "vitest";
import {
  TEST_DAY,
  buildTestCity,
  buildTestRuntime,
  profileFor,
  regularCustomers,
  seededRandom,
} from "../test/fixtures.ts";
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
import type { ShiftOutcome } from "./progress.ts";
import type { RoundResult, Simulation, SimulationOptions } from "./simulation.ts";
import { World } from "./world.ts";

const MODE = { roundSeconds: 5, hardCapSeconds: 15, countdownSeconds: 1, sharedClock: false };
const COUNTDOWN_TICKS = MODE.countdownSeconds * TICK_RATE;
const ROUND_TICKS = MODE.roundSeconds * TICK_RATE;
const HARD_CAP_TICKS = MODE.hardCapSeconds * TICK_RATE;

function party(options: Partial<SimulationOptions> = {}) {
  return setup({ party: MODE, ...options });
}

function ticks(sim: Simulation, count: number) {
  return Array.from({ length: count }, () => sim.step()).flat();
}

function round(ids: string[], options: Partial<SimulationOptions> = {}) {
  const { sim, recorded } = party(options);
  const cabs = ids.map((id) => join(sim, id));
  const go = sim.startRound(ids);
  return { sim, recorded, cabs, go };
}

function started(ids: string[], options: Partial<SimulationOptions> = {}) {
  const setup = round(ids, options);
  ticks(setup.sim, COUNTDOWN_TICKS);
  return setup;
}

function clockOut(sim: Simulation, cab: Cab) {
  cab.timeLeft = 0.001;
  return sim.step();
}

function position(cab: Cab): [number, number] {
  return [cab.car.x, cab.car.y];
}

describe("Simulation party mode", () => {
  describe("without party mode", () => {
    it("refuses to start a round", () => {
      const { sim } = setup();
      join(sim, "a");
      expect(() => sim.startRound(["a"])).toThrow();
    });

    it("has no round end", () => {
      const { sim } = setup();
      join(sim, "a");
      run(sim, 1);
      expect(sim.takeRoundEnd()).toBeNull();
    });
  });

  describe("when starting a round", () => {
    it("returns the GO tick", () => {
      const { sim } = party();
      join(sim, "a");
      ticks(sim, 7);
      expect(sim.startRound(["a"])).toBe(7 + COUNTDOWN_TICKS);
    });

    it("refuses a second start", () => {
      const { sim } = round(["a", "b"]);
      expect(() => sim.startRound(["a", "b"])).toThrow();
    });

    it("puts every human on its own spawn", () => {
      const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
      const { cabs } = round(ids, { botTarget: 12 });
      const spots = new Set(cabs.map((cab) => position(cab).join(",")));
      expect(spots.size).toBe(ids.length);
    });

    it("spreads two humans far apart", () => {
      const { cabs } = round(["a", "b"], { botTarget: 6 });
      const [a, b] = cabs.map(position);
      expect(Math.hypot(a![0] - b![0], a![1] - b![1])).toBeGreaterThan(700);
    });
  });

  describe("when waiting for GO", () => {
    it("keeps humans off shift", () => {
      const { sim, cabs } = round(["a", "b"]);
      ticks(sim, COUNTDOWN_TICKS - 1);
      expect(cabs.map((cab) => cab.onShift)).toEqual([false, false]);
    });

    it("ignores driving inputs", () => {
      const { sim, cabs } = round(["a", "b"]);
      const before = position(cabs[0]!);
      send(sim, "a", { throttle: 1 });
      ticks(sim, COUNTDOWN_TICKS);
      expect(position(cabs[0]!)).toEqual(before);
    });

    it("ignores bumps", () => {
      const { sim, cabs } = round(["a", "b"]);
      const before = position(cabs[0]!);
      park(cabs[1]!, [before[0] + 1, before[1]]);
      ticks(sim, 1);
      expect(position(cabs[0]!)).toEqual(before);
    });

    it("holds bots on their spawns", () => {
      const { sim } = round(["a", "b"], { botTarget: 4 });
      const bots = [...sim.cabs()].filter((cab) => cab.profile.bot);
      const before = bots.map(position);
      ticks(sim, COUNTDOWN_TICKS - 1);
      expect(bots.map(position)).toEqual(before);
      expect(bots.map((bot) => bot.onShift)).toEqual([false, false]);
    });
  });

  describe("when GO arrives", () => {
    it("starts every human on the same tick", () => {
      const { sim, cabs } = round(["a", "b"]);
      ticks(sim, COUNTDOWN_TICKS);
      expect(cabs.map((cab) => [cab.onShift, cab.shiftSeconds])).toEqual([
        [true, expect.closeTo(1 / TICK_RATE)],
        [true, expect.closeTo(1 / TICK_RATE)],
      ]);
      expect(cabs[0]!.timeLeft).toBeCloseTo(MODE.roundSeconds - 1 / TICK_RATE);
    });

    it("starts bots too", () => {
      const { sim } = started(["a", "b"], { botTarget: 4 });
      const bots = [...sim.cabs()].filter((cab) => cab.profile.bot);
      expect(bots.map((bot) => bot.onShift)).toEqual([true, true]);
    });

    it("lets humans drive", () => {
      const { sim, cabs } = started(["a", "b"]);
      const before = position(cabs[0]!);
      send(sim, "a", { throttle: 1 });
      run(sim, 1);
      expect(position(cabs[0]!)).not.toEqual(before);
    });
  });

  describe("when a human drops off a fare", () => {
    it("extends only that human's clock", () => {
      const { sim, cabs } = started(["a", "b"]);
      const [a, b] = cabs;
      regularCustomers(sim);
      carrying(sim, a!);
      park(a!, dropoffOf(a!));
      const dropoff = ofKind(sim.step(), "dropoff")[0]!;
      expect(dropoff.timeBonus).toBe(TIME_BONUS[dropoff.rating]);
      expect(a!.timeLeft - b!.timeLeft).toBeCloseTo(dropoff.timeBonus);
    });
  });

  describe("with a shared clock", () => {
    const SHARED = {
      ...MODE,
      hardCapSeconds: MODE.roundSeconds + PARTY.overtimeSeconds,
      sharedClock: true,
    };

    function shared(ids: string[], options: Partial<SimulationOptions> = {}) {
      return started(ids, { party: SHARED, ...options });
    }

    function toClockEnd(sim: Simulation, cab: Cab) {
      return ticks(sim, Math.round((MODE.roundSeconds - cab.shiftSeconds) * TICK_RATE));
    }

    it("adds overtime on pickup", () => {
      const { sim, cabs } = shared(["a", "b"]);
      const [a, b] = cabs;
      carrying(sim, a!);
      sim.step();
      expect(a!.timeLeft - b!.timeLeft).toBeCloseTo(PARTY.overtimeSeconds);
    });

    it("gives no time bonus on drop-off", () => {
      const { sim, cabs } = shared(["a", "b"]);
      const [a, b] = cabs;
      regularCustomers(sim);
      carrying(sim, a!);
      const dropoff = ofKind(deliver(sim, a!), "dropoff")[0]!;
      expect(dropoff).toMatchObject({ timeBonus: 0, overtimeCut: 0 });
      expect(a!.timeLeft).toBeCloseTo(b!.timeLeft);
    });

    it("takes overtime back when the fare fails", () => {
      const { sim, cabs } = shared(["a", "b"]);
      const [a, b] = cabs;
      carrying(sim, a!).timeLeft = 0.001;
      expect(ofKind(sim.step(), "fareFailed")).toHaveLength(1);
      expect(a!.timeLeft).toBeCloseTo(b!.timeLeft);
    });

    it("takes overtime back when poached", () => {
      const { sim, cabs } = shared(["a", "b"]);
      const [a, b] = cabs;
      carrying(sim, a!);
      park(b!, [a!.car.x - 20, a!.car.y]);
      sim.shockwave(b!);
      sim.step();
      expect(a!.fare).toBeNull();
      expect(a!.timeLeft).toBeCloseTo(b!.timeLeft);
    });

    it("clocks everyone out together", () => {
      const { sim, cabs } = shared(["a", "b"]);
      const events = toClockEnd(sim, cabs[0]!);
      expect(ofKind(events, "shiftOver")).toHaveLength(2);
      expect(sim.takeRoundEnd()).toMatchObject({ reason: "clock" });
    });

    describe("when carrying at the clock end", () => {
      function overtime() {
        const setup = shared(["a", "b"]);
        const [a, b] = setup.cabs;
        carrying(setup.sim, a!).timeLeft = 60;
        const events = toClockEnd(setup.sim, a!);
        return { ...setup, a: a!, b: b!, events };
      }

      it("keeps the carrier driving", () => {
        const { a, b, events } = overtime();
        expect(ofKind(events, "shiftOver").map((event) => event.net)).toEqual([b.net]);
        expect(a.onShift).toBe(true);
        expect(a.timeLeft).toBeCloseTo(PARTY.overtimeSeconds, 0);
      });

      it("cuts the overtime fare", () => {
        const { sim, a } = overtime();
        const dropoff = ofKind(deliver(sim, a), "dropoff")[0]!;
        const gross = dropoff.earned + dropoff.overtimeCut;
        expect(dropoff.overtimeCut).toBeCloseTo(gross * PARTY.overtimeFareCut, 2);
        expect(a.money).toBe(dropoff.earned);
      });

      it("clocks out after the drop-off", () => {
        const { sim, a } = overtime();
        const events = deliver(sim, a);
        expect(ofKind(events, "shiftOver").map((event) => event.net)).toEqual([a.net]);
        expect(sim.takeRoundEnd()).toMatchObject({ reason: "clock" });
      });

      it("ends a group fare without the bonus", () => {
        const { sim, a } = overtime();
        const next = 1 - a.fare!.destinationIndex;
        const leg = {
          destination: buildTestCity().landmarks[next]!,
          destinationIndex: next,
          distance: 500,
        };
        Object.assign(a.fare!, { passenger: "group", later: [leg], stops: 2 });
        const [dropoff] = ofKind(deliver(sim, a), "dropoff");
        expect(dropoff).toMatchObject({ passenger: "group", bonus: 0, stopsLeft: 0, next: null });
        expect(a.fare).toBeNull();
      });

      it("clocks out when overtime runs out", () => {
        const { sim, a } = overtime();
        const events = ticks(sim, PARTY.overtimeSeconds * TICK_RATE);
        expect(ofKind(events, "shiftOver").map((event) => event.net)).toEqual([a.net]);
        expect(sim.takeRoundEnd()).toMatchObject({ reason: "clock" });
      });
    });

    it("keeps bots on their own clocks", () => {
      const { sim } = shared(["a", "b"], { botTarget: 4 });
      const bot = [...sim.cabs()].find((cab) => cab.profile.bot)!;
      bot.timeLeft = 100;
      sim.step();
      expect(bot.timeLeft).toBeCloseTo(100 - 1 / TICK_RATE);
    });
  });

  describe("when a human clocks out", () => {
    function benched() {
      const setup = started(["a", "b", "c"]);
      const events = clockOut(setup.sim, setup.cabs[0]!);
      return { ...setup, events, cab: setup.cabs[0]! };
    }

    it("sends shiftOver and banks once", () => {
      const { sim, recorded, events, cab } = benched();
      run(sim, 1);
      expect(ofKind(events, "shiftOver").map((event) => event.net)).toEqual([cab.net]);
      expect(recorded.filter((shift) => shift.ownerId === "a")).toHaveLength(1);
    });

    it("shows the cab benched", () => {
      const { sim, cab } = benched();
      expect(sim.carView(cab)).toMatchObject({ onShift: false, parked: true });
    });

    it("does not brake traffic for a benched cab", () => {
      const { sim, cabs } = started(["a", "b", "c"]);
      const [cab] = cabs;
      const car = sim.traffic.cars[0]!;
      const { x, y, heading } = car.state;
      Object.assign(cab!.car, {
        x: x + 20 * Math.cos(heading),
        y: y + 20 * Math.sin(heading),
        heading,
      });
      car.speed = car.cruise;
      clockOut(sim, cab!);
      const start = car.speed;
      let slowest = start;
      for (let i = 0; i < 2 * TICK_RATE; i++) {
        sim.step();
        slowest = Math.min(slowest, car.speed);
      }
      expect(slowest).toBeGreaterThan(start * 0.95);
    });

    it("lands it on the ground", () => {
      const { sim, cabs } = started(["a", "b", "c"]);
      Object.assign(cabs[0]!.car, { z: 5, vx: 10 });
      clockOut(sim, cabs[0]!);
      expect(sim.carView(cabs[0]!)).toMatchObject({ z: 0, vx: 0 });
    });

    it("ignores startShift", () => {
      const { sim, cab } = benched();
      sim.startShift("a");
      run(sim, 1);
      expect(cab.onShift).toBe(false);
    });

    it("keeps the cab past the grace", () => {
      const { sim } = benched();
      run(sim, RECONNECT_GRACE_SECONDS + 1);
      expect(sim.find("a")).toBeDefined();
    });

    it("takes it out of collisions", () => {
      const { sim, cabs, cab } = benched();
      const spot = position(cab);
      park(cabs[1]!, [spot[0] + 1, spot[1]]);
      send(sim, "b", { throttle: 1 });
      run(sim, 0.5);
      expect(position(cab)).toEqual(spot);
    });

    it("takes it out of pickups", () => {
      const { sim, cab } = benched();
      const customer = sim.customers.all.find((c) => !c.carried)!;
      park(cab, [customer.position[0] + 2, customer.position[1]]);
      sim.step();
      expect(cab.fare).toBeNull();
    });

    it("takes it out of items", () => {
      const { sim, cab } = benched();
      cab.item = "juggernaut";
      sim.requestItem(cab.profile.id);
      expect(ofKind(sim.step(), "itemUsed")).toEqual([]);
      expect(sim.carView(cab).effects).toEqual([]);
    });

    it("takes it out of near misses", () => {
      const { sim, cabs, cab } = benched();
      const passer = cabs[1]!;
      carrying(sim, passer);
      const [x, y] = position(cab);
      park(passer, [x + 5, y]);
      passer.car.vx = 20;
      sim.step();
      park(passer, [x + 200, y]);
      const tips = ofKind(sim.step(), "tip").filter((tip) => tip.tip === "nearMiss");
      expect(tips).toEqual([]);
    });
  });

  describe("when a benched human disconnects", () => {
    it("leaves after the grace", () => {
      const { sim, cabs } = started(["a", "b", "c"]);
      clockOut(sim, cabs[0]!);
      sim.park("a");
      run(sim, RECONNECT_GRACE_SECONDS);
      expect(sim.find("a")).toBeUndefined();
    });

    it("stays benched when resumed", () => {
      const { sim, cabs } = started(["a", "b", "c"]);
      clockOut(sim, cabs[0]!);
      sim.park("a");
      sim.resume("a");
      run(sim, RECONNECT_GRACE_SECONDS + 1);
      expect(sim.carView(cabs[0]!)).toMatchObject({ onShift: false, parked: true });
    });
  });

  describe("when a bot clocks out", () => {
    it("restarts its shift", () => {
      const { sim } = started(["a", "b"], { botTarget: 3 });
      const bot = [...sim.cabs()].find((cab) => cab.profile.bot)!;
      bot.timeLeft = 0.001;
      ticks(sim, 2);
      expect(bot.onShift).toBe(true);
    });
  });

  describe("when every human clocks out", () => {
    it("ends the round on the clock", () => {
      const { sim } = started(["a", "b"], { botTarget: 4 });
      ticks(sim, ROUND_TICKS);
      expect(sim.takeRoundEnd()).toMatchObject({
        reason: "clock",
        standings: [{ id: "a" }, { id: "b" }],
      });
    });

    it("returns the result only once", () => {
      const { sim } = started(["a", "b"]);
      ticks(sim, ROUND_TICKS);
      sim.takeRoundEnd();
      ticks(sim, 1);
      expect(sim.takeRoundEnd()).toBeNull();
    });

    it("waits for the last human", () => {
      const { sim, cabs } = started(["a", "b"]);
      cabs[1]!.timeLeft = 99;
      ticks(sim, ROUND_TICKS);
      expect(sim.takeRoundEnd()).toBeNull();
    });
  });

  describe("when the hard cap is reached", () => {
    function capped() {
      const setup = started(["a", "b"]);
      for (const cab of setup.cabs) cab.timeLeft = 99;
      const before = ticks(setup.sim, HARD_CAP_TICKS - 1);
      return { ...setup, before };
    }

    it("ends on the cap tick exactly", () => {
      const { sim, go } = capped();
      expect(sim.takeRoundEnd()).toBeNull();
      sim.step();
      expect(sim.tick).toBe(go + HARD_CAP_TICKS);
      expect(sim.takeRoundEnd()).toMatchObject({ reason: "hardCap" });
    });

    it("banks humans still on shift", () => {
      const { sim, recorded, cabs } = capped();
      cabs[0]!.money = 12;
      const events = sim.step();
      expect(ofKind(events, "shiftOver")).toHaveLength(2);
      expect(recorded.map((shift) => [shift.ownerId, shift.money])).toEqual([
        ["a", 12],
        ["b", 0],
      ]);
    });
  });

  describe("when humans leave", () => {
    it("abandons below the minimum", () => {
      const { sim, recorded, cabs } = started(["a", "b", "c"]);
      cabs[2]!.money = 7;
      sim.leave("a");
      expect(sim.takeRoundEnd()).toBeNull();
      sim.leave("b");
      expect(sim.takeRoundEnd()).toMatchObject({ reason: "abandoned" });
      expect(recorded.map((shift) => shift.ownerId)).toEqual(["a", "b", "c"]);
      expect(cabs[2]!.onShift).toBe(false);
    });

    it("abandons when a driver leaves", () => {
      const { sim } = started(["a", "b"]);
      sim.leave("a");
      expect(sim.takeRoundEnd()).toMatchObject({ reason: "abandoned" });
    });

    describe("with a finished leaver", () => {
      it("lets the other drive to the clock", () => {
        const { sim, cabs } = started(["a", "b"]);
        clockOut(sim, cabs[0]!);
        sim.leave("a");
        expect(sim.takeRoundEnd()).toBeNull();
        expect(cabs[1]!.onShift).toBe(true);
        clockOut(sim, cabs[1]!);
        expect(sim.takeRoundEnd()).toMatchObject({ reason: "clock" });
      });
    });

    it("abandons before GO", () => {
      const { sim } = round(["a", "b"]);
      sim.leave("b");
      expect(sim.takeRoundEnd()).toMatchObject({ reason: "abandoned" });
    });

    it("keeps the leaver in the standings", () => {
      const { sim, cabs } = started(["a", "b", "c"]);
      cabs[0]!.money = 30;
      sim.leave("a");
      ticks(sim, ROUND_TICKS);
      expect(sim.takeRoundEnd()?.standings[0]).toMatchObject({ id: "a", money: 30 });
    });

    it("ends the round only once", () => {
      const { sim } = started(["a", "b", "c"]);
      ticks(sim, ROUND_TICKS);
      expect(sim.takeRoundEnd()?.reason).toBe("clock");
      sim.leave("a");
      sim.leave("b");
      expect(sim.takeRoundEnd()).toBeNull();
    });
  });

  describe("with ranked standings", () => {
    it("sorts by money, fares, then id", () => {
      const { sim, cabs } = started(["d", "c", "b", "a"]);
      const money = { a: 10, b: 20, c: 10, d: 10 };
      const fares = { a: 1, b: 0, c: 2, d: 2 };
      for (const cab of cabs) {
        const id = cab.profile.id as keyof typeof money;
        cab.money = money[id];
        cab.stats.fares = fares[id];
      }
      ticks(sim, ROUND_TICKS);
      const standings = sim.takeRoundEnd()!.standings;
      expect(standings.map((row) => row.id)).toEqual(["b", "c", "d", "a"]);
      expect(standings[0]).toEqual({ id: "b", money: 20, fares: 0, grade: "E" });
    });

    it("leaves bots out", () => {
      const { sim } = started(["a", "b"], { botTarget: 5 });
      ticks(sim, ROUND_TICKS);
      expect(sim.takeRoundEnd()!.standings.map((row) => row.id)).toEqual(["a", "b"]);
    });
  });

  describe("when banking a party shift", () => {
    it("marks it party without placement", () => {
      const ids = ["a", "b", "c", "d", "e"];
      const { sim, recorded, cabs } = started(ids);
      cabs[0]!.money = 50;
      cabs[0]!.stats.fares = 1;
      ticks(sim, ROUND_TICKS);
      const top = recorded.find((shift) => shift.ownerId === "a")!;
      expect(top).toMatchObject({ party: true, rank: 1, ranked: 5 });
      expect(top.payout).toBe(WALLET.gradePayout[top.grade]);
    });
  });
});

describe("World party round", () => {
  function recorder() {
    const messages: ServerMessage[] = [];
    return { messages, client: { send: (message: ServerMessage) => messages.push(message) } };
  }

  function partyWorld(recorded: ShiftOutcome[] = [], ids = ["a", "b"]) {
    const ends: { result: RoundResult; sent: number }[] = [];
    let empties = 0;
    const a = recorder();
    const world = new World(
      "party",
      buildTestRuntime(),
      TEST_DAY,
      { record: (shift) => recorded.push(shift) },
      {
        botTarget: 3,
        random: seededRandom(),
        party: MODE,
        onRoundEnd: (_world, result) => ends.push({ result, sent: a.messages.length }),
        onEmpty: () => empties++,
      },
    );
    world.add(profileFor(ids[0]!), a.client);
    for (const id of ids.slice(1)) world.add(profileFor(id), recorder().client);
    world.simulation.startRound(ids);
    return { world, a, ends, empties: () => empties };
  }

  function steps(world: World, count: number) {
    for (let i = 0; i < count; i++) world.step();
  }

  function keepDriving(world: World) {
    for (const cab of world.simulation.cabs()) cab.timeLeft = 99;
  }

  it("plays a round to its end", () => {
    const { world, a, ends } = partyWorld();
    const net = world.simulation.find("a")!.net;
    steps(world, COUNTDOWN_TICKS + ROUND_TICKS + 30);
    expect(ends).toHaveLength(1);
    expect(ends[0]!.result).toMatchObject({
      reason: "clock",
      standings: [{ id: "a" }, { id: "b" }],
    });
    const delivered = a.messages.slice(0, ends[0]!.sent);
    const events = delivered.flatMap((m) => (m.t === "events" ? m.events : []));
    expect(ofKind(events, "shiftOver").map((event) => event.net)).toContain(net);
  });

  it("stops stepping once stopped on end", () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const a = recorder();
    const world = new World(
      "party",
      buildTestRuntime(),
      TEST_DAY,
      { record: () => {} },
      { party: MODE, onRoundEnd: (ended) => ended.stop() },
    );
    world.add(profileFor("a"), a.client);
    world.add(profileFor("b"), recorder().client);
    world.simulation.startRound(["a", "b"]);
    vi.spyOn(world.simulation, "takeRoundEnd").mockReturnValueOnce({
      reason: "clock",
      standings: [],
    });
    const step = vi.spyOn(world.simulation, "step");
    world.start();
    now = 1000;
    vi.advanceTimersByTime(1000 / TICK_RATE);
    expect(step).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("ignores startShift messages", () => {
    const { world } = partyWorld();
    world.handle("a", { t: "startShift" });
    steps(world, COUNTDOWN_TICKS - 1);
    expect(world.simulation.find("a")!.onShift).toBe(false);
  });

  it("skips onEmpty on the end tick", () => {
    const { world, ends, empties } = partyWorld();
    steps(world, COUNTDOWN_TICKS);
    keepDriving(world);
    world.disconnect("a");
    world.disconnect("b");
    steps(world, RECONNECT_GRACE_SECONDS * TICK_RATE);
    expect([ends.length, empties()]).toEqual([1, 0]);
    world.step();
    expect(empties()).toBe(1);
  });

  describe("when a driver returns within the grace", () => {
    it("resumes with the clock still running", () => {
      const { world } = partyWorld();
      steps(world, COUNTDOWN_TICKS);
      world.disconnect("a");
      steps(world, 2 * TICK_RATE);
      const back = recorder();
      world.add(profileFor("a"), back.client);
      expect(back.messages[0]).toMatchObject({ t: "welcome", resumed: true });
      expect(world.simulation.find("a")).toMatchObject({
        onShift: true,
        parked: false,
        timeLeft: expect.closeTo(MODE.roundSeconds - 2 - 1 / TICK_RATE),
      });
    });
  });

  describe("when a driver stays away", () => {
    it("banks and keeps the standing", () => {
      const recorded: ShiftOutcome[] = [];
      const { world, ends } = partyWorld(recorded, ["a", "b", "c"]);
      steps(world, COUNTDOWN_TICKS);
      keepDriving(world);
      world.simulation.find("a")!.money = 25;
      world.disconnect("a");
      steps(world, RECONNECT_GRACE_SECONDS * TICK_RATE);
      expect(recorded).toEqual([expect.objectContaining({ ownerId: "a", money: 25, party: true })]);
      expect(world.simulation.find("a")).toBeUndefined();
      for (const cab of world.simulation.cabs()) cab.timeLeft = 0.001;
      world.step();
      expect(ends[0]?.result).toMatchObject({ reason: "clock" });
      expect(ends[0]?.result.standings[0]).toMatchObject({ id: "a", money: 25 });
    });
  });
});
