import {
  PARTY,
  PARTY_ERRORS,
  PARTY_MAPS,
  RANDOM_MAP,
  SHARED_CLOCK_CHOICES,
  type PartyBotLevel,
  type PartyMapChoice,
  type PartySettings,
  type PartyStateMessage,
} from "@taxiworld/shared";
import {
  canStart,
  gameProgress,
  isHost,
  mapHint,
  mapName,
  memberRows,
  timerHint,
  timerName,
  withBots,
  withGps,
  withLocked,
  withMap,
  withRounds,
  withSharedClock,
  type GameProgress,
  type MemberRow,
} from "../game/partyRoomModel.ts";
import { BadgeRequests } from "../game/badgeRequests.ts";
import { el } from "./dom.ts";
import "./partyRoom.css";

export interface PartyRoomProps {
  state: PartyStateMessage;
  selfId: string;
  link: string | null;
  notice?: string;
}

export interface PartyRoomActions {
  settings(settings: PartySettings): void;
  start(): void;
  kick(id: string): void;
  copyLink(link: string): Promise<void>;
  leave(): void;
  badge(persona: string): Promise<string>;
}

export interface PartyRoomView {
  element: HTMLElement;
  update(props: PartyRoomProps): void;
  dispose(): void;
}

const COPY_FEEDBACK_MS = 2000;

const BOT_LABELS: Record<PartyBotLevel, string> = { off: "Off", few: "Few", busy: "Busy" };
const BOT_LEVELS: readonly PartyBotLevel[] = ["off", "few", "busy"];

function readOnlyRow(label: string, value: string): HTMLElement {
  return el(
    "div",
    { class: "party-room-setting" },
    el("span", { class: "party-room-label" }, label),
    el("span", { class: "party-room-value" }, value),
  );
}

function hintLines(choice: PartyMapChoice): HTMLElement[] {
  return mapHint(choice).map((text) => el("p", { class: "party-room-hint" }, text));
}

function header(
  props: PartyRoomProps,
  copyLabel: string,
  onCopy: (link: string) => void,
): HTMLElement {
  const title = el("h1", { class: "party-room-title" }, `Party ${props.state.code}`);
  if (props.link === null) {
    return el(
      "header",
      { class: "party-room-header" },
      el("div", { class: "party-room-title-row" }, title),
    );
  }
  const copy = el(
    "button",
    { type: "button", class: "party-room-secondary", "data-focus": "copy" },
    copyLabel,
  );
  const link = props.link;
  copy.addEventListener("click", () => onCopy(link));
  return el(
    "header",
    { class: "party-room-header" },
    el("div", { class: "party-room-title-row" }, title, copy),
    el("p", { class: "party-room-link" }, props.link),
  );
}

function memberBadge(url: string | undefined): HTMLElement {
  return el(
    "span",
    { class: "persona-member-badge" },
    url && el("img", { src: url, alt: "", width: 40, height: 40 }),
  );
}

function memberItem(row: MemberRow, actions: PartyRoomActions, badges: BadgeRequests): HTMLElement {
  const kick = el(
    "button",
    { type: "button", class: "party-room-secondary", "data-focus": `kick-${row.id}` },
    "Kick",
  );
  kick.addEventListener("click", () => actions.kick(row.id));
  return el(
    "li",
    { class: row.reconnecting ? "party-room-member party-room-member--away" : "party-room-member" },
    memberBadge(badges.url(row.persona)),
    el(
      "span",
      { class: "party-room-member-who" },
      el("span", { class: "party-room-member-name" }, row.label),
      el("span", { class: "party-room-member-car" }, row.car),
    ),
    row.host && el("span", { class: "party-room-badge" }, "HOST"),
    row.reconnecting && el("span", { class: "party-room-status" }, "reconnecting…"),
    row.kickable && kick,
  );
}

function notice(text: string | undefined): HTMLElement[] {
  return text === undefined ? [] : [el("p", { class: "party-room-notice", role: "status" }, text)];
}

function playersSection(
  props: PartyRoomProps,
  actions: PartyRoomActions,
  badges: BadgeRequests,
): HTMLElement {
  const rows = memberRows(props.state, props.selfId);
  return el(
    "section",
    { class: "party-room-section" },
    el("h2", { class: "party-room-heading" }, `Players ${rows.length}/${PARTY.maxHumans}`),
    el(
      "ul",
      { class: "party-room-members" },
      ...rows.map((row) => memberItem(row, actions, badges)),
    ),
  );
}

