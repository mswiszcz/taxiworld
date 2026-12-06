import type { AuthResponse } from "@taxiworld/shared";
import { randomInt } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import {
  CrazyGamesUnavailable,
  verifyCrazyGamesToken,
  type CrazyGamesAuth,
  type CrazyGamesPlayer,
} from "../auth/crazyGames.ts";
import { handOverGuest } from "../auth/guestHandover.ts";
import type { SessionStore } from "../auth/sessions.ts";
import {
  FALLBACK_USERNAME,
  isSuffixedName,
  sanitizeUsername,
  withSuffix,
} from "../auth/usernames.ts";
import type { ChallengeRepository } from "../db/challenges.ts";
import type { PassportRepository } from "../db/passport.ts";
import type { SchoolRepository } from "../db/school.ts";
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
  passport: PassportRepository;
  school: SchoolRepository;
  crazyGames: CrazyGamesAuth;
}

export function registerCrazyGamesAuthRoutes(
  app: FastifyInstance,
  { pool, users, sessions, wallet, challenges, school, passport, crazyGames }: CrazyGamesAuthDeps,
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
      if (guestId)
        await handOverGuest(
          client,
          { users, wallet, challenges, school, passport },
          guestId,
          user.id,
        );
      return { user, created: true };
    });
  }

  async function verify(token: string): Promise<CrazyGamesPlayer | null | "unavailable"> {
    try {
      return await verifyCrazyGamesToken(token, crazyGames);
    } catch (error) {
      if (!(error instanceof CrazyGamesUnavailable)) throw error;
      app.log.warn({ err: error.cause }, "CrazyGames keys unavailable");
      return "unavailable";
    }
  }

  async function followRename(user: User, desired: string | null): Promise<string> {
    if (!desired || user.username === desired || isSuffixedName(user.username, desired)) {
      return user.username;
    }
    return (await users.rename(user.id, desired)) ? desired : user.username;
  }

  app.post(
    "/api/auth/crazygames",
    { config: { rateLimit: AUTH_RATE_LIMIT } },
    async (request, reply) => {
      const parsed = bodySchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "CrazyGames token required" });
      const player = await verify(parsed.data.token);
      if (player === "unavailable") {
        return reply.code(503).send({ error: "CrazyGames sign-in is unavailable, try again soon" });
      }
      if (!player) return reply.code(401).send({ error: "Invalid CrazyGames token" });
      const desired = sanitizeUsername(player.username);
      const guest = await guestSessionOf(sessions, request);
      const { user, created } = await findOrCreate(
        player.userId,
        desired ?? FALLBACK_USERNAME,
        guest?.id,
      );
      if (created && guest) await sessions.destroy(guest.token);
      const username = created ? user.username : await followRename(user, desired);
      const response: AuthResponse = {
        token: await sessions.create(user.id),
        user: { id: user.id, username, guest: false },
      };
      return reply.code(created ? 201 : 200).send(response);
    },
  );
}
