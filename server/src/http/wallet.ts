import type { AdBonusResponse } from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import type { SessionStore } from "../auth/sessions.ts";
import { inTransaction, lockOwner } from "../db/transaction.ts";
import type { UserRepository } from "../db/users.ts";
import type { WalletRepository } from "../db/wallet.ts";
import type { AdBonusClaim, AdBonusStore } from "../game/adBonusStore.ts";
import { authenticate, sessionOf } from "./authenticate.ts";

export const AD_BONUS_RATE_LIMIT = { max: 30, timeWindow: "1 minute" } as const;

const claimSchema = z.object({ bonus: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/) });
const NOT_FOUND = { error: "No bonus to claim" };

export interface WalletDeps {
  pool: Pool;
  sessions: SessionStore;
  users: UserRepository;
  wallet: WalletRepository;
  adBonus: AdBonusStore;
}

export function registerWalletRoutes(
  app: FastifyInstance,
  { pool, sessions, users, wallet, adBonus }: WalletDeps,
): void {
  async function ownedBy(claim: AdBonusClaim | null, ownerId: string): Promise<boolean> {
    if (!claim) return false;
    return claim.owner === ownerId || (await users.aliasOf(pool, claim.owner)) === ownerId;
  }

  app.post(
    "/api/wallet/ad-bonus",
    { preHandler: authenticate(sessions), config: { rateLimit: AD_BONUS_RATE_LIMIT } },
    async (request, reply) => {
      const parsed = claimSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "Send the bonus to claim" });
      const ownerId = sessionOf(request).identity.id;
      const { bonus } = parsed.data;
      if (!(await ownedBy(await adBonus.peek(bonus), ownerId))) {
        return reply.code(404).send(NOT_FOUND);
      }
      const claim = await adBonus.take(bonus);
      if (!claim) return reply.code(404).send(NOT_FOUND);
      const credited = await inTransaction(pool, async (client) => {
        await lockOwner(client, ownerId);
        return wallet.credit(client, ownerId, claim.amount, "adBonus", claim.ref);
      }).catch(async (error: unknown) => {
        await adBonus.restore(bonus, claim);
        throw error;
      });
      if (!credited) return reply.code(404).send(NOT_FOUND);
      const response: AdBonusResponse = { wallet: await wallet.balance(ownerId) };
      return response;
    },
  );
}
