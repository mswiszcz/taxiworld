import {
  CAR_IDS,
  CARS,
  LESSONS,
  LESSON_IDS,
  PARTY_ERRORS,
  cabBuild,
  parsePartyCode,
  tunedSpec,
  type CarId,
  type LessonId,
  type LessonStars,
  type PartyLookupResponse,
  type ShopState,
} from "@taxiworld/shared";
import {
  ApiError,
  crazyGamesSignIn,
  createGuest,
  createParty,
  fetchMe,
  fetchSchool,
  fetchShop,
  logout,
  lookupParty,
  postLessonResult,
} from "./app/api.ts";
import {
  bootDestination,
  pendingGate,
  portalGuestName,
  portalSession,
  roomJoinable,
} from "./app/portalFlow.ts";
import {
  loadLoadout,
  loadName,
  loadPartyCode,
  loadSession,
  saveLoadout,
  saveName,
  savePartyCode,
  saveSession,
  type Loadout,
  type Session,
} from "./app/storage.ts";
import { cabLook } from "./game/cabLook.ts";
import { shopBuild } from "./game/garage.ts";
import { parsedPersona } from "./game/parsedPersona.ts";
import { PersonaSession } from "./game/personaSync.ts";
import { parseRoute, partyPath, rejoinSession, type Route } from "./game/partyRoute.ts";
import { setTouchMode, watchTouchMode } from "./input/touchMode.ts";
import { gameSocketUrl } from "./net/serverUrl.ts";
import {
  ANOTHER_TAB_NOTICE,
  CAR_LOCKED_NOTICE,
  CLOSE_CAR_LOCKED,
  CLOSE_REPLACED,
  GameSocket,
} from "./net/socket.ts";
import { prefetchLevel } from "./play/preloader.ts";
import { LessonSaver } from "./play/lessonSaver.ts";
import { Match } from "./play/match.ts";
import { PartyStage } from "./play/partyHost.ts";
import { PartySession } from "./play/partySession.ts";
import { SchoolRun } from "./play/schoolRun.ts";
import { initPlatform, platform } from "./platform/index.ts";
import { personaBadge } from "./render/persona/badge.ts";
import { createPersonaKit } from "./render/persona/kit.ts";
import { deviceTraits, selectQuality } from "./render/quality.ts";
import { el } from "./ui/dom.ts";
import { renderLandingScreen } from "./ui/landingScreen.ts";
import { LoadingScreen } from "./ui/loadingScreen.ts";
import { renderSchoolScreen, type SchoolScreen } from "./ui/schoolScreen.ts";

const app = document.querySelector<HTMLElement>("#app")!;
const pathRouting =
  import.meta.env.VITE_PLATFORM !== "crazygames" && import.meta.env.VITE_PLATFORM !== "poki";
let teardown: (() => void) | undefined;
let generation = 0;
let refreshLanding: (() => void) | undefined;
let signInPending = false;
const signIn = pendingGate();
let activeParty: string | undefined;
const personaSession = new PersonaSession();
const kit = createPersonaKit(selectQuality(deviceTraits()).propAtlas);
const PARTY_BADGE_PIXELS = 80;

function mount(element: HTMLElement, dispose?: () => void): void {
  teardown?.();
  generation += 1;
  teardown = dispose;
  refreshLanding = undefined;
  app.replaceChildren(element);
}

