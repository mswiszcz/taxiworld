import {
  RUSH_PASS_SKU,
  STREAK_REWARDS,
  WHEEL_SLICES,
  cabBuild,
  dayKey,
  randomCabName,
  rushPassClaimableCount,
  sanitiseQuickChatWheel,
  type CarId,
  type CosmeticLoadout,
  type QuickChatId,
  type ShopState,
  type StreakState,
  type WheelState,
} from "@taxiworld/shared";
import {
  buyItem,
  claimAdCoinBoost,
  claimAdTestDrive,
  claimRushPass,
  claimStreak,
  fetchChallenges,
  fetchPerks,
  fetchRushPass,
  fetchStreak,
  fetchWheel,
  saveEmoteWheel,
  savePersona,
  spinWheel,
} from "../app/api.ts";
import {
  loadStreakAutoShownDay,
  saveLoadout,
  saveStreakAutoShownDay,
  type Loadout,
  type Session,
} from "../app/storage.ts";
import { validateGuestName } from "../app/validation.ts";
import { enterPlayMode } from "../input/touchMode.ts";
import { cabLook } from "../game/cabLook.ts";
import { cabPickerView, settledCar, type CabPickerView } from "../game/cabPicker.ts";
import { shopCosmetics } from "../game/garage.ts";
import type { ScreenAction } from "../game/garageMenu.ts";
import { chosenAction, type LandingChoice } from "../game/landingChoice.ts";
import { parsedPersona } from "../game/parsedPersona.ts";
import { PersonaSync, type PersonaSession } from "../game/personaSync.ts";
import { resolveQuickChatWheel } from "../game/quickChatWheel.ts";
import { platform } from "../platform/index.ts";
import { GaragePreview } from "../render/garagePreview.ts";
import { personaBadge } from "../render/persona/badge.ts";
import type { PersonaKit } from "../render/persona/kit.ts";
import { accountArea, authDialog } from "./accountArea.ts";
import { adBreak } from "./adBreak.ts";
import { cityCard } from "./cityCard.ts";
import { el } from "./dom.ts";
import { errorMessage, garage } from "./garage.ts";
import type { PersonaEditor } from "./personaEditor.ts";
import { personaImage } from "./portrait.ts";
import { privacyNotice } from "./privacy.ts";
import { shouldAutoOpenStreak, type StreakModal } from "./streakModal.ts";
import type { WheelModal } from "./wheelModal.ts";

export type LandingAction = (
  name: string | undefined,
  loadout: Loadout,
  shop: ShopState | null,
) => Promise<void>;

export interface LandingCallbacks {
  drive: LandingAction;
  solo?: LandingAction;
  friends?: LandingAction;
  joinParty?: (code: string, name: string | undefined, loadout: Loadout) => Promise<void>;
  school?: LandingAction;
  hotShift?: LandingAction;
  onTestDrive?: (car: CarId, shop: ShopState | null) => void;
  authenticated: (session: Session) => void;
  logout: () => void;
}

export interface LandingOptions {
  account: Session | undefined;
  session: Session | undefined;
  name: string;
  loadout: Loadout;
  notice?: string;
  party?: { code: string; hostName: string };
  kit: PersonaKit;
  personaSession: PersonaSession;
}

export interface LandingScreen {
  element: HTMLElement;
  focus: () => void;
  dispose: () => void;
}

const CARD_BADGE_PIXELS = 128;
const PERSONA_NOT_SAVED = "Could not save your persona. It is kept on this device.";
const PERSONA_REPLACED = "Your account's persona replaced the one on this device.";

interface NameField {
  element: HTMLElement;
  input: HTMLInputElement;
  error: HTMLElement;
}

function nameField(options: LandingOptions, ownAccounts: boolean): NameField {
  const input = el("input", {
    id: "cab-name",
    name: "name",
    autocomplete: "nickname",
    maxlength: 16,
    value: options.name || randomCabName(),
    "aria-describedby": "cab-name-hint cab-name-error",
    spellcheck: "false",
    enterkeyhint: "go",
  });
  const error = el("p", { class: "field-error", id: "cab-name-error", role: "alert" });
  const dice = el(
    "button",
    { type: "button", class: "name-dice", "aria-label": "Random name" },
    "🎲",
  );
  dice.addEventListener("click", () => {
    input.value = randomCabName();
    error.textContent = "";
  });
  input.addEventListener("blur", () => {
    if (input.value === "") return;
    error.textContent = validateGuestName(input.value.trim()) ?? "";
  });
  const { account } = options;
  const element = account
    ? el(
        "p",
        { class: "signed-in" },
        "Driving as ",
        el("strong", {}, account.user.username),
        " · scores are kept",
      )
    : !ownAccounts
      ? el("p", { class: "signed-in" }, "Driving as ", el("strong", {}, options.name))
      : el(
          "div",
          { class: "field name-field" },
          el("label", { for: "cab-name" }, "Your cab name"),
          el("div", { class: "name-row" }, input, dice),
          el(
            "p",
            { class: "field-hint", id: "cab-name-hint" },
            "3–16 letters, digits or underscores. Shown above your cab.",
          ),
          error,
        );
  return { element, input, error };
}

