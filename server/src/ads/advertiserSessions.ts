import { createHash, randomBytes } from "node:crypto";
import type { Redis } from "ioredis";
import { z } from "zod";

export const ADVERTISER_SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

type AdvertiserSessionRedis = Pick<Redis, "set" | "get" | "del">;

const sessionSchema = z.object({ advertiserId: z.string() });

function sessionKey(token: string): string {
  return `adsession:${createHash("sha256").update(token).digest("hex")}`;
}

export class AdvertiserSessionStore {
  constructor(private readonly redis: AdvertiserSessionRedis) {}

  async create(advertiserId: string): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    await this.redis.set(
      sessionKey(token),
      JSON.stringify({ advertiserId }),
      "EX",
      ADVERTISER_SESSION_TTL_SECONDS,
    );
    return token;
  }

  async resolve(token: string): Promise<string | null> {
    const raw = await this.redis.get(sessionKey(token));
    if (!raw) return null;
    try {
      const parsed = sessionSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data.advertiserId : null;
    } catch {
      return null;
    }
  }

  async destroy(token: string): Promise<void> {
    await this.redis.del(sessionKey(token));
  }
}
