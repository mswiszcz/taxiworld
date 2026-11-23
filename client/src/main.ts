import { ApiError, createGuest, fetchMe, logout } from "./app/api.ts";
import {
  loadLoadout,
  loadName,
  loadSession,
  saveName,
  saveSession,
  type Loadout,
  type Session,
} from "./app/storage.ts";
import { watchTouchMode } from "./input/touchMode.ts";
import { Match } from "./play/match.ts";
import { renderLandingScreen } from "./ui/landingScreen.ts";

const app = document.querySelector<HTMLElement>("#app")!;
let teardown: (() => void) | undefined;

function mount(element: HTMLElement, dispose?: () => void): void {
  teardown?.();
  teardown = dispose;
  app.replaceChildren(element);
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
      drive: async (name, loadout) => {
        if (name !== undefined) saveName(name);
        const session = name === undefined ? accountSession() : await guestSession(name);
        if (!session) throw new ApiError(401, "Your session ended. Log in again.");
        play(session, loadout);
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

async function renewGuest(session: Session, loadout: Loadout): Promise<void> {
  try {
    play(await guestSession(session.user.username), loadout, true);
  } catch {
    showLanding("Couldn't get a new guest pass. Press Drive to try again.");
  }
}

function play(session: Session, loadout: Loadout, renewed = false): void {
  teardown?.();
  const container = document.createElement("div");
  container.className = "match";
  const match = new Match(container, session, loadout, {
    exit: () => showLanding(),
    unauthorized: () => {
      saveSession(undefined);
      if (session.user.guest && !renewed) {
        void renewGuest(session, loadout);
        return;
      }
      showLanding(
        session.user.guest
          ? "Your guest pass expired. Press Drive to get a new one."
          : "Your session ended. Log in again.",
      );
    },
  });
  teardown = () => match.dispose();
  app.replaceChildren(container);
  void match.start();
}

async function boot(): Promise<void> {
  const session = accountSession();
  if (session) {
    try {
      await fetchMe(session.token);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) saveSession(undefined);
    }
  }
  showLanding();
}

watchTouchMode();
void boot();
