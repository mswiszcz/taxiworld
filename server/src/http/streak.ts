import {
  COSMETICS,
  type StreakClaimResponse,
  type StreakRewardResult,
  type StreakState,
} from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { SessionStore } from "../auth/sessions.ts";
import type { Today } from "../cities/days.ts";
import type { LoadoutRepository } from "../db/loadouts.ts";
import type { StreakRepository } from "../db/streak.ts";
import { inTransaction, lockOwner } from "../db/transaction.ts";
import type { WalletRepository } from "../db/wallet.ts";
import type { AdPerksStore } from "../game/adPerksStore.ts";
import { authenticate, sessionOf } from "./authenticate.ts";

export const STREAK_RATE_LIMIT = { max: 20, timeWindow: "1 minute" } as const;

class AlreadyClaimedError extends Error {}

export interface StreakDeps {
  pool: Pool;
  sessions: SessionStore;
  wallet: WalletRepository;
  loadouts: LoadoutRepository;
  streak: StreakRepository;
  adPerks: AdPerksStore;
  today: Today;
}

export function registerStreakRoutes(
  app: FastifyInstance,
  { pool, sessions, wallet, loadouts, streak, adPerks, today }: StreakDeps,
): void {
  const preHandler = authenticate(sessions);

  app.get("/api/streak", { preHandler }, async (request) => {
    const ownerId = sessionOf(request).identity.id;
    const state: StreakState = await streak.state(ownerId, today());
    return state;
  });

  app.post(
    "/api/streak/claim",
    { preHandler, config: { rateLimit: STREAK_RATE_LIMIT } },
    async (request, reply) => {
      const ownerId = sessionOf(request).identity.id;
      const day = today();
      let boostShifts = 0;

      try {
        const claimed = await inTransaction(pool, async (client) => {
          await lockOwner(client, ownerId);
          const outcome = await streak.claim(client, ownerId, day);
          if (!outcome) throw new AlreadyClaimedError();

          const { dayIndex, rewardDef, state } = outcome;
          let reward: StreakRewardResult;
          if (rewardDef.kind === "coins") {
            await wallet.credit(client, ownerId, rewardDef.amount, "streak", `${day}:${dayIndex}`);
            reward = { kind: "coins", amount: rewardDef.amount, label: rewardDef.label };
          } else if (rewardDef.kind === "boost") {
            boostShifts = rewardDef.shifts;
            reward = { kind: "boost", shifts: rewardDef.shifts, label: rewardDef.label };
          } else {
            const { rowCount } = await client.query(
              "SELECT 1 FROM inventory WHERE owner_id = $1 AND item = $2",
              [ownerId, rewardDef.item],
            );
            if ((rowCount ?? 0) === 0) {
              await client.query(
                "INSERT INTO inventory (owner_id, item) VALUES ($1, $2) ON CONFLICT DO NOTHING",
                [ownerId, rewardDef.item],
              );
              reward = {
                kind: "cosmetic",
                item: rewardDef.item,
                name: COSMETICS[rewardDef.item].name,
              };
            } else {
              await wallet.credit(
                client,
                ownerId,
                rewardDef.fallbackCoins,
                "streak",
                `${day}:${dayIndex}:fallback`,
              );
              reward = {
                kind: "coins",
                amount: rewardDef.fallbackCoins,
                label: `${rewardDef.fallbackCoins} Coins`,
              };
            }
          }
          return { claimedDayIndex: dayIndex, reward, state };
        });

        let coinBoostShifts: number | undefined;
        if (boostShifts > 0) {
          coinBoostShifts = await adPerks.addCoinBoost(ownerId, boostShifts);
        }
        const shop = await loadouts.state(ownerId);
        const response: StreakClaimResponse = {
          ...claimed,
          shop,
          ...(coinBoostShifts !== undefined && { coinBoostShifts }),
        };
        return response;
      } catch (error) {
        if (error instanceof AlreadyClaimedError) {
          return reply.code(409).send({ error: "Daily streak already claimed today" });
        }
        throw error;
      }
    },
  );
}
