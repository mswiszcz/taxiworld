import {
  PARTY_ERRORS,
  clientMessageSchema,
  isPartyMessage,
  type ClientMessage,
  type HelloMessage,
  type PublicCityId,
  type ServerMessage,
} from "@taxiworld/shared";
import type { FastifyBaseLogger, FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { WebSocket } from "ws";
import type { Identity, SessionStore } from "../auth/sessions.ts";
import type { UserRepository } from "../db/users.ts";
import type { CabProfile } from "../game/cab.ts";
import type { Lobby } from "../game/lobby.ts";
import { partyError, type Party } from "../game/party.ts";
import type { PartyRegistry } from "../game/partyRegistry.ts";
import type { LoadoutSource } from "../game/progress.ts";
import type { World, WorldClient } from "../game/world.ts";
import { classifySocketOrigin, type SocketOrigins } from "./origins.ts";

export const HELLO_TIMEOUT_MS = 20_000;
export const MAX_MESSAGE_BYTES = 1024;
export const MAX_MESSAGES_PER_SECOND = 90;
export const MAX_BAD_MESSAGES = 10;
export const MAX_BUFFERED_BYTES = 256 * 1024;

export const CLOSE_CODES = {
  policy: 1008,
  internalError: 1011,
  unavailable: 1013,
  unauthorized: 4401,
  helloTimeout: 4408,
  replaced: 4409,
  partyRejected: 4404,
} as const;

export interface GameSocketDeps {
  sessions: SessionStore;
  users: UserRepository;
  lobby: Lobby;
  loadouts: LoadoutSource;
  parties: PartyRegistry;
  origins: SocketOrigins;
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

class GameConnection {
  private phase: Phase = "awaitingHello";
  private world: World | null = null;
  private party: Party | null = null;
  private readonly client: WorldClient = { send: (message) => this.send(message) };
  private userId: string | null = null;
  private badMessages = 0;
  private windowStart = Date.now();
  private windowCount = 0;
  private readonly helloTimer: NodeJS.Timeout;

  constructor(
    private readonly socket: WebSocket,
    private readonly deps: GameSocketDeps,
    private readonly connections: Map<string, GameConnection>,
    private readonly log: FastifyBaseLogger,
    private readonly portal: boolean,
  ) {
    this.helloTimer = setTimeout(
      () => this.reject("unauthorized", "hello not received in time", CLOSE_CODES.helloTimeout),
      HELLO_TIMEOUT_MS,
    );
    socket.on("message", (data, isBinary) => this.receive(data.toString(), isBinary));
    socket.on("close", () => this.dispose());
    socket.on("error", (error) => this.log.warn({ err: error }, "websocket error"));
  }

  close(code: number, reason: string): void {
    this.dispose();
    this.socket.close(code, reason);
  }

  private receive(raw: string, isBinary: boolean): void {
    if (this.phase === "closed" || this.exceedsRate()) return;
    const message = isBinary ? null : parse(raw);
    if (!message) {
      this.badMessage("Message does not match the protocol");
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
    else if (!this.world) return;
    else if (isPartyMessage(message)) this.badMessage("Not in a party");
    else this.world.handle(this.userId, message);
  }

  private async hello(message: HelloMessage): Promise<void> {
    this.phase = "authenticating";
    clearTimeout(this.helloTimer);
    const player = await this.identify(message.token);
    if (this.phase !== "authenticating") return;
    if (!player) {
      this.reject("unauthorized", "Invalid or expired session");
      return;
    }
    this.connections.get(player.id)?.close(CLOSE_CODES.replaced, "replaced by a newer connection");
    this.connections.set(player.id, this);
    this.userId = player.id;
    const loadout = await this.deps.loadouts.load(player.id, player.guest, message.car);
    if (this.phase !== "authenticating") return;
    const profile: CabProfile = {
      ...player,
      car: message.car,
      driver: message.driver,
      bot: false,
      platform: message.platform === "crazygames" && this.portal ? "crazygames" : "web",
      loadout,
    };
    if (message.party !== undefined) await this.joinParty(message.party, profile);
    else await this.joinCity(message.city, profile);
  }

  private async joinParty(code: string, profile: CabProfile): Promise<void> {
    const party = await this.deps.parties.open(code);
    if (this.phase !== "authenticating") return;
    const error = party ? party.join(profile, this.client) : "notFound";
    if (error) {
      this.send(partyError(error));
      return;
    }
    this.party = party;
    this.phase = "playing";
  }

  private async joinCity(city: PublicCityId, profile: CabProfile): Promise<void> {
    const world = await this.deps.lobby.join(city, profile, this.client);
    if (this.phase !== "authenticating") {
      world?.disconnect(profile.id);
      return;
    }
    if (!world) {
      this.send({ t: "error", code: "badMessage", message: "City is not available" });
      this.close(CLOSE_CODES.unavailable, "city unavailable");
      return;
    }
    this.world = world;
    this.phase = "playing";
  }

  private async identify(token: string): Promise<Player | null> {
    const identity = await this.deps.sessions.resolve(token);
    return identity && playerFor(identity, this.deps.users);
  }

  private fail(error: unknown): void {
    this.log.error({ err: error }, "websocket hello failed");
    this.close(CLOSE_CODES.internalError, "internal error");
  }

  private send(message: ServerMessage): void {
    if (this.socket.readyState !== this.socket.OPEN) return;
    if (message.t === "snapshot" && this.socket.bufferedAmount > MAX_BUFFERED_BYTES) return;
    this.socket.send(JSON.stringify(message));
    if (message.t === "partyError" && PARTY_ERRORS[message.code].fatal) {
      this.close(CLOSE_CODES.partyRejected, message.code);
    }
  }

  private badMessage(text: string): void {
    this.send({ t: "error", code: "badMessage", message: text });
    if (++this.badMessages > MAX_BAD_MESSAGES)
      this.close(CLOSE_CODES.policy, "too many bad messages");
  }

  private reject(
    code: "unauthorized",
    text: string,
    closeCode: number = CLOSE_CODES.unauthorized,
  ): void {
    this.send({ t: "error", code, message: text });
    this.close(closeCode, text);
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
    clearTimeout(this.helloTimer);
    this.world?.disconnect(this.userId!);
    this.world = null;
    this.party?.disconnect(this.userId!, this.client);
    this.party = null;
    if (this.userId && this.connections.get(this.userId) === this) {
      this.connections.delete(this.userId);
    }
  }
}

function parse(raw: string): ClientMessage | null {
  try {
    const parsed = clientMessageSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function registerGameSocket(app: FastifyInstance, deps: GameSocketDeps): void {
  const connections = new Map<string, GameConnection>();
  const originOf = (request: FastifyRequest) =>
    classifySocketOrigin(request.headers.origin, request.headers.host, deps.origins);
  const preValidation = async (request: FastifyRequest, reply: FastifyReply) => {
    if (originOf(request) === "refused") {
      await reply.code(403).send({ error: "Origin not allowed" });
    }
  };
  app.get("/ws", { websocket: true, preValidation }, (socket, request) => {
    new GameConnection(socket, deps, connections, request.log, originOf(request) === "portal");
  });
  app.addHook("preClose", async () => {
    for (const connection of [...connections.values()]) {
      connection.close(CLOSE_CODES.unavailable, "server shutting down");
    }
  });
}
