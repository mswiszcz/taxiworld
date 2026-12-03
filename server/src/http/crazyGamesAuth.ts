import type { AuthResponse } from "@taxiworld/shared";
import { randomInt } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { verifyCrazyGamesToken, type CrazyGamesAuth } from "../auth/crazyGames.ts";
import { handOverGuest } from "../auth/guestHandover.ts";
import type { SessionStore } from "../auth/sessions.ts";
import { sanitizeUsername, withSuffix } from "../auth/usernames.ts";
import type { ChallengeRepository } from "../db/challenges.ts";
import { inTransaction, lockOwner } from "../db/transaction.ts";
import type { User, UserRepository } from "../db/users.ts";
import type { WalletRepository } from "../db/wallet.ts";
import { AUTH_RATE_LIMIT } from "./auth.ts";
import { guestSessionOf } from "./authenticate.ts";

const PROVIDER = "crazygames";
const NAME_ATTEMPTS = 20;
const SUFFIX_RANGE = [1000, 10_000] as const;

const bodySchema = z.object({ token: z.string().min(1).max(8192) });

export interface CrazyGamesAuthDeps {
  pool: Pool;
  users: UserRepository;
  sessions: SessionStore;
  wallet: WalletRepository;
  challenges: ChallengeRepository;
  crazyGames: CrazyGamesAuth;
}

export function registerCrazyGamesAuthRoutes(
  app: FastifyInstance,
  { pool, users, sessions, wallet, challenges, crazyGames }: CrazyGamesAuthDeps,
): void {
  async function createWithFreeName(client: PoolClient, name: string): Promise<User> {
    for (let attempt = 0; attempt < NAME_ATTEMPTS; attempt++) {
      const candidate = attempt === 0 ? name : withSuffix(name, randomInt(...SUFFIX_RANGE));
      const user = await users.create(candidate, null, client);
      if (user) return user;
    }
    throw new Error(`No free username for ${name}`);
  }

  function findOrCreate(
    userId: string,
    name: string,
    guestId: string | undefined,
  ): Promise<{ user: User; created: boolean }> {
    return inTransaction(pool, async (client) => {
      await lockOwner(client, `${PROVIDER}:${userId}`);
      const known = await users.findByIdentity(client, PROVIDER, userId);
      if (known) return { user: known, created: false };
      const user = await createWithFreeName(client, name);
      await users.linkIdentity(client, PROVIDER, userId, user.id);
      if (guestId) await handOverGuest(client, { users, wallet, challenges }, guestId, user.id);
      return { user, created: true };
    });
  }

  app.post(
    "/api/auth/crazygames",
    { config: { rateLimit: AUTH_RATE_LIMIT } },
    async (request, reply) => {
      const parsed = bodySchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "CrazyGames token required" });
      const player = await verifyCrazyGamesToken(parsed.data.token, crazyGames);
      if (!player) return reply.code(401).send({ error: "Invalid CrazyGames token" });
      const name = sanitizeUsername(player.username);
      const guest = await guestSessionOf(sessions, request);
      const { user, created } = await findOrCreate(player.userId, name, guest?.id);
      if (created && guest) await sessions.destroy(guest.token);
      const renamed = !created && user.username !== name && (await users.rename(user.id, name));
      const response: AuthResponse = {
        token: await sessions.create(user.id),
        user: { id: user.id, username: renamed ? name : user.username, guest: false },
      };
      return reply.code(created ? 201 : 200).send(response);
    },
  );
}
