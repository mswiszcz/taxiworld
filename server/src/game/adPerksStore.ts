import { CAR_IDS, PODIUM_BOOST, type CarId, type ItemId } from "@taxiworld/shared";
import type { Redis } from "ioredis";

export const TEST_DRIVE_TTL_SECONDS = 900;
export const COIN_BOOST_TTL_SECONDS = 86_400;
export const MAX_COIN_BOOST_SHIFTS = 10;

export type AdPerksRedis = Pick<Redis, "get" | "set" | "getdel" | "del">;

function testDriveKey(ownerId: string): string {
  return `adperk:testdrive:${ownerId}`;
}

function coinBoostKey(ownerId: string): string {
  return `adperk:coinboost:${ownerId}`;
}

function startItemKey(ownerId: string): string {
  return `adperk:startitem:${ownerId}`;
}

function parseCar(raw: string | null): CarId | null {
  return CAR_IDS.find((car) => car === raw) ?? null;
}

function parseStartItem(raw: string | null): ItemId | null {
  return PODIUM_BOOST.startingItems.find((item) => item === raw) ?? null;
}

export function pickPodiumStartItem(random: () => number = Math.random): ItemId {
  const index = Math.min(
    PODIUM_BOOST.startingItems.length - 1,
    Math.max(0, Math.floor(random() * PODIUM_BOOST.startingItems.length)),
  );
  return PODIUM_BOOST.startingItems[index]!;
}

function parseShifts(raw: string | null): number {
  const value = raw === null ? 0 : Number.parseInt(raw, 10);
  return Number.isFinite(value) && value > 0 ? Math.min(MAX_COIN_BOOST_SHIFTS, value) : 0;
}

export class AdPerksStore {
  constructor(private readonly redis: AdPerksRedis) {}

  async grantTestDrive(ownerId: string, car: CarId): Promise<void> {
    await this.redis.set(testDriveKey(ownerId), car, "EX", TEST_DRIVE_TTL_SECONDS);
  }

  async peekTestDrive(ownerId: string): Promise<CarId | null> {
    return parseCar(await this.redis.get(testDriveKey(ownerId)));
  }

  async consumeTestDrive(ownerId: string, car: CarId): Promise<boolean> {
    const current = parseCar(await this.redis.get(testDriveKey(ownerId)));
    if (current !== car) return false;
    const consumed = parseCar(await this.redis.getdel(testDriveKey(ownerId)));
    if (consumed === car) return true;
    if (consumed) await this.grantTestDrive(ownerId, consumed);
    return false;
  }

  async getCoinBoost(ownerId: string): Promise<number> {
    return parseShifts(await this.redis.get(coinBoostKey(ownerId)));
  }

  async addCoinBoost(ownerId: string, shifts: number): Promise<number> {
    const next = Math.min(
      MAX_COIN_BOOST_SHIFTS,
      (await this.getCoinBoost(ownerId)) + Math.max(0, shifts),
    );
    if (next <= 0) {
      await this.redis.del(coinBoostKey(ownerId));
      return 0;
    }
    await this.redis.set(coinBoostKey(ownerId), String(next), "EX", COIN_BOOST_TTL_SECONDS);
    return next;
  }

  async consumeCoinBoost(ownerId: string): Promise<boolean> {
    const current = await this.getCoinBoost(ownerId);
    if (current <= 0) return false;
    const next = current - 1;
    if (next <= 0) await this.redis.del(coinBoostKey(ownerId));
    else await this.redis.set(coinBoostKey(ownerId), String(next), "EX", COIN_BOOST_TTL_SECONDS);
    return true;
  }

  async grantStartItem(ownerId: string, item: ItemId): Promise<void> {
    await this.redis.set(startItemKey(ownerId), item, "EX", PODIUM_BOOST.ttlSeconds);
  }

  async peekStartItem(ownerId: string): Promise<ItemId | null> {
    return parseStartItem(await this.redis.get(startItemKey(ownerId)));
  }

  async consumeStartItem(ownerId: string): Promise<ItemId | null> {
    return parseStartItem(await this.redis.getdel(startItemKey(ownerId)));
  }

  async transferOwner(fromOwner: string, toOwner: string): Promise<void> {
    const [testDrive, boost, startItem] = await Promise.all([
      parseCar(await this.redis.getdel(testDriveKey(fromOwner))),
      parseShifts(await this.redis.getdel(coinBoostKey(fromOwner))),
      parseStartItem(await this.redis.getdel(startItemKey(fromOwner))),
    ]);
    if (testDrive && !(await this.peekTestDrive(toOwner))) {
      await this.grantTestDrive(toOwner, testDrive);
    }
    if (boost > 0) await this.addCoinBoost(toOwner, boost);
    if (startItem && !(await this.peekStartItem(toOwner))) {
      await this.grantStartItem(toOwner, startItem);
    }
  }
}
