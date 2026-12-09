import {
  CAR_IDS,
  COSMETICS,
  PART_SLOTS,
  STYLE_KINDS,
  TUNING_SLOTS,
  encodePersona,
  fitsCar,
  formatUnlockError,
  isCar,
  isPartSlot,
  isPersonaItem,
  isShopItemId,
  isTuningPart,
  personaSchema,
  plateError,
  sanitisePersona,
  shopPrice,
  unlockStatus,
  type CosmeticId,
} from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { SessionStore } from "../auth/sessions.ts";
import type { LoadoutRepository } from "../db/loadouts.ts";
import type { ProgressionRepository } from "../db/progression.ts";
import { authenticate, sessionOf } from "./authenticate.ts";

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
  progression?: ProgressionRepository;
}

export function registerShopRoutes(
  app: FastifyInstance,
  { sessions, loadouts, progression }: ShopDeps,
): void {
  const preHandler = authenticate(sessions);
  const writeRoute = { preHandler, config: { rateLimit: SHOP_RATE_LIMIT } };

  app.get("/api/shop", { preHandler }, async (request) => {
    return loadouts.state(sessionOf(request).identity.id);
  });

  app.post("/api/shop/buy", writeRoute, async (request, reply) => {
    const ownerId = sessionOf(request).identity.id;
    const parsed = buySchema.safeParse(request.body);
    if (!parsed.success || !isShopItemId(parsed.data.item)) {
      return reply.code(400).send({ error: "Unknown item" });
    }
    if (isPersonaItem(parsed.data.item) && shopPrice(parsed.data.item) === 0) {
      return reply.code(400).send({ error: "That item is free." });
    }
    if (isCar(parsed.data.item) && shopPrice(parsed.data.item) === 0) {
      return reply.code(400).send({ error: "That cab is free." });
    }
    if (progression) {
      const [progress, owned] = await Promise.all([
        progression.load(ownerId),
        loadouts.owned(ownerId),
      ]);
      const status = unlockStatus(parsed.data.item, progress, new Set(owned));
      if (!status.unlocked) {
        return reply.code(403).send({ error: formatUnlockError(status) });
      }
    }
    const result = await loadouts.buy(ownerId, parsed.data.item);
    if (result === "owned") return reply.code(409).send({ error: "You already own that" });
    if (result === "poor") return reply.code(402).send({ error: "Not enough Cab Coins" });
    return loadouts.state(ownerId);
  });

  app.post("/api/shop/equip", writeRoute, async (request, reply) => {
    const ownerId = sessionOf(request).identity.id;
    const parsed = equipSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]!.message });
    const { item, car } = parsed.data;
    if (!isShopItemId(item) || isPersonaItem(item) || isCar(item)) {
      return reply.code(400).send({ error: "Unknown item" });
    }
    const part = !isTuningPart(item) && isPartSlot(COSMETICS[item].kind);
    if ((isTuningPart(item) || part) && !car) {
      return reply.code(400).send({ error: "Choose a car for this part" });
    }
    if (part && !fitsCar(item as CosmeticId, car!)) {
      return reply.code(400).send({ error: "That part doesn't fit this car" });
    }
    if (!(await loadouts.owns(ownerId, item))) {
      return reply.code(403).send({ error: "You don't own that" });
    }
    if (isTuningPart(item)) await loadouts.equipTuning(ownerId, car!, item);
    else if (part) await loadouts.equipPart(ownerId, car!, item);
    else await loadouts.equipCosmetic(ownerId, item);
    return loadouts.state(ownerId);
  });

  app.post("/api/shop/unequip", writeRoute, async (request, reply) => {
    const ownerId = sessionOf(request).identity.id;
    const parsed = unequipSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Name a car slot or cosmetic kind" });
    await loadouts.unequip(ownerId, parsed.data);
    return loadouts.state(ownerId);
  });

  app.put("/api/persona", writeRoute, async (request, reply) => {
    const ownerId = sessionOf(request).identity.id;
    const parsed = personaBodySchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Send a persona" });
    const owned = new Set(await loadouts.owned(ownerId));
    await loadouts.setPersona(ownerId, encodePersona(sanitisePersona(parsed.data.persona, owned)));
    return loadouts.state(ownerId);
  });

  app.post("/api/shop/plate", writeRoute, async (request, reply) => {
    const ownerId = sessionOf(request).identity.id;
    const parsed = plateSchema.safeParse(request.body);
    const plate = parsed.success ? parsed.data.plate.trim().toUpperCase() : "";
    const error = parsed.success ? plateError(plate) : "Send a plate";
    if (error) return reply.code(400).send({ error });
    await loadouts.setPlate(ownerId, plate);
    return loadouts.state(ownerId);
  });
}
