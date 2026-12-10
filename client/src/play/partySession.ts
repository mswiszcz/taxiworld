import {
  PARTY_ERRORS,
  PARTY_MAPS,
  type CityId,
  type ClientRequest,
  type HelloRequest,
  type PartyClientMessage,
  type PartyResultsMessage,
  type PartySettings,
  type ServerMessage,
} from "@taxiworld/shared";
import { pokiProfile } from "../app/api.ts";
import type { Loadout, Session } from "../app/storage.ts";
import type { BoardRow } from "../game/board.ts";
import { partyBoard } from "../game/partyBoard.ts";
import { PartyFlow, type PartyEffect, type PartyScreen } from "../game/partyFlow.ts";
import {
  ANOTHER_TAB_NOTICE,
  CAR_LOCKED_NOTICE,
  CLOSE_CAR_LOCKED,
  CLOSE_REPLACED,
  type GameSocketHandlers,
} from "../net/socket.ts";
import { midgameThen } from "../ui/adBreak.ts";
import {
  renderInterlude,
  renderPartyResults,
  renderWaitingForOthers,
  type CardView,
  type ResultsCardView,
  type WaitingView,
} from "../ui/partyCards.ts";
import { renderPartyRoom, type PartyRoomView } from "../ui/partyRoom.ts";
import type { PlatformId } from "../platform/index.ts";
import { PartyRounds, type RoundFactory } from "./partyRounds.ts";

export interface PartySocket {
  send: (message: ClientRequest) => void;
  close: () => void;
}

export interface PartyHost {
  show: (content: HTMLElement | "stage" | "connecting") => void;
  overlay: (content: HTMLElement | undefined) => void;
}

export interface PartyCallbacks {
  leave: () => void;
  fatal: (message: string) => void;
  unauthorized: () => void;
  carLocked: (message: string) => void;
}

export interface PartySessionOptions {
  code: string;
  link: Promise<string | null>;
  session: Session;
  loadout: Loadout;
  platform: PlatformId;
  host: PartyHost;
  connect: (handlers: GameSocketHandlers) => PartySocket;
  rounds: RoundFactory;
  prefetch: (map: CityId) => void;
  copy: (text: string) => Promise<void>;
  badge: (persona: string) => Promise<string>;
  now: () => number;
  callbacks: PartyCallbacks;
}

type Card =
  | { kind: "waiting"; key: object; view: WaitingView }
  | { kind: "interlude"; key: object; view: CardView }
  | { kind: "results"; key: object; view: ResultsCardView };

export class PartySession {
  private readonly flow: PartyFlow;
  private readonly rounds: PartyRounds;
  private readonly socket: PartySocket;
  private room: PartyRoomView | undefined;
  private card: Card | undefined;
  private shown: PartyScreen["kind"] | undefined;
  private adFor: PartyResultsMessage | undefined;
  private latestSettings: PartySettings | undefined;
  private adPending = false;
  private playAgainPending = false;
  private closed = false;
  private link: string | null = null;

  constructor(private readonly options: PartySessionOptions) {
    this.flow = new PartyFlow(options.session.user.id);
    this.rounds = new PartyRounds(options.rounds, (message) => this.socket.send(message));
    this.socket = options.connect({
      hello: () => this.hello(),
      message: (message) => this.receive(message),
      status: (status) => this.rounds.setStatus(status),
      ended: (code) => this.ended(code),
    });
    this.render();
    void options.link.then(
      (link) => {
        if (this.closed) return;
        this.link = link;
        this.render();
      },
      () => undefined,
    );
  }

  board(): BoardRow[] {
    return partyBoard(this.flow.members, this.options.session.user.id);
  }

  covered(): boolean {
    return this.card !== undefined;
  }

  settings(): PartySettings | undefined {
    return this.latestSettings;
  }

  leave(): void {
    this.dispose();
    this.options.callbacks.leave();
  }

  dispose(): void {
    if (this.closed) return;
    this.closed = true;
    this.socket.close();
    this.rounds.unmount();
    this.room?.dispose();
    this.room = undefined;
    this.setCard(undefined);
  }

  private ended(code: number): void {
    if (this.closed) return;
    this.dispose();
    if (code === CLOSE_CAR_LOCKED) {
      this.options.callbacks.carLocked(CAR_LOCKED_NOTICE);
      return;
    }
    this.options.callbacks.fatal(
      code === CLOSE_REPLACED ? ANOTHER_TAB_NOTICE : PARTY_ERRORS.notFound.message,
    );
  }

  private hello(): HelloRequest {
    const { session, code, loadout, platform } = this.options;
    return {
      t: "hello",
      token: session.token,
      party: code,
      car: loadout.car,
      persona: loadout.persona,
      body: loadout.body,
      platform,
      ...(import.meta.env.VITE_PLATFORM === "poki"
        ? { profile: pokiProfile.helloProfile("london", loadout.car, session.user.username) }
        : {}),
    };
  }