function navigate(path: string): void {
  if (pathRouting && window.location.pathname !== path) history.pushState(null, "", path);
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

async function sessionFor(requested: string | undefined): Promise<Session> {
  await signIn.settled();
  const name = platform.allowsOwnAccounts || !accountSession() ? requested : undefined;
  if (name !== undefined) saveName(name);
  const session = name === undefined ? accountSession() : await guestSession(name);
  if (!session) throw new ApiError(401, "Your session ended. Log in again.");
  return session;
}

function forgetSession(session: Session): void {
  if (loadSession()?.token === session.token) saveSession(undefined);
  if (!platform.allowsOwnAccounts && !session.user.guest) signInPending = true;
}

function cabName(): string {
  return platform.allowsOwnAccounts ? loadName() : portalGuestName(loadSession(), loadName());
}

function portalPlaySession(): Promise<Session> {
  return sessionFor(accountSession() ? undefined : cabName());
}

async function platformSignIn(): Promise<void> {
  saveSession(
    await portalSession({
      token: () => platform.accountToken(),
      exchange: crazyGamesSignIn,
      stored: loadSession(),
    }),
  );
}

async function refreshSignIn(): Promise<void> {
  signInPending = false;
  await signIn.run(platformSignIn);
  refreshLanding?.();
}

function landingShown(refresh: () => void): void {
  refreshLanding = refresh;
  platform.loadingStop();
  if (signInPending) void refreshSignIn();
}

function loginAction(): (() => void) | undefined {
  if (!platform.accountsAvailable || accountSession()) return undefined;
  return () => void platform.promptLogin();
}

function expiredNotice(session: Session, again: string): string {
  return session.user.guest
    ? `Your guest pass expired. Press ${again} to get a new one.`
    : "Your session ended. Log in again.";
}

function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

function sessionExpired(
  session: Session,
  renewed: boolean,
  again: string,
  resume: (fresh: Session) => void,
): void {
  forgetSession(session);
  if (session.user.guest && !renewed && !accountSession()) {
    void renewGuest(session, again, resume);
    return;
  }
  showLanding(expiredNotice(session, again));
}

function resetCar(): void {
  saveLoadout({ ...loadLoadout(), car: CAR_IDS[0] });
}

function showLanding(notice?: string): void {
  const landing = renderLandingScreen(
    {
      account: accountSession(),
      session: loadSession(),
      name: cabName(),
      loadout: loadLoadout(),
      notice,
      kit,
      personaSession,
    },
    {
      drive: async (name, loadout, shop) => play(await sessionFor(name), loadout, shop),
      school: async (name, loadout) => openSchool(await sessionFor(name), loadout),
      friends: async (name, loadout) => {
        const session = await sessionFor(name);
        const party = await createParty(session.token);
        navigate(partyPath(party.code));
        joinParty(party.code, party.ws, session, loadout);
      },
      onTestDrive: (car, shop) => {
        const session = loadSession();
        if (session) play(session, loadLoadout(), shop, false, car);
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
      login: loginAction(),
    },
  );
  mount(landing.element, landing.dispose);
  landing.focus();
  landingShown(() => showLanding());
  schedulePrefetch();
}

function schedulePrefetch(): void {
  const run = () => prefetchLevel("london", kit);
  if (typeof requestIdleCallback === "function") requestIdleCallback(run, { timeout: 200 });
  else setTimeout(run, 50);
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
      name: cabName(),
      loadout: loadLoadout(),
      notice: notice ?? (party.locked ? PARTY_ERRORS.locked.message : undefined),
      party: { code, hostName: party.hostName },
      kit,
      personaSession,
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
      login: loginAction(),
    },
  );
  mount(invite.element, invite.dispose);
  invite.focus();
  landingShown(() => showPartyInvite(code, party));
}

function showPartyError(message: string): void {
  const screen = new LoadingScreen();
  const back = el("button", { type: "button", class: "btn" }, "Back to garage");
  back.addEventListener("click", () => goHome());
  mount(screen.root, () => screen.dispose());
  screen.fail(message, back);
  platform.loadingStop();
}

