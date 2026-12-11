import {
  PARTY_ERRORS,
  cabBody,
  encodeBinarySnapshot,
  encodePersona,
  isQuickChatId,
  ownsCar,
  sanitisePersona,
  type CityId,
  type HelloMessage,
  type PokiShiftUpdate,
  type PublicCityId,
  type ServerMessage,
  type StampView,
} from "@taxiworld/shared";
import type { FastifyBaseLogger, FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { WebSocket } from "ws";
import type { Identity, SessionStore } from "../auth/sessions.ts";
import { isAcceptedDay, type Today } from "../cities/days.ts";
import type { HotShiftRepository } from "../db/hotShift.ts";
import type { UserRepository } from "../db/users.ts";
import type { WalletRepository } from "../db/wallet.ts";
import type { AdPerksStore } from "../game/adPerksStore.ts";
import type { CabProfile } from "../game/cab.ts";
import type { FrameMetrics } from "../game/host/poolMetrics.ts";
import { BAD_PROTOCOL_MESSAGE, parseClientMessage } from "../game/host/rawMessages.ts";
import type { HostClient, LostReason, WorldHandle } from "../game/host/types.ts";
import type { Lobby } from "../game/lobby.ts";
import { partyError, type Party } from "../game/party.ts";
import type { PartyRegistry } from "../game/partyRegistry.ts";
import { applyPokiShiftUpdate, sanitizePokiProfile } from "../game/pokiProfile.ts";
import type { LoadoutSource, PassportSource } from "../game/progress.ts";
import { classifySocketOrigin, type SocketOrigins } from "./origins.ts";

export const HELLO_TIMEOUT_MS = 20_000;
export const HEARTBEAT_INTERVAL_MS = 30_000;
export const MAX_MESSAGES_PER_SECOND = 90;
export const MAX_BAD_MESSAGES = 10;
export const MAX_BUFFERED_BYTES = 256 * 1024;
export const STALE_FRAME_MS = 100;

export const CLOSE_CODES = {
  policy: 1008,
  internalError: 1011,
  unavailable: 1013,
  unauthorized: 4401,
  helloTimeout: 4408,
  replaced: 4409,
  partyRejected: 4404,
  carLocked: 4403,
} as const;

export interface GameSocketDeps {
  sessions: SessionStore | null;
  users: UserRepository;
  lobby: Lobby;
  loadouts: LoadoutSource;
  passport: PassportSource;
  parties: PartyRegistry;
  origins: SocketOrigins;
  today: Today;
  wallet?: WalletRepository;
  adPerks?: AdPerksStore;
  hotShift?: HotShiftRepository;
  frames?: FrameMetrics;
  leanMode?: boolean;
  maxCcu?: number;
}

export interface SocketStats {
  connected: number;
  activePlayers: number;
  maxCcu: number;
  slowConsumerCloses: number;
  overloadRejects: number;
}

interface SocketCounters {
  slowConsumerCloses: number;
  overloadRejects: number;
}

export interface Player {
  id: string;
  name: string;
  guest: boolean;
}

export async function playerFor(identity: Identity, users: UserRepository): Promise<Player | null> {
  if (identity.guest) return { id: identity.id, name: identity.name, guest: true };
  const user = await users.findById(identity.id);
  return user && { id: user.id, name: user.username, guest: false };
}

type Phase = "awaitingHello" | "authenticating" | "playing" | "closed";

const LOST: Record<LostReason, { message: string; code: number; reason: string }> = {
  unavailable: {
    message: "City is not available",
    code: CLOSE_CODES.unavailable,
    reason: "city unavailable",
  },
  crashed: { message: "World stopped", code: CLOSE_CODES.internalError, reason: "world stopped" },
};

class GameConnection implements HostClient {
  private phase: Phase = "awaitingHello";
  private world: WorldHandle | null = null;
  private party: Party | null = null;
  private publicJoin: { city: PublicCityId; day: string; profile: CabProfile } | null = null;
  private hotShiftJoin: { city: CityId; day: string; profile: CabProfile } | null = null;
  private requeueing = false;
  private userId: string | null = null;
  private badMessages = 0;
  private windowStart = Date.now();
  private windowCount = 0;
  private alive = true;
  private binarySnapshots = false;
  private readonly helloTimer: NodeJS.Timeout;

  constructor(
    private readonly socket: WebSocket,
    private readonly deps: GameSocketDeps,
    private readonly connections: Map<string, GameConnection>,
    private readonly allSockets: Set<GameConnection>,
    private readonly counters: SocketCounters,
    private readonly log: FastifyBaseLogger,
    private readonly portal: boolean,
  ) {
    allSockets.add(this);
    this.helloTimer = setTimeout(
      () => this.reject("unauthorized", "hello not received in time", CLOSE_CODES.helloTimeout),
      HELLO_TIMEOUT_MS,
    );
    socket.on("message", (data, isBinary) => this.receive(data.toString(), isBinary));
    socket.on("pong", () => {
      this.alive = true;
    });
    socket.on("close", () => this.dispose());
    socket.on("error", (error) => this.log.warn({ err: error }, "websocket error"));
  }

  heartbeatTick(): void {
    if (!this.open) return;
    if (!this.alive) {
      this.socket.terminate();
      this.dispose();
      return;
    }
    this.alive = false;
    this.socket.ping();
  }

  private get open(): boolean {
    return this.socket.readyState === this.socket.OPEN;
  }

  close(code: number, reason: string): void {
    this.dispose();
    this.socket.close(code, reason);
  }

  private receive(raw: string, isBinary: boolean): void {
    if (this.phase === "closed" || this.exceedsRate()) return;
    if (!isBinary && this.phase === "playing" && this.world && this.userId) {
      if ((this.publicJoin || this.hotShiftJoin) && raw.includes("startShift")) {
        const parsed = parseClientMessage(raw);
        if (parsed?.t === "startShift") {
          const cab = this.world.find(this.userId);
          if (
            cab &&
            !cab.onShift &&
            !this.publicJoin?.profile.testDrive &&
            !this.hotShiftJoin?.profile.testDrive
          ) {
            if (this.hotShiftJoin) void this.requeueHotShift(parsed.profile);
            else void this.requeuePublicWave(parsed.profile);
            return;
          }
        }
      }
      this.world.handleRaw(this.userId, raw);
      return;
    }
    const message = isBinary ? null : parseClientMessage(raw);
    if (!message) {
      this.badMessage(BAD_PROTOCOL_MESSAGE);
      return;
    }
    if (this.phase === "awaitingHello") {
      if (message.t !== "hello") this.reject("unauthorized", "hello required first");
      else this.hello(message).catch((error: unknown) => this.fail(error));
      return;
    }
    if (this.phase !== "playing" || !this.userId) return;
    if (message.t === "hello") this.badMessage("Already joined");
    else if (this.party) this.party.handle(this.userId, message);
  }

  private async hello(message: HelloMessage): Promise<void> {
    this.phase = "authenticating";
    clearTimeout(this.helloTimer);
    this.binarySnapshots = Boolean(message.binary);
    if (this.deps.leanMode && message.profile) {
      const leanProfile = sanitizePokiProfile(
        message.profile,
        message.car,
        message.persona,
        message.body,
      );
      if (!leanProfile) {
        this.reject("unauthorized", "Pick a different name.");
        return;
      }
      if (!this.registerConnection(leanProfile.id)) return;
      const profile: CabProfile = {
        ...leanProfile,
        platform: this.portal ? (message.platform ?? "web") : "web",
        ...(this.binarySnapshots && { binary: true }),
      };
      if (message.party !== undefined) await this.joinParty(message.party, profile);
      else if (message.hotShift) await this.joinHotShift(message.city, message.day, profile);
      else await this.joinCity(message.city, message.day, profile);
      return;
    }
    const player = await this.identify(message.token);
    if (this.phase !== "authenticating") return;
    if (!player) {
      this.reject("unauthorized", "Invalid or expired session");
      return;
    }
    if (this.atCapacity(player.id)) {
      this.counters.overloadRejects++;
      this.lost("unavailable");
      return;
    }
    const isParty = message.party !== undefined;
    const isHotShift = message.hotShift === true;
    const isPublic = !isParty && !isHotShift;
    const [{ loadout, owned, rep }, passport, hasFirstShift, coinBoostShifts, hotShiftMedals] =
      await Promise.all([
        this.deps.loadouts.load(player.id, message.car),
        !isParty ? this.loadPassport(player.id, message.city) : null,
        isPublic && this.deps.wallet ? this.deps.wallet.hasFirstShiftBonus(player.id) : true,
        isPublic && this.deps.adPerks ? this.deps.adPerks.getCoinBoost(player.id) : 0,
        isHotShift && this.deps.hotShift ? this.deps.hotShift.medals(player.id, message.day) : null,
      ]);
    if (this.phase !== "authenticating") return;
    let testDrive = false;
    if (!ownsCar(owned, message.car)) {
      if (isPublic && (await this.deps.adPerks?.consumeTestDrive(player.id, message.car))) {
        testDrive = true;
      } else {
        this.reject("carLocked", "You don't own that cab", CLOSE_CODES.carLocked, "car locked");
        return;
      }
    }
    if (!this.registerConnection(player.id)) return;
    const profile: CabProfile = {
      ...player,
      car: message.car,
      persona: encodePersona(sanitisePersona(message.persona, owned)),
      body: cabBody(message.car, message.body),
      bot: false,
      platform: this.portal ? (message.platform ?? "web") : "web",
      loadout,
      passport,
      ownedEmotes: [...owned].filter(isQuickChatId),
      ...(rep !== undefined && { rep }),
      ...(testDrive && { testDrive: true }),
      ...(isPublic && !hasFirstShift && { firstShiftEligible: true }),
      ...(coinBoostShifts > 0 && { coinBoostShifts }),
      ...(hotShiftMedals && hotShiftMedals.length > 0 && { hotShiftMedals }),
      ...(this.binarySnapshots && { binary: true }),
    };
    if (message.party !== undefined) await this.joinParty(message.party, profile);
    else if (message.hotShift) await this.joinHotShift(message.city, message.day, profile);
    else await this.joinCity(message.city, message.day, profile);
  }

  private atCapacity(id: string): boolean {
    const limit = this.deps.maxCcu ?? 0;
    return limit > 0 && !this.connections.has(id) && this.connections.size >= limit;
  }

  private registerConnection(id: string): boolean {
    if (this.atCapacity(id)) {
      this.counters.overloadRejects++;
      this.lost("unavailable");
      return false;
    }
    this.connections.get(id)?.close(CLOSE_CODES.replaced, "replaced by a newer connection");
    this.connections.set(id, this);
    this.userId = id;
    return true;
  }

  private async loadPassport(ownerId: string, city: CityId): Promise<StampView[]> {
    try {
      return await this.deps.passport.load(ownerId, city);
    } catch (error) {
      this.log.error({ err: error, ownerId, city }, "passport not loaded");
      return [];
    }
  }

  private async joinParty(code: string, profile: CabProfile): Promise<void> {
    const party = await this.deps.parties.open(code);
    if (this.phase !== "authenticating") return;
    const error = party ? party.join(profile, this) : "notFound";
    if (error) {
      this.send(partyError(error));
      return;
    }
    this.party = party;
    this.phase = "playing";
  }

  private async joinCity(city: PublicCityId, day: string, profile: CabProfile): Promise<void> {
    if (!isAcceptedDay(day, this.deps.today())) {
      this.lost("unavailable");
      return;
    }
    const startItem =
      profile.startItem ?? (await this.deps.adPerks?.consumeStartItem(profile.id)) ?? null;
    if (this.phase !== "authenticating") {
      if (startItem) void this.deps.adPerks?.grantStartItem(profile.id, startItem);
      return;
    }
    const baseProfile: CabProfile = { ...profile, startItem: undefined };
    const joinProfile: CabProfile = startItem ? { ...baseProfile, startItem } : baseProfile;
    const world = await this.deps.lobby.join(city, day, joinProfile, this);
    if (this.phase !== "authenticating") {
      world?.disconnect(profile.id);
      if (startItem && !world) void this.deps.adPerks?.grantStartItem(profile.id, startItem);
      return;
    }
    if (!world) {
      if (startItem) void this.deps.adPerks?.grantStartItem(profile.id, startItem);
      this.lost("unavailable");
      return;
    }
    this.publicJoin = { city, day, profile: baseProfile };
    this.world = world;
    this.phase = "playing";
  }

  private async joinHotShift(city: CityId, day: string, profile: CabProfile): Promise<void> {
    if (!isAcceptedDay(day, this.deps.today())) {
      this.lost("unavailable");
      return;
    }
    const baseProfile: CabProfile = { ...profile, startItem: undefined, firstShiftEligible: false };
    const world = await this.deps.lobby.joinHotShift(city, day, baseProfile, this);
    if (this.phase !== "authenticating") {
      world?.disconnect(profile.id);
      return;
    }
    if (!world) {
      this.lost("unavailable");
      return;
    }
    this.hotShiftJoin = { city, day, profile: baseProfile };
    this.world = world;
    this.phase = "playing";
  }

  private async requeueHotShift(pokiUpdate?: PokiShiftUpdate): Promise<void> {
    const joined = this.hotShiftJoin;
    const oldWorld = this.world;
    const userId = this.userId;
    if (!joined || !oldWorld || !userId || this.requeueing || this.phase !== "playing") return;
    this.requeueing = true;
    try {
      let nextProfile: CabProfile;
      if (this.deps.leanMode) {
        nextProfile = pokiUpdate
          ? {
              ...applyPokiShiftUpdate(joined.profile, pokiUpdate),
              firstShiftEligible: false,
              startItem: undefined,
            }
          : { ...joined.profile, firstShiftEligible: false, startItem: undefined };
      } else {
        const [{ owned, rep }, passport, medals] = await Promise.all([
          this.deps.loadouts.load(userId, joined.profile.car),
          this.loadPassport(userId, joined.city),
          this.deps.hotShift ? this.deps.hotShift.medals(userId, joined.day) : [],
        ]);
        if (this.phase !== "playing") return;
        nextProfile = {
          ...joined.profile,
          ownedEmotes: [...owned].filter(isQuickChatId),
          firstShiftEligible: false,
          startItem: undefined,
          hotShiftMedals: medals,
          ...(rep !== undefined && { rep }),
          ...(passport !== null && { passport }),
        };
      }
      this.hotShiftJoin = { ...joined, profile: nextProfile };
      oldWorld.disconnect(userId);
      const nextWorld = await this.deps.lobby.joinHotShift(
        joined.city,
        joined.day,
        nextProfile,
        this,
      );
      if (this.phase !== "playing") {
        nextWorld?.disconnect(userId);
        return;
      }
      if (!nextWorld) {
        this.lost("unavailable");
        return;
      }
      this.world = nextWorld;
    } catch (error) {
      this.log.error({ err: error, userId }, "hot shift requeue failed");
    } finally {
      this.requeueing = false;
    }
  }

  private async requeuePublicWave(pokiUpdate?: PokiShiftUpdate): Promise<void> {
    const joined = this.publicJoin;
    const oldWorld = this.world;
    const userId = this.userId;
    if (!joined || !oldWorld || !userId || this.requeueing || this.phase !== "playing") return;
    this.requeueing = true;
    let startItem: Awaited<ReturnType<AdPerksStore["consumeStartItem"]>> = null;
    let handedToNextWorld = false;
    try {
      let baseProfile: CabProfile;
      let nextProfile: CabProfile;
      if (this.deps.leanMode) {
        nextProfile = pokiUpdate
          ? applyPokiShiftUpdate(joined.profile, pokiUpdate)
          : { ...joined.profile, firstShiftEligible: false, startItem: undefined };
        baseProfile = { ...nextProfile, startItem: undefined };
      } else {
        const [{ owned, rep }, passport, coinBoostShifts, consumedItem] = await Promise.all([
          this.deps.loadouts.load(userId, joined.profile.car),
          this.loadPassport(userId, joined.city),
          this.deps.adPerks ? this.deps.adPerks.getCoinBoost(userId) : 0,
          this.deps.adPerks ? this.deps.adPerks.consumeStartItem(userId) : null,
        ]);
        startItem = consumedItem;
        if (this.phase !== "playing") return;
        baseProfile = {
          ...joined.profile,
          ownedEmotes: [...owned].filter(isQuickChatId),
          firstShiftEligible: false,
          coinBoostShifts,
          startItem: undefined,
          ...(rep !== undefined && { rep }),
          ...(passport !== null && { passport }),
        };
        nextProfile = startItem ? { ...baseProfile, startItem } : baseProfile;
      }
      this.publicJoin = { ...joined, profile: baseProfile };
      oldWorld.disconnect(userId);
      const nextWorld = await this.deps.lobby.join(
        joined.city,
        joined.day,
        nextProfile,
        this,
        oldWorld.id,
      );
      handedToNextWorld = nextWorld !== null;
      if (this.phase !== "playing") {
        nextWorld?.disconnect(userId);
        return;
      }
      if (!nextWorld) {
        this.lost("unavailable");
        return;
      }
      this.world = nextWorld;
    } catch (error) {
      this.log.error({ err: error, userId }, "public wave requeue failed");
    } finally {
      if (startItem && !handedToNextWorld) {
        void this.deps.adPerks?.grantStartItem(userId, startItem);
      }
      this.requeueing = false;
    }
  }

  private async identify(token: string): Promise<Player | null> {
    if (!this.deps.sessions) return null;
    const identity = await this.deps.sessions.resolve(token);
    return identity && playerFor(identity, this.deps.users);
  }

  private fail(error: unknown): void {
    this.log.error({ err: error }, "websocket hello failed");
    this.close(CLOSE_CODES.internalError, "internal error");
  }

  send(message: ServerMessage): void {
    if (!this.open) return;
    if (this.binarySnapshots && message.t === "snapshot") {
      this.sendEncoded(encodeBinarySnapshot(message), true);
    } else {
      this.sendEncoded(JSON.stringify(message), message.t === "snapshot");
    }
    if (message.t === "partyError" && PARTY_ERRORS[message.code].fatal) {
      this.close(CLOSE_CODES.partyRejected, message.code);
    }
  }

  sendEncoded(data: string | Uint8Array, droppable: boolean, sentAt?: number): void {
    if (!this.open) return;
    if (this.socket.bufferedAmount > MAX_BUFFERED_BYTES) {
      if (droppable) return;
      if (this.socket.bufferedAmount > MAX_BUFFERED_BYTES * 4) {
        this.counters.slowConsumerCloses++;
        this.close(CLOSE_CODES.policy, "slow consumer");
        return;
      }
    }
    if (droppable && sentAt !== undefined && Date.now() - sentAt > STALE_FRAME_MS) {
      this.deps.frames?.staleFrame();
      return;
    }
    this.socket.send(data);
  }

  lost(reason: LostReason): void {
    const { message, code, reason: closeReason } = LOST[reason];
    this.send({ t: "error", code: "badMessage", message });
    this.close(code, closeReason);
  }

  badMessage(text: string): void {
    this.send({ t: "error", code: "badMessage", message: text });
    if (++this.badMessages > MAX_BAD_MESSAGES)
      this.close(CLOSE_CODES.policy, "too many bad messages");
  }

  private reject(
    code: "unauthorized" | "carLocked",
    text: string,
    closeCode: number = CLOSE_CODES.unauthorized,
    closeReason = text,
  ): void {
    this.send({ t: "error", code, message: text });
    this.close(closeCode, closeReason);
  }

  private exceedsRate(): boolean {
    const now = Date.now();
    if (now - this.windowStart >= 1000) {
      this.windowStart = now;
      this.windowCount = 0;
    }
    if (++this.windowCount <= MAX_MESSAGES_PER_SECOND) return false;
    this.close(CLOSE_CODES.policy, "message rate exceeded");
    return true;
  }

  private dispose(): void {
    if (this.phase === "closed") return;
    this.phase = "closed";
    this.allSockets.delete(this);
    clearTimeout(this.helloTimer);
    this.world?.disconnect(this.userId!);
    this.world = null;
    this.party?.disconnect(this.userId!, this);
    this.party = null;
    if (this.userId && this.connections.get(this.userId) === this) {
      this.connections.delete(this.userId);
    }
  }
}

export function registerGameSocket(
  app: FastifyInstance,
  deps: GameSocketDeps,
): { stats: () => SocketStats } {
  const connections = new Map<string, GameConnection>();
  const allSockets = new Set<GameConnection>();
  const counters: SocketCounters = { slowConsumerCloses: 0, overloadRejects: 0 };
  const heartbeat = setInterval(() => {
    for (const connection of [...allSockets]) connection.heartbeatTick();
  }, HEARTBEAT_INTERVAL_MS);
  heartbeat.unref();

  const originOf = (request: FastifyRequest) =>
    classifySocketOrigin(request.headers.origin, request.headers.host, deps.origins);
  const preValidation = async (request: FastifyRequest, reply: FastifyReply) => {
    if (originOf(request) === "refused") {
      await reply.code(403).send({ error: "Origin not allowed" });
    }
  };
  app.get("/ws", { websocket: true, preValidation }, (socket, request) => {
    new GameConnection(
      socket,
      deps,
      connections,
      allSockets,
      counters,
      request.log,
      originOf(request) === "portal",
    );
  });
  app.addHook("preClose", async () => {
    clearInterval(heartbeat);
    for (const connection of [...connections.values()]) {
      connection.close(CLOSE_CODES.unavailable, "server shutting down");
    }
  });
  return {
    stats: () => ({
      connected: allSockets.size,
      activePlayers: connections.size,
      maxCcu: deps.maxCcu ?? 0,
      slowConsumerCloses: counters.slowConsumerCloses,
      overloadRejects: counters.overloadRejects,
    }),
  };
}
