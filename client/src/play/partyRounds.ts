import type { ClientMessage, ServerMessage } from "@taxiworld/shared";
import type { PartyRound } from "../game/partyFlow.ts";
import type { ConnectionStatus } from "../net/socket.ts";

export interface MatchLinkHandlers {
  message: (message: ServerMessage) => void;
  status: (status: ConnectionStatus) => void;
}

export interface MatchLink {
  send: (message: ClientMessage) => void;
  close: () => void;
}

export type MatchConnector = (handlers: MatchLinkHandlers, day: string) => MatchLink;

export interface RoundMatch {
  start: () => Promise<void>;
  dispose: () => void;
}

export type RoundFactory = (round: PartyRound, connect: MatchConnector) => RoundMatch;

const MAX_PENDING = 20_000;

type GameplayMessage = Extract<ServerMessage, { t: "welcome" | "snapshot" | "events" | "ads" }>;

export class PartyRounds {
  private match: RoundMatch | undefined;
  private handlers: MatchLinkHandlers | undefined;
  private pending: GameplayMessage[] = [];
  private status: ConnectionStatus = { kind: "connecting" };

  constructor(
    private readonly create: RoundFactory,
    private readonly send: (message: ClientMessage) => void,
  ) {}

  mount(round: PartyRound): void {
    this.unmount();
    const match = this.create(round, (handlers) => this.attach(match, handlers));
    this.match = match;
    void match.start();
  }

  unmount(): void {
    const match = this.match;
    this.match = undefined;
    this.handlers = undefined;
    this.pending = [];
    match?.dispose();
  }

  deliver(message: GameplayMessage): void {
    if (!this.match) return;
    if (this.handlers) {
      this.handlers.message(message);
      return;
    }
    if (message.t === "snapshot") {
      this.pending = this.pending.filter((pending) => pending.t !== "snapshot");
    }
    this.pending.push(message);
    if (this.pending.length > MAX_PENDING) this.pending.shift();
  }

  setStatus(status: ConnectionStatus): void {
    this.status = status;
    this.handlers?.status(status);
  }

  private attach(match: RoundMatch, handlers: MatchLinkHandlers): MatchLink {
    const live = () => this.match === match && this.handlers === handlers;
    if (this.match === match) {
      this.handlers = handlers;
      handlers.status(this.status);
      const pending = this.pending;
      this.pending = [];
      for (const message of pending) handlers.message(message);
    }
    return {
      send: (message) => {
        if (live() && message.t !== "startShift") this.send(message);
      },
      close: () => {
        if (live()) this.handlers = undefined;
      },
    };
  }
}
