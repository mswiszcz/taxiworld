import {
  CAR_IDS,
  COSMETICS,
  PART_SLOTS,
  STYLE_KINDS,
  TUNING_SLOTS,
  encodePersona,
  fitsCar,
  isCar,
  isPartSlot,
  isPersonaPiece,
  isShopItemId,
  isTuningPart,
  personaSchema,
  plateError,
  sanitisePersona,
  shopPrice,
  type CosmeticId,
} from "@taxiworld/shared";
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import type { SessionStore } from "../auth/sessions.ts";
import type { LoadoutRepository } from "../db/loadouts.ts";
import { authenticate, sessionOf, type RequestSession } from "./authenticate.ts";

export const SHOP_RATE_LIMIT = { max: 30, timeWindow: "1 minute" } as const;

const itemSchema = z.string().max(64);
const buySchema = z.object({ item: itemSchema });
const equipSchema = z.object({ item: itemSchema, car: z.enum(CAR_IDS).optional() });
const unequipSchema = z.union([
  z.strictObject({ slot: z.enum(TUNING_SLOTS), car: z.enum(CAR_IDS) }),
  z.strictObject({ part: z.enum(PART_SLOTS), car: z.enum(CAR_IDS) }),
  z.strictObject({ kind: z.enum(STYLE_KINDS) }),
]);
const plateSchema = z.object({ plate: z.string().max(16) });
const personaBodySchema = z.object({ persona: personaSchema });

export interface ShopDeps {
  sessions: SessionStore;
  loadouts: LoadoutRepository;
}

export function registerShopRoutes(app: FastifyInstance, { sessions, loadouts }: ShopDeps): void {
  const preHandler = authenticate(sessions);
  const writeRoute = { preHandler, config: { rateLimit: SHOP_RATE_LIMIT } };

  function accountId(session: RequestSession, reply: FastifyReply): string | null {
    if (!session.identity.guest) return session.identity.id;
    void reply.code(403).send({ error: "Register to use the shop" });
    return null;
  }

  app.get("/api/shop", { preHandler }, async (request) => {
    const { identity } = sessionOf(request);
    return loadouts.state(identity.id, identity.guest);
  });

  app.post("/api/shop/buy", writeRoute, async (request, reply) => {
    const userId = accountId(sessionOf(request), reply);
    if (!userId) return reply;
    const parsed = buySchema.safeParse(request.body);
    if (!parsed.success || !isShopItemId(parsed.data.item)) {
      return reply.code(400).send({ error: "Unknown item" });
    }
    if (isPersonaPiece(parsed.data.item) && shopPrice(parsed.data.item) === 0) {
      return reply.code(400).send({ error: "That piece is free." });
    }
    if (isCar(parsed.data.item) && shopPrice(parsed.data.item) === 0) {
      return reply.code(400).send({ error: "That cab is free." });
    }
    const result = await loadouts.buy(userId, parsed.data.item);
    if (result === "owned") return reply.code(409).send({ error: "You already own that" });
    if (result === "poor") return reply.code(402).send({ error: "Not enough Cab Coins" });
    return loadouts.state(userId, false);
  });

  app.post("/api/shop/equip", writeRoute, async (request, reply) => {
    const userId = accountId(sessionOf(request), reply);
    if (!userId) return reply;
    const parsed = equipSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]!.message });
    const { item, car } = parsed.data;
    if (!isShopItemId(item) || isPersonaPiece(item) || isCar(item)) {
      return reply.code(400).send({ error: "Unknown item" });
    }
    const part = !isTuningPart(item) && isPartSlot(COSMETICS[item].kind);
    if ((isTuningPart(item) || part) && !car) {
      return reply.code(400).send({ error: "Choose a car for this part" });
    }
    if (part && !fitsCar(item as CosmeticId, car!)) {
      return reply.code(400).send({ error: "That part doesn't fit this car" });
    }
    if (!(await loadouts.owns(userId, item))) {
      return reply.code(403).send({ error: "You don't own that" });
    }
    if (isTuningPart(item)) await loadouts.equipTuning(userId, car!, item);
    else if (part) await loadouts.equipPart(userId, car!, item);
    else await loadouts.equipCosmetic(userId, item);
    return loadouts.state(userId, false);
  });

  app.post("/api/shop/unequip", writeRoute, async (request, reply) => {
    const userId = accountId(sessionOf(request), reply);
    if (!userId) return reply;
    const parsed = unequipSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Name a car slot or cosmetic kind" });
    await loadouts.unequip(userId, parsed.data);
    return loadouts.state(userId, false);
  });

  app.put("/api/persona", writeRoute, async (request, reply) => {
    const userId = accountId(sessionOf(request), reply);
    if (!userId) return reply;
    const parsed = personaBodySchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Send a persona" });
    const owned = new Set(await loadouts.owned(userId));
    await loadouts.setPersona(userId, encodePersona(sanitisePersona(parsed.data.persona, owned)));
    return loadouts.state(userId, false);
  });

  app.post("/api/shop/plate", writeRoute, async (request, reply) => {
    const userId = accountId(sessionOf(request), reply);
    if (!userId) return reply;
    const parsed = plateSchema.safeParse(request.body);
    const plate = parsed.success ? parsed.data.plate.trim().toUpperCase() : "";
    const error = parsed.success ? plateError(plate) : "Send a plate";
    if (error) return reply.code(400).send({ error });
    await loadouts.setPlate(userId, plate);
    return loadouts.state(userId, false);
  });
}
