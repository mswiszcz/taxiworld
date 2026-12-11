import { CARS, LESSON_IDS, SCHOOL } from "@taxiworld/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ChallengeRepository } from "../db/challenges.ts";
import { HotShiftRepository } from "../db/hotShift.ts";
import { LoadoutRepository } from "../db/loadouts.ts";
import { PassportRepository } from "../db/passport.ts";
import { RushPassRepository } from "../db/rushPass.ts";
import { SchoolRepository } from "../db/school.ts";
import { StreakRepository } from "../db/streak.ts";
import { inTransaction } from "../db/transaction.ts";
import { UserRepository } from "../db/users.ts";
import { WalletRepository } from "../db/wallet.ts";
import { WheelRepository } from "../db/wheel.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { handOverGuest } from "./guestHandover.ts";

const [lesson] = LESSON_IDS;
const GUEST = "guest-1";

let database: TestDatabase;
let users: UserRepository;
let wallet: WalletRepository;
let school: SchoolRepository;
let loadouts: LoadoutRepository;
let userId: string;

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  users = new UserRepository(database.pool);
  wallet = new WalletRepository(database.pool);
  school = new SchoolRepository(database.pool);
  loadouts = new LoadoutRepository(database.pool);
  userId = (await users.create("school_grad", "hash"))!.id;
});

async function earn(ownerId: string, stars: number): Promise<void> {
  await school.record(database.pool, ownerId, lesson, stars);
  for (let star = 1; star <= stars; star++) {
    await wallet.credit(
      database.pool,
      ownerId,
      SCHOOL.coinsPerStar,
      SCHOOL.walletReason,
      `${lesson}:${star}`,
    );
  }
}

function handOver(): Promise<void> {
  return inTransaction(database.pool, (client) =>
    handOverGuest(
      client,
      {
        users,
        wallet,
        challenges: new ChallengeRepository(database.pool),
        school,
        passport: new PassportRepository(database.pool),
        loadouts,
        wheel: new WheelRepository(database.pool),
        streak: new StreakRepository(database.pool),
        rushPass: new RushPassRepository(database.pool),
        hotShift: new HotShiftRepository(database.pool),
      },
      GUEST,
      userId,
    ),
  );
}

describe("handOverGuest", () => {
  it("moves the guest's school stars", async () => {
    await earn(GUEST, 2);
    await handOver();
    expect((await school.stars(userId))[lesson]).toBe(2);
    expect((await school.stars(GUEST))[lesson]).toBe(0);
  });

  describe("when the guest spent a repaid reward", () => {
    it("still hands over without overdraw", async () => {
      for (const ownerId of [userId, GUEST]) {
        await wallet.credit(database.pool, ownerId, 100, "challenge", "d-1");
      }
      await loadouts.buy(userId, "roofSignViolet");
      await loadouts.buy(GUEST, "roofSignWhite");
      await handOver();
      expect(await wallet.balance(userId)).toBe(0);
      expect(await loadouts.owned(userId)).toContain("roofSignWhite");
    });
  });

  describe("when both were paid for the same stars", () => {
    it("keeps the best and pays once", async () => {
      await earn(userId, 3);
      await earn(GUEST, 2);
      await handOver();
      expect((await school.stars(userId))[lesson]).toBe(3);
      expect(await wallet.balance(userId)).toBe(3 * SCHOOL.coinsPerStar);
    });
  });
});

