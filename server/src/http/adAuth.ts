import {
  AD_ERRORS,
  loginSchema,
  signupSchema,
  type AdvertiserAuthResponse,
  type AdvertiserView,
} from "@taxiworld/shared";
import argon2 from "argon2";
import type {
  FastifyInstance,
  FastifyReply,
  FastifyRequest,
  preHandlerAsyncHookHandler,
} from "fastify";
import type { AdvertiserRecord, AdvertiserRepository } from "../ads/advertisers.ts";
import type { AdvertiserSessionStore } from "../ads/advertiserSessions.ts";
import { AUTH_RATE_LIMIT } from "./auth.ts";
import { bearerToken } from "./authenticate.ts";

export interface AdvertiserSession {
  advertiserId: string;
  email: string;
  admin: boolean;
  token: string;
}

declare module "fastify" {
  interface FastifyRequest {
    advertiser: AdvertiserSession | null;
  }
}

export interface AdGuards {
  advertiser: preHandlerAsyncHookHandler;
  admin: preHandlerAsyncHookHandler;
}

interface AdGuardDeps {
  sessions: AdvertiserSessionStore;
  advertisers: AdvertiserRepository;
  adminIds: readonly string[];
}

let decoyHash: Promise<string> | null = null;

async function verifyAgainstDecoy(password: string): Promise<void> {
  decoyHash ??= argon2.hash("decoy-password-for-unknown-advertisers");
  await argon2.verify(await decoyHash, password);
}

export function adGuards({ sessions, advertisers, adminIds }: AdGuardDeps): AdGuards {
  async function identify(request: FastifyRequest, reply: FastifyReply): Promise<boolean> {
    const token = bearerToken(request.headers.authorization);
    const advertiserId = token && (await sessions.resolve(token));
    const record = advertiserId ? await advertisers.findById(advertiserId) : null;
    if (!token || !record) {
      await reply.code(401).send({ error: AD_ERRORS.authRequired });
      return false;
    }
    request.advertiser = {
      advertiserId: record.id,
      email: record.email,
      admin: adminIds.includes(record.id),
      token,
    };
    return true;
  }

  return {
    advertiser: async (request, reply) => {
      await identify(request, reply);
    },
    admin: async (request, reply) => {
      if (!(await identify(request, reply))) return;
      if (!advertiserOf(request).admin) await reply.code(403).send({ error: AD_ERRORS.adminOnly });
    },
  };
}

export function advertiserOf(request: FastifyRequest): AdvertiserSession {
  if (!request.advertiser) throw new Error("Route is missing the advertiser preHandler");
  return request.advertiser;
}

export function advertiserView(
  record: AdvertiserRecord,
  adminIds: readonly string[],
): AdvertiserView {
  return {
    id: record.id,
    email: record.email,
    company: record.company,
    balanceMicros: record.balanceMicros,
    admin: adminIds.includes(record.id),
  };
}

export interface AdAuthDeps {
  advertisers: AdvertiserRepository;
  sessions: AdvertiserSessionStore;
  guards: AdGuards;
  adminIds: readonly string[];
}

export function registerAdAuthRoutes(
  app: FastifyInstance,
  { advertisers, sessions, guards, adminIds }: AdAuthDeps,
): void {
  const rateLimited = { config: { rateLimit: AUTH_RATE_LIMIT } };

  async function authResponse(record: AdvertiserRecord): Promise<AdvertiserAuthResponse> {
    return {
      token: await sessions.create(record.id),
      advertiser: advertiserView(record, adminIds),
    };
  }

  app.post("/api/ads/auth/signup", rateLimited, async (request, reply) => {
    const parsed = signupSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]!.message });
    const { email, password, company } = parsed.data;
    const record = await advertisers.create({
      email,
      company,
      passwordHash: await argon2.hash(password),
    });
    if (!record) return reply.code(409).send({ error: AD_ERRORS.emailTaken });
    return reply.code(201).send(await authResponse(record));
  });

  app.post("/api/ads/auth/login", rateLimited, async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]!.message });
    const { email, password } = parsed.data;
    const record = await advertisers.findByEmail(email);
    if (!record) {
      await verifyAgainstDecoy(password);
      return reply.code(401).send({ error: AD_ERRORS.invalidCredentials });
    }
    if (!(await argon2.verify(record.passwordHash, password))) {
      return reply.code(401).send({ error: AD_ERRORS.invalidCredentials });
    }
    return authResponse(record);
  });

  app.post("/api/ads/auth/logout", { preHandler: guards.advertiser }, async (request, reply) => {
    await sessions.destroy(advertiserOf(request).token);
    return reply.code(204).send();
  });

  app.get("/api/ads/me", { preHandler: guards.advertiser }, async (request, reply) => {
    const record = await advertisers.findById(advertiserOf(request).advertiserId);
    if (!record) return reply.code(401).send({ error: AD_ERRORS.authRequired });
    return advertiserView(record, adminIds);
  });
}
