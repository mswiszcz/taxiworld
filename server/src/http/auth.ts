import {
  GUEST_NAME_PATTERN,
  OFFENSIVE_NAME_ERROR,
  PASSWORD_MIN_LENGTH,
  USERNAME_PATTERN,
  isOffensiveName,
  type AuthResponse,
} from "@taxiworld/shared";
import argon2 from "argon2";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import {
  handOverGuest,
  revokeGuestSession,
  type GuestHandoverRepositories,
} from "../auth/guestHandover.ts";
import type { AdPerksStore } from "../game/adPerksStore.ts";
import type { SessionStore } from "../auth/sessions.ts";
import { inTransaction } from "../db/transaction.ts";
import type { User } from "../db/users.ts";
import { authenticate, guestSessionOf, sessionOf } from "./authenticate.ts";

export const PASSWORD_MAX_LENGTH = 128;
export const AUTH_RATE_LIMIT = { max: 10, timeWindow: "1 minute" } as const;
export const GUEST_RATE_LIMIT = { max: 5, timeWindow: "1 minute" } as const;
const INVALID_CREDENTIALS = "Invalid username or password";

const registerSchema = z.object({
  username: z
    .string()
    .regex(USERNAME_PATTERN, "Username must be 3-20 letters, digits or underscores")
    .refine((name) => !isOffensiveName(name), OFFENSIVE_NAME_ERROR),
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
    .max(PASSWORD_MAX_LENGTH, `Password must be at most ${PASSWORD_MAX_LENGTH} characters`),
});

const guestSchema = z.object({
  name: z
    .string()
    .regex(GUEST_NAME_PATTERN, "Name must be 3-16 letters, digits or underscores")
    .refine((name) => !isOffensiveName(name), OFFENSIVE_NAME_ERROR),
});

const loginSchema = z.object({
  username: z.string().max(100),
  password: z.string().max(PASSWORD_MAX_LENGTH),
});

let decoyHash: Promise<string> | null = null;

async function verifyAgainstDecoy(password: string): Promise<void> {
  decoyHash ??= argon2.hash("decoy-password-for-unknown-users");
  await argon2.verify(await decoyHash, password);
}

export interface AuthDeps extends GuestHandoverRepositories {
  pool: Pool;
  sessions: SessionStore;
  adPerks?: AdPerksStore;
  ownAccounts?: boolean;
}

export function registerAuthRoutes(
  app: FastifyInstance,
  { pool, sessions, adPerks, ownAccounts = true, ...repositories }: AuthDeps,
): void {
  const { users } = repositories;
  const rateLimited = { config: { rateLimit: AUTH_RATE_LIMIT } };

  function createAccount(
    username: string,
    passwordHash: string,
    guestId: string | undefined,
  ): Promise<User | null> {
    return inTransaction(pool, async (client) => {
      const user = await users.create(username, passwordHash, client);
      if (user && guestId) await handOverGuest(client, repositories, guestId, user.id);
      return user;
    });
  }

  app.post(
    "/api/auth/guest",
    { config: { rateLimit: GUEST_RATE_LIMIT } },
    async (request, reply) => {
      const parsed = guestSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]!.message });
      const { name } = parsed.data;
      const previous = await guestSessionOf(sessions, request);
      const { token, id } = await sessions.createGuest(name, previous?.id);
      if (previous) await sessions.destroy(previous.token);
      const response: AuthResponse = { token, user: { id, username: name, guest: true } };
      return reply.code(201).send(response);
    },
  );

  app.post("/api/auth/logout", { preHandler: authenticate(sessions) }, async (request, reply) => {
    await sessions.destroy(sessionOf(request).token);
    return reply.code(204).send();
  });

  if (!ownAccounts) return;

  app.post("/api/auth/register", rateLimited, async (request, reply) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]!.message });
    }
    const { username, password } = parsed.data;
    const guest = await guestSessionOf(sessions, request);
    const user = await createAccount(username, await argon2.hash(password), guest?.id);
    if (!user) return reply.code(409).send({ error: "Username is already taken" });
    if (guest) {
      await adPerks?.transferOwner(guest.id, user.id);
      await revokeGuestSession(sessions, guest.token, request.log);
    }
    const response: AuthResponse = {
      token: await sessions.create(user.id),
      user: { ...user, guest: false },
    };
    return reply.code(201).send(response);
  });

  app.post("/api/auth/login", rateLimited, async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Username and password required" });
    const { username, password } = parsed.data;
    const user = await users.findByUsername(username);
    if (!user) {
      await verifyAgainstDecoy(password);
      return reply.code(401).send({ error: INVALID_CREDENTIALS });
    }
    if (!(await argon2.verify(user.passwordHash, password))) {
      return reply.code(401).send({ error: INVALID_CREDENTIALS });
    }
    const guest = await guestSessionOf(sessions, request);
    if (guest) {
      await inTransaction(pool, (client) => handOverGuest(client, repositories, guest.id, user.id));
      await adPerks?.transferOwner(guest.id, user.id);
      await revokeGuestSession(sessions, guest.token, request.log);
    }
    const response: AuthResponse = {
      token: await sessions.create(user.id),
      user: { id: user.id, username: user.username, guest: false },
    };
    return response;
  });
}
