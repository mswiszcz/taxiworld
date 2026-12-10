import fastifyCompress from "@fastify/compress";
import fastifyCors from "@fastify/cors";
import fastifyRateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import fastifyWebsocket from "@fastify/websocket";
import { hostname } from "node:os";
import { MAX_MESSAGE_BYTES } from "@taxiworld/shared";
import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import type { Redis } from "ioredis";
import type { Pool } from "pg";
import { AdCampaignRepository } from "./ads/campaigns.ts";
import { AdvertiserRepository } from "./ads/advertisers.ts";
import { AdvertiserSessionStore } from "./ads/advertiserSessions.ts";
import { AdCreativeRepository } from "./ads/creatives.ts";
import { AdLedger } from "./ads/ledger.ts";
import type { Payments } from "./ads/types.ts";
import { CampaignCatalog } from "./ads/catalog.ts";
import { ImpressionStore, type ImpressionRedis } from "./ads/impressions.ts";
import { SessionStore } from "./auth/sessions.ts";
import { CityStore } from "./cities/cityStore.ts";
import { todayFrom, type Today } from "./cities/days.ts";
import { ChallengeRepository } from "./db/challenges.ts";
import { LoadoutRepository } from "./db/loadouts.ts";
import { MetricsRepository } from "./db/metrics.ts";
import { PassportRepository } from "./db/passport.ts";
import { ProgressionRepository } from "./db/progression.ts";
import { SchoolRepository } from "./db/school.ts";
import { DatabaseShiftSink } from "./db/shiftSink.ts";
import { ShiftRepository } from "./db/shifts.ts";
import { UserRepository } from "./db/users.ts";
import { WalletRepository } from "./db/wallet.ts";
import { WheelRepository } from "./db/wheel.ts";
import { AdBonusStore, type AdBonusRedis } from "./game/adBonusStore.ts";
import { AdPerksStore, type AdPerksRedis } from "./game/adPerksStore.ts";
import { InProcessWorldHost } from "./game/host/inProcessHost.ts";
import type { WorldHost } from "./game/host/types.ts";
import { WorkerPool } from "./game/host/workerPool.ts";
import { Lobby } from "./game/lobby.ts";
import { PartyRegistry } from "./game/partyRegistry.ts";
import { PartyStore, type PartyRedis } from "./game/partyStore.ts";
import { registerAccountRoutes } from "./http/account.ts";
import { adGuards, registerAdAuthRoutes } from "./http/adAuth.ts";
import { registerAdCampaignRoutes } from "./http/adCampaigns.ts";
import { registerAdBillingRoutes } from "./http/adBilling.ts";
import { registerAuthRoutes } from "./http/auth.ts";
import { registerChallengeRoutes } from "./http/challenges.ts";
import { registerPassportRoutes } from "./http/passport.ts";
import { registerAdCreativeRoutes } from "./http/adCreatives.ts";
import { registerAdModerationRoutes } from "./http/adModeration.ts";
import { registerGameSocket } from "./http/gameSocket.ts";
import { registerMetricsRoutes } from "./http/metrics.ts";
import { originMatcher } from "./http/origins.ts";
import { registerPartyRoutes } from "./http/parties.ts";
import { registerPublicRoutes } from "./http/public.ts";
import { registerSchoolRoutes } from "./http/school.ts";
import { registerShopRoutes } from "./http/shop.ts";
import { registerWalletRoutes } from "./http/wallet.ts";
import { registerWheelRoutes } from "./http/wheel.ts";

export interface AppOptions {
  pool: Pool;
  redis: Pick<Redis, "ping" | "get" | "set" | "del"> &
    PartyRedis &
    ImpressionRedis &
    AdBonusRedis &
    AdPerksRedis;
  cityDirectory: string;
  adDirectory: string;
  adAdmins?: readonly string[];
  payments?: Payments | null;
  corsOrigins?: readonly string[];
  publicUrl?: string;
  trustProxy?: boolean | string[];
  clientDirectory?: string;
  portalDirectory?: string;
  paidAds?: boolean;
  ownAccounts?: boolean;
  chaosOrbBots?: boolean;
  logger?: FastifyServerOptions["logger"];
  worldWorkers?: number;
  today?: Today;
}

