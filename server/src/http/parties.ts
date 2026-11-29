import {
  PARTY_ERRORS,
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
import { authenticate, sessionOf } from "./authenticate.ts";
import { playerFor } from "./gameSocket.ts";

export const PARTY_RATE_LIMIT = { max: 5, timeWindow: "1 minute" } as const;
export const PARTY_LOOKUP_RATE_LIMIT = { max: 30, timeWindow: "1 minute" } as const;
export const PARTY_SOCKET_PATH = "/ws";

const lookupParams = z.object({ code: partyCodeSchema });

export interface PartyRouteDeps {
  sessions: SessionStore;
  users: UserRepository;
  parties: PartyRegistry;
}

export function registerPartyRoutes(
  app: FastifyInstance,
  { sessions, users, parties }: PartyRouteDeps,
): void {
  app.post(
    "/api/parties",
    { config: { rateLimit: PARTY_RATE_LIMIT }, preHandler: authenticate(sessions) },
    async (request, reply) => {
      const host = await playerFor(sessionOf(request).identity, users);
      if (!host) return reply.code(401).send({ error: "Authentication required" });
      const code = await parties.create(host);
      if (!code) return reply.code(503).send({ error: "No party code available, try again" });
      const response: CreatePartyResponse = { code, ws: PARTY_SOCKET_PATH };
      return reply.code(201).send(response);
    },
  );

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
