import type {
  PartyMemberView,
  PartyResultEntry,
  PartyResultsMessage,
  RoundEndMessage,
} from "@taxiworld/shared";
import { formatMoney } from "../game/format.ts";
import {
  once,
  placesByMoney,
  podium,
  rest,
  secondsLeft,
  soleWinner,
  waitingRows,
} from "../game/partyCardsModel.ts";
import { el, setText } from "./dom.ts";
import { crownIcon } from "./icons.ts";
import "./partyCards.css";

export interface CardView {
  element: HTMLElement;
  dispose(): void;
}

export interface WaitingView extends CardView {
  update(members: PartyMemberView[]): void;
}

const COUNTDOWN_REFRESH_MS = 250;
const STANDINGS_HEADERS = ["#", "Driver", "Round", "Total"];

function cardRoot(modifier: string, ...children: (Node | false)[]): HTMLElement {
  return el("div", { class: `panel modal-card party-card ${modifier}` }, ...children);
}

function title(text: string): HTMLElement {
  return el("h2", { class: "party-card-title ink" }, text);
}

function markSelf(node: HTMLElement, id: string, selfId: string): HTMLElement {
  node.classList.toggle("party-card-self", id === selfId);
  return node;
}

function memberRow(member: PartyMemberView, selfId: string): HTMLElement {
  return markSelf(
    el(
      "li",
      { class: "party-card-row" },
      el("span", { class: "party-card-name" }, member.name),
      member.driving && el("span", { class: "party-card-badge" }, "Driving"),
      el("span", { class: "party-card-money" }, formatMoney(member.roundMoney ?? 0)),
    ),
    member.id,
    selfId,
  );
}

function standingRow(entry: PartyResultEntry, selfId: string, winner = false): HTMLElement {
  return markSelf(
    el(
      "li",
      { class: winner ? "party-card-row party-card-winner" : "party-card-row" },
      winner && crownIcon("party-card-crown", "Winner"),
      el("span", { class: "party-card-place" }, String(entry.place)),
      el("span", { class: "party-card-name" }, entry.name),
      el("span", { class: "party-card-money" }, formatMoney(entry.total)),
    ),
    entry.id,
    selfId,
  );
}

export function renderWaitingForOthers(members: PartyMemberView[], selfId: string): WaitingView {
  const list = el("ul", { class: "party-card-list" });
  const render = (next: PartyMemberView[]) => {
    list.replaceChildren(...waitingRows(next).map((member) => memberRow(member, selfId)));
  };
  render(members);
  const element = cardRoot(
    "party-card-waiting",
    title("Time's up!"),
    el("p", { class: "muted" }, "Waiting for others…"),
    list,
  );
  return { element, update: render, dispose: () => {} };
}

export function renderInterlude(
  round: RoundEndMessage,
  nextMapName: string | null,
  endsAt: number,
  selfId: string,
): CardView {
  const places = placesByMoney(round.standings);
  const table = el(
    "table",
    { class: "party-card-table" },
    el(
      "thead",
      {},
      el("tr", {}, ...STANDINGS_HEADERS.map((header) => el("th", { scope: "col" }, header))),
    ),
    el(
      "tbody",
      {},
      ...round.standings.map((standing, index) =>
        markSelf(
          el(
            "tr",
            {},
            el("td", {}, String(places[index])),
            el("td", { class: "party-card-name" }, standing.name),
            el("td", { class: "party-card-money" }, formatMoney(standing.money)),
            el("td", { class: "party-card-money" }, formatMoney(standing.total)),
          ),
          standing.id,
          selfId,
        ),
      ),
    ),
  );
  const children: Node[] = [
    title(`Round ${round.round + 1} done`),
    el("div", { class: "party-card-scroll" }, table),
  ];
  let timer: ReturnType<typeof setInterval> | undefined;
  if (nextMapName !== null) {
    const next = el("p", { class: "party-card-next", "aria-live": "polite" });
    const tick = () => {
      setText(next, `Next: ${nextMapName} in ${secondsLeft(endsAt, Date.now())}s`);
    };
    tick();
    timer = setInterval(tick, COUNTDOWN_REFRESH_MS);
    children.push(next);
  }
  return {
    element: cardRoot("party-card-interlude", ...children),
    dispose: () => clearInterval(timer),
  };
}

export function renderPartyResults(
  results: PartyResultsMessage,
  selfId: string,
  actions: { backToRoom(): void },
  notice?: string,
): CardView {
  const back = el("button", { type: "button", class: "btn party-card-back" }, "Back to room");
  const backToRoom = once(actions.backToRoom);
  back.addEventListener("click", () => {
    back.disabled = true;
    backToRoom();
  });
  queueMicrotask(() => back.focus());
  const others = rest(results.standings);
  const winner = soleWinner(results.standings);
  const element = cardRoot(
    "party-card-results",
    title("Final standings"),
    notice !== undefined && el("p", { class: "party-card-notice", role: "status" }, notice),
    el(
      "ul",
      { class: "party-card-podium" },
      ...podium(results.standings).map((entry) => standingRow(entry, selfId, entry.id === winner)),
    ),
    others.length > 0 &&
      el("ul", { class: "party-card-list" }, ...others.map((entry) => standingRow(entry, selfId))),
    back,
  );
  return { element, dispose: () => {} };
}
