import {
  GUEST_NAME_PATTERN,
  PARTY_ERRORS,
  isOffensiveName,
  partyCodeSchema,
  type CreatePartyResponse,
  type PartyLookupResponse,
  type PartyNotFoundResponse,
} from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { SessionStore } from "../auth/sessions.ts";
import type { UserRepository } from "../db/users.ts";
import type { PartyRegistry } from "../game/partyRegistry.ts";
import { bearerToken } from "./authenticate.ts";
import { playerFor } from "./gameSocket.ts";

export const PARTY_RATE_LIMIT = { max: 5, timeWindow: "1 minute" } as const;
export const PARTY_LOOKUP_RATE_LIMIT = { max: 30, timeWindow: "1 minute" } as const;
export const PARTY_SOCKET_PATH = "/ws";

const lookupParams = z.object({ code: partyCodeSchema });
const pokiTokenPattern = /^poki-[A-Za-z0-9_-]{8,64}$/;
const createBodySchema = z.object({ name: z.string().max(32).optional() }).optional();

export interface PartyRouteDeps {
  sessions: SessionStore | null;
  users: UserRepository;
  parties: PartyRegistry;
  leanMode?: boolean;
}

export function registerPartyRoutes(
  app: FastifyInstance,
  { sessions, users, parties, leanMode = false }: PartyRouteDeps,
): void {
  app.post("/api/parties", { config: { rateLimit: PARTY_RATE_LIMIT } }, async (request, reply) => {
    const token = bearerToken(request.headers.authorization);
    let host: { id: string; name: string } | null = null;
    if (leanMode && token && pokiTokenPattern.test(token)) {
      const body = createBodySchema.safeParse(request.body);
      const rawName = body.success ? body.data?.name : undefined;
      const name =
        rawName && GUEST_NAME_PATTERN.test(rawName) && !isOffensiveName(rawName) ? rawName : "Host";
      host = { id: token, name };
    } else if (sessions && token) {
      const identity = await sessions.resolve(token);
      if (identity) host = await playerFor(identity, users);
    }
    if (!host) return reply.code(401).send({ error: "Authentication required" });
    const code = await parties.create(host);
    if (!code) return reply.code(503).send({ error: "No party code available, try again" });
    const response: CreatePartyResponse = { code, ws: PARTY_SOCKET_PATH };
    return reply.code(201).send(response);
  });

  app.get(
    "/api/parties/:code",
    { config: { rateLimit: PARTY_LOOKUP_RATE_LIMIT } },
    async (request, reply) => {
      const params = lookupParams.safeParse(request.params);
      const summary = params.success ? await parties.lookup(params.data.code) : null;
      if (!summary) {
        const response: PartyNotFoundResponse = { error: PARTY_ERRORS.notFound.message };
        return reply.code(404).send(response);
      }
      const response: PartyLookupResponse = { ...summary, ws: PARTY_SOCKET_PATH };
      return response;
    },
  );
}
