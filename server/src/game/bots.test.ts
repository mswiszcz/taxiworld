import { readFile } from "node:fs/promises";
import {
  BASH,
  TICK_RATE,
  WORLD_BOT_FILL,
  applyDistrict,
  type CityData,
  type DriveInput,
  type GameEvent,
  type Vec2,
} from "@taxiworld/shared";
import { describe, expect, it, vi } from "vitest";
import { BotPilot, botAcceptsFarOrb, botAcceptsFarSurge, isHunterBot } from "./bots.ts";
import type { Cab } from "./cab.ts";
import type { Customer } from "./customers.ts";
import { createCityRuntime, Simulation } from "./simulation.ts";
import { buildTestCity, buildTestRuntime, seededRandom } from "../test/fixtures.ts";
import {
  carrying,
  dropoffOf,
  join,
  ofKind,
  park,
  run,
  setup,
  waitingCustomer,
} from "../test/simulation.ts";
import { openFare } from "./fares.ts";

const ORBIT_WINDOW_SECONDS = 12;
const ORBIT_TURN = Math.PI * 4;
const ORBIT_SPREAD = 60;

class OrbitWatch {
  private readonly turns: number[] = [];
  private readonly xs: number[] = [];
  private readonly ys: number[] = [];
  private heading: number;
  orbitTicks = 0;

  constructor(private readonly cab: Cab) {
    this.heading = cab.car.heading;
  }

  sample(): void {
    const { x, y, heading } = this.cab.car;
    const turn = heading - this.heading;
    this.turns.push(Math.atan2(Math.sin(turn), Math.cos(turn)));
    this.xs.push(x);
    this.ys.push(y);
    this.heading = heading;
    if (this.turns.length > ORBIT_WINDOW_SECONDS * TICK_RATE) {
      this.turns.shift();
      this.xs.shift();
      this.ys.shift();
    }
    const turned = Math.abs(this.turns.reduce((sum, value) => sum + value, 0));
    const spread = Math.hypot(
      Math.max(...this.xs) - Math.min(...this.xs),
      Math.max(...this.ys) - Math.min(...this.ys),
    );
    if (turned > ORBIT_TURN && spread < ORBIT_SPREAD) this.orbitTicks++;
  }
}

function inputWithFare(place: (cab: Cab, dropoff: Vec2) => void): DriveInput {
  const { sim } = setup({ botTarget: 1 });
  const [bot] = [...sim.cabs()];
  carrying(sim, bot!);
  place(bot!, dropoffOf(bot!));
  const { graph, dropoffs } = buildTestRuntime();
  const world = {
    now: 0,
    graph,
    dropoffs,
    customers: [],
    cabs: () => [bot!],
    takePlanSlot: () => true,
  };
  return new BotPilot(seededRandom()).decide(bot!, world, 1 / 30).input;
}

const walledBlock = {
  height: 20,
  base: 0,
  footprint: [
    [20, -120],
    [60, -120],
    [60, -80],
    [20, -80],
  ] satisfies Vec2[],
};

