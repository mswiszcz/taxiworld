import {
  CARS,
  COSMETICS,
  RUSH_PASS_MAX_TIER,
  RUSH_PASS_TIERS,
  type RushPassClaimResponse,
  type RushPassRewardResult,
  type RushPassState,
} from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import type { SessionStore } from "../auth/sessions.ts";
import type { Today } from "../cities/days.ts";
import type { LoadoutRepository } from "../db/loadouts.ts";
import type { RushPassRepository } from "../db/rushPass.ts";
import { inTransaction, lockOwner } from "../db/transaction.ts";
import type { WalletRepository } from "../db/wallet.ts";
import type { AdPerksStore } from "../game/adPerksStore.ts";
import { authenticate, sessionOf } from "./authenticate.ts";

export const RUSH_PASS_RATE_LIMIT = { max: 30, timeWindow: "1 minute" } as const;

const claimSchema = z.object({
  tier: z.number().int().min(1).max(RUSH_PASS_MAX_TIER),
  track: z.enum(["free", "premium"]),
});

class PassError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface RushPassDeps {
  pool: Pool;
  sessions: SessionStore;
  wallet: WalletRepository;
  loadouts: LoadoutRepository;
  rushPass: RushPassRepository;
  adPerks: AdPerksStore;
  today: Today;
}

export function registerRushPassRoutes(
  app: FastifyInstance,
  { pool, sessions, wallet, loadouts, rushPass, adPerks, today }: RushPassDeps,
): void {
  const preHandler = authenticate(sessions);

  app.get("/api/rush-pass", { preHandler }, async (request) => {
    const ownerId = sessionOf(request).identity.id;
    const state: RushPassState = await rushPass.state(ownerId, new Date(`${today()}T12:00:00Z`));
    return state;
  });

  app.post(
    "/api/rush-pass/claim",
    { preHandler, config: { rateLimit: RUSH_PASS_RATE_LIMIT } },
    async (request, reply) => {
      const parsed = claimSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "Invalid Rush Pass claim" });

      const ownerId = sessionOf(request).identity.id;
      const { tier, track } = parsed.data;
      const now = new Date(`${today()}T12:00:00Z`);
      let boostShifts = 0;

      try {
        const result = await inTransaction(pool, async (client) => {
          await lockOwner(client, ownerId);
          const current = await rushPass.state(ownerId, now, client);
          if (tier > current.tier) throw new PassError(403, "Tier not unlocked yet");
          if (track === "premium" && !current.premiumUnlocked) {
            throw new PassError(403, "Premium Rush Pass required");
          }
          const recorded = await rushPass.recordClaim(
            client,
            ownerId,
            current.seasonId,
            tier,
            track,
          );
          if (!recorded) throw new PassError(409, "Reward already claimed");

          const rewardDef = RUSH_PASS_TIERS[tier - 1]![track];
          const ref = `${current.seasonId}:${track}:${tier}`;
          let reward: RushPassRewardResult;
          if (rewardDef.kind === "coins") {
            await wallet.credit(client, ownerId, rewardDef.amount, "rushPass", ref);
            reward = { kind: "coins", amount: rewardDef.amount, label: rewardDef.label };
          } else if (rewardDef.kind === "boost") {
            boostShifts = rewardDef.shifts;
            reward = { kind: "boost", shifts: rewardDef.shifts, label: rewardDef.label };
          } else {
            const itemId = rewardDef.kind === "cosmetic" ? rewardDef.item : rewardDef.car;
            const itemName =
              rewardDef.kind === "cosmetic"
                ? COSMETICS[rewardDef.item].name
                : CARS[rewardDef.car].name;
            const { rowCount } = await client.query(
              "SELECT 1 FROM inventory WHERE owner_id = $1 AND item = $2",
              [ownerId, itemId],
            );
            if ((rowCount ?? 0) === 0) {
              await client.query(
                "INSERT INTO inventory (owner_id, item) VALUES ($1, $2) ON CONFLICT DO NOTHING",
                [ownerId, itemId],
              );
              reward = { kind: "item", item: itemId, name: itemName };
            } else {
              await wallet.credit(
                client,
                ownerId,
                rewardDef.fallbackCoins,
                "rushPass",
                `${ref}:fallback`,
              );
              reward = {
                kind: "coins",
                amount: rewardDef.fallbackCoins,
                label: `${rewardDef.fallbackCoins} Coins`,
              };
            }
          }
          const state = await rushPass.state(ownerId, now, client);
          return { tier, track, reward, state };
        });

        let coinBoostShifts: number | undefined;
        if (boostShifts > 0) {
          coinBoostShifts = await adPerks.addCoinBoost(ownerId, boostShifts);
        }
        const shop = await loadouts.state(ownerId);
        const response: RushPassClaimResponse = {
          ...result,
          shop,
          ...(coinBoostShifts !== undefined && { coinBoostShifts }),
        };
        return response;
      } catch (error) {
        if (error instanceof PassError) {
          return reply.code(error.status).send({ error: error.message });
        }
        throw error;
      }
    },
  );
}
