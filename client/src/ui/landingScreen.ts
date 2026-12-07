import {
  CAB_BODIES,
  CAR_IDS,
  CARS,
  cabBuild,
  randomCabName,
  type CabBody,
  type CarId,
  type CosmeticLoadout,
  type ShopState,
} from "@taxiworld/shared";
import { ApiError, buyItem, savePersona, type AuthMode } from "../app/api.ts";
import { saveLoadout, type Loadout, type Session } from "../app/storage.ts";
import { validateGuestName } from "../app/validation.ts";
import { enterPlayMode } from "../input/touchMode.ts";
import { cabLook, LONDON_PAINT } from "../game/cabLook.ts";
import { cabPickerView, settledCar, type CabPickerView } from "../game/cabPicker.ts";
import { carStats } from "../game/carStats.ts";
import { shopCosmetics } from "../game/garage.ts";
import { parsedPersona } from "../game/parsedPersona.ts";
import { PersonaSync, type PersonaSession } from "../game/personaSync.ts";
import { platform } from "../platform/index.ts";
import { GaragePreview } from "../render/garagePreview.ts";
import { personaBadge } from "../render/persona/badge.ts";
import type { PersonaKit } from "../render/persona/kit.ts";
import { PersonaStage } from "../render/persona/stage.ts";
import { renderAuthForm } from "./authForm.ts";
import { bannerSlot } from "./bannerSlot.ts";
import { cityCard } from "./cityCard.ts";
import { chosenAction } from "../game/landingChoice.ts";
import { el } from "./dom.ts";
import { garage } from "./garage.ts";
import { leaderboardPanel } from "./leaderboard.ts";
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

function statBar(label: string, value: number): HTMLElement {
  const percent = Math.round(value * 100);
  return el(
    "div",
    { class: "stat" },
    el("span", { class: "stat-label" }, label),
    el(
      "span",
      {
        class: "stat-track",
        role: "meter",
        "aria-label": label,
        "aria-valuemin": 0,
        "aria-valuemax": 100,
        "aria-valuenow": percent,
      },
      el("span", { class: "stat-fill", style: `width:${percent}%` }),
    ),
  );
}

const SVG = "http://www.w3.org/2000/svg";
const CARD_BADGE_PIXELS = 128;
const PERSONA_NOT_SAVED = "Could not save your persona. It is kept on this device.";
const PERSONA_REPLACED = "Your account's persona replaced the one on this device.";

const BODY_LABELS: Record<CabBody, string> = {
  hackney: "Hackney livery",
  london: "London black cab",
};
const BODY_COLORS: Record<CabBody, string> = { hackney: CARS.cabbie.color, london: LONDON_PAINT };

function carBadge(color: string): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 64 40");
  svg.setAttribute("class", "choice-art");
  svg.setAttribute("aria-hidden", "true");
  const body = document.createElementNS(SVG, "path");
  body.setAttribute("d", "M4 30V22l8-2 8-10h22l10 10 8 2v8z");
  body.setAttribute("fill", color);
  const glass = document.createElementNS(SVG, "path");
  glass.setAttribute("d", "M22 13h9v7H16zM34 13h7l7 7H34z");
  glass.setAttribute("fill", "#9ed8ff");
  const wheels = document.createElementNS(SVG, "path");
  wheels.setAttribute(
    "d",
    "M10 30a6 6 0 1 0 12 0a6 6 0 1 0-12 0M42 30a6 6 0 1 0 12 0a6 6 0 1 0-12 0",
  );
  wheels.setAttribute("fill", "#1b1b1f");
  svg.append(body, glass, wheels);
  return svg;
}

function optionGroup<T extends string>(
  legend: string,
  name: string,
  ids: readonly T[],
  label: (id: T) => string,
  art: (id: T) => SVGSVGElement,
  selected: T,
  onChange: (id: T) => void,
  extra?: (id: T) => HTMLElement,
): HTMLElement {
  const options = ids.map((id) => {
    const input = el("input", {
      type: "radio",
      name,
      value: id,
      id: `${name}-${id}`,
      checked: id === selected,
    });
    input.addEventListener("change", () => onChange(id));
    return el(
      "label",
      { class: "choice", for: `${name}-${id}` },
      input,
      el(
        "span",
        { class: "choice-card" },
        art(id),
        el("span", { class: "choice-name" }, label(id)),
        extra?.(id),
      ),
    );
  });
  return el("fieldset", { class: "choices" }, el("legend", {}, legend), ...options);
}

