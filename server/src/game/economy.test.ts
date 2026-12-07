import {
  encodeBuild,
  CARS,
  COSMETICS,
  MISSIONS,
  NITRO,
  TICK_DT,
  TICK_RATE,
  WALLET,
  shiftPayout,
  type GameEvent,
  type Platform,
} from "@taxiworld/shared";
import { describe, expect, it, vi } from "vitest";
import { regularCustomers } from "../test/fixtures.ts";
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
} from "../test/simulation.ts";
import type { Cab } from "./cab.ts";
import type { AdBonusIssuer } from "./progress.ts";
import type { Simulation, SimulationOptions } from "./simulation.ts";

function finish(sim: Simulation, cab: Cab): GameEvent[] {
  cab.fare = null;
  cab.timeLeft = TICK_DT / 2;
  return sim.step();
}

function passNear(sim: Simulation, cab: Cab): { events: GameEvent[]; nitroBeforeTip: number } {
  park(join(sim, "b"), [0, 6]);
  park(cab, [-40, 0]);
  cab.car.vx = 25;
  send(sim, cab.profile.id, { throttle: 1 });
  const events: GameEvent[] = [];
  let nitroBeforeTip = cab.car.nitro;
  for (let i = 0; i < 80 && ofKind(events, "tip").length === 0; i++) {
    nitroBeforeTip = cab.car.nitro;
    events.push(...sim.step());
  }
  return { events, nitroBeforeTip };
}

function ram(sim: Simulation, attacker: Cab, victim: Cab): GameEvent[] {
  park(victim, [0, 0]);
  park(attacker, [-4.3, 0]);
  attacker.car.vx = 15;
  return sim.step();
}

