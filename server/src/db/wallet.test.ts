import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { inTransaction } from "./transaction.ts";
import { WalletRepository } from "./wallet.ts";

let database: TestDatabase;
let wallet: WalletRepository;

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  wallet = new WalletRepository(database.pool);
});

function transfer(from: string, to: string): Promise<void> {
  return inTransaction(database.pool, (client) => wallet.transferOwner(client, from, to));
}

describe("WalletRepository#transferOwner", () => {
  it("moves the guest's coins", async () => {
    await wallet.credit(database.pool, "guest-1", 7, "shift", "a");
    await wallet.credit(database.pool, "guest-1", 5, "challenge", "b");
    await transfer("guest-1", "user-1");
    expect(await wallet.balance("user-1")).toBe(12);
    expect(await wallet.balance("guest-1")).toBe(0);
  });

  describe("with a ledger row the target already has", () => {
    it("drops it without paying it", async () => {
      await wallet.credit(database.pool, "user-1", 10, "challenge", "b");
      await wallet.credit(database.pool, "guest-1", 7, "shift", "a");
      await wallet.credit(database.pool, "guest-1", 10, "challenge", "b");
      await transfer("guest-1", "user-1");
      expect(await wallet.balance("user-1")).toBe(17);
      const { rows } = await database.pool.query("SELECT owner_id FROM wallet_ledger");
      expect(rows.every((row) => row.owner_id === "user-1")).toBe(true);
    });
  });

  describe("with a spend of a dropped reward", () => {
    it("adds no wallet to an account without one", async () => {
      await database.pool.query(
        "INSERT INTO wallet_ledger (owner_id, delta, reason, ref) VALUES ('user-1', 100, 'challenge', 'b')",
      );
      await wallet.credit(database.pool, "guest-1", 100, "challenge", "b");
      await wallet.spend(database.pool, "guest-1", 90, "buy", "hornDuck");
      await transfer("guest-1", "user-1");
      const { rows } = await database.pool.query("SELECT 1 FROM wallets");
      expect(rows).toEqual([]);
    });
  });

  describe("without guest coins", () => {
    it("leaves the target untouched", async () => {
      await wallet.credit(database.pool, "user-1", 4, "shift", "a");
      await transfer("guest-1", "user-1");
      expect(await wallet.balance("user-1")).toBe(4);
    });
  });
});