describe("bots", () => {
  it("fills the world up to the target", () => {
    const { sim } = setup({ botTarget: 3 });
    const bots = [...sim.cabs()].filter((cab) => cab.profile.bot);
    expect(bots).toHaveLength(3);
    expect(sim.roster().every((entry) => entry.bot)).toBe(true);
  });

  it("makes room for each human", () => {
    const { sim } = setup({ botTarget: 3 });
    join(sim, "a");
    join(sim, "b");
    expect(sim.roster().filter((entry) => entry.bot)).toHaveLength(1);
  });

  it("returns when a human leaves", () => {
    const { sim } = setup({ botTarget: 3 });
    join(sim, "a");
    sim.leave("a");
    expect(sim.roster().filter((entry) => entry.bot)).toHaveLength(3);
  });

  it("picks up and delivers a fare", () => {
    const { sim, recorded } = setup({ botTarget: 1 });
    const [bot] = [...sim.cabs()];
    const events = run(sim, 120);
    expect(ofKind(events, "pickup").some((event) => event.net === bot!.net)).toBe(true);
    expect(ofKind(events, "dropoff").some((event) => event.net === bot!.net)).toBe(true);
    expect(recorded).toEqual([]);
  });

  describe("with a landmark inside a building", () => {
    it("delivers the fare at the kerb", () => {
      const city = buildTestCity();
      city.buildings = [walledBlock];
      city.landmarks = [{ id: "hall", name: "Hall", position: [40, -100] }];
      const { sim } = setup({ botTarget: 1, city: createCityRuntime("london", city) });
      const [bot] = [...sim.cabs()];
      const events = run(sim, 120);
      expect(ofKind(events, "dropoff").some((event) => event.net === bot!.net)).toBe(true);
    });
  });

  it("leaves a customer reserved for another", () => {
    const { sim } = setup({ botTarget: 1 });
    const [bot] = [...sim.cabs()];
    sim.customers.trim(0, [], 0, 0);
    const reserved = sim.customers.release({
      destination: buildTestCity().landmarks[0]!,
      destinationIndex: 0,
      distance: 500,
      passenger: "regular",
      later: [],
      carried: { timeLimit: 60, timeLeft: 60 },
      position: [bot!.car.x + 3, bot!.car.y],
      reservedFor: 99,
      reservedUntil: 1000,
    });
    park(bot!, [bot!.car.x, bot!.car.y]);
    const taken = ofKind(run(sim, 10), "pickup").map((event) => event.customerId);
    expect(taken).not.toContain(reserved.id);
  });

  describe("with a customer just ahead", () => {
    function throttleFor(reservedFor: number | null): number {
      const { sim } = setup({ botTarget: 1 });
      const [bot] = [...sim.cabs()];
      park(bot!, [0, -300]);
      const customer = {
        ...sim.customers.release({
          destination: buildTestCity().landmarks[0]!,
          destinationIndex: 0,
          distance: 500,
          passenger: "regular",
          later: [],
          carried: { timeLimit: 60, timeLeft: 60 },
          position: [3, -300],
          reservedFor: 0,
          reservedUntil: 0,
        }),
        reservedFor,
        reservedUntil: 1000,
      } satisfies Customer;
      const { graph, dropoffs } = buildTestRuntime();
      const world = {
        now: 0,
        graph,
        dropoffs,
        customers: [customer],
        cabs: () => [bot!],
        takePlanSlot: () => true,
      };
      return new BotPilot(seededRandom()).decide(bot!, world, 1 / 30).input.throttle;
    }

    it("stops for a free one", () => {
      expect(throttleFor(null)).toBe(0);
    });

    it("drives past one reserved for another", () => {
      expect(throttleFor(99)).not.toBe(0);
    });
  });

  describe("with a group fare", () => {
    it("heads for the next stop when the leg changes", () => {
      const { sim } = setup({ botTarget: 1 });
      const [bot] = [...sim.cabs()];
      const { graph, dropoffs } = buildTestRuntime();
      const fare = openFare(waitingCustomer(sim), () => 60);
      bot!.fare = fare;
      park(bot!, [0, 50]);
      const path = vi.spyOn(graph, "path");
      const world = {
        now: 0,
        graph,
        dropoffs,
        customers: [],
        cabs: () => [bot!],
        takePlanSlot: () => true,
      };
      const pilot = new BotPilot(seededRandom());
      pilot.decide(bot!, world, 1 / 30);
      fare.destinationIndex = 1 - fare.destinationIndex;
      pilot.decide(bot!, world, 1 / 30);
      expect(path).toHaveBeenLastCalledWith(expect.anything(), dropoffs[fare.destinationIndex]);
    });
  });

  describe("with a customer chosen", () => {
    function decisions(first: Vec2, second: Vec2): number[] {
      const { sim } = setup({ botTarget: 1 });
      const [bot] = [...sim.cabs()];
      park(bot!, [0, -300]);
      const waitingAt = (position: Vec2) =>
        sim.customers.release({
          destination: buildTestCity().landmarks[0]!,
          destinationIndex: 0,
          distance: 500,
          passenger: "regular",
          later: [],
          carried: { timeLimit: 60, timeLeft: 60 },
          position,
          reservedFor: 0,
          reservedUntil: 0,
        });
      const { graph, dropoffs } = buildTestRuntime();
      const world = {
        now: 0,
        graph,
        dropoffs,
        customers: [waitingAt(first)],
        cabs: () => [bot!],
        takePlanSlot: () => true,
      };
      const pilot = new BotPilot(seededRandom());
      const before = pilot.decide(bot!, world, 1 / 30).input.throttle;
      const later = { ...world, now: 2, customers: [...world.customers, waitingAt(second)] };
      return [before, pilot.decide(bot!, later, 1 / 30).input.throttle];
    }

    it("keeps it when another is a little nearer", () => {
      expect(decisions([60, -300], [-50, -300])).toEqual([1, 1]);
    });

    it("turns round for one much nearer", () => {
      expect(decisions([60, -300], [-20, -300])).toEqual([1, -1]);
    });
  });

  describe("with a fare aboard", () => {
    it("brakes before the last stretch", () => {
      const input = inputWithFare((bot, [x, y]) => {
        park(bot, [x, y - 20], Math.PI / 2);
        bot.car.vy = 30;
      });
      expect(input.throttle).toBe(-1);
    });

    it("brakes a backward roll at the drop-off", () => {
      const input = inputWithFare((bot, [x, y]) => {
        park(bot, [x + 2, y], Math.PI / 2);
        bot.car.vy = -6;
      });
      expect(input.throttle).toBe(1);
    });
  });

  describe("with a chase target nearby", () => {
    function chaseInput(passenger: string): DriveInput {
      const { sim } = setup({ botTarget: 1 });
      const [bot] = [...sim.cabs()];
      const victim = join(sim, "victim");
      const fare = carrying(sim, victim);
      fare.passenger = passenger as typeof fare.passenger;
      park(bot!, [0, -300]);
      park(victim, [30, -300]);
      const { graph, dropoffs } = buildTestRuntime();
      const world = {
        now: 0,
        graph,
        dropoffs,
        customers: [],
        crownNet: null,
        cabs: () => [bot!, victim],
        takePlanSlot: () => true,
      };
      return new BotPilot(seededRandom()).decide(bot!, world, 1 / 30).input;
    }

    it("burns nitro chasing a VIP carrier", () => {
      expect(chaseInput("vip").nitro).toBe(true);
    });

    it("leaves a regular carrier alone", () => {
      expect(chaseInput("regular").nitro).toBe(false);
    });
  });

  describe("with a chaos orb", () => {
    it("abandons an orb whose off-road approach is blocked", () => {
      const { sim } = setup({ botTarget: 1 });
      const [bot] = [...sim.cabs()];
      park(bot!, [0, -300]);
      const { graph, dropoffs } = buildTestRuntime();
      vi.spyOn(graph, "isClear").mockReturnValue(false);
      const orbSpot: Vec2 = [120, -240];
      const roadCustomer: Customer = {
        ...waitingCustomer(sim),
        position: [60, -300],
      };
      const pilot = new BotPilot(seededRandom());

      // First tick plans toward chaosOrb, sees approachBlocked, and marks it unreachable
      pilot.decide(
        bot!,
        {
          now: 0,
          graph,
          dropoffs,
          customers: [roadCustomer],
          chaosOrb: { position: orbSpot, live: true },
          cabs: () => [bot!],
          takePlanSlot: () => true,
        },
        1 / 30,
      );

      // Next tick switches away from the blocked orb instead of orbiting around it
      const next = pilot.decide(
        bot!,
        {
          now: 1 / 30,
          graph,
          dropoffs,
          customers: [roadCustomer],
          chaosOrb: { position: orbSpot, live: true },
          cabs: () => [bot!],
          takePlanSlot: () => true,
        },
        1 / 30,
      );
      expect(next.input.nitro).toBe(false);
    });

    it("brakes on approach to a telegraphing orb", () => {
      const { sim } = setup({ botTarget: 1 });
      const [bot] = [...sim.cabs()];
      const { graph, dropoffs } = buildTestRuntime();
      park(bot!, [0, -15], Math.PI / 2);
      bot!.car.vy = 25;
      const pilot = new BotPilot(seededRandom());
      const input = pilot.decide(
        bot!,
        {
          now: 0,
          graph,
          dropoffs,
          customers: [],
          chaosOrb: { position: [0, 0], live: false },
          cabs: () => [bot!],
          takePlanSlot: () => true,
        },
        1 / 30,
      ).input;
      expect(input.throttle).toBe(-1);
    });
  });

  describe("60-cab fill, late-joiner eviction, Hunter bots, and city-wide pull", () => {
    it("fills public worlds to 60 cabs and lets late-joining humans replace off-screen idle bots", () => {
      const sim = new Simulation({
        city: buildTestRuntime(),
        shifts: { record: () => {} },
        random: seededRandom(),
      });
      expect([...sim.cabs()]).toHaveLength(WORLD_BOT_FILL);
      expect(WORLD_BOT_FILL).toBe(60);

      // Advance past hot-drop threshold into the 15s late-join window
      run(sim, 5);
      const allBots = [...sim.cabs()];
      const crownBot = allBots[0]!;
      crownBot.money = 500;
      sim.step();

      const lateHuman = join(sim, "late-human");
      expect([...sim.cabs()]).toHaveLength(WORLD_BOT_FILL);
      expect(sim.cab(crownBot.net)).toBeDefined();
      expect(lateHuman.car.nitro).toBe(1);
    });

    it("lets Hunter bots chase beyond 60 m and trigger Bash inside lockRange", () => {
      const { sim } = setup({ botTarget: 0 });
      const { graph, dropoffs } = buildTestRuntime();
      const prey = join(sim, "prey");
      carrying(sim, prey);
      let hunter = join(sim, "hunter-0", { bot: true });
      for (let i = 1; i < 20 && !isHunterBot(hunter.net); i++) {
        hunter = join(sim, `hunter-${i}`, { bot: true });
      }
      expect(isHunterBot(hunter.net)).toBe(true);
      park(hunter, [-100, -400], 0);
      park(prey, [20, -400], 0); // 120 m away (> 60 m normal radius, <= 160 m hunter radius)

      const pilot = new BotPilot(seededRandom());
      const farDecision = pilot.decide(
        hunter,
        {
          now: 10,
          graph,
          dropoffs,
          customers: [],
          crownNet: prey.net,
          cabs: () => [hunter, prey],
          takePlanSlot: () => true,
        },
        1 / 30,
      );
      expect(farDecision.input.nitro).toBe(true);
      expect(farDecision.useBash).toBe(false);

      park(prey, [-90, -400], 0); // inside BASH.lockRange (18 m)
      hunter.car.nitro = 0;
      hunter.car.vx = 0;
      const slowDecision = pilot.decide(
        hunter,
        {
          now: 10.1,
          graph,
          dropoffs,
          customers: [],
          crownNet: prey.net,
          cabs: () => [hunter, prey],
          takePlanSlot: () => true,
        },
        1 / 30,
      );
      expect(slowDecision.useBash).toBe(false);

      hunter.car.vx = BASH.minSpeed;
      const closeDecision = pilot.decide(
        hunter,
        {
          now: 10.2,
          graph,
          dropoffs,
          customers: [],
          crownNet: prey.net,
          cabs: () => [hunter, prey],
          takePlanSlot: () => true,
        },
        1 / 30,
      );
      expect(closeDecision.useBash).toBe(true);
    });

    it("pulls participating bots city-wide toward distant Chaos Orbs and Surge zones", () => {
      const { sim } = setup({ botTarget: 0 });
      const { graph, dropoffs } = buildTestRuntime();
      let bot = join(sim, "far-bot-0", { bot: true });
      for (let i = 1; i < 30 && !(botAcceptsFarOrb(bot.net) && botAcceptsFarSurge(bot.net)); i++) {
        bot = join(sim, `far-bot-${i}`, { bot: true });
      }
      expect(botAcceptsFarOrb(bot.net) && botAcceptsFarSurge(bot.net)).toBe(true);

      park(bot, [-400, -400], Math.PI / 2); // facing north along the road out of [-400, -400]
      const pilot = new BotPilot(seededRandom());
      // Chaos Orb at +400, +400 is ~1131 m away (> old 380 m radius, <= 1800 m)
      const orbDecision = pilot.decide(
        bot,
        {
          now: 5,
          graph,
          dropoffs,
          customers: [],
          chaosOrb: { position: [400, 400], live: true },
          cabs: () => [bot],
          takePlanSlot: () => true,
        },
        1 / 30,
      );
      expect(orbDecision.input.nitro).toBe(true);

      // Surge at +400, +400 (~1131 m away) pulls participating bot over a nearer regular customer at [300, -300] (~707 m)
      const surgePilot = new BotPilot(seededRandom());
      const normalCustomer = {
        ...waitingCustomer(sim),
        id: 901,
        position: [300, -300] as Vec2,
      };
      const eventCustomer = {
        ...waitingCustomer(sim),
        id: 902,
        position: [400, 400] as Vec2,
        role: "eventVip" as const,
      };
      park(bot, [-400, -400], Math.PI / 2);
      const eventDecision = surgePilot.decide(
        bot,
        {
          now: 6,
          graph,
          dropoffs,
          customers: [normalCustomer, eventCustomer],
          liveEvent: {
            kind: "royalWedding",
            position: [400, 400],
            radius: 120,
            grabRobbers: false,
          },
          cabs: () => [bot],
          takePlanSlot: () => true,
        },
        1 / 30,
      );
      // Route to [400, 400] starts north (angle ~ 0), whereas [300, -300] turns east (steer < 0)
      expect(Math.abs(eventDecision.input.steer)).toBeLessThan(0.1);
    });
  });

  describe("with a real district", () => {
    it("never drives in circles", async () => {
      const url = new URL("../../../shared/data/london.json", import.meta.url);
      const london = JSON.parse(await readFile(url, "utf8")) as CityData;
      const city = createCityRuntime(
        "london-westminster",
        applyDistrict(london, "london-westminster"),
      );
      const sim = new Simulation({
        city,
        shifts: { record: () => {} },
        random: seededRandom(1),
        botTarget: 6,
      });
      const watches = [...sim.cabs()].map((cab) => new OrbitWatch(cab));
      const events: GameEvent[] = [];
      for (let tick = 0; tick < 120 * TICK_RATE; tick++) {
        events.push(...sim.step());
        for (const watch of watches) watch.sample();
      }
      expect(watches.map((watch) => watch.orbitTicks)).toEqual(watches.map(() => 0));
      expect(ofKind(events, "dropoff").length).toBeGreaterThan(0);
    }, 60_000);
  });
});
