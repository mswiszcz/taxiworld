import { PARTY_ERRORS, type PartyLookupResponse } from "@taxiworld/shared";
import { ApiError, createGuest, createParty, fetchMe, logout, lookupParty } from "./app/api.ts";
import {
  loadLoadout,
  loadName,
  loadPartyCode,
  loadSession,
  saveName,
  savePartyCode,
  saveSession,
  type Loadout,
  type Session,
} from "./app/storage.ts";
import { parseRoute, partyPath, rejoinSession } from "./game/partyRoute.ts";
import { watchTouchMode } from "./input/touchMode.ts";
import { gameSocketUrl } from "./net/serverUrl.ts";
import { ANOTHER_TAB_NOTICE, CLOSE_REPLACED, GameSocket } from "./net/socket.ts";
import { cities } from "./play/cityCache.ts";
import { Match } from "./play/match.ts";
import { PartyStage } from "./play/partyHost.ts";
import { PartySession } from "./play/partySession.ts";
import { initPlatform } from "./platform/index.ts";
import { el } from "./ui/dom.ts";
import { renderLandingScreen } from "./ui/landingScreen.ts";
import { LoadingScreen } from "./ui/loadingScreen.ts";

const app = document.querySelector<HTMLElement>("#app")!;
let teardown: (() => void) | undefined;
let generation = 0;

function mount(element: HTMLElement, dispose?: () => void): void {
  teardown?.();
  generation += 1;
  teardown = dispose;
  app.replaceChildren(element);
}

function navigate(path: string): void {
  if (window.location.pathname !== path) history.pushState(null, "", path);
}

function accountSession(): Session | undefined {
  const session = loadSession();
  return session && !session.user.guest ? session : undefined;
}

async function guestSession(name: string): Promise<Session> {
  const saved = loadSession();
  if (saved?.user.guest && saved.user.username === name) return saved;
  const session = await createGuest(name, saved?.user.guest ? saved.token : undefined);
  saveSession(session);
  return session;
}

async function sessionFor(name: string | undefined): Promise<Session> {
  if (name !== undefined) saveName(name);
  const session = name === undefined ? accountSession() : await guestSession(name);
  if (!session) throw new ApiError(401, "Your session ended. Log in again.");
  return session;
}

function expiredNotice(session: Session, again: string): string {
  return session.user.guest
    ? `Your guest pass expired. Press ${again} to get a new one.`
    : "Your session ended. Log in again.";
}

function showLanding(notice?: string): void {
  const landing = renderLandingScreen(
    {
      account: accountSession(),
      session: loadSession(),
      name: loadName(),
      loadout: loadLoadout(),
      notice,
    },
    {
      drive: async (name, loadout) => play(await sessionFor(name), loadout),
      friends: async (name, loadout) => {
        const session = await sessionFor(name);
        const party = await createParty(session.token);
        navigate(partyPath(party.code));
        joinParty(party.code, party.ws, session, loadout);
      },
      authenticated: (session) => {
        saveSession(session);
        showLanding();
      },
      logout: () => {
        const session = loadSession();
        if (session) void logout(session.token).catch(() => undefined);
        saveSession(undefined);
        showLanding();
      },
    },
  );
  mount(landing.element, landing.dispose);
  landing.focus();
}

function goHome(notice?: string): void {
  navigate("/");
  showLanding(notice);
}

function showPartyInvite(code: string, party: PartyLookupResponse, notice?: string): void {
  const invite = renderLandingScreen(
    {
      account: accountSession(),
      session: loadSession(),
      name: loadName(),
      loadout: loadLoadout(),
      notice: notice ?? (party.locked ? PARTY_ERRORS.locked.message : undefined),
      party: { code, hostName: party.hostName },
    },
    {
      drive: async (name, loadout) => joinParty(code, party.ws, await sessionFor(name), loadout),
      authenticated: (session) => {
        saveSession(session);
        showPartyInvite(code, party);
      },
      logout: () => {
        const session = loadSession();
        if (session) void logout(session.token).catch(() => undefined);
        saveSession(undefined);
        showPartyInvite(code, party);
      },
    },
  );
  mount(invite.element, invite.dispose);
  invite.focus();
}

