import { HOT_SHIFT_MEDALS, emptyShiftStats, hotShiftSeed } from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DatabaseShiftSink } from "../db/shiftSink.ts";
import { Simulation } from "../game/simulation.ts";
import { buildTestApp, registerUser } from "../test/app.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { buildTestRuntime, profileFor } from "../test/fixtures.ts";

let database: TestDatabase;
let app: FastifyInstance;
const FIXED_DAY = "2026-12-11";

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  ({ app } = await buildTestApp(database, { today: () => FIXED_DAY }));
});
afterEach(async () => {
  await app.close();
});

describe("Daily Hot Shift determinism", () => {
  it("spawns identical cab position, traffic, and customer sequences across two runs on the same UTC date even with different player rep", () => {
    const city = buildTestRuntime();
    const seed = hotShiftSeed(FIXED_DAY);

    const run = (id: string, rep: number) => {
      const sim = new Simulation({
        city,
        shifts: { record: () => undefined },
        hotShift: { day: FIXED_DAY, seed },
      });
      const cab = sim.join(profileFor(id, { rep }));
      for (let i = 0; i < 30; i++) sim.step();
      return {
        spawn: [cab.car.x, cab.car.y],
        customers: sim.customers.all.map((c) => ({
          x: c.position[0],
          y: c.position[1],
          destinationIndex: c.destinationIndex,
          passenger: c.passenger,
        })),
        traffic: sim.traffic.cars.slice(0, 10).map((t) => ({
          x: t.state.x,
          y: t.state.y,
          heading: t.state.heading,
        })),
      };
    };

    const first = run("rookie-driver", 0);
    const second = run("veteran-driver", 5000);
    expect(first).toEqual(second);
    expect(first.customers.length).toBeGreaterThan(0);

    const nextDay = new Simulation({
      city,
      shifts: { record: () => undefined },
      hotShift: { day: "2026-12-12", seed: hotShiftSeed("2026-12-12") },
    });
    const cabNext = nextDay.join(profileFor("rookie-driver", { rep: 0 }));
    expect([cabNext.car.x, cabNext.car.y]).not.toEqual(first.spawn);
  });
});

describe("Daily Hot Shift HTTP & medal payouts", () => {
  it("awards progressive daily medals once per day and serves the daily leaderboard", async () => {
    const { token, user } = await registerUser(app, "hot_shifter");
    const headers = { authorization: `Bearer ${token}` };

    const sink = new DatabaseShiftSink(database.pool, { error: () => undefined }, async () => []);

    // Run 1: £360 -> Bronze (40) + Silver (75) = 115 coins
    sink.record({
      ownerId: user.id,
      displayName: user.username,
      guest: false,
      city: "london-westminster",
      car: "cabbie",
      money: 360,
      fares: 5,
      poaches: 0,
      grade: "C",
      rank: 1,
      ranked: 1,
      durationSeconds: 180,
      sessionShift: 1,
      stats: { ...emptyShiftStats(), fares: 5, money: 360 },
      walletEarned: 0,
      payout: 0,
      party: false,
      hotShiftDay: FIXED_DAY,
      playedAt: new Date(`${FIXED_DAY}T10:00:00Z`),
      metrics: { carryingSeconds: 50, contestedPickups: 0, crowdAvg: 0 },
      stamps: [],
    });
    await sink.flush();

    const status1 = await app.inject({ url: "/api/hot-shift", headers });
    expect(status1.statusCode).toBe(200);
    expect(status1.json()).toMatchObject({
      day: FIXED_DAY,
      bestMoney: 360,
      attempts: 1,
      medals: ["bronze", "silver"],
    });

    // Run 2: £600 -> Gold only (120 coins), Bronze+Silver are NOT repaid
    sink.record({
      ownerId: user.id,
      displayName: user.username,
      guest: false,
      city: "london-westminster",
      car: "cabbie",
      money: 600,
      fares: 8,
      poaches: 1,
      grade: "B",
      rank: 1,
      ranked: 1,
      durationSeconds: 180,
      sessionShift: 2,
      stats: { ...emptyShiftStats(), fares: 8, money: 600 },
      walletEarned: 0,
      payout: 0,
      party: false,
      hotShiftDay: FIXED_DAY,
      playedAt: new Date(`${FIXED_DAY}T11:00:00Z`),
      metrics: { carryingSeconds: 70, contestedPickups: 0, crowdAvg: 0 },
      stamps: [],
    });
    await sink.flush();

    const status2 = await app.inject({ url: "/api/hot-shift", headers });
    expect(status2.json()).toMatchObject({
      bestMoney: 600,
      attempts: 2,
      medals: ["bronze", "silver", "gold"],
    });

    const shop = await app.inject({ url: "/api/shop", headers });
    expect(shop.json().balance).toBe(
      HOT_SHIFT_MEDALS[0]!.coins + HOT_SHIFT_MEDALS[1]!.coins + HOT_SHIFT_MEDALS[2]!.coins,
    );

    const board = await app.inject({ url: `/api/hot-shift/leaderboard?day=${FIXED_DAY}` });
    expect(board.statusCode).toBe(200);
    expect(board.json()).toMatchObject([
      {
        username: user.username,
        money: 600,
        fares: 8,
        medal: "gold",
      },
    ]);
  });
});
