import {
  CAR_IDS,
  CARS,
  PODIUM_BOOST,
  WALLET,
  type AdBonusResponse,
  type AdCoinBoostResponse,
  type AdPerksState,
  type AdTestDriveResponse,
  type PodiumBoostResponse,
} from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import type { SessionStore } from "../auth/sessions.ts";
import type { LoadoutRepository } from "../db/loadouts.ts";
import { inTransaction, lockOwner } from "../db/transaction.ts";
import type { MetricsRepository } from "../db/metrics.ts";
import type { UserRepository } from "../db/users.ts";
import type { WalletRepository } from "../db/wallet.ts";
import type { AdBonusClaim, AdBonusStore } from "../game/adBonusStore.ts";
import {
  TEST_DRIVE_TTL_SECONDS,
  pickPodiumStartItem,
  type AdPerksStore,
} from "../game/adPerksStore.ts";
import { authenticate, sessionOf } from "./authenticate.ts";

export const AD_BONUS_RATE_LIMIT = { max: 30, timeWindow: "1 minute" } as const;

const claimSchema = z.object({ bonus: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/) });
const testDriveSchema = z.object({ car: z.enum(CAR_IDS) });
const NOT_FOUND = { error: "No bonus to claim" };

export interface WalletDeps {
  pool: Pool;
  sessions: SessionStore;
  users: UserRepository;
  wallet: WalletRepository;
  loadouts: LoadoutRepository;
  adBonus: AdBonusStore;
  adPerks: AdPerksStore;
  metrics?: MetricsRepository;
}

export function registerWalletRoutes(
  app: FastifyInstance,
  { pool, sessions, users, wallet, loadouts, adBonus, adPerks, metrics }: WalletDeps,
): void {
  const preHandler = authenticate(sessions);
  const rateLimited = { preHandler, config: { rateLimit: AD_BONUS_RATE_LIMIT } };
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
      const { identity } = sessionOf(request);
      void metrics
        ?.recordClient(identity.id, identity.guest, "ad:doubleCoins", claim.amount)
        .catch(() => undefined);
      const response: AdBonusResponse = { wallet: await wallet.balance(ownerId) };
      return response;
    },
  );

  app.get("/api/wallet/perks", { preHandler }, async (request) => {
    const ownerId = sessionOf(request).identity.id;
    const [coinBoostShifts, testDriveCar, startItem] = await Promise.all([
      adPerks.getCoinBoost(ownerId),
      adPerks.peekTestDrive(ownerId),
      adPerks.peekStartItem(ownerId),
    ]);
    const response: AdPerksState = {
      coinBoostShifts,
      testDriveCar,
      ...(startItem && { startItem }),
    };
    return response;
  });

  app.post("/api/wallet/ad-test-drive", rateLimited, async (request, reply) => {
    const parsed = testDriveSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Choose a cab to test drive" });
    const { car } = parsed.data;
    if (CARS[car].price === 0) {
      return reply.code(400).send({ error: "That cab is already free." });
    }
    const ownerId = sessionOf(request).identity.id;
    if (await loadouts.owns(ownerId, car)) {
      return reply.code(409).send({ error: "You already own that cab" });
    }
    await adPerks.grantTestDrive(ownerId, car);
    const { identity } = sessionOf(request);
    void metrics
      ?.recordClient(identity.id, identity.guest, "ad:testDrive", 0, car)
      .catch(() => undefined);
    const response: AdTestDriveResponse = { car, expiresInSeconds: TEST_DRIVE_TTL_SECONDS };
    return response;
  });

  app.post("/api/wallet/ad-coin-boost", rateLimited, async (request) => {
    const { identity } = sessionOf(request);
    const ownerId = identity.id;
    const shiftsLeft = await adPerks.addCoinBoost(ownerId, WALLET.coinBoostShifts);
    void metrics
      ?.recordClient(identity.id, identity.guest, "ad:coinBoost", shiftsLeft)
      .catch(() => undefined);
    const response: AdCoinBoostResponse = { shiftsLeft };
    return response;
  });

  app.post("/api/wallet/podium-boost", rateLimited, async (request, reply) => {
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
    const { identity } = sessionOf(request);
    void metrics
      ?.recordClient(identity.id, identity.guest, "ad:podiumBoost", claim.amount)
      .catch(() => undefined);
    const startItem = pickPodiumStartItem();
    const [shiftsLeft] = await Promise.all([
      adPerks.addCoinBoost(ownerId, PODIUM_BOOST.coinBoostShifts),
      adPerks.grantStartItem(ownerId, startItem),
    ]);
    const response: PodiumBoostResponse = {
      wallet: await wallet.balance(ownerId),
      shiftsLeft,
      startItem,
    };
    return response;
  });
}
