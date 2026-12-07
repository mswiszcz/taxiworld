import { cabBuild, randomCabName, type CosmeticLoadout, type ShopState } from "@taxiworld/shared";
import { ApiError, buyItem, savePersona } from "../app/api.ts";
import { saveLoadout, type Loadout, type Session } from "../app/storage.ts";
import { validateGuestName } from "../app/validation.ts";
import { enterPlayMode } from "../input/touchMode.ts";
import { cabLook } from "../game/cabLook.ts";
import { cabPickerView, settledCar, type CabPickerView } from "../game/cabPicker.ts";
import { shopCosmetics } from "../game/garage.ts";
import type { ScreenAction } from "../game/garageMenu.ts";
import { chosenAction, type LandingChoice } from "../game/landingChoice.ts";
import { parsedPersona } from "../game/parsedPersona.ts";
import { PersonaSync, type PersonaSession } from "../game/personaSync.ts";
import { platform } from "../platform/index.ts";
import { GaragePreview } from "../render/garagePreview.ts";
import { personaBadge } from "../render/persona/badge.ts";
import type { PersonaKit } from "../render/persona/kit.ts";
import { PersonaStage } from "../render/persona/stage.ts";
import { accountArea, authDialog } from "./accountArea.ts";
import { bannerSlot } from "./bannerSlot.ts";
import { cityCard } from "./cityCard.ts";
import { el } from "./dom.ts";
import { garage } from "./garage.ts";
import { personaEditor } from "./personaEditor.ts";
import { personaImage } from "./portrait.ts";
import { privacyNotice } from "./privacy.ts";

export type LandingAction = (
  name: string | undefined,
  loadout: Loadout,
  shop: ShopState | null,
) => Promise<void>;

export interface LandingCallbacks {
  drive: LandingAction;
  friends?: LandingAction;
  school?: LandingAction;
  authenticated: (session: Session) => void;
  logout: () => void;
  login?: () => void;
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
const FAILED = "Something went wrong. Please try again.";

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
  let shown = loadout.car;
  let trying: CosmeticLoadout | undefined;

  function showLook(): void {
    const owned = shopState ? shopCosmetics(shopState, shown) : {};
    const plate = shopState?.plate ?? undefined;
    preview?.setLook(cabLook(cabBuild(shown, loadout.body, trying ?? owned, plate)));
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

  async function start(mode: LandingChoice): Promise<void> {
    alertLine.textContent = "";
    const driver = account ? undefined : ownAccounts ? name.input.value.trim() : options.name;
    if (driver !== undefined && ownAccounts) {
      const error = validateGuestName(driver);
      name.error.textContent = error ?? "";
      name.input.setAttribute("aria-invalid", String(Boolean(error)));
      if (error) {
        shop.home();
        return name.input.focus();
      }
    }
    const action = chosenAction(callbacks, mode);
    if (!platform.ownsFullscreen) enterPlayMode();
    shop.starting(true);
    try {
      await action(driver, { ...loadout, car: pickerView().driving }, shopState);
    } catch (error) {
      alertLine.textContent = error instanceof ApiError ? error.message : FAILED;
      shop.starting(false);
    }
  }

  function carryOut(action: ScreenAction): void {
    if (action.kind === "start") return void start(action.mode);
    if (action.kind === "persona") return editor.open(parsedPersona(loadout.persona));
    if (action.kind === "body") loadout.body = action.body;
    else {
      shown = action.car;
      if (action.select) loadout.car = action.car;
    }
    update();
  }

  const guestToken = session?.user.guest ? session.token : undefined;
  const auth = ownAccounts ? authDialog(callbacks.authenticated, guestToken) : undefined;
  const register = auth ? () => auth.open("register") : callbacks.login;
  const privacy = privacyNotice();
  const banner = bannerSlot("garage-banner", () => {
    shop.element.classList.remove("has-banner");
    bannerArea?.remove();
  });
  const bannerArea =
    banner &&
    el("aside", { class: "garage-banner", "aria-label": "Advertisement" }, banner.element);

  const shop = garage({
    session,
    city: "london",
    body: () => loadout.body,
    picker: pickerView,
    party: Boolean(options.party),
    friends: Boolean(callbacks.friends),
    school: Boolean(callbacks.school),
    highlight: account?.user.username,
    register,
    brand: brand(options.party),
    account: accountArea({
      account,
      ownAccounts,
      auth,
      login: callbacks.login,
      logout: callbacks.logout,
    }),
    profile: el("div", { class: "home-card-profile" }, personaBox, name.element),
    footer: el("footer", { class: "showroom-footer" }, privacy.button, alertLine),
    banner: bannerArea,
    preview: previewBox,
    onShopState: (state) => {
      shopState = state;
      shopSettled = true;
      const car = settledCar(loadout.car, state);
      if (shown === loadout.car) shown = car;
      loadout.car = car;
      update();
      if (state) sync.shop(state);
    },
    onTryOn: (cosmetics) => {
      trying = cosmetics;
      showLook();
    },
    onAction: carryOut,
    onFocus: (focus) => preview?.focus(focus),
    onSafeArea: (insets) => preview?.safeArea(insets),
  });
  const editor = personaEditor({
    owned: () => new Set(shopState?.owned ?? []),
    balance: () => (shopSettled ? (shopState?.balance ?? 0) : undefined),
    guest: !account,
    preview: () => new PersonaStage(options.kit),
    buy: async (piece) => {
      if (session) shop.receive(await buyItem(session.token, piece));
    },
    register: () => {
      editor.dialog.close();
      register?.();
    },
    done: (persona) => sync.done(persona),
  });
  shop.element.append(
    ...[auth?.dialog, editor.dialog, privacy.dialog].filter((dialog) => dialog !== undefined),
  );

  try {
    preview = new GaragePreview(canvas, options.kit);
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
      shop.dispose();
      preview?.dispose();
      banner?.dispose();
    },
  };
}
