import { EMPTY_PROGRESS, emptyShiftStats, shiftRep } from "@taxiworld/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { ProgressionRepository } from "./progression.ts";
import { inTransaction } from "./transaction.ts";
import { UserRepository } from "./users.ts";

let database: TestDatabase;
let progression: ProgressionRepository;
let userId: string;

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  progression = new ProgressionRepository(database.pool);
  userId = (await new UserRepository(database.pool).create("rep_driver", "hash"))!.id;
});

describe("ProgressionRepository", () => {
  it("returns EMPTY_PROGRESS for a fresh owner", async () => {
    expect(await progression.load(userId)).toEqual(EMPTY_PROGRESS);
  });

  it("records shift stats, rep, and highest licence grade", async () => {
    const stats = {
      ...emptyShiftStats(),
      fares: 4,
      speedy: 2,
      drifts: 3,
      closeShaves: 1,
      airTimes: 2,
      poaches: 1,
      smashes: 2,
      money: 150,
    };
    const expectedRep = shiftRep({ stats, grade: "B", stamps: 1, goldStamps: 1 });
    await inTransaction(database.pool, (client) =>
      progression.recordShift(client, userId, {
        stats,
        grade: "B",
        stamps: [{ landmark: "tower", gold: true }],
        party: false,
      }),
    );

    const loaded = await progression.load(userId);
    expect(loaded).toMatchObject({
      rep: expectedRep,
      shifts: 1,
      fares: 4,
      money: 150,
      bestGrade: "B",
      drifts: 3,
      shaves: 1,
      airTimes: 2,
      poaches: 1,
      smashes: 2,
      speedy: 2,
    });

    await inTransaction(database.pool, (client) =>
      progression.recordShift(client, userId, {
        stats: { ...emptyShiftStats(), fares: 1, money: 10 },
        grade: "E",
        stamps: [],
        party: false,
      }),
    );
    expect((await progression.load(userId)).bestGrade).toBe("B");
  });

  it("merges guest progression on handover", async () => {
    await inTransaction(database.pool, async (client) => {
      await progression.recordShift(client, "guest-1", {
        stats: { ...emptyShiftStats(), fares: 3, drifts: 5, money: 100 },
        grade: "A",
        stamps: [],
        party: false,
      });
      await progression.recordShift(client, userId, {
        stats: { ...emptyShiftStats(), fares: 2, drifts: 4, money: 80 },
        grade: "C",
        stamps: [],
        party: false,
      });
      await progression.transferOwner(client, "guest-1", userId);
    });

    const merged = await progression.load(userId);
    expect(merged.shifts).toBe(2);
    expect(merged.fares).toBe(5);
    expect(merged.drifts).toBe(9);
    expect(merged.bestGrade).toBe("A");
    expect(await progression.load("guest-1")).toEqual(EMPTY_PROGRESS);
  });
});
