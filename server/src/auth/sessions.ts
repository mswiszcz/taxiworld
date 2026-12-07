import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Redis } from "ioredis";
import { z } from "zod";

export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
export const GUEST_SESSION_TTL_SECONDS = 400 * 24 * 60 * 60;

type SessionRedis = Pick<Redis, "set" | "get" | "del" | "expire">;

const identitySchema = z.discriminatedUnion("guest", [
  z.object({ guest: z.literal(false), id: z.string() }),
  z.object({ guest: z.literal(true), id: z.string(), name: z.string() }),
]);
export type Identity = z.infer<typeof identitySchema>;

function sessionKey(token: string): string {
  return `session:${createHash("sha256").update(token).digest("hex")}`;
}

function parseIdentity(raw: string): Identity | null {
  try {
    const parsed = identitySchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export class SessionStore {
  constructor(private readonly redis: SessionRedis) {}

  create(userId: string): Promise<string> {
    return this.store({ guest: false, id: userId }, SESSION_TTL_SECONDS);
  }

  async createGuest(
    name: string,
    id = `guest-${randomUUID()}`,
  ): Promise<{ token: string; id: string }> {
    const token = await this.store({ guest: true, id, name }, GUEST_SESSION_TTL_SECONDS);
    return { token, id };
  }

  async resolve(token: string): Promise<Identity | null> {
    const key = sessionKey(token);
    const raw = await this.redis.get(key);
    if (!raw) return null;
    const identity = parseIdentity(raw);
    if (identity?.guest) await this.redis.expire(key, GUEST_SESSION_TTL_SECONDS);
    return identity;
  }

  async destroy(token: string): Promise<void> {
    await this.redis.del(sessionKey(token));
  }

  private async store(identity: Identity, ttl: number): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    await this.redis.set(sessionKey(token), JSON.stringify(identity), "EX", ttl);
    return token;
  }
}