function mapRow(
  settings: PartySettings,
  choice: PartyMapChoice,
  index: number,
  host: boolean,
  actions: PartyRoomActions,
): HTMLElement {
  const label = `Round ${index + 1}`;
  if (!host) {
    return el(
      "div",
      { class: "party-room-map" },
      readOnlyRow(label, mapName(choice)),
      ...hintLines(choice),
    );
  }
  const id = `party-room-map-${index}`;
  const select = el(
    "select",
    { id, class: "party-room-select", "data-focus": id },
    ...[{ id: RANDOM_MAP, name: "Random" }, ...Object.values(PARTY_MAPS)].map((option) =>
      el("option", { value: option.id, selected: option.id === choice }, option.name),
    ),
  );
  select.addEventListener("change", () =>
    actions.settings(withMap(settings, index, select.value as PartyMapChoice)),
  );
  return el(
    "div",
    { class: "party-room-map" },
    el("label", { for: id, class: "party-room-label" }, label),
    select,
    ...hintLines(choice),
  );
}

function roundsRow(props: PartyRoomProps, actions: PartyRoomActions): HTMLElement {
  const { settings } = props.state;
  if (!isHost(props.state, props.selfId)) {
    return readOnlyRow("Rounds", String(settings.rounds));
  }
  const step = (rounds: number, key: string, symbol: string): HTMLButtonElement => {
    const button = el(
      "button",
      { type: "button", class: "party-room-step", "data-focus": key },
      symbol,
    );
    button.addEventListener("click", () => {
      const next = withRounds(settings, rounds);
      if (next) actions.settings(next);
    });
    return button;
  };
  return el(
    "div",
    { class: "party-room-setting" },
    el("span", { class: "party-room-label" }, "Rounds"),
    el(
      "div",
      { class: "party-room-stepper" },
      step(settings.rounds - 1, "rounds-minus", "−"),
      el("span", { class: "party-room-value" }, String(settings.rounds)),
      step(settings.rounds + 1, "rounds-plus", "+"),
    ),
  );
}

function botsRow(props: PartyRoomProps, actions: PartyRoomActions): HTMLElement {
  const { settings } = props.state;
  if (!isHost(props.state, props.selfId)) {
    return readOnlyRow("Bots", BOT_LABELS[settings.bots]);
  }
  const buttons = BOT_LEVELS.map((level) => {
    const button = el(
      "button",
      {
        type: "button",
        class: "party-room-choice",
        "data-focus": `bots-${level}`,
        "aria-pressed": String(level === settings.bots),
      },
      BOT_LABELS[level],
    );
    button.addEventListener("click", () => actions.settings(withBots(settings, level)));
    return button;
  });
  return el(
    "fieldset",
    { class: "party-room-setting" },
    el("legend", { class: "party-room-label" }, "Bots"),
    el("div", { class: "party-room-choices" }, ...buttons),
  );
}

const PERSONAL_TIMER = "personal";

function timerRow(props: PartyRoomProps, actions: PartyRoomActions): HTMLElement {
  const { settings } = props.state;
  const hint = el("p", { class: "party-room-hint" }, timerHint(settings.sharedClock));
  if (!isHost(props.state, props.selfId)) {
    return el(
      "div",
      { class: "party-room-map" },
      readOnlyRow("Timer", timerName(settings.sharedClock)),
      hint,
    );
  }
  const id = "party-room-timer";
  const select = el(
    "select",
    { id, class: "party-room-select", "data-focus": id },
    ...[null, ...SHARED_CLOCK_CHOICES].map((choice) =>
      el(
        "option",
        {
          value: choice === null ? PERSONAL_TIMER : String(choice),
          selected: choice === settings.sharedClock,
        },
        timerName(choice),
      ),
    ),
  );
  select.addEventListener("change", () => {
    const choice = SHARED_CLOCK_CHOICES.find((seconds) => String(seconds) === select.value);
    actions.settings(withSharedClock(settings, choice ?? null));
  });
  return el(
    "div",
    { class: "party-room-map" },
    el("label", { for: id, class: "party-room-label" }, "Timer"),
    select,
    hint,
  );
}

interface CheckSetting {
  focus: string;
  label: string;
  value: (on: boolean) => string;
  checked: boolean;
  change: (on: boolean) => PartySettings;
}

function checkRow(props: PartyRoomProps, actions: PartyRoomActions, setting: CheckSetting) {
  if (!isHost(props.state, props.selfId)) {
    return readOnlyRow(setting.label, setting.value(setting.checked));
  }
  const id = `party-room-${setting.focus}`;
  const box = el("input", {
    id,
    type: "checkbox",
    "data-focus": setting.focus,
    checked: setting.checked,
  });
  box.addEventListener("change", () => actions.settings(setting.change(box.checked)));
  return el(
    "div",
    { class: "party-room-setting" },
    el("label", { for: id, class: "party-room-check" }, box, setting.label),
  );
}

function lockRow(props: PartyRoomProps, actions: PartyRoomActions): HTMLElement {
  const { settings } = props.state;
  return checkRow(props, actions, {
    focus: "lock",
    label: "Lock party",
    value: (on) => (on ? "Locked" : "Open"),
    checked: settings.locked,
    change: (on) => withLocked(settings, on),
  });
}

