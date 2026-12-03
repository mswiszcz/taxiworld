import type { FastifyReply, FastifyRequest } from "fastify";
import type { Identity, SessionStore } from "../auth/sessions.ts";

export interface RequestSession {
  identity: Identity;
  token: string;
}

declare module "fastify" {
  interface FastifyRequest {
    session: RequestSession | null;
  }
}

export function bearerToken(header: string | undefined): string | null {
  const match = /^Bearer ([A-Za-z0-9_-]{1,200})$/.exec(header ?? "");
  return match?.[1] ?? null;
}

export async function guestSessionOf(
  sessions: SessionStore,
  request: FastifyRequest,
): Promise<{ token: string; id: string } | null> {
  const token = bearerToken(request.headers.authorization);
  const identity = token ? await sessions.resolve(token) : null;
  return token && identity?.guest ? { token, id: identity.id } : null;
}

export function authenticate(sessions: SessionStore) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const token = bearerToken(request.headers.authorization);
    const identity = token && (await sessions.resolve(token));
    if (!token || !identity) {
      await reply.code(401).send({ error: "Authentication required" });
      return;
    }
    request.session = { identity, token };
  };
}

export function sessionOf(request: FastifyRequest): RequestSession {
  if (!request.session) throw new Error("Route is missing the authenticate preHandler");
  return request.session;
}
