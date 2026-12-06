import { LESSON_IDS, SCHOOL } from "@taxiworld/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ChallengeRepository } from "../db/challenges.ts";
import { PassportRepository } from "../db/passport.ts";
import { SchoolRepository } from "../db/school.ts";
import { inTransaction } from "../db/transaction.ts";
import { UserRepository } from "../db/users.ts";
import { WalletRepository } from "../db/wallet.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { handOverGuest } from "./guestHandover.ts";

const [lesson] = LESSON_IDS;
const GUEST = "guest-1";

let database: TestDatabase;
let users: UserRepository;
let wallet: WalletRepository;
let school: SchoolRepository;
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
  userId = (await users.create("school_grad", null))!.id;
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