describe("shift economy", () => {
  describe("with a tuned loadout", () => {
    it("simulates the tuned spec", () => {
      const { sim } = setup();
      const cab = join(sim, "a", { loadout: { tuning: { engine: "longGears" }, cosmetics: {} } });
      expect(cab.spec.maxSpeed).toBeGreaterThan(CARS.cabbie.maxSpeed);
    });

    it("shows cosmetics in the roster", () => {
      const { sim } = setup();
      const cosmetics = { paint: COSMETICS.paintRacingGreen.id, horn: COSMETICS.hornDuck.id };
      const cab = join(sim, "a", { loadout: { tuning: {}, cosmetics } });
      const build = encodeBuild({ body: "hackney", cosmetics, plate: undefined });
      expect(ofKind(sim.step(), "joined")[0]!.player).toMatchObject({ net: cab.net, build });
      expect(sim.roster()[0]).toMatchObject({ build });
    });
  });

  describe("nitro", () => {
    it("refills on a tip", () => {
      const { sim } = setup();
      regularCustomers(sim);
      const cab = join(sim, "a");
      pickUp(sim, cab);
      cab.car.nitro = 0.2;
      const { events, nitroBeforeTip } = passNear(sim, cab);
      expect(ofKind(events, "tip")).toHaveLength(1);
      const regen = NITRO.regenPerSecond * TICK_DT;
      expect(cab.car.nitro).toBeCloseTo(nitroBeforeTip + regen + NITRO.styleRefill, 6);
      expect(sim.selfState(cab).nitro).toBe(cab.car.nitro);
    });

    it("caps at full", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      pickUp(sim, cab);
      cab.car.nitro = 0.99;
      passNear(sim, cab);
      expect(cab.car.nitro).toBe(1);
    });
  });

  describe("missions", () => {
    function onMission(sim: Simulation): Cab {
      const cab = join(sim, "a");
      cab.mission = { goal: MISSIONS.find((goal) => goal.id === "m-fares-3")!, done: false };
      return cab;
    }

    it("gives every human a mission", () => {
      const { sim } = setup();
      expect(sim.selfState(join(sim, "a")).mission).toMatchObject({ progress: 0, done: false });
    });

    it("tracks progress on the HUD", () => {
      const { sim } = setup();
      const cab = onMission(sim);
      regularCustomers(sim);
      pickUp(sim, cab);
      deliver(sim, cab);
      expect(sim.selfState(cab).mission).toEqual({
        id: "m-fares-3",
        text: "Deliver 3 passengers",
        progress: 1,
        target: 3,
        reward: 10,
        done: false,
      });
    });

    it("pays once when the target is hit", () => {
      const { sim } = setup();
      const cab = onMission(sim);
      const events: GameEvent[] = [];
      for (let fare = 0; fare < 4; fare++) {
        regularCustomers(sim);
        pickUp(sim, cab);
        events.push(...deliver(sim, cab));
      }
      expect(ofKind(events, "missionDone")).toEqual([
        { kind: "missionDone", net: cab.net, mission: "m-fares-3", reward: 10 },
      ]);
      expect(sim.selfState(cab)).toMatchObject({ wallet: 10, mission: { done: true } });
    });
  });

  describe("shift stats", () => {
    it("counts fares, tips and poaches", () => {
      const { sim, recorded } = setup();
      const cab = join(sim, "a");
      const victim = join(sim, "v");
      victim.timeLeft = 999;
      const events: GameEvent[] = [];
      regularCustomers(sim);
      pickUp(sim, cab);
      events.push(...passNear(sim, cab).events);
      events.push(...deliver(sim, cab));
      regularCustomers(sim);
      const late = pickUp(sim, cab);
      late.timeLeft = late.timeLimit * 0.05;
      events.push(...deliver(sim, cab));
      regularCustomers(sim);
      carrying(sim, victim);
      events.push(...ram(sim, cab, victim));
      events.push(...finish(sim, cab));
      const tips = ofKind(events, "tip").filter((tip) => tip.net === cab.net);
      const poaches = ofKind(events, "poach");
      expect(tips.map((tip) => tip.tip)).toEqual(["nearMiss"]);
      expect(poaches).toHaveLength(1);
      const tipMoney = [...tips.map((tip) => tip.amount), poaches[0]!.tip].reduce(
        (sum, amount) => sum + amount,
      );
      expect(recorded[0]!.stats).toMatchObject({
        fares: 2,
        speedy: 1,
        poaches: 1,
        closeShaves: 1,
        tips: 2,
        tipMoney: expect.closeTo(tipMoney, 2),
        money: recorded[0]!.money,
      });
      expect(recorded[0]).toMatchObject({ fares: 2, poaches: 1 });
    });
  });

  describe("when a shift is banked", () => {
    it("records a paid outcome", () => {
      const { sim, recorded } = setup();
      const cab = join(sim, "a", { car: "roadster" });
      regularCustomers(sim);
      pickUp(sim, cab);
      deliver(sim, cab);
      const [over] = ofKind(finish(sim, cab), "shiftOver");
      const outcome = recorded[0]!;
      expect(outcome).toMatchObject({
        ownerId: "a",
        guest: false,
        city: "london",
        car: "roadster",
        money: cab.money,
        fares: 1,
        rank: 1,
        ranked: 1,
        sessionShift: 1,
        walletEarned: 0,
        playedAt: expect.any(Date),
      });
      expect(outcome.payout).toBe(shiftPayout(outcome.grade, 1, 1, 1));
      expect(outcome.payout).toBeGreaterThan(0);
      expect(over).toMatchObject({ payout: outcome.payout, walletEarned: 0 });
    });

    it("records a guest's shift", () => {
      const { sim, recorded } = setup();
      finish(sim, join(sim, "a", { guest: true }));
      expect(recorded).toEqual([expect.objectContaining({ ownerId: "a", guest: true })]);
    });

    it("records an empty shift without pay", () => {
      const { sim, recorded } = setup();
      finish(sim, join(sim, "a"));
      expect(recorded).toEqual([expect.objectContaining({ money: 0, fares: 0, payout: 0 })]);
    });

    it("never records a bot", () => {
      const { sim, recorded } = setup();
      finish(sim, join(sim, "bot-1", { bot: true }));
      expect(recorded).toEqual([]);
    });

    it("records a cab that leaves mid-shift", () => {
      const { sim, recorded } = setup();
      join(sim, "a");
      sim.leave("a");
      expect(recorded).toEqual([expect.objectContaining({ ownerId: "a", rank: 1, ranked: 1 })]);
    });

    describe("with enough cabs for placement", () => {
      function leaderOfFive(sim: Simulation): Cab {
        const cab = join(sim, "a");
        for (const id of ["b", "c", "d", "e"]) join(sim, id).timeLeft = 999;
        regularCustomers(sim);
        pickUp(sim, cab);
        deliver(sim, cab);
        return cab;
      }

      it("pays placement at the clock", () => {
        const { sim, recorded } = setup();
        finish(sim, leaderOfFive(sim));
        const [outcome] = recorded;
        expect(outcome).toMatchObject({ rank: 1, ranked: 5 });
        expect(outcome!.payout).toBe(
          WALLET.gradePayout[outcome!.grade] + WALLET.placementPayout[0].coins,
        );
      });

      it("withholds placement on leaving", () => {
        const { sim, recorded } = setup();
        leaderOfFive(sim);
        sim.leave("a");
        const [outcome] = recorded;
        expect(outcome).toMatchObject({ rank: 1, ranked: 5 });
        expect(outcome!.payout).toBe(WALLET.gradePayout[outcome!.grade]);
      });
    });

    it("numbers shifts within the session", () => {
      const { sim, recorded } = setup();
      const cab = join(sim, "a");
      finish(sim, cab);
      sim.startShift("a");
      finish(sim, cab);
      expect(recorded.map((outcome) => outcome.sessionShift)).toEqual([1, 2]);
    });

    it("resets the wallet for the next shift", () => {
      const { sim } = setup();
      const cab = join(sim, "a");
      cab.wallet = 7;
      finish(sim, cab);
      sim.startShift("a");
      expect(sim.selfState(cab)).toMatchObject({ wallet: 0 });
    });
  });

  describe("metrics", () => {
    it("counts a contested pickup", () => {
      const { sim, recorded } = setup();
      const cab = join(sim, "a");
      const rival = join(sim, "b");
      const [x, y] = waitingCustomer(sim, cab.net).position;
      park(rival, [x, y + 40]);
      pickUp(sim, cab);
      finish(sim, cab);
      expect(rival.fare).toBeNull();
      expect(recorded[0]!.metrics.contestedPickups).toBe(1);
    });

    it("ignores a rival far away", () => {
      const { sim, recorded } = setup();
      const cab = join(sim, "a");
      park(join(sim, "b"), [900, 900]);
      pickUp(sim, cab);
      finish(sim, cab);
      expect(recorded[0]!.metrics.contestedPickups).toBe(0);
    });

    it("times carrying and samples the crowd", () => {
      const { sim, recorded } = setup();
      const cab = join(sim, "a");
      const neighbour = join(sim, "b");
      neighbour.timeLeft = 999;
      pickUp(sim, cab);
      park(neighbour, [cab.car.x + 50, cab.car.y]);
      cab.fare!.timeLeft = 999;
      run(sim, 3);
      finish(sim, cab);
      expect(recorded[0]!.metrics).toEqual({
        carryingSeconds: expect.closeTo(3 + 2 * TICK_DT, 1),
        contestedPickups: expect.any(Number),
        crowdAvg: 1,
      });
    });
  });

  describe("ad bonus", () => {
    const PARTY_MODE = {
      roundSeconds: 5,
      hardCapSeconds: 15,
      countdownSeconds: 1,
      sharedClock: false,
    };

    function bonusSetup(options: Partial<SimulationOptions> = {}) {
      const adBonus = { issue: vi.fn<AdBonusIssuer["issue"]>(() => "claim-token") };
      return { ...setup({ adBonus, ...options }), adBonus };
    }

    function earner(sim: Simulation, platform: Platform = "crazygames"): Cab {
      const cab = join(sim, "a", { platform });
      cab.wallet = 7;
      return cab;
    }

    it("offers a portal cab with earnings", () => {
      const { sim, recorded, adBonus } = bonusSetup();
      const [over] = ofKind(finish(sim, earner(sim)), "shiftOver");
      expect(over).toMatchObject({ bonus: "claim-token" });
      expect(adBonus.issue).toHaveBeenCalledExactlyOnceWith(recorded[0]);
    });

    it("offers a Poki cab with earnings", () => {
      const { sim, adBonus } = bonusSetup();
      const [over] = ofKind(finish(sim, earner(sim, "poki")), "shiftOver");
      expect(over).toMatchObject({ bonus: "claim-token" });
      expect(adBonus.issue).toHaveBeenCalledOnce();
    });

    it("never offers a web cab", () => {
      const { sim, adBonus } = bonusSetup();
      const [over] = ofKind(finish(sim, earner(sim, "web")), "shiftOver");
      expect(over).not.toHaveProperty("bonus");
      expect(adBonus.issue).not.toHaveBeenCalled();
    });

    it("never offers an empty shift", () => {
      const { sim, adBonus } = bonusSetup();
      const [over] = ofKind(finish(sim, join(sim, "a", { platform: "crazygames" })), "shiftOver");
      expect(over).not.toHaveProperty("bonus");
      expect(adBonus.issue).not.toHaveBeenCalled();
    });

    it("never offers a party shift", () => {
      const { sim, adBonus } = bonusSetup({ party: PARTY_MODE });
      const cab = earner(sim);
      sim.startRound(["a"]);
      run(sim, PARTY_MODE.countdownSeconds + 2 / TICK_RATE);
      const [over] = ofKind(finish(sim, cab), "shiftOver");
      expect(over).toBeDefined();
      expect(over).not.toHaveProperty("bonus");
      expect(adBonus.issue).not.toHaveBeenCalled();
    });

    it("never offers without an issuer", () => {
      const { sim } = setup();
      const [over] = ofKind(finish(sim, earner(sim)), "shiftOver");
      expect(over).not.toHaveProperty("bonus");
    });

    it("never offers a cab that leaves", () => {
      const { sim, adBonus } = bonusSetup();
      earner(sim);
      sim.leave("a");
      expect(adBonus.issue).not.toHaveBeenCalled();
    });
  });
});