  private receive(message: ServerMessage): void {
    if (this.closed) return;
    if (message.t === "error") {
      if (message.code === "badMessage") {
        console.warn("Server rejected a message:", message.message);
        return;
      }
      this.dispose();
      if (message.code === "carLocked") this.options.callbacks.carLocked(message.message);
      else this.options.callbacks.unauthorized();
      return;
    }
    this.run(this.flow.receive(message, this.options.now()));
    if (this.closed) return;
    if (message.t === "partyState") this.latestSettings = message.settings;
    if (
      message.t === "welcome" ||
      message.t === "snapshot" ||
      message.t === "events" ||
      message.t === "ads"
    ) {
      this.rounds.deliver(message);
    }
    this.render();
  }

  private run(effects: PartyEffect[]): void {
    for (const effect of effects) {
      switch (effect.kind) {
        case "mount":
          this.rounds.mount(effect.round);
          break;
        case "unmount":
          this.rounds.unmount();
          break;
        case "prefetch":
          this.options.prefetch(effect.map);
          break;
        case "midgame":
          midgameThen(effect.moment, () => undefined);
          break;
        case "send":
          this.socket.send(effect.message);
          break;
        case "fatal":
          this.dispose();
          this.options.callbacks.fatal(effect.message);
          return;
      }
    }
  }

  private backToRoom(): void {
    if (this.closed) return;
    this.playAgainPending = false;
    this.run(this.flow.backToRoom());
    this.render();
  }

  private playAgain(): void {
    if (this.closed || this.playAgainPending) return;
    this.playAgainPending = true;
    midgameThen("partyRoom", () => {
      this.playAgainPending = false;
      if (!this.closed) this.send({ t: "playAgain" });
    });
  }

  private send(message: PartyClientMessage): void {
    this.socket.send(message);
  }

  private render(): void {
    const screen = this.flow.screen();
    if (screen.kind === "room") this.showRoom(screen);
    else this.closeRoom();
    if (screen.kind === "connecting") this.show("connecting", "connecting");
    if (screen.kind === "round" || screen.kind === "interlude" || screen.kind === "results") {
      this.show("stage", screen.kind);
    }
    this.showCard(screen);
  }

  private show(content: "stage" | "connecting", kind: PartyScreen["kind"]): void {
    if (this.shown === kind) return;
    this.shown = kind;
    this.options.host.show(content);
  }

  private showRoom(screen: Extract<PartyScreen, { kind: "room" }>): void {
    const props = {
      state: screen.state,
      selfId: this.options.session.user.id,
      link: this.link,
      notice: screen.notice,
    };
    if (this.room) {
      this.room.update(props);
      return;
    }
    this.room = renderPartyRoom(props, {
      settings: (settings) => this.send({ t: "partySettings", settings }),
      start: () => this.send({ t: "startParty" }),
      kick: (id) => this.send({ t: "kick", id }),
      copyCode: (code) => this.options.copy(code),
      copyLink: (link) => this.options.copy(link),
      leave: () => this.leave(),
      badge: this.options.badge,
    });
    this.shown = "room";
    this.options.host.show(this.room.element);
  }

  private closeRoom(): void {
    this.room?.dispose();
    this.room = undefined;
  }

  private showCard(screen: PartyScreen): void {
    const selfId = this.options.session.user.id;
    const waiting = screen.kind === "round" ? screen.waiting : undefined;
    if (waiting) {
      if (this.card?.kind !== "waiting") {
        const view = renderWaitingForOthers(waiting, selfId);
        this.setCard({ kind: "waiting", key: waiting, view });
      } else if (this.card.key !== waiting) {
        this.card.key = waiting;
        this.card.view.update(waiting);
      }
      return;
    }
    if (screen.kind === "interlude") {
      if (this.card?.kind === "interlude" && this.card.key === screen.roundEnd) return;
      const nextMap = screen.nextMap && PARTY_MAPS[screen.nextMap].name;
      this.setCard({
        kind: "interlude",
        key: screen.roundEnd,
        view: renderInterlude(screen.roundEnd, nextMap, screen.endsAt, selfId),
      });
      return;
    }
    if (screen.kind === "results") {
      const context = this.flow.resultsContext();
      if (this.card?.kind === "results" && this.card.key === screen.results) {
        this.card.view.update(context, screen.notice);
        return;
      }
      if (this.adFor !== screen.results) return this.adBreak(screen.results);
      if (this.adPending) return;
      this.setCard({
        kind: "results",
        key: screen.results,
        view: renderPartyResults(
          screen.results,
          selfId,
          context,
          {
            playAgain: () => this.playAgain(),
            backToRoom: () => this.backToRoom(),
            leave: () => this.leave(),
          },
          screen.notice,
        ),
      });
      return;
    }
    this.setCard(undefined);
  }

  private adBreak(results: PartyResultsMessage): void {
    this.adFor = results;
    this.adPending = true;
    midgameThen("partyResults", () => {
      this.adPending = false;
      if (!this.closed) this.render();
    });
  }

  private setCard(card: Card | undefined): void {
    if (this.card === card) return;
    this.card?.view.dispose();
    this.card = card;
    this.options.host.overlay(card?.view.element);
  }
}