interface AuthDialog {
  dialog: HTMLDialogElement;
  open: (mode: AuthMode) => void;
}

function authDialog(callbacks: LandingCallbacks, guestToken: string | undefined): AuthDialog {
  const close = el("button", { type: "button", class: "btn btn-link dialog-close" }, "Close");
  const slot = el("div");
  const dialog = el(
    "dialog",
    { class: "panel auth-dialog", "aria-label": "Log in or register" },
    slot,
    el(
      "p",
      { class: "muted" },
      "An account keeps your shifts on the Day, Week and All-time boards, and your Cab Coins.",
    ),
    close,
  );
  close.addEventListener("click", () => dialog.close());
  function open(mode: AuthMode): void {
    slot.replaceChildren(
      renderAuthForm(
        (session) => {
          dialog.close();
          callbacks.authenticated(session);
        },
        { mode, guestToken },
      ),
    );
    dialog.showModal();
    dialog.querySelector("input")?.focus();
  }
  return { dialog, open };
}

function platformAccountArea(
  entry: HTMLElement,
  account: Session | undefined,
  login: (() => void) | undefined,
): HTMLElement {
  if (account) {
    return el(
      "div",
      { class: "account" },
      entry,
      el("span", { class: "muted" }, "Signed in as ", el("strong", {}, account.user.username)),
    );
  }
  if (!login) return el("div", { class: "account" }, entry);
  const button = el("button", { type: "button", class: "btn btn-link" }, "Log in");
  button.addEventListener("click", login);
  return el("div", { class: "account" }, entry, button);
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
    "aria-label": "Rotating preview of your car and persona",
    role: "img",
  });
  const carDetails = el("div", { class: "details", "aria-live": "polite" });
  const personaBox = el("div", { class: "persona-card-badge" });
  const formError = el("p", { class: "form-error", role: "alert", "aria-live": "assertive" });
  if (options.notice) formError.textContent = options.notice;
  let preview: GaragePreview | undefined;
  let shopState: ShopState | null = null;
  let shopSettled = false;
  let shown = loadout.car;
  let buying = false;
  let trying: CosmeticLoadout | undefined;
  const previewBox = el("div", { class: "preview" }, canvas);

  function showLook(): void {
    const owned = shopState ? shopCosmetics(shopState, shown) : {};
    const plate = shopState?.plate ?? undefined;
    preview?.setLook(cabLook(cabBuild(shown, loadout.body, trying ?? owned, plate)));
  }

  const nameInput = el("input", {
    id: "cab-name",
    name: "name",
    autocomplete: "nickname",
    maxlength: 16,
    value: options.name || randomCabName(),
    "aria-describedby": "cab-name-hint cab-name-error",
    spellcheck: "false",
  });
  const nameError = el("p", { class: "field-error", id: "cab-name-error", role: "alert" });
  const diceButton = el(
    "button",
    { type: "button", class: "name-dice", "aria-label": "Random name" },
    "🎲",
  );
  diceButton.addEventListener("click", () => {
    nameInput.value = randomCabName();
    nameError.textContent = "";
  });
  const nameField = account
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
          el("div", { class: "name-row" }, nameInput, diceButton),
          el(
            "p",
            { class: "field-hint", id: "cab-name-hint" },
            "3–16 letters, digits or underscores. Shown above your cab.",
          ),
          nameError,
        );

  function renderCar(id: CarId): void {
    const spec = CARS[id];
    const stats = carStats(spec);
    carDetails.replaceChildren(
      el("h3", {}, spec.name),
      el("p", { class: "tagline" }, spec.tagline),
      statBar("Speed", stats.speed),
      statBar("Acceleration", stats.acceleration),
      statBar("Handling", stats.handling),
    );
  }

  function showBadge(): void {
    const badge = personaBadge(parsedPersona(loadout.persona), CARD_BADGE_PIXELS, options.kit);
    personaBox.replaceChildren(personaImage(badge, "Your persona", "persona-badge"));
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
      formError.textContent = PERSONA_NOT_SAVED;
    },
    replaced: () => {
      formError.textContent = PERSONA_REPLACED;
    },
  });

  function pickerView(): CabPickerView {
    return cabPickerView({ selected: shown, driving: loadout.car, shop: shopState });
  }

  function update(): void {
    const view = pickerView();
    renderCar(shown);
    renderPicker(view);
    preview?.show(shown, parsedPersona(loadout.persona));
    showLook();
    bodyGroup.hidden = shown !== "cabbie";
    saveLoadout(loadout);
  }

  const bodyGroup = optionGroup(
    "Body",
    "body",
    CAB_BODIES,
    (id) => BODY_LABELS[id],
    (id) => carBadge(BODY_COLORS[id]),
    loadout.body,
    (id) => {
      loadout.body = id;
      update();
    },
  );
  bodyGroup.hidden = shown !== "cabbie";

  const carTags = new Map(CAR_IDS.map((id) => [id, el("span", { class: "choice-price" })]));
  const carGroup = optionGroup(
    "Car",
    "car",
    CAR_IDS,
    (id) => CARS[id].name,
    (id) => carBadge(CARS[id].color),
    shown,
    (id) => {
      shown = id;
      if (pickerView().buyRow === null) loadout.car = id;
      update();
    },
    (id) => carTags.get(id)!,
  );
  carGroup.classList.add("choices-cars");
  const buyButton = el("button", { type: "button", class: "btn btn-primary btn-buy-cab" });
  const buyRow = el("div", { class: "buy-row" }, buyButton);

  function renderPicker(view: CabPickerView): void {
    const radio = carGroup.querySelector<HTMLInputElement>(`#car-${view.selected}`);
    if (radio) radio.checked = true;
    for (const option of view.options) {
      const tag = carTags.get(option.car)!;
      tag.closest(".choice")?.classList.toggle("is-locked", !option.owned);
      tag.replaceChildren(
        ...(option.owned
          ? []
          : [
              el("span", { "aria-hidden": "true" }, `🔒 ${option.price}`),
              el("span", { class: "sr-only" }, `Locked, ${option.price} Cab Coins`),
            ]),
      );
    }
    buyRow.hidden = view.buyRow === null;
    buyButton.textContent = view.buyRow?.label ?? "";
    buyButton.disabled = buying || view.buyRow?.kind !== "buy";
    drive.textContent = options.party ? "Join party" : view.driveLabel;
    drive.classList.toggle("is-standin", !options.party && view.selected !== view.driving);
  }

  async function buyShown(): Promise<void> {
    const row = pickerView().buyRow;
    const token = options.session?.token;
    if (buying || row?.kind !== "buy" || !token) return;
    buying = true;
    buyButton.disabled = true;
    formError.textContent = "";
    try {
      shop.receive(await buyItem(token, row.car));
      loadout.car = row.car;
      shown = row.car;
    } catch (error) {
      formError.textContent =
        error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
    } finally {
      buying = false;
      update();
    }
  }
  buyButton.addEventListener("click", () => void buyShown());

  const editPersona = el("button", { type: "button", class: "btn" }, "Edit persona");
  editPersona.addEventListener("click", () => editor.open(parsedPersona(loadout.persona)));

  const drive = el(
    "button",
    { type: "submit", class: "btn btn-primary btn-drive" },
    options.party ? "Join party" : "Drive",
  );
  const friends =
    callbacks.friends && !options.party
      ? el("button", { type: "submit", class: "btn btn-friends" }, "Play with friends")
      : undefined;
  const school =
    callbacks.school && !options.party
      ? el("button", { type: "submit", class: "btn btn-school" }, "Driving School")
      : undefined;
  const actions = [drive, friends, school].filter((button) => button !== undefined);
  const form = el(
    "form",
    { class: "panel garage-picks", novalidate: true, "aria-label": "Your cab" },
    nameField,
    el(
      "div",
      { class: "picks-scroll" },
      carGroup,
      bodyGroup,
      el(
        "section",
        { class: "persona-card", "aria-label": "Your persona" },
        personaBox,
        editPersona,
      ),
      carDetails,
    ),
    buyRow,
    formError,
    ...actions,
  );

  nameInput.addEventListener("blur", () => {
    if (nameInput.value === "") return;
    nameError.textContent = validateGuestName(nameInput.value.trim()) ?? "";
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    formError.textContent = "";
    const name = account ? undefined : ownAccounts ? nameInput.value.trim() : options.name;
    if (name !== undefined && ownAccounts) {
      const error = validateGuestName(name);
      nameError.textContent = error ?? "";
      nameInput.setAttribute("aria-invalid", String(Boolean(error)));
      if (error) return nameInput.focus();
    }
    const action = chosenAction(
      callbacks,
      event.submitter === friends ? "friends" : event.submitter === school ? "school" : "drive",
    );
    if (!platform.ownsFullscreen) enterPlayMode();
    for (const button of actions) button.disabled = true;
    form.setAttribute("aria-busy", "true");
    try {
      await action(name, { ...loadout, car: pickerView().driving }, shopState);
    } catch (error) {
      formError.textContent =
        error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
      for (const button of actions) button.disabled = false;
      form.removeAttribute("aria-busy");
    }
  });

  const guestToken = options.session?.user.guest ? options.session.token : undefined;
  const auth = ownAccounts ? authDialog(callbacks, guestToken) : undefined;
  const register = auth ? () => auth.open("register") : callbacks.login;
  const shop = garage({
    session: options.session,
    city: "london",
    car: () => loadout.car,
    body: () => loadout.body,
    register,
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
    onShowroom: (open) => preview?.showroom(open),
    onFocus: (focus) => preview?.focus(focus),
    onSafeArea: (insets) => preview?.safeArea(insets),
    preview: previewBox,
  });
  shop.entry.addEventListener("click", () => {
    shown = loadout.car;
    update();
  });
  const editor = personaEditor({
    owned: () => new Set(shopState?.owned ?? []),
    balance: () => (shopSettled ? (shopState?.balance ?? 0) : undefined),
    guest: !account,
    preview: () => new PersonaStage(options.kit),
    buy: async (piece) => {
      if (options.session) shop.receive(await buyItem(options.session.token, piece));
    },
    register: () => {
      editor.dialog.close();
      register?.();
    },
    done: (persona) => sync.done(persona),
  });

  const accountArea = !ownAccounts
    ? platformAccountArea(shop.entry, account, callbacks.login)
    : account
      ? (() => {
          const logout = el("button", { type: "button", class: "btn btn-link" }, "Log out");
          logout.addEventListener("click", () => callbacks.logout());
          return el(
            "div",
            { class: "account" },
            shop.entry,
            el(
              "span",
              { class: "muted" },
              "Signed in as ",
              el("strong", {}, account.user.username),
            ),
            logout,
          );
        })()
      : (() => {
          const open = el("button", { type: "button", class: "btn" }, "Log in / Register");
          open.addEventListener("click", () => auth?.open("login"));
          return el("div", { class: "account" }, shop.entry, open);
        })();

  const privacy = privacyNotice();
  const banner = bannerSlot("garage-banner", () => {
    element.classList.remove("has-banner");
    bannerArea?.remove();
  });
  const bannerArea =
    banner &&
    el("aside", { class: "garage-banner", "aria-label": "Advertisement" }, banner.element);
  const element = el(
    "main",
    { class: options.party ? "screen garage-screen is-party" : "screen garage-screen" },
    el(
      "header",
      { class: "garage-header" },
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
        options.party
          ? { kicker: `Party ${options.party.code} · hosted by`, name: options.party.hostName }
          : undefined,
      ),
      accountArea,
    ),
    el("section", { class: "garage-main", "aria-label": "Choose your ride" }, previewBox, form),
    !options.party && leaderboardPanel(account?.user.username),
    bannerArea,
    el("footer", { class: "garage-footer" }, privacy.button),
    auth?.dialog,
    shop.dialog,
    editor.dialog,
    privacy.dialog,
  );

  element.classList.toggle("has-banner", Boolean(banner));

  try {
    preview = new GaragePreview(canvas, options.kit);
  } catch (error) {
    console.error("WebGL preview unavailable", error);
    canvas.replaceWith(el("p", { class: "muted" }, "3D preview needs WebGL."));
  }
  update();
  showBadge();

  return {
    element,
    focus: () => (account || !ownAccounts ? drive : nameInput).focus(),
    dispose: () => {
      preview?.dispose();
      banner?.dispose();
    },
  };
}