async function openParty(code: string | null, notice?: string): Promise<void> {
  if (!code) {
    showPartyError(PARTY_ERRORS.notFound.message);
    return;
  }
  if (pathRouting && window.location.pathname !== partyPath(code)) {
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
  const session =
    rejoinSession({ code, session: loadSession(), lastParty: loadPartyCode(), notice }) ??
    (notice === undefined ? await portalJoinSession() : undefined);
  if (opened !== generation) return;
  if (session) {
    joinParty(code, party.ws, session, loadLoadout());
  } else {
    showPartyInvite(code, party, notice);
  }
}

async function portalJoinSession(): Promise<Session | undefined> {
  if (platform.allowsOwnAccounts) return undefined;
  try {
    return await portalPlaySession();
  } catch {
    return undefined;
  }
}

async function startInstantParty(): Promise<void> {
  const screen = new LoadingScreen({ kicker: "Party", name: "New party" });
  mount(screen.root, () => screen.dispose());
  screen.progress(0, "Starting a party…");
  const opened = generation;
  try {
    const session = await portalPlaySession();
    const party = await createParty(session.token);
    if (opened !== generation) return;
    joinParty(party.code, party.ws, session, loadLoadout());
  } catch (error) {
    if (opened !== generation) return;
    showLanding(error instanceof ApiError ? error.message : undefined);
  }
}

function joinParty(code: string, ws: string, session: Session, loadout: Loadout): void {
  savePartyCode(code);
  const stage = new PartyStage(code);
  const url = gameSocketUrl(ws);
  let joinable: boolean | undefined;
  const unauthorized = () => {
    forgetSession(session);
    void openParty(code, expiredNotice(session, "Join"));
  };
  const carLocked = (message: string) => {
    savePartyCode(undefined);
    resetCar();
    goHome(message);
  };
  const party: PartySession = new PartySession({
    code,
    link: platform.inviteLink(code),
    session,
    loadout,
    platform: platform.id,
    host: stage,
    connect: (handlers) => new GameSocket(url, handlers),
    rounds: (round, connect) =>
      new Match(
        stage.stage,
        session,
        loadout,
        kit,
        { exit: () => party.leave(), unauthorized, carLocked },
        {
          city: round.map,
          day: round.day,
          connect,
          party: {
            startTick: round.startTick,
            board: () => party.board(),
            covered: () => party.covered(),
            settings: () => party.settings(),
          },
        },
      ),
    prefetch: (map) => prefetchLevel(map, kit),
    copy: async (text) => navigator.clipboard.writeText(text),
    badge: (persona) => personaBadge(parsedPersona(persona), PARTY_BADGE_PIXELS, kit),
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
      carLocked,
      stateChanged: (state) => {
        const next = roomJoinable(state);
        if (next === joinable) return;
        joinable = next;
        platform.updateRoom({ code, joinable });
      },
    },
  });
  mount(stage.root, () => {
    party.dispose();
    stage.dispose();
    activeParty = undefined;
    platform.leftRoom();
  });
  activeParty = code;
}

async function renewGuest(
  session: Session,
  again: string,
  resume: (fresh: Session) => void,
): Promise<void> {
  try {
    resume(await guestSession(session.user.username));
  } catch {
    showLanding(`Couldn't get a new guest pass. Press ${again} to try again.`);
  }
}

function play(
  session: Session,
  loadout: Loadout,
  shop: ShopState | null,
  renewed = false,
  testDriveCar?: CarId,
): void {
  const driveLoadout = testDriveCar ? { ...loadout, car: testDriveCar } : loadout;
  const container = document.createElement("div");
  container.className = "match";
  const carLocked = (message: string) => {
    resetCar();
    showLanding(message);
  };
  const match = new Match(
    container,
    session,
    driveLoadout,
    kit,
    {
      exit: () => showLanding(),
      unauthorized: () =>
        sessionExpired(session, renewed, "Drive", (fresh) =>
          play(fresh, loadout, shop, true, testDriveCar),
        ),
      carLocked,
      testDrive: (car) => play(session, loadout, shop, false, car),
      nextOwnedShift: () => play(session, loadout, shop, false),
    },
    {
      city: "london",
      shop,
      testDrive: Boolean(testDriveCar),
      connect: (handlers, day) =>
        new GameSocket(gameSocketUrl(), {
          ...handlers,
          ended: (code) => {
            if (code === CLOSE_REPLACED) showLanding(ANOTHER_TAB_NOTICE);
            if (code === CLOSE_CAR_LOCKED) carLocked(CAR_LOCKED_NOTICE);
          },
          hello: () => ({
            t: "hello",
            token: session.token,
            city: "london",
            day,
            car: driveLoadout.car,
            persona: driveLoadout.persona,
            body: driveLoadout.body,
            platform: platform.id,
          }),
        }),
    },
  );
  mount(container, () => match.dispose());
  void match.start();
}