function brand(party: LandingOptions["party"]): HTMLElement {
  return el(
    "div",
    { class: "showroom-brand" },
    el(
      "div",
      { class: "brand-block" },
      el(
        "h1",
        { class: "logo", "aria-label": "Taxiworld" },
        el("span", { class: "logo-taxi ink", "aria-hidden": "true" }, "Taxi"),
        el("span", { class: "logo-world ink", "aria-hidden": "true" }, "world"),
      ),
      el("p", { class: "tagline-hero" }, "London's busiest rank. 100 cabs, one crown."),
    ),
    cityCard(
      party ? { kicker: `Party ${party.code} · hosted by`, name: party.hostName } : undefined,
    ),
  );
}

export function renderLandingScreen(
  options: LandingOptions,
  callbacks: LandingCallbacks,
): LandingScreen {
  const loadout = { ...options.loadout };
  const { account, session } = options;
  const ownAccounts = platform.allowsOwnAccounts;
  const canvas = el("canvas", {
    class: "preview-canvas",
    "aria-label": "Your cab and persona in the garage",
    role: "img",
  });
  const previewBox = el("div", { class: "preview" }, canvas);
  const personaBox = el("div", { class: "persona-card-badge" });
  const name = nameField(options, ownAccounts);
  const alertLine = el("p", { class: "form-error", role: "alert", "aria-live": "assertive" });
  if (options.notice) alertLine.textContent = options.notice;
  let preview: GaragePreview | undefined;
  let shopState: ShopState | null = null;
  let shopSettled = false;
  let wheelEdited = false;
  let shown = loadout.car;
  let trying: CosmeticLoadout | undefined;
  let disposed = false;

  function showLook(): void {
    const owned = shopState ? shopCosmetics(shopState, shown) : {};
    preview?.setLook(cabLook(cabBuild(shown, loadout.body, trying ?? owned, undefined)));
  }

  function showBadge(): void {
    const badge = personaBadge(parsedPersona(loadout.persona), CARD_BADGE_PIXELS, options.kit);
    personaBox.replaceChildren(personaImage(badge, "Your persona", "persona-badge"));
  }

  function pickerView(): CabPickerView {
    return cabPickerView({ selected: shown, driving: loadout.car, shop: shopState });
  }

  function update(): void {
    preview?.show(shown, parsedPersona(loadout.persona));
    showLook();
    saveLoadout(loadout);
  }

  const sync = new PersonaSync({
    persona: loadout.persona,
    unsaved: loadout.personaUnsaved ?? false,
    owner: session && {
      id: session.user.id,
      put: (persona) => savePersona(session.token, persona),
    },
    session: options.personaSession,
    store: (persona, unsaved) => {
      loadout.persona = persona;
      if (unsaved) loadout.personaUnsaved = true;
      else delete loadout.personaUnsaved;
      saveLoadout(loadout);
    },
    show: () => {
      showBadge();
      update();
    },
    failed: () => {
      alertLine.textContent = PERSONA_NOT_SAVED;
    },
    replaced: () => {
      alertLine.textContent = PERSONA_REPLACED;
    },
  });

  function validatedDriver(
    mode: LandingChoice,
  ): { ok: true; driver: string | undefined } | { ok: false } {
    const driver =
      mode === "solo"
        ? undefined
        : account
          ? undefined
          : ownAccounts
            ? name.input.value.trim()
            : options.name;
    if (driver !== undefined && ownAccounts) {
      const error = validateGuestName(driver);
      name.error.textContent = error ?? "";
      name.input.setAttribute("aria-invalid", String(Boolean(error)));
      if (error) {
        shop.home();
        name.input.focus();
        return { ok: false };
      }
    }
    return { ok: true, driver };
  }

  async function openFriendsModal(): Promise<void> {
    alertLine.textContent = "";
    const resolved = validatedDriver("friends");
    if (!resolved.ok) return;
    const modal = await loadFriendsModal();
    if (!modal || disposed) return;
    friendsDriver = resolved.driver;
    modal.open();
  }

  async function start(mode: LandingChoice): Promise<void> {
    alertLine.textContent = "";
    if (mode === "friends" && callbacks.joinParty) return void openFriendsModal();
    const resolved = validatedDriver(mode);
    if (!resolved.ok) return;
    const action = chosenAction(callbacks, mode);
    if (!platform.ownsFullscreen) enterPlayMode();
    shop.starting(true);
    try {
      await action(resolved.driver, { ...loadout, car: pickerView().driving }, shopState);
    } catch (error) {
      alertLine.textContent = errorMessage(error);
      shop.starting(false);
    }
  }

  function currentWheel(): QuickChatId[] {
    return resolveQuickChatWheel(
      loadout.emoteWheel ?? shopState?.emoteWheel,
      shopState ? new Set(shopState.owned) : undefined,
    );
  }

  function carryOut(action: ScreenAction): void {
    if (action.kind === "start") return void start(action.mode);
    if (action.kind === "persona")
      return void loadEditor().then((ed) =>
        ed?.open(parsedPersona(loadout.persona), currentWheel()),
      );
    if (action.kind === "body") loadout.body = action.body;
    else {
      shown = action.car;
      if (action.select) loadout.car = action.car;
    }
    update();
  }

  const guestToken = session?.user.guest ? session.token : undefined;
  const auth = ownAccounts ? authDialog(callbacks.authenticated, guestToken) : undefined;
  const register = auth ? () => auth.open("register") : undefined;
  const privacy = privacyNotice(platform);

  const portalAds = import.meta.env.VITE_PLATFORM === "poki" && platform.adsAvailable;
  let wheelState: WheelState = {
    freeAvailable: false,
    adSpinsLeft: 0,
    maxAdSpins: 3,
    slices: WHEEL_SLICES,
  };
  let wheelModal: WheelModal | undefined;
  let streakState: StreakState = {
    today: dayKey(new Date()),
    activeDayIndex: 0,
    claimedToday: false,
    canClaim: false,
    graceUsed: false,
    reset: false,
    lastClaimedDate: null,
    rewards: STREAK_REWARDS,
  };
  let streakModal: StreakModal | undefined;
  let coinBoostShifts = 0;

  let friendsDriver: string | undefined;
  let friendsModal: { open: () => void; dispose: () => void } | undefined;
  let friendsLoad: Promise<{ open: () => void; dispose: () => void } | undefined> | undefined;
  function loadFriendsModal(): Promise<{ open: () => void; dispose: () => void } | undefined> {
    friendsLoad ??= (async () => {
      const { createFriendsModal } = await import("./friendsModal.ts");
      const modal = createFriendsModal({
        onJoin: async (code) => {
          if (!callbacks.joinParty) return;
          if (!platform.ownsFullscreen) enterPlayMode();
          await callbacks.joinParty(code, friendsDriver, {
            ...loadout,
            car: pickerView().driving,
          });
        },
        onCreate: async () => {
          if (!callbacks.friends) return;
          if (!platform.ownsFullscreen) enterPlayMode();
          await callbacks.friends(
            friendsDriver,
            { ...loadout, car: pickerView().driving },
            shopState,
          );
        },
      });
      if (disposed) {
        modal.dispose();
        return undefined;
      }
      friendsModal = modal;
      shop.element.append(modal.dialog);
      return modal;
    })();
    return friendsLoad;
  }

  let editor: PersonaEditor | undefined;
  let editorLoad: Promise<PersonaEditor | undefined> | undefined;
  function loadEditor(): Promise<PersonaEditor | undefined> {
    editorLoad ??= (async () => {
      const { personaEditor } = await import("./personaEditor.ts");
      editor = personaEditor({
        owned: () => new Set(shopState?.owned ?? []),
        balance: () => (shopSettled ? (shopState?.balance ?? 0) : undefined),
        guest: !account,
        buy: async (piece) => {
          if (session) shop.receive(await buyItem(session.token, piece));
        },
        register: register
          ? () => {
              editor?.close();
              register();
            }
          : undefined,
        done: (persona, emoteWheel) => {
          sync.done(persona);
          wheelEdited = true;
          loadout.emoteWheel = [...emoteWheel];
          saveLoadout(loadout);
          if (session) {
            void saveEmoteWheel(session.token, emoteWheel)
              .then((updated) => shop.receive(updated))
              .catch(() => {
                alertLine.textContent =
                  "Could not save your emote wheel. It is kept on this device.";
              });
          }
        },
        onOpen: (focus) => {
          shop.setPersonaOpen(true);
          preview?.showPersona(parsedPersona(loadout.persona));
          preview?.focus(focus);
        },
        onPreview: (draft) => preview?.showPersona(draft),
        onPreviewEmote: (emote) => {
          shop.playEmote(emote);
          preview?.showEmote(emote);
        },
        onFocus: (focus) => preview?.focus(focus),
        onClose: () => {
          shop.setPersonaOpen(false);
          preview?.clearEmote();
          preview?.showPersona(parsedPersona(loadout.persona));
          preview?.focus("whole");
        },
      });
      if (disposed) return undefined;
      shop.setPersonaDock(editor.element);
      return editor;
    })();
    return editorLoad;
  }

  let wheelLoad: Promise<WheelModal | undefined> | undefined;
  function loadWheelModal(): Promise<WheelModal | undefined> {
    wheelLoad ??= (async () => {
      const { createWheelModal } = await import("./wheelModal.ts");
      const modal = createWheelModal({
        initialState: wheelState,
        portalAds,
        spin: async (mode) => {
          if (!session) return "unavailable";
          if (mode === "ad") {
            if (!portalAds || !(await adBreak(() => platform.rewarded()))) return "unavailable";
          }
          try {
            return await spinWheel(session.token, mode);
          } catch {
            return "error";
          }
        },
        onReward: (response) => {
          shopState = response.shop;
          shop.receive(response.shop);
          if (response.reward.kind === "boost") {
            coinBoostShifts += response.reward.shifts;
            shop.setPerks({ coinBoostShifts });
          }
        },
        onStateChange: (next) => {
          wheelState = next;
          shop.setPerks({ wheelFree: next.freeAvailable });
        },
      });
      if (disposed) {
        modal.dispose();
        return undefined;
      }
      wheelModal = modal;
      shop.element.append(modal.dialog);
      return modal;
    })();
    return wheelLoad;
  }

  let streakLoad: Promise<StreakModal | undefined> | undefined;
  function loadStreakModal(): Promise<StreakModal | undefined> {
    streakLoad ??= (async () => {
      const { createStreakModal } = await import("./streakModal.ts");
      const modal = createStreakModal({
        initialState: streakState,
        claim: async () => {
          if (!session) return "error";
          try {
            return await claimStreak(session.token);
          } catch {
            return "error";
          }
        },
        onReward: (response) => {
          shopState = response.shop;
          shop.receive(response.shop);
          if (response.coinBoostShifts !== undefined) {
            coinBoostShifts = response.coinBoostShifts;
            shop.setPerks({ coinBoostShifts });
          }
        },
        onStateChange: (next) => {
          streakState = next;
          shop.setPerks({ streakClaimable: next.canClaim });
        },
      });
      if (disposed) {
        modal.dispose();
        return undefined;
      }
      streakModal = modal;
      shop.element.append(modal.dialog);
      return modal;
    })();
    return streakLoad;
  }

  const personaDock = el("div", { class: "persona-panel", hidden: true });
  const shop = garage({
    session,
    body: () => loadout.body,
    picker: pickerView,
    party: Boolean(options.party),
    solo: Boolean(callbacks.solo),
    friends: Boolean(callbacks.friends),
    school: Boolean(callbacks.school),
    leaderboard: ownAccounts,
    highlight: account?.user.username,
    register,
    brand: brand(options.party),
    account: accountArea({
      account,
      ownAccounts,
      auth,
      logout: callbacks.logout,
    }),
    profile: el("div", { class: "home-card-profile" }, personaBox, name.element),
    footer: el("footer", { class: "showroom-footer" }, privacy.button, alertLine),
    preview: previewBox,
    personaDock,
    onClosePersona: () => editor?.close(),
    portalAds,
    supportsIap: platform.supportsIap,
    onOpenWheel: () => {
      if (!session) return;
      void loadWheelModal().then((modal) => modal?.open(wheelState));
    },
    onOpenStreak: () => {
      if (!session) return;
      void loadStreakModal().then((modal) => modal?.open(streakState));
    },
    onClaimRushPass: async (tier, track) => {
      if (!session) return undefined;
      try {
        const res = await claimRushPass(session.token, tier, track);
        shopState = res.shop;
        shop.receive(res.shop);
        if (res.coinBoostShifts !== undefined) coinBoostShifts = res.coinBoostShifts;
        shop.setPerks({
          coinBoostShifts,
          passClaimable: rushPassClaimableCount(res.state, platform.supportsIap) > 0,
        });
        return res;
      } catch (error) {
        alertLine.textContent = errorMessage(error);
        return undefined;
      }
    },
    onUnlockPremium: () => {
      if (!platform.supportsIap) return;
      if (platform.purchaseProduct) {
        void platform.purchaseProduct(RUSH_PASS_SKU);
      } else {
        alertLine.textContent = "Premium Rush Pass IAP checkout is coming soon.";
      }
    },
    onClaimCoinBoost: async () => {
      if (!session || !portalAds) return undefined;
      if (!(await adBreak(() => platform.rewarded()))) return undefined;
      try {
        const res = await claimAdCoinBoost(session.token);
        coinBoostShifts = res.shiftsLeft;
        return coinBoostShifts;
      } catch (error) {
        alertLine.textContent = errorMessage(error);
        return undefined;
      }
    },
    onTestDrive: async (car) => {
      if (!session || !portalAds || !callbacks.onTestDrive) return;
      alertLine.textContent = "";
      if (!(await adBreak(() => platform.rewarded()))) {
        alertLine.textContent = "No ad available right now.";
        return;
      }
      try {
        await claimAdTestDrive(session.token, car);
        callbacks.onTestDrive(car, shopState);
      } catch (error) {
        alertLine.textContent = errorMessage(error);
      }
    },
    onShopState: (state) => {
      shopState = state;
      shopSettled = true;
      const car = settledCar(loadout.car, state);
      if (shown === loadout.car) shown = car;
      loadout.car = car;
      update();
      if (state) {
        sync.shop(state);
        if (!wheelEdited) {
          const ownedSet = new Set(state.owned);
          if (state.emoteWheel) {
            loadout.emoteWheel = sanitiseQuickChatWheel(state.emoteWheel, ownedSet);
            saveLoadout(loadout);
          } else if (loadout.emoteWheel) {
            loadout.emoteWheel = sanitiseQuickChatWheel(loadout.emoteWheel, ownedSet);
            saveLoadout(loadout);
          }
        }
      }
      editor?.refresh();
    },
    onTryOn: (cosmetics) => {
      trying = cosmetics;
      showLook();
    },
    onAction: carryOut,
    onFocus: (focus) => preview?.focus(focus),
    onSafeArea: (insets) => preview?.safeArea(insets),
    onResetCamera: () => preview?.resetCamera(),
    onWheelSpin: (spinning) => preview?.setWheelSpin(spinning),
  });
  if (session && !options.party) {
    void Promise.all([
      fetchWheel(session.token).catch(() => undefined),
      fetchPerks(session.token).catch(() => undefined),
      fetchChallenges(session.token).catch(() => undefined),
      fetchStreak(session.token).catch(() => undefined),
      fetchRushPass(session.token).catch(() => undefined),
    ]).then(([wheel, perks, challenges, streak, rushPass]) => {
      if (disposed) return;
      if (wheel) wheelState = wheel;
      if (perks) coinBoostShifts = perks.coinBoostShifts;
      if (streak) streakState = streak;
      const challengeReady = Boolean(
        challenges && [...challenges.daily.goals, ...challenges.weekly.goals].some((g) => g.done),
      );
      const passClaimable = Boolean(
        rushPass && rushPassClaimableCount(rushPass, platform.supportsIap) > 0,
      );
      shop.setPerks({
        wheelFree: wheel?.freeAvailable,
        coinBoostShifts: perks?.coinBoostShifts,
        challengeReady,
        streakClaimable: streak?.canClaim ?? false,
        passClaimable,
      });
      if (
        streak &&
        shouldAutoOpenStreak({
          state: streak,
          party: Boolean(options.party),
          lastAutoShownDay: loadStreakAutoShownDay(),
        })
      ) {
        saveStreakAutoShownDay(streak.today);
        void loadStreakModal().then((modal) => {
          if (!disposed) modal?.open(streak);
        });
      }
    });
  }
  shop.element.append(...[auth?.dialog, privacy.dialog].filter((dialog) => dialog !== undefined));

  try {
    preview = new GaragePreview(canvas, options.kit);
    previewBox.append(preview.emoteLayer);
  } catch (error) {
    console.error("WebGL preview unavailable", error);
    canvas.replaceWith(el("p", { class: "muted preview-fallback" }, "3D preview needs WebGL."));
  }
  update();
  showBadge();

  return {
    element: shop.element,
    focus: () => shop.focus(),
    dispose: () => {
      disposed = true;
      friendsModal?.dispose();
      wheelModal?.dispose();
      streakModal?.dispose();
      shop.dispose();
      preview?.dispose();
    },
  };
}