export async function buildApp(options: AppOptions): Promise<FastifyInstance> {
  const paidAds = options.paidAds ?? false;
  const ownAccounts = options.ownAccounts ?? false;
  const app = Fastify({
    logger: options.logger ?? false,
    bodyLimit: 16 * 1024,
    trustProxy: options.trustProxy ?? false,
  });
  app.decorateRequest("session", null);
  app.decorateRequest("advertiser", null);

  const users = new UserRepository(options.pool);
  const shifts = new ShiftRepository(options.pool);
  const sessions = new SessionStore(options.redis);
  const wallet = new WalletRepository(options.pool);
  const loadouts = new LoadoutRepository(options.pool);
  const challenges = new ChallengeRepository(options.pool);
  const school = new SchoolRepository(options.pool);
  const metrics = new MetricsRepository(options.pool);
  const passport = new PassportRepository(options.pool);
  const progression = new ProgressionRepository(options.pool);
  const wheel = new WheelRepository(options.pool);
  const adAdmins = options.adAdmins ?? [];
  const advertisers = new AdvertiserRepository(options.pool);
  const campaigns = new AdCampaignRepository(options.pool);
  const creatives = new AdCreativeRepository(options.pool);
  const advertiserSessions = new AdvertiserSessionStore(options.redis);
  const guards = adGuards({ sessions: advertiserSessions, advertisers, adminIds: adAdmins });
  const today = options.today ?? todayFrom(undefined);
  const cities = new CityStore(options.cityDirectory, app.log);
  const adBonus = new AdBonusStore(options.redis, app.log);
  const adPerks = new AdPerksStore(options.redis);
  const shiftSink = new DatabaseShiftSink(
    options.pool,
    app.log,
    (city) => cities.page(city, today()),
    adPerks,
  );
  const catalog = new CampaignCatalog(options.pool, app.log);
  const impressions = new ImpressionStore({
    redis: options.redis,
    pool: options.pool,
    log: app.log,
  });
  const adServing = { catalog, impressions };
  const worldWorkers = options.worldWorkers ?? 0;
  const workerPool =
    worldWorkers > 0
      ? new WorkerPool({
          size: worldWorkers,
          cityDirectory: options.cityDirectory,
          cities,
          today,
          catalog,
          effects: { shifts: shiftSink, adBonus, impressions },
          log: app.log,
        })
      : null;
  const worldHost: WorldHost =
    workerPool ??
    new InProcessWorldHost({
      loadCity: (id, day) => cities.runtime(id, day),
      shifts: shiftSink,
      ads: paidAds ? adServing : undefined,
      log: app.log,
      adBonus,
      chaosOrbBots: options.chaosOrbBots,
    });
  const lobby = new Lobby(worldHost);
  const parties = new PartyRegistry(new PartyStore(options.redis), {
    node: hostname(),
    random: Math.random,
    log: app.log,
    today,
    createWorld: async (id, map, options) => {
      const world = worldHost.open(id, map, { ...options, adBonus: false });
      return (await world.ready) ? world : null;
    },
  });
  app.addHook("onReady", async () => {
    if (paidAds) {
      catalog.start();
      impressions.start();
    }
  });
  app.addHook("onClose", async () => {
    await worldHost.close();
    cities.close();
    parties.close();
    await shiftSink.flush();
    if (paidAds) {
      catalog.stop();
      await impressions.stop();
    }
  });

  const corsOrigins = options.corsOrigins ?? [];
  const allowsOrigin = corsOrigins.length > 0 ? originMatcher(corsOrigins) : null;
  if (allowsOrigin) {
    await app.register(fastifyCors, {
      origin: (origin, callback) => callback(null, allowsOrigin(origin)),
      allowedHeaders: ["Authorization", "Content-Type"],
      exposedHeaders: ["ETag"],
    });
  }
  await app.register(fastifyCompress);
  await app.register(fastifyRateLimit, { global: false });
  await app.register(fastifyWebsocket, { options: { maxPayload: MAX_MESSAGE_BYTES } });

  registerPublicRoutes(app, {
    pool: options.pool,
    redis: options.redis,
    cities,
    shifts,
    worlds: worldHost,
    today,
  });
  registerAuthRoutes(app, {
    pool: options.pool,
    users,
    sessions,
    wallet,
    challenges,
    school,
    passport,
    loadouts,
    wheel,
    progression,
    adPerks,
    ownAccounts,
  });
  registerAccountRoutes(app, { users, shifts, sessions, wallet });
  registerShopRoutes(app, { sessions, loadouts, progression });
  registerWalletRoutes(app, {
    pool: options.pool,
    sessions,
    users,
    wallet,
    loadouts,
    adBonus,
    adPerks,
    metrics,
  });
  registerWheelRoutes(app, {
    pool: options.pool,
    sessions,
    wallet,
    loadouts,
    wheel,
    adPerks,
    metrics,
    today,
  });
  registerChallengeRoutes(app, { sessions, challenges });
  registerPassportRoutes(app, { sessions, passport, cities, today });
  registerSchoolRoutes(app, { pool: options.pool, sessions, school, wallet, progression });
  registerMetricsRoutes(app, { sessions, metrics });
  registerPartyRoutes(app, { sessions, users, parties });
  registerGameSocket(app, {
    sessions,
    users,
    lobby,
    loadouts,
    passport,
    parties,
    today,
    wallet,
    adPerks,
    ...(workerPool && { frames: workerPool.metrics }),
    origins: {
      allows: allowsOrigin,
      ...(options.publicUrl && { publicOrigin: new URL(options.publicUrl).origin }),
    },
  });
  await registerAdCreativeRoutes(app, {
    directory: options.adDirectory,
    creatives,
    guards,
    paidAds,
  });
  if (paidAds) {
    registerAdAuthRoutes(app, {
      advertisers,
      sessions: advertiserSessions,
      guards,
      adminIds: adAdmins,
    });
    registerAdCampaignRoutes(app, { campaigns, guards });
    registerAdModerationRoutes(app, { creatives, catalog, guards });
    await registerAdBillingRoutes(app, {
      pool: options.pool,
      payments: options.payments ?? null,
      ledger: new AdLedger(options.pool),
      advertisers,
      guards,
    });
  }

  if (paidAds && options.portalDirectory) {
    await app.register(fastifyStatic, {
      root: options.portalDirectory,
      prefix: "/advertise",
      decorateReply: false,
      redirect: true,
    });
  }

  if (options.clientDirectory) {
    await app.register(fastifyStatic, {
      root: options.clientDirectory,
      preCompressed: true,
      setHeaders: (reply, path) => {
        if (path.endsWith("/index.html") || path.endsWith("\\index.html")) {
          reply.header("cache-control", "no-cache");
        } else if (path.includes("/assets/") || path.includes("\\assets\\")) {
          reply.header("cache-control", "public, max-age=31536000, immutable");
        } else {
          reply.header("cache-control", "public, max-age=86400");
        }
      },
    });
    app.setNotFoundHandler((request, reply) => {
      if (
        request.method !== "GET" ||
        request.url.startsWith("/api/") ||
        request.url.startsWith("/advertise/")
      ) {
        return reply.code(404).send({ error: "Not found" });
      }
      return reply.sendFile("index.html");
    });
  }

  return app;
}