const NO_STARS = Object.fromEntries(LESSON_IDS.map((id) => [id, 0])) as LessonStars;

function openSchool(session: Session, loadout: Loadout, renewed = false): void {
  const expired = () =>
    sessionExpired(session, renewed, "Driving School", (fresh) => openSchool(fresh, loadout, true));
  let stars: LessonStars | null = null;
  let screen: SchoolScreen | undefined;
  let screenGeneration = -1;
  let schoolGeneration = -1;
  const showing = () => (screenGeneration === generation ? screen : undefined);
  const saver = new LessonSaver({
    post: (lesson, score) => postLessonResult(session.token, lesson, score),
    saved: (response) => {
      stars = response.stars;
      showing()?.setStars(stars);
    },
    sessionExpired: (error) => {
      if (!isUnauthorized(error)) return false;
      if (schoolGeneration === generation) expired();
      else forgetSession(session);
      return true;
    },
  });

  const shop: Promise<ShopState | undefined> = fetchShop(session.token).catch(() => undefined);

  const runLesson = (id: LessonId) => {
    if (!showing()) return;
    const container = el("div", { class: "match" });
    const run = new SchoolRun(
      container,
      {
        lesson: LESSONS[id],
        loadout,
        kit,
        cab: shop.then((state) => ({
          spec: tunedSpec(CARS[loadout.car], state?.tuning[loadout.car] ?? {}),
          look: cabLook(
            state
              ? shopBuild(state, loadout.car, loadout.body)
              : cabBuild(loadout.car, loadout.body, {}, undefined),
          ),
        })),
        saver,
      },
      { back: showScreen },
    );
    mount(container, () => run.dispose());
    schoolGeneration = generation;
    void run.start();
  };

  function showScreen(): void {
    screen = renderSchoolScreen(stars, { drive: runLesson, back: () => goHome() });
    mount(screen.element);
    screenGeneration = generation;
    schoolGeneration = generation;
  }

  showScreen();
  fetchSchool(session.token).then(
    (state) => {
      stars ??= state.stars;
      showing()?.setStars(stars);
    },
    (error: unknown) => {
      const view = showing();
      if (!view) return;
      if (isUnauthorized(error)) return expired();
      stars ??= NO_STARS;
      view.setStars(stars);
      view.element.append(
        el(
          "p",
          { class: "form-error", role: "alert" },
          error instanceof ApiError ? error.message : "Couldn't load your stars.",
        ),
      );
    },
  );
}

function show(route: Route): void {
  if (route.kind === "party") void openParty(route.code);
  else showLanding();
}

function route(): void {
  show(parseRoute(window.location.pathname));
}

async function verifyAccount(): Promise<boolean> {
  const session = accountSession();
  if (!session) return false;
  try {
    await fetchMe(session.token);
    return false;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      saveSession(undefined);
      return true;
    }
    return false;
  }
}

function listenToPlatform(): void {
  platform.onLogin(() => {
    signInPending = true;
    if (refreshLanding) void refreshSignIn();
  });
  platform.onJoinRoom((party) => {
    const code = parsePartyCode(party);
    if (code === null || code !== activeParty) void openParty(code);
  });
}

async function boot(): Promise<void> {
  await initPlatform();
  if (platform.id !== "web") setTouchMode(platform.touchDevice);
  else watchTouchMode();
  if (platform.allowsOwnAccounts) {
    void verifyAccount().then((cleared) => {
      if (cleared) refreshLanding?.();
    });
  } else {
    await platformSignIn();
  }
  listenToPlatform();
  if (pathRouting) window.addEventListener("popstate", route);
  const destination = bootDestination({
    route: pathRouting ? parseRoute(window.location.pathname) : { kind: "landing" },
    invite: platform.inviteParty,
    instant: platform.instantMultiplayer,
  });
  if (destination.kind === "instant") void startInstantParty();
  else show(destination);
}

void boot();
