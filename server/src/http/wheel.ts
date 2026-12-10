import { randomBytes } from "node:crypto";
import {
  COSMETICS,
  COSMETIC_IDS,
  WHEEL_MAX_AD_SPINS,
  WHEEL_SLICES,
  pickWheelSlice,
  type CosmeticId,
  type WheelReward,
  type WheelSpinResponse,
  type WheelState,
} from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import type { SessionStore } from "../auth/sessions.ts";
import type { Today } from "../cities/days.ts";
import type { LoadoutRepository } from "../db/loadouts.ts";
import type { MetricsRepository } from "../db/metrics.ts";
import { inTransaction, lockOwner } from "../db/transaction.ts";
import type { WalletRepository } from "../db/wallet.ts";
import type { WheelRepository } from "../db/wheel.ts";
import type { AdPerksStore } from "../game/adPerksStore.ts";
import { authenticate, sessionOf } from "./authenticate.ts";

export const WHEEL_RATE_LIMIT = { max: 30, timeWindow: "1 minute" } as const;
const EXCLUDED_COSMETICS = new Set<CosmeticId>(["bandOff", "spoilerDelete"]);
const spinSchema = z.object({ mode: z.enum(["free", "ad"]) });

class NoSpinsLeft extends Error {}

export interface WheelDeps {
  pool: Pool;
  sessions: SessionStore;
  wallet: WalletRepository;
  loadouts: LoadoutRepository;
  wheel: WheelRepository;
  adPerks: AdPerksStore;
  metrics?: MetricsRepository;
  today: Today;
}

export function registerWheelRoutes(
  app: FastifyInstance,
  { pool, sessions, wallet, loadouts, wheel, adPerks, metrics, today }: WheelDeps,
): void {
  const preHandler = authenticate(sessions);

  app.get("/api/wheel", { preHandler }, async (request) => {
    const ownerId = sessionOf(request).identity.id;
    const counts = await wheel.state(ownerId, today());
    const response: WheelState = {
      ...counts,
      maxAdSpins: WHEEL_MAX_AD_SPINS,
      slices: WHEEL_SLICES,
    };
    return response;
  });

  app.post(
    "/api/wheel/spin",
    { preHandler, config: { rateLimit: WHEEL_RATE_LIMIT } },
    async (request, reply) => {
      const parsed = spinSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "Choose free or ad spin" });
      const { identity } = sessionOf(request);
      const ownerId = identity.id;
      const day = today();
      const { mode } = parsed.data;
      let boostShifts = 0;

      try {
        const result = await inTransaction(pool, async (client) => {
          await lockOwner(client, ownerId);
          if (!(await wheel.consumeSpin(client, ownerId, day, mode))) {
            throw new NoSpinsLeft();
          }
          const { index: sliceIndex, slice } = pickWheelSlice(Math.random());
          let reward: WheelReward;
          if (slice.kind === "coins") {
            const ref = `${day}:${mode}:${randomBytes(6).toString("hex")}`;
            await wallet.credit(client, ownerId, slice.amount, "wheel", ref);
            reward = { kind: "coins", amount: slice.amount, label: slice.label };
          } else if (slice.kind === "boost") {
            boostShifts = slice.shifts;
            reward = { kind: "boost", shifts: slice.shifts, label: slice.label };
          } else {
            const { rows } = await client.query<{ item: string }>(
              "SELECT item FROM inventory WHERE owner_id = $1",
              [ownerId],
            );
            const owned = new Set(rows.map((row) => row.item));
            const candidates = COSMETIC_IDS.filter(
              (id) => !EXCLUDED_COSMETICS.has(id) && !owned.has(id),
            );
            if (candidates.length > 0) {
              const item = candidates[Math.floor(Math.random() * candidates.length)]!;
              await client.query(
                "INSERT INTO inventory (owner_id, item) VALUES ($1, $2) ON CONFLICT DO NOTHING",
                [ownerId, item],
              );
              reward = { kind: "cosmetic", item, name: COSMETICS[item].name };
            } else {
              const ref = `${day}:${mode}:${randomBytes(6).toString("hex")}`;
              await wallet.credit(client, ownerId, slice.fallbackCoins, "wheel", ref);
              reward = {
                kind: "coins",
                amount: slice.fallbackCoins,
                label: `${slice.fallbackCoins} Coins`,
              };
            }
          }
          const counts = await wheel.state(ownerId, day, client);
          return { sliceIndex, reward, ...counts };
        });

        if (boostShifts > 0) await adPerks.addCoinBoost(ownerId, boostShifts);
        if (mode === "ad") {
          void metrics
            ?.recordClient(identity.id, identity.guest, "ad:wheel", 0)
            .catch(() => undefined);
        }
        const shop = await loadouts.state(ownerId);
        const response: WheelSpinResponse = { ...result, shop };
        return response;
      } catch (error) {
        if (error instanceof NoSpinsLeft) {
          return reply.code(409).send({ error: "No spins left today" });
        }
        throw error;
      }
    },
  );
}