describe("handing over a guest's loadout", () => {
  interface Look {
    engine: string;
    horn: string;
    plate: string;
    persona: string;
  }

  const guestLook = { engine: "torqueCam", horn: "hornDuck", plate: "GUEST 1", persona: "g" };
  const accountLook = { engine: "longGears", horn: "hornBugle", plate: "MINE 1", persona: "a" };

  async function seed(ownerId: string, sql: string, values: unknown[] = []): Promise<void> {
    await database.pool.query(sql, [ownerId, ...values]);
  }

  async function dress(ownerId: string, { engine, horn, plate, persona }: Look): Promise<void> {
    await seed(ownerId, "INSERT INTO equipped_tuning VALUES ($1, 'cabbie', 'engine', $2)", [
      engine,
    ]);
    await seed(
      ownerId,
      "INSERT INTO equipped_cosmetics (owner_id, car, kind, item) VALUES ($1, 'cabbie', 'horn', $2)",
      [horn],
    );
    await seed(ownerId, "INSERT INTO equipped_parts VALUES ($1, 'cabbie', 'hood', 'hoodScoop')");
    await seed(ownerId, "INSERT INTO cab_plates VALUES ($1, $2)", [plate]);
    await seed(ownerId, "INSERT INTO personas (owner_id, persona) VALUES ($1, $2)", [persona]);
  }

  it("moves the guest's cabs", async () => {
    await seed(GUEST, "INSERT INTO inventory (owner_id, item) VALUES ($1, 'float')");
    await handOver();
    expect(await loadouts.owned(userId)).toEqual(["float"]);
    expect(await loadouts.owned(GUEST)).toEqual([]);
  });

  it("keeps one row of an item both own", async () => {
    await seed(userId, "INSERT INTO inventory (owner_id, item) VALUES ($1, 'hornDuck')");
    await seed(
      GUEST,
      "INSERT INTO inventory (owner_id, item) VALUES ($1, 'hornDuck'), ($1, 'pickup')",
    );
    await handOver();
    expect(new Set(await loadouts.owned(userId))).toEqual(new Set(["hornDuck", "pickup"]));
  });

  describe("when both bought the same cab", () => {
    it("refunds nothing", async () => {
      for (const ownerId of [userId, GUEST]) {
        await wallet.credit(database.pool, ownerId, CARS.pickup.price, "shift", `shift-${ownerId}`);
        await loadouts.buy(ownerId, "pickup");
      }
      await handOver();
      expect(await wallet.balance(userId)).toBe(0);
      expect(await loadouts.owned(userId)).toEqual(["pickup"]);
    });
  });

  it("fills the account's gaps from the guest", async () => {
    await dress(GUEST, guestLook);
    await handOver();
    expect(await loadouts.state(userId)).toMatchObject({
      tuning: { cabbie: { engine: "torqueCam" } },
      cosmetics: { cabbie: { horn: "hornDuck" } },
      parts: { cabbie: { hood: "hoodScoop" } },
      plate: "GUEST 1",
      persona: "g",
    });
  });

  describe("when both have a loadout", () => {
    it("keeps the account's", async () => {
      await dress(userId, accountLook);
      await dress(GUEST, guestLook);
      await handOver();
      expect(await loadouts.state(userId)).toMatchObject({
        tuning: { cabbie: { engine: "longGears" } },
        cosmetics: { cabbie: { horn: "hornBugle" } },
        plate: "MINE 1",
        persona: "a",
      });
      const guest = await loadouts.state(GUEST);
      expect(guest).toMatchObject({ plate: null, persona: null });
      expect(guest.cosmetics.cabbie).toEqual({});
      expect(guest.tuning.cabbie).toEqual({});
      expect(guest.parts.cabbie).toEqual({});
    });
  });

  it("merges daily wheel spins from guest to account", async () => {
    const wheel = new WheelRepository(database.pool);
    await wheel.consumeSpin(database.pool, GUEST, "2026-12-07", "free");
    await wheel.consumeSpin(database.pool, GUEST, "2026-12-07", "ad");
    await wheel.consumeSpin(database.pool, userId, "2026-12-07", "ad");
    await handOver();
    expect(await wheel.state(userId, "2026-12-07")).toEqual({
      freeAvailable: false,
      adSpinsLeft: 1,
    });
  });

  it("transfers streak, rush pass XP/claims, and hot shift scores/medals from guest to account", async () => {
    const streak = new StreakRepository(database.pool);
    const rushPass = new RushPassRepository(database.pool);
    const hotShift = new HotShiftRepository(database.pool);

    await streak.claim(database.pool, GUEST, "2026-12-11");
    await rushPass.addXp(database.pool, GUEST, "london-rush-s1", 200);
    await rushPass.recordClaim(database.pool, GUEST, "london-rush-s1", 1, "free");
    await hotShift.recordAttempt(database.pool, {
      hotShiftDay: "2026-12-11",
      ownerId: GUEST,
      displayName: "GuestCab",
      car: "cabbie",
      money: 400,
      fares: 5,
      grade: "C",
      playedAt: new Date("2026-12-11T10:00:00Z"),
    });
    await hotShift.awardMedal(database.pool, GUEST, "2026-12-11", "bronze");
    await hotShift.awardMedal(database.pool, GUEST, "2026-12-11", "silver");

    await handOver();

    expect(await streak.state(userId, "2026-12-11")).toMatchObject({
      activeDayIndex: 0,
      claimedToday: true,
    });
    expect(await streak.load(GUEST)).toBeNull();

    expect(await rushPass.state(userId, new Date("2026-12-11T12:00:00Z"))).toMatchObject({
      xp: 200,
      claimedFree: [1],
    });

    expect(await hotShift.status(userId, "2026-12-11")).toMatchObject({
      bestMoney: 400,
      attempts: 1,
      medals: ["bronze", "silver"],
    });
  });
});