function showPartyError(message: string): void {
  const screen = new LoadingScreen();
  const back = el("button", { type: "button", class: "btn" }, "Back to garage");
  back.addEventListener("click", () => goHome());
  mount(screen.root, () => screen.dispose());
  screen.fail(message, back);
}

async function openParty(code: string | null, notice?: string): Promise<void> {
  if (!code) {
    showPartyError(PARTY_ERRORS.notFound.message);
    return;
  }
  if (window.location.pathname !== partyPath(code)) {
    history.replaceState(null, "", partyPath(code));
  }
  const screen = new LoadingScreen({ kicker: "Party", name: code });
  mount(screen.root, () => screen.dispose());
  screen.progress(0, `Looking for party ${code}…`);
  const opened = generation;
  let party: PartyLookupResponse;
  try {
    party = await lookupParty(code);
  } catch (error) {
    if (opened !== generation) return;
    showPartyError(
      error instanceof ApiError && error.status !== 404
        ? error.message
        : PARTY_ERRORS.notFound.message,
    );
    return;
  }
  if (opened !== generation) return;
  const session = rejoinSession({
    code,
    session: loadSession(),
    lastParty: loadPartyCode(),
    notice,
  });
  if (session) {
    joinParty(code, party.ws, session, loadLoadout());
  } else {
    showPartyInvite(code, party, notice);
  }
}

function joinParty(code: string, ws: string, session: Session, loadout: Loadout): void {
  savePartyCode(code);
  const stage = new PartyStage(code);
  const url = gameSocketUrl(ws);
  const unauthorized = () => {
    saveSession(undefined);
    void openParty(code, expiredNotice(session, "Join"));
  };
  const party: PartySession = new PartySession({
    code,
    link: new URL(partyPath(code), window.location.origin).toString(),
    session,
    loadout,
    host: stage,
    connect: (handlers) => new GameSocket(url, handlers),
    rounds: (round, connect) =>
      new Match(
        stage.stage,
        session,
        loadout,
        { exit: () => party.leave(), unauthorized },
        {
          city: round.map,
          connect,
          party: {
            startTick: round.startTick,
            board: () => party.board(),
            covered: () => party.covered(),
          },
        },
      ),
    prefetch: (map) => void cities.load(map).catch(() => undefined),
    copy: async (text) => navigator.clipboard.writeText(text),
    now: Date.now,
    callbacks: {
      leave: () => {
        savePartyCode(undefined);
        goHome();
      },
      fatal: (message) => {
        savePartyCode(undefined);
        goHome(message);
      },
      unauthorized,
    },
  });
  mount(stage.root, () => {
    party.dispose();
    stage.dispose();
  });
}

async function renewGuest(session: Session, loadout: Loadout): Promise<void> {
  try {
    play(await guestSession(session.user.username), loadout, true);
  } catch {
    showLanding("Couldn't get a new guest pass. Press Drive to try again.");
  }
}

function play(session: Session, loadout: Loadout, renewed = false): void {
  const container = document.createElement("div");
  container.className = "match";
  const match = new Match(
    container,
    session,
    loadout,
    {
      exit: () => showLanding(),
      unauthorized: () => {
        saveSession(undefined);
        if (session.user.guest && !renewed) {
          void renewGuest(session, loadout);
          return;
        }
        showLanding(expiredNotice(session, "Drive"));
      },
    },
    {
      city: "london",
      connect: (handlers) =>
        new GameSocket(gameSocketUrl(), {
          ...handlers,
          ended: (code) => {
            if (code === CLOSE_REPLACED) showLanding(ANOTHER_TAB_NOTICE);
          },
          hello: () => ({
            t: "hello",
            token: session.token,
            city: "london",
            car: loadout.car,
            driver: loadout.driver,
          }),
        }),
    },
  );
  mount(container, () => match.dispose());
  void match.start();
}

function route(): void {
  const current = parseRoute(window.location.pathname);
  if (current.kind === "party") void openParty(current.code);
  else showLanding();
}

async function boot(): Promise<void> {
  await initPlatform();
  const session = accountSession();
  if (session) {
    try {
      await fetchMe(session.token);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) saveSession(undefined);
    }
  }
  route();
}

watchTouchMode();
window.addEventListener("popstate", route);
void boot();