function gpsRow(props: PartyRoomProps, actions: PartyRoomActions): HTMLElement {
  const { settings } = props.state;
  return checkRow(props, actions, {
    focus: "gps",
    label: "GPS",
    value: (on) => (on ? "On" : "Off"),
    checked: settings.gps,
    change: (on) => withGps(settings, on),
  });
}

function settingsSection(props: PartyRoomProps, actions: PartyRoomActions): HTMLElement {
  const { settings } = props.state;
  const host = isHost(props.state, props.selfId);
  return el(
    "section",
    { class: "party-room-section" },
    el("h2", { class: "party-room-heading" }, "Settings"),
    roundsRow(props, actions),
    el(
      "div",
      { class: "party-room-maps" },
      ...settings.maps.map((choice, index) => mapRow(settings, choice, index, host, actions)),
    ),
    botsRow(props, actions),
    timerRow(props, actions),
    lockRow(props, actions),
    gpsRow(props, actions),
  );
}

function progressSection(progress: GameProgress): HTMLElement {
  return el(
    "section",
    { class: "party-room-section party-room-progress", "aria-live": "polite" },
    el("h2", { class: "party-room-heading" }, progress.title),
    progress.detail !== undefined && el("p", { class: "party-room-hint" }, progress.detail),
    el(
      "table",
      { class: "party-room-standings" },
      el(
        "thead",
        {},
        el(
          "tr",
          {},
          el("th", { scope: "col" }, "Driver"),
          el("th", { scope: "col" }, "Round"),
          el("th", { scope: "col" }, "Total"),
        ),
      ),
      el(
        "tbody",
        {},
        ...progress.standings.map((row) =>
          el(
            "tr",
            {},
            el("th", { scope: "row" }, row.label),
            el("td", {}, row.round),
            el("td", {}, row.total),
          ),
        ),
      ),
    ),
  );
}

function leaveButton(actions: PartyRoomActions): HTMLElement {
  const leave = el(
    "button",
    { type: "button", class: "party-room-secondary", "data-focus": "leave" },
    "Leave",
  );
  leave.addEventListener("click", () => actions.leave());
  return leave;
}

function footer(props: PartyRoomProps, actions: PartyRoomActions): HTMLElement {
  const { state } = props;
  if (!isHost(state, props.selfId)) {
    const hostName = state.members.find((member) => member.id === state.hostId)?.name ?? "the host";
    return el(
      "footer",
      { class: "party-room-footer" },
      el("p", { class: "party-room-waiting" }, `Waiting for ${hostName} to start…`),
      leaveButton(actions),
    );
  }
  const ready = canStart(state);
  const start = el(
    "button",
    { type: "button", class: "party-room-primary", "data-focus": "start", disabled: !ready },
    "Start",
  );
  start.addEventListener("click", () => actions.start());
  return el(
    "footer",
    { class: "party-room-footer" },
    start,
    !ready && el("p", { class: "party-room-hint" }, PARTY_ERRORS.needPlayers.message),
    leaveButton(actions),
  );
}

export function renderPartyRoom(initial: PartyRoomProps, actions: PartyRoomActions): PartyRoomView {
  const root = el("div", { class: "party-room" });
  let props = initial;
  let copyLabel = "Copy link";
  let copyTimer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  const badges = new BadgeRequests(actions.badge, () => {
    if (!disposed) render();
  });

  function focusedKey(): string | undefined {
    const active = document.activeElement;
    return active instanceof HTMLElement && root.contains(active)
      ? active.dataset.focus
      : undefined;
  }

  function restoreFocus(key: string | undefined): void {
    if (key === undefined) return;
    Array.from(root.querySelectorAll<HTMLElement>("[data-focus]"))
      .find((control) => control.dataset.focus === key)
      ?.focus();
  }

  function render(): void {
    const key = focusedKey();
    const progress = gameProgress(props.state, props.selfId);
    root.replaceChildren(
      header(props, copyLabel, (link) => void copyLink(link)),
      ...notice(props.notice),
      ...(progress
        ? [
            progressSection(progress),
            playersSection(props, actions, badges),
            el("footer", { class: "party-room-footer" }, leaveButton(actions)),
          ]
        : [
            playersSection(props, actions, badges),
            settingsSection(props, actions),
            footer(props, actions),
          ]),
    );
    restoreFocus(key);
  }

  function showCopyLabel(label: string): void {
    copyLabel = label;
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copyLabel = "Copy link";
      render();
    }, COPY_FEEDBACK_MS);
    render();
  }

  async function copyLink(link: string): Promise<void> {
    let label: string;
    try {
      await actions.copyLink(link);
      label = "Copied!";
    } catch {
      label = "Copy failed";
    }
    if (!disposed) showCopyLabel(label);
  }

  render();

  return {
    element: root,
    update(next) {
      props = next;
      if (!disposed) render();
    },
    dispose() {
      disposed = true;
      clearTimeout(copyTimer);
    },
  };
}
