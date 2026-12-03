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

export function newAdBonusToken(): string {
  return randomBytes(18).toString("base64url");
}

export function adBonusClaim(outcome: ShiftOutcome): AdBonusClaim | undefined {
  const amount = outcome.walletEarned + outcome.payout;
  if (outcome.party || amount <= 0) return undefined;
  return { owner: outcome.ownerId, amount, ref: shiftWalletRef(outcome) };
}

export class AdBonusStore implements AdBonusIssuer {
  constructor(
    private readonly redis: AdBonusRedis,
    private readonly log: AdBonusLogger,
  ) {}

  issue(outcome: ShiftOutcome): string | undefined {
    const claim = adBonusClaim(outcome);
    if (!claim) return undefined;
    const token = newAdBonusToken();
    void this.save(token, claim);
    return token;
  }

  async save(token: string, claim: AdBonusClaim): Promise<void> {
    try {
      await this.restore(token, claim);
    } catch (error) {
      this.log.error({ err: error, ownerId: claim.owner }, "failed to store ad bonus");
    }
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
