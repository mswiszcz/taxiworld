import { randomBytes } from "node:crypto";
import type { Redis } from "ioredis";
import { shiftWalletRef, type AdBonusIssuer, type ShiftOutcome } from "./progress.ts";

export const AD_BONUS_TTL_SECONDS = 600;

export type AdBonusRedis = Pick<Redis, "get" | "set" | "getdel">;

export interface AdBonusClaim {
  owner: string;
  amount: number;
  ref: string;
}

export interface AdBonusLogger {
  error(details: object, message: string): void;
}

function claimKey(token: string): string {
  return `adbonus:${token}`;
}

export class AdBonusStore implements AdBonusIssuer {
  constructor(
    private readonly redis: AdBonusRedis,
    private readonly log: AdBonusLogger,
  ) {}

  issue(outcome: ShiftOutcome): string {
    const token = randomBytes(18).toString("base64url");
    const claim: AdBonusClaim = {
      owner: outcome.ownerId,
      amount: outcome.walletEarned + outcome.payout,
      ref: shiftWalletRef(outcome),
    };
    this.redis
      .set(claimKey(token), JSON.stringify(claim), "EX", AD_BONUS_TTL_SECONDS)
      .catch((error: unknown) => {
        this.log.error({ err: error, ownerId: outcome.ownerId }, "failed to store ad bonus");
      });
    return token;
  }

  async peek(token: string): Promise<AdBonusClaim | null> {
    return parseClaim(await this.redis.get(claimKey(token)));
  }

  async take(token: string): Promise<AdBonusClaim | null> {
    return parseClaim(await this.redis.getdel(claimKey(token)));
  }

  async restore(token: string, claim: AdBonusClaim): Promise<void> {
    await this.redis.set(claimKey(token), JSON.stringify(claim), "EX", AD_BONUS_TTL_SECONDS);
  }
}

function parseClaim(raw: string | null): AdBonusClaim | null {
  return raw ? (JSON.parse(raw) as AdBonusClaim) : null;
}
